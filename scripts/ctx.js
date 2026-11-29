#!/usr/bin/env node
'use strict';
// Dev helper: node scripts/ctx.js <WikipediaTitle|URL> <keyword> [keyword...]  -> prints where the keywords appear on the page
const v = require('./verify-facts.js');
(async () => {
  const [src, ...kws] = process.argv.slice(2);
  const txt = await v.fetchText(src);
  if (!txt) return console.log(`${src}: PAGE NOT FOUND`);
  const P = v.normLoose(txt);
  for (const k of kws) {
    const K = v.normLoose(k); let at = P.indexOf(K), n = 0;
    if (at < 0) console.log(`${src} :: "${k}" -> not on page`);
    while (at >= 0 && n < 2) { console.log(`${src} :: "${k}" -> …${P.slice(Math.max(0, at - 140), at + K.length + 160)}…`); at = P.indexOf(K, at + 1); n++; }
  }
})();
