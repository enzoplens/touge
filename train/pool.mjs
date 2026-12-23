import { Worker } from 'node:worker_threads';
import os from 'node:os';

export function createPool(n = Math.max(1, Math.min(5, os.availableParallelism() - 3))) {
  const idle = [], queue = [], waiting = new Map(); let next = 0;
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop(), j = queue.shift(); waiting.set(j.id, { ...j, w }); w.postMessage(j.job); } };
  const all = Array.from({ length: n }, () => {
    const w = new Worker(new URL('./worker.mjs', import.meta.url));
    w.on('message', (m) => { const j = waiting.get(m.id); waiting.delete(m.id); idle.push(w); j.done(m.out); pump(); });
    w.on('error', (e) => { throw e; });
    idle.push(w); return w;
  });
  return {
    size: n,
    run: (job) => new Promise((done) => { const id = next++; queue.push({ id, job: { ...job, id }, done }); pump(); }),
    close: () => all.forEach((w) => w.terminate()),
  };
}
