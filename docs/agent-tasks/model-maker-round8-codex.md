# Model Maker round 8: Codex work order

Status: **draft, waiting for the owner's yes.** Do not start until the owner hands it over.
Design: Claude Code. Build: Codex ("astra"). Review: Claude Code.
Written: 4 December 2026.

Everything below is decided. Build it as written, not an alternative. If an item cannot be built as
written, stop **that item**, write why in the report, and continue with the rest. Never fill a gap
with your own design, and never change a pass check to make it pass.

## The owner's words

Every request, word for word, with the date and the plain reading, is in
[the wish list](model-maker-wishlist.md). That file is part of this order. Read it in full before
starting. Where this order and the wish list differ, this order wins; where the order is silent,
stop and report, do not guess.

What the batch has to achieve, in his words:

> I need to be able to do all this but in an RPG game like design.

> ogre should be able to look like an ogre, human like a footman (minus helm and detailed armor),
> orc to grunt etc. [...] I dont expect to get a footman unless I have more tools access via forge -
> but it has to be ready to become one

> make sure all the propertions are accounted for - e.g SD models, Herrdave and Gluma - thats the
> stadnard.

## Inputs

- Start from branch `claude/model-maker` at the commit that contains this file. It equals `main`
  plus this order, the wish list and the new AGENTS.md rule.
