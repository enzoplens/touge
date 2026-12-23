import { createCar, placeCar, stepCar, speedOf, DT } from '../sim/car.js';
import { L, lang, switchLang, translatePage, sensorName, sensorShort, outputName, placeName, levelName, carText, paintName } from './lang.js';
import { buildTrack, SERRA } from '../sim/track.js';
import { playableRoad } from '../sim/roads.js';
import { SENSORS, sense } from '../ai/sensors.js';
import { OUTPUTS, N_HID, createState, forward } from '../ai/net.js';
import { neuralDriver, ruleDriver, HOLD } from '../ai/driver.js';
import { profileNet, newMask, foresee, copyCar, lapWith, recordLap, response } from '../ai/explain.js';
import { createStage, PAINT, paintOf } from '../view/stage.js';
import { SHAPES, COLORS, dress } from '../view/cars.js';
import { createDash } from '../view/dash.js';
import { createInput } from '../view/input.js';
import { createAudio } from '../view/audio.js';
import { createBrainView } from './brainview.js';
import { loadTraining, unpack, myBrain, saveMyBrain, store, genColor, css, num, clock, signed } from './brains.js';
import { lines, weightMap, minimap, history, gapChart, heatRoad, responseCurve } from './charts.js';
import { createLab } from './lab.js';
import { writeHow } from './how.js';

const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
const stage = createStage($('#scene')), drawDash = createDash($('#dash')), input = createInput(document), audio = createAudio();
const T = await loadTraining();
const serra = Object.assign(buildTrack(SERRA), { title: L('Serra', 'The mountain'), places: SERRA.places.map(([s, n]) => [s, placeName(n)]), mist: [1830, 2150] });
const roads = new Map([['serra', serra]]);
function road(id) {
  if (!roads.has(id)) { const t = playableRoad(+id) ?? serra; t.title = L(`Estrada ${id}`, `Road ${id}`); roads.set(id, t); }
  return roads.get(id);
}
const profiles = new Map();
const profile = (w) => { if (!profiles.has(w)) profiles.set(w, profileNet(w)); return profiles.get(w); };

const net = createBrainView($('#net'), { onSelect: () => showDetail() }), mini = createBrainView($('#mini canvas'), { compact: true });
const VIEWS = ['chase', 'drone', 'hood', 'top'];
// Estado do programa. runners são os carros na pista; cada um tem uma função que decide os comandos.
const S = { mode: 'menu', track: serra, runners: [], focus: 0, view: 'chase', speed: 1, paused: false, phase: 'run', wait: 0, clock: 0, ghost: null, tape: null, gaps: [] };
window.__touge = { S, stage, T, input };

const human = () => input.read();
// No relógio, a rede final olha pelos sensores do SEU carro e diz o que faria. Ela não toca em nada.
const advice = createState(), agree = { sum: 0, n: 0 };
function runner(name, drive, { paint, weights = null, d = 0, color = [1, 1, 1], lights = true } = {}) {
  const car = createCar(); placeCar(car, S.track, S.track.startS, d);
  return { name, drive, paint, weights, d, color, lights, car, ctl: { steer: 0, throttle: 0, brake: 0, handbrake: 0 }, times: new Float64Array(S.track.n + 1), mark: S.track.startS, finish: 0, crash: 0 };
}
function setRunners(list) { S.runners = list; stage.wipe(); stage.setActors(list); relaunch(); }
function relaunch() {
  for (const r of S.runners) { placeCar(r.car, S.track, S.track.startS, r.d); r.times.fill(0); r.mark = Math.floor(r.car.loc.s); r.finish = 0; r.crash = 0; r.over = false; r.slide = null; r.drive.restart?.(); }
  Object.assign(S, { clock: 0, acc: 0, gaps: [], tape: [], hist: [], cursor: 0 }); stage.cut();
}
function useTrack(t) { S.track = t; stage.setTrack(t); }

// ---- Um passo da simulação --------------------------------------------------------------------
function tick() {
  if (S.phase === 'count') return;
  const waiting = S.phase === 'ready';
  S.runners.forEach((r, i) => {
    let ctl = r.drive(r.car, S.track); if (r.finish && r.player) { const auto = (r.auto ??= ruleDriver())(r.car, S.track); ctl = { steer: auto.steer, throttle: speedOf(r.car) < 24 ? 0.7 : 0, brake: 0, handbrake: 0 }; } r.ctl = ctl;
    if (S.mode === 'brain' && i === 0 && r.drive.phase() % HOLD === 1) record(r);
    stage.keep(r);
    if (waiting && r.player) { if (ctl.throttle < 0.05) ctl = { ...ctl, handbrake: 1 }; else { S.phase = 'run'; } }
    if (r.player && S.mode === 'trial' && S.phase === 'run' && !r.finish) tape(ctl);
    if (waiting && r.ghost && S.phase !== 'run') return;
    if (r.player && S.mode === 'trial' && S.phase === 'run' && !r.finish && (r.beat = (r.beat ?? 0) + 1) % 12 === 0) { sense(r.car, S.track, advice.x); const y = forward(T.final.weights, advice); agree.n++; agree.sum += Math.abs(r.car.steer - y[0]) < 0.35 && (ctl.brake > 0.1) === (y[2] > 0.1) ? 1 : 0; }
    stepCar(r.car, ctl, S.track);
    if (r.player && S.phase === 'run' && !r.finish) slide(r);
    const s = Math.floor(r.car.loc.s); while (r.mark < s && r.mark < S.track.n - 1) r.times[++r.mark] = S.clock + DT;
    if (!r.crash && r.car.hit > 0.5) r.crash = r.car.loc.s;
    if (!r.finish && r.car.loc.s >= S.track.finishS) { r.finish = S.clock + DT; finished(r); }
    if (r.car.loc.s > Math.min(S.track.length - 14, S.track.finishS + (S.mode === 'race' || S.mode === 'trial' ? 460 : 170))) { r.over = true; }
  });
  if (S.phase === 'run') S.clock += DT;
}
// Deriva do jogador: metros de lado, com o maior ângulo. Bater zera a que estava em curso.
function slide(r) {
  const c = r.car, b = Math.abs(c.beta) * 57.3, v = speedOf(c), d = r.slide ??= { now: 0, peak: 0, best: 0, bestAngle: 0, total: 0, rest: 0, note: 0 };
  if (c.hit > 0.6) { d.now = d.peak = 0; return; }
  if (b > 13 && b < 80 && v > 6) { d.now += v * DT; d.peak = Math.max(d.peak, b); d.rest = 0; }
  else if (d.now && (d.rest += DT) > 0.6) { if (d.now > 12) { d.total += d.now; d.note = 1.6; d.last = d.now; if (d.now > d.best) { d.best = d.now; d.bestAngle = d.peak; } } d.now = d.peak = 0; }
  if (d.note > 0) d.note -= DT;
}
function tape(c) { const t = S.tape, l = t[t.length - 1]; if (l && l[1] === c.steer && l[2] === c.throttle && l[3] === c.brake && l[4] === c.handbrake) l[0]++; else t.push([1, c.steer, c.throttle, c.brake, c.handbrake]); }
// O fantasma é a repetição dos comandos gravados, passando de novo pela física.
function tapeDriver(list) { let i = 0, k = 0; const c = { steer: 0, throttle: 0, brake: 1, handbrake: 0 }; const f = () => { if (i < list.length) { const q = list[i]; c.steer = q[1]; c.throttle = q[2]; c.brake = q[3]; c.handbrake = q[4]; if (++k >= q[0]) { i++; k = 0; } } else { c.throttle = 0; c.brake = 0.5; } return c; }; f.restart = () => { i = k = 0; }; return f; }

function finished(r) {
  if (S.mode === 'race' && r.player) setTimeout(raceResult, 3400);
  if (S.mode === 'trial' && r.player) setTimeout(trialResult, 3400);
}

// ---- Modos ------------------------------------------------------------------------------------
function enter(mode, opts = {}) {
  if (S.mode === 'lab' && mode !== 'lab') lab.stop();
  S.mode = mode; document.body.dataset.mode = mode; $('#setup').hidden = $('#result').hidden = true; $('#how').hidden = mode !== 'how'; $('#count').textContent = ''; $('#labels').innerHTML = '';
  document.body.classList.remove('showbrain', 'picking'); S.paused = false; S.speed = 1; S.phase = 'run'; S.focus = 0; S.mask = null; $('#gap').textContent = $('#place').textContent = ''; $('#tour').hidden = $('#garage').hidden = true; stop = -1; $$('.lit').forEach((e) => e.classList.remove('lit'));
  ({ menu: enterMenu, brain: enterBrain, race: raceSetup, evolution: enterEvolution, lab: enterLab, trial: enterTrial, how: enterHow, watch: enterWatch, garage: enterGarage })[mode](opts);
  stage.cut();
}
const aiRunner = (weights, o = {}) => runner(o.name ?? L('IA', 'AI'), neuralDriver(weights), { paint: PAINT.rival, weights, ...o });
function enterMenu() { useTrack(serra); S.view = 'cinema'; setRunners([aiRunner(T.final.weights)]); mini.setNet(T.final.weights, profile(T.final.weights)); }
function enterHow() { if (!S.runners.length) enterMenu(); writeHow($('#how'), T, () => enter('menu')); }

