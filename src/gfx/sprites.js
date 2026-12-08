// The texture atlas, drawn in code at boot and shared by three.js and Phaser. Creatures are added on demand
// (a new aspect, a shiny, an anomaly), so the atlas grows as you explore; `atlas.version` ticks when it does.
import { Px, mixCol, zig } from './pixel.js';
import { drawCreature } from './creature.js';

export const GROW = [0, 1, 1.3, 1.62], TEXELS = [0, 6, 8, 10];        // by stars: how much taller a creature stands, and how finely it is drawn
import { getSpecies } from '../data/species.js';
import { ELEMS, ELEM, CLASSES } from '../data/core.js';

// people: one small figure, four heads, seven outfits. cols = [hair or hat, trim, coat, skin, legs]
const PEOPLE_PAL = [
  { h: 0x3b5dc9, H: 0xffcd75, R: 0xe8eef4 }, { h: 0xb13e53, H: 0xffcd75, R: 0x38b764 }, { h: 0x5d275d, H: 0x73eff6, R: 0xef7d57 }, { h: 0x333c57, H: 0xff5ccd, R: 0x566c86 },
  { h: 0xffcd75, H: 0xb13e53, R: 0x3b5dc9 }, { h: 0x8a5a34, H: 0xa7f070, R: 0xb13e53 }, { h: 0xf4f4f4, H: 0x9a6bff, R: 0x29366f },
];
const PEOPLE_N = 4;
function person(kind, pal) {
  const g = new Px(17, 19, 6), cx = 8.5, dome = (rx, ry, cy, cut, mat) => g.fill(cx - rx, cy - ry, cx + rx, cut, mat, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 && y < cut);
  if (kind === 3) g.ell(cx, 7.4, 3.5, 3.9, 1);                                             // long hair falls behind the shoulders
  for (const sg of [-1, 1]) { g.next().line(cx + sg * 1.25, 13, cx + sg * 1.25, 15.5, 8, 1.6); g.ell(cx + sg * 1.45, 16.1, 0.75, 0.25, 5); }
  for (const sg of [-1, 1]) { g.next().line(cx + sg * 3.1, 10.4, cx + sg * 3.8, 12.5, 3, 1.5); g.ell(cx + sg * 3.9, 13, 0.3, 0.3, 7); }
  g.next().ell(cx, 11.6, 2.8, 2.5, 3); g.line(cx - 1.9, 9.6, cx + 1.9, 9.6, 2, 1.1);
  g.next().ell(cx, 6.6, 3.0, 2.8, 7);
  g.set(cx - 1.5, 7, 5); g.set(cx + 1.5, 7, 5);
  g.next();
  if (kind === 0) { dome(3.6, 3.4, 5.6, 5.3, 1); g.line(cx - 3.3, 5.3, cx + 4.6, 5.3, 2, 0.9); }                                      // a peaked cap
  else if (kind === 1) { g.fill(cx - 3.6, 2, cx + 3.6, 6.4, 1, (x, y) => ((x - cx) / 3.6) ** 2 + ((y - 5.8) / 3.5) ** 2 <= 1 && y < 5.2 + 0.55 * zig(x * 2.6)); g.ell(cx + 2.4, 3.9, 0.2, 0.2, 2); }   // a fringe and a ribbon
  else if (kind === 2) { dome(2.9, 3.4, 5.2, 4.9, 1); g.ell(cx, 5.1, 4.6, 0.25, 2); }                                                 // a wide-brimmed hat
  else { g.fill(cx - 3.7, 2, cx + 3.7, 6.2, 1, (x, y) => ((x - cx) / 3.7) ** 2 + ((y - 6) / 3.7) ** 2 <= 1 && y < 4.6 + 0.9 * Math.abs(x - cx) * 0.5); g.ell(cx - 2.6, 5.3, 0.2, 0.2, 2); }
  return g.render([pal.h, pal.H, pal.R, 0xf2c9a0, 0x566c86]);
}
// Glyphs are authored as 7x7 bitmaps and drawn as hard-edged shapes: every outside corner loses a small straight
// cut, cells that touch only at a corner are bridged, and the two are sized so that a staircase of cells comes
// out as one straight slanted stroke. Inside corners stay square.
function glyph(rows, K = 8) {
  const h = rows.length, w = rows[0].length, OS = 4, W = w * K, H = h * K, data = new Uint8ClampedArray(W * H * 4), CUT = 0.3, JOIN = 1 - CUT;
  const lit = (i, j) => i >= 0 && j >= 0 && i < w && j < h && rows[j][i] !== '.';
  const inside = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, on = lit(i, j);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const d = (sx < 0 ? u : 1 - u) + (sy < 0 ? v : 1 - v), a = lit(i + sx, j), b = lit(i, j + sy);
      if (on) { if (!a && !b && !lit(i + sx, j + sy) && d < CUT) return false; } else if (a && b && !lit(i + sx, j + sy) && d < JOIN) return true;
    }
    return on;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0; for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) if (inside((x + (sx + 0.5) / OS) / K, (y + (sy + 0.5) / OS) / K)) n++;
    const q = (y * W + x) * 4; data[q] = data[q + 1] = data[q + 2] = 255; data[q + 3] = 255 * n / (OS * OS);
  }
  return { w: W, h: H, data, s: K };
}
// a glyph given as a polygon (points in 0..1) instead of a bitmap, for shapes a 7x7 grid cannot hold: the star
function polyGlyph(pts, K = 8, n = 7) {
  const W = n * K, OS = 4, data = new Uint8ClampedArray(W * W * 4);
  const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let m = 0; for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) if (inside((x + (sx + 0.5) / OS) / W, (y + (sy + 0.5) / OS) / W)) m++; const q = (y * W + x) * 4; data[q] = data[q + 1] = data[q + 2] = 255; data[q + 3] = 255 * m / (OS * OS); }
  return { w: W, h: W, data, s: K };
}
const STAR = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.22 : 0.52; return [0.5 + Math.cos(a) * r, 0.53 + Math.sin(a) * r]; });
// 7x7 glyphs, white, tinted where they are used
const G = {
  flame: ['...w...', '..ww...', '..www.w', '.wwwwww', 'www.www', 'ww...ww', '.wwwww.'], leaf: ['....www', '..wwwww', '.ww.www', '.w.wwww', 'w.wwww.', 'wwwww..', 'w......'],
  bolt: ['....ww.', '...ww..', '..ww...', '.wwwww.', '...ww..', '..ww...', '.ww....'], gear: ['.w.w.w.', 'wwwwwww', '.ww.ww.', 'ww...ww', '.ww.ww.', 'wwwwwww', '.w.w.w.'],
  flake: ['w..w..w', '.w.w.w.', '..www..', 'wwwwwww', '..www..', '.w.w.w.', 'w..w..w'], star: ['...w...', '..www..', 'wwwwwww', '.wwwww.', '.ww.ww.', 'ww...ww', '.......'],
  rift: ['.wwww..', 'w....w.', 'w.ww..w', 'w.w.w.w', 'w..ww.w', '.w....w', '..wwww.'], shield: ['wwwwwww', 'wwwwwww', 'wwwwwww', 'wwwwwww', '.wwwww.', '..www..', '...w...'],
  sword: ['......w', '.....ww', '....ww.', 'w..ww..', '.www...', '..ww...', '.w..w..'], fang: ['w.....w', 'ww...ww', 'ww...ww', 'ww...ww', '.w...w.', '.w...w.', '.......'],
  eye: ['.......', '..www..', '.w...w.', 'w.www.w', '.w...w.', '..www..', '.......'], bow: ['..ww...', '.w..w..', 'w...w..', 'wwwwwww', 'w...w..', '.w..w..', '..ww...'],
  plus: ['..www..', '..www..', 'wwwwwww', 'wwwwwww', 'wwwwwww', '..www..', '..www..'], heart: ['.ww.ww.', 'wwwwwww', 'wwwwwww', 'wwwwwww', '.wwwww.', '..www..', '...w...'],
  coin: ['..www..', '.wwwww.', 'www.www', 'www.www', 'www.www', '.wwwww.', '..www..'], note: ['..wwwww', '..w...w', '..w...w', '..w...w', '.ww..ww', 'www.www', '.w...w.'],
  claw: ['w..w..w', 'w..w..w', 'w..w..w', 'ww.ww.w', '.w.ww.w', '.w..w.w', '....w..'], hide: ['ww...ww', 'wwwwwww', '.wwwww.', '.wwwww.', '.wwwww.', 'wwwwwww', 'ww...ww'],
  shell: ['..www..', '.wwwww.', 'ww.w.ww', 'wwwwwww', 'ww.w.ww', '.wwwww.', '.......'], orb: ['..www..', '.w.www.', 'w.wwwww', 'wwwwwww', 'wwwwwww', '.wwwww.', '..www..'],
  bell: ['...w...', '..www..', '.wwwww.', '.wwwww.', 'wwwwwww', '.......', '...w...'], collar: ['.wwwww.', 'w.....w', 'w.....w', 'w.....w', '.wwwww.', '...w...', '..www..'],
  seed: ['....ww.', '...w...', '..www..', '.wwwww.', '.wwwww.', '.wwwww.', '..www..'], talisman: ['..www..', '.w...w.', '..w.w..', '...w...', '..www..', '.wwwww.', '..www..'], sigil: ['...w...', '..www..', '.ww.ww.', 'ww.w.ww', '.ww.ww.', '..www..', '...w...'],
  tent: ['...w...', '..www..', '..www..', '.ww.ww.', '.ww.ww.', 'ww...ww', 'ww...ww'], skull: ['.wwwww.', 'wwwwwww', 'w..w..w', 'w..w..w', 'wwwwwww', '.w.w.w.', '.w.w.w.'],
  feather: ['....www', '...wwww', '..wwww.', '.wwww..', '.www...', 'w.w....', 'w......'], flask: ['..www..', '...w...', '...w...', '..www..', '.wwwww.', 'wwwwwww', '.wwwww.'],
  banner: ['wwwwwww', 'wwwwwww', 'wwwwwww', 'wwwwwww', 'www.www', 'ww...ww', 'w.....w'], book: ['www.www', 'w.www.w', 'w.www.w', 'w.www.w', 'www.www', 'wwwwwww', '.......'],
  paw: ['.w...w.', '.w.w.w.', '...w...', '..www..', '.wwwww.', '.wwwww.', '..w.w..'], bag: ['..www..', '.w...w.', 'wwwwwww', 'wwwwwww', 'wwwwwww', 'wwwwwww', '.wwwww.'],
  arrow: ['...w...', '..www..', '.wwwww.', 'wwwwwww', '..www..', '..www..', '..www..'], lock: ['..www..', '.w...w.', '.w...w.', 'wwwwwww', 'www.www', 'www.www', 'wwwwwww'],
  dice: ['wwwwwww', 'w.www.w', 'wwwwwww', 'www.www', 'wwwwwww', 'w.www.w', 'wwwwwww'], moon: ['..www..', '.ww....', 'ww.....', 'ww.....', 'ww.....', '.ww....', '..www..'],
  horn: ['......w', '....www', '..wwwww', 'wwwwwww', '..wwwww', '....www', '......w'], x: ['w.....w', '.w...w.', '..w.w..', '...w...', '..w.w..', '.w...w.', 'w.....w'],
  check: ['.......', '......w', '.....w.', 'w...w..', '.w.w...', '..w....', '.......'], bang: ['..www..', '..www..', '..www..', '..www..', '.......', '..www..', '..www..'],
  compass: ['..www..', '.w..ww.', 'w..ww.w', 'w.www.w', 'w.ww..w', '.ww..w.', '..www..'], egg: ['..www..', '.wwwww.', '.wwwww.', 'wwwwwww', 'wwwwwww', '.wwwww.', '..www..'],
  prism: ['...w...', '..w.w..', '..w.w..', '.w...w.', '.w...w.', 'w.....w', 'wwwwwww'], root: ['.w.w...', '..w....', '.www...', 'wwwww..', 'wwwwww.', '.wwwwww', '...www.'],
  gem: ['..www..', '.wwwww.', 'wwwwwww', '.wwwww.', '..www..', '...w...', '.......'], sound: ['...w...', '..ww..w', 'wwww.w.', 'wwww.w.', 'wwww.w.', '..ww..w', '...w...'],
};
const ICON = {
  e_fire: 'flame', e_nature: 'leaf', e_volt: 'bolt', e_steel: 'gear', e_frost: 'flake', e_arcane: 'star', e_void: 'rift',
  t_pack: 'paw', t_sky: 'feather', t_titan: 'horn', t_spirit: 'moon',
  c_bulwark: 'shield', c_striker: 'sword', c_stalker: 'fang', c_seer: 'eye', c_ranger: 'bow', c_mender: 'plus',
  i_fang: 'fang', i_claw: 'claw', i_hide: 'hide', i_shell: 'shell', i_talisman: 'talisman', i_orb: 'orb', i_bell: 'bell', i_eye: 'eye', i_collar: 'collar', i_seed: 'seed', i_sigil: 'sigil',
  r_tent: 'tent', r_heart: 'heart', r_gourd: 'coin', r_whistle: 'horn', r_clover: 'leaf', r_van: 'shield', r_perch: 'bow', r_horn: 'horn', r_scale: 'shield', r_moon: 'moon', r_spurs: 'bolt', r_fitted: 'collar',
  r_feather: 'feather', r_ration: 'bag', r_under: 'arrow', r_board: 'book', r_quill: 'feather', r_duet: 'paw', r_note: 'note', r_coin: 'coin', r_prism: 'prism', r_wild: 'paw', r_rainbow: 'star', r_seal: 'lock',
  r_den: 'tent', r_pup: 'paw', r_egg: 'egg', r_compass: 'compass', r_banner: 'banner', b_splice: 'rift', b_evolve: 'arrow', b_pact: 'skull', b_train: 'book', b_mutate: 'dice',
  heart: 'heart', coin: 'coin', paw: 'paw', bag: 'bag', book: 'book', gear: 'gear', note: 'note', lock: 'lock', x: 'x', check: 'check', bang: 'bang', arrow: 'arrow', root: 'root', star: 'star', tent: 'tent', sound: 'sound', skull: 'skull', sword: 'sword',
};
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

