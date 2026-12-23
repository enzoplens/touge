// Som inteiro gerado no navegador, sem nenhum arquivo de áudio.
// Motor: onda com meias-ordens do ciclo de quatro tempos, saturada e passada por duas
// ressonâncias (escape e admissão). Pneus, vento e batida: ruído filtrado. Grilos quando está calmo.
export function createAudio() {
  let A = null, music = null;

  function engine(ctx, out) {
    const n = 24, re = new Float32Array(n), im = new Float32Array(n);
    // Harmônicos de rpm/120. O 4º é a explosão dos quatro cilindros; os ímpares dão a aspereza.
    for (let i = 1; i < n; i++) im[i] = (i % 4 === 0 ? 1 : i % 2 === 0 ? 0.32 : 0.13) / Math.pow(i / 4 + 0.6, 0.85);
    const osc = ctx.createOscillator(), osc2 = ctx.createOscillator(), wave = ctx.createPeriodicWave(re, im), drive = ctx.createGain(), shape = ctx.createWaveShaper(), low = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), intake = ctx.createBiquadFilter(), inG = ctx.createGain(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    osc.setPeriodicWave(wave); osc2.setPeriodicWave(wave); osc2.detune.value = 9;
    const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * 2.2 + 0.18) - Math.tanh(0.18); } shape.curve = c;
    low.type = 'lowpass'; low.Q.value = 0.8; body.type = 'peaking'; body.frequency.value = 170; body.gain.value = 7; body.Q.value = 1.1; intake.type = 'bandpass'; intake.Q.value = 1.6; gain.gain.value = 0;
    osc.connect(drive); osc2.connect(drive); drive.connect(shape); shape.connect(low).connect(body).connect(gain); shape.connect(intake).connect(inG).connect(gain); gain.connect(pan).connect(out); osc.start(); osc2.start();
    return (rpm, throttle, level, side = 0) => {
      const t = ctx.currentTime, s = (p, v, k = 0.025) => p.setTargetAtTime(v, t, k), f = rpm / 120;
      s(osc.frequency, f, 0.018); s(osc2.frequency, f, 0.018); s(drive.gain, 0.22 + throttle * 0.5); s(low.frequency, 330 + rpm * (0.09 + throttle * 0.30)); s(intake.frequency, 500 + rpm * 0.16); s(inG.gain, throttle * 0.55 * Math.min(1, rpm / 5000)); s(gain.gain, level * (0.13 + throttle * 0.13 + rpm / 52000)); s(pan.pan, Math.max(-0.9, Math.min(0.9, side)));
    };
  }
  function start() {
    if (A) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const ctx = new AudioContext(), out = ctx.createGain(), limit = ctx.createDynamicsCompressor(); out.gain.value = 0.0001; limit.threshold.value = -14; limit.ratio.value = 6; out.connect(limit).connect(ctx.destination);
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (f, q, type = 'bandpass') => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { b, g }; };
    A = { ctx, out, off: false, me: engine(ctx, out), rival: engine(ctx, out), squeal: noise(950, 9), squeal2: noise(1420, 12), scrub: noise(380, 0.8), wind: noise(420, 0.4, 'lowpass'), crash: noise(240, 0.6), scrape: noise(2300, 1.4), pop: noise(900, 0.7), buf, cricket: 0, last: 0 };
  }
  function chirp(t) { for (let k = 0; k < 3; k++) { const o = A.ctx.createOscillator(), g = A.ctx.createGain(), p = A.ctx.createStereoPanner(), a = t + k * 0.055; o.frequency.value = 4300 + Math.random() * 500; p.pan.value = Math.random() * 1.6 - 0.8; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.012, a + 0.012); g.gain.linearRampToValueAtTime(0, a + 0.04); o.connect(g).connect(p).connect(A.out); o.start(a); o.stop(a + 0.05); } }

  // Música opcional: sequenciador simples a 154 batidas por minuto, composição própria em lá menor.
  function playMusic(on) {
    if (!A) return; if (!on) { clearInterval(music?.timer); if (music) music.g.gain.setTargetAtTime(0, A.ctx.currentTime, 0.1); music = null; return; }
    const ctx = A.ctx, g = ctx.createGain(); g.gain.value = 0.16; g.connect(A.ctx.destination); const step = 60 / 154 / 4; let n = 0, at = ctx.currentTime + 0.1;
    const hz = (m) => 440 * 2 ** ((m - 69) / 12), roots = [57, 53, 55, 52, 57, 53, 55, 59], lead = [12, 0, 7, 0, 12, 0, 15, 14, 12, 0, 7, 0, 10, 0, 7, 5], third = [3, 4, 4, 3, 3, 4, 4, 4];
    const tone = (type, f, t, len, v, cut) => { const o = ctx.createOscillator(), a = ctx.createGain(), b = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; b.type = 'lowpass'; b.frequency.value = cut; a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(b).connect(a).connect(g); o.start(t); o.stop(t + len); };
    const hit = (t, len, v, f, type) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), a = ctx.createGain(); s.buffer = A.buf; b.type = type; b.frequency.value = f; a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(b).connect(a).connect(g); s.start(t, Math.random()); s.stop(t + len); };
    music = { g, timer: setInterval(() => { while (at < ctx.currentTime + 0.15) {
      const bar = Math.floor(n / 16) % 8, k = n % 16, r = roots[bar];
      if (k % 4 === 0) { const o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.12); a.gain.setValueAtTime(0.95, at); a.gain.exponentialRampToValueAtTime(0.001, at + 0.2); o.connect(a).connect(g); o.start(at); o.stop(at + 0.21); }
      if (k % 4 === 2) hit(at, 0.06, 0.35, 7000, 'highpass'); if (k === 4 || k === 12) hit(at, 0.14, 0.5, 1700, 'bandpass');
      if (k % 4) tone('sawtooth', hz(r - 24 + (k % 4 === 2 ? 12 : 0)), at, step * 0.95, 0.42, 900);
      if (k % 8 === 0) for (const q of [0, third[bar], 7]) tone('sawtooth', hz(r + q), at, step * 7, 0.09, 2100);
      if (lead[k] && Math.floor(n / 128) % 2) { const m = lead[k] === 15 || lead[k] === 3 ? 12 + third[bar] : lead[k]; tone('square', hz(r + 12 + m), at, step * 1.7, 0.10, 3400); }
      n++; at += step;
    } }, 40) };
  }
  return {
    start,
    get muted() { return A?.off ?? false; },
    mute() { if (A) A.off = !A.off; if (A?.off) playMusic(false); return A?.off; },
    music() { start(); if (music) playMusic(false); else if (!A.off) playMusic(true); return !!music; },
    update(c, throttle, speed, quiet, rival = null) {
      if (!A) return; const t = A.ctx.currentTime, set = (p, v, k = 0.03) => p.setTargetAtTime(v, t, k);
      set(A.out.gain, A.off || quiet ? 0.0001 : 0.75, 0.12); A.me(c.rpm, throttle, 1);
      if (rival) A.rival(rival.car.rpm, rival.ctl.throttle ?? 0, 0.9 / (1 + rival.distance * rival.distance / 160), rival.side); else A.rival(900, 0, 0);
      const slide = Math.min(1, Math.max(0, Math.max(c.slipR - 1.1, (c.slipF - 1.6) * 0.6) / 3)) * Math.min(1, speed / 7), wob = Math.sin(t * 23) * 30;
      set(A.squeal.g.gain, slide * 0.5); set(A.squeal.b.frequency, 720 + speed * 9 + slide * 190 + wob); set(A.squeal2.g.gain, slide * slide * 0.28); set(A.squeal2.b.frequency, 1180 + speed * 12 + slide * 260 - wob); set(A.scrub.g.gain, slide * 0.38);
      set(A.wind.g.gain, Math.min(0.34, speed * speed * 0.00020)); set(A.crash.g.gain, Math.min(1.1, c.hit > 1 ? c.hit * 0.14 : 0), 0.015); set(A.scrape.g.gain, c.hit > 0.04 && speed > 3 ? 0.10 : 0, 0.03);
      // Estalo no escape ao tirar o pé com giro alto.
      if (A.last > 0.6 && throttle < 0.2 && c.rpm > 5200) A.pops = 7; A.last = throttle; if (A.pops > 0 && Math.random() < 0.25) { A.pops--; A.pop.g.gain.setTargetAtTime(0.5, t, 0.002); A.pop.g.gain.setTargetAtTime(0, t + 0.012, 0.018); }
      if (!A.off && !quiet && speed < 12 && t > A.cricket) { A.cricket = t + 0.25 + Math.random() * 1.1; chirp(t + 0.02); }
    },
  };
}
