# Model Maker round 3: Codex work order

Status: **all twelve items complete locally**. The first run delivered items 1–3, 9 and 10. The second run delivered items 4–8, 11 and 12 on `codex/model-maker-3`, including Claude’s Bust merge. The packaged mouse test, five pictures and both source failure lists are recorded under “Second run” in `D:\Codex\model-maker-3\report.md`.

Design: Claude. Build: Codex ("astra ultra"). Review: Claude. Everything below is decided; build
it as written, not an alternative. If something cannot be built as written, stop **that item**,
write why in the report, and continue with the rest. Do not fill a gap with your own design.

## The owner's order (his words)

> I want this to really be an amazing builder - with features that allow me to achieve various
> levels of detail - so for example - i should be able to add polygons to get more detail, i
> should be able to add detail only to selected parts etc - shape muscles etc.
>
> I would like a little sculpting power -thats more like a game, so once i set my sliders etc - i
> can also take my hands and shape a bit if I want etc - I also want the ability to pre-select a
> skeleton/base animation from the vanilla WC3 without having to do xfer first.
>
> finally - since its just a lump of clay - find a BETTER way to visualize it, so that it doesnt
> look THAT bad to work with - also a way to slice it up to geosets quick and apply texutes
> already while working on the base model.

What that becomes, in the order it is built:

| # | His words | What is built |
| --- | --- | --- |
| A | "find a BETTER way to visualize it" | Faceted clay look with a back light, in the Model Maker stage only |
| B | "add polygons ... add detail only to selected parts" | A `Polygons` slider per body part (and one for the whole body) |
| C | "take my hands and shape a bit", "shape muscles" | Four brushes on the body: Pull, Bulge, Dent, Smooth, with Mirror |
| D | "slice it up to geosets quick and apply textures" | A `Cut` tool (click a ring on the body) and a `Texture` row per piece |
| E | "pre-select a skeleton/base animation from the vanilla WC3" | An `Animations` choice in the window; `Create` returns the body already animated; `Play` shows it moving |

Not in this order (do not build): Muscle sliders, saving or loading own bodies as files, new
molds, a user guide, wire display, a ground shadow, non-humanoid bodies, any change to Transfer's
own behaviour, any change to the Forge look.

## Inputs

- Branch `claude/model-maker`. Start from its tip; that commit must contain this file.
- Read first, in this order: [AGENTS.md](../../AGENTS.md), [testing rules](../TESTING-RULES.md),
  [architecture rules](../ARCHITECTURE.md), then the section "Round 2 ... what the code is now" of
  [model-maker.md](model-maker.md) (the older chapters above it are history; where they disagree
  with the code, the code is right).
- Code as it stands (all read by Claude on 3 Dec at `fa6addf9`):
  - `src/model-maker-body.js`: `buildTopology(detail, features)` and `buildBody(recipe)`. The body is
    one mesh of ring lofts. `buildBody` returns the topology fields (`rings, crown, crotch, mirror,
    groups, vertexGroup, vertexPart, facePart, faces, bodyVertices, counts`) plus `positions,
    normals, uvs, frames, nodes, joints, height`. `frames` holds nine floats per vertex: axis `a`,
    radial `r`, and `b = a × r`; right-side frames are the mirror image of the left.
  - `src/model-maker-recipe.js`: recipe version 2, `normalizeRecipe`, `setBodyParam`,
    `sliderValues`, `recipeToJSON/FromJSON`, `createRecipeHistory` (101 steps).
  - `src/model-maker-handles.js`: `bodyHandles`, `startHandleDrag`, `handleDragValue`,
    `partOutline`, `pickBodyPart`.
  - `src/model-maker-commit.js`: `bodyToDocument(body, { version, name })`: one clay geoset, 16 bones
    (18 with a tail), one still `Stand`.
  - `app/ModelMaker.jsx` (window, 1140×740, columns 190 / 1fr / 230), `app/ModelMakerStage.jsx`
    (the 3D stage: part picking, gold handles), `app/model-maker.css`.
  - `app/Viewport.jsx`: materials are made at the line `const material = layerMaterial(layer, ...)`
    followed by `material.flatShading = !!props.modelingOverlay`; lights are reset on **every
    frame** by `configurePreviewLights(ambient, key, lighting)` in `renderPane`; the fast path that
    only swaps geoset buffers is the block that starts `if (props.forgeGeometryPreview && before`.
  - `app/Transfer.jsx`: `LibraryPicker` (the game-model browser as a picker), the transplant builder
    set-up (`createTransplantBuilder` ... `buildHere`), and the apply call
    `edit('Transplant', TRANSPLANT_SECTIONS, m => { replaceModelContents(m, staged); })`.
  - `app/transplant-builder.js`, `app/transplant.worker.js`, `app/transfer-files.js`
    (`previewModel`, `modelFileTextures`), `src/transfer-window.js` (`transplantOptions`,
    `transplantRepairOptions`, `replaceModelContents`).
  - `app/TextureLibrary.jsx` as a picker: `<TextureLibrary model modelPath onClose
    onSelectTexture={asset => ...} selectLabel="..."/>`.
  - `src/uv-unwrap.js` `splitUVCorners(geoset, uvSet, corners)` with `corners` as
    `[[corner, point, u, v], ...]`; `src/uv-preview.js` `addLibraryTexture(model, asset)` and
    `addTextureMaterial(model, textureID)`.
  - `app/Fields.jsx` `RangeField`: never give it its own live draft as `value` (its release skips
    the commit when the value equals the draft). `ModelMaker.jsx` already handles this with the
    `handled` ref; keep that pattern.

