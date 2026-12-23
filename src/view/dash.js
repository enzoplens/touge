// Painel digital fluorescente (VFD), como o dos cupês japoneses dos anos 80: segmentos acesos
// sobre vidro escuro, com os apagados ainda visíveis.
import { L } from '../app/lang.js';

const ON = '#8ff6ea', VIOLET = '#b18cff', HOT = '#ff3b78', OFF = 'rgba(143,246,234,0.075)';
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', R: 'eg', N: 'egc', '-': 'g', ' ': '' };

function digit(g, ch, x, y, w, h, t, color) {
  const lit = SEG[ch] ?? '', p = t * 0.5, gap = t * 0.18, m = h / 2;
  const H = (cx, cy, l) => [[cx + gap, cy], [cx + p + gap, cy - p], [cx + l - p - gap, cy - p], [cx + l - gap, cy], [cx + l - p - gap, cy + p], [cx + p + gap, cy + p]];
  const V = (cx, cy, l) => [[cx, cy + gap], [cx + p, cy + p + gap], [cx + p, cy + l - p - gap], [cx, cy + l - gap], [cx - p, cy + l - p - gap], [cx - p, cy + p + gap]];
  const parts = { a: H(x, y, w), g: H(x, y + m, w), d: H(x, y + h, w), f: V(x, y, m), b: V(x + w, y, m), e: V(x, y + m, m), c: V(x + w, y + m, m) };
  for (const k in parts) {
    const on = lit.includes(k);
    g.fillStyle = on ? color : OFF; g.shadowBlur = on ? t * 1.6 : 0; g.shadowColor = color;
    g.beginPath(); parts[k].forEach(([a, b], i) => (i ? g.lineTo(a - (b - y) * 0.1, b) : g.moveTo(a - (b - y) * 0.1, b))); g.fill();
  }
  g.shadowBlur = 0;
}
export function digits(g, text, x, y, w, h, t, color, step = w * 1.5) {
  [...text].forEach((c, i) => digit(g, c, x + i * step, y, w, h, t, color));
}

export function createDash(canvas) {
  const g = canvas.getContext('2d'), W = 460, H = 230;
  let ratio = 0;
  return function draw(s) {
    const r = Math.min(2, window.devicePixelRatio || 1);
    if (r !== ratio) { ratio = r; canvas.width = W * r; canvas.height = H * r; }
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, W, H);
    // Conta-giros em barras que sobem com a forma da curva de torque.
    const N = 40, lit = s.rpm / 8000 * N;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), top = 96 - 66 * Math.sin(Math.min(1, k * 1.22) * 1.571) * (k > 0.82 ? 1 - (k - 0.82) * 0.9 : 1), x = 34 + i * 10.1;
      const red = i >= 37, on = i < lit, c = red ? HOT : i > 24 ? VIOLET : ON;
      g.fillStyle = on ? c : red ? 'rgba(255,59,120,0.16)' : OFF; g.shadowColor = c; g.shadowBlur = on ? 7 : 0;
      g.beginPath(); g.moveTo(x, 104); g.lineTo(x + 6.6, 104); g.lineTo(x + 7.6, top - 1.2); g.lineTo(x + 1, top); g.fill();
    }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(143,246,234,0.6)'; g.font = '600 11px Bahnschrift, "DIN Alternate", "Roboto Condensed", sans-serif'; g.textAlign = 'center';
    for (let i = 0; i <= 8; i++) g.fillText(i, 36 + i * 50.2, 119);
    digits(g, String(Math.round(s.kmh)).padStart(3, ' '), 178, 136, 38, 72, 11, ON, 60);
    g.textAlign = 'left'; g.fillText('km/h', 354, 210);
    digits(g, s.gear < 0 ? 'R' : String(s.gear), 398, 146, 24, 46, 8, VIOLET);
    // Ângulo de deriva: arco que abre para o lado em que a traseira sai.
    const a = Math.max(-60, Math.min(60, s.drift)), cx = 88, cy = 214, R = 66;
    for (let q = -60; q <= 60; q += 6) {
      const on = Math.abs(a) > 4 && (q === 0 || (Math.sign(q) === Math.sign(a) && Math.abs(q) <= Math.abs(a)));
      const t = (q - 90) * Math.PI / 180; g.strokeStyle = on ? VIOLET : OFF; g.lineWidth = 5; g.shadowColor = VIOLET; g.shadowBlur = on ? 7 : 0;
      g.beginPath(); g.moveTo(cx + Math.cos(t) * (R - 12), cy + Math.sin(t) * (R - 12)); g.lineTo(cx + Math.cos(t) * R, cy + Math.sin(t) * R); g.stroke();
    }
    g.shadowBlur = 0;
    digits(g, String(Math.round(Math.abs(a))).padStart(2, ' '), 73, 184, 13, 25, 4.5, Math.abs(a) > 8 ? VIOLET : 'rgba(177,140,255,0.45)', 20);
    g.fillStyle = 'rgba(143,246,234,0.5)'; g.textAlign = 'center'; g.fillText(L('deriva', 'drift'), cx, 226);
  };
}
