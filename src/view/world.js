// Constrói a serra em volta da pista da simulação: asfalto, guard-rails, muros, postes,
// terreno, cedros, cidade no vale e céu. Nada aqui interfere na física.
import * as THREE from '../../vendor/three/three.module.js';
import { nightMaterial, Mesher, FOG, inPieces } from './night.js';
import { buildArrows, buildTunnel, TUNNEL } from './neon.js';

const LAMP = [0.50, 0.86, 1.0]; // lâmpada de mercúrio, branca puxando para o azul

function rng(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}
const fract = (x) => x - Math.floor(x);
const hash2 = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g;
}
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildWorld(parent, track) {
  const scene = new THREE.Group(); parent.add(scene);
  const rand = rng(20261223);
  const at = (i, d, h = 0) => [track.x[i] - track.tz[i] * d, track.y[i] + h, track.z[i] + track.tx[i] * d];

  // Busca rápida do ponto de pista mais próximo, por células.
  const CELL = 24, cells = new Map();
  for (let i = 0; i < track.n; i += 2) {
    const k = Math.floor(track.x[i] / CELL) + ',' + Math.floor(track.z[i] / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
  }
  // Forma geral do morro: a altura da estrada espalhada para os lados, numa grade grossa.
  let ax = 1e9, bx = -1e9, az = 1e9, bz = -1e9;
  for (let i = 0; i < track.n; i++) { ax = Math.min(ax, track.x[i]); bx = Math.max(bx, track.x[i]); az = Math.min(az, track.z[i]); bz = Math.max(bz, track.z[i]); }
  const pad = 170, C = 40; ax -= pad; az -= pad; bx += pad; bz += pad;
  const cw = Math.ceil((bx - ax) / C) + 2, ch = Math.ceil((bz - az) / C) + 2, coarse = new Float32Array(cw * ch);
  for (let a = 0; a < cw; a++) for (let b = 0; b < ch; b++) {
    let w = 0, h = 0, near = 1e9;
    for (let i = 0; i < track.n; i += 12) { const d2 = (ax + a * C - track.x[i]) ** 2 + (az + b * C - track.z[i]) ** 2, q = 1 / (d2 * d2 + 4e4); w += q; h += q * track.y[i]; if (d2 < near) near = d2; }
    const away = Math.min(190, Math.sqrt(near)), lift = noise2((ax + a * C) * 0.0045 + 7, (az + b * C) * 0.0045 + 3);
    coarse[a * ch + b] = h / w + away * (lift - 0.56) * 1.5;
  }
  const hill = (x, z) => {
    const u = Math.min(cw - 1.001, Math.max(0, (x - ax) / C)), v = Math.min(ch - 1.001, Math.max(0, (z - az) / C)), a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b, q = a * ch + b;
    return coarse[q] * (1 - f) * (1 - g) + coarse[q + ch] * f * (1 - g) + coarse[q + 1] * (1 - f) * g + coarse[q + ch + 1] * f * g;
  };
  const CLEAR = track.wall + 3.6, HILL = track.finishS + 4; // daqui em diante a pista corre dentro da montanha
  function ground(x, z) {
    const natural = hill(x, z) + (noise2(x * 0.012, z * 0.012) - 0.5) * 22 + (noise2(x * 0.05, z * 0.05) - 0.5) * 7;
    let near = 1e9, w = 0, h = 0, cap = 1e9, ni = 0;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const list = cells.get((ci + a) + ',' + (cj + b));
      if (!list) continue;
      for (const i of list) {
        const dx = x - track.x[i], dz = z - track.z[i], d2 = dx * dx + dz * dz;
        if (d2 < near) { near = d2; ni = i; }
        // Teto: o chão nunca passa de cada trecho de pista por perto. A média sozinha falhava nos
        // grampos, onde a perna de cima puxava o terreno para dentro da de baixo.
        if (d2 < 900) { const r = Math.sqrt(d2), c = track.y[i] - 0.5 + (r > CLEAR ? (r - CLEAR) * 2.2 : 0); if (c < cap) cap = c; }
        const q = 1 / (d2 * d2 + 1); w += q; h += q * track.y[i];
      }
    }
    if (w === 0) return { y: natural, near: 1e3, inside: false };
    near = Math.sqrt(near);
    if (ni > HILL) { const deep = Math.min(1, (ni - HILL) / 16), roof = track.y[ni] + Math.max(8.4, 9.6 + Math.min(14, (ni - HILL) * 0.16) + (noise2(x * 0.045, z * 0.045) - 0.42) * 9 * deep + (noise2(x * 0.16, z * 0.16) - 0.5) * 2.2); return { y: roof + (Math.max(natural, roof - 6) - roof) * step(13, 60, near), near, inside: true, s: ni }; }
    const flat = h / w - 0.5 - step(5.5, 9, near) * 0.3;
    return { y: Math.min(cap, flat + (natural - flat) * step(7.5, 44, near)), near, inside: false, s: ni };
  }

  // Postes: um a cada 46 m, sempre do lado de fora da curva; alguns apagados, como na vida real.
  // Altura do muro de contenção num ponto; 0 onde há só guard-rail.
  const wallAt = (i, side) => { const p = at(i, side * (track.wall + 5)), high = ground(p[0], p[2]).y - track.y[i]; return high > 0.5 && Math.abs(track.kappa[i]) < 0.045 && i < track.finishS - 14 ? Math.min(4.2, 1.6 + high * 0.55) : 0; };
  const lamps = [];
  for (let i = 22; i < track.finishS - 12; i += 46) {
    if (hash2(i, 3) < 0.16) continue;
    const side = track.kappa[i] > 0.004 ? -1 : track.kappa[i] < -0.004 ? 1 : (i / 46) % 2 < 1 ? 1 : -1;
    const head = at(i, side * (track.wall - 1.5), 6.1);
    lamps.push({ i, side, x: head[0], y: head[1], z: head[2], power: 0.8 + hash2(i, 9) * 0.4, back: wallAt(i - i % 2, side) ? 1.0 : 0.35 });
  }
  // Máquinas de bebida: o ponto de luz mais comum de uma serra japonesa à noite.
  const machines = [];
  for (let i = track.startS + 26; i < track.finishS - 60; i += 1) {
    if (Math.abs(track.kappa[i]) > 0.002 || (machines.length && i - machines.at(-1).i < 420)) continue;
    const side = hash2(i, 5) < 0.5 ? -1 : 1; if (wallAt(i - i % 2, side) || wallAt(i - i % 2 + 2, side)) continue; const o = at(i, side * (track.wall + 1.15), 0); machines.push({ i, side, o });
    const front = at(i, side * (track.wall - 0.4), 2.1); lamps.push({ i, side, x: front[0], y: front[1], z: front[2], power: 0.24, hidden: true });
  }
  const gate = at(track.finishS - 2, 0);
  const lightAt = (x, y, z) => {
    let e = 0;
    for (const l of lamps) {
      const dx = x - l.x, dy = l.y - y, dz = z - l.z, h2 = dx * dx + dz * dz;
      if (h2 > 1600 || dy < 0) continue;
      const r2 = h2 + dy * dy;
      e += l.power * 34 * dy / Math.sqrt(r2) / (r2 + 6) * (1 - h2 / 1600);
    }
    // O neon da chegada tinge de rosa a pista e os carros.
    const g = gate && (x - gate[0]) ** 2 + (z - gate[2]) ** 2, p = g !== null && g < 2500 ? 15 / (g + 34) * (1 - g / 2500) : 0;
    return [e * LAMP[0] + p, e * LAMP[1] + p * 0.16, e * LAMP[2] + p * 0.55];
  };

  // Asfalto.
  // Marcas de redução: tracinhos nas bordas da faixa antes das curvas fechadas, como nas serras de lá.
  const slow = new Float32Array(track.n); for (let i = 0; i < track.finishS; i++) if (Math.abs(track.kappa[i]) > 0.028) for (let k = -55; k <= 0; k++) if (i + k > 0) slow[i + k] = 1;
  const road = new Mesher(lightAt);
  const across = [-1, -0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8, 1].map((k) => k * (track.wall + 0.25));
  for (let i = 0, row = 0; i < track.n; i += 2, row++) {
    for (const d of across) road.vertex(at(i, d), [-track.tx[i] * track.grade[i], 1, -track.tz[i] * track.grade[i]], [0.105, 0.108, 0.125], slow[i], d, i);
    if (row) for (let k = 0; k < across.length - 1; k++) {
      const a = (row - 1) * across.length + k, b = a + across.length;
      road.i.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  scene.add(inPieces(road.geometry(), nightMaterial('ROAD')));

  // Guard-rail no lado do vale, muro de contenção no lado do morro.
  const steel = [0.42, 0.45, 0.50], concrete = [0.24, 0.24, 0.27];
  const built = new Mesher(lightAt);
  for (const side of [-1, 1]) {
    for (let i = 0; i + 2 <= track.finishS + 1; i += 2) {
      const j = i + 2, w = side * (track.wall + 0.02);
      const wall = wallAt(i, side);
      if (wall) {
        const h = wall;
        const tone = 0.85 + 0.3 * hash2(Math.floor(i / 6), side);
        built.quad(at(i, w, -0.1), at(j, w, -0.1), at(j, w + side * 0.5, h), at(i, w + side * 0.5, h), concrete.map((c) => c * tone));
        built.quad(at(i, w + side * 0.5, h), at(j, w + side * 0.5, h), at(j, w + side * 7, h + 0.5), at(i, w + side * 7, h + 0.5), [0.035, 0.05, 0.045]);
        if (i % 6 === 0) built.quad(at(i, w - side * 0.01, -0.1), at(i, w - side * 0.01, -0.1).map((q, k) => q + (k === 0 ? track.tx[i] : k === 2 ? track.tz[i] : 0) * 0.08), at(i, w + side * 0.49, h).map((q, k) => q + (k === 0 ? track.tx[i] : k === 2 ? track.tz[i] : 0) * 0.08), at(i, w + side * 0.49, h), [0.07, 0.07, 0.08]);
      } else {
        for (const [h0, o0, h1, o1] of [[0.44, 0.0, 0.52, -0.07], [0.52, -0.07, 0.60, 0.0], [0.60, 0.0, 0.68, -0.07], [0.68, -0.07, 0.77, 0.0]])
          built.quad(at(i, w + side * o0, h0), at(j, w + side * o0, h0), at(j, w + side * o1, h1), at(i, w + side * o1, h1), steel, 0.05);
        if (i % 4 === 0) built.box(at(i, w + side * 0.12, 0.3), [track.tx[i], track.tz[i]], [-track.tz[i], track.tx[i]], 0.05, 0.5, 0.06, [0.3, 0.31, 0.34]);
        built.quad(at(i, w, 0), at(j, w, 0), at(j, w + side * 3, -5), at(i, w + side * 3, -5), [0.05, 0.06, 0.06]);
      }
      // Refletores: no guard-rail ficam em cima do poste, do lado de fora; no muro, colados no concreto
      // e acompanhando a inclinação dele. Brancos à esquerda, vermelhos à direita.
      if (i % 4 === 0) {
        const f = [track.tx[i], track.tz[i]], n = [-track.tz[i], track.tx[i]], shine = side < 0 ? 1.3 : 0.9;
        if (wall) {
          const h = wall, lean = (y) => w + side * 0.5 * (y + 0.1) / (h + 0.1) - side * 0.012, P = (u, y) => { const q = at(i, lean(y), y); return [q[0] + f[0] * u, q[1], q[2] + f[1] * u]; };
          built.quad(P(0.10, 0.86), P(0.24, 0.86), P(0.24, 1.0), P(0.10, 1.0), [0.3, 0.3, 0.3], shine);
        } else built.box(at(i, w + side * 0.12, 0.86), f, n, 0.035, 0.06, 0.045, [0.3, 0.3, 0.3], shine);
      }
    }
  }
  // Portal torii na largada.
  { const i = track.startS + 20, f = [track.tx[i], track.tz[i]], s = [-track.tz[i], track.tx[i]], red = [0.42, 0.035, 0.085], W = track.wall + 0.75;
    for (const k of [-1, 1]) { built.box(at(i, k * W, 3.1), f, s, 0.24, 3.4, 0.24, red); built.box(at(i, k * W, 0.25), f, s, 0.34, 0.45, 0.34, [0.03, 0.03, 0.04]); }
    built.box(at(i, 0, 5.25), f, s, 0.13, 0.2, W + 0.75, red); built.box(at(i, 0, 5.85), f, s, 0.08, 0.42, 0.22, [0.3, 0.3, 0.36], 0.6);
    for (let q = -6; q < 6; q++) { const h = (u) => 6.55 + Math.pow(Math.abs(u) / 6, 2.4) * 0.55, a = q / 6 * (W + 1.5), b = (q + 1) / 6 * (W + 1.5), p = (d, u, x) => { const v = at(i, d, h(u) + x); return v; }, off = (v, k) => [v[0] + f[0] * k, v[1], v[2] + f[1] * k]; for (const k of [-0.26, 0.26]) built.quad(off(p(a, q, -0.22), k), off(p(b, q + 1, -0.22), k), off(p(b, q + 1, 0.22), k), off(p(a, q, 0.22), k), red); built.quad(off(p(a, q, 0.22), -0.32), off(p(b, q + 1, 0.22), -0.32), off(p(b, q + 1, 0.22), 0.32), off(p(a, q, 0.22), 0.32), [0.03, 0.03, 0.05]); built.quad(off(p(a, q, -0.22), -0.26), off(p(b, q + 1, -0.22), -0.26), off(p(b, q + 1, -0.22), 0.26), off(p(a, q, -0.22), 0.26), red); }
  }
  for (const q of machines) built.box([q.o[0], q.o[1] + 0.85, q.o[2]], [track.tx[q.i], track.tz[q.i]], [-track.tz[q.i], track.tx[q.i]], 0.55, 1.05, 0.38, [0.30, 0.30, 0.38]);
  // Postes.
  for (const l of lamps) {
    if (l.hidden) continue;
    const i = l.i, f = [track.tx[i], track.tz[i]], s = [-track.tz[i], track.tx[i]], w = l.side * (track.wall + l.back);
    built.box(at(i, w, 3.0), f, s, 0.07, 3.3, 0.07, [0.16, 0.17, 0.2]);
    built.box(at(i, (w + l.side * (track.wall - 1.5)) / 2, 6.25), f, s, 0.04, 0.04, 0.95, [0.16, 0.17, 0.2]);
  }
  scene.add(inPieces(built.geometry(), nightMaterial()));
  const heads = new Mesher();
  for (const q of machines) {
    // Vitrine: três prateleiras de latas coloridas, viradas para a pista.
    const f = [track.tx[q.i], track.tz[q.i]], s = [-track.tz[q.i] * -q.side, track.tx[q.i] * -q.side], P = (u, v, k = 0.395) => [q.o[0] + f[0] * u + s[0] * k, q.o[1] + v, q.o[2] + f[1] * u + s[1] * k];
    heads.quad(P(-0.48, 0.78), P(0.48, 0.78), P(0.48, 1.78), P(-0.48, 1.78), [0.10, 0.17, 0.20]);
    const cans = [[0.5, 0.9, 1], [0.6, 0.35, 1], [1, 0.2, 0.45], [0.8, 0.85, 1], [0.3, 0.8, 0.7]];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) { const u = -0.41 + c * 0.125, v = 0.84 + r * 0.31; heads.quad(P(u, v, 0.405), P(u + 0.075, v, 0.405), P(u + 0.075, v + 0.19, 0.405), P(u, v + 0.19, 0.405), cans[Math.floor(hash2(c + r * 7, q.i) * 5)].map((x) => x * 0.55)); }
  }
  for (const l of lamps) if (!l.hidden) heads.box([l.x, l.y, l.z], [track.tx[l.i], track.tz[l.i]], [-track.tz[l.i], track.tx[l.i]], 0.13, 0.05, 0.34, LAMP);
  heads.g = heads.g.map(() => 5);
  scene.add(new THREE.Mesh(heads.geometry(), nightMaterial('EMIT')));

  // Terreno.
  const G = 5 + Math.max(0, Math.sqrt((bx - ax) * (bz - az)) - 700) / 400;
  const nx = Math.ceil((bx - ax) / G), nz = Math.ceil((bz - az) / G);
  const land = new Mesher(lightAt), heights = new Float32Array((nx + 1) * (nz + 1)), dists = new Float32Array(heights.length);
  for (let a = 0; a <= nx; a++) for (let b = 0; b <= nz; b++) { const q = ground(ax + a * G, az + b * G); heights[a * (nz + 1) + b] = q.y; dists[a * (nz + 1) + b] = q.near; }
  const H = (a, b) => heights[Math.min(nx, Math.max(0, a)) * (nz + 1) + Math.min(nz, Math.max(0, b))];
  // Perto da pista cada célula vira 3 x 3, para o relevo acompanhar o corte da estrada. Nas bordas
  // com células grossas a altura é interpolada, para não abrir fresta.
  const D = (a, b) => dists[a * (nz + 1) + b], fine = new Uint8Array(nx * nz), isFine = (a, b) => a >= 0 && b >= 0 && a < nx && b < nz && fine[a * nz + b] === 1;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) fine[a * nz + b] = Math.min(D(a, b), D(a + 1, b), D(a, b + 1), D(a + 1, b + 1)) < 24 ? 1 : 0;
  const ids = new Map(), N = 3, info = [], tone = (a, b) => 0.7 + 0.6 * hash2(a, b);
  const slope = (a, b) => { const n = [H(a - 1, b) - H(a + 1, b), 2 * G, H(a, b - 1) - H(a, b + 1)], l = Math.hypot(...n); return n.map((q) => q / l); };
  const put = (u, v) => {
    const key = u * 100003 + v; if (ids.has(key)) return ids.get(key);
    const a = Math.floor(u / N), b = Math.floor(v / N), p = u - a * N, q = v - b * N; let y;
    if (!p && !q) y = H(a, b);
    else if (!q && !(isFine(a, b) && isFine(a, b - 1))) y = H(a, b) + (H(a + 1, b) - H(a, b)) * p / N;
    else if (!p && !(isFine(a, b) && isFine(a - 1, b))) y = H(a, b) + (H(a, b + 1) - H(a, b)) * q / N;
    else y = ground(ax + u * G / N, az + v * G / N).y;
    const here = ground(ax + u * G / N, az + v * G / N), t = tone(a, b), id = land.vertex([ax + u * G / N, y, az + v * G / N], slope(Math.min(nx, Math.round(u / N)), Math.min(nz, Math.round(v / N))), [0.030 * t, 0.046 * t, 0.042 * t]); ids.set(key, id); info[id] = here; return id;
  };
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
    const k = isFine(a, b) ? 1 : N;
    for (let u = a * N; u < (a + 1) * N; u += k) for (let v = b * N; v < (b + 1) * N; v += k) { const p = put(u, v), q = put(u + k, v), r = put(u + k, v + k), t = put(u, v + k); for (const tri of [[p, t, r], [p, r, q]]) { const c = tri.map((x) => info[x]); if (c.some((x) => x.inside) && c.some((x) => x.near < 8)) continue; land.i.push(...tri); } }
  }
  scene.add(inPieces(land.geometry(), nightMaterial()));

  // Cedros: copa em três saias irregulares.
  const tree = new Mesher();
  tree.box([0, 0.8, 0], [1, 0], [0, 1], 0.14, 0.9, 0.14, [0.07, 0.055, 0.06]);
  for (const [y0, y1, r] of [[1.0, 5.2, 1.75], [3.6, 7.6, 1.35], [6.0, 10.4, 0.9]]) for (let k = 0; k < 7; k++) {
    const p = (q) => { const t = q / 7 * 6.2832, R = r * (0.8 + 0.4 * hash2(q % 7, y0)); return [Math.cos(t) * R, y0 - 0.4 * hash2(y0, q % 7), Math.sin(t) * R]; };
    const a = p(k), b = p(k + 1);
    tree.tri(a, b, [0, y1, 0], [0.045, 0.085, 0.075].map((c) => c * (0.7 + 0.6 * hash2(k, y1))));
  }
  const spots = [];
  for (let k = 0; k < 60000 && spots.length < 7000; k++) {
    const x = ax + rand() * (bx - ax), z = az + rand() * (bz - az), q = ground(x, z);
    if ((q.inside ? q.s < track.finishS + 9 && q.near < 19 : q.near < 9.5 || (q.s > track.finishS - 32 && q.near < 19)) || (q.near > 60 && rand() < 0.72) || q.near < 14 && rand() < 0.4) continue;
    if (noise2(x * 0.03, z * 0.03) < 0.3) continue;
    spots.push([x, q.y, z]);
  }
  // Bosque fechado sobre o túnel, para o morro da chegada não ficar pelado.
  for (let k = 0; k < 420; k++) { const i = track.finishS + 9 + Math.floor(Math.pow(rand(), 1.5) * 150), d = (rand() * 2 - 1) * 34, p = at(Math.min(track.n - 1, i), d), q = ground(p[0], p[2]); if (q.inside) spots.push([p[0], q.y, p[2]]); }
  // De longe, seis triângulos bastam: a silhueta é a mesma e a névoa esconde o resto.
  const distant = new Mesher(); for (const [y0, y1, r] of [[0.8, 7.4, 1.6], [4.6, 10.4, 1.05]]) for (let k = 0; k < 3; k++) { const t = k / 3 * 6.2832, v = (k + 1) / 3 * 6.2832; distant.tri([Math.cos(t) * r, y0, Math.sin(t) * r], [Math.cos(v) * r, y0, Math.sin(v) * r], [0, y1, 0], [0.045, 0.085, 0.075].map((c) => c * (0.75 + 0.2 * k))); }
  const fullTree = tree.geometry(), lightTree = distant.geometry(), leaf = nightMaterial(), groves = [], plots = new Map(), PLOT = 64;
  const m = new THREE.Matrix4(), e = new THREE.Euler(), quat = new THREE.Quaternion();
  for (const s of spots) { const k = Math.floor(s[0] / PLOT) + ',' + Math.floor(s[2] / PLOT); if (!plots.has(k)) plots.set(k, []); plots.get(k).push(s); }
  for (const list of plots.values()) {
    const glow = new Float32Array(list.length * 3), pair = [fullTree, lightTree].map((base) => { const g = new THREE.BufferGeometry(); for (const n in base.attributes) g.setAttribute(n, base.attributes[n]); g.setIndex(base.index); return new THREE.InstancedMesh(g, leaf, list.length); });
    list.forEach((s, k) => {
      const h = 0.75 + rand() * 0.75, w = 0.85 + rand() * 0.5;
      m.compose(new THREE.Vector3(s[0], s[1] - 0.4, s[2]), quat.setFromEuler(e.set((rand() - 0.5) * 0.06, rand() * 6.28, (rand() - 0.5) * 0.06)), new THREE.Vector3(w, h, w)); pair.forEach((q) => q.setMatrixAt(k, m));
      const g = lightAt(s[0], s[1] + 3, s[2]); glow.set([g[0] * 0.8, g[1] * 0.8, g[2] * 0.8], k * 3);
    });
    const shared = new THREE.InstancedBufferAttribute(glow, 3); pair.forEach((q) => { q.geometry.setAttribute('iGlow', shared); q.computeBoundingSphere(); scene.add(q); });
    const o = pair[0].boundingSphere; groves.push({ x: o.center.x, z: o.center.z, r: o.radius, full: pair[0], light: pair[1] });
  }

  scene.add(buildArrows(track, at), ...buildTunnel(track, at, ground));
  scene.add(buildSky(), buildCity(rand, track.x[track.n - 1], track.y[track.n - 1], (az + bz) / 2));
  const halos = buildHalos(lamps.filter((l) => !l.hidden));
  scene.add(halos);
  const dispose = () => { parent.remove(scene); scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); o.dispose?.(); }); };
  // Cada quadrado do bosque escolhe entre árvore completa, árvore simples ou nada, pela distância.
  const update = (eye, [near, far]) => { for (const c of groves) { const d = Math.hypot(c.x - eye.x, c.z - eye.z) - c.r; c.full.visible = d < near; c.light.visible = d >= near && d < far; } };
  return { lamps, lightAt, LAMP, ground, dispose, update };
}

