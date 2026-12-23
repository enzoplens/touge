// Palco: tudo que é desenhado em 3D passa por aqui. Lê a simulação e nunca escreve nela.
import * as THREE from '../../vendor/three/three.module.js';
import { night, FOG } from './night.js';
import { neonTime } from './neon.js';
import { createRush } from './rush.js';
import { buildWorld, pointShader, pointUniforms } from './world.js';
import { buildCar, poseCar, lightCar } from './carmodel.js';
import { createSkids, createSmoke, createSparks } from './effects.js';
import { CAR, speedOf } from '../sim/car.js';
import { locate, newLocation } from '../sim/track.js';
import { castRay, RAY_ANGLES, RAY_MAX, NOTE_AT } from '../ai/sensors.js';

const FIELDS = ['x', 'y', 'z', 'yaw', 'delta', 'ax', 'ay', 'wf', 'wr', 'vx', 'vy'];
export const PAINT = {
    player: { paint: [0.62, 0.62, 0.74], lower: [0.030, 0.028, 0.045], stripe: [0.42, 0.12, 1.0], rim: [0.40, 0.30, 0.62] },
  legend: { shape: 'raijin', paint: [0.030, 0.018, 0.055], lower: [0.012, 0.010, 0.018], stripe: [1.0, 0.10, 0.42], rim: [0.55, 0.10, 0.24] },
  rival: { shape: 'hayate', paint: [0.055, 0.075, 0.090], lower: [0.016, 0.018, 0.022], stripe: [0.10, 0.75, 0.66] },
};
export const paintOf = (rgb, shape = 'kumo') => ({ shape, paint: rgb.map((c) => c * 0.62), lower: [0.02, 0.02, 0.03], stripe: rgb });

