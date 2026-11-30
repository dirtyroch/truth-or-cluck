#!/usr/bin/env node
'use strict';
// Dev helper: test proposed sources for existing facts.   echo "texas|5|Chili_con_carne|chili|1977" | node scripts/try.js [--apply]
// line format: category|answer (or row#)|source|kw1|kw2...   (answer + alts must be near the keywords)
const v = require('./verify-facts.js');
const bio = require('./bankio.js');
(async () => {
  const apply = process.argv.includes('--apply');
  const lines = require('fs').readFileSync(0, 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  const touched = new Map();
  for (const l of lines) {
    const [cat, n, src, ...kws] = l.split('|');
    if (!touched.has(cat)) touched.set(cat, bio.read(cat));
    const rows = touched.get(cat); const row = (/^\d+$/.test(n) && n.length < 3) ? rows[+n - 1] : rows.find(r => r[1].toLowerCase() === n.replace(/^=/, '').toLowerCase());
    if (!row) { console.log('NO ROW', l); continue; }
    const txt = await v.fetchText(src);
    const need = [row[1], ...row[2]].map(v.normLoose).filter(Boolean);
    const r = txt ? v.windowCheck(txt, kws, need) : { ok: false, why: 'page not found' };
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${cat}#${n} ${row[1]} <- ${src} [${kws.join('|')}] ${r.ok ? '' : (r.why || '') + ' ' + (r.snippet || '').slice(0, 140)}`);
    if (r.ok && apply) { row[4] = src; row[5] = kws.join('|'); }
    await new Promise(x => setTimeout(x, 200));
  }
  if (apply) for (const [cat, rows] of touched) bio.write(cat, rows);
})();
