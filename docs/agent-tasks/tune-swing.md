# Tune Swing: Ball and Chain bones (owner, 8 Dec 2026)

**PAUSED by the owner, 13 Dec 2026. Do not merge and do not ship** either flail engine (the older one on
`claude/tune-swing`, and the newer one, build 15, on `neon/tune-swing`). Leave both out of every release
until the owner names them. `neon/tune-swing` is online as a backup only, with no pull request; its history
also holds the older engine (`74cd4cc8`).

To resume: review notes, plan and build 15 results are in `neon/flail-lab/notes/` (start with
`opus-build.md`); the side-by-side page is made by `neon/flail-lab/side-by-side/`. Waiting on the owner:
his look at the side-by-side page, above all BazokaGuy20's Spin, the one BazokaGuy result that changed.
Known gap: after saving a swing and reopening the model, that clip counts as keyed and swings as build 14.
Test models stay on his PC in `MDLxL-TestModels/tune-swing` and are not in this backup.

Owner's request: in XFER **Tune**, select bones and mark them **Ball** (weight, size, overlap with other
balls, bounce/clank) or **Chain** (slack), so a flail, cape or skirt reacts to the hand-made body motion
instead of being keyed by hand; one **Swing** slider scales the whole result. Owner chose option 2:
flail plus cape and back skirt as chains; no collision with the body or shield (that was option 3).

Owner's quality rule (8 Dec, after two free-physics examples `BazokaGuy22_v1_solver.mdx` and
`BazokaGuy22_v2_reference.mdx`, both only changing "Attack Walk Stand Spin"): "too uncontrollable and
wild, the resulting animation is unappealing and wont look good ingame - it will look like a mess".
Approved answer: **controlled follow, not free physics**. In those files the ball pivots came within 2.6
units (balls ~26 across) and balls jumped up to 112 units per 1/30 s (the hand-made spin never moves a
ball more than 54-63).

## Test model

`C:\Users\PC\Downloads\BazokaGuy20.mdx` (owner's PC only; not online). Flail: `Flail_Base` (on
`Weapon`, on `Hand_R`) → three chains `Flail_ChainN_1` → `Flail_ChainN_2` → `Flail_BallN`; all
rotation-only. Cape `Cape_1..4` (on Torso), skirt `BackSkirt_1..3` (on Pelvis). Ball pivot sits at the top
of the ball, ball centre ~14 below, mean radius 13.2; chain links ~20 long.

## State (local branch `claude/tune-swing`)

- Done: `src/tune-swing.js` engine (controlled follow); `buildTune` calls `applySwing` last
  (`src/anim-tune.js`); `tuneHasEdits` counts swing marks (`src/tune-window.js`). Data lives per animation
  in `tune.swing = { amount, bones: { [boneId]: { kind: 'ball'|'chain', weight, size, overlap, bounce | slack } } }`.
- Check script: `node scripts/tune-swing/check.mjs <model.mdx>` (marks the flail, cape and skirt; prints
  closest balls, loop seam, biggest step vs hand-made); `scripts/tune-swing/compare.mjs a.mdx b.mdx ...`
  measures flail motion per animation in finished files.
- Latest numbers on BazokaGuy20 (slack 0.8 flail, 0.6 cape/skirt): spin biggest ball step 76 (hand-made
  63, bad files 112), closest ball centres 23.7 (reach 23.8 with 10% overlap; bad files pass through),
  loops close exactly. Attack - 1 biggest step 54 (hand-made 92).
- Done: TUNE controls in `app/Transfer.jsx`: a **Swing** row at the end of Tune's parts list, marked
  bones listed under it; while Swing or a swing bone is chosen, double-clicking the model picks the bone
  under the mouse (`deepestBone` of `partBones` filtered by `canSwing`; key `swing:<id>`); None / Ball /
  Chain buttons; Ball: Weight 1-20, Size 25-300 %, Overlap 0-100 %, Bounce 0-100 %; Chain: Slack 0-100 %;
  Swing row: Swing 0-200 %. Marks carry to the next animation chosen in Tune. A tail part (BazokaGuy's
  back skirt reads as one) can be marked.
