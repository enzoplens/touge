// Física do carro. Este arquivo é o único modelo de física do projeto: o jogo no navegador e
// o treino em Node importam exatamente este código, com o mesmo passo fixo.
//
// Modelo de bicicleta (um pneu equivalente por eixo) com:
//  - pneus que saturam e perdem aderência depois do pico, com freio, tração e curva
//    dividindo a mesma aderência (escorregamento combinado);
//  - rotação própria de cada eixo, o que permite travar e patinar;
//  - transferência de peso entre os eixos, com atraso de suspensão;
//  - motor com curva de torque, câmbio automático e freio de mão que solta a embreagem.
import { sin, cos, atan, atan2, clamp } from './dmath.js';
import { locate, newLocation } from './track.js';

export const DT = 1 / 120;
const G = 9.81;

export const CAR = Object.freeze({
  mass: 980, inertia: 1420,
  a: 1.14, b: 1.28,            // centro de massa até o eixo dianteiro / traseiro
  h: 0.31,                     // altura efetiva do centro de massa (regula a transferência de peso)
  halfLength: 2.02, halfBody: 0.82,
  wheelR: 0.29, wheelI: 1.7, engineI: 0.085,
  muF: 1.22, muR: 1.14,
  loadSens: 0.10,              // pneu mais carregado rende menos por quilo
  peakYF: 0.125, peakYR: 0.18, // tangente do ângulo de deriva no pico
  peakX: 0.115,
  spinCap: 7.3,                // teto do escorregamento longitudinal na divisão da aderência
  yawDamp: 1.75,               // amortecimento de guinada: ajuda igual para jogador e IA
  shapeF: 1.42, shapeR: 1.42,  // quanto a aderência cai depois do pico
  brakeF: 1750, brakeR: 780, handbrake: 1720,
  scrape: 15,                  // m/s² perdidos enquanto raspa no guard-rail
  drag: 0.42, roll: 0.013,
  lockLow: 0.50, lockHigh: 0.13, lockSpeed: 9, // ângulo pedido pelo volante: cai com a velocidade
  lockMax: 0.88,
  caster: 0.8,                 // o quanto as rodas se alinham sozinhas com o movimento
  steerIn: 4.6, steerOut: 9, // velocidade do volante, por segundo
  suspension: 0.11,
  gears: [3.35, 2.02, 1.43, 1.08, 0.86], reverse: 3.4, final: 4.3,
  shiftUp: 7100, shiftDown: 4700, redline: 7700, idle: 950,
  torque: 1.12,
});

// Torque do motor (Nm) a cada 1000 rpm, a partir de 0.
const TORQUE = [95, 125, 152, 172, 188, 201, 204, 190, 120, 0];
function engineTorque(rpm) {
  const k = clamp(rpm / 1000, 0, 8.999), i = Math.floor(k);
  return TORQUE[i] + (TORQUE[i + 1] - TORQUE[i]) * (k - i);
}

export function createCar() {
  return {
    x: 0, z: 0, y: 0, yaw: 0, vx: 0, vy: 0, r: 0,
    wf: 0, wr: 0, steer: 0, delta: 0, ax: 0, ay: 0,
    gear: 1, shift: 0, rpm: 950,
    slipF: 0, slipR: 0, fzF: 0, fzR: 0, spin: 0,
    hit: 0, hits: 0, hitX: 0, hitZ: 0, beta: 0,
    loc: newLocation(), t: 0,
  };
}

export function placeCar(car, track, s, d = 0, speed = 0, rel = 0) {
  const loc = car.loc;
  Object.assign(car, createCar(), { loc });
  const i = clamp(Math.floor(s), 0, track.n - 2);
  car.x = track.x[i] - track.tz[i] * d;
  car.z = track.z[i] + track.tx[i] * d;
  car.yaw = track.psi[i] + rel;
  car.vx = speed;
  car.wf = car.wr = speed / CAR.wheelR;
  locate(track, car.x, car.z, i, loc);
  car.y = loc.y;
  return car;
}

// B faz a curva do pneu atingir o pico exatamente em rho = 1. Só é recalculado se a forma mudar.
let shapeA = 0, stiffA = 0, shapeB = 0, stiffB = 0;
function stiffness(shape) {
  shapeB = shapeA; stiffB = stiffA; shapeA = shape;
  return (stiffA = sin(1.5707963267948966 / shape) / cos(1.5707963267948966 / shape));
}
const tyre = { fx: 0, fy: 0, rho: 0, k: 0 };
function tyreForce(vwx, vwy, w, fz, mu, peakX, peakY, shape, R, cap) {
  const den = Math.max(Math.abs(vwx), 3);
  // Patinando ou travado, o pneu ainda guarda parte da força lateral: sx cresce até um teto.
  const raw = (w * R - vwx) / den / peakX, squash = 1 + Math.abs(raw) / cap;
  const sx = raw / squash;
  const sy = -vwy / den / peakY;
  const rho = Math.sqrt(sx * sx + sy * sy) + 1e-9;
  const B = shape === shapeA ? stiffA : shape === shapeB ? stiffB : stiffness(shape);
  const f = mu * fz * sin(shape * atan(B * rho)) / rho;
  tyre.fx = f * sx;
  tyre.fy = f * sy;
  tyre.rho = rho;
  tyre.k = f * R / (den * peakX * squash); // rigidez secante, usada no passo implícito da roda
}

