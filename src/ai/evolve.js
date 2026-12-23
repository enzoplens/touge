// Estratégia evolutiva (Salimans et al., 2017, "Evolution Strategies as a Scalable Alternative to
// Reinforcement Learning"). A cada geração nascem mutantes em pares espelhados (+ruído, -ruído),
// todos correm as MESMAS estradas, e a rede-mãe anda na direção média de quem foi melhor.
// Não há gradiente do simulador, nem exemplos de como dirigir: só a nota final de cada corrida.
//
// O mesmo arquivo roda no treino em Node e no laboratório dentro do navegador.
import { pow } from '../sim/dmath.js';
import { rng, mix } from '../sim/random.js';
import { buildTrack, SERRA } from '../sim/track.js';
import { randomRoad } from '../sim/roads.js';
import { createCar, placeCar, stepCar, DT } from '../sim/car.js';
import { neuralDriver } from './driver.js';
import { N_PARAMS, initWeights } from './net.js';

export const CONFIG = Object.freeze({
  pairs: 64, roads: 6, seconds: 22, schools: 240,
  sigma: 0.10, sigmaEnd: 0.022, lr: 0.05, lrEnd: 0.007, decay: 0.002, generations: 700,
  // Nota: metros percorridos até o tempo acabar ou até a primeira batida, mais um prêmio por metro
  // feito de lado dentro de curva. Não há castigo: quem bate só deixa de ganhar o resto.
  drift: 2.5,
  // Especialista: além das estradas sorteadas, corre a serra inteira e a nota vira tempo de volta.
  home: false,
  linear: false, // verdadeiro só na comparação: tira a não linearidade dos neurônios
});

const roadCache = new Map();
function road(seed) {
  let t = roadCache.get(seed);
  if (!t) { t = buildTrack(randomRoad(seed)); roadCache.set(seed, t); if (roadCache.size > 600) roadCache.delete(roadCache.keys().next().value); }
  return t;
}

const car = createCar();
// Nota de uma rede numa estrada. É uma função pura: mesmos argumentos, mesma nota.
export function episode(weights, roadSeed, startSeed, cfg = CONFIG) {
  const track = road(roadSeed), r = rng(startSeed);
  // Parte de pontos, velocidades e ângulos diferentes: não dá para decorar a largada, e a rede
  // também aprende a sair de situação ruim.
  const s0 = r() < 0.3 ? track.startS : 14 + r() * (track.finishS - 260), v0 = r() < 0.3 ? 0 : r.range(5, 17), odd = r() < 0.25;
  placeCar(car, track, s0, odd ? r.range(-3.2, 3.2) : r.range(-1.8, 1.8), odd ? v0 * 0.4 : v0, odd ? r.range(-0.6, 0.6) : r.range(-0.12, 0.12));
  const drive = neuralDriver(weights, null, cfg.linear), start = car.loc.s, steps = Math.round(cfg.seconds / DT);
  let bonus = 0, s = start, still = 0, t = 0;
  for (; t < steps; t++) {
    stepCar(car, drive(car, track), track);
    const ds = car.loc.s - s; s = car.loc.s;
    if (car.hit > 0.3) break;
    const b = Math.abs(car.beta);
    // Só conta de lado em curva de verdade, para o lado certo, sem passar de uns 60 graus.
    const k = track.kappa[car.loc.i];
    if (cfg.drift && ds > 0 && b > 0.09 && b < 1.05 && (k > 0.018 || k < -0.018) && k * car.beta < 0) bonus += ds * cfg.drift * Math.min(1, (b - 0.09) / 0.4);
    still = car.vx < 1 ? still + 1 : 0;
    if (still > 300 || s > track.finishS + 60) break;
  }
  // Quem chega ao fim antes do tempo leva o que ainda andaria na mesma média.
  const meters = s - start, scale = s > track.finishS + 60 ? steps / Math.max(t, 1) : 1;
  return (meters + bonus) * scale;
}

