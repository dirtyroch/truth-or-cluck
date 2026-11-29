'use strict';
const { io } = require('socket.io-client');
const { createGameServer } = require('../server');

const FAST = { write: 4000, pick: 3000, stage: 120, stageQuiet: 80, revealHold: 100, standings: 150, grace: 100, offline: 400, beat: 40 };

async function boot(timing = {}, extra = {}) {
  const gs = createGameServer({ timing: { ...FAST, ...timing }, cleanupMs: 50, ...extra });
  const port = await gs.listen(0, '127.0.0.1');
  return { ...gs, url: `http://127.0.0.1:${port}`, port };
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class Client {
  constructor(url, name = 'Tester', playerId) {
    this.name = name;
    this.playerId = playerId || ('pid' + Math.random().toString(36).slice(2, 10) + name.replace(/\W/g, ''));
    this.socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.state = null; this.states = []; this.kicked = null; this.waiters = [];
    this.socket.on('state', (s) => { this.state = s; this.states.push(s.phase); this.waiters = this.waiters.filter(w => !w(s)); });
    this.hello = null; this.socket.on('hello', (h) => { this.hello = h; });
    this.socket.on('kicked', (k) => { this.kicked = k; });
  }
  ready() { return new Promise((res) => this.socket.connected ? res() : this.socket.on('connect', res)); }
  emit(ev, data) { return new Promise(res => this.socket.emit(ev, data, res)); }
  async create() { await this.ready(); const r = await this.emit('create', { name: this.name, playerId: this.playerId }); this.code = r.code; return r; }
  async join(code, extra = {}) { await this.ready(); const r = await this.emit('join', { code, name: this.name, playerId: this.playerId, ...extra }); if (r.ok) this.code = code; return r; }
  async watch(code) { await this.ready(); return this.emit('watch', { code }); }
  until(pred, ms = 5000) {
    return new Promise((res, rej) => {
      if (this.state && pred(this.state)) return res(this.state);
      const t = setTimeout(() => rej(new Error(`timeout waiting (last phase ${this.state && this.state.phase})`)), ms);
      this.waiters.push((s) => { if (pred(s)) { clearTimeout(t); res(s); return true; } return false; });
    });
  }
  phase(p, ms) { return this.until(s => s.phase === p, ms); }
  close() { this.socket.close(); }
}

/** create a room with `n` players (first is host) */
async function lobby(url, n, names = ['Ava', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo']) {
  const clients = [];
  const host = new Client(url, names[0]);
  await host.create(); clients.push(host);
  for (let i = 1; i < n; i++) { const c = new Client(url, names[i]); const r = await c.join(host.code); if (!r.ok) throw new Error(r.error); clients.push(c); }
  await sleep(30);
  return clients;
}

module.exports = { boot, Client, lobby, sleep, FAST };
