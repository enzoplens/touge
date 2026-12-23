// Escreve a tabela de resultados do README a partir de data/brain.json.
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync(new URL('../data/brain.json', import.meta.url)));
const TEXT = {
  'README.pt-BR.md': { locale: 'pt-BR', head: ['Quem dirige', 'Gerações', 'Chegou', 'Média', 'Batidas por km', 'Tempo de lado', 'Serra'], none: 'não treina', stop: (m) => `parou a ${m} m`, hits: (n) => `${n} ${n === 1 ? 'batida' : 'batidas'}`, name: (q) => q.name, end: 'O piloto de regras' },
  'README.md': { locale: 'en-US', head: ['Driver', 'Generations', 'Finished', 'Average', 'Crashes per km', 'Time sideways', 'The mountain'], none: 'no training', stop: (m) => `stopped at ${m} m`, hits: (n) => `${n} ${n === 1 ? 'crash' : 'crashes'}`, name: (q) => ({ final: 'Evolved network', regras: 'Hand-written rule-based driver', semente2: 'Evolved network, short training', semderiva: 'Short training, no drift reward', linear: 'Short training, linear network', aleatoria: 'Random search, same runs as the short training' })[q.id], end: 'The rule-based driver' },
};
for (const [file, T] of Object.entries(TEXT)) {
  const n = (v, d) => v.toLocaleString(T.locale, { minimumFractionDigits: d, maximumFractionDigits: d }), t = (s) => (s.finished ? `${Math.floor(s.time / 60)}:${n(s.time % 60, 2).padStart(5, '0')}, ${T.hits(s.hits)}` : T.stop(n(s.s, 0)));
  const rows = [`| ${T.head.join(' | ')} |`, '|' + ' --- |'.repeat(7), ...D.table.map((q) => `| ${T.name(q)} | ${q.gens ?? T.none} | ${n(q.test.finished * 100, 0)}% | ${n(q.test.speed, 1)} km/h | ${n(q.test.hitsPerKm, 2)} | ${n(q.test.driftPct, 1)}% | ${t(q.serra)} |`)].join('\n');
  const f = new URL('../' + file, import.meta.url), s = fs.readFileSync(f, 'utf8'), a = s.indexOf('<!-- resultados -->'), b = s.indexOf(T.end, a);
  fs.writeFileSync(f, s.slice(0, a) + '<!-- resultados -->\n\n' + rows + '\n\n' + s.slice(b)); console.log(rows);
}
