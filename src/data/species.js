// The bestiary. Sixty hand-made creatures, plus anomalies: species generated from a seed,
// different in every expedition. A species is { id, names[3], elem, cls, cost, plan, col[3], look, ab, tribe, feral, traits }.
// `cls` is always the stat block; it is only a trait when the creature is not feral.
import { rng, hashStr, mix32 } from '../rng.js';
import { ELEMS, CLASSES, ELEM, TRIBES } from './core.js';

// id, three names, element, class, cost, body plan, [body, secondary, accent], look overrides, ability
const RAW = [
  // ---- fire
  ['cindkit', ['Cindkit', 'Cinderlynx', 'Pyrelion'], 'fire', 'striker', 1, 'beast', [0xe8622c, 0xffe2a8, 0xffc531], { ears: 'point', tail: 'flame', pattern: 'belly' }, { t: 'strike', name: 'Flame Fang', p: 230, burn: 1 }],
  ['magmite', ['Magmite', 'Magmaul', 'Calderox'], 'fire', 'bulwark', 2, 'golem', [0x5a3a3a, 0xff7a3d, 0xffd24d], { pattern: 'cracks', eyes: 'glow' }, { t: 'taunt', name: 'Molten Shell', p: 300, dur: 4, armor: 50 }],
  ['emberwing', ['Emberwing', 'Flarehawk', 'Solphoenix'], 'fire', 'ranger', 3, 'bird', [0xf2542d, 0xffb347, 0xfff1a8], { crest: 1, tail: 'flame' }, { t: 'volley', name: 'Feather Storm', p: 95, n: 5 }],
  ['wickling', ['Wickling', 'Candrel', 'Infernoir'], 'fire', 'seer', 4, 'ghost', [0xfff1d0, 0xff8a3d, 0xff4d4d], { tail: 'flame', eyes: 'dot', crest: 1 }, { t: 'meteor', name: 'Conflagrate', p: 330, r: 1, burn: 1 }],
  // ---- nature
  ['sproutle', ['Sproutle', 'Bramblet', 'Thornarch'], 'nature', 'bulwark', 1, 'plant', [0x5fb04a, 0xc8f08a, 0xff8ab0], { eyes: 'cute' }, { t: 'slam', name: 'Root Slam', p: 120, stun: 1.25, shield: 160 }],
  ['burrkin', ['Burrkin', 'Quillbur', 'Spinemaul'], 'nature', 'ranger', 1, 'beast', [0x9a6b3f, 0xf0dcb0, 0x6fb04a], { ears: 'round', spikes: 1, tail: 'none', pattern: 'belly' }, { t: 'volley', name: 'Needle Burst', p: 85, n: 3 }],
  ['mossfawn', ['Mossfawn', 'Fernstag', 'Eldergrove'], 'nature', 'mender', 2, 'beast', [0xb89a6a, 0x7ddc5a, 0xfff1a8], { ears: 'long', horns: 2, tail: 'none', pattern: 'spots' }, { t: 'heal', name: 'Verdant Breath', p: 250, n: 2 }],
  ['spindlet', ['Spindlet', 'Venomaw', 'Arachnarch'], 'nature', 'stalker', 3, 'bug', [0x3f7a4a, 0xb8e05a, 0xd94dff], { eyes: 'many' }, { t: 'leap', name: 'Venom Pounce', p: 240, burn: 1 }],
  ['petalisk', ['Petalisk', 'Bloomwyrm', 'Verdragon'], 'nature', 'seer', 5, 'serpent', [0x4aa86a, 0xffa0c8, 0xfff1a8], { crest: 1, wings: 1, horns: 1 }, { t: 'nova', name: 'Overgrowth', p: 170, r: 9, healAllies: 130 }],
  // ---- volt
  ['zapkit', ['Zapkit', 'Voltfox', 'Thundervix'], 'volt', 'stalker', 1, 'beast', [0xffd23d, 0xfff7c8, 0x4d6bff], { ears: 'long', tail: 'bolt', pattern: 'belly' }, { t: 'leap', name: 'Spark Dash', p: 210 }],
  ['buzzlet', ['Buzzlet', 'Dynamoth', 'Tempestra'], 'volt', 'ranger', 2, 'bug', [0xf2c230, 0x3a3a52, 0xc8f4ff], { wings: 2, pattern: 'stripes', fly: 1 }, { t: 'chain', name: 'Static Volley', p: 130, n: 3 }],
  ['ohmling', ['Ohmling', 'Amperoo', 'Gigawatt'], 'volt', 'striker', 3, 'biped', [0xffe14d, 0x2f3a6b, 0x73eff6], { ears: 'long', tail: 'bolt' }, { t: 'frenzy', name: 'Overcharge', as: 70, ls: 15, dur: 5 }],
  ['stormeel', ['Stormeel', 'Arcserpent', 'Raijinn'], 'volt', 'seer', 4, 'serpent', [0x3d5adf, 0xffe14d, 0xffffff], { crest: 1, fly: 1 }, { t: 'line', name: 'Thunderline', p: 290, stun: 0.75 }],
  // ---- steel
  ['rivet', ['Rivet', 'Bolthound', 'Ironmastiff'], 'steel', 'striker', 1, 'beast', [0x8c9bb0, 0xdfe8f2, 0xff7a3d], { ears: 'point', tail: 'thin', pattern: 'plates' }, { t: 'strike', name: 'Iron Jaw', p: 200, stun: 1.25 }],
  ['pinbeak', ['Pinbeak', 'Sawgull', 'Razoravian'], 'steel', 'ranger', 2, 'bird', [0xa9b8c8, 0x5d6b82, 0xffcd75], { crest: 1 }, { t: 'line', name: 'Razor Dive', p: 190 }],
  ['cogling', ['Cogling', 'Gearoth', 'Titanforge'], 'steel', 'bulwark', 3, 'golem', [0x7c8aa0, 0xc8a04a, 0x73eff6], { eyes: 'one', pattern: 'plates' }, { t: 'ward', name: 'Bulwark Protocol', p: 250, n: 3 }],
  ['wrenchit', ['Wrenchit', 'Mechanurse', 'Paragon'], 'steel', 'mender', 4, 'biped', [0xe8eef4, 0xff6b8a, 0x6fe0c8], { ears: 'none', horns: 0, eyes: 'dot', gem: 1 }, { t: 'heal', name: 'Field Repair', p: 210, n: 3, armor: 30 }],
  // ---- frost
  ['chillit', ['Chillit', 'Frostowl', 'Auroracle'], 'frost', 'seer', 1, 'bird', [0xcfeeff, 0x73b8f6, 0xffcd75], { ears: 'point', eyes: 'cute' }, { t: 'bolt', name: 'Ice Shard', p: 250, chill: 30 }],
  ['icecub', ['Icecub', 'Bergbear', 'Avalanchor'], 'frost', 'bulwark', 2, 'beast', [0xf0f8ff, 0x9ad4f6, 0x3b5dc9], { ears: 'round', tail: 'none', pattern: 'belly' }, { t: 'slam', name: 'Avalanche', p: 150, stun: 1.5 }],
  ['snowpup', ['Snowpup', 'Rimewolf', 'Glacierfang'], 'frost', 'striker', 2, 'beast', [0x8fc8f0, 0xf4fbff, 0x2f4a8a], { ears: 'point', tail: 'bush', pattern: 'belly' }, { t: 'strike', name: 'Winter Bite', p: 240, chill: 40 }],
  ['flurrie', ['Flurrie', 'Snowsylph', 'Borealis'], 'frost', 'mender', 3, 'fairy', [0xe8f6ff, 0x9ae0ff, 0xc8a0ff], { wings: 2, fly: 1 }, { t: 'ward', name: 'Aurora Veil', p: 150, n: 9 }],
  ['shiverling', ['Shiverling', 'Hailwraith', 'Cryolich'], 'frost', 'stalker', 4, 'ghost', [0x9ad4f6, 0x3b5dc9, 0xffffff], { eyes: 'glow', horns: 1 }, { t: 'leap', name: 'Cold Snap', p: 270, splashStun: 1 }],
  // ---- arcane
  ['runelet', ['Humlet', 'Chantra', 'Hymnarch'], 'arcane', 'mender', 1, 'blob', [0xff9ad8, 0xfff1a8, 0x73eff6], { gem: 1, fly: 1, eyes: 'cute' }, { t: 'heal', name: 'Mending Hum', p: 230, n: 1 }],
  ['glimmer', ['Glimmer', 'Lumisprite', 'Prismage'], 'arcane', 'seer', 2, 'fairy', [0xffc8ec, 0xfff7c8, 0x73eff6], { wings: 2, fly: 1 }, { t: 'blast', name: 'Dazzle', p: 185, r: 1 }],
  ['tomekin', ['Tomekin', 'Scribbit', 'Grimoire'], 'arcane', 'ranger', 3, 'biped', [0xb06bd9, 0xffe2a8, 0xffcd75], { ears: 'point', horns: 0, gem: 1 }, { t: 'summon', name: 'Ink Familiar', n: 1, hp: 0.5, ad: 0.6 }],
  ['starcub', ['Starcub', 'Novabear', 'Cosmoth'], 'arcane', 'bulwark', 5, 'beast', [0x4a3a8a, 0xff8ad8, 0xfff1a8], { ears: 'round', pattern: 'stars', gem: 1, tail: 'none' }, { t: 'nova', name: 'Star Roar', p: 220, r: 2, stun: 1.5, shield: 400 }],
  // ---- void
  ['gloomlet', ['Gloomlet', 'Shadefang', 'Umbralisk'], 'void', 'stalker', 1, 'beast', [0x5a3d8a, 0x2a1f4a, 0xff5c7a], { ears: 'point', wings: 1, tail: 'thin', eyes: 'glow' }, { t: 'execute', name: 'Shadow Bite', p: 220 }],
  ['hollowisp', ['Hollowisp', 'Nullshade', 'Voidmaw'], 'void', 'seer', 3, 'ghost', [0x3a2a6b, 0x9a6bff, 0x73eff6], { eyes: 'one' }, { t: 'curse', name: 'Hollow Stare', p: 140, vuln: 30, dur: 5 }],
  ['dreglet', ['Dreglet', 'Abyssal', 'Leviathane'], 'void', 'bulwark', 4, 'blob', [0x4a2f7a, 0xff5ccd, 0xc8f4ff], { horns: 2, eyes: 'many', spikes: 1 }, { t: 'drain', name: 'Devour', p: 260, heal: 1 }],
  ['riftling', ['Riftling', 'Rendwraith', 'Oblivion'], 'void', 'striker', 5, 'biped', [0x2a1f4a, 0x9a6bff, 0xff5c7a], { horns: 2, wings: 1, tail: 'thin', eyes: 'glow' }, { t: 'strike', name: 'Annihilate', p: 280, r: 1, stun: 1 }],
  // ---- the second thirty. A bigger bestiary is what makes stars scarce: the camp's stock is drawn from all of it, so the
  // odds that a roll shows the one creature you are collecting halve. These have one name: stars no longer rename anyone.
  // fire
  ['ashpup', ['Ashpup'], 'fire', 'stalker', 1, 'beast', [0x7a6a6a, 0xffc8a0, 0xff5c3d], { ears: 'point', tail: 'bush', pattern: 'belly' }, { t: 'leap', name: 'Cinder Lunge', p: 205, burn: 1 }],
  ['cinderfly', ['Cinderfly'], 'fire', 'seer', 1, 'bug', [0xff8a3d, 0x3a2a2a, 0xffe14d], { wings: 2, fly: 1, eyes: 'dot' }, { t: 'bolt', name: 'Spark Spit', p: 240 }],
  ['hearthling', ['Hearthling'], 'fire', 'mender', 2, 'blob', [0xffb347, 0xfff1a8, 0xff5c3d], { eyes: 'cute', gem: 1 }, { t: 'heal', name: 'Warm Glow', p: 240, n: 2 }],
  ['scorchid', ['Scorchid'], 'fire', 'ranger', 3, 'plant', [0xd9482b, 0xffc04d, 0x5fb04a], { eyes: 'dot' }, { t: 'volley', name: 'Petal Flare', p: 90, n: 5 }],
  ['slagmaw', ['Slagmaw'], 'fire', 'striker', 5, 'serpent', [0x7a2a2a, 0xff8a3d, 0xffe14d], { horns: 2, crest: 1, eyes: 'glow' }, { t: 'strike', name: 'Slag Bite', p: 290, r: 1, burn: 1 }],
  // nature
  ['budlet', ['Budlet'], 'nature', 'mender', 1, 'plant', [0x8fd06a, 0xfff1a8, 0xff9ad8], { eyes: 'cute' }, { t: 'heal', name: 'Sap Drip', p: 225, n: 1 }],
  ['briarhog', ['Briarhog'], 'nature', 'striker', 2, 'beast', [0x3f6b3a, 0xc8e08a, 0xff8ab0], { ears: 'point', spikes: 1, tail: 'thin', pattern: 'stripes' }, { t: 'strike', name: 'Briar Rush', p: 215, r: 1 }],
  ['barkhorn', ['Barkhorn'], 'nature', 'bulwark', 3, 'golem', [0x6b4a2f, 0x7ddc5a, 0xffe2a8], { horns: 2, pattern: 'cracks' }, { t: 'taunt', name: 'Heartwood', p: 320, dur: 4, armor: 50 }],
  ['gladewing', ['Gladewing'], 'nature', 'ranger', 4, 'bird', [0x3f8a4a, 0xf0e08a, 0xff8ab0], { crest: 1 }, { t: 'chain', name: 'Thorn Ricochet', p: 150, n: 4 }],
  // volt
  ['wattlet', ['Wattlet'], 'volt', 'striker', 1, 'biped', [0xffe14d, 0x4d6bff, 0xffffff], { ears: 'long', tail: 'bolt' }, { t: 'frenzy', name: 'Jitters', as: 55, ls: 10, dur: 5 }],
  ['croakwatt', ['Croakwatt'], 'volt', 'bulwark', 2, 'blob', [0x4aa8d9, 0xffe14d, 0xffffff], { eyes: 'dot', spikes: 1 }, { t: 'slam', name: 'Thunderclap', p: 140, stun: 1.25 }],
  ['ampwing', ['Ampwing'], 'volt', 'stalker', 3, 'bird', [0x2f3a6b, 0xffe14d, 0x73eff6], { crest: 1, tail: 'bolt' }, { t: 'leap', name: 'Dive Circuit', p: 245, splashStun: 0.75 }],
  ['coilisk', ['Coilisk'], 'volt', 'mender', 5, 'serpent', [0x73eff6, 0xffe14d, 0xffffff], { crest: 1, gem: 1, fly: 1 }, { t: 'ward', name: 'Charged Aegis', p: 260, n: 9 }],
  // steel
  ['tinhop', ['Tinhop'], 'steel', 'stalker', 1, 'bug', [0xa9b8c8, 0x5d6b82, 0xff7a3d], { eyes: 'dot', pattern: 'plates' }, { t: 'leap', name: 'Spring Heel', p: 200 }],
  ['lodeling', ['Lodeling'], 'steel', 'seer', 2, 'ghost', [0x8c9bb0, 0x3b5dc9, 0xff5c7a], { eyes: 'one' }, { t: 'blast', name: 'Magnet Pulse', p: 180, r: 1 }],
  ['scrapjaw', ['Scrapjaw'], 'steel', 'striker', 3, 'beast', [0x6b7688, 0xc8a04a, 0xff5c3d], { ears: 'point', tail: 'thin', pattern: 'plates' }, { t: 'execute', name: 'Shear', p: 240 }],
  ['glaivern', ['Glaivern'], 'steel', 'ranger', 5, 'bird', [0xdfe8f2, 0x5d6b82, 0x73eff6], { crest: 1, horns: 1 }, { t: 'line', name: 'Glaive Flight', p: 300, stun: 0.75 }],
  // frost
  ['frostmite', ['Frostmite'], 'frost', 'ranger', 1, 'bug', [0xcfeeff, 0x73b8f6, 0x3b5dc9], { eyes: 'many' }, { t: 'volley', name: 'Ice Needles', p: 80, n: 3 }],
  ['driftcap', ['Driftcap'], 'frost', 'seer', 2, 'plant', [0xe8f6ff, 0x9ad4f6, 0xc8a0ff], { eyes: 'dot' }, { t: 'curse', name: 'Numbing Spores', p: 130, vuln: 25, dur: 5 }],
  ['sleetcat', ['Sleetcat'], 'frost', 'stalker', 3, 'beast', [0xdfeefc, 0x8fb8e0, 0xffcd75], { ears: 'point', tail: 'thin', pattern: 'spots' }, { t: 'leap', name: 'Black Ice', p: 235 }],
  ['floehorn', ['Floehorn'], 'frost', 'bulwark', 4, 'beast', [0x2f4a8a, 0xf4fbff, 0x73eff6], { ears: 'none', horns: 2, tail: 'none', pattern: 'plates' }, { t: 'nova', name: 'Glacier Stomp', p: 180, r: 2, stun: 1.25, shield: 300 }],
  // arcane
  ['wandlet', ['Wandlet'], 'arcane', 'seer', 1, 'biped', [0xc8a0ff, 0xfff1a8, 0x73eff6], { ears: 'long', gem: 1 }, { t: 'bolt', name: 'Glint', p: 245 }],
  ['hexpaw', ['Hexpaw'], 'arcane', 'stalker', 2, 'beast', [0x8a5ad9, 0xffc8ec, 0xffcd75], { ears: 'point', tail: 'bush', pattern: 'stars' }, { t: 'execute', name: 'Hexed Claw', p: 215 }],
  ['oraclam', ['Oraclam'], 'arcane', 'bulwark', 3, 'blob', [0xb06bd9, 0xfff1a8, 0x73eff6], { gem: 1, eyes: 'one', spikes: 1 }, { t: 'ward', name: 'Pearl Ward', p: 240, n: 3 }],
  ['lullabat', ['Lullabat'], 'arcane', 'mender', 4, 'fairy', [0x6b4ab0, 0xffc8ec, 0xfff1a8], { wings: 2, fly: 1, ears: 'point' }, { t: 'heal', name: 'Lullaby', p: 200, n: 3 }],
  // void
  ['murkit', ['Murkit'], 'void', 'ranger', 1, 'ghost', [0x6b4a9a, 0x2a1f4a, 0x73eff6], { eyes: 'dot' }, { t: 'volley', name: 'Murk Darts', p: 85, n: 3 }],
  ['nullmoth', ['Nullmoth'], 'void', 'ranger', 2, 'bug', [0x3a2a6b, 0xff5ccd, 0xc8f4ff], { wings: 2, fly: 1, pattern: 'spots' }, { t: 'chain', name: 'Dust of Nothing', p: 125, n: 3 }],
  ['duskhound', ['Duskhound'], 'void', 'striker', 3, 'beast', [0x3a2f5a, 0x9a6bff, 0xff5c7a], { ears: 'point', tail: 'thin', eyes: 'glow' }, { t: 'drain', name: 'Gloam Feast', p: 230, heal: 1 }],
  ['shadeling', ['Shadeling'], 'void', 'mender', 4, 'ghost', [0x9a6bff, 0x3a2a6b, 0xfff1a8], { eyes: 'cute', horns: 1 }, { t: 'ward', name: 'Veil of Dusk', p: 170, n: 9 }],
  ['gravemaw', ['Gravemaw'], 'void', 'stalker', 4, 'serpent', [0x2a1f4a, 0xff5ccd, 0x9a6bff], { horns: 1, eyes: 'glow' }, { t: 'leap', name: 'Undertow', p: 265, splashStun: 1 }],
];

