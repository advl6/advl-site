// advl.studio: serves public/ as static assets. Two things run through here first:
// 1. /img/og/card.jpg returns one of the three business-card fronts at random, so a shared link shows a different card (Ariana, 11/15).
// 2. /api/closet/* is advl closet, Ariana's private closet app (live 12/20): her pieces in D1 (binding DB), photos in R2 (binding PHOTOS),
//    her own sign-in (a passphrase, set once with a one-time setup code), and the morning "did you wear it?" push (cron, Web Push).
//    Wishlist links are watched for price and stock (hourly cron, each link about every 6 hours) and alert by push (12/20);
//    shop pictures and described pieces become cut-out PNGs (Images binding, background removal); described pieces are drawn by Workers AI.
// 3. /api/world/* is the world (Ariana's simulated world, 12/26): it lives in one Durable Object (world/home.js, binding WORLD), page at /world, same passphrase as her closet.
// Everything else goes straight to the files.

import { World } from './world/home.js';
export { World };

const SETUP_HASH = '761dd3088a1d1c884b36f7d4a2f1dfceba82fc1a68bb6f4832e3f761bfbf0f6d'; // sha-256 of the one-time setup code given to Ariana in chat
const ZONE = 'America/Los_Angeles';
const enc = new TextEncoder();

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/img/og/card.jpg') {
      const n = 1 + Math.floor(Math.random() * 3);
      const res = await env.ASSETS.fetch(new Request(new URL('/img/og/card-' + n + '.jpg', url), request));
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'no-store');
      return new Response(res.body, { status: res.status, headers });
    }
    if (url.pathname.startsWith('/api/world/')) {
      if (!env.WORLD) return J({ error: 'asleep' }, 503);
      let owner = false; try { await schema(env); owner = (await signedIn(request, env)) === ''; } catch (e) {}
      if (url.pathname.startsWith('/api/world/push/')) { if (!owner) return J({ error: 'signin' }, 401); try { return await worldPush(request, env, url.pathname.slice(16)); } catch (e) { return J({ error: 'server', detail: String(e && e.message || e) }, 500); } }
      const h = new Headers(request.headers); h.set('x-world-owner', owner ? '1' : '0'); h.delete('authorization');
      return env.WORLD.get(env.WORLD.idFromName('ariana')).fetch(new Request(request, { headers: h }));
    }
    if (url.pathname.startsWith('/api/closet/')) {
      request.ctx = ctx;   // lets a test notification go out a little later (push/test with delay)
      try { return await closet(request, env, url); }
      catch (e) { return J({ error: 'server', detail: String(e && e.message || e) }, 500); }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    // every 15 minutes: the check-in and the wishlist round-up at the times she set (settings ⋯), and a few wishlist links each hour
    ctx.waitUntil((async () => {
      await schema(env);
      const all = await users(env), now = hhmm(), today = day();
      for (const uid of ['', ...Object.keys(all).filter(k => !all[k].closed)]) {   // Ariana's closet, then each friend's
        const e = scope(env, uid); try { await schema(e); } catch (x) { continue; }
        const pr = await prefs(e);
        if (pr.morningOn && due(pr.morning, now) && (await kvGet(e, 'sent_morning')) !== today) { await kvSet(e, 'sent_morning', today); await morning(e).catch(() => {}); }
        if (pr.wxOn && due(pr.wx, now) && (await kvGet(e, 'sent_wx')) !== today) { await kvSet(e, 'sent_wx', today); await wxBrief(e).catch(() => {}); }
        if (pr.wishAt !== 'now' && due(pr.wishAt, now) && (await kvGet(e, 'sent_wish')) !== today) { await kvSet(e, 'sent_wish', today); await wishRoundup(e).catch(() => {}); }
        if (+now.slice(3) < 15) await watchAll(e).catch(() => {});
      }
      // the world sends its own (12/29, Ariana: "notifications should come through the world"), to the devices signed up on its page (table wsubs), from 8 in the morning to midnight
      if (env.WORLD && now >= '08:00') try {
        const e = scope(env, ''), r = await worldNow(env), n = await worldDevices(env);
        // someone came: in the words of its own log
        const told = await kvGet(e, 'world_told'); if (n && told != null) { const L = (r.ev || []).filter(v => v.d > +told); if (L.length) { await kvSet(e, 'world_told', String(Math.max(...L.map(v => v.d)))); await pushAll(env, { title: 'The world', body: L.map(v => v.n + '.').join(' '), url: '/world' }, false, 'wsubs'); } }
        // when it's time: one notice a day, in the daytime, once a computer of hers is looking at it (her desktop background counts). until a device is signed up with the world, the closet still sends this one, so it can't be missed
        if (now < '22:30' && r.time && r.here && (await kvGet(e, 'sent_world')) !== today) { await kvSet(e, 'sent_world', today); await pushAll(n ? env : e, { title: 'It’s time.', body: 'Open the world.', url: '/world' }, false, n ? 'wsubs' : 'subs'); }
      } catch (x) { console.log('world notice', String(x && x.message || x)); }
    })());
  }
};

/* ---------- helpers ---------- */
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const b64u = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; };
const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rid = (n = 12) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const day = (ms = Date.now(), add = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms + add * 864e5));

const ready = {};
function schema(env) {
  const u = env.UID || '';
  return ready[u] = ready[u] || env.DB.batch([
    `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`,
    `CREATE TABLE IF NOT EXISTS pieces (id TEXT PRIMARY KEY, name TEXT, cat TEXT, sec TEXT, kind TEXT, note TEXT, color TEXT, photo TEXT, shop TEXT, price TEXT, url TEXT, size TEXT, created INTEGER)`,
    `CREATE TABLE IF NOT EXISTS wash (id TEXT PRIMARY KEY, since TEXT)`,
    `CREATE TABLE IF NOT EXISTS outfits (id TEXT PRIMARY KEY, name TEXT, pieces TEXT, created INTEGER)`,
    `CREATE TABLE IF NOT EXISTS plan (day TEXT PRIMARY KEY, outfit TEXT, worn TEXT)`,
    `CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, sub TEXT, created INTEGER)`,
    `CREATE TABLE IF NOT EXISTS watch (id TEXT PRIMARY KEY, price REAL, was REAL, cur TEXT, low REAL, high REAL, stock TEXT, size_stock TEXT, ev TEXT, evt INTEGER, checked INTEGER, err TEXT)`,
    `CREATE TABLE IF NOT EXISTS hist (id TEXT, t INTEGER, price REAL)`,
    `CREATE TABLE IF NOT EXISTS wears (id TEXT, day TEXT, PRIMARY KEY (id, day))`,
    `CREATE TABLE IF NOT EXISTS pics (id TEXT, ts INTEGER, what TEXT, PRIMARY KEY (id, ts))`
  ].map(q => env.DB.prepare(q))).then(() => env.DB.prepare('ALTER TABLE outfits ADD COLUMN fit TEXT').run().catch(() => {})).then(() => env.DB.prepare('ALTER TABLE plan ADD COLUMN feel INTEGER').run().catch(() => {})).then(() => env.DB.prepare('ALTER TABLE pieces ADD COLUMN src TEXT').run().catch(() => {})).then(() => env.DB.prepare('ALTER TABLE watch ADD COLUMN good INTEGER').run().catch(() => {})).then(() => env.DB.prepare('ALTER TABLE watch ADD COLUMN via TEXT').run().catch(() => {})).then(() => env.DB.prepare('ALTER TABLE pieces ADD COLUMN washed TEXT').run().catch(() => {})).then(() => env.DB.prepare('ALTER TABLE pieces ADD COLUMN layer TEXT').run().catch(() => {})).catch(e => { ready[u] = null; throw e; });
}
const kvGet = async (env, k) => (await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(k).first())?.v ?? null;
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v).run();

/* ---------- closets for other people (12/21, Ariana: invite codes) ----------
   Ariana's closet is the original tables and photo keys, unchanged (uid ''). Each friend's closet gets its own tables (u_<uid>_pieces …) and photo keys (u/<uid>/…):
   scope() hands every function an env whose DB and PHOTOS quietly use that closet's tables and keys, so the rest of the code stays as it was.
   Sign-in, invite codes, the friends list and limits live in Ariana's kv (the base env). */
/* wear rules (12/21, Ariana): when an outfit is marked worn, each piece counts a wear; it goes to the wash once it reaches its number of wears
   since it was last washed. Shoes, bags and accessories never go; outerwear after 3 wears, or after 1 on a day above 67°F; jeans and trousers after 3; everything else after 1. */
