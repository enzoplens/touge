// A rede neural: 17 sensores -> 16 neurônios (tanh) -> 4 comandos. São 356 números no total.
// Guardada como um vetor só: para cada neurônio oculto, seus 17 pesos e o viés; depois o mesmo
// para cada saída.
import { tanh, clamp } from '../sim/dmath.js';
import { N_IN } from './sensors.js';
import { rng } from '../sim/random.js';

export const N_HID = 16, N_OUT = 4;
export const N_PARAMS = N_HID * (N_IN + 1) + N_OUT * (N_HID + 1);
export const OUTPUTS = [
  { id: 'steer', name: 'Volante' }, { id: 'throttle', name: 'Acelerador' },
  { id: 'brake', name: 'Freio' }, { id: 'handbrake', name: 'Freio de mão' },
];
export const OFFSET_OUT = N_HID * (N_IN + 1);

export const createState = () => ({ x: new Float64Array(N_IN), h: new Float64Array(N_HID), y: new Float64Array(N_OUT) });

// mask opcional: { inOff[], hidOff[], mean[], hidMean[] }. Parte desligada fica presa no seu valor médio.
export function forward(w, s, mask = null, linear = false) {
  const { x, h, y } = s;
  if (mask) for (let i = 0; i < N_IN; i++) if (mask.inOff[i]) x[i] = mask.mean[i];
  let p = 0;
  for (let j = 0; j < N_HID; j++) {
    let a = w[p + N_IN];
    for (let i = 0; i < N_IN; i++) a += w[p + i] * x[i];
    h[j] = linear ? a : tanh(a); p += N_IN + 1;
  }
  if (mask) for (let j = 0; j < N_HID; j++) if (mask.hidOff[j]) h[j] = mask.hidMean[j];
  for (let k = 0; k < N_OUT; k++) {
    let a = w[p + N_HID];
    for (let j = 0; j < N_HID; j++) a += w[p + j] * h[j];
    y[k] = tanh(a); p += N_HID + 1;
  }
  return y;
}

// Saídas da rede viram os mesmos comandos do teclado. Valor negativo num pedal é pedal solto.
export function toControls(y, ctl) {
  ctl.steer = y[0];
  ctl.throttle = clamp(y[1], 0, 1);
  ctl.brake = clamp(y[2], 0, 1);
  ctl.handbrake = y[3] > 0.5 ? 1 : 0;
  return ctl;
}

export function initWeights(seed) {
  const r = rng(seed), w = new Float64Array(N_PARAMS);
  for (let j = 0; j < N_HID; j++) for (let i = 0; i < N_IN; i++) w[j * (N_IN + 1) + i] = r.normal() * 0.35;
  for (let k = 0; k < N_OUT; k++) for (let j = 0; j < N_HID; j++) w[OFFSET_OUT + k * (N_HID + 1) + j] = r.normal() * 0.2;
  // Pé no acelerador ao nascer; senão as primeiras gerações ficam paradas e não aprendem nada.
  w[OFFSET_OUT + 1 * (N_HID + 1) + N_HID] = 0.7;
  w[OFFSET_OUT + 2 * (N_HID + 1) + N_HID] = -0.4;
  w[OFFSET_OUT + 3 * (N_HID + 1) + N_HID] = -0.8;
  return w;
}
