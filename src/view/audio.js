// Som provisório, todo sintetizado: motor por osciladores na frequência de explosão, pneu e vento por ruído.
export function createAudio() {
  let A = null;
  function start() {
    if (A) { A.ctx.resume(); return; }
    const ctx = new AudioContext(), out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 1.2;
    const eng = ctx.createGain(); eng.gain.value = 0; filter.connect(eng).connect(out);
    const osc = [['sawtooth', 0.5, 0.5], ['sawtooth', 1, 0.34], ['square', 0.25, 0.2], ['sawtooth', 2.01, 0.12]].map(([type, k, v]) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; g.gain.value = v; o.connect(g).connect(filter); o.start(); return [o, k]; });
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (f, q, type = 'bandpass') => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { b, g }; };
    A = { ctx, out, filter, eng, osc, squeal: noise(900, 7), scrub: noise(420, 0.8), wind: noise(500, 0.4, 'lowpass'), crash: noise(260, 0.6) };
  }
  return {
    start,
    mute() { if (A) A.out.gain.value = A.out.gain.value ? 0 : 0.5; },
    update(c, throttle, speed) {
      if (!A) return;
      const t = A.ctx.currentTime, set = (p, v, k = 0.03) => p.setTargetAtTime(v, t, k);
      for (const [o, k] of A.osc) set(o.frequency, c.rpm / 30 * k, 0.02);
      set(A.filter.frequency, 260 + c.rpm * (0.12 + 0.36 * throttle)); set(A.eng.gain, 0.10 + 0.16 * throttle + c.rpm / 60000);
      const slide = Math.min(1, Math.max(0, Math.max(c.slipR - 1.1, (c.slipF - 1.5) * 0.7) / 3)) * Math.min(1, speed / 7);
      set(A.squeal.g.gain, slide * 0.55); set(A.squeal.b.frequency, 700 + speed * 11 + slide * 160); set(A.scrub.g.gain, slide * 0.35);
      set(A.wind.g.gain, Math.min(0.3, speed * speed * 0.00018)); set(A.crash.g.gain, Math.min(1, c.hit * 0.12), 0.015);
    },
  };
}