- Save keeps the marks (owner, 8 Dec: after Save the marks vanished, so the settings looked lost and
  Save stayed grey). Save bakes the swing and leaves `tunes[seq] = { swing }`; `swingBases[seq]` holds
  each swung bone's Rotation/Translation from before the animation's first Save (`swingBase`). Builds
  then run on `swingBaseModel(model, base)` with `keep` (those bones always written), so a change
  after Save replaces the swing instead of stacking it, and unmarking all puts the made keys back.
  `savedSwing` (tune + `swingKeysPrint`) greys Save and silences the close warning until something
  changes; an editor Undo of the Save makes it saveable again. Other Tune edits still leave the tune on
  Save, as before. Limits: the base lives in the open window only; a model saved with swing and opened
  again has no base, so marking those bones again swings the saved swing.
- Tests: `test/tune-swing.test.js` (spin measured as played every 1/30 s: balls never closer than their
  sizes less Overlap, no ball faster than 1.35x the hand-made spin, the owner's bad example fails the same
  checks; loops close; Swing 0 % writes nothing; only marked bones written; picking rules) and
  `test/tune-swing.electron.cjs` (packaged, hidden: every new control, − and +, camera drag, Save writes
  only the marked bones, Ctrl+Z). Fixtures `tune-swing-bazoka`, `tune-swing-bad` in MDLxL-TestModels/tune-swing.
- Picking (owner, 8 Dec: "I find it impossible to click the bones"): while Swing is chosen the result
  view shows only a dot per bone that can swing (`swingDots`: middle of its own skin, else its pivot),
  clicked like plate dots; double-click still works. On a Ball, **Mark its chain** marks the links it
  hangs from up to where the chain splits (`chainAbove`).
