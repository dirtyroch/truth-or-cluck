# 🐔 Truth or Cluck

**Bluff it. Pick it. Crow about it.** Now with Sheriff Cluck.

A bluffing trivia party game for 2–10 friends and family (plus a live audience for everyone else). Every question is a weird-but-true fact with a blank in it. Everyone secretly writes a fake answer, the lies get shuffled in with the truth, and everyone tries to spot the real one while fooling their friends.

Phone-first, no accounts, no downloads. Play with everyone on their own phone, or put the **shared TV screen** (`/tv`) on a laptop or TV for the big reveal, with Sheriff Cluck narrating.

> Original game, original questions, original art, music and sounds. Inspired by the general "bluffing trivia" party-game idea, not a copy of any particular product.

## How to play

1. One person taps **Start a room**. Everyone else joins with the 4-letter code, the invite link, or by scanning the QR code on the TV.
2. A question shows with a blank: *"The famous King Ranch in South Texas is larger than the entire state of ____."*
3. Everyone writes a **believable lie**. Stuck? Tap **🐔 Lie for me** (the coop writes one, for half pay). A lie too close to the truth is bounced ("that's too close, try again").
4. All answers are shuffled with a house lie or two. Pick the one you think is true. You can't pick your own lie.
5. The reveal shows who wrote each lie, who fell for it, and the truth. Tap 👍 on the funniest lies.
6. Scoreboard, next question. Act 2 doubles the points, and the **Final Cluck** is a two-question finale where *one* lie has to fool people twice, for triple points.
7. Podium, awards, and a **share picture** of the results.

### Scoring

| | Points |
|---|---|
| Find the truth | **+500** (×1 Act 1, ×2 Act 2, ×3 Final Cluck) |
| Each player fooled by your lie | **+250** each (same multiplier; "Lie for me" lies pay half) |
| Truth streak | **+100**, +200, +300 for 2, 3, 4+ truths in a row (resets on a miss) |
| Sharp eye | **+150** for finding a truth that at most a third of the table found |
| 👍 Funniest lie | **+100** per thumbs-up |
| Double cross (Final Cluck) | **+500** when your one lie fooled someone in *both* halves |
| Audience | an audience member who finds the truth scores +100, and each audience member your lie fools pays you **+50** |

Quickdraw rounds (round 7 and later) halve the timers.

## Features

- **404 original facts**, each with a source URL in the data and checked against the real page: Texas 🤠 65, BBQ 🔥 23, food 🍔 53, animals 🦎 54, history 📜 54, science 🔬 46, sports 🏈 39, the wide world 🌎 36 and Bible 📖 34 (optional, on by default, one toggle). `npm run verify` re-checks every one live (see below).
- **Music and sound effects on phones too.** Original Texan-flavoured tracks and SFX are synthesized with the Web Audio API (no audio files, no licensing). Browsers only allow sound after a tap, so every screen has a 🔊 button, audio unlocks on the first touch (including the iOS silent-switch workaround), and it resumes after a call or a tab switch. The TV plays the music; when there's no TV, the host's phone does; other phones get sound effects, and can opt in to music in the 🔊 panel. Separate music / SFX / voice volumes.
- **A funny narrator.** Sheriff Cluck has ~40 pre-generated voice lines (ElevenLabs text-to-speech, committed as mp3 so the game needs no key to run). On the TV he "talks" from a speech bubble; on phones the lines show as captions.
- **A real TV view.** Big type, a QR code in the corner, a stage that shrinks to fit any screen size, Sheriff Cluck bottom-left, podium and awards at the end.
- **Round variety**: three acts, Quickdraw rounds, the two-question Final Cluck, double-cross, truth streaks, sharp-eye bonus, funniest-lie likes, a live **audience** mode (up to 40 viewers who vote and score), a results screen with awards (Best Liar, Truth Detector, Hot Streak, Lie Detector, Double Crosser, Funniest Lie) and a **share-picture** you can save or share.
- **Too-close detection** (case, plurals, typos, number words, partial matches) and a **family-friendly filter** that also catches leetspeak and spaced letters. Bible questions are optional. Memes live only as tiny Easter eggs.
- **Never stalls**: every step has a timer. Whatever you typed is auto-submitted at zero, missing lies are skipped, missing picks score nothing.
- **Reconnects**: refresh or lose signal and you come back to your lie, your pick, your score and (if you were host) your crown. Rooms survive short disconnects: a room lives until 10 minutes after its last connection leaves. A "reconnecting…" banner shows while the socket is down.
- **Server restarts**: rooms live in memory, so a restart ends them. Connected players get a heads-up notice on shutdown, and a player whose room is gone sees a friendly "the game server restarted" dialog with a button to start a new room, instead of a broken screen.
- Host tools: crown (auto-passes if the host leaves), kick, 5/7/10 rounds, Chill/Normal/Hasty pace, Bible toggle. Late joiners can hop in from the next question.

## Run it

```bash
npm install
npm start            # http://localhost:4848  (PORT env var overrides)
```

Open it on a few phones/tabs, and `/tv` on a big screen. To play with friends outside your network, put a tunnel in front of it (`cloudflared tunnel --url http://localhost:4848`) or deploy it.

Environment variables: `PORT`, `MIN_PLAYERS` (default 2), `TIME_SCALE` (multiply all timers, e.g. `0.2` for fast demos), `GRACE_MS`.

`render.yaml` is a Render Blueprint (**New → Blueprint** → this repo). Node 20+, build `npm install`, start `npm start`, health check `/health`. Render's free tier sleeps and restarts, which ends in-memory rooms (see above).

## Tests

```bash
npm test               # node --test: scoring, streaks, audience, twins, too-close, profanity, bank integrity, round flow, reconnect, restart, kick, TV, final...
npm run test:browser   # real headless Chrome: audio unlock on phone/TV autoplay rules, TV fits 1280x720 and 1920x1080 in every phase, refresh mid-game
npm run playtest       # 8 socket bots with different habits (eager, slow, cheeky, refresher, idle, liker) + a TV screen play a whole game; checks every point is explained
npm run screens        # drives Chrome through a full game on phone and TV sizes and saves screenshots to /workspace/truth-or-cluck-screens/v2
```

A ready-to-use GitHub Actions workflow is in `docs/ci.yml.example` (copy it to `.github/workflows/ci.yml`; it runs `npm test` and the browser checks).

## Facts, sources and the narrator

Each row in `lib/bank/<category>.js` is `[text, answer, alts, houseLies, sourceUrl, evidenceKeywords]`. `npm run verify` fetches each source page and requires the evidence keywords near the answer; the result is stored in `lib/bank/VERIFIED.json`, and a test fails if any fact is missing a source or isn't verified. Drop anything you can't back up.

Narrator lines live in `scripts/voice-lines.js`. `ELEVENLABS_API_KEY=… npm run voice` generates only the missing clips into `public/voice/`. The key is read from the environment and never written anywhere.

## Layout

```
server.js            Express + Socket.IO rooms, phases, timers, per-viewer state (createGameServer is exported for tests)
lib/bank/*.js        the sourced fact bank, one file per category (+ VERIFIED.json)
lib/questions.js     bank loader + picker       lib/twins.js  Final Cluck twin pairs
lib/text.js          normalising, too-close detection, profanity filter
lib/game.js          option building and scoring (pure functions)
public/              index.html, style.css, app.js (one UI for phone + TV), audio.js (music, SFX, narrator), voice/
test/                node:test suites + test/browser (real Chrome)
scripts/             playtest, screens, verify-facts, gen-voice, helpers
```

Built with ❤️ by Roch Games · Jesus loves you ♥
