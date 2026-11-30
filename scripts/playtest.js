'use strict';
// Headless multi-client playtest: bots with different habits play full games against a real server over real sockets.
// Usage: node scripts/playtest.js [players=8] [rounds=10]
const { boot, Client, sleep } = require('../test/helpers');
const { BANK } = require('../lib/questions');
const { POINTS } = require('../lib/game');

const N = Number(process.argv[2] || 8);
const ROUNDS = Number(process.argv[3] || 10);
const NAMES = ['Ava', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
const problems = [];
const notes = [];
const bad = (m) => { problems.push(m); console.log('  ✖', m); };
const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];

const HABITS = ['eager', 'eager', 'slow', 'cheeky', 'refresher', 'idle', 'liker', 'eager', 'slow', 'eager'];

(async () => {
  const gs = await boot({ write: 3200, pick: 2400, stage: 160, stageQuiet: 100, revealHold: 150, standings: 220, grace: 150, offline: 500, beat: 60 });
  const bots = [];
  const stats = { lies: 0, tooClose: 0, profane: 0, autos: 0, suggestions: 0, refreshes: 0, likes: 0, questions: 0, truthPicks: 0, idleWrites: 0 };
  const host = new Client(gs.url, NAMES[0]); await host.create(); bots.push({ c: host, habit: HABITS[0] });
  for (let i = 1; i < N; i++) { const c = new Client(gs.url, NAMES[i]); const r = await c.join(host.code); if (!r.ok) bad('join failed ' + r.error); bots.push({ c, habit: HABITS[i] }); }
  const tv = new Client(gs.url, 'TV'); await tv.watch(host.code);
  await sleep(100);
  console.log(`room ${host.code}: ${N} players + TV, habits: ${bots.map(b => b.c.name + ':' + b.habit).join(' ')}`);
  await host.emit('settings', { rounds: ROUNDS });
  const t0 = Date.now();
  await host.emit('start');

  const timeline = [];
  let lastPhase = null, phaseAt = Date.now();
  const seenQ = new Set();
  let maxPhaseMs = 0;
  const log = (c) => c.socket.on('state', (s) => {
    if (c !== host) return;
    const key = s.phase + (s.round ? s.round.idx : '');
    if (key !== lastPhase) { const d = Date.now() - phaseAt; maxPhaseMs = Math.max(maxPhaseMs, d); timeline.push([lastPhase, d]); lastPhase = key; phaseAt = Date.now(); }
  });
  log(host);

  async function playRound(idx) {
    stats.questions++;
    await Promise.all(bots.map(b => b.c.until(s => ((s.phase === 'write' || (s.phase === 'pick' && s.round.part === 2)) && s.round.idx === idx) || s.phase === 'final', 8000).catch(() => bad(`${b.c.name} never saw write ${idx}`))));
    if (host.state.phase === 'final') return;
    const st = host.state; const q = BANK.find(x => x.text === st.round.text);
    if (seenQ.has(q.id)) bad('question repeated: ' + q.text); seenQ.add(q.id);
    const part2 = st.round.part === 2; if (st.round.part) stats.twinParts = (stats.twinParts || 0) + 1;
    // all views agree on the question
    for (const b of bots) if (b.c.state.round && b.c.state.round.text !== st.round.text) bad(`${b.c.name} sees a different question`);
    const writers = part2 ? [] : bots.map(async (b) => {
      const c = b.c;
      if (!c.state.round.isParticipant) { notes.includes('late joiner sat out the question they joined in') || notes.push('late joiner sat out the question they joined in'); return; }
      if (b.habit === 'idle' && Math.random() < 0.5) { stats.idleWrites++; return; }
      if (b.habit === 'slow') await sleep(1800 + rnd(900)); else await sleep(100 + rnd(900));
      if (!c.socket.connected) return;
      if (b.habit === 'cheeky') {
        let r = await c.emit('lie', { text: q.answer, idx }); if (r.code === 'close') stats.tooClose++; else bad('too-close not caught for ' + q.answer);
        r = await c.emit('lie', { text: 'f u c k', idx }); if (r.code === 'profane') stats.profane++; else bad('profanity not caught');
      }
      if (b.habit === 'refresher' && Math.random() < 0.6) {
        c.socket.close(); stats.refreshes++;
        await sleep(150);
        const again = new Client(gs.url, c.name, c.playerId); const r = await again.join(host.code);
        if (!r.ok || !r.rejoined) bad('refresher could not rejoin: ' + JSON.stringify(r));
        b.c = again; log(again);
        await again.phase('write', 3000).catch(() => {});
      }
      const cc = b.c;
      let text;
      if (Math.random() < 0.35) { const r = await cc.emit('suggest'); stats.suggestions++; text = r.text; } else text = pick(q.lies) + (Math.random() < 0.5 ? '' : ' ' + rnd(99));
      const r = await cc.emit('lie', { text, idx, auto: b.habit === 'slow' });
      if (r.ok) stats.lies++; else if (r.code !== 'close' && !/Not writing/.test(r.error || '')) bad(`lie rejected: ${text} → ${r.error}`);
      if (b.habit === 'slow') stats.autos++;
    });
    await Promise.all(writers);
    await Promise.all(bots.map(b => b.c.phase('pick', 6000).catch(() => bad(`${b.c.name} stuck before pick ${idx}`))));
    const opts = host.state.round.options;
    if (opts.length < 5) bad('fewer than 5 options: ' + opts.length);
    if (new Set(opts.map(o => o.text.toLowerCase())).size !== opts.length) bad('duplicate option texts');
    const truthId = opts.find(o => o.text === q.answer).id;
    const pickers = bots.map(async (b) => {
      const c = b.c;
      if (!c.state.round || !c.state.round.isParticipant) return;
      if (b.habit === 'idle' && Math.random() < 0.4) return;
      await sleep(80 + rnd(700));
      if (!c.socket.connected) return;
      const mine = c.state.round && c.state.round.options;
      if (!mine) return;
      const choices = mine.filter(o => !o.mine);
      const o = Math.random() < 0.4 ? choices.find(x => x.id === truthId) : pick(choices);
      const r = await c.emit('pick', { optionId: o.id });
      if (!r.ok) bad('pick failed ' + r.error);
      if (o.id === truthId) stats.truthPicks++;
      // sometimes change mind
      if (Math.random() < 0.2) { const o2 = pick(choices); await c.emit('pick', { optionId: o2.id }); }
    });
    await Promise.all(pickers);
    await Promise.all([...bots.map(b => b.c), tv].map(c => c.phase('reveal', 6000).catch(() => bad(`${c.name} stuck before reveal ${idx}`))));
    // verify the reveal: every point is explained by the breakdown, and the breakdown matches who picked what
    const rv = host.state.round.reveal;
    const truth = rv.items[rv.items.length - 1];
    if (truth.kind !== 'truth') bad('truth not last in reveal');
    const before = Object.fromEntries(host.state.players.map(p => [p.id, p.score]));
    if (bots.some(b => b.habit === 'liker')) {
      const liker = bots.find(b => b.habit === 'liker').c;
      const target = rv.items.find(it => it.kind === 'lie' && !it.authors.includes(liker.playerId));
      if (target) { liker.socket.emit('like', { optionId: target.id }); stats.likes++; }
    }
    await host.phase('standings', 8000).catch(() => bad('stuck in reveal ' + idx));
    const dl = host.state.round.deltas || {};
    for (const p of host.state.players) {
      const d = dl[p.id] || { truth: 0, fooled: 0, likes: 0, streak: 0, sharp: 0, crowd: 0, double: 0 };
      const parts = d.truth + d.fooled + d.likes + d.streak + d.sharp + d.crowd + d.double;
      const gained = p.score - (before[p.id] || 0);
      if (gained !== parts) bad(`q${idx + 1}: ${p.name} gained ${gained} but breakdown sums to ${parts}`);
      if (d.truth > 0 !== truth.pickers.includes(p.id)) bad(`q${idx + 1}: ${p.name} truth points disagree with who found the truth`);
      if (d.streak > 0 && !truth.pickers.includes(p.id)) bad(`q${idx + 1}: ${p.name} got a streak bonus without finding the truth`);
      if (d.fooled > 0 && !rv.items.some(it => it.kind === 'lie' && it.authors.includes(p.id) && it.pickers.length)) bad(`q${idx + 1}: ${p.name} got fool points for a lie nobody picked`);
    }
    const after = Object.fromEntries(host.state.players.map(p => [p.id, p.score]));
    // TV and every phone agree on scores
    await sleep(50);
    for (const b of bots) {
      const mine = Object.fromEntries(b.c.state.players.map(p => [p.id, p.score]));
      for (const id of Object.keys(after)) if (mine[id] !== after[id] && b.c.state.phase === 'standings') bad(`${b.c.name} disagrees on a score`);
    }
  }

  // mid-game events: a late joiner and a kicked player
  const lateJoiner = async () => {
    await sleep(300);
    const late = new Client(gs.url, 'LateLou'); const r = await late.join(host.code);
    if (!r.ok) { notes.push('late join refused: ' + r.error); return; }
    notes.push('late joiner accepted mid-game; isParticipant=' + (late.state && late.state.round && late.state.round.isParticipant));
    bots.push({ c: late, habit: 'eager', late: true });
  };

  for (let i = 0; i <= ROUNDS; i++) { // +1: the Final Cluck is two questions
    if (host.state.phase === 'final') break;
    if (i === 2 && N < 10) await lateJoiner();
    if (i === 4 && N >= 6) { // host kicks the idle player
      const victim = bots.find(b => b.habit === 'idle');
      if (victim) { host.socket.emit('kick', victim.c.playerId); await sleep(120); if (!victim.c.kicked) bad('kicked player never got the kick'); bots.splice(bots.indexOf(victim), 1); notes.push('kicked ' + victim.c.name + ' after Q4'); }
    }
    await playRound(i);
    await Promise.all(bots.map(b => b.c.until(s => s.phase === 'standings' || s.phase === 'final' || s.phase === 'write', 6000).catch(() => {})));
  }
  await host.phase('final', 10000).catch(() => bad('game never reached the final'));
  const f = host.state.final;
  if (!f) bad('no final payload'); else {
    notes.push('winners: ' + f.winners.map(id => host.state.people[id].name).join(', '));
    notes.push('awards: ' + JSON.stringify(Object.fromEntries(Object.entries(f.awards).map(([k, v]) => [k, v && (v.text || host.state.people[v.id].name)]))));
    const sorted = f.ranking.every((r, i, a) => i === 0 || a[i - 1].score >= r.score);
    if (!sorted) bad('final ranking not sorted');
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log('\n=== playtest summary ===');
  console.log(`players ${N}(+late/TV)  questions ${stats.questions}  time ${secs}s  longest phase ${maxPhaseMs}ms`);
  console.log(JSON.stringify(stats));
  notes.forEach(n => console.log(' •', n));
  console.log(problems.length ? `PROBLEMS: ${problems.length}\n` + problems.map(p => ' - ' + p).join('\n') : 'No problems found.');
  bots.forEach(b => b.c.close()); tv.close(); host.close();
  await gs.close();
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('PLAYTEST CRASHED', e); process.exit(2); });
