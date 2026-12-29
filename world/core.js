/* made by the world's build script from sim, mind, voice and worker. edit those, not this. */
export function makeCore(postMessage) {
let onmessage = null; const LIVE = { watched: () => false };
/* The world's living logic. No drawing here, and no page: it runs the same in a browser worker or on the PC by itself.
   24 ticks are one world day. One world day is one minute out here. */
const TPD = 24, YEAR = 360, G0 = .5144; /* half again as much ground as the first world had (.42) */
/* three times as wide as first planned (Ariana's pick, Dec 27) */
const WIDE = 3;
/* the map under the world. It gets wider as the world does. */
let GN = 128, SPAN = 2.4, HALF = 1.2;
const MAXN = 320, setMap = (n, span) => { GN = n; SPAN = span; HALF = span / 2; };
const cl = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const cell = (x, z) => { const i = cl(((z + HALF) / SPAN * GN) | 0, 0, GN - 1), j = cl(((x + HALF) / SPAN * GN) | 0, 0, GN - 1); return i * GN + j; };
const turn = (a) => { a %= 6.283185307; return a > 3.14159265 ? a - 6.283185307 : a < -3.14159265 ? a + 6.283185307 : a; };
const GENES = ['lift', 'skirt', 'foot', 'coil', 'feel', 'garden', 'size', 'match'];
const FIRST = [.92, .28, .03, .02, .10, .05, .30, .05];
const VN = 90, SEASON = 90, LINE = 4980;

/* ---------- things made elsewhere and left here (Ariana, Dec 27). what each does is known to her, not to anyone in here ---------- */
/* what can turn up, in the order it was made. each has a secret, and where it can be found; the rest follows from its size */
const DRAW = { pretty: 1, seed: .4, hum: .4, echo: .4, glow: .5, none: .1 }, mark = (s, i) => { let h = 2166136261; for (const c of s + i) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const MADE = [{"name":"mollusk seed","secret":"pretty","size":0.34,"where":["water","shore"],"f":[0.1,0.35,0.9,0.9,0.4,0,0.35,1]},{"name":"Abalusk","secret":"seed","size":0.34,"where":["shore"],"f":[0.35,0.1,0.5,1,0.3,0,0.55,0.7]},{"name":"cold stone tree","secret":"cool","size":2,"where":["hair"],"f":[0.5,0.2,0.3,0.6,0.1,0,1,0.2]},{"name":"Cochleaterra","secret":"warm","size":4.5,"where":["hair"],"f":[0,0.6,0.5,0.3,0.95,0,1,0.3]}].map((m) => ({ water: m.where.includes('water') || m.where.includes('shore') ? 1 : 0, hair: m.where.includes('hair') ? 1 : 0, big: m.size >= 1 ? 1 : 0, solid: m.size >= 4 ? 0 : m.size >= 2 ? .045 : m.size >= 1 ? .026 : 0, pull: DRAW[m.secret] ?? .15, f: [.1 + .4 * mark(m.name, 0), .7 * mark(m.name, 1), .9 * mark(m.name, 2), .3 + .7 * mark(m.name, 3), .4, 0, m.size >= 2 ? 1 : m.size >= 1 ? .8 : .45, .2 + .5 * mark(m.name, 4)], ...m }));
const a_ = (n) => (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n;

/* ---------- the body as a shape ---------- */
/* a slow wave of change passes through the body; where it is, the ground is warm */
function heatAt(x, z, slow, gs) { x /= gs; z /= gs; return .5 + .36 * Math.sin(2.9 * x - .9 * z + 2.6 + .9 * Math.sin(2.6 * z + slow) - slow * 3.2) + .16 * Math.sin(3.4 * z + 2.2 * x + 1.1 * Math.sin(3 * x) + slow * 2); }
/* how far the pull from outside has rounded it (Ariana, Dec 27): an egg after about a week out here, nearly a ball after a month, never quite */
const pullOf = (day) => { const x = Math.pow(Math.max(0, day) / 4985, 1.34); return x / (1 + x); };
function makeBody(size, slow, homes, vent) {
  const gs = size / 1.03, th = Math.pow(gs, .75), H = homes.filter((h) => h.g > .04).slice(0, 24);
  const fall = (x, z) => { const an = Math.atan2(z * 1.35, x), R = .93 * gs * (1 + .10 * Math.sin(2 * an + .6 + slow * .3) + .07 * Math.sin(3 * an + 2 - slow * .4) + .035 * Math.sin(5 * an + slow)); return ss(R * .55, R * 1.02, Math.sqrt(x * x + 1.75 * z * z)) * .22 * th; }, fallV = vent ? fall(vent.x * .9, vent.z * .9) : 0;
  const col = (x, z) => {
    let level = 0;    const ang = Math.atan2(z * 1.35, x), R = .93 * gs * (1 + .10 * Math.sin(2 * ang + .6 + slow * .3) + .07 * Math.sin(3 * ang + 2 - slow * .4) + .035 * Math.sin(5 * ang + slow));
    const r = Math.sqrt(x * x + 1.75 * z * z), a = x * .80 + z * .60, b = -x * .6 + z * .8;
    let q = 1; for (const h of H) { const d = Math.hypot(x - h.x, z - h.z); q *= 1 - .80 * h.g * Math.exp(-d * d / .055); }
    const f = (.070 * Math.sin(7.5 * a + 1.9 * Math.sin(2.6 * b + slow) + slow * .8) + .035 * Math.sin(11.2 * a + 3 * b + 2.2 * Math.sin(3.1 * a - slow)) + .085 * Math.sin(2.3 * b + 1.2 + slow * .5)) * th + .05 * (heatAt(x, z, slow, gs) - .5) * th;
    let t = f * q; const e = 1 - ss(R * .55, R * 1.02, r); if (vent && vent.g > .02) { const d = Math.hypot(x - vent.x * .9, z - vent.z * .9) / (.8 + .3 * gs); if (d < .6) { const k = vent.g * Math.exp(-(((d / .30) ** 4))); level = k; t = t * (1 - .92 * k) + vent.g * (.115 * Math.exp(-(((d - .20) / .065) ** 2)) - .19 * Math.exp(-(((d / .135) ** 4))) ); } }
    return [r - R, t + .02 - (1 - e) * .22 * th * (1 - level) - fallV * level, (-.10 - .42 * Math.sqrt(cl(1 - r * r / (R * R), 0, 1))) * th + .4 * t];
  };
  const smin = (a, b, k) => { const h = cl(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h); };
  const at = (x, y, z, c) => {
    let d = (y - c[1]) * .62; d = -smin(-d, -((c[2] - y) * .6), .07 * th); d = -smin(-d, -(c[0] * .62), .10 * th);
    for (let i = 0; i < H.length; i++) {
      const h = H[i], g = h.g, k = h.k, rr = .10 + .15 * g, cy = -.02 - rr * (1 - ss(0, 1, g)) * .95 + .01, qx = x - h.x, qy = (y - cy) * .92, qz = z - h.z, fl = qx * qx + qz * qz; if (fl > (rr + .5) * (rr + .5)) continue; const L = Math.sqrt(qx * qx + qy * qy + qz * qz);
      if (L > rr + .5) continue;
      if (L > rr * 1.25 + .02) { const s = L - rr * 1.12; d = smin(d, s * .8 + .02, .03 + .055 * g); continue; }
      const an = Math.atan2(qz, qx), w = rr * (1 + .055 * Math.sin(5 * an + k * 2 + slow) + .05 * Math.sin(3 * an + 8 * qy + k));
      let sh = Math.abs(L - w) - (.020 + .012 * g), ox = k % 2 ? .42 : -.30, oy = .34 - .20 * g, il = 1 / Math.sqrt(ox * ox + oy * oy + 1);
      const op = (qx * ox + qy * oy + qz) * il - (rr * (.30 - .10 * (1 - g)) + .022 * Math.sin(9 * an + k) + .03 * Math.sin(8 * qx / rr + 3 * k));
      sh = -smin(-sh, -op, .022); d = smin(d, sh * .8, .03 + .055 * g);
      if (y < cy + .05) { const bw = qx * qx + qz * qz; d += .026 * g * Math.exp(-bw / (rr * rr * .35)); }
    }
    return d;
  };
  return { col, at, gs, th, H };
}
/* fill hollows with water up to where it would spill over */
function flood(h, n) {
  const N = n * n, fill = new Float32Array(N).fill(1e9), heap = [], seen = new Uint8Array(N);
  const push = (v, i) => { let k = heap.length; heap.push([v, i]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return t; };
  for (let i = 0; i < N; i++) if (h[i] < -5) { seen[i] = 1; fill[i] = -9; push(-9, i); }
  while (heap.length) { const [e, i] = pop(), y = (i / n) | 0, x = i % n; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const j = Y * n + X; if (seen[j]) continue; seen[j] = 1; fill[j] = Math.max(e, h[j]); push(fill[j], j); } }
  return fill;
}
function hollows(h, n, minCells, minDeep) {
  const fill = flood(h, n), lab = new Int16Array(n * n), out = [];
  for (let i = 0; i < n * n; i++) {
    if (lab[i] || h[i] < -5 || fill[i] - h[i] < minDeep) continue;
    const id = out.length + 1, st = [i], P = { id, n: 0, x: 0, z: 0, spill: fill[i], low: 9, vol: 0, cells: [] }; lab[i] = id;
    while (st.length) { const c = st.pop(), x = c % n, y = (c / n) | 0; P.n++; P.x += x; P.z += y; P.low = Math.min(P.low, h[c]); P.vol += fill[c] - h[c]; P.cells.push(c); for (const j of [x + 1 < n ? c + 1 : -1, x ? c - 1 : -1, y + 1 < n ? c + n : -1, y ? c - n : -1]) if (j >= 0 && !lab[j] && h[j] > -5 && fill[j] - h[j] >= minDeep) { lab[j] = id; st.push(j); } }
    P.x = (P.x / P.n + .5) / n * SPAN - HALF; P.z = (P.z / P.n + .5) / n * SPAN - HALF; if (P.n >= minCells) out.push(P);
  }
  return out;
}
function floorMap(body, n, step) {
  const h = new Float32Array(n * n).fill(-9), lo = Math.min(-.55, -.56 * body.th - .1), hi = Math.max(.34, .24 * body.th + .3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + .5) / n * SPAN - HALF, z = (j + .5) / n * SPAN - HALF, c = body.col(x, z); if (c[0] > .06) continue;
    let was = 9, inn = false; for (let y = lo; y < hi; y += step) { const d = body.at(x, y, z, c); if (d < 0) inn = true; else if (inn) { h[j * n + i] = y - step * d / (d - was); break; } was = d; }
  }
  return h;
}

/* The one who comes. Its body feels; its mind starts empty.
   Nothing in here tells it what water is, what food is, or what to do when it feels something. It can only try, notice what changed in its body, and remember. */
const NEED = ['hunger', 'thirst', 'cold', 'tired', 'alone', 'sick'], ACT = ['mouth', 'hands', 'watch', 'lean'], PART = 10;   // ten small moments to a tick
class Inhabitant {
  constructor(w, x, z, form) {
    this.id = w.id++; this.form = form || 'A'; this.x = x; this.z = z; this.an = w.U() * 6.28; this.born = w.t; this.life = (80 + 40 * w.U()) * YEAR * TPD; this.seed = w.U() * 50; this.lk = [0, 1, 2, 3].map(() => w.U());
    this.need = [.35, .30, .10, .10, .05, 0]; this.ate = []; this.brew = []; this.health = 1; this.x0 = x; this.z0 = z; this.sp = 0; this.v = { say: {}, ear: {}, last: -9 }; this.now = []; this.words = []; this.sig = null; this.hark = -99; this.call = null; this.atT = -9; this.from = []; this.gen = 1; this.mix = form === 'B' ? 1 : 0; this.name = form === 'B' ? 'Limacella' : 'Stellari'; this.up = 0; this.sleep = 0; this.dead = 0; this.cause = '';
    this.con = []; this.mem = []; this.bond = {}; this.trace = []; this.know = []; this.seen = {}; this.plan = null; this.doing = 'waking'; this.pause = 0; this.dream = null; this.dreams = 0; this.curious = .7 + .3 * w.U();
    this.look = { n: 0, good: .10 }; this.self = { n: 0, sure: 0 }; this.stat = { meals: 0, drinks: 0, tries: 0, day0: [], first: {}, waits: [], since: null, digs: 0 }; this.pits = 0;
  }
  size(w) { return .38 + .62 * Math.pow(cl((w.t - this.born) / (8 * YEAR * TPD), 0, 1), .8); }
  age(w) { return (w.t - this.born) / (YEAR * TPD); }

  /* ---- what it can sense from here. features only, never names ---- */
  sense(w, r) {
    const o = [], x = this.x, z = this.z, put = (X, Z, f, ref, k, a) => { const d = Math.hypot(X - x, Z - z); if (d < r) o.push({ x: X, z: Z, f, ref, k, a, d }); };
    for (const q of w.food) if (q.am > .03 && w.inside(q.x, q.z, 1)) put(q.x, q.z, [0, q.k === 0 ? 1 : 0, q.k === 1 ? 1 : 0, q.k === 2 ? 1 : 0, .5, 0, .2, 0], q, 'food');
    for (const p of w.plants) if (p.am > .12) put(p.x, p.z, w.flora[p.k].f, p, 'plant');
    for (const p of w.pools) if (p.born && p.fill > .06) { const R = Math.sqrt(p.area / 3.14) * .8, d = Math.hypot(p.x - x, p.z - z), k = d > R ? R / d : 0; put(p.x + (x - p.x) * k, p.z + (z - p.z) * k, [1, 0, 0, 0, p.hot ? .95 : .3, .1, .9, 0], p, 'pool'); }
    for (const p of w.pits) if (p.fill > .12) put(p.x, p.z, [.95, 0, 0, 0, .3, .1, .25, 0], p, 'pit');
    for (const c of w.cre) { if (c.kind === 'deep' || c.kind === 'dew') continue; const m = c.kind === 'cup' ? 0 : 1; put(c.x, c.z, [c.kind === 'cup' ? .35 : .1, 0, 0, 0, .5, m, c.kind === 'snail' ? .5 : .3, c.kind === 'drift' ? 1 : 0], c, c.kind === 'cup' ? 'cup' : 'other', c.id); }
    const mine = w.lit(this); for (const q of w.folk) if (q !== this && !q.dead) { const d = Math.hypot(q.x - x, q.z - z); if (d < (mine || w.lit(q) ? 2.4 * r : r)) /* where it's lit, they see each other from further off */ o.push({ x: q.x, z: q.z, f: [.2, .4, 0, 0, .6, 1, 1, 0], ref: q, k: 'folk', a: q.id, d }); }
    const I = cell(x, z), wet = (X, Z, d) => { const J = cell(X, Z); if (w.DW[J] > .32) { o.push({ x: X, z: Z, f: [.45, 0, 0, 0, .2, 0, .6, 0], ref: J, k: 'dew', d }); return 1; } }; if (!wet(x, z, 0)) for (let k = 0; k < 6; k++) { const a = this.an + (k - 2.5) * 1.05, d = r * (.4 + .5 * w.U()); if (w.inside(x + Math.cos(a) * d, z + Math.sin(a) * d, .9) && wet(x + Math.cos(a) * d, z + Math.sin(a) * d, d)) break; } o.push({ x, z, f: [0, 0, 0, 0, w.heat(x, z), 0, 1, 0], ref: I, k: 'ground', d: 0 });
    const e = w.eye; if (e && e.on && w.t - e.t < 30) put(e.x, e.z, [0, 0, 0, 1, .9, 1, .1, 1], e, 'eye', 'you'); const gl = w.glow; if (gl && gl.s > .2) put(gl.x, gl.z, [0, .5, 0, 0, 1, .2, .5, 1], gl, 'glow', 'you');
    for (const h of w.homes) if (h.g > .3) put(h.wx, h.wz, [0, 0, 0, 0, .55, 0, 1, .6], h, 'home');
    for (const g of w.things) if (!g.by) { const d = Math.hypot(g.x - x, g.z - z); const f = MADE[g.m].f.slice(); if (g.on && MADE[g.m].secret === 'glow') f[7] = 1; if (d < r * (g.on ? 2.2 : 1.35)) o.push({ x: g.x, z: g.z, f, ref: g, k: 'thing', a: 0, d }); } return o;
  }
  /* sorting the world into kinds of its own making */
  kind(f) { let b = null, bd = 9; for (const c of this.con) { let d = 0; for (let i = 0; i < 8; i++) d += (c.f[i] - f[i]) ** 2; d = Math.sqrt(d); if (d < bd) { bd = d; b = c; } } if (b && bd > .42) b = null; if (b) { b.n++; const k = b.near ? 0 : 1 / Math.min(60, b.n + 1); for (let i = 0; i < 8; i++) b.f[i] += (f[i] - b.f[i]) * k; return b; } if (!b) { b = { id: this.con.length, f: f.slice(), n: 0, q: ACT.map(() => ({ n: 0, m: [0, 0, 0, 0, 0, 0] })), corr: 0, cn: 0 }; if (this.con.length < 40) this.con.push(b); } b.n++; const k = 1 / Math.min(60, b.n + 1); for (let i = 0; i < 8; i++) b.f[i] += (f[i] - b.f[i]) * k; return b; }

  /* ---- what really happens when it does a thing. this is the world's side, it isn't told ---- */
  happen(w, t, a) {
    const o = [0, 0, 0, 0, 0, 0], S = this.size(w), eat = (k) => { t.ref.am = Math.max(0, t.ref.am - .012 * S); o[0] = -.42 * w.taste[k]; };
    if (a === 0) { if (t.k === 'food') eat(t.ref.k); else if (t.k === 'plant') { const F = w.flora[t.ref.k]; t.ref.am = Math.max(0, t.ref.am - .18 * S); o[0] = -.40 * F.feed; o[1] = -.10 * F.juice; if (F.bad) { const b = this.brew[this.brew.length - 1]; if (this.plan && this.plan.sips && b) b.bad = Math.min(1, b.bad + .12); else this.brew.push({ t: w.t + F.wait, bad: F.bad }); } } else if (t.k === 'pool') { o[1] = -.40; t.ref.fill = Math.max(0, t.ref.fill - .0012 * S); } else if (t.k === 'pit') { o[1] = -.40; t.ref.fill = Math.max(0, t.ref.fill - .055 * S); } else if (t.k === 'cup') o[1] = -.18; else if (t.k === 'thing') { if (MADE[t.ref.m].secret === 'cool') o[1] = -.26; } else if (t.k === 'dew') { o[1] = -.20 * Math.min(1, w.DW[t.ref] * 1.6); w.DW[t.ref] *= .8; } else if (t.k === 'other') o[4] = .02; }
    else if (t.k === 'thing') { if (a === 3 && MADE[t.ref.m].secret === 'warm') { o[2] = -.20; o[3] = -.03; } if (a > 1 && t.ref.on && MADE[t.ref.m].secret === 'hum') o[4] = -.03; /* it answers. that is a little like company */ if (a === 1) w.take(this, t.ref); else this.awe = Math.min(1, (this.awe || 0) + .10); }
    else if (a === 1) { if (this.held) w.putDown(this); if (t.k === 'ground' || t.k === 'dew') w.dig(this, t.x, t.z, .22 * S); else if (t.k === 'glow') o[4] = -.06 * (.4 + (this.bond.you || 0)); else if (t.k === 'other' || t.k === 'folk') o[4] = -.05 * (t.k === 'folk' ? 2 : 1) * (.4 + (this.bond[t.a] || 0)); }
    else if (a === 2) { if (t.k === 'eye' || t.k === 'glow') o[4] = -.05 * (.4 + (this.bond.you || 0)); else if (t.k === 'other' || t.k === 'folk') o[4] = -.03 * (t.k === 'folk' ? 2 : 1) * (.4 + (this.bond[t.a] || 0)); }
    else { o[3] = -.03; if (t.k === 'glow') { o[2] = -.18; o[4] = -.06 * (.4 + (this.bond.you || 0)); } if (t.k === 'home' || w.heat(t.x, t.z) > .6) o[2] = -.12; if (t.k === 'other' || t.k === 'folk') o[4] = -.06 * (t.k === 'folk' ? 2 : 1) * (.4 + (this.bond[t.a] || 0)); }
    for (let i = 0; i < 6; i++) { const was = this.need[i]; this.need[i] = cl(was + o[i], 0, 1); o[i] = this.need[i] - was; } return o;
  }
  /* noticing. the smaller the surprise, the less it changes its mind */
  learn(q, o, k, was, slow) { if (this.numb) return 0; let s = 0; const r = k ?? Math.max(.18, 1 / (q.n + 1)); for (let i = 0; i < (k == null ? 5 : 6); i++) { if (was && q.m[i] < 0 && was[i] < -q.m[i]) continue; /* it wasn't thirsty, so this says nothing about water */ const e = o[i] - q.m[i]; s += Math.abs(e); q.m[i] += e * (slow && q.m[i] < 0 && !o[i] ? .02 : r); /* what the hands do may only pay later */ } if (k == null) q.n++; return s; }
  keep(w, t, c, a, o, big) {   // a place worth keeping, or worth avoiding
    if (this.numb) return; let m = this.mem.find((p) => p.c === c.id && Math.hypot(p.x - t.x, p.z - t.z) < (t.k === 'pool' || t.k === 'dew' ? .14 : .06)); if (!m) { m = { x: t.x, z: t.z, c: c.id, a, s: .1, o: [0, 0, 0, 0, 0, 0], t: w.t, n: 0, who: t.a || 0 }; this.mem.push(m); } m.x = t.x; m.z = t.z; m.n++; m.t = w.t; m.a = a; m.dry = 0; for (let i = 0; i < 6; i++) m.o[i] += (o[i] - m.o[i]) * .4; m.s = Math.min(1, m.s + .10 + big * .7); if (this.mem.length > 60) { let j = 0; for (let i = 1; i < this.mem.length; i++) if (this.mem[i].s < this.mem[j].s) j = i; this.mem.splice(j, 1); }
  }
  told(w, key, words) { if (!this.know.some((k) => k.key === key)) this.know.push({ key, words, t: w.t }); }

  /* ---- some things draw it in, and do nothing for it. not hunger, not warmth: it just wants to be near. each one feels it more or less, a body in need hardly at all, and after a while it has looked enough for now ---- */
  pull(w) { const N = this.need, top = Math.max(N[0], N[1], N[5], N[3] * .9); this.fancy ??= .45 + 1.1 * this.lk[1]; return .24 * this.fancy * cl(1.1 - 3 * top * top, 0, 1) * (1 - .88 * (this.awe || 0)); }
  /* where it would keep something: a shelter it's near, or where it last slept, or the best place it knows */
  nestFor(w) { let b = null, bd = .8; for (const g of w.things) if (MADE[g.m].secret === 'warm') { const d = Math.hypot(g.x - this.x, g.z - this.z); if (d < bd) { bd = d; b = [g.x, g.z]; } } for (const h of w.homes) if (h.g > .3) { const d = Math.hypot(h.wx - this.x, h.wz - this.z); if (d < bd) { bd = d; b = [h.wx, h.wz]; } } if (b) return b; if (this.bed) return this.bed.slice(); let m = null; for (const q of this.mem) if (q.o[5] < .1 && (!m || q.s > m.s)) m = q; return m ? [m.x, m.z] : [this.x0, this.z0]; }

  /* ---- wanting ---- */
  worth(q) { let u = 0; for (let i = 0; i < 5; i++) { const n = this.need[i]; u -= q.m[i] * (n * n * 6 + n); } return u - q.m[5] * 1.6; }
  choose(w, T) {
    /* places it can see from here that no longer hold what they held */
    for (const m of this.mem) if (Math.hypot(m.x - this.x, m.z - this.z) < .12 && !(m.dry && w.t - m.dry < TPD) && this.con[m.c]) { const v = this.worth(this.con[m.c].q[m.a]); if (v > .05 && !T.some((t) => t.d < .22 && (t.c.id === m.c || this.worth(t.c.q[m.a]) > v * .4))) { m.s *= .6; m.dry = w.t; } }
    const call = this.call && w.t - this.call.t < 30 ? this.call : null, stage = this.stage(w); const top = Math.max(this.need[0], this.need[1], this.need[2], this.need[3], this.need[4]), nov = this.curious * (.10 + .22 * top), O = [], S = this.size(w), far = (d) => d * .55 / S; const was = this.was, add = (u, o) => { /* it keeps to what it set out to do, unless something clearly better turns up */ if (was && ((o.m && o.m === was.m) || (o.t && was.t && o.a === was.a && o.t.ref === was.t.ref) || (o.go && was.go && o.go === was.go))) u += o.go ? .04 : .12 + .25 * Math.abs(u); O.push({ u: u + .03 * w.N(), ...o }); }; this.was = null;
    for (const t of T) { const c = t.c, b = t.a ? this.bond[t.a] || 0 : 0; for (let a = 0; a < 4; a++) { const q = c.q[a]; /* one thing is inborn, as in any newborn: when it hungers or thirsts, it puts things to its mouth */ let u = this.worth(q) + nov * (a === 0 ? 1 + 2.2 * Math.max(this.need[0], this.need[1]) ** 2 : 1) / (1 + q.n * .8) - far(t.d) - .015; if (t.k === 'ground' && a !== 1 && a !== 3) u -= .05; if (b && a > 0) u += b * (this.need[4] * .14 + .02) * (t.k === 'folk' ? 2 : 1); if (call && (c.id === call.c || c.id === call.also)) u += .22 * call.g;
        if (t.k === 'thing') { const g = t.ref, home = g.own === this.id && this.nest && Math.hypot(g.x - this.nest[0], g.z - this.nest[1]) < .10; if (a > 0) u += this.pull(w) * MADE[g.m].pull * (a === 1 ? this.held || S < .5 || MADE[g.m].big ? -9 : home ? .1 : .85 : a === 2 ? 1 : .75); } else if (t.k === 'folk') { if (a === 2 && t.ref.held) u += .5 * this.pull(w); if (this.held && a > 0) u += .12 * b; }
        add(u, { t, a, why: q.n < 2 ? 'new' : 'seen' }); } }
    /* what it carries, it takes home. what it has seen and can't see now, it goes back to */
    if (this.held) { if (w.t > this.until) add(.12 + .9 * this.pull(w), { go: this.nest, why: 'carrying' }); /* first it goes about with it for a while */ }
    else for (const l of this.loves || []) { const d = Math.hypot(l.go[0] - this.x, l.go[1] - this.z); if (d > .10 && !T.some((t) => t.k === 'thing' && t.ref.id === l.id)) add(this.pull(w) * MADE[l.m || 0].pull * cl((w.t - l.t) / TPD, 0, 1) * 1.1 - far(d) * .5, { go: l.go, g: l, why: 'missing it' }); }
    if (call && call.to && Math.hypot(call.to[0] - this.x, call.to[1] - this.z) > .15) add(.5 * call.g * (.2 + this.need[4]) + (call.c >= 0 && this.con[call.c] ? .5 * call.g * Math.max(0, ...this.con[call.c].q.map((q) => this.worth(q))) : 0) - far(Math.hypot(call.to[0] - this.x, call.to[1] - this.z)) * .4, { go: call.to, why: 'called' });
    for (const m of this.mem) { const c = this.con[m.c]; if (!c) continue; const d = Math.hypot(m.x - this.x, m.z - this.z); if (d < .10 || (m.dry && w.t - m.dry < 2.5 * TPD)) continue; const q = c.q[m.a]; add((this.worth(q) + this.worth({ m: m.o })) * .5 * cl(m.s * 1.5, 0, 1) + (call && (m.c === call.c || m.c === call.also) ? .30 * call.g : 0) - far(d) - .02, { m, a: m.a, why: call && (m.c === call.c || m.c === call.also) ? 'called' : 'remembered' }); }
    /* going to see what it hasn't seen */
    let bx = 0, bz = 0, bv = -9; for (let k = 0; k < 7; k++) { const p = w.spot(() => 0, 1, .86), key = Math.round(p[0] * 6) + ',' + Math.round(p[1] * 6), v = -(this.numb ? 0 : (this.seen[key] || 0)) * .25 - Math.hypot(p[0] - this.x, p[1] - this.z) * .5 + .2 * w.U() - (stage === 0 && this.x0 != null ? .9 * Math.max(0, Math.hypot(p[0] - this.x0, p[1] - this.z0) - .3) : 0); if (v > bv) { bv = v; bx = p[0]; bz = p[1]; } } let best = 0; for (const o of O) if (o.u > best) best = o.u; const nd = Math.max(this.need[0], this.need[1]) ** 2, roam = .05 * this.curious + (stage === 1 ? .05 : 0) * (.3 + this.need[4]) + .10 * (.3 + nd * 2) + (best < nd * 1.3 ? nd * .28 : 0); add(roam, { go: was && was.go ? was.go : [bx, bz], why: 'wandering' });
    if (this.need[3] > .60) add(this.need[3] ** 4 * 1.1 - 1.2 * Math.max(this.need[0], this.need[1]) ** 2, { sleep: 1, why: 'tired' });
    if (top < .55) add(.05 * this.curious / (1 + this.self.n * .06) + .01, { me: 1, why: 'itself' });
    O.sort((a, b) => b.u - a.u); return O[0];
  }

  /* what else is on its mind, besides the thing it is about to signal */
  mind(idea, w, N, T) {
    const o = [], put = (i, s) => { if (i !== idea && !o.some((q) => q.i === i)) o.push({ i, s }); }; for (let i = 0; i < 5; i++) if (N[i] > .5) put('n' + i, N[i]);
    const P = this.plan, c = P && !P.sips ? (P.t && P.t.k !== 'ground' && P.t.k !== 'eye' ? P.t.c.id : P.m ? P.m.c : null) : null; if (T && c != null) put('c' + c, .7); if (T) this.met = T.some((t) => t.k === 'folk') ? w.t : this.met; if (this.met != null && w.t - this.met < 4) put('other', .35); if (w.seen(this)) put('you', .35); return o;
  }

  /* ---- one small moment ---- */
  part(w) {
    if (this.dead) return; if (this.v.then) this.finish(w); const h = 1 / PART, S = this.size(w), N = this.need, age = this.age(w), day = h / TPD;
    const I = cell(this.x, this.z), warm = w.heat(this.x, this.z), home = w.homes.some((q) => q.g > .3 && Math.hypot(q.wx - this.x, q.wz - this.z) < .16) || w.things.some((g) => MADE[g.m].secret === 'warm' && Math.hypot(g.x - this.x, g.z - this.z) < .13), rest = (this.sleep ? .55 : 1) * (1 - .35 * (this.shed || 0));
    N[0] = Math.min(1, N[0] + day * 1.9 * rest); N[1] = Math.min(1, N[1] + day * 2.3 * rest * (1 + .3 * Math.max(0, warm - .5))); N[2] = cl(N[2] + day * (home ? -3 : (.46 - warm) * 3.2 + (w.wx.rain ? .5 : 0)), 0, 1); N[4] = Math.min(1, N[4] + day * [.35, .65, .5][this.stage(w)]); N[5] = Math.max(0, N[5] - day * .8); if (N[5] > .2) N[1] = Math.min(1, N[1] + day * .5);
    while (this.ate.length && w.t - this.ate[0].t > 14) { const e = this.ate.shift(), c = this.con[e.c]; if (c && !e.b) c.q[0].m[5] *= .86; }   /* it ate that and nothing came of it */
    /* what it swallowed comes back to it later. it has to work out what did that */
    if (this.brew.length && this.brew[0].t <= w.t) { const b = this.brew.shift(); N[5] = Math.min(1, N[5] + b.bad); this.health = Math.max(.08, this.health - .20 * b.bad); this.sleep = 0; this.blame(w, b.bad); if (b.bad > .2) this.utter(w, 'n5', this.blamed != null ? [{ i: 'c' + this.blamed, s: 2 }, ...this.mind('n5', w, N)] : null); }
    /* only thirst and hunger can end it */
    let bad = 0; if (N[1] >= .999) bad += day / 11; if (N[0] >= .999) bad += day / 18; bad *= age < 1 ? .12 : age < 3 ? .4 : 1; /* the very young live on what they were born with */ this.awe = Math.max(0, (this.awe || 0) - day * .45); this.health = cl(this.health - bad + (bad ? 0 : day * .35), 0, 1); if (this.health <= 0 || w.t - this.born > this.life) { this.dead = w.t; this.cause = this.health > 0 ? 'old age' : N[1] >= .999 ? 'thirst' : 'hunger'; w.lost1(this); return; }
    const weak = (.60 + .40 * this.health) * (1 - .3 * N[5]) * (1 - .45 * (this.shed || 0)) * (1 - .18 * (this.full || 0)); w.P[I] += .03 * S * h; w.TR[I] += .02 * h * S;
    if (N[1] > .55 && this.stat.since == null) this.stat.since = w.t; const wk = Math.floor(w.t / PART) !== Math.floor((w.t - h) / PART);
    if (this.sleep) { N[3] = Math.max(0, N[3] - day * 4.4); this.sp = 0; this.up = 0; this.sleep += h; this.doing = 'asleep'; if (this.sleep > 1 && w.U() < h * .8) this.dreaming(w); if (N[3] < .04 || (this.sleep > 2.5 && Math.max(N[0], N[1]) > .97)) { this.sleep = 0; this.dream = null; this.plan = null; } return; }
    N[3] = Math.min(1, N[3] + day * (1.15 + .5 * N[2])); if (N[3] > .985) { this.sleep = h; this.bed = [this.x, this.z]; if (this.held) w.putDown(this); this.plan = null; return; }
    if (this.pause > 0) { this.pause -= h; this.sp = 0; return; }
    const far = this.up ? .62 : .30;   // on two legs it sees further
    if (!this.plan || this.plan.until < w.t) { const T = this.sense(w, far * (.6 + .4 * S)); for (const t of T) { t.c = this.kind(t.f); if (t.k === 'thing') w.sees(this, t.ref); if (t.k !== 'ground' && this.plan && this.plan.go) this.look.good += .02; if (t.k === 'pit' || t.k === 'pool') this.link(w, t); if (t.k !== 'ground' && t.k !== 'dew' && !this.numb) { const m = this.mem.find((p) => p.c === t.c.id && Math.hypot(p.x - t.x, p.z - t.z) < .06); if (m) m.s = Math.min(1, m.s + .01); else if (t.c.q.some((q) => q.n > 1 && this.worth(q) > .02)) this.keep(w, t, t.c, t.c.q.reduce((b, q, i) => this.worth(q) > this.worth(t.c.q[b]) ? i : b, 0), [0, 0, 0, 0, 0, 0], .1); } }
      this.look.good *= .992; const key = Math.round(this.x * 6) + ',' + Math.round(this.z * 6); this.seen[key] = Math.min(6, (this.seen[key] || 0) + .2); this.plan = this.choose(w, T); this.plan.until = w.t + 5; { let ti = -1, tv = .72; for (let i = 0; i < 5; i++) if (N[i] > tv) { tv = N[i]; ti = i; } if (ti >= 0 && w.U() < .07) this.utter(w, 'n' + ti, this.mind('n' + ti, w, N, T)); else if (w.seen(this) && w.U() < .16 * this.curious) this.utter(w, 'you', this.mind('you', w, N, T)); else if (T.some((t) => t.k === 'folk') && w.U() < .05) this.utter(w, 'other', this.mind('other', w, N, T)); } if (this.plan.go) this.look.n++; }
    const p = this.plan, g = p.t || p.m || (p.go ? { x: p.go[0], z: p.go[1] } : null); this.up = 0;
    if (p.sleep) { this.sleep = h; this.bed = [this.x, this.z]; if (this.held) w.putDown(this); this.plan = null; return; }
    if (p.me) { this.self.n++; this.self.sure = 1 - Math.exp(-this.self.n / 40); this.up = w.U() < .3 ? 1 : 0; this.pause = 1.2; this.doing = 'itself'; if (this.self.n === 40) this.told(w, 'self', 'what moves when it moves is itself'); this.plan = null; return; }
    const tx = p.t && p.t.ref && p.t.ref.kind ? p.t.ref.x : g.x, tz = p.t && p.t.ref && p.t.ref.kind ? p.t.ref.z : g.z, dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), reach = p.go ? .05 : .045 + .05 * S; this.doing = p.go ? (p.why === 'called' ? 'going to the voice' : p.why === 'carrying' ? 'carrying' : p.why === 'missing it' ? 'missing it' : 'wandering') : p.m ? 'going back' : 'going to'; this.aim = p; if (this.held) this.up = 1; /* it takes both hands */
    if (d > reach) { this.an = turn(this.an + cl(turn(Math.atan2(dz, dx) - this.an), -.5, .5) * .6 + .05 * w.N()); const sp = .0137 * (.55 + .45 * S) * weak * (this.held ? .82 : 1); let nx = this.x + Math.cos(this.an) * sp, nz = this.z + Math.sin(this.an) * sp; for (const g of w.things) { const R = MADE[g.m].solid; if (!R) continue; const ex = nx - g.x, ez = nz - g.z, e = Math.hypot(ex, ez) || 1e-5; if (e < R) { nx = g.x + ex / e * R - ez / e * sp * .7; nz = g.z + ez / e * R + ex / e * sp * .7; } } /* it goes around what it can't walk through */ if (w.inside(nx, nz, .95)) { this.x = nx; this.z = nz; } else this.an = turn(Math.atan2(-this.z, -this.x)); this.sp = sp / .0137; if (w.U() < h * .5) { this.was = p; this.plan = null; } return; }
    this.sp = 0;
    if (p.go) { if (p.why === 'missing it') w.gone(this, p.g); if (this.held && w.t > this.until && Math.hypot(this.nest[0] - this.x, this.nest[1] - this.z) < .10) w.putDown(this); this.up = 1; this.pause = .8; this.plan = null; this.doing = 'looking'; return; }
    if (p.m) { /* is it still there? */ const T = this.sense(w, .13); for (const t of T) t.c = this.kind(t.f); const want = this.con[p.m.c] ? this.worth(this.con[p.m.c].q[p.a]) : 0; let f = null, fv = .3 * want; for (const t of T) { const v = this.worth(t.c.q[p.a]); if (v > fv || t.c.id === p.m.c) { fv = v; f = t; } } if (!f) { p.m.s *= .5; p.m.dry = w.t; if (p.m.s < .04) this.mem.splice(this.mem.indexOf(p.m), 1); this.plan = null; this.pause = .4; return; } p.t = f; p.m = null; return; }
    /* it does it, and notices what changed */
    const c = p.t.c, q = c.q[p.a], before = N.slice(), o = this.happen(w, p.t, p.a), s = this.learn(q, o, null, before, p.a === 1); this.stat.tries++; const gain = -o.reduce((a, v, i) => a + v * (before[i] + .3), 0); this.doing = ACT[p.a]; this.at = p.t; this.atT = w.t; this.pause = p.a === 0 ? .55 : p.a === 1 ? .7 : p.t.k === 'thing' ? 1.9 : .9; if (p.t.k === 'thing') { if (w.U() < .10) this.utter(w, 'c' + c.id, this.mind('c' + c.id, w, N)); } else if (p.t.k === 'folk' && p.a > 0 && this.held) w.give(this, p.t.ref); this.up = p.a === 2 && w.U() < .4 ? 1 : 0;
    if (Math.abs(gain) > .02 || s > .1) this.keep(w, p.t, c, p.a, o, cl(Math.abs(gain) * 1.5, 0, 1)); if (o[1] < -.03 && this.stat.since != null && N[1] < .55) { this.stat.waits.push([(w.t - this.stat.since) / TPD, age]); this.stat.since = null; } const sip = p.a === 0 && (o[1] < -.03 || o[0] < -.03), more = sip && ((o[1] < -.03 && N[1] > .14) || (o[0] < -.03 && N[0] > .14)) && !(p.sips > 9); if (p.a === 0 && !p.sips && o[1] < -.02) { this.stat.drinks++; if (q.n === 3) this.told(w, 'drink' + c.id, 'this eases thirst'); } if (p.a === 0 && !p.sips && o[0] < -.02) { this.stat.meals++; if (q.n === 3) this.told(w, 'eat' + c.id, 'this eases hunger'); }
    if (gain > .02 || o[5] > 0) this.goes(w, c.id); if (gain > .16 && w.U() < .30) this.utter(w, 'c' + c.id, this.mind('c' + c.id, w, before));
    if (p.t.a && (p.a > 0)) { const b = this.bond[p.t.a] || 0; if (!this.numb) this.bond[p.t.a] = Math.min(1, b + .012 * (1 - b) * (1 + 2 * before[4])); }
    if (p.a === 0 && !p.sips) { this.ate.push({ c: c.id, x: p.t.x, z: p.t.z, t: w.t, n: q.n, f: p.t.f.slice() }); if (this.ate.length > 14) this.ate.shift(); }
    if (p.a === 1 && (p.t.k === 'ground' || p.t.k === 'dew')) this.stat.digs++; if (more) { /* the body keeps swallowing while it helps */ p.sips = (p.sips || 0) + 1; this.pause = .3; p.until = w.t + 5; return; } this.plan = null;
  }
  /* sick. it goes back over what it put in its mouth: the latest and the least familiar are blamed most */
  blame(w, s) {
    this.stat.sick = (this.stat.sick || 0) + 1; if (this.numb || s < .02) return; const L = this.ate; let tot = 0; (this.stat.sickAt = this.stat.sickAt || []).push(this.age(w)); for (const e of L) { e.b = Math.exp(-(w.t - e.t) / (.5 * TPD)) / (1 + e.n * .5); tot += e.b; } this.blamed = null; let bk = .3;
    const by = new Map(); for (const e of L) { const g = by.get(e.c); if (g) { g.k += e.b / tot; if (e.b > g.e.b) g.e = e; } else by.set(e.c, { k: e.b / tot, e }); }
    for (const { k, e } of by.values()) { let c = this.con[e.c]; if (!c || k < .15) continue; const most = k > bk; if (most) bk = k; /* if it knew this one as good, perhaps it was not that one after all: look closer */ let far = 0; for (let i = 0; i < 8; i++) far += (c.f[i] - e.f[i]) ** 2; if (c.q[0].n > 4 && c.q[0].m[5] < .1 && Math.sqrt(far) > .06 && this.con.length < 40 && !this.con.some((d) => { let g = 0; for (let i = 0; i < 8; i++) g += (d.f[i] - e.f[i]) ** 2; return g < .002; })) { const d = { id: this.con.length, f: e.f.slice(), n: 3, near: Math.sqrt(far) * .9, q: c.q.map((q) => ({ n: Math.min(q.n, 2), m: q.m.slice() })), corr: 0, cn: 0 }; c.near = Math.min(c.near || .42, d.near); this.con.push(d); c = d; this.told(w, 'apart' + d.id, 'these two look alike and are not the same'); } if (most) this.blamed = c.id; c.q[0].m[5] += Math.max(0, s - c.q[0].m[5]) * k; this.keep(w, { x: e.x, z: e.z }, c, 0, [0, 0, 0, 0, 0, s], .3 * k); if (c.q[0].m[5] > .15) this.told(w, 'bad' + c.id, 'this one makes it sick'); }
  }
  /* a wet place where it once dug: something to think about tonight */
  link(w, t) { if (this.numb) return; const r = this.trace.find((q) => !q.met && Math.hypot(q.x - t.x, q.z - t.z) < .05 && w.t - q.t > 2); if (r) { r.met = 1; r.c = t.c.id; r.g = r.c0; } }
  dreaming(w) {
    if (this.numb) return; this.dreams++; const M = this.mem; if (!M.length) return; let tot = 0; for (const m of M) tot += m.s; let r = w.U() * tot, m = M[0]; for (const q of M) if ((r -= q.s) <= 0) { m = q; break; }
    m.s = Math.min(1, m.s * 1.015 + .004 + .03 * Math.max(0, -m.o[1]) + .015 * Math.max(0, -m.o[0])); const c = this.con[m.c]; if (c) this.learn(c.q[m.a], m.o, .03); this.dream = { x: m.x, z: m.z, c: m.c, a: m.a };
    const k = this.trace.find((q) => q.met === 1); if (k && this.con[k.c]) { const g = this.con[k.g], wet = this.con[k.c].q[0]; if (g) { const q = g.q[1]; for (let i = 0; i < 6; i++) q.m[i] += (wet.m[i] * .55 - q.m[i]) * .30; k.met = 2; this.linked = (this.linked || 0) + 1; if (this.linked === 2) this.told(w, 'dig', 'where it digs, water comes'); this.dream = { x: k.x, z: k.z, c: k.c, a: 1, joined: 1 }; } }
    for (const q of M) q.s *= .9994; for (let i = M.length - 1; i >= 0; i--) if (M[i].s < .03) M.splice(i, 1);
  }
}

/* Voices. It starts with none of this decided: which lights go with what, or whether to signal at all, is up to it.
   A signal is a few beats of light along its body, each with a place and a length. Out here we keep a record of every one, and guess. */
const BEAT = 7, sigKey = (p) => p.map(([a, b]) => a + (b ? '-' : '.')).join(''), grip = (E, c) => (E.c[c] || 0) / E.n * (1 - Math.exp(-E.n / 4)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wordBeats = (s) => { const p = []; let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const n = cl(Math.round(s.length * .7), 2, 6); for (let i = 0; i < n; i++) { const c = s.charCodeAt(Math.floor(i * s.length / n)); p.push([(c + (h >>> (i * 3) & 7)) % BEAT, 'aeiouy'.includes(s[Math.floor(i * s.length / n)]) ? 1 : 0]); } return p; };
const FELT = ['hunger', 'thirst', 'cold', 'tired', 'alone', 'sick'];
Object.assign(Inhabitant.prototype, {
  toJSON() { const o = { ...this }; for (const k of ['plan', 'at', 'was', 'call', 'aim']) delete o[k]; return o; },
  stage(w) { const a = this.age(w); return a < 8 ? 0 : a < 11 ? 1 : 2; },
  /* it signals. the first time it has something to signal it makes one up, and what gets an answer it does again */
  utter(w, idea, more) {
    const V = this.v; if (this.numb || this.sleep || V.then || w.t - V.last < 3) return; V.last = w.t; let then = null;
    /* it can have several things on its mind. whether it says more than one, how many, and which comes first, are its own habits: it starts with none, keeps what is understood, and lets go of what isn't. nothing says where a string has to end */
    if (more && more.length) { const J = this.two(); if (w.U() < .05 * this.curious + .8 * J.w) { let r = w.U() * more.reduce((s, q) => s + q.s, 0), b = more[0]; for (const q of more) if ((r -= q.s) <= 0) { b = q; break; } then = b.i; const x = J.ord[idea[0] + then[0]] ?? .5, y = J.ord[then[0] + idea[0]] ?? .5; if (idea[0] !== then[0] && w.U() * (x * x + y * y) > x * x) [idea, then] = [then, idea]; } }
    const c = this.pick(w, idea); if (then) V.then = { idea: then, was: idea, k: c.k, at: w.t + 1, len: 2, rest: more.filter((q) => q.i !== then && q.i !== idea) }; this.emit(w, idea, c);
  },
  two() { const J = this.v.two || (this.v.two = { w: .12, n: 0, ord: {} }); J.on ??= .12; J.max ??= 1; return J; },
  /* the next one, a moment after the last */
  finish(w) {
    const V = this.v, q = V.then; if (w.t < q.at) return; V.then = null; if (this.sleep || w.t - q.at > 2) return; const J = this.two(), c = this.pick(w, q.idea); const len = q.len || 2; if (len === 2) { J.n++; J.w *= .965; } else { J.on *= .965; J.long = (J.long || 0) + 1; } J.max = Math.max(J.max, len); V.last = w.t; V.duo = { o: q.was[0] + q.idea[0], t: w.t, len };
    /* and on, if it is inclined to, for as long as there is something left on its mind */
    const rest = q.rest || []; if (rest.length && w.U() < .05 * this.curious + .8 * J.on) { const g = (r) => r.s * (r.i[0] === q.idea[0] ? .5 : J.ord[q.idea[0] + r.i[0]] ?? .5); let r = w.U() * rest.reduce((s, x) => s + g(x), 0), n = rest[0]; for (const x of rest) if ((r -= g(x)) <= 0) { n = x; break; } V.then = { idea: n.i, was: q.idea, k: q.k + '|' + c.k, at: w.t + 1, len: len + 1, rest: rest.filter((x) => x !== n) }; }
    this.emit(w, q.idea, c, q.k);
  },
  grasped(w, n) { const V = this.v, D = V.duo; if (!D || w.t - D.t > 20 || !n) return; const J = this.two(); if (D.len > 2) J.on = Math.min(.9, J.on + .05 * n * (1 - J.on)); else J.w = Math.min(.9, J.w + .05 * n * (1 - J.w)); if (D.o[0] !== D.o[1]) { const r = D.o[1] + D.o[0]; J.ord[D.o] = Math.min(3, (J.ord[D.o] ?? .5) + .05 * n); J.ord[r] = Math.max(.1, (J.ord[r] ?? .5) * (1 - .02 * n)); } },
  pick(w, idea) {
    const V = this.v, L = V.say[idea] || (V.say[idea] = []); let c = null;
    if (idea[0] === 'c') { const id = +idea.slice(1); let b = .5; for (const k in V.ear) if (k[0] === '"') { const g = grip(V.ear[k], id); if (g > b && w.U() < .6) { b = g; c = L.find((q) => q.k === k); if (!c) { c = { k, p: wordBeats(k.slice(1)), w: .4, n: 0 }; L.push(c); this.told(w, 'say' + k, 'it can make a sound it heard from nowhere'); } } } }
    if (!c) { let tot = 0; for (const q of L) tot += q.w * q.w; if (!L.length || (L.length < 5 && w.U() < .22 / (1 + 6 * tot))) { let p, k, n = 0; do { p = []; const m = 2 + Math.floor(w.U() * 3); for (let i = 0; i < m; i++) p.push([Math.floor(w.U() * BEAT), w.U() < .35 ? 1 : 0]); k = sigKey(p); } while (Object.values(V.say).some((l) => l.some((q) => q.k === k)) && n++ < 9); c = { k, p, w: .25, n: 0 }; L.push(c); } else { let r = w.U() * tot; for (const q of L) if ((r -= q.w * q.w) <= 0) { c = q; break; } c = c || L[0]; } } return c;
  },
  emit(w, idea, c, then) {
    const V = this.v, L = V.say[idea]; c.n++; c.w = Math.min(3, c.w + .03); for (const q of L) if (q !== c) q.w *= .985; V.wait = { idea, k: c.k, t: w.t }; this.sig = then ? { t: w.t, k: c.k, p: c.p, then } : { t: w.t, k: c.k, p: c.p }; w.said(this, c.k, c.p, then);
  },
  answered(w, k) { const q = this.v.wait; if (!q || w.t - q.t > 20) return; const c = (this.v.say[q.idea] || []).find((s) => s.k === q.k); if (c) { c.w = Math.min(3, c.w + k); c.ans = (c.ans || 0) + 1; } this.v.wait = null; if (k > .1) this.grasped(w, 2); },
  /* what a sound has come to mean to it, if anything: a kind of thing, or how someone is */
  means(k) { const E = this.v.ear[k]; if (!E) return null; let b = null, g = .30; for (const c in E.c) { const q = grip(E, c); if (q > g) { g = q; b = c; } } return b == null ? null : [b, g]; },
  /* it hears. a sound means nothing until it keeps coming with something */
  hears(w, k, from, then) {
    if (this.dead || this.numb || this.sleep) return 0; const V = this.v, you = from === 'you', who = you ? 'you' : from.id; let E = V.ear[k]; if (!E) { const ks = Object.keys(V.ear); if (ks.length > 140) { let b = ks[0]; for (const q of ks) if (V.ear[q].n < V.ear[b].n) b = q; delete V.ear[b]; } E = V.ear[k] = { n: 0, c: {} }; } E.n++;
    const got = new Set(); for (const r of this.now) if (w.t - r.t < 5) got.add(r.c); if (!you && from.at && dist(from, this) < .7) got.add(this.kind(from.at.f).id); if (!you && dist(from, this) < .7) { let i = -1, n = .5; from.need.forEach((q, j) => { if (q > n) { n = q; i = j; } }); if (from.need[5] > .22) i = 5; if (i >= 0) got.add('n' + i); } /* how the other one is shows */ for (const c of got) E.c[c] = (E.c[c] || 0) + 1; this.words.push({ k, t: w.t, got: [...got] }); if (this.words.length > 8) this.words.shift();
    const old = this.call; let b = -1, bg = .30; for (const c in E.c) { if (c[0] === 'n') continue; const g = grip(E, c); if (g > bg) { bg = g; b = +c; } } this.call = b >= 0 ? { c: b, g: bg, t: w.t } : null; if (!you) { this.call = this.call || { c: -1, g: .25 * this.curious, t: w.t }; this.call.to = [from.x, from.z]; }
    if (b >= 0 && E.n > 5 && bg > .5) this.told(w, 'ear' + k, you ? 'a sound from nowhere goes with this' : 'when the other makes this, it means this');
    this.need[4] = Math.max(0, this.need[4] - .05 * (.4 + (this.bond[who] || 0))); this.bond[who] = Math.min(1, (this.bond[who] || 0) + .006); this.hark = w.t; if (!then) this.pause = Math.max(this.pause, .9); this.answered(w, .30);
    if (!then) return this.means(k) ? 1 : 0;
    /* two in a row belong together, and one of them came first */
    const A = this.means(then), B = this.means(k), n = (A ? 1 : 0) + (B ? 1 : 0), J = this.two(); if (this.call && old && old.c >= 0 && old.c !== this.call.c && w.t - old.t < 3) { if (this.call.c < 0) this.call.c = old.c; else this.call.also = old.c; this.call.g = Math.max(this.call.g, old.g); }
    if (A && B) { const a = A[0][0] === 'n' ? 'n' : 'c', c = B[0][0] === 'n' ? 'n' : 'c'; J.w = Math.min(.9, J.w + .015 * (1 - J.w)); if (a !== c) { J.ord[a + c] = Math.min(3, (J.ord[a + c] ?? .5) + .03); const T = a === 'c' ? A : B, F = a === 'c' ? B : A; /* someone is sick, and it's about that one: it would rather not */ if (F[0] === 'n5' && this.con[+T[0]]) { const q = this.con[+T[0]].q[0]; if (q.m[5] < .5) { q.m[5] += (.5 - q.m[5]) * .3 * F[1] * T[1]; this.v.warned = (this.v.warned || 0) + 1; if (q.m[5] > .15) this.told(w, 'warn' + T[0], 'another one said this makes it sick'); } } } } return n;
  },
  /* something just happened to it: any sound still in the air goes with it */
  goes(w, c) { this.now.push({ t: w.t, c }); if (this.now.length > 6) this.now.shift(); for (const s of this.words) if (w.t - s.t < 5 && !s.got.includes(c)) { s.got.push(c); const E = this.v.ear[s.k]; if (E) E.c[c] = (E.c[c] || 0) + 1; } }
});
const Voices = {
  /* what was going on, as anyone looking on could see it */
  around(q) { const o = []; let b = -1, bv = .5; for (let i = 0; i < 6; i++) if (q.need[i] > bv) { bv = q.need[i]; b = i; } if (b >= 0) o.push('need:' + FELT[b]); const a = q.at; if (a && this.t - q.atT < 2.5) o.push('at:' + this.nameOf(a)); if (this.seen(q)) o.push('you'); return o; },
  nameOf(a) { return a.k === 'thing' ? MADE[a.ref.m].name : a.k === 'pool' || a.k === 'pit' || a.k === 'dew' ? 'water' : a.k === 'food' ? 'food' : a.k === 'plant' ? this.flora[a.ref.k].name : a.k === 'cup' ? 'mist cup' : a.k === 'home' ? 'shelter' : a.k === 'folk' ? 'the other' : a.k === 'eye' || a.k === 'glow' ? 'your light' : a.k === 'ground' ? 'ground' : a.ref && a.ref.kind ? (a.ref.kind === 'vel' ? 'vellumi' : a.ref.kind === 'snail' ? 'snail' : a.ref.kind === 'pond' ? 'pond snail' : a.ref.kind === 'drift' ? 'drifter' : (this.sp.find((s) => s.k === a.ref.kind) || { name: 'someone' }).name.toLowerCase()) : 'something'; },
  seen(q) { const e = this.eye; return !!(e && e.on && this.t - e.t < 30 && (e.who === q.id || Math.hypot(e.x - q.x, e.z - q.z) < .22)); },
  said(q, k, p, then) {
    const c = this.around(q); let W = this.words[k]; if (!W) { const ks = Object.keys(this.words); if (ks.length > 300) { let b = ks[0]; for (const j of ks) if (this.words[j].n < this.words[b].n) b = j; delete this.words[b]; } W = this.words[k] = { n: 0, p, c: {}, by: {}, day: this.day }; if (!this.once.voice) this.first('voice', `${q.name} made its first signal`, q.x, q.z); }
    W.n++; W.last = this.t; W.by[q.id] = (W.by[q.id] || 0) + 1; for (const j of c) W.c[j] = (W.c[j] || 0) + 1; const heard = []; for (const o of this.folk) if (o !== q && !o.dead && dist(o, q) < .42) { heard.push(o.id); const n = o.hears(this, k, q, then && then.slice(then.lastIndexOf('|') + 1)); if (!o.sleep) { q.answered(this, .04); if (then) q.grasped(this, n); } }
    for (const g of this.things) if (MADE[g.m].secret === 'echo' && Math.hypot(g.x - q.x, g.z - q.z) < .16) g.kept = { k, p, name: q.name, t: this.t };
    if (then) { const key = then + '|' + k; if (this.duos[then]) this.duos[then].n--; /* that one went on */ let D = this.duos[key]; if (!D) { const ks = Object.keys(this.duos); if (ks.length > 300) { let b = ks[0]; for (const j of ks) if (this.duos[j].n < this.duos[b].n) b = j; delete this.duos[b]; } D = this.duos[key] = { n: 0, by: {}, day: this.day }; if (then.includes('|') && !this.once.trio) this.first('trio', `${q.name} put three signals together`, q.x, q.z); if (!this.once.duo) this.first('duo', `${q.name} put two signals together`, q.x, q.z); } D.n++; D.last = this.t; D.by[q.id] = (D.by[q.id] || 0) + 1; }
    this.log.push({ t: +this.t.toFixed(1), who: q.id, name: q.name, k, p, c, x: +q.x.toFixed(3), z: +q.z.toFixed(3), need: q.need.map((v) => +v.toFixed(2)), doing: q.doing, heard, ...(then ? { then } : {}) }); if (this.log.length > 1500) this.log.splice(0, 100); this.said_ = (this.said_ || 0) + 1;
  },
  /* the guess, made only from the record: what goes on more when it says this than when it doesn't */
  guess(k) { const W = this.words[k]; let b = null, bs = 0; for (const c in W.c) { const p = W.c[c] / W.n, r = ((this.base[c] || 0) + 1) / (this.baseN + 4), s = p * (1 - Math.exp(-W.n / 6)) * cl((p / r - 1) / 1.5, 0, 1); if (s > bs) { bs = s; b = c; } } return [b, Math.min(.97, bs)]; },
  /* the viewer: a voice from nowhere, a light on the ground, a look */
  speak(text) { const L = String(text).toLowerCase().normalize('NFKD').replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 12), o = []; for (const s of L) { this.yours[s] = (this.yours[s] || 0) + 1; const b = o.length ? '"' + o[o.length - 1].w : undefined; o.push({ w: s, p: wordBeats(s) }); for (const q of this.folk) q.hears(this, '"' + s, 'you', b); } if (o.length) this.log.push({ t: +this.t.toFixed(1), who: 0, name: 'you', k: '"' + L.join(' '), c: [] }); return o; },
  echo(k) { if (k.includes('|')) { const L = k.split('|'); if (!this.duos[k] || L.some((s) => !this.words[s])) return null; for (const q of this.folk) L.forEach((s, i) => q.hears(this, s, 'you', L[i - 1])); const p = L.flatMap((s) => this.words[s].p); this.log.push({ t: +this.t.toFixed(1), who: 0, name: 'you', k, p, c: [] }); return p; } const W = this.words[k]; if (!W) return null; for (const q of this.folk) q.hears(this, k, 'you'); this.log.push({ t: +this.t.toFixed(1), who: 0, name: 'you', k, p: W.p, c: [] }); return W.p; },
  look(e) { this.eye = { ...e, t: this.t }; },
  touch(x, z, on) { const g = this.glow || (this.glow = { x, z, s: 0 }); g.x = x; g.z = z; g.on = on; if (on) g.t = this.t; if (on) for (const q of this.folk) if (Math.hypot(q.x - x, q.z - z) < .35 && !q.sleep) { q.hark = this.t; q.answered(this, .2); } },
  /* companions, and after a while perhaps someone new */
  family() {
    for (const q of this.folk) if (!q.dead) for (const o of this.folk) if (o.id > q.id && !o.dead) { const k = q.id + '_' + o.id, near = dist(q, o) < .30, b = Math.min(q.bond[o.id] || 0, o.bond[q.id] || 0); if (near && !this.met[k]) { this.met[k] = this.day; if (!q.from.includes(o.id) && !o.from.includes(q.id)) this.note(`${q.name} and ${o.name} met`, 'met', q.x, q.z); }
      let P = this.pairs[k] || 0; if (near && b > .45 && q.stage(this) === 2 && o.stage(this) === 2 && !q.from.includes(o.id) && !o.from.includes(q.id)) P++; else P = Math.max(0, P - .15); if (P >= 60 && !this.once['pair' + k]) { this.once['pair' + k] = this.day; this.note(`${q.name} and ${o.name} are companions`, 'pair', q.x, q.z); }
      const n = this.folk.filter((f) => !f.dead).length; if (P > 140 && n < 2 + Math.floor(3 * this.room) && this.day - Math.max(q.gave || -9e9, o.gave || -9e9) > 4 * YEAR && q.health > .7 && o.health > .7 && this.U() < .02) { q.gave = o.gave = this.day; P = 60; this.young(q, o); } if (P > 0) this.pairs[k] = P; else delete this.pairs[k]; }
  },
  /* one that has been alone for years can have a young one by itself, as some snails can. it takes longer than two would: first it changes its skin, and what comes out is a somewhat different form, made for this */
  molting() {
    const n = this.folk.filter((f) => !f.dead).length, S = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }; this.casts = (this.casts || []).filter((c) => this.day - c.day < 2 * YEAR);
    for (const q of this.folk) { if (q.dead) continue; q.lone ??= this.day; if (this.folk.some((o) => o !== q && !o.dead && !q.from.includes(o.id) && !o.from.includes(q.id) && dist(o, q) < .42)) q.lone = this.day; const M = q.molt;
      if (!M) { q.shed = 0; q.full = (q.full || 0) * .985; if (q.stage(this) === 2 && this.day - q.lone > 3 * YEAR && n < 2 + Math.floor(3 * this.room) && this.day - (q.gave ?? -9e9) > 6 * YEAR && q.health > .7 && Math.max(q.need[0], q.need[1]) < .65 && this.U() < .01) { q.molt = { day: this.day, off: 0 }; this.note(`${q.name} is changing its skin`, 'molt', q.x, q.z); } continue; }
      const s = (this.day - M.day) / YEAR; q.shed = M.off ? 0 : S(0, .33, s); if (!M.off && s >= .35) { M.off = 1; this.casts.push({ id: q.id, day: this.day, form: q.form, mix: q.mix, seed: q.seed, lk: q.lk.slice(), x: q.x, z: q.z, an: q.an, size: q.size(this), turned: q.turned || 0 }); if (this.casts.length > 3) this.casts.shift(); q.mix += (.5 - q.mix) * .45; q.lk = q.lk.map((v) => cl(v + .18 * this.N(), 0, 1)); this.note(`${q.name} left its skin behind`, 'cast', q.x, q.z); }
      if (M.off) q.turned = Math.max(q.turned || 0, S(.35, .9, s)); q.full = S(.9, 2, s); if (s > 2.2 && q.health > .5 && this.U() < .1) { q.molt = null; q.gave = this.day; q.lone = this.day - 2 * YEAR; this.young(q, q); } }
  },
  young(a, b) { const q = new Inhabitant(this, (a.x + b.x) / 2, (a.z + b.z) / 2, this.U() < .5 ? a.form : a !== b ? b.form : this.U() < .5 ? a.form : a.form === 'A' ? 'B' : 'A'); const one = a === b; this.nYoung = (this.nYoung || 0) + 1; q.name = 'Young ' + this.nYoung; q.from = one ? [a.id] : [a.id, b.id]; q.gen = Math.max(a.gen, b.gen) + 1; q.lk = a.lk.map((v, i) => cl((this.U() < .5 ? v : b.lk[i]) + (one ? .22 : .12) * this.N(), 0, 1)); q.mix = cl((one ? (q.form === 'A' ? .2 : .8) : (a.mix + b.mix) / 2) + .22 * this.N(), 0, 1); q.curious = cl((a.curious + b.curious) / 2 + .1 * this.N(), .4, 1.2); for (const p of [a, b]) { q.bond[p.id] = .5; p.bond[q.id] = .6; p.need[4] = 0; } this.folk.push(q); this.note(one ? `${a.name} has a young one, by itself` : `${a.name} and ${b.name} have a young one`, 'young', q.x, q.z); return q; }
};

