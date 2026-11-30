'use strict';
// "Final Cluck" twin pairs: two facts with the same kind of answer, so ONE lie can fit both blanks.
// Both facts are ordinary bank rows (so they are sourced and verified like every other fact); a pair only
// adds the shared house lies, which must not be close to either truth. `a` and `b` are unique text fragments.
const { BANK } = require('./questions');
const { tooClose } = require('./text');

const PAIRS = [
  { a: 'An octopus has ____ hearts', b: 'A giraffe has ____ bones in its neck', lies: ['five', 'nine', 'twelve', 'two', 'eleven', 'fifteen'] },
  { a: 'A group of owls is called', b: 'A group of kangaroos is called', lies: ['senate', 'cabinet', 'assembly', 'committee', 'congress', 'jury'] },
  { a: 'A group of jellyfish is called', b: 'A group of flamingos is called', lies: ['shimmer', 'flutter', 'splash', 'blush', 'fiesta', 'parade'] },
  { a: 'A baby echidna is called', b: 'A baby hedgehog is called', lies: ['pinlet', 'quillet', 'squib', 'nubbin', 'spikelet', 'prickle'] },
  { a: 'The Twinkie was invented in 1930', b: 'Instant ramen was invented in 1958', lies: ['Baker', 'Miller', 'Tanaka', 'Smith', 'Reed', 'Brooks'] },
  { a: 'Six Flags Over Texas', b: 'Dr Pepper was invented in 1885', lies: ['Plano', 'Tyler', 'Irving', 'Lubbock', 'Amarillo', 'Abilene'] },
  { a: 'The Texas State Capitol in Austin is taller', b: 'No state has more counties than Texas', lies: ['100', '88', '150', '500', '1,000', '420'] },
  { a: 'Tutankhamun became pharaoh', b: 'Moses was ____ years old when he died', lies: ['40', '25', '13', '100', '30', '75'] },
  { a: 'The Pony Express only ran', b: 'The shortest war in history', lies: ['6', '30', '60', '12', '90', '24'] },
  { a: 'Neptune takes about', b: "Halley's Comet returns", lies: ['29', '84', '10', '50', '200', '120'] },
  { a: 'Pitcher Cy Young', b: 'Lou Gehrig played', lies: ['300', '1,000', '562', '3,000', '750', '1,500'] },
  { a: 'The Hawaiian alphabet has only', b: 'Russia spans', lies: ['5', '7', '26', '9', '17', '20'] },
  { a: 'Zacchaeus climbed', b: 'Rahab hid the two spies', lies: ['oak', 'olive', 'cedar', 'palm', 'barley', 'reeds'], bible: true },
  { a: 'Jonah spent', b: 'the walls of Jericho fell', lies: ['four', 'five', 'ten', 'forty', 'twelve', 'six'], bible: true },
  { a: 'The decisive Battle of San Jacinto', b: 'The International Space Station circles Earth', lies: ['30', '45', '60', '10', '5', '120'] },
];

function find(frag) {
  const m = BANK.filter(q => q.text.includes(frag));
  return m.length === 1 ? m[0] : null;
}

/** pairs resolved to bank rows, e.g. for tests */
const TWINS = PAIRS.map((p, i) => ({ id: i + 1, a: find(p.a), b: find(p.b), lies: p.lies, bible: !!p.bible })).filter(t => t.a && t.b);

/** choose a pair not yet used; optionally without Bible content */
function pickTwin({ bible = true, used = new Set(), rnd = Math.random } = {}) {
  let pool = TWINS.filter(t => (bible || !t.bible) && !used.has('twin' + t.id));
  if (!pool.length) pool = TWINS.filter(t => bible || !t.bible);
  const t = pool[Math.floor(rnd() * pool.length)];
  used.add('twin' + t.id);
  // randomise which fact comes first
  return rnd() < 0.5 ? t : { ...t, a: t.b, b: t.a };
}

const looksFine = (t) => t.lies.every(l => !tooClose(l, t.a.answer, t.a.alts) && !tooClose(l, t.b.answer, t.b.alts));

module.exports = { TWINS, PAIRS, pickTwin, looksFine };
