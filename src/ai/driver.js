// Motoristas: a rede e as referências. Todos decidem 30 vezes por segundo e comandam o mesmo carro.
import { sense } from './sensors.js';
import { createState, forward, toControls } from './net.js';
import { atan2, wrap, clamp } from '../sim/dmath.js';
import { DT, stepCar } from '../sim/car.js';

export const HOLD = 4; // passos de física por decisão: 120 / 4 = 30 decisões por segundo

export function neuralDriver(weights, mask = null, linear = false) {
  const state = createState(), ctl = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  let tick = 0;
  const drive = (car, track) => {
    if (tick++ % HOLD === 0) { sense(car, track, state.x); drive.raw.set(state.x); forward(weights, state, drive.mask, linear); toControls(state.y, ctl); }
    return ctl;
  };
  drive.raw = new Float64Array(state.x.length); drive.mask = mask; drive.state = state; drive.ctl = ctl; drive.weights = weights;
  drive.restart = () => { tick = 0; };
  drive.phase = (v) => { if (v !== undefined) tick = v; return tick; };
  return drive;
}

// Referência feita à mão: mira a linha central à frente e freia para a velocidade que a curva
// aguenta. Diferente da rede, ela lê o mapa inteiro, metro a metro.
export function ruleDriver({ grip = 8.8, brake = 7, ahead = 0.42 } = {}) {
  const ctl = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  let tick = 0;
  return (c, track) => {
    if (tick++ % HOLD) return ctl;
    const v = Math.sqrt(c.vx * c.vx + c.vy * c.vy), i = Math.min(track.n - 1, Math.floor(c.loc.s + 5 + v * ahead));
    const e = wrap(atan2(track.z[i] - c.z, track.x[i] - c.x) - c.yaw - c.beta);
    let vmax = 60;
    for (let k = 0; k < 80; k += 2) {
      const kap = Math.abs(track.kappa[Math.min(track.n - 1, c.loc.i + k)]) + 1e-5;
      vmax = Math.min(vmax, Math.sqrt(grip / kap + 2 * brake * k));
    }
    ctl.steer = clamp(e * 5, -1, 1);
    ctl.throttle = v < vmax ? 1 : 0;
    ctl.brake = v > vmax + 0.6 ? 0.9 : 0;
    return ctl;
  };
}

// Corre uma pista do início ao fim e mede. hook, se houver, vê cada passo.
export function runLap(car, track, driver, { limit = 240, hook = null, until = track.finishS } = {}) {
  let steps = 0, drift = 0, angle = 0, top = 0, crash = 0, still = 0, prev = 0;
  const max = limit / DT;
  while (steps < max && car.loc.s < until) {
    stepCar(car, driver(car, track), track); steps++;
    if (car.hit > prev + 0.8) crash = Math.max(crash, car.hit);
    prev = car.hit;
    const v = Math.sqrt(car.vx * car.vx + car.vy * car.vy), b = Math.abs(car.beta);
    if (v > top) top = v;
    if (b > 0.26 && v > 6) { drift += DT; if (b < 1.4 && b > angle) angle = b; }
    still = v < 1 ? still + 1 : 0;
    if (hook) hook(car, steps);
    if (still > 360) break;
  }
  const finished = car.loc.s >= until;
  return { finished, time: steps * DT, s: car.loc.s, hits: car.hits, crash, drift, angle: angle * 57.29577951, top: top * 3.6 };
}
