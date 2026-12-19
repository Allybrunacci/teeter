/* Teeter: every screen but the tower itself. Title, stage, cash-out, shop and packs, the end of a run, the collection,
   and the sheets for settings, how to play, a new run and the menu. */
'use strict';

/* ---------- drawing the screen ---------- */
let HERO = null;
function render() {
  const app = $('#app');
  stopHero();
  if (UI.screen === 'run' && !RUN) UI.screen = 'home';
  if (UI.screen === 'home') homeScreen(app);
  else if (UI.screen === 'book') bookScreen(app);
  else if (RUN.phase === 'tower') { mountPlay(app); paintBlocks(app); return; }
  else if (RUN.phase === 'stage') stageScreen(app);
  else if (RUN.phase === 'cashout') cashScreen(app);
  else if (RUN.phase === 'shop') shopScreen(app);
  else if (RUN.phase === 'over') overScreen(app);
  else if (RUN.phase === 'won') wonScreen(app);
  paintBlocks(app);
  if (UI.screen === 'run' && RUN && RUN.phase === 'shop' && RUN.pack && !SHEET) packSheet();
}
// Blocks drawn on the little canvases in cards and lists.
function paintBlocks(root) {
  requestAnimationFrame(() => {
    $$('canvas[data-kind]', root).forEach(c => { if (c.getBoundingClientRect().width) drawBlockCard(c, c.dataset.kind, SET.wood); });
  });
}
const blockCanvas = (kind, cls = '') => `<canvas class="blk-cv ${cls}" data-kind="${kind}" aria-hidden="true"></canvas>`;
const topBar = (h, s, back) => `<header class="top"><button type="button" class="menu-btn" data-act="${back ? 'home' : 'menu'}" aria-label="${back ? 'Back' : 'Menu'}">${icon(back ? 'left' : 'menu')}</button>
  <div class="where grow"><h1>${esc(h)}</h1>${s ? `<small>${s}</small>` : ''}</div>${RUN && !back ? `<div class="money num">${money$(RUN.money)}</div>` : ''}</header>`;
const stageLabel = r => (r.stage < STAGES ? `Stage ${r.stage + 1} of ${STAGES}` : `Encore ${r.stage - STAGES + 1}`);
function fullTray() {
  return `<div class="tray">${perkTray(false)}<div class="sep" aria-hidden="true"></div>${toolTray()}</div>`;
}
function setApp(app, html, cls) { app.className = 'app ' + cls; app.innerHTML = html; app.scrollTop = 0; }

/* ---------- title ---------- */
function homeScreen(app) {
  const live = RUN && RUN.phase !== 'over';
  const where = live ? (RUN.phase === 'won' ? 'You won! Keep going or finish' : `${stageLabel(RUN)} · ${stageName(RUN.stage)}`) : '';
  setApp(app, `<div class="logo" role="img" aria-label="Teeter">${'TEETER'.split('').map(c => `<span aria-hidden="true">${c}</span>`).join('')}</div>
    <p class="tagline">A tower game of nerve and luck</p>
    <div class="hero" aria-hidden="true"><canvas id="hero"></canvas></div>
    <div class="menu">
      ${live ? `<button type="button" class="btn primary big wide" data-act="continue"><span class="stack">Continue<small>${esc(where)}</small></span></button>` : ''}
      <button type="button" class="btn wide ${live ? '' : 'primary big'}" data-act="newrun">New run</button>
      <div class="row3"><button type="button" class="btn" data-act="help">${icon('help')}<span>How to play</span></button>
        <button type="button" class="btn" data-act="book">${icon('book')}<span>Collection</span></button>
        <button type="button" class="btn" data-act="settings">${icon('gear')}<span>Settings</span></button></div>
    </div>`, 'title');
  const tex = woodTextures(SET.wood === 'walnut' ? 'beech' : SET.wood).long.toDataURL();
  $$('.logo span', app).forEach((s, i) => { s.style.backgroundImage = `url(${tex})`; s.style.backgroundPosition = `${-i * 40}px ${-i * 9}px`; });
  startHero();
}
function startHero() {
  const cv = $('#hero');
  if (!cv) return;
  const tv = new TowerView(cv, { wood: SET.wood, fitLayers: 19, margin: 1.2 });
  const set = Array.from({ length: SET_SIZE }, (_, i) => ({ uid: i, kind: i === 20 ? 'gold' : i === 31 ? 'glass' : 'plain' }));
  const t = buildTower(set, sfc32(seedState('teeter-home')));
  t.layers[9][1] = null; t.layers[6][0] = null;
  t.layers[12][2].out = -0.9;
  tv.tower = t;
  tv.show = { dimLocked: false };
  HERO = { tv, raf: 0, last: performance.now() };
  const spin = now => {
    if (!HERO || HERO.tv !== tv) return;
    const dt = Math.min(0.05, (now - HERO.last) / 1000);
    HERO.last = now;
    tv.yaw += dt * 0.22;
    tv.draw();
    HERO.raf = requestAnimationFrame(spin);
  };
  if (reducedMotion()) tv.draw(); else HERO.raf = requestAnimationFrame(spin);
}
function stopHero() { if (HERO) { cancelAnimationFrame(HERO.raf); HERO = null; } }

