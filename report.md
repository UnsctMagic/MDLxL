# Model Maker Round 8

Local branch `codex/model-maker-4` starts at `4e645b03`. Open [TEST MODEL MAKER 13](TestBuild/TEST%20MODEL%20MAKER%2013.cmd) to launch the portable editor with the named Footman. The [fourteen comparison sheets and recipes](gate/README.md) are ready for visual grading. The Troll's folded stance, several raised weapon arms and the Tauren's side heel remain visible differences.

## Mouth, hand and outline follow-up

**Mouth.** Enabling Mouth starts with coincident lips on all fourteen molds. Test mouth animates a closed copy of the shaped mesh, opens the jaw over the first second, and returns it to the seam over the second. Its dark lining becomes visible while the lips separate. The upper and lower rim points near the shared corner have separate skin weights even after face subdivision. Stopping returns to the authored pose, including any manual Mouth open setting in a saved body. On a previously saved open body, switching Mouth off and on puts that body at the new closed setting. [Native face animation study](../model-maker-4-study/mouth-study/report.md)

**Hand → Unchunk.** At zero the old hand remains available. On a fist the slider smooths the wrist-to-palm transition. With Fingers, the first positive step connects the digit roots to sockets in the palm and creates the webs between them. At 100 the wrist tapers into the palm, and each finger narrows from its own socket. I checked the pictured hand at width 4.25, length 7, thickness 9 and Hand Polygons ×4. [Same camera at Unchunk 0 and 100](../model-maker-4-study/finishing-verification/hand.png). Finger settings, claws, per-side editing and sculpting remain available. [Lord of Change and Great Unclean One reference hands](../model-maker-4-study/hand-study/report.md)

**Outline.** Click mesh points along the edge you want to shape. For a shoulder cover, mark one outer tip, the middle of the front edge and the other outer tip in that order. Drag the middle mark down toward the waist. The two outer marks stay pinned. The mesh edges along each side of the V line up in the current view and keep their original depth. Dragging elsewhere rotates the view normally. A completed drag is one Undo step. New outline clears the marks and keeps the shape. The edits are stored with the body and included by Finish shaping. For a finer outline, raise Polygons on the part to give it more points. [Packaged shoulder-to-waist example](../model-maker-4-study/finishing-verification/shoulder-outline.png)

The three packaged checks initially failed on the old build. The narrow-hand check also caught a flare beyond the second finger section during development. The final package passed all three gestures with the normal mouse controls, including Undo, Redo and Finish shaping. The named Footman opened from the installed build using an isolated test profile. The 1,057 active renderer assets matched the tested package byte for byte. The portable profile stayed in place and the settings file retained its hash. [Packaged results](../model-maker-4-study/finishing-verification/release-finishing.log) · [Installed startup](../model-maker-4-study/finishing-verification/installed-smoke.log) · [Installation receipt](../model-maker-4-study/finishing-verification/verified-handoff.json)

The 14 gate recipes now store the two new defaults. Their positions, normals, faces, UVs and vertex groups match the prior gate recipe meshes. All 14 legal slider replays passed. [Gate replay](../model-maker-4-study/finishing-verification/gate-replay-green.log)

The 5,182-test offline suite initially recorded 5,099 passes, 10 skips and 73 failures. Focused reruns cleared all 35 Model Maker body-range and shortcut-catalog failures, plus 18 test-environment failures. Twenty XFER assertions remain open. Their 99 local source and test dependencies match the pre-follow-up commit `9088ff37` byte for byte. The baseline was not rerun with those fixtures, so the cause inside XFER remains undetermined. [Full suite log](../model-maker-4-study/finishing-verification/source-suite.log.gz) · [Body and hotkey rerun](../model-maker-4-study/finishing-verification/body-hotkeys-regression.log) · [Provider rerun](../model-maker-4-study/finishing-verification/provider-rerun.log) · [Test helper rerun](../model-maker-4-study/finishing-verification/helpers-rerun.log) · [XFER comparison](../model-maker-4-study/finishing-verification/transplant-baseline-source-comparison.json)

## 1. Reference study

[Illustrated measurements](../model-maker-4-study/report.html) · [Combined data](../model-maker-4-study/data.json) · [Study index](../model-maker-4-study/mold-differences.md)

The table records 146 source models with their measurement basis, body-height shares, frontal and lateral ring sections, bone assignments and exclusions. All 14 paired units have all 15 requested measurements. Eight missing gate units and the Mortar Team came through the local game-file reader. Mounted riders, hidden anatomy, integrated armour, hair and unavailable targets are identified in the data. The separate anatomy study traces fingers, toes, horn branches, nails, facial hair and armour to their native triangles. Its deliverable check initially failed because `data.json` did not exist.

