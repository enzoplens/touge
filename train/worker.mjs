import { parentPort } from 'node:worker_threads';
import { evaluate, episode, lessons } from '../src/ai/evolve.js';
import { initWeights } from '../src/ai/net.js';
import { mix, rng } from '../src/sim/random.js';
import { exam } from './exam.mjs';

const jobs = {
  evaluate: (j) => evaluate(j.mean, j.cfg, j.seed, j.gen, j.from, j.to),
  exam: (j) => exam(j.weights, j.linear, j.roads),
  // Busca aleatória: redes sorteadas do zero, em escalas diferentes, sem aprender com as anteriores.
  random(j) {
    let best = -1e9, w = null; const les = lessons(j.cfg, j.seed, j.gen);
    for (let m = j.from; m < j.to; m++) {
      const s = mix(mix(j.seed, j.gen), m), q = initWeights(s), k = rng(s + 9).range(0.7, 4); for (let i = 0; i < q.length; i++) q[i] *= k;
      let f = 0; for (const [a, b] of les) f += episode(q, a, b, j.cfg); f /= les.length;
      if (f > best) { best = f; w = q; }
    }
    return { best, w };
  },
};
parentPort.on('message', (j) => parentPort.postMessage({ id: j.id, out: jobs[j.kind](j) }));
