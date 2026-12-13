# Release 0.41.2 (hotfix)

Status: in progress
Owner / consolidator: Claude Code session `local_d76c56c9-eac6-4316-9fbb-bcbdc57c018f`
Updated: 13 Dec 2026

## Goal

- Owner, 13 Dec: Codex refused Astra 6.3 in 0.41.0; add missing models. "Go ahead and run this hotfix", "fix it ofc"
  (work-folder scripts), "Yes, release". Quick check agreed instead of the full QA and the window sweep.

## Found

- The new ChatGPT desktop app runs Codex from its Windows package; MDLxL kept starting the 10 Nov copy it left in AppData.
- Codex refuses every work-folder command on Windows until a sandbox is chosen. Old and new Codex alike.
- Astra 6.3 and others had no list price, so no cost and no spending limit. OpenAI prices without a long-prompt rate
  gave no valid cost above 272K tokens.

## Checks

- AI source tests: 490 pass, 1 skipped (needs a sign-in). The new tests fail on the old code.
- Real Codex 0.167.0 and 0.177.4 with a pretend AI: conversation, editor tool call, resumed chat, scripts through the MDLxL
  bridge (Node and Python); writing outside the work folder is refused.
- Packaged build, hidden: the model list shows Astra 6.3 (0.40.4 does not), AI window, AI questions, save and reopen pass.
- The owner's own runs on Astra 6.3 completed, including a script that saved the bone list.

## Left over

- On a slow connection the Codex sign-in check can end in a sign-in request although the account is signed in
  (owner, 13 Dec, build 02). Cause not reproduced yet.
- Astra answers with Markdown links to work-folder files; the chat shows them as plain text.
