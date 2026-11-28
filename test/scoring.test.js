'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOptions, scoreRound, multiplier, POINTS, likeBonus } = require('../lib/game');
const { pickQuestions, BANK } = require('../lib/questions');

const Q = { answer: 'Waco', alts: [], lies: ['Tyler', 'Abilene', 'Amarillo', 'Lubbock'] };

test('options: truth + lies, merged duplicates, padded with house lies to at least 5', () => {
  const o = buildOptions(Q, new Map([['a', 'Dallas'], ['b', ' dallas!'], ['c', 'Austin']]));
  assert.equal(o.length, 5);
  assert.equal(o.filter(x => x.kind === 'truth').length, 1);
  const dallas = o.find(x => x.text.toLowerCase().startsWith('dallas'));
  assert.deepEqual(dallas.authors.sort(), ['a', 'b']);
  assert.equal(o.filter(x => x.kind === 'house').length, 2);
  assert.equal(new Set(o.map(x => x.id)).size, o.length);
});

test('options: nobody wrote anything -> truth plus house lies only', () => {
  const o = buildOptions(Q, new Map());
  assert.equal(o.length, 5);
  assert.deepEqual(o.map(x => x.kind).sort(), ['house', 'house', 'house', 'house', 'truth']);
});

test('options: lots of players means no house lies at all', () => {
  const lies = new Map(['a', 'b', 'c', 'd', 'e', 'f'].map((p, i) => [p, 'lie number ' + 'x'.repeat(i + 1)]));
  const o = buildOptions(Q, lies);
  assert.equal(o.length, 7);
  assert.equal(o.filter(x => x.kind === 'house').length, 0);
});

test('options: a lie equal to the truth is never shown twice', () => {
  const o = buildOptions(Q, new Map([['a', 'waco']]));
  assert.equal(o.filter(x => /waco/i.test(x.text)).length, 1);
});

test('scoring: +500 for the truth, +250 for each player fooled, nothing for house lies', () => {
  const o = [
    { id: 'o1', text: 'Waco', kind: 'truth', authors: [] },
    { id: 'o2', text: 'Austin', kind: 'lie', authors: ['ann'] },
    { id: 'o3', text: 'Tyler', kind: 'house', authors: [] },
    { id: 'o4', text: 'Dallas', kind: 'lie', authors: ['bob'] },
  ];
  const picks = new Map([['ann', 'o1'], ['bob', 'o2'], ['cat', 'o2'], ['dan', 'o3'], ['eve', 'o4']]);
  const { deltas, pickers } = scoreRound(o, picks, 1);
  assert.deepEqual(pickers.o2.sort(), ['bob', 'cat']);
  assert.deepEqual(deltas.ann, { truth: POINTS.truth, fooled: 2 * POINTS.fooled, likes: 0 });
  assert.deepEqual(deltas.bob, { truth: 0, fooled: POINTS.fooled, likes: 0 });
  assert.equal(deltas.cat, undefined);
  assert.equal(deltas.dan, undefined);
  assert.equal(POINTS.truth, 500); assert.equal(POINTS.fooled, 250);
});

test('scoring: shared lies pay every author per player fooled; multiplier applies', () => {
  const o = [
    { id: 'o1', text: 'Waco', kind: 'truth', authors: [] },
    { id: 'o2', text: 'Austin', kind: 'lie', authors: ['a', 'b'] },
  ];
  const { deltas } = scoreRound(o, new Map([['c', 'o2'], ['d', 'o1']]), 2);
  assert.equal(deltas.a.fooled, 500); assert.equal(deltas.b.fooled, 500);
  assert.equal(deltas.d.truth, 1000);
});

test('final round is worth double, earlier rounds are not', () => {
  assert.equal(multiplier(0, 7), 1);
  assert.equal(multiplier(5, 7), 1);
  assert.equal(multiplier(6, 7), 2);
  assert.equal(multiplier(0, 1), 1);
  assert.equal(likeBonus(3), 300);
});

test('question picker: right count, no repeats, no back-to-back categories, bible toggle, remembers used', () => {
  const used = new Set();
  const a = pickQuestions(10, { used });
  assert.equal(a.length, 10);
  assert.equal(new Set(a.map(q => q.id)).size, 10);
  for (let i = 1; i < a.length; i++) assert.notEqual(a[i].cat, a[i - 1].cat);
  const b = pickQuestions(10, { used });
  assert.equal(b.filter(q => a.some(x => x.id === q.id)).length, 0);
  const nb = pickQuestions(30, { bible: false });
  assert.equal(nb.filter(q => q.cat === 'bible').length, 0);
  // exhausting the bank resets the used set instead of failing
  const big = pickQuestions(BANK.length - 1, { used: new Set() });
  assert.ok(big.length >= 100);
});
