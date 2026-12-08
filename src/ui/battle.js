// The battle screen: choose, arm and place your team, watch the fight (you may mark a target), collect, befriend.
import Phaser from 'phaser';
import { G, C, makeRoot, clear, txt, img, btn, box, tap, monTile, monName, traitChip, toast, toCss, toUnits } from './kit.js';
import { sheet, monCard, itemRow, itemCard, partyScreen, traitCard, WIDE } from './panels.js';
import { syncMix, keep, celebrate, endRun, settle, relicPick } from './common.js';
import { foeTeam, foeMul, intel, leapPlan, wardenOf, fielded, benched, teamCap, benchCap, autoPlace, autoEquip, makeBattle, afterBattle, traitsOf, takeRelic, tryCatch, catchChance, partyFull, wouldMerge } from '../sim/run.js';
import { teamTraits, monTraits, monStats, abScale, foeExtra, TPS } from '../sim/battle.js';
import { getSpecies, spName, abilityText } from '../data/species.js';
import { ELEM, TRAIT, TRAITS, COLS, ROWS, HALF, cellX, cellZ, beats, RARITY_CSS, traitKind } from '../data/core.js';
import { CHARMS, RARITIES, itemIcons, itemArt } from '../data/items.js';
import { GROW } from '../gfx/sprites.js';
import { QUIRKS, RELICS } from '../data/relics.js';
import { save, persist } from '../save.js';

// the bench is one long row under the board, nine to a row like any auto-battler's
const BENCH = 9, BZ = cellZ(ROWS - 1) + 1.25, benchPos = i => ({ x: ((i % BENCH) - (BENCH - 1) / 2) * 0.9, z: BZ + Math.floor(i / BENCH) * 0.9 });
const SIDE = 112;                                   // design units each side of the board kept for traits and buttons
const FIG = { strike: 'stab', bolt: 'one', blast: 'two', nova: 'arp', line: 'fall', chain: 'up', heal: 'up', ward: 'two', rally: 'arp', slam: 'low', leap: 'stab', summon: 'two', drain: 'fall', volley: 'arp', taunt: 'low', frenzy: 'up', curse: 'fall', meteor: 'low', execute: 'stab' };
const sizeOf = (mon, boss) => (boss ? 1.55 : 1) * (mon.quirks || []).reduce((a, q) => a * ((QUIRKS[q] && QUIRKS[q].scale) || 1), 1);
const TIPS = ['Three of the same creature merge into one with another star: the same creature, bigger and far stronger.', 'Any two components forge a finished item, and the same two always make the same one. Tap RECIPES in the party screen.', 'Only one-star creatures are ever befriended or sold. A three-star is nine of a kind.', 'Two creatures sharing an element, a class or a tribe wake a trait. Tap a trait to read it.', 'A feral creature has one trait and hits harder for it. A three-trait creature fits almost any team.', 'Bulwarks and Strikers belong in front. Seers, Rangers and Menders behind.', 'Each element is strong against two others. Tap an element chip to see which.', 'Save gold: every 10 you hold pays 1 interest after each win.', 'Held items change everything. EQUIP BEST in the party screen is a fine start.', 'Your level is your team size. Train at camp to field one more creature.', 'Read THEIR PLAN before you place: leapers, lines and blasts all depend on where you stand.', 'An item on the right creature is worth far more than on the wrong one. Its card says who it suits.'];

