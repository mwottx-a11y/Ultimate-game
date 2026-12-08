// Tiny Phaser UI toolkit. Layout is in design units for a phone held sideways: the root container is scaled so
// a 640 x 360 stage always fits, and anything wider or taller than that is extra room.
import Phaser from 'phaser';
import { ELEM, CLASS, TRIBE, TRAIT, RARITY_C } from '../data/core.js';
import { getSpecies, spName } from '../data/species.js';
export const G = { world: null, audio: null, atlas: null, game: null, cond: null, run: null };
export const FONT = '"Chakra Petch", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const hexs = n => '#' + n.toString(16).padStart(6, '0');
export const C = { ink: 0x0d0b1a, panel: 0x1a1830, panel2: 0x262245, line: 0x4a4670, hi: 0x8a7fd0, text: '#f4f4f4', dim: '#a39cc4', gold: '#ffcd75', pink: '#ff5ccd', red: '#ff5c7a', green: '#a7f070', cyan: '#73eff6' };

let probe;
function insets() {
  if (!probe) { probe = document.createElement('div'); probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.appendChild(probe); }
  const cs = getComputedStyle(probe); return { t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0 };
}
export function metrics(scene) {
  const W = scene.scale.width, H = scene.scale.height, S = Math.min(W / 640, H / 360), k = W / window.innerWidth / S, i = insets();
  return { W, H, S, UW: W / S, UH: H / S, cx: W / S / 2, cy: H / S / 2, top: i.t * k, bot: i.b * k, left: i.l * k, right: i.r * k, px: 1 / (S * (window.innerWidth / W)) };
}
export function makeRoot(scene) { const m = metrics(scene); scene.m = m; const r = scene.add.container(0, 0).setScale(m.S); scene.root = r; return r; }
// css px on screen -> design units, and back
export const toUnits = (scene, sx, sy) => ({ x: sx * (scene.scale.width / window.innerWidth) / scene.m.S, y: sy * (scene.scale.height / window.innerHeight) / scene.m.S });
export const toCss = (scene, px, py) => ({ x: px / (scene.scale.width / window.innerWidth), y: py / (scene.scale.height / window.innerHeight) });

export function txt(scene, parent, x, y, str, size = 14, color = C.text, ox = 0.5, oy = 0.5, o = {}) {
  // drawn at the canvas's real resolution (the root container is scaled by S), with a hard dark drop so it reads over the world
  const S = scene.m.S, big = size >= 24; size = Math.max(10, size);       // nothing smaller than this is readable on a phone
  const t = scene.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', color, fontStyle: o.bold ? 'bold' : '', align: o.align || (ox === 0 ? 'left' : ox === 1 ? 'right' : 'center'), wordWrap: o.wrap ? { width: o.wrap } : undefined, resolution: Math.min(4, Math.max(1, S)), lineSpacing: o.lh || 0, padding: { x: 2, y: 2 },
    shadow: o.shadow === false ? undefined : { offsetX: big ? 2 : 1, offsetY: big ? 2 : 1, color: 'rgba(8,6,20,0.95)', blur: 0, fill: true } }).setOrigin(ox, oy);
  if (parent) parent.add(t); return t;
}
// An atlas image, sized in art units: scale 2 draws a 7-unit glyph 14 design units wide whatever resolution the
  // atlas holds it at. Use this (never scene.add.image) for anything from the atlas; i.u converts a scale.
  // A tint colours a white glyph; a picture in full colour (frame.full) keeps its own colours.
