# MDLxL 0.41.2

Warcraft III model editor. This source continues the requested MDLVis rebuild lane, with the MDLxL name and icon. Downloads and multilingual update posts are available at [Low Polyworks](https://www.lowpolyworks.com/mdlxl).

## Windows release

Extract the whole ZIP and run MDLxL.exe. Keep its resources, Backgrounds, BitsAndParts and Addons folders together.

## Source development

Use Node.js 22.12 or newer and pnpm.

- `pnpm install --frozen-lockfile` installs dependencies.
- `pnpm run fetch-ffmpeg` downloads the pinned, hash-verified FFmpeg used for GIF recording.
- `pnpm test` runs the compatibility tests.
- `pnpm run test:source` runs the full suite.
- `pnpm run build` builds `dist/`.
- `pnpm start` launches the desktop app directly from the checkout.
- `pnpm run dev` starts browser development.
- `pnpm run package` creates the Windows package under `release/MDLxL-win32-x64`. No installer is required.

The `dist/` build output and the FFmpeg binaries are not stored in git. After pulling source changes, rebuild before launching: `pnpm run build`, then `pnpm start`.

## Testing

`pnpm test` runs the 57 compatibility regression tests; `pnpm run test:source` runs the full suite, including the restored historical tests. CI runs both. See [the compatibility fix status](docs/MDL-MDX-COMPATIBILITY-FIXES.md) for coverage and limitations.

## Agent context

Codex and Claude Code share [AGENTS.md](AGENTS.md). Use the [project map](docs/agent-map.md)
to find a feature and the [task handovers](docs/agent-tasks/README.md) when continuing work.
Agents maintain these documents as part of the task.

## Current version

Version 0.41.2 starts the current Codex of the new ChatGPT or Codex desktop app, so new models such as GPT-6.3 Astra work, lets Codex run its scripts in the chat's work folder on Windows, and updates the AI price list.

From 0.41.0: adds Model Maker (MAKE), XFER Tune, MDLxL for macOS, smoother POSE body edits, bone names on hover, the Wraith Strike FX attack and FX skin layers, UV Box/Cylinder/Unwrap from loose points, emitters while scrubbing the timeline, the Antigravity AI provider, smaller XFER files, and faster playback, startup, edits and saves. See [the release notes](docs/RELEASE-0.41.0.md).

From 0.40.4: adds Remove MDLxL from Windows in Settings > Configuration > File icons, which takes MDLxL out of Windows before its folder is deleted. See [the hotfix notes](docs/RELEASE-0.40.4.md).

From 0.40.3: adds XFER (Transfer, a work in progress; see its guide), − and + on every slider, the Cut tool, UV Fit, Motion path and Local axes in Movement, FX quick views, Necessary only bounds in OptimizeXL, Report a problem and more AI providers. ANIM is removed for now. See [the release notes](docs/RELEASE-0.40.3.md).

From 0.40.2: Vertices show the same colours as Animations with anti-aliasing on. See [the hotfix notes](docs/RELEASE-0.40.2.md).

From 0.40.1: this release makes Vertices open with RGB on so its colours match Animations, fixes Additive fading, per-texture wrap and the Animations Shadows switch, and adds Bundle Textures, six UV Wrapper tools, an empty start workspace and button feedback. See [the hotfix notes](docs/RELEASE-0.40.1.md).

From 0.40.0: this release adds an Animated pose preview to Vertices, Forge tools in the Vertex editor (Call Upon Forge), Bone Namer, right-click menus for EMTR and LIBR, Bitz library management, Preview RGB and Hide Extras in the UV Wrapper, hero glow review, a redesigned FX window with your own saved looks, one Objects switch with keyframe diamonds in Movement, elemental ribbon sweeps, several weapon glows in Glow Up, Spawn Object previews, and POSE handle symbol sets and handles that name their job on hover. See [the release notes](docs/RELEASE-0.40.0.md).

From 0.39.0: this release adds a new Citadel Paint New base coat layout with Detail, one Calculate extents, Rotate handles and native weapon ribbons in EMTR, emitter preview in FX, OptimizeXL Remove exact redundancy, and Wiggle for checking bone binding. See [the release notes](docs/RELEASE-0.39.0.md).

From 0.38.3: models saved after OptimizeXL (or after adding a model's first collision shapes, ribbons or attachments) could show stretched spikes in Warcraft III, and saving now uses the game's section order. It also keeps recovery saving after Citadel Paint, during heavy clicking and while closing, adds the AI console's Local workspace with Open as new model / Merge, and translates every Hive finding into Spanish, Russian and Chinese. See [the hotfix notes](docs/RELEASE-0.38.3.md).

From 0.38.2: the permanent portable ZIP download, smoother editor responsiveness and recovery, UV Wrapper dragging and rotation, OptimizeXL playback and unused pivots, small file icons, persistent Select through, and French and German interface translations.

From 0.38.0: moves the model controls to the top toolbar with open models as tabs along the bottom, makes Compact Set the default geoset list with geoset tabs, and adds Workplane Constraints with one shared Move and Rotate gizmo and an orange Shift lock badge. FX (Global Animation Maker) gives model parts permanent looks on their own global sequences; EMTR adds Library effects the way ribbons are added, and new weapon ribbons stay bright at the weapon. Sphereomancer keeps a steady preview and adds squares; Library textures browse in World Editor Style; live drags update once per frame; a Fix model prompt repairs keyframe-only values that blocked saving. AI offload birds are removed in favour of one direct chat per model tab. MDLxL retries with software rendering when WebGL fails, and this updater also accepts the fixed download name used from 0.38.2. From 0.37.2: UV Wrapper Rotate turns with the mouse one for one, ignores every 3D rotation setting and no longer snaps when the mouse is over the piece. From 0.37.1: UV Wrapper Rotate follows the mouse around the selection again instead of the 3D rotation rules, Bitz Replace Part keeps the Bit's own size, Save is back on the toolbar, Sort My Mess keeps the camera, API-key AI loads its model list, and updates show an installing window. From 0.37.0: it includes everything from the recalled 0.36.0 and adds an optional World-space bound in OptimizeXL animation optimization, which checks how the whole model moves and often saves two to three times more on over-keyed models. Auto Corpse no longer turns a separate weapon skeleton into a skull, and Delete, Ctrl+Z and Escape work wherever focus is in the corpse and blood editors; Attachemator Esc cancels bone picking. Tools now reuse what a model already has instead of creating textures, materials, animations or geosets on their own, and Auto Corpse decays the body itself like Blizzard's units. From 0.36.0: it gives Rotate one Along the ring rule in every editor, Smooth edges in every 3D view with sharp editor lines, and shared window keys, sliders and number boxes. Citadel Paint follows the same camera and mouse settings; Inspector rebuilds SD-style normals. Showcase adds recording quality levels, shorter endings and custom fonts. Auto Corpse gains corpse and blood editors, Library previews and AI chats are more reliable, and MDX saves omit empty animation tracks rejected by War3 Model Editor 1.07. The codebase audit also replaces duplicated helpers and makes the packaged tests use the packaged app.

## Releases

Releases are built by GitHub Actions; see [docs/AUTO_UPDATES.md](docs/AUTO_UPDATES.md).

## Add-ons and notices

The **AI** icon (first in the module dock; hidden in VIS) connects Codex, Claude or a compatible API to model edits,
live selections, animation, viewport inspection and program help. External AI clients
can use the same tools over MCP. See [AI setup and tools](docs/AI-HOOK.md).

See [docs/ADDONS.md](docs/ADDONS.md) for add-ons and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for component credits.

## Release history

Newest first. Translations are linked in parentheses. Older text that existed only in the README is preserved in [docs/RELEASE-HISTORY-LEGACY.md](docs/RELEASE-HISTORY-LEGACY.md).

- [0.41.2](docs/RELEASE-0.41.2.md) ([ES](docs/RELEASE-0.41.2-ES.md), [RU](docs/RELEASE-0.41.2-RU.md), [ZH-CN](docs/RELEASE-0.41.2-ZH-CN.md), [FR](docs/RELEASE-0.41.2-FR.md), [DE](docs/RELEASE-0.41.2-DE.md))
- [0.41.1](docs/RELEASE-0.41.1.md) ([ES](docs/RELEASE-0.41.1-ES.md), [RU](docs/RELEASE-0.41.1-RU.md), [ZH-CN](docs/RELEASE-0.41.1-ZH-CN.md), [FR](docs/RELEASE-0.41.1-FR.md), [DE](docs/RELEASE-0.41.1-DE.md))
- [0.41.0](docs/RELEASE-0.41.0.md) ([ES](docs/RELEASE-0.41.0-ES.md), [RU](docs/RELEASE-0.41.0-RU.md), [ZH-CN](docs/RELEASE-0.41.0-ZH-CN.md), [FR](docs/RELEASE-0.41.0-FR.md), [DE](docs/RELEASE-0.41.0-DE.md))
- [0.40.4](docs/RELEASE-0.40.4.md) ([ES](docs/RELEASE-0.40.4-ES.md), [RU](docs/RELEASE-0.40.4-RU.md), [ZH-CN](docs/RELEASE-0.40.4-ZH-CN.md), [FR](docs/RELEASE-0.40.4-FR.md), [DE](docs/RELEASE-0.40.4-DE.md))
- [0.40.3](docs/RELEASE-0.40.3.md) ([ES](docs/RELEASE-0.40.3-ES.md), [RU](docs/RELEASE-0.40.3-RU.md), [ZH-CN](docs/RELEASE-0.40.3-ZH-CN.md), [FR](docs/RELEASE-0.40.3-FR.md), [DE](docs/RELEASE-0.40.3-DE.md))
- [0.40.2](docs/RELEASE-0.40.2.md) ([ES](docs/RELEASE-0.40.2-ES.md), [RU](docs/RELEASE-0.40.2-RU.md), [ZH-CN](docs/RELEASE-0.40.2-ZH-CN.md), [FR](docs/RELEASE-0.40.2-FR.md), [DE](docs/RELEASE-0.40.2-DE.md))
- [0.40.1](docs/RELEASE-0.40.1.md) ([ES](docs/RELEASE-0.40.1-ES.md), [RU](docs/RELEASE-0.40.1-RU.md), [ZH-CN](docs/RELEASE-0.40.1-ZH-CN.md), [FR](docs/RELEASE-0.40.1-FR.md), [DE](docs/RELEASE-0.40.1-DE.md))
- [0.40.0](docs/RELEASE-0.40.0.md) ([ES](docs/RELEASE-0.40.0-ES.md), [RU](docs/RELEASE-0.40.0-RU.md), [ZH-CN](docs/RELEASE-0.40.0-ZH-CN.md), [FR](docs/RELEASE-0.40.0-FR.md), [DE](docs/RELEASE-0.40.0-DE.md))
- [0.39.0](docs/RELEASE-0.39.0.md) ([ES](docs/RELEASE-0.39.0-ES.md), [RU](docs/RELEASE-0.39.0-RU.md), [ZH-CN](docs/RELEASE-0.39.0-ZH-CN.md), [FR](docs/RELEASE-0.39.0-FR.md), [DE](docs/RELEASE-0.39.0-DE.md))
- [0.38.3](docs/RELEASE-0.38.3.md) ([ES](docs/RELEASE-0.38.3-ES.md), [RU](docs/RELEASE-0.38.3-RU.md), [ZH-CN](docs/RELEASE-0.38.3-ZH-CN.md), [FR](docs/RELEASE-0.38.3-FR.md), [DE](docs/RELEASE-0.38.3-DE.md))
- [0.38.2](docs/RELEASE-0.38.2.md) ([ES](docs/RELEASE-0.38.2-ES.md), [RU](docs/RELEASE-0.38.2-RU.md), [ZH-CN](docs/RELEASE-0.38.2-ZH-CN.md), [FR](docs/RELEASE-0.38.2-FR.md), [DE](docs/RELEASE-0.38.2-DE.md))
- [0.38.0](docs/RELEASE-0.38.0.md) ([ES](docs/RELEASE-0.38.0-ES.md), [RU](docs/RELEASE-0.38.0-RU.md), [ZH-CN](docs/RELEASE-0.38.0-ZH-CN.md))
- [0.37.2](docs/RELEASE-0.37.2.md) ([ES](docs/RELEASE-0.37.2-ES.md), [RU](docs/RELEASE-0.37.2-RU.md), [ZH-CN](docs/RELEASE-0.37.2-ZH-CN.md))
- [0.37.1](docs/RELEASE-0.37.1.md) ([ES](docs/RELEASE-0.37.1-ES.md), [RU](docs/RELEASE-0.37.1-RU.md), [ZH-CN](docs/RELEASE-0.37.1-ZH-CN.md))
- [0.37.0](docs/RELEASE-0.37.0.md) ([ES](docs/RELEASE-0.37.0-ES.md), [RU](docs/RELEASE-0.37.0-RU.md), [ZH-CN](docs/RELEASE-0.37.0-ZH-CN.md))
- [0.36.0](docs/RELEASE-0.36.0.md) ([ES](docs/RELEASE-0.36.0-ES.md), [RU](docs/RELEASE-0.36.0-RU.md), [ZH-CN](docs/RELEASE-0.36.0-ZH-CN.md))
- [0.35.0](docs/RELEASE-0.35.0.md) ([ES](docs/RELEASE-0.35.0-ES.md), [RU](docs/RELEASE-0.35.0-RU.md), [ZH-CN](docs/RELEASE-0.35.0-ZH-CN.md))
- [0.34.0](docs/RELEASE-0.34.0.md) ([ES](docs/RELEASE-0.34.0-ES.md), [RU](docs/RELEASE-0.34.0-RU.md), [ZH-CN](docs/RELEASE-0.34.0-ZH-CN.md))
- [0.33.0](docs/RELEASE-0.33.0.md) ([ES](docs/RELEASE-0.33.0-ES.md), [RU](docs/RELEASE-0.33.0-RU.md), [ZH-CN](docs/RELEASE-0.33.0-ZH-CN.md))
- [0.32.1](docs/RELEASE-0.32.1.md) ([ES](docs/RELEASE-0.32.1-ES.md), [RU](docs/RELEASE-0.32.1-RU.md), [ZH-CN](docs/RELEASE-0.32.1-ZH-CN.md))
- [0.32.0](docs/RELEASE-0.32.0.md) ([ES](docs/RELEASE-0.32.0-ES.md), [RU](docs/RELEASE-0.32.0-RU.md), [ZH-CN](docs/RELEASE-0.32.0-ZH-CN.md))
- [0.31.0](docs/RELEASE-0.31.0.md) ([ES](docs/RELEASE-0.31.0-ES.md), [RU](docs/RELEASE-0.31.0-RU.md), [ZH-CN](docs/RELEASE-0.31.0-ZH-CN.md))
- [0.30.1](docs/RELEASE-0.30.1.md) ([ES](docs/RELEASE-0.30.1-ES.md), [RU](docs/RELEASE-0.30.1-RU.md), [ZH-CN](docs/RELEASE-0.30.1-ZH-CN.md))
- [0.30.0](docs/RELEASE-0.30.0.md) ([ES](docs/RELEASE-0.30.0-ES.md), [RU](docs/RELEASE-0.30.0-RU.md), [ZH-CN](docs/RELEASE-0.30.0-ZH-CN.md)) - unpublished draft, superseded by 0.30.1.
- [0.29.2](docs/RELEASE-0.29.2.md) ([ES](docs/RELEASE-0.29.2-ES.md), [RU](docs/RELEASE-0.29.2-RU.md), [ZH-CN](docs/RELEASE-0.29.2-ZH-CN.md))
- [0.29.1](docs/RELEASE-0.29.1.md) ([ES](docs/RELEASE-0.29.1-ES.md), [RU](docs/RELEASE-0.29.1-RU.md), [ZH-CN](docs/RELEASE-0.29.1-ZH-CN.md))
- [0.29.0](docs/RELEASE-0.29.0.md) ([ES](docs/RELEASE-0.29.0-ES.md), [RU](docs/RELEASE-0.29.0-RU.md), [ZH-CN](docs/RELEASE-0.29.0-ZH-CN.md))
- [0.28.4](docs/RELEASE-0.28.4.md) ([ES](docs/RELEASE-0.28.4-ES.md), [RU](docs/RELEASE-0.28.4-RU.md), [ZH-CN](docs/RELEASE-0.28.4-ZH-CN.md))
- [0.28.3](docs/RELEASE-0.28.3.md) ([ES](docs/RELEASE-0.28.3-ES.md), [RU](docs/RELEASE-0.28.3-RU.md), [ZH-CN](docs/RELEASE-0.28.3-ZH-CN.md))
- [0.28.2](docs/RELEASE-0.28.2.md) ([ES](docs/RELEASE-0.28.2-ES.md), [RU](docs/RELEASE-0.28.2-RU.md), [ZH-CN](docs/RELEASE-0.28.2-ZH-CN.md))
- [0.28.1](docs/RELEASE-0.28.1.md) ([ES](docs/RELEASE-0.28.1-ES.md), [RU](docs/RELEASE-0.28.1-RU.md), [ZH-CN](docs/RELEASE-0.28.1-ZH-CN.md))
- [0.28.0](docs/RELEASE-0.28.0.md) ([ES](docs/RELEASE-0.28.0-ES.md), [RU](docs/RELEASE-0.28.0-RU.md), [ZH-CN](docs/RELEASE-0.28.0-ZH-CN.md))
- [0.27.0](docs/RELEASE-0.27.0.md) ([ES](docs/RELEASE-0.27.0-ES.md), [RU](docs/RELEASE-0.27.0-RU.md), [ZH-CN](docs/RELEASE-0.27.0-ZH-CN.md))
- [0.26.0](docs/RELEASE-0.26.0.md) ([ES](docs/RELEASE-0.26.0-ES.md), [RU](docs/RELEASE-0.26.0-RU.md), [ZH-CN](docs/RELEASE-0.26.0-ZH-CN.md))
- [0.25.1](docs/RELEASE-0.25.1.md) ([ES](docs/RELEASE-0.25.1-ES.md), [RU](docs/RELEASE-0.25.1-RU.md), [ZH-CN](docs/RELEASE-0.25.1-ZH-CN.md))
- [0.25.0](docs/RELEASE-0.25.0.md) ([ES](docs/RELEASE-0.25.0-ES.md), [RU](docs/RELEASE-0.25.0-RU.md), [ZH-CN](docs/RELEASE-0.25.0-ZH-CN.md))
- [0.24.2](docs/RELEASE-0.24.2.md) ([ES](docs/RELEASE-0.24.2-ES.md), [RU](docs/RELEASE-0.24.2-RU.md), [ZH-CN](docs/RELEASE-0.24.2-ZH-CN.md))
- [0.24.1](docs/RELEASE-0.24.1.md) ([ES](docs/RELEASE-0.24.1-ES.md), [RU](docs/RELEASE-0.24.1-RU.md), [ZH-CN](docs/RELEASE-0.24.1-ZH-CN.md))
- [0.24.0](docs/RELEASE-0.24.0.md) ([ES](docs/RELEASE-0.24.0-ES.md), [RU](docs/RELEASE-0.24.0-RU.md), [ZH-CN](docs/RELEASE-0.24.0-ZH-CN.md))
- [0.23.0](docs/RELEASE-0.23.0.md) ([ES](docs/RELEASE-0.23.0-ES.md), [RU](docs/RELEASE-0.23.0-RU.md), [ZH-CN](docs/RELEASE-0.23.0-ZH-CN.md))
- [0.22.1](docs/RELEASE-0.22.1.md)
- [0.22.0](docs/RELEASE-0.22.0.md) ([ES](docs/RELEASE-0.22.0-ES.md), [RU](docs/RELEASE-0.22.0-RU.md), [ZH-CN](docs/RELEASE-0.22.0-ZH-CN.md))
- [0.21.2](docs/RELEASE-0.21.2.md) ([ES](docs/RELEASE-0.21.2-ES.md), [RU](docs/RELEASE-0.21.2-RU.md), [ZH-CN](docs/RELEASE-0.21.2-ZH-CN.md))
- [0.21.1](docs/RELEASE-0.21.1.md) ([ES](docs/RELEASE-0.21.1-ES.md), [RU](docs/RELEASE-0.21.1-RU.md), [ZH-CN](docs/RELEASE-0.21.1-ZH-CN.md))
- [0.21.0](docs/RELEASE-0.21.0.md) ([ES](docs/RELEASE-0.21.0.es.md), [RU](docs/RELEASE-0.21.0.ru.md), [ZH](docs/RELEASE-0.21.0.zh.md))
- [0.20.2](docs/RELEASE-0.20.2.md) ([ES](docs/RELEASE-0.20.2-ES.md), [RU](docs/RELEASE-0.20.2-RU.md), [ZH-CN](docs/RELEASE-0.20.2-ZH-CN.md))
- [0.20.1](docs/RELEASE-0.20.1.md) ([ES](docs/RELEASE-0.20.1-ES.md), [RU](docs/RELEASE-0.20.1-RU.md), [ZH-CN](docs/RELEASE-0.20.1-ZH-CN.md))
- [0.20.0](docs/RELEASE-0.20.0.md) ([ES](docs/RELEASE-0.20.0-ES.md), [RU](docs/RELEASE-0.20.0-RU.md), [ZH-CN](docs/RELEASE-0.20.0-ZH-CN.md))
- [0.19.0](docs/RELEASE-0.19.0.md) ([RU](docs/RELEASE-0.19.0-RU.md), [ZH-CN](docs/RELEASE-0.19.0-ZH-CN.md))
- [0.18.8](docs/RELEASE-0.18.8.md) ([RU](docs/RELEASE-0.18.8-RU.md), [ZH-CN](docs/RELEASE-0.18.8-ZH-CN.md))
- [0.18.7](docs/RELEASE-0.18.7.md) ([RU](docs/RELEASE-0.18.7-RU.md), [ZH-CN](docs/RELEASE-0.18.7-ZH-CN.md))
- [0.18.6](docs/RELEASE-0.18.6.md) ([RU](docs/RELEASE-0.18.6-RU.md), [ZH-CN](docs/RELEASE-0.18.6-ZH-CN.md))
- [0.18.5](docs/RELEASE-0.18.5.md) ([RU](docs/RELEASE-0.18.5-RU.md), [ZH-CN](docs/RELEASE-0.18.5-ZH-CN.md))
- [0.18.4](docs/RELEASE-0.18.4.md)
- [0.18.3](docs/RELEASE-0.18.3.md)
- [0.18.2](docs/RELEASE-0.18.2.md)
- [0.18.1](docs/RELEASE-0.18.1.md)
- [0.18.0](docs/RELEASE-0.18.0.md) ([RU](docs/RELEASE-0.18.0-RU.md), [ZH-CN](docs/RELEASE-0.18.0-ZH-CN.md))
- [0.17.1](docs/RELEASE-0.17.1.md)
- [0.17.0](docs/RELEASE-0.17.0.md) ([RU](docs/RELEASE-0.17.0-ru.md), [ZH](docs/RELEASE-0.17.0-zh.md))
- [0.16.1](docs/RELEASE-0.16.1.md) ([RU](docs/RELEASE-0.16.1-RU.md), [ZH-CN](docs/RELEASE-0.16.1-ZH-CN.md))
- [0.16.0](docs/RELEASE-0.16.0.md) ([RU](docs/RELEASE-0.16.0-RU.md), [ZH-CN](docs/RELEASE-0.16.0-ZH-CN.md))
- [0.15.2](docs/RELEASE-0.15.2.md) ([RU](docs/RELEASE-0.15.2-RU.md), [ZH-CN](docs/RELEASE-0.15.2-ZH-CN.md))
- [0.15.1](docs/RELEASE-0.15.1.md) ([RU](docs/RELEASE-0.15.1-RU.md), [ZH-CN](docs/RELEASE-0.15.1-ZH-CN.md))
- [0.15.0](docs/RELEASE-0.15.0.md)
- [0.14.1](docs/RELEASE-0.14.1.md)
- [0.14.0](docs/RELEASE-0.14.0.md)
- [0.13.2](docs/RELEASE-0.13.2.md)
- [0.13.1](docs/RELEASE-0.13.1.md)
- [0.13.0](docs/RELEASE-0.13.0.md)
- [0.11.1](docs/MDLxL-0.11.1-Changes.md)
- 0.11.0 and earlier: [legacy history](docs/RELEASE-HISTORY-LEGACY.md)

Unreleased changes are tracked in [docs/RELEASE-NEXT.md](docs/RELEASE-NEXT.md).