- Read first, in this order: [AGENTS.md](../../AGENTS.md) (note the new standing rule "slow work
  shows it is working"), [testing rules](../TESTING-RULES.md),
  [architecture rules](../ARCHITECTURE.md), then [model-maker.md](model-maker.md) from
  "Round 2 ... what the code is now" to the end (rounds 3 to 7 describe the code as it is; the
  chapters above are history; where they disagree with the code, the code is right).
- Code:
  - `src/model-maker-params.js`: `BODY_PARTS`, `SEAMS`, `BODY_PARAMS` (rows
    `[part, key, label, min, max, step, tooltip, needs]`; `needs` shows a slider only while that
    piece exists), `BODY_DETAILS`.
  - `src/model-maker-body.js`: `bodyFeatures`, `buildTopology(detail, features)` (vertex order is
    fixed; the mirror map and the sculpt storage depend on it; pieces are built on the left and
    mirrored), `buildBody(recipe)`. Hand: the thumb rings `thumbBase/Middle/Tip` and their loft.
    Claws: `FINGER_CLAWS = 3` plus one on the thumb, `TOE_CLAWS = 3`, the `spike(...)` builder.
    Belly: the `belly` value pushes two trunk rings (`spine(.20)` and `spine(.42)`). Tusks, horns,
    tail: the `tusk*`, `horn*`, `tail*` rings and their placement blocks.
  - `src/model-maker-pieces.js` (`bodySeams`, `bodyPieces`, `sliceBody`),
    `src/model-maker-handles.js`, `src/model-maker-recipe.js` (versions, `normalizeRecipe`, sculpt
    storage, history), `src/model-maker-sculpt.js`, `src/model-maker-refine.js`,
    `src/model-maker-commit.js`, `app/ModelMaker.jsx`, `app/ModelMakerStage.jsx`,
    `app/model-maker.css`.
  - `app/UVWorkspace.jsx`: Box Projection and Cylinder Projection call
    `projectCorners(name, fn)` with `boxProjectUVCorners` / `cylinderProjectUVCorners` from
    `src/uv-unwrap.js`.
  - `app/Dialog.jsx` `LoadingWindow`; Forge's "Working…" button (`app/Forge.jsx`).
- Reference models, copied for you (read only): `D:\Codex\model-maker-4-refs\`
  - `sd\`: Blizzard Footman, Grunt, Ogre, OgreLord, HeroArchMage, Rifleman, HeroMountainKing,
    HeroDreadLord, HeroBloodElf, Knight, Bandit, BanditLord and others.
  - `owner\`: the owner's own models: `Lord_of_Change.mdx`, `WH_DOC_GreatUncleanOneHero01.mdx`,
    `WH_DOC_GreatUncleanOneUnit01.mdx`, `WH_WOC_Ogre10.mdx` and his other `WH_*` units (body with
    armour pieces built on top).
  - `gluma\` (72 files) and `herrdave\` (28 files): armour as part of one simple geoset.
  - `facial-hair\`: two zips, "EI Noble Rogue Knight (Clans of Bandits)" and "Bandit Enforcer /
    Black Knight". Unzip into your own work folder, never next to the zips.
  - Any Blizzard unit not in `sd\` (Mortar Team, Sorceress, Jaina, Archer, Demon Hunter, Troll
    Headhunter, Tauren, Doom Guard, Villager Man): read it through MDLxL's game-file reader the
    way the earlier Model Maker study did. If one is missing, use the nearest similar unit and say
    which.

## Where to work

- Worktree `D:\Codex\model-maker-4`, branch `codex/model-maker-4` cut from `claude/model-maker`.
  Everything on D:. Study output in `D:\Codex\model-maker-4-study\`.
  `pnpm install --frozen-lockfile --prefer-offline`; never junction `node_modules`.
- Never open a window on the owner's screen. Every Electron run goes through
  `scripts\hidden-run.ps1` (at most 2 workers, low priority).
- Nothing goes online: no push, PR, tag or post. Commit locally only.
- No paid AI or API calls.
- Never touch `D:\Claude\MDLxL-TestModels` except to read.

## Rules that bind every item

1. **RPG creator, not a tool.** Every new control is a slider (`RangeField`, with − and +), a row
   of plain `aria-pressed` choice buttons like the Detail buttons, or a checkbox like the brush
   Mirror box. No new control type, panel, window, column or window size.
2. **Wording.** Use exactly the labels and tooltips given here. No other visible text.
3. **Zero means today.** Every new slider and choice has a default that gives exactly today's body.
   A saved recipe from 0.41.0 opens and looks the same, vertex for vertex. Raise the recipe version
   by one; missing keys read as the defaults.
4. **The body keeps its size.** No new control changes Height, the head or the rest of the body
   unless that is what it is for.
5. **Camera, frames, undo** as in round 3: nothing moves the camera; live drags rebuild at most once
   per display frame through the existing coalescer; each finished change is one step in the recipe
   history.
6. **Topology changes keep the sculpt.** A change of count, hand type, foot type, tail tip or piece
   detail changes the vertex list. Carry the brush sculpt across it the same way a Detail change does
   today (`model-maker.md`, "Detail change keeps the sculpt").
7. **Slow work shows it is working** (the new AGENTS.md rule). Any change that takes long enough to
   notice paints a busy state first.
8. **Localization and hotkey ids** as in round 3: every new string in `es, ru, zh, fr, de` (fr and de
   are CRLF, key order es → ru → zh → additions), sizes raised in
   `test/localization-catalogs.test.js`, every new button and slider bindable through
   `manual(id, label)`.
9. **Tests first.** Each item's tests are written first, seen to fail on the code before the item,
   then pass. Say in the report how each was seen to fail. No pass number goes in a test before you
   have run it on real data (round 3 lesson: an untested number stops everything behind it).
10. **Other tools stay byte-identical**, except item 15 (UV Wrapper) and the shared busy state.

## Items, in build order

### 1. Study (no app code)

Measure, from the reference models, and write `D:\Codex\model-maker-4-study\report.html` and
`data.json`:

a. **Body proportions** of every unit in the pairing table (item 16) and of every Gluma, HerrDave
   and owner `WH_*` humanoid: head height, shoulder joint width, chest width, waist width, hips
   width, belly reach (front of belly past the chest front), torso length, upper arm, forearm,
   hand length and width, thigh, shin, foot length and width, all as a share of body height, front
   and side outlines per ring height.
b. **Hands and feet** of `Lord_of_Change.mdx` and both Great Unclean One models, plus the simplest
   SD hands and feet (Footman, Grunt, Ogre): how fingers, thumbs, toes, nails and claws are built
   (pieces per finger, rings per finger, triangle counts, how the fist lump is shaped).
c. **Horns and claws**: the detailed horns, nails and claws of the same owner models: rings along
   the length, sides around, triangle counts.
d. **Facial hair**: the two bandit models, HeroArchMage, Mortar Team, HeroMountainKing: how beards
   and moustaches are built (solid piece or flat cards, where they attach, which bone moves them,
   rings and triangle counts).
e. **Armour as one geoset** (Gluma, HerrDave, SD Footman, Knight): how the chest, pelvis, bracers
   and boots differ from a bare body in shape (flat faces, hard edges, how far they stand out).

The study only measures. It changes no app code. Its numbers feed items 2 to 14 only where an item
says so.

### 2. Paired pieces: placement, turn and no mirror (wish list #1)

For **horns, tusks and ears**, add these sliders, each shown only while the piece exists:

| Key (per piece) | Label | Range | Default | Tooltip |
| --- | --- | --- | --- | --- |
| `<piece>Raise` | Raise | −100…100, step 5 | 0 | "Moves them up or down." |
| `<piece>Apart` | Apart | −100…100, step 5 | 0 | "Moves them apart, or closer together below zero." |
| `<piece>Turn` | Turn | −90…90, step 2 | 0 | "Turns them to point more forward or more back." |
| `<piece>Tilt` | Tilt | −90…90, step 2 | 0 | "Tips them up or down." |

`<piece>` is `horn`, `tusk`, `ear`. Ears keep `Ear height` (it is their Raise); do not add a second
one: ears get Apart, Turn and Tilt only. Turn and Tilt rotate the whole piece about its root point
on the head. Raise and Apart move the root over the head surface (a share of head height and head
width), so the piece stays seated on the head.

**Mirror.** The Head part gets one checkbox `Mirror` (tooltip "Does the same on the other side of
the body.", the brush box's wording), on by default, placed directly under the part title. While it
is off, a row of two choice buttons `Left` `Right` appears under it, and every piece slider of that
part (ears, tusks, horns) edits only the chosen side. Turning Mirror back on copies the chosen
side's values to the other side, as one undo step. Store the right side's own values in the recipe
as `sides.R = { key: value }`; with Mirror on, `sides.R` is empty. The body builder runs the piece
placement once with the left values and once with the right values (mirrored), instead of copying
the left result.

The same Mirror checkbox and Left/Right row appear on the Hand and Foot parts for items 4 and 5.

### 3. Count and detail of pieces (wish list #2)

- `hornCount` "Horns each side" 1…3, step 1, default 1; `tuskCount` "Tusks each side" 1…3, default 1.
  Extra horns or tusks sit behind or below the first along the head and copy its shape at 70% and
  50% size. With Mirror off each side has its own count, so a lopsided set is possible.
- `hornDetail`, `tuskDetail` "Detail" 1…4, step 1, default 1. Step 1 is today's piece. Steps 2 to 4
  add rings along the length and sides around. Take the step 4 numbers from study item 1c (the
  detailed horns of the owner's models); steps 2 and 3 lie evenly between today and step 4.
- Claws get their count from the fingers and toes they sit on (items 4 to 6) and their own
  `clawDetail` / `toeClawDetail` "Claw detail" 1…4 the same way.

### 4. Hands: fist or real fingers (wish list #5 and #6)

- Remove the built-in thumb (the `thumb*` rings and their loft). It is not in any type below.
- New choice row on the Hand part: `Hand` with buttons `Fist` (default) and `Fingers`.
  - `Fist`: the hand block becomes a closed fist lump, shaped from study item 1b (the SD Footman,
    Grunt and Ogre hands): a knuckle ridge across the front, a thumb bump on the inside, no
    separate pieces. At Hand Polygons ×1 it uses no more triangles than today's hand with thumb.
  - `Fingers`: real fingers. `fingerCount` "Fingers" 2…5, step 1, default 5 (the last one is the
    thumb). Each finger is a closed loft of 3 bones' worth of rings (base, middle, tip) on the
    palm's front edge; the thumb sits on the inner side. Rings and sides per finger follow the
    Hand Polygons slider: ×1 is the simplest finger from study 1b, the top step is the Lord of
    Change finger.
- Hand-wide sliders, shown for `Fingers`: `fingerLength` "Finger length", `fingerThickness`
  "Finger thickness", `fingerSpread` "Spread" (fans the fingers apart), `fingerCurl` "Curl" (folds
  every finger toward the palm; at the top the hand closes). Ranges from study 1b, from the
  thinnest to the thickest finger measured, plus 20% each way.
- **One finger at a time.** Clicking a finger on the stage picks that finger as its own part
  ("Finger 1" … "Finger 5", "Thumb"). Its panel shows the same four sliders for that finger alone
  plus `Turn` (−45…45). A finger's own value follows the hand-wide slider until it is moved, then
  keeps its own value (the Bust width pattern: "It follows the chest until you move it."). Mirror
  and Left/Right (item 2) apply.
- Claws (the existing `claws` slider): with `Fingers`, one claw on each finger tip, following the
  finger. With `Fist`, three claws from the knuckle ridge as today, without the thumb claw.

### 5. Feet: foot types, toes and claws that turn (wish list #5 and #7)

- New choice row on the Foot part: `Foot` with buttons `Block` (default, today's foot), `Toes`,
  `Talon`.
  - `Toes`: a human foot with separate toes like the Great Unclean One (study 1b). `toeCount`
    "Toes" 3…5, default 5.
  - `Talon`: toes in front and one behind, like a bird or demon foot. `toeCount` "Toes in front"
    2…4, default 2; `backToe` "Back toe" 0…1, default 1.
- **Block stays shapeable** (owner, 4 Dec: "blocks should remain shapable, i should be able to make
  hooves etc."). `Block` keeps every control it has today (Length, Width, Height, Claws, Polygons,
  handles, brushes) and gets three more sliders, shown only on `Block`, each 0 = today:
  `footTaper` "Front taper" 0…100 (narrows and rounds the front of the foot, from a box to a round
  hoof front), `footLift` "Heel lift" 0…100 (stands the foot up on its front, heel raised, as a
  hoof stands), `footSplit` "Split" 0…100 (splits the front into two halves, a cloven hoof).
  Pass check: from the Tauren mold, a Block foot can be shaped into a hoof that matches the SD
  Tauren's hoof outline (front and side pictures in the report).
- Toes work like fingers in item 4: `toeLength`, `toeThickness`, `toeSpread`, `toeCurl` foot-wide,
  and each toe can be clicked and shaped alone, following the foot-wide value until moved.
- Claws (`toeClaws`): one per toe tip on `Toes` and `Talon`; on `Block` they stay where they are
  today.
- **Claws turn.** New sliders on Hand and Foot, shown while claws exist: `clawTurn` "Claw turn"
  −90…90, `clawTilt` "Claw tilt" −90…90, `clawSpread` "Claw spread" −100…100. Each claw turns about
  its own root, in the frame of the finger or toe it sits on, so turning three claws at once turns
  each one its own way and a row fans out. `clawSpread` fans them apart from the middle one.
  (Owner: "rotating 3 claws at the same time should rotate each one differnetly".)

### 6. Mouth test (wish list #3)

- On the Face part, while the body has a mouth: a button `Test mouth` (tooltip "Opens and shuts the
  mouth on the body, to show which parts move with the jaw."). While it is pressed, the stage loops a
  2-second motion: the jaw bone opens from the current `Mouth open` value to 100 and back. The
  vertices that move are exactly those bound to the jaw bone (what a real talk animation moves).
  It changes nothing in the recipe and is not in Undo. Pressing it again, choosing another part or
  playing an animation stops it.
- Not in this round: a face animation made by the in-app AI. The owner's words named Fable, which
  his standing rule bans; he decides that separately.

### 7. Armour look (wish list #4)

- New slider `armour` "Armour" 0…100, step 5, default 0, on the Chest, Waist, Hips, Forearm, Shin
  and Foot parts, each part its own value (tooltip "Makes this part flatter and harder, like a
  plate of armour. Its shape and polygons stay.").
- What it does: each ring of that part keeps its points and their order, and moves them toward a
  flat-sided outline of the same width and depth: a superellipse in the ring's own frame, exponent
  2 (round, today) at 0 rising to the value study item 1e measures for Gluma and HerrDave chest
  plates at 100. It runs before the brush sculpt is added, so hand sculpting stays on top.
- Applies to Chest (breastplate), Waist and Hips (pelvis plate), Forearm (bracer), Shin and Foot
  (boot). Nothing else changes; the triangle count does not change.

### 8. Belly (wish list #8 and #10)

- Replace how `belly` works. It becomes a round dome on the front of the trunk, like the bust: its
  own shape spread smoothly over the chest, waist and hips rings with a cosine falloff, never a
  push of one or two rings (that is what makes the wedge in the owner's Ogre screenshot).
- Sliders, on **both** the Waist and the Hips parts (one value each, shown in both panels, so
  clicking anywhere on the belly reaches them): `belly` "Belly" (how far it stands out, range from
  study item 1a up to the Great Unclean One's belly), `bellyHeight` "Belly height" (how far up it
  reaches; it follows the waist until moved), `bellyWidth` "Belly width" (follows the waist until
  moved), `bellyDrop` "Belly drop" (lets the lowest part hang, 0…100).
- Height and the rest of the body keep their size (rule 4).
- The hips' front ring is no longer pulled to a point by the belly.

### 9. Tail (wish list #9)

- New sliders on Hips while the tail exists: `tailCurl` "Tail curl" −100…200 (curls along its
  length, like Horn curl), `tailSway` "Tail sway" −100…100 (bends it to one side; Mirror does not
  apply, the tail is in the middle), `tailTip` "Tail tip" 20…200 (thickness toward the tip, like
  Horn tip), `tailDetail` "Detail" 1…4 (rings along the length, like item 3).
- New choice row `Tail end` with buttons `Point` (default, today), `Spade` (a flat arrow head two
  rings long, the demon tail), `Tuft` (three fur tufts at the end, built with the mane tuft
  builder), `Club` (a round knob 1.8 times the tail's end thickness).

### 10. Shoulder width on the shoulders (wish list #11)

- `shoulderJointWidth` "Shoulder width" also shows on the Upper arm part (one value, shown in both
  panels).

### 11. Facial hair (wish list #12)

- New sliders on the Face part (on the Head part when the body has no detailed face): `beard`
  "Beard" 0…(longest beard in study 1d), "At zero the body has none."; `beardWidth` "Beard width";
  `moustache` "Moustache" 0…max; `moustacheDroop` "Moustache droop" 0…100.
- New choice row, shown while there is a beard: `Beard` with buttons `Full` (default), `Pointed`,
  `Forked`.
- Build them the way study item 1d finds the references do (solid piece or cards, rings, triangle
  counts at the same level). The beard hangs from the jaw and chin and is bound to the jaw bone, so
  it moves with the mouth; the moustache sits under the nose and is bound to the head.

### 12. Working colours for added pieces (wish list #13)

- In the Model Maker stage only (not in the created model): the clay body keeps today's clay
  colour; horns, tusks, claws, nails, spikes and the tail show in an ivory working colour
  `#e8dcc4`; hair (mane, arm and leg fur, beard, moustache, tail tuft) shows in a blue-grey working
  colour `#5f7590`. A part with a texture shows its texture as today.

### 13. "Pull together" (wish list #14)

- A checkbox `Pull together` (tooltip "Keeps joined parts joined: when one part changes size, the
  parts next to it follow so there is no step between them. Off, every part moves on its own, which
  is handy for armour-like plates."), **off by default**, stored in the recipe as `joined` (one undo
  step when toggled).
- Place: at the top of the right column, above the part title, on its own row, at the size of the
  Detail buttons' text, so it is the first thing in the column on every part.
- Off: exactly today.
- On: where two separately built ring sets meet (the top ring of each thigh against the hips'
  lowest ring; the same for every other such meeting in the body builder, list them in the report),
  both rings move to the average of their two outlines, so the parts join without a step. This is
  what the owner did by hand in his second Dwarf screenshot (Hips Width 21 → 38).
- Pass check: with `Pull together` on, the Dwarf mold at Hips Width 21 shows no thigh-top point
  outside the joined outline in the front view.

### 14. Proportions: slider ranges cover the standard (owner's proportions rule)

- With study item 1a: for every slider that sets a measured proportion, convert every measured
  reference (SD, Gluma, HerrDave, owner `WH_*`) to that slider's units for each mold. Widen the
  slider's range so all of them fit inside, with 10% to spare. Never narrow a range.
- **Do not change any mold's starting values.** The owner has graded the molds. Instead, list in
  the report every mold value that is more than 15% away from its paired unit (item 16).

### 15. Box and Cylinder Projection show that they are working (wish list #15)

- In `app/UVWorkspace.jsx`, the moment Box Projection or Cylinder Projection is clicked, the button
  reads `Working…`, the UV Wrapper is `aria-busy`, and that state paints before
  `boxProjectUVCorners` / `cylinderProjectUVCorners` runs (yield one frame first). It clears when the
  projection ends or fails. Measure and report how long each takes on the largest test model before
  and after; do not change the projection itself.
- Look for other actions in Model Maker and the UV Wrapper that freeze for more than a fraction of a
  second without a busy state (Finish shaping, Polygons and Detail changes on large bodies). List
  them in the report with their times; give the ones in Model Maker the same busy state.

### 16. The acceptance gate (owner's gate)

The batch is done when every mold is **ready to become** its unit. Not a finished copy (helm,
armour and weapons come later in Forge), but a bare body whose build, proportions, outline, belly,
shoulders, arm and leg lengths, stance, hands and feet match the unit well enough that the rest goes
on top without reshaping.

| Mold | Unit |
| --- | --- |
| Human | Footman |
| Human woman | Jaina |
| Orc | Grunt |
| Troll | Troll Headhunter |
| Tauren | Tauren |
| Ogre | Ogre |
| Dwarf | Rifleman |
| Night elf | Demon Hunter |
| Night elf woman | Archer |
| Demon | Doom Guard |
| Lean human | Villager Man |
| Lean elf | Blood Mage (HeroBloodElf) |
| Lean elf woman | Sorceress |
| Lean demon | Dreadlord |

For each pair: starting from the mold, shape it toward the unit using **only sliders, choice
buttons and gold handles** (no brushes). Save the recipe as `D:\Codex\model-maker-4\gate\<mold>.json`
and render front and side pictures of the body next to the unit at the same height, in
`D:\Codex\model-maker-4\gate\<mold>.png`, listing every slider you moved. If a pair cannot get
there, write which proportion cannot be reached and why. Do not fix it by changing a mold or
inventing a control. Claude Code and the owner judge the pictures.

## Not in this order (do not build)

Face animations made by AI; new molds; new body plans; saving or loading own bodies as files; muscle
sliders; any change to Forge, XFER, POSE or other editors beyond item 15 and the shared busy state;
textures made by the maker; any change to the mold starting values.

## Hand-back

- Commits on `codex/model-maker-4`, one per item, each with its tests.
- A packaged test build in `D:\Codex\model-maker-4\TestBuild` with a `TEST MODEL MAKER 13.mdx`.
  Click every new and changed control in the packaged build, hidden: zero crashes.
- `D:\Codex\model-maker-4\report.md`: per item, what was built, how its tests were seen to fail
  first, what was stopped and why; the study links; the gate pictures; the busy-state times; the
  list of mold values more than 15% off their unit.
