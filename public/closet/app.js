/* advl closet: the app. Talks to /api/closet/* (worker.js). Phone-first; add it to the Home Screen for reminders. */
(() => {
'use strict';
const $ = q => document.querySelector(q), main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2200); };
async function api(path, opt = {}) {
  const r = await fetch('/api/closet/' + path, { credentials: 'same-origin', ...opt, headers: { 'x-closet': '1', ...(opt.json ? { 'content-type': 'application/json' } : {}), ...(opt.headers || {}) }, body: opt.json ? JSON.stringify(opt.json) : opt.body });
  let d = {}; try { d = await r.json(); } catch (e) {}
  if (r.status === 401 && path !== 'me') { gate(true); throw new Error('signin'); }
  if (r.status === 429 && d.error === 'limit') toast('Today’s limit is reached. It resets at midnight.');
  if (!r.ok) { const e = new Error(d.error || 'error'); e.d = d; e.status = r.status; throw e; }
  return d;
}
const post = (p, json) => api(p, { method: 'POST', json });

/* ---------- vocabulary ---------- */
const CATS = ['tops', 'bottoms', 'outer', 'dresses', 'shoes', 'bags', 'accessories'];
const SECS = [['closet', 'my closet'], ['wish', 'wishlist'], ['out', 'on its way out'], ['wash', 'wash list'], ['archive', 'archive']];
const SLOT = { outer: 'coat', tops: 'top', dresses: 'top', bottoms: 'bottom', shoes: 'shoes', bags: 'bag' };
/* accessories (any number at once): where each starts on the figure, from its name: [top %, width %, height %, left %] */
const ACC = [[/sunglass|glasses|eyewear|specs|shades/i, [5, 22, 5]], [/hat|cap|beanie|beret|bucket|headband|hair|clip|scrunchie/i, [0, 30, 9]], [/earring|stud|hoop|ear cuff/i, [8, 20, 5]],
  [/scarf|bandana|shawl/i, [13, 32, 18]], [/belt/i, [41, 40, 5]], [/bracelet|watch|bangle|cuff|ring/i, [52, 12, 6, 24]], [/glove/i, [54, 16, 9, 22]], [/sock|tights|anklet/i, [78, 30, 10]]];
const accPos = p => (ACC.find(([re]) => re.test(p.name || '')) || [0, [15, 22, 10]])[1];
/* several pieces per slot (12/22, Ariana): S.wear[slot] is a list, front-most last */
const wl = s => [].concat(S.wear[s] || []).filter(Boolean);
const worn = () => [...Object.keys(S.wear).flatMap(wl), ...S.acc].filter(Boolean);
const HOME = { lat: 37.79, lon: -122.42 };  // Hyde & Post, for the feels-like in plan

const S = { tab: 'closet', sec: 'closet', cat: 'all', out: 'sell', mode: 'sketch', wear: {}, acc: [], fit: {}, fitId: null, d: null, wx: {} };
const P = id => S.d.pieces.find(p => p.id === id);
const pic = (p, cls = 'ph') => p && p.photo ? `<img class="${cls}" src="/api/closet/photo/${esc(p.photo.slice(2))}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : p && /^https:/.test(p.src || '') ? `<img class="${cls}" src="${esc(p.src)}" alt="${esc(p.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<span class="sw" style="background:${esc(p && p.color || '#E0D3BA')}" aria-label="${esc(p ? p.name : '')}"></span>`;
const inWash = id => S.d.wash.some(w => w.id === id);
const drop = '<svg class="drop" viewBox="0 0 16 16" aria-label="in the wash"><path d="M8 1C8 1 3 7 3 10a5 5 0 0 0 10 0C13 7 8 1 8 1Z" fill="#E62CC0"/></svg>';
const dayStr = (k = 0) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); };
const dayOf = s => new Date(s + 'T12:00:00');

