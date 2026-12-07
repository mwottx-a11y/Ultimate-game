// The expedition bot shared by tools/sim.mjs and tools/levers.mjs. Its shopping and befriending are plain and
// greedy; what varies is how it makes the three decisions before a fight (who is fielded, who holds what, where
// they stand):
//   'auto'      the AUTO button, and a plain reading of the recipes: each creature forges the item of its own trade
//   'careless'  anyone, holding anything, standing anywhere
//   'careful'   starts from AUTO and keeps any change that does better in a few rehearsals of the fight
import { newRun, makeBattle, afterBattle, autoPlace, autoEquip, autoForge, takeChoice, tryCatch, wouldMerge, partyFull, release, monPower, rollShop, shop, monPrice, openChest, shrineBoons, takeBoon, takeRelic, nextZone, teamCap, fielded, foeTeam, foeMul, playerTeam, formationOf, reserveOf, TUNE, BOONS } from '../src/sim/run.js';
import { getSpecies } from '../src/data/species.js';
import { GEAR, isPart, fuse, itemFit } from '../src/data/items.js';
import { Battle } from '../src/sim/battle.js';
import { COLS, ROWS, HALF } from '../src/data/core.js';
import { rng, mix32 } from '../src/rng.js';

// one fight on given seeds: [wins / n, a finer score that also counts how much was left standing]
export function rehearse(run, e, seeds, hard = 1) {
  const mine = playerTeam(run), foe = foeTeam(run, e), els = new Set(mine.map(p => getSpecies(p.mon.sp).elem)), fm = foeMul(run, e); let w = 0, sc = 0;
  for (const s of seeds) {
    const b = new Battle([mine, foe], { seed: s, relics: run.relics, foeMul: { hp: fm.hp * hard, ad: fm.ad * hard }, pure: mine.length >= 3 && els.size === 1, reserve: reserveOf(run) }); let g = 0;
    while (b.winner === null && g++ < 5000) b.tick();
    const left = k => b.units.filter(u => !u.dead && !u.summoned && u.team === k).reduce((a, u) => a + u.hp / u.maxHp, 0);
    if (b.winner === 0) { w++; sc += 1 + left(0) / Math.max(1, mine.length); } else sc -= left(1) / Math.max(1, foe.length);
  }
  return [w / seeds.length, sc / seeds.length];
}
const cells = () => { const out = []; for (let r = HALF; r < ROWS; r++) for (let c = 0; c < COLS; c++) out.push([c, r]); return out; };
export function careless(run, r) {
  const all = [...run.bag, ...run.party.flatMap(m => m.gear.filter(Boolean))]; for (const m of run.party) { m.gear = [null, null]; m.slot = null; }
  const team = r.shuffle(run.party.slice()).slice(0, teamCap(run)), spots = r.shuffle(cells()); team.forEach((m, i) => { m.slot = spots[i]; });
  const items = r.shuffle(all), hands = r.shuffle(team.flatMap(m => [[m, 0], [m, 1]])); run.bag = [];
  items.forEach((it, i) => { if (i < hands.length) hands[i][0].gear[hands[i][1]] = it; else run.bag.push(it); });
  settle(run);
}
// the forge's rule, for bots that move gear about by hand: two loose components on one creature become what they make
function settle(run) { if (GEAR.forge) for (const m of run.party) if (isPart(m.gear[0]) && isPart(m.gear[1])) m.gear = [fuse(m.gear[0], m.gear[1]), null]; }
const gearUp = run => { if (GEAR.forge) autoForge(run); else autoEquip(run); };
// the moves a careful tamer tries: each returns an undo, or null if it does not apply
const MOVES = [
  (run, r) => { const f = fielded(run); if (f.length < 2) return null; const a = r.pick(f), b = r.pick(f.filter(x => x !== a)); [a.slot, b.slot] = [b.slot, a.slot]; return () => { [a.slot, b.slot] = [b.slot, a.slot]; }; },
  (run, r) => { const f = fielded(run), a = r.pick(f), free = cells().filter(c => !f.some(m => m.slot[0] === c[0] && m.slot[1] === c[1])), old = a.slot; a.slot = r.pick(free); return () => { a.slot = old; }; },
  (run, r) => { const f = fielded(run), a = r.pick(f), old = a.slot, near = cells().filter(c => Math.abs(c[0] - old[0]) <= 1 && Math.abs(c[1] - old[1]) <= 1 && !f.some(m => m.slot[0] === c[0] && m.slot[1] === c[1])); if (!near.length) return null; a.slot = r.pick(near); return () => { a.slot = old; }; },
  (run, r) => { const f = fielded(run), bench = run.party.filter(m => !m.slot); if (!bench.length) return null; const a = r.pick(f), b = r.pick(bench); b.slot = a.slot; a.slot = null; const ga = a.gear, gb = b.gear; a.gear = gb; b.gear = ga; return () => { a.slot = b.slot; b.slot = null; a.gear = ga; b.gear = gb; }; },
  (run, r) => { const f = fielded(run); if (f.length < 2) return null; const a = r.pick(f), b = r.pick(f.filter(x => x !== a)), i = r.int(0, 1), j = r.int(0, 1); if (!a.gear[i] && !b.gear[j]) return null; [a.gear[i], b.gear[j]] = [b.gear[j], a.gear[i]]; return () => { [a.gear[i], b.gear[j]] = [b.gear[j], a.gear[i]]; }; },
  (run, r) => { if (!run.bag.length) return null; const a = r.pick(fielded(run)), i = r.int(0, 1), k = r.int(0, run.bag.length - 1), old = a.gear[i]; a.gear[i] = run.bag[k]; if (old) run.bag[k] = old; else run.bag.splice(k, 1); return () => { const cur = a.gear[i]; a.gear[i] = old; if (old) run.bag[run.bag.indexOf(old)] = cur; else run.bag.splice(k, 0, cur); }; },
  run => { const f = fielded(run); for (const m of f) m.slot = [COLS - 1 - m.slot[0], m.slot[1]]; return () => { for (const m of f) m.slot = [COLS - 1 - m.slot[0], m.slot[1]]; }; },
];
export function careful(run, e, r, tries = +process.env.TRIES || 16, seeds = [11, 23, 37, 41, 59].slice(0, +process.env.SEEDS || 3)) {
  autoPlace(run); gearUp(run); let best = rehearse(run, e, seeds)[1];
  for (let k = 0; k < tries; k++) { const undo = r.pick(MOVES)(run, r); if (!undo) continue; const v = rehearse(run, e, seeds)[1]; if (v > best) best = v; else undo(); }
  settle(run);
}
export function prepare(run, e, policy, r, o = {}) { if (policy === 'careless') careless(run, r); else if (policy === 'careful') careful(run, e, r, o.tries, o.seeds); else { autoPlace(run); gearUp(run); } }

