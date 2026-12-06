// The auto-battle. DOM-free and deterministic: the same seed and the same two teams play out the same way,
// in the browser and in node (tools/sim.mjs). Time is counted in ticks, 8 to a beat; the driver decides how
// long a beat is (the band's tempo), so a fast band is a fast fight for both sides.
import { rng, clamp } from '../rng.js';
import { ARCH, COST_MUL, COST_AB, STAR_MUL, STAR_AB, TRAITS, tierOf, COLS, ROWS, HALF, cellX, cellZ, hexDist, neighbors, beats, STRONG, WEAK, ELEMS, ALL_TRAITS, MAX_TRAITS, FERAL } from '../data/core.js';
import { getSpecies } from '../data/species.js';
import { itemStats, POWERS } from '../data/items.js';
import { QUIRKS, RELICS } from '../data/relics.js';

export const TPS = 16, TPB = 8;                      // nominal ticks per second (at 120 BPM), ticks per beat
const S = sec => Math.round(sec * TPS);
const OVERTIME = S(40), HARD_END = S(80);
export const DROP_BEATS = 8;

// ---------- stat blocks (shared with the party screen) ----------
export function monMods(mon) {
  const m = {}, add = o => { for (const k in o) m[k] = (m[k] || 0) + o[k]; };
  for (const it of mon.gear || []) if (it) { add(itemStats(it)); if (it.pow === 'longarm') add({ range: 2 }); }
  for (const q of mon.quirks || []) if (QUIRKS[q] && QUIRKS[q].st) add(QUIRKS[q].st);
  if (monTraits(mon).length === 1) add({ hpPct: FERAL, dmgPct: FERAL });          // feral: one trait, and stronger for it
  return m;
}
export function monStats(mon, extra) {
  const sp = getSpecies(mon.sp), A = ARCH[sp.cls], k = COST_MUL[sp.cost] * STAR_MUL[mon.star] * (mon.shiny ? 1.08 : 1);
  const M = monMods(mon); if (extra) for (const key in extra) M[key] = (M[key] || 0) + extra[key];
  const g = key => M[key] || 0;
  return {
    hp: Math.round(A.hp * k * (1 + g('hpPct') / 100)), ad: A.ad * k * (1 + g('adPct') / 100), as: A.as * Math.max(0.3, 1 + g('asPct') / 100), range: A.range + g('range'),
    armor: A.armor * (1 + 0.2 * (mon.star - 1)) + g('armor'), ward: A.ward * (1 + 0.2 * (mon.star - 1)) + g('ward'), mana: A.mana, mana0: g('mana0'), ap: g('ap'),
    crit: 10 + g('crit'), critDmg: 150 + g('critDmg'), ls: g('ls'), regen: g('regen'), dmgPct: g('dmgPct'), dr: g('dr'), manaGain: g('manaGain'), abPct: g('abPct'),
  };
}
// the magnitude of a creature's ability before Power: what tooltips multiply `p` by
export const abScale = mon => { const sp = getSpecies(mon.sp); return STAR_AB[mon.star] * COST_AB[sp.cost]; };
// what a foe gets on top of its own stats: the land's trim, and a boss's bulk. Shared with the card, so what you read is what you fight
export function foeExtra(mul, boss) {
  const ex = {}; if (mul) { ex.hpPct = (mul.hp - 1) * 100; ex.adPct = (mul.ad - 1) * 100; ex.ap = (mul.ad - 1) * 100; }
  if (boss) { ex.hpPct = (ex.hpPct || 0) + 140; ex.adPct = (ex.adPct || 0) + 25; ex.ap = (ex.ap || 0) + 25; }
  return ex;
}
// which traits a creature counts for
export function monTraits(mon) {
  const t = getSpecies(mon.sp).traits.slice();                                    // one to three of its own; aspects and crests fill what room is left
  if (mon.aspect && t.length < MAX_TRAITS && !t.includes(mon.aspect)) t.push(mon.aspect);
  for (const it of mon.gear || []) if (it && it.pow && POWERS[it.pow].emblem && t.length < MAX_TRAITS && !t.includes(POWERS[it.pow].emblem)) t.push(POWERS[it.pow].emblem);
  return t;
}
// { trait: { count, tier } } for a set of fielded creatures. Distinct species only, as in any auto-battler.
export function teamTraits(mons, relics = []) {
  const sets = {};
  for (const m of mons) for (const t of monTraits(m)) (sets[t] || (sets[t] = new Set())).add(m.sp);
  const out = {};
  for (const t of ALL_TRAITS) { let n = sets[t] ? sets[t].size : 0; for (const r of relics) if (RELICS[r] && RELICS[r].emblem === t) n++; if (n > 0) out[t] = { count: n, tier: tierOf(t, n) }; }
  return out;
}

