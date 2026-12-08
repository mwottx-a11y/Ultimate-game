// The overworld: walk a zone, meet what lives there. All rules are in sim/run.js; this is the walking and the windows.
import Phaser from 'phaser';
import { G, C, makeRoot, clear, txt, img, btn, box, tap, monTile, monName, traitChip, toast, toCss } from './kit.js';
import { sheet, confirm, monCard, itemRow, itemCard, partyScreen, pickMon, relicCard, oddsRow, choiceSheet, WIDE } from './panels.js';
import { syncMix, zoneSong, keep, celebrate, endRun, zoneTitle, relicPick } from './common.js';
import { optionsSheet } from './title.js';
import { befriendSheet } from './battle.js';
import { mapOf, wardenOf, wardenStar, foeTeam, fielded, teamCap, monPower, rollShop, shop, monPrice, rerollPrice, partyFull, wouldMerge, openChest, shrineBoons, takeBoon, BOONS, nextZone, TUNE, traitsOf, oddsOf, campOdds, prizeOf, foeMul, itemPrice } from '../sim/run.js';
import { teamTraits, monTraits } from '../sim/battle.js';
import { T, walkable, findPath, BIOMES } from '../sim/zone.js';
import { getSpecies } from '../data/species.js';
import { ELEM, TRAIT, TRAITS, RARITY_NAME, RARITY_CSS, tierOf } from '../data/core.js';
import { CHARMS, GEAR } from '../data/items.js';
import { RELICS } from '../data/relics.js';

const SPEED = 4.8, RANGE = { pack: 0.95, rival: 2.3, chest: 1.0, shrine: 1.25, camp: 1.3, warden: 1.5 };

export class WorldScene extends Phaser.Scene {
  constructor() { super('world'); }
  create(data = {}) {
    const run = this.run = G.run; if (!run) { this.scene.start('title'); return; }
    const map = this.map = mapOf(run); G.world.setBiome(run.z.biome); G.world.setMap(map); G.world.resetFx(); G.world.mode = '';
    G.cond.onTick = null; G.cond.speed = 1; G.cond.pace = 0.88; Object.assign(G.cond.state, { drop: false, boss: false, prog: 0.25, kills: 0, bossHp: 1 });
    G.cond.setMeter(run.z.meter[0], run.z.meter[1]); syncMix(run); G.audio.muffle(false);
    if (data.retreat) { run.z.px = map.start.x; run.z.py = map.start.y; }
    this.px = run.z.px; this.py = run.z.py; this.path = null; this.face = 1; this.moving = false; this.target = null; this.steer = null; this.alertT = 0; this.t = 0;
    this.fol = { x: this.px, y: this.py + 0.9, moving: false, flip: 1, frame: null };
    this.views = run.z.ents.map(e => this.view(e));
    for (const v of this.views) v.cool = this.dist(v) < RANGE[v.kind] + 0.6;
    this.build();
    this.input.on('pointerdown', (p, over) => { if (over.length || this.modals) return; this.down = { x: p.x, y: p.y, t: this.time.now, id: p.id }; });
    this.input.on('pointermove', p => { if (this.down && p.id === this.down.id && p.isDown && (this.time.now - this.down.t > 170 || Math.hypot(p.x - this.down.x, p.y - this.down.y) > 14 * this.m.S)) this.steer = toCss(this, p.x, p.y); });
    this.input.on('pointerup', p => { if (!this.down || p.id !== this.down.id) return; const d = this.down; this.down = null; if (this.steer) { this.steer = null; return; } if (!this.modals && Math.hypot(p.x - d.x, p.y - d.y) < 14 * this.m.S) this.tapAt(toCss(this, p.x, p.y)); });
    this.scale.on('resize', this.onResize = () => this.build()); this.left = false; this.events.once('shutdown', () => { this.scale.off('resize', this.onResize); G.autosave = null; if (!this.left && G.run === run && !run.over) { this.savePos(); keep(run); } });
    // the expedition saves itself: every few steps, after every change, and whenever the game is put away
    this.savedAt = 0; G.autosave = () => { if (G.run === run && !run.over && !this.left) { this.savePos(); keep(run); } }; keep(run);
    if (data.fresh) this.banner(zoneTitle(run), BIOMES[run.z.biome].elems.map(e => ELEM[e].name).join(' and ') + ' creatures live here', oddsOf(run));
    else if (data.retreat) toast(this, 'You fall back to camp', C.red);
    else if (data.rankUp) toast(this, `Level ${run.rank}! Field ${teamCap(run)} creatures`, C.cyan);
    // the warden has fallen: say so, and offer the way on at once (the gate also answers a tap, or the button)
    const owedWild = () => { if (run.wild) befriendSheet(this, run, () => this.build()); else if (run.choice) choiceSheet(this, run, () => { this.hud(); keep(run); }); else this.hud(); };
    if (run.owed && run.owed.length && !run.over) this.time.delayedCall(350, () => relicPick(this, run, run.owed, owedWild)); else if ((run.wild || run.choice) && !run.over) this.time.delayedCall(350, owedWild);      // the game was closed before the warden's relic was taken
    else if (data.cleared && !run.over) this.time.delayedCall(450, () => { const g = this.views.find(v => v.kind === 'warden'); if (g && !this.modals) this.portal(g); });
    if (run.over) this.time.delayedCall(300, () => endRun(this, run));
  }
  view(e) {
    const v = { e, id: e.id, kind: e.kind, x: e.x, y: e.y, dx: e.x, dy: e.y, done: e.done, flip: 1, near: false, alert: false, still: true, look: e.look || 0, alpha: !!e.alpha, wait: Math.random() * 2, tx: e.x, ty: e.y, cool: false };
    if (e.kind === 'pack') { const ms = e.mons.slice().sort((a, b) => monPower(b) - monPower(a)); v.frame = G.atlas.mon(ms[0]); v.frame2 = ms[1] ? G.atlas.mon(ms[1]) : null; v.elem = getSpecies(ms[0].sp).elem; v.shiny = e.mons.some(m => m.shiny); }
    if (e.kind === 'warden') v.frame = G.atlas.monSp(wardenOf(this.run).boss, wardenStar(this.run.zi));
    return v;
  }
  dist(v) { return Math.hypot(v.dx - this.px, v.dy - this.py); }
  savePos() { const z = this.run.z, x = Math.round(this.px), y = Math.round(this.py); if (walkable(this.map.t[y * this.map.w + x])) { z.px = x; z.py = y; } }
  ok(x, y) { const m = this.map, tx = Math.round(x), ty = Math.round(y); return tx >= 0 && ty >= 0 && tx < m.w && ty < m.h && walkable(m.t[ty * m.w + tx]); }
  free(x, y) { const r = 0.26; return this.ok(x - r, y - r) && this.ok(x + r, y - r) && this.ok(x - r, y + r) && this.ok(x + r, y + r); }

