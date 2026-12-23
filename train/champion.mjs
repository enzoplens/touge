// A Lenda da Serra: parte da rede principal, já formada, e treina só para baixar o tempo de volta.
// Aqui a serra é treino de propósito, então o tempo dela não prova que a rede generaliza.
//   node train/champion.mjs
import fs from 'node:fs';
import { createEvolution, homeScore, CONFIG } from '../src/ai/evolve.js';
import { createPool } from './pool.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); const v = process.argv[i + 1]; return i < 0 ? d : isNaN(+v) ? v : +v; };
const name = arg('name', 'lenda'), source = arg('from', 'principal');
const dir = new URL(`./runs/${name}/`, import.meta.url); fs.mkdirSync(dir, { recursive: true });
const from = JSON.parse(fs.readFileSync(new URL(`./runs/${source}/run.json`, import.meta.url))), c0 = from.best ?? from.checkpoints.find((c) => c.gen === from.chosen), b = Buffer.from(c0.w, 'base64');
const start = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), seed = arg('seed', 5);
const cfg = { ...CONFIG, home: arg('home', 'dupla') === 'alterna' ? 'alterna' : true, drift: 0, roads: arg('roads', 2), pairs: arg('pairs', 64), generations: arg('generations', 420), sigma: arg('sigma', 0.035), sigmaEnd: arg('sigmaEnd', 0.008), lr: arg('lr', 0.02), lrEnd: arg('lrEnd', 0.003) };
const pool = createPool(arg('workers', 0) || undefined), evo = createEvolution(cfg, seed, start), t0 = Date.now(), curve = [], f32 = (w) => Float64Array.from(Float32Array.from(w));
let best = { time: 1e9 }; const tasks = Array.from({ length: evo.size / 4 }, (_, k) => [k * 4, k * 4 + 4]);
const stop = arg('stop', cfg.generations); // interrompe antes sem mudar o ritmo do treino
for (let g = 0; g <= stop; g++) {
  // Fica guardada a volta limpa mais rápida que a rede-mãe já fez, largando dos dois lados.
  const w = f32(evo.mean), q = homeScore(w); if (q.time && q.time < best.time) best = { time: q.time, gen: g, w: Buffer.from(Float32Array.from(w).buffer).toString('base64') };
  curve.push([g, +q.time.toFixed(3)]);
  if (g % 20 === 0) { console.log(`${name} g${g} ${((Date.now() - t0) / 1000).toFixed(0)}s volta ${q.time.toFixed(2)} melhor ${best.time.toFixed(2)}`); if (best.w) fs.writeFileSync(new URL('run.json', dir), JSON.stringify({ name, seed, from: source, cfg, best, curve })); }
  if (g === stop) break;
  evo.tell((await Promise.all(tasks.map(([a, z]) => pool.run({ kind: 'evaluate', mean: evo.mean, cfg, seed, gen: g, from: a, to: z })))).flat());
}
fs.writeFileSync(new URL('run.json', dir), JSON.stringify({ name, seed, from: source, cfg, best, curve }));
console.log(name + ' pronta', best.time, 'geração', best.gen); pool.close();
