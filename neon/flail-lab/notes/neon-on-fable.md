# Neon on Fable's Review

Cross-check of `fable-review.md` via `r2_tests_1_4_5.mjs`, `r2_tests_2_3_clean.mjs`, `fable\keys.mjs`, and strips `r2v2-*.png`, `r2-Behemot-BadPath.png` (`D:\Claude\tmp\flails\neon\`). No repo edits.

## 1. Where we agree

Keyless flails stick erect via `keepPose` (`1493`); `samePose` loops attacks (`1710-1713`); `1200 ms` settle under-settles Behemot (`1351`); `bodyOf` misses 80–100% of WC3 meshes/mounts (`1676-1700`); `ANCHOR_SMOOTH_MS = 26` solves around a hand 27–44 units away; fixed constants break across sizes; single-frame reactive pushes fail; changes need a BazokaGuy gate (`sweep2.mjs`, build 14).

## 2. Disagreements and missed findings, tested

- **Hand-turning drive & inheritance — Fable is right; my search inherits trailing.** From a settled hang, free swing lags: Behemot Attack `ball.x - hand.x` (364–636 ms) is `[+11,-118,-112,-107]` (`maxUp 100°`) vs original `[-48,+13,+77,+83]` (`174°`); Gor Attack Slam `[-23,-25,-10,+18]` vs `[+39,+43,+52,+54]` (`122°` off). Path searches built on that free swing inherit the lag. Scale-normalized gravity (`g ∝ L`) lifted Behemot to `160°` (~90 ms late). Gated turn drive (`0.35–0.45`, `|ω_hand| > 2.5 rad/s`) swung Behemot overhead (`148°`, `dx [+48,-87,+47,+96]`, off-orig `52°→41°`), cut Gor Attack Slam `122°→64°`, and kept stands `0–4°`. *Catch:* bind-pole pull lifted `Tauren Walk` (`25°→92°`) and disrupted BazokaGuy (`Attack - 3` diff `59.6`, `Spin` `66.8`, speed `2908→2024`).

- **Per-crossing vs. whole-clip DP, physics vs. rail, bad path — Split decision.** Across all five strips, **Fable's Step 5 (corridor-guided XPBD) beats my kinematic rail (`DP+rail`) by eye**: `DP+rail` stays stiff (`bend 0.0°`), shoves Behemot Attack sideways like a rod at 455 ms, and spikes Wolfrider Attack -1 to `146°`, while guided XPBD keeps curved links (`bend 4–14°`) and weight. Between **per-crossing (`perCross+XPBD`)** and **whole-clip DP (`DP+XPBD`)**, each wins a regime:
  - *Per-crossing wins clean/single crossings:* `0–15 ms` vs `145–373 ms`, leaves `Tauren Attack - 1` untouched (`detStep 1`, `turn 51°` vs DP's `54`, `191 ms`), and keeps `Gor Attack Slam` smoother (`49°` vs `66°`).
  - *Whole-clip DP wins multi-crossing/bad paths:* on `Wolfrider Attack -2`, `perCross+XPBD` snapped `162°` vs DP's `54°`; on `Behemot Spell Slam`, DP beat it (`113°` vs `135°`, `gap -9` vs `-14`). On a **bad Behemot hand path** (`r2-Behemot-BadPath.png`, arm sweeping +65 across rider chest; free `in 23%, gap -21`; reactive `sp 7605`), `perCross+XPBD` cleared pass 1 then **flipped over the rider's head on return (727–909 ms, `gap240 -19`, `detStep 74`)**. `DP+XPBD` held one smooth right-side arc (`in 0%`, `gap240 -5`, `sp 3561`, `bend 5.2°`). Both still hit Behemot's last-net capsule (`netPush 9.4–13.2`).

- **Fast passes (Wolfrider Attack -1, Tauren Attack - 1) — Flips fixed; sub-frame dips remain.** Midpoint checks kept sides consistent (`Wolfrider Attack -1`: `perCross+XPBD` `80°, in 0%`; `DP+XPBD` `104°, in 3%`; `Tauren Attack - 1` cleared body at `gap +35..+36`, `51–56°`). Yet 30 fps SLERP still dipped `Wolfrider Attack -1` to `fl240 = -12..-14`.

- **Half/double size — Fable is right; dimensionless scaling fixes it.** Current engine drifts `19.5–46.2°` mean (`max 169°`) at `0.5x/2x` and `72°` at `4x`. Scaling `g ∝ L`, `drag ∝ 1/L`, and thresholds `∝ L` (`L_ref = 55.6`) cut drift to **`0.0°` on Behemot Attack**, `0.0–0.6°` on Wolfrider, and `0.2–2.3°` on Gor (`r > 1` culling at `0.5x`), moving `BazokaGuy Attack - 3` only `0.74`.

- **Landing start (`48%` vs. hand stop) — Partly Fable, partly wrong.** Fixed `48%` chokes follow-through when hands slow at `59–82%` (`Wolfrider Attack -2`, `Tauren Attack - 1`, `Gor Attack - 3/Slam`). **Waiting for hand stop fails when hands never stop:** `BazokaGuy Attack - 3` ends at `43%` of peak speed; delaying `guideFrom` to `70%`/`85%` spiked lurch `22.2→39.2→54.1` (breaking `< 35`); `Behemot Spell Slam` (`tail 49%`) doubled lurch `13→25` at `78%`; `Gor Spell` jumped `2→26` at `56%`. Start landing post-peak with a runway cap.

- **Sparse arm keys vs. walks/stands.** `fable/keys.mjs` confirms Behemot/Wolfrider arms use 5–7 linear keys (`40–553 ms` gaps) vs BazokaGuy's `33 ms`, explaining hand-corner turns. Conversely, Fable missed Stage-5 teleport jitter (`Gor Stand - 3`, `1711 u/s`), inverted-settle resonance (`Tauren Walk` 720° spin), `bodyActive` disabling capsules, and 30 fps SLERP dips.

## 3. Where my review was wrong or too weak

- **Missed Cause 7 (hand-turning drive):** I saw fist flails lack shaft sweep, but missed that settled-hang free swing lags 118 units on Behemot Attack; my Round 1 prototype went overhead only via DP over the kodo.
- **Built a stiff kinematic rail:** Baking directions (`bend 0.0°`) looked wooden beside Fable's guided XPBD.
- **Blamed engine turns without checking arm key density** (`fable/keys.mjs`).
- **Misused `BazokaGuy_accepted.mdx` as a numeric target** (no `Attack - 3`; Spin differs 71–82 units from build 14) and missed that `settle 8000 ms`, `startDown`, and `scaleInv` branch-shift chaotic `BazokaGuy20 Spin` (`diff 45–59`).
- **Skipped a `0.5x/2x` test**, accepted fixed `46%/48%` landing, and overclaimed `Weight` coupling where single-ball mass cancels under gravity.

## 4. Open points and experiments to settle them

1. **Safe hand-turn drive:** Test tangential-impulse or higher-threshold wrist drive (off on keyed/swivel chains) across Behemot Attack, Gor Attack Slam, Tauren Walk, and BazokaGuy: lead strikes without lifting walks or hurting Spin.
2. **Hybrid routing & kodo clearance:** Test per-crossing fast-path for single crossings with DP fallback for multi-crossing/bad paths, plus stronger pull and spike-covering capsules (`netPush ≈ 0`).
3. **Adaptive landing runway:** Test post-peak landing capped at ~65–70% across all 11 attacks and `BazokaGuy Attack - 3` (`lurch < 35`).
4. **Sub-frame dips:** Test 60 fps midpoint key insertion for `Wolfrider Attack -1` (`fl240 >= 0`).
5. **Full BazokaGuy gate:** Run `sweep2.mjs` (20-run suite) and `test/tune-swing.test.js` on combined changes (neither ran in Round 2).
