# Posing in Movement

POSE uses the existing Movement tools and sidebar. Enable it once to get the
hands, feet, hooves, wings, tail and main body controls recognized from anatomy names,
native references, hierarchy, skinned geometry and existing joint animation. Setup is optional for recognized
rigs, including joints named through their native attachment references.

## Start posing

1. Open **Movement (F3)**, choose an animation and frame, then click **POSE** in
   **Tools**. The first enable selects Move. Later enables keep your current
   tool. Recognized hands, feet, Body, Chest, Pelvis and Head appear in the view
   where the model provides them. Turn POSE off with a hand, foot, elbow or knee
   selected to continue editing its real end bone.
2. Click a handle's symbol or label. Use the existing **Move**, **Rotate** or
   **Scale** tool. Move a hand or foot to bend its limb; Rotate turns its
   endpoint. **Restrict**, immediately left of Setup, starts on. Moving a hand
   or foot bends that limb while its torso stays in place. Turn Restrict off
   to let a hand or foot pull its connected torso or body slightly. Other limbs
   then compensate and explicit pins stay fixed. Direct body moves, bends and
   pins work with either setting.
   Selecting a limb also reveals its labeled **Elbow** or **Knee**
   control (**Bend** on custom chains). Drag it with Move to aim the bend
   (a swivel: the hand/foot stays in place and keeps its facing direction).
   Rotate works exactly as on every other handle: the same rotation rings
   appear on the elbow or knee joint itself, and dragging a ring (or the
   control) turns that joint so the forearm or shin swings with it. Shift
   snaps as usual. With a pinned hand or foot, Rotate turns the elbow or knee
   around the pin while the endpoint stays fixed.
3. Move or Rotate **Body** or **Pelvis**. Pelvis carries the connected body,
   including rigs where the chest is a sibling of the pelvis. Mapped limbs compensate
   automatically, keeping their hands/feet in place and oriented while reachable.
   Lower the body to bend the knees. Raise it farther to straighten the legs and
   lift the feet; the body keeps following your drag. Drag a hand or foot directly
   whenever you want to place it elsewhere.
4. Drag **Chest**, **Spine**, **Neck** or **Head** to bend the connected upper
   body. These grips sit on the part, above its joint. Head dragging shares the
   movement through the available neck/spine joints; joints rotate without
   translating apart. Chest movement carries the head while keeping its facing
   direction. Rotate turns the chosen part directly. Arms compensate as the
   torso bends. Select a small native bone marker for ordinary MDLvis transforms.
5. Select a hand, foot, elbow or knee and click the adjacent **Pin** button when
   its endpoint must stay fixed. The button uses the appearance set's pinned colour;
   the labeled style reads **Pinned** and icon styles fill the pin symbol.
   a small pin badge stays on the endpoint even after you select the body.
   Click **Pinned** again to release it. Space or Enter also toggles the focused
   button. Pinning pauses playback at the current frame and creates no keys.
   The button keeps its size and position while you use it, follows the limb
   when the camera moves, and hides during a drag or when that limb is offscreen.
   It sits on the character's outside flank, beyond the transform arrows.
   Explicit pins can limit ancestor motion at **Reach limit**. Scale retains
   ordinary Movement behavior, with explicit pins compensated.
6. Right-click a handle (without dragging) and choose **Hide** to take it out of
   sight. A hidden handle keeps working: its limb still follows the body, keeps its
   pin and stays in Setup and Copy Pose. It waits as a small button left of **POSE**;
   click that button to show it again.

Handles show a body-part symbol on themed backings so they remain identifiable
over bone markers; Focus and appearance below describes the symbol sets.
Whole-body control uses a body symbol; hooves have their own symbol. Labels appear for the selected
or hovered handle. Pelvis uses the same handle and selection colours as the other
controls. Repeated clicks cycle through all handles and visible bones
under the pointer, including with Move, Rotate or Scale active. Dragging keeps
the currently grabbed object, even when another label overlaps its selected
symbol. A symbol takes priority over any label crossing it. Visible labels
outside symbols remain clickable.