let UID = 1;
export class Battle {
  // teams: [[{ mon, c, r, boss? }], [...]]  (team 0 is the player's, rows 3..5; team 1 the foe's, rows 0..2)
  // o: { seed, relics: [ids], foeMul: { hp, ad }, wild: bool }
  constructor(teams, o = {}) {
    this.o = o; this.rand = rng(o.seed || 1); this.t = 0; this.units = []; this.ev = []; this.winner = null; this.pending = [];
    this.relics = o.relics || []; this.grid = new Array(COLS * ROWS).fill(null); this.gold = 0; this.deaths = [0, 0]; this.dropT = [0, 0]; this.meter = 0; this.casts = 0; this.focus = [null, null];
    this.traits = [teamTraits(teams[0].map(u => u.mon), this.relics), teamTraits(teams[1].map(u => u.mon), [])];
    for (let team = 0; team < 2; team++) for (const s of teams[team]) this.spawn(s.mon, team, s.c, s.r, { boss: s.boss });
    this.start();
  }
  has(r) { return this.relics.includes(r); }
  tier(team, trait) { const t = this.traits[team][trait]; return t ? t.tier : -1; }
  tv(team, trait) { const i = this.tier(team, trait); return i < 0 ? null : TRAITS[trait].v[i]; }

  spawn(mon, team, c, r, o = {}) {
    const sp = getSpecies(mon.sp), tr = monTraits(mon), T = k => (tr.includes(k) ? this.tv(team, k) : null), ex = {}, add = (k, v) => { ex[k] = (ex[k] || 0) + v; };
    // traits that are plain numbers
    let v;
    if ((v = this.tv(team, 'steel'))) { add('armor', v * (tr.includes('steel') ? 2 : 1)); add('ward', v * (tr.includes('steel') ? 2 : 1)); }
    if ((v = this.tv(team, 'arcane'))) add('ap', v[0]);
    if ((v = T('bulwark'))) add('hpPct', v);
    if ((v = T('striker'))) add('adPct', v);
    if ((v = T('stalker'))) { add('crit', v[0]); add('critDmg', v[1]); }
    if ((v = T('seer'))) add('ap', v);
    if ((v = T('ranger'))) { add('asPct', v); if (this.tier(team, 'ranger') >= 1) add('range', 1); }
    if (team === 0) {
      if (this.has('whetstone')) add('adPct', 15); if (this.has('lens')) add('ap', 22); if (this.has('feather')) add('asPct', 12); if (this.has('rations')) add('hpPct', 13);
      if (this.has('bloodmoon')) add('ls', 9); if (this.has('prelude')) add('mana0', 25); if (this.has('glass')) { add('dmgPct', 30); add('dr', -15); }
      if (this.has('underdog') && mon.star === 1) { add('hpPct', 35); add('adPct', 35); }
      if (this.has('rainbow')) add('dmgPct', 5 * ELEMS.filter(e => this.traits[0][e]).length);
      if (this.has('purist') && this.o.pure) { add('dmgPct', 30); add('hpPct', 30); }
    }
    { const fx = foeExtra(team === 1 ? this.o.foeMul : null, o.boss); for (const k in fx) add(k, fx[k]); }
    const st = monStats(mon, ex), k = o.frac || 1, pows = (mon.gear || []).filter(i => i && i.pow).map(i => i.pow), flags = {};
    for (const q of mon.quirks || []) if (QUIRKS[q] && QUIRKS[q].flag) flags[QUIRKS[q].flag] = true;
    const u = {
      id: UID++, mon, sp, team, c, r, x: cellX(c, r), z: cellZ(r), fx: cellX(c, r), fz: cellZ(r), mv: 0, mvN: 0, star: mon.star, boss: !!o.boss, summoned: !!o.summoned,
      elem: sp.elem, tr, st, pows, flags, maxHp: Math.round(st.hp * k), hp: Math.round(st.hp * k), ad: st.ad * k, mana: Math.min(st.mana - 1, st.mana0 + (pows.includes('overture') ? st.mana : 0)),
      cd: this.rand.int(2, 8), tgt: null, lock: 0, dead: false, shield: 0, shieldT: 0, stunT: 0, chillT: 0, chillP: 0, burnT: 0, burnP: 0, burnSrc: null, vulnT: 0, vulnP: 0, hasteT: 0, hasteP: 0,
      armT: 0, armV: 0, tauntT: 0, tauntBy: null, lsT: 0, lsV: 0, nAtk: 0, tempo: 0, revived: false, dealt: 0, taken: 0, healed: 0, kills: 0, flash: 0, face: team === 0 ? -1 : 1, lunge: 0, castT: 0,
      scale: (o.boss ? 1.55 : 1) * (o.summoned ? 0.7 : 1) * (mon.quirks || []).reduce((a, q) => a * ((QUIRKS[q] && QUIRKS[q].scale) || 1), 1),
      packTr: T('pack'), diveTr: T('sky'), cleaveTr: T('titan'), spiritTr: T('spirit'), packT: 0, packBy: 0,
      burnTr: T('fire'), chillTr: T('frost'), freezeTr: tr.includes('frost') && this.tier(team, 'frost') >= 1, arcTr: T('volt'), pen: (T('void') || 0) / 100,
    };
    if (pows.includes('overture')) u.mana = st.mana;
    this.units.push(u); this.grid[r * COLS + c] = u; return u;
  }
  start() {
    for (const u of this.units.slice()) {
      const team = u.team, sh = (this.tier(team, 'bulwark') >= 1 ? 0.15 : 0) + (team === 0 && this.has('aegis') ? 0.14 : 0);
      if (sh) this.shield(u, u, u.maxHp * sh, S(8), true);
      if (team === 0 && this.has('warhorn')) { u.hasteT = S(4); u.hasteP = 35; }
      if (u.pows.includes('guardian')) for (const a of this.adjacent(u, true)) this.shield(u, a, u.maxHp * 0.25, S(8), true);
      if (u.flags.loner) u.lonerOn = this.adjacent(u, true).length === 0;
      if (u.pows.includes('twin')) { const cell = this.freeNear(u.c, u.r, u.team); if (cell) this.spawn(u.mon, u.team, cell[0], cell[1], { summoned: true, frac: 0.5 }); }
    }
    // stalkers open by leaping behind the lines
    for (const u of this.units) if (u.tr.includes('stalker') && this.tier(u.team, 'stalker') >= 0 && !u.summoned) {
      const rows = u.team === 0 ? [0, 1, 2] : [ROWS - 1, ROWS - 2, ROWS - 3]; let best = null, bd = 99;
      for (const rr of rows) { for (let cc = 0; cc < COLS; cc++) if (!this.grid[rr * COLS + cc]) { const d = Math.abs(cc - u.c); if (d < bd) { bd = d; best = [cc, rr]; } } if (best) break; }
      if (best) { this.place(u, best[0], best[1], true); this.ev.push({ t: 'leap', u: u.id }); }
    }
  }

