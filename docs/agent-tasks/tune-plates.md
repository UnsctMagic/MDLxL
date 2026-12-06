# XFER Tune: plates

Status: completed — merged (owner said "merge", 6 Dec 2026; branch `claude/tune-plates`); also put into the owner's desktop copy on the owner's order the same day
Owner / consolidator: Claude Code
Updated: 6 Dec 2026

## Goal and completion criteria

- Owner, 6 Dec 2026: armour pieces "over a limb (arm or leg) and they are RIGID" (shoulder plates,
  skirt plates; "often used to cover bad connections") are reachable in Tune "by double clicking
  them and also a small handle (e.g a small dot or something like elbow)", with "the same control as
  tune offers handles" that "adjusts existing elements" and adds nothing. The owner chose option A: shoulder
  plates, hip plates and skirt flaps as Tune parts, plus the hips fix.
- Out of scope: plates glued to the arm bone itself (chaos knights: no bone of their own; moving them
  apart would mean creating a bone, which needs the owner's explicit order).

## Revision and local state

- Branch / checkout: `claude/tune-plates` in `.claude/worktrees/tune-plates`, from `main` 64e5244c.
- Test build: `TestBuilds\tune-plates-01`, model `TestBuilds\test-models\TEST TUNE PLATES 01.mdx`,
  launcher `TestBuilds\_START HERE\TEST - TUNE PLATES 01.cmd`.
- Fixture: `D:\Claude\MDLxL-TestModels\tune-plates\TheNorthener08.mdx` (added; README line).

## Relevant owners

- `src/tune-plates.js`: `tunePlates`, `withTunePlates`, `tuneRig` (the plate rule and keys).
- `src/anim-transfer.js` `readRig`: hips leave out a solid piece (`solidPiece`).
- `src/anim-tune.js`: reads `tuneRig`; plates apply after limbs; Sync spread ignores plate keys.
- `app/Transfer.jsx`: `rigB` gains plates in Tune only; list rows, dot drag (`aimable`), controls.
- `src/transfer-window.js` `takenPoseConfig` (`dots`), `app/pose-overlay.js` (draws a dot).

## Findings and decisions

- Rule (structural, never names): a bone of the body, no part's joint, no skinned bone below it; at
  least 3 points and half its skin on it alone; rotation keyed (not global); hangs from a hips,
  chest or arm/leg joint (directly or through bare helpers; not the head, a hand or foot, a tail or
  a wing); its middle within a limb's length of that arm's or leg's top, or it hangs from that limb.
- Keys `<limb>.plate<n>`; a plate and its mirror image (compared at rest) share `n`, so
  `otherSideKey` and Copy to the other side work unchanged.
- The plate's end point is the middle of its solid skin; its dot sits there and a drag aims it.
- Found on: Northener (2 shoulder guards, 2 hip plates, 5 skirt pieces), Slaanesh dual warrior
  (Pauldron_L/R, and Bone_ArmVolume_L/R: solid pieces on the upper arm), Nurgle 02 (Bone_Shoulder_L/R),
  Graveguard 03 (shoulders, a forearm shield, Bone_HipL). Chaos knights: none.
- Hips fix: old code read Northener HipPlate_R/L and both Graveguards' Bone_HipR/L as hips joints.
  Library check (1318 models x 3 readings, old vs new `transferRig` parts): only those 3 models change.

## Changes and verification

- Source: `node --test test/tune-plates.test.js` 7/7 (fails on 64e5244c: no `tune-plates.js`; old hips
  `Pelvis > HipPlate_R > HipPlate_L`). Tune, window and Transfer suites 87 + 82 pass.
- Packaged, hidden, real mouse: `test/tune-plates.electron.cjs` 14 steps, 0 errors (rows under limbs,
  double-click with Handles off, dot drag Whole movement and This moment, Clear fixes, Copy to the
  other side, Motion, Sync, Reset part, hip plate row, Save changes only ShoulderGuard_L, Ctrl+Z).
  Fails on a 64e5244c package at "plates are listed".

## Blockers and next action

- None. On completion: merged; `TestBuilds\tune-plates-01` can go once the owner is done with it.
