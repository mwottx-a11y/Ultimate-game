// Panels shared by the overworld and the battle screen: creature card, item card, party and bag, pickers.
// Everything is laid out for a wide, short screen: big sheets are two columns side by side.
import Phaser from 'phaser';
import { G, C, txt, img, box, panel, btn, tap, modal, scroller, monTile, monName, traitChip, hexs, toast } from './kit.js';
import { ELEM, TRAIT, TRAITS, RARITY_NAME, RARITY_CSS, FERAL, MAX_TRAITS, traitKind, preyOf, predatorsOf } from '../data/core.js';
import { getSpecies, abilityText } from '../data/species.js';
import { RARITIES, BASE, POWERS, itemLines, sellValue, CHARMS } from '../data/items.js';
import { QUIRKS, RELICS } from '../data/relics.js';
import { monStats, abScale, monTraits } from '../sim/battle.js';
import { teamCap, benchCap, fielded, benched, equip, unequip, sellItem, release, monValue, useRoot, autoEquip, xpNeed, traitsOf, TUNE } from '../sim/run.js';

export const WIDE = 620, CARD = 344;
// A titled sheet over everything. Returns { c, x, y, w, h, close }: fill c inside the given box.
// o.w: CARD (default) for small cards, WIDE for two-column sheets. o.h: capped to what the screen has.
export function sheet(scene, title, o = {}) {
  const m = scene.m, aw = m.UW - m.left - m.right - 12, ah = m.UH - m.top - m.bot - 10, w = Math.min(o.w || CARD, aw), h = Math.min(o.h || 400, ah), x = m.left + (aw + 12 - w) / 2, y = m.top + (ah + 10 - h) / 2, cx = x + w / 2;
  const c = modal(scene, { tapOut: o.modal ? null : () => close() });
  const pg = panel(scene, c, cx, y + h / 2, w, h, C.panel, o.border ?? C.hi); pg.setInteractive(new Phaser.Geom.Rectangle(x, y, w, h), Phaser.Geom.Rectangle.Contains);
  txt(scene, c, x + 12, y + 16, title, 16, o.color || C.gold, 0, 0.5, { bold: true });
  function close() { c.close(); if (o.onClose) o.onClose(); }
  if (!o.modal) btn(scene, c, x + w - 20, y + 16, 26, 22, '', close, { icon: 'x', iconScale: 1.5, fill: 0x3a2040, border: 0xff5c7a });
  const s = { c, x: x + 10, y: y + 32, w: w - 20, h: h - 42, close, cx };
  // two columns with a gutter: s.L and s.R are { x, w, cx }
  const cw = (s.w - 14) / 2; s.L = { x: s.x, w: cw, cx: s.x + cw / 2 }; s.R = { x: s.x + cw + 14, w: cw, cx: s.x + cw + 14 + cw / 2 };
  return s;
}

