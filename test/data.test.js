// Confere o arquivo que o jogo carrega contra a física e o código de treino deste repositório.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { exam } from '../train/exam.mjs';
import { createEvolution, evaluate } from '../src/ai/evolve.js';
import { N_PARAMS } from '../src/ai/net.js';

const file = new URL('../data/brain.json', import.meta.url), D = JSON.parse(fs.readFileSync(file));
const unpack = (c) => { const b = Buffer.from(c.w, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

test('a rede final refaz na serra exatamente o tempo publicado', () => {
  const c = D.checkpoints.find((q) => q.gen === D.chosen), w = unpack(c), lap = exam(Float64Array.from(w), false, ['serra'])[0];
  assert.equal(w.length, N_PARAMS);
  assert.equal(+lap.time.toFixed(2), c.serra.time); assert.equal(lap.hits, c.serra.hits); assert.ok(lap.finished);
});

test('a Lenda da Serra refaz o tempo publicado, sem bater, e é a mais rápida', { skip: !D.champion }, () => {
  const lap = exam(Float64Array.from(unpack(D.champion)), false, ['serra'])[0];
  assert.equal(+lap.time.toFixed(2), D.champion.time); assert.equal(lap.hits, 0); assert.ok(lap.time < D.levels.at(-1).time);
});

test('os níveis da corrida são gerações reais e vão do mais lento ao mais rápido', () => {
  for (const l of D.levels) assert.equal(D.checkpoints.find((q) => q.gen === l.gen).serra.time, l.time);
  for (let i = 1; i < D.levels.length; i++) assert.ok(D.levels[i].time < D.levels[i - 1].time);
});

test('refazer o começo do treino dá os mesmos pesos guardados, bit a bit', () => {
  const e = createEvolution(D.cfg, D.seed);
  for (let g = 0; g <= 2; g++) {
    assert.deepEqual([...Float32Array.from(e.mean)], [...unpack(D.checkpoints.find((q) => q.gen === g))], 'geração ' + g);
    if (g < 2) e.tell(evaluate(e.mean, D.cfg, D.seed, g, 0, e.size));
  }
});
