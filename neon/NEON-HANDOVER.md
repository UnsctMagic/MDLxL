# Local pull request: XFER Tune Swing, handed to Neon

- Branch: `neon/tune-swing` in `D:\Claude\MDLxL\.claude\worktrees\neon-tune-swing` (your own copy; the
  owner's other work is untouched). Base: `main`. Started from `claude/tune-swing` at `95188f2f`.
- The whole change: `git log main..neon/tune-swing` and `git diff main...neon/tune-swing`
  (`neon/branch-changes.patch` is the same diff saved as a file, without the `neon/` folder).
- **Nothing goes online.** Do not push, open a GitHub PR, tag or post anything. Commit on this branch only.
  The owner says "merge" when it goes online, and Claude does that step.

## Round 2 (9 Dec): your build 12 was kept; build 13 is the new start

The owner tested your build 12 and kept it: your engine (`2023253d`) is now the base on the owner's branch too.
Claude added one fix on top (`74cd4cc8`, the same code as the owner's build 13). This branch now holds exactly
that code; the files below `neon/` are only for you.

What the review measured (20-run sweep, `node neon/swing-lab/sweep2.mjs`; median/worst; build 11 -> your 12):
- Much straighter chains (spin, link to link 26-38° -> 7-11°), calmer (Attack - 3 biggest turn per 1/30 s
  98 -> 67, head marked 96 -> 43), spin speed close to your script's (fastest 108 -> 86; script about 78), balls
  never closer than 25.
- One regression, fixed in build 13: Attack - 3 with `Flail_Base` unmarked jerked in the last moment (lurch
  16/16 -> 19/30). The hand swings hard at the very end, the guided balls were still ~25 units off the bones' own
  last pose at the last sample, and the last frame closed it at once.

Build 13's fix (`landOn()` inside `simulate()`, Keep my pose only): the turn each link and ball still has left at
the end is spread over the guided part (from `GUIDE_FROM`, smoothstep). Each link turns with the link above and
adds only its own remainder; balls that come too close turn their whole chain from its top (a ball-only push,
like the final clearance step in `applySwing`, kinked a ball 81° off its link). Shifting positions instead of
turning, and a fixed 160-400 ms window, were tried and dropped.

Build 13 numbers (your 12 -> 13): unmarked head, Attack - 3 lurch 19/30 -> 17/19, bend 39/40 -> 37/39, closest
25/25; head marked lurch 10/12 -> 8/10; the spin is unchanged (loops are not touched). Tune and Swing tests: 52
pass, 1 todo (the Weight-step question below).

Where it still differs from your flail (to improve, if you can, for any model):
- Spin chains: 7-11° link to link here, 2-4° in your `BazokaGuy_Improved_v2.mdx`.
- Spin speed: 86 with the head unmarked (yours about 78), 60 with it marked.
- The landing still has to whip the balls onto the pose when the hand swings hard at the end; better physics that
  arrives there by itself would beat the spreading in `landOn()`.

Rules for this round:
- No column of `sweep2.mjs` may get worse than build 13 in either head setting, and the last-moments lurch must
  stay at or below 19 worst. `node neon/swing-lab/land.mjs "" nohead` prints the last 14 frames per Weight
  (ball travel per 1/30 s; closest balls in brackets, flail head travel in brackets after).
- Do not decide these for the owner (both are waiting on him): whether one Weight step may send bumping balls on
  another path (test 12, todo), and whether "Mark its chain" should also mark `Flail_Base`.
- Run `node --test test/anim-tune*.test.js test/tune-*.test.js` before you hand back.

## What the owner wants from you

The owner ran your flail physics script on `BazokaGuy` and found it far better than this feature: "it looks like
real physics". He wants you to look over the whole Swing system and rework it to that quality, **as a general
tool for any model**, not a script for one flail. Any marked ball or chain, on any unit, in any animation, has to
swing like your flail did.

## What Tune Swing is (what the owner sees)

MDLxL is a Warcraft III model editor (Electron + React, JavaScript). In XFER (Transfer window) -> Tune -> Swing,
the owner clicks a bone's dot in the preview and marks it **Ball** or **Chain**. "Mark its chain" marks every
link above a ball, up to where the chain branches. Marked bones then swing with the animation, and Save writes
the swing into the model's keys.

Controls (keep their names and meaning; every slider has a small - and +):
- Swing (0-200 %): how far the result moves from the animated pose.
- Ball: Weight (in chain-link weights, half steps), Size, Overlap, Bounce. Chain: Slack.
- Keep my pose (on by default, play-once animations): starts on the bones' own first pose and ends on their own
  last pose.
- Stiff chain (on by default): the swing follows the chain as modelled (no keys of its own), carried by the hand.
  Owner's words: "the pose it was before was the UNANIMATED pose ... if I use that the path is correct".
- Loops (Stand, Walk, the spin): the end must run on into the start.

## Where the code is

- `src/tune-swing.js`: the whole engine. Start with `applySwing()` (entry), `referenceSticks()` (the pose the
  swing follows), `simulate()` (the physics), `bodyOf()` (body capsules and floor), `SWING_DEFAULTS`.
- `src/anim-tune.js` line ~300: `buildTune()` calls `applySwing(model, tune.swing, { samples, frames, times, looping, rig })`
  last, after every other Tune edit. `frames[k]` is a Map `boneId -> { t, r, s }` (local translation, rotation
  quaternion, scale) per sample; `applySwing` replaces the local rotations of the marked bones. Only rotations:
  bones never stretch or move.
- `tune.swing` = `{ amount, keepPose, stiff, bones: { [boneId]: { kind: 'ball' | 'chain', weight, size, overlap, bounce, slack } } }`.
- `app/Transfer.jsx` around lines 800-850 and 1316: the Swing panel. Change it only if the owner asks.
- Tests: `test/tune-swing.test.js` (engine, real models), `test/tune-swing.electron.cjs` (clicks through the
  packaged app, hidden).
- History and every measurement so far: `docs/agent-tasks/tune-swing.md`.
- Project rules for every agent: `AGENTS.md` (repo root). The product rules there apply to you too.

## Test models (all in `D:\Claude\MDLxL-TestModels\tune-swing\`, read them, never move or delete them)

- `BazokaGuy_Attack3.mdx`: **the owner's test model.** Attack - 3 has an unanimated flail (only start/end
  pose keys). This is what the owner opens to judge Swing.
- `BazokaGuy20.mdx`: same unit; Attack Walk Stand Spin with an unanimated flail.
- `BazokaGuy_NeonBase.mdx`: what your script started from (its flail was already swung by this feature).
- `BazokaGuy_Improved.mdx` and `BazokaGuy_Improved_v2.mdx`: your two results (v2 redid only the spin). These are
  the target look.
- `BazokaGuy22_v1_solver.mdx`, `BazokaGuy22_v2_reference.mdx`: the owner's BAD examples (balls through each
  other, wild jumps). Never look like these.

