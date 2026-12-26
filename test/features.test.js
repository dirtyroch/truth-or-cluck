'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, Client, lobby, sleep } = require('./helpers');
const { BANK } = require('../lib/questions');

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

test('Final Cluck: one regular question, write then pick then reveal, worth triple, with no double-cross bonus', async (t) => {
  await withServer(t, SLOW, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    const seen = [];
    for (let i = 0; i < 4; i++) {
      await round(cs, { choose: wrongAnswer });
      seen.push(cs[0].state.round.text);
      await cs[0].phase('standings');
    }
    // the Final Cluck opens on the write screen with ONE question
    await Promise.all(cs.map(c => c.until(st => st.phase === 'write' && st.round.no === 5)));
    const w = cs[0].state.round;
    assert.equal(w.kind, 'final'); assert.equal(w.mult, 3); assert.equal(w.idx, 4); assert.equal(w.total, 5);
    assert.equal(w.twin, undefined); assert.equal(w.part, undefined);
    assert.ok(BANK.some(q => q.text === w.text), 'final question comes from the bank');
    assert.ok(!seen.includes(w.text), 'final question is not a repeat');
    assert.equal(w.duration, 8000); // full normal write time, not a Quickdraw
    await round(cs, { lie: (c) => 'zebra ' + c.name, choose: (c, o, a) => c.name === 'Ava' ? rightAnswer(c, o, a) : o.find(x => x.text === 'zebra Ava') });
    await Promise.all(cs.map(c => c.phase('standings')));
    const st = cs[0].state.round;
    assert.equal(st.deltas[cs[0].playerId].truth, 1500);          // 500 x3
    assert.equal(st.deltas[cs[0].playerId].fooled, 250 * 3 * 2);   // Ben and Cy fell for Ava's lie, at x3
    assert.equal(st.deltas[cs[0].playerId].double, undefined);
    // straight to the results: no second half
    await cs[0].phase('final', 10000);
    assert.equal(cs[0].state.final.total, 5);
    assert.equal(cs[0].state.final.awards.doubleCross, undefined);
  });
});

test('Quickdraw timers: two-thirds of normal (a little longer than the old half), still clearly shorter', async (t) => {
  await withServer(t, { write: 60000, pick: 30000, grace: 60000 }, async (s, track) => {
    const cs = await lobby(s.url, 2); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 7 });
    await cs[0].emit('start');
    const seen = [];
    for (let i = 0; i < 3; i++) {
      await Promise.all(cs.map(c => c.phase('write')));
      const w = cs[0].state.round;
      let pickDur = null;
      for (const c of cs) assert.ok((await c.emit('lie', { text: 'zebra ' + i + ' ' + c.name, idx: i })).ok);
      await Promise.all(cs.map(c => c.phase('pick')));
      pickDur = cs[0].state.round.duration;
      seen.push({ no: w.no, kind: w.kind, write: w.duration, pick: pickDur });
      for (const c of cs) { const o = c.state.round.options.find(x => !x.mine); await c.emit('pick', { optionId: o.id }); }
      await cs[0].phase('standings');
    }
    assert.deepEqual(seen.map(x => x.kind), ['normal', 'normal', 'quick']);
    assert.deepEqual(seen.slice(0, 2).map(x => [x.write, x.pick]), [[60000, 30000], [60000, 30000]]);
    assert.deepEqual([seen[2].write, seen[2].pick], [40000, 20000]); // was 30000 / 15000 at half time
    assert.ok(seen[2].write > 30000 && seen[2].write < 60000);
    assert.ok(seen[2].pick > 15000 && seen[2].pick < 30000);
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

test('final screen carries streak/sharp stats and awards, with no double-cross award', async (t) => {
  await withServer(t, { write: 250, pick: 200, stage: 30, stageQuiet: 20, revealHold: 20, standings: 40, grace: 30 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    await cs[0].phase('final', 15000);
    const f = cs[0].state.final;
    assert.ok(f.ranking.every(r => r.stats && 'bestStreak' in r.stats && 'sharp' in r.stats));
    assert.ok('hotStreak' in f.awards && 'sharpEye' in f.awards);
    assert.ok(!('doubleCross' in f.awards));
    assert.ok(f.ranking.every(r => !('doubles' in r.stats)));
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
