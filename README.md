# Wild Chorus

A monster-taming roguelike auto-battler for a phone held sideways. Walk a wild land, befriend what lives there, field a
team on a hex board and let them fight on the beat while a generative band plays whatever your team is made of.

**Play:** open `index.html` (a single self-contained file; GitHub Pages serves it from the repo root).

| | |
|---|---|
| ![title](docs/title.png) | ![overworld](docs/world.png) |
| ![placing a team](docs/prep.png) | ![battle](docs/battle.png) |

It is laid out for landscape. Upright it still runs, shrunk, and asks you to turn the phone.

## The loop

1. **Explore** a hand-sized zone that runs left to right: tap or drag to walk. Wild packs roam the tall grass,
   rivals guard the road, chests and a shrine hide in side glades, a camp sells supplies, and a Warden bars the
   gate at the eastern end.
2. **Choose, arm and place** your team on your half of a 7×8 hex board (drag up from the bench, tap to
   inspect). **Your tamer level is your team size**: level 2 fields two creatures, level 8 fields eight, and
   eight is the limit. Levels come from battle XP or from training at camp. Creatures themselves have no
   levels: a creature only grows by **evolving**. Before the fight you see the enemy's traits, what each of them
   holds, where their Stalkers will land, and **their plan**: the few things they will do that depend on where
   you stand.
3. **Watch the fight.** Creatures act on their own, eight sim ticks to a beat, and cast on the half-beat.
   Once you press FIGHT the only thing left to you is to tap a foe and mark it as the focus target: the fight is
   won or lost by what you chose before it. When either side is down to its last third the band lets loose
   for the finale.
4. **Collect.** Gold (with interest), XP, loot, and after a wild pack the chance to **befriend** one of
   them with a charm. Three of the same creature at the same star **merge into its next form**, and that is
   the only way a creature gets stronger apart from what it holds.
5. Beat the Warden, take one of three **relics**, and the gate opens to the next land. Five lands make an expedition; after that the
   deep wilds go on for as long as you last. Win or lose, the **Tamers' Lodge** awards ribbons for what you
   bring home (lands crossed, fights won, evolutions, species new to the codex), and trades them for kit that
   every later expedition sets out with. Each win unlocks the next Ascension.

An expedition **saves itself** until it ends: on every change, every few seconds while you walk, and whenever
the game is put away or closed. Come back and CONTINUE picks up where you stood, with a relic or a befriending
you had not yet settled offered again. Closing in the middle of a fight returns you to just before it.

## Three decisions win a fight

Fights are tuned so that an even one is decided by you, not by a stat check. `tools/levers.mjs` measures it:
it takes fights from real expeditions, scales each enemy until the AUTO button wins half the time, then replays
them changing one decision at a time. See *Balance* below for the numbers.

- **Who fights.** Traits wake in pairs, and every element is strong against two others and weak to two
  (1.5× dealt, 0.7× taken the other way). While you carry a creature over the board, each foe is ringed green
  or red for that match-up.
- **What they hold.** Items do a job: fangs, claws and eyes for attackers; orbs and bells for casters; hides,
  shells and talismans for whoever stands in front. A card says who an item suits, and EQUIP BEST follows it.
  Enemies hold items too. The best one a rival, a Warden or a flagged pack holds is shown before the fight as
  the **prize**, and it is what you win.
- **Where they stand.** Foes strike whoever is nearest. Enemy teams come in different formations (massed in
  the middle, on a flank, split, spread wide), Stalkers leap to the far row at the first beat (the landing cells
  are marked), and lines, blasts, cleaves and stuns all depend on who stands beside whom.

## Five rarities, and a partner you do not choose

- Every species is **Common, Uncommon, Rare, Epic or Mythic**. A rarer creature has a stronger body
  (×1, 1.16, 1.36, 1.62, 1.95) and a more steeply stronger ability (×1, 1.2, 1.45, 1.8, 2.3), and an
  anomaly's ability is drawn from a pool its rarity unlocks.
- **Each land leans rarer than the last.** One table decides what you meet in the grass, what the camp sells
  and what your first partner can be; the arrival banner, the camp and the gate all show it.

  | land | Common | Uncommon | Rare | Epic | Mythic |
  |---|---|---|---|---|---|
  | 1 | 70% | 25% | 5% | | |
  | 2 | 45% | 35% | 17% | 3% | |
  | 3 | 28% | 32% | 28% | 10% | 2% |
  | 4 | 18% | 25% | 32% | 19% | 6% |
  | 5 | 10% | 18% | 32% | 28% | 12% |
  | beyond | 5% | 12% | 28% | 32% | 23% |

  Rivals and Wardens draw from one land ahead.
- **Your first partner is random**: drawn by the expedition's seed at the first land's odds from every
  species of that rarity (22 possible partners), so each expedition starts from a different corner of the
  roster. The *Good Omen* upgrade draws it one or two lands further on.

## What makes a build

- **Every creature has one to three traits**: always an element, usually a class, sometimes a tribe. Field two
  or more distinct creatures that share a trait and it wakes; more of them wake stronger tiers.
  - 7 **elements** (Fire, Nature, Volt, Steel, Frost, Arcane, Void), tiers at 2 / 4 / 6. Each is strong against
    two others.
  - 6 **classes** (Bulwark, Striker, Stalker, Seer, Ranger, Mender), tiers mostly at 2 / 4.
  - 4 **tribes** that cut across both, tiers at 2 / 3 / 4, each an attack mechanic: **Pack** (bonus damage to a
    foe a packmate just struck), **Sky** (every fourth attack is a stunning dive), **Titan** (attacks cleave
    everything beside the target), **Spirit** (mana and health whenever anything falls).
  - A creature with a **single trait is Feral**: +20% health and damage, at the price of fitting fewer teams.
    Three-trait creatures are the opposite trade. Aspects and crests can add a trait, never past three.
