// The texture atlas, drawn in code at boot and shared by three.js and Phaser. Creatures are added on demand
// (a new aspect, a shiny, an anomaly), so the atlas grows as you explore; `atlas.version` ticks when it does.
import { Px, rgb, mixCol } from './pixel.js';
import { drawCreature } from './creature.js';
import { getSpecies } from '../data/species.js';
import { ELEMS, ELEM, CLASSES } from '../data/core.js';

const OUTLINE = 0x14101f;
// string art: letters index a palette; '.' is empty. Mirrored halves are doubled.
const PAL = { k: 0x1a1c2c, w: 0xf4f4f4, a: 0x94b0c2, d: 0x566c86, e: 0x333c57, u: 0xf2c9a0, y: 0xffcd75, o: 0xef7d57, r: 0xb13e53, g: 0x38b764, l: 0xa7f070, b: 0x3b5dc9, c: 0x73eff6, p: 0x5d275d, m: 0xff5ccd, n: 0x8a5a34 };
const mirror = rows => rows.map(r => r + r.split('').reverse().join(''));
function strSprite(rows, pal = {}, outline = true) {
  const h = rows.length, w = Math.max(...rows.map(r => r.length)), o = outline ? 1 : 0, W = w + o * 2, H = h + o * 2, data = new Uint8ClampedArray(W * H * 4);
  const at = (x, y) => (y >= 0 && y < h && x >= 0 && x < rows[y].length && rows[y][x] !== '.' ? rows[y][x] : null);
  const put = (x, y, c, k = 1) => { const i = (y * W + x) * 4, [r, g, b] = rgb(c); data[i] = r * k; data[i + 1] = g * k; data[i + 2] = b * k; data[i + 3] = 255; };
  for (let y = -o; y < h + o; y++) for (let x = -o; x < w + o; x++) {
    const c = at(x, y);
    if (c) put(x + o, y + o, pal[c] ?? PAL[c] ?? 0xff00ff, outline && c !== 'k' && c !== 'w' && (!at(x + 1, y) || !at(x, y + 1)) ? 0.74 : 1);
    else if (o && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) put(x + o, y + o, OUTLINE);
  }
  return { w: W, h: H, data };
}
// people: h hair/hat, H trim, R coat
const PEOPLE = [
  ['....hh', '...hhh', '..hhhh', '.HHHHH', '..uuuu', '..ukuu', '..uuuu', '.RRRRR', 'uRRRRy', '.RRRRR', '..RRRR', '..dddd', '...dd.', '...kk.'],
  ['......', '..hhhh', '.hhhhh', '.hhuuu', '.huuuu', '.hukuu', '..uuuu', '.RRRRR', 'uRRRRH', '.RRRRR', '.RRRRR', '..RRRR', '...dd.', '...kk.'],
  ['...hhh', '..hhhh', '.hhhhh', 'hhHHHH', '..uuuu', '..ukuu', '..uuuu', '..RRRR', 'uRRRRH', '.RRRRR', '..RRRR', '..eeee', '...ee.', '...kk.'],
  ['......', '...hhh', '..hhhh', '..hhhh', '..uuuu', '.hukuu', '.huuuu', '.hRRRR', 'uRRRRR', '.RRRRH', '..RRRR', '..RRRR', '...dd.', '...kk.'],
];
const PEOPLE_PAL = [
  { h: 0x3b5dc9, H: 0xffcd75, R: 0xe8eef4 }, { h: 0xb13e53, H: 0xffcd75, R: 0x38b764 }, { h: 0x5d275d, H: 0x73eff6, R: 0xef7d57 }, { h: 0x333c57, H: 0xff5ccd, R: 0x566c86 },
  { h: 0xffcd75, H: 0xb13e53, R: 0x3b5dc9 }, { h: 0x8a5a34, H: 0xa7f070, R: 0xb13e53 }, { h: 0xf4f4f4, H: 0x9a6bff, R: 0x29366f },
];
// 7x7 glyphs, drawn white and tinted where they are used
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
  seed: ['....ww.', '...w...', '..www..', '.wwwww.', '.wwwww.', '.wwwww.', '..www..'], talisman: ['..www..', '.w...w.', '..w.w..', '...w...', '..www..', '.wwwww.', '..www..'],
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
  i_fang: 'fang', i_claw: 'claw', i_hide: 'hide', i_shell: 'shell', i_talisman: 'talisman', i_orb: 'orb', i_bell: 'bell', i_eye: 'eye', i_collar: 'collar', i_seed: 'seed',
  r_tent: 'tent', r_heart: 'heart', r_gourd: 'coin', r_whistle: 'horn', r_clover: 'leaf', r_metro: 'note', r_encore: 'sound', r_horn: 'horn', r_scale: 'shield', r_moon: 'moon', r_stone: 'sword', r_lens: 'eye',
  r_feather: 'feather', r_ration: 'bag', r_wind: 'feather', r_board: 'book', r_quill: 'feather', r_duet: 'paw', r_note: 'note', r_coin: 'coin', r_prism: 'prism', r_glass: 'gem', r_rainbow: 'star', r_seal: 'lock',
  r_flask: 'flask', r_pup: 'paw', r_egg: 'egg', r_compass: 'compass', r_banner: 'banner', b_splice: 'rift', b_evolve: 'arrow', b_pact: 'skull', b_train: 'book', b_mutate: 'dice',
  heart: 'heart', coin: 'coin', paw: 'paw', bag: 'bag', book: 'book', gear: 'gear', note: 'note', lock: 'lock', x: 'x', check: 'check', bang: 'bang', arrow: 'arrow', root: 'root', star: 'star', tent: 'tent', sound: 'sound', skull: 'skull', sword: 'sword',
};
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