## Where to work

- Worktree `D:\Codex\model-maker-3`, branch `codex/model-maker-3` cut from `claude/model-maker`.
  Everything on D:. `pnpm install --frozen-lockfile --prefer-offline`; never junction
  `node_modules`. Copy the FFmpeg `*.exe` and `*.dll` from `D:\Claude\MDLxL\electron\ffmpeg` into
  the worktree's `electron\ffmpeg` (untracked, never committed).
- Never open a window on the owner's screen. Every Electron run goes through
  `scripts\hidden-run.ps1` (at most 2 workers, low priority). The click test needs
  `MDLXL_TEST_EXE` (the packaged `MDLxL.exe`) and
  `MDLXL_PLAYWRIGHT_MODULE=D:\Claude\tools\node_modules\playwright-core`; the command goes in
  `MDLXL_HIDDEN_COMMAND`, as the "Round 2 handoff" in [model-maker.md](model-maker.md) describes.
- Nothing goes online: no push, PR, tag or post. Commit locally only.
- No paid AI or API calls.
- Never touch `D:\Claude\MDLxL-TestModels` except to read.

## Rules that bind every item

1. **One way of doing things.** Sliders are `RangeField` from `app/Fields.jsx`. Buttons in the top
   row are plain `aria-pressed` buttons like the Detail buttons. Pickers are the existing
   `TextureLibrary`, `GameFileBrowser` and `window.desktop.openTransferModel()`. No new control
   type, no new panel, no new window size, no new column.
2. **Wording.** Use exactly the labels and tooltips given below. No other visible text, no
   descriptions, no counts or reports beyond what is listed.
3. **Theme.** Only the existing theme variables and the classes already used in
   `app/model-maker.css` / `resource-editors.css`. The two colours of the stage overlay stay
   `GOLD = '#ffd166'` and `PALE = '#f6f1e9'`.
4. **Camera.** No change, choice, brush stroke, cut, texture or animation may move the camera.
   The stage fits only on a new mold (already so). Mouse rotation works in every tool: a left
   press that does not start on something grabbable rotates the camera.
5. **Once per frame.** Every live drag (slider, handle, brush) rebuilds the body at most once per
   display frame through the existing `createFrameCoalescer` in `ModelMaker.jsx`.
6. **Undo.** Every finished change is one step in the existing recipe history: one slider release,
   one brush stroke, one cut, one texture choice. The Animations choice and Play are not in Undo.
7. **Nothing is created except what the owner asked for**: geosets (pieces), their materials and
   texture slots. Pictures come only from the texture picker (the model's own or the game's). No
   new texture is ever generated.
8. **Other tools stay byte-identical.** `Viewport.jsx` changes are opt-in props that only the Model
   Maker stage passes. Moving `LibraryPicker` and `TRANSPLANT_SECTIONS` (items 9) changes no
   behaviour of Transfer.
9. **Localization.** Every new visible string is added to `src/locales/es.json`, `ru.json`,
   `zh.json`, `fr.json`, `de.json`. `fr.json` and `de.json` are CRLF and keep their keys in the order
   es → ru → zh → additions. Raise the five sizes in `test/localization-catalogs.test.js` by the
   number of strings added. Every new button and slider gets a bindable id the way the existing
   ones do (`manual(id, label)` in `ModelMaker.jsx`); `git show fa6addf9 --stat` shows the manifest
   file round 2 updated.
10. **Tests** follow [testing rules](../TESTING-RULES.md): each item's tests are written first, seen
    to fail on the code before the item, then pass. Say in the report how each was seen to fail.

## Data: recipe version 3

`normalizeRecipe` returns:

```js
{ schema: 'mdlxl-body', version: 3, name, detail, scale, params, features: {},
  polygons: { head, neck, chest, waist, hips, 'upper-arm', forearm, hand, thigh, shin, foot },  // integers 0..3, default 0
  cuts: [],          // sorted seam ids, e.g. ['chest|upper-arm', 'head|neck']
  textures: {},      // part id → { path: 'Textures\\Name.blp', size: 48 }
  sculpt: null }     // or { detail, features: 'ears,horns', polygons: {...}, deltas: Float32Array(3 * vertices) }
```

- `SEAMS` (new export in `src/model-maker-params.js`), the only places a body can be cut:
  `head|neck, neck|chest, chest|waist, waist|hips, chest|upper-arm, upper-arm|forearm,
  forearm|hand, hips|thigh, thigh|shin, shin|foot`. A seam id is the two part ids in this order
  joined by `|`. Left and right always cut together.
- `sculpt.features` is the comma list of the optional pieces present when the offsets were made, in
  the order `ears,tusks,horns,tail`. `sculpt.detail`, `.features` and `.polygons` together name the
  mesh the offsets belong to (the "sculpt mesh").
- `sculpt` gets a `toJSON()` that writes `deltas` as base64 of little-endian float32, and
  `normalizeRecipe` accepts `deltas` as a `Float32Array`, a plain array or that base64 string. This
  makes both the saved window state and `recipeToJSON` correct with plain `JSON.stringify`.
  A sculpt block whose length does not match its own sculpt mesh is dropped (set to `null`), not
  an error.
- Version 2 recipes are read as version 3 with the new fields at their defaults.
- Saved window state moves to the key `mdlxl-model-maker-recipe-3`. When that key is empty, read
  `mdlxl-model-maker-recipe-2` once and upgrade it.
