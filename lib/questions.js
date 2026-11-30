'use strict';
// Original question bank for Truth or Cluck. Every fact is true, written in our own words, and cites a source.
// The data lives in lib/bank/<category>.js as rows of:
//   [text with one ____, answer, accepted alternatives, house lies, source, evidence keywords]
// `source` is a Wikipedia article title (https://en.wikipedia.org/wiki/<title>) or a full URL. `evidence` is a
// "|"-separated keyword list that scripts/verify-facts.js looks for next to the answer on the live source page.
// "House lies" power the "Lie for me" button and pad the pick screen when few players are in the room.
const fs = require('fs');
const path = require('path');

const CATEGORIES = {
  texas: { label: 'Texas', icon: '🤠' },
  bbq: { label: 'BBQ', icon: '🔥' },
  food: { label: 'Food', icon: '🍔' },
  animals: { label: 'Animals', icon: '🦎' },
  history: { label: 'History', icon: '📜' },
  science: { label: 'Science', icon: '🔬' },
  sports: { label: 'Sports', icon: '🏈' },
  world: { label: 'World', icon: '🌎' },
  bible: { label: 'Bible', icon: '📖' },
};

const urlFor = (src) => (/^https?:\/\//.test(src) ? src : 'https://en.wikipedia.org/wiki/' + src);

function loadRows() {
  const dir = path.join(__dirname, 'bank');
  const out = [];
  for (const cat of Object.keys(CATEGORIES)) {
    const f = path.join(dir, cat + '.js');
    if (!fs.existsSync(f)) continue;
    require(f).forEach(([text, answer, alts, lies, src, ev, kind], i) => out.push({ cat, text, answer, alts, lies, src, ev, kind: kind || null, n: i + 1 }));
  }
  return out;
}
const ROWS = loadRows();
const BANK = ROWS.map((q, i) => ({ id: i + 1, ...q, url: urlFor(q.src) }));
/** the full bank including source fields, for the verifier and tests */
function loadBank({ raw = false } = {}) { return raw ? BANK.map(q => ({ ...q })) : BANK; }

function shuffle(a, rnd = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/**
 * Choose `n` questions with category variety: never the same category twice in a row,
 * skip anything in `used` (a Set of ids) until the bank runs dry, optionally leave the Bible out.
 */
function pickQuestions(n, { bible = true, used = new Set(), rnd = Math.random } = {}) {
  let pool = BANK.filter(q => bible || q.cat !== 'bible');
  let fresh = pool.filter(q => !used.has(q.id));
  if (fresh.length < n) { used.clear(); fresh = pool; }
  fresh = shuffle(fresh, rnd);
  const out = [];
  while (out.length < n && fresh.length) {
    const last = out.length ? out[out.length - 1].cat : null;
    let k = fresh.findIndex(q => q.cat !== last);
    if (k < 0) k = 0;
    out.push(fresh.splice(k, 1)[0]);
  }
  out.forEach(q => used.add(q.id));
  return out;
}

module.exports = { BANK, CATEGORIES, pickQuestions, loadBank, urlFor };
