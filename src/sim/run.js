// An expedition: everything that happens between the title screen and the summary, as plain data and
// functions over it. No DOM, no rendering: the UI calls in, tools/sim.mjs plays whole runs headlessly.
import { rng, mix32, clamp } from '../rng.js';
import { COLS, ROWS, HALF, ELEMS, ALL_TRAITS, MAX_TRAITS } from '../data/core.js';
import { SPECIES, SPECIES_IDS, getSpecies, anomaly, spName } from '../data/species.js';
import { makeItem, sellValue, itemScore, itemFit, CHARMS, CATCH_BASE, GEAR, PARTS, COMMON_PARTS, RECIPES, recipeOf, makePart, makeMade, isPart, fuse, newUid, CLASS_JOB, POWERS } from '../data/items.js';
import { rollQuirks, RELICS, RELIC_IDS, QUIRKS } from '../data/relics.js';
import { Battle, teamTraits, monTraits } from './battle.js';
import { buildMap, BIOMES, T, walkable, MAP_W } from './zone.js';

export const TUNE = {
  hearts: 5, startGold: 4, startCharms: 5, benchCap: 8, zones: 5,
  // foes come in numbers close to your own: the fight is decided by who they are, what they hold and where they stand
  packN: [[1, 4], [4, 6], [6, 7], [7, 8], [8, 8]],
  rivalN: [3, 4, 6, 7, 7], wardenN: [3, 5, 6, 7, 8],
  // the chance of each rarity (Common .. Mythic), by land: in the wild, among tamers, and for your first partner
  odds: [[70, 25, 5, 0, 0], [45, 35, 17, 3, 0], [28, 32, 28, 10, 2], [18, 25, 32, 19, 6], [10, 18, 32, 28, 12], [5, 12, 28, 32, 23]],
  // and at the camp, by tamer level: what is for sale follows the tamer, not the land. A higher level fields more creatures
  // and is shown rarer ones; a tamer who holds back keeps seeing common ones, which is how a common creature gets its nine.
  campOdds: [[75, 25, 0, 0, 0], [75, 25, 0, 0, 0], [75, 25, 0, 0, 0], [72, 25, 3, 0, 0], [64, 28, 8, 0, 0], [54, 30, 14, 2, 0], [40, 32, 21, 6, 1], [22, 28, 31, 15, 4], [10, 18, 32, 28, 12]],
  monPrice: [0, 3, 5, 8, 12, 18], itemPrice: [4, 7, 12, 20, 36, 60], reroll: 2, xpPrice: 5, xpBuy: 3, healPrice: 6,
  startRank: 2, rankNeed: [0, 0, 4, 10, 22, 36, 52, 70], maxRank: 8, maxTeam: 8,   // tamer level = creatures fielded, as in any auto-battler
  // Stars are earned three of a kind at a time and never found, so foes carry far fewer of them than they once did
  foeStar2: [0.05, 0.22, 0.36, 0.46, 0.5, 0.5], foeStar3: [0, 0, 0.02, 0.05, 0.1, 0.16],
  // The forge hands out components sparingly, and always from the same places: the last rival on the road, the warden,
  // the leader of an alpha pack, the first chest of a land (a pick of three) and one for sale at camp. Wardens of every
  // second land carry a Sigil.
  forge: { partPrice: 8, cachePick: 3, sigilChest: 0.06, sigilEvery: 2, packPart: 0 },
  // A trim on foes' health and damage, by land. Most of the climb is in who the foes are (numbers, stars, rarity, held items);
  // this only evens out what is left, so that a team fielded without thought wins a wild fight about two times in three.
  foeMul: { pack: [0.54, 0.87, 0.87, 0.91, 0.92], rival: [0.68, 1.23, 0.9, 0.85, 0.86], warden: [0.62, 0.76, 0.84, 0.93, 0.74] },
  packDanger: 0.1, rivalDanger: 0.04, wardenDanger: 0.12, // and within a zone: the farther east, the tougher
  deepMul: 0.14, ascMul: 0.05,
  aspect: 0.07, shiny: 0.015, anomalyShare: 0.14,
};
export const hooks = { seen() {}, caught() {} };

let MUID = 1;
const muid = () => 'm' + Date.now().toString(36) + (MUID++).toString(36);
const lootLevel = z => 1 + 3 * z;                      // items have levels; creatures only have stars
const zi = (arr, z) => arr[Math.min(arr.length - 1, z)];

export function makeMon(r, sp, o = {}) {
  return { uid: muid(), sp, star: o.star || 1, quirks: o.quirks || rollQuirks(r, o.quirkLuck || 0), aspect: o.aspect !== undefined ? o.aspect : (r.chance(o.aspectP ?? TUNE.aspect) && getSpecies(sp).traits.length < MAX_TRAITS ? r.pick(ELEMS.filter(e => e !== getSpecies(sp).elem)) : null), shiny: o.shiny !== undefined ? o.shiny : r.chance(TUNE.shiny), gear: [null, null], slot: null };
}

export function newRun({ seed, starter, meta = {}, asc = 0 }) {
  const M = id => meta[id] || 0, r = rng(seed);
  const run = {
    v: 3, seed, asc, zi: 0, n: 0, hearts: TUNE.hearts + M('hearts'), maxHearts: TUNE.hearts + M('hearts'), gold: TUNE.startGold + 2 * M('purse'), rank: TUNE.startRank, xp: Math.min(TUNE.rankNeed[TUNE.startRank] - 1, M('mentor')),
    party: [], bag: [], charms: { twine: TUNE.startCharms + 2 * M('pouch'), silver: M('cellar'), star: 0 }, relics: [], meta: { voice: M('voice'), luck: M('luck'), bench: M('bench'), bank: M('bank') },
    order: ['meadow', ...r.shuffle(['ember', 'tundra', 'mesa']), 'hollow'], z: null, over: false, won: false,
    stats: { battles: 0, wins: 0, caught: 0, merges: 0, gold: 0, zones: 0, loot: 0, best: 0, newSpecies: 0 },
  };
  if (!starter) starter = starterOf(seed, M('scout'));
  const s = makeMon(r, starter, { aspect: null, shiny: false, quirkLuck: M('pedigree') ? 1 : 0 }); s.slot = [(COLS - 1) >> 1, HALF]; run.party.push(s); hooks.caught(starter, 1);
  if (M('heirloom')) run.relics.push(r.pick(RELIC_IDS.filter(id => id !== 'heartstone')));
  genZone(run);
  return run;
}
// Nobody chooses their first partner: it is whatever the first land would have offered, at that land's odds
// (`omen` draws it as if that many lands further on). The seed alone decides, so it can be shown before setting out.
export function starterOf(seed, omen = 0) { const r = rng(mix32(seed, 0x57a7)), cost = r.weighted([1, 2, 3, 4, 5], c => zi(TUNE.odds, omen)[c - 1]); return r.pick(SPECIES_IDS.filter(id => SPECIES[id].cost === cost)); }
const R = run => rng(mix32(run.seed, ++run.n));          // a fresh stream for each decision, so saves stay in step

