// Quirks (one or two per creature, rolled when you meet it), relics (run-wide, from wardens and shrines),
// and what the Tamers' Lodge trades for ribbons between expeditions.
import { ELEMS, CLASSES, TRIBES, ELEM, CLASS, TRIBE } from './core.js';
import { GEAR } from './items.js';

// st: stat mods the sim adds up. flag: behaviour the sim checks by name. w: weight when rolling.
export const QUIRKS = {
  hasty: { name: 'Hasty', d: '+14% attack speed', st: { asPct: 14 }, w: 10 },
  hardy: { name: 'Hardy', d: '+16% health', st: { hpPct: 16 }, w: 10 },
  keen: { name: 'Keen', d: '+14% crit chance', st: { crit: 14 }, w: 10 },
  wise: { name: 'Wise', d: '+22 Power', st: { ap: 22 }, w: 10 },
  fierce: { name: 'Fierce', d: '+14% Attack', st: { adPct: 14 }, w: 10 },
  thick: { name: 'Thick-hided', d: '+22 Armor and Ward', st: { armor: 22, ward: 22 }, w: 10 },
  thirsty: { name: 'Thirsty', d: '10% lifesteal', st: { ls: 10 }, w: 7 },
  eager: { name: 'Eager', d: 'Starts with 35 mana', st: { mana0: 35 }, w: 7 },
  giant: { name: 'Giant', d: '+35% health, -10% attack speed. It is a little big for its stars.', st: { hpPct: 35, asPct: -10 }, scale: 1.12, w: 5 },
  tiny: { name: 'Tiny', d: '+25% attack speed, -15% health. It is a little small for its stars.', st: { asPct: 25, hpPct: -15 }, scale: 0.9, w: 5 },
  volatile: { name: 'Volatile', d: 'Explodes when it falls, for 18% of its max health.', flag: 'volatile', w: 5 },
  lucky: { name: 'Lucky', d: 'Its kills have a 20% chance to drop 1 gold.', flag: 'lucky', w: 4 },
  stubborn: { name: 'Stubborn', d: 'Stuns and chills last half as long on it.', flag: 'stubborn', w: 5 },
  vengeful: { name: 'Vengeful', d: '+30% damage while an ally has fallen.', flag: 'vengeful', w: 5 },
  loner: { name: 'Loner', d: '+25% damage with no ally beside it at the start.', flag: 'loner', w: 4 },
  alpha: { name: 'Alpha', d: '+10% to everything', st: { hpPct: 10, adPct: 10, asPct: 10, ap: 10 }, w: 2, rare: true },
  prodigy: { name: 'Prodigy', d: 'Its ability is 25% stronger.', st: { abPct: 25 }, w: 2, rare: true },
};
export const QUIRK_IDS = Object.keys(QUIRKS);
export function rollQuirks(r, extra = 0) {
  const out = [r.weighted(QUIRK_IDS, id => QUIRKS[id].w)];
  if (r.chance(0.12 + extra)) { const b = r.weighted(QUIRK_IDS.filter(id => id !== out[0] && !(out[0] === 'giant' && id === 'tiny') && !(out[0] === 'tiny' && id === 'giant')), id => QUIRKS[id].w); out.push(b); }
  return out;
}

