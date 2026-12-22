// Truth or Cluck audio: 100% real recorded CC0 & Public Domain MP3s (music + SFX).
// Zero synthesized Web Audio oscillators, zero ElevenLabs AI voices, zero pop/plop sounds.
window.Sfx = (() => {
  'use strict';
  const KEY = 'tc-audio';
  const settings = (() => {
    const d = { music: true, sfx: true, voice: true, phoneMusic: false, musicVol: 0.45, sfxVol: 0.85, voiceVol: 0.85 };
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

  // Policy set by the room: TV plays music, or host phone when no TV is connected.
  const policy = { music: true, voice: true };
  const musicOn = () => settings.music && (policy.music || settings.phoneMusic);
  const voiceOn = () => settings.voice && (policy.voice || settings.phoneMusic);

  // Real recorded CC0 / Public Domain MP3 assets (see AUDIO-CREDITS.md)
  const MUSIC_FILES = {
    lobby: '/audio/music_lobby.mp3',
    write: '/audio/music_write.mp3',
    pick: '/audio/music_pick.mp3',
    reveal: '/audio/music_reveal.mp3',
    standings: '/audio/music_reveal.mp3',
    final: '/audio/music_final.mp3',
    tense: '/audio/music_tense.mp3',
  };
  const SFX_FILES = {
    tap: '/audio/tap.mp3',
    join: '/audio/join.mp3',
    flip: '/audio/flip.mp3',
    lock: '/audio/lock.mp3',
    tick: '/audio/tick.mp3',
    err: '/audio/err.mp3',
    like: '/audio/like.mp3',
    truth: '/audio/truth.mp3',
    lie: '/audio/lie.mp3',
    fooled: '/audio/fooled.mp3',
    win: '/audio/win.mp3',
    double: '/audio/double.mp3',
    sharp: '/audio/sharp.mp3',
    streak: '/audio/streak.mp3',
    cluck: '/audio/cluck.mp3',
    crow: '/audio/crow.mp3',
  };

  // On-screen Sheriff Cluck speech-bubble quips (replaces paid ElevenLabs narration)
  const QUIPS = {
    welcome: ['Howdy, partners! Step right up to Truth or Cluck!', 'Welcome to the coop! Time to bluff like a Texan.'],
    lobby: ['Grab a buddy or tap + Add Bot so we can get this rodeo rollin\'!'],
    start: ['Saddle up, y\'all! Write a lie so smooth it fools the whole barn!', 'Round 1! Keep a poker face and spin a tall tale!'],
    write: ['Cook up a believable fake — the wilder the truth, the better the bluff.', 'Don\'t overthink it! Make it sound like a real textbook fact.'],
    write2: ['Act 2! Double points on the table — bring out your finest fibs!'],
    quick: ['⚡ Quickdraw round! Half the time, full glory — type fast!'],
    twin: ['🔥 FINAL CLUCK! One lie has to fool folks on BOTH questions for triple points!'],
    pick: ['All shuffled up! Spot the real truth — and watch out for traps!', 'One of these is 100% real. Don\'t fall for your friend\'s tall tale!'],
    pick2: ['Part 2 of the Final Cluck! Same lies, brand-new question — triple points!'],
    crowd: ['The audience is voting too — fool the crowd for bonus points!'],
    fooledAll: ['Clean sweep! Every single player fell for that whopper!'],
    nobody: ['Tough room! Nobody bought it — better luck next round!'],
    most: ['Oof, that lie caught almost the whole table!'],
    sharp: ['🎯 Sharp Eye! Almost nobody spotted that truth!'],
    double: ['💥 DOUBLE CROSS! One lie fooled folks in BOTH halves of the Final Cluck!'],
    streak: ['🔥 Truth streak is heating up! Somebody\'s a human lie detector!'],
    standings: ['Let\'s check the scoreboard — plenty of game left to steal the crown!', 'Tight race in the coop! Who\'s climbing to Top Cluck?'],
    final: ['🏆 That\'s a wrap, folks! Let\'s crown our Top Cluck!'],
    win: ['Give it up for your champion! What a bluffing masterclass!'],
    again: ['Ready for a rematch? Tap Play again or Quick Rematch!'],
  };

  let unlocked = false;
  let wanted = 'lobby'; // home screen plays the lobby loop too (starts on the first tap)
  let tense = false;
  let activeTrack = null;
  let activeEl = null;
  const musicEls = new Map();
  const sfxPools = new Map();
  const lastQuipIdx = new Map();
  let lastSayAt = 0;

  function getMusicEl(name) {
    const src = MUSIC_FILES[name];
    if (!src) return null;
    if (!musicEls.has(name)) {
      const el = new Audio(src);
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.volume = 0;
      musicEls.set(name, el);
    }
    return musicEls.get(name);
  }

  function effectiveTrack() {
    if (!wanted) return null;
    if (tense && (wanted === 'write' || wanted === 'pick')) return 'tense';
    return MUSIC_FILES[wanted] ? wanted : 'lobby';
  }

  function applyMusicState() {
    const target = musicOn() && unlocked && !document.hidden ? effectiveTrack() : null;
    const vol = Math.max(0, Math.min(1, Number(settings.musicVol) || 0)) * 0.85;
    if (activeTrack && activeTrack !== target && activeEl) {
      try { activeEl.pause(); } catch { /* ignore */ }
      activeEl = null;
      activeTrack = null;
    }
    if (!target) {
      if (activeEl) { try { activeEl.pause(); } catch { /* ignore */ } activeEl = null; activeTrack = null; }
      return;
    }
    const el = getMusicEl(target);
    if (!el) return;
    el.volume = vol;
    if (activeTrack !== target || el.paused) {
      activeTrack = target;
      activeEl = el;
      const p = el.play();
      if (p && p.then) {
        p.then(() => { playing = true; emit(); }).catch(() => {
          // iOS refused this attempt (gesture not accepted yet): the element stays paused,
          // and the next tap/touchend/click retries via onGesture.
          playing = false;
        });
      }
    }
  }
  let playing = false;

  function playFile(name, gain = 1) {
    if (!settings.sfx || !SFX_FILES[name]) return;
    if (document.hidden) return;
    let pool = sfxPools.get(name);
    if (!pool) {
      pool = [];
      sfxPools.set(name, pool);
    }
    let el = pool.find(a => a.paused || a.ended);
    if (!el) {
      if (pool.length < 4) {
        el = new Audio(SFX_FILES[name]);
        el.preload = 'auto';
        pool.push(el);
      } else {
        el = pool[0];
        try { el.currentTime = 0; } catch { /* ignore */ }
      }
    } else {
      try { el.currentTime = 0; } catch { /* ignore */ }
    }
    const vol = Math.max(0, Math.min(1, (Number(settings.sfxVol) || 0.85) * gain));
    el.volume = vol;
    const p = el.play();
    if (p && p.catch) p.catch(() => {});
  }

  function setSession() {
    // iOS 16.4+: play through the silent switch like a media app, so music is heard with the ringer off.
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { /* ignore */ }
  }

  function unlock() {
    setSession();
    if (!unlocked) {
      unlocked = true;
      emit();
    }
    applyMusicState();
    // If the browser refused play() on this gesture, the element stays paused; later taps retry below.
  }

  // Unlock on user interaction. iOS Safari grants media playback on touchend/click (pointerdown/touchstart
  // alone are not always accepted), so listen to all of them and retry on EVERY gesture while music
  // should be playing but the element is paused.
  const onGesture = () => {
    if (!unlocked) { unlock(); return; }
    if (musicOn() && !document.hidden) {
      const t = effectiveTrack();
      const el = t && getMusicEl(t);
      if (!el || el.paused || activeTrack !== t) applyMusicState();
    }
  };
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach(ev =>
    window.addEventListener(ev, onGesture, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setSession(); applyMusicState(); });
  window.addEventListener('pageshow', () => { if (!document.hidden && unlocked) applyMusicState(); });
  setSession();

  const api = {
    onSay: null,
    get muted() { return !settings.music && !settings.sfx && !settings.voice; },
    state() {
      return {
        ...settings,
        policy: { ...policy },
        running: unlocked,
        track: activeTrack,
      };
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    unlock,
    setPolicy(p) {
      if (p && typeof p.music === 'boolean') policy.music = p.music;
      if (p && typeof p.voice === 'boolean') policy.voice = p.voice;
      applyMusicState();
      emit();
    },
    music(name) {
      wanted = name || null;
      applyMusicState();
    },
    tension(on) {
      const next = !!on;
      if (tense === next) return;
      tense = next;
      applyMusicState();
    },
    play(name, arg) {
      if (!name) return;
      const gain = name === 'tick' && typeof arg === 'number' ? Math.min(1, 0.55 + (6 - arg) * 0.09) : 1;
      playFile(name, gain);
    },
    say(event, opts = {}) {
      // Quips are on-screen text bubbles now, so every phone shows them; the recorded cue follows the speaker policy.
      if (!settings.voice) return;
      const lines = QUIPS[event];
      if (!lines || !lines.length) return;
      const now = Date.now();
      if (!opts.force && now - lastSayAt < 1800) return;
      lastSayAt = now;
      const prev = lastQuipIdx.get(event) ?? -1;
      const idx = (prev + 1) % lines.length;
      lastQuipIdx.set(event, idx);
      const text = lines[idx];
      if (unlocked && settings.sfx && voiceOn()) {
        const cue = (event === 'twin' || event === 'double' || event === 'final') ? 'sharp' : 'cluck';
        playFile(cue, Math.max(0.2, Math.min(0.65, Number(settings.voiceVol) || 0.5)));
      }
      if (typeof api.onSay === 'function') {
        api.onSay(text, Math.max(3200, Math.min(5800, 1800 + text.length * 45)));
      }
    },
    setMusic(v) { settings.music = !!v; save(); applyMusicState(); emit(); },
    setSfx(v) { settings.sfx = !!v; save(); emit(); },
    setVoice(v) { settings.voice = !!v; save(); emit(); },
    setPhoneMusic(v) { settings.phoneMusic = !!v; save(); applyMusicState(); emit(); },
    setMusicVol(v) { settings.musicVol = Math.max(0, Math.min(1, Number(v))); save(); applyMusicState(); emit(); },
    setSfxVol(v) { settings.sfxVol = Math.max(0, Math.min(1, Number(v))); save(); emit(); },
    setVoiceVol(v) { settings.voiceVol = Math.max(0, Math.min(1, Number(v))); save(); emit(); },
  };
  return api;
})();