/* ---------- sign-in ---------- */
async function boot() {
  let me; try { me = await api('me'); } catch (e) { main.innerHTML = '<p class="pad soft">Couldn’t reach the closet. Check your connection and reopen.</p>'; return; }
  if (!me.in) return gate(!me.setup ? 'setup' : 'login');
  await load(); route(); weather();
}
function gate(kind) {
  if (kind === true) kind = 'login';
  $('#tabs').hidden = true; $('#more').hidden = true; $('#help').hidden = true; $('#title').textContent = '// closet';
  const setup = kind === 'setup', join = kind && kind.join;
  let last = ''; try { last = localStorage.getItem('advl-closet-name') || ''; } catch (e) {}
  main.innerHTML = join ? `<form class="gate" id="gate" autocomplete="on"><h1>your closet</h1>
    <p>This code opens a closet of your own. Your closet is private to you. It’s hosted on Ariana’s advl.studio.</p>
    <label class="fld"><span>your name</span><input id="uname" name="username" autocomplete="username" autocapitalize="words" required maxlength="40"></label>
    <label class="fld"><span>choose a passphrase (10 characters or more)</span><input id="pass" type="password" autocomplete="new-password" required minlength="10"></label>
    <label class="fld"><span>again</span><input id="pass2" type="password" autocomplete="new-password" required></label>
    <button class="big p" type="submit">Make my closet</button><p class="err" id="err"></p>
    <p class="sub" style="margin-top:6px">Write your passphrase down: it can’t be recovered. Sign in with your name and passphrase. Each closet can draw ${join.lim ? join.lim.draw : 20} pictures and make ${join.lim ? join.lim.cut : 40} cut-outs a day.</p></form>`
  : `<form class="gate" id="gate" autocomplete="on"><h1>advl closet</h1>
    <p>${setup ? 'First time here: enter the setup code from our chat, then choose a passphrase. Your phone can save it, so you only type it once.' : 'Sign in with your name and passphrase.'}</p>
    ${setup ? '<input type="text" name="username" value="advl" autocomplete="username" hidden><label class="fld"><span>setup code</span><input id="code" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>'
      : `<label class="fld"><span>name</span><input id="uname" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(last)}" required></label>`}
    <label class="fld"><span>passphrase${setup ? ' (10 characters or more)' : ''}</span><input id="pass" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="${setup ? 10 : 1}"></label>
    ${setup ? '<label class="fld"><span>again</span><input id="pass2" type="password" autocomplete="new-password" required></label>' : ''}
    <button class="big p" type="submit">${setup ? 'Set up my closet' : 'Sign in'}</button><p class="err" id="err"></p></form>
    ${setup ? '' : `<form class="gate gate2" id="joinf"><p class="k">// new here?</p><p>Have an invite code from Ariana? Enter it to open a closet of your own.</p>
    <label class="fld"><span>invite code</span><input id="icode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="MOSS-7Q4K" required></label>
    <button class="big" type="submit">Open my closet</button><p class="err" id="jerr"></p></form>`}`;
  const go = async () => { $('#tabs').hidden = false; $('#more').hidden = false; $('#help').hidden = false; await load(); route(); weather(); };
  const msg = x => ({ code: setup ? 'That setup code isn’t right.' : 'That invite code isn’t right, or it was already used.', pass: 'That name and passphrase don’t match.', wait: 'Too many tries. Wait 15 minutes, then try again.', short: 'Use 10 characters or more.', done: 'Already set up. Reload to sign in.', taken: 'That name is taken. Try another.', name: 'Write your name.' }[x.message] || 'Something went wrong. Try again.');
  $('#gate').addEventListener('submit', async e => {
    e.preventDefault(); const err = $('#err'); err.textContent = '';
    try {
      if (join) { if ($('#pass').value !== $('#pass2').value) { err.textContent = 'The two passphrases don’t match.'; return; }
        await post('join', { code: join.code, name: $('#uname').value, pass: $('#pass').value }); try { localStorage.setItem('advl-closet-name', $('#uname').value.trim()); } catch (x) {} }
      else if (setup) { if ($('#pass').value !== $('#pass2').value) { err.textContent = 'The two passphrases don’t match.'; return; } await post('setup', { code: $('#code').value, pass: $('#pass').value }); }
      else { await post('login', { name: $('#uname').value, pass: $('#pass').value }); try { localStorage.setItem('advl-closet-name', $('#uname').value.trim()); } catch (x) {} }
      await go();
    } catch (x) { err.textContent = msg(x); }
  });
  if ($('#joinf')) $('#joinf').addEventListener('submit', async e => {
    e.preventDefault(); $('#jerr').textContent = ''; const code = $('#icode').value.trim().toUpperCase();
    try { await post('code', { code }); gate({ join: { code } }); } catch (x) { $('#jerr').textContent = msg(x); }
  });
}
async function load() { S.d = await api('all'); $('#tabs').hidden = false; $('#more').hidden = false; $('#help').hidden = false; }

/* ---------- screens ---------- */
function route() {
  const h = location.hash.slice(1);
  if (h === 'wash' || h === 'wish') { S.tab = 'closet'; S.sec = h; history.replaceState(null, '', location.pathname); }
  if (h.startsWith('sharex')) { history.replaceState(null, '', location.pathname); S.tab = 'closet'; S.sec = 'wish'; draw(); return shared('b64.' + h.slice(6)); }
  if (h.startsWith('share=')) { history.replaceState(null, '', location.pathname); S.tab = 'closet'; S.sec = 'wish'; draw(); return shared(h.slice(6)); }
  draw();
}
/* the listing's photos, to pick the one that shows just the piece (Ariana 12/20); it is cut out, or shown from the listing if the shop blocks the server */
function pickPic(p, imgs, isNew) {
  sheet(`<h2>// pick the picture</h2><p class="sub">Tap the photo that shows just the piece. It gets cut out from its background.</p>
    <div class="opts">${imgs.map((u, i) => `<button class="op" data-u="${i}"><div class="bx"><img src="${esc(u)}" alt="" referrerpolicy="no-referrer" loading="lazy" style="max-width:100%;max-height:100%;object-fit:contain"></div></button>`).join('')}</div>
    <p class="sub" id="pmsg"></p><button class="big" id="pskip">${isNew ? 'keep this one, edit the piece' : 'keep the one I have'}</button>`);
  $('#pskip').onclick = () => { close(); if (isNew) pieceSheet(S.d.pieces.find(x => x.id === p.id) || p); };
  $('#sheetIn').querySelectorAll('[data-u]').forEach(b => b.onclick = async () => {
    const u = imgs[+b.dataset.u]; $('#sheetIn').querySelectorAll('.op').forEach(x => x.classList.toggle('on', x === b)); $('#pmsg').textContent = 'Cutting it out…';
    try {
      const r = await post('cutout', { id: p.id, url: u });   // the shop picture stays as in situ, the cut-out is the photo
      await api('piece', { method: 'POST', json: { ...S.d.pieces.find(x => x.id === p.id), photo: r.key, src: u } }); await ensureCut(r.key, r);
    } catch (e) { await post('setsrc', { id: p.id, url: u }).catch(() => {}); toast('The shop kept this picture, so it shows from the listing'); }
    await load(); draw(); close(); const q = S.d.pieces.find(x => x.id === p.id); if (isNew && q) pieceSheet(q);
  });
}
/* Share from Safari: the Shortcut opens #share=<what it read on the product page>. New links become wishlist pieces (the edit sheet opens so
   the category can be checked); links already here get today's price and stock. */
async function shared(raw) {
  let d, why = '';
  try { raw = decodeURIComponent(raw); } catch (e) {}
  if (/^b64\./.test(raw)) {
    try { const b = raw.slice(4).replace(/[^A-Za-z0-9\-_+/]/g, '').replace(/-/g, '+').replace(/_/g, '/'), bin = atob(b + '==='.slice((b.length + 3) % 4)), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      d = JSON.parse(new TextDecoder().decode(u8)); } catch (e) { why = 'b64 ' + raw.length + ': ' + e.message; }
  } else { try { d = JSON.parse(raw); } catch (e) { why = 'json ' + raw.length + ': ' + e.message; } }
  if (!d) { toast('That share didn’t come through (' + why.slice(0, 80) + ')'); return; }
  if (typeof d === 'string') try { d = JSON.parse(d); } catch (e) {}
  toast('Reading the listing…');
  try {
    const r = await post('share', d); await load(); draw();
    const p = S.d.pieces.find(x => x.id === r.id);
    if (r.isNew) { toast('Added to your wishlist' + (r.price ? ' · ' + money(r.price) : '')); }
    else toast((p ? p.name : 'Piece') + (r.price ? ' · ' + money(r.price) : '') + ' · updated');
    if (p && (r.images || []).length > 1) return pickPic(p, r.images, r.isNew);
    if (p && r.isNew) pieceSheet(p);
  } catch (e) { toast('Couldn’t add it: ' + ((e.d && e.d.detail) || e.message || 'try again')); }
}
/* wear count (12/21, Ariana): wears since last washed, out of how many before it goes to the wash; shoes show their total */
const washAfter = p => ['shoes', 'bags', 'accessories'].includes(p.cat) ? 0 : p.cat === 'outer' ? 3 : p.cat === 'bottoms' && /\b(jeans?|denim|trousers?|pants|slacks)\b/i.test((p.name || '') + ' ' + (p.kind || '')) ? 3 : 1;
/* coats and jackets are a light or heavy layer (12/22, Ariana); until she sets one, the name decides */
const HEAVY = /\b(puff\w*|padded|down|parka|wool|coat|shearling|quilted|teddy|sherpa|insulated|overcoat|peacoat|duffle)\b/i;
const layerOf = p => p && p.cat === 'outer' ? (p.layer === 'heavy' || p.layer === 'light' ? p.layer : HEAVY.test((p.name || '') + ' ' + (p.kind || '')) ? 'heavy' : 'light') : null;
const wearLine = p => { const w = (S.d.wears || {})[p.id]; if (!w || !w.total) return ''; const k = washAfter(p); return k > 1 ? `worn ${w.n}/${k}` : k ? `worn ${w.total}×` : `worn ${w.total}×`; };
function draw() {
  const t = S.tab === 'closet' ? (S.sec === 'closet' ? 'closet' : SECS.find(s => s[0] === S.sec)[1]) : S.tab === 'plan' ? 'plan · two weeks' : S.tab;
  $('#title').textContent = '// ' + t;
  main.innerHTML = V[S.tab]();
  $('#tabs').innerHTML = ['closet', 'try on', 'outfits', 'plan'].map(x => `<button class="${x === S.tab ? 'on' : ''}" data-tab="${x}">${x}</button>`).join('');
}
const V = {
  closet() {
    let h = `<div class="pills">${SECS.map(([k, n]) => `<button class="pill${k === S.sec ? ' on' : ''}" data-sec="${k}">${n}</button>`).join('')}</div>`;
    const all = S.d.pieces;
    if (S.sec === 'closet') {
      const list = all.filter(p => p.sec === 'closet' && (S.cat === 'all' || p.cat === S.cat));
      h += `<div class="cats">${['all', ...CATS].map(c => `<button class="${c === S.cat ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('')}</div>`;
      h += `<p class="cnt"><span>${list.length} ${list.length === 1 ? 'piece' : 'pieces'} · ${S.d.wash.length} in the wash</span></p>`;
      h += list.length ? `<div class="grid">${list.map(p => `<button class="cell" data-piece="${p.id}">${inWash(p.id) ? drop : ''}<span class="art">${pic(p)}</span><span class="nm">${esc(p.name)}</span>${layerOf(p) || wearLine(p) ? `<span class="wc">${[layerOf(p) ? layerOf(p) + ' layer' : '', wearLine(p)].filter(Boolean).join(' · ')}</span>` : ''}</button>`).join('')}</div>`
        : `<div class="empty"><b>${S.cat === 'all' ? 'Your closet is empty' : 'No ' + S.cat + ' yet'}</b>Add your first piece with + add photos.</div>`;
      h += `<button class="fab" data-add="closet">+ add photos</button>`;
    } else if (S.sec === 'wish') {
      const list = all.filter(p => p.sec === 'wish');
      h += `<button class="card" data-add="wish" style="justify-content:center;border:1.5px dashed var(--acc);color:var(--acc);font-weight:600">+ paste a link from a shop</button>`;
      h += list.map(wishCard).join('') || '<p class="pad soft">Nothing on your wishlist yet. Paste a link and its price and stock are watched for you.</p>';
    } else if (S.sec === 'out') {
      const list = all.filter(p => p.sec === 'out'), n = k => list.filter(p => (p.kind || 'donate') === k).length;
      h += `<div class="seg">${['sell', 'donate', 'gift'].map(k => `<button class="${k === S.out ? 'on' : ''}" data-out="${k}">${k} · ${n(k)}</button>`).join('')}</div>`;
      const ls = list.filter(p => (p.kind || 'donate') === S.out);
      h += ls.map(p => `<div class="card"><span class="ar">${pic(p)}</span><span class="tx"><b>${esc(p.name)}</b><span class="sub">${esc([priceText(p.price), p.size].filter(Boolean).join(' · ') || S.out)}</span>
        <span class="acts">${S.out === 'sell' ? `<button class="sm p" data-copy="${p.id}">copy listing</button><a class="sm" href="https://www.depop.com/" target="_blank" rel="noopener">open Depop ↗</a>` : ''}<button class="sm" data-piece="${p.id}">edit</button><button class="sm" data-move="${p.id}" data-to="closet">keep it</button></span></span></div>`).join('')
        || `<p class="pad soft">Nothing to ${S.out} yet. Open a piece in your closet and move it here.</p>`;
    } else if (S.sec === 'wash') {
      h += morningCard() + feelCard();
      const ws = S.d.wash.map(w => ({ w, p: P(w.id) })).filter(x => x.p);
      h += `<p class="cnt"><span>in the wash · ${ws.length}</span>${ws.length ? '<button class="lnk" data-clean="all">all clean ✓</button>' : ''}</p>`;
      h += ws.length ? ws.map(({ w, p }) => `<div class="row"><span class="ar">${pic(p)}</span><span class="tx"><b>${esc(p.name)}</b><br><span class="sub">worn ${esc(new Date(w.since + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))}${(() => { const c = ((S.d.wears || {})[p.id] || {}).n; return c > 1 ? ' · ' + c + ' wears' : ''; })()}</span></span><button class="sm" data-clean="${p.id}">washed ✓</button></div>`).join('')
        : '<p class="pad soft">Everything is clean.</p>';
    } else {
      const list = all.filter(p => p.sec === 'archive');
      h += list.length ? `<div class="og">${list.map(p => `<button class="oc" data-piece="${p.id}"><span class="mini">${pic(p)}</span><b>${esc(p.name)}</b><span class="sub">${esc(p.note || '')}</span></button>`).join('')}</div>` : '<p class="pad soft">Nothing archived yet. Open a piece and move it to the archive, with a note on why you’re keeping it.</p>';
    }
    return h;
  },
  'try on'() {
    const slots = ['coat', 'top', 'bottom', 'shoes', 'bag', 'accessories'], pos = { coat: [14, 66, 46], top: [16, 50, 34], bottom: [42, 42, 40], shoes: [86, 34, 12], bag: [44, 24, 18] };
    const lay = s => wl(s).map(id => { const p = P(id); if (!p) return ''; const [top, w, hgt] = pos[s], dress = s === 'top' && p.cat === 'dresses';
      return `<div class="lay${p.sec === 'wish' ? ' w' : ''}${S.cur === p.id ? ' cur' : ''}" data-lay="${p.id}" style="top:${top}%;width:${dress ? 56 : w}%;height:${dress ? 62 : hgt}%;${s === 'bag' ? 'left:78%;' : ''}z-index:${zOf(p.id)};transform:${fitT(S.fit[p.id])}">${pic(p)}</div>`; }).join('');
    const accLay = id => { const p = P(id); if (!p) return ''; const [top, w, hgt, left] = accPos(p);
      return `<div class="lay acc${p.sec === 'wish' ? ' w' : ''}${S.cur === p.id ? ' cur' : ''}" data-lay="${p.id}" style="top:${top}%;width:${w}%;height:${hgt}%;${left != null ? `left:${left}%;` : ''}z-index:${zOf(p.id)};transform:${fitT(S.fit[p.id])}">${pic(p)}</div>`; };
    const wishes = worn().map(P).filter(p => p && p.sec === 'wish'), cost = wishes.reduce((n, p) => { const w = (S.d.watch || {})[p.id] || {}, q = priceParse(p.price); return n + ((w.price != null ? toUSD(w.price, w.cur) : q ? toUSD(q.n, q.cur) : 0) || 0); }, 0);
    const body = S.mode === 'photo' && S.d.me ? `<img src="/api/closet/photo/${esc(S.d.me.slice(2))}" alt="your photo">` : S.mode === 'sketch' ? sketchDoll() : doll();
    const order = ['bottom', 'shoes', 'top', 'coat', 'bag'];
    const feels = S.wx[dayStr(0)];
    return `<div class="tz"><div class="seg" style="padding:0;width:222px">${['wire', 'sketch', 'photo'].map(m => `<button class="${m === S.mode ? 'on' : ''}" data-mode="${m}">${m}</button>`).join('')}</div><span class="sub">tap the rail to swap</span></div>
      <div class="stage"><div class="doll" id="doll"><div class="base">${body}</div>${order.map(lay).join('')}${S.acc.map(accLay).join('')}</div>
      <div class="rail">${slots.map(s => { if (s === 'accessories') { const a = S.acc.map(P).filter(Boolean), w = a.some(p => p.sec === 'wish');
          return `<button class="rl${w ? ' w' : ''}" data-slot="accessories" aria-label="Choose accessories">${a.length ? pic(a[0]) : '<span class="sub">+</span>'}${a.length > 1 ? `<i class="ac">+${a.length - 1}</i>` : ''}${w ? '<i class="wt">wish</i>' : ''}<small>accessories</small></button>`; }
        const a = wl(s).map(P).filter(Boolean), p = a[a.length - 1], w = a.some(q => q.sec === 'wish'); return `<button class="rl${w ? ' w' : ''}" data-slot="${s}" aria-label="Choose ${s}">${p ? pic(p) : '<span class="sub">+</span>'}${a.length > 1 ? `<i class="ac">+${a.length - 1}</i>` : ''}${w ? '<i class="wt">wish</i>' : ''}<small>${s}</small></button>`; }).join('')}</div></div>
      ${S.cur && worn().includes(S.cur) ? `<div class="zr"><span>${esc((P(S.cur) || {}).name || '')}</span><button class="sm" data-z="back">to back</button><button class="sm" data-z="front">to front</button></div>` : ''}
      <div class="lg">${wishes.length ? `<span><i></i>from your wishlist${cost ? ' · ' + money(cost) + ' to make this look' : ''}</span>` : '<span>drag to move · pinch to size · twist to turn</span>'}${Object.keys(S.fit).length ? '<button class="lnk" data-refit>reset fit</button>' : ''}</div>
      ${feels != null ? `<div class="wx"><b>feels ${feels}°</b> at its coldest today · ${(() => { const l = wl('coat').map(id => layerOf(P(id))); return feels <= 50 ? (l.includes('heavy') ? 'heavy layer on ✓' : l.length ? 'light layer on · add a heavy one' : 'add a heavy coat') : feels <= 58 ? (l.length ? 'layer on ✓' : 'add a light layer') : l.includes('heavy') ? 'heavy layer on · you may be warm' : 'no coat needed'; })()}</div>` : ''}
      <div class="btns"><button class="p" data-save>Save outfit</button><button data-planfit>Plan for…</button></div>`;
  },
  outfits() {
    if (!S.d.outfits.length) return '<div class="empty"><b>No outfits yet</b>Dress the doll in try on, then Save outfit.</div>';
    return `<div class="og">${S.d.outfits.map(o => `<button class="oc" data-fit="${o.id}"><span class="mini">${o.pieces.map(id => pic(P(id))).join('')}</span><b>${esc(o.name)}</b><span class="sub">${o.pieces.length} pieces</span></button>`).join('')}</div>`;
  },
  plan() {
    let h = '';
    for (let i = 0; i < 14; i++) {
      const ds = dayStr(i), d = dayOf(ds), pl = S.d.plan.find(x => x.day === ds), o = pl && S.d.outfits.find(x => x.id === pl.outfit), f = S.wx[ds];
      const lay = o ? o.pieces.map(id => layerOf(P(id))).filter(Boolean) : [], cold = o && f != null && (f <= 50 ? !lay.includes('heavy') : f <= 58 && !lay.length);
      h += `<button class="pl${i ? '' : ' on'}" data-day="${ds}"><span class="dt"><i>${d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}</i><s>${d.getDate()}</s></span>
        <span class="mini">${o ? o.pieces.map(id => pic(P(id))).join('') : '<span class="sub">+ plan an outfit</span>'}</span>
        <span class="f">${o ? `<span style="font-weight:600">${esc(o.name)}</span><br>` : ''}${f != null ? `<b>${f}°</b> <span class="sub">feels</span>` : ''}${cold ? `<br><span class="warn">${f <= 50 ? (lay.length ? 'add a heavy layer' : 'add a heavy coat') : 'add a light layer'}</span>` : ''}</span></button>`;
    }
    return h + '<p class="pad soft mono" style="font-size:12px">// feels-like is the coldest of the day at home</p>' + feelStrip();
  }
};
/* how did getting dressed feel? asked once a day after the check-in (12/22, Ariana); the plan tab shows the last 4 weeks */
const FEEL = { 3: 'easy', 2: 'okay', 1: 'hard' };
function feelCard() {
  const y = dayStr(-1), pl = S.d.plan.find(x => x.day === y);
  if (!pl || !/^(yes|other)$/.test(pl.worn || '') || pl.feel != null) return '';
  return `<div class="mc"><span class="k">// yesterday · how did getting dressed feel?</span>
    <div class="acts fl">${[3, 2, 1].map(v => `<button class="sm" data-feel="${v}"><i class="fd f${v}"></i>${FEEL[v]}</button>`).join('')}<button class="lnk" data-feel="0">skip</button></div></div>`;
}
function feelStrip() {
  let dots = '', n = { 3: 0, 2: 0, 1: 0 }, planned = 0;
  for (let i = -27; i <= 0; i++) {
    const ds = dayStr(i), pl = S.d.plan.find(x => x.day === ds), f = pl && pl.feel;
    if (pl && pl.outfit) planned++;
    if (f) n[f]++;
    dots += `<i class="fd ${f ? 'f' + f : 'f0'}" title="${ds}${f ? ' · ' + FEEL[f] : ''}"></i>`;
  }
  return `<div class="fs"><span class="k">// how getting dressed felt · last 4 weeks</span><div class="fdots">${dots}</div>
    <p class="sub">${[3, 2, 1].map(v => `<i class="fd f${v}"></i>${FEEL[v]} ${n[v]}`).join('&nbsp;&nbsp;')}&nbsp;&nbsp;·&nbsp;&nbsp;${planned} of 28 days planned</p></div>`;
}
function morningCard() {
  const y = dayStr(-1), pl = S.d.plan.find(x => x.day === y);
  if (pl && pl.worn) return '';
  const o = pl && S.d.outfits.find(x => x.id === pl.outfit);
  return `<div class="mc"><span class="k">// yesterday · did you wear it?</span>
    ${o ? `<div class="row" style="margin:8px 0;padding:0;border:0"><span class="mini">${o.pieces.map(id => pic(P(id))).join('')}</span><span class="tx"><b>${esc(o.name)}</b><br><span class="sub">planned</span></span></div>
    <div class="acts"><button class="sm p" data-wore="yes">✓ Wore it</button><button class="sm" data-wore="other">Wore something else</button><button class="sm" data-wore="no">Didn’t</button></div>`
    : `<p class="sub" style="margin:6px 0 8px">Nothing was planned. Pick what you wore and it goes on the wash list.</p><div class="acts"><button class="sm p" data-wore="other">Pick pieces</button><button class="sm" data-wore="no">Skip</button></div>`}</div>`;
}
/* ---------- wishlist card: today's price, the old one crossed out, what changed, a small price line ---------- */
/* prices always show in US dollars; another currency comes second, converted with the day's rates from the server (Ariana 12/21) */
const SYM = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
const amt = n => Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n));
const toUSD = (n, cur) => { if (n == null || isNaN(n)) return null; if (!cur || cur === 'USD') return n; const r = S.d && S.d.fx && S.d.fx[cur]; return r ? n / r : null; };
const money = (n, cur) => {
  if (n == null || isNaN(n)) return '';
  if (!cur || cur === 'USD') return '$' + amt(n);
  const own = (SYM[cur] || cur + ' ') + amt(n), u = toUSD(n, cur);
  return u != null ? '$' + amt(Math.round(u)) + ' · ' + own : own;
};
const CURW = [[/€|\bEUR\b/i, 'EUR'], [/£|\bGBP\b/i, 'GBP'], [/¥|\bJPY\b/i, 'JPY'], [/\bC\$|\bCA\$|\bCAD\b/i, 'CAD'], [/\bA\$|\bAU\$|\bAUD\b/i, 'AUD'], [/\bCHF\b/i, 'CHF'], [/\bSEK\b|\bkr\b/i, 'SEK'], [/\bDKK\b/i, 'DKK'], [/\bNOK\b/i, 'NOK'], [/\bMXN\b/i, 'MXN'], [/\bKRW\b|₩/i, 'KRW']];
const priceParse = v => {   // "$410", "814", "€120", "EUR 120,50", "1,250" → {n, cur}
  const t = String(v ?? '').trim(); if (!t) return null;
  const cur = (CURW.find(([re]) => re.test(t)) || [0, /\$|\bUSD\b/.test(t) || /^[\d.,\s]+$/.test(t) ? 'USD' : null])[1];
  let num = (t.match(/[\d][\d.,\s]*/) || [''])[0].replace(/\s/g, '');
  if (/,\d{2}$/.test(num) && !/\.\d{2}$/.test(num)) num = num.replace(/\./g, '').replace(',', '.'); else num = num.replace(/,/g, '');
  const n = parseFloat(num); return isNaN(n) ? null : { n, cur };
};
const priceText = v => { const p = priceParse(v); return p && p.cur ? money(p.n, p.cur) : String(v ?? '').trim(); };
const ago = t => { const m = (Date.now() - t) / 6e4; return m < 60 ? Math.max(1, Math.round(m)) + 'm ago' : m < 2880 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; };
function wishCard(p) {
  const w = (S.d.watch || {})[p.id], hi = (S.d.hist || {})[p.id] || [], tags = [];
  const img = p.photo ? pic(p) : p.note && /^https:/.test(p.note) ? `<img class="ph" src="${esc(p.note)}" alt="">` : pic(p);
  let price = p.price ? esc(priceText(p.price)) : '', was = '';
  if (w && w.price != null) {
    price = money(w.price, w.cur);
    if (w.was && w.was > w.price) { was = money(w.was, w.cur); tags.push(['', `on sale −${Math.round((1 - w.price / w.was) * 100)}%`]); }
    else if (w.high && w.high > w.price + 0.004) was = money(w.high, w.cur);
    if (hi.length > 1 && w.low != null && w.price <= w.low + 0.004 && w.high > w.price) tags.unshift(['m', 'lowest yet']);
  }
  if (w) {
    if (w.stock === 'gone') tags.push(['d', 'sold out · listing gone']);
    else if (p.size && w.size_stock === 'out') tags.push(['d', `out of stock in ${p.size}`]);
    else if (w.stock === 'out') tags.push(['d', 'sold out']);
    else if (w.ev && /back in stock/.test(w.ev) && Date.now() - w.evt < 3 * 864e5) tags.push(['o', w.ev.split(' · ').find(x => /back in stock/.test(x)) + (p.size && !/ in /.test(w.ev) ? ' · ' + p.size : '')]);
  }
  let line = '';
  if (hi.length > 1) { const ys = hi.map(x => x[1]), lo = Math.min(...ys), hh = Math.max(...ys), X = i => 2 + i * 92 / (hi.length - 1), Y = v => hh === lo ? 9 : 3 + (hh - v) * 12 / (hh - lo);
    line = `<svg width="96" height="18" aria-hidden="true"><polyline points="${hi.map((x, i) => X(i).toFixed(1) + ',' + Y(x[1]).toFixed(1)).join(' ')}" fill="none" stroke="#5F7300" stroke-width="1.5"/><circle cx="${X(hi.length - 1)}" cy="${Y(ys[ys.length - 1])}" r="2.6" fill="#E62CC0"/></svg>`; }
  const st = !p.url ? 'no link to watch' : !w ? 'first check soon' : w.err ? (w.good ? (w.via === 'share' ? 'from your share · ' : 'last checked · ') + ago(w.good) : 'can’t check this shop · share it to update') : 'checked ' + ago(w.checked);
  return `<div class="wcw"><button class="wc" data-piece="${p.id}"><span class="im">${img}</span><span class="tx"><b>${esc(p.name)}</b><span class="sub">${esc([p.shop, p.size && 'size ' + p.size].filter(Boolean).join(' · '))}</span>
    ${price ? `<span class="pr"><span class="now">${price}</span>${was ? `<span class="was">${was}</span>` : ''}</span>` : ''}
    ${tags.length ? `<span class="tags">${tags.map(([c, t]) => `<span class="tg ${c}">${esc(t)}</span>`).join('')}</span>` : ''}
    <span class="ln">${line || '<span></span>'}<span>${st}</span></span></span></button><button class="sm buyb" data-buy="${p.id}" type="button">+ add to closet</button></div>`;
}
/* bought it (12/22, Ariana): a wishlist piece moves to my closet with what you paid and your size; price watching stops on its own (it only checks the wishlist) */
function buySheet(p) {
  const w = (S.d.watch || {})[p.id], q = priceParse(p.price || ''), u = w && w.price != null ? toUSD(w.price, w.cur) : q ? toUSD(q.n, q.cur) : null, paid = u != null ? amt(Math.round(u)) : null;
  sheet(`<h2>// add to closet</h2><div class="row" style="margin:0 0 12px;padding:0;border:0"><span class="ar">${pic(p)}</span><span class="tx"><b>${esc(p.name)}</b><br><span class="sub">${esc(p.shop || '')}</span></span></div>
    <label class="fld"><span>what you paid</span><input id="bpaid" inputmode="decimal" value="${esc(paid != null ? '$' + paid : (p.price || ''))}"></label>
    <label class="fld"><span>size</span><input id="bsize" value="${esc(p.size || '')}"></label>
    <button class="big p" id="bok" type="button">Add to my closet</button><p class="sub" style="margin-top:6px">It leaves your wishlist and price alerts stop.</p>`);
  $('#bok').onclick = async () => { $('#bok').disabled = true;
    try { await post('piece', { ...p, sec: 'closet', price: $('#bpaid').value.trim(), size: $('#bsize').value.trim() }); await load(); close(); draw(); toast(p.name + ' is in your closet'); }
    catch (e) { $('#bok').disabled = false; toast('Couldn’t save. Try again.'); } };
}

