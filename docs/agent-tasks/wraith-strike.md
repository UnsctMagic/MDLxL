# Wraith Strike

Local branch `codex/fx-wraith-strike` starts at `030ab736`. Owner visual review in MDLxL precedes merge.

FX → Attacks → Wraith Strike creates a named copy of the chosen attack. The four diamonds mark vanish, solid, hit and end of hit. An artist can drag them or enter absolute source frames. Short attacks offer an explicit choice between slowing the copy and omitting the halfway twitch. The final pose comes from the chosen attack. The approved tint is fixed teal.

The [editor](../../app/WraithStrike.jsx) previews the same [native model operation](../../src/wraith-strike.js) that Apply commits in one undo step. The [timing](../../src/wraith-strike-timing.js) stays in milliseconds after adjusting the copy speed. The [shell](../../src/wraith-strike-shell.js) retains skin bindings while clustering on a ten-unit grid. Marked weapon polygons use the Add ribbon fitter. Automatic fitting takes the forward upper strip of a detected weapon. The fixed clouds use posed body bounds with weapon-only pieces excluded. A later attack can reuse the native shell, ribbon and fixed emitter positions after save and reopen.

The [packaged UI check](../../test/wraith-strike.electron.cjs) exercises the FX entry, both short-attack choices, marker dragging, camera rotation, Apply, ten capture frames and Undo.

The [timing checks](../../test/wraith-strike-timing.test.js) run in the source suite. The [real-model comparison](../../test/manual/wraith-strike.test.js) reads Khamul20 and Khamul29 from the permanent `fx-wraith-strike` fixture folder. The reference uses Nazgul Slam at 36650–38262 ms with marks 36817, 37237, 37320 and 37429. The generated review model keeps the source sequence and adds Attack Slam - Wraith Strike. It is 273,980 bytes against the original 237,715. The shell has 452 vertices and 844 faces. Earlier native material passes, texture ordering and original bone motion are covered by the comparison.

Local review files live in `D:\Codex\fx-wraith-review`. The owner judges the look in the packaged editor. Warcraft III gameplay is unverified.
