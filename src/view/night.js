// Um único shader ilumina o mundo inteiro: céu noturno, postes (pré-calculados nos vértices),
// faróis e lanternas dos dois carros e material refletivo, que só acende quando o farol bate.
import * as THREE from '../../vendor/three/three.module.js';

export const FOG = new THREE.Color(0.0085, 0.0095, 0.031);

export const night = {
  uHeadPos: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  uHeadDir: { value: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0)] },
  uHeadOn: { value: [0, 0] },
  uTailPos: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  uTailOn: { value: [0, 0] },
  uFog: { value: FOG },
  uFogDensity: { value: 0.0052 },
};

const vertex = /* glsl */`
attribute vec3 color;
attribute vec3 glow;
attribute float retro;
#ifdef USE_INSTANCING
attribute vec3 iGlow;
#endif
varying vec3 vPos; varying vec3 vN; varying vec3 vCol; varying vec3 vGlow; varying float vRetro; varying vec2 vUv;
#ifdef CAR
varying vec3 vObj; varying vec3 vObjN;
#endif
void main() {
  #ifdef CAR
  vObj = position; vObjN = normal;
  #endif
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  vGlow = glow;
  #ifdef USE_INSTANCING
  p = instanceMatrix * p; n = mat3(instanceMatrix) * n; vGlow = iGlow;
  #endif
  p = modelMatrix * p;
  vPos = p.xyz; vN = mat3(modelMatrix) * n; vCol = color; vRetro = retro; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const fragment = /* glsl */`