export function itemRow(scene, parent, x, y, w, it, cb, o = {}) {
  const R = RARITIES[it.rar], c = scene.add.container(x, y), g = scene.add.graphics();
  box(g, 0, 0, w, 30, 0x1c1a34, o.sel ? 0xffffff : R.c, 1); c.add(g);
  c.add(scene.add.image(15, 15, 'atlas', BASE[it.base].icon).setScale(2).setTint(R.c));
  c.add(txt(scene, null, 30, 9, it.name.slice(0, Math.floor((w - 60) / 6.4)), 12, R.css, 0, 0.5, { bold: true }));
  c.add(txt(scene, null, 30, 21, itemLines(it).slice(0, 2).join(' · ').slice(0, Math.floor((w - 36) / 4.9)), 9, C.dim, 0, 0.5));
  if (o.right) c.add(txt(scene, null, w - 6, 9, o.right, 11, C.gold, 1, 0.5));
  if (parent) parent.add(c);
  if (cb) { const z = scene.add.zone(w / 2, 15, w, 30); c.add(z); tap(scene, z, w, 30, cb, { noScale: true }); }
  return c;
}
export function itemCard(scene, it, actions = []) {
  const R = RARITIES[it.rar], lines = itemLines(it), s = sheet(scene, it.name, { h: 110 + lines.length * 17 + (actions.length ? 44 : 0), color: R.css, border: R.c });
  s.c.add(scene.add.image(s.x + 18, s.y + 18, 'atlas', BASE[it.base].icon).setScale(4).setTint(R.c));
  txt(scene, s.c, s.x + 44, s.y + 10, `${R.name} ${BASE[it.base].name}`, 12, R.css, 0, 0.5);
  txt(scene, s.c, s.x + 44, s.y + 26, `Item level ${it.ilvl}`, 10, C.dim, 0, 0.5);
  let y = s.y + 46; lines.forEach((l, i) => { const t = txt(scene, s.c, s.x + 4, y, l, 12, l[0] === '★' ? C.gold : i === 0 ? C.text : C.cyan, 0, 0, { wrap: s.w - 8 }); y += Math.max(17, t.height + 3); });
  const bw = (s.w - (actions.length - 1) * 8) / Math.max(1, actions.length);
  actions.forEach((a, i) => btn(scene, s.c, s.x + bw / 2 + i * (bw + 8), s.y + s.h - 18, bw, 32, a.label, () => { s.close(); a.cb(); }, { fill: a.fill, border: a.border, size: 13, sfx: a.sfx }));
  return s;
}
export function relicCard(scene, id) { const R = RELICS[id], s = sheet(scene, R.name, { h: 130 }); s.c.add(scene.add.image(s.x + 18, s.y + 20, 'atlas', R.icon).setScale(4).setTint(R.tint || 0xffcd75)); txt(scene, s.c, s.x + 44, s.y + 6, R.d, 12, C.text, 0, 0, { wrap: s.w - 50 }); return s; }
export function traitCard(scene, trait, count) {
  const D = TRAIT[trait], Tt = TRAITS[trait], el = !!ELEM[trait], s = sheet(scene, D.name, { w: 440, h: 96 + Tt.n.length * 36 + (el ? 34 : 0), color: D.css, border: D.c });
  s.c.add(scene.add.image(s.x + 14, s.y + 12, 'atlas', D.icon).setScale(3).setTint(D.c));
  txt(scene, s.c, s.x + 34, s.y + 12, `${traitKind(trait)} · ${count} fielded (twins count once)`, 11, C.dim, 0, 0.5);
  Tt.n.forEach((n, i) => { const on = count >= n, live = on && (i === Tt.n.length - 1 || count < Tt.n[i + 1]); txt(scene, s.c, s.x + 4, s.y + 32 + i * 36, `(${n})`, 13, on ? D.css : C.dim, 0, 0, { bold: true }); txt(scene, s.c, s.x + 34, s.y + 32 + i * 36, Tt.d(Tt.v[i], i), 11, live ? C.text : C.dim, 0, 0, { wrap: s.w - 40 }); });
  if (el) { const y = s.y + s.h - 28; txt(scene, s.c, s.x + 4, y, 'Strong against ' + preyOf(trait).map(e => ELEM[e].name).join(' and '), 11, C.green, 0, 0.5); txt(scene, s.c, s.x + 4, y + 15, 'Weak against ' + predatorsOf(trait).map(e => ELEM[e].name).join(' and '), 11, C.red, 0, 0.5); }
  return s;
}
// a row of tappable trait chips with names, for cards. Returns the x after the last chip.
export function traitRow(scene, parent, x, y, traits, o = {}) {
  const w = o.w || 68; traits.forEach((t, i) => { const ch = traitChip(scene, parent, x + i * (w + 3), y, t, 0, 0, { w, label: TRAIT[t].name }); const z = scene.add.zone(w / 2, 0, w, 18); ch.add(z); tap(scene, z, w, 18, () => traitCard(scene, t, o.count ? o.count(t) : 0), { noScale: true }); });
  let nx = x + traits.length * (w + 3);
  if (traits.length === 1 && !o.noFeral) { txt(scene, parent, nx + 2, y, `FERAL +${FERAL}%`, 11, C.gold, 0, 0.5, { bold: true }); nx += 80; }
  return nx;
}

