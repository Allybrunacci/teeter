/* Teeter: everything in the game. Blocks, pulls, perks, tools, drills, packs, upgrades, bosses, stages, starting sets,
   medals and styles. */
'use strict';

const LAYERS = 18, SET_SIZE = 54;
const R = { C: 1, U: 2, R: 3, L: 4 };
const RARITY = { 1: 'Common', 2: 'Uncommon', 3: 'Rare', 4: 'Legendary' };

/* ---------- blocks: your set is 54 of them, and special ones replace plain ones ----------
   grip: how much tighter (+) or looser (x when 'loose') the block sits. mass: how heavy, for balance. */
const KINDS = {
  plain: { name: 'Plain', text: 'Scores by how deep it is.' },
  gold: { name: 'Gold', icon: 'gold', cost: 5, mass: 1.3, text: '+$2 when you pull it.' },
  glass: { name: 'Glass', icon: 'glass', cost: 5, text: '×2 mult. Shatters for good if the sway goes over 75%.' },
  lead: { name: 'Lead', icon: 'lead', cost: 5, mass: 2.2, grip: 0.3, text: '+40 points. Hard to pull, but each one in the tower cuts the sway by 8%.' },
  ice: { name: 'Ice', icon: 'ice', cost: 4, loose: 0.15, text: '+2 mult, and it slides out with no sway. Melts away 4 pulls into a tower.' },
  spring: { name: 'Spring', icon: 'spring', cost: 4, text: '+1 mult. Pops right out when you poke it.' },
  magnet: { name: 'Magnet', icon: 'magnet', cost: 5, text: '+2 mult for every gold or lead block still in the tower.' },
  lucky: { name: 'Lucky', icon: 'lucky', cost: 5, text: '1 in 3: ×2 points. 1 in 8: +$5.' },
  cork: { name: 'Cork', icon: 'cork', cost: 4, mass: 0.5, loose: 0.3, text: '+20 points. So light it always slides easily.' },
  ebony: { name: 'Ebony', icon: 'log', cost: 5, mass: 1.4, grip: 0.15, text: '+4 mult. Dense and snug.' },
  rubber: { name: 'Rubber', icon: 'rubber', cost: 6, text: 'Stops one fall. If the tower would fall, it squashes and turns plain for good.' },
  brick: { name: 'Brick', icon: 'brick', cost: 4, mass: 1.8, grip: 0.25, firm: 0.35, text: '+60 points. Heavy, and never loose.' },
  bamboo: { name: 'Bamboo', icon: 'bamboo', cost: 4, mass: 0.6, text: '+$1, and it makes no sway when it goes on top.' },
  stripe: { name: 'Stripe', icon: 'roller', cost: 4, text: '+2 mult, and +2 more for each striped block pulled before it in this tower.' },
};
const KIND_IDS = Object.keys(KINDS);
const SPECIAL_IDS = KIND_IDS.filter(k => k !== 'plain');

/* ---------- pulls: what kind of pull it was, and how deep ---------- */
const PULLS = {
  side: { name: 'Side', pts: 10, mult: 1, lp: 10, lm: 1, icon: 'side', text: 'An edge block from a full layer.' },
  middle: { name: 'Middle', pts: 12, mult: 1, lp: 10, lm: 1, icon: 'pull', text: 'The middle block from a full layer. It leaves a steady bridge, but nothing more can come out of that layer.' },
  spine: { name: 'Spine', pts: 30, mult: 2, lp: 15, lm: 1, icon: 'spine', text: 'An edge block from a layer of two, leaving the middle on its own. Risky, so it pays.' },
};
const PULL_IDS = Object.keys(PULLS);
// Bands are thirds of the tower as it stands. Every block also scores +1 point for each layer above it.
const BANDS = {
  high: { name: 'High', pts: 0, mult: 0 },
  mid: { name: 'Mid', pts: 5, mult: 0 },
  deep: { name: 'Deep', pts: 10, mult: 1 },
};
const DEPTH_PTS = 1;
// Bonuses any pull can earn: a clean pull (hardly any sway) and finishing the top layer.
const EXTRAS = {
  clean: { name: 'Clean pull', pts: 0, mult: 1, lp: 0, lm: 1, icon: 'sparkles', text: 'A pull that makes hardly any sway.' },
  topper: { name: 'Layer done', pts: 10, mult: 0, lp: 10, lm: 0, icon: 'stack', text: 'The pull whose block finishes the top layer.' },
};
const CLEAN_MAX = 0.06; // sway (as a share of the tower's limit) a clean pull may add

