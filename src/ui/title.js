// Title: continue or start an expedition, the codex, the Renown shop, options.
import Phaser from 'phaser';
import { G, C, makeRoot, clear, txt, btn, panel, box, tap, monTile, traitChip, scroller, toast } from './kit.js';
import { sheet, confirm, monCard, traitRow, WIDE } from './panels.js';
import { zoneSong } from './common.js';
import { save, persist, loadRun, clearRun, saveRun, metaLvl, buyMeta, resetSave } from '../save.js';
import { newRun, TUNE } from '../sim/run.js';
import { SPECIES, SPECIES_IDS, STARTERS, getSpecies, spName, abilityText } from '../data/species.js';
import { ELEM, RARITY_CSS } from '../data/core.js';
import { META } from '../data/relics.js';

export function starterPool() {
  const n = 3 + metaLvl('scout'), out = STARTERS.slice(0, n);
  for (const id of SPECIES_IDS) if (!out.includes(id) && SPECIES[id].cost <= 2 && (save.codex[id]?.c || 0) >= 2) out.push(id);   // evolve it once and it will follow you from the start
  return out;
}

export class TitleScene extends Phaser.Scene {
  constructor() { super('title'); }
  create() {
    G.run = null; G.cond.onTick = null; G.cond.pace = 0.9; G.cond.state.drop = false; G.cond.state.boss = false; G.cond.state.prog = 0.35; G.cond.setMeter(4, 4);
    G.world.setBiome('meadow'); G.world.resetFx();
    G.audio.setMix({ nature: 2, arcane: 1, volt: 1 }, { first: 'nature', now: true }); G.audio.newSong(20260 + (save.stats.runs || 0), { intro: true }); G.audio.muffle(false);
    const pool = starterPool();
    this.frames = [0, 1, 2, 3].map(i => G.atlas.monSp(pool[(i + (save.stats.runs || 0)) % pool.length], i === 0 ? 2 : 1));
    this.build();
    this.scale.on('resize', this.onResize = () => this.build()); this.events.once('shutdown', () => this.scale.off('resize', this.onResize));
  }
  update(t, dt) { G.world.drawTitle(Math.min(0.05, dt / 1000), this.frames); if (this.logo) this.logo.setScale(1 + 0.03 * G.cond.pulse); }
  build() {
    clear(this); makeRoot(this); const m = this.m, r = this.root, saved = loadRun(), can = saved && !saved.over;
    // the logo floats over the parade on the left; the menu is a column under the right thumb
    const lx = m.left + (m.UW - m.left - m.right) * 0.3, ly = m.top + 78, bx = m.UW - m.right - 138;
    this.logo = this.add.container(lx, ly); r.add(this.logo);
    txt(this, this.logo, 0, -22, 'WILD', 54, '#a7f070', 0.5, 0.5, { bold: true }); txt(this, this.logo, 0, 26, 'CHORUS', 54, '#ffcd75', 0.5, 0.5, { bold: true });
    txt(this, r, lx, ly + 64, 'tame them · field them · let them sing', 13, C.dim);
    panel(this, r, m.left + 62, m.UH - m.bot - 36, 108, 24, 0x1a1830, 0xffcd75, 0.9); txt(this, r, m.left + 62, m.UH - m.bot - 36, `◆ ${save.renown} Renown`, 12, C.gold, 0.5, 0.5, { bold: true });
    let y = m.cy - (can ? 102 : 72);
    if (can) { btn(this, r, bx, y, 230, 44, 'CONTINUE', () => this.resume(saved), { fill: 0x2a4a30, border: 0xa7f070, size: 18 }); txt(this, r, bx, y + 30, `Zone ${saved.zi + 1} · ${saved.hearts} hearts · ${saved.party.length} creatures`, 10, C.dim); y += 62; }
    btn(this, r, bx, y, 230, 44, 'NEW EXPEDITION', () => (can ? confirm(this, 'Start over?', 'Your expedition in progress will be abandoned.', () => this.pickStarter()) : this.pickStarter()), { fill: can ? undefined : 0x2a4a30, border: can ? undefined : 0xa7f070, size: 18 }); y += 52;
    const bw = 111;
    btn(this, r, bx - bw / 2 - 4, y, bw, 38, 'CODEX', () => this.codex(), { icon: 'book', size: 13 });
    btn(this, r, bx + bw / 2 + 4, y, bw, 38, 'RENOWN', () => this.renown(), { icon: 'star', iconTint: 0xffcd75, size: 13 }); y += 46;
    btn(this, r, bx - bw / 2 - 4, y, bw, 38, 'OPTIONS', () => this.options(), { icon: 'gear', size: 13 });
    btn(this, r, bx + bw / 2 + 4, y, bw, 38, 'HOW TO', () => howTo(this), { icon: 'bang', size: 13 });
    txt(this, r, m.left + 10, m.UH - m.bot - 12, `${save.stats.wins} wins · ${save.stats.runs} expeditions · ${Object.values(save.codex).filter(c => c.c).length} species tamed`, 10, C.dim, 0, 0.5);
    if (m.UH > m.UW) txt(this, r, m.cx, m.cy + 150, 'turn your phone sideways', 20, C.gold, 0.5, 0.5, { bold: true });
  }
  resume(run) { G.run = run; zoneSong(run); this.scene.start('world'); }
  begin(starter, asc) {
    clearRun(); save.asc = asc; persist();
    const run = G.run = newRun({ seed: (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0, starter, meta: save.meta, asc });
    saveRun(run); zoneSong(run);
    if (!save.seenHelp) { save.seenHelp = true; persist(); howTo(this, () => this.scene.start('world')); } else this.scene.start('world');
  }
  pickStarter() {
    const pool = starterPool(), per = pool.length > 15 ? 6 : 5, pitch = pool.length > 15 ? 48 : 58, tile = pitch - 6, s = sheet(this, 'CHOOSE YOUR PARTNER', { w: WIDE, h: 300 }), L = s.L, R = s.R;
    let sel = pool[0], asc = Math.min(save.asc || 0, save.maxAsc), info = null;
    const tiles = pool.map((id, i) => { const t = monTile(this, s.c, L.x + pitch / 2 + (i % per) * pitch, s.y + pitch / 2 + 2 + Math.floor(i / per) * pitch, { sp: id, star: 1, lvl: 1 + metaLvl('mentor') }, tile); tap(this, t, tile, tile, () => { sel = id; G.audio.sfx('pick'); show(); }); return t; });
    txt(this, s.c, L.x, s.y + s.h - 10, 'Evolve a common creature once and it joins this list for good.', 9, C.dim, 0, 0.5);
    const y0 = s.y + 2;
    const show = () => {
      if (info) info.destroy(true); info = this.add.container(0, 0); s.c.add(info);
      tiles.forEach((t, i) => t.setAlpha(pool[i] === sel ? 1 : 0.55));
      const sp = getSpecies(sel), g = this.add.graphics(); box(g, R.x, y0, R.w, 162, 0x16142c, ELEM[sp.elem].c); info.add(g);
      info.add(this.add.image(R.x + 40, y0 + 46, 'atlas', G.atlas.monSp(sel, 1)).setScale(4));
      txt(this, info, R.x + 84, y0 + 16, sp.names[0], 18, ELEM[sp.elem].css, 0, 0.5, { bold: true });
      traitRow(this, info, R.x + 84, y0 + 38, sp.traits, { w: 62 });
      txt(this, info, R.x + 84, y0 + 54, `${sp.ab.name}: ${abilityText(sp.ab, 1)}`, 10, C.text, 0, 0, { wrap: R.w - 92 });
      txt(this, info, R.x + 8, y0 + 112, `${sp.traits.length === 1 ? 'A feral creature: one trait, and stronger alone. ' : sp.traits.length === 3 ? 'Three traits: it fits almost any team. ' : ''}Grows into ${sp.names[1]}, then ${sp.names[2]}: find two more ${sp.names[0]}s.`, 10, C.dim, 0, 0, { wrap: R.w - 16 });
      if (save.maxAsc > 0) {
        txt(this, info, R.cx, y0 + 178, `ASCENSION ${asc}`, 13, asc ? C.pink : C.dim, 0.5, 0.5, { bold: true }); txt(this, info, R.cx, y0 + 193, asc ? `Foes +${Math.round(asc * TUNE.ascMul * 100)}% · Renown +${asc * 25}%` : 'The standard expedition', 9, C.dim);
        btn(this, info, R.cx - 100, y0 + 184, 34, 26, '−', () => { asc = Math.max(0, asc - 1); show(); }, {}); btn(this, info, R.cx + 100, y0 + 184, 34, 26, '+', () => { asc = Math.min(save.maxAsc, asc + 1); show(); }, {});
      }
    };
    show();
    btn(this, s.c, R.cx, s.y + s.h - 22, 200, 40, 'SET OUT', () => { s.close(); this.begin(sel, asc); }, { fill: 0x2a4a30, border: 0xa7f070, size: 17, sfx: 'levelup' });
  }
  codex() {
    const s = sheet(this, 'CODEX', { w: WIDE }), ids = SPECIES_IDS.slice().sort((a, b) => SPECIES[a].cost - SPECIES[b].cost), anoms = Object.keys(save.codex).filter(id => id[0] === 'x' && id.length === 9);
    const got = ids.filter(id => save.codex[id]?.c).length;
    txt(this, s.c, s.x + s.w - 34, s.y - 16, `${got}/${ids.length} tamed · ${anoms.length} anomalies`, 10, C.dim, 1, 0.5);
    const sc = scroller(this, s.c, s.x, s.y, s.w, s.h), per = Math.max(5, Math.floor(s.w / 54)), cw = s.w / per;
    const grid = (list, label) => {
      sc.add(txt(this, null, 2, 10, label, 11, C.dim, 0, 0.5), 22);
      for (let i = 0; i < list.length; i += per) {
        const row = this.add.container(0, 0);
        list.slice(i, i + per).forEach((id, k) => {
          const e = save.codex[id], x = cw / 2 + k * cw;
          if (!e || !e.s) { const g = this.add.graphics(); box(g, x - 24, 2, 48, 48, 0x141226, 0x2a2844); row.add(g); row.add(txt(this, null, x, 26, '?', 18, '#3a3658')); return; }
          const t = monTile(this, row, x, 26, { sp: id, star: Math.max(1, e.c || 1), lvl: 1 }, 48, { noLvl: true }); if (!e.c) t.setAlpha(0.4);
          tap(this, t, 48, 48, () => this.entry(id, e), { drag: true });
        });
        sc.add(row, 54);
      }
    };
    grid(ids, 'THE THIRTY');
    if (anoms.length) grid(anoms, 'ANOMALIES (every expedition breeds new ones)');
    else sc.add(txt(this, null, s.w / 2, 16, 'Anomalies: one-of-a-kind creatures that turn up in the wild. None met yet.', 10, C.dim, 0.5, 0.5, { wrap: s.w - 20 }), 40);
    sc.done();
  }
  entry(id, e) {
    const sp = getSpecies(id); if (!sp) return;
    const s = sheet(this, sp.names[0], { w: 400, h: 290, color: RARITY_CSS[sp.cost], border: ELEM[sp.elem].c });
    [1, 2, 3].forEach((st, i) => { const x = s.x + s.w * (i + 0.5) / 3, seen = e.s >= st || e.c >= st; const im = this.add.image(x, s.y + 60, 'atlas', G.atlas.monSp(id, st)).setScale(3); if (!seen) im.setTintFill(0x1a1830); else if (e.c < st) im.setAlpha(0.6); s.c.add(im); txt(this, s.c, x, s.y + 116, seen ? sp.names[st - 1] : '???', 12, seen ? C.text : C.dim); txt(this, s.c, x, s.y + 130, '★'.repeat(st), 10, e.c >= st ? C.gold : C.dim); });
    traitRow(this, s.c, s.x + (s.w - sp.traits.length * 93 - (sp.traits.length === 1 ? 84 : 0)) / 2, s.y + 154, sp.traits, { w: 90 });
    txt(this, s.c, s.x + 6, s.y + 172, `${sp.ab.name}: ${abilityText(sp.ab, 1)}`, 11, C.text, 0, 0, { wrap: s.w - 12 });
    txt(this, s.c, s.cx, s.y + s.h - 16, e.c ? `Tamed up to ${'★'.repeat(e.c)}` : 'Seen, never tamed', 11, e.c ? C.green : C.dim);
  }
  renown() {
    const s = sheet(this, 'RENOWN', { w: 520 }), redo = () => { s.close(); this.build(); this.renown(); };
    txt(this, s.c, s.x + s.w - 34, s.y - 16, `◆ ${save.renown}`, 14, C.gold, 1, 0.5, { bold: true });
    const sc = scroller(this, s.c, s.x, s.y, s.w, s.h);
    sc.add(txt(this, null, 2, 12, 'Earned at the end of every expedition, win or lose. Spent on lasting advantages.', 10, C.dim, 0, 0.5, { wrap: s.w - 4 }), 30);
    for (const M of META) {
      const lv = metaLvl(M.id), row = this.add.container(0, 0), g = this.add.graphics(), maxed = lv >= M.max, cost = maxed ? 0 : M.cost(lv);
      box(g, 0, 0, s.w, 46, 0x1c1a34, maxed ? 0xffcd75 : 0x4a4670); row.add(g);
      row.add(txt(this, null, 8, 13, M.name, 13, C.text, 0, 0.5, { bold: true })); row.add(txt(this, null, 8, 31, M.d, 10, C.dim, 0, 0.5, { wrap: s.w - 100 }));
      for (let k = 0; k < M.max; k++) row.add(this.add.image(s.w - 86 - (M.max - 1 - k) * 9, 12, 'atlas', 'px').setScale(1.6).setTint(k < lv ? 0xffcd75 : 0x3a3658));
      const b = btn(this, row, s.w - 40, 23, 70, 30, maxed ? 'MAX' : `◆ ${cost}`, () => { if (buyMeta(M.id)) { G.audio.sfx('buy'); redo(); } }, { size: 12, fill: maxed ? 0x2a2650 : 0x3a3020, border: 0xffcd75, sfx: 'ui' }); if (maxed || save.renown < cost) b.setDisabled(true);
      sc.add(row, 52);
    }
    sc.done();
  }
  options() { optionsSheet(this, () => this.build()); }
}

export function optionsSheet(scene, onChange, extra) {
  const ex = extra || [{ label: 'ERASE ALL PROGRESS', danger: true, cb: () => confirm(scene, 'Erase everything?', 'Renown, upgrades, the codex and any expedition in progress will be gone for good.', () => { resetSave(); if (onChange) onChange(); toast(scene, 'Progress erased', C.red); }, { yes: 'ERASE' }) }];
  const s = sheet(scene, extra ? 'PAUSED' : 'OPTIONS', { w: 560, h: 236 }), o = save.opts;
  const rows = [['music', 'Music'], ['sfx', 'Sound effects'], ['shake', 'Screen shake'], ['bloom', 'Bloom'], ['haptics', 'Vibration'], ['lowRes', 'Battery saver']];
  rows.forEach(([k, label], i) => {
    const col = i % 2 ? s.R : s.L, y = s.y + 18 + Math.floor(i / 2) * 38; txt(scene, s.c, col.x + 6, y, label, 13, C.text, 0, 0.5);
    const b = btn(scene, s.c, col.x + col.w - 36, y, 64, 28, o[k] ? 'ON' : 'OFF', () => { o[k] = !o[k]; persist(); b.setLabel(o[k] ? 'ON' : 'OFF'); if (k === 'lowRes') G.world.resize(); }, { size: 12, fill: 0x2a2650 });
  });
  const bw = (s.w - (ex.length - 1) * 10) / ex.length, by = s.y + 18 + 3 * 38 + 14;
  ex.forEach((x, i) => btn(scene, s.c, s.x + bw / 2 + i * (bw + 10), by, Math.min(bw, 300), 34, x.label, () => { s.close(); x.cb(); }, { size: 12, fill: x.danger ? 0x3a2040 : 0x2a2650, border: x.danger ? 0xff5c7a : undefined }));
  txt(scene, s.c, s.cx, s.y + s.h - 8, 'every sound and sprite is generated on your device', 9, C.dim);
  return s;
}

export function howTo(scene, done) {
  const s = sheet(scene, 'HOW TO PLAY', { w: WIDE, h: 318, onClose: done }), L = [
    ['paw', 0xa7f070, 'EXPLORE', 'Tap or drag to walk. Wild packs roam the tall grass, rivals guard the road, and a Warden bars the way to the next land.'],
    ['sword', 0xff5c7a, 'FIELD A TEAM', 'Your level is how many creatures you may field, up to eight. Drag them onto your half of the board: tanks in front, shooters behind.'],
    ['star', 0xffcd75, 'SHARE TRAITS', 'Every creature has one to three traits: an element, usually a class, sometimes a tribe. Field two or more that share one and it wakes.'],
    ['note', 0xff5ccd, 'HIT THE DROP', 'Damage fills the meter. Tap DROP and your whole team speeds up while the band lets loose. Tap a foe to mark it as the target.'],
    ['charm0', 0xffffff, 'BEFRIEND', 'Beat a wild pack and you may charm one of them. Three of the same creature merge into its next form.'],
    ['heart', 0xff5c7a, 'HEARTS', 'A lost fight costs a heart. Lose them all and the expedition ends. Renown carries over, always.'],
  ];
  L.forEach(([ic, tint, h, d], i) => { const col = i % 2 ? s.R : s.L, y = s.y + 4 + Math.floor(i / 2) * 74; s.c.add(scene.add.image(col.x + 16, y + 14, 'atlas', ic).setScale(3).setTint(tint)); txt(scene, s.c, col.x + 40, y, h, 13, C.gold, 0, 0, { bold: true }); txt(scene, s.c, col.x + 40, y + 16, d, 10, C.text, 0, 0, { wrap: col.w - 44 }); });
  btn(scene, s.c, s.cx, s.y + s.h - 20, 160, 34, 'GOT IT', () => s.close(), { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
