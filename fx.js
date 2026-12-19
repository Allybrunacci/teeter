/* Teeter: little effects. Floating numbers, dust and confetti on a canvas over everything, and the table jolting.
   All of them stay off, or get smaller, with less motion. */
'use strict';

const FX = { cv: null, ctx: null, parts: [], raf: 0, last: 0 };
function fxInit() {
  if (FX.cv) return;
  const cv = document.createElement('canvas');
  cv.id = 'fx-layer';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  FX.cv = cv;
  FX.ctx = cv.getContext('2d');
  const size = () => { const d = Math.min(window.devicePixelRatio || 1, 2); cv.width = innerWidth * d; cv.height = innerHeight * d; FX.dpr = d; };
  size();
  window.addEventListener('resize', size);
}
function fxLoop(now) {
  const dt = Math.min(0.05, (now - (FX.last || now)) / 1000);
  FX.last = now;
  const ctx = FX.ctx, d = FX.dpr;
  ctx.clearRect(0, 0, FX.cv.width, FX.cv.height);
  FX.parts = FX.parts.filter(p => (p.life -= dt) > 0);
  for (const p of FX.parts) {
    p.vy += (p.g || 0) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.r += (p.spin || 0) * dt;
    const a = Math.min(1, p.life / (p.fade || 0.4));
    ctx.save();
    ctx.globalAlpha = a * (p.alpha || 1);
    ctx.translate(p.x * d, p.y * d);
    ctx.rotate(p.r);
    ctx.fillStyle = p.c;
    if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.s * d, 0, Math.PI * 2); ctx.fill(); }
    else ctx.fillRect(-p.s * d, -p.s * d * (p.h || 0.5), p.s * 2 * d, p.s * d * (p.h || 0.5) * 2);
    ctx.restore();
  }
  if (FX.parts.length) FX.raf = requestAnimationFrame(fxLoop);
  else { FX.raf = 0; FX.last = 0; }
}
function fxAdd(list) {
  fxInit();
  FX.parts.push(...list);
  if (!FX.raf) FX.raf = requestAnimationFrame(fxLoop);
}
// A puff of sawdust where a block lands (css pixels).
function dust(x, y, n = 10) {
  if (reducedMotion()) return;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 50;
    out.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5 - 15, g: 30, s: 1.5 + Math.random() * 2.2, life: 0.5 + Math.random() * 0.4, c: 'rgba(240,214,170,.9)', round: true, alpha: 0.8 });
  }
  fxAdd(out);
}
// Confetti from a point, for a banked tower.
function confetti(x, y, n = 46) {
  if (reducedMotion()) return;
  const cols = ['#E2533F', '#F0B53A', '#22867F', '#FBF1DC', '#8A4FCF', '#2F9A55'];
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 180 + Math.random() * 260;
    out.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 520, s: 3 + Math.random() * 3, h: 0.45, spin: (Math.random() - 0.5) * 14, r: Math.random() * 6, life: 1.4 + Math.random() * 0.8, fade: 0.5, c: cols[i % cols.length] });
  }
  fxAdd(out);
}
// Splinters, for a fall.
function splinters(x, y, n = 24) {
  if (reducedMotion()) return;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * Math.random(), v = 60 + Math.random() * 160;
    out.push({ x: x + (Math.random() - 0.5) * 60, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 600, s: 1.5 + Math.random() * 2.5, h: 0.3, spin: (Math.random() - 0.5) * 20, r: Math.random() * 6, life: 0.9 + Math.random() * 0.5, c: Math.random() < 0.5 ? '#DDB27A' : '#B9824A' });
  }
  fxAdd(out);
}
// A number that floats up from a point (css pixels). kind: p (points), m (mult), x (times), $ (money), or plain text.
function floatText(x, y, text, kind = '') {
  const el = document.createElement('div');
  el.className = 'float-num ' + kind;
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), reducedMotion() ? 700 : 1100);
}
// The table jolts (a bump, a quake): a short shake of the play area.
function jolt(el, strong) {
  if (!el || reducedMotion()) return;
  el.classList.remove('jolt', 'jolt-big');
  void el.offsetWidth;
  el.classList.add(strong ? 'jolt-big' : 'jolt');
  setTimeout(() => el.classList.remove('jolt', 'jolt-big'), 600);
}
// A small pop on an element, when something it holds changes.
function popEl(el) {
  if (!el) return;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}