**Restrictions** starts minimized; click its header to expand it. **Controller**
starts expanded, with Highlight KF and Highlight Chain above Controller type.
Movement's passive object statistics sit under **Details**.
Coordinates appear for a real selected node; empty numeric rows and an empty
Connected Bones list stay out of POSE's way. Bones keeps its existing inspection
controls. **Rotate on Own Axis** is removed. Normal Alt+mouse camera rotation,
wheel zoom, axis gizmos, XY/ZX/YZ workplanes and Shift constraints remain available.

## Other objects and unusual rigs

Select a native bone marker for ordinary Move, Rotate and Scale with POSE
enabled. The Object picker remains the standard Movement bone selector.
POSE has no separate Helpers switch: **Bones** also shows Helper markers, since
rigs such as the SD Footman keep the pelvis, chest and head in Helpers.

Open **Add** for the new handle symbols, or choose **New bone chain**. Click the bone you want to
move. The connected limb is suggested and highlighted. Click **Add handle**.
Repeated clicks cycle overlapping bones and refresh the suggestion.

**Adjust chain** reveals Start, End and all intermediate bending joints. Click a
field, then its bone in the Movement viewport. The existing Object picker and
**Use selected bone** also work. There is no three-joint limit; uncheck a bend
if it should only follow its parent. Explicit Start choices remain yours.

If two chains start at the same body/pelvis joint, **Use separate limbs** offers
to start each chain on its own branch. Review the highlighted chain, then save;
both mappings update together. Cancel changes neither. Unresolvable overlaps
remain editable and identify the existing handle.

**Add** opens the handle symbols directly and stays ready for another handle after
saving. **Setup** only lists or edits existing handles. Opening Setup with a
selected handle goes directly to its editor. Retarget, remove and all detailed
joint choices remain available. Setup writes no animation keys or bone parenting.

Click a hand, foot or hoof handle to reveal **Pin** next to it in the viewport. Clicking
Pin toggles it to Pinned; click again to release it. The button follows the
selected foot during camera movement and disappears when another control is
selected. Hand pinning remains beside the Movement controls.

Setup stays open while you pick or turn the camera. Drag its title bar if it
covers a bone. Escape or the close button ends picking and restores the previous
bone display. Sidebar widths and the normal Movement layout stay unchanged.

Horse-and-rider recognition maps full multi-joint hoof chains, both rider hands,
boots and upper bodies. Native head/hand references identify unnamed anatomical
parents; skinned descendants below knees identify unnamed boots. Duplicate
mount body roots with the same authored pivot are carried together when one
owns the rider. Moving the horse carries its rider without reparenting the rig.
The rider's own body handle bends around its seat; individual controls remain
available. These rules are based on the model structure, never model filenames
or fixed node IDs.

## Edits, history and saving

With POSE on, **Ctrl+C** samples the selected handle's chain at the playhead,
including interpolated transforms. An elbow and its hand copy the same chain.
A body or torso grip copies its own bone and driving joints. With no handle
selected, **Ctrl+C** samples the whole pose. The timeline menu's **Copy Pose**
always samples the whole pose. Move to another frame or animation and use
**Ctrl+V** to restore the copied transforms in one Undo step. Paste respects
transform restrictions and global controllers.

For stored keys, use **Copy** in the timeline menu. With **Highlight KF** on
and a virtual handle selected, Copy takes the keys on its highlighted tracks.
Delete still uses the real bone selection.

Each gesture starts from the current sampled pose. Automatic targets retain
their requested endpoint pose across repeated ancestor drags, even beyond reach:
raise the body, release, grab it again and lower it to bring the feet back.
Direct bone/endpoint edits, a different frame or a changed pose rebase targets
from the native animation. Explicit pins capture the current endpoint pose;
deliberately moving a pinned endpoint moves it.
When an ancestor moves, POSE finds the nearest earlier and later stored key
among all the channels the gesture changes, including the compensating limbs.
Every changed channel is keyed at those two times where needed, with its
original motion, so the body and its limbs return to the original animation
together. The keys share the gesture's Undo step. Between keys, Warcraft III
interpolates the native bone animation. Small contact drift is still possible.

