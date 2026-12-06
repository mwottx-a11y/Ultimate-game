// How much do the player's three decisions matter? Takes fights from bot-played expeditions and replays each one
// with a careless choice, the AUTO choice and a searched-for good choice on one axis at a time (who to field,
// who holds what, where they stand), the other two left on AUTO. Reports the win rate of each.
//   node tools/levers.mjs [situations] [ascension]
import { playRun } from './bot.mjs';
import { fielded, foeTeam, foeMul, playerTeam, formationOf, reserveOf, TUNE } from '../src/sim/run.js';
import { getSpecies } from '../src/data/species.js';
import { Battle } from '../src/sim/battle.js';
import { COLS, ROWS, HALF } from '../src/data/core.js';
import { rng, mix32 } from '../src/rng.js';

const WANT = +process.argv[2] || 120, asc = +process.argv[3] || 0;
let HARD = 1;   // scales the foes: each fight is first brought to an even match under AUTO, so what is measured is how far a choice moves a fair fight
const clone = o => JSON.parse(JSON.stringify(o));

// ---- fights recorded from expeditions the plain bot plays (given plenty of hearts, so late lands are typical runs and not just the lucky ones)
const shots = [];
for (let i = 0; shots.length < WANT * 5 && i < 60; i++) playRun(500 + i * 7919, { asc, hearts: 99, zones: TUNE.zones, onFight: (run, e) => shots.push({ run: clone(run), eid: e.id, zi: run.zi, kind: e.kind }) });
const R0 = rng(77), sample = R0.shuffle(shots).slice(0, WANT);

// ---- one fight, played out on several seeds
function winRate(run, eid, seeds) {
  const e = run.z.ents.find(x => x.id === eid), mine = playerTeam(run), foe = foeTeam(run, e), els = new Set(mine.map(p => getSpecies(p.mon.sp).elem)); let w = 0;
  for (const s of seeds) { const b = new Battle([mine, foe], { seed: s, relics: run.relics, foeMul: { hp: foeMul(run, e).hp * HARD, ad: foeMul(run, e).ad * HARD }, pure: mine.length >= 3 && els.size === 1, reserve: reserveOf(run) }); let g = 0; while (b.winner === null && g++ < 5000) b.tick(); if (b.winner === 0) w++; }
  return w / seeds.length;
}
const SEL = [11, 23, 37, 41, 59], EVAL = [101, 211, 307, 401, 503, 601];
const best = (cands, run0, eid, apply) => { let bv = -1, bc = null; for (const c of cands) { const run = clone(run0); apply(run, c); const v = winRate(run, eid, SEL); if (v > bv) { bv = v; bc = c; } } return bc; };
const score = (run0, eid, apply, c) => { const run = clone(run0); apply(run, c); return winRate(run, eid, EVAL); };

// ---- axis 1: who is fielded (placed in formation, gear as it lies)
const teamApply = (run, uids) => { for (const m of run.party) m.slot = null; const pick = run.party.filter(m => uids.includes(m.uid)); for (const p of formationOf(pick)) p.mon.slot = [p.c, p.r]; };
function teamCands(run, r) { const f = fielded(run).map(m => m.uid), bench = run.party.filter(m => !m.slot).map(m => m.uid), out = [f]; for (const a of f) for (const b of bench) out.push(f.map(x => (x === a ? b : x))); return [out[0], ...r.shuffle(out.slice(1)).slice(0, 24)]; }
const teamRandom = (run, r) => r.shuffle(run.party.map(m => m.uid)).slice(0, fielded(run).length);
// ---- axis 2: who holds what (items only move among the fielded and the bag)
const gearApply = (run, map) => { const all = {}; for (const it of run.bag) all[it.uid] = it; for (const m of run.party) for (const it of m.gear) if (it) all[it.uid] = it; run.bag = []; for (const m of run.party) m.gear = [null, null]; const used = new Set(); for (const [mu, ids] of Object.entries(map)) { const m = run.party.find(x => x.uid === mu); ids.forEach((id, s) => { if (id && all[id]) { m.gear[s] = all[id]; used.add(id); } }); } for (const id in all) if (!used.has(id)) run.bag.push(all[id]); };
const gearNow = run => Object.fromEntries(fielded(run).map(m => [m.uid, m.gear.map(i => (i ? i.uid : null))]));
function gearShuffle(run, r) { const f = fielded(run), items = r.shuffle([...run.bag, ...run.party.flatMap(m => m.gear.filter(Boolean))].map(i => i.uid)).slice(0, f.length * 2), slots = r.shuffle(f.flatMap(m => [[m.uid, 0], [m.uid, 1]])), map = Object.fromEntries(f.map(m => [m.uid, [null, null]])); items.forEach((id, i) => { map[slots[i][0]][slots[i][1]] = id; }); return map; }
// the same items as AUTO chose, dealt to different holders
function gearDeal(run, r) { const f = fielded(run), items = r.shuffle(f.flatMap(m => m.gear.filter(Boolean)).map(i => i.uid)), slots = r.shuffle(f.flatMap(m => [[m.uid, 0], [m.uid, 1]])), map = Object.fromEntries(f.map(m => [m.uid, [null, null]])); items.forEach((id, i) => { map[slots[i][0]][slots[i][1]] = id; }); return map; }
// ---- axis 3: where they stand
const placeApply = (run, map) => { for (const m of run.party) if (m.slot && map[m.uid]) m.slot = map[m.uid]; };
const placeNow = run => Object.fromEntries(fielded(run).map(m => [m.uid, m.slot.slice()]));
function placeRandom(run, r) { const cells = []; for (let rr = HALF; rr < ROWS; rr++) for (let c = 0; c < COLS; c++) cells.push([c, rr]); const sh = r.shuffle(cells); return Object.fromEntries(fielded(run).map((m, i) => [m.uid, sh[i]])); }
function placeCands(run, r) {
  const now = placeNow(run), out = [now], f = fielded(run), tf = fn => Object.fromEntries(f.map(m => [m.uid, fn(m.slot[0], m.slot[1], m)]));
  out.push(tf((c, rr) => [COLS - 1 - c, rr]));
  out.push(tf((c, rr) => [c, Math.min(ROWS - 1, rr + 1)]));
  const cols = [...new Set(f.map(m => m.slot[0]))].sort((a, b) => a - b), rank = c => cols.indexOf(c);
  for (const side of [0, 1]) { const used = new Set(); out.push(tf((c, rr) => { let cc = side ? COLS - 1 - rank(c) : rank(c); while (used.has(rr * 9 + cc)) cc += side ? -1 : 1; used.add(rr * 9 + cc); return [Math.max(0, Math.min(COLS - 1, cc)), rr]; })); }
  for (let k = 0; k < 6; k++) { const m = clone(now), ids = Object.keys(m); if (ids.length > 1) { const a = r.pick(ids), b = r.pick(ids.filter(x => x !== a)); [m[a], m[b]] = [m[b], m[a]]; } out.push(m); }
  for (let k = 0; k < 10; k++) out.push(placeRandom(run, r));
  return out.filter(m => new Set(Object.values(m).map(s => s[0] + ',' + s[1])).size === f.length);
}

