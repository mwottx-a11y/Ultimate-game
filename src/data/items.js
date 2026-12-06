// Gear a creature holds (two slots each), on the ARPG ladder: white, green, blue, purple, gold, red.
// An item is plain data: { uid, base, rar, ilvl, imp, aff: [{k, v}], pow, name }.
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
  thorns: { name: 'Bramble Coat', d: 'Returns 30% of attack damage taken to the attacker.' },
  giantslayer: { name: 'Giant Slayer', d: '+35% damage to foes with more max health.' },
  berserk: { name: 'Rising Tempo', d: 'Each attack grants +4% attack speed, up to 60%.' },
  guardian: { name: "Guardian's Vow", d: 'At the start, shields adjacent allies for 25% of its max health.' },
  reaper: { name: 'Reaper\'s Toll', d: 'On a kill: +30 mana and heals 15% health.' },
  frozenheart: { name: 'Frozen Heart', d: 'Foes beside it are chilled by 30%.' },
  stormcaller: { name: 'Stormcaller', d: 'Every 4th attack calls lightning for heavy magic damage (more with each star) and a brief stun.' },
  midas: { name: 'Midas Paw', d: 'Kills have a 35% chance to drop 1 gold (up to 3 a battle).' },
  twin: { name: 'Mirror Shard', d: 'Enters battle with a half-strength reflection of itself.' },
  laststand: { name: 'Last Stand', d: 'Below 35% health, takes 45% less damage.' },
};
for (const e of ELEMS) POWERS['em_' + e] = { name: ELEM[e].name + ' Crest', d: `The holder also counts as ${ELEM[e].name} (a creature holds 3 traits at most).`, emblem: e };
for (const t of TRIBES) POWERS['em_' + t] = { name: TRIBE[t].name + ' Crest', d: `The holder also joins the ${TRIBE[t].name} tribe (a creature holds 3 traits at most).`, emblem: t };
for (const c of CLASSES) POWERS['em_' + c] = { name: CLASS[c].name + ' Crest', d: `The holder also counts as a ${CLASS[c].name} (a creature holds 3 traits at most).`, emblem: c };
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
export const itemStats = it => { const o = { [BASE[it.base].stat]: it.imp }; for (const a of it.aff) o[a.k] = (o[a.k] || 0) + a.v; return o; };
export const itemLines = it => [STATS[BASE[it.base].stat].fmt(it.imp), ...it.aff.map(a => STATS[a.k].fmt(a.v)), ...(it.pow ? ['★ ' + POWERS[it.pow].d] : [])];
export const sellValue = it => RARITIES[it.rar].sell + Math.floor(it.ilvl / 6);
// a rough score for "is this an upgrade" arrows and the auto-equip bot
export const itemScore = it => { let s = it.imp / BASE[it.base].v; for (const a of it.aff) { const A = AFFIXES.find(x => x.k === a.k); s += a.v / ((A.lo + A.hi) / 2) * 0.8; } return s + (it.pow ? 3 : 0); };

// Who an item is for. Every stat serves one of three jobs, and every class does one of them; an item in the wrong
// hands still works, but most of it is wasted (Power on a creature that only bites, armour on one that never gets hit).
export const JOBS = { atk: { name: 'attackers', who: 'Strikers, Stalkers, Rangers' }, cast: { name: 'casters', who: 'Seers, Menders' }, def: { name: 'defenders', who: 'Bulwarks, and whoever stands in front' } };
export const STAT_JOB = { adPct: 'atk', asPct: 'atk', crit: 'atk', critDmg: 'atk', ls: 'atk', dmgPct: 'atk', ap: 'cast', mana0: 'cast', manaGain: 'cast', hpPct: 'def', armor: 'def', ward: 'def', regen: 'def', dr: 'def' };
export const CLASS_JOB = { bulwark: 'def', striker: 'atk', stalker: 'atk', ranger: 'atk', seer: 'cast', mender: 'cast' };
const JOB_W = { atk: { atk: 1, def: 0.45, cast: 0.3 }, cast: { cast: 1, def: 0.45, atk: 0.25 }, def: { def: 1, atk: 0.3, cast: 0.35 } };
export const itemJob = it => STAT_JOB[BASE[it.base].stat];
export const suits = (it, cls) => itemJob(it) === CLASS_JOB[cls];
// how much of an item a creature of this class can use: the score, with each stat weighed by whether it does that class's job
export const itemFit = (it, cls) => { const W = JOB_W[CLASS_JOB[cls]]; let s = it.imp / BASE[it.base].v * W[STAT_JOB[BASE[it.base].stat]]; for (const a of it.aff) { const A = AFFIXES.find(x => x.k === a.k); s += a.v / ((A.lo + A.hi) / 2) * 0.8 * W[STAT_JOB[a.k]]; } return s + (it.pow ? 3 : 0); };

// Charms: what you throw at a beaten wild creature to befriend it.
export const CHARMS = [
  { id: 'twine', name: 'Twine Charm', bonus: 0, price: 2, icon: 'charm0' },
  { id: 'silver', name: 'Silver Charm', bonus: 0.25, price: 5, icon: 'charm1' },
  { id: 'star', name: 'Star Charm', bonus: 1, price: 12, icon: 'charm2' },
];
export const CATCH_BASE = [0, 0.92, 0.78, 0.6, 0.42, 0.26];   // by creature cost, with a Twine Charm
