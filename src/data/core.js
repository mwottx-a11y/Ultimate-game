// Elements, classes and tribes (the three trait families), the type wheel and the trait tiers.

export const ELEMS = ['fire', 'nature', 'volt', 'steel', 'frost', 'arcane', 'void'];
export const ELEM = {
  fire: { name: 'Fire', c: 0xff7a3d, css: '#ff7a3d', icon: 'e_fire' },
  nature: { name: 'Nature', c: 0x7ddc5a, css: '#7ddc5a', icon: 'e_nature' },
  volt: { name: 'Volt', c: 0xffe14d, css: '#ffe14d', icon: 'e_volt' },
  steel: { name: 'Steel', c: 0xb9c8d8, css: '#b9c8d8', icon: 'e_steel' },
  frost: { name: 'Frost', c: 0x73d7f6, css: '#73d7f6', icon: 'e_frost' },
  arcane: { name: 'Arcane', c: 0xff8ad8, css: '#ff8ad8', icon: 'e_arcane' },
  void: { name: 'Void', c: 0x9a6bff, css: '#9a6bff', icon: 'e_void' },
};
// The type wheel: each element beats the next one round the ring and the one three further on, so every
// element has two prey and two predators.
export const beats = (a, b) => { const i = ELEMS.indexOf(a), j = ELEMS.indexOf(b); if (i < 0 || j < 0) return false; const d = (j - i + 7) % 7; return d === 1 || d === 3; };
export const STRONG = 1.5, WEAK = 0.7;
export const typeMul = (atk, def) => (beats(atk, def) ? STRONG : beats(def, atk) ? WEAK : 1);
export const preyOf = e => ELEMS.filter(x => beats(e, x));
export const predatorsOf = e => ELEMS.filter(x => beats(x, e));

export const CLASSES = ['bulwark', 'striker', 'stalker', 'seer', 'ranger', 'mender'];
export const CLASS = {
  bulwark: { name: 'Bulwark', c: 0xd9b38c, css: '#d9b38c', icon: 'c_bulwark', role: 'Front line: tough and slow, it takes the hits.' },
  striker: { name: 'Striker', c: 0xff6b6b, css: '#ff6b6b', icon: 'c_striker', role: 'Front line: a brawler that hits hard up close.' },
  stalker: { name: 'Stalker', c: 0xc77dff, css: '#c77dff', icon: 'c_stalker', role: 'Assassin: frail, leaps at the enemy back line.' },
  seer: { name: 'Seer', c: 0x6fb6ff, css: '#6fb6ff', icon: 'c_seer', role: 'Back line: frail, its ability does the damage.' },
  ranger: { name: 'Ranger', c: 0x9be36b, css: '#9be36b', icon: 'c_ranger', role: 'Back line: frail, shoots fast from range.' },
  mender: { name: 'Mender', c: 0xffd98a, css: '#ffd98a', icon: 'c_mender', role: 'Back line: heals and shields its allies.' },
};

// Tribes cut across elements and classes. A creature has one, two or three traits: always its element,
// usually a class, sometimes a tribe. A creature left with a single trait is Feral and fights harder alone.
export const TRIBES = ['pack', 'sky', 'titan', 'spirit'];
export const TRIBE = {
  pack: { name: 'Pack', c: 0xf0a860, css: '#f0a860', icon: 't_pack' },
  sky: { name: 'Sky', c: 0x9fd8ff, css: '#9fd8ff', icon: 't_sky' },
  titan: { name: 'Titan', c: 0xd98c6a, css: '#d98c6a', icon: 't_titan' },
  spirit: { name: 'Spirit', c: 0x9ff0d8, css: '#9ff0d8', icon: 't_spirit' },
};
export const ALL_TRAITS = [...ELEMS, ...CLASSES, ...TRIBES];
export const TRAIT = { ...ELEM, ...CLASS, ...TRIBE };
export const MAX_TRAITS = 3, FERAL = 20;               // Feral: +20% health and damage for a one-trait creature
export const traitKind = t => (ELEM[t] ? 'Element' : CLASS[t] ? 'Class' : 'Tribe');

// Base stats of a one-cost, one-star, level-1 creature of each class.
export const ARCH = {
  bulwark: { hp: 1150, ad: 34, as: 0.55, range: 1, armor: 60, ward: 45, mana: 90 },
  striker: { hp: 760, ad: 60, as: 0.75, range: 1, armor: 30, ward: 20, mana: 70 },
  stalker: { hp: 500, ad: 70, as: 0.9, range: 1, armor: 12, ward: 12, mana: 55 },
  seer: { hp: 430, ad: 30, as: 0.65, range: 3, armor: 10, ward: 20, mana: 60 },
  ranger: { hp: 450, ad: 62, as: 0.85, range: 3, armor: 10, ward: 10, mana: 80 },
  mender: { hp: 520, ad: 26, as: 0.6, range: 3, armor: 15, ward: 20, mana: 65 },
};
// Five rarities. Each step up is a stronger body and, more steeply, a stronger ability.
export const COST_MUL = [0, 1, 1.16, 1.36, 1.62, 1.95];
export const COST_AB = [0, 1, 1.2, 1.45, 1.8, 2.3];
// Stars: three of a kind make the next. The creature is the same one, grown; nine of a kind is a long road, and pays like one.
export const STAR_MUL = [0, 1, 1.8, 4];
export const STAR_AB = [0, 1, 1.55, 3.2];          // ability magnitude per star
export const RARITY_NAME = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Mythic'];
export const RARITY_C = [0, 0xc9d1dc, 0x6fe07a, 0x5aa2ff, 0xc46bff, 0xffc531];
export const RARITY_CSS = ['', '#c9d1dc', '#6fe07a', '#5aa2ff', '#c46bff', '#ffc531'];

