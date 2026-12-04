# Model Maker (MAKE) wish list: gather now, build together later

Status: Items 1-15 are turned into the Codex work order
[model-maker-round8-codex.md](model-maker-round8-codex.md) (owner, 4 Dec: "write me a contract for
codex ill do this on astra"). The order waits for the owner's yes. Nothing built yet.
Owner / consolidator: Claude Code
Updated: 4 December 2026

The owner, 4 December 2026, while trying the 0.41.0 pre-release build:

> lets do like this, Im going to start dropping features etc - requests to add, but we gather them
> up and add them at once.

Rule for this note: add each new request with the owner's own words, the date, and a one-line plain
reading. Do not design or build until the owner gives the go for the whole batch.

## Requests

### 1. Horns, tusks and similar parts: full placement control (4 Dec)

> for stuff like horns, tusks etc - I can move them around slightly in Maker - e.g position, raises
> and lowers - but it doesnt give me much control - I should be able to raise, lower, bring closer,
> bring apart and rotate (mirrored) and also edit them INDIVIDUALLY - without mirror on.

Reading: each paired part gets raise/lower, closer/apart and rotate, mirrored by default, plus a way
to turn the mirror off and move the left and right one on their own.

### 2. Claws, tusks and similar parts: count, lopsided, and detail level (4 Dec)

> for things like claws, tusks, etc - I should have the option to add more than 2 or have it
> A-symetrical. I should also be able to increase and decrease detail - look at some of my own
> models lord of change, great unclean one - they have detailed horns, detailed nails or claws -
> but other models might have simpler ones.

Reading: more than two of a part, lopsided sets, and a detail control from simple to detailed.
Reference: the owner's own Lord of Change and Great Unclean One models (detailed horns, nails, claws).
Find the files on his PC before designing.

### 3. Mouth: preview face movement on the still body (4 Dec)

> for MOUTH - I want some kind of way to preview "facial" animations on a dead model - e.g, when I
> edit the face and add mouth/cheek details -stimulate an animation using a standard one or one that
> fable makes - toshow which parts can open and move etc.

Reading: while shaping the face, play a test face animation (a standard one, or one made by AI) on
the body that has no animations yet, so he sees which parts open and move.
Open point: "one that fable makes" touches the standing "no Fable" rule. Ask the owner when the batch
is planned whether this means the in-app AI console with any provider, or Fable on purpose.

### 4. Armour look: turn body sections into armour pieces (4 Dec)

> Armor - IMO, I need a way to turn chest, pelvis into more armor-like, slightly less round - that
> would respect things like higher polys and how I shape it. same for boots or for bracers - a way to
> turn that section into an armored piece that fits a WC3 standard model - examine HerrDave, SD WC3
> and Gluma - they ussualy make the armor as part of a simple geoset to bake a texture on - where my
> own models on Lowpolyworks are a body with pieces of armors built ontop of it - MAKE is meant to
> make both possible, naked bodies and slightly more armored looking bodies for simple geosets.

Reading: a per-section switch (chest, pelvis, boots, bracers) that makes that part of the body
harder and flatter like plate, keeping his shaping and detail level, so one simple body can carry
armour that is painted on by the texture (HerrDave, SD WC3, Gluma style). Naked bodies stay possible;
his own separate-armour-on-top style stays possible too.
Note: the original Model Maker scope said "No armour"; this request widens it on purpose.
Reference: models by HerrDave, SD WC3 and Gluma, and the owner's own Lowpolyworks models. Study them
before designing.

### 5. Hands and feet: simple to detailed, real fingers, shape each finger (4 Dec)

> Also would be nice - being able to make hands/feet as detailed as lord of change/great unclean one
> but also as simple as a footman or a native SD model - for example, youll see great unclean one and
> lord of change both have actual fingers - I can have that.
> plus the ability to move, shape and fold individual fingers - so i can make them the way I want,
> and a polygon slider.

Reading: hands and feet range from a simple block (footman, native SD model) to separate real
fingers and toes (his Lord of Change and Great Unclean One). Each finger can be moved, shaped and
bent on its own. A polygon slider sets how many polygons the hand or foot uses.
Links to #2 (detail level for claws and nails): plan them together.

### 6. Hand: drop the built-in thumb; fist lump or real fingers instead (4 Dec)

Said over a screenshot of the Orc mold's Hand in Model Maker (sliders Length, Width, Thickness,
Claws, Polygons), where a long pointed thumb sticks out sideways from the hand block:

> make this instead of the built in thumb - the built in thumb is kinda useless, no SD model has this.
> rather - either detailed fingers or fists of lumps

