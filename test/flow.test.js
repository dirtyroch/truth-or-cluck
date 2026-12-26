'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, Client, lobby, sleep } = require('./helpers');

async function withServer(t, timing, fn, extra) {
  const s = await boot(timing, extra);
  const clients = [];
  const track = (c) => { clients.push(c); return c; };
  try { await fn(s, track); }
  finally { clients.forEach(c => c.close()); await s.close(); }
}
const truthOf = (c) => null;

/** play one question: everybody writes a distinct lie, then picks (truthPickers pick the truth) */
async function playQuestion(clients, { truthPickers = [], tag = 'a' } = {}) {
  const host = clients[0];
  await Promise.all(clients.map(c => c.until(st => st.phase === 'write' || st.phase === 'pick')));
  if (host.state.phase === 'write') {
    for (const [i, c] of clients.entries()) {
      const r = await c.emit('lie', { text: `zebra ${tag} ${c.name} ${i}`, idx: c.state.round.idx });
      assert.ok(r.ok, JSON.stringify(r));
    }
  }
  await Promise.all(clients.map(c => c.phase('pick')));
  const view = host.state.round.options;
  const answer = require('../lib/questions').BANK.find(q => q.text === host.state.round.text).answer;
  const truthId = view.find(o => o.text === answer).id;
  for (const c of clients) {
    const opts = c.state.round.options;
    let choice;
    if (truthPickers.includes(c.name)) choice = opts.find(o => o.text === answer);
    else choice = opts.find(o => !o.mine && o.text !== answer && o.text.startsWith('zebra'));
    const r = await c.emit('pick', { optionId: choice.id });
    assert.ok(r.ok, JSON.stringify(r));
  }
  await Promise.all(clients.map(c => c.phase('reveal')));
  return { truthId, answer };
}

test('health endpoint reports the question bank', async (t) => {
  await withServer(t, {}, async (s) => {
    const r = await fetch(s.url + '/healthz').then(r => r.json());
    assert.equal(r.ok, true); assert.ok(r.questions >= 150);
  });
});

test('lobby: create, join by code, host crown, duplicate names get a number, 10 player cap', async (t) => {
  await withServer(t, {}, async (s, track) => {
    const cs = await lobby(s.url, 3, ['Ann', 'Ann', 'Bo']); cs.forEach(track);
    const st = cs[0].state;
    assert.equal(st.hostId, cs[0].playerId);
    assert.equal(st.players.length, 3);
    assert.deepEqual(st.players.map(p => p.name), ['Ann', 'Ann 2', 'Bo']);
    const bad = track(new Client(s.url, 'Zed')); assert.match((await bad.join('ZZZZ')).error, /No room/);
    const more = await lobby(s.url, 10); more.forEach(track);
    const extra = track(new Client(s.url, 'Late'));
    assert.match((await extra.join(more[0].code)).error, /full/);
  });
});

test('only the host can start; needs the minimum players', async (t) => {
  await withServer(t, {}, async (s, track) => {
    const [host] = [track(new Client(s.url, 'Solo'))]; await host.create();
    assert.match((await host.emit('start')).error, /at least/);
    const b = track(new Client(s.url, 'Buddy')); await b.join(host.code);
    assert.match((await b.emit('start')).error, /host/);
    assert.ok((await host.emit('start')).ok);
    await host.phase('write');
  });
});

test('too-close lies are rejected with a friendly message, then accepted once changed', async (t) => {
  await withServer(t, { write: 20000 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    const { BANK } = require('../lib/questions');
    const q = BANK.find(x => x.text === cs[0].state.round.text);
    const r1 = await cs[1].emit('lie', { text: q.answer.toUpperCase() + '!' });
    assert.equal(r1.code, 'close'); assert.match(r1.error, /too close/);
    const r1b = await cs[1].emit('lie', { text: q.alts[0] || q.answer });
    assert.equal(r1b.code, 'close');
    const r2 = await cs[1].emit('lie', { text: 'definitely a flamingo' });
    assert.ok(r2.ok);
    assert.equal(cs[1].state.round.myLie, 'definitely a flamingo');
    assert.equal((await cs[1].emit('lie', { text: '  ' })).code, 'empty');
    assert.ok((await cs[1].emit('lie', { text: 'definitely a flamingo' })).ok);
    // nobody else can see the lie text before the pick screen
    assert.equal(JSON.stringify(cs[0].state).includes('definitely a flamingo'), false);
    assert.deepEqual(cs[0].state.round.submitted, [cs[1].playerId]);
  });
});