// The third trait, where there is one, and the creatures that answer to no class at all.
const TRIBE_OF = {
  rivet: 'pack', zapkit: 'pack', snowpup: 'pack', gloomlet: 'pack', ashpup: 'pack', briarhog: 'pack', scrapjaw: 'pack', duskhound: 'pack',
  emberwing: 'sky', buzzlet: 'sky', flurrie: 'sky', glimmer: 'sky', cinderfly: 'sky', gladewing: 'sky', ampwing: 'sky', lullabat: 'sky',
  magmite: 'titan', cogling: 'titan', dreglet: 'titan', petalisk: 'titan', barkhorn: 'titan', slagmaw: 'titan', floehorn: 'titan', oraclam: 'titan',
  wickling: 'spirit', hollowisp: 'spirit', shiverling: 'spirit', runelet: 'spirit', hearthling: 'spirit', driftcap: 'spirit', shadeling: 'spirit', lodeling: 'spirit',
};
const FERALS = ['sproutle', 'burrkin', 'icecub', 'stormeel', 'riftling', 'tinhop', 'frostmite', 'murkit', 'croakwatt', 'glaivern'];
const traitsFor = (elem, cls, tribe, feral) => [elem, ...(feral ? [] : [cls]), ...(tribe ? [tribe] : [])];
export const SPECIES = {};
for (const [id, names, elem, cls, cost, plan, col, look, ab] of RAW) { const tribe = TRIBE_OF[id] || null, feral = FERALS.includes(id); SPECIES[id] = { id, names, elem, cls, cost, plan, col, look, ab, tribe, feral, traits: traitsFor(elem, cls, tribe, feral), seed: hashStr(id) }; }
export const SPECIES_IDS = Object.keys(SPECIES);
export const byCost = c => SPECIES_IDS.filter(id => SPECIES[id].cost === c);
// what a tamer may begin with
export const STARTERS = ['cindkit', 'sproutle', 'zapkit', 'rivet', 'chillit', 'runelet', 'gloomlet', 'burrkin'];