/* ---------- cut-outs on the phone: when the server couldn't remove the background, take away the plain background from the edges in ---------- */
async function cutPlain(src) {
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = src; await img.decode();
  const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), px = d.data;
  let br = 0, bg = 0, bb = 0, bn = 0; const edge = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);
  for (const i of edge) { br += px[i * 4]; bg += px[i * 4 + 1]; bb += px[i * 4 + 2]; bn++; }
  br /= bn; bg /= bn; bb /= bn;
  const dist = i => Math.hypot(px[i * 4] - br, px[i * 4 + 1] - bg, px[i * 4 + 2] - bb), T = 34, seen = new Uint8Array(w * h), q = [];
  for (const i of edge) if (dist(i) < T * 1.4) { seen[i] = 1; q.push(i); }
  while (q.length) { const i = q.pop(), x = i % w, y = (i / w) | 0; px[i * 4 + 3] = Math.min(px[i * 4 + 3], Math.max(0, Math.round((dist(i) - T * .5) / T * 255)));
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !seen[j] && dist(j) < T * 1.4) { seen[j] = 1; q.push(j); } }
  g.putImageData(d, 0, 0);
  return await new Promise(ok => c.toBlob(ok, 'image/png'));
}
async function ensureCut(key, r) {
  try {
    if (r.cut) {   // trust it only if the edges really came out clear
      const img = new Image(); img.src = '/api/closet/photo/' + key.slice(2) + '?c=' + Date.now(); await img.decode();
      const c = document.createElement('canvas'), n = 24; c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n);
      const px = g.getImageData(0, 0, n, n).data; let clear = 0, all = 0;
      for (let i = 0; i < n; i++) for (const [x, y] of [[i, 0], [i, n - 1], [0, i], [n - 1, i]]) { all++; if (px[(y * n + x) * 4 + 3] < 40) clear++; }
      if (clear / all > 0.5) return;
    } const blob = await cutPlain('/api/closet/photo/' + key.slice(2) + '?v=' + Date.now()); await api('photo/' + key.slice(2), { method: 'PUT', body: blob, headers: { 'content-type': 'image/png' } }); } catch (e) {}
}

/* keep just the piece: a clothing-parsing model (SegFormer trained on clothes, run on the phone with transformers.js)
   finds the trousers, top, dress, shoes, bag… in a photo of someone wearing it, and everything else is cleared */
const PARTS = { bottoms: ['Pants', 'Skirt'], tops: ['Upper-clothes'], outer: ['Upper-clothes'], dresses: ['Dress', 'Upper-clothes', 'Skirt'], shoes: ['Left-shoe', 'Right-shoe'], bags: ['Bag'] };
function partsFor(p) {
  if (p.cat === 'accessories') { const n = p.name || ''; return /glass|shades/i.test(n) ? ['Sunglasses'] : /hat|cap\b|visor|beanie|beret/i.test(n) ? ['Hat'] : /belt/i.test(n) ? ['Belt'] : /scarf/i.test(n) ? ['Scarf'] : null; }
  return PARTS[p.cat] || null;
}
let SEG = null;
function segmenter(say) {
  if (!SEG) SEG = (async () => {
    say && say('Loading the piece finder (the first time takes a minute)…');
    const T = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6');
    return await T.pipeline('image-segmentation', 'Xenova/segformer_b2_clothes');
  })().catch(e => { SEG = null; throw e; });
  return SEG;
}
async function isolate(key, parts, say) {
  const url = location.origin + '/api/closet/photo/' + key.slice(2) + '?i=' + Date.now();
  const seg = await segmenter(say); say && say('Finding the piece in the picture…');
  const img = new Image(); img.src = url; await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight, out = await seg(url);
  const want = parts.map(x => x.toLowerCase()), is = o => want.includes(String(o.label).toLowerCase()), ms = out.filter(is); if (!ms.length) return false;
  const mw = ms[0].mask.width, mh = ms[0].mask.height, mask = new Uint8Array(mw * mh);
  for (const m of ms) { const md = m.mask.data, ch = m.mask.channels || 1; for (let i = 0; i < mw * mh; i++) if (md[i * ch] > 127) mask[i] = 1; }
  // is anything else in the picture? only then is there something to take away
  const others = out.filter(o => !is(o) && !/background/i.test(o.label));
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H), px = d.data; let n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) { const my = Math.min(mh - 1, (y * mh / H) | 0);
    for (let x = 0; x < W; x++) { const mx = Math.min(mw - 1, (x * mw / W) | 0), i = (y * W + x) * 4;
      if (mask[my * mw + mx]) { if (px[i + 3] > 20) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } else px[i + 3] = 0; } }
  if (!others.length || n < W * H * 0.01) return false;
  g.putImageData(d, 0, 0);
  const pad = Math.round(Math.max(W, H) * 0.02); x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  const blob = await new Promise(ok => o.toBlob(ok, 'image/png'));
  await api('photo/' + key.slice(2), { method: 'PUT', body: blob, headers: { 'content-type': 'image/png' } });
  return true;
}

/* keep one colour (12/22, Ariana): when a shop photo shows the piece worn over something else (a shirt collar under a sweater),
   tap the piece and only the connected area of that colour stays; holes inside it are filled so texture and shadows stay.
   More taps add colours (a shadowed side); the slider sets how close a colour must be. The original stays in o/, so redo cut-out brings the old cut back. */
