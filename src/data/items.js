// Gear a creature holds (two slots each). Two systems live here, and GEAR.forge chooses between them:
//   the forge (in use): six components, and any two of them make one fixed, finished item. Nothing is rolled.
//     A component is { uid, kind: 'part', part, rar, name, st }, a finished item { uid, kind: 'made', parts: [a, b], rar, name, st, pow }.
//   the ladder (kept, switched off): random loot, white to red, with levels and affixes.
//     An item is { uid, base, rar, ilvl, imp, aff: [{k, v}], pow, name }.
// The battle only ever asks an item for its stats and its power, so it does not care which system made it.
import { ELEMS, CLASSES, TRIBES, ELEM, CLASS, TRIBE } from './core.js';

export const RARITIES = [
  { id: 'common', name: 'Common', css: '#e8ecf2', c: 0xe8ecf2, aff: [0, 0], w: 520, luck: 0, sell: 1 },
  { id: 'magic', name: 'Magic', css: '#4fd860', c: 0x4fd860, aff: [1, 1], w: 300, luck: 0.4, sell: 2 },
  { id: 'rare', name: 'Rare', css: '#4a8cff', c: 0x4a8cff, aff: [2, 2], w: 120, luck: 1, sell: 3 },
  { id: 'epic', name: 'Epic', css: '#b45cff', c: 0xb45cff, aff: [3, 3], w: 40, luck: 1.3, sell: 5 },
  { id: 'legendary', name: 'Legendary', css: '#ffc531', c: 0xffc531, aff: [2, 2], w: 12, luck: 1.6, sell: 9, pow: true },
  { id: 'mythic', name: 'Mythic', css: '#ff3b4e', c: 0xff3b4e, aff: [4, 4], w: 1.5, luck: 2, sell: 16, pow: true, boost: 1.4, minDepth: 3 },
];

// Stat keys the battle sim understands. fmt: how a value is shown.
export const STATS = {
  hpPct: { name: 'Health', fmt: v => `+${v}% Health` }, adPct: { name: 'Attack', fmt: v => `+${v}% Attack` }, asPct: { name: 'Speed', fmt: v => `+${v}% Attack Speed` },
  ap: { name: 'Power', fmt: v => `+${v} Power` }, armor: { name: 'Armor', fmt: v => `+${v} Armor` }, ward: { name: 'Ward', fmt: v => `+${v} Ward` },
  crit: { name: 'Crit', fmt: v => `+${v}% Crit Chance` }, critDmg: { name: 'Crit Damage', fmt: v => `+${v}% Crit Damage` }, mana0: { name: 'Mana', fmt: v => `+${v} Starting Mana` },
  ls: { name: 'Lifesteal', fmt: v => `${v}% Lifesteal` }, regen: { name: 'Regen', fmt: v => `Regrows ${v}% Health /s` }, dmgPct: { name: 'Damage', fmt: v => `+${v}% Damage` },
  dr: { name: 'Toughness', fmt: v => `-${v}% Damage Taken` }, manaGain: { name: 'Focus', fmt: v => `+${v}% Mana Gain` },
};
// Base types: [id, name, implicit stat, value at ilvl 1, icon]
export const BASES = [
  ['fang', 'Fang', 'adPct', 26, 'i_fang'], ['claw', 'Claw', 'asPct', 22, 'i_claw'], ['hide', 'Hide', 'hpPct', 28, 'i_hide'], ['shell', 'Shell', 'armor', 40, 'i_shell'],
  ['talisman', 'Talisman', 'ward', 40, 'i_talisman'], ['orb', 'Orb', 'ap', 36, 'i_orb'], ['bell', 'Bell', 'mana0', 28, 'i_bell'], ['eye', 'Eye', 'crit', 18, 'i_eye'],
  ['collar', 'Collar', 'ls', 12, 'i_collar'], ['seed', 'Seed', 'regen', 1.6, 'i_seed'],
].map(([id, name, stat, v, icon]) => ({ id, name, stat, v, icon }));
export const BASE = Object.fromEntries(BASES.map(b => [b.id, b]));
// Affixes: [stat, lo, hi, prefix]
export const AFFIXES = [
  ['hpPct', 9, 18, 'Stout'], ['adPct', 9, 18, 'Savage'], ['asPct', 8, 15, 'Swift'], ['ap', 12, 24, 'Wise'], ['armor', 12, 24, 'Plated'], ['ward', 12, 24, 'Warded'],
  ['crit', 6, 12, 'Keen'], ['critDmg', 15, 30, 'Cruel'], ['mana0', 9, 18, 'Eager'], ['ls', 4, 9, 'Thirsting'], ['regen', 0.6, 1.2, 'Mossy'], ['dmgPct', 6, 12, 'Furious'],
  ['dr', 4, 9, 'Stoic'], ['manaGain', 12, 24, 'Lucid'],
].map(([k, lo, hi, prefix]) => ({ k, lo, hi, prefix }));
const RARE_A = ['Grim', 'Dawn', 'Storm', 'Hollow', 'Wild', 'Ember', 'Moon', 'Thorn', 'Star', 'Dusk', 'Iron', 'Rime', 'Mist', 'Gloom', 'Sun', 'Tide'];
const RARE_B = ['Howl', 'Song', 'Bite', 'Whisper', 'Roar', 'Pulse', 'Verse', 'Hymn', 'Call', 'Chord', 'Refrain', 'Knell', 'Chant', 'Beat', 'Drone', 'Trill'];
const MATS = ['Worn', 'Wild', 'Honed', 'Carved', 'Gilded', 'Astral', 'Primal', 'Mythic', 'Eternal'];