export const RELICS = {
  bigtent: { name: 'Big Top', d: 'Field one more creature than your level allows (never more than 8).', icon: 'r_tent' },
  heartstone: { name: 'Heartstone', d: '+2 max hearts, and heals 2 now.', icon: 'r_heart' },
  piggy: { name: 'Hollow Gourd', d: 'Interest can reach 5 gold instead of 3.', icon: 'r_gourd' },
  whistle: { name: 'Bone Whistle', d: '+20% befriending chance.', icon: 'r_whistle' },
  clover: { name: 'Four-leaf Clover', get d() { return GEAR.forge ? 'A chest that holds components offers five to choose from instead of three.' : 'Loot is much more likely to be rare.'; }, icon: 'r_clover' },
  vanguard: { name: 'Vanguard Stone', d: 'Creatures placed in your front row take 15% less damage.', icon: 'r_van' },
  perch: { name: 'High Perch', d: 'Creatures placed in your back row deal 18% more damage.', icon: 'r_perch' },
  warhorn: { name: 'War Horn', d: 'Your team opens each battle 35% faster for 4s.', icon: 'r_horn' },
  aegis: { name: 'Aegis Scale', d: 'Your team starts each battle with a 14% shield.', icon: 'r_scale' },
  bloodmoon: { name: 'Blood Moon', d: 'Your team has 9% lifesteal.', icon: 'r_moon' },
  spurs: { name: "Outrider's Spurs", d: 'Creatures placed in the two outermost columns attack 20% faster.', icon: 'r_spurs' },
  fitted: { name: 'Fitted Tack', d: 'A creature holding two items that both suit its role deals 18% more damage.', icon: 'r_fitted' },
  feather: { name: 'Swift Feather', d: '+12% attack speed for your team.', icon: 'r_feather' },
  rations: { name: 'Iron Rations', d: '+13% health for your team.', icon: 'r_ration' },
  understudy: { name: 'Understudy', d: 'The first ally to fall each battle is replaced by your strongest benched creature, at 70% health.', icon: 'r_under' },
  bounty: { name: 'Bounty Board', d: '+2 gold from rivals and wardens.', icon: 'r_board' },
  scholar: { name: "Scholar's Quill", d: '+1 tamer experience from every battle.', icon: 'r_quill' },
  duet: { name: 'Duet', d: 'Befriend two creatures per wild battle.', icon: 'r_duet' },
  prelude: { name: 'Prelude', d: 'Your team starts every battle with 25 mana.', icon: 'r_note' },
  thrift: { name: 'Haggler\'s Coin', d: 'Camp rerolls cost 1 gold.', icon: 'r_coin' },
  prism: { name: 'Type Prism', d: 'Your element advantage hits 80% harder instead of 50%.', icon: 'r_prism' },
  wildheart: { name: 'Wild Heart', d: 'A creature holding no items gains 25% health and damage.', icon: 'r_wild' },
  rainbow: { name: 'Rainbow Thread', d: '+5% damage for each different element you field.', icon: 'r_rainbow' },
  purist: { name: "Purist's Seal", d: 'If your whole team shares an element: +30% damage and health.', icon: 'r_seal' },
  den: { name: 'Den Stone', d: 'Creatures that start with two or more allies beside them open with a 20% shield.', icon: 'r_den' },
  underdog: { name: 'Underdog', d: 'One-star creatures gain 35% health and Attack.', icon: 'r_pup' },
  nursery: { name: 'Nursery', get d() { return GEAR.forge ? 'The first creature you befriend in each land arrives holding a component.' : 'Creatures you befriend arrive holding an item.'; }, icon: 'r_egg' },
  compass: { name: 'Wild Compass', d: 'Every land has one more anomaly and one more chest.', icon: 'r_compass' },
};
for (const e of ELEMS) RELICS['ban_' + e] = { name: ELEM[e].name + ' Banner', d: `Your team counts as having 1 more ${ELEM[e].name} creature.`, icon: 'r_banner', tint: ELEM[e].c, emblem: e };
for (const t of TRIBES) RELICS['ban_' + t] = { name: TRIBE[t].name + ' Banner', d: `Your team counts as having 1 more ${TRIBE[t].name} creature.`, icon: 'r_banner', tint: TRIBE[t].c, emblem: t };
for (const c of CLASSES) RELICS['ban_' + c] = { name: CLASS[c].name + ' Banner', d: `Your team counts as having 1 more ${CLASS[c].name}.`, icon: 'r_banner', tint: CLASS[c].c, emblem: c };
export const RELIC_IDS = Object.keys(RELICS);
// relics that older saves may still hold, and what stands in for them now
export const RELIC_WAS = { metronome: 'vanguard', encore: 'perch', whetstone: 'spurs', lens: 'fitted', glass: 'wildheart', catalyst: 'den', secondwind: 'understudy' };

// Lodge kit: permanent upgrades. cost(rank) in ribbons (save.renown).
export const META = [
  { id: 'purse', name: 'Travel Purse', d: '+2 starting gold per rank.', max: 5, cost: r => 20 + 20 * r },
  { id: 'hearts', name: 'Stout Heart', d: '+1 max heart per rank.', max: 2, cost: r => 120 + 180 * r },
  { id: 'pouch', name: 'Charm Pouch', d: '+2 starting charms per rank.', max: 3, cost: r => 30 + 30 * r },
  { id: 'voice', name: 'Gentle Voice', d: '+5% befriending chance per rank.', max: 4, cost: r => 40 + 40 * r },
  { id: 'luck', name: "Finder's Luck", get d() { return GEAR.forge ? 'A chest of components is 3% likelier to hold a Sigil, per rank.' : 'Loot is rarer, more with each rank.'; }, max: 5, cost: r => 40 + 40 * r },
  { id: 'mentor', name: 'Mentor', d: '+1 starting tamer XP per rank: a third creature sooner.', max: 3, cost: r => 50 + 50 * r },
  { id: 'bench', name: 'Bigger Wagon', d: '+1 bench slot per rank.', max: 2, cost: r => 80 + 120 * r },
  { id: 'bank', name: 'Savings', d: '+1 interest cap per rank.', max: 2, cost: r => 100 + 100 * r },
  { id: 'scout', name: 'Good Omen', d: 'Your first partner is drawn as if one land further on, per rank: rarer, more often.', max: 2, cost: r => 60 + 90 * r },
  { id: 'heirloom', name: 'Heirloom', d: 'Start each expedition with a random relic.', max: 1, cost: () => 400 },
  { id: 'pedigree', name: 'Pedigree', d: 'Your first partner begins with a second quirk.', max: 1, cost: () => 150 },
  { id: 'cellar', name: 'Silver Stash', d: '+1 starting Silver Charm per rank.', max: 3, cost: r => 40 + 50 * r },
];
