# Wild Chorus

A mobile-first monster-taming roguelike auto-battler. Walk a wild land, befriend what lives there, field a
team on a hex board and let them fight on the beat while a generative band plays whatever your team is made of.

**Play:** open `index.html` (a single self-contained file; GitHub Pages serves it from the repo root).

| | | |
|---|---|---|
| ![title](docs/title.png) | ![overworld](docs/world.png) | ![battle](docs/battle.png) |

## The loop

1. **Explore** a hand-sized zone: tap or drag to walk. Wild packs roam the tall grass, rivals guard the road,
   chests and a shrine hide in side glades, a camp sells supplies, and a Warden bars the gate to the next land.
2. **Place** your team on your half of a 5×8 hex board (drag from the bench, tap to inspect). Up to
   `rank + 2` creatures fight; the rest wait on the bench.
3. **Watch the fight.** Creatures act on their own, eight sim ticks to a beat, and cast on the half-beat.
   Damage fills the **DROP** meter: hit it and your team speeds up while the band lets loose. Tap a foe to mark
   it as the focus target.
4. **Collect.** Gold (with interest), rank XP, loot, and after a wild pack the chance to **befriend** one of
   them with a charm. Three of the same creature at the same star **merge into its next form**.
5. Beat the Warden, take one of three **relics**, travel on. Five lands make an expedition; after that the
   deep wilds go on for as long as you last. Renown earned along the way buys permanent upgrades, and each win
   unlocks the next Ascension.

## What makes a build

- **7 elements × 6 classes** as traits (count distinct species: 2 / 4 / 6). Each element is strong against two
  others. Elements: Fire, Nature, Volt, Steel, Frost, Arcane, Void. Classes: Bulwark, Striker, Stalker, Seer,
  Ranger, Mender.
- **30 hand-specified species**, each with three forms and its own ability, drawn by a procedural pixel-art
  generator, plus **anomalies**: seeded one-off species that each zone breeds, so the roster never ends.
- **Quirks** (one or two per creature), **aspects** (a second element), **shinies**.
- **Loot**: six rarities, rolled affixes, and legendary powers (echo casts, phoenix, trait emblems, ...).
  Two held items per creature.
- **Relics** (run-wide rules), **shrine boons** (splice an element, force an evolution, blood pacts, ...).
- **Your team is the band.** Every element is a genre (Fire metal, Frost jazz, Volt funk, Void synthwave,
  Nature celtic, Steel chip-rock, Arcane baroque, anomalies latin). The mix follows who is on the board, the
  strongest creature calls the tune, and each cast is sung in key.

## How it is built

- **three.js** draws the world (instanced billboard sprites over a shader ground, bloom, a final grade pass)
  at a low internal resolution; **Phaser 3** draws the HUD and menus on a transparent canvas above it and owns
  input. Both share one procedurally painted atlas. There are no image or audio assets: every sprite is
  generated and every sound is synthesised with WebAudio on the device.
- `src/sim/` is DOM-free and deterministic (seeded): `battle.js` (the auto-battler), `run.js` (the
  expedition: zones, catching, merging, shop, loot, relics), `zone.js` (map generation and pathfinding).
- `src/music/` is the generative music engine (song form, genre blending, DJ-style mixer, synth voices).
- `src/gfx/` is the pixel rasteriser, the creature generator, the atlas and the three.js renderer.
- `src/ui/` holds the three Phaser scenes (title, overworld, battle) and the shared panels.

## Develop

```sh
npm install
npm run dev        # Vite dev server (entry: dev.html)
npm run sim        # headless balance bot: node tools/sim.mjs [runs] [ascension]
npm run deploy     # single-file build -> index.html at the repo root
node tools/sheet.mjs out.png   # contact sheet of every species and form
```

The balance bot plays whole expeditions with a greedy policy; at the current tuning it wins roughly half its runs at
Ascension 0 and about a third at Ascension 2. Treat those as a relative yardstick, not as human win rates.
