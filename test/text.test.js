'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tooClose, isProfane, normalize } = require('../lib/text');
const { BANK } = require('../lib/questions');

test('too-close: exact, case, punctuation and plurals', () => {
  assert.ok(tooClose('waco', 'Waco'));
  assert.ok(tooClose('  WACO!! ', 'Waco'));
  assert.ok(tooClose('Armadillos', 'armadillo'));
  assert.ok(tooClose('pan-de-campo', 'pan de campo'));
  assert.ok(tooClose('pandecampo', 'pan de campo'));
});

test('too-close: typos and number words', () => {
  assert.ok(tooClose('jalapeno', 'jalapeño'));
  assert.ok(tooClose('jalapenyo', 'jalapeño'));
  assert.ok(tooClose('thirteen', '13'));
  assert.ok(tooClose('13', 'thirteen'));
  assert.ok(tooClose('One hundred sixteen years', '116', []) === false); // different number words are not auto-converted
  assert.ok(tooClose('twelve', '12'));
});

test('too-close: contains the whole truth, or is just part of it', () => {
  assert.ok(tooClose('The Moon landing of 1969', 'Moon landing'));
  assert.ok(tooClose('Gloucester', 'Double Gloucester'));
  assert.ok(tooClose('chili con carne', 'chili'));
  assert.ok(tooClose('Sam Houston', 'Houston'));
});

test('too-close: accepted alternative answers count too', () => {
  assert.ok(tooClose('Orkney', 'Scotland', ['orkney islands', 'orkney']));
  assert.ok(tooClose('45', '38', ['40', '45']));
  assert.ok(tooClose('@', '@', ['at']));
});

test('too-close: genuinely different lies pass', () => {
  assert.equal(tooClose('Austin', 'Waco'), false);
  assert.equal(tooClose('1850', '1845'), false);
  assert.equal(tooClose('cat', 'car'), false);
  assert.equal(tooClose('habanero', 'jalapeño'), false);
  assert.equal(tooClose('the Atlantic Ocean', 'Moon landing'), false);
  assert.equal(tooClose('#', '@', ['at']), false);
});

test('profanity filter catches plain, leet, spaced and stretched words', () => {
  for (const bad of ['shit', 'sh1t', 'f u c k', 'f.u.c.k', 'fuuuuck', 'what the f*ck', 'B!tch', 'a s s', 'damn', 'p0rn']) assert.ok(isProfane(bad), bad);
});

test('profanity filter leaves normal words alone (no Scunthorpe problem)', () => {
  for (const ok of ['Scunthorpe', 'shiitake mushrooms', 'a big bass', 'class', 'assassin', 'Massachusetts', 'peacock', 'rooster', 'cockatoo', 'Dr. Pepper', 'naked mole rat', 'hell', 'grass', 'Essex', 'Cancún 74', 'Cancun', 'Dallas 74', 'Lancaster 74']) assert.equal(isProfane(ok), false, ok);
});

test('question bank: 150+ well-formed questions, house lies never too close to the truth', () => {
  assert.ok(BANK.length >= 150, `only ${BANK.length}`);
  const seen = new Set();
  const cats = {};
  for (const q of BANK) {
    assert.ok(q.text.includes('____'), `no blank: ${q.text}`);
    assert.equal(q.text.split('____').length, 2, `needs exactly one blank: ${q.text}`);
    assert.ok(q.answer && q.answer.length <= 30, `answer: ${q.answer}`);
    assert.ok(q.lies.length >= 4, `needs 4+ house lies: ${q.text}`);
    assert.ok(!seen.has(q.text), `duplicate: ${q.text}`); seen.add(q.text);
    for (const l of q.lies) {
      assert.equal(tooClose(l, q.answer, q.alts), false, `house lie "${l}" too close to "${q.answer}"`);
      assert.equal(isProfane(l), false, `profane house lie ${l}`);
      assert.ok(l.length <= 42, `house lie too long ${l}`);
    }
    assert.equal(new Set(q.lies.map(l => normalize(l) || l)).size, q.lies.length, `dupe house lies in ${q.text}`);
    assert.equal(isProfane(q.text + ' ' + q.answer), false, q.text);
    cats[q.cat] = (cats[q.cat] || 0) + 1;
  }
  for (const c of ['texas', 'bbq', 'animals', 'history', 'bible', 'food', 'sports']) assert.ok(cats[c] >= 10, `${c} has ${cats[c]}`);
});

test('question bank never uses the names of the games we are inspired by', () => {
  const blob = JSON.stringify(BANK).toLowerCase();
  assert.ok(!blob.includes('fibbage') && !blob.includes('jackbox'));
});
