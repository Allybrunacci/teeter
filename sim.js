/* Teeter: the tower's physics, with no drawing. A tower is layers of three blocks, bottom first; even layers run along
   x and odd layers along z, as on a real tower. Sizes are in block widths: a block is 1 wide, 3 long and 0.6 tall.

   Standing up: at every layer, the centre of mass of everything above must sit inside the rectangle the two layers
   touch over. Sway: the tower rocks; how hard is kept per axis (an amplitude that settles over time), and pulls,
   bumps and shakes add to it. Danger: how far the rocking tips the stack above each layer towards that rectangle's
   edge, so 1 means it falls. The sway meter shows danger. */
'use strict';

const BW = 1, BL = 3, BH = 0.6;
const SIM = {
  OMEGA: 12.5,     // how fast it rocks (rad/s), for drawing
  DECAY: 1.05,     // how fast the sway settles (per second)
  K_SLIDE: 0.032,  // sway for each unit a block slides, times its grip squared
  K_FAST: 0.014,   // more for each unit per second it goes faster than is safe for its grip
  K_WIGGLE: 0.004, // each change of direction
  PLACE: 0.009,    // putting a block on top
  VIS: 0.55,       // how much of the tilt is drawn
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const massOf = b => (b && KINDS[b.kind] && KINDS[b.kind].mass) || 1;

/* ---------- random numbers: small fast generators that can be saved ---------- */
function sfc32(st) {
  return () => {
    let [a, b, c, d] = st;
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    st[0] = a; st[1] = b; st[2] = c; st[3] = d;
    return t / 4294967296;
  };
}
function seedState(seed) {
  let h = 1779033703 ^ String(seed).length;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  const next = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
  const st = [next(), next(), next(), next()];
  const r = sfc32(st);
  for (let i = 0; i < 12; i++) r();
  return st;
}
function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- building a tower ---------- */
// How tight a block sits, rolled once per tower: about half are loose, a third snug and the rest tight.
function newBlock(uid, kind, rnd) {
  const r = rnd();
  const g = r < 0.45 ? rnd() * 0.2 : r < 0.8 ? 0.3 + rnd() * 0.22 : 0.62 + rnd() * 0.3;
  return { uid, kind, g, tint: rnd(), grain: rnd(), out: 0, melt: kind === 'ice' ? 4 : 0 };
}
// A fresh tower from your set, shuffled. opts: layers, leadTop, tight, wet, lean ([x, z]), swayX, placeX, shake,
// catEvery, bump, iceMelt.
function buildTower(set, rnd, opts = {}) {
  const want = (opts.layers || LAYERS) * 3;
  const order = shuffle(set.slice(), rnd).slice(0, want);
  const layers = [];
  const n = Math.ceil(order.length / 3);
  for (let k = 0; k < n; k++) layers.push([null, null, null]);
  // the last, unfinished layer fills its middle first
  order.forEach((s, idx) => {
    const k = Math.floor(idx / 3), left = order.length - k * 3;
    const slot = left >= 3 ? idx % 3 : left === 1 ? 1 : [1, 0][idx % 3];
    layers[k][slot] = newBlock(s.uid, s.kind, rnd);
  });
  if (opts.leadTop) for (let k = Math.max(0, n - opts.leadTop); k < n; k++) for (const b of layers[k]) if (b) { b.kind = 'lead'; b.temp = true; b.melt = 0; }
  if (opts.iceMelt) for (const row of layers) for (const b of row) if (b && b.kind === 'ice') b.melt = opts.iceMelt;
  const t = {
    layers, h0: n, s: [0, 0], L: (opts.lean || [0, 0]).slice(), phase: 0, danger: 0, dAt: null,
    pulls: 0, built: 0, glued: [], polished: [], noSway: 0, half: 0,
    swayX: opts.swayX || 1, placeX: opts.placeX || 1, wet: !!opts.wet, tight: opts.tight || 0,
    shakeT: 0, shakeEvery: opts.shake ? opts.shakeEvery || 3 : 0, shakeFor: opts.shake || 0,
    catEvery: opts.catEvery || 0, bump: opts.bump || 0, rs: seedState(Math.floor(rnd() * 1e9)),
  };
  t.bal = null;
  return t;
}

/* ---------- where things are ---------- */
const layerN = (t, k) => (t.layers[k] ? t.layers[k].filter(Boolean).length : 0);
const isFull = (t, k) => layerN(t, k) === 3;
function topIndex(t) {
  for (let k = t.layers.length - 1; k >= 0; k--) if (layerN(t, k)) return k;
  return -1;
}
// You can't pull from the top layer, or the one under it while the top is unfinished. A glued layer keeps its last block.
function locked(t, k) {
  const top = topIndex(t);
  return k >= top || (k === top - 1 && !isFull(t, top));
}
const gluedLast = (t, k) => t.glued.includes(k) && layerN(t, k) === 1;
const pullable = (t, k, i) => !!(t.layers[k] && t.layers[k][i]) && !locked(t, k) && !gluedLast(t, k);
const axisOf = k => (k % 2 === 0 ? [1, 0] : [0, 1]);
// A block's centre across the table, [x, z].
function blockXZ(k, i, b) {
  const o = i - 1, out = (b && b.out) || 0;
  return k % 2 === 0 ? [out, o] : [o, out];
}
function blocksAbove(t, k) {
  let n = 0;
  for (let kk = k + 1; kk < t.layers.length; kk++) n += layerN(t, kk);
  return n;
}

/* ---------- standing up ---------- */
// Which of the three places in a layer hold a block, as offsets -1, 0, 1. A glued layer counts as full while it has
// any block left in it.
function present(t, k) {
  if (t.glued.includes(k) && layerN(t, k) > 0) return [-1, 0, 1];
  const out = [];
  for (let i = 0; i < 3; i++) if (t.layers[k][i]) out.push(i - 1);
  return out;
}
// The rectangle that layer j rests on, where it crosses layer j - 1.
function supportRect(t, j) {
  const below = present(t, j - 1), above = present(t, j);
  if (!below.length || !above.length) return null;
  const lo = a => Math.min(...a) - BW / 2, hi = a => Math.max(...a) + BW / 2;
  const evenBelow = (j - 1) % 2 === 0;
  const zs = evenBelow ? below : above, xs = evenBelow ? above : below;
  return { x0: lo(xs), x1: hi(xs), z0: lo(zs), z1: hi(zs) };
}
// The centre of mass of everything from layer j up, and how high it is above the bottom of layer j.
function comAbove(t, j) {
  let m = 0, x = 0, z = 0, y = 0;
  for (let k = j; k < t.layers.length; k++) for (let i = 0; i < 3; i++) {
    const b = t.layers[k][i];
    if (!b) continue;
    const w = massOf(b), [bx, bz] = blockXZ(k, i, b);
    m += w; x += w * bx; z += w * bz; y += w * (k * BH + BH / 2);
  }
  return m ? { m, x: x / m, z: z / m, h: y / m - j * BH } : null;
}
// Every layer's footing, worked out again only when blocks move.
function balance(t) {
  if (t.bal) return t.bal;
  const out = [];
  const top = topIndex(t);
  for (let j = 1; j <= top; j++) {
    const c = comAbove(t, j);
    if (c) out.push({ j, rect: supportRect(t, j), c, h: c.h });
  }
  return (t.bal = out);
}
const touch = t => { t.bal = null; };
// Is anything already over the edge (a block pulled from under it)? Returns the layer that gives way, or null.
function fallsNow(t) {
  for (const it of balance(t)) {
    const { rect, c } = it;
    if (!rect || c.x <= rect.x0 || c.x >= rect.x1 || c.z <= rect.z0 || c.z >= rect.z1) return it;
  }
  return null;
}
// How far from the edge a tilt v ([x, z] per unit of height) takes it: 1 means over.
function dangerAlong(bal, v) {
  const mag = Math.hypot(v[0], v[1]);
  let worst = 0, at = null;
  for (const it of bal) {
    const { rect, c } = it;
    if (!rect || c.x <= rect.x0 || c.x >= rect.x1 || c.z <= rect.z0 || c.z >= rect.z1) return { d: Infinity, at: it, dir: v };
    if (mag < 1e-9) continue;
    const ux = v[0] / mag, uz = v[1] / mag;
    let tx = Infinity, tz = Infinity;
    if (ux > 1e-9) tx = (rect.x1 - c.x) / ux; else if (ux < -1e-9) tx = (rect.x0 - c.x) / ux;
    if (uz > 1e-9) tz = (rect.z1 - c.z) / uz; else if (uz < -1e-9) tz = (rect.z0 - c.z) / uz;
    const d = (mag * it.h) / Math.max(1e-6, Math.min(tx, tz));
    if (d > worst) { worst = d; at = it; }
  }
  return { d: worst, at, dir: v };
}
// The danger right now: the lean, plus the rocking at its widest, whichever way that's worst.
function danger(t) {
  const bal = balance(t);
  let best = { d: 0, at: null, dir: [0, 0] };
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const r = dangerAlong(bal, [t.L[0] + sx * t.s[0], t.L[1] + sz * t.s[1]]);
    if (r.d > best.d) best = r;
    if (!t.s[1]) break;
  }
  if (!t.s[0] && !t.s[1]) best = dangerAlong(bal, t.L);
  return best;
}
// How much tilt along an axis ([1, 0] or [0, 1]) the tower can take before it goes over.
function limitAlong(t, ax) {
  const bal = balance(t);
  let lim = Infinity;
  for (const it of bal) {
    const { rect, c } = it;
    if (!rect) return 0;
    const room = ax[0] ? Math.min(rect.x1 - c.x, c.x - rect.x0) : Math.min(rect.z1 - c.z, c.z - rect.z0);
    if (room <= 0) return 0;
    lim = Math.min(lim, room / Math.max(it.h, 1e-6));
  }
  return lim === Infinity ? 1 : lim;
}

