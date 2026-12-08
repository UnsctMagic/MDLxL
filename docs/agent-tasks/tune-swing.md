# Tune Swing: Ball and Chain bones (owner, 8 Dec 2026)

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

## Next: Stiff chain (owner, 8 Dec, after build 06; not built yet, waiting for go)

- Owner on build 06: "Still very bad ... before the chains were stiff - so they were straight like the
  pole and animated like that, now they are starting already hanging". Build 04 worked on
  `BazokaGuy_Attack34.mdx` because its flail had no hanging keys: "if I used straight starting points
  (so un-adjusted flail in stand ready) - it works good".
- **The rule (owner's words, keep exactly):** "If you use a SLACKED position to measure - it wont work.
  What happened here was the pose it was before was the UNANIMATED pose of stand ready - before we added
  the weight to the flail, if I use that the path is correct. Therefore the first position - with the
  chains already hanging down - wont read the same as what I did in version 4 with an unanimated chain
  to begin with."
- Owner, with a screenshot of the flail straight out sideways as modelled: "Stiff chain = geoset pose
  actually."
- So the swing's reference is the **unanimated chain** (the geoset pose): the marked bones without their own keys in that
  animation (bind pose), carried by the weapon/hand animation. NOT the first frame, NOT any hanging
  (slacked) pose. Measured: the unkeyed flail bends only 8/1, 2/1 and 12/1 degrees between links
  (straight like a pole).
- Planned: a Stiff chain checkbox on the Swing row, ticked by default. On: `animatedSticks` for the
  swing are taken with the marked bones' own keys dropped (bind pose under the animated weapon); the
  build 04 `simulate` runs on those. Keep my pose then blends from the owner's real (hanging) first-frame
  pose into that swing and back at the end. Off: the chain's own keys as now. Check on Attack - 3 of
  `BazokaGuy_Attack3.mdx` against the build 04 result on Attack34; then build 07.
