# Fable on Neon's review (13 Dec 2026)

All reruns are on my scratch copy (`D:\Claude\tmp\flails\fable\`, results `out\*.txt`). Neon's planner was copied
unchanged into my bench (`neon_plan.mjs`): both planners get the same free swing, body and measures.

## 1. Where we agree

- Unkeyed chains start and end as a pole. Keep the pose only when the chain has keys; otherwise a settled, clear hang.
- `bodyOf` misses most of these bodies. Build the body from the mesh, one capsule per skinned bone.
- Pushing out frame by frame cannot make a path: with a full body the clipping goes but the turns jump.
- Sizes and times are fixed to BazokaGuy. Stiff chain is idle at defaults and pulls to the pole below 100 % Slack or Swing.
- The measures miss the pole pose, spinning walks and anything between keys.

## 2. Tested disagreements and what I missed

| Point | My rerun | Verdict |
|---|---|---|
| Stage-5 velocity mismatch (Gor Stand - 3, 1711 u/s) | No floor: 311 (original 347). Velocity taken from the final positions: worse, 2166; Wolfrider Walk 235 to 977; Gor Attack Slam 885 to 1682. | Neon on where. Mechanism and fix **not proven**. |
| Warm-up rounds, low damping | 2 rounds not 8: Tauren Walk 1506 to 831, Walk Fast 1067 to 447. Start hanging: Tauren Walk 470 (original 489). Damping 0.3: Walk Fast 222 (251), Gor walk path 146 (146), Gor Attack Slam 730 (723). | **Neon.** |
| Hand smoothing | Set to 0: Gor Attack - 3 lowest point -13 to +7, Wolfrider Attack -1 -15 to -4; Behemot Attack worse, -3 to -10. | **Neon**, mixed on floors. See section 3. |
| 30 fps baking | Wolfrider Attack -1 lowest point -3.3 on the keys, -15.3 between. Tauren gap +1.4 on keys, -6.8 between. Behemot Attack only -3.5 to -4.7 (Neon's -13.6 not reproduced). | **Neon.** |
| Weight | Keep off, Wolfrider Attack -2: path 1370 (weight 4), 1160 (13), 352 (20). | **Neon**: mostly idle, but can flip the loop. |
| Attacks as loops | Not rerun. | Neon is more exact: some loop, some end anywhere (Behemot 213 off). |
| `bodyActive` | All capsules forced on: all 25 clips identical. | Not a cause here. |
| Swing sense from the free swing | Fed my free swing (hand smoothed), both planners trail on Behemot Attack (-92, -87, -84). Neon's own prototype (real hand) leads: -57, +78, +80 (original +10, +58, +63). | **Neon**, if the free swing uses the real hand. |

### Neon's whole-clip search against one side per crossing (same bench)

| | Neon's search | My one-side planner |
|---|---|---|
| Swing kept, six attacks | 49-85 % | 84-101 % |
| Sharpest change of turn per sample | about half the free swing's (Tauren 42° against 91°) | same or worse (Tauren 110°) |
| Left inside before the last hard push | 0-0.2; Wolfrider Attack -1 23.3 | 0-1.7 |
| Bad hand path (flail hung 35 units toward Gor's middle, three attacks) | 0-3.9 left, 0 % inside, 38-44° (free 87-118°), swing kept 58-72 % | fails Attack - 1 (45.7 left, 13 % inside); 158° on Attack - 3 |

- On the bad path Neon's search wins clearly. Mine has no answer when no single direction clears a whole stretch.
  **I withdraw one-side-per-crossing as the route finder.**
- Neon's result is **on rails at the strike**. Tauren Attack - 1, turn per sample: free 56, 47, 91, 61, 68, 83, 69;
  Neon 22, 13, 30, 28, 30, 40, 35. Spell Slam keeps 49 %. In the strip (`pics\pS_pV-Tauren-Attack1-0.25.png`, 636 ms)
  the flail stands upright off the stick's tip; the original and the free swing fling it out sideways. The cause is
  the 50 rounds of neighbour averaging after the search, not the search.
- Fast passes are settled by neither: mine adds jerk, Neon's removes the strike.
- Neon's prototype does not rest at the ends: Behemot Attack is 52° from hanging on the first and last frame.

## 3. Where my review was wrong or weak

1. **Finding 4 had the wrong cause.** I blamed ignoring the hand's turn and pointed at Slack. The ball trails because
   the hand is smoothed over 26 ms. With the real hand, plain physics goes overhead on Behemot Attack (147° at 455 ms,
   original 174°) and lands in front (+80, +78); smoothed it reaches 100° and stays behind. "Follow the hand's turn"
   leaves my proposal.
2. I tried only more smoothing (70, 120 ms), never none, and wrote that 26 ms "does nothing". It does harm.
3. Walks: numbers only, no cause. My 8000 ms settle was a patch; the fault is settling from the upright pole.
4. I missed the floor rattle on Gor Stand - 3 and the dips between keys. My planner checks keys only.
5. "Weight cancels out" and "Keep off makes attacks loop" were too flat.

## 4. Open points

- **Gor Attack Slam still trails** at 82-245 ms with the real hand (-82, -91; original +92, +97). The owner should
  look at both strips.
- **Strike on rails.** Use Neon's search only for the route, then rerun the physics pulled onto it (Neon lists this
  option). Pass: swing kept 90 % or more, strike turn per sample within 15 % of free, nothing inside at 240 fps. Not run.
- **Floor rattle.** Remove only the into-the-floor part of the velocity after stage 5. Pass: Gor Stand - 3 under 450,
  Wolfrider Walk stays 235. Not run.
- **BazokaGuy.** Real hand, damping 0.3 and start-hanging each change its Spin (fastest per frame 73 to 77, 59 to
  46, 73 to 69). Attack - 3 not run. Gate by "chain has keys", or show the owner.
- **Capsule size and what to leave out** (Neon: 88th percentile, whole arm; mine: 75th, hand only). Not compared.