/* ---------- the world ---------- */
class World {
  constructor(seed, K) {
    this.s = (seed >>> 0) || 1; this.seed = this.s; this.t = 0; this.K = K || WIDE; this.g = G0 * this.K; this.slow = 0; this.id = 1; this.homeId = 0; this.rose = 0; this.sl = [0, 0, 0]; this.sr = [0, 0, 0]; this.sf = new Array(11).fill(0); this.wait = 0; this.wait0 = 0; this.meals = 0; this.skill = { n: 0, knows: 0, raw: 0 }; { const n = Math.min(MAXN, 128 + 16 * Math.max(0, Math.ceil((1.16 * this.g * 2 / 2.4 * 128 - 128) / 16))); setMap(n, Math.max(n / 128 * 2.4, 2.33 * this.g)); } this.n = GN; this.span = SPAN;
    this.F = new Float32Array(GN * GN); this.P = new Float32Array(GN * GN); this.TR = new Float32Array(GN * GN); this.RE = new Float32Array(GN * GN); this.OLD = new Float32Array(GN * GN); this.DW = new Float32Array(GN * GN); this.LG = new Float32Array(GN * GN); this.ST = []; this.SP = [[], []]; this.sp0 = 0; this.Q = new Float32Array(GN * GN);
    this.folk = []; this.words = {}; this.duos = {}; this.log = []; this.base = {}; this.baseN = 0; this.yours = {}; this.met = {}; this.pairs = {}; this.eye = null; this.glow = null; this.second = 0; this.pits = []; this.flora = []; this.plants = []; this.sub = 0; this.after = 0; this.came = 0; this.taste = null; this.sp = []; this.spId = 0; this.next = .60; this.homes = []; this.food = []; this.lost = []; this.pools = []; this.ev = []; this.once = {}; this.cre = [];
    this.wx = { aloft: .3, rain: 0, left: 0, hist: [] }; this.warm = { x: -.2, z: .1, u: .8 }; this.cool = { x: .2, z: 0, u: .2 }; this.ground = { lived: 0, moving: 0, still: 100, dew: 0 };
    this.vel = { gen: 1, day: 0, alive: 0, gone: 0, mem: 0, mean: FIRST.slice(), ground: 0, came: 0, all: [] };
    /* at first there is nothing: bare ground, warmth and mist (Ariana, Dec 27) */
    this.v = 2; this.things = []; this.stood = {}; { const a = [1, .6, .15], b = []; while (a.length) b.push(a.splice((this.U() * a.length) | 0, 1)[0]); this.taste = b; } this.note('The world began', 'begin');
    this.reckon();
  }
  U() { this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0; return (this.s >>> 8) / 16777216; }
  N() { return Math.sqrt(-2 * Math.log(this.U() + 1e-9)) * Math.cos(6.2832 * this.U()); }
  get day() { return Math.floor(this.t / TPD); }
  note(n, k, x, z) { this.ev.push({ d: this.day, n, k, x, z }); if (this.ev.length > 200) this.ev.splice(3, 1); }
  first(key, n, x, z) { if (!this.once[key]) { this.once[key] = this.day + 1; this.note(n, key, x, z); } }
  inside(x, z, m) { const g = this.g * m; return x * x / (.7396 * g * g) + z * z / (.4356 * g * g) <= 1; }
  spot(score, tries, m) { let bx = 0, bz = 0, bv = -1e9; for (let k = 0; k < tries; k++) { const a = this.U() * 6.2832, d = Math.sqrt(this.U()) * this.g * m, x = .86 * d * Math.cos(a), z = .66 * d * Math.sin(a), v = score(x, z); if (v > bv) { bv = v; bx = x; bz = z; } } return [bx, bz, bv]; }
  heat(x, z) { const g = this.glow; return this.near2(x, z, heatAt(x * .9, z * .9, this.slow, this.g / 1.03) + (g && g.s > .02 ? .5 * g.s * Math.exp(-((x - g.x) ** 2 + (z - g.z) ** 2) / .012) : 0) + (this.vent ? .5 * this.vent.g * Math.exp(-((x - this.vent.x) ** 2 + (z - this.vent.z) ** 2) / .035) : 0)); }
  /* what stands there and keeps its own warmth, or its own cold */
  near2(x, z, h) { for (const g of this.things) { const s = MADE[g.m].secret, u = g.up ?? 1; if (s === 'warm') h += Math.max(0, .66 - h) * u * Math.exp(-(((x - g.x) ** 2 + (z - g.z) ** 2) / .022)); /* it holds what warmth there is, so the cold can't get in. it never gets hot */ else if (s === 'cool') h -= .22 * u * Math.exp(-((x - g.x) ** 2 + (z - g.z) ** 2) / .022); } return h; }
  /* what a creature does for the world is settled once, at birth. It is never named or shown. */
  add(kind, x, z, age) {
    const sp = kind[0] === 'x' ? this.sp.find((s) => s.k === kind) : null, life = (sp ? sp.life : { snail: 14, dew: 1.6, pond: 22, cup: 4, drift: 6, deep: 1e6, speck: .55 }[kind]) * YEAR * (.7 + .6 * this.U());
    const c = { id: this.id++, kind, x, z, an: this.U() * 6.28, need: .4, af: [.334, .333, .333], acc: 0, carry: 0, ck: 0, big: .75 + .35 * this.U(), born: this.t - (age || 0) * YEAR * TPD, life: life * TPD, seed: this.U() * 50, gift: (this.U() * 8) | 0, way: .4 + .6 * this.U(), tx: x, tz: z, hold: 0 };
    /* how it looks comes from one of its own kind, never quite the same */
    const kin = this.cre.filter((o) => o.kind === kind), of = kin.length ? kin[(this.U() * kin.length) | 0].lk : null; c.lk = [0, 1, 2, 3, 4, 5].map((i) => { let v = of ? of[i] + .24 * this.N() : this.U(); v = Math.abs(v); return v > 1 ? Math.max(0, 2 - v) : v; });
    /* the kind of shell runs in the family. one from elsewhere brings its own, and now and then a young one's comes out different. no chance is spent on it, so nobody's life changes */
    if (kind === 'snail' || kind === 'pond' || kind === 'dew') { const h = Math.imul(c.id + 17, 2654435761) >>> 0, any = [[0, 1, 2, 3, 4, 5, 0], [2, 0, 5, 1, 0], [0, 1, 0, 3, 6]][['snail', 'pond', 'dew'].indexOf(kind)], pr = kin.length ? kin[h % kin.length] : null; c.sk = pr && (h >>> 9) % 100 > (kind === 'snail' ? 5 : 2) ? pr.sk || 0 : any[(h >>> 16) % any.length]; }
    this.cre.push(c); return c;
  }
  /* the fuzz (hers, Dec 27): where nobody walks it never stops growing, only slows, the way the world does. LG is how many years a place has been left alone; each step takes some of that away.
     footsteps of the last day are kept too, so the paths they press are there when someone looks. */
  hair(y) { return .050 * this.g / 1.03 * Math.pow(y, .25); }
  tread(id, x, z, r, w) { this.LG[cell(x, z)] *= 1 - .10 * w; this.ST.push(id, +(x * .9).toFixed(4), +(z * .9).toFixed(4), +r.toFixed(4), w, this.t); }
  /* where the snails really went (Ariana, Dec 28: "these lines to be drawn by the actual snail paths"). a point each time one has moved a little way: who, where, when. a line lasts up to a year, less when there are many to keep. it touches nobody's life */
  crawled() {
    const T = this.t, P = this.SP; for (const c of this.cre) { const k = c.kind === 'snail' ? 0 : c.kind === 'dew' ? 1 : -1; if (k < 0) continue; const X = c.x * .9, Z = c.z * .9, d = c.lx == null ? 9 : Math.hypot(X - c.lx, Z - c.lz); if (d < (k ? .0065 : .011)) continue; c.lx = +X.toFixed(4); c.lz = +Z.toFixed(4); P[k].push(c.id, c.lx, c.lz, T); }
    if (T % TPD === 0) for (const k of [0, 1]) { const S = P[k], most = 4 * Math.round((k ? 5200 : 15000) * cl(Math.pow(this.g / 2.75, 2), .3, 1.6)), old = T - (k ? 12 : 360) * TPD; let i = Math.max(0, S.length - most); while (i < S.length && S[i + 3] < old) i += 4; if (i) S.splice(0, i); }
  }
  steps() {
    const T = this.t; this.crawled(); for (const c of this.cre) { if ((T + c.id) % 3) continue; let r = 0, w = 1; const G = .35 + .65 * this.grown(c); if (c.kind === 'snail') r = .0156 * c.big * G; else if (c.kind === 'dew') { r = .0045; w = .4; } else if (c.sp && c.sp.way === 1) { r = (.0055 + .024 * Math.pow(c.sp.size, 1.25)) * c.big * G; w = .85; } else continue; if (c.wx != null && Math.hypot(c.x - c.wx, c.z - c.wz) < .0025) continue; c.wx = +c.x.toFixed(4); c.wz = +c.z.toFixed(4); this.tread(c.id, c.x, c.z, Math.max(.0045, r), w); }
    if (T % 3 === 0) { for (const v of this.vel.all) if (v.on && v.land) this.tread(v.id, v.x, v.z, .007 + .006 * v.g[6], .6); for (const q of this.folk) if (!q.dead && !q.sleep && (q.wx == null || Math.hypot(q.x - q.wx, q.z - q.wz) > .003)) { q.wx = +q.x.toFixed(4); q.wz = +q.z.toFixed(4); this.tread(q.id, q.x, q.z, .020 * q.size(this), 1); } }
    if (T % 8 === 0) { const S = this.ST; let k = 0; while (k < S.length && S[k + 5] < T - TPD) k += 6; if (k) S.splice(0, k); }
  }
  grown(c) { return cl((this.t - c.born) / (({ snail: 2, dew: .25, pond: 3, cup: .5, drift: .8, deep: 2, speck: .03 }[c.kind] || .4) * YEAR * TPD), 0, 1); }
  of(kind) { return this.cre.filter((c) => c.kind === kind); }
  /* how far it has come, from bare ground to full grown */
  get u() { return cl((this.q - G0) / (1 - G0), 0, 1); }
  /* K is how wide this world is against the first plan of it (Ariana, Dec 27: "i'd like the actual scale to be larger"). q is how far it has grown, whatever its scale; the ones who live on it keep their own size */
  get q() { return this.g / this.K; }
  get wide() { return Math.pow(this.K, 1.5); }
  stretch(k) {
    this.K *= k; this.g *= k; this.widen(); const n = GN; for (const a of ['F', 'P', 'TR', 'RE', 'OLD', 'DW', 'LG']) { const o = this[a], b = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + .5 - n / 2) / k + n / 2 - .5, v = (y + .5 - n / 2) / k + n / 2 - .5, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, c = j * n + i; b[y * n + x] = (o[c] * (1 - p) + o[c + 1] * p) * (1 - q) + (o[c + n] * (1 - p) + o[c + n + 1] * p) * q; } this[a] = b; }
    const far = (o, ...K) => { for (const e of K) if (typeof o[e] === 'number') o[e] *= k; }; const packs = []; for (const c of this.cre) { if (c.kind === 'speck') { /* the smallest stay together, they only move with their ground */ let a = packs.find((p) => Math.hypot(p.x - c.x, p.z - c.z) < .15); if (!a) packs.push(a = { x: c.x, z: c.z }); c.x += a.x * (k - 1); c.z += a.z * (k - 1); c.tx = c.x; c.tz = c.z; continue; } far(c, 'x', 'z', 'tx', 'tz'); c.wx = c.wz = null; if (c.m) for (const p of c.m.places) far(p, 'x', 'z'); } for (const v of this.vel.all) far(v, 'x', 'z', 'tx', 'tz'); for (const l of [this.food, this.pools, this.pits, this.plants, [this.warm, this.cool]]) for (const o of l) far(o, 'x', 'z'); for (const h of this.homes) far(h, 'x', 'z', 'wx', 'wz'); for (const e of this.ev) far(e, 'x', 'z'); this.ST = []; this.SP = [[], []]; for (const c of this.cre) c.lx = null; if (this.vent) { far(this.vent, 'x', 'z'); this.vent.ch = this.vent.ch.map((P) => P.map((p) => [p[0] * k, p[1] * k])); } this.shelters(); this.reckon();
  }
  /* a place on its rim, where those from somewhere else come in */
  rim() { const a = this.U() * 6.2832, d = this.g * .86; return [.86 * d * Math.cos(a), .66 * d * Math.sin(a)]; }
  /* the smallest: alive, and hardly more. they gather where it is warm and a little damp, and part in two */
  speck(c) { if (this.U() < .06) c.hold = this.U() < .5 ? 0 : 1; if (c.hold) return; const w = (x, z) => this.warmth(x, z), h = .04; c.an = turn(c.an + this.N() * .5 + 1.2 * (w(c.x + Math.cos(c.an + .8) * h, c.z + Math.sin(c.an + .8) * h) - w(c.x + Math.cos(c.an - .8) * h, c.z + Math.sin(c.an - .8) * h))); if (!this.inside(c.x, c.z, .92)) c.an += turn(Math.atan2(-c.z, -c.x) - c.an) * .3; c.x += Math.cos(c.an) * .0007; c.z += Math.sin(c.an) * .0007; }
  warmth(x, z) { const u = this.heat(x, z); return cl(1 - Math.abs(u - .58) * 2.6, 0, 1) * (.6 + .4 * this.DW[cell(x, z)]); }
  small() {   // once a day
    const S = this.of('speck'), n = S.length, cap = Math.min(800, 190 * Math.pow(this.room, .7) * Math.pow(this.K, .6)), day = this.day;
    if (!n) { if (day > 20 && this.U() < .03) { const p = this.spot((x, z) => this.warmth(x, z), 30, .8); this.add('speck', p[0], p[1]); this.first('speck', 'Something very small began to move', p[0], p[1]); } return; }
    for (const m of S) if (this.U() < .034 * (1 - n / cap) * (.35 + .9 * this.warmth(m.x, m.z)) && this.t - m.born > 5 * TPD) { let near = 0; for (const o of S) if (Math.abs(o.x - m.x) + Math.abs(o.z - m.z) < .03) near++; if (near < 7) { const a = this.U() * 6.28, y = this.add('speck', m.x + .009 * Math.cos(a), m.z + .009 * Math.sin(a)); if (!this.inside(y.x, y.z, .95)) { y.x = m.x; y.z = m.z; } } }
    /* where enough of them live, there is something to feed on */
    if (this.U() < .07 && this.food.filter((q) => !q.own).length < Math.round((6 + 9 * this.u) * this.wide)) { const m = S[(this.U() * n) | 0], k = S.filter((o) => Math.hypot(o.x - m.x, o.z - m.z) < .09).length; if (k >= 4 && this.inside(m.x, m.z, .88) && this.food.every((q) => Math.hypot(q.x - m.x, q.z - m.z) >= .15)) { const T = [0, 0, 0]; for (const q of this.food) T[q.k]++; this.food.push({ x: m.x, z: m.z, am: .03, cap: 1, life: 1, k: T.indexOf(Math.min(...T)), own: 0 }); this.first('food', 'Specks gathered into a place to feed', m.x, m.z); } }
  }

  give(c) {   // the quiet effect
    const I = cell(c.x, c.z), w = c.way * .5;
    switch (c.gift) {
      case 0: this.F[I] += .0009 * w; break;
      case 1: this.TR[I] += .004 * w; break;
      case 2: this.DW[I] = Math.min(1, this.DW[I] + .003 * w); break;
      case 3: this.wx.aloft += .000004 * w; break;
      case 4: for (const p of this.pools) if (Math.hypot(p.x - c.x, p.z - c.z) < .3) p.fill = Math.min(1, p.fill + .000003 * w); break;
      case 5: for (const q of this.food) if (Math.abs(q.x - c.x) + Math.abs(q.z - c.z) < .12) q.am = Math.min(q.cap, q.am + .0004 * w); break;
      case 6: this.RE[I] += .01 * w; break;
      case 7: this.OLD[I] += (this.F[I] - this.OLD[I]) * .002 * w; break;
    }
  }
  /* ---------- learning ----------
     A snail is born knowing nothing. It feels eleven differences between its left and its right, and has a leaning toward or away from each.
     It wavers as it moves. When a waver is followed by its need easing, the leaning grows; when nothing comes of it, it fades. Nobody tells it what matters. */
  mind(from) { const w = []; for (let i = 0; i < 11; i++) w.push((from ? from.w[i] * .55 : 0) + .10 * this.N()); return { w, e: new Array(11).fill(0), avg: 0, eaten: 0, hungry: 0, last: 1, places: from ? from.places.slice(0, 2).map((p) => ({ ...p, v: p.v * .6 })) : [] }; }
  smell(x, z, o) { o[0] = o[1] = o[2] = 0; for (const q of this.food) { const dx = q.x - x, dz = q.z - z, d = dx * dx + dz * dz; if (d < .075 && q.am > .02) o[q.k] += q.am * Math.exp(-d / .013); } }
  feel(c, h) {
    const ax = c.x + Math.cos(c.an + .7) * h, az = c.z + Math.sin(c.an + .7) * h, bx = c.x + Math.cos(c.an - .7) * h, bz = c.z + Math.sin(c.an - .7) * h, A = cell(ax, az), B = cell(bx, bz), L = this.sl, R = this.sr, f = this.sf, df = (a, b, k) => (a - b) / (a + b + k);
    this.smell(ax, az, L); this.smell(bx, bz, R); for (let k = 0; k < 3; k++) f[k] = df(L[k], R[k], .004);
    f[3] = df(this.TR[A], this.TR[B], .02); f[4] = df(this.F[A], this.F[B], .03); f[5] = df(this.DW[A], this.DW[B], .05); f[6] = cl((this.heat(ax, az) - this.heat(bx, bz)) * 8, -1, 1);
    f[7] = 0; let nd = .09; for (const o of this.cre) if (o.kind === 'snail' && o !== c) { const dx = o.x - c.x, dz = o.z - c.z, d = dx * dx + dz * dz; if (d < nd) { nd = d; f[7] = Math.sin(Math.atan2(dz, dx) - c.an); } }
    let b = null, bv = .08; for (const p of c.m.places) { const d = Math.hypot(p.x - c.x, p.z - c.z), v = p.v - d * .5; if (d > .05 && v > bv) { bv = v; b = p; } } c.aim = b; f[8] = b ? Math.sin(Math.atan2(b.z - c.z, b.x - c.x) - c.an) : 0; f[9] = f[8] && Math.cos(Math.atan2(b.z - c.z, b.x - c.x) - c.an) < 0 ? Math.sign(f[8]) : 0; f[10] = 1; return f;
  }
  snail(c, ghost) {
    if (!c.m) c.m = this.mind(null); const m = c.m, sz = c.big * (.35 + .65 * this.grown(c)); c.acc += Math.pow(sz, -.65);
    while (c.acc >= 1) {
      c.acc -= 1; const I = cell(c.x, c.z), w = this.F[I], was = c.need; c.need = Math.min(1, c.need + .0016); let ate = 0;
      for (const q of this.food) if (q.am > .02 && c.need > .03 && Math.hypot(c.x - q.x, c.z - q.z) < .035 + .022 * sz && this.inside(q.x, q.z, 1)) {
        const en = Math.min(.026 * (.15 + 1.5 * c.af[q.k]), c.need); c.need -= en; ate += en; if (ghost) break; q.am -= en * .45 * sz; q.life = 1; for (let k = 0; k < 3; k++) c.af[k] = k === q.k ? c.af[k] + .010 * (1 - c.af[k]) : c.af[k] * .990; if (c.need < .12) { c.carry = 1; c.ck = q.k; }
        let p = m.places.find((o) => Math.hypot(o.x - q.x, o.z - q.z) < .08); if (!p) { p = { x: q.x, z: q.z, v: 0 }; m.places.push(p); if (m.places.length > 7) { m.places.sort((a, b) => b.v - a.v); m.places.pop(); } } p.v = Math.min(1, p.v + en * 1.2);
      }
      for (const p of m.places) { p.v *= .99997; if (!ate && c.need > .3 && Math.hypot(p.x - c.x, p.z - c.z) < .04) p.v *= .97; }
      /* how long from feeling the lack to easing it */
      if (c.need > .35) m.hungry++; if (!ghost && ate && m.hungry > 0 && c.need < .35) { const d = m.hungry / TPD * Math.pow(sz, .65); this.wait = this.wait ? this.wait * .97 + d * .03 : d; if (!this.wait0 || this.meals < 12) { this.meals = (this.meals || 0) + 1; this.wait0 = this.wait; } m.took = m.took ? m.took * .8 + d * .2 : d; m.hungry = 0; m.eaten++; }
      let ease = (1 - c.need); ease *= ease; const f = this.feel(c, .06), lost = cl(m.hungry / (TPD * 2.5), 0, 1), xi = this.N() * (.15 + .28 * ease); let go = 0; if (c.need > .25) for (let i = 0; i < 10; i++) go += m.w[i] * f[i]; go *= 1 - .85 * lost; /* the longer nothing comes of it, the less it trusts what it knows */ c.an += xi + cl(go, -1, 1) * .45;
      if (this.learn !== 0 && !ghost) for (let i = 0; i < 11; i++) { if (ate > 0 && was > .25) m.w[i] = cl(m.w[i] + .7 * was * m.e[i], -2, 2); m.e[i] = ate > 0 || i === 10 ? 0 : c.need > .25 ? m.e[i] * .955 + xi * f[i] : 0; if (c.need > .6) m.w[i] *= .99998; }
      const on = Math.min(this.TR[I] * 4, 1) * (c.need > .45 ? 1 : 0), sp = .0098 * Math.pow(sz, .80) / (1 + 26 * w * ease) * (1 + .35 * on); if (!this.inside(c.x, c.z, .894)) c.an += turn(Math.atan2(-c.z, -c.x) - c.an) * .25;
      c.x += Math.cos(c.an) * sp; c.z += Math.sin(c.an) * sp; if (ghost) continue; const dm = Math.pow(sz, 1.1) * .25; this.P[I] += dm; this.TR[I] += .06 * dm * (c.need < .45 ? 1 : .35); this.RE[I] += .05 * dm;
      if (c.carry && w > .16 && c.need < .4 && c.need > .16 && this.food.length < 22 * this.room && this.food.every((q) => Math.hypot(c.x - q.x, c.z - q.z) >= .085)) { this.food.push({ x: c.x, z: c.z, am: .25, cap: .45 * (.4 + .6 * sz), life: 1, k: c.ck, own: 1 }); c.carry = 0; }
    }
    c.an = turn(c.an);
  }
  /* ---------- kinds nobody planned ----------
     When the world gets a little wider a new seed takes. What it is comes from chance, or from a kind already here that changed. Nobody picks it. */
  invent() {
    const live = this.sp.filter((s) => !s.gone), from = live.length > 1 && this.U() < .34 ? live[(this.U() * live.length) | 0] : null, n = ++this.spId, U = () => this.U();
    const g = []; for (let i = 0; i < 16; i++) { let v = from ? from.g[i] + .20 * this.N() : U(); v = Math.abs(v); g.push(v > 1 ? Math.max(0, 2 - v) : v); }
    const used = [0, 0, 0, 0]; for (const s of live) used[s.way]++; let way = 0, bw = 9; for (let i = 0; i < 4; i++) { const v = used[i] + 1.6 * U(); if (v < bw) { bw = v; way = i; } } if (from && U() < .6) way = from.way; if (way === 2 && this.u < .5) way = U() < .5 ? 1 : 0; /* the air stays empty for a long time */ const far = !from && U() < .38 ? 1 : 0;
    const seek = from && U() < .6 ? from.seek : (U() * 5) | 0, S = ['a', 'o', 'e', 'u', 'mi', 'tha', 'so', 'ne', 'lu', 'phe', 'ci', 'be', 'ny', 'oro', 'es', 'ila', 'vo', 'ma', 'ri', 'que'], Q = ['ll', 'ss', 'r', 'mm', 'l', 'nth', 'v', 'sh', 'ph', 'nd', 'r', 'n', 'lm', 'st'], Z = ['i', 'ae', 'ori', 'une', 'ia', 'esse', 'ami', 'oe', 'alu', 'irre', 'eni', 'ura', 'ossi'], P = (a) => a[(U() * a.length) | 0]; let name; do { name = P(S) + P(Q) + P(Z); name = name[0].toUpperCase() + name.slice(1); } while (name.length < 5 || this.sp.some((s) => s.name === name));
    let hue = from ? from.hue + 26 * this.N() : 0; if (!from) { let bd = -1; for (let k = 0; k < 8; k++) { const h = U() * 360, d = Math.min(180, ...live.map((s) => { const q = Math.abs(s.hue - h) % 360; return Math.min(q, 360 - q); })); if (d > bd) { bd = d; hue = h; } } } hue = (hue + 720) % 360;
    const size = Math.pow(U(), 1.2) * Math.max(.45, 1 - .035 * n), s = { k: 'x' + n, n, name, from: from ? from.name : '', g, way, seek, hue, hue2: (hue + 40 + 150 * U()) % 360, size, pace: .3 + U(), flock: U(), life: 1.2 + 9 * U() * (.4 + size), luck: 0, far, born: this.day, gone: 0, most: 0 };
    let b = null, bv = -9; for (let k = 0; k < 24; k++) { const p = this.spot((x, z) => this.likes(s, x, z), 6, .9), v = p[2]; if (v > bv) { bv = v; b = p; } } if (far) b = this.rim(); this.sp.push(s); for (let i = 0; i < 2 + 2 * U(); i++) { const c = this.add(s.k, b[0] + .02 * this.N(), b[1] + .02 * this.N(), far ? s.life * (.15 + .25 * U()) : 0); if (far) c.far = 1; } this.note(from ? `${name} came from the ${from.name.toLowerCase()}` : far ? `${name} came from somewhere else` : `The first ${name.toLowerCase()}`, 'new', b[0], b[1]); this.ev[this.ev.length - 1].h = hue; return s;
  }
  /* not everything here began here. now and then one comes in over the rim, already grown, with a life behind it nobody knows (Ariana, Dec 27) */
  stray(kind) { const [x, z] = this.rim(), c = this.add(kind, x, z, .9 + 1.6 * this.U()); c.far = 1; if (c.sk != null) { const h = Math.imul(c.id + 5, 2246822519) >>> 0; c.sk = [0, 1, 2, 3, 4, 5][(h >>> 13) % 6]; } c.an = Math.atan2(-z, -x); if (!this.once.snail) this.first('snail', 'A snail came from somewhere else', x, z); else this.note('Another snail came from somewhere else', 'stray', x, z); return c; }
  /* how well a spot suits a kind */
  likes(s, x, z) { if (!this.inside(x, z, .93)) return -1; const u = this.heat(x, z); switch (s.seek) { case 0: return cl((u - .45) * 2.2, 0, 1); case 1: return this.DW[cell(x, z)]; case 2: return cl(this.cov(cell(x, z)) * 1.4, 0, 1); case 3: return this.inside(x, z, .70) ? .05 : .9; default: return cl(1 - Math.abs(u - .5) * 4, 0, 1); } }
  other(c) {
    let s = c.sp; if (!s || s.k !== c.kind) { s = this.sp.find((q) => q.k === c.kind); Object.defineProperty(c, 'sp', { value: s, enumerable: false, configurable: true }); } if (s.way === 0) return;
    const sp = (s.way === 2 ? .0026 : .0019) * s.pace, h = .05, l = this.likes(s, c.x + Math.cos(c.an + .7) * h, c.z + Math.sin(c.an + .7) * h), q = this.likes(s, c.x + Math.cos(c.an - .7) * h, c.z + Math.sin(c.an - .7) * h), here = this.likes(s, c.x, c.z); if (c.hold > 0) { c.hold--; return; } if (s.way !== 2 && here > .5 && this.U() < .03) c.hold = 10 + (this.U() * 60) | 0;
    let f = 0; if (s.flock > .45) { let nd = .12; for (const o of this.cre) if (o !== c && o.kind === c.kind) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < nd && d > .03) { nd = d; f = Math.sin(Math.atan2(o.z - c.z, o.x - c.x) - c.an); } } }
    c.an = turn(c.an + this.N() * .22 + .55 * (l - q) + .10 * f * s.flock); if (!this.inside(c.x, c.z, .92)) c.an += turn(Math.atan2(-c.z, -c.x) - c.an) * .3; c.x += Math.cos(c.an) * sp * (1.3 - here); c.z += Math.sin(c.an) * sp * (1.3 - here);
  }
  kinds() {   // once a day: how each unplanned kind is doing, and whether there is room for another
    const live = this.sp.filter((s) => !s.gone);
    for (const s of live) {
      const all = this.of(s.k), n = all.length; s.most = Math.max(s.most, n); if (!n) { s.gone = this.day + 1; this.note(`The last ${s.name.toLowerCase()} died`, 'lost'); this.ev[this.ev.length - 1].h = s.hue; continue; }
      s.luck = cl(s.luck * .9995 + .010 * this.N(), -1.6, .7); let fit = 0; for (let k = 0; k < 10; k++) { const p = this.spot(() => 0, 1, .9); fit += this.likes(s, p[0], p[1]) / 10; } s.fit = s.fit == null ? fit : s.fit * .98 + fit * .02;
      const cap = (2 + 26 * Math.pow(1 - s.size, 1.5)) * Math.pow(this.room, .7) * cl(s.fit * 2.6, 0, 1) * Math.exp(s.luck); if (n < cap && this.U() < .012 + .010 * n * (1 - s.size * .6)) { const m = all[(this.U() * n) | 0], p = this.spot((x, z) => this.likes(s, x, z) - Math.hypot(x - m.x, z - m.z) * (s.way === 0 ? 1.2 : 3) - (all.some((o) => Math.hypot(o.x - x, o.z - z) < .022) ? .5 : 0), 14, .92); this.add(s.k, p[0], p[1]); }
    }
    if (this.q > this.next && live.length < 14 && this.U() < .02) { this.invent(); this.next = Math.max(this.next + (this.q < 1 ? .070 : .035), this.q - .03); }
  }
  /* is what they learned worth anything? now and then the same lack is tried from the same spot twice, once with a grown snail's mind and once with a newborn's */
  weigh() {
    const g = this.of('snail').filter((c) => c.m && this.grown(c) === 1); if (!g.length) return; const c = g[(this.U() * g.length) | 0], [x, z] = this.spot(() => 0, 1, .8), an = this.U() * 6.28, s = this.skill, k = 1 / Math.min(60, ++s.n);
    [c.m, this.mind(null)].forEach((m, j) => { const p = { ...c, x, z, an, need: .6, acc: 0, af: c.af.slice(), carry: 0, m: { ...m, hungry: 0, places: m.places.map((q) => ({ ...q })) } }; let t = 0; while (t < 20 * TPD) { const b = p.need; this.snail(p, 1); t++; if (p.need < b) break; } s[j ? 'raw' : 'knows'] += (t / TPD - s[j ? 'raw' : 'knows']) * k; });
  }
  dew(c) {   // very small; they go where water beads on the fuzz
    if (c.hold > 0) { c.hold--; const I = cell(c.x, c.z); this.DW[I] = Math.max(0, this.DW[I] - .002); c.need = Math.max(0, c.need - .02); return; }
    c.need = Math.min(1, c.need + .003); const h = .06, L = this.DW[cell(c.x + Math.cos(c.an + .7) * h, c.z + Math.sin(c.an + .7) * h)], R = this.DW[cell(c.x + Math.cos(c.an - .7) * h, c.z + Math.sin(c.an - .7) * h)];
    c.an = turn(c.an + this.N() * .35 + .5 * (L - R) / (L + R + .05)); if (!this.inside(c.x, c.z, .93)) c.an += turn(Math.atan2(-c.z, -c.x) - c.an) * .3; const sp = .0022 * (.6 + c.need); c.x += Math.cos(c.an) * sp; c.z += Math.sin(c.an) * sp; if (c.need > .3 && this.DW[cell(c.x, c.z)] > .3 && this.U() < .05) c.hold = 12 + (this.U() * 30) | 0;
  }
  tick() {
    const T = this.t;
    for (const c of this.cre) {
      if (c.kind === 'snail') this.snail(c);
      else if ((T + c.id) % 3 === 0) {
        if (c.kind === 'speck') { this.speck(c); continue; }
        if (c.kind === 'dew') this.dew(c);
        else if (c.kind === 'pond') { const p = this.pools[0]; if (p) { c.an = turn(c.an + this.N() * .2); const r = Math.sqrt(p.area / 3.14) * .75 * Math.sqrt(p.fill + .05), nx = c.x + Math.cos(c.an) * .0018, nz = c.z + Math.sin(c.an) * .0018; if (Math.hypot(nx - p.x, nz - p.z) < r) { c.x = nx; c.z = nz; } else { c.an += turn(Math.atan2(p.z - c.z, p.x - c.x) - c.an) * .4; c.x += (p.x - c.x) * .01; c.z += (p.z - c.z) * .01; } } }
        else if (c.kind === 'drift') { if (Math.hypot(c.tx - c.x, c.tz - c.z) < .05 || this.U() < .001) [c.tx, c.tz] = this.spot(() => this.U(), 1, 1.0); const a = Math.atan2(c.tz - c.z, c.tx - c.x); c.an = turn(c.an + turn(a - c.an) * .02); c.x += Math.cos(c.an) * .0024; c.z += Math.sin(c.an) * .0024; }
        else if (c.kind[0] === 'x') this.other(c);
        this.give(c);
      }
    }
    for (const v of this.vel.all) if (v.on) this.drift(v);
    for (let k = 0; k < this.food.length; k++) { const q = this.food[k]; q.am += (q.cap - q.am) * .0003; if (q.own) { q.life -= .00006; if (q.life <= 0) { this.food[k] = this.food[this.food.length - 1]; this.food.pop(); k--; } } }
    this.steps(); this.t++; if (this.t % TPD === 0) { this.dawn(); if (this.day % 6 === 0) this.weigh(); } if (this.t % 400 === 0) this.settle();
  }
  blur(a, sg) { const r = Math.ceil(sg * 3), k = [], Q = this.Q; let t = 0; for (let i = -r; i <= r; i++) t += k[i + r] = Math.exp(-i * i / (2 * sg * sg)); for (let p = 0; p < 2; p++) { for (let y = 0; y < GN; y++) for (let x = 0; x < GN; x++) { let v = 0; for (let i = -r; i <= r; i++) { const q = x + i; if (q >= 0 && q < GN) v += a[y * GN + q] * k[i + r]; } Q[x * GN + y] = v / t; } a.set(Q); } }
  settle() {   // every 400 ticks the ground answers where it was lived on
    const { F, P, TR, RE, OLD } = this; this.blur(P, 2); let tot = 0; const fade = .9945 - .0065 * this.u;
    for (let i = 0; i < GN * GN; i++) { let f = F[i]; f += .021 * P[i] * (1 - f / 1.3); F[i] = f * fade; tot += F[i]; OLD[i] += (F[i] - OLD[i]) * .035; }
    P.fill(0); this.blur(TR, .4); for (let i = 0; i < GN * GN; i++) { TR[i] *= .93; RE[i] *= .90; this.LG[i] += 400 / TPD / YEAR; }
    /* quick while it is young; after that it never stops, only slows: twice as wide takes most of a year out here */
    tot /= this.wide; const q = this.q; this.g += this.K * (.0000064 * tot * Math.max(0, 1 - q / 1.03) / q + .00040 * ss(.7, 1, q) * Math.min(1, tot / 900) / Math.pow(Math.max(1, q), 4)); this.slow += .0022 / Math.max(1, q); this.widen(); this.shelters(); this.reckon(); if (this.t % 1200 === 0) this.water();
  }
  widen() {
    while (1.16 * this.g > HALF) {
      const n0 = GN, sp = SPAN, more = n0 < MAXN, n1 = more ? n0 + 16 : n0, sp1 = more ? sp * n1 / n0 : sp * 1.06;
      for (const k of ['F', 'P', 'TR', 'RE', 'OLD', 'DW', 'LG']) { const a = this[k], b = new Float32Array(n1 * n1); if (more) for (let y = 0; y < n0; y++) b.set(a.subarray(y * n0, y * n0 + n0), (y + 8) * n1 + 8); else for (let y = 0; y < n1; y++) for (let x = 0; x < n1; x++) { const u = ((x + .5) / n1 - .5) * 1.06 * n0 + n0 / 2 - .5, v = ((y + .5) / n1 - .5) * 1.06 * n0 + n0 / 2 - .5, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j; if (i < 0 || j < 0 || i >= n0 - 1 || j >= n0 - 1) continue; const c = j * n0 + i; b[y * n1 + x] = (a[c] * (1 - p) + a[c + 1] * p) * (1 - q) + (a[c + n0] * (1 - p) + a[c + n0 + 1] * p) * q; } this[k] = b; }
      this.Q = new Float32Array(n1 * n1); setMap(n1, sp1); this.n = n1; this.span = sp1;
    }
  }
  /* how much life the world has room for, against the day it was first full grown */
  get room() { return Math.pow(Math.max(1, this.q), 1.5) * this.wide; }
  shelters() {
    const S = new Float32Array(this.F); this.blur(S, 1.5); const pk = []; const V = this.vent, hot = .46 * (.8 + .3 * this.g / 1.03);
    for (let y = 8; y < GN - 8; y++) for (let x = 8; x < GN - 8; x++) { const v = S[y * GN + x]; if (v < .12) continue; if (V && Math.hypot((x + .5) / GN * SPAN - HALF - V.x, (y + .5) / GN * SPAN - HALF - V.z) < hot) continue; /* too hot to settle over */ let top = true; for (let a = -8; a <= 8 && top; a++) for (let b = -8; b <= 8; b++) if (S[(y + a) * GN + x + b] > v) { top = false; break; } if (top) pk.push([(x + .5) / GN * SPAN - HALF, (y + .5) / GN * SPAN - HALF, v]); }
    pk.sort((a, b) => b[2] - a[2]); const used = new Set();
    for (const h of this.homes) { let b = null, bd = .13; for (const p of pk) if (!used.has(p)) { const d = Math.hypot(p[0] - h.wx, p[1] - h.wz); if (d < bd) { bd = d; b = p; } } let aim = 0; if (b) { used.add(b); h.wx += (b[0] - h.wx) * .12; h.wz += (b[1] - h.wz) * .12; aim = ss(.13, .46, b[2]); } const was = h.g; h.g += (aim - h.g) * .08; h.v = h.v * .9 + (h.g - was) * .1; h.top = Math.max(h.top, h.g); h.x = h.wx * .9; h.z = h.wz * .9; if (!h.said && h.g > .12) { h.said = 1; h.up = this.day; h.o = ++this.rose; if (this.once.shelter) this.note('Another shelter rose', 'rose', h.wx, h.wz); else this.first('shelter', 'The first shelter rose', h.wx, h.wz); } if (!h.low && h.top > .3 && h.g < h.top - .25) { h.low = this.day; this.note('A shelter began to sink', 'sank', h.wx, h.wz); } if (h.low && h.g > h.top - .08) h.low = 0; h.top = Math.max(h.g, h.top - .0006); }
    this.homes = this.homes.filter((h) => !(h.g < .015 && h.age++ > 40));
    for (const p of pk) if (!used.has(p) && this.homes.length < Math.min(24, Math.round(8 * this.room)) && this.homes.every((h) => Math.hypot(h.wx - p[0], h.wz - p[1]) > .19)) { const n = ++this.homeId; this.homes.push({ n, k: n % 5, wx: p[0], wz: p[1], x: p[0] * .9, z: p[1] * .9, g: 0, v: 0, top: 0, age: 0, up: this.day, low: 0, said: 0 }); }
    this.homes.sort((a, b) => b.g - a.g);
  }
  water() {   // where would rain stay?
    const n = Math.min(150, Math.round(72 * SPAN / 2.4)), b = makeBody(this.g, this.slow, this.homes, this.vent), V = this.vent, hot = (p) => V && V.g > .3 && Math.hypot(p.x / .9 - V.x, p.z / .9 - V.z) < .16 ? 1 : 0, P = hollows(floorMap(b, n, .012), n, 5, .006).sort((a, c) => hot(c) - hot(a) || c.vol - a.vol).slice(0, Math.min(10, Math.round(4 * this.room))), old = this.pools;
    this.pools = P.map((p) => { const x = p.x / .9, z = p.z / .9; let m = null; for (const o of old) if (!o.took && Math.hypot(o.x - x, o.z - z) < .34) { m = o; o.took = 1; break; } return { x, z, area: p.n * (SPAN / n) ** 2, deep: p.vol / p.n, fill: m ? m.fill : 0, born: m ? m.born : 0, dir: 0, hot: hot(p) }; }); if (this.pools.length > 1) this.pools.sort((a, c) => a.hot - c.hot || (c.born ? 1 : 0) - (a.born ? 1 : 0) || c.area - a.area);
  }
  /* where the heat breaks through, and the channels that lead water to it from the dampest ground around */
  open() {
    const far = (x, z, L) => L.reduce((a, o) => Math.min(a, Math.hypot((o.wx ?? o.x) - x, (o.wz ?? o.z) - z)), 1), [x, z] = this.spot((x, z) => this.heat(x, z) + .9 * Math.min(.6, far(x, z, this.pools)) + .8 * Math.min(.4, far(x, z, this.homes)), 60, .60), ch = [], R = .55 * this.g;
    for (let k = 0; k < 6; k++) { const a0 = k / 6 * 6.2832 + .5 * this.U(); let b = null, bv = -9; for (let j = 0; j < 14; j++) { const a = a0 + (this.U() - .5) * .8, d = R * (.45 + .75 * this.U()), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (!this.inside(X, Z, .9)) continue; const v = this.DW[cell(X, Z)] + .3 * this.U(); if (v > bv) { bv = v; b = [X, Z]; } } if (!b) continue; const P = [], w1 = (this.U() - .5) * .5, w2 = (this.U() - .5) * .3; for (let i = 0; i <= 12; i++) { const u = i / 12, s = Math.sin(u * 3.1416) * w1 + Math.sin(u * 6.2832) * w2, dx = x - b[0], dz = z - b[1]; P.push([+(b[0] + dx * u - dz * s).toFixed(4), +(b[1] + dz * u + dx * s).toFixed(4)]); } ch.push(P); }
    this.vent = { x, z, g: .02, day: this.day, ch }; this.first('vent', 'The heat broke through to the top', x, z);
  }
  cov(i) { return this.F[i] * 2; }
  reckon() {
    let n = 0, a = 0, b = 0, dw = 0, wm = -9, wx = 0, wz = 0, cm = -9, cx = 0, cz = 0;
    for (let y = 0; y < GN; y += 2) for (let x = 0; x < GN; x += 2) {
      const X = (x + .5) / GN * SPAN - HALF, Z = (y + .5) / GN * SPAN - HALF; if (!this.inside(X, Z, 1.08)) continue; const i = y * GN + x, u = this.heat(X, Z), c = Math.abs(this.F[i] - this.OLD[i]) * 6; n++; const lived = this.cov(i) > .25, mv = u + c > .74;
      if (lived) a++; else if (mv) b++; dw += this.DW[i] > .35; const edge = this.inside(X, Z, .86) ? 0 : .5, cv = this.cov(i), hw = u - cv * .5 - edge - .25 * Math.hypot(X - this.warm.x, Z - this.warm.z), cw = 1 - u - cv * .5 - edge - .25 * Math.hypot(X - this.cool.x, Z - this.cool.z); if (hw > wm) { wm = hw; wx = X; wz = Z; } if (cw > cm) { cm = cw; cx = X; cz = Z; }
    }
    this.ground = { lived: Math.round(a / n * 100), moving: Math.round(b / n * 100), still: 100 - Math.round(a / n * 100) - Math.round(b / n * 100), dew: Math.round(dw / n * 100) };
    const mv = (o, x, z, m) => { if (m > -9) { o.x += (x - o.x) * .12; o.z += (z - o.z) * .12; } o.u = this.heat(o.x, o.z); }; mv(this.warm, wx, wz, wm); mv(this.cool, cx, cz, cm);
  }
  climate() { const u = Math.min(1, (this.vel.gen - 1) / LINE); return { mist: Math.pow(1 - u, 1.4) + .17, dew: .12 + .75 * Math.min(1, u * 1.6), dry: .10 + .50 * cl((u - .25) / .6, 0, 1), hunt: .05 + .5 * cl((u - .45) / .4, 0, 1) }; }
  dawn() {
    const w = this.wx, cm = this.climate(), day = this.day;
    w.aloft += .012 * (.35 + .65 * cm.mist) * (.4 + this.ground.moving / 50); if (w.left > 0) { w.left--; w.aloft -= .055 * w.rain; if (w.left === 0 || w.aloft < .08) { w.left = 0; w.rain = 0; } } else if (w.aloft > .4 && this.U() < (w.aloft - .38) * .25) { w.left = 3 + (this.U() * 16) | 0; w.rain = .4 + .6 * this.U(); this.first('rain', 'It rained for the first time'); }
    w.aloft = cl(w.aloft, 0, 1); w.hist.push(w.aloft); if (w.hist.length > 24) w.hist.shift();
    /* the pull squeezes the middle until stone melts there. rain soaks into the ground, and the heat opens channels that push it back up: a pool that fills from below (Ariana, Dec 27) */
    this.core = ss(.30, .85, pullOf(day)); this.soak = cl((this.soak || 0) + w.rain * .03 - .0015, 0, 1); if (this.core > .02) this.first('warming', 'It grew warm, deep below'); if (this.core > .45) this.first('melt', 'Stone melted in the middle of it');
    if (this.vent) { const V = this.vent; V.g += (1 - V.g) * .02; } else if (this.core > .5 && this.soak > .2 && this.U() < .012) this.open();
    for (const p of this.pools) { if (p.hot) { const a = p.fill, up = Math.min(this.soak, 1) * this.core * .035; p.fill = cl(p.fill + up - .003, 0, .97); this.soak = Math.max(0, this.soak - .0008); p.dir = p.dir * .8 + (p.fill - a) * .2; if (!p.born && p.fill > .4) { p.born = day; this.first('hotpool', 'Hot water rose and stayed: the volcanic pool', p.x, p.z); } continue; }
      if (this.soak > .1) p.fill = Math.min(1, p.fill + .0010 * this.soak); const f = p.fill; const kept = cl(this.cov(cell(p.x, p.z)) * 1.3, 0, 1); /* ground that is lived on holds its water longer */ p.fill = cl(p.fill + w.rain * .045 - (.0035 + .002 * (1 - cm.mist)) * (1 - .6 * kept), 0, 1); p.dir = p.dir * .8 + (p.fill - f) * .2; if (!p.born && p.fill > .45) { p.born = day; this.first('pool', 'Water stayed in a hollow', p.x, p.z); } if (p.born && p.fill < .01) { p.born = 0; if (p === this.pools[0]) this.note('The pool dried up', 'dry', p.x, p.z); } }
    for (let i = 0; i < GN * GN; i += 1) { if (((i ^ day) & 3) !== 0) continue; const X = (i % GN + .5) / GN * SPAN - HALF, Z = (((i / GN) | 0) + .5) / GN * SPAN - HALF; if (!this.inside(X, Z, 1.1)) { this.DW[i] = 0; continue; } const u = this.heat(X, Z), aim = cl((.60 - u) * 2.6, 0, 1) * (.45 + .4 * w.aloft + .3 * w.rain) * (1 - .6 * cl(this.cov(i), 0, 1)), wet = this.things.reduce((a, g) => MADE[g.m].secret === 'cool' ? Math.max(a, .95 * (g.up ?? 1) * Math.exp(-((X - g.x) ** 2 + (Z - g.z) ** 2) / .014)) : a, 0); this.DW[i] = Math.max(this.DW[i], wet * .9); if (wet < aim) this.DW[i] += (aim - this.DW[i]) * .12; }
    /* the old go, the young come, only as many as the world can hold */
    const k = this.u * this.room, left = []; for (const c of this.cre) { if (this.t - c.born < c.life) { left.push(c); continue; } if (c.kind === 'snail') this.give(c); } this.cre = left;
    const fed = this.food.filter((q) => q.am > .45 && this.inside(q.x, q.z, .95)).length, room = { snail: fed > 2 || this.once.snail ? 1 + Math.round(9 * k) : 0, dew: this.u > .31 ? Math.round(150 * k * cl(this.ground.dew / 30, 0, 1)) : 0, cup: this.u > .16 ? Math.round(13 * k) : 0, drift: this.u > .45 ? Math.round(6.4 * k) : 0, deep: this.u > .88 ? 1 : 0, pond: this.pools[0] && this.pools[0].born && day - this.pools[0].born > 60 ? 3 + Math.round(20 * this.pools[0].area) : 0 }, cnt = {}; for (const c of this.cre) cnt[c.kind] = (cnt[c.kind] || 0) + 1;
    const near = (kind, x, z, d) => this.cre.some((c) => c.kind === kind && Math.hypot(c.x - x, c.z - z) < d);
    if ((cnt.snail || 0) < room.snail && this.U() < (cnt.snail ? .02 : .015)) { const s = this.of('snail').filter((c) => c.need < .5 && this.grown(c) > .8), m = s[(this.U() * s.length) | 0]; if (m) { const y = this.add('snail', m.x, m.z); y.m = this.mind(m.m); y.par = m.id; if ((Math.imul(y.id + 3, 2654435761) >>> 9) % 100 > 5) y.sk = m.sk || 0; y.lk = m.lk.map((v) => { v = Math.abs(v + .26 * this.N()); return v > 1 ? Math.max(0, 2 - v) : v; }); } else if (!cnt.snail) this.stray('snail'); }
    if (cnt.snail && cnt.snail < room.snail && this.U() < .0005) this.stray('snail');
    if ((cnt.dew || 0) < room.dew && this.U() < .30) { const p = this.spot((x, z) => this.DW[cell(x, z)] + .9 * this.U(), 9, .95); for (let i = 0; i < 1 + this.U() * 3; i++) this.add('dew', p[0] + this.N() * .02, p[1] + this.N() * .02); this.first('dewsnail', 'Dew snails came', p[0], p[1]); }
    if ((cnt.cup || 0) < room.cup && this.U() < .05) { const p = this.spot((x, z) => near('cup', x, z, .06) ? -1 : this.heat(x, z) - this.cov(cell(x, z)) * .3 + .1 * this.U(), 30, .9); this.add('cup', p[0], p[1]); this.first('cup', 'The first mist cup opened', p[0], p[1]); }
    if ((cnt.drift || 0) < room.drift && this.U() < .03) { const p = this.spot(() => this.U(), 1, .9); this.add('drift', p[0], p[1]); this.first('drift', 'The first drifter', p[0], p[1]); }
    if ((cnt.pond || 0) < room.pond && this.U() < .02) { const p = this.pools[0]; this.add('pond', p.x, p.z); this.first('pond', 'A pond snail was found in the pool', p.x, p.z); }
    if (!cnt.deep && room.deep && this.U() < .01) { this.add('deep', -.22, .1); this.first('deep', 'Something is living underneath', -.22, .1); }
    /* new ground brings new things to feed on */
    if (this.q > 1 && this.U() < .05 && this.food.filter((q) => !q.own).length < 15 * this.room) { const p = this.spot((x, z) => (this.inside(x, z, .72) ? 0 : 1) + (this.food.some((q) => Math.hypot(q.x - x, q.z - z) < .17) ? -2 : 0) + .3 * this.U(), 12, .95); if (this.food.every((q) => Math.hypot(q.x - p[0], q.z - p[1]) >= .15)) this.food.push({ x: p[0], z: p[1], am: .2, cap: 1, life: 1, k: (this.U() * 3) | 0, own: 0 }); }
    this.small(); this.kinds(); this.season(cm); this.sprout(); this.arrive(); this.wash(); this.stand(); this.bear(); this.sweeten(); for (const p of this.pits) { p.fill = cl(p.fill + p.d * (w.rain * .10 + this.DW[cell(p.x, p.z)] * .02 + .10 * Math.max(0, p.d - .45)) - .006, 0, p.d); p.d -= p.spring ? .0003 : .0010; } /* a deep one fills from below */ this.pits = this.pits.filter((p) => p.d > .05);
  }

  /* ---------- vellumi: nothing here says "become a snail" ---------- */
  newVel(m) {
    const g = m ? m.g.slice() : FIRST.map((v) => cl(v + .03 * this.N(), 0, 1)); if (m) for (let k = 0; k < 8; k++) if (this.U() < .35) g[k] = cl(g[k] + .035 * this.N(), 0, 1);
    let x, z; if (m && m.on) { x = m.x; z = m.z; } else { const a = this.U() * 6.28, d = Math.sqrt(this.U()) * this.g * .7; x = .86 * d * Math.cos(a); z = .66 * d * Math.sin(a); }
    return { id: this.id++, g, mem: m ? m.mem : 0, w: .4, e: .45, spell: 0, found: 0, on: 1, land: m ? m.land : 0, x: x + this.N() * .03, z: z + this.N() * .03, an: this.U() * 6.28, tx: x, tz: z, seed: this.U() * 50, h: .16 + .22 * this.U(), gd: 0 };
  }
  drift(v) {
    const sp = v.land ? .0011 : .0020; if (Math.hypot(v.tx - v.x, v.tz - v.z) < .03 || this.U() < .0015) { const p = this.spot(v.land ? (x, z) => this.DW[cell(x, z)] + .4 * this.U() : (x, z) => this.heat(x, z) + .5 * this.U(), 4, v.land ? .9 : 1.0); v.tx = p[0]; v.tz = p[1]; }
    v.an = turn(v.an + turn(Math.atan2(v.tz - v.z, v.tx - v.x) - v.an) * .04 + this.N() * .03); v.x += Math.cos(v.an) * sp; v.z += Math.sin(v.an) * sp;
  }
  season(cm) {
    const V = this.vel; if (V.gone) return; let al = 0, gr = 0;
    /* the first one grows out of the specks. while they're still few it can end and begin again */
    if (!V.all.length) { const S = this.of('speck'); if (S.length > 45 && this.U() < .012) { const m = S[(this.U() * S.length) | 0], v = this.newVel(null); v.x = v.tx = m.x; v.z = v.tz = m.z; V.all = [v]; V.alive = 1; V.gen = 1; V.day = 0; V.mean = v.g.slice(); this.first('vel', 'The first vellumi let go of the ground', m.x, m.z); } return; }
    for (const x of V.all) {
      if (!x.on) continue; const g = x.g, upc = g[0] * (1 - .80 * g[3]) * (1 - .35 * g[6]) * (1 - .10 * g[2]), ft = .34 + .66 * g[2], cap = .45 + .9 * g[3] + .25 * g[6], find = cl(.26 + .44 * g[4] + .42 * x.mem, 0, 1), { mist, dew, dry, hunt } = cm;
      if (x.spell > 0) x.spell--; else if (this.U() < .05 + .10 * dry) x.spell = 1 + ((this.U() * 11 * dry) | 0); const sun = x.spell > 0 ? 1 : 0;
      const vu = mist * (sun ? .25 : 1) * (.120 * (.25 + g[1]) * (x.w < .5 ? 1.4 : .7) + .056 * (.3 + .8 * g[1]) * (x.e < .5 ? 1.4 : .7)) * upc, vd = (dew * (sun ? .30 : 1) * .200 * (.30 + .8 * g[1]) * (x.w < .5 ? 1.4 : .7) + .120 * (x.e < .5 ? 1.4 : .7)) * ft * find, land = vd + .011 * g[0] * g[0] > vu ? 1 : 0, up = land ? 0 : upc; x.land = land; x.gd += land;
      const hit = this.U() < find ? 1 : 0; x.w += mist * (sun ? .25 : 1) * .120 * (.25 + g[1]) * up + dew * (sun ? .30 : 1) * .200 * (.30 + .8 * g[1]) * ft * land * hit; x.w -= (.016 + .022 * g[6] + .050 * g[1]) * (1 - .80 * g[3]) * (1 + 2.2 * sun); if (x.w > cap) x.w = cap;
      x.e += mist * .056 * (.3 + .8 * g[1]) * up + .150 * ft * land * (this.U() < find ? 1 : 0) * .8 + .040 * g[5] * (x.w > .12 ? 1 : 0) * (sun ? 1.5 : 1); x.found += hit * land;
      x.e -= .010 + .012 * g[6] + .010 * g[1] * g[1] + .013 * g[3] * g[3] + .010 * g[4] * g[4] + .014 * g[5] * g[5] + .009 * g[2] * g[2] + .013 * g[0] * g[0] * (land ? .15 : 1) + .007 * g[7] * g[7]; if (x.e > 1.2) x.e = 1.2;
      if (this.U() < hunt * .012 * (1 - .75 * g[7]) * (1 - .55 * g[3]) * (.6 + .6 * g[6]) || x.w <= 0 || x.e <= 0) { x.on = 0; continue; } al++; gr += land;
    }
    V.alive = al; V.ground = al ? gr / al : 0; V.day++;
    if (!al && V.gen < 200) { V.all = []; return; }
    if (!al) { V.gone = this.day; this.note('The last vellumi died', 'gone'); return; }
    if (V.day >= SEASON) {
      let tot = 0; for (const x of V.all) { x.fit = x.on ? .15 + x.e * (.6 + .7 * x.g[6]) : 0; tot += x.fit; x.mem = cl(x.mem * .80 + .20 * cl(x.found / 45, 0, 1), 0, 1); }
      if (V.ground > .5 && !V.came && V.gen > 200) { V.came = V.gen; this.note('Vellumi came down to the ground', 'landed'); } const nx = [], many = Math.min(VN, Math.max(V.all.length, Math.round(1 + 89 * Math.pow(this.u, 1.25))), al * 2 + 1), was = V.all.length; for (let i = 0; i < many; i++) { let r = this.U() * tot, j = 0; while (j < was - 1 && (r -= V.all[j].fit) > 0) j++; nx.push(this.newVel(V.all[j])); }
      V.all = nx; V.gen++; V.day = 0; V.alive = many; V.mem = nx.reduce((a, v) => a + v.mem, 0) / many; V.mean = FIRST.map((_, k) => nx.reduce((a, v) => a + v.g[k], 0) / many);
    }
  }
  /* ---------- plants. every world grows its own, and nothing says which are safe ---------- */
  sprout() {
    const n = this.flora.length, own = this.flora.filter((F) => !F.from).length; if (own < 7 && this.u > .14 + .13 * own && this.U() < .04) {
      const twin = n > 1 && this.U() < .45 ? this.flora[(this.U() * n) | 0] : null, U = () => this.U(), f = twin ? twin.f.map((v, i) => cl(v + (i > 0 && i < 4 || i === 6 ? (U() < .5 ? -1 : 1) * (.08 + .10 * U()) : 0), 0, 1)) : [.05 + .2 * U(), U(), U(), U(), .3 + .3 * U(), 0, .15 + .5 * U(), .3 * U()], bad = twin ? (twin.bad ? 0 : .5 + .5 * U()) : U() < .42 ? .35 + .65 * U() : 0;
      const S = ['bri', 'sol', 'ame', 'vel', 'cor', 'nim', 'thi', 'lua', 'oss', 'fen', 'dul', 'mar'], Z = ['berry', 'bell', 'thorn', 'cap', 'leaf', 'pod', 'moss', 'fruit'], name = S[(U() * S.length) | 0] + Z[(U() * Z.length) | 0], F = { k: n, name, f, bad, wait: 3 + 9 * U(), feed: bad ? .5 * U() : U() < .75 ? .5 + .5 * U() : 0, juice: U() < .4 ? 1 : 0, twin: twin ? twin.k : -1, warm: U(), g: [U(), U(), U(), U(), U(), U()], born: this.day };
      this.flora.push(F); for (let i = 0; i < 4; i++) this.seedling(F); const p = this.plants[this.plants.length - 1]; this.note('Something new took root', 'plant', p.x, p.z);
    }
    for (const p of this.plants) { p.am = Math.min(1, p.am + .006 + .012 * (this.wx.rain > 0)); p.age++; } if (this.day % 30 === 0) this.plants = this.plants.filter((p) => p.age < p.life && this.inside(p.x, p.z, .97)); for (const F of this.flora) if (!F.from && this.U() < .012 && this.plants.filter((p) => p.k === F.k).length < 7 * Math.pow(this.room, .8)) this.seedling(F);
  }
  seedling(F) { const p = this.spot((x, z) => -Math.abs(this.heat(x, z) - F.warm) - (this.plants.some((q) => Math.hypot(q.x - x, q.z - z) < .06) ? 1 : 0) - .3 * this.cov(cell(x, z)) + .25 * this.U(), 14, .88); this.plants.push({ k: F.k, x: p[0], z: p[1], am: .3, age: 0, life: (3 + 9 * this.U()) * YEAR, s: this.U() * 50 }); }
  /* ---------- the ones who come ---------- */
  dig(who, x, z, k) { let p = this.pits.find((q) => Math.hypot(q.x - x, q.z - z) < .05); if (!p) { if (this.pits.length >= 14) return; p = { x, z, d: 0, fill: 0, by: who.id, t: this.t }; this.pits.push(p); } p.d = Math.min(1, p.d + k); const c = who.at && who.at.c; who.trace = who.trace.filter((q) => q.met !== 2 || this.t - q.t < 200); let r = who.trace.find((q) => Math.hypot(q.x - x, q.z - z) < .05); if (!r) { who.trace.push({ x, z, t: this.t, met: 0, c0: who.plan && who.plan.t ? who.plan.t.c.id : c ? c.id : 0 }); if (who.trace.length > 40) who.trace.shift(); } else if (r.met === 2) { r.met = 0; r.t = this.t; } }
  lost1(q) { if (q.held) this.putDown(q); this.note(`${q.name} died`, 'left', q.x, q.z); if (this.folk.every((o) => o.dead) && this.second) this.note('The last Thalimax is gone', 'last', q.x, q.z); this.after = this.t; for (const o of this.folk) if (o !== q && o.bond[q.id]) { o.need[4] = Math.min(1, o.need[4] + .5 * o.bond[q.id]); } }
  arrive() {   // there are two from the beginning, each alone by its own water, as far from the other as the world allows. they have to find each other
    if (!this.came || !this.second) {
      const here = this.folk[0], p = here || this.pools.filter((q) => q.born && q.fill > .5 && this.day - q.born > 1.5 * YEAR)[0];
      if (p && this.U() < .02) {
        const A = here ? [here.x, here.z] : [p.x + .10, p.z + .02]; let b = null, bd = -9; for (let i = 0; i < 160; i++) { const q = this.spot(() => 0, 1, .84), d = Math.hypot(q[0] - A[0], q[1] - A[1]) + .12 * this.warmth(q[0], q[1]); if (d > bd) { bd = d; b = q; } }
        if (!here) { this.came = this.day; this.folk.push(new Inhabitant(this, A[0], A[1], 'A')); this.note('Stellari came', 'came', A[0], A[1]); }
        this.second = this.day; const B = new Inhabitant(this, b[0], b[1], 'B'); this.folk.push(B); this.note('Limacella came', 'came2', b[0], b[1]); this.pits.push({ x: b[0] + .04, z: b[1], d: 1, fill: .8, by: B.id, t: this.t, spring: 1 }); /* water opens where it begins, and something to eat grows there. the water lasts about five years, not for good */ for (let i = 0, a = this.U() * 6.28; i < 3; i++, a += 2.1) { const r = .10 + .08 * this.U(), x = b[0] + r * Math.cos(a), z = b[1] + r * Math.sin(a); if (this.inside(x, z, .92) && this.food.every((q) => Math.hypot(q.x - x, q.z - z) >= .08)) this.food.push({ x, z, am: .7, cap: 1, life: 1, k: i, own: 0 }); } this.apart = +Math.hypot(A[0] - b[0], A[1] - b[1]).toFixed(2); } }
    this.family(); this.molting(); for (let i = this.folk.length - 1; i >= 2; i--) if (this.folk[i].dead && this.t - this.folk[i].dead > YEAR * TPD) this.folk.splice(i, 1);
  }
  /* where a pool ends: the last wet places, and the first dry ones */
  shore(p) { const n = GN, h = floorMap(makeBody(this.g, this.slow, this.homes, this.vent), n, .006), P = hollows(h, n, 10, .004), q = this.pools.find((o) => o.x === p.x && o.z === p.z); let b = null, bd = .2; for (const o of P) { const d = Math.hypot(o.x / .9 - p.x, o.z / .9 - p.z); if (d < bd) { bd = d; b = o; } } if (!b || !q) return null; const y = b.low + (b.spill - b.low) * (.25 + .75 * q.fill), O = []; for (const c of b.cells) if (h[c] < y) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = c + i + j * n; if (h[k] >= y && h[k] > -5) { const t = .25 + .5 * this.U(), X = (c % n) + .5 + i * t, Z = ((c / n) | 0) + .5 + j * t; O.push([(X / n * SPAN - HALF) / .9, (Z / n * SPAN - HALF) / .9]); } } return O; }
  /* once in a while the water leaves something at its edge. there are never many, and most of the time there is nothing to find */
  wash() {
    const L = this.things.filter((g) => MADE[g.m].water), D = this.day, N = []; MADE.forEach((K, i) => { if (K.water && !this.stood[i]) N.push(i); }); const fresh = N.length > 0, since = D - (this.washed ?? -9e9); let m = fresh ? N[0] : -1;
    if (!fresh) { const S = MADE.map((K, i) => (K.water && !K.big ? K.pull : 0)), T = S.reduce((a, b) => a + b, 0); let r = this.U() * T; for (let i = 0; i < S.length; i++) if (S[i] && (r -= S[i]) <= 0) { m = i; break; } } if (m < 0) return;
    /* each comes once, in the order they were made, and after that something comes again only now and then */
    if (this.U() > (!L.length ? 1 / 90 : fresh ? 1 / (1.2 * YEAR) : 1 / (9 * YEAR)) || since < (!L.length ? 0 : fresh ? .4 : 4) * YEAR || (!fresh && L.length >= Math.min(6, 1 + Math.round(1.1 * Math.sqrt(this.room))))) return;
    const W = [...this.pools.filter((p) => p.born && p.fill > .25 && !p.hot).map((p) => ({ x: p.x, z: p.z, R: Math.sqrt(p.area / 3.14) * .8 })), ...this.pits.filter((p) => p.fill > .3).map((p) => ({ x: p.x, z: p.z, R: .024 }))].filter((p) => !L.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < (fresh ? .12 : .35))); if (!W.length) return;
    const p = W[(this.U() * W.length) | 0], B = p.R > .03 ? this.shore(p) : null; for (let i = 0; i < 12; i++) { const a = this.U() * 6.2832, r = p.R * (.55 + .6 * this.U()), c = B && B.length ? B[(this.U() * B.length) | 0] : null, x = c ? c[0] : p.x + r * Math.cos(a), z = c ? c[1] : p.z + r * Math.sin(a); if (!this.inside(x, z, .93)) continue; this.washed = D; this.stood[m] = D; this.things.push({ id: this.id++, m, rest: D, x, z, an: this.U() * 6.28, s: this.U(), day: D, ...(MADE[m].big ? { up: 0 } : {}), by: 0, own: 0, moved: 0, seen: 0 }); this.note(!L.length ? 'The water left something at its edge' : 'The water left something again', 'thing', x, z); return; }
  }
  /* some were never in the water. one day they stand where there was only hair, each only once */
  stand() {
    const D = this.day; for (let m = 0; m < MADE.length; m++) { const K = MADE[m]; if (!K.hair || this.stood[m] || D - (this.stoodAt || -999) < .3 * YEAR || this.U() > 1 / (.8 * YEAR)) continue;
      const off = (x, z, L, r) => L.some((o) => Math.hypot((o.wx ?? o.x) - x, (o.wz ?? o.z) - z) < r) ? -3 : 0, p = this.spot((x, z) => (K.secret === 'warm' ? -2.5 * this.heat(x, z) : K.secret === 'cool' ? -.8 * this.DW[cell(x, z)] : K.secret === 'sweet' ? .8 * Math.min(.5, ...this.food.map((q) => Math.hypot(q.x - x, q.z - z))) : 0) + off(x, z, this.pools, .22) + off(x, z, this.homes, .20) + off(x, z, this.things.filter((g) => MADE[g.m].big), .55) + (this.inside(x, z, .70) ? 0 : -2) + .3 * this.U(), 140, .8);
      this.stood[m] = D; this.stoodAt = D; this.things.push({ id: this.id++, m, rest: D, x: p[0], z: p[1], an: this.U() * 6.28, s: this.U(), day: D, ...(K.big ? { up: 0 } : {}), by: 0, own: 0, moved: 0, seen: 0 }); this.note(K.big ? 'Something stands where there was only hair' : 'Something lies in the hair that wasn’t there before', 'thing', p[0], p[1]); return; }
    for (const g of this.things) if (g.up < 1) g.up = Math.min(1, g.up + 1 / 40);
  }
  /* the sweet ones: what there is to eat grows faster around them, and more of it comes */
  sweeten() {
    for (const g of this.things) { if (MADE[g.m].secret !== 'sweet' || g.by) continue; let n = 0; for (const q of this.food) { const d = Math.hypot(q.x - g.x, q.z - g.z); if (d < .24) { n++; q.am += (q.cap - q.am) * .10 * (g.up ?? 1); } } for (const q of this.plants) if (!(this.flora[q.k] || {}).bad && Math.hypot(q.x - g.x, q.z - g.z) < .24) q.am = Math.min(1, q.am + .03);
      if (n < 3 && this.day - g.rest > 20 && this.U() < .04) { const a = this.U() * 6.28, r = .06 + .10 * this.U(), x = g.x + r * Math.cos(a), z = g.z + r * Math.sin(a); if (this.inside(x, z, .92) && this.food.every((q) => Math.hypot(q.x - x, q.z - z) >= .08)) this.food.push({ x, z, am: .1, cap: 1, life: 1, k: (this.U() * 3) | 0, own: 0 }); } }
  }
  /* three of them answer when someone comes close: one hums, one lights up, and one says again the last thing said beside it */
  stir() {
    for (const g of this.things) { const K = MADE[g.m], s = K.secret; if (s !== 'hum' && s !== 'glow' && s !== 'echo') continue; const R = .13 + (K.big ? .05 : 0), was = g.nr || [], now = this.folk.filter((q) => !q.dead && !q.sleep && Math.hypot(q.x - g.x, q.z - g.z) < R).map((q) => q.id), come = now.filter((i) => !was.includes(i)); g.nr = now; g.on = now.length && s !== 'echo' ? 1 : 0;
      if (come.length && s !== 'echo' && !this.once['stir' + g.id]) { this.once['stir' + g.id] = this.day; this.note(s === 'hum' ? `The ${K.name} hummed when ${this.folk.find((q) => q.id === come[0]).name} came close` : `The ${K.name} lit up when ${this.folk.find((q) => q.id === come[0]).name} came close`, 'stir', g.x, g.z); }
      const to = g.to || (g.to = {}); if (s === 'echo' && g.kept && this.t - g.kept.t > 6 && this.t - (g.told ?? -99) > 12 && come.some((i) => this.t - (to[i] ?? -1e9) > 3 * TPD)) { const { k, p } = g.kept; g.told = this.t; for (const i of now) to[i] = this.t; g.sig = { t: this.t, k, p }; const from = { id: 'm' + g.id, x: g.x, z: g.z, at: null, need: [0, 0, 0, 0, 0, 0] }, heard = []; for (const q of this.folk) if (!q.dead && !q.sleep && Math.hypot(q.x - g.x, q.z - g.z) < .42) { heard.push(q.id); q.hears(this, k, from); } this.log.push({ t: +this.t.toFixed(1), who: from.id, name: 'the ' + K.name, k, p, c: [], x: +g.x.toFixed(3), z: +g.z.toFixed(3), heard }); g.said = (g.said || 0) + 1; if (!this.once['stir' + g.id]) { this.once['stir' + g.id] = this.day; this.note(`The ${K.name} said back what ${g.kept.name} signaled`, 'stir', g.x, g.z); } } }
  }
  lit(q) { return this.things.some((g) => g.on && MADE[g.m].secret === 'glow' && Math.hypot(g.x - q.x, g.z - q.z) < .20); }
  /* left lying long enough, one of them puts something out around it. what that is was settled by chance, once, and nobody knows but the world */
  bear() {
    for (const g of this.things) { if (MADE[g.m].secret !== 'seed' || g.by || this.day - g.rest < 150 || this.U() > .03) continue;
      let F = this.flora.find((f) => f.from === g.m); if (!F) { const U = () => this.U(), S = ['bri', 'sol', 'ame', 'vel', 'cor', 'nim', 'thi', 'lua', 'oss', 'fen', 'dul', 'mar'], Z = ['berry', 'bell', 'thorn', 'cap', 'leaf', 'pod', 'moss', 'fruit'], bad = U() < .3 ? .3 + .4 * U() : 0; let name; do name = S[(U() * S.length) | 0] + Z[(U() * Z.length) | 0]; while (this.flora.some((f) => f.name === name)); F = { k: this.flora.length, name, from: g.m, f: [.1 + .3 * U(), .35 + .5 * U(), .1 + .5 * U(), .7 + .3 * U(), .4, 0, .2 + .3 * U(), .5 + .4 * U()], bad, wait: 3 + 9 * U(), feed: bad ? .5 * U() : U() < .7 ? .5 + .5 * U() : 0, juice: U() < .5 ? 1 : 0, twin: -1, warm: .5, g: [U(), U(), U(), U(), U(), U()], born: this.day }; this.flora.push(F); this.note(`Something is growing around the ${MADE[g.m].name}`, 'grew', g.x, g.z); }
      if (this.plants.filter((p) => p.k === F.k && Math.hypot(p.x - g.x, p.z - g.z) < .16).length >= 7) continue; const a = this.U() * 6.28, r = .035 + .075 * this.U(), x = g.x + r * Math.cos(a), z = g.z + r * Math.sin(a); if (this.inside(x, z, .93)) this.plants.push({ k: F.k, x, z, am: .3, age: 0, life: (1.5 + 3 * this.U()) * YEAR, s: this.U() * 50 }); }
  }
  sees(q, g) { if (!g.seen) { g.seen = q.id; this.note(`${q.name} found ${a_(MADE[g.m].name)}`, 'found', g.x, g.z); } const A = q.loves || (q.loves = []); let l = A.find((o) => o.id === g.id); if (!l) A.push(l = { id: g.id, m: g.m, go: [g.x, g.z], t: this.t }); l.go[0] = g.x; l.go[1] = g.z; l.t = this.t; }
  /* it went back to look, and it isn't there any more */
  gone(q, l) { if (this.things.some((g) => g.id === l.id && !g.by && Math.hypot(g.x - q.x, g.z - q.z) < .2)) return; q.loves = q.loves.filter((o) => o !== l); const g = this.things.find((o) => o.id === l.id); if (g && l.mine) { q.need[4] = Math.min(1, q.need[4] + .15); } }
  take(q, g) { if (q.held || g.by || MADE[g.m].big || q.size(this) < .5) return; const o = g.own && g.own !== q.id && this.folk.find((f) => f.id === g.own && !f.dead); g.by = q.id; q.held = g.id; q.until = this.t + TPD * (.8 + 3.2 * this.U()) * (q.fancy || 1); q.nest = g.own === q.id && q.nest ? q.nest : q.nestFor(this); g.moved++; if (!this.once.took) this.first('took', `${q.name} picked up ${a_(MADE[g.m].name)}`, q.x, q.z); else if (o && !this.once['swipe' + q.id + '_' + o.id]) { this.once['swipe' + q.id + '_' + o.id] = this.day; this.note(`${q.name} took the ${MADE[g.m].name} ${o.name} kept`, 'swiped', q.x, q.z); } g.own = 0; }
  putDown(q) { const g = this.things.find((o) => o.id === q.held); q.held = 0; if (!g) return; g.by = 0; g.rest = this.day; const d = .035 * q.size(this) + .012, x = q.x + Math.cos(q.an) * d, z = q.z + Math.sin(q.an) * d, k = this.inside(x, z, .94); g.x = k ? x : q.x; g.z = k ? z : q.z; g.an = q.an; this.sees(q, g); if (q.nest && Math.hypot(q.x - q.nest[0], q.z - q.nest[1]) < .12) { g.own = q.id; const l = q.loves.find((o) => o.id === g.id); if (l && !l.mine) { l.mine = 1; this.note(`${q.name} keeps ${a_(MADE[g.m].name)}`, 'keeps', g.x, g.z); } } }
  /* held out to another, and let go */
  give(q, o) { const g = this.things.find((f) => f.id === q.held); if (!g || o.dead || o.sleep || o.held || o.size(this) < .5 || this.t - (q.gifted ?? -9e9) < 90 * TPD || (q.bond[o.id] || 0) < .25 || this.U() > .3 * (q.bond[o.id] || 0) + .05) return; q.held = 0; o.held = g.id; g.by = o.id; g.own = 0; g.given = (g.given || 0) + 1; q.gifted = o.gifted = this.t; o.nest = o.nestFor(this); o.until = this.t + TPD * (.8 + 3.2 * this.U()); o.plan = null; this.sees(o, g); for (const [a, b] of [[q, o], [o, q]]) { a.bond[b.id] = Math.min(1, (a.bond[b.id] || 0) + .08); a.need[4] = Math.max(0, a.need[4] - .2); } this.note(`${q.name} gave ${o.name} ${a_(MADE[g.m].name)}`, 'gift', q.x, q.z); }
  part() { const g = this.glow; if (g) { if (g.on && this.t - g.t > 8) g.on = 0; g.s += ((g.on ? 1 : 0) - g.s) * .12; if (!g.on && g.s < .02) this.glow = null; } if (this.sub === 0 && (this.t & 3) === 0) for (const q of this.folk) if (!q.dead && !q.sleep) { this.baseN++; for (const c of this.around(q)) this.base[c] = (this.base[c] || 0) + 1; } for (const q of this.folk) q.part(this); for (const g of this.things) if (g.by) { const q = this.folk.find((o) => o.id === g.by); if (q && !q.dead) { g.x = q.x; g.z = q.z; } else g.by = 0; } if (this.sub === 0) this.stir(); if (++this.sub >= PART) { this.sub = 0; this.tick(); } }
  run(n) { for (let i = 0; i < n; i++) { if (this.folk.length) for (let k = 0; k < PART; k++) this.part(); else this.tick(); } }
  save() { const o = {}; for (const k of Object.keys(this)) { if (k === 'Q') continue; const v = this[k]; o[k] = v instanceof Float32Array ? { f32: Array.from(v, (q) => +q.toFixed(5)) } : v; } return JSON.stringify(o); }
  static load(s) { const o = JSON.parse(s), w = Object.create(World.prototype); for (const k of Object.keys(o)) w[k] = o[k] && o[k].f32 ? Float32Array.from(o[k].f32) : o[k]; w.folk = (w.folk || []).map((q) => { const n = Object.assign(Object.create(Inhabitant.prototype), q); n.plan = null; n.at = null; n.v = n.v || { say: {}, ear: {}, last: -9 }; n.now = n.now || []; n.words = n.words || []; n.from = n.from || []; n.gen = n.gen || 1; n.mix = n.mix ?? (n.form === 'B' ? 1 : 0); n.name = n.name || (n.form === 'B' ? 'Limacella' : 'Stellari'); if (typeof n.v === 'number') n.v = { say: {}, ear: {}, last: -9 }; return n; }); for (const [k, v] of [['words', {}], ['log', []], ['base', {}], ['yours', {}], ['met', {}], ['pairs', {}]]) w[k] = w[k] || v; w.baseN = w.baseN || 0; w.second = w.second || 0; w.pits = w.pits || []; w.sub = w.sub || 0; w.after = w.after || 0; w.taste = w.taste || [1, .6, .15]; w.flora = w.flora || []; w.plants = w.plants || []; setMap(w.n, w.span); w.Q = new Float32Array(GN * GN); w.ST = w.ST || []; if (!w.SP) { w.SP = [[], []]; w.sp0 = w.t; } w.K = w.K || 1; if (!w.LG) w.LG = new Float32Array(GN * GN).fill(w.t / TPD / YEAR); w.duos = w.duos || {}; w.things = w.things || []; w.stood = w.stood || {}; for (const g of w.things) w.stood[g.m] ??= g.day; return w; }
}
Object.assign(World.prototype, Voices);

