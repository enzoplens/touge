import * as THREE from '../vendor/three/three.module.js';
import { createCar, placeCar, stepCar, speedOf, CAR, DT } from './sim/car.js';
import { buildTrack, FIRST_CORNERS } from './sim/track.js';
import { night, FOG } from './view/night.js';
import { buildWorld, pointUniforms } from './view/world.js';
import { buildCar, poseCar, lightCar } from './view/carmodel.js';
import { createSkids, createSmoke, createSparks } from './view/effects.js';
import { createDash } from './view/dash.js';
import { createInput } from './view/input.js';
import { createAudio } from './view/audio.js';

const $ = (q) => document.querySelector(q);
const renderer = new THREE.WebGLRenderer({ canvas: $('#scene'), antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // os shaders já entregam a cor final
const scene = new THREE.Scene(); scene.background = FOG;
const camera = new THREE.PerspectiveCamera(58, 1, 0.15, 9000);

const track = buildTrack(FIRST_CORNERS);
const world = buildWorld(scene, track);
const model = buildCar(0, { paint: [0.50, 0.50, 0.60], lower: [0.030, 0.028, 0.045], stripe: [0.30, 0.10, 0.85] });
scene.add(model.group);
const skids = createSkids(scene), smoke = createSmoke(scene, pointUniforms.uScale), sparks = createSparks(scene);
const drawDash = createDash($('#dash')), input = createInput(document), audio = createAudio();

const P = { ...CAR };
const car = createCar();
const prev = {}, view = {};
const FIELDS = ['x', 'y', 'z', 'yaw', 'delta', 'ax', 'ay', 'wf', 'wr', 'vx', 'vy'];
const keep = () => { for (const k of FIELDS) prev[k] = car[k]; };
let time = 0, running = false, done = 0, camMode = 0, camYaw = 0, override = null;

function reset(s = track.startS) {
  placeCar(car, track, s); keep(); skids.lift();
  time = 0; running = false; done = 0; camYaw = car.yaw;
}
reset();

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setSize(w, h, false);
  camera.aspect = w / h; pointUniforms.uScale.value = h * renderer.getPixelRatio() * 0.9;
}
addEventListener('resize', resize); resize();

function simulate(ctl) {
  // Na largada o carro fica seguro no freio até o primeiro toque no acelerador.
  if (!running && ctl.throttle < 0.05) ctl = { ...ctl, handbrake: 1 };
  keep(); stepCar(car, ctl, track, P);
  if (!running && ctl.throttle >= 0.05) running = true;
  if (running && !done) time += DT;
  if (!done && car.loc.s >= track.finishS) done = car.t;
  if (car.loc.s > track.length - 12) reset();
}

const rear = new THREE.Vector3(), side = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();
function effects(dt) {
  const v = speedOf(car), c = Math.cos(car.yaw), s = Math.sin(car.yaw);
  const slideR = v > 2 || Math.abs(car.spin) > 3 ? Math.min(1, Math.max(0, (car.slipR - 1.15) / 2.2)) : 0;
  const slideF = v > 3 ? Math.min(1, Math.max(0, (car.slipF - 1.75) / 2)) : 0;
  const drop = car.loc.grade * (c * car.loc.tx + s * car.loc.tz);
  for (const k of [-1, 1]) {
    for (const [name, lx, amount] of [['r', -P.b, slideR], ['f', P.a, slideF * 0.5]]) {
      const x = car.x + c * lx - s * k * 0.72, z = car.z + s * lx + c * k * 0.72, y = car.y + drop * lx + 0.022;
      const n = Math.hypot(car.vx, car.vy) || 1, wx = (car.vx * c - car.vy * s) / n, wz = (car.vx * s + car.vy * c) / n;
      skids.add(name + k, x, y, z, -wz, wx, amount);
      if (name === 'r' && slideR > 0.25 && Math.random() < dt * 70 * slideR) {
        const g = world.lightAt(x, y + 0.6, z);
        smoke.puff(x, y, z, wx * v, wz * v, slideR, [0.27 + g[0] * 0.6, 0.20 + g[1] * 0.55, 0.36 + g[2] * 0.55]);
      }
    }
  }
  if (car.hit > 2) sparks.burst(car.hitX, car.y, car.hitZ, car.vx * c - car.vy * s, car.vx * s + car.vy * c, Math.min(9, 1 + car.hit | 0));
  smoke.update(dt); sparks.update(dt);
}

function render(alpha, dt, ctl) {
  for (const k of FIELDS) view[k] = prev[k] + (car[k] - prev[k]) * alpha;
  poseCar(model, view, car.loc, dt); lightCar(model, world, view);
  const v = speedOf(car), q = model.group.quaternion;
  rear.set(1, 0, 0).applyQuaternion(q); side.set(0, 0, 1).applyQuaternion(q);
  night.uHeadPos.value[0].copy(model.group.position).addScaledVector(rear, 1.75); night.uHeadPos.value[0].y += 0.78;
  night.uHeadDir.value[0].copy(rear).multiplyScalar(1); night.uHeadDir.value[0].y -= 0.035; night.uHeadDir.value[0].normalize();
  night.uHeadOn.value[0] = 1;
  const braking = ctl.brake > 0.05 || ctl.handbrake > 0.3;
  night.uTailPos.value[0].copy(model.group.position).addScaledVector(rear, -2.7); night.uTailPos.value[0].y += 0.55;
  night.uTailOn.value[0] = braking ? 1.1 : 0.28;
  model.tailMaterial.color.setRGB(braking ? 1 : 0.52, braking ? 0.16 : 0.01, braking ? 0.32 : 0.10);

  // A câmera segue meio carro, meio trajetória: na deriva dá para ver a lateral.
  const beta = v > 3 ? Math.atan2(view.vy, Math.abs(view.vx)) : 0;
  const goal = view.yaw + Math.max(-0.9, Math.min(0.9, beta)) * 0.62;
  camYaw += (goal - camYaw) * (1 - Math.exp(-dt * 7));
  const cx = Math.cos(camYaw), cz = Math.sin(camYaw), slope = car.loc.grade * (cx * car.loc.tx + cz * car.loc.tz);
  const tall = camera.aspect < 0.9;
  if (camMode === 1) {
    eye.copy(model.group.position).addScaledVector(rear, 0.75); eye.y += 1.12;
    look.copy(eye).addScaledVector(rear, 10); camera.position.copy(eye); model.chassis.visible = false;
  } else {
    model.chassis.visible = true;
    const back = (tall ? 6.6 : 5.3) + v * 0.018, up = tall ? 2.6 : 1.85;
    eye.set(view.x - cx * back, view.y - slope * back + up, view.z - cz * back);
    camera.position.copy(eye);
    look.set(view.x + cx * 4, view.y + slope * 4 + 0.75, view.z + cz * 4);
  }
  if (car.hit > 1) { const k = Math.min(0.09, car.hit * 0.008); camera.position.y += (Math.random() - 0.5) * k; camera.position.x += (Math.random() - 0.5) * k; }
  camera.fov = (tall ? 70 : 56) + Math.min(16, v * 0.34); camera.updateProjectionMatrix(); camera.lookAt(look);
  renderer.render(scene, camera);
  drawDash({ rpm: car.rpm, kmh: v * 3.6, gear: car.gear, drift: v > 3 ? -beta * 57.3 : 0 });
  $('#time').textContent = time ? `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, '0')}` : 'pronto';
  $('#time').classList.toggle('done', !!done);
}

let last = performance.now(), acc = 0, frames = 0, fpsT = last;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
  if (document.hidden) return;
  const ctl = override ? override(car) : input.read();
  acc += dt;
  while (acc >= DT) { simulate(ctl); acc -= DT; }
  effects(dt); render(acc / DT, dt, ctl);
  audio.update(car, ctl.throttle, speedOf(car));
  if (++frames && now - fpsT > 1000) { window.__fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }
}
requestAnimationFrame(frame);