- Choosing a mold replaces the whole recipe as today (polygons, cuts, textures and sculpt start
  empty). The existing "Replace the current body?" question also appears when any of those four is
  not empty.

## The one build path

New file `src/model-maker-make.js`:

```js
export function makeBody(recipe)            // buildBody → refineBody → sculpt offsets → normals
export function baseBody(recipe, mesh)      // the same without sculpt; `mesh` = { detail, features, polygons } overrides the recipe's
```

`makeBody` returns the same shape `buildBody` returns today (so handles, picking and commit keep
working), with these additions: `base` (Float32Array, positions before sculpt), `cageVertices`
(count of the unrefined body's vertices), `parents` (Uint16Array, two per vertex; a cage vertex
names itself twice). `rings`, `crown`, `crotch` keep naming cage vertices, which keep their indices.
`counts` are the refined counts.

Everything that calls `buildBody` outside `model-maker-make.js` and the body tests switches to
`makeBody`: `ModelMaker.jsx`, and `startHandleDrag` in `model-maker-handles.js` (its probe build).
`buildBody` gets a second optional argument `features` (default `bodyFeatures(p)`) so a sculpt mesh
can be rebuilt with pieces whose slider is now zero.

---

## A. The look

### Item 1: faceted clay in the stage

New optional Viewport prop `clayLook` (boolean). Only `ModelMakerStage.jsx` passes it. When it is
set:

- `material.flatShading = !!props.modelingOverlay || !!props.clayLook` (both places the property
  is decided must agree; the prop joins the rebuild conditions so a change rebuilds the materials).
- The material is made with `layerMaterial(layer, shaded && graphics.lighting, { encodedOutput:
  true, cacheKey: 'mdlxl-clay-look', extendShader })` where `extendShader` inserts, immediately
  before `#include <opaque_fragment>` in the fragment shader:

  ```glsl
  outgoingLight += vec3(0.07, 0.08, 0.10) * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
  ```
- Clay colours stay the existing `clayColors(model)` ones; do not edit `src/forge-clay.js`. (After
  a cut, each clay piece gets the next clay colour by itself: that is how pieces are told apart.)
- In `renderPane`, directly after `configurePreviewLights(ambient, key, lighting)`:
  `ambient.color.set(0xe6ecf5); ambient.groundColor.set(0x5a4a42); ambient.intensity = Math.PI * 0.6;
  key.intensity = Math.PI;` (the key keeps the colour the preferences give it).
- One extra `DirectionalLight(0x9db8ff, 0.9)` at position `(-260, 240, 180)`, target at the origin,
  on `MODEL_LAYER`, created with the other lights and `visible` only while `clayLook` is set and
  lighting is on.

These values were tried by Claude in the packaged stage on Orc, Human woman and Tauren; do not tune
them. Test: a source test that the stage passes `clayLook` and no other Viewport user does; in the
hidden click test, read the stage's material and lights (the test file's `findFiberState` helper)
and assert `flatShading`, the ambient ground colour and the third light. Save one picture of the
Orc to the report folder as `qa\look.png`.

---

## B. Polygons

### Item 2: `src/model-maker-refine.js`

```js
export function refineTopology(topology, levels)   // cached per topology object and levels
export function refineBody(body, levels)           // body in, finer body out
```

`levels` is the recipe's `polygons` object. A face's level is its part's level
(`facePart[face]`). The refinement runs in passes `k = 1, 2, 3`:

1. An edge is split in pass `k` when **every** face that uses it has level ≥ `k`. (So the border
   between a refined part and a coarser one is not split and no crack can open.)
2. Each split edge gets one new vertex, appended after all existing vertices. Existing vertices
   never move index.
3. A face with three split edges becomes four triangles; with two, three triangles; with one, two;
   with none it stays. Winding is the parent's. For two split edges (`ab` and `bc` split, midpoints
   `m1`, `m2`): triangles `(m1, b, m2)` plus the quad `a, m1, m2, c`, whose diagonal starts at
   whichever of `a` and `c` has the smaller `min(v, mirror[v])`; on a tie, the smaller index. The
   choice is by index only, never by position, so a slider can never change the triangles.
4. New triangles inherit the parent's part. A new vertex's `vertexPart` is the part of the
   lowest-numbered face on its edge.
5. `mirror` of the midpoint of edge `(a, b)` is the midpoint of edge `(mirror[a], mirror[b])`.
6. Skin: the new vertex's bone list is the sorted union of its two parents' lists; identical lists
   share one entry in `groups`.
7. Keep per pass: its face list and vertex count (positions need them).

Positions, per pass, in pass order:

- Smooth normals `n` of the mesh as it is before the pass: `recalculateNormals({ Vertices, Faces })`
  over that pass's vertices and faces. For a vertex with `mirror[v] === v`, set the normal's y to 0
  and renormalise.
- New vertex on edge `(p0, p1)`: `m = (p0 + p1) / 2 − ((p1 − p0)·n0 · n0 + (p0 − p1)·n1 · n1) / 8`
  (the middle of the curved edge, so added polygons round the shape instead of leaving it flat).
  A vertex whose mirror is itself gets y = 0.
- Its frame: `a = unit(a0 + a1)`, `r = unit(rs − a (rs·a))` with `rs = r0 + r1`,
  `b = unit(bs − a (bs·a) − r (bs·r))` with `bs = b0 + b1`. If a length is below 1e-6, copy parent
  0's frame.
- Its placeholder `uvs`: the parents' average.

With every level 0, `refineBody` returns the body unchanged (same arrays).