// Roda: passo implícito para a força do pneu e atrito de Coulomb para o freio.
function spinWheel(w, drive, brake, inertia, R, vwx) {
  const wn = (w + DT * (drive - tyre.fx * R + tyre.k * R * w) / inertia) / (1 + DT * tyre.k * R / inertia);
  const db = DT * brake / (inertia + DT * tyre.k * R);
  return wn > db ? wn - db : wn < -db ? wn + db : 0;
}

export function stepCar(car, ctl, track, P = CAR) {
  const R = P.wheelR, L = P.a + P.b, W = P.mass * G;
  let throttle = clamp(ctl.throttle, 0, 1), brake = clamp(ctl.brake, 0, 1);
  const hand = clamp(ctl.handbrake, 0, 1);

  // Ré: com o carro parado, o freio passa a acelerar para trás.
  if (car.gear > 0 && car.vx < 0.5 && brake > 0.1 && throttle < 0.1) car.gear = -1;
  else if (car.gear < 0 && car.vx > -0.5 && throttle > 0.1) car.gear = 1;
  if (car.gear < 0) { const t = throttle; throttle = brake * 0.6; brake = t; }

  // Volante: o comando anda com velocidade limitada, para teclado, controle e rede neural.
  const target = clamp(ctl.steer, -1, 1);
  const rate = (Math.abs(target) < Math.abs(car.steer) || target * car.steer < 0 ? P.steerOut : P.steerIn) * DT;
  car.steer += clamp(target - car.steer, -rate, rate);
  const speed = Math.sqrt(car.vx * car.vx + car.vy * car.vy);
  const lock = P.lockHigh + (P.lockLow - P.lockHigh) / (1 + speed * speed / (P.lockSpeed * P.lockSpeed));
  const drift = car.vx > 2 ? atan2(car.vy + P.a * car.r, car.vx) : 0;
  car.delta = clamp(car.steer * lock + P.caster * drift, -P.lockMax, P.lockMax);

  // Carga por eixo, com transferência longitudinal.
  const shiftLoad = clamp(P.mass * car.ax * P.h / L, -W * 0.36, W * 0.36);
  const fzF = W * P.b / L - shiftLoad, fzR = W * P.a / L + shiftLoad;
  const muF = P.muF * (1 - P.loadSens * (2 * fzF / W - 1));
  const muR = P.muR * (1 - P.loadSens * (2 * fzR / W - 1));

  // Câmbio automático pela velocidade do carro: patinar não provoca troca de marcha.
  const perGear = Math.abs(car.vx) / R * P.final * 9.549296585513721;
  if (car.shift > 0) car.shift -= DT;
  else if (car.gear > 0) {
    if (car.gear < P.gears.length && perGear * P.gears[car.gear - 1] > P.shiftUp) { car.gear++; car.shift = 0.14; }
    else if (car.gear > 1 && perGear * P.gears[car.gear - 2] < (car.gear === 2 ? 2900 : P.shiftDown)) { car.gear--; car.shift = 0.1; }
  }
  const ratio = (car.gear > 0 ? P.gears[car.gear - 1] : -P.reverse) * P.final;
  const wheelRpm = Math.abs(car.wr * ratio) * 9.549296585513721;
  const engaged = hand < 0.3 && car.shift <= 0;
  let drive = 0, inertiaR = P.wheelI;
  if (engaged) {
    const rpm = Math.max(wheelRpm, P.idle + throttle * 2600 * clamp(1 - speed / 9, 0, 1));
    const push = rpm < P.redline ? engineTorque(rpm) * P.torque * throttle : 0;
    const dragT = (1 - throttle) * (12 + rpm * 0.0055) * clamp(wheelRpm / 1500, 0, 1);
    drive = (push * 0.92 - dragT) * ratio;
    inertiaR += P.engineI * ratio * ratio;
    car.rpm += (rpm - car.rpm) * 0.35;
  } else {
    car.rpm += ((throttle > 0.1 ? 7300 : Math.max(P.idle, wheelRpm * 0.8)) - car.rpm) * 0.06;
  }

  // Pneu dianteiro, no referencial da roda esterçada.
  const sd = sin(car.delta), cd = cos(car.delta);
  const vyf = car.vy + P.a * car.r;
  tyreForce(car.vx * cd + vyf * sd, -car.vx * sd + vyf * cd, car.wf, fzF, muF, P.peakX, P.peakYF, P.shapeF, R, P.spinCap);
  car.wf = spinWheel(car.wf, 0, brake * P.brakeF, P.wheelI, R);
  const fxF = tyre.fx * cd - tyre.fy * sd, fyF = tyre.fx * sd + tyre.fy * cd;
  car.slipF = tyre.rho;

  // Pneu traseiro.
  tyreForce(car.vx, car.vy - P.b * car.r, car.wr, fzR, muR, P.peakX, P.peakYR, P.shapeR, R, P.spinCap);
  car.wr = spinWheel(car.wr, drive, brake * P.brakeR + hand * P.handbrake, inertiaR, R);
  const fxR = tyre.fx, fyR = tyre.fy;
  car.slipR = tyre.rho;
  car.spin = car.wr * R - car.vx;

  // Gravidade na descida, arrasto e rolamento.
  const loc = car.loc;
  const sy = sin(car.yaw), cy = cos(car.yaw);
  const gx = -G * loc.grade * (loc.tx * cy + loc.tz * sy);
  const gy = -G * loc.grade * (-loc.tx * sy + loc.tz * cy);
  const resist = P.drag * speed / P.mass + P.roll * G / Math.max(speed, 1);
  const ax = (fxF + fxR) / P.mass, ay = (fyF + fyR) / P.mass;
  car.ax += (ax - car.ax) * DT / P.suspension;
  car.ay += (ay - car.ay) * DT / P.suspension;
  car.fzF = fzF; car.fzR = fzR;

  const vx = car.vx + DT * (ax + gx - resist * car.vx + car.r * car.vy);
  const vy = car.vy + DT * (ay + gy - resist * car.vy - car.r * car.vx);
  car.r += DT * (P.a * fyF - P.b * fyR) / P.inertia - DT * P.yawDamp * car.r;
  car.vx = vx; car.vy = vy;

  car.yaw += car.r * DT;
  const c2 = cos(car.yaw), s2 = sin(car.yaw);
  car.x += (car.vx * c2 - car.vy * s2) * DT;
  car.z += (car.vx * s2 + car.vy * c2) * DT;
  locate(track, car.x, car.z, loc.i, loc);
  collideRails(car, track, P);
  car.y = loc.y;
  car.beta = speed > 2 ? atan2(car.vy, Math.abs(car.vx)) : 0;
  car.t += DT;
}

