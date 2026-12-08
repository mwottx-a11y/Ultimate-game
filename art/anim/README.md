# Frames of movement

One strip per creature (`<species>.png`) and per person (`npc<kind>_<palette>.png`): the same model as its single
picture, posed and rendered several times, side by side. The world plays them. Portraits, the codex, the bench
and the camp go on using the single pictures in `art/creatures/` and `art/things/`.

| strip | frames, left to right |
| --- | --- |
| a creature | `idle w1 w2 atk eat`, then from behind `b bw1 bw2 batk` |
| a person | `idle w1 w2 cmd`, then from behind `b bw1 bw2` |

- `w1`, `w2` are the two steps of a walk; the game plays step, stand, other step, stand.
- `atk` is the strike: a raised paw, spread wings, a fist overhead, a lunge.
- `eat` is the head down at the ground. Out in the wild a creature grazes with it (down, then up to chew) and
  noses along the ground with it while it wanders.
- the frames from behind are what you see of your own side once a fight begins: it turns to face the enemy.
- `cmd` is a person's arm flung out, sending a creature in.

Every frame of a strip is drawn to one scale, in a cell of one size, standing on the bottom edge and centred on
one line, so a strip is simply cut into equal cells (`src/gfx/anim.js` does it, and trims each frame to what it
fills). A creature's strip is 10 pixels to the art unit and a person's 8; the scripts and the game agree on those
two numbers and on the order of the frames, and `npm test` checks that they still do.

A creature or a person without a strip is not animated: it stands, and is moved about, as its single picture.
Anomalies have no strips.

## Where these come from

The creature models are not rigged. Each is a handful of solids, and every solid knows what it belongs to (head,
tail, a leg, a wing). A pose turns each group about a joint, or, for a creature with no joints to speak of (a
snake, a ghost, a blob), bends or squashes the whole of it. The poses are written once per body plan, in `pose()`
in `tools/blender/creatures.py`. People are jointed at the hip, knee, shoulder and elbow (`person()` and `STANCE`
in `tools/blender/things.py`).

```sh
blender -b -P tools/blender/creatures.py -- anim all            # every creature's strip (about ten minutes)
blender -b -P tools/blender/creatures.py -- anim cindkit rivet  # some of them
blender -b -P tools/blender/things.py -- anim npc               # every person's strip
```

Inside a running Blender: `import creatures; creatures.anim(['cindkit'])`, `import things; things.anim(['npc0_0'])`.
