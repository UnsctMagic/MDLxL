# XFER no-bloat and graded fixes

**Completed** (owner said "merge", 5 Dec 2026): branch `claude/xfer-no-bloat`, merged through its PR. Claude Code.

## Done on the branch

- Transfers no longer inflate file sizes; Position transfers keep only the keys the motion needs (owner graded the sheet).
- Rows the owner graded 0 (5 Dec 2026): a dwarf's face no longer follows a cape (a hood flap below the head is no tail),
  Stolio's arms pair past a held weapon. Fixed rows graded 10, 9, 9 and 9.
- **Keep head on body** (`headOnBody`, More menu): the head keeps the angle the model holds it on its own chest while
  following the donor's head. Plain results are unchanged with the box off.
- **Keep head default** (owner, 5 Dec: "on by default" only where it is better; "original means both donor and
  receiver — what angle are they looking at and is the result similar"):
  - With the box off, the head already looks where the donor's head looks. Measured on the skin, the two point the same
    way on 8 of 9 graded rows. With it on, the head drifts 10–39°. The owner graded that drift 5.
  - The box helps only where the plain head sinks into the body, such as the Dire Rifleman's beard in his robe.
  - `src/xfer-head-sink.js` measures the worst share of head points that come closer to the chest skin than half their
    distance in the model's own Stand.
  - The suggester ticks the box when it lowers that share by `HEAD_SINK_GAIN` (0.05). It stays off when the model has no
    chest skin.
  - Matches all 9 graded rows: on for Dire Rifleman←Footman (0.33→0.17) and Murloc←Archer (0.87→0.78). Off for the
    owner's five 5s and for the two 10s where the box made no visible difference. It adds about 3 s, two builds.

## Findings for Model Maker (not built)

- Made bodies set their shoulder joints much wider than Blizzard units do (orc mold 52 apart against the Grunt's 32).
  When the donor swings an arm around its narrower shoulder, the made body's arm sinks into its chest.
- Shaped to each donor's bone lengths (arms, legs, torso, shoulder and hip width, chest and waist narrowed with the
  shoulders), 10 pairs on Grunt/Footman/Felguard/Paladin/Blademaster graded 10×8, 9, 7. Unshaped they had a 5, 5 and 6.
- Scripts are in `out/zeros/` (untracked). `shape.mjs` does the shaping.
- The look check's tear reasons are not usable on made bodies. A made body has only Stand, so any attack stretch counts
  as a tear.

## Bestigor legs (owner graded 0, "snappy")

- Its bones move exactly like the Footman's (foot path 1.0×, the same joint turns).
- The Footman's own Walk turns its foot about 20° in one frame at each step. The hoof copies that; the Bestigor's own
  walk turns it at most about 14°.
- Sheet with the Satyr (Blizzard goat legs) beside the Footman: the owner graded both 10 on this branch's build, so
  the earlier 0 no longer shows. No leg fix was needed.

## Checks

- Test build `TestBuilds\xfer-no-bloat-03`. The hidden click-through passes: Dire Rifleman←Footman starts ticked,
  Dire Footman←Grunt starts unticked, each click rebuilds, Transplant applies and Undo restores.
- `test/xfer-suggest-toggles.test.js` and `test/transplant-autofix.test.js`: 44 of 45 pass. "Detached pipe stays rigid"
  fails on `main` too, so this branch did not cause it.