// Legendary powers. Emblems (one per element and class) are added below.
export const POWERS = {
  echo: { name: "Mimic's Tongue", d: 'Its ability is used a second time at half strength.' },
  phoenix: { name: 'Phoenix Plume', d: 'Once per battle, rises again at 40% health.' },
  overture: { name: 'Overture', d: 'Starts every battle with full mana.' },
  splash: { name: 'Tidal Fang', d: 'Attacks splash 35% damage onto foes beside the target.' },
  longarm: { name: 'Far Reach', d: '+2 range.' },
  thorns: { name: 'Thornback', d: 'Returns 30% of attack damage taken to the attacker.' },
  giantslayer: { name: 'Titanbane', d: '+35% damage to foes with more max health.' },
  berserk: { name: 'Rising Tempo', d: 'Each attack grants +4% attack speed, up to 60%.' },
  guardian: { name: 'Shield Oath', d: 'At the start, shields adjacent allies for 25% of its max health.' },
  reaper: { name: 'Reaper\'s Toll', d: 'On a kill: +30 mana and heals 15% health.' },
  frozenheart: { name: "Winter's Grip", d: 'Foes beside it are chilled by 30%.' },
  stormcaller: { name: 'Stormcaller', d: 'Every 4th attack calls lightning for heavy magic damage (more with each star) and a brief stun.' },
  midas: { name: 'Midas Paw', d: 'Kills have a 35% chance to drop 1 gold (up to 3 a battle).' },
  twin: { name: 'Mirror Shard', d: 'Enters battle with a half-strength reflection of itself.' },
  laststand: { name: 'Last Stand', d: 'Below 35% health, takes 45% less damage.' },
};
for (const e of ELEMS) POWERS['em_' + e] = { name: ELEM[e].name + ' Crest', d: `The holder also counts as ${ELEM[e].name}.`, emblem: e };
for (const t of TRIBES) POWERS['em_' + t] = { name: TRIBE[t].name + ' Crest', d: `The holder also joins the ${TRIBE[t].name} tribe.`, emblem: t };
for (const c of CLASSES) POWERS['em_' + c] = { name: CLASS[c].name + ' Crest', d: `The holder also counts as a ${CLASS[c].name}.`, emblem: c };
export const POWER_IDS = Object.keys(POWERS);

const scale = ilvl => 1 + 0.06 * (ilvl - 1);
const round = (k, v) => (k === 'regen' ? Math.round(v * 10) / 10 : Math.max(1, Math.round(v)));
let uidN = 1;
export const newUid = () => 'i' + Date.now().toString(36) + (uidN++).toString(36);