async function keepColour(p) {
  const key = p.photo, img = new Image(); img.src = '/api/closet/photo/' + key.slice(2) + '?i=' + Date.now(); await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight, N = W * H;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const src = g.getImageData(0, 0, W, H), px = src.data, L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  for (let i = 0; i < N; i++) { const r = lin(px[i * 4]), gg = lin(px[i * 4 + 1]), b = lin(px[i * 4 + 2]);
    const x = f((r * .4124 + gg * .3576 + b * .1805) / .9505), y = f(r * .2126 + gg * .7152 + b * .0722), z = f((r * .0193 + gg * .1192 + b * .9505) / 1.089);
    L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z); }
  const seeds = []; let keep = null;
  $('#car2').scrollTo({ left: 0 });
  const prev = $('#prev'); prev.innerHTML = '<canvas id="kcv" class="kcv"></canvas>';
  const v = $('#kcv'); v.width = W; v.height = H; const vg = v.getContext('2d');
  const bar = document.createElement('div'); bar.className = 'kcbar';
  bar.innerHTML = '<p class="k">// tap the colour to keep</p><label class="kcs"><span>close</span><input type="range" id="kctol" min="8" max="60" value="24"><span>loose</span></label><div class="acts"><button class="sm" id="kcundo" type="button">start over</button><button class="sm" id="kcno" type="button">cancel</button><button class="sm p" id="kcok" type="button" disabled>save</button></div>';
  $('#car2').after(bar); $('#dots2') && ($('#dots2').hidden = true);
  const draw0 = () => { vg.clearRect(0, 0, W, H); vg.globalAlpha = seeds.length ? .14 : 1; vg.drawImage(c, 0, 0); vg.globalAlpha = 1;
    if (!keep) return; const out = vg.createImageData(W, H), o = out.data;
    for (let i = 0; i < N; i++) if (keep[i]) { o[i * 4] = px[i * 4]; o[i * 4 + 1] = px[i * 4 + 1]; o[i * 4 + 2] = px[i * 4 + 2]; o[i * 4 + 3] = px[i * 4 + 3]; }
    const t = document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(out, 0, 0); vg.drawImage(t, 0, 0); };
  const grow = () => {
    const tol = +$('#kctol').value, k = new Uint8Array(N), q = new Int32Array(N);
    for (const sd of seeds) { let h = 0, t = 0; if (!k[sd.i]) { k[sd.i] = 1; q[t++] = sd.i; }
      while (h < t) { const i = q[h++], x = i % W, y = (i / W) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
          if (j < 0 || k[j] || px[j * 4 + 3] < 40) continue;
          // a colourful piece is matched on its hue and how colourful it is, with a wide band for lightness, so its shadows and
          // highlights stay (Ariana: dark and light of the same tone); black, white and grey have no hue, so lightness counts more there
          const dl = L[j] - sd.l, da = A[j] - sd.a, db = B[j] - sd.b;
          // colour is judged by hue and saturation (chroma for its lightness), which stay steady from shadow to highlight;
          // white or grey next to a dark muted green differs in saturation even when the hue numbers look close
          let ok;
          if (sd.s > .15) { const sj = Math.hypot(A[j], B[j]) / Math.max(L[j], 4); let dh = Math.abs(Math.atan2(B[j], A[j]) - sd.h) * 57.3; if (dh > 180) dh = 360 - dh;
            ok = dh < tol * 1.2 && Math.abs(sj - sd.s) < sd.s * tol / 45 && Math.abs(dl) < tol * 2.5; }
          else ok = (dl * .7) ** 2 + da * da + db * db < tol * tol;
          if (ok) { k[j] = 1; q[t++] = j; } } } }
    // fill holes: whatever the outside can't reach without crossing kept pixels belongs to the piece
    const out = new Uint8Array(N); let h = 0, t = 0;
    for (let x = 0; x < W; x++) for (const i of [x, (H - 1) * W + x]) if (!k[i] && !out[i]) { out[i] = 1; q[t++] = i; }
    for (let y = 0; y < H; y++) for (const i of [y * W, y * W + W - 1]) if (!k[i] && !out[i]) { out[i] = 1; q[t++] = i; }
    while (h < t) { const i = q[h++], x = i % W, y = (i / W) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !k[j] && !out[j]) { out[j] = 1; q[t++] = j; } }
    for (let i = 0; i < N; i++) if (!out[i] && px[i * 4 + 3] > 0) k[i] = 1;
    keep = k; draw0(); $('#kcok').disabled = false;
  };
  v.onclick = e => { const r = v.getBoundingClientRect(), sc = Math.min(r.width / W, r.height / H), ox = r.left + (r.width - W * sc) / 2, oy = r.top + (r.height - H * sc) / 2;
    const x = Math.round((e.clientX - ox) / sc), y = Math.round((e.clientY - oy) / sc); if (x < 0 || y < 0 || x >= W || y >= H) return;
    let l = 0, a = 0, b = 0, n = 0; const R = Math.max(2, Math.round(Math.min(W, H) / 200));
    for (let yy = Math.max(0, y - R); yy <= Math.min(H - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(W - 1, x + R); xx++) { const i = yy * W + xx; if (px[i * 4 + 3] > 40) { l += L[i]; a += A[i]; b += B[i]; n++; } }
    if (!n) return toast('Tap on the piece itself');
    seeds.push({ i: y * W + x, l: l / n, a: a / n, b: b / n, s: Math.hypot(a / n, b / n) / Math.max(l / n, 4), h: Math.atan2(b / n, a / n) }); grow(); };
  $('#kctol').oninput = () => seeds.length && grow();
  const done = msg => { bar.remove(); $('#dots2') && ($('#dots2').hidden = false); prev.innerHTML = `<img class="ph" src="/api/closet/photo/${esc(key.slice(2))}?v=${Date.now()}" alt="">`; if (msg) $('#isomsg').textContent = msg; };
  $('#kcundo').onclick = () => { seeds.length = 0; keep = null; draw0(); $('#kcok').disabled = true; };
  $('#kcno').onclick = () => done('');
  $('#kcok').onclick = async () => {
    $('#kcok').disabled = true; let x0 = W, y0 = H, x1 = -1, y1 = -1; const d = g.createImageData(W, H), o = d.data;
    for (let i = 0; i < N; i++) if (keep[i]) { o.set(px.subarray(i * 4, i * 4 + 4), i * 4); const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pad = Math.round(Math.max(W, H) * .02); x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const t = document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(d, 0, 0);
    const oc = document.createElement('canvas'); oc.width = x1 - x0 + 1; oc.height = y1 - y0 + 1; oc.getContext('2d').drawImage(t, x0, y0, oc.width, oc.height, 0, 0, oc.width, oc.height);
    try { const blob = await new Promise(ok => oc.toBlob(ok, 'image/png'));
      await api('photo/' + key.slice(2), { method: 'PUT', body: blob, headers: { 'content-type': 'image/png' } });
      await load(); draw(); done('Done. Only that colour is left. Redo cut-out brings the old one back.');
    } catch (e) { $('#kcok').disabled = false; toast('Couldn’t save. Try again.'); }
  };
  draw0();
}

/* sketch doll (12/24, Ariana: the fashion-sketch figure from her wedding boards): faceless croquis, light skin, strawberry blonde hair darker at the root,
   in a pale sand slip; same 170 x 500 frame and landmarks as the wireframe, so pieces land in the same places */
function sketchDoll() {
  const SK = '#F0D2BF', INK = '#3A2F25', SLIP = '#DDD3BC';
  const sym = pts => 'M' + pts.map(([x, y]) => `${(85 + x).toFixed(1)} ${y}`).join(' L') + ' L' + pts.slice().reverse().map(([x, y]) => `${(85 - x).toFixed(1)} ${y}`).join(' L') + 'Z';
  const torso = sym([[0, 80], [8, 79], [30, 86], [36, 92], [33, 112], [27, 132], [22, 152], [26, 175], [32, 198], [32, 214], [20, 232], [0, 236]]);
  const leg = s => `M${85 + s * 3} 232 Q${85 + s * 32} 214 ${85 + s * 31} 232 Q${85 + s * 30} 290 ${85 + s * 22} 330 Q${85 + s * 19} 400 ${85 + s * 14} 462 L${85 + s * 8} 462 Q${85 + s * 7} 400 ${85 + s * 6} 332 Q${85 + s * 4} 290 ${85 + s * 3} 236 Z`;
  const foot = s => `M${85 + s * 15} 460 Q${85 + s * 17} 476 ${85 + s * 15} 486 L${85 + s * 7} 486 Q${85 + s * 6} 474 ${85 + s * 8} 460 Z`;
  const arm = s => `M${85 + s * 34} 88 Q${85 + s * 46} 96 ${85 + s * 46} 120 Q${85 + s * 48} 160 ${85 + s * 50} 212 L${85 + s * 43} 212 Q${85 + s * 40} 160 ${85 + s * 36} 124 Q${85 + s * 33} 110 ${85 + s * 30} 104 Z`;
  const hand = s => `<ellipse cx="${85 + s * 47}" cy="224" rx="5" ry="12" />`;
  const slip = sym([[0, 104], [14, 100], [29, 104], [27, 132], [22, 152], [26, 175], [32, 198], [33, 248], [0, 250]]);
  const hairBack = `M66 30 Q64 6 85 6 Q106 6 104 30 Q110 60 112 100 Q114 140 108 172 Q100 160 98 120 Q96 96 85 92 Q74 96 72 120 Q70 160 62 172 Q56 140 58 100 Q60 60 66 30 Z`;
  const cap = `M66 34 Q64 8 85 8 Q106 8 104 34 Q100 18 85 16 Q70 18 66 34 Z`;
  return `<svg viewBox="0 0 170 500" aria-label="Sketch figure"><defs>
    <linearGradient id="sdh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A8643A"/><stop offset=".45" stop-color="#CF8A55"/><stop offset="1" stop-color="#E9B680"/></linearGradient>
    <filter id="sdw" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="3" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" result="d"/><feGaussianBlur in="d" stdDeviation=".35"/></filter>
    <filter id="sdp"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.3"/></filter></defs>
    <path d="${hairBack}" fill="url(#sdh)" filter="url(#sdw)"/>
    <g fill="${SK}" filter="url(#sdw)"><path d="M78 56 L78 82 L92 82 L92 56 Z"/><ellipse cx="85" cy="36" rx="18" ry="25"/><path d="${torso}"/><path d="${leg(-1)}"/><path d="${leg(1)}"/><path d="${foot(-1)}"/><path d="${foot(1)}"/><path d="${arm(-1)}"/><path d="${arm(1)}"/>${hand(-1)}${hand(1)}</g>
    <path d="${slip}" fill="${SLIP}" filter="url(#sdw)"/>
    ${[-1, 1].map(s => `<path d="M${85 + s * 12} 14 Q${85 + s * 22} 26 ${85 + s * 19} 52 Q${85 + s * 21} 74 ${85 + s * 27} 96 Q${85 + s * 32} 124 ${85 + s * 26} 156 Q${85 + s * 22} 130 ${85 + s * 19} 104 Q${85 + s * 14} 80 ${85 + s * 15} 56 Q${85 + s * 15} 34 ${85 + s * 9} 22 Z" fill="url(#sdh)" filter="url(#sdw)"/>`).join('')}
    <path d="${cap}" fill="url(#sdh)" filter="url(#sdw)"/>
    <g fill="none" stroke="${INK}" stroke-width=".8" stroke-linecap="round" filter="url(#sdp)">
      <path d="M67 38 Q68 58 85 61 Q102 58 103 38"/><path d="M78 60 L78 80 M92 60 L92 80"/>
      <path d="${arm(-1)}"/><path d="${arm(1)}"/><path d="${leg(-1)}"/><path d="${leg(1)}"/><path d="${foot(-1)}"/><path d="${foot(1)}"/>
      <path d="M78 80 Q64 82 51 88 M92 80 Q106 82 119 88"/><path d="${slip}" stroke-width=".6" opacity=".7"/>
    </g></svg>`;
}

function doll() {
  const R = [[0, 8], [14, 10], [18, 30], [14, 48], [9, 56], [10, 64], [34, 72], [44, 84], [46, 110], [54, 160], [60, 200], [52, 204], [44, 170], [38, 128], [36, 150], [34, 190], [40, 214], [36, 250], [30, 300], [26, 350], [22, 392], [26, 404], [10, 406], [8, 392], [8, 350], [6, 300], [4, 240], [0, 236]];
  const w = 170, h = 500, col = '#E62CC0', cx = w / 2, X = x => cx + x * w / 150, Y = y => y * h / 420;
  const d = 'M' + R.map(([x, y]) => X(x).toFixed(1) + ',' + Y(y).toFixed(1)).concat(R.slice().reverse().map(([x, y]) => (cx - x * w / 150).toFixed(1) + ',' + Y(y).toFixed(1))).join(' L') + 'Z';
  let r = `<ellipse cx="${cx}" cy="${Y(30)}" rx="${17 * w / 150}" ry="${22 * h / 420}" fill="none" stroke="${col}"/>`;
  for (const [y, hw] of [[80, 40], [100, 44], [120, 40], [140, 36], [165, 34], [190, 36], [215, 40], [250, 36], [290, 30], [330, 26], [370, 22]]) {
    const rx = hw * w / 150;
    r += y < 215 ? `<ellipse cx="${cx}" cy="${Y(y)}" rx="${rx}" ry="${rx * .22}" fill="none" stroke="${col}" stroke-width=".8" opacity=".75"/>` : [-1, 1].map(s => `<ellipse cx="${cx + s * rx * .5}" cy="${Y(y)}" rx="${rx * .48}" ry="${rx * .14}" fill="none" stroke="${col}" stroke-width=".8" opacity=".75"/>`).join('');
  }
  return `<svg viewBox="0 0 ${w} ${h}" aria-label="Wireframe figure"><path d="${d}" fill="none" stroke="${col}" stroke-width="1.4"/>${r}</svg>`;
}

/* ---------- sheets ---------- */
const sheet = html => { $('#sheetIn').innerHTML = html; $('#sheet').hidden = false; };
const close = () => { $('#sheet').hidden = true; $('#sheetIn').innerHTML = ''; };
let draft = null;
function pieceSheet(p, sec) {
  draft = p ? { ...p } : { sec: sec || 'closet', cat: 'tops', kind: 'sell' };
  const s = draft.sec;
  sheet(`<h2>// ${p ? 'edit piece' : s === 'wish' ? 'add to wishlist' : 'add a piece'}</h2>
    ${p && (p.photo || /^https:/.test(p.src || '')) ? `<div class="car2" id="car2"><div class="sl"><span class="chip2">no background</span><div class="prev" id="prev">${pic(draft)}</div></div><div class="sl"><span class="chip2">in situ</span><div class="prev situ"><img class="ph" id="situimg" src="${p.photo ? '/api/closet/situ/' + esc(p.photo.slice(2)) + '?v=' + Date.now() : esc(p.src)}" alt="${esc(p.name)} in situ" referrerpolicy="no-referrer"></div></div></div><div class="dots2" id="dots2"><i class="on"></i><i></i></div>`
      : `<div class="prev" id="prev">${draft.photo ? pic(draft) : draft._img ? `<img class="ph" src="${esc(draft._img)}" alt="">` : '<span class="sub">no photo yet</span>'}</div>`}
    ${p && (p.sec === 'closet' || p.sec === 'wish' || p.photo) ? `<div class="acts" style="margin-bottom:10px">${p.sec === 'closet' ? `<button class="sm" id="towash" type="button">${inWash(p.id) ? 'washed ✓' : 'put in the wash'}</button>` : ''}${p.sec === 'wish' ? `<button class="sm p" id="tobuy" type="button">+ add to closet</button>` : ''}${p.photo ? '<span class="pa" data-for="0"><button class="sm" id="recutnow" type="button">redo cut-out</button>' + (partsFor(p) ? '<button class="sm" id="isonow" type="button">keep just the piece</button>' : '') + '<button class="sm" id="kcnow" type="button">keep one colour</button><button class="sm" id="revert" type="button">use in situ for try on</button></span><span class="pa" data-for="1" hidden><button class="sm" id="situnew" type="button">change in situ photo</button></span>' : ''}</div><p class="sub" id="isomsg"></p>${p.photo || /^https:/.test(p.src || '') ? '<div id="earlier"></div>' : ''}` : ''}
    <label class="fld"><span>${s === 'wish' ? 'shop link' : 'link to the listing, or to the picture itself'}</span><input id="url" type="url" inputmode="url" placeholder="https://" value="${esc(draft.url || '')}"></label><button class="sm" id="readlink" type="button">use this link</button><p class="err" id="lerr"></p>${p && S.d.watch && S.d.watch[p.id] && S.d.watch[p.id].err ? '<p class="sub" style="margin:-4px 0 12px">This shop blocks automatic checks. Share it again from Safari to update its price and stock.</p>' : ''}
    <div class="acts" style="margin:0 0 12px"><label class="sm p" style="display:inline-flex;align-items:center">${draft.photo || draft._blob ? 'change photo' : '+ photo'}<input id="file" type="file" accept="image/*" hidden></label><button class="sm" id="paste" type="button">paste a cut-out</button>${s !== 'wish' ? '<button class="sm" id="desc" type="button">describe it</button>' : ''}</div>
    <div id="descp" hidden><label class="fld"><span>what is it?</span><textarea id="dtext" placeholder="black wool midi skirt, A-line, side slit, small gold button at the waist"></textarea></label>
      <div class="dk"><span>colour</span><span class="sub" id="dcolw"></span></div><div class="sws" id="dcol"></div>
      <div class="dk" id="dshph"><span>shape</span><span class="sub" id="dshpw"></span></div><div class="pills dsh" id="dshp"></div>
      <p class="dst sub"><span id="dstl"></span><button class="lnk" id="dstb" type="button">change</button></p><div id="dstp" hidden></div>
      <button class="sm p" id="dgo" type="button">make pictures</button>
      <div id="dweb" hidden><p class="k" style="margin:14px 0 0">// from the web</p><div class="opts web" id="drefs"></div></div>
      <p class="k" id="ddrawn" hidden style="margin:14px 0 0">// drawn</p><div class="opts" id="dopts"></div><p class="sub" id="dmsg" style="margin:-4px 0 12px"></p></div>
    <label class="chk" id="rmrow" ${draft._blob || draft._remote ? '' : 'hidden'}><input type="checkbox" id="rmbg" checked> take the background away</label>
    <label class="chk" id="isorow" ${draft._blob || draft._remote ? '' : 'hidden'}><input type="checkbox" id="iso" checked> just the piece, not the person wearing it</label>
    <p class="sub" id="liftnote" style="margin:-4px 0 12px">From a listing: paste its link above, or in Safari touch and hold the picture, tap Copy, then tap paste a cut-out. From your Photos: touch and hold the piece until it lifts, tap Copy, then paste a cut-out.</p>
    <label class="fld"><span>name</span><input id="name" value="${esc(draft.name || '')}" placeholder="cream knit"></label>
    <div class="two"><label class="fld"><span>category</span><select id="cat">${CATS.map(c => `<option${c === draft.cat ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    <label class="fld"><span>section</span><select id="sec">${SECS.filter(x => x[0] !== 'wash').map(([k, n]) => `<option value="${k}"${k === s ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="fld" id="layrow" ${draft.cat === 'outer' ? '' : 'hidden'}><span>layer</span><div class="seg lseg">${['light', 'heavy'].map(k => `<button type="button" data-lyr="${k}" class="${layerOf({ ...draft, cat: 'outer' }) === k ? 'on' : ''}">${k}</button>`).join('')}</div></div>
    <div id="outf" ${s === 'out' ? '' : 'hidden'}><div class="two"><label class="fld"><span>sell, donate or gift</span><select id="kind">${['sell', 'donate', 'gift'].map(k => `<option${k === (draft.kind || 'sell') ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
      <label class="fld"><span>size</span><input id="size" value="${esc(draft.size || '')}"></label></div></div>
    ${s === 'wish' ? `<label class="fld"><span>your size (stock alerts follow this size)</span><input id="wsize" value="${esc(draft.size || '')}" placeholder="M, 38, 27…" autocapitalize="characters"></label>` : ''}
    <div class="two"><label class="fld"><span>${s === 'wish' ? 'shop' : 'brand'}</span><input id="shop" value="${esc(draft.shop || '')}"></label><label class="fld"><span>price</span><input id="price" inputmode="decimal" value="${esc(draft.price || '')}"></label></div>
    <label class="fld"><span>note</span><textarea id="note" placeholder="${s === 'archive' ? 'why you’re keeping it' : s === 'out' ? 'description for the listing' : ''}">${esc(draft.note && !/^https:/.test(draft.note) ? draft.note : '')}</textarea></label>

    <button class="big p" id="savep" type="button">Save</button>
    ${p ? '<button class="big" id="delp" type="button">Delete piece</button><div id="delc"></div>' : ''}<p class="err" id="perr"></p>`);
  $('#sec').onchange = e => { $('#outf').hidden = e.target.value !== 'out'; };
  $('#file').onchange = e => e.target.files[0] && takePhoto(e.target.files[0]);
  $('#paste').onclick = pasteImage;
  if ($('#desc')) $('#desc').onclick = () => { $('#descp').hidden = !$('#descp').hidden; $('#liftnote').hidden = !$('#descp').hidden; if (!$('#descp').hidden) $('#dtext').focus(); };
  if ($('#dgo')) $('#dgo').onclick = describe;
  if ($('#dtext')) descWire();
  if ($('#readlink')) $('#readlink').onclick = async () => {
    const u = $('#url').value.trim(); $('#lerr').textContent = 'Reading…';
    try { const r = await post('link', { url: u }); if (r.error) throw new Error(r.error);
      if (r.title && !$('#name').value) $('#name').value = r.title; if (r.site && !$('#shop').value) $('#shop').value = r.site; if (r.price && !$('#price').value) $('#price').value = r.price;
      draft.url = r.url || draft.url || null;
      if (r.image) { draft._remote = r.image; delete draft._blob; draft.photo = null; if (draft.sec === 'wish') draft.note = r.image; $('#prev').innerHTML = `<img class="ph" src="${esc(r.image)}" alt="" referrerpolicy="no-referrer">`; $('#rmrow').hidden = false; $('#isorow').hidden = false; $('#lerr').textContent = 'Got the picture. It’s cut out when you save.'; }
      else $('#lerr').textContent = 'No picture on that page. Try the picture’s own link: in Safari, touch and hold it, then Copy Link… or Copy.';
    } catch (x) { $('#lerr').textContent = 'That shop blocked the app. In Safari, touch and hold the picture, tap Copy, then paste a cut-out here.'; if (draft.sec === 'wish') draft.url = u; }
  };
  const fresh = async msg => { $('#prev').innerHTML = `<img class="ph" src="/api/closet/photo/${esc(p.photo.slice(2))}?v=${Date.now()}" alt="">`; $('#isomsg').textContent = msg; await load(); draw(); };
  if ($('#car2')) { const c = $('#car2'); c.onscroll = () => { const i = Math.round(c.scrollLeft / c.clientWidth); $('#dots2').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i)); document.querySelectorAll('.pa').forEach(r => r.hidden = +r.dataset.for !== i); };
    $('#situimg').onerror = () => { if (p.src && $('#situimg').src !== p.src) $('#situimg').src = p.src; }; }
  /* earlier pictures (12/23, Ariana): the shop's own picture and the last pictures before each edit; tap one to bring it back */
  const earlier = async () => { const box = $('#earlier'); if (!box) return;
    let d; try { d = await api('pics/' + p.id); } catch (e) { return; }
    if (!d.shop && !d.list.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<p class="k" style="margin:4px 0 0">// earlier pictures</p><div class="hrow">${d.shop ? `<button class="hp shop" type="button" data-shop="1"><img src="/api/closet/pic/${esc(p.id)}/shop" alt="the shop's picture" onerror="this.src='${esc(d.src || '')}'" referrerpolicy="no-referrer"><span>shop picture</span></button>` : ''}${d.list.map(h => `<button class="hp" type="button" data-ts="${h.ts}"><img src="/api/closet/pic/${esc(p.id)}/${h.ts}" alt="" loading="lazy"><span>${esc(ago(h.ts))}</span></button>`).join('')}</div>${d.shop ? '<p class="sub" style="margin:2px 0 10px">The shop picture comes back cut out. <button class="lnk" id="shopraw" type="button">use it as the shop shows it</button></p>' : ''}`;
    const back = async (b, msg) => { $('#isomsg').textContent = 'Bringing it back…'; try { const r = await post('restore', b); if (r.cut) await ensureCut(r.key, r).catch(() => {}); p.photo = p.photo || r.key; await fresh(msg); earlier(); } catch (e) { $('#isomsg').textContent = 'Couldn’t: ' + (e.message || 'try again'); } };
    box.querySelectorAll('[data-ts]').forEach(b => b.onclick = () => back({ id: p.id, ts: +b.dataset.ts }, 'That picture is back. The one before it is kept here too.'));
    box.querySelectorAll('[data-shop]').forEach(b => b.onclick = () => back({ id: p.id, shop: true }, 'The shop picture is back, cut out.'));
    if ($('#shopraw')) $('#shopraw').onclick = () => back({ id: p.id, shop: true, cut: false }, 'The shop picture is back as the shop shows it.');
  }; earlier();
  if ($('#situnew')) $('#situnew').onclick = () => { $('#file').click(); $('#isomsg').textContent = 'Pick the new photo, then tap Save. It becomes the in situ picture, and the cut-out is made from it.'; };
  if ($('#revert')) $('#revert').onclick = async () => {
    $('#isomsg').textContent = 'Putting the original back…';
    try { await post('revert', { id: p.id }); await fresh('Try on now uses the in situ picture. Tap redo cut-out to go back.'); }
    catch (e) { $('#isomsg').textContent = 'No original was kept for this picture. Paste its link above and save to get it again.'; }
  };
  if ($('#recutnow')) $('#recutnow').onclick = async () => {
    $('#isomsg').textContent = 'Taking the background away…';
    try { const c = await post('recut', { key: p.photo }); await ensureCut(c.key, c); await fresh('Done.'); } catch (e) { $('#isomsg').textContent = 'Couldn’t do that just now. Try again.'; }
  };
  if ($('#isonow')) $('#isonow').onclick = async () => {
    const b = $('#isonow'); b.disabled = true;
    try { const ok = await isolate(p.photo, partsFor({ ...p, cat: $('#cat').value, name: $('#name').value }), t => $('#isomsg').textContent = t);
      $('#isomsg').textContent = ok ? 'Done. Only the piece is left.' : 'Couldn’t find it in this picture, so it stays as it was.';
      $('#prev').innerHTML = `<img class="ph" src="/api/closet/photo/${esc(p.photo.slice(2))}?v=${Date.now()}" alt="">`; await load(); draw();
    } catch (e) { $('#isomsg').textContent = 'The piece finder couldn’t load. Check your connection and try again.'; }
    b.disabled = false;
  };
  if ($('#kcnow')) $('#kcnow').onclick = () => keepColour(p);
  if ($('#tobuy')) $('#tobuy').onclick = () => buySheet(p);
  if ($('#towash')) $('#towash').onclick = async () => { const on = !inWash(p.id); await post('wash', { ids: [p.id], on }); await load(); close(); draw(); toast(on ? 'In the wash' : 'Clean'); };
  $('#savep').onclick = savePiece;
  $('#sheetIn').querySelectorAll('[data-lyr]').forEach(b => b.onclick = () => { $('#sheetIn').querySelectorAll('[data-lyr]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#cat').addEventListener('change', () => { $('#layrow').hidden = $('#cat').value !== 'outer'; if (!$('#layrow .on')) { const g = layerOf({ name: $('#name').value, cat: 'outer' }); $('#sheetIn').querySelector(`[data-lyr="${g}"]`).classList.add('on'); } });
  if ($('#delp')) $('#delp').onclick = () => { $('#delc').innerHTML = `<p class="sub" style="margin:10px 0 6px">Delete ${esc(p.name)} and its photo? This can’t be undone.</p><button class="big p" id="delok" type="button">Yes, delete it</button>`;
    $('#delok').onclick = async () => { await api('piece/' + p.id, { method: 'DELETE' }); await load(); close(); draw(); toast('Deleted'); }; };
}
async function pasteImage() {
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) { const t = it.types.find(x => x.startsWith('image/')); if (t) { await takePhoto(await it.getType(t)); draft._pasted = true; if ($('#isorow')) $('#isorow').hidden = true; return; } }
    toast('No picture on the clipboard yet');
  } catch (e) { toast('Paste didn’t work here. Save the cut-out to Photos, then use + photo.'); }
}
/* shrink the photo on the phone; keep transparency for cut-outs; note its main colour for the widget */
async function takePhoto(file) {
  const url = URL.createObjectURL(file), img = new Image(); img.src = url; await img.decode();
  const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
  const px = g.getImageData(0, 0, w, h).data; let a = 0, r = 0, gg = 0, b = 0, n = 0, clear = 0;
  for (let i = 0; i < px.length; i += 64) { if (px[i + 3] < 250) clear++; if (px[i + 3] > 200) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; } a++; }
  const alpha = clear / a > 0.02, type = alpha ? 'image/png' : 'image/jpeg';
  draft._blob = await new Promise(ok => c.toBlob(ok, type, 0.86)); draft._type = type;
  if (n) draft.color = '#' + [r, gg, b].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('');
  draft._img = c.toDataURL(type, 0.6); $('#prev').innerHTML = `<img class="ph" src="${draft._img}" alt="">`; delete draft._remote;
  draft._pasted = false; if ($('#rmrow')) { $('#rmrow').hidden = alpha; $('#isorow').hidden = false; }
}
async function savePiece() {
  const v = id => $('#' + id) ? $('#' + id).value.trim() : '';
  const name = v('name'); if (!name) { $('#perr').textContent = 'Give it a name.'; return; }
  $('#savep').disabled = true; $('#perr').textContent = 'Saving…';
  try {
    const sec = v('sec'), body = { id: draft.id, name, cat: v('cat'), sec, layer: v('cat') === 'outer' ? ($('#layrow .on') || {}).dataset?.lyr || null : null, kind: sec === 'out' ? v('kind') : null, size: (sec === 'wish' ? v('wsize') : v('size')) || null, shop: v('shop') || null, price: v('price') || null,
      note: v('note') || (draft.note && /^https:/.test(draft.note) ? draft.note : null), color: draft.color || null, url: draft.url || null, photo: draft.photo || null };
    const { id } = await post('piece', body);
    let got = null;
    const rm = $('#rmbg') ? $('#rmbg').checked : true, remote = draft._remote || (!body.photo && body.note && /^https:/.test(body.note) ? body.note : null);
    if (draft._blob) {
      const r = await api('photo/' + id, { method: 'PUT', body: draft._blob, headers: { 'content-type': draft._type, 'x-new': '1' } }); await post('piece', { ...body, id, photo: r.key }); got = r.key;
      if (rm && draft._type !== 'image/png') { $('#perr').textContent = 'Taking the background away…'; try { const c = await post('recut', { key: r.key }); await ensureCut(c.key, c); } catch (e) {} }
    } else if (!body.photo && remote) {   // a picture from a listing: keep it as a cut-out PNG of its own
      $('#perr').textContent = rm ? 'Cutting out the picture…' : 'Saving the picture…';
      try { const r = await post('cutout', { id, url: remote, keep: !rm }); if (rm) await ensureCut(r.key, r); await post('piece', { ...body, id, photo: r.key }); got = r.key; } catch (e) { $('#perr').textContent = 'Couldn’t fetch that picture. Copy it in Safari and paste it instead.'; }
    }
    const parts = partsFor(body);
    if (got && rm && parts && !draft._pasted && (!$('#iso') || $('#iso').checked))   // a pasted cut-out is already just the piece (Ariana 12/20)
      { $('#perr').textContent = 'Finding the ' + body.cat.replace(/s$/, '') + ' in the picture…'; await isolate(got, parts, t => $('#perr').textContent = t).catch(() => {}); }
    if (draft._gen) for (const k of draft._gen) if (k !== draft.photo) api('photo/' + k.slice(2), { method: 'DELETE' }).catch(() => {});
    if (sec === 'wish' && body.url) { $('#perr').textContent = 'Checking the price…'; await post('watch/' + id).catch(() => {}); }
    await load(); close(); draw(); toast('Saved');
  } catch (x) { $('#perr').textContent = 'Couldn’t save. Try again.'; $('#savep').disabled = false; }
}
/* describe it: colour, shape and style (12/21, Ariana). Colour and shape are read from her words (typos too) unless she taps one; her style presets apply to every drawing */
const DCOL = [['black', '#1E1E1C'], ['white', '#FBF8F1'], ['cream', '#EADFC8'], ['brown', '#6B4A33'], ['camel', '#B98A5A'], ['olive', '#5F7300'], ['navy', '#27314F'], ['grey', '#8A8D8F'], ['denim blue', '#5B7FA8'], ['red', '#A3262A'], ['pink', '#E7A3B8'], ['magenta', '#B8128F']];
const DCOLX = { beige: 'cream', ivory: 'cream', ecru: 'cream', tan: 'camel', chocolate: 'brown', khaki: 'olive', green: 'olive', gray: 'grey', charcoal: 'grey', blue: 'denim blue', indigo: 'navy', burgundy: 'red', maroon: 'red', fuchsia: 'magenta' };
const SHAPES = { bottoms: ['straight leg', 'wide leg', 'barrel leg', 'tapered', 'flared', 'skinny', 'A-line skirt', 'pencil skirt', 'slip skirt', 'pleated skirt'], tops: ['fitted', 'relaxed', 'boxy', 'cropped', 'oversized'], outer: ['tailored', 'boxy', 'oversized', 'cropped', 'longline', 'wrap'], dresses: ['slip', 'A-line', 'bodycon', 'shift', 'wrap', 'maxi'], shoes: ['loafer', 'boot', 'sneaker', 'heel', 'ballet flat', 'sandal'], bags: ['tote', 'shoulder bag', 'crossbody', 'clutch', 'bucket bag'], accessories: [] };
const CATW = [['bottoms', /\b(trousers?|pants|jeans|skirts?|shorts|leggings|chinos|slacks)\b/], ['dresses', /\b(dress|gown|jumpsuit)\b/], ['outer', /\b(coat|jacket|blazer|trench|parka|puffer|vest|gilet)\b/], ['shoes', /\b(shoes?|boots?|loafers?|sneakers?|heels?|sandals?|flats|mules?|clogs?|trainers)\b/], ['bags', /\b(bag|tote|clutch|purse|backpack)\b/], ['accessories', /\b(scarf|belt|hat|cap|glasses|sunglasses|earrings?|necklace|ring|bracelet|watch|gloves|socks)\b/], ['tops', /\b(tee|t-shirt|shirt|top|knit|sweater|jumper|blouse|tank|polo|hoodie|cardigan|turtleneck|camisole)\b/]];
const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, d = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return d + (a.length - i) + (b.length - j) <= 1; };
const DSTD = { view: 'front', shown: 'flat', lines: 'fine', wire: '#E62CC0', light: 'studio', check: true };
const dstyle = () => ({ ...DSTD, ...((S.d && S.d.prefs && S.d.prefs.dstyle) || {}) });
let dsel = { col: null, shp: null };
function guessWords(t) {
  t = t.toLowerCase(); const words = t.match(/[a-z]+/g) || [];
  const cat = (CATW.find(([, re]) => re.test(t)) || [])[0] || '';
  let col = ''; for (const w of words) { if (w.length < 3) continue; const hit = DCOL.find(([n]) => n === w || (w.length >= 4 && n.length >= 4 && near(w, n))) || (DCOLX[w] && DCOL.find(([n]) => n === DCOLX[w])); if (hit) { col = hit[0]; break; } }
  const shp = (SHAPES[cat] || []).find(x => t.includes(x.toLowerCase()) || t.includes(x.split(' ')[0].toLowerCase() + ' ')) || '';
  return { cat, col, shp };
}
function dstyleLine() { const d = dstyle(); return `// style · ${d.view} · ${d.shown === 'form' ? 'on a form' : 'flat'} · ${d.lines === 'shaded' ? 'shaded' : d.lines} lines · ${({ '#E62CC0': 'magenta', '#CFF002': 'chartreuse', '#5F7300': 'olive', '#262D14': 'ink' })[d.wire]}${d.check ? '' : ' · no check'}`; }
function dstyleHtml() { const d = dstyle(), row = (k, opts) => `<div class="pills dsr">${opts.map(([v, n]) => `<button type="button" class="pill${d[k] === v ? ' on' : ''}" data-ds="${k}" data-v="${v}">${n}</button>`).join('')}</div>`;
  return `<p class="dsl">view</p>${row('view', [['front', 'front'], ['back', 'back'], ['flat lay', 'flat lay']])}
    <p class="dsl">shown</p>${row('shown', [['flat', 'flat, on its own'], ['form', 'on a form']])}
    <p class="dsl">sketch lines</p>${row('lines', [['fine', 'fine'], ['bold', 'bold'], ['shaded', 'with shading']])}
    <p class="dsl">wireframe colour</p><div class="sws">${['#E62CC0', '#CFF002', '#5F7300', '#262D14'].map(c => `<button type="button" class="swc${d.wire === c ? ' on' : ''}" style="background:${c}" data-ds="wire" data-v="${c}" aria-label="wireframe colour ${c}"></button>`).join('')}</div>
    <p class="dsl">render light</p>${row('light', [['studio', 'soft studio'], ['daylight', 'warm daylight']])}
    <p class="dsl">check before showing</p>${row('check', [['true', 'on'], ['false', 'off']]).replace(/data-v="(true|false)"/g, 'data-v="$1"').replace(`pill" data-ds="check" data-v="${d.check}"`, `pill on" data-ds="check" data-v="${d.check}"`)}
    <p class="sub" style="margin:2px 0 0">Looks for one garment of the right type and colour, and marks drawings that might be off.</p><p class="sub" id="dsmsg" style="margin:4px 0 0"></p>`; }
function dstyleWire(root, after) {
  root.querySelectorAll('[data-ds]').forEach(b => b.onclick = async () => {
    const k = b.dataset.ds, v = k === 'check' ? b.dataset.v === 'true' : b.dataset.v, next = { ...dstyle(), [k]: v };
    root.querySelectorAll(`[data-ds="${k}"]`).forEach(x => x.classList.toggle('on', x === b));
    S.d.prefs = { ...(S.d.prefs || {}), dstyle: next }; after && after();
    try { const r = await post('prefs', { dstyle: next }); S.d.prefs = r.prefs; root.querySelector('#dsmsg') && (root.querySelector('#dsmsg').textContent = 'Saved.'); } catch (e) { root.querySelector('#dsmsg') && (root.querySelector('#dsmsg').textContent = 'Couldn’t save. Try again.'); }
  });
}
function descWire() {
  dsel = { col: null, shp: null };
  const paint = () => { const g = guessWords($('#dtext').value), cat = draft._catPicked ? $('#cat').value : (g.cat || $('#cat').value);
    $('#dcolw').innerHTML = dsel.col ? '' : g.col ? `from your words: <b>${esc(g.col)}</b>` : 'from your words';
    $('#dcol').innerHTML = `<button type="button" class="pill${dsel.col ? '' : ' on'}" data-col="">auto</button>` + DCOL.map(([n, h]) => `<button type="button" class="swc${dsel.col === n || (!dsel.col && g.col === n) ? ' on' : ''}${!dsel.col && g.col === n ? ' auto' : ''}" style="background:${h}" data-col="${n}" aria-label="${n}"></button>`).join('');
    const sh = SHAPES[cat] || []; $('#dshph').hidden = $('#dshp').hidden = !sh.length;
    $('#dshpw').innerHTML = dsel.shp ? '' : g.shp ? `from your words: <b>${esc(g.shp)}</b>` : 'from your words';
    $('#dshp').innerHTML = `<button type="button" class="pill${dsel.shp ? '' : ' on'}" data-shp="">auto</button>` + sh.map(x => `<button type="button" class="pill${dsel.shp === x ? ' on' : !dsel.shp && g.shp === x ? ' hint' : ''}" data-shp="${esc(x)}">${esc(x)}</button>`).join('');
    $('#dcol').querySelectorAll('[data-col]').forEach(b => b.onclick = () => { dsel.col = b.dataset.col || null; paint(); });
    $('#dshp').querySelectorAll('[data-shp]').forEach(b => b.onclick = () => { dsel.shp = b.dataset.shp || null; paint(); });
    $('#dstl').textContent = dstyleLine(); };
  let tm; $('#dtext').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(paint, 250); });
  $('#cat').addEventListener('change', () => { draft._catPicked = true; dsel.shp = null; paint(); });
  $('#dstb').onclick = () => { const P = $('#dstp'); P.hidden = !P.hidden; if (!P.hidden) { P.innerHTML = dstyleHtml(); dstyleWire(P, () => $('#dstl').textContent = dstyleLine()); } $('#dstb').textContent = P.hidden ? 'change' : 'done'; };
  paint();
}
/* what goes to the drawing: her picks win, then what spell read from her words (typos fixed), then the quick guess here */
function descPick(sp) { const g = guessWords($('#dtext').value);
  const cat = draft._catPicked ? $('#cat').value : (sp.cat || g.cat || $('#cat').value);
  return { text: $('#dtext').value.trim(), spec: sp.spec || $('#dtext').value.trim(), type: sp.type || '', cat, colour: dsel.col || sp.colour || g.col || '', shape: dsel.shp || sp.shape || g.shp || '' }; }
/* describe the item: one picture from her words in her last style (sketch, wireframe or render; the others on tap), cut out; she picks one */
async function describe() {
  const text = $('#dtext').value.trim(); if (!text) { $('#dmsg').textContent = 'Write what the piece is first.'; return; }
  const styles = ['sketch', 'wireframe', 'render'];
  $('#dgo').disabled = true; $('#dmsg').textContent = 'Drawing… about 10 seconds.'; $('#ddrawn').hidden = false;
  const pick = (b, key, html) => { document.querySelectorAll('#dopts .op, #drefs .op').forEach(x => x.classList.toggle('on', x === b)); draft.photo = key; delete draft._blob; draft._img = null;
    $('#prev').innerHTML = html; if (!$('#name').value) $('#name').value = text.split(',')[0].slice(0, 60); };
  // photos from the web, if the search key is set: tap one to cut it out and use it
  const web = post('refs', { text }).then(r => {
    if (!r.items || !r.items.length) { $('#dweb').hidden = !(r.error && r.error !== 'nokey'); if (r.error && r.error !== 'nokey') $('#drefs').innerHTML = '<p class="sub">Web search didn’t answer.</p>'; return; }
    $('#dweb').hidden = false;
    $('#drefs').innerHTML = r.items.map((it, i) => `<button class="op" type="button" data-ref="${i}"><span class="bx"><img class="ph" src="${esc(it.thumb)}" alt="${esc(it.title || '')}" referrerpolicy="no-referrer" loading="lazy"></span>${esc((it.site || '').replace(/^www\./, '').slice(0, 18))}</button>`).join('');
    $('#drefs').querySelectorAll('[data-ref]').forEach(b => b.onclick = async () => {
      const it = r.items[+b.dataset.ref]; if (b.dataset.key) return pick(b, b.dataset.key, b.querySelector('.bx').innerHTML);
      b.querySelector('.bx').innerHTML = '<span class="spin"></span>';
      try { let c; try { c = await post('cutout', { url: it.src }); } catch (e) { c = await post('cutout', { url: it.thumb }); }
        await ensureCut(c.key, c); draft._gen.push(c.key); b.dataset.key = c.key;
        b.querySelector('.bx').innerHTML = `<img class="ph" src="/api/closet/photo/${esc(c.key.slice(2))}?v=${Date.now()}" alt="${esc(it.title || '')}">`; pick(b, c.key, b.querySelector('.bx').innerHTML);
      } catch (e) { b.querySelector('.bx').innerHTML = '<span class="sub">couldn’t use it</span>'; }
    });
  }).catch(() => {});
  let sp = { spec: text }; try { sp = await post('spell', { text }); } catch (e) {}
  const g = descPick(sp); if (g.cat && !draft._catPicked && $('#cat')) { $('#cat').value = g.cat; draft.cat = g.cat; }
  /* lighter (12/21, Ariana): only one style is drawn per tap (the one she last chose, else render); the others draw when tapped */
  let first = 'render'; try { first = localStorage.getItem('advl-closet-dkind') || 'render'; } catch (e) {}
  if (!styles.includes(first)) first = 'render';
  $('#dopts').innerHTML = styles.map(st => `<button class="op" type="button" data-st="${st}"><span class="bx">${st === first ? '<span class="spin"></span>' : '<span class="sub">tap to draw</span>'}</span>${st}</button>`).join('');
  draft._gen = draft._gen || []; const why = []; let quota = 0;
  const drawOne = async st => {
    const b = $(`#dopts [data-st="${st}"]`); b.disabled = true; b.onclick = null; b.querySelector('.bx').innerHTML = '<span class="spin"></span>';
    try { const r = await post('describe', { ...g, style: st, dstyle: dstyle() }); await ensureCut(r.key, r); draft._gen.push(r.key);
      b.dataset.key = r.key; b.disabled = false; b.querySelector('.bx').innerHTML = `<img class="ph" src="/api/closet/photo/${esc(r.key.slice(2))}?v=${Date.now()}" alt="${st} of ${esc(text)}">`;
      b.insertAdjacentHTML('beforeend', r.checked === true ? '<span class="ck2">checked ✓</span>' : r.checked === false ? '<span class="ck2 no">might be off</span>' : '');
      b.onclick = () => { pick(b, r.key, b.querySelector('.bx').innerHTML); try { localStorage.setItem('advl-closet-dkind', st); } catch (e) {} };
      return true;
    } catch (e) { if (e.d && e.d.error === 'quota') quota = e.d.reset || 1; why.push(e.status ? e.status + ' ' + (e.message || '') + (e.d && e.d.detail ? ': ' + e.d.detail : '') : String(e.message || e));
      b.disabled = false; b.querySelector('.bx').innerHTML = '<span class="sub">didn’t work · tap to retry</span>'; b.onclick = () => drawOne(st).then(note); return false; }
  };
  const note = () => { const back = quota > 1 ? new Date(quota).toLocaleTimeString([], { hour: 'numeric', minute: new Date(quota).getMinutes() ? '2-digit' : undefined }) : '';
    $('#dmsg').textContent = $('#dopts [data-key]') ? 'Tap the one you want. It’s saved as a cut-out PNG. Tap another style to draw it too.'
      : quota ? 'Today’s drawings are used up. They come back' + (back ? ' at ' + back : ' tomorrow') + '.'
      : 'Couldn’t draw it right now. Try again in a minute.' + (why.length ? ' (' + why[why.length - 1] + ')' : ''); };
  styles.filter(st => st !== first).forEach(st => { $(`#dopts [data-st="${st}"]`).onclick = () => { $('#dmsg').textContent = 'Drawing…'; drawOne(st).then(note); }; });
  await drawOne(first);
  await web;
  $('#dgo').disabled = false; $('#dgo').textContent = 'make new ones';
  note();
}
function chooser(title, list, multi, done, current = []) {
  const sel = new Set(current);
  sheet(`<h2>// ${esc(title)}</h2>${list.length ? `<div class="pick">${list.map(p => `<button data-p="${p.id}" class="${sel.has(p.id) ? 'on' : ''}${p.sec === 'wish' ? ' w' : ''}">${p.sec === 'wish' ? '<i class="wt">wish</i>' : ''}${pic(p)}<span>${esc(p.name)}</span></button>`).join('')}</div>` : '<p class="soft" style="margin-bottom:12px">Nothing to pick from yet.</p>'}
    ${multi ? '<button class="big p" id="cdone">Done</button>' : '<button class="big" id="cnone">None</button>'}`);
  $('#sheetIn').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; if (!multi) { close(); done(id); return; } sel.has(id) ? sel.delete(id) : sel.add(id); b.classList.toggle('on'); });
  if (multi) $('#cdone').onclick = () => { close(); done([...sel]); }; else $('#cnone').onclick = () => { close(); done(null); };
}
/* invite codes, limits and closets (Ariana's settings only) */
async function invWire(act, b) {
  let d; try { d = act ? await post('invites/' + act, b || {}) : await api('invites'); } catch (e) { $('#invs').innerHTML = '<p class="sub">Couldn’t load the codes. Try again.</p>'; return; }
  const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  $('#invs').innerHTML = d.invites.length ? d.invites.map(x => `<div class="inv"><b>${esc(x.code)}</b><span class="tx">${x.closed ? `closed · ${esc(x.name || '')}` : x.used ? `used by <em>${esc(x.name || '')}</em> · ${day(x.usedAt)}` : x.revoked ? 'revoked' : 'not used yet'}</span>
    ${!x.used && !x.revoked ? `<button class="mini" data-icopy="${esc(x.code)}">copy</button><button class="mini" data-irev="${esc(x.code)}">revoke</button>` : x.used && !x.closed ? `<button class="mini" data-iclose="${esc(x.code)}">close closet</button>` : ''}</div>`).join('') : '<p class="sub">No codes yet.</p>';
  $('#lims').innerHTML = [['draw', 'pictures drawn'], ['cut', 'cut-outs']].map(([k, n]) => `<div class="lim"><span>${n}</span><span class="st"><button class="mini" data-lim="${k}" data-d="-5" aria-label="fewer ${n}">−</button><b>${d.limits[k]}</b><button class="mini" data-lim="${k}" data-d="5" aria-label="more ${n}">+</button></span></div>`).join('');
  $('#clos').textContent = `${d.closets} ${d.closets === 1 ? 'closet' : 'closets'} besides yours · today: ${d.today.draw} pictures drawn, ${d.today.cut} cut-outs`;
  $('#invs').querySelectorAll('[data-icopy]').forEach(x => x.onclick = async () => { try { await navigator.clipboard.writeText(x.dataset.icopy); toast('Copied'); } catch (e) { toast(x.dataset.icopy); } });
  $('#invs').querySelectorAll('[data-irev]').forEach(x => x.onclick = () => invWire('revoke', { code: x.dataset.irev }));
  $('#invs').querySelectorAll('[data-iclose]').forEach(x => x.onclick = () => { if (x.dataset.sure) return invWire('close', { code: x.dataset.iclose }); x.dataset.sure = 1; x.textContent = 'tap again: deletes their closet'; });
  $('#lims').querySelectorAll('[data-lim]').forEach(x => x.onclick = () => invWire('limits', { [x.dataset.lim]: d.limits[x.dataset.lim] + +x.dataset.d }));
  $('#invnew').onclick = () => invWire('new');
}
/* how to add pieces (12/21, Ariana asked for a ? beside ⋯; the wording is ours, for her to replace) */
function help() {
  const way = (t, sub, steps, open, more = '') => `<details class="hw"${open ? ' open' : ''}><summary><b>${t}</b><span class="sub">${sub}</span></summary><ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol>${more}</details>`;
  sheet(`<h2>// how to add pieces</h2>
    <p class="sub" style="margin-bottom:14px">Every way starts from <b>+ add photos</b> in my closet, or <b>+ paste a link from a shop</b> in the wishlist, except Share from Safari.</p>
    ${way('a photo', 'something you own', ['Tap <b>+ add photos</b>, then <b>+ photo</b>.', 'Take a picture or choose one from Photos.', 'Leave <b>take the background away</b> ticked. If you’re wearing it in the photo, leave <b>just the piece</b> ticked too.', 'Name it, pick a category and tap <b>Save</b>.'], true)}
    ${way('lift it from Photos', 'the cleanest cut-out', ['In Photos, touch and hold the piece until it lifts.', 'Tap <b>Copy</b>.', 'Back here, tap <b>+ add photos</b>, then <b>paste a cut-out</b>.', 'Name it and tap <b>Save</b>.'])}
    ${way('a shop link', 'a listing you have open', ['Copy the listing’s address.', 'In the add sheet, paste it under <b>link</b> and tap <b>use this link</b>.', 'The picture, name and price fill in. Wishlist pieces keep being checked for price drops and stock.', 'Tap <b>Save</b>.'])}
    ${way('a picture from a shop', 'when the link doesn’t bring one', ['In Safari, touch and hold the picture and tap <b>Copy</b>.', 'In the add sheet, tap <b>paste a cut-out</b>.', 'Paste the listing’s link too if you want price alerts.'])}
    ${way('Share from Safari', 'one tap from any shop', ['Once: copy the script below, open the <b>Shortcuts</b> app, make a new shortcut and add <b>Run JavaScript on Web Page</b>.', 'Paste the script into it, then in the shortcut’s details turn on <b>Show in Share Sheet</b> and name it “add to closet”.', 'Sign in to the closet in Safari once (not just the Home Screen app).', 'From then on, on any product page tap <b>Share</b>, then <b>add to closet</b>, and pick the picture you want.'], false, '<button class="sm" id="hcopy" type="button" style="margin:10px 0 0">copy the script</button>')}
    ${way('describe it', 'when there’s no picture', ['In the add sheet, tap <b>describe it</b> and write what it is, like “brown barrel leg trousers”.', 'Check the colour and shape it picked, or tap others.', 'Tap <b>make pictures</b> and choose the drawing you like.', 'Drawings are limited each day; when they run out, they come back later.'])}
    ${S.d && S.d.owner ? way('import your orders', 'from a file Claude makes', ['Ask Claude to make an import file from your Shop orders.', 'Settings ⋯ › <b>import pieces</b>, choose the file.', 'Tick what’s yours and tap <b>Add</b>.']) : ''}
    <p class="k" style="margin:16px 0 6px">// if a cut-out looks wrong</p>
    <p class="sub" style="margin-bottom:12px">Open the piece and tap <b>original picture</b>, <b>take the background away</b> or <b>keep just the piece</b>.</p>
    <button class="big" data-close>close</button>`);
  $('#hcopy').onclick = async () => { try { const t = await (await fetch('shortcut.txt')).text(); await navigator.clipboard.writeText(t); toast('Script copied'); } catch (e) { toast('Couldn’t copy. Open advl.studio/closet/shortcut.txt'); } };
}

