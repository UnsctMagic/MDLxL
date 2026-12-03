# Performance and plumbing review (Dec 2026)

Status: batch 1 (quick wins + ANIM removal) ready to test; batches 2-5 not started
Owner / consolidator: Claude Code
Updated: 2026-12-03

## Goal and completion criteria

- Owner, 3 Dec 2026: "Run a deep analysis of MDLxL performance and plumbing, is it well built? where can we
  improve? can the code be trimmed at places?" Then "anim is gone, start the batch".
- Full review (seven area reviews, main findings re-checked in code): `D:\Claude\research\mdlxl-health-check-2026-12-03.html`
  (outside the repo). Summary: the core is sound. The remaining lag is work nobody sees, done every frame or
  every render.
- Each batch is measured before and after on ChaosDragonSkeleton (57 geosets, 96 bones), not on a Footman.

## Revision and local state

- Branch: `claude/quick-wins-perf` (worktree `.claude/worktrees/quick-wins-perf`), from main 030ab736. Local only.
- Test build: `TestBuilds\quick-wins-01`, model `TestBuilds\test-models\TEST QUICK WINS 01.mdx` (dragon copy).
- Measuring scripts (untracked, in the worktree's `out/perf/`): `edit-bench.mjs` (rename-bone edit + undo,
  in Node), `play-bench.cjs` (Animations playback CPU), `orbit-bench.cjs` (camera turn and hover CPU and
  mouse moves handled), `click-check.cjs` (packaged, Russian), `loc-bench.mjs`. Run Electron ones through
  `scripts\hidden-run.ps1` with `MDLXL_PLAYWRIGHT_MODULE=D:\Claude\tools\node_modules\playwright-core`.
  The unchanged comparison copy was `.claude/worktrees/perf-baseline` (detached 030ab736).

## Batch 1: done on the branch

- Main window: shown/hidden geoset Sets, overlay objects and portrait overlays keep their identity
  (`App.jsx`, `src/useEditorDisplay.js`), so the 3D views stop redrawing for unrelated renders. Camera angles
  live in `app/value-store.js`; only `CameraAnglePanel` reads them. Connected-bones check only on rig screens.
- Viewport: camera-facing bones re-pose only when the pose uses the camera and it turned.
- Transfer: `DonorStage` gets stable `onSequence`/`notes`.
- Edits: `normalizeModel` checks primitive counts before comparing face lists as text.
- Startup: the update bird is `lazy` (still embedded, as `update-shredder.electron.cjs` requires);
  `setPartRgbChannel` moved to `geoset-animation-defaults.js` and `partMaterialKey` to `model-import.js`, so
  Bits and Parts is off the startup path. Startup JS 9.06 MB → 6.49 MB (main chunk 3.27 → 1.06 MB).
- Translation results are cached per language (`src/localization.js`).
- AI: `requestJson` retries 429/5xx/529 before any answer text (test in `ai-providers.test.js`, fails on the
  old code); chat state and the AI workspace use `writeFileAtomic` (new optional `mode`).
- ANIM removed for good (window, engine, worker, styles, guide, tests, keys, `switched-off.js`).
  `motionRig`/`motionFootfalls` moved unchanged to `src/motion-rig.js` (identical output, 31 animations).
- Measured: rename-bone edit 27.8 → ~23 ms; camera turn handles ~25% more mouse moves at the same CPU;
  Animations playback CPU and startup time (1.4 s) unchanged. Those are batches 2-3.
- Also fixed on main's behalf: `fx-experimental-looks` listed in AI capability areas (ai-reach failed since #709).
- Known, not from this branch: `transplant-autofix.test.js` "detached pipe stays rigid in the scaling donor's
  hand" fails on main too. Packaged `transfer` fails its freeze check on main too (second donor Play click
  384 ms on main 030ab736, 350/360 ms on this branch; limit 200 ms); its 151-control sweep passes.
- Packaged checks run hidden on `quick-wins-01`: update-shredder, window-hotkeys, animations-sidebar,
  bit-collection, appearance-contrast, startup pass; `out/perf/click-check.cjs` (Russian) passes.

## Next batches (from the review; owner picks order)

2. Playback and drags: play time out of App state (a clock store like `value-store.js`, read by the timeline
   and readouts); vertex/UV drag readouts out of App state; GamePreview poses vertices on the CPU every
   playing frame only for picking/overlays (`GamePreview.jsx` needsGeometry) — do it on pointer events.
3. Startup: load only the chosen language (renderer and `electron/main.cjs` before the window); AI bridge,
   Forge/Corpse and POSE engines on first use.
4. Edits and saves: limit `validateModel`/`createChanges` to changed sections; fewer copies around save
   (`markSaved` re-parses); autosave diff by dirty sections.
5. Bigger: wire/vertex overlays in GamePreview on the GPU; in-place scene updates after edits; split
   `transplantRun` (2,441 lines); shared small helpers (clamp ×13, subtree ×9, node lists ×11); PDFs out of
   the repo (77 MB).
