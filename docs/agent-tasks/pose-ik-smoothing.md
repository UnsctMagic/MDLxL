# POSE IK smoothing and bone-editing handoff

Status: completed. Merged in PR #718 (owner 4 Dec 2026: "kewl merge") from `claude/pose-ik-smoothing`, continued from Astra's `codex/pose-ik-smoothing` at `b8e27b38`. The owner had the test build `pose-ik-smoothing-01` with `TEST POSE 01.mdx`. Not checked in Warcraft III itself. Open for later, only with the owner's yes: sampled-paste curve handles, “Hold foot over range”.

| Revision | Git object |
| --- | --- |
| Requested main base | `262388b1a9bd87e3e955f637e509b53c40736cb9` |
| Final implementation and source tests | `d1b39bfb94a02cb961404c6d384a1a11501c6f8e` |
| Handoff | The following commit adds this note and its README row. Resolve its full ID with `git log -1 --format=%H --diff-filter=A -- docs/agent-tasks/pose-ik-smoothing.md`. |

## Changes

1. The Movement guide now describes Restrict as on at first enable. Turning it off lets a hand or foot lead its connected torso.
2. A body or ancestor edit finds each compensated limb’s closest earlier and later native transform keys in the active sequence. The solver takes the union for each actual driver channel. The writer samples each missing key from the original driver track, before writing the edited value. Existing keys at bracket times retain their values and tangents. Global controllers are excluded. The existing lock and shared-timestamp checks cover the complete write, so refusal leaves the model intact. Preview and commit use the same change list, and one Undo restores all keys from the gesture.
3. The first POSE enable in a model session selects Move. Later enables keep the current tool, including one chosen during ordinary bone editing.
4. Disabling POSE with a limb or bend handle selected hands its real end bone to Movement. For example, exiting from a knee selects the foot. The selection handoff omits a selection-history entry.
5. The timeline menu’s Copy reads the highlighted stored keys for a virtual handle when Highlight KF is on. Delete keeps its existing real-selection scope. Stored-key Paste keeps its existing destination selection.
6. Ctrl+C samples eligible translation, rotation and scaling channels on the selected limb, independent of the current transform tool or Highlight KF. A bend copies the same chain as its endpoint. For a body or torso grip, the scope is its own bone and driving joints. With no virtual handle, including a raw bone marker, Ctrl+C takes the whole pose. The explicit timeline Copy Pose command still takes the whole pose. Sampled Paste writes the copied channel identities and respects transform locks.

The solver and atomic writer changes are in [pose-ik.js](../../src/pose-ik.js) and [movement.js](../../src/movement.js). [PoseControls.jsx](../../app/PoseControls.jsx) handles entry and exit. [App.jsx](../../app/App.jsx) dispatches Ctrl+C and applies the selection handoff. [KeyframeTimeline.jsx](../../app/KeyframeTimeline.jsx) owns the stored-key and sampled-pose clipboard scopes. The updated [Movement guide](../POSE_IK.md) gives the animator-facing steps.

## Footman proof

The regression loads `testModel('pose/Footman.mdx')`, pins feet 29 and 32 in Stand - 1 (sequence 0), and lowers body 26 by four units at 500 ms. It compares each foot’s world-space position against the unedited animation at 5 ms intervals from 167 through 1667 ms inclusive, plus 500 and 900 ms. That gives 303 sample times per foot.

| Foot | Original peak drift | Final peak drift | Final maximum strictly outside 467–900 ms |
| --- | ---: | ---: | ---: |
| 29 | 3.603604 at 467 ms | 0.193538 at 482 ms | 0 |
| 32 | 3.603604 at 467 ms | 0.170888 at 482 ms | 0 |

Body Translation has keys at 167, 467, 500, 900 and 1667 ms in this clip. The added keys at 467 and 900 ms match the adjacent authored limb poses. The check also undoes the gesture once and compares the complete model with the original. The 0.2-unit threshold applies to this fixture and gesture. MDX still interpolates between native keys.

## Verification

