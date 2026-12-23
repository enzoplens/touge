// Escreve a tabela de resultados do README a partir de data/brain.json.
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync(new URL('../data/brain.json', import.meta.url))), n = (v, d) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const t = (s) => (s.finished ? `${Math.floor(s.time / 60)}:${n(s.time % 60, 2).padStart(5, '0')}, ${s.hits} ${s.hits === 1 ? 'batida' : 'batidas'}` : `parou a ${n(s.s, 0)} m`);
const rows = ['| Quem dirige | Gerações | Chegou | Média | Batidas por km | Tempo de lado | Serra |', '| --- | --- | --- | --- | --- | --- | --- |', ...D.table.map((q) => `| ${q.name} | ${q.gens ?? 'não treina'} | ${n(q.test.finished * 100, 0)}% | ${n(q.test.speed, 1)} km/h | ${n(q.test.hitsPerKm, 2)} | ${n(q.test.driftPct, 1)}% | ${t(q.serra)} |`)].join('\n');
const f = new URL('../README.md', import.meta.url), s = fs.readFileSync(f, 'utf8');
fs.writeFileSync(f, s.replace(/<!-- resultados -->[\s\S]*?(?=\n\nO piloto de regras)/, () => `<!-- resultados -->\n\n${rows}`)); console.log(rows);
