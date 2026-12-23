// Gráficos pequenos em canvas, todos com a mesma linguagem visual.
import { css, genColor, num } from './brains.js';
import { L as tr } from './lang.js';
const FONT = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';

export function prep(canvas) {
  const r = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) { canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); }
  const g = canvas.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); return { g, W, H };
}

// Linhas ao longo das gerações. series: [{ pts: [[x, y]], color, width, name, fill }]
export function lines(canvas, { series, xMax, yMax, yMin = 0, xLabel = 'geração', yTicks = 4, unit = '', marks = [] }) {
  const { g, W, H } = prep(canvas); if (!W) return; const L = 42, B = 24, T = 26, R = 10;
  const X = (v) => L + v / (xMax || 1) * (W - L - R), Y = (v) => H - B - (v - yMin) / ((yMax - yMin) || 1) * (H - B - T);
  g.font = `400 13px ${FONT}`; g.textBaseline = 'middle';
  for (let i = 0; i <= yTicks; i++) { const v = yMin + (yMax - yMin) * i / yTicks; g.strokeStyle = 'rgba(120,112,190,.2)'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); g.fillStyle = '#a9a9cc'; g.textAlign = 'right'; g.fillText(num(v, 0), L - 6, Y(v)); }
  g.textAlign = 'center'; for (let i = 0; i <= 4; i++) g.fillText(num(xMax * i / 4, 0), Math.min(W - 16, X(xMax * i / 4)), H - 9);
  for (const s of series) { if (!s.pts.length) continue; g.beginPath(); s.pts.forEach(([a, b], i) => (i ? g.lineTo(X(a), Y(Math.max(yMin, Math.min(yMax, b)))) : g.moveTo(X(a), Y(Math.max(yMin, Math.min(yMax, b)))))); g.strokeStyle = s.color; g.lineWidth = s.width ?? 2; g.setLineDash(s.dash ?? []); g.stroke(); g.setLineDash([]); }
  let lx = L; g.textAlign = 'left'; for (const s of series) if (s.name) { g.strokeStyle = s.color; g.lineWidth = 3; g.setLineDash(s.dash ?? []); g.beginPath(); g.moveTo(lx, 10); g.lineTo(lx + 16, 10); g.stroke(); g.setLineDash([]); g.fillStyle = '#e2e2f6'; g.fillText(s.name, lx + 21, 11); lx += 34 + g.measureText(s.name).width; }
  for (const m of marks) { g.fillStyle = m.color; g.strokeStyle = '#090916'; g.lineWidth = 2; if (m.line) { g.save(); g.strokeStyle = m.color; g.globalAlpha = 0.6; g.lineWidth = 1; g.beginPath(); g.moveTo(X(m.x), T - 6); g.lineTo(X(m.x), H - B); g.stroke(); g.restore(); } g.beginPath(); g.arc(X(m.x), Y(Math.max(yMin, Math.min(yMax, m.y))), 5, 0, 7); g.fill(); g.stroke(); }
  void xLabel; void unit;
}

// Mapa de calor dos 356 pesos: 16 neurônios x 18 entradas, depois 4 saídas x 17.
export function weightMap(canvas, w) {
  const { g, W, H } = prep(canvas); if (!W) return; const cell = Math.min((W - 26) / 35, H / 16), h = Math.min(cell, H / 16), max = 1.8;
  const box = (x, y, v) => { const a = Math.min(1, Math.abs(v) / max); g.fillStyle = v >= 0 ? `rgba(143,246,234,${0.06 + a * 0.94})` : `rgba(177,140,255,${0.06 + a * 0.94})`; g.fillRect(x, y, cell - 1, h - 1); };
  for (let j = 0; j < 16; j++) for (let i = 0; i < 18; i++) box(i * cell, j * h, w[j * 18 + i]);
  for (let k = 0; k < 4; k++) for (let j = 0; j < 17; j++) box(18 * cell + 22 + j * cell, k * h, w[288 + k * 17 + j]);
  g.fillStyle = '#a9a9cc'; g.font = `400 14px ${FONT}`; g.textBaseline = 'top'; g.fillText(tr('À esquerda, sensores para neurônios.', 'Left: sensors to neurons.'), 18 * cell + 22, 4 * h + 10); g.fillText(tr('Acima, neurônios para comandos.', 'Above: neurons to commands.'), 18 * cell + 22, 4 * h + 28);
}

