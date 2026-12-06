// Title: continue or start an expedition, the codex, the Renown shop, options.
import Phaser from 'phaser';
import { G, C, makeRoot, clear, txt, btn, panel, box, tap, monTile, traitChip, scroller, toast } from './kit.js';
import { sheet, confirm, monCard } from './panels.js';
import { zoneSong } from './common.js';
import { save, persist, loadRun, clearRun, saveRun, metaLvl, buyMeta, resetSave } from '../save.js';
import { newRun, TUNE } from '../sim/run.js';
import { SPECIES, SPECIES_IDS, STARTERS, getSpecies, spName, abilityText } from '../data/species.js';
import { ELEM, CLASS, RARITY_CSS } from '../data/core.js';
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
    const ly = m.top + Math.max(96, m.UH * 0.17);
    this.logo = this.add.container(m.cx, ly); r.add(this.logo);
    txt(this, this.logo, 0, -22, 'WILD', 54, '#a7f070', 0.5, 0.5, { bold: true }); txt(this, this.logo, 0, 26, 'CHORUS', 54, '#ffcd75', 0.5, 0.5, { bold: true });
    txt(this, r, m.cx, ly + 66, 'tame them · field them · let them sing', 13, C.dim);
    panel(this, r, m.UW - 58, m.top + 20, 100, 24, 0x1a1830, 0xffcd75, 0.9); txt(this, r, m.UW - 58, m.top + 20, `◆ ${save.renown} Renown`, 12, C.gold, 0.5, 0.5, { bold: true });
    let y = m.UH - m.bot - (can ? 262 : 214);
    if (can) { btn(this, r, m.cx, y, 230, 44, 'CONTINUE', () => this.resume(saved), { fill: 0x2a4a30, border: 0xa7f070, size: 18 }); txt(this, r, m.cx, y + 30, `Zone ${saved.zi + 1} · ${saved.hearts} hearts · ${saved.party.length} creatures`, 10, C.dim); y += 60; }
    btn(this, r, m.cx, y, 230, 44, 'NEW EXPEDITION', () => (can ? confirm(this, 'Start over?', 'Your expedition in progress will be abandoned.', () => this.pickStarter()) : this.pickStarter()), { fill: can ? undefined : 0x2a4a30, border: can ? undefined : 0xa7f070, size: 18 }); y += 54;
    const bw = 111;
    btn(this, r, m.cx - bw / 2 - 4, y, bw, 38, 'CODEX', () => this.codex(), { icon: 'book', size: 13 });
    btn(this, r, m.cx + bw / 2 + 4, y, bw, 38, 'RENOWN', () => this.renown(), { icon: 'star', iconTint: 0xffcd75, size: 13 }); y += 46;
    btn(this, r, m.cx - bw / 2 - 4, y, bw, 38, 'OPTIONS', () => this.options(), { icon: 'gear', size: 13 });
    btn(this, r, m.cx + bw / 2 + 4, y, bw, 38, 'HOW TO', () => howTo(this), { icon: 'bang', size: 13 });
    txt(this, r, m.cx, m.UH - m.bot - 12, `${save.stats.wins} wins · ${save.stats.runs} expeditions · ${Object.values(save.codex).filter(c => c.c).length} species tamed`, 10, C.dim);
  }
  resume(run) { G.run = run; zoneSong(run); this.scene.start('world'); }
  begin(starter, asc) {
    clearRun(); save.asc = asc; persist();
    const run = G.run = newRun({ seed: (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0, starter, meta: save.meta, asc });
    saveRun(run); zoneSong(run);
    if (!save.seenHelp) { save.seenHelp = true; persist(); howTo(this, () => this.scene.start('world')); } else this.scene.start('world');
  }
  pickStarter() {
    const pool = starterPool(), rows = Math.ceil(pool.length / 5), s = sheet(this, 'CHOOSE YOUR PARTNER', { h: (save.maxAsc > 0 ? 300 : 258) + rows * 60 });
    let sel = pool[0], asc = Math.min(save.asc || 0, save.maxAsc), info = null;
    const tiles = pool.map((id, i) => { const t = monTile(this, s.c, s.x + 34 + (i % 5) * 64, s.y + 32 + Math.floor(i / 5) * 60, { sp: id, star: 1, lvl: 1 + metaLvl('mentor') }, 54); tap(this, t, 54, 54, () => { sel = id; G.audio.sfx('pick'); show(); }); return t; });
    const y0 = s.y + rows * 60 + 10;
    const show = () => {
      if (info) info.destroy(true); info = this.add.container(0, 0); s.c.add(info);
      tiles.forEach((t, i) => t.setAlpha(pool[i] === sel ? 1 : 0.55));
      const sp = getSpecies(sel), g = this.add.graphics(); box(g, s.x, y0, s.w, 150, 0x16142c, ELEM[sp.elem].c); info.add(g);
      info.add(this.add.image(s.x + 44, y0 + 50, 'atlas', G.atlas.monSp(sel, 1)).setScale(4));
      txt(this, info, s.x + 92, y0 + 16, sp.names[0], 18, ELEM[sp.elem].css, 0, 0.5, { bold: true });
      traitChip(this, info, s.x + 92, y0 + 38, sp.elem, 0, 0, { w: 78, label: ELEM[sp.elem].name }); traitChip(this, info, s.x + 174, y0 + 38, sp.cls, 0, 0, { w: 78, label: CLASS[sp.cls].name });
      txt(this, info, s.x + 92, y0 + 54, `${sp.ab.name}: ${abilityText(sp.ab, 1)}`, 10, C.text, 0, 0, { wrap: s.w - 100 });
      txt(this, info, s.x + 8, y0 + 106, `Grows into ${sp.names[1]}, then ${sp.names[2]}. Find two more ${sp.names[0]}s to evolve it.`, 10, C.dim, 0, 0, { wrap: s.w - 16 });
      if (save.maxAsc > 0) {
        txt(this, info, s.cx, y0 + 170, `ASCENSION ${asc}`, 14, asc ? C.pink : C.dim, 0.5, 0.5, { bold: true }); txt(this, info, s.cx, y0 + 186, asc ? `Foes +${Math.round(asc * TUNE.ascMul * 100)}% · Renown +${asc * 25}%` : 'The standard expedition', 10, C.dim);
        btn(this, info, s.cx - 90, y0 + 172, 34, 28, '−', () => { asc = Math.max(0, asc - 1); show(); }, {}); btn(this, info, s.cx + 90, y0 + 172, 34, 28, '+', () => { asc = Math.min(save.maxAsc, asc + 1); show(); }, {});
      }
    };
    show();
    btn(this, s.c, s.cx, s.y + s.h - 22, 200, 40, 'SET OUT', () => { s.close(); this.begin(sel, asc); }, { fill: 0x2a4a30, border: 0xa7f070, size: 17, sfx: 'levelup' });
  }
  codex() {
    const s = sheet(this, 'CODEX'), ids = SPECIES_IDS.slice().sort((a, b) => SPECIES[a].cost - SPECIES[b].cost), anoms = Object.keys(save.codex).filter(id => id[0] === 'x' && id.length === 9);
    const got = ids.filter(id => save.codex[id]?.c).length;
    txt(this, s.c, s.x + s.w - 34, s.y - 18, `${got}/${ids.length} tamed · ${anoms.length} anomalies`, 10, C.dim, 1, 0.5);
    const sc = scroller(this, s.c, s.x, s.y, s.w, s.h), per = 6, cw = s.w / per;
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
    const s = sheet(this, sp.names[0], { h: 300, color: RARITY_CSS[sp.cost], border: ELEM[sp.elem].c });
    [1, 2, 3].forEach((st, i) => { const x = s.x + s.w * (i + 0.5) / 3, seen = e.s >= st || e.c >= st; const im = this.add.image(x, s.y + 60, 'atlas', G.atlas.monSp(id, st)).setScale(3); if (!seen) im.setTintFill(0x1a1830); else if (e.c < st) im.setAlpha(0.6); s.c.add(im); txt(this, s.c, x, s.y + 116, seen ? sp.names[st - 1] : '???', 12, seen ? C.text : C.dim); txt(this, s.c, x, s.y + 130, '★'.repeat(st), 10, e.c >= st ? C.gold : C.dim); });
    traitChip(this, s.c, s.x + 40, s.y + 156, sp.elem, 0, 0, { w: 110, label: ELEM[sp.elem].name }); traitChip(this, s.c, s.x + 170, s.y + 156, sp.cls, 0, 0, { w: 110, label: CLASS[sp.cls].name });
    txt(this, s.c, s.x + 6, s.y + 176, `${sp.ab.name}: ${abilityText(sp.ab, 1)}`, 11, C.text, 0, 0, { wrap: s.w - 12 });
    txt(this, s.c, s.cx, s.y + s.h - 16, e.c ? `Tamed up to ${'★'.repeat(e.c)}` : 'Seen, never tamed', 11, e.c ? C.green : C.dim);
  }
  renown() {
    const s = sheet(this, 'RENOWN'), redo = () => { s.close(); this.build(); this.renown(); };
    txt(this, s.c, s.x + s.w - 34, s.y - 18, `◆ ${save.renown}`, 14, C.gold, 1, 0.5, { bold: true });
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
  const s = sheet(scene, extra ? 'PAUSED' : 'OPTIONS', { h: 330 + (extra ? extra.length : 1) * 42 }), o = save.opts;
  const rows = [['music', 'Music'], ['sfx', 'Sound effects'], ['shake', 'Screen shake'], ['bloom', 'Bloom'], ['haptics', 'Vibration'], ['lowRes', 'Battery saver (lower resolution)']];
  rows.forEach(([k, label], i) => {
    const y = s.y + 18 + i * 40; txt(scene, s.c, s.x + 6, y, label, 13, C.text, 0, 0.5);
    const b = btn(scene, s.c, s.x + s.w - 40, y, 70, 30, o[k] ? 'ON' : 'OFF', () => { o[k] = !o[k]; persist(); b.setLabel(o[k] ? 'ON' : 'OFF'); if (k === 'lowRes') G.world.resize(); }, { size: 12, fill: 0x2a2650 });
  });
  let y = s.y + 18 + rows.length * 40 + 8;
  for (const x of extra || [{ label: 'ERASE ALL PROGRESS', danger: true, cb: () => confirm(scene, 'Erase everything?', 'Renown, upgrades, the codex and any expedition in progress will be gone for good.', () => { resetSave(); if (onChange) onChange(); toast(scene, 'Progress erased', C.red); }, { yes: 'ERASE' }) }]) {
    btn(scene, s.c, s.cx, y, s.w - 20, 34, x.label, () => { s.close(); x.cb(); }, { size: 13, fill: x.danger ? 0x3a2040 : 0x2a2650, border: x.danger ? 0xff5c7a : undefined }); y += 42;
  }
  txt(scene, s.c, s.cx, s.y + s.h - 12, 'every sound and sprite is generated on your device', 9, C.dim);
  return s;
}

export function howTo(scene, done) {
  const s = sheet(scene, 'HOW TO PLAY', { h: 440, onClose: done }), L = [
    ['paw', 0xa7f070, 'EXPLORE', 'Tap or drag to walk. Wild packs roam the tall grass, rivals guard the road, and a Warden bars the way to the next land.'],
    ['sword', 0xff5c7a, 'FIELD A TEAM', 'Before each fight, drag creatures onto your half of the board. They fight on their own. Tanks in front, shooters behind.'],
    ['note', 0xff5ccd, 'HIT THE DROP', 'Damage fills the meter. Tap DROP and your whole team speeds up while the band lets loose. Tap a foe to mark it as the target.'],
    ['charm0', 0xffffff, 'BEFRIEND', 'Beat a wild pack and you may charm one of them. Three of the same creature merge into its next form.'],
    ['star', 0xffcd75, 'BUILD A CHORUS', 'Creatures sharing an element or a class wake a trait. Your team also decides what the band plays.'],
    ['heart', 0xff5c7a, 'HEARTS', 'A lost fight costs a heart. Lose them all and the expedition ends. Renown carries over, always.'],
  ];
  L.forEach(([ic, tint, h, d], i) => { const y = s.y + 8 + i * 60; s.c.add(scene.add.image(s.x + 16, y + 14, 'atlas', ic).setScale(3).setTint(tint)); txt(scene, s.c, s.x + 40, y, h, 13, C.gold, 0, 0, { bold: true }); txt(scene, s.c, s.x + 40, y + 16, d, 10, C.text, 0, 0, { wrap: s.w - 46 }); });
  btn(scene, s.c, s.cx, s.y + s.h - 20, 160, 36, 'GOT IT', () => s.close(), { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