/* ---------- drills: level up a pull type or a bonus ---------- */
const DRILLS = [
  { id: 'd_side', of: 'side', name: 'Side drill', icon: 'side', cost: 3 },
  { id: 'd_middle', of: 'middle', name: 'Middle drill', icon: 'pull', cost: 3 },
  { id: 'd_spine', of: 'spine', name: 'Spine drill', icon: 'spine', cost: 3 },
  { id: 'd_clean', of: 'clean', name: 'Clean drill', icon: 'sparkles', cost: 3 },
  { id: 'd_topper', of: 'topper', name: 'Topping drill', icon: 'stack', cost: 3 },
];
const DRILL = Object.fromEntries(DRILLS.map(d => [d.id, d]));
const drillOf = id => PULLS[id] || EXTRAS[id];
function drillText(d) {
  const p = drillOf(d.of);
  const parts = [];
  if (p.lp) parts.push(`+${p.lp} points`);
  if (p.lm) parts.push(`+${p.lm} mult`);
  return `Level up ${p.name}: ${parts.join(' and ')}.`;
}

/* ---------- perks ----------
   Hooks (all optional):
   pull(x, st)          while a pull scores. x.type, x.band, x.layer, x.above, x.height, x.kind, x.clean, x.secs,
                        x.sway (0-1 when the block came out), x.topper, x.n (pulls this tower, this one included),
                        x.boss, x.r (the run); x.pts(n), x.mul(n), x.xm(n), x.cash(n), x.rnd()
   after(r, st, res)    after a pull has scored
   towerStart(r, st), towerEnd(r, st, won) -> $, bank(r, st, info) -> $
   mods {pullSway, placeSway, allSway, settle, toolSlots, perkSlots, interestCap, reroll, shopCards, packChoices, pushPay}
   flag 'name' for rule changes; val(st, r) for the number shown on the card. */
