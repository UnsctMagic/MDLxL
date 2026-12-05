# Model Maker: humanoid base bodies with sliders and sculpting

Status: Round 9 (owner feedback on build 13) done locally on `claude/model-maker` at the commit after `64a8211e`. Test build 14 is ready for the owner. Round 8 (Codex) is in [model-maker-round8-codex.md](model-maker-round8-codex.md).
Owner / consolidator: Claude Code (Fable) plans and reviews; "astra ultra" builds; Codex did the studies
Updated: 5 December 2026

## Goal and completion criteria

The owner, 3 December 2026:

> I want to make a "model maker" - e.g a simple sculpter that is more of a game than a tool to create
> the BASE of a new model - the idea is, Orcs, Humans, Demons, Tauren, etc - we take base races, we
> create a base mold - and then both with actual editing tools that are professional (so actual
> sculpting but for low poly WC3 models) AND SLIDERS and RPG style "edit your character" [...] the idea
> is it builds a basic humanoid shape for me to edit further.
>
> Right now - it is VERY PAINFULL to try and produce a humanoid shape using Forge - I can easily add
> armor pieces etc, but to create a brand new creature is a struggle [...]
>
> Most important - it has to be SUPER EASY to use, someone with barely any experience should be able to
> produce variations of humanoids without armor quite easily - the DETAILS come from texture, shapes and
> smart positioning.

Later the same day, on textures: "Make mesh, dont worry about textures right now."

Done means: a person opens Model Maker, picks a race mold, changes the body with sliders, with gold
handles on the body and with sculpt brushes, presses **Create**, and gets a new model tab holding one
clean, closed, symmetric, low-poly humanoid body with a Blizzard-style skeleton, ready for the normal
editors (Vertex, Forge, BITZ, UV, Paint, XFER).

Scope:

- Humanoids only (two arms, two legs, one head, upright). Other body plans are a later task.
- Mesh and skeleton only. **No texture, UV layout, material or paint work.** The body leaves as clay,
  exactly like a Forge piece.
- No animations are made here. The skeleton must be good enough that XFER's existing Transplant can
  put a native unit's animations on the body without any new XFER code.
- No armour, weapons, hair or clothes.

Approval gates: the owner hand-tests each phase's test build. Nothing goes online until he says "merge".

## Revision and local state

