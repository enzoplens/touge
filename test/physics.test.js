import test from 'node:test';
import assert from 'node:assert/strict';
import * as dm from '../src/sim/dmath.js';
import { createCar, placeCar, stepCar, speedOf, CAR, DT } from '../src/sim/car.js';
import { buildTrack, locate, newLocation, SERRA } from '../src/sim/track.js';

const flat = buildTrack({ id: 'plano', halfWidth: 4000, shoulder: 1, startS: 1, finishFromEnd: 1, segments: [[3000, 0, 0]] });
const road = buildTrack(SERRA);
const off = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
const deg = 57.29577951308232;

function run(car, track, seconds, control) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) stepCar(car, { ...off, ...control(i * DT, car) }, track);
  return car;
}

test('funções matemáticas próprias batem com as nativas', () => {
  for (let x = -20; x <= 20; x += 0.0137) {
    assert.ok(Math.abs(dm.sin(x) - Math.sin(x)) < 1e-10);
    assert.ok(Math.abs(dm.cos(x) - Math.cos(x)) < 1e-10);
    assert.ok(Math.abs(dm.atan(x) - Math.atan(x)) < 1e-10);
    assert.ok(Math.abs(dm.tanh(x) - Math.tanh(x)) < 1e-9);
    assert.ok(Math.abs(dm.atan2(x, 1.3 - x) - Math.atan2(x, 1.3 - x)) < 1e-10);
  }
});

test('mesma sequência de comandos, mesma volta, bit a bit', () => {
  const lap = () => run(placeCar(createCar(), road, 14), road, 20, (t) => ({
    steer: dm.sin(t * 1.7), throttle: 0.8, brake: t % 5 > 4.4 ? 1 : 0, handbrake: t % 7 > 6.6 ? 1 : 0,
  }));
  const a = lap(), b = lap();
  for (const k of ['x', 'z', 'yaw', 'vx', 'vy', 'r', 'wf', 'wr']) assert.equal(a[k], b[k], k);
});

test('aceleração e frenagem plausíveis para um cupê leve', () => {
  const c = placeCar(createCar(), flat, 5);
  let t = 0;
  while (c.vx < 27.78) { stepCar(c, { ...off, throttle: 1 }, flat); t += DT; }
  assert.ok(t > 4.5 && t < 8, `0 a 100 em ${t.toFixed(1)} s`);
  const x = c.x;
  while (c.vx > 0.4) stepCar(c, { ...off, brake: 1 }, flat);
  assert.ok(c.x - x > 33 && c.x - x < 52, `100 a 0 em ${(c.x - x).toFixed(1)} m`);
});

test('frear joga peso para a frente, acelerar joga para trás', () => {
  const b = run(placeCar(createCar(), flat, 5, 0, 25), flat, 0.5, () => ({ brake: 1 }));
  const t = run(placeCar(createCar(), flat, 5, 0, 12), flat, 0.5, () => ({ throttle: 1 }));
  assert.ok(b.fzF > t.fzF + 400);
  assert.ok(Math.abs(b.fzF + b.fzR - CAR.mass * 9.81) < 1e-6);
});

test('o carro é simétrico: esquerda é o espelho da direita', () => {
  const go = (k) => run(placeCar(createCar(), flat, 5, 0, 17), flat, 3, (t) => ({ steer: k * (t < 1 ? 1 : -0.4), throttle: 0.7, handbrake: t > 0.3 && t < 0.6 ? 1 : 0 }));
  const r = go(1), l = go(-1);
  assert.ok(Math.abs(r.z + l.z) < 1e-6 && Math.abs(r.yaw + l.yaw) < 1e-8 && Math.abs(r.x - l.x) < 1e-6);
});

test('freio de mão inicia a deriva e soltar os comandos recupera o carro', () => {
  let most = 0;
  const c = run(placeCar(createCar(), flat, 5, 0, 17), flat, 4, (t, q) => {
    most = Math.max(most, Math.abs(q.beta) * deg);
    return { steer: t < 0.8 ? 1 : 0, handbrake: t > 0.2 && t < 0.5 ? 1 : 0, throttle: t > 0.5 && t < 1.2 ? 1 : 0 };
  });
  assert.ok(most > 15, `deriva máxima ${most.toFixed(0)} graus`);
  assert.ok(Math.abs(c.beta) * deg < 3 && speedOf(c) > 5);
});

test('dá para sustentar a deriva só com teclas, com atraso humano', () => {
  const past = [];
  let sum = 0, n = 0, worst = 0;
  run(placeCar(createCar(), flat, 5, 0, 16.7), flat, 7, (t, c) => {
    past.push((c.beta + c.r * 0.12) * deg);
    const b = past[Math.max(0, past.length - 24)];
    if (t > 2) { sum -= c.beta * deg; n++; worst = Math.max(worst, -c.beta * deg); }
    return { steer: t < 0.6 ? 1 : b > -25 ? 1 : b < -35 ? -1 : 0, handbrake: t > 0.2 && t < 0.5 ? 1 : 0, throttle: t > 0.5 ? 1 : 0 };
  });
  assert.ok(sum / n > 18 && worst < 50, `média ${(sum / n).toFixed(0)}, pico ${worst.toFixed(0)}`);
});

test('guard-rail segura o carro e tira velocidade', () => {
  for (const [v, rel] of [[15, 0.3], [30, 0.6], [45, 1.2], [30, -0.8]]) {
    const c = placeCar(createCar(), road, 60, 0, v, rel);
    let hit = 0;
    run(c, road, 3, (t, q) => { hit = Math.max(hit, q.hit); return {}; });
    assert.ok(hit > 1);
    assert.ok(Math.abs(c.loc.d) < road.wall, `d = ${c.loc.d}`);
    assert.ok(speedOf(c) < v && Number.isFinite(c.x));
  }
});

test('comandos aleatórios nunca explodem a simulação', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 30; k++) {
    const c = placeCar(createCar(), road, 20 + rnd() * 600, 0, rnd() * 35, rnd() * 2 - 1);
    let u = off;
    run(c, road, 12, (t) => {
      if (rnd() < 0.03) u = { steer: rnd() * 2 - 1, throttle: rnd(), brake: rnd() < 0.3 ? 1 : 0, handbrake: rnd() < 0.15 ? 1 : 0 };
      return u;
    });
    assert.ok(Number.isFinite(c.x + c.vx + c.r) && speedOf(c) < 70 && Math.abs(c.loc.d) < road.wall + 0.01);
  }
});

test('projeção na pista recupera distância e deslocamento lateral', () => {
  const out = newLocation();
  for (let i = 30; i < road.n - 30; i += 17) for (const d of [-3, 0, 4]) {
    locate(road, road.x[i] - road.tz[i] * d, road.z[i] + road.tx[i] * d, i - 12, out);
    assert.ok(Math.abs(out.s - i) < 0.15 && Math.abs(out.d - d) < 0.03, `${i} ${d}: ${out.s} ${out.d}`);
  }
});

test('encostar no guard-rail não é atalho: só acelerar perde feio para quem dirige', async () => {
  const { ruleDriver, runLap } = await import('../src/ai/driver.js');
  const good = runLap(placeCar(createCar(), road, 14), road, ruleDriver()), lazy = runLap(placeCar(createCar(), road, 14), road, () => ({ ...off, throttle: 1 }));
  assert.ok(good.finished && good.hits === 0);
  assert.ok(!lazy.finished || lazy.time > good.time * 1.25, 'só acelerando: ' + lazy.time.toFixed(1) + ' contra ' + good.time.toFixed(1));
});