Tests (`test/model-maker-refine.test.js`), on every mold at every Detail:
- level 0 everywhere: identical arrays to `buildBody`;
- one part at 1: triangle count rises by exactly the predicted number (count split edges in the
  test from the rule above), every other part's faces are untouched, cage vertices keep index and
  position;
- no cracks: every edge of the result is used by at most two faces, and the number of edges used
  by only one face is the unrefined body's number times `2^level` of the part they lie in (the
  bare Medium Human has 6 such edges, at the thumbs; nothing else may open);
- symmetry: `positions[mirror[v]]` equals `positions[v]` with y negated (1e-5), for all levels 1–3;
- topology does not depend on sliders: faces are identical for two different molds at the same
  Detail, features and levels;
- every vertex has a valid group; no face is degenerate (area > 1e-9);
- vertex count stays below 65,536 with everything at 3 on High with all optional pieces.

### Item 3: recipe version 3, `makeBody`, the `Polygons` slider

- Recipe changes from "Data" above (without sculpt behaviour, which is item 4).
- `makeBody` (without the sculpt stage for now) and the switch of callers.
- UI, in the right column under the part's sliders: `RangeField` **Polygons**, min 0, max 3, step
  1, `output` shows `×1`, `×4`, `×16`, `×64`. Tooltip: `Adds points to this part so it can hold
  more shape. Each step turns one triangle into four.` With no part picked (whole body) the same
  slider shows the highest level of any part and sets every part.
- The top row's triangle and vertex counts show the refined body.
- `Create` uses the refined body.

Tests: recipe round trip (version 2 in → version 3 out; polygons clamp to 0–3 integers); handles
test file gains one case per mold with `polygons` all 1 (every existing assertion must hold on the
refined body); commit test: created geoset has the refined counts and validates.

---

## C. Shaping by hand

### Item 4: `src/model-maker-sculpt.js` (no UI)

Offsets are stored per vertex of the sculpt mesh, in that vertex's own frame, at scale 1:
`position = base + scale · (da·a + dr·r + db·b)`. Because frames follow the sliders, shaped detail
follows a slider change.

```js
export function applySculpt(body, deltas)                 // → positions (new Float32Array)
export function pickBodyPoint(body, origin, direction)    // nearest front-facing hit → { point, face, normal, part } or null
export function brushReach(body, hit, radius)             // → { vertices: Uint16Array, weights: Float32Array }
export function startStroke(body, deltas, hit, tool, { size, strength, mirror })
//   → { pull(worldDelta), dab(hit), positions(), deltas() }
export function transferSculpt(recipe)                    // deltas for the recipe's current mesh, or null
export function clearSculpt(recipe)
```

- `pickBodyPoint`: the same ray test as `pickBodyPart` (keep `pickBodyPart` as a thin wrapper).
- Radius `R = size / 100 × body.height`.
- `brushReach` measures **along the surface**, not through the air (corrected 3 Dec: the first
  rule let a big brush on the hand reach the leg). The three corners of the hit face start with
  their straight distance to the hit point; every other vertex's distance `d` is the shortest path
  over mesh edges from those corners (Dijkstra, edge length = straight length between its ends). A
  vertex is in reach when `d < R`. Weight `w = (1 − (d/R)²)²`.
- Mirror (when on): the master side is the side of the hit point (`y ≥ 0` is left). Only master-side
  vertices and centre vertices are moved directly. Each master vertex's move is copied to
  `mirror[v]` with y negated. A centre vertex (`mirror[v] === v`) drops the y part of its move.
- **Pull**: reach and weights are fixed at the press. `pull(D)` sets each vertex to its position at
  the press plus `w · D`, where `D` is the pointer's movement in the plane through the hit point
  that faces the camera. Strength is not used.
- **Bulge** / **Dent**: work in dabs. A dab computes reach at its own hit and moves each vertex
  along its smooth normal (normals of the body as it is at that dab) by `± (strength / 100) × 0.05
  × R × w` (plus for Bulge).
- **Smooth**: a dab moves each vertex in reach toward the average of its edge neighbours:
  `p += (strength / 100) × w × (mean(neighbours) − p)`, all means taken before the dab.
- `deltas()` turns the final positions back into frame offsets:
  `(Δ·a, Δ·r, Δ·b) / scale` with `Δ = position − base`.
- `transferSculpt(recipe)`: when the recipe's current mesh (detail, features from the sliders,
  polygons) equals the sculpt mesh, return `sculpt.deltas`. Otherwise build both meshes without
  sculpt **from the current sliders** (`baseBody(recipe)` and `baseBody(recipe, sculptMesh)`), and
  for each new vertex take the three nearest old vertices among those that (a) touch a face of a
  part the new vertex also touches and (b) are not on the opposite side (`y_old × y_new ≥ 0`). If
  the nearest is within `1e-5`, copy its offsets exactly; else blend the three with weights
  `1 / d²`. No candidate → zero. Use a grid or per-part buckets for the search; it runs once per
  mesh change, never per frame. Cache the result per `sculpt` object and mesh key (a `WeakMap`).
- `makeBody` gains the sculpt stage: `deltas = transferSculpt(recipe)`; positions =
  `applySculpt`; then final normals with `recalculateNormals`.
- A finished stroke writes `sculpt = { detail, features, polygons, deltas }` for the current mesh.