/* keeps the world alive away from the page */
const LIVE_ = typeof LIVE === 'undefined' ? { watched: () => true } : LIVE; let W = null, rate = 0, acc = 0, last = 0, H = .024, skinAt = -1e9, skinT = 0, fieldAt = -1, statAt = 0, skip = 0, spN = 0, ask = 0;
const KIND = { snail: 0, dew: 1, pond: 2, cup: 3, drift: 4, deep: 5, speck: 6 };
function sendSkin() { const s = skin(W, H); skinAt = W.t; skinT = performance.now(); const V0 = W.vent, m = { k: 'skin', core: W.core || 0, vent: V0 ? { x: V0.x * .9, z: V0.z * .9, g: V0.g, ch: V0.ch.map((P) => P.map((q) => [q[0] * .9, q[1] * .9])) } : null, flat: s.flat, up: s.up, side: s.side, bent: s.bent, outw: s.outw, tops: s.tops, deep: s.deep, pull: s.pull, ax: s.ax, gain: s.gain, n: s.n, span: s.span, pos: s.pos, nor: s.nor, lit: s.lit, idx: s.idx, floor: s.floor, top: s.top, low: s.low, ceil: s.ceil, wet: s.wet, gs: s.gs, slow: W.slow }; postMessage(m, [s.pos.buffer, s.nor.buffer, s.lit.buffer, s.idx.buffer, s.floor.buffer, s.top.buffer, s.low.buffer, s.ceil.buffer, s.flat.buffer, s.up.buffer, s.side.buffer, s.bent.buffer, s.outw.buffer, s.tops.buffer]); }
function sendField() { fieldAt = W.t; const n = GN * GN, a = new Uint8Array(n * 4), v = []; for (let i = 0; i < n; i += 7) if (W.RE[i] > 0) v.push(W.RE[i]); v.sort((p, q) => p - q); const re = (v[Math.floor(v.length * .96)] || 0) + 1e-5; const hs = W.homes.filter((h) => h.g > .02);
  for (let i = 0; i < n; i++) { const x = ((i % GN + .5) / GN * SPAN - HALF) * .9, z = ((((i / GN) | 0) + .5) / GN * SPAN - HALF) * .9; let r = 0; for (const h of hs) { const d = (x - h.x) * (x - h.x) + (z - h.z) * (z - h.z); if (d < .6) r = Math.max(r, h.g * Math.exp(-d / (.045 + .06 * h.g))); } a[i * 4] = cl(Math.max(r * 1.05, W.F[i] * 2) / 1.2, 0, 1) * 255; a[i * 4 + 1] = cl(W.RE[i] / re / 1.3, 0, 1) * 255; a[i * 4 + 2] = cl(Math.abs(W.F[i] - W.OLD[i]) * 5, 0, 1) * 255; a[i * 4 + 3] = cl(W.DW[i], 0, 1) * 255; } const len = Float32Array.from(W.LG); W.blur(len, 1.1); for (let i = 0; i < n; i++) len[i] = W.hair(Math.max(0, len[i])); postMessage({ k: 'field', t: W.t, len, st: Float32Array.from(W.ST), sp: W.SP.map((S) => Float32Array.from(S)), sp0: W.sp0 || 0, n: GN, span: SPAN, a, slow: W.slow, gs: W.g / 1.03, food: Float32Array.from(W.food.flatMap((q) => [q.x * .9, q.z * .9, q.am / q.cap, q.k, q.own, W.inside(q.x, q.z, 1) ? 1 : 0])), pits: W.pits.map((p) => [p.x * .9, p.z * .9, p.fill, p.d]), flora: W.flora.map((F) => ({ k: F.k, f: F.f, g: F.g, twin: F.twin, name: F.name, bad: F.bad, feed: F.feed, juice: F.juice })), plants: W.plants.map((p) => [Math.round(p.s * 1e5), p.k, p.x * .9, p.z * .9, p.am, p.s]) }, [a.buffer, len.buffer]); }