// ---------- scenery, all through the same rasteriser as the creatures ----------
function scenery() {
  const out = {}, P = (w, h, k = 6) => new Px(w + 2, h + 2, k), prop = (w, h) => P(w, h, 6);
  // foliage: short chevrons, lighter than the canopy, scattered so the crown reads as clumps of leaves
  const leafy = (g, mat, keep = 0.55) => g.over(1, (xi, yi, x, y) => { const row = Math.floor(y / 3.1), u = x + (row % 2) * 2.1, cell = Math.floor(u / 4.2), h = Math.sin(cell * 12.9898 + row * 78.233) * 43758.5453, fx = u - (cell + 0.5) * 4.2, fy = y - row * 3.1 - 1.9; return h - Math.floor(h) < keep && fy < 0.2 && Math.abs(fx) < 1.7 && Math.abs(fy + 1.3 - 0.85 * Math.abs(fx)) < 0.26 ? mat : 0; });
  { const g = P(22, 28); g.rect(10, 20, 4, 8, 2); g.next().ell(11.5, 14, 9.5, 8, 1); g.next().ell(7, 9, 6, 5.5, 1); g.next().ell(15.5, 8, 6, 5.5, 1); g.next().ell(11, 5, 5, 4, 1); leafy(g, 3, 0.34); out.tree = g.render([0x3f8f3f, 0x7a5230, 0x5cab4e]); }
  { const g = P(20, 26); g.rect(9, 19, 4, 7, 2); g.next().ell(10.5, 12, 9, 8.5, 1); g.next().ell(10.5, 6.5, 6.5, 5.5, 1); leafy(g, 3, 0.3); out.tree2 = g.render([0x2f7f4a, 0x6a4a2a, 0x479a5c]); }
  { const g = P(18, 30); g.rect(8, 24, 3, 6, 2); for (let i = 0; i < 4; i++) g.next().tri(9.5, 1 + i * 5.5, 2 - i * 0.2 + 2, 10 + i * 5.5, 17 + i * 0.2 - 2, 10 + i * 5.5, 1); g.over(1, (xi, yi, x, y) => { const v = (((y - 1) % 5.5) + 5.5) % 5.5; return v > 3.3 + 0.5 * zig(x * 1.9) && v < 5 && Math.abs(x - 9.5) > 1.2 && y > 5 ? 3 : 0; }); out.pine = g.render([0x2a6a6a, 0x5a4030, 0xf4fbff]); }
  { const g = P(20, 28); g.line(10, 27, 10, 9, 1, 3); g.line(10, 18, 3, 9, 1, 1.6); g.line(10, 15, 17, 6, 1, 1.6); g.line(10, 10, 6, 2, 1, 1.4); g.line(10, 10, 14, 1, 1, 1.4); g.line(4, 11, 1, 6, 1); g.line(16, 8, 19, 9, 1); for (const [x, y] of [[3, 8], [17, 5], [14, 1]]) g.ell(x, y, 0.1, 0.1, 6); out.deadtree = g.render([0x3a2a2a, 0x5a3a30, 0xff7a3d], { glow: 0xffb04d }); }
  { const g = P(16, 30); g.tri(8, 0, 2, 29, 14, 29, 1); g.next().tri(4, 12, 0, 29, 8, 29, 1); g.next().tri(12, 16, 9, 29, 16, 29, 1); g.over(1, (xi, yi, x, y) => ((((y + 0.5 * zig(x * 0.8)) % 5) + 5) % 5 < 0.6 ? 2 : 0)); g.over(1, (x, y) => ((x * 3 + y) % 23 === 0 ? 6 : 0), true); out.spire = g.render([0xa88a5a, 0x7a6040, 0xffe14d], { glow: 0xfff7a8 }); }
  { const g = P(20, 28); g.tri(10, 0, 5, 27, 15, 27, 1); g.next().tri(4, 10, 0, 27, 8, 27, 1); g.next().tri(16, 8, 12, 27, 20, 27, 1); g.over(1, (xi, yi, x, y) => ((((x + y * 2) % 7) + 7) % 7 < 0.7 ? 3 : 0)); g.over(1, (x, y) => ((x * 5 + y * 3) % 29 === 0 ? 6 : 0), true); out.crystaltree = g.render([0x7a4dd0, 0x4a2a8a, 0xff8ad8], { glow: 0xffd0ff }); }
  const rock = (c, glow) => { const g = P(14, 10); g.ell(6.5, 6, 6.5, 4, 1); g.next().ell(9, 4.5, 4, 3.5, 1); g.over(1, (x, y) => ((x * 3 + y * 7) % 13 === 0 ? (glow ? 6 : 2) : 0), true); return g.render(c, { glow }); };
  out.rock = rock([0x8a8f9a, 0x6a6f7a, 0xb0b6c0]); out.basalt = rock([0x4a3a3a, 0xff7a3d, 0x6a5050], 0xff9a4d); out.icerock = rock([0xb8e0f8, 0x8ac0e8, 0xffffff]); out.crystal = rock([0x9a6bff, 0x6a3ad0, 0xffc8ff], 0xffd0ff);
  { const g = P(11, 9); for (let i = 0; i < 5; i++) g.next().line(1 + i * 2.2, 8, 0.5 + i * 2.5 + (i % 2 ? 1 : -0.5), 1 + (i % 2) * 2, 1, 1.5); out.tuft = g.render([0xdfe8df, 0xdfe8df, 0xffffff], { outline: 0x24382a }); }
  { const g = P(11, 11); for (let i = 0; i < 6; i++) g.next().line(0.5 + i * 2, 10, i * 2.2 + (i % 2 ? 1.5 : -1), 0 + (i % 3) * 2, 1, 1.5); out.tuft2 = g.render([0xdfe8df, 0xdfe8df, 0xffffff], { outline: 0x24382a }); }
  const flower = c => { const g = prop(7, 9); g.line(4, 8, 4, 4, 2, 0.8); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 - 1.57; g.next().ell(4 + Math.cos(a) * 1.5, 3 + Math.sin(a) * 1.5, 0.55, 0.55, 1); } g.next().ell(4, 3, 0.35, 0.35, 6); return g.render([c, 0x4c8a42, c], { glow: 0xfff1a8, line: 0.3 }); };
  out.flower0 = flower(0xff8ab0); out.flower1 = flower(0xf2e3a0); out.flower2 = flower(0x9ad4f6);
  { const g = prop(14, 11); g.rect(1, 4, 12, 7, 1); g.next().rect(0, 2, 14, 3, 1, 1.2); g.over(1, (x, y) => (x === 2 || x === 12 || y === 5 ? 3 : 0)); g.rect(6, 5, 2, 3, 6); out.chest = g.render([0x8a5a34, 0x6a4020, 0xffcd75], { glow: 0xfff7c8 }); }
  { const g = prop(14, 12); g.rect(1, 5, 12, 7, 1); g.next().rect(0, 0, 14, 3, 1, 1.2); g.over(1, (x, y) => (x === 2 || x === 12 ? 3 : 0)); g.rect(2, 4, 10, 2, 5); out.chest_open = g.render([0x8a5a34, 0x6a4020, 0xffcd75]); }
  { const g = prop(26, 20); g.tri(13, 0, 0, 19, 26, 19, 1); g.over(1, (xi, yi, x, y) => (Math.floor((x + y * 0.68) / 4) % 2 === 0 && x < 13 ? 2 : Math.floor((26 - x + y * 0.68) / 4) % 2 === 0 && x >= 13 ? 2 : 0)); g.next().tri(13, 9, 9, 19, 17, 19, 5); g.line(13, 0, 13, -2, 3); g.rect(13, 0, 4, 2, 3); out.tent = g.render([0xf4e8d0, 0xd94d5c, 0xffcd75]); }
  { const g = prop(9, 10); g.line(1, 9, 7, 7, 2, 1.6); g.line(7, 9, 1, 7, 2, 1.6); g.next().ell(4, 5.2, 2.1, 2.6, 1); g.tri(2.2, 4, 5.8, 4, 4, 0.2, 1); g.next().ell(4, 5.8, 0.9, 1.5, 6); out.fire = g.render([0xff7a3d, 0x6a4020, 0xffcd75], { glow: 0xfff1a8, outline: null }); }
  { const g = prop(14, 22); g.rect(2, 18, 10, 4, 1); g.next().rect(4, 5, 6, 14, 1); g.next().rect(3, 3, 8, 3, 1); g.next().tri(7, 0, 4, 3, 10, 3, 1); g.over(1, (x, y) => ((x * 3 + y * 5) % 17 === 0 ? 2 : 0), true); for (const [x, y] of [[7, 8], [6, 10], [8, 10], [7, 12], [7, 14]]) g.set(x, y, 6); out.shrine = g.render([0x9a9fb0, 0x6a6f8a, 0xc8f4ff], { glow: 0x9af4ff }); }
  { const g = prop(26, 30); g.rect(1, 6, 6, 24, 1); g.rect(19, 6, 6, 24, 1); g.next().rect(0, 2, 26, 6, 1); g.next().tri(13, -2, 6, 3, 20, 3, 1); g.over(1, (x, y) => ((x * 5 + y * 3) % 13 === 0 ? 2 : 0), true); g.rect(8, 9, 12, 21, 5, 0); g.ell(13, 4.5, 0.6, 0.6, 6); out.gate = g.render([0x8a8fa0, 0x5a5f7a, 0xffcd75], { glow: 0xffe14d }); }
  { const g = prop(8, 10); g.ell(4, 4, 3.5, 3.5, 1); g.ell(3, 3, 0.4, 0.4, 4); g.rect(3, 8, 3, 2, 2); g.line(4, 0, 4, 1, 3); out.charm0 = g.render([0xd9b38c, 0x8a5a34, 0x7ddc5a]); out.charm1 = g.render([0xe8eef4, 0x8a9ab0, 0x73d7f6]); out.charm2 = g.render([0xffd24d, 0xb07a20, 0xff8ad8]); }
  { const g = prop(7, 7); g.ell(3.5, 3.5, 3, 3, 1); g.set(3, 2, 4); g.rect(4, 3, 1, 3, 3); out.coinbig = g.render([0xffcd75, 0xb07a20, 0xb07a20]); }
  return out;
}