export class BattleScene extends Phaser.Scene {
  constructor() { super('battle'); }
  create(data) {
    const run = this.run = G.run, e = this.ent = run && run.z.ents.find(x => x.id === data.id); if (!e) { this.scene.start(run ? 'world' : 'title'); return; }
    G.world.setBiome(run.z.biome); G.world.resetFx(); G.world.mode = '';
    this.phase = 'prep'; this.stage = ''; this.b = null; this.ended = false; this.drag = null; this.hover = null; this.tapFoe = null; this.vu = new Map(); this.byId = new Map(); this.floats = 0; this.sndAt = {}; this.res = null; this.cands = null; this.left = 0; this.sel = 0; this.relicDone = false; this.befDone = false; this.look = null; this.focus = null; this.woke = null; this.tags = null;
    this.foes = foeTeam(run, e); this.fix(); this.tiers = this.tiersNow();
    G.cond.onTick = null; G.cond.speed = 1; G.cond.pace = 1; Object.assign(G.cond.state, { drop: false, boss: e.kind === 'warden', prog: 0.4, kills: 0, bossHp: 1 });
    syncMix(run); G.audio.muffle(false);
    this.build();
    this.input.on('pointerdown', (p, over) => {
      if (over.length || this.modals) return;
      if (this.phase === 'fight') { this.markAt(this.wp(p)); return; }
      if (this.phase !== 'prep') return;
      const w = this.wp(p), hit = this.pick(w); this.tapEmpty = hit ? null : { sx: p.x, sy: p.y };
      if (hit && hit.mine) this.drag = { mon: hit.mon, x: w.x, z: w.z, sx: p.x, sy: p.y, moved: false, id: p.id }; else if (hit) this.tapFoe = { mon: hit.mon, sx: p.x, sy: p.y };
    });
    this.input.on('pointermove', p => { const d = this.drag; if (!d || p.id !== d.id) return; const w = this.wp(p); d.x = w.x; d.z = w.z; if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > 10 * this.m.S) { d.moved = true; G.audio.sfx('pick'); } this.hover = d.moved ? this.cellAt(w) : null; });
    this.input.on('pointerup', p => {
      const d = this.drag, f = this.tapFoe, te = this.tapEmpty; this.drag = null; this.hover = null; this.tapFoe = null; this.tapEmpty = null;
      if (this.phase !== 'prep' || this.modals) return;
      if (d) { if (!d.moved) this.inspect(d.mon, true); else this.place(d.mon, this.wp(p)); }
      else if (f && Math.hypot(p.x - f.sx, p.y - f.sy) < 12 * this.m.S) this.inspect(f.mon, false);
      else if (te && (this.look || this.focus) && Math.hypot(p.x - te.sx, p.y - te.sy) < 12 * this.m.S) { this.look = this.focus = null; this.build(); }      // a tap on nothing puts the strip away
    });
    this.scale.on('resize', this.onResize = () => this.build()); G.autosave = () => keep(run);          // placements and items are part of the run; a fight in progress is simply fought again
    this.events.once('shutdown', () => { this.scale.off('resize', this.onResize); G.autosave = null; G.cond.onTick = null; G.cond.speed = 1; G.cond.state.drop = false; });
  }
  fix() {
    const run = this.run, used = new Set(), cap = teamCap(run); let n = 0;
    for (const m of run.party) { if (!m.slot) continue; const k = m.slot[0] + ',' + m.slot[1]; if (n >= cap || used.has(k) || m.slot[1] < HALF || m.slot[1] >= ROWS || m.slot[0] < 0 || m.slot[0] >= COLS) m.slot = null; else { used.add(k); n++; } }
    if (!n) autoPlace(run);
  }
  wp(p) { const c = toCss(this, p.x, p.y); return G.world.unproject(c.x, c.y); }
  cellAt(w) { let best = null, bd = 0.72; for (let r = HALF; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const d = Math.hypot(cellX(c, r) - w.x, cellZ(r) - w.z); if (d < bd) { bd = d; best = [c, r]; } } return best; }
  pick(w) {
    let best = null, bd = 0.7; const run = this.run, test = (x, z, mon, mine) => { const d = Math.hypot(x - w.x, z - 0.3 - w.z); if (d < bd) { bd = d; best = { mon, mine }; } };
    for (const m of fielded(run)) test(cellX(m.slot[0], m.slot[1]), cellZ(m.slot[1]), m, true);
    benched(run).forEach((m, i) => { const q = benchPos(i); test(q.x, q.z, m, true); });
    for (const f of this.foes) test(cellX(f.c, f.r), cellZ(f.r), f.mon, false);
    return best;
  }
  place(mon, w) {
    const run = this.run, cell = this.cellAt(w);
    if (cell) {
      const occ = run.party.find(m => m.slot && m.slot[0] === cell[0] && m.slot[1] === cell[1]); if (occ === mon) return;
      if (occ) { occ.slot = mon.slot; mon.slot = cell; }
      else { if (!mon.slot && fielded(run).length >= teamCap(run)) { G.audio.sfx('deny'); toast(this, `Level ${run.rank}: only ${teamCap(run)} can fight`, C.red); return; } mon.slot = cell; }
      G.audio.sfx('pick'); G.world.ring(cellX(cell[0], cell[1]), cellZ(cell[1]), 0.6, 0x5aa2ff, 0.3);
    } else if (w.z > BZ - 0.75 && mon.slot) { mon.slot = null; G.audio.sfx('ui'); }
    this.refresh();
  }
  // A trait that has just woken, or climbed a tier, says so: the chip jumps and the board hears it.
  tiersNow() { const o = {}; for (const [t, v] of Object.entries(traitsOf(this.run))) o[t] = v.tier; return o; }
  refresh() {
    this.fix(); syncMix(this.run); const now = this.tiersNow(), was = this.tiers || {}, up = Object.keys(now).filter(t => now[t] >= 0 && now[t] > (was[t] ?? -1)); this.tiers = now;
    if (this.look && !this.run.party.includes(this.look.mon) && this.look.mine) this.look = null;
    if (this.phase !== 'prep') return;
    this.woke = up.length ? new Set(up) : null; this.build();
    if (up.length) { G.audio.sfx('fuse'); G.world.haptic(15); toast(this, up.map(t => TRAIT[t].name).join(' and ') + (up.some(t => (was[t] ?? -1) >= 0) ? ' grows stronger' : up.length > 1 ? ' awaken' : ' awakens'), TRAIT[up[0]].css, this.m.UH * 0.42); }
    this.woke = null;
  }
  // One tap shows a creature in the strip under the title, so foes can be read one after another without opening anything;
  // a second tap on the same one, or a tap on the strip, opens its card.
  card(mon, mine) { if (mine) monCard(this, mon, { run: this.run, onChange: () => this.refresh() }); else monCard(this, mon, { foe: foeMul(this.run, this.ent) }); }
  inspect(mon, mine) { if (this.look && this.look.mon === mon) { this.card(mon, mine); return; } this.look = { mon, mine }; this.focus = null; G.audio.sfx('ui'); this.build(); }
  // the same for a trait: one tap rings everyone on the board who carries it and says what it does now, a second opens all its tiers
  focusOn(t, count) { if (this.focus === t) { traitCard(this, t, count); return; } this.focus = t; this.look = null; G.audio.sfx('ui'); this.build(); }
  strip() {
    const m = this.m, r = this.root, L = this.look, F = this.focus, run = this.run; if (!L && !F) return;
    const x0 = m.left + SIDE + 4, w = m.UW - m.left - m.right - 2 * SIDE - 8, y0 = m.top + 33, h = 44, c = this.add.container(x0, y0), g = this.add.graphics(); r.add(c); c.add(g);
    const z = this.add.zone(w / 2, h / 2, w, h); c.add(z);
    if (L) {
      const mon = L.mon, sp = getSpecies(mon.sp), st = monStats(mon, L.mine ? null : foeExtra(foeMul(run, this.ent), mon.boss)), ab = sp.ab, phys = ['strike', 'leap', 'volley', 'execute'].includes(ab.t), tr = monTraits(mon);
      box(g, 0, 0, w, h, 0x14122a, ELEM[sp.elem].c, 0.94);
      monTile(this, c, 22, h / 2, mon, 36);
      const nm = txt(this, c, 46, 11, monName(mon).slice(0, 18), 13, RARITY_CSS[sp.cost], 0, 0.5, { bold: true }); let x = 46 + nm.width + 8;
      tr.forEach(t => { if (x + 66 > w - 96) return; traitChip(this, c, x, 11, t, 0, 0, { w: 64, label: TRAIT[t].name }); x += 67; });
      if (sp.feral && x + 44 < w - 96) txt(this, c, x + 2, 11, 'Feral', 10, C.dim, 0, 0.5);
      txt(this, c, w - 8, 11, `${Math.round(st.hp)} hp · ${Math.round(st.ad)} atk`, 10, C.text, 1, 0.5);
      const line = `${ab.name}: ${abilityText(ab, phys ? 1 : abScale(mon) * (1 + st.ap / 100) * (1 + st.abPct / 100))}`, max = Math.floor((w - 100) / 4.7);
      txt(this, c, 46, 30, line.length > max ? line.slice(0, max - 1) + '…' : line, 10, C.text, 0, 0.5);
      txt(this, c, w - 8, 30, 'tap for card ›', 9, C.dim, 1, 0.5);
      tap(this, z, w, h, () => this.card(mon, L.mine), { noScale: true });
    } else {
      const D = TRAIT[F], Tt = TRAITS[F], mine = traitsOf(run)[F], theirs = teamTraits(this.foes.map(f => f.mon), [])[F], n = mine ? mine.count : 0, tier = mine ? mine.tier : -1;
      box(g, 0, 0, w, h, 0x14122a, D.c, 0.94); c.add(img(this, null, 16, 12, D.icon, 2, D.c));
      const nm = txt(this, c, 30, 11, D.name, 13, D.css, 0, 0.5, { bold: true }); let x = 30 + nm.width + 8;
      txt(this, c, x, 11, `${traitKind(F)} · you field ${n}${theirs ? ` · they field ${theirs.count}` : ''}`, 10, C.dim, 0, 0.5);
      Tt.n.forEach((k, i) => txt(this, c, w - 8 - (Tt.n.length - 1 - i) * 26, 11, `(${k})`, 12, i <= tier ? D.css : C.dim, 1, 0.5, { bold: i === tier }));
      const i = Math.max(0, tier), line = (tier < 0 ? `At ${Tt.n[0]}: ` : '') + Tt.d(Tt.v[i], i), max = Math.floor((w - 90) / 4.7);
      txt(this, c, 8, 30, line.length > max ? line.slice(0, max - 1) + '…' : line, 10, tier < 0 ? C.dim : C.text, 0, 0.5);
      txt(this, c, w - 8, 30, 'all tiers ›', 9, C.dim, 1, 0.5);
      tap(this, z, w, h, () => traitCard(this, F, n), { noScale: true });
    }
  }

  // ---------- HUD ----------
  build() {
    clear(this); makeRoot(this); this.hpG = null; this.tags = null; this.meter = null;
    if (this.phase === 'prep') this.prepHud(); else if (this.phase === 'fight') this.fightHud(); else this.showStage();
  }
  traitCol(tr, x, y, activeOnly) {
    const list = Object.entries(tr).filter(([, v]) => (activeOnly ? v.tier >= 0 : v.count >= 1)).sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count).slice(0, 9);
    list.forEach(([t, v], i) => { const n = TRAITS[t].n, nx = n[Math.min(n.length - 1, v.tier + 1)], w = SIDE - 12, prep = this.phase === 'prep', ch = traitChip(this, this.root, x, y + i * 21, t, v.count, v.tier, { w, label: `${TRAIT[t].name} ${v.count}/${nx}`, sel: prep && this.focus === t }); const z = this.add.zone(w / 2, 0, w, 20); ch.add(z); tap(this, z, w, 20, () => (prep ? this.focusOn(t, v.count) : traitCard(this, t, v.count)), { noScale: true }); if (this.woke && this.woke.has(t)) { ch.setScale(1.22); this.tweens.add({ targets: ch, scale: 1, duration: 420, ease: 'Back.easeOut' }); G.world.flash(TRAIT[t].c, 0.12); } });
  }
  header() {
    const m = this.m, r = this.root, e = this.ent, run = this.run, g = this.add.graphics(); g.fillStyle(0x0d0b1a, 0.6); g.fillRect(0, 0, m.UW, m.top + 30); r.add(g);
    const name = e.kind === 'pack' ? (e.alpha ? 'ALPHA PACK' : 'WILD PACK') : e.kind === 'rival' ? e.name.toUpperCase() : wardenOf(run).name.toUpperCase();
    txt(this, r, m.cx, m.top + 15, name, 15, e.kind === 'pack' ? (e.alpha ? C.gold : C.green) : C.red, 0.5, 0.5, { bold: true });
    for (let i = 0; i < run.maxHearts; i++) r.add(img(this, null, m.left + 12 + i * 11, m.top + 15, 'heart', 1.2, i < run.hearts ? 0xff5c7a : 0x3a3658));
    txt(this, r, m.left + 20 + run.maxHearts * 11, m.top + 15, `LV ${run.rank}`, 12, C.cyan, 0, 0.5, { bold: true });
    r.add(img(this, null, m.UW - m.right - 46, m.top + 15, 'coin', 1.5, 0xffcd75)); txt(this, r, m.UW - m.right - 36, m.top + 15, String(run.gold), 13, C.gold, 0, 0.5, { bold: true });
  }
  prepHud() {
    const m = this.m, r = this.root, run = this.run, e = this.ent, xl = m.left + 6, xr = m.UW - m.right - 6; this.header();
    // your traits down the left, theirs down the right, the board between
    txt(this, r, xl, m.top + 40, 'YOUR TRAITS', 9, C.dim, 0, 0.5);
    this.traitCol(traitsOf(run), xl, m.top + 56, false);
    const ft = teamTraits(this.foes.map(f => f.mon), []), fl = Object.entries(ft).filter(([, v]) => v.tier >= 0).sort((a, b) => b[1].tier - a[1].tier).slice(0, 4), cw = SIDE - 12;
    if (fl.length) txt(this, r, xr, m.top + 40, 'THEIR TRAITS', 9, C.dim, 1, 0.5);
    fl.forEach(([t, v], i) => { const ch = traitChip(this, r, xr - cw, m.top + 56 + i * 21, t, v.count, v.tier, { w: cw, label: `${TRAIT[t].name} ${v.count}`, sel: this.focus === t }); const z = this.add.zone(cw / 2, 0, cw, 20); ch.add(z); tap(this, z, cw, 20, () => this.focusOn(t, v.count), { noScale: true }); });
    // what they will do that depends on where you stand, and where the leapers of both sides will come down
    const plan = intel(this.foes).slice(0, 3); let iy = m.top + 50 + fl.length * 21 + (fl.length ? 14 : 0);
    if (plan.length) { const y0 = iy - 8, bg = this.add.rectangle(xr + 4, y0, 10, 10, 0x0d0b1a, 0.55).setOrigin(1, 0); r.add(bg); let pw = 60; txt(this, r, xr, iy, 'THEIR PLAN', 9, C.dim, 1, 0.5); iy += 9; for (const line of plan) { const t = txt(this, r, xr, iy, line, 9, '#ffc0c8', 1, 0, { wrap: cw + 70, align: 'right' }); if (iy + t.height > m.UH - m.bot - 128) { t.destroy(); break; } pw = Math.max(pw, t.width); iy += t.height + 1; } bg.setSize(pw + 10, iy - y0 + 2); }
    this.lands = leapPlan(fielded(run).map(a => ({ mon: a, c: a.slot[0], r: a.slot[1] })), this.foes, run.relics).map(l => ({ x: cellX(l.c, l.r), z: cellZ(l.r), team: l.team }));
    // do the elements favour you?
    let adv = 0; for (const a of fielded(run)) for (const f of this.foes) { const x = getSpecies(a.sp).elem, y = getSpecies(f.mon.sp).elem; if (beats(x, y)) adv++; if (beats(y, x)) adv--; }
    const nn = Math.max(1, fielded(run).length * this.foes.length), n = fielded(run).length, cap = teamCap(run), room = n < cap && benched(run).length;
    const fav = Math.abs(adv) / nn > 0.12 ? (adv > 0 ? '   ▲ the elements favour you' : '   ▼ the elements are against you') : '';
    txt(this, r, xl, m.UH - m.bot - 8, `LEVEL ${run.rank}: ${n}/${cap} ON THE BOARD\n${room ? 'drag another up from the bench' : 'drag to arrange · tap to inspect'}`, 9, room ? C.gold : C.dim, 0, 1);
    if (fav) txt(this, r, m.cx, m.UH - m.bot - 8, fav.trim(), 10, adv > 0 ? C.green : C.red);
    const bx = xr - 64, by = m.UH - m.bot - 28;
    btn(this, r, bx, by - 84, 128, 26, e.kind === 'rival' ? 'FLEE' : 'BACK', () => this.scene.start('world', { retreat: e.kind === 'rival' }), { size: 12 });
    btn(this, r, bx - 33, by - 46, 62, 34, 'AUTO', () => { autoPlace(run); autoEquip(run); this.refresh(); }, { size: 12, sfx: 'pick' });
    btn(this, r, bx + 33, by - 46, 62, 34, 'PARTY', () => partyScreen(this, run, { onChange: () => this.refresh() }), { size: 12 });
    btn(this, r, bx, by, 128, 44, 'FIGHT', () => this.start(), { fill: 0x4a2030, border: 0xff5c7a, size: 18, icon: 'sword', sfx: 'wave' }).setDisabled(!n);
    // every creature on the board wears its name at its feet, in its rarity's colour
    this.tags = [];
    btn(this, r, xl + 34, m.UH - m.bot - 50, 68, 18, save.opts.names === false ? 'NAMES OFF' : 'NAMES ON', () => { save.opts.names = save.opts.names === false; persist(); this.build(); }, { size: 9 });
    const tag = (mon, c0, r0) => { const sp = getSpecies(mon.sp), t = txt(this, r, -99, -99, spName(sp).slice(0, 11), 8, RARITY_CSS[sp.cost], 0.5, 0.5, { bold: true }); t.setAlpha(0.95); this.tags.push({ t, x: cellX(c0, r0), z: cellZ(r0) + 0.52, mon }); };
    for (const f of this.foes) tag(f.mon, f.c, f.r); for (const a of fielded(run)) tag(a, a.slot[0], a.slot[1]);
    this.strip();
  }
  fightHud() {
    const m = this.m, r = this.root; this.header();
    this.hpG = this.add.graphics(); r.add(this.hpG);
    this.traitCol(traitsOf(this.run), m.left + 6, m.top + 62, true);
    // who is doing the work: your creatures by damage dealt, live, down the right
    { const x0 = m.UW - m.right - SIDE + 6, w = SIDE - 12, mine = this.b ? this.b.units.filter(u => u.team === 0 && !u.summoned) : [];
      txt(this, r, x0 + w, m.top + 56, 'DAMAGE', 9, C.dim, 1, 0.5); const g = this.add.graphics(); r.add(g);
      this.meter = { g, x0, w, y0: m.top + 66, at: -99, rows: mine.map(u => ({ u, tile: monTile(this, r, x0 + 12, -99, u.mon, 22, { plain: true }), num: txt(this, r, x0 + w, -99, '', 9, C.text, 1, 0.5) })) }; }
    const by = m.UH - m.bot - 34;
    const sb = btn(this, r, m.left + 36, by + 6, 56, 40, '×' + (save.opts.speed || 1), () => { save.opts.speed = (save.opts.speed || 1) % 3 + 1; persist(); G.cond.speed = save.opts.speed; sb.setLabel('×' + save.opts.speed); }, { size: 15 });
    this.clock = txt(this, r, m.left + 72, by + 6, '', 11, C.dim, 0, 0.5);
    if (!save.marked) txt(this, r, m.cx, m.UH - m.bot - 10, 'tap a foe to mark it', 10, C.dim);
  }
  markAt(w) {
    const b = this.b; if (!b || this.ended) return; let best = null, bd = 0.85;
    for (const u of b.units) { if (u.dead || u.team !== 1) continue; const d = Math.hypot(u.x - w.x, u.z - 0.3 * u.scale - w.z); if (d < bd) { bd = d; best = u; } }
    if (!best) return; b.mark(0, b.focus[0] === best ? null : best); G.audio.sfx('pick'); G.world.ring(best.x, best.z, 1, 0xff3355, 0.3);
    if (!save.marked) { save.marked = true; persist(); toast(this, 'Marked: your team will go for it', C.red, this.m.UH * 0.2); }
  }

  // ---------- the fight ----------
  start() {
    const run = this.run; if (!fielded(run).length) return;
    keep(run); this.b = makeBattle(run, this.ent); this.n0 = [0, 1].map(k => this.b.units.filter(u => u.team === k && !u.summoned).length); this.vu.clear(); this.byId.clear(); this.phase = 'fight'; this.ended = false;
    G.cond.speed = save.opts.speed || 1; G.cond.state.prog = 0.6; G.cond.state.kills = 0; G.cond.onTick = () => this.tick();
    G.world.flash(0xffffff, 0.35); this.build(); this.splash('FIGHT!', C.text);
  }
  splash(str, color) {
    if (!this.root) return; const m = this.m, t = txt(this, this.root, m.cx, m.UH * 0.4, str, 46, color, 0.5, 0.5, { bold: true }); t.setDepth(80).setScale(2.2).setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 180, ease: 'Back.Out' }); this.tweens.add({ targets: t, alpha: 0, y: t.y - 20, delay: 650, duration: 300, onComplete: () => t.destroy() });
  }
  tick() {
    const b = this.b; if (!b || this.ended) return;
    b.tick(); this.drain();
    // the band lets loose for the finale: once either side is down to its last third
    const st = G.cond.state, left = k => b.units.filter(u => !u.dead && !u.summoned && u.team === k).length, last = k => this.n0[k] > 1 && left(k) <= Math.max(1, Math.ceil(this.n0[k] / 3));
    if (!st.drop && (last(0) || last(1))) { st.drop = true; G.audio.sfx('drop'); }
    st.prog = Math.min(1, 0.6 + b.t / (TPS * 30) * 0.4);
    if (st.boss) { const boss = b.units.find(u => u.boss); if (boss) st.bossHp = Math.max(0, boss.hp / boss.maxHp); }
    if (b.winner !== null) { this.ended = true; st.drop = false; G.cond.onTick = null; G.cond.speed = 1; G.world.shake(0.5); G.world.flash(b.winner === 0 ? 0xffffff : 0xff5c7a, 0.5); this.splash(b.winner === 0 ? 'VICTORY!' : 'DEFEAT', b.winner === 0 ? C.gold : C.red); this.time.delayedCall(1100, () => this.finish()); }
  }
  snd(name, gap = 70) { const now = performance.now(); if (now - (this.sndAt[name] || 0) < gap) return; this.sndAt[name] = now; G.audio.sfx(name); }
  float(u, str, css) {
    if (this.floats > 5 || !this.root) return; const p = G.world.project(u.x, 1.5 * u.scale + 0.5, u.z), q = toUnits(this, p.x, p.y), t = txt(this, this.root, q.x, q.y, str, 11, css, 0.5, 0.5, { bold: true });
    this.floats++; this.tweens.add({ targets: t, y: q.y - 18, alpha: 0, duration: 800, delay: 250, onComplete: () => { t.destroy(); this.floats--; } });
  }
  drain() {
    const b = this.b, W = G.world, tl = G.cond.tickLen() / G.cond.speed;
    if (this.byId.size !== b.units.length) { this.byId.clear(); for (const u of b.units) this.byId.set(u.id, u); }
    const U = id => this.byId.get(id), EC = el => (el === 'heal' ? 0x6fe07a : el === 'spirit' ? 0x9ff0d8 : (ELEM[el] || ELEM.arcane).c);
    for (const ev of b.ev) {
      switch (ev.t) {
        case 'dmg': { const u = U(ev.u); if (!u) break; if (ev.dot && ev.v < u.maxHp * 0.012) break; const col = u.team === 0 ? 0xff8a9a : ev.crit ? 0xffd24d : ev.dot ? 0xff9a4d : ev.kind === 'magic' ? 0x9ad4ff : 0xffffff; W.num(u.x, u.z, ev.v, col, ev.crit || ev.strong, 0.9 + 0.5 * u.scale); if (!ev.dot) { W.burst(u.x, u.z, ev.pack ? 0xf0a860 : col, ev.crit || ev.pack ? 6 : 2, { spd: 2.2, y: 0.5 }); this.snd(ev.crit ? 'crit' : 'hit'); if (ev.strong && u.team === 1) { const now = performance.now(); if (now - (this.strongAt || 0) > 220) { this.strongAt = now; W.pop('g_arrow', u.x + 0.35, u.z, 0xa7f070, { size: 0.34, dur: 0.45, y: 0.9 + 0.5 * u.scale, rise: 0.5 }); } } } break; }
        case 'heal': { const u = U(ev.u); if (u) { W.num(u.x, u.z, ev.v, 0x6fe07a, false, 0.9 + 0.5 * u.scale); W.burst(u.x, u.z, 0x6fe07a, 3, { spd: 1, up: 2, grav: -1, y: 0.4 }); } break; }
        case 'shield': { const u = U(ev.u); if (u) W.ring(u.x, u.z, 0.6, 0xf4f4f4, 0.3); break; }
        case 'atk': { const a = U(ev.u), t = U(ev.tg); if (!a || !t) break; if (ev.ranged) W.shot(a.x, a.z, t.x, t.z, EC(a.elem), Math.max(0.08, (ev.delay || 2) * tl), { arc: 0.25 }); else W.pop('slash', t.x, t.z, ev.crit ? 0xffd24d : 0xffffff, { dur: 0.16, y: 0.25, size: 0.9, rise: 0 }); break; }
        case 'cast': { const u = U(ev.u); if (!u) break; W.ring(u.x, u.z, 1, EC(ev.el), 0.4); W.burst(u.x, u.z, EC(ev.el), 8, { spd: 2, up: 3, y: 0.6 }); G.audio.sing(ev.el, FIG[u.sp.ab.t] || 'one', u.star); if (!ev.echo) this.float(u, ev.name, (ELEM[ev.el] || ELEM.arcane).css); break; }
        case 'die': { const u = U(ev.u); W.burst(ev.x, ev.z, 0xffffff, 14, { spd: 3.5, up: 2 }); W.ring(ev.x, ev.z, 0.9, u && u.team === 0 ? 0x5aa2ff : 0xff6b8a, 0.4); W.shake(u && u.boss ? 0.9 : 0.25); this.snd(u && u.boss ? 'bossDie' : 'kill', 40); G.cond.state.kills++; if (u && u.team === 0) W.haptic(15); break; }
        case 'revive': { const u = U(ev.u); if (u) { W.ring(u.x, u.z, 1.2, 0xffd24d, 0.6); W.burst(u.x, u.z, 0xffd24d, 20, { spd: 2, up: 4 }); this.snd('heal'); this.float(u, 'RISES!', C.gold); } break; }
        case 'leap': { const u = U(ev.u); if (u) { W.burst(u.fx ?? u.x, u.fz ?? u.z, 0xc8c8e8, 6, { spd: 1.5 }); this.snd('dash'); } break; }
        case 'stun': { const u = U(ev.u); if (u) W.burst(u.x, u.z, 0xfff7a8, 3, { spd: 1.5, y: 1 }); break; }
        case 'arc': { const a = U(ev.a), c = U(ev.b); if (a && c) { W.bolt(a.x, a.z, c.x, c.z, EC(ev.el)); if (ev.el !== 'heal') this.snd('zap'); } break; }
        case 'shot': { const a = U(ev.a), c = U(ev.b); if (a && c) { W.shot(a.x, a.z, c.x, c.z, EC(ev.el), 2 * tl, { big: ev.big, delay: (ev.delay || 0) * tl }); this.snd('eshoot'); } break; }
        case 'beam': W.beam(ev.x1, ev.z1, ev.x2, ev.z2, EC(ev.el), 0.4, 0.32); W.shake(0.2); this.snd('zap'); break;
        case 'coin': W.pop('coin', ev.x, ev.z, 0xffcd75, { size: 0.5, dur: 0.7 }); this.snd('coin'); break;
        case 'fx': {
          const c = EC(ev.el), r = ev.r || 1;
          if (ev.k === 'slash') W.pop('slash', ev.x, ev.z, c, { dur: 0.22, y: 0.2, size: 1.5 * r, rise: 0 });
          else if (ev.k === 'hit') W.burst(ev.x, ev.z, c, 8, { spd: 2.5, y: 0.5 });
          else if (ev.k === 'dive') { W.shot(ev.x - 0.4, ev.z - 2.2, ev.x, ev.z, 0x9fd8ff, 0.12, { big: true, arc: 2.4 }); W.pop('slash', ev.x, ev.z, 0x9fd8ff, { dur: 0.25, y: 0.3, size: 1.7, rise: 0 }); W.burst(ev.x, ev.z, 0x9fd8ff, 8, { spd: 3, y: 0.6 }); this.snd('dash'); }
          else if (ev.k === 'cleave') { W.ring(ev.x, ev.z, r, 0xd98c6a, 0.25); W.pop('slash', ev.x, ev.z, 0xd98c6a, { dur: 0.2, y: 0.2, size: 2.2, rise: 0 }); }
          else if (ev.k === 'boom') { W.ring(ev.x, ev.z, r * 1.1, c, 0.4); W.burst(ev.x, ev.z, c, 18, { spd: 4, up: 3 }); W.shake(0.35 + (ev.shake ? 0.5 : 0)); this.snd('boom'); }
          else if (ev.k === 'nova') { W.ring(ev.x, ev.z, Math.min(6, r * 1.1), c, 0.5); W.ring(ev.x, ev.z, Math.min(6, r * 0.7), 0xffffff, 0.35); W.burst(ev.x, ev.z, c, 16, { spd: 5 }); W.shake(0.3); this.snd('wave'); }
          else if (ev.k === 'ward') { W.ring(ev.x, ev.z, r, 0xf4f4f4, 0.4); this.snd('heal'); }
          else if (ev.k === 'meteor') { W.ring(ev.x, ev.z, r, c, 8 * tl); W.shot(ev.x - 2.5, ev.z - 5, ev.x, ev.z, c, 8 * tl, { big: true, arc: 4 }); this.snd('warn'); }
          else if (ev.k === 'bolt') { W.bolt(ev.x + 0.6, ev.z - 3.5, ev.x, ev.z, c); W.burst(ev.x, ev.z, c, 8, { spd: 3 }); this.snd('zap'); }
          break;
        }
      }
    }
    b.ev.length = 0;
  }

  update(time, ms) {
    const dt = Math.min(0.05, ms / 1000), run = this.run; if (!run || !this.ent) return;
    const v = { units: [], bench: null, benchN: 0, benchPos, side: SIDE * 2 / this.m.UW, hover: this.hover, cells: null, drag: null, beat: G.cond.pulse, drop: false }, A = G.atlas, d = this.drag && this.drag.moved ? this.drag : null;
    const held = mon => (mon.gear || []).filter(Boolean).map(it => { const art = itemArt(it), icons = art && A.frames[art] ? [art] : itemIcons(it); return { icons, c: A.frames[icons[0]].full ? 0xffffff : RARITIES[it.rar].c }; }), de = d ? getSpecies(d.mon.sp).elem : null;
    const F = this.focus, Lk = this.look, who = mon => { const sp = getSpecies(mon.sp), has = F && monTraits(mon).includes(F); return { cls: sp.cls, feral: sp.feral, lit: has ? TRAIT[F].c : Lk && Lk.mon === mon ? 0xffffff : 0, dim: !!F && !has }; };
    if (this.tags && !this.b) {
      const put = [], on = save.opts.names !== false;
      for (const g of this.tags) { if (!g.t.active) continue; const p = G.world.project(g.x, 0, g.z), q = toUnits(this, p.x, p.y); g.q = q; g.t.setVisible(on && !(d && d.mon === g.mon)).setAlpha(F && !monTraits(g.mon).includes(F) ? 0.35 : 0.95); }
      // two names that would run into each other: the later one drops a line
      for (const g of this.tags.filter(g => g.t.active && g.t.visible).sort((a, b) => a.q.y - b.q.y || a.q.x - b.q.x)) { let y = g.q.y; for (const h of put) if (Math.abs(h.y - y) < 8 && Math.abs(h.x - g.q.x) < (h.w + g.t.width) / 2 + 3) y = h.y + 8.5; g.t.setPosition(g.q.x, y); put.push({ x: g.q.x, y, w: g.t.width }); }
    }
    if (!this.b) {
      for (const f of this.foes) { const fe = getSpecies(f.mon.sp).elem; v.units.push({ frame: A.mon(f.mon), x: cellX(f.c, f.r), z: cellZ(f.r), team: 1, hp: null, star: f.mon.star, size: sizeOf(f.mon, f.boss), flip: 1, boss: f.boss, elem: fe, idle: true, shiny: f.mon.shiny, gear: held(f.mon), hint: de ? (beats(de, fe) ? 1 : beats(fe, de) ? -1 : 0) : 0, ...who(f.mon) }); }
      v.lands = this.lands;
      for (const m of fielded(run)) { if (d && d.mon === m) continue; v.units.push({ frame: A.mon(m), x: cellX(m.slot[0], m.slot[1]), z: cellZ(m.slot[1]), team: 0, hp: null, star: m.star, size: sizeOf(m), flip: 1, elem: getSpecies(m.sp).elem, idle: true, shiny: m.shiny, gear: held(m), ...who(m) }); }
      const bn = benched(run); v.benchN = Math.max(BENCH, Math.min(2 * BENCH, benchCap(run)), bn.length);
      v.bench = bn.map((m, i) => { const q = benchPos(i); const sp = getSpecies(m.sp); return { frame: A.mon(m), x: q.x, z: q.z, size: sizeOf(m), star: m.star, grow: GROW[m.star], hidden: !!(d && d.mon === m), cls: sp.cls, feral: sp.feral }; });
      if (d) { v.cells = 'mine'; v.drag = { frame: A.mon(d.mon), x: d.x, z: d.z, size: sizeOf(d.mon) }; }
    } else {
      const b = this.b, k = 1 - Math.exp(-dt * 16);
      for (const u of b.units) {
        let q = this.vu.get(u.id); if (!q) { q = { x: u.x, z: u.z }; this.vu.set(u.id, q); } const moving = Math.hypot(u.x - q.x, u.z - q.z) > 0.08; q.x += (u.x - q.x) * k; q.z += (u.z - q.z) * k;
        v.units.push({ frame: A.mon(u.mon), x: q.x, z: q.z, team: u.team, hp: u.hp / u.maxHp, shield: u.shield / u.maxHp, mana: u.mana / u.st.mana, star: u.star, size: u.scale, flip: u.face, flash: u.flash > 0, lunge: u.lunge, cast: u.castT, moving, back: u.team === 0 && !this.ended, stun: u.stunT > 0, burn: u.burnT > 0, chill: u.chillT > 0, boss: u.boss, ghost: u.summoned, dead: u.dead, elem: u.elem, idle: this.ended, shiny: u.mon.shiny, cls: getSpecies(u.mon.sp).cls, feral: getSpecies(u.mon.sp).feral });
      }
      v.drop = G.cond.state.drop;
      const fo = b.focus[0]; if (fo && !fo.dead && !this.ended) { const q = this.vu.get(fo.id) || fo; v.mark = { x: q.x, z: q.z, top: 1.1 * fo.scale + 0.5 }; }
      if (this.phase === 'fight') this.fightDraw(b);
    }
    G.world.drawBattle(v, dt);
  }
  fightDraw(b) {
    const m = this.m, g = this.hpG; if (!g || !g.active) return;
    let a = 0, am = 0, f = 0, fm = 0; for (const u of b.units) { if (u.summoned) continue; if (u.team === 0) { a += Math.max(0, u.dead ? 0 : u.hp); am += u.maxHp; } else { f += Math.max(0, u.dead ? 0 : u.hp); fm += u.maxHp; } }
    const x0 = Math.max(m.left, m.right) + 8, w = m.cx - 14 - x0, y = m.top + 36; g.clear();
    g.fillStyle(0x0d0b1a, 0.85); g.fillRect(x0 - 2, y - 2, w + 4, 12); g.fillRect(m.cx + 12, y - 2, w + 4, 12);
    g.fillStyle(0x6fe07a); g.fillRect(x0 + w * (1 - a / am), y, w * a / am, 8); g.fillStyle(0xff5c7a); g.fillRect(m.cx + 14, y, w * f / fm, 8);
    const M = this.meter; if (M && M.g.active && b.t - M.at >= 6) {
      M.at = b.t; M.g.clear(); const rows = M.rows.slice().sort((a, c) => c.u.dealt - a.u.dealt), top = Math.max(1, rows[0] ? rows[0].u.dealt : 1), bw = M.w - 28;
      rows.forEach((q, i) => { const y = M.y0 + 12 + i * 25, show = i < 6; q.tile.setVisible(show).setPosition(M.x0 + 12, y).setAlpha(q.u.dead ? 0.4 : 1); q.num.setVisible(show);
        if (!show) return; M.g.fillStyle(0x0d0b1a, 0.7); M.g.fillRect(M.x0 + 26, y - 10, bw, 20); M.g.fillStyle(q.u.dead ? 0x4a4670 : i === 0 ? 0xffcd75 : 0x6fe07a, 0.9); M.g.fillRect(M.x0 + 26, y + 4, bw * q.u.dealt / top, 5);
        q.num.setPosition(M.x0 + M.w - 2, y - 4).setText(q.u.dealt >= 10000 ? (q.u.dealt / 1000).toFixed(1) + 'k' : String(Math.round(q.u.dealt))); });
    }
    if (this.clock) { const s = Math.floor(b.t / TPS); this.clock.setText(b.t > TPS * 40 ? 'OVERTIME' : `${s}s`); this.clock.setColor(b.t > TPS * 40 ? C.red : C.dim); }
  }

  // ---------- after ----------
  finish() {
    const run = this.run, sum = this.sum = this.b.summary(), res = this.res = afterBattle(run, this.ent, sum);
    G.cond.state.prog = 0.3; G.cond.state.drop = false; this.phase = 'result'; this.stage = 'summary';
    if (res.win) { G.audio.outro(); G.audio.sfx(res.rankUp ? 'levelup' : 'chest'); if (res.loot.some(it => it.rar >= 4)) { G.world.flash(0xffc531, 0.6); G.world.haptic(50); } } else G.audio.sfx('hurt');
    if (run.over) settle(run); else keep(run);
    this.build();
  }
  showStage() { if (this.stage === 'summary') this.summary(); else if (this.stage === 'relic') this.relicPick(); else if (this.stage === 'befriend') this.befriend(); }
  next() {
    const res = this.res, run = this.run;
    if (res.win && res.relics && !this.relicDone) this.stage = 'relic';
    else if (res.win && res.catchables.length && !this.befDone) this.stage = 'befriend';
    else { keep(run); this.scene.start('world', { retreat: !res.win && this.ent.kind !== 'pack', rankUp: res.rankUp > 0, cleared: res.win && this.ent.kind === 'warden' }); return; }
    this.build();
  }
  summary() {
    const run = this.run, res = this.res, sum = this.sum, win = res.win;
    const top = sum.units.filter(u => u.team === (win ? 0 : 1)).sort((a, b) => b.dealt - a.dealt).slice(0, 4), mx = Math.max(1, ...top.map(u => u.dealt));
    const hl = win ? 48 + (res.rankUp ? 20 : 0) + (res.charms ? 16 : 0) + res.loot.length * 33 : 124, h = 44 + Math.max(hl, 20 + top.length * 36) + 52;
    const s = sheet(this, win ? 'VICTORY' : 'DEFEAT', { modal: true, w: WIDE, h, color: win ? C.gold : C.red, border: win ? 0xffcd75 : 0xff5c7a }), c = s.c, L = s.L, R = s.R; let y = s.y + 6;
    if (win) {
      c.add(img(this, null, L.x + 10, y + 6, 'coin', 2, 0xffcd75)); txt(this, c, L.x + 24, y + 6, `+${res.gold} gold${res.interest ? `  +${res.interest} interest` : ''}`, 13, C.gold, 0, 0.5, { bold: true });
      txt(this, c, L.x + L.w - 4, y + 6, `+${res.xp} XP`, 12, C.cyan, 1, 0.5); y += 22;
      if (res.rankUp) { txt(this, c, L.cx, y + 6, `LEVEL ${run.rank}! You can field ${teamCap(run)} creatures`, 12, C.cyan, 0.5, 0.5, { bold: true }); y += 20; }
      if (res.charms) { txt(this, c, L.cx, y + 6, '+1 Twine Charm', 11, C.text); y += 16; }
      res.loot.forEach((it, i) => itemRow(this, c, L.x, y + 6 + i * 33, L.w, it, () => itemCard(this, it)));
    } else {
      txt(this, c, L.cx, y + 16, `−${res.heartsLost} ♥`, 26, C.red, 0.5, 0.5, { bold: true });
      for (let i = 0; i < run.maxHearts; i++) c.add(img(this, null, L.cx + (i - (run.maxHearts - 1) / 2) * 16, y + 46, 'heart', 2, i < run.hearts ? 0xff5c7a : 0x3a3658));
      txt(this, c, L.cx, y + 70, run.over ? 'No hearts remain.' : TIPS[(run.stats.battles + run.zi) % TIPS.length], 11, C.dim, 0.5, 0, { wrap: L.w - 20 });
    }
    y = s.y + 6; txt(this, c, R.x, y + 2, win ? 'TOP DAMAGE' : 'WHAT HURT YOU', 10, C.dim, 0, 0.5); y += 12;
    top.forEach((u, i) => { const t = monTile(this, c, R.x + 16, y + 16 + i * 36, u.mon, 30); tap(this, t, 30, 30, () => monCard(this, u.mon, win ? { run } : {})); txt(this, c, R.x + 38, y + 8 + i * 36, monName(u.mon), 11, C.text, 0, 0.5); const g = this.add.graphics(); g.fillStyle(0x0d0b1a); g.fillRect(R.x + 38, y + 17 + i * 36, R.w - 100, 8); g.fillStyle(win ? 0x6fe07a : 0xff5c7a); g.fillRect(R.x + 39, y + 18 + i * 36, (R.w - 102) * u.dealt / mx, 6); c.add(g); txt(this, c, R.x + R.w - 4, y + 21 + i * 36, String(Math.round(u.dealt)), 11, C.text, 1, 0.5); });
    const by = s.y + s.h - 20, bw = 170;
    if (win) btn(this, c, s.cx, by, 200, 36, res.relics ? 'CLAIM A RELIC' : res.catchables.length ? 'BEFRIEND' : 'ONWARD', () => { s.close(); this.next(); }, { fill: 0x2a4a30, border: 0xa7f070 });
    else if (run.over) btn(this, c, s.cx, by, 200, 36, 'CONTINUE', () => { s.close(); endRun(this, run); }, { fill: 0x3a2040, border: 0xff5c7a });
    else { btn(this, c, s.cx - bw / 2 - 6, by, bw, 36, 'FALL BACK', () => { s.close(); this.next(); }, {}); btn(this, c, s.cx + bw / 2 + 6, by, bw, 36, 'TRY AGAIN', () => { s.close(); this.scene.restart({ id: this.ent.id }); }, { fill: 0x4a2030, border: 0xff5c7a }); }
  }
  relicPick() { relicPick(this, this.run, this.res.relics, () => { this.relicDone = true; this.next(); }); }
  befriend() { befriendSheet(this, this.run, () => { this.befDone = true; this.next(); }); }
}