function washAfter(p, hot) {
  const c = p.cat || '', n = (p.name || '') + ' ' + (p.kind || '');
  if (c === 'shoes' || c === 'bags' || c === 'accessories') return 0;   // shoes, bags and accessories never go to the wash
  if (c === 'outer') return hot ? 1 : 3;
  if (c === 'bottoms' && /\b(jeans?|denim|trousers?|pants|slacks)\b/i.test(n)) return 3;
  return 1;
}
async function dayMax(env, d) {   // the day's high in San Francisco (°F), from Open-Meteo, kept per day
  const k = 'tmax:' + d, have = await kvGet(env, k); if (have != null && have !== '') return +have;
  try {
    const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=37.79&longitude=-122.42&daily=temperature_2m_max&temperature_unit=fahrenheit&timezone=America%2FLos_Angeles&past_days=14&forecast_days=2`)).json();
    const i = (j.daily && j.daily.time || []).indexOf(d); if (i < 0) return null;
    const t = j.daily.temperature_2m_max[i]; if (t != null && d < day()) await kvSet(env, k, String(t)); return t;
  } catch (e) { return null; }
}
async function wore(env, ids, d, yes) {   // record (or undo) a day's wear for these pieces and apply the wash rules
  const DB = env.DB; if (!ids.length) return;
  if (!yes) { await DB.batch(ids.flatMap(id => [DB.prepare('DELETE FROM wears WHERE id=? AND day=?').bind(id, d), DB.prepare('DELETE FROM wash WHERE id=? AND since=?').bind(id, d)])); return; }
  await DB.batch(ids.map(id => DB.prepare('INSERT OR IGNORE INTO wears (id,day) VALUES (?,?)').bind(id, d)));
  const ps = (await DB.prepare(`SELECT p.id, p.cat, p.name, p.kind, (SELECT COUNT(*) FROM wears w WHERE w.id=p.id AND w.day > COALESCE(p.washed,'')) AS n FROM pieces p WHERE p.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results;
  let hot = null; if (ps.some(p => p.cat === 'outer')) { const t = await dayMax(env, d); hot = t != null && t > 67; }
  const q = ps.filter(p => { const k = washAfter(p, hot); return k && p.n >= k; }).map(p => DB.prepare('INSERT OR IGNORE INTO wash (id,since) VALUES (?,?)').bind(p.id, d));
  if (q.length) await DB.batch(q);
}
async function wearsOnce(env) {   // first run: count past wears from the plan's worn days
  if (await kvGet(env, 'wears1')) return;
  const rows = (await env.DB.prepare("SELECT plan.day AS day, outfits.pieces AS pieces FROM plan JOIN outfits ON outfits.id = plan.outfit WHERE plan.worn = 'yes'").all()).results;
  const q = []; for (const r of rows) for (const id of JSON.parse(r.pieces || '[]')) q.push(env.DB.prepare('INSERT OR IGNORE INTO wears (id,day) VALUES (?,?)').bind(id, r.day));
  for (let i = 0; i < q.length; i += 50) await env.DB.batch(q.slice(i, i + 50));
  await kvSet(env, 'wears1', '1');
}
const TABLES = /\b(FROM|INTO|UPDATE|JOIN|TABLE IF NOT EXISTS|TABLE)\s+(kv|pieces|wash|outfits|plan|subs|watch|hist|wears|pics)\b/g;
const QUAL = /\b(pieces|wash|outfits|plan|watch|hist|wears)\.(?=[a-z_])/g;   // table-qualified columns (pieces.src)
function scope(env, uid) {
  if (!uid) return env;
  const pre = 'u_' + uid + '_', kp = 'u/' + uid + '/', R = env.PHOTOS, D = env.DB;
  const DB = { prepare: q => D.prepare(q.replace(TABLES, (m, k, t) => k + ' ' + pre + t).replace(QUAL, (m, t) => pre + t + '.')), batch: a => D.batch(a) };
  const PHOTOS = { get: (k, o) => R.get(kp + k, o), head: k => R.head(kp + k), put: (k, v, o) => R.put(kp + k, v, o), delete: k => R.delete(Array.isArray(k) ? k.map(x => kp + x) : kp + k) };
  return { ...env, DB, PHOTOS, UID: uid };
}
const users = async env => { try { return JSON.parse(await kvGet(env, 'users') || '{}'); } catch (e) { return {}; } };
const LIMITS = { draw: 20, cut: 40 };
async function limits(env) { try { return { ...LIMITS, ...JSON.parse(await kvGet(env, 'limits') || '{}') }; } catch (e) { return { ...LIMITS }; } }
/* a friend's daily allowance of drawn pictures and cut-outs (Ariana's closet has none); counted in the closet's own kv per day */
async function spend(genv, env, kind) {
  if (!env.UID) return true;
  const lim = (await limits(genv))[kind], k = 'use:' + day(), u = JSON.parse(await kvGet(env, k) || '{}');
  if ((u[kind] || 0) >= lim) return false;
  u[kind] = (u[kind] || 0) + 1; await kvSet(env, k, JSON.stringify(u)); return true;
}
async function dropCloset(env, uid) {   // closing a friend's closet removes its tables and photos
  const pre = 'u_' + uid + '_';
  for (const t of ['kv', 'pieces', 'wash', 'outfits', 'plan', 'subs', 'watch', 'hist', 'wears', 'pics']) await env.DB.prepare(`DROP TABLE IF EXISTS ${pre}${t}`).run().catch(() => {});
  let cur; do { const l = await env.PHOTOS.list({ prefix: 'u/' + uid + '/', cursor: cur }); if (l.objects.length) await env.PHOTOS.delete(l.objects.map(o => o.key)); cur = l.truncated ? l.cursor : null; } while (cur);
}

/* ---------- sign-in: a passphrase (PBKDF2), a signed session cookie that lasts a year ---------- */
async function hashPass(pass, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 }, key, 256));
}
async function hmac(env, msg) {
  let sec = await kvGet(env, 'session_secret');
  if (!sec) { sec = rid(32); await kvSet(env, 'session_secret', sec); }
  const key = await crypto.subtle.importKey('raw', enc.encode(sec), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function sessionValue(env, uid) {   // Ariana's keeps its old shape; a friend's carries their closet id
  const ver = uid ? String(((await users(env))[uid] || {}).ver || 1) : (await kvGet(env, 'pass_ver') || '1');
  const exp = Date.now() + 400 * 864e5, body = exp + '.' + rid(9) + '.' + ver + (uid ? '.' + uid : '');
  return `${body}.${await hmac(env, body)}`;
}
async function session(env, uid) { return `cs=${await sessionValue(env, uid)}; Path=/; Max-Age=${400 * 86400}; HttpOnly; Secure; SameSite=Lax`; }
/* who is signed in: '' for Ariana, a closet id for a friend, false for nobody */
async function signedIn(request, env) {
  /* the website sends the cookie; the iPhone app's widget and Share button send the same value as a bearer token */
  const m = /(?:^|;\s*)cs=([^;]+)/.exec(request.headers.get('cookie') || '') || /^Bearer\s+([\w.-]+)$/.exec(request.headers.get('authorization') || ''); if (!m) return false;
  const p = m[1].split('.'); if (p.length !== 4 && p.length !== 5) return false;
  const body = p.slice(0, -1).join('.'), uid = p.length === 5 ? p[3] : '';
  if (+p[0] < Date.now()) return false;
  if (uid) { const u = (await users(env))[uid]; if (!u || u.closed || p[2] !== String(u.ver || 1)) return false; }
  else if (p[2] !== (await kvGet(env, 'pass_ver') || '1')) return false;
  return (await hmac(env, body)) === p[p.length - 1] ? uid : false;
}
async function throttle(env, who = '') {
  const f = JSON.parse(await kvGet(env, 'fails' + who) || '{"n":0,"t":0}');
  if (f.n >= 5 && Date.now() - f.t < 15 * 60e3) return f;
  return null;
}
async function failed(env, who = '') {
  const f = JSON.parse(await kvGet(env, 'fails' + who) || '{"n":0,"t":0}');
  await kvSet(env, 'fails' + who, JSON.stringify({ n: Date.now() - f.t > 15 * 60e3 ? 1 : f.n + 1, t: Date.now() }));
}

/* ---------- the API ---------- */
async function closet(request, env, url) {
  await schema(env);
  const path = url.pathname.slice('/api/closet/'.length), M = request.method;
  const body = async () => { try { return await request.json(); } catch (e) { return {}; } };
  if (M !== 'GET' && request.headers.get('x-closet') !== '1') return J({ error: 'header' }, 400);  // blocks cross-site form posts

  if (path === 'me') { const u = await signedIn(request, env); return J({ setup: !!(await kvGet(env, 'pass_hash')), in: u !== false, owner: u === '', name: u ? ((await users(env))[u] || {}).name : u === '' ? 'advl' : null }); }
  if (path === 'setup' && M === 'POST') {
    if (await kvGet(env, 'pass_hash')) return J({ error: 'done' }, 409);
    if (await throttle(env)) return J({ error: 'wait' }, 429);
    const b = await body();
    if ((await sha256(String(b.code || '').trim().toLowerCase())) !== SETUP_HASH) { await failed(env); return J({ error: 'code' }, 403); }
    if (String(b.pass || '').length < 10) return J({ error: 'short' }, 400);
    const salt = rid(16); await kvSet(env, 'pass_salt', salt); await kvSet(env, 'pass_hash', await hashPass(b.pass, salt)); await kvSet(env, 'pass_ver', '1');
    return J({ ok: true }, 200, { 'set-cookie': await session(env) });
  }
  if (path === 'login' && M === 'POST') {   // name + passphrase: 'advl' (or no name) is Ariana's closet, any other name a friend's
    const b = await body(), name = String(b.name || '').trim().toLowerCase();
    if (name && name !== 'advl' && name !== 'advl closet') {
      const all = await users(env), uid = Object.keys(all).find(k => !all[k].closed && all[k].name.toLowerCase() === name), who = ':' + (uid || name.slice(0, 40));
      const w = await throttle(env, who); if (w) return J({ error: 'wait', until: w.t + 15 * 60e3 }, 429);
      if (!uid || (await hashPass(String(b.pass || ''), all[uid].salt)) !== all[uid].hash) { await failed(env, who); return J({ error: 'pass' }, 403); }
      await kvSet(env, 'fails' + who, '{"n":0,"t":0}');
      return J({ ok: true }, 200, { 'set-cookie': await session(env, uid) });
    }
    const w = await throttle(env); if (w) return J({ error: 'wait', until: w.t + 15 * 60e3 }, 429);
    const salt = await kvGet(env, 'pass_salt');
    if (!salt || (await hashPass(String(b.pass || ''), salt)) !== await kvGet(env, 'pass_hash')) { await failed(env); return J({ error: 'pass' }, 403); }
    await kvSet(env, 'fails', '{"n":0,"t":0}');
    return J({ ok: true }, 200, { 'set-cookie': await session(env) });
  }
  if ((path === 'code' || path === 'join') && M === 'POST') {   // an invite code opens one new closet, once
    const b = await body(), code = String(b.code || '').trim().toUpperCase(), who = ':code';
    const w = await throttle(env, who); if (w) return J({ error: 'wait' }, 429);
    const inv = JSON.parse(await kvGet(env, 'invites') || '[]'), it = inv.find(x => x.code === code && !x.used && !x.revoked);
    if (!it) { await failed(env, who); return J({ error: 'code' }, 403); }
    if (path === 'code') return J({ ok: true });
    const name = String(b.name || '').trim().slice(0, 40), all = await users(env);
    if (!name) return J({ error: 'name' }, 400);
    if (name.toLowerCase() === 'advl' || Object.values(all).some(u => !u.closed && u.name.toLowerCase() === name.toLowerCase())) return J({ error: 'taken' }, 409);
    if (String(b.pass || '').length < 10) return J({ error: 'short' }, 400);
    let uid; do { uid = [...crypto.getRandomValues(new Uint8Array(8))].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); } while (all[uid]);
    const salt = rid(16); all[uid] = { name, salt, hash: await hashPass(b.pass, salt), ver: 1, created: Date.now(), code };
    it.used = uid; it.usedAt = Date.now();
    await kvSet(env, 'users', JSON.stringify(all)); await kvSet(env, 'invites', JSON.stringify(inv)); await schema(scope(env, uid));
    return J({ ok: true }, 200, { 'set-cookie': await session(env, uid) });
  }
  if (path === 'logout' && M === 'POST') return J({ ok: true }, 200, { 'set-cookie': 'cs=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });

  if (path === 'feed' || path.startsWith('feed/')) {   // a friend's widget adds ?u=<their closet id>
    const fu = url.searchParams.get('u') || ''; if (fu) { const u = (await users(env))[fu]; if (!u || u.closed) return J({ error: 'off' }, 404); await schema(scope(env, fu)); }
    return feed(request, scope(env, fu), path, M, body, fu);
  }

  const uid = await signedIn(request, env); if (uid === false) return J({ error: 'signin' }, 401);
  const genv = env;
  /* a token for the iPhone app's widget and Share button (same signature and expiry as the cookie) */
  if (path === 'token' && M === 'POST') return J({ token: await sessionValue(genv, uid) });
  /* delete my closet (App Store rule): a friend's closet, with their passphrase; Ariana's own closet is never deleted this way */
  if (path === 'account/delete' && M === 'POST') {
    if (uid === '') return J({ error: 'owner' }, 403);
    const b = await body(), all = await users(genv), u = all[uid];
    if (!u || (await hashPass(String(b.pass || ''), u.salt)) !== u.hash) { await failed(genv, ':' + uid); return J({ error: 'pass' }, 403); }
    await dropCloset(genv, uid); all[uid] = { closed: Date.now(), ver: (u.ver || 1) + 1, deleted: true }; await kvSet(genv, 'users', JSON.stringify(all));   // name and passphrase go too; the invite shows as closed
    return J({ ok: true }, 200, { 'set-cookie': 'cs=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });
  }
  /* Ariana only: invite codes, the closets they opened, the daily limits */
  if (path.startsWith('invites')) {
    if (uid !== '') return J({ error: 'no' }, 403);
    const inv = JSON.parse(await kvGet(genv, 'invites') || '[]'), all = await users(genv), b = M === 'POST' ? await body() : {};
    if (path === 'invites/new' && M === 'POST') {
      const W = ['MOSS', 'FERN', 'SAND', 'SAGE', 'PLUM', 'RUST', 'OLIVE', 'CLAY', 'LINEN', 'SILK', 'WOOL', 'DUNE'], A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      let code; do { code = W[crypto.getRandomValues(new Uint8Array(1))[0] % W.length] + '-' + [...crypto.getRandomValues(new Uint8Array(4))].map(x => A[x % A.length]).join(''); } while (inv.some(x => x.code === code));
      inv.unshift({ code, made: Date.now() }); await kvSet(genv, 'invites', JSON.stringify(inv));
    }
    if (path === 'invites/revoke' && M === 'POST') { const it = inv.find(x => x.code === b.code && !x.used); if (it) { it.revoked = Date.now(); await kvSet(genv, 'invites', JSON.stringify(inv)); } }
    if (path === 'invites/close' && M === 'POST') {
      const it = inv.find(x => x.code === b.code && x.used), u = it && all[it.used];
      if (u && !u.closed) { u.closed = Date.now(); u.ver = (u.ver || 1) + 1; await kvSet(genv, 'users', JSON.stringify(all)); await dropCloset(genv, it.used); }
    }
    if (path === 'invites/limits' && M === 'POST') { const l = await limits(genv); for (const k of ['draw', 'cut']) if (b[k] != null) l[k] = Math.max(0, Math.min(500, Math.round(+b[k] || 0))); await kvSet(genv, 'limits', JSON.stringify(l)); }
    const today = 'use:' + day(), use = {};
    for (const k of Object.keys(all)) if (!all[k].closed) { try { use[k] = JSON.parse(await kvGet(scope(genv, k), today) || '{}'); } catch (e) { use[k] = {}; } }
    return J({ invites: inv.map(x => ({ code: x.code, made: x.made, revoked: !!x.revoked, used: !!x.used, name: x.used && all[x.used] ? all[x.used].name : null, usedAt: x.usedAt || null, closed: !!(x.used && all[x.used] && all[x.used].closed) })),
      limits: await limits(genv), closets: Object.values(all).filter(u => !u.closed).length, today: Object.values(use).reduce((a, u) => ({ draw: a.draw + (u.draw || 0), cut: a.cut + (u.cut || 0) }), { draw: 0, cut: 0 }) });
  }
  env = scope(env, uid); if (uid) await schema(env);
  const DB = env.DB;
  await tidyOnce(env).catch(() => {});

  if (path === 'all') {
    await wearsOnce(env).catch(() => {});
    const wr = (await DB.prepare("SELECT w.id AS id, COUNT(*) AS total, SUM(CASE WHEN w.day > COALESCE(p.washed,'') THEN 1 ELSE 0 END) AS n FROM wears w LEFT JOIN pieces p ON p.id = w.id GROUP BY w.id").all()).results;
    const [p, w, o, pl, s, wa, hi] = await DB.batch([
      DB.prepare('SELECT * FROM pieces ORDER BY created DESC'), DB.prepare('SELECT * FROM wash'), DB.prepare('SELECT * FROM outfits ORDER BY created DESC'),
      DB.prepare('SELECT * FROM plan WHERE day >= ? AND day <= ?').bind(day(Date.now(), -35), day(Date.now(), 21)), DB.prepare('SELECT COUNT(*) AS n FROM subs'),
      DB.prepare('SELECT * FROM watch'), DB.prepare('SELECT id,t,price FROM hist WHERE t > ? ORDER BY t').bind(Date.now() - 120 * 864e5)]);
    const hist = {}; for (const r of hi.results) (hist[r.id] = hist[r.id] || []).push([r.t, r.price]);
    return J({ pieces: p.results, wash: w.results, outfits: o.results.map(x => ({ ...x, pieces: JSON.parse(x.pieces || '[]'), fit: JSON.parse(x.fit || '{}') })), plan: pl.results, subs: s.results[0].n, today: day(), me: await kvGet(env, 'me_photo'), prefs: await prefs(env), owner: !uid, name: uid ? ((await users(genv))[uid] || {}).name : 'advl', uid: uid || null, limits: uid ? await limits(genv) : null,
      watch: Object.fromEntries(wa.results.map(r => [r.id, r])), hist, wears: Object.fromEntries(wr.map(r => [r.id, { n: r.n, total: r.total }])), fx: await fxRates(genv).catch(() => null) });
  }
  if (path === 'piece' && M === 'POST') {
    const b = await body(), id = b.id || rid(9), f = ['name', 'cat', 'sec', 'kind', 'note', 'color', 'photo', 'shop', 'price', 'url', 'size', 'src', 'layer'].map(k => b[k] == null ? null : String(b[k]).slice(0, k === 'note' ? 2000 : 600));
    await DB.prepare(`INSERT INTO pieces (id,name,cat,sec,kind,note,color,photo,shop,price,url,size,src,layer,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,cat=excluded.cat,sec=excluded.sec,kind=excluded.kind,note=excluded.note,color=excluded.color,photo=excluded.photo,shop=excluded.shop,price=excluded.price,url=excluded.url,size=excluded.size,src=COALESCE(excluded.src,pieces.src),layer=COALESCE(excluded.layer,pieces.layer)`)
      .bind(id, ...f, Date.now()).run();
    return J({ id });
  }
  let m;
  if ((m = /^piece\/([\w-]+)$/.exec(path)) && M === 'DELETE') {
    const p = await DB.prepare('SELECT photo FROM pieces WHERE id=?').bind(m[1]).first();
    if (p && p.photo) await env.PHOTOS.delete([p.photo, 'o/' + p.photo.slice(2)]);
    await DB.batch(['pieces', 'wash', 'watch', 'hist'].map(t => DB.prepare(`DELETE FROM ${t} WHERE id=?`).bind(m[1])));
    return J({ ok: true });
  }
  if ((m = /^situ\/([\w-]+)$/.exec(path)) && M === 'GET') {   // the in situ picture (12/21, Ariana): the original kept at o/, else the photo itself
    const o = await env.PHOTOS.get('o/' + m[1]) || await env.PHOTOS.get('p/' + m[1]); if (!o) return new Response('not found', { status: 404 });
    return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType || 'image/jpeg', 'cache-control': 'private, no-cache' } });
  }
  if ((m = /^photo\/([\w-]+)$/.exec(path))) {
    const key = 'p/' + m[1];
    if (M === 'PUT') {
      const type = request.headers.get('content-type') || '';
      if (!/^image\/(png|jpeg|webp|heic)$/.test(type)) return J({ error: 'type' }, 415);
      const buf = await request.arrayBuffer(); if (buf.byteLength > 12e6) return J({ error: 'big' }, 413);
      if (request.headers.get('x-new') === '1') await env.PHOTOS.put('o/' + m[1], buf, { httpMetadata: { contentType: type } });   // a new photo from her is the new in situ picture
      else if (!(await env.PHOTOS.head('o/' + m[1]))) { const was = await env.PHOTOS.get(key); if (was) await env.PHOTOS.put('o/' + m[1], await was.arrayBuffer(), { httpMetadata: was.httpMetadata }); }  // first replacement: keep the original
      await snap(env, m[1], request.headers.get('x-what') || 'edit');
      await env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type } });
      return J({ key });
    }
    if (M === 'GET') {
      const inm = request.headers.get('if-none-match'); const o = await env.PHOTOS.get(key, inm ? { onlyIf: { etagDoesNotMatch: inm.replace(/^W\/|"/g, '') } } : undefined); if (!o) return new Response('not found', { status: 404 });
      if (!('body' in o) || !o.body) return new Response(null, { status: 304, headers: { etag: o.httpEtag } });
      return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType || 'image/png', 'cache-control': 'private, no-cache', etag: o.httpEtag } });
    }
    if (M === 'DELETE') { await env.PHOTOS.delete([key, 'o/' + m[1]]); return J({ ok: true }); }   // h/ and s/ stay: the shop picture and history can bring it back
  }
  if (path === 'me' + '-photo' && M === 'POST') { const b = await body(); await kvSet(env, 'me_photo', b.key || ''); return J({ ok: true }); }
  if (path === 'wash' && M === 'POST') {
    const b = await body(), ids = (b.ids || []).map(String).slice(0, 60), t = day();
    await DB.batch(b.all ? [DB.prepare('UPDATE pieces SET washed=? WHERE id IN (SELECT id FROM wash)').bind(t), DB.prepare('DELETE FROM wash')]
      : ids.flatMap(id => b.on ? [DB.prepare('INSERT OR IGNORE INTO wash (id,since) VALUES (?,?)').bind(id, t)] : [DB.prepare('DELETE FROM wash WHERE id=?').bind(id), DB.prepare('UPDATE pieces SET washed=? WHERE id=?').bind(t, id)]));   // washed: wear counts start again
    return J({ ok: true });
  }
  if (path === 'outfit' && M === 'POST') {
    const b = await body(), id = b.id || rid(9);
    const ids = (b.pieces || []).map(String).slice(0, 12), fit = {};
    for (const k of ids) { const f = b.fit && b.fit[k]; if (f) fit[k] = { x: +(+f.x || 0).toFixed(4), y: +(+f.y || 0).toFixed(4), s: +(+f.s || 1).toFixed(3), r: +(+f.r || 0).toFixed(1) }; }
    await DB.prepare('INSERT INTO outfits (id,name,pieces,created,fit) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,pieces=excluded.pieces,fit=excluded.fit')
      .bind(id, String(b.name || 'Outfit').slice(0, 80), JSON.stringify(ids), Date.now(), JSON.stringify(fit)).run();
    return J({ id });
  }
  if ((m = /^outfit\/([\w-]+)$/.exec(path)) && M === 'DELETE') { await DB.prepare('DELETE FROM outfits WHERE id=?').bind(m[1]).run(); return J({ ok: true }); }
  if (path === 'plan' && M === 'POST') {
    const b = await body(); if (!/^\d{4}-\d\d-\d\d$/.test(b.day || '')) return J({ error: 'day' }, 400);
    if (b.outfit) await DB.prepare('INSERT INTO plan (day,outfit,worn) VALUES (?,?,NULL) ON CONFLICT(day) DO UPDATE SET outfit=excluded.outfit').bind(b.day, String(b.outfit)).run();
    else await DB.prepare('DELETE FROM plan WHERE day=?').bind(b.day).run();
    return J({ ok: true });
  }
  if (path === 'wore' && M === 'POST') {
    const b = await body(); if (!/^\d{4}-\d\d-\d\d$/.test(b.day || '')) return J({ error: 'day' }, 400);
    const ids = (b.pieces || []).map(String).slice(0, 20), q = [DB.prepare('INSERT INTO plan (day,outfit,worn) VALUES (?,?,?) ON CONFLICT(day) DO UPDATE SET worn=excluded.worn').bind(b.day, b.outfit || null, b.how || 'yes')];
    await DB.batch(q); await wore(env, ids, b.day, (b.how || 'yes') !== 'no'); return J({ ok: true });
  }
  /* how getting dressed felt (12/22, Ariana): 3 easy, 2 okay, 1 hard, 0 skipped; one per day, kept on the plan row */
  if (path === 'feel' && M === 'POST') {
    const b = await body(), v = Math.max(0, Math.min(3, parseInt(b.v, 10) || 0));
    if (!/^\d{4}-\d\d-\d\d$/.test(b.day || '')) return J({ error: 'day' }, 400);
    await DB.prepare('INSERT INTO plan (day,feel) VALUES (?,?) ON CONFLICT(day) DO UPDATE SET feel=excluded.feel').bind(b.day, v).run(); return J({ ok: true });
  }
  if (path === 'link' && M === 'POST') return J(await readLink((await body()).url));
  if ((m = /^watch\/([\w-]+)$/.exec(path)) && M === 'POST') {
    const p = await DB.prepare('SELECT * FROM pieces WHERE id=?').bind(m[1]).first(); if (!p || !p.url) return J({ error: 'no link' }, 404);
    return J({ watch: await checkOne(env, p, false) });
  }
  if (path === 'cutout' && M === 'POST') {   // a shop picture → a cut-out PNG in R2 for this piece
    if (!(await spend(genv, env, 'cut'))) return J({ error: 'limit', detail: 'today’s limit is reached; it resets at midnight' }, 429);
    const b = await body(), r = await cutTo(env, b.id ? String(b.id) : null, b.url, b.keep);
    return J(r.error ? { error: r.error } : r, r.error ? (r.error === 'url' ? 400 : r.error === 'big' ? 413 : 502) : 200);
  }
  if (path === 'share' && M === 'POST') { const b = await body(); if (!(await spend(genv, env, 'cut'))) b.noCut = true; return J(await share(env, b)); }
  if (path === 'setsrc' && M === 'POST') {   // show the listing's own picture (the shop won't hand it to the server)
    const b = await body(); if (!/^https:\/\//.test(b.url || '')) return J({ error: 'url' }, 400);
    await DB.prepare('UPDATE pieces SET src=?, photo=NULL WHERE id=?').bind(String(b.url).slice(0, 1500), String(b.id || '')).run(); return J({ ok: true });
  }
  if (path === 'revert' && M === 'POST') {   // put the original picture back: the saved original, or fetch it again from where it came from
    const b = await body(), p = await DB.prepare('SELECT * FROM pieces WHERE id=?').bind(String(b.id || '')).first();
    if (!p || !p.photo) return J({ error: 'none' }, 404);
    const k = p.photo.slice(2), o = await env.PHOTOS.get('o/' + k); await snap(env, k, 'before in situ');
    if (o) { await env.PHOTOS.put(p.photo, await o.arrayBuffer(), { httpMetadata: o.httpMetadata }); return J({ ok: true, from: 'saved' }); }
    if (p.src) {
      const r = await fetch(p.src, { headers: { 'user-agent': UA, accept: 'image/*' } }), type = (r.headers.get('content-type') || '').split(';')[0];
      if (r.ok && /^image\//.test(type)) { const buf = await r.arrayBuffer(); await env.PHOTOS.put('o/' + k, buf, { httpMetadata: { contentType: type } }); await env.PHOTOS.put(p.photo, buf, { httpMetadata: { contentType: type } }); return J({ ok: true, from: 'shop' }); }
    }
    return J({ error: 'none' }, 404);
  }
  /* picture history (12/23, Ariana): every picture a piece had before an edit is kept (last 10), plus the shop's own picture; any of them can come back */
  if ((m = /^pics\/([\w-]+)$/.exec(path)) && M === 'GET') {
    const p = await DB.prepare('SELECT src FROM pieces WHERE id=?').bind(m[1]).first();
    const rows = (await DB.prepare('SELECT ts, what FROM pics WHERE id=? ORDER BY ts DESC').bind(m[1]).all()).results;
    return J({ shop: !!(await env.PHOTOS.head('s/' + m[1])) || /^https:/.test((p && p.src) || ''), src: (p && p.src) || null, list: rows });
  }
  if ((m = /^pic\/([\w-]+)\/(shop|\d+)$/.exec(path)) && M === 'GET') {
    const o = await env.PHOTOS.get(m[2] === 'shop' ? 's/' + m[1] : 'h/' + m[1] + '/' + m[2]); if (!o) return new Response('not found', { status: 404 });
    return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType || 'image/png', 'cache-control': 'private, max-age=86400' } });
  }
  if (path === 'restore' && M === 'POST') {   // {id, ts} → that earlier picture is the photo again; {id, shop: true, cut} → the shop's own picture, cut out again or as it is
    const b = await body(), id = String(b.id || ''); if (!/^[\w-]+$/.test(id)) return J({ error: 'id' }, 400);
    const p = await DB.prepare('SELECT * FROM pieces WHERE id=?').bind(id).first(); if (!p) return J({ error: 'none' }, 404);
    const key = 'p/' + id;
    if (b.shop) {
      let o = await env.PHOTOS.get('s/' + id), buf, type;
      if (o) { buf = await o.arrayBuffer(); type = o.httpMetadata?.contentType || 'image/jpeg'; }
      else if (/^https:/.test(p.src || '')) {
        const r = await fetch(p.src, { headers: { 'user-agent': UA, accept: 'image/*' } }); type = (r.headers.get('content-type') || '').split(';')[0];
        if (!r.ok || !/^image\//.test(type)) return J({ error: 'shop', detail: 'the shop wouldn’t give the picture again' }, 502);
        buf = await r.arrayBuffer(); await env.PHOTOS.put('s/' + id, buf, { httpMetadata: { contentType: type } });
      } else return J({ error: 'none', detail: 'no shop picture was kept for this piece' }, 404);
      await env.PHOTOS.put('o/' + id, buf, { httpMetadata: { contentType: type } });
      if (!p.photo) await DB.prepare('UPDATE pieces SET photo=? WHERE id=?').bind(key, id).run();
      if (b.cut === false) { await snap(env, id, 'before shop picture'); await env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type } }); return J({ key, cut: false }); }
      if (!(await spend(genv, env, 'cut'))) return J({ error: 'limit', detail: 'today’s limit is reached; it resets at midnight' }, 429);
      return J(await keepCut(env, key, buf, type));
    }
    const h = await env.PHOTOS.get('h/' + id + '/' + parseInt(b.ts, 10)); if (!h) return J({ error: 'none' }, 404);
    const buf = await h.arrayBuffer(); await snap(env, id, 'before going back');
    await env.PHOTOS.put(key, buf, { httpMetadata: h.httpMetadata }); if (!p.photo) await DB.prepare('UPDATE pieces SET photo=? WHERE id=?').bind(key, id).run();
    return J({ key });
  }
  if (path === 'recut' && M === 'POST') {   // a picture already saved (pasted or uploaded): take its background away
    if (!(await spend(genv, env, 'cut'))) return J({ error: 'limit', detail: 'today’s limit is reached; it resets at midnight' }, 429);
    const key = String((await body()).key || ''); if (!/^p\/[\w-]+$/.test(key)) return J({ error: 'key' }, 400);
    const o = await env.PHOTOS.get('o/' + key.slice(2)) || await env.PHOTOS.get(key); if (!o) return J({ error: 'missing' }, 404);   // always cut from the in situ original
    return J(await keepCut(env, key, await o.arrayBuffer(), o.httpMetadata?.contentType || 'image/jpeg'));
  }
  if (path === 'spell' && M === 'POST') {   // read her words first: fix typos, name the garment, its category, colour and shape, and spell out the cut for the drawings
    const text = String((await body()).text || '').trim().slice(0, 400); if (!text) return J({ error: 'text' }, 400);
    if (!env.AI) return J({ spec: text });
    try {
      const r = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', { max_tokens: 260, messages: [
        { role: 'system', content: 'You read one garment description written quickly on a phone (it may have typos, e.g. "brow" means "brown"). Reply with JSON only, no other text: {"fixed": the description with spelling fixed, "type": the garment in 1 to 3 words (e.g. "trousers", "midi skirt", "cardigan"), "category": one of tops, bottoms, outer, dresses, shoes, bags, accessories, "colour": the main colour in 1 to 2 words or "" if none is given, "shape": the silhouette in 1 to 3 words (e.g. "wide leg", "barrel leg", "A-line", "boxy") or "" if none is given, "spec": a precise visual spec of this one garment for an image model, under 60 words: silhouette from top to hem (for trousers rise, thigh, knee, ankle and leg shape; for tops and dresses neckline, sleeves, body, length), fit, fabric, colour, construction details; keep every detail given, never contradict it, no brand names}.' },
        { role: 'user', content: text }] });
      const raw = String((r && (r.response || r.result && r.result.response)) || '');
      let o = {}; try { o = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); } catch (e) {}
      const s1 = v => String(v || '').replace(/[^\w\s\-'&/.]/g, '').trim().slice(0, 60);
      const cat = ['tops', 'bottoms', 'outer', 'dresses', 'shoes', 'bags', 'accessories'].includes(o.category) ? o.category : '';
      const fixed = s1(o.fixed) ? String(o.fixed).trim().slice(0, 400) : text;
      return J({ spec: (fixed + '. ' + String(o.spec || '').trim()).slice(0, 700), fixed, type: s1(o.type), cat, colour: s1(o.colour), shape: s1(o.shape) });
    } catch (e) { return J({ spec: text, detail: String(e.message || e).slice(0, 160) }); }
  }
  if (path === 'refs' && M === 'POST') {    // reference photos from the web (Brave image search; key set as the Cloudflare secret BRAVE_KEY)
    const text = String((await body()).text || '').trim().slice(0, 200); if (!text) return J({ error: 'text' }, 400);
    if (!env.BRAVE_KEY) return J({ error: 'nokey', items: [] });
    const r = await fetch('https://api.search.brave.com/res/v1/images/search?count=12&safesearch=strict&q=' + encodeURIComponent(text), { headers: { accept: 'application/json', 'X-Subscription-Token': env.BRAVE_KEY } });
    if (!r.ok) return J({ error: 'search', detail: String(r.status), items: [] }, 502);
    const d = await r.json();
    return J({ items: (d.results || []).map(x => ({ thumb: x.thumbnail && x.thumbnail.src, src: x.properties && x.properties.url || x.thumbnail && x.thumbnail.src, page: x.url, title: x.title, site: x.source })).filter(x => x.thumb && /^https:/.test(x.src || '')).slice(0, 9) });
  }
  if (path === 'describe' && M === 'POST') {  // words → a sketch, wireframe or render of that one garment → checked → a cut-out PNG
    if (!(await spend(genv, env, 'draw'))) return J({ error: 'limit', detail: 'today’s limit is reached; it resets at midnight' }, 429);
    const b = await body(), style = STYLES[b.style] ? b.style : 'sketch';
    const g = { type: clip(b.type, 40), colour: clip(b.colour, 30), shape: clip(b.shape, 40), cat: clip(b.cat, 20), spec: String(b.spec || b.text || '').trim().slice(0, 700) };
    if (!g.spec && !g.type) return J({ error: 'text' }, 400);
    if (!env.AI) return J({ error: 'ai', detail: 'the AI binding is missing' }, 503);
    const st = dstyleOf(b.dstyle || (await prefs(env)).dstyle), check = b.check == null ? st.check : !!b.check;
    let jpg = null, mime = 'image/jpeg', tries = 0, checked = null, last = '';
    while (tries < 1) {   // lighter (12/21, Ariana): one drawing per tap, checked once, never redrawn
      tries++;
      const tpl = await template(env, g, style);
      if (tpl) {   // a shape with a drawn template (barrel): picture-to-picture from that outline, so the shape holds
        try { const o = await env.AI.run('@cf/runwayml/stable-diffusion-v1-5-img2img', { prompt: shortP(style, g, st), negative_prompt: 'person, model, body, mannequin, hanger, two garments, top, shirt, text, logo, background scene, shadow', image: [...new Uint8Array(tpl)], strength: style === 'render' ? 0.62 : 0.72, num_steps: 20, guidance: 7.5 });
          jpg = await new Response(o).arrayBuffer(); mime = 'image/png'; }
        catch (e) { last = String(e.message || e).slice(0, 200); jpg = null; }
      }
      if (!jpg || !tpl) {
        let out; try { out = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt: STYLES[style](g, st), steps: 8 }); }
        catch (e) { last = String(e.message || e).slice(0, 200); continue; }
        if (!out || !out.image) { last = 'no image came back'; continue; }
        // decode natively (a data: URL) rather than byte by byte, to stay inside the Worker's CPU time
        jpg = await (await fetch('data:image/jpeg;base64,' + out.image)).arrayBuffer(); mime = 'image/jpeg';
      }
      if (!check) break;
      checked = await looksRight(env, jpg, g);
      if (checked !== false) break;   // true, or null when the checker couldn't answer
    }
    if (!jpg && /4006|daily free allocation|neurons/i.test(last)) return J({ error: 'quota', reset: Math.ceil((Date.now() + 1) / 864e5) * 864e5 }, 429);   // Workers AI's free daily allowance is used up; it comes back at 00:00 UTC
    if (!jpg) return J({ error: 'ai', detail: last || 'no image came back' }, 502);
    try { return J({ ...(await keepCut(env, 'p/g' + rid(8), jpg, mime)), tries, checked }); }
    catch (e) { return J({ error: 'store', detail: String(e.message || e).slice(0, 200) }, 500); }
  }
  if (path === 'prefs' && M === 'POST') {
    const b = await body(), cur = await prefs(env), t = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : null;
    const next = { morning: t(b.morning) || cur.morning, morningOn: b.morningOn == null ? cur.morningOn : !!b.morningOn, wishAt: b.wishAt === 'now' ? 'now' : t(b.wishAt) || cur.wishAt, feed: b.feed == null ? cur.feed : !!b.feed, wx: t(b.wx) || cur.wx, wxOn: b.wxOn == null ? cur.wxOn : !!b.wxOn, dstyle: b.dstyle ? dstyleOf(b.dstyle) : dstyleOf(cur.dstyle) };
    await kvSet(env, 'prefs', JSON.stringify(next)); return J({ prefs: next });
  }
  if (path === 'push/key') return J({ key: (await vapid(env)).pub });
  if (path === 'push/sub' && M === 'POST') {
    const b = await body(), s = b.sub; if (!s || !/^https:\/\//.test(s.endpoint || '') || !s.keys) return J({ error: 'sub' }, 400);
    await DB.prepare('INSERT INTO subs (endpoint,sub,created) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET sub=excluded.sub').bind(s.endpoint, JSON.stringify(s), Date.now()).run();
    return J({ ok: true });
  }
  if (path === 'wx/test' && M === 'POST') return J(await wxBrief(env, true));
  if (path === 'push/test' && M === 'POST' && request.ctx && (await request.clone().json().catch(() => ({}))).delay) {   // 12/23: sent 15 s later so the app can be closed first (iOS may not show it while the app is open)
    const total = (await DB.prepare('SELECT COUNT(*) AS n FROM subs').first()).n;
    request.ctx.waitUntil(new Promise(r => setTimeout(r, 15000)).then(() => pushAll(env, { title: 'advl closet', body: 'Test from settings. If you can read this, reminders work.', url: '/closet/' })));
    return J({ queued: true, total });
  }
  if (path === 'push/test' && M === 'POST') return J(await pushAll(env, { title: 'advl closet', body: 'Reminders are on. Each morning you\u2019ll get a check-in here.', url: '/closet/' }, true));
  return J({ error: 'not found' }, 404);
}

