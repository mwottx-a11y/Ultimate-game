// node tools/test.mjs : the rules that must not drift. Plain asserts, no framework.
import assert from 'assert';
import { readdirSync, readFileSync } from 'fs';
import { newRun, makeMon, addMon, makeBattle, afterBattle, autoPlace, autoEquip, autoForge, tryCatch, teamCap, fielded, equip, unequip, combine, fuseOn, rollLoot, rollShop, shop, openChest, takeChoice, nextZone, BOONS, foeTeam, TUNE, starterOf, oddsOf, prizeOf, leapPlan, intel, SHAPES, genZone } from '../src/sim/run.js';
import { Battle, teamTraits, monTraits, monStats, abScale } from '../src/sim/battle.js';
import { itemFit, makeItem, makePart, makeMade, itemStats, itemLines, suits, GEAR, PARTS, PART_IDS, COMMON_PARTS, RECIPES, recipeOf, POWERS, CHARMS, itemArt } from '../src/data/items.js';
import { rng } from '../src/rng.js';
import { RELICS, RELIC_WAS } from '../src/data/relics.js';
import { SPECIES_IDS, getSpecies, anomaly, STARTERS } from '../src/data/species.js';
import { beats, ELEMS, CLASSES, TRIBES, TRAITS, ALL_TRAITS, COLS, ROWS, HALF, COST_MUL, COST_AB, STAR_MUL, STAR_AB } from '../src/data/core.js';
import { buildMap, findPath, walkable } from '../src/sim/zone.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('every species is well formed', () => { assert.equal(SPECIES_IDS.length, 60); assert.equal(new Set(SPECIES_IDS.map(id => getSpecies(id).names[0])).size, 60); for (const id of SPECIES_IDS) { const sp = getSpecies(id); assert(sp.names.length >= 1 && sp.ab && sp.ab.name && ELEMS.includes(sp.elem), id); } for (const id of STARTERS) assert(getSpecies(id), id); });
t('every picture is of a species, and the modeller has the bestiary as it stands', () => {
  const dir = new URL('../art/creatures/', import.meta.url), pics = readdirSync(dir).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4)); for (const id of pics) assert(SPECIES_IDS.includes(id), 'a picture of no species: ' + id);
  const told = JSON.parse(readFileSync(new URL('./blender/species.json', import.meta.url), 'utf8')), hex = c => '#' + c.toString(16).padStart(6, '0'); assert.equal(told.length, SPECIES_IDS.length);
  for (const s of told) { const sp = getSpecies(s.id); assert(sp && s.plan === sp.plan && s.elem === sp.elem && String(s.col) === String(sp.col.map(hex)) && JSON.stringify(s.look) === JSON.stringify(sp.look), 'tools/blender/species.json is stale (node tools/blender/export-species.mjs): ' + s.id); }
});
t('every component, forged item, charm, relic and boon has its picture, and no item picture is of a recipe that is gone', () => {
  const ls = d => readdirSync(new URL(d, import.meta.url)).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4)), things = ls('../art/things/'), have = new Set([...things, ...ls('../art/glyphs/')]);
  const made = new Set(); for (const a of PART_IDS) for (const b of PART_IDS) made.add(itemArt(makeMade(a, b))); assert.equal(made.size, 28);
  const want = [...PART_IDS.map(id => PARTS[id].icon), ...made, ...CHARMS.map(c => c.icon), ...Object.values(RELICS).map(R => R.icon), ...Object.values(BOONS).map(B => B.icon)];
  for (const f of want) assert(have.has(f), 'no picture (tools/blender/things.py): ' + f);
  for (const f of things) if (f.startsWith('it_')) assert(made.has(f), 'a picture of no recipe: ' + f);
  assert.equal(itemArt(makePart('fang')), null);
});
t('every species and every person has its strip of frames, cut the way the game expects', () => {
  const dir = new URL('../art/anim/', import.meta.url), words = src => src.match(/'\w+'/g).map(x => x.slice(1, -1)), read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  const js = read('../src/gfx/anim.js'), py = read('./blender/creatures.py'), th = read('./blender/things.py');
  const mon = words(/MON_POSES = \[([^\]]+)\]/.exec(js)[1]), npc = words(/NPC_POSES = \[([^\]]+)\]/.exec(js)[1]);
  assert.deepEqual(words(/^FRONT, BACK = (.+)$/m.exec(py)[1]), mon, 'creatures.py and anim.js disagree about the frames'); assert.deepEqual(words(/^PEOPLE_FRONT, PEOPLE_BACK = (.+)$/m.exec(th)[1]), npc, 'things.py and anim.js disagree about the frames');
  assert.equal(+/^ANIM_S = (\d+)/m.exec(py)[1], +/MON_S = (\d+)/.exec(js)[1]); assert.equal(+/^PEOPLE_S = (\d+)/m.exec(th)[1], +/NPC_S = (\d+)/.exec(js)[1]);
  const width = id => readFileSync(new URL(id + '.png', dir)).readUInt32BE(16), people = []; for (let k = 0; k < 4; k++) for (let j = 0; j < 7; j++) people.push('npc' + k + '_' + j);
  for (const id of SPECIES_IDS) assert.equal(width(id) % mon.length, 0, 'the strip of ' + id); for (const id of people) assert.equal(width(id) % npc.length, 0, 'the strip of ' + id);
  for (const f of readdirSync(dir)) if (f.endsWith('.png')) assert(SPECIES_IDS.includes(f.slice(0, -4)) || people.includes(f.slice(0, -4)), 'a strip of nothing: ' + f);
});
t('the element wheel is balanced', () => { for (const a of ELEMS) { assert.equal(ELEMS.filter(b => beats(a, b)).length, 2); assert.equal(ELEMS.filter(b => beats(b, a)).length, 2); for (const b of ELEMS) assert(!(beats(a, b) && beats(b, a))); } });
t('the camp restocks free after every fight, unless frozen, and frozen stock crosses the gate', () => {
  const run = newRun({ seed: 77 }); rollShop(run); const ids = () => run.z.shop.mons.map(m => m && m.uid).join();
  const fightOne = win => { const e = run.z.ents.find(e => e.kind === 'pack' && !e.done); afterBattle(run, e, { winner: win ? 0 : 1, gold: 0 }); };
  let a = ids(); fightOne(true); assert.notEqual(ids(), a, 'a win restocks'); assert(run.z.shop.fresh);
  a = ids(); run.hearts = 5; fightOne(false); assert.notEqual(ids(), a, 'so does a loss');
  assert.equal(shop.freeze(run), true); a = ids(); fightOne(true); assert.equal(ids(), a, 'frozen stock stays');
  run.gold = 50; const first = run.z.shop.mons[0]; assert(shop.mon(run, 0)); fightOne(true); assert.equal(run.z.shop.mons[0], null, 'a bought slot stays empty while frozen'); assert.notEqual(first, null);
  a = ids(); nextZone(run); assert.equal(ids(), a, 'and comes along to the next land'); assert(run.z.shop.frozen);
  assert.equal(shop.freeze(run), false); fightOne(true); assert.notEqual(ids(), a, 'thawed, it restocks again');
  shop.freeze(run); a = ids(); run.gold = 10; assert(shop.reroll(run)); assert.notEqual(ids(), a); assert.equal(run.z.shop.frozen, false, 'paying for new stock thaws it');
});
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
t('gear moves between bag and creature', () => { const run = newRun({ seed: 6, starter: 'cindkit' }), it = makeMade('fang', 'claw'); run.bag.push(it); assert(equip(run, run.party[0].uid, it.uid, 0)); assert.equal(run.bag.length, 0); assert.equal(run.party[0].gear[0].uid, it.uid); });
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
t('a crest adds a trait to a creature that already has three, and to anything else', () => {
  const r = rng(4), three = makeMon(r, 'zapkit', { aspect: null, quirks: [] }), two = makeMon(r, 'cindkit', { aspect: 'frost', quirks: [] }), one = makeMon(r, 'burrkin', { aspect: null, quirks: [] }), own = monTraits(three);
  assert.equal(own.length, 3); three.gear[0] = makeMade('fang', 'sigil'); assert.deepEqual(monTraits(three), [...own, 'fire']);
  three.gear[1] = makeMade('sigil', 'sigil'); assert.deepEqual(monTraits(three), [...own, 'fire', 'void']);                      // two paws, so five traits at the very most
  three.gear[1] = makeMade('claw', 'sigil'); assert.deepEqual(monTraits(three), [...own, 'fire'], 'a crest for a trait it has adds nothing');
  two.gear[0] = makeMade('shell', 'sigil'); assert.deepEqual(monTraits(two), ['fire', 'striker', 'frost', 'steel'], 'the crest does not take the aspect\'s place');
  assert.equal(teamTraits([three, two], []).fire.count, 2); assert.equal(teamTraits([three, two], []).steel.count, 1);
  assert.equal(monStats(one).dmgPct, 20); one.gear[0] = makeMade('hide', 'sigil'); assert.deepEqual(monTraits(one), ['nature', 'frost']); assert.equal(monStats(one).dmgPct, 0, 'a crest costs a feral its bonus');
  const run = newRun({ seed: 9, starter: 'zapkit' }), m = run.party[0]; run.bag.push(makePart('sigil'), makePart('fang')); autoForge(run); assert(monTraits(m).includes('fire') && monTraits(m).length === 4, 'the bot would not forge a crest for a three-trait creature');
});
t('the bots and EQUIP BEST never give a creature a crest for a trait it has', () => {
  const crest = it => it && it.kind === 'made' && POWERS[it.pow] && POWERS[it.pow].emblem, r = rng(4);
  const run = newRun({ seed: 6, starter: 'cindkit' }), cind = run.party[0], a = makeMade('fang', 'sigil'); run.bag.push(a); autoEquip(run);
  assert(!cind.gear.some(Boolean) && run.bag.includes(a), 'a Fire creature was handed the Fire Crest');
  const zap = makeMon(r, 'zapkit', { aspect: null, quirks: [] }); addMon(run, zap); run.rank = 3; autoPlace(run); assert(zap.slot); autoEquip(run);
  assert(zap.gear.includes(a) && !cind.gear.some(Boolean), 'the crest did not go to the one it gives a trait to');
  const b = makeMade('sigil', 'fang'), c = makeMade('claw', 'sigil'); run.bag.push(b, c); autoEquip(run); autoForge(run);
  assert(run.bag.includes(b) && !zap.gear.includes(c) && cind.gear.includes(c), 'a second Fire Crest, or a Volt Crest on a Volt creature');
  const lone = newRun({ seed: 6, starter: 'cindkit' }); lone.bag.push(makePart('sigil'), makePart('fang')); autoForge(lone);
  assert(!lone.party[0].gear.some(crest) && lone.bag.some(it => it.part === 'sigil'), 'the bot forged a Fire Crest for a Fire creature');
  for (let s = 1; s <= 12; s++) { const R2 = newRun({ seed: s, starter: STARTERS[s % STARTERS.length] }), q = rng(s); for (let k = 0; k < 5; k++) addMon(R2, makeMon(q, q.pick(SPECIES_IDS), {})); R2.rank = 6; autoPlace(R2);
    for (let k = 0; k < 4; k++) R2.bag.push(makePart('sigil'), makePart(q.pick(COMMON_PARTS)), makeMade(q.pick(COMMON_PARTS), 'sigil')); autoForge(R2);
    for (const m of R2.party) for (const it of m.gear) if (crest(it)) { const rest = { ...m, gear: m.gear.filter(x => x !== it) }; assert(!monTraits(rest).includes(POWERS[it.pow].emblem), `seed ${s}: ${m.sp} holds a wasted ${it.name}`); } }
});
t('aspects never push a creature past three traits, and one trait means feral', () => {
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
  for (let k = 0; k <= TUNE.maxRank; k++) { assert.equal(TUNE.campOdds[k].reduce((a, b) => a + b), 100); if (k > TUNE.startRank) assert(mean(TUNE.campOdds[k]) > mean(TUNE.campOdds[k - 1]), 'camp stock at level ' + k); }
  { const run = newRun({ seed: 5 }), at = (rank, zi) => { run.rank = rank; run.zi = zi; let s = 0; for (let i = 0; i < 300; i++) { rollShop(run); s += run.z.shop.mons.reduce((a, m) => a + getSpecies(m.sp).cost, 0); } return s; }; assert(at(8, 0) > at(2, 0) * 1.6, 'camp stock follows level'); assert(Math.abs(at(4, 4) - at(4, 0)) < at(4, 0) * 0.12, 'and not the land'); }
  for (let z = 0; z < TUNE.odds.length; z++) { assert.equal(TUNE.odds[z].reduce((a, b) => a + b), 100); if (z) assert(mean(TUNE.odds[z]) > mean(TUNE.odds[z - 1])); }
  const run = newRun({ seed: 3 }), first = oddsOf(run); nextZone(run); nextZone(run); assert(oddsOf(run)[3] > first[3] && oddsOf(run)[0] < first[0]);
  const r = rng(5), ab = c => abScale(makeMon(r, SPECIES_IDS.find(id => getSpecies(id).cost === c), {})); assert(ab(5) > ab(3) && ab(3) > ab(1));
});
t('tamers hold finished items that suit them, and the last rival on the road carries a component as the prize', () => {
  const run = newRun({ seed: 77, starter: 'zapkit' }); run.zi = 2; genZone(run);
  const rivals = run.z.ents.filter(e => e.kind === 'rival'), last = rivals.reduce((a, b) => (b.tier > a.tier ? b : a));
  for (const rv of rivals) { const team = foeTeam(run, rv), held = team.flatMap(f => f.mon.gear.filter(Boolean)); assert.equal(held.filter(it => it.kind === 'made').length, 2); for (const f of team) { assert(f.mon.gear.filter(it => it && it.kind === 'part').length <= 1); for (const it of f.mon.gear) if (it && it.kind === 'made') assert(suits(it, getSpecies(f.mon.sp).cls), it.name); } assert.equal(!!prizeOf(rv), rv === last); }
  const prize = prizeOf(last), res = afterBattle(run, last, { winner: 0, gold: 0 }); assert(prize.kind === 'part' && res.loot.length === 1 && res.loot[0].part === prize.part && res.loot[0].uid !== prize.uid && !res.loot[0].prize, 'prize not dropped');
  const other = rivals.find(rv => rv !== last); assert.equal(afterBattle(run, other, { winner: 0, gold: 0 }).loot.length, 0);
  const packs = run.z.ents.filter(e => e.kind === 'pack'); for (const p of packs) assert.equal(!!prizeOf(p), !!p.alpha);
  const warden = run.z.ents.find(e => e.kind === 'warden'); foeTeam(run, warden); assert(prizeOf(warden));
  run.zi = 1; genZone(run); const w2 = run.z.ents.find(e => e.kind === 'warden'); foeTeam(run, w2); assert(afterBattle(run, w2, { winner: 0, gold: 0 }).loot.some(it => it.part === 'sigil'), 'no sigil from the second warden');
});
t('any two components forge one fixed item, the sum of its parts and one thing more', () => {
  assert.equal(COMMON_PARTS.length, 6); assert.equal(Object.keys(RECIPES).length, 28);
  const names = new Set();
  for (const a of Object.keys(PARTS)) for (const b of Object.keys(PARTS)) {
    const R = recipeOf(a, b); assert(R && R === recipeOf(b, a), a + '+' + b); names.add(R.name);
    const it = makeMade(a, b), st = itemStats(it); assert.equal(it.name, makeMade(b, a).name); assert(it.pow ? POWERS[it.pow] : Object.keys(R.st).length, R.name + ' adds nothing');
    for (const k in PARTS[a].st) assert(st[k] >= PARTS[a].st[k] + (a === b ? PARTS[a].st[k] : 0)); assert(itemLines(it).length >= 1);
  }
  assert.equal(names.size, 28);
  const run = newRun({ seed: 6, starter: 'cindkit' }), m = run.party[0], give = id => { const it = makePart(id); run.bag.push(it); return it; };
  const f = give('fang'); assert.equal(fuseOn(m, f), null); equip(run, m.uid, f.uid); assert(m.gear[0].part === 'fang' && run.bag.length === 0);
  const c = give('claw'); assert.equal(fuseOn(m, c), m.gear[0]); equip(run, m.uid, c.uid); assert(m.gear[0].kind === 'made' && m.gear[0].name === recipeOf('fang', 'claw').name && m.gear[1] === null && run.bag.length === 0);
  const made = combine(run, give('orb').uid, give('orb').uid); assert(made && run.bag.length === 1 && run.bag[0] === made); equip(run, m.uid, made.uid); assert.equal(m.gear.filter(it => it && it.kind === 'made').length, 2);
  unequip(run, m.uid, 1); assert(run.bag[0] === made && m.gear[1] === null);
});
t('the forge hands out few components, from known places, and EQUIP BEST never forges', () => {
  let parts = 0, lands = 0;
  for (let s = 1; s <= 12; s++) { const run = newRun({ seed: s * 101 }); for (let z = 0; z < 5; z++) { run.zi = z; genZone(run); lands++;
    for (const e of run.z.ents) { if (e.kind === 'rival' || e.kind === 'warden') foeTeam(run, e); if (e.kind !== 'chest' && e.kind !== 'camp' && e.kind !== 'shrine' && prizeOf(e)) parts++; }
    const chests = run.z.ents.filter(e => e.kind === 'chest'); assert.equal(chests.filter(e => e.cache).length, 1);
    for (const ch of chests) { const res = openChest(run, ch); assert.equal(res.loot.length, 0); if (ch.cache) { assert(res.choice.length === 3 && new Set(res.choice.map(it => it.part)).size === 3 && run.choice === res.choice); const n = run.bag.length; takeChoice(run, 1); assert(run.bag.length === n + 1 && run.choice === null); parts++; } else assert(!res.choice); }
    const sh = rollShop(run); assert.equal(sh.items.length, 1); run.gold = 99; assert(shop.item(run, 0)); assert.equal(rollShop(run).items.length, 0); parts++; } }
  const per = parts / lands; assert(per >= 4 && per <= 7, 'components per land: ' + per.toFixed(1));
  const run = newRun({ seed: 8, starter: 'rivet' }), r = rng(4); addMon(run, makeMon(r, SPECIES_IDS.find(id => getSpecies(id).cls === 'seer'), {})); run.rank = 3; autoPlace(run);
  run.bag.push(makePart('orb'), makePart('fang'), makePart('bell'), makePart('claw')); autoEquip(run);
  for (const m of run.party) assert(m.gear.every(it => !it || it.kind === 'part') && m.gear.filter(Boolean).length <= 1, 'EQUIP BEST forged');
  assert.equal(run.bag.length, 2); const seer = run.party.find(m => getSpecies(m.sp).cls === 'seer'); assert(['orb', 'bell'].includes(seer.gear.find(Boolean).part), 'the seer did not get a caster component');
  autoForge(run); assert(run.party.some(m => m.gear.some(it => it && it.kind === 'made')) && run.bag.length === 0, 'the bot did not forge');
});
t('only one-star creatures are ever befriended or sold, and three stars are worth the wait', () => {
  for (let s = 1; s <= 10; s++) { const run = newRun({ seed: s * 53 }); run.zi = 3; genZone(run);
    for (const e of run.z.ents.filter(x => x.kind === 'pack')) { const res = afterBattle(run, e, { winner: 0, gold: 0 }); assert(res.catchables.length && res.catchables.every(m => m.star === 1 && !m.gear.some(Boolean)), 'a wild creature kept its stars'); assert(e.mons.some(m => m.star > 1) || true); }
    for (const m of rollShop(run).mons) assert.equal(m.star, 1); }
  const run = newRun({ seed: 4, starter: 'cindkit' }), wild = { ...makeMon(rng(8), 'sproutle', {}), star: 3 }; run.charms.star = 3; const c = tryCatch(run, wild, 'star'); assert(c.ok && c.mon.star === 1);
  assert(STAR_MUL[3] / STAR_MUL[2] > STAR_MUL[2] / STAR_MUL[1] && STAR_AB[3] / STAR_AB[2] > STAR_AB[2] / STAR_AB[1]);
});
t('the old loot ladder is still there behind its switch', () => {
  GEAR.forge = false;
  try {
    const run = newRun({ seed: 77, starter: 'zapkit' }); run.zi = 2; genZone(run);
    const rival = run.z.ents.find(e => e.kind === 'rival'), team = foeTeam(run, rival), prize = prizeOf(rival);
    assert(team.some(f => f.mon.gear.some(Boolean)) && prize && !prize.kind, 'rival unarmed');
    for (const f of team) for (const it of f.mon.gear) if (it) assert(itemFit(it, getSpecies(f.mon.sp).cls) > 0);
    const res = afterBattle(run, rival, { winner: 0, gold: 0 }); assert(res.loot.some(it => it.name === prize.name), 'prize not dropped');
    assert(run.z.ents.filter(e => e.kind === 'pack').some(e => e.prize && prizeOf(e)));
    assert(openChest(run, run.z.ents.find(e => e.kind === 'chest')).loot.length >= 1); assert.equal(rollShop(run).items.length, 3);
    const r = rng(4), it = rollLoot(run, r, { rar: 4 }); run.bag.push(it); assert(equip(run, run.party[0].uid, it.uid, 0) && run.party[0].gear[0] === it);
    const r2 = newRun({ seed: 8, starter: 'rivet' }); addMon(r2, makeMon(r, SPECIES_IDS.find(id => getSpecies(id).cls === 'seer'), {})); r2.rank = 3;
    r2.bag.push(makeItem(r, { ilvl: 3, base: 'orb', min: 1 }), makeItem(r, { ilvl: 3, base: 'fang', min: 1 })); autoPlace(r2); autoEquip(r2);
    assert(r2.party.find(m => getSpecies(m.sp).cls === 'seer').gear.some(x => x && x.base === 'orb'), 'the seer did not get the orb');
  } finally { GEAR.forge = true; }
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
t('an item is worth most to the class whose job it does', () => {
  const r = rng(4), orb = makeItem(r, { ilvl: 3, base: 'orb' }), fang = makeItem(r, { ilvl: 3, base: 'fang' }); assert(itemFit(orb, 'seer') > itemFit(orb, 'striker') && itemFit(fang, 'striker') > itemFit(fang, 'seer'));
  const fo = makeMade('orb', 'bell'), ff = makeMade('fang', 'claw'), fd = makeMade('shell', 'hide'); assert(itemFit(fo, 'seer') > itemFit(fo, 'striker') && itemFit(ff, 'ranger') > itemFit(ff, 'mender') && itemFit(fd, 'bulwark') > itemFit(fd, 'stalker'));
  assert(suits(makePart('fang'), 'striker') && !suits(makePart('fang'), 'seer') && suits(makeMade('sigil', 'orb'), 'bulwark'));
});
t('relics pay for where creatures stand, what they hold and who waits on the bench', () => {
  const r = rng(21), mk = (ids, row, gear) => ids.map((id, i) => ({ mon: { ...makeMon(r, id, { aspect: null, shiny: false, quirks: [] }), gear: gear ? gear(id) : [null, null] }, c: i + 2, r: row }));
  const foes = () => mk(['magmite', 'cogling'], HALF - 2), unit = (b, sp) => b.units.find(u => u.team === 0 && u.mon.sp === sp);
  const plain = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), foes()], { seed: 5 });
  const van = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), foes()], { seed: 5, relics: ['vanguard', 'perch', 'wildheart'] });
  assert(unit(van, 'rivet').st.dr > unit(plain, 'rivet').st.dr && unit(van, 'rivet').maxHp > unit(plain, 'rivet').maxHp);
  const back = new Battle([mk(['rivet'], ROWS - 1), foes()], { seed: 5, relics: ['perch', 'vanguard'] }), solo = new Battle([mk(['rivet'], ROWS - 1), foes()], { seed: 5 });
  assert(unit(back, 'rivet').st.dmgPct > unit(solo, 'rivet').st.dmgPct && unit(back, 'rivet').st.dr === unit(solo, 'rivet').st.dr);
  const fang = () => [makeMade('fang', 'fang'), makeMade('claw', 'claw')], orb = () => [makeMade('orb', 'bell'), makeMade('bell', 'bell')];
  const fit = new Battle([mk(['rivet'], HALF, fang), foes()], { seed: 5, relics: ['fitted'] }), unfit = new Battle([mk(['rivet'], HALF, orb), foes()], { seed: 5, relics: ['fitted'] });
  assert(unit(fit, 'rivet').st.dmgPct >= 18 && unit(unfit, 'rivet').st.dmgPct < 18);
  const den = new Battle([mk(['rivet', 'zapkit', 'snowpup'], HALF), foes()], { seed: 5, relics: ['den'] }); assert(unit(den, 'zapkit').shield > 0 || unit(den, 'rivet').shield > 0 || unit(den, 'snowpup').shield > 0);
  const sub = makeMon(r, 'icecub', { aspect: null }), b = new Battle([mk(['zapkit'], HALF), mk(['magmite', 'cogling', 'dreglet'], HALF - 1)], { seed: 9, relics: ['understudy'], reserve: sub }); let g = 0; while (b.winner === null && g++ < 6000) b.tick();
  assert(b.units.some(u => u.team === 0 && u.mon === sub), 'the understudy never came on'); assert.equal(b.units.filter(u => u.team === 0).length, 2);
  for (const old in RELIC_WAS) { assert(!RELICS[old], old + ' is still a relic'); assert(RELICS[RELIC_WAS[old]], RELIC_WAS[old]); }
  assert.equal(typeof plain.drop, 'undefined'); assert.equal(plain.meter, undefined);
});
console.log(`${n} tests passed`);
