// O painel do cérebro. Desenha a rede que está dirigindo, com os números daquele instante.
import { SENSORS, N_IN } from '../ai/sensors.js';
import { L, sensorShort, sensorName, outputName } from './lang.js';
import { N_HID, N_OUT, OUTPUTS, OFFSET_OUT } from '../ai/net.js';
import { attribute } from '../ai/explain.js';
import { num, signed } from './brains.js';

const TEAL = [143, 246, 234], VIOLET = [177, 140, 255], HOT = [255, 59, 120];
const c4 = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const FONT = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';

export function createBrainView(canvas, { onSelect, compact = false } = {}) {
  const g = canvas.getContext('2d'), pull = new Float64Array(N_OUT * N_IN), smooth = new Float64Array(N_OUT * N_IN);
  let w = null, profile = null, order = [...Array(N_HID).keys()], W = 0, H = 0, R = 0, hover = null, selected = null, nodes = [], last = null, output = 0;

  function setNet(weights, prof) {
    w = weights; profile = prof; smooth.fill(0);
    // Põe perto do topo os neurônios ligados às saídas do topo: menos linhas cruzadas, mesma rede.
    order = [...Array(N_HID).keys()].map((j) => { let a = 0, b = 1e-9; for (let k = 0; k < N_OUT; k++) { const q = Math.abs(w[OFFSET_OUT + k * (N_HID + 1) + j]); a += q * k; b += q; } let c = 0, d = 1e-9; for (let i = 0; i < N_IN; i++) { const q = Math.abs(w[j * (N_IN + 1) + i]) * profile.sd[i]; c += q * i; d += q; } return [j, a / b / N_OUT * 0.5 + c / d / N_IN]; }).sort((p, q) => p[1] - q[1]).map((p) => p[0]);
  }
  function layout() {
    const r = Math.min(2, devicePixelRatio || 1), cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (cw === W && ch === H && r === R) return;
    W = cw; H = ch; R = r; canvas.width = W * r; canvas.height = H * r;
    const top = compact ? 12 : 26, bot = compact ? 8 : 14, xi = compact ? 14 : Math.max(124, Math.min(150, W * 0.27)), xo = W - (compact ? 74 : Math.min(128, W * 0.25)), xh = (xi + xo) / 2; nodes = [];
    // Um respiro separa os três grupos de sensores.
    const gap = compact ? 5 : 11, ih = (H - top - bot - gap * 2) / (N_IN - 1);
    for (let i = 0; i < N_IN; i++) nodes.push({ t: 'i', k: i, x: xi, y: top + i * ih + (i > 6 ? gap : 0) + (i > 11 ? gap : 0) });
    for (let q = 0; q < N_HID; q++) nodes.push({ t: 'h', q, k: 0, x: xh, y: top + (H - top - bot) * (q + 0.5) / N_HID });
    for (let k = 0; k < N_OUT; k++) nodes.push({ t: 'o', k, x: xo, y: top + (H - top - bot) * (k + 0.5) / N_OUT });
  }
  const val = (n, s) => (n.t === 'i' ? s.x[n.k] : n.t === 'h' ? s.h[n.k] : s.y[n.k]);
  const same = (a, b) => a && b && a.t === b.t && a.k === b.k;

  function draw(state, mask) {
    if (!w) return; layout(); last = state;
    attribute(w, state.x, profile.mean, pull, mask?.hidOff, mask?.hidMean);
    for (let i = 0; i < pull.length; i++) smooth[i] += (pull[i] - smooth[i]) * 0.5;
    for (const n of nodes) if (n.t === 'h') n.k = order[n.q];
    g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, W, H);
    const inp = nodes.slice(0, N_IN), hid = nodes.slice(N_IN, N_IN + N_HID), out = nodes.slice(N_IN + N_HID), pick = hover ?? selected, focus = pick && mask && (pick.t === 'i' ? mask.inOff[pick.k] : pick.t === 'h' && mask.hidOff[pick.k]) ? null : pick;
    // Conexões: a espessura é peso x ativação, o sinal que passa por ali agora.
    const wire = (a, b, f, max) => {
      const on = !focus || same(focus, a) || same(focus, b), m = Math.min(1, Math.abs(f) / max);
      if (m < (focus && on ? 0.02 : 0.10)) return;
      g.strokeStyle = c4(f > 0 ? TEAL : VIOLET, on ? 0.10 + m * 0.75 : 0.035); g.lineWidth = 0.4 + m * (compact ? 2 : 3.6);
      const mx = (a.x + b.x) / 2; g.beginPath(); g.moveTo(a.x, a.y); g.bezierCurveTo(mx, a.y, mx, b.y, b.x, b.y); g.stroke();
    };
    for (const b of hid) for (const a of inp) wire(a, b, w[b.k * (N_IN + 1) + a.k] * state.x[a.k], 1.6);
    for (const b of out) for (const a of hid) wire(a, b, w[OFFSET_OUT + b.k * (N_HID + 1) + a.k] * state.h[a.k], 1.4);
    // Neurônios: lâmpadas que acendem com a ativação.
    for (const n of nodes) {
      const v = val(n, state), a = Math.min(1, Math.abs(v)), off = mask && (n.t === 'i' ? mask.inOff[n.k] : n.t === 'h' ? mask.hidOff[n.k] : 0), r = (n.t === 'o' ? 9 : n.t === 'h' ? 7 : 5) * (compact ? 0.62 : 1), c = off ? HOT : v >= 0 ? TEAL : VIOLET;
      if (!off && a > 0.05) { const q = g.createRadialGradient(n.x, n.y, 0, n.x, n.y, r * (1.6 + a * 1.8)); q.addColorStop(0, c4(c, a * 0.55)); q.addColorStop(1, c4(c, 0)); g.fillStyle = q; g.beginPath(); g.arc(n.x, n.y, r * 3.4, 0, 7); g.fill(); }
      g.fillStyle = '#0a0a18'; g.beginPath(); g.arc(n.x, n.y, r, 0, 7); g.fill();
      if (!off) { g.fillStyle = c4(c, 0.12 + a * 0.88); g.beginPath(); g.arc(n.x, n.y, r * (0.35 + a * 0.62), 0, 7); g.fill(); }
      g.strokeStyle = off ? c4(HOT, 1) : same(n, selected) ? '#fff' : c4(c, 0.55); g.lineWidth = same(n, selected) || off ? 2 : 1; g.beginPath(); g.arc(n.x, n.y, r, 0, 7); g.stroke();
      if (off) { g.beginPath(); g.moveTo(n.x - r, n.y - r); g.lineTo(n.x + r, n.y + r); g.stroke(); }
      if (compact) { if (n.t === 'o') { g.fillStyle = '#cfcfe8'; g.font = `600 12px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(L(['volante', 'gás', 'freio', 'mão'], ['steer', 'gas', 'brake', 'hand'])[n.k], n.x + 11, n.y); } continue; }
      g.textBaseline = 'middle';
      if (n.t === 'i') {
        const p = Math.min(1, Math.abs(smooth[output * N_IN + n.k]) * 4); g.textAlign = 'right'; g.font = `${p > 0.35 ? 600 : 400} 13.5px ${FONT}`;
        g.fillStyle = off ? c4(HOT, 1) : `rgba(226,226,246,${0.58 + p * 0.42})`; g.fillText(sensorShort(SENSORS[n.k]), n.x - 44, n.y);
        g.fillStyle = off ? c4(HOT, 0.8) : c4(c, 0.8); g.font = `400 12.5px ${FONT}`; g.fillText(off ? L('preso', 'stuck') : num(v, 2).replace('-', '\u2212'), n.x - 10, n.y);
      } else if (n.t === 'o') {
        g.textAlign = 'left'; g.font = `600 15px ${FONT}`; g.fillStyle = n.k === output ? '#fff' : 'rgba(226,226,246,.78)'; g.fillText(outputName(OUTPUTS[n.k]), n.x + 17, n.y - 8);
        g.font = `400 13px ${FONT}`; g.fillStyle = c4(c, 0.95); g.fillText(command(n.k, v), n.x + 17, n.y + 9);
      }
    }
    if (!compact) { g.textBaseline = 'alphabetic'; g.font = `600 13px ${FONT}`; g.fillStyle = 'rgba(190,190,222,.8)'; g.textAlign = 'right'; g.fillText(L('17 sensores', '17 sensors'), inp[0].x + 6, 13); g.textAlign = 'center'; g.fillText(L('16 neurônios', '16 neurons'), hid[0].x, 13); g.textAlign = 'left'; g.fillText(L('4 comandos', '4 commands'), out[0].x - 8, 13); }
  }

  const hit = (e) => { const b = canvas.getBoundingClientRect(), x = (e.clientX - b.left) * (W / b.width), y = (e.clientY - b.top) * (H / b.height); let best = null, d = 1e9; for (const n of nodes) { const wide = n.t === 'i' ? x < n.x + 14 : n.t === 'o' ? x > n.x - 14 : Math.abs(x - n.x) < 22; const q = Math.abs(y - n.y); if (wide && q < 16 && q < d) { best = n; d = q; } } return best && { t: best.t, k: best.k }; };
  if (!compact) {
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { hover = hit(e); canvas.style.cursor = hover ? 'pointer' : ''; } });
    canvas.addEventListener('pointerleave', () => { hover = null; });
    canvas.addEventListener('click', (e) => { const n = hit(e); selected = same(n, selected) ? null : n; hover = null; if (n?.t === 'o') output = n.k; onSelect?.(selected); });
  }
  return {
    draw, setNet, pull: smooth, get selected() { return selected; }, select(n) { selected = n; },
    get output() { return output; }, set output(k) { output = k; },
    describe(n, state) {
      if (!n || !w) return null;
      if (n.t === 'i') { const p = pull[output * N_IN + n.k]; return { title: sensorName(SENSORS[n.k]), value: state.x[n.k], text: L(`Neste instante empurra ${OUTPUTS[output].name.toLowerCase()} em ${signed(p)}.`, `Right now it pushes ${outputName(OUTPUTS[output]).toLowerCase()} by ${signed(p)}.`) }; }
      if (n.t === 'h') {
        const feeds = [...Array(N_IN).keys()].map((i) => [i, w[n.k * (N_IN + 1) + i] * profile.sd[i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3), drives = [...Array(N_OUT).keys()].map((k) => [k, w[OFFSET_OUT + k * (N_HID + 1) + n.k]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
        return { title: L(`Neurônio ${n.k + 1}`, `Neuron ${n.k + 1}`), value: state.h[n.k], text: L(`Reage mais a ${feeds.map(([i]) => SENSORS[i].short).join(', ')}. Mexe mais em ${OUTPUTS[drives[0]].name.toLowerCase()} (peso ${signed(drives[1])}).`, `Reacts most to ${feeds.map(([i]) => sensorShort(SENSORS[i])).join(', ')}. Acts most on ${outputName(OUTPUTS[drives[0]]).toLowerCase()} (weight ${signed(drives[1])}).`) };
      }
      return { title: outputName(OUTPUTS[n.k]), value: state.y[n.k], text: command(n.k, state.y[n.k]) };
    },
    // Lista do que mais pesou na saída escolhida, já com o resto somado: a conta fecha.
    reasons(state, count = 5) {
      const row = [...Array(N_IN).keys()].map((i) => [i, smooth[output * N_IN + i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])), total = row.reduce((a, q) => a + q[1], 0), topN = row.slice(0, count), rest = row.slice(count).reduce((a, q) => a + q[1], 0);
      return { top: topN, rest, total, now: state.y[output] };
    },
  };
}
export function command(k, v) {
  if (k === 0) return Math.abs(v) < 0.06 ? L('reto', 'straight') : L(`${num(Math.abs(v) * 100, 0)}% para a ${v > 0 ? 'direita' : 'esquerda'}`, `${num(Math.abs(v) * 100, 0)}% ${v > 0 ? 'right' : 'left'}`);
  if (k === 3) return v > 0.5 ? L('puxado', 'pulled') : L('solto', 'off');
  return v > 0.02 ? `${num(v * 100, 0)}%` : L('solto', 'off');
}