## 2. Placement and Mirror

The Head, Hand and Foot each store their own Mirror state. Left and Right edits survive saving. Switching Mirror on copies the chosen side in one undo step. Raise and Apart move roots over the head surface. Turn and Tilt rotate about the root. Ear height serves as the existing raise control. The original package failed at the missing Head Mirror checkbox. The packaged placement run exercised independent sides, relinking and Undo, including camera retention. Right-only geometry, selection, handles and sculpt transfer have source coverage.

## 3. Counts and detail

Horns and tusks support one, two or three on each side, with the extra copies at 70% and 50%. The first count test reported that increasing either count added no geometry. Detail 4 uses the owner's approved 93-triangle budget per shaft. The open base and sampled intermediate sections use seven seven-sided rows, with one extra sample midway. The reference obtains that budget from a branched horn. Each shaft, including its smaller copies, was counted from its faces.

Claws have four independent resolution settings per hand or foot side. Detail 1 preserves the original claw. The authored closed lofts use one row of three, two rows of four, two rows of five, and three rows of five. The five-sided root is supported by Great Unclean One's nail. The larger loft is a reconstruction using the jointed tip and nail evidence. The reference provides no separate three-ring, five-sided nail to copy literally. Authored high-detail shafts and digits retain their own resolution when the surrounding body is subdivided.

## 4. Fist, fingers and the 0.41.0 recipe

Following the owner's clarification, both new and saved bodies use the new fist and belly. The fist has a raised knuckle ridge and an inner pad as part of the palm. The historical thumb geometry is accessible to the old sculpt decoder. At Low, Medium and High the new bare cages have 194/384, 258/512 and 322/640 vertices/triangles. Across the 14 molds and three detail settings the fist change removes 14 vertices and 18 triangles. The untouched historical cage still satisfies the original byte checks.

At Unchunk 0, a Fingers hand has two through five individually selectable closed digits, including its inner thumb. Each follows the hand's length, thickness, spread and curl until individually adjusted. Turn is individual. Knuckle claws attach to a fist and fingertip claws follow a jointed hand. Original tests encountered the separate thumb and missing digits. Selecting a digit outlines its own rings and exposes its own five controls. Viewing the thumb from the palm side made it directly selectable with an ordinary camera orbit and wheel zoom. Ray hits on both sides, individual edits, closed edges, joint weights, opposite-side isolation and transfer of a real old Pull stroke were checked.

## 5. Foot shapes and turning claws

Block has taper, heel lift and a progressively opening cleft. New cleft samples begin on the old polygon edge. Toes and Talon add selectable individual digits. A Talon can have an independent rear toe. Claws turn at each root in the digit's own frame. Curling a toe preserves the sole plane. The original tests found that taper did nothing and toe count added no digits. Ground clearance, finite geometry, opposite sides and split winding were checked separately.

The closest measured Tauren hoof reaches 89.5% frontal and 75.1% side silhouette intersection-over-union. The remaining difference is at the side heel. This used 11,543 sampled legal combinations, including the original foot dimensions. The hoof check remains open for grading. [Front and side hoof comparison](gate/tauren-hoof.png) · [Measurements and controls](gate/tauren-hoof.json)

## 6. Test mouth

The initial Round 8 Test mouth loop started at the current opening. The follow-up starts every preview with the lips closed and returns to that seam over two seconds. It uses the actual jaw node and skin weights. Another part, a second press or animation playback stops it. The original test failed on the missing preview function. In the actual application skinning evaluator, only the jaw matrix changed at one second. Each jaw-bound vertex followed it, no other vertex moved, and the two-second pose exactly matched the start. The preview has no recipe or Undo entry.

## 7. Armour

Chest, Waist, Hips, Forearm, Shin and Foot independently interpolate toward a flat-sided cross-section in their own ring frame. Armour at 100 uses the measured exponent 2.525. It runs before sculpt. All six initial tests found identical outlines. Eighteen further comparisons across all three Details retained the face arrays, joint positions and vertices outside the target rings. The local width and depth spans remained within 0.000002 model units.

## 8. Belly

Waist and Hips expose the same Belly, Belly height, Belly width and Belly drop. The default dome follows the waist across the lower chest, abdomen and pelvis with a cosine falloff across height and width. A moved width or height becomes independent. Drop shapes the lower front. The waist's gold handle follows the midline even when a negative Belly value makes a side vertex protrude farther. Original tests found the controls missing from Hips and no upper front response. The final body and handle suites cover fixed crown, legs, unrelated joints, pointer tracking and old-recipe decoding.

## 9. Tail

