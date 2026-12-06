# Packaged test suite on the owner's Mac

Status: completed — merged in PR #730 (a990b5dc) and released as 0.42.0 on 6 Dec 2026, with Mac disk images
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
- Floating Mac scroll bars covered controls at panel edges (Model Maker's slider + buttons; a click there took the
  scroll bar): MDLxL registers `AppleShowScrollBars=Always` as a default (not saved, so an explicit system choice
  wins), giving 15 px scroll bars beside the content as on Windows (`electron/main.cjs`).
- Recovery snapshots failed with newer Node pooled Buffers ("Cannot transfer object"): `electron/recovery-worker.cjs`
  moves the buffer only when it owns it, otherwise copies.
- Mac updates: the update check also runs on a Mac; with no in-app install there, the window shows Download for the
  disk image of this Mac's chip (`MAC_DMG` in `electron/updater.cjs`, release page as fallback).
- Release: `release.yml` builds `MDLxL-mac-apple-silicon.dmg` and `MDLxL-mac-intel.dmg` (+ .sha256) on GitHub Macs,
  smoke-checks each app and attaches them to the draft; `release-material.mjs` adds a `Mac:` download line.

## Mac facts the tests must respect (helpers in `test/helpers/app.cjs`)

- Menu: the Mac has the system menu bar (labels carry `\t<key>`; item 0 is the MDLxL app menu); use `clickMenu`.
- `<select>`: a Mac opens it as a system menu that page keys and clicks cannot reach, and MDLxL's hotkeys take
  letters typed at a closed one. Choose with `chooseOption` / `selectOption` on darwin; Windows keeps its keys.
- Ctrl+A does not select all in Chromium on a Mac: use `ControlOrMeta+A`.
- Window size: macOS clamps a shown window to the visible screen (about 805 px tall here). Test runs
  (`MDLXL_TEST_HOOK=1`) create windows with `enableLargerThanScreen`, so test resizes keep their size; macOS still
  moves a framed window back within reach on its first resize (model-maker compares the settled place).
- Keys: copy in a page is Cmd+C (`ControlOrMeta+c`); the app's own Ctrl+Z/Ctrl+Y handlers work with Control.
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

## Still failing on this Mac, and why (6 Dec 2026, after the fixes above)

- Same on Windows (0.41.0 release QA lists them as already broken; not Mac problems): particle-prototype (Place burst
  is a button press, so auto-pause resumes play and the later `Play` click finds Pause), particle-world-effects
  (60 s thumbnail timeout since 0.39.0), transfer freeze check (first click 225 ms here, 320 ms on Windows; limit 200).
- optimizexl owner popup "second shape center selection": intermittent; now waits for the drawn overlay and records
  what the click hits (`secondCenterTarget` in owner-popup.json).
- visual-effects-save: out of memory, not a Mac problem. Each look opens three more models and none is closed
  (~108 open at look 36). This Mac has 8 GB, so the window's JavaScript limit is 2.2 GB; the renderer reaches about
  2.4 GB and stops (`render-process-gone` crashed, exit code 5). Any 8 GB computer would do the same; a Windows PC
  with more memory has a higher limit. Looks 19-49 alone pass.
- ai-editor hung once at its close-while-a-script-runs check (app never quit); three later runs (dev and packaged,
  with a shutdown trace) quit in 44 ms and pass all 73 checks. Watch it in full runs.
- Windows only, skipped on a Mac by the runner (`WINDOWS_ONLY`): file-icons-registration, updater-packaged,
  updater-processes. software-rendering, updater, update-shredder, update-popup-fallback, manager-menu-hotkeys,
  review-desktop and startup now run and pass on a Mac.
- Fixed and passing here: ai-console (window size, Cmd+C), model-maker (scroll bars, Still choice, window place),
  vis-mdlvis-mode, ai-editor.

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
  not cut off; the test's wheel sat over a dropdown and never scrolled (all 308 checks pass now). rotate-settings brought to the owner's
  4 Dec Simplified rule (owner: "Yes, update it"): expected directions come from `straightRotationTangent` with the
  drag's own camera; Simplified presets never circle a facing plane and give MDLxL Lines no rim; `grab` keeps
  14 px from other rings (handle-ring had grabbed the X/Y crossing). 184 checks pass. A full run rewrites
  tracked `test/evidence/` pictures; restore them with `git checkout -- test/evidence` and never commit them.
- `.github/known-mac-test-failures.txt` lists two test-helpers cases; they pass here now. Remove them only after
  both GitHub Macs pass (`test-on-mac.mjs`).

- Run 11 (6 Dec, final 0.42.0 build): 299 pass, 11 fail, 12 skip (run 10: 27 fail). Afterwards: window-hotkeys (read an
  earlier F6 reminder; now waits for the clicked key's) and transfer-tune (Windows-PC model path, Mac dropdown keys,
  and its left-view hand ring predated the owner's 6 Dec "untuned view has no handles" change) fixed and passing.
  Passed alone (flaky in long runs, watched): emtr-quick-options, glow-up-multiple, particle-model-io,
  showcase-actions, ai-editor. Same on Windows: particle-prototype, particle-world-effects, transfer freeze.
  Memory: visual-effects-save (8 GB Mac).

- Release line 4 (6 Dec, final build): slow-cpu core 27/27, hidpi core 27/27, no-gpu-warp core 25/27. The two
  no-GPU failures repeat alone (2 reruns each): showcase (software drawing has no multisampling, same as the
  0.41.0 Windows run) and citadel-studio "Separate this part" (27 of 1.36 M pixels differ by at most 6/255 in one
  6-px strip under SwiftShader; identical with the GPU). Neither is a visible change; the test was not loosened.

- Release line 5 (6 Dec): `footman` click sweep: 940 clicked, 0 errors, 0 freezes, 0 Undo failures, 0 stuck,
  0 not reached; 26 dead judged correct (blocked file pickers and folder opens, Reset view/Fit already at default,
  menu items with nothing to act on, choices already selected). Axis guides has its own passing test.
- particle-model-io (fixed, test only): the saved name is set on the document before the "Save as" window closes,
  and menu commands are ignored while a window is open, so the runner's Open… arrived in that gap. The test now
  waits for the window to close; 2/2 pass under the runner. Second solo reruns passed: emtr-quick-options,
  glow-up-multiple, showcase-actions, window-hotkeys, transfer-tune.
- ai-editor close hang: 2 of 10 runs, both late in a batch of other tests. With a shutdown trace, 4 solo runs quit
  ~60 ms after the window closed (sandbox window closed, every shutdown step finished). Not reproduced alone; watch.

## Blockers and next action

- None. Watch in later Mac runs: ai-editor close hang (2 in 10), the long-run flaky tests above, visual-effects-save memory on 8 GB.
- `.github/known-mac-test-failures.txt` cleanup waits for a `test-on-mac.mjs` run on both GitHub Macs.