  // ---------- helpers ----------
  alive(team) { return this.units.filter(u => !u.dead && u.team === team); }
  foes(u) { return this.units.filter(e => !e.dead && e.team !== u.team); }
  allies(u, self = true) { return this.units.filter(e => !e.dead && e.team === u.team && (self || e !== u)); }
  dist(a, b) { return hexDist(a.c, a.r, b.c, b.r); }
  adjacent(u, allied) { return this.units.filter(e => !e.dead && e !== u && (e.team === u.team) === !!allied && this.dist(u, e) <= 1); }
  near(u, r, allied) { return this.units.filter(e => !e.dead && (e.team === u.team) === !!allied && this.dist(u, e) <= r); }
  place(u, c, r, jump) { this.grid[u.r * COLS + u.c] = null; u.fx = u.x; u.fz = u.z; u.c = c; u.r = r; this.grid[r * COLS + c] = u; u.mvN = u.mv = jump ? 3 : 6; }
  freeNear(c, r, team) {
    const seen = new Set([r * COLS + c]); let q = [[c, r]];
    while (q.length) { const nq = []; for (const [cc, rr] of q) for (const n of neighbors(cc, rr)) { const k = n[1] * COLS + n[0]; if (seen.has(k)) continue; seen.add(k); if (!this.grid[k]) return n; nq.push(n); } q = nq; }
    return null;
  }
  mag(u, p) { return p * STAR_AB[u.star] * COST_AB[u.sp.cost] * (1 + u.st.ap / 100) * (1 + u.st.abPct / 100) * (u.summoned ? 0.5 : 1); }
  phys(u, p) { return u.ad * p / 100 * (1 + u.st.ap / 200) * (1 + u.st.abPct / 100); }
  dur(u, sec) { return S(sec * (u.team === 0 && this.has('catalyst') ? 1.5 : 1)); }

