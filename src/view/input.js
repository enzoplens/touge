// Teclado, controle e toque viram o mesmo comando: volante, acelerador, freio e freio de mão.
export function createInput(root) {
  const keys = new Set(), touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0, used: false };
  const actions = {};
  const bound = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  addEventListener('keydown', (e) => {
    // Fora da direção, setas e espaço continuam servindo a botões, listas e controles deslizantes.
    const driving = /race|trial/.test(document.body.dataset.mode) && !document.querySelector('.sheet:not([hidden])');
    if (e.target.matches?.('input, select, button') && !driving) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (bound.has(e.code) && driving) e.preventDefault();
    if (!e.repeat) actions[e.code]?.();
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // Toque: arrastar o polegar esquerdo vira o volante; os pedais ficam à direita.
  const wheel = root.querySelector('[data-wheel]'), knob = wheel.querySelector('i');
  let id = null, x0 = 0;
  const steer = (v) => { touch.steer = v; knob.style.transform = `translateX(${v * 46}px)`; };
  wheel.addEventListener('pointerdown', (e) => { touch.used = true; id = e.pointerId; x0 = e.clientX; wheel.setPointerCapture(id); });
  wheel.addEventListener('pointermove', (e) => { if (e.pointerId === id) steer(Math.max(-1, Math.min(1, (e.clientX - x0) / 58))); });
  for (const t of ['pointerup', 'pointercancel']) wheel.addEventListener(t, (e) => { if (e.pointerId === id) { id = null; steer(0); } });
  for (const b of root.querySelectorAll('[data-pedal]')) {
    const set = (v) => (e) => { e.preventDefault(); touch.used = true; touch[b.dataset.pedal] = v; b.classList.toggle('on', !!v); };
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(1)(e); });
    for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, set(0));
  }

  const any = (...k) => (k.some((c) => keys.has(c)) ? 1 : 0);
  const out = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  let padButtons = [];
  return {
    on(code, fn) { actions[code] = fn; },
    read() {
      out.steer = any('ArrowRight', 'KeyD') - any('ArrowLeft', 'KeyA') || touch.steer;
      out.throttle = Math.max(any('ArrowUp', 'KeyW'), touch.throttle);
      out.brake = Math.max(any('ArrowDown', 'KeyS'), touch.brake);
      out.handbrake = Math.max(any('Space'), touch.handbrake);
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
      if (pad) {
        const v = pad.axes[0] ?? 0, d = 0.09, k = Math.abs(v) < d ? 0 : (Math.abs(v) - d) / (1 - d);
        if (k) out.steer = Math.sign(v) * Math.pow(k, 1.5);
        const b = (i) => pad.buttons[i]?.value ?? 0;
        out.throttle = Math.max(out.throttle, b(7)); out.brake = Math.max(out.brake, b(6));
        out.handbrake = Math.max(out.handbrake, b(0) || b(5) ? 1 : 0);
        const now = pad.buttons.map((q) => q.pressed);
        if (now[8] && !padButtons[8] || now[1] && !padButtons[1]) actions.KeyR?.();
        if (now[3] && !padButtons[3]) actions.KeyC?.();
        padButtons = now;
      }
      // Centésimos bastam e deixam a volta gravável em texto sem perder nada.
      for (const k in out) out[k] = Math.round(out[k] * 100) / 100;
      return out;
    },
  };
}
