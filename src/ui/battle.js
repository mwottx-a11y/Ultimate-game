// The battle screen: place your team, watch the fight (and hit the DROP), collect, befriend.
import Phaser from 'phaser';
import { G, C, makeRoot, clear, txt, btn, box, tap, monTile, monName, traitChip, toast, toCss, toUnits } from './kit.js';
import { sheet, monCard, itemRow, itemCard, partyScreen, traitCard } from './panels.js';
import { syncMix, keep, celebrate, endRun, settle } from './common.js';
import { foeTeam, wardenOf, fielded, benched, teamCap, benchCap, autoPlace, autoEquip, makeBattle, afterBattle, traitsOf, takeRelic, tryCatch, catchChance, partyFull, wouldMerge } from '../sim/run.js';
import { teamTraits, TPS } from '../sim/battle.js';
import { getSpecies } from '../data/species.js';
import { ELEM, CLASS, TRAITS, COLS, ROWS, HALF, cellX, cellZ, beats, RARITY_CSS } from '../data/core.js';
import { CHARMS } from '../data/items.js';
import { QUIRKS, RELICS } from '../data/relics.js';
import { save, persist } from '../save.js';

const BZ = cellZ(ROWS - 1) + 1.3, benchPos = i => ({ x: ((i % 7) - 3) * 0.92, z: BZ + Math.floor(i / 7) * 0.95 });
const FIG = { strike: 'stab', bolt: 'one', blast: 'two', nova: 'arp', line: 'fall', chain: 'up', heal: 'up', ward: 'two', rally: 'arp', slam: 'low', leap: 'stab', summon: 'two', drain: 'fall', volley: 'arp', taunt: 'low', frenzy: 'up', curse: 'fall', meteor: 'low', execute: 'stab' };
const sizeOf = (mon, boss) => (boss ? 1.55 : 1) * (mon.quirks || []).reduce((a, q) => a * ((QUIRKS[q] && QUIRKS[q].scale) || 1), 1);
const TIPS = ['Three of the same creature merge into a stronger form.', 'Two creatures of one element or class wake a trait. Tap a trait to read it.', 'Bulwarks and Strikers belong in front. Seers, Rangers and Menders behind.', 'Each element is strong against two others. Tap an element chip to see which.', 'Save gold: every 10 you hold pays 1 interest after each win.', 'Held items change everything. EQUIP BEST in the party screen is a fine start.', 'Train at camp to raise your rank and field one more creature.', 'Save the DROP for when the fight is close, or use it to end one fast.'];