// named shapes, to see which ideas about placement the rules reward
const rowsOf = run => { const f = fielded(run); return f; };
const shape = (run, kind) => {
  const f = fielded(run), want = m => { const c = getSpecies(m.sp).cls; return c === 'bulwark' || c === 'striker' ? 0 : c === 'stalker' || c === 'mender' ? 1 : 2; }, CO = [3, 2, 4, 1, 5, 0, 6], used = new Set(), out = {};
  const put = (m, rr, cols) => { for (const r2 of [rr, rr + 1, rr - 1, rr + 2, rr - 2]) { if (r2 < HALF || r2 >= ROWS) continue; for (const c of cols) if (!used.has(r2 * 9 + c)) { used.add(r2 * 9 + c); out[m.uid] = [c, r2]; return; } } };
  for (const m of f.slice().sort((a, b) => want(a) - want(b))) {
    const w = want(m);
    if (kind === 'inverted') put(m, HALF + 2 - w, CO);
    else if (kind === 'deep') put(m, HALF + 1 + w, CO);
    else if (kind === 'left') put(m, HALF + w, [0, 1, 2, 3, 4, 5, 6]);
    else if (kind === 'wide') put(m, HALF + w, [3, 1, 5, 0, 6, 2, 4]);
    else if (kind === 'line') put(m, HALF, CO);
    else if (kind === 'backline') put(m, ROWS - 1, CO);
  }
  return out;
};
const acc = {}, add = (k, v) => { (acc[k] || (acc[k] = [])).push(v); };
const PAR = [3, 5, 7, 9, 13, 15, 17, 19];
for (const s of sample) {
  const r = rng(mix32(s.run.seed, s.eid * 7 + s.zi)), run = s.run;
  let lo = 0.4, hi = 5; for (let k = 0; k < 7; k++) { HARD = (lo + hi) / 2; if (winRate(run, s.eid, PAR) > 0.5) lo = HARD; else hi = HARD; } HARD = (lo + hi) / 2; add('(foe scale for parity)', HARD); add(`parity z${s.zi + 1} ${s.kind}`, HARD); if (process.argv[4] === 'parity') continue;
  add('auto', score(run, s.eid, () => {}, null));
  if (run.party.length > fielded(run).length) { add('team careless', score(run, s.eid, teamApply, teamRandom(run, r))); add('team auto', score(run, s.eid, () => {}, null)); add('team searched', score(run, s.eid, teamApply, best(teamCands(run, r), run, s.eid, teamApply))); }
  const nItems = fielded(run).flatMap(m => m.gear.filter(Boolean)).length;
  if (nItems >= 2 && fielded(run).length >= 2) { add('gear none', score(run, s.eid, gearApply, {})); add('gear careless', score(run, s.eid, gearApply, gearShuffle(run, r))); add('gear auto', score(run, s.eid, () => {}, null)); const c = [gearNow(run)]; for (let k = 0; k < 20; k++) c.push(gearDeal(run, r)); add('gear searched', score(run, s.eid, gearApply, best(c, run, s.eid, gearApply))); }
  if (fielded(run).length >= 4) for (const k of ['inverted', 'deep', 'left', 'wide', 'line', 'backline']) add('shape ' + k, score(run, s.eid, placeApply, shape(run, k)));
  if (fielded(run).length >= 2) { add('place careless', score(run, s.eid, placeApply, placeRandom(run, r))); add('place auto', score(run, s.eid, () => {}, null)); add('place searched', score(run, s.eid, placeApply, best(placeCands(run, r), run, s.eid, placeApply))); }
}
const pct = a => (a.reduce((x, y) => x + y, 0) / a.length * 100).toFixed(0).padStart(4) + '%';
console.log(`${sample.length} fights from ${shots.length} recorded ascension ${asc}`);
const q = (a, f) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * f)];
for (const k of Object.keys(acc).sort((a, b) => (a.startsWith('parity') ? 1 : 0) - (b.startsWith('parity') ? 1 : 0) || (a.startsWith('parity') ? a.localeCompare(b) : 0))) console.log(k.padEnd(24), k.includes('parity') ? `median x${q(acc[k], 0.5).toFixed(2)}  quartiles x${q(acc[k], 0.25).toFixed(2)}..x${q(acc[k], 0.75).toFixed(2)}` : pct(acc[k]), ` n=${acc[k].length}`);