Tests (`test/model-maker-sculpt.test.js`):
- offsets all zero: `makeBody` equals the unsculpted body;
- a Pull by `D` moves every vertex in reach by exactly its `w·D` and leaves every vertex outside
  reach untouched; reach never jumps to another limb: from the left hand tip at Size 40 no waist,
  hips, thigh, shin or foot vertex is in reach, and from the left sole no hand, forearm or chest
  vertex (Claude ran this on every mold, every Detail, Polygons 0 and 1: 180 cases, none reached);
- Mirror on: result is symmetric when the body was; Mirror off: the far side is untouched;
- a Bulge dab moves each vertex in reach by exactly `(strength / 100) × 0.05 × R × w` along its
  normal and nothing else; a Dent dab the same amount the other way. (The first version of this
  note asked that Bulge then Dent "returns within 1e-4". That was wrong and is withdrawn: the second
  dab picks a new point on the moved surface, so it cannot undo the first. Do not test it.)
- a Smooth dab puts each vertex in reach exactly at `p + (strength / 100) × w × (mean − p)` with
  the means taken before the dab, and moves nothing else. (The earlier "lowers the summed squared
  distance" mark is withdrawn too.)
- offsets follow sliders: sculpt a bump on the forearm, change `armAngle`; the bump's offset from
  the unsculpted surface keeps its length (1e-3);
- raise `polygons` on the sculpted part, then lower it: cage offsets are exactly the starting
  ones; raising alone moves no cage vertex;
- change Detail on a body with a bump on the left forearm: afterwards the largest offset is above
  zero, not larger than the largest before, and sits on a vertex that touches the forearm on the
  left side;
- an ears slider going 0 → 5 → 0 on a sculpted head returns the head's offsets exactly;
- storage round trip through `JSON.stringify` / `normalizeRecipe` keeps `deltas` bit-exact.

### Item 5: the brushes in the window

Top row, after the Detail buttons: the label **Tool** and six `aria-pressed` buttons. Exactly one
is pressed; `Parts` at start (window state, not in the recipe, not in Undo).

| Button | Tooltip |
| --- | --- |
| Parts | Click a body part, then drag its handles or sliders. |
| Pull | Drag the surface to move it. |
| Bulge | Rub the surface to raise it. |
| Dent | Rub the surface to press it in. |
| Smooth | Rub the surface to even it out. |
| Cut | Click a ring to cut the body into separate pieces there, or to join them again. |

(`Cut` is built in item 7; add its button there.)

While a brush is the tool:
- The stage shows no part handles and no part outline. Under the pointer, when it is over the
  body, a gold circle of radius `R` lies on the surface: 32 points around the hit point in the
  plane of the hit face's normal, sent through `editHandles.lines`.
- A left press on the body starts a stroke (through the existing `onStartPartDrag` flow; return
  `null` when the press misses the body so the camera rotates).
- Pull: every pointer move calls `pull(D)`. Bulge, Dent, Smooth: one dab at the press, then one dab
  each time the pointer is at least `max(4 px, 0.25 × R on screen)` from the last dab; a long jump
  between two pointer samples is filled with dabs along the straight screen line, so the result
  does not depend on how many pointer events arrived. A dab whose ray misses the body does nothing.
- The body redraws once per frame from the stroke's positions (do not rebuild the unsculpted body
  during a stroke).
- Release: one Undo step. `Esc` during a stroke cancels it (the existing drag `cancel`).
- The right column shows, instead of part sliders: heading = the tool's name; `RangeField`
  **Size**, 2–40, step 1, start 12, output with `%`, tooltip `How wide the brush reaches.`;
  `RangeField` **Strength**, 5–100, step 5, start 50, output with `%`, tooltip `How much each rub
  changes.` (not shown for Pull); checkbox **Mirror**, on at start, tooltip `Does the same on the
  other side of the body.`; button **Clear shaping**, tooltip `Removes everything shaped by hand.
  Sliders stay.`, one Undo step, shown only when the recipe has a sculpt. Size, Strength and Mirror
  are kept with `useStoredState` (keys `mdlxl-model-maker-brush-size`, `-strength`, `-mirror`).

Tests: in the hidden click test, with the real mouse: choose each brush; a stroke across the chest
changes stage vertex positions; Undo restores them exactly; Redo reapplies; with Mirror on the
result is symmetric; a press beside the body rotates the camera and changes no vertex; the gold
circle appears on hover. After a stroke, dragging a chest slider keeps the shaped bump on the chest.

---

## D. Pieces and textures

### Item 6: `src/model-maker-pieces.js` and Create

```js
export function bodyPieces(recipe)          // → [{ name, parts: [...] }]
export function sliceBody(body, recipe)     // → [{ name, parts, texture: { path, size } | null, vertices: Uint16Array (source vertex per geoset vertex), Faces, ...buffers }]
```

- With no cut and no texture the one geoset keeps the body's vertex order (that is what makes it
  byte-identical to today's).
- The neck is one physical ring. With Face detail on, reading either `head|neck` or `face|neck` in a recipe expands it to both seams. With Face detail off, the neck ring consists of `head|neck`. The `head|face` perimeter remains a separate cut.
- Pieces: start with all the body's parts (every entry of `BODY_PARTS` that owns a face of this
  body; the Face only while Face detail is on) joined along the `SEAMS` that occur on it. Two parts stay joined across a
  seam only when the seam is not in `recipe.cuts` **and** both parts have the same texture (same
  `path` and `size`, or both none). The connected groups are the pieces, listed in the order of
  their first part in `BODY_PARTS`.
- Name, first rule that fits: all the body's parts → `Body`; a single part → that part's name
  (`BODY_PARTS`); a group that holds the chest → `Torso`; that holds the thigh → `Legs`; that holds
  the upper arm → `Arms`; any other group → the name of its first part. (Names cannot repeat:
  each of those three parts is in one group only.)