export function rollRarity(r, depth, luck = 0, min = 0) {
  const list = RARITIES.map((x, i) => ({ x, i })).filter(o => o.i >= min && (!o.x.minDepth || depth >= o.x.minDepth));
  const deep = 1 + Math.min(depth, 40) * 0.06;
  return r.weighted(list, o => o.x.w * (1 + luck * o.x.luck) * (o.x.luck >= 1 ? deep : 1)).i;
}
export function makeItem(r, { ilvl = 1, depth = 0, luck = 0, rar = null, min = 0, base = null, pow = null } = {}) {
  ilvl = Math.max(1, Math.round(ilvl));
  const ri = rar == null ? rollRarity(r, depth, luck, min) : rar, R = RARITIES[ri], B = base ? BASE[base] : r.pick(BASES), k = scale(ilvl) * (R.boost || 1);
  const it = { uid: newUid(), base: B.id, rar: ri, ilvl, imp: round(B.stat, B.v * k * r.range(0.9, 1.1)), aff: [], pow: null };
  const pool = AFFIXES.filter(a => a.k !== B.stat), n = r.int(R.aff[0], R.aff[1]), used = [];
  for (let i = 0; i < n; i++) { const a = r.pick(pool.filter(x => !used.includes(x.k))); used.push(a.k); it.aff.push({ k: a.k, v: round(a.k, (a.lo + (a.hi - a.lo) * Math.pow(r(), 0.8)) * k) }); }
  if (R.pow) it.pow = pow || r.pick(POWER_IDS);
  const mat = MATS[Math.min(MATS.length - 1, Math.floor((ilvl - 1) / 4))];
  it.name = it.pow ? POWERS[it.pow].name : ri >= 2 ? `${r.pick(RARE_A)}${r.pick(RARE_B).toLowerCase()} ${B.name}` : ri === 1 ? `${AFFIXES.find(a => a.k === it.aff[0].k).prefix} ${B.name}` : `${mat} ${B.name}`;
  return it;
}
export const itemStats = it => { if (it.st) return { ...it.st }; const o = { [BASE[it.base].stat]: it.imp }; for (const a of it.aff) o[a.k] = (o[a.k] || 0) + a.v; return o; };
export const itemLines = it => it.kind ? forgeLines(it) : [STATS[BASE[it.base].stat].fmt(it.imp), ...it.aff.map(a => STATS[a.k].fmt(a.v)), ...(it.pow ? ['★ ' + POWERS[it.pow].d] : [])];
export const sellValue = it => it.kind ? (it.kind === 'made' ? 5 : PARTS[it.part].rare ? 6 : 2) : RARITIES[it.rar].sell + Math.floor(it.ilvl / 6);
// a rough score for "is this an upgrade" arrows and the auto-equip bot
export const itemScore = it => { if (it.kind) return forgeFit(it, null); let s = it.imp / BASE[it.base].v; for (const a of it.aff) { const A = AFFIXES.find(x => x.k === a.k); s += a.v / ((A.lo + A.hi) / 2) * 0.8; } return s + (it.pow ? 3 : 0); };

// Who an item is for. Every stat serves one of three jobs, and every class does one of them; an item in the wrong
// hands still works, but most of it is wasted (Power on a creature that only bites, armour on one that never gets hit).
export const JOBS = { atk: { name: 'attackers', who: 'Strikers, Stalkers, Rangers' }, cast: { name: 'casters', who: 'Seers, Menders' }, def: { name: 'defenders', who: 'Bulwarks, and whoever stands in front' } };
export const STAT_JOB = { adPct: 'atk', asPct: 'atk', crit: 'atk', critDmg: 'atk', ls: 'atk', dmgPct: 'atk', ap: 'cast', mana0: 'cast', manaGain: 'cast', hpPct: 'def', armor: 'def', ward: 'def', regen: 'def', dr: 'def' };
export const CLASS_JOB = { bulwark: 'def', striker: 'atk', stalker: 'atk', ranger: 'atk', seer: 'cast', mender: 'cast' };
const JOB_W = { atk: { atk: 1, def: 0.45, cast: 0.3 }, cast: { cast: 1, def: 0.45, atk: 0.25 }, def: { def: 1, atk: 0.3, cast: 0.35 } };
export const itemJob = it => (it.kind === 'part' ? PARTS[it.part].job : it.kind === 'made' ? recipeOf(it.parts[0], it.parts[1]).job : STAT_JOB[BASE[it.base].stat]);
export const suits = (it, cls) => { const j = itemJob(it); return j === 'any' || j === CLASS_JOB[cls]; };
// how much of an item a creature of this class can use: the score, with each stat weighed by whether it does that class's job
export const itemFit = (it, cls) => { if (it.kind) return forgeFit(it, cls); const W = JOB_W[CLASS_JOB[cls]]; let s = it.imp / BASE[it.base].v * W[STAT_JOB[BASE[it.base].stat]]; for (const a of it.aff) { const A = AFFIXES.find(x => x.k === a.k); s += a.v / ((A.lo + A.hi) / 2) * 0.8 * W[STAT_JOB[a.k]]; } return s + (it.pow ? 3 : 0); };