export function minimap(canvas, track, dots) {
  const { g, W, H } = prep(canvas); if (!W) return;
  if (canvas._t !== track) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < track.finishS + 6; i += 5) { a = Math.min(a, track.x[i]); b = Math.max(b, track.x[i]); c = Math.min(c, track.z[i]); d = Math.max(d, track.z[i]); } canvas._t = track; canvas._b = [a, b, c, d]; }
  const [a, b, c, d] = canvas._b, k = Math.min((W - 16) / (b - a), (H - 16) / (d - c)), ox = W - 8 - (b - a) * k, X = (x) => ox + (x - a) * k, Y = (z) => 8 + (z - c) * k;
  g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < track.finishS + 6; i += 5) g.lineTo(X(track.x[i]), Y(track.z[i])); g.strokeStyle = 'rgba(6,6,15,.8)'; g.lineWidth = 6; g.stroke(); g.strokeStyle = 'rgba(190,190,235,.75)'; g.lineWidth = 2; g.stroke();
  for (const q of dots) { g.fillStyle = q.color; g.strokeStyle = '#06060f'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(q.x), Y(q.z), q.r ?? 5, 0, 7); g.fill(); g.stroke(); }
}

// Faixas de tempo: volante, pedais e deriva nos últimos segundos.
export function history(canvas, list, cursor) {
  const { g, W, H } = prep(canvas); if (!W || !list.length) return; const rows = [[tr('volante', 'steering'), (q) => q.y[0], '#8ff6ea', 1], [tr('gás e freio', 'gas and brake'), (q) => Math.max(0, q.y[1]), '#8ff6ea', 0], [tr('deriva', 'drift'), (q) => Math.min(1, Math.max(-1, -q.car.beta / 0.8)), '#b18cff', 1]], L = 76, h = H / 3, N = 300, from = Math.max(0, cursor - N + 1);
  rows.forEach(([name, f, color, both], r) => {
    const y0 = r * h + (both ? h / 2 : h - 5), amp = both ? h / 2 - 4 : h - 10; g.strokeStyle = 'rgba(120,112,190,.28)'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, y0); g.lineTo(W, y0); g.stroke(); g.fillStyle = '#a9a9cc'; g.font = `400 14px ${FONT}`; g.textBaseline = 'middle'; g.fillText(name, 0, r * h + h / 2);
    const line = (fn, c) => { g.beginPath(); for (let i = from; i <= cursor; i++) g.lineTo(L + (i - from) / N * (W - L), y0 - fn(list[i]) * amp); g.strokeStyle = c; g.lineWidth = 1.8; g.stroke(); };
    if (r === 1) line((q) => Math.max(0, q.y[2]), '#ff3b78'); line(f, color);
  });
}

// Diferença de tempo entre os dois carros ao longo da estrada. Acima da linha, você na frente.
export function gapChart(canvas, gaps) {
  const { g, W, H } = prep(canvas); if (!W || gaps.length < 2) return; const m = Math.max(1, ...gaps.map((q) => Math.abs(q[1]))), len = gaps.at(-1)[0], X = (s) => s / len * W, Y = (v) => H / 2 - v / m * (H / 2 - 18);
  g.strokeStyle = 'rgba(190,190,235,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  for (let i = 1; i < gaps.length; i++) { const v = gaps[i][1]; g.strokeStyle = v >= 0 ? '#8ff6ea' : '#ff3b78'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(gaps[i - 1][0]), Y(gaps[i - 1][1])); g.lineTo(X(gaps[i][0]), Y(v)); g.stroke(); }
  g.font = `400 14px ${FONT}`; g.fillStyle = '#a9a9cc'; g.fillText(tr(`você na frente (até ${num(m, 1)} s)`, `you ahead (up to ${num(m, 1)} s)`), 0, 12); g.fillText(tr('ela na frente', 'it ahead'), 0, H - 5);
}
export { css, genColor };

