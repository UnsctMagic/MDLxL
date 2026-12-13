# Tune Swing on any flail: Fable's review (13 Dec 2026)

Engine: `src/tune-swing.js` on `neon/tune-swing` (`fbf345cd`), unchanged. Experiments ran on a scratch copy with
switches in `D:\Claude\tmp\flails\fable\` (results `out\*.txt`, strips `pics\`). Line numbers are the repository's.

## 1. What looks wrong

- **Every play-once clip, defaults.** The flail starts and ends as a stiff pole on the bind line, then is lifted back up
  against gravity. Behemot Attack: 163° from straight down at 0 ms and 164° at 1000 ms (original 1°). Spell Slam: the ball
  never comes down (lowest point 169 above ground, original 29). Gor Attack Slam: pole straight up at 0 ms and again from 655 ms.
- **Behemot Attack.** The original stays hanging, goes over the top (174° at about 455 ms) and lands in front (545 ms).
  The engine swings forward during the wind-up (91-273 ms), trails behind the rider during the chop (455-636 ms) and has
  turns of 128° at 350 ms and 129° at 417 ms in one 1/60 s.
- **Gor Attack Slam.** 131° turn at 333 ms; at 82-164 ms the ball is behind the hand where the original is in front.
- **Wolfrider Attack -1.** Ball goes 15 units under the ground near 500 ms (original +1).
- **Tauren Attack - 1.** Lowest point -32; 135° turn at 833 ms during the landing.
- **Keep my pose off.** Attacks begin mid-swing (Gor Attack Slam, 0 ms: flail level, already moving).
- **Walks (numbers only).** Too lively: Behemot Walk Fast path 315 against 97, Tauren Walk 769 against 171.
- **Stands look right.** Gor's stands hang straight down; the measure calls that "119° off" because the artist rested the
  ball on the handle.

Where the measures miss the eye: nothing checks the first and last pose; "direction off original" punishes a correct
hang; "% inside" uses mesh corners and skips the arm; "sharpest turn" is mostly the hand's own jerk (3515 to 416
units/s in one 1/60 s on Behemot Attack).

## 2. Root causes, with proof

1. **The pose it keeps is the bind line** (`applySwing` 1493-1497, start 1349, `landOn` 1255). The rebuilt chains have no
   keys, so "own first and last pose" is the pole. Proof: starting and landing on the settled hang instead gives Behemot
   Attack 1° at both ends, Spell Slam lowest point 27 (original 29), direction off original 106° to 52° and 98° to 45°.
2. **Keep off turns an attack into an endless loop** (`samePose`, 1630/1638, 1710-1713; loop branch 1446-1476). Same
   first and last body pose means "loop", so frame 0 is the tail of a previous attack. Proof: with loops only for real
   loops, Gor Attack Slam starts hanging (strip `rest_nokeep1-Gor-AttackSlam`).
3. **Settling takes a fixed 1200 ms** (line 93, used 1351-1354). Proof: Behemot's 123-unit chain is still 111° from
   hanging after it; 1° after 8000 ms.
4. **The engine hardly knows the body** (`bodyOf` 1676-1700: needs hips and chest, thickness from the first bone's own
   skin, drops anything thinner than 1). Found: BazokaGuy 9 capsules and a floor; Tauren none and no floor; Behemot 2
   (rider's chest and shoulders, no mount); Wolfrider 2; Gor 5 small ones at the hips and thighs, nothing above.
   Proof: removing body and floor entirely leaves Behemot Attack, Spell Slam, Gor Attack - 1, Attack Slam and Tauren
   Attack - 1 identical to the last digit.
5. **There is no path, only bumps.** A body hit is a push to the nearest outside point plus a stop (833-859, 1180-1206),
   found one millisecond before it happens. The core method cannot decide a route. Proof in section 4.
6. **Collisions are solved around a different hand** (anchor smoothing 94/441, drawn from the real hand 1538-1540).
   Proof: the hand the physics uses is up to 27 units (Behemot), 28 (Gor), 44 (Tauren) from the real one; the balls are
   9-23 units in radius.
7. **The hand's turning is ignored at Slack 100 %** (the only term that reads it is 968-976). The swing comes from the
   hand's position alone, so the ball trails instead of leading. Proof, Behemot Attack mid-clip, ball in front (+) or
   behind (-) the hand: original -40, +10, +58, +63; engine +25, -98, -88, -85; Slack 50 % -15, -15, +72, +78 and 162°
   overhead. But Slack 50 % also holds the pole at rest (stands and walks 55° to 89° off).

## 3. Tailored to BazokaGuy

- **Keyed chain.** BazokaGuy's links have 78 and 53 keys of their own; Keep my pose and Stiff chain assume that. Depend
  on: keys present or not; none means the settled hang.
- **A readable human body with skin on its rig bones** (cause 4). Depend on: the mesh itself.
- **Size and time in fixed units**: gravity 950 (74), settle 1200 ms, hand smoothing 26 ms, hold 0.14 s, many
  thresholds in units. Proof: the same model at double size swings 23-46° differently on average (up to 166°); half
  size 20-46°. Depend on: chain length and its swing time.
- **Dense arm keys.** BazokaGuy's arm has a key every 33 ms; the others every 40-550 ms, straight-line. 26 ms of
  smoothing does nothing there, and more only widens cause 6 (tried 70 and 120 ms: turns stay 139° and 138°).
- **Fixed clip shares**: calm from 46 %, guide from 48 % (95, 1357-1358); the originals strike at 48-60 %. Proof:
  guide from 85 % keeps Behemot Attack out at 636-909 ms (99°, 97°, 89°, 54° against 87°, 32°, 14°, 5°).
  Depend on: when the hand comes to rest.

## 4. How the path should be found

Think of the ball on a sphere around the hand. At each moment the body blocks patches of that sphere.

1. Run the free swing with no body. That is the wish.
2. Mark every stretch where the wish crosses a blocked patch.
3. For each stretch choose **one side for the whole stretch** (over, under, left, right) by trying each and keeping the
   one with the least extra turning and the same sense of rotation. Never choose per frame.
4. Spread the detour before and after the stretch, so the ball takes a different arc from early on, not a dodge.
5. Run the physics again, pulled gently onto that path, so weight and chain shape stay real. The hard push stays only
   as a last net, and how much it had to do is reported.
6. When no clean side exists, the route is still chosen once for the clip (over the top, or a shorter reach).

Prototype (`plan.mjs`: one solid capsule per skinned bone, 20-27 per model, detour spread over 100 ms, start and end
hanging). Biggest change of the detour in one sample, per-frame push against spread: Behemot Attack 13 to 6 (3 at
200 ms), Spell Slam 21 to 8, Gor Attack - 1 11 to 3, Walk Fast 7 to 1; frames inside 0-3 %; last hard push 0.2-1.0.
It does **not** yet fix fast passes (Wolfrider Attack -1 26 to 22, Tauren 30 to 24): the ball crosses the body in one
or two samples and the nearest side flips. That is step 3, which the prototype lacks. Not built: steps 3, 5, 6.

## 5. What to keep

- The chain itself: exact lengths, straight links under load (reach stayed 123 of 123 all through Behemot Attack).
- Stands and gentle loops (Behemot Stand 4° off, Wolfrider Stand 6°, Tauren stands 9-10°).
- Twist removal, lanes for several balls, loop closing, the landing (aimed at a resting pose).
- BazokaGuy: gate every change. Checked on `BazokaGuy_Attack3` and `BazokaGuy20` Spin, head marked or not: "hang when
  keyless" and "attack is not a loop" leave all four results identical. A longer settle changes them (fastest 73 to
  77), so it must be gated or shown to the owner.
- `BazokaGuy_accepted.mdx` has no "Attack - 3" and its Spin is 71-82 units from the engine's on the tuning models, so
  it is a reference for the eye, not for numbers. Freeze build 14's own output on the tuning models and `sweep2.mjs`.

## 6. Settings tried (11 attack and spell clips; 14 stands and walks)

| Setting | Effect |
|---|---|
| Weight 1, 4, 20, 40 | Almost none on attacks (sharpest turn 89-80, direction 85-86°). One ball's weight cancels out. |
| Slack 80 / 50 / 20 % | Attacks closer to the originals (80 / 76 / 73° against 85°), inside 0.6 %; stands turn into poles (55° to 85-90°). |
| Swing 60 % | Stands drift to the pole (62°), turns sharper (104). |
| Swing 150 % | Worse everywhere: 22.9 % of stand and walk frames inside the body. |
| Size 200 % | Same path, more clipping (1.5 to 3.9 %). |
| Bounce 50 %, Stiff chain off | Identical to defaults (one ball; no keys). |
| Keep my pose off | Fewer sharp turns (72) but starts mid-swing and ends elsewhere (Behemot 213 units, Tauren 112). |

Default to change: with no keys on the chain, Keep my pose keeps the settled hang. Nothing else.

## 7. Proposal, most important first

1. **Rest pose**: hang when keyless, settle until still, attacks never loops. Measure: first and last frame within 5°
   of the settled hang on all four; BazokaGuy identical.
2. **Body from the mesh**, floor always, solved around the real hand. Measure: % inside against the mesh including the
   mount; a no-body run must differ on every attack.
3. **Whole-clip path** (section 4). Measure: detour change per sample, last hard push near 0, strips side by side.
4. **Follow the hand's turn only while it turns fast**, hang when it is still. Measure: same side of the hand as the
   originals mid-clip; stands unchanged.
5. **Sizes and times from the chain**. Measure: half and double size within 5°.
6. **Calm and landing from when the hand stops**, not clip shares.

Not tested: anything in the app, walks by eye, BazokaGuy "Attack - 3" against the accepted file, steps 3-6 of section 4.
