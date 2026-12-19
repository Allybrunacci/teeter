/* Teeter: playing a tower. The table, gestures, the physics loop, a pull from first touch to score, falls, tools,
   boss tricks and the coach for your very first tower. */
'use strict';

const UI = { screen: 'home', busy: false, tab: 'perk' };
const P = { view: null, raf: 0, last: 0, g: null, pts: new Map(), pinch: null, pull: null, target: null, placing: false, falling: false,
  yawTo: null, shown: 0, tallyTok: 0, lastTap: null, creak: 0, coach: -1, tower: null, glassAt: 0 };
const playing = () => UI.screen === 'run' && RUN && RUN.phase === 'tower' && RUN.tower && !P.falling;
const runMods = () => modsOf(RUN);
const bossDef = () => (RUN && RUN.tower && RUN.tower.boss ? BOSS[RUN.tower.boss] : null);
const QUARTER = Math.PI / 2;

/* ---------- the play screen ---------- */
function playHTML() {
  return `<header class="top">
      <button type="button" class="menu-btn" data-act="menu" aria-label="Menu">${icon('menu')}</button>
      <div class="where grow"><h1 id="p-name"></h1><small id="p-sub"></small></div>
      <div class="money num" id="p-money"></div>
    </header>
    <section class="panel scorebox" id="p-score" aria-label="Score">
      <div class="score-row"><div><div class="label">Score</div><div class="score num" id="p-pts">0</div></div>
        <div class="tgt"><div class="label">Target</div><div class="target num" id="p-target"></div></div></div>
      <div class="bar" id="p-bar"><i></i></div>
      <div class="tally" id="p-tally"><span class="pts num" id="t-pts">0</span><span class="x" aria-hidden="true">×</span><span class="mul num" id="t-mul">0</span>
        <div class="what"><b id="t-name">Poke a block</b><small id="t-sub">to feel how tight it is</small></div></div>
    </section>
    <div class="tray" id="p-tray"></div>
    <div class="stage" id="stage">
      <canvas id="tw" aria-label="The tower"></canvas>
      <div class="boss-chip" id="boss-chip" hidden></div>
      <div class="sway" id="sway" aria-label="Sway"><span class="label">Sway</span><div class="meter"><i id="sway-i"></i></div><b class="num" id="sway-n">0%</b></div>
      <button type="button" class="turn l" data-act="turnL" aria-label="Turn the tower left">${icon('turnl')}</button>
      <button type="button" class="turn r" data-act="turnR" aria-label="Turn the tower right">${icon('turnr')}</button>
      <button type="button" class="zoom" data-act="zoom" aria-label="Zoom in" id="zoom-btn">${icon('zoomin')}</button>
      <div class="hint" id="hint" hidden></div>
      <div class="aim" id="aim" hidden></div>
      <div class="coach" id="coach" hidden></div>
      <div class="cat-walk" id="cat-walk" hidden>${gi('cat')}</div>
    </div>
    <div class="actions"><div class="tools" id="p-tools"></div><button type="button" class="btn cash big grow" id="bank" data-act="bank"></button></div>`;
}
// Build the play screen for the tower in play (keeping the view if it's the same tower).
function mountPlay(app) {
  const t = RUN.tower;
  app.innerHTML = playHTML();
  app.className = 'app run-screen tower-screen';
  const cv = $('#tw');
  const keep = P.view && P.tower === t;
  const old = P.view;
  P.view = new TowerView(cv, { wood: SET.wood, accent: '#F0B53A', fitLayers: Math.max(19.5, topIndex(t) + 2.5) });
  if (keep) { P.view.yaw = old.yaw; P.view.zoom = old.zoom; P.view.focusY = old.focusY; P.view.applyZoom(); }
  P.view.tower = t;
  P.tower = t;
  P.falling = false;
  P.placing = false;
  P.pull = null;
  P.g = null;
  P.target = null;
  P.shown = t.score;
  P.yawTo = null;
  setupShow();
  const st = $('#stage');
  st.addEventListener('pointerdown', stageDown);
  st.addEventListener('pointermove', stageMove);
  st.addEventListener('pointerup', stageUp);
  st.addEventListener('pointercancel', stageUp);
  st.addEventListener('contextmenu', e => e.preventDefault());
  st.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); P.view.setZoom(P.view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientY - r.top); zoomIcon(); wake(); }, { passive: false });
  updateHud(true);
  if (t.coach && !META.coachDone) { if (P.coach < 0) P.coach = 0; showCoach(); } else P.coach = -1;
  requestAnimationFrame(() => { P.view.resize(); wake(); });
}
// What the drawing shows besides the wood: how tight blocks are (x-ray), loose ones glowing, locked layers.
function setupShow() {
  const t = RUN.tower, blind = !!(bossDef() && bossDef().blind);
  const xray = (t.xray || hasFlag(RUN, 'xray')) && !blind;
  P.view.show = {
    dimLocked: true,
    grips: xray ? (k, i) => gripOf(t, k, i) : null,
    glowLoose: hasFlag(RUN, 'glow') && !blind,
    loose: (k, i) => gripOf(t, k, i) < 0.3,
    warn: null, crack: 0,
  };
}
function updateHud(now) {
  if (!RUN || !RUN.tower || !$('#p-name')) return;
  const t = RUN.tower;
  $('#p-name').textContent = t.name;
  $('#p-sub').textContent = `${RUN.stage < STAGES ? `Stage ${RUN.stage + 1}` : 'Encore'} · ${stageName(RUN.stage)}`;
  $('#p-money').innerHTML = money$(RUN.money);
  $('#p-target').textContent = fmt(t.target);
  if (now) P.shown = t.score;
  showScore();
  $('#p-tray').innerHTML = perkTray(true);
  $('#p-tools').innerHTML = toolTray();
  bankButton();
  bossChip();
}
function showScore() {
  const t = RUN.tower;
  $('#p-pts').textContent = fmt(P.shown);
  const bar = $('#p-bar');
  bar.classList.toggle('over', P.shown >= t.target);
  $('i', bar).style.width = Math.min(100, (P.shown / t.target) * 100) + '%';
  bar.setAttribute('aria-label', `${fmt(P.shown)} of ${fmt(t.target)}`);
}
function bankButton() {
  const b = $('#bank'), t = RUN.tower;
  if (!b) return;
  const reward = towerReward(RUN, t.idx), pay = BASE.pushPay + runMods().pushPay;
  b.disabled = !t.reached;
  b.classList.toggle('ready', t.reached);
  if (!t.reached) b.innerHTML = `<span class="stack">Bank it<small>${fmt(t.target - t.score)} more to go</small></span>`;
  else if (!t.pushes) b.innerHTML = `<span class="stack">Bank it<small>Target beaten · $${reward} now, +$${pay} a pull if you push on</small></span>`;
  else b.innerHTML = `<span class="stack">Bank it<small>$${reward} + $${t.pushes * pay} for pushing on ${t.pushes}</small></span>`;
}
function bossChip() {
  const el = $('#boss-chip'), B = bossDef();
  if (!el) return;
  $$('.stage .turn').forEach(b => { b.classList.toggle('off', !!(B && B.noTurn)); if (B && B.noTurn) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); });
  if (!B) { el.hidden = true; return; }
  const t = RUN.tower;
  let s = B.name;
  if (B.every) s += B.bump ? ` · jumps up in ${t.eventIn} pull${t.eventIn === 1 ? '' : 's'}` : ` · shakes in ${t.eventIn} pull${t.eventIn === 1 ? '' : 's'}`;
  else s += ' · ' + B.text.replace(/\.$/, '');
  el.innerHTML = `${gi(B.icon)}<span>${esc(s)}</span>`;
  el.hidden = false;
  el.classList.toggle('soon', !!B.every && t.eventIn === 1);
}
// Perk cards in a row; tap for details. live: in a tower (cards show their current numbers).
function perkTray(live) {
  const n = perkSlots(RUN);
  const cards = RUN.perks.map(p => perkCard(p, live)).join('');
  const empty = Array.from({ length: Math.max(0, n - RUN.perks.length) }, () => '<div class="slot" aria-hidden="true"></div>').join('');
  return cards + empty;
}
function perkCard(p, live) {
  const d = PERK[p.id];
  const v = d.val ? d.val(p.st || {}, RUN) : '';
  return `<button type="button" class="card sm r${d.rarity}" data-act="perk" data-uid="${p.uid}" aria-label="${esc(d.name)}: ${esc(d.text)}">${gi(d.icon)}${v && live !== false ? `<span class="val">${esc(v)}</span>` : ''}</button>`;
}
function toolTray() {
  const n = toolSlots(RUN);
  const cards = RUN.tools.map(x => `<button type="button" class="card sm tool" data-act="tool" data-uid="${x.uid}" aria-label="${esc(TOOL[x.id].name)}: ${esc(TOOL[x.id].text)}">${gi(TOOL[x.id].icon)}</button>`).join('');
  return cards + Array.from({ length: Math.max(0, n - RUN.tools.length) }, () => '<div class="slot" aria-hidden="true"></div>').join('');
}

