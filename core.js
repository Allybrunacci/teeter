/* Teeter: saving, settings, lifetime stats and medals, sheets, toasts, sound, buzzes and full screen. */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Line icons from the page's own symbols, and game icons from icons.js.
const icon = (id, cls) => `<svg class="ui-ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const gi = (key, cls) => (ICONS[key] ? `<svg class="gi${cls ? ' ' + cls : ''}" viewBox="0 0 512 512" aria-hidden="true"><path d="${ICONS[key]}"/></svg>` : '');
function fmt(n) {
  n = Math.floor(n);
  if (Math.abs(n) >= 1e12) return (n / 1e12).toFixed(1).replace(/\.0$/, '') + 'T';
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
  if (Math.abs(n) >= 1e7) return (n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M';
  return n.toLocaleString('en-AU');
}
const fmtMult = m => (Number.isInteger(m) ? fmt(m) : (Math.round(m * 100) / 100).toLocaleString('en-AU'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const money$ = v => `$${fmt(v)}`;

/* ---------- saved game ---------- */
const STORE = 'teeter:v1';
let META = null, RUN = null, SET = null;
let NO_SAVE = false;
const SEEN_KEYS = ['perk', 'tool', 'block', 'boss', 'drill'];
const MAX_KEYS = ['spinesInTower', 'cleanInTower', 'bestPull', 'bestPush', 'tallest', 'mostSpecials', 'mostMoney'];
const SUM_KEYS = ['pulls', 'towersWon', 'bossesBeaten', 'bottomPulls', 'nerves', 'fullPerks', 'shattered', 'saves', 'legendary', 'earned'];
function freshLife() { return Object.assign(freshStats(), { runPulls: 0 }); }
function freshMeta() {
  return { runs: 0, wins: 0, bestStage: 0, lt: freshLife(), seen: Object.fromEntries(SEEN_KEYS.map(k => [k, []])), medals: {}, unlocked: ['classic'], tips: [], history: [], coachDone: false };
}
function freshSettings() { return { sound: true, haptics: true, motion: 'auto', fast: false, lefty: false, fullscreen: true, wood: 'beech', table: 'walnut' }; }
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
function loadAll() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { d = null; }
  const saved = d && isObj(d.meta) ? d.meta : {};
  META = Object.assign(freshMeta(), saved);
  META.lt = Object.assign(freshLife(), isObj(saved.lt) ? saved.lt : {});
  if (!Array.isArray(META.lt.beaten)) META.lt.beaten = [];
  if (!isObj(META.seen)) META.seen = {};
  for (const k of SEEN_KEYS) if (!Array.isArray(META.seen[k])) META.seen[k] = [];
  for (const k of ['unlocked', 'tips', 'history']) if (!Array.isArray(META[k])) META[k] = freshMeta()[k];
  if (!META.unlocked.includes('classic')) META.unlocked.unshift('classic');
  if (!isObj(META.medals)) META.medals = {};
  SET = Object.assign(freshSettings(), d && isObj(d.settings) ? d.settings : {});
  for (const k of ['wood', 'table']) if (!STYLES[k].some(s => s.id === SET[k])) SET[k] = STYLES[k][0].id;
  RUN = d && d.run && d.run.v === 1 && validRun(d.run) ? d.run : null;
  // A tower saved mid-pull starts again from still: the block slides back and the sway settles.
  if (RUN && RUN.tower) {
    const t = RUN.tower;
    t.s = [0, 0]; t.bal = null; t.danger = 0; t.shakeT = 0; t.pullImp = 0;
    eachBlock(t, b => { b.out = 0; b.lastDir = 0; b.travel = 0; });
  }
}
function validRun(r) {
  try {
    if (!Array.isArray(r.set) || r.set.length !== SET_SIZE || r.set.some(b => !KINDS[b.kind])) return false;
    if (!Array.isArray(r.rng) || r.rng.length !== 4 || !Array.isArray(r.perks) || !Array.isArray(r.tools)) return false;
    if (r.perks.some(p => !PERK[p.id]) || r.tools.some(t => !TOOL[t.id]) || r.upgrades.some(u => !UPGRADE[u])) return false;
    if (r.tower && (!Array.isArray(r.tower.layers) || r.tower.layers.some(row => !Array.isArray(row) || row.length !== 3))) return false;
    if (r.phase === 'tower' && !r.tower) return false;
    if (r.phase === 'cashout' && !r.cash) return false;
    return ['stage', 'tower', 'cashout', 'shop', 'over', 'won'].includes(r.phase);
  } catch (e) { return false; }
}
function saveAll() {
  if (NO_SAVE) return;
  try { localStorage.setItem(STORE, JSON.stringify({ meta: META, settings: SET, run: RUN, savedAt: Date.now() }, (k, v) => (k === 'bal' ? undefined : v))); } catch (e) { /* storage full or blocked */ }
}
let SAVE_T = 0;
function saveSoon() { clearTimeout(SAVE_T); SAVE_T = setTimeout(saveAll, 150); }
// What you've found, for the collection: everything seen before, and in this run.
function seenAll(type) {
  const s = new Set(META.seen[type] || []);
  if (RUN && RUN.seen && RUN.seen[type]) for (const id of RUN.seen[type]) s.add(id);
  return s;
}
// A run is over (lost, or won and finished): fold it into your lifetime record, and open what it earned.
function finishRun(r, won) {
  if (!r || r.counted) return [];
  won = !!won || !!r.won;
  r.counted = true;
  const L = META.lt, S = r.stats;
  for (const k of SUM_KEYS) L[k] = (L[k] || 0) + (S[k] || 0);
  for (const k of MAX_KEYS) L[k] = Math.max(L[k] || 0, S[k] || 0);
  if (S.bestPull >= (L.bestPull || 0)) L.bestName = S.bestName;
  L.runPulls = Math.max(L.runPulls || 0, S.pulls);
  for (const b of S.beaten) if (!L.beaten.includes(b)) L.beaten.push(b);
  for (const k of SEEN_KEYS) for (const id of r.seen[k] || []) if (!META.seen[k].includes(id)) META.seen[k].push(id);
  META.runs++;
  if (won) META.wins++;
  META.bestStage = Math.max(META.bestStage, Math.min(STAGES, r.stage + 1));
  const fresh = [];
  for (const s of SETS) {
    const u = s.unlock;
    if (!u || META.unlocked.includes(s.id)) continue;
    if ((u.stage && META.bestStage >= u.stage) || (u.win && META.wins > 0)) { META.unlocked.push(s.id); fresh.push(s.id); }
  }
  META.history.unshift({ seed: r.seed, set: r.setId, stage: r.stage + 1, won: !!won, best: S.bestPull, at: Date.now() });
  META.history = META.history.slice(0, 10);
  return fresh;
}
// Your record so far, with the run you're playing counted in, for medals.
function medalStats() {
  const L = META.lt, r = RUN && !RUN.counted ? RUN : null, S = r ? r.stats : freshStats();
  const s = {};
  for (const k of SUM_KEYS) s[k] = (L[k] || 0) + (S[k] || 0);
  for (const k of MAX_KEYS) s[k] = Math.max(L[k] || 0, S[k] || 0);
  s.runPulls = Math.max(L.runPulls || 0, S.pulls || 0);
  s.beaten = [...new Set([...(L.beaten || []), ...(S.beaten || [])])];
  s.bestStage = Math.max(META.bestStage, r ? Math.min(STAGES, r.stage + 1) : 0);
  s.wins = META.wins + (r && r.won ? 1 : 0);
  return s;
}
// Medals earned since we last looked: kept for good, and handed back to show.
function awardMedals() {
  const s = medalStats();
  const due = MEDALS.filter(m => !META.medals[m.id] && m.test(s)).map(m => m.id);
  for (const id of due) META.medals[id] = Date.now();
  if (due.length) saveSoon();
  return due;
}

/* ---------- look and feel ---------- */
const reducedMotion = () => SET.motion === 'reduced' || (SET.motion === 'auto' && window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const styleOpen = s => !s.medal || !!(META && META.medals && META.medals[s.medal]);
let TABLE_BG = {};
// The table under the tower: a wood texture under a warm lamp, or a felt or slate cloth.
function applyTheme() {
  const root = document.documentElement;
  root.classList.toggle('calm', reducedMotion());
  root.classList.toggle('lefty', !!SET.lefty);
  const tb = STYLES.table.find(s => s.id === SET.table) || STYLES.table[0];
  if (!TABLE_BG[tb.id]) {
    if (tb.wood) TABLE_BG[tb.id] = `linear-gradient(rgba(34,20,11,.6), rgba(34,20,11,.6)), url(${woodTextures(tb.wood).long.toDataURL()}) 0 0 / 1100px 275px, ${tb.c}`;
    else TABLE_BG[tb.id] = `radial-gradient(120% 80% at 50% 30%, ${tb.felt}, ${tb.c})`;
  }
  root.style.setProperty('--table', TABLE_BG[tb.id]);
  root.style.setProperty('--table-c', tb.c);
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', tb.c);
}
if (window.matchMedia) { try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', applyTheme); } catch (e) { /* old Safari */ } }

/* ---------- full screen: hides the browser's bars on Android ---------- */
const APP_FULL = !!window.matchMedia && matchMedia('(display-mode: fullscreen)').matches;
const fullOK = () => !APP_FULL && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isFullScreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const touchy = () => !!window.matchMedia && matchMedia('(pointer: coarse)').matches;
function goFull(on) {
  if (!fullOK() || on === isFullScreen()) return;
  try {
    const el = document.documentElement;
    const p = on ? (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen())
      : (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen());
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* not allowed here */ }
}

/* ---------- sheets ---------- */
let SHEET = null;
function openSheet(html, opts = {}) {
  closeSheet(true);
  const root = $('#sheet-root');
  root.innerHTML = `<div class="scrim"></div><div class="sheet${opts.cls ? ' ' + opts.cls : ''}" role="dialog" aria-modal="true" aria-label="${esc(opts.label || 'Details')}" tabindex="-1"><div class="grab"></div>${html}</div>`;
  const el = $('.sheet', root);
  const sh = { el, closed: false, close: () => closeSheet(), set: h => { el.innerHTML = '<div class="grab"></div>' + h; } };
  SHEET = { sh, opts, prevFocus: document.activeElement };
  $('.scrim', root).addEventListener('click', () => { if (!opts.modal) closeSheet(); });
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (!a || !el.contains(a) || a.disabled) return;
    if (a.dataset.act === 'close') { closeSheet(); return; }
    const f = opts.act && opts.act[a.dataset.act];
    if (f) f(a, e, sh);
  });
  el.addEventListener('change', e => { if (opts.change) opts.change(e, sh); });
  setTimeout(() => { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }, 30);
  return sh;
}
function closeSheet(now) {
  if (!SHEET) return;
  const { sh, opts, prevFocus } = SHEET;
  SHEET = null;
  sh.closed = true;
  const root = $('#sheet-root');
  const done = () => { if (!SHEET) root.innerHTML = ''; if (opts.onClose) opts.onClose(); if (prevFocus && prevFocus.focus && document.contains(prevFocus)) try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ } };
  if (now || reducedMotion()) { root.innerHTML = ''; done(); return; }
  sh.el.classList.add('closing');
  const scrim = $('.scrim', root);
  if (scrim) scrim.style.opacity = '0';
  setTimeout(done, 170);
}
const sheetHead = (iconHtml, title, sub, noClose) => `<div class="sheet-head">${iconHtml ? `<div class="sh-icon" aria-hidden="true">${iconHtml}</div>` : ''}<div class="sh-main"><h2>${esc(title)}</h2>${sub ? `<small>${sub}</small>` : ''}</div>${noClose ? '' : `<button type="button" class="icon-btn" data-act="close" aria-label="Close">${icon('close')}</button>`}</div>`;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && SHEET && !SHEET.opts.modal) { e.preventDefault(); closeSheet(); } });

/* ---------- toasts ---------- */
let TOAST_T = 0;
function toast(msg, ms = 2600) {
  const root = $('#toast-root');
  root.innerHTML = `<div class="toast" role="status">${msg}</div>`;
  clearTimeout(TOAST_T);
  TOAST_T = setTimeout(() => { root.innerHTML = ''; }, ms);
}
const say = msg => { const sr = $('#sr'); if (sr) { sr.textContent = ''; setTimeout(() => { sr.textContent = msg; }, 40); } };

/* ---------- buzzes (Android) ---------- */
function buzz(p) {
  if (!SET || !SET.haptics || !navigator.vibrate) return;
  try { navigator.vibrate(p); } catch (e) { /* not allowed */ }
}

/* ---------- sound: small synthesised wood and table sounds, quiet, and they mix with your music ---------- */
const AUD = { ctx: null, last: {} };
function audio() {
  if (!SET.sound) return null;
  if (!AUD.ctx) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
      AUD.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return null; }
  }
  if (AUD.ctx.state === 'suspended') AUD.ctx.resume().catch(() => {});
  return AUD.ctx;
}
function tone(f, d, type = 'sine', vol = 0.12, when = 0, slide) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + when;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + d + 0.02);
}
function noise(d, vol = 0.06, freq = 1800, when = 0, q = 0.8) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + when;
  const buf = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * d)), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t);
}
// A wooden knock: a short click of noise over a low, quick tone.
const knock = (f = 900, v = 0.09, when = 0) => { noise(0.045, v, f, when, 1.4); tone(f / 4.5, 0.07, 'sine', v * 0.9, when, f / 6); };
function sfx(name, k = 0) {
  if (!SET || !SET.sound) return;
  const now = performance.now();
  const gap = { slide: 45, creak: 380, tick: 60 }[name];
  if (gap && now - (AUD.last[name] || 0) < gap) return;
  AUD.last[name] = now;
  const tri = (f, d, v = 0.06, w = 0) => tone(f, d, 'triangle', v, w);
  switch (name) {
    case 'poke': knock(1100, 0.08); break;
    case 'tight': knock(1500, 0.07); knock(1700, 0.05, 0.05); break;
    case 'slide': noise(0.05, 0.03 + 0.05 * k, 2400 - 900 * k, 0, 0.6); break;
    case 'tick': noise(0.02, 0.05, 3200, 0, 2); break;
    case 'free': tone(420, 0.12, 'sine', 0.06, 0, 760); break;
    case 'place': knock(800, 0.12); knock(620, 0.06, 0.04); break;
    case 'creak': tone(80 + 40 * k, 0.32, 'sawtooth', 0.012 + 0.02 * k, 0, 60 + 30 * k); break;
    case 'fall':
      for (let i = 0; i < 14; i++) knock(500 + Math.random() * 900, 0.08 + Math.random() * 0.06, i * 0.045 + Math.random() * 0.04);
      tone(70, 0.5, 'sine', 0.16, 0.05, 40);
      break;
    case 'p': tri(523 * Math.pow(2, Math.min(k, 18) / 12), 0.08, 0.05); break;
    case 'm': tri(784 * Math.pow(2, Math.min(k, 18) / 12), 0.09, 0.06); break;
    case 'x': tri(659, 0.07, 0.06); tri(988, 0.12, 0.06, 0.06); break;
    case '$': case 'coin': tri(1319, 0.06, 0.05); tri(1760, 0.16, 0.05, 0.06); break;
    case 'score': [523, 659, 784, 1047].forEach((f, i) => tri(f, 0.1, 0.05, i * 0.06)); break;
    case 'target': [523, 659, 784, 1047, 1319].forEach((f, i) => tri(f, i === 4 ? 0.28 : 0.1, 0.06, i * 0.07)); break;
    case 'bank': [784, 988, 1175, 1568].forEach((f, i) => tri(f, i === 3 ? 0.3 : 0.08, 0.06, i * 0.07)); noise(0.08, 0.05, 5000, 0.3); break;
    case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tri(f, i === 6 ? 0.4 : 0.12, 0.06, i * 0.1)); break;
    case 'lose': [392, 370, 349, 262].forEach((f, i) => tri(f, i === 3 ? 0.5 : 0.18, 0.05, i * 0.17)); break;
    case 'buy': tri(784, 0.06, 0.05); tri(1175, 0.1, 0.05, 0.05); break;
    case 'sell': tri(1175, 0.06, 0.05); tri(784, 0.1, 0.05, 0.05); break;
    case 'nope': tone(150, 0.14, 'triangle', 0.07); break;
    case 'tap': knock(1600, 0.035); break;
    case 'open': noise(0.25, 0.04, 1400); [784, 988, 1319].forEach((f, i) => tri(f, 0.09, 0.05, 0.12 + i * 0.06)); break;
    case 'boss': tri(196, 0.2, 0.07); tri(185, 0.34, 0.07, 0.2); break;
    case 'cat': tone(620, 0.12, 'triangle', 0.06, 0, 900); tone(880, 0.22, 'triangle', 0.05, 0.11, 640); knock(700, 0.12, 0.35); break;
    case 'shake': for (let i = 0; i < 8; i++) noise(0.12, 0.04, 180 + Math.random() * 120, i * 0.11, 0.5); break;
    case 'shatter': for (let i = 0; i < 6; i++) noise(0.08, 0.06, 4000 + Math.random() * 3000, i * 0.03, 2); break;
    case 'melt': tone(900, 0.25, 'sine', 0.04, 0, 400); break;
    case 'save': [392, 523, 659].forEach((f, i) => tri(f, 0.12, 0.06, i * 0.08)); break;
    case 'medal': [1047, 1319, 1568, 2093].forEach((f, i) => tri(f, i === 3 ? 0.28 : 0.08, 0.05, i * 0.08)); break;
    case 'turn': noise(0.1, 0.025, 700); break;
    case 'deal': noise(0.05, 0.03, 4200); noise(0.05, 0.03, 3600, 0.07); break;
  }
}
