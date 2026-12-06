# Creature art

Put a PNG here named `<species>_<form>.png` (form 1, 2 or 3, for example `cindkit_1.png`) and that creature
stops drawing itself and uses the picture instead, everywhere it appears: the overworld, the battle board,
portraits and the codex. Forms without a picture carry on being drawn, so art can arrive a few at a time.
Species ids are the keys in `src/data/species.js`.

This is where creatures rendered from 3-D models go. For each form:

- transparent background, the creature facing the viewer, feet on the bottom edge of the frame;
- the creature fills the height of the frame (width is free; wings may spread);
- lit from the upper left, to match the scenery and the shadows on the ground;
- 256 px tall is plenty: anything finer than 12 px per art unit is scaled down when it is loaded.

Elemental aspects and shinies are tinted from the same picture, so one render per form is enough.
Pictures are picked up when the game is built (`npm run dev` or `npm run deploy`); nothing is fetched at run time.
