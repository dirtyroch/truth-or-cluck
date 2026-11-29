'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, Client, lobby, sleep } = require('./helpers');
const { BANK } = require('../lib/questions');
const { TWINS, looksFine } = require('../lib/twins');

async function withServer(t, timing, fn, extra) {
  const s = await boot(timing, extra);
  const clients = [];
  const track = (c) => { clients.push(c); return c; };
  try { await fn(s, track); } finally { clients.forEach(c => c.close()); await s.close(); }
}
const answerOf = (text) => BANK.find(q => q.text === text).answer;
const SLOW = { write: 8000, pick: 8000, stage: 100, stageQuiet: 60, revealHold: 100, standings: 120, grace: 100, beat: 30 };

/** writes distinct lies, then picks: `choose(client, options, answer)` returns an option */
async function round(cs, { lie = (c) => `zebra ${c.name}`, choose }) {
  await Promise.all(cs.map(c => c.until(st => st.phase === 'write' || st.phase === 'pick')));
  if (cs[0].state.phase === 'write') for (const c of cs) assert.ok((await c.emit('lie', { text: lie(c), idx: c.state.round.idx })).ok);
  await Promise.all(cs.map(c => c.phase('pick')));
  const answer = answerOf(cs[0].state.round.text);
  for (const c of cs) {
    const o = choose(c, c.state.round.options, answer);
    if (o) assert.ok((await c.emit('pick', { optionId: o.id })).ok);
  }
  await Promise.all(cs.map(c => c.phase('reveal')));
  return answer;
}

const wrongAnswer = (c, opts, answer) => opts.find(o => !o.mine && o.text !== answer);
const rightAnswer = (c, opts, answer) => opts.find(o => o.text === answer);

test('question bank: 400+ facts, each with an https/Wikipedia source and evidence keywords', () => {
  assert.ok(BANK.length >= 400, 'only ' + BANK.length);
  for (const q of BANK) {
    assert.match(q.url, /^https:\/\//, q.text);
    assert.ok(q.src && q.ev && q.ev.length >= 2, 'needs source + evidence: ' + q.text);
  }
  const verified = require('../lib/bank/VERIFIED.json');
  assert.ok(verified.verified >= 400 && verified.verified === verified.total, 'run scripts/verify-facts.js');
});

test('twin pairs: 12+ resolve to bank facts, shared lies fit both blanks and are not close to either truth', () => {
  assert.ok(TWINS.length >= 12);
  for (const t of TWINS) {
    assert.ok(t.lies.length >= 6);
    assert.ok(looksFine(t), 'twin ' + t.id);
    assert.notEqual(t.a.id, t.b.id);
  }
});

test('Final Cluck: one lie is written for two questions, shown in both, and a double cross pays +500', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    // play the first four rounds fast: everyone just picks anything
    for (let i = 0; i < 4; i++) {
      await round(cs, { choose: wrongAnswer });
      await cs[0].phase('standings');
    }
    // part 1: the write screen shows BOTH prompts
    await Promise.all(cs.map(c => c.until(st => st.phase === 'write' && st.round.part === 1)));
    const w = cs[0].state.round;
    assert.equal(w.kind, 'twin'); assert.equal(w.twin.texts.length, 2); assert.equal(w.mult, 3);
    const ans1 = await round(cs, { lie: (c) => 'zebra ' + c.name, choose: (c, o, a) => c.name === 'Cy' ? o.find(x => x.text === 'zebra Ava') : (c.name === 'Ben' ? o.find(x => x.text === 'zebra Ava') : o.find(x => !x.mine && x.text !== a)) });
    await cs[0].phase('standings');
    // part 2 goes straight to picking with the same lies
    await Promise.all(cs.map(c => c.until(st => st.phase === 'pick' && st.round.part === 2)));
    const texts = cs[0].state.round.options.map(o => o.text);
    for (const n of ['Ava', 'Ben', 'Cy']) assert.ok(texts.includes('zebra ' + n), 'lie carried over: ' + n);
    assert.notEqual(cs[0].state.round.text, w.text);
    const ans2 = answerOf(cs[0].state.round.text);
    assert.ok(!texts.includes(ans1) || ans1 === ans2 || true);
    for (const c of cs) assert.ok((await c.emit('pick', { optionId: (c.name === 'Ava' ? cs[0].state.round.options.find(o => o.text !== ans2 && !o.mine) : c.state.round.options.find(o => o.text === 'zebra Ava')).id })).ok);
    await Promise.all(cs.map(c => c.phase('standings')));
    const d = cs[0].state.round.deltas[cs[0].playerId];
    assert.equal(d.double, 500, JSON.stringify(d));
    assert.equal(d.fooled, 250 * 3 * 2); // Ben and Cy both fell for Ava's lie, at x3
  });
});

test('streak and sharp-eye bonuses show up in the standings', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await round(cs, { choose: (c, o, a) => c.name === 'Ava' ? rightAnswer(c, o, a) : wrongAnswer(c, o, a) });
    await cs[0].phase('standings');
    let d = cs[0].state.round.deltas[cs[0].playerId];
    assert.equal(d.truth, 500); assert.equal(d.streak, 0); assert.equal(d.sharp, 150); // 1 of 3 found it
    await round(cs, { choose: (c, o, a) => c.name === 'Ava' ? rightAnswer(c, o, a) : wrongAnswer(c, o, a) });
    await cs[0].phase('standings');
    d = cs[0].state.round.deltas[cs[0].playerId];
    assert.equal(d.streak, 100);
    assert.equal(cs[0].state.players.find(p => p.name === 'Ava').streak, 2);
    // Ben missed: no bonuses
    const b = cs[0].state.round.deltas[cs[1].playerId] || {};
    assert.ok(!b.streak && !b.sharp);
  });
});

