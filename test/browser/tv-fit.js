'use strict';
// Real-browser check: on 1280x720 and 1920x1080 TV screens, every phase of a full game fits on screen (nothing scrolls on a TV; the settled state is measured, not the one frame before the fit runs),
// the sheriff mascot is shown, and there are no page errors. Phones are socket bots so the run stays quick.
const puppeteer = require('puppeteer-core');
const { boot, lobby, sleep } = require('../helpers');
const { BANK } = require('../../lib/questions');

(async () => {
  const gs = await boot({ write: 2500, pick: 2200, stage: 700, stageQuiet: 300, revealHold: 400, standings: 1400, grace: 150, beat: 60 });
  const clients = await lobby(gs.url, 4);
  const host = clients[0];
  await host.emit('settings', { rounds: 5 });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const fails = []; const ok = (c, m) => { console.log(c ? '  ✔' : '  ✖', m); if (!c) fails.push(m); };
  const sizes = [[1280, 720], [1920, 1080]];
  const tvs = [];
  for (const [w, h] of sizes) {
    const p = await browser.newPage(); await p.setViewport({ width: w, height: h });
    p.on('pageerror', e => fails.push('pageerror ' + e.message));
    await p.goto(`${gs.url}/tv/${host.code}`, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.body.dataset.phase === 'lobby', { timeout: 8000 });
    tvs.push({ p, w, h, seen: new Map() });
  }
  const sample = async () => {
    for (const t of tvs) {
      const r = await t.p.evaluate(() => {
        const a = document.getElementById('app'); const rect = a.getBoundingClientRect();
        return { phase: document.body.dataset.phase, bottom: rect.bottom, right: rect.right, vh: innerHeight, vw: innerWidth, sheriff: getComputedStyle(document.getElementById('tv-sheriff')).display };
      });
      const prev = t.seen.get(r.phase); const over = Math.max(r.bottom - r.vh, r.right - r.vw);
      if (!prev || over < prev.over) t.seen.set(r.phase, { over, sheriff: r.sheriff });
    }
  };
  const bots = (async () => {
    for (;;) {
      await sleep(150);
      const s = host.state; if (!s || s.phase === 'final') return;
      for (const c of clients) {
        const st = c.state; if (!st || !st.round) continue;
        if (st.phase === 'write' && !st.round.myLie && st.round.isParticipant) setTimeout(() => c.emit('lie', { text: 'banana ' + c.name, idx: st.round.idx }), 1000);
        if (st.phase === 'pick' && st.round.isParticipant && !st.round.myPick) { const o = st.round.options.find(x => !x.mine); if (o) setTimeout(() => c.emit('pick', { optionId: o.id }), 1100); }
      }
    }
  })();
  await sleep(1200); await sample(); await sample();
  await host.emit('start');
  const t0 = Date.now();
  while (host.state.phase !== 'final' && Date.now() - t0 < 120000) { await sample(); await sleep(200); }
  await sleep(1500); await sample(); await bots;
  for (const t of tvs) {
    for (const ph of ['lobby', 'write', 'pick', 'reveal', 'standings', 'final']) {
      const v = t.seen.get(ph);
      ok(!!v, `${t.w}x${t.h}: saw the ${ph} phase`);
      if (v) ok(v.over <= 2, `${t.w}x${t.h}: ${ph} fits the screen (overflow ${Math.round(v.over)}px)`);
    }
    ok([...t.seen.values()].every(v => v.sheriff !== 'none'), `${t.w}x${t.h}: Sheriff Cluck is on the TV`);
  }
  await browser.close(); await gs.close(); clients.forEach(c => c.close());
  console.log(fails.length ? 'FAILED ' + fails.length : 'tv-fit passed'); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
