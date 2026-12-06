// Finds the foe trim (TUNE.foeMul) at which the plain AUTO bot, with the game's own hearts, wins each kind of fight
// at a chosen rate: gently in the first land, where there is little yet to decide with, and firmly after it.
//   node tools/tune.mjs [iterations] [runs per iteration] [hearts]
// Given more hearts than the game's five, the bot carries weaker teams further, so the late lands are fitted to the
// teams a better-than-autopilot player brings there and not only to the autopilot's luckiest runs.
// Paste the printed table into src/sim/run.js. Later lands only see the runs that got there, as players do.
import { playRun } from './bot.mjs';
import { TUNE } from '../src/sim/run.js';
const iters = +process.argv[2] || 8, runs = +process.argv[3] || 150, hearts = +process.argv[4] || 0;
const target = { pack: [0.95, 0.84, 0.82, 0.8, 0.8], rival: [0.9, 0.72, 0.7, 0.68, 0.68], warden: [0.85, 0.62, 0.6, 0.58, 0.56] };
for (let it = 0; it < iters; it++) {
  const st = {}; let won = 0;
  for (let i = 0; i < runs; i++) { const run = playRun(9000 + (it * runs + i) * 7919, { zones: TUNE.zones, hearts, onResult: (run, e, res) => { const k = e.kind + run.zi, s = st[k] || (st[k] = [0, 0]); s[0]++; if (res.win) s[1]++; } }); if (run.won) won++; }
  const line = [];
  for (const kind of ['pack', 'rival', 'warden']) for (let z = 0; z < TUNE.zones; z++) { const s = st[kind + z]; if (!s || s[0] < 8) continue; const w = s[1] / s[0]; line.push(`${kind[0]}${z + 1} ${(w * 100).toFixed(0)}%`); TUNE.foeMul[kind][z] = Math.round(TUNE.foeMul[kind][z] * Math.exp((it < iters - 2 ? 0.5 : 0.25) * (w - target[kind][z])) * 100) / 100; }
  console.log(`#${it + 1} won ${(won / runs * 100).toFixed(0)}% `, line.join('  '));
}
console.log(`foeMul: { pack: [${TUNE.foeMul.pack.join(', ')}], rival: [${TUNE.foeMul.rival.join(', ')}], warden: [${TUNE.foeMul.warden.join(', ')}] },`);
