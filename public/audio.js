// Truth or Cluck audio: original Texan music loops and sound effects, all synthesized live with the Web Audio
// API (no music files, so nothing to license), plus a narrator ("Sheriff Cluck") whose pre-recorded clips are
// decoded through the same AudioContext. Built to start on phones: see the unlocking notes at the bottom.
window.Sfx = (() => {
  'use strict';
  // ---------- settings (persisted) ----------
  const KEY = 'tc-audio';
  const settings = (() => {
    const d = { music: true, sfx: true, voice: true, phoneMusic: false, musicVol: 0.55, sfxVol: 0.85, voiceVol: 1 };
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) return { ...d, ...s };
      if (localStorage.getItem('tc-sound') === 'off') return { ...d, music: false, sfx: false, voice: false };
    } catch { /* ignore */ }
    return d;
  })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ } };
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => { try { fn(api.state()); } catch { /* ignore */ } });
  // Who is allowed to play the background music and narrator on THIS device. The app sets this from the room:
  // the TV plays them; with no TV the host's phone does; other phones keep effects only (unless they opt in).
  const policy = { music: true, voice: true };
  const musicOn = () => settings.music && (policy.music || settings.phoneMusic);
  const voiceOn = () => settings.voice && (policy.voice || settings.phoneMusic);

  // ---------- graph ----------
  let ctx = null, master, musicBus, duckGain, sfxBus, voiceBus, noiseBuf, meter;
  let wanted = null;       // track the game wants
  let tense = false;       // suspense overlay requested
  let lastSfx = -1;
  const MUSIC_SCALE = 0.62; // music sits well under the effects and voice

  // Resume a context that isn't running. Safari also has an 'interrupted' state (after a phone call,
  // Siri, the lock screen or switching apps), so treat anything but 'running' as needing a resume.
  function wake() {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || document.hidden) return;
    try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
  }
  function ac() {
    if (ctx) { wake(); return ctx; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { try { ctx = new AC(); } catch { ctx = null; return null; } }
    // when the context (re)starts, make sure the wanted track is actually playing and the UI knows
    ctx.onstatechange = () => { if (ctx.state === 'running') syncTrack(); emit(); };
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -14; master.knee.value = 10; master.ratio.value = 4; master.attack.value = 0.004; master.release.value = 0.2;
    master.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter);
    duckGain = ctx.createGain(); duckGain.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(duckGain);
    sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sfx ? settings.sfxVol : 0; sfxBus.connect(master);
    voiceBus = ctx.createGain(); voiceBus.gain.value = voiceOn() ? settings.voiceVol : 0; voiceBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    applyMusicVol(0.8);
    wake();
    startScheduler();
    syncTrack();
    emit();
    return ctx;
  }
  const now = () => (ctx ? ctx.currentTime : 0);
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function applyMusicVol(fade = 0.4) {
    if (!ctx) return; const t = now();
    const v = musicOn() ? settings.musicVol * MUSIC_SCALE : 0;
    musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(musicBus.gain.value, t);
    musicBus.gain.linearRampToValueAtTime(v, t + fade);
  }
  function applySfxVol() {
    if (!ctx) return; const t = now();
    sfxBus.gain.cancelScheduledValues(t); sfxBus.gain.setTargetAtTime(settings.sfx ? settings.sfxVol : 0, t, 0.03);
  }
  function applyVoiceVol() {
    if (!ctx) return; const t = now();
    voiceBus.gain.cancelScheduledValues(t); voiceBus.gain.setTargetAtTime(voiceOn() ? settings.voiceVol : 0, t, 0.03);
  }
  function duck(amount = 0.35, hold = 1.2) {
    if (!ctx || !musicOn()) return; const t = now(), g = duckGain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(amount, t + 0.08); g.setValueAtTime(amount, t + hold); g.linearRampToValueAtTime(1, t + hold + 0.9);
  }

  // ---------- instruments (dest = a GainNode) ----------
  function env(g, t, a, peak, d, sustain = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
  }
  function osc(type, freq, t, stop, dest, detune = 0) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (detune) o.detune.value = detune;
    o.connect(dest); o.start(t); o.stop(stop); return o;
  }
  function lp(freq, dest, q = 0.7) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q; f.connect(dest); return f; }
  function noise(t, dur, dest) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02); return s; }

  const I = {
    // ukulele-ish pluck: bright attack, quick decay
    pluck(dest, m, t, vol = 0.12, dec = 0.45) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.004, vol, dec);
      const f = lp(3200, g); f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(900, t + dec);
      osc('triangle', mtof(m), t, t + dec + 0.05, f); osc('sawtooth', mtof(m), t, t + dec + 0.05, lp(1800, g), 4);
    },
    // soft glockenspiel bell
    bell(dest, m, t, vol = 0.07, dec = 0.9) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.003, vol, dec);
      osc('sine', mtof(m), t, t + dec + 0.05, g);
      const g2 = ctx.createGain(); g2.connect(dest); env(g2, t, 0.002, vol * 0.35, dec * 0.35);
      osc('sine', mtof(m) * 2.76, t, t + dec, g2);
    },
    chip(dest, m, t, dur, vol = 0.05, type = 'square', cutoff = 2600) {
      const g = ctx.createGain(); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.setValueAtTime(vol * 0.7, t + Math.max(0.01, dur * 0.6)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc(type, mtof(m), t, t + dur + 0.02, lp(cutoff, g));
    },
    bass(dest, m, t, dur, vol = 0.16, type = 'triangle', cutoff = 900) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.006, vol, dur, 0.0001);
      osc(type, mtof(m), t, t + dur + 0.03, lp(cutoff, g));
      if (type === 'triangle') osc('sine', mtof(m - 12), t, t + dur + 0.03, g);
    },
    brass(dest, notes, t, dur, vol = 0.06, bright = 2200) {
      const g = ctx.createGain(); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.025);
      g.gain.setValueAtTime(vol * 0.8, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.5; f.connect(g);
      f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(bright, t + 0.05); f.frequency.exponentialRampToValueAtTime(bright * 0.5, t + dur);
      notes.forEach(m => { osc('sawtooth', mtof(m), t, t + dur + 0.02, f, -6); osc('sawtooth', mtof(m), t, t + dur + 0.02, f, 7); });
    },
    // mellow electric-piano comp
    keys(dest, notes, t, dur, vol = 0.02) {
      notes.forEach(m => {
        const g = ctx.createGain(); g.connect(dest); env(g, t, 0.01, vol, dur);
        osc('sine', mtof(m), t, t + dur + 0.05, g);
        const g2 = ctx.createGain(); g2.connect(dest); env(g2, t, 0.004, vol * 0.4, dur * 0.3);
        osc('triangle', mtof(m) * 2, t, t + dur, g2);
      });
    },
    kick(dest, t, vol = 0.5) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.002, vol, 0.22);
      const o = osc('sine', 150, t, t + 0.25, g); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    },
    snare(dest, t, vol = 0.16, dec = 0.13, tone = 1800) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.002, vol, dec);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = tone; f.Q.value = 0.8; f.connect(g);
      noise(t, dec + 0.02, f);
      const g2 = ctx.createGain(); g2.connect(dest); env(g2, t, 0.002, vol * 0.5, 0.06);
      osc('triangle', 220, t, t + 0.08, g2);
    },
    hat(dest, t, vol = 0.05, dec = 0.035) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.001, vol, dec);
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500; f.connect(g);
      noise(t, dec + 0.02, f);
    },
    shaker(dest, t, vol = 0.03) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.012, vol, 0.05);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 1.2; f.connect(g);
      noise(t, 0.08, f);
    },
  };

  // extra Texan voices -------------------------------------------------------------------
  Object.assign(I, {
    // banjo / twangy guitar: very bright, very short
    twang(dest, m, t, vol = 0.07, dec = 0.28) {
      const g = ctx.createGain(); g.connect(dest); env(g, t, 0.002, vol, dec);
      const f = lp(5200, g, 1.2); f.frequency.setValueAtTime(6200, t); f.frequency.exponentialRampToValueAtTime(1400, t + dec);
      osc('sawtooth', mtof(m), t, t + dec + 0.05, f); osc('square', mtof(m) * 2.005, t, t + dec * 0.5, lp(3500, g), 3);
    },
    // fiddle: slow bow attack, vibrato
    fiddle(dest, m, t, dur, vol = 0.04) {
      const g = ctx.createGain(); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.07);
      g.gain.setValueAtTime(vol * 0.85, t + Math.max(0.08, dur * 0.7)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const f = lp(3000, g, 1.1);
      const o = osc('sawtooth', mtof(m), t, t + dur + 0.03, f, -5); osc('sawtooth', mtof(m), t, t + dur + 0.03, f, 6);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.4; const lg = ctx.createGain(); lg.gain.value = 7;
      lfo.connect(lg).connect(o.detune); lfo.start(t); lfo.stop(t + dur + 0.03);
    },
    // lonesome whistle
    whistle(dest, m, t, dur, vol = 0.05) {
      const g = ctx.createGain(); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.12);
      g.gain.setValueAtTime(vol * 0.9, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const o = osc('sine', mtof(m), t, t + dur + 0.03, g);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.8; const lg = ctx.createGain(); lg.gain.value = 9;
      lfo.connect(lg).connect(o.detune); lfo.start(t); lfo.stop(t + dur + 0.03);
    },
  });

  // ---------- tiny seeded RNG so loops repeat identically ----------
  const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ---------- music tracks ----------
  // Each track: bpm, swing (0..0.33), and step(v, i, t, s16) called for every 16th note i. All original.
  const TRACKS = {
    // Front porch honky-tonk shuffle in G for the lobby: twangy strums, walking bass, brushes, fiddle tune
    lobby: {
      bpm: 104, swing: 0.2,
      chords: [[55, 59, 62], [48, 52, 55], [55, 59, 62], [50, 54, 57]], roots: [43, 36, 43, 38],
      walk: [[0, 4, 7, 4], [0, 4, 7, 9], [0, 4, 7, 4], [0, 4, 7, 5]],
      penta: [67, 69, 71, 74, 76, 79, 81],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        if (k % 4 === 0) I.bass(v.out, this.roots[c] + this.walk[c][k / 4], t, s16 * 3.4, 0.13, 'triangle', 800);
        if (k === 4 || k === 12) { ch.forEach((n, j) => I.twang(v.out, n + 12, t + j * 0.01, 0.04, 0.22)); I.snare(v.out, t, 0.03, 0.07, 3200); }
        if (k === 0 || k === 8) I.twang(v.out, ch[0] + 12 - (k === 8 ? 5 : 0), t, 0.05, 0.3);
        if (k % 2 === 0) I.shaker(v.out, t, 0.02);
        // fiddle tune on the G pentatonic, a new phrase every 4 bars, rests every 8th bar
        const phrase = Math.floor(bar / 4) % 2, r = rng(300 + phrase * 71 + (bar % 4) * 13 + k)();
        if ((k === 0 || k === 6 || k === 10) && !(bar % 8 === 7) && r < 0.8) {
          const n = this.penta[Math.floor(r * 9) % this.penta.length];
          I.fiddle(v.out, n, t, s16 * (k === 10 ? 5 : 5.5), 0.03);
        }
      },
    },
    // Bluegrass banjo scamper for the writing screens: G C D G, rolls + oom-pah
    write: {
      bpm: 132, swing: 0,
      chords: [[55, 59, 62, 67], [60, 64, 67, 72], [62, 66, 69, 74], [55, 59, 62, 67]], roots: [43, 48, 50, 43], fifths: [50, 43, 45, 50],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        const roll = [0, 2, 1, 3, 2, 1, 0, 2][k % 8]; // forward-backward banjo roll
        I.twang(v.out, ch[roll] + 12, t, k % 4 === 0 ? 0.05 : 0.032, 0.2);
        if (k % 8 === 0) I.bass(v.out, this.roots[c], t, s16 * 3, 0.14, 'triangle', 900);
        if (k % 8 === 4) I.bass(v.out, this.fifths[c], t, s16 * 3, 0.12, 'triangle', 900);
        if (k % 8 === 4) I.snare(v.out, t, 0.045, 0.06, 3000);
        if (k % 4 === 2) I.hat(v.out, t, 0.02);
        const r = rng(900 + (bar % 8) * 17 + k)();
        const pent = [79, 81, 83, 86, 88];
        if (bar % 8 >= 4 && (k === 0 || k === 4 || k === 8 || k === 12) && r < 0.8) I.fiddle(v.out, pent[Math.floor(r * 7) % 5], t, s16 * 3.6, 0.026);
      },
    },
    // Lonesome whistle spaghetti-western tension for picking (E minor)
    pick: {
      bpm: 96, swing: 0,
      chords: [[52, 55, 59], [52, 55, 59], [48, 52, 55], [47, 51, 54]], roots: [40, 40, 36, 35],
      tune: [[71, null, 74, null, 76, null, 79, 76], [74, null, 71, null, 69, null, 71, null], [72, null, 76, null, 79, null, 76, 72], [71, null, null, null, 66, null, null, null]],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        if (k % 4 === 0) I.bass(v.out, this.roots[c], t, s16 * 3.6, k === 0 ? 0.15 : 0.1, 'triangle', 600);
        // tremolo guitar, picked fast on the beat
        if (k % 2 === 0) I.pluck(v.out, ch[(k / 2) % 3] + 12, t, 0.03, 0.35);
        if (k === 0) I.kick(v.out, t, 0.2);
        if (k === 8) I.snare(v.out, t, 0.04, 0.1, 1500);
        if (k === 12 && bar % 2 === 1) I.snare(v.out, t, 0.03, 0.06, 2000);
        const n = this.tune[c][k / 2];
        if (k % 2 === 0 && n && Math.floor(bar / 4) % 2 === 0) I.whistle(v.out, n, t, s16 * 3.2, 0.04);
        if (bar % 8 === 7 && k === 14) I.bell(v.out, 88, t, 0.03, 1.2);
      },
    },
    // Suspense: faster, pulsing, rising ostinato. Layered over the last seconds of a timer.
    tense: {
      bpm: 150, swing: 0,
      chords: [[48, 51, 55], [48, 51, 55], [44, 48, 51], [43, 47, 50]], roots: [36, 36, 32, 31],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        const lift = Math.min(6, Math.floor(bar / 2));
        I.bass(v.out, this.roots[c], t, s16 * 0.8, k % 4 === 0 ? 0.17 : 0.1, 'sawtooth', 380 + lift * 60);
        if (k % 4 === 0) I.kick(v.out, t, 0.36);
        if (k === 12) I.snare(v.out, t, 0.08, 0.1);
        I.hat(v.out, t, k % 2 ? 0.02 : 0.035, 0.025);
        if (k % 2 === 0) { const o = [0, 1, 2, 1][(k / 2) % 4]; I.chip(v.out, ch[o] + 24 + lift, t, s16 * 1.2, 0.026, 'square', 2200 + lift * 200); }
      },
    },
    // Texas two-step celebration for reveals and scoreboards (D major, brass stabs + mariachi thirds)
    reveal: {
      bpm: 116, swing: 0.12,
      chords: [[62, 66, 69], [55, 59, 62], [57, 61, 64], [62, 66, 69]], roots: [38, 43, 45, 38], fifths: [45, 38, 40, 45],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        if (k === 0) I.bass(v.out, this.roots[c], t, s16 * 3.5, 0.15, 'triangle', 1000);
        if (k === 8) I.bass(v.out, this.fifths[c], t, s16 * 3.5, 0.13, 'triangle', 1000);
        if (k === 0 || k === 8) I.kick(v.out, t, 0.26);
        if (k === 4 || k === 12) I.snare(v.out, t, 0.06, 0.08, 2600);
        if (k % 4 === 2) I.hat(v.out, t, 0.025);
        if (k === 6 || k === 14) I.brass(v.out, ch.map(n => n + 12), t, s16 * 1.4, 0.028, 2600);
        if (k === 0) I.keys(v.out, ch, t, s16 * 8, 0.014);
        // two trumpets in thirds, every other phrase
        if (Math.floor(bar / 4) % 2 === 1 && k % 4 === 0) {
          const line = [[78, 76, 74, 73], [74, 73, 71, 69], [73, 74, 76, 74], [78, 76, 74, 74]][c][k / 4];
          I.brass(v.out, [line, line - 4], t, s16 * 3, 0.026, 2800);
        }
        if (bar % 8 === 0 && k === 0) I.bell(v.out, 86, t, 0.03, 1.2);
      },
    },
    // The Final Cluck: driving A-minor gallop with banjo + drums for the big x3 round
    finale: {
      bpm: 142, swing: 0,
      chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], roots: [45, 41, 36, 43],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        if (k % 2 === 0) I.bass(v.out, this.roots[c] + (k % 4 === 2 ? 12 : 0), t, s16 * 1.7, 0.13, 'triangle', 1000);
        if (k % 4 === 0) I.kick(v.out, t, 0.34);
        if (k === 4 || k === 12) I.snare(v.out, t, 0.09);
        I.hat(v.out, t, k % 2 ? 0.02 : 0.03, 0.03);
        I.twang(v.out, ch[[0, 1, 2, 1][k % 4]] + 12 + (k % 8 >= 4 ? 12 : 0), t, 0.035, 0.18);
        if (k === 0 && bar % 2 === 0) I.brass(v.out, ch.map(n => n + 12), t, s16 * 7, 0.03, 2400);
        const r = rng(2000 + (bar % 8) * 29 + k)();
        if ((k === 6 || k === 14) && r < 0.7) I.fiddle(v.out, [81, 84, 88, 86, 83][Math.floor(r * 7) % 5], t, s16 * 1.8, 0.028);
      },
    },
    // Victory hoedown for the results screen (C major, big brass)
    final: {
      bpm: 120, swing: 0.1,
      chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], roots: [36, 41, 43, 36],
      step(v, i, t, s16) {
        const bar = Math.floor(i / 16), k = i % 16, c = bar % 4, ch = this.chords[c];
        if (k % 4 === 0) I.bass(v.out, this.roots[c] + (k % 8 === 4 ? 7 : 0), t, s16 * 3.5, 0.15, 'triangle', 1000);
        if (k % 4 === 0) I.kick(v.out, t, 0.3);
        if (k === 4 || k === 12) { I.snare(v.out, t, 0.07, 0.09, 2400); }
        if (k % 2 === 0) I.hat(v.out, t, k % 4 === 0 ? 0.03 : 0.02);
        if (k === 0 || k === 6 || k === 10) I.brass(v.out, ch.map(n => n + 12), t, s16 * (k === 0 ? 4 : 2), 0.03, 2800);
        if (k % 4 === 2) I.twang(v.out, ch[1] + 12, t, 0.035, 0.2);
        const arp = [0, 1, 2, 1, 2, 1, 0, 1][(k / 2) | 0];
        if (k % 2 === 0 && bar % 4 >= 2) I.bell(v.out, ch[arp % 3] + 24, t, 0.03, 0.5);
        if (k === 0 && bar % 4 === 0) I.fiddle(v.out, ch[2] + 24, t, s16 * 8, 0.03);
      },
    },
  };

  // ---------- scheduler with crossfading voices ----------
  const voices = []; // { name, track, out, i, next, stopAt }
  let timerId = null;
  function startScheduler() { if (timerId) return; timerId = setInterval(tick, 25); }
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const t0 = now(), ahead = 0.14;
    for (let n = voices.length - 1; n >= 0; n--) {
      const v = voices[n];
      if (v.stopAt && t0 > v.stopAt) { try { v.out.disconnect(); } catch { /* ignore */ } voices.splice(n, 1); continue; }
      const s16 = 60 / v.track.bpm / 4;
      if (v.next < t0 - 0.05) v.next = t0 + 0.03; // tab was asleep: skip instead of piling up
      while (v.next < t0 + ahead && (!v.stopAt || v.next < v.stopAt)) {
        const swing = (v.i % 4 === 2) ? v.track.swing * s16 * 2 : 0;
        if (musicOn()) { try { v.track.step(v, v.i, v.next + swing, s16); } catch { /* never let music break the game */ } }
        v.i++; v.next += s16;
      }
    }
  }
  const timed = new Set(['write', 'pick', 'finale']);
  function currentName() { return timed.has(wanted) && tense ? 'tense' : wanted; }
  function syncTrack() {
    if (!ctx) return;
    const name = currentName();
    const live = voices.find(v => !v.stopAt);
    if (live && live.name === name) return;
    const t = now();
    const fade = (name === 'tense' || live?.name === 'tense') ? 0.7 : 1.4;
    if (live) {
      live.stopAt = t + fade + 0.05;
      live.out.gain.cancelScheduledValues(t); live.out.gain.setValueAtTime(live.out.gain.value, t);
      live.out.gain.linearRampToValueAtTime(0.0001, t + fade);
    }
    if (!name) { emit(); return; }
    const out = ctx.createGain(); out.connect(musicBus);
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(1, t + fade);
    voices.push({ name, track: TRACKS[name], out, i: 0, next: t + 0.06, stopAt: 0 });
    emit();
  }

  // ---------- sfx ----------
  function sfxReady() { if (!settings.sfx) return false; if (!ac()) return false; lastSfx = now(); return true; }
  function tone(freq, dur, { type = 'sine', vol = 0.15, slide = 0, delay = 0, dest } = {}) {
    const t = now() + delay; const g = ctx.createGain(); g.connect(dest || sfxBus);
    env(g, t, 0.008, vol, dur);
    const o = osc(type, freq, t, t + dur + 0.03, g);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  }
  function crow(delay = 0, vol = 0.11) {
    // synthesized rooster: four syllables, "cock-a-doodle-doooo"
    let t = now() + delay;
    const syl = [[620, 980, 0.11], [720, 1050, 0.1], [820, 1180, 0.14], [1250, 760, 0.55]];
    syl.forEach(([f0, f1, d], idx) => {
      const g = ctx.createGain(); g.connect(sfxBus);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
      g.gain.setValueAtTime(vol * 0.9, t + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 2.5; bp.connect(g);
      const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 2900; bp2.Q.value = 4; bp2.connect(g);
      const o = osc('sawtooth', f0, t, t + d + 0.02, bp); o.connect(bp2);
      if (idx === 3) { o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 1.08, t + d * 0.25); o.frequency.exponentialRampToValueAtTime(f1, t + d); }
      else o.frequency.exponentialRampToValueAtTime(f1, t + d);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 28; const lg = ctx.createGain(); lg.gain.value = idx === 3 ? 40 : 20;
      lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + d + 0.02);
      t += d + 0.03;
    });
  }
  function cluck(delay = 0, vol = 0.1) { // a short, silly "bwuk"
    const t = now() + delay; const g = ctx.createGain(); g.connect(sfxBus);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 3; f.connect(g);
    const o = osc('sawtooth', 380, t, t + 0.15, f); o.frequency.exponentialRampToValueAtTime(190, t + 0.12);
  }
  function drumroll(dur = 1.1, delay = 0) {
    const t0 = now() + delay;
    for (let x = 0; x < dur; x += 0.032) I.snare(sfxBus, t0 + x, 0.03 + 0.11 * (x / dur), 0.06, 1900);
  }
  function tada(delay = 0) {
    const t = now() + delay;
    I.brass(sfxBus, [70, 74, 77], t, 0.13, 0.09, 3200);
    I.brass(sfxBus, [70, 74, 77, 82], t + 0.16, 0.9, 0.1, 3400);
    I.kick(sfxBus, t + 0.16, 0.5);
    const g = ctx.createGain(); g.connect(sfxBus); env(g, t + 0.16, 0.004, 0.07, 1.3);
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000; f.connect(g); noise(t + 0.16, 1.4, f);
  }
  const FX = {
    tap() { tone(520, 0.07, { type: 'triangle', vol: 0.1, slide: 120 }); },
    lock() { tone(440, 0.09, { type: 'triangle', vol: 0.12 }); tone(660, 0.14, { type: 'triangle', vol: 0.12, delay: 0.08 }); I.bell(sfxBus, 96, now() + 0.12, 0.04, 0.5); },
    err() { tone(200, 0.18, { type: 'sawtooth', vol: 0.1, slide: -60 }); },
    tick(left = 5) {
      if (left <= 3) { tone(1900, 0.06, { type: 'square', vol: 0.07 }); tone(950, 0.08, { type: 'triangle', vol: 0.1 }); } else tone(1500, 0.05, { type: 'square', vol: 0.05 });
    },
    start() { // game start fanfare
      duck(0.3, 1.6); const t = now();
      [[60, 0], [64, 0.11], [67, 0.22]].forEach(([m, d]) => I.brass(sfxBus, [m, m + 12], t + d, 0.1, 0.08, 3000));
      I.brass(sfxBus, [60, 64, 67, 72], t + 0.36, 0.85, 0.1, 3400);
      for (let x = 0; x < 0.34; x += 0.035) I.snare(sfxBus, t + x, 0.03 + x * 0.2, 0.05);
      I.kick(sfxBus, t + 0.36, 0.5); I.snare(sfxBus, t + 0.36, 0.14, 0.2); crow(0.5, 0.08);
    },
    flip() { // page-turn whoosh
      const t = now(); const g = ctx.createGain(); g.connect(sfxBus);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4; bp.connect(g);
      bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(3200, t + 0.3); noise(t, 0.36, bp);
      I.bell(sfxBus, 84, t + 0.28, 0.04, 0.4);
    },
    lie() { tone(330, 0.12, { type: 'square', vol: 0.07, slide: -120 }); tone(260, 0.2, { type: 'square', vol: 0.06, delay: 0.1, slide: -110 }); cluck(0.02, 0.06); },
    truth() { duck(0.4, 1.4); [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.14, delay: i * 0.1 })); crow(0.45, 0.1); },
    fooled() { tone(700, 0.1, { type: 'triangle', vol: 0.1 }); tone(900, 0.14, { type: 'triangle', vol: 0.1, delay: 0.08 }); },
    like() { tone(880, 0.08, { type: 'sine', vol: 0.12 }); tone(1320, 0.12, { type: 'sine', vol: 0.12, delay: 0.06 }); },
    win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.28, { type: 'triangle', vol: 0.13, delay: i * 0.12 })); },
    join() { I.bell(sfxBus, 88, now(), 0.12, 0.6); I.bell(sfxBus, 91, now() + 0.09, 0.12, 0.8); },
    leave() { I.bell(sfxBus, 91, now(), 0.1, 0.5); I.bell(sfxBus, 84, now() + 0.11, 0.1, 0.7); },
    cluck() { cluck(0, 0.1); cluck(0.16, 0.08); },
    crow() { crow(0, 0.12); },
    streak() { [0, 3, 7, 12].forEach((s, i) => { tone(mtof(72 + s), 0.12, { type: 'square', vol: 0.06, delay: i * 0.06 }); }); I.bell(sfxBus, 96, now() + 0.26, 0.06, 0.6); },
    sharp() { tone(1200, 0.07, { type: 'sine', vol: 0.1 }); tone(1800, 0.2, { type: 'sine', vol: 0.12, delay: 0.07 }); I.bell(sfxBus, 100, now() + 0.1, 0.06, 0.8); },
    double() { duck(0.35, 1.5); I.brass(sfxBus, [67, 71, 74], now(), 0.12, 0.08, 3000); I.brass(sfxBus, [72, 76, 79, 84], now() + 0.14, 0.7, 0.09, 3300); I.kick(sfxBus, now() + 0.14, 0.4); },
    twin() { duck(0.3, 2); const t = now(); drumroll(0.9); I.brass(sfxBus, [57, 60, 64, 69], t + 0.95, 1.0, 0.1, 3300); I.kick(sfxBus, t + 0.95, 0.5); crow(1.0, 0.1); },
    quick() { const t = now(); for (let x = 0; x < 0.3; x += 0.05) I.hat(sfxBus, t + x, 0.06, 0.03); I.snare(sfxBus, t + 0.32, 0.12, 0.1); I.brass(sfxBus, [72, 79], t + 0.34, 0.25, 0.07, 3000); },
    drumroll() { duck(0.3, 1.6); drumroll(1.05); },
    tada() { duck(0.3, 1.6); tada(0); },
    timesUp() { // buzzer + rooster
      duck(0.25, 1.6); const t = now(); const g = ctx.createGain(); g.connect(sfxBus);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.01); g.gain.setValueAtTime(0.1, t + 0.32); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      const f = lp(1300, g); osc('sawtooth', 110, t, t + 0.45, f); osc('sawtooth', 116.5, t, t + 0.45, f); osc('square', 55, t, t + 0.45, f);
      crow(0.45);
    },
  };

  // ---------- narrator (pre-recorded clips decoded through the same AudioContext) ----------
  let manifest = null, loadingManifest = null, speakingUntil = 0, speakingPri = 0, lastClip = null;
  const buffers = new Map(), lastByEvent = new Map();
  const log = { said: [] };
  function loadManifest() {
    if (manifest) return Promise.resolve(manifest);
    if (!loadingManifest) loadingManifest = fetch('/voice/manifest.json').then(r => r.json()).then(m => (manifest = m)).catch(() => (manifest = { clips: [] }));
    return loadingManifest;
  }
  function clipBuffer(clip) {
    if (!buffers.has(clip.id)) {
      buffers.set(clip.id, fetch('/voice/' + clip.file).then(r => r.arrayBuffer())
        .then(ab => new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); }))
        .catch(() => { buffers.delete(clip.id); return null; }));
    }
    return buffers.get(clip.id);
  }
  function preloadVoice() { if (!ctx) return; loadManifest().then(m => m.clips.forEach(c => clipBuffer(c))); }
  /** Say a line for an event ("write", "fooledAll"...). Skips (never queues) if the narrator is busy with something at least as important. */
  async function say(event, { priority = 1, force = false } = {}) {
    if (!voiceOn() || !ac() || ctx.state !== 'running') return 0;
    if (!force && now() < speakingUntil && priority <= speakingPri) return 0;
    const m = await loadManifest();
    const options = m.clips.filter(c => c.event === event);
    if (!options.length) return 0;
    let idx = Math.floor(Math.random() * options.length);
    if (options.length > 1 && idx === lastByEvent.get(event)) idx = (idx + 1) % options.length;
    lastByEvent.set(event, idx);
    const clip = options[idx];
    const buf = await clipBuffer(clip);
    if (!buf || !ctx || ctx.state !== 'running' || !voiceOn()) return 0;
    if (!force && now() < speakingUntil && priority <= speakingPri) return 0;
    const t = now() + 0.04;
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(voiceBus); src.start(t);
    speakingUntil = t + buf.duration + 0.15; speakingPri = priority; lastClip = clip.id;
    log.said.push(clip.id); if (log.said.length > 40) log.said.shift();
    duck(0.28, buf.duration + 0.1);
    if (api.onSay) { try { api.onSay(clip.text, buf.duration, clip.id); } catch { /* ignore */ } }
    emit();
    return buf.duration;
  }

  const api = {
    // ----- state + controls -----
    get muted() { return !settings.sfx && !settings.music && !settings.voice; },
    state() { return { ...settings, running: !!ctx && ctx.state === 'running', track: currentName(), voices: voices.length, musicOn: musicOn(), voiceOn: voiceOn(), speaking: !!ctx && now() < speakingUntil, lastClip, policy: { ...policy } }; },
    onChange(fn) { listeners.add(fn); },
    unlock() { onGesture(); },
    _debug: { ctx: () => ctx, master: () => master, said: () => log.said.slice() },
    level() { // RMS of the final mix, for tests/visual meters
      if (!meter) return 0; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a);
      let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i] * a[i]; return Math.sqrt(sum / a.length);
    },
    setPolicy(p) { Object.assign(policy, p); applyMusicVol(0.4); applyVoiceVol(); syncTrack(); emit(); },
    setMusic(on) { settings.music = !!on; save(); applyMusicVol(0.6); emit(); },
    setSfx(on) { settings.sfx = !!on; save(); applySfxVol(); emit(); if (on) api.play('tap'); },
    setVoice(on) { settings.voice = !!on; save(); applyVoiceVol(); emit(); },
    setPhoneMusic(on) { settings.phoneMusic = !!on; save(); applyMusicVol(0.6); applyVoiceVol(); syncTrack(); emit(); },
    setMusicVol(v) { settings.musicVol = Math.min(1, Math.max(0, +v)); if (settings.musicVol > 0 && !settings.music) settings.music = true; save(); applyMusicVol(0.15); emit(); },
    setSfxVol(v) { settings.sfxVol = Math.min(1, Math.max(0, +v)); if (settings.sfxVol > 0 && !settings.sfx) settings.sfx = true; save(); applySfxVol(); emit(); },
    setVoiceVol(v) { settings.voiceVol = Math.min(1, Math.max(0, +v)); if (settings.voiceVol > 0 && !settings.voice) settings.voice = true; save(); applyVoiceVol(); emit(); },
    // old API used by the app: a single on/off for everything
    isOn() { return !api.muted; },
    set(v) { v = !!v; settings.music = v; settings.sfx = v; settings.voice = v; save(); applyMusicVol(); applySfxVol(); applyVoiceVol(); emit(); if (v) onGesture(); },
    // ----- music + voice -----
    music(name) { if (name && !TRACKS[name]) return; wanted = name || null; if (!timed.has(wanted)) tense = false; syncTrack(); },
    tension(on) { on = !!on; if (on === tense) return; tense = on; syncTrack(); },
    say,
    // ----- sfx -----
    play(name, arg) {
      try {
        if (!FX[name]) return;
        const gap = ctx ? now() - lastSfx : 9;
        if ((name === 'tap' || name === 'tick') && gap < 0.04) return;
        if (!sfxReady()) return;
        FX[name](arg);
      } catch { /* sound must never break the game */ }
    },
  };

  // ---------- unlocking (autoplay rules + iOS quirks) ----------
  // iOS routes Web Audio through the "ambient" audio session, so the ringer/silent switch mutes it
  // completely (music AND sfx). Asking for the "playback" session (Safari 16.4+) and keeping a
  // silent <audio> element playing (older iOS) moves the page to the media channel, which ignores
  // the switch, the same way YouTube/Spotify web do.
  function setSession() { try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { /* ignore */ } }
  let silentEl = null;
  function silentWavURL() { // 0.5 s of 8 kHz mono silence, built here so there is no extra file
    const n = 4000, b = new ArrayBuffer(44 + n), d = new DataView(b), w = (o, str) => { for (let i = 0; i < str.length; i++) d.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true);
    for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function keepSilentTrack() {
    if (!isIOS || document.hidden || !(settings.music || settings.sfx)) return;
    try {
      if (!silentEl) {
        silentEl = document.createElement('audio');
        silentEl.setAttribute('playsinline', ''); silentEl.setAttribute('webkit-playsinline', ''); silentEl.setAttribute('x-webkit-airplay', 'deny');
        silentEl.preload = 'auto'; silentEl.loop = true; silentEl.src = silentWavURL();
      }
      if (silentEl.paused) { const p = silentEl.play(); if (p && p.catch) p.catch(() => {}); }
    } catch { /* ignore */ }
  }
  // a zero-length buffer started inside the gesture fully "unlocks" older WebKit
  let primed = false;
  function prime() {
    if (primed || !ctx) return;
    try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); primed = true; } catch { /* ignore */ }
  }
  // Every user gesture (not just the first) re-unlocks: on phones the first touch is often a
  // pointerdown/touchstart, which does NOT count as a gesture for audio, and after switching apps
  // (e.g. to text someone the room link) iOS leaves the context suspended/interrupted until the
  // next real gesture. Cheap when everything is already running.
  function onGesture() {
    setSession();
    ac(); prime(); keepSilentTrack(); if (ctx && !manifest) preloadVoice();
    if (ctx && ctx.state === 'running') { syncTrack(); }
  }
  ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown'].forEach(ev => window.addEventListener(ev, onGesture, { capture: true, passive: true }));
  setSession();
  function onVisible() {
    if (document.hidden) {
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
      if (silentEl && !silentEl.paused) { try { silentEl.pause(); } catch { /* ignore */ } }
    } else { wake(); keepSilentTrack(); }
  }
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', () => { if (!document.hidden) { wake(); keepSilentTrack(); } });
  window.addEventListener('focus', () => wake());
  return api;
})();
