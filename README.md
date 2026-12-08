# Wild Chorus

A monster-taming roguelike auto-battler for a phone held sideways. Walk a wild land, befriend what lives there, field a
team on a hex board and let them fight on the beat while a generative band plays whatever your team is made of.

**Play:** open `index.html` (a single self-contained file; GitHub Pages serves it from the repo root).

| | |
|---|---|
| ![title](docs/title.png) | ![overworld](docs/world.png) |
| ![placing a team](docs/prep.png) | ![battle](docs/battle.png) |
| ![party and bag](docs/party.png) | ![recipes](docs/recipes.png) |
| ![a trait in focus](docs/focus.png) | ![camp](docs/camp.png) |

It is laid out for landscape. Upright it still runs, shrunk, and asks you to turn the phone.

## The loop

1. **Explore** a hand-sized zone that runs left to right: tap or drag to walk. Wild packs roam the tall grass,
   rivals guard the road, chests and a shrine hide in side glades, and a Warden bars the gate at the eastern
   end. The **camp** sells creatures and supplies, and opens from a button wherever you stand.
2. **Choose, arm and place** your team on your half of a 7×8 hex board (drag up from the bench, tap to
   inspect). **Your tamer level is your team size**: level 2 fields two creatures, level 8 fields eight, and
   eight is the limit. Levels come from battle XP or from training at camp. Creatures themselves have no
   levels: a creature only grows by **gaining stars**. Before the fight you see the enemy's traits, what each of them
   holds, where their Stalkers will land, and **their plan**: the few things they will do that depend on where
   you stand.
3. **Watch the fight.** Creatures act on their own, eight sim ticks to a beat, and cast on the half-beat.
   Once you press FIGHT the only thing left to you is to tap a foe and mark it as the focus target: the fight is
   won or lost by what you chose before it. When either side is down to its last third the band lets loose
   for the finale.
4. **Collect.** Gold (with interest), XP, now and then a component, and after a wild pack the chance to
   **befriend** one of them with a charm. Creatures are only ever befriended or bought at **one star**. Three
   of the same creature at the same star **merge into one with another star**: the same creature, bigger and
   far stronger, not a new one. That is the only way a creature gets stronger apart from what it holds, and a
   three-star takes nine of a kind.
5. Beat the Warden, take one of three **relics**, and the gate opens to the next land. Five lands make an expedition; after that the
   deep wilds go on for as long as you last. Win or lose, the **Tamers' Lodge** awards ribbons for what you
   bring home (lands crossed, fights won, stars earned, species new to the codex), and trades them for kit that
   every later expedition sets out with. Each win unlocks the next Ascension.

An expedition **saves itself** until it ends: on every change, every few seconds while you walk, and whenever
the game is put away or closed. Come back and CONTINUE picks up where you stood, with a relic, a befriending
or a chest's pick of components you had not yet settled offered again. Closing in the middle of a fight returns you to just before it.

## Three decisions win a fight

Fights are tuned so that an even one is decided by you, not by a stat check. `tools/levers.mjs` measures it:
it takes fights from real expeditions, scales each enemy until the AUTO button wins half the time, then replays
them changing one decision at a time. See *Balance* below for the numbers.

- **Who fights.** Traits wake in pairs, and every element is strong against two others and weak to two
  (1.5× dealt, 0.7× taken the other way). While you carry a creature over the board, each foe is ringed green
  or red for that match-up.
- **What they hold.** Six components (Fang, Claw, Orb, Bell, Shell, Hide), and **any two forge one finished
  item**, always the same one: a Fang and a Claw are a Tidal Fang in every expedition. Nothing about an item is
  rolled, so the right item for a creature can be planned and worked toward, and the luck is only in which
  components turn up. See *The forge* below. Tamers hold finished items too, and the component a Warden, the
  last rival on the road or an alpha pack carries is shown before the fight as the **prize**.
- **Where they stand.** Foes strike whoever is nearest. Enemy teams come in different formations (massed in
  the middle, on a flank, split, spread wide), Stalkers leap to the far row at the first beat (the landing cells
  are marked), and lines, blasts, cleaves and stuns all depend on who stands beside whom.

## Reading the board

With sixty species drawn on ten body plans, looks alone do not say what a creature does. So:

