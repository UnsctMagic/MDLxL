# Antigravity as an AI provider

Status: completed (merged in PR #705, owner: "you can go ahead and merge")
Owner / consolidator: Claude Code
Updated: 1 Dec 2026

## Goal and completion criteria

- Owner, 1 Dec 2026: Gemini CLI sign-in failed. Google now refuses Gemini CLI's free Google-account
  login ("This client is no longer supported for Gemini Code Assist for individuals ... migrate to the
  Antigravity suite"). The owner asked to add Antigravity ("Yes, build it"), to remove Gemini CLI
  from the PC ("since i dont need Gemini CLI remove it"; the npm program was uninstalled) and then from
  MDLxL's provider list ("cli"). A saved Gemini CLI connection moves to Antigravity (`electron/ai-service.cjs`).
- Done when the owner picks **Antigravity** in AI connection settings, Check sign-in and Load models work,
  and a chat edits a model through MDLxL's tools.

## Revision and local state

- Local branch `claude/antigravity` (worktree `.claude/worktrees/antigravity`), not online.
- Test build `TestBuilds\antigravity\MDLxL-win32-x64\MDLxL.exe`, model
  `TestBuilds\test-models\TEST ANTIGRAVITY 01.mdx`.

## How it works

- `src/ai-providers.json` entry `antigravity` (`cli: "agy"`, `acp: true`). `runProvider` sends it to
  `runAcp` in `electron/ai-providers.cjs`.
- Each prompt starts `agy acp` (Agent Client Protocol over stdin/stdout). `session/new` (or `session/resume`
  with `conversation.threadId`) passes MDLxL's MCP link as an `http` server and MDLxL's instructions as
  `_meta.antigravity.systemPrompt.append`. `session/set_model` takes the chosen model id. Steering
  messages become further `session/prompt` calls in the same session.
- Permissions: `session/request_permission` is answered by MDLxL. Tools named `mcp_mdlxl_*` are allowed.
  Antigravity's own shell and file tools are allowed only when the chat has a work folder.
- Models: `agy models` (tab-separated `id  name`, ids carry the thinking level such as `-high`).
- `agy.exe` is found on PATH or in `%LOCALAPPDATA%\agy\bin` (`electron/ai-process.cjs`).
- Gemini rejects a tool schema array without `items`. `mdlxl_patch` `operations[].items` now says
  `items: {}`; it was the only one among the 23 tools.
- Gemini CLI is removed: `runCli` now serves GitHub Copilot CLI only.

## Checks run

- `test/ai-more-providers.test.js` stand-in `agy` (tools, permission answers, picture, resume, lost
  session, steering, work folder, model list). All `test/ai-*.test.js` pass (507, 1 skipped, after the Gemini CLI removal).
- `test/ai-connection-settings.test.js` hashes updated twice; each time every earlier hash matched with only the provider option change undone.
- The test build in `TestBuilds\antigravity` predates the Gemini CLI removal (it still lists Gemini CLI); not rebuilt because the owner had it open.
- Real Antigravity (owner's sign-in), hidden packaged build: chose Antigravity, Check sign-in, Load models
  (20 models), asked about the open test model; it answered through MDLxL's tools, no page errors.

## Next

- None. Merged in PR #705.