// ---------- zones ----------
const mapCache = new Map();
export function mapOf(run) { const s = run.z.seed; if (!mapCache.has(s)) { if (mapCache.size > 3) mapCache.clear(); mapCache.set(s, buildMap(s)); } return mapCache.get(s); }
export const biomeOf = run => BIOMES[run.z.biome];
export const oddsOf = run => zi(TUNE.odds, run.zi);          // this land's rarity odds, in percent: the grass and the tamers
export const campOdds = (run, rank = run.rank) => zi(TUNE.campOdds, rank);   // the camp's, which go by the tamer's level
export const depthOf = run => run.zi;

function speciesPool(run, r, odds, biome) {
  const cost = r.weighted([1, 2, 3, 4, 5], c => odds[c - 1]), z = run.z;
  if (z && z.anoms.length && r.chance(TUNE.anomalyShare)) { const a = z.anoms.filter(id => getSpecies(id).cost <= cost + 1); if (a.length) return r.pick(a); }
  const ids = SPECIES_IDS.filter(id => SPECIES[id].cost === cost);
  return r.weighted(ids, id => (biome && biome.elems.includes(SPECIES[id].elem) ? 3.2 : 1));
}
function foeStar(run, r) { const z = run.zi, a = r(); return a < zi(TUNE.foeStar3, z) ? 3 : a < zi(TUNE.foeStar3, z) + zi(TUNE.foeStar2, z) ? 2 : 1; }

export function genZone(run) {
  const zi_ = run.zi, r = R(run), seed = mix32(run.seed, 7919 * (zi_ + 1)), deep = zi_ >= TUNE.zones;
  const biome = deep ? r.pick(Object.keys(BIOMES)) : run.order[zi_];
  const z = run.z = { seed, biome, ents: [], px: 0, py: 0, anoms: [], meter: r.weighted([[4, 4], [3, 4], [6, 8], [5, 4]], m => (zi_ === 0 ? (m[0] === 4 ? 1 : 0) : m[0] === 4 ? 5 : m[0] === 5 ? 1 : 2)), shop: null, clear: false, songSeed: mix32(seed, 99) };
  const B = BIOMES[biome], map = mapOf(run), nAnom = (zi_ === 0 ? 1 : 2) + (run.relics.includes('compass') ? 1 : 0) + (deep ? 1 : 0);
  for (let k = 0; k < nAnom; k++) z.anoms.push(anomaly(mix32(seed, 31 + k), { elem: r.chance(0.6) ? r.pick(B.elems) : undefined, cost: r.weighted([1, 2, 3, 4, 5], c => zi(TUNE.odds, zi_)[c - 1] + (c <= 3 ? 8 : 0)) }).id);
  z.px = map.start.x; z.py = map.start.y;
  let id = 1; const ent = (kind, x, y, data) => { const e = { id: id++, kind, x, y, done: false, ...data }; z.ents.push(e); return e; };
  const free = (x, y) => walkable(map.t[y * map.w + x]) && !z.ents.some(e => Math.abs(e.x - x) < 2 && Math.abs(e.y - y) < 2);
  const spotIn = (room, wantPath) => { for (let k = 0; k < 60; k++) { const a = r() * 6.28, d = r.range(0.2, 0.85) * room.rad, x = Math.round(room.x + Math.cos(a) * d), y = Math.round(room.y + Math.sin(a) * d); const tt = map.t[y * map.w + x]; if (free(x, y) && (wantPath || tt !== T.PATH)) return { x, y }; } return { x: room.x + 1, y: room.y }; };
  // camp beside the trailhead, the warden at the far end
  ent('camp', map.main[0].x, map.main[0].y - 2, {});
  ent('warden', map.gate.x, map.gate.y, { mons: null, danger: TUNE.wardenDanger });
  // side glades: shrine in one, chests in the others
  const sides = r.shuffle(map.side), nChest = Math.max(1, sides.length - 1) + (run.relics.includes('compass') ? 1 : 0);
  sides.forEach((s, i) => { const p = spotIn(s, false); if (i === 0) ent('shrine', p.x, p.y, { boons: null }); else ent('chest', p.x, p.y, { cache: i === 1 }); });      // the forge: one chest in each land holds components
  for (let k = sides.length - 1; k < nChest; k++) { const p = spotIn(map.main[r.int(1, 3)], false); ent('chest', p.x, p.y, {}); }
  // rivals on the road between clearings (the first stretch is free)
  const names = r.shuffle(RIVAL_NAMES);
  map.corridors.forEach((c, i) => { if (i === 0 || !c.cells.length) return; const p = c.cells[Math.floor(c.cells.length / 2)]; ent('rival', p.x, p.y, { name: names[i], look: r.int(0, 5), theme: r.chance(0.6) ? r.pick(B.elems) : r.pick(ALL_TRAITS), tier: i, danger: TUNE.rivalDanger * (i - 1), line: r.pick(RIVAL_LINES) }); });
  // wild packs in the tall grass, nearest the trailhead first: they grow as you go
  const patches = map.patches.slice().sort((a, b) => a.x - b.x), nP = patches.length, [lo, hi] = zi(TUNE.packN, zi_);
  patches.forEach((p, i) => {
    const f = nP > 1 ? i / (nP - 1) : 0, n = Math.round(lo + (hi - lo) * f), alpha = !p.room?.main && r.chance(0.5) && zi_ > 0, mons = [], lead = speciesPool(run, r, zi(TUNE.odds, zi_), B);
    for (let k = 0; k < n + (alpha ? 1 : 0); k++) { const sp = k === 0 || r.chance(0.3) ? lead : speciesPool(run, r, zi(TUNE.odds, zi_), B); mons.push(makeMon(r, sp, { star: k === 0 && alpha ? Math.max(2, foeStar(run, r)) : zi_ === 0 ? 1 : foeStar(run, r), aspectP: alpha && k === 0 ? 0.6 : TUNE.aspect + 0.01 * zi_ })); }
    // wild creatures pick things up. What a pack holds it fights with, and the best of it may be the prize for beating them
    const prize = r.chance(alpha ? 1 : GEAR.forge ? TUNE.forge.packPart : 0.38); arm(run, r, mons, Math.min(mons.length, Math.max(prize ? 1 : 0, 2 * zi_ + (alpha ? 1 : 0))), { wild: true, min: alpha ? 2 : 0, kind: 'pack', prize });
    ent('pack', p.x, p.y, { mons, alpha, prize, danger: TUNE.packDanger * f + (alpha ? 0.04 : 0), rad: p.rad, hx: p.x, hy: p.y });
  });
  { const rv = z.ents.filter(e => e.kind === 'rival'); if (rv.length) rv.reduce((a, b) => (b.tier > a.tier ? b : a)).prize = true; }      // the forge: the last rival on the road carries the prize
  z.total = z.ents.filter(e => e.kind === 'pack' || e.kind === 'rival').length;
  return z;
}
const RIVAL_NAMES = ['Drifter Ana', 'Scholar Brix', 'Twin Cato', 'Ranger Dell', 'Old Esme', 'Lookout Finn', 'Tinker Gwen', 'Hermit Holt', 'Courier Ives', 'Captain Juno', 'Stray Kit', 'Bard Lyle'];
const RIVAL_LINES = ['"You look like you could use a lesson."', '"Nobody passes without a song."', '"My kin have been restless all day."', '"Hold there. Show me what you have tamed."', '"The warden pays me to test wanderers."', '"Careful. Mine bite on the off-beat."'];
const WARDENS = {
  meadow: { name: 'Warden Thessaly', boss: 'sproutle', line: '"The wood remembers every footstep. Let it judge yours."' },
  ember: { name: 'Warden Kael', boss: 'magmite', line: '"Everything that enters the Reach is tempered, or it is ash."' },
  tundra: { name: 'Warden Isolde', boss: 'icecub', line: '"Quiet, now. The snow is listening."' },
  mesa: { name: 'Warden Rook', boss: 'cogling', line: '"Lightning never asks twice. Neither do I."' },
  hollow: { name: 'The Maestro', boss: 'riftling', line: '"Every chorus ends. I am the silence after yours."' },
};
export const wardenOf = run => WARDENS[run.z.biome];
export const wardenStar = z => (z === 0 ? 1 : 2);      // the warden's own creature. Nobody is handed three stars, wardens included: theirs is a two-star, and a boss besides

