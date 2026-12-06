# Release 0.41.0

Status: completed. Release PR #725 merged as `3554208f`; `v0.41.0` published 6 Dec 2026
Owner / consolidator: Claude Code session `local_7008a73d-b6a2-4910-96bf-cd134498b90e`
(started by `local_44e44ea3-04d9-4fcf-9a6f-54e6e4c359aa`, which checks hourly)
Updated: 6 Dec 2026

## Goal and completion criteria

- Owner, 5 Dec: "start a new agent to streamline release including the AI fix. this is an overnight
  release, im going to sleep ... Include a PDF for the two new features: Tune, Make. all the way to
  release with garithos." His "release" covers every online step: release PR, LowPolyWorks site PR +
  gh-pages copy, tag, publish, Garithos post. New test failures: fix, then release.
- Ships: everything on `main` up to `9bbee482` (PRs #704–#724, including XFER Tune #722, Model Maker
  #723 and XFER no-bloat #724, which the parent session confirmed ships as merged), plus the AI fix
  `98dd9810` (cherry-picked; `4db38c77` version bump not taken).
- Out: HD models (`claude/hd-editing`), anything not on main.
- `claude/main-test-failures` (`f03a927e`, `1d632fab`): include only if release QA shows those tests
  failing on main. Decision recorded below.
- New PDF guides, six languages each: `MDLxL-0.41.0-Tune-Guide-*` and `MDLxL-0.41.0-Make-Guide-*`
  (names decided below), plus the Bone names on hover toggle guide from
  [next release items](next-release-items.md).
- Done: `MDLxL 0.41.0` published with both guides, six-language notes, LowPolyWorks shows 0.41.0,
  Garithos post delivered and checked, shipped sessions archived, this note completed.

## Revision and local state

- Branch: `claude/release-0-41-0-a6a295`, worktree `.claude/worktrees/wonderful-poincare-3c04b1`
  (node_modules junction to the main checkout).
- Base: origin/main `9bbee482`; `50978895` AI fix cherry-pick; `07b5254e` version 0.41.0 + README.
- Work folder on D: `D:\Claude\tmp\rel041` (PR list, guide generator, screenshots).

## Resume checklist

- [x] Read AGENTS/CLAUDE/RELEASING/QA kit/AUTO_UPDATES/next-release-items
- [x] Cherry-pick AI fix; version 0.41.0; README
- [x] Build + package `out/pkg` (log `out/build-package.log`); copy for pictures `D:/Claude/tmp/rel041/pkg-shots`
- [x] Main CI red since #718/#722: `test/model-maker-animations.test.js`, `test/pose-ik.test.js` (two Footman
      bracket tests) read the private Footman with no skip; `46a08ef9` makes them skip without it
- [x] Full packaged suite `default all`; then `no-gpu-warp`, `slow-cpu`, `hidpi` core; then click
      sweep footman (one chain: `D:/Claude/tmp/rel041/run-suite.ps1`, progress `out/qa-chain.log`,
      per-step logs `out/qa-*.log`; resume a stopped step with `SUITE_RESUME=1`); flail regression
- [x] Classify non-passes against a 0.40.4 build (`.claude/worktrees/v0-40-4-check/out/pkg`)
- [x] Six-language notes `docs/RELEASE-0.41.0*.md` (EN written: body 3,783 of 4,096 with both guides)
- [x] Guides `MDLxL-0.41.0-Tune-Guide-<LANG>.pdf` (14 pages; last three = Bone names on hover) and
      `MDLxL-0.41.0-Make-Guide-<LANG>.pdf`. Pictures: `D:/Claude/tmp/rel041/shots/{tune,make}/<lang>`
      (scripts `tune-shots.cjs`, `make/make-shots.cjs`, run hidden by `run-tune.ps1`); text
      `D:/Claude/tmp/rel041/guides/text/<guide>.<lang>.json`; PDF `guides/build-guide.cjs <guide> <lang> <out.pdf>`.
      `scripts/release-material.mjs` knows Tune-Guide and Make-Guide titles
- [x] `node scripts/release-material.mjs 0.41.0 D:/Claude/tmp/rel041/material`
- [x] Release PR, CI green, merge, verify on main
- [x] Tag v0.41.0, draft workflow, FFmpeg source zip, body links, test CI ZIP
- [x] LowPolyWorks `dist/mdlxl/releases/0.41.0.json` on main + `mdlxl/releases/` on gh-pages
- [x] Publish, verify ZIP sha256, releases/latest, site, Discord post
- [x] Archive shipped sessions; mark next-release-items done; complete this note