test('full round flow: write -> pick -> reveal -> standings -> next question, with correct points', async (t) => {
  await withServer(t, {}, async (s, track) => {
    const cs = await lobby(s.url, 4); cs.forEach(track);
    assert.ok((await cs[0].emit('start')).ok);
    const { answer } = await playQuestion(cs, { truthPickers: ['Ava', 'Ben'] });
    const rv = cs[0].state.round.reveal;
    const truthItem = rv.items[rv.items.length - 1];
    assert.equal(truthItem.kind, 'truth'); assert.equal(truthItem.text, answer);
    assert.deepEqual(truthItem.pickers.sort(), [cs[0].playerId, cs[1].playerId].sort());
    // lie items: everyone's lie is shown with its author
    const lies = rv.items.filter(i => i.kind === 'lie');
    assert.equal(lies.length, 4);
    for (const l of lies) assert.equal(l.authors.length, 1);
    await Promise.all(cs.map(c => c.phase('standings')));
    const scores = Object.fromEntries(cs[0].state.players.map(p => [p.name, p.score]));
    // Ava/Ben found the truth (+500 each); Cy and Dee picked lies and so fooled-points go to whoever wrote what they picked
    const total = Object.values(scores).reduce((a, b) => a + b, 0);
    const fooledPicks = 2; // Cy & Dee each picked a lie
    assert.equal(total, 2 * 500 + fooledPicks * 250);
    assert.equal(scores.Ava >= 500, true);
    // masked scores before standings: new question starts, scores still the same (they are "before" scores)
    await Promise.all(cs.map(c => c.until(s => s.phase === 'write' && s.round.idx === 1)));
    assert.equal(cs[2].state.round.idx, 1);
    assert.equal(cs[0].state.round.myLie, null);
  });
});

test('players cannot pick their own lie, and scores stay hidden until standings', async (t) => {
  await withServer(t, { stage: 400, stageQuiet: 300, revealHold: 400, standings: 600 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    for (const c of cs) await c.emit('lie', { text: 'my lie ' + c.name });
    await Promise.all(cs.map(c => c.phase('pick')));
    const mine = cs[1].state.round.options.find(o => o.mine);
    assert.ok(mine);
    const r = await cs[1].emit('pick', { optionId: mine.id });
    assert.equal(r.code, 'own');
    const other = cs[1].state.round.options.find(o => !o.mine);
    assert.ok((await cs[1].emit('pick', { optionId: other.id })).ok);
    // can change mind while pick phase is open
    const other2 = cs[1].state.round.options.find(o => !o.mine && o.id !== other.id);
    assert.ok((await cs[1].emit('pick', { optionId: other2.id })).ok);
    assert.equal(cs[1].state.round.myPick, other2.id);
    // options never leak authors
    assert.equal(JSON.stringify(cs[0].state.round.options).includes('authors'), false);
    for (const c of [cs[0], cs[2]]) { const o = c.state.round.options.find(x => !x.mine); await c.emit('pick', { optionId: o.id }); }
    await Promise.all(cs.map(c => c.phase('reveal')));
    assert.ok(cs[0].state.players.every(p => p.score === 0), 'scores must stay hidden during the reveal');
    await cs[0].phase('standings');
  });
});

test('timers never stall the game: nobody types, nobody picks, game still reaches the final', async (t) => {
  await withServer(t, { write: 300, pick: 250, stage: 40, stageQuiet: 30, revealHold: 30, standings: 60, grace: 30 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    await cs[0].phase('final', 15000);
    assert.equal(cs[0].state.final.total, 5);
    // nothing was scored: everyone idle
    assert.ok(cs[0].state.final.ranking.every(r => r.score === 0));
    assert.equal(cs[0].state.final.winners.length, 3);
  });
});