/* ---------- the stage: three towers ---------- */
function stageScreen(app) {
  const r = RUN;
  const rows = [0, 1, 2].map(i => {
    const boss = towerBoss(r, i), target = towerTarget(r.stage, i, boss), reward = towerReward(r, i);
    const st = i < r.idx ? 'done' : i === r.idx ? 'now' : 'later';
    const right = st === 'done' ? '<span class="label">Cleared</span>' : st === 'now' ? `<button type="button" class="btn primary" data-act="play">Play</button>` : '';
    if (boss) {
      const B = BOSS[boss];
      return `<section class="panel tw boss ${st}"><div class="tok">${gi(B.icon)}</div><div class="grow"><h2>${esc(B.name)}</h2><p class="boss-text">${esc(B.text)}</p>
        <p class="small boss-sub">Score <b class="num">${fmt(target)}</b> · reward $${reward}</p></div>${right}</section>`;
    }
    return `<section class="panel tw ${st}"><div class="grow"><h2>${TOWER_NAMES[i]}</h2><p>Score <b class="goal num">${fmt(target)}</b> · reward $${reward}</p></div>${right}</section>`;
  }).join('');
  const n = Math.max(STAGES, r.stage + 1), from = Math.max(0, Math.min(r.stage - 3, n - STAGES));
  const ladder = Array.from({ length: STAGES }, (_, j) => {
    const s = from + j, b = BOSS[bossFor(r, s)];
    return `<li class="${s < r.stage ? 'past' : s === r.stage ? 'now' : ''}" aria-label="${esc(stageName(s))}, boss: ${esc(b.name)}"><span class="tok sm">${gi(b.icon)}</span><span aria-hidden="true">${s + 1}</span></li>`;
  }).join('');
  const counts = {};
  for (const b of r.set) counts[b.kind] = (counts[b.kind] || 0) + 1;
  const kinds = KIND_IDS.filter(k => counts[k]);
  const S = r.stats;
  setApp(app, `${topBar(stageLabel(r), esc(stageName(r.stage)))}${fullTray()}
    <div class="towers">${rows}</div>
    <section class="panel ladder"><div class="label">The run · ${r.endless ? 'encore' : `${STAGES} stages`} · next boss: ${esc(BOSS[bossFor(r, r.stage)].name)}</div><ol>${ladder}</ol></section>
    <section class="panel"><div class="label">Your tower · ${SET_SIZE} blocks</div><div class="setrow">${kinds.map(k => `<button type="button" class="kind" data-act="kind" data-kind="${k}" aria-label="${KINDS[k].name}: ${counts[k]}">${blockCanvas(k)}<b class="num">${counts[k]}</b></button>`).join('')}</div></section>
    <section class="panel run-stats"><div class="label">This run</div><div class="counts"><div class="count"><span>Best pull</span><b class="num">${fmt(S.bestPull)}</b></div>
      <div class="count"><span>Towers</span><b class="num">${S.towersWon}</b></div><div class="count"><span>Pulls</span><b class="num">${S.pulls}</b></div></div></section>`, 'run-screen stage-screen scroll');
}

/* ---------- cash-out ---------- */
function cashScreen(app) {
  const c = RUN.cash;
  const boss = c.boss && BOSS[c.boss];
  const head = c.fell ? 'It fell, but you’d already won' : boss ? `${boss.name}, beaten!` : `${TOWER_NAMES[RUN.idx]} won!`;
  setApp(app, `${topBar(stageLabel(RUN), esc(stageName(RUN.stage)))}
    <section class="panel cash-card">
      <div class="cash-head">${boss ? `<div class="tok">${gi(boss.icon)}</div>` : `<div class="tok win">${gi('trophy')}</div>`}<div><h2>${esc(head)}</h2>
        <p>Score <b class="num">${fmt(c.score)}</b> of <b class="num">${fmt(c.target)}</b></p></div></div>
      <ul class="lines">${c.lines.map(l => `<li class="${l.lost ? 'lost' : ''}"><span>${esc(l.text)}</span><b class="num">${l.lost ? `<s>$${l.lost}</s>` : '+$' + l.v}</b></li>`).join('')}</ul>
      <div class="cash-total"><span>Total</span><b class="num">+$${c.total}</b></div>
      <button type="button" class="btn cash big wide" data-act="collect">Collect $${c.total}</button>
    </section>`, 'run-screen cash-screen');
}

