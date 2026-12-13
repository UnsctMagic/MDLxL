# Tune Swing: build plan (Fable, final round, 13 Dec 2026)

For Claude Opus, building on branch `neon/tune-swing` in `D:\Claude\MDLxL\.claude\worktrees\neon-tune-swing` (head `fbf345cd`). One local commit per step. Nothing online.
Line numbers are `src/tune-swing.js` at `fbf345cd`. "Bench" = `D:\Claude\tmp\flails\fable\` (my scratch engine `repo/src/tune-swing.js`, every change behind an `FX_…` switch; search for `FX('NAME')`). "Neon" = `D:\Claude\tmp\flails\neon\`.

## Goal (owner, `neon/flail-lab/BRIEF.md`)

> "Results have to be VISUALLY PLEASING ... I dont want an engine that replicates these models animations, I want an engine that creates a ball center of gravity and chain links - and as it moves, it respects the original motion while preventing clipping with the body of the model attacking."
> "It needs to find a solution even when the user sets a bad path ... so long as its not a sudden jerk movement ... that should allow any model to have any flail attack."
> "It was super tailored to one model it seems to me." / "Test various settings as well."

Out of scope: no new or renamed controls, no panel changes, no change to the body's own animation, no copying of the four models' hand animations, no per-model cases or names in the engine.

## Settled on the bench (all run today unless marked)

1. **Trailing ball.** Neon's lag figures used the smoothed hand: his lag configs (`r2_tests_1_4_5.mjs:222-244`) never set `anchorSmoothMs`. His drive also had a fault: it measured turning as `rTipV[i] - Pv[i]` (`tune-swing-r2d.mjs:979`), and for the 2nd link and ball `Pv` is the simulated parent, so the "drive" fired whenever the chain itself moved and held it on the bind pole. That is what lifted the walks. With the gate fixed (turn speed of the reference stick only), mean direction off the originals over 11 attacks: plain 77°, real hand 78°, drive 69°, both 71°. Behemot Attack 57° / 39° / 36° / 34°, sharpest turn 141 / 166 / 92 / 82. Stands and walks unchanged by the fixed drive (off 51° both, Tauren Walk 25° both); Neon's gate: 66°, Tauren Walk 85°. **Decision: keep the 26 ms smoothing, add the fixed drive.** The real hand gives sharper turns (attacks 75 → 87) and more frames inside the body under guided physics (4 of 8 clips vs 1 of 8).
   Gor Attack Slam stays far (129 / 128 / 106 / 118): its original holds the flail raised and forward all clip (61-128° from hanging, starts at 128°). A hanging ball cannot match that and must not copy it; judge it by eye.
2. **Route, then physics.** Reran Neon's pipeline with the fixed gate (`fable/r2x.mjs`, results `fable/r2x/fixgate.txt`, `fixgate_s26.txt`). Whole-clip search is as good or better than one-side-per-crossing in 7 of 8 clips with either hand (real hand, sharpest turn: 166/121/68/55/82/90/77/66 vs 168/134/60/163/89/103/127/68). Neon's "per-crossing wins Gor Attack Slam" does not hold (77 vs 127). The Behemot Attack strip shows no visible difference. **Decision: whole-clip search always; skip it when the free swing is never blocked.** Still open: guided physics leaves Behemot Spell Slam 10-13% inside (step 5).
3. **Landing start.** With hanging ends, starting later buys nothing and costs: direction off originals 66 / 67 / 66 / 66° at 48 / 58 / 68 / 78%, while end lurch grows (Wolfrider Attack -2: 18 → 94 → 133 → 156% of chain length per frame; Gor Attack Slam 9 → 9 → 26 → 69). "Hand strong until" does not predict it. **Decision: keep 48%.** The choking Neon saw came from landing on the upright pole, which step 1 removes.
4. **BazokaGuy, combined changes** (steps 1-3; `fable/sweep2x.mjs`, 20 runs). Gated to chains without own keys: all four rows identical to build 14. Ungated: Attack - 3 bend 15/16 → 42/44, fastest 76/78 → 101/103, lurch 13/13 → 23/30. Drive alone ungated: lurch worst 88 (fails 35). Damping alone ungated: Attack - 3 unchanged, head Spin fastest 62/70 → 72/73.

Also found: damping by size (ζ 0.15) brings walks to the originals' energy (Gor walk 613 → 310, original 320; Tauren Walk 1506 → 446, original 489; Behemot Walk Fast 1067 → 257, original 251) and attacks to 66°; gravity by chain length on top gives 61° (Behemot Spell Slam 63° → 46°).

## The gate ("keyless")

A chain is keyless in a clip when its own pose equals the stiff pose in every sample: bench line `const __keyless = own.every(...)` (after `physics` is built, repo 1496). Steps 1-5 apply only to keyless chains, so BazokaGuy `Attack - 3` and Spin on `BazokaGuy_NeonBase.mdx` and `BazokaGuy_Attack3.mdx` stay identical. Pass the flag into `simulate` as an option, not a global. `swingEnds` (1664) must get every start/end/body change that `applySwing` gets.

## Steps

**0. Freeze and measures (no engine change).**
- Save `node neon/swing-lab/sweep2.mjs` output as `neon/flail-lab/sweeps/build14-sweep2.txt`. Save the flail bones' rotation keys of Attack - 3 and Spin (head marked and not) for NeonBase and Attack3, and Spin for `BazokaGuy20.mdx`, as a frozen file; add a lab check that compares to 1e-6.
- `neon/flail-lab/measure.mjs` additions, each printed for original and engine:
  - rest angle: hand→ball angle from straight down at first and last frame (`fable/hang.mjs`). Mark for keyless clips: ≤ 25° and ball still (originals 1-4°; settled hang against the body gives 15-20°).
  - clearance at 240 per second for ball and every link (`track(..., 1000/240)` already takes the step): deepest ball, deepest link, lowest floor, % inside. Mark: not deeper than the same clip's original, and never deeper than 25% of ball radius (originals reach -17 on Behemot Attack, floor -10 on Tauren).
  - bend between links, mean and max (code in `r2_tests_2_3_clean.mjs:402-409`). Mark: mean 3-15° in attacks, never 0 (a rod), max under 60°.
  - walk and stand energy: ball speed and path. Mark: 0.5-1.5 × the original, or under 150 u/s where the original is nearly still.
  - jerk: biggest change of ball speed per 1/30 s, and end lurch (last 2 frames), both as % of chain length (`fable/land.mjs`). Mark: jerk not above the original + 25%; end lurch ≤ 35%.
  - option `--bad dx,dy,dz` that shifts the arm inward (`fable/plan.mjs` env `BAD`; Neon `makeBadBehemot`, `r2_tests_2_3_clean.mjs:450`).

**1. Keyless chains start and end hanging.** Where: `applySwing` 1493-1497, `referenceSticks` 1637 and `samePose` 1710-1713, start placement 1345-1354. Method (bench `FX_REST=auto`, `FX_NOLOOPATTACK`, `FX_DOWN`): for a keyless chain with Keep my pose, replace `own[0]` and `own.at(-1)` by the chain settled under gravity on that frame (two-frame `simulate` of the same pose with the body). Settle from pointing down (`x = P + L·(0.02, 0.01, -1)` normalised), not from the bind pole. Run a non-looping clip as a loop only when the sequence really loops. Untouched: keyed chains, pins 1704. Measure: rest angle; BazokaGuy frozen check. Pass: Behemot Attack ends 163° → ≤ 25° (bench 15°); frozen check identical. `BazokaGuy20` Spin is keyless and moves (fastest 79 → 54, 74 → 65 with steps 1-3): owner judges by eye. Fail: drop the loop change first, then the settle direction.

**2. Size-true physics.** Where: `step` 940-950 (friction 940, gravity and drag 946, Froude 950), 765 (centripetal), plus Neon's threshold list `r2_tests_1_4_5.mjs:24-72` (copy the hooks; they are complete). Method: `s = max(0.15, maxReach/55.6)`; gravity `950·s`, drag `/s`, floor and contact tolerances `·s`; ball friction `2·0.15·sqrt(g_eff / max(12, maxReach))`. Bench `FX_GSCALE`, `FX_ZETA=0.15` (gravity, drag, Froude and friction only). Pass: walk energy mark on all 14 loops except Gor Stand - 3 (step 7); attacks' mean off-original ≤ 66°; half and double size differ ≤ 3° mean (Neon measured 0-2.3°; **not rerun by me with ζ**). Fail: keep ζ, drop gravity scaling.

**3. Hand-turn drive.** Where: 968-976. Method: track the unit reference direction `(r.tip[i] - r.pivot[i])` per bone in `pivots` (505); `omega` = angle to the previous substep's direction / h. `gate = clamp((omega - 2.5) / (9 - 2.5), 0, 1)`; `stiff = max(1 - slack, 0.45·gate²)` so Slack blends in without a step; the existing hold spring then does the work. Bench `FX_DRIVE=0.45`. Pass: Behemot Attack off-original ≤ 40° and sharpest turn ≤ 100; stands and walks within 2° and 10% path of step 2. Fail: gain 0.35; then off.

**4. Body from the mesh.** Where: `bodyOf` 1676-1700, mask 488. Start from `fable/plan.mjs` `capsules()` (line 9: per skinned bone, main axis by PCA, radius at the 75th percentile) or Neon `buildBodyCapsules` + `excludeFor` (`r2_tests_2_3_clean.mjs:62-118`). Wrong with them: Neon's skips meshes by texture name (`/gutz|glow|shock|cloud/`), which is a name rule: use layer blend mode and team-glow planes instead. Mine is thin on spikes and horns. Both still let the last-resort push move Behemot's ball 9-13 units in one step. Pass: Tauren gets a body (today none), Behemot's kodo is covered, resting ball not inside (Behemot Stand: 19% of frames inside today, 33% after steps 1-3). Fail: grow radius to the 90th percentile.

**5. Whole-clip route, then physics pulled onto it.** Where: `applySwing` 1497 (two passes), pull inside `step`. Start from Neon `planWholeClipDP` (`r2_tests_2_3_clean.mjs:221-305`, 162 directions, midpoint checks) and the pull in `tune-swing-r2d.mjs:1034-1052` (pull 550, damp 38, links at 25%). Method: pass 1 without body gives the free swing; if no sample or midpoint is blocked, stop (pass 1 is the result). Else search the route, then pass 2 with the pull only where blocked (ramped ±3 samples) and the body as last resort. Wrong with them: straight-chain clearance only; pull too weak on Behemot Spell Slam (10-13% inside, rail 0%); search costs 137-349 ms. Pass: 240/s clearance mark on all attacks and on two bad paths (Gor `-10,35,0`, Neon's Behemot); bend mark; swing kept ≥ 85% of the free swing's path; no single-frame jump over 60°. Fail: where still inside after pass 2, blend the ball onto the route over ±3 samples.

**6. Dips between keys (experiment, not run).** After baking (1538-1554), sample 240/s; where a point between two keys is inside body or floor, turn both keys outward by the depth, up to 3 rounds. Pass: Wolfrider Attack -1 floor ≥ -2 (today -15 at 60/s). Fail: add one key at the midpoint.

**7. Floor rattle (experiment, not run).** Gor Stand - 3 moves at 1683 u/s (original 347; 311 without floor). After the clean-up at 1218-1227, remove only the velocity part pointing into the floor or body. Do not recompute all velocity there: that made it worse (1711 → 2166). Pass: ≤ 700. Fail: leave and list.

**8. Settings and matrix** (below). Fix what a slider breaks; no new behaviour.

**9. Owner's call on the gate.** Show BazokaGuy with steps 2 and 4-5 ungated beside build 14. Never ungate the drive.

## BazokaGuy protection

Identical (frozen check and every sweep2 column): Attack - 3 and Spin on NeonBase and Attack3, head marked and not. May move, owner judges by eye: `BazokaGuy20` Spin. Lurch must stay under 35 anywhere.

## Test matrix

All attack, spell, stand and walk clips of the four rigged models (30 clips), the two bad paths, half and double size, each with: Weight 1 / 13 / 40, Slack 1 / 0.8 / 0.5 / 0.2, Swing 0.6 / 1 / 1.5, Size 0.5 / 1 / 2, Bounce 0 / 0.5, Keep my pose on / off, Stiff chain on / off. Expect: more Weight = slower, wider arcs; less Slack = closer to the hand's line (this is how Gor's raised look is reached); Swing scales the arc; Size keeps clearance; Keep off still starts hanging. Today Bounce 0.5 and Stiff chain off change nothing on these four models: report whether that is still so.

## Run time

Today one build: mean 126 ms, median 89 ms, slowest 402 ms (30 clips, `fable/time.mjs`). Steps 1-3: mean 235, slowest 654. Limit after step 5: median ≤ 350 ms, slowest ≤ 900 ms. If over: search only the blocked span, 92 directions.

## Final checks

`node --test test/tune-swing.test.js`, `node --test test/anim-tune*.test.js test/tune-*.test.js`, `node neon/swing-lab/sweep2.mjs`, the frozen check, the full `measure.mjs` table. Strips (`sheet.sh`) for every attack and spell clip and both bad paths, original above engine. Then build 15 as `neon/NEON-HANDOVER.md` lines 126-136 describe: `pnpm run build`, `node scripts/package.mjs --out D:\Claude\MDLxL\TestBuilds\tune-swing-15` (TEMP/TMP on D:), `TEST FLAIL 15.mdx` plus copies of the four rigged models in `TestBuilds\test-models`, launcher in `_START HERE`, `test/tune-swing.electron.cjs` hidden.

## Still weak, say so

- Gor's originals are held like a mace; the engine will not match them (about 95° off).
- Behemot Attack goes round the side, not over the head as the animator did.
- Tauren Attack - 1 ends with the ball still flying (end lurch 84% at every landing start).
- Two behaviours: keyed and keyless chains.
- Not run by me: `test/tune-swing.test.js` on any change; route + steps 1-3 together; size test with ζ; the settings matrix on the combined changes; steps 6-7; any packaged build.