// A estrada vista de cima, pintada com o valor de uma peça da rede em cada ponto da volta.
export function heatRoad(canvas, track, rows, id, get, here) {
  const { g, W, H } = prep(canvas); if (!W || !rows.length) return;
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < track.finishS + 6; i += 5) { a = Math.min(a, track.x[i]); b = Math.max(b, track.x[i]); c = Math.min(c, track.z[i]); d = Math.max(d, track.z[i]); }
  const turn = (d - c > b - a) !== (H > W), w = turn ? d - c : b - a, h = turn ? b - a : d - c, k = Math.min((W - 24) / w, (H - 24) / h), ox = (W - w * k) / 2, oy = (H - h * k) / 2, P = (x, z) => (turn ? [ox + (z - c) * k, oy + (b - x) * k] : [ox + (x - a) * k, oy + (z - c) * k]);
  // A pintura da volta só muda com a peça ou a rede; o resto do tempo só o ponto branco anda.
  const m0 = canvas._memo, fresh = !m0 || m0.rows !== rows || m0.id !== id || m0.W !== canvas.width || m0.H !== canvas.height;
  if (fresh) {
  g.lineCap = 'round'; g.lineWidth = 10; g.strokeStyle = '#191737'; g.beginPath(); for (let i = 0; i < track.finishS + 4; i += 4) g.lineTo(...P(track.x[i], track.z[i])); g.stroke();
  g.lineWidth = 6; let last = P(rows[0].x, rows[0].z);
  for (let i = 2; i < rows.length; i += 2) { const p = P(rows[i].x, rows[i].z), v = Math.max(-1, Math.min(1, get(rows[i]))), m = Math.abs(v); g.strokeStyle = v >= 0 ? `rgba(143,246,234,${0.08 + m * 0.92})` : `rgba(177,140,255,${0.08 + m * 0.92})`; g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; }
    const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height; copy.getContext('2d').drawImage(canvas, 0, 0); canvas._memo = { rows, id, W: canvas.width, H: canvas.height, copy };
  } else g.drawImage(m0.copy, 0, 0, W, H);
  const q = P(here.x, here.z); g.fillStyle = '#fff'; g.strokeStyle = '#06060f'; g.lineWidth = 2; g.beginPath(); g.arc(q[0], q[1], 6, 0, 7); g.fill(); g.stroke();
}

// Curva de resposta: o comando escolhido em função de um sensor, com o ponto atual marcado.
export function responseCurve(canvas, rows, k, now, name) {
  const { g, W, H } = prep(canvas); if (!W) return; const L = 34, B = 20, T = 8, lo = rows[0][0], hi = rows.at(-1)[0], X = (v) => L + (v - lo) / (hi - lo) * (W - L - 10), Y = (v) => T + (1 - v) / 2 * (H - B - T);
  g.font = '400 13px "Barlow Semi Condensed", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'right';
  for (const v of [-1, 0, 1]) { g.strokeStyle = v ? 'rgba(120,112,190,.18)' : 'rgba(150,142,220,.45)'; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - 10, Y(v)); g.stroke(); g.fillStyle = '#a9a9cc'; g.fillText(v, L - 6, Y(v)); }
  for (let i = 1; i < rows.length; i++) { const v = rows[i][k + 1]; g.strokeStyle = v >= 0 ? '#8ff6ea' : '#b18cff'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(X(rows[i - 1][0]), Y(rows[i - 1][k + 1])); g.lineTo(X(rows[i][0]), Y(v)); g.stroke(); }
  const c = Math.max(lo, Math.min(hi, now)), near = rows.reduce((a, b) => (Math.abs(b[0] - c) < Math.abs(a[0] - c) ? b : a)); g.fillStyle = '#fff'; g.beginPath(); g.arc(X(c), Y(near[k + 1]), 5, 0, 7); g.fill();
  g.fillStyle = '#a9a9cc'; g.textAlign = 'left'; g.fillText(num(lo, 1), L, H - 8); g.textAlign = 'right'; g.fillText(num(hi, 1), W - 10, H - 8); g.textAlign = 'center'; g.fillText(name, (W + L) / 2, H - 8);
}