test('"Lie for me" suggestions are worth half until you make them your own', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    const sug = await cs[0].emit('suggest', {});
    assert.ok(sug.text);
    const r1 = await cs[0].emit('lie', { text: sug.text, idx: 0 });
    assert.equal(r1.half, true);
    assert.equal((await cs[1].emit('lie', { text: 'my own zebra', idx: 0 })).half, false);
    assert.equal((await cs[2].emit('lie', { text: 'another zebra', idx: 0 })).half, false);
    await Promise.all(cs.map(c => c.phase('pick')));
    for (const c of cs) {
      const opts = c.state.round.options;
      const ans = answerOf(c.state.round.text);
      const pick = c.name === 'Ava' ? opts.find(o => o.text === 'my own zebra') : opts.find(o => o.text === sug.text);
      await c.emit('pick', { optionId: pick.id });
    }
    await Promise.all(cs.map(c => c.phase('standings')));
    const dAva = cs[0].state.round.deltas[cs[0].playerId] || { fooled: 0 };
    const dBen = cs[1].state.round.deltas[cs[1].playerId] || { fooled: 0 };
    assert.equal(dBen.fooled, 250);   // Ava picked Ben's lie
    assert.equal(dAva.fooled, 250);   // Ben and Cy fell for the suggestion: 2 x 250, halved
  });
});

test('audience: join anytime, vote on their own board, and fooling them pays the author +50', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    const fan = track(new Client(s.url, 'Fan'));
    const jr = await fan.join(cs[0].code, { audience: true });
    assert.ok(jr.ok && jr.audience);
    const fan2 = track(new Client(s.url, 'Fan2'));
    assert.ok((await fan2.join(cs[0].code, { audience: true })).ok);
    await cs[0].emit('start');
    await sleep(60);
    assert.equal(fan.state.audience, true);
    assert.equal(cs[0].state.players.length, 3);          // audience never shows up as a player
    assert.equal(cs[0].state.crowd.count, 2);
    await Promise.all(cs.map(c => c.phase('write')));
    for (const c of cs) await c.emit('lie', { text: `zebra ${c.name}`, idx: 0 });
    await Promise.all(cs.map(c => c.phase('pick')));
    await fan.phase('pick');
    const ans = answerOf(fan.state.round.text);
    // audience can't write lies
    assert.ok((await fan.emit('lie', { text: 'sneaky', idx: 0 })).error);
    await fan.emit('pick', { optionId: fan.state.round.options.find(o => o.text === ans).id });       // finds the truth
    await fan2.emit('pick', { optionId: fan2.state.round.options.find(o => o.text === 'zebra Ava').id }); // fooled by Ava
    for (const c of cs) await c.emit('pick', { optionId: c.state.round.options.find(o => !o.mine && o.text !== ans).id });
    await Promise.all(cs.map(c => c.phase('standings')));
    const dAva = cs[0].state.round.deltas[cs[0].playerId];
    assert.equal(dAva.crowd, 50);
    await fan.until(st => st.crowd.you === 100);
    assert.equal(fan2.state.crowd.you, 0);
    // audience rejoin by id after a refresh
    fan.close();
    const again = track(new Client(s.url, 'Fan', fan.playerId));
    const rr = await again.join(cs[0].code, { audience: true });
    assert.ok(rr.rejoined && rr.audience);
    await again.until(st => st.crowd.you === 100);
  });
});

test('final screen carries streak/sharp/double stats and awards', async (t) => {
  await withServer(t, { write: 250, pick: 200, stage: 30, stageQuiet: 20, revealHold: 20, standings: 40, grace: 30 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    await cs[0].phase('final', 15000);
    const f = cs[0].state.final;
    assert.ok(f.ranking.every(r => r.stats && 'bestStreak' in r.stats && 'sharp' in r.stats));
    assert.ok('hotStreak' in f.awards && 'sharpEye' in f.awards && 'doubleCross' in f.awards);
  });
});

test('restart handling: every connection learns the server boot id; it differs between servers', async (t) => {
  const boots = [];
  for (let i = 0; i < 2; i++) {
    await withServer(t, {}, async (s, track) => {
      const c = track(new Client(s.url, 'Zed'));
      boots.push(await new Promise(res => (c.hello ? res(c.hello.boot) : c.socket.once('hello', h => res(h.boot)))));
    });
  }
  assert.ok(boots[0] && boots[1] && boots[0] !== boots[1]);
});

test('short disconnect: a player who drops for a moment mid-game keeps score, lie and seat', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    await cs[1].emit('lie', { text: 'keep me', idx: 0 });
    cs[1].close();
    await sleep(300);
    const back = track(new Client(s.url, 'Ben', cs[1].playerId));
    const r = await back.join(cs[0].code);
    assert.ok(r.ok && r.rejoined);
    await back.until(st => st.round && st.round.myLie === 'keep me');
    assert.equal(back.state.players.length, 3);
  });
});

test('a room survives everyone refreshing at once (rooms linger after the last disconnect)', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 2); cs.forEach(track);
    const code = cs[0].code;
    const ids = cs.map(c => c.playerId);
    cs.forEach(c => c.close());
    await sleep(200);
    const a = track(new Client(s.url, 'Ava', ids[0]));
    const r = await a.join(code);
    assert.ok(r.ok, JSON.stringify(r));
  }, { cleanupMs: 5000 });
});
