// Things every scene needs: the band follows the team, runs end the same way, a new star gets a fanfare.
import { G, C, txt, img, btn, box, modal, monTile, monName, panel } from './kit.js';
import { sheet, WIDE } from './panels.js';
import { fielded, renownFor, takeRelic, TUNE } from '../sim/run.js';
import { RELICS } from '../data/relics.js';
import { getSpecies, spName } from '../data/species.js';
import { ELEM } from '../data/core.js';
import { save, persist, clearRun, saveRun } from '../save.js';
import { BIOMES } from '../sim/zone.js';

// Your team is the band: each fielded creature adds its element's genre to the mix, weighted by how strong it is.
// The strongest creature's element calls the tune.
export function syncMix(run, o = {}) {
  const w = {}; let best = null, bv = 0;
  for (const m of fielded(run)) {
    const sp = getSpecies(m.sp), v = sp.cost * m.star;
    w[sp.elem] = (w[sp.elem] || 0) + v; if (m.aspect) w[m.aspect] = (w[m.aspect] || 0) + v * 0.5; if (sp.anomaly) w.mod = (w.mod || 0) + v * 0.6;
    if (v > bv) { bv = v; best = sp.elem; }
  }
  if (!best) { best = BIOMES[run.z.biome].elems[0]; w[best] = 1; }
  G.audio.setMix(w, { first: best, now: o.now });
}
export function zoneSong(run) { syncMix(run, { now: true }); G.audio.newSong(run.z.songSeed, { intro: true }); G.cond.setMeter(run.z.meter[0], run.z.meter[1]); }
export function keep(run) { if (run && !run.over) saveRun(run); }
// The relic a fallen warden owes. It is kept on the run until one is taken, so closing the game here loses nothing.
export function relicPick(scene, run, relics, done) {
  const s = sheet(scene, 'A RELIC FOR THE ROAD', { modal: true, w: WIDE, h: 270 }), cw = (s.w - 16) / 3, ch = 190;
  txt(scene, s.c, s.cx, s.y + 6, 'The warden yields. Take one; it lasts the whole expedition.', 11, C.dim);
  relics.forEach((id, i) => {
    const R = RELICS[id], x = s.x + i * (cw + 8), y = s.y + 22, g = scene.add.graphics(); box(g, x, y, cw, ch, 0x16142c, 0xffcd75); s.c.add(g);
    s.c.add(img(scene, null, x + 24, y + 28, R.icon, 3, R.tint || 0xffcd75));
    txt(scene, s.c, x + 48, y + 28, R.name, 13, C.gold, 0, 0.5, { bold: true, wrap: cw - 54 }); txt(scene, s.c, x + 10, y + 58, R.d, 11, C.text, 0, 0, { wrap: cw - 20 });
    btn(scene, s.c, x + cw / 2, y + ch - 24, cw - 24, 34, 'TAKE', () => { takeRelic(run, id); s.close(); G.world.flash(0xffcd75, 0.4); keep(run); done(); }, { fill: 0x3a3020, border: 0xffcd75, sfx: 'levelup' });
  });
  return s;
}

// Three became one: show the creature, bigger, with its new star, once per merge.
export function celebrate(scene, run, merges, done) {
  const list = (merges || []).slice(), next = () => {
    const mg = list.shift(); if (!mg) { if (done) done(); return; }
    const mon = run.party.find(m => m.uid === mg.uid) || { sp: mg.sp, star: mg.star }, sp = getSpecies(mg.sp), m = scene.m;
    const c = modal(scene, { dim: 0.8, depth: 90 }), col = ELEM[sp.elem];
    G.audio.sfx('fuse'); G.world.flash(col.c, 0.5); G.world.haptic(40);
    const rays = img(scene, null, m.cx, m.UH * 0.42, 'glow', 14, col.c).setAlpha(0.5); c.add(rays);
    scene.tweens.add({ targets: rays, scale: 17 * rays.u, alpha: 0.25, duration: 700, yoyo: true, repeat: -1 });
    txt(scene, c, m.cx, m.UH * 0.42 - 104, mg.star === 3 ? 'THREE STARS!' : 'TWO STARS!', 30, C.gold, 0.5, 0.5, { bold: true });
    const spr = img(scene, null, m.cx, m.UH * 0.42, G.atlas.mon(mon), 1); c.add(spr);
    scene.tweens.add({ targets: spr, scale: 5 * spr.u, duration: 420, ease: 'Back.Out' });
    txt(scene, c, m.cx, m.UH * 0.42 + 84, spName(sp, mg.star), 22, col.css, 0.5, 0.5, { bold: true });
    txt(scene, c, m.cx, m.UH * 0.42 + 106, '★'.repeat(mg.star) + '  three became one', 13, C.dim);
    btn(scene, c, m.cx, Math.min(m.UH - m.bot - 26, m.UH * 0.42 + 150), 150, 38, 'WONDERFUL', () => { c.close(); next(); }, { fill: 0x2a4a30, border: 0xa7f070 });
  };
  next();
}

