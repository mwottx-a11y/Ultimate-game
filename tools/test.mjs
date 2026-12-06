// node tools/test.mjs : the rules that must not drift. Plain asserts, no framework.
import assert from 'assert';
import { newRun, makeMon, addMon, makeBattle, afterBattle, autoPlace, autoEquip, tryCatch, teamCap, fielded, equip, rollLoot, nextZone, foeTeam, TUNE, starterOf, oddsOf, prizeOf, leapPlan, intel, SHAPES, genZone } from '../src/sim/run.js';
import { Battle, teamTraits, monTraits, monStats, abScale } from '../src/sim/battle.js';
import { itemFit, makeItem } from '../src/data/items.js';
import { rng } from '../src/rng.js';
import { RELICS, RELIC_WAS } from '../src/data/relics.js';
import { SPECIES_IDS, getSpecies, anomaly, STARTERS } from '../src/data/species.js';
import { beats, ELEMS, CLASSES, TRIBES, TRAITS, ALL_TRAITS, COLS, ROWS, HALF, COST_MUL, COST_AB } from '../src/data/core.js';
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
t('every creature has one to three traits, and every trait can be woken', () => {
  const by = { 1: 0, 2: 0, 3: 0 }, members = {};
  for (const id of SPECIES_IDS) { const tr = getSpecies(id).traits; assert(tr.length >= 1 && tr.length <= 3 && new Set(tr).size === tr.length && ELEMS.includes(tr[0]), id); by[tr.length]++; for (const k of tr) members[k] = (members[k] || 0) + 1; }
  assert(by[1] >= 3 && by[2] >= 3 && by[3] >= 3, JSON.stringify(by));
  for (const k of ALL_TRAITS) assert(TRAITS[k] && members[k] >= TRAITS[k].n[0], k + ' ' + members[k]);
  for (let s = 1; s <= 200; s++) { const a = anomaly(s * 977); assert(a.traits.length >= 1 && a.traits.length <= 3, a.id); }
});
t('aspects and crests never push a creature past three traits, and one trait means feral', () => {
  const r = rng(4), three = makeMon(r, 'zapkit', { aspect: 'fire', quirks: [] }), two = makeMon(r, 'cindkit', { aspect: 'frost', quirks: [] }), one = makeMon(r, 'burrkin', { aspect: null, quirks: [] }), spliced = makeMon(r, 'burrkin', { aspect: 'fire', quirks: [] });
  assert.equal(monTraits(three).length, 3); assert(!monTraits(three).includes('fire')); assert.deepEqual(monTraits(two), ['fire', 'striker', 'frost']); assert.deepEqual(monTraits(one), ['nature']);
  assert(monStats(one).hp > monStats(spliced).hp, 'feral bonus'); assert.equal(monStats(one).dmgPct, 20); assert.equal(monStats(spliced).dmgPct, 0);
});
t('team size is the tamer level, never more than eight', () => {
  const run = newRun({ seed: 9, starter: 'cindkit' }); assert.equal(teamCap(run), 2);
  for (let l = 2; l <= 8; l++) { run.rank = l; assert.equal(teamCap(run), l); }
  run.relics.push('bigtent'); assert.equal(teamCap(run), 8); run.rank = 5; assert.equal(teamCap(run), 6);
});
t('tribes do what they say', () => {
  const r = rng(12), mk = (ids, row) => ids.map((id, i) => ({ mon: makeMon(r, id, { aspect: null, shiny: false, quirks: [] }), c: i + 1, r: row }));
  const b = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), mk(['magmite', 'cogling', 'dreglet'], HALF - 1)], { seed: 5 });
  assert.equal(b.traits[0].pack.tier, 1); assert.equal(b.traits[1].titan.tier, 1); assert.equal(b.traits[0].striker.tier, 0);
  let pack = 0, cleave = 0; while (b.winner === null) { b.tick(); for (const e of b.ev) { if (e.t === 'dmg' && e.pack) pack++; if (e.t === 'fx' && e.k === 'cleave') cleave++; } b.ev.length = 0; }
  assert(pack > 0 && cleave > 0, `pack ${pack} cleave ${cleave}`);
});
t('the first partner is drawn by the seed, and no two expeditions are promised the same one', () => {
  const seen = new Set(), by = [0, 0, 0, 0, 0, 0];
  for (let s = 1; s <= 600; s++) { const id = starterOf(s * 7919); assert.equal(id, starterOf(s * 7919)); seen.add(id); by[getSpecies(id).cost]++; }
  assert(seen.size >= 18, 'only ' + seen.size + ' partners'); assert(by[1] > by[2] && by[2] > by[3] && by[4] + by[5] === 0, by.join());
  assert.equal(newRun({ seed: 4242 }).party[0].sp, starterOf(4242));
  let rarer = 0; for (let s = 1; s <= 300; s++) if (getSpecies(starterOf(s, 2)).cost >= 3) rarer++; assert(rarer > 60, 'omen ' + rarer);
});
t('five rarities, each stronger in body and ability, and every land leans rarer than the last', () => {
  for (let c = 2; c <= 5; c++) { assert(COST_MUL[c] > COST_MUL[c - 1] && COST_AB[c] > COST_AB[c - 1]); assert(COST_AB[c] / COST_AB[c - 1] >= COST_MUL[c] / COST_MUL[c - 1]); }
  for (let c = 1; c <= 5; c++) assert(SPECIES_IDS.some(id => getSpecies(id).cost === c), 'no rarity ' + c);
  const mean = o => o.reduce((a, v, i) => a + v * (i + 1), 0) / 100;
  for (let z = 0; z < TUNE.odds.length; z++) { assert.equal(TUNE.odds[z].reduce((a, b) => a + b), 100); if (z) assert(mean(TUNE.odds[z]) > mean(TUNE.odds[z - 1])); }
  const run = newRun({ seed: 3 }), first = oddsOf(run); nextZone(run); nextZone(run); assert(oddsOf(run)[3] > first[3] && oddsOf(run)[0] < first[0]);
  const r = rng(5), ab = c => abScale(makeMon(r, SPECIES_IDS.find(id => getSpecies(id).cost === c), {})); assert(ab(5) > ab(3) && ab(3) > ab(1));
});
t('foes hold items, the best of them is the prize, and beating them hands it over', () => {
  const run = newRun({ seed: 77, starter: 'zapkit' }); run.zi = 2; genZone(run);
  const rival = run.z.ents.find(e => e.kind === 'rival'), team = foeTeam(run, rival), prize = prizeOf(rival);
  assert(team.some(f => f.mon.gear.some(Boolean)) && prize, 'rival unarmed');
  for (const f of team) for (const it of f.mon.gear) if (it) assert(itemFit(it, getSpecies(f.mon.sp).cls) > 0);
  const res = afterBattle(run, rival, { winner: 0, gold: 0 }); assert(res.loot.some(it => it.uid === prize.uid || it.name === prize.name), 'prize not dropped');
  assert(run.z.ents.filter(e => e.kind === 'pack').some(e => e.prize && prizeOf(e)));
});
t('formations stay on their half, and the leap forecast matches the fight', () => {
  const r = rng(9), mons = n => Array.from({ length: n }, (_, i) => makeMon(r, SPECIES_IDS[(i * 7) % 30], { aspect: null }));
  for (const shape in SHAPES) assert.equal(SHAPES[shape].length, COLS);
  for (let s = 1; s <= 30; s++) { const run = newRun({ seed: s }); run.zi = s % 5; genZone(run); for (const e of run.z.ents.filter(x => x.mons || x.kind === 'rival' || x.kind === 'warden')) { const f = foeTeam(run, e); assert.equal(new Set(f.map(p => p.c + ',' + p.r)).size, f.length); for (const p of f) assert(p.r >= 0 && p.r < HALF && p.c >= 0 && p.c < COLS); } }
  const st = SPECIES_IDS.filter(id => getSpecies(id).cls === 'stalker').slice(0, 2), mk = (ids, row) => ids.map((id, i) => ({ mon: makeMon(r, id, { aspect: null, quirks: [] }), c: i + 2, r: row }));
  const mine = mk(['rivet', 'zapkit', 'snowpup'], HALF + 1), foes = mk(st, HALF - 2), plan = leapPlan(mine, foes), b = new Battle([mine, foes], { seed: 3 });
  assert.equal(plan.length, 2); assert(intel(foes).some(l => /leap/.test(l)));
  for (const l of plan) assert(b.units.some(u => u.team === 1 && u.c === l.c && u.r === l.r), 'no stalker at ' + l.c + ',' + l.r);
});
t('EQUIP BEST gives each creature what its role can use', () => {
  const run = newRun({ seed: 8, starter: 'rivet' }), r = rng(4); addMon(run, makeMon(r, SPECIES_IDS.find(id => getSpecies(id).cls === 'seer'), {})); run.rank = 3;
  run.bag.push(makeItem(r, { ilvl: 3, base: 'orb', min: 1 }), makeItem(r, { ilvl: 3, base: 'fang', min: 1 })); autoPlace(run); autoEquip(run);
  const seer = run.party.find(m => getSpecies(m.sp).cls === 'seer'); assert(seer.gear.some(it => it && it.base === 'orb'), 'the seer did not get the orb');
  const orb = makeItem(r, { ilvl: 3, base: 'orb' }), fang = makeItem(r, { ilvl: 3, base: 'fang' }); assert(itemFit(orb, 'seer') > itemFit(orb, 'striker') && itemFit(fang, 'striker') > itemFit(fang, 'seer'));
});
t('relics pay for where creatures stand, what they hold and who waits on the bench', () => {
  const r = rng(21), mk = (ids, row, gear) => ids.map((id, i) => ({ mon: { ...makeMon(r, id, { aspect: null, shiny: false, quirks: [] }), gear: gear ? gear(id) : [null, null] }, c: i + 2, r: row }));
  const foes = () => mk(['magmite', 'cogling'], HALF - 2), unit = (b, sp) => b.units.find(u => u.team === 0 && u.mon.sp === sp);
  const plain = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), foes()], { seed: 5 });
  const van = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), foes()], { seed: 5, relics: ['vanguard', 'perch', 'wildheart'] });
  assert(unit(van, 'rivet').st.dr > unit(plain, 'rivet').st.dr && unit(van, 'rivet').maxHp > unit(plain, 'rivet').maxHp);
  const back = new Battle([mk(['rivet'], ROWS - 1), foes()], { seed: 5, relics: ['perch', 'vanguard'] }), solo = new Battle([mk(['rivet'], ROWS - 1), foes()], { seed: 5 });
  assert(unit(back, 'rivet').st.dmgPct > unit(solo, 'rivet').st.dmgPct && unit(back, 'rivet').st.dr === unit(solo, 'rivet').st.dr);
  const fang = () => [makeItem(r, { ilvl: 2, base: 'fang' }), makeItem(r, { ilvl: 2, base: 'claw' })], orb = () => [makeItem(r, { ilvl: 2, base: 'orb' }), makeItem(r, { ilvl: 2, base: 'bell' })];
  const fit = new Battle([mk(['rivet'], HALF, fang), foes()], { seed: 5, relics: ['fitted'] }), unfit = new Battle([mk(['rivet'], HALF, orb), foes()], { seed: 5, relics: ['fitted'] });
  assert(unit(fit, 'rivet').st.dmgPct >= 18 && unit(unfit, 'rivet').st.dmgPct < 18);
  const den = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), foes()], { seed: 5, relics: ['den'] }); assert(unit(den, 'zapkit').shield > 0 || unit(den, 'rivet').shield > 0 || unit(den, 'snowpup').shield > 0);
  const sub = makeMon(r, 'icecub', { aspect: null }), b = new Battle([mk(['zapkit'], HALF), mk(['magmite', 'cogling', 'dreglet'], HALF - 1)], { seed: 9, relics: ['understudy'], reserve: sub }); let g = 0; while (b.winner === null && g++ < 6000) b.tick();
  assert(b.units.some(u => u.team === 0 && u.mon === sub), 'the understudy never came on'); assert.equal(b.units.filter(u => u.team === 0).length, 2);
  for (const old in RELIC_WAS) { assert(!RELICS[old], old + ' is still a relic'); assert(RELICS[RELIC_WAS[old]], RELIC_WAS[old]); }
  assert.equal(typeof plain.drop, 'undefined'); assert.equal(plain.meter, undefined);
});
console.log(`${n} tests passed`);