// Cérebro ---------------------------------------------------------------------------------------
const custom = () => { const m = myBrain(); return m && { value: 'minha', label: L(`a minha (geração ${m.gen})`, `mine (generation ${m.gen})`), weights: m.weights }; };
function brainChoices() { const own = custom(), list = T.checkpoints.filter((c) => [0, 1, 2, 3, 5, 8, 12, 16, 20].includes(c.gen) || c.gen % 50 === 0 || c === T.final || T.levels.some((l) => l.gen === c.gen)).map((c) => ({ value: String(c.gen), label: `${c.gen}${c === T.final ? ' (final)' : ''}`, weights: c.weights })); if (T.champion) list.push({ value: 'lenda', label: L('Lenda da Serra', 'Mountain Legend'), weights: T.champion.weights }); return own ? [own, ...list] : list; }
let brainRoad = 'serra';
function enterBrain({ weights, value } = {}) {
  const choices = brainChoices(), pick = value ?? String(T.final.gen);
  if (weights && !choices.some((c) => c.value === pick)) choices.push({ value: pick, label: pick, weights });
  $('#b-gen').innerHTML = choices.map((c) => `<option value="${c.value}">${c.label}</option>`).join(''); $('#b-gen').value = pick;
  $('#b-road').innerHTML = [['serra', L('Serra (prova)', 'The mountain (test)')], ...[3, 8, 21, 34].map((n) => [n, L(`sorteada ${n}`, `random ${n}`)])].map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); $('#b-road').value = brainRoad;
  const w = weights ?? choices.find((c) => c.value === pick).weights; S.view = 'drone'; useTrack(road(brainRoad)); openBrain(w);
}
function openBrain(w) {
  const p = profile(w); S.weights = w; S.mask = newMask(p); net.setNet(w, p); net.select(null); setRunners([aiRunner(w)]); S.runners[0].drive.mask = S.mask;
  $('#offtest').innerHTML = $('#ranking').innerHTML = ''; S.lapRec = null; showOff(); showDetail(); pause(false);
}
function record(r) {
  const st = r.drive.state; S.hist.push({ car: copyCar(r.car), phase: r.drive.phase(), x: Float64Array.from(r.drive.raw), h: Float64Array.from(st.h), y: Float64Array.from(st.y), clock: S.clock });
  if (S.hist.length > 900) S.hist.shift(); S.cursor = S.hist.length - 1;
}
function pause(on) {
  // Retomar depois de voltar no tempo recomeça a física daquele instante exato.
  if (!on && S.paused && S.cursor < S.hist.length - 1) { const q = S.hist[S.cursor], r = S.runners[0], loc = r.car.loc; Object.assign(r.car, copyCar(q.car)); Object.assign(loc, q.car.loc); r.car.loc = loc; r.drive.phase(q.phase - 1); S.clock = q.clock; S.hist.length = S.cursor; stage.cut(); }
  S.paused = on; $('#b-pause').textContent = on ? L('Continuar', 'Resume') : L('Pausar', 'Pause');
}
const partName = (t, k) => (t === 'i' ? sensorName(SENSORS[k]) : L(`Neurônio ${k + 1}`, `Neuron ${k + 1}`));
const offParts = () => [...S.mask.inOff.entries()].filter((q) => q[1]).map(([k]) => ['i', k]).concat([...S.mask.hidOff.entries()].filter((q) => q[1]).map(([k]) => ['h', k]));
function toggle(t, k) { const a = t === 'i' ? S.mask.inOff : S.mask.hidOff; a[k] ^= 1; S.lapRec = null; showOff(); showDetail(); testOff(); }
function showOff() { const l = offParts(); $('#offlist').innerHTML = l.map(([t, k]) => `<button type="button" data-off="${t}${k}">${partName(t, k)}${L(`: religar</button>`, `: switch on</button>`)}`).join('') || L('<span class="hint">Nenhuma peça desligada.</span>', '<span class="hint">Nothing switched off.</span>'); }
const lapText = (q) => (q.finished ? `${clock(q.time)}, ${q.hits} ${q.hits === 1 ? L('batida', 'crash') : L('batidas', 'crashes')}` : L(`não chegou (parou em ${num(q.s, 0)} m, ${q.hits} batidas)`, `did not finish (stopped at ${num(q.s, 0)} m, ${q.hits} crashes)`));
let whole = null;
function testOff() {
  const l = offParts(); if (!l.length) { $('#offtest').textContent = ''; return; }
  if (whole?.w !== S.weights || whole.track !== S.track) whole = { w: S.weights, track: S.track, lap: lapWith(S.weights, null, S.track) };
  const m = { ...S.mask, inOff: S.mask.inOff.slice(), hidOff: S.mask.hidOff.slice() }, q = lapWith(S.weights, m, S.track);
  $('#offtest').innerHTML = `<table><tr><th>${L(`Volta completa simulada agora`, `Full run simulated just now`)}</th><th></th></tr><tr><td>${L(`Rede inteira</td>`, `Full network</td>`)}<td>${lapText(whole.lap)}</td></tr><tr>${L(`<td>Com `, `<td>With `)}${l.length === 1 ? L('a peça desligada', 'that part off') : l.length + L(' peças desligadas', ' parts off')}</td><td><b>${lapText(q)}</b></td></tr></table>`;
}
async function testAll() {
  const b = $('#b-all'); b.disabled = true; const w = S.weights, t = S.track, base = lapWith(w, null, t), rows = [];
  for (let n = 0; n < SENSORS.length + N_HID; n++) {
    const m = newMask(profile(w)), kind = n < SENSORS.length ? 'i' : 'h', k = n < SENSORS.length ? n : n - SENSORS.length; (kind === 'i' ? m.inOff : m.hidOff)[k] = 1;
    rows.push({ kind, k, q: lapWith(w, m, t, base.time * 1.8) }); b.textContent = L(`Testando ${n + 1} de ${SENSORS.length + N_HID}`, `Testing ${n + 1} of ${SENSORS.length + N_HID}`); await new Promise((r) => setTimeout(r));
    if (S.weights !== w || S.mode !== 'brain') break;
  }
  b.disabled = false; b.textContent = L('Testar todas, uma por uma', 'Test every part, one by one'); if (S.weights !== w) return;
  // Estrago: segundos a mais, com 1 s por batida extra; quem não chega vai para o topo.
  const harm = (q) => (q.finished ? q.time - base.time + (q.hits - base.hits) * 1 : 60 + 60 * (1 - q.s / t.finishS)); rows.sort((a, c) => harm(c.q) - harm(a.q)); const max = Math.max(5, Math.min(60, harm(rows[0].q)));
  $('#ranking').innerHTML = `<p class="hint">${L(`Sem cada peça, quanto a volta piora. Verde: a rede quase não sente falta. Inteira: `, `How much worse the run gets without each part. Green: barely missed. Full network: `)}${lapText(base)}.</p>` + rows.slice(0, 14).map((r) => { const h = harm(r.q), bad = h > 1; return `<div class="bar left"><span>${partName(r.kind, r.k)}</span><i><u style="left:0;width:${Math.min(100, Math.max(1, Math.abs(h) / max * 100))}%;background:var(${bad ? '--hot' : '--vfd'})"></u></i><output>${r.q.finished ? `${signed(r.q.time - base.time, 1)} s, ${r.q.hits} ${r.q.hits === 1 ? L('batida', 'crash') : L('batidas', 'crashes')}` : L(`parou a ${num(r.q.s, 0)} m`, `stopped at ${num(r.q.s, 0)} m`)}</output></div>`; }).join('') + `<p class="hint">${L(`Aparecem as 14 mais sentidas entre 33. O teste é um por vez: peças que se cobrem parecem menos importantes do que são.`, `The 14 most missed out of 33. Parts are tested one at a time, so those that cover for each other look less important than they are.`)}</p>`;
}
function showDetail() {
  const n = net.selected, e = $('#detail'); if (S.mode !== 'brain') return;
  if (!n) { e.innerHTML = L('<b>Nenhuma peça escolhida</b><p>Toque num sensor, neurônio ou comando do desenho para ver o que ele faz.</p>', '<b>No part selected</b><p>Tap a sensor, neuron or command in the drawing to see what it does.</p>'); return; }
  const off = n.t === 'i' ? S.mask.inOff[n.k] : n.t === 'h' ? S.mask.hidOff[n.k] : 0;
  e.innerHTML = `<b></b><p></p>${n.t === 'o' ? '' : `<button type="button" data-toggle>${off ? L('Religar', 'Switch on') : L('Desligar', 'Switch off')}</button>`}`; e.querySelector('[data-toggle]')?.addEventListener('click', () => toggle(n.t, n.k)); fillDetail();
  $$('#b-outs button').forEach((b, k) => b.setAttribute('aria-pressed', k === net.output));
}
// Lente: a peça escolhida vista na volta inteira e, se for sensor, a curva de resposta dela.
function lens(st) {
  const n = net.selected ?? { t: 'o', k: net.output }; S.lapRec ??= recordLap(S.weights, offParts().length ? { ...S.mask, inOff: S.mask.inOff.slice(), hidOff: S.mask.hidOff.slice() } : null, S.track);
  const key = n.t, k = n.k, car = S.paused && S.hist[S.cursor] ? S.hist[S.cursor].car : S.runners[0].car, name = n.t === 'i' ? sensorName(SENSORS[k]) : n.t === 'h' ? L(`Neurônio ${k + 1}`, `Neuron ${k + 1}`) : outputName(OUTPUTS[k]);
  heatRoad($('#heat'), S.track, S.lapRec.rows, key + k, (r) => r[key][k], car); $('#heat-note').textContent = L(`${name} ao longo da volta. Verde: positivo. Violeta: negativo. Escuro: perto de zero.`, `${name} along the whole run. Green: positive. Violet: negative. Dark: near zero.`);
  const sensor = n.t === 'i'; $('#resp').hidden = $('#resp-note').hidden = !sensor; if (!sensor) return;
  const wide = k < 7 ? [0, 1] : k < 12 ? [-1.2, 1.2] : k === 12 ? [0, 1.6] : [-1.2, 1.2]; responseCurve($('#resp'), response(S.weights, st.x, k, ...wide), net.output, st.x[k], sensorShort(SENSORS[k]));
  $('#resp-note').textContent = L(`Se só este sensor mudasse agora, o comando ${OUTPUTS[net.output].name.toLowerCase()} seguiria esta curva. O ponto é o momento atual.`, `If only this sensor changed right now, the ${outputName(OUTPUTS[net.output]).toLowerCase()} command would follow this curve. The dot is the current moment.`);
}
function fillDetail() { const q = net.selected && net.describe(net.selected, liveState()); if (!q) return; $('#detail b').textContent = `${q.title}: ${num(q.value, 2).replace('-', '\u2212')}`; $('#detail p').textContent = q.text; }
const still = createState();
// Parado no tempo, a rede é recalculada na hora com as peças desligadas de agora.
function liveState() { const q = S.paused && S.hist[S.cursor]; if (!q) return S.runners[0].drive.state; still.x.set(q.x); forward(S.weights, still, S.mask); return still; }
$('#b-outs').innerHTML = OUTPUTS.map((o, k) => `<button type="button" aria-pressed="${k === 0}">${outputName(o)}</button>`).join('');
$$('#b-outs button').forEach((b, k) => b.addEventListener('click', () => { net.output = k; $$('#b-outs button').forEach((q, i) => q.setAttribute('aria-pressed', i === k)); }));
const VERB = [(v) => (Math.abs(v) < 0.06 ? L('Mantém o volante quase reto', 'Keeps the wheel almost straight') : L(`Vira para a ${v > 0 ? 'direita' : 'esquerda'}`, `Steers ${v > 0 ? 'right' : 'left'}`)), (v) => (v > 0.5 ? L('Acelera forte', 'Full throttle') : v > 0.02 ? L('Acelera de leve', 'Light throttle') : L('Tira o pé do acelerador', 'Lifts off the throttle')), (v) => (v > 0.02 ? L('Freia', 'Brakes') : L('Não freia', 'Does not brake')), (v) => (v > 0.5 ? L('Puxa o freio de mão', 'Pulls the handbrake') : L('Deixa o freio de mão solto', 'Leaves the handbrake alone'))];
function showReasons(state) {
  const r = net.reasons(state), k = net.output, max = Math.max(0.25, ...r.top.map((q) => Math.abs(q[1]))), base = r.now - r.total;
  // Só cita motivos que puxaram na direção do que foi feito.
  const dir = k === 3 ? (r.now > 0.5 ? 1 : -1) : Math.sign(r.now) || 1, why = r.top.filter((q) => q[1] * dir > 0.03).slice(0, 2).map((q) => sensorName(SENSORS[q[0]]).toLowerCase());
  const bar = (name, v) => `<div class="bar"><span>${name}</span><i><u style="${v >= 0 ? 'left:50%' : `right:50%`};width:${Math.min(50, Math.abs(v) / max * 50)}%;background:var(${v >= 0 ? '--vfd' : '--violet'})"></u></i><output>${signed(v)}</output></div>`;
  $('#reasons').innerHTML = `<p class="say"><b>${VERB[k](r.now)}</b>${why.length ? `${L(`, puxada por `, `, driven by `)}${why.join(L(' e ', ' and '))}` : L(', perto do que faz em média', ', close to what it does on average')}.</p>` + r.top.map(([i, v]) => bar(sensorName(SENSORS[i]), v)).join('') + bar(L('Os outros 12', 'The other 12'), r.rest) + `<p class="sum">${L(`Em média `, `On average `)}${signed(base)}${L(`, mais a soma das barras `, `, plus the sum of the bars `)}${signed(r.total)}${L(`, dá o comando de agora: `, `, gives the current command: `)}${signed(r.now)}.</p>`;
}