  // kind: 'phys' | 'magic' | 'true'. o: { atk (a basic attack), crit, noType, dot }
  dmg(src, tgt, base, kind, o = {}) {
    if (tgt.dead || base <= 0) return 0;
    let v = base, strong = 0;
    if (src) {
      if (!o.noType && kind !== 'true') { if (beats(src.elem, tgt.elem)) { v *= src.team === 0 && this.has('prism') ? 1.5 : STRONG; strong = 1; } else if (beats(tgt.elem, src.elem)) { v *= WEAK; strong = -1; } }
      let m = 1 + src.st.dmgPct / 100;
      if (src.flags.vengeful && this.deaths[src.team] > 0) m += 0.3;
      if (src.lonerOn) m += 0.25;
      if (src.packTr && !o.dot) { if (tgt.packT > this.t && tgt.packBy !== src.id) { m += src.packTr / 100; o.pack = true; } tgt.packT = this.t + S(2); tgt.packBy = src.id; }
      if (src.pows.includes('giantslayer') && tgt.maxHp > src.maxHp) m += 0.35;
      if (this.t > OVERTIME) m += 0.04 * (this.t - OVERTIME) / TPS;
      v *= m;
    }
    if (tgt.vulnT > 0) v *= 1 + tgt.vulnP / 100;
    if (kind !== 'true') { const def = Math.max(0, (kind === 'phys' ? tgt.st.armor : tgt.st.ward) + (tgt.armT > 0 ? tgt.armV : 0)) * (1 - (src ? src.pen : 0)); v *= 100 / (100 + def); }
    v *= clamp(1 - tgt.st.dr / 100, 0.2, 1.6);
    if (tgt.pows.includes('laststand') && tgt.hp < tgt.maxHp * 0.35) v *= 0.55;
    v = Math.max(1, Math.round(v));
    let left = v;
    if (tgt.shield > 0) { const a = Math.min(tgt.shield, left); tgt.shield -= a; left -= a; }
    tgt.hp -= left; tgt.taken += v; tgt.flash = 3;
    if (!o.dot) tgt.mana = Math.min(tgt.st.mana, tgt.mana + Math.min(12, v / tgt.maxHp * 60));
    if (src) {
      src.dealt += v;
      const ls = src.st.ls + (src.lsT > 0 ? src.lsV : 0); if (ls > 0 && !o.dot) this.heal(src, src, v * ls / 100, true);
      if (src.team === 0 && !o.dot) this.meter = Math.min(1, this.meter + (v / tgt.maxHp) * 0.05 * (this.has('metronome') ? 1.4 : 1));
      // fire: everything a Fire creature does sets its target alight
      if (src.burnTr && !o.dot) { tgt.burnT = this.dur(src, 3); tgt.burnP = Math.max(tgt.burnP, src.burnTr); tgt.burnSrc = src; }
      if (o.atk && tgt.pows.includes('thorns') && kind === 'phys') this.dmg(null, src, v * 0.3, 'true', { dot: true });
    }
    this.ev.push({ t: 'dmg', u: tgt.id, v, kind, crit: !!o.crit, strong, dot: !!o.dot, pack: !!o.pack });
    if (tgt.hp <= 0) this.kill(tgt, src);
    return v;
  }
  heal(src, tgt, v, quiet) {
    if (tgt.dead || v <= 0) return;
    if (src && !quiet) { const m = this.tv(src.team, 'mender'); if (m) v *= 1 + m[0] / 100; }
    if (this.t > OVERTIME) v *= 0.5;
    if (tgt.burnT > 0 && tgt.burnP >= 5) v *= 0.5;
    const a = Math.min(tgt.maxHp - tgt.hp, Math.round(v)); if (a <= 0) return;
    tgt.hp += a; if (src) src.healed += a;
    if (!quiet || a > tgt.maxHp * 0.04) this.ev.push({ t: 'heal', u: tgt.id, v: a });
  }
  shield(src, tgt, v, ticks, quiet) {
    if (tgt.dead) return; const m = this.tv(src.team, 'mender'); if (m && !quiet) v *= 1 + m[0] / 100;
    tgt.shield = Math.max(tgt.shield, 0) + Math.round(v); tgt.shieldT = Math.max(tgt.shieldT, ticks); if (!quiet) this.ev.push({ t: 'shield', u: tgt.id });
  }
  stun(src, tgt, sec) { if (tgt.dead) return; let t = this.dur(src, sec); if (tgt.flags.stubborn || tgt.boss) t = Math.ceil(t / 2); tgt.stunT = Math.max(tgt.stunT, t); this.ev.push({ t: 'stun', u: tgt.id }); }
  chill(src, tgt, pct, sec) { if (tgt.dead) return; let t = this.dur(src, sec); if (tgt.flags.stubborn) t = Math.ceil(t / 2); tgt.chillT = Math.max(tgt.chillT, t); tgt.chillP = Math.max(tgt.chillP, pct); }
  riders(u, tgt, ab) { if (ab.stun) this.stun(u, tgt, ab.stun); if (ab.chill) this.chill(u, tgt, ab.chill, 3); if (ab.burn) { tgt.burnT = this.dur(u, 4); tgt.burnP = Math.max(tgt.burnP, 2.5); tgt.burnSrc = u; } if (u.freezeTr) this.stun(u, tgt, 1); }
  kill(u, src) {
    if (u.dead) return;
    const rise = !u.revived && !u.summoned && (u.pows.includes('phoenix') ? 0.4 : u.team === 0 && this.has('secondwind') && !this.windUsed ? 0.5 : 0);
    if (rise) { if (!u.pows.includes('phoenix')) this.windUsed = true; u.revived = true; u.hp = Math.round(u.maxHp * rise); u.stunT = 0; u.burnT = 0; this.ev.push({ t: 'revive', u: u.id }); return; }
    u.dead = true; u.hp = 0; this.grid[u.r * COLS + u.c] = null; if (!u.summoned) this.deaths[u.team]++;
    this.ev.push({ t: 'die', u: u.id, x: u.x, z: u.z, by: src ? src.id : 0 });
    if (u.team === 0) this.meter = Math.min(1, this.meter + 0.08);
    if (src && !src.dead) {
      src.kills++;
      if (src.team === 0) { this.meter = Math.min(1, this.meter + 0.1 * (this.has('metronome') ? 1.4 : 1)); if (src.flags.lucky && this.rand.chance(0.2)) this.coin(u); if (src.pows.includes('midas') && this.gold < 3 && this.rand.chance(0.35)) this.coin(u); }
      if (src.pows.includes('reaper')) { src.mana = Math.min(src.st.mana, src.mana + 30); this.heal(src, src, src.maxHp * 0.15, false); }
      if (src.execRefund === this.t) src.mana = src.st.mana * 0.5;
    }
    if (!u.summoned) for (const s of this.units) if (!s.dead && s.spiritTr && s !== u) { s.mana = Math.min(s.st.mana, s.mana + s.spiritTr[0]); this.heal(null, s, s.maxHp * s.spiritTr[1] / 100, false); this.ev.push({ t: 'arc', a: u.id, b: s.id, el: 'spirit' }); }
    if (u.flags.volatile) { this.ev.push({ t: 'fx', k: 'boom', x: u.x, z: u.z, r: 1.4, el: u.elem }); for (const e of this.near(u, 1, false)) this.dmg(null, e, u.maxHp * 0.18, 'true', { dot: true }); }
    this.check();
  }
  coin(u) { this.gold++; this.ev.push({ t: 'coin', x: u.x, z: u.z }); }
  check() {
    if (this.winner !== null) return;
    const a = this.units.some(u => !u.dead && u.team === 0), b = this.units.some(u => !u.dead && u.team === 1);
    if (!a || !b) { this.winner = a ? 0 : 1; this.ev.push({ t: 'end', w: this.winner }); }
  }
  mark(team, u) { this.focus[team] = u && !u.dead && u.team !== team ? u : null; return this.focus[team]; }
  // the player's one button: the band drops and the team doubles down
  drop(team = 0) {
    if (team === 0) { if (this.meter < 1 || this.dropT[0] > 0) return false; this.meter = 0; }
    this.dropT[team] = (DROP_BEATS + (team === 0 && this.has('encore') ? 4 : 0)) * TPB; this.ev.push({ t: 'drop', team }); return true;
  }