const PERKS = [
  // ----- common -----
  { id: 'steady', name: 'Steady Hands', icon: 'steady', rarity: R.C, cost: 5, text: 'Your pulls make 25% less sway.', mods: { pullSway: 0.75 } },
  { id: 'daredevil', name: 'Daredevil', icon: 'daredevil', rarity: R.C, cost: 5, text: '+4 mult on pulls from the bottom third.', val: () => '+4', pull: x => { if (x.band === 'deep') x.mul(4); } },
  { id: 'middlechild', name: 'Middle Child', icon: 'middle', rarity: R.C, cost: 4, text: '+4 mult when you pull a middle block.', val: () => '+4', pull: x => { if (x.type === 'middle') x.mul(4); } },
  { id: 'sideline', name: 'Sideline', icon: 'side', rarity: R.C, cost: 4, text: '+30 points when you pull a side block.', val: () => '+30', pull: x => { if (x.type === 'side') x.pts(30); } },
  { id: 'backbone', name: 'Backbone', icon: 'spine', rarity: R.C, cost: 5, text: '+6 mult on Spine pulls.', val: () => '+6', pull: x => { if (x.type === 'spine') x.mul(6); } },
  { id: 'featherlight', name: 'Featherlight', icon: 'feather', rarity: R.C, cost: 4, text: '+40 points on clean pulls.', val: () => '+40', pull: x => { if (x.clean) x.pts(40); } },
  { id: 'piggy', name: 'Piggy Bank', icon: 'piggy', rarity: R.C, cost: 4, text: 'Earn up to $5 more interest.', mods: { interestCap: 5 } },
  { id: 'fourleaf', name: 'Four-Leaf', icon: 'lucky', rarity: R.C, cost: 5, text: 'Lucky blocks come up twice as often.', flag: 'fourleaf' },
  { id: 'collector', name: 'Collector', icon: 'collector', rarity: R.C, cost: 5, text: '+1 mult for every special block in your set.', val: (st, r) => '+' + (r ? specialCount(r) : 0), pull: x => x.mul(specialCount(x.r)) },
  { id: 'onaroll', name: 'On a Roll', icon: 'momentum', rarity: R.C, cost: 5, text: '+1 mult for every pull before this one in the tower.', val: (st, r) => '+' + (r && r.tower ? r.tower.pulls : 0), pull: x => { if (x.n > 1) x.mul(x.n - 1); } },
  { id: 'tipjar', name: 'Tip Jar', icon: 'jar', rarity: R.C, cost: 4, text: 'At the end of a tower, $1 for every 3 pulls you made.', towerEnd: r => Math.floor(r.tower.pulls / 3) },
  { id: 'prize', name: 'Prize Money', icon: 'trophy', rarity: R.C, cost: 4, text: '$3 more for every tower you win.', towerEnd: (r, st, won) => (won ? 3 : 0) },
  { id: 'woodworker', name: 'Woodworker', icon: 'saw', rarity: R.C, cost: 4, text: 'Plain blocks give +20 points.', val: () => '+20', pull: x => { if (x.kind === 'plain') x.pts(20); } },
  { id: 'quickhands', name: 'Quick Hands', icon: 'lightning', rarity: R.C, cost: 5, text: '+4 mult if the pull took under 2 seconds.', val: () => '+4', pull: x => { if (x.secs < 2) x.mul(4); } },
  { id: 'slowsteady', name: 'Slow and Steady', icon: 'turtle', rarity: R.C, cost: 5, text: '+50 points if the pull took over 4 seconds.', val: () => '+50', pull: x => { if (x.secs > 4) x.pts(50); } },
  { id: 'bricklayer', name: 'Bricklayer', icon: 'trowel', rarity: R.C, cost: 5, text: '+10 points for every layer you’ve added on top in this tower.', val: (st, r) => '+' + 10 * (r && r.tower ? r.tower.built : 0), pull: x => { if (x.t.built) x.pts(10 * x.t.built); } },
  { id: 'nightowl', name: 'Night Owl', icon: 'owl', rarity: R.C, cost: 4, text: '+8 mult in boss towers.', val: () => '+8', pull: x => { if (x.boss) x.mul(8); } },
  { id: 'savings', name: 'Rainy Day', icon: 'wallet', rarity: R.C, cost: 5, text: '+1 mult for every $5 you have (up to +10).', val: (st, r) => '+' + (r ? Math.min(10, Math.floor(r.money / 5)) : 0), pull: x => { const m = Math.min(10, Math.floor(x.r.money / 5)); if (m) x.mul(m); } },
  // ----- uncommon -----
  { id: 'leaning', name: 'Leaning Tower', icon: 'sky', rarity: R.U, cost: 6, text: '+10 mult while the sway is over 50%.', val: () => '+10', pull: x => { if (x.sway > 0.5) x.mul(10); } },
  { id: 'highstakes', name: 'High Stakes', icon: 'gambler', rarity: R.U, cost: 6, text: '1 in 3 pulls score ×3 mult.', val: () => '×3', pull: x => { if (x.rnd() < 1 / 3) x.xm(3); } },
  { id: 'deeppockets', name: 'Deep Pockets', icon: 'backpack', rarity: R.U, cost: 6, text: '+1 tool slot.', mods: { toolSlots: 1 } },
  { id: 'bargain', name: 'Bargain Hunter', icon: 'pricetag', rarity: R.U, cost: 6, text: 'Rerolls cost $2 less, and packs $1 less.', mods: { reroll: -2, packCost: -1 } },
  { id: 'overtime', name: 'Overtime', icon: 'alarm', rarity: R.U, cost: 6, text: 'Pushing on pays $2 a pull instead of $1.', mods: { pushPay: 1 } },
  { id: 'counterweight', name: 'Counterweight', icon: 'weight', rarity: R.U, cost: 6, text: 'Putting a block on top cuts the sway by 30%.', flag: 'counterweight' },
  { id: 'goldrush', name: 'Gold Rush', icon: 'goldmine', rarity: R.U, cost: 6, text: 'Gold blocks pay $2 more and give +5 mult.', val: () => '+5', pull: x => { if (x.kind === 'gold') { x.cash(2); x.mul(5); } } },
  { id: 'glassblower', name: 'Glassblower', icon: 'glassball', rarity: R.U, cost: 6, text: 'Glass blocks give ×3 mult instead of ×2.', flag: 'glassblower' },
  { id: 'icebucket', name: 'Ice Bucket', icon: 'icecubes', rarity: R.U, cost: 5, text: 'Ice blocks give +6 mult more, and melt 3 pulls later.', flag: 'icebucket', val: () => '+6', pull: x => { if (x.kind === 'ice') x.mul(6); } },
  { id: 'regular', name: 'The Regular', icon: 'beer', rarity: R.U, cost: 6, text: '+2 mult for every tower you’ve won this run.', val: (st, r) => '+' + 2 * (r ? r.stats.towersWon : 0), pull: x => { if (x.r.stats.towersWon) x.mul(2 * x.r.stats.towersWon); } },
  { id: 'plumbline', name: 'Plumb Line', icon: 'magnify', rarity: R.U, cost: 7, text: 'See how tight every block is, all the time.', flag: 'xray' },
  { id: 'bottomfeeder', name: 'Bottom Feeder', icon: 'fish', rarity: R.U, cost: 6, text: '+80 points on pulls from the bottom two layers.', val: () => '+80', pull: x => { if (x.layer <= 1) x.pts(80); } },
  { id: 'architect', name: 'Architect', icon: 'architect', rarity: R.R, cost: 7, text: 'Finish a top layer and your next pull scores ×2 mult.', val: st => (st.armed ? '×2' : ''),
    pull: (x, st) => { if (st.armed) x.xm(2); }, after: (r, st, res) => { st.armed = !!res.topper; }, towerStart: (r, st) => { st.armed = false; } },
  // ----- rare -----
  { id: 'showoff', name: 'Show-off', icon: 'sunglasses', rarity: R.R, cost: 8, text: '×2 mult on pulls while the sway is over 70%.', val: () => '×2', pull: x => { if (x.sway > 0.7) x.xm(2); } },
  { id: 'safetynet', name: 'Safety Net', icon: 'parachute', rarity: R.R, cost: 9, text: 'Once a tower, a fall is caught and the tower settles.', flag: 'safetynet', val: (st, r) => (r && r.tower && r.tower.netUsed ? 'used' : 'ready') },
  { id: 'copycat', name: 'Copycat', icon: 'mirror', rarity: R.R, cost: 9, text: 'Does what the perk to its right does. It can’t double an on-or-off rule, like Safety Net.', copier: true },
  { id: 'insurance', name: 'Insurance', icon: 'umbrella', rarity: R.R, cost: 8, text: 'If the tower falls while you push on, you keep the bonus.', flag: 'insurance' },
  { id: 'overachiever', name: 'Overachiever', icon: 'podium', rarity: R.R, cost: 8, text: 'When you bank, $1 for every 50% you went over the target (up to $8).', bank: (r, st, info) => Math.min(8, Math.floor(Math.max(0, info.score / info.target - 1) * 2)) },
  { id: 'skyscraper', name: 'Skyscraper', icon: 'clocktower', rarity: R.R, cost: 8, text: '×1.2 mult for every layer the tower stands above 18.', val: (st, r) => (r && r.tower ? '×' + fmtX(Math.pow(1.2, Math.max(0, towerHeight(r.tower) - LAYERS))) : '×1'),
    pull: x => { if (x.height > LAYERS) x.xm(Math.pow(1.2, x.height - LAYERS)); } },
  { id: 'perfectionist', name: 'Perfectionist', icon: 'bullseye', rarity: R.R, cost: 8, text: 'Clean pulls score ×2 mult.', val: () => '×2', pull: x => { if (x.clean) x.xm(2); } },
  { id: 'keystone', name: 'Keystone', icon: 'arch', rarity: R.R, cost: 9, text: 'Spine pulls score ×3 mult.', val: () => '×3', pull: x => { if (x.type === 'spine') x.xm(3); } },
  { id: 'midas', name: 'Midas', icon: 'coins', rarity: R.R, cost: 9, text: '1 in 4 plain blocks you pull turn to gold, for good.', flag: 'midas' },
  // ----- legendary: only from perk packs -----
  { id: 'grandmaster', name: 'Grandmaster', icon: 'crown', rarity: R.L, cost: 12, text: '×3 mult on every pull.', val: () => '×3', pull: x => x.xm(3) },
  { id: 'zen', name: 'Zen', icon: 'lotus', rarity: R.L, cost: 12, text: 'Your pulls make 70% less sway, and the tower settles twice as fast.', mods: { pullSway: 0.3, settle: 2 } },
];
const PERK = Object.fromEntries(PERKS.map(p => [p.id, p]));
function fmtX(v) { return String(Math.round(v * 100) / 100); }