/* ---------- the shop ---------- */
function itemInfo(it) {
  if (it.type === 'perk') { const d = PERK[it.id]; return { name: d.name, tag: `${RARITY[d.rarity]} perk`, tagc: `var(--rar${d.rarity})`, text: d.text, icon: d.icon }; }
  if (it.type === 'tool') { const d = TOOL[it.id]; return { name: d.name, tag: 'Tool · one use', tagc: 'var(--toolc)', text: d.text, icon: d.icon }; }
  if (it.type === 'drill') { const d = DRILL[it.id]; const lv = RUN.levels[d.of] + 1; return { name: d.name, tag: `Drill · level ${lv + 1}`, tagc: 'var(--second)', text: drillText(d), icon: d.icon }; }
  if (it.type === 'block') { const d = KINDS[it.id]; return { name: `${d.name} block`, tag: 'Special block', tagc: 'var(--rar4)', text: d.text + ' It replaces a plain block in your set.', icon: d.icon }; }
  if (it.type === 'pack') { const d = PACK[it.id]; return { name: d.name, tag: 'Pack', tagc: d.c2, text: d.text, icon: d.icon }; }
  const d = UPGRADE[it.id];
  return { name: d.name, tag: 'Upgrade · for the rest of the run', tagc: 'var(--rar2)', text: d.text, icon: d.icon };
}
function itemCard(it, o = {}) {
  const cls = it.type === 'perk' ? `r${PERK[it.id].rarity}` : it.type === 'tool' ? 'tool' : it.type === 'drill' ? 'drill' : it.type === 'block' ? 'r4 blockcard' : '';
  const face = it.type === 'block' ? blockCanvas(it.id, 'in-card') : gi(itemInfo(it).icon);
  return `<button type="button" class="card lg ${cls} ${o.lifted ? 'lifted' : ''} ${o.sold ? 'sold' : ''}" data-act="${o.act || 'lift'}" data-i="${o.i}" aria-label="${esc(itemInfo(it).name)}${o.price != null ? `, $${o.price}` : ''}" ${o.sold ? 'disabled' : ''}>${face}${o.price != null && !o.sold ? `<span class="tag">$${o.price}</span>` : ''}${o.sold ? '<span class="tag sold-tag">Sold</span>' : ''}</button>`;
}
function shopScreen(app) {
  const r = RUN, s = r.shop;
  if (!UI.lift || UI.lift.shop !== s) UI.lift = { shop: s, i: s.cards.findIndex(c => !c.sold) };
  const li = UI.lift.i;
  const cur = li >= 0 && s.cards[li] && !s.cards[li].sold ? s.cards[li] : null;
  const detail = cur ? (() => {
    const inf = itemInfo(cur), why = cantBuy(r, cur);
    return `<div class="detail"><div class="grow"><b>${esc(inf.name)}</b><span class="rar" style="background:${inf.tagc}">${esc(inf.tag)}</span><p>${esc(inf.text)}</p>${why ? `<p class="why">${esc(why)}</p>` : ''}</div>
      <button type="button" class="btn cash" data-act="buy" ${why ? 'disabled' : ''}>Buy $${cur.price}</button></div>`;
  })() : `<div class="detail"><p class="muted">${s.cards.every(c => c.sold) ? 'All sold. Reroll for more, or move on.' : 'Tap a card to see what it does.'}</p></div>`;
  const packs = s.packs.map((p, i) => {
    const d = PACK[p.id];
    return `<div class="pack-wrap"><button type="button" class="card lg pack ${p.sold ? 'sold' : ''}" style="--p1:${d.c1};--p2:${d.c2}" data-act="pack" data-i="${i}" aria-label="${d.name}, $${packCost(r, p.id)}" ${p.sold ? 'disabled' : ''}>${gi(d.icon)}${p.sold ? '<span class="tag sold-tag">Opened</span>' : `<span class="tag">$${packCost(r, p.id)}</span>`}</button><div class="pack-lab">${d.name}</div></div>`;
  }).join('');
  const up = r.offer && !s.upgradeSold ? UPGRADE[r.offer] : null;
  const upCard = up ? `<div class="pack-wrap"><button type="button" class="card lg pack up" style="--p1:#2F9A55;--p2:#1E6B3B" data-act="upgrade" aria-label="Upgrade: ${esc(up.name)}, $${UPGRADE_COST}">${gi(up.icon)}<span class="tag">$${UPGRADE_COST}</span></button><div class="pack-lab">Upgrade</div></div>`
    : `<div class="pack-wrap"><div class="card lg pack up sold" style="--p1:#2F9A55;--p2:#1E6B3B" aria-label="Upgrade bought">${gi('moneystack')}<span class="tag sold-tag">${s.upgradeSold ? 'Bought' : 'None'}</span></div><div class="pack-lab">Upgrade</div></div>`;
  const nextBoss = towerBoss(r), next = towerName(r), nt = towerTarget(r.stage, r.idx, nextBoss);
  const after = r.idx < 2 ? BOSS[bossFor(r, r.stage)] : null;
  setApp(app, `${topBar('Corner Shop', `Next: ${esc(next)} · target ${fmt(nt)}`)}${fullTray()}
    <section class="panel shop"><div class="shop-head">Corner Shop</div>
      <div class="counter"><div class="shop-btns"><button type="button" class="btn primary" data-act="next">Next<br>tower</button>
        <button type="button" class="btn second" data-act="reroll" ${r.money < rerollCost(r) ? 'disabled' : ''}><span class="stack">Reroll<small>$${rerollCost(r)}</small></span></button></div>
        <div class="items">${s.cards.map((c, i) => itemCard(c, { i, price: c.price, lifted: i === li && !c.sold, sold: c.sold })).join('')}</div></div>
      ${detail}
    </section>
    <section class="panel"><div class="packs">${packs}${upCard}</div></section>
    <section class="panel coming"><div class="label">Coming up</div>
      <div class="row"><div class="grow"><b class="h3">${esc(next)}</b><div class="small muted">Score ${fmt(nt)} · reward $${towerReward(r)}</div></div>
      ${after ? `<span class="tok sm">${gi(after.icon)}</span><div class="then"><b class="h3">Then ${esc(after.name)}</b><div class="small muted">Boss · score ${fmt(towerTarget(r.stage, 2, after.id))}</div></div>` : ''}</div></section>`, 'run-screen shop-screen scroll');
}
function upgradeSheet() {
  const r = RUN, up = UPGRADE[r.offer];
  if (!up) return;
  const why = r.money < UPGRADE_COST ? `You need $${UPGRADE_COST - r.money} more` : '';
  openSheet(`${sheetHead(`<span class="card sm pack up" style="--p1:#2F9A55;--p2:#1E6B3B">${gi(up.icon)}</span>`, up.name, 'Upgrade · one each stage, for the rest of the run')}
    <p class="lead">${esc(up.text)}</p>${why ? `<p class="why">${esc(why)}</p>` : ''}
    <div class="sheet-btns"><button type="button" class="btn cash" data-act="buyup" ${why ? 'disabled' : ''}>Buy $${UPGRADE_COST}</button></div>`, {
    label: up.name,
    act: { buyup: () => { if (buyUpgrade(r)) { sfx('buy'); closeSheet(true); saveSoon(); medalToasts(); render(); } } },
  });
}
function packSheet() {
  const r = RUN, p = r.pack;
  if (!p) return;
  const d = PACK[p.id];
  let li = 0;
  const html = () => {
    const c = p.choices[li], inf = c ? itemInfo(c) : null, why = c ? cantTake(r, c) : '';
    return `${sheetHead(`<span class="card sm pack" style="--p1:${d.c1};--p2:${d.c2}">${gi(d.icon)}</span>`, d.name, 'Pick one, or skip', true)}
      <div class="items pick">${p.choices.map((ch, i) => itemCard(ch, { i, lifted: i === li, act: 'pick' })).join('')}</div>
      ${inf ? `<div class="detail"><div class="grow"><b>${esc(inf.name)}</b><span class="rar" style="background:${inf.tagc}">${esc(inf.tag)}</span><p>${esc(inf.text)}</p>${why ? `<p class="why">${esc(why)}</p>` : ''}</div></div>` : ''}
      <div class="sheet-btns"><button type="button" class="btn primary" data-act="take" ${why ? 'disabled' : ''}>Take it</button><button type="button" class="btn" data-act="skip">Skip</button></div>`;
  };
  const sh = openSheet(html(), {
    label: d.name, modal: true, cls: 'pack-sheet',
    act: {
      pick: a => { li = +a.dataset.i; sfx('tap'); sh.set(html()); paintBlocks(sh.el); },
      take: () => { if (takeFromPack(r, li)) { sfx('buy'); closeSheet(true); saveSoon(); medalToasts(); render(); } },
      skip: () => { skipPack(r); closeSheet(true); saveSoon(); render(); },
    },
  });
  paintBlocks(sh.el);
}

