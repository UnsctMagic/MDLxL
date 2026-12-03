# Wraith Strike

FX → Attacks → Wraith Strike previews the selected attack and applies the effect to a named copy. Drag the four upper diamonds to set Vanish, Reappear (called Solid until 3 Dec 2026), Hit and End of hit. Use Add twitch or Remove twitch for the hidden wind-up and recovery. Select a twitch directly on the lower track or from the list. Drag either end of its span or enter its duration in milliseconds. Fit to attack shortens and spaces the chosen twitches within the source duration. Reset timing returns the marks and twitches to the detected ones.

The two tracks say what they do without hovering (owner, 3 Dec 2026: "on the two diamond tracks make it CLEAR what they do"): each mark's name sits under its diamond and follows it while dragged, the stretches where the body is hidden are hatched on both tracks with a "Body hidden" key, and the lower track is captioned Twitches with "Body reappears briefly". Both tracks share one time axis.

## Variations and parts

Variation offers the same strike in the nine elements of Add ribbon's sweeps: Spirit (the original teal strike), Fire, Frost, Lightning, Fel, Shadow, Holy, Arcane and Blood. Dark shadow (owner, 3 Dec 2026: "add dark shadow - with only blacks") is a tenth of its own, listed after Shadow. Colour recolours the whole strike; Reset colour returns the variation's own colours. Choosing a variation resets the colour and the parts.

The first switch is Disappearing (owner, 3 Dec 2026: "Allow also the removable of visiblity keyframes if i just want the effect with no disappearing and vice versa"). Off writes no body visibility keys: the copy keeps the body exactly as the source attack shows it and only the effect plays, timed by the same marks; the tracks then drop the hatching and say "Effect flashes briefly". Disappearing alone, with every part off, only hides and returns the body.

A strike has five parts, each with a switch and its own sliders:

| Part | Slider | What it writes |
| --- | --- | --- |
| Body glow | Glow, Thickness | The tinted shell geoset; Glow scales its alpha keys, Thickness is its distance off the body. |
| Clouds | Amount | The fixed puffs where the body vanishes and returns. |
| Weapon trail | Length | The ribbon behind the weapon. |
| Weapon particles | Amount | The element's sweep emitters along the weapon during the swing. |
| Hit burst | Size | A flash and a spray from the weapon tip at the Hit mark. |

Spirit starts with Weapon particles and Hit burst off and then writes exactly the data the original strike wrote.

All looks are stock Warcraft III art and live in [the style table](../../src/wraith-strike-style.js): one row per variation on top of its sweep in [ribbon-sweeps.js](../../src/ribbon-sweeps.js). The shell tint is multiplied by the picture under it, so tints led by red (and Lightning) sit on `Textures\white.blp`; the others sit on the original `Textures\Ice3b.blp`. Dark shadow is black in every part. Added light cannot darken, so its parts blend over the scene: a solid black body, the black smoke of the Shadow sweep, and a trail and hit puff drawn with `TexturesShadow.blp`, which fades out at its edges. Its row shows how a variation without a sweep of its own is declared (`sweep`, `label`, `ribbon`, `trail`, `flash`, `emitters`). Trails share a material only when they draw with the same picture.

Another attack type can reuse the table, the timing and the parts of [the model operation](../../src/wraith-strike.js) (`writeClouds`, `writeRibbon`, `writeParticles`, `writeBurst`).

## How it works

The [editor](../../app/WraithStrike.jsx) previews the same [native model operation](../../src/wraith-strike.js) that Apply commits in one Undo step. The [timing](../../src/wraith-strike-timing.js) adapts the flashes to each hidden passage. Automatic fitting uses visible strike geometry in the selected attack and can follow a weapon, hand, claw or tail; a weapon made of several pieces on the same bones is fitted whole. A hand-marked polygon selection uses the same ribbon fitter as Add ribbon. Each fixed cloud uses the body bounds at the authored pose for its cue. The copy carries every original bone and helper transform key, including the follow-through while the body is hidden.

The Hit mark is the landing: the last fast step of the strike before the weapon settles. A short hold or rebound after the landing does not move it.

Copies share what looks the same. A shell is shared by copies with the same body, tint, picture and thickness; a trail, cloud or emitter is shared when its look matches. Anything else gets its own piece, so an earlier copy never changes. Shells over the same picture share one material, and all trails share one. [The shell](../../src/wraith-strike-shell.js) is recognised by its three layers and its tinted, keyed geoset animation, whatever its colour. Older hand-made strikes are reused only by the untouched Spirit strike.

## Tests

- [Packaged UI test](../../test/wraith-strike.electron.cjs): stock Footman or Grunt; mouse orbit, both twitch handles, duration, Reset timing, Variation (ten choices), Colour and Reset colour, every part's row, slider steps and switch, the named marks, hatched stretches and the Disappearing switch, applying a named copy, byte-exact Undo.
- [Style table](../../test/wraith-strike-style.test.js) and [timing](../../test/wraith-strike-timing.test.js) tests run in CI.
- Manual tests (need the test-model collection): [every variation saved and reopened, Disappearing off, Dark shadow's blended black parts, sharing between copies, switches and sliders](../../test/manual/wraith-strike-variations.test.js); [stock regression](../../test/manual/wraith-strike-stock.test.js) over Footman, Grunt, Knight, Tauren, Green Archnathid, Demon Hunter and Green Lobstrokk; [owner reference](../../test/manual/wraith-strike.test.js), Khamul's Nazgul Slam.

## State

Local branch `claude/fx-wraith-strike`, continued from Codex's `codex/fx-wraith-strike` at `8c0d68ff`. Owner visual review in MDLxL precedes merge. Not checked in Warcraft III itself.

Known differences from the owner's approved Khamul marks (Vanish 167, Solid 587, Hit 670, End of hit 779 ms): Vanish, Hit and End of hit are detected within 5 ms; Reappear (his Solid) is detected 50 ms earlier (537 ms). Two rules that matched his Solid mark moved it on nearly every stock attack and were dropped. Khamul also gets a fourth cloud because the copy keeps the authored follow-through.

Open: an applied strike can be removed only with Undo; there is no way to reopen and re-edit it. The Blood drops are the stock sweep art and draw as dark discs.