// Passeio guiado: cinco paradas, com a rede de verdade congelada no meio de uma curva.
const STOPS = [
  [L('Estes raios são os olhos dela. Cada um mede a que distância está o guard-rail. As faixas violeta avisam o quanto a estrada vira mais à frente.', 'These rays are its eyes. Each one measures how far the guardrail is. The violet strips tell it how much the road bends further ahead.'), null, 'drone'],
  [L('As medidas entram pela esquerda da rede. Cada linha multiplica um valor por um número aprendido, e cada bolinha do meio soma o que recebeu. À direita saem o volante e os pedais.', 'The measurements enter on the left. Each line multiplies a value by a learned number, and each dot in the middle adds up what it received. Steering and pedals come out on the right.'), '#net'],
  [L('Aqui está o motivo desta decisão. Barra verde empurra para a direita, violeta para a esquerda. Somando todas, dá exatamente o quanto ela virou o volante.', 'Here is the reason for this decision. Green bars push right, violet bars push left. Add them all to the average and you get exactly how much it turned the wheel.'), '#reasons'],
  [L('Agora vou desligar o sensor que mais pesa. A linha verde na pista é o que ela faria inteira; a vermelha, sem ele.', 'Now I switch off the sensor that matters most. The green line on the road is what the full network would do; the red one, without it.'), '#offlist', null, 'cut'],
  [L('Ninguém programou esses números. Eles saíram de milhares de corridas em que os menos piores passaram adiante. Continue, toque em outras peças e tente fazê-la bater.', 'Nobody programmed these numbers. They came out of thousands of runs in which the least bad ones moved on. Keep going, tap other parts and try to make it crash.'), '#net', null, 'end'],
];
let stop = -1;
async function tour(k) {
  $$('.lit').forEach((e) => e.classList.remove('lit')); stop = k; $('#tour').hidden = k < 0; if (k < 0) return;
  if (k === 0) { S.mask.inOff.fill(0); S.mask.hidOff.fill(0); S.lapRec = null; showOff(); $('#offtest').textContent = ''; net.output = 0; net.select(null); showDetail(); pause(false); relaunch(); let n = 0; while (S.runners[0].car.loc.s < 366 && n++ < 9000) tick(); pause(true); S.cursor = S.hist.length - 1; stage.cut(); }
  const [text, q, view, act] = STOPS[k]; if (view) S.view = view; $('#tour p').textContent = text; $('#tour span').textContent = L(`${k + 1} de ${STOPS.length}`, `${k + 1} of ${STOPS.length}`); $('#tour [data-next]').textContent = k === STOPS.length - 1 ? L('Continuar dirigindo', 'Keep driving') : L('Próximo', 'Next');
  if (act === 'cut') { const [i] = net.reasons(liveState()).top[0]; if (!S.mask.inOff[i]) toggle('i', i); net.select({ t: 'i', k: i }); showDetail(); }
  const e = q && $(q); if (e) { e.classList.add('lit'); e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
$('#b-tour').addEventListener('click', () => tour(0)); $('#tour [data-next]').addEventListener('click', () => { if (stop < STOPS.length - 1) tour(stop + 1); else { tour(-1); pause(false); } }); $('#tour [data-end]').addEventListener('click', () => tour(-1));

// Garagem ---------------------------------------------------------------------------------------
// Cada nível corre com um carro; por baixo a física é a mesma para todos.
const RIDES = ['hako', 'tanuki', 'kumo', 'hayate'];
const garage = () => { const g = store.read('touge.carro') ?? {}; return { shape: SHAPES[g.shape] ? g.shape : 'kumo', color: COLORS.some((c) => c.id === g.color) ? g.color : 'perola' }; };
const myCar = () => { const g = garage(); return dress(g.shape, g.color); };
function enterGarage({ back = 'menu' } = {}) {
  useTrack(serra); S.view = 'garage'; const e = $('#garage'); e.hidden = false;
  const stop = { steer: 0, throttle: 0, brake: 0, handbrake: 1 }, show = () => { setRunners([runner(L('você', 'you'), () => stop, { paint: myCar() })]); };
  const draw = () => {
    const g = garage(); e.innerHTML = `${L(`<h2>Garagem</h2><p>Todos andam igual: muda só o visual, então nenhum recorde fica injusto.</p>`, `<h2>Garage</h2><p>They all drive the same. Only the looks change, so every record stays fair.</p>`)}<div class="models">${Object.entries(SHAPES).map(([id, s]) => `<button type="button" data-shape="${id}" aria-pressed="${id === g.shape}"><b>${s.name}</b><span>${carText(id, s.text)}</span></button>`).join('')}</div><div class="paints" role="group" ${L(`aria-label="Cor"`, `aria-label="Paint"`)}>${COLORS.map((c) => `<button type="button" data-color="${c.id}" aria-pressed="${c.id === g.color}" aria-label="${paintName(c)}" title="${paintName(c)}" style="background:linear-gradient(115deg, ${c.css[0]} 58%, ${c.css[1]} 58%)"></button>`).join('')}</div><div class="row"><button type="button" class="main" ${L(`data-ok>Usar este<`, `data-ok>Use this one<`)}/button></div>`;
    e.querySelectorAll('[data-shape],[data-color]').forEach((b) => b.addEventListener('click', () => { const n = { ...garage(), ...(b.dataset.shape ? { shape: b.dataset.shape } : { color: b.dataset.color }) }; store.write('touge.carro', n); const sel = b.dataset.shape ? `[data-shape=${n.shape}]` : `[data-color=${n.color}]`; draw(); show(); e.querySelector(sel).focus(); }));
    e.querySelector('[data-ok]').addEventListener('click', () => enter(back));
  };
  draw(); show();
}
{ let x = null; const c = $('#scene'); c.addEventListener('pointerdown', (e) => { if (S.mode === 'garage') { x = e.clientX; c.setPointerCapture(e.pointerId); } }); c.addEventListener('pointermove', (e) => { if (x !== null) { stage.turn += (e.clientX - x) * 0.009; x = e.clientX; } }); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => { x = null; }); }

// Corrida ---------------------------------------------------------------------------------------
let raceRoad = 'serra', rivalKey = null;
// Nota do nível montada a partir dos números medidos na serra.
const levelNote = (l) => { const s = T.at(l.gen).serra; return L(`Geração ${l.gen}. ${l.note}`, `Generation ${l.gen}. ${s.hits ? `${s.hits} ${s.hits === 1 ? 'crash' : 'crashes'}` : 'No crashes'} on the mountain, ${num(s.drift, 0)} s sideways.`); };
function rivals() { const own = custom(), list = T.levels.map((l, i) => ({ key: 'g' + l.gen, name: levelName(l.name), note: levelNote(l), time: l.time, weights: T.at(l.gen).weights, gen: l.gen, shape: RIDES[i] })); if (T.champion && raceRoad === 'serra') list.push({ key: 'lenda', name: L('Lenda da Serra', 'Mountain Legend'), note: L('A volta mais rápida que a IA já conseguiu. Treinou só velocidade, nesta serra, até conhecer cada curva.', 'The fastest run the AI has ever managed. Trained only for speed, on this mountain, until it knew every corner.'), time: T.champion.time, weights: T.champion.weights }); if (own) list.push({ key: 'minha', name: L('A minha IA', 'My AI'), note: L(`Geração ${myBrain().gen} do seu laboratório`, `Generation ${myBrain().gen} from your lab`), weights: own.weights }); return list; }
function raceSetup({ rival, go } = {}) {
  const list = rivals(); rivalKey = rival ?? rivalKey ?? list[1].key; if (!list.some((q) => q.key === rivalKey)) rivalKey = list[1].key;
  if (go) return raceStart();
  // Com a estrada trocada, a Lenda sai da lista: ela só decorou a serra.
  useTrack(road(raceRoad)); S.view = 'cinema'; { const r = list.find((q) => q.key === rivalKey); setRunners([aiRunner(r.weights, { paint: rivalKey === 'lenda' ? PAINT.legend : { ...PAINT.rival, shape: r.shape ?? 'kumo' } })]); }
  const e = $('#setup'); e.hidden = false; document.body.classList.add('picking');
  e.innerHTML = `${L(`<h2>Escolha a rival</h2><p>As quatro primeiras são a mesma rede em momentos diferentes do treino. A Lenda treinou mais, só para baixar o tempo. O carro, o motor e a aderência são iguais aos seus; ninguém ganha tempo escondido.</p>`, `<h2>Pick your rival</h2><p>The first four are the same network at different moments of its training. The Legend trained longer, only to go faster. Car, engine and grip are the same as yours; nobody gets hidden help.</p>`)}<div class="rivals">${list.map((q) => `<button type="button" data-rival="${q.key}" aria-pressed="${q.key === rivalKey}"><b>${q.name}</b><span>${q.note}${(store.read('touge.vitorias') ?? {})[q.key] ? L(' Você já ganhou dela.', ' You have beaten it.') : ''}</span><em>${q.time ? clock(q.time) : ''}</em></button>`).join('')}</div>
  <div class="row">${L(`<label>Estrada <select id="r-road"><option value="serra">Serra</option>`, `<label>Road <select id="r-road"><option value="serra">The mountain</option>`)}${[3, 8, 21, 34, 55].map((n) => `<option value="${n}"${L(`>Sorteada ${n}<`, `>Random ${n}<`)}/option>`).join('')}<option value="nova"${L(`>Sortear outra<`, `>Roll another<`)}/option></select></label></div><div class="row"><button type="button" class="main" ${L(`data-start>Correr<`, `data-start>Race<`)}/button><button type="button" ${L(`data-car>Trocar meu carro<`, `data-car>Change my car<`)}/button><button type="button" ${L(`data-back>Voltar<`, `data-back>Back<`)}/button></div>`;
  const sel = e.querySelector('#r-road'); if (![...sel.options].some((o) => o.value === String(raceRoad))) sel.add(new Option(L(`Sorteada ${raceRoad}`, `Random ${raceRoad}`), raceRoad)); sel.value = raceRoad;
  sel.addEventListener('change', () => { raceRoad = sel.value === 'nova' ? 100 + Math.floor(Math.random() * 9000) : sel.value; raceSetup(); });
  e.querySelectorAll('[data-rival]').forEach((b) => b.addEventListener('click', () => { rivalKey = b.dataset.rival; const r = rivals().find((q) => q.key === rivalKey); setRunners([aiRunner(r.weights, { paint: rivalKey === 'lenda' ? PAINT.legend : { ...PAINT.rival, shape: r.shape ?? 'kumo' } })]); e.querySelectorAll('[data-rival]').forEach((q) => q.setAttribute('aria-pressed', q === b)); }));
  e.querySelector('[data-start]').addEventListener('click', raceStart); e.querySelector('[data-car]').addEventListener('click', () => enter('garage', { back: 'race' })); e.querySelector('[data-back]').addEventListener('click', () => enter('menu'));
}
function raceStart() {
  $('#setup').hidden = $('#result').hidden = true; document.body.classList.remove('picking'); useTrack(road(raceRoad)); S.view = 'chase'; S.focus = 0; const r = rivals().find((q) => q.key === rivalKey);
  const you = runner(L('você', 'you'), human, { paint: myCar(), d: 1.9, color: [0.78, 0.7, 1] }), her = aiRunner(r.weights, { name: r.name, d: -1.9, ...(r.key === 'lenda' ? { paint: PAINT.legend, color: [1, 0.3, 0.55] } : { paint: { ...PAINT.rival, shape: r.shape ?? 'kumo' }, color: [0.56, 0.96, 0.9] }) }); you.player = true; S.rival = r;
  setRunners([you, her]); mini.setNet(r.weights, profile(r.weights)); $('#mini figcaption').textContent = ''; S.phase = 'count'; S.wait = 3.4;
}
function gapNow() { const [a, b] = S.runners, m = Math.min(a.mark, b.mark); return m > S.track.startS + 2 ? b.times[m] - a.times[m] : 0; }
const slideText = (r) => (r.slide?.best ? L(`Você andou ${num(r.slide.total, 0)} m de lado; a maior deriva teve ${num(r.slide.best, 0)} m e ${num(r.slide.bestAngle, 0)}°.`, `You went ${num(r.slide.total, 0)} m sideways; your longest drift was ${num(r.slide.best, 0)} m at ${num(r.slide.bestAngle, 0)}°.`) : L('Nenhuma deriva desta vez.', 'No drifts this time.'));
function raceResult() {
  if (S.mode !== 'race' || !S.runners[0]?.finish) return; const [a, b] = S.runners, win = !b.finish || a.finish <= b.finish, e = $('#result'); let line;
  if (b.finish) line = L(`Você fez ${clock(a.finish)} e ela, ${clock(b.finish)}. Diferença de ${num(Math.abs(a.finish - b.finish), 2)} s.`, `You did ${clock(a.finish)}, it did ${clock(b.finish)}. ${num(Math.abs(a.finish - b.finish), 2)} s apart.`); else line = L(`Você fez ${clock(a.finish)}. Ela ainda está ${num(S.track.finishS - b.car.loc.s, 0)} m atrás.`, `You did ${clock(a.finish)}. It is still ${num(S.track.finishS - b.car.loc.s, 0)} m behind.`);
  const list = rivals(), i = list.findIndex((q) => q.key === rivalKey), next = win && list[i + 1]; const best = store.read('touge.vitorias') ?? {}; if (win) { best[rivalKey] = 1; store.write('touge.vitorias', best); }
  e.innerHTML = `<h2>${win ? L('Você ganhou', 'You won') : L('Ela chegou na frente', 'It got there first')}</h2><p>${line} ${L(`${a.car.hits ? `Você bateu ${a.car.hits} ${a.car.hits === 1 ? 'vez' : 'vezes'}` : 'Você não bateu'}; ela, ${b.car.hits || 'nenhuma'}.`, `Crashes: you ${a.car.hits}, it ${b.car.hits}.`)} ${slideText(a)}</p><canvas></canvas><div class="row"><button type="button" class="main" ${L(`data-again>De novo<`, `data-again>Again<`)}/button>${next ? `<button type="button" data-next>${L("Próxima", "Next")}: ${next.name}</button>` : ''}<button type="button" ${L(`data-see>Ver o cérebro dela<`, `data-see>See its brain<`)}/button><button type="button" ${L(`data-pick>Trocar rival<`, `data-pick>Change rival<`)}/button></div>`; e.hidden = false; gapChart(e.querySelector('canvas'), S.gaps);
  e.querySelector('[data-again]').addEventListener('click', raceStart); e.querySelector('[data-pick]').addEventListener('click', () => enter('race')); e.querySelector('[data-next]')?.addEventListener('click', () => { rivalKey = next.key; raceStart(); });
  e.querySelector('[data-see]').addEventListener('click', () => { brainRoad = String(raceRoad); enter('brain', { weights: S.rival.weights, value: S.rival.gen !== undefined ? String(S.rival.gen) : S.rival.key }); });
}

// Assistir --------------------------------------------------------------------------------------
// As IAs correm sozinhas. No servidor de desenvolvimento entra também a rede que está treinando agora.
async function liveNet() {
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return null;
  for (const n of ['desafiante']) try { const q = await fetch(`train/runs/${n}/run.json`); if (q.ok) { const { best } = await q.json(); if (best?.w) return { weights: unpack(best.w), time: best.time }; } } catch { /* sem treino em andamento */ }
  return null;
}
async function enterWatch() {
  useTrack(serra); S.view = 'drone'; S.rest = null; const list = T.levels.slice(1).map((l, i) => aiRunner(T.at(l.gen).weights, { name: levelName(l.name), paint: paintOf(genColor(0.25 + i * 0.35), RIDES[i + 1]), color: genColor(0.25 + i * 0.35), d: i % 2 ? 2 : -2 }));
  if (T.champion) list.unshift(aiRunner(T.champion.weights, { name: L('Lenda da Serra', 'Mountain Legend'), paint: PAINT.legend, color: [1, 0.3, 0.55] }));
  setRunners(list); watchList(); const live = await liveNet(); if (!live || S.mode !== 'watch') return;
  list.splice(1, 0, aiRunner(live.weights, { name: L('Desafiante (treinando)', 'Challenger (training)'), paint: paintOf([0.9, 0.95, 1]), color: [0.95, 0.97, 1] })); setRunners(list); watchList();
}
function watchList() {
  $('#labels').innerHTML = S.runners.map((r) => `<span style="color:${css(r.color)}">${r.name}</span>`).join('');
  $('#watch').innerHTML = S.runners.map((r, i) => `<button type="button" data-i="${i}" aria-pressed="${i === S.focus}"><i style="background:${css(r.color)}"></i><b>${r.name}</b><span></span></button>`).join('');
}
$('#watch').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.focus = +b.dataset.i; stage.cut(); watchList(); b.blur(); });

