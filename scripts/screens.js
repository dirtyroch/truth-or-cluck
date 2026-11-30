'use strict';
// Drives real headless Chrome through a full 5-round game (act 1, act 2, Final Cluck) with 4 phones, one audience
// phone and a shared TV screen, and saves screenshots. Usage: node scripts/screens.js
// OUT defaults to /workspace/truth-or-cluck-screens/v2
const puppeteer = require('puppeteer-core');
const fs = require('fs'); const path = require('path');
const { createGameServer } = require('../server');
const { BANK } = require('../lib/questions');

const OUT = process.env.OUT || '/workspace/truth-or-cluck-screens/v2';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const gs = createGameServer({ timing: { write: 40000, pick: 30000, stage: 2600, stageQuiet: 1800, revealHold: 2200, standings: 7000, grace: 800, beat: 600 } });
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
  const waitPhase = (page, phase, ms = 40000) => page.waitForFunction((p) => document.body.dataset.phase === p, { timeout: ms }, phase);

  const names = ['Ava', 'Ben', 'Cy', 'Dee'];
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
  for (let i = 1; i < 4; i++) {
    const p = await newPage(names[i]);
    await p.goto(`${BASE}/r/${code}`, { waitUntil: 'networkidle2' });
    await p.type('#name-input', names[i]);
    await p.click(`#emoji-picker button:nth-child(${3 + i * 3})`);
    await p.click(`#color-picker button:nth-child(${1 + i * 2})`);
    await p.click('#join-form button');
    await p.waitForSelector('#screen-lobby:not(.hidden)');
    phones.push(p);
  }
  const fan = await newPage('Fan');
  await fan.goto(`${BASE}/r/${code}?aud=1`, { waitUntil: 'networkidle2' });
  await fan.type('#name-input', 'Fan Fran'); await fan.click('#emoji-picker button:nth-child(5)');
  if (!(await fan.$eval('#aud-input', c => c.checked))) await fan.click('#aud-input');
  await fan.click('#join-form button');
  await fan.waitForSelector('#screen-lobby:not(.hidden)');
  await sleep(2200); // let the welcome line play on the TV so the caption is visible
  await shot(host, '02-lobby-host-phone', { fullPage: true });
  await shot(phones[2], '03-lobby-guest-phone');
  await shot(tv, '04-lobby-tv');
  await shot(fan, '05-lobby-audience-phone');
  await host.click('#sound-btn'); await sleep(300); await shot(host, '06-sound-panel-phone'); await host.click('#ap-close');

  await host.evaluate(() => { document.querySelector('#rounds-list button[data-v="5"]').click(); });
  await sleep(300);
  await host.click('#start-btn');

  for (let qi = 0; qi < 6; qi++) {
    console.log('question', qi + 1);
    await Promise.all(phones.map(p => p.waitForFunction((i) => ['write', 'pick'].includes(document.body.dataset.phase) && window.TC.state().round.idx === i, { timeout: 30000 }, qi)));
    const tag = qi === 0 ? '07-start' : qi === 2 ? '10-act2' : qi === 4 ? '13-final-cluck' : null;
    if (tag) { await sleep(700); await shot(phones[1], tag + '-splash-phone'); if (qi === 4 || qi === 0) await shot(tv, tag + '-splash-tv'); await sleep(1800); }
    const r0 = await host.evaluate(() => window.TC.state().round);
    const q = BANK.find(x => x.text === (r0.twin ? r0.twin.texts[r0.part === 2 ? 1 : 0] : r0.text)) || BANK.find(x => x.text === r0.text);
    if (r0.part !== 2) {
      await Promise.all(phones.map(p => waitPhase(p, 'write', 5000)));
      await sleep(400);
      if (qi === 0) { await shot(phones[1], '08-write-empty-phone'); await shot(tv, '09-write-tv'); await shot(fan, '09b-write-audience-phone'); }
      if (qi === 4) { await shot(phones[1], '14-write-twin-phone', { fullPage: true }); await shot(tv, '15-write-twin-tv'); }
      for (const [i, p] of phones.entries()) {
        if (i === 2 && qi === 1) { await p.click('#w-suggest'); await sleep(250); await p.click('#w-submit'); await sleep(250); await shot(p, '11-write-lie-for-me-half-phone'); continue; }
        const lie = qi === 4 ? ['seven', 'thirty', 'a saddle', 'forty-two'][i] : q.lies[(i + qi) % q.lies.length];
        await p.type('#w-input', lie, { delay: 4 });
        await p.click('#w-submit');
      }
      if (qi === 0) { await sleep(300); await shot(tv, '09c-write-tv-progress'); }
    }
    await Promise.all(phones.map(p => waitPhase(p, 'pick')));
    await sleep(700);
    // the right question text for this half
    const r1 = await host.evaluate(() => window.TC.state().round);
    const qq = BANK.find(x => x.text === r1.text);
    if (qi === 1) { await shot(phones[1], '12-pick-phone', { fullPage: true }); await shot(tv, '12b-pick-tv'); await shot(fan, '12c-pick-audience-phone', { fullPage: true }); }
    if (qi === 5) await shot(phones[1], '16-pick-twin-part2-phone', { fullPage: true });
    // Ava always finds the truth (streak!); Ben does early; others pick lies
    for (const [i, p] of [...phones.entries(), [4, fan]]) {
      const want = (i === 0 || (i === 1 && qi < 2)) ? 'truth' : 'lie';
      const sel = await p.evaluate((ans, w) => {
        const opts = [...document.querySelectorAll('#p-options .opt')];
        const pick = opts.find(b => !b.classList.contains('mine') && ((b.querySelector('.otext').textContent === ans) === (w === 'truth')));
        return pick ? pick.dataset.id : null;
      }, qq.answer, want);
      if (sel) { await p.click(`.opt[data-id="${sel}"]`); }
    }
    await Promise.all(phones.map(p => waitPhase(p, 'reveal')));
    if (qi === 1) {
      await sleep(1600); await shot(phones[3], '17-reveal-first-card-phone');
      await sleep(4200); await shot(tv, '18-reveal-mid-tv');
      await sleep(1500);
      await phones[1].evaluate(() => { const b = document.querySelector('.like:not([disabled])'); if (b) b.click(); });
      await host.waitForSelector('.rcard.truth', { timeout: 40000 });
      await sleep(3600);
      await shot(phones[0], '19-reveal-end-phone', { fullPage: true });
      await shot(tv, '20-reveal-end-tv');
      await shot(fan, '20b-reveal-end-audience-phone');
    }
    await Promise.all(phones.map(p => waitPhase(p, 'standings', 60000)));
    await sleep(2400);
    if (qi === 1) { await shot(phones[0], '21-standings-phone'); await shot(tv, '22-standings-tv'); }
    if (qi === 4) { await shot(phones[0], '23-standings-halfway-phone'); }
    if (qi === 0) Object.assign(gs.timing, { write: 14000, pick: 11000, stage: 2000, stageQuiet: 900, revealHold: 900, standings: 4500, beat: 300 });
  }
  await Promise.all(phones.map(p => waitPhase(p, 'final', 60000)));
  await sleep(4500);
  await shot(phones[0], '24-final-phone', { fullPage: true });
  await shot(tv, '25-final-tv');
  await shot(fan, '26-final-audience-phone', { fullPage: true });
  await phones[0].click('#share-img'); await sleep(1200);
  await shot(phones[0], '27-share-picture-phone');
  const png = await phones[0].$eval('#share-canvas', c => c.toDataURL('image/png'));
  fs.writeFileSync(path.join(OUT, '27b-share-image.png'), Buffer.from(png.split(',')[1], 'base64'));
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close(); await gs.close();
  process.exit(errors.length ? 2 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