// ---------- anomalies ----------
const SYL = {
  fire: ['Pyr', 'Cind', 'Bla', 'Scor', 'Emb', 'Sear', 'Kil', 'Char'], nature: ['Fern', 'Bri', 'Moss', 'Thist', 'Wil', 'Bur', 'Sap', 'Ivy'],
  volt: ['Zip', 'Amp', 'Jol', 'Arc', 'Fiz', 'Volt', 'Zeph', 'Tes'], steel: ['Fer', 'Bolt', 'Cla', 'Riv', 'Chro', 'Gir', 'Tal', 'Ank'],
  frost: ['Rim', 'Gla', 'Fro', 'Sle', 'Bor', 'Hail', 'Niv', 'Cry'], arcane: ['Lum', 'Vis', 'Cha', 'Myr', 'Sol', 'Aur', 'Ori', 'Zel'],
  void: ['Nul', 'Umb', 'Vex', 'Nox', 'Mur', 'Gri', 'Obs', 'Zil'],
};
const MID = ['a', 'i', 'o', 'u', 'e', 'ra', 'li', 'mo', 'ka', 'zu'];
const END1 = ['bit', 'kin', 'let', 'pip', 'nub', 'pup', 'mite', 'ling', 'dot', 'wee'];
const END2 = ['gar', 'dra', 'mor', 'lynx', 'tusk', 'fang', 'wing', 'horn', 'claw', 'drake'];
const END3 = ['arch', 'ragon', 'tyrant', 'lord', 'zilla', 'reign', 'mancer', 'titan', 'nox', 'rex'];
const PLANS = ['beast', 'bird', 'biped', 'golem', 'ghost', 'bug', 'serpent', 'plant', 'fairy', 'blob'];
// What an anomaly may know, by class: [the rarity it takes to learn it, the ability]. Rarer anomalies draw from the stronger end.
const AB_POOL = {
  bulwark: [[1, () => ({ t: 'slam', name: 'Quake', p: 140, stun: 1.5 })], [2, () => ({ t: 'taunt', name: 'Stand Fast', p: 300, dur: 4, armor: 50 })], [2, () => ({ t: 'ward', name: 'Shell Up', p: 240, n: 3 })], [4, () => ({ t: 'nova', name: 'Shockwave', p: 150, r: 2, stun: 1 })]],
  striker: [[1, () => ({ t: 'strike', name: 'Maul', p: 230 })], [1, () => ({ t: 'execute', name: 'Cull', p: 230 })], [2, () => ({ t: 'drain', name: 'Leech Bite', p: 230, heal: 0.8 })], [3, () => ({ t: 'frenzy', name: 'Bloodrush', as: 70, ls: 15, dur: 5 })], [4, () => ({ t: 'strike', name: 'Rend', p: 240, r: 1 })]],
  stalker: [[1, () => ({ t: 'leap', name: 'Ambush', p: 240 })], [1, () => ({ t: 'execute', name: 'Throat Rip', p: 230 })], [3, () => ({ t: 'leap', name: 'Pounce', p: 220, splashStun: 0.75 })]],
  seer: [[1, () => ({ t: 'bolt', name: 'Glare', p: 270 })], [2, () => ({ t: 'blast', name: 'Outburst', p: 190, r: 1 })], [2, () => ({ t: 'line', name: 'Piercing Cry', p: 230 })], [3, () => ({ t: 'chain', name: 'Forked Tongue', p: 140, n: 4 })], [3, () => ({ t: 'curse', name: 'Evil Eye', p: 140, vuln: 30, dur: 5 })], [4, () => ({ t: 'meteor', name: 'Moonhowl', p: 310, r: 1 })]],
  ranger: [[1, () => ({ t: 'volley', name: 'Scatter', p: 90, n: 3 })], [2, () => ({ t: 'chain', name: 'Ricochet', p: 130, n: 3 })], [2, () => ({ t: 'line', name: 'Piercer', p: 200 })], [3, () => ({ t: 'summon', name: 'Call Kin', n: 1, hp: 0.5, ad: 0.6 })], [4, () => ({ t: 'volley', name: 'Barrage', p: 95, n: 5 })]],
  mender: [[1, () => ({ t: 'heal', name: 'Soothe', p: 240, n: 1 })], [2, () => ({ t: 'heal', name: 'Chorus', p: 240, n: 2 })], [3, () => ({ t: 'rally', name: 'War Song', as: 40, dur: 5 })], [4, () => ({ t: 'ward', name: 'Veil', p: 170, n: 9 })]],
};
const abFor = (r, cls, cost) => { const all = AB_POOL[cls], near = all.filter(a => a[0] <= cost && a[0] >= cost - 2); return r.pick(near.length ? near : all.filter(a => a[0] <= cost))[1](); };
const AB_NAME_EL = { fire: 'Ember', nature: 'Thorn', volt: 'Spark', steel: 'Iron', frost: 'Rime', arcane: 'Star', void: 'Null' };
const hsl = (h, s, l) => { h = ((h % 360) + 360) % 360; const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2; const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return (Math.round((r + m) * 255) << 16) | (Math.round((g + m) * 255) << 8) | Math.round((b + m) * 255); };
const EL_HUE = { fire: 18, nature: 110, volt: 50, steel: 212, frost: 196, arcane: 318, void: 262 };

