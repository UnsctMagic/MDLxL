# Shared task handovers

Agents maintain these notes; the user describes work normally. Create a note only
for a substantial task that needs continuation across sessions or agents. Reuse
an existing topic handoff for the same task instead of creating competing notes.

## Current tasks

| Task | State | Note / owner |
| --- | --- | --- |
| Tune Swing: mark bones Ball or Chain in XFER Tune so a flail, cape or skirt follows the motion (owner, 8 Dec) | Engine (controlled follow) and Tune controls built; test build `tune-swing-01` with the owner; local on `claude/tune-swing` | [Tune Swing](tune-swing.md) / Claude Code |
| XFER transplant fix plan (owner, 26 Nov: "Fable reviews and plans, Opus writes, builds, tests"): Seam fix removed, reasonable test set with byte check, hole veto, hand trim, front legs (Use arms / Mirror legs), Seat only where needed | Steps 1-6 built; step 8 sheet `cases-reasonable.json` made, packaging and hidden click with the checker; step 7 after the owner's grades; local on `codex/xfer-toggles` | [Fable plan](xfer-fable-plan.md), reports in [XFER toggles](xfer-toggles.md) / Fable plans, Opus codes |
| XFER toggles: every repair a switch, suggested combo, no gating (owner, 23 Nov) | Contract written; CP1 next; local on `codex/xfer-toggles` | [XFER toggles](xfer-toggles.md) / Codex builds, Claude Code reviews each checkpoint |
| Model Maker: humanoid base bodies with race molds, sliders, gold handles and sculpt brushes (owner, 3 Dec) | Rounds 4 and 5 (lean bodies, Frame and Legs sliders, plain starting face, opening mouth; textures per part, horn and ear sliders, claws, spikes, mane and fur, Simplify, Edit UV) are local on `claude/model-maker`, on top of the combined round 3. Build 10 is with the owner for hand-testing. | [Model Maker](model-maker.md), [round 3 work order](model-maker-round3-codex.md) / Codex and Claude Code |
| Model Maker round 8: the owner's wish list from the 0.41.0 pre-release (horns, hands, feet, belly, tail, armour look, facial hair, Pull together, proportions gate) plus busy state for Box/Cylinder Projection | Work order written, waiting for the owner's yes; Codex ("astra") builds on `codex/model-maker-4` | [Round 8 work order](model-maker-round8-codex.md), [wish list](model-maker-wishlist.md) / Codex builds, Claude Code reviews |
| Transfer (XFER): animation between models by body part | Engine and window built on local branch `claude/transfer-xl`; not online | [Transfer](transfer-xl.md) / Claude Code |
| Recognition: limb or hanging cloth, in the shared POSE recogniser | A to D built (engine answer; the rig carries it as a bone chain marked cloth; Transfer leaves cloth out of the limbs); awaits the owner's look in POSE, Bone Namer and Transfer; local on `claude/transfer-xl` | [Limb or cloth](recognition-limb-or-cloth.md) / Claude Code |
| XFER both ways: retargeting and skeleton transplant (owner: "XFER needs to offer both") | Stage 1 built (bones pair by role, hips keep their stance); stages 2 to 5 planned; test build `transfer-xl-16`; local on `claude/transfer-xl` | [XFER both ways](xfer-both-ways.md) / Claude Code |
| XFER Transplant: Auto fix (owner: "offer users an AUTO FIX ... as an option") | Step 1 built (weapon hand, markers, loose weapon, legless trunk; checkbox off by default); test build `transfer-xl-32`; awaits the owner's grades; local on `claude/xfer-auto-fix` | [Auto fix](xfer-auto-fix.md) / Claude Code |
| XFER look check: catch broken transplants before the owner sees them (owner: "Yes, build the check") | Built and tuned on 295 graded results (held out: 37 of 59 bad caught, 23 of 139 good flagged); sweep of 888 pairs running; local on `claude/xfer-look-check` | [Look check](xfer-look-check.md) / Claude Code |
| Review fix 1, Part B: FX window (A3–A5) | FX redesign merged in PR #645 (956e0259) instead of `claude/fx-editor`; A3–A5 not rechecked against it; Part A merged in PR #635 | [Contract 1](review-1-fx-references.md) / Codex |
| AI hook learning facts, case 2 (owner edits, every-clip checks, rig/size review, standing requirements) | Study done; not acted on | [AI hook learning facts](ai-hook-learning-facts.md) / Claude Code |

