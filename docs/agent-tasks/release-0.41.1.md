# Release 0.41.1

Status: paused by the owner (7 Dec 2026, PC shut down mid-QA). Resume on "go".
Owner / consolidator: Claude Code session (release 0.41.1, started 7 Dec)

## Goal

- Owner, 7 Dec: 0.42.0 was released by mistake from the Mac session and recalled (PR #734). Ship a
  patch instead: "its just a few extra features and the tune tutorial". "go ahead and do it all".
- Ships: main at `2576eb5f` (PRs #727, #728, #729, #732, #733; Mac work from #730 is out).
- Version 0.41.1 (0.42.0 is burned; users who briefly got 0.42.0 are not offered 0.41.1).
- Tune tutorial: LowPolyWorks branch `claude/tune-tutorial` (`D:\Claude\LowPolyWorks-tune-tutorial`),
  rebased on LPW main, plus `dist/mdlxl/releases/0.41.1.json` (`24f19609a`). gh-pages copy prepared
  in `D:\Claude\tmp\rel0411\lpw-ghpages` (branch `claude/gh-pages-0-41-1`, identical blobs checked).

## State

- Branch `claude/release-0-41-1`, worktree `.claude/worktrees/release-0-41-1`, commit `d8006c7d`
  (version, README, six-language notes). Package `out/pkg` built from it.
- Release material: `D:\Claude\tmp\rel0411\material` (body 1,788 characters).
- QA chain `D:\Claude\tmp\rel0411\run-suite.ps1`, progress `out/qa-chain.log`. Flail01 passes;
  Flail03 differs only in mounted-spheres, same hashes as 0.41.0 (accepted). `default all` was
  running when the PC shut down: resume it with `SUITE_RESUME=1`, then the three core variants and
  the footman sweep.
- Then: classify non-passes (0.40.4 comparison build in `.claude/worktrees/v0-40-4-check`), PR, merge,
  tag, draft, FFmpeg source ZIP from v0.41.0, LPW PR + gh-pages push, publish, verify, Discord.