- **Every portrait carries its traits in its corners**: stars top left, element top right, **class bottom right**
  (grey for a Feral creature, whose class is no trait) and tribe bottom left. The border is its rarity.
- **On the board each creature wears its class on a plate at its feet**, in the fight as well, and before the
  fight its **name** underneath in its rarity's colour (NAMES turns the names off). Bench slots show class and stars.
- **One tap reads, two taps open.** Tap any creature, yours or theirs, and a strip under the title gives its
  name, traits, health, attack and ability; tap another and the strip changes. Tap the same one again, or the
  strip, for the full card. Tap empty ground to put it away.
- **Tap a trait** in either column and everyone on the board who carries it is ringed in its colour while the
  rest stand back, and the strip says what the trait does at your count. Tap again for every tier and a list
  of your creatures that carry it. A trait that wakes or climbs a tier while you arrange says so.
- **The camp says what a creature would do for you**: under each one for sale, the trait it would wake or
  raise on the team you are fielding ("Seer 2!") or else the one it adds to ("Frost 3/4"), and above it how
  many copies you hold toward its next star.
- **In the fight a damage meter** down the right ranks your creatures by damage dealt, live.
- Each class card and creature card says in a line what the class is for (front line, back line, assassin, healer).

## Stars

A creature has one, two or three stars, and you can tell which by looking: a two-star stands 1.3 times as tall
and a three-star 1.6 times, and nothing else about it changes. On the board that is the only sign (no pips
over heads); portraits, cards and the bench row under the board show the stars as pips.

| stars | made from | health and attack | ability |
|---|---|---|---|
| ★ | found or bought | ×1 | ×1 |
| ★★ | three ★ | ×1.8 | ×1.55 |
| ★★★ | three ★★ (nine ★) | ×4 | ×3.2 |

Only one-star creatures can be befriended or bought. A wild pack may field two- and three-star creatures, but
whoever you charm joins you with one star and empty paws. Three stars used to be something you could find;
now they are something you build, which is why they are worth more than twice a two-star.

## The forge

There are six components and one rare one. Each is a plain stat on its own, and a creature may hold one
loose. Hand it a second and the two are forged into the item they make, for good (you are shown the result
and asked first). Two can also be forged straight from the bag. A finished item is the sum of its two
components plus one thing of its own.

| | Fang +18% Attack | Claw +15% Speed | Orb +22 Power | Bell +15 Mana | Shell +22 Armor, Ward | Hide +20% Health |
|---|---|---|---|---|---|---|
| **Fang** | Titanbane | Tidal Fang | Predator's Eye | Reaper's Toll | Leech Tooth | Last Stand |
| **Claw** | | Rising Tempo | Stormcaller | Far Reach | Midas Paw | Quickened Pulse |
| **Orb** | | | Star Core | Mimic's Tongue | Winter's Grip | Mirror Shard |
| **Bell** | | | | Overture | Shield Oath | Phoenix Plume |
| **Shell** | | | | | Thornback | Bedrock Plate |
| **Hide** | | | | | | Evergreen Pelt |

The seventh, the **Sigil**, does nothing alone. Forged with a component it becomes a crest that gives its
holder an element (Fang Fire, Claw Volt, Orb Arcane, Bell Nature, Shell Steel, Hide Frost; two Sigils, Void),
which is how a trait gets woken that the team is one short of. A crest works on any creature, one that already
has three traits included, so a creature holding two crests can count for five. RECIPES, in the party screen
and on every item card, lists what each pairing does.

A creature has two paws, so at most two finished items. Finished items can be taken off and handed to someone
else at will; they never come apart. EQUIP BEST fills empty paws from the bag and never forges: what to make
is the decision.

Components are scarce, and always come from the same places, about five in a land:

- the **Warden** (and every second Warden also carries a Sigil);
- the **last rival** on the road;
- the leader of each **alpha pack**;
- **one chest** in each land, which offers three to choose from;
- the **camp**, which sells one in each land (NEW STOCK changes which);
- a **Blood Pact** at a shrine: a heart for a Sigil.

The loot ladder this replaced (random drops in six rarities with levels, affixes and legendary powers) is
still in `src/data/items.js` and `src/sim/run.js`, switched off by `GEAR.forge`. Set it to `false` and the
game deals random loot again; a test keeps that path working.

