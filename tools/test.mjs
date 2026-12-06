// node tools/test.mjs : the rules that must not drift. Plain asserts, no framework.
import assert from 'assert';
import { newRun, makeMon, addMon, makeBattle, afterBattle, autoPlace, tryCatch, teamCap, fielded, equip, rollLoot, nextZone, foeTeam, TUNE } from '../src/sim/run.js';
import { Battle, teamTraits } from '../src/sim/battle.js';
import { rng } from '../src/rng.js';
import { SPECIES_IDS, getSpecies, anomaly, STARTERS } from '../src/data/species.js';
import { beats, ELEMS, COLS, ROWS, HALF } from '../src/data/core.js';
import { buildMap, findPath, walkable } from '../src/sim/zone.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('every species is well formed', () => { assert.equal(SPECIES_IDS.length, 30); for (const id of SPECIES_IDS) { const sp = getSpecies(id); assert(sp.names.length === 3 && sp.ab && sp.ab.name && ELEMS.includes(sp.elem), id); } for (const id of STARTERS) assert(getSpecies(id), id); });
t('the element wheel is balanced', () => { for (const a of ELEMS) { assert.equal(ELEMS.filter(b => beats(a, b)).length, 2); assert.equal(ELEMS.filter(b => beats(b, a)).length, 2); for (const b of ELEMS) assert(!(beats(a, b) && beats(b, a))); } });
t('anomalies are stable under their id', () => { const a = anomaly(123456), b = getSpecies(a.id); assert.equal(a.id, b.id); assert.deepEqual(a.names, b.names); assert.equal(a.elem, b.elem); assert.equal(a.ab.t, b.ab.t); });
t('a battle is deterministic', () => {
  const mk = () => { const r = rng(7), A = ['cindkit', 'sproutle', 'zapkit'].map((id, i) => ({ mon: makeMon(r, id, { aspect: null, shiny: false, quirks: ['hardy'] }), c: i + 1, r: HALF })), B = ['rivet', 'chillit', 'gloomlet'].map((id, i) => ({ mon: makeMon(r, id, { aspect: null, shiny: false, quirks: ['keen'] }), c: i + 1, r: HALF - 1 })); return new Battle([A, B], { seed: 99 }).run(); };
  const a = mk(), b = mk(); assert.equal(a.winner, b.winner); assert.equal(a.ticks, b.ticks); assert.deepEqual(a.units.map(u => Math.round(u.dealt)), b.units.map(u => Math.round(u.dealt))); assert(a.ticks > 20 && a.ticks < 16 * 80 + 1);
});
t('three of a kind merge, and merges cascade', () => {
  const run = newRun({ seed: 5, starter: 'cindkit' }), r = rng(3);
  addMon(run, makeMon(r, 'cindkit', {})); const mg = addMon(run, makeMon(r, 'cindkit', {}));
  assert.equal(mg.length, 1); assert.equal(run.party.length, 1); assert.equal(run.party[0].star, 2);
  for (let k = 0; k < 5; k++) addMon(run, makeMon(r, 'cindkit', {}));          // two more twos on the way...
  const last = addMon(run, makeMon(r, 'cindkit', {})); assert(last.some(m => m.star === 3)); assert.equal(run.party.filter(m => m.sp === 'cindkit' && m.star === 3).length, 1);
});
t('a run survives its save file', () => { const run = newRun({ seed: 11, starter: 'zapkit' }), copy = JSON.parse(JSON.stringify(run)); const e = copy.z.ents.find(x => x.kind === 'pack'); autoPlace(copy); const sum = makeBattle(copy, e).run(); const res = afterBattle(copy, e, sum); assert.equal(typeof res.win, 'boolean'); assert(foeTeam(copy, copy.z.ents.find(x => x.kind === 'warden')).length >= 3); });
t('team size follows rank, placement stays on your half', () => { const run = newRun({ seed: 2, starter: 'rivet' }), r = rng(1); for (const id of ['cindkit', 'sproutle', 'zapkit', 'chillit', 'runelet']) addMon(run, makeMon(r, id, {})); autoPlace(run); assert.equal(fielded(run).length, teamCap(run)); for (const m of fielded(run)) assert(m.slot[1] >= HALF && m.slot[1] < ROWS && m.slot[0] >= 0 && m.slot[0] < COLS); assert.equal(new Set(fielded(run).map(m => m.slot.join())).size, fielded(run).length); });
t('charms are spent and catches join the party', () => { const run = newRun({ seed: 4, starter: 'cindkit' }), wild = makeMon(rng(8), 'sproutle', {}); run.charms.star = 5; let got = null; for (let k = 0; k < 5 && !got; k++) { const c = tryCatch(run, wild, 'star', k); if (c.ok) got = c; } assert(got && run.party.some(m => m.sp === 'sproutle')); assert(run.charms.star < 5); run.charms.twine = 0; assert.equal(tryCatch(run, wild, 'twine'), null); });
t('gear moves between bag and creature', () => { const run = newRun({ seed: 6, starter: 'cindkit' }), it = rollLoot(run, rng(2), { rar: 4 }); run.bag.push(it); assert(equip(run, run.party[0].uid, it.uid, 0)); assert.equal(run.bag.length, 0); assert.equal(run.party[0].gear[0].uid, it.uid); });
t('every zone can be walked from the trailhead to the gate', () => { for (let s = 1; s <= 40; s++) { const m = buildMap(s * 7919); assert(findPath(m, m.start.x, m.start.y, m.gate.x, m.gate.y), 'seed ' + s); for (const p of m.patches) assert(walkable(m.t[p.y * m.w + p.x]) && findPath(m, m.start.x, m.start.y, p.x, p.y), 'patch ' + s); } });
t('zones keep coming, and everything in them can be reached', () => { const run = newRun({ seed: 21, starter: 'gloomlet' }); for (let z = 0; z < 8; z++) { const m = buildMap(run.z.seed); for (const e of run.z.ents) assert(walkable(m.t[e.y * m.w + e.x]) && (e.x === m.start.x && e.y === m.start.y || findPath(m, m.start.x, m.start.y, e.x, e.y)), `zone ${z} ${e.kind}`); assert(run.z.ents.some(e => e.kind === 'warden') && run.z.ents.filter(e => e.kind === 'pack').length >= 3); nextZone(run); } assert.equal(run.zi, 8); assert(TUNE.zones === 5); });
t('traits count distinct species', () => { const r = rng(1), mons = ['cindkit', 'cindkit', 'magmite'].map(id => makeMon(r, id, { aspect: null })); assert.equal(teamTraits(mons, []).fire.count, 2); });
console.log(`${n} tests passed`);