// Who stayed behind after a win. The offer lives on the run (`run.wild`) until it is settled, so closing the game
// on scene screen loses nothing: the overworld opens it again.
export function befriendSheet(scene, run, done) {
  const w = run.wild; if (!w || !w.cands.length) { run.wild = null; done(); return; }
  if (w.sel === undefined) w.sel = 0;
    const list = w.cands, n = list.length, rows = Math.ceil(n / 2), s = sheet(scene, 'BEFRIEND', { modal: true, w: WIDE, h: Math.max(262, 122 + rows * 44), color: C.green, border: 0xa7f070 }), c = s.c, redo = () => { s.close(); befriendSheet(scene, run, done); };
  const throwCharm = (x, charmId) => {
    if (!x || w.left <= 0) return;
    if (partyFull(run) && !wouldMerge(run, x.mon)) { G.audio.sfx('deny'); toast(scene, 'No room: release a creature first (PARTY)', C.red); return; }
    const r = tryCatch(run, x.mon, charmId, x.tries); if (!r) { G.audio.sfx('deny'); return; }
    if (r.ok) { x.got = true; w.left--; G.audio.sfx('levelup'); G.world.flash(0xa7f070, 0.4); G.world.haptic(30); keep(run); redo(); toast(scene, `${monName(x.mon)} joins you!`, C.green); if (r.merges.length) celebrate(scene, run, r.merges, () => syncMix(run)); }
    else { x.tries++; if (x.tries >= 3) x.gone = true; G.audio.sfx('deny'); keep(run); redo(); toast(scene, x.gone ? 'It slipped away for good' : 'It shook free! It is warming to you…', x.gone ? C.red : C.cyan); }
  };
    const total = run.charms.twine + run.charms.silver + run.charms.star, open = w.left > 0 && list.some(x => !x.gone && !x.got);
    if (list[w.sel].gone || list[w.sel].got) { const k = list.findIndex(x => !x.gone && !x.got); if (k >= 0) w.sel = k; }
    // left two thirds: who is here. right third: the charms.
    const lw = s.w - 196, rw = (lw - 8) / 2, rx = s.x + lw + 12, rwid = s.w - lw - 12;
    txt(scene, c, s.x + lw / 2, s.y + 6, !open ? 'That is all for scene pack.' : total ? `Pick one and throw a charm.${w.left > 1 ? ' (Two, thanks to your Duet.)' : ''}` : 'You are out of charms. Buy more at camp.', 11, C.dim);
    list.forEach((x, i) => {
      const x0 = s.x + (i % 2) * (rw + 8), y = s.y + 20 + Math.floor(i / 2) * 44, mon = x.mon, sp = getSpecies(mon.sp), g = scene.add.graphics(), on = i === w.sel && open && !x.gone && !x.got;
      box(g, x0, y, rw, 40, on ? 0x26304a : 0x16142c, on ? 0xffffff : 0x3a3658); c.add(g);
      const z = scene.add.zone(x0 + rw / 2, y + 20, rw, 40); c.add(z); tap(scene, z, rw, 40, () => { if (!x.gone && !x.got) { w.sel = i; redo(); } }, { noScale: true });
      const t = monTile(scene, c, x0 + 21, y + 20, mon, 34); tap(scene, t, 34, 34, () => monCard(scene, mon)); if (x.gone) t.setAlpha(0.3);
      txt(scene, c, x0 + 44, y + 12, monName(mon).slice(0, 20), 12, x.gone ? C.dim : RARITY_CSS[sp.cost], 0, 0.5, { bold: true });
      txt(scene, c, x0 + 44, y + 28, monTraits(mon).map(k => TRAIT[k].name).join(' · '), 9, C.dim, 0, 0.5);
      const have = run.party.filter(p => p.sp === mon.sp && p.star === 1).length;
      const tag = x.got ? ['JOINED', C.green] : x.gone ? ['fled', C.dim] : wouldMerge(run, mon) ? ['STAR UP!', C.gold] : have ? [`have ${have} of 3`, C.gold] : !(save.codex[mon.sp]?.c) ? ['NEW', C.pink] : x.tries ? [`+${x.tries * 15}%`, C.cyan] : null;
      if (tag) txt(scene, c, x0 + rw - 6, y + 28, tag[0], 10, tag[1], 1, 0.5, { bold: true });
    });
    const cur = list[w.sel];
    CHARMS.forEach((ch, i) => {
      const have = run.charms[ch.id], ok = open && cur && !cur.gone && !cur.got && have > 0, pct = cur ? Math.round(catchChance(run, cur.mon, ch.id, cur.tries) * 100) : 0, y = s.y + 40 + i * 56;
      btn(scene, c, rx + rwid / 2, y, rwid, 38, ok || have ? `${pct}%` : '—', () => throwCharm(cur, ch.id), { icon: ch.icon, iconScale: 2, size: 15, fill: 0x203a2a, border: 0xa7f070, sfx: 'dash' }).setDisabled(!ok);
      txt(scene, c, rx + rwid / 2, y + 27, `${ch.name} ×${have}`, 9, C.dim);
    });
    const by = s.y + s.h - 18;
    btn(scene, c, s.x + 54, by, 108, 30, 'PARTY', () => partyScreen(scene, run, { onChange: redo }), { size: 12, icon: 'paw' });
    btn(scene, c, s.x + lw - 84, by, 168, 32, open && total ? 'LEAVE THEM BE' : 'ONWARD', () => { run.wild = null; keep(run); s.close(); done(); }, open && total ? {} : { fill: 0x2a4a30, border: 0xa7f070 });
}
