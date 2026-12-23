// Treina uma rede do zero e guarda tudo o que é preciso para conferir o resultado.
//   node train/train.mjs --name principal --seed 1
// O resultado não depende do número de processos: cada nota é uma função pura.
import fs from 'node:fs';
import { createEvolution, CONFIG } from '../src/ai/evolve.js';
import { createPool } from './pool.mjs';
import { exam, summary, VALIDATION } from './exam.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const name = arg('name', 'principal'), seed = +arg('seed', 1);
const cfg = { ...CONFIG };
for (const k of Object.keys(cfg)) if (arg(k)) cfg[k] = k === 'linear' ? arg(k) === 'true' : +arg(k);
const mode = arg('mode', 'evolution'), dir = new URL(`./runs/${name}/`, import.meta.url);
fs.mkdirSync(dir, { recursive: true });

export const pack = (w) => Buffer.from(Float32Array.from(w).buffer).toString('base64');
const keepAt = (g) => g <= 20 || (g <= 60 && g % 2 === 0) || (g <= 200 && g % 10 === 0) || g % 20 === 0;
const pool = createPool(+arg('workers', 0) || undefined), evo = createEvolution(cfg, seed), curve = [], checkpoints = [], t0 = Date.now();
const CHUNK = 4, tasks = Array.from({ length: evo.size / CHUNK }, (_, k) => [k * CHUNK, (k + 1) * CHUNK]);
let top = { f: -1e9, w: evo.mean };

for (let g = 0; g <= cfg.generations; g++) {
  const mean = mode === 'random' ? top.w : evo.mean;
  if (keepAt(g)) {
    // A prova usa os pesos já arredondados para 32 bits, os mesmos que o jogo carrega.
    const w = Float64Array.from(Float32Array.from(mean));
    const laps = (await Promise.all(VALIDATION.map((r) => pool.run({ kind: 'exam', weights: w, linear: cfg.linear, roads: [r] })))).flat(), v = summary(laps);
    checkpoints.push({ gen: g, w: pack(mean), val: Object.fromEntries(Object.entries(v).map(([k, q]) => [k, +q.toFixed(3)])) });
    if (g % 20 === 0) console.log(`${name} g${g} ${((Date.now() - t0) / 1000).toFixed(0)}s  média ${v.speed.toFixed(1)} km/h  chegou ${(v.finished * 100).toFixed(0)}%  batidas/km ${v.hitsPerKm.toFixed(2)}  deriva ${v.driftPct.toFixed(0)}%  nota ${curve.at(-1)?.[1] ?? '-'}`);
  }
  if (g === cfg.generations) break;
  if (mode === 'random') {
    const out = await Promise.all(tasks.map(([from, to]) => pool.run({ kind: 'random', cfg, seed, gen: g, from, to })));
    // Redes só são comparáveis nas mesmas estradas: a campeã é reavaliada junto com as novas.
    const best = out.reduce((a, b) => (b.best > a.best ? b : a)); if (best.best > top.f) top = { f: best.best, w: best.w };
    curve.push([+best.best.toFixed(2), +top.f.toFixed(2), 0]);
  } else {
    const scores = (await Promise.all(tasks.map(([from, to]) => pool.run({ kind: 'evaluate', mean: evo.mean, cfg, seed, gen: g, from, to })))).flat();
    const q = evo.tell(scores); curve.push([+q.best.toFixed(2), +q.median.toFixed(2), +q.worst.toFixed(2)]);
  }
}
const score = (c) => c.val.speed * c.val.finished - c.val.hitsPerKm * 2;
const chosen = checkpoints.reduce((a, b) => (score(b) >= score(a) ? b : a));
fs.writeFileSync(new URL('run.json', dir), JSON.stringify({ name, seed, mode, cfg, seconds: Math.round((Date.now() - t0) / 1000), episodes: cfg.generations * evo.size * cfg.roads, chosen: chosen.gen, curve, checkpoints }));
console.log(`${name}: escolhida a geração ${chosen.gen}`, chosen.val);
pool.close();