// ---------- teams ----------
// Tamer level N fields N creatures, eight at most. That is the whole rule.
export const teamCap = run => Math.min(TUNE.maxTeam, run.rank + (run.relics.includes('bigtent') ? 1 : 0));
export const benchCap = run => TUNE.benchCap + run.meta.bench;
export const fielded = run => run.party.filter(m => m.slot);
export const benched = run => run.party.filter(m => !m.slot);
export const traitsOf = run => teamTraits(fielded(run), run.relics);
export const monPower = m => { const sp = getSpecies(m.sp); return [0, 1, 1.25, 1.6, 2.1, 2.8][sp.cost] * [0, 1, 1.9, 4.4][m.star] * (1 + 0.06 * (m.gear || []).filter(Boolean).reduce((a, i) => a + itemScore(i), 0)); };

// How a team spreads across its rows. Yours gathers in the middle (AUTO); foes may mass on a flank, split in two or string out,
// and where they stand decides who meets whom.
export const SHAPES = { center: [3, 2, 4, 1, 5, 0, 6], left: [0, 1, 2, 3, 4, 5, 6], right: [6, 5, 4, 3, 2, 1, 0], split: [0, 6, 1, 5, 2, 4, 3], wide: [3, 0, 6, 1, 5, 2, 4] };
// rows[0] is the front. Put tanks in front, shooters behind.
function formation(mons, rows, shape = 'center') {
  const COL_ORDER = SHAPES[shape] || SHAPES.center;
  const want = m => { const c = getSpecies(m.sp).cls; return c === 'bulwark' || c === 'striker' ? 0 : c === 'stalker' || c === 'mender' ? 1 : 2; };
  const used = new Set(), out = [];
  for (const m of mons.slice().sort((a, b) => want(a) - want(b))) {
    let placed = false;
    for (const ri of [want(m), 1, 0, 2]) { for (const c of COL_ORDER) { const k = rows[ri] * COLS + c; if (!used.has(k)) { used.add(k); out.push({ mon: m, c, r: rows[ri] }); placed = true; break; } } if (placed) break; }
  }
  return out;
}
export const formationOf = mons => formation(mons, [HALF, HALF + 1, HALF + 2]);
// field the strongest creatures that fit, in sensible rows (the AUTO button, and the bot)
export function autoPlace(run) {
  // greedy: the strongest first, then whoever adds the most once shared traits are counted (a twin of someone
  // already fielded adds no trait, so it is worth less)
  const cap = teamCap(run), pick = [], count = {}, pool = run.party.slice().sort((a, b) => monPower(b) - monPower(a));
  while (pick.length < cap && pool.length) {
    let best = 0, bv = -1;
    pool.forEach((m, i) => { const twin = pick.some(p => p.sp === m.sp), v = monPower(m) * (twin ? 0.85 : 1 + 0.16 * monTraits(m).filter(t => count[t]).length); if (v > bv) { bv = v; best = i; } });
    const m = pool.splice(best, 1)[0]; if (!pick.some(p => p.sp === m.sp)) for (const t of monTraits(m)) count[t] = (count[t] || 0) + 1; pick.push(m);
  }
  for (const m of run.party) m.slot = null;
  for (const p of formation(pick, [HALF, HALF + 1, HALF + 2])) p.mon.slot = [p.c, p.r];
}
export function foeTeam(run, e) {
  const r = rng(mix32(run.z.seed, e.id * 131)), z = run.zi, B = biomeOf(run);
  const shape = z === 0 && e.kind === 'pack' ? 'center' : rng(mix32(run.z.seed, e.id * 977)).pick(e.kind === 'pack' ? ['center', 'center', 'left', 'right', 'wide'] : ['center', 'left', 'right', 'split', 'wide']);
  if (e.kind === 'pack') return formation(e.mons, [HALF - 1, HALF - 2, HALF - 3], shape);
  if (!e.mons) {
    const odds = zi(TUNE.odds, z + 1), mons = [];                // tamers are a land ahead of the wilds
    if (e.kind === 'rival') {
      const n = Math.max(2, zi(TUNE.rivalN, z) - (e.tier <= 1 ? 1 : 0)), themed = SPECIES_IDS.filter(id => SPECIES[id].traits.includes(e.theme));
      for (let k = 0; k < n; k++) { const cost = r.weighted([1, 2, 3, 4, 5], c => odds[c - 1]); const pool = themed.filter(id => SPECIES[id].cost <= cost && !mons.some(m => m.sp === id)); const sp = pool.length && r.chance(0.75) ? r.weighted(pool, id => SPECIES[id].cost) : speciesPool(run, r, odds, B); mons.push(makeMon(r, sp, { star: foeStar(run, r), aspectP: 0.05, shiny: false })); }
    } else {
      const W = wardenOf(run), n = zi(TUNE.wardenN, z), el = getSpecies(W.boss).elem, pool = SPECIES_IDS.filter(id => B.elems.includes(SPECIES[id].elem) && id !== W.boss);
      mons.push(makeMon(r, W.boss, { star: wardenStar(z), aspect: z >= 2 ? r.pick(B.elems.filter(x => x !== el).concat(z >= 4 ? ['fire'] : [])) : null, shiny: false, quirks: ['hardy'] })); mons[0].boss = true;
      for (let k = 1; k < n; k++) { const cost = r.weighted([1, 2, 3, 4, 5], c => odds[c - 1]); const p = pool.filter(id => SPECIES[id].cost <= Math.max(2, cost) && !mons.some(m => m.sp === id)); mons.push(makeMon(r, p.length ? r.weighted(p, id => SPECIES[id].cost) : speciesPool(run, r, odds, B), { star: foeStar(run, r), aspectP: 0.1, shiny: false })); }
    }
    arm(run, r, mons, e.kind === 'warden' ? 3 * z + 2 : 3 * z + 1, { kind: e.kind, prize: e.kind === 'warden' || !!e.prize });
    e.mons = mons;
  }
  return formation(e.mons, [HALF - 1, HALF - 2, HALF - 3], shape).map(p => ({ ...p, boss: !!p.mon.boss }));
}
// Rivals and wardens hand their best creatures held items, each of a kind that suits its holder. The first is the prize for beating them.
const SUITS = { bulwark: ['hide', 'shell', 'talisman'], striker: ['fang', 'collar', 'hide'], stalker: ['fang', 'eye', 'claw'], seer: ['orb', 'bell'], ranger: ['claw', 'fang', 'eye'], mender: ['orb', 'bell', 'seed'] };
function arm(run, r, mons, n, o = {}) {
  const order = mons.slice().sort((a, b) => monPower(b) - monPower(a));
  if (GEAR.forge) return armForge(run, r, order, o);
  for (let k = 0; k < n; k++) {
    const m = order[o.wild ? k : k >> 1]; if (!m) break;         // tamers stack their best; wild packs hold one each
    m.gear[o.wild ? 0 : k & 1] = makeItem(r, { ilvl: lootLevel(run.zi) + (k === 0 && o.min ? 1 : 0), depth: run.zi, luck: lootLuck(run) + (o.wild ? 0 : 0.5), min: k === 0 ? o.min ?? 1 : o.wild ? 0 : 1, base: o.wild ? null : r.pick(SUITS[getSpecies(m.sp).cls]) });
  }
}
// The forge: tamers hold finished items that suit their holders, one more with each land, stacked on their best; wild
// creatures hold the odd loose component. The prize, when there is one, is a loose component in plain sight.
function armForge(run, r, order, o) {
  const z = run.zi, made = o.kind === 'warden' ? z + 1 : o.kind === 'rival' ? z : 0, loose = o.kind === 'pack' ? Math.min(order.length - 1, z) : 0;
  const forJob = cls => Object.values(RECIPES).filter(R => R.job === CLASS_JOB[cls] && R.pow !== 'midas');
  for (let k = 0; k < made; k++) { const m = order[k >> 1]; if (!m) break; const R = r.pick(forJob(getSpecies(m.sp).cls)); m.gear[k & 1] = makeMade(R.a, R.b); }
  const free = order.filter(m => m.gear.includes(null) && !m.gear.some(isPart)), part = m => r.pick(COMMON_PARTS.filter(id => PARTS[id].job === CLASS_JOB[getSpecies(m.sp).cls]));
  if (o.prize && free.length) { const m = free.shift(), it = makePart(o.kind === 'pack' ? r.pick(COMMON_PARTS) : part(m)); it.prize = true; m.gear[m.gear.indexOf(null)] = it; }
  for (let k = 0; k < loose && free.length; k++) { const m = free.shift(); m.gear[m.gear.indexOf(null)] = makePart(part(m)); }
}
const forgePrize = e => { for (const m of e.mons || []) for (const it of m.gear || []) if (it && it.prize) return it; return null; };
export const prizeOf = e => { if (GEAR.forge) return e.prize === false ? null : forgePrize(e); let best = null; for (const m of e.mons || []) for (const it of m.gear || []) if (it && (!best || it.rar > best.rar)) best = it; return best; };
// What a tamer should know before placing: the handful of things this foe will do that depend on where you stand.
export function intel(foes) {
  const mons = foes.map(f => f.mon), sps = mons.map(m => getSpecies(m.sp)), tr = teamTraits(mons, []), out = [], seen = new Set();
  const say = (key, text) => { if (!seen.has(key)) { seen.add(key); out.push(text); } }, nm = i => spName(sps[i], mons[i].star);
  if (tr.stalker && tr.stalker.tier >= 0) say('stalk', `${mons.filter(m => monTraits(m).includes('stalker')).length} Stalkers leap to your back row`);
  sps.forEach((s, i) => { if (s.ab.t === 'leap') say('leap', `${nm(i)} pounces on your weakest`); });
  sps.forEach((s, i) => { if (s.ab.t === 'meteor') say('meteor', `${nm(i)}'s meteor finds a cluster`); });
  sps.forEach((s, i) => { if (s.ab.t === 'line') say('line', `${nm(i)} pierces a whole line`); });
  sps.forEach((s, i) => { if (s.ab.t === 'nova' && s.ab.r >= 9) say('all', `${nm(i)} strikes everyone at once`); });
  sps.forEach((s, i) => { if (s.ab.t === 'blast' || s.ab.t === 'curse' || (s.ab.t === 'strike' && s.ab.r)) say('area', `${nm(i)} also hits neighbours`); });
  if (tr.titan && tr.titan.tier >= 0) say('cleave', 'Titans cleave neighbours');
  sps.forEach((s, i) => { if (s.ab.t === 'slam' || (s.ab.t === 'nova' && s.ab.r < 9)) say('slam', `${nm(i)} stuns all beside it`); });
  sps.forEach((s, i) => { if (s.ab.t === 'taunt') say('taunt', `${nm(i)} taunts whoever is near`); });
  sps.forEach((s, i) => { if (s.ab.t === 'heal' || s.ab.t === 'ward') say('mend', `${nm(i)} mends: mark it first`); });
  return out;
}
// Where the Stalkers of both sides will land when the fight opens (the same rule sim/battle.js applies): the far back row,
// in the nearest free cell to their own column.
export function leapPlan(mine, foes, relics = []) {
  const grid = new Set(), key = (c, r) => r * COLS + c, out = [], teams = [mine, foes];
  for (const t of teams) for (const p of t) grid.add(key(p.c, p.r));
  teams.forEach((t, team) => { const tr = teamTraits(t.map(p => p.mon), team === 0 ? relics : []); if (!tr.stalker || tr.stalker.tier < 0) return;
    for (const p of t) { if (!monTraits(p.mon).includes('stalker')) continue; const rows = team === 0 ? [0, 1, 2] : [ROWS - 1, ROWS - 2, ROWS - 3]; let best = null, bd = 99;
      for (const rr of rows) { for (let cc = 0; cc < COLS; cc++) if (!grid.has(key(cc, rr))) { const d = Math.abs(cc - p.c); if (d < bd) { bd = d; best = [cc, rr]; } } if (best) break; }
      if (best) { grid.delete(key(p.c, p.r)); grid.add(key(best[0], best[1])); out.push({ team, c: best[0], r: best[1], from: [p.c, p.r] }); } } });
  return out;
}
export const playerTeam = run => fielded(run).map(m => ({ mon: m, c: m.slot[0], r: m.slot[1] }));
export function foeMul(run, e) { const z = run.zi, k = zi(TUNE.foeMul[(e && e.kind) || 'pack'] || TUNE.foeMul.pack, z) * (1 + TUNE.deepMul * Math.max(0, z - TUNE.zones + 1)) * (1 + TUNE.ascMul * run.asc) * (1 + ((e && e.danger) || 0)); return { hp: k, ad: k }; }
// the strongest creature left on the bench: the one an Understudy sends in
export const reserveOf = run => benched(run).slice().sort((a, b) => monPower(b) - monPower(a))[0] || null;
export function makeBattle(run, e) {
  const mine = playerTeam(run), els = new Set(mine.map(p => getSpecies(p.mon.sp).elem));
  for (const p of foeTeam(run, e)) hooks.seen(p.mon.sp, p.mon.star);
  return new Battle([mine, foeTeam(run, e)], { seed: mix32(run.seed, 1000 + run.stats.battles * 17 + e.id), relics: run.relics, foeMul: foeMul(run, e), pure: mine.length >= 3 && els.size === 1, reserve: reserveOf(run) });
}

