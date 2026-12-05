# XFER Tune: Codex work order (round 2)

Status: completed — merged via PR #722 (owner said "merge", 5 Dec 2026; branch head 3807822a).

History (5 Dec 2026): round 2 built by Codex (items 1-9, `82754f4b`..`d1fe019c`, report
`D:\Codex\xfer-tune\report.md`), polished by Claude Code on `claude/xfer-tune` (`29815156` hand
reach uses the arm's lengths at that moment; `27d6eb90` review fixes: unsaved tunes follow their
animation, Feel waits for a drag to end, handle grabbed where drawn, Retarget popups kept out,
Feel slider numbers). Owner verdict 5 Dec: "remove them all" (Feel), so `08f5712c` deletes every
Feel row, hit mark, worker and string. Owner order 5 Dec: both views play "at the same time and the
same speed" in Tune, built as one shared clock (either strip's Play, time bar and Speed drive both).
Owner go 5 Dec ("Build 1 and 2"): moment fixes show a band for how long they last, with edges
that drag like clip edges (Tune and Retarget, `onFixWidth` in `TransferTimeline.jsx`), and Tune's
**Copy to the other side** mirrors a limb's changes (`mirrorTunePart` in `src/tune-window.js`:
Raise kept, Turn and Roll negated). Not built (offered, not chosen): arrow-key frame stepping.
Owner go 5 Dec ("Go, all three"): Motion reaches 500% (it scales only the part's own rotations;
on ThrowStandReadyStuff Stand the left hand moves 1.77 of which 0.50 is the arm's own, so 200%
barely showed); in Tune the left view is the fixed comparison (this model, the edited animation,
the result's handles and selected ring; "it has to be a borrow - it cant take over the preview"),
and From/Animations only choose what Take from borrows.
Owner go 5 Dec ("Build Follow"): per-part **Sync** (-100..100%) plus **Follow All** and an **All
parts** row (`prepareSync`/`syncBeat` in `src/anim-tune.js`; beat = chest top joint's main path,
else hips; plus slerps between the part's two furthest poses on its own principal axis, minus
shifts its time by up to a quarter, spread per part). ThrowStandReadyStuff Stand: hand vs chest
correlation 0.67 -> 0.95 at +50%. TheNorthener02's left arm grips the right hand's sword only
because its attacks are faulty (owner: "a bug in the model"); dual-wield guard offered, not built.
Owner test build `TestBuilds\xfer-tune-06` with `TEST XFER TUNE 06.mdx`; hidden click-through 84
actions, 0 errors; Retarget/Transplant stories pass. Waiting for the owner's hand test. Known and kept: the Tauren's
off hand slides along the shaft when out of reach, exactly as Retarget does; Retarget's own hand
drag on a limb ending in a tip aims the elbow (not fixed here). Round 1 evidence:
`D:\Codex\xfer-tune\qa\round1\`. Design: Claude Code. Build: Codex ("Astra").

Everything below is decided. Build it as written, not an alternative. If an item cannot be built
as written, stop **that item**, write why in the report with the numbers you measured, and go on
with the next item. Do not fill a gap with your own design. Do not add controls, text, panels or
options that are not listed here. An item is **not** stopped only because an earlier item stopped:
build every part of it that does not need the stopped piece, and stop only the part that does.

## What changed after round 1

| Round-1 stop | Decision (binding) | Where |
| --- | --- | --- |
| Feel: `poses` and `grip` were hard-wired, so ported tests that set `poses: 0 / 100`, `grip: false` or `retime` failed | The engine keeps every non-death, non-sound input of `ANIMXL_DEFAULTS` with its old default. **Tune** never exposes `poses`, `grip`, `feet`, `retime`, `flinchBehind`, `bodyId`, `footIds`, `stiffIds`, `range` or `only`: it passes only its rows, so those stay at their defaults (`poses` 50, `grip` and `feet` on). Every non-death, non-preset old test ports unchanged. | Item 1 |
| Bend: on the Footman's sword arm (`Bone_Arm1_R > Bone_Arm2_R`, marker `Bone_Arm2_R`, ending in the `Hand Right Ref` tip) the rule found no elbow; the fixed hinge grows the angle by less than the full amount when the forearm is twisted | The limb's **end point** is its `tip` when it has one, else its marker. Inner joints are the joints between the first joint and the end point (the marker counts when a tip follows it). The fixed hinge stays; the test measures the exact amount on the reference pose and only direction and an upper bound on the clip. The hand drag reaches with the end point and corrects its bend in a second pass. | Items 2, 3, 6 |
| Save: recomputing the tuned animation's bounds changed 147 bytes the byte test did not allow | Save may change exactly: the driven tracks' keys inside T's interval, new tracks for newly driven joints, T's own sequence bounds, and every geoset's bounds entry for T. Nothing else. | Rule 9, item 4 |
| The existing Transplant click test asserts exactly two mode buttons | That one assertion gets the third entry appended; nothing else in it changes. It is the only existing test this order allows editing. | Rule 9, item 5 |

## The owner's order (his words, 5 Dec 2026)

> I want a strong animation editor - a bit like what XFER does with re-target where I can
> individually rotate, and manipulate a pose without editing key frames - e.g bending at the
> joints, rotating legs inwards, adding more or less motion - its like a FINE TUNER of animations.
>
> It should allow me to take a model who has a nice animation I like and slightly change it up or
> make it different. It should have elements from XFER - e.g the ability to import directly a
> different motion to a limb (pose handle) just like in XFER - but instead of using the
> retargeted animation and making a new animation - I am targeting an existing animation and
> editing it. As such - this tool needs to live inside XFER.

> it should do both A and B [A: the model's own animation; B: an animation it just got through
> Transplant or Retarget]. Over-write ofc.
>
> I should be able to change the direction of a swing entirely without adjusting keyframes, I
> should be able to rotate the legs, the body etc - I should be able to make it have a bit of
> weight etc (we have a lot of stuff in the trashed ANIM lane)

> Only take from ANIM what was nice and I enjoyed ... death fall SUCKED ASS.
> [Agreed: every ANIM feel control goes into this first build so he can judge each by eye; the
> ones he bins are deleted before merge. Death fall / Collapse / death types never come back.]

What that becomes:

| # | His words | What is built |
| --- | --- | --- |
| A | "lives inside XFER", "targeting an existing animation" | A third mode **Tune** in the XFER title bar. It edits one of the open model's animations and overwrites it on Save. |
| B | "rotate the legs, the body", "change the direction of a swing entirely" | Per part Raise / Turn / Roll (Lean / Tilt / Turn on Hips, Chest, Head), and dragging a hand or foot (Whole movement / This moment), on the model's own motion with no donor needed |
| C | "bending at the joints" | A `Bend` slider per inner joint of a limb (elbow, knee, ...), and the hand/foot drag bends the limb when the goal is nearer or farther |
| D | "adding more or less motion" | A `Motion` slider per part (0–200%) |
| E | "import directly a different motion to a limb" | Take a part from the donor view's animation, exactly as Retarget does, into the animation being tuned |
| F | "a bit of weight etc" from ANIM | A closed `Feel` fold with ANIM's feel controls (no death code) |
| G | "Over-write ofc" | `Save` overwrites that animation in place; one editor Undo brings the old one back |

Not in this order (do not build): Death fall, Collapse, death types, the Fall preset, ANIM's
presets, ANIM's Ghost / ×3 / Arcs / side-by-side, bone pickers, sound events, setups (Save as… /
Load from…) in Tune, Add all in Tune, any change to Retarget's or Transplant's behaviour, a new
window, a new panel or a new column.

## Inputs

- Branch `claude/xfer-tune` (local, `D:\Claude\MDLxL\.claude\worktrees\xfer-tune`). Start from its
  tip; that commit contains this file. It is `main` at `b6f2a976` plus this note.
- Read first, in this order: [AGENTS.md](../../AGENTS.md), [testing rules](../TESTING-RULES.md),
  [architecture rules](../ARCHITECTURE.md), [Transfer guide](../TRANSFER.md) (the whole window as
  the user sees it today).
- Code as it stands (read by Claude on 5 Dec at `b6f2a976`; line numbers are a guide, names are
  binding):
  - `app/Transfer.jsx` (1038 lines): mode state `const [mode, setMode] = useState('transplant')`
    (~:164) and `transplanting`; the title-bar switch `caption` (~:846, `xf-mode-switch`, buttons
    with `data-mode`, `<b>` label, `<small>` subtitle, hotkeys `transfer:mode-transplant` /
    `transfer:mode-retarget`); window recipe history `history.current`, `change(next)`,
    `stepHistory` (~:142); `FIELDS` (~:78) and `PartSlider` (~:120, wraps `RangeField`);
    `slidersFor` (~:568); the aim drag `aimDown / aimMove / aimApply / aimUp` (~:516) with its
    coalescer `aimFrame`; `resultPose` (~:444); `outcome = useMemo(... buildTransfer ...)` (~:297),
    the preview model effect (~:305) and `liveTracks` (~:317); `add` (~:581) and `addAll` (~:597);
    the parts list and the "All taken parts" row (~:969).
  - `src/anim-transfer.js` (2551 lines): `transferRig`, `defaultTransferPart`, `buildTransfer`
    (dense 30 Hz build; `{length, times, tracks, driven, baseClock, ...}`), `clockAt`,
    `prepareTaken`, `partOffset` (the Raise / Turn / Roll and Lean / Tilt / Turn axes),
    `transferAim` (+ `evaluateMoment`, `aimAngles`; analytic, not IK, ±90 limit), `solveLimb`,
    `reduceDense` with `ROTATION_TOLERANCE` / `TRANSLATION_TOLERANCE`, `transferNodeTracks`
    (writes reduced keys into a sequence's interval and keeps keys outside it),
    `transferRestoreTracks`, `copyBodyAnimation`, `newSequenceExtents`, `applyTransfer`,
    `transferPreviewModel`.
  - `src/transfer-window.js`: `TRANSFER_SECTIONS`, `chipOrder`, `handlePart`, `partHandle`,
    `rigFor`, `takenPoseConfig`, `clipLanes`, `dropPoint`.
  - `app/TransferTimeline.jsx` (lanes, `bodyLane`, diamonds `.xt-fix`, `onFixSelect`,
    `onFixDelete`, scrubbing through `createFrameCoalescer`); `app/TransferViewStrip.jsx`.
  - `app/transplant-builder.js` + `app/transplant.worker.js`: the worker pattern Transplant uses
    (newest request replaces a running one; the view keeps the last result and says `Building…`).
  - `src/motion-rig.js`: `motionRigNodes`, `motionRig`, `motionFootfalls` (ANIM's rig reader,
    moved here unchanged when ANIM was deleted).
  - The deleted ANIM engine: `git show 4a3a620d^:src/anim-xl.js` (1142 lines), its guide
    `git show 4a3a620d^:docs/ANIMXL.md`, worker `4a3a620d^:app/anim-xl.worker.js`, tests
    `4a3a620d^:test/anim-xl.test.js`, `anim-xl-grip.test.js`, `anim-xl-review.test.js`.
    Main entry `buildAnimXL(model, sequenceIndex, settings)` returns full replacement tracks and
    never mutates the model; `suggestAnimXLBones(model)` gives `{heavyIds, looseIds}`.
  - `app/Fields.jsx`: `RangeField` (sliders, carries − / +; never pass it its own live draft as
    `value`), `Section` (folds).
- Test models (read only, through `test/helpers/fixtures.cjs` in tests):
  - Footman `D:\Claude\MDLxL-TestModels\corpus-sd\human__footman.mdx` (textures:
    `optimizexl-footman\Textures\Footman.blp`); fixture name `transfer-footman` already exists.
  - Grunt `D:\Claude\MDLxL-TestModels\corpus-sd\orc__grunt.mdx` (`transfer-grunt`).
  - Case B (an animation that came through XFER):
    `D:\Claude\MDLxL-TestModels\anim-xfer\08-Tauren-from-Kroxigor.mdx` (two-handed attacks) and
    `01-Blood-Elf-Lieutenant-from-High-Elf-Footman.mdx`.
  - Big model for timing: `D:\Claude\MDLxL-TestModels\fx-performance\ChaosDragonSkeleton_08.mdx`.
  - If one is missing, use a similar model that exists and say which in the report.

## Where to work

- Worktree `D:\Codex\xfer-tune`, branch `codex/xfer-tune` cut from `claude/xfer-tune`.
  Round 2: it already exists with zero commits of its own; first move the round-1 `report.md` and
  `qa\*` into `D:\Codex\xfer-tune\qa\round1\` (untracked, kept as evidence), then
  `git merge --ff-only claude/xfer-tune` to take this order. The round-1 starting-commit source
  failure list (`qa\round1\source-before.txt`, 20 names) stays the baseline if `main` has not moved;
  otherwise run it again on the new starting commit.
  Everything on D:. `pnpm install --frozen-lockfile --prefer-offline`; never junction
  `node_modules`. Use the locally cached pnpm with Corepack networking off
  (`COREPACK_ENABLE_NETWORK=0`). Copy the FFmpeg `*.exe` and `*.dll` from
  `D:\Claude\MDLxL\electron\ffmpeg` into the worktree's `electron\ffmpeg` (untracked, never
  committed).
- Never open a window on the owner's screen. Run scripts as `node <file>` or through `pnpm`, never
  by opening a `.js` / `.cjs` file through Windows file association (round 1 opened VS Code that
  way). Every Electron run goes through
  `scripts\hidden-run.ps1` (at most 2 workers, low priority). The click test needs
  `MDLXL_TEST_EXE` (the packaged `MDLxL.exe`) and
  `MDLXL_PLAYWRIGHT_MODULE=D:\Claude\tools\node_modules\playwright-core`.
- Nothing goes online: no push, PR, tag or post. Commit locally only. No paid AI or API calls.
- Never touch `D:\Claude\MDLxL-TestModels` except to read.

## Rules that bind every item

1. **One way of doing things.** Tune reuses Retarget's controls exactly: `PartSlider` /
   `RangeField` sliders, the same Raise / Turn / Roll and Lean / Tilt / Turn labels, ranges
   (−90..90, step 1) and axes (`partOffset`), the same hand/foot drag with **Whole movement** /
   **This moment** / **Clear fixes**, the same moment fixes and diamonds, the same `xf-check`
   checkboxes, the same `Section` fold. No new control type.
2. **Wording.** Only the labels and tooltips given below. No descriptions, reports or counts beyond
   what is listed. No flavour text.
3. **Theme.** Only existing theme variables and the classes already in the Transfer window's CSS.
4. **Camera.** No choice, slider, drag, Save or Undo moves either view's camera. Mouse rotation
   works in both views in Tune: a left press that does not start on a handle turns the camera.
5. **Once per frame.** Every live drag rebuilds at most once per display frame through the existing
   coalescers (`slider.current`, `aimFrame`, the timeline's).
6. **Window Undo.** Tune has its own window history like Retarget's (same `change` / `stepHistory`
   shape, capped at 200): one step per slider release, drag, switch, take, Feel change, hit mark
   or part reset. Ctrl+Z / Ctrl+Y work in Tune.
7. **Editor Undo.** `Save` is one editor Undo step through `edit(...)` (App.jsx `doc.apply`).
8. **Nothing is created.** Tune never adds a sequence, bone, helper, event object, sound, texture
   or anything else. It only replaces keys inside the tuned animation's interval.
9. **Other things stay byte-identical.** After Save: every other animation's keys, every key outside
   the tuned interval, every node Tune did not change, the sequence list (count, order, names,
   intervals, flags, rarity, move speed) are byte-identical. The only bytes Save may change are
   listed in item 4. Retarget and Transplant behave exactly as before: their existing tests pass
   unchanged and no existing test is edited to pass, with **one** exception: the mode-switch
   assertion named in item 5.
10. **Localization.** Every new visible string goes into `src/locales/es.json`, `ru.json`,
    `zh.json`, `fr.json`, `de.json`. `fr.json` and `de.json` are CRLF and keep their keys in the
    order es → ru → zh → additions. Raise the sizes in `test/localization-catalogs.test.js` by the
    number of strings added. Every new button gets a bindable hotkey id the way the mode buttons
    have one, and the manifest (`scripts/hotkey-manifest.mjs`) is updated.
11. **Tests** follow the [testing rules](../TESTING-RULES.md): each item's tests are written first,
    seen to fail on the code before the item, then pass. Say in the report how each was seen to
    fail. Tests never hard-code bone ids, key counts or part lists of a model: find them through
    `transferRig` and the model.

## The pipeline (one result, three stages)

For the tuned animation `T` (a sequence index of the open model), the result is built in this
order. Each stage takes the previous stage's dense 30 Hz samples (the times `buildTransfer` uses,
`length` = T's own length, including the last frame).

1. **Stage A — donor parts.** Only when at least one part is taken from a donor. Run
   `buildTransfer(model, sources, recipe)` with `recipe.base.sequence = T`, `recipe.length = T's
   length`, and only the donor-taken parts. These parts use Retarget's own fields and code
   unchanged. With no donor part, Stage A is T's own animation, sampled.
2. **Stage B — tune edits**, new module `src/anim-tune.js`, on the Stage A samples, per sample:
   trunk parts first (Hips, Chest, Head), then limbs. Per part: Motion, then Raise / Turn / Roll
   (or Lean / Tilt / Turn), then Bend, then moment fixes, then Keep foot on the ground, then Both
   hands on the weapon. Details in item 2.
3. **Stage C — Feel**, new module `src/anim-feel.js` (the ANIM engine without death code), run on
   a scratch copy of the model whose T interval holds the Stage A+B result. Only when at least one
   Feel row is on. Its output is sampled densely and handed to the writer.

The writer (item 4) writes the last stage's samples into T with `reduceDense` on each track's own
`LineType`, exactly as `transferNodeTracks` does, so keys of other animations stay byte-identical.
A joint whose samples are unchanged by every stage is not written at all.

A part with no edits is not touched by Stage B. So Tune with nothing changed is T unchanged, and
`Save` is disabled until something is changed.

## A. The mode

### Item 1: `src/anim-feel.js` (no UI)

Port the deleted ANIM engine from `4a3a620d^:src/anim-xl.js` into `src/anim-feel.js`:

- Keep: `buildAnimXL` renamed `buildFeel(model, sequenceIndex, settings)`, `applyAnimXL` not
  needed, `suggestAnimXLBones` renamed `suggestFeelBones`, the springs, `animXLTimeMap`,
  `easeCurve`, `settleSpring`, `overlapSpring`, the "reaction floor", `solveLimbs`, loop pre-roll
  and `closeLoop`, the key-time readers, stiff bones, `only` and `range`.
- Use `motionRig` / `motionFootfalls` from `src/motion-rig.js` instead of `animXLRig` /
  `animXLFootfalls` (they are the same code, moved).
- Delete: `DEATH_STYLES`, `animXLDeathStyle`, `FALL_MS`, `groundedLimbs`, `deathPose`, `FALL`,
  `collapseBody`, `boneRadii`, `worldMatrices` if only death uses it, the `collapse*` and `bounce`
  settings, every inline collapse branch in the build (wantsBody, loop-closing skip, the
  machine / standing / fallFrom / deathStyle block and its second `solveLimbs` pass, `deathStyle`
  and `shortFall` in the result), all presets and `ANIMXL_PRESET_KEYS`. No preset survives.
- Inputs: `FEEL_DEFAULTS` is `ANIMXL_DEFAULTS` without `collapse`, `collapseAt`, `collapseDir`,
  `collapseStyle`, `bounce`, `thunkSound` and `flinchSound`; every other input keeps its old name,
  default and behaviour (`ease`, `overlap`, `settle`, `weight`, `poses` 50, `feet` true, `grip`
  true, `anticipation`, `exaggerate`, `life`, `heavy`, `heavyIds`, `loose`, `looseIds`, `steps`,
  `thunk`, `thunks`, `flinch`, `flinches`, `flinchBehind` false, `retime` {}, `bodyId`, `footIds`,
  `stiffIds`, `range`, `only`, `tolerance`). Do not change any of them (no per-hit direction
  field: `flinchBehind` stays one setting). **Tune's settings are fixed** by what it passes: only
  the eleven row values and `thunks` / `flinches` from item 7, plus `heavyIds` / `looseIds` from
  `suggestFeelBones`. It never passes the others, so Tune always runs with `poses` 50, `grip` and
  `feet` on, no retiming and front flinches.
- Tests: port every test of the three old files **unchanged** (same inputs, same pass marks,
  including `poses: 0 / 100`, `grip` off and `retime`), with only the import and function names
  renamed, except these, which are dropped: "collapse drops a standing figure", "collapse below
  Full sags", "Auto picks a death type", "death types pose with feet planted", "each foot stays on
  its own spot", "a fall with too little time left skips the posing", and "every rescaled Overlap
  preset retains its exact internal value and baseline tracks" (presets are gone). In "Overlap 100
  and Collapse Full retain the exact baseline output" keep only the baseline cases whose settings
  contain no `collapse*` key; their hashes stay the old ones. Add one test: the module exports
  nothing whose name contains `death`, `collapse`, `fall` or `preset` (case-insensitive). Add one
  Tune-settings test: the settings object Tune builds from a state with every row on (item 7's
  helper) has `poses`, `grip`, `feet`, `retime` and `flinchBehind` absent or equal to
  `FEEL_DEFAULTS`.

### Item 2: `src/anim-tune.js` (no UI)

`buildTune(model, sequenceIndex, tune, { sources, stageA })` returns
`{ length, times, tracks: Map<id, {Rotation, Translation?}>, driven }` in the same shape as
`buildTransfer`, holding only joints Stage B changed (plus Stage A's driven joints passed through).

The tune state (also the window state, item 5):

```js
{
  sequence,                 // T
  actor,                    // 'both' | 'seated' | 'walker', as Retarget's recipe.base.actor
  parts: {                  // only parts with an edit; key = transferRig part key
    [key]: {
      motion: 1,            // 0..2, Motion
      offset: [0, 0, 0],    // degrees; limbs Raise/Turn/Roll, trunk Lean/Tilt/Turn
      bend: [],             // degrees per inner joint, index = position among the inner joints
      fixes: [],            // moment fixes, Retarget's format {time, raise, turn, roll, width:250}
      plant: true,          // legs only: Keep foot on the ground
      grip: null,           // arms only: Both hands on the weapon (null = auto, as Retarget)
      donor: null           // or a Retarget part {source, sequence, from, flip, amount, match, ...}
    }
  },
  sources: {},              // as Retarget's recipe.sources (mirror, actor per donor)
  feel: { ease:0, overlap:0, settle:0, weight:0, heavy:0, loose:0, steps:0,
          anticipation:0, exaggerate:0, life:0, thunk:60, flinch:60, thunks:[], flinches:[] },
  on: {}                    // which Feel rows are switched on: { ease:true, ... }
}
```

Per sample, for each edited part (rig from `transferRig(model, { sequence: T, actor })`):

- **Motion** (parts without a donor only). For each joint of the part, `m` = the mean of its local
  rotation over all samples of T (sum of quaternions, each sign-aligned to the first, normalised).
  New local rotation = `m · (m⁻¹ · q(t))^motion`. On Hips the body bone's translation is scaled the
  same way around its mean: `p̄ + (p(t) − p̄) · motion`. 1 = unchanged, 0 = the part holds its
  average pose, 2 = twice the swing.
- **Raise / Turn / Roll, Lean / Tilt / Turn.** One rotation from `partOffset(rig, part, ref, model,
  offset)` applied to the part's top joint, composed with the part's anchor movement exactly as
  `buildTransfer` composes `offset` (`mul(frameB, offset, ...)`), so the whole part turns rigidly
  about its top joint and a value means the same as in Retarget. For a donor part the offset is the
  donor part's own `offset` (Retarget's field; Stage A already applied it) and Stage B adds none.
- **End point and points of a limb.** `transferRig` gives some limbs a `tip` (non-enumerable: an
  end attachment such as `Hand Right Ref` below the last joint; it is a position at the rig's
  reference pose `rig.reference`). The limb's **points** are the pivots of `part.joints` in order,
  then the tip when there is one. The **end point** is the last point. At a sample with world
  matrices `W`, a joint's point is its pivot through `W(joint)`, and the tip is carried rigidly by
  the marker: `E(t) = W_t(marker) · W_ref(marker)⁻¹ · tip`, where `W_ref` is the marker's world
  matrix at `rig.reference`. Measured on the Footman (`Attack - 1` rig): `armR` is
  `Bone_Arm1_R > Bone_Arm2_R`, marker `Bone_Arm2_R`, with a tip (rig length 39.28); `armL` is
  `Bone_Arm1_L > Bone_Arm2_L > Bone_Hand_R`, marker `Bone_Hand_R`, no tip; both legs
  `Leg1 > Leg2 > Foot`, no tip.
- **Bend.** The **inner joints** are the joints whose point has a point before it and a point after
  it: `part.joints` without the first, and also without the marker when the limb has no tip. So
  the Footman's `armR` has one inner joint (`Bone_Arm2_R`, its elbow, before the tip), `armL` one
  (`Bone_Arm2_L`), each leg one (`Leg2`, the knee). For inner joint `j`, at `rig.reference`:
  `u` = direction from the point before `j` to `j`'s point, `v` = direction from `j`'s point to the
  point after it, hinge = `normalize(u × v)` expressed in `j`'s local space. If the angle between
  `u` and `v` is under 5°, the hinge is the part's raise axis (the `raiseAxis` of `partOffset`) in
  `j`'s local space. The hinge is computed once per joint and stays fixed in `j`'s local space for
  every sample (no per-sample hinge: it would flip when the arm passes straight). New local
  rotation of `j` = `q(t) · axisAngle(hinge, bend[i])`. Positive Bend folds the joint further.
  Bend works on donor parts too. On a sample where the animation has twisted the joint away from
  its reference plane, the fold is the full amount about the joint's own hinge, so the measured
  angle between `u` and `v` grows by less than `bend[i]`; that is intended.
- **Moment fixes.** Retarget's fixes and weights (`smooth(1 − |t − time| / width)`, wrapping on
  loops), applied as an extra Raise / Turn / Roll at those moments, exactly as Retarget does.
- **Keep foot on the ground** (legs, default on). The moments a foot is planted in T are
  `motionFootfalls` stance moments. During them the foot keeps the world position it has after
  this leg's own edits but before any Hips or Chest edit, solved with `solveLimb` (as Retarget's
  planted legs). So rotating the hips does not slide planted feet, while turning the leg itself
  moves the foot.
- **Both hands on the weapon** (arms). When Retarget's grip detection says the model holds the
  weapon with two hands, the other arm keeps its grip with the same grip code Retarget uses
  (`gripArm`), after the weapon arm's edits.

Tests (on dense samples, before any key reduction):
- An empty `parts` and every Feel row off returns no driven joints.
- Footman `Attack - 1`, right arm Raise 30: at every sample, the end point's position `E(t)`
  relative to the shoulder, taken back through the anchor's movement at that sample (`frameB⁻¹`), equals the
  original's taken back the same way and turned by the `partOffset` rotation (difference < 1e-4 of
  the arm length); every joint outside the arm is unchanged.
- Motion 0 on the right arm: every arm joint's local rotation is the same at every sample (within
  1e-4 rad). Motion 2: each joint's angle from its mean is twice the original (within 1e-3 rad).
- Bend +30 on the Footman's right elbow (`armR`, inner joint 0, ending in its tip), and the same on
  `armL` and on `legR`'s knee. "Elbow angle" = angle between `u` and `v` as defined under Bend,
  measured from the points of the sampled pose (the tip through `E(t)`):
  - On the reference pose (`rig.reference` sampled, Bend applied the same way): the angle grows by
    30° within 0.01°.
  - On every sample of `Attack - 1` (`Walk` for the leg, with Keep foot on the ground off): the angle
    grows by more than 0° and by no more than 30.5°. Report the smallest and largest growth per limb (round 1 measured 25.89°–30.00°
    on `armR`).
  - The first joint's world position and rotation are unchanged (1e-4); the end point's distance
    from `j`'s point is unchanged (1e-4 of the part length); joints outside the limb are unchanged.
- Hips Lean 20 on `Walk`: over the planted moments, the feet move less from their original world
  positions with Keep foot on the ground on than off (report both measured averages; this pass
  mark is only "less", no number).
- Hips edits on a looping animation (`Stand`/`Walk`): first and last samples match within 1e-4.
- Tauren-from-Kroxigor two-handed attack, weapon arm Raise 20: the other hand stays on its grip
  (distance to the grip point within what Retarget's grip test allows; if that test has no number,
  report the measured distance).

### Item 3: donor parts in Tune (Stage A)

- A part with `donor` set runs through `buildTransfer` exactly as Retarget would build it with
  `base.sequence = T` and `length = T's length` (clips longer than T are cut at T's end; Delay,
  Speed, trim, Ease, Strength, Pose, Raise / Turn / Roll, Stay in own range, Other side, Keep arm
  out of the body, weapon switches: all Retarget's own, unchanged).
- Bend, Keep foot on the ground and moment fixes of Stage B still apply on top.
- Test: Footman `Attack - 1` with the Grunt's `Attack - 1` right arm taken: the donor arm's Stage A
  tracks are identical to `buildTransfer` with the same Retarget recipe (same function, compared
  element by element); adding Bend +20 changes only the Footman arm's inner joint
  (`Bone_Arm2_R`, found through the rule in item 2, not by name) and the nodes below it.

### Item 4: Save writes into T

`applyTune(model, sequenceIndex, built)` in `src/anim-tune.js`:
- For each driven joint and property, write keys into T's interval with the same reduction as
  `transferNodeTracks` (`reduceDense`, the track's own `LineType`, its tolerances), keeping every
  key outside the interval as it is. A joint with no track yet gets one of `LineType` 1 with a
  key at each end of the other animations' intervals that holds its static value, exactly as
  `transferNodeTracks` does for a new sequence.
- Do not call `createSequence`, `deleteSequence` or `copyBodyAnimation`. The sequence keeps its
  index, name, interval, flags, rarity and move speed.
- **Bounds.** After writing the keys, recompute T's bounds with `newSequenceExtents(model, T)`,
  the function new animations get, and write them where the model already stores them for T (the
  `'ifPresent'` rule `applyTransfer` uses): T's sequence `BoundsRadius`, `MinimumExtent`,
  `MaximumExtent`, and in every geoset that has an animation-extents entry at index T, that
  entry's three fields. A model that stores none for T gets none. The model's own extents, every
  geoset's own extents and every other index's entries are not touched. This replaces the
  hand-authored bounds of T even after a small edit (round 1 measured the Footman `Attack - 1`
  radius 90.35 → 129.29 after Raise 30, and 128.90 for the unedited clip recomputed): the game
  then keeps the swung parts on screen; the editor's view does not change.
- **Exactly what Save may change**, nothing else: (1) keys of each driven node's driven property
  inside T's closed interval; (2) for a node that had no track for that property: the new track
  (its `LineType` 1 header and its static keys at the other animations' ends, as above); (3) T's
  sequence bounds (radius, minimum, maximum); (4) each geoset's animation-extents entry at index
  T (radius, minimum, maximum), only where it already existed.
- Tests: Footman `Attack - 1` with Raise 30 on the right arm, saved:
  - **Masked bytes.** Clone the model before and after Save. In both clones: for every driven node
    and property remove the keys inside T's closed interval, and remove a track the after-model
    gained; set T's sequence bounds and every geoset's entry at index T to zero radius and zero
    vectors. The two clones' MDX bytes are identical (round 1: 0 bytes differ with this mask). The
    same comparison with the bounds left unmasked must find a difference only inside those bounds
    records (report the count; round 1: 147 bytes, 22 in `SEQS`, 125 in `GEOS`).
  - Every other sequence's record, the model's extents and every geoset's own extents are equal
    field by field before and after.
  - The saved animation sampled every 33 ms matches the built samples within the writer's own
    tolerances (round 1: worst 0.479° on a 0.5° tolerance).
  - One `doc.apply` Undo returns the model's MDX bytes exactly.
  - A newly driven joint holds its original rotation at the ends of every other animation.

## B. The window

### Item 5: Tune in the XFER window

- **Mode switch.** A third button after Retarget: `data-mode="tune"`, `<b>Tune</b>`,
  `<small>Edit an animation</small>`, hotkey id `transfer:mode-tune`, tooltip
  `Change one of this model's animations and save over it`. `mode` becomes
  `'transplant' | 'retarget' | 'tune'`; every two-way branch on `transplanting` becomes a three-way
  one. Retarget and Transplant look and behave exactly as before.
- **What Tune shows.** Retarget's layout: donor view, result view, timeline, parts column, footer.
  The Retarget-only pieces Save as…, Load from…, Take whole body, Clear all, Add after, Add all,
  Keep own animations, Body animation, Name and Add animation are hidden in Tune.
- **The animation.** The result view's dropdown in Tune lists the model's animations; the choice is
  T. It starts at the animation this window added last (Retarget's `addedRecipe`, or the last
  Transplant result's first animation), else the animation the result view showed, else the first.
  Tune keeps one tune state per T: changing T keeps the other's edits, changing back restores them.
  Mode switches keep all of it.
- **Donor view.** Same From / Animations / Mirror / Both-Rider-Mount as Retarget. In Tune it starts
  at From = This model, playing T, so the left view shows the original and the right the tuned
  result. Clicking a donor part handle takes that part from the donor view's animation (sets
  `donor`, like Retarget's take) **unless** the donor view plays T of this model; then it only
  selects that part.
- **Result view handles.** Handles for every part of the open model (as the donor view has:
  `takenPoseConfig(pose, rig, all part keys)`); clicking one selects that part. Both views turn
  together as in Retarget; the result view keeps Retarget's path line for the selected limb.
- **Parts column.** One row per part (`chipOrder`), a name button `data-part={key}` and a small text:
  empty when not edited, `Edited` when it has Stage B edits, `From <donor animation>` (Retarget's
  wording) when taken from a donor. No switch on the rows. Above the rows: no "All taken parts" row
  in Tune.
- **Selected part controls**, in this order:
  - When it has a donor: Retarget's whole part block for that clip (Strength, Pose, Raise / Turn /
    Roll, Timing fold, switches), unchanged, then `Bend` sliders, then a button `Use own motion`
    (tooltip `Drop the taken movement and go back to this animation's own`).
  - Without a donor: `Motion` (0–200%, step 5, default 100%, tooltip `How much this part moves.
    Under 100% calmer, over 100% bigger. 0% holds its average pose.`), Raise / Turn / Roll (or
    Lean / Tilt / Turn) as Retarget's, `Bend` sliders, and Retarget's `Take from …` button when
    the donor view plays something else than T (it sets `donor`).
  - `Bend` sliders: one per inner joint, −90..90°, step 1, default 0. Labels: arms `Elbow`, legs
    `Knee`, any other or any second inner joint `Bend 1`, `Bend 2`, … in chain order. Tooltip
    `Folds the joint further (plus) or opens it (minus).`
  - Legs: checkbox `Keep foot on the ground` (on). Arms holding a two-handed weapon: checkbox `Both
    hands on the weapon` (Retarget's wording and tooltip).
  - A button `Reset part` (tooltip `Remove every change to this part`).
  - Double-click a slider puts its default back (as Retarget).
- **Footer.** `Save` (tooltip `Save over <animation name>. Undo brings the old one back.`), disabled
  while nothing is changed, and `Cancel`. Save applies `applyTune` through `edit('Tune: <name>',
  TRANSFER_SECTIONS, ...)`, clears T's tune state (its edits are now the animation), keeps the
  window open and shows `Saved` where Retarget shows `Added`. The unsaved-changes close warning
  Retarget uses (`unapplied`) also covers Tune.
- **Preview.** Stages A and B run on the main thread like Retarget (`useMemo` + `liveTracks` swap,
  once per frame). The preview model is T's own model (no new sequence is created for the
  preview); the swapped tracks are T's interval.
- Tests (`test/transfer-window.test.js` style for pure helpers; the click test in item 9).
- **The one existing-test edit** (rule 9's exception). In `test/transfer.electron.cjs`, the
  Transplant session's assertion
  `assert.deepEqual(order, ['transplant:Transplant Whole skeleton', 'retarget:Retarget Pick parts'], 'transplant: the caption bar holds Transplant then Retarget with their sub-labels')`
  (line 1472 at `b6f2a976`) becomes
  `assert.deepEqual(order, ['transplant:Transplant Whole skeleton', 'retarget:Retarget Pick parts', 'tune:Tune Edit an animation'], 'transplant: the caption bar holds Transplant, Retarget, then Tune with their sub-labels')`.
  The two existing entries, their order and the selector stay exactly as they are, and the two
  `aria-pressed` assertions above it stay. Add one line after it:
  `assert.equal(await dialog.locator('button[data-mode="tune"]').getAttribute('aria-pressed'), 'false', 'transplant: Tune is not pressed')`.
  Nothing else in any existing test changes. Seen to fail first: the edited assertion fails on
  the starting build (two buttons), then passes with item 5.

### Item 6: dragging the hand or foot in Tune

- Retarget's aim drag works on any selected limb in Tune (`aimable` true for every limb part, not
  only taken ones), with **Whole movement** / **This moment** / **Clear fixes** as in Retarget.
- **What is dragged.** In Tune the hand or foot is the limb's end point `E` (item 2): the tip when
  the limb has one, else the marker. The handle the user drags is POSE's end handle for that
  limb, which sits there already. Tune's moment evaluation returns `{ root, end: E(t), anchor }`;
  for a limb without a tip that is exactly Retarget's `evaluateMoment` result. Tune does not change
  Retarget's `evaluateMoment` or `transferAim` (Retarget keeps aiming at its marker; see the
  note at the end of this item).
- **Whole movement**, in this order, at the moment shown (time `t`):
  1. Reach. Let `d` = distance from the first joint's point to the goal and `r` = distance from it
     to `E(t)` with the current edits. If `|d − r|` is more than 2% of `part.length` and the limb
     has an inner joint, change the **first** inner joint's bend. Two-bone rule on that joint: `a`
     = distance from the point before it to its point, `b` = distance from its point to `E`, both
     on the reference pose; the wanted fold `φ = 180° − acos(clamp((a² + b² − d²) / (2ab), −1, 1))`
     against the current fold `φ_now` measured at `t` (angle between `u` and `v` there); add
     `φ − φ_now` to the bend. Then a second pass: re-evaluate `r` at `t` with the new bend and, if
     `|d − r|` is still over 2%, repeat the same step once from the measured `φ_now`. Clamp the bend
     to −90..90 after each pass.
  2. Direction. Solve Raise / Turn / Roll with Retarget's own `aimAngles` steps (the two passes and
     clamp of `transferAim`), using Tune's evaluation with the new bend, so `E(t)` points at the goal.
  This moment: as Retarget (a fix; no bend change), with `E` as the end.
- Tests, on Footman `Attack - 1`, `armR` (which ends in its tip), at 200, 450 and 700 ms:
  - Drag to the current `E(t)` moved by Retarget's N5b shifts `[10, −10, 0]`, `[−8, 12, −10]`,
    `[6, 6, 8]`: the direction from the shoulder to `E(t)` is within 1.5° of the goal direction
    (Retarget's N5b pass mark).
  - Drag to the point on the shoulder-to-`E(t)` line 20% nearer the shoulder: `Elbow` becomes
    positive, `|E(t) − shoulder(t)|` is within 2% of `part.length` of the goal distance, and the
    direction is within 1.5°. Report the distances measured. If the bend clamps at 90 before
    reaching, report it as a stop for that time only.
  - The same two drags on `armL` (no tip, end = marker) pass the same marks, and the first one
    (reach within 2%) leaves `Elbow` at exactly 0.
- **Note, not to fix in this order.** Retarget's `evaluateMoment` uses the marker as the hand. On
  a limb that ends in a tip (the Footman's `armR`: marker = elbow pivot) Retarget aims the elbow
  direction, not the hand handle the user drags. Report whether Retarget's N5b checks would pass
  on `armR` (run them read-only; do not change Retarget). Claude Code decides with the owner.

### Item 7: Feel

- A fold `Feel` (`Section`, closed at first) in the parts column under the part controls, for the
  whole animation (not per part). One row per control, in this order, each a checkbox with the label
  and, when checked, its `RangeField` slider (0–100, step 1). Checking a row sets its ANIM "on"
  value; unchecking sets `on[key] = false` and keeps the slider value for the next check.

  | Label | Setting | On at | Tooltip |
  | --- | --- | --- | --- |
  | Smooth | `ease` | 50 | Speeds up out of each pose and slows into the next. |
  | Follow-through | `overlap` | 50 | Parts further from the body follow a moment later. |
  | Wobble | `settle` | 40 | Parts overshoot a pose slightly and wobble back into it. |
  | Weight | `weight` | 50 | The body is slower to start and stop. |
  | Weapon drag | `heavy` | 60 | The weapon trails the swing and drags the arm holding it. |
  | Cloth & hair | `loose` | 60 | Capes, hair, tails and plumes swing freely. |
  | Heavy steps | `steps` | 60 | Each footfall drops the body into the step. |
  | Wind-up | `anticipation` | 50 | Before each big move, parts first pull back the other way. |
  | Punch it up | `exaggerate` | 40 | Pushes every pose further. |
  | Breathing | `life` | 50 | Held poses drift a little so the unit never freezes. |
  | Hits | `thunk`, `flinch` | 60, 60 | THUNK holds the pose for a beat where the weapon connects; Flinch knocks the body back. |

- Weapon drag and Cloth & hair use `suggestFeelBones(model)`; no pickers. A row whose bones or rig
  are missing (no weapon found, no loose bones, no feet for Heavy steps, no body for Weight) is
  shown disabled with the tooltip `This model has nothing for this.`
- Hits row, when checked: two sliders `THUNK` and `Flinch` (0–100) and two buttons `THUNK here`
  and `Flinch here` that add a hit at the time shown. Hits are drawn on the animation lane of the
  timeline (item 8): THUNK as `★`, Flinch as a short red bar. Click one to go there; drag it
  sideways to move it; Delete removes it. No sound events are written.
- Stage C runs in a worker `app/anim-feel.worker.js` following the Transplant builder pattern:
  the newest request replaces a running one; the view keeps the last finished result and shows
  `Building…` (Transplant's string) while it builds. While any Feel row is on, a live drag shows
  the newest finished build (Stages A+B+C); it never drops the Feel result during a drag. With
  every row off, nothing runs in the worker.
- Report the Stage C build time on the Footman `Attack - 1` and on ChaosDragonSkeleton_08's
  longest animation with every row on.
- Tests: each row at its on value changes the result against the same state with the row off; all
  rows off gives exactly the Stage A+B result; the worker's answer equals `buildFeel` called
  directly.

### Item 8: the timeline in Tune

- `TransferTimeline` in Tune: the ruler, then one lane for T labelled with T's name (`bodyLane`
  style, its blocks the whole length, label disabled). It carries the diamonds of every moment fix
  of parts without a donor and the hit marks of item 7.
- Below it, Retarget's clip lanes for donor parts (`clipLanes` over parts with `donor`), with
  Retarget's drag, trim and Ease, limited to T's length.
- Diamonds behave as in Retarget (click goes there and selects the part; Delete removes).

### Item 9: wording, docs, click-through, build, report

- Locales and hotkeys per rule 10.
- `docs/TRANSFER.md`: a section `## Tune mode` after Transplant mode, in the same table style,
  covering every control above in plain words; update the opening paragraph so it mentions Tune.
  `docs/agent-map.md` Transfer row: add `src/anim-tune.js`, `src/anim-feel.js`,
  `app/anim-feel.worker.js`.
- Click-through: extend `test/transfer.electron.cjs` (or add `test/transfer-tune.electron.cjs`) so
  one hidden run with the real mouse, on the packaged build, does: switch to Tune; choose T; select
  every part by its result handle; move every slider of one arm, one leg, Hips, Chest and Head;
  Bend on an arm and a leg; a Whole movement drag and a This moment drag; Clear fixes; take the
  Grunt's right arm from `Attack - 1`, then Use own motion; every Feel row on and off; THUNK here,
  Flinch here, move and delete a hit; Ctrl+Z / Ctrl+Y; Reset part; Save; the editor's Undo; switch
  to Retarget and Transplant and back. Zero page errors, zero crashes. Both views' camera
  quaternion and distance are compared before and after each control (none may change them).
  Also drag the empty view once and check the camera turned.
- Suites: `pnpm run test:source` failures must be name-for-name the failures of the same command on
  the starting commit (run it there once and keep both lists in the report folder). `pnpm test`
  passes.
- Package to `D:\Claude\MDLxL\TestBuilds\xfer-tune-01` (TEMP/TMP inside the worktree's `out`). Make
  `D:\Claude\MDLxL\TestBuilds\test-models\TEST XFER TUNE 01.mdx`: a byte copy of the Footman with
  its `Footman.blp` beside it as the model expects. Add `Open XFER Tune Test.cmd` in the build
  folder that runs `MDLxL.exe "<that file>"`. Run the click-through hidden against that build. Do
  not open it on screen.
- Report `D:\Codex\xfer-tune\report.md`: per item the commit, what was built, how each test was seen
  to fail first, anything stopped and why with the measured numbers; the suite numbers; the Stage C
  timings; the pictures `qa\tune-window.png` (Footman `Attack - 1`, right arm Raise 45, Feel closed)
  and `qa\tune-feel.png` (Feel open, Weight and Follow-through on).

## Commits

One commit per item, in order, each with its tests, message `XFER Tune, item <n>: <what>`. An item
that had to stop gets no commit, only its report entry.

## Hand back

To Claude Code, with the branch name, the last commit and the report path. No merge, no release,
nothing online. Claude Code then polishes, builds the owner's test build and removes the Feel rows
the owner bins.

## Paste-ready prompt

```text
Codex: XFER Tune, round 2. Work order: docs/agent-tasks/xfer-tune.md on the local branch
claude/xfer-tune (D:/Claude/MDLxL/.claude/worktrees/xfer-tune). Continue in your worktree
D:/Codex/xfer-tune on codex/xfer-tune: move the round-1 report.md and qa/* into qa/round1/, then
git merge --ff-only claude/xfer-tune.

Read the work order in full, starting with "What changed after round 1", then AGENTS.md,
docs/TESTING-RULES.md, docs/ARCHITECTURE.md and docs/TRANSFER.md. Build items 1 to 9 in order, one
commit each, exactly as written. The design is decided; do not substitute your own, and add no
controls, text or options it does not list. If part of an item cannot be built as written, stop
that part, write why in the report with the measured numbers, and build the rest; an item is not
stopped only because an earlier one stopped.

Rules: everything on D:, every Electron run hidden through scripts/hidden-run.ps1 (at most 2
workers), never a window on screen (run scripts with node or pnpm, never by file association),
Corepack networking off, no paid AI or API calls, never modify D:/Claude/MDLxL-TestModels,
Retarget and Transplant behave exactly as before. The only existing test you may edit is the
mode-switch assertion named in item 5, exactly as written there. Nothing online.

Done means: items 1 to 9 committed (or the stopped parts reported), every item's tests seen to fail
before and pass after, pnpm test green, pnpm run test:source with no failing name that does not also
fail on the starting commit, the hidden real-mouse click-through of item 9 passing on the packaged
build in D:/Claude/MDLxL/TestBuilds/xfer-tune-01 (test model TEST XFER TUNE 01.mdx) with zero page
errors and no camera change, and D:/Codex/xfer-tune/report.md with qa/tune-window.png and
qa/tune-feel.png, plus the measured numbers items 2, 4 and 6 ask you to report.

Hand back to Claude Code with the branch, the last commit and the report path.
No merge, no release, nothing online.
```