/* ---------- the loop ---------- */
function wake() {
  if (!P.raf) { P.last = performance.now(); P.raf = requestAnimationFrame(frame); }
}
function frame(now) {
  P.raf = 0;
  if (!P.view || !document.contains(P.view.cv)) return;
  const dt = Math.min(0.05, Math.max(0, (now - P.last) / 1000));
  P.last = now;
  let busy = false;
  if (P.view.bodies) {
    busy = P.view.stepFall(dt);
    P.view.draw();
    if (!busy && !P.fallDone) { P.fallDone = true; setTimeout(fallFinished, 450); }
    if (busy) P.raf = requestAnimationFrame(frame);
    return;
  }
  const t = RUN && RUN.tower;
  if (t && P.tower === t && RUN.phase === 'tower' && !P.falling) {
    const m = runMods(), B = bossDef();
    const r = step(t, dt, { settle: m.settle, bossX: m.bossX });
    if (r.fall) handleFall(r.fall);
    if (!P.falling) {
      P.view.tilt = tiltNow(t);
      swayMeter(t.danger);
      P.view.show.warn = t.danger > 0.55 && t.dAt ? t.dAt : null;
      P.view.show.warnA = 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(now / 140));
      P.view.show.crack = t.danger > 0.4 ? clamp((t.danger - 0.4) / 0.35, 0, 1) : 0;
      if (t.danger > 0.5 && now - P.creak > 420) { P.creak = now; sfx('creak', clamp((t.danger - 0.5) * 2, 0, 1)); if (t.danger > 0.75) buzz(8); }
      if (t.danger > 0.75) glassBreaks();
      if (t.shakeT > 0 && B && B.shake) busy = true;
    }
    busy = busy || t.s[0] > 2e-4 || t.s[1] > 2e-4 || t.shakeT > 0;
  }
  if (P.yawTo != null) {
    const d = P.yawTo - P.view.yaw;
    P.view.yaw += d * (1 - Math.exp(-dt * 16));
    if (Math.abs(d) < 0.002) { P.view.yaw = P.yawTo; P.yawTo = null; }
    else busy = true;
  }
  busy = busy || !!P.g || P.placing || !!P.anim;
  if (P.anim) busy = P.anim(now) !== false || busy;
  P.view.draw();
  placeHint();
  if (busy) P.raf = requestAnimationFrame(frame);
}
let METER_SHOWN = 0;
function swayMeter(d) {
  const v = Math.min(1, d || 0);
  METER_SHOWN = v > METER_SHOWN ? v : METER_SHOWN + (v - METER_SHOWN) * 0.12;
  const i = $('#sway-i'), n = $('#sway-n'), box = $('#sway');
  if (!i) return;
  const pct = Math.round(METER_SHOWN * 100);
  i.style.height = pct + '%';
  i.style.backgroundPosition = `0 ${100 - pct}%`;
  n.textContent = pct + '%';
  box.classList.toggle('warn', pct >= 50 && pct < 80);
  box.classList.toggle('danger', pct >= 80);
}
// Glass shatters for good when the sway goes over 75%.
function glassBreaks() {
  const t = RUN.tower;
  const gone = shatterGlass(t);
  if (!gone.length) return;
  for (const g of gone) { const s = RUN.set.find(x => x.uid === g.b.uid); if (s) s.kind = 'plain'; }
  RUN.stats.shattered += gone.length;
  sfx('shatter'); buzz([20, 20, 20]);
  toast(`${gi('glass', 'inline')} ${gone.length === 1 ? 'A glass block' : gone.length + ' glass blocks'} shattered`);
  saveSoon();
}

