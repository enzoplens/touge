// Ferramentas para abrir a rede. Nada aqui é ilustrativo: tudo sai dos pesos e das ativações
// que estão dirigindo o carro naquele instante.
import { N_IN } from './sensors.js';
import { N_HID, N_OUT, OFFSET_OUT, createState, forward } from './net.js';
import { neuralDriver, runLap, HOLD } from './driver.js';
import { stepCar, createCar, placeCar } from '../sim/car.js';
import { buildTrack } from '../sim/track.js';
import { randomRoad } from '../sim/roads.js';

const STEPS = 24, tmp = createState();

// Gradientes integrados (Sundararajan et al., 2017). Sai da situação média da rede e caminha até a
// situação atual somando a sensibilidade de cada saída a cada sensor. A soma das parcelas é igual
// à diferença entre o comando de agora e o comando na situação média.
// out[k * N_IN + i] = quanto o sensor i empurrou a saída k.
export function attribute(w, x, mean, out, hidOff = null, hidMean = null) {
  out.fill(0);
  for (let m = 0; m < STEPS; m++) {
    const a = (m + 0.5) / STEPS;
    for (let i = 0; i < N_IN; i++) tmp.x[i] = mean[i] + (x[i] - mean[i]) * a;
    forward(w, tmp, hidOff ? { inOff: NONE, hidOff, mean, hidMean } : null);
    for (let k = 0; k < N_OUT; k++) {
      const gy = 1 - tmp.y[k] * tmp.y[k], q = OFFSET_OUT + k * (N_HID + 1);
      for (let j = 0; j < N_HID; j++) {
        if (hidOff && hidOff[j]) continue;
        const g = gy * w[q + j] * (1 - tmp.h[j] * tmp.h[j]) / STEPS, p = j * (N_IN + 1);
        for (let i = 0; i < N_IN; i++) out[k * N_IN + i] += g * w[p + i] * (x[i] - mean[i]);
      }
    }
  }
  return out;
}
const NONE = new Uint8Array(N_IN);

export const newMask = (profile) => ({ inOff: new Uint8Array(N_IN), hidOff: new Uint8Array(N_HID), mean: profile.mean, hidMean: profile.hidMean });

// Situação média da rede: o que os sensores e neurônios valem, em média, em duas estradas de treino.
export function profileNet(w) {
  const mean = new Float64Array(N_IN), sq = new Float64Array(N_IN), hidMean = new Float64Array(N_HID); let n = 0;
  for (const seed of [11, 12]) {
    const t = buildTrack(randomRoad(seed, 900)), d = neuralDriver(w);
    runLap(placeCar(createCar(), t, t.startS), t, d, { limit: 60, hook(c, k) {
      if (k % HOLD) return; n++;
      for (let i = 0; i < N_IN; i++) { mean[i] += d.state.x[i]; sq[i] += d.state.x[i] ** 2; }
      for (let j = 0; j < N_HID; j++) hidMean[j] += d.state.h[j];
    } });
  }
  const sd = new Float64Array(N_IN);
  for (let i = 0; i < N_IN; i++) { mean[i] /= n; sd[i] = Math.sqrt(Math.max(0, sq[i] / n - mean[i] ** 2)); }
  for (let j = 0; j < N_HID; j++) hidMean[j] /= n;
  return { mean, sd, hidMean };
}

export const copyCar = (c) => ({ ...c, loc: { ...c.loc } });

// O que a rede vai fazer se nada mudar: roda a física de verdade para a frente, numa cópia.
export function foresee(car, track, w, mask, phase, seconds = 2.2, every = 6) {
  const c = copyCar(car), d = neuralDriver(w, mask), out = []; d.phase(phase - (phase % HOLD));
  for (let i = 0; i < seconds * 120; i++) { if (i % every === 0) out.push(c.x, c.y, c.z); stepCar(c, d(c, track), track); }
  return out;
}

export function lapWith(w, mask, track, limit = 200) {
  return runLap(placeCar(createCar(), track, track.startS), track, neuralDriver(w, mask), { limit });
}

// Uma volta inteira gravada: posição e tudo o que passou pela rede em cada decisão.
export function recordLap(w, mask, track, limit = 200) {
  const d = neuralDriver(w, mask), rows = [];
  const lap = runLap(placeCar(createCar(), track, track.startS), track, d, { limit, hook(c, k) { if (k % HOLD === 1) rows.push({ s: c.loc.s, x: c.x, z: c.z, i: Float32Array.from(d.state.x), h: Float32Array.from(d.state.h), o: Float32Array.from(d.state.y) }); } });
  return { lap, rows };
}

// Como as saídas mudariam se um único sensor tivesse outro valor, com todo o resto igual a agora.
export function response(w, x, sensor, lo, hi, n = 48, mask = null) {
  const s = createState(), out = [];
  for (let q = 0; q <= n; q++) { s.x.set(x); const v = lo + (hi - lo) * q / n; s.x[sensor] = v; forward(w, s, mask); out.push([v, ...s.y]); }
  return out;
}
