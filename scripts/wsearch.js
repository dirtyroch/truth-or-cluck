#!/usr/bin/env node
'use strict';
// Dev helper: node scripts/wsearch.js "query"  -> top Wikipedia hits with snippets
const { UA } = require('./verify-facts.js');
(async () => {
  for (const q of process.argv.slice(2)) {
    const u = 'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=4&srsearch=' + encodeURIComponent(q);
    let j = null;
    for (let a = 0; a < 4 && !j; a++) { try { const r = await fetch(u, { headers: { 'User-Agent': UA } }); if (r.status === 429) { await new Promise(x => setTimeout(x, 1500 * (a + 1))); continue; } j = await r.json(); } catch { await new Promise(x => setTimeout(x, 800)); } }
    console.log('## ' + q);
    for (const h of (j && j.query ? j.query.search : [])) console.log('  - ' + h.title.replace(/ /g, '_') + ' :: ' + h.snippet.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').slice(0, 170));
    await new Promise(x => setTimeout(x, 150));
  }
})();
