# Packaged test suite on the owner's Mac

Status: local on `claude/mac-packaged-tests`, not online
Owner / consolidator: Claude Code
Updated: 6 Dec 2026

## Goal and completion criteria

- Owner, 5 Dec 2026: "Set up MDLxL development on this Mac and make it pass the full test set here."
  Fix real Mac problems in MDLxL without changing Windows; never loosen a test; classify every failure as a
  real Mac problem or a test that only fits Windows; install the fixed app in /Applications.
- Mac (M1, macOS 13, screen 1440×900 points). Code in `~/Code/MDLxL`; `~/MDLxL` is the app's own personal folder
  and never holds code. Test models: `MDLXL_TEST_MODELS=~/MDLxL-TestModels`. Warcraft III (CASC) is installed in
  `/Applications/Warcraft III`; the game library shows its native files and textures.
- The branch also contains `claude/ai-first-click`, merged locally with the owner's approval (017de174).

## Running it on a Mac

- Tools without Homebrew: Node 24 / pnpm / gh in `~/.local`; Apple's git. Playwright for the runner:
  `MDLXL_REAL_PLAYWRIGHT=~/Code/tools/node_modules/playwright-core`.
- Build: `pnpm install`, `pnpm run build`, `scripts/mac/build-casc.sh`, `scripts/mac/build-ffmpeg.sh`,
  `node scripts/package.mjs --out out/pkg --overwrite` → `out/pkg/MDLxL-darwin-arm64/MDLxL.app`.
- `pnpm run test:packaged` finds the Mac app itself (`scripts/run-packaged-tests.mjs`, `macProcesses()` for cleanup).
  Its cleanup stops any process under `out/` started after the run began: never run probes or monitors whose
  command line names `out/` beside it. A single test runs directly with `node test/<name>.electron.cjs` and
  `MDLXL_TEST_EXE=…/MDLxL.app/Contents/MacOS/MDLxL`, `MDLXL_PLAYWRIGHT_MODULE=scripts/playwright-variant.cjs`.
