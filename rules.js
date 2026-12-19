/* Teeter: scoring a pull, step by step so the screen can show each one, and what perks and upgrades change. */
'use strict';

/* ---------- what you've got ---------- */
const MULT_MODS = ['pullSway', 'placeSway', 'allSway', 'settle', 'bossX'];
function modsOf(r) {
  const m = { pullSway: 1, placeSway: 1, allSway: 1, settle: 1, bossX: 1, toolSlots: 0, perkSlots: 0, interestCap: 0, reroll: 0, packCost: 0, shopCards: 0, packChoices: 0, pushPay: 0, reward: 0 };
  const add = mods => { for (const [k, v] of Object.entries(mods)) { if (MULT_MODS.includes(k)) m[k] *= v; else m[k] = (m[k] || 0) + v; } };
  // through activePerks, so a Copycat next to Steady Hands, Deep Pockets and the like doubles them too
  for (const a of activePerks(r)) if (a.def.mods) add(a.def.mods);
  for (const u of r.upgrades) { const d = UPGRADE[u]; if (d && d.mods) add(d.mods); }
  return m;
}
const hasFlag = (r, f) => r.perks.some(p => PERK[p.id] && PERK[p.id].flag === f) || r.upgrades.some(u => UPGRADE[u] && UPGRADE[u].flag === f);
const perkSlots = r => BASE.perkSlots + modsOf(r).perkSlots;
const toolSlots = r => BASE.toolSlots + modsOf(r).toolSlots;
// The perks that act, left to right. Copycat acts as the next perk to its right that isn't a copier.
function activePerks(r) {
  const out = [];
  r.perks.forEach((p, idx) => {
    const def = PERK[p.id];
    if (!def) return;
    if (!def.copier) { out.push({ inst: p, def, st: p.st }); return; }
    let j = idx + 1;
    while (j < r.perks.length && PERK[r.perks[j].id] && PERK[r.perks[j].id].copier) j++;
    if (j < r.perks.length) out.push({ inst: p, def: PERK[r.perks[j].id], st: r.perks[j].st, copy: true });
  });
  return out;
}
const pullName = (type, band) => `${BANDS[band].name} ${PULLS[type].name.toLowerCase()}`;
const metalIn = t => { let n = 0; eachBlock(t, b => { if (b.kind === 'gold' || b.kind === 'lead') n++; }); return n; };

/* ---------- a pull's score ----------
   c: { info (pullInfo), b (the block), clean, secs, sway (0-1), topper, n (pulls this tower, this one included),
        preview, stripes (striped blocks pulled before it this tower) }
   Returns { name, type, band, points, mult, total, money, steps, zero, lucky, midas } */
function scorePull(r, c) {
  const t = r.tower, info = c.info, b = c.b, lv = r.levels;
  if (!PULLS[info.type]) info.type = info.i === 1 ? 'middle' : 'side';
  const P = PULLS[info.type];
  const rnd = c.preview ? () => 1 : sfc32(r.rng);
  const x = { points: 0, mult: 0, money: 0, steps: [], src: null };
  const log = (k, v) => x.steps.push({ k, v, src: x.src, points: x.points, mult: x.mult });
  x.pts = v => { x.points += v; log('p', v); };
  x.mul = v => { x.mult += v; log('m', v); };
  x.xm = v => { x.mult *= v; log('x', v); };
  x.xp = v => { x.points *= v; log('xp', v); };
  x.cash = v => { x.money += v; log('$', v); };
  Object.assign(x, { type: info.type, band: info.band, layer: info.layer, above: info.above, height: info.height, kind: b.kind,
    clean: !!c.clean, secs: c.secs || 0, sway: c.sway || 0, topper: !!c.topper, n: c.n || 1, boss: !!t.boss, r, t, rnd });
  const res = { name: pullName(info.type, info.band), type: info.type, band: info.band, kind: b.kind, clean: !!c.clean, topper: !!c.topper, lucky: false, midas: false };
  const boss = t.boss && BOSS[t.boss];
  if (boss && boss.zero === info.type) return Object.assign(res, { points: 0, mult: 0, total: 0, money: 0, steps: [], zero: boss.name });
  // the pull itself, its depth and its band
  x.src = { t: 'pull', id: info.type };
  x.points = P.pts + (lv[info.type] || 0) * P.lp;
  x.mult = P.mult + (lv[info.type] || 0) * P.lm;
  log('base', 0);
  x.src = { t: 'depth' };
  if (info.above) x.pts(DEPTH_PTS * info.above);
  const B = BANDS[info.band];
  x.src = { t: 'band', id: info.band };
  if (B.pts) x.pts(B.pts);
  if (B.mult) x.mul(B.mult);
  // the block
  x.src = { t: 'block', id: b.kind };
  const fourleaf = hasFlag(r, 'fourleaf') ? 2 : 1;
  switch (b.kind) {
    case 'gold': x.cash(2); break;
    case 'glass': x.xm(hasFlag(r, 'glassblower') ? 3 : 2); break;
    case 'lead': x.pts(40); break;
    case 'ice': x.mul(2); break;
    case 'spring': x.mul(1); break;
    case 'magnet': { const m = metalIn(t); if (m) x.mul(2 * m); break; }
    case 'lucky':
      if (!c.preview) {
        if (rnd() < fourleaf / 3) { x.xp(2); res.lucky = true; }
        if (rnd() < fourleaf / 8) { x.cash(5); res.lucky = true; }
      }
      break;
    case 'cork': x.pts(20); break;
    case 'ebony': x.mul(4); break;
    case 'brick': x.pts(60); break;
    case 'bamboo': x.cash(1); break;
    case 'stripe': x.mul(2 + 2 * (c.stripes || 0)); break;
  }
  if (b.chalk) { x.src = { t: 'chalk' }; x.xm(3); }
  // bonuses
  if (c.clean) {
    x.src = { t: 'extra', id: 'clean' };
    const E = EXTRAS.clean, m = E.mult + (lv.clean || 0) * E.lm;
    if (m) x.mul(m);
  }
  if (c.topper) {
    x.src = { t: 'extra', id: 'topper' };
    const E = EXTRAS.topper, p = E.pts + (lv.topper || 0) * E.lp;
    if (p) x.pts(p);
  }
  // perks, left to right
  for (const a of activePerks(r)) {
    if (!a.def.pull) continue;
    x.src = { t: 'perk', uid: a.inst.uid };
    a.def.pull(x, a.st || {});
  }
  if (t.dice) { x.src = { t: 'tool', id: 'dice' }; x.xm(2); }
  if (!c.preview && hasFlag(r, 'midas') && b.kind === 'plain' && rnd() < 0.25) res.midas = true;
  const total = Math.floor(x.points * Math.round(x.mult * 1000) / 1000);
  return Object.assign(res, { points: x.points, mult: x.mult, total, money: x.money, steps: x.steps });
}
// What pulling block (k, i) would score, for the tally before you pull it (luck left out).
function previewPull(r, k, i) {
  const t = r.tower;
  const info = pullInfo(t, k, i);
  if (!info.type) return null;
  const b = t.layers[k][i];
  return scorePull(r, { info, b, clean: false, secs: 3, sway: t.danger || 0, topper: false, n: t.pulls + 1, preview: true, stripes: t.stripes || 0 });
}