// ---------- after a battle ----------
export const interestOf = run => Math.min(3 + (run.relics.includes('piggy') ? 2 : 0) + run.meta.bank, Math.floor(run.gold / 10));
export function tamerXp(run, v) { let up = 0; if (run.rank >= TUNE.maxRank) return 0; run.xp += v; while (run.rank < TUNE.maxRank && run.xp >= TUNE.rankNeed[run.rank]) { run.xp -= TUNE.rankNeed[run.rank]; run.rank++; up++; } if (run.rank >= TUNE.maxRank) run.xp = 0; return up; }
export const lootLuck = run => 0.25 * run.meta.luck + (run.relics.includes('clover') ? 1.2 : 0);
// the forge's drop: one of the six components, each as likely as the next
export function rollPart(run, r, id) { run.stats.loot++; return makePart(id || r.pick(COMMON_PARTS)); }
const won = (run, it) => { const c = { ...it, uid: newUid() }; delete c.prize; run.stats.loot++; if (!GEAR.forge) run.stats.best = Math.max(run.stats.best, c.rar); return c; };
export function rollLoot(run, r, o = {}) { const it = makeItem(r, { ilvl: lootLevel(run.zi) + (o.plus || 0), depth: run.zi, luck: lootLuck(run), min: o.min || 0, rar: o.rar }); run.stats.loot++; run.stats.best = Math.max(run.stats.best, it.rar); return it; }