/* ---------- grip: how tight a block sits ---------- */
// More weight above, fewer blocks sharing it, and some woods make a block tighter. 0 loose to 1 jammed.
function gripOf(t, k, i) {
  const b = t.layers[k] && t.layers[k][i];
  if (!b) return 0;
  const K = KINDS[b.kind] || {};
  const n = layerN(t, k);
  let g = 0.04 + 0.62 * b.g + 0.16 * Math.min(1, blocksAbove(t, k) / 48) + (n === 2 ? 0.14 : n === 1 ? 0.4 : 0) + (K.grip || 0);
  if (K.loose) g *= K.loose;
  if (t.wet) g *= 0.5;
  if (t.tight) g = Math.max(g, t.tight + 0.4 * b.g);
  if (K.firm) g = Math.max(g, K.firm);
  if (t.polished.includes(k)) g *= 0.15;
  if (b.wig) g *= b.wig;
  return clamp(g, 0, 1);
}
const gripWord = g => (g < 0.3 ? 'loose' : g < 0.6 ? 'snug' : 'tight');

/* ---------- what a pull is ---------- */
// The kind of pull taking block (k, i) out would be, and whether the tower can stand without it.
function pullInfo(t, k, i) {
  const row = t.layers[k];
  const n = layerN(t, k);
  let type = null;
  if (n === 3) type = i === 1 ? 'middle' : 'side';
  else if (n === 2 && i !== 1 && row[1]) type = 'spine';
  // glue holds up a layer that would otherwise give way, so those pulls count as ordinary ones
  else if (t.glued.includes(k)) type = i === 1 ? 'middle' : 'side';
  const height = topIndex(t) + 1;
  const f = k / Math.max(1, height);
  const band = f < 1 / 3 ? 'deep' : f < 2 / 3 ? 'mid' : 'high';
  return { k, i, type, band, layer: k, above: height - 1 - k, height, kind: row[i] && row[i].kind };
}
// Would the tower still stand with this block gone (ignoring sway)?
function standsWithout(t, k, i) {
  const b = t.layers[k][i];
  t.layers[k][i] = null; touch(t);
  const ok = !fallsNow(t);
  t.layers[k][i] = b; touch(t);
  return ok;
}