/* ---------- the end of a run ---------- */
function runStats(r) {
  const S = r.stats;
  return `<div class="counts"><div class="count"><span>Best pull</span><b class="num">${fmt(S.bestPull)}</b></div><div class="count"><span>Towers won</span><b class="num">${S.towersWon}</b></div>
    <div class="count"><span>Pulls</span><b class="num">${S.pulls}</b></div></div>${S.bestName ? `<p class="small muted center">Best pull: ${esc(S.bestName)} · seed ${esc(r.seed)}</p>` : `<p class="small muted center">Seed ${esc(r.seed)}</p>`}`;
}
function overScreen(app) {
  const o = RUN.over || {};
  setApp(app, `${topBar('Run over', `${stageLabel(RUN)} · ${esc(stageName(RUN.stage))}`)}
    <section class="panel end-card"><div class="end-ico">${gi('woodpile')}</div><h2>The tower fell</h2>
      <p>${esc(o.name || '')}: <b class="num">${fmt(o.score || 0)}</b> of <b class="num">${fmt(o.target || 0)}</b></p>${runStats(RUN)}</section>
    <div class="menu"><button type="button" class="btn primary big wide" data-act="newrun">New run</button><button type="button" class="btn wide" data-act="home">Home</button></div>`, 'run-screen end-screen');
}
function wonScreen(app) {
  setApp(app, `${topBar('Champion!', 'You beat the Grand Final')}
    <section class="panel end-card won"><div class="end-ico">${gi('crown')}</div><h2>You won the run!</h2>
      <p>Keep going for an encore with harder towers, or finish here.</p>${runStats(RUN)}</section>
    <div class="menu"><button type="button" class="btn primary big wide" data-act="keepgoing">Keep going</button><button type="button" class="btn wide" data-act="finish">Finish the run</button></div>`, 'run-screen end-screen');
  if (!RUN.wonShown) { RUN.wonShown = true; sfx('win'); confetti(innerWidth / 2, innerHeight * 0.35, 80); medalToasts(); saveSoon(); }
}

