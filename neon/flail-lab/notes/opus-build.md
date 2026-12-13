# Tune Swing build 15: what was built (Opus, 13 Dec 2026)

Branch `neon/tune-swing`, local only. Build `D:\Claude\MDLxL\TestBuilds\tune-swing-15`. Pictures (original above engine): `D:\Claude\tmp\flails\opus\pics\cmp-final-*.png`, bad paths `cmp-b1final-*` and `cmp-b2final-*`.

**In short:** 23 of 30 clips missed a mark in build 14, now 11. Attacks sit 52 degrees from the hand-made ones on average, was 87. BazokaGuy's Attack - 3 and Spin are identical to build 14 on both files (difference 0, 8 of 8).

## Steps

| Step | Commit | State | Result against its mark |
|---|---|---|---|
| 0 bench | 3e3cef18 | done | - |
| 1 hang at both ends | a0666c03 | done | Behemot Attack ends 163 -> 4 degrees (mark 25) |
| 2 size | d8aa2133 | **misses its mark** | half / twice the size differ 3 / 4 degrees on average (mark 3). Most clips 0-1; Gor walk 18-21, Gor Stand - 3 44-73. Attacks 68 off after this step (mark 66) |
| 3 hand drive | 876770f0 | half passed | Behemot Attack 29 off (mark 40), but sharpest turn 145 (mark 100). Plan's numbers (0.45, 2.5-9) were the best of 5 tried |
| 4 body from the mesh | f35c2feb | done | Tauren and the kodo have a body; no ball inside at rest |
| 5 way round the body | 82191554 | done with fallback, **one mark missed** | no clip more than 5 units deep, bad paths -2 or better. The "no jump over 60 degrees" mark fails: Gor Attack - 1 79, Tauren 76, Slam 69, Attack - 3 65, Behemot and Gor Attack - 2 61; bad paths up to 130. Build 14: up to 123 |
| 6 dips between keys | ef91cd8f | done | Wolfrider Attack -1 floor -17 -> +1 (mark -2) |
| 7 floor rattle | 9ed5163c | done, other method | Gor Stand - 3 1711 -> 374 u/s (mark 700). The plan's method alone did nothing (2269) |
| 8 settings | aa9f361c | done | below |
| tests / note | 801b8db1, 1096cdf3 | done | 5 new tests, all fail on build 14's engine |

The commits stack: take them out from the end backwards. Steps 3-7 were each measured while being built, but not run through the test suite one by one; the final state was.

## Where I left the plan

- Flail rules apply per chain, only to a chain ending in a ball with no keys of its own in the clip. Everything else stays build 14.
- Step 5: plain contact runs first and the route only where that fails (or the ball whips round at the end). It kept more of the natural swing.
- Step 4: one capsule per bone holding 80% of its skin (plan 75%, fallback 90%).
- Step 7: the chain goes slack while the ball lies under a hand too low to hang it from.
- Step 8: Slack and Swing count from hanging. From the modelled pole, lower Slack stood the flail upright.
- Drive, laid route and dip repair only for a flail with one ball. With three balls the drive squeezed them together: BazokaGuy20's Spin had one step of 211 units. Now 84, build 14 had 106.

## All clips, build 14 / build 15

Off = degrees from the hand-made clip; rest = degrees from hanging, first,last; ball = closest to the body in units, minus is inside; step = biggest turn in 1/30 s.