Keep this table limited to current work. On completion, mark the note completed
with its result/revision, remove its table entry, and leave the note as searchable
history. Do not read completed notes or the whole folder at startup.

## Maintain a useful handover

Use [TEMPLATE.md](TEMPLATE.md) for new tasks, with a descriptive filename.
Keep the goal, decisions, current state and next action up to date; replace stale
status rather than appending a tool-by-tool diary. Update after meaningful
discoveries, useful milestones, and before a tool/agent/session handoff.
Separate verified facts from assumptions and pending tests. Record failures only
when knowing why they failed can prevent repeated investigation.

Put durable implementation knowledge in the existing topic guide and link it.
Keep task-specific revisions, local state and blockers in the task note.
Do not turn a handover into a second source manual or copy private conversations,
credentials, global settings or built-in memory stores into the repository.

## Switching tools or checkouts

1. The outgoing agent records the branch, base/relevant revision, exact unfinished
   files and checks, any PR, and the next concrete action. Commit code and the
   matching note together when appropriate; disclose any uncommitted work.
2. The receiving agent inspects `git status --short --branch`, `git rev-parse HEAD`,
   relevant history and `git diff` / `git diff --cached`. Compare them with the
   note before relying on its findings. Do not overwrite unrelated work.
3. Continue the task's named branch. Checkouts and worktrees on the owner's PC see
   local branches directly, so hand over the local branch; nothing is pushed for a
   handover (branches go online only when the owner says "merge"). Uncommitted/ignored
   files require an explicit handoff too. Record how any needed local fixture is obtained.
4. Read only the matching map entry and current note, then inspect the owner code.
   Correct stale statements and distinguish already verified results from new gaps.

Shared files do not synchronize branches, worktrees, computers or cloud checkouts.
Switching clients does not transfer private conversations or either client's
memory. No daemon, external memory service or global configuration change is needed.
Do not assume the other tool is on the same revision because its folder has the
same project name.

For concurrent work, use a separate note per task. Give each delegate a bounded
job, relevant paths, known findings, constraints and expected output. Name one
owner to reconcile shared findings and map edits; avoid overlapping writes and
repeating repository-wide discovery.

## Instruction discovery

The repository's common rules belong in root [AGENTS.md](../../AGENTS.md).
Root [CLAUDE.md](../../CLAUDE.md) imports it with `@AGENTS.md`, not a copied body.
The map, template and task notes use ordinary links and are opened only when relevant.

- Codex builds its startup instruction chain from the repository root to its
  starting directory; a local `AGENTS.override.md` takes precedence over
  `AGENTS.md`. Starting at root does not automatically preload every subtree.
- Claude expands its `CLAUDE.md` imports relative to the importing file. Ancestor
  instructions load at startup; subtree instructions load when working with files
  there. The explicit root import also supports clients without native AGENTS support.
- Before editing a deeper area, both agents check that target's ancestor directories
  for applicable rules, even if their client has not loaded them automatically.
  If a future nested common rule is needed, put it in a nested `AGENTS.md` and
  add a sibling `CLAUDE.md` with only `@AGENTS.md` plus necessary Claude-specific
  guidance. Do not import the parent again or import the documentation tree.
  If an override already exists, inspect it and reconcile the effective rules
  for both tools rather than assuming Claude reads Codex overrides.
- There were no nested instruction files at setup. Do not add empty per-directory
  files just to mirror the tree. New nested requirements should remain selective.
- Global/private instructions are separate. A conflicting personal branch rule or
  client override must be surfaced, not silently rewritten. The user's explicit
  task branch and approval boundaries remain the starting point.

For loading diagnostics only, consult the official
[Codex discovery guide](https://developers.openai.com/codex/guides/agents-md) and
[Claude memory/import guide](https://code.claude.com/docs/en/memory).
Start a fresh session in the intended checkout after changing startup instructions.
Use Claude's `/context` or `/memory` to inspect loaded files; ask Codex to identify
its instruction sources. Actual client loading must be distinguished from a static
import/path check. No client settings are changed by this documentation.

## Assess whether this helps

On future comparable tasks, record time to locate the owner, repeated file reads
or repeated investigations, and missing/stale handoff facts. Compare similar scope
and available context; use client context/token counts if available. Do not claim
a percentage saving without measurements. Fix recurring navigation gaps in the
map or existing guide rather than increasing mandatory startup reading.
