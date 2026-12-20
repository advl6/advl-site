// advl.studio: serves public/ as static assets. Two things run through here first:
// 1. /img/og/card.jpg returns one of the three business-card fronts at random, so a shared link shows a different card (Ariana, 11/15).
// 2. /api/closet/* is advl closet, Ariana's private closet app (live 12/20): her pieces in D1 (binding DB), photos in R2 (binding PHOTOS),
//    her own sign-in (a passphrase, set once with a one-time setup code), and the morning "did you wear it?" push (cron, Web Push).
// Everything else goes straight to the files.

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
    if (url.pathname.startsWith('/api/closet/')) {
      try { return await closet(request, env, url); }
      catch (e) { return J({ error: 'server', detail: String(e && e.message || e) }, 500); }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(morning(env)); }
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

let ready = null;
function schema(env) {
  return ready = ready || env.DB.batch([
    `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`,
    `CREATE TABLE IF NOT EXISTS pieces (id TEXT PRIMARY KEY, name TEXT, cat TEXT, sec TEXT, kind TEXT, note TEXT, color TEXT, photo TEXT, shop TEXT, price TEXT, url TEXT, size TEXT, created INTEGER)`,
    `CREATE TABLE IF NOT EXISTS wash (id TEXT PRIMARY KEY, since TEXT)`,
    `CREATE TABLE IF NOT EXISTS outfits (id TEXT PRIMARY KEY, name TEXT, pieces TEXT, created INTEGER)`,
    `CREATE TABLE IF NOT EXISTS plan (day TEXT PRIMARY KEY, outfit TEXT, worn TEXT)`,
    `CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, sub TEXT, created INTEGER)`
  ].map(q => env.DB.prepare(q))).catch(e => { ready = null; throw e; });
}
const kvGet = async (env, k) => (await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(k).first())?.v ?? null;
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v).run();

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
async function session(env) {
  const exp = Date.now() + 400 * 864e5, body = exp + '.' + rid(9) + '.' + (await kvGet(env, 'pass_ver') || '1');
  return `cs=${body}.${await hmac(env, body)}; Path=/; Max-Age=${400 * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
async function signedIn(request, env) {
  const m = /(?:^|;\s*)cs=([^;]+)/.exec(request.headers.get('cookie') || ''); if (!m) return false;
  const p = m[1].split('.'); if (p.length !== 4) return false;
  const body = p.slice(0, 3).join('.');
  if (+p[0] < Date.now() || p[2] !== (await kvGet(env, 'pass_ver') || '1')) return false;
  return (await hmac(env, body)) === p[3];
}
async function throttle(env) {
  const f = JSON.parse(await kvGet(env, 'fails') || '{"n":0,"t":0}');
  if (f.n >= 5 && Date.now() - f.t < 15 * 60e3) return f;
  return null;
}
async function failed(env) {
  const f = JSON.parse(await kvGet(env, 'fails') || '{"n":0,"t":0}');
  await kvSet(env, 'fails', JSON.stringify({ n: Date.now() - f.t > 15 * 60e3 ? 1 : f.n + 1, t: Date.now() }));
}

/* ---------- the API ---------- */
async function closet(request, env, url) {
  await schema(env);
  const path = url.pathname.slice('/api/closet/'.length), M = request.method;
  const body = async () => { try { return await request.json(); } catch (e) { return {}; } };
  if (M !== 'GET' && request.headers.get('x-closet') !== '1') return J({ error: 'header' }, 400);  // blocks cross-site form posts

  if (path === 'me') return J({ setup: !!(await kvGet(env, 'pass_hash')), in: await signedIn(request, env) });
  if (path === 'setup' && M === 'POST') {
    if (await kvGet(env, 'pass_hash')) return J({ error: 'done' }, 409);
    if (await throttle(env)) return J({ error: 'wait' }, 429);
    const b = await body();
    if ((await sha256(String(b.code || '').trim().toLowerCase())) !== SETUP_HASH) { await failed(env); return J({ error: 'code' }, 403); }
    if (String(b.pass || '').length < 10) return J({ error: 'short' }, 400);
    const salt = rid(16); await kvSet(env, 'pass_salt', salt); await kvSet(env, 'pass_hash', await hashPass(b.pass, salt)); await kvSet(env, 'pass_ver', '1');
    return J({ ok: true }, 200, { 'set-cookie': await session(env) });
  }
  if (path === 'login' && M === 'POST') {
    const w = await throttle(env); if (w) return J({ error: 'wait', until: w.t + 15 * 60e3 }, 429);
    const b = await body(), salt = await kvGet(env, 'pass_salt');
    if (!salt || (await hashPass(String(b.pass || ''), salt)) !== await kvGet(env, 'pass_hash')) { await failed(env); return J({ error: 'pass' }, 403); }
    await kvSet(env, 'fails', '{"n":0,"t":0}');
    return J({ ok: true }, 200, { 'set-cookie': await session(env) });
  }
  if (path === 'logout' && M === 'POST') return J({ ok: true }, 200, { 'set-cookie': 'cs=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });

  if (!(await signedIn(request, env))) return J({ error: 'signin' }, 401);
  const DB = env.DB;

  if (path === 'all') {
    const [p, w, o, pl, s] = await DB.batch([
      DB.prepare('SELECT * FROM pieces ORDER BY created DESC'), DB.prepare('SELECT * FROM wash'), DB.prepare('SELECT * FROM outfits ORDER BY created DESC'),
      DB.prepare('SELECT * FROM plan WHERE day >= ? AND day <= ?').bind(day(Date.now(), -14), day(Date.now(), 21)), DB.prepare('SELECT COUNT(*) AS n FROM subs')]);
    return J({ pieces: p.results, wash: w.results, outfits: o.results.map(x => ({ ...x, pieces: JSON.parse(x.pieces || '[]') })), plan: pl.results, subs: s.results[0].n, today: day(), me: await kvGet(env, 'me_photo') });
  }
  if (path === 'piece' && M === 'POST') {
    const b = await body(), id = b.id || rid(9), f = ['name', 'cat', 'sec', 'kind', 'note', 'color', 'photo', 'shop', 'price', 'url', 'size'].map(k => b[k] == null ? null : String(b[k]).slice(0, k === 'note' ? 2000 : 600));
    await DB.prepare(`INSERT INTO pieces (id,name,cat,sec,kind,note,color,photo,shop,price,url,size,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,cat=excluded.cat,sec=excluded.sec,kind=excluded.kind,note=excluded.note,color=excluded.color,photo=excluded.photo,shop=excluded.shop,price=excluded.price,url=excluded.url,size=excluded.size`)
      .bind(id, ...f, Date.now()).run();
    return J({ id });
  }
  let m;
  if ((m = /^piece\/([\w-]+)$/.exec(path)) && M === 'DELETE') {
    const p = await DB.prepare('SELECT photo FROM pieces WHERE id=?').bind(m[1]).first();
    if (p && p.photo) await env.PHOTOS.delete(p.photo);
    await DB.batch([DB.prepare('DELETE FROM pieces WHERE id=?').bind(m[1]), DB.prepare('DELETE FROM wash WHERE id=?').bind(m[1])]);
    return J({ ok: true });
  }
  if ((m = /^photo\/([\w-]+)$/.exec(path))) {
    const key = 'p/' + m[1];
    if (M === 'PUT') {
      const type = request.headers.get('content-type') || '';
      if (!/^image\/(png|jpeg|webp|heic)$/.test(type)) return J({ error: 'type' }, 415);
      const buf = await request.arrayBuffer(); if (buf.byteLength > 12e6) return J({ error: 'big' }, 413);
      await env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type } });
      return J({ key });
    }
    if (M === 'GET') {
      const o = await env.PHOTOS.get(key); if (!o) return new Response('not found', { status: 404 });
      return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType || 'image/png', 'cache-control': 'private, max-age=31536000, immutable', etag: o.httpEtag } });
    }
    if (M === 'DELETE') { await env.PHOTOS.delete(key); return J({ ok: true }); }
  }
  if (path === 'me' + '-photo' && M === 'POST') { const b = await body(); await kvSet(env, 'me_photo', b.key || ''); return J({ ok: true }); }
  if (path === 'wash' && M === 'POST') {
    const b = await body(), ids = (b.ids || []).map(String).slice(0, 60), t = day();
    await DB.batch(b.all ? [DB.prepare('DELETE FROM wash')] : ids.map(id => b.on ? DB.prepare('INSERT OR IGNORE INTO wash (id,since) VALUES (?,?)').bind(id, t) : DB.prepare('DELETE FROM wash WHERE id=?').bind(id)));
    return J({ ok: true });
  }
  if (path === 'outfit' && M === 'POST') {
    const b = await body(), id = b.id || rid(9);
    await DB.prepare('INSERT INTO outfits (id,name,pieces,created) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,pieces=excluded.pieces')
      .bind(id, String(b.name || 'Outfit').slice(0, 80), JSON.stringify((b.pieces || []).map(String).slice(0, 12)), Date.now()).run();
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
    for (const id of ids) q.push(DB.prepare('INSERT OR IGNORE INTO wash (id,since) VALUES (?,?)').bind(id, b.day));
    await DB.batch(q); return J({ ok: true });
  }
  if (path === 'link' && M === 'POST') return J(await readLink((await body()).url));
  if (path === 'push/key') return J({ key: (await vapid(env)).pub });
  if (path === 'push/sub' && M === 'POST') {
    const b = await body(), s = b.sub; if (!s || !/^https:\/\//.test(s.endpoint || '') || !s.keys) return J({ error: 'sub' }, 400);
    await DB.prepare('INSERT INTO subs (endpoint,sub,created) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET sub=excluded.sub').bind(s.endpoint, JSON.stringify(s), Date.now()).run();
    return J({ ok: true });
  }
  if (path === 'push/test' && M === 'POST') return J({ sent: await pushAll(env, { title: 'advl closet', body: 'Reminders are on. Each morning you\u2019ll get a check-in here.', url: '/closet/' }) });
  return J({ error: 'not found' }, 404);
}

/* ---------- wishlist: read a shop page's name, picture and price ---------- */
async function readLink(raw) {
  let u; try { u = new URL(String(raw || '')); } catch (e) { return { error: 'url' }; }
  if (u.protocol !== 'https:') return { error: 'url' };
  try {
    const r = await fetch(u.toString(), { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', accept: 'text/html' }, redirect: 'follow', cf: { cacheTtl: 0 } });
    const html = (await r.text()).slice(0, 600000);
    const meta = k => { const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*>`, 'i'), t = re.exec(html); if (!t) return ''; const c = /content=["']([^"']*)["']/i.exec(t[0]); return c ? c[1] : ''; };
    const dec = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    let title = meta('og:title') || meta('twitter:title') || ((/<title[^>]*>([^<]*)/i.exec(html) || [])[1] || '');
    let price = meta('product:price:amount') || meta('og:price:amount') || meta('price');
    const cur = meta('product:price:currency') || meta('og:price:currency') || meta('priceCurrency');
    if (!price) { const ld = /"price"\s*:\s*"?([\d.,]+)"?/.exec(html); if (ld) price = ld[1]; }
    let image = meta('og:image') || meta('twitter:image');
    if (image) try { image = new URL(dec(image), u).toString(); } catch (e) { image = ''; }
    const site = dec(meta('og:site_name')) || u.hostname.replace(/^www\./, '');
    return { title: dec(title).slice(0, 140), price: price ? ((cur === 'USD' || !cur ? '$' : cur + ' ') + price.replace(/\.00$/, '')) : '', image: /^https:/.test(image) ? image : '', site, url: u.toString() };
  } catch (e) { return { error: 'fetch', site: u.hostname }; }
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
  return res.status;
}
async function pushAll(env, payload) {
  const rows = (await env.DB.prepare('SELECT * FROM subs').all()).results; let sent = 0;
  for (const r of rows) {
    const s = await sendPush(env, JSON.parse(r.sub), payload).catch(() => 0);
    if (s === 404 || s === 410) await env.DB.prepare('DELETE FROM subs WHERE endpoint=?').bind(r.endpoint).run();
    else if (s >= 200 && s < 300) sent++;
  }
  return sent;
}
/* each morning (cron in wrangler.jsonc): ask about yesterday's planned outfit, or what she wore if nothing was planned */
async function morning(env) {
  await schema(env);
  const y = day(Date.now(), -1), p = await env.DB.prepare('SELECT * FROM plan WHERE day=?').bind(y).first();
  if (p && p.worn) return;
  let body = 'What did you wear yesterday? Tap to add it to the wash list.';
  if (p && p.outfit) { const o = await env.DB.prepare('SELECT name FROM outfits WHERE id=?').bind(p.outfit).first(); if (o) body = `Did you wear \u201c${o.name}\u201d yesterday?`; }
  await pushAll(env, { title: 'advl closet', body, url: '/closet/#wash' });
}
