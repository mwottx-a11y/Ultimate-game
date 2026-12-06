// Panels shared by the overworld and the battle screen: creature card, item card, party and bag, pickers.
import Phaser from 'phaser';
import { G, C, txt, img, box, panel, btn, tap, modal, scroller, monTile, monName, traitChip, hexs, toast } from './kit.js';
import { ELEM, CLASS, RARITY_NAME, RARITY_CSS, TRAITS } from '../data/core.js';
import { getSpecies, abilityText } from '../data/species.js';
import { RARITIES, BASE, POWERS, itemLines, sellValue, CHARMS } from '../data/items.js';
import { QUIRKS, RELICS } from '../data/relics.js';
import { monStats, abScale, monTraits } from '../sim/battle.js';
import { teamCap, benchCap, fielded, benched, equip, unequip, sellItem, release, monValue, useRoot, autoEquip, xpNeed, traitsOf } from '../sim/run.js';

// A titled sheet over everything. Returns { c, x, y, w, h, close }: fill c inside the given box.
export function sheet(scene, title, o = {}) {
  const m = scene.m, w = Math.min(344, m.UW - 12), h = o.h || Math.min(m.UH - m.top - m.bot - 24, 560), x = m.cx - w / 2, y = m.top + (m.UH - m.top - m.bot - h) / 2;
  const c = modal(scene, { tapOut: o.modal ? null : () => close() });
  const pg = panel(scene, c, m.cx, y + h / 2, w, h, C.panel, o.border ?? C.hi); pg.setInteractive(new Phaser.Geom.Rectangle(x, y, w, h), Phaser.Geom.Rectangle.Contains);
  txt(scene, c, x + 12, y + 16, title, 16, o.color || C.gold, 0, 0.5, { bold: true });
  function close() { c.close(); if (o.onClose) o.onClose(); }
  if (!o.modal) btn(scene, c, x + w - 20, y + 16, 26, 22, '', close, { icon: 'x', iconScale: 1.5, fill: 0x3a2040, border: 0xff5c7a });
  return { c, x: x + 10, y: y + 34, w: w - 20, h: h - 44, close, cx: m.cx };
}

export function itemRow(scene, parent, x, y, w, it, cb, o = {}) {
  const R = RARITIES[it.rar], c = scene.add.container(x, y), g = scene.add.graphics();
  box(g, 0, 0, w, 30, 0x1c1a34, o.sel ? 0xffffff : R.c, 1); c.add(g);
  c.add(scene.add.image(15, 15, 'atlas', BASE[it.base].icon).setScale(2).setTint(R.c));
  c.add(txt(scene, null, 30, 9, it.name, 12, R.css, 0, 0.5, { bold: true }));
  c.add(txt(scene, null, 30, 21, itemLines(it).slice(0, 2).join(' · ').slice(0, 46), 9, C.dim, 0, 0.5));
  if (o.right) c.add(txt(scene, null, w - 6, 15, o.right, 11, C.gold, 1, 0.5));
  if (parent) parent.add(c);
  if (cb) { const z = scene.add.zone(w / 2, 15, w, 30); c.add(z); tap(scene, z, w, 30, cb, { noScale: true }); }
  return c;
}
export function itemCard(scene, it, actions = []) {
  const R = RARITIES[it.rar], lines = itemLines(it), s = sheet(scene, it.name, { h: 150 + lines.length * 16 + (actions.length ? 44 : 0), color: R.css, border: R.c });
  s.c.add(scene.add.image(s.x + 18, s.y + 18, 'atlas', BASE[it.base].icon).setScale(4).setTint(R.c));
  txt(scene, s.c, s.x + 44, s.y + 10, `${R.name} ${BASE[it.base].name}`, 12, R.css, 0, 0.5);
  txt(scene, s.c, s.x + 44, s.y + 26, `Item level ${it.ilvl}`, 10, C.dim, 0, 0.5);
  lines.forEach((l, i) => txt(scene, s.c, s.x + 4, s.y + 52 + i * 16, l, 12, l[0] === '★' ? C.gold : i === 0 ? C.text : C.cyan, 0, 0, { wrap: s.w - 8 }));
  const bw = (s.w - (actions.length - 1) * 8) / Math.max(1, actions.length);
  actions.forEach((a, i) => btn(scene, s.c, s.x + bw / 2 + i * (bw + 8), s.y + s.h - 18, bw, 32, a.label, () => { s.close(); a.cb(); }, { fill: a.fill, border: a.border, size: 13, sfx: a.sfx }));
  return s;
}
export function relicCard(scene, id) { const R = RELICS[id], s = sheet(scene, R.name, { h: 130 }); s.c.add(scene.add.image(s.x + 18, s.y + 20, 'atlas', R.icon).setScale(4).setTint(R.tint || 0xffcd75)); txt(scene, s.c, s.x + 44, s.y + 6, R.d, 12, C.text, 0, 0, { wrap: s.w - 50 }); return s; }
export function traitCard(scene, trait, count) {
  const D = ELEM[trait] || CLASS[trait], Tt = TRAITS[trait], s = sheet(scene, D.name, { h: 110 + Tt.n.length * 34, color: D.css, border: D.c });
  s.c.add(scene.add.image(s.x + 14, s.y + 12, 'atlas', D.icon).setScale(3).setTint(D.c));
  txt(scene, s.c, s.x + 34, s.y + 12, `${count} fielded (distinct species)`, 11, C.dim, 0, 0.5);
  Tt.n.forEach((n, i) => { const on = count >= n; txt(scene, s.c, s.x + 4, s.y + 34 + i * 34, `(${n})`, 13, on ? D.css : C.dim, 0, 0, { bold: true }); txt(scene, s.c, s.x + 34, s.y + 34 + i * 34, Tt.d(Tt.v[i], i), 11, on ? C.text : C.dim, 0, 0, { wrap: s.w - 40 }); });
  if (ELEM[trait]) { const prey = Object.keys(ELEM).filter(e => { const i = Object.keys(ELEM).indexOf(trait), j = Object.keys(ELEM).indexOf(e), d = (j - i + 7) % 7; return d === 1 || d === 3; }); txt(scene, s.c, s.x + 4, s.y + s.h - 20, 'Strong against: ' + prey.map(e => ELEM[e].name).join(', '), 11, C.green, 0, 0.5); }
  return s;
}

