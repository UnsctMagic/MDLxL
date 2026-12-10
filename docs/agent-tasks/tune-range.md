# XFER Tune: when a part's changes apply

Status: built, local on `claude/tune-when` (not online); awaits the owner's hand test
Owner / consolidator: Claude Code
Updated: 10 Dec 2026

## Goal

Owner, 10 Dec 2026: "For tune - I need to be able to control WHEN things like motion take place - to
preserve the integrity of the first frame (so that I dont have to redo things, as stand/stand ready
animations are often uised for first frame)". "I'd like to be able to reduce motion after a certain
point - to a certain handle. this should be taken as a general control lacking and applied to other
controls where its possible - it should not regress any thing i can do right now".

Offered A (one range per part), B (one per slider), C (slider values that change over time). The
owner chose **A**. B can be added on top later if one range per part is too coarse.

## What was built

- A part's tune entry may carry `range: [from, to]` (ms in the animation). No `range` means the whole
  animation, which runs the old code path unchanged (`preparePart` in `src/anim-tune.js`).
- `tuneRangeWeight` (same file): 1 inside, 0 outside, smooth fade over up to 250 ms inside each edge.
  An edge on the animation's own start or end does not fade, except in a looping animation, where the
  first and last moment both stay untouched.
- Inside the fade, Motion, Sync and Bend blend from the part's pose before its edits; Raise / Turn /
  Roll scale by the weight. Moment fixes are not weighted: they keep their own time and width.
- A borrowed part ignores `range`; its clip lane already has start, trim and ease.
- A Whole movement drag solves the sliders with the range left out (`tuneAim`), so the values are right
  inside the range; a This moment drag solves on top of the sliders as they count at that moment.
- Window: the body lane of the Tune timeline shows the selected own part's range (`tuneBodyLane` and
  `withTuneRange` in `src/tune-window.js`, `onRange` in `app/TransferTimeline.jsx`). Only the two edge
  handles show until one is moved; then the band is coloured and Ease ramps mark the fades. Each edge
  drags on its own, 10 ms steps, at least 50 ms long; a double-click puts that end back. One history
  step per drag. Copy to the other side copies the range; Reset part clears it.

## Checked

- Existing Tune, Transfer-window and language source tests pass (78), with the catalog size raised by
  the one new tooltip.
- Footman Attack - 1, Stand - 1 and Walk, left arm with Motion 40%, Sync 50%, Raise/Turn/Roll and
  Elbow set: a whole range is identical to no range; before the range the arm is the original
  (under 1e-5°); past the fade it equals the full edit; a loop's first and last frame stay untouched;
  a moment fix outside the range still turns the arm its full 30°.
- Packaged build: see the report in the handover.

## Known limits

- One range per part: Motion and Raise on the same part cannot have different times (option B).
- While paused outside the range, a Whole movement drag changes the sliders but the hand does not
  follow the mouse at that moment, because the sliders do not count there.
