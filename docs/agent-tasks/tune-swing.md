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
- Not done: TUNE window controls (app/Transfer.jsx). Plan:
  - a **Swing** row at the end of Tune's parts list (like All parts), marked bones listed under it like plates;
  - while Swing or a swing bone is chosen, double-clicking the model picks the exact bone under the mouse
    (`deepestBone` of `partBones` filtered by `canSwing`), selection key `swing:<id>`;
  - bone panel: None / Ball / Chain buttons (xf-scope look), Ball: Weight 1-20, Size 25-300 %, Overlap
    0-100 %, Bounce 0-100 %; Chain: Slack 0-100 %; Swing row: Swing 0-200 % (default 100). Sliders via
    `PartSlider` (RangeField, − and +), tooltips on each;
  - highlight the chosen bone with `inspectPaths: [[parent, id]]`;
  - marks carry to the next animation chosen in Tune unless that animation was already saved with swing
    in this window (Save bakes the swing; a second pass would double it).
- Then: unit tests (engine: no NaN, loop closes, balls keep Overlap, speed cap, Swing 0 % = unchanged),
  packaged hidden click-through, test build opened with `TEST FLAIL 01.mdx` (a BazokaGuy20 copy).