Flail rig: `Weapon > Flail_Base > Flail_ChainN_1 > Flail_ChainN_2 > Flail_BallN` (N = 1..3).

## What we measured between your result and ours (see the task note for detail)

- Your links and balls never turn about themselves (0-2° per 1/30 s); build 10 turned up to 147°. Fixed in build 11.
- Your flail head (`Flail_Base`) always turns toward the balls' pull. Here it turns only if the owner marks it, and
  "Mark its chain" stops below it, so by default it stays fixed to the weapon.
- Your chains stay nearly straight (2-13° from link to link). A one-to-one JS port of your script
  (`neon/swing-lab/port.mjs`) run on the unsmoothed arm bends 24°, so your straight look comes largely from the
  smoothed arm. Making links stiff here added energy and made the flail whip harder; it was dropped.
- Your script also smoothed the arm (hand jolt in Attack - 3: 71 -> 35). The owner decided: **Swing does not
  change the body animation** unless he asks for it. A "weighted arm" option was offered (off by default) and
  is not decided.
- Open owner question: with three balls bumping, a one-step Weight change sends the balls on different paths
  (the test for it is marked todo).
- Your script used different settings for the spin than for Attack - 3. Here one set of settings must serve every
  animation and model.

## Tools (`neon/swing-lab/`, run from the repo root with `node`)

- `sweep2.mjs`: 20 runs (Weight 11-15, head marked or not, both animations) on the base model. Prints
  median/worst of: biggest flail bone turn per 1/30 s, frames over 90°, worst link bend, closest balls, top speed,
  Attack - 3 end lurch. A three-ball swing is chaotic: judge by these sweeps, not by single runs.
- `ours.mjs <model.mdx> [out.mdx] [nohead]`: swings Attack - 3 and the spin with default marks, prints speed,
  closest and distance to your v2, and saves the result.
- `bends.mjs`, `flips.mjs`, `close.mjs <model.mdx>`: chain bends and twist, per-bone turns, and per-frame
  closest/fastest balls of any saved model (works on your results too).
- `port.mjs '{"file":"<model.mdx>","seq":"Attack - 3"}'`: the one-to-one JS port of your script, for comparing.

## How to build and check

- Node 22.12+ and pnpm. `node --test test/tune-swing.test.js` (takes several minutes; real models).
  Other Tune tests: `node --test test/anim-tune*.test.js test/tune-*.test.js`.
- `pnpm run build` builds `dist/`; `node scripts/package.mjs --out D:\Claude\MDLxL\TestBuilds\tune-swing-NN`
  packages a test build. Set `TEMP`/`TMP` to a folder on D: while packaging.
- Never open windows on the owner's screen: run the app or Electron tests only through
  `powershell -File scripts\hidden-run.ps1 -Command '...'`, at most 2-3 at once.
- A test build for the owner opens a model named `TEST FLAIL NN.mdx` (a copy of `BazokaGuy_Attack3.mdx`) in
  `D:\Claude\MDLxL\TestBuilds\test-models\`, with a launcher in `D:\Claude\MDLxL\TestBuilds\_START HERE\`.
  Before he gets it, run `test/tune-swing.electron.cjs` hidden against it (set `MDLXL_TEST_EXE` to the build's
  `MDLxL.exe`); zero errors.
- Keep everything on the D: drive. The owner is not a programmer: report to him in plain words, with what
  changed, what you checked, and file:/// links.
