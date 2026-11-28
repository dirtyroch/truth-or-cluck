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
  const S = { st: null, offset: 0, key: {}, rv: null, autoSent: false, lastTick: -1, confettiFor: null, joined: false, code: null };
  const socket = io({ transports: ['websocket', 'polling'] });
  const now = () => Date.now() + S.offset;
  const me = () => S.st && S.st.you;
  const isHost = () => !!(S.st && S.st.you && S.st.hostId === S.st.you);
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
      socket.emit('create', { name: profile.name, avatar: profile.avatar, playerId }, (r) => afterJoin(r, '#home-error'));
    };
    $('#join-form').onsubmit = (e) => {
      e.preventDefault(); Sfx.unlock(); Sfx.play('tap');
      const code = $('#code-input').value.trim().toUpperCase();
      if (!profile.name.trim()) { $('#home-error').textContent = 'Pick a nickname first.'; $('#name-input').focus(); return; }
      if (code.length !== 4) { $('#home-error').textContent = 'Room codes have 4 letters.'; $('#code-input').focus(); return; }
      socket.emit('join', { code, name: profile.name, avatar: profile.avatar, playerId }, (r) => afterJoin(r, '#home-error'));
    };
  }
  function afterJoin(r, errSel) {
    if (!r || r.error) { if (errSel) { $(errSel).textContent = (r && r.error) || 'Could not join.'; } return false; }
    S.joined = true; S.code = r.code;
    sessionStorage.setItem('tc-room', r.code);
    history.replaceState(null, '', '/r/' + r.code);
    if (r.late) toast('You jumped into a game in progress. You\'ll play from the next question!', 3600);
    return true;
  }
  function goHome(msg) {
    S.st = null; S.joined = false; S.code = null; sessionStorage.removeItem('tc-room');
    if (location.pathname !== '/') history.replaceState(null, '', '/');
    document.body.dataset.phase = 'home';
    $('#room-chip').classList.add('hidden');
    show('screen-home');
    $('#home-error').textContent = msg || '';
  }

  // ---------- connection ----------
  socket.on('connect', () => { banner(''); bootstrap(); });
  socket.on('disconnect', () => banner('Connection lost. Trying to get you back in…'));
  socket.io.on('reconnect_attempt', () => banner('Connection lost. Trying to get you back in…'));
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
      socket.emit('join', { code, name: profile.name, avatar: profile.avatar, playerId }, (r) => {
        if (r && r.ok) afterJoin(r);
        else goHome(r && r.error ? (/No room/.test(r.error) ? 'That game has ended. Start a new room!' : r.error) : '');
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
  });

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
    $('#player-count').textContent = `(${n}/${s.maxPlayers})`;
    const list = $('#player-list');
    const slots = Math.max(4, n);
    const items = s.players.map(p => `<li class="player ${p.id === s.you ? 'me' : ''} ${p.connected ? '' : 'off'}" data-id="${p.id}">
      ${p.id === s.hostId ? '<span class="crown" title="Host">👑</span>' : ''}${avatar(p)}<span class="pname">${esc(p.name)}${p.id === s.you ? ' (you)' : ''}</span>
      ${isHost() && p.id !== s.you ? `<button class="kick" data-kick="${p.id}" title="Remove ${esc(p.name)}" aria-label="Remove ${esc(p.name)}">✕</button>` : ''}</li>`);
    for (let i = n; i < slots; i++) items.push('<li class="player empty">Waiting…</li>');
    list.innerHTML = items.join('');
    list.onclick = (e) => { const b = e.target.closest('[data-kick]'); if (b && confirm('Remove this player from the room?')) socket.emit('kick', b.dataset.kick); };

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
    $('#start-hint').textContent = host
      ? (n < s.minPlayers ? `Need at least ${s.minPlayers} players to start.` : n < 3 ? '3 or more players is a lot more fun. You can start with 2 though!' : `${n} players ready. Let's go!`)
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
      if (secs <= 5 && secs > 0 && secs !== S.lastTick && r.myLie == null && !isTV) { S.lastTick = secs; Sfx.play('tick'); }
    } else if (s.phase === 'pick') {
      setTimer($('#p-timer'), r.deadline, r.duration);
      const secs = Math.ceil((r.deadline - now()) / 1000);
      if (secs <= 5 && secs > 0 && secs !== S.lastTick && r.myPick == null && !isTV) { S.lastTick = secs; Sfx.play('tick'); }
    }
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
    $(`#${prefix}-count`).textContent = `Question ${r.idx + 1} of ${r.total}`;
    const c = $(`#${prefix}-cat`); if (c) c.textContent = `${r.catIcon} ${r.catLabel}`;
    const m = $(`#${prefix}-mult`); m.classList.toggle('hidden', r.mult <= 1); m.textContent = r.mult > 1 ? `FINAL CLUCK ×${r.mult}` : '';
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
      const inp = $('#w-input'); inp.value = ''; $('#w-chars').textContent = '0/42'; $('#w-error').textContent = '';
      Sfx.play('flip');
      if (!isTV && r.isParticipant) setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch { /* ignore */ } }, 350);
    }
    const locked = r.myLie != null;
    const canWrite = r.isParticipant && !isTV;
    $('#w-form').classList.toggle('hidden', !canWrite || locked);
    $('#w-locked').classList.toggle('hidden', !canWrite || !locked);
    if (locked) $('#w-locked-text').textContent = r.myLie;
    const note = $('#w-note');
    if (isTV) { note.classList.remove('hidden'); note.innerHTML = '📱 Grab your phone and write a lie that sounds true!'; }
    else if (!r.isParticipant) { note.classList.remove('hidden'); note.innerHTML = '👀 You jumped in mid-question. Watch this one, then play from the next!'; }
    else note.classList.add('hidden');
    $('#w-who-label').textContent = `${r.submitted.length} of ${r.participants.length} lies locked in`;
    whoRow($('#w-who'), s, r.submitted);
    if (fresh) wireWrite();
    setTimer($('#w-timer'), r.deadline, r.duration);
  }
  function emitLie(auto) {
    const r = S.st && S.st.round; if (!r) return;
    const inp = $('#w-input'); const text = inp.value.trim();
    const err = $('#w-error');
    if (!text) { if (!auto) { err.textContent = 'Write a lie first, or tap “Lie for me”!'; shake(err); Sfx.play('err'); } return; }
    socket.emit('lie', { text, idx: r.idx, auto: !!auto }, (res) => {
      if (res && res.error) { if (!auto) { err.textContent = res.error; shake(err); Sfx.play('err'); inp.focus(); } else { S.autoSent = false; } return; }
      err.textContent = ''; Sfx.play('lock');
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
        if (res && res.text) { inp.value = res.text; $('#w-chars').textContent = `${res.text.length}/42`; $('#w-error').textContent = ''; inp.focus(); toast('Tweak it to make it yours, or lock it in!', 1800); }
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
      Sfx.play('flip');
      const ul = $('#p-options');
      ul.innerHTML = r.options.map((o, i) => `<li><button class="opt ${isTV ? 'view' : ''}" data-id="${o.id}" ${isTV ? 'tabindex="-1"' : ''}><span class="letter">${'ABCDEFGHIJ'[i]}</span><span class="otext">${esc(o.text)}</span></button></li>`).join('');
      ul.onclick = (e) => {
        const b = e.target.closest('.opt'); if (!b || isTV) return;
        const o = S.st.round.options.find(x => x.id === b.dataset.id); if (!o) return;
        if (o.mine) { toast('That\'s your own lie. You can\'t pick it!'); Sfx.play('err'); return; }
        if (!S.st.round.isParticipant) return;
        Sfx.play('tap');
        socket.emit('pick', { optionId: o.id }, (res) => { if (res && res.error) toast(res.error); });
        $$('.opt', ul).forEach(x => x.classList.toggle('sel', x === b));
      };
    }
    const participant = r.isParticipant && !isTV;
    $$('#p-options .opt').forEach(b => {
      const o = r.options.find(x => x.id === b.dataset.id);
      b.classList.toggle('mine', participant && o.mine);
      b.classList.toggle('sel', participant && r.myPick === o.id);
      const tag = b.querySelector('.tag');
      if (participant && o.mine && !tag) b.insertAdjacentHTML('beforeend', '<span class="tag">your lie</span>');
      if (!(participant && o.mine) && tag) tag.remove();
    });
    const st = $('#p-status');
    if (isTV) st.innerHTML = `<b>${r.picked.length}</b> of ${r.participants.length} have picked`;
    else if (!r.isParticipant) st.textContent = '👀 You\'ll play from the next question.';
    else if (r.myPick) st.innerHTML = '🔒 <b>Locked in.</b> Tap a different answer to change your mind.';
    else st.textContent = 'Tap the answer you think is true.';
    $('#p-help').classList.toggle('hidden', !participant && !isTV ? false : false);
    whoRow($('#p-who'), s, r.picked);
    setTimer($('#p-timer'), r.deadline, r.duration);
  }

  // ---------- reveal ----------
  function personChip(id, extra = '') { const p = person(id); return `<span class="fchip">${avatar(p, 'xs')}<span>${esc(p.name)}${extra}</span></span>`; }
  function cardHTML(it, s, mult) {
    const r = s.round;
    let body = '', cls = it.kind;
    if (it.kind === 'truth') {
      body = `<div class="rc-author"><span class="stamp">✅ The truth</span></div>
        <div class="rc-fooled">${it.pickers.length ? `<span class="lbl2">Found by</span>${it.pickers.map(id => personChip(id, ` <b class="plus">+${it.pts}</b>`)).join('')}` : '<span>Nobody found it. Sneaky!</span>'}</div>`;
    } else if (it.kind === 'house') {
      body = `<div class="rc-author"><span class="stamp">🐔 From the coop</span><span class="muted">a house lie</span></div>
        <div class="rc-fooled">${it.pickers.length ? `<span class="lbl2">Fell for it</span>${it.pickers.map(id => personChip(id)).join('')}` : '<span>Nobody fell for this one.</span>'}</div>`;
    } else {
      const names = it.authors.map(nameOf).join(' & ');
      body = `<div class="rc-author">${it.authors.map(id => avatar(person(id), 'sm')).join('')}<span><b>${names}</b> wrote this ${it.fooledAll ? '<span class="rc-flair">🏅 fooled everyone!</span>' : ''}</span></div>
        <div class="rc-fooled">${it.pickers.length ? `<span class="lbl2">Fooled</span>${it.pickers.map(id => personChip(id)).join('')}` : '<span>Nobody fell for this one.</span>'}</div>`;
    }
    const pts = it.kind === 'lie' ? (it.pts > 0 ? `<div class="rc-pts">+${it.pts}</div>` : `<div class="rc-pts zero">+0</div>`) : '';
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
      b.classList.toggle('on', l.mine);
      b.querySelector('.ct').textContent = l.count ? l.count : '';
      b.disabled = isTV || own || !r.isParticipant;
      b.style.display = (own || (isTV && !l.count) || !r.isParticipant && !l.count) ? 'none' : '';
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
    if (isTV || !r.isParticipant) { el.classList.add('hidden'); return; }
    const items = r.reveal.items; const you = s.you;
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
    if (d.truth) bits.push(`found the truth +${d.truth}`);
    if (d.fooled) bits.push(`fooled ${d.fooled / (250 * mult)} +${d.fooled}`);
    if (d.likes) bits.push(`👍 +${d.likes}`);
    return bits.join(' · ');
  }
  function renderBoard(el, s, { from, deltas, mult, final }) {
    const rows = s.players.slice().sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const max = Math.max(1, ...rows.map(p => p.score));
    let rank = 0, last = null, shownRank = 0;
    el.innerHTML = rows.map((p, i) => {
      rank = i + 1; if (p.score !== last) shownRank = rank; last = p.score;
      const d = deltas && deltas[p.id]; const tot = d ? d.truth + d.fooled + d.likes : 0;
      const medal = final && shownRank <= 3 ? ['🥇', '🥈', '🥉'][shownRank - 1] : shownRank;
      return `<li class="brow ${p.id === s.you ? 'me' : ''}" data-id="${p.id}"><div class="bar" data-to="${Math.round(p.score / max * 100)}" data-from="${Math.round((from ? (p.prev || 0) : p.score) / max * 100)}"></div>
        <span class="rank">${medal}</span>${avatar(p, 'sm')}<span class="nm"><span class="nmt">${esc(p.name)}</span>${deltas ? `<span class="bk">${esc(breakdown(d, mult))}</span>` : ''}</span>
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
    $('#s-count').textContent = `After question ${r.idx + 1} of ${r.total}`;
    $('#s-next').textContent = r.idx + 1 >= r.total ? 'See results ▶' : 'Next question ▶';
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
    if (aw.bestLiar) A.push(['😈', 'Best Liar', `${nameOf(aw.bestLiar.id)}`, `fooled ${aw.bestLiar.count} ${aw.bestLiar.count === 1 ? 'player' : 'players'}`]);
    if (aw.truthSeeker) A.push(['🔎', 'Truth Detector', `${nameOf(aw.truthSeeker.id)}`, `found the truth ${aw.truthSeeker.count}×`]);
    if (aw.funniest) A.push(['🤣', 'Funniest Lie', `“${esc(aw.funniest.text)}”`, `by ${aw.funniest.authors.map(nameOf).join(' & ')} · ${aw.funniest.likes} 👍`]);
    else if (aw.crowdFavorite) A.push(['👍', 'Crowd Favorite', `${nameOf(aw.crowdFavorite.id)}`, `${aw.crowdFavorite.count} thumbs up`]);
    $('#f-awards').innerHTML = A.map(([i, t, v, d], n) => `<div class="award" style="animation-delay:${0.9 + n * 0.15}s"><span class="ai">${i}</span><div><div class="at">${t}</div><div class="av ${t === 'Funniest Lie' ? 'aq' : ''}">${v}</div><div class="muted small">${d}</div></div></div>`).join('');
    renderBoard($('#f-board'), s, { from: false, final: true });
    $('#again-btn').onclick = () => socket.emit('again');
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
  const sb = $('#sound-btn');
  const paintSound = () => { sb.textContent = Sfx.isOn() ? '🔊' : '🔇'; sb.classList.toggle('off', !Sfx.isOn()); sb.setAttribute('aria-pressed', String(Sfx.isOn())); };
  sb.onclick = () => { Sfx.set(!Sfx.isOn()); paintSound(); if (Sfx.isOn()) Sfx.play('tap'); };
  paintSound();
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

  buildHome();
  window.TC = { state: () => S.st };
})();