| Clip | off | rest | ball to body | ball to floor | top speed | step | end lurch % | still misses |
|---|---|---|---|---|---|---|---|---|
| Behemot Stand | 4 / 4 | 3,3 / 6,6 | -12 / -3 | 13 / 13 | 85 / 51 | 1 / 1 | 1 / 1 | - |
| Behemot Stand - 2 | 13 / 8 | 5,5 / 7,7 | -14 / -2 | 4 / 2 | 204 / 202 | 3 / 3 | 4 / 2 | ball in -2 (orig -0, limit -6) |
| Behemot Walk Fast | 45 / 29 | 53,53 / 22,22 | -18 / 0 | 13 / 14 | 1067 / 354 | 16 / 4 | 18 / 5 | - |
| Behemot Attack | 106 / 29 | 163,164 / 4,4 | -6 / -5 | -5 / -1 | 3291 / 3236 | 50 / 61 | 15 / 9 | floor -1 |
| Behemot Spell Slam | 98 / 38 | 158,158 / 3,3 | 86 / 1 | 169 / 27 | 2079 / 2277 | 20 / 27 | 25 / 33 | - |
| Behemot Hold- Walk | 80 / 82 | 27,27 / 28,28 | -18 / 10 | -1 / -1 | 602 / 592 | 10 / 9 | 16 / 3 | floor -1; energy 592 vs 0 |
| Wolfrider Stand | 6 / 3 | 5,5 / 0,0 | -2 / 1 | 26 / 26 | 24 / 13 | 1 / 0 | 1 / 0 | - |
| Wolfrider Walk | 7 / 23 | 11,11 / 30,30 | -5 / -2 | 3 / 13 | 235 / 267 | 3 / 8 | 10 / 11 | - |
| Wolfrider Spell | 81 / 7 | 126,126 / 0,0 | -1 / 1 | 46 / 27 | 1428 / 140 | 47 / 3 | 3 / 3 | bend mean 0.7 |
| Wolfrider Attack -1 | 106 / 33 | 126,126 / 0,0 | 1 / 4 | -17 / 1 | 3311 / 2372 | 89 / 53 | 8 / 10 | - |
| Wolfrider Attack -2 | 102 / 37 | 126,126 / 0,0 | -7 / 0 | 65 / 15 | 2383 / 3108 | 67 / 59 | 17 / 17 | - |
| Gor Stand -1 | 119 / 118 | 2,2 / 1,1 | 12 / 13 | 43 / 43 | 14 / 14 | 1 / 1 | 0 / 1 | - |
| Gor Stand - 2 | 96 / 81 | 41,41 / 70,70 | -5 / 9 | 6 / 13 | 258 / 230 | 17 / 13 | 12 / 7 | - |
| Gor walk | 91 / 108 | 121,121 / 54,54 | 0 / -3 | 41 / 42 | 595 / 185 | 30 / 16 | 54 / 15 | ball in -3 (orig 17, limit -3) |
| Gor Stand Ready | 121 / 123 | 29,29 / 23,23 | 6 / 27 | 60 / 57 | 152 / 113 | 11 / 8 | 17 / 6 | - |
| Gor Attack - 1 | 67 / 89 | 161,159 / 13,16 | -9 / 4 | 1 / 3 | 3056 / 2945 | 97 / 79 | 6 / 6 | bend mean 2.8 |
| Gor Attack - 2 | 71 / 83 | 161,161 / 13,13 | -9 / 10 | -8 / 7 | 3905 / 3307 | 122 / 61 | 33 / 48 | end lurch 48; jerk 154 > 116 |
| Gor Attack - 3 | 78 / 91 | 161,161 / 13,13 | 0 / 3 | -13 / -3 | 2789 / 2380 | 95 / 65 | 29 / 13 | floor -3 |
| Gor Attack Slam | 64 / 99 | 161,161 / 13,13 | 13 / 8 | 10 / 11 | 885 / 979 | 42 / 69 | 8 / 11 | - |
| Gor Spell | 81 / 69 | 161,161 / 13,13 | -7 / 2 | 61 / 65 | 2633 / 2652 | 100 / 42 | 32 / 46 | end lurch 46; jerk 125 > 122 |
| Gor Stand - 3 | 80 / 56 | 40,40 / 12,12 | -4 / 19 | -12 / -1 | 1711 / 374 | 123 / 21 | 12 / 16 | - |
| Gor Portrait Talk - 1 | 91 / 111 | 3,3 / 40,40 | 6 / 15 | 0 / 7 | 9 / 43 | 1 / 3 | 1 / 4 | - |
| Gor Portrait Talk - 2 | 91 / 110 | 3,3 / 40,40 | 5 / 9 | 0 / 4 | 9 / 172 | 1 / 11 | 1 / 1 | energy 172 vs 0 |
| Tauren Stand - 1 | 9 / 9 | 2,3 / 2,2 | 22 / 22 | 20 / 20 | 40 / 39 | 1 / 1 | 2 / 2 | - |
| Tauren Walk | 91 / 25 | 128,129 / 19,19 | 17 / 16 | 34 / 22 | 1506 / 443 | 47 / 6 | 64 / 8 | - |
| Tauren Stand Ready | 10 / 9 | 3,3 / 0,0 | 63 / 66 | 74 / 74 | 21 / 15 | 1 / 0 | 1 / 1 | - |
| Tauren Attack - 1 | 81 / 40 | 140,138 / 0,0 | -7 / 7 | -33 / -1 | 5685 / 5915 | 84 / 76 | 57 / 51 | end lurch 51 |
| Tauren Stand Hit | 111 / 9 | 140,140 / 0,0 | 116 / 56 | 124 / 54 | 431 / 271 | 10 / 9 | 19 / 15 | - |
| Tauren Portrait Talk - 2 | 10 / 9 | 5,5 / 0,0 | 64 / 66 | 96 / 96 | 28 / 20 | 1 / 1 | 1 / 1 | - |
| Tauren Portrait Talk - 1 | 10 / 9 | 5,5 / 0,0 | 64 / 66 | 96 / 96 | 28 / 20 | 1 / 1 | 1 / 1 | - |
| Gor Attack - 1 (bad path) | 72 / 84 | 161,159 / 15,23 | -10 / -2 | -7 / 0 | 3361 / 3444 | 85 / 130 | 5 / 5 | - |
| Gor Attack - 2 (bad path) | 65 / 69 | 161,161 / 15,15 | -10 / 1 | 7 / 50 | 2891 / 2911 | 105 / 106 | 37 / 33 | jerk 121 > 116 |
| Gor Attack - 3 (bad path) | 73 / 89 | 161,161 / 15,15 | -9 / 0 | -12 / -1 | 2779 / 2475 | 97 / 59 | 43 / 41 | end lurch 41; jerk 158 > 101 |
| Gor Attack Slam (bad path) | 73 / 74 | 161,161 / 15,15 | -8 / 2 | 12 / -1 | 932 / 1014 | 49 / 25 | 11 / 20 | jerk 45 > 31; floor -1 |
| Gor Spell (bad path) | 71 / 82 | 161,161 / 15,15 | -3 / 0 | 44 / 59 | 2083 / 2200 | 81 / 99 | 19 / 32 | - |
| Behemot Attack (bad path) | 122 / 46 | 163,164 / 0,0 | 61 / 0 | 143 / 12 | 2968 / 4117 | 37 / 88 | 13 / 3 | - |