// ---------- the forge ----------
// A Fang is always the same Fang, and a Fang and a Claw always make the same Tidal Fang: a team can be planned around
// the items it wants, and the only luck is in which components turn up. A finished item is the sum of its two
// components plus one thing of its own (a power, or a stat neither component has).
export const GEAR = { forge: true };                    // false brings back the ladder above, untouched
export const PARTS = {
  fang: { name: 'Fang', st: { adPct: 18 }, icon: 'i_fang', job: 'atk' },
  claw: { name: 'Claw', st: { asPct: 15 }, icon: 'i_claw', job: 'atk' },
  orb: { name: 'Orb', st: { ap: 22 }, icon: 'i_orb', job: 'cast' },
  bell: { name: 'Bell', st: { mana0: 15 }, icon: 'i_bell', job: 'cast' },
  shell: { name: 'Shell', st: { armor: 22, ward: 22 }, icon: 'i_shell', job: 'def' },
  hide: { name: 'Hide', st: { hpPct: 20 }, icon: 'i_hide', job: 'def' },
  sigil: { name: 'Sigil', st: {}, icon: 'i_sigil', job: 'any', rare: true, d: 'Does nothing alone. Forged with any component it becomes a crest, and its holder gains an element.' },
};
export const PART_IDS = Object.keys(PARTS), COMMON_PARTS = PART_IDS.filter(id => !PARTS[id].rare);
// [a, b, power, the stat it adds when it has no power, name when it has no power, whose job it does]
const RX = [
  ['fang', 'fang', 'giantslayer', null, null, 'atk'], ['fang', 'claw', 'splash', null, null, 'atk'], ['fang', 'orb', null, { crit: 25, critDmg: 40 }, "Predator's Eye", 'atk'],
  ['fang', 'bell', 'reaper', null, null, 'atk'], ['fang', 'shell', null, { ls: 18 }, 'Leech Tooth', 'atk'], ['fang', 'hide', 'laststand', null, null, 'def'],
  ['claw', 'claw', 'berserk', null, null, 'atk'], ['claw', 'orb', 'stormcaller', null, null, 'atk'], ['claw', 'bell', 'longarm', null, null, 'atk'],
  ['claw', 'shell', 'midas', null, null, 'atk'], ['claw', 'hide', null, { manaGain: 30 }, 'Quickened Pulse', 'cast'],
  ['orb', 'orb', null, { dmgPct: 18 }, 'Star Core', 'cast'], ['orb', 'bell', 'echo', null, null, 'cast'], ['orb', 'shell', 'frozenheart', null, null, 'def'], ['orb', 'hide', 'twin', null, null, 'cast'],
  ['bell', 'bell', 'overture', null, null, 'cast'], ['bell', 'shell', 'guardian', null, null, 'def'], ['bell', 'hide', 'phoenix', null, null, 'def'],
  ['shell', 'shell', 'thorns', null, null, 'def'], ['shell', 'hide', null, { dr: 14 }, 'Bedrock Plate', 'def'], ['hide', 'hide', null, { regen: 2.5 }, 'Evergreen Pelt', 'def'],
  // a Sigil turns a component into a crest of the element that component stands for
  ['fang', 'sigil', 'em_fire', null, null, 'any'], ['claw', 'sigil', 'em_volt', null, null, 'any'], ['orb', 'sigil', 'em_arcane', null, null, 'any'], ['bell', 'sigil', 'em_nature', null, null, 'any'],
  ['shell', 'sigil', 'em_steel', null, null, 'any'], ['hide', 'sigil', 'em_frost', null, null, 'any'], ['sigil', 'sigil', 'em_void', null, null, 'any'],
];
const pairKey = (a, b) => (PART_IDS.indexOf(a) <= PART_IDS.indexOf(b) ? a + '+' + b : b + '+' + a);
export const RECIPES = {};
for (const [a, b, pow, st, name, job] of RX) RECIPES[pairKey(a, b)] = { a, b, pow, st, name: name || POWERS[pow].name, job };
export const recipeOf = (a, b) => RECIPES[pairKey(a, b)];
export const makePart = id => ({ uid: newUid(), kind: 'part', part: id, rar: PARTS[id].rare ? 3 : 0, name: PARTS[id].name, st: { ...PARTS[id].st }, pow: null });
export function makeMade(a, b) {
  const R = recipeOf(a, b), st = {};
  for (const src of [PARTS[R.a].st, PARTS[R.b].st, R.st || {}]) for (const k in src) st[k] = (st[k] || 0) + src[k];
  return { uid: newUid(), kind: 'made', parts: [R.a, R.b], rar: 4, name: R.name, st, pow: R.pow };
}
export const isPart = it => !!it && it.kind === 'part';
// what two components would become, without making it
export const fuse = (x, y) => makeMade(x.part, y.part);
function forgeLines(it) {
  const out = Object.keys(it.st).map(k => STATS[k].fmt(it.st[k]));
  if (it.kind === 'part' && PARTS[it.part].d) out.push(PARTS[it.part].d);
  if (it.pow) out.push('★ ' + POWERS[it.pow].d);
  return out;
}
// the one line that tells a finished item from its neighbours: its power, or else the stat only it has
export const itemBrief = it => { if (it.kind !== 'made') return itemLines(it).slice(0, 2).join(' · '); const R = recipeOf(it.parts[0], it.parts[1]); return R.pow ? POWERS[R.pow].d : Object.keys(R.st).map(k => STATS[k].fmt(R.st[k])).join(' · '); };
export const itemIcons = it => (it.kind === 'made' ? it.parts.map(p => PARTS[p].icon) : [it.kind === 'part' ? PARTS[it.part].icon : BASE[it.base].icon]);
// the frame of a forged item's own picture (there is one if art/things/ has it: see gfx/art.js)
export const itemArt = it => (it.kind === 'made' ? `it_${it.parts[0]}_${it.parts[1]}` : null);
export const itemKind = it => (it.kind === 'part' ? (PARTS[it.part].rare ? 'Rare component' : 'Component') : it.kind === 'made' ? `Forged from ${PARTS[it.parts[0]].name} and ${PARTS[it.parts[1]].name}` : `${RARITIES[it.rar].name} ${BASE[it.base].name}`);
// one component's worth of each stat, so that scores add up the same way whatever an item is made of
const REF = { adPct: 18, asPct: 15, ap: 22, mana0: 15, armor: 44, ward: 44, hpPct: 20, crit: 25, critDmg: 40, ls: 18, manaGain: 30, dmgPct: 18, dr: 14, regen: 2.5 };
function forgeFit(it, cls) {
  const W = cls ? JOB_W[CLASS_JOB[cls]] : null, job = itemJob(it); let s = 0;
  for (const k in it.st) s += it.st[k] / REF[k] * (W ? W[STAT_JOB[k]] : 1);
  if (it.pow) s += 1.5 * (W && job !== 'any' ? W[job] : 1);
  return s;
}

// Charms: what you throw at a beaten wild creature to befriend it.
export const CHARMS = [
  { id: 'twine', name: 'Twine Charm', bonus: 0, price: 2, icon: 'charm0' },
  { id: 'silver', name: 'Silver Charm', bonus: 0.25, price: 5, icon: 'charm1' },
  { id: 'star', name: 'Star Charm', bonus: 1, price: 12, icon: 'charm2' },
];
export const CATCH_BASE = [0, 0.92, 0.78, 0.6, 0.42, 0.26];   // by creature cost, with a Twine Charm