/* ---------- gestures ---------- */
function localXY(e) { const r = P.view.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
const pullOK = (k, i) => pullable(RUN.tower, k, i);
function stageDown(e) {
  if (e.target.closest('button')) return;
  if (!playable()) return;
  e.preventDefault();
  const [x, y] = localXY(e);
  P.pts.set(e.pointerId, [x, y]);
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  if (P.pts.size === 2) {
    const [a, b] = [...P.pts.values()];
    P.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: P.view.zoom, y: (a[1] + b[1]) / 2 };
    if (P.g && P.g.mode === 'pull') endPull();
    P.g = null;
    return;
  }
  if (P.pts.size > 2) return;
  let hit = null, drag = null;
  if (!P.target && !P.placing) {
    const exact = P.view.pick(x, y, 0, pullOK);
    hit = exact || P.view.pick(x, y, 16, pullOK);
    // a drag that starts close to the block you poked (but on no block) pulls that one
    const s = P.view.sel;
    let near = null;
    if (s && RUN.tower.layers[s.k][s.i]) {
      const X = x * P.view.dpr, Y = y * P.view.dpr;
      const d = Math.min(...P.view.faces.filter(f => f.at.k === s.k && f.at.i === s.i).map(f => polyDist(f.poly, X, Y)));
      if (d <= 14 * P.view.dpr) near = s;
    }
    drag = exact || near;
  }
  P.g = { id: e.pointerId, x0: x, y0: y, x, y, t: e.timeStamp, hit, drag, mode: null };
  wake();
}
function stageMove(e) {
  if (!P.pts.has(e.pointerId)) return;
  const [x, y] = localXY(e);
  P.pts.set(e.pointerId, [x, y]);
  if (P.pinch && P.pts.size >= 2) {
    const [a, b] = [...P.pts.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    P.view.setZoom(P.pinch.z * d / Math.max(20, P.pinch.d), P.pinch.y);
    zoomIcon();
    wake();
    return;
  }
  const g = P.g;
  if (!g || g.id !== e.pointerId) return;
  const dx = x - g.x, dy = y - g.y, dt = Math.max(1, e.timeStamp - g.t);
  if (!g.mode && Math.hypot(x - g.x0, y - g.y0) > 7) {
    g.mode = g.drag && !P.target ? 'pull' : 'view';
    if (g.mode === 'pull') { g.hit = g.drag; startPull(g.hit); }
  }
  if (g.mode === 'pull') pullMove(g, dx, dy, dt);
  else if (g.mode === 'view') {
    if (Math.abs(dx) > Math.abs(dy) * 0.6) {
      if (bossDef() && bossDef().noTurn) { if (!g.warned) { g.warned = true; toast('The lights are out: you can’t turn the tower in a power cut'); } }
      else { P.yawTo = null; P.view.yaw += dx * 0.012; }
    }
    if (P.view.zoom > 1 && Math.abs(dy) > Math.abs(dx) * 0.6) P.view.panBy(dy);
  }
  g.x = x; g.y = y; g.t = e.timeStamp;
  wake();
}
function stageUp(e) {
  const had = P.pts.has(e.pointerId);
  P.pts.delete(e.pointerId);
  if (P.pinch) { if (P.pts.size < 2) P.pinch = null; return; }
  const g = P.g;
  if (!had || !g || g.id !== e.pointerId) return;
  P.g = null;
  const [x, y] = localXY(e);
  if (!g.mode && e.type !== 'pointercancel') tap(x, y, g.hit);
  else if (g.mode === 'view') snapYaw();
  else if (g.mode === 'pull') endPull();
  wake();
}
function tap(x, y, hit) {
  if (P.target) { aimAt(x, y); return; }
  if (P.placing) return;
  const now = performance.now();
  const dbl = P.lastTap && now - P.lastTap.t < 320 && Math.hypot(P.lastTap.x - x, P.lastTap.y - y) < 36;
  P.lastTap = { t: now, x, y };
  if (hit) { poke(hit); return; }
  if (dbl) { P.lastTap = null; P.view.setZoom(P.view.zoom > 1.2 ? 1 : 2, y); zoomIcon(); return; }
  const any = P.view.pick(x, y, 6);
  if (any && locked(RUN.tower, any.k)) { showHint(any, 'Locked: top layers stay put', 'muted'); sfx('nope'); return; }
  if (any && RUN.tower.layers[any.k][any.i]) { poke(any); return; }
  deselect();
}
function snapYaw() {
  const base = P.view.opts.yaw;
  P.yawTo = base + Math.round((P.view.yaw - base) / QUARTER) * QUARTER;
}
function turn(dir) {
  if (!playable()) return;
  if (bossDef() && bossDef().noTurn) { toast('The lights are out: you can’t turn the tower in a power cut'); sfx('nope'); return; }
  const base = P.view.opts.yaw, from = P.yawTo != null ? P.yawTo : P.view.yaw;
  P.yawTo = base + Math.round((from - base) / QUARTER) * QUARTER + dir * QUARTER;
  sfx('turn');
  hideHint();
  wake();
}
function zoomToggle() {
  if (!P.view) return;
  const s = P.view.sel, pt = s ? P.view.pointOf(s.k, s.i) : null;
  P.view.setZoom(P.view.zoom > 1.2 ? 1 : 2, pt ? pt[1] : P.view.cssH * 0.62);
  zoomIcon();
  wake();
}
function zoomIcon() {
  const b = $('#zoom-btn');
  if (!b) return;
  const z = P.view.zoom > 1.05;
  b.innerHTML = icon(z ? 'zoomout' : 'zoomin');
  b.setAttribute('aria-label', z ? 'Zoom out' : 'Zoom in');
}
function playable() { return playing() && !P.placing; }

/* ---------- poking and pulling ---------- */
function select(sel) {
  P.view.sel = { k: sel.k, i: sel.i };
}
function deselect() {
  if (P.view) P.view.sel = null;
  hideHint();
  tallyIdle();
  wake();
}
function poke(sel) {
  const t = RUN.tower, b = t.layers[sel.k][sel.i];
  if (!b) return;
  if (locked(t, sel.k)) { showHint(sel, 'Locked: top layers stay put', 'muted'); sfx('nope'); return; }
  select(sel);
  const B = bossDef(), blind = !!(B && B.blind);
  const G = gripOf(t, sel.k, sel.i), w = gripWord(G);
  const holds = !standsWithout(t, sel.k, sel.i);
  const K = KINDS[b.kind];
  const words = [];
  if (b.kind !== 'plain') words.push(K.name);
  if (!blind) words.push(w === 'loose' ? 'Loose' : w === 'snug' ? 'Snug · go easy' : 'Tight · wiggle it');
  else words.push('Can’t tell');
  if (holds) words.push('Holds it up!');
  showHint(sel, words.join(' · '), holds ? 'bad' : w);
  if (blind) { sfx('poke'); buzz(10); }
  else if (w === 'tight') { sfx('tight'); buzz([24, 40, 24]); }
  else { sfx('poke'); buzz(w === 'loose' ? 8 : 16); }
  say(words.join(', '));
  tallyPreview(sel);
  if (P.coach === 0) { P.coach = 1; showCoach(); }
  // a spring pops right out; a loose block shuffles out a little
  if (b.kind === 'spring' && !holds) { popOut(sel); return; }
  if (w === 'loose' && !blind && Math.abs(b.out || 0) < 0.25) { b.out = 0.28 * facing(sel.k); touch(t); }
  wake();
}
// Which way a block's near end points (+1 or -1), so pokes slide it towards you.
function facing(k) { return P.view.cam(k % 2 === 0 ? [1, 0, 0] : [0, 0, 1])[2] >= 0 ? 1 : -1; }
function startPull(sel) {
  const t = RUN.tower;
  if (!t.layers[sel.k][sel.i] || !pullable(t, sel.k, sel.i)) return;
  if (!P.view.sel || P.view.sel.k !== sel.k || P.view.sel.i !== sel.i) { select(sel); tallyPreview(sel); }
  if (!P.pull || P.pull.k !== sel.k || P.pull.i !== sel.i) {
    t.pullImp = 0;
    P.pull = { k: sel.k, i: sel.i, t0: performance.now(), sway0: t.danger || 0 };
  }
  hideHint();
}
function pullMove(g, dx, dy, dtMs) {
  const t = RUN.tower, sel = g.hit;
  if (!P.pull || !t.layers[sel.k][sel.i]) return;
  const ax = P.view.axisOf(sel.k, sel.i);
  const d = (dx * ax.ux + dy * ax.uy) / ax.len;
  if (!d) return;
  const m = runMods();
  const ev = slide(t, sel.k, sel.i, d, dtMs / 1000, { pullSway: m.pullSway, allSway: m.allSway });
  if (ev.wiggle) { sfx('tick'); buzz(6); }
  if (Math.abs(ev.moved) > 0.008) { sfx('slide', ev.grip || 0); if ((ev.grip || 0) > 0.6) buzz(4); }
  if (P.coach === 1 && Math.abs(t.layers[sel.k][sel.i].out) > 1) { P.coach = 2; showCoach(); }
  if (ev.free) { P.g = null; freeBlock(sel); }
}
function endPull() {
  // let go part-way: the block stays where it is, like a real one
  P.g = null;
}
// A spring pops out by itself, and the mallet knocks a block out: no sway either way.
function popOut(sel, why) {
  const t = RUN.tower, b = t.layers[sel.k][sel.i];
  const dir = (b.out || 0) !== 0 ? Math.sign(b.out) : facing(sel.k);
  t.pullImp = 0;
  P.pull = { k: sel.k, i: sel.i, t0: performance.now() - 1200, sway0: t.danger || 0 };
  P.placing = true;
  hideHint();
  sfx(why === 'mallet' ? 'place' : 'free');
  const from = b.out || 0, t0 = performance.now();
  P.anim = now => {
    const f = Math.min(1, (now - t0) / 240);
    b.out = from + (dir * BL - from) * (f * f);
    touch(t);
    if (f >= 1) { P.anim = null; P.placing = false; freeBlock(sel); return false; }
    return true;
  };
  wake();
}
// The block's come free: take it out, carry it to the top, put it down, and score it.
function freeBlock(sel) {
  const t = RUN.tower;
  const b0 = t.layers[sel.k][sel.i];
  if (!b0 || P.placing) return;
  const limit = limitAlong(t, axisOf(sel.k));
  const imp = t.pullImp || 0;
  const secs = P.pull ? (performance.now() - P.pull.t0) / 1000 : 2;
  const sway = Math.max(t.danger || 0, P.pull ? P.pull.sway0 : 0);
  const from = P.view.bodyOf(sel.k, sel.i, b0);
  const { b, info } = takeOut(t, sel.k, sel.i);
  P.pull = null;
  P.view.sel = null;
  hideHint();
  sfx('free'); buzz(10);
  const gone = fallsNow(t);
  if (gone) {
    // it held the tower up
    P.view.carry = { b, c: from.c, R: from.R };
    handleFall({ d: Infinity, at: gone, dir: staticDir(gone) });
    return;
  }
  const slot = bestSlot(t);
  const to = P.view.place(slot.k, slot.i, { out: 0 });
  P.placing = true;
  const t0 = performance.now(), dur = reducedMotion() ? 120 : 360;
  P.view.carry = { b, c: from.c.slice(), R: from.R.slice() };
  P.anim = now => {
    const f = Math.min(1, (now - t0) / dur), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
    const c = [0, 1, 2].map(j => from.c[j] + (to.c[j] - from.c[j]) * e);
    c[1] += Math.sin(Math.PI * f) * 1.6;
    const turnR = from.R[0] !== to.R[0] && f > 0.5;
    P.view.carry.c = c;
    P.view.carry.R = turnR ? to.R : from.R;
    if (f >= 1) { P.anim = null; landBlock(b, info, { secs, imp, limit, sway }); return false; }
    return true;
  };
  wake();
}
function landBlock(b, info, p) {
  const t = RUN.tower;
  P.view.carry = null;
  const pl = placeOnTop(t, b, runMods(), { counterweight: hasFlag(RUN, 'counterweight') });
  P.placing = false;
  sfx('place'); buzz(12);
  const tp = P.view.topPoint();
  const r = P.view.cv.getBoundingClientRect();
  dust(r.left + tp[0], r.top + tp[1] + 10);
  const { res, ev } = finishPull(RUN, Object.assign({ info, b, topper: pl.topper }, p));
  if (P.view.opts.fitLayers < topIndex(t) + 2.5) { P.view.opts.fitLayers = topIndex(t) + 3; P.view.fit(); }
  showTally(res);
  pullEvents(ev, res);
  updateHud();
  P.shown = Math.min(P.shown, t.score);
  saveSoon();
  medalToasts();
  if (P.coach >= 0 && P.coach < 3) { P.coach = 3; showCoach(); }
  wake();
}
function pullEvents(ev, res) {
  const t = RUN.tower;
  if (res.lucky) toast(`${gi('lucky', 'inline')} Lucky!`, 1600);
  if (ev.midas) toast(`${gi('coins', 'inline')} Midas: that block turned to gold, for good`);
  if (ev.tax) { const m = $('#p-money'); if (m) { const r = m.getBoundingClientRect(); floatText(r.left + r.width / 2, r.bottom, `-$${ev.tax}`, 'cost'); } }
  if (ev.melted.length) { sfx('melt'); toast(`${gi('ice', 'inline')} ${ev.melted.length === 1 ? 'An ice block' : ev.melted.length + ' ice blocks'} melted away`); }
  if (ev.reachedNow) {
    setTimeout(() => { sfx('target'); popEl($('#bank')); }, 500);
    if (P.coach >= 0 && P.coach < 4) { P.coach = 4; showCoach(); }
    else toast(`Target beaten! Bank it, or push on for $${BASE.pushPay + runMods().pushPay} a pull`, 3200);
  }
  if (ev.cat) catBump(ev.bump);
  if (ev.shake) { sfx('shake'); jolt($('#stage'), false); toast(`${gi('washer', 'inline')} The washing machine’s on!`, 2200); }
  if (t.netUsed && !t.netShown) t.netShown = true;
}
// The cat walks across the table and bumps it.
function catBump(amt) {
  const el = $('#cat-walk');
  if (el) { el.hidden = false; el.classList.remove('walk'); void el.offsetWidth; el.classList.add('walk'); }
  sfx('cat');
  setTimeout(() => {
    if (!RUN || !RUN.tower || P.falling) return;
    bump(RUN.tower, amt);
    jolt($('#stage'), true);
    buzz([30, 30, 50]);
    wake();
  }, reducedMotion() ? 200 : 650);
  setTimeout(() => { if (el) el.hidden = true; }, 1600);
}

/* ---------- the tally ---------- */
function tallyIdle() {
  if (!$('#t-name')) return;
  $('#p-tally').classList.add('idle');
  $('#t-pts').textContent = '0'; $('#t-mul').textContent = '0';
  $('#t-name').textContent = 'Poke a block';
  $('#t-sub').textContent = 'to feel how tight it is';
}
function tallyPreview(sel) {
  const t = RUN.tower;
  const pv = previewPull(RUN, sel.k, sel.i);
  const tl = $('#p-tally');
  if (!tl) return;
  tl.classList.add('idle');
  if (!pv) {
    $('#t-pts').textContent = '-'; $('#t-mul').textContent = '-';
    $('#t-name').textContent = 'Won’t stand';
    $('#t-sub').textContent = `layer ${sel.k + 1} of ${topIndex(t) + 1}`;
    return;
  }
  $('#t-pts').textContent = fmt(pv.points);
  $('#t-mul').textContent = fmtMult(pv.mult);
  $('#t-name').textContent = pv.zero ? `${pv.zero}: no score` : pv.name;
  $('#t-sub').textContent = `layer ${sel.k + 1} of ${topIndex(t) + 1}${pv.zero ? '' : ' · about ' + fmt(pv.total)}`;
}
// Show a pull's score building up, step by step, then add it to the score.
async function showTally(res) {
  const tok = ++P.tallyTok;
  const t = RUN.tower, fast = SET.fast || reducedMotion();
  const tl = $('#p-tally');
  if (!tl) return;
  tl.classList.remove('idle');
  const tp = $('#t-pts'), tm = $('#t-mul');
  $('#t-name').textContent = res.zero ? `${res.zero}: no score` : res.name;
  const extras = [res.clean ? 'Clean pull' : '', res.topper ? 'Layer done' : '', res.kind !== 'plain' ? KINDS[res.kind].name : ''].filter(Boolean);
  $('#t-sub').textContent = extras.join(' · ') || 'Nice pull';
  const wait = ms => sleep(fast ? ms * 0.45 : ms);
  const steps = res.steps || [];
  let k = 0;
  for (const s of steps) {
    if (tok !== P.tallyTok) return;
    tp.textContent = fmt(s.points);
    tm.textContent = fmtMult(s.mult);
    if (s.k === 'base') { popEl(tp); popEl(tm); await wait(160); continue; }
    const where = stepSource(s.src);
    const label = s.k === 'p' ? `+${fmt(s.v)}` : s.k === 'm' ? `+${fmtMult(s.v)} mult` : s.k === 'x' ? `×${fmtMult(s.v)} mult` : s.k === 'xp' ? `×${fmtMult(s.v)} points` : `+$${s.v}`;
    if (where) floatText(where[0], where[1], label, s.k === 'p' || s.k === 'xp' ? 'p' : s.k === '$' ? 'cash' : 'm');
    popEl(s.k === 'p' || s.k === 'xp' ? tp : s.k === '$' ? $('#p-money') : tm);
    if (s.src && s.src.t === 'perk') popEl($(`#p-tray [data-uid="${s.src.uid}"]`));
    sfx(s.k === 'p' || s.k === 'xp' ? 'p' : s.k === '$' ? '$' : s.k === 'x' ? 'x' : 'm', k++);
    await wait(120);
  }
  if (tok !== P.tallyTok) return;
  $('#t-sub').textContent = `= ${fmt(res.total)}` + (extras.length ? ' · ' + extras.join(' · ') : '');
  sfx('score');
  const from = P.shown, to = t.score, t0 = performance.now(), dur = fast ? 250 : 520;
  await new Promise(done => {
    const tick = () => {
      if (tok !== P.tallyTok || !$('#p-pts')) { done(); return; }
      const f = Math.min(1, (performance.now() - t0) / dur);
      P.shown = Math.round(from + (to - from) * f);
      showScore();
      if (f < 1) requestAnimationFrame(tick); else done();
    };
    requestAnimationFrame(tick);
  });
  if (tok === P.tallyTok && $('#p-money')) $('#p-money').innerHTML = money$(RUN.money);
}
// Where a scoring step comes from, on screen, for its floating number.
function stepSource(src) {
  if (!src) return null;
  let el = null;
  if (src.t === 'perk') el = $(`#p-tray [data-uid="${src.uid}"]`);
  else el = $('#p-tally');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return src.t === 'perk' ? [r.left + r.width / 2, r.top] : [r.left + r.width * 0.3, r.top + 8];
}

/* ---------- hints and the coach ---------- */
let HINT = null;
function showHint(sel, text, kind) {
  const el = $('#hint');
  if (!el) return;
  el.textContent = text;
  el.className = 'hint ' + (kind || '');
  el.hidden = false;
  HINT = { k: sel.k, i: sel.i };
  placeHint();
}
function hideHint() { const el = $('#hint'); if (el) el.hidden = true; HINT = null; }
function placeHint() {
  const el = $('#hint');
  if (!el || el.hidden || !HINT || !P.view) return;
  const pt = P.view.pointOf(HINT.k, HINT.i);
  if (!pt) { hideHint(); return; }
  const w = el.offsetWidth, W = P.view.cssW;
  el.style.left = clamp(pt[0], w / 2 + 4, W - w / 2 - 40) + 'px';
  el.style.top = Math.max(el.offsetHeight + 6, pt[1] - 16) + 'px';
}
const COACH = [
  'Tap a block to feel how tight it is.',
  'Now drag it out along its length. Slow and steady keeps the sway down. Swipe beside the tower to turn it.',
  'Keep going: pull it all the way out.',
  'It goes on top by itself. Every pull scores points × mult. Deeper blocks are worth more. Reach the target before the tower falls!',
  'Target beaten! Bank it to win the tower, or push on for $1 a pull. If it falls before you bank, you lose that bonus.',
];
function showCoach() {
  const el = $('#coach');
  if (!el) return;
  if (P.coach < 0 || P.coach >= COACH.length) { el.hidden = true; return; }
  el.innerHTML = `<p>${esc(COACH[P.coach])}</p><button type="button" class="btn ghost" data-act="coachOk">${P.coach >= 3 ? 'Got it' : 'OK'}</button>`;
  el.hidden = false;
  if (P.coach === 4) { META.coachDone = true; saveSoon(); }
}
function coachOk() {
  const el = $('#coach');
  if (el) el.hidden = true;
  if (P.coach >= 4) P.coach = -1;
}

/* ---------- falling ---------- */
function staticDir(it) {
  if (!it || !it.rect) return [1, 0];
  const cx = (it.rect.x0 + it.rect.x1) / 2, cz = (it.rect.z0 + it.rect.z1) / 2;
  const dx = it.c.x - cx, dz = it.c.z - cz;
  return Math.hypot(dx, dz) > 1e-6 ? [dx, dz] : [1, 0];
}
function handleFall(D) {
  const isStatic = !isFinite(D.d);
  const saved = tryCatch(RUN, isStatic);
  if (saved) {
    sfx('save'); buzz([20, 40, 20]);
    toast(saved === 'net' ? `${gi('parachute', 'inline')} The Safety Net caught it!` : saved === 'rubber' ? `${gi('rubber', 'inline')} A rubber block squashed and saved the tower!` : 'Whoa! We caught that one. Go slower, and wait for the sway to settle.', 3400);
    medalToasts();
    saveSoon();
    return;
  }
  P.falling = true;
  P.g = null; P.pull = null; P.anim = null; P.placing = false; P.target = null;
  hideHint();
  const aim = $('#aim'); if (aim) aim.hidden = true;
  const coach = $('#coach'); if (coach) coach.hidden = true;
  const j = D.at ? D.at.j : 1;
  const carry = P.view.carry;
  P.view.startFall(j, D.dir && (D.dir[0] || D.dir[1]) ? D.dir : staticDir(D.at));
  if (carry) P.view.bodies.push({ b: carry.b, c: carry.c, R: carry.R, v: [0, -1, 0], w: [1, 0, 1], up: true, k: j });
  P.fallDone = false;
  // the outcome counts now, not when the blocks stop rolling, so closing the app mid-fall can't undo it
  P.outcome = towerFell(RUN);
  if (P.outcome === 'over') finishRun(RUN, false);
  saveAll();
  swayMeter(1);
  sfx('fall'); buzz([40, 30, 90, 40, 160]);
  jolt($('#stage'), true);
  const r = P.view.cv.getBoundingClientRect();
  setTimeout(() => splinters(r.left + r.width / 2, r.top + r.height * 0.85), 500);
  wake();
}
function fallFinished() {
  P.falling = false;
  if (P.outcome === 'over') sfx('lose');
  P.outcome = null;
  medalToasts();
  render();
}

/* ---------- banking ---------- */
function doBank() {
  if (!playing() || P.placing) return;
  const t = RUN.tower;
  if (!t.reached) { toast(`Reach ${fmt(t.target)} to bank this tower`); sfx('nope'); return; }
  if (t.coach) { META.coachDone = true; P.coach = -1; }
  bank(RUN);
  sfx('bank'); buzz([12, 30, 12]);
  const b = $('#bank').getBoundingClientRect();
  confetti(b.left + b.width / 2, b.top);
  P.tallyTok++;
  saveAll();
  medalToasts();
  render();
}

/* ---------- tools ---------- */
function toolSheet(uid) {
  const x = RUN.tools.find(o => o.uid === uid);
  if (!x) return;
  const d = TOOL[x.id];
  const inTower = playing();
  const how = d.use === 'layer' ? 'Then tap a layer.' : d.use === 'block' ? 'Then tap a block.' : '';
  openSheet(`${sheetHead(`<span class="card sm tool">${gi(d.icon)}</span>`, d.name, 'Tool · one use')}
    <p class="lead">${esc(d.text)} ${inTower ? esc(how) : ''}</p>
    <div class="sheet-btns">${inTower ? `<button type="button" class="btn primary" data-act="use">Use it</button>` : ''}
      <button type="button" class="btn" data-act="sell">Sell for $${sellPrice(d.cost)}</button></div>`, {
    label: d.name,
    act: {
      use: () => { closeSheet(true); startTool(uid); },
      sell: () => { sellTool(RUN, uid); sfx('sell'); closeSheet(true); saveSoon(); refreshTrays(); },
    },
  });
}
function startTool(uid) {
  const x = RUN.tools.find(o => o.uid === uid);
  if (!x || !playing()) return;
  const d = TOOL[x.id];
  if (d.use === 'now') { applyTool(uid, null); return; }
  P.target = { uid, def: d };
  deselect();
  const el = $('#aim');
  el.innerHTML = `<span>${gi(d.icon)} ${d.use === 'layer' ? 'Tap a layer' : 'Tap a block'} for the ${esc(d.name)}</span><button type="button" class="btn ghost" data-act="aimCancel">Cancel</button>`;
  el.hidden = false;
}
function aimAt(x, y) {
  const tg = P.target;
  if (!tg) return;
  const t = RUN.tower;
  const any = P.view.pick(x, y, 18, tg.def.id === 'mallet' ? pullOK : null);
  if (!any) { sfx('nope'); return; }
  applyTool(tg.uid, tg.def.use === 'layer' ? any.k : { k: any.k, i: any.i });
  if (tg.def.id === 'mallet' && !t) return;
}
function cancelAim() { P.target = null; const el = $('#aim'); if (el) el.hidden = true; }
function applyTool(uid, target) {
  const x = RUN.tools.find(o => o.uid === uid);
  if (!x) return;
  const id = x.id;
  const out = useTool(RUN, uid, target);
  cancelAim();
  if (!out) { sfx('nope'); toast(id === 'mallet' ? 'The mallet needs a block you could pull' : 'That didn’t work there'); return; }
  sfx('buy'); buzz(10);
  const msg = {
    glue: 'Glued: that layer counts as full now', xray: 'X-ray on: green is loose, amber snug, red tight', wedge: 'Wedged: the tower’s still, and your next pull makes no sway',
    level: 'Level: sway halved, and your next 3 pulls make half', polish: 'Polished: that layer slides out easily', chalk: 'Marked: that block scores ×3 mult',
    goldleaf: 'Gold leaf: that block is gold for good', horseshoe: 'Horseshoe: that block is lucky for good', dice: 'Loaded: your next pull scores ×2 mult',
    smash: `Smashed the piggy: +$${out.money || 0}`,
  }[id];
  if (msg) toast(msg, 2400);
  setupShow();
  updateHud();
  saveSoon();
  if (out.knock) popOut(out.knock, 'mallet');
  wake();
}
function perkSheet(uid, where) {
  const i = RUN.perks.findIndex(p => p.uid === uid);
  if (i < 0) return;
  const p = RUN.perks[i], d = PERK[p.id];
  const v = d.val ? d.val(p.st || {}, RUN) : '';
  openSheet(`${sheetHead(`<span class="card sm r${d.rarity}">${gi(d.icon)}</span>`, d.name, `${RARITY[d.rarity]} perk${v ? ' · now ' + esc(v) : ''}`)}
    <p class="lead">${esc(d.text)}</p>
    <p class="small muted">Perks work left to right. Move this one to change the order.</p>
    <div class="sheet-btns"><button type="button" class="btn" data-act="left" ${i === 0 ? 'disabled' : ''}>${icon('left')} Move left</button>
      <button type="button" class="btn" data-act="right" ${i === RUN.perks.length - 1 ? 'disabled' : ''}>Move right ${icon('right')}</button>
      <button type="button" class="btn" data-act="sell">Sell for $${sellPrice(d.cost)}</button></div>`, {
    label: d.name,
    act: {
      left: () => { movePerk(RUN, uid, -1); sfx('tap'); closeSheet(true); refreshTrays(); saveSoon(); },
      right: () => { movePerk(RUN, uid, 1); sfx('tap'); closeSheet(true); refreshTrays(); saveSoon(); },
      sell: () => { sellPerk(RUN, uid); sfx('sell'); closeSheet(true); refreshTrays(); saveSoon(); },
    },
  });
}
function refreshTrays() {
  if (UI.screen === 'run' && RUN && RUN.phase === 'tower' && $('#p-tray')) { setupShow(); updateHud(); wake(); }
  else render();
}
function medalToasts() {
  const due = awardMedals();
  due.forEach((id, n) => setTimeout(() => { sfx('medal'); toast(`${gi(MEDAL[id].icon, 'inline')} Medal: ${esc(MEDAL[id].name)}`, 2600); }, 900 + n * 2800));
}