export class BattleScene extends Phaser.Scene {
  constructor() { super('battle'); }
  create(data) {
    const run = this.run = G.run, e = this.ent = run && run.z.ents.find(x => x.id === data.id); if (!e) { this.scene.start(run ? 'world' : 'title'); return; }
    G.world.setBiome(run.z.biome); G.world.resetFx(); G.world.mode = '';
    this.phase = 'prep'; this.stage = ''; this.b = null; this.ended = false; this.drag = null; this.hover = null; this.tapFoe = null; this.vu = new Map(); this.byId = new Map(); this.floats = 0; this.sndAt = {}; this.res = null; this.cands = null; this.left = 0; this.sel = 0; this.relicDone = false; this.befDone = false;
    this.foes = foeTeam(run, e); this.fix();
    G.cond.onTick = null; G.cond.speed = 1; G.cond.pace = 1; Object.assign(G.cond.state, { drop: false, boss: e.kind === 'warden', prog: 0.4, kills: 0, bossHp: 1 });
    syncMix(run); G.audio.muffle(false);
    this.build();
    this.input.on('pointerdown', (p, over) => {
      if (over.length || this.modals) return;
      if (this.phase === 'fight') { this.markAt(this.wp(p)); return; }
      if (this.phase !== 'prep') return;
      const w = this.wp(p), hit = this.pick(w);
      if (hit && hit.mine) this.drag = { mon: hit.mon, x: w.x, z: w.z, sx: p.x, sy: p.y, moved: false, id: p.id }; else if (hit) this.tapFoe = { mon: hit.mon, sx: p.x, sy: p.y };
    });
    this.input.on('pointermove', p => { const d = this.drag; if (!d || p.id !== d.id) return; const w = this.wp(p); d.x = w.x; d.z = w.z; if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > 10 * this.m.S) { d.moved = true; G.audio.sfx('pick'); } this.hover = d.moved ? this.cellAt(w) : null; });
    this.input.on('pointerup', p => {
      const d = this.drag, f = this.tapFoe; this.drag = null; this.hover = null; this.tapFoe = null;
      if (this.phase !== 'prep' || this.modals) return;
      if (d) { if (!d.moved) monCard(this, d.mon, { run, onChange: () => this.refresh() }); else this.place(d.mon, this.wp(p)); }
      else if (f && Math.hypot(p.x - f.sx, p.y - f.sy) < 12 * this.m.S) monCard(this, f.mon);
    });
    this.input.keyboard?.on('keydown-SPACE', () => this.hitDrop());
    this.scale.on('resize', this.onResize = () => this.build()); this.events.once('shutdown', () => { this.scale.off('resize', this.onResize); G.cond.onTick = null; G.cond.speed = 1; G.cond.state.drop = false; });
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
      else { if (!mon.slot && fielded(run).length >= teamCap(run)) { G.audio.sfx('deny'); toast(this, `Rank ${run.rank}: only ${teamCap(run)} can fight`, C.red); return; } mon.slot = cell; }
      G.audio.sfx('pick'); G.world.ring(cellX(cell[0], cell[1]), cellZ(cell[1]), 0.6, 0x5aa2ff, 0.3);
    } else if (w.z > BZ - 0.75 && mon.slot) { mon.slot = null; G.audio.sfx('ui'); }
    this.refresh();
  }
  refresh() { this.fix(); syncMix(this.run); if (this.phase === 'prep') this.build(); }

  // ---------- HUD ----------
  build() {
    clear(this); makeRoot(this); this.hpG = null; this.dropG = null;
    if (this.phase === 'prep') this.prepHud(); else if (this.phase === 'fight') this.fightHud(); else this.showStage();
  }
  traitCol(tr, x, y, activeOnly) {
    const list = Object.entries(tr).filter(([, v]) => (activeOnly ? v.tier >= 0 : v.count >= 1)).sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count).slice(0, 9);
    list.forEach(([t, v], i) => { const n = TRAITS[t].n, nx = n[Math.min(n.length - 1, v.tier + 1)], ch = traitChip(this, this.root, x, y + i * 21, t, v.count, v.tier, { w: 46, label: `${v.count}/${nx}` }); const z = this.add.zone(23, 0, 46, 20); ch.add(z); tap(this, z, 46, 20, () => traitCard(this, t, v.count), { noScale: true }); });
  }
  header() {
    const m = this.m, r = this.root, e = this.ent, run = this.run, g = this.add.graphics(); g.fillStyle(0x0d0b1a, 0.6); g.fillRect(0, 0, m.UW, m.top + 30); r.add(g);
    const name = e.kind === 'pack' ? (e.alpha ? 'ALPHA PACK' : 'WILD PACK') : e.kind === 'rival' ? e.name.toUpperCase() : wardenOf(run).name.toUpperCase();
    txt(this, r, m.cx, m.top + 15, name, 15, e.kind === 'pack' ? (e.alpha ? C.gold : C.green) : C.red, 0.5, 0.5, { bold: true });
    for (let i = 0; i < run.maxHearts; i++) r.add(this.add.image(10 + i * 11, m.top + 15, 'atlas', 'heart').setScale(1.2).setTint(i < run.hearts ? 0xff5c7a : 0x3a3658));
    r.add(this.add.image(m.UW - 44, m.top + 15, 'atlas', 'coin').setScale(1.5).setTint(0xffcd75)); txt(this, r, m.UW - 34, m.top + 15, String(run.gold), 13, C.gold, 0, 0.5, { bold: true });
  }
  prepHud() {
    const m = this.m, r = this.root, run = this.run, e = this.ent; this.header();
    // their traits, right; yours, left
    const ft = teamTraits(this.foes.map(f => f.mon), []), fl = Object.entries(ft).filter(([, v]) => v.tier >= 0).sort((a, b) => b[1].tier - a[1].tier).slice(0, 6);
    fl.forEach(([t, v], i) => { const ch = traitChip(this, r, m.UW - 50, m.top + 46 + i * 21, t, v.count, v.tier, { w: 46 }); const z = this.add.zone(23, 0, 46, 20); ch.add(z); tap(this, z, 46, 20, () => traitCard(this, t, v.count), { noScale: true }); });
    this.traitCol(traitsOf(run), 4, m.top + 46, false);
    // do the elements favour you?
    let adv = 0; for (const a of fielded(run)) for (const f of this.foes) { const x = getSpecies(a.sp).elem, y = getSpecies(f.mon.sp).elem; if (beats(x, y)) adv++; if (beats(y, x)) adv--; }
    const nn = Math.max(1, fielded(run).length * this.foes.length);
    if (Math.abs(adv) / nn > 0.12) txt(this, r, m.cx, m.top + 42, adv > 0 ? '▲ the elements favour you' : '▼ the elements are against you', 11, adv > 0 ? C.green : C.red);
    const n = fielded(run).length, cap = teamCap(run), by = m.UH - m.bot - 26;
    txt(this, r, m.cx, by - 34, n < cap && benched(run).length ? `TEAM ${n}/${cap}: drag another onto the board` : `TEAM ${n}/${cap} · drag to arrange · tap to inspect`, 10, n < cap && benched(run).length ? C.gold : C.dim);
    const ox = m.cx - 180;
    btn(this, r, ox + 37, by, 62, 38, e.kind === 'rival' ? 'FLEE' : 'BACK', () => this.scene.start('world', { retreat: e.kind === 'rival' }), { size: 12 });
    btn(this, r, ox + 105, by, 62, 38, 'AUTO', () => { autoEquip(run); autoPlace(run); this.refresh(); }, { size: 12, sfx: 'pick' });
    btn(this, r, ox + 178, by, 72, 38, 'PARTY', () => partyScreen(this, run, { onChange: () => this.refresh() }), { size: 12 });
    btn(this, r, ox + 290, by, 124, 42, 'FIGHT', () => this.start(), { fill: 0x4a2030, border: 0xff5c7a, size: 18, icon: 'sword', sfx: 'wave' }).setDisabled(!n);
  }
  fightHud() {
    const m = this.m, r = this.root; this.header();
    this.hpG = this.add.graphics(); r.add(this.hpG);
    this.traitCol(traitsOf(this.run), 4, m.top + 62, true);
    const by = m.UH - m.bot - 34, c = this.add.container(m.cx, by); r.add(c);
    this.dropG = this.add.graphics(); c.add(this.dropG); this.dropL = txt(this, c, 0, -1, 'DROP', 22, C.text, 0.5, 0.5, { bold: true });
    const z = this.add.zone(0, 0, 190, 54); c.add(z); z.setInteractive({ useHandCursor: true }); z.on('pointerdown', () => this.hitDrop());
    this.dropC = c;
    const sb = btn(this, r, m.cx - 144, by, 56, 40, '×' + (save.opts.speed || 1), () => { save.opts.speed = (save.opts.speed || 1) % 3 + 1; persist(); G.cond.speed = save.opts.speed; sb.setLabel('×' + save.opts.speed); }, { size: 15 });
    this.clock = txt(this, r, m.cx + 146, by, '', 11, C.dim);
    if (!save.marked) txt(this, r, m.cx, by - 40, 'tap a foe to mark it', 10, C.dim);
  }
  markAt(w) {
    const b = this.b; if (!b || this.ended) return; let best = null, bd = 0.85;
    for (const u of b.units) { if (u.dead || u.team !== 1) continue; const d = Math.hypot(u.x - w.x, u.z - 0.3 * u.scale - w.z); if (d < bd) { bd = d; best = u; } }
    if (!best) return; b.mark(0, b.focus[0] === best ? null : best); G.audio.sfx('pick'); G.world.ring(best.x, best.z, 1, 0xff3355, 0.3);
    if (!save.marked) { save.marked = true; persist(); toast(this, 'Marked: your team will go for it', C.red, this.m.UH * 0.2); }
  }
  hitDrop() {
    const b = this.b; if (!b || this.phase !== 'fight' || this.ended) return;
    if (b.drop(0)) { G.audio.sfx('drop'); G.world.flash(0xff5ccd, 0.5); G.world.shake(0.6); G.world.haptic(60); G.cond.state.drop = true; }
    else if (b.dropT[0] <= 0) G.audio.sfx('deny');
  }

  // ---------- the fight ----------
  start() {
    const run = this.run; if (!fielded(run).length) return;
    keep(run); this.b = makeBattle(run, this.ent); this.vu.clear(); this.byId.clear(); this.phase = 'fight'; this.ended = false;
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
    const st = G.cond.state, was = st.drop; st.drop = b.dropT[0] > 0; if (was && !st.drop) G.audio.sfx('dropEnd');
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
    const U = id => this.byId.get(id), EC = el => (el === 'heal' ? 0x6fe07a : (ELEM[el] || ELEM.arcane).c);
    for (const ev of b.ev) {
      switch (ev.t) {
        case 'dmg': { const u = U(ev.u); if (!u) break; if (ev.dot && ev.v < u.maxHp * 0.012) break; const col = u.team === 0 ? 0xff8a9a : ev.crit ? 0xffd24d : ev.dot ? 0xff9a4d : ev.kind === 'magic' ? 0x9ad4ff : 0xffffff; W.num(u.x, u.z, ev.v, col, ev.crit || ev.strong, 0.9 + 0.5 * u.scale); if (!ev.dot) { W.burst(u.x, u.z, col, ev.crit ? 6 : 2, { spd: 2.2, y: 0.5 }); this.snd(ev.crit ? 'crit' : 'hit'); if (ev.strong && u.team === 1) { const now = performance.now(); if (now - (this.strongAt || 0) > 220) { this.strongAt = now; W.pop('g_arrow', u.x + 0.35, u.z, 0xa7f070, { size: 0.34, dur: 0.45, y: 0.9 + 0.5 * u.scale, rise: 0.5 }); } } } break; }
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
        case 'drop': if (ev.team === 1) { W.flash(0xff5c7a, 0.35); this.snd('warn'); } break;
        case 'fx': {
          const c = EC(ev.el), r = ev.r || 1;
          if (ev.k === 'slash') W.pop('slash', ev.x, ev.z, c, { dur: 0.22, y: 0.2, size: 1.5 * r, rise: 0 });
          else if (ev.k === 'hit') W.burst(ev.x, ev.z, c, 8, { spd: 2.5, y: 0.5 });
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
    const v = { units: [], bench: null, benchN: 0, benchPos, hover: this.hover, cells: null, drag: null, beat: G.cond.pulse, drop: false }, A = G.atlas, d = this.drag && this.drag.moved ? this.drag : null;
    if (!this.b) {
      for (const f of this.foes) v.units.push({ frame: A.mon(f.mon), x: cellX(f.c, f.r), z: cellZ(f.r), team: 1, hp: null, star: f.mon.star, size: sizeOf(f.mon, f.boss), flip: 1, boss: f.boss, elem: getSpecies(f.mon.sp).elem, idle: true, shiny: f.mon.shiny });
      for (const m of fielded(run)) { if (d && d.mon === m) continue; v.units.push({ frame: A.mon(m), x: cellX(m.slot[0], m.slot[1]), z: cellZ(m.slot[1]), team: 0, hp: null, star: m.star, size: sizeOf(m), flip: 1, elem: getSpecies(m.sp).elem, idle: true, shiny: m.shiny }); }
      const bn = benched(run); v.benchN = Math.max(7, Math.min(14, benchCap(run)), bn.length);
      v.bench = bn.map((m, i) => { const q = benchPos(i); return { frame: A.mon(m), x: q.x, z: q.z, size: sizeOf(m), hidden: !!(d && d.mon === m) }; });
      if (d) { v.cells = 'mine'; v.drag = { frame: A.mon(d.mon), x: d.x, z: d.z, size: sizeOf(d.mon) }; }
    } else {
      const b = this.b, k = 1 - Math.exp(-dt * 16);
      for (const u of b.units) {
        let q = this.vu.get(u.id); if (!q) { q = { x: u.x, z: u.z }; this.vu.set(u.id, q); } q.x += (u.x - q.x) * k; q.z += (u.z - q.z) * k;
        v.units.push({ frame: A.mon(u.mon), x: q.x, z: q.z, team: u.team, hp: u.hp / u.maxHp, shield: u.shield / u.maxHp, mana: u.mana / u.st.mana, star: u.star, size: u.scale, flip: u.face, flash: u.flash > 0, lunge: u.lunge, cast: u.castT, stun: u.stunT > 0, burn: u.burnT > 0, chill: u.chillT > 0, boss: u.boss, ghost: u.summoned, dead: u.dead, elem: u.elem, idle: this.ended, shiny: u.mon.shiny });
      }
      v.drop = b.dropT[0] > 0;
      const fo = b.focus[0]; if (fo && !fo.dead && !this.ended) { const q = this.vu.get(fo.id) || fo; v.mark = { x: q.x, z: q.z, top: 1.5 * fo.scale + 0.9 }; }
      if (this.phase === 'fight') this.fightDraw(b);
    }
    G.world.drawBattle(v, dt);
  }
  fightDraw(b) {
    const m = this.m, g = this.hpG; if (!g || !g.active) return;
    let a = 0, am = 0, f = 0, fm = 0; for (const u of b.units) { if (u.summoned) continue; if (u.team === 0) { a += Math.max(0, u.dead ? 0 : u.hp); am += u.maxHp; } else { f += Math.max(0, u.dead ? 0 : u.hp); fm += u.maxHp; } }
    const w = m.cx - 22, y = m.top + 38; g.clear();
    g.fillStyle(0x0d0b1a, 0.85); g.fillRect(6, y - 2, w + 4, 12); g.fillRect(m.cx + 12, y - 2, w + 4, 12);
    g.fillStyle(0x6fe07a); g.fillRect(8 + w * (1 - a / am), y, w * a / am, 8); g.fillStyle(0xff5c7a); g.fillRect(m.cx + 14, y, w * f / fm, 8);
    // the DROP button: meter, ready pulse, countdown while it runs
    const dg = this.dropG, on = b.dropT[0] > 0, ready = b.meter >= 1 && !on, W = 190, H = 54, p = G.cond.pulse; dg.clear();
    box(dg, -W / 2, -H / 2, W, H, 0x1a1830, ready ? 0xffffff : on ? 0xffcd75 : 0x8a3f9a);
    const frac = on ? b.dropT[0] / (8 * 8) : b.meter; dg.fillStyle(on ? 0xffcd75 : 0xff5ccd, ready ? 0.75 + 0.25 * p : 0.8); dg.fillRect(-W / 2 + 4, -H / 2 + 4, (W - 8) * Math.min(1, frac), H - 8);
    this.dropL.setText(on ? 'DROPPING!' : ready ? 'DROP!' : 'DROP'); this.dropL.setAlpha(ready || on ? 1 : 0.55); this.dropC.setScale(ready ? 1 + 0.05 * p : 1);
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
    else { keep(run); this.scene.start('world', { retreat: !res.win && this.ent.kind !== 'pack', rankUp: res.rankUp > 0 }); return; }
    this.build();
  }
  summary() {
    const run = this.run, res = this.res, sum = this.sum, win = res.win;
    const top = sum.units.filter(u => u.team === (win ? 0 : 1)).sort((a, b) => b.dealt - a.dealt).slice(0, 3), mx = Math.max(1, ...top.map(u => u.dealt));
    const h = 150 + top.length * 36 + (win ? res.loot.length * 34 + (res.rankUp ? 22 : 0) + (res.charms ? 16 : 0) + 30 : 96);
    const s = sheet(this, win ? 'VICTORY' : 'DEFEAT', { modal: true, h, color: win ? C.gold : C.red, border: win ? 0xffcd75 : 0xff5c7a }), c = s.c; let y = s.y + 6;
    if (win) {
      c.add(this.add.image(s.x + 10, y + 6, 'atlas', 'coin').setScale(2).setTint(0xffcd75)); txt(this, c, s.x + 24, y + 6, `+${res.gold} gold${res.interest ? `  +${res.interest} interest` : ''}`, 13, C.gold, 0, 0.5, { bold: true });
      txt(this, c, s.x + s.w - 4, y + 6, `+${res.xp} rank XP`, 12, C.cyan, 1, 0.5); y += 22;
      if (res.rankUp) { txt(this, c, s.cx, y + 6, `RANK ${run.rank}! You can field ${teamCap(run)} creatures`, 13, C.cyan, 0.5, 0.5, { bold: true }); y += 22; }
      const ups = new Set(res.levelUps).size; txt(this, c, s.cx, y + 6, ups ? `${ups} of your creatures grew a level` : 'Your creatures gain experience', 11, C.dim); y += 18;
      if (res.charms) { txt(this, c, s.cx, y + 6, '+1 Twine Charm', 11, C.text); y += 16; }
    } else {
      txt(this, c, s.cx, y + 14, `−${res.heartsLost} ♥`, 26, C.red, 0.5, 0.5, { bold: true });
      for (let i = 0; i < run.maxHearts; i++) c.add(this.add.image(s.cx + (i - (run.maxHearts - 1) / 2) * 16, y + 42, 'atlas', 'heart').setScale(2).setTint(i < run.hearts ? 0xff5c7a : 0x3a3658));
      y += 60; txt(this, c, s.cx, y + 4, run.over ? 'No hearts remain.' : TIPS[(run.stats.battles + run.zi) % TIPS.length], 10, C.dim, 0.5, 0, { wrap: s.w - 20 }); y += 34;
    }
    txt(this, c, s.x, y + 8, win ? 'TOP DAMAGE' : 'WHAT HURT YOU', 10, C.dim, 0, 0.5); y += 16;
    top.forEach((u, i) => { const t = monTile(this, c, s.x + 16, y + 16 + i * 36, u.mon, 30, { noLvl: true }); tap(this, t, 30, 30, () => monCard(this, u.mon, win ? { run } : {})); txt(this, c, s.x + 38, y + 8 + i * 36, monName(u.mon), 11, C.text, 0, 0.5); const g = this.add.graphics(); g.fillStyle(0x0d0b1a); g.fillRect(s.x + 38, y + 17 + i * 36, s.w - 100, 8); g.fillStyle(win ? 0x6fe07a : 0xff5c7a); g.fillRect(s.x + 39, y + 18 + i * 36, (s.w - 102) * u.dealt / mx, 6); c.add(g); txt(this, c, s.x + s.w - 4, y + 21 + i * 36, String(Math.round(u.dealt)), 11, C.text, 1, 0.5); });
    y += top.length * 36 + 4;
    if (win) res.loot.forEach((it, i) => itemRow(this, c, s.x, y + i * 34, s.w, it, () => itemCard(this, it)));
    const by = s.y + s.h - 20, bw = (s.w - 8) / 2;
    if (win) btn(this, c, s.cx, by, 180, 36, res.relics ? 'CLAIM A RELIC' : res.catchables.length ? 'BEFRIEND' : 'ONWARD', () => { s.close(); this.next(); }, { fill: 0x2a4a30, border: 0xa7f070 });
    else if (run.over) btn(this, c, s.cx, by, 180, 36, 'CONTINUE', () => { s.close(); endRun(this, run); }, { fill: 0x3a2040, border: 0xff5c7a });
    else { btn(this, c, s.x + bw / 2, by, bw, 36, 'FALL BACK', () => { s.close(); this.next(); }, {}); btn(this, c, s.x + bw * 1.5 + 8, by, bw, 36, 'TRY AGAIN', () => { s.close(); this.scene.restart({ id: this.ent.id }); }, { fill: 0x4a2030, border: 0xff5c7a }); }
  }
  relicPick() {
    const run = this.run, res = this.res, s = sheet(this, 'A RELIC FOR THE ROAD', { modal: true, h: 330 });
    txt(this, s.c, s.cx, s.y + 6, 'The warden yields. Take one; it lasts the whole expedition.', 11, C.dim);
    res.relics.forEach((id, i) => {
      const R = RELICS[id], y = s.y + 24 + i * 88, g = this.add.graphics(); box(g, s.x, y, s.w, 82, 0x16142c, 0xffcd75); s.c.add(g);
      s.c.add(this.add.image(s.x + 24, y + 30, 'atlas', R.icon).setScale(3).setTint(R.tint || 0xffcd75));
      txt(this, s.c, s.x + 50, y + 14, R.name, 14, C.gold, 0, 0.5, { bold: true }); txt(this, s.c, s.x + 50, y + 26, R.d, 10, C.text, 0, 0, { wrap: s.w - 124 });
      btn(this, s.c, s.x + s.w - 38, y + 41, 64, 36, 'TAKE', () => { takeRelic(run, id); this.relicDone = true; s.close(); G.world.flash(0xffcd75, 0.4); keep(run); this.next(); }, { fill: 0x3a3020, border: 0xffcd75, sfx: 'levelup' });
    });
  }
  befriend() {
    const run = this.run, res = this.res;
    if (!this.cands) { this.cands = res.catchables.slice(0, 8).map(mon => ({ mon, tries: 0, gone: false, got: false })); this.left = run.relics.includes('duet') ? 2 : 1; this.sel = 0; }
    const list = this.cands, n = list.length, s = sheet(this, 'BEFRIEND', { modal: true, h: 200 + n * 46, color: C.green, border: 0xa7f070 }), c = s.c, redo = () => { s.close(); this.befriend(); };
    const total = run.charms.twine + run.charms.silver + run.charms.star, open = this.left > 0 && list.some(x => !x.gone && !x.got);
    if (list[this.sel].gone || list[this.sel].got) { const k = list.findIndex(x => !x.gone && !x.got); if (k >= 0) this.sel = k; }
    txt(this, c, s.cx, s.y + 6, !open ? 'That is all for this pack.' : total ? `Pick one and throw a charm.${this.left > 1 ? ' (Two, thanks to your Duet.)' : ''}` : 'You are out of charms. Buy more at camp.', 11, C.dim);
    list.forEach((x, i) => {
      const y = s.y + 22 + i * 46, mon = x.mon, sp = getSpecies(mon.sp), g = this.add.graphics(), on = i === this.sel && open && !x.gone && !x.got;
      box(g, s.x, y, s.w, 42, on ? 0x26304a : 0x16142c, on ? 0xffffff : 0x3a3658); c.add(g);
      const z = this.add.zone(s.cx, y + 21, s.w, 42); c.add(z); tap(this, z, s.w, 42, () => { if (!x.gone && !x.got) { this.sel = i; redo(); } }, { noScale: true });
      const t = monTile(this, c, s.x + 22, y + 21, mon, 36); tap(this, t, 36, 36, () => monCard(this, mon)); if (x.gone) t.setAlpha(0.3);
      txt(this, c, s.x + 46, y + 13, monName(mon), 12, x.gone ? C.dim : RARITY_CSS[sp.cost], 0, 0.5, { bold: true });
      txt(this, c, s.x + 46, y + 29, `${ELEM[sp.elem].name} ${CLASS[sp.cls].name} · ${(mon.quirks || []).map(q => QUIRKS[q]?.name).filter(Boolean).join(', ')}`, 9, C.dim, 0, 0.5);
      const tag = x.got ? ['JOINED', C.green] : x.gone ? ['fled', C.dim] : wouldMerge(run, mon) ? ['EVOLVES!', C.gold] : !(save.codex[mon.sp]?.c) ? ['NEW', C.pink] : x.tries ? [`+${x.tries * 15}%`, C.cyan] : null;
      if (tag) txt(this, c, s.x + s.w - 6, y + 21, tag[0], 11, tag[1], 1, 0.5, { bold: true });
    });
    const cur = list[this.sel], cy = s.y + 22 + n * 46 + 34, bw = (s.w - 16) / 3;
    CHARMS.forEach((ch, i) => {
      const have = run.charms[ch.id], ok = open && cur && !cur.gone && !cur.got && have > 0, pct = cur ? Math.round(catchChance(run, cur.mon, ch.id, cur.tries) * 100) : 0;
      btn(this, c, s.x + bw / 2 + i * (bw + 8), cy, bw, 44, ok || have ? `${pct}%` : '—', () => this.throwCharm(cur, ch.id, redo), { icon: ch.icon, iconScale: 2, size: 15, fill: 0x203a2a, border: 0xa7f070, sfx: 'dash' }).setDisabled(!ok);
      txt(this, c, s.x + bw / 2 + i * (bw + 8), cy + 31, `${ch.name} ×${have}`, 9, C.dim);
    });
    const by = s.y + s.h - 20;
    btn(this, c, s.x + 50, by, 100, 32, 'PARTY', () => partyScreen(this, run, { onChange: redo }), { size: 12, icon: 'paw' });
    btn(this, c, s.x + s.w - 80, by, 160, 34, open && total ? 'LEAVE THEM BE' : 'ONWARD', () => { this.befDone = true; s.close(); this.next(); }, open && total ? {} : { fill: 0x2a4a30, border: 0xa7f070 });
  }
  throwCharm(x, charmId, redo) {
    const run = this.run; if (!x || this.left <= 0) return;
    if (partyFull(run) && !wouldMerge(run, x.mon)) { G.audio.sfx('deny'); toast(this, 'No room: release a creature first (PARTY)', C.red); return; }
    const r = tryCatch(run, x.mon, charmId, x.tries); if (!r) { G.audio.sfx('deny'); return; }
    if (r.ok) { x.got = true; this.left--; G.audio.sfx('levelup'); G.world.flash(0xa7f070, 0.4); G.world.haptic(30); keep(run); redo(); toast(this, `${monName(x.mon)} joins you!`, C.green); if (r.merges.length) celebrate(this, run, r.merges, () => syncMix(run)); }
    else { x.tries++; if (x.tries >= 3) x.gone = true; G.audio.sfx('deny'); keep(run); redo(); toast(this, x.gone ? 'It slipped away for good' : 'It shook free! It is warming to you…', x.gone ? C.red : C.cyan); }
  }
}