// Trait tiers. `n` = distinct species needed. Numbers are read by sim/battle.js; `d` is the tooltip.
export const TRAITS = {
  fire: { n: [2, 4, 6], v: [1.5, 3, 5], d: v => `Fire creatures' damage sets foes ablaze: ${v}% of max health per second for 3s.` },
  nature: { n: [2, 4, 6], v: [1, 2.2, 4], d: v => `Your whole team regrows ${v}% of max health every second.` },
  volt: { n: [2, 4, 6], v: [[2, 50], [3, 80], [4, 120]], d: v => `Every 3rd attack by a Volt creature arcs to ${v[0]} more foes for ${v[1]}% damage.` },
  steel: { n: [2, 4, 6], v: [20, 45, 90], d: v => `Your team gains ${v} Armor and Ward. Steel creatures gain double.` },
  frost: { n: [2, 4, 6], v: [20, 35, 50], d: (v, i) => `Frost creatures' attacks chill: -${v}% attack speed for 2s.${i >= 1 ? ' Their abilities freeze for 1s.' : ''}` },
  arcane: { n: [2, 4, 6], v: [[15, 2], [35, 4], [70, 7]], d: v => `Your team gains ${v[0]} Power and ${v[1]} mana per second.` },
  void: { n: [2, 4, 6], v: [35, 70, 100], d: v => `Void creatures ignore ${v}% of Armor and Ward.` },
  bulwark: { n: [2, 4], v: [30, 70], d: (v, i) => `Bulwarks gain ${v}% max health.${i >= 1 ? ' Everyone starts with a 15% shield.' : ''}` },
  striker: { n: [2, 4, 6], v: [25, 60, 110], d: v => `Strikers gain ${v}% Attack.` },
  stalker: { n: [2, 4], v: [[25, 20], [55, 60]], d: v => `Stalkers leap to the back line, with +${v[0]}% crit chance and +${v[1]}% crit damage.` },
  seer: { n: [2, 4, 6], v: [30, 70, 130], d: v => `Seers gain ${v} Power.` },
  ranger: { n: [2, 4], v: [25, 60], d: (v, i) => `Rangers gain ${v}% attack speed.${i >= 1 ? ' +1 range.' : ''}` },
  mender: { n: [2, 3, 4], v: [[25, 3], [50, 5], [80, 8]], d: v => `Heals and shields are ${v[0]}% stronger. When a Mender casts, allies heal ${v[1]}% max health.` },
  pack: { n: [2, 3, 4], v: [20, 35, 55], d: v => `Pack creatures hunt together: +${v}% damage to a foe another Pack creature struck in the last 2s.` },
  sky: { n: [2, 3, 4], v: [[60, 0.5], [110, 0.75], [170, 1]], d: v => `Every 4th attack by a Sky creature is a dive: +${v[0]}% damage and a ${v[1]}s stun.` },
  titan: { n: [2, 3, 4], v: [30, 50, 80], d: v => `Titans' attacks cleave: ${v}% of the damage also hits every foe beside the target.` },
  spirit: { n: [2, 3, 4], v: [[15, 5], [25, 8], [40, 12]], d: v => `Whenever a creature falls, each Spirit gains ${v[0]} mana and heals ${v[1]}% of its max health.` },
};
// tier index (-1 = inactive) for a count
export const tierOf = (trait, count) => { const n = TRAITS[trait].n; let t = -1; for (let i = 0; i < n.length; i++) if (count >= n[i]) t = i; return t; };

// Board geometry: pointy hexes in offset rows, seven wide for a phone held sideways. Rows 0..3 are the foe's, 4..7 yours.
export const COLS = 7, ROWS = 8, HALF = 4;
export const HEX_W = 1.12, HEX_H = 0.97;
export const cellX = (c, r) => (c + 0.5 * (r & 1) - (COLS - 0.5) / 2) * HEX_W;
export const cellZ = r => (r - (ROWS - 1) / 2) * HEX_H;
const cube = (c, r) => { const x = c - ((r - (r & 1)) >> 1), z = r; return [x, -x - z, z]; };
export const hexDist = (c1, r1, c2, r2) => { const a = cube(c1, r1), b = cube(c2, r2); return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); };
const NB = [[[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]], [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]]];
export const neighbors = (c, r) => { const out = []; for (const [dc, dr] of NB[r & 1]) { const cc = c + dc, rr = r + dr; if (cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS) out.push([cc, rr]); } return out; };