- Every face goes to the piece of its part. A vertex used by faces of two pieces is copied into
  both, with its whole-body normal (so no shading seam shows at a cut).
- A piece without a texture is a clay geoset exactly like today's (`MaterialID: NO_MATERIAL`,
  `FORGE_ITEM_KEY` = its name, the placeholder `uvs`).
- A piece with a texture gets `addLibraryTexture(model, { name: path })`, then one
  `addTextureMaterial` per distinct texture, and these UVs, computed from `body.base` (so the
  picture does not swim while shaping by hand):
  - A chart is one part on one side (centre parts are one chart). Left-side and centre charts:
    origin `O` = mean of the chart's vertex positions; axis `A` = normalised mean of their frame
    axes `a`; front `F` = +X for head, neck, chest, waist, hips and +Y for arm and leg parts;
    `e1 = unit(F − A (F·A))`, `e2 = A × e1`.
  - For a point `p`: `h = (p − O)·A`, `q = p − O − h A`, `θ = atan2(q·e2, q·e1)`. `R̄` = mean `|q|`
    over the chart. `n = max(1, round(2π R̄ / size))`. `u = 0.5 + n θ / 2π`, `v = −h n / (2π R̄)`.
  - Per triangle: when its corners' `θ` differ by more than π, add 2π to the negative ones. A
    corner on the axis (`|q| < 1e-6 R̄`) takes the mean `θ` of the triangle's other corners.
  - Right-side charts use the left chart's `O`, `A`, `e1`, `e2`, `R̄`, `n` on the mirrored point
    `(x, −y, z)`: the right side shows the mirrored picture.
  - **Flat projection for triangles the wrap cannot map** (corrected 3 Dec: the wrap alone gives
    the sole, and every other cap, zero area). With `d = n / (2π R̄)`, the triangle's unit normal
    `N` (of the mirrored points on the right side) and its corners taken relative to `O`: the axis
    with the largest `|N|` component is dropped (ties: x before y before z) and the other two give
    `u` and `−v`, times `d`: x dropped → `(y d, −z d)`; y dropped → `(x d, −z d)`; z dropped →
    `(x d, −y d)`. A triangle uses this flat projection instead of the wrap when any of these holds:
    one of its corners belongs to an optional piece (ears, tusks, horns, tail; for these
    `d = 1 / size`); `|N·A| > 0.8`; or its wrap area is below 5% of its flat-projection area.
  - Write the corner list with the existing `splitUVCorners(geoset, 0, corners)`; it makes the
    point copies at the seam. Do not write another splitter.
- `bodyToDocument(body, { version, name, recipe })` builds one geoset per piece from `sliceBody`
  (Create and the stage share it). `SelectionGroup` 0, bones and `Stand` as today.

Tests (`test/model-maker-pieces.test.js`), every mold: the part adjacencies found in the mesh are
exactly the ten `SEAMS` (checked by Claude on all molds and Details at `fa6addf9`); no cuts → one piece `Body`, and the
created model is byte-identical to today's single geoset when `polygons`, `textures` and `sculpt`
are empty; cuts `head|neck`, `chest|upper-arm`, `hips|thigh` → `Head`, `Torso`, `Arms`, `Legs`
(neck with Torso); every face lands in exactly one geoset; triangle totals match the body; seam
vertices of two pieces have equal positions and normals; in a textured piece every triangle's UV
area is at least 2% of its true area times `d²` (Claude ran the rule above on every mold and
Detail at sizes 8, 48 and 128: 49,590 triangles, smallest 4.5%, 19% of triangles on the flat
projection), and `n` is a whole number for every chart; left and right UVs mirror; `validateModel` reports no error.

### Item 7: the `Cut` tool

- Add the sixth Tool button (wording in item 5).
- While it is the tool, the stage draws every seam that occurs on the body (both sides) through `editHandles.lines`:
  the mesh edges whose two faces belong to the seam's two parts. A cut seam is gold and solid; a
  joined seam is pale and dashed; the seam under the pointer (nearest within 8 px of its drawn
  lines) is drawn white (`#ffffff`).
- A click (press and release within 5 px) toggles one physical ring in one Undo step. On a detailed head, `head|neck` and `face|neck` highlight and toggle together. `head|face` is independent. A
  drag always rotates the camera.
- Right column: heading `Cut`, then one plain row per piece with its name. Nothing else.

Hidden click test: click the neck, shoulder and hip rings with the real mouse → rows read `Head`,
`Torso`, `Arms`, `Legs`; click the neck ring again → `Torso`, `Arms`, `Legs`; Undo and Redo follow.

### Item 8: textures while working

- In the right column with the `Parts` tool, under `Polygons`: a row labelled **Texture** with a
  button that reads the texture's file name without folder and extension, or `Choose...` when the
  piece is clay (tooltip `Pick a picture for this piece from the model's own or the game's
  textures.`), and, only when textured, a button **Clear** (tooltip `Back to clay.`). Then, only
  when textured, `RangeField` **Texture size**, 8–128, step 1, start 48, tooltip `How large the
  picture is on the body.`
- The button opens `TextureLibrary` as a picker (`selectLabel="Use texture"`, `model` = the stage's
  model). The chosen texture and size are written to **every part of the picked part's piece**
  (pieces by cuts only, before textures split them); with no part picked, to all the body's parts. One
  Undo step each.
