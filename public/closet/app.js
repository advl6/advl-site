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
  if (!r.ok) { const e = new Error(d.error || 'error'); e.d = d; e.status = r.status; throw e; }
  return d;
}
const post = (p, json) => api(p, { method: 'POST', json });

/* ---------- vocabulary ---------- */
const CATS = ['tops', 'bottoms', 'outer', 'dresses', 'shoes', 'bags', 'accessories'];
const SECS = [['closet', 'my closet'], ['wish', 'wishlist'], ['out', 'on its way out'], ['wash', 'wash list'], ['archive', 'archive']];
const SLOT = { outer: 'coat', tops: 'top', dresses: 'top', bottoms: 'bottom', shoes: 'shoes', bags: 'bag' };
const HOME = { lat: 37.79, lon: -122.42 };  // Hyde & Post, for the feels-like in plan

const S = { tab: 'closet', sec: 'closet', cat: 'all', out: 'sell', mode: 'wire', wear: {}, d: null, wx: {} };
const P = id => S.d.pieces.find(p => p.id === id);
const pic = (p, cls = 'ph') => p && p.photo ? `<img class="${cls}" src="/api/closet/photo/${esc(p.photo.slice(2))}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : `<span class="sw" style="background:${esc(p && p.color || '#E0D3BA')}" aria-label="${esc(p ? p.name : '')}"></span>`;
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
  $('#tabs').hidden = true; $('#more').hidden = true; $('#title').textContent = '// closet';
  const setup = kind === 'setup';
  main.innerHTML = `<form class="gate" id="gate" autocomplete="on"><h1>advl closet</h1>
    <p>${setup ? 'First time here: enter the setup code from our chat, then choose a passphrase. Your phone can save it, so you only type it once.' : 'Sign in with your passphrase.'}</p>
    <input type="text" name="username" value="advl closet" autocomplete="username" hidden>
    ${setup ? '<label class="fld"><span>setup code</span><input id="code" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>' : ''}
    <label class="fld"><span>passphrase${setup ? ' (10 characters or more)' : ''}</span><input id="pass" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="${setup ? 10 : 1}"></label>
    ${setup ? '<label class="fld"><span>again</span><input id="pass2" type="password" autocomplete="new-password" required></label>' : ''}
    <button class="big p" type="submit">${setup ? 'Set up my closet' : 'Sign in'}</button><p class="err" id="err"></p></form>`;
  $('#gate').addEventListener('submit', async e => {
    e.preventDefault(); const err = $('#err'); err.textContent = '';
    try {
      if (setup) { if ($('#pass').value !== $('#pass2').value) { err.textContent = 'The two passphrases don’t match.'; return; } await post('setup', { code: $('#code').value, pass: $('#pass').value }); }
      else await post('login', { pass: $('#pass').value });
      $('#tabs').hidden = false; $('#more').hidden = false; await load(); route(); weather();
    } catch (x) { err.textContent = { code: 'That setup code isn’t right.', pass: 'That passphrase isn’t right.', wait: 'Too many tries. Wait 15 minutes, then try again.', short: 'Use 10 characters or more.', done: 'Already set up. Reload to sign in.' }[x.message] || 'Something went wrong. Try again.'; }
  });
}
async function load() { S.d = await api('all'); $('#tabs').hidden = false; $('#more').hidden = false; }

/* ---------- screens ---------- */
function route() {
  const h = location.hash.slice(1);
  if (h === 'wash') { S.tab = 'closet'; S.sec = 'wash'; history.replaceState(null, '', location.pathname); }
  draw();
}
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
      h += list.length ? `<div class="grid">${list.map(p => `<button class="cell" data-piece="${p.id}">${inWash(p.id) ? drop : ''}<span class="art">${pic(p)}</span><span class="nm">${esc(p.name)}</span></button>`).join('')}</div>`
        : `<div class="empty"><b>${S.cat === 'all' ? 'Your closet is empty' : 'No ' + S.cat + ' yet'}</b>Add your first piece with + add photos.</div>`;
      h += `<button class="fab" data-add="closet">+ add photos</button>`;
    } else if (S.sec === 'wish') {
      const list = all.filter(p => p.sec === 'wish');
      h += `<button class="card" data-add="wish" style="justify-content:center;border:1.5px dashed var(--acc);color:var(--acc);font-weight:600">+ paste a link from a shop</button>`;
      h += list.map(p => `<button class="card" data-piece="${p.id}"><span class="ar">${p.url && p.photo == null && p.note && /^https:/.test(p.note) ? `<img class="ph" src="${esc(p.note)}" alt="">` : pic(p)}</span><span class="tx"><b>${esc(p.name)}</b><span class="sub">${esc([p.shop, p.price].filter(Boolean).join(' · '))}</span></span></button>`).join('') || '<p class="pad soft">Nothing on your wishlist yet.</p>';
    } else if (S.sec === 'out') {
      const list = all.filter(p => p.sec === 'out'), n = k => list.filter(p => (p.kind || 'donate') === k).length;
      h += `<div class="seg">${['sell', 'donate', 'gift'].map(k => `<button class="${k === S.out ? 'on' : ''}" data-out="${k}">${k} · ${n(k)}</button>`).join('')}</div>`;
      const ls = list.filter(p => (p.kind || 'donate') === S.out);
      h += ls.map(p => `<div class="card"><span class="ar">${pic(p)}</span><span class="tx"><b>${esc(p.name)}</b><span class="sub">${esc([p.price, p.size].filter(Boolean).join(' · ') || S.out)}</span>
        <span class="acts">${S.out === 'sell' ? `<button class="sm p" data-copy="${p.id}">copy listing</button><a class="sm" href="https://www.depop.com/" target="_blank" rel="noopener">open Depop ↗</a>` : ''}<button class="sm" data-piece="${p.id}">edit</button><button class="sm" data-move="${p.id}" data-to="closet">keep it</button></span></span></div>`).join('')
        || `<p class="pad soft">Nothing to ${S.out} yet. Open a piece in your closet and move it here.</p>`;
    } else if (S.sec === 'wash') {
      h += morningCard();
      const ws = S.d.wash.map(w => ({ w, p: P(w.id) })).filter(x => x.p);
      h += `<p class="cnt"><span>in the wash · ${ws.length}</span>${ws.length ? '<button class="lnk" data-clean="all">all clean ✓</button>' : ''}</p>`;
      h += ws.length ? ws.map(({ w, p }) => `<div class="row"><span class="ar">${pic(p)}</span><span class="tx"><b>${esc(p.name)}</b><br><span class="sub">worn ${esc(new Date(w.since + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))}</span></span><button class="sm" data-clean="${p.id}">washed ✓</button></div>`).join('')
        : '<p class="pad soft">Everything is clean.</p>';
    } else {
      const list = all.filter(p => p.sec === 'archive');
      h += list.length ? `<div class="og">${list.map(p => `<button class="oc" data-piece="${p.id}"><span class="mini">${pic(p)}</span><b>${esc(p.name)}</b><span class="sub">${esc(p.note || '')}</span></button>`).join('')}</div>` : '<p class="pad soft">Nothing archived yet. Open a piece and move it to the archive, with a note on why you’re keeping it.</p>';
    }
    return h;
  },
  'try on'() {
    const slots = ['coat', 'top', 'bottom', 'shoes', 'bag'], pos = { coat: [14, 66, 46], top: [16, 50, 34], bottom: [42, 42, 40], shoes: [86, 34, 12], bag: [44, 24, 18] };
    const lay = s => { const p = P(S.wear[s]); if (!p) return ''; const [top, w, hgt] = pos[s], dress = s === 'top' && p.cat === 'dresses';
      return `<div class="lay" style="top:${top}%;width:${dress ? 56 : w}%;height:${dress ? 62 : hgt}%;${s === 'bag' ? 'left:78%' : ''}">${pic(p)}</div>`; };
    const body = S.mode === 'photo' && S.d.me ? `<img src="/api/closet/photo/${esc(S.d.me.slice(2))}" alt="your photo">` : doll();
    const order = ['bottom', 'shoes', 'top', 'coat', 'bag'];
    const feels = S.wx[dayStr(0)];
    return `<div class="tz"><div class="seg" style="padding:0;width:180px">${['wire', 'photo'].map(m => `<button class="${m === S.mode ? 'on' : ''}" data-mode="${m}">${m}</button>`).join('')}</div><span class="sub">tap a layer to swap</span></div>
      <div class="stage"><div class="doll"><div class="base">${body}</div>${order.map(lay).join('')}</div>
      <div class="rail">${slots.map(s => `<button class="rl" data-slot="${s}" aria-label="Choose ${s}">${S.wear[s] && P(S.wear[s]) ? pic(P(S.wear[s])) : '<span class="sub">+</span>'}<small>${s}</small></button>`).join('')}</div></div>
      ${feels != null ? `<div class="wx"><b>feels ${feels}°</b> at its coldest today · ${S.wear.coat ? 'coat on ✓' : feels < 52 ? 'add a coat' : 'no coat needed'}</div>` : ''}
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
      const cold = o && f != null && f < 50 && !o.pieces.some(id => P(id) && P(id).cat === 'outer');
      h += `<button class="pl${i ? '' : ' on'}" data-day="${ds}"><span class="dt"><i>${d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}</i><s>${d.getDate()}</s></span>
        <span class="mini">${o ? o.pieces.map(id => pic(P(id))).join('') : '<span class="sub">+ plan an outfit</span>'}</span>
        <span class="f">${o ? `<span style="font-weight:600">${esc(o.name)}</span><br>` : ''}${f != null ? `<b>${f}°</b> <span class="sub">feels</span>` : ''}${cold ? '<br><span class="warn">add a layer</span>' : ''}</span></button>`;
    }
    return h + '<p class="pad soft mono" style="font-size:12px">// feels-like is the coldest of the day at home</p>';
  }
};
function morningCard() {
  const y = dayStr(-1), pl = S.d.plan.find(x => x.day === y);
  if (pl && pl.worn) return '';
  const o = pl && S.d.outfits.find(x => x.id === pl.outfit);
  return `<div class="mc"><span class="k">// yesterday · did you wear it?</span>
    ${o ? `<div class="row" style="margin:8px 0;padding:0;border:0"><span class="mini">${o.pieces.map(id => pic(P(id))).join('')}</span><span class="tx"><b>${esc(o.name)}</b><br><span class="sub">planned</span></span></div>
    <div class="acts"><button class="sm p" data-wore="yes">✓ Wore it</button><button class="sm" data-wore="other">Wore something else</button><button class="sm" data-wore="no">Didn’t</button></div>`
    : `<p class="sub" style="margin:6px 0 8px">Nothing was planned. Pick what you wore and it goes on the wash list.</p><div class="acts"><button class="sm p" data-wore="other">Pick pieces</button><button class="sm" data-wore="no">Skip</button></div>`}</div>`;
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
    <div class="prev" id="prev">${draft.photo ? pic(draft) : draft._img ? `<img class="ph" src="${esc(draft._img)}" alt="">` : '<span class="sub">no photo yet</span>'}</div>
    ${s === 'wish' ? `<label class="fld"><span>shop link</span><input id="url" type="url" inputmode="url" placeholder="https://" value="${esc(draft.url || '')}"></label><button class="sm" id="readlink" type="button">read the link</button><p class="err" id="lerr"></p>` : ''}
    <div class="acts" style="margin:0 0 12px"><label class="sm p" style="display:inline-flex;align-items:center">${draft.photo || draft._blob ? 'change photo' : '+ photo'}<input id="file" type="file" accept="image/*" hidden></label><button class="sm" id="paste" type="button">paste a cut-out</button></div>
    <p class="sub" style="margin:-4px 0 12px">For a clean cut-out: in Photos, touch and hold the piece until it lifts, tap Copy, then come back and tap paste a cut-out.</p>
    <label class="fld"><span>name</span><input id="name" value="${esc(draft.name || '')}" placeholder="cream knit"></label>
    <div class="two"><label class="fld"><span>category</span><select id="cat">${CATS.map(c => `<option${c === draft.cat ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    <label class="fld"><span>section</span><select id="sec">${SECS.filter(x => x[0] !== 'wash').map(([k, n]) => `<option value="${k}"${k === s ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div id="outf" ${s === 'out' ? '' : 'hidden'}><div class="two"><label class="fld"><span>sell, donate or gift</span><select id="kind">${['sell', 'donate', 'gift'].map(k => `<option${k === (draft.kind || 'sell') ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
      <label class="fld"><span>size</span><input id="size" value="${esc(draft.size || '')}"></label></div></div>
    <div class="two"><label class="fld"><span>${s === 'wish' ? 'shop' : 'brand'}</span><input id="shop" value="${esc(draft.shop || '')}"></label><label class="fld"><span>price</span><input id="price" inputmode="decimal" value="${esc(draft.price || '')}"></label></div>
    <label class="fld"><span>note</span><textarea id="note" placeholder="${s === 'archive' ? 'why you’re keeping it' : s === 'out' ? 'description for the listing' : ''}">${esc(draft.note && !/^https:/.test(draft.note) ? draft.note : '')}</textarea></label>
    ${p && p.sec === 'closet' ? `<div class="acts" style="margin-bottom:10px"><button class="sm" id="towash" type="button">${inWash(p.id) ? 'washed ✓' : 'put in the wash'}</button></div>` : ''}
    <button class="big p" id="savep" type="button">Save</button>
    ${p ? '<button class="big" id="delp" type="button">Delete piece</button><div id="delc"></div>' : ''}<p class="err" id="perr"></p>`);
  $('#sec').onchange = e => { $('#outf').hidden = e.target.value !== 'out'; };
  $('#file').onchange = e => e.target.files[0] && takePhoto(e.target.files[0]);
  $('#paste').onclick = pasteImage;
  if ($('#readlink')) $('#readlink').onclick = async () => {
    const u = $('#url').value.trim(); $('#lerr').textContent = 'Reading…';
    try { const r = await post('link', { url: u }); if (r.error) throw new Error(r.error);
      if (r.title && !$('#name').value) $('#name').value = r.title; if (r.site) $('#shop').value = r.site; if (r.price) $('#price').value = r.price;
      draft.url = r.url; if (r.image) { draft.note = r.image; $('#prev').innerHTML = `<img class="ph" src="${esc(r.image)}" alt="">`; } $('#lerr').textContent = '';
    } catch (x) { $('#lerr').textContent = 'That shop didn’t share its details. Fill them in yourself.'; draft.url = u; }
  };
  if ($('#towash')) $('#towash').onclick = async () => { const on = !inWash(p.id); await post('wash', { ids: [p.id], on }); await load(); close(); draw(); toast(on ? 'In the wash' : 'Clean'); };
  $('#savep').onclick = savePiece;
  if ($('#delp')) $('#delp').onclick = () => { $('#delc').innerHTML = `<p class="sub" style="margin:10px 0 6px">Delete ${esc(p.name)} and its photo? This can’t be undone.</p><button class="big p" id="delok" type="button">Yes, delete it</button>`;
    $('#delok').onclick = async () => { await api('piece/' + p.id, { method: 'DELETE' }); await load(); close(); draw(); toast('Deleted'); }; };
}
async function pasteImage() {
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) { const t = it.types.find(x => x.startsWith('image/')); if (t) { await takePhoto(await it.getType(t)); return; } }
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
  draft._img = c.toDataURL(type, 0.6); $('#prev').innerHTML = `<img class="ph" src="${draft._img}" alt="">`;
}
async function savePiece() {
  const v = id => $('#' + id) ? $('#' + id).value.trim() : '';
  const name = v('name'); if (!name) { $('#perr').textContent = 'Give it a name.'; return; }
  $('#savep').disabled = true; $('#perr').textContent = 'Saving…';
  try {
    const sec = v('sec'), body = { id: draft.id, name, cat: v('cat'), sec, kind: sec === 'out' ? v('kind') : null, size: v('size') || null, shop: v('shop') || null, price: v('price') || null,
      note: v('note') || (draft.note && /^https:/.test(draft.note) ? draft.note : null), color: draft.color || null, url: draft.url || null, photo: draft.photo || null };
    const { id } = await post('piece', body);
    if (draft._blob) { const r = await api('photo/' + id, { method: 'PUT', body: draft._blob, headers: { 'content-type': draft._type } }); await post('piece', { ...body, id, photo: r.key }); }
    await load(); close(); draw(); toast('Saved');
  } catch (x) { $('#perr').textContent = 'Couldn’t save. Try again.'; $('#savep').disabled = false; }
}
function chooser(title, list, multi, done, current = []) {
  const sel = new Set(current);
  sheet(`<h2>// ${esc(title)}</h2>${list.length ? `<div class="pick">${list.map(p => `<button data-p="${p.id}" class="${sel.has(p.id) ? 'on' : ''}">${pic(p)}<span>${esc(p.name)}</span></button>`).join('')}</div>` : '<p class="soft" style="margin-bottom:12px">Nothing to pick from yet.</p>'}
    ${multi ? '<button class="big p" id="cdone">Done</button>' : '<button class="big" id="cnone">None</button>'}`);
  $('#sheetIn').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; if (!multi) { close(); done(id); return; } sel.has(id) ? sel.delete(id) : sel.add(id); b.classList.toggle('on'); });
  if (multi) $('#cdone').onclick = () => { close(); done([...sel]); }; else $('#cnone').onclick = () => { close(); done(null); };
}
function settings() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  sheet(`<h2>// settings</h2>
    <p class="k" style="margin-bottom:6px">// morning reminder</p>
    ${!standalone ? '<p class="sub" style="margin-bottom:12px">To get the morning “did you wear it?” reminder, add this app to your Home Screen first: tap Share in Safari, then Add to Home Screen, then open it from there.</p>'
      : `<p class="sub" style="margin-bottom:10px">${S.d.subs ? 'Reminders are on.' : 'Each morning around 8, a notification asks about yesterday’s outfit.'}</p><button class="big p" id="pushon">${S.d.subs ? 'Send a test' : 'Turn on reminders'}</button>`}
    <p class="k" style="margin:18px 0 6px">// your photo for try on</p>
    <p class="sub" style="margin-bottom:8px">A full-length photo of you, standing straight, arms a little out.</p>
    <label class="big" style="display:block;text-align:center">${S.d.me ? 'change photo' : '+ add your photo'}<input id="mefile" type="file" accept="image/*" hidden></label>
    <button class="big" id="signout" style="margin-top:22px">Sign out</button>`);
  if ($('#pushon')) $('#pushon').onclick = pushOn;
  $('#mefile').onchange = async e => { const f = e.target.files[0]; if (!f) return; draft = {}; await takePhotoTo(f); };
  $('#signout').onclick = async () => { await post('logout'); close(); gate('login'); };
}
async function takePhotoTo(f) {
  const tmp = document.createElement('div'); tmp.id = 'prev'; tmp.hidden = true; document.body.appendChild(tmp);
  await takePhoto(f); tmp.remove();
  const r = await api('photo/me-' + Date.now().toString(36), { method: 'PUT', body: draft._blob, headers: { 'content-type': draft._type } });
  await post('me-photo', { key: r.key }); await load(); close(); S.tab = 'try on'; S.mode = 'photo'; draw(); toast('Your photo is in try on');
}
async function pushOn() {
  try {
    if (S.d.subs) { const r = await post('push/test'); toast(r.sent ? 'Test sent' : 'Not sent. Turn reminders on again.'); if (r.sent) return; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast('This phone can’t get reminders here'); return; }
    if (await Notification.requestPermission() !== 'granted') { toast('Notifications are off for this app'); return; }
    const reg = await navigator.serviceWorker.ready, { key } = await api('push/key');
    const k = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)), c => c.charCodeAt(0));
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
    await post('push/sub', { sub: sub.toJSON() }); await load(); close(); toast('Reminders are on');
  } catch (e) { toast('Couldn’t turn reminders on. Try again.'); }
}
function listing(p) {
  return [p.name, p.note, p.size ? 'Size: ' + p.size : '', p.price ? 'Price: ' + p.price : ''].filter(Boolean).join('\n');
}