/* ---------- tools: one use each. use: 'now', 'layer' (tap a layer) or 'block' (tap a block) ---------- */
const TOOLS = [
  { id: 'glue', name: 'Glue', icon: 'glue', cost: 3, use: 'layer', text: 'Glue a layer: it counts as full for the rest of this tower.' },
  { id: 'xray', name: 'X-ray Specs', icon: 'xray', cost: 3, use: 'now', text: 'See how tight every block is for the rest of this tower.' },
  { id: 'wedge', name: 'Wedge', icon: 'wedge', cost: 3, use: 'now', text: 'The tower stops swaying, and your next pull makes none.' },
  { id: 'level', name: 'Spirit Level', icon: 'level', cost: 3, use: 'now', text: 'Halves the sway now, and your next 3 pulls make half as much.' },
  { id: 'mallet', name: 'Mallet', icon: 'hammer', cost: 4, use: 'block', text: 'Knocks out the block you tap, with no sway. It scores as a pull.' },
  { id: 'polish', name: 'Polish', icon: 'polish', cost: 3, use: 'layer', text: 'Every block in the layer you tap slides out easily for this tower.' },
  { id: 'chalk', name: 'Chalk Mark', icon: 'chalk', cost: 3, use: 'block', text: 'Mark a block: it scores ×3 mult when you pull it.' },
  { id: 'goldleaf', name: 'Gold Leaf', icon: 'brush', cost: 4, use: 'block', text: 'Turns the block you tap to gold, for good.' },
  { id: 'horseshoe', name: 'Horseshoe', icon: 'horseshoe', cost: 4, use: 'block', text: 'Makes the block you tap lucky, for good.' },
  { id: 'dice', name: 'Loaded Dice', icon: 'dicefire', cost: 3, use: 'now', text: 'Your next pull scores ×2 mult.' },
  { id: 'smash', name: 'Smash the Piggy', icon: 'smash', cost: 3, use: 'now', text: 'Doubles your money (up to $20 more).' },
];
const TOOL = Object.fromEntries(TOOLS.map(t => [t.id, t]));

