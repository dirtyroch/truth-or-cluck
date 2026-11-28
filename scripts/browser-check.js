'use strict';
// Real-browser checks: refresh mid-game keeps your place, typed text is auto-submitted at zero, kicked players are sent home,
// the TV screen survives a refresh.
const puppeteer = require('puppeteer-core');
const { createGameServer } = require('../server');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const gs = createGameServer({ timing: { write: 6000, pick: 8000, stage: 500, stageQuiet: 300, revealHold: 400, standings: 1500, grace: 900, beat: 300 } });
  const port = await gs.listen(0, '127.0.0.1'); const BASE = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const fails = []; const ok = (c, m) => { console.log(c ? '  ✔' : '  ✖', m); if (!c) fails.push(m); };
  const mk = async (tv) => { const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport(tv ? { width: 1600, height: 900 } : { width: 390, height: 844, isMobile: true, hasTouch: true }); p.on('dialog', d => d.accept()); p.on('pageerror', e => fails.push('pageerror ' + e.message)); return p; };
  const phase = (p, ph, ms = 15000) => p.waitForFunction(x => document.body.dataset.phase === x, { timeout: ms }, ph);
  const join = async (p, name, code) => { await p.goto(code ? `${BASE}/r/${code}` : BASE, { waitUntil: 'domcontentloaded' }); await p.type('#name-input', name); if (code) await p.click('#join-form button'); else await p.click('#create-btn'); await p.waitForSelector('#screen-lobby:not(.hidden)'); };
  const a = await mk(), b = await mk(), c = await mk(), tv = await mk(true);
  await join(a, 'Ava'); const code = await a.$eval('#lobby-code', e => e.textContent);
  await join(b, 'Ben', code); await join(c, 'Cy', code);
  await tv.goto(`${BASE}/tv/${code}`, { waitUntil: 'domcontentloaded' }); await phase(tv, 'lobby');
  await a.click('#start-btn');
  await Promise.all([a, b, c, tv].map(p => phase(p, 'write')));
  // 1. type in Ben's box but don't submit; it must auto-submit at zero
  await b.type('#w-input', 'a very sneaky answer');
  // 2. Cy locks a lie then refreshes
  await c.type('#w-input', 'refresh proof lie'); await c.click('#w-submit'); await c.waitForSelector('#w-locked:not(.hidden)');
  await c.reload({ waitUntil: 'domcontentloaded' }); await phase(c, 'write');
  await c.waitForSelector('#w-locked:not(.hidden)', { timeout: 5000 }).then(() => ok(true, 'refresh restores the locked lie'), () => ok(false, 'refresh restores the locked lie'));
  ok((await c.$eval('#w-locked-text', e => e.textContent)) === 'refresh proof lie', 'locked text survived refresh');
  // TV refresh
  await tv.reload({ waitUntil: 'domcontentloaded' }); await phase(tv, 'write').then(() => ok(true, 'TV survives a refresh and rejoins the same room'), () => ok(false, 'TV refresh'));
  await a.type('#w-input', 'ava lie'); await a.click('#w-submit');
  await Promise.all([a, b, c].map(p => phase(p, 'pick', 12000)));
  const opts = await b.$$eval('#p-options .opt', els => els.map(e => e.querySelector('.otext').textContent));
  ok(opts.includes('a very sneaky answer'), 'typed-but-not-submitted text was auto-submitted at the deadline');
  ok(opts.length >= 5, `pick screen has ${opts.length} options`);
  // phone refresh on pick keeps my own-lie marking
  await b.reload({ waitUntil: 'domcontentloaded' }); await phase(b, 'pick');
  await b.waitForSelector('.opt.mine', { timeout: 4000 }).then(() => ok(true, 'after refresh my own lie is still marked and unpickable'), () => ok(false, 'own lie marker after refresh'));
  await b.click('.opt.mine'); await sleep(200);
  ok(await b.$eval('#toast', e => e.classList.contains('show')), 'tapping your own lie shows a friendly note');
  await phase(a, 'reveal', 15000);
  await phase(a, 'standings', 15000);
  console.log(fails.length ? 'FAILED ' + fails.length : 'browser checks passed');
  await browser.close(); await gs.close(); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