Run time per build: mean 132 -> 285 ms, middle 94 -> 220, slowest 385 -> 747 (limits 350 and 900). The Behemot bad path took 865.

## Settings matrix (final engine)

- Attacks rest within 20 degrees of hanging at every setting except Size 0.5 (23), Size 2 (39, the big ball leans on the leg) and Keep my pose off (159, it has no landing).
- Biggest single step: 79 as set; Weight 40 125, Slack 0.5 110, Slack 0.2 101, Swing 0.6 111, Swing 1.5 100.
- Size 0.5: ball 16 into the body, 23 into the floor (the bench measures the ball as drawn, so part of that is expected), and Behemot Hold- Walk rattles at 2157 u/s.
- Bounce 0.5 and Stiff chain off still change nothing on these four models.

## What still looks wrong

- Behemot Attack (`cmp-final-Behemot-Attack.png`): in the wind-up the ball trails in front; the original lets it hang behind. The strike lands about one picture late.
- Behemot Hold- Walk (`cmp-s15-Behemot-HoldWalk.png`): hangs and sways beside the kodo; the original holds it out stiff and still.
- Gor Attack - 1 (`cmp-final-Gor-Attack1.png`): one 79 degree flick as the hand stops, and the ball is above the hand at the strike.
- Gor Attack - 2 and Spell: the last frames move faster than the mark (48 and 46%, mark 35). Part of it is the hand's own speed.
- Gor Attack - 3: ball 3 into the floor. Gor walk: ball 3 into the body for a moment.
- Tauren Attack - 1: end lurch 51% (the original has 72), and a 76 degree step.
- BazokaGuy20 Spin: its last steps are 35-80 units, so the plan's 35 is missed; build 14 had 66-83. Please judge by eye.
- A swing saved and the model reopened counts as keyed, and then behaves like build 14.

## Checked

Tune tests 57 pass, 0 fail, 1 known to-do. `sweep2` identical to build 14. All on the final code, which is the code in the build. Packaged build, hidden: 24-step click test, and all four rigged models marked, previewed, saved and read back, zero errors. Their first runs failed because my script clicked balls outside the view; the app was not at fault.

**Not run:** step 9; the full source and packaged suites; hand-testing or a look in the game; the plan's "85% of the free swing's path" mark.
