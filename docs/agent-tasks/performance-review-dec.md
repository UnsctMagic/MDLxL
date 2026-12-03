# Performance and plumbing review (Dec 2026)

Status: completed. Batches 1-4 merged in PR #711 (794d4d53), batch 5 in PR #713 (owner 3 Dec: "merge"). The bigger leftovers under "Next batch" were not requested and are not started.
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

- Batches 1-4: merged in PR #711 (794d4d53). Batch 5: branch `claude/perf-batch-5` in the same worktree
  (`.claude/worktrees/quick-wins-perf`), from 794d4d53. Local only.
- Test build: `TestBuilds\quick-wins-05` (batch 5), model `TestBuilds\test-models\TEST QUICK WINS 05.mdx`
  (dragon copy). `quick-wins-04` and its model removed after the before/after comparison.
- Main CI was already red before #711: 9 `fx-emitter-defaults` looks without baseline entries and
  `surface-effects` "FX sliders rebuild the preview on release only", from the FX experimental skins merges
  (#709/#710). #711 added no failures.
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

## Batch 3: done on the branch (owner, 3 Dec: "Start batch 3")

- Languages: `src/localization.js` loads a catalog on demand (`loadLanguage(id)`, `languageReady`, `catalog`;
  the `russian` export is gone). `app/main.jsx` reads the language from the first-paint cache and loads it before
  the first render. `usePreferences` hands out the language that is loaded and switches once the new one has
  arrived (switching `App` alone left memoized parts, e.g. the Citadel texture shelf, in the old language).
  `electron/main.cjs` loads it after reading settings and again on a change, before rebuilding the menus.
  Source tests that read catalogs load them all at the top of the file; so do the packaged `localization`,
  `citadel-locales`, `welcome-prompt`, `appearance-contrast` and `manager-menu-hotkeys` tests. `localization`'s
  menu poll asks again after Playwright's "Resulting promise was garbage collected" (seen in about half the runs
  while the main process loads a language; 3 of 3 pass with it).
- On first use: the AI console (`lazy`, with a same-size placeholder icon so the toolbar does not shift) and its
  editor bridge; Forge shapes, Auto Corpse and Bone Namer engines through `app/lazy-engine.js` when their window
  opens. POSE, paint project and Glow Up stay: screens use them while drawing. The update helmet images
  (~39 KB) stay too: moving them needs an update-window change.
- Startup JS (files the window loads before its first paint): 6.49 MB → 2.57 MB.
- Checks: `out/perf/click-check-b3.cjs` passes (second Russian start shows Russian toolbar and menus from the
  first paint, AI icon does not move and opens the console, switching to German changes window and menus, no
  errors).
- Startup to a usable window (`test/startup-benchmark.electron.cjs`, 7 runs, hidden, alternating builds):
  median 1.64 / 1.61 s (batch 2) → 1.55 / 1.53 s (batch 3).
- Source suite: the same 30 failures as main 030ab736, nothing new. Packaged, hidden: ai-console, citadel-locales,
  localization, welcome-prompt, appearance-contrast, startup and window-hotkeys pass on the final build;
  auto-corpse, bone-namer, forge-double-click, forge-shape and forge-shape-hotkeys passed on the build before the
  language-switch fix (which does not touch them). `manager-menu-hotkeys`
  fails on the batch 2 build too ("element is not enabled" on a menu click); not looked into.
- Noticed, not changed: `zh.json` has "Shadow" and "Spirit" twice with different words (the later one wins);
  es/ru/zh repeat a few RGB preview keys with the same words.

## Batch 4: done on the branch (owner, 3 Dec: "Start batch 4")

- Number check per edit (`validateModel` `changedPaths`): when the rechecked sections had no number findings,
  only the changed items (`Bones[3]`, `Geosets[0]`) are walked; any finding falls back to the whole-section walk,
  so reports and their owners are unchanged. `out/perf/edit-same-check.mjs` compares it with a full check after
  renames, vertex, key, pivot, add-bone, NaN, undo/redo and save on four models (44 checks pass).
- `equalTypedValues` (`src/history-store.js`) compares float arrays of 64+ values as 32-bit words (same verdict:
  equal values are equal bits, -0 and NaN included). Speeds every model comparison: edits, unsaved check,
  autosave.
- Save: `markSaved` keeps the saved snapshot instead of copying it and decodes the saved file once without the
  document's two working copies (`decodedModel`, constructor `decodeOnly`); `rememberSerializedSnapshot(..., { owned })`
  keeps the save's own copy (`app/model-save.js`, `App.jsx`). The saved baseline is never changed in place.
