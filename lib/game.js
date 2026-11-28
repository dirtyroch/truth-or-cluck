'use strict';
const { normalize } = require('./text');
const { tooClose } = require('./text');

const POINTS = { truth: 500, fooled: 250, like: 100 };
const FINAL_MULT = 2;

function shuffle(a, rnd = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const keyOf = (t) => normalize(t) || String(t || '').trim().toLowerCase();

/** Score multiplier for question index `idx` (0-based) in a game of `total` questions. */
function multiplier(idx, total) { return idx === total - 1 && total > 1 ? FINAL_MULT : 1; }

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
function scoreRound(options, picks, mult = 1) {
  const pickers = Object.fromEntries(options.map(o => [o.id, []]));
  for (const [pid, oid] of picks) if (pickers[oid]) pickers[oid].push(pid);
  const deltas = {};
  const d = (pid) => (deltas[pid] = deltas[pid] || { truth: 0, fooled: 0, likes: 0 });
  for (const o of options) {
    if (o.kind === 'truth') for (const pid of pickers[o.id]) d(pid).truth += POINTS.truth * mult;
    else if (o.kind === 'lie') for (const a of o.authors) if (pickers[o.id].length) d(a).fooled += POINTS.fooled * mult * pickers[o.id].length;
  }
  return { pickers, deltas };
}

/** Likes are worth a flat bonus to each author and never multiplied. */
function likeBonus(count) { return POINTS.like * count; }

module.exports = { POINTS, FINAL_MULT, multiplier, buildOptions, scoreRound, likeBonus, shuffle };
