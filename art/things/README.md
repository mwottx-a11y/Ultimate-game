# Item, relic, scenery and people art

Every picture here, and in `art/glyphs/` beside it, stands in for a sprite the game would otherwise draw
itself. The file name is the frame name: `i_fang.png` is the Fang wherever a Fang is shown. Take a picture
away and the game draws that frame again, so the two can be mixed freely.

| what | frames | where |
| --- | --- | --- |
| components | `i_fang i_claw i_orb i_bell i_shell i_hide i_sigil` | `art/things/` |
| forged items | `it_<a>_<b>`, the two components in the order the forge lists them (`it_fang_claw` is the Tidal Fang, `it_orb_sigil` the Arcane Crest) | `art/things/` |
| charms | `charm0 charm1 charm2` | `art/things/` |
| relics and boons | `r_*`, `b_*` (the `icon` of each relic in `src/data/relics.js` and each boon in `src/sim/run.js`) | `art/things/` |
| the world | `tree tree2 pine deadtree spire crystaltree rock basalt icerock crystal flower0-2 chest chest_open tent fire shrine gate coinbig` | `art/things/` |
| people | `npc<kind>_<palette>`, four kinds in seven palettes (their frames of movement are in `art/anim/`) | `art/things/` |
| emblems | `e_*` elements, `t_*` tribes, `c_*` classes, `heart coin paw sword skull r_banner tuft tuft2` | `art/glyphs/` |

The two folders differ in one way. A picture in `art/things/` is in full colour and is shown as it is. A
picture in `art/glyphs/` is white clay: the game tints it, the way it tints the symbol it replaces (a trait
chip is grey until the trait wakes, a banner takes the colour of its trait, grass takes the colour of its
land). So keep a glyph white, shaded only by its facets.

A forged item with no picture falls back to showing its two components side by side, as before. Pure
interface symbols (close, arrows, lock, dice, gear and the like), damage numbers and effects have no
pictures and are always drawn.

## Where these come from

All of them are renders of low-poly models that Blender builds from one script, `tools/blender/things.py`,
with the kit the creatures use (`tools/blender/creatures.py`): the same faceted solids, the same lamp up and
to the left, the same thin outline. Each thing is a short function that puts a few solids together.

```sh
blender -b -P tools/blender/things.py -- all            # every thing (a few minutes)
blender -b -P tools/blender/things.py -- item relic     # whole groups: item relic boon charm prop npc glyph clayprop
blender -b -P tools/blender/things.py -- i_fang r_tent  # some of them
```

Inside a running Blender (4.2 or later; made with 5.2): `import things; things.render(['i_fang'])`, and
`things.sheet('sheet.png')` lays them out on one sheet to look them over.

## What a picture has to be

- transparent background, lit from the upper left;
- an item, relic, boon or emblem fills a square (the game draws it seven art units wide, whatever its size
  in pixels; these are 80, 72 and 56 pixels);
- a prop or a person stands on the bottom edge of the frame and is as tall as the sprite it replaces. The
  game keeps the height of the old sprite, so a taller picture is only sharper, not bigger;
- keep them small. Every picture shares the game's one 2048-pixel atlas with the creatures on screen, and
  `npm test` checks that each component, recipe, charm, relic and boon has one.