// ---------- scenery, all through the same rasteriser as the creatures ----------
function scenery() {
  const out = {}, P = (w, h) => new Px(w + 2, h + 2);
  { const g = P(22, 28); g.rect(10, 20, 4, 8, 2); g.next().ell(11.5, 14, 9.5, 8, 1); g.next().ell(7, 9, 6, 5.5, 1); g.next().ell(15.5, 8, 6, 5.5, 1); g.next().ell(11, 5, 5, 4, 1); g.over(1, (x, y) => ((x * 7 + y * 13) % 19 === 0 ? 3 : 0)); out.tree = g.render([0x3f8f3f, 0x7a5230, 0x9be36b]); }
  { const g = P(20, 26); g.rect(9, 19, 4, 7, 2); g.next().ell(10.5, 12, 9, 8.5, 1); g.next().ell(10.5, 6.5, 6.5, 5.5, 1); g.over(1, (x, y) => ((x * 5 + y * 11) % 17 === 0 ? 3 : 0)); out.tree2 = g.render([0x2f7f4a, 0x6a4a2a, 0xffd98a]); }
  { const g = P(18, 30); g.rect(8, 24, 3, 6, 2); for (let i = 0; i < 4; i++) g.next().tri(9.5, 1 + i * 5.5, 2 - i * 0.2 + 2, 10 + i * 5.5, 17 + i * 0.2 - 2, 10 + i * 5.5, 1); g.over(1, (x, y) => ((y % 6 === 3 || y % 6 === 4) && (x + y) % 3 !== 0 && Math.abs(x - 9.5) > 1 ? 3 : 0)); out.pine = g.render([0x2a6a6a, 0x5a4030, 0xf4fbff]); }
  { const g = P(20, 28); g.line(10, 27, 10, 9, 1, 3); g.line(10, 18, 3, 9, 1, 1.6); g.line(10, 15, 17, 6, 1, 1.6); g.line(10, 10, 6, 2, 1, 1.4); g.line(10, 10, 14, 1, 1, 1.4); g.line(4, 11, 1, 6, 1); g.line(16, 8, 19, 9, 1); for (const [x, y] of [[3, 8], [17, 5], [6, 2], [14, 1], [10, 20]]) g.set(x, y, 6); out.deadtree = g.render([0x3a2a2a, 0x5a3a30, 0xff7a3d], { glow: 0xffb04d }); }
  { const g = P(16, 30); g.tri(8, 0, 2, 29, 14, 29, 1); g.next().tri(4, 12, 0, 29, 8, 29, 1); g.next().tri(12, 16, 9, 29, 16, 29, 1); g.over(1, (x, y) => (y % 5 === 0 && (x + y) % 2 === 0 ? 2 : (x * 3 + y) % 23 === 0 ? 6 : 0)); out.spire = g.render([0xa88a5a, 0x7a6040, 0xffe14d], { glow: 0xfff7a8 }); }
  { const g = P(20, 28); g.tri(10, 0, 5, 27, 15, 27, 1); g.next().tri(4, 10, 0, 27, 8, 27, 1); g.next().tri(16, 8, 12, 27, 20, 27, 1); g.over(1, (x, y) => ((x + y * 2) % 7 === 0 ? 3 : (x * 5 + y * 3) % 29 === 0 ? 6 : 0)); out.crystaltree = g.render([0x7a4dd0, 0x4a2a8a, 0xff8ad8], { glow: 0xffd0ff }); }
  const rock = (c, glow) => { const g = P(14, 10); g.ell(6.5, 6, 6.5, 4, 1); g.next().ell(9, 4.5, 4, 3.5, 1); g.over(1, (x, y) => ((x * 3 + y * 7) % 13 === 0 ? (glow ? 6 : 2) : 0)); return g.render(c, { glow }); };
  out.rock = rock([0x8a8f9a, 0x6a6f7a, 0xb0b6c0]); out.basalt = rock([0x4a3a3a, 0xff7a3d, 0x6a5050], 0xff9a4d); out.icerock = rock([0xb8e0f8, 0x8ac0e8, 0xffffff]); out.crystal = rock([0x9a6bff, 0x6a3ad0, 0xffc8ff], 0xffd0ff);
  { const g = P(11, 9); for (let i = 0; i < 5; i++) g.next().line(1 + i * 2.2, 8, 0.5 + i * 2.5 + (i % 2 ? 1 : -0.5), 1 + (i % 2) * 2, 1, 1.5); out.tuft = g.render([0xdfe8df, 0xdfe8df, 0xffffff], { outline: 0x24382a }); }
  { const g = P(11, 11); for (let i = 0; i < 6; i++) g.next().line(0.5 + i * 2, 10, i * 2.2 + (i % 2 ? 1.5 : -1), 0 + (i % 3) * 2, 1, 1.5); out.tuft2 = g.render([0xdfe8df, 0xdfe8df, 0xffffff], { outline: 0x24382a }); }
  const flower = c => { const g = P(5, 7); g.line(2, 6, 2, 3, 2); for (const [x, y] of [[1, 2], [3, 2], [2, 1], [2, 3]]) g.set(x + 1, y, 1); g.set(3, 2, 6); return g.render([c, 0x4c8a42, c], { glow: 0xfff1a8, outline: null }); };
  out.flower0 = flower(0xff8ab0); out.flower1 = flower(0xfff7c8); out.flower2 = flower(0x9ad4f6);
  { const g = P(14, 11); g.rect(1, 4, 12, 7, 1); g.next().rect(0, 2, 14, 3, 1); g.over(1, (x, y) => (x === 2 || x === 12 || y === 5 ? 3 : 0)); g.rect(6, 5, 2, 3, 6); out.chest = g.render([0x8a5a34, 0x6a4020, 0xffcd75], { glow: 0xfff7c8 }); }
  { const g = P(14, 12); g.rect(1, 5, 12, 7, 1); g.next().rect(0, 0, 14, 3, 1); g.over(1, (x, y) => (x === 2 || x === 12 ? 3 : 0)); g.rect(2, 4, 10, 2, 5); out.chest_open = g.render([0x8a5a34, 0x6a4020, 0xffcd75]); }
  { const g = P(26, 20); g.tri(13, 0, 0, 19, 26, 19, 1); g.over(1, (x, y) => (Math.floor((x + y * 0.68) / 4) % 2 === 0 && x < 13 ? 2 : Math.floor((26 - x + y * 0.68) / 4) % 2 === 0 && x >= 13 ? 2 : 0)); g.next().tri(13, 9, 9, 19, 17, 19, 5); g.line(13, 0, 13, -2, 3); g.rect(13, 0, 4, 2, 3); out.tent = g.render([0xf4e8d0, 0xd94d5c, 0xffcd75]); }
  { const g = P(9, 9); g.line(1, 8, 7, 6, 2, 1.6); g.line(7, 8, 1, 6, 2, 1.6); g.next().ell(4, 4, 2.5, 3.2, 1); g.ell(4, 4.6, 1.3, 2, 6); g.set(4, 0, 1); out.fire = g.render([0xff7a3d, 0x6a4020, 0xffcd75], { glow: 0xfff1a8, outline: null }); }
  { const g = P(14, 22); g.rect(2, 18, 10, 4, 1); g.next().rect(4, 5, 6, 14, 1); g.next().rect(3, 3, 8, 3, 1); g.next().tri(7, 0, 4, 3, 10, 3, 1); g.over(1, (x, y) => ((x * 3 + y * 5) % 17 === 0 ? 2 : 0)); for (const [x, y] of [[7, 8], [6, 10], [8, 10], [7, 12], [7, 14]]) g.set(x, y, 6); out.shrine = g.render([0x9a9fb0, 0x6a6f8a, 0xc8f4ff], { glow: 0x9af4ff }); }
  { const g = P(26, 30); g.rect(1, 6, 6, 24, 1); g.rect(19, 6, 6, 24, 1); g.next().rect(0, 2, 26, 6, 1); g.next().tri(13, -2, 6, 3, 20, 3, 1); g.over(1, (x, y) => ((x * 5 + y * 3) % 13 === 0 ? 2 : 0)); for (let y = 9; y < 30; y++) for (let x = 7; x < 19; x++) g.set(x + 1, y, (x + y) % 2 ? 5 : 0); g.set(13, 4, 6); g.set(12, 5, 6); g.set(14, 5, 6); out.gate = g.render([0x8a8fa0, 0x5a5f7a, 0xffcd75], { glow: 0xffe14d }); }
  { const g = P(8, 10); g.ell(4, 4, 3.5, 3.5, 1); g.ell(3, 3, 1, 1, 4); g.rect(3, 8, 3, 2, 2); g.line(4, 0, 4, 1, 3); out.charm0 = g.render([0xd9b38c, 0x8a5a34, 0x7ddc5a]); out.charm1 = g.render([0xe8eef4, 0x8a9ab0, 0x73d7f6]); out.charm2 = g.render([0xffd24d, 0xb07a20, 0xff8ad8]); }
  { const g = P(9, 10); g.ell(4.5, 6, 3.5, 3.5, 1); g.line(4, 3, 3, 0, 2, 1.4); g.line(5, 3, 7, 1, 2, 1.4); g.set(3, 5, 4); out.sweetroot = g.render([0xff9a6a, 0x6fb04a, 0xfff1a8]); }
  { const g = P(7, 7); g.ell(3.5, 3.5, 3, 3, 1); g.set(3, 2, 4); g.rect(4, 3, 1, 3, 3); out.coinbig = g.render([0xffcd75, 0xb07a20, 0xb07a20]); }
  return out;
}

