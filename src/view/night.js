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
void main() {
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
uniform vec3 uCarGlow; uniform vec3 uLampPos; uniform vec3 uLampCol; uniform float uSelf; uniform float uFade;
#endif
varying vec3 vPos; varying vec3 vN; varying vec3 vCol; varying vec3 vGlow; varying float vRetro; varying vec2 vUv;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  #ifdef CAR
  if (uFade < 0.99 && hash(floor(gl_FragCoord.xy)) > uFade) discard;
  #endif
  vec3 N = normalize(vN);
  vec3 toEye = cameraPosition - vPos;
  float eye = length(toEye);
  vec3 V = toEye / eye;
  if (dot(N, V) < 0.0) N = -N;
  vec3 albedo = vCol;
  float retro = vRetro;
  float gloss = 0.0;

  #ifdef ROAD
  float d = vUv.x, s = vUv.y, ad = abs(d);
  float fade = 1.0 / (1.0 + eye * 0.03);
  float grain = noise(vUv * 9.0) * 0.6 + noise(vUv * 31.0) * 0.4;
  float patches = noise(vec2(d * 0.35, s * 0.06));
  albedo *= 0.78 + 0.35 * patches + (grain - 0.5) * 0.55 * fade;
  // Duas trilhas mais escuras e lisas onde os pneus passam.
  float track = exp(-pow((ad - 1.25) / 0.38, 2.0)) + exp(-pow((ad - 3.0) / 0.38, 2.0));
  albedo *= 1.0 - 0.18 * track;
  gloss = 0.35 + 0.4 * track + 0.35 * patches;
  float aa = fwidth(d) * 0.9 + 0.012;
  float edge = 1.0 - smoothstep(0.065, 0.065 + aa, abs(ad - 4.0));
  float mid = (1.0 - smoothstep(0.06, 0.06 + aa, ad)) * step(fract(s / 8.0), 0.62);
  float worn = 0.55 + 0.45 * smoothstep(0.25, 0.6, noise(vUv * vec2(5.0, 2.2)));
  float line = max(edge, mid) * worn;
  albedo = mix(albedo, vec3(0.62, 0.64, 0.70), line);
  retro += line * 0.16;
  // Vala rasa entre o asfalto e o guard-rail.
  albedo *= 1.0 - 0.72 * smoothstep(4.3, 4.42, ad) * (1.0 - smoothstep(4.78, 4.86, ad));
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
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
    const k = [a, b, c, d].map((q) => this.vertex(q, n, col, r, u, v));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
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
