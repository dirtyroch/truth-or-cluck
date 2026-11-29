'use strict';
const { normalize } = require('./text');
const { tooClose } = require('./text');

const POINTS = {
  truth: 500, fooled: 250, like: 100,
  streak: 100, streakMax: 300,   // consecutive truths: +100, +200, then +300 a round
  sharp: 150,                    // "Sharp eye": found the truth when at most a third of the room did
  doubleCross: 500,              // Final Cluck: the same lie fooled someone in both halves
  crowdTruth: 100, crowdFooled: 50, // audience: finding the truth / each audience member a lie fools
};
const TWIN_MULT = 3;
const FINAL_MULT = TWIN_MULT;
const HALF = 0.5;                // a house lie ("Lie for me") pays half

function shuffle(a, rnd = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const keyOf = (t) => normalize(t) || String(t || '').trim().toLowerCase();

/**
 * The shape of a game of `rounds` rounds: act 1 is worth x1, act 2 x2 and the last round is the two-question
 * "Final Cluck" worth x3. One mid-game round is a timed-down "Quickdraw" (rounds >= 7).
 * Returns one entry per round: { no, mult, act, kind: 'normal'|'quick'|'twin' }.
 */
function planRounds(rounds) {
  const n = Math.max(2, rounds | 0);
  const act2 = Math.floor(n / 2) + 1; // first round of act 2
  const quick = n >= 7 ? Math.floor(n / 2) : -1;
  return Array.from({ length: n }, (_, i) => {
    const no = i + 1;
    if (no === n) return { no, mult: TWIN_MULT, act: 3, kind: 'twin' };
    return { no, mult: no >= act2 ? 2 : 1, act: no >= act2 ? 2 : 1, kind: no === quick ? 'quick' : 'normal' };
  });
}

/** Back-compat helper: multiplier of the last of `total` single questions is the final multiplier. */
function multiplier(idx, total) { return idx === total - 1 && total > 1 ? FINAL_MULT : 1; }

/** Bonus for a run of `n` truths in a row (0 for the first one). */
function streakBonus(n) { return n >= 2 ? Math.min(POINTS.streakMax, (n - 1) * POINTS.streak) : 0; }

/** Sharp eye: at least 3 players, and no more than a third of them found the truth. */
function isSharp(finders, participants) { return participants >= 3 && finders >= 1 && finders * 3 <= participants; }

/**
 * Build the shuffled list of choices shown on the pick screen.
 * - identical lies from different players merge into one card with several authors
 * - house lies pad the list so there are always at least `minOptions` cards
 * @param {{answer:string, alts:string[], lies:string[]}} q
 * @param {Map<string,string>} lies  playerId -> lie text
 */
function buildOptions(q, lies, { rnd = Math.random, minOptions = 5 } = {}) {
  const byKey = new Map();
  for (const [pid, text] of lies) {
    if (!text) continue;
    const k = keyOf(text);
    if (tooClose(text, q.answer, q.alts)) continue; // can't happen via the server, but never let a lie equal the truth
    if (byKey.has(k)) byKey.get(k).authors.push(pid);
    else byKey.set(k, { text, kind: 'lie', authors: [pid] });
  }
  const opts = [...byKey.values()];
  const have = new Set(byKey.keys());
  have.add(keyOf(q.answer));
  for (const h of shuffle(q.lies, rnd)) {
    if (opts.length + 1 >= minOptions) break;
    const k = keyOf(h);
    if (have.has(k)) continue;
    // skip a house lie that looks too much like a player's lie
    if (opts.some(o => tooClose(h, o.text))) continue;
    have.add(k);
    opts.push({ text: h, kind: 'house', authors: [] });
  }
  opts.push({ text: q.answer, kind: 'truth', authors: [] });
  return shuffle(opts, rnd).map((o, i) => ({ id: 'o' + (i + 1), ...o }));
}

/**
 * Pure scoring. `picks` maps playerId -> optionId.
 * Returns per-option pickers and per-player deltas.
 */
function scoreRound(options, picks, mult = 1, half = new Set()) {
  const pickers = Object.fromEntries(options.map(o => [o.id, []]));
  for (const [pid, oid] of picks) if (pickers[oid]) pickers[oid].push(pid);
  const deltas = {};
  const d = (pid) => (deltas[pid] = deltas[pid] || { truth: 0, fooled: 0, likes: 0 });
  for (const o of options) {
    if (o.kind === 'truth') for (const pid of pickers[o.id]) d(pid).truth += POINTS.truth * mult;
    else if (o.kind === 'lie') for (const a of o.authors) if (pickers[o.id].length) d(a).fooled += Math.round(POINTS.fooled * mult * pickers[o.id].length * (half.has(a) ? HALF : 1));
  }
  return { pickers, deltas };
}

/** Likes are worth a flat bonus to each author and never multiplied. */
function likeBonus(count) { return POINTS.like * count; }

module.exports = { POINTS, FINAL_MULT, TWIN_MULT, HALF, planRounds, streakBonus, isSharp, multiplier, buildOptions, scoreRound, likeBonus, shuffle };
