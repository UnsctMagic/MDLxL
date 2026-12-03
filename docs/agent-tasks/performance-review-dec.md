# Performance and plumbing review (Dec 2026)

Status: batches 1 (quick wins + ANIM removal) and 2 (playback and drags) ready to test; 3-5 not started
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
- Test builds: `TestBuilds\quick-wins-01` (batch 1) and `TestBuilds\quick-wins-02` (batches 1-2), models
  `TEST QUICK WINS 01.mdx` / `02.mdx` in `TestBuilds\test-models` (dragon copies).
- Batch 2 scripts also in `out/perf/`: `play-cpu-bench.cjs` (CPU per drawn frame, Animations and Movement),
  `move-profile.cjs` (CPU profile of Movement playback), `click-check-b2.cjs`.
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

## Batch 2: done on the branch (owner, 3 Dec: "Start batch 2")

- Play time lives in a `clock` value store in `App.jsx`. Seeks (`setTime`) set it and the settled `time` state;
  the preview's playback ticks (`playTick`) move only the clock. `Live` (state + subscribe, not
  useSyncExternalStore: a sync redraw inside the preview's frame held it back, Movement got 15% slower) redraws
  just the timeline, portrait toolbar, rig sidebar and dialogs. Handlers read `clock.get()`. Reports while
  paused (bone drags, end of a non-looping clip) settle the time; `playSeek` makes a seek while playing land even
  on the settled value. A pause settles the time to the clock (`useLayoutEffect` on `playing`).
- The dragged centre is a value store read only by Coords (`Live` around `VertexTools`).
- GamePreview poses every point only when it draws from them; otherwise `currentPosedGeosets()` poses on the
  first click/hover that asks, at most once per drawn frame.
- Event effects: decals skip their own GL state reads inside the saved effects draw (`stateSaved`);
  `preserveGLState` reads the texture unit count once per context. GL state reads in Movement playback 15% → 10%.
- UV live preview (`liveUV`) stays App state: the 3D preview shows the dragged UVs, and it is already per frame.
- Measured (packaged, dragon, drawing unlimited, CPU ms per drawn frame): Animations playing 4.1-4.5 → 3.3-4.0;
  Movement playing 11.4-13.3 → 11.2-11.8 (its cost is the model and effect drawing, not the window).
- Checks: source suite identical to main except two source-text tests updated for the `Live` wrapper; 13 related
  packaged tests pass on the final build (incl. pose-ik, footprint-travel, event-animation-frame);
  `out/perf/click-check-b2.cjs` passes on batch 1 and 2 builds alike. `pose-ik` failed once on an earlier
  batch 2 build ("commit-throw discards every preview track") and passed the next two runs; batch 1 passed once.

## Next batches (from the review; owner picks order)

3. Startup: load only the chosen language (renderer and `electron/main.cjs` before the window); AI bridge,
   Forge/Corpse and POSE engines on first use.
4. Edits and saves: limit `validateModel`/`createChanges` to changed sections; fewer copies around save
   (`markSaved` re-parses); autosave diff by dirty sections.
5. Bigger: wire/vertex overlays in GamePreview on the GPU; in-place scene updates after edits; split
   `transplantRun` (2,441 lines); shared small helpers (clamp ×13, subtree ×9, node lists ×11); PDFs out of
   the repo (77 MB).