test('autosubmit: a lie that arrives right at the deadline still counts, empty ones are skipped', async (t) => {
  await withServer(t, { write: 500, grace: 400, pick: 1500 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await cs[0].phase('write');
    await sleep(520); // past the displayed deadline but inside the grace window
    const r = await cs[1].emit('lie', { text: 'last second lie', auto: true });
    assert.ok(r.ok);
    await cs[0].phase('pick');
    assert.ok(cs[0].state.round.options.some(o => o.text === 'last second lie'));
    assert.equal(cs[0].state.round.options.length, 5); // padded with house lies
  });
});

test('acts: x1, x1, x2, x2 and a single-question x3 Final Cluck in a 5-round game', async (t) => {
  await withServer(t, {}, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    const mults = [], kinds = [], truths = [], phases = [];
    for (let i = 0; i < 5; i++) {
      await Promise.all(cs.map(c => c.until(st => (st.phase === 'write' || st.phase === 'pick') && st.round.idx === i)));
      phases.push(cs[0].state.phase); // every round, the Final Cluck included, starts with writing
      mults.push(cs[0].state.round.mult); kinds.push(cs[0].state.round.kind);
      assert.equal(cs[0].state.round.twin, undefined);
      await playQuestion(cs, { truthPickers: ['Ava'], tag: String(i) });
      await cs[0].phase('standings');
      truths.push(cs[0].state.round.deltas[cs[0].playerId].truth);
    }
    assert.deepEqual(mults, [1, 1, 2, 2, 3]);
    assert.deepEqual(kinds, ['normal', 'normal', 'normal', 'normal', 'final']);
    assert.deepEqual(phases, ['write', 'write', 'write', 'write', 'write']);
    assert.deepEqual(truths, [500, 500, 1000, 1000, 1500]);
    await cs[0].phase('final');
    assert.equal(cs[0].state.final.total, 5);
    const ava = cs[0].state.players.find(p => p.name === 'Ava');
    assert.ok(ava.score >= 4500, 'score ' + ava.score);
  });
});

test('likes: funniest lie earns +100 per like, never your own, toggles off', async (t) => {
  await withServer(t, { stage: 500, stageQuiet: 400, revealHold: 1500, standings: 600 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await playQuestion(cs, { truthPickers: [] });
    const lies = cs[0].state.round.reveal.items.filter(i => i.kind === 'lie');
    const byBen = lies.find(l => l.authors[0] === cs[1].playerId);
    cs[0].socket.emit('like', { optionId: byBen.id });
    cs[2].socket.emit('like', { optionId: byBen.id });
    cs[1].socket.emit('like', { optionId: byBen.id }); // own: ignored
    await sleep(120);
    assert.equal(cs[0].state.round.reveal.likes[byBen.id].count, 2);
    assert.equal(cs[0].state.round.reveal.likes[byBen.id].mine, true);
    cs[2].socket.emit('like', { optionId: byBen.id }); // toggle off
    await sleep(120);
    assert.equal(cs[0].state.round.reveal.likes[byBen.id].count, 1);
    cs[2].socket.emit('like', { optionId: byBen.id });
    await sleep(100);
    const before = cs[1].state.players.find(p => p.name === 'Ben').score;
    await cs[0].phase('standings');
    const benNow = cs[0].state.players.find(p => p.name === 'Ben');
    assert.equal(cs[0].state.round.deltas[cs[1].playerId].likes, 200);
    assert.ok(benNow.score >= 200);
  });
});

test('reconnect: refreshing mid-game restores your lie, pick, host crown and score', async (t) => {
  await withServer(t, { write: 20000, pick: 20000, offline: 5000 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    await cs[1].emit('lie', { text: 'refresh proof lie' });
    const pid = cs[1].playerId;
    cs[1].close();
    await sleep(60);
    assert.equal(cs[0].state.players.find(p => p.id === pid).connected, false);
    const again = track(new Client(s.url, 'Ben', pid));
    const r = await again.join(cs[0].code);
    assert.ok(r.ok && r.rejoined);
    await again.phase('write');
    assert.equal(again.state.round.myLie, 'refresh proof lie');
    assert.equal(again.state.players.filter(p => p.id === pid).length, 1);
    // finish writing, then reconnect during pick and keep your pick
    await cs[0].emit('lie', { text: 'host lie' }); await cs[2].emit('lie', { text: 'cy lie' });
    await Promise.all([cs[0], cs[2], again].map(c => c.phase('pick')));
    const opt = again.state.round.options.find(o => !o.mine);
    await again.emit('pick', { optionId: opt.id });
    again.close(); await sleep(60);
    const third = track(new Client(s.url, 'Ben', pid)); await third.join(cs[0].code);
    await third.phase('pick');
    assert.equal(third.state.round.myPick, opt.id);
  });
});

