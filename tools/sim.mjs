// Headless balance bot: plays whole expeditions with a plain greedy policy and reports how they went.
//   node tools/sim.mjs [runs] [ascension] [verbose]
import { newRun, makeBattle, afterBattle, autoPlace, autoEquip, tryCatch, wouldMerge, partyFull, release, monPower, rollShop, shop, monPrice, openChest, shrineBoons, takeBoon, takeRelic, nextZone, teamCap, fielded, TUNE, BOONS, traitsOf } from '../src/sim/run.js';
import { getSpecies, STARTERS } from '../src/data/species.js';
import { TPS } from '../src/sim/battle.js';

const runs = +process.argv[2] || 40, asc = +process.argv[3] || 0, verbose = !!process.argv[4];
const stat = {}, bump = (k, win, ticks) => { const s = stat[k] || (stat[k] = { n: 0, w: 0, t: 0 }); s.n++; s.w += win ? 1 : 0; s.t += ticks; };
let wins = 0, zoneSum = 0; const reach = [0, 0, 0, 0, 0, 0], heartsAt = [0, 0, 0, 0, 0, 0], sizeAt = [0, 0, 0, 0, 0, 0], star2At = [0, 0, 0, 0, 0, 0];

function fight(run, e) {
  autoEquip(run); autoPlace(run);
  const b = makeBattle(run, e); let guard = 0;
  while (b.winner === null && guard++ < 5000) { b.tick(); if (b.meter >= 1) b.drop(0); }
  const sum = b.summary(), res = afterBattle(run, e, sum);
  bump(`z${run.zi} ${e.kind}`, res.win, sum.ticks);
  return res;
}
function makeRoom(run, mon) {
  if (!partyFull(run) || wouldMerge(run, mon)) return true;
  const counts = {}; for (const m of run.party) counts[m.sp + m.star] = (counts[m.sp + m.star] || 0) + 1;
  const c = run.party.filter(m => !m.slot && counts[m.sp + m.star] < 2).sort((a, b) => monPower(a) - monPower(b))[0];
  if (!c || monPower(c) > monPower(mon)) return false;
  release(run, c.uid); return true;
}
function befriend(run, res) {
  let n = run.relics.includes('duet') ? 2 : 1;
  const list = res.catchables.slice().sort((a, b) => (wouldMerge(run, b) ? 10 : 0) + getSpecies(b.sp).cost + b.star * 2 - ((wouldMerge(run, a) ? 10 : 0) + getSpecies(a.sp).cost + a.star * 2));
  for (const m of list) {
    if (n <= 0) break; if (!makeRoom(run, m)) continue;
    for (let t = 0; t < 3; t++) { const charm = run.charms.star > 0 && getSpecies(m.sp).cost >= 4 ? 'star' : run.charms.silver > 0 && getSpecies(m.sp).cost >= 3 ? 'silver' : run.charms.twine > 0 ? 'twine' : null; if (!charm) break; const c = tryCatch(run, m, charm, t); if (c && c.ok) { n--; break; } }
  }
}
function camp(run) {
  if (!run.z.shop) rollShop(run);
  for (let pass = 0; pass < 3; pass++) {
    const s = run.z.shop;
    s.mons.forEach((m, i) => { if (m && (wouldMerge(run, m) || (run.party.length < teamCap(run) + 2 && run.gold >= monPrice(m) + 4))) if (makeRoom(run, m)) shop.mon(run, i); });
    if (run.charms.twine < 3) shop.charm(run, 'twine');
    if (run.hearts < run.maxHearts - 1 && run.gold >= 12) shop.heal(run);
    while (run.gold >= 14 && run.rank < TUNE.maxRank) shop.xp(run);
    if (run.gold >= 16) shop.reroll(run); else break;
  }
}
for (let i = 0; i < runs; i++) {
  const run = newRun({ seed: 1000 + i * 7919, starter: STARTERS[i % STARTERS.length], asc });
  let safety = 0;
  while (!run.over && safety++ < 40) {
    const z = run.z, order = z.ents.filter(e => e.kind !== 'camp' && e.kind !== 'warden').sort((a, b) => a.x - b.x); let k = 0; camp(run);
    for (const e of order) {
      if (run.over) break; if (++k === Math.ceil(order.length / 2)) camp(run);
      if (e.kind === 'chest') openChest(run, e);
      else if (e.kind === 'shrine') { const boons = shrineBoons(run, e), b = boons.find(x => !BOONS[x.id].can || BOONS[x.id].can(run)) || boons[0]; const P = BOONS[b.id].pick, tgt = P ? fielded(run).filter(P).sort((a, c) => monPower(c) - monPower(a))[0] : null; if (!P || tgt) takeBoon(run, e, b, tgt && tgt.uid); }
      else { let res = fight(run, e), tries = 0; while (!res.win && !run.over && (e.kind === 'rival' || tries++ < 1)) res = fight(run, e); if (res.win && e.kind === 'pack') befriend(run, res); }
    }
    if (run.over) break;
    camp(run);
    const w = z.ents.find(e => e.kind === 'warden'); let res = fight(run, w); while (!res.win && !run.over) res = fight(run, w);
    if (run.over) break;
    takeRelic(run, res.relics[0]);
    const zi = Math.min(5, run.zi); reach[zi]++; heartsAt[zi] += run.hearts; sizeAt[zi] += fielded(run).length; star2At[zi] += run.party.filter(m => m.star >= 2).length;
    if (verbose) console.log(`run ${i} cleared zone ${run.zi + 1}: hearts ${run.hearts} rank ${run.rank} gold ${run.gold} team ${fielded(run).map(m => getSpecies(m.sp).names[m.star - 1] + '★'.repeat(m.star) + 'L' + m.lvl).join(', ')} | ${Object.entries(traitsOf(run)).filter(([, v]) => v.tier >= 0).map(([k, v]) => k + v.count).join(' ')}`);
    if (run.zi >= TUNE.zones + 2) break;
    nextZone(run);
  }
  if (run.won) wins++; zoneSum += run.stats.zones;
}
console.log(`\n${runs} runs at ascension ${asc}: won ${(wins / runs * 100).toFixed(0)}%, average zones cleared ${(zoneSum / runs).toFixed(2)}`);
console.log('zone  cleared  hearts  fielded  ★2+');
for (let z = 0; z < 6; z++) if (reach[z]) console.log(`  ${z + 1}    ${(reach[z] / runs * 100).toFixed(0).padStart(4)}%   ${(heartsAt[z] / reach[z]).toFixed(1)}     ${(sizeAt[z] / reach[z]).toFixed(1)}     ${(star2At[z] / reach[z]).toFixed(1)}`);
console.log('\nfight        n    win%   seconds');
for (const k of Object.keys(stat).sort()) { const s = stat[k]; console.log(`${k.padEnd(12)} ${String(s.n).padStart(4)}  ${(s.w / s.n * 100).toFixed(0).padStart(4)}%  ${(s.t / s.n / TPS).toFixed(1).padStart(6)}`); }
