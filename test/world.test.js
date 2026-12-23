// O cenário não pode entrar na pista. Para cada triângulo, procura pontos do asfalto que ele cobre.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { buildWorld } from '../src/view/world.js';
import { buildTrack, SERRA } from '../src/sim/track.js';
import { playableRoad } from '../src/sim/roads.js';

const CELL = 6;
export function intrusions(track) {
  const scene = new THREE.Scene(), spots = new Map(), bad = new Set(); buildWorld(scene, track);
  for (let i = 0; i < track.n; i++) for (const d of [-4.9, -4, -2, 0, 2, 4, 4.9]) {
    const x = track.x[i] - track.tz[i] * d, z = track.z[i] + track.tx[i] * d, k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (!spots.has(k)) spots.set(k, []); spots.get(k).push([x, z, track.y[i], i]);
  }
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry.index || !o.geometry.attributes.retro || 'ROAD' in o.material.defines) return;
    const p = o.geometry.attributes.position.array, ix = o.geometry.index.array;
    for (let q = 0; q < ix.length; q += 3) {
      const [A, B, C] = [ix[q] * 3, ix[q + 1] * 3, ix[q + 2] * 3], x = [p[A], p[B], p[C]], z = [p[A + 2], p[B + 2], p[C + 2]], den = (z[1] - z[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (z[0] - z[2]);
      if (Math.abs(den) < 1e-6) continue;
      for (let a = Math.floor(Math.min(...x) / CELL); a <= Math.floor(Math.max(...x) / CELL); a++) for (let c = Math.floor(Math.min(...z) / CELL); c <= Math.floor(Math.max(...z) / CELL); c++) for (const s of spots.get(a + ',' + c) ?? []) {
        const u = ((z[1] - z[2]) * (s[0] - x[2]) + (x[2] - x[1]) * (s[1] - z[2])) / den, v = ((z[2] - z[0]) * (s[0] - x[2]) + (x[0] - x[2]) * (s[1] - z[2])) / den;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const h = u * p[A + 1] + v * p[B + 1] + (1 - u - v) * p[C + 1] - s[2]; if (h > 0.02 && h < (s[3] > track.finishS - 2 ? 3 : 4.5)) bad.add(s[3]); // no túnel o arco fecha acima de 3 m
      }
    }
  });
  return [...bad].sort((a, b) => a - b);
}
test('nada do cenário entra na pista da serra', () => assert.deepEqual(intrusions(buildTrack(SERRA)), []));
test('nem nas estradas sorteadas', () => { for (const id of [3, 8, 21, 34, 55, 140, 777, 2024, 4100, 9001]) assert.deepEqual(intrusions(playableRoad(id)), [], 'estrada ' + id); });
