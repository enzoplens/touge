import { createEvolution, CONFIG } from '../ai/evolve.js';

// Evolução dentro do navegador, dividida entre alguns núcleos sem travar o desenho.
export function createLab(onGeneration) {
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)); let workers = [], evo = null, running = false, token = 0, curve = [];
  const cfg = (o) => ({ ...CONFIG, pairs: 40, roads: 4, seconds: 20, generations: 250, ...o });
  const open = () => { if (!workers.length) workers = Array.from({ length: n }, () => new Worker(new URL('../ai/labworker.js', import.meta.url), { type: 'module' })); };
  const ask = (w, job) => new Promise((ok, no) => { w.onmessage = (e) => ok(e.data.out); w.onerror = no; w.postMessage(job); });
  async function loop(my) {
    while (running && my === token) {
      const size = evo.size, out = [], chunk = 4; let next = 0; const t = performance.now();
      await Promise.all(workers.map(async (w) => { while (next < size) { const from = next; next += chunk; out[from / chunk] = await ask(w, { mean: evo.mean, cfg: evo.cfg, seed: evo.seed, gen: evo.gen, from, to: Math.min(size, from + chunk) }); } }));
      if (my !== token) return;
      const r = evo.tell(out.flat()); curve.push([r.best, r.median]); onGeneration({ ...r, gen: evo.gen, ms: performance.now() - t });
    }
  }
  return {
    get evo() { return evo; }, get curve() { return curve; }, get running() { return running; }, cores: n, cfg,
    reset(options, seed) { token++; running = false; evo = createEvolution(cfg(options), seed); curve = []; for (const w of workers) w.terminate(); workers = []; },
    // Mudar o prêmio no meio do treino vale a partir da geração seguinte.
    tweak(o) { if (evo) evo.cfg = Object.assign(evo.cfg, o); },
    start() { if (running) return; open(); running = true; loop(++token); }, stop() { running = false; },
  };
}