A drag previews on the renderer's private clone. Release commits one complete
native edit, including compensating limbs. Escape cancels the preview without
adding a selection Undo step. Losing capture/focus or changing the document,
frame, sequence, target or tool cancels unfinished previews. A click or drag
back to the starting grip creates no key or Undo step.

Hand/foot Move and Bend write native Rotation keys. Rotate writes endpoint
Rotation. Elbow/knee Rotate writes the limb root and endpoint Rotation, retaining
intermediate tracks on rigid chains. Coarsely rounded SD rotations use the existing
limb solver for correction; an offset mesh grip may need endpoint Translation.
Connected upper-body Move writes Rotation on its spine/neck/head
joints and compensating arms. Ancestor controls also write Head Rotation to
retain its facing direction. Pelvis writes the shared body driver; separate carried roots receive native
Translation/Rotation keys. Direct Body/object tools write the corresponding
Translation, Rotation or Scaling channel plus compensated limbs' Rotation
channels. Native markers retain ordinary FK tracks; handles and markers share
one skeleton and timeline.
Highlight KF shows these native channels. Existing controller and key editing
continues to use explicitly selected real nodes and channels.

Save normally as MDL or MDX. Mappings, pins, handles and bend memory belong to
the open model session. Reopening starts with fresh session controls; enable
POSE to recognize the rig again. Setup, pinning and toggling create no keys.
Bones retains the rest rig. POSE is absent from Bones and Portrait editing.

## Supported boundary

Limb IK supports rigid SD two-link and longer connected chains; upper-body handles
follow the actual spine/neck hierarchy. Both require positive uniform scale.
Quantized SD quaternion roundoff is measured separately from authored scale.
Recognition is structural and heuristic; unusual rigs can still need manual picks.
It uses the current native hierarchy and never reparents, repairs, stretches or
changes skinning. Unsupported IK ancestry includes nonuniform/reflected/singular
transforms, billboarding, inheritance flags the preview renderer does not
reproduce, malformed/cyclic hierarchy, missing/coincident joints and invalid
transform data. A problem applies to that mapping or constraint; independent
direct controls continue to use ordinary Movement behavior.

Native edits require an editable local animation interval. Affected global
controllers and shared sequence timestamps cannot be overwritten by POSE.
Configuration remains available independently of the editing interval.

This is a posing controller; balancing, physics, anatomical limits, contact
baking, automatic animation generation and rig repair are outside its scope.

See [verification evidence](POSE_IK_VERIFICATION.md).

The limb controls use separate endpoint and knee/elbow manipulators, retain
endpoint orientation, and save animation as ordinary Warcraft bone keys. POSE
works with the model's existing SD rig; enabling it requires no re-rigging or
animation removal.

## Complex SD rigs

Body follows the authored whole-body driver rather than an arm junction. This
keeps a robe or skirt attached when its bones branch below the chest. Head and
chest handles use anatomical joints instead of separately named mesh pivots.
Long limbs retain their real intermediate joints; they are not shortened to fit
a three-joint template.

Mounted rigs with an explicit saddle/seat anchor can carry a separately animated
rider. Moving or bending the mount applies the seat's change to the rider using
native keys. The rider keeps its own body and limb grips. Dragon wings and tails
use their own symbols, also available in the same click-a-bone Setup palette.
Original hierarchy, skin weights, pivots, texture paths and existing animations
are never rewritten by recognition. Setup mappings still belong to the editor
session, so unusual rigs can be mapped through the same visual workflow.

The crosshair button beside Setup controls blocker pings. Red means enabled
(the default); click it to turn it black and disable pings. It does not release
pins or change the pose.


## Recognition from geometry and existing motion