// Relógio ---------------------------------------------------------------------------------------
const GHOST = 'touge.volta.3'; let withAi = true;
// Volta guardada só vale se for uma lista de comandos dentro dos limites.
function savedLap() { const g = store.read(GHOST); return g && Number.isFinite(g.time) && g.time > 0 && Array.isArray(g.tape) && g.tape.length < 60000 && g.tape.every((q) => Array.isArray(q) && q.length === 5 && q.every(Number.isFinite) && q[0] > 0 && q.slice(1).every((v) => Math.abs(v) <= 1)) ? { time: g.time, tape: g.tape } : null; }
function enterTrial() {
  useTrack(serra); S.view = 'chase'; const best = savedLap(), list = [runner(L('você', 'you'), human, { paint: myCar(), color: [0.78, 0.7, 1] })]; list[0].player = true;
  if (withAi) { const r = aiRunner((T.champion ?? T.final).weights, { name: T.champion ? L('Lenda da Serra', 'Mountain Legend') : L('IA final', 'final AI'), paint: PAINT.legend, color: [1, 0.3, 0.55] }); r.ghost = true; list.push(r); }
  if (best) { const g = runner(L('sua melhor', 'your best'), tapeDriver(best.tape), { paint: paintOf([0.62, 0.36, 1], garage().shape), color: [0.62, 0.36, 1] }); g.ghost = true; list.push(g); }
  mini.setNet(T.final.weights, profile(T.final.weights)); agree.sum = agree.n = 0; setRunners(list); S.phase = 'ready'; $('#place').textContent = L('Acelere para largar', 'Hit the throttle to start');
}
function trialResult() {
  if (S.mode !== 'trial' || !S.runners[0]?.finish) return; const a = S.runners[0], old = savedLap(), record = !old || a.finish < old.time, tape = S.tape.slice(); if (record) store.write(GHOST, { time: a.finish, tape });
  const e = $('#result'); e.innerHTML = `<h2>${clock(a.finish)}</h2><p>${record ? (old ? L(`Melhor volta, ${num(old.time - a.finish, 2)} s mais rápida que a anterior.`, `New best, ${num(old.time - a.finish, 2)} s faster than before.`) : L('Primeira volta guardada. Agora você corre contra ela.', 'First run saved. Now you race against it.')) : L(`Faltaram ${num(a.finish - old.time, 2)} s para a sua melhor, ${clock(old.time)}.`, `${num(a.finish - old.time, 2)} s off your best, ${clock(old.time)}.`)}${L(` A Lenda da Serra faz `, ` The Mountain Legend does `)}${clock((T.champion ?? T.levels.at(-1)).time)}. ${slideText(a)}</p>${L(`<p>Em ${num(agree.sum / Math.max(1, agree.n) * 100, 0)}% da volta, você e a rede fariam a mesma coisa com volante e freio.</p>`, `<p>For ${num(agree.sum / Math.max(1, agree.n) * 100, 0)}% of the run, you and the network would do the same with steering and brakes.</p>`)}<div class="row"><button type="button" class="main" ${L(`data-again>De novo<`, `data-again>Again<`)}/button><button type="button" ${L(`data-ai aria-pressed="${withAi}">Fantasma da IA<`, `data-ai aria-pressed="${withAi}">AI ghost<`)}/button><button type="button" data-menu>Menu</button></div>`; e.hidden = false;
  e.querySelector('[data-again]').addEventListener('click', () => enter('trial')); e.querySelector('[data-menu]').addEventListener('click', () => enter('menu')); e.querySelector('[data-ai]').addEventListener('click', (q) => { withAi = !withAi; q.target.setAttribute('aria-pressed', withAi); });
}

