// Trabalhador do laboratório: avalia mutantes no navegador com o mesmo código do treino oficial.
import { evaluate } from './evolve.js';
onmessage = ({ data: j }) => postMessage({ id: j.id, out: evaluate(j.mean, j.cfg, j.seed, j.gen, j.from, j.to) });
