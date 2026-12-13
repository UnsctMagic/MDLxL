# Release 0.41.1

Status: completed, published 13 Dec 2026. Merge `1db28347` (PR #739), tag `v0.41.1`.
Owner / consolidator: Claude Code session `local_d76c56c9-eac6-4316-9fbb-bcbdc57c018f`
Updated: 13 Dec 2026

## Goal

- Owner, 7 Dec: 0.42.0 was released by mistake from the Mac session and recalled (PR #734). Ship a
  patch instead: "its just a few extra features and the tune tutorial". "go ahead and do it all".
- 7 Dec plan: main at `2576eb5f` (PRs #727, #728, #729, #732, #733; Mac work from #730 is out).
- Version 0.41.1 (0.42.0 is burned; users who briefly got 0.42.0 are not offered 0.41.1).
- Tune tutorial: LowPolyWorks branch `claude/tune-tutorial` (`D:\Claude\LowPolyWorks-tune-tutorial`),
  rebased on LPW main, plus `dist/mdlxl/releases/0.41.1.json` (`24f19609a`). gh-pages copy prepared
  in `D:\Claude\tmp\rel0411\lpw-ghpages` (branch `claude/gh-pages-0-41-1`, identical blobs checked).

## 13 Dec: final build

- Ships: main at `112b451a` (adds PRs #735, #736, #737, #738), Showcase Open folder, speed fixes
  (`claude/perf-small-batch` `faefaf41`). Out: Tune When (parked on `origin/claude/tune-when`), both flail
  engines, Mac, HD models.
- Release PR #739.
- Flail01 passes; Flail03 differs only in `mounted-spheres` (accepted, 11 Nov).
- New controls clicked hidden in the package (`D:/Claude/tmp/rel0411/check`): Open folder, UV camera lock
  (three mouse buttons and wheel), Hide extras shared and remembered after a restart. No page errors.
- Website: LPW `claude/tune-tutorial` and gh-pages copy `claude/gh-pages-0-41-1` hold the tutorial and the
  finished notes; push them just before publishing. ZIP credits (`claude/credits-and-signup`) stay offline:
  the owner did not name them.

## Regressions the suite found in this release, fixed before shipping

- FX: each pick built the preview twice (speed batch). Fixed in `3e2bc8c2`.
- XFER: choosing another donor moved the result view's camera (PR #727). Fixed in `18ae14bc`
  (`joinKeepsView` on the shared camera; only Transfer sets it).

## Release standard

| # | Result |
| --- | --- |
| 1, 2 | CI green on PR #739 |
| 3 | `default all` (323) on `95564a06`: 296 pass, 8 skip, 19 other. Affected tests rerun on the app code of `18ae14bc` (no app change since). All classified below |
| 4 | no-gpu-warp 23/27 (bone-tools, citadel-studio, particle-picture, showcase), slow-cpu 25/27 (bone-tools, citadel-studio), hidpi 24/27 (bone-tools, citadel-studio, particle-picture); each measured the same on 0.41.0 on 13 Dec |
| 5 | Footman sweep: 997 clicks, 0 errors, 0 freezes, 0 failed Undo, 0 stuck, 0 unreached; 30 dead judged correct (Reset view/Fit already there, blocked file pickers, menu items with nothing to act on). Global Sequence Manager has no menu entry on the footman. FX click sweep on the fixed FX code: 16,357 clicks, 0 failures |
| 6, 7 | Open folder, UV camera lock, shared Hide extras clicked hidden; `transfer`, `transfer-tune`, `uv-*`, `fx-*` pass |
| 8 | Save/reopen tests in `default all` pass |
| 9 | Six languages; no new PDF guides |
| 10 | See Publishing |
| 11 | Flail01 passes; Flail03 differs only in `mounted-spheres` (accepted) |

### Non-passes of `default all`

| Tests | Class |
| --- | --- |
| bone-tools, citadel-studio, fx-emitter-options, manager-menu-hotkeys, particle-picture, particle-world-effects (900 s timeout), toolbar-modes, performance-plumbing | Pre-existing: same failure measured on the 0.41.0 package on 13 Dec |
| particle-prototype | Stale grab point (width handle moved to the Y side with PR #729), fixed; then stops at the same later step (no Play button, the preview already plays) as 0.41.0 |
| fx-responsiveness, fx-uv-click-threshold, transfer | Real regressions above, fixed, pass |
| material-presets, transfer-tune, uv-controls, uv-grabthrough, uv-preview-visibility | Stale tests for owner-ordered changes, updated, pass |
| particle-library-copy, particle-library-previews | Interference from parallel runs; pass alone |

`transfer` freeze check: one click took 204 ms (limit 200) beside two other runs; 28-56 ms on two reruns alone.

Skipped: ai-live, ai-live-tabs (need a signed-in AI), model-maker-reference-study (manual), particle-library-indexing
(needs a copied profile), particle-performance (needs an old baseline), transplant-autofix (feature removed in
PR #699), updater-bootstrap (needs the 0.20.1 ZIP), updater-release-gate (manual; updater unchanged since 0.41.0).

## Publishing

- CI ZIP SHA-256 `301f2102227b1a5e1ac83cd070c9554f5e5b0fe35e15f0e3eb03b2495c1b6c5c`; the public download matches.
- 15 packaged tests on the CI ZIP pass. `updater-packaged` is flaky: one 30 s restart timeout, then two passes alone.
- FFmpeg source ZIP reused from v0.41.0 (SHA-256 `01b14874...`). Updater gate skipped: updater, installer and package
  layout unchanged since 0.41.0.
- Website: LowPolyWorks PR #113 (`cf1f1192`), gh-pages `90c7769ee`; all 68 files compared with the live site.
- Discord announcement run 49106469228 succeeded; the post holds the whole release text.
- Not published: ZIP credits (`claude/credits-and-signup`). Parked: `claude/tune-when`, both flail engines.

## Left over

- `toolbar-modes`: a window closed while it is still opening can show "The interface could not finish drawing". Also in 0.41.0.
- Stale tests that fail since 0.41.0 or earlier: bone-tools, citadel-studio, fx-emitter-options, manager-menu-hotkeys,
  particle-picture, particle-prototype (Play step), particle-world-effects (needs more than 900 s), performance-plumbing.
