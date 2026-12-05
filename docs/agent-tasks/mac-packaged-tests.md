# Packaged test suite on the owner's Mac

Status: local on `claude/mac-packaged-tests`, not online
Owner / consolidator: Claude Code
Updated: 5 Dec 2026

## Goal and completion criteria

- Owner, 5 Dec 2026: "Set up MDLxL development on this Mac and make it pass the full test set here."
  Fix real Mac problems in MDLxL without changing Windows; never loosen a test; classify every failure as a
  real Mac problem or a test that only fits Windows; install the fixed app in /Applications.
- Mac (M1, macOS 13). Code in `~/Code/MDLxL`; `~/MDLxL` is the app's own personal folder and never holds code.
  Test models: `MDLXL_TEST_MODELS=~/MDLxL-TestModels` (it was missing during this work, so model tests skip/fail).

## Running it on a Mac

- Tools without Homebrew: Node 24 / pnpm / gh in `~/.local`; Apple's git. Playwright for the runner:
  `MDLXL_REAL_PLAYWRIGHT=~/Code/tools/node_modules/playwright-core`.
- Build: `pnpm install`, `pnpm run build`, `scripts/mac/build-casc.sh`, `scripts/mac/build-ffmpeg.sh`,
  `node scripts/package.mjs --out out/pkg --overwrite` → `out/pkg/MDLxL-darwin-arm64/MDLxL.app`.
- `pnpm run test:packaged` finds the Mac app itself (`scripts/run-packaged-tests.mjs`, `macProcesses()` for cleanup).
  Its cleanup stops any process under `out/` started after the run began: never run probes beside it.
- Source tests: run them with Electron's own Node (`ELECTRON_RUN_AS_NODE=1 <electron> --test …`). A newer
  standalone Node (24.23) pools small Buffers, which makes the recovery worker's transfer list fail
  ("Cannot transfer object"); Electron 40's Node 24.14 does not.

## Fixed in MDLxL (Windows unchanged)

- Test starts wrote into the real `~/MDLxL`: with `MDLXL_PROFILE` set, a packaged Mac keeps personal folders
  beside that profile (`macFolder` in `electron/main.cjs`).
- Warcraft preview drew nothing on Apple Silicon: war3-model asks for 254 bone matrices, more than Metal's 1024
  vertex vectors allow. `fitBoneMatrices` in `app/warcraft-preview-adapter.js` lowers the count only when the
  shader would not compile (D3D11 keeps 254).
- Every test start asked for the login keychain password: test starts (`MDLXL_PROFILE` set) on a Mac use
  Chromium's stand-in keychain (`use-mock-keychain`). Normal starts still use the real keychain.
- Saving over a read-only file silently replaced it on a Mac (a rename ignores the file's own lock): `writeModelFile`
  checks write access first on non-Windows, so the same "Save model as" appears as on Windows.

## Tests made to fit both systems (same checks)

- Mac menu bar instead of the in-window menu (labels carry `\t<key>`), native `<select>`, `ControlOrMeta+A`,
  POSIX `codex` stand-ins, `.app` program path, BitsAndParts/Recordings beside the test profile, `/` paths,
  `--disable-gpu` → SwiftShader on Mac (no WebGL otherwise), ProRes + `avconvert` for the showcase clip (the Mac
  ffmpeg has no H.264 encoder), `closeApp` unlinks Mac folder links (rmdir is the Windows junction way).

## Still failing on this Mac, and why

- Need the missing test models (~85 tests), Warcraft III game files (not installed), or the owner's particle profile.
- Windows-only features: updater family, file-icons-registration.
- Test fits only Windows: hotkey-defaults-audit, sequence-reorder, vertex-animated-preview (native select);
  glow-up, vis at 1920×1080 (screen size); ai-editor at 1280×800; software-rendering (Windows package layout).
- Real but not Mac-only (follow-ups): AI button first-click placeholder race (ai-attachments, ai-organiser-refresh,
  ai-questions); Learn reminder centring jump; stale tests dummy-bone and bone-tools; recovery-worker transfer on
  newer Node.

## Changes and verification

- Reports in `out/mac-report/` (summary-run3.json: 138 fail / 101 pass / 81 skip before the test fixes).
- Rerun of the fixed and related tests on the rebuilt package (`out/mac-report/rerun2.log`): 10 pass
  (geoset-duplicate-open proves the read-only save fix; showcase-actions, bit-collection, geoset-merge-conflicts,
  showcase, forge-face-editing, forge-shape, node-effect-controls, window-hotkeys, animation-dropdown-wheel).
  5 still fail for the reasons above: bit-replacement and geoset-tabs (missing models), vis-mdlvis-mode
  (1920×1080 window on a 1920×773 screen area), ai-editor (1280×800), ai-questions (first-click race).
- Source: test-helpers, mac-support, bone-influence-view 28/28 with Electron's Node; packaged smoke 21/21.
- `.github/known-mac-test-failures.txt` lists two test-helpers cases; they pass here now. Remove them only after
  both GitHub Macs pass (`test-on-mac.mjs`).

## Blockers and next action

- Nothing online until the owner says "merge".
