// Title: continue or start an expedition, the codex, the Tamers' Lodge (ribbons for lasting kit), options.
import Phaser from 'phaser';
import { G, C, makeRoot, clear, txt, img, btn, panel, box, tap, monTile, traitChip, scroller, toast } from './kit.js';
import { sheet, confirm, monCard, traitRow, oddsRow, WIDE } from './panels.js';
import { zoneSong } from './common.js';
import { save, persist, loadRun, clearRun, saveRun, metaLvl, buyMeta, resetSave } from '../save.js';
import { newRun, starterOf, TUNE } from '../sim/run.js';
import { SPECIES, SPECIES_IDS, STARTERS, getSpecies, spName, abilityText } from '../data/species.js';
import { ELEM, RARITY_CSS, RARITY_NAME, COST_AB } from '../data/core.js';
import { META } from '../data/relics.js';


export class TitleScene extends Phaser.Scene {
  constructor() { super('title'); }
  create() {
    G.run = null; G.cond.onTick = null; G.cond.pace = 0.9; G.cond.state.drop = false; G.cond.state.boss = false; G.cond.state.prog = 0.35; G.cond.setMeter(4, 4);
    G.world.setBiome('meadow'); G.world.resetFx();
    G.audio.setMix({ nature: 2, arcane: 1, volt: 1 }, { first: 'nature', now: true }); G.audio.newSong(20260 + (save.stats.runs || 0), { intro: true }); G.audio.muffle(false);
    const pool = STARTERS;                               // the title's parade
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
    panel(this, r, m.left + 62, m.UH - m.bot - 36, 108, 24, 0x1a1830, 0xffcd75, 0.9); txt(this, r, m.left + 62, m.UH - m.bot - 36, `◆ ${save.renown} Ribbon${save.renown === 1 ? '' : 's'}`, 12, C.gold, 0.5, 0.5, { bold: true });
    let y = m.cy - (can ? 102 : 72);
    if (can) { btn(this, r, bx, y, 230, 44, 'CONTINUE', () => this.resume(saved), { fill: 0x2a4a30, border: 0xa7f070, size: 18 }); txt(this, r, bx, y + 30, `Land ${saved.zi + 1} · ${saved.hearts} hearts · ${saved.party.length} creatures`, 10, C.dim); y += 62; }
    btn(this, r, bx, y, 230, 44, 'NEW EXPEDITION', () => (can ? confirm(this, 'Start over?', 'Your expedition in progress will be abandoned.', () => this.pickStarter()) : this.pickStarter()), { fill: can ? undefined : 0x2a4a30, border: can ? undefined : 0xa7f070, size: 18 }); y += 52;
    const bw = 111;
    btn(this, r, bx - bw / 2 - 4, y, bw, 38, 'CODEX', () => this.codex(), { icon: 'book', size: 13 });
    btn(this, r, bx + bw / 2 + 4, y, bw, 38, 'LODGE', () => this.renown(), { icon: 'star', iconTint: 0xffcd75, size: 13 }); y += 46;
    btn(this, r, bx - bw / 2 - 4, y, bw, 38, 'OPTIONS', () => this.options(), { icon: 'gear', size: 13 });
    btn(this, r, bx + bw / 2 + 4, y, bw, 38, 'HOW TO', () => howTo(this), { icon: 'bang', size: 13 });
    txt(this, r, m.left + 10, m.UH - m.bot - 12, `${save.stats.wins} wins · ${save.stats.runs} expeditions · ${Object.values(save.codex).filter(c => c.c).length} species tamed`, 10, C.dim, 0, 0.5);
    if (m.UH > m.UW) txt(this, r, m.cx, m.cy + 150, 'turn your phone sideways', 20, C.gold, 0.5, 0.5, { bold: true });
  }
  resume(run) { G.run = run; zoneSong(run); this.scene.start('world'); }
  begin(seed, asc) {
    clearRun(); save.asc = asc; save.nextSeed = 0; persist();
    const run = G.run = newRun({ seed, meta: save.meta, asc });
    saveRun(run); zoneSong(run);
    if (!save.seenHelp) { save.seenHelp = true; persist(); howTo(this, () => this.scene.start('world')); } else this.scene.start('world');
  }
  // Nobody chooses their partner. The next expedition's seed is kept until it sets out, so looking twice changes nothing.
  pickStarter() {
    if (!save.nextSeed) { save.nextSeed = ((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0) || 1; persist(); }
    const seed = save.nextSeed, id = starterOf(seed, metaLvl('scout')), sp = getSpecies(id), s = sheet(this, 'YOUR PARTNER', { w: WIDE, h: 300 }), L = s.L, R = s.R, c = s.c;
    let asc = Math.min(save.asc || 0, save.maxAsc), info = null;
    // left: who the first land sent
    const rays = img(this, c, L.cx, s.y + 80, 'glow', 9, ELEM[sp.elem].c).setAlpha(0.5); this.tweens.add({ targets: rays, scale: 11 * rays.u, alpha: 0.25, duration: 800, yoyo: true, repeat: -1 });
    const spr = img(this, c, L.cx, s.y + 84, G.atlas.monSp(id, 1), 6); spr.setScale(0); this.tweens.add({ targets: spr, scale: 6 * spr.u, duration: 380, ease: 'Back.Out' });
    txt(this, c, L.cx, s.y + 152, sp.names[0], 22, ELEM[sp.elem].css, 0.5, 0.5, { bold: true });
    txt(this, c, L.cx, s.y + 172, `${RARITY_NAME[sp.cost]}${sp.traits.length === 1 ? ' · Feral' : ''}`, 12, RARITY_CSS[sp.cost], 0.5, 0.5, { bold: true });
    txt(this, c, L.cx, s.y + 196, 'The first land chooses for you, and never the same way twice. Build the team around what you are given.', 10, C.dim, 0.5, 0, { wrap: L.w - 20, align: 'center' });
    oddsRow(this, c, L.cx, s.y + s.h - 12, TUNE.odds[Math.min(TUNE.odds.length - 1, metaLvl('scout'))], { center: true });
    // right: what it is
    const y0 = s.y + 2, g = this.add.graphics(); box(g, R.x, y0, R.w, 150, 0x16142c, ELEM[sp.elem].c); c.add(g);
    traitRow(this, c, R.x + 8, y0 + 16, sp.traits, { w: 70 });
    txt(this, c, R.x + 8, y0 + 36, sp.ab.name, 13, ELEM[sp.elem].css, 0, 0.5, { bold: true });
    txt(this, c, R.x + 8, y0 + 48, abilityText(sp.ab, COST_AB[sp.cost]), 11, C.text, 0, 0, { wrap: R.w - 16 });
    txt(this, c, R.x + 8, y0 + 104, `${sp.traits.length === 1 ? 'Feral: one trait, and stronger alone. ' : sp.traits.length === 3 ? 'Three traits: it fits almost any team. ' : ''}Three ${sp.names[0]}s merge into one with two stars, and three of those into one with three: bigger and far stronger each time. Only one-star creatures are ever found.`, 10, C.dim, 0, 0, { wrap: R.w - 16 });
    const show = () => {
      if (info) info.destroy(true); info = this.add.container(0, 0); c.add(info); if (save.maxAsc <= 0) return;
      txt(this, info, R.cx, y0 + 172, `ASCENSION ${asc}`, 13, asc ? C.pink : C.dim, 0.5, 0.5, { bold: true }); txt(this, info, R.cx, y0 + 188, asc ? `Foes +${Math.round(asc * TUNE.ascMul * 100)}% · Ribbons +${asc * 25}%` : 'The standard expedition', 9, C.dim);
      btn(this, info, R.cx - 100, y0 + 178, 34, 26, '−', () => { asc = Math.max(0, asc - 1); show(); }, {}); btn(this, info, R.cx + 100, y0 + 178, 34, 26, '+', () => { asc = Math.min(save.maxAsc, asc + 1); show(); }, {});
    };
    show();
    btn(this, c, R.cx, s.y + s.h - 22, 200, 40, 'SET OUT', () => { s.close(); this.begin(seed, asc); }, { fill: 0x2a4a30, border: 0xa7f070, size: 17, sfx: 'levelup' });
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
          const t = monTile(this, row, x, 26, { sp: id, star: Math.max(1, e.c || 1) }, 48); if (!e.c) t.setAlpha(0.4);
          tap(this, t, 48, 48, () => this.entry(id, e), { drag: true });
        });
        sc.add(row, 54);
      }
    };
    grid(ids, 'THE SIXTY');
    if (anoms.length) grid(anoms, 'ANOMALIES (every expedition breeds new ones)');
    else sc.add(txt(this, null, s.w / 2, 16, 'Anomalies: one-of-a-kind creatures that turn up in the wild. None met yet.', 10, C.dim, 0.5, 0.5, { wrap: s.w - 20 }), 40);
    sc.done();
  }
  entry(id, e) {
    const sp = getSpecies(id); if (!sp) return;
    const s = sheet(this, sp.names[0], { w: 400, h: 290, color: RARITY_CSS[sp.cost], border: ELEM[sp.elem].c });
    // one creature at its three sizes: stars it has reached in your care are lit, the others are still shadows
    [1, 2, 3].forEach((st, i) => { const x = s.x + s.w * (i + 0.5) / 3, im = img(this, null, x, s.y + 104, G.atlas.monSp(id, st), 2.6).setOrigin(0.5, 1); if (e.c < st) { im.setTintFill(0x1a1830); if (e.s >= st) im.setAlpha(0.75); } s.c.add(im); txt(this, s.c, x, s.y + 116, '★'.repeat(st), 12, e.c >= st ? C.gold : C.dim); txt(this, s.c, x, s.y + 131, e.c >= st ? 'raised' : e.s >= st ? 'seen in a foe\'s team' : st === 1 ? 'never tamed' : `three ${'★'.repeat(st - 1)} make one`, 9, C.dim); });
    traitRow(this, s.c, s.x + (s.w - sp.traits.length * 93 - (sp.traits.length === 1 ? 84 : 0)) / 2, s.y + 154, sp.traits, { w: 90 });
    txt(this, s.c, s.x + 6, s.y + 172, `${sp.ab.name}: ${abilityText(sp.ab, 1)}`, 11, C.text, 0, 0, { wrap: s.w - 12 });
    txt(this, s.c, s.cx, s.y + s.h - 16, e.c ? `Tamed up to ${'★'.repeat(e.c)}` : 'Seen, never tamed', 11, e.c ? C.green : C.dim);
  }
  renown() {
    const s = sheet(this, "THE TAMERS' LODGE", { w: 520 }), redo = () => { s.close(); this.build(); this.renown(); };
    txt(this, s.c, s.x + s.w - 34, s.y - 16, `◆ ${save.renown}`, 14, C.gold, 1, 0.5, { bold: true });
    const sc = scroller(this, s.c, s.x, s.y, s.w, s.h);
    sc.add(txt(this, null, 2, 16, 'The Lodge awards ribbons for what you bring home, win or lose: lands crossed, fights won, stars earned by merging, species new to the codex. Trade them here for kit that every later expedition sets out with.', 10, C.dim, 0, 0.5, { wrap: s.w - 4 }), 40);
    for (const M of META) {
      const lv = metaLvl(M.id), row = this.add.container(0, 0), g = this.add.graphics(), maxed = lv >= M.max, cost = maxed ? 0 : M.cost(lv);
      box(g, 0, 0, s.w, 46, 0x1c1a34, maxed ? 0xffcd75 : 0x4a4670); row.add(g);
      row.add(txt(this, null, 8, 13, M.name, 13, C.text, 0, 0.5, { bold: true })); row.add(txt(this, null, 8, 31, M.d, 10, C.dim, 0, 0.5, { wrap: s.w - 100 }));
      for (let k = 0; k < M.max; k++) row.add(img(this, null, s.w - 86 - (M.max - 1 - k) * 9, 12, 'px', 1.6, k < lv ? 0xffcd75 : 0x3a3658));
      const b = btn(this, row, s.w - 40, 23, 70, 30, maxed ? 'MAX' : `◆ ${cost}`, () => { if (buyMeta(M.id)) { G.audio.sfx('buy'); redo(); } }, { size: 12, fill: maxed ? 0x2a2650 : 0x3a3020, border: 0xffcd75, sfx: 'ui' }); if (maxed || save.renown < cost) b.setDisabled(true);
      sc.add(row, 52);
    }
    sc.done();
  }
  options() { optionsSheet(this, () => this.build()); }
}