/* ---------- collection ---------- */
const BOOK_TABS = [['perk', 'Perks'], ['tool', 'Tools'], ['block', 'Blocks'], ['boss', 'Bosses'], ['medal', 'Medals']];
function bookScreen(app) {
  const tab = UI.tab || 'perk';
  let body = '', sub = '';
  if (tab === 'perk') {
    const seen = seenAll('perk');
    sub = `Perks · ${PERKS.filter(p => seen.has(p.id)).length} of ${PERKS.length} found`;
    body = `<div class="grid-cards">${PERKS.map(p => seen.has(p.id) ? `<button type="button" class="card sm r${p.rarity}" data-act="bookitem" data-type="perk" data-id="${p.id}" aria-label="${esc(p.name)}">${gi(p.icon)}</button>` : '<div class="card sm unknown" aria-label="Not found yet">?</div>').join('')}</div>`;
  } else if (tab === 'tool') {
    const seen = seenAll('tool'), dseen = seenAll('drill');
    sub = `Tools · ${TOOLS.filter(t => seen.has(t.id)).length} of ${TOOLS.length} found`;
    body = `<div class="grid-cards">${TOOLS.map(t => seen.has(t.id) ? `<button type="button" class="card sm tool" data-act="bookitem" data-type="tool" data-id="${t.id}" aria-label="${esc(t.name)}">${gi(t.icon)}</button>` : '<div class="card sm unknown" aria-label="Not found yet">?</div>').join('')}</div>
      <div class="label section">Drills</div><div class="grid-cards">${DRILLS.map(d => dseen.has(d.id) ? `<button type="button" class="card sm drill" data-act="bookitem" data-type="drill" data-id="${d.id}" aria-label="${esc(d.name)}">${gi(d.icon)}</button>` : '<div class="card sm unknown" aria-label="Not found yet">?</div>').join('')}</div>`;
  } else if (tab === 'block') {
    const seen = seenAll('block');
    seen.add('plain');
    sub = `Blocks · ${KIND_IDS.filter(k => seen.has(k)).length} of ${KIND_IDS.length} found`;
    body = `<div class="blocks">${KIND_IDS.map(k => seen.has(k) ? `<section class="panel blk">${blockCanvas(k)}<div class="grow"><b>${KINDS[k].name}</b><small>${esc(KINDS[k].text)}</small></div></section>`
      : '<section class="panel blk unknown"><div class="blk-cv q">?</div><div class="grow"><b>Not found yet</b><small>Turns up in block packs and the shop.</small></div></section>').join('')}</div>`;
  } else if (tab === 'boss') {
    const seen = seenAll('boss'), beat = new Set(medalStats().beaten);
    const all = BOSSES.concat([FINAL_BOSS]);
    sub = `Bosses · ${all.filter(b => beat.has(b.id)).length} of ${all.length} beaten`;
    body = `<div class="bosses">${all.map(b => seen.has(b.id) ? `<section class="panel boss-row ${beat.has(b.id) ? 'beat' : ''}"><span class="tok sm">${gi(b.icon)}</span><div class="grow"><b>${esc(b.name)}</b><small>${esc(b.text)}</small></div>${beat.has(b.id) ? `<span class="label ok">${icon('check')} Beaten</span>` : ''}</section>`
      : '<section class="panel boss-row unknown"><span class="tok sm">?</span><div class="grow"><b>Not met yet</b></div></section>').join('')}</div>`;
  } else {
    const got = MEDALS.filter(m => META.medals[m.id]).length;
    sub = `Medals · ${got} of ${MEDALS.length}`;
    body = `<div class="medals">${MEDALS.map(m => { const has = !!META.medals[m.id]; return `<section class="panel medal ${has ? 'got' : ''}" style="--rim:${GRADE[m.grade].rim}"><span class="tok sm">${gi(has ? m.icon : 'medal')}</span><div class="grow"><b>${esc(m.name)}</b><small>${esc(m.text)}</small></div><span class="label">${has ? GRADE[m.grade].name : 'Not yet'}</span></section>`; }).join('')}</div>
      <p class="small muted center">Some medals open new woods and tables in Settings.</p>`;
  }
  setApp(app, `${topBar('Collection', sub, true)}
    <div class="tabs" role="tablist">${BOOK_TABS.map(([id, n]) => `<button type="button" role="tab" aria-selected="${id === tab}" class="${id === tab ? 'on' : ''}" data-act="tab" data-tab="${id}">${n}</button>`).join('')}</div>
    <div class="book-body">${body}</div>`, 'book-screen scroll');
}
function bookItem(type, id) {
  const it = { type, id };
  const inf = itemInfo(it);
  const lv = type === 'drill' ? ` · you're on level ${(RUN ? RUN.levels[DRILL[id].of] : 0) + 1}` : '';
  openSheet(`${sheetHead(`<span class="card sm ${type === 'perk' ? 'r' + PERK[id].rarity : type}">${gi(inf.icon)}</span>`, inf.name, esc(inf.tag) + esc(lv))}<p class="lead">${esc(inf.text)}</p>`, { label: inf.name });
}
function kindSheet(kind) {
  const n = RUN.set.filter(b => b.kind === kind).length;
  openSheet(`${sheetHead(`<span class="sh-blk">${blockCanvas(kind)}</span>`, KINDS[kind].name, `${n} in your set`)}<p class="lead">${esc(KINDS[kind].text)}</p>`, { label: KINDS[kind].name });
  paintBlocks($('#sheet-root'));
}

