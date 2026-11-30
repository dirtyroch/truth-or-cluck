// Real Chrome with the NORMAL autoplay rules (no override flag): proves music, effects and the narrator
// actually start on a phone-sized touch device, on a desktop host and on a TV, and recover after the audio
// context is suspended (switching apps, phone call, lock screen). Run: npm run test:browser
const puppeteer = require('puppeteer-core');
const { createGameServer } = require('../../server');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const IPHONE = { viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

async function probe(page, ms = 700) {
  return page.evaluate(async (ms) => { const lv = []; for (let i = 0; i < ms / 60; i++) { lv.push(Sfx.level()); await new Promise(r => setTimeout(r, 60)); } return { ...Sfx.state(), peak: Math.max(...lv) }; }, ms);
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const gs = createGameServer({ timing: { write: 60000, pick: 30000, standings: 8000 } });
  const port = await gs.listen(0, '127.0.0.1'); const BASE = `http://127.0.0.1:${port}`;
  let browser; const errors = [];
  try {
    browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
    const mk = async (name, kind) => {
      const c = await browser.createBrowserContext(); const p = await c.newPage();
      if (kind === 'phone') await p.emulate(IPHONE); else await p.setViewport({ width: kind === 'tv' ? 1600 : 1200, height: 800 });
      p.on('pageerror', e => errors.push(`${name}: ${e.message}`)); return p;
    };
    // --- host on a desktop
    const host = await mk('host', 'desktop');
    await host.goto(BASE, { waitUntil: 'networkidle2' });
    ok(!(await host.evaluate(() => Sfx.state().running)), 'audio must wait for a gesture');
    ok(await host.$eval('#sound-btn', b => b.classList.contains('needs-tap')), 'sound button should nudge for a tap');
    await host.type('#name-input', 'Mike'); await host.click('#create-btn');
    await host.waitForSelector('#screen-lobby:not(.hidden)'); await sleep(1500);
    const code = await host.$eval('#lobby-code', e => e.textContent);
    let a = await probe(host);
    console.log('host, no TV yet:', a.track, 'musicOn', a.musicOn, 'peak', a.peak.toFixed(4));
    ok(a.running && a.track === 'lobby' && a.musicOn && a.peak > 0.0005, 'host (no TV) should hear the lobby music');

    // --- a phone joins: effects only, music belongs to the host/TV
    const phone = await mk('phone', 'phone');
    await phone.goto(`${BASE}/r/${code}`, { waitUntil: 'networkidle2' });
    await phone.tap('#name-input'); await phone.type('#name-input', 'Wife'); await phone.tap('#join-form button');
    await phone.waitForSelector('#screen-lobby:not(.hidden)'); await sleep(1200);
    a = await probe(phone, 600);
    console.log('phone (guest):', 'running', a.running, 'musicOn', a.musicOn, 'peak', a.peak.toFixed(4));
    ok(a.running, 'phone audio context should be running after the Join tap');
    ok(!a.musicOn && a.peak < 0.0005, 'a guest phone should not play the music by default');
    await phone.evaluate(() => Sfx.play('crow')); await sleep(120);
    a = await probe(phone, 500); ok(a.peak > 0.003, 'phone should play sound effects (crow level ' + a.peak + ')');
    // opting in: phone plays the music too
    await phone.tap('#sound-btn'); await phone.waitForSelector('#audio-panel:not(.hidden)');
    await phone.tap('#ap-phone'); await sleep(1800);
    a = await probe(phone); ok(a.musicOn && a.track === 'lobby' && a.peak > 0.0005, 'phone with "play music here" on should hear the lobby loop');
    await phone.tap('#ap-phone'); await phone.tap('#ap-close'); await sleep(2200);

    // --- the TV takes over music + narrator
    const tv = await mk('tv', 'tv');
    await tv.goto(`${BASE}/tv/${code}`, { waitUntil: 'networkidle2' });
    ok(await tv.$('#tap-nudge'), 'TV shows a "click once for sound" nudge');
    await tv.mouse.click(300, 300); await sleep(1800);
    a = await probe(tv, 900);
    console.log('TV:', a.track, 'musicOn', a.musicOn, 'voiceOn', a.voiceOn, 'peak', a.peak.toFixed(4), 'said', JSON.stringify(await tv.evaluate(() => Sfx._debug.said())));
    ok(a.running && a.musicOn && a.peak > 0.0005, 'TV should play the lobby music after one click');
    await tv.waitForFunction(() => Sfx._debug.said().some(id => id.startsWith('welcome')), { timeout: 8000 });
    ok(!(await tv.$eval('#tap-nudge', n => !n.classList.contains('hidden'))), 'nudge disappears once audio runs');
    await sleep(600);
    a = await probe(host, 800);
    console.log('host with a TV connected: musicOn', a.musicOn);
    ok(!a.musicOn, 'once a TV is connected the host phone stops playing the music');

    // --- narrator on the TV is audible while speaking and ducks the music
    await tv.evaluate(() => Sfx.say('start', { priority: 9, force: true }));
    await sleep(500);
    a = await probe(tv, 900); ok(a.peak > 0.01, 'narrator clip should be audible (peak ' + a.peak + ')');
    ok(await tv.$eval('#caption', c => !c.classList.contains('hidden')), 'caption is shown while the narrator talks');

    // --- interruption recovery on every device
    for (const [who, p, tap] of [['phone', phone, () => phone.tap('#lobby-code')], ['TV', tv, () => tv.mouse.click(200, 200)], ['host', host, () => host.click('#lobby-code')]]) {
      await p.evaluate(() => Sfx._debug.ctx().suspend()); await sleep(200);
      ok(!(await p.evaluate(() => Sfx.state().running)), 'suspend did not take');
      await tap(); await sleep(900);
      ok((await p.evaluate(() => Sfx.state().running)), `${who} did not come back after interruption + tap`);
    }
    // --- refresh keeps you in the room and the first tap restarts audio
    await phone.reload({ waitUntil: 'networkidle2' });
    await phone.waitForSelector('#screen-lobby:not(.hidden)', { timeout: 6000 });
    await phone.tap('#lobby-code'); await sleep(700);
    ok(await phone.evaluate(() => Sfx.state().running), 'phone audio running after refresh + one tap');
    ok(errors.length === 0, 'page errors: ' + errors.join('; '));
    console.log('audio unlock: all good');
    await browser.close(); await gs.close(); process.exit(0);
  } catch (e) { console.error('FAILED', e.message); if (browser) await browser.close().catch(() => {}); await gs.close().catch(() => {}); process.exit(1); }
})();
