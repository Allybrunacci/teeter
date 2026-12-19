/* Teeter: drawing the tower. A stack of wooden blocks in 3D on a canvas, with no libraries.
   The camera is orthographic (no perspective), so every face is a parallelogram on screen and its wood can be drawn
   with a plain affine transform. Looking down on the tower, a higher layer can only ever hide a lower one, so drawing
   layers bottom to top, and each layer back to front, is always right; once it falls, blocks are drawn far to near.
   Sizes are the same as sim.js: a block is 1 wide, 3 long and 0.6 tall. */
'use strict';

/* ---------- a little noise, for the wood ---------- */
function hash2(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, seed, oct = 4) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, y * f, seed + i * 31); f *= 2; amp *= 0.5; }
  return s / (1 - Math.pow(0.5, oct));
}
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixRGB = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ---------- woods and materials ---------- */
const WOODS = {
  beech: { light: '#F2D3A0', mid: '#DDB27A', dark: '#B9824A', line: '#9C6534' },
  pine: { light: '#F6D9A4', mid: '#E6B377', dark: '#C4844A', line: '#A3612F' },
  hinoki: { light: '#F7EBD3', mid: '#EBD8B4', dark: '#D2B887', line: '#B89863' },
  walnut: { light: '#B88B60', mid: '#946A45', dark: '#6E4A2C', line: '#4F321C' },
  ebony: { light: '#6A5040', mid: '#47332A', dark: '#2E211B', line: '#150D09' },
};
// What special blocks are made of. kind: wood (with paint), metal, see (see-through) or tex (a texture of its own).
const MATERIALS = {
  wood: { kind: 'wood' },
  gold: { kind: 'metal', light: '#FFF2A6', mid: '#F2C230', dark: '#B5800E', line: '#7A5205', icon: 'gold', ink: 'rgba(90,55,0,.5)' },
  lead: { kind: 'metal', light: '#B4BCC6', mid: '#838C97', dark: '#59616B', line: '#3B4148', icon: 'lead', ink: 'rgba(25,30,36,.5)' },
  glass: { kind: 'see', fill: [196, 232, 255], alpha: 0.3, edge: 'rgba(255,255,255,.85)', icon: 'glass', ink: 'rgba(255,255,255,.75)' },
  ice: { kind: 'see', fill: [226, 246, 255], alpha: 0.58, edge: 'rgba(255,255,255,.95)', frost: true },
  spring: { kind: 'wood', bands: [[0.44, 0.12, '#2FA36B']] },
  magnet: { kind: 'wood', ends: '#D8363C', icon: 'magnet', ink: 'rgba(120,20,20,.55)' },
  lucky: { kind: 'wood', bands: [[0.44, 0.12, '#E9A21B']], icon: 'lucky', ink: 'rgba(110,70,0,.6)', iconAt: [0.2, 0.8] },
  cork: { kind: 'tex', tex: 'cork', icon: 'cork', ink: 'rgba(70,40,15,.45)' },
  ebony: { kind: 'wood', wood: 'ebony', icon: 'log', ink: 'rgba(255,230,200,.3)' },
  rubber: { kind: 'tex', tex: 'rubber', icon: 'rubber', ink: 'rgba(0,40,20,.5)' },
  brick: { kind: 'tex', tex: 'brick' },
  bamboo: { kind: 'tex', tex: 'bamboo' },
  stripe: { kind: 'wood', bands: [[0.26, 0.07, '#3F6FB5'], [0.67, 0.07, '#3F6FB5']] },
};
const matOf = kind => MATERIALS[kind] || MATERIALS.wood;