/* ---------- packs: pick one of a few ---------- */
const PACKS = [
  { id: 'blocks', name: 'Block pack', icon: 'gold', cost: 4, of: 'block', n: 3, c1: '#E2A62A', c2: '#B5800E', text: 'Pick 1 of 3 special blocks. It replaces a plain block in your set.' },
  { id: 'perks', name: 'Perk pack', icon: 'pack', cost: 6, of: 'perk', n: 3, c1: '#3F5C8A', c2: '#2B3F63', text: 'Pick 1 of 3 perks. Now and then, a legendary one.' },
  { id: 'tools', name: 'Tool pack', icon: 'hammer', cost: 3, of: 'tool', n: 3, c1: '#C8402E', c2: '#8A2A1E', text: 'Pick 1 of 3 tools.' },
  { id: 'drills', name: 'Drill pack', icon: 'pull', cost: 4, of: 'drill', n: 3, c1: '#22867F', c2: '#165E59', text: 'Pick 1 of 3 drills to level up a pull.' },
];
const PACK = Object.fromEntries(PACKS.map(p => [p.id, p]));

/* ---------- upgrades: one on offer each stage, for the rest of the run ---------- */
const UPGRADES = [
  { id: 'feltmat', name: 'Felt Mat', icon: 'felt', text: 'Everything makes 15% less sway.', mods: { allSway: 0.85 } },
  { id: 'extraseat', name: 'Extra Seat', icon: 'meeplegroup', text: '+1 perk slot.', mods: { perkSlots: 1 } },
  { id: 'toolbelt', name: 'Tool Belt', icon: 'lightbackpack', text: '+1 tool slot.', mods: { toolSlots: 1 } },
  { id: 'counter', name: 'Bigger Counter', icon: 'crate', text: '+1 card in the shop.', mods: { shopCards: 1 } },
  { id: 'loyalty', name: 'Loyalty Card', icon: 'ticket', text: 'Rerolls cost $2 less.', mods: { reroll: -2 } },
  { id: 'savingsacct', name: 'Savings Account', icon: 'wallet', text: 'Earn up to $5 more interest.', mods: { interestCap: 5 } },
  { id: 'glasses', name: 'Reading Glasses', icon: 'lorgnette', text: 'Loose blocks glow faintly, so they’re easier to find.', flag: 'glow' },
  { id: 'steadytable', name: 'Steady Table', icon: 'table', text: 'Boss tricks are 40% weaker.', mods: { bossX: 0.6 } },
  { id: 'wholesale', name: 'Wholesale', icon: 'coinspile', text: 'Packs offer 1 more to pick from.', mods: { packChoices: 1 } },
  { id: 'payrise', name: 'Pay Rise', icon: 'moneystack', text: '$1 more for every tower you win.', mods: { reward: 1 } },
];
const UPGRADE = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
const UPGRADE_COST = 10;