precision highp float;
uniform vec3 uHeadPos[2]; uniform vec3 uHeadDir[2]; uniform float uHeadOn[2];
uniform vec3 uTailPos[2]; uniform float uTailOn[2];
uniform vec3 uFog; uniform float uFogDensity;
#ifdef CAR
uniform vec3 uCarGlow; uniform vec3 uLampPos; uniform vec3 uLampCol; uniform float uSelf; uniform float uFade; uniform vec3 uLivery; uniform float uStyle; varying vec3 vObj; varying vec3 vObjN;
#endif
varying vec3 vPos; varying vec3 vN; varying vec3 vCol; varying vec3 vGlow; varying float vRetro; varying vec2 vUv;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  #ifdef CAR
  // Buraco das rodas na lataria.
  if (abs(vObj.z) > 0.62 && abs(vUv.x - 0.95) > 0.002 && min(distance(vObj.xy, vec2(1.14, 0.29)), distance(vObj.xy, vec2(-1.28, 0.29))) < 0.355 && vUv.x > 0.05) discard;
  if (uFade < 0.99 && hash(floor(gl_FragCoord.xy)) > uFade) discard;
  #endif
  vec3 N = normalize(vN);
  vec3 toEye = cameraPosition - vPos;
  float eye = length(toEye);
  vec3 V = toEye / eye;
  if (dot(N, V) < 0.0) N = -N;
  vec3 albedo = vCol;
  float retro = vRetro;
  #ifdef ROAD
  retro = 0.0;
  #endif
  float gloss = 0.0;

  #ifdef ROAD
  float d = vUv.x, s = vUv.y, ad = abs(d);
  float fade = 1.0 / (1.0 + eye * 0.03);
  float grain = noise(vUv * 9.0) * 0.6 + noise(vUv * 31.0) * 0.4;
  float patches = noise(vec2(d * 0.35, s * 0.06));
  albedo *= 0.78 + 0.35 * patches + (grain - 0.5) * 0.85 * fade;
  // Emendas do asfalto e remendos compridos: referências que passam depressa sob o carro.
  float joint = abs(fract(s / 9.0) - 0.5) * 9.0; albedo *= 1.0 - 0.45 * smoothstep(0.07, 0.03, joint) * step(ad, 4.0);
  albedo *= 1.0 - 0.16 * step(0.62, hash(vec2(floor(s / 9.0), step(0.0, d))));
  // Duas trilhas mais escuras e lisas onde os pneus passam.
  float track = exp(-pow((ad - 1.25) / 0.38, 2.0)) + exp(-pow((ad - 3.0) / 0.38, 2.0));
  albedo *= 1.0 - 0.18 * track;
  gloss = 0.35 + 0.4 * track + 0.35 * patches;
  float aa = fwidth(d) * 0.9 + 0.012;
  float edge = 1.0 - smoothstep(0.065, 0.065 + aa, abs(ad - 4.0));
  float mid = (1.0 - smoothstep(0.06, 0.06 + aa, ad)) * step(fract(s / 6.0), 0.55);
  float worn = 0.55 + 0.45 * smoothstep(0.25, 0.6, noise(vUv * vec2(5.0, 2.2)));
  float bars = smoothstep(3.30, 3.33, ad) * smoothstep(3.78, 3.75, ad) * step(fract(s / 1.6), 0.36) * step(0.5, vRetro);
  float line = max(max(edge, mid), bars * 0.85) * worn;
  albedo = mix(albedo, vec3(0.62, 0.64, 0.70), line);
  retro += line * 0.16;
  // Vala rasa entre o asfalto e o guard-rail.
  albedo *= 1.0 - 0.72 * smoothstep(4.3, 4.42, ad) * (1.0 - smoothstep(4.78, 4.86, ad));
  #endif

  #ifdef CAR
  float core = 0.0;
  if (uStyle > 3.5 && vUv.x > 0.75 && vUv.x < 1.01 && vObj.x > 1.44) {
    float back = 2.0 - vObj.x, lo = 0.565 + back * 0.47, hi = 0.735 + back * 0.40, inner = 0.41 + back * 0.55, e = fwidth(vObj.y) + 0.004, az2 = abs(vObj.z);
    float lens = smoothstep(lo - e, lo, vObj.y) * smoothstep(hi + e, hi, vObj.y) * smoothstep(inner - e, inner, az2) * smoothstep(1.46, 1.47, vObj.x);
    albedo = mix(albedo, vec3(0.045, 0.05, 0.065), lens);
    float mx = az2 - 0.60, my = vObj.y - 0.655 - back * 0.44; core = lens * smoothstep(0.062, 0.050, length(vec2(mx, my))) * step(back, 0.16);
    core += lens * smoothstep(0.012, 0.006, abs(vObj.y - lo - 0.022)) * 0.55;
    gloss = lens;
  }
  // Pintura (uv.x = 1): flocos metálicos, faixas e linhas de porta, desenhados no espaço do carro.
  if (abs(vUv.x - 1.0) < 0.01) {
    float ac = fwidth(vObj.x) + 0.004, sideways = step(0.55, abs(vObjN.z)), upward = 1.0 - sideways;
    // Lateral: três cortes diagonais que afinam para a frente.
    float u = vObj.x + (vObj.y - 0.5) * 1.15, cut = 0.0;
    cut = max(cut, smoothstep(-1.62 - ac, -1.62, u) * smoothstep(-0.92 + ac, -0.92, u));
    cut = max(cut, smoothstep(-0.80 - ac, -0.80, u) * smoothstep(-0.56 + ac, -0.56, u));
    cut = max(cut, smoothstep(-0.44 - ac, -0.44, u) * smoothstep(-0.34 + ac, -0.34, u));
    // Capô, teto e tampa: uma faixa larga e outra fina, deslocadas para um lado.
    float az = fwidth(vObj.z) + 0.004, top = smoothstep(0.10 - az, 0.10, vObj.z) * smoothstep(0.34 + az, 0.34, vObj.z) + smoothstep(0.39 - az, 0.39, vObj.z) * smoothstep(0.42 + az, 0.42, vObj.z);
    if (uStyle > 0.5) {
      float ay = fwidth(vObj.y) + 0.004; cut = top = 0.0;
      if (uStyle < 1.5) { // faixa reta na lateral e capô liso
        cut = smoothstep(0.60 - ay, 0.60, vObj.y) * smoothstep(0.68 + ay, 0.68, vObj.y) + smoothstep(0.715 - ay, 0.715, vObj.y) * smoothstep(0.73 + ay, 0.73, vObj.y);
      } else if (uStyle < 2.5) { // duas listras centrais, da frente até a tampa
        top = smoothstep(0.07 - az, 0.07, abs(vObj.z)) * smoothstep(0.25 + az, 0.25, abs(vObj.z));
        cut = smoothstep(0.0, ac, vObj.x + 1.95 - (vObj.y - 0.5) * 0.9) * smoothstep(ac, 0.0, vObj.x + 1.80 - (vObj.y - 0.5) * 0.9) + smoothstep(0.0, ac, vObj.x + 1.72 - (vObj.y - 0.5) * 0.9) * smoothstep(ac, 0.0, vObj.x + 1.66 - (vObj.y - 0.5) * 0.9);
      } else if (uStyle < 3.5) { // cunha que nasce no bico e abre para trás
        float w = 0.05 + (2.05 - vObj.x) * 0.075; top = smoothstep(w + az, w, abs(vObj.z)) * step(0.2, vObj.x + 0.9);
        cut = smoothstep(ay, 0.0, abs(vObj.y - (0.60 + (0.6 - vObj.x) * 0.055)) - 0.018 - max(0.0, 0.6 - vObj.x) * 0.030);
      }
    }
    float mark = clamp(cut * sideways + top * upward, 0.0, 1.0);
    vec3 ink = mix(uLivery, uLivery.brg, smoothstep(-1.7, 1.6, vObj.x) * 0.35) * 0.62;
    albedo = mix(albedo, ink, mark * 0.92);
    // Vãos das portas, do capô e da tampa.
    float gap = sideways * step(0.22, vObj.y) * step(vObj.y, 0.86) * (smoothstep(0.011, 0.004, abs(vObj.x - 0.66 + vObj.y * 0.10)) + smoothstep(0.011, 0.004, abs(vObj.x + 0.50)));
    gap += upward * (smoothstep(0.011, 0.004, abs(vObj.x - 0.93)) + smoothstep(0.011, 0.004, abs(vObj.x + 1.66))) * step(abs(vObj.z), 0.70);
    albedo *= 1.0 - 0.8 * clamp(gap, 0.0, 1.0);
    float near = 1.0 / (1.0 + eye * 0.35);
    albedo *= 1.0 + (hash(floor(vObj.xy * 420.0) + floor(vObj.z * 420.0)) - 0.5) * 0.16 * near;
  }
  #endif

  vec3 light = mix(vec3(0.012, 0.010, 0.030), vec3(0.030, 0.034, 0.092), N.y * 0.5 + 0.5);
  light += vec3(0.055, 0.070, 0.150) * max(dot(N, normalize(vec3(0.35, 0.62, -0.70))), 0.0);
  #ifdef CAR
  light += uCarGlow * (0.45 + 0.55 * max(N.y, 0.0));
  #else
  light += vGlow;
  #endif

  vec3 extra = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    #ifdef CAR
    if (float(i) == uSelf) continue;
    #endif
    if (uHeadOn[i] > 0.0) {
      vec3 v = vPos - uHeadPos[i]; float r = length(v); v /= r;
      vec3 f = uHeadDir[i];
      float ahead = dot(v, f);
      if (ahead > 0.0) {
        vec3 side = normalize(vec3(-f.z, 0.0, f.x));
        float lat = dot(v, side) / max(ahead, 0.05), up = (v.y - f.y) / max(ahead, 0.05);
        float beam = exp(-lat * lat * 5.5) * (0.16 + 0.84 * smoothstep(0.10, -0.015, up));
        beam += 0.10 * exp(-lat * lat * 1.1);
        float fall = 1.0 / (1.0 + r * r / 620.0) * smoothstep(0.4, 2.6, r) * smoothstep(150.0, 60.0, r);
        float e = uHeadOn[i] * beam * fall;
        float facing = max(dot(N, -v), 0.0);
        #ifdef ROAD
        facing = 0.30 + facing * 1.6;
        #else
        facing = 0.12 + facing * 0.95;
        #endif
        #ifdef CAR
        facing *= 0.30; // farol de outro carro não pode estourar a lataria
        #endif
        light += vec3(1.0, 0.97, 0.90) * e * facing * 5.2;
        extra += vec3(0.92, 0.96, 1.0) * retro * e * 3.4;
        #ifdef ROAD
        // Asfalto úmido devolve o farol de quem vem na direção da câmera.
        vec3 h = reflect(-V, N);
        extra += vec3(1.0, 0.96, 0.9) * gloss * uHeadOn[i] * pow(max(dot(h, -v), 0.0), 40.0) * fall * 0.7;
        #endif
      }
    }
    if (uTailOn[i] > 0.0) {
      vec3 v = vPos - uTailPos[i]; float r2 = dot(v, v);
      light += vec3(1.0, 0.05, 0.16) * uTailOn[i] / (1.0 + r2 * 0.55);
    }
  }

  vec3 c = albedo * light + extra;

  #ifdef CAR
  vec3 R = reflect(-V, N);
  float fres = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 sky = mix(vec3(0.02, 0.02, 0.05), vec3(0.16, 0.17, 0.38), smoothstep(-0.1, 0.7, R.y));
  float shine = vUv.x;
  c += sky * fres * shine * 1.5;
  vec3 toLamp = normalize(uLampPos - vPos);
  c += uLampCol * shine * (pow(max(dot(R, toLamp), 0.0), 60.0) * 2.4 + pow(max(dot(R, toLamp), 0.0), 8.0) * 0.12);
  c += vCol * vUv.y; // partes que emitem luz
  c += vec3(1.0, 0.97, 0.9) * core * 3.0 + vec3(0.10, 0.12, 0.16) * gloss * fres * 2.0;
  #endif
  #ifdef EMIT
  c += vCol * vGlow;
  #endif

  float fog = 1.0 - exp(-pow(eye * uFogDensity, 1.35));
  c = mix(c, uFog, fog);
  c = c / (1.0 + 0.55 * max(c.r, max(c.g, c.b)));
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export function nightMaterial(kind = '', uniforms = {}, options = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment,
    uniforms: { ...night, ...uniforms },
    defines: kind ? { [kind]: 1 } : {},
    side: THREE.DoubleSide, ...options,
  });
}