  tapAt(css) {
    const w = G.world.unproject(css.x, css.y), m = this.map; let best = null, bd = 9;
    // tapped on something? walk up to it
    let hit = null;
    for (const v of this.views) { if (v.done && v.kind !== 'warden' && v.kind !== 'camp') continue; const d = Math.min(Math.hypot(v.dx - w.x, v.dy - 0.5 - w.z), Math.hypot(v.dx - w.x, v.dy - w.z)); if (d < 1.3 && d < bd) { bd = d; hit = v; best = { x: Math.round(v.dx), y: Math.round(v.dy) }; } }
    // a tap on something always counts, even when you are already standing beside it
    if (hit) { hit.cool = false; if (this.dist(hit) < RANGE[hit.kind]) { G.audio.sfx('ui'); return; } }
    if (!best) { bd = 9; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = Math.round(w.x) + dx, y = Math.round(w.z) + dy; if (x < 0 || y < 0 || x >= m.w || y >= m.h || !walkable(m.t[y * m.w + x])) continue; const d = Math.hypot(x - w.x, y - w.z); if (d < bd) { bd = d; best = { x, y }; } } }
    if (!best) return;
    const sx = Math.round(this.px), sy = Math.round(this.py), path = findPath(m, sx, sy, best.x, best.y);
    if (path) { this.path = path; this.target = best; G.audio.sfx('ui'); }
  }

  update(time, ms) {
    if (time - this.savedAt > 4000) { this.savedAt = time; if (G.autosave) G.autosave(); }
    const dt = Math.min(0.05, ms / 1000), run = this.run; if (!run) return; this.t += dt;
    const busy = this.modals > 0 || run.over;
    let mvx = 0, mvy = 0;
    if (!busy && this.alertT <= 0) {
      if (this.steer) { const w = G.world.unproject(this.steer.x, this.steer.y), dx = w.x - this.px, dy = w.z - this.py, d = Math.hypot(dx, dy); this.path = null; this.target = null; if (d > 0.35) { mvx = dx / d; mvy = dy / d; } }
      else if (this.path && this.path.length) { const n = this.path[0], dx = n.x - this.px, dy = n.y - this.py, d = Math.hypot(dx, dy); if (d < SPEED * dt + 0.02) { this.px = n.x; this.py = n.y; this.path.shift(); if (!this.path.length) { this.path = null; this.target = null; } } else { mvx = dx / d; mvy = dy / d; } }
    } else if (busy) { this.steer = null; this.down = null; }
    this.moving = !!(mvx || mvy);
    if (this.moving) {
      const nx = this.px + mvx * SPEED * dt, ny = this.py + mvy * SPEED * dt;
      if (this.path) { this.px = nx; this.py = ny; } else { if (this.free(nx, this.py)) this.px = nx; if (this.free(this.px, ny)) this.py = ny; }
      if (Math.abs(mvx) > 0.2) this.face = mvx > 0 ? 1 : -1;
      this.away = mvy < -0.45 ? true : mvy > 0.25 || Math.abs(mvx) > 0.85 ? false : this.away;     // heading up the screen, you are seen from behind
      this.stepT = (this.stepT || 0) + dt; if (this.stepT > 0.3) { this.stepT = 0; if (this.map.t[Math.round(this.py) * this.map.w + Math.round(this.px)] === T.TALL) G.world.burst(this.px, this.py, G.world.B.tall, 3, { spd: 1.2, y: 0.2, size: 0.1 }); }
    }
    // partner follows
    const f = this.fol, fdx = this.px - f.x, fdy = this.py + 0.05 - f.y, fd = Math.hypot(fdx, fdy); f.moving = fd > 0.95; if (f.moving) f.since = G.world.t;
    if (f.moving) { const k = Math.min(fd - 0.9, SPEED * 1.1 * dt); f.x += fdx / fd * k; f.y += fdy / fd * k; if (Math.abs(fdx) > 0.1) f.flip = fdx > 0 ? 1 : -1; }
    if (!f.frame || this.t - (f.at || 0) > 1) { f.at = this.t; const lead = fielded(run).slice().sort((a, b) => monPower(b) - monPower(a))[0] || run.party[0]; f.frame = lead ? G.atlas.mon(lead) : null; }
    // the locals
    let near = null;
    for (const v of this.views) {
      v.done = v.e.done;
      if (v.kind === 'pack' && !v.done) {
        v.wait -= dt; const dx = v.tx - v.dx, dy = v.ty - v.dy, d = Math.hypot(dx, dy); v.still = d < 0.05;
        if (!v.still && !busy) { const k = Math.min(d, (v.alpha ? 0.7 : 1.0) * (v.sniff ? 0.45 : 1) * dt); v.dx += dx / d * k; v.dy += dy / d * k; if (Math.abs(dx) > 0.05) v.flip = dx > 0 ? 1 : -1; }
        else if (v.wait <= 0) { v.wait = 2.5 + Math.random() * 4.5; v.act = Math.random() < 0.6 ? 'eat' : 'idle'; v.sniff = Math.random() < 0.4;     // on arriving it will graze or stand; some of the way there is nosed out along the ground
          for (let k = 0; k < 6; k++) { const a = Math.random() * 6.28, rr = Math.random() * v.e.rad, x = Math.round(v.e.hx + Math.cos(a) * rr), y = Math.round(v.e.hy + Math.sin(a) * rr); if (this.map.t[y * this.map.w + x] === T.TALL) { v.tx = x; v.ty = y; break; } } }
      }
      const d = this.dist(v); v.near = v.kind === 'pack' && d < 3.2; v.alert = false;
      if (busy) continue;
      if (v.kind === 'rival') { if (!v.done && d < RANGE.rival) { v.alert = true; near = v; } continue; }
      if (v.cool) { if (d > RANGE[v.kind] + 1.1) v.cool = false; continue; }
      if (d < RANGE[v.kind] && (!v.done || v.kind === 'warden' || v.kind === 'camp')) { if (v.done && v.kind !== 'warden' && v.kind !== 'camp') continue; near = near || v; }
    }
    if (near && !busy) {
      if (near.kind === 'rival') { if (this.alertT <= 0) { this.alertT = 0.55; G.audio.sfx('warn'); this.path = null; this.target = null; this.steer = null; } this.alertT -= dt; if (this.alertT <= 0) { this.alertT = 0; this.meet(near); } }
      else { near.cool = true; this.path = null; this.target = null; this.steer = null; this.down = null; this.meet(near); }
    } else this.alertT = 0;
    G.world.drawOverworld({ map: this.map, px: this.px, py: this.py, moving: this.moving, face: this.face, away: this.away, look: 0, follower: f, ents: this.views, beat: G.cond.pulse, target: this.target }, dt);
    this.hudT = (this.hudT || 0) + dt; if (this.hudT > 0.5) { this.hudT = 0; this.tickHud(); }
  }
  meet(v) { this.savePos(); const k = v.kind; if (k === 'pack' || k === 'rival') this.preview(v); else if (k === 'chest') this.chest(v); else if (k === 'shrine') this.shrine(v); else if (k === 'camp') this.camp(v); else if (k === 'warden') (v.e.done ? this.portal(v) : this.preview(v)); }

  // ---------- HUD ----------
  build() {
    clear(this); makeRoot(this); const m = this.m, r = this.root;
    this.hudC = this.add.container(0, 0); r.add(this.hudC); this.hud();
    // the camp can be opened from anywhere: its stock changes after every fight, and nobody should have to walk back for it
    btn(this, r, m.left + 154, m.UH - m.bot - 24, 92, 36, 'CAMP', () => { if (!this.modals) this.camp(); }, { icon: 'coin', size: 13 });
    btn(this, r, m.left + 54, m.UH - m.bot - 24, 92, 36, 'PARTY', () => partyScreen(this, this.run, { onChange: () => { syncMix(this.run); this.hud(); } }), { icon: 'paw', size: 13 });
    btn(this, r, m.UW - m.right - 32, m.UH - m.bot - 24, 44, 36, '', () => this.pause(), { icon: 'gear', iconScale: 2 });
    if (this.run.z.clear) btn(this, r, m.cx, m.top + 50, 150, 30, 'TRAVEL ON', () => { const g = this.views.find(v => v.kind === 'warden'); if (g) this.portal(g); }, { fill: 0x2a4a30, border: 0xa7f070, size: 13 });
    this.song = txt(this, r, m.cx + 22, m.UH - m.bot - 14, '', 10, C.dim); this.songIc = img(this, null, 0, m.UH - m.bot - 14, 'note', 1, 0xff5ccd); r.add(this.songIc);
    // minimap: the whole journey, left to right
    const mp = this.map, k = 2, mx = m.UW - m.right - mp.w * k - 8, my = m.top + 38, g = this.add.graphics(); r.add(g); this.mini = { x: mx, y: my, k };
    box(g, mx - 4, my - 4, mp.w * k + 8, mp.h * k + 8, 0x0d0b1a, undefined, 0.6);
    const B = BIOMES[this.run.z.biome];
    for (let y = 0; y < mp.h; y++) for (let x = 0; x < mp.w; x++) { const t = mp.t[y * mp.w + x]; if (!walkable(t)) continue; g.fillStyle(t === T.PATH ? B.path : t === T.TALL ? B.tall : B.g1, 0.9); g.fillRect(mx + x * k, my + y * k, k, k); }
    this.dots = this.add.graphics(); r.add(this.dots); this.tickHud();
  }
  hud() {
    const c = this.hudC, m = this.m, run = this.run; c.removeAll(true);
    const g = this.add.graphics(); g.fillStyle(0x0d0b1a, 0.6); g.fillRect(0, 0, m.UW, m.top + 30); c.add(g);
    let x = m.left + 12; const y = m.top + 15, x1 = m.UW - m.right - 10;
    for (let i = 0; i < run.maxHearts; i++) { c.add(img(this, null, x, y, 'heart', 1.5, i < run.hearts ? 0xff5c7a : 0x3a3658)); x += 13; }
    x += 8; c.add(img(this, null, x, y, 'coin', 1.5, 0xffcd75)); txt(this, c, x + 10, y, String(run.gold), 14, C.gold, 0, 0.5, { bold: true });
    const total = run.charms.twine + run.charms.silver + run.charms.star; x += 44; c.add(img(this, null, x, y, 'charm0', 1.5)); txt(this, c, x + 11, y, String(total), 13, C.text, 0, 0.5);
    // tamer level: it is also how many creatures may fight
    x += 44; const max = run.rank >= TUNE.maxRank;
    txt(this, c, x, y, `LV ${run.rank}`, 13, C.cyan, 0, 0.5, { bold: true });
    g.fillStyle(0x0d0b1a); g.fillRect(x + 36, y - 3, 62, 6); g.fillStyle(0x73eff6); g.fillRect(x + 37, y - 2, 60 * (max ? 1 : run.xp / TUNE.rankNeed[run.rank]), 4);
    txt(this, c, x + 104, y, `team ${fielded(run).length}/${teamCap(run)}`, 10, C.dim, 0, 0.5);
    const left = run.z.ents.filter(e => !e.done && (e.kind === 'pack' || e.kind === 'rival')).length;
    txt(this, c, x1, m.top + 10, zoneTitle(run), 12, C.text, 1, 0.5, { bold: true });
    txt(this, c, x1, m.top + 23, run.z.clear ? 'the gate is open' : `${left} wild · warden waits to the east`, 9, run.z.clear ? C.green : C.dim, 1, 0.5);
    { const sh = run.z.shop, bx = m.left + 154 + 46, by = m.UH - m.bot - 24 - 23; const tag = sh && sh.frozen ? ['FROZEN', C.cyan, 44] : !sh || sh.fresh ? ['NEW STOCK', C.gold, 60] : null; if (tag) { g.fillStyle(0x0d0b1a, 0.85); g.fillRoundedRect(bx - tag[2], by - 8, tag[2], 14, 4); txt(this, c, bx - tag[2] / 2, by - 1, tag[0], 9, tag[1], 0.5, 0.5, { bold: true }); } }
    // relics, small, under the bar
    run.relics.slice(0, 14).forEach((id, i) => { const R = RELICS[id], ic = img(this, null, m.left + 14 + i * 18, m.top + 44, R.icon, 1.5, R.tint || 0xffcd75); c.add(ic); tap(this, ic, 18, 18, () => relicCard(this, id)); });
  }
  tickHud() {
    if (!this.song || !this.song.active) return;
    const s = G.audio.info() || 'tap to wake the band'; if (s !== this.song.text) { this.song.setText(s); this.songIc.x = this.song.x - this.song.width / 2 - 8; }
    const d = this.dots, mi = this.mini; if (!d) return; d.clear(); const dia = (x, y, r) => d.fillPoints([{ x, y: y - r }, { x: x + r, y }, { x, y: y + r }, { x: x - r, y }], true);
    const col = { pack: 0xff8a5c, rival: 0xff5c7a, chest: 0xffcd75, shrine: 0x73eff6, camp: 0xffa04d, warden: 0xff5ccd };
    for (const v of this.views) { if (v.done && v.kind !== 'warden' && v.kind !== 'camp') continue; d.fillStyle(v.kind === 'warden' && v.done ? 0xa7f070 : col[v.kind], 1); dia(mi.x + (v.dx + 0.5) * mi.k, mi.y + (v.dy + 0.5) * mi.k, v.kind === 'warden' || v.kind === 'camp' ? 3.4 : 2.5); }
    d.fillStyle(0x0d0b1a, 1); dia(mi.x + (this.px + 0.5) * mi.k, mi.y + (this.py + 0.5) * mi.k, 4.2); d.fillStyle(0xffffff, 1); dia(mi.x + (this.px + 0.5) * mi.k, mi.y + (this.py + 0.5) * mi.k, 3);
  }
  banner(title, sub, odds) {
    const m = this.m, c = this.add.container(0, 0); this.root.add(c); c.setDepth(40);
    const g = this.add.graphics(); g.fillStyle(0x0d0b1a, 0.7); g.fillRect(0, m.UH * 0.3 - 34, m.UW, odds ? 92 : 68); c.add(g);
    txt(this, c, m.cx, m.UH * 0.3 - 8, title, 26, C.gold, 0.5, 0.5, { bold: true }); txt(this, c, m.cx, m.UH * 0.3 + 18, sub, 12, C.text);
    if (odds) oddsRow(this, c, m.cx, m.UH * 0.3 + 40, odds, { center: true, size: 11, bold: true });
    this.tweens.add({ targets: c, alpha: 0, delay: odds ? 3400 : 2200, duration: 600, onComplete: () => c.destroy(true) });
  }
  pause() {
    const run = this.run;
    optionsSheet(this, null, [
      { label: 'QUIT TO TITLE (IT IS SAVED)', cb: () => { this.savePos(); keep(run); this.scene.start('title'); } },
      { label: 'ABANDON EXPEDITION', danger: true, cb: () => confirm(this, 'Abandon the expedition?', 'It ends here. You keep the ribbons earned so far.', () => endRun(this, run, { quit: true }), { yes: 'ABANDON' }) },
    ]);
  }

  // ---------- encounters ----------
  foeRow(c, x, y, w, mons, o = {}) {
    const n = mons.length, cap = w > 400 ? 8 : 5, size = Math.min(52, (w - 4) / Math.max(4, Math.min(n, cap)) - 6), per = Math.min(n, cap), rows = Math.ceil(n / per);
    mons.forEach((mn, i) => { const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), t = monTile(this, c, x + w / 2 + ((i % per) - (inRow - 1) / 2) * (size + 6), y + size / 2 + row * (size + 6), mn, size); tap(this, t, size, size, () => monCard(this, mn, { foe: o.foe })); if (o.hint && wouldMerge(this.run, mn)) txt(this, c, t.x, t.y + size / 2 + 1, 'EVOLVES', 8, C.gold, 0.5, 0.5, { bold: true }); });
    const tr = teamTraits(mons, []), act = Object.entries(tr).filter(([, v]) => v.tier >= 0).sort((a, b) => b[1].tier - a[1].tier).slice(0, w > 400 ? 5 : 3); let tx = x + w / 2 - act.length * 46 + 1;
    const ty = y + rows * (size + 6) + 14; act.forEach(([t, v]) => { const ch = traitChip(this, c, tx, ty, t, v.count, v.tier, { w: 88, label: `${TRAIT[t].name} ${v.count}` }), z = this.add.zone(44, 0, 88, 20); ch.add(z); tap(this, z, 88, 20, () => traitCard(this, t, v.count), { noScale: true }); tx += 92; });
    return rows * (size + 6) + (act.length ? 30 : 4);
  }
  preview(v) {
    const run = this.run, e = v.e, k = e.kind, W = k === 'warden' ? wardenOf(run) : null;
    const mons = k === 'pack' ? e.mons : foeTeam(run, e).map(p => p.mon), rows = Math.ceil(mons.length / 8), prize = k === 'pack' && !e.prize ? null : prizeOf(e);
    const s = sheet(this, k === 'pack' ? (e.alpha ? 'ALPHA PACK' : 'WILD PACK') : k === 'rival' ? e.name.toUpperCase() : W.name.toUpperCase(), { w: 520, h: 196 + rows * 58 + (k === 'pack' ? 0 : 12) + (prize ? 34 : 0), modal: k === 'rival', color: k === 'pack' ? (e.alpha ? C.gold : C.green) : C.red, border: k === 'pack' ? 0xa7f070 : 0xff5c7a });
    let y = s.y + 2;
    if (k !== 'pack') { txt(this, s.c, s.cx, y + 8, k === 'rival' ? e.line : W.line, 11, C.text, 0.5, 0.5, { wrap: s.w - 10 }); y += 30; }
    else { txt(this, s.c, s.cx, y + 4, e.alpha ? 'Bigger, meaner, and always carrying something good.' : 'Win, and you may befriend one of them.', 11, C.dim); y += 20; }
    y += this.foeRow(s.c, s.x, y, s.w, mons, { hint: k === 'pack', foe: foeMul(run, e) });
    if (prize) { txt(this, s.c, s.x + 4, y + 14, 'PRIZE', 10, C.gold, 0, 0.5, { bold: true }); itemRow(this, s.c, s.x + 50, y - 1, s.w - 50, prize, () => itemCard(this, prize)); }
    txt(this, s.c, s.cx, s.y + s.h - 50, k === 'warden' ? 'Defeat costs 2 hearts. Victory opens the way on.' : 'Defeat costs a heart.', 10, C.dim);
    const bw = (s.w - 8) / 2, by = s.y + s.h - 20;
    btn(this, s.c, s.x + bw / 2, by, bw, 36, k === 'rival' ? 'FALL BACK' : k === 'warden' ? 'NOT YET' : 'LEAVE', () => { s.close(); if (k === 'rival') { this.px = this.map.start.x; this.py = this.map.start.y; this.fol.x = this.px; this.fol.y = this.py + 0.9; this.savePos(); toast(this, 'You fall back to camp', C.dim); } }, {});
    btn(this, s.c, s.x + bw * 1.5 + 8, by, bw, 36, 'FIGHT', () => { s.close(); this.toBattle(e); }, { fill: 0x4a2030, border: 0xff5c7a, icon: 'sword', sfx: 'wave' });
  }
  toBattle(e) { this.savePos(); keep(this.run); G.world.flash(0xffffff, 0.7); this.scene.start('battle', { id: e.id }); }
  chest(v) {
    const run = this.run, res = openChest(run, v.e); G.audio.sfx('chest'); G.world.burst(v.dx, v.dy, 0xffcd75, 24, { spd: 3, up: 3 }); G.world.haptic(20);
    const s = sheet(this, 'TREASURE', { h: 150 + res.loot.length * 34, modal: !!res.choice, onClose: () => { this.hud(); keep(run); } });
    const bits = [`+${res.gold} gold`, `+${res.charms} Twine Charm${res.charms > 1 ? 's' : ''}`]; if (res.silver) bits.push('+1 Silver Charm');
    txt(this, s.c, s.cx, s.y + 12, bits.join('  ·  '), 12, C.gold, 0.5, 0.5, { wrap: s.w - 8 });
    res.loot.forEach((it, i) => itemRow(this, s.c, s.x, s.y + 36 + i * 34, s.w, it, () => itemCard(this, it)));
    if (res.choice) txt(this, s.c, s.cx, s.y + 44, 'And under the lid, components: you may take one.', 11, C.text, 0.5, 0.5);
    btn(this, s.c, s.cx, s.y + s.h - 20, 140, 34, res.choice ? 'LOOK' : 'TAKE IT ALL', () => { s.close(); if (run.choice) choiceSheet(this, run, () => { this.hud(); keep(run); }); }, { fill: 0x2a4a30, border: 0xa7f070, sfx: 'coin' });
    this.hud();
  }
  shrine(v) {
    const run = this.run, e = v.e, boons = shrineBoons(run, e), s = sheet(this, 'WAYSIDE SHRINE', { w: WIDE, h: 300, color: C.cyan, border: 0x73eff6 });
    txt(this, s.c, s.cx, s.y + 6, 'Choose one blessing. The shrine sleeps after.', 11, C.dim);
    const cw = (s.w - 16) / 3, ch = 184;
    boons.forEach((b, i) => {
      const B = BOONS[b.id], x = s.x + i * (cw + 8), y = s.y + 20, g = this.add.graphics(), R = b.relic ? RELICS[b.relic] : null, can = (!B.can || B.can(run)) && (!B.pick || run.party.some(B.pick));
      box(g, x, y, cw, ch, 0x16142c, 0x4a4670); s.c.add(g);
      s.c.add(img(this, null, x + 24, y + 28, R ? R.icon : B.icon, 3, R ? R.tint || 0xffcd75 : 0x9af4ff));
      txt(this, s.c, x + 48, y + 28, R ? `${B.name}:\n${R.name}` : b.elem ? `${B.name}:\n${ELEM[b.elem].name}` : B.name, 13, C.gold, 0, 0.5, { bold: true, wrap: cw - 54 });
      txt(this, s.c, x + 10, y + 58, R ? R.d : B.d, 11, C.text, 0, 0, { wrap: cw - 20 });
      const take = mon => { const res = takeBoon(run, e, b, mon && mon.uid); if (!res) return; s.close(); G.audio.sfx('levelup'); G.world.flash(0x9af4ff, 0.5); G.world.burst(v.dx, v.dy, 0x9af4ff, 30, { spd: 3, up: 4 }); syncMix(run); this.hud(); keep(run); if (res.merges && res.merges.length) celebrate(this, run, res.merges); else if (res.item) itemCard(this, res.item); else toast(this, res.rankUp ? `Level ${run.rank}! Field ${teamCap(run)} creatures` : B.name, C.cyan); };
      btn(this, s.c, x + cw / 2, y + ch - 24, cw - 24, 32, can ? 'TAKE' : 'CANNOT', () => (B.pick ? pickMon(this, run, B.name, B.pick, take, { note: B.d }) : take(null)), { fill: 0x203a4a, border: 0x73eff6, size: 13 }).setDisabled(!can);
    });
    btn(this, s.c, s.cx, s.y + s.h - 16, 120, 28, 'LATER', () => s.close(), { size: 12 });
  }
  camp(v) {
    const run = this.run; if (!run.z.shop) rollShop(run); run.z.shop.fresh = false;
    const sh = run.z.shop, s = sheet(this, 'CAMP', { w: WIDE, h: 322, onClose: () => { syncMix(run); this.hud(); keep(run); }, color: '#ffa04d', border: 0xffa04d }), c = s.c, L = s.L, R = s.R, redo = () => { s.close(); this.camp(v); };
    txt(this, c, s.x + s.w - 34, s.y - 16, `${run.gold} gold`, 14, C.gold, 1, 0.5, { bold: true });
    // left: creatures and gear for sale
    txt(this, c, L.x, s.y + 4, `Level ${run.rank}: up to ${teamCap(run)} fight. Interest: +1 gold per 10 saved.`, 9, C.dim, 0, 0.5);
    // what buying one would do for the team on the board: the trait it would wake or raise first, else the one it adds to
    const team = traitsOf(run), onBoard = new Set(fielded(run).map(m => m.sp));
    const adds = mn => { if (onBoard.has(mn.sp)) return null; let best = null; for (const t of monTraits(mn)) { const n = team[t] ? team[t].count : 0, up = tierOf(t, n + 1) > tierOf(t, n), nx = TRAITS[t].n.find(k => k > n) ?? TRAITS[t].n[TRAITS[t].n.length - 1], sc = (up ? 100 : 0) + (n ? 10 + n : 0); if ((up || n) && (!best || sc > best.sc)) best = { t, sc, up, str: up ? `${TRAIT[t].name} ${n + 1}!` : `${TRAIT[t].name} ${n + 1}/${nx}` }; } return best; };
    sh.mons.forEach((mn, i) => {
      const x = L.x + L.w * (i + 0.5) / 4, y = s.y + 50;
      if (!mn) { const g = this.add.graphics(); box(g, x - 26, y - 26, 52, 52, 0x141226, 0x2a2844); c.add(g); txt(this, c, x, y, 'sold', 10, '#3a3658'); return; }
      const own = run.party.filter(p => p.sp === mn.sp && p.star === mn.star).length, t = monTile(this, c, x, y, mn, 52, { border: own >= 2 ? 0xffd24d : sh.frozen ? 0x73eff6 : undefined }); tap(this, t, 52, 52, () => monCard(this, mn));
      txt(this, c, x, y + 33, monName(mn).slice(0, 12), 10, RARITY_CSS[getSpecies(mn.sp).cost], 0.5, 0.5, { bold: true });
      const ad = adds(mn); if (ad) txt(this, c, x, y + 44, ad.str, 9, TRAIT[ad.t].css, 0.5, 0.5, { bold: ad.up });
      const higher = !own && run.party.find(p => p.sp === mn.sp);
      if (own) txt(this, c, x, y - 32, own >= 2 ? 'STAR UP!' : 'have 1 of 3', 9, own >= 2 ? C.gold : C.text, 0.5, 0.5, { bold: own >= 2 }); else if (higher) txt(this, c, x, y - 32, 'yours is ' + '★'.repeat(higher.star), 9, C.dim);
      btn(this, c, x, y + 62, 62, 24, `${monPrice(mn)}g`, () => {
        if (partyFull(run) && !wouldMerge(run, mn)) { G.audio.sfx('deny'); toast(this, 'No room: release a creature first', C.red); return; }
        const mg = shop.mon(run, i); if (!mg) { G.audio.sfx('deny'); return; } redo(); if (mg.length) celebrate(this, run, mg);
      }, { size: 13, fill: 0x3a3020, border: 0xffcd75, sfx: 'buy', icon: 'coin', iconScale: 1, iconTint: 0xffcd75 }).setDisabled(run.gold < monPrice(mn));
    });
    let y = s.y + 132;
    sh.items.forEach((it, i) => { if (it) itemRow(this, c, L.x, y + i * 32, L.w, it, () => itemCard(this, it, [{ label: `BUY ${itemPrice(it)}g`, fill: 0x3a3020, border: 0xffcd75, sfx: 'buy', cb: () => { if (!shop.item(run, i)) { G.audio.sfx('deny'); toast(this, 'Not enough gold', C.red); } redo(); } }]), { right: itemPrice(it) + 'g' }); else { const g = this.add.graphics(); box(g, L.x, y + i * 32, L.w, 30, 0x141226, 0x2a2844); c.add(g); txt(this, c, L.cx, y + i * 32 + 15, 'sold', 10, '#3a3658'); } });
    if (GEAR.forge) txt(this, c, L.x + 2, y + 44, sh.sold ? 'The camp sells one component in each land, and you have bought it.' : 'The camp sells one component in each land. New stock changes which one.', 9, C.dim, 0, 0.5, { wrap: L.w - 4 });
    // right: supplies and training
    y = s.y + 44;
    const cell = (i, label, sub, price, icon, tint, cb, off) => { const top = i < 3, bw = top ? (R.w - 16) / 3 : (R.w - 8) / 2, x = R.x + bw / 2 + (top ? i : i - 3) * (bw + 8), yy = y + (top ? 0 : 78); const b = btn(this, c, x, yy, bw, 38, `${price}g`, () => { if (cb() === false || cb.failed) G.audio.sfx('deny'); redo(); }, { size: 13, icon, iconScale: 2, iconTint: tint, fill: 0x2a2650, sfx: 'buy' }); b.setDisabled(off || run.gold < price); txt(this, c, x, yy + 27, label, 10, C.text); if (sub) txt(this, c, x, yy - 26, sub, 9, C.dim); };
    CHARMS.forEach((ch, i) => cell(i, ch.name, `have ${run.charms[ch.id]}`, ch.price, ch.icon, undefined, () => shop.charm(run, ch.id)));
    cell(3, 'Mend a heart', `${run.hearts}/${run.maxHearts}`, TUNE.healPrice, 'heart', 0xff5c7a, () => shop.heal(run), run.hearts >= run.maxHearts);
    const maxed = run.rank >= TUNE.maxRank;
    cell(4, `Train (+${TUNE.xpBuy} tamer XP)`, maxed ? 'max level' : `LV ${run.rank}: ${run.xp}/${TUNE.rankNeed[run.rank]}`, TUNE.xpPrice, 'arrow', 0x73eff6, () => { const up = shop.xp(run); if (up > 0) { G.audio.sfx('levelup'); toast(this, `Level ${run.rank}! Field ${teamCap(run)} creatures`, C.cyan); } return up >= 0; }, maxed);
    // what the camp sells goes by the tamer's level, not the land: training brings rarer stock, holding back keeps it common
    txt(this, c, R.x, s.y + 172, maxed ? `STOCK AT LEVEL ${run.rank}` : `STOCK AT LEVEL ${run.rank} (a higher level is shown rarer creatures)`, 9, C.dim, 0, 0.5);
    oddsRow(this, c, R.x, s.y + 187, campOdds(run), { w: R.w });
    const by = s.y + s.h - 16;
    // new stock is free after every fight; freezing keeps this one instead, for a tamer short of gold or saving for interest
    txt(this, c, L.x + 2, by - 33, sh.frozen ? 'Frozen: these stay until you thaw them or buy new stock.' : 'New creatures come free after every fight. FREEZE keeps these.', 9, sh.frozen ? C.cyan : C.dim, 0, 0.5, { wrap: L.w - 4 });
    const hw = (L.w - 8) / 2;
    btn(this, c, L.x + hw / 2, by, hw, 30, `NEW STOCK ${rerollPrice(run)}g`, () => { if (shop.reroll(run)) redo(); else G.audio.sfx('deny'); }, { size: 12, sfx: 'buy' }).setDisabled(run.gold < rerollPrice(run));
    btn(this, c, L.x + L.w - hw / 2, by, hw, 30, sh.frozen ? 'THAW' : 'FREEZE', () => { shop.freeze(run); redo(); }, sh.frozen ? { size: 12, fill: 0x1f3a52, border: 0x73eff6 } : { size: 12 });
    btn(this, c, R.cx, by, R.w, 30, 'PARTY', () => partyScreen(this, run, { onChange: redo }), { size: 12, icon: 'paw' });
  }
  portal(v) {
    const run = this.run, final = run.won && run.zi === TUNE.zones - 1, left = run.z.ents.filter(e => !e.done && e.kind === 'pack').length, chests = run.z.ents.filter(e => !e.done && (e.kind === 'chest' || e.kind === 'shrine')).length;
    const s = sheet(this, final ? 'THE MAESTRO IS SILENT' : 'THE WAY ON', { h: 210, color: C.gold });
    const next = run.zi + 1 < TUNE.zones ? BIOMES[run.order[run.zi + 1]].name : 'the deep wilds, where nothing is the same twice';
    txt(this, s.c, s.x + 4, s.y + 4, final ? 'Five lands, five wardens, one chorus: yours. You can go home a legend, or walk on into the deep wilds, where the lands shuffle and the foes keep growing.' : `Beyond the gate lies ${next}. You cannot come back.`, 12, C.text, 0, 0, { wrap: s.w - 8 });
    if (!final) { txt(this, s.c, s.x + 4, s.y + 44, 'Found there:', 10, C.dim, 0, 0.5); oddsRow(this, s.c, s.x + 4, s.y + 60, TUNE.odds[Math.min(TUNE.odds.length - 1, run.zi + 1)], { w: s.w - 8, size: 11, bold: true }); }
    if (left + chests) txt(this, s.c, s.x + 4, s.y + 86, `Still here: ${left ? left + ' wild pack' + (left > 1 ? 's' : '') : ''}${left && chests ? ', ' : ''}${chests ? chests + ' unopened find' + (chests > 1 ? 's' : '') : ''}.`, 11, C.pink, 0, 0, { wrap: s.w - 8 });
    const bw = (s.w - 8) / 2, by = s.y + s.h - 20, go = () => { s.close(); this.left = true; nextZone(run); keep(run); zoneSong(run); G.audio.sfx('wave'); G.world.flash(0xffffff, 0.8); this.scene.restart({ fresh: true }); };
    if (final) { btn(this, s.c, s.x + bw / 2, by, bw, 36, 'GO HOME', () => { s.close(); endRun(this, run); }, { fill: 0x2a4a30, border: 0xa7f070 }); btn(this, s.c, s.x + bw * 1.5 + 8, by, bw, 36, 'GO DEEPER', go, { fill: 0x3a2040, border: 0xff5ccd }); }
    else { btn(this, s.c, s.x + bw / 2, by, bw, 36, 'STAY', () => s.close(), {}); btn(this, s.c, s.x + bw * 1.5 + 8, by, bw, 36, 'TRAVEL ON', go, { fill: 0x2a4a30, border: 0xa7f070 }); }
  }
}
export { traitsOf, TRAITS };