Automatic setup measures actual local joint rotation changes within the model's
animation clips. It combines that evidence with skin attachment, branch lengths,
mirrored geometry, anatomy names and attachment references. Repeated articulated
branches can become generic Chain handles without being mislabeled as feet.
Nested tails and mirrored wings are included when the native rig supports them.
Real anatomical joints precede same-named mesh children; unused branches, cloth
and rigid props do not become inferred limbs. Ships keep their local body driver
without turning imported hand/foot attachment names into human anatomy.
An unanimated unit is recognised from names, attachment points and skeleton. Limbs
with no usable name are only found once an animation moves them (they can be
added by hand with Add).
A head attachment point marks the head of its own neck even when another body in
the same model (a rider, a second creature) has a named head.
A named Head descendant takes precedence when a Head attachment is on its
ancestor directly below the chest.
Auto Corpse, Attachemator and the AI's motion checks read the rig without these added clues, so their
results are unchanged; the added clues apply to the POSE handles shown in Movement.

A name never vetoes what the skeleton clearly shows. Two mirrored siblings that
both carry a limb (a hand or foot at least two joints below) are ordinary
thigh or upper-arm joints even when their name reads as pelvis, body or chest,
and the joint they hang from takes that name when it has none of its own. If
that joint never moves (a still mesh holder, whatever its name) and the hand or
foot lies more than two joints below the pair, the pair keeps its names. A body, pelvis, chest or spine bone below a head becomes `Object`. A single
central pelvis or body is untouched.
A weapon word excludes only what is held, a joint below a hand; elsewhere a moving, skinned, three-joint branch may be a limb, and a mirrored partner may hang from the mirrored sibling of its parent joint (two shoulders), but only where no joint of it already has a body-part role by name. A branch found only by these two rules whose skin is a sheet (`sqrt(l3 / l2)` of the skin vertices below 0.3) is labelled Wing. In a single file of same-kind hand (or foot) joints where every joint moves and the top one sits next to the trunk (its grandparent is absent or a chest, pelvis, body, spine, neck or head), the one that carries the matching attachment is the end and the joints above it are ordinary limb joints. Any other file, such as a foot with legs above it, is untouched.
Clues only add: a joint with no role that is the parent of two or more leg
chains becomes a pelvis, unless a pelvis already sits above or beside it or it
is a front junction (a head lies beyond it and either no arm hangs from it or a
leg-only junction sits beside or above it). A moving role-less joint strictly
between an outermost head and the first chest, spine, pelvis, body or
limb-carrying joint above it becomes a neck. A name the reader already rules out
as anatomy never receives either role.
A chain read as a leg can be hanging cloth (scrolls or fur strips on a chest).
`poseLimbOrCloth` weighs five clues: it hangs from the joint the arms hang from, its
skin is a sheet, it stops short of the floor, it swings with its mirrored partner
instead of against it, its name. Cloth needs two clues that agree; no single clue
decides, a name least of all, and an unsure chain stays a leg. A cloth chain keeps
its handle as a plain bone chain (kind `arm`, label `Chain`, marked `cloth: true`),
so every tool treats it as it treats a Chain. Contract and corpus measurements:
[limb or cloth](agent-tasks/recognition-limb-or-cloth.md).

