// Carrega o treino guardado e a rede que o jogador treinou no laboratório.
import { N_PARAMS } from '../ai/net.js';
import { locale } from './lang.js';

export function unpack(b64) {
  const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  return Float64Array.from(new Float32Array(b.buffer));
}
export function pack(w) {
  const b = new Uint8Array(Float32Array.from(w).buffer); let s = ''; for (const q of b) s += String.fromCharCode(q);
  return btoa(s);
}
export async function loadTraining() {
  const d = await (await fetch(new URL('../../data/brain.json', import.meta.url))).json();
  d.checkpoints.forEach((c) => { c.weights = unpack(c.w); });
  d.at = (gen) => d.checkpoints.reduce((a, b) => (Math.abs(b.gen - gen) < Math.abs(a.gen - gen) ? b : a));
  d.final = d.at(d.chosen);
  if (d.champion) d.champion.weights = unpack(d.champion.w);
  return d;
}
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const store = { read, write };
export function myBrain() {
  const m = read('touge.minha-ia'); if (!m?.w) return null;
  // O navegador divide este espaço com outras páginas do mesmo endereço: nada daqui entra sem conferir.
  try { const weights = unpack(String(m.w)); return weights.length === N_PARAMS && weights.every(Number.isFinite) ? { gen: Math.max(0, Math.floor(Number(m.gen)) || 0), seed: Number(m.seed) || 0, weights } : null; } catch { return null; }
}
export const saveMyBrain = (weights, info) => write('touge.minha-ia', { ...info, w: pack(weights) });

// Cor de uma geração: magenta na primeira, violeta no meio, verde-água na última.
export function genColor(k) {
  const stops = [[1, 0.16, 0.42], [0.62, 0.36, 1], [0.32, 0.55, 1], [0.42, 0.98, 0.88]], t = Math.min(0.9999, Math.max(0, k)) * 3, i = Math.floor(t), f = t - i;
  return stops[i].map((c, q) => c + (stops[i + 1][q] - c) * f);
}
export const css = (c, a = 1) => `rgba(${c.map((q) => Math.round(q * 255)).join(',')},${a})`;
export const num = (v, d = 1) => v.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d });
export const clock = (t) => `${Math.floor(t / 60)}:${num(t % 60, 2).padStart(5, '0')}`;
export const signed = (v, d = 2) => (v < 0 ? '\u2212' : '+') + num(Math.abs(v), d);