export function afterBattle(run, e, sum) {
  const r = R(run), win = sum.winner === 0, res = { win, kind: e.kind, gold: 0, interest: 0, xp: 0, rankUp: 0, loot: [], catchables: [], relics: null, heartsLost: 0, coins: sum.gold, charms: 0 };
  run.stats.battles++; run.wild = null;
  if (!win) { res.heartsLost = e.kind === 'warden' ? 2 : 1; run.hearts = Math.max(0, run.hearts - res.heartsLost); if (run.hearts <= 0) run.over = true; restock(run); return res; }
  run.stats.wins++; e.done = true;
  const boss = e.kind === 'warden', rival = e.kind === 'rival';
  res.interest = interestOf(run);
  res.gold = (boss ? 10 : rival ? 5 : 2 + (e.alpha ? 2 : 0)) + sum.gold + ((boss || rival) && run.relics.includes('bounty') ? 2 : 0);
  run.gold += res.gold + res.interest; run.stats.gold += res.gold + res.interest;
  res.xp = (boss ? 5 : rival ? 3 : 2) + (run.relics.includes('scholar') ? 1 : 0); res.rankUp = tamerXp(run, res.xp);
  restock(run);
  if (boss) { const prize = prizeOf(e); if (prize) res.loot.push(won(run, prize)); if (!GEAR.forge) res.loot.push(rollLoot(run, r, { min: 2, plus: 2 })); else if ((run.zi + 1) % TUNE.forge.sigilEvery === 0) res.loot.push(rollPart(run, r, 'sigil')); res.relics = r.shuffle(RELIC_IDS.filter(id => !run.relics.includes(id))).slice(0, 3); run.owed = res.relics; run.hearts = Math.min(run.maxHearts, run.hearts + 1); run.z.clear = true; run.stats.zones++; if (run.zi >= TUNE.zones - 1) run.won = true; }
  else if (rival) { const prize = prizeOf(e); if (prize) res.loot.push(won(run, prize)); else if (!GEAR.forge) res.loot.push(rollLoot(run, r, { min: 1 })); if (r.chance(0.5)) { run.charms.twine++; res.charms = 1; } }
  else {
    const prize = e.prize && prizeOf(e); if (prize) res.loot.push(won(run, prize)); else if (!GEAR.forge && e.prize === undefined && r.chance(e.alpha ? 1 : 0.38)) res.loot.push(rollLoot(run, r, { min: e.alpha ? 2 : 0 }));
    // Whoever stays behind can be befriended, but only ever as it was born: a wild two-star joins you with one star and
    // nothing in its paws. Stars are earned three of a kind at a time.
    const seen = new Set(); for (const m of e.mons) { const k = m.sp + (m.aspect || '') + (m.shiny ? 's' : ''); if (!seen.has(k)) { seen.add(k); res.catchables.push({ ...m, star: 1, gear: [null, null], boss: undefined }); } }
  }
  for (const it of res.loot) run.bag.push(it);
  // those who stayed behind: kept on the run until the befriending is settled, so it survives the game being closed
  run.wild = res.catchables.length ? { cands: res.catchables.slice(0, 8).map(mon => ({ mon, tries: 0, gone: false, got: false })), left: run.relics.includes('duet') ? 2 : 1 } : null;
  return res;
}
export function takeRelic(run, id) { run.owed = null; run.relics.push(id); if (id === 'heartstone') { run.maxHearts += 2; run.hearts = Math.min(run.maxHearts, run.hearts + 2); } }