// Níveis de qualidade. A resolução é a última coisa a cair, porque é a que mais aparece.
const TIERS = [
  { samples: 0, blur: false, pixels: 1, trees: [38, 260], smoke: 0.35 },
  { samples: 0, blur: true, pixels: 1.25, trees: [70, 360], smoke: 0.7 },
  { samples: 4, blur: true, pixels: 1.75, trees: [120, 470], smoke: 1 },
];

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // os shaders já entregam a cor final
  const scene = new THREE.Scene(); scene.background = FOG;
  const camera = new THREE.PerspectiveCamera(58, 1, 0.15, 9000);
  const skids = createSkids(scene), smoke = createSmoke(scene, pointUniforms.uScale), sparks = createSparks(scene);
  const overlay = createOverlay(scene), flares = createFlares(scene), rush = createRush(renderer, scene);
  let world = null, track = null, actors = [], tier = 2, sharp = 1, ceiling = 2, manual = null, slow = 0, good = 0, crawl = 0, camYaw = 0, snap = true, W = 1, H = 1;
  const axis = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3(), eyeS = new THREE.Vector3(), lookS = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; W = w; H = h; rush.resize();
    renderer.setPixelRatio(Math.max(0.8, Math.min(devicePixelRatio, TIERS[tier].pixels) * sharp)); rush.setSamples(TIERS[tier].samples); renderer.setSize(w, h, false);
    camera.aspect = w / h; pointUniforms.uScale.value = h * renderer.getPixelRatio() * 0.9;
  }
  new ResizeObserver(resize).observe(canvas);

  const api = {
    renderer, scene, camera, overlay, turn: 0.7,
    get world() { return world; },
    setTrack(t) { if (t === track) return; world?.dispose(); track = t; world = buildWorld(scene, t); skids.clear(); snap = true; },
    // Cada ator: { car, paint, lights }. O estado anterior fica guardado para interpolar.
    setActors(list) {
      for (const a of actors) { scene.remove(a.model.group); a.model.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
      actors = list.map((q, i) => {
        const model = buildCar(i < 2 && q.lights !== false ? i : -1, q.paint); scene.add(model.group);
        return Object.assign(q, { model, prev: {}, view: {}, slot: i, lit: i < 2 && q.lights !== false });
      });
      actors.forEach(api.keep); snap = true; night.uHeadOn.value = [0, 0]; night.uTailOn.value = [0, 0];
    },
    get actors() { return actors; },
    keep(a) { for (const k of FIELDS) a.prev[k] = a.car[k]; },
    cut() { snap = true; skids.lift(); for (const a of actors) api.keep(a); },
    wipe() { skids.clear(); },
    render(alpha, dt, { focus = 0, view = 'chase', still = false } = {}) {
      if (!still) neonTime.value = (neonTime.value + dt) % 1000;
      actors.forEach((a) => {
        for (const k of FIELDS) a.view[k] = a.prev[k] + (a.car[k] - a.prev[k]) * alpha;
        poseCar(a.model, a.view, a.car.loc, still ? 0 : dt); lightCar(a.model, world, a.view);
        const ctl = a.ctl ?? {}, braking = ctl.brake > 0.05 || ctl.handbrake > 0.3; a.braking = braking;
        a.model.tailMaterial.color.setRGB(braking ? 1 : 0.52, braking ? 0.16 : 0.01, braking ? 0.32 : 0.10);
        axis.set(1, 0, 0).applyQuaternion(a.model.group.quaternion);
        if (a.lit) {
          const p = a.model.group.position, hp = night.uHeadPos.value[a.slot], hd = night.uHeadDir.value[a.slot], tp = night.uTailPos.value[a.slot];
          hp.copy(p).addScaledVector(axis, 1.75); hp.y += 0.78; hd.copy(axis); hd.y -= 0.035; hd.normalize();
          tp.copy(p).addScaledVector(axis, -2.7); tp.y += 0.55;
          night.uHeadOn.value[a.slot] = 1; night.uTailOn.value[a.slot] = braking ? 1.1 : 0.28;
        }
        if (!still) effects(a, dt);
      });
      flares.update(actors, camera); smoke.update(still ? 0 : dt); sparks.update(still ? 0 : dt);
      const lead = actors[focus] ?? actors[0], mist = track.mist, s = lead?.car.loc.s ?? 0, thick = mist ? Math.max(0, Math.min(1, (s - mist[0]) / 80, (mist[1] - s) / 80)) : 0;
      night.uFogDensity.value = 0.0052 + thick * 0.0085;
      const shown = place(lead, dt, view); world.update(camera.position, TIERS[tier].trees); const quick = lead && !still && (shown === 'chase' || shown === 'hood');
      rush.render(camera, lead, quick ? speedOf(lead.car) : 0, still ? 0 : dt, TIERS[tier].blur, shown === 'hood');
    },
    // Mede o computador logo na abertura, para já começar no nível certo. readPixels obriga a placa a
    // terminar cada quadro antes do próximo.
    benchmark() {
      const gl = renderer.getContext(), px = new Uint8Array(4), once = () => { api.render(1, 0.001, { view: 'chase' }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      for (let k = 0; k < 5; k++) once(); let ms = 1e9; for (let k = 0; k < 5; k++) { const t = performance.now(); once(); ms = Math.min(ms, performance.now() - t); }
      if (manual === null) { tier = ms > 13 ? 0 : ms > 7 ? 1 : 2; ceiling = 2; resize(); } snap = true; return ms;
    },
    // Chamada uma vez por segundo. Desce depressa quando engasga, sobe devagar e não insiste num nível
    // que já falhou. Devolve true quando nem o nível mais leve resolve.
    tuneQuality(fps) {
      crawl = fps < 24 && tier === 0 ? crawl + 1 : 0;
      if (manual !== null) return crawl > 4;
      slow = fps < 48 ? slow + 1 : 0; good = fps > 56 ? good + 1 : 0;
      if (slow >= 2) { slow = 0; if (tier > 0) { ceiling = tier - 1; tier--; resize(); } else if (sharp > 0.81) { sharp = Math.max(0.8, sharp - 0.1); resize(); } }
      else if (good >= 12) { good = 0; if (sharp < 1) { sharp = Math.min(1, sharp + 0.1); resize(); } else if (tier < ceiling) { tier++; resize(); } }
      return crawl > 4;
    },
    // null = automático; 0 = leve; 2 = bonito.
    setQuality(v) { manual = v; sharp = 1; ceiling = 2; slow = good = crawl = 0; if (v !== null) tier = v; resize(); },
    get gpu() { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); },
    get state() { return { tier, sharp, pixels: renderer.getPixelRatio() }; },
    project(x, y, z) { axis.set(x, y, z).project(camera); return [(axis.x + 1) / 2 * W, (1 - axis.y) / 2 * H, axis.z]; },
  };

  function effects(a, dt) {
    const car = a.car, v = speedOf(car), c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    const slideR = v > 2 || Math.abs(car.spin) > 3 ? Math.min(1, Math.max(0, (car.slipR - 1.15) / 2.2)) : 0;
    const slideF = v > 3 ? Math.min(1, Math.max(0, (car.slipF - 1.75) / 2)) : 0;
    const drop = car.loc.grade * (c * car.loc.tx + s * car.loc.tz), n = v || 1;
    const wx = (car.vx * c - car.vy * s) / n, wz = (car.vx * s + car.vy * c) / n;
    for (const k of [-1, 1]) for (const [name, lx, amount] of [['r', -CAR.b, slideR], ['f', CAR.a, slideF * 0.5]]) {
      const x = car.x + c * lx - s * k * 0.72, z = car.z + s * lx + c * k * 0.72, y = car.y + drop * lx + 0.022;
      skids.add(a.slot + name + k, x, y, z, -wz, wx, amount);
      if (name === 'r' && slideR > 0.25 && Math.random() < dt * 70 * slideR * TIERS[tier].smoke) {
        const g = world.lightAt(x, y + 0.6, z);
        smoke.puff(x, y, z, wx * v, wz * v, slideR, [0.27 + g[0] * 0.6, 0.20 + g[1] * 0.55, 0.36 + g[2] * 0.55]);
      }
    }
    if (car.hit > 2) sparks.burst(car.hitX, car.y, car.hitZ, wx * v, wz * v, Math.min(9, 1 + car.hit | 0));
  }

  let orbit = 0, crane = 0, pull = 0, shakeT = 0; const still0 = (dt) => dt <= 0, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function place(a, dt, view) {
    if (!a) return;
    // Dentro do túnel não cabe câmera aérea.
    if ((view === 'drone' || view === 'top') && a.car.loc.s > track.finishS - 9) view = 'chase';
    const q = a.view, car = a.car, v = speedOf(car), g = a.model.group, tall = camera.aspect < 0.9, loc = car.loc;
    const beta = v > 3 ? Math.atan2(q.vy, Math.abs(q.vx)) : 0, goal = q.yaw + Math.max(-0.9, Math.min(0.9, beta)) * 0.62;
    if (snap) camYaw = goal;
    camYaw += (goal - camYaw) * (1 - Math.exp(-dt * 7));
    const rushK = Math.min(1, v / 38); pull += ((still0(dt) ? 0 : car.ax) - pull) * (1 - Math.exp(-dt * 3));
    // O campo de visão abre com a velocidade e um pouco mais na arrancada: é o que mais dá sensação de rapidez.
    let cx = Math.cos(camYaw), cz = Math.sin(camYaw), fov = 57 + 31 * Math.pow(rushK, 1.15) + Math.max(-4, Math.min(5, pull * 0.7));
    const slope = loc.grade * (cx * loc.tx + cz * loc.tz);
    a.model.chassis.visible = view !== 'hood';
    if (view === 'hood') {
      axis.set(1, 0, 0).applyQuaternion(g.quaternion); eye.copy(g.position).addScaledVector(axis, 0.75); eye.y += 1.12; look.copy(eye).addScaledVector(axis, 10);
    } else if (view === 'drone') {
      eye.set(q.x - cx * 13, q.y - slope * 13 + 11.5, q.z - cz * 13); look.set(q.x + cx * 12, q.y + slope * 12, q.z + cz * 12); fov = 54;
    } else if (view === 'top') {
      eye.set(q.x - cx * 2, q.y + 46, q.z - cz * 2); look.set(q.x + cx * 9, q.y, q.z + cz * 9); fov = 52;
    } else if (view === 'garage') {
      // Prato giratório: o carro parado e a câmera em volta, deslocada para sobrar espaço ao painel.
      api.turn += dt * 0.32; const t = q.yaw + api.turn, r = tall ? 8.8 : 7.2, wide = camera.aspect > 1.25 ? 1 : 0, c = Math.cos(t), s = Math.sin(t);
      eye.set(q.x + c * r, q.y + 1.75, q.z + s * r); look.set(q.x + s * -1.05 * wide, q.y + (wide ? 0.55 : -0.85), q.z + c * 1.05 * wide); fov = 40;
      a.model.uniforms.uCarGlow.value.addScalar(0.55); a.model.uniforms.uLampPos.value.set(q.x + c * 5 - s * 4, q.y + 5, q.z + s * 5 + c * 4); a.model.uniforms.uLampCol.value.set(0.7, 0.8, 1.0);
    } else if (view === 'cinema') {
      orbit += dt * 0.07; const t = camYaw + Math.PI + Math.sin(orbit) * 1.25 + 0.5, r = 7.6;
      eye.set(q.x + Math.cos(t) * r, q.y + 1.7 + Math.sin(orbit * 0.7) * 0.5, q.z + Math.sin(t) * r); locate(track, eye.x, eye.z, loc.i, spot);
      const lim = track.wall - 0.5; if (Math.abs(spot.d) > lim) { const k = spot.d - Math.sign(spot.d) * lim; eye.x += spot.tz * k; eye.z -= spot.tx * k; }
      eye.y = Math.max(eye.y, spot.y + 1.1); look.set(q.x + cx * 1.5, q.y + 0.7, q.z + cz * 1.5); fov = 50;
    } else {
      const back = (tall ? 6.4 : 5.2) - rushK * 1.0 + Math.max(-0.35, Math.min(0.6, pull * 0.07)), up = (tall ? 2.5 : 1.75) - rushK * 0.42 + Math.max(0, a.model.roof - 1.22) * 1.25;
      eye.set(q.x - cx * back, q.y - slope * back + up, q.z - cz * back); look.set(q.x + cx * 4, q.y + slope * 4 + 0.75, q.z + cz * 4);
    }
    if (view === 'finish') {
      // Grua da chegada: sobe de trás do carro e fica olhando a boca do túnel, com um leve balanço.
      crane += dt; const i = Math.max(0, Math.floor(track.finishS - 34)), sway = Math.sin(crane * 0.35) * 3.2, up = 6.5 + 5.5 * Math.min(1, crane / 3.5);
      eye.set(track.x[i] - track.tz[i] * sway, track.y[i] + up, track.z[i] + track.tx[i] * sway); const j = track.finishS + 2; look.set(track.x[j], track.y[j] + 4.6, track.z[j]); fov = 52;
    } else crane = 0;
    const soft = view === 'finish' || view === 'cinema' || view === 'top' || view === 'drone';
    if (snap || !soft) { eyeS.copy(eye); lookS.copy(look); } else { const slow = view === 'finish' ? 0.9 + Math.min(2, crane) * 0.5 : 0, k = 1 - Math.exp(-dt * (slow || (view === 'cinema' ? 3.5 : 14))); eyeS.lerp(eye, k); lookS.lerp(look, 1 - Math.exp(-dt * (slow ? slow * 1.7 : 14))); }
    snap = false; camera.position.copy(eyeS);
    if (car.hit > 1 && view !== 'cinema' && view !== 'finish') { const k = Math.min(0.09, car.hit * 0.008); camera.position.y += (Math.random() - 0.5) * k; camera.position.x += (Math.random() - 0.5) * k; }
    // Trepidação do asfalto, que cresce com a velocidade.
    if (!calm && (view === 'chase' || view === 'hood')) { shakeT += dt * (9 + v * 1.5); const k = (0.0015 + 0.013 * rushK * rushK) * (view === 'hood' ? 0.6 : 1); camera.position.y += (Math.sin(shakeT * 2.1) + Math.sin(shakeT * 3.7 + 1)) * k; camera.position.x += Math.sin(shakeT * 2.9 + 2) * k * 0.7; }
    camera.fov = Math.min(98, fov + (tall ? 12 : 0)); camera.updateProjectionMatrix(); camera.lookAt(lookS); return view;
  }
  const spot = newLocation();
  resize();
  return api;
}

// Brilho dos faróis e lanternas visto de longe.
function createFlares(scene, max = 48) {
  const pos = new Float32Array(max * 3), size = new Float32Array(max), tint = new Float32Array(max * 3), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ ...pointShader, uniforms: pointUniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  p.frustumCulled = false; p.renderOrder = 7; scene.add(p); const v = new THREE.Vector3(), f = new THREE.Vector3(), e = new THREE.Vector3();
  return { update(actors, camera) {
    let n = 0;
    for (const a of actors) for (const [x, y, z, back] of [[0, 1], [0, -1], [1, 1], [1, -1]].map(([b, k]) => { const q = b ? a.model.tailFlare : a.model.flare; return [q[0], q[1], q[2] * k, b]; })) {
      if (n >= max) break;
      v.set(x, y, z).applyQuaternion(a.model.group.quaternion).add(a.model.group.position); f.set(back ? -1 : 1, 0, 0).applyQuaternion(a.model.group.quaternion);
      e.copy(camera.position).sub(v).normalize(); const k = Math.max(0, f.dot(e)), on = back ? (a.braking ? 1.1 : 0.35) * k : k ** 3 * 1.6;
      pos.set([v.x, v.y, v.z], n * 3); size[n] = on < 0.02 ? 0 : back ? 1.3 : 3.2; tint.set(back ? [on * 0.8, on * 0.04, on * 0.2] : [on * 0.8, on * 0.85, on], n * 3); n++;
    }
    size.fill(0, n); tint.fill(0, n * 3); g.setDrawRange(0, n); for (const k in g.attributes) g.attributes[k].needsUpdate = true;
  } };
}

// O que a rede enxerga, desenhado no asfalto: raios até o guard-rail, notas de curva e previsão.
function createOverlay(scene, max = 2600) {
  const pos = new Float32Array(max * 12), col = new Float32Array(max * 16), index = [];
  for (let i = 0; i < max; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('c', new THREE.BufferAttribute(col, 4)); g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'attribute vec4 c; varying vec4 v; void main() { v = c; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec4 v; void main() { gl_FragColor = vec4(v.rgb * v.a, 1.0); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; scene.add(mesh);
  let n = 0; const p = newLocation();
  const quad = (a, b, c, d, rgb, a0, a1 = a0) => { if (n >= max) return; pos.set([...a, ...b, ...c, ...d], n * 12); col.set([...rgb, a0, ...rgb, a0, ...rgb, a1, ...rgb, a1], n * 16); n++; };
  // Fita deitada entre dois pontos.
  const strip = (x0, y0, z0, x1, y1, z1, w0, w1, rgb, a0, a1) => { const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l, nz = (x1 - x0) / l; quad([x0 - nx * w0, y0, z0 - nz * w0], [x0 + nx * w0, y0, z0 + nz * w0], [x1 + nx * w1, y1, z1 + nz * w1], [x1 - nx * w1, y1, z1 - nz * w1], rgb, a0, a1); };
  return {
    begin() { n = 0; },
    end() { g.setDrawRange(0, n * 6); g.attributes.position.needsUpdate = g.attributes.c.needsUpdate = true; },
    rays(a, track, inOff, pull) {
      const q = a.view;
      RAY_ANGLES.forEach((ang, k) => {
        if (inOff?.[k]) return;
        const t = castRay(track, q.x, q.z, q.yaw + ang, a.car.loc.i), c = Math.cos(q.yaw + ang), s = Math.sin(q.yaw + ang), near = 1 - Math.sqrt(t / RAY_MAX);
        const rgb = [0.30 + 0.7 * near, 0.95 - 0.65 * near, 0.95 - 0.35 * near], b = 0.35 + Math.min(1, Math.abs(pull?.[k] ?? 0) * 3) * 0.65, N = 8;
        let px = q.x + c * 1.2, pz = q.z + s * 1.2, py = q.y + 0.35;
        for (let i = 1; i <= N; i++) { const d = 1.2 + (t - 1.2) * i / N, x = q.x + c * d, z = q.z + s * d; locate(track, x, z, a.car.loc.i, p); const y = p.y + 0.35; strip(px, py, pz, x, y, z, 0.035, 0.035, rgb, b, b); px = x; py = y; pz = z; }
        if (t < RAY_MAX - 0.5) { const u = [px - s * 0.28, py, pz + c * 0.28], w = [px + s * 0.28, py, pz - c * 0.28]; quad([u[0], py - 0.3, u[2]], [w[0], py - 0.3, w[2]], [w[0], py + 0.3, w[2]], [u[0], py + 0.3, u[2]], rgb, 0.9); }
      });
    },
    notes(a, track, inOff, pull) {
      NOTE_AT.forEach((at, k) => {
        if (inOff?.[7 + k]) return;
        const i = Math.min(track.n - 8, a.car.loc.i + at), kap = track.kappa[i], turn = Math.max(-1, Math.min(1, kap * 18)), on = 0.35 + Math.min(1, Math.abs(pull?.[7 + k] ?? 0) * 3) * 0.65;
        const P = (f, d) => { const j = Math.min(track.n - 1, Math.max(0, Math.round(i + f))); return [track.x[j] - track.tz[j] * d, track.y[j] + 0.07, track.z[j] + track.tx[j] * d]; };
        const rgb = [0.55, 0.36, 1.0];
        quad(P(0, -3.6), P(0, 3.6), P(1, 3.6), P(1, -3.6), rgb, on * 0.55);
        // Barra que cresce para o lado da curva: é o número que entra na rede.
        if (Math.abs(turn) > 0.03) { const e = turn * 3.6; quad(P(1, 0), P(1, e), P(3, e), P(3, 0), rgb, on); }
      });
    },
    path(pts, rgb, power = 0.9, width = 0.16) {
      for (let i = 3; i + 2 < pts.length; i += 3) { const f = 1 - i / pts.length; strip(pts[i - 3], pts[i - 2] + 0.09, pts[i - 1], pts[i], pts[i + 1] + 0.09, pts[i + 2], width, width, rgb, power * (0.25 + 0.75 * f), power * (0.25 + 0.75 * f)); }
    },
  };
}
