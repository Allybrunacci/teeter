/* Teeter: a run. Stages and towers, what happens after a pull, banking and pushing on, falls, the cash-out, the shop,
   packs, tools, and the end. Everything random comes from the run's own generator, so a seed replays the same run. */
'use strict';

const freshStats = () => ({ pulls: 0, towersWon: 0, bossesBeaten: 0, bottomPulls: 0, spinesInTower: 0, cleanInTower: 0, nerves: 0, bestPull: 0, bestName: '',
  bestPush: 0, tallest: 0, beaten: [], mostSpecials: 0, fullPerks: 0, shattered: 0, saves: 0, mostMoney: 0, legendary: 0, earned: 0 });
const LEVELS0 = () => ({ side: 0, middle: 0, spine: 0, clean: 0, topper: 0 });
const randomSeed = () => Math.random().toString(36).slice(2, 8).toUpperCase();

function newRun(opts = {}) {
  const seed = String(opts.seed || randomSeed());
  const set = SET_BY[opts.setId] || SETS[0];
  const r = {
    v: 1, seed, rng: seedState(seed), setId: set.id, set: [], uidN: 1, money: set.money != null ? set.money : BASE.money,
    stage: 0, idx: 0, bosses: [], endless: false, perks: [], tools: [], levels: LEVELS0(), upgrades: [], offer: null,
    phase: 'stage', tower: null, shop: null, pack: null, cash: null, stats: freshStats(), seen: { perk: [], tool: [], block: [], boss: [], drill: [] },
    coach: !!opts.coach, startedAt: Date.now(),
  };
  const rnd = sfc32(r.rng);
  for (let i = 0; i < SET_SIZE; i++) r.set.push({ uid: r.uidN++, kind: 'plain' });
  for (const [kind, n] of Object.entries(set.kinds || {})) for (let i = 0; i < n; i++) swapInBlock(r, kind, rnd);
  for (const id of set.perks || []) addPerk(r, id);
  r.bosses = pickBosses(rnd);
  r.offer = pickUpgrade(r, rnd);
  noteStats(r);
  return r;
}
// Seven bosses from the pool, easier ones early; the Champion always last.
function pickBosses(rnd, from = 0, n = STAGES - 1, avoid = []) {
  const tierFor = s => (s < 2 ? 1 : s < 4 ? 2 : 3);
  const out = [];
  for (let s = from; s < from + n; s++) {
    const pool = BOSSES.filter(b => b.tier <= tierFor(s) && !out.includes(b.id) && !avoid.includes(b.id));
    const list = pool.length ? pool : BOSSES.filter(b => !out.includes(b.id));
    out.push(list[Math.floor(rnd() * list.length)].id);
  }
  if (from === 0) out.push(FINAL_BOSS.id);
  return out;
}
function bossFor(r, stage) {
  while (r.bosses.length <= stage) r.bosses.push(...pickBosses(sfc32(r.rng), r.bosses.length, 4, r.bosses.slice(-3)));
  return r.bosses[stage];
}
const towerBoss = (r, idx = r.idx, stage = r.stage) => (idx === 2 ? bossFor(r, stage) : null);
const towerName = (r, idx = r.idx, stage = r.stage) => (idx < 2 ? TOWER_NAMES[idx] : BOSS[towerBoss(r, idx, stage)].name);
const towerReward = (r, idx = r.idx) => REWARDS[idx] + modsOf(r).reward;
const stageName = stage => (stage < STAGES ? STAGE_NAMES[stage] : `Encore ${stage - STAGES + 1}`);
function see(r, type, id) { if (!r.seen[type].includes(id)) r.seen[type].push(id); }

/* ---------- your set, perks and tools ---------- */
// A special block in place of a plain one. Returns false if there are no plain ones left.
function swapInBlock(r, kind, rnd = sfc32(r.rng)) {
  const plain = r.set.filter(b => b.kind === 'plain');
  if (!plain.length) return false;
  plain[Math.floor(rnd() * plain.length)].kind = kind;
  see(r, 'block', kind);
  noteStats(r);
  return true;
}
function addPerk(r, id) {
  const st = {};
  r.perks.push({ uid: r.uidN++, id, st });
  see(r, 'perk', id);
  if (PERK[id].rarity === R.L) r.stats.legendary++;
  noteStats(r);
}
function addTool(r, id) { r.tools.push({ uid: r.uidN++, id }); see(r, 'tool', id); }
const sellPrice = cost => Math.max(1, Math.floor(cost / 2));
function noteStats(r) {
  const s = r.stats;
  s.mostSpecials = Math.max(s.mostSpecials, r.set.filter(b => b.kind !== 'plain').length);
  s.mostMoney = Math.max(s.mostMoney, r.money);
  if (r.perks.length >= perkSlots(r) && !s.fullPerks) s.fullPerks = 1;
}

