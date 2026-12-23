// A pista como a física a enxerga: uma linha central amostrada a cada metro.
//
// Convenção usada em todo o projeto: plano (x, z) com y para cima. O rumo psi cresce para a
// DIREITA de quem dirige. Curvatura, volante, guinada e deslocamento lateral d são positivos
// para a direita.
import { sin, cos, wrap } from './dmath.js';

// Trechos: [comprimento em metros, raio (0 = reta, + direita, - esquerda), inclinação em %]
const ROAD = { halfWidth: 4.3, shoulder: 0.75, startS: 14, finishFromEnd: 90 };

// A serra do jogo. A IA nunca treina aqui: esta pista é a prova.
export const SERRA = {
  ...ROAD, id: 'serra',
  segments: [
    [135, 0, -5], [70, 75, -7], [35, 0, -7], [58, -48, -7], [70, 0, -8],
    [48, 14.5, -5], [95, 0, -8], [50, -15.5, -5], [60, 0, -8], [55, 52, -7], [60, -50, -7], [70, 0, -7],
    [62, -30, -6], [40, 0, -7], [95, 34, -6], [120, 0, -9], [80, -120, -8], [44, 26, -6],
    [55, 0, -7], [47, -14, -4], [70, 0, -8], [48, 15, -4], [70, 0, -8], [49, -15, -4], [80, 0, -8],
    [70, 40, -7], [45, -28, -6], [45, 28, -6], [45, -28, -6], [150, 0, -9],
    [90, 90, -8], [60, -45, -7], [35, 0, -7], [52, 17, -4], [60, 0, -7], [75, -36, -6], [630, 0, -5],
  ],
  finishFromEnd: 490, // depois da chegada vem um túnel de 490 m, só para o carro sumir na montanha
  // Onde cada nome começa, em metros.
  places: [[0, 'Mirante'], [135, 'Descida do Cedro'], [345, 'Grampo da Lanterna'], [490, 'Grampo do Poço'], [610, 'Vento Leste'], [890, 'Ferradura Longa'], [1003, 'Reta do Silêncio'], [1240, 'Três Degraus'], [1650, 'Costura'], [1871, 'Reta da Neblina'], [2170, 'Última Lanterna'], [2393, 'Portão do Vale']],
};

function smooth(a, r) {
  const n = a.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[Math.min(n - 1, Math.max(0, i + k))];
    out[i] = s / (2 * r + 1);
  }
  return out;
}

export function buildTrack(def) {
  let kappa = [], grade = [];
  for (const [len, radius, g] of def.segments) {
    for (let i = 0; i < len; i++) {
      kappa.push(radius ? 1 / radius : 0);
      grade.push(g / 100);
    }
  }
  // Suavizar a curvatura equivale a pôr uma transição (clotoide) na entrada e na saída.
  kappa = smooth(smooth(Float64Array.from(kappa), 5), 5);
  grade = smooth(smooth(Float64Array.from(grade), 14), 14);
  const n = kappa.length;
  const t = {
    id: def.id, n, length: n - 1,
    halfWidth: def.halfWidth, wall: def.halfWidth + def.shoulder,
    startS: def.startS, finishS: n - 1 - def.finishFromEnd,
    x: new Float64Array(n), y: new Float64Array(n), z: new Float64Array(n),
    psi: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n),
    kappa, grade,
  };
  let x = 0, y = 0, z = 0, psi = 0;
  for (let i = 0; i < n; i++) {
    t.x[i] = x; t.y[i] = y; t.z[i] = z; t.psi[i] = psi;
    t.tx[i] = cos(psi); t.tz[i] = sin(psi);
    const mid = psi + kappa[i] * 0.5;
    x += cos(mid); z += sin(mid); y += grade[i];
    psi += kappa[i];
  }
  return t;
}

// Projeta (x, z) na linha central a partir do último índice conhecido. A busca é local, então
// trechos que passam perto um do outro nos grampos nunca se confundem.
export function locate(track, x, z, hint, out) {
  let i = hint < 0 ? 0 : hint > track.n - 2 ? track.n - 2 : hint;
  let u = 0, dir = 0;
  for (let k = 0; k < 64; k++) {
    const dx = x - track.x[i], dz = z - track.z[i];
    // Do lado de dentro da curva um metro da linha central vale menos chão; do lado de fora, mais.
    const stretch = 1 - track.kappa[i] * (dz * track.tx[i] - dx * track.tz[i]);
    u = (dx * track.tx[i] + dz * track.tz[i]) / (stretch > 0.2 ? stretch : 0.2);
    if (u >= 1 && i < track.n - 2 && dir >= 0) { i++; dir = 1; }
    else if (u < 0 && i > 0 && dir <= 0) { i--; dir = -1; }
    else break;
  }
  const f = u < 0 ? 0 : u > 1 ? 1 : u;
  const psi = track.psi[i] + track.kappa[i] * f;
  const tx = cos(psi), tz = sin(psi);
  const cx = track.x[i] + (track.x[i + 1] - track.x[i]) * f;
  const cz = track.z[i] + (track.z[i + 1] - track.z[i]) * f;
  out.i = i;
  out.s = i + u;
  out.d = (x - cx) * -tz + (z - cz) * tx;
  out.psi = psi; out.tx = tx; out.tz = tz;
  out.kappa = track.kappa[i] + (track.kappa[i + 1] - track.kappa[i]) * f;
  out.grade = track.grade[i] + (track.grade[i + 1] - track.grade[i]) * f;
  out.y = track.y[i] + (track.y[i + 1] - track.y[i]) * f;
  return out;
}

// Só o deslocamento lateral, com exatamente as mesmas contas de locate. É o que os raios precisam.
export function locateSide(track, x, z, hint, out) {
  let i = hint < 0 ? 0 : hint > track.n - 2 ? track.n - 2 : hint, u = 0, dir = 0;
  const X = track.x, Z = track.z, TX = track.tx, TZ = track.tz, K = track.kappa, last = track.n - 2;
  for (let k = 0; k < 64; k++) {
    const dx = x - X[i], dz = z - Z[i], stretch = 1 - K[i] * (dz * TX[i] - dx * TZ[i]);
    u = (dx * TX[i] + dz * TZ[i]) / (stretch > 0.2 ? stretch : 0.2);
    if (u >= 1 && i < last && dir >= 0) { i++; dir = 1; }
    else if (u < 0 && i > 0 && dir <= 0) { i--; dir = -1; }
    else break;
  }
  const f = u < 0 ? 0 : u > 1 ? 1 : u, psi = track.psi[i] + K[i] * f;
  out.i = i;
  out.d = (x - (X[i] + (X[i + 1] - X[i]) * f)) * -sin(psi) + (z - (Z[i] + (Z[i + 1] - Z[i]) * f)) * cos(psi);
  return out;
}

export function relHeading(yaw, psi) {
  return wrap(yaw - psi);
}

export const newLocation = () => ({ i: 0, s: 0, d: 0, psi: 0, tx: 1, tz: 0, kappa: 0, grade: 0, y: 0 });

// Menor distância entre dois trechos que não são vizinhos: garante que os grampos não se encostam.
export function clearance(track, gap = 45) {
  let best = 1e9, where = [0, 0];
  for (let i = 0; i < track.n; i += 3) for (let j = i + gap; j < track.n; j += 3) {
    const d = (track.x[i] - track.x[j]) ** 2 + (track.z[i] - track.z[j]) ** 2;
    if (d < best) { best = d; where = [i, j]; }
  }
  return { distance: Math.sqrt(best), where };
}