// The creature card. o: { run (set when it is yours: enables gear and actions), onChange }
export function monCard(scene, mon, o = {}) {
  const sp = getSpecies(mon.sp), st = monStats(mon), run = o.run, own = run && run.party.includes(mon), s = sheet(scene, monName(mon), { h: own ? 520 : 440, color: RARITY_CSS[sp.cost], border: ELEM[sp.elem].c });
  const c = s.c, redo = () => { s.close(); if (o.onChange) o.onChange(); monCard(scene, mon, o); };
  monTile(scene, c, s.x + 34, s.y + 34, mon, 64);
  txt(scene, c, s.x + 76, s.y + 8, `Level ${mon.lvl} · ${RARITY_NAME[sp.cost]}${sp.anomaly ? ' · Anomaly' : ''}`, 11, C.dim, 0, 0.5);
  if (own) { const g = scene.add.graphics(); g.fillStyle(0x0d0b1a); g.fillRect(s.x + 76, s.y + 18, 120, 5); g.fillStyle(0x73eff6); g.fillRect(s.x + 77, s.y + 19, 118 * Math.min(1, mon.xp / xpNeed(mon)), 3); c.add(g); }
  monTraits(mon).forEach((t, i) => traitChip(scene, c, s.x + 76 + i * 78, s.y + 40, t, 0, 0, { w: 74, label: (ELEM[t] || CLASS[t]).name }));
  const rows = [['Health', st.hp], ['Attack', Math.round(st.ad)], ['Speed', st.as.toFixed(2)], ['Range', st.range], ['Armor', Math.round(st.armor)], ['Ward', Math.round(st.ward)], ['Power', '+' + Math.round(st.ap)], ['Crit', Math.round(st.crit) + '%']];
  rows.forEach(([k, v], i) => { const x = s.x + 4 + (i % 4) * (s.w / 4), y = s.y + 80 + Math.floor(i / 4) * 30; txt(scene, c, x, y, k, 9, C.dim, 0, 0.5); txt(scene, c, x, y + 12, String(v), 13, C.text, 0, 0.5, { bold: true }); });
  let y = s.y + 142;
  const ab = sp.ab, g2 = scene.add.graphics(); box(g2, s.x, y, s.w, 70, 0x16142c, ELEM[sp.elem].c); c.add(g2);
  txt(scene, c, s.x + 8, y + 12, ab.name, 13, ELEM[sp.elem].css, 0, 0.5, { bold: true }); txt(scene, c, s.x + s.w - 8, y + 12, `Mana ${st.mana}`, 10, '#6fb6ff', 1, 0.5);
  const phys = ['strike', 'leap', 'volley', 'execute'].includes(ab.t);
  txt(scene, c, s.x + 8, y + 24, abilityText(ab, phys ? 1 : abScale(mon) * (1 + st.ap / 100) * (1 + st.abPct / 100)), 11, C.text, 0, 0, { wrap: s.w - 16 });
  y += 78;
  for (const q of mon.quirks || []) { const Q = QUIRKS[q]; if (!Q) continue; txt(scene, c, s.x + 4, y, Q.name, 11, Q.rare ? C.gold : C.pink, 0, 0, { bold: true }); txt(scene, c, s.x + 86, y, Q.d, 10, C.text, 0, 0, { wrap: s.w - 90 }); y += 26; }
  y = Math.max(y, s.y + 276);
  txt(scene, c, s.x + 4, y, own ? 'HELD ITEMS (tap to change)' : 'HELD ITEMS', 10, C.dim, 0, 0.5); y += 10;
  for (let k = 0; k < 2; k++) {
    const it = (mon.gear || [])[k];
    if (it) itemRow(scene, c, s.x, y, s.w, it, () => itemCard(scene, it, own ? [{ label: 'SWAP', cb: () => pickItem(scene, run, mon, k, redo) }, { label: 'TAKE OFF', cb: () => { unequip(run, mon.uid, k); redo(); } }] : []));
    else { const g = scene.add.graphics(); box(g, s.x, y, s.w, 30, 0x141226, 0x3a3658); c.add(g); txt(scene, c, s.cx, y + 15, own ? (run.bag.length ? '+ equip an item' : 'empty') : 'empty', 11, C.dim); if (own && run.bag.length) { const z = scene.add.zone(s.cx, y + 15, s.w, 30); c.add(z); tap(scene, z, s.w, 30, () => pickItem(scene, run, mon, k, redo), { noScale: true }); } }
    y += 34;
  }
  if (own) {
    const bw = (s.w - 8) / 2, by = s.y + s.h - 18;
    btn(scene, c, s.x + bw / 2, by, bw, 32, `SWEETROOT ×${run.roots}`, () => { if (useRoot(run, mon.uid)) { G.audio.sfx('levelup'); redo(); } }, { size: 12, fill: 0x3a2a20, border: 0xff9a6a }).setDisabled(run.roots <= 0);
    btn(scene, c, s.x + bw * 1.5 + 8, by, bw, 32, `RELEASE +${monValue(mon)}g`, () => confirm(scene, `Release ${monName(mon)}?`, `It returns to the wild. You gain ${monValue(mon)} gold and keep its items.`, () => { release(run, mon.uid); G.audio.sfx('coin'); s.close(); if (o.onChange) o.onChange(); }), { size: 12, fill: 0x3a2040, border: 0xff5c7a }).setDisabled(run.party.length <= 1);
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
  const s = sheet(scene, 'Choose an item'), sc = scroller(scene, s.c, s.x, s.y, s.w, s.h);
  if (!run.bag.length) txt(scene, s.c, s.cx, s.y + 40, 'Your bag is empty.', 12, C.dim);
  run.bag.slice().sort((a, b) => b.rar - a.rar || b.ilvl - a.ilvl).forEach(it => sc.add(itemRow(scene, null, 0, 0, s.w, it, () => itemCard(scene, it, [{ label: 'EQUIP', fill: 0x2a4a30, border: 0xa7f070, cb: () => { equip(run, mon.uid, it.uid, slot); G.audio.sfx('pick'); s.close(); done(); } }])), 34));
  sc.done(); return s;
}
export function pickMon(scene, run, title, filter, cb, o = {}) {
  const list = run.party.filter(filter || (() => true)), s = sheet(scene, title, { h: 140 + Math.ceil(list.length / 5) * 62 });
  if (o.note) txt(scene, s.c, s.x + 4, s.y + 2, o.note, 11, C.dim, 0, 0, { wrap: s.w - 8 });
  if (!list.length) txt(scene, s.c, s.cx, s.y + 60, 'No creature qualifies.', 12, C.dim);
  list.forEach((m, i) => { const t = monTile(scene, s.c, s.x + 30 + (i % 5) * 64, s.y + 60 + Math.floor(i / 5) * 62, m, 54); tap(scene, t, 54, 54, () => { s.close(); cb(m); }); });
  return s;
}

// Party and bag. o: { onChange, noField: hide the field/bench split (no drag here: placement happens on the board) }
export function partyScreen(scene, run, o = {}) {
  const s = sheet(scene, 'PARTY', { onClose: o.onClose }), c = s.c, redo = () => { s.close(); if (o.onChange) o.onChange(); partyScreen(scene, run, o); };
  const F = fielded(run), Bn = benched(run), tr = traitsOf(run);
  txt(scene, c, s.x + s.w - 34, s.y - 18, `Rank ${run.rank}`, 11, C.cyan, 1, 0.5);
  let y = s.y + 4;
  txt(scene, c, s.x, y, `TEAM ${F.length}/${teamCap(run)}`, 11, C.dim, 0, 0.5); y += 8;
  const tiles = (list, y0) => { list.forEach((m, i) => { const t = monTile(scene, c, s.x + 22 + (i % 7) * 46.5, y0 + 22 + Math.floor(i / 7) * 48, m, 42); tap(scene, t, 42, 42, () => monCard(scene, m, { run, onChange: () => { s.close(); if (o.onChange) o.onChange(); partyScreen(scene, run, o); } })); }); return Math.max(1, Math.ceil(list.length / 7)) * 48; };
  y += tiles(F, y) + 6;
  txt(scene, c, s.x, y, `BENCH ${Bn.length}/${benchCap(run)}`, 11, C.dim, 0, 0.5); y += 8;
  y += tiles(Bn, y) + 4;
  // active traits
  let tx = s.x; Object.entries(tr).sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count).slice(0, 6).forEach(([t, v]) => { const ch = traitChip(scene, c, tx, y + 8, t, v.count, v.tier, { w: 50, label: `${v.count}/${TRAITS[t].n[Math.min(TRAITS[t].n.length - 1, v.tier + 1)]}` }); const z = scene.add.zone(25, 0, 50, 18); ch.add(z); tap(scene, z, 50, 18, () => traitCard(scene, t, v.count), { noScale: true }); tx += 54; });
  y += 26;
  // consumables and relics
  let cxp = s.x + 10; for (const ch of CHARMS) { c.add(scene.add.image(cxp, y + 8, 'atlas', ch.icon).setScale(1.5)); txt(scene, c, cxp + 10, y + 8, '×' + run.charms[ch.id], 11, C.text, 0, 0.5); cxp += 48; }
  c.add(scene.add.image(cxp, y + 8, 'atlas', 'sweetroot').setScale(1.5)); txt(scene, c, cxp + 10, y + 8, '×' + run.roots, 11, C.text, 0, 0.5);
  y += 22;
  if (run.relics.length) { run.relics.forEach((id, i) => { const R = RELICS[id], ic = scene.add.image(s.x + 12 + i * 24, y + 10, 'atlas', R.icon).setScale(2).setTint(R.tint || 0xffcd75); c.add(ic); tap(scene, ic, 22, 22, () => relicCard(scene, id), { base: 2 }); }); y += 26; }
  txt(scene, c, s.x, y + 8, `BAG ${run.bag.length}`, 11, C.dim, 0, 0.5);
  btn(scene, c, s.x + s.w - 54, y + 8, 108, 22, 'EQUIP BEST', () => { autoEquip(run); G.audio.sfx('pick'); redo(); }, { size: 11 });
  y += 24;
  const sc = scroller(scene, c, s.x, y, s.w, s.y + s.h - y);
  if (!run.bag.length) sc.add(txt(scene, null, s.w / 2, 20, 'Nothing spare. Loot drops from battles and chests.', 11, C.dim), 40);
  run.bag.slice().sort((a, b) => b.rar - a.rar || b.ilvl - a.ilvl).forEach(it => sc.add(itemRow(scene, null, 0, 0, s.w, it, () => itemCard(scene, it, [
    { label: 'EQUIP ON…', fill: 0x2a4a30, border: 0xa7f070, cb: () => pickMon(scene, run, 'Who holds it?', null, m => { equip(run, m.uid, it.uid, null); G.audio.sfx('pick'); redo(); }) },
    { label: `SELL +${sellValue(it)}g`, fill: 0x3a2040, border: 0xff5c7a, sfx: 'coin', cb: () => { sellItem(run, it.uid); redo(); } },
  ])), 34));
  sc.done(); return s;
}
export { toast, hexs, img };