/* ---------- bosses: the third tower of each stage ----------
   tier: how early it can come (1 = from stage 1). Effects are read by sim.js and run.js. */
const BOSSES = [
  { id: 'cat', name: 'The Cat', icon: 'cat', tier: 1, text: 'Every 4 pulls, the cat jumps up and bumps the table.', every: 4, bump: 0.07 },
  { id: 'houserules', name: 'House Rules', icon: 'scroll', tier: 1, text: 'Middle pulls score nothing.', zero: 'middle' },
  { id: 'referee', name: 'The Referee', icon: 'whistle', tier: 1, text: 'Side pulls score nothing.', zero: 'side' },
  { id: 'short', name: 'Short Stack', icon: 'stones', tier: 1, text: 'The tower is only 13 layers tall.', layers: 13 },
  { id: 'blindfold', name: 'Blindfold', icon: 'blind', tier: 2, text: 'You can’t feel how tight a block is.', blind: true },
  { id: 'spill', name: 'Spilt Drink', icon: 'spill', tier: 2, text: 'Wet wood: blocks slide out easily, but the tower takes twice as long to settle.', wet: true },
  { id: 'landlord', name: 'The Landlord', icon: 'keys', tier: 2, text: 'Every pull costs $1.', tax: 1 },
  { id: 'washer', name: 'Spin Cycle', icon: 'washer', tier: 2, text: 'Every 3 pulls, the washing machine next door shakes the table for a few seconds.', every: 3, shake: 3.5 },
  { id: 'fan', name: 'The Fan', icon: 'fan', tier: 3, text: 'A fan blows on the tower, so it always leans one way.', lean: 0.045 },
  { id: 'powercut', name: 'Power Cut', icon: 'candle', tier: 3, text: 'The lights are out: you can’t turn the tower.', noTurn: true },
  { id: 'sofa', name: 'The Sofa', icon: 'sofa', tier: 3, text: 'The tower stands on a cushion: everything sways 40% more.', swayX: 1.4 },
  { id: 'clamp', name: 'Tight Squeeze', icon: 'clamp', tier: 3, text: 'Every block is snug or tight.', tight: 0.45 },
  { id: 'wonky', name: 'Wonky Table', icon: 'roundtable', tier: 2, text: 'The table’s wonky, so the tower starts out leaning.', lean: 0.03 },
  { id: 'butter', name: 'Butterfingers', icon: 'butter', tier: 2, text: 'Putting a block on top makes a big wobble.', placeX: 5 },
];
const FINAL_BOSS = { id: 'champion', name: 'The Champion', icon: 'crown', tier: 4, text: 'The top three layers are lead, and every pull makes 20% more sway.', leadTop: 3, swayX: 1.2 };
const BOSS = Object.fromEntries(BOSSES.concat([FINAL_BOSS]).map(b => [b.id, b]));

