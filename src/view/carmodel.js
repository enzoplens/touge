// Cupê original, desenhado em código: cunha baixa, faróis escamoteáveis e lanterna de fora a fora.
// No material CAR, uv.x é o brilho da pintura e uv.y o quanto a peça emite luz própria.
import * as THREE from '../../vendor/three/three.module.js';
import { nightMaterial, Mesher } from './night.js';

export function buildCar(self, colors) {
  const { paint, lower, stripe } = colors;
  const uniforms = {
    uCarGlow: { value: new THREE.Vector3() }, uLampPos: { value: new THREE.Vector3(0, 50, 0) },
    uLampCol: { value: new THREE.Vector3() }, uSelf: { value: self }, uFade: { value: 1 }, uLivery: { value: new THREE.Vector3(...stripe) },
  };
  const material = nightMaterial('CAR', uniforms);
  const m = new Mesher();
  const F = [1, 0], S = [0, 1];
  const glass = [0.012, 0.014, 0.022], black = [0.018, 0.018, 0.022];

  // Seções da carroceria, da frente para trás: x, meia largura, base, vinco, linha de cintura, topo.
  const sec = [
    [2.04, 0.70, 0.24, 0.40, 0.50, 0.54], [1.94, 0.78, 0.17, 0.42, 0.57, 0.62], [1.45, 0.83, 0.15, 0.46, 0.66, 0.72],
    [0.95, 0.84, 0.15, 0.48, 0.72, 0.80], [0.30, 0.83, 0.15, 0.48, 0.76, 0.84], [-0.90, 0.83, 0.15, 0.49, 0.79, 0.86],
    [-1.45, 0.84, 0.16, 0.50, 0.81, 0.90], [-1.90, 0.81, 0.24, 0.50, 0.81, 0.90], [-2.03, 0.76, 0.32, 0.50, 0.78, 0.86],
  ];
  const ring = ([x, w, y0, y1, y2, y3]) => [[x, y0, w * 0.95], [x, y1, w], [x, y1 + 0.045, w], [x, y2, w * 0.965], [x, y3, w * 0.86]];
  for (let i = 0; i + 1 < sec.length; i++) {
    const a = ring(sec[i]), b = ring(sec[i + 1]);
    for (const k of [1, -1]) {
      const f = (p) => [p[0], p[1], p[2] * k];
      for (let j = 0; j < 4; j++) m.quad(f(a[j]), f(b[j]), f(b[j + 1]), f(a[j + 1]), [lower, stripe, paint, paint][j], 0, j === 1 ? 0.6 : 1, j === 1 ? 0.10 : 0);
    }
    const A = a[4], B = b[4];
    m.quad(A, B, [B[0], B[1], -B[2]], [A[0], A[1], -A[2]], paint, 0, 1);
  }
  for (const [s, dir] of [[sec[0], 1], [sec[sec.length - 1], -1]]) {
    const r = ring(s);
    for (let j = 0; j < 4; j++) m.quad(r[j], r[j + 1], [r[j + 1][0], r[j + 1][1], -r[j + 1][2]], [r[j][0], r[j][1], -r[j][2]], j === 0 ? black : dir > 0 ? paint : lower, 0, 0.8);
  }
  // Tomada de ar e placa traseira refletiva.
  m.box([2.03, 0.30, 0], F, S, 0.03, 0.055, 0.42, black);
  m.box([-2.045, 0.42, 0], F, S, 0.012, 0.075, 0.17, [0.5, 0.5, 0.55], 0.7);

  // Cabine: colunas pintadas, vidros escuros, traseira caindo até a tampa.
  const b = { f: [0.88, 0.80, 0.70], rf: [0.10, 1.20, 0.545], rr: [-0.72, 1.215, 0.545], r: [-1.62, 0.89, 0.66] };
  const mid = [-0.42, 0.845, 0.715], midR = [-0.46, 1.215, 0.55];
  const mir = (p) => [p[0], p[1], -p[2]];
  const inset = (P, k) => { const c = [0, 1, 2].map((q) => P.reduce((s, p) => s + p[q], 0) / P.length); return P.map((p) => p.map((v, q) => c[q] + (v - c[q]) * k)); };
  const pane = (P, n) => { m.quad(...P, paint, 0, 1); const o = inset(P, 0.88).map((p) => [p[0] + n[0] * 0.008, p[1] + n[1] * 0.008, p[2] + n[2] * 0.008]); m.quad(...o, glass, 0, 1.4); };
  pane([b.f, b.rf, mir(b.rf), mir(b.f)], [0.5, 0.8, 0]);
  pane([b.r, b.rr, mir(b.rr), mir(b.r)], [-0.4, 0.9, 0]);
  m.quad(b.rf, b.rr, mir(b.rr), mir(b.rf), paint, 0, 1);
  for (const k of [1, -1]) {
    const q = (p) => (k > 0 ? p : mir(p));
    pane([b.f, mid, midR, b.rf].map(q), [0, 0.25, k]);
    pane([mid, b.r, b.rr, midR].map(q), [0, 0.25, k]);
    m.box([0.62, 0.90, k * 0.80], F, S, 0.09, 0.05, 0.08, paint, 0, 0.8); // retrovisor
  }
  // Aerofólio.
  m.box([-1.93, 1.03, 0], F, S, 0.13, 0.016, 0.70, lower, 0, 0.8);
  for (const k of [1, -1]) m.box([-1.92, 0.955, k * 0.55], F, S, 0.05, 0.07, 0.015, lower);
  // Faróis escamoteáveis levantados.
  for (const k of [1, -1]) {
    m.box([1.58, 0.755, k * 0.55], F, S, 0.12, 0.072, 0.135, paint, 0, 0.9); m.box([1.704, 0.762, k * 0.55], F, S, 0.004, 0.062, 0.125, black);
    m.box([1.71, 0.762, k * 0.55], F, S, 0.005, 0.045, 0.105, [1, 0.97, 0.9], 0, 0, 3);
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
  m.box([1.95, 0.168, 0], F, S, 0.11, 0.012, 0.74, carbon, 0, 0.7); m.box([-0.07, 0.165, 0.84], F, S, 0.80, 0.045, 0.035, carbon, 0, 0.7); m.box([-0.07, 0.165, -0.84], F, S, 0.80, 0.045, 0.035, carbon, 0, 0.7);
  m.box([-2.03, 0.27, 0], F, S, 0.05, 0.085, 0.60, carbon, 0, 0.5); for (let q = -2; q <= 2; q++) m.box([-2.09, 0.25, q * 0.2], F, S, 0.05, 0.07, 0.008, carbon, 0, 0.5);
  for (const k of [1, -1]) {
    m.box([-2.09, 0.30, k * 0.52], F, S, 0.06, 0.042, 0.042, chrome, 0, 1.4); m.box([-2.155, 0.30, k * 0.52], F, S, 0.002, 0.03, 0.03, [0.004, 0.004, 0.005]);
    m.box([1.12, 0.778, k * 0.30], F, S, 0.16, 0.012, 0.085, black, 0, 0.3); for (let q = 0; q < 3; q++) m.box([1.03 + q * 0.085, 0.792, k * 0.30], F, S, 0.012, 0.012, 0.085, carbon, 0, 0.8);
    m.box([-0.28, 0.735, k * 0.815], F, S, 0.07, 0.013, 0.012, chrome, 0, 1.2); m.box([2.045, 0.445, k * 0.55], F, S, 0.012, 0.028, 0.13, [0.7, 0.85, 1], 0, 0, 0.8);
  }
  m.box([2.05, 0.47, 0], F, S, 0.01, 0.018, 0.07, chrome, 0, 1.4);
  const body = new THREE.Mesh(m.geometry(), material);

  // Lanterna: régua vermelha dividida em blocos, geometria à parte para acender no freio.
  const t = new Mesher();
  for (let q = -6; q <= 6; q++) if (Math.abs(q) > 1.5) t.box([-2.04, 0.665, q * 0.112], F, S, 0.012, 0.05, 0.049, [1, 0.03, 0.16], 0, 0, 1);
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
  return { group, chassis, wheels, tailMaterial, uniforms, spinF: 0, spinR: 0 };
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