- Branch / checkout: `claude/model-maker`, worktree `D:\Claude\MDLxL\.claude\worktrees\model-maker`
- Implementation base: `21fcb326` on `claude/model-maker` (plan based on main `030ab736`).
- Required local artifacts (outside the repository, read-only, private):
  - `D:\Codex\model-maker-study\report.html`, `data.json` (SD humanoid body study, 180 humanoids of
    398 native SD units), `pictures\` (reference sheets per model)
  - `D:\Codex\model-maker-study\code-map.md` (what MDLxL already has; line numbers at `030ab736`)
  - Native reference units: `D:\Claude\MDLxL-TestModels\corpus-sd\` through `test/helpers/fixtures.cjs`
- A worktree needs its own `pnpm install --frozen-lockfile --prefer-offline` and a copy of
  `electron\ffmpeg\*.exe/*.dll` from the main checkout. In a junctioned worktree run tools directly
  (`node --test`, `npx vite build`, `node scripts/...`), not `pnpm <script>`.

## Round 3 (3 December 2026): ready for Codex, not started

The owner's next order (a better clay look, polygons per part, shaping by hand, cutting into
geosets with textures, choosing the skeleton and animations in the window) is designed by Claude
and written as a Codex work order: [model-maker-round3-codex.md](model-maker-round3-codex.md).
The owner approved it on 3 Dec. It replaces the "Sculpting" chapter and phases 3 and 5 below, which
stay as history.

## Round 2 (3 December 2026, Claude Code): what the code is now

The owner on phase 1: "First review of it is pretty ok but the shapes are shit and controls are meh",
then "Do one round yourself, not astra - get everything polished to your standard. Bodies are indeed
just the same body in different shaeps and controls are poor, anims dont transplant."

This round changed the shape, the controls and Create. **Where this section and a later chapter
disagree, this section and the code win**; the chapters it replaces carry a note. Phases 2 and 4
of the old plan are built here; phase 3 (brushes) and phase 5 (own bodies, user guide) are not.

Why phase 1 failed, so it is not repeated:

- Shapes: evenly spaced oval rings with numbers worked out on paper give one tube mannequin at
  eleven sizes. A race is a posture and a silhouette, not a scale. The builder now has posture
  (hunch, head forward and tilt, knee bend, bow legs, arm angle), flat-sided rings, and separate
  front, back and side depths, and the Human and Orc numbers were re-measured bone by bone from the
  native Villager and Peon (chunky forearms, fist blocks, boot-top ankles, big feet, deltoids as
  deep plates, shoulders behind the chest centre, heads sunk into the trapezius).
- Transplant: the plan said a body with no animation transplants. It does not.
  `transplantSkeleton` pairs two bodies through their Stand animations; with none, nothing pairs
  ("0% of the body follows the donor"). Create now adds one still `Stand` (0 to 1000).
- Controls: a row of part buttons and sliders only. Now the body itself is the control.

Body (`src/model-maker-body.js`, rewritten):

- `buildTopology(detail, features)` and `buildBody(recipe)`; `bodyFeatures(params)` says which
  optional pieces exist (their slider above 0).
- Rings: trunk `T0`..`T7`, head `H1`..`H4` (N = 2h+2 sides, h = 2/3/4 for Low/Medium/High); arm
  `A1`..`A5`, `Hd1`, `Hd2` (2h sides, sharing the armhole with the side points of `T4`/`T5`); leg
  `L1`..`L4`, `Ft1`, `Ft2` (h+3 sides, sharing `L0` = crotch + half of `T0`); thumb; hand tip; sole.
- Bare body: Low 208 vertices / 402 triangles, Medium 272 / 530, High 336 / 658. Pieces add: ears
  +8 / +6, tusks +14 / +18, horns +26 / +40, tail +13 / +20. A piece's vertices come after the
  body's, so the body's vertex order is the same with and without pieces.
- Sixteen bones as before, plus `Bone_Tail1`, `Bone_Tail2` under the pelvis when the tail is on.
  Ears, tusks and horns ride the head.
- `rings`, `facePart`, `vertexPart`, `joints` and `counts` are part of the result; handles,
  outlines, picking and the tests read them instead of counting indices.

Sliders (`src/model-maker-params.js`): 52. New: Head Tilt, Ears, Ear angle, Tusks, Horns, Horn
angle; Hips Tail; Upper arm Arm angle; Thigh Knee bend, Bow legs. Hidden mold-only shape values
(`trunkSquare`, `rear`, `pecs`, `traps`) live in the recipe and have no slider. Recipe schema is
version 2 and the stored key is `mdlxl-model-maker-recipe-2`: a phase 1 body would load with wrong
proportions.

Molds (`src/model-maker-molds.js`): the same eleven names, written as one table. Human follows the
measured Villager, Orc the Peon; the other nine are by eye from the study pictures and are the
owner's to grade. Heights: Human 90.3, Human woman 87.3, Orc 96.4, Troll 114.0, Tauren 119.0, Ogre
121.0, Dwarf 70.6, Night elf 110.7, Night elf woman 103.1, Undead 89.5, Demon 137.1.

Controls (`app/ModelMakerStage.jsx`, `src/model-maker-handles.js`, `app/ModelMaker.jsx`):

- The part-button row is gone. Hovering the body outlines the part under the pointer (pale,
  dashed); a click picks it (gold outline) and the right column shows its sliders; a click beside
  the body goes back to the whole body. A press that travels is the camera's, as everywhere.
- A picked part shows gold handles (`bodyHandles`, 39 in all). A handle's word shows only while it
  is hovered or dragged. A drag moves the handle along the line it really travels as its slider
  changes, measured on the body itself (`startHandleDrag` builds the body one slider step away), so
  the handle stays under the pointer; the slider follows live; release is one Undo step.
- `Viewport` got one opt-in prop, `grabFirst`: in a preview stage a left press is offered to
  `onStartPartDrag` first (a handle), and stays the camera's when that returns nothing. Hover is
  reported the same way. No other caller sets it.
- Undo/Redo (the user's own keys) through `useWindowHotkeys('model-maker', ...)`; the window's
  section carries `data-hotkey-scope="model-maker"`, as Auto Corpse does. One step per finished
  change (slider release, handle release, mold, detail). They never touch the open model.
- Choosing a mold fits the new body into the stage from the angle the user left (`frameRequest`),
  because a Demon does not fit a view framed on a Dwarf. Nothing else moves the camera.

Still open:

- Brushes (old phase 3), Save as / Load from own bodies and `docs/MODEL-MAKER.md` (old phase 5).
- Nine molds are by eye. Faces are plain (brow, nose bump, chin, snout); no eyes or mouth.
- Small folds remain where rings meet at sharp hunches (for example the Orc's side at the chest and
  waist); they are under a tenth of a unit and not visible.

## Decisions

Settled by the owner:

- D1. MDLxL builds its own bodies from measured numbers; no Blizzard mesh is shipped or copied.
  (Offered 3 Dec with the alternative "cut the body out of a native unit"; his reply to its one cost,
  the unpainted body, was "Make mesh, dont worry about textures right now.")
- D2. Mesh only, no textures (quote above).
- D3. Both control styles are required: RPG sliders and real sculpt tools. Humanoids first.

Chosen by the plan; the builder proceeds with these unless the owner says otherwise. Each is cheap to
change later:

- D4. Entry point: its own dock icon, badge `MAKE`, window title `Model Maker`. Alternative: a third
  entry in the Forge icon's right-click menu (no new icon, harder to find).
- D5. Default detail **Medium** (530 triangles bare; 490 in phase 1). Low (402; 374 in phase 1) matches Blizzard's own bodies.
- D6. First molds: Human, Human woman, Orc, Troll, Tauren, Ogre, Dwarf, Night elf, Night elf woman,
  Undead, Demon.
- D7. Create always opens a **new model tab**; it never changes the model that is open.
- D8. Sculpt brushes live only inside Model Maker for now. Their maths is written model-agnostic
  (`src/model-maker-sculpt.js` takes plain arrays) so a later task can offer them in the Vertex editor;
  that is not built here.

## What the studies established

From `data.json` (bind pose unless stated; "share" = share of body height):

- Blizzard's humanoid limbs are 3 to 4 sided (arm rings 3, leg rings 4 where a clean ring exists);
  median triangles for both sides together: head 132 (with hair, ears, headgear), torso 55, pelvis 14,
  upper arms 30, forearms 28, hands 18, thighs 22, shins 30, feet 20. A bare body is about 350.
- Joints: elbows, knees, shoulders, hips, wrists and ankles are one ring of shared positions
  (158 to 171 of 180 models); heads are mostly a separate piece pushed into the neck.
- Hands are mittens (76) or hidden by a grip (58); feet are a single wedge "boot" (105 of 180), then
  toes (26), hooves (20), paws (17).
- Skeleton names, same in 130+ models: `Bone_Root` > `Bone_Pelvis`, `Bone_Chest` (both under the root),
  `Bone_Head` under the chest, `Bone_Arm1_L` > `Bone_Arm2_L` > `Bone_Hand_L` under the chest,
  `Bone_Leg1_L` > `Bone_Leg2_L` > `Bone_Foot_L` under the pelvis. Only 24 of 143 have a neck bone.
- Binding (from the October study, `docs/AI-SD-REFERENCE-STUDY.md`): 64% of vertices on one bone, 28%
  on two; joint rings blend the two neighbouring bones; the crotch binds pelvis and both thighs.
- Height spans 52 to 226 units (median 109); shoulder-joint width 15% to 68% of height; hip-joint
  width 7% to 51%.
- Bind poses are not neutral (median knee bend 19°, spine lean from -36° to 51°), and outlines include
  horns, helmets, claws and held weapons. Joint-to-joint lengths are trustworthy; raw girths and head
  sizes often are not. Only the Villager (human) and Peon (orc) gave clean numbers for every field.
  The other molds below are curated from family medians and need the owner's eye (phase 1 review).

From `code-map.md`:

- Not present anywhere: a body generator, live left/right symmetry while editing, soft/falloff moves,
  a sculpt brush. These are the new work.
- Present and reused: File > New and `install(newSession(...))` (`app/App.jsx:164`, `:908`),
  `createEmptyDocument` (`src/starter-model.js:5`), `createNode` (`src/editor-document.js:874`),
  the clay rule (`src/forge-clay.js`: `FORGE_ITEM_KEY`, `NO_MATERIAL`, `clayColors`, `forgeSaveBlock`),
  `recalculateNormals` (`src/editor-document.js:1002`), `recalculateExtents` (`:1032`),
  `validateModel` (`:751`), `Viewport` live geometry (`forgeGeometryPreview`, `app/Viewport.jsx:1378`),
  custom drags (`onStartPartDrag`, `:521`), gold handles (`editHandles`,
  `app/viewport-edit-handles.js`: `projectEditHandle`, `pickEditHandle`, `drawEditHandles`;
  `normalDragTranslation` in `app/viewport-math.js`), `createFrameCoalescer`
  (`app/viewport-performance.js:186`), `ToolWindow` (`app/ToolWindow.jsx:19`), the FX window size and
  columns (`app/surface-effects.css:1`), `RangeField` / `RangeInput` (`app/Fields.jsx`), the FX
  "Save as / Load from" pattern (`app/FxLookBar.jsx`, `src/fx-own-looks.js`), the dock (`moduleDock`
  in `app/AppToolbar.jsx`, `docs/TOOLBAR-DOCK.md`).
- XFER Transplant accepts a recognised body with zero animations
  (`src/skeleton-transplant.js:3358`); the recogniser reads named joints, hierarchy and skin on an
  unanimated model (`src/pose-recognition.js:33`).

## How it works for the user

1. Click `MAKE` in the dock. The window opens with the Human mold.
2. Left column: the mold list (names only) and the user's own saved bodies.
3. Middle: the body in clay on a 3D stage. Mouse camera rotation works as everywhere else.
4. Right column: with nothing selected, **Height** and **Bulk**. Click a body part and the column shows
   only that part's sliders; gold handles for the same numbers appear on the part.
5. A small tool strip over the stage switches from **Shape** (handles) to the brushes **Grab, Inflate,
   Smooth, Flatten, Pinch**, with **Mirror** on by default.
6. Sliders, handles and brushes can be mixed in any order; sculpted detail follows the body when a
   slider changes afterwards.
7. **Create** opens the body as a new model tab in the Vertex editor.

Window sketch (FX layout: 1140 x 740, columns 190 / flexible / 230):

```
+ Model Maker ------------------------------------------------------------ x +
| Detail [Low|Medium|High]                       490 triangles - 252 vertices |
+----------------+---------------------------------------+--------------------+
| Human          | [Shape][Grab][Inflate][Smooth]        | Chest              |
| Human woman    | [Flatten][Pinch]   [Mirror] [Wire]    | Shoulder width -=+ |
| Orc            |                                       | Chest width    -=+ |
| Troll          |              3D stage                 | Chest depth    -=+ |
| ...            |        (clay body, handles)           | Torso length   -=+ |
| -------------- |                                       | Hunch          -=+ |
| Own bodies     |                                       |                    |
| Save as...     | Size -=+   Strength -=+  (brushes)    |                    |
| Load from...   |                                       |                    |
+----------------+---------------------------------------+--------------------+
|                                                    [Cancel]      [Create]   |
+------------------------------------------------------------------------------+
```

UI rules that apply (from `AGENTS.md`): no flavour text, names and short labels only; MDLxL theme
variables only; every slider is a `RangeField`; complicated controls get a short tooltip; default view
shows the smallest relevant set (one part's sliders, one part's handles); the camera is never reset by
an edit (frame only when the window opens); live work at most once per display frame.

## Data model

One plain object, the **recipe**, is the whole state of a body:

```js
{
  schema: 'mdlxl-body', version: 1,
  name: 'Orc',
  detail: 'medium',            // 'low' | 'medium' | 'high'
  scale: 1,                    // uniform size; the Height slider edits this
  params: { ...see table... }, // lengths and thicknesses in game units at scale 1
  features: {},                // phase 4
  sculpt: null | { detail, deltas: Float32Array(3 * vertexCount) } // local-frame offsets at scale 1
}
```

`src/model-maker-recipe.js` owns `normalizeRecipe` (clamps every param to its range, drops unknown
keys, rejects a sculpt block whose length does not match its detail), `recipeToJSON` / `recipeFromJSON`
(deltas as base64 of the little-endian Float32 bytes), and the window history (below).

Everything visible is a pure function of the recipe: `buildBody(recipe) -> body`. No hidden state.

## Parameters

> Round 2: the slider table in `src/model-maker-params.js` is current (52 sliders); the list below is the phase 1 plan.

Units are game units at `scale` 1. The sliders show and edit `value * scale` (so numbers match what
the Vertex editor will show); slider min and max are also multiplied by `scale`. Left and right are
always the same number. "T" = thickness (a diameter).

| Part (click target) | Label | Param | Min | Max | Step | Tooltip (only where listed) |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Whole body | Height | (edits `scale`) | 40 | 230 | 1 | Makes the whole body bigger or smaller. |
| Whole body | Bulk | `bulk` (shown x100) | 60 | 160 | 2 | Makes arms, legs, chest and neck thicker or thinner together. |
| Head | Height | `headHeight` | 8 | 45 | 0.5 | |
| Head | Width | `headWidth` | 8 | 45 | 0.5 | |
| Head | Depth | `headDepth` | 8 | 45 | 0.5 | |
| Head | Jaw | `jaw` (shown x100) | 50 | 130 | 2 | Width of the lower face compared with the head. |
| Head | Chin | `chin` | 0 | 10 | 0.25 | |
| Head | Snout | `snout` | 0 | 25 | 0.5 | Pushes the mouth and nose forward, for muzzles. |
| Head | Brow | `brow` | 0 | 6 | 0.25 | |
| Neck | Length | `neckLength` | 0 | 20 | 0.5 | |
| Neck | Thickness | `neckWidth` (+`neckDepth` in ratio) | 3 | 30 | 0.5 | |
| Neck | Head forward | `headForward` | -5 | 30 | 0.5 | How far the head sits in front of the shoulders. |
| Chest | Shoulder width | `shoulderJointWidth` | 12 | 75 | 0.5 | |
| Chest | Chest width | `chestWidth` | 8 | 75 | 0.5 | |
| Chest | Chest depth | `chestDepth` | 6 | 60 | 0.5 | |
| Chest | Torso length | `torsoLength` | 12 | 70 | 0.5 | |
| Chest | Hunch | `hunch` (degrees) | -10 | 40 | 1 | Leans the upper body forward. |
| Waist | Width | `waistWidth` | 6 | 70 | 0.5 | |
| Waist | Depth | `waistDepth` | 5 | 60 | 0.5 | |
| Waist | Belly | `belly` | -4 | 20 | 0.5 | |
| Hips | Width | `hipsWidth` (+`hipJointWidth` in ratio) | 8 | 75 | 0.5 | |
| Hips | Depth | `hipsDepth` | 6 | 60 | 0.5 | |
| Hips | Stance | `stanceWidth` | 4 | 60 | 0.5 | Distance between the feet. |
| Upper arm | Length | `upperArmLength` | 6 | 45 | 0.5 | |
| Upper arm | Shoulder | `shoulderThickness` | 4 | 40 | 0.5 | |
| Upper arm | Thickness | `upperArmThickness` | 3 | 35 | 0.5 | |
| Forearm | Length | `forearmLength` | 6 | 45 | 0.5 | |
| Forearm | Elbow | `elbowThickness` | 3 | 30 | 0.5 | |
| Forearm | Thickness | `forearmThickness` | 3 | 35 | 0.5 | |
| Forearm | Wrist | `wristThickness` | 2 | 30 | 0.5 | |
| Hand | Length | `handLength` | 5 | 30 | 0.5 | |
| Hand | Width | `handWidth` | 2 | 20 | 0.25 | |
| Hand | Thickness | `handThickness` | 1.5 | 15 | 0.25 | |
| Thigh | Length | `thighLength` | 8 | 50 | 0.5 | |
| Thigh | Thickness | `thighThickness` | 5 | 45 | 0.5 | |
| Shin | Length | `shinLength` | 8 | 50 | 0.5 | |
| Shin | Knee | `kneeThickness` | 4 | 40 | 0.5 | |
| Shin | Calf | `calfThickness` | 4 | 40 | 0.5 | |
| Shin | Ankle | `ankleThickness` | 3 | 30 | 0.5 | |
| Foot | Length | `footLength` | 8 | 55 | 0.5 | |
| Foot | Width | `footWidth` | 4 | 35 | 0.5 | |
| Foot | Height | `ankleHeight` | 1 | 20 | 0.25 | Height of the ankle above the ground. |

Not on a slider (set by the mold, kept in `params`): `trunkSquare` (2.0 round to 3.5 boxy),
`neckDepth`, `hipJointWidth`.

Rules:

- "in ratio" sliders multiply the hidden partner by the same factor (`new / old`).
- **Height** shows the measured crown height of the current body (`body.height`). Dragging it sets
  `scale *= wanted / current`. Changing a length slider changes the body's real height, so the Height
  value updates; that is intended and truthful.
- `bulk` is applied inside the generator to: shoulder, upper arm, elbow, forearm, wrist, thigh, knee,
  calf, ankle thicknesses, `chestWidth`, `chestDepth`, `neckWidth`, `neckDepth`. It never changes a
  length, the head, hands, feet, waist or hips. The stored params stay unchanged.
- `src/model-maker-params.js` exports the table above as data (`BODY_PARAMS`, `BODY_PARTS`) so the
  window, the clamps, the handles and the tests all read one list.

## Molds

> Round 2: the mold table in `src/model-maker-molds.js` is current; the numbers below are the phase 1 plan.

`src/model-maker-molds.js` exports `BODY_MOLDS`: an ordered list of `{ id, name, params }`. A mold is
only a set of starting numbers; every mold can be slid into every other. Starting values (game units):

| Param | Human | Human woman | Orc | Troll | Tauren | Ogre | Dwarf | Night elf | Night elf woman | Undead | Demon |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ankleHeight | 6.5 | 6 | 6 | 9 | 12 | 11 | 3.5 | 8 | 7 | 5 | 8 |
| shinLength | 21 | 21 | 21 | 28 | 25 | 22 | 13 | 27 | 27 | 24 | 30 |
| thighLength | 20 | 20.5 | 21 | 31 | 23.5 | 23 | 12 | 26 | 26 | 22 | 28 |
| hipJointWidth | 11 | 11 | 14 | 16 | 20 | 25 | 12 | 12.5 | 12.5 | 11 | 19 |
| stanceWidth | 15 | 12 | 24 | 20 | 30 | 38 | 20 | 17 | 13 | 18 | 30 |
| torsoLength | 26 | 23.5 | 31 | 29 | 38 | 42 | 22.5 | 30 | 25.5 | 27 | 40 |
| hunch | 0 | 0 | 6 | 10 | 12 | 0 | 0 | 0 | 0 | 22 | 4 |
| shoulderJointWidth | 28.5 | 20.5 | 36 | 31 | 46 | 48 | 27 | 30 | 21 | 27 | 46 |
| neckLength | 4 | 5 | 4 | 6 | 4 | 6 | 2 | 5 | 5.5 | 3 | 4 |
| headForward | 2 | 1 | 5 | 6 | 14 | 8 | 3 | 1.5 | 1 | 8 | 5 |
| headHeight | 17 | 16 | 19 | 17 | 24 | 21 | 19 | 18 | 17 | 18 | 19 |
| headWidth | 15.5 | 14.5 | 18 | 15 | 24 | 19 | 18 | 15.5 | 15 | 15 | 17 |
| headDepth | 19.5 | 18 | 22 | 23 | 28 | 21 | 21 | 20 | 19 | 20 | 20 |
| jaw | 0.85 | 0.78 | 1.0 | 0.8 | 0.9 | 1.05 | 1.0 | 0.8 | 0.76 | 0.8 | 0.95 |
| chin | 0 | 0 | 1.5 | 3 | 1 | 1 | 0 | 0.5 | 0 | 3 | 1.5 |
| snout | 0 | 0 | 2 | 3 | 12 | 1 | 0 | 0 | 0 | 1 | 1 |
| brow | 0.5 | 0.2 | 1.5 | 1 | 2 | 1.5 | 1 | 0.5 | 0.2 | 1.5 | 2 |
| upperArmLength | 15 | 14.5 | 18 | 25 | 26 | 24 | 13 | 19 | 17 | 22 | 27 |
| forearmLength | 16 | 13.5 | 19.5 | 23 | 27 | 22 | 13 | 19 | 16 | 23 | 25 |
| handLength | 12 | 10.5 | 15.5 | 17 | 17.5 | 17 | 11 | 13 | 11.5 | 17 | 18 |
| handWidth | 6.5 | 5 | 9 | 8.5 | 11 | 12 | 7 | 6.5 | 5.5 | 8 | 11 |
| handThickness | 4.5 | 3.5 | 6.5 | 5 | 9 | 10 | 5 | 4.5 | 3.5 | 4 | 8 |
| hipsWidth | 26 | 21 | 30 | 21 | 34 | 58 | 29 | 25 | 22 | 17 | 33 |
| hipsDepth | 20 | 15 | 22 | 18 | 28 | 46 | 22 | 18 | 15.5 | 14 | 23 |
| waistWidth | 24 | 15 | 28 | 18.5 | 36 | 54 | 27 | 22 | 15.5 | 13 | 28 |
| waistDepth | 18.5 | 11.5 | 22 | 15 | 30 | 50 | 21 | 16.5 | 11.5 | 10.5 | 20 |
| belly | 0 | 0 | 1 | 0 | 2 | 8 | 2 | 0 | 0 | -1 | 0 |
| chestWidth | 26.5 | 19 | 36 | 26 | 46 | 50 | 28 | 28 | 19.5 | 23 | 46 |
| chestDepth | 20 | 13.5 | 25 | 17.5 | 36 | 44 | 21 | 19 | 13.5 | 17 | 29 |
| neckWidth | 8 | 6 | 12 | 8 | 18 | 16 | 11 | 8 | 6 | 6 | 14 |
| neckDepth | 9 | 6.5 | 12 | 9 | 18 | 16 | 11 | 9 | 6.5 | 6.5 | 14 |
| shoulderThickness | 12.5 | 8 | 17 | 13.5 | 24 | 25 | 15 | 12.5 | 8.5 | 9.5 | 25 |
| upperArmThickness | 11.5 | 6.8 | 15.5 | 12 | 22 | 23 | 13.5 | 11 | 7.2 | 7 | 22 |
| elbowThickness | 10 | 5.8 | 13 | 10.5 | 19 | 17 | 12 | 9.5 | 6 | 7.5 | 18 |
| forearmThickness | 11 | 6 | 15.5 | 13.5 | 21 | 20.5 | 13 | 10.5 | 6.5 | 8 | 21 |
| wristThickness | 8.5 | 5 | 12 | 10 | 15 | 17 | 10 | 8 | 5.2 | 6 | 15 |
| thighThickness | 16.5 | 12.5 | 18 | 15 | 22 | 30 | 17 | 15.5 | 13.5 | 9.5 | 21 |
| kneeThickness | 13 | 9 | 14.5 | 12.5 | 18 | 26 | 14 | 12 | 9.5 | 9 | 17 |
| calfThickness | 14.5 | 9.5 | 16 | 14 | 19 | 28 | 15 | 13 | 10 | 8.5 | 18 |
| ankleThickness | 10.5 | 6.5 | 12 | 9.5 | 14 | 20 | 12 | 9.5 | 6.8 | 6 | 13 |
| footLength | 25.5 | 17 | 26 | 32 | 22 | 37 | 21 | 25 | 19 | 26 | 34 |
| footWidth | 13 | 8.5 | 15 | 15 | 18 | 26 | 13 | 12 | 9 | 11 | 18 |
| trunkSquare | 2.5 | 2.2 | 2.7 | 2.3 | 2.8 | 2.4 | 2.7 | 2.4 | 2.2 | 2.2 | 2.8 |
| bulk | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Expected height | 92.7 | 90.3 | 99.5 | 117.7 | 122.9 | 122.3 | 69.7 | 112.0 | 106.2 | 95.0 | 126.6 |

Where the numbers come from: Human is the Villager and Orc is the Peon's proportions at Grunt size,
both measured. The rest are the study's family medians with horns, helmets, claws, held weapons and
hunched bind poses taken out by judgment. They are starting values. The owner judges looks by eye:
phase 1 ends with a side-by-side look at every mold next to its reference picture
(`D:\Codex\model-maker-study\pictures\`), and the table is corrected from his comments. Reference
units: Villager man/woman, Peon and Grunt, Dark Troll, Tauren, one-headed Ogre, Rifleman, Furion,
Shandris, Ghoul, Fel Guard. If one is missing on the PC, use a similar unit and say which.

## The body generator (`src/model-maker-body.js`)

> Round 2: this whole chapter describes the phase 1 builder and is kept as history. The builder was rewritten; see "Round 2" above and the code.

`buildBody(recipe) -> { positions, normals, uvs, faces, groups, vertexGroup, vertexPart, facePart,
mirror, frames, rings, joints, nodes, height, counts }`, all typed arrays or plain data, no model
objects, no DOM. `buildTopology(detail)` (faces, mirror map, part labels, ring layout, group layout)
is cached per detail; a slider change recomputes only positions, normals, frames, joints and height.

### What is fixed and what may be tuned

Fixed: the parameter list, the topology (rings, vertex order, counts, mirror map, part labels), the
skeleton and the binding table. Tunable by eye: the decimal shape constants in the ring tables below
(ring stations along a segment, radius factors, the armhole placement, head ring factors). They are
first values worked out on paper, not yet seen on screen. Tune them against the reference pictures
until the Human and Orc molds look right at Medium, then write the final values back into this note.
Never tune by adding special cases per mold.

Phase 1 final values: the trunk, head, armhole, hand, leg and foot tables below retain their printed decimal values after comparing the Medium Human and Orc front and side views with Villager man, Grunt and Peon. Owner grading of all eleven molds is pending.

### Axes

+X forward, +Y the body's left, +Z up (the study confirmed this for native units). Ground is z = 0.
The body is centred on y = 0. All formulas below are at scale 1; the last step multiplies every
position and pivot by `scale`.

### Detail

`h` = side columns: Low 2, Medium 3, High 4. Trunk rings have `N = 2h + 2` vertices, arm rings
`A = 2h`, leg rings `G = h + 3`.

| Detail | h | N | A | G | Vertices | Triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 2 | 6 | 4 | 5 | 194 | 374 |
| Medium | 3 | 8 | 6 | 6 | 252 | 490 |
| High | 4 | 10 | 8 | 7 | 310 | 606 |

Vertices = `11N + 2 + 2(6A + 8) + 2(6G + 1)`. Triangles = `(12N - 4(h - 1)) + 9N + 2(13A + 9) + 26G`.
These exact counts are test assertions.

### Joints

With `p` = params (thicknesses already multiplied by `bulk` where the rule above says so):

- `legLen = 0.998 * (p.thighLength + p.shinLength)` (legs are 0.2% short of straight so the knee has a
  definite bend direction for IK and the recogniser).
- `ankleL = (0, p.stanceWidth / 2, p.ankleHeight)`.
- `hipZ = p.ankleHeight + sqrt(legLen^2 - ((p.stanceWidth - p.hipJointWidth) / 2)^2)`; if the square
  root's argument is negative, use `0.25 * legLen^2`.
- `hipL = (0, p.hipJointWidth / 2, hipZ)`, `hipMid = (0, 0, hipZ)`.
- `kneeL`: two-bone solve between `hipL` and `ankleL` with lengths `thighLength`, `shinLength`,
  bending toward +X (the knee is in front of the hip-ankle line).
- `shoulderMid = hipMid + p.torsoLength * (sin(hunch), 0, cos(hunch))`.
- Spine line `S(t) = hipMid + t * (shoulderMid - hipMid)`.
- `shoulderL = shoulderMid + (0, p.shoulderJointWidth / 2, 0)`.
- Arm direction (A-pose, fixed): `armDir = (0, sin(38°), -cos(38°))` for the left arm.
- `wristL = shoulderL + 0.998 * (p.upperArmLength + p.forearmLength) * armDir`; `elbowL` by the same
  two-bone solve bending toward -X (elbow points back).
- `handDir = normalize(wristL - elbowL)`; `handTipL = wristL + p.handLength * handDir`.
- `headPivot = shoulderMid + (p.headForward, 0, p.neckLength)`.
- Head box: `z0 = headPivot.z - 0.10 * p.headHeight`, `hx = headPivot.x + 0.12 * p.headDepth`,
  crown at `z0 + p.headHeight`.
- Right side = left side with y negated.

Tests assert `|hip - knee| == thighLength`, `|knee - ankle| == shinLength`, and the same for the arm,
within 1e-4.

### Ring function

`ring(c, width, depth, e, θ) = (c.x + depth/2 * sp(cos θ), c.y + width/2 * sp(sin θ), c.z)` with
`sp(v) = sign(v) * |v|^(2/e)` (a superellipse; `e` = `trunkSquare` for trunk rings, 2.4 for head rings).

Trunk ring vertex `k`: `k = 0` front (θ = 0°); `k = 1..h` left side, `θ = 180° * k / (h + 1)`;
`k = h + 1` back (180°); `k = h + 2 .. 2h + 1` right side, the mirror of `N - k`. On every trunk and
head ring, vertex `k` mirrors to `(N - k) mod N`.

### Trunk and head rings (bottom to top)

| Ring | Centre | Width | Depth | Special vertices |
| --- | --- | --- | --- | --- |
| T0 hips | `S(0)` | hipsWidth | hipsDepth | sides at z = hipZ. Front `F = (0.40 * hipsDepth, 0, crotchZ + 0.5 * drop)`, back `B = (-0.45 * hipsDepth, 0, crotchZ + 0.6 * drop)`, where `drop = 0.5 * thighThickness`, `crotchZ = hipZ - drop` |
| T1 waist | `S(0.40)` | waistWidth | waistDepth | front vertex x `+= belly` |
| T2 chest | `S(0.62)` | chestWidth | chestDepth | |
| T3 armpit | `S(0.84)` | - | `0.95 * chestDepth` | only front and back come from the ring function; side vertices are the lower half of the armhole |
| T4 shoulder | `S(1.0)` | - | `(chestDepth + neckDepth) / 2` | only front and back; side vertices are the upper half of the armhole |
| T5 neck base | `shoulderMid + (0.3 * headForward, 0, max(0.30 * neckLength, 0.15 * shoulderThickness))` | `1.35 * neckWidth` | `1.25 * neckDepth` | |
| T6 neck top | `headPivot` | neckWidth | neckDepth | |
| H1 jaw | `(hx + 0.04 * headDepth + 0.5 * snout, 0, z0 + 0.14 * headHeight)` | `headWidth * jaw` | `0.82 * headDepth + snout` | front vertex z `-= chin` |
| H2 cheek | `(hx + 0.25 * snout, 0, z0 + 0.42 * headHeight)` | headWidth | `headDepth + 0.5 * snout` | front vertex x `+= 0.05 * headDepth` |
| H3 brow | `(hx, 0, z0 + 0.68 * headHeight)` | `0.97 * headWidth` | `0.96 * headDepth` | front vertex x `+= brow` |
| H4 top | `(hx - 0.03 * headDepth, 0, z0 + 0.90 * headHeight)` | `0.70 * headWidth` | `0.74 * headDepth` | |

Single vertices: crown `(hx - 0.03 * headDepth, 0, z0 + headHeight)`; crotch `C = (0, 0, crotchZ)`.

### Armhole (shared by trunk and arm)

Left armhole ring, `A = 2h` vertices, is ring 0 of the left arm and at the same time the side vertices
of T4 (upper half) and T3 (lower half). No vertex is duplicated.

- Centre `c0 = shoulderL - (0, 0.10 * shoulderThickness, 0.25 * shoulderThickness)` (the joint sits in
  the upper part of the shoulder, so the shoulder top does not rise above the neck base).
- Plane normal `n0 = normalize(0.6 * (0,1,0) + 0.4 * armDir)`; `u0 = (1,0,0)`;
  `w0 = normalize(n0 × u0)`, flipped if needed so `w0.z > 0`.
- Point at angle φ: `c0 + 0.50 * shoulderThickness * cos φ * u0 + 0.55 * shoulderThickness * sin φ * w0`.
- Upper vertices (they are `T4[m]`, `m = 1..h`): `φ = 180° * (m - 0.5) / h`.
- Lower vertices (they are `T3[m]`): `φ = -180° * (m - 0.5) / h`.
- Arm ring order (used by every later arm ring): `T4[1], ..., T4[h], T3[h], ..., T3[1]`.

### Arm rings (left; the right arm is the mirror)

Each ring is an ellipse in the plane given, with vertex `i` at the same angle φ as armhole vertex `i`,
in the frame `u = normalize(X - (X·a) a)`, `w = a × u` flipped so that `w·(0,1,1) > 0` at the armhole
and carried along the arm without twisting (`a` = plane normal).

| Ring | Centre | Plane normal | Radius along u | Radius along w |
| --- | --- | --- | --- | --- |
| A1 | `shoulderL + 0.45 * (elbowL - shoulderL)` | upper-arm direction | `upperArmThickness / 2` | same |
| A2 elbow | `elbowL` | bisector of upper arm and forearm | `elbowThickness / 2` | same |
| A3 | `elbowL + 0.30 * (wristL - elbowL)` | forearm direction | `forearmThickness / 2` | same |
| A4 wrist | `wristL` | forearm direction | `wristThickness / 2` | same |
| Hd1 palm | `wristL + 0.45 * handLength * handDir` | handDir | `handWidth / 2` | `handThickness / 2` |
| Hd2 fingers | `wristL + 0.92 * handLength * handDir` | handDir | `0.40 * handWidth` | `0.30 * handThickness` |

Tip vertex: `handTipL`. Thumb (same at every detail; 7 vertices, 9 triangles, base left open and sunk
into the palm): `t = normalize(0.8 * u + 0.6 * handDir)`; base ring of 3 around
`q = Hd1.centre + 0.45 * handWidth * u - 0.10 * handLength * handDir`, radius `0.16 * handWidth`,
plane normal `t`; middle ring of 3 at `q + 0.20 * handLength * t`, radius `0.13 * handWidth`; tip at
`q + 0.36 * handLength * t`.

### Leg rings (left; the right leg is the mirror)

Ring 0 of the left leg reuses trunk vertices: `L0 = [C, F, T0[1], ..., T0[h], B]` (`G = h + 3`).
Every later leg ring has vertex `i` at angle `ψ_i = 270° + i * 360° / G`, measured from forward (+X)
toward outward (+Y for the left leg). So vertex 0 faces the other leg and vertex 1 is front-inner.

| Ring | Centre | Plane normal | Radius forward | Radius sideways |
| --- | --- | --- | --- | --- |
| L1 | `hipL + 0.30 * (kneeL - hipL)` | thigh direction | `0.56 * thighThickness` | `0.45 * thighThickness` |
| L2 knee | `kneeL` | bisector of thigh and shin | `kneeThickness / 2` | same |
| L3 calf | `kneeL + 0.30 * (ankleL - kneeL) - (0.08 * calfThickness, 0, 0)` | shin direction | `0.54 * calfThickness` | `0.46 * calfThickness` |
| L4 ankle | `ankleL` | (0,0,1) | `ankleThickness / 2` | same |
| Ft1 | `(ankleL.x + 0.16 * footLength, ankleL.y, 0.45 * ankleHeight)` | (0,0,1) | `0.40 * footLength` | `0.46 * footWidth` |
| Ft2 sole | `(ankleL.x + 0.22 * footLength, ankleL.y, 0)` | (0,0,1) | `0.50 * footLength` | `0.50 * footWidth` |

Ft1 and Ft2 use the superellipse with `e = 2.6`. Sole centre vertex: Ft2's centre.
Safety rule: after all rings are built, every left-leg and left-arm vertex is clamped to `y >= 0`
(and the mirror to `y <= 0`), so thick thighs meet at the middle instead of passing through each other.

### Faces

- Between two consecutive rings `P`, `Q` of the same size: quad `(P[k], P[k+1], Q[k+1], Q[k])`, split
  as `(a, b, c), (a, c, d)` on the left half and `(a, b, d), (b, c, d)` on the right half, so the
  diagonals mirror. Build the left limbs and mirror them to the right with reversed winding.
- Trunk and head lofts: T0→T1→T2→T3→T4→T5→T6→H1→H2→H3→H4, then a fan from H4 to the crown.
- Leave out the quads between T3 and T4 for `k = 1 .. h - 1` and their mirrors: those are the armholes.
- Arm lofts: armhole→A1→A2→A3→A4→Hd1→Hd2, then a fan to the tip; plus the thumb.
- Leg lofts: L0→L1→L2→L3→L4→Ft1→Ft2, then a fan to the sole centre.
- All triangles wind so their normals point outward. Tests: positive signed volume; every edge is
  shared by exactly two triangles, except exactly 6 open edges (the two thumb bases).

### Vertex order (fixed; the mirror map and sculpt storage depend on it)

T0..T6 (k = 0..N-1 each), H1..H4, crown, C; left arm A1, A2, A3, A4, Hd1, Hd2, tip, thumb base (3),
thumb middle (3), thumb tip; right arm in the same order; left leg L1, L2, L3, L4, Ft1, Ft2, sole
centre; right leg in the same order. `mirror[v]` maps every vertex to its mirror; centre-line vertices
(k = 0 and k = h + 1 of trunk and head rings, crown, C) map to themselves and always have y = 0.

### Part labels

Each triangle carries a part id for clicking: Hips (T0→T1 span), Waist (T1→T2), Chest (T2→T5), Neck
(T5→T6), Head (T6→crown), Upper arm (armhole→A2), Forearm (A2→A4), Hand (A4→tip and thumb), Thigh
(L0→L2), Shin (L2→L4), Foot (L4→sole). A click on either side selects the part on both sides.

### Normals and placeholder UVs

- Normals: build a geoset-shaped object and call `recalculateNormals` (`src/editor-document.js:1002`).
  One smooth indexed surface; no split edges.
- UV0: a placeholder only, so the file is valid: `u = 0.5 + y / (2 * halfWidth)`,
  `v = 1 - z / height`. No seams, no packing. This is not texture work and must stay this simple.

### Skeleton and binding

Sixteen nodes of type Bone, created in this order with `createNode`, pivots as listed:

| Name | Parent | Pivot |
| --- | --- | --- |
| `Bone_Root` | none | `hipMid` |
| `Bone_Pelvis` | `Bone_Root` | `S(0.10)` |
| `Bone_Chest` | `Bone_Root` | `S(0.55)` |
| `Bone_Head` | `Bone_Chest` | `headPivot` |
| `Bone_Arm1_L`, `Bone_Arm2_L`, `Bone_Hand_L` | chest, arm1, arm2 | `shoulderL`, `elbowL`, `wristL` |
| `Bone_Arm1_R`, `Bone_Arm2_R`, `Bone_Hand_R` | same on the right | mirrored |
| `Bone_Leg1_L`, `Bone_Leg2_L`, `Bone_Foot_L` | pelvis, leg1, leg2 | `hipL`, `kneeL`, `ankleL` |
| `Bone_Leg1_R`, `Bone_Leg2_R`, `Bone_Foot_R` | same on the right | mirrored |

`_L` is the +Y side. No helpers, no attachment points (Attachemator adds those), no collision shapes,
no sequences.

Classic matrix groups per vertex (each distinct bone list is one entry in `Groups`):

| Vertices | Bones |
| --- | --- |
| T0 side vertices | Pelvis + Leg1 of that side |
| T0 front, T0 back, crotch C | Pelvis + Leg1_L + Leg1_R |
| T1 | Pelvis + Chest |
| T2; front and back of T3 and T4 | Chest |
| Armhole vertices (sides of T3 and T4) | Chest + Arm1 of that side |
| T5 | Chest + Head |
| T6, H1..H4, crown | Head |
| A1 | Arm1 |
| A2 | Arm1 + Arm2 |
| A3 | Arm2 |
| A4 | Arm2 + Hand |
| Hd1, Hd2, tip, thumb | Hand |
| L1 | Leg1 |
| L2 | Leg1 + Leg2 |
| L3 | Leg2 |
| L4 | Leg2 + Foot |
| Ft1, Ft2, sole centre | Foot |

## Sculpting (`src/model-maker-sculpt.js`)

### Storage: offsets that follow the body

Final position of vertex `v` = `scale * (param[v] + delta_a * a[v] + delta_r * r[v] + delta_b * b[v])`.

`frames` from `buildBody` gives each vertex an orthonormal frame at scale 1:

- `a` = the plane normal of the ring that owns the vertex (trunk and head rings: (0,0,1); armhole
  vertices count as trunk ring vertices);
- `r` = from the ring centre to the vertex's parametric position, made perpendicular to `a` and
  normalised; if that is shorter than 1e-6, use the ring's `u`;
- `b = a × r`;
- single vertices (crown, C, hand tips, thumb tips, sole centres) use the frame of the nearest ring's
  centre: `a` = ring normal, `r` = ring `u`.

Because the offsets are stored in these frames and at scale 1, a bump sculpted on the forearm stays
on the forearm when the arm is made longer, thicker, or the whole body is resized.

### Brush step

Inputs: current final positions `P`, normals, faces, the vertex adjacency list (cached per detail),
the hit `{ point, normal, face }`, radius `R` (model units), strength `s` (0..1), the mirror flag and
the pointer data for this step. Output: the list of changed vertices and their new positions. After a
step, `positionsToDeltas` converts changed positions back to stored offsets:
`delta = Frameᵀ * (P_new / scale - param)`.

- **Reach**: start from the three vertices of the hit triangle; flood through edges; keep a vertex
  only if its distance `d` to the hit point is below `R`. (So a brush on the hand never moves the
  thigh, even when they are close.) Weight `w = (1 - (d / R)^2)^2`.
- **Grab**: reach and weights are fixed at pointer down. Each update moves every reached vertex to
  `start + w * drag`, where `drag` is the pointer's movement on the plane through the hit point that
  faces the camera, in model units.
- **Inflate**: `P += normal_v * w * s * 0.06 * R * t`.
- **Smooth**: `P += w * s * 0.5 * t * (average of edge neighbours - P)`.
- **Flatten**: plane through the weighted centre of the reached vertices with their weighted average
  normal `n`; `P -= w * s * 0.5 * t * ((P - centre)·n) * n`.
- **Pinch**: `P += w * s * 0.25 * t * (hit - P)`, with the part along the hit normal removed.
- `t` = `min(1, travelled / (0.5 * R))`, where `travelled` is the hit point's movement since the last
  step in model units. Effects depend on the path, not on time, so strokes repeat exactly; every
  pointer sample is processed, the screen redraws once per frame
  (`docs/ARCHITECTURE.md`, path-dependent strokes).
- Holding the app's existing "subtract" drag modifier (see `src/modifier-bindings.js`; Ctrl if none
  fits) reverses Inflate and Pinch. Holding Shift makes any brush act as Smooth.
- **Mirror** (on by default): the master side is the side of the hit point (`hit.y >= 0` = left).
  After each step, for every changed vertex on the master side: a centre-line vertex gets `y = 0`;
  any other writes its mirror image to `mirror[v]`. Changed vertices on the other side are overwritten
  by their master. With Mirror off, nothing is mirrored and centre-line vertices may leave y = 0.
- After each step recompute normals for the whole body.

### Detail change keeps the sculpt

`resampleSculpt(sculpt, fromDetail, toDetail)`: ring counts are the same at every detail; only the
number of vertices around a ring changes. For each ring, treat the three offset components as periodic
functions of the ring angle (trunk and head: θ; arm rings: φ; leg rings: ψ; armhole vertices use their
trunk θ) and interpolate linearly to the new angles. Single vertices and thumbs copy over.
Test: a uniform outward offset on one ring stays uniform after Low→High→Low.

### Brush size and strength

- Size: `RangeField`, shown as a share of body height, 2% to 40%, step 1, default 12%. `R = size *
  body.height`.
- Strength: `RangeField`, 5% to 100%, step 5, default 50%.
- Both remembered with `useStoredState` (`mdlxl-model-maker-brush-size`, `-strength`).

## Stage (`app/ModelMakerStage.jsx`)

- Use the existing `Viewport` (Three.js) in one perspective pane, textured mode, clay shading.
  First find out how standalone Forge Shapes shows its stage (`app/Forge.jsx:159`,
  `app/ForgeShapes.jsx`) and embed the stage the same way. Feed it a small in-memory model made by
  `bodyToModel` (below) and push every later change through the existing `forgeGeometryPreview` path, unchanged
  (`app/Viewport.jsx:1378`). Do not rebuild the model on a slider move.
- Vertex markers off; **Wire** toggles the wire overlay (off by default).
- Camera: created and bound by `editor-camera-controls.js`, using the user's Mouse settings. Frame the
  body once when the window opens and again when a mold is chosen (round 2: a new body to look at,
  fitted from the angle the user left). Never frame on slider, detail, handle or brush changes.
  A drag that starts on empty space rotates the camera (as `emptyDragRotates` does in FX).
- Hit testing: `raycastBody(origin, direction, positions, faces)` in `src/model-maker-sculpt.js`, a
  plain loop over the triangles (at most 606), returning the nearest front-facing hit
  `{ point, normal, face, part }`. Rays come from the Viewport camera handed to `onStartPartDrag`
  (`app/Viewport.jsx:521`) and to the hover callback (`onHoverParts`, `:642`; if it cannot give a
  camera ray for a custom tool, add one small optional prop `onPointerRay({ origin, direction })` to
  `Viewport`, called at most once per frame, and nothing else).
- **Shape tool**: hover highlights the part under the pointer (draw that part's triangles with the
  existing geoset-highlight colour); click selects it (both sides); click on empty space clears the
  selection. A drag that starts on a handle moves the handle; a drag that starts on the body does
  nothing; a drag on empty space rotates.
- **Brush tools**: a drag that starts on the body is a stroke (`onStartPartDrag` returning
  `{ update, finish, cancel }`); `update` only stores the newest pointer sample and schedules the
  frame coalescer; the coalesced callback runs the pending samples and pushes one geometry update.
  A circle of radius `R` is drawn at the hit on the handle canvas while a brush is active and the
  pointer is over the body. Escape cancels the stroke and restores the body from before the stroke.
- Every new drag handler is added to `test/live-drag-frames.test.js`.

### Handles (`app/model-maker-handles.js`)

> Round 2: built, in `src/model-maker-handles.js`; the handle table there is current.

Gold handles through the Viewport's `editHandles` and `drawEditHandles`, picked with `pickEditHandle`,
moved with `normalDragTranslation`, exactly as Forge's Bevel and Inset handles: they move in model
units along their displayed axis, and reversing the mouse brings the handle back without a jump
(`docs/FORGE.md`). Each handle shows its one-word job only while hovered or focused (the `HandleWord`
rule). A handle and its slider are two views of one number; dragging a handle updates the slider live
and the other way round. Only the selected part's handles are drawn; with nothing selected, only
Height.

| Selection | Handle (word) | Placed at | Axis | Param |
| --- | --- | --- | --- | --- |
| nothing | Height | 6% of height above the crown | Z | `scale` |
| Head | Height | crown | Z | `headHeight` |
| Head | Width | H2 ring, left extreme | Y | `headWidth` |
| Head | Depth | H2 ring, front extreme | X | `headDepth` |
| Head | Snout | H1 ring, front extreme | X | `snout` |
| Neck | Length | `headPivot` | Z | `neckLength` |
| Neck | Forward | T6 ring, front extreme | X | `headForward` |
| Chest | Shoulders | `shoulderL` | Y | `shoulderJointWidth` |
| Chest | Width | T2 ring, left extreme | Y | `chestWidth` |
| Chest | Depth | T2 ring, front extreme | X | `chestDepth` |
| Chest | Length | `shoulderMid` | spine direction | `torsoLength` |
| Waist | Width | T1 ring, left extreme | Y | `waistWidth` |
| Waist | Belly | T1 ring, front vertex | X | `belly` |
| Hips | Width | T0 ring, left extreme | Y | `hipsWidth` (hip joints in ratio) |
| Hips | Depth | T0 ring, back extreme | -X | `hipsDepth` |
| Upper arm | Length | `elbowL` | upper-arm direction | `upperArmLength` |
| Upper arm | Thickness | A1 ring, outer extreme | A1 `w` | `upperArmThickness` |
| Forearm | Length | `wristL` | forearm direction | `forearmLength` |
| Forearm | Thickness | A3 ring, outer extreme | A3 `w` | `forearmThickness` |
| Hand | Length | hand tip | handDir | `handLength` |
| Hand | Width | Hd1 ring, front extreme | Hd1 `u` | `handWidth` |
| Thigh | Length | `kneeL` | thigh direction | `thighLength` |
| Thigh | Thickness | L1 ring, outer extreme | Y | `thighThickness` |
| Shin | Length | `ankleL` | shin direction | `shinLength` |
| Shin | Calf | L3 ring, back extreme | -X | `calfThickness` |
| Foot | Length | Ft2 ring, front extreme | X | `footLength` |
| Foot | Width | Ft2 ring, left extreme | Y | `footWidth` |

"Extreme" is the ring's analytic point (centre plus radius along the axis), not a vertex, so it exists
at every detail. Every handle point moves in a straight line as its param changes, so the drag is
solved generically: at drag start, measure how far the handle point moves along its axis for +1 of
the param (build the joints and rings twice; no mesh needed), and from then on
`param = startParam + draggedDistanceAlongAxis / thatRate`. This keeps the handle under the pointer
for every handle, with `bulk` and `scale` included, without a table of hand-written factors. Test:
for every handle, after a simulated drag of 5 units the handle point has moved 5 units along its axis.
Handles are drawn on the left side only; the right side follows. Values clamp at the slider's range
and the handle stops there.

## Window (`app/ModelMaker.jsx`, `app/model-maker.css`)

- Shell: `ToolWindow` with title `Model Maker`, a feature class, `data-hotkey-unapplied` while the
  body differs from the last Create or from the freshly opened state (so closing asks twice, as other
  tool windows). Size and grid copy `.sfx-window` / `.sfx-body` (`app/surface-effects.css:1`):
  1140 x 740, resizable, columns 190 px / minmax(240px, 1fr) / 230 px, 8 px gap; the narrow-viewport
  rule too.
- Top row: **Detail** (three buttons Low, Medium, High; tooltip "How many points the body has. Low
  matches Blizzard's own units.") and the counts text `490 triangles · 252 vertices`.
- Left column: the mold list (plain rows, names only, no pictures; the picked row highlighted), a
  divider, the user's own bodies (same row style), then **Save as…** and **Load from…**.
  Picking a mold or own body replaces the whole recipe; if the current body has sculpting or unsaved
  slider changes, ask once with the app's existing confirmation dialog ("Replace the current body?").
- Middle: tool strip (`Tool` buttons with `ToolIcon`, reusing existing icons where one fits: Move for
  Shape and Grab is not acceptable, each tool needs its own recognisable icon in the MDLVis-style set
  in `app/ToolIcon.jsx`), **Mirror** and **Wire** toggles, the stage, and under it the brush
  **Size** and **Strength** fields, shown only while a brush tool is active.
- Right column: a heading with the selected part's name (or `Body`), then that part's sliders from
  `BODY_PARAMS` as `RangeField`s with live `onChange` and commit on release. Nothing else.
- Footer: **Cancel** (closes; the recipe is kept for next time) and **Create**.
- Window history: every committed change (slider release, handle release, stroke end, mold pick,
  detail change, load) pushes a recipe snapshot; limit 100. The app's Undo and Redo keys work while
  the window has focus, through `useWindowHotkeys` and the shared catalog (`docs/HOTKEYS.md`,
  "tool-window Close/history"). Undo inside the window never touches the document's history.
- Keys: no new default keys. Every button and toggle gets `data-hotkey="model-maker:<id>"` with
  `data-hotkey-manual` and a label, and `model-maker` is registered in `MANUAL_WINDOWS`
  (`scripts/hotkey-manifest.mjs`); regenerate `src/hotkey-manifest.json`.
- Playback hold does not apply (nothing plays).
- Remembered between openings (`src/local-store.js`, `useStoredState`): the last recipe
  (`mdlxl-model-maker-recipe`), tool, Mirror, Wire, brush size and strength.
- Text: every visible string is added to the five locale catalogs (`src/locales/ru|es|zh|fr|de.json`)
  with real translations, following `test/localization-catalogs.test.js` and
  `test/localization-current.test.js`. Full list of new strings: Model Maker, MAKE, Detail, Low,
  Medium, High, triangles, vertices, the eleven mold names, Own bodies, Save as…, Load from…, Shape,
  Grab, Inflate, Smooth, Flatten, Pinch, Mirror, Wire, Size, Strength, Body, the eleven part names,
  every slider label and tooltip from the parameter table, the handle words, Cancel, Create,
  "Replace the current body?", "This file is not a body.".

### Dock icon

Follow `docs/TOOLBAR-DOCK.md` "Adding an icon" exactly: a `Tool` in `moduleDock`
(`app/AppToolbar.jsx:127`) with `action="modelMaker"`, `className="maker-tool"`, `badge="MAKE"`,
title `Model Maker`; a 64 x 64 native Warcraft button picture with the standard baked frame in
`public/classic/` (use the Peon button from the game files; the owner may name another); label colour
`#e2b48c` (clay tan, not used by any other icon); add the colour line in `app/new-look.css`, the
table row in `docs/TOOLBAR-DOCK.md`, and the icon to both lists in `test/module-button-labels.test.js`
and `test/module-button-labels.browser.cjs`. Add the VIS and Trim styles the other icons have. Add a
`modelMaker` command in `src/commands.js` (no default key). The icon works with no model open, like
Forge (`app/App.jsx:1609`). Left click opens the window; it has no right-click menu.

## Create (`src/model-maker-commit.js`)

`bodyToModel(body, { version, name }) -> EditorDocument-ready model`:

1. `createEmptyDocument(preferences.newModelVersion)` (800 by default).
2. Create the sixteen bones with `createNode`, set names, parents and pivots.
3. Append one geoset named `Body`: positions, normals, UV0, 16-bit faces, `Groups` (one entry per
   distinct bone list, ids resolved to the new bones' ObjectIds), `VertexGroup`, and the Forge clay
   marking: `MaterialID = NO_MATERIAL` and `FORGE_ITEM_KEY` set, exactly as `addForgeGeosets`
   (`src/forge.js:254`) does, so the body shows as clay and the existing rule applies unchanged:
   Save is blocked until the body has a material and texture (`forgeSaveBlock`). Do not create a
   material or texture.
4. `recalculateExtents(model)`; `validateModel(model)` must report no errors.

`app/App.jsx`: a `createBody(recipe)` handler builds the document, calls
`install(newSession(doc))` (new tab named `<mold or own name> body.mdx`, pathless and dirty), selects
the new geoset, switches to the textured Vertex editor and frames it (same steps as `forgeItem`,
`app/App.jsx:1403`–`1418`), then closes the window. It never edits the previously active tab.
The same `bodyToModel` feeds the stage, so what is on the stage is exactly what Create makes.

## Own bodies (`src/model-maker-own.js`)

Copy the FX own-looks pattern (`src/fx-own-looks.js`, `app/FxLookBar.jsx`): schema `mdlxl-body`,
ids `own-<slug>`, a limit of 200 bodies and 256 KB each, stored where FX own looks are stored
(same desktop bridge and profile area, new file), **Save as…** names the current recipe (sculpt
included) or exports it to a file, **Load from…** reads a file, validates the schema
("This file is not a body." otherwise), adds it and opens it. Deleting and renaming work as in FX.

## Features (phase 4)

Small fixed-shape pieces that a mold can switch on; each is a closed or open-based island in the same
`Body` geoset, pushed into the head or body (Blizzard builds ears, horns and tusks as separate pieces
too). They appear as a **Features** part: click the feature on the body, or the head, to see their
controls. Each has an on/off `Check` and its sliders.

| Feature | Controls | Shape | Bones |
| --- | --- | --- | --- |
| Ears | Style (Round, Pointed, Long), Size, Angle | flat double-sided wedge of 3 to 5 triangles per side at H2/H3 side | Head |
| Tusks | Size, Spread | two 3-sided spikes (2 rings + tip) from the H1 front corners, curving up | Head |
| Horns | Style (Short, Curved), Size, Spread | two 4-sided tapered lofts (3 rings + tip) from H3/H4 | Head |
| Tail | Length, Thickness | 4-sided loft of 4 rings + tip from the back of T0 | new `Bone_Tail1`, `Bone_Tail2` under the pelvis, rings blended |
| Feet | Style (Boot, Hoof) | Hoof replaces Ft1/Ft2 with a short, tall, forward-tilted cone and a flat sole | Foot |

Mold defaults: Orc tusks and pointed ears; Troll tusks (large) and long ears; Tauren horns, tail and
hooves; Night elves long ears; Demon horns (curved). Exact ring positions and sizes are written into
this note by the builder before coding phase 4, in the same table style as the limb rings, and
reviewed by Claude first. Feature vertices are appended after all body vertices so body indices and
existing sculpt data never shift; features carry their own sculpt offsets keyed by feature id.

## Performance rules

- `buildBody` position pass must stay under 1 ms at High on the owner's PC; topology is cached.
- Slider, handle and brush updates go through one `createFrameCoalescer`: at most one geometry push
  per display frame, through the existing `forgeGeometryPreview` path, unchanged. The owner accepts
  the existing index and UV uploads for bodies up to 606 triangles. In phase 3, if a High-detail brush
  stroke measures slower than the display rate, report the measured stroke time and display rate.
- No model rebuild, no recogniser call, no validation during a drag. Those run on Create only.

## Files

New: `src/model-maker-params.js`, `src/model-maker-molds.js`, `src/model-maker-body.js`,
`src/model-maker-sculpt.js`, `src/model-maker-recipe.js`, `src/model-maker-commit.js`,
`src/model-maker-own.js`, `src/model-maker-features.js` (phase 4), `app/ModelMaker.jsx`,
`app/ModelMakerStage.jsx`, `app/model-maker-handles.js`, `app/model-maker.css`, the dock picture,
tests below, `docs/MODEL-MAKER.md` (short user and data guide, written in phase 5).

Touched: `app/App.jsx` (open state, `createBody`), `app/AppToolbar.jsx` (dock), `app/AppDialogs.jsx`
or wherever tool windows are mounted, `app/new-look.css` and the VIS/Trim styles, `src/commands.js`,
`scripts/hotkey-manifest.mjs` + `src/hotkey-manifest.json`, the five locale files,
`app/ToolIcon.jsx` (brush icons), `test/live-drag-frames.test.js`, the two dock test lists,
`test/ui-primitives.test.js` shell list if it names windows, `docs/agent-map.md` (new row),
`docs/TOOLBAR-DOCK.md`. `app/Viewport.jsx` only for the optional `onPointerRay` prop.

Do not touch: Forge, the Vertex editor's tools, XFER, the recogniser, Paint, UV, any imported library.

## Phases

> Round 2: phases 2 and 4 are built (see "Round 2"). Phase 3 and phase 5 remain as written, except that Create's Stand animation and the Transplant proof are done.

Each phase ends with: source tests for the phase passing; `npx vite build`; a packaged test build in
`D:\Claude\MDLxL\TestBuilds\model-maker`; every new or changed control clicked once in the packaged
build, hidden (`scripts\hidden-run.ps1`), zero crashes; the build opened for the owner with
`TEST MODEL MAKER <NN>.mdx` (a Footman copy with its textures in `TestBuilds\test-models`); a short
plain-language click list; a local commit; the report "saved on your PC, not online". Update this
note's state at each phase end.

**Phase 1: body, molds, sliders, Create.** `params`, `molds`, `body`, `recipe`, `commit`; the window
with Detail, mold list, stage (camera only), whole-body and per-part sliders chosen from a plain part
list in the right column (a row of part names above the sliders, until clicking parts arrives in
phase 2), Cancel, Create; dock icon; locales; hotkey manifest.
Owner checks: each mold looks like its race next to the reference picture; sliders do what their
names say; Create opens a clay body in a new tab; the open model is untouched.
Side-by-side look: `scripts/model-maker/mold-sheet.mjs` writes one HTML page (opened in Chrome, on D:)
with each mold's front and side clay picture beside the study's reference sheet at the same scale.

**Phase 2: click parts and gold handles.** Hover highlight, click to select, right column follows,
handles table above. The part-name row from phase 1 is removed.
Owner checks: clicking a part shows only its sliders; every handle moves the right thing, stays under
the mouse, and comes back when the mouse reverses.

**Phase 3: brushes.** Tool strip, five brushes, Mirror, Wire, Size and Strength, window Undo/Redo,
detail change keeping the sculpt.
Owner checks: brushes feel right on a 490-triangle body; Mirror keeps both sides equal; sliders after
sculpting keep the sculpted shape; Undo steps back one stroke or one slider change.

**Phase 4: features.** Ears, tusks, horns, tail, hooves; mold defaults.

**Phase 5: own bodies and handover.** Save as / Load from; proof that XFER Transplant animates a
created body (test below; no XFER change); `docs/MODEL-MAKER.md`; `docs/agent-map.md` row.

## Tests

Read `docs/TESTING-RULES.md` first. This is a new feature being built, so: tests that prove the new
behaviour, plus the source suite before each hand-back. The full packaged suite runs only at a release.

Source (`test/`):

- `model-maker-body.test.js`: exact vertex and triangle counts for Low, Medium, High; every vertex has
  a mirror and mirrored positions are exact; centre-line vertices have y = 0; closed surface (6 open
  edges, all on thumb bases); positive signed volume; no NaN; joint distances equal the length params
  (1e-4); `body.height` equals the highest vertex; each mold's height within 0.2 of the "Expected
  height" row; every param at its min and at its max, one at a time on every mold, still gives a valid
  closed body with no NaN; left-side vertices never have y < 0; `bulk` leaves lengths unchanged;
  the same recipe always gives byte-identical arrays.
- `model-maker-recipe.test.js`: clamping, unknown keys dropped, JSON round trip including sculpt,
  wrong-length sculpt rejected, history push/undo/redo and the 100-step limit.
- `model-maker-sculpt.test.js`: weights are 1 at the hit and 0 at `R`; reach never crosses to an
  unconnected part inside the radius (hand next to thigh); each brush's formula on a small fixture;
  Mirror gives exact mirrored positions and keeps the centre line at y = 0; Mirror off moves one side
  only; a stroke replayed from the same samples gives identical arrays; offsets survive a slider
  change in their local frame (sculpt the forearm, lengthen the upper arm, the offset from the
  parametric position in the ring frame is unchanged); detail resampling round trip; raycast hits the
  nearest front face and reports the right part.
- `model-maker-commit.test.js`: `validateModel` has no errors; MDX save and reopen keeps counts, bone
  names, parents, pivots and groups; the binding table above holds for every ring; every group refers
  to existing bones; the geoset has no material and carries the Forge item marking;
  `forgeSaveBlock` lists it; `suggestPoseRig` finds two arm chains, two leg chains and a body joint;
  `transferRig(model).ok` is true.
- `model-maker-transplant.test.js` (phase 5): `transplantSkeleton(body, donor)` with the SD Footman
  (`fixturePath('transfer-footman')`) and the SD Grunt succeeds and the result has the donor's
  sequences and passes `validateModel`. If a fixture is missing, use a similar native unit and say so.
- Existing lists and rules that must still pass: `ui-primitives`, `live-drag-frames` (new handlers
  added), `hotkey-default-overlaps` (manifest regenerated), `localization-catalogs`,
  `localization-current`, `module-button-labels`.

Packaged (`test/model-maker.electron.cjs`, hidden, shared helpers in `test/helpers/`): open from the
dock with no model and with a model open; a real mouse drag on empty stage changes the camera
quaternion; click every mold, every detail button, every part, every tool and toggle; drag one slider
and one handle and see the vertex positions change; one brush stroke changes positions and Undo
restores them exactly; the camera is unchanged by all of those; Create adds a tab, the earlier tab's
model bytes are unchanged, and the new tab shows a clay geoset; close and reopen restores the recipe.

## Not in scope (do not build)

Textures, UV layout, materials, paint; animations or any XFER change; attachment points, collision
shapes, portraits; hair, beards, clothes, armour, weapons; non-humanoid bodies; asymmetric sliders;
random or "surprise me" buttons; brushes in the Vertex editor; changing topology inside the window
(cut, extrude, subdivide: the normal editors do that after Create); storing the recipe inside the
saved model file.

## Review (Claude, after each phase)

- Reads the diff against this note; checks the generator against the ring tables by running the tests
  and by its own count and symmetry probes.
- Looks at the mold sheet and the stage in the packaged build (hidden) at Low, Medium and High.
- Checks the UI rules: no flavour text, theme variables only, `RangeField` everywhere, FX layout
  numbers, one part's controls at a time, camera never reset, one update per frame.
- Checks nothing outside the "Touched" list changed and Forge / Vertex / XFER results are untouched.

## Phase 1 handoff

The owner confirmed the skeleton table has sixteen bones. The body, recipe and Create tests cover all eleven molds, all three detail levels and slider extremes. They check opposing edge winding, the six thumb-base edges, joint lengths, bone pivots and each vertex's binding. MDX800 and MDX1000 both pass the binary round trip. The stage and Create share the generated body. The existing material-and-texture save gate applies to the created tab.

Owner files are in `D:\Claude\MDLxL\TestBuilds\model-maker`. Run `Open Model Maker Test.cmd` to open the test Footman, and open `mold-comparison.html` to see front and side views alongside the study pictures. Both Orc references are included.

1. Click **MAKE**. Choose **Orc**, then **Tauren**, and compare their silhouettes on the page.
2. Drag empty space to turn the body. Choose **Low**, **Medium**, then **High**.
3. Choose **Chest** and move **Shoulder width**. Choose **Body** and try **Height** and **Bulk**.
4. Click **Create**. The clay body opens in a new tab. Click the Footman tab to return to the original.

Claude reviews the local change from `21fcb326`. Owner silhouette grading is pending. Future phases remain in the plan.

### Verification

- Focused source tests: 89 passed, 0 failed, 0 skipped. The three test entry points failed against `21fcb326` before the generator, recipe and commit modules existed. At High detail, 2,500 warmed, alternating body builds measured 0.072 ms median and 0.143 ms at the 95th percentile.
- Final Windows package: Vite build passed. Packaging verified 1,759 runtime and asset files. The renderer asset hash was `7a05d52cd455e6dd3c5b38389cd345581d2919f2bd6ce3be6b6a7391651e55e5`. The updated dock picture, frame and label passed the hidden browser check.
- Hidden packaged test: 1 passed, 0 failed, 0 skipped, zero crashes. Real clicks exercised the 11 molds, three detail levels, 12 part choices, all 42 sliders, all 84 step buttons, dirty replacement and dismissal, Cancel, close, reopen and Create. A real mouse drag changed the camera quaternion. The controls preserved the camera. All 42 settled slider releases kept their exact positions and position-buffer version. The original Footman tab's serialized bytes and disk file were identical before and after Create. A separate hidden command-line launch opened `TEST MODEL MAKER 01.mdx`.
- Layout: 1140 × 740 at normal size, 190 / 682 / 230 columns and a 600-pixel-high stage. A real window resize selected 160 / flexible / 205. The shell's bottom padding measured 3 px at both sizes. All 22 clay views and 12 private reference images loaded in the local comparison page.
- Source suite: the first pass recorded 4,512 passes, 34 failures, four cancellations at the CI timeout and ten skips. The two Model Maker integration checks passed after registering the dock name and the intentionally unbound command. The unrelated shell timeout check passed on rerun. Rerunning the four timed-out FX files at concurrency two produced 243 passes, zero failures, cancellations or skips. The final affected UI checks passed 71/71.
- Detailed logs, skip reasons, per-test error comparison and package screenshot: `D:\Codex\model-maker-qa\source-comparison.md`, `packaged-qa-final.log`, `model-maker-stage.png`. Warcraft III gameplay was not exercised.

### Source-suite failure comparison

After affected reruns, Phase 1 had 4,758 passes, 31 failures, zero cancellations and ten skips. The complete `21fcb326` baseline had 4,668 passes, the same 31 failures, zero cancellations and ten skips. A separate export used its own Vite build and the pinned FFmpeg binaries. There were no additional failures on either revision.

The following 31 checks fail at `21fcb326` and with Phase 1. Each row has the same assertion or exception on both revisions. The comparison includes actual and expected values, ignoring timings and stack paths. None is listed in `.github/known-test-failures.txt`. All required files for these 31 checks were present. The owner accepted these inherited failures for the local handoff.

| Test file and exact test name | Listed in `.github/known-test-failures.txt`? | Caused solely by a missing local fixture or built asset? |
| --- | --- | --- |
| `ai-reach.test.js` — every module the audits found missing is in an area, and the new areas exist | No | No. The source module exists. Its FX catalog entry is absent on both revisions. |
| `fx-emitter-defaults.test.js` — Scorch marks starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Shells starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Webbing starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Hanging vines starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Netting starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Cracks starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Terrain patches starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Blood splatter starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `fx-emitter-defaults.test.js` — Chains starts with its intended particle defaults and offers its original emitters first | No | No file is missing. The checked-in expectations fixture lacks this preset’s entry on both revisions. |
| `skeleton-transplant.test.js` — P9 Footman on the Grunt: the hand mesh stays on the hand, only the weapon pieces ride the Grunt's weapon bone | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — P2 Kurgan on the Tauren: the skin lands on the Tauren's skin bones (neck 1, lower shins 10 each; 21 moved, 2 blended) | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — P4 Kurgan on the Tauren: every limb stretch but the shin points as the Tauren's, every trunk stretch keeps a constant angle, trunk joints turn as the Tauren's | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — T6 Kurgan on the Tauren: the hammer rides the Tauren's weapon bone from where the Kurgan holds it, and leaves the hand with it | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — T12 weapon side: on a donor whose weapon bone is on the other arm the hammer stays in the hand; mirrored, it rides that bone | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — WS4 a model that holds no weapon (the Murloc: its Weapon Ref hangs from its hand mesh, which rides the weapon bone) does not take the Headhunter's spear drop: the spear bone keeps the Headhunter's keys and the hand stays a hand | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — Q3 the donor's keys are the donor's: no rotation key of a donor joint carries a correction (the posture is in the bind pose) | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — H2 LowPolyWorks Ogre on itself: every geoset shows as in its own animations | No | No. The input Ogre loads with Death at sequence 9. The transplanted output lacks Death. |
| `skeleton-transplant.test.js` — V2 Revenant on the Skink High Priest is made with the weapon on the staff bone (it threw "reading elements of undefined": the hand Wrist1 went, all its skin on the weapon) | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — V3 White Wolf on the Far Seer: every key is on a signed 32-bit frame in time order (the Far Seer's animation "nothing" runs from 4294967129 to 0: KEYFRAME_ORDER) | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — HP1 Murloc on the LowPolyWorks Ogre: in Death the club the Ogre throws from its hand flies as far for the Murloc's size as for the Ogre's (its moves at the leg-travel ratio, 1.2 for a body ratio of 0.68, threw it 3.3 Murloc heights where the Ogre's lands 1.9 Ogre heights out) | No | No. The input Ogre loads with Death at sequence 9. The transplanted output lacks Death. |
| `skeleton-transplant.test.js` — RR1 Chaos Warlord on the Khorne Knight (a rider on a four-legged mount each): the demon horse's back takes the knight horse's through Walk, Stand and Attack - 1 (within 2 deg; the trunk line from the horse's hip centre to the rider's shoulders tipped both bodies to seat the riders alike: the back 21 deg off, every segment of horse and rider 12) | No | No. The models load and the transplant result fails its assertion. |
| `skeleton-transplant.test.js` — HG1 a donor read as one creature keeps its trunk moves at one ratio: the Forest Troll Shadow Priest's chest under the Orc Shaman and the Graveguard's under the Mountain King move as the donor's, scaled alike on every axis (the trunk map of K1 is for a rider read with its mount; on these bipeds it stretched the chest's moves by the trunk's length and width ratios and their arms went inside their bodies, ok -> look-bad) | No | No. The models load and the transplant result fails its assertion. |
| `surface-effects.test.js` — FX sliders rebuild the preview on release only | No | No. The FX source contains 13 slider rows. The assertion expects 12. |
| `transplant-autofix.test.js` — detached pipe stays rigid in the scaling donor’s hand | No | No. The models load and the transplant result fails its assertion. |
| `transplant-bow.test.js` — nightelf__archer keeps the entire bow and string together through a donor weapon swing | No | No. The models load and the transplant result fails its assertion. |
| `transplant-bow.test.js` — creeps__highelfarcher keeps the entire bow and string together through a donor weapon swing | No | No. The models load and the transplant result fails its assertion. |
| `transplant-support.test.js` — The upper arm stays attached through the Bear slam on orc__tauren | No | No. The models load and the transplant result fails its assertion. |
| `transplant-support.test.js` — The Tauren keeps the width of its rear shin sections through the Bear walk | No | No. The models load and the transplant result fails its assertion. |
| `transplant-support.test.js` — Chieftain rear hock sections preserve their standing width and slam reach | No | No. The models load and the transplant result fails its assertion. |
| `transplant-visible-parts.test.js` — creeps__thunderlizard on nightelf__huntress clears head | No | No. The models load and the transplant result fails its assertion. |

## Round 2 handoff (3 December 2026)

Test build: `D:\Claude\MDLxL\TestBuilds\model-maker-02` (`Open Model Maker Test.cmd`, test model
`TestBuilds\test-models\TEST MODEL MAKER 02.mdx`). `mold-comparison.html` beside it is the side-by-side page from
`scripts/model-maker/mold-sheet.mjs`, rerun on the new bodies.

Checks run on this revision:

- `node --test test/model-maker-*.test.js`: body (closed skin, mirror, counts, joints, every slider
  limit, molds are different bodies), handles (every handle on every mold follows a 5-unit drag
  within a quarter unit and moves only its own slider; a click picks the part it lands on; both
  were seen to fail on a deliberately broken drag and picker), Create (bindings, one Stand, MDX
  reopen), and Transplant from the Footman onto all eleven molds (every part follows, fit good).
- Hidden packaged run, `test/model-maker.electron.cjs`, real mouse: 11 molds (each fitted into the
  stage, angle kept), 3 details, 12 parts picked by clicking the body, 39 handles dragged with
  Undo, Redo, Undo each, 52 sliders dragged and stepped, replace dialog, close and reopen, Create,
  then Transfer > Transplant from the Footman onto the made body (13 animations, no Poor fit).
  Zero page errors. Needs `MDLXL_TEST_EXE` and `MDLXL_PLAYWRIGHT_MODULE`
  (`D:\Claude\tools\node_modules\playwright-core` on the owner's PC).
- Source suite (`node --test test/*.test.js`): 4,857 tests, 4,817 pass, 9 skipped, 31 fail. The 31
  are name for name the 31 that fail on main (table under "Source-suite failure comparison").

Not run: Warcraft III itself; the full packaged suite (release only).

## Round 3 — what the code is now

The combined local branch is `codex/model-maker-3`. Build 07 opens the named Footman through `D:\Claude\MDLxL\TestBuilds\model-maker-07\Open Model Maker Test.cmd`. The item commits, before-and-after results, suite comparisons and five packaged captures are under “Second run” in `D:\Codex\model-maker-3\report.md`.

- **Stage and polygons.** Only `app/ModelMakerStage.jsx` enables the faceted clay material and back light in `app/Viewport.jsx`. `src/model-maker-refine.js` owns the curved midpoints, bone-group unions and interpolated frames. The Polygons slider acts on the selected part or all parts. `src/model-maker-make.js` shares the refined, sculpted geometry across the stage, handles and Create.
- **Recipe and sculpt.** `src/model-maker-recipe.js` upgrades v2, normalizes the v3 cuts and texture settings and validates sculpt offsets against their original mesh. Round trips preserve the float32 offsets. `src/model-maker-sculpt.js` owns picking, brush reach, the four strokes, mirror and transfer across mesh changes. The sculpt mesh follows Detail, part refinement and the active feature flags, including Face and Bust. `app/ModelMaker.jsx` owns the frame-coalesced preview, settings and recipe history.
- **Cut.** `src/model-maker-pieces.js` reads part boundaries from shared triangle edges and names the connected pieces in body-part order. On a detailed head, either neck seam in a recipe expands to both. The stage highlights, cuts or rejoins the whole ring with one click and one Undo. The simple head uses its single neck seam. The face perimeter has its own cut.
- **Textures and Create.** (Round 5 changed this: a picture goes on the picked part alone and has a Repeat, not a size.) In round 3 the Parts tool applied the library choice, size or Clear to all parts of the picked cut piece. With Body selected, it applies the change to every part. The stage reloads saved paths and retains the selected bytes for Create. `sliceBody` copies whole-body normals and generates mirrored cylindrical charts with flat projection on caps, optional pieces and near-collapsed wraps. `src/model-maker-commit.js` builds the same pieces for the stage and the new document. Each distinct image shares one material. Untextured pieces keep their clay.
- **Animations.** `app/TransferLibraryPicker.jsx` shares the Warcraft III model picker with Transfer. `app/model-maker-animations.js` stages the current body and the donor through the Transplant builder. `createBody` applies the matching result and loads the chosen textures into the new tab. Play and Pause keep the camera interactive. Still restores the shaping tools.
- **Packaged checks.** The default `test/model-maker.electron.cjs` exercises the menus and stage with the real mouse, including the Human woman’s Bust handle, both head meshes, sculpt, cuts, textures and Create. Body definitions supply the parts, molds, handle keys, slider list and geometry counts. The five report pictures come from this same run.

## Round 3 — Claude Code's half (3 December 2026)

The owner on the first round 3 build: ears and tusks "i can barely control the shape"; women have "the
same male chest"; "Play stays play when i press it, never pause"; "mouse shows rotation all the time
even when not rotating"; "i cant really sculpt the face with the shape controls"; and, for the face:
"there is a lack of detail - i cant work with this shape only, needs to have fine tuning - like an
RPG!! so that later i can actually animate it. not always - e.g i can add detail but i can also keep
the simple shape."

What was built, in `src/model-maker-body.js`, `-params.js`, `-molds.js`, `-recipe.js`, `-handles.js`,
`app/ModelMaker.jsx`, `app/ModelMakerStage.jsx`, `app/Viewport.jsx` and `app/viewport-cursors.js`:

- **Face detail** (hidden param `face`, 1 or 0, on in every mold; the Face detail button shows in the
  Head and Face columns and is one Undo step). On, the head's four rings are replaced by ten: jaw,
  lower lip, mouth, under the nose, nose tip, under the eye, eye, brow, forehead, top. Six are whole
  rings of 14 points; four are face rows of 9 (columns 0 to 4 only), so the back of the skull keeps
  half the rows. The face is a mesh part of its own (`face`, seams `head|face` and `face|neck`; the skin under the
  jaw is neck, as on the simple head) with ten sliders and five handles. The simple head's ring names `H1`-`H4` stay as aliases (`F0`, `F4`, `F6`, `F9`), and
  `rings.faceEdge` is the closed edge of the face. Off, the body is the round 2 body to within 0.004.
  The head has about 250 triangles instead of 72 (Medium).
- **Bust** (`bust`, 0 for men, 5 in the two woman molds): each side of the chest gets a mound of its
  own, about 24 triangles: a ring of eight points (`bustL`/`bustR`) around a tip (`bustTipL`/`bustTipR`),
  set into the chest in place of its own skin between the armhole row and one more trunk ring `TB`
  (the line under the bust). The shape: a long slope
  from the collar to the tip, the mound fullest under its middle, a short turn straight back to the
  ribs under it, and a valley between the two sides. All of it exists only while the slider is
  above zero, and then the chest muscle's own shelf (`pecs`) is not under it. The numbers are the
  `BUST` table at the top of `src/model-maker-body.js`. The mound stays under the line from the
  collar to the armhole: on broad shoulders the armhole hangs low, and a mound that rose past it
  folded the skin (test: every face of a bust looks forward, on every mold, detail and size). The
  Bust handle is the tip, and like ears and tusks it is there only while the piece is, and a drag
  stops one step above zero.
- **Piece shapes**: Ear width, Ear sweep, Tusk thickness, Tusk spread, Horn thickness, Horn curl, Tail
  thickness, Tail lift. A slider row can carry `needs`; it shows only while the body has that piece.
  With Face detail on, tusks sit in the lower lip beside the corner of the mouth.
- **Play / Pause / Still**: the Animation list starts with Still (the shaping pose, with handles). Play
  from Still starts Stand; the button reads Pause while the body moves; Pause holds the frame; the
  stage clock starts over only for another animation or another animated body.
- **Stage cursor**: `Viewport` takes `idleCursor`; the stage shows the arrow, a hand on a handle, and
  the turning cursor only during the drag that turns the view. No other viewport passes it.

What the next agent must know:

- Topology now depends on six flags (`ears`, `tusks`, `horns`, `tail`, `face`, `bust`), in that order
  in `bodyFeatures`, the topology cache key and `featureOrder` (recipe). `BODY_PARTS` has 12 entries
  besides Body, `SEAMS` has 12 (`head|face` and `face|neck` occur only with Face detail on). Code that walks parts or seams must read those
  lists; nothing may assume four head rings, a vertex count, or that `H3` is the brow.
- A handle that reads "the farthest point of a ring" can jump to another point when a slider changes
  which point is farthest (cheekbones against head width did). Face and bust handles name their point.
- Merging `codex/model-maker-3` (second run): expect conflicts in `ModelMaker.jsx` (Play state is now
  `playing` + `clip`, where a null clip is Still), `ModelMakerStage.jsx`, the recipe and params. Brush,
  Cut and texture tests that list parts or seams need `face` and `head|face`.
- The faces were shaped against measured reference heads on the owner's PC (170 to 450 triangles per
  head, the same plan in all: brow ledge, sockets, nose wedge, cheekbones, mouth line, chin). The
  nine non-Human faces are by eye and wait for the owner's grading, like the molds themselves.

## Round 4: lean bodies, Frame and Legs, plain face, opening mouth (3 December 2026, Claude Code)

The owner on build 07: "it seems like i can only create wide body shapes and in general limited to one
type per race - have a look for missing controls"; "face starts a bit too detailed - it should be
possible to reach high detail"; "it should also allow for a mouth slit - for animating portraits".
He ordered three items ("Go, you build"). Local only, test build 08.

- **Frame and Legs** (Body column, percent, 100 = the mold): Frame scales shoulder joints, chest,
  waist, hips, hip joints and stance together; Legs lengthens thigh and shin and shortens the torso
  by the same amount, so the height stays. At 100 the body is byte-identical to before. The Frame
  label is shown through the catalog entry `body` + U+0004 + `Frame`, because the plain word already
  means an animation frame in the catalogs.
- **Six more molds**: Lean human, Lean elf, Lean elf woman, Beastman, Ratman, Lizardman (16 in all).
  Trunk and limb proportions of the lean ones were measured on hand-made bodies of that build on the
  owner's PC (private study, not in the repository); everything else is by eye and waits for the
  owner's grading. A mold whose chest is wider than its shoulder joints, or whose shoulders are too
  thick for a short torso, folds the bust and the armhole: keep the rib cage inside the shoulders.
  The handle test needs handles 4 units apart, which sets a floor on head and hand size.
- **Two face levels** (`params.face`: 0 simple head, 1 plain face, 2 fine face; recipe version 4).
  Every mold starts with the plain face: seven head rows (jaw, mouth, nose tip, eye, brow, forehead,
  top) and four face columns, 112 head and face triangles on Medium. The fine face is the round 3
  face, byte-identical (226). Rings keep the fine face's row names (`F0`, `F2`, `F4`, `F6`-`F9`), so
  nothing may assume `F1`, `F3` or `F5` exist; the handles read `rings.headSide`, `rings.cheekbone`
  and `rings.mouthCorner`. The layouts are the `HEADS` table. Older recipes had only the fine face:
  versions below 4 load `face: 1` as 2, and a sculpt block that names `face` gets `fine` added.
- **Polygons on the Face part** has one step more than the other parts: step 0 is the plain face,
  step 1 the fine face, steps 2 and 3 split the fine face (shown as x1, x2, x8, x32). `polygonStep`
  and `setPolygonStep` in the recipe module own that; `polygons.face` is forced to 0 on a plain face.
  Whole-body Polygons moves the face one of its own steps. Face detail on always gives the plain face.
- **Mouth** (`params.mouth`, button under Face detail; flag `mouth` in the topology key and
  `featureOrder`, after `fine`). The mouth row gets a second row of points for the lower lip, in
  the same place (`topology.twin` pairs them), a corner point shared by both, and a small closed
  pocket behind the lips (`rings.mouthBack`). A `Bone_Jaw` node (child of the head, last in the
  list: index 16, or 18 with a tail) carries the lower lip and chin (`jawShare`), the corner half;
  tusks follow the jaw. Twins must stay one skin point while the mouth is shut: normals go through
  `bodyNormals` (welded), the refiner pairs the new midpoints, `makeBody` and the brushes average
  the pair after every move. `sliceBody` treats the pocket as part of the face. Create passes
  `mouthInside: true` to `bodyToDocument`, which gives the pocket its own geoset "Mouth" with
  Blizzard's `Black32` texture; the maker's own stage keeps it in clay.
- **Known limits.** Create with animations replaces the body's bones with the donor's, as Transplant
  always does, so the jaw bone exists only in a body created without animations (the lips stay
  split and follow the donor's head). The two findings of the build 07 review are still open and
  were not ordered: created cut pieces share one bone-group list, and a face textured before Face
  detail is switched on shows clay.
- **Checks.** `test/model-maker-body.test.js` covers both faces with and without the mouth on every
  mold; the pieces test keeps the 60 pinned bodies (simple head and fine face) byte-identical and
  runs the plain face without a pin. `test/model-maker.electron.cjs` clicks the face Polygons steps
  and the Mouth button on both faces and reads every mold and slider from the definitions.

### Round 4, second pass (owner on build 08)

The owner: "Remove lizardman, skaven, change beastman to lean demon"; "mouth - where is it? ... i told
you to give me a mouth i can see for aniamting - make sure its clear its there". Test build 09.

- **Molds**: Ratman and Lizardman are gone and Beastman became **Lean demon** (the Demon with the
  Lean human's build, then by eye): 14 molds.
- **Mouth open** (`params.mouthOpen`, a Face slider shown while Mouth is on, 0 to 100, 40 in every
  mold; 100 turns the jaw `MOUTH_GAPE` = 30 degrees). `buildBody` makes the mouth shut and then turns
  the jaw-bound points about the jaw pivot, weighted as the skin is, so the created body's jaw bone
  can shut it again. The body is created as shown. Switching Mouth on picks the Face, where the
  slider is.
- **`lips` and `twin`**: `lips` is the lip pairing of the mesh (always there with a mouth); `twin`
  is the same pairing only while the mouth is shut, and every weld (normals, refiner, `makeBody`,
  brushes) reads `twin`. `refineTopology` caches by the shared face buffer, so it must read `lips`:
  reading `twin` cached an unpaired mesh for the shut mouth too.
- **Dark inside in the maker**: the stage and Create both take their pieces from `modelPieces` in
  `src/model-maker-commit.js`; the "Mouth" piece comes last so the other pieces keep their places.
  The maker loads `MOUTH_TEXTURE` from the game files while the body has a mouth and hands it to
  Create with the chosen textures (a missing picture shows the viewport checker).

## Round 5: textures per part, horn and ear sliders, small pieces, Simplify, Edit UV (3 December 2026, Claude Code)

The owner on build 09: "allow me more control over horn curls, ear shapes", "allow me to add fur, claws,
scales, some minor details", "keep it WC3 savvy, it stays low poly unless the slider goes up",
"Whatever comes - i should be able to play with it and mold it fruther", "At the end before i create -
i should be able to 'simplify' the mesh", "textures - very poor, let me edit uv maps directly in this,
allow me to quickly cut parts apart and apply single textures to them while i edit the actual part -
now it applkied to the whole model and used the whole texture as a reapeated teture over evertyhting".
He approved five items ("Go, all five"). Test build 10. A Both/Left/Right switch for sliders and
handles was offered and **not** ordered; do not build it unasked.

- **Textures per part.** A picture goes on the picked part alone (`textureParts` in
  `app/ModelMaker.jsx`), which makes that part a piece of its own; with the whole body picked it goes
  on every part. A texture is `{ path, repeat }`: `repeat` (1 to 8, slider **Repeat**) is how many
  times the picture goes around and along the part, and 1 lays the whole picture on it once
  (`chartUVs` in `src/model-maker-pieces.js`; a chart's `low` and `span` are the part's own height,
  without horns, ears and other added pieces). Recipes that still hold the old tile `size` get 1.
- **Horns and ears.** `hornBend`, `hornTwist`, `hornTip`, `hornPlace`, `earHeight`, `earTip`,
  `earDroop`. A drooping or round ear has a ring of three points in its middle: feature `earMid`
  (on while `earDroop` or `earTip` is above zero). At their starting values every old body is
  byte-identical (the pinned hashes pass).
- **Small pieces**, each a slider where zero means none: `claws` (three finger claws and a thumb
  claw a hand), `toeClaws` (three a foot), `spikes` with `spikeWidth` (five down the back, on trunk
  rings `SPIKE_ROWS`), `mane` (four tufts: two on the neck, two on the head), `armFur` and `legFur`
  (three tufts down the back of a forearm or a shin). A piece on a limb is three points and a tip
  with a twin on the other side; one on the middle of the back is four points and a tip. All are
  closed underneath, belong to the part they stand on (so its Polygons step and the brushes work on
  them), and come after the tail and before the mouth points. `spike()` in `buildBody` places them.
  New features sit at the end of `featureOrder` and of `bodyFeatures`, in the same order.
- **Simplify** (`recipe.simplify`, 0 to 100, the slider left of Cancel). `src/model-maker-simplify.js`
  runs `reduceGeosetDensity` on each piece with a limit on how far the shape may change (at 100: 3% of
  the body's height) instead of a triangle count: a count alone removed whole heads. Kept whatever
  goes: the edges of a piece, points that share a place (picture seams, shut lips) and every point
  that follows two bones (the joints' rings). `reduceGeosetDensity` got two options for this,
  `maxError` and `locks`; without them it does what it did. The body in the maker stays whole. The
  stage shows the simplified look while the body is at rest (a slider or brush in use shows the whole
  body), the footer shows its triangle count, and Create and the animation transplant get those
  pieces (`pieces` of `bodyToDocument`). Create waits until they are worked out.
- **Edit UV.** With a part picked that has a picture, **Edit UV** puts `app/ModelMakerUV.jsx` in
  place of the mold list: MDLxL's own `UVEditor` on that piece and its picture, with Select, Move,
  Rotate, Scale, All and Automatic. Every finished drag is one Undo step. The edited map is kept
  corner by corner in `recipe.uv[first part of the piece] = { key, values }` (`cornerUVs`), so slider
  and brush changes keep it; `key` names the piece's parts, the body's point count and the piece's
  triangle count, and a map whose key no longer fits (Polygons, Detail, a cut, a piece switched on
  or off, another picture next to it) is ignored and the piece is laid out by itself again. Clearing
  the picture removes the map. Repeat hides while a map is edited by hand.

### Verified

- Source tests: 537 pass (`test/model-maker-*.test.js`, localization catalogs, hotkey and UI
  primitive tests, `test/mesh-density.test.js`).
- 252 bodies (14 molds, three details, three faces, with and without Polygons) with every new slider
  on: finite, mirrored, no edge used more than twice; 1,554 small pieces face outward.
- Simplify on bare, x4 and x16 bodies with cuts and pictures: valid models, no new open edges.
- The hidden click-through passed in full on packaged build 10 (87 slider drags, 45 handle drags,
  zero page errors). It drags every new slider, takes `details.png`, and runs Edit UV (tools, a
  drag, Undo, Redo, Automatic) and Simplify (count, stage look, Create with that count): `uv.png`,
  `simplify.png`.
- Two changes to the click-through itself, neither an app flaw: a handle drag whose first diagonal
  lies almost square to the handle's line now goes on to the other diagonal in the same drag (the
  ear handle moved 2.8 px and was counted as still); the `details.png` step does not click beside
  the body, because after all sliders the body covers the stage corner.

### Known limits (told to the owner)

- An edited UV map is dropped when the piece's mesh changes (Polygons, Detail, cuts, pieces on/off).
- Simplify leaves joint rings alone, so a bare body loses few triangles; it works on what Polygons added.
- At high Simplify small claws and tufts can go.

## Round 6: Finish shaping, the real UV Wrapper, a bust of its own, every part all ways (3 December 2026, Claude Code)

The owner on build 10: the maker's own UV map was the wrong tool ("let it open the standard UV
editor"); he wants vertex editing and the whole vertex toolset, and the maker "as big as any other
editor". Of three ways offered he chose **C**: shape with sliders and brushes first, then **Finish
shaping** hands the body to the full vertex editor; no sliders after that. Also: the bust "relies on
torso ... dont gate - every part can be edited any way. boobs gotta be big"; asked which fix for the
other parts, he chose "Every part, all ways".

- **Window.** As big as the program window but 8 px around (`app/model-maker.css`); right column 260 px.
- **Finish shaping** is the old Create (same `model-maker:create` id): the body becomes a new tab, which
  opens in Vertices as every new tab does. `useBodyAnimations().create(extras)` passes extras through.
- **Edit UV** finishes shaping too: `create({uvPiece})` names the picked part's piece; App `createBody`
  selects that geoset alone and `openUVOnInstall` opens the UV Wrapper once the new tab shows. The
  maker's own map (`app/ModelMakerUV.jsx`, `recipe.uv`, `cornerUVs`) is removed.
- **Bust.** `bust` (0-40) is how far it stands out; past `BUST.full` (5, the fullest mold) the mound
  grows with it, outward only (`BUST.inside`), so a big bust is a dome, not the spike the owner saw at
  10. `bustWidth`, `bustHeight` (0 = follow the chest, shown as the measured `body.bustMeasure`; any
  value is the mound's own, whatever the chest does), `bustLift`, `bustGap`. A mound of its own size
  or a grown one moves the chest points around it out (`BUST.room`) so nothing folds: 0 backward
  faces for every mold, detail and bust 6-40 (`D:\Claude\research\model-maker-parts\fold.mjs`).
- **Every part all ways.** New: neck Depth, waist Length and hips Length (percent; the torso grows with
  them, `along` in `buildBody` remaps the spine), Depth (front to back, percent) for upper arm,
  forearm, thigh and shin, Ear thickness. Every slider in units has twice its old upper limit.
- Old bodies are byte-identical (pinned hashes pass) up to bust 5; a saved bust above 5 now grows.
- **Slider release echo (every slider in the app).** React can pass a slider's release (the native
  change event) on to `onChange` too; `useRangeCommit` took it as a new drag, so the body was rebuilt
  with the same shape after the release, and the draft lingered until the slider lost focus. It now
  ignores that same event (`released` in `app/Fields.jsx`, unit test in `test/ui-primitives.test.js`).
  Found by the click-through on thigh Thickness; any slider could hit it, depending on its numbers.
- Edit UV makes the opened piece the only editable geoset of the new tab (`viewState.selectable`):
  a new tab otherwise allows only geoset 0, which filtered the chest out and left the UV Wrapper shut.
- The click-through picks the face from the whole body after the sweep: on the giant swept body the
  Head's gold handles cover its small face.

### Verified (round 6)

- Source: 526 tests pass (Model Maker, UI primitives, localization, hotkeys).
- Packaged click-through on build 11 (hidden, 4 Dec): every mold, 45 handle drags, 99 slider drags
  released without a second upload, 198 steps, Finish shaping, Edit UV into the UV Wrapper on the
  chest, eight captures, zero page errors.

### Known limits

- Bust 20 and above is big and blocky at low detail (no limits asked); Polygons smooths it.

## Round 7: woman bodies start like the Lahmian vampire (4 December 2026, Claude Code)

The owner on build 11 (a saved Bust 10 body, huge): "give people the options to make what size they
want but dont start like that - use my laahmiah vampire as a refernce for corect sizer and shpae". Of
three changes offered he said "Yes, all three".

- **Start shape.** The Human woman column in `src/model-maker-molds.js` is measured from the Lahmian
  vampire (outline front and side). Night elf woman and Lean elf woman got the same chest shape and keep
  their own build. Men and other molds are byte-identical; only the woman fingerprints in
  `test/fixtures/model-maker-uncut-hashes.json` changed. Every slider keeps its full range.
- **Gentle growth.** `bustSize(value)` / `bustValue(size)` in `src/model-maker-body.js`: up to
  `BUST.full` (5) the slider is the size; above it the size grows on a curve to `BUST.most` (4x) at
  `BUST.top` (40). 10 is a little fuller, 20 big, 40 huge. The mound sits higher (`middle` .64, `up` .9);
  `bustLift` squashed the mound and stays 0. A bust wider than `BUST.reach` of the chest moves the chest
  points around it too (`own`), so nothing folds.
- **Handles.** The Bust handle drags on the curve (`CURVES` in `src/model-maker-handles.js`), so it stays
  under the pointer at the flat start. The chest Width handle skips the points around the bust
  (`bustEdgeL`). Head, cheekbone and neck limits keep every handle at least 4 units apart.
- **Build 12** starts from the owner's build 11 profile with only the saved Model Maker body removed.

### Verified (round 7)

- Source: Model Maker, UI primitives, localization and hotkey tests pass; 0 folded faces for bust 1-40,
  every mold and detail.
- Packaged click-through on build 12 (hidden, 4 Dec): every mold, 45 handle drags, 99 slider drags, Finish shaping, Edit UV, zero page errors.
- Comparison pictures: `D:\Claude\research\model-maker-parts\compare12\`.

## Tutorial sequence: building the demon (4 December 2026)

The owner shaped these horns himself in build 12 ("use this!") and asked for the steps to reach the
demon as pictures, and for this note "so we can re-use this sequence for the tutorial". Reuse the
same steps and values for the tutorial; one picture (or clip) per step.

The values below are read from his saved body (build 12 profile, `mdlxl-model-maker-recipe-3`),
copied read-only to `out\garithos\owner-ls\owner-recipe.json` in this worktree. A first version of
this list used only the slider values from his screenshot plus invented tail, claws and chest sculpting;
that was wrong ("those are NOT the horns I made"). His saved body keeps the result, not each stroke.

1. Pick **Demon** (Detail **Medium**).
2. Click the head. **Head height 23.3**.
3. **Horns 29**. Horn shape: **Horn angle 10, Horn thickness 4.1, Horn curl 85, Horn bend 0,
   Horn twist −10, Horn tip 75, Horn place 30**.
4. Sculpt the horns with the brushes at head Polygons ×1 (his sculpt moves 26 head points, up to
   4.9 units). His many strokes are not recorded one by one; the pictures show one Pull and then
   load his finished body.
5. Head **Polygons ×4** (one step up).
6. **Cut**: click the neck, shoulder and hip rings (pieces Head, Torso, Arms, Legs).
7. **Finish shaping**: the body opens in Vertices.
8. **Transfer → Transplant**, Open file: the Kurgan Warlord (`transfer-kurgan` test model), Attack - 1.

How the pictures were made: `node D:\Claude\research\model-maker-parts\garithos-shots.cjs <folder> steps`
against a packaged build, run hidden through `scripts\hidden-run.ps1` with `MDLXL_TEST_EXE` and
`MDLXL_PLAYWRIGHT_MODULE` set; `TURN=-120 ZOOM=200` faces the demon front-on; `OWNER_RECIPE=<owner-recipe.json>` and
`RETURN_TURN=-120` load his exact body in step 4 and turn the camera back. A throwaway profile
is used, never the owner's. The script also has `all` (the post set), `face` and `horns` modes.

Known: each horn is three straight pieces; at Polygons ×1 the curl shows as corners. More horn pieces
were offered, not ordered.

## Round 9: a mouth that is a seam, tool options on top, digits that fit, embedded claws (5 December 2026, Claude Code)

The owner on build 13 (Codex): the mouth must be a closed seam that a jaw bone opens later; the
maker only previews the opening so the user sees what moves. Tool controls were far from where he
looks (the top). Claws were chunks; they only work growing out of the finger or toe. Tusks were flat,
horn and tusk roots not embedded. Face sliders could not make narrow or odd faces. Fingers looked like
claws. Polygons belongs at the top of every part. "Don't gate users."

What changed:

- **Mouth.** The saved model is always shut (`params.mouthOpen` is forced to 0 in `normalizeRecipe`;
  the old Mouth open slider is gone). The face panel has **Open** (stage only, `mouthPeek`), **Test
  mouth**, **Mouth corners** and **Mouth inside** (`mouthDepth`, how far back `mouthBack` sits). The
  lip line is drawn on the stage in Parts mode (`mouthSeam`). The opening is a lens: chin and lower
  lip ride the jaw, corners stay. Rule kept: no geoset pose has an open mouth.
- **Face.** Width, Length and Depth (40-160%, centred at 100%), Jaw and Chin, and every face slider
  starts in the middle and goes both ways. They narrow the face below the brow; they never flatten it.
- **Top bar.** A shaping tool's options (Size, Strength, Mirror, Clear shaping; for Outline a hint
  and New outline) sit in the top bar next to the tools. Their room is kept for every tool, so the
  stage never moves when a tool is picked. Clicking a point the outline cannot reach starts a new outline.
- **Polygons** is the first slider of every part.
- **Fingers and toes** are sized from the palm and foot (`DIGIT_NORMAL`, `lengthScale`,
  `thicknessScale`), so at the middle setting they fit side by side with blunt tips.
- **Claws** on Fingers, Toes and Talon feet grow out of the last ring of the digit (no separate tip
  vertex: `digitClaw`/`placeDigitClaw`), curved, tapered. Fist hands and Block feet keep the old claws.
- **Tusks** are round from the root (`roundTusks` feature flag keeps old sculpt blocks decodable),
  sunk into the jaw, with **Tusk curl** and **Tusk tip**. Horn bases start inside the skull.
- **Raise below the skull.** `skinAt` takes the skin at the nearest height that has some, so a piece
  lowered under the jaw stays on the skin and Apart still moves it (before, it fell to the head's axis
  and Apart did nothing). Bodies whose ray already hit are unchanged.
- The cheekbone handle stops at zero (below that the cheekbones meet the nose); the slider goes further.
- 26 new strings in all five catalogs.

Verified:

- Source tests: 537 pass (`test/model-maker-*.test.js`, localization catalogs, UI primitives, hotkey
  overlaps). 30 uncut hashes (Orc, Troll, Tauren, Ogre, Demon) and 14 gate files re-pinned for the
  new tusks and horn roots.
- Hidden packaged click-through on build 14 (`test/model-maker.electron.cjs`): pass, zero page
  errors, 14 molds, 159 slider drags, 318 step clicks, 45 handle drags. It now also clicks Open, Mouth
  corners, Mouth inside, Test mouth, Outline and New outline, Fingers, Toes and Talon and their sliders.

Test build: `D:\Claude\MDLxL\TestBuilds\model-maker-14` (`Open Model Maker Test.cmd`, model
`TestBuilds\test-models\TEST MODEL MAKER 14.mdx`).

Known: Fist and Block claws are still the old spikes. Per-finger panels (a click on one finger) were
not part of the click-through.

## Round 10: piece tools for one horn, tusk or ear copy (5 December 2026, Claude Code, branch `claude/mm-piece-tools`)

The owner: "If I cannot take and move the horns what is it good to have multiple items? [...] I want
to click and move stuff, but I want accurate moves - so a small toolset where I put the green box
[top-right corner of the 3D stage]". Then: "Keep some sliders for mirrored quick moves, but give full
control with editing tools".

What changed:

- **Edits per copy.** `src/model-maker-piece-edit.js`: each copy (`earL/R`, `hornL`, `horn2L`,
  `horn3L`, `tuskL`, `tusk2L`, `tusk3L` and the R ones) can have `{move, turn (quaternion), size}`
  in `recipe.pieces`. `buildBody` applies them right after the placement loop
  (`applyPieceEdits`, one line after `writingSide=null`), about the copy's base ring centre, so the
  base stays sunk where it was; positions and point frames turn together. The placement sliders
  (Raise, Apart, Turn, Tilt, Horn place) are untouched and still move every copy; an edit rides on
  top. `normalizeRecipe` keeps only real edits and leaves `pieces` out when there are none, so
  recipes without edits build byte-identical bodies (pinned hashes unchanged).
- **Picking.** In Parts, a click on a horn, tusk or ear picks that copy (`pieceCopyAt`, which also
  climbs Polygons midpoints to their cage points). The copy is outlined in the theme accent
  (`--ui-accent`); a hovered copy shows dashed. The gold head handles hide while a copy is picked.
  Escape or a click on empty space puts it down.
- **Tools.** `app/ModelMakerPieceTools.jsx`, top-right of the stage: Move (the main editor's
  arrows and plane squares, `movementAxisHandles` + `gizmoMoveTranslation`, Shift keeps one
  direction), Rotate (`useStageRotate`, Vertices rotate settings, degree readout, Shift fine),
  Size (free-size handle at the tip, `movementFreeScaleValues`, % readout), Mirror (on by default:
  the twin gets the mirrored edit) and Reset (this copy's edit; with Mirror its twin's too). Arrow
  keys nudge a focused handle. Drags are coalesced per frame, one Undo step each.
- **Camera to the overlay.** `Viewport` reports its camera through `onStageCamera` once per drawn
  frame and only when it changed; the stage hands it to the tools through a small feed so the stage
  does not re-render while the view turns.
- 13 new strings in all five catalogs; hotkey manifest lists the five tool controls.

Verified: source tests `test/model-maker-piece-edit.test.js` (per-copy move/turn/size, Mirror,
Reset, Polygons picking, save/undo round trip, no-edit byte identity) and
`test/model-maker-piece-tools.test.js` (renders the real component for Move, Rotate and Size).
`test/model-maker.electron.cjs` has `verifyPieceTools` (also `--pieces`): pick a horn copy with the
mouse, drag an arrow, a square, a ring and the size handle, Undo/Redo, Mirror off, Reset, Escape.
Not yet run packaged.

## Round 11: one tidy right panel (5 December 2026, Claude Code, branch `claude/mm-panel`)

The owner: "for ALL menus and controls ITS A MESS!! finding stuff takes ages, where do I add claws?
ok, where do I move and edit claws? where is the leg itself?". Built from the plan shown to him
(`D:\Claude\research\model-maker-layout\plan.md`, `inventory.md`, `mockup.html`).

What changed:

- **Sorting is data.** `src/model-maker-panel.js` gives every slider key a section and a short word
  (`PANEL`); `panelSections(part, features)` returns the sections in the fixed order Shape, Pose, one
  per piece in body order. Texture (and on the whole body Parts and Pieces) are the window's own.
  A key the table does not name falls back by name: a bend, angle, curl, spread, splay, gap... to
  Pose, a piece's own slider (`needs`) to that piece, the rest to Shape. The hand's coming bend
  sliders are listed in Pose by key (`fingerKnuckle`, `fingerMiddle`, `fingerTip`, `thumbBend`,
  `thumbAcross`, `gripGap`; see Round 12).
- **Limb pose everywhere** (owner-pending, built on): `LIMB_POSE_EVERYWHERE` in the same file. Arm
  angle shows in the Pose of upper arm, forearm and hand; Knee bend, Bow legs, Stance in thigh, shin
  and foot. Set it to false to show each only on its own part.
- **Heading.** `app/ModelMakerPanel.jsx`: "Body › Leg: Thigh · Shin · Foot", each a button calling
  the same `pickPart` as a click on the body (ids `go-<part>`), then the part's name with Mirror (and
  Left / Right) beside it. A finger or toe reads "Hand › Finger 2" (`back-hand` / `back-foot`).
- **Sections** are the shared `Section` from `app/Fields.jsx` (now with `onToggle` and extra props).
  A folded section builds no sliders. Open or folded is stored per part and section in
  `mdlxl-model-maker-sections` ("hand/claws"). They start: Shape open, Pose open when the part has
  its own pose rows, a piece open when the body has it, Texture and the Parts map folded. A folded
  heading keeps a note (`none`, `2 each side`, the tail end, the beard style, claw count, `clay`).
- **Pieces hold everything of theirs**: Length (the slider that adds it) first, count, look, then
  "Placement (both sides)" for horns, tusks and ears. Beard style and Tail end buttons sit under
  their Length. Mouth holds Width, Lips, Corners, Inside, Open and Test mouth.
- **Clicking a horn, tusk or ear on the body** opens its section and scrolls it into view
  (`copySection`). The body map's Pieces ("Claws: Hand · Foot") picks that part and opens the piece.
- **Pull together** moved to the top bar after Detail.
- **Words.** Short words in sections (Length, Each side, Upright, Lean out, Base, Round, Ankle
  height, Blend...). The slider's own label is now the full name for the hotkey list and screen
  reader ("Horn raise", "Ear base", "Claw length"); no "Head Raise" twice any more. Keys, ranges and
  values are unchanged. 60 new strings in all five catalogs; ambiguous words carry a `maker\u0004`
  context. Six sliders got tooltips (Detail rows, Tail tip, finger and toe Spread, Split).

Verified: `test/model-maker-panel.test.js` (every slider in exactly one section, fixed order,
fallback, limb pose switch, unique words, translations, heading and map buttons executed, fold
memory). Source suites: 690 pass. Hidden packaged click-through (`test/model-maker.electron.cjs`):
pass, zero page errors, 161 slider drags, 322 steps, 45 handle drags; it now opens folded sections
with real clicks (`openSections`), checks the heading, fold memory, the body map and Pull together in
the top bar (`verifyPanel`), that a picked horn opens Horns, and with `MDLXL_MODEL_MAKER_PANEL_SHOTS`
saves `built_<part>.png` panel pictures. It also puts down an ear or tusk copy that a head pick lands on
(Round 10 hides the head handles then), which made the first run fail. The piece tools passed packaged.

Known: on 260 px the heading of Head and Arm wraps its last part name onto a second line.

## Round 12: jointed hands that grip, close and rake (5 December 2026, Claude Code, branch `claude/mm-hands`)

The owner: fingers sat on one straight line and looked like sausages; he needs hands he can bake
into gripping, fist and claw poses, with "good controls to achieve both and anything in between".
References and pictures: `D:\Claude\research\model-maker-hands\` (`notes.md`, `before_1.png`,
`after_*.png`).

- **Shape** (`src/model-maker-hand.js`, `archedHand`): knuckles on an arch with the middle finger
  furthest forward, fingers of their own lengths with a slight splay, the thumb set low and turned
  toward the palm. Polygons adds rings to the two outer stretches; claws grow from the fingertips the
  way `placeDigitClaw` places them. Saved recipes keep the old hands: the `handArch` feature flag.
- **Sliders** (`src/model-maker-digits.js`): Knuckle bend, Middle bend, Tip bend, Thumb bend, Thumb
  across and Grip gap, on top of Curl and Spread; each finger panel overrides them for that finger
  (`finger<n>Knuckle/Middle/Tip`). Open, Grip, Fist and Claw (`HAND_POSES`, `setHandPose`) only set
  the sliders and sit at the top of the hand's Pose section.
- **Nothing cuts through**: every bend is swept and stops where it would meet the palm, the grip
  handle, the thumb, another finger or a claw (`bendChain`). `test/helpers/model-maker-hand-check.js`
  tests real triangle crossings.

Verified: `test/model-maker-hand-pose.test.js` (arch, lengths, thumb, poses, sliders, mirror, no
crossings on every mold x pose x 2-5 fingers x five sizes, plus claws, Blend and Spread). Private
sweeps: no crossings at Polygons 0-3, claws up to 24, Unchunk, Spread, Turn and claw turn 45.
Source suites after merging Round 11: 698 pass. The packaged click-through clicks the four pose
buttons and steps Knuckle bend (not run here).

Known limits: at the default Grip gap the handle is wider than a finger's first stretch, so fingers
hook round its front rather than wrapping it; a smaller Grip gap closes further, down to a fist at
zero. Claw turn of 60 degrees or more sideways can lay claws across neighbours (old hands too).

## Round 13: piece tools for every separate piece (5 December 2026, Claude Code, branch `claude/mm-tools-all`)

The owner, after clicking a toe and getting no tools: he had asked for click-and-move tools "for all
objects like horns, tusks etc", and Round 10 covered only horns, tusks and ears.

What changed:

- **Every separate piece** has the Round 10 toolbox (Move, Rotate, Size, Mirror, Reset): each ear,
  horn and tusk copy, each finger (the thumb is the last finger) and toe (the back toe is the last
  toe), each claw (fingers, toes, fist and block foot, every count), the tail, each tail tuft, back
  spike and mane tuft, each arm and leg fur tuft, the beard and the moustache. Names:
  `finger3L`, `toe1R`, `claw0L`, `toeClaw2R`, `armFur1L`, `legFur0R`, `tail`, `tailTuft0`,
  `spike2`, `mane1`, `beard`, `moustache` (`parsePieceId` in `src/model-maker-piece-edit.js`).
- **Generic.** A piece's rows are read from the body's named rings (`pieceCopyRows`), base first;
  `applyPieceEdits` now runs once every piece is placed (after the fur tufts in `buildBody`), so it
  keeps working when a piece's shape code changes. A finger or toe carries the claw on its end and
  the tail its tufts and its two bone pivots (`pieceFollowers`); a claw's own edit rides on top, in
  the fixed order (`KINDS`). Rotate and Size go about the first ring's middle: for a digit, the
  knuckle ring where it leaves the hand or foot.
- **Picking.** A click on a finger or toe still opens its own panel ("Hand › Finger 2") and now also
  picks it for the tools. A click on a claw picks the claw (not its finger) and opens the hand's or
  foot's Claws. Other pieces open their section on the part that holds it (`copySection`,
  `copyPart`: a spike picks the chest, a mane tuft the neck). The picked piece is outlined in the
  accent colour (`pieceOutline`; the beard and moustache as open rows).
- **Mirror** gives the other side's twin the mirrored edit; a piece on the middle (tail, tufts,
  spikes, mane, beard, moustache) has no twin, so Mirror is greyed out for it.
- Recipes without edits build byte-identical bodies (pinned hashes untouched); horn, tusk and ear
  edits keep their saved order and result. No new strings.

Skipped, not separate pieces: the bust, belly, eyes, nose and mouth are shapes of the skin; a split
hoof and the hand's webs are part of the foot and hand.

Verified: `test/model-maker-piece-all.test.js` (every kind on the list and pickable, also after
Polygons; a claw picks itself; move, turn and size of each kind change only it and what rides on
it; Mirror; a claw follows its digit and edits on its own; the tail carries tufts and bones; save
round trip, fixed order, junk dropped, no-edit hash; panel section and part). Source suites (model-maker, localization, ui-primitives, hotkey, live-drag-frames): 730 pass.
Packaged hidden click-through: `verifyEveryPieceTools` (after `verifyPieceTools`) turns on fingers
with claws and toes through the panel, then with the real mouse picks a finger, a toe and a claw
and drags a Move arrow and a Rotate ring on each (mirrored, nothing else moves, camera still), two
Undo steps, Escape. The whole default click-through passed hidden in the packaged build with zero page errors (45 handle drags, 167 slider drags). The slider check's part picks now click beside a piece standing on the part (a spike on the waist), since a click on the piece picks the piece.

## Round 14: real feet, toes and talons (5 December 2026, Claude Code, branch `claude/mm-feet`)

The owner, about the Toes and Talon feet: Toes was a flat box with thin sticks poking out of its
bottom front edge, and Talon a box with blobs. References and pictures:
`D:\Claude\research\model-maker-feet\` (`notes.md`, `ref_*.png`, `before_after_toes.png`,
`before_after_talon.png`).

- **Shape** (`src/model-maker-foot.js`):
  - `footSections` gives the foot's own rings (`Ft1`, `Ft2`, the sole):
    - Toes: a round heel narrower than the ball, an arched inside, and a top that slopes down to a
      low front just behind the toes, however long the foot or thick the ankle.
    - Talon: a mound under the ankle, widest on the ground.
  - `toedFoot` lays out the toes:
    - Toes: side by side across the front, graded from the big toe (lengths 1, .82, .70, .56; widths
      1.3, 1, .94, .84).
    - Talon: three front toes fanned about 20 degrees either side, the middle longest, and a back toe
      about 60% as long.
  - Each toe is a 4-sided ring at its root and two joints, and a tip (`archSections`, like the
    fingers). Claws grow from the tips as before.
  - Saved recipes keep the old foot: the `footArch` feature flag. Choosing Talon now starts with
    three front toes.
- **Sliders** (`src/model-maker-digits.js`, foot Pose section): Knuckle bend (`toeKnuckle`) and Tip
  bend (`toeTip`), with tooltips in all five catalogs. Curl splits between the two joints.
- **Nothing cuts through:**
  - A toe that would go into the ground lifts its last joint first, then the whole toe at its root.
  - Turns and bends are swept and stop before a toe meets another toe, a claw, the foot (counting the
    extra rounding Polygons gives it) or the other foot.
  - A claw that cannot sit clear turns less (`clawEase` in `placeDigitClaw`).
  - `test/helpers/model-maker-foot-check.js` tests real triangle crossings.
- Toe ring names are unchanged (`toe{i}Ring{j}{side}`, `toe{i}Tip{side}`), so the Round 13 piece
  tools find every toe.

Verified:

- `test/model-maker-feet.test.js` covers:
  - slope, jointed toes, graded lengths and coverage on every mold;
  - the talon's front and back toes;
  - Knuckle and Tip bend moving only toes;
  - no crossings on every mold for four feet, six slider extremes and Polygons 0 and 2;
  - old shaping still opening on the old foot.
- All five of those tests fail on the old code.
- A private sweep of 4200 bodies (14 molds, 6 feet, 25 slider mixes, Polygons 0 and 2) found no
  crossings.
- Source suites after merging Round 13: 735 pass.

Known limits:

- The Toes foot still reads a little boxy at the sides, and its toes are lower than the foot's
  front above them.
- Extreme mixes (long claws with full bends on five toes) take about 35-40 ms to build; a normal
  foot takes 5-15 ms.

## Round 15: Size follows the piece, Test mouth on the stage (5 December 2026, Claude Code, branch `claude/mm-r15`)

The owner on build 16: "I think controls are mirrored, at least for size - towards should be
smaller", and "You removed Test mouth?", then "test mouth button should be on the mouth itself -
when i size and play with it (as well as in the mouth panel)".

- **Size** (`app/ModelMakerPieceTools.jsx`): the handle at the tip now works by distance from the
  piece's base on screen, along the handle's line (`sizeRuler`, `sizeFactor`): away from the base
  is bigger, toward it smaller, whichever way the piece points and on either side. The factor is
  the distance now over the distance at the press, never below 0.1, so going past the base never
  flips or grows it again. It used the main editor's free scale (right or up = bigger) before.
  Arrow-key nudges are unchanged. Tooltip changed in all five catalogs (same key position, so the
  catalog sizes did not change).
- **Move and Rotate were checked, not reversed**: on a horn, finger, toe and claw, left and right,
  Mirror on and off, from five views, an arrow drag moves the picked piece the way the arrow points
  on screen, and a ring turns it exactly as the main editor's Euler turn about the same world axis.
- Layout and drag maths are exported (`pieceToolHandles`, `pieceDragRecipe`) so the source test
  drives the component's own code.
- **Test mouth on the stage** (`StageMouthTest`, `mouthTestPlace`): a small window button beside
  the lip line (its right end, or left when there is no room), shown whenever the body has a mouth
  and the Head or the Face is picked (`showsMouthTest` in `src/model-maker-panel.js`). It follows
  the camera through the piece tools' camera feed (once per drawn frame, only when it changed),
  has the panel button's tooltip and toggles the same state (both show pressed). Its press and
  release stop at the button, so the stage neither picks a part nor turns. Test mouth now also
  plays with the Head picked. Open and Test mouth stay in the face's Mouth section.

Verified: `test/model-maker-piece-tools.test.js` (Size away/toward for left and right pieces from
five views, plus on-screen tip distance; Move arrow direction; Rotate against the main editor;
stage Test mouth shown on head and face only with a mouth, beside the lips, pressed state). The
Size test fails on the old maths (`hornL front mirrored: past the base it stays at its least`);
the Move test passes on the old code (it was right) and fails when the move is reversed. The
packaged click-through drags Size away and toward on a right-side horn and clicks the stage Test
mouth with the real mouse on the Face and the Head.

## Round 15e: Pull together sizes neighbours per move (5 December 2026, Claude Code, branch `claude/mm-pull`)

The owner: "Pull together - it does not work right. Clicking it should affect 1 movement, not the
entire model"; "when it's toggled and I pull a part all connected parts move with it - so when I
size the arm, the shoulder above it and what's below it also increase ... it does not change back
when I turn it off." His case: the Human's upper arm Thickness dragged to about 40.

- **Pull together** (top bar, `model-maker:joined`) is now a way of moving, not part of the body.
  It is a stored window choice (`mdlxl-model-maker-pull`), not in the recipe, so ticking or
  unticking it never changes the body.
- While it is on, a slider drag, handle drag or step runs through `pullTogether(before, after, key)`
  (`src/model-maker-recipe.js`): the places joined to the moved slider's place (`PULL_PLACES`,
  `PULL_JOINS`) take the same factor to the power `0.7^steps`, up to 4 steps; a limb-to-trunk join
  counts 2 steps. Width moves pull widths, depth pulls depths, a limb Thickness pulls both, lengths
  pull limb lengths, a limb Depth percent pulls the neighbouring Depth percent. The result is plain
  slider values: one Undo step, saved with the body, kept after unticking. Each drag frame is worked
  from the body before the drag, so a long drag pulls once.
- Chains: head-neck-chest-waist-hips; chest-shoulder-upper arm-elbow-forearm-wrist-hand;
  hips-thigh-knee-calf-ankle-foot. The neck, wrist, ankle and the trunk seams share one ring
  between parts (no step can open there), so pulling is done by sizing the neighbours, not by
  moving seams.
- **Smooth armpits and hips** (owner's choice, whole body's Shape section, `model-maker:smooth-joins`)
  is the old `recipe.joined` blend of the armpit and hip openings, unchanged: a body setting saved in
  the recipe; old `joined:true` bodies open with it ticked and byte-identical.

Verified: `test/model-maker-pull.test.js` (owner's case, forearm case, on/off/untick, Undo/Redo,
old joined bodies; fails on the old code); focused source suites 742 pass; packaged hidden
click-through `verifyPullTogether` in the default run (and `--pull` alone).

## Round 15c: hooves (5 December 2026, Claude Code, branch `claude/mm-hooves`)

The owner on build 16: his Block foot (Length 19, Width 16.5, Ankle height 18.57, Front taper 20,
Split 50) was a short square stump with a faint split; he asked for slight more adjustability to reach
proper hooves, from the SD satyrs and demons and the reference beastmen. Study files and pictures:
`D:\Claude\research\model-maker-hooves\` (`hooves_compare_x1.png`, `hooves_compare_x4.png`,
`legs_compare.png`, scripts in `work\`).

- **Measured** (SD satyr, doom guard, eredar warlock, fel guard, dreadlord; reference gor, bestigor,
  bray shaman, ungor):
  - Every hoof is a wedge with straight walls: a top ring and a ground ring, 8-10 points, 8-14
    triangles. Back wall near upright; front wall 35-72° (most 50-60°); flat sole; a diamond sole
    with one toe point; no heel bulb, no dewclaws.
  - Hoof wall .14-.22 of the hip height; the satyr and dreadlord foot (hoof and pastern in one) .32,
    with a steep hoof wall below and a shallower pastern front above. Length about 2.3 times the
    hoof height (1.1-1.5 for the tall satyr foot).
  - No mesh has a cut cleft; it is painted. The fel guard lifts the middle of the front instead.
  - The pastern tilt comes from the leg: satyr and dreadlord bend the knee forward (-44°, -47°).
- **Built** (`src/model-maker-body.js`, Block foot only):
  - **Hoof slope** (`footSlope`, Foot → Shape, 0-100, default 0): moves the foot's middle ring
    onto the straight line from the ankle ring down to the sole, all round. 100 is a straight wedge.
  - **Split** now goes to 200: up to 100 unchanged; past it the notch keeps deepening and the middle
    of the front lifts off the ground (up to .3 of the ankle height), so the two toes stand apart from
    the front.
  - Pastern tilt reuses Knee bend (Thigh → Pose). No new foot type, panel or button. Tooltips and
    labels in all five catalogs; hotkey manifest regenerated; gate recipes gain `"footSlope":0`.
- **Satyr hoof** (Human, x1): Foot Length 26, Width 17, Ankle height 17, Front taper 60, Hoof slope
  100, Split 140; Shin Ankle 10; Thigh Knee bend 60. Measures hoof .35 of the leg (satyr .32),
  length 1.39 of its height (1.12), front wall 45° (41°), pastern -37° (-44°).
- **Old recipes:** no mesh change, so no feature flag. 1008 bodies (14 molds, 8 saved foot settings,
  x1/x4/x16, three details) build identically on the old and new code; the owner's build-16 foot is
  pinned by hash in `test/model-maker-feet.test.js`.

Verified:

- `test/model-maker-feet.test.js`: Hoof slope straightens the foot on every mold (ankle and sole
  stay); Split past 100 parts the toes at the bottom with the tips on the ground; the saved build-16
  foot keeps every point. The first two fail on the old code.
- The click-through (`test/model-maker.electron.cjs`) checks Hoof slope and Split show on the Block
  foot and Hoof slope not on a talon; its slider sweep drags and steps both. Not run here (the owner
  packages and clicks through).
- `node --test test/model-maker-*.test.js test/localization-catalogs.test.js`: 578 pass; hotkey,
  live-drag and UI primitive tests: 126 pass.

Known limits:

- The sole outline stays a rounded block, not the SD diamond; at x1 each cloven toe is a thin point.
- The lifted cleft point leaves the sole not quite flat in the middle (as on the fel guard).
- 25 points and 42 triangles at x1 against the references' 8-10 and 8-14.

## Round 15b thumb: a seated thumb and tapered digits (5 December 2026, Claude Code, branch `claude/mm-thumb`)

The owner, on build 16 (Hand piece, Grip, Polygons x1): "a thumb cannot stick out like that even on
the lowest setting". The thumb was a long square box sticking out sideways with a claw; the fingers
ended flat. Reference study and before/after pictures: `D:\Claude\research\model-maker-thumb\`
(`before\hands.png`, `after\hands.png`, `ref_1.png`, `refview_1.png`, `wire_*.png`).

- **Measured on the reference hands:** the thumb grows from about 0.2-0.3 of the palm from the wrist
  on its inner side, lies nearly along the fingers (about 10-25 degrees out), and is about 0.6-0.8
  of a finger long. Every digit narrows to a point.
- **Seated thumb** (`seatedThumb` in `src/model-maker-hand.js`, `SEAT_*` constants):
  - Root on the ball of the thumb low on the palm's side, moved out only until its first joint
    clears the palm. With Blend, at the socket nearest the wrist.
  - Resting way about 22 degrees out from the fingers and 25 toward the palm. Thumb across swings
    it out to at most 48 degrees, or over the palm; never square to the hand.
  - Ways are tried best first: as asked, dipped toward the palm under bent fingers, then swung out
    a step at a time. The first one that bends as asked without turning back out and stays out of
    the grip handle wins. Ways whose first bone is blocked are skipped at once (speed).
  - Fingers so thick they leave no room (three fingers at the longest and thickest sizes): the root
    steps out from the palm side, then falls back to the earlier placement.
- **Tapering:** fingers end at about half their root width and the thumb at 0.58; claws grow from
  further out on the tip, so digits end in points, not blocks.
- **Saved recipes:** the `thumbTaper` feature flag (`featureOrder` in `src/model-maker-recipe.js`,
  set for Fingers hands in `bodyFeatures`). Shaping saved without it builds the old hand exactly;
  `placeDigitClaw` reads the digit's own `clawBase`.
- Every hand control is unchanged.

Verified:

- `test/model-maker-thumb.test.js`: the owner's values at Polygons 0 and 2 in every pose; every
  mold, pose and 3-5 fingers; fingers taper; the flag and four pinned old-hand hashes. All four
  fail on the old code.
- Owner's case: the thumb now reaches 0.40 hand lengths past the hand's side (was 1.03) and turns
  19 degrees out from the fingers (was 48).
- `node --test test/model-maker-*.test.js`: 571 pass, including the crossing test on every mold.
  A private sweep of the same 1600 hands finds no crossings.
- Build time: about 2.2 ms a body (2.0 before); the owner's hand 3.7 ms (3.0 before).

Known limits:

- With Blend the thumb's socket sits at about 0.45-0.5 of the hand's length: the palm ring it joins
  cannot move further back.
- In Grip with Thumb bend 40 the thumb's claw hooks back toward the wrist, as the finger claws do.
- On a very wide palm the thumb is thick; at the extreme three-finger size it uses the earlier
  sideways placement.

## Round 15d: middle pieces, Mirror on every part, no folded waist (5 December 2026, Claude Code, branch `claude/mm-belly`)

The owner: "I find it limited - because im forced to mirror - i cant just pull the belly out with
normal tools, I have to use shaping tools". Then: a Mirror for every part's sliders ("it creates a
new center point if i turn mirror on"), and the belly skin folding at Waist Polygons ×64.
Pictures: `D:\Claude\research\model-maker-belly\`.

Middle bumps on the trunk:

- **Belly**: the only one. It is now a piece (`belly` in `parsePieceId`). It has no rings of its own:
  `buildBody` reshapes the bump from its edit (`bellyBump`), so it stays smooth skin. Move shifts
  its middle (sideways it goes round the body and faces that way), out/in adds to Belly, Size grows
  it, Rotate tilts and leans it. The body reports `bumps.belly` (weights, push direction, the
  points a click picks). Clicks there pick the belly; the rest of the trunk still picks its part.
  No twin, so Mirror is greyed out. Reset clears only its edit.
- Not pieces: pecs, rear and traps are only the body type's ring depths; Hunch is a pose. The bust
  is a left/right pair; making it a piece would give it twins and Mirror (not done).

Mirror and Reset on every part:

- Every part's panel has the Mirror tick, Left/Right and a small Reset (tooltip in all five
  catalogs). Mirror off: a slider changes only the side picked. A middle part with uneven sides is
  built twice, one side's values each, and the halves joined (`joinHalves` in
  `src/model-maker-body.js`; per-side keys of head, hand, foot and belly stay in one build,
  `builtBySide`). The belly's two halves reach their own widths and ease into each other near the
  middle.
- Mirror back on moves nothing for any part (head, hand and foot too): the uneven sides stay and a
  slider then moves both by the same amount (`setParamValue`). `resetPart` puts the part's sliders
  back to the body type's start, both sides even; other parts and piece edits stay.
- Tail, spikes, mane, beard and moustache sliders stay single (one piece in the middle).

The fold:

- Cause: with a thick Shoulder on a short torso the armhole's lowest points (`T4` sides) hang below
  the chest rings, even near the waist ring. The rings cross and Polygons folds the skin between
  them. It happens on the default Human too, with or without a belly; the belly only shows it.
- Fix: feature flag `ringOrder` (in `featureOrder`, so saved shaping keeps its old body;
  `keepRingsInOrder`). Rings under a ring that reaches into them shrink toward the hips until they
  are evenly spaced up to it, smoothly (no jump as a slider passes). A bust's mound moves with the
  chest points around it.

Verified:

- `test/model-maker-middle-pieces.test.js` (picking, Move sideways/up/out, Size, Rotate, nothing
  else moves, Reset, save round trip; Mirror off on the waist changes one side only; relink keeps
  the body; mirrored drags move both sides alike; Reset) and `test/model-maker-ring-order.test.js`
  (every mold × the Belly slider ends × Polygons ×1 and ×64, and the reported body at each step).
  All fail on the old code except the old-recipe guard and molds that never crossed.
- `test/model-maker-placement.test.js` changed on purpose: Mirror back on no longer copies the left
  side over the right. `ringOrder` joins the always-on flags the pinned-hash test leaves out; the
  hashes are unchanged.
- Source suites: model-maker, localization, ui-primitives, hotkey, live-drag-frames pass.
- Packaged hidden click-through `--middle`: real mouse Mirror off on the Waist, Width drag changes
  one side, relink moves nothing, the next drag moves both sides alike, Reset; then the belly is
  picked with the mouse, Mirror greyed, Move sideways, Size, Rotate, Reset, camera kept; zero page
  errors.

Known limits:

- The belly picks only where it stands out most (its middle, weight ½ and up): a small target at
  Low and Medium detail. It reaches over rings `T0` to `T4` only.
- Moved far sideways the belly stops at the flank; it does not go round to the back.
- At Polygons ×64 a few faces still fold at the armpit on most bodies (also without a belly), the
  right side of a bust folds more than the left, and a woman's belly above about 20 creases under
  the bust. The owner's body went from 18 folded waist faces to 2 (at the armpit).