/* ---------- a tower ---------- */
function startTower(r) {
  const rnd = sfc32(r.rng);
  const bossId = towerBoss(r);
  const B = bossId ? BOSS[bossId] : {};
  const bx = modsOf(r).bossX;
  const ang = rnd() * Math.PI * 2;
  const t = buildTower(r.set, rnd, {
    layers: B.layers, leadTop: B.leadTop, tight: B.tight ? B.tight * (0.5 + 0.5 * bx) : 0, wet: B.wet,
    lean: B.lean ? [Math.cos(ang) * B.lean * bx, Math.sin(ang) * B.lean * bx] : null,
    swayX: B.swayX ? 1 + (B.swayX - 1) * bx : 1, placeX: B.placeX ? 1 + (B.placeX - 1) * bx : 1,
    iceMelt: hasFlag(r, 'icebucket') ? 7 : 0,
  });
  Object.assign(t, { idx: r.idx, stage: r.stage, name: towerName(r), boss: bossId, target: towerTarget(r.stage, r.idx, bossId), score: 0, pushes: 0, reached: false,
    netUsed: false, dice: false, xray: false, stripes: 0, spines: 0, cleans: 0, best: 0, eventIn: B.every || 0, coach: !!r.coach && r.stage === 0 && r.idx === 0 });
  r.tower = t;
  r.phase = 'tower';
  if (bossId) see(r, 'boss', bossId);
  for (const a of activePerks(r)) if (!a.copy && a.def.towerStart) a.def.towerStart(r, a.st);
  r.stats.tallest = Math.max(r.stats.tallest, topIndex(t) + 1);
  return t;
}
// A block has come out and gone on top. p: { info, b, secs, imp, limit, sway, topper }. Scores it, and moves the tower
// on: perks, counters, boss tricks and melting ice. Returns { res, ev }.
function finishPull(r, p) {
  const t = r.tower;
  const clean = p.imp <= CLEAN_MAX * Math.max(1e-6, p.limit);
  t.pulls++;
  const res = scorePull(r, { info: p.info, b: p.b, clean, secs: p.secs, sway: p.sway, topper: p.topper, n: t.pulls, stripes: t.stripes });
  const ev = { reachedNow: false, cat: false, shake: false, melted: [], tax: 0, midas: false };
  const before = t.score;
  t.score += res.total;
  r.money += res.money;
  r.stats.earned += res.money;
  if (p.b.kind === 'stripe') t.stripes++;
  if (p.b.chalk) delete p.b.chalk;
  if (res.midas) { p.b.kind = 'gold'; const s = r.set.find(x => x.uid === p.b.uid); if (s) s.kind = 'gold'; ev.midas = true; }
  for (const a of activePerks(r)) if (!a.copy && a.def.after) a.def.after(r, a.st, res);
  // what's used up
  if (t.dice) t.dice = false;
  if (t.noSway > 0) t.noSway--;
  if (t.half > 0) t.half--;
  // counting
  const S = r.stats;
  S.pulls++;
  if (p.info.layer === 0) S.bottomPulls++;
  if (res.total > S.bestPull) { S.bestPull = res.total; S.bestName = res.name; }
  t.best = Math.max(t.best, res.total);
  if (res.type === 'spine') S.spinesInTower = Math.max(S.spinesInTower, ++t.spines);
  if (clean) S.cleanInTower = Math.max(S.cleanInTower, ++t.cleans);
  S.tallest = Math.max(S.tallest, topIndex(t) + 1);
  if (before >= t.target) t.pushes++;
  if (!t.reached && t.score >= t.target) { t.reached = true; ev.reachedNow = true; }
  // boss tricks
  const B = t.boss && BOSS[t.boss];
  if (B && B.tax) { const pay = Math.min(r.money, B.tax); r.money -= pay; ev.tax = pay; }
  if (B && B.every) {
    t.eventIn--;
    if (t.eventIn <= 0) {
      t.eventIn = B.every;
      const bx = modsOf(r).bossX;
      if (B.bump) { ev.cat = true; ev.bump = B.bump * bx; }
      if (B.shake) { ev.shake = true; t.shakeT = B.shake * (0.5 + 0.5 * bx); }
    }
  }
  ev.melted = meltIce(t);
  noteStats(r);
  return { res: Object.assign(res, { clean }), ev };
}
// The tower is going over. Something may catch it: the Safety Net, a rubber block, or (on your very first tower) us.
// static: a block that held it up has gone, and nothing can catch that. Returns 'net', 'rubber', 'coach' or null.
function tryCatch(r, isStatic) {
  const t = r.tower;
  if (isStatic) return null;
  const settle = () => { t.s = [0, 0]; t.L = t.L.map(v => v * 0.5); };
  if (t.coach) { settle(); return 'coach'; }
  if (hasFlag(r, 'safetynet') && !t.netUsed) { t.netUsed = true; settle(); r.stats.saves++; return 'net'; }
  let found = null;
  eachBlock(t, (b) => { if (!found && b.kind === 'rubber') found = b; });
  if (found) {
    found.kind = 'plain';
    const s = r.set.find(x => x.uid === found.uid);
    if (s) s.kind = 'plain';
    settle();
    r.stats.saves++;
    return 'rubber';
  }
  return null;
}
// The tower fell. Past the target, the tower still counts as won (the push-on bonus is lost); before it, the run's over.
function towerFell(r) {
  const t = r.tower;
  t.fell = true;
  if (t.reached) { cashOut(r, { fell: true }); return 'won'; }
  r.phase = 'over';
  r.over = { stage: r.stage, idx: r.idx, score: t.score, target: t.target, name: t.name };
  return 'over';
}
function bank(r) {
  const t = r.tower;
  if (!t || !t.reached || r.phase !== 'tower') return false;
  if ((t.danger || 0) >= 0.8) r.stats.nerves++;
  r.stats.bestPush = Math.max(r.stats.bestPush, t.pushes);
  cashOut(r, { fell: false });
  return true;
}
// The money for a won tower, line by line.
function cashOut(r, o) {
  const t = r.tower, m = modsOf(r);
  const lines = [];
  lines.push({ id: 'reward', text: t.boss ? `Beat ${t.name}` : `${t.name} won`, v: towerReward(r, t.idx) });
  const pay = BASE.pushPay + m.pushPay;
  if (t.pushes) {
    if (!o.fell) lines.push({ id: 'push', text: `Pushed on for ${t.pushes} pull${t.pushes === 1 ? '' : 's'}`, v: t.pushes * pay });
    else if (hasFlag(r, 'insurance')) lines.push({ id: 'push', text: `Insurance kept your push-on bonus`, v: t.pushes * pay });
    else lines.push({ id: 'push', text: `It fell, so the push-on bonus is lost`, v: 0, lost: t.pushes * pay });
  }
  const cap = BASE.interestCap + m.interestCap;
  const interest = Math.min(cap, Math.floor(r.money / 5));
  if (interest) lines.push({ id: 'interest', text: `Interest: $1 for every $5 you have (up to $${cap})`, v: interest });
  for (const a of activePerks(r)) {
    let v = 0;
    if (a.def.towerEnd) v += a.def.towerEnd(r, a.st, true) || 0;
    if (a.def.bank && !o.fell) v += a.def.bank(r, a.st, { score: t.score, target: t.target }) || 0;
    if (v) lines.push({ id: 'perk', uid: a.inst.uid, text: PERK[a.inst.id].name + (a.copy ? ` (as ${a.def.name})` : ''), v });
  }
  const S = r.stats;
  S.towersWon++;
  if (t.boss) { S.bossesBeaten++; if (!S.beaten.includes(t.boss)) S.beaten.push(t.boss); }
  r.cash = { lines, total: lines.reduce((s, l) => s + l.v, 0), fell: !!o.fell, score: t.score, target: t.target, boss: t.boss };
  r.phase = 'cashout';
}
// Take the money, then on to the shop (or the end).
function collect(r) {
  if (r.phase !== 'cashout' || !r.cash) return;
  r.money += r.cash.total;
  r.stats.earned += r.cash.total;
  r.cash = null;
  const wasBoss = r.idx === 2;
  r.tower = null;
  if (wasBoss) {
    if (r.stage === STAGES - 1 && !r.endless) { r.phase = 'won'; r.won = true; noteStats(r); return; }
    r.stage++;
    r.idx = 0;
    r.offer = pickUpgrade(r, sfc32(r.rng));
  } else r.idx++;
  noteStats(r);
  openShop(r);
}
// After a win: keep going, with harder stages and bosses from the whole pool.
function keepGoing(r) {
  if (r.phase !== 'won') return;
  r.endless = true;
  r.stage = STAGES;
  r.idx = 0;
  r.offer = pickUpgrade(r, sfc32(r.rng));
  openShop(r);
}