- The stage shows the picture at once: keep the picked assets for the window's life and pass them
  to the Viewport as `textureAssets`, built the way `previewModel` does it (`previewAssets` in
  `app/GameFileBrowser.jsx`); release them when the window closes. On opening with a saved recipe
  that names textures, load them with `resolveGameFiles` (`app/desktop.js`); a picture that cannot
  be found shows the Viewport's usual missing-texture checker and stays in the recipe.
- The stage's base model is rebuilt only when the list of geosets changes (count, names, textures);
  between those it keeps swapping geoset buffers as today, so the existing fast path keeps working
  (`Materials` array identity must stay the same between rebuilds).
- `onCreate(recipe, body, extras)`: `extras.assets` are loaded into the new tab the way
  `addTexture` in `app/App.jsx` loads a library texture, so the created model shows its pictures.

Hidden click test: pick the chest, `Choose...`, select the first texture the library lists, `Use
texture` → the stage material of that geoset has a map and the button shows the name; drag Texture
size; `Clear` → clay again; Create with one textured piece → the new tab's model has a material
and a texture for it and still a clay geoset for the rest.

---

## E. Skeleton and animations without Transfer

### Item 9: choosing the animations, and Create

- Move `LibraryPicker` from `app/Transfer.jsx` to its own file `app/TransferLibraryPicker.jsx`
  (default export, unchanged) and `TRANSPLANT_SECTIONS` to `src/transfer-window.js`; Transfer
  imports both.
- Left column, under the mold list: the label **Animations** and three buttons, one pressed:
  - **None** (pressed at start). Tooltip `A still body with its own bones.`
  - **Library...** Tooltip `Use the skeleton and animations of a Warcraft III unit.` Opens
    `TransferLibraryPicker`; on pick, `previewModel(name, bytes, textures)` and release its
    textures at once (only the model is used).
  - **Open file...** Tooltip `Use the skeleton and animations of a model file.` Uses
    `window.desktop.openTransferModel()` as Transfer's "Open file..." does.
  After a pick, a fourth pressed button above the three reads the chosen model's name; `None`
  clears it. The choice lives while the window is open; it is not saved and not in Undo.
- The transplant runs off the main thread with `createTransplantBuilder`, the same worker file and
  the same `buildHere` body as Transfer. Request: `{ key, model, modelKey: key, donor:
  donor.model, donorKey: donor.name, options: transplantOptions(), suggest: false,
  automaticMirror: true }` where `model` is `bodyToDocument(...)`'s model for the current recipe
  and `key` changes with every committed recipe change and donor. This is the plain Transplant:
  no repairs, no engine 2, sounds on, effects off.
- `Create` with a donor chosen: if the result for the current key is in, create; otherwise request
  it, disable both footer buttons, show `Adding animations…` in the footer, and create when it
  arrives. An error shows the engine's message in the footer and creates nothing. When the result
  is in, show in the footer the same one-line fit text Transfer shows for that report (read how
  `Transfer.jsx` words `report.fit`); nothing when the fit is good.
- `createBody` in `app/App.jsx` applies the result to the new document with the same call Transfer
  uses: `replaceModelContents` over `TRANSPLANT_SECTIONS`.

Tests: a source test that `Create` with the Footman as donor (`test/helpers/fixtures.cjs`; if the
Footman is missing use a similar footed unit and say which) yields a model with the donor's
animations, the body's geosets and no validation error, for every mold at Medium. Hidden click
test: `Library...`, pick `Units\Human\Footman\Footman.mdx`, Create → the new tab lists more than
one animation.

### Item 10: Play

- Top row, only while a donor is chosen: button **Play** (`aria-pressed`, tooltip `Shows the body
  moving with the chosen animations. Shaping on the body waits until Play is off.`) and a
  `<select>` with `aria-label="Animation"` listing the result's animation names (first: the one
  named `Stand`, else index 0).
- While Play is on, the stage shows the transplant result with `sequenceIndex`, `playing` and
  `onTimeChange` (not `restPose`). The stage takes no clicks or drags except the camera; handles,
  outlines, seams and the brush circle are not drawn; the Tool buttons stay as they are.
- The right column keeps working. After each committed change the result is stale: the stage
  shows the still body until the new result arrives, then plays again from the start of the chosen
  animation.
- Choosing `None`, or a mold, turns Play off.

Hidden click test: Play on → the stage's frame advances and a hand vertex moves on screen; drag a
chest slider → still body, then playing again; Play off → handles are back and can be dragged.

---

## F. Finish

### Item 11: the full click-through

Extend `test/model-maker.electron.cjs` so one hidden run with the real mouse, on the packaged
build, does: all eleven molds, three Details, twelve part picks, every handle and slider (as
today), plus every control added above at least once (each Tool button, each brush stroke with
Undo/Redo, `Clear shaping`, `Polygons` on a part and on the whole body, three cuts, texture choose
/ size / clear, the three Animations buttons, Play and its animation list, Create with and
without a donor). Zero page errors, zero crashes. The camera's quaternion and distance are
compared before and after each new control (only a mold choice may change them).

### Item 12: suites, test build, report

- `pnpm run test:source`: its failures must be name-for-name the failures of the same command on
  the starting commit (run it there once and keep both lists in the report folder). `pnpm test`
  passes.