## Five rarities, and a partner you do not choose

- Every species is **Common, Uncommon, Rare, Epic or Mythic**. A rarer creature has a stronger body
  (×1, 1.16, 1.36, 1.62, 1.95) and a more steeply stronger ability (×1, 1.2, 1.45, 1.8, 2.3), and an
  anomaly's ability is drawn from a pool its rarity unlocks.
- **Each land leans rarer than the last.** This table decides what you meet in the grass, who the tamers
  field and what your first partner can be; the arrival banner and the gate show it.

  | land | Common | Uncommon | Rare | Epic | Mythic |
  |---|---|---|---|---|---|
  | 1 | 70% | 25% | 5% | | |
  | 2 | 45% | 35% | 17% | 3% | |
  | 3 | 28% | 32% | 28% | 10% | 2% |
  | 4 | 18% | 25% | 32% | 19% | 6% |
  | 5 | 10% | 18% | 32% | 28% | 12% |
  | beyond | 5% | 12% | 28% | 32% | 23% |

  Rivals and Wardens draw from one land ahead.
- **What the camp sells goes by your level, not the land.** Level is how many creatures you field, and it is
  also how rare the camp's stock is. Training buys a bigger team and rarer stock; holding back keeps the stock
  common, which is how a Common creature finds its nine copies. The camp shows the odds for your level.

  | level | Common | Uncommon | Rare | Epic | Mythic |
  |---|---|---|---|---|---|
  | 2 | 75% | 25% | | | |
  | 3 | 72% | 25% | 3% | | |
  | 4 | 64% | 28% | 8% | | |
  | 5 | 54% | 30% | 14% | 2% | |
  | 6 | 40% | 32% | 21% | 6% | 1% |
  | 7 | 22% | 28% | 31% | 15% | 4% |
  | 8 | 10% | 18% | 32% | 28% | 12% |

  Fights give experience too (2 for a pack, 3 for a rival, 5 for a Warden), so nobody stays at level 2: a
  tamer who buys no levels is about level 4 after the first land and between 6 and 7 after the last, against
  5 and 8 for one who trains whenever there is gold for it.
- **The camp's creatures change, free, after every fight**, won or lost. **FREEZE** keeps the ones on show
  instead, for a tamer who is short of gold or saving for interest; they stay until thawed or until NEW STOCK
  (2 gold) is paid for, and they come along through the gate. The CAMP button says when there is new stock.
- **Your first partner is random**: drawn by the expedition's seed at the first land's odds from every
  species of that rarity (44 possible partners), so each expedition starts from a different corner of the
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
    Three-trait creatures are the opposite trade. An aspect can add a trait, never past three; a crest adds
    one to whoever holds it, three traits or not.
- **60 hand-specified species**, each with its own ability and its own rendered model, plus **anomalies**:
  seeded one-off species that each zone breeds and a procedural sprite generator draws, so the roster never ends.
- **Quirks** (one or two per creature), **aspects** (an extra element, where there is room), **shinies**.
- **Items**: 6 components, 21 forged items and 7 crests, two held per creature, and an item on the right
  creature is worth far more than on the wrong one.
- **Relics** (run-wide rules, many of which pay for a way of building: a front row that takes less, a back row
  that hits harder, a creature that holds nothing, an Understudy who comes off the bench), **shrine boons** (splice an element, a free star, blood pacts, ...).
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
  Chakra Petch (bundled) with a hard drop shadow. Interface symbols, damage numbers, effects and anomalies are
  generated on the device, and every sound is synthesised with WebAudio; there are no audio assets.
- **The sixty species are renders of low-poly models**, one picture each in `art/creatures/`. Blender builds
  every model from a script (`tools/blender/creatures.py`) out of the same facts the drawn sprites used: the
  body plan, the three colours and the `look`. So they keep the faceted look, lit from the upper left with one
  thin outline, and gain real ears, tails, wings, armour and eyes. Anomalies, which are endless, are still
  drawn by the sprite generator.

  ![the sixty](docs/creatures.png)