// Junta muitos polígonos numa geometria só, para gastar poucas chamadas de desenho.
export class Mesher {
  constructor(lightAt = null) {
    this.p = []; this.n = []; this.c = []; this.g = []; this.r = []; this.u = []; this.i = []; this.lightAt = lightAt;
  }
  vertex(p, n, c, r = 0, u = 0, v = 0) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]);
    const g = this.lightAt ? this.lightAt(p[0], p[1], p[2]) : [0, 0, 0];
    this.g.push(g[0], g[1], g[2]); this.r.push(r); this.u.push(u, v);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d, col, r = 0, u = 0, v = 0) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], far = d[0] === a[0] && d[1] === a[1] && d[2] === a[2] ? c : d, e2 = [far[0] - a[0], far[1] - a[1], far[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
    const k = [a, b, c, d].map((q) => this.vertex(q, n, col, r, u, v));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  tri(a, b, c, col) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); this.i.push(this.vertex(a, n, col), this.vertex(b, n, col), this.vertex(c, n, col)); }
  // Caixa orientada: centro, eixos f (frente) e s (lado), meias medidas.
  box(o, f, s, hx, hy, hz, col, r = 0, u = 0, v = 0) {
    const at = (x, y, z) => [o[0] + f[0] * x * hx + s[0] * z * hz, o[1] + y * hy, o[2] + f[1] * x * hx + s[1] * z * hz];
    const A = at(-1, -1, -1), B = at(1, -1, -1), C = at(1, 1, -1), D = at(-1, 1, -1);
    const E = at(-1, -1, 1), F = at(1, -1, 1), G = at(1, 1, 1), H = at(-1, 1, 1);
    for (const q of [[A, B, C, D], [F, E, H, G], [B, F, G, C], [E, A, D, H], [D, C, G, H]]) this.quad(...q, col, r, u, v);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.g, 3));
    g.setAttribute('retro', new THREE.Float32BufferAttribute(this.r, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    return g;
  }
}

// Reparte uma malha grande em quadrados do mapa. A placa de vídeo só recebe os que estão na tela;
// os vértices continuam guardados uma vez só.
export function inPieces(geometry, material, cell = 110) {
  const group = new THREE.Group(), p = geometry.attributes.position.array, ix = geometry.index.array, cells = new Map();
  for (let q = 0; q < ix.length; q += 3) {
    const a = ix[q] * 3, k = Math.floor(p[a] / cell) + ',' + Math.floor(p[a + 2] / cell);
    if (!cells.has(k)) cells.set(k, []); cells.get(k).push(ix[q], ix[q + 1], ix[q + 2]);
  }
  for (const list of cells.values()) {
    const g = new THREE.BufferGeometry(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const n in geometry.attributes) g.setAttribute(n, geometry.attributes[n]); g.setIndex(list);
    for (const i of list) for (let c = 0; c < 3; c++) { const v = p[i * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 1); group.add(new THREE.Mesh(g, material));
  }
  return group;
}
