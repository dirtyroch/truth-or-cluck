#!/usr/bin/env node
'use strict';
// Dev helper: for facts whose source check fails, search Wikipedia for pages that DO support the fact.
//   node scripts/suggest-sources.js <category|all>   (reads the current failures by re-running the checks)
const { loadBank } = require('../lib/questions');
const v = require('./verify-facts.js');
const UA = v.UA;
async function search(q) {
  const u = 'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=6&srsearch=' + encodeURIComponent(q);
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(u, { headers: { 'User-Agent': UA } }); if (r.status === 429) { await new Promise(x => setTimeout(x, 1500 * (a + 1))); continue; } const j = await r.json(); return (j.query ? j.query.search : []).map(x => x.title); } catch { await new Promise(x => setTimeout(x, 800)); }
  }
  return [];
}
(async () => {
  const only = process.argv[2];
  const ids = (process.argv[3] || '').split(',').filter(Boolean).map(Number);
  const bank = loadBank({ raw: true }).filter(q => (!only || only === 'all' || q.cat === only) && (!ids.length || ids.includes(q.id)));
  for (const q of bank) {
    const page = await v.fetchText(q.src);
    const kws = q.ev.split('|').map(s => s.trim()).filter(Boolean);
    const need = [q.answer, ...(q.alts || [])].map(v.normLoose).filter(Boolean);
    if (page && v.windowCheck(page, kws, need).ok) continue;
    const sentence = q.text.replace('____', q.answer);
    const cands = [...new Set([...(await search(sentence)), ...(await search(kws.join(' ')))])];
    const good = [];
    for (const t of cands.slice(0, 10)) {
      const src = t.replace(/ /g, '_');
      const txt = await v.fetchText(src);
      const r = txt ? v.windowCheck(txt, kws, need) : { ok: false };
      if (r.ok) good.push(src);
      await new Promise(x => setTimeout(x, 200));
    }
    console.log(`#${q.id} [${q.cat}] ${q.answer} (was ${q.src}) -> ${good.length ? good.slice(0, 3).join(' , ') : 'NONE; tried ' + cands.slice(0, 5).join(', ')}`);
  }
})();
