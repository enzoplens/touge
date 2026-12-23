// Mede o comportamento do carro em manobras padrão. Serve para ajustar a dirigibilidade.
import { createCar, placeCar, stepCar, speedOf, CAR, DT } from '../src/sim/car.js';
import { buildTrack } from '../src/sim/track.js';

const flat = buildTrack({ id: 'plano', halfWidth: 4000, shoulder: 1, startS: 1, finishFromEnd: 1, segments: [[3000, 0, 0]] });
const deg = (r) => (r * 57.2958).toFixed(1);
const run = (v, seconds, control, log = 0.25) => {
  const c = placeCar(createCar(), flat, 5, 0, v);
  const rows = [];
  for (let i = 0; i * DT < seconds; i++) {
    const t = i * DT;
    if (i % Math.round(log / DT) === 0) rows.push({ t: t.toFixed(2), kmh: (speedOf(c) * 3.6).toFixed(0), beta: deg(c.beta), delta: deg(c.delta), yaw: deg(c.yaw), r: deg(c.r), slipF: c.slipF.toFixed(2), slipR: c.slipR.toFixed(2), rpm: c.rpm.toFixed(0), g: c.gear, ay: (c.ay / 9.81).toFixed(2) });
    stepCar(c, { steer: 0, throttle: 0, brake: 0, handbrake: 0, ...control(t, c) }, flat);
  }
  return { c, rows };
};
const show = (name, r) => {
  console.log('\n' + name);
  const cols = Object.keys(r.rows[0]);
  console.log(cols.map((c) => c.padStart(6)).join(' '));
  for (const row of r.rows) console.log(cols.map((c) => String(row[c]).padStart(6)).join(' '));
};

{ const c = placeCar(createCar(), flat, 5); let t = 0; const m = {}; while (t < 40) { stepCar(c, { steer: 0, throttle: 1, brake: 0, handbrake: 0 }, flat); t += DT; for (const k of [60, 100, 140, 160]) if (!m[k] && c.vx * 3.6 > k) m[k] = t.toFixed(1); } console.log('0 a', m, 'máxima', (c.vx * 3.6).toFixed(0)); }
{ const c = placeCar(createCar(), flat, 5, 0, 27.8); const x = c.x; while (c.vx > 0.3) stepCar(c, { steer: 0, throttle: 0, brake: 1, handbrake: 0 }, flat); console.log('100-0 em', (c.x - x).toFixed(1), 'm'); }
show('Curva constante a 70 km/h, volante cheio, meio gás', run(19.4, 2.5, () => ({ steer: 1, throttle: 0.35 })));
show('Freio de mão a 60 km/h por 0,45 s, depois gás e contra-esterço automático', run(16.7, 4, (t) => ({ steer: t < 0.7 ? 1 : 0.25, handbrake: t > 0.25 && t < 0.7 ? 1 : 0, throttle: t > 0.7 ? 0.85 : 0 })));
// Motorista de teclado: só sabe apertar direita, esquerda ou nada, e reage com 0,2 s de atraso.
const keys = (goal, throttle, v0 = 16.7) => { const past = []; return run(v0, 7, (t, c) => { past.push(c.beta + c.r * 0.12); const b = past[Math.max(0, past.length - 24)] * 57.3; return { steer: t < 0.6 ? 1 : b > -goal + 5 ? 1 : b < -goal - 5 ? -1 : 0, handbrake: t > 0.2 && t < 0.5 ? 1 : 0, throttle: t > 0.5 ? throttle : 0 }; }, 0.5); };
show('Deriva sustentada no teclado, 25 graus, gás cheio', keys(25, 1));
show('Deriva sustentada no teclado, 40 graus, gás cheio', keys(40, 1));
show('Deriva sustentada no teclado, 30 graus, 70% de gás', keys(30, 0.7));
show('Entrada com freio a 80 km/h', run(22, 2.5, (t) => ({ steer: t > 0.3 ? 1 : 0, brake: t < 1 ? 0.7 : 0, throttle: t > 1.1 ? 1 : 0 })));