const TEX = {};
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// The wood's long grain (512 x 128) and its end grain (64 x 64).
function woodTextures(name) {
  if (TEX[name]) return TEX[name];
  const W = WOODS[name] || WOODS.beech;
  const L = hexRGB(W.light), M = hexRGB(W.mid), D = hexRGB(W.dark), N = hexRGB(W.line);
  const long = makeCanvas(512, 128), lc = long.getContext('2d'), img = lc.createImageData(512, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 512; x++) {
    const warp = fbm(x / 140, y / 30, 3) * 9;
    const g = Math.sin((y + warp * 3.2) * 0.42 + fbm(x / 260, y / 9, 7) * 4);
    const ring = Math.pow(0.5 + 0.5 * g, 3);
    const fibre = fbm(x / 26, y / 1.6, 11, 3);
    let c = mixRGB(L, M, 0.25 + fibre * 0.6);
    c = mixRGB(c, D, ring * 0.55);
    c = mixRGB(c, N, Math.max(0, ring - 0.86) * 2.2);
    const i = (y * 512 + x) * 4;
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
  }
  lc.putImageData(img, 0, 0);
  const end = makeCanvas(64, 64), ec = end.getContext('2d'), eimg = ec.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const d = Math.hypot(x + 70, y - 90) + fbm(x / 9, y / 9, 5) * 7;
    const r = Math.pow(0.5 + 0.5 * Math.sin(d * 0.85), 4);
    let c = mixRGB(M, D, 0.2 + fbm(x / 4, y / 4, 9, 2) * 0.3);
    c = mixRGB(c, N, r * 0.6);
    const i = (y * 64 + x) * 4;
    eimg.data[i] = c[0]; eimg.data[i + 1] = c[1]; eimg.data[i + 2] = c[2]; eimg.data[i + 3] = 255;
  }
  ec.putImageData(eimg, 0, 0);
  return (TEX[name] = { long, end });
}
// Brushed metal, for gold and lead.
function metalTextures(name) {
  if (TEX['m:' + name]) return TEX['m:' + name];
  const m = MATERIALS[name];
  const L = hexRGB(m.light), M = hexRGB(m.mid), D = hexRGB(m.dark);
  const long = makeCanvas(256, 64), c = long.getContext('2d'), img = c.createImageData(256, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
    const brush = fbm(x / 40, y / 0.9, 21, 3);
    const sheen = Math.pow(Math.max(0, Math.sin((x - y * 1.6) / 34)), 6);
    let col = mixRGB(D, M, 0.35 + brush * 0.65);
    col = mixRGB(col, L, sheen * 0.85);
    const i = (y * 256 + x) * 4;
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return (TEX['m:' + name] = { long, end: long });
}
// Cork, rubber, brick and bamboo.
function solidTextures(name) {
  if (TEX['t:' + name]) return TEX['t:' + name];
  const long = makeCanvas(256, 64), c = long.getContext('2d'), img = c.createImageData(256, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
    let col;
    if (name === 'cork') {
      const n = fbm(x / 3, y / 3, 41, 2), sp = hash2(x, y, 7);
      col = mixRGB(hexRGB('#D2A976'), hexRGB('#A97C4E'), n);
      if (sp > 0.93) col = mixRGB(col, hexRGB('#6B4826'), 0.8);
      else if (sp < 0.04) col = mixRGB(col, hexRGB('#F0D3A6'), 0.7);
    } else if (name === 'rubber') {
      col = mixRGB(hexRGB('#2E8A59'), hexRGB('#236B45'), fbm(x / 6, y / 6, 51, 2) * 0.7);
    } else if (name === 'brick') {
      const row = Math.floor(y / 32), xo = row ? 64 : 0;
      const mortar = y % 32 < 3 || (x + xo) % 128 < 3;
      const n = fbm(x / 7, y / 5, 61, 3);
      col = mortar ? mixRGB(hexRGB('#D9CBB4'), hexRGB('#B8A88E'), n) : mixRGB(hexRGB('#C1623F'), hexRGB('#8F3E26'), n * 0.9);
    } else {
      const node = x % 85 < 4 || x % 85 > 82;
      col = mixRGB(hexRGB('#E2D38A'), hexRGB('#B8A24E'), fbm(x / 60, y / 1.2, 71, 3) * 0.8);
      if (node) col = mixRGB(col, hexRGB('#7C6A2A'), 0.75);
    }
    const i = (y * 256 + x) * 4;
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return (TEX['t:' + name] = { long, end: long });
}
// Icons from icons.js, as paths, for the marks on special blocks.
const PATHS = {};
function iconPath(key) {
  if (!PATHS[key] && typeof ICONS !== 'undefined' && ICONS[key] && typeof Path2D !== 'undefined') PATHS[key] = new Path2D(ICONS[key]);
  return PATHS[key] || null;
}

/* ---------- the view ---------- */
class TowerView {
  // opts: wood, yaw and pitch (radians), accent (selection colour), fitLayers, margin (room beside the tower for pulled
  // blocks, in block widths), shadow, edge (outline colour).
  constructor(canvas, opts = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = Object.assign({ wood: 'beech', yaw: -0.7, pitch: 0.42, accent: '#F0B53A', fitLayers: 20, margin: 2.6, shadow: true, edge: 'rgba(60,32,12,.6)' }, opts);
    this.yaw = this.opts.yaw;
    this.pitch = this.opts.pitch;
    this.tower = null;      // a sim.js tower
    this.sel = null;        // { k, i }
    this.tilt = [0, 0];     // lean, per unit of height
    this.zoom = 1;
    this.focusY = null;     // world height kept in the middle when zoomed in
    this.carry = null;      // { b, c, R }: a block in the air
    this.bodies = null;     // falling blocks
    this.show = {};         // grips (k, i) -> 0..1 to tint by, glowLoose, dimLocked, warn (layer), warnA, crack
    this.faces = [];
    this.light = norm3([-0.42, 0.78, 0.46]);
    this.resize();
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    this.cssW = r.width; this.cssH = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.round(r.width * this.dpr), h = Math.round(r.height * this.dpr);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.fit();
    return true;
  }
  // Pixels per block width, and where the tower's foot sits, so a tower of fitLayers fits with room to pull.
  fit() {
    const H = this.opts.fitLayers * BH, R = 1.5 * Math.SQRT2 + this.opts.margin, sp = Math.sin(this.pitch), cp = Math.cos(this.pitch);
    const hu = cp * H + 2 * sp * (1.5 * Math.SQRT2) + 0.4, wu = 2 * R;
    this.s0 = Math.min(this.cv.height * 0.94 / hu, this.cv.width * 0.96 / wu);
    this.cx = this.cv.width / 2;
    this.cy0 = this.cv.height / 2 + (hu / 2 - sp * 1.5 * Math.SQRT2 - 0.2) * this.s0;
    this.fy0 = (this.cy0 - this.cv.height / 2) / (cp * this.s0);
    this.applyZoom();
  }
  applyZoom() {
    const cp = Math.cos(this.pitch);
    if (this.zoom <= 1.001) { this.zoom = 1; this.s = this.s0; this.cy = this.cy0; this.focusY = null; return; }
    this.s = this.s0 * this.zoom;
    const top = this.opts.fitLayers * BH;
    const half = this.cv.height / 2 / (cp * this.s);
    const fy = clamp(this.focusY == null ? this.fy0 : this.focusY, half - 1.2, Math.max(half - 1.2, top - half + 1.2));
    this.focusY = fy;
    this.cy = this.cv.height / 2 + cp * fy * this.s;
  }
  // Zoom to z, keeping the point at css height py where it is.
  setZoom(z, py) {
    z = clamp(z, 1, 2.8);
    const cp = Math.cos(this.pitch);
    const Y = py == null ? this.cv.height / 2 : py * this.dpr;
    const wy = (this.cy - Y) / (cp * this.s);
    this.zoom = z;
    this.s = this.s0 * z;
    this.focusY = wy + (Y - this.cv.height / 2) / (cp * this.s);
    this.applyZoom();
  }
  panBy(dyCss) {
    if (this.zoom <= 1) return;
    this.focusY += dyCss * this.dpr / (Math.cos(this.pitch) * this.s);
    this.applyZoom();
  }
  // World to camera: turn by yaw about the upright, then tip by pitch so the camera looks down.
  cam(v) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const x = cy * v[0] + sy * v[2], z = -sy * v[0] + cy * v[2];
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return [x, cp * v[1] - sp * z, sp * v[1] + cp * z];
  }
  scr(v) { const c = this.cam(v); return [this.cx + c[0] * this.s, this.cy - c[1] * this.s]; }
  // Where a block is: its centre, its turn (a 3x3 matrix whose first column runs along its length) and its size.
  place(k, i, b) {
    const along = k % 2 === 0;
    const y = k * BH + BH / 2;
    const off = (i - 1) * BW, out = (b && b.out) || 0;
    const c = along ? [out, y, off] : [off, y, out];
    c[0] += this.tilt[0] * y;
    c[2] += this.tilt[1] * y;
    const R = along ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : [0, 0, -1, 0, 1, 0, 1, 0, 0];
    return { c, R, h: [BL / 2, BH / 2, BW / 2] };
  }
  draw() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.faces = [];
    if (!this.tower) return;
    if (this.opts.shadow) this.drawShadow();
    if (this.bodies) { this.drawBodies(); return; }
    const layers = this.tower.layers, n = layers.length;
    for (let k = 0; k < n; k++) {
      const row = layers[k].map((b, i) => (b ? { b, i, p: this.place(k, i, b) } : null)).filter(Boolean);
      if (!row.length) continue;
      // blocks in a layer lie side by side, so the order across them decides which is in front (even pulled out)
      const d = this.cam(k % 2 === 0 ? [0, 0, 1] : [1, 0, 0])[2];
      row.sort((a, b) => (d > 0 ? a.i - b.i : b.i - a.i));
      const lockedRow = !!this.show.dimLocked && typeof locked === 'function' && locked(this.tower, k);
      for (const it of row) this.drawBlock(it.b, it.p, !!this.sel && this.sel.k === k && this.sel.i === it.i, { k, i: it.i, locked: lockedRow });
    }
    if (this.carry) this.drawBlock(this.carry.b, { c: this.carry.c, R: this.carry.R, h: [BL / 2, BH / 2, BW / 2] }, false, null);
  }
  drawShadow() {
    const ctx = this.ctx;
    const [x, y] = this.scr([0, 0, 0]);
    const w = 3.4 * this.s, h = w * Math.sin(this.pitch) * 0.95;
    const g = ctx.createRadialGradient(x, y, 0, x, y, w);
    g.addColorStop(0, 'rgba(0,0,0,.45)');
    g.addColorStop(0.55, 'rgba(0,0,0,.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(x, y); ctx.scale(1, h / w); ctx.translate(-x, -y);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, w, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // One block: the faces you can see, wood mapped on, lit, edged, with its marks; the chosen one outlined.
  drawBlock(b, p, chosen, at) {
    const ctx = this.ctx;
    const mat = matOf(b.kind);
    const tex = mat.kind === 'metal' ? metalTextures(b.kind) : mat.kind === 'tex' ? solidTextures(mat.tex) : woodTextures(mat.wood || this.opts.wood);
    const ax = [[p.R[0], p.R[3], p.R[6]], [p.R[1], p.R[4], p.R[7]], [p.R[2], p.R[5], p.R[8]]];
    // faces: [normal axis, sign, u axis, v axis]; u runs along the wood's grain
    const FACES = [[1, 1, 0, 2], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 0, 1], [0, 1, 2, 1], [0, -1, 2, 1]];
    const drawn = [];
    const S = this.show;
    const grip = S.grips && at ? S.grips(at.k, at.i) : null;
    for (const [na, sg, ua, va] of FACES) {
      const nW = ax[na].map(v => v * sg);
      const nC = this.cam(nW);
      if (nC[2] <= 1e-6) continue;
      const corner = [0, 1, 2].map(j => p.c[j] + nW[j] * p.h[na] - ax[ua][j] * p.h[ua] - ax[va][j] * p.h[va]);
      const P0 = this.scr(corner);
      const U = this.scr(corner.map((v, j) => v + ax[ua][j] * 2 * p.h[ua]));
      const V = this.scr(corner.map((v, j) => v + ax[va][j] * 2 * p.h[va]));
      const u = [U[0] - P0[0], U[1] - P0[1]], v = [V[0] - P0[0], V[1] - P0[1]];
      const poly = [P0, U, [U[0] + v[0], U[1] + v[1]], V];
      const lit = clamp01(0.52 + 0.58 * Math.max(0, dot3(nC, this.light)));
      const isEnd = na === 0, isSide = na === 2;
      if (mat.kind === 'see') this.seeFace(poly, mat, lit, isEnd);
      else {
        const src = isEnd ? tex.end : tex.long;
        const sw = isEnd ? src.width : src.width * 0.75, sh = isEnd ? src.height : src.height * (na === 1 ? 0.62 : 0.4);
        const sx = isEnd ? 0 : ((b.grain || 0.3) * (src.width - sw)) | 0, sy = isEnd ? 0 : (((b.tint || 0.5) * 7.3 % 1) * (src.height - sh)) | 0;
        ctx.setTransform(u[0] / sw, u[1] / sw, v[0] / sh, v[1] / sh, P0[0], P0[1]);
        ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
        if (mat.bands && !isEnd) for (const [pos, wid, col] of mat.bands) { ctx.fillStyle = col; ctx.fillRect(sw * pos, 0, sw * wid, sh); }
        if (mat.ends) {
          if (isEnd) { ctx.fillStyle = mat.ends; ctx.fillRect(0, 0, sw, sh); }
          else { ctx.fillStyle = mat.ends; ctx.fillRect(0, 0, sw * 0.12, sh); ctx.fillRect(sw * 0.88, 0, sw * 0.12, sh); ctx.fillStyle = '#C9CED6'; ctx.fillRect(sw * 0.12, 0, sw * 0.03, sh); ctx.fillRect(sw * 0.85, 0, sw * 0.03, sh); }
        }
        const tint = ((b.tint || 0.5) - 0.5) * 0.12;
        const shade = 1 - lit - tint;
        if (shade > 0) { ctx.fillStyle = `rgba(30,14,4,${(shade * 0.85).toFixed(3)})`; ctx.fillRect(0, 0, sw, sh); }
        else { ctx.fillStyle = `rgba(255,246,228,${(-shade * 0.6).toFixed(3)})`; ctx.fillRect(0, 0, sw, sh); }
        if (mat.kind === 'metal') { ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, 0, sw, sh * 0.18); }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // marks on the long sides: the block's icon, a chalk cross, the ice countdown
      if (isSide && (mat.icon || b.chalk || (b.kind === 'ice' && b.melt))) this.marks(b, mat, P0, u, v);
      // gauges: how tight (x-ray), locked layers dimmed, the weak layer warned, glass cracking
      if (grip != null) {
        const col = grip < 0.3 ? '47,154,85' : grip < 0.6 ? '232,169,42' : '217,59,43';
        this.path(poly); ctx.fillStyle = `rgba(${col},${grip < 0.3 ? 0.42 : 0.36})`; ctx.fill();
      }
      if (at && at.locked) { this.path(poly); ctx.fillStyle = 'rgba(20,10,4,.28)'; ctx.fill(); }
      if (at && S.warn != null && (at.k === S.warn || at.k === S.warn - 1)) { this.path(poly); ctx.fillStyle = `rgba(217,59,43,${S.warnA || 0.25})`; ctx.fill(); }
      if (b.kind === 'glass' && S.crack) this.cracks(poly, S.crack);
      this.path(poly);
      ctx.strokeStyle = mat.kind === 'see' ? mat.edge : this.opts.edge;
      ctx.lineWidth = Math.max(1, this.s * 0.018);
      ctx.lineJoin = 'round';
      ctx.stroke();
      drawn.push(poly);
      if (at) this.faces.push({ poly, at, block: b });
    }
    if (S.glowLoose && at && !at.locked && S.loose && S.loose(at.k, at.i)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,240,190,.8)';
      ctx.lineWidth = Math.max(1.5, this.s * 0.035);
      ctx.shadowColor = 'rgba(255,230,150,.9)';
      ctx.shadowBlur = this.s * 0.25;
      for (const poly of drawn) { this.path(poly); ctx.stroke(); }
      ctx.restore();
    }
    if (chosen) {
      ctx.save();
      ctx.strokeStyle = this.opts.accent;
      ctx.lineWidth = Math.max(2, this.s * 0.07);
      ctx.shadowColor = this.opts.accent;
      ctx.shadowBlur = this.s * 0.35;
      for (const poly of drawn) { this.path(poly); ctx.stroke(); }
      ctx.restore();
    }
  }
  // A long side's marks, drawn in the face's own space (0..1 along u and v).
  marks(b, mat, P0, u, v) {
    const ctx = this.ctx;
    const vl = Math.hypot(v[0], v[1]), ul = Math.hypot(u[0], u[1]);
    if (vl < 6 * this.dpr || ul < 6 * this.dpr) return;
    const ar = vl / ul;
    ctx.save();
    ctx.setTransform(u[0], u[1], v[0], v[1], P0[0], P0[1]);
    if (mat.icon) {
      const path = iconPath(mat.icon);
      if (path) {
        const size = 0.8;
        for (const cx of mat.iconAt || [0.5]) {
          ctx.save();
          ctx.translate(cx - (size * ar) / 2, (1 - size) / 2);
          ctx.scale((size * ar) / 512, size / 512);
          ctx.fillStyle = mat.ink;
          ctx.fill(path);
          ctx.restore();
        }
      }
    }
    if (b.chalk) {
      const w2 = 0.3 * ar;
      ctx.beginPath(); ctx.moveTo(0.5 - w2, 0.2); ctx.lineTo(0.5 + w2, 0.8); ctx.moveTo(0.5 + w2, 0.2); ctx.lineTo(0.5 - w2, 0.8);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = 'rgba(255,255,255,.92)';
      ctx.lineWidth = Math.max(1.5, this.s * 0.05);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
    if (b.kind === 'ice' && b.melt) {
      const cx = P0[0] + u[0] * 0.5 + v[0] * 0.5, cy = P0[1] + u[1] * 0.5 + v[1] * 0.5;
      ctx.font = `700 ${Math.round(Math.min(vl * 0.9, 26 * this.dpr))}px Fredoka, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(25,75,115,.92)';
      ctx.fillText(String(b.melt), cx, cy + 1);
    }
  }
  // Glass and ice: see-through faces with bright edges (and frost on ice).
  seeFace(poly, mat, lit, isEnd) {
    const ctx = this.ctx;
    this.path(poly);
    const [r, g, b] = mat.fill;
    const k = 0.75 + lit * 0.35;
    ctx.fillStyle = `rgba(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)},${mat.alpha + (isEnd ? 0.12 : 0)})`;
    ctx.fill();
    ctx.save();
    ctx.clip();
    const [a, , c] = poly;
    const gr = ctx.createLinearGradient(a[0], a[1], c[0], c[1]);
    gr.addColorStop(0.18, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,.55)'); gr.addColorStop(0.38, 'rgba(255,255,255,0)');
    if (mat.frost) { gr.addColorStop(0.7, 'rgba(255,255,255,.25)'); gr.addColorStop(0.9, 'rgba(255,255,255,.5)'); }
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.restore();
  }
  // Cracks across glass when the tower sways hard. a: 0 to 1, how bad.
  cracks(poly, a) {
    const ctx = this.ctx;
    const [p0, p1, p2] = poly;
    const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u + (p2[0] - p1[0]) * v, p0[1] + (p1[1] - p0[1]) * u + (p2[1] - p1[1]) * v];
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${(0.4 + 0.5 * a).toFixed(2)})`;
    ctx.lineWidth = Math.max(1, this.s * 0.02);
    ctx.beginPath();
    const lines = [[[0.3, 0.1], [0.42, 0.5], [0.36, 0.9]], [[0.42, 0.5], [0.62, 0.35], [0.8, 0.6]], [[0.62, 0.35], [0.7, 0.05]]];
    for (const ln of lines.slice(0, a > 0.6 ? 3 : 2)) {
      const s0 = at(...ln[0]); ctx.moveTo(s0[0], s0[1]);
      for (const q of ln.slice(1)) { const s = at(...q); ctx.lineTo(s[0], s[1]); }
    }
    ctx.stroke();
    ctx.restore();
  }
  path(poly) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j][0], poly[j][1]);
    ctx.closePath();
  }
  // The block under a point (css pixels); if none, the nearest within snap css pixels. ok(k, i) filters which count.
  pick(x, y, snap = 0, ok) {
    const X = x * this.dpr, Y = y * this.dpr;
    for (let f = this.faces.length - 1; f >= 0; f--) {
      const F = this.faces[f];
      if ((!ok || ok(F.at.k, F.at.i)) && inPoly(F.poly, X, Y)) return F.at;
    }
    if (!snap) return null;
    let best = null, bd = snap * this.dpr;
    for (let f = this.faces.length - 1; f >= 0; f--) {
      const F = this.faces[f];
      if (ok && !ok(F.at.k, F.at.i)) continue;
      const d = polyDist(F.poly, X, Y);
      if (d < bd) { bd = d; best = F.at; }
    }
    return best;
  }
  // Where a block's middle is on screen (css pixels), for labels.
  pointOf(k, i) {
    const b = this.tower && this.tower.layers[k] && this.tower.layers[k][i];
    if (!b) return null;
    const [x, y] = this.scr(this.place(k, i, b).c);
    return [x / this.dpr, y / this.dpr];
  }
  // A block's length on screen: a unit vector, and css pixels per block width along it.
  axisOf(k, i) {
    const b = this.tower.layers[k][i];
    const p = this.place(k, i, b);
    const a = k % 2 === 0 ? [1, 0, 0] : [0, 0, 1];
    const s0 = this.scr(p.c), s1 = this.scr([p.c[0] + a[0], p.c[1], p.c[2] + a[2]]);
    const dx = (s1[0] - s0[0]) / this.dpr, dy = (s1[1] - s0[1]) / this.dpr;
    const len = Math.hypot(dx, dy) || 1;
    return { ux: dx / len, uy: dy / len, len };
  }
  // The top of the tower on screen (css pixels).
  topPoint() {
    const h = (topIndex(this.tower) + 1.6) * BH;
    const [x, y] = this.scr([this.tilt[0] * h, h, this.tilt[1] * h]);
    return [x / this.dpr, y / this.dpr];
  }
  // A block's place in the tower, as a body that can fly or fall.
  bodyOf(k, i, b) {
    const p = this.place(k, i, b);
    return { b, c: p.c.slice(), R: p.R.slice(), v: [0, 0, 0], w: [0, 0, 0], k, i };
  }

  /* ---------- falling ---------- */
  // The tower goes over at layer j, towards dir ([x, z]): everything above tips over the edge, then tumbles.
  startFall(j, dir) {
    const t = this.tower;
    const mag = Math.hypot(dir[0], dir[1]) || 1;
    const u = [dir[0] / mag, dir[1] / mag];
    const bodies = [];
    t.layers.forEach((row, k) => row.forEach((b, i) => { if (b) bodies.push(Object.assign(this.bodyOf(k, i, b), { up: k >= j })); }));
    const y = j * BH;
    this.pivot = [u[0] * 1.5 + this.tilt[0] * y, y, u[1] * 1.5 + this.tilt[1] * y];
    this.axis = norm3([u[1], 0, -u[0]]);
    this.fallJ = j;
    this.ang = 0; this.angV = 0.6; this.loose = false;
    this.bodies = bodies;
    this.fallT = 0;
    this.tilt = [0, 0];
    this.sel = null;
    this.carry = null;
  }
  // Move the falling blocks on by dt seconds. Returns true while anything is still moving.
  stepFall(dt) {
    if (!this.bodies) return false;
    this.fallT += dt;
    const G = 42;
    if (!this.loose) {
      this.angV += (5 + this.ang * 9) * dt;
      const da = this.angV * dt;
      this.ang += da;
      const M = rotMat(this.axis, -da);
      for (const B of this.bodies) if (B.up) {
        B.c = add3(this.pivot, mulMV(M, sub3(B.c, this.pivot)));
        B.R = mulMM(M, B.R);
      }
      if (this.ang > 0.42) {
        this.loose = true;
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const w = this.axis.map(a => -a * this.angV);
        for (const B of this.bodies) if (B.up) {
          B.v = cross3(w, sub3(B.c, this.pivot)).map(v => v * 0.9);
          B.v[1] += (rnd() - 0.4) * 2;
          B.w = [w[0] + (rnd() - 0.5) * 6, (rnd() - 0.5) * 5, w[2] + (rnd() - 0.5) * 6];
        }
        // the few layers just under the break get knocked too
        for (const B of this.bodies) if (!B.up && B.k >= this.fallJ - 3) {
          B.up = true;
          B.v = [-this.axis[2] * 1.4 * rnd(), 0.4, this.axis[0] * 1.4 * rnd()];
          B.w = [(rnd() - 0.5) * 3, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3];
        }
      }
      return true;
    }
    let moving = false;
    for (const B of this.bodies) {
      if (!B.up) continue;
      B.v[1] -= G * dt;
      B.c = add3(B.c, B.v.map(v => v * dt));
      const wl = Math.hypot(B.w[0], B.w[1], B.w[2]);
      if (wl > 1e-4) B.R = mulMM(rotMat(B.w.map(x => x / wl), wl * dt), B.R);
      const low = lowestY(B);
      if (low < 0) {
        B.c[1] -= low;
        if (B.v[1] < 0) B.v[1] = -B.v[1] * 0.28;
        B.v[0] *= 0.62; B.v[2] *= 0.62;
        B.w = B.w.map(x => x * 0.6);
      }
      if (Math.hypot(B.v[0], B.v[1], B.v[2]) > 0.25 || Math.hypot(B.w[0], B.w[1], B.w[2]) > 0.3) moving = true;
    }
    return moving && this.fallT < 4;
  }
  drawBodies() {
    const list = this.bodies.map(B => ({ B, z: this.cam(B.c)[2] })).sort((a, b) => a.z - b.z);
    for (const { B } of list) this.drawBlock(B.b, { c: B.c, R: B.R, h: [BL / 2, BH / 2, BW / 2] }, false, null);
  }
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp01 = v => Math.max(0, Math.min(1, v));
// Rotation by angle a about unit axis n (row-major 3x3).
function rotMat(n, a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = n;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
const mulMV = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
function mulMM(A, B) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return o;
}
function lowestY(B) {
  const h = [BL / 2, BH / 2, BW / 2];
  let low = Infinity;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const y = B.c[1] + B.R[3] * sx * h[0] + B.R[4] * sy * h[1] + B.R[5] * sz * h[2];
    if (y < low) low = y;
  }
  return low;
}
function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polyDist(poly, x, y) {
  if (inPoly(poly, x, y)) return 0;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = clamp01(((x - ax) * dx + (y - ay) * dy) / l2);
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

// One block on its own, for cards and the collection.
function drawBlockCard(canvas, kind, wood = 'beech', opts = {}) {
  const tv = new TowerView(canvas, Object.assign({ wood, fitLayers: 1, margin: 0.2, shadow: false, yaw: -0.5, pitch: 0.5 }, opts));
  tv.tower = { layers: [[null, { kind, tint: 0.5, grain: 0.3, out: 0, melt: 0 }, null]] };
  const c = tv.cam([0, BH / 2, 0]);
  tv.s = Math.min(tv.cv.width / 3.6, tv.cv.height / 2.2);
  tv.cx = tv.cv.width / 2 - c[0] * tv.s;
  tv.cy = tv.cv.height / 2 + c[1] * tv.s;
  tv.draw();
  return tv;
}