- Particle library: built headlessly with the app's own indexer (`scanParticleLibrary({folder:'/Applications/Warcraft III',
  directory:<profile>/particles})` from `electron/particle-library-worker.mjs`) into `out/particle-mac-profile`
  (5,032 effects, 4,589 recipes; ribbons `wc3-3a9daedd87ac3591076e786a` and `wc3-185857af2b55ebd7f61dd150` present).
  Point `MDLXL_REAL_PROFILE` at it for the particle tests. Recipe ids are content-based, so they match Windows.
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
- Saving over a read-only file silently replaced it on a Mac: `writeModelFile` checks write access first on
  non-Windows, so the same "Save model as" appears as on Windows.
- Learn reminder jumped sideways while appearing (all systems, final place unchanged): `app/learn.css` centres
  with `translate`, which the appear animation's `transform` no longer overrides.

## Mac facts the tests must respect (helpers in `test/helpers/app.cjs`)

- Menu: the Mac has the system menu bar (labels carry `\t<key>`; item 0 is the MDLxL app menu); use `clickMenu`.
- `<select>`: a Mac opens it as a system menu that page keys and clicks cannot reach, and MDLxL's hotkeys take
  letters typed at a closed one. Choose with `chooseOption` / `selectOption` on darwin; Windows keeps its keys.
- Ctrl+A does not select all in Chromium on a Mac: use `ControlOrMeta+A`.
- Window size: a window placed fully off-screen before it is first shown keeps any size (`prepareWindow` does
  this). Any later resize of a shown window is clamped to the screen's visible height (about 805 px here) and kept
  partly on screen. Tests that need a taller window cannot pass on this Mac.
- Colour: a Mac draws in the display profile (sRGB green becomes 117,251,76). `macArgs` adds
  `--force-color-profile=srgb` to every test start, as Playwright does for browsers.
- Frames: software rendering (SwiftShader) is slower; state drawn on the next frame needs a wait for that state.
  `capturePage(stayHidden)` does not wait for a frame on a Mac.
- A minimized Mac window sometimes still reports `document.hidden === false` under
  `--disable-backgrounding-occluded-windows` (failed in some runs, passed in the last three).
- The hidden Windows test desktop does not exist; tests that assert `MDLXL_SUITE_HIDDEN` do so on win32 only.
- Canvas pixels: Chromium moves a 2D canvas whose pixels are read repeatedly to another rasterizer, which
  anti-aliases the same line differently. Tests measure an overlay from a `drawImage` copy (motion-path).
- Reading React state: a DOM node's fiber can be React's previous copy; read with `findFiberState(…, {current:true})`
  or a slower machine sees the state one change behind (particle-workflow read the previous effect's undo count).
- Learn: closing a window leaves its Esc reminder up until the next click replaces it; wait for the reminder of
  what was clicked (`shows('R')` in learn), not for any reminder.
- Mouse wheel over a dropdown (`<select>`) does not scroll its panel on a Mac (event arrives, nothing scrolls);
  tests that scroll a panel wheel beside dropdowns (uv-drag-settings `wheelTo`). Not checked with a real trackpad.
- Overlays follow a change on the next frame; read drawn positions only after waiting for the drawn state
  (OptimizeXL owner popup `drawn()`).

## Still failing on this Mac, and why (6 Dec 2026)

- Screen too short (needs a window taller than ~805 px): model-maker (restores a 920-high window), vis-mdlvis-mode
  (1920×1080), ai-editor (1280×800 content), particle-prototype (main timeline Play after a 1400×920 resize).
- Stale since the owner's 4 Dec Rotate change (not Mac): rotate-settings `workplane-left-right` ZX arrow sign and
  `handle-ring` "straight, no rim". Rotate is owner-locked; the test needs the owner's rule, not new numbers.
- Software-renderer speed: transfer's first click while building answers in ~225–235 ms (limit 200; later clicks
  11–28 ms); particle-world-effects waits 60 s for one library thumbnail (thumbnails do appear, slowly).
- optimizexl owner popup: "second shape center selection" (1 s limit) times out in some runs (3 of ~8); the click
  lands on the right shape. "main frame clock is actually backgrounded" failed in some early runs only.
- visual-effects-save: the window crashes ("Target crashed") after 36 of 49 looks, every full run. Looks 19–49
  alone pass, so it is the count, not a look. Renderer memory swings 1.4–2.4 GB without a steady climb.
  Software rendering limit on this Mac; no crash report is written.
- ai-console: "the marker names the vertices it covers": the fixed marker drag lands between Footman vertices in
  the Mac view (nearest sampled vertex 3.4, marker reach 3.95; facing filter drops it). Same app logic as Windows.
- Out of reach: updater family, file-icons-registration, software-rendering (Windows-only); manager-menu-hotkeys
  and review-desktop (in-window menu exists only on Windows); startup (test Node version); ai-live*.

## Changes and verification

- Reports in `out/mac-report/` (run5–run9 logs) and single reruns in `out/probe-misc/`.
- Run 9 (overnight): 27 failures. Fixed since and passing individually: sequence-reorder, fx-emitter-options,
  citadel-studio, wraith-strike, ribbon-attachment, ribbon-sweeps, view-vertex-display, review-bitz, dummy-bone,
  custom-game-archives, movement-gizmo-layout, forge-detail-editing, optimizexl-world-budget, game-file-library,
  emtr-add-like-ribbons, particle-picture, workplane-free-drag, learn (passed on rerun).
- motion-path and optimizexl fixed 6 Dec (test only, same limits): the motion path after Undo was drawn from
  identical points and camera; only the repeated pixel reads changed its edge pixels (7002 → 6818). The OptimizeXL
  "Shift keeps screen height" drift was the Move check reading the sphere one frame before the Center change was
  drawn; the sphere then jumped to its real place on the first step. App behaviour is correct.
- Run 10 (6 Dec, final build, all fixes): 285 pass, 27 fail, 8 skip. 19 are the known causes above. Passed
  alone afterwards: emtr-quick-options, glow-up-multiple, particle-model-io, showcase-actions (long-run timing).
  Investigated: visual-effects-save, ai-console, optimizexl (above). Fixed (test only, app correct): learn
  (waited for any reminder and caught Close Settings' Esc one; 3/3 pass) and particle-workflow (read React's
  previous tree and saw the earlier effect; 8/8 pass, was ~1 in 4 failing). uv-drag-settings `tools-title`: the Tools row was
  not cut off; the test's wheel sat over a dropdown and never scrolled (all 308 checks pass now). A full run rewrites
  tracked `test/evidence/` pictures; restore them with `git checkout -- test/evidence` and never commit them.
- `.github/known-mac-test-failures.txt` lists two test-helpers cases; they pass here now. Remove them only after
  both GitHub Macs pass (`test-on-mac.mjs`).

## Blockers and next action

- Nothing online until the owner says "merge".
- Owner decision: update rotate-settings.electron.cjs to the 4 Dec Simplified rule (cd0ab09b updated only the
  source test). handle-ring's cause is not yet confirmed.
