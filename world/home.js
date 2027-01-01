/* The world's home. It lives here day and night (Ariana, 12/26): one minute out here is one day there, always, whether or not anyone looks.
   Time is kept by the clock on the wall: the save remembers when it was made, and the world is brought up to now from there. */
import { DurableObject } from 'cloudflare:workers';
import { makeCore } from './core.js';
const MOVE_HASH = 'cf7268aa1e690b3666025b968c7584c7b8ed82992fb0a232483b8431fc229115'; // sha-256 of the one-time code that lets the world move in from Ariana's PC
const RATE = .4 / 1000, PART = 10, STEP = 3000, CHUNK = 1500000;   // ticks per millisecond; small moments in a tick; most ticks in one go; bytes per row
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const pipe = async (b, t) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t)).arrayBuffer());
const gz = (s) => pipe(s, new CompressionStream('gzip')), ungz = async (b) => new TextDecoder().decode(await pipe(b, new DecompressionStream('gzip')));
const num = (v) => typeof v === 'number' && isFinite(v) && Math.abs(v) < 50, hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');

export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.live = new Set(); this.known = new Set(); this.sentAt = 0; this.statAt = 0; this.savedAt = 0; this.bodyT = -1e9; this.bodyV = 0; this.timer = null; this.saving = null;
    this.core = makeCore((m) => this.cast(m));
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)'); this.sql.exec('CREATE TABLE IF NOT EXISTS body (d TEXT, n INTEGER, b BLOB, PRIMARY KEY (d, n))'); this.sql.exec('CREATE TABLE IF NOT EXISTS sig (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, j TEXT)');
      await this.open();
    });
  }
  get(k) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  set(k, v) { this.sql.exec('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v)); }
  async read(d) { const R = this.sql.exec('SELECT b FROM body WHERE d = ? ORDER BY n', d).toArray(); return R.length ? ungz(new Blob(R.map((r) => r.b))) : null; }
  /* the newest save that opens; a broken one never ends the world */
  async open() {
    const c = this.get('clock'); if (!c) return; const days = this.sql.exec("SELECT DISTINCT d FROM body WHERE d GLOB '20*' ORDER BY d DESC").toArray().map((r) => r.d);
    for (const d of ['now', ...days]) try { const s = await this.read(d); if (!s) continue; let w = this.core.World.load(s); if (!w.g || !w.cre) throw new Error('not a world'); if (w.K < this.core.WIDE) { try { const v = this.core.World.load(s); v.stretch(this.core.WIDE / v.K); w = v; } catch (e) { console.log('could not widen', String(e)); w = this.core.World.load(s); } } this.core.W = w; this.t0 = c.t0; this.w0 = c.w0; this.saidT = this.get('saidT') ?? w.t; if (this.saidT > w.t) this.saidT = w.t; return; } catch (e) { console.log('could not open', d, String(e)); }
  }
  now() { const W = this.core.W; return W.t + (W.sub || 0) / PART; }
  due() { return this.w0 + (Date.now() - this.t0) * RATE - this.now(); }
  /* bring it up to now. true when it's there */
  catchUp(most) { const W = this.core.W; let d = this.due(), n = 0; if (d > 12) { n = Math.min(most, Math.floor(d) - 1); W.run(n); d = this.due(); } if (n < most) { if (W.folk.length) for (let k = 0; d >= 1 / PART && k < 200; k++, d -= 1 / PART) W.part(); else for (; d >= 1; d--) W.tick(); } return this.due() < 13; }
  async save(day) {
    if (!this.core.W) return; if (this.saving) return this.saving; return this.saving = (async () => { try {
      const W = this.core.W, t = W.t, N = W.log.filter((e) => e.t > this.saidT), s = W.save(), b = await gz(s), at = new Date().toISOString(), today = at.slice(0, 10);
      this.ctx.storage.transactionSync(() => {
        const put = (d) => { this.sql.exec('DELETE FROM body WHERE d = ?', d); for (let i = 0, n = 0; i < b.length; i += CHUNK, n++) this.sql.exec('INSERT INTO body (d, n, b) VALUES (?, ?, ?)', d, n, b.slice(i, i + CHUNK)); }; put('now');
        if (day || !this.sql.exec('SELECT 1 FROM body WHERE d = ? LIMIT 1', today).toArray().length) { put(today); const D = this.sql.exec("SELECT DISTINCT d FROM body WHERE d GLOB '20*' ORDER BY d DESC").toArray().map((r) => r.d); for (const d of D.slice(14)) this.sql.exec('DELETE FROM body WHERE d = ?', d); }
        if (N.length) { this.saidT = N[N.length - 1].t; this.sql.exec('INSERT INTO sig (at, j) VALUES (?, ?)', at, N.map((e) => JSON.stringify({ ...e, day: Math.floor(e.t / 24), at })).join('\n')); this.set('saidT', this.saidT); }
        this.set('clock', { t0: this.t0, w0: this.w0 }); this.set('saved', { at, t });
      }); this.savedAt = Date.now();
    } finally { this.saving = null; } })();
  }
  async alarm() { if (!this.core.W) return; let there = true; try { there = this.catchUp(STEP); await this.save(); } finally { await this.ctx.storage.setAlarm(Date.now() + (there ? 5 * 60e3 : 500)); } }

  /* ---- while someone looks ---- */
  beat() {
    if (!this.core.W || !this.live.size) return this.rest(); const now = Date.now(); this.catchUp(60); this.watched(now);
    if (now - this.sentAt > 380) { this.sentAt = now; this.state(); } if (now - this.statAt > 1600) { this.statAt = now; this.core.stat(); }
    if (this.core.W.t - this.bodyT >= 400) this.body(); if (now - this.savedAt > 60e3) this.ctx.waitUntil(this.save());
  }
  /* the volcanic pool goes when someone at a computer watches it for a minute. phones don't count, and neither do Claude's quiet looks */
  watched(now) {
    const W = this.core.W, E = W.E, dt = Math.min(.5, (now - (this.beatAt || now)) / 1000); this.beatAt = now; if (!E || !E.ready || E.t0 != null) return; const on = [...this.live].some((s) => !s.quiet && !s.ph && now - (s.near || 0) < 1700);
    /* the moment before is kept, so it can be watched again from there */
    if (on && (E.watch || 0) + dt >= 60) { const s = W.save(); this.ctx.waitUntil((async () => { const b = await gz(s); this.ctx.storage.transactionSync(() => { this.sql.exec("DELETE FROM body WHERE d = 'again'"); for (let i = 0, n = 0; i < b.length; i += CHUNK, n++) this.sql.exec('INSERT INTO body (d, n, b) VALUES (?, ?, ?)', 'again', n, b.slice(i, i + CHUNK)); }); })()); }
    if (W.watchPool(on, dt)) { this.set('broke', new Date().toISOString()); this.body(); this.core.stat(); this.ctx.waitUntil(this.save()); }
  }
  wake() { if (!this.timer) this.timer = setInterval(() => { try { this.beat(); } catch (e) { console.log('beat', String(e && e.stack || e)); } }, 125); }
  rest() { if (this.timer) { clearInterval(this.timer); this.timer = null; } this.ctx.waitUntil(this.save()); }
  body() { this.bodyT = this.core.W.t; this.bodyV++; this.bodyS = null; this.cast({ k: 'body', v: this.bodyV }); }
  /* where everyone is, small enough for a phone: what never changes is told once */
  state(all) {
    const W = this.core.W, { C, V, kn } = this.core.everyone(), nk = kn.length / 15, KIND = this.core.KIND, cards = []; if (all) this.known.clear();
    for (const q of C) if (!this.known.has(q.id)) { this.known.add(q.id); cards.push([q.id, KIND[q.kind] ?? 10 + +q.kind.slice(1), q.big, +(q.seed + 100 * (q.sk || 0)).toFixed(5), q.born, ...q.lk.map((v) => +v.toFixed(3))]); } for (const q of V) if (!this.known.has('v' + q.id)) { this.known.add('v' + q.id); cards.push(['v' + q.id, +q.seed.toFixed(5), ...Array.from(q.g, (v) => +v.toFixed(4))]); }
    if (this.known.size > 4000) { this.known.clear(); }
    const wrap = (a) => { a %= 6.283185; return a > 3.141593 ? a - 6.283185 : a < -3.141593 ? a + 6.283185 : a; }, b = new ArrayBuffer(8 + C.length * 12 + V.length * 14 + nk * 30), D = new DataView(b), I = (o, v, s) => D.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(v * s))), true); D.setUint32(0, C.length, true); D.setUint32(4, V.length, true); let o = 8;
    for (const q of C) { D.setUint32(o, q.id, true); I(o + 4, q.x * .9, 6000); I(o + 6, q.z * .9, 6000); I(o + 8, wrap(q.an), 10000); I(o + 10, q.gr ?? W.grown(q), 8000); o += 12; } for (const q of V) { D.setUint32(o, q.id, true); I(o + 4, q.x * .9, 6000); I(o + 6, q.z * .9, 6000); I(o + 8, wrap(q.an), 10000); I(o + 10, q.land, 10000); I(o + 12, q.h, 6000); o += 14; }
    /* later kinds: who, which line, which step, where, how deep, how big */ for (let j = 0; j < nk; j++, o += 30) { const r = kn.slice(j * 15, j * 15 + 15); D.setUint32(o, r[0], true); D.setUint8(o + 4, r[1] & 255); D.setUint8(o + 5, r[2]); D.setUint8(o + 6, (r[10] ? 1 : 0) + (r[12] ? 2 : 0)); D.setUint8(o + 7, r[1] >> 8); I(o + 8, r[3], 6000); I(o + 10, r[4], 6000); I(o + 12, wrap(r[5]), 10000); I(o + 14, wrap(r[6]), 10000); I(o + 16, r[7], 10000); I(o + 18, r[8], 3000); I(o + 20, r[9], 2500); I(o + 22, r[11] % 60, 500); D.setUint32(o + 24, Math.max(0, Math.round(r[13] * 10)), true); D.setUint16(o + 28, Math.min(65535, r[14]), true); }
    if (this.core.species()) this.cast({ k: 'species', list: W.sp }); this.cast({ k: 'st', t: W.t, cards, f: W.folk.filter((q) => !q.dead).map(this.core.one), th: this.core.things(), nk }, b);
  }
  cast(m, b) { if (!this.live.size) return; const f = this.pack(m, b), often = m.k === 'st' || m.k === 'stat'; for (const s of this.live) { if (often && s.owed > 5 && !(m.cards && m.cards.length)) continue; if (often) s.owed++; try { s.send(f); } catch (e) { this.gone(s); } } }
  pack(m, b) { const h = new TextEncoder().encode(JSON.stringify(m, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(4) : v)), o = new Uint8Array(4 + h.length + (b ? b.byteLength : 0)); new DataView(o.buffer).setUint32(0, h.length, true); o.set(h, 4); if (b) o.set(new Uint8Array(b), 4 + h.length); return o; }
  gone(s) { if (!this.live.delete(s)) return; if (s.eye) { s.eye = 0; if (![...this.live].some((c) => c.eye)) this.core.handle({ k: 'eye', on: 0, x: 0, z: 0, who: 0 }); } if (!this.live.size) this.rest(); }
  about(desk) { return { k: 'about', born: this.get('born'), alive: !!this.core.W, local: true, desk: this.get('desk'), key: this.key() }; }
  key() { let k = this.get('key'); if (!k) this.set('key', k = hex(16)); return k; }

  async fetch(req) {
    const u = new URL(req.url), p = u.pathname.slice('/api/world/'.length), k = u.searchParams.get('k') || (/(?:^|;\s*)wk=([a-f0-9]+)/.exec(req.headers.get('cookie') || '') || [])[1], mine = req.headers.get('x-world-owner') === '1' || (!!k && k === this.key()), W = this.core.W;
    if (p === 'move' && req.method === 'POST') return this.move(req);
    if (p === 'me') return J({ in: mine, alive: mine ? !!W : undefined }, 200, mine && u.searchParams.get('k') ? { 'set-cookie': `wk=${this.key()}; Path=/api/world; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax` } : {});
    if (!mine) return J({ error: 'signin' }, 401); if (p === 'live') {
      if (req.headers.get('upgrade') !== 'websocket') return J({ error: 'upgrade' }, 426); let same = false; try { same = new URL(req.headers.get('origin')).host === u.host; } catch (e) {} if (!same) return J({ error: 'origin' }, 403);
      const [a, s] = Object.values(new WebSocketPair()); s.accept(); s.owed = 0; s.addEventListener('message', (e) => { try { this.hear(s, JSON.parse(e.data)); } catch (x) { console.log('odd message', String(x)); } }); s.addEventListener('close', () => { this.gone(s); try { s.close(); } catch (e) {} }); s.addEventListener('error', () => this.gone(s));
      this.live.add(s); s.send(this.pack(this.about())); if (W) { this.catchUp(STEP); s.send(this.pack({ k: 'species', list: W.sp })); if (!this.bodyV || W.t - this.bodyT > 40) this.body(); else s.send(this.pack({ k: 'body', v: this.bodyV })); this.state(true); this.core.stat(); this.wake(); if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 5 * 60e3); }
      return new Response(null, { status: 101, webSocket: a });
    }
    if (p === 'body' && u.searchParams.get('d') === 'again') { const R = this.sql.exec("SELECT b FROM body WHERE d = 'again' ORDER BY n").toArray(); return R.length ? new Response(new Blob(R.map((r) => r.b)), { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } }) : J({ error: 'none' }, 404); }
    /* is it time, and is a computer of hers looking? for the notice */
    if (p === 'ready') { if (W) this.catchUp(STEP); const E = W && W.E; return J({ time: !!(E && E.ready && E.t0 == null), here: [...this.live].some((s) => !s.ph && !s.quiet), day: W ? W.day : 0, ev: W ? W.ev.filter((e) => ['came', 'came2', 'met', 'young', 'left', 'last'].includes(e.k)).map((e) => ({ k: e.k, n: e.n, d: e.d })) : [] }); }
    if (p === 'body' && W) { if (!this.bodyS) this.bodyS = gz(W.save()); return new Response(await this.bodyS, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } }); }
    if (p === 'signals') { const q = this.sql.exec('SELECT j FROM sig ORDER BY id'), e = new TextEncoder(); return new Response(new ReadableStream({ pull(c) { const r = q.next(); if (r.done) c.close(); else c.enqueue(e.encode(r.value.j + '\n')); } }), { headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': 'attachment; filename="signals.jsonl"', 'cache-control': 'no-store' } }); }
    return J({ error: 'none' }, 404);
  }
  hear(s, d) {
    if (!d || typeof d.k !== 'string') return; if (d.k === 'got') { s.owed = Math.max(0, s.owed - 1); return; }
    if (d.k === 'hi') { s.ph = d.ph ? 1 : 0; s.quiet = d.quiet ? 1 : 0; s.desk = d.desk ? 1 : 0; return; } if (s.quiet && d.k !== 'ask' && d.k !== 'phrases' && d.k !== 'book' && d.k !== 'ferns') return; if (d.k === 'near') { s.near = Date.now(); return; }
    if (d.k === 'desk' && d.cam) { const c = {}; for (const k of ['az', 'el', 'zoom', 'tx', 'ty', 'tz']) c[k] = num(d.cam[k]) ? d.cam[k] : k === 'zoom' ? 1 : 0; c.follow = Number.isInteger(d.cam.follow) ? d.cam.follow : null; this.set('desk', c); return this.cast({ k: 'desk', cam: c }); } const W = this.core.W, H = this.core.handle; if (!W) return;
    if (d.k === 'ask') return H({ k: 'ask', id: +d.id || 0 }); if (d.k === 'phrases') return H({ k: 'phrases' }); if (d.k === 'book') return H({ k: 'book' }); if (d.k === 'ferns') return H({ k: 'ferns' }); if (d.k === 'eye' && num(d.x) && num(d.z)) { s.eye = d.on ? 1 : 0; if (!d.on && [...this.live].some((c) => c.eye)) return; return H({ k: 'eye', on: d.on ? 1 : 0, x: d.x, z: d.z, who: +d.who || 0 }); } if (d.k === 'touch' && num(d.x) && num(d.z)) return H({ k: 'touch', x: d.x, z: d.z, on: d.on ? 1 : 0 }); if (d.k === 'speak' && typeof d.text === 'string') return H({ k: 'speak', text: d.text.slice(0, 120) }); if (d.k === 'echo' && typeof d.s === 'string' && (Object.hasOwn(W.words, d.s) || Object.hasOwn(W.duos || {}, d.s) || Object.hasOwn(W.phrases || {}, d.s))) return H({ k: 'echo', s: d.s });
  }
  /* moving in, once, from the PC. the code is good for a day after the first time, in case the first try went wrong */
  async move(req) {
    const f = this.get('fails') || { n: 0, t: 0 }; if (f.n >= 5 && Date.now() - f.t < 3600e3) return J({ error: 'wait' }, 429);
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(req.headers.get('x-move') || '').trim())))].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (h !== MOVE_HASH) { this.set('fails', { n: Date.now() - f.t > 3600e3 ? 1 : f.n + 1, t: Date.now() }); return J({ error: 'code' }, 403); } const m = this.get('moved'); if (m && Date.now() - m > 864e5) return J({ error: 'done' }, 409);
    const s = await req.text(); let w; try { w = this.core.World.load(s); if (!w.g || !w.cre || !(w.v >= 2 || w.cre.length)) throw new Error('empty'); this.core.World.load(w.save()); } catch (e) { return J({ error: 'not a world', detail: String(e) }, 400); }
    this.core.W = w; this.t0 = Date.now(); this.w0 = w.t + (w.sub || 0) / PART; this.saidT = w.t; this.bodyV = 0; this.known.clear(); if (!m) this.set('moved', Date.now()); const b = req.headers.get('x-born'); if (b && !isNaN(Date.parse(b))) this.set('born', new Date(b).toISOString()); this.set('saidT', w.t); await this.save(true); await this.ctx.storage.setAlarm(Date.now() + 60e3);
    for (const c of this.live) try { c.close(1012, 'moved'); } catch (e) {} return J({ ok: true, day: w.day, minutes: +(w.t / 24).toFixed(2), born: this.get('born') });
  }
}