/* ---------- the run: eight stages, each a Warm-up, a Main event and a boss ---------- */
const STAGE_NAMES = ['Bedroom Floor', 'Kitchen Table', 'Coffee Shop', 'Pub Night', 'Board Game Café', 'Holiday Cabin', 'Tournament Hall', 'Grand Final'];
const STAGES = STAGE_NAMES.length;
const TOWER_NAMES = ['Warm-up', 'Main event'];
const BASE_TARGETS = [400, 1000, 2400, 4800, 9500, 18000, 33000, 55000];
const TOWER_X = [1, 1.5, 2];
function baseTarget(stage) {
  if (stage < STAGES) return BASE_TARGETS[stage];
  return Math.round(BASE_TARGETS[STAGES - 1] * Math.pow(1.9, stage - STAGES + 1) / 100) * 100;
}
function towerTarget(stage, idx, bossId) {
  let t = baseTarget(stage) * TOWER_X[idx];
  if (bossId === 'short') t *= 0.8;
  return Math.round(t / 10) * 10;
}
const REWARDS = [3, 4, 5];
const BASE = { money: 4, perkSlots: 5, toolSlots: 2, shopCards: 3, packs: 3, interestCap: 5, reroll: 5, pushPay: 1, packChoices: 0 };

/* ---------- starting sets ---------- */
const SETS = [
  { id: 'classic', name: 'Classic', icon: 'woodpile', text: '54 beech blocks. The real thing.' },
  { id: 'lucky', name: 'Lucky Dip', icon: 'lucky', text: '6 of your blocks are lucky, and you start with Four-Leaf.', kinds: { lucky: 6 }, perks: ['fourleaf'], unlock: { stage: 3, text: 'Reach stage 3 to open.' } },
  { id: 'heavy', name: 'Heavy Base', icon: 'lead', text: '3 lead and 3 brick blocks, and Steady Hands. Steady, but heavy going.', kinds: { lead: 3, brick: 3 }, perks: ['steady'], unlock: { stage: 5, text: 'Reach stage 5 to open.' } },
  { id: 'gilded', name: 'Gilded', icon: 'gold', text: '5 gold blocks, but you start with no money.', kinds: { gold: 5 }, money: 0, unlock: { win: true, text: 'Win a run to open.' } },
];
const SET_BY = Object.fromEntries(SETS.map(s => [s.id, s]));