function sendState() {
  if (W.sp.length !== spN) { spN = W.sp.length; postMessage({ k: 'species', list: W.sp }); }
  const c = new Float32Array(W.cre.length * 15), v = new Float32Array(W.vel.all.length * 16); let i = 0, m = 0;
  for (const q of W.cre) { c.set([q.id, KIND[q.kind] ?? 10 + +q.kind.slice(1), q.x * .9, q.z * .9, q.an, W.grown(q), q.big, q.seed + 100 * (q.sk || 0), (W.t - q.born) / TPD, ...q.lk], i); i += 15; }
  for (const q of W.vel.all) if (q.on) { v.set([q.id, q.x * .9, q.z * .9, q.an, q.land, q.h, q.seed, 0, ...q.g], m); m += 16; }
  postMessage({ k: 'state', t: W.t, c, v: v.slice(0, m), rate, f: W.folk.filter((q) => !q.dead).map(one), th: thingsNow() });
}
const thingsNow = () => W.things.map((g) => [g.id, g.m, g.x * .9, g.z * .9, g.an, g.by, g.on || 0, g.sig && W.t - g.sig.t < 6 ? g.sig : 0]);
/* one of those with minds: enough to draw it by */
function one(q) { const M = q.mem.slice().sort((a, b) => b.s - a.s).slice(0, 11), L = new Array(11).fill(0); M.forEach((m, i) => { L[i] = Math.min(1, .25 + m.s); }); let d = -1; if (q.dream) d = M.findIndex((m) => m.x === q.dream.x && m.z === q.dream.z); return { id: q.id, name: q.name, form: q.form, mix: q.mix, seed: q.seed, lk: q.lk, x: q.x * .9, z: q.z * .9, an: q.an, up: q.up, sp: q.sp, mo: [q.turned || 0, q.shed || 0, q.full || 0], sleep: q.sleep > 0, doing: q.doing, size: q.size(W), age: q.age(W) * YEAR, dead: false, sig: q.sig && W.t - q.sig.t < 6 ? q.sig : null, fresh: 1, lights: L, dreamAt: d, seen: W.seen(q), hark: W.t - q.hark < 2.2, held: q.held || 0 }; }
const WANT = ['food', 'water', 'warmth', 'rest', 'company', 'to feel well'];
function mind(q) { const p = q.aim, t = q.doing === 'going to' || q.doing === 'going back' ? p && (p.t || (p.m && { m: p.m })) : q.at, what = t ? (t.m ? null : W.nameOf(t)) : null, b = Object.entries(q.bond).filter(([k, v]) => v > .15).map(([k, v]) => [k === 'you' ? 'you' : (W.folk.find((o) => o.id === +k && !o.dead) || {}).name, v]).filter((e) => e[0]).sort((x, y) => y[1] - x[1]).slice(0, 4), here = {};
  const kinds = q.con.map((c) => c.q[0].m), eat = (c) => c && c.q[0].m; const L = q.know.map((k) => { const c = q.con[+(k.key.match(/^(?:eat|drink|bad|apart|warn)(\d+)$/) || [])[1]]; return { key: k.key.replace(/\d+$/, ''), words: k.words, y: (k.t - q.born) / TPD / YEAR, as: c ? like(c.f) : null, w: k.key.startsWith('say"') || k.key.startsWith('ear"') ? k.key.slice(4) : null }; });
  return { id: q.id, name: q.name, form: q.form, age: q.age(W), stage: q.stage(W), gen: q.gen, molt: q.shed > .02 ? 'skin' : q.molt && q.molt.off ? 'carrying' : q.turned > .5 ? 'turned' : '', dead: !!q.dead, cause: q.cause, need: q.need.slice(), health: q.health, doing: q.sleep ? (q.dream ? 'dreaming' : 'asleep') : q.doing, what, why: p ? p.why : '', dream: q.sleep && q.dream ? (q.dream.joined ? 'digging, and water' : like((q.con[q.dream.c] || { f: null }).f)) : null, mem: q.mem.length, kinds: q.con.length, dreams: q.dreams, meals: q.stat.meals, drinks: q.stat.drinks, digs: q.stat.digs, sick: q.stat.sick || 0, held: q.held || 0, self: q.self.sure, bond: b, know: L, places: q.id === ask ? q.mem.slice().sort((a, b) => b.s - a.s).slice(0, 12).map((m) => [m.x * .9, m.z * .9, m.s, m.o[5] > .1 ? 2 : m.o[1] < -.03 ? 1 : 0]) : [] }; }
