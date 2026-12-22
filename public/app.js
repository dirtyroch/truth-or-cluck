(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const EMOJIS = ['🐔', '🐓', '🐣', '🐷', '🐮', '🐴', '🦆', '🐑', '🐐', '🦃', '🐶', '🐱', '🦊', '🐸', '🐼', '🐙', '🦄', '🐢'];
  const COLORS = ['#ff6b5b', '#ffb238', '#ffe066', '#5ad1a7', '#4cc9f0', '#7b8cff', '#c77dff', '#ff7eb6', '#9bdb4d', '#f4a261'];
  const REACTIONS = ['😂', '😱', '👏', '🔥', '🐔'];
  const isTV = location.pathname === '/tv' || location.pathname.startsWith('/tv/');
  if (isTV) document.body.classList.add('tv');

  // ---------- identity ----------
  let playerId = sessionStorage.getItem('tc-pid');
  if (!playerId) { playerId = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); sessionStorage.setItem('tc-pid', playerId); }
  const profile = JSON.parse(localStorage.getItem('tc-profile') || 'null') || {
    name: '', avatar: { emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)], color: COLORS[Math.floor(Math.random() * COLORS.length)] },
  };
  const saveProfile = () => localStorage.setItem('tc-profile', JSON.stringify(profile));

  // ---------- state ----------
  const S = { st: null, offset: 0, key: {}, rv: null, autoSent: false, lastTick: -1, confettiFor: null, joined: false, code: null, bootChanged: false, said: {}, tension: false, tapped: 0 };
  const socket = io({ transports: ['websocket', 'polling'] });
  const now = () => Date.now() + S.offset;
  const me = () => S.st && S.st.you;
  const isHost = () => !!(S.st && S.st.you && S.st.hostId === S.st.you);
  const isAud = () => !!(S.st && S.st.audience);
  const person = (id) => (S.st && S.st.people[id]) || { name: '???', avatar: { emoji: '🐔', color: '#ffd43b' } };
  const avatar = (p, cls = '') => `<span class="avatar ${cls}" style="background:${esc(p.avatar.color)}">${esc(p.avatar.emoji)}</span>`;
  const nameOf = (id) => esc(person(id).name);

  let toastT;
  function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
  function banner(msg) { const b = $('#banner'); if (!msg) return b.classList.add('hidden'); b.textContent = msg; b.classList.remove('hidden'); }
  let curScreen = null;
  function show(id) { if (curScreen !== id) { curScreen = id; window.scrollTo(0, 0); } $$('.screen').forEach(s => s.classList.toggle('hidden', s.id !== id)); }
  function questionHTML(text, fill) {
    const parts = esc(text).split('____');
    const blank = fill ? `<span class="blank filled">${esc(fill)}</span>` : '<span class="blank">?????</span>';
    return parts[0] + blank + (parts[1] || '');
  }
  function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  // ---------- home ----------
  function buildHome() {
    $('#name-input').value = profile.name || '';
    const ep = $('#emoji-picker'); ep.innerHTML = EMOJIS.map(e => `<button type="button" data-e="${e}" aria-label="Avatar ${e}">${e}</button>`).join('');
    const cp = $('#color-picker'); cp.innerHTML = COLORS.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('');
    const refresh = () => {
      $$('#emoji-picker button').forEach(b => b.classList.toggle('sel', b.dataset.e === profile.avatar.emoji));
      $$('#color-picker button').forEach(b => b.classList.toggle('sel', b.dataset.c === profile.avatar.color));
      const a = $('#avatar-preview'); a.textContent = profile.avatar.emoji; a.style.background = profile.avatar.color;
    };
    ep.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; profile.avatar.emoji = b.dataset.e; saveProfile(); refresh(); Sfx.play('tap'); };
    cp.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; profile.avatar.color = b.dataset.c; saveProfile(); refresh(); Sfx.play('tap'); };
    $('#avatar-preview').onclick = () => { profile.avatar.emoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)]; profile.avatar.color = COLORS[Math.floor(Math.random() * COLORS.length)]; saveProfile(); refresh(); Sfx.play('tap'); };
    refresh();
    $('#name-input').oninput = (e) => { profile.name = e.target.value.slice(0, 16); saveProfile(); };
    $('#code-input').oninput = (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); };
    $('#create-btn').onclick = () => {
      Sfx.unlock(); Sfx.play('tap');
      if (!profile.name.trim()) { $('#home-error').textContent = 'Pick a nickname first.'; $('#name-input').focus(); return; }
      sessionStorage.setItem('tc-aud', '');
      socket.emit('create', { name: profile.name, avatar: profile.avatar, playerId }, (r) => afterJoin(r, '#home-error'));
    };
    if (/[?&]aud=1/.test(location.search)) $('#aud-input').checked = true;
    $('#join-form').onsubmit = (e) => {
      e.preventDefault(); Sfx.unlock(); Sfx.play('tap');
      const code = $('#code-input').value.trim().toUpperCase();
      if (!profile.name.trim()) { $('#home-error').textContent = 'Pick a nickname first.'; $('#name-input').focus(); return; }
      if (code.length !== 4) { $('#home-error').textContent = 'Room codes have 4 letters.'; $('#code-input').focus(); return; }
      const audience = $('#aud-input').checked;
      sessionStorage.setItem('tc-aud', audience ? '1' : '');
      socket.emit('join', { code, name: profile.name, avatar: profile.avatar, playerId, audience }, (r) => afterJoin(r, '#home-error'));
    };
    wireMascot();
  }
  // tiny Easter eggs: Sheriff Cluck has opinions
  const SAYS = ['Howdy!', 'Bwuk.', 'Much lie. Very bluff. Wow.', 'This is fine. 🔥', 'Stay hydrated, y\'all.', 'Never gonna lie to you.', 'Is this a... truth?', 'I\'m not fat, I\'m fluffy.', 'Everything\'s bigger in Texas, even my ego.', 'Tip of the hat to ya!', 'Bluff it. Pick it. Crow about it!'];
  function sheriffReact(kind) {
    const m = $('#mascot'); if (!m) return;
    m.classList.remove('hop', 'tip'); void m.offsetWidth; m.classList.add(kind === 'tip' ? 'tip' : 'hop');
  }
  function wireMascot() {
    const m = $('#mascot'); if (!m || m.dataset.wired) return;
    m.dataset.wired = '1';
    m.setAttribute('role', 'button'); m.setAttribute('tabindex', '0');
    const tap = () => {
      S.tapped++; Sfx.unlock(); Sfx.play(S.tapped % 3 === 0 ? 'crow' : 'cluck');
      const line = SAYS[(S.tapped - 1) % SAYS.length];
      showCaption(line, 2800);
      sheriffReact(S.tapped % 2 ? 'hop' : 'tip');
      if (S.tapped === 7) { confetti(); toast('🌵 You found the secret cactus. Yee-haw!', 2600); }
    };
    m.addEventListener('click', tap);
    m.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
  }
  wireMascot(); // wire right away, even before the socket connects
  function afterJoin(r, errSel) {
    if (!r || r.error) { if (errSel) { $(errSel).textContent = (r && r.error) || 'Could not join.'; } return false; }
    S.joined = true; S.code = r.code;
    sessionStorage.setItem('tc-room', r.code);
    history.replaceState(null, '', '/r/' + r.code);
    S.audienceJoin = !!r.audience;
    if (r.audience && !r.rejoined) toast('🎟️ You\'re in the audience! Vote on every question and cheer them on.', 3600);
    if (r.late) toast('You jumped into a game in progress. You\'ll play from the next question!', 3600);
    return true;
  }
  function goHome(msg) {
    S.st = null; S.joined = false; S.code = null; sessionStorage.removeItem('tc-room');
    if (location.pathname !== '/') history.replaceState(null, '', '/');
    document.body.dataset.phase = 'home';
    $('#room-chip').classList.add('hidden');
    show('screen-home');
    Sfx.setPolicy({ music: true, voice: true });
    Sfx.music('lobby');
    $('#home-error').textContent = msg || '';
  }

  // ---------- connection ----------
  socket.on('hello', (h) => {
    const prev = sessionStorage.getItem('tc-boot');
    S.bootChanged = !!(prev && prev !== h.boot);
    sessionStorage.setItem('tc-boot', h.boot);
  });
  socket.on('connect', () => { banner(''); bootstrap(); });
  const LOST = 'Connection lost. Your seat and score are saved, reconnecting…';
  socket.on('disconnect', () => banner(LOST));
  socket.io.on('reconnect_attempt', () => banner(LOST));
  socket.on('notice', (n) => { if (n && n.restarting) banner('The game server is restarting for an update. Hang tight! If your room closes we\'ll help you start a new one.'); });
  function showRestart(why) {
    if (isTV) return;
    $('#rm-text').textContent = why || 'The server restarted (or the room sat empty for a while), so your old room closed. Nobody did anything wrong. Start a fresh room and your friends can hop back in.';
    $('#restart-modal').classList.remove('hidden');
    $('#rm-new').onclick = () => { $('#restart-modal').classList.add('hidden'); goHome(); setTimeout(() => $('#create-btn').click(), 50); };
    $('#rm-close').onclick = () => { $('#restart-modal').classList.add('hidden'); goHome(); };
  }
  socket.on('kicked', (k) => {
    if (k && k.soft) { banner('This game is open in another tab, so this one paused.'); S.st = null; return; }
    goHome((k && k.reason) || 'You left the room.');
  });

  function bootstrap() {
    if (isTV) return bootTV();
    const urlCode = ((location.pathname.match(/^\/r\/([A-Za-z]{4})/) || [])[1] || '').toUpperCase();
    const saved = sessionStorage.getItem('tc-room');
    const code = urlCode || saved;
    if (code && saved === code && profile.name) {
      socket.emit('join', { code, name: profile.name, avatar: profile.avatar, playerId, audience: !!sessionStorage.getItem('tc-aud') }, (r) => {
        if (r && r.ok) afterJoin(r);
        else if (r && /No room/.test(r.error || '')) { goHome(''); if (saved === code) showRestart(S.bootChanged ? 'The game server restarted, so your old room closed. Nobody did anything wrong. Start a fresh room and your friends can hop back in.' : ''); }
        else goHome(r && r.error ? r.error : '');
      });
    } else if (!S.st) {
      goHome();
      if (urlCode) $('#code-input').value = urlCode;
    }
  }
  function bootTV() {
    show('screen-tv-wait');
    const urlCode = ((location.pathname.match(/^\/tv\/([A-Za-z]{4})/) || [])[1] || '').toUpperCase();
    const saved = sessionStorage.getItem('tc-tv');
    const code = urlCode || saved;
    const done = (r) => { if (r && r.ok) { sessionStorage.setItem('tc-tv', r.code); history.replaceState(null, '', '/tv/' + r.code); } };
    if (code) socket.emit('watch', { code }, (r) => { if (r && r.ok) done(r); else { sessionStorage.removeItem('tc-tv'); socket.emit('createDisplay', {}, done); } });
    else socket.emit('createDisplay', {}, done);
  }

  // ---------- state routing ----------
  socket.on('state', (s) => {
    S.st = s; S.offset = s.now - Date.now();
    document.body.dataset.phase = s.phase;
    const chip = $('#room-chip'); chip.textContent = s.code; chip.classList.remove('hidden');
    $$('.host-only').forEach(e => e.classList.toggle('hidden', !isHost()));
    $$('.guest-only').forEach(e => e.classList.toggle('hidden', isHost()));
    const route = { lobby: renderLobby, write: renderWrite, pick: renderPick, reveal: renderReveal, standings: renderStandings, final: renderFinal }[s.phase];
    if (route) route(s);
    renderReactions();
    director(s);
    chrome(s);
  });

  // ---------- audio director: which music, which narrator line, who plays what ----------
  const TRACK = { lobby: 'lobby', write: 'write', pick: 'pick', reveal: 'reveal', standings: 'reveal', final: 'final' };
  function director(s) {
    const mainSpeaker = isTV || (isHost() && !s.tv);   // the TV, or the host's phone when there is no TV
    Sfx.setPolicy({ music: mainSpeaker, voice: mainSpeaker });
    const r = s.round;
    let track = TRACK[s.phase] || 'lobby';
    if (r && r.kind === 'twin' && (s.phase === 'write' || s.phase === 'pick')) track = 'finale';
    Sfx.music(track);
    // narrator, once per moment
    const k = (name) => { const key = `${s.code}:${name}`; if (S.said[key]) return false; S.said[key] = 1; return true; };
    if (!mainSpeaker) return;
    if (s.phase === 'lobby') {
      if (k('welcome')) setTimeout(() => Sfx.say('welcome', { priority: 2 }), 900);
      if (s.players.length < 3 && k('lobby')) setTimeout(() => { if (S.st && S.st.phase === 'lobby') Sfx.say('lobby', { priority: 1 }); }, 14000);
    } else if (r && s.phase === 'write') {
      if (r.idx === 0) { if (k('start')) Sfx.say('start', { priority: 2 }); }
      else if (r.kind === 'twin') { if (k('twin' + r.idx)) Sfx.say('twin', { priority: 3 }); }
      else if (r.kind === 'quick') { if (k('quick')) Sfx.say('quick', { priority: 3 }); }
      else if (r.act === 2 && k('act2')) Sfx.say('write2', { priority: 2 });
      else if (r.idx % 2 === 1 && k('w' + r.idx)) Sfx.say('write', { priority: 1 });
    } else if (r && s.phase === 'pick') {
      if (r.part === 2) { if (k('pick2')) Sfx.say('pick2', { priority: 2 }); }
      else if (s.crowd.count > 0 && k('crowd')) Sfx.say('crowd', { priority: 2 });
      else if (r.idx % 2 === 0 && k('p' + r.idx)) Sfx.say('pick', { priority: 1 });
    } else if (r && s.phase === 'standings') {
      const ds = Object.values(r.deltas || {});
      if (ds.some(d => d.double) && k('double' + r.idx)) Sfx.say('double', { priority: 3 });
      else if (s.players.some(p => p.streak >= 3) && k('streak' + r.idx)) Sfx.say('streak', { priority: 2 });
      else if (r.idx % 3 === 1 && k('st' + r.idx)) Sfx.say('standings', { priority: 1 });
    } else if (s.phase === 'final') {
      if (k('final')) { Sfx.say('final', { priority: 3 }); setTimeout(() => Sfx.say('win', { priority: 2 }), 4200); setTimeout(() => Sfx.say('again', { priority: 1 }), 16000); }
    }
  }
  // captions for whatever the narrator says (TV and host phone)
  let capT;
  function hideCaption() {
    const c = $('#caption'); c.classList.remove('show');
    const sh = $('#tv-sheriff'); if (sh) sh.classList.remove('talking');
    clearTimeout(capT); setTimeout(() => { if (!c.classList.contains('show')) c.classList.add('hidden'); }, 400);
  }
  function showCaption(text, ms = 3500) {
    const c = $('#caption'); $('#caption-text').textContent = text; c.classList.remove('hidden'); c.classList.add('show');
    const sh = $('#tv-sheriff'); if (sh) sh.classList.add('talking');
    sheriffReact(Math.random() < 0.5 ? 'hop' : 'tip');
    clearTimeout(capT); capT = setTimeout(hideCaption, isTV ? Math.max(ms, 5000) : ms);
  }
  // dur used to be multiplied by 1000 again, so the bubble stayed up for ~an hour and covered the Join form.
  Sfx.onSay = (text, dur) => showCaption(text, Math.min(3500, Math.max(2600, (Number(dur) || 3200) * 0.7)));
  $('#caption').addEventListener('click', hideCaption);
  $('#caption').setAttribute('title', 'Tap to dismiss');
  // little extras: TV corner QR, act splash, audience chip, tap-to-start nudge
  function chrome(s) {
    const corner = $('#tv-corner'); const show = isTV && s.phase !== 'lobby';
    corner.classList.toggle('hidden', !show);
    if (show) { $('#tv-code').textContent = s.code; const q = $('#tv-qr'); const src = `/qr/${s.code}.svg`; if (q.getAttribute('src') !== src) q.src = src; }
    const chip = $('#room-chip'); chip.textContent = s.audience ? `${s.code} · 🎟️ ${s.crowd.you}` : s.code;
    const r = s.round;
    if (r && s.phase === 'write') {
      const key = `${s.code}:${r.idx}`;
      if (S.splashFor !== key) {
        S.splashFor = key;
        if (r.idx === 0) splash('Round 1', 'Let\'s bluff!', 'Write a lie. Spot the truth. Fool your friends.', 'start');
        else if (r.kind === 'twin') splash('The big finish', 'FINAL CLUCK ×3', 'ONE lie has to fool them on TWO questions', 'twin');
        else if (r.kind === 'quick') splash('Quickdraw!', '⚡ Half the time', 'Type fast, cowpokes', 'quick');
        else if (r.act === 2 && (r.idx === 0 || S.lastAct !== 2)) splash('Act two', 'DOUBLE POINTS ×2', 'Every point counts twice from here', 'start');
        S.lastAct = r.act;
      }
    }
    if (r && s.phase === 'pick' && r.part === 2) {
      const key = `${s.code}:${r.idx}`; if (S.splashFor !== key) { S.splashFor = key; splash('Part two', 'SAME LIES', 'Did your lie fool them again? Double cross = +500', 'quick'); }
    }
  }
  let splashT;
  function splash(kicker, title, sub, sfx) {
    const el = $('#splash'); $('#splash-kicker').textContent = kicker; $('#splash-title').textContent = title; $('#splash-sub').textContent = sub;
    el.classList.remove('hidden'); el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    if (sfx) Sfx.play(sfx);
    clearTimeout(splashT); splashT = setTimeout(() => el.classList.add('hidden'), 2300);
  }

  // ---------- lobby ----------
  function renderLobby(s) {
    show('screen-lobby');
    S.key = {};
    $('#lobby-code').textContent = s.code;
    const link = `${location.origin}/r/${s.code}`;
    $('#join-url').textContent = isTV ? `${location.host}  ·  code ${s.code}` : link.replace(/^https?:\/\//, '');
    const qr = $('#qr'); const qsrc = `/qr/${s.code}.svg`; if (qr.getAttribute('src') !== qsrc) qr.src = qsrc;
    $('#copy-link').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Invite link copied!'); } catch { prompt('Copy this link:', link); } };
    if (navigator.share && !isTV) { const sh = $('#share-link'); sh.classList.remove('hidden'); sh.onclick = () => navigator.share({ title: 'Truth or Cluck', text: `Join my Truth or Cluck game! Room ${s.code}`, url: link }).catch(() => {}); }
    $('#tv-open').onclick = () => window.open(`/tv/${s.code}`, '_blank');
    const n = s.players.length;
    if (S.lastN != null && n > S.lastN) Sfx.play('join');
    S.lastN = n;
    const cl = $('#crowd-line'); cl.classList.toggle('hidden', !s.crowd.count); cl.textContent = `🎟️ ${s.crowd.count} in the audience`;
    $('#player-count').textContent = `(${n}/${s.maxPlayers})`;
    const list = $('#player-list');
    const slots = Math.max(4, n);
    const items = s.players.map(p => `<li class="player ${p.id === s.you ? 'me' : ''} ${p.isBot ? 'bot' : ''} ${p.connected ? '' : 'off'}" data-id="${p.id}">
      ${p.id === s.hostId ? '<span class="crown" title="Host">👑</span>' : ''}${avatar(p)}<span class="pname">${esc(p.name)}${p.id === s.you ? ' (you)' : ''}${p.isBot ? ' <span class="bot-badge">BOT</span>' : ''}</span>
      ${isHost() && p.id !== s.you ? `<button class="kick" data-kick="${p.id}" data-bot="${p.isBot ? '1' : ''}" title="Remove ${esc(p.name)}" aria-label="Remove ${esc(p.name)}">✕</button>` : ''}</li>`);
    for (let i = n; i < slots; i++) items.push('<li class="player empty">Waiting…</li>');
    list.innerHTML = items.join('');
    list.onclick = (e) => {
      const b = e.target.closest('[data-kick]');
      if (!b) return;
      if (b.dataset.bot === '1' || confirm('Remove this player from the room?')) { Sfx.play('tap'); socket.emit('kick', b.dataset.kick); }
    };
    const addBotBtn = $('#add-bot-btn');
    if (addBotBtn) {
      addBotBtn.disabled = n >= s.maxPlayers;
      addBotBtn.onclick = () => {
        Sfx.unlock(); Sfx.play('tap');
        $('#lobby-error').textContent = '';
        socket.emit('addBot', {}, (r) => { if (r && r.error) $('#lobby-error').textContent = r.error; });
      };
    }

    const host = isHost();
    const seg = (el, opts, cur, key) => {
      el.innerHTML = opts.map(([v, label]) => `<button type="button" data-v="${v}" class="${v === cur ? 'sel' : ''}" ${host ? '' : 'disabled'}>${label}</button>`).join('');
      el.onclick = (e) => { const b = e.target.closest('button'); if (b && host) { Sfx.play('tap'); socket.emit('settings', { [key]: Number(b.dataset.v) }); } };
    };
    seg($('#rounds-list'), s.roundChoices.map(r => [r, r === 5 ? '5 · Quick' : r === 7 ? '7 · Classic' : '10 · Long']), s.settings.rounds, 'rounds');
    seg($('#pace-list'), [[1.5, '🐢 Chill'], [1, '🙂 Normal'], [0.75, '🐇 Hasty']], s.settings.pace, 'pace');
    const bt = $('#bible-toggle'); bt.checked = s.settings.bible; bt.disabled = !host;
    bt.onchange = () => socket.emit('settings', { bible: bt.checked });
    const hostName = s.players.find(p => p.id === s.hostId);
    $('#settings-note').textContent = host ? 'You\'re the host. Pick the settings, then start when everyone is in.' : (hostName ? `${hostName.name} is the host and picks the settings.` : 'Waiting for a host…');
    const sb = $('#start-btn');
    sb.classList.toggle('hidden', !host);
    sb.disabled = n < s.minPlayers;
    sb.onclick = () => { Sfx.unlock(); $('#lobby-error').textContent = ''; socket.emit('start', {}, (r) => { if (r && r.error) $('#lobby-error').textContent = r.error; }); };
    $('#start-hint').textContent = isAud() ? 'You\'re in the audience. Sit back, the host will start the game!' : host
      ? (n < s.minPlayers ? `Need at least ${s.minPlayers} players — tap "🤖 + Add Bot" or share the code!` : n < 3 ? 'Ready to roll! Add another bot or friend for extra chaos.' : `${n} players ready. Let's go!`)
      : (isTV && !hostName ? 'Scan the QR code or open this site on your phone and enter the code.' : 'Waiting for the host to start…');
    $('#leave-btn').onclick = leave;
  }
  function leave() { socket.emit('leave'); goHome(); }

  // ---------- timers ----------
  function setTimer(el, deadline, duration) {
    if (!el) return;
    const left = Math.max(0, deadline - now());
    const frac = duration ? Math.min(1, left / duration) : 0;
    el.querySelector('.timer-fill').style.transform = `scaleX(${frac})`;
    const secs = Math.ceil(left / 1000);
    el.querySelector('.timer-text').textContent = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : `${secs}s`;
    el.classList.toggle('warn', secs <= 20 && secs > 8);
    el.classList.toggle('urgent', secs <= 8 && left > 0);
  }
  setInterval(() => {
    const s = S.st; if (!s || !s.round) return;
    const r = s.round;
    if (s.phase === 'write') {
      setTimer($('#w-timer'), r.deadline, r.duration);
      const left = r.deadline - now();
      const input = $('#w-input');
      // auto-submit whatever is typed just before time runs out
      if (!S.autoSent && left < 400 && r.isParticipant && r.myLie == null && input.value.trim() && !isTV) { S.autoSent = true; emitLie(true); }
      const secs = Math.ceil(left / 1000);
      if (secs <= 5 && secs > 0 && secs !== S.lastTick && r.myLie == null && !isTV && r.isParticipant) { S.lastTick = secs; Sfx.play('tick', secs); }
    } else if (s.phase === 'pick') {
      setTimer($('#p-timer'), r.deadline, r.duration);
      const secs = Math.ceil((r.deadline - now()) / 1000);
      if (secs <= 5 && secs > 0 && secs !== S.lastTick && r.myPick == null && !isTV) { S.lastTick = secs; Sfx.play('tick', secs); }
    }
    // suspense music over the last seconds of a timer (on whichever device plays the music)
    const left = (s.phase === 'write' || s.phase === 'pick') ? (r.deadline - now()) / 1000 : 99;
    Sfx.tension(left <= 8 && left > 0 && r.kind !== 'twin');
  }, 100);

  // ---------- who row ----------
  function whoRow(el, s, doneIds, only) {
    const r = s.round;
    const ids = r.participants.filter(id => s.people[id] && s.players.some(p => p.id === id));
    el.innerHTML = ids.map(id => {
      const p = s.players.find(x => x.id === id);
      const done = doneIds.includes(id);
      return `<li class="who ${done ? 'done' : ''} ${p.connected ? '' : 'off'}">${avatar(p, 'sm')}<span class="n">${esc(p.name)}</span></li>`;
    }).join('');
  }

  // ---------- write ----------
  function headPills(prefix, s) {
    const r = s.round;
    $(`#${prefix}-count`).textContent = r.kind === 'twin' ? `Round ${r.no} of ${r.rounds}` : `Round ${r.no} of ${r.rounds}`;
    const c = $(`#${prefix}-cat`); if (c) c.textContent = `${r.catIcon} ${r.catLabel}`;
    const a = $(`#${prefix}-act`);
    const actText = r.kind === 'quick' ? '⚡ Quickdraw' : r.kind === 'twin' ? `Part ${r.part} of 2` : r.act === 2 ? 'Act 2' : '';
    a.classList.toggle('hidden', !actText); a.textContent = actText;
    const m = $(`#${prefix}-mult`); m.classList.toggle('hidden', r.mult <= 1);
    m.textContent = r.mult > 1 ? (r.kind === 'twin' ? `FINAL CLUCK ×${r.mult}` : `×${r.mult}`) : '';
    document.body.dataset.act = r.kind === 'twin' ? 'twin' : String(r.act);
  }
  function renderWrite(s) {
    show('screen-write');
    const r = s.round;
    const key = `w${s.code}:${r.idx}`;
    headPills('w', s);
    const fresh = S.key.write !== key;
    if (fresh) {
      S.key = { write: key }; S.autoSent = false; S.lastTick = -1;
      $('#w-question').innerHTML = questionHTML(r.text);
      const q2 = $('#w-question2'), tag = $('#w-twin-tag');
      q2.classList.toggle('hidden', !(r.twin && r.part === 1)); tag.classList.toggle('hidden', !(r.twin && r.part === 1));
      if (r.twin && r.part === 1) { $('#w-question').innerHTML = '<span class="qn">1</span> ' + questionHTML(r.twin.texts[0]); q2.innerHTML = '<span class="qn">2</span> ' + questionHTML(r.twin.texts[1]); tag.textContent = 'One lie · two questions · triple points'; }
      const inp = $('#w-input'); inp.value = ''; $('#w-chars').textContent = '0/42'; $('#w-error').textContent = '';
      Sfx.play('flip');
      if (!isTV && r.isParticipant) setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch { /* ignore */ } }, 350);
    }
    const locked = r.myLie != null;
    const canWrite = r.isParticipant && !isTV && !isAud();
    $('#w-half').classList.toggle('hidden', !(canWrite && locked && r.myHalf));
    $('#w-form').classList.toggle('hidden', !canWrite || locked);
    $('#w-locked').classList.toggle('hidden', !canWrite || !locked);
    if (locked) $('#w-locked-text').textContent = r.myLie;
    const note = $('#w-note');
    if (isTV) { note.classList.remove('hidden'); note.innerHTML = '📱 Grab your phone and write a lie that sounds true!'; }
    else if (isAud()) { note.classList.remove('hidden'); note.innerHTML = '🎟️ You\'re in the audience! Watch them sweat, then vote on the real answer.'; }
    else if (!r.isParticipant) { note.classList.remove('hidden'); note.innerHTML = '👀 You jumped in mid-question. Watch this one, then play from the next!'; }
    else note.classList.add('hidden');
    $('#w-who-label').textContent = `${r.submitted.length} of ${r.participants.length} lies locked in`;
    whoRow($('#w-who'), s, r.submitted);
    if (fresh) wireWrite();
    setTimer($('#w-timer'), r.deadline, r.duration);
  }
  function emitLie(auto) {
    const r = S.st && S.st.round; if (!r || isAud()) return;
    const inp = $('#w-input'); const text = inp.value.trim();
    const err = $('#w-error');
    if (!text) { if (!auto) { err.textContent = 'Write a lie first, or tap “Lie for me”!'; shake(err); Sfx.play('err'); } return; }
    socket.emit('lie', { text, idx: r.idx, auto: !!auto }, (res) => {
      if (res && res.error) { if (!auto) { err.textContent = res.error; shake(err); Sfx.play('err'); inp.focus(); } else { S.autoSent = false; } return; }
      err.textContent = ''; Sfx.play('lock');
      if (res && res.half) toast('Lie for me pays half. Tweak it to make it yours!', 2400);
    });
  }
  function wireWrite() {
    const inp = $('#w-input');
    inp.oninput = () => { $('#w-chars').textContent = `${inp.value.length}/42`; $('#w-error').textContent = ''; };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); emitLie(false); } };
    $('#w-submit').onclick = () => { Sfx.unlock(); emitLie(false); };
    $('#w-suggest').onclick = () => {
      Sfx.unlock(); Sfx.play('tap');
      socket.emit('suggest', {}, (res) => {
        if (res && res.text) { inp.value = res.text; toast('Tweak it to make it yours (an untouched Lie for me pays half)', 2400); $('#w-chars').textContent = `${res.text.length}/42`; $('#w-error').textContent = ''; inp.focus(); }
      });
    };
    $('#w-edit').onclick = () => {
      const prev = S.st.round.myLie || '';
      socket.emit('unlie');
      inp.value = prev; $('#w-chars').textContent = `${prev.length}/42`; S.autoSent = false;
      setTimeout(() => { inp.focus(); inp.select(); }, 80);
    };
  }

  // ---------- pick ----------
  function renderPick(s) {
    show('screen-pick');
    const r = s.round;
    headPills('p', s);
    const key = `p${s.code}:${r.idx}`;
    const fresh = S.key.pick !== key;
    if (fresh) {
      S.key = { pick: key }; S.lastTick = -1;
      $('#p-question').innerHTML = questionHTML(r.text);
      const pt = $('#p-twin-tag'); pt.classList.toggle('hidden', !r.twin);
      if (r.twin) pt.textContent = r.part === 1 ? 'Final Cluck · part 1 of 2' : 'Final Cluck · part 2 of 2 · same lies';
      Sfx.play('flip');
      const ul = $('#p-options');
      ul.innerHTML = r.options.map((o, i) => `<li><button class="opt ${isTV ? 'view' : ''}" data-id="${o.id}" ${isTV ? 'tabindex="-1"' : ''}><span class="letter">${'ABCDEFGHIJ'[i]}</span><span class="otext">${esc(o.text)}</span></button></li>`).join('');
      ul.onclick = (e) => {
        const b = e.target.closest('.opt'); if (!b || isTV) return;
        const o = S.st.round.options.find(x => x.id === b.dataset.id); if (!o) return;
        if (o.mine) { toast('That\'s your own lie. You can\'t pick it!'); Sfx.play('err'); return; }
        if (!S.st.round.isParticipant && !isAud()) return;
        Sfx.play('tap');
        socket.emit('pick', { optionId: o.id }, (res) => { if (res && res.error) toast(res.error); });
        $$('.opt', ul).forEach(x => x.classList.toggle('sel', x === b));
      };
    }
    const participant = (r.isParticipant || isAud()) && !isTV;
    $$('#p-options .opt').forEach(b => {
      const o = r.options.find(x => x.id === b.dataset.id);
      b.classList.toggle('mine', participant && o.mine);
      b.classList.toggle('sel', participant && r.myPick === o.id);
      const tag = b.querySelector('.tag');
      if (participant && o.mine && !tag) b.insertAdjacentHTML('beforeend', '<span class="tag">your lie</span>');
      if (!(participant && o.mine) && tag) tag.remove();
    });
    const st = $('#p-status');
    if (isTV) st.innerHTML = `<b>${r.picked.length}</b> of ${r.participants.length} have picked${r.crowdPicked ? ` · 🎟️ ${r.crowdPicked} audience votes` : ''}`;
    else if (isAud() && r.myPick) st.innerHTML = '🎟️ <b>Audience vote locked.</b> Tap another answer to change it.';
    else if (isAud()) st.textContent = '🎟️ Audience vote: tap the answer you think is true (+100 if you\'re right).';
    else if (!r.isParticipant) st.textContent = '👀 You\'ll play from the next question.';
    else if (r.myPick) st.innerHTML = '🔒 <b>Locked in.</b> Tap a different answer to change your mind.';
    else st.textContent = 'Tap the answer you think is true.';
    $('#p-help').classList.toggle('hidden', !participant && !isTV ? false : false);
    whoRow($('#p-who'), s, r.picked);
    setTimer($('#p-timer'), r.deadline, r.duration);
  }

  // ---------- reveal ----------
  function personChip(id, extra = '') { const p = person(id); return `<span class="fchip">${avatar(p, 'xs')}<span>${esc(p.name)}${extra}</span></span>`; }
  const crowdLine = (it) => (it.crowd && it.crowd.length ? `<div class="rc-crowd">🎟️ ${it.crowd.length} from the audience ${it.kind === 'truth' ? 'found it' : 'fell for it'}</div>` : '');
  function cardHTML(it, s, mult) {
    const r = s.round;
    let body = '', cls = it.kind;
    if (it.kind === 'truth') {
      body = `<div class="rc-author"><span class="stamp">✅ The truth</span></div>
        <div class="rc-fooled">${it.pickers.length ? `<span class="lbl2">Found by</span>${it.pickers.map(id => personChip(id, ` <b class="plus">+${it.pts}</b>`)).join('')}` : '<span>Nobody found it. Sneaky!</span>'}</div>${crowdLine(it)}`;
    } else if (it.kind === 'house') {
      body = `<div class="rc-author"><span class="stamp">🐔 From the coop</span><span class="muted">a house lie</span></div>
        <div class="rc-fooled">${it.pickers.length ? `<span class="lbl2">Fell for it</span>${it.pickers.map(id => personChip(id)).join('')}` : '<span>Nobody fell for this one.</span>'}</div>${crowdLine(it)}`;
    } else {
      const names = it.authors.map(nameOf).join(' & ');
      body = `<div class="rc-author">${it.authors.map(id => avatar(person(id), 'sm')).join('')}<span><b>${names}</b> wrote this ${it.fooledAll ? '<span class="rc-flair">🏅 fooled everyone!</span>' : ''}</span></div>
        <div class="rc-fooled">${it.pickers.length ? `<span class="lbl2">Fooled</span>${it.pickers.map(id => personChip(id)).join('')}` : '<span>Nobody fell for this one.</span>'}</div>${crowdLine(it)}`;
    }
    const pts = it.kind === 'lie' ? (it.pts > 0 ? `<div class="rc-pts">+${it.pts}${it.half ? '<small>½ pay</small>' : ''}</div>` : `<div class="rc-pts zero">+0</div>`) : '';
    const likeBtn = it.kind === 'lie' ? `<button class="like" data-like="${it.id}" aria-label="Funny lie, give it a thumbs up"><span class="ic">👍</span><span class="ct"></span></button>` : '';
    const rooster = it.kind === 'truth' ? '<svg class="truth-rooster" viewBox="0 0 220 230" aria-hidden="true"><use href="#rooster"/></svg><span class="crowrect">Crow-rect!</span>' : '';
    return `<div class="rcard ${cls}" data-id="${it.id}"><div class="rc-text">${esc(it.text)}</div>${body}${pts}${likeBtn}${rooster}</div>`;
  }
  function renderReveal(s) {
    show('screen-reveal');
    const r = s.round;
    headPills('r', s);
    const key = `r${s.code}:${r.idx}`;
    if (S.key.reveal !== key) {
      S.key = { reveal: key };
      $('#r-question').innerHTML = questionHTML(r.text);
      $('#r-cards').innerHTML = '';
      $('#r-summary').dataset.shown = '';
      $('#r-summary').classList.add('hidden');
      const rv = r.reveal;
      let acc = 0; const starts = rv.stages.map(ms => { const t = acc; acc += ms; return t; });
      S.rv = { key, items: rv.items, starts, total: acc, shown: 0, summary: false, startedAt: rv.startedAt, t0: now() - rv.startedAt };
      $('#r-cards').onclick = (e) => {
        const b = e.target.closest('[data-like]'); if (!b || isTV) return;
        Sfx.play('like'); socket.emit('like', { optionId: b.dataset.like });
      };
      revealTick();
    }
    updateLikes(s);
  }
  function updateLikes(s) {
    const r = s.round; if (!r.reveal) return;
    $$('#r-cards [data-like]').forEach(b => {
      const l = r.reveal.likes[b.dataset.like] || { count: 0, mine: false };
      const card = b.closest('.rcard');
      const it = r.reveal.items.find(i => i.id === b.dataset.like);
      const own = it && it.authors.includes(s.you);
      const voter = r.isParticipant || isAud();
      b.classList.toggle('on', l.mine);
      b.querySelector('.ct').textContent = l.count ? l.count : '';
      b.disabled = isTV || own || !voter;
      b.style.display = (own || (isTV && !l.count) || !voter && !l.count) ? 'none' : '';
      b.title = own ? 'Your own lie' : 'Funny! +100 for the writer';
    });
  }
  function revealTick() {
    const s = S.st; const R = S.rv;
    if (!s || !R || s.phase !== 'reveal' || S.key.reveal !== R.key) return;
    const t = now() - R.startedAt;
    const cards = $('#r-cards');
    for (let k = R.shown; k < R.items.length && R.starts[k] <= t; k++) {
      const it = R.items[k];
      const late = t - R.starts[k] > 1800;
      cards.insertAdjacentHTML('beforeend', cardHTML(it, s, s.round.mult));
      const el = cards.lastElementChild;
      if (late) el.classList.add('instant');
      if (it.kind === 'truth') $('#r-question').innerHTML = questionHTML(s.round.text, it.text);
      if (!late) {
        Sfx.play(it.kind === 'truth' ? 'truth' : 'lie');
        if (it.pickers.length && it.kind !== 'truth') setTimeout(() => Sfx.play('fooled'), 1300);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      R.shown = k + 1;
      updateLikes(s);
    }
    if (!R.summary && t >= R.total - 200) { R.summary = true; showSummary(s); }
  }
  setInterval(revealTick, 120);
  function showSummary(s) {
    const r = s.round; const el = $('#r-summary');
    if (isTV || (!r.isParticipant && !isAud())) { el.classList.add('hidden'); return; }
    const items = r.reveal.items; const you = s.you;
    if (isAud()) {
      const t = items.find(i => i.kind === 'truth');
      const hit = t.crowd.includes(you);
      el.textContent = hit ? '🎟️ You found the truth! +100 audience points' : '🎟️ Not this time. Fooled the audience? Your pick paid the liar +50!';
      el.classList.remove('hidden'); if (hit) Sfx.play('win'); return;
    }
    const truth = items.find(i => i.kind === 'truth');
    const gotTruth = truth.pickers.includes(you);
    const fooled = items.filter(i => i.kind === 'lie' && i.authors.includes(you)).reduce((a, i) => a + i.pickers.length, 0);
    const pts = (gotTruth ? truth.pts : 0) + items.filter(i => i.kind === 'lie' && i.authors.includes(you)).reduce((a, i) => a + i.pts, 0);
    let msg;
    if (gotTruth && fooled) msg = `🎯 You found the truth AND fooled ${fooled} ${fooled === 1 ? 'friend' : 'friends'}! +${pts}`;
    else if (gotTruth) msg = `🎯 You found the truth! +${pts}`;
    else if (fooled) msg = `😈 You fooled ${fooled} ${fooled === 1 ? 'friend' : 'friends'}! +${pts}`;
    else msg = '🐥 No points this round. Shake it off, next one is yours!';
    el.textContent = msg; el.classList.remove('hidden');
    if (pts > 0) Sfx.play('win');
  }

  // ---------- standings ----------
  function breakdown(d, mult) {
    if (!d) return '';
    const bits = [];
    if (d.truth) bits.push(`truth +${d.truth}`);
    if (d.fooled) bits.push(`fooled +${d.fooled}`);
    if (d.streak) bits.push(`🔥 streak +${d.streak}`);
    if (d.sharp) bits.push(`🎯 sharp eye +${d.sharp}`);
    if (d.double) bits.push(`🎭 double cross +${d.double}`);
    if (d.crowd) bits.push(`🎟️ crowd +${d.crowd}`);
    if (d.likes) bits.push(`👍 +${d.likes}`);
    return bits.join(' · ');
  }
  const statLine = (t) => [`🎯 ${t.truths} truths`, `😈 ${t.fooled} fooled`, t.bestStreak >= 2 ? `🔥 ${t.bestStreak} streak` : '', t.sharp ? `🎯 ${t.sharp} sharp` : '', t.doubles ? `🎭 ${t.doubles} double` : ''].filter(Boolean).join(' · ');
  function renderBoard(el, s, { from, deltas, mult, final, stats }) {
    const rows = s.players.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const max = Math.max(1, ...rows.map(p => p.score));
    let rank = 0, last = null, shownRank = 0;
    el.innerHTML = rows.map((p, i) => {
      rank = i + 1; if (p.score !== last) shownRank = rank; last = p.score;
      const d = deltas && deltas[p.id]; const tot = d ? (d.truth || 0) + (d.fooled || 0) + (d.likes || 0) + (d.streak || 0) + (d.sharp || 0) + (d.crowd || 0) + (d.double || 0) : 0;
      const medal = final && shownRank <= 3 ? ['🥇', '🥈', '🥉'][shownRank - 1] : shownRank;
      return `<li class="brow ${p.id === s.you ? 'me' : ''}" data-id="${p.id}"><div class="bar" data-to="${Math.round(p.score / max * 100)}" data-from="${Math.round((from ? (p.prev || 0) : p.score) / max * 100)}"></div>
        <span class="rank">${medal}</span>${avatar(p, 'sm')}<span class="nm"><span class="nmt">${esc(p.name)}${(p.streak || 0) >= 2 && !final ? ` <span class="flame" title="${p.streak} truths in a row">🔥${p.streak}</span>` : ''}</span>${deltas ? `<span class="bk">${esc(breakdown(d, mult))}</span>` : (final && stats && stats[p.id] ? `<span class="bk">${esc(statLine(stats[p.id]))}</span>` : '')}</span>
        ${deltas ? (tot > 0 ? `<span class="dl">+${tot}</span>` : '<span class="dl zero">+0</span>') : ''}
        <span class="sc" data-from="${from ? (p.prev || 0) : p.score}" data-to="${p.score}">${from ? (p.prev || 0) : p.score}</span></li>`;
    }).join('');
    $$('.bar', el).forEach(b => { b.style.width = b.dataset.from + '%'; });
    requestAnimationFrame(() => setTimeout(() => {
      $$('.bar', el).forEach(b => { b.style.width = b.dataset.to + '%'; });
      $$('.sc', el).forEach(c => countUp(c, Number(c.dataset.from), Number(c.dataset.to), 1300));
    }, 350));
  }
  function countUp(el, a, b, ms) {
    if (a === b) { el.textContent = b; return; }
    const t0 = performance.now();
    (function f(t) { const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(a + (b - a) * e); if (k < 1) requestAnimationFrame(f); })(t0);
  }
  function renderStandings(s) {
    show('screen-standings');
    const r = s.round;
    const key = `s${s.code}:${r.idx}`;
    $('#s-count').textContent = r.part === 1 ? `Halfway through the Final Cluck` : `After round ${r.no} of ${r.rounds}`;
    $('#s-next').textContent = r.idx + 1 >= r.total ? 'See results ▶' : 'Next question ▶';
    const sd = Object.values(r.deltas || {}); if (sd.some(d => d.double)) Sfx.play('double'); else if (sd.some(d => d.sharp)) Sfx.play('sharp'); else if (sd.some(d => d.streak)) Sfx.play('streak');
    if (S.key.standings === key) return;
    S.key = { standings: key };
    renderBoard($('#s-board'), s, { from: true, deltas: r.deltas, mult: r.mult });
  }

  // ---------- final ----------
  function renderFinal(s) {
    show('screen-final');
    const key = `f${s.code}:${s.final.total}:${s.final.ranking.map(x => x.score).join(',')}`;
    if (S.key.final === key) return;
    S.key = { final: key };
    const f = s.final;
    const winners = f.winners.map(id => s.players.find(p => p.id === id)).filter(Boolean);
    $('#f-title').textContent = winners.length === 1 ? `${winners[0].name} is the Top Cluck!` : winners.length > 1 ? `It's a tie! ${winners.map(w => w.name).join(' & ')}` : 'Game over!';
    const top = f.ranking.slice(0, 3).map(x => ({ ...s.players.find(p => p.id === x.id), score: x.score })).filter(x => x.id);
    const order = [top[1], top[0], top[2]].filter(Boolean);
    $('#f-podium').innerHTML = order.map(p => {
      const place = top.indexOf(p) + 1;
      return `<div class="pod p${place}">${place === 1 ? '<div class="crown">👑</div>' : ''}${avatar(p, 'lg')}<div class="pn">${esc(p.name)}</div><div class="ps">${p.score}</div><div class="block">${place}</div></div>`;
    }).join('');
    const aw = f.awards; const A = [];
    if (aw.bestLiar) A.push(['😈', 'Master Bluffer', `${nameOf(aw.bestLiar.id)}`, `fooled ${aw.bestLiar.count} ${aw.bestLiar.count === 1 ? 'player' : 'players'}`]);
    if (aw.truthSeeker) A.push(['🤠', 'Sharpest Sheriff', `${nameOf(aw.truthSeeker.id)}`, `found the truth ${aw.truthSeeker.count}×`]);
    if (aw.hotStreak && aw.hotStreak.count >= 2) A.push(['🔥', 'Hot Streak', `${nameOf(aw.hotStreak.id)}`, `${aw.hotStreak.count} truths in a row`]);
    if (aw.sharpEye) A.push(['🎯', 'Sharp Eye', `${nameOf(aw.sharpEye.id)}`, `spotted ${aw.sharpEye.count} truth${aw.sharpEye.count === 1 ? '' : 's'} that few others did`]);
    if (aw.doubleCross) A.push(['🎭', 'Double Crosser', `${nameOf(aw.doubleCross.id)}`, `fooled folks on both Final Cluck questions`]);
    if (aw.funniest) A.push(['🤣', 'Funniest Lie', `“${esc(aw.funniest.text)}”`, `by ${aw.funniest.authors.map(nameOf).join(' & ')} · ${aw.funniest.likes} 👍`]);
    else if (aw.crowdFavorite) A.push(['👍', 'Crowd Favorite', `${nameOf(aw.crowdFavorite.id)}`, `${aw.crowdFavorite.count} thumbs up`]);
    $('#f-awards').innerHTML = A.map(([i, t, v, d], n) => `<div class="award" style="animation-delay:${0.9 + n * 0.15}s"><span class="ai">${i}</span><div><div class="at">${t}</div><div class="av ${t === 'Funniest Lie' ? 'aq' : ''}">${v}</div><div class="muted small">${d}</div></div></div>`).join('');
    renderBoard($('#f-board'), s, { from: false, final: true, stats: Object.fromEntries(f.ranking.map(x => [x.id, x.stats])) });
    const cc = $('#f-crowd');
    if (f.audience && f.audience.length && f.audience[0].score > 0) {
      cc.classList.remove('hidden');
      cc.innerHTML = `<h3>🎟️ Audience leaderboard</h3><ol class="crowd-list">${f.audience.map((a, i) => `<li>${['🥇', '🥈', '🥉'][i] || i + 1}${avatar(person(a.id), 'xs')}<span>${nameOf(a.id)}</span><b>${a.score}</b></li>`).join('')}</ol>`;
    } else cc.classList.add('hidden');
    $('#share-img').onclick = () => openShare(s);
    $('#rematch-btn').onclick = () => { Sfx.unlock(); Sfx.play('tap'); socket.emit('rematch', {}, (r) => { if (r && r.error) toast(r.error); }); };
    $('#again-btn').onclick = () => { Sfx.play('tap'); socket.emit('again'); };
    $('#final-leave').onclick = leave;
    if (S.confettiFor !== key) { S.confettiFor = key; Sfx.play('win'); setTimeout(confetti, 500); }
  }

  // ---------- reactions ----------
  function renderReactions() {
    for (const el of [$('#reactions'), $('#reactions2')]) {
      if (!el || el.dataset.ready) continue;
      el.dataset.ready = '1';
      el.innerHTML = REACTIONS.map(e => `<button type="button" aria-label="React ${e}">${e}</button>`).join('');
      el.onclick = (ev) => { const b = ev.target.closest('button'); if (b) socket.emit('react', b.textContent); };
    }
  }
  socket.on('react', ({ emoji }) => {
    const f = document.createElement('div'); f.className = 'floater'; f.textContent = emoji;
    f.style.left = (8 + Math.random() * 84) + 'vw'; f.style.animationDuration = (2 + Math.random() * 1.4) + 's';
    $('#floaters').appendChild(f); setTimeout(() => f.remove(), 3800);
  });

  // ---------- misc ----------
  $$('[data-skip]').forEach(b => b.onclick = () => socket.emit('skip'));
  document.addEventListener('pointerdown', () => Sfx.unlock(), { once: true });

  function confetti() {
    const cv = $('#confetti'); const ctx = cv.getContext('2d');
    cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
    const cols = ['#ff6b5b', '#ffd43b', '#5ad1a7', '#4cc9f0', '#9d7bff', '#ff7eb6'];
    const P = Array.from({ length: 150 }, () => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * .5, vx: (Math.random() - .5) * 4, vy: 3 + Math.random() * 5, s: 6 + Math.random() * 9, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
    let frames = 0;
    (function f() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (const p of P) { p.x += p.vx * devicePixelRatio; p.y += p.vy * devicePixelRatio; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .6); ctx.restore(); }
      if (++frames < 260) requestAnimationFrame(f); else ctx.clearRect(0, 0, cv.width, cv.height);
    })();
  }

  // ---------- sound panel ----------
  function wireAudioPanel() {
    const panel = $('#audio-panel'), btn = $('#sound-btn');
    const paint = () => {
      const a = Sfx.state();
      $('#ap-music').checked = a.music; $('#ap-music-vol').value = a.musicVol;
      $('#ap-sfx').checked = a.sfx; $('#ap-sfx-vol').value = a.sfxVol;
      $('#ap-voice').checked = a.voice; $('#ap-voice-vol').value = a.voiceVol;
      $('#ap-phone').checked = a.phoneMusic;
      const main = a.policy.music;
      $('#ap-phone-row').classList.toggle('hidden', main);
      $('#ap-note').textContent = isTV ? 'The TV plays the music and the narrator.' : main ? (isHost() ? 'No TV connected, so your phone plays the music and narrator.' : 'This device plays the music and narrator.') : 'The TV or the host\'s phone plays the music. Your phone keeps the sound effects.';
      const off = Sfx.muted;
      btn.textContent = off ? '🔇' : '🔊'; btn.classList.toggle('off', off);
      btn.classList.toggle('needs-tap', !a.running && !off);
      btn.setAttribute('aria-pressed', String(!off));
    };
    Sfx.onChange(paint); paint();
    btn.onclick = (e) => { e.stopPropagation(); Sfx.unlock(); const open = panel.classList.contains('hidden'); panel.classList.toggle('hidden', !open); btn.setAttribute('aria-expanded', String(open)); paint(); };
    $('#ap-close').onclick = () => { panel.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); };
    $('#ap-music').onchange = (e) => Sfx.setMusic(e.target.checked);
    $('#ap-sfx').onchange = (e) => Sfx.setSfx(e.target.checked);
    $('#ap-voice').onchange = (e) => Sfx.setVoice(e.target.checked);
    $('#ap-phone').onchange = (e) => Sfx.setPhoneMusic(e.target.checked);
    $('#ap-music-vol').oninput = (e) => Sfx.setMusicVol(e.target.value);
    $('#ap-sfx-vol').oninput = (e) => Sfx.setSfxVol(e.target.value);
    $('#ap-voice-vol').oninput = (e) => Sfx.setVoiceVol(e.target.value);
    $('#ap-test').onclick = () => { Sfx.play('crow'); setTimeout(() => Sfx.say('welcome', { priority: 3, force: true }), 700); };
    document.addEventListener('pointerdown', (e) => { if (!panel.classList.contains('hidden') && !panel.contains(e.target) && e.target !== btn) { panel.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); } });
    if (isTV) { const n = document.createElement('div'); n.className = 'tap-nudge'; n.id = 'tap-nudge'; n.textContent = '🔊 Click anywhere once to turn the sound on'; document.body.appendChild(n); Sfx.onChange((a) => n.classList.toggle('hidden', a.running || Sfx.muted)); }
  }

  // ---------- share picture ----------
  const svgForCanvas = () => {
    const defs = $('.sprite defs').innerHTML;
    const rooster = $('#rooster').innerHTML;
    const sheriff = $('#sheriff').innerHTML.replace(/<use[^>]*href="#rooster"[^>]*\/?>(<\/use>)?/, `<g>${rooster}</g>`);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -52 244 284" width="488" height="568"><defs>${defs}</defs>${sheriff}</svg>`;
  };
  const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  async function drawShare(cv, s) {
    const W = cv.width, H = cv.height, c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#16203a'); g.addColorStop(.55, '#3a2a62'); g.addColorStop(.82, '#b5446a'); g.addColorStop(1, '#ff8a4a');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const rnd = ((seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(s.final.total * 97 + s.players.length * 13 + 7);
    c.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 70; i++) { const x = rnd() * W, y = rnd() * H * .6, r = rnd() * 2.4 + .6; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    const star = (x, y, R, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * .42 : R; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fill(); };
    star(90, 90, 40, '#ffd43b'); star(W - 90, 90, 40, '#ffd43b');
    c.textAlign = 'center'; c.fillStyle = '#fff8ec'; c.font = '700 84px Fredoka, "Trebuchet MS", sans-serif';
    c.fillText('Truth or Cluck', W / 2, 120);
    c.fillStyle = '#ffd43b'; c.font = '600 34px Fredoka, sans-serif'; c.fillText('★ THE TOP CLUCK ★', W / 2, 176);
    const img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgForCanvas()));
    const f = s.final, players = f.ranking.map(x => ({ ...s.players.find(p => p.id === x.id), score: x.score, stats: x.stats })).filter(p => p.id);
    const winners = players.filter(p => f.winners.includes(p.id));
    if (img) c.drawImage(img, W / 2 - 165, 190, 330, 384);
    c.fillStyle = '#fff8ec'; c.font = '700 74px Fredoka, sans-serif';
    const wname = winners.length === 1 ? winners[0].name : winners.map(w => w.name).join(' & ');
    c.fillText(wname.length > 22 ? wname.slice(0, 21) + '…' : wname, W / 2, 640);
    c.fillStyle = '#ffd43b'; c.font = '700 54px Fredoka, sans-serif'; c.fillText(`${players[0] ? players[0].score : 0} points`, W / 2, 700);
    // leaderboard card
    const top = players.slice(0, 5), rowH = 84, y0 = 732;
    c.fillStyle = 'rgba(255,248,236,.96)'; c.strokeStyle = '#141a2e'; c.lineWidth = 6;
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    rr(90, y0, W - 180, rowH * top.length + 30, 28); c.fill(); c.stroke();
    top.forEach((p, i) => {
      const y = y0 + 15 + i * rowH + rowH / 2;
      c.textAlign = 'left'; c.fillStyle = '#141a2e'; c.font = '700 44px Fredoka, sans-serif'; c.fillText(['🥇', '🥈', '🥉'][i] || String(i + 1), 125, y + 15);
      c.fillStyle = p.avatar.color; c.beginPath(); c.arc(240, y, 34, 0, 7); c.fill(); c.lineWidth = 4; c.stroke();
      c.font = '38px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#000'; c.fillText(p.avatar.emoji, 240, y + 13);
      c.textAlign = 'left'; c.fillStyle = '#141a2e'; c.font = '700 40px Fredoka, sans-serif'; c.fillText(p.name.slice(0, 16), 295, y + 6);
      c.fillStyle = '#6f6a80'; c.font = '700 24px Nunito, sans-serif'; c.fillText(`🎯 ${p.stats.truths}  😈 ${p.stats.fooled}${p.stats.bestStreak >= 2 ? '  🔥 ' + p.stats.bestStreak : ''}`, 295, y + 36);
      c.textAlign = 'right'; c.fillStyle = '#e2483a'; c.font = '700 46px Fredoka, sans-serif'; c.fillText(String(p.score), W - 125, y + 14);
    });
    const aw = f.awards; const lines = [];
    if (aw.funniest) lines.push('🤣 “' + aw.funniest.text + '”');
    if (aw.bestLiar) lines.push('😈 Best liar: ' + (person(aw.bestLiar.id).name));
    if (aw.sharpEye) lines.push('🎯 Lie detector: ' + (person(aw.sharpEye.id).name));
    c.textAlign = 'center'; c.fillStyle = '#fff8ec'; c.font = '700 32px Nunito, sans-serif';
    c.font = '700 30px Nunito, sans-serif'; lines.slice(0, 2).forEach((t, i) => c.fillText(t.length > 48 ? t.slice(0, 47) + '…' : t, W / 2, y0 + rowH * top.length + 82 + i * 40));
    c.fillStyle = '#ffd43b'; c.font = '700 34px Fredoka, sans-serif'; c.fillText('Truth or Cluck · rochgames.com', W / 2, H - 22);
  }
  async function openShare(s) {
    const modal = $('#share-modal'), cv = $('#share-canvas');
    modal.classList.remove('hidden');
    try { await document.fonts.ready; } catch { /* ignore */ }
    await drawShare(cv, s);
    const blobP = () => new Promise(r => cv.toBlob(r, 'image/png'));
    $('#share-close').onclick = () => modal.classList.add('hidden');
    $('#share-save').onclick = async () => { const b = await blobP(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'truth-or-cluck-results.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
    $('#share-go').onclick = async () => {
      const b = await blobP(); const file = new File([b], 'truth-or-cluck-results.png', { type: 'image/png' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Truth or Cluck', text: 'We just played Truth or Cluck!' }); else $('#share-save').click(); } catch { /* cancelled */ }
    };
  }

  // TV: nothing scrolls on a TV, so shrink the stage to fit whatever the screen is showing
  function fitTV() {
    const app = $('#app'); if (!isTV || !app) return;
    app.style.zoom = 1;
    const top = app.getBoundingClientRect().top + window.scrollY;
    const avail = window.innerHeight - top - 70, need = app.scrollHeight;
    const z = need > avail ? Math.max(.55, avail / need) : 1;
    app.style.zoom = z < .995 ? z.toFixed(3) : 1;
  }
  if (isTV) {
    let q = 0; const sched = () => { cancelAnimationFrame(q); q = requestAnimationFrame(fitTV); };
    new MutationObserver(sched).observe($('#app'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    window.addEventListener('resize', sched); setInterval(fitTV, 800); sched();
  }

  buildHome();
  function wireHowTo() {
    const modal = $('#howto-modal');
    const open = () => { Sfx.unlock(); Sfx.play('tap'); modal.classList.remove('hidden'); };
    const close = () => modal.classList.add('hidden');
    $('#howto-btn').onclick = open;
    $('#howto-close').onclick = close;
    $('#howto-ok').onclick = () => { Sfx.play('tap'); close(); };
    modal.onclick = (e) => { if (e.target === modal) close(); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.classList.contains('hidden')) close(); });
  }
  wireHowTo();
  wireAudioPanel();
  window.TC = { state: () => S.st, drawShare };
})();