- **30 hand-specified species**, each with three forms and its own ability, drawn by a procedural sprite
  generator, plus **anomalies**: seeded one-off species that each zone breeds, so the roster never ends.
- **Quirks** (one or two per creature), **aspects** (an extra element, where there is room), **shinies**.
- **Loot**: six rarities, rolled affixes, and legendary powers (echo casts, phoenix, trait emblems, ...).
  Two held items per creature, and an item on the right creature is worth far more than on the wrong one.
- **Relics** (run-wide rules, many of which pay for a way of building: a front row that takes less, a back row
  that hits harder, a creature that holds nothing, an Understudy who comes off the bench), **shrine boons** (splice an element, force an evolution, blood pacts, ...).
- **Your team is the band.** Every element is a genre (Fire metal, Frost jazz, Volt funk, Void synthwave,
  Nature celtic, Steel chip-rock, Arcane baroque, anomalies latin). The mix follows who is on the board, the
  strongest creature calls the tune, and each cast is sung in key.

## How it is built

- **three.js** draws the world at the screen's own resolution (capped at 2x and about three megapixels; the
  battery saver drops it to 1x): instanced billboard sprites that throw their own shadows, a battle board and
  bench built from real six-sided blocks, a ground shaded as flat triangles, bloom and a final grade pass.
  **Phaser 3** draws the HUD and menus on a transparent canvas above it and owns input. Both share one
  procedurally painted 2048-pixel atlas.
- **The look is faceted, not rounded.** Sprites are described as shapes on a coarse grid and rasterised many
  times finer, but every shape is a small solid with flat faces (an 'ellipse' is a cut stone of eight or ten
  sides, a box is bevelled, a triangle is a low pyramid), each face takes one tone from a lamp up and to the
  left, parts in front drop a hard shadow on those behind, and the whole gets one thin outline. Icons are
  hard-edged with cut corners, panels and buttons are flat plates with two corners cut, and text is set in
  Chakra Petch (bundled) with a hard drop shadow. There are no image or audio assets: every sprite is generated
  and every sound is synthesised with WebAudio on the device.
- **Creature art can be replaced a form at a time.** Every creature frame is made in one place
  (`atlas.monSp` in `src/gfx/sprites.js`) and drawn into the world in one place (`World.mon` in
  `src/gfx/world.js`). A PNG dropped in `art/creatures/` as `<species>_<form>.png` is used instead of the drawn
  sprite everywhere that creature appears, which is how renders of 3-D models come in; see
  `art/creatures/README.md`.
- `src/sim/` is DOM-free and deterministic (seeded): `battle.js` (the auto-battler), `run.js` (the
  expedition: zones, catching, merging, shop, loot, relics), `zone.js` (map generation and pathfinding).
- `src/music/` is the generative music engine (song form, genre blending, DJ-style mixer, synth voices).
- `src/gfx/` is the shape rasteriser, the creature generator, the atlas and the three.js renderer.
- `src/ui/` holds the three Phaser scenes (title, overworld, battle) and the shared panels.

## Develop

```sh
npm install
npm run dev        # Vite dev server (entry: dev.html)
npm run sim        # headless bot: node tools/sim.mjs [runs] [ascension] [auto|careless|careful] [hearts] [first seed]
npm run deploy     # single-file build -> index.html at the repo root
npm test           # the rules that must not drift (22 assert-based checks)
node tools/levers.mjs 150      # how far each decision moves an even fight
node tools/tune.mjs 10 400 9   # refit the enemy trim to target win rates
node tools/sheet.mjs out.png   # contact sheet of every species and form
```

## Balance

Measured headlessly at Ascension 0. The bots shop and befriend the same greedy way; what differs is how they
make the three decisions before a fight. Treat these as a yardstick, not as human win rates.

| policy | what it does before each fight | expeditions won | lands cleared |
|---|---|---|---|
| careless | anyone, holding anything, standing anywhere | 0% of 200 | 1.2 |
| autopilot | the AUTO and EQUIP BEST buttons, nothing more | 20% of 400 | 2.4 |
| careful | starts from AUTO, keeps any change that wins more rehearsals | 41% of 80 | 3.5 |

`tools/levers.mjs` isolates each decision. It takes 120 fights from bot expeditions, scales each enemy until
AUTO wins half of them, then changes one decision and leaves the other two on AUTO:

| decision | careless | AUTO | searched |
|---|---|---|---|
| who fights | 18% | 47% | 72% |
| who holds what | 31% (no items at all: 2%) | 48% | 62% |
| where they stand | 46% (front and back swapped: 28%) | 48% | 75% |

AUTO places about as well as chance, and a considered placement is worth the most of the three.

Enemy strength comes from composition first (numbers close to yours, more evolved creatures in later lands,
held items) and then a per-land trim, `TUNE.foeMul`, fitted by `tools/tune.mjs` so that an autopilot given
nine hearts wins nearly every fight in the first land (95% of packs, 90% of rivals, 85% of the Warden) and
after that about 80% of packs, 70% of rivals and 60% of Wardens. It
is fitted with nine hearts rather than the game's five so that late lands suit the teams a better-than-
autopilot player brings there, not only the autopilot's luckiest runs. The trim sits between 0.55 and 1.26
except for the second Warden (1.5), and enemy cards show the resulting numbers.
