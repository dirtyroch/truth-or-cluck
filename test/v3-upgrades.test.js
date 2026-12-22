'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot, Client } = require('./helpers');

test('solo human + bots: addBot, full round flow, bot removal, and instant rematch', async () => {
  const s = await boot();
  const host = new Client(s.url, 'Mike');
  try {
    await host.create();
    // Add 2 bots
    const b1 = await host.emit('addBot');
    const b2 = await host.emit('addBot');
    assert.ok(b1.ok && b1.bot.id.startsWith('bot_'));
    assert.ok(b2.ok && b2.bot.id.startsWith('bot_'));
    await host.until(st => st.players.length === 3);
    assert.equal(host.state.players.filter(p => p.isBot).length, 2);
    assert.equal(host.state.hostId, host.playerId);

    // Removing one bot works cleanly
    host.socket.emit('kick', b2.bot.id);
    await host.until(st => st.players.length === 2);

    // Add a second bot back and start a 5-round game
    await host.emit('addBot');
    await host.until(st => st.players.length === 3);
    await host.emit('settings', { rounds: 5 });
    const started = await host.emit('start');
    assert.ok(started.ok);

    // Play through all rounds to final
    for (let safety = 0; safety < 30; safety++) {
      await host.until(st => ['write', 'pick', 'reveal', 'standings', 'final'].includes(st.phase));
      const ph = host.state.phase;
      if (ph === 'final') break;
      if (ph === 'write') {
        if (!host.state.round.myLie) {
          const res = await host.emit('lie', { text: 'bluffing penguin ' + safety });
          assert.ok(res.ok, JSON.stringify(res));
        }
        await host.until(st => st.phase !== 'write');
      } else if (ph === 'pick') {
        const choice = host.state.round.options.find(o => !o.mine);
        assert.ok(choice);
        const res = await host.emit('pick', { optionId: choice.id });
        assert.ok(res.ok);
        await host.until(st => st.phase !== 'pick');
      } else if (ph === 'reveal') {
        host.socket.emit('skip');
        await host.until(st => st.phase !== 'reveal');
      } else if (ph === 'standings') {
        host.socket.emit('skip');
        await host.until(st => st.phase !== 'standings');
      }
    }
    assert.equal(host.state.phase, 'final');
    assert.equal(host.state.final.ranking.length, 3);

    // Instant 1-click rematch jumps straight into a fresh write phase with the same players & bots
    const rm = await host.emit('rematch');
    assert.ok(rm.ok);
    await host.until(st => st.phase === 'write');
    assert.equal(host.state.players.length, 3);
  } finally {
    host.close();
    await s.close();
  }
});

test('audio & branding: zero oscillators, zero ElevenLabs, zero pop/plop, all real MP3s + OG card present', () => {
  const root = path.join(__dirname, '..');
  const audioSrc = fs.readFileSync(path.join(root, 'public', 'audio.js'), 'utf8');
  const codeOnly = audioSrc.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/createOscillator/i.test(codeOnly), false, 'audio.js must not use createOscillator');
  assert.equal(/elevenlabs|\/voice\//i.test(codeOnly), false, 'audio.js must not reference ElevenLabs or /voice/');
  assert.equal(/pop\.mp3|plop/i.test(codeOnly), false, 'audio.js must not use pop/plop sounds');
  assert.equal(fs.existsSync(path.join(root, 'public', 'voice')), false, 'public/voice directory must be removed');
  assert.equal(fs.existsSync(path.join(root, 'public', 'og-card.png')), true, 'public/og-card.png must exist');
  assert.equal(fs.existsSync(path.join(root, 'AUDIO-CREDITS.md')), true, 'AUDIO-CREDITS.md must exist');

  // Every /audio/*.mp3 referenced in public/audio.js exists and is non-empty
  const refs = [...codeOnly.matchAll(/\/audio\/[a-z0-9_.-]+\.mp3/gi)].map(m => m[0]);
  assert.ok(refs.length >= 20, 'expected 20+ real MP3 references');
  for (const r of new Set(refs)) {
    const fp = path.join(root, 'public', r);
    assert.ok(fs.existsSync(fp), `missing audio file ${r}`);
    assert.ok(fs.statSync(fp).size > 400, `empty audio file ${r}`);
  }
});
