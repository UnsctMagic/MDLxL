# Tune Swing Engine Review (Neon)

Based on `src/tune-swing.js`, `src/anim-tune.js`, build 14 and 15-frame strips, `BazokaGuy_accepted.mdx`, and controlled ablations on copies in `D:\Claude\tmp\flails\neon\`.

## 1. What looks wrong, clip by clip

Under defaults, every unkeyed attack starts and ends sticking straight up like a flagpole, then fights gravity after 48% to yank upright again. Clip-specific faults:

- **Behemot:** **Attack** (1000 ms) snaps at 350/417/450 ms (129°/129°/120°, 272k u/s²), clips at 633 ms (-6), hits floor -3.5 at 733 ms, and peaks returning (3291 u/s at 800 ms); `keepPose: false` starts sideways (0 ms), clips at 300–333 ms (-13.8), hits floor -12.8 at 550 ms, and ends 213 off. **Spell Slam** (1000 ms) barely drops (floor 169 vs 29) and snaps 114° at 750 ms; `keepPose: false` orbits high (122), hits the rider, and snaps 148° at 750 ms and 127° at 883 ms. **Walk Fast** (666 ms) pumps to 1067 u/s (4.2x) and clips at 350–383 ms (-17.6). **Hold- Walk** (1667 ms) drops through the kodo chest (33% inside, -18.2 at 1350 ms).
- **Wolfrider:** **Attack -1** (1000 ms) hits floor -15.3 at 483 ms (`keepPose: false` swings cleanly overhead, floor -11.5 at 517 ms). **Attack -2** (1000 ms) snaps 108° across the face at 233 ms and clips at 600–667 ms (-4.3); `keepPose: false` starts upward (`dir.z = +0.74`). **Walk** (500 ms) clips 26% (-5.1 at 217 ms). **Spell** (1567 ms) whips at 1428 u/s (11.5x); `keepPose: false` drops to 200 u/s, clips at 83–133 ms (-7.4).
- **Gor:** **Attack Slam** (900 ms) snaps 131° at 333 ms; `keepPose: false` inflates path 2.7x (696 vs 255) and clips at 750 ms (-2.2). **Attack - 1** clips the chest at 166–183 ms (-8.2). **Attack - 2** cuts head/neck at 300–333 ms (-8.0), floor -7.1 at 467 ms, snaps 104° at 667 ms. **Attack - 3** hits floor -12.9 at 283 ms. **Stand - 3** folds to 51% reach (87° at 400 ms) and jitters across the floor at 1711 u/s (5x).
- **Tauren:** **Attack - 1** (1133 ms) clips at 716 ms (-6.8), snaps 111–135° at 800–833 ms, and hits floor -32.2 at 966 ms. **Walk** (667 ms) spins two 360° loops per stride (1506 u/s, 4.5x path).

## 2. Root causes and proofs

1. **Core method flaw — reactive local pushing (`src/tune-swing.js:786-862`, `1218-1227`).** Single-frame tip pushes ignore chain links, never anticipate obstacles, and pop across capsule seams. *Proof (`exp_part2.mjs`, Exp 1):* Full-mesh capsules eliminated clipping (0% inside on all 14 clips), yet turns jumped: Behemot Hold- Walk 19°→147°, Attack 93°→130°, Wolfrider Attack -2 50°→120°, Tauren Attack - 1 81°→131°, Gor Attack - 3 64°→85°.
2. **`bodyOf` misses 80–100% of WC3 bodies (`1676-1700`, `381`, `488-492`).** It checks only direct `skin.get(a)` on `tuneRig` bones, takes median radius, shrinks ball room by `0.72`, drops `r <= 1`, and returns `{ bodies: null, floor: null }` when empty (`1692`). On child `Geo_*` and mount rigs, Tauren keeps 0 capsules (`floor = null`), Behemot 2/15 (no kodo), Wolfrider 2/17 (no wolf), Gor 5/11 (no chest, head, shoulders, shins, shield). `bodyActive` (`488-492`) turns off capsules the stiff stick enters. *Proof (`inspect_models.mjs`, Exp 1):* Coverage is 0% on Tauren and 18–19% on Behemot/Wolfrider/Gor vs 50% (9/9) on BazokaGuy; full-mesh capsules hit 0% inside and raised Tauren floor -33→+2.
3. **`keepPose` pins unkeyed flails erect (`1493`, `95`, `977-1013`).** Without keys, `own` is the upward bind pole (`z = +0.78..+0.96`), so `GUIDE_PULL = 780` fights gravity after 48%. *Proof:* `keepPose: false` dropped Wolfrider Spell 1428→200 u/s and restored Attack -1's hanging swing.
4. **Inverted settle, `LOOP_WARM = 8` on attacks, tiny damping (`76`, `93`, `96`, `1349-1354`, `1448-1476`, `1710-1713`).** Dropping 1200 ms from upward `first.tip` with `FRICTION_BALL = 0.34` ($\zeta \approx 0.04$) pumps loops into spinning attractors; `samePose < 0.1` runs 8 rounds on returning attacks (airborne frame 0) and misses Behemot Attack (`0.29`), Tauren Attack - 1 (`5.04`), Gor Attack - 1 (`10.07`). *Proof (`Exp 2A/2B/4`):* Warm-up grew Tauren Walk 341→1516, Spell Slam 362→2072, Gor Attack Slam 554→1285; starting at `[0,0,-1]` cut Tauren Walk to 505 and Walk Fast to 206 u/s; damping `z = 0.70` brought Gor Attack Slam to 711 u/s / path 299 (original 723 / 255).
5. **Stage-5 teleport without velocity update (`1210-1227`, `681`).** Velocity updates at `1216` before Stage-5 sweeps shift `x[i]`. When `piv.z < L + r` (Gor Stand - 3, `piv.z ≈ 25`), Stage 5 kicks the ball across the floor while `|v| <= 274` (`Exp 5`), causing 1711 u/s jitter and 87° bends below `equalizeChains`'s 55% cutoff.
6. **Anchor smoothing, post-collision pull, 30 fps SLERP (`94`, `441`, `1226`, `1538-1554`; `src/anim-tune.js:250`, `307`).** `ANCHOR_SMOOTH_MS = 26` lifts the simulated hand 3–44 units above dips before baking onto the lower real hand, `solveLengthSweeps` (`1226`) pulls balls back into floor/body, and 30 fps SLERP undershoots fast swings. *Proof (`Exp 3`):* `anchorSmoothMs = 0` raised Gor Attack - 3 floor -12.9→+6.6 and Wolfrider Attack -1 (30 fps) -15.3→0.0; Behemot Attack still dipped -2.3 (30 fps) → -13.6 (240 fps).

## 3. Tailored to BazokaGuy

- **Direct-skin `bodyOf` (`1676-1700`):** Assumes skin on `Pelvis`/`Torso`/`Leg`; use all non-flail, non-arm skinned geometry.
- **Pre-keyed hang (`1493`):** Works on BazokaGuy Attack - 3; unkeyed flails need gravity-settled clear hang.
- **168-unit / 56-unit constants (`74-87`, `95-96`, `965`, `1712`):** `GRAVITY = 950`, `DRAG_BALL = 0.0004` (2.2x strong on Behemot's 123-unit chain, 0.5x weak on Gor's 29-unit chain), `FRICTION_BALL = 0.34`, `shortScale`, `samePose < 0.1`, `seam < 0.25`, `GUIDE_PULL = 780`, `targetOrb = 420`. Scale with reach $L$ and $\omega_0 = \sqrt{g/L}$.
- **3-ball swivel/lanes & long `Weapon` shaft:** `Stiff chain` is inert at single-chain defaults (`Exp C`) yet pulls erect for `Slack < 1` or `Swing < 1`; fist-mounted flails lack BazokaGuy's wide shaft sweep.

## 4. Whole-clip body-avoiding path

Replace local pushes with a **three-stage whole-clip solver** around anchor $P(t)$:

1. **Geometry-driven body & floor:** One principal-axis capsule (88th-percentile radius) per skinned bone outside marked bones, holding arm/handle, and flat/FX geosets; floor uses lowest body Z.
2. **Whole-clip homotopy search on $S^2$:** Run unconstrained physics for natural direction $\hat{u}_{\text{free}}(t)$ and speed. If clear, keep it. Else run a **Viterbi DP** (~162 directions × $N$ frames, ~50–100 ms) minimizing ball + link + floor penetration, speed-weighted fidelity to $\hat{u}_{\text{free}}$, smoothness, and swing-sense alignment ($\hat{u}_{k-1}\times\hat{u}_k$ vs $\hat{u}_{\text{free}}$). It commits globally to one side (over, outside, or front), curves early, and avoids seam snaps even on bad paths.
3. **Continuous smoothing & midpoint check:** Smooth on $S^2$ with clearance-gradient barriers (or guide XPBD inside the corridor for flex and clanks), verify 60 fps SLERP midpoints, and close smoothly.

*Proof (`exp_prototype.mjs`, `exp_badpath2.mjs`):* Behemot Hold- Walk clipping fell 33%→0% and turns 147°→0° (gap +30); Walk Fast and Wolfrider Walk hit 0° turn and 0% clipping; Gor Attack - 2 and Tauren Attack - 1 routed overhead/forward (0% clipping, floor +5/+1). On a cross-torso bad path, inside fell 77%→35% and acceleration halved (31k→16k).

## 5. What to keep

Keep tridiagonal XPBD (`solveLengthSweeps`), arc equalization (`equalizeChains`, extended below 55% reach), parallel-transport twist removal (`1606-1616`), multi-ball lanes, bounce impulses, world-space ball-ball polish, swivel easing, and `keepPose` on authored keys. Stage 2 activates only near body collisions, keeping **BazokaGuy's Spin and Attack - 3 untouched** (gate: `sweep2.mjs` no regression, closest >= 24.8, Spin ~78, Attack - 3 lurch <= 13.5, 52/52 tests pass).

## 6. Settings tried and defaults to change

Tested across all 4 models: `defaults`, `keepPose: false`, `stiff: false`, `weight: 2/4/13/20`, `slack: 0.5/0.7/0.8/0.85/1`, `amount: 0.6/0.7/1/1.4`, `size: 0.95/1.5`, plus `stiff` on keyed originals.

- **`keepPose` (`true`):** Erect poles on unkeyed attacks. **Change:** keep pose only when marked bones carry keys (keeping BazokaGuy Attack - 3); else default to gravity-settled clear hang.
- **`stiff` (`true`):** No-op at single-chain defaults; pulls erect at `slack < 1` or `amount < 1` (Behemot Stand floor 13→223 at `slack = 0.5`, 13→74 at `amount = 0.6`). **Change:** blend `Slack`/`Swing` against the gravity-settled/path pose on unkeyed chains.
- **`weight` (`13`):** Inert 4→20 (Behemot Attack path 1952→1850) yet flips loops (Wolfrider Attack -2 dropped 2984→696 at 20) because drag/friction/gravity ignore it. Keep `13`, couple drag/inertia to `weight`.
- **`size` (`0.95`), `slack` (`1.0`), `amount` (`1.0`):** Keep defaults; enforce full `1.0` radius against body/floor.

## 7. Proposal and measurements

First fix `measure.mjs` blind spots: it missed erect poses (Spell Slam: gap +87, 0% inside), helicopter walks (Tauren Walk: 0% inside, turn 31°), folding (Gor Stand - 3: 87°), real bent links (chord only), and used a `-0.35 * r` inside cutoff. Add rest hang angle, 60/240 fps zero-tolerance surface/link clearance, max bend/min reach, walk energy ratio, and angular jerk.

1. **Geometry-driven body/floor collider (drop skeleton `bodyOf`, `bodyActive`).** *Measure:* >85% body coverage on all 5 models, `floor != null` on Tauren, 0% inside.
2. **Gravity-down settle, key-aware `keepPose`, single-pass attack closure (no `LOOP_WARM` on `NonLooping`).** *Measure:* rest hang <= 25° off down (or authored pose on BazokaGuy), Walk <= 1.4x original speed, closure <= 1.
3. **Whole-clip path solver (Viterbi on $S^2$ + corridor smoothing + 60 fps midpoint check).** *Measure:* 0% ball/link clipping, turns <= 65° attacks / <= 20° walks, visual strips on all 4 models + bad paths.
4. **Scale-normalized physics (`g`, drag, damping vs $L, \omega_0$) & Stage-5 velocity consistency.** *Measure:* Gor Stand - 3 < 450 u/s and reach > 90%, floor >= 0 at 240 fps, monotonic Weight response.
5. **BazokaGuy gate.** *Measure:* `sweep2.mjs` >= build 14, 52/52 tests pass, visual match to `BazokaGuy_accepted.mdx`.
