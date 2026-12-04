# Model Maker Round 8

Local worktree `codex/model-maker-4`, starting at `4e645b03`.

## 1. Reference study

[Study report](../model-maker-4-study/report.html) · [Measured data](../model-maker-4-study/data.json)

The study covers all fourteen gate references. Nine missing SD files were read through MDLxL's local game-file reader. The body table records the first Stand sample used, mesh and bone evidence, bilateral measurements, section heights, and exclusions. Integrated equipment and missing anatomy are identified per reference. The anatomy study covers SD, Gluma, HerrDave and the owner's detailed geometry. Facial-hair meshes from both supplied archives were extracted into the study workspace.

The offline hand-back check first failed on the missing `data.json`. Its command is `node test/model-maker-reference-study.cjs D:/Codex/model-maker-4-study`.
