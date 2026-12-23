// Prova: voltas completas, largando parado, em estradas que não aparecem no treino.
import { buildTrack, SERRA } from '../src/sim/track.js';
import { randomRoad } from '../src/sim/roads.js';
import { createCar, placeCar } from '../src/sim/car.js';
import { neuralDriver, runLap } from '../src/ai/driver.js';

export const VALIDATION = [11, 12, 13, 14, 15, 16, 17, 18]; // escolhe a geração final
export const TEST = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66]; // só para o relatório
const cache = new Map();
export function roadFor(id) {
  if (!cache.has(id)) cache.set(id, buildTrack(id === 'serra' ? SERRA : randomRoad(id, 1500)));
  return cache.get(id);
}
export function exam(weights, linear = false, roads = VALIDATION, driver = null) {
  return roads.map((id) => {
    const t = roadFor(id), r = runLap(placeCar(createCar(), t, t.startS), t, driver ?? neuralDriver(weights, null, linear), { limit: 200 });
    return { road: id, meters: t.finishS - t.startS, ...r };
  });
}
export function summary(laps) {
  const n = laps.length, done = laps.filter((q) => q.finished), sum = (k) => laps.reduce((a, q) => a + q[k], 0);
  return { finished: done.length / n, speed: laps.reduce((a, q) => a + (q.s - 14), 0) / sum('time') * 3.6, hitsPerKm: sum('hits') / Math.max(0.05, sum('s') / 1000), driftPct: sum('drift') / sum('time') * 100 };
}

// Geração escolhida pela validação: velocidade, vezes a fração de estradas completadas, menos batidas.
// Quem anda para trás não concorre (distância negativa virava "batidas negativas" e dava ponto).
export function choose(checkpoints) {
  const score = (c) => (c.val.speed > 0 ? c.val.speed * c.val.finished - Math.max(0, c.val.hitsPerKm) * 2 : -1e9);
  return checkpoints.reduce((a, b) => (score(b) >= score(a) ? b : a));
}
