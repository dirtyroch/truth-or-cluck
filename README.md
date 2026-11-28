# 🐔 Truth or Cluck

**Bluff it. Pick it. Crow about it.**

A bluffing trivia party game for 2–10 friends and family. Every question is a weird-but-true fact with a blank in it. Everyone secretly writes a fake answer, all the answers get shuffled together with the real one, and you try to spot the truth without falling for your friends' lies.

Phone-first, no accounts, no downloads. Play with everyone on their own phone, or put the optional **shared TV screen** on a laptop or TV for the big reveal. Sister game to [Roch-a-Doodle](https://github.com/dirtyroch/doodle-drift) (same lobby, rooster branding and Render deploy).

> Original game, original questions, original art and sounds. Inspired by the general "bluffing trivia" party-game idea, not a copy of any particular product.

## How to play

1. One person taps **Start a room**. Everyone else joins with the 4-letter code, the invite link, or by scanning the QR code on the TV screen.
2. A question shows with a blank: *"The famous King Ranch in South Texas is larger than the entire state of ____."*
3. Everyone writes a **believable lie**. Stuck? Tap **🐔 Lie for me**. If your lie is too close to the real answer you get a "that's too close, try again".
4. Everything is shuffled together (plus a house lie or two from the coop). Pick the one you think is true. You can't pick your own lie.
5. The reveal shows who wrote each lie, who fell for it, and the truth. Tap 👍 on the funniest lies.
6. Scoreboard, next question. The **last question is worth double**. Winner gets the podium and confetti.

| Points | |
|---|---|
| Pick the truth | **+500** |
| Each player fooled by your lie | **+250** (per player) |
| Thumbs-up on your lie | **+100** each |
| Final question | **×2** on truth and fooled points |

## Features

- **162 original, verified-true facts** across Texas 🤠, BBQ 🔥, food 🍔, animals 🦎, history 📜, Bible 📖, sports 🏈 and the wide world 🌎. Each has house lies for the *Lie for me* button. Bible questions can be switched off in the lobby. No question repeats within a game or a rematch.
- **Too-close detection**: case, punctuation, plurals, typos, number words ("twelve" = 12), partial matches ("Gloucester" vs "Double Gloucester") and accepted alternative answers all count as too close.
- **Basic family-friendly filter** on lies and nicknames that also catches leetspeak (`sh1t`), spaced letters (`f u c k`), stretched words and masked letters (`f*ck`), without blocking innocent words (roosters, "Scunthorpe", "shiitake").
- **Never stalls**: every step has a timer. Whatever you typed is auto-submitted at zero, missing lies are simply skipped, missing picks score nothing, and the game keeps moving. Offline players don't hold anyone up. The host can ⏭ skip ahead.
- **Reconnects**: refresh or lose signal and you come back with your lie, your pick, your score and (if you were host) your crown.
- **Host tools**: host crown (auto-passes if the host leaves), kick players (in the lobby or mid-game), question count (5 / 7 / 10), pace (Chill / Normal / Hasty), Bible on/off, skip ahead, play again.
- **Shared screen**: open `/tv` on a laptop or TV to create a room (or `/tv/CODE` for an existing one). It shows the code and a QR code, the question, who has locked in, the answers, the animated reveal and the scoreboard. It never shows who wrote what before the reveal. First player to join a TV-created room becomes the host.
- **Late joiners** can hop into a game in progress and play from the next question.
- Reveal animation (cards flip in least-fooling first, the truth last), reactions that float up, count-up scoreboard, podium, awards (Best Liar, Truth Detector, Funniest Lie), sound effects (WebAudio, mutable).
- Christian-friendly: Bible trivia sprinkled in, rooster mascot, no mean-spirited content.

## Run it

```bash
npm install
npm start            # http://localhost:4848  (PORT env var overrides)
```

Then open it on a few phones/tabs. To play with friends outside your network, put a tunnel in front of it (`cloudflared tunnel --url http://localhost:4848`) or deploy it.

Environment variables: `PORT`, `MIN_PLAYERS` (default 2), `TIME_SCALE` (multiply all timers, e.g. `0.2` for fast demos).

## Deploy to Render (free)

`render.yaml` is a Render Blueprint: **New → Blueprint** and point it at this repo. By hand: Node 20, build `npm install`, start `npm start`, health check `/healthz`, free instance. The server keeps rooms in memory in a single process, so run **one** instance. The free tier sleeps after ~15 minutes idle (first visit takes ~30-60 s to wake) and a redeploy or sleep ends games in progress.

## Tests and playtest

```bash
npm test             # node --test: scoring, too-close, profanity, question bank, round flow, reconnect, kick, TV, final...
npm run playtest     # headless multi-client game: 8 bots with different habits (eager, slow, cheeky, refresher, idle, liker) + a TV screen
node scripts/playtest.js 5 7     # 5 players, 7 questions
npm run screens      # drives real headless Chrome (puppeteer-core + google-chrome) through a game and saves screenshots to /workspace/truth-or-cluck-screens
```

`scripts/playtest.js` independently recomputes every round's points from the reveal and compares them with the scoreboard, checks all clients agree, that options never repeat, that no phase stalls, and exercises refreshes, too-close and profane lies, a kicked player and a late joiner.

## Layout

```
server.js          Express + Socket.IO rooms, phases, timers, views (createGameServer is exported for tests)
lib/questions.js   the 162-question bank + picker
lib/text.js        normalising, too-close detection, profanity filter
lib/game.js        option building and scoring (pure functions)
public/            index.html, style.css, app.js (one UI for phone + TV), sfx.js
test/              node:test suites
scripts/           playtest.js (bots), screens.js (headless Chrome screenshots)
```

## Adding questions

Add a line to `lib/questions.js`: `[category, 'Sentence with exactly one ____ blank.', 'truth', ['other accepted answers'], ['4+ house lies']]`. `npm test` checks the blank, that no house lie is too close to the truth, and that nothing trips the filter. Only add facts you have verified from a reliable source.

Built with ❤️ by Roch Games · Jesus loves you ♥
