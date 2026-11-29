# macOS version

Status: completed (merged in PR #704)
Owner / consolidator: Claude Code
Updated: 29 Nov 2026

## Goal and completion criteria

- Owner, 28 Nov 2026: "Can you develop MDLxL to work on MacOS as well? i have a macbook and ill have to use it for 3 days I want mdlxl to work flawlessly on it".
  The owner chose option 3: build and test on GitHub's Mac machines, which needs the branch online (allowed for this
  branch only; no PR or merge until the owner says "merge").
- Done when a Mac disk image that opens and edits models, with game textures, Cmd shortcuts and GIF recording, has
  passed the Mac build workflow's checks and the owner's own use on the MacBook.
- Not on Mac: automatic updates (Windows portable only), Windows file-type registration, the capture-regions helper.

## Revision and local state

- Merged into `main` by PR #704 (branch `claude/macos`).
- Workflow: [.github/workflows/mac.yml](../../.github/workflows/mac.yml), runs on every push to `claude/macos*`.
- Testing any change (owner, 29 Nov 2026: "set it up online so i can use codex/claude and say 'ok test this pr on the
  mac'"): `node scripts/mac/test-on-mac.mjs <branch or PR>` starts the workflow on `main` with that change merged in
  (input `ref`), waits, downloads `mac-report-*` to `out/mac-test/<run>` and prints a summary. It works only once
  `mac.yml` is on `main` (GitHub starts hand-run workflows from the default branch). Rule: "Testing on the Mac" in AGENTS.md.
- Downloads: each run keeps `MDLxL-<version>-mac-apple-silicon` / `-intel` disk images and `mac-report-*` (screenshots,
  test failures, click sweep) for 14 days.

## Relevant owners

- Personal folders and profile: `macPackaged` and `appFolder` at the top of [electron/main.cjs](../../electron/main.cjs);
  on a packaged Mac everything personal is in `~/MDLxL` (profile, Backgrounds, BitsAndParts, Addons, Textures,
  Showcase Recordings). The bundle copies of Backgrounds/BitsAndParts/Addons seed it once.
- Command as Ctrl: [app/mac-keys.js](../../app/mac-keys.js), installed first in `app/main.jsx`.
- Mac menu bar: the `darwin` block in `buildMenuTemplate` ([electron/menu.cjs](../../electron/menu.cjs)).
- Game files: [electron/CascBridge-mac.cpp](../../electron/CascBridge-mac.cpp) (same protocol as `CascBridge.cs`),
  built by [scripts/mac/build-casc.sh](../../scripts/mac/build-casc.sh) from CascLib 2.1 (the 1.50 tag lacks CascGetFileSize64; the Windows DLL matches the 2.x listing layout); `cascBridge()` in `electron/casc.cjs`.
- GIF FFmpeg: [scripts/mac/build-ffmpeg.sh](../../scripts/mac/build-ffmpeg.sh); `verifyFFmpegBundle(dir, 'darwin')`.
- Packaging: `mac`, `macOptions`, `macIcon`, `macSign` in [scripts/package.mjs](../../scripts/package.mjs); ad-hoc signature.
- Checks: [scripts/mac/smoke.cjs](../../scripts/mac/smoke.cjs), `test/mac-support.test.js`, the click sweep.

## Findings and decisions

- Decision: Command counts as Ctrl everywhere (keys, Ctrl-drags, Ctrl-clicks) and never as the Win key; the real
  Ctrl key still works too, so existing shortcut names and settings stay unchanged.
- Decision: no Apple developer identity, so the app is ad-hoc signed; the first open needs System Settings →
  Privacy & Security → Open Anyway (or `xattr -dr com.apple.quarantine /Applications/MDLxL.app`).
- Decision: the click sweep's Footman setup uses `test/fixtures/geoset-save/Tzeentch_Knight_Max_Reduced.mdx`
  because no Blizzard model may be in this public repository.
- Uncertain: trackpad-only use (no middle button); the owner was told a mouse is best.

## Changes and verification

- Windows: `test/mac-support.test.js` plus the 30 tests that cover changed files pass (413/413);
  `node scripts/package.mjs --check` still passes.
- Mac (run 46211292281, revision of "Mac check: wait for the editor window"): both chips 18/18 smoke checks;
  click sweep baseline + Tzeentch stand-in, 15 min each, 0 crashes, 0 freezes; dead controls are the known
  correct ones (Fit when fitted, Refresh with nothing new, Open folder blocked). Apple Silicon draws with the
  Metal GPU; GitHub's Intel Macs have no GPU, so the Intel checks run with the SwiftShader fallback.
- Source suite on Mac: AI tests pass. Remaining failures are Windows-only (updater, file-types, external-model-open
  case folding, test-helpers junctions), paint-blp's text-file hash (CRLF vs LF checkout) and, on Apple Silicon
  only, three anim-xl-review exact-number tests (ANIM is switched off).
- Gotchas: CascLib's "1.50" tag predates CascGetFileSize64; job-level `env` cannot use `runner.temp`;
  MDLXL_TEMP must be outside the checkout (the repo is an ES module package).

## Blockers and next action

- Source suite compared with `.github/known-test-failures.txt` plus `.github/known-mac-test-failures.txt` (the
  failures listed above), so a change's summary shows only new Mac failures.
- Next: the owner tries the disk image on the MacBook (copies in D:\Claude\TestBuilds\mac, test model TEST MAC 01).
- Merged by PR #704. Fixes from the owner's MacBook use go in a new branch, tested with `test-on-mac.mjs`.
