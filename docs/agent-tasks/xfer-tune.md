# XFER Tune: Codex work order (round 1)

Status: work order written, not started. Design: Claude Code. Build: Codex ("Astra"). Polish and
review: Claude Code. Updated: 5 Dec 2026.

Everything below is decided. Build it as written, not an alternative. If an item cannot be built
as written, stop **that item**, write why in the report with the numbers you measured, and go on
with the next item. Do not fill a gap with your own design. Do not add controls, text, panels or
options that are not listed here.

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
  Everything on D:. `pnpm install --frozen-lockfile --prefer-offline`; never junction
  `node_modules`. Copy the FFmpeg `*.exe` and `*.dll` from `D:\Claude\MDLxL\electron\ffmpeg` into
  the worktree's `electron\ffmpeg` (untracked, never committed).
- Never open a window on the owner's screen. Every Electron run goes through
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
   intervals, flags, rarity, move speed) are byte-identical. Retarget and Transplant behave exactly
   as before: their existing tests pass unchanged and no existing test is edited to pass.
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
- Settings that remain: `ease`, `overlap`, `settle`, `weight`, `heavy`, `loose`, `steps`,
  `anticipation`, `exaggerate`, `life`, `thunk`, `flinch`, `thunks`, `flinches`, `poses` (fixed
  50), `feet` (true), `grip` (true), `heavyIds`, `looseIds`, `tolerance`. No sound fields.
- Tests: port every non-death test of the three old test files (the list is in the old files;
  drop "collapse drops a standing figure", "collapse below Full sags", "Auto picks a death type",
  "death types pose with feet planted", "each foot stays on its own spot", "a fall with little
  time skips the posing", and the "Collapse Full retains baseline" part). Add one test: the module
  exports nothing whose name contains `death`, `collapse` or `fall` (case-insensitive).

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
- **Bend.** Inner joints of a limb are `part.joints` without the first and without `part.marker`
  (an arm `[shoulder, elbow, hand]` has one: the elbow). For inner joint `j` at the rig's reference
  frame: `u` = direction from the joint before `j` to `j`, `v` = direction from `j` to the joint
  after it, hinge = `normalize(u × v)` expressed in `j`'s local space. If the angle between `u` and
  `v` is under 5°, the hinge is the part's raise axis (the `raiseAxis` of `partOffset`) in `j`'s
  local space. New local rotation of `j` = `q(t) · axisAngle(hinge, bend[i])`. Positive Bend folds
  the joint further (the angle between `u` and `v` grows); test it. Bend works on donor parts too.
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
- Footman `Attack - 1`, right arm Raise 30: at every sample, the hand's position relative to the
  shoulder, taken back through the anchor's movement at that sample (`frameB⁻¹`), equals the
  original's taken back the same way and turned by the `partOffset` rotation (difference < 1e-4 of
  the arm length); every joint outside the arm is unchanged.
- Motion 0 on the right arm: every arm joint's local rotation is the same at every sample (within
  1e-4 rad). Motion 2: each joint's angle from its mean is twice the original (within 1e-3 rad).
- Bend +30 on the right elbow: the elbow angle grows by 30° at every sample (within 0.5°);
  shoulder unchanged; hand follows.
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
  element by element); adding Bend +20 changes only that arm's inner joint and the joints below it.

### Item 4: Save writes into T

`applyTune(model, sequenceIndex, built)` in `src/anim-tune.js`:
- For each driven joint and property, write keys into T's interval with the same reduction as
  `transferNodeTracks` (`reduceDense`, the track's own `LineType`, its tolerances), keeping every
  key outside the interval as it is. A joint with no track yet gets one of `LineType` 1 with a
  key at each end of the other animations' intervals that holds its static value, exactly as
  `transferNodeTracks` does for a new sequence.
- Do not call `createSequence`, `deleteSequence` or `copyBodyAnimation`. The sequence keeps its
  index, name, interval and every field. Recompute its extents only if the model already stores
  extents for it (the `'ifPresent'` rule `applyTransfer` uses).
- Tests: Footman `Attack - 1` with Raise 30 on the right arm, saved: rule 9 holds (compare the
  model's MDX bytes before and after with the interval keys of driven joints masked); the saved
  animation sampled every 33 ms matches the built samples within the writer's own tolerances; one
  `doc.apply` Undo returns the model's MDX bytes exactly.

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

### Item 6: dragging the hand or foot in Tune

- Retarget's aim drag works on any selected limb in Tune (`aimable` true for every limb part, not
  only taken ones), with **Whole movement** / **This moment** / **Clear fixes** as in Retarget.
- Whole movement: first, if the goal's distance from the limb's top joint differs from the hand's
  current distance by more than 2% of the limb's length, the first inner joint's `bend` changes so
  the reach matches (two-bone rule with the reference-frame bone lengths of the joints before and
  after it; clamped to −90..90). Then `transferAim` solves Raise / Turn / Roll as today, using the
  new bend. This moment: as Retarget (a fix; no bend change).
- `transferAim` must be called with a build that includes the Stage B edits (pass the tune state
  through `evaluateMoment`'s build or wrap it; do not change Retarget's results).
- Tests: Footman right arm, Whole movement drag to a point reachable without bending: the hand at
  that moment lands where Retarget's aim test demands. Drag to a point 20% nearer the shoulder:
  `Elbow` becomes positive and the hand's distance to the shoulder at that moment matches the goal
  distance within 2% of the arm length.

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
Codex: XFER Tune, round 1. Work order: docs/agent-tasks/xfer-tune.md on the local branch
claude/xfer-tune (D:/Claude/MDLxL/.claude/worktrees/xfer-tune). Make your worktree
D:/Codex/xfer-tune on a new branch codex/xfer-tune cut from claude/xfer-tune.

Read the work order in full, then AGENTS.md, docs/TESTING-RULES.md, docs/ARCHITECTURE.md and
docs/TRANSFER.md. Build items 1 to 9 in order, one commit each, exactly as written. The design is
decided; do not substitute your own, and add no controls, text or options it does not list. If an
item cannot be built as written, stop that item, write why in the report with the measured
numbers, and continue with the next.

Rules: everything on D:, every Electron run hidden through scripts/hidden-run.ps1 (at most 2
workers), never a window on screen, no paid AI or API calls, never modify
D:/Claude/MDLxL-TestModels, Retarget and Transplant behave exactly as before (no existing test
edited to pass), nothing online.

Done means: items 1 to 9 committed (or reported as stopped), every item's tests seen to fail before
and pass after, pnpm test green, pnpm run test:source with no failing name that does not also fail
on the starting commit, the hidden real-mouse click-through of item 9 passing on the packaged build
in D:/Claude/MDLxL/TestBuilds/xfer-tune-01 (test model TEST XFER TUNE 01.mdx) with zero page errors
and no camera change, and D:/Codex/xfer-tune/report.md with qa/tune-window.png and qa/tune-feel.png.

Hand back to Claude Code with the branch, the last commit and the report path.
No merge, no release, nothing online.
```
