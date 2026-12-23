// Luz desenhada no ar: setas que correm pelo lado de fora das curvas e o túnel da chegada.
import * as THREE from '../../vendor/three/three.module.js';
import { night, nightMaterial, Mesher } from './night.js';

export const neonTime = { value: 0 };
export const TUNNEL = { half: 5.35, spring: 2.6, top: 5.9 };

const vertex = 'attribute vec3 tint; attribute float power; varying vec2 q; varying vec3 vT; varying float vP; varying float vD; void main() { q = uv; vT = tint; vP = power; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = length(p.xyz); gl_Position = projectionMatrix * p; }';
const glowing = (body, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: neonTime, uFogDensity: night.uFogDensity, ...extra }, vertexShader: vertex,
  fragmentShader: `uniform float uTime; uniform float uFogDensity; varying vec2 q; varying vec3 vT; varying float vP; varying float vD; ${extra.uMap ? 'uniform sampler2D uMap;' : ''}
    void main() { vec3 c = vec3(0.0); ${body} gl_FragColor = vec4(c * vP * exp(-pow(vD * uFogDensity, 1.35)), 1.0); }`,
});

function strips() {
  const p = [], uv = [], tint = [], power = [], ix = [];
  return {
    quad(P, U, c, w) { const k = p.length / 3; P.forEach((v, i) => { p.push(...v); uv.push(...U[i]); tint.push(...c); power.push(w[i] ?? w[0]); }); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); },
    mesh(material, order = 4) {
      const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', p, 3], ['uv', uv, 2], ['tint', tint, 3], ['power', power, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
      g.setIndex(ix); const m = new THREE.Mesh(g, material); m.renderOrder = order; m.frustumCulled = false; return m;
    },
  };
}

// Setas neon: uma faixa transparente acima do guard-rail, com divisas que correm para onde a pista vai.
export function buildArrows(track, at) {
  const s = strips(), need = new Float32Array(track.n);
  for (let i = 0; i < track.finishS - 30; i++) need[i] = Math.abs(track.kappa[i]) > 0.017 ? 1 : 0;
  // A faixa começa um pouco antes da curva e se apaga nas pontas.
  const soft = new Float32Array(track.n), side = new Float32Array(track.n);
  for (let i = 0; i < track.n; i++) if (need[i]) for (let k = -16; k <= 8; k++) { const j = i + k; if (j < 0 || j >= track.n) continue; const v = 1 - Math.abs(k) / (k < 0 ? 17 : 9); if (v > soft[j]) { soft[j] = v; side[j] = -Math.sign(track.kappa[i]); } }
  for (let i = 0; i + 1 < track.n; i++) {
    const o = side[i]; if (!o || side[i + 1] !== o) continue;
    const tight = Math.min(1, Math.abs(track.kappa[i]) / 0.06), c = [0.55 + 0.45 * tight, 0.30 - 0.16 * tight, 1 - 0.35 * tight], d = o * (track.wall - 0.03);
    s.quad([at(i, d, 0.98), at(i + 1, d, 0.98), at(i + 1, d, 1.92), at(i, d, 1.92)], [[i, 0], [i + 1, 0], [i + 1, 1], [i, 1]], c, [soft[i], soft[i + 1], soft[i + 1], soft[i]]);
  }
  return s.mesh(glowing(`
    float x = (q.x - uTime * 5.0) / 2.6 + abs(q.y - 0.5) * 0.62;
    float w = abs(fract(x) - 0.5), body = smoothstep(0.17, 0.13, w), edge = smoothstep(0.05, 0.0, abs(w - 0.15));
    float inside = smoothstep(0.0, 0.05, q.y) * smoothstep(1.0, 0.95, q.y), halo = exp(-pow((w) / 0.30, 2.0)) * 0.16;
    float pulse = 0.72 + 0.28 * sin(q.x * 0.35 - uTime * 7.0);
    c = vT * (body * 0.42 + edge * 1.0 + halo) * inside * pulse + vec3(edge * 0.25 * inside);
    c += vT * (smoothstep(0.035, 0.0, q.y) + smoothstep(0.965, 1.0, q.y)) * 0.5;`));
}

