'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { BANK, CATEGORIES, pickQuestions } = require('./lib/questions');
const { tooClose, cleanLine, cleanName, normalize } = require('./lib/text');
const { POINTS, HALF, planRounds, streakBonus, isSharp, buildOptions, scoreRound, likeBonus, shuffle } = require('./lib/game');

const MAX_PLAYERS = 10;
const MAX_AUDIENCE = 40;
const AVATAR_EMOJI = ['🐔', '🐓', '🐣', '🐷', '🐮', '🐴', '🦆', '🐑', '🐐', '🦃', '🐶', '🐱', '🦊', '🐸', '🐼', '🐙', '🦄', '🐢'];

// Picture-book character avatars (ids). Old emoji avatars from saved profiles are mapped to a character.
const AVATAR_IDS = ['rex', 'rooster', 'bear', 'fox', 'frog', 'cat', 'puppy', 'owl', 'penguin', 'pig', 'sheep', 'ghost'];
const LEGACY_AVATARS = {
  '\u{1F996}': 'rex', '\u{1F995}': 'rex', '\u{1F409}': 'rex', '\u{1F432}': 'rex', '\u{1F30B}': 'rex',
  '\u{1F414}': 'rooster', '\u{1F413}': 'rooster', '\u{1F423}': 'rooster', '\u{1F983}': 'rooster',
  '\u{1F43B}': 'bear', '\u{1F43C}': 'bear', '\u{1F428}': 'bear',
  '\u{1F98A}': 'fox', '\u{1F405}': 'fox', '\u{1F981}': 'fox',
  '\u{1F438}': 'frog', '\u{1F40A}': 'frog', '\u{1F422}': 'frog', '\u{1F98E}': 'frog', '\u{1F335}': 'frog',
  '\u{1F431}': 'cat', '\u{1F408}': 'cat',
  '\u{1F436}': 'puppy', '\u{1F415}': 'puppy', '\u{1F920}': 'puppy',
  '\u{1F989}': 'owl',
  '\u{1F427}': 'penguin', '\u{1F433}': 'penguin', '\u{1F40B}': 'penguin', '\u{1F419}': 'penguin',
  '\u{1F437}': 'pig', '\u{1F416}': 'pig', '\u{1F355}': 'pig',
  '\u{1F411}': 'sheep', '\u{1F410}': 'sheep', '\u{1F42E}': 'sheep', '\u{1F434}': 'sheep', '\u{1F984}': 'sheep', '\u{1F369}': 'sheep',
  '\u{1F47B}': 'ghost', '\u{1F47D}': 'ghost', '\u{1F916}': 'ghost',
};
function normalizeAvatar(e, fallback = AVATAR_IDS[0]) {
  if (typeof e !== 'string') return fallback;
  if (AVATAR_IDS.includes(e)) return e;
  const bare = e.replace(/\uFE0F|\uFE0E/g, '');
  return LEGACY_AVATARS[e] || LEGACY_AVATARS[bare] || fallback;
}
const AVATAR_COLORS = ['#ff6b5b', '#ffb238', '#ffe066', '#5ad1a7', '#4cc9f0', '#7b8cff', '#c77dff', '#ff7eb6', '#9bdb4d', '#f4a261'];
const CODE_CHARS = 'BCDFGHJKLMNPQRSTVWXZ';
const ROUND_CHOICES = [5, 7, 10];
const PACES = [0.75, 1, 1.5];
const QUICK_SPEED = 2 / 3;            // Quickdraw: two-thirds of the normal timers (was half)
const REACTIONS = ['😂', '😱', '👏', '🔥', '🐔'];
const LIE_MAX = 42;
const BOT_ROSTER = [
  { name: 'Deputy Cluck', emoji: '🐓', color: '#ffb238' },
  { name: 'Slick Rick', emoji: '🦊', color: '#ff6b5b' },
  { name: 'Barnaby', emoji: '🐮', color: '#5ad1a7' },
  { name: 'Biscuit', emoji: '🐷', color: '#ff7eb6' },
  { name: 'Cactus Jack', emoji: '🐴', color: '#4cc9f0' },
  { name: 'Sassy Hen', emoji: '🐔', color: '#ffe066' },
  { name: 'Duke', emoji: '🐶', color: '#7b8cff' },
  { name: 'Puddles', emoji: '🦆', color: '#9bdb4d' },
  { name: 'Tumbleweed', emoji: '🐐', color: '#f4a261' },
];
const BOT_FALLBACK_LIES = ['a giant tumbleweed', 'three raccoons', 'deep-fried pickles', 'an angry armadillo', 'a 10-gallon hat', 'pure brisket smoke', 'two-steppin\' frogs', 'sweet iced tea'];

function defaultTiming() {
  const s = Number(process.env.TIME_SCALE || 1);
  return {
    write: 60000 * s, pick: 30000 * s,
    stage: 3400 * s, stageQuiet: 2300 * s, revealHold: 2600 * s,
    standings: 9000 * s, standingsFinal: 0,
    grace: Number(process.env.GRACE_MS || 1800) * Math.min(1, s * 4),
    offline: 5000 * Math.min(1, s * 4), beat: 900 * Math.min(1, s * 4),
  };
}