/* what its own kind of thing most resembles, for us to read. it has no such words */
function like(f) { if (!f) return null; let b = null, bd = .36; const T = [['water', [1, 0, 0, 0, .3, .1, .9, 0]], ['hot water', [1, 0, 0, 0, .95, .1, .9, 0]], ['dug water', [.95, 0, 0, 0, .3, .1, .25, 0]], ['dew', [.45, 0, 0, 0, .2, 0, .6, 0]], ['gold food', [0, 1, 0, 0, .5, 0, .2, 0]], ['pink food', [0, 0, 1, 0, .5, 0, .2, 0]], ['violet food', [0, 0, 0, 1, .5, 0, .2, 0]], ['mist cup', [.35, 0, 0, 0, .5, 0, .3, 0]], ...MADE.map((m) => [m.name, m.f]), ...W.flora.map((F) => [F.name, F.f])]; for (const [n, g] of T) { let d = 0; for (let i = 0; i < 8; i++) d += (g[i] - f[i]) ** 2; d = Math.sqrt(d); if (d < bd) { bd = d; b = n; } } return b; }
function tongue() { const K = Object.keys(W.words).map((k) => [k, W.words[k]]).filter((e) => e[1].n > 1).sort((a, b) => b[1].n - a[1].n).slice(0, 24); return { total: W.said_ || 0, kinds: Object.keys(W.words).length, list: K.map(([k, w]) => { const g = W.guess(k); return { k, p: w.p, n: w.n, by: Object.keys(w.by).map(Number), day: w.day, last: w.last, g: g[0], c: g[1] }; }), log: W.log.slice(-7).reverse(), yours: Object.keys(W.yours).length, duos: Object.keys(W.duos).filter((k) => W.duos[k].n > 1).sort((a, b) => W.duos[b].n - W.duos[a].n).filter(((n) => (k) => { const l = Math.min(4, k.split('|').length); return (n[l] = (n[l] || 0) + 1) <= (l === 2 ? 6 : 4); })({})).map((k) => { const D = W.duos[k], L = k.split('|'), f = (s) => { const x = W.words[s], g = W.guess(s); return { k: s, p: x.p, g: g[0], c: g[1] }; }; return L.every((s) => W.words[s]) ? { k, n: D.n, rev: (W.duos[L.slice().reverse().join('|')] || { n: 0 }).n, by: Object.keys(D.by).map(Number), day: D.day, parts: L.map(f) } : null; }).filter(Boolean) }; }
function sendStat() {
  statAt = performance.now(); const n = {}; for (const c of W.cre) n[c.kind] = (n[c.kind] || 0) + 1; n.vel = W.vel.alive;
  const vs = W.vel.all.filter((q) => q.on), mean = (k) => vs.reduce((a, q) => a + q[k], 0) / Math.max(1, vs.length), near = (x, z, d, kind) => W.cre.filter((c) => c.kind === kind && Math.hypot(c.x - x, c.z - z) < d).length;
  const F = (x, z) => Math.round(50 + 42 * W.heat(x, z) - 4 * W.wx.rain);
  postMessage({ k: 'stat', t: W.t, day: W.day, n, g: W.g, ground: W.ground, wx: { aloft: W.wx.aloft, rain: W.wx.rain, hist: W.wx.hist }, pools: W.pools.filter((p) => p.born).length, food: W.food.filter((q) => W.inside(q.x, q.z, 1)).length, ev: W.ev.slice(-60), once: W.once,
    homes: W.homes.filter((h) => h.said && h.g > .05).map((h) => ({ n: h.n, o: h.o, x: h.x, z: h.z, g: h.g, v: h.v, up: h.up, low: h.low, f: F(h.wx, h.wz), snails: near(h.wx, h.wz, .2, 'snail') })),
    q: W.q, core: W.core || 0, soak: W.soak || 0, hot: W.vent && W.vent.g > .1 ? { x: W.vent.x * .9, z: W.vent.z * .9, g: W.vent.g, day: W.vent.day, fill: (W.pools.find((p) => p.hot) || { fill: 0 }).fill, f: Math.round(100 + 62 * (W.core || 0)) } : null,
    pool: W.pools[0] && W.pools[0].born && !W.pools[0].hot ? { x: W.pools[0].x * .9, z: W.pools[0].z * .9, fill: W.pools[0].fill, dir: W.pools[0].dir, born: W.pools[0].born, f: F(W.pools[0].x, W.pools[0].z) } : null,
    warm: { x: W.warm.x * .9, z: W.warm.z * .9, f: F(W.warm.x, W.warm.z), cups: near(W.warm.x, W.warm.z, .3, 'cup') }, cool: { x: W.cool.x * .9, z: W.cool.z * .9, f: F(W.cool.x, W.cool.z), dew: near(W.cool.x, W.cool.z, .35, 'dew') },
    vel: { gen: W.vel.gen, day: W.vel.day, alive: W.vel.alive, gone: W.vel.gone, came: W.vel.came, ground: W.vel.ground, mem: W.vel.mem, mean: W.vel.mean, x: mean('x') * .9, z: mean('z') * .9, f: vs.length ? F(mean('x'), mean('z')) : 0 }, skip, skill: W.skill, sp: W.sp.map((s) => ({ k: s.k, name: s.name, from: s.from, way: s.way, seek: s.seek, hue: s.hue, far: s.far, born: s.born, gone: s.gone })), who: who(), folk: W.folk.map(mind), second: W.second, came: W.came, casts: (W.casts || []).map((c) => ({ ...c, x: c.x * .9, z: c.z * .9, age: (W.day - c.day) / YEAR })), tongue: W.folk.length ? tongue() : null, things: W.things.map((g) => ({ id: g.id, n: MADE[g.m].name, x: g.x * .9, z: g.z * .9, day: g.day, by: g.by, own: g.own, seen: g.seen, moved: g.moved, given: g.given || 0 })) });
}
function who() { const c = ask && W.cre.find((q) => q.id === ask); return c && c.m ? { id: c.id, far: c.far || 0, w: c.m.w.slice(0, 9), eaten: c.m.eaten, grown: W.grown(c), lost: c.need > .3 ? c.m.hungry / TPD : 0, need: c.need, places: c.m.places.filter((p) => p.v > .08).map((p) => [p.x * .9, p.z * .9, p.v]) } : null; }
function beat() {
  const now = performance.now(), dt = Math.min(.5, (now - last) / 1000); last = now; if (!W) return; let n = 0; const stop = now + 28;
  if (skip > 0) { const e = now + 90; while (skip > 0 && performance.now() < e) { const k = Math.min(skip, 96); W.run(k); skip -= k; n += k; } acc = 0; }
  else { acc += dt * rate; if (W.folk.length) { while (acc >= 1 / PART && performance.now() < stop) { W.part(); acc -= 1 / PART; n += 1 / PART; } } else while (acc >= 1 && performance.now() < stop) { W.tick(); acc--; n++; } if (acc > 60) acc = 60; }
  if (!LIVE_.watched()) return;
  if (n) { if (W.t - fieldAt >= 400 || fieldAt < 0) sendField(); if ((W.t - skinAt >= 400 && now - skinT > 700) || (skip === 0 && n > 50 && W.t - skinAt >= 200)) sendSkin(); sendState(); }
  if (now - statAt > 250) sendStat();
}
function hello() { spN = 0; sendState(); sendField(); sendSkin(); sendState(); sendStat(); }
onmessage = (e) => { const d = e.data; if (d.k === 'new') { H = d.h; W = new World(d.seed); W.shelters(); sendField(); sendSkin(); sendState(); sendStat(); last = performance.now(); } else if (d.k === 'open') { H = d.h; W = World.load(d.s); spN = 0; sendState(); sendField(); sendSkin(); sendState(); sendStat(); last = performance.now(); } else if (d.k === 'rate') { rate = d.v; sendStat(); } else if (d.k === 'ask') { ask = d.id; if (W) sendStat(); } else if (d.k === 'skip') skip += d.v; else if (!W) return; else if (d.k === 'eye') W.look({ on: d.on, x: d.x / .9, z: d.z / .9, who: d.who }); else if (d.k === 'touch') W.touch(d.x / .9, d.z / .9, d.on); else if (d.k === 'speak') postMessage({ k: 'spoke', L: W.speak(d.text) }); else if (d.k === 'echo') postMessage({ k: 'spoke', L: [{ w: '', p: W.echo(d.s) || [] }] }); else if (d.k === 'grow') { W.run(d.v); sendField(); sendSkin(); sendState(); sendStat(); } };


return { World, WIDE, KIND, one, get W() { return W; }, set W(w) { W = w; ask = 0; spN = w.sp.length; rate = .4; }, handle: (d) => onmessage({ data: d }), stat: sendStat, things: thingsNow, species: () => { const c = W.sp.length !== spN; spN = W.sp.length; return c; } };
}