// Guard-rail: impulso no canto que encostou, com pouco quique. Raspar custa caro: encostar
// não pode ser um jeito mais rápido de fazer a curva.
function collideRails(car, track, P) {
  const loc = car.loc;
  car.hit *= 0.9;
  // Lata raspando no aço: enquanto dura o contato, o carro perde velocidade depressa.
  if (car.hit > 0.02) { const v = Math.sqrt(car.vx * car.vx + car.vy * car.vy), k = v > 4 ? 1 - Math.min(0.5, P.scrape * DT / v) : 1; car.vx *= k; car.vy *= k; }
  // Longe das duas paredes nenhum canto alcança: 2,19 m é a meia diagonal do carro.
  if (Math.abs(loc.d) + 2.19 < track.wall) return;
  const cy = cos(car.yaw), sy = sin(car.yaw);
  const nx = -loc.tz, nz = loc.tx; // normal para a direita da pista
  for (let c = 0; c < 4; c++) {
    const lx = (c & 1 ? 1 : -1) * P.halfLength, ly = (c & 2 ? 1 : -1) * P.halfBody;
    const ox = lx * cy - ly * sy, oz = lx * sy + ly * cy;
    const side = loc.d + ox * nx + oz * nz;
    const over = Math.abs(side) - track.wall;
    if (over <= 0) continue;
    const dir = side > 0 ? -1 : 1; // para dentro da pista
    const n1 = nx * dir, n2 = nz * dir;
    car.x += n1 * over; car.z += n2 * over; loc.d += dir * over;
    const wx = car.vx * cy - car.vy * sy - car.r * oz;
    const wz = car.vx * sy + car.vy * cy + car.r * ox;
    const vn = wx * n1 + wz * n2;
    if (vn >= 0) continue;
    const t1 = -n2, t2 = n1, vt = wx * t1 + wz * t2;
    const rn = ox * n2 - oz * n1, rt = ox * t2 - oz * t1;
    const jn = -1.12 * vn / (1 / P.mass + rn * rn / P.inertia);
    const jtMax = 0.5 * jn;
    const jt = clamp(-vt / (1 / P.mass + rt * rt / P.inertia), -jtMax, jtMax);
    const ix = (jn * n1 + jt * t1) / P.mass, iz = (jn * n2 + jt * t2) / P.mass;
    car.vx += ix * cy + iz * sy;
    car.vy += -ix * sy + iz * cy;
    car.r += (jn * rn + jt * rt) / P.inertia;
    if (-vn > 0.8) { if (car.hit < 0.5) car.hits++; }
    if (-vn > 0.8 && car.hit < 0.5) { const k = 1 - Math.min(0.45, -vn * 0.06); car.vx *= k; car.vy *= k; }
    car.hit = Math.max(car.hit, -vn);
    car.hitX = car.x + ox; car.hitZ = car.z + oz;
  }
}

export const speedOf = (car) => Math.sqrt(car.vx * car.vx + car.vy * car.vy);
