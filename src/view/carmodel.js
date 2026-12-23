// Monta em código o carro descrito em cars.js: carroceria, cabine, faróis, lanternas e rodas.
// No material CAR, uv.x é o brilho da pintura e uv.y o quanto a peça emite luz própria.
import * as THREE from '../../vendor/three/three.module.js';
import { nightMaterial, Mesher } from './night.js';
import { SHAPES } from './cars.js';

export function buildCar(self, colors) {
  // Carro de rua (mono) sai numa cor só; os outros têm saia escura e friso.
  const shape = SHAPES[colors.shape] ?? SHAPES.kumo, { sec } = shape, { paint } = colors, lower = shape.mono ? paint : colors.lower, stripe = shape.mono ? paint : colors.stripe;
  const uniforms = {
    uCarGlow: { value: new THREE.Vector3() }, uLampPos: { value: new THREE.Vector3(0, 50, 0) },
    uLampCol: { value: new THREE.Vector3() }, uSelf: { value: self }, uFade: { value: 1 }, uLivery: { value: new THREE.Vector3(...stripe) }, uStyle: { value: shape.style },
  };
  const material = nightMaterial('CAR', uniforms);
  const m = new Mesher();
  const F = [1, 0], S = [0, 1];
  const glass = [0.012, 0.014, 0.022], black = [0.018, 0.018, 0.022];

  const topAt = (x) => { for (let i = 0; i + 1 < sec.length; i++) if (x <= sec[i][0] && x >= sec[i + 1][0]) return sec[i][5] + (sec[i + 1][5] - sec[i][5]) * (sec[i][0] - x) / (sec[i][0] - sec[i + 1][0]); return sec[0][5]; };
  const nose = sec[0][0], rear = sec[sec.length - 1][0];
  const ring = ([x, w, y0, y1, y2, y3]) => [[x, y0, w * 0.95], [x, y1, w], [x, y1 + 0.045, w], [x, y2, w * 0.965], [x, y3, w * 0.86]];
  for (let i = 0; i + 1 < sec.length; i++) {
    const a = ring(sec[i]), b = ring(sec[i + 1]);
    for (const k of [1, -1]) {
      const f = (p) => [p[0], p[1], p[2] * k];
      for (let j = 0; j < 4; j++) m.quad(f(a[j]), f(b[j]), f(b[j + 1]), f(a[j + 1]), [lower, stripe, paint, paint][j], 0, j === 1 && !shape.mono ? 0.6 : 1, j === 1 && !shape.mono ? 0.10 : 0);
    }
    const A = a[4], B = b[4];
    m.quad(A, B, [B[0], B[1], -B[2]], [A[0], A[1], -A[2]], paint, 0, 1);
  }
  for (const [s, dir] of [[sec[0], 1], [sec[sec.length - 1], -1]]) {
    const r = ring(s);
    for (let j = 0; j < 4; j++) m.quad(r[j], r[j + 1], [r[j + 1][0], r[j + 1][1], -r[j + 1][2]], [r[j][0], r[j][1], -r[j][2]], j === 0 ? black : dir > 0 ? paint : lower, 0, 0.8);
  }
  // Tomada de ar e placa traseira refletiva.
  m.box([nose - 0.01, sec[0][2] + 0.08, 0], F, S, 0.03, 0.055, 0.42, black);
  m.box([rear - 0.015, 0.42, 0], F, S, 0.012, 0.075, 0.17, [0.5, 0.5, 0.55], 0.7);

  // Cabine: colunas pintadas, vidros escuros, traseira caindo até a tampa.
  const b = shape.cabin, { mid, midR } = b;
  const mir = (p) => [p[0], p[1], -p[2]];
  const inset = (P, k) => { const c = [0, 1, 2].map((q) => P.reduce((s, p) => s + p[q], 0) / P.length); return P.map((p) => p.map((v, q) => c[q] + (v - c[q]) * k)); };
  const pane = (P, n) => { m.quad(...P, paint, 0, 1); const o = inset(P, 0.88).map((p) => [p[0] + n[0] * 0.008, p[1] + n[1] * 0.008, p[2] + n[2] * 0.008]); m.quad(...o, glass, 0, 1.4); };
  pane([b.f, b.rf, mir(b.rf), mir(b.f)], [0.5, 0.8, 0]);
  pane([b.r, b.rr, mir(b.rr), mir(b.r)], [-0.4, 0.9, 0]);
  m.quad(b.rf, b.rr, mir(b.rr), mir(b.rf), paint, 0, 1);
  for (const k of [1, -1]) {
    const q = (p) => (k > 0 ? p : mir(p));
    if (b.quarter) {
      // Janelinha triangular entre o para-brisa e a porta, com a coluna no meio.
      const Q = b.quarter, t = (b.f[0] - Q[0]) / (b.f[0] - b.rf[0]), T = b.f.map((v, i) => v + (b.rf[i] - v) * t), D = [Q[0] - 0.07, Q[1] + 0.002, Q[2]];
      pane([b.f, Q, T, T].map(q), [0, 0.25, k]); m.quad(...[Q, D, b.rf, T].map(q), paint, 0, 1); pane([D, mid, midR, b.rf].map(q), [0, 0.25, k]);
    } else pane([b.f, mid, midR, b.rf].map(q), [0, 0.25, k]);
    pane([mid, b.r, b.rr, midR].map(q), [0, 0.25, k]);
    m.box([b.f[0] - 0.26, b.f[1] + 0.11, k * 0.80], F, S, 0.08, 0.05, 0.08, shape.style === 1 ? lower : paint, 0, 0.8); // retrovisor
  }
  // Aerofólio.
  if (shape.wing) {
    const [x, y, half, chord, kind] = shape.wing; m.box([x, y, 0], F, S, chord, 0.016, half, lower, 0, 0.8);
    if (kind !== 'lip') for (const k of [1, -1]) { const base = topAt(x), z = kind === 'high' ? 0.62 : 0.55; m.box([x + 0.01, (y + base) / 2, k * z], F, S, 0.05, Math.max(0.02, (y - base) / 2), 0.015, lower); if (kind === 'high') m.box([x, y + 0.02, k * half], F, S, chord + 0.03, 0.07, 0.012, lower, 0, 0.8); }
  }
  // Faróis. uv.y > 0 é peça que emite luz.
  const lamp = [1, 0.97, 0.9], [kind, hx, hy, hz] = shape.head;
  const disc = (mesh, x, y, z, r, col, u, v, dir = 1) => { for (let q = 0; q < 12; q++) { const p = (e, d) => [x, y + Math.sin(e / 12 * 6.2832) * d, z + Math.cos(e / 12 * 6.2832) * d]; mesh.quad([x, y, z], p(q, r), p(q + 1, r), [x, y, z], col, 0, u, v); } void dir; };
  for (const k of [1, -1]) {
    if (kind === 'popup') { m.box([hx, hy, k * hz], F, S, 0.12, 0.072, 0.135, paint, 0, 0.9); m.box([hx + 0.124, hy + 0.007, k * hz], F, S, 0.004, 0.062, 0.125, black); m.box([hx + 0.13, hy + 0.007, k * hz], F, S, 0.005, 0.045, 0.105, lamp, 0, 0, 3); }
    if (kind === 'round') { disc(m, hx + 0.03, hy, k * hz, 0.125, [0.42, 0.43, 0.5], 1.3, 0); disc(m, hx + 0.036, hy, k * hz, 0.098, lamp, 0, 3); }
    // 'swept': farol grande que sobe pela quina do capô, pintado na própria lataria pelo shader.
    if (kind === 'slim') { m.box([hx + 0.01, hy, k * hz], F, S, 0.05, 0.05, 0.20, black, 0, 1.2); m.box([hx + 0.062, hy + 0.006, k * (hz + 0.07)], F, S, 0.004, 0.026, 0.085, lamp, 0, 0, 3); m.box([hx + 0.062, hy + 0.006, k * (hz - 0.09)], F, S, 0.004, 0.026, 0.05, lamp, 0, 0, 1.6); }
    if (kind === 'blade') { m.quad([hx + 0.06, hy, k * (hz - 0.22)], [hx - 0.02, hy + 0.055, k * (hz + 0.20)], [hx - 0.03, hy + 0.10, k * (hz + 0.20)], [hx + 0.045, hy + 0.028, k * (hz - 0.22)], lamp, 0, 0, 3); }
    if (kind === 'square') { m.box([hx, hy, k * hz], F, S, 0.012, 0.085, 0.13, black, 0, 1.2); m.box([hx + 0.013, hy, k * hz], F, S, 0.004, 0.066, 0.108, lamp, 0, 0, 3); }
    if (shape.intake) { m.quad([-0.34, 0.50, k * 0.862], [-0.74, 0.50, k * 0.868], [-0.80, 0.76, k * 0.845], [-0.56, 0.76, k * 0.838], black, 0, 0.3); }
  }
  if (shape.mono) { m.box([nose - 0.004, 0.565, 0], F, S, 0.016, 0.045, 0.36, black, 0, 1.2); m.box([nose + 0.014, 0.575, 0], F, S, 0.006, 0.010, 0.36, [0.45, 0.46, 0.52], 0, 1.4); for (const k of [1, -1]) disc(m, nose - 0.012, 0.32, k * 0.60, 0.05, [0.75, 0.85, 1], 0, 0.8); }
  if (shape.intake) for (let q = 0; q < 4; q++) m.box([-1.42 - q * 0.10, topAt(-1.45) + 0.012, 0], F, S, 0.03, 0.012, 0.44, black, 0, 0.5);
  if (shape.bed) {
    for (const k of [1, -1]) m.box([-0.79, 0.77, k * 0.80], F, S, 1.21, 0.17, 0.02, paint, 0, 0.9);
    m.box([-2.0, 0.77, 0], F, S, 0.02, 0.17, 0.80, paint, 0, 0.9); m.box([0.41, 0.77, 0], F, S, 0.02, 0.17, 0.80, paint, 0, 0.9);
    const wood = [0.11, 0.085, 0.075]; for (const [x, z, h] of [[-0.1, 0.36, 0.20], [-0.1, -0.36, 0.20], [-0.72, 0.34, 0.20], [-0.72, -0.38, 0.13]]) { m.box([x, 0.62 + h, z], F, S, 0.27, h, 0.31, wood, 0, 0.1); m.box([x, 0.62 + h, z], F, S, 0.275, 0.018, 0.315, [0.04, 0.03, 0.03]); }
  }
  // Caixas de roda. O shader recorta um buraco redondo na lataria; aqui ficam o fundo preto, bem para
  // dentro, e o para-lama. Assim nada passa na frente do pneu, nem com a roda toda virada na deriva.
  for (const x of [1.14, -1.28]) for (const k of [1, -1]) for (let q = 0; q < 18; q++) {
    const full = (e) => e / 18 * 6.2832, A = (t, r, z) => [x + Math.cos(t) * r, 0.29 + Math.sin(t) * r, k * z];
    m.quad([x, 0.29, k * 0.46], A(full(q), 0.40, 0.46), A(full(q + 1), 0.40, 0.46), [x, 0.29, k * 0.46], [0.006, 0.006, 0.008], 0, 0);
    const t0 = -0.12 + (Math.PI + 0.24) * q / 18, t1 = -0.12 + (Math.PI + 0.24) * (q + 1) / 18;
    m.quad(A(t0, 0.36, 0.86), A(t1, 0.36, 0.86), A(t1, 0.38, 0.46), A(t0, 0.38, 0.46), [0.008, 0.008, 0.01], 0, 0);
    m.quad(A(t0, 0.352, 0.898), A(t1, 0.352, 0.898), A(t1, 0.375, 0.902), A(t0, 0.375, 0.902), paint, 0, 0.95);
    m.quad(A(t0, 0.375, 0.902), A(t1, 0.375, 0.902), A(t1, 0.45, 0.822), A(t0, 0.45, 0.822), paint, 0, 0.95);
    m.quad(A(t0, 0.352, 0.898), A(t1, 0.352, 0.898), A(t1, 0.36, 0.84), A(t0, 0.36, 0.84), [0.01, 0.01, 0.012], 0, 0);
  }
  // Detalhes: lábio dianteiro, saias, difusor, escapes, entradas no capô e maçanetas.
  const carbon = [0.022, 0.022, 0.028], chrome = [0.42, 0.43, 0.5];
  m.box([nose - 0.09, sec[1][2] - 0.002, 0], F, S, 0.11, 0.012, 0.74, carbon, 0, 0.7); m.box([-0.07, 0.165, 0.84], F, S, 0.80, 0.045, 0.035, carbon, 0, 0.7); m.box([-0.07, 0.165, -0.84], F, S, 0.80, 0.045, 0.035, carbon, 0, 0.7);
  m.box([rear, 0.27, 0], F, S, 0.05, 0.085, 0.60, carbon, 0, 0.5); for (let q = -2; q <= 2; q++) m.box([rear - 0.06, 0.25, q * 0.2], F, S, 0.05, 0.07, 0.008, carbon, 0, 0.5);
  for (const k of [1, -1]) {
    m.box([rear - 0.06, 0.30, k * 0.52], F, S, 0.06, 0.042, 0.042, chrome, 0, 1.4); m.box([rear - 0.125, 0.30, k * 0.52], F, S, 0.002, 0.03, 0.03, [0.004, 0.004, 0.005]);
    if (shape.vents) { const y = topAt(1.12); m.box([1.12, y + 0.004, k * shape.vents], F, S, 0.16, 0.012, 0.085, black, 0, 0.3); for (let q = 0; q < 3; q++) m.box([1.03 + q * 0.085, y + 0.018, k * shape.vents], F, S, 0.012, 0.012, 0.085, carbon, 0, 0.8); }
    m.box([b.mid[0] + 0.14, b.mid[1] - 0.10, k * 0.822], F, S, 0.07, 0.013, 0.012, chrome, 0, 1.2); if (kind === 'popup') m.box([2.045, 0.445, k * 0.55], F, S, 0.012, 0.028, 0.13, [0.7, 0.85, 1], 0, 0, 0.8);
  }
  m.box([nose + 0.01, sec[0][3] + 0.07, 0], F, S, 0.01, 0.018, 0.07, chrome, 0, 1.4);
  const body = new THREE.Mesh(m.geometry(), material);

  // Lanterna: régua vermelha dividida em blocos, geometria à parte para acender no freio.
  const t = new Mesher();
  const [tk, ty] = shape.tail, tx = rear - 0.012, red = [1, 0.03, 0.16];
  if (tk === 'blocks') for (let q = -6; q <= 6; q++) if (Math.abs(q) > 1.5) t.box([tx, ty, q * 0.112], F, S, 0.012, 0.05, 0.049, red, 0, 0, 1);
  if (tk === 'bar') t.box([tx, ty, 0], F, S, 0.012, 0.022, 0.70, red, 0, 0, 1);
  if (tk === 'quad') for (const z of [0.34, 0.60]) for (const k of [1, -1]) disc(t, tx - 0.014, ty, k * z, 0.095, red, 0, 1);
  if (tk === 'tall') for (const k of [1, -1]) t.box([tx, ty, k * 0.66], F, S, 0.012, 0.115, 0.055, red, 0, 0, 1);
  if (tk === 'tower') for (const k of [1, -1]) { t.box([tx - 0.004, ty, k * 0.68], F, S, 0.022, 0.155, 0.072, red, 0, 0, 1); t.box([tx, ty - 0.11, k * 0.54], F, S, 0.016, 0.042, 0.07, red, 0, 0, 1); }
  if (tk === 'small') for (const k of [1, -1]) t.box([tx, ty, k * 0.64], F, S, 0.012, 0.045, 0.10, red, 0, 0, 1);
  const tailMaterial = new THREE.MeshBasicMaterial({ color: 0xff1030, side: THREE.DoubleSide });
  const tail = new THREE.Mesh(t.geometry(), tailMaterial);

  // Rodas.
  const w = new Mesher(), N = 24, R = 0.295, W = 0.12, rim = colors.rim ?? [0.46, 0.47, 0.54];
  for (let q = 0; q < N; q++) {
    const c = [q, q + 1].map((e) => [Math.cos(e / N * 6.2832), Math.sin(e / N * 6.2832)]);
    const P = (k, r, z) => [c[k][0] * r, c[k][1] * r, z];
    w.quad(P(0, R, -W), P(1, R, -W), P(1, R, W), P(0, R, W), [0.02, 0.02, 0.022]);
    for (const z of [-W, W]) {
      w.quad(P(0, R, z), P(1, R, z), P(1, 0.21, z), P(0, 0.21, z), [0.024, 0.024, 0.027]);
      w.quad(P(0, 0.21, z), P(1, 0.21, z), P(1, 0.185, z), P(0, 0.185, z), [0.55, 0.56, 0.62], 0, 0.9);
      w.quad(P(0, 0.18, z * 0.7), P(1, 0.18, z * 0.7), P(1, 0, z * 0.9), P(0, 0, z * 0.9), q % 4 < 2 ? rim : [0.012, 0.012, 0.015], 0, q % 4 < 2 ? 0.9 : 0);
    }
  }
  const wheelGeo = w.geometry(), wheels = [];
  for (const [x, z] of [[1.14, 0.772], [1.14, -0.772], [-1.28, 0.772], [-1.28, -0.772]]) {
    const pivot = new THREE.Group(), wheel = new THREE.Mesh(wheelGeo, material);
    pivot.position.set(x, 0.29, z); pivot.add(wheel); wheels.push({ pivot, wheel });
  }
  // Sombra de contato: ancora o carro no asfalto.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 q; void main() { q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 q; void main() { vec2 a = smoothstep(vec2(1.0), vec2(0.55, 0.45), abs(q)); gl_FragColor = vec4(0.0, 0.0, 0.0, a.x * a.y * 0.8); }',
  }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; shadow.renderOrder = 1;

  const chassis = new THREE.Group(), group = new THREE.Group();
  chassis.add(body, tail);
  group.add(chassis, shadow, ...wheels.map((q) => q.pivot));
  const flare = kind === 'popup' ? [hx + 0.2, hy + 0.03, hz] : [hx + 0.08, hy, hz], tz = { blocks: 0.45, bar: 0.5, quad: 0.47, tall: 0.66, tower: 0.67, small: 0.64 }[tk];
  return { flare, tailFlare: [rear - 0.07, ty, tz], group, chassis, wheels, tailMaterial, uniforms, spinF: 0, spinR: 0 };
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
// s: estado interpolado da simulação (posição, rumo, comandos, acelerações).
export function poseCar(model, s, loc, dt) {
  X.set(Math.cos(s.yaw), 0, Math.sin(s.yaw));
  Y.set(-loc.tx * loc.grade, 1, -loc.tz * loc.grade).normalize();
  X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y);
  M.makeBasis(X, Y, Z);
  model.group.quaternion.setFromRotationMatrix(M);
  model.group.position.set(s.x, s.y, s.z);
  model.chassis.rotation.set(s.ay * 0.0062, 0, s.ax * 0.0042);
  model.spinF += s.wf * dt; model.spinR += s.wr * dt;
  model.wheels.forEach((w, i) => {
    w.pivot.rotation.y = i < 2 ? -s.delta : 0;
    w.wheel.rotation.z = -(i < 2 ? model.spinF : model.spinR);
  });
}

// Luz que chega ao carro: brilho médio no ponto e o poste mais próximo, para o reflexo.
export function lightCar(model, world, s) {
  const g = world.lightAt(s.x, s.y + 0.8, s.z);
  model.uniforms.uCarGlow.value.set(...g);
  let best = null, bd = 1e9;
  for (const l of world.lamps) { const d = (l.x - s.x) ** 2 + (l.z - s.z) ** 2; if (d < bd) { bd = d; best = l; } }
  if (best) {
    model.uniforms.uLampPos.value.set(best.x, best.y, best.z);
    const k = 1 / (1 + bd / 420);
    model.uniforms.uLampCol.value.set(world.LAMP[0] * k, world.LAMP[1] * k, world.LAMP[2] * k);
  }
}
