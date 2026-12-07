// Headless balance bot: plays whole expeditions and reports how they went.
//   node tools/sim.mjs [runs] [ascension] [policy: auto | careless | careful] [hearts] [first seed]
// COLLECT=1 makes the bot go after stars: it befriends and buys another of what it already owns before anything new.
// COLLECT=2 also has it roll the camp's stock for the two species it holds most of, ahead of buying levels.
// COLLECT=4 is the slow roll: as 2, but only for Common and Uncommon creatures, and it buys no level while one is short of three stars.
// COLLECT=3 is the patient collector: levels first, an owned species only with gold to spare, and spare gold buys new stock.
// COLLECT=5 is one pet: the plain bot, which also takes every copy shown of the one Common or Uncommon creature it holds most of.
// Giving it more hearts than the game does (say 99) shows the whole difficulty curve, since no run ends early.
import { playRun } from './bot.mjs';
import { fielded, TUNE, traitsOf } from '../src/sim/run.js';
import { getSpecies } from '../src/data/species.js';
import { TPS } from '../src/sim/battle.js';

const runs = +process.argv[2] || 40, asc = +process.argv[3] || 0, policy = process.argv[4] || 'auto', hearts = +process.argv[5] || 0, seed0 = +process.argv[6] || 0, verbose = !!process.env.VERBOSE;
const stat = {}, bump = (k, win, ticks) => { const s = stat[k] || (stat[k] = { n: 0, w: 0, t: 0 }); s.n++; s.w += win ? 1 : 0; s.t += ticks; };
let wins = 0, zoneSum = 0; const reach = [0, 0, 0, 0, 0, 0], heartsAt = [0, 0, 0, 0, 0, 0], sizeAt = [0, 0, 0, 0, 0, 0], star2At = [0, 0, 0, 0, 0, 0], star3At = [0, 0, 0, 0, 0, 0], madeAt = [0, 0, 0, 0, 0, 0], lootAt = [0, 0, 0, 0, 0, 0];
for (let i = 0; i < runs; i++) {
  const run = playRun(1000 + (seed0 + i) * 7919, {
    asc, policy, hearts, zones: TUNE.zones, collect: +process.env.COLLECT || 0,
    onResult: (run, e, res, ticks) => bump(`land ${run.zi + 1} ${e.kind}`, res.win, ticks),
    onZone: run => { const zi = Math.min(5, run.zi); reach[zi]++; heartsAt[zi] += run.hearts; sizeAt[zi] += fielded(run).length; star2At[zi] += run.party.filter(m => m.star >= 2).length; star3At[zi] += run.party.filter(m => m.star >= 3).length; madeAt[zi] += run.party.reduce((a, m) => a + m.gear.filter(i => i && i.kind === 'made').length, 0); lootAt[zi] += run.stats.loot;
      if (verbose) console.log(`run ${i} cleared land ${run.zi + 1}: hearts ${run.hearts} level ${run.rank} gold ${run.gold} team ${fielded(run).map(m => getSpecies(m.sp).names[0] + '★'.repeat(m.star) + (m.gear.filter(Boolean).length ? '[' + m.gear.filter(Boolean).map(i => i.name).join(',') + ']' : '')).join(', ')} | ${Object.entries(traitsOf(run)).filter(([, v]) => v.tier >= 0).map(([k, v]) => k + v.count).join(' ')}`); },
  });
  if (run.won) wins++; zoneSum += run.stats.zones;
}
console.log(`\n${runs} runs, ascension ${asc}, ${policy}${hearts ? `, ${hearts} hearts` : ''}: won ${(wins / runs * 100).toFixed(0)}%, average lands cleared ${(zoneSum / runs).toFixed(2)}`);
console.log('land  cleared  hearts  fielded  ★2+   ★3   forged  drops so far');
for (let z = 0; z < 6; z++) if (reach[z]) console.log(`  ${z + 1}    ${(reach[z] / runs * 100).toFixed(0).padStart(4)}%   ${(heartsAt[z] / reach[z]).toFixed(1)}     ${(sizeAt[z] / reach[z]).toFixed(1)}     ${(star2At[z] / reach[z]).toFixed(1)}   ${(star3At[z] / reach[z]).toFixed(2)}   ${(madeAt[z] / reach[z]).toFixed(1)}     ${(lootAt[z] / reach[z]).toFixed(1)}`);
console.log('\nfight            n    win%   seconds');
for (const k of Object.keys(stat).sort()) { const s = stat[k]; console.log(`${k.padEnd(16)} ${String(s.n).padStart(4)}  ${(s.w / s.n * 100).toFixed(0).padStart(4)}%  ${(s.t / s.n / TPS).toFixed(1).padStart(6)}`); }