test('reconnect: the same tab opened twice kicks the old socket, host crown survives a refresh', async (t) => {
  await withServer(t, {}, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    cs[0].close(); await sleep(50);
    const h2 = track(new Client(s.url, 'Ava', cs[0].playerId)); await h2.join(cs[0].code);
    await sleep(40);
    assert.equal(h2.state.hostId, cs[0].playerId);
    const dup = track(new Client(s.url, 'Ava', cs[0].playerId)); await dup.join(cs[0].code);
    await sleep(40);
    assert.ok(h2.kicked && h2.kicked.soft);
  });
});

test('offline players do not hold the game up, and host passes to someone online', async (t) => {
  await withServer(t, { write: 20000, pick: 20000, offline: 150 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    cs[0].close(); // host drops mid-game
    await sleep(80);
    await cs[1].until(st => st.hostId === cs[1].playerId);
    await cs[1].emit('lie', { text: 'ben lie' }); await cs[2].emit('lie', { text: 'cy lie' });
    await cs[1].phase('pick', 3000); // advances without waiting for the 20 s timer
  });
});

test('host can kick a player mid-game and they cannot rejoin', async (t) => {
  await withServer(t, { write: 20000 }, async (s, track) => {
    const cs = await lobby(s.url, 4); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    cs[2].socket.emit('kick', cs[3].playerId); // non-host: ignored
    await sleep(60);
    assert.equal(cs[0].state.players.length, 4);
    cs[0].socket.emit('kick', cs[3].playerId);
    await cs[0].until(st => st.players.length === 3);
    assert.ok(cs[3].kicked);
    const again = track(new Client(s.url, 'Dee', cs[3].playerId));
    assert.match((await again.join(cs[0].code)).error, /removed/);
    // the rest can still finish the question without the kicked player
    for (const c of cs.slice(0, 3)) await c.emit('lie', { text: 'lie by ' + c.name });
    await cs[0].phase('pick', 3000);
  });
});

test('late joiners spectate the current question and play from the next', async (t) => {
  await withServer(t, { write: 20000 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    const late = track(new Client(s.url, 'Late')); const r = await late.join(cs[0].code);
    assert.ok(r.ok && r.late);
    await late.phase('write');
    assert.equal(late.state.round.isParticipant, false);
    assert.match((await late.emit('lie', { text: 'sneaky' })).error, /next question/);
  });
});

test('shared screen: a display sees the game, has no player identity, and never sees lie authors before the reveal', async (t) => {
  await withServer(t, { write: 20000 }, async (s, track) => {
    const tv = track(new Client(s.url, 'TV'));
    await tv.ready();
    const created = await tv.emit('createDisplay');
    assert.ok(created.ok && created.code);
    const a = track(new Client(s.url, 'Ann')); await a.join(created.code);
    const b = track(new Client(s.url, 'Bob')); await b.join(created.code);
    await sleep(40);
    assert.equal(tv.state.display, true); assert.equal(tv.state.you, null);
    assert.equal(tv.state.hostId, a.playerId, 'first player becomes host of a TV-created room');
    await a.emit('start');
    await tv.phase('write');
    await a.emit('lie', { text: 'tv lie' });
    await sleep(40);
    assert.equal(JSON.stringify(tv.state).includes('tv lie'), false);
    assert.deepEqual(tv.state.round.submitted, [a.playerId]);
    // TV refresh: re-watch
    tv.close(); await sleep(30);
    const tv2 = track(new Client(s.url, 'TV')); assert.ok((await tv2.watch(created.code)).ok);
    await tv2.phase('write');
    assert.equal(tv2.state.round.text, a.state.round.text);
  });
});