/* ---------- weather: the coldest feels-like of each day at home ---------- */
async function weather() {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${HOME.lat}&longitude=${HOME.lon}&daily=apparent_temperature_min&temperature_unit=fahrenheit&timezone=America%2FLos_Angeles&forecast_days=14`);
    const d = await r.json(); d.daily.time.forEach((t, i) => { S.wx[t] = Math.round(d.daily.apparent_temperature_min[i]); });
    if (S.tab === 'plan' || S.tab === 'try on') draw();
  } catch (e) {}
}

/* ---------- taps ---------- */
document.addEventListener('click', async e => {
  if (e.target.closest('[data-close]')) return close();
  const b = e.target.closest('button'); if (!b || b.closest('#sheetIn') && !b.dataset.tab) return;
  const d = b.dataset;
  if (b.id === 'more') return settings();
  if (d.tab) { S.tab = d.tab; window.scrollTo(0, 0); return draw(); }
  if (d.sec) { S.sec = d.sec; S.cat = 'all'; return draw(); }
  if (d.cat) { S.cat = d.cat; return draw(); }
  if (d.out) { S.out = d.out; return draw(); }
  if (d.mode) { if (d.mode === 'photo' && !S.d.me) { toast('Add your photo in settings ⋯'); return; } S.mode = d.mode; return draw(); }
  if (d.add) return pieceSheet(null, d.add);
  if (d.piece) return pieceSheet(P(d.piece));
  if (d.move) { const p = P(d.move); await post('piece', { ...p, sec: d.to }); await load(); draw(); return toast(p.name + ' is back in your closet'); }
  if (d.copy) { const t = listing(P(d.copy)); try { await navigator.clipboard.writeText(t); toast('Listing copied'); } catch (x) { toast('Couldn’t copy'); } return; }
  if (d.clean) { await post('wash', d.clean === 'all' ? { all: true } : { ids: [d.clean], on: false }); await load(); draw(); return toast(d.clean === 'all' ? 'All clean' : 'Clean'); }
  if (d.wore) {
    const y = dayStr(-1), pl = S.d.plan.find(x => x.day === y), o = pl && S.d.outfits.find(x => x.id === pl.outfit);
    if (d.wore === 'yes') { await post('wore', { day: y, outfit: o.id, how: 'yes', pieces: o.pieces }); await load(); draw(); return toast('On the wash list'); }
    if (d.wore === 'no') { await post('wore', { day: y, outfit: o ? o.id : null, how: 'no', pieces: [] }); await load(); return draw(); }
    return chooser('what did you wear?', S.d.pieces.filter(p => p.sec === 'closet'), true, async ids => { await post('wore', { day: y, outfit: o ? o.id : null, how: 'other', pieces: ids }); await load(); draw(); toast('On the wash list'); });
  }
  if (d.slot) {
    const s = d.slot, list = S.d.pieces.filter(p => p.sec === 'closet' && SLOT[p.cat] === s);
    return chooser('choose ' + s, list, false, id => { if (id) S.wear[s] = id; else delete S.wear[s]; draw(); });
  }
  if ('save' in d) {
    const ids = Object.values(S.wear).filter(Boolean); if (!ids.length) return toast('Add a piece first');
    sheet(`<h2>// save outfit</h2><label class="fld"><span>name</span><input id="oname" placeholder="Office, cold"></label><button class="big p" id="osave">Save</button>`);
    $('#oname').focus();
    $('#osave').onclick = async () => { await post('outfit', { name: $('#oname').value.trim() || 'Outfit', pieces: ids }); await load(); close(); toast('Saved to outfits'); };
    return;
  }
  if ('planfit' in d) { S.tab = 'plan'; draw(); return toast('Save the outfit, then pick a day'); }
  if (d.fit) {
    const o = S.d.outfits.find(x => x.id === d.fit);
    sheet(`<h2>// ${esc(o.name)}</h2><div class="pick">${o.pieces.map(id => P(id) ? `<button disabled>${pic(P(id))}<span>${esc(P(id).name)}</span></button>` : '').join('')}</div>
      <button class="big p" id="otry">Try it on</button><button class="big" id="odel">Delete outfit</button>`);
    $('#otry').onclick = () => { S.wear = {}; o.pieces.forEach(id => { const p = P(id); if (p && SLOT[p.cat]) S.wear[SLOT[p.cat]] = id; }); close(); S.tab = 'try on'; draw(); };
    $('#odel').onclick = async () => { await api('outfit/' + o.id, { method: 'DELETE' }); await load(); close(); draw(); };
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