Bodies come first, names second. The bodies are found from their limbs; a bone
named like a head, neck, chest, spine, pelvis, body, tail or wing is that part
only when it hangs from a found body, or from a joint that body rides on and
that moves or carries skin (a mount under its rider, a beast's root above its
legs). A static, skinless container root, a separate skeleton (a flail, an
effect dummy) and a rigid prop in a found hand (a wrench) become `Object`, the
same role as **Object** in setup. A separate piece that swaps visibility with
the body's own part of that kind keeps the role: one clip ends with the part
hidden and the piece shown (a Death's severed head, a crumbled rock pelvis),
another with the part shown and the piece hidden. Always-shown equipment never
swaps. A wing may grow
from a hand. Pieces inside a head (meshes, flaps, eyelids, a beak) still belong
to the head but get no head handle of their own. So a body has one head unless
its structure carries more: two-headed ogres, the hydra, the chimaera, a rider
and mount, a mortar team. Only models with recognised limbs are affected.
Evidence and the per-model change list: `node scripts/pose-head-census.mjs`.

This is a reusable recognition pass, not per-file presets or background learning.
No supplied filenames or object IDs enter the runtime rules. The model examples
are local regression fixtures, not redistributed program assets. Recognition is
stable across clip boundaries; unsupported transforms can still prevent an IK
solve at an individual frame. Entirely unnamed static or asymmetric branches may
still need Add. Separate roots without an authored carrier remain independently
controlled; for example the chariot and horse retain their own body controls.

An imported mesh endpoint can have a pivot far from its visible foot or hand.
For those rigid SD endpoints, recognition places the grip on vertices owned
solely by that mesh. Posing keeps the grip in place with native endpoint
Translation/Rotation keys; the authored pivot and skin weights stay intact.
Setup preserves that grip while editing the same endpoint.

### Bone Namer depends on this recognition

[Bone Namer](BONE-NAMER.md) names bones from what `suggestPoseRig` / `poseRole`
recognise, and POSE then reads those new names. **Every change to POSE recognition
(`src/pose-ik.js`, `src/pose-recognition.js`, `src/rig-names.js`) reruns the
Bone Namer gates before it merges** (owner, 12 Nov 2026):

- `node scripts/bone-namer-corpus.mjs` (about a minute): renames every test model
  with Bone Namer's defaults and re-runs POSE. It must report 0 failing models: no
  handle lost, moved or ungripped after renaming, and a second rename changes
  nothing. Review items (gains, re-rooted limbs) are listed, not failures.
- `node --test test/bone-namer.test.js`.

Known regressions this caught: a name prefix hiding tail tips from the `^bone[ _]`
filter, hand/foot meshes losing their skin grip once named `Bone_`, Head moving to
the neck, the zergling's Root pair and the Lord of Change's wings changing role
once their joints were named.

Bone Namer also keeps two names when the five clues add handles a still rig did not
have before: a follower (`rig.followers`, a mount's co-located carrier) without two
legs of its own is part of the mount, not another actor; and a bone named like an
attachment point (`Head Ref`) that POSE shows only from that name keeps its name.

## Focus and appearance

During POSE, Focused Skeleton shows a compact control skeleton: mapped body
parts and limb joints, with the selected limb or body connections emphasized.
It omits native mesh-helper, weapon and attachment branches. Switching POSE off
restores ordinary Focused Skeleton behavior; the actual rig is never replaced.

Settings starts its tab row with Configuration, with Updates at the top.
Appearance uses collapsed sections and a color-set picker in every section.
A whole appearance preset also sets the controllers. Controllers can then use
a separate set, for example Blackrock controls with a Lordaeron interface.
Lordaeron remains the default. Handle shapes offer circles, squares and diamonds
(a saved triangle becomes a diamond); body and bend shapes also offer triangles; symbols, size, state colors, XYZ colors
and the handle background (which can be switched off) are adjustable. The symbols
come in five sets chosen under Controllers: Modern (the default: 13 transparent PNG
masks in `app/assets/pose-symbols`, a 256 px and a `-64` file each, drawn by
`app/pose-masks.js` and tinted with **Symbol Color**), Figure (solid body-part pictograms),
Skeleton (bones), Rig (abstract control glyphs) and Outline (thin line drawings
with their own metaphors). **Symbol Color** (`symbolColor`) tints the symbol in every set
and **Ring Color** (the existing `color`, with Selected and Pinned for those states)
colors the ring and label; each changes only its own layer. A profile saved before
`symbolColor` existed starts with its Handle colour. The other sets are a fill, a cut and a line path in a
24 x 24 box in `src/pose-symbol-sets.js`, where `DEFAULT_POSE_SYMBOL_SET` names
the default set, and the choice is stored like the other controller values
(profile, appearance sets, Configuration export). The old symbols and the
pelvis image are gone. Pin offers a labeled button, square icon and round icon.
These are familiar rig-control primitives, following Autodesk's
[custom curve control workflow](https://www.autodesk.com/learn/ondemand/tutorial/common-rig-control-methods).

Section color sets preserve the other sections, image backgrounds, sizes and
line styles. The Controllers appearance set also loads its characteristic
shapes and Pin style. Configuration export/import preserves mixed appearances.
The native animation Controller type is now a dropdown above the collapsed
Restrictions section. This interpolation setting remains separate from the
viewport controllers' appearance.