function settings() {
  const pr = S.d.prefs || { morning: '08:00', morningOn: true, wishAt: 'now' };
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  sheet(`<h2>// settings</h2>
    <p class="k" style="margin-bottom:6px">// morning reminder</p>
    ${!standalone ? '<p class="sub" style="margin-bottom:12px">To get the morning “did you wear it?” reminder, add this app to your Home Screen first: tap Share in Safari, then Add to Home Screen, then open it from there.</p>'
      : `<p class="sub" style="margin-bottom:10px">${S.d.subs ? 'Reminders are on.' : 'Turn them on to get the check-in and wishlist alerts.'}</p><button class="big p" id="pushon">${S.d.subs ? 'Send a test' : 'Turn on reminders'}</button>${S.d.subs ? '<p class="sub" style="margin-top:10px">Nothing arrives? <button class="lnk" id="pushlater" type="button">send one in 15 seconds</button>, then close the app or lock your phone. Still nothing: <button class="lnk" id="pushre" type="button">sign this phone up again</button>.</p>' : ''}`}
    <p class="k" style="margin:18px 0 6px">// notification times</p>
    <div class="nt"><label class="chk" style="margin:0"><input type="checkbox" id="mon" ${pr.morningOn ? 'checked' : ''}> did you wear it?</label><input type="time" id="mtime" step="900" value="${pr.morning}" ${pr.morningOn ? '' : 'disabled'}></div>
    <p class="sub" style="margin:4px 0 12px">Asks about yesterday’s outfit at this time each day.</p>
    <div class="nt"><label class="chk" style="margin:0"><input type="checkbox" id="xon" ${pr.wxOn ? 'checked' : ''}> morning weather</label><input type="time" id="xtime" step="900" value="${pr.wx || '06:30'}" ${pr.wxOn ? '' : 'disabled'}></div>
    <p class="sub" style="margin:4px 0 12px">Now and later temperatures, wind chill, rain and what to layer. <button class="lnk" id="xtest" type="button">send one now</button></p>
    <div class="nt"><span>wishlist alerts</span><select id="wmode"><option value="now"${pr.wishAt === 'now' ? ' selected' : ''}>right away</option><option value="at"${pr.wishAt !== 'now' ? ' selected' : ''}>once a day at</option></select><input type="time" id="wtime" step="900" value="${pr.wishAt === 'now' ? '18:00' : pr.wishAt}" ${pr.wishAt === 'now' ? 'hidden' : ''}></div>
    <p class="sub" style="margin:4px 0 0" id="ntmsg">Price, sale and stock alerts. Times are rounded to the quarter hour.</p>
    ${S.d.owner ? `<p class="k" style="margin:18px 0 6px">// invite codes</p><p class="sub" style="margin-bottom:8px">Each code opens one new closet, once. Only you see this section.</p><div id="invs"><p class="sub">loading…</p></div>
    <button class="big p" id="invnew" style="margin-top:6px">+ new invite code</button>
    <p class="k" style="margin:18px 0 6px">// daily limit per closet</p><div id="lims"></div><p class="sub" style="margin:4px 0 0">Your own closet has no limit. When a friend reaches theirs, the app says so and it resets at midnight.</p>
    <p class="k" style="margin:18px 0 6px">// closets</p><p class="sub" id="clos"></p>` : `<p class="sub" style="margin:0 0 6px">Signed in as <b>${esc(S.d.name || '')}</b>.</p>`}
    ${S.d.owner ? '' : '<!--'}<p class="k" style="margin:18px 0 6px">// home screen widget</p>
    <label class="chk" style="margin:0"><input type="checkbox" id="feedon" ${pr.feed ? 'checked' : ''}> share with the widget</label>
    <p class="sub" style="margin:4px 0 0" id="fdmsg">Lets the Home Screen widget show today’s outfit and your wishlist prices, and tick “wearing it”. The widget can’t sign in, so while this is on anyone who has the widget’s web address can see those too. Your closet, photos and outfits stay private.</p>${S.d.owner ? '' : '-->'}
    <p class="k" style="margin:18px 0 6px">// describe it</p>
    <p class="sub" style="margin-bottom:6px">Every drawing follows these, so the closet matches.</p><div id="dsset">${dstyleHtml()}</div>
    <p class="k" style="margin:18px 0 6px">// your photo for try on</p>
    <p class="sub" style="margin-bottom:8px">A full-length photo of you, standing straight, arms a little out.</p>
    <label class="big" style="display:block;text-align:center">${S.d.me ? 'change photo' : '+ add your photo'}<input id="mefile" type="file" accept="image/*" hidden></label>
    <p class="k" style="margin:18px 0 6px">// import pieces</p>
    <p class="sub" style="margin-bottom:8px">Add pieces from an import file, like the one Claude made from your Shop orders.</p>
    <label class="big" style="display:block;text-align:center">choose import file<input id="impfile" type="file" accept=".json,application/json,text/plain" hidden></label>
    <button class="big" id="signout" style="margin-top:22px">Sign out</button>`);
  dstyleWire($('#dsset'));
  $('#impfile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { importSheet(JSON.parse(await f.text())); } catch (x) { toast('That file isn’t an import file'); } };
  if ($('#pushon')) $('#pushon').onclick = pushOn;
  const savePrefs = async () => {
    const wm = $('#wmode').value; $('#wtime').hidden = wm === 'now'; $('#mtime').disabled = !$('#mon').checked;
    $('#xtime').disabled = !$('#xon').checked;
    try { const r = await post('prefs', { wxOn: $('#xon').checked, wx: $('#xtime').value, morningOn: $('#mon').checked, morning: $('#mtime').value, wishAt: wm === 'now' ? 'now' : $('#wtime').value }); S.d.prefs = r.prefs; $('#ntmsg').textContent = 'Saved.'; }
    catch (e) { $('#ntmsg').textContent = 'Couldn’t save. Try again.'; }
  };
  if (S.d.owner) invWire();
  if ($('#feedon')) $('#feedon').onchange = async () => { try { const r = await post('prefs', { feed: $('#feedon').checked }); S.d.prefs = r.prefs; $('#fdmsg').textContent = r.prefs.feed ? 'On. The widget can show today’s outfit and wishlist.' : 'Off. The widget shows nothing.'; } catch (e) { $('#fdmsg').textContent = 'Couldn’t save. Try again.'; } };
  ['mon', 'mtime', 'wmode', 'wtime', 'xon', 'xtime'].forEach(id => $('#' + id) && ($('#' + id).onchange = savePrefs));
  if ($('#pushlater')) $('#pushlater').onclick = async () => { try { const r = await post('push/test', { delay: 1 }); toast(r.total ? 'Coming in 15 seconds. Close the app now.' : 'No device is signed up.'); } catch (e) { toast('Couldn’t send: ' + (e.message || 'try again')); } };
  if ($('#pushre')) $('#pushre').onclick = () => { S.d.subs = 0; pushOn(); };
  if ($('#xtest')) $('#xtest').onclick = async () => { try { const r = await post('wx/test'); toast(pushMsg(r, 'Weather sent')); } catch (e) { toast('Couldn’t get the weather: ' + (e.message || 'try again')); } };
  $('#mefile').onchange = async e => { const f = e.target.files[0]; if (!f) return; draft = {}; await takePhotoTo(f); };
  $('#signout').onclick = async () => { await post('logout'); close(); gate('login'); };
}
/* import pieces from a file (a list of name, category, shop, price, size and picture link); she ticks what's hers */
function importSheet(d) {
  const wish = d && d.sec === 'wish', where = wish ? 'wishlist' : 'closet';   // a file with sec: 'wish' (e.g. her Shop likes) lands in the wishlist, pictures kept as the shop's
  const items = (d && d.items || []).filter(x => x && x.name), have = new Map(S.d.pieces.map(p => [String(p.name).toLowerCase(), p]));
  items.forEach(x => { x._have = have.get(String(x.name).toLowerCase()) || null; });
  if (!items.length) { toast('Nothing to import in that file'); return; }
  sheet(`<h2>// import · ${items.length} pieces</h2><p class="sub" style="margin-bottom:10px">${d.source ? esc(d.source) + '. ' : ''}${wish ? 'Untick anything you don’t want. Links are watched for price drops and stock.' : 'Untick anything that isn’t yours. Pictures are cut out as they’re added.'}</p>
    <div class="imp">${items.map((x, i) => `<label class="ir"><input type="checkbox" data-i="${i}" ${x._have ? 'disabled' : x.on === false ? '' : 'checked'}><span class="ar">${x.image ? `<img class="ph" src="${esc(x.image)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ''}</span>
      <span class="tx"><b>${esc(x.name)}</b><span class="sub">${x._have ? 'already in your ' + where : esc([x.shop, x.size && 'size ' + x.size, x.price && priceText(x.price)].filter(Boolean).join(' · '))}</span>
      <select data-c="${i}">${CATS.map(c => `<option${c === x.cat ? ' selected' : ''}>${c}</option>`).join('')}</select></span></label>`).join('')}</div>
    <button class="big p" id="impgo">Add to my ${where}</button><p class="err" id="imperr"></p>`);
  const relink = items.some(x => x._have && ((x.image && !x._have.src) || (x.url && !x._have.url)));
  const count = () => { const n = $('#sheetIn').querySelectorAll('[data-i]:checked').length; $('#impgo').textContent = n ? `Add ${n} to my ${where}` : relink ? 'Add their links and original pictures' : 'Nothing to add'; $('#impgo').disabled = !n && !relink; };
  $('#sheetIn').querySelectorAll('[data-i]').forEach(c => c.onchange = count); count();
  $('#impgo').onclick = async () => {
    const pick = [...$('#sheetIn').querySelectorAll('[data-i]:checked')].map(c => ({ ...items[+c.dataset.i], cat: $(`[data-c="${c.dataset.i}"]`).value }));
    $('#impgo').disabled = true; let done = 0, nopic = 0;
    for (const x of items) if (x._have && ((x.image && !x._have.src) || (x.url && !x._have.url))) await post('piece', { ...x._have, src: x._have.src || x.image || null, url: x._have.url || x.url || null }).catch(() => {});   // pieces already here learn their link and where their picture came from
    for (const x of pick) {
      $('#impgo').textContent = `Adding ${done + 1} of ${pick.length}…`;
      try {
        const body = { name: String(x.name).slice(0, 120), cat: CATS.includes(x.cat) ? x.cat : 'tops', sec: wish ? 'wish' : 'closet', url: x.url || null, shop: x.shop || null, price: x.price || null, size: x.size || null, layer: x.layer === 'heavy' || x.layer === 'light' ? x.layer : null, note: x.bought ? 'bought ' + x.bought : null };
        const { id } = await post('piece', body);
        if (x.image) try { const r = await post('cutout', { id, url: x.image }); await ensureCut(r.key, r); await post('piece', { ...body, id, photo: r.key });
          const parts = !wish && partsFor(body); if (parts) await isolate(r.key, parts, t => $('#impgo').textContent = `${done + 1} of ${pick.length}: ${t}`).catch(() => {});
        } catch (e) { nopic++; }
        done++;
      } catch (e) {}
    }
    await load(); close(); S.tab = 'closet'; S.sec = wish ? 'wish' : 'closet'; S.cat = 'all'; draw();
    toast(pick.length ? `${done} added${nopic ? ` · ${nopic} without a picture` : ''}` : 'Links and original pictures added');
  };
}
async function takePhotoTo(f) {
  const tmp = document.createElement('div'); tmp.id = 'prev'; tmp.hidden = true; document.body.appendChild(tmp);
  await takePhoto(f); tmp.remove();
  const r = await api('photo/me-' + Date.now().toString(36), { method: 'PUT', body: draft._blob, headers: { 'content-type': draft._type } });
  await post('me-photo', { key: r.key }); await load(); close(); S.tab = 'try on'; S.mode = 'photo'; draw(); toast('Your photo is in try on');
}
/* what happened to a test notification, in words (12/23: the morning weather wasn't arriving) */
const pushMsg = (r, ok) => r.sent ? ok + (r.total > 1 ? ` to ${r.sent} of ${r.total} devices` : '') : !r.total ? 'No device is signed up. Settings ⋯ › Turn on reminders.' : 'Not sent: ' + ((r.fails || [])[0] ? `${r.fails[0].why || 'error'}${r.fails[0].s ? ' (' + r.fails[0].s + ')' : ''}` : 'unknown') + '. Tap Turn on reminders again.';
async function pushOn() {
  try {
    if (S.d.subs) { const r = await post('push/test'); toast(pushMsg(r, 'Test sent')); if (r.sent) return; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast('This phone can’t get reminders here'); return; }
    if (await Notification.requestPermission() !== 'granted') { toast('Notifications are off for this app'); return; }
    const reg = await navigator.serviceWorker.ready, { key } = await api('push/key');
    const k = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)), c => c.charCodeAt(0));
    const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe().catch(() => {});   // start fresh: a stale sign-up is the usual reason nothing arrives
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
    await post('push/sub', { sub: sub.toJSON() }); const t = await post('push/test'); await load(); close(); toast(t.sent ? 'Reminders are on. A test is on its way.' : pushMsg(t, ''));
  } catch (e) { toast('Couldn’t turn reminders on: ' + (e.message || 'try again')); }
}
function listing(p) {
  return [p.name, p.note, p.size ? 'Size: ' + p.size : '', p.price ? 'Price: ' + priceText(p.price) : ''].filter(Boolean).join('\n');
}

