// Marcas de pneu, fumaça e faíscas. Só leem a simulação.
import * as THREE from '../../vendor/three/three.module.js';

export function createSkids(scene, max = 2600) {
  const pos = new Float32Array(max * 12), alpha = new Float32Array(max * 4), index = [];
  for (let i = 0; i < max; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('a', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute float a; varying float v; void main() { v = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float v; void main() { gl_FragColor = vec4(0.004, 0.004, 0.008, v); }',
  }));
  mesh.frustumCulled = false; scene.add(mesh);
  let head = 0;
  const last = new Map();
  return {
    // key identifica a roda; strength de 0 a 1.
    add(key, x, y, z, nx, nz, strength) {
      const p = last.get(key);
      if (strength < 0.05) { last.delete(key); return; }
      const w = 0.095, cur = { x, y, z, l: [x - nx * w, y, z - nz * w], r: [x + nx * w, y, z + nz * w], s: strength };
      if (!p) { last.set(key, cur); return; }
      const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d2 < 0.09) return;
      if (d2 < 16) {
        pos.set([...p.l, ...p.r, ...cur.r, ...cur.l], head * 12);
        alpha.set([p.s, p.s, strength, strength].map((q) => q * 0.72), head * 4);
        head = (head + 1) % max; g.attributes.position.needsUpdate = true; g.attributes.a.needsUpdate = true;
      }
      last.set(key, cur);
    },
    lift() { last.clear(); },
    clear() { last.clear(); alpha.fill(0); g.attributes.a.needsUpdate = true; },
  };
}

export function createSmoke(scene, uScale, max = 260) {
  const P = Array.from({ length: max }, () => ({ life: 0 }));
  const pos = new Float32Array(max * 3), info = new Float32Array(max * 2), tint = new Float32Array(max * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.BufferAttribute(info, 2)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uScale },
    vertexShader: 'attribute vec2 info; attribute vec3 tint; varying float a; varying vec3 t; uniform float uScale; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); a = info.y * smoothstep(0.8, 3.5, -p.z); t = tint; gl_PointSize = min(info.x * uScale / max(-p.z, 0.5), 520.0); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float a; varying vec3 t; void main() { vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; float m = smoothstep(1.0, 0.0, r); gl_FragColor = vec4(t, m * m * a); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 6; scene.add(mesh);
  let head = 0;
  return {
    puff(x, y, z, vx, vz, power, light) {
      const p = P[head]; head = (head + 1) % max;
      Object.assign(p, { x: x + (Math.random() - 0.5) * 0.3, y: y + 0.15, z: z + (Math.random() - 0.5) * 0.3, vx: vx * 0.22 + (Math.random() - 0.5) * 1.2, vy: 0.5 + Math.random() * 0.7, vz: vz * 0.22 + (Math.random() - 0.5) * 1.2, life: 1, span: 0.8 + Math.random() * 0.9, power, light });
    },
    update(dt) {
      P.forEach((p, i) => {
        if (p.life > 0) {
          p.life -= dt / p.span; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5;
          pos.set([p.x, p.y, p.z], i * 3); info[i * 2] = 0.7 + (1 - p.life) * 3.4; info[i * 2 + 1] = Math.max(0, p.life) * p.power * 0.5; tint.set(p.light, i * 3);
        } else info[i * 2 + 1] = 0;
      });
      g.attributes.position.needsUpdate = g.attributes.info.needsUpdate = g.attributes.tint.needsUpdate = true;
    },
  };
}

export function createSparks(scene, max = 120) {
  const P = Array.from({ length: max }, () => ({ life: 0 })), pos = new Float32Array(max * 6), col = new Float32Array(max * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  mesh.frustumCulled = false; scene.add(mesh);
  let head = 0;
  return {
    burst(x, y, z, vx, vz, n) {
      for (let k = 0; k < n; k++) { const p = P[head]; head = (head + 1) % max; Object.assign(p, { x, y: y + 0.4 + Math.random() * 0.3, z, vx: vx * (0.3 + Math.random() * 0.6) + (Math.random() - 0.5) * 5, vy: Math.random() * 4, vz: vz * (0.3 + Math.random() * 0.6) + (Math.random() - 0.5) * 5, life: 0.25 + Math.random() * 0.4 }); }
    },
    update(dt) {
      P.forEach((p, i) => {
        p.life -= dt;
        if (p.life > 0) { p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; pos.set([p.x, p.y, p.z, p.x - p.vx * 0.022, p.y - p.vy * 0.022, p.z - p.vz * 0.022], i * 6); const b = Math.min(1, p.life * 4); col.set([b, b * 0.92, b, b * 0.4, b * 0.2, b * 0.9], i * 6); }
        else col.fill(0, i * 6, i * 6 + 6);
      });
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    },
  };
}