const anomalyCache = new Map();
// An anomaly's id carries its seed: 'x' + 8 hex digits. Same id, same creature, on any device.
export function anomaly(seed, o = {}) {
  const id = 'x' + (seed >>> 0).toString(16).padStart(8, '0');
  if (anomalyCache.has(id)) return anomalyCache.get(id);
  const r = rng(seed), elem = o.elem || r.pick(ELEMS), cls = o.cls || r.pick(CLASSES), cost = o.cost || r.weighted([1, 2, 3, 4, 5], c => [0, 30, 28, 22, 14, 6][c]);
  const stem = r.pick(SYL[elem]) + r.pick(MID);
  const names = [stem + r.pick(END1), stem + r.pick(END2), stem + r.pick(END3)];
  const hue = EL_HUE[elem] + r.range(-22, 22), sat = elem === 'steel' ? 0.2 : r.range(0.5, 0.85);
  const col = [hsl(hue, sat, r.range(0.42, 0.62)), hsl(hue + r.pick([150, 180, 30, -40, 200]), r.range(0.4, 0.8), r.range(0.6, 0.82)), hsl(hue + r.pick([90, 180, 240, 40]), 0.85, 0.68)];
  const ab = abFor(r, cls, cost); ab.name = AB_NAME_EL[elem] + ' ' + ab.name;
  const look = { ears: r.pick(['point', 'round', 'long', 'none']), tail: r.pick(['bush', 'thin', 'none', 'flame', 'bolt']), pattern: r.pick(['belly', 'spots', 'stripes', 'none', 'plates']), eyes: r.pick(['cute', 'dot', 'glow', 'one', 'many', 'cute']), horns: r.int(0, 2), wings: r.chance(0.3) ? r.int(1, 2) : 0, crest: r.chance(0.35) ? 1 : 0, spikes: r.chance(0.25) ? 1 : 0, gem: r.chance(0.3) ? 1 : 0, fly: r.chance(0.2) ? 1 : 0 };
  const r2 = rng(mix32(seed, 0x51ab)), feral = !o.cls && r2.chance(0.16), tribe = !feral && r2.chance(0.42) ? r2.pick(TRIBES) : null;   // its own stream: the look above stays as it was
  const sp = { id, names, elem, cls, cost, plan: r.pick(PLANS), col, look, ab, tribe, feral, traits: traitsFor(elem, cls, tribe, feral), seed: seed >>> 0, anomaly: true };
  anomalyCache.set(id, sp); return sp;
}
export const isAnomalyId = id => typeof id === 'string' && id[0] === 'x' && id.length === 9;
export const getSpecies = id => SPECIES[id] || (isAnomalyId(id) ? anomaly(parseInt(id.slice(1), 16)) : null);
// A creature keeps its name whatever its stars: two and three stars are the same creature grown, not a new one.
// (names[1] and names[2] are what its later forms were called when creatures evolved; they are unused, and kept.)
export const spName = sp => sp.names[0];