// ---------- befriending and merging ----------
export function catchChance(run, mon, charmId, tries = 0) {
  const sp = getSpecies(mon.sp), ch = CHARMS.find(c => c.id === charmId);
  return clamp(CATCH_BASE[sp.cost] + ch.bonus + 0.05 * run.meta.voice + (run.relics.includes('whistle') ? 0.2 : 0) + 0.15 * tries, 0.05, 1);
}
export const partyFull = run => run.party.length >= teamCap(run) + benchCap(run);
// would adding this creature complete a merge (and so free two places)?
export const wouldMerge = (run, mon) => mon.star < 3 && run.party.filter(m => m.sp === mon.sp && m.star === mon.star).length >= 2;
export function tryCatch(run, mon, charmId, tries = 0) {
  if (run.charms[charmId] <= 0) return null;
  run.charms[charmId]--;
  const ok = R(run)() < catchChance(run, mon, charmId, tries);
  if (!ok) return { ok };
  const m = { ...mon, uid: muid(), star: 1, gear: [null, null], slot: null }; delete m.boss;
  if (run.relics.includes('nursery')) { if (!GEAR.forge) m.gear[0] = rollLoot(run, R(run), {}); else if (!run.z.nursed) { run.z.nursed = true; m.gear[0] = rollPart(run, R(run)); } }      // a keepsake from the nursery
  run.stats.caught++;
  return { ok, mon: m, merges: addMon(run, m) };
}
export function addMon(run, m) {
  run.party.push(m); hooks.caught(m.sp, m.star);
  const merges = [];
  for (let again = true; again;) {
    again = false; const groups = {};
    for (const x of run.party) if (x.star < 3) (groups[x.sp + ':' + x.star] || (groups[x.sp + ':' + x.star] = [])).push(x);
    for (const k in groups) if (groups[k].length >= 3) {
      const three = groups[k].sort((a, b) => (b.slot ? 1 : 0) - (a.slot ? 1 : 0) ).slice(0, 3), keep = three[0];
      keep.star++; keep.aspect = keep.aspect || three[1].aspect || three[2].aspect; keep.shiny = three.some(x => x.shiny);
      const qs = [...new Set(three.flatMap(x => x.quirks))]; keep.quirks = [...new Set([...keep.quirks, ...qs.filter(q => QUIRKS[q].rare)])].slice(0, 2); if (keep.quirks.length < 2 && qs.length > keep.quirks.length && keep.star === 3) keep.quirks.push(qs.find(q => !keep.quirks.includes(q)));
      for (const x of three.slice(1)) { for (const it of x.gear) if (it) { const fi = keep.gear.indexOf(null); if (fi >= 0 && !(isPart(it) && keep.gear.some(isPart))) keep.gear[fi] = it; else run.bag.push(it); } run.party.splice(run.party.indexOf(x), 1); }      // (two loose components are never left on one creature: that would forge them unasked)
      merges.push({ uid: keep.uid, sp: keep.sp, star: keep.star }); hooks.caught(keep.sp, keep.star); run.stats.merges++; again = true; break;
    }
  }
  return merges;
}
export function release(run, uid) { const i = run.party.findIndex(m => m.uid === uid); if (i < 0 || run.party.length <= 1) return 0; const m = run.party[i]; for (const it of m.gear) if (it) run.bag.push(it); run.party.splice(i, 1); const v = monValue(m); run.gold += v; return v; }
export const monValue = m => Math.max(1, Math.floor(TUNE.monPrice[getSpecies(m.sp).cost] * [0, 1, 3, 9][m.star] * 0.6));