// Evolução --------------------------------------------------------------------------------------
const lastGen = T.checkpoints.at(-1).gen, scale = (g) => Math.pow(g / lastGen, 0.45); let showGen = 0;
$('#e-gen').max = T.checkpoints.length - 1;
function enterEvolution() {
  useTrack(serra); S.view = 'drone'; const gens = T.story.map((g) => T.at(g)); if (!S.picked) S.picked = T.checkpoints.indexOf(T.at(T.story[1])); $('#e-gen').value = S.picked;
  const free = T.checkpoints[S.picked], all = [...new Set([...gens, free])].sort((a, b) => a.gen - b.gen); S.shown = all;
  setRunners(all.map((c, i) => aiRunner(c.weights, { name: L(`geração ${c.gen}`, `generation ${c.gen}`), paint: paintOf(genColor(scale(c.gen))), color: genColor(scale(c.gen)), d: ((i % 3) - 1) * 2.4 }))); S.focus = all.indexOf(free); showGen = free.gen; evoPanel();
  $('#labels').innerHTML = S.runners.map((r) => `<span style="color:${css(r.color)}">${r.name}</span>`).join('');
}
function evoPanel() {
  $('#e-genout').textContent = showGen; $('#e-list').innerHTML = S.runners.map((r, i) => `<button type="button" data-i="${i}" aria-pressed="${i === S.focus}"><i style="background:${css(r.color)}"></i><b>${r.name}</b><span></span></button>`).join('');
  drawCurve($('#curve'), S.shown.map((c) => ({ x: c.gen, y: c.val.speed, color: css(genColor(scale(c.gen))), line: c.gen === showGen }))); weightMap($('#weights'), T.at(showGen).weights);
}
function drawCurve(canvas, marks = []) {
  lines(canvas, { xMax: lastGen, yMax: 100, series: [{ name: L('média (km/h)', 'average (km/h)'), color: '#8ff6ea', width: 2.4, pts: T.checkpoints.map((c) => [c.gen, c.val.speed]) }, { name: L('de lado (%)', 'sideways (%)'), color: '#b18cff', width: 2, pts: T.checkpoints.map((c) => [c.gen, c.val.driftPct]) }, { name: L('batidas por km', 'crashes per km'), color: '#ff3b78', width: 1.6, pts: T.checkpoints.map((c) => [c.gen, c.val.hitsPerKm]) }], marks });
}
$('#e-gen').addEventListener('input', (e) => { const c = T.checkpoints[+e.target.value]; showGen = c.gen; $('#e-genout').textContent = c.gen; weightMap($('#weights'), c.weights); drawCurve($('#curve'), [{ x: c.gen, y: c.val.speed, color: css(genColor(scale(c.gen))), line: true }]); });
$('#e-gen').addEventListener('change', (e) => { S.picked = +e.target.value; enter('evolution'); });
$('#e-list').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.focus = +b.dataset.i; showGen = S.shown[S.focus].gen; stage.cut(); evoPanel(); });
$('#e-again').addEventListener('click', relaunch); $('#e-open').addEventListener('click', () => enter('brain', { weights: S.shown[S.focus].weights, value: String(S.shown[S.focus].gen) }));