/* ---------- the shop ---------- */
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
function rollPerk(r, rnd, exclude, packs) {
  const roll = rnd();
  const rarity = packs && roll < 0.015 ? R.L : roll < 0.7 ? R.C : roll < 0.93 ? R.U : R.R;
  const owned = r.perks.map(p => p.id);
  let pool = PERKS.filter(p => p.rarity === rarity && !owned.includes(p.id) && !exclude.includes(p.id));
  if (!pool.length) pool = PERKS.filter(p => p.rarity !== R.L && !owned.includes(p.id) && !exclude.includes(p.id));
  return pool.length ? pick(pool, rnd).id : null;
}
function rollCard(r, rnd, exclude) {
  const roll = rnd();
  if (roll < 0.56) { const id = rollPerk(r, rnd, exclude, false); if (id) return { type: 'perk', id, price: PERK[id].cost }; }
  if (roll < 0.76) { const t = pick(TOOLS.filter(x => !exclude.includes(x.id)), rnd); return { type: 'tool', id: t.id, price: t.cost }; }
  if (roll < 0.9) { const d = pick(DRILLS.filter(x => !exclude.includes(x.id)), rnd); return { type: 'drill', id: d.id, price: d.cost }; }
  const k = pick(SPECIAL_IDS.filter(x => !exclude.includes(x)), rnd);
  return { type: 'block', id: k, price: KINDS[k].cost };
}
function rollCards(r, n, rnd) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = rollCard(r, rnd, out.map(o => o.id));
    out.push(c);
    see(r, c.type, c.type === 'drill' ? c.id : c.id);
  }
  return out;
}
function pickUpgrade(r, rnd) {
  const left = UPGRADES.filter(u => !r.upgrades.includes(u.id));
  return left.length ? pick(left, rnd).id : null;
}
function rerollCost(r) {
  const base = Math.max(1, BASE.reroll + modsOf(r).reroll);
  return base + (r.shop ? r.shop.rerolls : 0);
}
const packCost = (r, id) => Math.max(1, PACK[id].cost + modsOf(r).packCost);
function openShop(r) {
  const rnd = sfc32(r.rng);
  const m = modsOf(r);
  const cards = rollCards(r, BASE.shopCards + m.shopCards, rnd);
  const ids = shuffle(PACKS.map(p => p.id), rnd).slice(0, BASE.packs);
  r.shop = { cards, packs: ids.map(id => ({ id, sold: false })), rerolls: 0, upgradeSold: false };
  r.phase = 'shop';
}
// Can you buy it? Returns '' if so, or why not.
function cantBuy(r, item) {
  if (item.sold) return 'Sold';
  const price = item.price;
  if (r.money < price) return `You need $${price - r.money} more`;
  if (item.type === 'perk' && r.perks.length >= perkSlots(r)) return 'Your perk slots are full: sell one first';
  if (item.type === 'tool' && r.tools.length >= toolSlots(r)) return 'Your tool slots are full: use or sell one first';
  if (item.type === 'block' && !r.set.some(b => b.kind === 'plain')) return 'There are no plain blocks left to swap';
  return '';
}
function buyCard(r, idx) {
  const c = r.shop && r.shop.cards[idx];
  if (!c || cantBuy(r, c)) return false;
  r.money -= c.price;
  c.sold = true;
  gain(r, c.type, c.id);
  return true;
}
function gain(r, type, id) {
  if (type === 'perk') addPerk(r, id);
  else if (type === 'tool') addTool(r, id);
  else if (type === 'drill') { r.levels[DRILL[id].of]++; see(r, 'drill', id); }
  else if (type === 'block') swapInBlock(r, id);
  noteStats(r);
}
function buyUpgrade(r) {
  if (!r.shop || !r.offer || r.shop.upgradeSold || r.money < UPGRADE_COST) return false;
  r.money -= UPGRADE_COST;
  r.upgrades.push(r.offer);
  r.shop.upgradeSold = true;
  r.offer = null;
  noteStats(r);
  return true;
}
function reroll(r) {
  if (!r.shop) return false;
  const cost = rerollCost(r);
  if (r.money < cost) return false;
  r.money -= cost;
  r.shop.rerolls++;
  r.shop.cards = rollCards(r, BASE.shopCards + modsOf(r).shopCards, sfc32(r.rng));
  return true;
}
// Opening a pack: pay, and see what's inside.
function openPack(r, idx) {
  const p = r.shop && r.shop.packs[idx];
  if (!p || p.sold) return false;
  const cost = packCost(r, p.id);
  if (r.money < cost) return false;
  r.money -= cost;
  p.sold = true;
  const def = PACK[p.id], rnd = sfc32(r.rng);
  const n = def.n + modsOf(r).packChoices;
  const choices = [];
  for (let i = 0; i < n; i++) {
    const ex = choices.map(c => c.id);
    let c = null;
    if (def.of === 'perk') { const id = rollPerk(r, rnd, ex, true); if (id) c = { type: 'perk', id }; }
    else if (def.of === 'tool') c = { type: 'tool', id: pick(TOOLS.filter(t => !ex.includes(t.id)), rnd).id };
    else if (def.of === 'drill') c = { type: 'drill', id: pick(DRILLS.filter(d => !ex.includes(d.id)), rnd).id };
    else c = { type: 'block', id: pick(SPECIAL_IDS.filter(k => !ex.includes(k)), rnd) };
    if (c) { choices.push(c); see(r, c.type, c.id); }
  }
  r.pack = { id: p.id, choices };
  return true;
}
function cantTake(r, c) {
  if (c.type === 'perk' && r.perks.length >= perkSlots(r)) return 'Your perk slots are full: sell one first';
  if (c.type === 'tool' && r.tools.length >= toolSlots(r)) return 'Your tool slots are full: use or sell one first';
  if (c.type === 'block' && !r.set.some(b => b.kind === 'plain')) return 'There are no plain blocks left to swap';
  return '';
}
function takeFromPack(r, i) {
  if (!r.pack) return false;
  const c = r.pack.choices[i];
  if (!c || cantTake(r, c)) return false;
  gain(r, c.type, c.id);
  r.pack = null;
  return true;
}
const skipPack = r => { r.pack = null; };
function sellPerk(r, uid) {
  const i = r.perks.findIndex(p => p.uid === uid);
  if (i < 0) return false;
  r.money += sellPrice(PERK[r.perks[i].id].cost);
  r.perks.splice(i, 1);
  return true;
}
function sellTool(r, uid) {
  const i = r.tools.findIndex(t => t.uid === uid);
  if (i < 0) return false;
  r.money += sellPrice(TOOL[r.tools[i].id].cost);
  r.tools.splice(i, 1);
  return true;
}
function movePerk(r, uid, dir) {
  const i = r.perks.findIndex(p => p.uid === uid), j = i + dir;
  if (i < 0 || j < 0 || j >= r.perks.length) return false;
  [r.perks[i], r.perks[j]] = [r.perks[j], r.perks[i]];
  return true;
}
function leaveShop(r) {
  if (r.phase !== 'shop') return;
  r.shop = null;
  r.pack = null;
  r.phase = 'stage';
}