// What an ability does, in a sentence. v scales the numbers shown (star, level and Power are applied by the caller).
export function abilityText(ab, v = 1) {
  const p = Math.round((ab.p || 0) * v), rider = (ab.burn ? ' Burns.' : '') + (ab.chill ? ` Chills ${ab.chill}%.` : '') + (ab.stun ? ` Stuns ${ab.stun}s.` : '');
  switch (ab.t) {
    case 'strike': return `Bites for ${p}% Attack${ab.r ? ', cleaving foes beside the target' : ''}.` + rider;
    case 'bolt': return `Hurls a bolt for ${p} magic damage.` + rider;
    case 'blast': return `Blasts the target and foes beside it for ${p} magic damage.` + rider;
    case 'nova': return (ab.r >= 9 ? `Hits every foe for ${p} magic damage.` : `Erupts, hitting foes within ${ab.r} for ${p} magic damage.`) + rider + (ab.healAllies ? ` Heals allies ${Math.round(ab.healAllies * v)}.` : '') + (ab.shield ? ` Shields itself ${Math.round(ab.shield * v)}.` : '');
    case 'line': return `Pierces every foe in a line for ${p} magic damage.` + rider;
    case 'chain': return `Lightning jumps between ${ab.n} foes for ${p} magic damage each.`;
    case 'heal': return `Heals the ${ab.n > 1 ? ab.n + ' most wounded allies' : 'most wounded ally'} for ${p}.` + (ab.armor ? ` +${ab.armor} Armor for 4s.` : '');
    case 'ward': return `Shields ${ab.n >= 9 ? 'every ally' : ab.n + ' allies'} for ${p} for 4s.`;
    case 'rally': return `Rallies the team: +${ab.as}% attack speed for ${ab.dur}s.`;
    case 'slam': return `Slams adjacent foes for ${p} magic damage.` + rider + (ab.shield ? ` Shields itself ${Math.round(ab.shield * v)}.` : '');
    case 'leap': return `Leaps to the weakest foe and strikes for ${p}% Attack, always a crit.` + rider + (ab.splashStun ? ` Freezes foes around it ${ab.splashStun}s.` : '');
    case 'summon': return `Summons ${ab.n > 1 ? ab.n + ' familiars' : 'a familiar'} to fight beside it.`;
    case 'drain': return `Drains ${p} magic damage and heals for ${Math.round(ab.heal * 100)}% of it.`;
    case 'volley': return `Looses ${ab.n} shots at random foes for ${p}% Attack each.`;
    case 'taunt': return `Taunts nearby foes for ${ab.dur}s, gaining a ${p} shield and ${ab.armor} Armor.`;
    case 'frenzy': return `Frenzies for ${ab.dur}s: +${ab.as}% attack speed and ${ab.ls}% lifesteal.`;
    case 'curse': return `Curses the target and foes beside it: ${p} magic damage and +${ab.vuln}% damage taken for ${ab.dur}s.`;
    case 'meteor': return `Calls a meteor on the thickest cluster of foes for ${p} magic damage.` + rider;
    case 'execute': return `Strikes for ${p}% Attack, doubled against foes under 40% health. A kill refunds half its mana.`;
  }
  return '';
}
export { ELEM };