// The expedition is over, one way or another: the Lodge's ribbons are banked (save.renown) and you go home.
// Banked once, whatever happens to the window that announces it.
export function settle(run) {
  if (run.settled != null) return run.settled;
  const earned = run.settled = renownFor(run), st = save.stats; run.over = true;
  save.renown += earned; st.runs++; st.renown += earned; st.caught += run.stats.caught; st.battles += run.stats.battles; st.bestZone = Math.max(st.bestZone, run.stats.zones);
  run.newAsc = false; if (run.won) { st.wins++; if (run.asc >= save.maxAsc && save.maxAsc < 20) { save.maxAsc = run.asc + 1; run.newAsc = true; } }
  persist(); clearRun(); return earned;
}
export function endRun(scene, run, o = {}) {
  const earned = settle(run); G.run = null;
  const s = sheet(scene, run.won ? 'EXPEDITION COMPLETE' : o.quit ? 'EXPEDITION ABANDONED' : 'THE CHORUS FALLS SILENT', { w: 600, h: 286, modal: true, color: run.won ? C.gold : C.red, border: run.won ? 0xffcd75 : 0xff5c7a }), L = s.L, R = s.R;
  G.audio.sfx(run.won ? 'levelup' : 'die');
  const rows = [['Lands crossed', run.stats.zones], ['Battles won', `${run.stats.wins} / ${run.stats.battles}`], ['Creatures befriended', run.stats.caught], ['Stars earned', run.stats.merges], ['Items forged', run.stats.forged || 0], ['New to the codex', run.stats.newSpecies], ['Gold earned', run.stats.gold], ['Ascension', run.asc]];
  rows.forEach(([k, v], i) => { txt(scene, s.c, L.x + 4, s.y + 12 + i * 22, k, 13, C.dim, 0, 0.5); txt(scene, s.c, L.x + L.w - 4, s.y + 12 + i * 22, String(v), 14, C.text, 1, 0.5, { bold: true }); });
  txt(scene, s.c, R.x, s.y + 8, 'YOUR LAST CHORUS', 10, C.dim, 0, 0.5);
  const team = run.party.filter(m => m.slot).slice(0, 8), pitch = R.w / 8;
  team.forEach((mm, i) => monTile(scene, s.c, R.x + pitch / 2 + i * pitch, s.y + 36, mm, Math.min(34, pitch - 2)));
  panel(scene, s.c, R.cx, s.y + 92, R.w, 44, 0x2a2650, 0xffcd75);
  txt(scene, s.c, R.cx, s.y + 92, `+${earned} RIBBON${earned === 1 ? '' : 'S'}`, 22, C.gold, 0.5, 0.5, { bold: true });
  txt(scene, s.c, R.cx, s.y + 120, "from the Tamers' Lodge, for lands crossed, fights won, stars earned and new species. Spend them at the Lodge on the title screen.", 9, C.dim, 0.5, 0, { wrap: R.w });
  if (run.newAsc) txt(scene, s.c, R.cx, s.y + 176, `Ascension ${save.maxAsc} unlocked`, 12, C.pink);
  btn(scene, s.c, R.cx, s.y + s.h - 22, 180, 38, 'HOME', () => { s.close(); scene.scene.start('title'); }, { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
export const zoneTitle = run => `${run.zi + 1} · ${BIOMES[run.z.biome].name}${run.zi >= TUNE.zones ? ' (deep)' : ''}`;
