# Transfer

Transfer can put the open model on a donor skeleton, add a new animation from selected donor parts, or fine-tune an animation already on the model. One editor Undo restores the previous model after applying any of the three modes.

Open it with the **XFER** module button, Modules → Transfer…, or F11. It opens in Transplant mode
(see [Transplant mode](#transplant-mode)); click **Retarget** for the part-by-part tools below or **Tune** to edit an existing animation.

## The window

It opens over the whole editor area, like the UV Wrapper, and is laid out like the Surface Effects window: the list on the left, the views in the middle
with the playback controls under them, the parts on the right, the buttons at the bottom.

| Control | What it does |
| --- | --- |
| From | Where the movement comes from: **This model**, any other open model, **Open file...** or **Library...** (the game's own models). The model is only read; it never opens as a tab and is never changed. |
| Animations | The chosen model's animations. Click one to play it in the donor view. It is the same choice as the donor view's dropdown. |
| Donor and result views | The donor plays the chosen animation; the result shows the open model with the taken parts. Click a part's handle on the donor to take that part. The result shows handles only for taken parts; click one to select it. Turning one view turns the other the same way; zoom and pan stay with each view, and the horizon stays level. Each view plays on its own clock. |
| Playback strip | Under each view: Play / Pause, a thin track to drag through the animation, a viewing Speed (25, 50, 100 or 200%; it only changes how fast the view plays, never the animation) and a dropdown of what the view shows. The donor's dropdown lists its animations. The result's lists **New animation** (the one being built) and then the model's own animations, only to look at: while one is shown the handles and path are off and the timeline is dimmed, and using the timeline, a part switch or a slider goes back to New animation. The small ↺ button at the end of the scrub track resets that view: the model is framed again and both views turn back to the starting angle. |
| Mirror | On the donor view's caption: swaps left and right for the whole donor. It switches itself on when the two models hold their weapon in opposite hands. |
| Both / Rider / Mount | On a view's caption when its model is two creatures (a rider on a mount). **Both** reads the rider's upper body on the mount's legs, **Rider** the rider alone with its own hips and legs, **Mount** the mount alone. On the donor it chooses what you take from; on the result it chooses which parts of this model are listed. Taken parts the new choice reads from the other creature (or lacks) are removed and named. One Undo step. |
| Timeline | Under the views: the time and a ruler to click or drag through the new animation. Below it one lane for the body animation (its loops drawn as repeats) and one lane for each clip group: parts whose clip comes from the same animation with the same Delay, Speed and trim share a lane, named animation first, like `Attack - 1 - Grunt` (point at it for the full name and its parts). Clips added with **Add after** get lanes of their own below the first ones. Drag a clip sideways to change when it starts (Delay). Drag either edge to trim it, like a video editor: the part you keep stays where it is in time; a cut end is drawn dashed; double-click an edge to put that end back. The slopes at its ends are its Ease. Click a lane's name to select that clip of its part (a lane of several parts selects All taken parts); the sliders then edit that clip. A lane added with Add after has a small × that removes that clip; Delete does the same while its lane is selected. Yellow diamonds are moment fixes: click one to go there, Delete removes it. |
| Drag the hand or foot | With a taken arm, leg, wing or tail selected (its first clip), drag its hand or foot handle on the result to where it should be at the moment shown. **Whole movement** turns the whole movement (it sets Raise, Turn and, if needed, Roll); **This moment** fixes only that moment, fading in and out around it, and shows a diamond on the timeline. The selected part's diamonds also show a band for how long the fix lasts (250 ms either side to start); drag either band edge to make it last longer or shorter, and double-click an edge to put it back. **Clear fixes** removes the part's moment fixes. |
| Weapon switches | **Both hands on the weapon** sits under the parts list, whichever part is selected: shown once an arm is taken whose weapon the model holds with two hands (the other arm's row then says it holds the weapon). Switch it off for a model with a weapon in each hand. On an arm that holds a weapon: **Keep weapon above the ground**, and **Point weapon like theirs** (when the donor's arm holds a weapon too). |
| Save as… / Load from… | At the top of the parts column. Save as… keeps the taken parts with all their settings (switches, trims and clips added with Add after) as a setup under a name, or writes it to a file to share. Load from… uses a saved setup or a setup file on the open model: its donor models open again by their file or game path (one that cannot be found is asked for once) and the From list shows the donor and animation the parts use, parts and animations are matched by name, and what the model lacks is left out and named. With Add all, one setup gives a whole warband the same animation set. |
| Body animation | The open model's own animation under everything. Parts that are not taken keep moving as it does. |
| Take whole body / Clear all | Take every part both models have from the animation the donor view shows, or remove every taken part. When the two models stand on a different number of legs, hips and legs keep the body animation and a sentence under the buttons says so. |
| Add after | Plays the animation the donor view shows after what is already taken, for the selected part (or every taken part when All taken parts or nothing is selected) that the donor has. It starts 150 ms before the result ends and fades in over those 150 ms, so the first clip hands over without a dip. Drag to aim, This moment and moment fixes work on first clips. Switching a part off removes all its clips. |
| Parts list | One row per part of the open model. The switch takes the part from the donor view or removes it; the small text says where a taken part comes from, its clips in order (`Attack - 1, then Attack - 2`). Click a row to select the part. |
| All taken parts | The first row: change every taken part at once with Strength, Pose, Timing, Travel (when Hips is taken), Keep foot on the ground (when a leg is taken) and the switches below. A slider shows the shared value, or stays empty when the parts differ; a switch shows a dash when the parts differ. Take whole body selects it, so slowing a whole-body transfer down is one drag of Speed. |
| Path | While a taken arm, leg, wing or tail is selected, the path its hand or foot travels is drawn in orange on both views, with a dot at the current moment. Moving a slider moves the path, so you can see what the slider does. |
| Other side | Take the part from the donor's other side: this left arm does what their right arm does. |
| Strength | How much of the taken movement plays (0–150%). |
| Pose | **Mine** keeps this model's own stance and adds the movement; **Theirs** points the part the way the donor's does. On Head, Chest and Hips, Theirs takes the donor's stance: the part stands as the donor's does. Starts at Mine. |
| Raise / Turn / Roll | Turn an arm, leg, wing or tail up or down, forward or back, or around its length. Hips, Chest and Head have Lean / Tilt / Turn instead. |
| Keep foot on the ground | Legs: a planted foot of the donor stays planted here. Needs Hips from the same animation. |
| Travel | Hips: how far the body moves with the donor's hips, scaled to this model's size. |
| Stay in own range | Keeps the part inside what this model's own animations do: no deeper bend, lean or crouch than it has anywhere else. Off at first. |
| Own features (N) | A fold under the parts list, closed at first, shown when the open model has features (the header also says how many are kept): its loose pieces that move on their own, such as a belly, a cape or shoulder bones, each named as the model names it, with its part and number of bones. The switch keeps that feature moving the way it does in this model's own animation of the same kind. A feature of the body (a belly) also keeps the arms out of it. Rows of parts that are not taken are dimmed. Pointing at a row lights the feature up on the result. Setups keep the switches by the feature's name. |
| Keep arm out of the body | Arms: turns the shoulder so the arm does not pass through the chest, hips or head. An arm that holds a two-handed weapon with the other is left alone. Off at first. |
| Take from … | Shown when the donor view plays something else than the part's source: takes the part from that instead. |
| Timing | Closed at first. **Delay** (when the movement starts), **Speed** (only here: the clip's edges trim it), and **Ease** (soft start and end, for animations that play once, such as attacks). |
| Name / Add animation / Cancel | The new animation's name (a suggestion until you type), the button that adds it (the window stays open, so you can add another), and Cancel, which closes. |
| Add all (N) | Gives this model the donor's whole animation set: every donor animation (Decay and Portrait ones are left out); one this model already has by name is replaced, built over its own animation of that name. With **Keep own animations** (beside it, off at first) only the animations it does not have yet are added. Each comes with the parts, slider values and switches you took from that donor (first clips only: clips added with Add after and trims stay with the animation they were made on). Each plays over this model's own animation of the same kind (a Walk under Walk Defend), else the chosen Body animation. One Undo removes the whole set. The tooltip lists the names. |
| Ctrl+Z / Ctrl+Y | Step through your changes inside the window. |

Double-click a slider to put its default back.

## Transplant mode

The window opens in Transplant. The two-part switch in the title bar, **Transplant** (Whole skeleton)
and **Retarget** (Pick parts), changes mode; the lit part is the mode in use. Retarget is everything above.
Transplant puts the open model's mesh on the donor's skeleton: the model gets the donor's bones,
all of the donor's animations (its own are replaced) and the donor's attachment points. Its own
camera stays. Retarget keeps its taken parts while Transplant is shown.

| Control | What it does |
| --- | --- |
| From, Animations, donor view | As in Retarget: choose the donor and the animation to look at. Mirror on the donor caption swaps the donor's left and right (on by itself when the two models hold their weapon in opposite hands). Part handles and Both / Rider / Mount are not shown. |
| Result view | The open model transplanted onto the donor, playing the donor view's animation. Its dropdown chooses the same animation for both views. Turning one view turns the other. The result is built in the background, so the window keeps answering: while it builds, the view keeps the last result (camera unchanged) and says Building…; a newer setting replaces a build still running. |
| Poor fit | Shown when the hips, an arm, a leg or a wing of the model has nothing to follow in the donor, when under half of the body follows the donor, or when a body is not recognised. It starts with the share of the body that follows the donor (62% of the body follows the donor.), then one sentence per cause (a different number of legs; the parts with no counterpart). A tail with no counterpart, bind poses left out, and a size taken from the bodies' overall size when one does not stand on legs are only notes, shown alongside a poor fit. Transplant still works. |
| Sounds | The donor's sounds and footprints. On at first; off keeps this model's own, fitted to the new animations. |
| Effects | The donor's particle effects, ribbons and lights. Off at first. |
| Keep | One box per loose piece of the model (a belt, a weapon). On: the piece stays on its own bone instead of the donor's. Off at first. |
| Transplant / Cancel | Transplant makes the open model the result, in place (no new tab), as one Undo step. The window stays open and says Transplanted; Transplant is then off until a setting or the donor changes (or Undo restores the model). Cancel closes. |
| Ctrl+Z / Ctrl+Y | Do nothing inside the window in Transplant mode (its settings have no Undo); the editor's Undo removes an applied Transplant. |

## Tune mode

Choose **Tune** to edit an animation on the open model. The same controls work on its original animations and on animations added by Retarget or Transplant.

| Control | What it does |
|---|---|
| Result view | Choose the animation to edit in the dropdown. Tune starts on the last animation added in XFER, or the one the result view was showing. Switching animations or modes keeps the edits for each animation. |
| Left view | The comparison: always this model's own animation as it is before Save. It has no handles: it shows only the selected limb's motion line (its hand or foot path), to compare with the result's. Double-click a part to select it. Its menu picks the animation to edit, like the result's. **From**, **Animations**, **Mirror**, and **Both / Rider / Mount** only choose what **Take from** borrows; they never change this view. Both views share one camera: turning, zooming or moving one does the same to the other. Both views play on one clock: either strip's Play, time bar and Speed move both, so they always show the same moment. |
| Parts and handles | Click a result handle or a part name, or double-click a part of the model, to select it. **Handles** above the result view hides its handles to watch the animation; while they are off, double-clicking a part shows that part's handle only. **Edited** marks an own-motion edit. **From** shows the donor animation. The path shows where the selected limb travels. |
| Plates | Armour on its own bone over an arm or leg (a shoulder guard, a hip plate, a skirt flap) is listed under that limb with its bone's name. Double-click it on the model or drag its small dot: it has Motion, Sync, Raise, Turn, Roll, Whole movement, This moment, Copy to the other side and Reset part like a limb, and Save rewrites only that plate's bone. Plates glued to the arm's own bone move with the arm and are not listed. |
| Motion | At 100% the part keeps its motion. Lower it for smaller movements, raise it (up to 500%) for larger movements, or set it to 0% to hold the average pose. It scales the part's own movement, not what the body carries it through, so a calm Stand arm needs a high value to show. |
| Sync, Follow All, All parts | **Sync** puts a part on the body's beat: the chest's rise and fall (the hips' when there is no chest). Plus swings the part between its own two furthest poses in time with that beat, keeping whichever way it already leans (with the chest or against it); +100% is fully on the beat. Minus moves the part's own movement early or late, up to a quarter of the animation; parts spread both ways. 0 leaves it as it is. **All parts** at the top of the list sets Sync for every own part whose **Follow All** is ticked; untick it to keep a part's own Sync. Borrowed parts are not changed. |
| When the changes apply | Select one of the model’s own parts: the first timeline lane shows a handle at each end. Drag one inwards and the part’s sliders (Motion, Sync, Raise, Turn, Roll, Elbow, Knee, Bend) count only inside the coloured band, fading in and out over up to a quarter of a second inside it; outside it the part keeps its own movement, so the first frame can stay as it was. In a looping animation the first and last moment always stay untouched once the band is shorter than the animation. Double-click a handle to put that end back. Moment fixes keep their own time, inside or outside the band. A Whole movement drag sets the sliders for inside the band. |
| Raise, Turn, Roll | Turn a limb’s movement up or down, around the vertical, or about its own length. The corresponding body controls are **Lean**, **Tilt**, and **Turn**. Double-click a slider to restore its default. |
| Elbow, Knee, Bend | Fold an inner joint with a positive value or open it with a negative value. Each inner joint has its own slider. |
| Whole movement, This moment, Clear fixes | Drag the selected hand or foot. **Whole movement** can bend the limb to reach a nearer or farther target and turns the whole movement. **This moment** adds a local correction; drag the edges of its band on the timeline to make it last longer or shorter, as in Retarget. **Clear fixes** removes that part’s corrections. |
| Copy to the other side | Shown for an arm or leg whose counterpart on the other side is not taken from a donor. Copies this part's changes there, mirrored: Raise, Bend, Motion, when the changes apply, moment fixes and Keep foot on the ground as they are, Turn and Roll turned the other way. That part's own changes are replaced; its Both hands on the weapon choice stays. |
| Take from, Use own motion | Take the part from the animation playing in the donor view. The clip has Retarget’s **Strength**, **Pose**, rotation, **Timing**, side, range, avoidance and weapon settings. Its Bend sliders work on top. **Use own motion** drops the clip. |
| Keep foot on the ground, Both hands on the weapon | Preserve a planted foot while rotating the trunk, or let the other hand follow a two-handed weapon as in Retarget. Both hands sits under the parts list, as in Retarget. |
| Reset part | Discard all edits to the selected part. |
| Timeline | The first lane spans the chosen animation. Click a fix diamond to select its part and time. Delete removes it. Donor lanes underneath keep Retarget’s delay, trim and ease controls. |
| Save, Cancel, Undo | **Save** overwrites the chosen animation and leaves Tune open. The editor’s Undo restores the previous animation. Before saving, Ctrl+Z and Ctrl+Y step through Tune edits for this animation. **Cancel** closes the window. |

## A rider on a mount

A model that is two creatures, such as the Knight or a Chaos knight, shows **Both | Rider | Mount** on
its view. To make a unit sit like a rider: choose the knight under From, choose **Rider**, then **Take
whole body**. Hips and legs take the rider with Pose at Theirs, so the unit takes the rider's seated
stance; its legs are not kept on the ground. **Both** gives the rider's arms and upper body only when
the unit walks on two legs and the mount on four.

## Two examples

**A Lord of Change with a Footman's defend.** Open the Lord of Change, click **XFER**, pick the
Footman with **Open file...** (or **Library...**), click `Stand Defend` under Animations, click
**Take whole body**, then **Add animation**. Its wings keep their own movement and its feet stay
on the ground.

**A Footman swinging like a Grunt while he defends.** Open the Footman, set **Body animation** to
`Stand Defend`, pick the Grunt as the source and click its `Attack - 1`, click the Grunt's weapon
hand, then **Add animation**. Drag **Raise** or **Strength** and watch the hand's path if the swing
needs adjusting.

A held weapon keeps its own angle to the hand, so a staff can end up pointing where the source's
sword points. Move **Pose** toward Mine on that arm, or switch the arm off, to keep it upright.
