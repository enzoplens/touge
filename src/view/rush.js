// Sensação de velocidade: borrão radial que poupa o carro e o ponto de fuga, e poeira que vira risco
// de luz. É só imagem; a simulação não sabe que isto existe.
import * as THREE from '../../vendor/three/three.module.js';

export function createRush(renderer, scene, N = 150) {
  // Poeira parada no mundo. O risco é o caminho que cada grão percorre na tela durante o quadro.
  const P = Array.from({ length: N }, () => ({ x: 1e9, y: 0, z: 0 })), pos = new Float32Array(N * 6), col = new Float32Array(N * 6), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dust = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); dust.frustumCulled = false; dust.renderOrder = 8; scene.add(dust);
  let target = null, power = 0, samples = 4; const size = new THREE.Vector2(), v = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3();
  const uniforms = { uMap: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uCar: { value: new THREE.Vector2(0.5, 0.4) }, uCarR: { value: new THREE.Vector2(0.2, 0.2) }, uPower: { value: 0 }, uSmooth: { value: 0 }, uPixel: { value: new THREE.Vector2(1, 1) }, uAspect: { value: 1 } };
  const post = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms, vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform vec2 uCenter, uCar, uCarR; uniform float uPower, uAspect, uSmooth; uniform vec2 uPixel; varying vec2 q;
      float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
      // Suavização de bordas barata (FXAA), para placas que não aguentam multiamostragem.
      vec3 edges() {
        vec3 m = textureLod(uMap, q, 0.0).rgb; if (uSmooth < 0.5) return m;
        float a = luma(textureLod(uMap, q + vec2(-1.0, -1.0) * uPixel, 0.0).rgb), b = luma(textureLod(uMap, q + vec2(1.0, -1.0) * uPixel, 0.0).rgb), c = luma(textureLod(uMap, q + vec2(-1.0, 1.0) * uPixel, 0.0).rgb), d = luma(textureLod(uMap, q + vec2(1.0, 1.0) * uPixel, 0.0).rgb), e = luma(m);
        float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d))); if (hi - lo < max(0.03, hi * 0.11)) return m;
        vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float k = 1.0 / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * 0.03, 0.008)); g = clamp(g * k, -8.0, 8.0) * uPixel;
        vec3 s = 0.5 * (textureLod(uMap, q + g * (1.0 / 3.0 - 0.5), 0.0).rgb + textureLod(uMap, q + g * (2.0 / 3.0 - 0.5), 0.0).rgb), t = s * 0.5 + 0.25 * (textureLod(uMap, q - g * 0.5, 0.0).rgb + textureLod(uMap, q + g * 0.5, 0.0).rgb); float l = luma(t);
        return l < lo || l > hi ? s : t;
      }
      float n(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main() {
        vec2 d = q - uCenter; float far = length(d * vec2(uAspect, 1.0));
        float away = smoothstep(0.10, 0.70, far) * smoothstep(0.95, 1.55, length((q - uCar) / uCarR));
        if (uPower * away < 0.02) { gl_FragColor = vec4(edges() * (1.0 - uPower * 0.20 * smoothstep(0.55, 1.15, far)), 1.0); return; }
        vec2 stepv = d * uPower * away * 0.17 / 9.0; vec3 c = vec3(0.0); float j = n(gl_FragCoord.xy);
        for (int i = 0; i < 9; i++) c += textureLod(uMap, q - stepv * (float(i) + j), 0.0).rgb;
        c /= 9.0; c *= 1.0 - uPower * 0.20 * smoothstep(0.55, 1.15, far);
        gl_FragColor = vec4(c, 1.0);
      }` }));
  quad.frustumCulled = false; post.add(quad);

  function streaks(camera, speed, k) {
    camera.getWorldDirection(f); f.y = 0; f.normalize(); r.set(-f.z, 0, f.x); const c = camera.position, len = Math.min(2.4, speed * 0.034);
    for (let i = 0; i < N; i++) {
      const p = P[i], dx = p.x - c.x, dz = p.z - c.z, ahead = dx * f.x + dz * f.z, side = dx * r.x + dz * r.z;
      if (ahead < -1 || ahead > 62 || Math.abs(side) > 13) { const a = ahead > 1e6 || ahead > 62 ? Math.random() * 58 : 34 + Math.random() * 26, s = (Math.random() * 2 - 1) * 11; p.x = c.x + f.x * a + r.x * s; p.z = c.z + f.z * a + r.z * s; p.y = c.y - 1.2 + Math.random() * 4.6; }
      const b = k * 0.34 * Math.min(1, Math.max(0, ahead / 4)) * Math.max(0, 1 - ahead / 60);
      pos.set([p.x, p.y, p.z, p.x + f.x * len, p.y, p.z + f.z * len], i * 6); col.set([b * 0.72, b * 0.80, b, b * 0.12, b * 0.14, b * 0.22], i * 6);
    }
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
  }

  return {
    resize() { target?.dispose(); target = null; },
    setSamples(n) { if (n !== samples) { samples = n; target?.dispose(); target = null; } },
    render(camera, lead, speed, dt, blur, hood) {
      const goal = Math.min(1, Math.max(0, (speed - 7) / 27)); power += (goal - power) * (1 - Math.exp(-dt * 5)); if (!speed) power = 0;
      dust.visible = power > 0.02; if (dust.visible) streaks(camera, speed, power);
      if (!target) { renderer.getDrawingBufferSize(size); target = new THREE.WebGLRenderTarget(size.x, size.y, { samples }); uniforms.uMap.value = target.texture; uniforms.uPixel.value.set(1 / size.x, 1 / size.y); uniforms.uSmooth.value = samples ? 0 : 1; }
      renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null);
      camera.updateMatrixWorld(); camera.getWorldDirection(v).multiplyScalar(80).add(camera.position).project(camera); uniforms.uCenter.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
      uniforms.uPower.value = blur ? power : 0; if (!lead) { renderer.render(post, camera); return; }
      const m = lead.model.group.position; v.set(m.x, m.y + 0.62, m.z).project(camera); uniforms.uCar.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
      const dist = Math.max(2, camera.position.distanceTo(m)), h = 0.5 / Math.tan(camera.fov * Math.PI / 360) / dist; uniforms.uCarR.value.set(hood ? 1e-3 : 1.75 * h / camera.aspect, hood ? 1e-3 : 1.15 * h);
      uniforms.uAspect.value = camera.aspect; renderer.render(post, camera);
    },
  };
}