/* ---------- wishlist: read a shop page's name, picture and price ---------- */
/* listing titles carry the shop's own words ("Maison Margiela - MM318 L2 | Gentle Monster US Official Site"): keep the piece's name, and make a
   shop name out of what was dropped or the site's own name, never a bare web address (Ariana 12/20) */
const SHOPWORDS = /\b(official|online|store|shop|site|website|boutique)\b/i;
const squash = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function shopName(s) { return String(s || '').replace(/\b(us|usa|uk|eu|ca|au)\b/gi, ' ').replace(/\b(official|online|store|shop|site|website|boutique)\b/gi, ' ').replace(/\s+/g, ' ').trim(); }
function hostShop(host) { const h = String(host || '').replace(/^(www|shop|store|us|en)\./, '').split('.')[0]; return h ? h[0].toUpperCase() + h.slice(1) : ''; }
function cleanListing(title, site, host) {
  let name = String(title || '').replace(/\{\{[^}]*\}\}|\[\[[^\]]*\]\]/g, ' ').replace(/\s+/g, ' ').trim(), shop = String(site || '').replace(/\{\{[^}]*\}\}/g, ' ').trim();   // pages sometimes leave template text in, like {{Country}}
  const looksHost = x => /^[\w-]+(\.[\w-]+)+$/.test(x);
  const parts = name.split(/\s+[|–—｜∣│¦]\s+|\s+-\s+(?=[^-]*$)|\s+I\s+(?=[\w-]+(\.[\w-]+)+$)/).filter(Boolean).filter(x => !/^\.[\w-]+$/.test(x));   // some shops use other bar characters, or a capital I, before the site name
  if (parts.length > 1) {
    const h = squash(host).replace(/^www/, ''), hl = squash(hostShop(host)), keep = [], drop = [];
    parts.forEach((p, i) => { const q = squash(shopName(p)); (i > 0 && (SHOPWORDS.test(p) || (q && (h.includes(q) || q.includes(squash(shopName(shop)) || '\u0000') || (hl.length > 2 && q.startsWith(hl)))))) ? drop.push(p) : keep.push(p); });
    if (keep.length && drop.length) { name = keep.join(' - '); if (!shop || looksHost(shop) || SHOPWORDS.test(shop)) shop = shopName(drop[0]); }
  }
  name = name.replace(/^(buy|shop)\s+/i, '').replace(/\s+(online|for (women|men))$/i, '').trim();
  if (!shop || looksHost(shop)) shop = hostShop(host); else shop = shopName(shop) || hostShop(host);
  return { name: name.slice(0, 140), shop };
}