Curl, Sway, Tail tip and Detail shape the tail. Point keeps the initial layout. Spade has two flattened end rings, Club rounds to 1.8 times end thickness, and Tuft adds three mane-style tufts. The original tail test failed when full curl produced exactly the original tip. Sway uses the centerline position of each tail section. The Point default retained its original ring coordinates. The tests exercise the four ends, sculpt, dimensions, winding and centerline placement.

## 10. Shoulder width

Chest and Upper arm share `shoulderJointWidth` and the same displayed units. The initial test could find the field only on Chest. The passing test edits through the second field and reads the new value through both.

## 11. Facial hair

The Beard and Moustache sliders appear on Face, or Head with a simple face. Full, Pointed and Forked change the beard's outline. Beard width and Moustache droop adjust their own pieces. A 28-triangle curved open sheet for each follows the Noble Rogue Knight's construction. The beard hangs from the jaw, including on a simple head. The moustache follows the skull below the nose. The longest measured beard is 47.696 model units. The moustache range ends at the Mountain King’s 17.466-unit vertical bind span, using the same measurement axis as Beard. Before implementation no beard vertices existed. All three styles moved every beard vertex and zero moustache vertices in the actual jaw playback check.

## 12. Working colours

The stage displays horns, tusks, claws, spikes and tail in ivory `#e8dcc4`. Hair, including the tail tuft, uses blue-grey `#5f7590`. Textured pieces use their selected texture. Stage colour mapping carries through subdivision and simplification. The original test failed on the missing working-colour function. The model-creation check retains one clay geoset without added material or texture for the uncut untextured fixture.

## 13. Pull together

The first row above the part title switches the recipe's `joined` value. The hip opening (T0 plus crotch against L1) and armhole (T4/T5 against A1) have independently authored outlines. Each pair meets at the average transverse outline while keeping the span between rings. The other interfaces already use shared points. These are the neck/head, chest/neck, waist/chest, hips/waist, elbow, wrist, knee and ankle. The original Dwarf Width 21 fixture protruded at L1. The source check compares the actual outermost thigh point with the joined hip outline and verifies identical joints and triangle indices. At Width 21, the maximum Y of the hip and thigh top is 10.50 and 14.03 with Pull together off. Both measure 12.26 with it on. [Matched front views](../model-maker-4-study/dwarf-pull-together.png)

## 14. Reference ranges and original molds

The calibration converts each usable standing target to the direct slider's units on each mold, with 10% margin at both ends. The range report identifies every per-mold margin that the direct response cannot reach. Hand-width measurements, for example, include a palm whose other dimension and wrist geometry can set the minimum. Frame, Bulk and Legs change multiple measured dimensions together. Seated or obscured measurements retain their source qualifications. The 14 starting mold definitions were preserved.

There are 261 starting differences over 15%, comprising 255 dimension comparisons and six absolute heights. The initial range test failed at the former head-height range of 8 to 90. The widened bounds include head height 0.5–96.5, shin length 8–175 and foot width 4–85.5. The complete >15% starting discrepancies, including absolute heights, are available by pair. [Calibration and remaining limits](../model-maker-4-study/range-limits.md) · [Individual conversions](../model-maker-4-study/range-calibration.json) · [All starting discrepancies](../model-maker-4-study/graded-mold-differences.md)

## 15. Busy feedback

Box Projection and Cylinder Projection paint Working… and set the UV Wrapper's busy state before calculating corners. Completion, point-limit refusal, replacement and close end the pending operation. The projection mathematics stayed in their existing owner. Model Maker uses the same paint opportunity for Detail, Polygons, Finish shaping and Edit UV. Polygon drags coalesce pending values and commit one history step. The initial source test failed on the missing paint helper. The original packaged UV button completed the projection before it showed the required busy frame.

The largest editable model file was 1,876,321 bytes. The most complex editable geoset was Stormforger geoset 43. The hidden Stormforger clicks took 506.65 ms before and 470.33 ms after for Box, and 376.50 ms before and 348.98 ms after for Cylinder. Both projections changed the selected UVs. Undo restored the previous coordinates and the camera stayed in place. The baseline displayed zero working frames. The new buttons displayed three working frames while the old document revision was still present. A real 65,536-point refusal also cleared busy and preserved the mesh.

CPU milliseconds below exclude the paint wait, app automation and camera rendering. They describe the sampled runs. Projection code and corner-copy counts are identical across the two builds.