## Findings and decisions

- PR #724 already on main at start; parent session: ship it.
- Updater gate skipped: since v0.40.4 only `scripts/package.mjs` changed, and only for Mac builds (Windows layout, updater and installer unchanged). `electron/ffmpeg` unchanged: reuse the v0.40.4 FFmpeg source ZIP.
- Guides: 14-page Tune guide (pages 12-14 = Bone names on hover toggle), 10-page Model Maker guide, six languages each; release body 3,805 of 4,096 characters. Guide builder and texts: `D:/Claude/tmp/rel041/guides`.
- Next release items marked done (shipping in 0.41.0); README row removed.

## Online steps (6 Dec)

- PR #725 CI green, merged `3554208f`; main CI green after merge. Tag `v0.41.0` on it; Draft release workflow attached both
  guides in six languages; FFmpeg source ZIP copied from v0.40.4 (sha256 `01b14874…`, unchanged).
- CI ZIP sha256 `6aa3f0c6…` matches its .sha256 and the public latest download; key tests on it pass (startup,
  transfer-tune, model-maker, ai-notes, ai-questions, rotate-settings, bone-appearance, model-tabs, save-extents).
- LowPolyWorks PR #112 merged (`122ad1ab`); gh-pages `36c68319`. Site shows v0.41.0 with all six languages (13 notes each).
- Published as latest; Discord post titled `MDLxL 0.41.0`, 3,804 characters, identical to the release body (not truncated).
- Archived shipped sessions still open: XFER no-bloat (#724), Model Maker (#723), macOS (#704). Left: the parent
  session `local_44e44ea3` (#722, still in use) and this session (left for the owner). #718 also names Codex Astra
  (`codex/pose-ik-smoothing`): Codex archives its own task.

## Release standard

| # | Result |
| --- | --- |
| 1 | Package from the release branch (`out/pkg`); CI on the release PR |
| 2 | Compatibility tests pass. Source 5336: 5306 pass, 9 skipped, 21 fail: 20 XFER transplant engine tests that need the private models (skip in CI, same as 0.40.3) and one stale VIS check, fixed in `deb104dd` |
| 3 | Full packaged suite (default, 322 tests) run once: 304 pass, 7 skip, 10 fail, 1 timeout; every non-pass classified below |
| 4 | no-gpu-warp, slow-cpu, hidpi core: only already-broken failures (slow-cpu particle-workflow passed on rerun) |
| 5 | Click sweep footman: 1012 clicks, 0 crashes, 0 freezes, 0 failed Undo, 0 stuck; 32 dead judged correct (Reset view when already reset, file pickers, empty-state menu items) |
| 6–7 | Changed features covered by their packaged tests with real input (transfer-tune, model-maker, rotate-settings); preview rotation tests pass |
| 8 | Save tests in the suite pass |
| 9 | Six-language notes; both guides looked at page by page in all six languages; body checked at draft |
| 10 | CI ZIP and public SHA-256 checked at publish |
| 11 | Flail regression: Flail01 passes; Flail03 differs only in mounted-spheres (owner rule, 11 Nov) |

## Non-passes

- Already broken (fail the same way on the 0.40.4 build): bone-tools, citadel-studio, fx-emitter-options,
  manager-menu-hotkeys, particle-picture, particle-prototype; particle-world-effects timeout (same since 0.39.0);
  no-gpu-warp showcase (software renderer has no multisampling).
- Stale tests, fixed in `deb104dd`: rotate-settings (Simplified rotate, owner 4 Dec: tall rings turn with up/down,
  never circle, MDLxL preset has no handle rim), vis-mdlvis-mode (AI button fix added two props),
  particle-library-previews (the open starter effect autosaves into My work; code unchanged since 0.40.4;
  passes after), model-maker-reference-study (manual study-folder check; now skipped in packaged runs).
- XFER known issue: transfer freeze check (one click 320 ms while a transplant builds; 310 ms in 0.40.3).
- Skipped: AI live/real-use (opt-in), particle-performance, particle-library-indexing, updater gates,
  transplant-autofix (removed by design in PR 699), model-maker-reference-study.
- `claude/main-test-failures` not included: the FX test it fixes (surface-effects) passes on main.

Not covered: Warcraft III itself; looks and feel (owner's hand test).
