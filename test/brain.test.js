import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, forward, initWeights, N_PARAMS, N_HID, N_OUT, OFFSET_OUT } from '../src/ai/net.js';
import { SENSORS, N_IN, sense, castRay, RAY_MAX } from '../src/ai/sensors.js';
import { attribute, profileNet, foresee, newMask } from '../src/ai/explain.js';
import { neuralDriver, runLap } from '../src/ai/driver.js';
import { createEvolution, evaluate, CONFIG, episode } from '../src/ai/evolve.js';
import { buildTrack, SERRA } from '../src/sim/track.js';
import { createCar, placeCar, stepCar } from '../src/sim/car.js';
import { rng } from '../src/sim/random.js';

const serra = buildTrack(SERRA), straight = buildTrack({ id: 'reta', halfWidth: 4.3, shoulder: 0.7, startS: 5, finishFromEnd: 5, segments: [[400, 0, 0]] });
const mini = { ...CONFIG, pairs: 6, roads: 2, seconds: 8, generations: 20 };

test('a rede tem 356 números e confere com a conta feita por fora', () => {
  assert.equal(N_PARAMS, 17 * 16 + 16 + 16 * 4 + 4);
  const w = initWeights(3), s = createState(), r = rng(5);
  for (let i = 0; i < N_IN; i++) s.x[i] = r.range(-1, 1);
  forward(w, s);
  const h = Array.from({ length: N_HID }, (_, j) => Math.tanh(SENSORS.reduce((a, _q, i) => a + w[j * 18 + i] * s.x[i], w[j * 18 + 17])));
  for (let k = 0; k < N_OUT; k++) assert.ok(Math.abs(s.y[k] - Math.tanh(h.reduce((a, q, j) => a + q * w[OFFSET_OUT + k * 17 + j], w[OFFSET_OUT + k * 17 + 16]))) < 1e-9);
});

test('os sensores de parede medem a distância certa', () => {
  const c = placeCar(createCar(), straight, 100);
  assert.ok(Math.abs(castRay(straight, c.x, c.z, Math.PI / 2, 100) - 5) < 0.2);
  assert.ok(Math.abs(castRay(straight, c.x, c.z, Math.PI / 6, 100) - 10) < 0.3);
  assert.equal(castRay(straight, c.x, c.z, 0, 100), RAY_MAX);
});

test('as parcelas da explicação somam exatamente a mudança do comando', () => {
  const r = rng(8);
  for (let t = 0; t < 20; t++) {
    const w = initWeights(t + 1), mean = Float64Array.from({ length: N_IN }, () => r.range(-0.3, 0.6)), a = createState(), b = createState(), out = new Float64Array(N_OUT * N_IN);
    for (let i = 0; i < N_IN; i++) { a.x[i] = r.range(-1, 1); b.x[i] = mean[i]; }
    forward(w, a); forward(w, b); attribute(w, a.x, mean, out);
    for (let k = 0; k < N_OUT; k++) { let sum = 0; for (let i = 0; i < N_IN; i++) sum += out[k * N_IN + i]; assert.ok(Math.abs(sum - (a.y[k] - b.y[k])) < 0.004, 'erro ' + (sum - (a.y[k] - b.y[k]))); }
  }
});

test('sensor desligado deixa de influenciar a rede', () => {
  const w = initWeights(2), p = profileNet(w), m = newMask(p), s = createState(); m.inOff[12] = 1;
  const go = (v) => { s.x.fill(0.2); s.x[12] = v; return [...forward(w, s, m)]; };
  assert.deepEqual(go(-1), go(1));
});

test('a previsão desenhada na pista é o que o carro faz de fato', () => {
  const w = initWeights(4), c = placeCar(createCar(), serra, 40, 0, 12), d = neuralDriver(w);
  for (let i = 0; i < 40; i++) stepCar(c, d(c, serra), serra);
  const path = foresee(c, serra, w, null, d.phase(), 1);
  for (let i = 0; i < 114; i++) stepCar(c, d(c, serra), serra);
  assert.equal(path[19 * 3], c.x); assert.equal(path[19 * 3 + 2], c.z);
});

test('o treino é reproduzível e não depende de como a população é dividida', () => {
  const go = (cut) => { const e = createEvolution(mini, 9); for (let g = 0; g < 3; g++) { const s = []; for (let i = 0; i < e.size; i += cut) s.push(...evaluate(e.mean, mini, 9, g, i, i + cut)); e.tell(s); } return [...e.mean]; };
  assert.deepEqual(go(2), go(12));
});

test('evoluir melhora a nota em relação à rede sorteada', () => {
  const e = createEvolution(mini, 1), grade = () => { let f = 0; for (let k = 0; k < 8; k++) f += episode(e.mean, 900 + k, k, mini); return f / 8; };
  const before = grade();
  for (let g = 0; g < 20; g++) e.tell(evaluate(e.mean, mini, 1, g, 0, e.size));
  assert.ok(grade() > before + 15, before + ' -> ' + grade());
});