/* ---------- sheets: new run, menu, settings, how to play ---------- */
function newRunSheet() {
  let pickId = META.unlocked.includes(SET.lastSet) ? SET.lastSet : 'classic';
  const html = () => `${sheetHead(gi('woodpile'), 'New run', 'Pick a starting set')}
    <div class="sets">${SETS.map(s => { const open = META.unlocked.includes(s.id); return `<button type="button" class="panel set-opt ${s.id === pickId ? 'on' : ''}" data-act="${open ? 'pickset' : 'lockedset'}" data-id="${s.id}" ${open ? '' : 'aria-disabled="true"'}>
      <span class="tok sm">${open ? gi(s.icon) : icon('lock')}</span><span class="grow"><b>${esc(s.name)}</b><small>${esc(open ? s.text : s.unlock.text)}</small></span>${s.id === pickId ? icon('check') : ''}</button>`; }).join('')}</div>
    ${RUN && RUN.phase !== 'over' ? '<p class="why">This ends the run you have going.</p>' : ''}
    <label class="seed"><span>Seed (optional)</span><input type="text" id="seed-in" maxlength="12" autocomplete="off" spellcheck="false" placeholder="Leave blank for a fresh one"></label>
    <div class="sheet-btns"><button type="button" class="btn primary big" data-act="start">Start the run</button></div>`;
  const sh = openSheet(html(), {
    label: 'New run',
    act: {
      pickset: a => { pickId = a.dataset.id; sfx('tap'); const seed = $('#seed-in').value; sh.set(html()); $('#seed-in').value = seed; },
      lockedset: a => { sfx('nope'); toast(esc(SET_BY[a.dataset.id].unlock.text)); },
      start: () => {
        const seed = ($('#seed-in').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (RUN && !RUN.counted && RUN.phase !== 'over') finishRun(RUN, false);
        SET.lastSet = pickId;
        RUN = newRun({ setId: pickId, seed: seed || undefined, coach: !META.coachDone });
        P.coach = -1;
        closeSheet(true);
        UI.screen = 'run';
        sfx('open');
        saveAll();
        if (SET.fullscreen && touchy()) goFull(true);
        render();
      },
    },
  });
}
function menuSheet() {
  const inRun = UI.screen === 'run' && RUN;
  openSheet(`${sheetHead(gi('woodpile'), 'Teeter', inRun ? `${stageLabel(RUN)} · ${esc(stageName(RUN.stage))}` : '')}
    <div class="menu-list">
      <button type="button" class="btn wide" data-act="close">${icon('play')} Back to the game</button>
      <button type="button" class="btn wide" data-act="help">${icon('help')} How to play</button>
      <button type="button" class="btn wide" data-act="settings">${icon('gear')} Settings</button>
      <button type="button" class="btn wide" data-act="home">${icon('home')} Title screen</button>
      ${inRun && RUN.phase !== 'over' ? `<button type="button" class="btn wide danger" data-act="quit">${icon('flag')} Give up this run</button>` : ''}
    </div>`, {
    label: 'Menu',
    act: {
      help: () => { closeSheet(true); helpSheet(); },
      settings: () => { closeSheet(true); settingsSheet(); },
      home: () => { closeSheet(true); saveAll(); UI.screen = 'home'; render(); },
      quit: () => confirmSheet('Give up this run?', 'Your perks, money and set go with it. Medals and the collection stay.', 'Give up', () => {
        finishRun(RUN, false);
        RUN = null;
        saveAll();
        UI.screen = 'home';
        render();
      }),
    },
  });
}
function confirmSheet(title, text, yes, f) {
  openSheet(`${sheetHead(null, title, '')}<p class="lead">${esc(text)}</p><div class="sheet-btns"><button type="button" class="btn danger" data-act="yes">${esc(yes)}</button><button type="button" class="btn" data-act="close">Cancel</button></div>`, {
    label: title, act: { yes: () => { closeSheet(true); f(); } },
  });
}
function settingsSheet() {
  const tog = (id, label, sub) => `<label class="set-row"><span class="grow"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" class="switch" data-set="${id}" ${SET[id] ? 'checked' : ''}></label>`;
  const choose = (key, list) => `<div class="chips">${list.map(s => { const open = styleOpen(s); return `<button type="button" class="chip ${SET[key] === s.id ? 'on' : ''}" data-act="style" data-key="${key}" data-id="${s.id}" ${open ? '' : 'disabled'} aria-pressed="${SET[key] === s.id}">${open ? '' : icon('lock')}${esc(s.name)}</button>`; }).join('')}</div>`;
  const html = () => `${sheetHead(icon('gear'), 'Settings', '')}
    <div class="set-list">
      ${tog('sound', 'Sound', 'Wooden knocks and little tunes')}
      ${tog('haptics', 'Buzz', 'Feel how tight a block is, on Android')}
      ${tog('fast', 'Fast scoring', 'Shorter score animations')}
      ${tog('lefty', 'Left-handed', 'Tools and the bank button swap sides')}
      ${fullOK() ? tog('fullscreen', 'Full screen', 'Hide the browser bars while you play') : ''}
      <div class="set-row col"><b>Motion</b><div class="chips">${[['auto', 'Like my phone'], ['reduced', 'Less'], ['full', 'Full']].map(([id, n]) => `<button type="button" class="chip ${SET.motion === id ? 'on' : ''}" data-act="motion" data-id="${id}" aria-pressed="${SET.motion === id}">${n}</button>`).join('')}</div></div>
      <div class="set-row col"><b>Wood</b>${choose('wood', STYLES.wood)}</div>
      <div class="set-row col"><b>Table</b>${choose('table', STYLES.table)}</div>
      <div class="set-row col"><b>About</b><small>Teeter ${APP_VERSION}. Everything stays on this phone and works offline. Icons from game-icons.net (CC BY 3.0) by Lorc, Delapouite, Skoll, Caro Asercion and Willdabeast. Fonts: Fredoka and Nunito (SIL Open Font License).</small></div>
      <button type="button" class="btn wide danger" data-act="reset">Reset all progress</button>
    </div>`;
  const sh = openSheet(html(), {
    label: 'Settings',
    change: e => {
      const k = e.target.dataset.set;
      if (!k) return;
      SET[k] = e.target.checked;
      if (k === 'fullscreen') goFull(SET.fullscreen);
      applyTheme();
      saveAll();
      sfx('tap');
      if (k === 'lefty' && UI.screen === 'run') render();
    },
    act: {
      motion: a => { SET.motion = a.dataset.id; applyTheme(); saveAll(); sfx('tap'); sh.set(html()); },
      style: a => {
        SET[a.dataset.key] = a.dataset.id;
        applyTheme(); saveAll(); sfx('tap'); sh.set(html());
        if (UI.screen !== 'run' || !RUN || RUN.phase !== 'tower') render(); else if (P.view) { P.view.opts.wood = SET.wood; wake(); }
      },
      reset: () => confirmSheet('Reset everything?', 'Your run, medals, collection and settings are wiped from this phone.', 'Reset', () => {
        NO_SAVE = true;
        try { localStorage.removeItem(STORE); } catch (e) { /* blocked */ }
        location.reload();
      }),
    },
  });
}
function helpSheet() {
  const step = (ico, h, p) => `<div class="help-step"><span class="tok sm">${gi(ico)}</span><div><b>${h}</b><p>${p}</p></div></div>`;
  openSheet(`${sheetHead(icon('help'), 'How to play', 'A tower game of nerve and luck')}
    <div class="help">
      ${step('steady', 'Poke', 'Tap a block to feel it: loose, snug or tight. A loose one shuffles out a little. The label warns you if a block holds the tower up.')}
      ${step('pull', 'Pull', 'Drag it out along its length. Fast pulls and tight blocks make the tower sway; wiggle a tight one back and forth to loosen it. Let go any time.')}
      ${step('sky', 'Sway', 'The meter shows how close the tower is to falling. It settles if you wait. At 100% it goes over.')}
      ${step('stack', 'Score', 'A pulled block goes on top by itself. Each pull scores points × mult: deeper blocks score more, and so do clean pulls and finishing a layer.')}
      ${step('coins', 'Bank or push on', 'Reach the target, then bank it for your reward, or keep pulling for $1 a pull. Fall before you bank and that bonus is gone; fall before the target and the run is over.')}
      ${step('pack', 'Shop', 'Between towers, buy perks (they change the rules), tools (one use), drills (level up a pull) and special blocks for your set.')}
      ${step('cat', 'Bosses', 'Every third tower has a boss with a trick. Beat all eight stages to win.')}
      ${step('cycle', 'Your view', 'Swipe beside the tower, or use the arrows, to turn it. Pinch, double-tap or use the magnifier to zoom; drag up and down to look along it.')}
      <p class="small muted">You can’t pull from the top layer, or the one under it while the top is unfinished.</p>
    </div>`, { label: 'How to play', cls: 'tall' });
}

/* ---------- actions ---------- */
const ACT = {
  continue: () => { UI.screen = 'run'; sfx('tap'); if (SET.fullscreen && touchy()) goFull(true); render(); },
  newrun: () => newRunSheet(),
  help: () => helpSheet(),
  book: () => { UI.screen = 'book'; sfx('tap'); render(); },
  settings: () => settingsSheet(),
  menu: () => menuSheet(),
  home: () => { saveAll(); UI.screen = 'home'; render(); },
  tab: a => { UI.tab = a.dataset.tab; sfx('tap'); render(); },
  bookitem: a => bookItem(a.dataset.type, a.dataset.id),
  kind: a => kindSheet(a.dataset.kind),
  play: () => { startTower(RUN); sfx('open'); saveAll(); render(); },
  bank: () => doBank(),
  collect: () => { const v = RUN.cash ? RUN.cash.total : 0; collect(RUN); sfx('coin'); if (v) toast(`+$${v}`, 1200); saveAll(); medalToasts(); render(); },
  next: () => { leaveShop(RUN); sfx('tap'); saveAll(); render(); },
  reroll: () => { if (reroll(RUN)) { sfx('deal'); UI.lift = null; saveSoon(); render(); } else sfx('nope'); },
  lift: a => { UI.lift = { shop: RUN.shop, i: +a.dataset.i }; sfx('tap'); render(); },
  buy: () => {
    const i = UI.lift ? UI.lift.i : -1, c = RUN.shop.cards[i];
    if (c && buyCard(RUN, i)) { sfx('buy'); UI.lift = null; saveSoon(); medalToasts(); render(); }
    else { sfx('nope'); if (c) toast(esc(cantBuy(RUN, c))); }
  },
  pack: a => { if (openPack(RUN, +a.dataset.i)) { sfx('open'); saveSoon(); render(); } else { sfx('nope'); toast(`You need $${packCost(RUN, RUN.shop.packs[+a.dataset.i].id) - RUN.money} more`); } },
  upgrade: () => upgradeSheet(),
  perk: a => perkSheet(+a.dataset.uid),
  tool: a => toolSheet(+a.dataset.uid),
  turnL: () => turn(-1),
  turnR: () => turn(1),
  zoom: () => zoomToggle(),
  coachOk: () => coachOk(),
  aimCancel: () => cancelAim(),
  keepgoing: () => { keepGoing(RUN); sfx('open'); saveAll(); render(); },
  finish: () => { finishRun(RUN, true); RUN = null; saveAll(); UI.screen = 'home'; render(); },
};
function onAppClick(e) {
  const a = e.target.closest('[data-act]');
  if (!a || !$('#app').contains(a) || a.disabled) return;
  const f = ACT[a.dataset.act];
  if (f) { e.preventDefault(); f(a, e); }
}