// Volta completa na serra, das duas posições de largada do jogo. Bater encerra a volta.
let serra = null;
export function homeLap(weights, d) {
  serra ??= buildTrack(SERRA); placeCar(car, serra, serra.startS, d);
  const drive = neuralDriver(weights); let t = 0;
  while (t < 150 / DT && car.loc.s < serra.finishS) { stepCar(car, drive(car, serra), serra); t++; if (car.hit > 0.3 || (t > 600 && car.vx < 1)) return { time: 0, score: car.loc.s }; }
  const time = t * DT; return car.loc.s < serra.finishS ? { time: 0, score: car.loc.s } : { time, score: serra.finishS + (135 - time) * 40 };
}
export const homeScore = (w) => { const a = homeLap(w, 0), b = homeLap(w, -1.9); return { score: a.score + b.score, time: a.time && b.time ? Math.max(a.time, b.time) : 0 }; };

export function mutate(mean, genSeed, pair, sign, sigma, out) {
  const r = rng(mix(genSeed, pair + 1));
  for (let i = 0; i < N_PARAMS; i++) out[i] = mean[i] + sign * sigma * r.normal();
  return out;
}

export function schedule(cfg, gen) {
  const k = Math.min(1, gen / cfg.generations);
  return { sigma: cfg.sigma * pow(cfg.sigmaEnd / cfg.sigma, k), lr: cfg.lr * pow(cfg.lrEnd / cfg.lr, k) };
}
export function lessons(cfg, seed, gen) {
  const r = rng(mix(seed, gen + 1)), list = [];
  for (let k = 0; k < cfg.roads; k++) list.push([1000 + seed * 100000 + Math.floor(r() * cfg.schools), Math.floor(r() * 4294967295)]);
  return list;
}

const scratch = new Float64Array(N_PARAMS);
// Avalia um pedaço da população. Pode ser dividido entre quantos trabalhadores houver.
export function evaluate(mean, cfg, seed, gen, from, to) {
  const { sigma } = schedule(cfg, gen), les = lessons(cfg, seed, gen), gs = mix(seed + 77, gen), out = [];
  for (let m = from; m < to; m++) {
    mutate(mean, gs, m >> 1, m & 1 ? -1 : 1, sigma, scratch);
    let f = 0; for (const [a, b] of les) f += episode(scratch, a, b, cfg);
    if (les.length) f /= les.length;
    // 'alterna' larga de um lado nas gerações pares e do outro nas ímpares: metade do custo.
    if (cfg.home === 'alterna') f += homeLap(scratch, gen & 1 ? -1.9 : 0).score;
    else if (cfg.home) f += homeScore(scratch).score / 4;
    out.push(f);
  }
  return out;
}

export function createEvolution(cfg = CONFIG, seed = 1, from = null) {
  const mean = from ? Float64Array.from(from) : initWeights(mix(seed, 4242)), m1 = new Float64Array(N_PARAMS), m2 = new Float64Array(N_PARAMS);
  const evo = {
    cfg, seed, gen: 0, mean,
    size: cfg.pairs * 2,
    tell(scores) {
      const { sigma, lr } = schedule(cfg, evo.gen), n = scores.length, gs = mix(seed + 77, evo.gen);
      // Notas viram posições no ranking: um mutante sortudo não puxa a família inteira.
      const order = scores.map((f, i) => i).sort((a, b) => scores[a] - scores[b] || a - b), rank = new Float64Array(n);
      order.forEach((i, q) => { rank[i] = q / (n - 1) - 0.5; });
      const g = new Float64Array(N_PARAMS);
      for (let p = 0; p < cfg.pairs; p++) {
        const d = rank[p * 2] - rank[p * 2 + 1], r = rng(mix(gs, p + 1));
        for (let i = 0; i < N_PARAMS; i++) g[i] += d * r.normal();
      }
      const t = evo.gen + 1, c1 = 1 - pow(0.9, t), c2 = 1 - pow(0.99, t);
      for (let i = 0; i < N_PARAMS; i++) {
        const q = g[i] / (n * sigma) - cfg.decay * mean[i];
        m1[i] = 0.9 * m1[i] + 0.1 * q; m2[i] = 0.99 * m2[i] + 0.01 * q * q;
        mean[i] += lr * (m1[i] / c1) / (Math.sqrt(m2[i] / c2) + 1e-8);
      }
      evo.gen++;
      return { best: scores[order[n - 1]], median: scores[order[n >> 1]], worst: scores[order[0]] };
    },
  };
  return evo;
}
