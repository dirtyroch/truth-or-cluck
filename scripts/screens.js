'use strict';
// Drives real headless Chrome through a full game with 5 phones + a shared TV screen and saves screenshots.
// Usage: node scripts/screens.js   (OUT=/workspace/truth-or-cluck-screens by default)
const puppeteer = require('puppeteer-core');
const fs = require('fs'); const path = require('path');
const { createGameServer } = require('../server');
const { BANK } = require('../lib/questions');

const OUT = process.env.OUT || '/workspace/truth-or-cluck-screens';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const gs = createGameServer({ timing: { write: 40000, pick: 30000, stage: 3600, stageQuiet: 2400, revealHold: 3000, standings: 14000, grace: 800, beat: 600 } });
  const port = await gs.listen(0, '127.0.0.1');
  const BASE = `http://127.0.0.1:${port}`;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  async function newPage(name, tv) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    if (tv) await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
    else await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|ERR_NAME/.test(m.text())) errors.push(`${name} console: ${m.text()}`); });
    page.on('dialog', d => d.accept().catch(() => {}));
    page.pname = name;
    return page;
  }
  const shot = async (page, name, opts = {}) => { await page.screenshot({ path: path.join(OUT, name + '.png'), ...opts }); console.log('  shot', name); };
  const waitPhase = (page, phase, ms = 30000) => page.waitForFunction((p) => document.body.dataset.phase === p, { timeout: ms }, phase);

  const names = ['Ava', 'Ben', 'Cy', 'Dee', 'Eli'];
  const phones = [];
  const host = await newPage('Ava');
  await host.goto(BASE, { waitUntil: 'networkidle2' });
  await sleep(500);
  await shot(host, '01-home-phone');
  await host.type('#name-input', 'Ava');
  await host.click('#emoji-picker button:nth-child(2)');
  await host.click('#color-picker button:nth-child(1)');
  await host.click('#create-btn');
  await host.waitForSelector('#screen-lobby:not(.hidden)');
  const code = await host.$eval('#lobby-code', e => e.textContent);
  console.log('room', code);
  phones.push(host);
  const tv = await newPage('TV', true);
  await tv.goto(`${BASE}/tv/${code}`, { waitUntil: 'networkidle2' });
  for (let i = 1; i < 5; i++) {
    const p = await newPage(names[i]);
    await p.goto(`${BASE}/r/${code}`, { waitUntil: 'networkidle2' });
    await p.type('#name-input', names[i]);
    await p.click(`#emoji-picker button:nth-child(${3 + i * 3})`);
    await p.click(`#color-picker button:nth-child(${1 + i * 2})`);
    await p.click('#join-form button');
    await p.waitForSelector('#screen-lobby:not(.hidden)');
    phones.push(p);
    if (i === 1) { await sleep(300); await shot(p, '02-lobby-2players-phone'); }
  }
  await sleep(600);
  await shot(host, '03-lobby-host-phone', { fullPage: true });
  await shot(phones[2], '03b-lobby-guest-phone');
  await shot(tv, '04-lobby-tv');

  // settings: 5 questions for a quicker run
  await host.evaluate(() => { document.querySelector('#rounds-list button[data-v="5"]').click(); });
  await sleep(300);
  await host.click('#start-btn');

  const typedLies = {};
  for (let qi = 0; qi < 5; qi++) {
    console.log('question', qi + 1);
    await Promise.all(phones.map(p => p.waitForFunction((i) => document.body.dataset.phase === 'write' && window.TC.state().round.idx === i, { timeout: 20000 }, qi)));
    await sleep(500);
    const qtext = await host.evaluate(() => window.TC.state().round.text);
    const q = BANK.find(x => x.text === qtext);
    if (qi === 0) { await shot(phones[1], '05-write-empty-phone'); await shot(tv, '06-write-tv'); }
    // players write: Ben types, Cy uses Lie for me, others type bank house lies
    for (const [i, p] of phones.entries()) {
      if (i === 2) { await p.click('#w-suggest'); await sleep(250); if (qi === 0) await shot(p, '07-write-suggested-phone'); await p.click('#w-submit'); continue; }
      const lie = q.lies[(i + qi) % q.lies.length];
      if (qi === 0 && i === 1) {
        // show the "too close" message
        await p.type('#w-input', q.answer); await p.click('#w-submit'); await sleep(350);
        await shot(p, '08-write-too-close-phone');
        await p.evaluate(() => { document.querySelector('#w-input').value = ''; });
      }
      await p.type('#w-input', lie, { delay: 5 });
      if (qi === 0 && i === 3) await shot(p, '09-write-typed-phone');
      await p.click('#w-submit');
      if (qi === 0 && i === 3) { await sleep(300); await shot(p, '10-write-locked-phone'); }
    }
    await sleep(300);
    if (qi === 0) await shot(tv, '11-write-tv-progress');
    await Promise.all(phones.map(p => waitPhase(p, 'pick')));
    await sleep(900);
    if (qi === 0) { await shot(phones[1], '12-pick-phone', { fullPage: true }); await shot(tv, '13-pick-tv'); }
    // picks: Ava and Ben find the truth; others pick lies
    for (const [i, p] of phones.entries()) {
      const want = i < 2 ? 'truth' : 'lie';
      const sel = await p.evaluate((ans, w) => {
        const opts = [...document.querySelectorAll('#p-options .opt')];
        const pick = opts.find(b => !b.classList.contains('mine') && ((b.querySelector('.otext').textContent === ans) === (w === 'truth')));
        return pick ? pick.dataset.id : null;
      }, q.answer, want);
      if (sel) { await p.click(`.opt[data-id="${sel}"]`); }
      if (qi === 0 && i === 2) { await sleep(200); await shot(p, '14-pick-selected-phone', { fullPage: true }); }
    }
    await Promise.all(phones.map(p => waitPhase(p, 'reveal')));
    if (qi === 0) {
      await sleep(1500); await shot(phones[3], '15-reveal-first-card-phone');
      await sleep(4800); await shot(phones[3], '16-reveal-mid-phone');
      await shot(tv, '17-reveal-mid-tv');
    }
    // like a lie on Q1
    if (qi === 0) {
      await sleep(5000);
      await phones[1].evaluate(() => { const b = document.querySelector('.like:not([disabled])'); if (b) b.click(); });
      await phones[3].evaluate(() => { const b = document.querySelector('.like:not([disabled])'); if (b) b.click(); });
    }
    if (qi === 0) {
      // wait until the truth card + summary
      await host.waitForSelector('.rcard.truth', { timeout: 40000 });
      await sleep(3800);
      await shot(phones[0], '18-reveal-end-phone', { fullPage: true });
      await shot(tv, '19-reveal-end-tv');
    }
    await Promise.all(phones.map(p => waitPhase(p, 'standings', 60000)));
    await sleep(2200);
    if (qi === 0) { await shot(phones[0], '20-standings-phone'); await shot(tv, '21-standings-tv'); }
    if (qi === 0) Object.assign(gs.timing, { write: 12000, pick: 10000, stage: 900, stageQuiet: 500, revealHold: 700, standings: 2500, beat: 300 });
  }
  await Promise.all(phones.map(p => waitPhase(p, 'final', 60000)));
  await sleep(3500);
  await shot(phones[0], '22-final-phone', { fullPage: true });
  await shot(tv, '23-final-tv');
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close(); await gs.close();
  process.exit(errors.length ? 2 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
