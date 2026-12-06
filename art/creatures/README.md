# Creature art

Put a PNG here named `<species>.png` (for example `cindkit.png`) and that creature stops drawing itself and
uses the picture instead, everywhere it appears: the overworld, the battle board, portraits and the codex.
Species without a picture carry on being drawn, so art can arrive a few at a time. Species ids are the keys
in `src/data/species.js`.

One picture per species is all there is to make. A creature with two or three stars is the same creature,
shown bigger (1.3 and 1.62 times as tall); it does not change shape.

This is where creatures rendered from 3-D models go. For each species:

- transparent background, the creature facing the viewer, feet on the bottom edge of the frame;
- the creature fills the height of the frame (width is free; wings may spread);
- lit from the upper left, to match the scenery and the shadows on the ground;
- 288 px tall is the most that is used (16 px per art unit): three-star creatures are drawn large, so render
  at that size and not smaller. Anything finer is scaled down when it is loaded.

Elemental aspects and shinies are tinted from the same picture.
Pictures are picked up when the game is built (`npm run dev` or `npm run deploy`); nothing is fetched at run time.