- Not changed: the compact autosave still compares the whole model (it must catch in-place draft changes); it
  is faster through the comparison above. Whole-model compare per edit stays (it catches edits outside the named
  sections).
- Measured in Node on the dragon (`out/perf/edit-save-bench.mjs`, medians): rename bone 68-72 → 25-27 ms; move a
  vertex 47-49 → 29 ms; unsaved check after an edit ~25 → ~20 ms; autosave snapshot 36-38 → 17-22 ms; the
  window's part after a save 630 → 170-190 ms (bench still copies once; the window does not). Packaged window
  (`out/perf/click-check-b4.cjs`, Reverse normals on all vertices, then save; alternating builds): longest stall
  after Save 224-225 → 62-80 ms, save done 335-352 → 175-218 ms; the big edit's own stall unchanged (~120-160 ms:
  the 3D scene rebuild, batch 5).
- Checks: source suite identical to main (30 known failures); packaged geoset-save, save-extents, save-unreadable,
  visual-effects-save, recovery-paint, animation-heavy-editing, emtr-undo-camera, showcase-manager-undo,
  fx-layer-editing, forge-face-editing, ai-editor, uv-preview-edit-constraints pass; the click check passes on
  both builds (unsaved mark, save clears it, undo marks it again, redo clears it, the saved file reopens).

## Batch 5: 3D view kept after key edits (owner, 3 Dec: "merge and 5")

- `EditorDocument.lastEdit` = `{ revision, paths }` for each edit, undo, redo and save (save: no paths).
  `GamePreview` (main window only, `lastEdit` prop from `App.jsx`) skips the WebGL rebuild when the very next
  revision changed only animation keys the renderer samples every frame: Translation/Rotation/Scaling/Visibility
  of any object kind (`NODE_COLLECTION_KEYS`) and GeosetAnims Alpha/Color, or nothing (save). It copies those
  tracks into its own renderer copy (`updateKeys`: node tracks by ObjectId, geoset anims by index), clears the
  posed-points cache and the selected emitter's sweep (`forgetParticleSweep`) and replays the paused emitter
  scrub at the same frame (`rescrub`). Not in place: global-sequence preview, FX particle authoring, UV rest
  pose, skipped revisions, any other path. Change paths carry index keys as text ('3').
- Event tables (SLK) are parsed once per text and shared between rebuilds (`event-preview-runtime.js`;
  `resolveEventDefinition` only reads them).
- Measured packaged on the dragon (`out/perf/click-check-b5.cjs`, Movement, Ctrl+A, menu ids; longest window
  stall, 04 -> 05): Set keys 376-405 -> 203-234 ms, undo 248-288 -> 100-111, redo 237-266 -> 98-100, save
  252-278 -> 96-102, type a new X for all objects 360 -> 133, its undo 235 -> 85. Preview kept in every step and
  its keys equal the document's. Pictures after each step: the 3D area is byte-identical between 04 and 05 (only
  faint toolbar icon pixels differ), and the move visibly changes it.
- Overlay drawing (`out/perf/overlay-bench.cjs`, Movement playback, dragon): Vertices on 12.2 ms CPU per frame,
  off 10.1 ms (81 vs 85 fps). The Animations tab has no vertex/wire switches in the MDLxL look. Not rewritten for
  the GPU: ~2 ms gain for a large rewrite with look risk; offered to the owner instead.
- Seen while measuring: `preserveGLState` (event effects such as footprints) reads ~25 GL values back every
  frame while an event effect shows (~8% of playback CPU samples). Not changed yet.
- Checks: source suite identical to batch 4 (same 30 known failures); packaged animation-heavy-editing,
  emitter-keyframes, emtr-undo-camera, event-animation-frame, event-focus, footprint-travel, global-animations,
  keyframe-delete, motion-path, movement-gizmo, pose-ik, timeline-scrub, animation-effects, particle-motion-tab,
  motion-inspector pass. transfer: every check ok, then cut off at ~10 minutes, the same as on the batch 2 build.

## Next batch (from the review)

5. Bigger (left): wire/vertex overlays in GamePreview on the GPU (measured small, see batch 5); split
   `transplantRun` (2,441 lines); shared small helpers (clamp ×13, subtree ×9, node lists ×11); PDFs out of
   the repo (77 MB).