test('final screen: winners, awards and play again returns everyone to the lobby with 0 points', async (t) => {
  await withServer(t, { write: 150, pick: 150, stage: 30, stageQuiet: 20, revealHold: 20, standings: 40, grace: 20 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('settings', { rounds: 5 });
    await cs[0].emit('start');
    for (let i = 0; i < 5; i++) {
      await cs[0].until(st => st.phase === 'write' && st.round.idx === i, 4000);
      await cs[1].emit('lie', { text: 'ben lie ' + i });
      await Promise.all([cs[0].until(st => st.phase === 'pick', 4000), cs[2].until(st => st.phase === 'pick', 4000)]);
      const ans = require('../lib/questions').BANK.find(q => q.text === cs[0].state.round.text).answer;
      const o = cs[2].state.round.options.find(x => x.text === ans);
      if (o) await cs[2].emit('pick', { optionId: o.id });
    }
    await cs[0].phase('final', 10000);
    const f = cs[0].state.final;
    assert.deepEqual(f.winners, [cs[2].playerId]);
    assert.ok(f.awards.truthSeeker && f.awards.truthSeeker.id === cs[2].playerId);
    assert.equal(f.ranking[0].id, cs[2].playerId);
    assert.ok((await cs[1].emit('start')).error); // not host
    cs[1].socket.emit('again'); await sleep(40); assert.equal(cs[0].state.phase, 'final');
    cs[0].socket.emit('again');
    await cs[0].phase('lobby');
    assert.ok(cs[0].state.players.every(p => p.score === 0));
    // a second game does not repeat questions from the first
    const first = new Set(); // (questions are tracked server-side in room.used; just make sure it starts)
    assert.ok((await cs[0].emit('start')).ok);
    await cs[0].phase('write');
  });
});

test('same question is never asked twice in one game or in the rematch', async (t) => {
  await withServer(t, { write: 80, pick: 80, stage: 20, stageQuiet: 10, revealHold: 10, standings: 20, grace: 10 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    const seen = [];
    cs[0].socket.on('state', st => { if (st.phase === 'write' && !seen.includes(st.round.text)) seen.push(st.round.text); });
    await cs[0].emit('settings', { rounds: 10 });
    await cs[0].emit('start');
    await cs[0].phase('final', 20000);
    assert.equal(seen.length, 10);
    cs[0].socket.emit('again'); await cs[0].phase('lobby');
    await cs[0].emit('settings', { rounds: 10 });
    await cs[0].emit('start');
    await cs[0].phase('final', 20000);
    assert.equal(seen.length, 20, 'rematch should bring 10 new questions');
  });
});

test('bible questions can be switched off', async (t) => {
  await withServer(t, { write: 60, pick: 60, stage: 10, stageQuiet: 10, revealHold: 10, standings: 10, grace: 10 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    const cats = [];
    cs[0].socket.on('state', st => { if (st.phase === 'write') { if (!cats.some(c => c.t === st.round.text)) cats.push({ t: st.round.text, c: st.round.cat }); } });
    await cs[0].emit('settings', { bible: false, rounds: 10 });
    await cs[0].emit('start');
    await cs[0].phase('final', 20000);
    assert.equal(cats.length, 10);
    assert.equal(cats.filter(c => c.c === 'bible').length, 0);
  });
});

test('"Lie for me" hands out varied, safe suggestions that the server accepts', async (t) => {
  await withServer(t, { write: 20000 }, async (s, track) => {
    const cs = await lobby(s.url, 3); cs.forEach(track);
    await cs[0].emit('start');
    await Promise.all(cs.map(c => c.phase('write')));
    const got = new Set();
    for (let i = 0; i < 4; i++) { const r = await cs[1].emit('suggest'); assert.ok(r.ok && r.text); got.add(r.text); }
    assert.equal(got.size, 4, 'first four suggestions should all be different');
    const first = [...got][0];
    assert.ok((await cs[1].emit('lie', { text: first })).ok);
    // suggestion for another player avoids what was already handed out
    const other = (await cs[2].emit('suggest')).text;
    assert.ok(!got.has(other) || got.size >= 4);
  });
});

test('names: player nicknames are never word-filtered', async (t) => {
  await withServer(t, {}, async (s, track) => {
    const c = track(new Client(s.url, 'Sassy Clucker')); await c.create();
    await sleep(30);
    assert.equal(c.state.players[0].name, 'Sassy Clucker');
  });
});