// ---------- gear ----------
// The forge's one rule: a creature never holds two loose components. Hand it a second and the two become the item
// they make, for good. fuseOn says which one it would meet (the UI shows the result before anything is done).
export const fuseOn = (m, it) => (isPart(it) ? m.gear.find(isPart) || null : null);
export function equip(run, monUid, itemUid, slot) {
  const m = run.party.find(x => x.uid === monUid), i = run.bag.findIndex(x => x.uid === itemUid); if (!m || i < 0) return false;
  const lone = fuseOn(m, run.bag[i]); if (lone) { m.gear[m.gear.indexOf(lone)] = fuse(lone, run.bag[i]); run.bag.splice(i, 1); run.stats.forged = (run.stats.forged || 0) + 1; return true; }
  if (slot == null) { slot = m.gear.indexOf(null); if (slot < 0) slot = 0; }
  const old = m.gear[slot]; m.gear[slot] = run.bag[i]; run.bag.splice(i, 1); if (old) run.bag.push(old); return true;
}
export function unequip(run, monUid, slot) { const m = run.party.find(x => x.uid === monUid); if (!m || !m.gear[slot]) return; run.bag.push(m.gear[slot]); m.gear[slot] = null; }
// forge two loose components straight from the bag
export function combine(run, uidA, uidB) {
  const a = run.bag.find(x => x.uid === uidA), b = run.bag.find(x => x.uid === uidB); if (!isPart(a) || !isPart(b) || a === b) return null;
  const it = fuse(a, b); run.bag = run.bag.filter(x => x !== a && x !== b); run.bag.push(it); run.stats.forged = (run.stats.forged || 0) + 1; return it;
}
export function sellItem(run, itemUid) { const i = run.bag.findIndex(x => x.uid === itemUid); if (i < 0) return 0; const v = sellValue(run.bag[i]); run.bag.splice(i, 1); run.gold += v; return v; }
// hand every creature on the field the best gear in the bag (the bot, and the EQUIP BEST button)
export function autoEquip(run) {
  if (GEAR.forge) return handOut(run);
  const all = [...run.bag]; for (const m of run.party) for (let s = 0; s < 2; s++) if (m.gear[s]) { all.push(m.gear[s]); m.gear[s] = null; }
  const order = run.party.slice().sort((a, b) => (b.slot ? 1 : 0) - (a.slot ? 1 : 0) || monPower(b) - monPower(a));
  // the strongest choose first, and each takes what suits its class best
  for (let s = 0; s < 2; s++) for (const m of order) { if (!all.length) break; const cls = getSpecies(m.sp).cls; let bi = 0, bv = -1; all.forEach((it, i) => { const v = itemFit(it, cls); if (v > bv) { bv = v; bi = i; } }); m.gear[s] = all.splice(bi, 1)[0]; }
  run.bag = all;
}

// A crest is wasted on a creature that already counts for its trait, whether that is its own, an aspect's or another crest's.
const wasted = (m, it) => !!(it.pow && POWERS[it.pow].emblem) && monTraits(m).includes(POWERS[it.pow].emblem);
// The forge's EQUIP BEST. It never forges and never takes anything out of the paws of a creature on the board: it clears
// the bench, then fills empty paws from the bag, finished items first, each going to whoever makes the most of it.
// A crest only goes to a creature it gives a trait to, and stays in the bag when there is none.
function handOut(run) {
  for (const m of run.party) if (!m.slot) for (let s = 0; s < 2; s++) if (m.gear[s]) { run.bag.push(m.gear[s]); m.gear[s] = null; }
  const order = fielded(run).sort((a, b) => monPower(b) - monPower(a));
  for (const made of [true, false]) for (let pass = 0; pass < 2; pass++) for (const m of order) {
    const s = m.gear.indexOf(null); if (s < 0) continue; const cls = getSpecies(m.sp).cls, lone = m.gear.some(isPart);
    let bi = -1, bv = 0; run.bag.forEach((it, i) => { if (isPart(it) ? made || lone || !Object.keys(it.st).length : !made || wasted(m, it)) return; const v = itemFit(it, cls); if (v > bv) { bv = v; bi = i; } });
    if (bi >= 0) m.gear[s] = run.bag.splice(bi, 1)[0];
  }
}
// What a tamer who knows the recipes does with a bag of components (the bots; the game leaves forging to the player):
// the strongest on the board are served first, each forging the item of its own trade that the bag allows.
export function autoForge(run) {
  const order = fielded(run).sort((a, b) => monPower(b) - monPower(a)), parts = () => run.bag.filter(isPart);
  for (const m of order) for (let guard = 0; guard < 2; guard++) {
    const cls = getSpecies(m.sp).cls, lone = m.gear.find(isPart), P = parts();
    const worth = (a, b) => { const it = fuse(a, b); return wasted(m, it) ? 0 : itemFit(it, cls); };
    if (lone) { let best = null, bv = 0; for (const p of P) { const v = worth(lone, p); if (v > bv) { bv = v; best = p; } } if (best) equip(run, m.uid, best.uid); else break; }
    else if (m.gear.includes(null) && P.length >= 2) { let best = null, bv = 0; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const v = worth(P[i], P[j]); if (v > bv) { bv = v; best = [P[i], P[j]]; } } if (!best) break; equip(run, m.uid, best[0].uid); equip(run, m.uid, best[1].uid); }
    else break;
  }
  handOut(run);
}

// ---------- camp ----------
export function rollShop(run) {
  const r = R(run), odds = campOdds(run), base = lootLevel(run.zi);
  const mons = []; for (let k = 0; k < 4; k++) mons.push(makeMon(r, speciesPool(run, r, odds, null), { aspectP: 0.05 }));
  const items = [], was = run.z.shop || {}; if (!GEAR.forge) for (let k = 0; k < 3; k++) items.push(makeItem(r, { ilvl: base + 1, depth: run.zi, luck: lootLuck(run) + 0.6, min: k === 0 ? 1 : 0 })); else if (!was.sold) items.push(makePart(r.pick(COMMON_PARTS)));      // the forge: one component a land, whatever is rerolled
  run.z.shop = { mons, items, healed: !!was.healed, sold: !!was.sold, frozen: false, fresh: true };
  for (const m of mons) hooks.seen(m.sp, m.star);
  return run.z.shop;
}
// The camp's creatures change, free, after every fight, won or lost, unless the tamer has frozen them: a tamer short of
// gold, or saving for interest, can hold a stock until it can be paid for. Frozen stock stays frozen until it is thawed
// or new stock is paid for, and it comes along to the next land.
export function restock(run) { const s = run.z.shop; if (s && s.frozen) return false; rollShop(run); return true; }
export const monPrice = m => TUNE.monPrice[getSpecies(m.sp).cost] * (m.shiny ? 2 : 1) + (m.aspect ? 2 : 0);
export const itemPrice = it => (it.kind ? TUNE.forge.partPrice : TUNE.itemPrice[it.rar]);
export const rerollPrice = run => (run.relics.includes('thrift') ? 1 : TUNE.reroll);
export const shop = {
  mon(run, i) { const s = run.z.shop, m = s.mons[i]; if (!m || run.gold < monPrice(m) || (partyFull(run) && !wouldMerge(run, m))) return null; run.gold -= monPrice(m); s.mons[i] = null; return addMon(run, m); },
  item(run, i) { const s = run.z.shop, it = s.items[i]; if (!it || run.gold < itemPrice(it)) return false; run.gold -= itemPrice(it); s.items[i] = null; if (it.kind) { s.sold = true; run.stats.loot++; } run.bag.push(it); return true; },
  charm(run, id) { const c = CHARMS.find(x => x.id === id); if (run.gold < c.price) return false; run.gold -= c.price; run.charms[id]++; return true; },
  xp(run) { if (run.gold < TUNE.xpPrice || run.rank >= TUNE.maxRank) return -1; run.gold -= TUNE.xpPrice; return tamerXp(run, TUNE.xpBuy); },
  heal(run) { if (run.gold < TUNE.healPrice || run.hearts >= run.maxHearts) return false; run.gold -= TUNE.healPrice; run.hearts++; return true; },
  reroll(run) { const p = rerollPrice(run); if (run.gold < p) return false; run.gold -= p; rollShop(run); return true; },
  freeze(run) { const s = run.z.shop; if (!s) return false; s.frozen = !s.frozen; return s.frozen; },
};