function createGameServer(opts = {}) {
  const BOOT = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); // changes on every server start
  const T = Object.assign(defaultTiming(), opts.timing || {});
  const MIN_PLAYERS = Number(opts.minPlayers ?? process.env.MIN_PLAYERS ?? 2);
  const rnd = opts.rnd || Math.random;

  const app = express();
  app.disable('x-powered-by');
  const rooms = new Map();
  app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
  app.get(['/health', '/healthz'], (_req, res) => res.json({ ok: true, rooms: rooms.size, questions: BANK.length }));
  const index = (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html'));
  app.get(['/r/:code', '/tv', '/tv/:code'], index);
  app.get('/qr/:code.svg', async (req, res) => {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    const proto = req.get('x-forwarded-proto') || req.protocol;
    const url = `${proto}://${req.get('host')}/r/${code}`;
    try {
      const svg = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#141a2e', light: '#fff8ec' } });
      res.type('image/svg+xml').set('Cache-Control', 'public, max-age=3600').send(svg);
    } catch { res.status(500).end(); }
  });

  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 1e5, pingInterval: 10000, pingTimeout: 15000 });

  // ---------- helpers ----------
  function newCode() {
    let c;
    do { c = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)]).join(''); } while (rooms.has(c));
    return c;
  }
  const connected = (room) => [...room.players.values()].filter(p => p.connected);
  const connectedHumans = (room) => [...room.players.values()].filter(p => p.connected && !p.isBot);
  function makePlayer(data) {
    const id = (data && typeof data.playerId === 'string' && /^[a-z0-9-]{8,40}$/i.test(data.playerId)) ? data.playerId : Math.random().toString(36).slice(2) + Date.now().toString(36);
    const av = (data && data.avatar) || {};
    const name = cleanName(data && data.name) || 'Player';
    return {
      id, name, isBot: false,
      avatar: { emoji: normalizeAvatar(av.emoji), color: AVATAR_COLORS.includes(av.color) ? av.color : AVATAR_COLORS[0] },
      socketId: null, connected: false, dropTimer: null, offlineSince: 0, score: 0,
      streak: 0, stats: { truths: 0, fooled: 0, likes: 0, sharp: 0, bestStreak: 0, halfLies: 0 },
    };
  }
  function makeBot(room) {
    const taken = new Set([...room.players.values()].map(p => p.name.toLowerCase()));
    const pick = BOT_ROSTER.find(b => !taken.has(b.name.toLowerCase())) || BOT_ROSTER[Math.floor(rnd() * BOT_ROSTER.length)];
    let name = pick.name, k = 2;
    while (taken.has(name.toLowerCase())) name = `${pick.name.slice(0, 13)} ${k++}`;
    const id = 'bot_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    return {
      id, name, isBot: true,
      avatar: { emoji: normalizeAvatar(pick.emoji), color: pick.color },
      socketId: null, connected: true, dropTimer: null, offlineSince: 0, score: 0,
      streak: 0, stats: { truths: 0, fooled: 0, likes: 0, sharp: 0, bestStreak: 0, halfLies: 0 },
    };
  }

  function newRoom() {
    const code = newCode();
    const room = {
      code, hostId: null, phase: 'lobby', players: new Map(), audience: new Map(), roster: new Map(), kicked: new Set(),
      sockets: new Map(), // socketId -> playerId | null (null = shared screen)
      settings: { rounds: 7, pace: 1, bible: true },
      used: new Set(), game: null, timers: [], created: Date.now(), lastReact: new Map(),
    };
    rooms.set(code, room);
    return room;
  }

  // ---------- views ----------
  function shownScore(room, p) {
    const r = room.game && room.game.round;
    if (!r || room.phase === 'lobby') return room.phase === 'final' ? p.score : 0;
    if (['write', 'pick', 'reveal'].includes(room.phase)) return r.before[p.id] || 0;
    return p.score;
  }

  function itemsView(r) {
    return r.result.items.map(i => ({ id: i.id, text: i.text, kind: i.kind, authors: i.authors, pickers: i.pickers, crowd: i.crowd || [], fooledAll: i.fooledAll, pts: i.pts, half: !!i.half }));
  }

  function roundView(room, pid) {
    const g = room.game, r = g.round;
    const rv = {
      idx: r.idx, total: g.qs.length, no: r.no, rounds: g.rounds, act: r.act, kind: r.kind, mult: r.mult,
      cat: r.q.cat, catLabel: CATEGORIES[r.q.cat].label, catIcon: CATEGORIES[r.q.cat].icon,
      text: r.q.text, deadline: r.deadline, duration: r.duration, participants: r.participants,
      isParticipant: pid ? r.participants.includes(pid) : false,
    };
    if (room.phase === 'write') {
      rv.submitted = r.participants.filter(id => r.lies.has(id));
      rv.myLie = pid && r.lies.has(pid) ? r.lies.get(pid) : null;
      rv.myHalf = !!(pid && r.half.has(pid));
    } else if (room.phase === 'pick') {
      rv.options = r.options.map(o => ({ id: o.id, text: o.text, mine: !!pid && o.authors.includes(pid) }));
      rv.picked = r.participants.filter(id => r.picks.has(id));
      rv.myPick = pid && r.picks.has(pid) ? r.picks.get(pid) : (pid && r.apicks.has(pid) ? r.apicks.get(pid) : null);
      rv.crowdPicked = r.apicks.size;
    } else if (room.phase === 'reveal' || room.phase === 'standings') {
      const likes = {};
      for (const o of r.options) if (o.kind === 'lie') likes[o.id] = { count: (r.likes.get(o.id) || new Set()).size, mine: !!pid && (r.likes.get(o.id) || new Set()).has(pid) };
      rv.reveal = { startedAt: r.revealStartedAt, stages: r.result.stages, items: itemsView(r), likes, answer: r.q.answer };
      if (room.phase === 'standings') { rv.deltas = r.deltas; rv.crowd = r.crowdDeltas; }
    }
    return rv;
  }

  function awards(room) {
    const ps = [...room.players.values()];
    const top = (key) => { const s = ps.slice().sort((a, b) => b.stats[key] - a.stats[key])[0]; return s && s.stats[key] > 0 ? { id: s.id, count: s.stats[key] } : null; };
    const fun = (room.game.funniest || []).slice().sort((a, b) => b.likes - a.likes)[0];
    return {
      bestLiar: top('fooled'), truthSeeker: top('truths'), crowdFavorite: top('likes'), funniest: fun && fun.likes > 0 ? fun : null,
      hotStreak: top('bestStreak'), sharpEye: top('sharp'),
    };
  }

  function viewFor(room, pid) {
    const aud = pid && room.audience.get(pid);
    const v = {
      now: Date.now(), boot: BOOT, tv: [...room.sockets.values()].some(x => x === null), code: room.code, phase: room.phase, hostId: room.hostId, you: pid || null, display: !pid, audience: !!aud,
      settings: room.settings, minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, roundChoices: ROUND_CHOICES,
      players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, isBot: !!p.isBot, avatar: p.avatar, connected: p.connected, score: shownScore(room, p), prev: room.game && room.game.round ? (room.game.round.before[p.id] || 0) : 0, streak: p.streak || 0 })),
      crowd: { count: [...room.audience.values()].filter(a => a.connected).length, top: [...room.audience.values()].sort((a, b) => b.score - a.score).slice(0, 5).map(a => ({ id: a.id, score: a.score })), you: aud ? aud.score : 0 },
      people: Object.fromEntries([...room.roster.entries()]),
      categories: CATEGORIES,
    };
    if (room.game && room.game.round && ['write', 'pick', 'reveal', 'standings'].includes(room.phase)) v.round = roundView(room, pid);
    if (room.phase === 'final') {
      const ranking = [...room.players.values()].sort((a, b) => b.score - a.score).map(p => ({ id: p.id, score: p.score, stats: p.stats }));
      const best = ranking.length ? ranking[0].score : 0;
      v.final = {
        ranking, winners: ranking.filter(r => r.score === best).map(r => r.id), awards: awards(room), total: room.game.rounds,
        audience: [...room.audience.values()].sort((a, b) => b.score - a.score).slice(0, 5).map(a => ({ id: a.id, score: a.score })),
      };
    }
    return v;
  }

  function emitState(room) {
    for (const [sid, pid] of room.sockets) {
      const s = io.sockets.sockets.get(sid);
      if (s) s.emit('state', viewFor(room, pid));
    }
  }

  // ---------- timers ----------
  function clearTimers(room) { room.timers.forEach(clearTimeout); room.timers = []; }
  function later(room, ms, fn) {
    const game = room.game;
    const t = setTimeout(() => { if (room.game === game) fn(); }, Math.max(0, ms));
    room.timers.push(t);
    return t;
  }

  // ---------- game flow ----------
  const newStats = () => ({ truths: 0, fooled: 0, likes: 0, sharp: 0, bestStreak: 0, halfLies: 0 });

  function startGame(room) {
    for (const p of [...room.players.values()]) if (!p.connected) { room.players.delete(p.id); }
    for (const p of room.players.values()) { p.score = 0; p.streak = 0; p.stats = newStats(); }
    for (const a of room.audience.values()) { a.score = 0; }
    const plan = planRounds(room.settings.rounds);
    // one question per round; the last round is the single-question, triple-points Final Cluck
    const qs = pickQuestions(plan.length, { bible: room.settings.bible, used: room.used, rnd });
    const slots = qs.map((q, i) => ({ q, ...plan[i] }));
    room.game = { qs: slots, rounds: plan.length, idx: -1, round: null, funniest: [] };
    nextQuestion(room);
  }

  function nextQuestion(room) {
    clearTimers(room);
    const g = room.game;
    g.idx++;
    if (g.idx >= g.qs.length) return finish(room);
    const slot = g.qs[g.idx];
    const before = {};
    for (const p of room.players.values()) before[p.id] = p.score;
    const speed = slot.kind === 'quick' ? QUICK_SPEED : 1;
    const dur = Math.round(T.write * room.settings.pace * speed);
    g.round = {
      idx: g.idx, q: slot.q, no: slot.no, act: slot.act, kind: slot.kind, speed, mult: slot.mult,
      participants: [...room.players.keys()],
      lies: new Map(), half: new Set(),
      picks: new Map(), apicks: new Map(), likes: new Map(), suggested: new Map(), suggestedAll: new Set(),
      options: null, before, deltas: {}, crowdDeltas: {}, result: null, revealStartedAt: 0,
      deadline: Date.now() + dur, duration: dur,
    };
    room.phase = 'write';
    emitState(room);
    scheduleBotWrites(room);
    later(room, dur + T.grace, () => endWrite(room));
  }

  function scheduleBotWrites(room) {
    const r = room.game && room.game.round;
    if (!r || room.phase !== 'write') return;
    const bots = r.participants.map(id => room.players.get(id)).filter(p => p && p.isBot);
    if (!bots.length) return;
    const truths = [r.q];
    const used = new Set([...r.lies.values()].map(v => normalize(v) || v.toLowerCase()));
    const delayMax = Math.min(2600, Math.max(80, Math.round(r.duration * 0.08)));
    const delayMin = Math.min(700, Math.max(30, Math.round(delayMax * 0.35)));
    bots.forEach((bot, i) => {
      const delay = delayMin + Math.floor(rnd() * Math.max(1, delayMax - delayMin)) + i * Math.min(250, Math.round(delayMin * 0.4));
      later(room, delay, () => {
        if (room.phase !== 'write' || !room.game || room.game.round !== r || r.lies.has(bot.id)) return;
        const candidates = shuffle([...(r.q.lies || []), ...BOT_FALLBACK_LIES], rnd)
          .map(l => cleanLine(l, LIE_MAX))
          .filter(Boolean)
          .filter(l => !truths.some(t => tooClose(l, t.answer, t.alts)));
        const fresh = candidates.find(l => !used.has(normalize(l) || l.toLowerCase()));
        const chosen = fresh || candidates[0] || 'a mystery cluck';
        used.add(normalize(chosen) || chosen.toLowerCase());
        r.lies.set(bot.id, chosen);
        emitState(room);
        checkProgress(room);
      });
    });
  }

  function scheduleBotPicks(room) {
    const r = room.game && room.game.round;
    if (!r || room.phase !== 'pick') return;
    const bots = r.participants.map(id => room.players.get(id)).filter(p => p && p.isBot);
    if (!bots.length) return;
    const delayMax = Math.min(2200, Math.max(80, Math.round(r.duration * 0.1)));
    const delayMin = Math.min(600, Math.max(30, Math.round(delayMax * 0.35)));
    bots.forEach((bot, i) => {
      const delay = delayMin + Math.floor(rnd() * Math.max(1, delayMax - delayMin)) + i * Math.min(220, Math.round(delayMin * 0.4));
      later(room, delay, () => {
        if (room.phase !== 'pick' || !room.game || room.game.round !== r || r.picks.has(bot.id)) return;
        const valid = r.options.filter(o => !o.authors.includes(bot.id));
        if (!valid.length) return;
        const truthOpt = valid.find(o => o.kind === 'truth');
        const lieOpts = valid.filter(o => o.kind !== 'truth');
        const humanLies = lieOpts.filter(o => o.authors.some(a => { const p = room.players.get(a); return p && !p.isBot; }));
        let chosen;
        if (truthOpt && (rnd() < 0.44 || !lieOpts.length)) {
          chosen = truthOpt;
        } else if (humanLies.length && rnd() < 0.72) {
          chosen = humanLies[Math.floor(rnd() * humanLies.length)];
        } else {
          chosen = lieOpts[Math.floor(rnd() * lieOpts.length)] || valid[0];
        }
        r.picks.set(bot.id, chosen.id);
        emitState(room);
        checkProgress(room);
      });
    });
  }

  function scheduleBotLikes(room) {
    const r = room.game && room.game.round;
    if (!r || room.phase !== 'reveal') return;
    const bots = r.participants.map(id => room.players.get(id)).filter(p => p && p.isBot);
    const humanLies = r.options.filter(o => o.kind === 'lie' && o.authors.some(a => { const p = room.players.get(a); return p && !p.isBot; }));
    if (!bots.length || !humanLies.length) return;
    bots.forEach((bot, i) => {
      if (rnd() > 0.6) return;
      const delay = Math.min(2400, Math.max(80, Math.round(T.stage * 0.55))) + i * 250;
      later(room, delay, () => {
        if (room.phase !== 'reveal' || !room.game || room.game.round !== r) return;
        const target = humanLies[Math.floor(rnd() * humanLies.length)];
        if (!target || target.authors.includes(bot.id)) return;
        const set = r.likes.get(target.id) || new Set();
        set.add(bot.id);
        r.likes.set(target.id, set);
        emitState(room);
      });
    });
  }

  function endWrite(room) {
    if (room.phase !== 'write') return;
    clearTimers(room);
    startPick(room);
  }

  function startPick(room) {
    const r = room.game.round;
    r.options = buildOptions(r.q, r.lies, { rnd });
    r.beat = false;
    const dur = Math.round(T.pick * room.settings.pace * r.speed);
    r.deadline = Date.now() + dur; r.duration = dur;
    room.phase = 'pick';
    emitState(room);
    scheduleBotPicks(room);
    later(room, dur + T.grace, () => endPick(room));
  }

  function endPick(room) {
    if (room.phase !== 'pick') return;
    clearTimers(room);
    const g = room.game, r = g.round;
    const { pickers, deltas } = scoreRound(r.options, r.picks, r.mult, r.half);
    const crowdPickers = Object.fromEntries(r.options.map(o => [o.id, []]));
    for (const [aid, oid] of r.apicks) if (crowdPickers[oid]) crowdPickers[oid].push(aid);
    const lieItems = r.options.filter(o => o.kind !== 'truth').map(o => ({ ...o, pickers: pickers[o.id], crowd: crowdPickers[o.id] }));
    lieItems.sort((a, b) => a.pickers.length - b.pickers.length || rnd() - 0.5);
    const truth = r.options.find(o => o.kind === 'truth');
    const others = r.participants.length;
    const items = [...lieItems.map(o => {
      const possible = others - o.authors.length;
      const pts = o.kind === 'lie' ? Math.round(POINTS.fooled * r.mult * o.pickers.length * (o.authors.length && o.authors.every(a => r.half.has(a)) ? HALF : 1)) : 0;
      return { ...o, fooledAll: o.kind === 'lie' && possible >= 2 && o.pickers.length >= possible, pts, half: o.kind === 'lie' && o.authors.length > 0 && o.authors.every(a => r.half.has(a)) };
    }), { ...truth, pickers: pickers[truth.id], crowd: crowdPickers[truth.id], fooledAll: false, pts: POINTS.truth * r.mult }];
    const stages = items.map(i => (i.kind === 'truth' || i.pickers.length || i.kind === 'lie') ? T.stage : T.stageQuiet);
    r.result = { items, stages };
    r.deltas = {};
    const D = (pid) => (r.deltas[pid] = r.deltas[pid] || { truth: 0, fooled: 0, likes: 0, streak: 0, sharp: 0, crowd: 0 });
    for (const [pid, d] of Object.entries(deltas)) Object.assign(D(pid), d);

    // streaks and the sharp-eye bonus (only for players who took part in this question)
    const finders = pickers[truth.id].length;
    for (const pid of r.participants) {
      const p = room.players.get(pid); if (!p) continue;
      if (pickers[truth.id].includes(pid)) {
        p.streak = (p.streak || 0) + 1;
        p.stats.bestStreak = Math.max(p.stats.bestStreak, p.streak);
        const sb = streakBonus(p.streak); if (sb) D(pid).streak = sb;
        if (isSharp(finders, others)) { D(pid).sharp = POINTS.sharp; p.stats.sharp++; }
      } else p.streak = 0;
    }
    // audience: each audience member who found the truth scores; each one a lie fools pays its author
    r.crowdDeltas = {};
    for (const o of items) {
      if (!o.crowd || !o.crowd.length) continue;
      for (const aid of o.crowd) {
        const a = room.audience.get(aid); if (!a) continue;
        if (o.kind === 'truth') { a.score += POINTS.crowdTruth; r.crowdDeltas[aid] = (r.crowdDeltas[aid] || 0) + POINTS.crowdTruth; }
        else if (o.kind === 'lie') for (const au of o.authors) { D(au).crowd += POINTS.crowdFooled; }
      }
    }
    // apply
    for (const [pid, d] of Object.entries(r.deltas)) {
      const p = room.players.get(pid); if (!p) continue;
      p.score += d.truth + d.fooled + d.streak + d.sharp + d.crowd;
      if (d.truth) p.stats.truths++;
      p.stats.fooled += Math.round(d.fooled / (POINTS.fooled * r.mult * (r.half.has(pid) ? HALF : 1)));
    }
    r.revealStartedAt = Date.now();
    room.phase = 'reveal';
    emitState(room);
    scheduleBotLikes(room);
    const total = stages.reduce((a, b) => a + b, 0) + T.revealHold;
    later(room, total, () => startStandings(room));
  }

  function startStandings(room) {
    if (room.phase !== 'reveal') return;
    clearTimers(room);
    const g = room.game, r = g.round;
    for (const o of r.options) {
      if (o.kind !== 'lie') continue;
      const n = (r.likes.get(o.id) || new Set()).size;
      if (!n) continue;
      for (const a of o.authors) {
        const p = room.players.get(a);
        r.deltas[a] = r.deltas[a] || { truth: 0, fooled: 0, likes: 0, streak: 0, sharp: 0, crowd: 0 };
        r.deltas[a].likes += likeBonus(n);
        if (p) { p.score += likeBonus(n); p.stats.likes += n; }
      }
      g.funniest.push({ text: o.text, authors: o.authors, likes: n, q: r.idx });
    }
    room.phase = 'standings';
    emitState(room);
    const last = g.idx >= g.qs.length - 1;
    later(room, last ? T.standings * 0.8 : T.standings, () => nextQuestion(room));
  }

  function finish(room) {
    clearTimers(room);
    room.phase = 'final';
    emitState(room);
  }

  /** end a phase early when everyone who is actually around has done their part */
  function checkProgress(room) {
    if (!room.game || !['write', 'pick'].includes(room.phase)) return;
    const r = room.game.round;
    const now = Date.now();
    const present = r.participants.filter(id => { const p = room.players.get(id); return p && (p.connected || now - p.offlineSince < T.offline); });
    if (!present.length) return;
    const done = room.phase === 'write' ? present.every(id => r.lies.has(id)) : present.every(id => r.picks.has(id) || canNotPick(r, id));
    if (!done) return;
    if (r.beat) return;
    const phase = room.phase;
    r.beat = true;
    later(room, T.beat, () => { if (room.phase !== phase) return; if (phase === 'write') endWrite(room); else endPick(room); });
  }
  const canNotPick = (r, id) => r.options.every(o => o.authors.includes(id)); // nothing to choose from

  // ---------- sockets ----------
  io.on('connection', (socket) => {
    socket.emit('hello', { boot: BOOT });
    let room = null; let me = null; let isDisplay = false;

    function attach(r, p) {
      room = r; me = p; isDisplay = !p;
      socket.join(r.code);
      r.sockets.set(socket.id, p ? p.id : null);
      if (p) {
        p.socketId = socket.id; p.connected = true; p.offlineSince = 0;
        if (p.dropTimer) { clearTimeout(p.dropTimer); p.dropTimer = null; }
        r.roster.set(p.id, { name: p.name, avatar: p.avatar });
        fixHost(r);
      }
    }
    function detach() {
      if (!room) return;
      room.sockets.delete(socket.id);
      socket.leave(room.code);
    }

    socket.on('create', (data, ack) => {
      if (typeof ack !== 'function') return;
      const name = cleanName(data && data.name);
      if (!name) return ack({ error: 'Pick a nickname first.' });
      const r = newRoom();
      const p = makePlayer(data);
      r.players.set(p.id, p); r.hostId = p.id;
      attach(r, p);
      ack({ ok: true, code: r.code, you: p.id });
      emitState(r);
    });

    socket.on('createDisplay', (_d, ack) => {
      if (typeof ack !== 'function') return;
      const r = newRoom();
      attach(r, null);
      ack({ ok: true, code: r.code, display: true });
      emitState(r);
    });

    socket.on('watch', (data, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      const code = String(data && data.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) return cb({ error: 'No room with that code.' });
      attach(r, null);
      cb({ ok: true, code, display: true });
      emitState(r);
    });

    socket.on('join', (data, ack) => {
      if (typeof ack !== 'function') return;
      const code = String(data && data.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) return ack({ error: 'No room with that code. Double-check it?' });
      const pid = String(data && data.playerId || '');
      if (pid && r.kicked.has(pid)) return ack({ error: 'The host removed you from this room.' });
      const existingA = pid && r.audience.get(pid);
      if (existingA) {
        attach(r, existingA);
        ack({ ok: true, code, you: existingA.id, rejoined: true, audience: true });
        emitState(r);
        return;
      }
      if (data && data.audience === true) {
        if (r.audience.size >= MAX_AUDIENCE) return ack({ error: 'The audience section is full.' });
        if (!cleanName(data && data.name)) return ack({ error: 'Pick a nickname first.' });
        const a = makePlayer(data); a.aud = true;
        const taken = new Set([...r.players.values(), ...r.audience.values()].map(x => x.name.toLowerCase()));
        let n = a.name, k = 2; while (taken.has(n.toLowerCase())) n = `${a.name.slice(0, 13)} ${k++}`; a.name = n;
        r.audience.set(a.id, a);
        attach(r, a);
        ack({ ok: true, code, you: a.id, audience: true });
        emitState(r);
        return;
      }
      const existing = pid && r.players.get(pid);
      if (existing) {
        if (existing.connected && existing.socketId && existing.socketId !== socket.id) {
          const old = io.sockets.sockets.get(existing.socketId);
          if (old) { old.emit('kicked', { reason: 'You opened this game in another tab.', soft: true }); old.leave(r.code); r.sockets.delete(old.id); }
        }
        if (data.name && r.phase === 'lobby') { const n = cleanName(data.name); if (n) existing.name = n; }
        attach(r, existing);
        if (r.prevHostId === existing.id) { r.hostId = existing.id; r.prevHostId = null; } // refreshing host gets the crown back
        ack({ ok: true, code, you: existing.id, rejoined: true });
        emitState(r);
        if (r.game) checkProgress(r);
        return;
      }
      if (r.players.size >= MAX_PLAYERS) return ack({ error: `Room is full (${MAX_PLAYERS} players max).` });
      const p = makePlayer(data);
      if (!cleanName(data && data.name)) return ack({ error: 'Pick a nickname first.' });
      const names = new Set([...r.players.values()].map(x => x.name.toLowerCase()));
      let n = p.name, k = 2; while (names.has(n.toLowerCase())) n = `${p.name.slice(0, 13)} ${k++}`; p.name = n;
      r.players.set(p.id, p);
      if (!r.hostId || !r.players.get(r.hostId)?.connected) r.hostId = p.id;
      attach(r, p);
      ack({ ok: true, code, you: p.id, late: r.phase !== 'lobby' });
      emitState(r);
    });

    socket.on('settings', (s, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me || room.hostId !== me.id || room.phase !== 'lobby' || !s) return cb({ error: 'Only the host can change settings.' });
      if (ROUND_CHOICES.includes(s.rounds)) room.settings.rounds = s.rounds;
      if (PACES.includes(s.pace)) room.settings.pace = s.pace;
      if (typeof s.bible === 'boolean') room.settings.bible = s.bible;
      cb({ ok: true });
      emitState(room);
    });

    socket.on('addBot', (_d, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me) return cb({ error: 'Not in a room.' });
      if (room.hostId !== me.id) return cb({ error: 'Only the host can add bots.' });
      if (room.phase !== 'lobby') return cb({ error: 'Can only add bots in the lobby.' });
      if (room.players.size >= MAX_PLAYERS) return cb({ error: `Room is full (${MAX_PLAYERS} players max).` });
      const bot = makeBot(room);
      room.players.set(bot.id, bot);
      room.roster.set(bot.id, { name: bot.name, avatar: bot.avatar, isBot: true });
      cb({ ok: true, bot: { id: bot.id, name: bot.name } });
      emitState(room);
    });

    socket.on('kick', (id) => {
      if (!room || !me || room.hostId !== me.id || id === me.id) return;
      const p = room.players.get(id); if (!p) return;
      if (p.socketId) {
        const s = io.sockets.sockets.get(p.socketId);
        if (s) { s.emit('kicked', { reason: 'The host removed you from the room.' }); s.leave(room.code); }
        room.sockets.delete(p.socketId);
      }
      if (!p.isBot) room.kicked.add(id);
      room.players.delete(id);
      if (p.dropTimer) clearTimeout(p.dropTimer);
      const r = room.game && room.game.round;
      if (r && ['write', 'pick'].includes(room.phase)) {
        r.participants = r.participants.filter(x => x !== id);
        if (room.phase === 'write') r.lies.delete(id); else r.picks.delete(id);
      }
      emitState(room);
      checkProgress(room);
    });

    socket.on('start', (_d, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me) return cb({ error: 'Not in a room.' });
      if (room.hostId !== me.id) return cb({ error: 'Only the host can start.' });
      if (room.phase !== 'lobby') return cb({ error: 'Already started.' });
      const n = connected(room).length;
      if (n < MIN_PLAYERS) return cb({ error: `Need at least ${MIN_PLAYERS} players (you have ${n}).` });
      cb({ ok: true });
      startGame(room);
    });

    socket.on('lie', (data, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me || room.phase !== 'write') return cb({ error: 'Not writing right now.' });
      const r = room.game.round;
      if (!r.participants.includes(me.id)) return cb({ error: 'You jump in on the next question!' });
      if (data && typeof data.idx === 'number' && data.idx !== r.idx) return cb({ error: 'That question is over.' });
      const text = cleanLine(data && data.text, LIE_MAX);
      if (!text) return cb({ error: 'Write a lie first!', code: 'empty' });
      const truths = [r.q];
      if (truths.some(t => tooClose(text, t.answer, t.alts))) return cb({ error: 'That\'s too close to the truth! Try a different lie.', code: 'close' });
      r.lies.set(me.id, text);
      // an untouched "Lie for me" suggestion pays half
      const sug = r.suggested.get(me.id);
      if (sug && [...sug].some(l => (normalize(l) || l) === (normalize(text) || text))) r.half.add(me.id); else r.half.delete(me.id);
      cb({ ok: true, text, half: r.half.has(me.id) });
      emitState(room);
      checkProgress(room);
    });

    socket.on('unlie', () => { // "let me edit"
      if (!room || !me || room.phase !== 'write') return;
      const r = room.game.round;
      if (Date.now() > r.deadline) return;
      if (r.lies.delete(me.id)) { r.half.delete(me.id); r.beat = false; emitState(room); }
    });

    socket.on('suggest', (_d, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me || room.phase !== 'write') return cb({ error: 'Not writing right now.' });
      const r = room.game.round;
      if (!r.participants.includes(me.id)) return cb({ error: 'Not in this question.' });
      const mine = r.suggested.get(me.id) || new Set();
      let pool = r.q.lies.filter(l => !mine.has(l) && !r.suggestedAll.has(l));
      if (!pool.length) pool = r.q.lies.filter(l => !mine.has(l));
      if (!pool.length) { mine.clear(); pool = r.q.lies.slice(); }
      const pick = pool[Math.floor(rnd() * pool.length)];
      mine.add(pick); r.suggested.set(me.id, mine); r.suggestedAll.add(pick);
      cb({ ok: true, text: pick });
    });

    socket.on('pick', (data, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me || room.phase !== 'pick') return cb({ error: 'Not picking right now.' });
      const r = room.game.round;
      if (me.aud) { // the audience votes too, on their own scoreboard
        const ao = r.options.find(x => x.id === (data && data.optionId));
        if (!ao) return cb({ error: 'Pick one of the answers.' });
        r.apicks.set(me.id, ao.id); cb({ ok: true }); emitState(room); return;
      }
      if (!r.participants.includes(me.id)) return cb({ error: 'You jump in on the next question!' });
      const o = r.options.find(x => x.id === (data && data.optionId));
      if (!o) return cb({ error: 'Pick one of the answers.' });
      if (o.authors.includes(me.id)) return cb({ error: 'You can\'t pick your own lie!', code: 'own' });
      r.picks.set(me.id, o.id);
      cb({ ok: true });
      emitState(room);
      checkProgress(room);
    });

    socket.on('like', (data) => {
      if (!room || !me || room.phase !== 'reveal') return;
      const r = room.game.round;
      if (!r.participants.includes(me.id) && !me.aud) return;
      const o = r.options.find(x => x.id === (data && data.optionId));
      if (!o || o.kind !== 'lie' || o.authors.includes(me.id)) return;
      const set = r.likes.get(o.id) || new Set();
      if (set.has(me.id)) set.delete(me.id); else set.add(me.id);
      r.likes.set(o.id, set);
      emitState(room);
    });

    socket.on('skip', () => { // host moves things along
      if (!room || !me || room.hostId !== me.id || !room.game) return;
      if (room.phase === 'write') endWrite(room);
      else if (room.phase === 'pick') endPick(room);
      else if (room.phase === 'reveal') startStandings(room);
      else if (room.phase === 'standings') nextQuestion(room);
    });

    socket.on('react', (emoji) => {
      if (!room || typeof emoji !== 'string' || !REACTIONS.includes(emoji)) return;
      const now = Date.now(); const last = room.lastReact.get(socket.id) || 0;
      if (now - last < 200) return; room.lastReact.set(socket.id, now);
      io.to(room.code).emit('react', { emoji, from: me ? me.id : null });
    });

    socket.on('again', () => {
      if (!room || !me || room.hostId !== me.id || room.phase !== 'final') return;
      clearTimers(room);
      room.phase = 'lobby'; room.game = null;
      for (const p of [...room.players.values()]) { if (!p.connected) room.players.delete(p.id); else { p.score = 0; p.streak = 0; } }
      for (const a of room.audience.values()) a.score = 0;
      emitState(room);
    });

    socket.on('rematch', (_d, ack) => {
      const cb = typeof ack === 'function' ? ack : () => {};
      if (!room || !me || room.hostId !== me.id || room.phase !== 'final') return cb({ error: 'Only the host can rematch.' });
      const n = connected(room).length;
      if (n < MIN_PLAYERS) return cb({ error: `Need at least ${MIN_PLAYERS} players.` });
      clearTimers(room);
      cb({ ok: true });
      startGame(room);
    });

    socket.on('leave', () => { if (room && me) dropPlayer(true); else if (room) { detach(); room = null; } });
    socket.on('disconnect', () => {
      if (!room) return;
      room.lastReact.delete(socket.id);
      if (me && me.socketId === socket.id) dropPlayer(false);
      else { room.sockets.delete(socket.id); }
    });

    function dropPlayer(intentional) {
      const r = room, p = me;
      detach();
      room = null; me = null;
      p.connected = false; p.socketId = null; p.offlineSince = Date.now();
      if (p.aud) { emitState(r); return; }
      if (r.phase === 'lobby') {
        const remove = () => { if (!p.connected && r.phase === 'lobby' && r.players.get(p.id) === p) { r.players.delete(p.id); fixHost(r); emitState(r); cleanupMaybe(r); } };
        if (intentional) remove(); else p.dropTimer = setTimeout(remove, 15000); // allow refresh/reconnect
      } else if (intentional) {
        // leaving mid-game: keep their score on the board but stop waiting for them
        p.offlineSince = 1;
      }
      fixHost(r);
      emitState(r);
      if (r.game) setTimeout(() => checkProgress(r), T.offline + 100);
      cleanupMaybe(r);
    }
  });

  function fixHost(r) {
    const host = r.players.get(r.hostId);
    if (host && host.connected && !host.isBot) return;
    const next = connectedHumans(r)[0];
    if (next) { if (host) r.prevHostId = host.id; r.hostId = next.id; } else if (!host) r.hostId = null;
  }
  function cleanupMaybe(r) {
    if (connectedHumans(r).length || [...r.sockets.values()].some(x => x === null)) return;
    setTimeout(() => {
      if (rooms.get(r.code) === r && connectedHumans(r).length === 0 && ![...r.sockets.values()].some(x => x === null)) { clearTimers(r); rooms.delete(r.code); }
    }, Number(opts.cleanupMs ?? 10 * 60 * 1000)).unref?.();
  }

  function listen(port = process.env.PORT || 4848, host = '0.0.0.0') {
    return new Promise(res => server.listen(port, host, () => res(server.address().port)));
  }
  function close() {
    for (const r of rooms.values()) clearTimers(r);
    return new Promise(res => { io.close(() => res()); });
  }
  return { app, server, io, rooms, listen, close, timing: T };
}

if (require.main === module) {
  const g = createGameServer();
  g.listen().then(port => console.log(`Truth or Cluck running on http://localhost:${port}`));
  // be polite on a deploy: tell everyone the coop is restarting so phones can explain it instead of just freezing
  const bye = () => { try { g.io.emit('notice', { restarting: true }); } catch { /* ignore */ } setTimeout(() => process.exit(0), 1200); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
module.exports = { createGameServer, MAX_PLAYERS };
