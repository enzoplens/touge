// Refaz tudo, na ordem: treino principal, comparações e exportação. npm run train
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const run = (file, ...a) => { const r = spawnSync(process.execPath, [fileURLToPath(new URL(file, import.meta.url)), ...a.map(String)], { stdio: 'inherit' }); if (r.status) process.exit(r.status); };
const only = process.argv[2];
if (only !== '--comparacoes') run('train.mjs', '--name', 'principal', '--seed', 1);
// Primeiro a Lenda da Serra, linhagem por linhagem; depois as comparações, todas com 300 gerações.
if (only !== '--principal') {
  run('champion.mjs', '--stop', 100);
  run('tournament.mjs', '--rounds', 2);
  run('champion.mjs', '--name', 'longa', '--from', 'torneio-1', '--home', 'alterna', '--roads', 0, '--pairs', 96, '--generations', 1000, '--sigma', 0.016, '--sigmaEnd', 0.005, '--lr', 0.012, '--lrEnd', 0.002, '--seed', 21);
  run('champion.mjs', '--name', 'longa-2', '--from', 'longa', '--home', 'alterna', '--roads', 0, '--pairs', 96, '--generations', 1000, '--sigma', 0.014, '--sigmaEnd', 0.004, '--lr', 0.012, '--lrEnd', 0.0015, '--seed', 22);
  run('champion.mjs', '--name', 'longa-3', '--from', 'longa-2', '--home', 'alterna', '--roads', 0, '--pairs', 128, '--generations', 1500, '--sigma', 0.013, '--sigmaEnd', 0.003, '--lr', 0.012, '--lrEnd', 0.001, '--seed', 23);
  run('train.mjs', '--name', 'semente-2', '--seed', 2, '--generations', 300);
  run('train.mjs', '--name', 'sem-deriva', '--seed', 2, '--generations', 300, '--drift', 0);
  // A família que nunca ganhou prêmio por deriva também tentou a serra. Perdeu, e fica registrada.
  run('champion.mjs', '--name', 'rapida', '--from', 'sem-deriva', '--home', 'alterna', '--roads', 0, '--generations', 500, '--sigma', 0.05, '--sigmaEnd', 0.01, '--lr', 0.03, '--lrEnd', 0.004, '--seed', 6);
  run('train.mjs', '--name', 'linear', '--seed', 2, '--generations', 300, '--linear', true);
  run('train.mjs', '--name', 'aleatoria', '--seed', 2, '--generations', 300, '--mode', 'random');
  run('train.mjs', '--name', 'semente-3', '--seed', 3, '--generations', 300);
}
run('export.mjs', 'principal');
run('report.mjs');
