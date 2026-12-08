// Panels shared by the overworld and the battle screen: creature card, item card, party and bag, pickers.
// Everything is laid out for a wide, short screen: big sheets are two columns side by side.
import Phaser from 'phaser';
import { G, C, txt, img, box, panel, btn, tap, modal, scroller, monTile, monName, traitChip, hexs, toast } from './kit.js';
import { ELEM, CLASS, TRAIT, TRAITS, RARITY_NAME, RARITY_CSS, FERAL, MAX_TRAITS, traitKind, preyOf, predatorsOf } from '../data/core.js';
import { getSpecies, abilityText } from '../data/species.js';
import { RARITIES, POWERS, itemLines, sellValue, CHARMS, JOBS, itemJob, itemFit, suits, GEAR, PARTS, PART_IDS, makeMade, isPart, fuse, itemBrief, itemIcons, itemKind, itemArt } from '../data/items.js';
import { QUIRKS, RELICS } from '../data/relics.js';
import { monStats, abScale, monTraits, foeExtra } from '../sim/battle.js';
import { teamCap, benchCap, fielded, benched, equip, unequip, sellItem, release, monValue, autoEquip, traitsOf, combine, fuseOn, takeChoice, TUNE } from '../sim/run.js';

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

// The chance of each rarity, as one coloured line. o: { center (x is the middle), w (wrap width) }
export function oddsRow(scene, parent, x, y, odds, o = {}) {
  const c = scene.add.container(0, y), size = o.size || 10; let ox = 0, oy = 0; if (parent) parent.add(c);
  odds.forEach((p, i) => { if (!p) return; const t = txt(scene, c, ox, oy, `${RARITY_NAME[i + 1]} ${p}%`, size, RARITY_CSS[i + 1], 0, 0.5, { bold: !!o.bold }); if (o.w && ox + t.width > o.w) { ox = 0; oy += size + 4; t.setPosition(ox, oy); } ox += t.width + 10; });
  c.x = o.center ? x - (ox - 10) / 2 : x; return c;
}
// An item's picture. A forged item has one of its own, made of its two components; without it, it shows the two.
export function itemGlyph(scene, parent, x, y, it, scale = 2) {
  const R = RARITIES[it.rar], ic = itemIcons(it), art = itemArt(it);
  if (art && G.atlas.frames[art]) return parent.add(img(scene, null, x, y, art, scale * 1.12));
  if (ic.length === 1) return parent.add(img(scene, null, x, y, ic[0], scale, R.c));
  parent.add(img(scene, null, x - 2.2 * scale, y - 1.6 * scale, ic[0], scale * 0.72, R.c)); parent.add(img(scene, null, x + 2.2 * scale, y + 1.6 * scale, ic[1], scale * 0.72, R.c));
}
export function itemRow(scene, parent, x, y, w, it, cb, o = {}) {
  const R = RARITIES[it.rar], c = scene.add.container(x, y), g = scene.add.graphics();
  box(g, 0, 0, w, 30, 0x1c1a34, o.sel ? 0xffffff : R.c, 1); c.add(g);
  itemGlyph(scene, c, 15, 15, it, 2);
  c.add(txt(scene, null, 30, 9, it.name.slice(0, Math.floor((w - 60) / 6.4)), 12, R.css, 0, 0.5, { bold: true }));
  c.add(txt(scene, null, 30, 21, itemBrief(it).slice(0, Math.floor((w - 36) / 4.9)), 9, C.dim, 0, 0.5));
  if (o.right) c.add(txt(scene, null, w - 6, 9, o.right, 11, o.rightColor || C.gold, 1, 0.5));
  if (parent) parent.add(c);
  if (cb) { const z = scene.add.zone(w / 2, 15, w, 30); c.add(z); tap(scene, z, w, 30, cb, { noScale: true }); }
  return c;
}
export function itemCard(scene, it, actions = []) {
  const R = RARITIES[it.rar], lines = itemLines(it), J = JOBS[itemJob(it)], s = sheet(scene, it.name, { h: 110 + lines.length * 17 + (actions.length ? 44 : 0) + (isPart(it) ? 26 : 0), color: R.css, border: R.c });
  itemGlyph(scene, s.c, s.x + 18, s.y + 18, it, 4);
  txt(scene, s.c, s.x + 44, s.y + 10, itemKind(it), 12, R.css, 0, 0.5);
  txt(scene, s.c, s.x + 44, s.y + 26, (it.kind ? '' : `Item level ${it.ilvl} · `) + (J ? `suits ${J.name}: ${J.who}` : it.kind === 'made' ? 'suits anyone, three traits or not' : 'suits anyone'), 10, C.dim, 0, 0.5);
  if (it.kind) btn(scene, s.c, s.x + s.w - 76, s.y - 16, 76, 22, 'RECIPES', () => recipeSheet(scene, it.kind === 'part' ? it.part : it.parts[0]), { size: 10 });
  if (isPart(it)) txt(scene, s.c, s.x + 4, s.y + s.h - (actions.length ? 62 : 18), it.part === 'sigil' ? 'Hand it to a creature holding a component and the two are forged, for good.' : 'Any two components forge a finished item, for good. A creature never holds two loose ones: the second forges with the first.', 9, C.dim, 0, 0.5, { wrap: s.w - 8 });
  let y = s.y + 46; lines.forEach((l, i) => { const t = txt(scene, s.c, s.x + 4, y, l, 12, l[0] === '★' ? C.gold : i === 0 ? C.text : C.cyan, 0, 0, { wrap: s.w - 8 }); y += Math.max(17, t.height + 3); });
  const bw = (s.w - (actions.length - 1) * 8) / Math.max(1, actions.length);
  actions.forEach((a, i) => btn(scene, s.c, s.x + bw / 2 + i * (bw + 8), s.y + s.h - 18, bw, 32, a.label, () => { s.close(); a.cb(); }, { fill: a.fill, border: a.border, size: 13, sfx: a.sfx }));
  return s;
}
export function relicCard(scene, id) { const R = RELICS[id], s = sheet(scene, R.name, { h: 130 }); s.c.add(img(scene, null, s.x + 18, s.y + 20, R.icon, 4, R.tint || 0xffcd75)); txt(scene, s.c, s.x + 44, s.y + 6, R.d, 12, C.text, 0, 0, { wrap: s.w - 50 }); return s; }
export function traitCard(scene, trait, count) {
  const run = G.run, mine = run ? run.party.filter(m => monTraits(m).includes(trait)).sort((a, b) => !!b.slot - !!a.slot).slice(0, 10) : [];
  const D = TRAIT[trait], Tt = TRAITS[trait], el = !!ELEM[trait], s = sheet(scene, D.name, { w: 440, h: 96 + Tt.n.length * 36 + (el ? 34 : 0) + (mine.length ? 52 : 0), color: D.css, border: D.c });
  s.c.add(img(scene, null, s.x + 14, s.y + 12, D.icon, 3, D.c));
  txt(scene, s.c, s.x + 34, s.y + (D.role ? 6 : 12), `${traitKind(trait)} · ${count} fielded (twins count once)`, 11, C.dim, 0, 0.5);
  if (D.role) txt(scene, s.c, s.x + 34, s.y + 20, D.role, 10, C.text, 0, 0.5);
  if (mine.length) { const y = s.y + s.h - 26 - (el ? 34 : 0); txt(scene, s.c, s.x + 4, y - 24, 'YOURS WITH IT (dim: on the bench)', 9, C.dim, 0, 0.5); mine.forEach((m, i) => { const t = monTile(scene, s.c, s.x + 20 + i * 40, y, m, 34); if (!m.slot) t.setAlpha(0.45); }); }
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

// The creature card. o: { run (set when it is yours: enables gear and actions), onChange, foe (the land's trim, when it is one of theirs) }
export function monCard(scene, mon, o = {}) {
  const sp = getSpecies(mon.sp), st = monStats(mon, o.foe ? foeExtra(o.foe, mon.boss) : null), run = o.run, own = run && run.party.includes(mon), s = sheet(scene, monName(mon), { w: WIDE, h: own ? 304 : 268, color: RARITY_CSS[sp.cost], border: ELEM[sp.elem].c });
  const c = s.c, L = s.L, R = s.R, redo = () => { s.close(); if (o.onChange) o.onChange(); monCard(scene, mon, o); }, tr = monTraits(mon), team = run ? traitsOf(run) : null;
  // left: who it is
  monTile(scene, c, L.x + 34, s.y + 34, mon, 64);
  txt(scene, c, L.x + 76, s.y + 8, `${RARITY_NAME[sp.cost]}${sp.anomaly ? ' anomaly' : ''} · ${['', 'one star', 'two stars', 'three stars'][mon.star]}`, 11, C.dim, 0, 0.5);
  txt(scene, c, L.x + 76, s.y + 22, mon.star >= 3 ? 'Three stars: as strong as it gets.' : own ? `Three of a kind gain a star (${run.party.filter(p => p.sp === mon.sp && p.star === mon.star).length}/3).` : 'Three of a kind gain a star.', 9, mon.star >= 3 ? C.gold : C.dim, 0, 0.5);
  // three chips to a row: a creature holding crests has a fourth trait, or a fifth, and those take a second row in place of the hint
  const count = t => (team && team[t] ? team[t].count : 0), more = tr.length > 3;
  traitRow(scene, c, L.x + 76, s.y + (more ? 37 : 42), tr.slice(0, 3), { w: 66, count, noFeral: more }); if (more) traitRow(scene, c, L.x + 76, s.y + 56, tr.slice(3), { w: 66, count, noFeral: true });
  txt(scene, c, L.x + 76, s.y + (more ? 71 : 58), CLASS[sp.cls].role, 9, CLASS[sp.cls].css, 0, 0.5);
  if (!more) txt(scene, c, L.x + 76, s.y + 69, tr.length === 1 ? `Feral ${CLASS[sp.cls].name}: one trait, and it fights harder alone.` : tr.length >= MAX_TRAITS ? 'Three traits. A crest still adds another.' : 'Two traits. A crest adds another.', 9, C.dim, 0, 0.5);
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
  if (own && GEAR.forge) btn(scene, c, R.x + R.w - 38, y - 12, 76, 20, 'RECIPES', () => recipeSheet(scene, (mon.gear.find(isPart) || {}).part || 'fang'), { size: 10 });
  for (let k = 0; k < 2; k++) {
    const it = (mon.gear || [])[k];
    if (it) itemRow(scene, c, R.x, y, R.w, it, () => itemCard(scene, it, own ? [{ label: 'SWAP', cb: () => pickItem(scene, run, mon, k, redo) }, { label: 'TAKE OFF', cb: () => { unequip(run, mon.uid, k); redo(); } }] : []));
    else { const g = scene.add.graphics(); box(g, R.x, y, R.w, 30, 0x141226, 0x3a3658); c.add(g); txt(scene, c, R.cx, y + 15, own ? (run.bag.length ? (mon.gear.some(isPart) && run.bag.some(isPart) ? '+ add a component to forge' : '+ equip an item') : 'empty') : 'empty', 11, C.dim); if (own && run.bag.length) { const z = scene.add.zone(R.cx, y + 15, R.w, 30); c.add(z); tap(scene, z, R.w, 30, () => pickItem(scene, run, mon, k, redo), { noScale: true }); } }
    y += 34;
  }
  if (own) {
    const bw = R.w * 0.6, by = s.y + s.h - 18;
    btn(scene, c, R.x + R.w - bw / 2, by, bw, 32, `RELEASE +${monValue(mon)}g`, () => confirm(scene, `Release ${monName(mon)}?`, `It returns to the wild. You gain ${monValue(mon)} gold and keep its items.`, () => { release(run, mon.uid); G.audio.sfx('coin'); s.close(); if (o.onChange) o.onChange(); }), { size: 12, fill: 0x3a2040, border: 0xff5c7a }).setDisabled(run.party.length <= 1);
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
  const cls = getSpecies(mon.sp).cls;
  // what a component would become in this creature's paws is worth more than what it is, so that is how the list is ordered
  const would = it => { const lone = fuseOn(mon, it); return lone ? fuse(lone, it) : it; };
  run.bag.slice().sort((a, b) => itemFit(would(b), cls) - itemFit(would(a), cls)).forEach(it => { const lone = fuseOn(mon, it), w = would(it);
    sc.add(itemRow(scene, null, 0, 0, s.w, it, () => itemCard(scene, it, [{ label: lone ? `FORGE ${w.name.toUpperCase()}` : 'EQUIP', fill: 0x2a4a30, border: 0xa7f070, cb: () => hand(scene, run, mon, it, slot, () => { s.close(); done(); }) }]), { right: lone ? `forges ${w.name}` : suits(it, cls) ? 'suits it' : '', rightColor: lone && !suits(w, cls) ? C.dim : C.gold }), 34); });
  sc.done(); return s;
}
// Put an item in a creature's paws. If that would forge two components, show what they make and ask first: it cannot be undone.
export function hand(scene, run, mon, it, slot, done) {
  const lone = fuseOn(mon, it), go = () => { equip(run, mon.uid, it.uid, slot); G.audio.sfx(lone ? 'fuse' : 'pick'); done(); };
  if (lone) forgeConfirm(scene, lone, it, go, `${monName(mon)} holds a ${lone.name}.`); else go();
}
export function forgeConfirm(scene, a, b, yes, lead = '') {
  const it = fuse(a, b), R = RARITIES[it.rar], lines = itemLines(it), s = sheet(scene, `Forge ${it.name}?`, { h: 138 + lines.length * 17, modal: true, color: R.css, border: R.c });
  itemGlyph(scene, s.c, s.x + 18, s.y + 16, it, 4);
  txt(scene, s.c, s.x + 44, s.y + 8, `${lead ? lead + ' ' : ''}${a.name} and ${b.name} become ${it.name}.`, 11, C.text, 0, 0, { wrap: s.w - 50 });
  let y = s.y + 42; lines.forEach(l => { const t = txt(scene, s.c, s.x + 4, y, l, 12, l[0] === '★' ? C.gold : C.cyan, 0, 0, { wrap: s.w - 8 }); y += Math.max(17, t.height + 3); });
  txt(scene, s.c, s.x + 4, y + 8, 'A forged item can change paws, but never comes apart.', 9, C.dim, 0, 0.5);
  const bw = (s.w - 8) / 2;
  btn(scene, s.c, s.x + bw / 2, s.y + s.h - 18, bw, 32, 'NOT YET', () => s.close(), {});
  btn(scene, s.c, s.x + bw * 1.5 + 8, s.y + s.h - 18, bw, 32, 'FORGE', () => { s.close(); yes(); }, { fill: 0x2a4a30, border: 0xa7f070 });
  return s;
}
// Every recipe that uses one component, with the others a tap away.
export function recipeSheet(scene, part = 'fang') {
  const s = sheet(scene, 'RECIPES', { w: WIDE, h: 330 }), c = s.c, tw = s.w / PART_IDS.length;
  PART_IDS.forEach((id, i) => { const P = PARTS[id], on = id === part; btn(scene, c, s.x + tw * (i + 0.5), s.y + 14, tw - 6, 28, P.name, () => { s.close(); recipeSheet(scene, id); }, { size: 11, icon: P.icon, iconScale: 1.5, iconTint: P.rare ? RARITIES[3].c : 0xffffff, fill: on ? 0x3a3470 : undefined, border: on ? 0xffd24d : undefined }); });
  txt(scene, c, s.x + 2, s.y + 40, `${PARTS[part].name} alone: ${Object.keys(PARTS[part].st).length ? itemLines({ kind: 'part', part, st: PARTS[part].st }).join(' · ') : 'nothing'}. Forged with…`, 10, C.dim, 0, 0.5);
  const sc = scroller(scene, c, s.x, s.y + 50, s.w, s.h - 52);
  PART_IDS.forEach(id => { const it = makeMade(part, id), row = scene.add.container(0, 0), R = RARITIES[it.rar], g = scene.add.graphics(); box(g, 0, 0, s.w, 30, 0x1c1a34, 0x3a3658, 1); row.add(g);
    row.add(img(scene, null, 14, 15, PARTS[id].icon, 2, PARTS[id].rare ? RARITIES[3].c : 0xffffff)); row.add(txt(scene, null, 28, 15, PARTS[id].name, 11, C.text, 0, 0.5));
    row.add(txt(scene, null, 70, 15, '→', 12, C.dim, 0, 0.5)); itemGlyph(scene, row, 97, 15, it, 2); row.add(txt(scene, null, 114, 9, it.name, 12, R.css, 0, 0.5, { bold: true }));
    const J = JOBS[itemJob(it)]; row.add(txt(scene, null, s.w - 6, 9, J ? 'for ' + J.name : 'for anyone', 9, C.dim, 1, 0.5));
    row.add(txt(scene, null, 114, 21, itemBrief(it).slice(0, Math.floor((s.w - 122) / 4.9)), 9, C.dim, 0, 0.5));
    const z = scene.add.zone(s.w / 2, 15, s.w, 30); row.add(z); tap(scene, z, s.w, 30, () => itemCard(scene, it), { noScale: true }); sc.add(row, 34); });
  sc.done(); return s;
}
// A chest of components: take one. It waits on the run until one is taken (see openChest), so this can be shown again after a reload.
export function choiceSheet(scene, run, done) {
  const list = run.choice || [], s = sheet(scene, 'CHOOSE A COMPONENT', { w: 420, h: 96 + list.length * 34, modal: true });
  txt(scene, s.c, s.x + 4, s.y + 8, 'Take one. Any two components forge a finished item.', 11, C.dim, 0, 0.5);
  btn(scene, s.c, s.x + s.w - 40, s.y - 16, 76, 22, 'RECIPES', () => recipeSheet(scene, list[0] ? list[0].part : 'fang'), { size: 10 });
  list.forEach((it, i) => itemRow(scene, s.c, s.x, s.y + 22 + i * 34, s.w, it, () => itemCard(scene, it, [{ label: 'TAKE THIS ONE', fill: 0x2a4a30, border: 0xa7f070, sfx: 'pick', cb: () => { takeChoice(run, i); s.close(); if (done) done(); } }]), { right: 'take', rightColor: C.green }));
  return s;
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
  const list = Object.entries(tr).sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count).slice(0, 9), cwid = (L.w - 6) / 3;
  list.forEach(([t, v], i) => { const n = TRAITS[t].n, ch = traitChip(scene, c, L.x + (i % 3) * (cwid + 3), y + 8 + Math.floor(i / 3) * 21, t, v.count, v.tier, { w: cwid, label: `${TRAIT[t].name} ${v.count}/${n[Math.min(n.length - 1, v.tier + 1)]}` }); const z = scene.add.zone(cwid / 2, 0, cwid, 18); ch.add(z); tap(scene, z, cwid, 18, () => traitCard(scene, t, v.count), { noScale: true }); });
  y += Math.max(1, Math.ceil(list.length / 3)) * 21 + 8;
  let cxp = L.x + 10; for (const ch of CHARMS) { c.add(img(scene, null, cxp, y + 8, ch.icon, 1.5)); txt(scene, c, cxp + 10, y + 8, '×' + run.charms[ch.id], 11, C.text, 0, 0.5); cxp += 48; }
  y += 24;
  run.relics.slice(0, 12).forEach((id, i) => { const Rl = RELICS[id], ic = img(scene, null, L.x + 12 + i * 24, y + 10, Rl.icon, 2, Rl.tint || 0xffcd75); c.add(ic); tap(scene, ic, 22, 22, () => relicCard(scene, id)); });
  // the bag
  txt(scene, c, R.x, s.y + 8, `BAG ${run.bag.length}`, 11, C.dim, 0, 0.5);
  btn(scene, c, R.x + R.w - 54, s.y + 8, 108, 22, 'EQUIP BEST', () => { autoEquip(run); G.audio.sfx('pick'); redo(); }, { size: 11 });
  if (GEAR.forge) btn(scene, c, R.x + R.w - 150, s.y + 8, 76, 22, 'RECIPES', () => recipeSheet(scene, (run.bag.find(isPart) || {}).part || 'fang'), { size: 11 });
  const sc = scroller(scene, c, R.x, s.y + 26, R.w, s.h - 28);
  if (!run.bag.length) sc.add(txt(scene, null, R.w / 2, 30, GEAR.forge ? 'Nothing spare. Components come from wardens, the last rival on the road, alpha packs, one chest in each land, and the camp.' : 'Nothing spare. Loot drops from battles and chests.', 11, C.dim, 0.5, 0.5, { wrap: R.w - 20 }), 60);
  run.bag.slice().sort((a, b) => b.rar - a.rar || (b.ilvl || 0) - (a.ilvl || 0) || (a.name < b.name ? -1 : 1)).forEach(it => { const mates = isPart(it) ? run.bag.filter(x => x !== it && isPart(x)) : []; sc.add(itemRow(scene, null, 0, 0, R.w, it, () => itemCard(scene, it, [
    { label: 'GIVE TO…', fill: 0x2a4a30, border: 0xa7f070, cb: () => pickMon(scene, run, 'Who holds it?', null, m => hand(scene, run, m, it, null, redo), { note: isPart(it) ? 'A creature already holding a loose component forges the two together (you are shown the result first).' : '' }) },
    ...(mates.length ? [{ label: 'FORGE WITH…', fill: 0x3a3020, border: 0xffcd75, cb: () => pickMate(scene, run, it, mates, redo) }] : []),
    { label: `SELL +${sellValue(it)}g`, fill: 0x3a2040, border: 0xff5c7a, sfx: 'coin', cb: () => { sellItem(run, it.uid); redo(); } },
  ])), 34); });
  sc.done(); return s;
}
// forge two components that are both in the bag: choose the second, see the result, confirm
function pickMate(scene, run, it, mates, done) {
  const seen = new Set(), list = mates.filter(x => !seen.has(x.part) && seen.add(x.part)), s = sheet(scene, `Forge the ${it.name} with…`, { w: 420, h: 60 + list.length * 34 });
  list.forEach((x, i) => { const made = fuse(it, x); itemRow(scene, s.c, s.x, s.y + 4 + i * 34, s.w, made, () => { s.close(); forgeConfirm(scene, it, x, () => { combine(run, it.uid, x.uid); G.audio.sfx('fuse'); done(); }); }, { right: '+ ' + x.name, rightColor: C.text }); });
  return s;
}
export { toast, hexs, img, POWERS };