- **Creature art can be replaced a species at a time.** Every creature frame is made in one place
  (`atlas.monSp` in `src/gfx/sprites.js`) and drawn into the world in one place (`World.mon` in
  `src/gfx/world.js`). A PNG in `art/creatures/` as `<species>.png` is used instead of the drawn sprite
  everywhere that creature appears; take one away and the creature draws itself again. Since stars only change
  size, one picture (or one model) per species is all there is to make; see `art/creatures/README.md`.
- **Everything else you can pick up or walk past is a render too.** `tools/blender/things.py` builds 144 more
  models with the same solids, lights and outline: the seven components, all twenty-eight forged items (each
  has a picture of its own, made of the two things it is forged from, so a Tidal Fang is a trident with a wave
  and a crest is a shield bearing its element), the charms, every relic and boon, the trees, rocks, flowers,
  chests, tent, fire, shrine and gate of the overworld, and the tamers and wardens. They are in `art/things/`
  in full colour. The emblems the game tints (elements, tribes, classes, heart, coin, paw, banner, grass) are
  modelled in white clay and are in `art/glyphs/`. A picture replaces the drawn sprite of the same frame name;
  take it away and the game draws that sprite itself again. See `art/things/README.md`.
- **Creatures and people move through rendered frames.** Each has a strip in `art/anim/`: its model posed and
  rendered standing, at two steps of a walk, striking, and head down to the ground, and again from behind.
  Out in the wild, creatures wander, nose along the ground and graze; your partner trots after you and you
  walk, with your back showing when you head up the screen; a rival flings out an arm when they spot you. On
  the board everyone faces you while you set up. When the fight begins your side turns to face the enemy, so
  you watch its backs, and each attack is a strike frame. The strips have an atlas of their own
  (`src/gfx/anim.js`), filled as frames are first drawn. See `art/anim/README.md`.

  ![the things](docs/things.png)

- `src/sim/` is DOM-free and deterministic (seeded): `battle.js` (the auto-battler), `run.js` (the
  expedition: zones, catching, merging, shop, the forge, relics), `zone.js` (map generation and pathfinding).
- `src/music/` is the generative music engine (song form, genre blending, DJ-style mixer, synth voices).
- `src/gfx/` is the shape rasteriser, the creature generator, the two atlases (pictures, and frames of movement)
  and the three.js renderer.
- `src/ui/` holds the three Phaser scenes (title, overworld, battle) and the shared panels.

## Develop

```sh
npm install
npm run dev        # Vite dev server (entry: dev.html)
npm run sim        # headless bot: node tools/sim.mjs [runs] [ascension] [auto|careless|careful] [hearts] [first seed]
npm run deploy     # single-file build -> index.html at the repo root
npm test           # the rules that must not drift (32 assert-based checks)
node tools/levers.mjs 150      # how far each decision moves an even fight
node tools/tune.mjs 10 400 9   # refit the enemy trim to target win rates
node tools/sheet.mjs out.png   # contact sheet of every species as the generator draws it, at its three sizes
blender -b -P tools/blender/creatures.py -- all   # render the sixty pictures again (see art/creatures/README.md)
blender -b -P tools/blender/things.py -- all      # render the items, relics, scenery, people and emblems again
blender -b -P tools/blender/creatures.py -- anim all   # render every creature's frames of movement again (art/anim/)
blender -b -P tools/blender/things.py -- anim npc      # and every person's
```

## Balance

Measured headlessly at Ascension 0. The bots shop and befriend the same greedy way; what differs is how they
make the three decisions before a fight. Treat these as a yardstick, not as human win rates.

| policy | what it does before each fight | expeditions won | lands cleared |
|---|---|---|---|
| careless | anyone, standing anywhere, components handed out (and so forged) at random | 2% of 200 | 1.3 |
| autopilot | the AUTO button, and each creature forging the item of its own trade | 20% of 400 | 2.4 |
| careful | starts from that, keeps any change that wins more rehearsals | 56% of 80 | 3.8 |

The autopilot here forges; the game's AUTO button does not (it places the team and hands out what already
exists), so pressing AUTO and nothing else does worse than the middle row.

An expedition hands out about 29 components (4 in the first land, 6 in each later one), which is 13 or 14
finished items by the last Warden for a team of eight with sixteen paws.