- Package to `D:\Claude\MDLxL\TestBuilds\model-maker-07` (TEMP/TMP inside the worktree's `out`),
  with `Open Model Maker Test.cmd` like the one in `TestBuilds\model-maker-02`, opening
  `D:\Claude\MDLxL\TestBuilds\test-models\TEST MODEL MAKER 07.mdx` (a byte copy of 06 with its
  Footman textures). Run item 11 hidden against that build. Do not open it on screen.
- Update `docs/agent-tasks/model-maker.md` with a section "Round 3 ... what the code is now"
  (files, data, where each rule above lives) and mark this note's items done.
- Report: `D:\Codex\model-maker-3\report.md`: per item the commit, what was built, how each test
  was seen to fail first, anything stopped and why; then the suite numbers and the pictures
  `qa\look.png`, `qa\polygons.png` (Orc, chest at ×16), `qa\sculpt.png`, `qa\pieces.png` (four
  pieces, two textured), `qa\play.png`.

## Second run (3 December 2026, after the first hand-back)

The first run built items 1, 2, 3, 9 and 10 and correctly stopped items 4 to 8, 11 and 12 on two
pass marks that could not be met. Both were Claude's mistakes and are corrected above (search for
"corrected 3 Dec" and "withdrawn"). The second run builds **items 4, 5, 6, 7, 8, then 11 and 12**
from the new tip of `claude/model-maker`, which holds the first run's five commits.

Changed since the first run, and binding for the second:

- The Undead mold is gone (owner). There are **ten** molds. Read "eleven molds" above as "every
  mold"; tests take the list from `BODY_MOLDS` and never count it.
- Claude's half is finished and is on that tip (read the last section of
  [the task note](model-maker.md), "Round 3 — Claude Code's half"). What it changes for the items:
  - The head has an optional detailed face. `face` is a mesh part of its own: `BODY_PARTS` has twelve
    parts besides Body, and `SEAMS` (already in `src/model-maker-params.js`; item 6 uses it as it
    is) has twelve seams, with `head|face` and `face|neck`. With Face detail off (`params.face` 0)
    no face exists and those two seams do not occur. A bust adds one trunk ring, `TB`, and a mound on each side
    (`bustL`/`bustR` rings and `bustTipL`/`bustTipR`).
  - Topology depends on six flags, in the order of `featureOrder` in `src/model-maker-recipe.js`
    (`ears, tusks, horns, tail, face, bust`). A sculpt block's mesh is found through that list.
  - Play is now Play / Pause with `Still` as the first Animation choice: `clip` null is Still (the
    shaping pose, with handles), `playing` says whether a shown animation moves. Brushes work only
    in Still, exactly where the handles show. The stage passes `idleCursor` to the viewport; a
    brush or the Cut tool sets its own cursor through that same prop.
  - Do not edit `src/model-maker-body.js`, `-params.js`, `-molds.js` or `-handles.js` except for
    what an item names (`pickBodyPart` becoming a wrapper).
  - No test may hard-code a vertex number, a vertex or triangle count, a ring name of the head, a
    height or the number of parts, seams, sliders or handles: find vertices through `body.rings`,
    `facePart`, `vertexPart` and positions, and take counts and lists from the body and from
    `BODY_PARTS` / `SEAMS`. (The hand tip `rings.handTipL[0]`, the sole `rings.soleL[0]` and the
    limb rings `A1..A5`, `L1..L4` with `L`/`R` stay.) Run every item's tests on bodies with and
    without Face detail.
- The continuation merges the local `claude/model-maker` tip `50b5fd6c` into the work branch. Use test build 07 and the matching 07 Footman for the final click-through.
- Work in the same worktree and branch (`D:\Codex\model-maker-3`, `codex/model-maker-3`):
  fast-forward the branch to the new tip of `claude/model-maker` first.
- The report continues in the same `report.md` under a heading "Second run".

## Commits

One commit per item, in order, each with its tests, message `Model Maker round 3, item <n>: <what>`.
An item that had to stop gets no commit, only its report entry.

## Hand back

To Claude, with the branch name, the last commit and the report path. No merge, no release,
nothing online.

## Paste-ready prompt (second run)

```text
Codex: Model Maker round 3, second run, on codex/model-maker-3 in D:/Codex/model-maker-3.
First fast-forward that branch to the tip of the local branch claude/model-maker (D:/Claude/MDLxL).

Read docs/agent-tasks/model-maker-round3-codex.md again in full: items 4 and 6 are corrected
(search "corrected 3 Dec" and "withdrawn") and the section "Second run" near the end is binding.
Build items 4, 5, 6, 7, 8, then 11 and 12, in that order, one commit each, exactly as written.
The design is decided; do not substitute your own. If an item cannot be built as written, stop
that item, write why in the report with the measured numbers, and continue with the next.

Claude's half (detailed face as its own part, bust, Play/Pause with Still, stage cursor) is already
on that tip: read "Second run" for what it changes, keep out of the body, params, molds and handles
files as it says, and hard-code no vertex numbers, counts, part or seam lists or heights in tests.

Same rules as before: everything on D:, every Electron run hidden through
scripts/hidden-run.ps1, never a window on screen, no paid AI or API calls, never modify
D:/Claude/MDLxL-TestModels, nothing online.

Done means: items 4 to 8, 11 and 12 committed (or reported as stopped), every item's tests seen to
fail before and pass after, pnpm test green, pnpm run test:source with no failing name that does
not also fail on the starting commit, the hidden click-through of item 11 passing on the packaged
build in D:/Claude/MDLxL/TestBuilds/model-maker-07 (test model TEST MODEL MAKER 07.mdx) with zero
page errors, and report.md continued under "Second run" with qa/sculpt.png and qa/pieces.png.

Hand back to Claude with the branch, the last commit and the report path.
No merge, no release, nothing online.
```
