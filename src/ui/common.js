// Things every scene needs: the band follows the team, runs end the same way, evolutions get a fanfare.
import { G, C, txt, btn, modal, monTile, monName, panel } from './kit.js';
import { sheet } from './panels.js';
import { fielded, renownFor, TUNE } from '../sim/run.js';
import { getSpecies, spName } from '../data/species.js';
import { ELEM } from '../data/core.js';
import { save, persist, clearRun, saveRun } from '../save.js';
import { BIOMES } from '../sim/zone.js';

// Your team is the band: each fielded creature adds its element's genre to the mix, weighted by how strong it is.
// The strongest creature's element calls the tune.
export function syncMix(run, o = {}) {
  const w = {}; let best = null, bv = 0;
  for (const m of fielded(run)) {
    const sp = getSpecies(m.sp), v = sp.cost * m.star * (1 + 0.03 * m.lvl);
    w[sp.elem] = (w[sp.elem] || 0) + v; if (m.aspect) w[m.aspect] = (w[m.aspect] || 0) + v * 0.5; if (sp.anomaly) w.mod = (w.mod || 0) + v * 0.6;
    if (v > bv) { bv = v; best = sp.elem; }
  }
  if (!best) { best = BIOMES[run.z.biome].elems[0]; w[best] = 1; }
  G.audio.setMix(w, { first: best, now: o.now });
}
export function zoneSong(run) { syncMix(run, { now: true }); G.audio.newSong(run.z.songSeed, { intro: true }); G.cond.setMeter(run.z.meter[0], run.z.meter[1]); }
export function keep(run) { if (run && !run.over) saveRun(run); }

// A creature evolved: show the new form, big, once per merge.
export function celebrate(scene, run, merges, done) {
  const list = (merges || []).slice(), next = () => {
    const mg = list.shift(); if (!mg) { if (done) done(); return; }
    const mon = run.party.find(m => m.uid === mg.uid) || { sp: mg.sp, star: mg.star, lvl: 1 }, sp = getSpecies(mg.sp), m = scene.m;
    const c = modal(scene, { dim: 0.8, depth: 90 }), col = ELEM[sp.elem];
    G.audio.sfx('fuse'); G.world.flash(col.c, 0.5); G.world.haptic(40);
    const rays = scene.add.image(m.cx, m.UH * 0.42, 'atlas', 'glow').setScale(14).setTint(col.c).setAlpha(0.5); c.add(rays);
    scene.tweens.add({ targets: rays, scale: 17, alpha: 0.25, duration: 700, yoyo: true, repeat: -1 });
    txt(scene, c, m.cx, m.UH * 0.42 - 110, mg.star === 3 ? 'FINAL FORM!' : 'EVOLVED!', 30, C.gold, 0.5, 0.5, { bold: true });
    const spr = scene.add.image(m.cx, m.UH * 0.42, 'atlas', G.atlas.mon(mon)).setScale(1); c.add(spr);
    scene.tweens.add({ targets: spr, scale: 6, duration: 420, ease: 'Back.Out' });
    txt(scene, c, m.cx, m.UH * 0.42 + 96, spName(sp, mg.star), 22, col.css, 0.5, 0.5, { bold: true });
    txt(scene, c, m.cx, m.UH * 0.42 + 120, '★'.repeat(mg.star) + '  three became one', 13, C.dim);
    btn(scene, c, m.cx, m.UH * 0.42 + 170, 150, 38, 'WONDERFUL', () => { c.close(); next(); }, { fill: 0x2a4a30, border: 0xa7f070 });
  };
  next();
}

// The expedition is over, one way or another: bank the Renown and go home.
// bank the Renown once, whatever happens to the window that announces it
export function settle(run) {
  if (run.settled != null) return run.settled;
  const earned = run.settled = renownFor(run), st = save.stats; run.over = true;
  save.renown += earned; st.runs++; st.renown += earned; st.caught += run.stats.caught; st.battles += run.stats.battles; st.bestZone = Math.max(st.bestZone, run.stats.zones);
  run.newAsc = false; if (run.won) { st.wins++; if (run.asc >= save.maxAsc && save.maxAsc < 20) { save.maxAsc = run.asc + 1; run.newAsc = true; } }
  persist(); clearRun(); return earned;
}
export function endRun(scene, run, o = {}) {
  const earned = settle(run); G.run = null;
  const s = sheet(scene, run.won ? 'EXPEDITION COMPLETE' : o.quit ? 'EXPEDITION ABANDONED' : 'THE CHORUS FALLS SILENT', { h: 400, modal: true, color: run.won ? C.gold : C.red, border: run.won ? 0xffcd75 : 0xff5c7a });
  G.audio.sfx(run.won ? 'levelup' : 'die');
  const rows = [['Zones cleared', run.stats.zones], ['Battles won', `${run.stats.wins} / ${run.stats.battles}`], ['Creatures befriended', run.stats.caught], ['Evolutions', run.stats.merges], ['New to the codex', run.stats.newSpecies], ['Gold earned', run.stats.gold], ['Ascension', run.asc]];
  rows.forEach(([k, v], i) => { txt(scene, s.c, s.x + 8, s.y + 14 + i * 24, k, 13, C.dim, 0, 0.5); txt(scene, s.c, s.x + s.w - 8, s.y + 14 + i * 24, String(v), 14, C.text, 1, 0.5, { bold: true }); });
  run.party.filter(m => m.slot).slice(0, 8).forEach((mm, i) => monTile(scene, s.c, s.x + 22 + i * 40, s.y + 204, mm, 36));
  panel(scene, s.c, s.cx, s.y + 262, s.w, 44, 0x2a2650, 0xffcd75);
  txt(scene, s.c, s.cx, s.y + 262, `+${earned} RENOWN`, 22, C.gold, 0.5, 0.5, { bold: true });
  if (run.newAsc) txt(scene, s.c, s.cx, s.y + 296, `Ascension ${save.maxAsc} unlocked`, 12, C.pink);
  btn(scene, s.c, s.cx, s.y + s.h - 20, 180, 38, 'HOME', () => { s.close(); scene.scene.start('title'); }, { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
export const zoneTitle = run => `${run.zi + 1} · ${BIOMES[run.z.biome].name}${run.zi >= TUNE.zones ? ' (deep)' : ''}`;