  // ---------- one tick ----------
  tick() {
    if (this.winner !== null) return;
    const t = ++this.t, n = this.units.length, off = t % Math.max(1, n);
    for (let k = 0; k < 2; k++) if (this.dropT[k] > 0) this.dropT[k]--;
    for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; if (p.at <= t) { this.pending.splice(i, 1); p.fn(); if (this.winner !== null) return; } }
    for (let i = 0; i < n; i++) { const u = this.units[(i + off) % n]; if (!u.dead) this.act(u, t); if (this.winner !== null) return; }
    if (t >= HARD_END) { const f = k => this.alive(k).reduce((a, u) => a + u.hp / u.maxHp, 0); this.winner = f(0) > f(1) ? 0 : 1; this.ev.push({ t: 'end', w: this.winner, timeout: true }); }
  }
  act(u, t) {
    if (u.flash > 0) u.flash--; if (u.lunge > 0) u.lunge--; if (u.castT > 0) u.castT--;
    if (u.mv > 0) { u.mv--; const k = 1 - u.mv / u.mvN, tx = cellX(u.c, u.r), tz = cellZ(u.r); u.x = u.fx + (tx - u.fx) * k; u.z = u.fz + (tz - u.fz) * k; }
    // timers and over-time effects, once a second where they tick
    if (u.shieldT > 0 && --u.shieldT === 0) u.shield = 0;
    if (u.vulnT > 0) u.vulnT--; if (u.hasteT > 0) u.hasteT--; if (u.armT > 0) u.armT--; if (u.lsT > 0) u.lsT--; if (u.chillT > 0 && --u.chillT === 0) u.chillP = 0;
    if (u.tauntT > 0 && (--u.tauntT === 0 || !u.tauntBy || u.tauntBy.dead)) { u.tauntT = 0; u.tauntBy = null; }
    if (u.burnT > 0) { u.burnT--; if (t % 8 === 0) { this.dmg(u.burnSrc && !u.burnSrc.dead ? u.burnSrc : null, u, u.maxHp * u.burnP / 100 / 2, 'true', { dot: true, noType: true }); if (u.dead) return; } if (u.burnT === 0) u.burnP = 0; }
    if (t % TPS === 0) {
      const reg = u.st.regen + (this.tv(u.team, 'nature') || 0); if (reg > 0 && u.hp < u.maxHp) this.heal(null, u, u.maxHp * reg / 100, true);
      const ar = this.tv(u.team, 'arcane'); if (ar) u.mana = Math.min(u.st.mana, u.mana + ar[1]);
      if (u.pows.includes('frozenheart')) for (const e of this.adjacent(u, false)) this.chill(u, e, 30, 1.2);
    }
    if (u.stunT > 0) { u.stunT--; return; }
    if (u.lock > 0) { u.lock--; return; }
    if (u.mv > 0) return;
    // cast on the half beat, so abilities land with the band
    if (u.mana >= u.st.mana && t % 4 === 0 && this.foes(u).length) { this.cast(u); return; }
    // target: whoever taunts, else keep a target in reach, else the nearest foe
    let tg = u.tauntT > 0 ? u.tauntBy : u.tgt;
    const fo = this.focus[u.team] && !this.focus[u.team].dead ? this.focus[u.team] : null;        // the tamer's call: hit this one if you can reach it
    if (fo && u.tauntT <= 0 && tg !== fo && this.dist(u, fo) <= u.st.range) { tg = fo; u.tgt = fo; }
    if (!tg || tg.dead || (u.tauntT <= 0 && this.dist(u, tg) > u.st.range)) { tg = null; let bd = 99; for (const e of this.units) if (!e.dead && e.team !== u.team) { const d = this.dist(u, e) + (e.id % 7) * 0.01 - (e === fo ? 1.2 : 0); if (d < bd) { bd = d; tg = e; } } u.tgt = tg; }
    if (!tg) return;
    if (tg.x !== u.x) u.face = tg.x > u.x ? 1 : -1;
    if (this.dist(u, tg) <= u.st.range) {
      if (u.cd > 0) { u.cd--; return; }
      this.attack(u, tg);
    } else { if (u.cd > 0) u.cd--; this.step(u, tg); }
  }
  asOf(u) { let m = 1; if (u.chillT > 0) m *= 1 - u.chillP / 100; if (u.hasteT > 0) m *= 1 + u.hasteP / 100; if (this.dropT[u.team] > 0) m *= 1.6; return u.st.as * m * (1 + u.tempo / 100); }
  attack(u, tg) {
    u.cd = Math.max(2, Math.round(TPS / this.asOf(u))); u.nAtk++; u.lunge = 3;
    if (u.pows.includes('berserk')) u.tempo = Math.min(60, u.tempo + 4);
    const crit = this.rand() * 100 < u.st.crit, dive = u.diveTr && u.nAtk % 4 === 0 ? u.diveTr : null, v = u.ad * (crit ? u.st.critDmg / 100 : 1) * (dive ? 1 + dive[0] / 100 : 1), ranged = u.st.range > 1, d = this.dist(u, tg), delay = ranged ? Math.max(1, d) : 0;
    this.ev.push({ t: 'atk', u: u.id, tg: tg.id, ranged, delay, crit });
    const hit = () => {
      if (tg.dead) return;
      this.dmg(u, tg, v, 'phys', { atk: true, crit });
      if (dive) { this.ev.push({ t: 'fx', k: 'dive', x: tg.x, z: tg.z, r: 1, el: u.elem }); if (!tg.dead) this.stun(u, tg, dive[1]); }
      if (u.cleaveTr) { const side = this.adjacent(tg, true); if (side.length) this.ev.push({ t: 'fx', k: 'cleave', x: tg.x, z: tg.z, r: 1.3, el: u.elem }); for (const e of side) this.dmg(u, e, v * u.cleaveTr / 100, 'phys', {}); }
      if (u.chillTr) this.chill(u, tg, u.chillTr, 2);
      if (u.pows.includes('splash')) for (const e of this.adjacent(tg, true)) this.dmg(u, e, v * 0.35, 'phys', {});
      if (u.arcTr && u.nAtk % 3 === 0) { const others = this.foes(u).filter(e => e !== tg).sort((a, b) => this.dist(tg, a) - this.dist(tg, b)).slice(0, u.arcTr[0]); let from = tg; for (const e of others) { this.ev.push({ t: 'arc', a: from.id, b: e.id, el: 'volt' }); this.dmg(u, e, u.ad * u.arcTr[1] / 100, 'magic', {}); from = e; } }
      if (u.pows.includes('stormcaller') && u.nAtk % 4 === 0) { this.ev.push({ t: 'fx', k: 'bolt', x: tg.x, z: tg.z, el: 'volt' }); this.dmg(u, tg, 150 * STAR_AB[u.star], 'magic', {}); if (!tg.dead) this.stun(u, tg, 0.3); }
    };
    if (delay) this.pending.push({ at: this.t + delay, fn: hit }); else hit();
    u.mana = Math.min(u.st.mana, u.mana + 12 * (1 + u.st.manaGain / 100) * (this.dropT[u.team] > 0 ? 1.5 : 1));
  }
  step(u, tg) {
    // breadth-first over free cells to the nearest cell from which tg is in range
    const start = u.r * COLS + u.c, prev = new Int16Array(COLS * ROWS).fill(-1); prev[start] = start; let q = [start], goal = -1;
    outer: while (q.length) {
      const nq = [];
      for (const k of q) for (const [c, r] of neighbors(k % COLS, (k / COLS) | 0)) {
        const nk = r * COLS + c; if (prev[nk] >= 0 || this.grid[nk]) continue; prev[nk] = k;
        if (hexDist(c, r, tg.c, tg.r) <= u.st.range) { goal = nk; break outer; } nq.push(nk);
      }
      q = nq;
    }
    if (goal < 0) {                                      // boxed in: shuffle one cell closer if any is free
      let best = -1, bd = this.dist(u, tg); for (const [c, r] of neighbors(u.c, u.r)) { if (this.grid[r * COLS + c]) continue; const d = hexDist(c, r, tg.c, tg.r); if (d < bd) { bd = d; best = r * COLS + c; } }
      if (best < 0) return; goal = best; prev[goal] = start;
    }
    let k = goal; while (prev[k] !== start) k = prev[k];
    this.place(u, k % COLS, (k / COLS) | 0, false); if (u.chillT > 0) u.mvN = u.mv = 8;
  }

  // ---------- abilities ----------
  cast(u) {
    const ab = u.sp.ab; u.mana = 0; u.lock = 4; u.castT = 6; this.casts++;
    this.ev.push({ t: 'cast', u: u.id, name: ab.name, el: u.elem });
    this.doAbility(u, ab, 1);
    if (u.pows.includes('echo')) this.pending.push({ at: this.t + 6, fn: () => { if (!u.dead && this.foes(u).length) { this.ev.push({ t: 'cast', u: u.id, name: ab.name, el: u.elem, echo: true }); this.doAbility(u, ab, 0.5); } } });
    const m = u.tr.includes('mender') ? this.tv(u.team, 'mender') : null; if (m) for (const a of this.allies(u)) this.heal(u, a, a.maxHp * m[1] / 100, true);
  }
  doAbility(u, ab, k) {
    const foes = this.foes(u); if (!foes.length) return;
    let tg = u.tgt && !u.tgt.dead ? u.tgt : foes.slice().sort((a, b) => this.dist(u, a) - this.dist(u, b))[0];
    const el = u.elem, M = p => this.mag(u, p) * k, P = p => this.phys(u, p) * k, fx = (kind, at, r) => this.ev.push({ t: 'fx', k: kind, x: at.x, z: at.z, r: r || 1, el });
    switch (ab.t) {
      case 'strike': { fx('slash', tg); const list = ab.r ? [tg, ...this.adjacent(tg, true)] : [tg]; for (const e of list) { this.dmg(u, e, P(ab.p) * (e === tg ? 1 : 0.6), 'phys', {}); if (!e.dead) this.riders(u, e, ab); } break; }
      case 'bolt': { this.ev.push({ t: 'shot', a: u.id, b: tg.id, el, big: 1 }); this.pending.push({ at: this.t + 2, fn: () => { fx('hit', tg); this.dmg(u, tg, M(ab.p), 'magic', {}); if (!tg.dead) this.riders(u, tg, ab); } }); break; }
      case 'blast': { this.ev.push({ t: 'shot', a: u.id, b: tg.id, el, big: 1 }); this.pending.push({ at: this.t + 2, fn: () => { fx('boom', tg, 1.5); for (const e of [tg, ...this.adjacent(tg, true)]) if (!e.dead) { this.dmg(u, e, M(ab.p), 'magic', {}); if (!e.dead) this.riders(u, e, ab); } } }); break; }
      case 'nova': { fx('nova', u, ab.r >= 9 ? 6 : ab.r * 1.2 + 0.6); for (const e of ab.r >= 9 ? foes : this.near(u, ab.r, false)) { this.dmg(u, e, M(ab.p), 'magic', {}); if (!e.dead) this.riders(u, e, ab); } if (ab.healAllies) for (const a of this.allies(u)) this.heal(u, a, M(ab.healAllies)); if (ab.shield) this.shield(u, u, M(ab.shield), S(5)); break; }
      case 'line': {
        const dx = tg.x - u.x, dz = tg.z - u.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        this.ev.push({ t: 'beam', x1: u.x, z1: u.z, x2: u.x + ux * 9, z2: u.z + uz * 9, el });
        for (const e of foes) { const px = e.x - u.x, pz = e.z - u.z, along = px * ux + pz * uz, off = Math.abs(px * uz - pz * ux); if (along > 0 && off < 0.6) { this.dmg(u, e, M(ab.p), 'magic', {}); if (!e.dead) this.riders(u, e, ab); } }
        break;
      }
      case 'chain': { let from = u, pool = foes.slice(), cur = tg; for (let i = 0; i < ab.n && cur; i++) { this.ev.push({ t: 'arc', a: from.id, b: cur.id, el }); this.dmg(u, cur, M(ab.p), 'magic', {}); if (!cur.dead) this.riders(u, cur, ab); pool = pool.filter(e => e !== cur && !e.dead); from = cur; const f = from; cur = pool.sort((a, b) => this.dist(f, a) - this.dist(f, b))[0]; } break; }
      case 'heal': { const list = this.allies(u).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, ab.n); for (const a of list) { this.ev.push({ t: 'arc', a: u.id, b: a.id, el: 'heal' }); this.heal(u, a, M(ab.p)); if (ab.armor) { a.armT = S(4); a.armV = ab.armor; } } break; }
      case 'ward': { const list = ab.n >= 9 ? this.allies(u) : this.allies(u).sort((a, b) => this.dist(u, a) - this.dist(u, b)).slice(0, ab.n); fx('ward', u, 1.4); for (const a of list) this.shield(u, a, M(ab.p), S(4)); break; }
      case 'rally': { fx('nova', u, 3); for (const a of this.allies(u)) { a.hasteT = S(ab.dur); a.hasteP = Math.max(a.hasteT > 0 ? a.hasteP : 0, ab.as * k); } break; }
      case 'slam': { fx('nova', u, 1.6); for (const e of this.adjacent(u, false)) { this.dmg(u, e, M(ab.p), 'magic', {}); if (!e.dead) this.riders(u, e, ab); } if (ab.shield) this.shield(u, u, M(ab.shield), S(5)); break; }
      case 'leap': {
        const weak = foes.slice().sort((a, b) => a.hp - b.hp)[0]; let cell = null, bd = 99, victim = weak;
        if (this.dist(u, weak) > 1) {
          for (const [c, r] of neighbors(weak.c, weak.r)) if (!this.grid[r * COLS + c]) { const d = hexDist(c, r, u.c, u.r); if (d < bd) { bd = d; cell = [c, r]; } }
          if (cell) { this.place(u, cell[0], cell[1], true); this.ev.push({ t: 'leap', u: u.id }); } else victim = tg;   // no room beside it: strike what is in front
        }
        u.tgt = victim; this.pending.push({ at: this.t + 3, fn: () => { if (u.dead || victim.dead) return; fx('slash', victim); this.dmg(u, victim, P(ab.p) * u.st.critDmg / 100, 'phys', { crit: true }); if (!victim.dead) this.riders(u, victim, ab); if (ab.splashStun) for (const e of this.near(victim, 1, true)) this.stun(u, e, ab.splashStun); } });
        break;
      }
      case 'summon': { for (let i = 0; i < ab.n + (u.star >= 3 ? 1 : 0); i++) { const cell = this.freeNear(u.c, u.r, u.team); if (!cell) break; const s = this.spawn({ ...u.mon, gear: [], quirks: [] }, u.team, cell[0], cell[1], { summoned: true, frac: ab.hp * k }); s.ad *= ab.ad; s.x = u.x; s.z = u.z; s.fx = u.x; s.fz = u.z; s.mvN = s.mv = 4; this.ev.push({ t: 'spawn', u: s.id }); } break; }
      case 'drain': { this.ev.push({ t: 'arc', a: tg.id, b: u.id, el }); const v = this.dmg(u, tg, M(ab.p), 'magic', {}); this.heal(u, u, v * ab.heal); break; }
      case 'volley': { for (let i = 0; i < ab.n; i++) { const e = foes[this.rand.int(0, foes.length - 1)]; this.ev.push({ t: 'shot', a: u.id, b: e.id, el, delay: i * 2 }); this.pending.push({ at: this.t + 2 + i * 2, fn: () => { if (!e.dead) { this.dmg(u, e, P(ab.p), 'phys', {}); if (!e.dead) this.riders(u, e, ab); } } }); } break; }
      case 'taunt': { fx('ward', u, 2); this.shield(u, u, M(ab.p), S(ab.dur + 1)); u.armT = S(ab.dur); u.armV = ab.armor; for (const e of this.near(u, 2, false)) { e.tauntT = S(ab.dur); e.tauntBy = u; e.tgt = u; } break; }
      case 'frenzy': { fx('ward', u, 1); u.hasteT = S(ab.dur); u.hasteP = ab.as * k; u.lsT = S(ab.dur); u.lsV = ab.ls; break; }
      case 'curse': { fx('boom', tg, 1.5); for (const e of [tg, ...this.adjacent(tg, true)]) if (!e.dead) { e.vulnT = this.dur(u, ab.dur); e.vulnP = ab.vuln; this.dmg(u, e, M(ab.p), 'magic', {}); } break; }
      case 'meteor': {
        let best = tg, bn = -1; for (const e of foes) { const n = this.near(e, ab.r, true).length; if (n > bn) { bn = n; best = e; } }
        const at = { x: best.x, z: best.z, c: best.c, r: best.r }; this.ev.push({ t: 'fx', k: 'meteor', x: at.x, z: at.z, r: 1.6, el });
        this.pending.push({ at: this.t + 8, fn: () => { this.ev.push({ t: 'fx', k: 'boom', x: at.x, z: at.z, r: 2, el, shake: 1 }); for (const e of this.foes(u)) if (hexDist(e.c, e.r, at.c, at.r) <= ab.r) { this.dmg(u, e, M(ab.p), 'magic', {}); if (!e.dead) this.riders(u, e, ab); } } });
        break;
      }
      case 'execute': { fx('slash', tg); u.execRefund = this.t; this.dmg(u, tg, P(ab.p) * (tg.hp < tg.maxHp * 0.4 ? 2 : 1), 'phys', { crit: tg.hp < tg.maxHp * 0.4 }); break; }
    }
  }

  // run to the end without rendering (bots, tests)
  run() { while (this.winner === null) this.tick(); return this.summary(); }
  summary() {
    return { winner: this.winner, ticks: this.t, gold: this.gold, left: [this.alive(0).filter(u => !u.summoned).length, this.alive(1).filter(u => !u.summoned).length],
      units: this.units.filter(u => !u.summoned).map(u => ({ id: u.id, team: u.team, mon: u.mon, dealt: u.dealt, taken: u.taken, healed: u.healed, kills: u.kills, dead: u.dead })) };
  }
}
