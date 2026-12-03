# Wraith Strike

FX → Attacks → Wraith Strike previews the selected attack and applies the teal effect to a named copy. Drag the four upper diamonds to set Vanish, Solid, Hit and End of hit. Use Add twitch or Remove twitch for the hidden wind-up and recovery. Select a twitch directly on the lower track or from the list. Drag either end of its span or enter its duration in milliseconds. Fit to attack shortens and spaces the chosen twitches at the original speed. Slow copy by 5% is optional.

The [editor](../../app/WraithStrike.jsx) previews the same [native model operation](../../src/wraith-strike.js) that Apply commits in one Undo step. The [timing](../../src/wraith-strike-timing.js) adapts the flashes to each hidden passage. Automatic fitting uses visible strike geometry in the selected attack and can follow a weapon, hand, claw or tail. A hand-marked polygon selection uses the same ribbon fitter as Add ribbon. Each fixed cloud uses the posed body bounds. The copy reaches the attack’s own ending pose before it materializes.

Additional attacks reuse the existing ribbon and nearby clouds. The clustered teal shell is shared across clips using the same body mesh. A transformation with different visible geometry uses its own shell geoset and shares the existing shell material. The native ribbon lifetime fits the shortest recovery among its copies.

The [packaged UI test](../../test/wraith-strike.electron.cjs) covers stock Footman or Grunt, both twitch handles, duration, mouse orbit, full-speed and slower copies, and byte-exact Undo. The [timing tests](../../test/wraith-strike-timing.test.js) cover adding, removing, fitting and retiming. The [stock regression](../../test/manual/wraith-strike-stock.test.js) covers contact timing, the attacking limb, saved ribbon placement and the pose at materialization. The original owner reference was Khamul’s Nazgul Slam. The current review corpus uses Footman, Grunt, Knight, Tauren, Green Archnathid, Demon Hunter and Green Lobstrokk.

The local branch is `codex/fx-wraith-strike`. Stock review files live in `D:\Codex\fx-wraith-twitch-review`. Owner visual review in MDLxL precedes merge.
