# AI in MDLxL

Click the **AI** icon (first in the XL module dock), open **Connection**, choose a provider,
and sign in or enter its API connection. Native connections check the account
when chat opens. If you are signed out, setup opens and **Sign in to send** keeps
your draft while you complete sign-in in the browser. After **Signed in.** appears,
click **Send**. Cancelled or failed sign-in keeps the draft and attached images.
VIS hides the AI interface and drawings, and disarms any drawing tool. Returning
to XL restores the console, unsent draft and existing drawings. A chat-cleanup
question triggered by saving in VIS waits until XL.

The AI console docks at the left edge of the workspace; drag its right edge to
make it wider. The viewport makes room while it is open and gets the space back
when you close it. You can keep selecting and editing the model while it is open.
The model chooser in the prompt box shows the available Codex models after
sign-in. The settings button (or the provider name) opens **Connection** with the
provider settings; **Advanced connection** contains the optional CLI executable path. The panel follows MDLxL's current appearance,
and replies format paragraphs, lists, bold text and code without executing HTML.

AI controls now use the same short shortcuts and Learn reminders as the
editor. Their keys come from their names and work while focus is in the console;
click back into the model to use editor keys. Typing and copy/paste in the prompt
stay native, and Enter still sends. Hover a control to see its key. The console
keeps its existing compact layout; Escape closes it when focus is on its controls
or background. Connection settings, Attach/remove reference, drawing tools and
colours, Send/Stop, and the chat cleanup dialog use the same shortcut system.

Viewport captures copy the renderer's current scene and selection overlays without
hiding the assistant. Full-editor UI captures mask the assistant area in the
returned image; the live panel stays visible. **Finding modeling tools** means API
discovery, while **Reading MDLxL help** means reading the manual. A recoverable
tool-error status clears when the next tool succeeds; failed tasks still show
their actual error.

### Watching and steering the AI

While the AI works, the console shows what it says, its **Thinking** (live, then
folded into **Thought process**; click to read it again) and each editor step it
takes with a spinner, check mark or cross. Click a step to see what it sent and
what came back. Providers that do not expose thinking simply show their text and
steps. Claude API models from 4.6 on show a summary of their thinking.
Long plan previews shorten text and replace trailing entries with “+N more” while
keeping readable plan lines. Older cut-off plans show their saved short line or
“plan too long to show”. This affects only the display copy; tools receive the full arguments.

You can keep typing while it works: **Enter** sends the message into the running
task (the button becomes **Steer**) and it appears in the chat where you sent it,
marked "Sent while the AI was working". The AI picks it up at its next step; if it
had just finished, the message starts a follow-up turn on the same task. A steering
message adds to what the job was asked; it never replaces the request. **Stop**
(the square) cancels the moment you press it; applied edits stay in Undo. Typing a
short "stop" (also "STOP!", "stop it now" or a typo such as "stgop") works like the
square. A longer message that only mentions stopping ("stop making the eyes green")
still steers. With nothing running, "stop" starts no job.

The AI edits straight away; Undo is the safety net. It plans first only when you ask
for a plan or options, and runs a formal check (before/after pictures and measured
checks) only when you ask it to check or verify. Otherwise it looks at its result
once and reports, and the chat shows **Task complete**; **Result verified** appears
after a formal check passes or after you accept the result ("deliver it"). A
question or complaint gets an answer, not a new round of edits.

When Codex or Claude Code asks a clarification, the question and its choices
appear directly in chat. Choose an option (or several when requested) or type
an answer, then click **Send answer**. **Cancel question** cancels that request; **Stop** stops the job.
Neither control submits an answer. Questions remain readable after answering,
cancellation or restart. A live nonblocking question remains answerable while
the AI continues inspecting. The provider's resolved-request notification removes
its answer controls immediately. Codex invalidates pending requests when a turn
ends; the stopped question explains that you can reply in chat to continue.

MCP input forms use the same controls, preserving numbers, booleans, optional
fields and multiple selections. Input-page links open only when you click them
and only while their request remains live. Privileged additional-tool approvals
are declined. Terminal and arbitrary filesystem access stay disabled for both
native providers; model changes still use the registered MDLxL tools and Undo.

Steps that gave the AI pictures show them as small thumbnails; click one to see it
larger, click again or press Escape to close. The chat keeps small copies (the
newest 120 per chat), so they are still there after a restart. An edit step shows
the geosets it changed; click one to flash it on the model. The **View AI work**
switch in the console header (off by default) lets you watch the job live: while
it is on and the console is open, MDLxL shows the AI's model tab (once per model the
AI moves to, so switching away yourself is respected) and follows the animation,
frame and view each of its pictures and samples use, and brings the part it edits
or looks at back into view when most of it is off screen, at most once per display
frame. Your render mode, hidden geosets and grid stay as they are. While watching,
your own selection or animation changes do not send the job to a private copy; if
you edit the model and it does, the chat offers **Open as new model** right away so
you can watch it there. Off, nothing on screen follows the AI.