| Operation | Before, cold | Before, warm median | After, cold | After, warm median |
| --- | ---: | ---: | ---: | ---: |
| Stormforger, 5,348 triangles, Box | 60.05 | 25.32 | 54.30 | 15.30 |
| Stormforger, 5,348 triangles, Cylinder | 22.41 | 14.96 | 21.10 | 21.47 |
| Gnome Lindormr Rider, largest editable file, Box | 4.30 | 2.27 | 6.31 | 2.30 |
| Gnome Lindormr Rider, largest editable file, Cylinder | 1.97 | 2.07 | 2.16 | 2.10 |
| Demon, all-part Polygons ×64 | 92.38 | 26.26 | 105.13 | 25.82 |
| Demon ×64, Medium to High with stage pieces | 73.95 | 30.85 | 77.77 | 30.93 |
| Demon High ×64, Finish shaping | 42.36 | 14.79 | 43.11 | 13.43 |
| Same body, conversion plus MDX serialization | 127.98 | 80.60 | 126.66 | 75.65 |

The raw scan also included HD assets that open read-only in the ordinary editor. On the largest file, HD Knight (7,964,530 bytes), native warm medians were 28.39 → 34.94 ms for Box and 26.25 → 27.31 ms for Cylinder. On the largest geoset, HD HeroBladeMaster (18,596 triangles), they were 43.91 → 46.57 ms for Box and 52.13 → 48.62 ms for Cylinder. [Raw HD samples](../model-maker-4-study/verification/raw-largest-hd-before-after-timings.json)

On the same Stormforger selection, three CPU samples measured Project from Current View at 6.8–11.2 ms, Straighten at 4.8–8.0 ms, Relax at 39.9–45.8 ms, Fit at 64.0–107.7 ms and Unwrap at 97.4–300.6 ms. Mirror Copy refused the selection in 1.2–2.1 ms because it contained no mirror points. Unwrap was the longest additional UV action. The scope of the UV change was Box and Cylinder.

## 16. Visual gate

Each of the 14 recipes was rebuilt from its mold using only legal slider edits. The sheets compare actual geometry and the native first Stand sample at equal visible height. The final 380 moves replayed byte-for-byte, and all 14 images decoded. The largest visible height discrepancy was 0.427 native units. Nineteen fitted measurements differ from their source by more than 15%. The reports distinguish single-slider limits from a compromise in the combined fit. The native Headhunter's right hip–ankle reach is 47.0% of its two leg segments. At maximum knee bend the mold reaches 84.4%. The native Ogre also has two heads. The visual gate requires owner and Claude grading. [All pairs, images, moves and explanations](gate/README.md)


## Verification and scope

The initial 790-case related source regression identified 40 failures. All four affected files then passed 251/251. After the maximum-detail correction, the 405 affected index, body, refine, sculpt, mesh, digit, handle and mouth cases passed. The portable gate replay also passed. The maximum combined High ×64 Demon initially wrapped 16-bit indices at 65,536. With independent authored piece budgets it has 32,651 vertices and 64,700 triangles, every index is valid, and all 19 bone matrices skin finite positions. The fully textured model saved and reopened with identical positions and indices and zero model validation errors. The serializer reports the existing MDX geoset-name round-trip warning. Ordinary untextured clay continues to require a material before game export.

The packaged original failed at the missing Fist choice and at the absent UV busy state. A later packaged run exposed a real UI stall when individual digit sliders and the Talon count panel rewrote their hotkey attributes on every render. The corrected build passed the same hand and foot edits. The hidden runs also exercised normal mouse orbit, lopsided counts, relinking and Undo, whole and individual digit sliders, all six armour regions, both belly and shoulder panels, all four tail ends, three beard choices, Test mouth and stop, a real selected game texture overriding working colours, Pull together, large-body busy paint, both UV projections and a real point-limit failure. The full timings, comparison runs and failure evidence are retained in the [verification directory](../model-maker-4-study/verification/).

The [initial Round 8 package startup](../model-maker-4-study/verification/handoff-smoke.log) opened the supplied 105,602-byte Footman MDX. Its renderer assets have SHA-256 `3f408dcd09a95bb721ce545d086238f4f57b8921cdd10af03749d05f5600495c`. Across the packaged runs, actual mouse clicks exercised all 100 individual step buttons across five finger and five toe selections. The final package covered the remaining 80, including the thumb, and verified the measured 17.466-unit moustache maximum. The final focused hair, range and localization source checks passed 10/10. [Finger clicks](../model-maker-4-study/verification/handoff-remaining-fingers.log) · [Toe clicks](../model-maker-4-study/verification/handoff-remaining-toes.log) · [Moustache test](../model-maker-4-study/verification/handoff-moustache.log) · [Recipe replay](../model-maker-4-study/verification/final-gate-replay.log)

The game itself was not run. The user and Claude Code grade the fourteen silhouette sheets and the Tauren heel.