How hard a three-star is depends on how big the bestiary is, because the camp's stock is drawn from all of
it: four creatures a roll, 2 gold a roll, no limit on stock. With thirty species a bot that rolled for its two
commonest species before buying levels (`COLLECT=2`) had its first three-star in the second land, 3.3 of them
by the fifth, and won 20% of expeditions against 11% for the bot that never rolls: rolling was the best use
of gold and three stars were cheap. The roster was doubled to sixty to fix that. On the same seeds:

| bot (300 expeditions each) | 30 species: won | ★★★ by land 5 | 60 species: won | ★★★ by land 5 |
|---|---|---|---|---|
| plain: buys what is shown, never rolls for a species | 11% | 0 | 13% | 0 |
| patient (`COLLECT=3`): levels first, spare gold rolls for what it owns | 14% | 0.95 | 12% | 0.11 |
| all-in (`COLLECT=2`): rolls for its two commonest species before levels | 20% | 3.3 | 6% | 1.3 |

(Measured with one stock a land and the land's odds, as the camp then was.) So a
three-star is now something a tamer has to commit an expedition's gold to, and a bot that commits blindly
loses by it. The bots choose which species to chase by head-count alone, so this is a floor on what chasing
is worth, not a measurement of a player who picks a good creature and a good moment. The cost falls on two-
stars as well: the plain bot ends a won expedition with about five where it used to have seven.

Two rules were then added to make a patient three-star possible. The camp's stock goes by the tamer's level
instead of the land, so holding back keeps Common creatures on show; and the camp's creatures change free
after every fight, with FREEZE to keep a stock that cannot yet be paid for. The first did little alone: fights
lift a tamer to level 6 or 7 whatever they do, and at level 4 a roll shows a given Common creature only about
one time in six, so the eight copies still to find cost about fifty rolls. The second supplies those rolls:
some thirty-five free ones in a full expedition. With both, and the enemy trim refitted (300 expeditions each,
same seeds):

| bot | won | ★★★ by land 5 |
|---|---|---|
| plain: buys what is shown, never collects | 23% | 0 |
| one pet (`COLLECT=5`): plays as the plain bot, and also takes every copy shown of the Common or Uncommon creature it holds most of, freezing when it cannot pay | 23% | 0.56 |
| slow roll (`COLLECT=4`): rolls for two such creatures with gold above 20 and buys no level until two are three-stars | 8% | 0.88 |
| all-in (`COLLECT=2`): rolls for its two commonest species before anything else | 6% | 1.5 |

Following one common creature through the free stock now costs nothing measurable and ends in a three-star
in about half the expeditions that reach the last land. Putting the expedition's gold into rolls still loses.
The bots that commit do so crudely (they never stop to level, and choose by head-count), so their rows are a
floor on committing, not a verdict on it. Free stock also helps everyone who is not collecting: the plain bot
ends with seven or eight two-stars where it had five.

`tools/levers.mjs` isolates each decision. It takes 120 fights from bot expeditions, scales each enemy until
AUTO wins half of them, then changes one decision and leaves the other two on AUTO:

| decision | careless | AUTO | searched |
|---|---|---|---|
| who fights | 21% | 50% | 73% |
| who holds what | 49% (no items at all: 9%) | 54% | 67% |
| where they stand | 42% (front and back swapped: 32%) | 52% | 73% |

Who fights and where they stand are worth about the same; who holds what a little less. 'Who holds what' moves finished items between holders; it does not
re-forge them, so the choice of recipe, which is the larger half of the item decision, is not in that number.

Enemy strength comes from composition first (numbers close to yours, more stars in later lands, finished
items on tamers: as many as the land's number for a rival, one more for a Warden) and then a per-land trim, `TUNE.foeMul`, fitted by `tools/tune.mjs` so that an autopilot given
nine hearts wins nearly every fight in the first land (95% of packs, 90% of rivals, 85% of the Warden) and
after that about 80% of packs, 70% of rivals and 60% of Wardens. It
is fitted with nine hearts rather than the game's five so that late lands suit the teams a better-than-
autopilot player brings there, not only the autopilot's luckiest runs. The trim sits between 0.74 and 0.93
after the first land (0.54 to 0.68 in it) except for the second land's rivals (1.23), and enemy cards show
the resulting numbers. Since stars can no longer be found, foes carry fewer of them than they used to: about
one creature in four has two stars in the second land and one in two by the fifth, three stars are rare, and
a Warden's own creature is a two-star.