// Laboratório -----------------------------------------------------------------------------------
let labShow = 0, labInfo = null;
const lab = createLab((q) => { labInfo = q; if (S.mode === 'lab') { labPanel(); if (performance.now() - labShow > 11000 || q.gen <= 3) labStage(); } if (q.gen % 5 === 0 || q.gen < 5) saveMyBrain(lab.evo.mean, { gen: lab.evo.gen, seed: lab.evo.seed }); });
const labOptions = () => ({ drift: +$('#l-drift').value, sigma: +$('#l-sigma').value, sigmaEnd: +$('#l-sigma').value * 0.4 });
function labKnobs() { for (const id of ['l-drift', 'l-sigma']) { const i = $('#' + id); i.previousElementSibling.textContent = num(+i.value, id === 'l-drift' ? 1 : 2); } }
function enterLab() { if (!lab.evo) lab.reset(labOptions(), +$('#l-seed').value); useTrack(road('8')); S.view = 'chase'; $('#l-pop').textContent = lab.evo.size; labKnobs(); labStage(); labPanel(); }
function labStage() {
  labShow = performance.now(); const w = Float64Array.from(lab.evo.mean), list = [aiRunner(w, { name: L(`rede-mãe, geração ${lab.evo.gen}`, `parent, generation ${lab.evo.gen}`), paint: paintOf([0.42, 0.98, 0.88]), color: [0.42, 0.98, 0.88] })];
  // Alguns mutantes de verdade, sorteados em volta da rede-mãe.
  for (let k = 0; k < 4; k++) list.push(aiRunner(w.map((v) => v + (Math.random() + Math.random() + Math.random() - 1.5) * 2 * lab.evo.cfg.sigma), { name: '', paint: paintOf([0.45, 0.25, 0.8]), color: [0.6, 0.4, 1], d: (k % 2 ? 1 : -1) * (1 + (k >> 1)), lights: false }));
  setRunners(list); $('#labels').innerHTML = `<span style="color:${css(list[0].color)}">${list[0].name}</span>`;
}
function labPanel() {
  const e = lab.evo, c = lab.curve; $('#l-run').textContent = lab.running ? L('Parar', 'Stop') : e.gen ? L('Continuar', 'Resume') : L('Começar', 'Start');
  $('#l-stats').innerHTML = labInfo && e.gen ? `${L(`Geração <b>${e.gen}</b>. Melhor mutante: <b>${num(labInfo.best, 0)}</b> pontos; o do meio, <b>${num(labInfo.median, 0)}</b>.<br>${num(e.gen * e.size * e.cfg.roads, 0)} corridas até aqui, ${num(labInfo.ms / 1000, 1)} s por geração em ${lab.cores} núcleos.`, `Generation <b>${e.gen}</b>. Best mutant: <b>${num(labInfo.best, 0)}</b> points; the median one, <b>${num(labInfo.median, 0)}</b>.<br>${num(e.gen * e.size * e.cfg.roads, 0)} runs so far, ${num(labInfo.ms / 1000, 1)} s per generation on ${lab.cores} cores.`)}` : L('A rede nasce com números sorteados. A nota é a distância até a primeira batida, mais o prêmio por andar de lado nas curvas.', 'The network is born with random numbers. Its score is the distance until the first crash, plus the reward for going sideways in corners.');
  lines($('#l-curve'), { xMax: Math.max(40, c.length), yMax: Math.max(200, ...c.map((q) => q[0])) * 1.08, series: [{ name: L('melhor mutante', 'best mutant'), color: '#b18cff', width: 1.4, pts: c.map((q, i) => [i + 1, q[0]]) }, { name: L('mutante do meio', 'median mutant'), color: '#8ff6ea', width: 2.2, pts: c.map((q, i) => [i + 1, q[1]]) }] }); weightMap($('#l-weights'), e.mean);
  $('#l-note').textContent = e.gen >= 5 ? L('A sua rede fica guardada neste navegador e já aparece como rival na corrida.', 'Your network is saved in this browser and already shows up as a rival in the race.') : L('As primeiras dezenas de gerações batem muito. Costuma levar alguns minutos até ela completar curvas.', 'The first dozens of generations crash a lot. It usually takes a few minutes before it gets through corners.'); $('#l-open').disabled = $('#l-race').disabled = e.gen < 1;
}
$('#l-run').addEventListener('click', () => { if (lab.running) lab.stop(); else lab.start(); labPanel(); });
$('#l-reset').addEventListener('click', () => { lab.reset(labOptions(), Math.max(1, +$('#l-seed').value || 1)); labInfo = null; labStage(); labPanel(); });
for (const id of ['l-drift', 'l-sigma']) $('#' + id).addEventListener('input', () => { labKnobs(); lab.tweak(labOptions()); });
const keepMine = () => saveMyBrain(lab.evo.mean, { gen: lab.evo.gen, seed: lab.evo.seed });
$('#l-open').addEventListener('click', () => { keepMine(); enter('brain', { value: 'minha', weights: Float64Array.from(lab.evo.mean) }); }); $('#l-race').addEventListener('click', () => { keepMine(); enter('race', { rival: 'minha' }); });