input.on('KeyR', () => reset());
input.on('KeyC', () => { camMode = (camMode + 1) % 2; });
input.on('KeyM', () => audio.mute());
input.on('KeyT', () => { $('#tune').hidden = !$('#tune').hidden; });
for (const t of ['keydown', 'pointerdown']) addEventListener(t, () => { audio.start(); document.body.classList.add('driving'); });
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); });
$('#reset').addEventListener('click', () => reset());

// Bancada de ajuste desta etapa: muda a física ao vivo para achar o ponto de que o piloto gosta.
const knobs = [
  ['Aderência', 0.8, 1.2, 1, (k) => { P.muF = CAR.muF * k; P.muR = CAR.muR * k; }],
  ['Traseira solta', 0, 1, 0.4, (k) => { P.muR = CAR.muR * (1.08 - 0.2 * k); P.yawDamp = CAR.yawDamp * (1.3 - 0.75 * k); }],
  ['Potência', 0.7, 1.6, 1, (k) => { P.torque = CAR.torque * k; }],
  ['Resposta do volante', 0.6, 1.6, 1, (k) => { P.steerIn = CAR.steerIn * k; P.steerOut = CAR.steerOut * k; }],
  ['Contra-esterço automático', 0.4, 1.1, 1, (k) => { P.caster = CAR.caster * k; }],
];
const values = knobs.map((k) => k[3]);
for (const [i, [name, lo, hi, v, apply]] of knobs.entries()) {
  const l = document.createElement('label'); l.innerHTML = `<span>${name}</span><output>${v.toFixed(2)}</output><input type="range" min="${lo}" max="${hi}" step="0.02" value="${v}">`;
  l.querySelector('input').addEventListener('input', (e) => {
    values[i] = +e.target.value; l.querySelector('output').textContent = values[i].toFixed(2);
    Object.assign(P, CAR); knobs.forEach((k, j) => { if (values[j] !== k[3]) k[4](values[j]); });
  });
  $('#tune').append(l);
}

// Piloto de teste, só para inspeção: mira um ponto à frente na linha central.
function testDriver(c) {
  const v = speedOf(c), i = Math.min(track.n - 1, Math.floor(c.loc.s + 5 + v * 0.45)), dx = track.x[i] - c.x, dz = track.z[i] - c.z;
  const e = Math.atan2(Math.sin(Math.atan2(dz, dx) - c.yaw - c.beta), Math.cos(Math.atan2(dz, dx) - c.yaw - c.beta));
  let vmax = 45; for (let k = 0; k < 70; k += 3) { const j = Math.min(track.n - 1, Math.floor(c.loc.s + k)); vmax = Math.min(vmax, Math.sqrt(Math.min(1600, 8.5 / (Math.abs(track.kappa[j]) + 1e-4)) + 2 * 7 * k)); }
  return { steer: Math.max(-1, Math.min(1, e * 5)), throttle: v < vmax ? 1 : 0, brake: v > vmax + 1 ? 0.8 : 0, handbrake: 0 };
}

// Acesso para testes automáticos no navegador.
window.__touge = { testDriver, car, track, reset, P, placeCar, THREE, camera, renderer, scene, setDriver: (f) => { override = f; },
  advance(seconds, driver) { for (let i = 0; i < seconds / DT; i++) { const c = driver(car); simulate(c); if (i % 2 === 0) effects(DT * 2); } render(1, 1, driver(car)); } };