// ---------- chests and shrines ----------
export function openChest(run, e) {
  const r = R(run); e.done = true;
  const res = { gold: r.int(3, 6) + run.zi, loot: GEAR.forge ? [] : [rollLoot(run, r, { min: 1, plus: 1 })], charms: r.int(1, 2), silver: r.chance(0.35) ? 1 : 0 };
  if (!GEAR.forge) { if (r.chance(0.3)) res.loot.push(rollLoot(run, r, {})); }
  else if (e.cache) {
    // the forge: a pick of components, all different. Kept on the run until one is taken, so closing the game loses nothing
    const ids = r.shuffle(COMMON_PARTS.slice()).slice(0, TUNE.forge.cachePick + (run.relics.includes('clover') ? 2 : 0));
    if (r.chance(TUNE.forge.sigilChest + 0.03 * run.meta.luck)) ids[0] = 'sigil';
    res.choice = run.choice = ids.map(id => makePart(id));
  }
  run.gold += res.gold; run.stats.gold += res.gold; run.charms.twine += res.charms; run.charms.silver += res.silver; for (const it of res.loot) run.bag.push(it);
  return res;
}
export function takeChoice(run, i) { const it = run.choice && run.choice[i]; run.choice = null; if (!it) return null; run.stats.loot++; run.bag.push(it); return it; }
export const BOONS = {
  relic: { name: 'Old Relic', d: 'Take the relic resting on the altar.', icon: 'r_note' },
  splice: { name: 'Splice', d: 'One creature with fewer than three traits of its own takes on a second element, for good.', pick: m => !m.aspect && getSpecies(m.sp).traits.length < MAX_TRAITS, icon: 'b_splice' },
  evolve: { name: 'Spring of Growth', d: 'A one-star creature gains a star on the spot.', pick: m => m.star === 1, icon: 'b_evolve' },
  pact: { name: 'Blood Pact', get d() { return GEAR.forge ? 'Lose a heart. Gain a Sigil: forged with any component, it makes a crest.' : 'Lose a heart. Gain a legendary.'; }, can: run => run.hearts > 1, icon: 'b_pact' },
  vigor: { name: 'Wellspring', d: '+1 max heart, and all hearts restored.', icon: 'r_heart' },
  train: { name: 'Old Master', d: 'Gain 8 tamer XP: a bigger team, sooner.', can: run => run.rank < TUNE.maxRank, icon: 'b_train' },
  hoard: { name: 'Buried Hoard', d: 'Gain 14 gold.', icon: 'coin' },
  mutate: { name: 'Strange Pollen', d: 'One creature rerolls its quirks and gains a second.', pick: () => true, icon: 'b_mutate' },
  charms: { name: 'Charm Maker', d: 'Gain 2 Silver Charms and a Star Charm.', icon: 'charm2' },
};
export function shrineBoons(run, e) {
  if (!e.boons) { const r = R(run), ids = r.shuffle(Object.keys(BOONS)).slice(0, 3); e.boons = ids.map(id => ({ id, relic: id === 'relic' ? r.pick(RELIC_IDS.filter(x => !run.relics.includes(x))) : null, elem: id === 'splice' ? r.pick(ELEMS) : null })); }
  return e.boons;
}
export function takeBoon(run, e, boon, monUid) {
  const r = R(run), m = run.party.find(x => x.uid === monUid), res = { id: boon.id };
  switch (boon.id) {
    case 'relic': takeRelic(run, boon.relic); break;
    case 'splice': if (!m) return null; m.aspect = boon.elem === getSpecies(m.sp).elem ? r.pick(ELEMS.filter(x => x !== boon.elem)) : boon.elem; break;
    case 'evolve': if (!m || m.star !== 1) return null; m.star = 2; hooks.caught(m.sp, 2); res.merges = addMonCheck(run); break;
    case 'pact': run.hearts--; res.item = GEAR.forge ? rollPart(run, r, 'sigil') : rollLoot(run, r, { rar: 4, plus: 2 }); run.bag.push(res.item); break;
    case 'vigor': run.maxHearts++; run.hearts = run.maxHearts; break;
    case 'train': res.rankUp = tamerXp(run, 8); break;
    case 'hoard': run.gold += 14; run.stats.gold += 14; break;
    case 'mutate': if (!m) return null; { const q = rollQuirks(r, 1); if (q.length < 2) q.push(r.pick(Object.keys(QUIRKS).filter(x => x !== q[0]))); m.quirks = q; } break;
    case 'charms': run.charms.silver += 2; run.charms.star += 1; break;
  }
  e.done = true; return res;
}
function addMonCheck(run) { const dummy = run.party.pop(); return addMon(run, dummy); }   // re-run the merge check after a star changed

// ---------- moving on ----------
export function nextZone(run) { const old = run.z && run.z.shop; run.zi++; genZone(run); if (old && old.frozen) { rollShop(run); run.z.shop.mons = old.mons; run.z.shop.frozen = true; } }
export function renownFor(run) { const s = run.stats; return Math.round((s.zones * 25 + s.wins * 2 + s.newSpecies * 6 + s.merges * 3 + (run.won ? 120 : 0)) * (1 + 0.25 * run.asc)); }
