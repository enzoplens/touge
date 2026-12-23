// Torneio de famílias. Dez linhagens nascem da rede mais rápida e só correm a serra.
// A cada rodada as quatro piores saem. Entram três cópias das melhores, com outro tamanho de mutação,
// e uma filha com a média dos pesos das três primeiras.
//   node train/tournament.mjs
import fs from 'node:fs';
import { createEvolution, homeScore, mutate, CONFIG } from '../src/ai/evolve.js';
import { N_PARAMS } from '../src/ai/net.js';
import { rng, mix } from '../src/sim/random.js';
import { createPool } from './pool.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k), v = process.argv[i + 1]; return i < 0 ? d : isNaN(+v) ? v : +v; };
const name = arg('name', 'torneio-1'), parents = String(arg('from', 'lenda')).split(','), home = arg('home', 'dupla') === 'alterna' ? 'alterna' : true;
const FAMILIES = arg('families', 10), ROUNDS = arg('rounds', 12), GENS = arg('gens', 12), PAIRS = arg('pairs', 20), seed = arg('seed', 9);
const read = (n) => { const f = new URL(`./runs/${n}/run.json`, import.meta.url); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : null; };
const unpack = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, pack = (w) => Buffer.from(Float32Array.from(w).buffer).toString('base64'), f32 = (w) => Float64Array.from(Float32Array.from(w));
const origins = parents.map((p) => read(p).best).sort((a, b) => a.time - b.time), origin = origins[0], dir = new URL(`./runs/${name}/`, import.meta.url), r = rng(seed), pool = createPool(arg('workers', 0) || undefined), t0 = Date.now(); fs.mkdirSync(dir, { recursive: true });
let best = { time: origin.time, w: origin.w, round: 0, family: 0 }, laps = 0, born = 0;
const family = (w, sigma, lr) => { const cfg = { ...CONFIG, home, drift: 0, roads: 0, pairs: PAIRS, generations: 1e6, sigma, sigmaEnd: sigma, lr, lrEnd: lr }; born++; return { id: born, cfg, evo: createEvolution(cfg, seed * 1000 + born, w), top: { time: 1e9, w } }; };
const consider = (f, w, round) => { const v = f32(w), q = homeScore(v); laps += 2; if (!q.time) return; if (q.time < f.top.time) f.top = { time: q.time, w: v }; if (q.time < best.time) best = { time: q.time, w: pack(v), round, family: f.id }; };
let all = Array.from({ length: FAMILIES }, () => family(unpack(origins[born % origins.length].w), r.range(arg('sigmaMin', 0.008), arg('sigmaMax', 0.035)), r.range(0.003, 0.014))); const log = [];
for (let round = 1; round <= ROUNDS; round++) {
  for (const f of all) f.top.time = 1e9;
  for (let g = 0; g < GENS; g++) {
    const jobs = all.flatMap((f) => Array.from({ length: PAIRS }, (_, k) => pool.run({ kind: 'evaluate', mean: f.evo.mean, cfg: f.cfg, seed: f.evo.seed, gen: f.evo.gen, from: k * 2, to: k * 2 + 2 }))), out = await Promise.all(jobs);
    all.forEach((f, i) => {
      const s = out.slice(i * PAIRS, (i + 1) * PAIRS).flat(); laps += s.length * 2;
      // O melhor mutante também pode virar recordista, não só a média da família.
      const m = s.indexOf(Math.max(...s)); consider(f, mutate(f.evo.mean, mix(f.evo.seed + 77, f.evo.gen), m >> 1, m & 1 ? -1 : 1, f.cfg.sigma, new Float64Array(N_PARAMS)), round);
      f.evo.tell(s); consider(f, f.evo.mean, round);
    });
  }
  all.sort((a, b) => a.top.time - b.top.time); log.push({ round, laps, best: +best.time.toFixed(3), families: all.map((f) => [f.id, +f.top.time.toFixed(3), +f.cfg.sigma.toFixed(4), +f.cfg.lr.toFixed(4)]) });
  console.log(`rodada ${round} ${((Date.now() - t0) / 1000).toFixed(0)}s voltas ${laps} recorde ${best.time.toFixed(3)} famílias ${all.map((f) => f.top.time.toFixed(2)).join(' ')}`);
  fs.writeFileSync(new URL('run.json', dir), JSON.stringify({ name, seed, from: parents, families: FAMILIES, rounds: ROUNDS, gens: GENS, pairs: PAIRS, laps, best, log }));
  const kick = () => (r() < 0.5 ? 0.75 : 1.35), [a, b, c] = all;
  all.splice(FAMILIES - 4, 4, ...[a, b, c].map((f) => family(f.top.w, f.cfg.sigma * kick(), f.cfg.lr * kick())), family(a.top.w.map((v, i) => (v + b.top.w[i] + c.top.w[i]) / 3), a.cfg.sigma, a.cfg.lr));
}
console.log('torneio pronto', best.time.toFixed(3), 'voltas', laps); pool.close();