// ---- Quadro a quadro --------------------------------------------------------------------------
let startedAt = 0, last = performance.now(), frames = 0, fpsAt = last, uiAt = 0, capAt = 0, netAt = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; if (document.hidden) return;
  if (S.phase === 'count') { S.wait -= dt; const n = Math.ceil(S.wait); $('#count').textContent = n > 0 && n <= 3 ? n : ''; if (S.wait <= 0) { S.phase = 'run'; S.go = 0.8; $('#count').textContent = L('Vai', 'Go'); } }
  else if (S.go > 0) { S.go -= dt; if (S.go <= 0) $('#count').textContent = ''; }
  if (!S.paused) { S.acc = (S.acc ?? 0) + dt * S.speed; while (S.acc >= DT) { tick(); S.acc -= DT; } }
  if (S.mode === 'watch' && S.rest && S.clock > S.rest) { S.rest = null; relaunch(); }
  const lead = S.runners[S.focus] ?? S.runners[0];
  if (S.mode === 'watch' && S.runners.some((r) => r.over)) { for (const r of S.runners) if (r.over) { r.over = false; placeCar(r.car, S.track, S.track.length - 20, r.d, 0); stage.keep(r); S.rest ??= S.clock + 16; } } else if (S.mode !== 'race' && S.mode !== 'trial' && lead && (lead.over || (S.clock > 6 && speedOf(lead.car) < 0.3 && !['evolution', 'watch', 'garage'].includes(S.mode) && lead.idle++ > 240))) { lead.over = false; lead.idle = 0; relaunch(); }
  for (const r of S.runners) { r.idle ??= 0; if (speedOf(r.car) > 0.5) r.idle = 0; if (r.over) { r.over = false; if (S.mode === 'race' || S.mode === 'trial') { placeCar(r.car, S.track, S.track.length - 20, r.d, 0); stage.keep(r); } } }
  let shown = null, saved = null; if (S.mode === 'brain' && S.paused && S.hist[S.cursor]) { shown = S.hist[S.cursor]; saved = S.runners[0].car; S.runners[0].car = shown.car; stage.keep(S.runners[0]); }
  overlay(now); fade(); stage.render(S.paused ? 1 : S.acc / DT, S.paused ? dt : dt * S.speed, { focus: S.focus, view: (S.mode === 'race' || S.mode === 'trial' || S.mode === 'watch') && lead.finish ? 'finish' : S.view, still: S.paused });
  hud(now); if (saved) S.runners[0].car = saved;
  audio.update(lead.car, lead.ctl.throttle ?? 0, speedOf(lead.car), S.paused || S.mode === 'menu' || S.mode === 'how' || S.mode === 'garage' || !$('#setup').hidden, rivalSound());
  if (++frames && now - fpsAt > 1000) { window.__fps = frames * 1000 / (now - fpsAt); if (now - startedAt > 4000 && !S.busy && stage.tuneQuality(window.__fps)) slowTip(); frames = 0; fpsAt = now; }
}
function rivalSound() { if (S.mode !== 'race' || !S.runners[1]) return null; const a = S.runners[0].car, b = S.runners[1], dx = b.car.x - a.x, dz = b.car.z - a.z, d = Math.hypot(dx, dz) || 1; return { car: b.car, ctl: b.ctl, distance: d, side: (-Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz) / d }; }
const GREEN = [0.35, 1, 0.8], RED = [1, 0.12, 0.35]; let pathAt = 0, pathA = null, pathB = null;
function overlay(now) {
  const o = stage.overlay; o.begin(); const i = S.mode === 'race' && document.body.classList.contains('showbrain') ? 1 : S.mode === 'brain' || S.mode === 'menu' ? 0 : -1, r = S.runners[i];
  if (r?.view?.x !== undefined) {
    if (S.paused || !r.view.x) for (const k in r.view) r.view[k] = r.car[k];
    const pull = i === 0 && S.mode === 'brain' ? net.pull.subarray(net.output * SENSORS.length) : null; o.rays(r, S.track, S.mask?.inOff, pull); o.notes(r, S.track, S.mask?.inOff, pull);
    if (S.mode === 'brain') {
      const ph = S.paused && S.hist[S.cursor] ? S.hist[S.cursor].phase - 1 : r.drive.phase(), off = offParts().length;
      if (now - pathAt > 60) { pathAt = now; pathA = foresee(r.car, S.track, S.weights, null, ph); pathB = off ? foresee(r.car, S.track, S.weights, S.mask, ph) : null; }
      if (pathA) o.path(pathA, GREEN, 0.6); if (pathB) o.path(pathB, RED, 1, 0.12);
    }
  } o.end();
}
// Não há contato entre os carros: quando um passa por dentro do outro, o da IA some aos poucos.
function fade() { const me = S.runners[S.focus]; for (const r of S.runners) { let f = 1; if (r !== me && me) { const eye = stage.camera.position, d = Math.min(Math.hypot(r.car.x - me.car.x, r.car.z - me.car.z), Math.hypot(r.car.x - eye.x, r.car.y - eye.y, r.car.z - eye.z) - 2.5); f = r.ghost ? 0.5 * Math.min(1, Math.max(0.15, (d - 1.5) / 5)) : Math.min(1, Math.max(0.12, (d - 1.7) / 2.2)); } r.model.uniforms.uFade.value = f; } }
function hud(now) {
  const a = S.runners[S.focus] ?? S.runners[0], v = speedOf(a.car), playing = S.mode === 'race' || S.mode === 'trial';
  if (S.mode !== 'menu' && S.mode !== 'how' && S.mode !== 'lab') { drawDash({ rpm: a.car.rpm, kmh: v * 3.6, gear: a.car.gear, drift: v > 3 ? -a.car.beta * 57.3 : 0 }); $('#time').textContent = clock(a.finish && playing ? a.finish : S.paused ? S.hist[S.cursor]?.clock ?? 0 : S.clock); }
  if (S.mode === 'trial' && document.body.classList.contains('showbrain')) {
    sense(a.car, S.track, advice.x); const y = forward(T.final.weights, advice); mini.draw(advice);
    if (now - capAt > 200 && (capAt = now)) $('#mini figcaption').textContent = L(`No seu lugar ela faria: volante ${Math.abs(y[0]) < 0.06 ? 'reto' : `${num(Math.abs(y[0]) * 100, 0)}% para a ${y[0] > 0 ? 'direita' : 'esquerda'}`}, ${y[2] > 0.05 ? `freio ${num(y[2] * 100, 0)}%` : `gás ${num(Math.max(0, y[1]) * 100, 0)}%`}${y[3] > 0.5 ? ', freio de mão' : ''}.`, `In your place it would: steer ${Math.abs(y[0]) < 0.06 ? 'straight' : `${num(Math.abs(y[0]) * 100, 0)}% ${y[0] > 0 ? 'right' : 'left'}`}, ${y[2] > 0.05 ? `brake ${num(y[2] * 100, 0)}%` : `throttle ${num(Math.max(0, y[1]) * 100, 0)}%`}${y[3] > 0.5 ? ', pull the handbrake' : ''}.`);
  } else if (S.mode === 'menu' || document.body.classList.contains('showbrain')) { const r = S.runners[S.mode === 'race' ? 1 : 0], st = r.drive.state; mini.draw(st); if (now - capAt > 200 && (capAt = now)) { const y = st.y; $('#mini figcaption').textContent = L(`Rede real, agora: volante ${num(Math.abs(y[0]) * 100, 0)}% para a ${y[0] > 0 ? 'direita' : 'esquerda'}, gás ${num(Math.max(0, y[1]) * 100, 0)}%, freio ${num(Math.max(0, y[2]) * 100, 0)}%${y[3] > 0.5 ? ', freio de mão puxado' : ''}.`, `The real network, right now: steering ${num(Math.abs(y[0]) * 100, 0)}% ${y[0] > 0 ? 'right' : 'left'}, throttle ${num(Math.max(0, y[1]) * 100, 0)}%, brake ${num(Math.max(0, y[2]) * 100, 0)}%${y[3] > 0.5 ? ', handbrake on' : ''}.`); } }
  if (S.mode === 'brain') { if (now - netAt > 30) { netAt = now; net.draw(liveState(), S.mask); } }
  if (S.mode === 'evolution' || S.mode === 'lab' || S.mode === 'watch') $$('#labels span').forEach((e, i) => { const c = S.runners[i].view, [x, y, z] = stage.project(c.x, c.y + 1.75, c.z); e.style.display = z < 1 ? '' : 'none'; e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; });
  if (now - uiAt < 110) return; uiAt = now;
  { const d = playing && a.slide, e = $('#slide'); e.textContent = d ? (d.now > 8 ? L(`${num(d.now, 0)} m de lado, ${num(Math.abs(a.car.beta) * 57.3, 0)}°`, `${num(d.now, 0)} m sideways, ${num(Math.abs(a.car.beta) * 57.3, 0)}°`) : d.note > 0 ? L(`Deriva de ${num(d.last, 0)} m`, `${num(d.last, 0)} m drift`) : '') : ''; e.classList.toggle('kept', !!d && d.now <= 8); }
  if (S.mode !== 'menu' && S.mode !== 'how' && S.mode !== 'garage') minimap($('#map'), S.track, S.runners.filter((r) => r.name).map((r, i) => ({ x: r.car.x, z: r.car.z, color: css(r.color), r: i === S.focus ? 6 : 4.5 })).reverse());
  if (S.track.places && S.phase === 'run' && S.mode !== 'lab') $('#place').textContent = S.track.places.reduce((p, q) => (a.car.loc.s >= q[0] ? q : p))[1]; else if (S.phase === 'run') $('#place').textContent = S.track.title;
  if (S.mode === 'race' && S.phase === 'run' && S.runners.length > 1 && !a.finish) { const g = gapNow(), e = $('#gap'); e.textContent = Math.abs(g) < 0.02 ? '' : `${num(Math.abs(g), 2)} s ${g > 0 ? L(L('na frente', 'in the lead'), 'ahead') : L('atrás', 'behind')}`; e.className = g > 0 ? 'ahead' : 'behind'; S.gaps.push([Math.max(0, a.car.loc.s - S.track.startS), g]); }
  if (S.mode === 'trial' && S.phase === 'run' && S.runners.length > 1) { const g = S.runners.at(-1), m = Math.min(a.mark, g.mark), q = g.times[m] - a.times[m], e = $('#gap'); if (m > 20) { e.textContent = L(`${signed(-q)} s da ${g.name}`, `${signed(-q)} s vs ${g.name}`); e.className = q > 0 ? 'ahead' : 'behind'; } }
  if (S.mode === 'brain') { const st = liveState(); fillDetail(); lens(st); showReasons(st); history($('#history'), S.hist, S.cursor); const s = $('#b-scrub'); s.max = Math.max(0, S.hist.length - 1); if (!S.paused) s.value = s.max; else if (+s.value !== S.cursor) s.value = S.cursor; $('#b-ago').textContent = S.cursor >= S.hist.length - 1 ? 'agora' : `\u2212${num((S.hist.length - 1 - S.cursor) / 30, 1)} s`; }
  if (S.mode === 'watch') { const order = S.runners.map((r, i) => i).sort((x, y) => (S.runners[x].finish || 1e6 - S.runners[x].car.loc.s) - (S.runners[y].finish || 1e6 - S.runners[y].car.loc.s)), first = S.runners[order[0]]; $$('#watch button').forEach((b, i) => { const r = S.runners[i], m = Math.floor(Math.min(r.mark, first.mark)); b.style.order = order.indexOf(i); b.querySelector('span').textContent = r.finish ? clock(r.finish) : r === first ? L('na frente', 'in the lead') : `+${num(Math.max(0, S.clock - first.times[m]), 1)} s`; }); }
  if (S.mode === 'evolution') $$('#e-list button').forEach((b, i) => { const r = S.runners[i], t = b.querySelector('span'); t.textContent = r.finish ? L(`chegou em ${clock(r.finish)}${r.crash ? `, bateu a ${num(r.crash, 0)} m` : ', sem bater'}`, `finished in ${clock(r.finish)}${r.crash ? `, crashed at ${num(r.crash, 0)} m` : ', no crashes'}`) : r.crash ? L(`bateu a ${num(r.crash, 0)} m; está em ${num(r.car.loc.s, 0)} m`, `crashed at ${num(r.crash, 0)} m; now at ${num(r.car.loc.s, 0)} m`) : L(`${num(r.car.loc.s, 0)} m sem bater`, `${num(r.car.loc.s, 0)} m without crashing`); });
}