- Defaults (owner, 8 Dec: "the results I got with that model are pretty good - so default settings should
  aim for results like this"): fitted to the owner's saved spin (`D:\Claude\MDLxL\TestBuilds\saved\BazokaGuy20
  SWING.mdx`, written from build 01's recovery backup). The owner's per-bone settings reproduce it to 3.7° mean:
  Swing ~175 %, balls weight 18-20, top links slack 30-45 %, links holding a ball 75-85 %, small or deep-
  overlapping balls. One default set can't copy per-chain choices; the chosen one gets 9.4° (old defaults
  28°): `SWING_DEFAULTS` amount 1.75, ball weight 18 / size 75 % / overlap 50 % / bounce 40 %, chain slack
  45 %, and 80 % for the link a ball hangs from directly (`swingHolders`, `swingMark(mark, holder)`). The owner's
  result is calm (balls at most 46 per 1/30 s against the hand-made 80) and lets balls pass through each
  other (3.2 apart), so the defaults test checks calm, and the clash test sets Size 100 % / Overlap 10 %.
- Stacked dots: the three chain tops can sit within a few pixels; clicking the same spot again picks
  the next dot there (the shared Movement selection cycle in `pickPoseHandle`).
- Play-once loops (owner, 8 Dec, Attack - 3: "it creates a non-seamless loop for the chain even though
  the start and end pose are the same"): attacks are NonLooping, so Swing let the chain trail off (ball
  41 units from its start). `applySwing` now treats a play-once animation whose marked bones end where
  they start (`samePose`, 0.1 unit) as a loop and ends on the first frame's swing; others (Death) keep a
  free end. Fixture `tune-swing-attack3` (`BazokaGuy_Attack3.mdx`, owner's model with Attack - 3).
- Keep my pose (owner, 8 Dec: "if i cant get it from a perfect stand ready to a perfect stand ready",
  "Toggle it", then after build 05 changed the swing itself: "now it does 0 animation ... the result
  before WAS GOOD. It has to find a way to animate what it did before FROM the start and to the end"):
  `swing.keepPose`, a checkbox on the Swing row, on unless `false`. The swing is build 04's, unchanged
  (`simulate` untouched; build 05's idle dead zone, carried pose and ball-distance cap were removed). On
  a play-once animation `applySwing` turns each stick from its animated direction toward the swung one
  by `keepShare`: 0 on the first and last frame, eased to 1 over the first and last fifth (`BLEND` 0.2;
  never through the pivot: a straight blend of positions jumped 222 units). Attack - 3: first and last
  keys equal the owner's; 20-80 % identical to build 04; fastest ball 87 per 1/30 s against the owner's
  own 100 (blend 0.25: 84, 0.3: 82). Off: build 04 exactly. Looping animations are not blended.
- Test build: `D:\Claude\MDLxL\TestBuilds\tune-swing-06`, launcher `_START HERE\TEST - TUNE SWING 06.cmd`
  opening `test-models\TEST FLAIL 06.mdx` (the owner's BazokaGuy_Attack3). Click-through passed hidden on
  Attack - 1 (22 steps, zero errors). Marking and saving Attack - 3 there leaves the first and last keys
  equal to the owner's. Waiting for the owner's hand test.

## Stiff chain (owner, 8 Dec, after build 06) — built in build 07

- Owner on build 06: "Still very bad ... before the chains were stiff - so they were straight like the
  pole and animated like that, now they are starting already hanging". Build 04 worked on
  `BazokaGuy_Attack34.mdx` because its flail had no hanging keys: "if I used straight starting points
  (so un-adjusted flail in stand ready) - it works good".
- **The rule (owner's words, keep exactly):** "If you use a SLACKED position to measure - it wont work.
  What happened here was the pose it was before was the UNANIMATED pose of stand ready - before we added
  the weight to the flail, if I use that the path is correct. Therefore the first position - with the
  chains already hanging down - wont read the same as what I did in version 4 with an unanimated chain
  to begin with." Then, with a screenshot of the flail straight out sideways as modelled: "Stiff chain =
  geoset pose actually."
- **The transition (owner's words):** "you have to measure a correct transition as well from whatever the
  first frame is (if its not stiff itself) to the first position in which the chain has whipped backwards
  - so he starts the movement the chain is heavy - then he moves his hand thats when the chain becomes
  "stiff" for measurement - you have to move it into that position to begin the actual animation from
  that, and make the transition smooth."
- Built: `swing.stiff` (checkbox Stiff chain on the Swing row, on unless `false`). `referenceSticks` in
  `src/tune-swing.js`: the swing follows the marked bones with their own rotation keys dropped (geoset
  pose, carried by the body). With Keep my pose on a play-once animation the reference is the bones' own
  pose turned toward the stiff one by a grip per chain: 0 at rest, rising (eased) over one chain length
  of the chain end's travel in the stiff pose, and falling the same way over the last chain length before
  the end. The build 04 `simulate` then swings on that reference (so the chain is dragged from hanging into
  the whip), and Keep my pose pins the first and last pose over `PIN_IN` 8 % / `PIN_OUT` 25 % (Stiff chain
  off keeps `BLEND` 20 % both ways). Unmeasured chain keys (Attack34, own flail ≈ identity) behave as before.
- Measured on Attack - 3 of `BazokaGuy_Attack3.mdx` (31 samples): first and last frame on the owner's
  pose (0); from 10 % to 80 % within 0-19 units of the plain stiff swing (Keep my pose off), 40-80 %
  within 3; fastest ball 79 per 1/30 of the animation against the owner's own 100 (build 06: 87). A
  longer return (time-based) was tried and gave no smoother end; the owner's own animation moves about 70
  in the last step anyway. Attack34's hand animation differs from Attack3's (Flail_Base up to 97 apart),
  so results are not compared across the two files.
- Tests: `Stiff chain: the swing ignores the keys of the chain ...` (keyed + stiff equals unkeyed, differs
  from the hanging keys by more than 30) and `Stiff chain with Keep my pose ...` (own pose at both ends,
  40-70 % within 5 of the stiff swing, no faster than the animation). The Keep my pose test now runs with
  Stiff chain off. Click-through has a Stiff chain step (23 steps).
- Test build: `D:\Claude\MDLxL\TestBuilds\tune-swing-07`, launcher `_START HERE\TEST - TUNE SWING 07.cmd`
  opening `test-models\TEST FLAIL 07.mdx` (the owner's BazokaGuy_Attack3). Click-through passed hidden
  (23 steps, zero errors); marking and saving Attack - 3 there leaves the first and last keys equal to the
  owner's. Waiting for the owner's hand test.

## Smooth Weight (owner, 8 Dec, on build 07) — built in build 08

- Owner, moving Flail_Ball1's Weight 10 to 13 with Size 65 % and Overlap 25 %: "the jumps in weight are
  not good - they jump a lot, theres no fine controls tbh". Owner chose "build both" (soft bumps + finer
  Weight steps).
- Cause, measured on Attack - 3: without bumps one Weight step moved a ball 3-6 units; with balls bumping
  one step moved it up to 99-123 (Bounce 0 too). Two parts: the hard push sent balls that cross round
  each other on a side picked by where they happened to meet, and a link at its bend limit lost half its
  speed at once.
- Built (`simulate` in `src/tune-swing.js`): balls push apart toward the side each has in the pose the
  swing follows (`p.R`, the reference ends), with a smooth floor easing in over `SOFT` 30 % of the
  distance around sizes less Overlap (never closer than that); Bounce adds speed apart while they come
  into that zone, by how fast they met, spread over it. At a bend or reach limit a link only stops turning
  further out. Weight slider steps 0.5 (label shows the half).
- Measured (other balls Size 150-200 %, Overlap 0): one Weight step now moves the balls 5-9 at most; one
  case (12 to 13 at Size 150 %) has a one-frame difference of 55 with mean 4. Attack - 3 Stiff chain with
  Keep my pose: 40-70 % equal to the stiff swing, ends on the owner's pose, fastest 79.
- Test `Swing: one Weight step moves bumping balls a little ...` (owner's ball settings, others Size 200 %,
  Overlap 0; fails on the build 07 engine: "Weight 9 to 10 ... 21.5 halfway"). Click-through checks the
  half step.
- Test build: `D:\Claude\MDLxL\TestBuilds\tune-swing-08`, launcher `_START HERE\TEST - TUNE SWING 08.cmd`
  opening `test-models\TEST FLAIL 08.mdx`. Click-through passed hidden (23 steps, zero errors). Waiting
  for the owner's hand test.

## Handles hide the dots (owner, 8 Dec, on build 08) — built in build 09

- Owner: "Hide handles should hide the dots". With Handles off, the Swing view shows no dots, no picked
  bone and no highlight (`swingPose` in `app/Transfer.jsx`); on shows them again. Click-through step
  `Handles off hides the swing dots; on shows them again` (fails on build 08: 18 dots shown). Build
  `TestBuilds\tune-swing-09`, launcher `TEST - TUNE SWING 09.cmd`, model `TEST FLAIL 09.mdx`; click-through
  passed hidden (24 steps, zero errors).

## Real weight like the owner's physics script (owner, 9 Dec) — built in build 10

- Owner pasted a Python flail script (XPBD chains, swivel yoke, lanes, impulse bumps, body capsules, floor,
  terminal guide, body force coupling): "a much nicer flail animation", then "I dont want to improve this
  one mode, I want to improve the system you made to be of this quality". Body reacting to the pull is left
  out (the body animation is never changed). Its result is `MDLxL-TestModels\tune-swing\BazokaGuy_Improved.mdx`
  (fixture `tune-swing-improved`; the script re-swung only Spin and Attack - 3 and also smoothed the body there).
- `simulate` in `src/tune-swing.js` is now physics for any marked ball or chain: gravity 950, air and friction
  (the script's Attack - 3 values), links that do not stretch (14 rounds per 1 ms step), bend cones 56°/40°,
  hard ball separation along where they meet, Bounce impulses, floor, body capsules (`bodyOf`), link damping.
  A marked bone with several marked chains is a swivel: turns toward the balls' pull within 84°, eased in
  world space (lags a fast hand turn), sockets on arcs. Balls under one swivel, or under one unmarked bone,
  keep lanes (the followed pose's spread, turned with the swivel). Keep my pose: starts at rest on the own
  first pose, calms from 52 %, guided onto the own last pose from 60 %; the physics follows the pose without
  the own-pose blend. Loops: rounds, then the two following rounds most alike are blended and balls pushed
  apart again (two rounds never repeat: a blend of the last two put balls 14.6 apart).
- Defaults: Swing 100 %, Weight 13, Size 95 %, Overlap 0, Bounce 10 %, Slack 100 % (chain and holder).
- Finding: matching one run of a chaotic swing is noisy. A one-to-one JS port of the script lands 9-14 from
  its own result with tiny changes on Attack - 3, 22-65 on Spin. The two causes of the big early gap were
  the swivel turning with the hand instead of keeping its own world turn, and balls separated toward the
  reference side; balls start 24.7 apart (just touching), so 25.0 vs 25.2 spacing alone changes the path.
  Scratch tools (not committed): `out/stiff/port.mjs` (the port), `vsimproved.mjs` (engine vs script result),
  `wstep.mjs` (Weight steps), `measure.mjs`.
- Measured, window-default marks on the script's own model: Attack - 3 mean 18.5 from the script's paths
  (build 09 engine: 45.9), fastest 54 against 59; Spin fastest 79 against 76 (build 09: 126). Balls stay apart
  (closest 22.7 on Attack - 3; the script's own result reaches 11.7, Spin 15.9).
- Open, owner decides: Weight steps are no longer fine. With real bumping, a small Weight change sends the
  balls onto other paths (mean 25-90 per step; without bumps 0.4). Softer contact, Weight as air only,
  stronger lanes and more link damping did not fix it. The test `Swing: one Weight step ...` is marked todo.
- Tests: `Swing defaults: the flail swings like the physics script the owner liked` (fails on build 09: 45.9
  apart); speed checks against the hand-made spin dropped (the script's own spin is faster than it); Keep my
  pose and Stiff chain checks no longer demand the old engine's identical middle. Build
  `TestBuilds\tune-swing-10`, launcher `TEST - TUNE SWING 10.cmd`, model `TEST FLAIL 10.mdx`; click-through
  passed hidden (24 steps, zero errors); marking and saving Attack - 3 in the window keeps start = end keys.

## Like the script's second flail (owner, 9 Dec, Neon's BazokaGuy_Improved_v2) — built in build 11

- Owner: the script "is producing results way better than what we made ... it looks like real physics"; chose
  "fix the flail only" (no change to the body). v2 redid only Attack Walk Stand Spin (Attack - 3 equals v1).
  Its start is `MDLxL-TestModels\tune-swing\BazokaGuy_NeonBase.mdx` (fixture `tune-swing-neon-base`); v2 is
  `BazokaGuy_Improved_v2.mdx`. The script also smoothed the arm (Attack - 3 hand jolt 71 -> 35).
- Measured faults of build 10 on the base, all fixed in `src/tune-swing.js`:
  - Links and balls turned about themselves up to 147° per 1/30 s (the animation's twist, and the shortest turn
    flipping). Now each stick's turn is carried on from the moment before; where the swing must end on a pose
    (Keep my pose, loops) it is carried back from there too and both meet over the animation. Script: 0-2°.
  - A swivel (flail head) was turned only to point its middle; now it takes the turn the physics worked out
    (from the pose the physics follows, so Attack - 3 no longer jumps 102° on its first frame).
  - Keep my pose blended the first/last moments toward the pose of that moment, not the first/last pose: the balls
    lurched 56 units in each of Attack - 3's last moments. The landing also slowed all movement, not movement
    apart from the chain's top, holding weights up to 40 units behind a hand still moving; and the bend, ball,
    body and floor limits kept them off the owner's own end pose. Now: relative slowing, limits give way as the
    guide ends (`give`, guide⁴), and a lead (LEAD) onto the pose at the very end. Last moments now 13-16.
  - Loops blended two rounds that swung differently, folding balls back over their chains (173°) and shortening
    links (balls 24 apart met at 14 once the bones turned). Now WARM rounds, then one round guided back onto
    where and how fast it began.
- Tried and dropped: near-stiff links (drawing each link in line with the one above). It straightened chains
  like the script's result but added energy (fastest 52 -> 94 on Attack - 3, more frames over 90°/frame) and
  moved paths off the script's on its own body (30.7 apart). The script's straight chains come mostly from its
  smoothed arm: our engine on its body already bends link-to-link 9-13°, the one-to-one port on the unsmoothed base
  24°. Gradual push out of the body also tried: flung the spin's balls (fastest 134); the original push stays.
- Sweep (`out/stiff/sweep2.mjs`, Weight 11-15, head marked or not, median/worst): frames with a flail bone over
  90° per 1/30 s 1-2 (build 10 7-17); spin on the script's body builds up like the script's (fastest 79 vs 76).
- Still different from the script: the spin with the head unmarked swings faster (fastest about 108 vs 78);
  "Mark its chain" stops below the head (three chains hang from it), so the head stays fixed to the weapon,
  while the script always turns it.
- Test `Swing defaults: the flail swings like the physics script the owner liked` now checks twist (<10°),
  folding (<100°), Attack - 3 landing (<35) and speed against the script (fails on build 10: twist 137°).
  Build `TestBuilds\tune-swing-11`, launcher `TEST - TUNE SWING 11.cmd`, model `TEST FLAIL 11.mdx` (the
  script's start); click-through passed hidden (24 steps, zero errors); marking and saving Attack - 3 keeps the
  same first and last pose.

## Reworked general XPBD chain physics (Neon, 9 Dec, branch `neon/tune-swing`) — built in build 12

- Owner asked Neon to rework `src/tune-swing.js` to match `BazokaGuy_Improved.mdx` / `_v2.mdx` quality as a
  general tool for any marked ball or chain on any model, without modifying body animations or existing controls.
- Root causes fixed in `src/tune-swing.js`:
  - Non-uniform sample times (e.g. a 1 ms wrap stub `[..., 1633, 1667, 1668]` in Spin) spiked uniform Catmull-Rom
    anchor velocities; replaced with time-parameterized monotone cubic Hermite interpolation plus gentle zero-phase
    time-domain smoothing of the driving anchor (`ANCHOR_SMOOTH_MS = 26 ms`, endpoints pinned on play-once clips,
    body bones untouched, marked bones reconstructed on their exact animated pivots).
  - Unconverged top-down Gauss-Seidel (14 passes at 13:1 mass ratio) and over-dragged links let chains buckle into
    33-56° zigzags. Replaced with alternating two-way XPBD sweeps + Long-Range Attachment (LRA) tethers, realistic
    loaded-chain vs cloth drag, length-weighted hinge friction (preserving straight rigid rotation while damping
    whip), post-velocity non-elastic straightening scaled by mass ratio (taut steel chains, soft flowing capes/skirts),
    sibling link separation, and soft ball-ball cushion forces.
  - Loop guidance previously pulled spinning balls back toward `t = 0` from 60 % onward (fighting the spin and
    spiking at f44); loops now warm up and smoothly track the previous round's natural trajectory (whose end equals
    the kept round's start).
  - Keep my pose previously injected velocity spikes via `LEAD` and snapped in the last 2 frames; now tracks the
    moving end pose with exact target velocity and critical damping, preserves end-pose ball/bend/floor clearances,
    breaks multi-ball lane swap deadlocks with a latched orbit, and blends swivels smoothly in world space.
  - Sibling lanes now parallel-transport step-by-step along the actual swing axis (works with unmarked flail head
    without 180° flips); branching chain-only trees swivel toward leaf chains; `Slack < 100 %` uses critical damping;
    `Swing` 0-200 % scales directions spherically without folding through pivots; final world-space ball clearance
    keeps rendered balls outside Overlap.
- Measured on `BazokaGuy_Attack3.mdx` (defaults, build 11 -> build 12):
  - Attack - 3 (nohead): link1-2 bend mean 21.2° -> 13.0° (max 59° -> 40°), reach 94.1% -> 97.1%, max turn 153° -> 91°,
    closest balls 20.8 -> 24.9. Head marked: link1-2 18.5° -> 7.0°, reach 94.9% -> 99.0%, max turn 113° -> 58° (0 > 90°),
    max accel 111 -> 25, closest 21.7 -> 24.8.
  - Attack Walk Stand Spin (nohead): link1-2 bend mean 33.3° -> 8.4°, link2-ball 27.0° -> 9.1°, reach 89.8% -> 98.6%,
    max turn 103° -> 73° (0 > 90°), twist 0.1° mean / 1° max, closest 25.0. Head marked: link1-2 20.3° -> 10.5°,
    max turn 97° -> 79° (0 > 90°), closest 24.8.
- Sweep (`neon/swing-lab/sweep2.mjs`, 20 runs, build 11 -> build 12):
  - nohead Attack - 3: turn 98/107 -> 67/67 (>90: 0/0), bend 57/72 -> 39/40, closest 22/22 -> 25/25.
  - nohead Spin: turn 138/142 -> 94/118, fastest 108/117 -> 86/106, closest 25/25.
  - head Attack - 3: turn 96/100 -> 43/43 (>90: 0/0), bend 57/58 -> 36/36, lurch 29/29 -> 10/12, closest 25/25.
  - head Spin: turn 130/163 -> 89/97 (>90: 0/1), bend 79/93 -> 58/74, closest 25/25.
- Verified: all 52 Tune & Swing automated tests pass (`node --test test/anim-tune*.test.js test/tune-*.test.js`,
  1 pre-existing TODO); stress-tested across all sliders (Swing 0-200%, Weight 1-20, Size 25-300%, Overlap 0-100%,
  Bounce 0-100%, Slack 0-100%), single chains, standalone balls, branching chains, Cape/BackSkirt, Death, and 8 other
  WC3 models. Build `TestBuilds\tune-swing-12`, launcher `TEST - TUNE SWING 12.cmd`, model `TEST FLAIL 12.mdx`;
  hidden packaged click-through passed (24 steps, zero errors).

## Build 12 kept, landing smoothed (owner, 9 Dec: "Yes, keep 12") — built in build 13

- Neon's engine (`2023253d` on `neon/tune-swing`) is now the base on `claude/tune-swing` (cherry-picked; the
  `neon/` hand-over folder stays on Neon's branch only).
- Review of build 12 against build 11 (same sweep, `out/stiff/sweep2.mjs`, 20 runs): straighter chains (spin
  link-to-link bend 26-38° -> 7-11°; Neon's own flail 2-4°), calmer (Attack - 3 biggest turn per 1/30 s 98 -> 67,
  head marked 96 -> 43), spin speed near the script's (fastest 108 -> 86, script ~78), balls never closer than 25.
  One regression: Attack - 3 landing with `Flail_Base` unmarked, last-moments lurch 16/16 -> 19/30 (median/worst).
- Cause: Attack - 3's hand swings hard at the very end (the followed pose moves ~40 units per 1/30 s); the guided
  weights lag up to ~100 units and are still ~25 units off the own last pose at the last sample, and the final
  frame closed that gap at once.
- Fix (`landOn` in `simulate`, Keep my pose only): the turn each link and ball has left at the end is spread over
  the guided part (from `GUIDE_FROM`, smoothstep), each link turning with the link above and adding only its own
  remainder; balls that come too close turn their whole chain from its top (a ball-only push kinked balls to 81°).
  Tried and dropped: shifting positions instead of turning (swung short balls round), a fixed 160-400 ms window
  (Weight 14 still jerked 27-33).
- Sweep, build 12 -> 13: no-head Attack - 3 lurch 19/30 -> 17/19, bend 39/40 -> 37/39, closest 25/25; head marked
  lurch 10/12 -> 8/10; spin unchanged (loops untouched). Tune and Swing tests: 52 pass, 1 todo (Weight steps).
  Build `TestBuilds\tune-swing-13`, launcher `TEST - TUNE SWING 13.cmd`, model `TEST FLAIL 13.mdx` (BazokaGuy_Attack3).
  Hidden packaged click-through passed (24 steps, zero errors).

## Round 2: coupled chain solver, straight arcs, seamless loops and self-arriving landings (Neon, 10 Dec, branch `neon/tune-swing`) — built in build 14

- Owner asked Neon to upgrade Tune Swing from build 13 into a general ball-and-chain physics system closer to
  `BazokaGuy_Improved_v2.mdx` (straighter spin chains, spin speed closer to ~78, Keep my pose landing that arrives on
  the end pose by itself), with no column of `sweep2.mjs` worse than build 13, no body animation or UI changes, and
  both open owner questions left undecided.
- Root causes fixed in `src/tune-swing.js`:
  - **Exact coupled tridiagonal XPBD distance solver** (`solveLengthSweeps`): replaced 16-pass Gauss-Seidel with an
    exact $O(m)$ Thomas-algorithm tridiagonal solve per linear chain + LRA tethers, eliminating high-mass-ratio sag
    at any ball weight (1:1 to 20:1+).
  - **Exact-length circular-arc curvature equalization + centrifugal tension straightening** (`equalizeChains`,
    `solveBend`): places intermediate joints on heavy-ball chains (`tensionShare > 0.05`) on the smooth equal-angle
    planar arc between fixed socket and fixed ball (zero length error, zero energy injection, `D`-adaptive bend-plane
    continuity; weightless capes and skirts untouched), plus centrifugal-load straightening and stronger loaded hinge
    friction (`LINK_FRICTION = 140` vs cloth `85`).
  - **Seamless loop closure & whip control**: spherical geodesic loop guidance (never pulls balls radially inward into
    chain slack), best-seam warm-up selection (`LOOP_WARM = 8`) avoiding pinched-slack seams, angular `closeLoop`
    eliminating the 1 ms wrap-seam teleport (15.3/48.7 -> 0.9/1.1 nohead; 67.9/110.7 -> 1.1/1.5 head), and
    scale-invariant supercritical Froude wake drag (`WHIP_FROUDE = 10.0`, exact exponential damping) taming raw hand-whip
    spikes without slowing smooth or medium swings.
  - **Self-arriving `Keep my pose` landing**: live-socket end-pose targets with reach-sphere sibling separation and
    clamped feed-forward acceleration; velocity damping relative to the moving target while keeping full gravity;
    faded `BALL_CUSHION` during landing; and shortest-side pairwise pass-around steering (resolving odd pair swaps
    without orbiting the wrong way around a settled third ball). Pre-`landOn` arrival error dropped from ~25-30 units
    (build 12) to 0.9-1.3 units (nohead) and 0.6-0.8 units (head) across Weights 11-15.
  - **Chain-coupled collisions & pure inelastic body gliding**: velocity-aware body capsules with approach-only damping
    (no trampoline bounce), collision deflection propagated along loaded chains, and whole-chain world-space ball
    clearance polish in `applySwing()` (no ball-off-link kinks).
- Sweep (`neon/swing-lab/sweep2.mjs`, 20 runs, build 13 -> build 14, median/worst):
  - nohead Attack - 3: turn 67/67 -> 67/67 (>90: 0/0), bend 37/39 -> 15/16 (mean 10.2 -> 4.2°), closest 25/25,
    fastest 78/79 -> 76/78, lurch 17/19 -> 13/13.
  - nohead Spin: turn 94/118 -> 74/82 (>90: 1/2 -> 0/0), bend 59/60 -> 33/41 (mean 7.7 -> 4.5°; default w13 link-to-link
    3-6°), closest 25/25, fastest 86/106 -> 85/92 (default w13: 79 vs Neon v2's 78).
  - head Attack - 3: turn 43/43 -> 39/43 (>90: 0/0), bend 36/36 -> 14/15 (mean 7.7 -> 3.4°), closest 25/25,
    fastest 40/40 -> 40/43, lurch 8/10 -> 8/8.
  - head Spin: turn 89/97 -> 74/76 (>90: 0/1 -> 0/0), bend 58/74 -> 19/20 (mean 8.0 -> 3.6°; default w13 link-to-link
    4° across all 3 chains), closest 25/25, fastest 60/67 -> 62/70.
- Verified: `node --test test/anim-tune*.test.js test/tune-*.test.js` (52 pass, 0 fail, 1 pre-existing Weight-step todo);
  generality stress tests passed across cloth-only Walk (Cape/BackSkirt), single chains, standalone balls, branching
  chain-only trees, all slider extremes, all BazokaGuy20 clips including Death, and 5 non-BazokaGuy WC3 models.
  Build `TestBuilds\tune-swing-14`, launcher `TEST - TUNE SWING 14.cmd`, model `TEST FLAIL 14.mdx` (BazokaGuy_Attack3).
  Hidden packaged click-through passed (24 steps, zero errors).

## Round 3: flails without keys of their own, on any model (Opus, 13 Dec, branch `neon/tune-swing`) - build 15

- One commit per step, so each can be taken out from the end backwards. A part is a "flail" when its chain ends in a ball
  and has no rotation keys in the animation; keyed flails, capes and skirts stay bit-identical to build 14
  (`neon/flail-lab/frozen.mjs`: BazokaGuy Attack - 3 and Spin, head marked or not, difference 0).
- 1 rest hanging; 2 gravity and limits grow with the chain; 3 fast hand turns drag a lone ball; 4 body from the mesh
  (`meshBody`); 5 a way round the body only where plain contact fails (`findRoutes`); 6 dips between keys (`clearDips`);
  7 a slack chain while the ball lies under a low hand (`findLying`); 8 Slack and Swing count from hanging.
- Tools: `neon/flail-lab/measure.mjs` (30 clips against the hand-made originals), `sheet.sh` (strips), `matrix.mjs`.
- 23 -> 11 of 30 clips miss a mark; attacks 87 -> 52 degrees off the originals. Still weak: Behemot Attack wind-up, Gor's
  hard landings, Behemot Hold-Walk, several balls on one hand (no drive, laid route or dips).
- A swing saved, then the model reopened, counts as keyed: it is then treated like build 14.
- Build `TestBuilds\tune-swing-15`, launchers `TEST - TUNE SWING 15*.cmd`. Hidden: 24 steps and all four rigged models
  marked, previewed and saved, zero errors. Open for the owner: whether BazokaGuy gets steps 2, 4 and 5 too.
