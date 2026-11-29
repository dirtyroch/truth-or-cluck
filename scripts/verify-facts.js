#!/usr/bin/env node
'use strict';
// Checks every fact in the question bank against its cited source.
//   node scripts/verify-facts.js            verify all (uses cache; hits the network for new sources)
//   node scripts/verify-facts.js --refresh  ignore the cache
//   node scripts/verify-facts.js texas      only one category file
// A fact passes when the source page (fetched live) contains ALL of the fact's evidence keywords (the `ev`
// field, "|"-separated) within ~450 characters of each other, AND the correct answer (or an accepted alternative)
// shows up in that same stretch of text. Failures are listed with a snippet so a human can fix or drop the fact.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadBank } = require('../lib/questions');

const CACHE = process.env.FACT_CACHE || path.join(__dirname, '..', '..', 'tc-work', 'fact-cache');
const UA = 'TruthOrCluckFactCheck/2.0 (party game fact verification; contact: dirtyroch on GitHub)';
const refresh = process.argv.includes('--refresh');
const only = process.argv.slice(2).find(a => !a.startsWith('--'));

const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9@$%.]+/g, ' ').replace(/\s*\.\s*/g, (m, off, str) => '.') .replace(/\s+/g, ' ').trim();
const normLoose = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

function urlFor(src) {
  if (/^https?:\/\//.test(src)) return src;
  return 'https://en.wikipedia.org/wiki/' + src;
}
async function fetchText(src) {
  const key = crypto.createHash('sha1').update(src).digest('hex');
  const file = path.join(CACHE, key + '.txt');
  if (!refresh && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  let text = '';
  if (!/^https?:\/\//.test(src)) {
    const api = 'https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&redirects=1&titles=' + encodeURIComponent(src.replace(/_/g, ' '));
    for (let attempt = 0; attempt < 6 && !text; attempt++) {
      try {
        const res = await fetch(api, { headers: { 'User-Agent': UA } });
        if (res.status === 429 || res.status >= 500) { await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); continue; }
        const j = await res.json();
        const pages = Object.values((j.query && j.query.pages) || {});
        text = pages.map(p => p.extract || '').join('\n');
      } catch { await new Promise(r => setTimeout(r, 800)); }
    }
  } else {
    for (let attempt = 0; attempt < 2 && !text; attempt++) {
      try {
        const res = await fetch(src, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ' + UA + ')' }, redirect: 'follow' });
        const html = await res.text();
        text = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&quot;/g, '"');
      } catch { await new Promise(r => setTimeout(r, 800)); }
    }
  }
  if (text) fs.writeFileSync(file, text);
  return text;
}

function windowCheck(page, kws, need) {
  // page normalized loosely; all kws must be within WIN chars of the first keyword occurrence; `need` (any of) too
  const WIN = 450;
  const P = normLoose(page);
  const keys = kws.map(normLoose).filter(Boolean);
  if (!keys.length) return { ok: false, why: 'no keywords' };
  const anchor = keys[0];
  let from = 0, best = null;
  while (true) {
    const at = P.indexOf(anchor, from);
    if (at < 0) break;
    const lo = Math.max(0, at - WIN), hi = Math.min(P.length, at + anchor.length + WIN);
    const seg = P.slice(lo, hi);
    const miss = keys.filter(k => !seg.includes(k));
    const hasAns = !need.length || need.some(n => seg.includes(n));
    if (!miss.length && hasAns) return { ok: true, snippet: seg.slice(Math.max(0, at - lo - 80), at - lo + 160) };
    best = best || { miss, hasAns, seg: seg.slice(Math.max(0, at - lo - 60), at - lo + 120) };
    from = at + 1;
  }
  if (!best) return { ok: false, why: `anchor "${anchor}" not on page` };
  return { ok: false, why: best.miss.length ? `missing ${best.miss.join(', ')}` : 'answer not near evidence', snippet: best.seg };
}

module.exports = { fetchText, windowCheck, normLoose, urlFor, UA };
if (require.main !== module) return;
(async () => {
  const bank = loadBank({ raw: true });
  const list = bank.filter(q => !only || q.cat === only);
  const pages = new Map();
  const srcs = [...new Set(list.map(q => q.src))];
  let i = 0;
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (i < srcs.length) { const s = srcs[i++]; pages.set(s, await fetchText(s)); await new Promise(r => setTimeout(r, 250)); }
  }));
  const fails = [], report = [];
  for (const q of list) {
    const page = pages.get(q.src) || '';
    if (!page) { fails.push({ q, why: 'source page empty / not found' }); continue; }
    const kws = q.ev.split('|').map(s => s.trim()).filter(Boolean);
    const need = [q.answer, ...(q.alts || [])].map(normLoose).filter(Boolean);
    const r = windowCheck(page, kws, need);
    if (!r.ok) fails.push({ q, why: r.why, snippet: r.snippet });
    report.push({ cat: q.cat, id: q.id, ok: r.ok, src: urlFor(q.src) });
  }
  for (const f of fails) console.log(`FAIL [${f.q.cat}#${f.q.id}] ${f.q.text.replace('____', '__')} => ${f.q.answer}\n   src=${f.q.src}  ev=${f.q.ev}\n   ${f.why}${f.snippet ? '\n   …' + f.snippet : ''}`);
  console.log(`\n${list.length - fails.length}/${list.length} facts verified against their sources` + (fails.length ? `, ${fails.length} FAILED` : ''));
  if (!only && !fails.length) {
    const out = { checkedAt: new Date().toISOString().slice(0, 10), total: list.length, verified: list.length - fails.length, sources: new Set(list.map(q => q.src)).size };
    fs.writeFileSync(path.join(__dirname, '..', 'lib', 'bank', 'VERIFIED.json'), JSON.stringify(out, null, 2) + '\n');
  }
  process.exit(fails.length ? 1 : 0);
})();