export function img(scene, parent, x, y, frame, scale = 2, tint) { const f = G.atlas.frames[frame], i = scene.add.image(x, y, 'atlas', frame); i.u = 1 / ((f && f.s) || 1); i.setScale(scale * i.u); if (tint !== undefined && !(f && f.full)) i.setTint(tint); if (parent) parent.add(i); return i; }
// A flat plate with two opposite corners cut off (top left, bottom right). Nothing in the UI is rounded.
const plate = (g, x, y, w, h, c) => g.fillPoints([{ x: x + c, y }, { x: x + w, y }, { x: x + w, y: y + h - c }, { x: x + w - c, y: y + h }, { x, y: y + h }, { x, y: y + c }], true);
export function box(g, x, y, w, h, fill, border, a = 1, cut) {
  const c = cut ?? Math.max(0, Math.min(7, w * 0.3, h * 0.3)), t = 1.5;
  if (border !== undefined) { g.fillStyle(border, a); plate(g, x, y, w, h, c); g.fillStyle(fill, a); plate(g, x + t, y + t, w - 2 * t, h - 2 * t, Math.max(0, c - t * 0.6)); }
  else { g.fillStyle(fill, a); plate(g, x, y, w, h, c); }
}
export function panel(scene, parent, x, y, w, h, fill = C.panel, border = C.line, a = 1) { const g = scene.add.graphics(); box(g, x - w / 2, y - h / 2, w, h, fill, border, a); if (parent) parent.add(g); return g; }
// Generic tappable. cb fires on release inside. o.drag: don't fire if the finger moved (lists).
export function tap(scene, obj, w, h, cb, o = {}) {
  const base = obj.scaleX;
  // w, h are design units on screen. An image's hit box is in its own texels, centred on the frame.
  if (obj.type === 'Image') obj.setInteractive({ hitArea: new Phaser.Geom.Rectangle(obj.frame.realWidth / 2 - w / base / 2, obj.frame.realHeight / 2 - h / base / 2, w / base, h / base), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
  else { obj.setSize(w, h); obj.setInteractive({ useHandCursor: true }); }
  let down = null;
  obj.on('pointerdown', p => { if (performance.now() < (G.lockUntil || 0)) return; down = { x: p.x, y: p.y }; if (!o.noScale) obj.setScale(base * 0.95); });
  obj.on('pointerout', () => { down = null; if (!o.noScale) obj.setScale(base); });
  obj.on('pointerup', p => { if (!o.noScale) obj.setScale(base); if (down && Math.hypot(p.x - down.x, p.y - down.y) < 12 * scene.m.S) { down = null; cb(p); } down = null; });
  return obj;
}
export function btn(scene, parent, x, y, w, h, label, cb, o = {}) {
  const c = scene.add.container(x, y), g = scene.add.graphics();
  const fill = o.fill === undefined ? C.panel2 : o.fill, border = o.border === undefined ? C.hi : o.border;
  // flat, cut-cornered, with one slanted facet across it: lit like the creatures, not raised like a sticker
  box(g, -w / 2, -h / 2, w, h, fill, border);
  const k = Math.min(w * 0.5, h * 0.9); g.fillStyle(0xffffff, 0.055); g.fillPoints([{ x: -w / 2 + 2, y: h / 2 - 2 }, { x: -w / 2 + 2, y: -h / 2 + 8 }, { x: -w / 2 + 8, y: -h / 2 + 2 }, { x: w * 0.12 + k * 0.5, y: -h / 2 + 2 }, { x: w * 0.12 - k * 0.5, y: h / 2 - 2 }], true);
  c.add(g);
  if (o.icon) { const ic = img(scene, c, label ? -w / 2 + 12 : 0, 0, o.icon, o.iconScale || 2, o.iconTint); ic.setOrigin(0.5); }
  c.label = txt(scene, c, o.icon && label ? 8 : 0, 0, label, o.size || 14, o.color || C.text, 0.5, 0.5, { bold: o.bold !== false });
  if (parent) parent.add(c);
  tap(scene, c, w, h, p => { if (c.disabled) { G.audio.sfx('deny'); return; } G.audio.sfx(o.sfx || 'ui'); cb(p); }, o);
  c.setDisabled = d => { c.disabled = d; c.setAlpha(d ? 0.45 : 1); return c; };
  c.setLabel = s => { c.label.setText(s); return c; };
  return c;
}
export function clear(scene) { scene.tweens.killAll(); if (scene.root) scene.root.destroy(true); scene.root = null; scene.modals = 0; }
export function bar(scene, parent, x, y, w, h, frac, color, bg = 0x0d0b1a) { const g = scene.add.graphics(); g.fillStyle(bg, 1); g.fillRect(x, y, w, h); g.fillStyle(color, 1); g.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.max(0, Math.min(1, frac))), h - 2); if (parent) parent.add(g); return g; }

