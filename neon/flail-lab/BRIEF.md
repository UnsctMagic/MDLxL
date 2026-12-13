# Tune Swing on any flail: review brief (owner, 13 Dec 2026)

Two reviewers look at the same engine **separately**: Fable and Neon. Then each reads the other's notes, Fable
drafts the plan, Neon builds it. This round is **review only: change no engine code**.

## The owner's words
- "It was tested on the bazoka guy ... with its flail and motions it works great. With this model - its 'ok' - for
  example, attack slam he swings overhead - but the way the engine handles that motion is poor. ... It was super
  tailored to one model it seems to me."
- "Results have to be VISUALLY PLEASING - so that means, compare it vs the original animations BUT - I dont want an
  engine that replicates these models animations, I want an engine that creates a ball center of gravity and chain
  links - and as it moves, it respects the original motion while preventing clipping with the body of the model attacking."
- "the main issue is how does the chain behave around the model itself - how does it calculate paths to avoid the model
  while looking good. It needs to find a solution even when the user sets a bad path basiclly. because technically -
  anything is possible! its a ball and chain, so long as the direction of the motion is correct - the path only matters
  if its respected throughout the entire animation (e.g - if you wanna swing over the model its fine, so long as its
  not a sudden jerk movement - its the path determined). that should allow any model to have any flail attack."
- "we have an accepted result with bazoka guy ... we have 4 models with hand-animated flail attacks to give us an idea
  of whats good. we now need the engine to work in various setups". "Test various settings as well."

## What to review
`src/tune-swing.js` (entry `applySwing`), called from `buildTune` in `src/anim-tune.js`. History and measurements:
`docs/agent-tasks/tune-swing.md`, `neon/NEON-HANDOVER.md`. Project rules: `AGENTS.md`.

## Models: `D:\Claude\MDLxL-TestModels\tune-swing\flails\` (read only)
- `original\`: the hand-animated attacks (Behemot, Wolfrider, Gor, Tauren) and `BazokaGuy_accepted.mdx`, the accepted look.
- `rigged\`: the same four with the old flail setup removed: one straight line in the geoset pose, `FlailChain_1` →
  `FlailChain_2` → `Flail_Ball`, no keys of their own. Behemot, Wolfrider and Tauren hang from the hand (the Behemot and
  Tauren flails used to be loose bones keyed by hand); Gor hangs from its handle, which keeps its own keys.

## Tools (`neon/flail-lab/`; run with node/python from that folder)
- `measure.mjs [--settings '{"weight":4,"keepPose":false,"stiff":false,"slack":0.5,"amount":0.6}'] [--only Gor] [--out dir]`:
  engine against original per clip: speed, acceleration, sharpest turn at speed, clearance, frames inside the body, loop
  closure, floor, mean direction away from the original. Results so far: `sweeps/`.
- `sheet.sh <dir from --out> <tag>`: picture strips, original above engine, side and front. Build 14: `pics/`.
- `draw.py` + `frames.mjs`: any clip, any number of frames. Both sample bones the way the game does.
- The measures are a first version. Question them, and say where they miss what the eye sees.
- Run everything in the command line. Open no windows on the owner's screen. Everything on D:. Nothing online.

## What your review must contain (markdown, plain sentences, at most about 1,500 words)
1. What looks wrong, clip by clip, from the pictures and numbers (name the clip and the ms).
2. The root cause in the engine for each, with file:line, and proof (an experiment you ran, not a guess). Question the
   core method itself, not only its constants.
3. What is tailored to BazokaGuy (constants, assumptions, special cases) and what it should depend on instead.
4. How the path around the body should be found, including when the authored hand motion leaves no clean path: whole-clip
   path, no sudden jerks, direction of the swing kept, no clipping.
5. What to keep. BazokaGuy's accepted result must not get worse.
6. Which settings were tried and what each did. Any setting that should change its default, and why.
7. Your proposal, in order of what matters most, with how to measure each step.