const arch = (() => { const { half, spring, top } = TUNNEL, p = [[half, -0.3], [half, spring]]; for (let k = 1; k < 12; k++) { const t = k / 12 * Math.PI; p.push([Math.cos(t) * half, spring + Math.sin(t) * (top - spring)]); } p.push([-half, spring], [-half, -0.3]); return p; })();

function sign() {
  // Fora do navegador (testes) não há canvas: a placa fica sem textura.
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 224; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c);
  const draw = () => {
    g.clearRect(0, 0, 1024, 224); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 224); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '150px "Dela Gothic One", sans-serif'; g.lineJoin = 'round';
    g.shadowColor = '#ff2f78'; g.shadowBlur = 44; g.strokeStyle = '#ff2f78'; g.lineWidth = 9; g.strokeText('FINISH', 512, 118); g.shadowBlur = 18; g.strokeStyle = '#ffd3e6'; g.lineWidth = 3.5; g.strokeText('FINISH', 512, 118); g.shadowBlur = 0; t.needsUpdate = true;
  };
  draw(); document.fonts?.load('150px "Dela Gothic One"', 'FINISH').then(draw).catch(() => {});
  return t;
}

export function buildTunnel(track, at, ground) {
  const s0 = track.finishS, end = track.n - 2, lamp = (x, y, z) => { void x; void y; void z; return [0.20, 0.17, 0.36]; };
  const shell = new Mesher(lamp), glow = new Mesher(); glow.lightAt = () => [3.2, 3.2, 3.2];
  // Casca de concreto.
  for (let i = s0; i < end; i += 6) { const j = Math.min(end, i + 6); for (let k = 0; k + 1 < arch.length; k++) { const [a, b] = [arch[k], arch[k + 1]], t = 0.8 + 0.25 * ((i / 6) % 2); shell.quad(at(i, a[0], a[1]), at(j, a[0], a[1]), at(j, b[0], b[1]), at(i, b[0], b[1]), [0.20 * t, 0.20 * t, 0.25 * t]); } }
  // Fachada: do arco até um retângulo largo, para esconder a costura com o morro.
  const out = ([x, y]) => { const a = Math.atan2(Math.max(0, y), x), c = Math.cos(a), s = Math.sin(a), k = Math.min(c ? 12.5 / Math.abs(c) : 1e9, s > 1e-6 ? 8.9 / s : 1e9); return [c * k, y < 0 ? -3 : s * k]; };
  const front = s0 - 0.4;
  const flat = (d, h, ahead = 0) => { const p = at(s0, d, h); return [p[0] + track.tx[s0] * (front - s0 + ahead), p[1], p[2] + track.tz[s0] * (front - s0 + ahead)]; };
  // O letreiro e o arco iluminam o concreto em volta: rosa perto da boca, escuro nas pontas.
  const mouth = at(s0, 0, 5.6), face = new Mesher((x, y, z) => { const r = Math.hypot(x - mouth[0], y - mouth[1], z - mouth[2]), k = 1.5 / (1 + (r / 4.6) ** 3); return [0.10 + k, 0.08 + k * 0.17, 0.17 + k * 0.6]; });
  for (let k = 0; k + 1 < arch.length; k++) { const a = arch[k], b = arch[k + 1]; face.quad(flat(...a), flat(...b), flat(...out(b)), flat(...out(a)), [0.115, 0.112, 0.145]); face.quad(flat(...a), flat(...b), flat(b[0], b[1], 1.2), flat(a[0], a[1], 1.2), [0.2, 0.2, 0.25]); }
  // Relevo da fachada: cornija, pilares e juntas do concreto.
  const f = [track.tx[s0], track.tz[s0]], sd = [-track.tz[s0], track.tx[s0]], slab = [0.16, 0.155, 0.19], dark = [0.03, 0.03, 0.04];
  face.box(flat(0, 9.05, -0.25), f, sd, 0.55, 0.26, 12.9, slab); for (const k of [-1, 1]) { face.box(flat(k * 12.2, 4.2, -0.2), f, sd, 0.45, 4.7, 0.5, slab); face.box(flat(k * 7.1, 3.0, -0.12), f, sd, 0.3, 5.7, 0.3, slab); for (const h of [1.6, 3.4, 5.2, 7.0]) face.box(flat(k * 9.7, h, 0), f, sd, 0.03, 0.03, 2.3, dark); }
  // Morro por cima do túnel: fecha o vão que o terreno deixa no corredor da pista.
  const hill = new Mesher(() => [0, 0, 0]), half = 15, D = 1.5, cols = half * 2 / D + 1, len = Math.floor((end - s0) / 2);
  const top = (i, d) => { const p = at(Math.min(end, i), d), g = ground ? ground(p[0], p[2]) : null, base = track.y[Math.min(end, i)] + 8.2, y = g && g.inside ? Math.max(base, g.y + (Math.abs(d) < 9 ? 0.14 : 0.03)) : base; return base + (y - base) * Math.min(1, Math.max(0, (i - s0) / 6)); };
  const H = []; for (let r = 0; r <= len; r++) for (let c = 0; c < cols; c++) H.push(top(s0 + r * 2, -half + c * D));
  for (let r = 0; r <= len; r++) for (let c = 0; c < cols; c++) {
    const i = Math.min(end, s0 + r * 2), d = -half + c * D, h = (a, b) => H[Math.min(len, Math.max(0, a)) * cols + Math.min(cols - 1, Math.max(0, b))], ds = (h(r - 1, c) - h(r + 1, c)) / 4, dd = (h(r, c - 1) - h(r, c + 1)) / (2 * D), l = Math.hypot(ds, 1, dd), p = at(i, d), tx = track.tx[i], tz = track.tz[i];
    // Relvado irregular: a cor varia devagar, sem listras.
    const t = 0.72 + 0.34 * (Math.sin(p[0] * 0.31) * Math.sin(p[2] * 0.27 + 1.7) * 0.5 + 0.5) + 0.18 * Math.abs(Math.sin(p[0] * 12.9 + p[2] * 78.2));
    hill.vertex([p[0], h(r, c), p[2]], [(tx * ds - tz * dd) / l, 1 / l, (tz * ds + tx * dd) / l], [0.030 * t, 0.046 * t, 0.042 * t]);
    if (r && c) { const a = (r - 1) * cols + c - 1, b = a + cols; hill.i.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  // Telhadinho de telha japonesa sobre a fachada: duas águas, cumeeira e pontas viradas para cima.
  const tile = [0.050, 0.055, 0.085], ridge = [0.12, 0.12, 0.17], W = 14.2, N = 28, lift = (u) => Math.pow(Math.abs(u), 5) * 0.75;
  const eave = (u, a, h) => flat(u * W, h + lift(u), a);
  for (let q = 0; q < N; q++) { const u = q / N * 2 - 1, v = (q + 1) / N * 2 - 1, um = u + (v - u) * 0.72;
    // Cada telha é uma calha: faixa larga e um rolo mais claro.
    for (const [a, b, col, up] of [[u, um, tile, 0], [um, v, ridge, 0.07]]) { face.quad(eave(a, -2.1, 9.25 + up), eave(b, -2.1, 9.25 + up), eave(b, 0.2, 10.55 + up), eave(a, 0.2, 10.55 + up), col); face.quad(eave(a, 2.5, 9.25 + up), eave(b, 2.5, 9.25 + up), eave(b, 0.2, 10.55 + up), eave(a, 0.2, 10.55 + up), col); face.quad(eave(a, -2.1, 9.25 + up), eave(b, -2.1, 9.25 + up), eave(b, -2.1, 9.07), eave(a, -2.1, 9.07), ridge); }
    face.quad(eave(u, -2.1, 9.07), eave(v, -2.1, 9.07), eave(v, 0, 9.2), eave(u, 0, 9.2), [0.10, 0.06, 0.07]);
    if (q % 2 === 0) face.box(eave(u, -1.05, 9.0), f, sd, 1.0, 0.07, 0.08, [0.20, 0.035, 0.06]);
    const r0 = eave(u, 0.2, 10.72), r1 = eave(v, 0.2, 10.72); face.box([(r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2, (r0[2] + r1[2]) / 2], f, sd, 0.20, 0.17, W / N + 0.03, ridge); }
  for (const k of [-1, 1]) { face.quad(eave(k, -2.1, 9.07), eave(k, 2.5, 9.07), eave(k, 0.2, 10.6), eave(k, 0.2, 10.6), [0.16, 0.15, 0.18]); face.box(eave(k, 0.2, 10.95), f, sd, 0.22, 0.34, 0.16, ridge); }
  // Lanternas de papel penduradas no beiral.
  for (const d of [-9.6, 9.6]) { glow.box(flat(d, 8.15, -1.7), f, sd, 0.24, 0.42, 0.24, [0.50, 0.10, 0.20]); face.box(flat(d, 8.62, -1.7), f, sd, 0.14, 0.05, 0.14, dark); face.box(flat(d, 7.68, -1.7), f, sd, 0.14, 0.05, 0.14, dark); }
  // Anéis de neon por dentro e contorno da boca.
  const tones = [[0.62, 0.28, 1], [1, 0.12, 0.45], [0.30, 0.95, 0.88]], inset = ([x, y], k) => [x * k, y < TUNNEL.spring ? y : TUNNEL.spring + (y - TUNNEL.spring) * k];
  for (let i = s0 + 8, r = 0; i < end - 2; i += 14, r++) for (let k = 1; k + 2 < arch.length; k++) { const a = inset(arch[k], 0.985), b = inset(arch[k + 1], 0.985); const e = (p, u) => { const q = at(i, p[0], p[1]); return [q[0] + track.tx[i] * u, q[1], q[2] + track.tz[i] * u]; }; glow.quad(e(a, 0), e(a, 0.22), e(b, 0.22), e(b, 0), tones[r % 3]); }
  for (let k = 0; k + 1 < arch.length; k++) { const a = arch[k], b = arch[k + 1], big = ([x, y]) => [x * 1.045, y < TUNNEL.spring ? y : TUNNEL.spring + (y - TUNNEL.spring) * 1.07]; glow.quad(flat(a[0], a[1], -0.05), flat(b[0], b[1], -0.05), flat(...big(b), -0.05), flat(...big(a), -0.05), tones[1]); }
  for (const d of [-1, 1]) for (let i = s0; i < end; i += 8) { const j = Math.min(end, i + 8), x = d * (TUNNEL.half - 0.03); glow.quad(at(i, x, 1.15), at(j, x, 1.15), at(j, x, 1.24), at(i, x, 1.24), tones[2]); }
  // Letreiro e cortina quadriculada de luz, que o carro atravessa.
  const board = strips(), veil = strips(), tex = sign(), one = [[0, 0], [1, 0], [1, 1], [0, 1]];
  board.quad([flat(-5.9, 6.15, -0.5), flat(5.9, 6.15, -0.5), flat(5.9, 8.73, -0.5), flat(-5.9, 8.73, -0.5)], one, [1, 1, 1], [1.25]);
  const v = 0.35; veil.quad([flat(-5, 0.05, v), flat(5, 0.05, v), flat(5, 4.6, v), flat(-5, 4.6, v)], one, [1, 0.22, 0.5], [1]);
  return [
    new THREE.Mesh(shell.geometry(), nightMaterial()), new THREE.Mesh(hill.geometry(), nightMaterial()), new THREE.Mesh(face.geometry(), nightMaterial()), new THREE.Mesh(glow.geometry(), nightMaterial('EMIT')),
    board.mesh(tex ? glowing('float f = 0.9 + 0.1 * sin(uTime * 41.0) * step(0.93, sin(uTime * 1.7)); c = texture2D(uMap, q).rgb * f;', { uMap: { value: tex } }) : glowing('c = vec3(0.0);'), 7),
    veil.mesh(glowing(`
      vec2 g = floor(vec2(q.x * 14.0, q.y * 6.5 - uTime * 0.6)); float on = mod(g.x + g.y, 2.0);
      float arch = smoothstep(1.02, 0.96, length(vec2((q.x - 0.5) * 2.0, max(0.0, q.y - 0.55) * 2.1)));
      c = mix(vT, vec3(0.6, 0.35, 1.0), q.y) * (0.05 + on * 0.17) * arch * (0.75 + 0.25 * sin(uTime * 3.0 + q.y * 9.0)) * smoothstep(3.0, 11.0, vD);`), 6),
  ];
}
