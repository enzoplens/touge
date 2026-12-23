// Junta o treino e as comparações no arquivo que o jogo carrega: data/brain.json
//   node train/export.mjs principal
import fs from 'node:fs';
import { exam, summary, TEST } from './exam.mjs';
import { ruleDriver } from '../src/ai/driver.js';
import { newMask, profileNet, lapWith } from '../src/ai/explain.js';
import { roadFor } from './exam.mjs';
import { SENSORS } from '../src/ai/sensors.js';

const load = (n) => { const f = new URL(`./runs/${n}/run.json`, import.meta.url); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : null; };
const net = (c) => { const b = Buffer.from(c.w, 'base64'); return Float64Array.from(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); };
const main = load(process.argv[2] ?? 'principal'), r3 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v]));
const bestOf = (run) => run.checkpoints.find((c) => c.gen === run.chosen);
const final = bestOf(main), weights = net(final);

const rate = (w, linear, driver) => { const t = exam(w, linear, TEST, driver), s = exam(w, linear, ['serra'], driver)[0]; return { test: r3(summary(t)), serra: r3({ finished: s.finished, time: s.time, hits: s.hits, drift: s.drift, angle: s.angle, s: s.s }) }; };
const table = [{ id: 'final', name: 'Rede evoluída', gens: main.cfg.generations, ...rate(weights, false) }, { id: 'regras', name: 'Piloto de regras feito à mão', ...rate(null, false, ruleDriver()) }];
for (const [id, run, name] of [['semente2', 'semente-2', 'Rede evoluída, treino curto'], ['semderiva', 'sem-deriva', 'Treino curto, sem prêmio por deriva'], ['linear', 'linear', 'Treino curto, rede linear'], ['aleatoria', 'aleatoria', 'Busca aleatória, mesmas corridas do treino curto']]) {
  const q = load(run); if (q) table.push({ id, name, gens: q.cfg.generations, ...rate(net(bestOf(q)), q.cfg.linear) });
}
const seeds = [main, load('semente-2'), load('semente-3')].filter(Boolean).map((q) => ({ seed: q.seed, chosen: q.chosen, gens: q.cfg.generations, val: q.checkpoints.map((c) => [c.gen, c.val.speed, c.val.hitsPerKm]), ...rate(net(bestOf(q)), false) }));

// Tempo de cada geração na serra. Só é medido aqui, depois do treino: a serra nunca escolhe nada.
const serra = main.checkpoints.map((c) => { const q = exam(net(c), false, ['serra'])[0]; return { gen: c.gen, finished: q.finished, time: +q.time.toFixed(2), hits: q.hits, s: +q.s.toFixed(0), drift: +q.drift.toFixed(1), angle: +q.angle.toFixed(0) }; });
serra.forEach((q, i) => { main.checkpoints[i].serra = q; });

// Níveis: gerações reais cujo tempo na serra chega mais perto de cada degrau.
const end = serra.find((q) => q.gen === main.chosen), order = [end];
for (const k of [1.05, 1.13, 1.25]) {
  const c = serra.filter((q) => q.finished && q.gen < main.chosen && q.time > end.time * 1.015 && !order.includes(q));
  if (c.length) order.push(c.reduce((a, b) => (Math.abs(b.time - end.time * k) < Math.abs(a.time - end.time * k) ? b : a)));
}
order.sort((a, b) => b.time - a.time);
const names = ['Primeira noite', 'Já conhece freio', 'Pega o ritmo', 'Dona da serra'];
const levels = order.map((q, i) => ({ gen: q.gen, name: names[names.length - order.length + i], time: q.time, note: `${q.hits ? q.hits + (q.hits === 1 ? ' batida' : ' batidas') : 'Sem bater'} na serra, ${q.drift.toFixed(0)} s de lado.` }));
const firstDone = serra.find((q) => q.finished)?.gen ?? 20, story = [...new Set([0, Math.max(2, Math.round(firstDone / 2)), Math.max(8, firstDone), Math.round(main.chosen / 4), main.chosen])].sort((a, b) => a - b);

// Quanto cada sensor faz falta, em estradas de teste.
const p = profileNet(weights), roads = TEST.slice(0, 8), lapAll = (mask) => summary(roads.map((id) => ({ ...lapWith(weights, mask, roadFor(id)), road: id })));
const ablation = SENSORS.map((s, i) => { const m = newMask(p); m.inOff[i] = 1; return { id: s.id, name: s.name, ...r3(lapAll(m)) }; });
// A Lenda da Serra: rede treinada na própria pista do jogo. Fica fora da tabela de generalização.
// Vale a volta limpa mais rápida entre todas as linhagens.
const lines = ['lenda', 'torneio-1', 'rapida', 'longa', 'longa-2', 'longa-3', 'torneio-2', 'torneio-3', 'torneio-4'], tries = lines.map(load).filter((q) => q?.best?.w), L = tries.reduce((a, b) => (!a || b.best.time < a.best.time ? b : a), null);
const lapsOf = (q) => q.laps ?? (q.curve.length - 1) * q.cfg.pairs * 2 * (q.cfg.home === true ? 2 : 1), story2 = []; let run = 0, record = 1e9;
for (const q of tries) { const steps = q.log ? q.log.map((x) => [x.laps, x.best]) : q.curve.filter((_, i) => i % 5 === 0).map((c) => [lapsOf(q) * c[0] / (q.curve.length - 1), c[1] || 1e9]); for (const [n, t] of steps) { if (t < record) { record = t; story2.push([Math.round(run + n), +t.toFixed(2)]); } } run += lapsOf(q); }
if (story2.length) story2.push([Math.round(run), +record.toFixed(2)]); let champion = null;
if (L?.best?.w) {
  const w = net(L.best), q = exam(w, false, ['serra'])[0], t = summary(exam(w, false, TEST));
  champion = { laps: Math.round(run), from: L.name, log: story2, time: +q.time.toFixed(2), hits: q.hits, drift: +q.drift.toFixed(1), top: +q.top.toFixed(0), test: r3(t), w: L.best.w };
  console.log('Lenda da Serra', { ...champion, w: undefined, log: undefined });
}
const out = { champion, seed: main.seed, cfg: main.cfg, seconds: main.seconds, episodes: main.episodes, chosen: main.chosen, table, seeds, levels, story, ablation: { base: r3(lapAll(null)), rows: ablation }, curve: main.curve, checkpoints: main.checkpoints };
fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true }); fs.writeFileSync(new URL('../data/brain.json', import.meta.url), JSON.stringify(out));
console.table(table.map((q) => ({ nome: q.name, chegou: q.test.finished, kmh: q.test.speed, batidasKm: q.test.hitsPerKm, lado: q.test.driftPct, serra: q.serra.finished ? q.serra.time : 'não', batidas: q.serra.hits })));
console.log(levels, story, 'data/brain.json', (fs.statSync(new URL('../data/brain.json', import.meta.url)).size / 1024).toFixed(0) + ' KB');