async function readLink(raw) {
  let u; try { u = new URL(String(raw || '')); } catch (e) { return { error: 'url' }; }
  if (u.protocol !== 'https:') return { error: 'url' };
  try {
    const r = await fetch(u.toString(), { headers: { 'user-agent': UA, accept: 'text/html,image/*' }, redirect: 'follow', cf: { cacheTtl: 0 } });
    if (/^image\//.test(r.headers.get('content-type') || '')) return { title: '', price: '', image: u.toString(), site: '', url: '' };   // the picture's own address
    if (!r.ok) return { error: 'blocked', status: r.status, site: u.hostname };
    const html = (await r.text()).slice(0, 600000);
    const meta = k => { const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*>`, 'i'), t = re.exec(html); if (!t) return ''; const c = /content=["']([^"']*)["']/i.exec(t[0]); return c ? c[1] : ''; };
    const dec = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    let title = meta('og:title') || meta('twitter:title') || ((/<title[^>]*>([^<]*)/i.exec(html) || [])[1] || '');
    let price = meta('product:price:amount') || meta('og:price:amount') || meta('price');
    const cur = meta('product:price:currency') || meta('og:price:currency') || meta('priceCurrency');
    if (!price) { const ld = /"price"\s*:\s*"?([\d.,]+)"?/.exec(html); if (ld) price = ld[1]; }
    let image = meta('og:image') || meta('twitter:image') || ((/"image"\s*:\s*\[?\s*"(https:[^"]+)"/.exec(html) || [])[1] || '');
    if (image) try { image = new URL(dec(image), u).toString(); } catch (e) { image = ''; }
    const c = cleanListing(dec(title), dec(meta('og:site_name')), u.hostname), site = c.shop;
    return { title: c.name, price: price ? ((cur === 'USD' || !cur ? '$' : cur + ' ') + price.replace(/\.00$/, '')) : '', image: /^https:/.test(image) ? image : '', site, url: u.toString() };
  } catch (e) { return { error: 'fetch', site: u.hostname }; }
}

async function cutTo(env, pid, url, keep) {
  const id = pid || 'r' + rid(8); let src;   // no id: a web reference picked in describe it
  try { src = new URL(String(url || '')); } catch (e) { return { error: 'url' }; }
  if (src.protocol !== 'https:' || !/^[\w-]+$/.test(id)) return { error: 'url' };
  const r = await fetch(src.toString(), { headers: { 'user-agent': UA, accept: 'image/*' } });
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !/^image\//.test(type)) return { error: 'image' };
  const buf = await r.arrayBuffer(); if (buf.byteLength > 15e6) return { error: 'big' };
  if (pid) await env.DB.prepare('UPDATE pieces SET src=COALESCE(src, ?) WHERE id=?').bind(src.toString(), id).run();   // remember where the picture first came from
  if (pid && !(await env.PHOTOS.head('s/' + id))) await env.PHOTOS.put('s/' + id, buf, { httpMetadata: { contentType: type } });   // the shop's own picture, never overwritten (12/23, Ariana)
  if (pid) await snap(env, id, 'before shop picture');
  await env.PHOTOS.put('o/' + id, buf, { httpMetadata: { contentType: type } });                         // and keep it as it was
  if (keep) { await env.PHOTOS.put('p/' + id, buf, { httpMetadata: { contentType: type } }); return { key: 'p/' + id, cut: false }; }
  return await keepCut(env, 'p/' + id, buf, type);
}

/* ---------- Share from Safari (12/20, Ariana): the Shortcut reads the product page she is looking at (so shops that block the app still work)
   and opens /closet/#share=…; the signed-in app posts it here. A link already in the closet gets its price and stock updated (and alerts, as
   the hourly check would); a new one becomes a wishlist piece with its picture cut out. ---------- */
const CAT_WORDS = [['bottoms', /\b(jeans?|pants?|trousers?|skirts?|shorts|leggings|denim)\b/i], ['dresses', /\b(dress|gown|jumpsuit|romper)\b/i], ['outer', /\b(coat|jacket|blazer|parka|trench|puffer|vest|gilet)\b/i],
  ['shoes', /\b(shoes?|boots?|sneakers?|heels?|loafers?|sandals?|flats|mules?|trainers?)\b/i], ['bags', /\b(bag|tote|clutch|purse|backpack|pouch)\b/i],
  ['accessories', /\b(glasses|sunglasses|eyewear|hat|cap|visor|beanie|scarf|belt|necklace|earrings?|ring|bracelet|watch|gloves?|socks)\b/i], ['tops', /\b(top|tee|t-shirt|shirt|blouse|tank|sweater|cardigan|knit|hoodie|sweatshirt|polo|cami)\b/i]];
const catOf = s => (CAT_WORDS.find(([, re]) => re.test(s)) || ['tops'])[0];
async function share(env, b) {   // the shop's picture is kept as the in situ photo (o/) and a background-only cut-out becomes the piece's photo (Ariana 12/21)
  let u; try { u = new URL(String(b.url || '')); } catch (e) { return { error: 'url' }; }
  if (u.protocol !== 'https:') return { error: 'url' };
  const base = u.origin + u.pathname.replace(/\/$/, ''), DB = env.DB;
  const up = x => String(x || '').replace(/^http:\/\//i, 'https://').replace(/^\/\//, 'https://');   // many shops (Shopify) list their og:image as http://
  b.image = up(b.image); if (Array.isArray(b.images)) b.images = b.images.map(up);
  const images = (Array.isArray(b.images) ? b.images : []).map(String).filter(x => /^https:\/\//.test(x) && x.length < 1500).slice(0, 12);
  const c = cleanListing(String(b.title || '').slice(0, 300), String(b.shop || '').slice(0, 80), u.hostname);
  const avail = /outofstock|soldout|discontinued/i.test(b.avail || '') ? 'out' : /instock|limitedavailability|preorder|backorder/i.test(b.avail || '') ? 'in' : null;
  const x = { price: num(b.price), was: num(b.was), cur: /^[A-Z]{3}$/.test(b.cur || '') ? b.cur : 'USD', stock: avail, size_stock: null };
  const key = x => { try { const v = new URL(x); return v.origin + v.pathname.replace(/\/$/, ''); } catch (e) { return ''; } };   // D1 refuses long LIKE patterns: match in code
  let p = (await DB.prepare("SELECT * FROM pieces WHERE url IS NOT NULL AND url != '' ORDER BY created DESC").all()).results.find(r => r.url === u.toString() || key(r.url) === base) || null;
  if (p && !p.photo && /^https:/.test(b.image || '')) {   // a piece with no picture yet: try again, else remember the listing's
    const pic = b.noCut ? null : await cutTo(env, p.id, b.image, false).catch(() => null);
    if (pic && pic.key && !pic.error) await DB.prepare('UPDATE pieces SET photo=? WHERE id=?').bind(pic.key, p.id).run(); else await DB.prepare('UPDATE pieces SET src=? WHERE id=?').bind(b.image, p.id).run();
  }
  if (p) { const w = x.price != null || x.stock ? await checkOne(env, p, true, x).catch(e => ({ err: String(e.message || e) })) : null; return { id: p.id, name: p.name, isNew: false, price: x.price, watch: w, images }; }
  const id = rid(9), name = c.name || 'Untitled piece', sec = b.sec === 'closet' ? 'closet' : 'wish';
  await DB.prepare('INSERT INTO pieces (id,name,cat,sec,kind,shop,price,url,created) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(id, name, catOf(name + ' ' + (b.kind || '')), sec, 'sell', c.shop || null, x.price != null ? money(x.price, x.cur) : null, u.toString(), Date.now()).run();
  let pic = null;
  if (/^https:/.test(b.image || '') && !b.noCut) { pic = await cutTo(env, id, b.image, false).catch(() => null); if (pic && pic.key && !pic.error) await DB.prepare('UPDATE pieces SET photo=? WHERE id=?').bind(pic.key, id).run();
    else await DB.prepare('UPDATE pieces SET src=? WHERE id=?').bind(b.image, id).run(); }   // the shop wouldn't hand the picture to the server: the app shows it from the listing
  p = await DB.prepare('SELECT * FROM pieces WHERE id=?').bind(id).first();
  if (sec === 'wish' && (x.price != null || x.stock)) await checkOne(env, p, false, x).catch(() => {});
  return { id, name, isNew: true, price: x.price, images, cut: pic ? pic.cut : null, picErr: !b.image ? 'none' : pic && pic.key && !pic.error ? null : (pic && pic.error) || 'fetch' };
}
/* once: tidy the names and shops of pieces added before the clean-up */
async function tidyOnce(env) {
  if (await kvGet(env, 'tidy3')) return; await kvSet(env, 'tidy3', '1');
  const rows = (await env.DB.prepare("SELECT id,name,shop,url FROM pieces WHERE url IS NOT NULL AND url != ''").all()).results;
  for (const r of rows) { let h = ''; try { h = new URL(r.url).hostname; } catch (e) {}
    const c = cleanListing(r.name, r.shop, h); if (c.name !== r.name || c.shop !== r.shop) await env.DB.prepare('UPDATE pieces SET name=?,shop=? WHERE id=?').bind(c.name, c.shop || null, r.id).run(); }
}

/* ---------- cut-outs: background removal with the Images binding; if it isn't available, the phone cuts away the plain background itself ---------- */
/* keep the picture a piece has now before it is replaced: h/<id>/<ts>, listed in pics, the last 10 kept */
async function snap(env, id, what) {
  try {
    const cur = await env.PHOTOS.get('p/' + id); if (!cur) return;
    const ts = Date.now(); await env.PHOTOS.put('h/' + id + '/' + ts, await cur.arrayBuffer(), { httpMetadata: cur.httpMetadata });
    await env.DB.prepare('INSERT OR REPLACE INTO pics (id, ts, what) VALUES (?,?,?)').bind(id, ts, String(what || 'edit').slice(0, 40)).run();
    const old = (await env.DB.prepare('SELECT ts FROM pics WHERE id=? ORDER BY ts DESC LIMIT 50 OFFSET 10').bind(id).all()).results;
    for (const r of old) { await env.PHOTOS.delete('h/' + id + '/' + r.ts); await env.DB.prepare('DELETE FROM pics WHERE id=? AND ts=?').bind(id, r.ts).run(); }
  } catch (e) {}
}
async function keepCut(env, key, buf, type) {
  if (/^p\/[\w-]+$/.test(key)) await snap(env, key.slice(2), 'before cut-out');
  const ok = 'o/' + key.slice(2); if (!(await env.PHOTOS.head(ok))) await env.PHOTOS.put(ok, buf, { httpMetadata: { contentType: type } });   // the original stays, for "original picture"

  if (env.IMAGES) {
    try {
      const res = (await env.IMAGES.input(new Blob([buf]).stream()).transform({ segment: 'foreground', width: 1400, height: 1400, fit: 'scale-down' }).output({ format: 'image/png' })).response();
      if (res.ok) { const png = await res.arrayBuffer(); await env.PHOTOS.put(key, png, { httpMetadata: { contentType: 'image/png' } }); return { key, cut: true }; }
    } catch (e) {}
  }
  await env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type } });
  return { key, cut: false };
}
/* the three picture styles for "describe it". Flux takes no "don't draw" list (naming a hanger draws one), so every prompt says only what to draw:
   one garment, her colour and shape first, on plain white so the background comes away cleanly. Her presets (settings ⋯ › describe it) shape all three. */
const clip = (v, n) => String(v || '').replace(/[^\w\s\-'&/.#]/g, '').trim().slice(0, n);
const DSTYLE = { view: 'front', shown: 'flat', lines: 'fine', wire: '#E62CC0', light: 'studio', check: true };
const WIRES = { '#E62CC0': 'glowing magenta', '#CFF002': 'glowing chartreuse yellow-green', '#5F7300': 'olive green', '#262D14': 'dark ink' };
function dstyleOf(o) { o = o || {}; return {
  view: ['front', 'back', 'flat lay'].includes(o.view) ? o.view : DSTYLE.view, shown: ['flat', 'form'].includes(o.shown) ? o.shown : DSTYLE.shown,
  lines: ['fine', 'bold', 'shaded'].includes(o.lines) ? o.lines : DSTYLE.lines, wire: WIRES[o.wire] ? o.wire : DSTYLE.wire,
  light: ['studio', 'daylight'].includes(o.light) ? o.light : DSTYLE.light, check: o.check == null ? DSTYLE.check : !!o.check }; }
const PAIR = /\b(trousers|pants|jeans|shorts|leggings|chinos|slacks|shoes|boots|loafers|sneakers|heels|sandals|flats|mules|clogs|trainers|socks|gloves|earrings|sunglasses|glasses)$/i;
const SHADES = { black: 'soft black (#1E1E1C)', white: 'warm white (#FBF8F1)', cream: 'cream (#EADFC8)', brown: 'dark chocolate brown (#6B4A33)', camel: 'camel tan (#B98A5A)', olive: 'deep olive green (#5F7300)', navy: 'dark navy blue (#27314F)', grey: 'mid grey (#8A8D8F)', 'denim blue': 'faded denim blue (#5B7FA8)', red: 'deep brick red (#A3262A)', pink: 'soft pink (#E7A3B8)', magenta: 'magenta (#B8128F)' };
const shade = c => SHADES[String(c || '').toLowerCase()] || c;
/* the image model doesn't know most silhouette names, so each shape chip is described, not just named (12/21) */
const SHAPEW = { 'barrel leg': 'barrel leg: legs fuller through the thigh and knee, easing in to a narrower cropped ankle, legs close together',
  'wide leg': 'wide straight legs, wide from hip to hem', 'straight leg': 'straight legs, the same width from thigh to hem', tapered: 'legs that narrow gradually from the thigh to a slim ankle',
  flared: 'fitted through the thigh and knee, flaring out wide from the knee to the hem', skinny: 'tight legs that follow the body to the ankle',
  'a-line skirt': 'A-line skirt, fitted at the waist and widening evenly to the hem', 'pencil skirt': 'narrow straight pencil skirt to the knee', 'slip skirt': 'bias-cut slip skirt that falls straight and fluid', 'pleated skirt': 'skirt with even knife pleats all around',
  fitted: 'fitted close to the body', relaxed: 'relaxed, easy fit', boxy: 'boxy, square and straight with dropped shoulders', cropped: 'cropped short above the waist', oversized: 'oversized, long and roomy',
  tailored: 'tailored, structured shoulders and a defined waist', longline: 'long line, below the knee', wrap: 'wrap front with a tie at the waist',
  slip: 'slip dress, thin straps and a fluid bias cut', 'a-line': 'A-line, fitted at the top and widening to the hem', bodycon: 'close-fitting, following the body', shift: 'straight shift, falling straight from the shoulders', maxi: 'long to the ankle' };
const shapeW = v => SHAPEW[String(v || '').toLowerCase()] || v;
const garment = g => { const t = g.type || 'garment', pair = PAIR.test(t), head = [g.colour && shade(g.colour), t].filter(Boolean).join(' ');
  return `${pair ? 'one pair of' : 'one single'} ${head}${g.shape ? `, ${shapeW(g.shape)}` : ''}${g.spec ? ` (${g.spec})` : ''}${g.colour ? `, the ${t} ${pair ? 'are' : 'is'} ${shade(g.colour)}` : ''}`; };
const VIEW = { front: 'seen straight from the front', back: 'seen straight from the back', 'flat lay': 'laid out flat, seen from directly above' };
const SHOWN = st => st.shown === 'form' ? 'displayed on a plain white dress form' : 'floating on its own, isolated product cut-out';
const ALONE = ', centred with the whole garment in frame, the only object in the picture, on a plain pure white background';
const STYLES = {
  sketch: (g, st) => `technical fashion flat sketch of ${garment(g)}, ${VIEW[st.view]}, ${st.lines === 'bold' ? 'bold confident black ink outlines' : st.lines === 'shaded' ? 'fine black ink outlines with soft grey pencil shading' : 'clean fine black ink line drawing with fine detail lines, white fill'}, ${SHOWN(st)}${ALONE}`,
  wireframe: (g, st) => `3D wireframe mesh of ${garment(g)}, ${VIEW[st.view]}, thin ${WIRES[st.wire]} (${st.wire}) polygon lines and a quad grid following the garment's form, see-through surfaces, technical CAD wireframe render, ${SHOWN(st)}${ALONE}`,
  render: (g, st) => `photorealistic studio product photo of ${garment(g)}, ${VIEW[st.view]}, true colour and fabric texture, ${st.light === 'daylight' ? 'warm soft daylight' : 'soft even studio light'}, ${st.shown === 'form' ? 'displayed on a plain white dress form' : 'floating as a hollow 3D garment shape, e-commerce cut-out style'}${ALONE}`
};
/* Stable Diffusion reads only ~75 words, so the template drawings get a short prompt: style first, then colour and garment */
const shortP = (style, g, st) => { const t = `${g.colour ? shade(g.colour) + ' ' : ''}barrel leg ${g.type || 'trousers'}`;
  return style === 'sketch' ? `technical fashion flat sketch, ${st.lines === 'bold' ? 'bold' : 'fine'} black ink lines on white, ${t}, front view, clean line drawing`
    : style === 'wireframe' ? `3D wireframe mesh, thin ${WIRES[st.wire]} polygon lines, quad grid, ${t}, front view, white background, CAD render`
    : `photorealistic product photo, ${t}, ${st.light === 'daylight' ? 'warm daylight' : 'soft studio light'}, fabric texture, front view, plain white background`; };
/* drawn shape templates (public/closet/shape/): barrel trousers, Ariana's outline of 12/21. Line drawing for sketch and wireframe, filled in her colour for the render */
async function template(env, g, style) {
  if (!/barrel/i.test(g.shape || '') || /skirt|dress|top|shirt|coat|jacket/i.test(g.type || '') || !env.ASSETS) return null;
  const c = String(g.colour || '').toLowerCase().replace(/\s+/g, '-');
  const file = style === 'render' ? (SHADES[String(g.colour || '').toLowerCase()] ? `barrel-${c}.png` : 'barrel.png') : 'barrel-line.png';
  try { const r = await env.ASSETS.fetch(new Request('https://advl.studio/closet/shape/' + file)); return r.ok ? await r.arrayBuffer() : null; } catch (e) { return null; }
}
/* check a drawing before showing it: one garment, the right type, the right colour, nothing else in the picture. true / false, or null when the checker can't answer */
async function looksRight(env, jpg, g) {
  try {
    const q = `Look at this picture and answer each question with yes or no, in order, separated by spaces, nothing else. 1. Is there exactly one piece of clothing? 2. Is it ${g.type ? 'a ' + g.type : 'a single garment'}? 3. Is its main colour ${g.colour ? shade(g.colour) : 'any colour'}? 4. Is there a person, a hanger, or a second piece of clothing?${/barrel/i.test(g.shape || '') ? ' 5. Are the legs fuller at the thigh and knee and narrower at the ankle?' : ''}`;
    const r = await env.AI.run('@cf/llava-hf/llava-1.5-7b-hf', { image: [...new Uint8Array(jpg)], prompt: q, max_tokens: 24 });
    const a = String(r && (r.description || r.response) || '').toLowerCase().match(/\b(yes|no)\b/g);
    if (!a || a.length < 4) return null;
    return a[0] === 'yes' && a[1] === 'yes' && (a[2] === 'yes' || !g.colour) && a[3] === 'no' && (a.length < 5 || a[4] === 'yes');
  } catch (e) { return null; }
}

/* ---------- wishlist watching: price, sale, stock in her size, restock, sold out ---------- */
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const num = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(/[^\d.,]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
const AV = a => { a = String(a || '').toLowerCase(); if (!a) return null; return /instock|in_stock|limitedavailability|onlineonly|preorder|presale|backorder/.test(a) ? 'in' : /outofstock|soldout|discontinued|out_of_stock/.test(a) ? 'out' : null; };
const sizeIs = (label, size) => { if (!size) return false; const z = String(size).trim().toLowerCase(); return String(label || '').toLowerCase().split(/\s*[\/|,\-–]\s*|\s+/).some(x => x === z) || String(label || '').trim().toLowerCase() === z; };
async function inspect(raw, size) {
  const u = new URL(raw), out = { price: null, was: null, cur: null, stock: null, size_stock: null };
  // Shopify shops publish each product at <product>.js, which is often left open when the page itself blocks; try it first (12/21, Ariana)
  if (/\/products\/[^/]+/.test(u.pathname)) {
    try {
      const jr = await fetch(u.origin + u.pathname.replace(/\/$/, '').replace(/\.js$/, '') + '.js', { headers: { 'user-agent': UA, accept: 'application/json' } });
      if (jr.ok && /json|javascript/.test(jr.headers.get('content-type') || '')) {
        const j = await jr.json(), vs = j.variants || [];
        if (vs.length || j.price != null) {
          const mine = vs.filter(v => sizeIs(v.title, size) || [v.option1, v.option2, v.option3].some(o => sizeIs(o, size)));
          const pick = mine.find(v => v.available) || mine[0] || vs.find(v => v.available) || vs[0] || {};
          out.price = (pick.price ?? j.price) / 100; const ca = pick.compare_at_price ?? j.compare_at_price; out.was = ca && ca > (pick.price ?? j.price) ? ca / 100 : null;
          out.stock = j.available === false || (vs.length && !vs.some(v => v.available)) ? 'out' : 'in';
          if (mine.length) out.size_stock = mine.some(v => v.available) ? 'in' : 'out';
          return out;
        }
      }
    } catch (e) {}
  }
  let r; try { r = await fetch(u.toString(), { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow' }); } catch (e) { return { ...out, err: 'fetch' }; }
  if (r.status === 404 || r.status === 410) return { ...out, stock: 'gone' };
  if (!r.ok) return { ...out, err: 'blocked ' + r.status };
  const html = (await r.text()).slice(0, 1500000);
  // Shopify shops publish the product with every size at <product>.js
  if (/\/products\//.test(u.pathname) && /shopify/i.test(html)) {
    try {
      const j = await (await fetch(u.origin + u.pathname.replace(/\/$/, '') + '.js', { headers: { 'user-agent': UA, accept: 'application/json' } })).json();
      const vs = j.variants || [], mine = vs.filter(v => sizeIs(v.title, size) || [v.option1, v.option2, v.option3].some(o => sizeIs(o, size)));
      const pick = mine.find(v => v.available) || mine[0] || vs.find(v => v.available) || vs[0] || {};
      out.price = (pick.price ?? j.price) / 100; const ca = pick.compare_at_price ?? j.compare_at_price; out.was = ca && ca > (pick.price ?? j.price) ? ca / 100 : null;
      out.stock = j.available === false || (vs.length && !vs.some(v => v.available)) ? 'out' : 'in';
      if (mine.length) out.size_stock = mine.some(v => v.available) ? 'in' : 'out';
      out.cur = /"currency"\s*:\s*"([A-Z]{3})"/.exec(html)?.[1] || null;
      return out;
    } catch (e) {}
  }
  // everyone else: schema.org product data, then meta tags
  const nodes = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); nodes.push(o); if (o['@graph']) walk(o['@graph']); }; walk(JSON.parse(m[1].trim())); } catch (e) {} }
  const isP = n => [].concat(n['@type'] || []).some(t => /^(Product|ProductGroup)$/i.test(t));
  const prod = nodes.find(isP);
  if (prod) {
    const offs = o => [].concat(o || []).flatMap(x => x && x.offers ? offs(x.offers) : x ? [x] : []);
    const variants = [].concat(prod.hasVariant || []).filter(Boolean);
    const all = variants.length ? variants.flatMap(v => offs(v.offers).map(o => ({ o, label: [v.size, v.name, v.sku, o.name, o.sku].filter(Boolean).join(' / ') }))) : offs(prod.offers).map(o => ({ o, label: [o.size, o.name, o.sku, o.itemOffered && o.itemOffered.size].filter(Boolean).join(' / ') }));
    const mine = all.filter(x => sizeIs(x.label, size) || (x.o.itemOffered && sizeIs(x.o.itemOffered.size, size)));
    const first = (mine.find(x => AV(x.o.availability) === 'in') || mine[0] || all.find(x => AV(x.o.availability) === 'in') || all[0] || {}).o || {};
    out.price = num(first.price ?? first.lowPrice ?? (first.priceSpecification && [].concat(first.priceSpecification)[0].price));
    const list = [].concat(first.priceSpecification || []).find(ps => /ListPrice|StrikethroughPrice|MSRP/i.test(ps.priceType || ''));
    if (list && num(list.price) > out.price) out.was = num(list.price);
    out.cur = first.priceCurrency || null;
    const avs = all.map(x => AV(x.o.availability)).filter(Boolean);
    out.stock = avs.length ? (avs.includes('in') ? 'in' : 'out') : null;
    const mav = mine.map(x => AV(x.o.availability)).filter(Boolean); if (mav.length) out.size_stock = mav.includes('in') ? 'in' : 'out';
  }
  if (out.price == null) { const t = /<meta[^>]+(?:product:price:amount|og:price:amount)[^>]*>/i.exec(html); if (t) out.price = num((/content=["']([^"']*)/i.exec(t[0]) || [])[1]); out.cur = out.cur || (/<meta[^>]+(?:product:price:currency|og:price:currency)[^>]*content=["']([^"']*)/i.exec(html) || [])[1] || null; }
  if (!out.stock) { const t = /<meta[^>]+(?:product:availability|og:availability)[^>]*content=["']([^"']*)/i.exec(html); if (t) out.stock = AV(t[1].replace(/\s/g, '')) || (/out/i.test(t[1]) ? 'out' : 'in'); }
  if (out.price == null && !out.stock) out.err = 'no data';
  return out;
}
/* prices always show in US dollars; another currency comes second (Ariana 12/21). Rates: units per 1 USD, refreshed twice a day */
let FX = null;
async function fxRates(env) {
  if (FX && Date.now() - FX.at < 12 * 36e5) return FX.r;
  const c = JSON.parse(await kvGet(env, 'fx') || 'null');
  if (c && Date.now() - c.at < 12 * 36e5) { FX = c; return c.r; }
  for (const u of ['https://api.frankfurter.dev/v1/latest?base=USD', 'https://open.er-api.com/v6/latest/USD']) {
    try { const j = await (await fetch(u, { headers: { accept: 'application/json' } })).json(); if (j && j.rates && j.rates.EUR) { FX = { at: Date.now(), r: { ...j.rates, USD: 1 } }; await kvSet(env, 'fx', JSON.stringify(FX)); return FX.r; } } catch (e) {}
  }
  return c ? c.r : null;
}
const SYM = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
const amt = n => Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n));
const money = (n, cur, fx) => {
  if (n == null) return '';
  if (!cur || cur === 'USD') return '$' + amt(n);
  const own = (SYM[cur] || cur + ' ') + amt(n), r = fx && fx[cur];
  return r ? '$' + amt(Math.round(n / r)) + ' · ' + own : own;
};
async function checkOne(env, p, notify, given) {   // given: what the Share Shortcut read on the page
  const DB = env.DB, prev = await DB.prepare('SELECT * FROM watch WHERE id=?').bind(p.id).first();
  const now = Date.now(), x = given || await inspect(p.url, p.size).catch(e => ({ err: 'fetch' }));
  if (x.err && !x.stock) { await DB.prepare('INSERT INTO watch (id,checked,err) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,err=excluded.err').bind(p.id, now, x.err).run(); return { ...(prev || {}), id: p.id, checked: now, err: x.err }; }
  const price = x.price, low = price == null ? prev?.low ?? null : Math.min(price, prev?.low ?? price), high = price == null ? prev?.high ?? null : Math.max(price, prev?.high ?? price);
  const st = x.stock === 'gone' ? 'gone' : (p.size && x.size_stock) || x.stock, pst = prev ? (prev.stock === 'gone' ? 'gone' : (p.size && prev.size_stock) || prev.stock) : null;
  const fx = x.cur && x.cur !== 'USD' ? await fxRates(env).catch(() => null) : null, $ = (n, c) => money(n, c, fx);
  const ev = [];
  if (prev && prev.checked && !prev.err) {
    if (st === 'gone' && pst !== 'gone') ev.push('sold out · the listing is gone');
    else if (st === 'out' && pst === 'in') ev.push(p.size && x.size_stock === 'out' && x.stock === 'in' ? `out of stock in ${p.size}` : 'sold out');
    else if (st === 'in' && (pst === 'out' || pst === 'gone')) ev.push('back in stock' + (p.size && x.size_stock ? ` in ${p.size}` : ''));
    if (price != null && prev.price != null) {
      const onSale = x.was && x.was > price, wasSale = prev.was && prev.was > prev.price;
      if (prev.low != null && price < prev.low - 0.004) ev.push(`lowest price yet: ${$(price, x.cur)}, was ${$(prev.price, x.cur)}`);
      else if (onSale && !wasSale) ev.push(`on sale: ${$(price, x.cur)}, was ${$(x.was, x.cur)} (−${Math.round((1 - price / x.was) * 100)}%)`);
      else if (price < prev.price - 0.004) ev.push(`price drop: ${$(price, x.cur)}, was ${$(prev.price, x.cur)}`);
    }
  }
  const evText = ev.join(' · ') || null;
  await DB.prepare(`INSERT INTO watch (id,price,was,cur,low,high,stock,size_stock,ev,evt,checked,err,good,via) VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,?,?)
    ON CONFLICT(id) DO UPDATE SET price=excluded.price,was=excluded.was,cur=excluded.cur,low=excluded.low,high=excluded.high,stock=excluded.stock,size_stock=excluded.size_stock,
    ev=COALESCE(excluded.ev,watch.ev),evt=COALESCE(excluded.evt,watch.evt),checked=excluded.checked,err=NULL,good=excluded.good,via=excluded.via`)
    .bind(p.id, price, x.was, x.cur, low, high, x.stock, x.size_stock, evText, evText ? now : null, now, now, given ? 'share' : 'check').run();   // good/via: when and how the price was last read (blocked checks keep them)
  if (price != null && (!prev || prev.price !== price)) await DB.prepare('INSERT INTO hist (id,t,price) VALUES (?,?,?)').bind(p.id, now, price).run();
  if (evText && notify) {
    const line = `${p.name}: ${evText}${p.shop ? ' at ' + p.shop : ''}`;
    if ((await prefs(env)).wishAt === 'now') await pushAll(env, { title: 'advl closet · ' + ev[0].split(':')[0], body: line, url: '/closet/#wish' });
    else { const q = JSON.parse(await kvGet(env, 'wish_queue') || '[]'); q.push(line); await kvSet(env, 'wish_queue', JSON.stringify(q.slice(-30))); }
  }
  return await DB.prepare('SELECT * FROM watch WHERE id=?').bind(p.id).first();
}
/* each hour: the wishlist links not checked in the last 6 hours, a few at a time */
async function watchAll(env) {
  await schema(env);
  const rows = (await env.DB.prepare(`SELECT p.* FROM pieces p LEFT JOIN watch w ON w.id=p.id WHERE p.sec='wish' AND p.url IS NOT NULL AND p.url != '' AND (w.checked IS NULL OR w.checked < ?) ORDER BY COALESCE(w.checked,0) LIMIT 8`).bind(Date.now() - 6 * 36e5 + 6e5).all()).results;
  for (const p of rows) await checkOne(env, p, true).catch(() => {});
}

/* ---------- Web Push (VAPID, RFC 8291 aes128gcm), keys made on first use and kept in D1 ---------- */
async function vapid(env) {
  let k = await kvGet(env, 'vapid');
  if (!k) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    k = JSON.stringify({ priv: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)) });
    await kvSet(env, 'vapid', k);
  }
  return JSON.parse(k);
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8));
}
async function sendPush(env, sub, payload) {
  const v = await vapid(env), ep = new URL(sub.endpoint);
  const priv = await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))), claims = b64u(enc.encode(JSON.stringify({ aud: ep.origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://advl.studio' })));
  const jwt = head + '.' + claims + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, enc.encode(head + '.' + claims)));
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(JSON.stringify(payload)), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  const res = await fetch(sub.endpoint, { method: 'POST', body: cat(salt, rs, new Uint8Array([65]), asPub, ct),
    headers: { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '43200', urgency: 'normal', authorization: `vapid t=${jwt}, k=${v.pub}` } });
  if (res.status >= 300) { const t = (await res.text().catch(() => '')).slice(0, 200); sendPush.last = { s: res.status, why: (t.match(/"reason"\s*:\s*"([^"]+)/) || [])[1] || t.replace(/<[^>]+>/g, ' ').trim().slice(0, 80), host: ep.host }; console.log('push failed', res.status, ep.host, t); }
  return res.status;
}
/* ---------- the world's own notifications ---------- */
const worldTable = env => env.DB.prepare('CREATE TABLE IF NOT EXISTS wsubs (endpoint TEXT PRIMARY KEY, sub TEXT, created INTEGER)').run();
const worldDevices = async env => { await worldTable(env); return (await env.DB.prepare('SELECT COUNT(*) AS n FROM wsubs').first()).n; };
const worldNow = async env => (await env.WORLD.get(env.WORLD.idFromName('ariana')).fetch(new Request('https://advl.studio/api/world/ready', { headers: { 'x-world-owner': '1' } }))).json();
async function worldPush(request, env, path) {
  if (path === 'key') return J({ key: (await vapid(env)).pub });
  if (request.method !== 'POST' || request.headers.get('x-world') !== '1') return J({ error: 'none' }, 404);
  await worldTable(env); const b = await request.json().catch(() => ({}));
  if (path === 'sub') {
    const s = b.sub; if (!s || !/^https:\/\//.test(s.endpoint || '') || !s.keys || !s.keys.p256dh || !s.keys.auth) return J({ error: 'bad' }, 400);
    if ((await kvGet(env, 'world_told')) == null || !(await worldDevices(env))) await kvSet(env, 'world_told', String((await worldNow(env)).day || 0));   // only what happens from now on
    await env.DB.prepare('INSERT INTO wsubs (endpoint,sub,created) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET sub=excluded.sub').bind(s.endpoint, JSON.stringify(s), Date.now()).run();
    return J({ ok: true, ...(await pushAll(env, { title: 'The world', body: 'Notifications are on.', url: '/world' }, true, 'wsubs')) });
  }
  if (path === 'off') { await env.DB.prepare('DELETE FROM wsubs WHERE endpoint=?').bind(String(b.endpoint || '')).run(); return J({ ok: true }); }
  return J({ error: 'none' }, 404);
}
async function pushAll(env, payload, report, table = 'subs') {
  const rows = (await env.DB.prepare('SELECT * FROM ' + table).all()).results; let sent = 0; const fails = [];
  for (const r of rows) {
    sendPush.last = null;
    const s = await sendPush(env, JSON.parse(r.sub), payload).catch(e => { sendPush.last = { s: 0, why: String(e && e.message || e).slice(0, 80) }; console.log('push error', e); return 0; });
    if (s === 404 || s === 410) { await env.DB.prepare('DELETE FROM ' + table + ' WHERE endpoint=?').bind(r.endpoint).run(); fails.push({ s, why: 'this device’s sign-up expired' }); }
    else if (s >= 200 && s < 300) sent++;
    else fails.push(sendPush.last || { s });
  }
  return report ? { sent, total: rows.length, fails } : sent;
}
/* each morning (cron in wrangler.jsonc): ask about yesterday's planned outfit, or what she wore if nothing was planned */
/* notification times (settings ⋯): kept in kv 'prefs'; times are HH:MM in Los Angeles, checked every 15 minutes */
const PREFS = { morning: '08:00', morningOn: true, wishAt: 'now', feed: false, dstyle: null, wx: '06:30' };

/* the Home Screen widget's feed (12/20, Ariana): read-only, no sign-in (a widget can't sign in), and only while she has it on in settings.
   It carries today's planned outfit (names, categories, cut-outs), whether she marked it worn, and the wishlist with live prices
   against the usual price (the average of the last 120 days of checks). The one write: wearing today's outfit, yes or no. */
async function feed(request, env, path, M, body) {
  if (!(await prefs(env)).feed) return J({ error: 'off' }, 404);
  await tidyOnce(env).catch(() => {});
  const DB = env.DB, today = day(), p = await DB.prepare('SELECT * FROM plan WHERE day=?').bind(today).first();
  const o = p && p.outfit ? await DB.prepare('SELECT * FROM outfits WHERE id=?').bind(p.outfit).first() : null;
  const ids = o ? JSON.parse(o.pieces || '[]').map(String) : [];
  let m;
  if ((m = /^feed\/img\/([\w-]+)$/.exec(path)) && M === 'GET') {   // only the cut-outs of today's outfit
    if (!ids.includes(m[1])) return J({ error: 'no' }, 404);
    const obj = await env.PHOTOS.get('p/' + m[1]); if (!obj) return J({ error: 'no' }, 404);
    return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'image/png', 'cache-control': 'public, max-age=3600' } });
  }
  if (path === 'feed/wore' && M === 'POST') {
    const b = await body(), how = b.how === 'no' ? 'no' : 'yes';
    if (!o) return J({ error: 'no outfit' }, 404);
    const q = [DB.prepare('UPDATE plan SET worn=? WHERE day=?').bind(how, today)];
    await DB.batch(q); await wore(env, ids.slice(0, 20), today, how === 'yes'); return J({ ok: true, worn: how });
  }
  if (path !== 'feed' || M !== 'GET') return J({ error: 'no' }, 404);
  const pieces = ids.length ? (await DB.prepare(`SELECT id,name,cat,photo FROM pieces WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results : [];
  const [wi, wa, hi] = await DB.batch([DB.prepare(`SELECT id,name,shop,price,url FROM pieces WHERE sec='wish' ORDER BY created DESC LIMIT 40`), DB.prepare('SELECT id,price,cur,stock,ev FROM watch'),
    DB.prepare('SELECT id,price FROM hist WHERE t > ?').bind(Date.now() - 120 * 864e5)]);
  const w = Object.fromEntries(wa.results.map(r => [r.id, r])), avg = {};
  for (const r of hi.results) if (r.price > 0) { const a = avg[r.id] = avg[r.id] || [0, 0]; a[0] += r.price; a[1]++; }
  const wish = wi.results.map(x => {
    const cur = w[x.id] && w[x.id].price > 0 ? w[x.id].price : parseFloat(String(x.price || '').replace(/[^\d.]/g, '')) || null;
    const a = avg[x.id], usual = a && a[1] > 1 ? a[0] / a[1] : null, pct = cur && usual ? Math.round((cur - usual) / usual * 100) : 0;
    return { id: x.id, name: x.name, shop: x.shop || '', price: cur, cur: (w[x.id] && w[x.id].cur) || 'USD', usual: usual && Math.round(usual * 100) / 100, pct, trend: pct <= -3 ? 'dn' : pct >= 3 ? 'up' : 'eq', stock: (w[x.id] && w[x.id].stock) || null, url: /^https:\/\//.test(x.url || '') ? x.url : null };
  }).sort((a, b) => (a.trend === 'eq') - (b.trend === 'eq')).slice(0, 12);
  return J({ day: today, outfit: o ? { name: o.name, worn: p.worn || null, pieces: ids.map(id => pieces.find(x => x.id === id)).filter(Boolean).map(x => ({ name: x.name, cat: x.cat, img: x.photo ? '/api/closet/feed/img/' + x.id : null })) } : null, wish });
}
async function prefs(env) { const base = { ...PREFS, wxOn: !env.UID };   // the morning weather is on for Ariana, off for friends until they turn it on
  try { return { ...base, ...JSON.parse(await kvGet(env, 'prefs') || '{}') }; } catch (e) { return base; } }
const hhmm = () => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const due = (t, now) => /^\d\d:\d\d$/.test(t || '') && mins(now) >= mins(t) && mins(now) < mins(t) + 15;
/* wishlist alerts held for the round-up time go out together, one notification */
async function wishRoundup(env) {
  const q = JSON.parse(await kvGet(env, 'wish_queue') || '[]'); if (!q.length) return;
  await kvSet(env, 'wish_queue', '[]');
  const body = q.length === 1 ? q[0] : q.slice(0, 4).join('\n') + (q.length > 4 ? `\n+ ${q.length - 4} more` : '');
  await pushAll(env, { title: 'advl closet · wishlist', body, url: '/closet/#wish' });
}
/* the morning weather (12/22, Ariana: every morning at 6:30, now and later temperatures, wind chill, rain or not, suggested layers).
   Same spot as the plan's feels-like (Hyde & Post, San Francisco), from Open-Meteo. Wording is ours, for her to replace. */
async function wxBrief(env, report) {
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=37.79&longitude=-122.42&current=temperature_2m,apparent_temperature,wind_speed_10m'
    + '&hourly=temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FLos_Angeles&forecast_days=1';
  const j = await (await fetch(u)).json(), H = j.hourly, c = j.current; if (!H || !c) return report ? { sent: 0, total: 0, fails: [{ s: 0, why: 'no weather from Open-Meteo' }] } : 0;
  const R = n => Math.round(n), hr = i => { const h = +H.time[i].slice(11, 13); return (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'); };
  const day_ = H.time.map((t, i) => i).filter(i => { const h = +H.time[i].slice(11, 13); return h >= 7 && h <= 21; });
  const hi = day_.reduce((a, i) => H.temperature_2m[i] > H.temperature_2m[a] ? i : a, day_[0]);
  const lo = Math.min(...day_.map(i => H.apparent_temperature[i])), top = Math.max(...day_.map(i => H.apparent_temperature[i]));
  const eve = H.time.findIndex(t => t.endsWith('18:00')), wind = Math.max(...day_.map(i => H.wind_speed_10m[i]));
  const rp = Math.max(...day_.map(i => H.precipitation_probability[i] || 0)), r1 = day_.find(i => (H.precipitation_probability[i] || 0) >= 40);
  const rain = rp >= 40 ? `Rain likely${r1 != null ? ' from ' + hr(r1) : ''} (${rp}%).` : rp >= 20 ? `Small chance of rain (${rp}%).` : 'No rain.';
  const L = lo <= 40 ? ['thermal base', 'sweater', 'warm coat'] : lo <= 50 ? ['long sleeve', 'sweater', 'coat'] : lo <= 58 ? ['long sleeve', 'light jacket'] : lo <= 66 ? ['tee', 'light layer'] : ['tee'];
  if (rp >= 50) L.push('rain jacket or umbrella'); else if (rp >= 30) L.push('maybe an umbrella');
  if (wind >= 15) L.push('something windproof');
  const body = `High ${R(H.temperature_2m[hi])}° at ${hr(hi)}${eve >= 0 ? ` · ${R(H.temperature_2m[eve])}° at 6 PM` : ''} · wind up to ${R(wind)} mph, feels as low as ${R(lo)}°. ${rain}\nLayers: ${L.join(', ')}${top - lo >= 12 ? ' (one to take off midday)' : ''}.`;
  return pushAll(env, { title: `${R(c.temperature_2m)}° now · feels like ${R(c.apparent_temperature)}°`, body, url: '/closet/#plan' }, report);
}
async function morning(env) {
  await schema(env);
  const y = day(Date.now(), -1), p = await env.DB.prepare('SELECT * FROM plan WHERE day=?').bind(y).first();
  if (p && p.worn) return;
  let body = 'What did you wear yesterday? Tap to add it to the wash list.';
  if (p && p.outfit) { const o = await env.DB.prepare('SELECT name FROM outfits WHERE id=?').bind(p.outfit).first(); if (o) body = `Did you wear \u201c${o.name}\u201d yesterday?`; }
  await pushAll(env, { title: 'advl closet', body, url: '/closet/#wash' });
}