Reading: remove the current sticking-out thumb. The simple hand becomes a closed fist lump, like SD
models; the detailed hand gets real fingers (#5). Nothing in between with a lone spike thumb.
Part of #5: plan them together.

### 7. Foot claws and foot types (4 Dec)

Said over a screenshot of the Orc mold's Foot in Model Maker (sliders Length, Width, Height, Claws
6.5, Polygons x4), where the claws are straight cones sticking forward out of the front of the foot
block in a row:

> Samne for stuff like claws - look like this its not useful, need to be able to rotate them (and
> respeft how it rotates, e.g rotating 3 claws at the same time should rotate each one differnetly)
> add more change positions - and most important make it part of a detailed foot - and change how
> the foot looks
> normal human foot (like great unclean one) or demonic looking fot? mabe 2 fingers in the front 1 in
> the back etc - I need to be able to do all this but in an RPG game like design.

Reading:
- Claws can be rotated. Turning a set of claws together turns each one around its own root and in
  its own direction (each follows where it sits on the foot, so a row fans out naturally), not the
  whole row as one stiff block.
- More placement controls for claws (where on the foot they sit).
- Most important: claws grow out of a detailed foot (toes), not out of the front of a block.
- Foot types to pick from, RPG character-creator style: a normal human foot with toes (like his
  Great Unclean One), a demon foot, bird-like layouts such as two toes in front and one behind.
  Then shape the chosen foot further with sliders.
Part of #2 and #5: plan the hand, foot, finger, toe and claw work as one piece.

Added the same day, on the draft contract's foot types (Block, Toes, Talon):

> blocks should remain shapable, i should be able to make hooves etc.

Reading: the simple Block foot keeps all its shaping and gains enough to make hooves and similar
feet (in the contract: Front taper, Heel lift, Split).

### 8. Belly: one control for a big belly without growing the whole body (4 Dec)

Said over a screenshot of the Orc mold with the Hips part picked (sliders Width, Depth, Length,
Stance, Tail, Tail thickness, Tail lift, Polygons), the belly ring outlined in gold:

> Belly, clicking it once I make it - I should be able to just make the belly bigger- right now I can
> make it wider but its hard to make it bigger upwards, to have a huge belly that bulges out would
> require me to make the model way bigger than i want

Reading: clicking the belly gives its own Belly controls. One "belly size" makes the belly bulge
forward and also grow upward over the stomach, a real round gut, while the rest of the body keeps
its size. Today he can only widen it, and a huge bulging belly means scaling the whole model up.

### 9. Tail: curl, look and tail types (4 Dec)

Said over a screenshot of the Orc mold with the Hips part picked (Tail 36, Tail thickness 3.2,
Tail lift -2), showing one plain tapering tail coming out of the back:

> Sane for tail - i can only lift or lower, cant change how it curls, how it looks - its 1 type of
> tail RN

