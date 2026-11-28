// Tiny WebAudio sound effects (no files to download). Starts after the first tap, respects the mute button.
window.Sfx = (() => {
  let ctx = null, master = null;
  let on = localStorage.getItem('tc-sound') !== 'off';
  function ensure() {
    if (!on) return null;
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.22; master.connect(ctx.destination); } catch { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(freq, start, dur, type = 'sine', vol = 1, slideTo) {
    const c = ensure(); if (!c) return;
    const t0 = c.currentTime + start;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  const play = {
    tap() { tone(520, 0, .07, 'triangle', .6); },
    lock() { tone(440, 0, .09, 'triangle', .7); tone(660, .08, .14, 'triangle', .7); },
    err() { tone(200, 0, .18, 'sawtooth', .45, 140); },
    tick() { tone(900, 0, .05, 'square', .25); },
    start() { [392, 523, 659, 784].forEach((f, i) => tone(f, i * .09, .16, 'triangle', .7)); },
    flip() { tone(300, 0, .16, 'sine', .7, 620); },
    lie() { tone(330, 0, .12, 'square', .35, 200); tone(260, .1, .2, 'square', .3, 150); },
    truth() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .1, .3, 'triangle', .8)); },
    fooled() { tone(700, 0, .1, 'triangle', .6); tone(900, .08, .14, 'triangle', .6); },
    like() { tone(880, 0, .08, 'sine', .6); tone(1320, .06, .12, 'sine', .6); },
    win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * .12, .28, 'triangle', .75)); },
  };
  return {
    play(name) { try { if (play[name]) play[name](); } catch { /* ignore */ } },
    unlock() { ensure(); },
    isOn() { return on; },
    set(v) { on = !!v; localStorage.setItem('tc-sound', on ? 'on' : 'off'); if (on) ensure(); },
  };
})();