The new tests ran against the old production paths before the corresponding fixes. The two solver tests failed on drift and missing per-limb bracket times. The four UI tests failed on forced Move, empty end-bone selection, disabled stored-key Copy, and a sampled clipboard that included an unrelated bone.

At the final implementation revision, the worker ran the owner’s source command.

```text
node --test test/pose-ik.test.js test/classic-keyframes.test.js test/ui-primitives.test.js
```

87 tests passed, with zero failures and zero skips. The per-limb fixture also covers a pre-existing driver key, nonconstant original values, global limb keys, a second clip, and atomic refusal for a protected channel or a new bracket time shared with another clip. The UI tests invoke the real component controls and timeline commands in the source hook harness.

## Claude’s packaged click check

In Movement, start with Rotate, enable POSE, and confirm the first tool is Move. Select a foot, then its knee, switch to Rotate and disable POSE. Check that the normal bone editor selects the foot and retains Rotate when you re-enable POSE. Watch the camera framing throughout.

On a frame with a stored key, select a virtual limb handle with Highlight KF on. Open the reel menu and check Copy and Delete. With only the virtual limb selected, Copy should take its visible keyed tracks and Delete should be unavailable. At an in-between frame, use the actual Ctrl+C and Ctrl+V shortcuts, then inspect the pasted bones. Repeat with no handle selected and with the explicit Copy Pose command to check whole-pose behavior.

The packaged click check belongs to Claude. This handoff contains source and unit-test evidence only.

## Claude’s follow-up (4 December 2026)

- **Paste for a virtual handle.** Copy from a selected hand or foot worked, but stored-key Paste only used the real selected bones, which a POSE handle leaves empty. Paste now uses the same highlighted tracks as Copy. Copy’s track list is de-duplicated again. Test: `stored keys copied from a virtual handle paste back while it stays selected` in `test/ui-primitives.test.js` (fails without the fix).
- **Shared bracket replaces the per-limb union.** In the app every recognised limb compensates, including the arms. The union put a key on the driver at an arm’s key time (Footman Stand - 1: 833 ms) before the legs’ next key (900 ms), so the feet slid more than on main (0.807 against 0.573). The bracket is now the nearest earlier and later stored key among all channels the gesture writes, and every written channel is keyed there with its original motion. Sweep over 107 body edits on the nine `MDLxL-TestModels/pose` models (three directions, up to four Stand/Walk/Attack clips each): total foot drift main 250.5, Astra 291.1, now 108.9; hands 313.5 / 319.5 / 122.1. Worse than main on 6 foot and 8 hand cases (largest: CentaurKhan Stand - 2 sideways, 1.15 → 2.08). Where a changed bone is keyed densely, the edit now lasts only to its neighbouring keys (Knight Stand -3 and CentaurKhan Stand - 3: 160 ms instead of the whole clip on main, where an unkeyed body moved across the clip). Probe scripts: `out/pose-click/drift-sweep.mjs`, `drift-probe.mjs` in the worktree.
- **Tests.** The union test became `a body edit keys the driver and every compensating limb at one shared bracket from the original motion`. Added `Footman body drag with arms and legs compensating, as in the app, keeps the feet no worse than before the bracket`. Both fail on Astra’s version. `test/pose-copy-body.electron.cjs` now clears the picked handle before Ctrl+C.
- **Checks run.** `node --test test/pose-ik.test.js test/classic-keyframes.test.js test/ui-primitives.test.js`: 89 pass. Packaged build, hidden: a one-off click check (`out/pose-click/check.cjs`) of first enable, POSE off/on, menu Copy/Delete/Paste on a virtual foot, Ctrl+C/V with and without a handle, a real body drag (bracket keys 500 and 833 ms, peak foot drift 0.75 against 1.13 with the union), Alt+mouse orbit, no errors, window hidden. `pose-copy-body.electron.cjs` and `pose-ik.electron.cjs` pass.
- **Not done.** The sampled-paste curve-handle change and “Hold foot over range” wait for the owner.
