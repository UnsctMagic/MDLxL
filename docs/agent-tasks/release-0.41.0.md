# Release 0.41.0

Status: active (overnight, unattended)
Owner / consolidator: Claude Code session `local_7008a73d-b6a2-4910-96bf-cd134498b90e`
(started by `local_44e44ea3-04d9-4fcf-9a6f-54e6e4c359aa`, which checks hourly)
Updated: 5 Dec 2026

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
- [ ] Full packaged suite `default all`; then `no-gpu-warp`, `slow-cpu`, `hidpi` core; then click
      sweep footman (one chain: `D:/Claude/tmp/rel041/run-suite.ps1`, progress `out/qa-chain.log`,
      per-step logs `out/qa-*.log`; resume a stopped step with `SUITE_RESUME=1`); flail regression
- [ ] Classify non-passes against a 0.40.4 build (`.claude/worktrees/v0-40-4-check/out/pkg`)
- [x] Six-language notes `docs/RELEASE-0.41.0*.md` (EN written: body 3,783 of 4,096 with both guides)
- [x] Guides `MDLxL-0.41.0-Tune-Guide-<LANG>.pdf` (14 pages; last three = Bone names on hover) and
      `MDLxL-0.41.0-Make-Guide-<LANG>.pdf`. Pictures: `D:/Claude/tmp/rel041/shots/{tune,make}/<lang>`
      (scripts `tune-shots.cjs`, `make/make-shots.cjs`, run hidden by `run-tune.ps1`); text
      `D:/Claude/tmp/rel041/guides/text/<guide>.<lang>.json`; PDF `guides/build-guide.cjs <guide> <lang> <out.pdf>`.
      `scripts/release-material.mjs` knows Tune-Guide and Make-Guide titles
- [x] `node scripts/release-material.mjs 0.41.0 D:/Claude/tmp/rel041/material`
- [ ] Release PR, CI green, merge, verify on main
- [ ] Tag v0.41.0, draft workflow, FFmpeg source zip, body links, test CI ZIP
- [ ] LowPolyWorks `dist/mdlxl/releases/0.41.0.json` on main + `mdlxl/releases/` on gh-pages
- [ ] Publish, verify ZIP sha256, releases/latest, site, Discord post
- [ ] Archive shipped sessions; mark next-release-items done; complete this note

## Findings and decisions

- PR #724 already on main at start; parent session: ship it.
- Updater gate skipped: since v0.40.4 only `scripts/package.mjs` changed, and only for Mac builds (Windows layout, updater and installer unchanged). `electron/ffmpeg` unchanged: reuse the v0.40.4 FFmpeg source ZIP.
- Guides: 14-page Tune guide (pages 12-14 = Bone names on hover toggle), 10-page Model Maker guide, six languages each; release body 3,805 of 4,096 characters. Guide builder and texts: `D:/Claude/tmp/rel041/guides`.
- Next release items marked done (shipping in 0.41.0); README row removed.

## Release standard

| # | Result |
| --- | --- |
| 1 | |
| 2 | |
| 3 | |
| 4 | |
| 5 | |
| 6–7 | |
| 8 | |
| 9 | |
| 10 | |
| 11 | |