/* ---------- tools ---------- */
// Use a tool. target: a layer (k) or a block ({ k, i }). Returns what happened, or null if it can't be used.
function useTool(r, uid, target) {
  const t = r.tower;
  const idx = r.tools.findIndex(x => x.uid === uid);
  if (idx < 0 || !t || r.phase !== 'tower') return null;
  const id = r.tools[idx].id, def = TOOL[id];
  const out = { id };
  if (def.use === 'layer' && (target == null || !t.layers[target])) return null;
  if (def.use === 'block' && (!target || !t.layers[target.k] || !t.layers[target.k][target.i])) return null;
  const b = def.use === 'block' ? t.layers[target.k][target.i] : null;
  switch (id) {
    case 'glue': if (!t.glued.includes(target)) t.glued.push(target); touch(t); break;
    case 'xray': t.xray = true; break;
    case 'wedge': t.s = [0, 0]; t.noSway = 1; break;
    case 'level': t.s = t.s.map(v => v * 0.5); t.half = 3; break;
    case 'mallet': if (locked(t, target.k)) return null; out.knock = target; break;
    case 'polish': if (!t.polished.includes(target)) t.polished.push(target); break;
    case 'chalk': b.chalk = true; break;
    case 'goldleaf': case 'horseshoe': {
      const kind = id === 'goldleaf' ? 'gold' : 'lucky';
      b.kind = kind; b.melt = 0;
      const s = r.set.find(x => x.uid === b.uid);
      if (s && !b.temp) s.kind = kind;
      see(r, 'block', kind);
      break;
    }
    case 'dice': t.dice = true; break;
    case 'smash': { const add = Math.min(r.money, 20); r.money += add; out.money = add; break; }
  }
  r.tools.splice(idx, 1);
  noteStats(r);
  return out;
}