/* ---------- medals: earned once, for good. grade: 1 bronze, 2 silver, 3 gold ---------- */
const MEDALS = [
  { id: 'firstpull', name: 'First Pull', grade: 1, icon: 'pull', text: 'Pull your first block.', test: s => s.pulls >= 1 },
  { id: 'firstwin', name: 'Warmed Up', grade: 1, icon: 'trophy', text: 'Win a tower.', test: s => s.towersWon >= 1 },
  { id: 'firstboss', name: 'Boss Beaten', grade: 1, icon: 'cat', text: 'Beat a boss tower.', test: s => s.bossesBeaten >= 1 },
  { id: 'stage3', name: 'Coffee Shop', grade: 1, icon: 'beer', text: 'Reach stage 3.', test: s => s.bestStage >= 3 },
  { id: 'stage5', name: 'Board Game Café', grade: 2, icon: 'meeplegroup', text: 'Reach stage 5.', test: s => s.bestStage >= 5 },
  { id: 'champ', name: 'Champion', grade: 3, icon: 'crown', text: 'Win a run.', test: s => s.wins >= 1 },
  { id: 'basement', name: 'Basement', grade: 1, icon: 'fish', text: 'Pull a block from the bottom layer.', test: s => s.bottomPulls >= 1 },
  { id: 'spine5', name: 'Backbone', grade: 2, icon: 'spine', text: 'Make 5 Spine pulls in one tower.', test: s => s.spinesInTower >= 5 },
  { id: 'clean10', name: 'Clean Hands', grade: 2, icon: 'sparkles', text: 'Make 10 clean pulls in one tower.', test: s => s.cleanInTower >= 10 },
  { id: 'nerves', name: 'Nerves of Steel', grade: 2, icon: 'sunglasses', text: 'Bank a tower while the sway is over 80%.', test: s => s.nerves >= 1 },
  { id: 'pull1k', name: 'Big Pull', grade: 1, icon: 'momentum', text: 'Score 1,000 in one pull.', test: s => s.bestPull >= 1000 },
  { id: 'pull10k', name: 'Huge Pull', grade: 2, icon: 'lightning', text: 'Score 10,000 in one pull.', test: s => s.bestPull >= 10000 },
  { id: 'pull100k', name: 'Monster Pull', grade: 3, icon: 'daredevil', text: 'Score 100,000 in one pull.', test: s => s.bestPull >= 100000 },
  { id: 'push5', name: 'Pushing It', grade: 2, icon: 'alarm', text: 'Push on for 5 pulls, then bank.', test: s => s.bestPush >= 5 },
  { id: 'tall', name: 'Skyscraper', grade: 2, icon: 'clocktower', text: 'Build a tower 24 layers tall.', test: s => s.tallest >= 24 },
  { id: 'catwrangler', name: 'Cat Wrangler', grade: 1, icon: 'cat', text: 'Beat The Cat.', test: s => s.beaten.includes('cat') },
  { id: 'seenitall', name: 'Seen It All', grade: 3, icon: 'scroll', text: 'Beat every boss.', test: s => BOSSES.every(b => s.beaten.includes(b.id)) && s.beaten.includes('champion') },
  { id: 'fullset', name: 'Full Set', grade: 2, icon: 'collector', text: 'Have 8 special blocks in your set at once.', test: s => s.mostSpecials >= 8 },
  { id: 'fullhouse', name: 'Full House', grade: 1, icon: 'meeplegroup', text: 'Fill every perk slot.', test: s => s.fullPerks >= 1 },
  { id: 'shatter', name: 'Bull in a China Shop', grade: 1, icon: 'glass', text: 'Shatter a glass block.', test: s => s.shattered >= 1 },
  { id: 'saved', name: 'Close Call', grade: 1, icon: 'parachute', text: 'Have a fall stopped by rubber or the Safety Net.', test: s => s.saves >= 1 },
  { id: 'saver', name: 'Saver', grade: 2, icon: 'piggy', text: 'Have $50 at once.', test: s => s.mostMoney >= 50 },
  { id: 'legend', name: 'Legend', grade: 2, icon: 'lotus', text: 'Get a legendary perk.', test: s => s.legendary >= 1 },
  { id: 'marathon', name: 'Marathon', grade: 2, icon: 'turtle', text: 'Pull 150 blocks in one run.', test: s => s.runPulls >= 150 },
];
const MEDAL = Object.fromEntries(MEDALS.map(m => [m.id, m]));
const GRADE = { 1: { name: 'Bronze', rim: '#C9824A' }, 2: { name: 'Silver', rim: '#AEB8C2' }, 3: { name: 'Gold', rim: '#F0B53A' } };

/* ---------- styles, opened by medals: the wood and the table ---------- */
const STYLES = {
  wood: [
    { id: 'beech', name: 'Beech' },
    { id: 'pine', name: 'Pine', medal: 'stage3' },
    { id: 'hinoki', name: 'Hinoki', medal: 'clean10' },
    { id: 'walnut', name: 'Walnut', medal: 'champ' },
  ],
  table: [
    { id: 'walnut', name: 'Walnut', c: '#2A1B12', wood: 'walnut' },
    { id: 'oak', name: 'Oak', c: '#4A3320', wood: 'pine', medal: 'firstboss' },
    { id: 'felt', name: 'Green felt', c: '#173F2C', felt: '#1F5A3D', medal: 'pull1k' },
    { id: 'slate', name: 'Slate', c: '#22272C', felt: '#30363D', medal: 'stage5' },
  ],
};

/* ---------- helpers used by the data above ---------- */
function specialCount(r) { return r.set.filter(b => b.kind !== 'plain').length; }
function towerHeight(t) {
  if (!t || !t.layers) return 0;
  for (let k = t.layers.length - 1; k >= 0; k--) if (t.layers[k].some(Boolean)) return k + 1;
  return 0;
}