/* ---------- weather: the coldest feels-like of each day at home ---------- */
async function weather() {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${HOME.lat}&longitude=${HOME.lon}&daily=apparent_temperature_min&temperature_unit=fahrenheit&timezone=America%2FLos_Angeles&forecast_days=14`);
    const d = await r.json(); d.daily.time.forEach((t, i) => { S.wx[t] = Math.round(d.daily.apparent_temperature_min[i]); });
    if (S.tab === 'plan' || S.tab === 'try on') draw();
  } catch (e) {}
}

/* ---------- try on: drag to move a piece, pinch to size it, twist to turn it (saved with the outfit) ---------- */
/* layer order (12/21, Ariana): each piece's place front to back is saved with the outfit as fit.z; until she moves one, bottoms sit under shoes, then top, coat, bag, accessories */
const ZDEF = { bottom: 1, shoes: 2, top: 3, coat: 4, bag: 5 };
const zOf = id => { const f = S.fit[id]; if (f && f.z != null) return f.z; const slot = Object.keys(S.wear).find(k => wl(k).includes(id)); return slot ? ZDEF[slot] || 3 : 6 + Math.max(0, S.acc.indexOf(id)); };
const fitT = f => f ? `translate(calc(-50% + ${(f.x * 100).toFixed(2)}cqw), ${(f.y * 100).toFixed(2)}cqh) rotate(${f.r}deg) scale(${f.s})` : 'translateX(-50%)';
const G = { pts: new Map(), el: null, id: null, start: null };
document.addEventListener('pointerdown', e => {
  const doll = e.target.closest('#doll'); if (!doll) return;
  const lay = e.target.closest('[data-lay]');
  if (!G.el && !lay) return;
  if (!G.el) { G.el = lay; G.id = lay.dataset.lay; G.el.classList.add('sel'); G.tap = S.cur !== G.id; S.cur = G.id; }
  G.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { doll.setPointerCapture(e.pointerId); } catch (x) {}
  G.start = { f: { x: 0, y: 0, s: 1, r: 0, ...(S.fit[G.id] || {}) }, pts: new Map([...G.pts].map(([k, v]) => [k, { ...v }])), W: doll.clientWidth, H: doll.clientHeight };
  e.preventDefault();
});
document.addEventListener('pointermove', e => {
  if (!G.el || !G.pts.has(e.pointerId)) return;
  G.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const a = [...G.start.pts.values()], b = [...G.pts.values()], f = { ...G.start.f };
  const mid = q => ({ x: q.reduce((n, p) => n + p.x, 0) / q.length, y: q.reduce((n, p) => n + p.y, 0) / q.length });
  if (a.length !== b.length) return;
  const m0 = mid(a), m1 = mid(b); f.x += (m1.x - m0.x) / G.start.W; f.y += (m1.y - m0.y) / G.start.H;
  if (a.length >= 2) {
    const d0 = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y), d1 = Math.hypot(b[1].x - b[0].x, b[1].y - b[0].y);
    if (d0 > 8) f.s = Math.min(4, Math.max(.25, f.s * d1 / d0));
    f.r += (Math.atan2(b[1].y - b[0].y, b[1].x - b[0].x) - Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x)) * 180 / Math.PI;
  }
  G.cur = f; G.el.style.transform = fitT(f);
});
const lift = e => {
  if (!G.el || !G.pts.has(e.pointerId)) return;
  if (G.cur) S.fit[G.id] = G.cur;
  G.pts.delete(e.pointerId);
  if (G.pts.size) { G.start = { f: { ...S.fit[G.id] }, pts: new Map([...G.pts].map(([k, v]) => [k, { ...v }])), W: G.start.W, H: G.start.H }; G.cur = null; return; }
  G.el.classList.remove('sel'); const moved = !!G.cur; G.el = null; G.cur = null;
  if (moved && !document.querySelector('[data-refit]') || G.tap || !document.querySelector('.zr')) draw(); G.tap = false;
};
document.addEventListener('pointerup', lift); document.addEventListener('pointercancel', lift);

/* ---------- taps ---------- */
document.addEventListener('click', async e => {
  if (e.target.closest('[data-close]')) return close();
  const b = e.target.closest('button'); if (!b || b.closest('#sheetIn') && !b.dataset.tab) return;
  const d = b.dataset;
  if (b.id === 'more') return settings();
  if (b.id === 'help') return help();
  if (d.tab) { S.tab = d.tab; window.scrollTo(0, 0); return draw(); }
  if (d.sec) { S.sec = d.sec; S.cat = 'all'; return draw(); }
  if (d.cat) { S.cat = d.cat; return draw(); }
  if (d.out) { S.out = d.out; return draw(); }
  if (d.mode) { if (d.mode === 'photo' && !S.d.me) { toast('Add your photo in settings ⋯'); return; } S.mode = d.mode; return draw(); }
  if (d.add) return pieceSheet(null, d.add);
  if (d.piece) return pieceSheet(P(d.piece));
  if (d.buy) return buySheet(P(d.buy));
  if (d.move) { const p = P(d.move); await post('piece', { ...p, sec: d.to }); await load(); draw(); return toast(p.name + ' is back in your closet'); }
  if (d.copy) { const t = listing(P(d.copy)); try { await navigator.clipboard.writeText(t); toast('Listing copied'); } catch (x) { toast('Couldn’t copy'); } return; }
  if (d.clean) { await post('wash', d.clean === 'all' ? { all: true } : { ids: [d.clean], on: false }); await load(); draw(); return toast(d.clean === 'all' ? 'All clean' : 'Clean'); }
  if (d.feel != null) { await post('feel', { day: dayStr(-1), v: +d.feel }); await load(); draw(); return toast(+d.feel ? 'Noted' : 'Skipped'); }
  if (d.wore) {
    const y = dayStr(-1), pl = S.d.plan.find(x => x.day === y), o = pl && S.d.outfits.find(x => x.id === pl.outfit);
    if (d.wore === 'yes') { await post('wore', { day: y, outfit: o.id, how: 'yes', pieces: o.pieces.filter(id => P(id) && P(id).sec === 'closet') }); await load(); draw(); return toast('On the wash list'); }
    if (d.wore === 'no') { await post('wore', { day: y, outfit: o ? o.id : null, how: 'no', pieces: [] }); await load(); return draw(); }
    return chooser('what did you wear?', S.d.pieces.filter(p => p.sec === 'closet'), true, async ids => { await post('wore', { day: y, outfit: o ? o.id : null, how: 'other', pieces: ids }); await load(); draw(); toast('On the wash list'); });
  }
  if (d.slot) {
    if (d.slot === 'accessories') {
      const list = S.d.pieces.filter(p => (p.sec === 'closet' || p.sec === 'wish') && p.cat === 'accessories').sort((a, b) => (a.sec === 'wish') - (b.sec === 'wish'));
      return chooser('choose accessories', list, true, ids => { for (const id of S.acc) if (!ids.includes(id)) delete S.fit[id]; S.acc = ids; draw(); }, S.acc);
    }
    const s = d.slot, list = S.d.pieces.filter(p => (p.sec === 'closet' || p.sec === 'wish') && SLOT[p.cat] === s).sort((a, b) => (a.sec === 'wish') - (b.sec === 'wish'));
    const pl = { coat: 'coats', top: 'tops', bottom: 'bottoms', shoes: 'shoes', bag: 'bags' }[s] || s, was = wl(s);
    return chooser('choose ' + pl, list, true, ids => { for (const id of was) if (!ids.includes(id)) delete S.fit[id];
      const keep = was.filter(id => ids.includes(id)), add = ids.filter(id => !was.includes(id)), all = [...keep, ...add];   // newly picked go in front
      if (all.length) S.wear[s] = all; else delete S.wear[s]; draw(); }, was);
  }
  if ('save' in d) {
    const ids = worn(); if (!ids.length) return toast('Add a piece first');
    const cur = S.fitId && S.d.outfits.find(o => o.id === S.fitId), fit = Object.fromEntries(ids.filter(id => S.fit[id]).map(id => [id, S.fit[id]]));
    // a saved outfit is kept until it is deleted (Ariana 12/22): saving from an outfit you opened makes a new one;
    // replacing the original is a separate, deliberate step that asks twice
    sheet(`<h2>// save outfit</h2><label class="fld"><span>name</span><input id="oname" placeholder="Office, cold" value="${esc(cur ? cur.name + ' 2' : '')}"></label>
      <button class="big p" id="osave">${cur ? 'Save as a new outfit' : 'Save'}</button>
      ${cur ? `<p class="sub" style="margin:4px 0 8px">“${esc(cur.name)}” stays as it is.</p><button class="big" id="oupd">Replace “${esc(cur.name)}” instead</button>` : ''}`);
    $('#oname').focus();
    const save = async id => { const r = await post('outfit', { id, name: $('#oname').value.trim() || 'Outfit', pieces: ids, fit }); S.fitId = r.id; await load(); close(); toast(id ? 'Outfit replaced' : 'Saved to outfits'); };
    $('#osave').onclick = () => save(null);
    if ($('#oupd')) { let armed = 0; $('#oupd').onclick = () => {
      if (Date.now() - armed < 5000) return save(cur.id);
      armed = Date.now(); $('#oupd').textContent = `Tap again to replace “${cur.name}”`; $('#oupd').classList.add('warnb');
      setTimeout(() => { if ($('#oupd') && Date.now() - armed >= 5000) { $('#oupd').textContent = `Replace “${cur.name}” instead`; $('#oupd').classList.remove('warnb'); } }, 5100); }; }
    return;
  }
  if ('refit' in d) { S.fit = {}; return draw(); }
  if (d.z && S.cur) { const ids = worn().filter(id => P(id)).sort((a, b) => zOf(a) - zOf(b)).filter(id => id !== S.cur);
    (d.z === 'front' ? [...ids, S.cur] : [S.cur, ...ids]).forEach((id, i) => { S.fit[id] = { x: 0, y: 0, s: 1, r: 0, ...(S.fit[id] || {}), z: i + 1 }; }); return draw(); }
  if ('planfit' in d) { S.tab = 'plan'; draw(); return toast('Save the outfit, then pick a day'); }
  if (d.fit) {
    const o = S.d.outfits.find(x => x.id === d.fit);
    sheet(`<h2>// ${esc(o.name)}</h2><div class="pick">${o.pieces.map(id => P(id) ? `<button disabled>${pic(P(id))}<span>${esc(P(id).name)}</span></button>` : '').join('')}</div>
      <button class="big p" id="otry">Try it on</button><button class="big" id="odel">Delete outfit</button>`);
    $('#otry').onclick = () => { S.wear = {}; S.acc = []; S.fit = { ...(o.fit || {}) }; S.fitId = o.id; o.pieces.forEach(id => { const p = P(id); if (p && SLOT[p.cat]) (S.wear[SLOT[p.cat]] = wl(SLOT[p.cat])).push(id); else if (p && p.cat === 'accessories') S.acc.push(id); }); close(); S.tab = 'try on'; draw(); };
    let armed = 0;   // deleting asks twice too
    $('#odel').onclick = async () => { if (Date.now() - armed > 5000) { armed = Date.now(); $('#odel').textContent = 'Tap again to delete this outfit'; $('#odel').classList.add('warnb'); return; }
      await api('outfit/' + o.id, { method: 'DELETE' }); await load(); close(); draw(); toast('Outfit deleted'); };
    return;
  }
  if (d.day) {
    const ds = d.day;
    sheet(`<h2>// ${esc(dayOf(ds).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }))}</h2>
      ${S.d.outfits.length ? `<div class="og" style="padding:0;margin-bottom:12px">${S.d.outfits.map(o => `<button class="oc" data-pick="${o.id}" style="min-height:150px"><span class="mini">${o.pieces.map(id => pic(P(id))).join('')}</span><b>${esc(o.name)}</b></button>`).join('')}</div>` : '<p class="soft" style="margin-bottom:12px">Save an outfit in try on first.</p>'}
      <button class="big" id="pclear">Clear this day</button>`);
    $('#sheetIn').querySelectorAll('[data-pick]').forEach(x => x.onclick = async () => { await post('plan', { day: ds, outfit: x.dataset.pick }); await load(); close(); draw(); });
    $('#pclear').onclick = async () => { await post('plan', { day: ds, outfit: null }); await load(); close(); draw(); };
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
window.addEventListener('hashchange', () => S.d && route());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
boot();
})();