// a creature portrait: sprite on a tile in its rarity colour, with its star pips
export function monTile(scene, parent, x, y, mon, size = 44, o = {}) {
  const c = scene.add.container(x, y), sp = getSpecies(mon.sp), g = scene.add.graphics(), frame = G.atlas.mon(mon), f = G.atlas.frames[frame];
  box(g, -size / 2, -size / 2, size, size, o.fill ?? 0x1c1a34, o.border ?? RARITY_C[sp.cost]); g.fillStyle(ELEM[sp.elem].c, 0.18); g.fillRect(-size / 2 + 2, -size / 2 + 2, size - 4, size - 4);
  c.add(g);
  const ik = Math.max(0.7, Math.min(1.25, size / 44)), io = 1.5 + 4.5 * ik;        // corner badges keep their share of the tile
  img(scene, c, 0, 2, frame, Math.min((size - 8) / (f.w / f.s), (size - 10) / (f.h / f.s), size / 16 * 0.9));
  for (let k = 0; k < mon.star; k++) img(scene, c, -size / 2 + io + k * 7 * ik, -size / 2 + io, 'star', ik, mon.star === 3 ? 0xffd24d : mon.star === 2 ? 0xdfe8f2 : 0xb08a5a);
  img(scene, c, size / 2 - io, -size / 2 + io, ELEM[sp.elem].icon, ik, ELEM[sp.elem].c);
  if (mon.aspect) img(scene, c, size / 2 - io, -size / 2 + io + 8.5 * ik, ELEM[mon.aspect].icon, ik, ELEM[mon.aspect].c);
  if (mon.shiny) img(scene, c, -size / 2 + io + mon.star * 7 * ik, -size / 2 + io, 'star', ik, 0xff8ad8);
  // the bottom corners say what it does: its class on the right (grey for a Feral creature, whose class is no trait), its tribe on the left
  if (!o.plain) {
    const bd = 5.2 * ik, plate = (x, icon, col) => { g.fillStyle(0x0d0b1a, 0.9); g.fillRoundedRect(x - bd, size / 2 - io - bd, 2 * bd, 2 * bd, 2.5 * ik); img(scene, c, x, size / 2 - io, icon, ik, col); };
    plate(size / 2 - io, CLASS[sp.cls].icon, sp.feral ? 0x8a86a6 : CLASS[sp.cls].c);
    if (sp.tribe) plate(-size / 2 + io, TRIBE[sp.tribe].icon, TRIBE[sp.tribe].c);
  }
  if (parent) parent.add(c); c.sz = size; return c;
}
export const monName = mon => { const sp = getSpecies(mon.sp); return (mon.shiny ? '✦ ' : '') + (mon.aspect ? ELEM[mon.aspect].name + ' ' : '') + spName(sp, mon.star); };
export function traitChip(scene, parent, x, y, trait, count, tierIdx, o = {}) {
  const D = TRAIT[trait], c = scene.add.container(x, y), g = scene.add.graphics(), on = tierIdx >= 0, w = o.w || 50;
  box(g, 0, -9, w, 18, o.sel ? 0x3a3670 : on ? 0x2a2650 : 0x17152a, o.sel ? 0xffffff : on ? D.c : 0x3a3658, on || o.sel ? 1 : 0.85); c.add(g);
  img(scene, c, 9, 0, D.icon, 1.2, on ? D.c : 0x7a769a);
  c.add(txt(scene, null, 18, 0, o.label ?? String(count), 11, on ? C.text : C.dim, 0, 0.5, { bold: on }));
  if (parent) parent.add(c); return c;
}
// A dimmed, modal layer. Returns the container to fill; close() removes it.
export function modal(scene, o = {}) {
  const m = scene.m, c = scene.add.container(0, 0), dim = scene.add.rectangle(m.UW / 2, m.UH / 2, m.UW + 4, m.UH + 4, 0x07050f, o.dim ?? 0.72).setInteractive();
  c.add(dim); scene.root.add(c); c.setDepth(o.depth || 50); scene.modals = (scene.modals || 0) + 1; c.once('destroy', () => { scene.modals = Math.max(0, scene.modals - 1); });
  if (o.tapOut) dim.on('pointerup', () => o.tapOut());
  c.close = () => { c.destroy(true); };
  return c;
}
// A vertical list that scrolls by dragging. add(child, height) stacks; call done() once filled.
export function scroller(scene, parent, x, y, w, h) {
  const m = scene.m, inner = scene.add.container(x, y), zone = scene.add.zone(x + w / 2, y + h / 2, w, h).setInteractive();
  const mg = scene.make.graphics({ add: false }); mg.fillStyle(0xffffff); mg.fillRect(x * m.S, y * m.S, w * m.S, h * m.S); inner.setMask(mg.createGeometryMask());
  parent.add(zone); parent.add(inner);
  let total = 0, off = 0, start = null, vel = 0;
  const clampOff = () => { off = Math.max(Math.min(0, h - total), Math.min(0, off)); inner.y = y + off; };
  const onMove = p => { if (!start || !p.isDown) return; const dy = (p.y - start.py) / m.S; off = start.off + dy; clampOff(); };
  zone.on('pointerdown', p => { start = { py: p.y, off }; });
  const mv = p => onMove(p), up = () => { start = null; };
  scene.input.on('pointermove', mv); scene.input.on('pointerup', up);
  const wheel = (p, o2, dx, dy) => { off -= dy * 0.4; clampOff(); }; scene.input.on('wheel', wheel);
  inner.once('destroy', () => { scene.input.off('pointermove', mv); scene.input.off('pointerup', up); scene.input.off('wheel', wheel); mg.destroy(); });
  const api = { inner, w, h, add(child, hh) { child.y += total; inner.add(child); total += hh; return child; }, done() { clampOff(); }, begin(p) { start = { py: p.y, off }; }, get total() { return total; } };
  inner.api = api; return api;
}
export function toast(scene, str, color = C.gold, y) {
  const m = scene.m, t = txt(scene, scene.root, m.cx, y ?? m.UH * 0.3, str, 16, color, 0.5, 0.5, { bold: true }); t.setDepth(200);
  scene.tweens.add({ targets: t, y: t.y - 24, alpha: 0, duration: 1400, delay: 500, onComplete: () => t.destroy() }); return t;
}