export function buildAtlas(doc = typeof document !== 'undefined' ? document : null) {
  const SIZE = 1024, cv = doc.createElement('canvas'); cv.width = cv.height = SIZE;
  const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingEnabled = false;
  const frames = {}, atlas = { canvas: cv, ctx, frames, size: SIZE, version: 0, listeners: [] };
  let cx = 1, cy = 1, rowH = 0;
  let dyn = null;                                       // where the on-demand creature frames begin
  const alloc = (name, w, h) => {
    if (cx + w + 1 > SIZE) { cx = 1; cy += rowH + 1; rowH = 0; }
    if (cy + h + 1 > SIZE && dyn) { for (const k in frames) if (k.startsWith('mon:')) delete frames[k]; ctx.clearRect(0, dyn.y, SIZE, SIZE - dyn.y); cx = 1; cy = dyn.y; rowH = 0; }   // full: forget the creatures and draw them again as they are asked for
    const f = { x: cx, y: cy, w, h }; frames[name] = f; cx += w + 1; rowH = Math.max(rowH, h); return f;
  };
  const put = (name, img) => { if (frames[name]) return frames[name]; const f = alloc(name, img.w, img.h); const id = ctx.createImageData(img.w, img.h); id.data.set(img.data); ctx.putImageData(id, f.x, f.y); if (img.fly) f.fly = true; atlas.version++; for (const l of atlas.listeners) l(name, f); return f; };
  atlas.put = put;
  const sc = scenery(); for (const k in sc) put(k, sc[k]);
  PEOPLE.forEach((rows, i) => PEOPLE_PAL.forEach((pal, j) => put(`npc${i}_${j}`, strSprite(mirror(rows), pal))));
  for (const k in G) put('g_' + k, strSprite(G[k], {}, false));
  for (const k in ICON) if (!frames[k]) frames[k] = frames['g_' + ICON[k]];
  DIGITS.forEach((bits, d) => put('d' + d, strSprite([0, 1, 2, 3, 4].map(r => bits.slice(r * 3, r * 3 + 3).replace(/1/g, 'w').replace(/0/g, '.')))));
  // fx shapes: white, alpha-shaped
  const shape = (name, n, fn, col = [255, 255, 255]) => { const data = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, a = Math.max(0, Math.min(1, fn(Math.hypot(u, v), x, y, u, v))), i = (y * n + x) * 4; data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = Math.round(a * 255); } put(name, { w: n, h: n, data }); };
  const q = (v, n = 5) => Math.round(v * n) / n, hexd = (u, v) => Math.max(Math.abs(u), Math.abs(u) * 0.5 + Math.abs(v) * 0.866);
  shape('glow', 24, d => q(Math.pow(Math.max(0, 1 - d), 1.6), 6));
  shape('orb', 12, d => (d < 0.55 ? 1 : d < 0.95 ? 0.45 : 0));
  shape('ring', 64, d => (d > 0.86 && d < 0.98 ? 1 : d <= 0.86 ? 0.1 * d : 0));
  shape('ringthin', 64, d => (d > 0.92 && d < 0.99 ? 1 : 0));
  shape('disc', 32, d => (d < 0.96 ? 1 : 0));
  shape('px', 4, () => 1);
  shape('soft', 8, d => q(Math.max(0, 1 - d * d), 3));
  shape('shadow', 16, (d, x, y) => (d < 0.95 && ((x + y) & 1) ? 1 : 0), [8, 4, 20]);
  shape('hexfill', 48, (d, x, y, u, v) => (hexd(u, v) < 0.8 ? 1 : 0));
  shape('hexline', 48, (d, x, y, u, v) => { const h = hexd(u, v); return h < 0.82 && h > 0.72 ? 1 : 0; });
  shape('slash', 32, (d, x, y, u, v) => { const a = Math.atan2(v, u); return d > 0.62 && d < 0.95 - Math.abs(a + 0.8) * 0.2 && a > -2.2 && a < 0.6 ? 1 : 0; });
  shape('spark', 16, (d, x, y, u, v) => (Math.abs(u) * Math.abs(v) < 0.02 && d < 0.95 ? 1 : 0));
  shape('beam', 8, (d, x, y, u, v) => q(1 - Math.abs(v), 3));

  // creatures, on demand
  cx = 1; cy += rowH + 1; rowH = 0; dyn = { y: cy };
  atlas.monKey = (spId, star, aspect, shiny) => `mon:${spId}:${star}:${aspect || ''}:${shiny ? 1 : 0}`;
  atlas.mon = m => atlas.monSp(m.sp, m.star, m.aspect, m.shiny);
  atlas.monSp = (spId, star, aspect, shiny) => { const k = atlas.monKey(spId, star, aspect, shiny); if (!frames[k]) put(k, drawCreature(getSpecies(spId), star, { aspect, shiny })); return k; };
  return atlas;
}
export const ELEM_ICON = Object.fromEntries(ELEMS.map(e => [e, ELEM[e].icon]));
export { CLASSES, mixCol };