// Halo dos postes: pontos aditivos que somem na névoa.
export const pointShader = {
  vertexShader: /* glsl */`
    attribute float size; attribute vec3 tint; varying vec3 vT; varying float vFog;
    uniform float uScale; uniform float uFogK;
    void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); float d = length(p.xyz);
      vFog = exp(-d * uFogK); vT = tint; gl_PointSize = clamp(size * uScale / d, 1.0, 420.0); gl_Position = projectionMatrix * p; }`,
  fragmentShader: /* glsl */`
    varying vec3 vT; varying float vFog;
    void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
      float g = pow(1.0 - r, 2.6) * 0.55 + smoothstep(0.16, 0.0, r) * 0.9;
      gl_FragColor = vec4(vT * g * vFog, 1.0); }`,
};
export const pointUniforms = { uScale: { value: 900 }, uFogK: { value: 0.0042 } };

function buildHalos(lamps) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.x, l.y - 0.1, l.z]), 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(lamps.map((l) => 3.6 * l.power), 1));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(lamps.flatMap(() => [0.42, 0.72, 0.9]), 3));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ ...pointShader, uniforms: pointUniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  p.frustumCulled = false; p.renderOrder = 5;
  return p;
}

// A cidade no vale: pontos de luz sobre uma malha de ruas, mais densa no centro.
function buildCity(rand, x1, y1, zMean) {
  const pos = [], tint = [], size = [];
  const cx = x1 + 1900, cz = zMean + 500, tones = [[0.95, 0.97, 1], [0.6, 0.85, 1], [0.62, 0.45, 1], [0.95, 0.5, 0.85], [0.8, 0.9, 1]];
  for (let k = 0; k < 9000; k++) {
    const a = rand() * 6.283, r = 1650 * Math.pow(rand(), 0.75);
    let x = Math.cos(a) * r * 1.0, z = Math.sin(a) * r * 1.9;
    if (rand() < 0.75) { if (rand() < 0.5) x = Math.round(x / 90) * 90; else z = Math.round(z / 90) * 90; }
    const c = Math.cos(0.4), s = Math.sin(0.4);
    pos.push(cx + x * c - z * s, y1 - 170 + rand() * rand() * 40 * (1 - r / 1700), cz + x * s + z * c);
    const t = tones[Math.floor(rand() * rand() * tones.length)], b = 0.25 + rand() * 0.75;
    tint.push(t[0] * b, t[1] * b, t[2] * b); size.push(6 + rand() * 7);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ ...pointShader, uniforms: { uScale: pointUniforms.uScale, uFogK: { value: 0.00022 } }, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  p.frustumCulled = false; p.renderOrder = 2;
  return p;
}

function buildSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(7000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uFog: { value: FOG } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform vec3 uFog;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(vec2(i, 1.0)), h(vec2(i + 1.0, 1.0)), f); }
      void main() {
        vec3 d = normalize(vD); float a = atan(d.z, d.x);
        vec3 c = mix(vec3(0.028, 0.024, 0.085), vec3(0.004, 0.005, 0.020), smoothstep(0.0, 0.5, d.y));
        float city = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(1.0, 0.0, 0.25))), 0.0);
        c += vec3(0.16, 0.09, 0.30) * pow(city, 3.0) * exp(-abs(d.y + 0.02) * 9.0);
        vec2 g = vec2(a * 190.0, d.y * 260.0), id = floor(g); float s = h(id);
        c += vec3(0.75, 0.8, 1.0) * step(0.982, s) * smoothstep(0.30, 0.0, length(fract(g) - 0.5)) * (s - 0.975) * 36.0 * smoothstep(0.03, 0.25, d.y);
        vec3 M = normalize(vec3(0.35, 0.42, -0.70)); float md = length(d - M);
        c += vec3(0.85, 0.9, 1.0) * smoothstep(0.030, 0.027, md) * (0.85 - 0.25 * h(floor(d.xy * 90.0))) + vec3(0.10, 0.11, 0.24) * exp(-md * 7.0);
        float r1 = -0.01 + 0.085 * n(a * 3.0 + 3.0) + 0.03 * n(a * 11.0) + 0.006 * n(a * 60.0);
        float r2 = -0.05 + 0.075 * n(a * 4.0 + 40.0) + 0.025 * n(a * 17.0);
        c = mix(c, vec3(0.010, 0.010, 0.036), smoothstep(0.002, -0.002, d.y - r1));
        c = mix(c, vec3(0.006, 0.006, 0.022), smoothstep(0.002, -0.002, d.y - r2));
        c = mix(c, uFog * 0.6, smoothstep(-0.05, -0.3, d.y));
        c = pow(c, vec3(1.0 / 2.2)) + (h(gl_FragCoord.xy) - 0.5) / 200.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}