/* ---------- moving blocks ---------- */
// Sway multiplier from what's in the tower (lead) and the run (mods: pullSway, allSway).
function leadCut(t) {
  let n = 0;
  for (const row of t.layers) for (const b of row) if (b && b.kind === 'lead') n++;
  return Math.max(0.5, 1 - 0.08 * n);
}
function addSway(t, ax, amount) {
  t.s[0] += Math.abs(ax[0]) * amount;
  t.s[1] += Math.abs(ax[1]) * amount;
}
// Slide block (k, i) by d along its length, over dt seconds. mods: pullSway, allSway. Returns what happened.
function slide(t, k, i, d, dt, mods = {}) {
  const b = t.layers[k][i];
  const ev = { moved: 0, free: false, wiggle: false, imp: 0 };
  if (!b || !d) return ev;
  const G = gripOf(t, k, i);
  const was = b.out || 0;
  const now = clamp(was + d, -BL, BL);
  const moved = now - was;
  if (!moved) return ev;
  const dir = Math.sign(moved);
  let imp = 0;
  // changing direction works a tight block loose, at a little cost
  if (b.lastDir && dir !== b.lastDir && (b.travel || 0) > 0.04) {
    b.wig = Math.max(0.45, (b.wig || 1) * 0.8);
    b.travel = 0;
    ev.wiggle = true;
    imp += SIM.K_WIGGLE * G;
  }
  b.lastDir = dir;
  b.travel = (b.travel || 0) + Math.abs(moved);
  const v = Math.abs(moved) / Math.max(dt, 1 / 240);
  const safe = 0.5 + 2.6 * (1 - G);
  imp += Math.abs(moved) * (SIM.K_SLIDE * G * G + SIM.K_FAST * G * Math.max(0, v - safe));
  imp *= (mods.pullSway || 1) * (mods.allSway || 1) * t.swayX * leadCut(t) * (t.half > 0 ? 0.5 : 1);
  if (t.noSway > 0) imp = 0;
  addSway(t, axisOf(k), imp);
  t.pullImp = (t.pullImp || 0) + imp;
  b.out = now;
  ev.moved = moved;
  ev.imp = imp;
  ev.grip = G;
  if (Math.abs(now) >= BL - 0.02) ev.free = true;
  touch(t);
  return ev;
}
// Take a block that's come free out of the tower. Returns it, with what kind of pull it was.
function takeOut(t, k, i) {
  const info = pullInfo(t, k, i);
  const b = t.layers[k][i];
  t.layers[k][i] = null;
  touch(t);
  b.from = [k, i];
  return { b, info };
}
// The best free place on top: the middle first, then whichever edge keeps the tower straightest.
function bestSlot(t) {
  const top = topIndex(t);
  let k = top;
  if (k < 0 || isFull(t, k)) k = top + 1;
  if (!t.layers[k]) t.layers[k] = [null, null, null];
  const free = [0, 1, 2].filter(i => !t.layers[k][i]);
  if (free.includes(1)) return { k, i: 1 };
  let best = free[0], bd = Infinity;
  for (const i of free) {
    t.layers[k][i] = { kind: 'plain', out: 0 };
    touch(t);
    const d = dangerAlong(balance(t), [t.L[0] + t.s[0], t.L[1] + t.s[1]]).d + dangerAlong(balance(t), [t.L[0] - t.s[0], t.L[1] - t.s[1]]).d;
    t.layers[k][i] = null;
    if (d < bd) { bd = d; best = i; }
  }
  touch(t);
  return { k, i: best };
}
// Put a block on top. mods: allSway; flags: counterweight. Returns where it went and if it finished the layer.
function placeOnTop(t, b, mods = {}, flags = {}) {
  const { k, i } = bestSlot(t);
  b.out = 0; b.wig = 0; b.lastDir = 0; b.travel = 0;
  delete b.from;
  t.layers[k][i] = b;
  touch(t);
  const topper = isFull(t, k);
  if (topper && k >= t.h0) t.built++;
  if (flags.counterweight) { t.s[0] *= 0.7; t.s[1] *= 0.7; }
  if (b.kind !== 'bamboo' && !(t.noSway > 0)) {
    const r = sfc32(t.rs);
    const amt = SIM.PLACE * t.placeX * (mods.allSway || 1) * t.swayX * leadCut(t) * (0.7 + 0.6 * r());
    addSway(t, r() < 0.5 ? [1, 0] : [0, 1], amt);
  }
  return { k, i, topper };
}
// A bump from outside (the cat): a push of size amt in a random direction.
function bump(t, amt) {
  const r = sfc32(t.rs);
  const a = r() * Math.PI * 2;
  t.s[0] += Math.abs(Math.cos(a)) * amt;
  t.s[1] += Math.abs(Math.sin(a)) * amt;
}
// Time passes: the sway settles, shakes add to it, and we see if it's gone over. env: settle, bossX.
// Returns { d, fall, crack } where fall is the danger result when the tower goes over.
function step(t, dt, env = {}) {
  const k = SIM.DECAY * (env.settle || 1) * (t.wet ? 0.5 : 1);
  const f = Math.exp(-k * dt);
  t.s[0] *= f; t.s[1] *= f;
  if (t.s[0] < 1e-5) t.s[0] = 0;
  if (t.s[1] < 1e-5) t.s[1] = 0;
  t.phase = (t.phase + SIM.OMEGA * dt) % (Math.PI * 200);
  if (t.shakeT > 0) {
    t.shakeT -= dt;
    const r = sfc32(t.rs);
    const amt = 0.05 * dt * (env.bossX || 1) * leadCut(t);
    addSway(t, r() < 0.5 ? [1, 0] : [0, 1], amt * (0.5 + r()));
  }
  const D = danger(t);
  t.danger = D.d;
  t.dAt = D.at ? D.at.j : null;
  return { d: D.d, fall: D.d >= 1 ? D : null };
}
// How the tower leans right now, for drawing: [x, z] per unit of height.
function tiltNow(t) {
  const c = Math.cos(t.phase), c2 = Math.cos(t.phase * 1.13 + 1.3);
  return [(t.L[0] + t.s[0] * c) * SIM.VIS, (t.L[1] + t.s[1] * c2) * SIM.VIS];
}
// The ice blocks count down after every pull; the ones that reach 0 melt away. Returns the places they left.
function meltIce(t) {
  const gone = [];
  t.layers.forEach((row, k) => row.forEach((b, i) => {
    if (b && b.kind === 'ice' && b.melt > 0) {
      b.melt--;
      if (b.melt === 0) { row[i] = null; gone.push({ k, i, b }); }
    }
  }));
  if (gone.length) touch(t);
  return gone;
}
// Glass shatters when the sway goes over 75%. Returns the ones that broke.
function shatterGlass(t) {
  const gone = [];
  t.layers.forEach((row, k) => row.forEach((b, i) => {
    if (b && b.kind === 'glass' && !locked(t, k) && k < topIndex(t)) { row[i] = null; gone.push({ k, i, b }); }
  }));
  if (gone.length) touch(t);
  return gone;
}
// Every block in the tower, with where it is.
function eachBlock(t, f) {
  t.layers.forEach((row, k) => row.forEach((b, i) => { if (b) f(b, k, i); }));
}

if (typeof module !== 'undefined') module.exports = { SIM };