Reading: beyond lift and lower, the tail's curl can be shaped (how it bends along its length), and
there are several tail types to pick from in the same RPG creator way as the foot types (#7), each
shaped further with sliders. Today there is one tail type and only lift/lower.

### 10. Belly and hips joined badly; the Ogre mold must reach a real SD ogre easily (4 Dec)

Said over a screenshot of the Ogre mold with the Hips part picked (Width 62, Depth 48, Stance 46),
where the belly comes out as one sharp wedge pointing forward from the hip ring instead of a round
gut, and the hip ring sits right under it:

> and how the belly and hip connect - it makes belly controls impossible, I can barely re-create an
> SD ogre look right now - i should be able to EASILY shape an ogre into an actual SD ogre shape.

Reading: the belly and the hips are tied together so that pushing the belly out makes a pointed
wedge. They should be separate enough that the belly rounds out on its own over the hips. Test of
done: starting from the Ogre mold, he can easily shape the classic Warcraft III (SD) ogre body.
Reference: the standard WC3 Ogre model. Goes with #8 (belly size).

## Acceptance gate for the whole batch (owner, 4 Dec)

Right after #10:

> and any shape to any shape - that should be an acceptance gate.

Clarified by the owner, 4 Dec:

> So that means - ogre should be able to look like an ogre, human like a footman (minus helm and
> detailed armor), orc to grunt etc.

Gate: each mold can easily be shaped into its matching standard WC3 (SD) unit body. Ogre mold to the
SD Ogre, Human mold to the Footman (without helm and detailed armour), Orc mold to the Grunt, and so
on for every mold. It is mold to its own matching unit, not every mold to every unit. Pick the
matching SD unit for each remaining mold when planning, and check each pair before the batch counts
as done.

Further clarified by the owner, 4 Dec:

> dont make it a rough test - I dont expect to get a footman unless I have more tools access via
> forge - but it has to be ready to become one, do you understand the difference

What the gate checks: not a finished copy of the unit, and not a strict shape match. Model Maker
must get the bare body ready to become that unit: the body proportions, silhouette and build (belly,
shoulders, limb lengths, stance, hands and feet) line up with the SD unit, so the rest (helm, armour,
weapons, fine detail) can be added afterwards in Forge and the other editors without reshaping the
body. Judge each pair by "is this a good base for that unit", not by how closely it already looks
like the finished unit.

## Proportions standard (owner, 4 Dec)

Said over a screenshot of the Lean elf woman mold, front view, Thigh part picked:

> make sure all the propertions are accounted for - e.g SD models, Herrdave and Gluma - thats the
> stadnard.

Rule for the batch: the body proportions every mold can reach, and its starting proportions (head
size, shoulder width, torso and limb lengths, hand and foot size and so on), are measured against
the standard WC3 (SD) models and the models of HerrDave and Gluma. Those are the standard. Before
planning, study those models and write the proportions down, then check every mold and every slider
range against them. Applies to all molds, the lean and woman molds included.

## More requests

### 11. Shoulder width from the shoulders themselves (4 Dec)

> Shoulder width should access also from shoulders themselves.

Reading: clicking the shoulders also shows a Shoulder width control, not only wherever it lives now.

### 12. Facial hair (4 Dec)

> I should have the option to add facial hair - for this I want you to examine the following two
> models for inspiration how to do this as well as SD models like archmage, mortar team.

Reading: beards, moustaches and the like can be added to the head. Study how these models build
facial hair before designing:
- "EI Noble Rogue Knight (Clans of Bandits)" and "Bandit Enforcer / Black Knight", copies kept
  (still zipped, untouched) in `D:\Claude\research\model-maker-refs\facial-hair\`; originals in his
  Downloads folder.
- Standard WC3 models: Archmage and Mortar Team.

### 13. Separate colours for added parts on the clay (4 Dec)

> when I add details to clay - horns, nails, tails, etc - give it seperate colors so its easy to work
> with, hair should be any easy to work with color.

Reading: while shaping, added parts (horns, nails, claws, tails and so on) show in their own colour,
different from the clay body, so they are easy to tell apart and pick. Hair (and facial hair, #12)
gets its own easy-to-see colour too. This is a working colour in Model Maker, not a texture.

### 14. "Pull together" checkbox: joined parts or loose armour-like parts (4 Dec)

Said over two screenshots of the Dwarf mold, Hips part picked, front view:
- First (Hips Width 21.05): the hips are narrow, so the tops of the legs stick out wider than the
  hip ring. The leg tops read as separate plates, like armour tassets over the hips.
- Second (Hips Width 37.68, set by hand): the hips are widened until they meet the legs, so belly,
  hips and legs join into one smooth body.

> this is great - I can make armor like this.
> However, it should be a checkbox that is VERY clearly visible where it is - that allows me to
> either pull parts together or do what I did here (default) - so it makes it easy to turn an arm
> into an armor when its off because the shapes move on their own - but ON it should pull together,
> so instead of making the legs like armor i get the second result (manually done)

Reading:
- A "pull together" checkbox, placed so it is very clearly visible.
- OFF (the default): today's behaviour. Each part moves and sizes on its own, so neighbouring parts
  can stand apart and overlap like armour plates (first screenshot). Keep this; he likes it for
  turning an arm or leg into armour.
- ON: neighbouring parts follow each other so they stay joined. Narrowing the hips pulls the leg
  tops in with them (or the hips follow the legs), giving the smooth joined body of the second
  screenshot automatically, with no hand fixing.
Goes with #4 (armour look) and #10 (belly and hip join).

## Outside Model Maker, same batch

### 15. Box and Cylinder Projection look frozen: show that it is working (4 Dec)

> Box projection and the other new one LAG like shit when I press them, better show a load where
> you build stuff - make this a rule, cause a lot of time when i press something that takes time
> it looks like lag instead of just a load

Reading: in the UV Wrapper, Box Projection and Cylinder Projection (the two new 0.41.0 buttons,
`app/UVWorkspace.jsx`, `projectCorners(...)`) freeze the window while they work. Show at once that
they are working, so it reads as loading, not lag. "The other new one" is read as Cylinder
Projection (the button next to it); unconfirmed.
The general rule went into `AGENTS.md` (Essential constraints, "Slow work shows it is working").