function makeRoom(run, mon) {
  if (!partyFull(run) || wouldMerge(run, mon)) return true;
  const counts = {}; for (const m of run.party) counts[m.sp + m.star] = (counts[m.sp + m.star] || 0) + 1;
  const c = run.party.filter(m => !m.slot && counts[m.sp + m.star] < 2).sort((a, b) => monPower(a) - monPower(b))[0];
  if (!c || monPower(c) > monPower(mon)) return false;
  release(run, c.uid); return true;
}
// collect: a tamer who is after stars takes another of what they already have before something new
const owned = (run, m) => run.party.filter(x => x.sp === m.sp).reduce((a, x) => a + [0, 1, 3, 9][x.star], 0);
function befriend(run, res, collect) {
  let n = run.relics.includes('duet') ? 2 : 1;
  const want = m => (wouldMerge(run, m) ? 10 : 0) + getSpecies(m.sp).cost + (collect ? 4 * Math.min(8, owned(run, m)) : 0), list = res.catchables.slice().sort((a, b) => want(b) - want(a));
  for (const m of list) {
    if (n <= 0) break; if (!makeRoom(run, m)) continue;
    for (let t = 0; t < 3; t++) { const charm = run.charms.star > 0 && getSpecies(m.sp).cost >= 4 ? 'star' : run.charms.silver > 0 && getSpecies(m.sp).cost >= 3 ? 'silver' : run.charms.twine > 0 ? 'twine' : null; if (!charm) break; const c = tryCatch(run, m, charm, t); if (c && c.ok) { n--; break; } }
  }
}
function camp(run, collect) {
  if (!run.z.shop) rollShop(run);
  // collect = 2: roll for them. Before anything else is bought, new stock is called for (up to eight times a visit, while
  // six gold are left) and every copy of the two species the tamer holds most of is taken.
  // collect = 4: the slow roll. The same, but only for Common and Uncommon creatures, paying for new stock only with more
  // than twenty gold in hand (the free stock after each fight does most of the work), and no level is bought while one of
  // them is short of three stars: the camp's stock goes by level, so a tamer who holds back keeps being shown them. With two
  // three-stars raised it stops and plays on like the plain bot.
  const cheap = m => collect !== 4 || getSpecies(m.sp).cost <= 2; let hold = false;
  if (collect === 2 || (collect === 4 && run.party.filter(m => m.star >= 3).length < 2)) {
    const tgt = () => Object.entries(run.party.reduce((a, m) => { if (m.star < 3 && cheap(m)) a[m.sp] = (a[m.sp] || 0) + [0, 1, 3][m.star]; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
    for (let k = 0; k < 9; k++) {
      const T = tgt(); run.z.shop.mons.forEach((m, i) => { if (m && T.includes(m.sp) && run.gold >= monPrice(m) && makeRoom(run, m)) shop.mon(run, i); });
      if (k === 8 || run.gold < (collect === 4 ? 22 : 8) || !shop.reroll(run)) break;
    }
    hold = collect === 4 && tgt().length > 0;
  }
  // collect = 3: the patient version. Levels come first; an owned species is taken only with gold to spare, and what is left
  // over after levels buys new stock at ten gold instead of sixteen.
  // collect = 5: the least a collector can do. It plays as the plain bot does, and also takes every copy the stock shows of
  // the one Common or Uncommon creature it holds most of; it pays for no new stock on that creature's account.
  const pet = collect === 5 ? (Object.entries(run.party.reduce((a, m) => { if (m.star < 3 && getSpecies(m.sp).cost <= 2) a[m.sp] = (a[m.sp] || 0) + [0, 1, 3][m.star]; return a; }, {})).sort((a, b) => b[1] - a[1])[0] || [])[0] : null;
  for (let pass = 0; pass < (collect === 3 ? 6 : 3); pass++) {
    const s = run.z.shop;
    if (pet) s.mons.forEach((m, i) => { if (m && m.sp === pet && run.gold >= monPrice(m) && makeRoom(run, m)) shop.mon(run, i); });
    s.mons.forEach((m, i) => { if (m && (wouldMerge(run, m) || (collect && collect !== 5 && owned(run, m) && cheap(m) && run.gold >= monPrice(m) + (collect === 3 ? 4 : 0)) || (run.party.length < teamCap(run) + 2 && run.gold >= monPrice(m) + 4))) if (makeRoom(run, m)) shop.mon(run, i); });
    if (run.charms.twine < 3) shop.charm(run, 'twine');
    if (run.hearts < run.maxHearts - 1 && run.gold >= 12) shop.heal(run);
    if (GEAR.forge && s.items[0] && run.gold >= TUNE.forge.partPrice + 6) shop.item(run, 0);
    while (!hold && run.gold >= 14 && run.rank < TUNE.maxRank) shop.xp(run);
    if (!hold && run.gold >= (collect === 3 ? 10 : 16)) shop.reroll(run); else break;
  }
  // freeze what is wanted and could not be had (no gold, or no room); otherwise let the next fight bring new stock
  const s = run.z.shop, want = s.mons.some(m => m && (wouldMerge(run, m) || (collect === 5 ? m.sp === pet : collect && owned(run, m)))); if (!!s.frozen !== want) shop.freeze(run);
}
// o: { asc, policy, collect (go after stars: prefer another of a species already owned), hearts (override, to study the curve without runs ending), zones (stop after), onFight(run, e), onResult(run, e, res, ticks), onZone(run) }
export function playRun(seed, o = {}) {
  const run = newRun({ seed, asc: o.asc || 0 }), r = rng(mix32(seed, 4242)), policy = o.policy || 'auto';
  if (o.hearts) run.hearts = run.maxHearts = o.hearts;
  const fight = e => {
    prepare(run, e, policy, r, o); if (o.onFight) o.onFight(run, e);
    const b = makeBattle(run, e); let g = 0; while (b.winner === null && g++ < 5000) b.tick();
    const sum = b.summary(), res = afterBattle(run, e, sum); if (o.onResult) o.onResult(run, e, res, sum.ticks); return res;
  };
  let safety = 0;
  while (!run.over && safety++ < 40) {
    const z = run.z, order = z.ents.filter(e => e.kind !== 'camp' && e.kind !== 'warden').sort((a, b) => a.x - b.x); let k = 0; camp(run, o.collect);
    for (const e of order) {
      if (run.over) break; if (++k === Math.ceil(order.length / 2)) camp(run, o.collect);
      if (e.kind === 'chest') { const res = openChest(run, e); if (res.choice) { const lead = fielded(run).sort((a, b) => monPower(b) - monPower(a))[0], cls = getSpecies(lead.sp).cls; let bi = 0; res.choice.forEach((it, i) => { if (itemFit(it, cls) > itemFit(res.choice[bi], cls)) bi = i; }); takeChoice(run, bi); } }
      else if (e.kind === 'shrine') { const boons = shrineBoons(run, e), b = boons.find(x => !BOONS[x.id].can || BOONS[x.id].can(run)) || boons[0]; const P = BOONS[b.id].pick, tgt = P ? fielded(run).filter(P).sort((a, c) => monPower(c) - monPower(a))[0] : null; if (!P || tgt) takeBoon(run, e, b, tgt && tgt.uid); }
      else { let res = fight(e), tries = 0; while (!res.win && !run.over && tries++ < (e.kind === 'rival' ? (o.hearts ? 2 : 99) : 1)) res = fight(e); if (res.win && e.kind === 'pack') befriend(run, res, o.collect); if (!run.over) camp(run, o.collect); }      // new stock after every fight: look at it
    }
    if (run.over) break;
    camp(run, o.collect);
    const w = z.ents.find(e => e.kind === 'warden'); let res = fight(w), n = 0; while (!res.win && !run.over && n++ < (o.hearts ? 3 : 99)) res = fight(w);
    if (run.over) break;
    if (res.win) takeRelic(run, res.relics[0]); else if (!o.hearts) break;      // (studying the curve: walk on regardless)
    if (o.onZone) o.onZone(run);
    if (run.zi >= (o.zones || TUNE.zones + 2) - 1) break;
    nextZone(run);
  }
  return run;
}
