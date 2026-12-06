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
2. **Place** your team on your half of a 7×8 hex board (drag up from the bench, tap to inspect). **Your tamer
   level is your team size**: level 2 fields two creatures, level 8 fields eight, and eight is the limit. Levels
   come from battle XP or from training at camp; the camp also stocks rarer creatures the higher your level.
   Creatures themselves have no levels: a creature only grows by **evolving**.
3. **Watch the fight.** Creatures act on their own, eight sim ticks to a beat, and cast on the half-beat.
   Damage fills the **DROP** meter: hit it and your team speeds up while the band lets loose. Tap a foe to mark
   it as the focus target.
4. **Collect.** Gold (with interest), XP, loot, and after a wild pack the chance to **befriend** one of
   them with a charm. Three of the same creature at the same star **merge into its next form**, and that is
   the only way a creature gets stronger apart from what it holds.
5. Beat the Warden, take one of three **relics**, and the gate opens to the next land. Five lands make an expedition; after that the
   deep wilds go on for as long as you last. Renown earned along the way buys permanent upgrades, and each win
   unlocks the next Ascension.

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
  Two held items per creature.
- **Relics** (run-wide rules), **shrine boons** (splice an element, force an evolution, blood pacts, ...).
- **Your team is the band.** Every element is a genre (Fire metal, Frost jazz, Volt funk, Void synthwave,
  Nature celtic, Steel chip-rock, Arcane baroque, anomalies latin). The mix follows who is on the board, the
  strongest creature calls the tune, and each cast is sung in key.

## How it is built

- **three.js** draws the world (instanced billboard sprites over a shader ground, bloom, a final grade pass)
  at the screen's own resolution (capped at 2x and about three megapixels; the battery saver drops it to 1x);
  **Phaser 3** draws the HUD and menus on a transparent canvas above it and owns input. Both share one
  procedurally painted 2048-pixel atlas: sprites are described as shapes on a coarse grid, rasterised four to
  eight times finer with anti-aliased edges, then cel-shaded and outlined. Text is set in Nunito, bundled. There are no image or audio assets: every sprite is
  generated and every sound is synthesised with WebAudio on the device.
- `src/sim/` is DOM-free and deterministic (seeded): `battle.js` (the auto-battler), `run.js` (the
  expedition: zones, catching, merging, shop, loot, relics), `zone.js` (map generation and pathfinding).
- `src/music/` is the generative music engine (song form, genre blending, DJ-style mixer, synth voices).
- `src/gfx/` is the shape rasteriser, the creature generator, the atlas and the three.js renderer.
- `src/ui/` holds the three Phaser scenes (title, overworld, battle) and the shared panels.

## Develop

```sh
npm install
npm run dev        # Vite dev server (entry: dev.html)
npm run sim        # headless balance bot: node tools/sim.mjs [runs] [ascension]
npm run deploy     # single-file build -> index.html at the repo root
npm test           # the rules that must not drift (16 assert-based checks)
node tools/sheet.mjs out.png   # contact sheet of every species and form
```

The balance bot plays whole expeditions with a greedy policy; at the current tuning it wins roughly half its runs at
Ascension 0 and about a third at Ascension 2. Treat those as a relative yardstick, not as human win rates.