export function optionsSheet(scene, onChange, extra) {
  const ex = extra || [{ label: 'ERASE ALL PROGRESS', danger: true, cb: () => confirm(scene, 'Erase everything?', 'Ribbons, Lodge kit, the codex and any expedition in progress will be gone for good.', () => { resetSave(); if (onChange) onChange(); toast(scene, 'Progress erased', C.red); }, { yes: 'ERASE' }) }];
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
    ['paw', 0xa7f070, 'EXPLORE', 'Tap or drag to walk. Packs roam the grass, rivals guard the road, a Warden bars the gate. CAMP sells creatures from anywhere: new ones come free after every fight, and FREEZE keeps the ones you are saving for.'],
    ['star', 0xffcd75, 'CHOOSE WHO FIGHTS', 'Your level is how many you may field, up to eight, and how rare the creatures the camp sells are. Two or more that share a trait wake it, and every element beats two others.'],
    ['sword', 0xff5c7a, 'PLACE THEM WELL', 'Foes strike whoever is nearest: tanks in front, shooters behind. Tap any creature to read it, tap a trait to see who carries it, and read THEIR PLAN: leaps, lines and blasts depend on where you stand.'],
    ['i_fang', 0xffffff, 'ARM THEM RIGHT', 'Components are few: fangs and claws for attackers, orbs and bells for casters, shells and hides for the front. Any two forge a finished item, always the same one, for good. RECIPES lists them all.'],
    ['charm0', 0xffffff, 'BEFRIEND', 'Beat a wild pack and you may charm one of them, always at one star. Creatures have no levels: three of a kind merge into one with another star, the same creature, bigger and far stronger.'],
    ['heart', 0xff5c7a, 'HEARTS AND RIBBONS', "A lost fight costs a heart, a Warden two; lose them all and the expedition ends. Win or lose, the Tamers' Lodge pays ribbons for what you did, to outfit the next one."],
  ];
  L.forEach(([ic, tint, h, d], i) => { const col = i % 2 ? s.R : s.L, y = s.y + 4 + Math.floor(i / 2) * 74; s.c.add(img(scene, null, col.x + 16, y + 14, ic, 3, tint)); txt(scene, s.c, col.x + 40, y, h, 13, C.gold, 0, 0, { bold: true }); txt(scene, s.c, col.x + 40, y + 16, d, 10, C.text, 0, 0, { wrap: col.w - 44 }); });
  btn(scene, s.c, s.cx, s.y + s.h - 20, 160, 34, 'GOT IT', () => s.close(), { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