// The creature card. o: { run (set when it is yours: enables gear and actions), onChange }
export function monCard(scene, mon, o = {}) {
  const sp = getSpecies(mon.sp), st = monStats(mon), run = o.run, own = run && run.party.includes(mon), s = sheet(scene, monName(mon), { w: WIDE, h: own ? 304 : 268, color: RARITY_CSS[sp.cost], border: ELEM[sp.elem].c });
  const c = s.c, L = s.L, R = s.R, redo = () => { s.close(); if (o.onChange) o.onChange(); monCard(scene, mon, o); }, tr = monTraits(mon), team = run ? traitsOf(run) : null;
  // left: who it is
  monTile(scene, c, L.x + 34, s.y + 34, mon, 64);
  txt(scene, c, L.x + 76, s.y + 8, `Level ${mon.lvl} · ${RARITY_NAME[sp.cost]}${sp.anomaly ? ' · Anomaly' : ''}`, 11, C.dim, 0, 0.5);
  if (own) { const g = scene.add.graphics(); g.fillStyle(0x0d0b1a); g.fillRect(L.x + 76, s.y + 18, 120, 5); g.fillStyle(0x73eff6); g.fillRect(L.x + 77, s.y + 19, 118 * Math.min(1, mon.xp / xpNeed(mon)), 3); c.add(g); }
  traitRow(scene, c, L.x + 76, s.y + 38, tr, { w: 66, count: t => (team && team[t] ? team[t].count : 0) });
  txt(scene, c, L.x + 76, s.y + 58, tr.length === 1 ? 'One trait: it fights harder alone.' : tr.length >= MAX_TRAITS ? 'Three traits: no room for another.' : 'Two traits: room for one more.', 9, C.dim, 0, 0.5);
  const rows = [['Health', st.hp], ['Attack', Math.round(st.ad)], ['Speed', st.as.toFixed(2)], ['Range', st.range], ['Armor', Math.round(st.armor)], ['Ward', Math.round(st.ward)], ['Power', '+' + Math.round(st.ap)], ['Crit', Math.round(st.crit) + '%']];
  rows.forEach(([k, v], i) => { const x = L.x + 4 + (i % 4) * (L.w / 4), y = s.y + 82 + Math.floor(i / 4) * 30; txt(scene, c, x, y, k, 9, C.dim, 0, 0.5); txt(scene, c, x, y + 12, String(v), 13, C.text, 0, 0.5, { bold: true }); });
  let y = s.y + 146;
  for (const q of mon.quirks || []) { const Q = QUIRKS[q]; if (!Q) continue; txt(scene, c, L.x + 4, y, Q.name, 11, Q.rare ? C.gold : C.pink, 0, 0, { bold: true }); txt(scene, c, L.x + 86, y, Q.d, 10, C.text, 0, 0, { wrap: L.w - 90 }); y += 26; }
  // right: what it does and what it holds
  const ab = sp.ab, g2 = scene.add.graphics(); box(g2, R.x, s.y, R.w, 74, 0x16142c, ELEM[sp.elem].c); c.add(g2);
  txt(scene, c, R.x + 8, s.y + 12, ab.name, 13, ELEM[sp.elem].css, 0, 0.5, { bold: true }); txt(scene, c, R.x + R.w - 8, s.y + 12, `Mana ${st.mana}`, 10, '#6fb6ff', 1, 0.5);
  const phys = ['strike', 'leap', 'volley', 'execute'].includes(ab.t);
  txt(scene, c, R.x + 8, s.y + 24, abilityText(ab, phys ? 1 : abScale(mon) * (1 + st.ap / 100) * (1 + st.abPct / 100)), 11, C.text, 0, 0, { wrap: R.w - 16 });
  y = s.y + 88; txt(scene, c, R.x + 4, y, own ? 'HELD ITEMS (tap to change)' : 'HELD ITEMS', 10, C.dim, 0, 0.5); y += 10;
  for (let k = 0; k < 2; k++) {
    const it = (mon.gear || [])[k];
    if (it) itemRow(scene, c, R.x, y, R.w, it, () => itemCard(scene, it, own ? [{ label: 'SWAP', cb: () => pickItem(scene, run, mon, k, redo) }, { label: 'TAKE OFF', cb: () => { unequip(run, mon.uid, k); redo(); } }] : []));
    else { const g = scene.add.graphics(); box(g, R.x, y, R.w, 30, 0x141226, 0x3a3658); c.add(g); txt(scene, c, R.cx, y + 15, own ? (run.bag.length ? '+ equip an item' : 'empty') : 'empty', 11, C.dim); if (own && run.bag.length) { const z = scene.add.zone(R.cx, y + 15, R.w, 30); c.add(z); tap(scene, z, R.w, 30, () => pickItem(scene, run, mon, k, redo), { noScale: true }); } }
    y += 34;
  }
  if (own) {
    const bw = (R.w - 8) / 2, by = s.y + s.h - 18;
    btn(scene, c, R.x + bw / 2, by, bw, 32, `SWEETROOT ×${run.roots}`, () => { if (useRoot(run, mon.uid)) { G.audio.sfx('levelup'); redo(); } }, { size: 12, fill: 0x3a2a20, border: 0xff9a6a }).setDisabled(run.roots <= 0);
    btn(scene, c, R.x + bw * 1.5 + 8, by, bw, 32, `RELEASE +${monValue(mon)}g`, () => confirm(scene, `Release ${monName(mon)}?`, `It returns to the wild. You gain ${monValue(mon)} gold and keep its items.`, () => { release(run, mon.uid); G.audio.sfx('coin'); s.close(); if (o.onChange) o.onChange(); }), { size: 12, fill: 0x3a2040, border: 0xff5c7a }).setDisabled(run.party.length <= 1);
  }
  return s;
}
export function confirm(scene, title, body, yes, o = {}) {
  const s = sheet(scene, title, { h: 150, modal: true });
  txt(scene, s.c, s.x + 4, s.y + 4, body, 12, C.text, 0, 0, { wrap: s.w - 8 });
  const bw = (s.w - 8) / 2;
  btn(scene, s.c, s.x + bw / 2, s.y + s.h - 18, bw, 32, o.no || 'CANCEL', () => s.close(), {});
  btn(scene, s.c, s.x + bw * 1.5 + 8, s.y + s.h - 18, bw, 32, o.yes || 'YES', () => { s.close(); yes(); }, { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
export function pickItem(scene, run, mon, slot, done) {
  const s = sheet(scene, 'Choose an item', { w: 420 }), sc = scroller(scene, s.c, s.x, s.y, s.w, s.h);
  if (!run.bag.length) txt(scene, s.c, s.cx, s.y + 40, 'Your bag is empty.', 12, C.dim);
  run.bag.slice().sort((a, b) => b.rar - a.rar || b.ilvl - a.ilvl).forEach(it => sc.add(itemRow(scene, null, 0, 0, s.w, it, () => itemCard(scene, it, [{ label: 'EQUIP', fill: 0x2a4a30, border: 0xa7f070, cb: () => { equip(run, mon.uid, it.uid, slot); G.audio.sfx('pick'); s.close(); done(); } }])), 34));
  sc.done(); return s;
}
export function pickMon(scene, run, title, filter, cb, o = {}) {
  const list = run.party.filter(filter || (() => true)), per = list.length > 5 ? 9 : 5, rows = Math.max(1, Math.ceil(list.length / per)), s = sheet(scene, title, { w: per > 5 ? WIDE : CARD, h: 110 + rows * 62 });
  if (o.note) txt(scene, s.c, s.x + 4, s.y + 2, o.note, 11, C.dim, 0, 0, { wrap: s.w - 8 });
  if (!list.length) txt(scene, s.c, s.cx, s.y + 60, 'No creature qualifies.', 12, C.dim);
  list.forEach((m, i) => { const t = monTile(scene, s.c, s.x + 30 + (i % per) * 64, s.y + 60 + Math.floor(i / per) * 62, m, 54); tap(scene, t, 54, 54, () => { s.close(); cb(m); }); });
  return s;
}

// Party and bag. Left: who is fielded, who waits, which traits are awake. Right: the bag.
export function partyScreen(scene, run, o = {}) {
  const s = sheet(scene, 'PARTY', { w: WIDE, h: 330, onClose: o.onClose }), c = s.c, L = s.L, R = s.R, redo = () => { s.close(); if (o.onChange) o.onChange(); partyScreen(scene, run, o); };
  const F = fielded(run), Bn = benched(run), tr = traitsOf(run), per = 8, pitch = L.w / per, size = Math.min(36, pitch - 3);
  txt(scene, c, s.x + s.w - 34, s.y - 16, run.rank >= TUNE.maxRank ? `Level ${run.rank} (max)` : `Level ${run.rank} · ${run.xp}/${TUNE.rankNeed[run.rank]} XP`, 11, C.cyan, 1, 0.5);
  let y = s.y + 4;
  const tiles = (list, y0) => { list.forEach((m, i) => { const t = monTile(scene, c, L.x + pitch / 2 + (i % per) * pitch, y0 + size / 2 + Math.floor(i / per) * (size + 3), m, size); tap(scene, t, size, size, () => monCard(scene, m, { run, onChange: () => { s.close(); if (o.onChange) o.onChange(); partyScreen(scene, run, o); } })); }); return Math.max(1, Math.ceil(list.length / per)) * (size + 3); };
  txt(scene, c, L.x, y, `ON THE BOARD ${F.length}/${teamCap(run)}  (level ${run.rank} fields ${teamCap(run)})`, 10, C.dim, 0, 0.5); y += 8; y += tiles(F, y) + 8;
  txt(scene, c, L.x, y, `BENCH ${Bn.length}/${benchCap(run)}`, 10, C.dim, 0, 0.5); y += 8; y += tiles(Bn, y) + 10;
  // traits: awake first, then the ones one creature short
  const list = Object.entries(tr).sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count).slice(0, 10), cwid = (L.w - 12) / 5;
  list.forEach(([t, v], i) => { const n = TRAITS[t].n, ch = traitChip(scene, c, L.x + (i % 5) * (cwid + 3), y + 8 + Math.floor(i / 5) * 21, t, v.count, v.tier, { w: cwid, label: `${v.count}/${n[Math.min(n.length - 1, v.tier + 1)]}` }); const z = scene.add.zone(cwid / 2, 0, cwid, 18); ch.add(z); tap(scene, z, cwid, 18, () => traitCard(scene, t, v.count), { noScale: true }); });
  y += Math.max(1, Math.ceil(list.length / 5)) * 21 + 8;
  let cxp = L.x + 10; for (const ch of CHARMS) { c.add(scene.add.image(cxp, y + 8, 'atlas', ch.icon).setScale(1.5)); txt(scene, c, cxp + 10, y + 8, '×' + run.charms[ch.id], 11, C.text, 0, 0.5); cxp += 48; }
  c.add(scene.add.image(cxp, y + 8, 'atlas', 'sweetroot').setScale(1.5)); txt(scene, c, cxp + 10, y + 8, '×' + run.roots, 11, C.text, 0, 0.5);
  y += 24;
  run.relics.slice(0, 12).forEach((id, i) => { const Rl = RELICS[id], ic = scene.add.image(L.x + 12 + i * 24, y + 10, 'atlas', Rl.icon).setScale(2).setTint(Rl.tint || 0xffcd75); c.add(ic); tap(scene, ic, 22, 22, () => relicCard(scene, id), { base: 2 }); });
  // the bag
  txt(scene, c, R.x, s.y + 8, `BAG ${run.bag.length}`, 11, C.dim, 0, 0.5);
  btn(scene, c, R.x + R.w - 54, s.y + 8, 108, 22, 'EQUIP BEST', () => { autoEquip(run); G.audio.sfx('pick'); redo(); }, { size: 11 });
  const sc = scroller(scene, c, R.x, s.y + 26, R.w, s.h - 28);
  if (!run.bag.length) sc.add(txt(scene, null, R.w / 2, 24, 'Nothing spare. Loot drops from battles and chests.', 11, C.dim, 0.5, 0.5, { wrap: R.w - 20 }), 50);
  run.bag.slice().sort((a, b) => b.rar - a.rar || b.ilvl - a.ilvl).forEach(it => sc.add(itemRow(scene, null, 0, 0, R.w, it, () => itemCard(scene, it, [
    { label: 'EQUIP ON…', fill: 0x2a4a30, border: 0xa7f070, cb: () => pickMon(scene, run, 'Who holds it?', null, m => { equip(run, m.uid, it.uid, null); G.audio.sfx('pick'); redo(); }) },
    { label: `SELL +${sellValue(it)}g`, fill: 0x3a2040, border: 0xff5c7a, sfx: 'coin', cb: () => { sellItem(run, it.uid); redo(); } },
  ])), 34));
  sc.done(); return s;
}
export { toast, hexs, img, POWERS };