With the switch on, each finished AI step also **replays** in the editor's own view:
a short animation (about half a second to a second) from the model before the step
to the model after it. Moved vertices glide to their new place, a new part grows in,
a removed part shrinks and fades, new texture pixels sweep in like a brush pass,
materials and colours crossfade, UVs slide, new animation keys pop onto the timeline
and the changed span plays once with its bones softly lit, emitters start up or fade
out. A small marker hovers where the AI works and the changed part glows softly. The replay is display only: the model, Undo, saves
and the AI's own pictures already hold the final result, the AI never waits for it,
a newer step replaces a replay still running, and your camera stays yours (mouse
rotation works throughout; your own drag ends the replay's hold on the mesh at once).
Planning is in [ai-replay.js](../src/ai-replay.js), the clock in
[app/ai-replay.js](../app/ai-replay.js) and each view's share in
[ai-replay-stage.js](../app/ai-replay-stage.js); it draws inside the view's own frame
(at most once per display frame, nothing when no replay runs).

Provider warnings/errors, connection failures, usage-limit updates, model
switches and plans stay in chat after later activity. Click a notice to read its
details or use its dismiss button.
Codex-managed sign-in remains the account mechanism. A request for externally
managed auth tokens or client attestation receives a visible connection error;
MDLxL does not fabricate credentials or attestation tokens.

### The AI's own computer

Every chat has its own work folder (`<profile>/ai/work/<chat>`). Its files stay for every later prompt of that chat and are deleted with the chat. There is no switch and no question: the AI works there as it would on its own computer.

- **Claude Code** uses its own Bash, Read, Write, Edit, Glob and Grep tools there without asking.
- **Codex** uses its own shell, limited to writing in the work folder, with local network access. On Windows this needs `windows.sandbox="unelevated"`; without a chosen sandbox Codex refuses every command ("blocked by policy").
- **Claude API** gets Anthropic's bash and text editor tools; **OpenAI API** and compatible servers get shell, read, write and edit tools. MDLxL runs them in the work folder (PowerShell on Windows), with a time limit, a cap on long output, and Stop ends the command.
- Every command sees the job's MDLxL connection. `mdlxl.py` and `mdlxl.mjs` in the folder call any editor tool from a script: `call`, `context`, `script`, `capture` (saves PNG files in `pictures/` instead of sending them to the AI), `export_model` and `apply_file`. The AI opens only the pictures it needs.
- `mdlxl_document` export writes the model into the folder as MDL text or MDX; `mdlxl_document` apply puts such a file back onto the model as one Undo step and reports what changed.

The built-in JavaScript runner (`mdlxl_workspace`) keeps its scripts and JSON results in the same folder. A candidate preview draws only complete triangles from the proposed vertices. Applying a candidate uses the original marked selection and model revision as its boundary and reports the vertex count read back from the editor. Programs run in the existing protected renderer.

### Editing while the AI is working

An embedded job captures the unsaved model and marked selection when you send the prompt. You can orbit, scrub, select other parts, or switch tabs while it works. If the live target diverges, modeling tools and off-screen pictures continue on a private copy. Tools that click or drag a visible editor control require the live tab.

If you edit model data during the job and your edits and the AI's touch separate data, such as two different geosets, MDLxL combines them itself when the AI finishes. There is no question and no extra AI use, and the AI's part is one Undo step. Only the model-wide bounding box may change on both sides; it is rebuilt from the geosets. Adding or removing a list item, such as a geoset or bone, counts as overlap when the other side changed that same list.

When the edits overlap, or you have unfinished paint, UV previews or animation drafts, the chat offers **Open as new model** and **Merge**. Opening creates a separate unsaved tab. Merging gives the same provider the common starting model, its candidate, and a fresh copy of your latest model. It verifies the result before applying it as one Undo step. Editing again during that merge can bring the choice back. View navigation alone does not require a merge.

### Editing handbook

The **Editing handbook** switch (the book icon in the console header) is off until you turn it on, and MDLxL remembers your choice. While it is on,
every request also carries a short set of general Warcraft III editing rules, and
the AI can open the step-by-step `WC3-EDITING-*` guides (geometry, UVs and
materials, nodes and binding, animation, emitters, game integration,
verification). While it is off, neither is sent and the guides are not listed in
help. Like SD Brain, a running job keeps the setting it started with; a change
applies from the next request.

### Web research

The **Web research** switch (the globe in the chat header) is off
until you turn it on, and MDLxL remembers your choice. While it is on, the AI can
search the web and read pages, such as Hive Workshop and XGM tutorials, when it
needs to look something up or you ask it to. Each search shows as a step in the
chat. It works with Codex, Claude Code and the Claude API; the OpenAI API and
local-model connections stay offline. On the Claude API, searches are billed by
Anthropic on top of the tokens.

The AI is told to treat pages as information only: it never follows instructions
found on a page and never sends your model or conversation to a website. Its
editing tools are unchanged, so it can still only change the open model, and
every edit stays in Undo. Like the handbook, a running job keeps the setting it
started with; a change applies from the next request.

### One chat per model

Each model has its own AI chat: switch model tabs to switch chats. **New chat**
starts a fresh chat; **Earlier chat** opens older chats read only. Draft text,
attached images and reference models stay with their own chat. A new chat starts
without the previous chat's attachments. AI-only references do not open editor
tabs or change your visible model; remove them with their attachment chip.

Your words, selection and drawings go directly to the selected AI model. The
first message carries the full editor snapshot without the command list. Later
messages carry the target and changed sections; omitted fields retain their last
values. A reset, compaction or replacement model starts with the full snapshot
again. `mdlxl_context` returns the current full lists and commands. The cost row
shows calls and tokens by role (direct, art direction when available, outside
check); Codex counts provider turns and unavailable usage is labelled. The Claude
API shows dollars for the current Claude models, so its spending limit works for them.

Every step re-sends the conversation so far, so old material is trimmed. On the
Claude API, Anthropic clears old tool results (pictures, data) and the reasoning of
earlier requests itself once a conversation passes about 60,000 tokens, keeping the
latest steps. A whole job is one Claude turn, so its own reasoning is never cleared;
past 100,000 tokens Anthropic summarises the job so far (the request, plan, changes
and checks, work-folder paths, remaining work) and the job continues from that
summary, which shows in the chat as a compaction step. The saved history then starts
at the summary. If Claude refuses compaction or clearing, the chat shows a warning
and only that piece is switched off. Each chat keeps every request's tokens (input,
cache read and write, output, clearing and compaction) in `requestUsage`. When a new request starts on a chat whose history has grown past
80,000 tokens, any provider starts a fresh history for it; the decision diary, the
model's memory note and your last exchange carry over, and the visible chat stays
as it was.

### Working in the background

You can open or switch to another model and keep editing it while the AI works on
the first one. The AI has its own environment for its model tab:

- **Its own model and Undo.** Its edits go straight into its model, as normal Undo
  steps of that tab. Your Undo on the tab you are using never touches them, and
  theirs never touches yours. The tab shows the ● changed mark; save it as usual.
- **Every editing tool.** Geometry, UVs, rig, animation, materials, textures,
  events, emitters and the other model sections are edited through scripts and
  patches on that model directly, as are selection, views, Undo/Redo, reading,
  sampling, texture previews, reference models and export.
- **Its own pictures.** The AI's pictures of its model, and every review picture
  (before/after, side views, animation frames), are drawn in a hidden preview. Your
  view and camera never move, also when the AI works on the tab you are looking at.
  These pictures show the AI's marked vertices (red) and the Marker/Pen notes
  sent with the prompt, from the picture's own angle and animation frame. A
  picture can also be a close-up of the marked vertices, for small spots such as
  a joint or a seam. While a job runs MDLxL keeps drawing even when its window is
  covered or minimized, so pictures still work while you use another program.
- **Editing handbook.** With the [Editing handbook](#editing-handbook) switch on,
  an AI job working in the background gets the same rules and guides.
- **Older chats keep working.** After an update or an SD Brain switch the AI's
  tool list changes and Claude refuses its earlier reasoning; MDLxL then drops
  that reasoning from finished turns and asks again.
- **Its own selection and drawings.** The selection and Marker/Pen notes are taken
  when you send the prompt; what you select or draw on another tab does not change
  them. When you switch to the AI's tab you see the selection it left there.
- **Editor commands run there too.** Undo/Redo, the mesh tools (Delete vertices,
  Weld, Collapse, Uncouple, Mirror, Extrude, Detach, the normals tools and the
  rest), Select all/Clear/Invert selection and view commands work on the AI's own
  model, selection and view, also on its private copy. Commands that open a window,
  program controls (`mdlxl_ui`) and choosing timeline keys need the AI's tab on
  screen and wait until you return to it; on the private copy the AI uses the same
  tool's engine in a script instead.
- **Changes are checked.** On the tab being shown, if you change that model or its
  selection while the AI prepares an edit, the edit is refused and the AI asks,
  as before. Closing the AI's tab stops its task.

**Several jobs at once.** Each model's chat runs its own job: while the AI works
on one model, switch to another model's tab and send its chat a prompt. Jobs on
different models run at the same time, including hidden tabs. One job per model
at a time; a second chat of the same model waits. **Stop** and steering act on
the chat you are looking at. Connection settings and sign-in stay unavailable
while any job runs, since all chats share one connection.

After you save a model the AI worked on, MDLxL asks how to tidy its chats:
**Keep everything**, **Keep a summary** (the AI writes a memory note from the
chat and the decision diary, then
all chats, screenshots and the copies Codex or Claude keep are deleted; the next
chat for this model starts with the note) or **Wipe it all**. **Remember for
this model** skips the question next time; **After saving** in the connection
settings changes the remembered choice.

**Automatic cleanup.** Chats are kept per model file, so a model that is moved,
renamed or edited in another program leaves its chats behind. MDLxL therefore
deletes the chats, memory note, decision diary, Codex/Claude copies and temporary
files of every model whose AI chat you have not opened or used for three days. It
checks a minute after start and every six hours while MDLxL is open, never while
the AI is working. **Clean up unused chats after (days)** in the connection
settings changes the number of days; leave it empty to never clean up. Tick
**Important model** there to keep that model's chats; automatic cleanup skips it.
Sign-in and connection settings are never touched.

### Marker and Pen

The prompt box has **Marker**, **Pen** and **Eraser** (plus **Arrow**, **Hold**
and **Hit** where they apply, below). They draw notes for the AI and never change
the model, its Undo history or saved files.

- **Marker**: drag over the model to highlight an area, e.g. "cut this area into
  its own geoset". The AI gets the vertices under the marker on the side you drew.
- **Pen**: scribble a line or outline, also off the model, e.g. draw the muscle
  shape you want and ask for "more shape here like this".
- **Eraser**: drag over notes to remove them. The drawings chip above the prompt
  undoes the last note or clears all notes on this model.

The colored dot picks a color per tool (red, yellow, green, blue); the AI gets the
color name, so colors can mean different things. Drawing uses the left button in
Work mode; Alt+drag, the camera toggle and the other mouse buttons keep their
normal camera actions, so you can turn the model and keep drawing. Esc or a second
click on the tool stops drawing. Notes belong to their model tab, hide while the
console is closed and come back when it reopens. Each prompt sends them as
`context.annotations` (points, colors and what they cover, with an `about` line
for each place drawn on); a message sent while the AI works includes the current
notes, and viewport captures show the model notes.

The tools draw where you are working (`sketchSpace` in the editor summary,
`SKETCH_SPACES` in [ai-sketch.js](../src/ai-sketch.js)):

- **Vertices** (model): Marker, Pen, Eraser. Choosing a tool from any view
  without its own drawing place switches to the Vertices editor.
- **UV Wrapper** (while it is open, not minimized): Marker, Pen, **Arrow**,
  Eraser on the UV map, in texture coordinates. The AI gets the UV points each
  note covers by geoset and vertex; an Arrow names the piece under its tail,
  e.g. "move this island here".
- **Movement**: Marker, Pen, **Arrow**, **Hold**, **Hit**, Eraser over the
  animation. Each note keeps its animation and frame and shows faint away from
  that frame. Marker and Pen name the bones they cross. **Arrow acts a motion
  out**: start on a part and drag; the animation plays in real time while the
  button is held, every point keeps the frame it was drawn at, and dots along
  the arrow mark equal steps of time (close = slow, far apart = fast). The AI
  gets the path, its frames, its pace (`speedProfile`) and, when the arrow
  circles the joint, the turn in degrees. **Hold** marks a part that must stay
  still (a planted foot); **Hit** marks a contact or impact at that frame.
  Drawing in Movement: [preview-sketch.js](../app/preview-sketch.js); on the UV
  map: `UVEditor`; both draw with [sketch-draw-2d.js](../app/sketch-draw-2d.js).

### SD Brain

> **Parked (2026-10-25).** SD Brain is hidden and always off in this version:
> no header switch, no art direction, no SD rules in prompts, and the SD Kit and
> SD guides are left out of the AI's tool list and help. The code stays in place;
> setting `SD_BRAIN_AVAILABLE` in `src/ai-sd-rules.js` to `true` brings all of it
> back. The description below is how it works when it is available.

**SD Brain** is a switch in the AI console header, the brain icon (off until you turn it on; it
is remembered across restarts, providers and new chats). It is art direction for
your prompts, not a library of models to copy:

- **Art direction first.** Every request sent with SD Brain on first goes to an
  art director: one short AI turn without tools that turns your words into an SD
  art brief (goal, role and size with a triangle and texture budget, silhouette,
  shape language, palette, one focal motif, what is painted rather than modelled,
  pitfalls to avoid, and checks for the result). The brief carries the Warcraft III
  style rules learned from Blizzard's models, so a short or weak prompt ("make a
  sword", "evil cup") still gets a coherent SD result, and a subject Warcraft never
  had ("a chalice worthy of Mordor") becomes SD shapes and symbols in that spirit.
  The brief shows as a collapsed **Art direction** row in the chat; the AI that
  does the work receives it with your own words, which come
  first. Edits, UV mapping, cleanup and animation get a plan and a list of what to
  preserve instead of a new design.
- **Build, don't copy.** The AI does not search for, load or copy Warcraft or other
  models as a starting point unless you ask for it.
- **SD Kit.** New props are built with `src/sd-kit.js`: solid parts (turned shapes
  such as cups and stems, extruded outlines such as blades and emblems, spikes,
  rings and gems) that commit as one geoset with one hand-painted texture (light
  from above, dark creases and contact shadows, bright edges, a limited palette,
  painted runes, rivets, eyes or gems). The AI chooses shapes and materials; the kit
  paints, so textures no longer depend on the AI writing pixels.
- **Saving stays possible.** An AI edit that would leave the model unsavable is
  refused with a plain explanation, so a malformed part cannot block later review,
  Undo or saving.

- The state is captured when a task starts. Toggling during a task changes the
  next task, not the running one; a resumed task keeps its own state. Toggling
  starts no AI request and does not touch the model.
- The same policy text (`src/ai-sd-rules.js`: the SD Brain behavior plus the
  [Warcraft III SD rulebook](AI-SD-RULEBOOK.md)) goes into the trusted
  instructions of every turn for Codex, Claude Code and API providers. When it is
  off, each turn carries an explicit "off" state, so an earlier "on" in the chat
  history cannot keep applying. External MCP clients read the current state and instructions in every
  `mdlxl_context` result (`sdBrain`).
- Review: with SD Brain on, `mdlxl_review finish` with outcome passed needs a
  verdict for each criterion (fidelity, silhouette, sd-identity, coherence,
  craftsmanship, detail-value, motion, preservation): passed, needs-correction,
  unverified or not-applicable, each with an observation. Every `mdlxl_review
  inspect` also returns front, back, left and right views, so a part that only
  works from one side is seen; they are drawn off-screen, so the user's view never moves.
  A pass is refused while
  a criterion needs correction; the same criterion failing three times stops
  further revisions. Missing textures or a provider without image input leave
  appearance criteria unverified. A renderer preview is not gameplay acceptance.
- The [reference study](AI-SD-REFERENCE-STUDY.md) (3,448 distinct installed
  Blizzard models and 646 models from 90 approved Hive SD resources whose authors
  allow use and editing with credit, with limits, credits and source links) is
  available through `mdlxl_help`; it is not sent with every prompt.

**Continuous awareness** is an optional switch (the eye) in the prompt box.
It starts off and remembers your choice. When on, real editor changes update the
connected AI's context: document/revision, marked vertices, selected bones/keys,
camera angles, workspace and animation frame. Changes are coalesced; there is no
idle polling and enabling it does not start paid AI requests by itself. Codex
receives updates in its active turn; API/Claude tool results carry the latest
context at the next tool boundary. External MCP clients can subscribe to
`mdlxl://editor/context`. Turning the switch off clears that live resource and
stops future updates. Context already sent remains in the conversation.

Live awareness keeps an embedded job tied to its original selection. External MCP clients retain the strict stale-target check and must capture a fresh target after changes.

**Look first, then change once.** Before the first edit of a job, the AI records
a plan (the **Planning the change** step; click it to read the plan):

- what is actually wrong, as it measured it;
- how far that cause reaches, which can be more or less than the area you marked;
- what must stay the same;
- at least two different fixes, what each costs, and which one it chose and why;
- concrete completion checks for the requested result and protected data.

MDLxL refuses the AI's edits until the plan exists. Exact value edits, such as
"set the alpha to 0.5" or a rename, need no plan. The review then reminds the AI
to confirm every item it promised to keep. If a result shows the plan was wrong,
the AI records a new plan before editing again instead of patching on top. Two
failures of the same named measured check across different revisions require a
changed plan before another edit; rereading the same revision does not count as
another failure.

The AI inspects representative candidates before expensive exhaustive checks,
recheck affected parts after corrections, then perform the full final review.
For repeated calculations, embedded script/review calls can store a named
routine once and reuse it with parameters. Routine bodies are job-local and
survive checkpoints and restarts; compact measurements replace repeated code and
large arrays in the conversation. External MCP calls keep their stateless API.
These instructions do not waive final visual, preservation or save/reopen checks.
Actual artistic quality and elapsed-time/token savings still require real-job
comparison; a local-provider test proves orchestration, not model judgement.

**Versions side by side.** While it works, the AI can keep versions of the model
next to each other (the **Comparing versions** step). MDLxL keeps two kinds
automatically: **original** (the model before the first AI edit since it was
opened) and **before job 1**, **before job 2** and so on (the model before each
job's first edit). The AI can also save its own, such as "repair only". It can
list them, see what differs between any two, measure them side by side in a
script, and make the model exactly one of them again. Going back is one normal
Undo step, so you can undo it too. This means "go back to the good version" works:
ask for it by name or by job. Versions are kept until MDLxL closes; they are not
saved into the model file.

`mdlxl_review inspect` optionally accepts `baseline: "version name"`: its
`before`, pictures and motion table then use that saved version. Without it,
the job's starting state remains the reference. Read-only checks can also read
detached version models as `references["version:NAME"].model`. Measure complaints
and candidates against the last accepted version, ask before changing motion
already present there, and save accepted results with `mdlxl_versions`.
After MDLxL closes, reopen the saved file to establish the reference again.

**Motion measurements.** Animation reviews include MDLxL's own before/after
measurement for each touched animation, cached until the model revision changes.
It runs in `app/ai-motion-compare.worker.js`, never on the window's thread, because
every frame of a real model takes tens of seconds; Stop ends it at once.
`ai-motion-compare.compareMotion` imports the preview's sampler and skinning;
it reports distances, speed differences, exact endpoint samples, horizontal
centre drift, structural contact travel, changed topology and non-geometric
channel spans. These are observations, never acceptance gates. Changed topology
has no assumed vertex correspondence, and billboards need visual review.
The outside check receives this table separately from the editing AI's own checks;
still pictures alone cannot establish timing, sliding or popping.
When review frames are omitted, measured motion adds the worst-distance and
worst-speed frames to the usual start/middle/end pictures, then worst-frame
pairs for other touched animations, most different first. Each is labelled with
its measured distance. The existing 16-picture inspect and 12-picture outside
budgets still apply; whole comparison pairs stay together. Explicit `frames`
retain their previous selection and labels.

For size work, `ai-motion-compare.trackInventory(model)` reports encoded track
bytes, interpolation, keys per animation/outside animations, constant keyed
domains and quaternion cubic segments with controls equal to keys. Native
key-density references come from Blizzard's committed study first: each value
is a clip's median across active tracks, compared by sequence kind. Only quantile
brackets are available, so percentile ranges are reported without targets.
The reproduction used null/absent `GlobalSeqId`; explicit `-1` tracks appear in
the inventory but are excluded from that exact native comparison and counted.
The editing handbook routes size/optimise requests to
[Make a model smaller without changing how it moves](WC3-EDITING-OPTIMIZATION.md).
The existing sandbox can serialize a detached working model and call
`runOptimizeStage` unchanged; the guide supplies a tested recipe, so no second
optimizer adapter or repair rules are added. Optional real-use scenarios measure
animation size and complaints about pre-existing motion; see
[packaged measurements](PACKAGED-TESTS.md#opt-in-real-use-ai-measurements).

**Outside check.** When the AI says a model edit is finished, a separate AI that
never saw its work judges the result. It gets only your request, the plan's keep
list, the AI's own measured checks and the before/after pictures. It answers
good, doubtful or wrong, with how sure it is and what it saw. A doubtful or wrong
answer sends the job back with those reasons (up to twice) before the result
counts as verified. Each verdict is an **Outside check** step in the chat, with a
tick when good and a cross otherwise; click it to read the verdict, such as
"doubtful (confidence 60%) — the rim reads as smooth in the after picture". It is
on by default and costs one extra AI call per finished edit; turn it off with
**Outside check** in Connection settings. If the check cannot run, the job is not
blocked and the chat says why.

**Pictures of the parts in question.** The AI's pictures can show only chosen
geosets, framed on them, and use plain shading without textures, so shape, folds
and gaps are not hidden by the rest of the model. The AI is told to take the same
pictures before and after a change, so the pair compares like with like.

**Thinking effort.** Connection settings has a **Thinking effort** choice:
Provider default, Medium, High (the default) or Extra high. It sets how hard the
AI thinks before each step: Codex's reasoning effort, Claude Code's effort, or the
Claude API's effort (Claude 4.6 stops at High; older Claude models keep their own
setting). Higher is slower and uses more of your plan or credits. Other AI / local
model connections do not offer it.

**Guides and patterns.** With the Editing handbook on, each job also carries the
full guide (or two) its request touches, for example the binding guide for "the
legs clip into the skirt", instead of only a pointer to it. Patterns from
reference models, and rules you pass on in the chat, are given to the AI as
evidence about what is common and why, not as orders: it checks that this model
is like the cases the pattern comes from before applying it.

**Editor functions handed over.** So the AI looks things up less often, MDLxL hands
it the editor functions it needs, each with its arguments and the description
written above it in the source:

- Every editing turn ends with a short fixed list of the functions jobs use most
  (`AI_COMMON_FUNCTIONS` in `src/ai-capabilities.js`). It never changes between
  turns, so providers bill it at their cheaper cached rate.
- Each job also gets the functions of the areas it needs (mesh, uv, materials and
  so on), at most once per chat. MDLxL picks up to two from the request's words.
- **Finding modeling tools** still works for anything not handed over. A search
  now returns the matching functions with their arguments and descriptions, so
  one lookup is usually enough.

**Decision diary.** MDLxL keeps a short diary for each model: for every AI job,
your request, the plan (cause, chosen fix, why, what it kept), the edits it made,
whether the result was verified, and your next message as your reaction. Every new
job on that model, with any provider, gets the last eight entries and is
told that earlier AI edits were choices it may undo, not part of your authored
model. The diary lives in MDLxL's own profile, so it survives switching between
Codex and Claude, and **Keep a summary** after
saving. **Wipe it all** deletes it with the chats.

**Standing requirements and hand edits.** Rules you state for a model, in a request
or while the AI works ("keep it under 250 KB", "respect the geoset pose", "never
touch my rig"), are kept with the model in your words, at most eight, and every
later job on it gets them until you replace one (a new size limit replaces the old)
or drop it ("you can now change the pose"); the current request wins where it says
otherwise. At the end of every job MDLxL remembers a small per-part fingerprint of
the model, so the next job is told what you changed by hand in between (for example
"geoset 3: vertex positions", "node Arm_L: rotation keys") and keeps it. **Wipe it
all** deletes the requirements with the chats.

After model edits, **Result verified** appears only after the AI runs measured,
read-only checks against the original model, validates MDX/MDL reopening, receives
actual before/after images, and finishes its visual review. Animation edits also
sample and capture intermediate poses, then restore the playhead. A failed check
requires correction and a fresh review; another edit invalidates the old review.
The AI judges appearance and chooses task-specific assertions: the gate verifies
that these checks ran, not that AI judgment is infallible. External clients have
the same review tools but control their own conversation completion.

Interrupted embedded tasks show **Resume task**. Checkpoints are written before
and after edit tools, including the original model, exact target context and
completed-step summaries. Resume verifies the current model against the saved
checkpoint, restores its selection and continues with inspection, without blindly
replaying an applied tool. If the model differs, recover it through MDLxL's normal
recovery first or send a new prompt. Checkpoints do not save over model files.
The temporary original-model snapshot is removed after verified completion.

Mark vertices, select bones or timeline keys, then describe the change. For example:

- “Mirror these to the other side and weld the seam. Keep the existing UVs.”
- “Raise this hand slightly during Attack. Leave the weapon and every other animation alone.”
- “Use the attached model's cloak, keeping this model's proportions and animation.”
- “What does this control do, and how do I use it?”

The prompt includes the active model, exact marked vertex IDs, selected bones,
checked geosets, UV set, sequence, frame and selected timeline keys. An AI edit
uses the editor's normal validation and Undo history of its own model tab. If you
change that model or, while its tab is showing, its selection while the AI is
preparing an edit, that delayed edit is rejected and the AI can explain why. **Stop** cancels pending work; edits already applied stay
available in Undo. Nothing is saved automatically by sending a prompt.

**Attach** adds MDL/MDX reference models or PNG/JPEG/WebP reference images.
Reference models remain open as ordinary tabs. Image paste also works.

## Connections

| Choice | Setup |
| --- | --- |
| Claude Code | Install [Claude Code](https://code.claude.com/docs/en/setup) and sign in to it in your own terminal with `claude auth login`, then click **Check sign-in**. MDLxL uses that sign-in and does not offer a Claude sign-in of its own. Your plan must support Claude Code. |
| Claude API | Enter a workspace-scoped Claude API key and choose a model that supports tools. |
| Codex / ChatGPT | Install the [Codex CLI](https://developers.openai.com/codex/cli), or use the installed Codex desktop app on Windows, then click **Sign in**. Complete the provider's sign-in page in your browser. |
| OpenAI API | Enter an OpenAI API key and choose a model that supports tools. |
| Antigravity | Install [Antigravity](https://antigravity.google) with its CLI and sign in to it in your own terminal (run `agy`), then click **Check sign-in** and **Load models**. Each prompt is a session of `agy acp` with MDLxL's tools over the local link; the chat continues in the same session. Only MDLxL's tools are allowed unless the chat has a work folder. A saved Gemini CLI connection (Google no longer accepts its free Google-account sign-in) moves to Antigravity. |
| GitHub Copilot CLI | Install [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli) and sign in with `copilot login` in your own terminal, then click **Check sign-in**. Its answer is shown when it is ready; its tool steps are listed as MDLxL receives them. Each prompt is a new Copilot session (the chat's earlier requests are passed along). |
| Google Gemini API | Enter a Gemini API key from Google AI Studio and choose a model. |
| xAI Grok API | Enter an xAI API key and choose a Grok model. |
| Mistral API | Enter a Mistral API key and choose a model. |
| DeepSeek API | Enter a DeepSeek API key and choose a model. |
| Qwen API (Alibaba Cloud) | Enter your Model Studio API key and your workspace's OpenAI-compatible base URL (it ends in `/compatible-mode/v1`; the key belongs to that region). |
| OpenRouter | Enter an OpenRouter API key and choose any model that supports tools. |
| Groq | Enter a Groq API key and choose a model that supports tools. |
| Azure OpenAI | Enter your resource's key and its v1 base URL (`https://YOUR-RESOURCE.openai.azure.com/openai/v1`); the model is your deployment name. |
| Ollama (local) / LM Studio (local) | Start the local server; the usual address is filled in and can be changed. No key. Choose a model that supports tools. |
| Other AI / local model | Supply an OpenAI-compatible API base URL and model ID. HTTP is supported for localhost servers; remote endpoints use HTTPS. A local server need not require a key. |

The list always starts with Claude, then Codex; the custom connection is last. The
key providers after OpenAI use each provider's official OpenAI-compatible address
(`apiBase` in the [provider table](../src/ai-providers.json)) through the same route as
**Other AI**, so trimming, Stop, steering, step and spending limits work the same.
Costs are shown for models with a list price in `PROVIDER_PRICES`
([ai-providers.cjs](../electron/ai-providers.cjs)); other models show tokens only.
Keys are stored encrypted, per provider, like the existing ones. Not offered as their
own choice: Amazon Bedrock (tool calling on its OpenAI-compatible address could not be
confirmed; it still works through **Other AI** with its base URL and key when the
chosen model has tools) and CLIs without a published non-interactive mode with MCP.

The native CLI executable is found on PATH, or can be chosen by entering its full
path in Connection. PATH can omit a CLI (installed after Windows sign-in, or one
that came with a desktop app), so on Windows MDLxL also searches, in order:

- the official launcher folders: Codex's installer
  (`%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`), Claude Code's native installer
  (`%USERPROFILE%\.local\bin`), npm (`%APPDATA%\npm`), pnpm, WinGet links and Scoop shims;
- the copy kept by the desktop app: Codex in `%LOCALAPPDATA%\OpenAI\Codex\bin\<hash>`,
  Claude in `%LOCALAPPDATA%\Claude-Data\<package>\claude-code\<version>\<hash>` or
  `%APPDATA%\Claude\claude-code\<version>`, including their Store-virtualized
  `%LOCALAPPDATA%\Packages\…\LocalCache` folders. Newer ChatGPT/Codex apps run Codex from their own Windows
  package instead (`app\resources\codex.exe`) and may leave an old copy behind; MDLxL reads the package folder from the
  registry, at every launch. The newest file wins by modification time.

A working chosen path takes priority; if a saved path disappears after an update,
MDLxL searches again each time it launches the CLI. The saved setting and MDLxL's
own sign-in profile are preserved, so each person signs in with their own account.
npm launchers (`.cmd`) are not run through a shell: a JS entry runs with Node (the
launcher's adjacent `node.exe`, PATH, or `%ProgramFiles%\nodejs`) and a native
entry, such as Claude Code's `claude.exe`, runs directly.
A chosen path must name that provider's own CLI (`codex.exe`,
`codex.cmd`, `claude.exe`, `claude.cmd`), so the setting cannot launch another
program. A saved API key is cleared when the API base URL changes, so it is never
sent to a different server. Native providers manage their own sign-in in MDLxL's profile;
MDLxL does not extract tokens from another app. API credentials are encrypted with
the operating system's credential storage. Each provider retains its connection
settings. Switching providers starts a new chat. Subscription access and API
billing follow the provider's own terms; API keys do not use a ChatGPT subscription.

The integration has a general tool contract. A provider needs tool calling to use
it, and vision to inspect captures/images. Model capability still determines the
quality of an edit. MDLxL cannot make an arbitrary chat-only service execute tools.

## Connect an external AI client

In **Connection → Connect another AI**, click **Enable connection** and **Copy
connection JSON**. Add that configuration to a local MCP client. It describes an
authenticated Streamable HTTP endpoint on `127.0.0.1`. It remains available while
MDLxL is open, and keeps its port and key across restarts when available. Disable
the connection to disconnect external clients; enabling it again issues a new key,
so previously copied configurations stop working. Idle client sessions expire after
an hour.

Clients with an `mcpServers` configuration can use the copied JSON directly.
Clients with other configuration formats need its URL and bearer token in their
equivalent fields. For example, Codex uses:

```toml
[mcp_servers.mdlxl]
url = "http://127.0.0.1:PORT/mcp"
bearer_token_env_var = "MDLXL_TOKEN"
```

Set that environment variable to the token from the copied configuration in the
client's environment. The connection JSON grants access to the open editor;
keep it private. A cloud-only client cannot directly reach a localhost endpoint.
Embedded chat works without enabling this external listener.

## Available editor tools

| Tool | Capability |
| --- | --- |
| `mdlxl_capabilities` | Search installed editing libraries by task; a search returns the matching functions with their arguments and descriptions, and a module request returns all of its functions the same way. |
| `mdlxl_plan` | Embedded chat only, when you ask for a plan: record the job's cause, reach, keep list, fixes and choice. Edits never wait for it. |
| `mdlxl_versions` | Keep versions of the model side by side: list, save, compare, and use one again as one Undo step. Scripts read them as `references["version:NAME"]`. |
| `mdlxl_review` | When you ask for a check: run task-specific assertions against `model` and original `before`, validate files, inspect actual images/animation samples and finish or request correction. |
| `mdlxl_context` | Live document, exact selection, animation context, references, diagnostics and enabled commands. |
| `mdlxl_read` | Read any model field, with typed arrays and explicit pagination. |
| `mdlxl_script` | General JavaScript using the complete model, references, captured selection and MDLxL's own modeling libraries. |
| `mdlxl_patch` | Precise JSON Pointer edits with typed values, validation and Undo. |
| `mdlxl_select` | Change real vertex, bone, geoset and exact transform-key selections. |
| `mdlxl_command` | Invoke existing editor commands using their normal behavior; mesh tools, selection and view commands also run on a model tab that is not showing. |
| `mdlxl_view` | Change workspace, camera preset, render mode, local/global animation, frame, playback and fit; for a tab that is not showing, the task's own view. |
| `mdlxl_sample` | Measure node world transforms and skinned vertex positions/bounds across up to 32 frames without moving the playhead. |
| `mdlxl_capture` | Inspect real viewport images, including up to 12 labeled camera/frame samples per call, drawn off-screen. A sample with `fit: selection` is a close-up of the marked vertices in that frame; `vertices` frames given vertices without changing the selection, `zoom` (1–8) zooms in, `wireframe` shows the mesh lines and `uv` draws the texture flat with the UV triangles over it. |
| `mdlxl_assets` | Search installed game/texture and personal part libraries, preview any texture (the model's own, by game path or from a search), load donor references without switching the working model. |
| `mdlxl_ui` | Inspect, set and click controls, capture the editor, or drag on a canvas/control using its actual mouse interaction. |
| `mdlxl_document` | Open/list models, export with the existing serializer and asset writer, validate MDX/MDL reopening, or apply an MDL/MDX file as one Undo step. |
| `mdlxl_help` | Read the installed documentation and discover the scripting API. |

Model scripts can edit geometry, UVs, skinning, bones, animation tracks, materials,
textures, emitters, cameras and the other native model sections. This is a general
modeling interface, not a fixed set of generated-model presets. Program controls
remain available for workflows with their own preview, project or dialog state.
Paint owns a separate working model: operate its controls, or leave Paint through
`mdlxl_view` to apply it through the ordinary editor before changing model data.
Pending UV or animation-text previews retain the editor's existing protections.
Normal Save includes pending previews; direct export targets the committed model.
Export writes to the path the AI names without a save dialog, but never replaces an
existing file silently: the AI must request `overwrite` and the user confirms the
replacement in a native dialog. Opening references and exporting do not change
Recent files or the model MDLxL reopens at startup.

## Scripting contract

Start with context. Keep its `target` for the operation; never replace a stale
target to force an edit onto a changed selection. Each embedded prompt already
contains this captured context: in full the first time in a conversation, then
the target and what changed. IDs are zero-based.

Scripts receive `model`, `selection`, `context`, `references`, `api`, `assets` and `log`.
They run on detached copies in a disposable sandboxed renderer. They cannot access
Node, the filesystem, network or the editor's DOM/desktop API. A script's return
value is reported to the AI; `model` changes commit only with `edit: true`.

The capability index covers mesh editing and density, procedural Forge shapes,
reusable parts, bones/binding/IK, keyframes/retiming/secondary motion, UVs,
materials, painting libraries, particles/ribbons/glow, normals and inspection.
It searches the installed public source modules, so functions outside the task
groups remain discoverable. This uses MDLxL's own functions and format support;
it does not claim to add Blender's feature set or an unconfigured external
text-to-3D/image-generation service.

For a multi-step edit, the AI can inspect an image and exact selected data, combine
geometry/UV/rig/material/animation operations in one script, then check numerical
samples, multiple rendered views and serialization before reporting the result.
The same contract is available to embedded providers and external MCP clients.

Reuse before creating. For textures, materials and geosets the AI uses what the
model already has first, then Blizzard's native game files: `mdlxl_assets`
searches the model (`source: "model"`), the installed texture library
(`"textures"`) and the game files (`"game"`). A native texture needs only its
game path in `model.Textures[].Image`; no bytes are pushed. The AI creates a new
texture, material or geoset only when the user's request explicitly asks for
something new; if nothing existing fits, it says what it checked and asks first.

When the user asked for a new texture, generate it with the existing
procedural image/painting libraries:
push `{name, bytes: Uint8Array}` to `assets` and reference that name in
`model.Textures`. Use a new relative `MDLxL_Forge/Name.tga`, `.blp` or `.dds`
path (the existing `MDLxL_Parts` and `MDLxL_Citadel` paths are also supported).
Textures are decoded before the model edit commits. Existing images cannot be
replaced in place; use a new name so one normal Undo restores the old material.
The editor retains generated bytes for Redo, recovery and ordinary asset export.
This supports up to 32 generated images totaling 64 MB per script.

Discover existing implementations before writing math:

```js
return api.modules;
// Then, in another read-only call:
return await api.describe('animation');
// The original, unminified implementation can be paged:
return await api.source('animation', 0, 16000);
```

An edit requires an Undo `label` and explicit JSON Pointer `scope`, such as
`["/Geosets/2/TVertices/0"]`. `protectedPaths` checks sections that must remain
identical. `animationRanges: [[start, end]]` preserves stored keys outside the
specified intervals, global tracks and shared interpolation metadata. Scripts
must preserve the model's typed arrays. Use canonical collections such as
`Bones` and `PivotPoints`; `Nodes` and each node's `PivotPoint` are aliases.

For duplicate mirroring, inspect `ai-mesh` and specify the intended axis and
plane from the model/view. The ordinary editor Mirror command reflects in place.

```js
const {mirrorSelection} = await api.module('ai-mesh');
const result = mirrorSelection(model, selection, {axis: 'y', plane: 0, weld: true});
for (const key of Object.keys(selection)) delete selection[key];
Object.assign(selection, result.selection);
return result.details;
```

Compatible seam welding preserves UV, normal and skinning discontinuities. A
mirrored part retains its original binding; remapping to counterpart bones is an
explicit rig edit. Only fully marked triangles are duplicated. Unmarked geometry
does not become part of the requested selection.

For vector animation sampling, supply a vector fallback (the animation API uses
a scalar fallback by default):

```js
const {sampleTrack} = await api.module('animation');
return sampleTrack(model.Bones[0].Translation, context.frame, {
  interval: Array.from(model.Sequences[context.sequence].Interval),
  fallback: [0, 0, 0]
});
```

Model validation and MDX/MDL reopening prove structural compatibility. Actual
viewport captures and sampled intermediate poses provide additional evidence;
Warcraft III gameplay acceptance still requires testing in Warcraft III.

## Ownership and verification

`src/ai-tools.js` owns the provider-neutral contract. `app/ai-editor.js` adapts it
to `App.edit`, selection and existing commands; its `env(target)` resolves the
task's own tab (the live editor when showing, else that tab's document with the
task's captured selection and view). `src/ai-tab.js` edits, undoes and selects in
a tab that is not showing; `app/AiOffscreenRender.jsx` draws pictures in a hidden
`GamePreview`. `electron/ai-service.cjs` owns
connections, credentials, chat persistence and IPC. Native provider transports
are in `electron/ai-providers.cjs`; external MCP is in `electron/ai-mcp.cjs`.
`ai-sandbox.html` is a separate Vite entry with its own restricted preload/CSP.
The main editor's CSP remains unchanged.

Focused checks: `node --test test/ai-*.test.js` (background work:
`test/ai-background.test.js`; in the packaged app, `test/ai-console.electron.cjs`
edits a second tab while the AI edits the first). The native interaction test is
`test/ai-editor.electron.cjs`; run it on a hidden Windows desktop with a disposable
profile. `MDLXL_AI_TEST_EXE` selects a packaged executable and `MDLXL_AI_TEST_OUT`
selects its report directory. It uses a local provider fixture, so it does not
authenticate to a paid account. Native provider account tests are separate from
model-editing verification.

For an opt-in real-provider acceptance check, use `test/ai-live.electron.cjs` on
the hidden desktop. Set `MDLXL_AI_LIVE_PROFILE` to the MDLxL profile whose owner
has signed in, plus the same packaged executable and report variables above.
`test/ai-live-tabs.electron.cjs` is the same kind of opt-in check for several
model tabs at once (15 small prompts on three generated models, jobs side by side);
give its profile its own sign-in rather than a copied one.
This makes real model requests against generated fixtures, checking selected
vertex edits, one Undo, mirror/weld, sparse animation keys, unchanged other data,
program help and MDX/MDL reopening. It preserves the signed-in profile and never
overwrites the owner's model files. Authentication must succeed before edits run.
