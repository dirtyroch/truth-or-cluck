'use strict';
// Text helpers: normalisation, "too close to the truth" detection, and a basic family-friendly filter.

const NUMBER_WORDS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18',
  nineteen: '19', twenty: '20', thirty: '30', forty: '40', fourty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80',
  ninety: '90', hundred: '100',
};
const STOP = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'and', 'or', 'for', 'at', 'by', 'is', 'it']);

function stripAccents(s) { return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, ''); }

/** lower-case, no accents, no punctuation, number words -> digits, simple plural stemming. */
function tokens(s) {
  const t = stripAccents(s).toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  if (!t) return [];
  return t.split(' ').map(w => NUMBER_WORDS[w] || w).map(stem);
}
function stem(w) {
  if (/^\d+$/.test(w) || w.length < 4) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ses') || w.endsWith('xes') || w.endsWith('ches') || w.endsWith('shes')) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}
function normalize(s) { return tokens(s).join(' '); }
function significant(toks) { const k = toks.filter(w => !STOP.has(w)); return k.length ? k : toks; }

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Is `lie` the same as, or a trivial rewording of, `truth`? */
function closeTo(lie, truth) {
  const a = normalize(lie), b = normalize(truth);
  if (!a || !b) { // symbols only, like "@"
    const ra = String(lie || '').trim().toLowerCase(), rb = String(truth || '').trim().toLowerCase();
    return !!ra && ra === rb;
  }
  if (a === b) return true;
  const ac = a.replace(/ /g, ''), bc = b.replace(/ /g, '');
  if (ac === bc) return true; // "pan de campo" vs "pandecampo"
  // two different numbers are never "a typo" of each other ("60,000" is a fine lie for "6,000")
  if (/^[\d ]+$/.test(a) && /^[\d ]+$/.test(b)) return false;
  // typos / spelling variants: allow 1 edit once the word is 5+ letters, 2 edits for 9+
  const len = Math.max(ac.length, bc.length);
  const allowed = len >= 9 ? 2 : len >= 5 ? 1 : 0;
  if (allowed && levenshtein(ac, bc) <= allowed) return true;
  // word-level containment either way ("Double Gloucester" vs "Gloucester", "chili" vs "chili con carne")
  const A = significant(tokens(lie)), B = significant(tokens(truth));
  const inA = (w) => A.some(x => x === w || (w.length >= 5 && levenshtein(x, w) <= 1));
  const inB = (w) => B.some(x => x === w || (w.length >= 5 && levenshtein(x, w) <= 1));
  if (B.every(inA) && B.some(w => w.length >= 3 || /^\d+$/.test(w))) return true; // lie contains the whole truth
  if (A.every(inB) && A.some(w => w.length >= 3 || /^\d+$/.test(w))) return true; // lie is just part of the truth
  return false;
}

/** Check a lie against the truth and every accepted alternative spelling. */
function tooClose(lie, truth, alts = []) {
  return [truth, ...alts].some(t => closeTo(lie, t));
}

// ---------- basic profanity filter ----------
// Deliberately blunt and family-focused. Matches whole words, plus de-obfuscated versions
// (leet-speak, spaced letters, repeated letters, punctuation inside the word).
const BAD_WORDS = new Set([
  'fuck', 'fucking', 'fucker', 'fuk', 'fck', 'shit', 'shitty', 'bullshit', 'bitch', 'bitches', 'bastard', 'asshole', 'arse', 'arsehole',
  'ass', 'asses', 'dumbass', 'jackass', 'dick', 'dicks', 'cock', 'penis', 'vagina', 'pussy', 'cunt', 'twat', 'wank', 'wanker',
  'slut', 'whore', 'hoe', 'porn', 'porno', 'sex', 'sexy', 'sexual', 'rape', 'rapist', 'nude', 'nudes', 'boob', 'boobs', 'tits', 'titties',
  'cum', 'jizz', 'dildo', 'blowjob', 'handjob', 'orgy', 'horny', 'erection', 'masturbate', 'damn', 'goddamn', 'dammit', 'damnit',
  'crap', 'piss', 'pissed', 'turd', 'poop', 'nazi', 'hitler', 'kill', 'suicide', 'meth', 'cocaine', 'heroin', 'weed', 'drunk',
  'nigger', 'nigga', 'faggot', 'fag', 'retard', 'retarded', 'tranny', 'chink', 'spic', 'kike', 'wetback', 'coon', 'gook', 'dyke',
]);
// "cock" would block roosters. Only the vulgar sense is caught through obfuscation tricks, so keep it out of the plain list too.
BAD_WORDS.delete('cock');
// Letters strings that are bad even glued inside other words (no innocent words contain these).
const BAD_SUBSTRINGS = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'faggot', 'whore', 'asshole', 'dildo', 'blowjob', 'jizz', 'slut', 'pussy', 'wanker', 'bastard'];
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l' };

function deLeet(s) {
  return stripAccents(s).toLowerCase().replace(/[0134578@$!|+€£]/g, c => LEET[c]);
}
function collapse(s) { return s.replace(/(.)\1{2,}/g, '$1$1'); }
const INNOCENT = ['cancun', 'cancún', 'lancaster', 'scunthorpe', 'shiitake', 'cocoa', 'pussycat', 'pussy willow'];

function isProfane(text) {
  const raw0 = String(text || '');
  // masked vowels like f*ck or sh#t: try each vowel in the gap
  if (/[*#%^_]/.test(raw0) && /[a-z]/i.test(raw0)) {
    if (['a', 'e', 'i', 'o', 'u'].some(v => checkProfane(raw0.replace(/[*#%^_]/g, v)))) return true;
  }
  return checkProfane(raw0);
}

function checkProfane(raw) {
  const spaced = collapse(deLeet(raw)).replace(/[^a-z]+/g, ' ').trim();
  const words = spaced.split(' ').filter(Boolean);
  const single = (w) => BAD_WORDS.has(w) || BAD_WORDS.has(w.replace(/(.)\1+/g, '$1')) || BAD_WORDS.has(w.replace(/s$/, ''));
  if (words.some(single)) return true;
  // squash everything ("f u c k", "f.u.c.k", "sh1t")
  let base = deLeet(raw);
  for (const w of INNOCENT) base = base.split(w).join(' ');
  const squashed = base.replace(/[^a-z]+/g, '');
  const squashedOnce = base.replace(/(.)\1{2,}/g, '$1').replace(/[^a-z]+/g, '');
  if (BAD_SUBSTRINGS.some(b => squashed.includes(b) || squashedOnce.includes(b))) return true;
  // runs of single letters spelled apart ("a s s") are caught by joining adjacent 1-char tokens
  const joined = [];
  let run = '';
  for (const w of words) { if (w.length === 1) run += w; else { if (run) joined.push(run); run = ''; joined.push(w); } }
  if (run) joined.push(run);
  if (joined.some(single)) return true;
  return false;
}

function cleanLine(s, max) {
  return String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function cleanName(s) { return cleanLine(s, 16); }

module.exports = { normalize, tokens, closeTo, tooClose, isProfane, levenshtein, cleanLine, cleanName };