// font: the UI's font family, for the damage digits (pass null where there is no real canvas text)
// skip: the frames that have a finished picture waiting (see art.js). They are left undrawn, and kept in atlas.lazy.
export function buildAtlas(doc = typeof document !== 'undefined' ? document : null, font = 'sans-serif', skip = null) {
  const SIZE = 2048, cv = doc.createElement('canvas'); cv.width = cv.height = SIZE;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const frames = {}, atlas = { canvas: cv, ctx, frames, size: SIZE, version: 0, listeners: [] };
  let cx = 2, cy = 2, rowH = 0;
  let dyn = null;                                       // where the on-demand creature frames begin
  // frames sit two texels apart, so smooth sampling never reaches a neighbour
  const alloc = (name, w, h, s = 1) => {
    if (cx + w + 2 > SIZE) { cx = 2; cy += rowH + 2; rowH = 0; }
    if (cy + h + 2 > SIZE && dyn) { for (const k in frames) if (k.startsWith('mon:')) delete frames[k]; ctx.clearRect(0, dyn.y, SIZE, SIZE - dyn.y); cx = 2; cy = dyn.y; rowH = 0; }   // full: forget the creatures and draw them again as they are asked for
    const f = { x: cx, y: cy, w, h, s }; frames[name] = f; cx += w + 2; rowH = Math.max(rowH, h); return f;
  };
  // s (on the image, and kept on the frame) is how many texels make one art unit: sizes on screen are frame size / s
  const put = (name, img) => { if (frames[name]) return frames[name]; const f = alloc(name, img.w, img.h, img.s || 1); const id = ctx.createImageData(img.w, img.h); id.data.set(img.data); ctx.putImageData(id, f.x, f.y); if (img.fly) f.fly = true; if (img.full) f.full = true; atlas.version++; for (const l of atlas.listeners) l(name, f); return f; };
  atlas.put = put;
  // lazy[name] = { units: how tall the drawing is in art units, make: the drawing }, for what a picture will stand in for
  const lazy = atlas.lazy = {}, own = (name, units, make) => { if (skip && skip.has(name)) lazy[name] = { units, make }; else put(name, make()); };
  const sc = scenery(); for (const k in sc) own(k, sc[k].h / sc[k].s, () => sc[k]);
  for (let i = 0; i < PEOPLE_N; i++) PEOPLE_PAL.forEach((pal, j) => own(`npc${i}_${j}`, 19, () => person(i, pal)));
  for (const k in G) put('g_' + k, k === 'star' ? polyGlyph(STAR) : glyph(G[k]));
  for (const k in ICON) if (!frames[k]) frames[k] = frames['g_' + ICON[k]];
  // damage digits: real type, white with a dark edge, tinted where they are used
  DIGITS.forEach((bits, d) => {
    if (!font || !ctx.fillText) { put('d' + d, glyph([0, 1, 2, 3, 4].map(r => bits.slice(r * 3, r * 3 + 3).replace(/1/g, 'w').replace(/0/g, '.')), 12)); return; }
    const f = alloc('d' + d, 46, 64, 8); ctx.save(); ctx.font = `bold 54px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3; ctx.lineWidth = 8; ctx.strokeStyle = '#14101f'; ctx.fillStyle = '#ffffff';
    ctx.strokeText(String(d), f.x + 23, f.y + 51); ctx.fillText(String(d), f.x + 23, f.y + 51); ctx.restore(); atlas.version++;
  });
  // fx shapes: white, alpha-shaped, with soft edges. `was` is the size in art units. fn gets (d, u, v, px): distance from
  // the centre, position (the frame spans -1..1) and the width of a texel
  const shape = (name, n, was, fn, col = [255, 255, 255]) => { const data = new Uint8ClampedArray(n * n * 4), px = 2 / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, a = Math.max(0, Math.min(1, fn(Math.hypot(u, v), u, v, px))), i = (y * n + x) * 4; data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(a * 255); } put(name, { w: n, h: n, data, s: n / was }); };
  const hexd = (u, v) => Math.max(Math.abs(u), Math.abs(u) * 0.5 + Math.abs(v) * 0.866), cl = v => Math.max(0, Math.min(1, v));
  const octd = (u, v) => Math.max(Math.abs(u), Math.abs(v), (Math.abs(u) + Math.abs(v)) * 0.7071);     // rings and discs are eight-sided: nothing here is round
  const under = (v, e, px) => cl((e - v) / px + 0.5), band = (v, a, b, px) => Math.min(under(v, b, px), 1 - under(v, a, px));   // 1 below an edge / between two, one texel of fade
  shape('glow', 96, 24, d => Math.pow(Math.max(0, 1 - d), 1.6));
  shape('orb', 48, 12, (d, u, v, px) => { const o = Math.abs(u) + Math.abs(v); return Math.max(under(o, 0.6, px), 0.45 * under(o, 0.98, px)); });
  shape('ring', 256, 64, (d, u, v, px) => { const o = octd(u, v); return Math.max(band(o, 0.86, 0.98, px), 0.1 * o * under(o, 0.86, px)); });
  shape('ringthin', 256, 64, (d, u, v, px) => band(octd(u, v), 0.925, 0.985, px));
  shape('disc', 128, 32, (d, u, v, px) => under(octd(u, v), 0.96, px));
  shape('px', 4, 4, () => 1);
  shape('soft', 32, 8, d => Math.max(0, 1 - d * d));
  shape('shadow', 64, 16, d => 0.42 * cl((1 - d) * 2.2), [8, 4, 20]);
  shape('hexfill', 192, 48, (d, u, v, px) => under(hexd(u, v), 0.8, px));
  shape('hexline', 192, 48, (d, u, v, px) => band(hexd(u, v), 0.735, 0.81, px));
  shape('slash', 128, 32, (d, u, v, px) => { const a = Math.atan2(v, u); return a > -2.2 && a < 0.6 ? band(d, 0.62, 0.95 - Math.abs(a + 0.8) * 0.2, px) : 0; });
  shape('spark', 64, 16, (d, u, v) => cl(1.4 - Math.abs(u) * Math.abs(v) * 60 - d * 0.5) * cl((0.97 - d) * 8));
  shape('beam', 32, 8, (d, u, v) => 1 - Math.abs(v));

  // creatures, on demand, below everything else. seal() draws that line: call it again after adding frames that are to stay
  atlas.seal = () => { cx = 2; cy += rowH + 2; rowH = 0; dyn = { y: cy }; return SIZE - cy; }; atlas.seal();
  atlas.monKey = (spId, star, aspect, shiny) => `mon:${spId}:${star}:${aspect || ''}:${shiny ? 1 : 0}`;
  atlas.mon = m => atlas.monSp(m.sp, m.star, m.aspect, m.shiny);
  // every creature frame is made here: from finished art where a form has some (see art.js), drawn otherwise
  atlas.art = {};
  // Stars change a creature's size and nothing else: it is one drawing (or one picture, once it has art), handed over
  // with fewer texels to the art unit so that it stands GROW times as tall. Drawn creatures are rasterised finer as
  // they grow, so a three-star is as crisp as a one-star.
  atlas.monSp = (spId, star, aspect, shiny) => {
    const k = atlas.monKey(spId, star, aspect, shiny);
    if (!frames[k]) { const art = atlas.art[spId], im = art ? art(aspect, shiny, star) : drawCreature(getSpecies(spId), 1, { aspect, shiny, k: TEXELS[star] }); put(k, { ...im, s: im.s / GROW[star] }); }
    return k;
  };
  return atlas;
}
export const ELEM_ICON = Object.fromEntries(ELEMS.map(e => [e, ELEM[e].icon]));
export { CLASSES, mixCol };