// ---- Comandos da interface --------------------------------------------------------------------
$$('[data-go]').forEach((b) => b.addEventListener('click', () => enter(b.dataset.go)));
const acts = {
  menu: () => enter('menu'), camera: () => { S.view = VIEWS[(VIEWS.indexOf(S.view) + 1) % VIEWS.length]; stage.cut(); }, sound: () => { audio.start(); $('[data-act=sound]').textContent = audio.mute() ? L('Sem som', 'Muted') : L('Som', 'Sound'); $('[data-act=music]').setAttribute('aria-pressed', false); }, music: () => { $('[data-act=music]').setAttribute('aria-pressed', audio.music()); }, brain: () => { if (S.mode === 'race' || S.mode === 'trial') document.body.classList.toggle('showbrain'); },
  restart: () => { $('#result').hidden = true; if (S.mode === 'race') raceStart(); else if (S.mode === 'trial') enter('trial'); else { pause(false); relaunch(); } },
};
$$('[data-act]').forEach((b) => b.addEventListener('click', () => { acts[b.dataset.act](); b.blur(); }));
input.on('Escape', acts.menu); input.on('KeyR', () => { if (S.mode !== 'menu' && S.mode !== 'how' && $('#setup').hidden) acts.restart(); }); input.on('KeyC', () => { if (S.mode !== 'menu') acts.camera(); }); input.on('KeyM', acts.sound); input.on('KeyN', acts.music); input.on('KeyB', acts.brain); input.on('KeyP', () => { if (S.mode === 'brain') pause(!S.paused); });
$('#b-pause').addEventListener('click', () => pause(!S.paused)); $('#b-slow').addEventListener('click', (e) => { S.speed = S.speed === 1 ? 0.2 : 1; e.target.setAttribute('aria-pressed', S.speed !== 1); });
$('#b-scrub').addEventListener('input', (e) => { const v = +e.target.value; if (!S.paused) pause(true); S.cursor = v; pathAt = 0; stage.cut(); });
$('#b-gen').addEventListener('change', (e) => openBrain(brainChoices().find((c) => c.value === e.target.value)?.weights ?? S.weights)); $('#b-road').addEventListener('change', (e) => { brainRoad = e.target.value; useTrack(road(brainRoad)); openBrain(S.weights); }); $('#b-all').addEventListener('click', testAll);
$('#offlist').addEventListener('click', (e) => { const k = e.target.dataset.off; if (k) toggle(k[0], +k.slice(1)); });
for (const t of ['keydown', 'pointerdown']) addEventListener(t, () => audio.start());
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); }); if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('resize', () => { if (S.mode === 'evolution') evoPanel(); if (S.mode === 'lab') labPanel(); });

translatePage(); $('#lang').textContent = L('English', 'Português'); $('#lang').addEventListener('click', switchLang);
// Qualidade: automática, leve ou bonita. E um aviso quando o navegador não usa a placa de vídeo.
const GFX = [[null, L('automático', 'auto')], [0, L('leve', 'light')], [2, L('bonito', 'best')]];
let gfx = Math.max(0, GFX.findIndex((g) => g[0] === (store.read('touge.graficos')?.v ?? null)));
function showGfx() { $('#gfx').textContent = L('Gráficos: ', 'Graphics: ') + GFX[gfx][1]; stage.setQuality(GFX[gfx][0]); }
$('#gfx').addEventListener('click', () => { gfx = (gfx + 1) % GFX.length; store.write('touge.graficos', { v: GFX[gfx][0] }); showGfx(); if (GFX[gfx][0] === null) stage.benchmark(); });
let warned = false;
function slowTip() {
  if (warned) return; warned = true; const e = $('#slowtip'); e.hidden = false;
  e.querySelector('p').textContent = L('O jogo está lento porque este navegador parece não estar usando bem a placa de vídeo. Abra as configurações do navegador, procure por "aceleração" e ligue a aceleração por hardware. Em notebook com duas placas, escolha a de alto desempenho para o navegador em Configurações do Windows, Tela, Elementos gráficos.', 'The game is slow because this browser does not seem to be making good use of the graphics card. Open the browser settings, search for "acceleration" and turn hardware acceleration on. On laptops with two graphics cards, pick the high performance one for the browser in Windows Settings, Display, Graphics.');
  e.querySelector('button').textContent = L('Entendi', 'Got it');
}
$('#slowtip button').addEventListener('click', () => { $('#slowtip').hidden = true; });
enter('menu'); showGfx(); window.__bench = stage.benchmark(); if (/swiftshader|llvmpipe|basic render|software/i.test(stage.gpu)) { slowTip(); } startedAt = performance.now(); requestAnimationFrame(frame); document.body.classList.remove('loading');
const start = new URLSearchParams(location.search).get('modo'); if (['brain', 'race', 'watch', 'garage', 'evolution', 'lab', 'trial', 'how'].includes(start)) enter(start);
