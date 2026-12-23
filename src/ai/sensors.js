// Tudo o que a rede sabe do mundo: 17 números. Ela não recebe posição no mapa, distância até a
// chegada, linha ideal, velocidade recomendada nem nada gravado.
import { sin, cos, clamp } from '../sim/dmath.js';
import { locateSide, newLocation } from '../sim/track.js';

const D = Math.PI / 180;
export const RAY_ANGLES = [-75, -40, -15, 0, 15, 40, 75].map((a) => a * D);
export const RAY_MAX = 60;
export const NOTE_AT = [8, 20, 38, 62, 95];

export const SENSORS = [
  { id: 'r0', name: 'Parede 75° à esquerda', short: '75° E', group: 'raio' },
  { id: 'r1', name: 'Parede 40° à esquerda', short: '40° E', group: 'raio' },
  { id: 'r2', name: 'Parede 15° à esquerda', short: '15° E', group: 'raio' },
  { id: 'r3', name: 'Parede à frente', short: 'frente', group: 'raio' },
  { id: 'r4', name: 'Parede 15° à direita', short: '15° D', group: 'raio' },
  { id: 'r5', name: 'Parede 40° à direita', short: '40° D', group: 'raio' },
  { id: 'r6', name: 'Parede 75° à direita', short: '75° D', group: 'raio' },
  { id: 'n0', name: 'Curva a 8 m', short: 'curva 8 m', group: 'nota' },
  { id: 'n1', name: 'Curva a 20 m', short: 'curva 20 m', group: 'nota' },
  { id: 'n2', name: 'Curva a 38 m', short: 'curva 38 m', group: 'nota' },
  { id: 'n3', name: 'Curva a 62 m', short: 'curva 62 m', group: 'nota' },
  { id: 'n4', name: 'Curva a 95 m', short: 'curva 95 m', group: 'nota' },
  { id: 'v', name: 'Velocidade', short: 'velocidade', group: 'carro' },
  { id: 'b', name: 'Ângulo da deriva', short: 'deriva', group: 'carro' },
  { id: 'r', name: 'Giro do carro', short: 'giro', group: 'carro' },
  { id: 's', name: 'Posição do volante', short: 'volante', group: 'carro' },
  { id: 'w', name: 'Roda traseira patinando', short: 'patinagem', group: 'carro' },
];
export const N_IN = SENSORS.length;

const probe = newLocation();
// Distância até o guard-rail numa direção. Avança sempre o tanto que falta até a parede mais
// próxima, então nunca atravessa e gasta poucas contas.
export function castRay(track, x, z, angle, hint) {
  const dx = cos(angle), dz = sin(angle);
  let t = 0, i = hint;
  for (let k = 0; k < 28 && t < RAY_MAX; k++) {
    locateSide(track, x + dx * t, z + dz * t, i, probe); i = probe.i;
    const free = track.wall - Math.abs(probe.d);
    if (free < 0.12) break;
    t += free < 0.3 ? 0.3 : free;
  }
  return t > RAY_MAX ? RAY_MAX : t;
}

export function sense(car, track, out) {
  for (let k = 0; k < 7; k++) out[k] = 1 - Math.sqrt(castRay(track, car.x, car.z, car.yaw + RAY_ANGLES[k], car.loc.i) / RAY_MAX);
  for (let k = 0; k < 5; k++) {
    const i = Math.min(track.n - 1, car.loc.i + NOTE_AT[k]);
    out[7 + k] = clamp(track.kappa[i] * 18, -1.4, 1.4);
  }
  out[12] = Math.sqrt(car.vx * car.vx + car.vy * car.vy) / 25;
  out[13] = -car.beta / 0.6;
  out[14] = car.r / 1.5;
  out[15] = car.steer;
  out[16] = clamp(car.spin / 8, -1, 1.5);
  return out;
}
