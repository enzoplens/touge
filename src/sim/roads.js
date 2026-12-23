// Estradas de serra sorteadas. São a escola da IA: cada semente dá uma estrada diferente.
import { rng } from './random.js';
import { buildTrack, clearance } from './track.js';

export function randomRoad(seed, meters = 700) {
  const r = rng(seed), segments = [[45 + Math.floor(r() * 50), 0, -5]];
  let total = segments[0][0], turn = r() < 0.5 ? 1 : -1, heading = 0;
  while (total < meters) {
    const kind = r();
    let radius, angle;
    if (kind < 0.36) { radius = r.range(13.5, 19); angle = r.range(2.2, 3.25); }       // grampo
    else if (kind < 0.68) { radius = r.range(24, 48); angle = r.range(0.7, 1.7); }      // média
    else { radius = r.range(50, 125); angle = r.range(0.4, 1.1); }                       // rápida
    if (Math.abs(heading + turn * angle) > 2.6) turn = heading > 0 ? -1 : 1;
    const len = Math.round(radius * angle);
    segments.push([len, turn * radius, -Math.round(r.range(3, 8))]);
    heading += turn * angle; total += len;
    if (r() < 0.8) turn = -turn;
    if (r() < 0.78) { const s = Math.round(r.range(15, r() < 0.2 ? 150 : 75)); segments.push([s, 0, -Math.round(r.range(5, 9))]); total += s; }
  }
  segments.push([110, 0, -5]);
  return { id: `estrada-${seed}`, halfWidth: 4.3, shoulder: 0.75, startS: 14, finishFromEnd: 90, segments };
}

// Para jogar, a estrada não pode cruzar com ela mesma; no treino isso não faz diferença.
export function playableRoad(seed, meters = 1700) {
  for (let k = 0; k < 400; k++) {
    const def = randomRoad((seed * 7919 + k * 104729) >>> 0, meters);
    def.segments[def.segments.length - 1][0] += 400; def.finishFromEnd += 400; // túnel da chegada
    const track = buildTrack(def);
    if (clearance(track).distance > 16) return Object.assign(track, { id: `estrada-${seed}` });
  }
  return null;
}
