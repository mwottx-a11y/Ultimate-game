# Creature art

Put a PNG here named `<species>.png` (for example `cindkit.png`) and that creature stops drawing itself and
uses the picture instead, everywhere it appears: the overworld, the battle board, portraits and the codex.
Species without a picture carry on being drawn, so art can arrive a few at a time. Species ids are the keys
in `src/data/species.js`. Anomalies have no pictures and are always drawn.

One picture per species is all there is to make. A creature with two or three stars is the same creature,
shown bigger (1.3 and 1.62 times as tall); it does not change shape.

## Where these sixty come from

All sixty are renders of low-poly models that Blender builds from a script, `tools/blender/creatures.py`.
Nothing is modelled by hand: the script reads the bestiary (`tools/blender/species.json`), puts each creature
together from a few kinds of faceted solid by its body plan, colours it with its three colours, dresses it by
its `look` (ears, tail, horns, wings, crest, spikes, pattern, eyes, gem), adds a little of its element beside
it (ice shards, embers, sparks, motes, wisps, grass), lights it from the upper left and renders it. Everything
random is seeded by the species, so a render is repeatable.

```sh
node tools/blender/export-species.mjs                      # after src/data/species.js changes
blender -b -P tools/blender/creatures.py -- all            # every species (about three minutes)
blender -b -P tools/blender/creatures.py -- cindkit rivet  # some of them
```

Inside a running Blender (4.2 or later; made with 5.2): `import creatures; creatures.render(['cindkit'])`,
and `creatures.sheet('sheet.png')` lays every picture out on one sheet to look them over. To change how a
kind of creature looks, change its plan in the script (`beast`, `bird`, `biped`, `golem`, `ghost`, `bug`,
`serpent`, `plant`, `fairy`, `blob`); a species that is more than its plan (the mushroom, the clam, the frog,
the nurse's cap, the grimoire) is named in `VARIANT`.

The same script poses each model and renders its frames of movement (walking, striking, grazing, and its back)
to `art/anim/`: `blender -b -P tools/blender/creatures.py -- anim all`. See `art/anim/README.md`.

## What a picture has to be

For a picture from anywhere else, model or painting:

- transparent background, the creature facing the viewer (these are turned a little to the right, which is the
  way a creature walks when it is not flipped), feet on the bottom edge of the frame;
- the creature fills the height of the frame (width is free; wings may spread). Anything floating beside it
  counts, so keep such things lower than the top of its head;
- lit from the upper left, to match the scenery and the shadows on the ground;
- 288 px tall, with a thin dark outline. The game keeps a picture at 8, 10 and 12 texels to the art unit for
  one, two and three stars (144, 180 and 216 px tall), so that a whole fight fits in the atlas; 288 leaves room
  for that to be raised;
- small. Every picture is built into the single `index.html`. The script writes 256-colour palette PNGs, about
  18 KB each and 1.1 MB for all sixty.

Elemental aspects and shinies are tinted from the same picture.
Pictures are picked up when the game is built (`npm run dev` or `npm run deploy`); nothing is fetched at run time.
