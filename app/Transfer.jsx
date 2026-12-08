import { useMousePressLost, useWindowHotkeys, useWindowKeyClaim } from './Hotkeys.jsx';
import { windowCommandActions } from '../src/commands.js';
import { partBones } from '../src/part-bones.js';
import React, { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ToolWindow from './ToolWindow.jsx';
import { RangeField, Section } from './Fields.jsx';
import GameLibraryRow from './GameLibraryRow.jsx';
import TransferTimeline from './TransferTimeline.jsx';
import LibraryPicker from './TransferLibraryPicker.jsx';
import TransferViewStrip from './TransferViewStrip.jsx';
import { FrontLegs, METHOD_PARTS, MethodRow, PartChip, methodOf } from './TransferMethods.jsx';
import { createFrameCoalescer } from './viewport-performance.js';
import { previewPlaybackStep } from './game-preview-capture.js';
import { scalePlaybackDelta } from '../src/playback-speed.js';
import { exposeTransferForTests } from './test-hook.js';
import { openDocument } from '../src/editor-document.js';
import { useEditorArea } from './editor-area.js';
import { modelFileTextures, previewModel } from './transfer-files.js';
import { translate } from '../src/localization.js';
import { readStored, writeStored } from '../src/local-store.js';
import { PresetNameRow, writePresetFile } from './PresetBar.jsx';
import { sanitizePresetName } from '../src/settings-presets.js';
import { suggestPoseRig } from '../src/pose-ik.js';
import { deleteSequence, standSequenceIndex } from '../src/sequence-editor.js';
import { allNodes } from '../src/animation.js';
import { applyTune, buildTune, tuneAim, tuneEndPoint, tuneInnerJoints } from '../src/anim-tune.js';
import { withTunePlates } from '../src/tune-plates.js';
import { SWING_DEFAULTS, canSwing, chainAbove, deepestBone, hasSwing, swingDots, swingBase, swingBaseModel, swingHolders, swingKeysPrint, swingMark, swingMarks } from '../src/tune-swing.js';
import { tuneFromRecipe, tuneWindowRecipe, tuneHasEdits, withTunePart, tuneBodyLane, tuneSequenceKeys, movedSequence, remapTunes, otherSideKey, mirrorTunePart, tuneSyncFollowers, withTuneSync } from '../src/tune-window.js';
import { transferForm } from '../src/anim-transfer.js';
import { applyTransfer, buildTransfer, clearTransferCache, defaultTransferPart, transferAim, transferEndPoint, transferFeatures, transferNodeTracks, transferPartLabel, transferPreviewModel, transferRestoreTracks } from '../src/anim-transfer.js';
import { transplantSkeleton } from '../src/skeleton-transplant.js';
import { AUTO_FIX_LABELS, defaultRepairKeys, LEG_TIMING, repairFlags, toggleRepair } from '../src/transplant-autofix.js';
import { createTransplantBuilder } from './transplant-builder.js';
import { TRANSFER_SECTIONS as SECTIONS, TRANSPLANT_SECTIONS, engineOptions, replaceModelContents, transplantOptions, transplantRepairOptions, transplantSequence } from '../src/transfer-window.js';
import { suggestEngineRegions } from '../src/transplant-engine2.js';
import { poseOf, withPose, sequenceIndexAfter, PART_WIDE, partsLostByReading, seatedMatch, chainedClip, clipOfPart, partClips, withClip, withoutClip, withPartWide, addAllPlan, chipOrder, parseSetup, recipeFromSetup, setupFromRecipe, clipBlocks, clipLanes, dropPoint, handlePart, jointPath, partHandle, partOfBones, pathMarker, rigFor, sourcePartKey, takenPoseConfig, takenSummary, wholeBodyParts, withNodeTracks } from '../src/transfer-window.js';
import './resource-editors.css';
import './texture-library.css';
import './transfer.css';

const GamePreview = lazy(() => import('./GamePreview.jsx'));


const HIGHLIGHT = '#ffe14d';
const noop = () => {};
const sequenceName = (model, index) => model?.Sequences?.[index]?.Name || `Animation ${index + 1}`;
// Model names are shown without their file extension ("grunt donor", not "grunt donor.mdx").
const plainName = name => String(name || '').replace(/\.(mdx|mdl|mdlxlpaint)$/i, '');
const firstAnimation = model => { const stand = standSequenceIndex(model); return stand >= 0 ? stand : model?.Sequences?.length ? 0 : -1; };

const RANGE_TIP = 'Keeps this part inside what this model\'s own animations do: no deeper bend, lean or crouch than it has anywhere else.';
const AVOID_TIP = 'Turns the shoulder so the arm does not pass through the chest, hips or head. An arm that holds a two-handed weapon with the other is left alone.';
const HAND_OVER = 150;
// Own features (round 8): the open model's loose joints, kept one by one.
const FEATURE_TIP = 'Keeps this feature moving the way it does in this model\'s own animation of the same kind.';
const FEATURE_BODY_TIP = 'It is part of the body: arms are kept out of it.';
// A model that is two creatures (a rider on a mount) is read one of three ways (round 7b).
const ACTORS = [
  ['both', 'Both', 'This model is two creatures. Both: the rider\'s upper body on the mount\'s legs.'],
  ['seated', 'Rider', 'The rider alone, hips and legs included. Taking it seats your unit like a rider.'],
  ['walker', 'Mount', 'The mount alone.'],
];
const OWN_RIDER_TIP = 'The rider alone, hips and legs included.';
// Transplant mode: the open model's mesh on the donor's skeleton with all the donor's animations.
const SOUNDS_TIP = 'The donor\'s sounds and footprints.';
const EFFECTS_TIP = 'The donor\'s particle effects, ribbons and lights.';
const KEEP_TIP = 'Keeps this piece on its own bone instead of the donor\'s.';

const removedSentence = keys => translate('Removed with this choice: {0}.').replace('{0}', () => keys.map(transferPartLabel).join(', '));

/** A switch shared by several parts (All taken parts): on when all are, a dash when they differ. */
function SharedCheck({ values, onChange, label, title, ...input }) {
  const ref = useRef(null), on = values.length > 0 && values.every(Boolean), mixed = !on && values.some(Boolean);
  useEffect(() => { if (ref.current) ref.current.indeterminate = mixed; }, [mixed]);
  return <label className="xf-check" title={title}><input ref={ref} type="checkbox" {...input} checked={on} aria-checked={mixed ? 'mixed' : on} onChange={event => onChange(event.target.checked)}/> {label}</label>;
}

// The selected part's sliders. `get`/`set` convert between the recipe and the slider;
// `reset` is the value a double-click puts back. Timing ones sit in the Timing fold.
const offsetField = (index, limb, trunk) => ({
  id: 'offset' + index, min: -90, max: 90, step: 1, unit: '°',
  label: kind => kind === 'trunk' ? trunk[0] : limb[0], tip: kind => kind === 'trunk' ? trunk[1] : limb[1],
  get: part => part.offset?.[index] ?? 0, set: (part, value) => ({ ...part, offset: [0, 1, 2].map(i => i === index ? value : part.offset?.[i] ?? 0) }), reset: () => 0,
});
/** Tune's Sync: plus follows the chest's beat, minus moves off it (src/anim-tune.js prepareSync). */
const SYNC_FIELD = { id: 'sync', label: () => 'Sync', min: -100, max: 100, step: 5, unit: '%', tip: () => "Plus swings this part between its own furthest poses in time with the chest's rise and fall; minus moves it off that beat, early or late. 0 leaves it as it is.", reset: () => 0 };
/** Tune's Swing (src/tune-swing.js): the whole-result slider and the sliders of a Ball or Chain bone. */
const SWING_FIELDS = {
  amount: { id: 'swing', label: () => 'Swing', min: 0, max: 200, step: 5, unit: '%', reset: () => SWING_DEFAULTS.amount * 100, tip: () => 'How much of the swing plays on every marked bone. 0% is the animation as it is, 100% the swing as set, over 100% stronger.' },
  weight: { id: 'weight', label: () => 'Weight', min: 1, max: 20, step: 0.5, unit: '', scale: 1, reset: () => SWING_DEFAULTS.ball.weight, tip: () => 'How heavy the ball is, counted in chain links. A heavier ball swings slower and further out, and its chain follows it.' },
  size: { id: 'size', label: () => 'Size', min: 25, max: 300, step: 5, unit: '%', scale: 100, reset: () => SWING_DEFAULTS.ball.size * 100, tip: () => "How big the ball is when it meets another ball. 100% is the ball's own size." },
  overlap: { id: 'overlap', label: () => 'Overlap', min: 0, max: 100, step: 1, unit: '%', scale: 100, reset: () => SWING_DEFAULTS.ball.overlap * 100, tip: () => 'How far the ball may sink into another ball before they push apart.' },
  bounce: { id: 'bounce', label: () => 'Bounce', min: 0, max: 100, step: 5, unit: '%', scale: 100, reset: () => SWING_DEFAULTS.ball.bounce * 100, tip: () => 'How big the clank is when balls meet: a small push apart. 0% only touches.' },
  slack: { id: 'slack', label: () => 'Slack', min: 0, max: 100, step: 5, unit: '%', scale: 100, reset: () => SWING_DEFAULTS.chain.slack * 100, tip: () => 'How loose this link is. 0% keeps its animated pose, 100% hangs by the weight below it and swings later and further.' },
};
const FIELDS = [
  { id: 'amount', label: () => 'Strength', min: 0, max: 150, step: 1, unit: '%', tip: () => 'How much of the taken movement plays. 100% is the donor\'s movement, 0% is this model\'s own.', get: part => part.amount * 100, set: (part, value) => ({ ...part, amount: value / 100 }), reset: d => d.amount * 100 },
  // Pose: `stance` on Head, Chest and Hips, `match` on limbs (poseKey); `kind` is the part's.
  { id: 'match', label: () => 'Pose', ends: ['Mine', 'Theirs'], min: 0, max: 100, step: 1, unit: '%', tip: kind => kind === 'trunk' ? 'Mine keeps this model\'s own stance and adds the movement. Theirs takes the donor\'s stance: the part stands as the donor\'s does.' : 'Mine keeps this model\'s own stance and adds the movement. Theirs points the part the way the donor\'s does.', get: (part, kind) => poseOf(part, kind) * 100, set: (part, value, kind) => withPose(part, kind, value / 100), reset: (d, kind) => poseOf(d, kind) * 100 },
  offsetField(0, ['Raise', 'Turns the part up or down.'], ['Lean', 'Leans the part forward or back.']),
  offsetField(1, ['Turn', 'Turns the part forward or back around the vertical.'], ['Tilt', 'Tilts the part to the side.']),
  offsetField(2, ['Roll', 'Turns the part around its own length.'], ['Turn', 'Turns the part left or right.']),
  { id: 'travel', label: () => 'Travel', min: 0, max: 200, step: 1, unit: '%', only: 'hips', tip: () => 'How far the body moves with the donor\'s hips. 100% follows the donor, scaled to this model\'s size.', get: part => part.travel * 100, set: (part, value) => ({ ...part, travel: value / 100 }), reset: d => d.travel * 100 },
  { id: 'start', timing: true, label: () => 'Delay', min: 0, max: 2000, step: 10, unit: ' ms', tip: () => 'How long after the start of the new animation the taken movement begins.', get: part => part.start, set: (part, value) => ({ ...part, start: value }), reset: d => d.start },
  { id: 'speed', timing: true, label: () => 'Speed', min: 25, max: 300, step: 5, unit: '%', tip: () => 'Plays the taken movement faster or slower.', get: part => part.speed * 100, set: (part, value) => ({ ...part, speed: value / 100 }), reset: d => d.speed * 100 },
  { id: 'blend', timing: true, label: () => 'Ease', min: 0, max: 500, step: 10, unit: ' ms', only: 'nonLooping', tip: () => 'Eases the taken movement in after it starts and out before it ends.', get: part => part.blend, set: (part, value) => ({ ...part, blend: value }), reset: d => d.blend },
];

/** The donor view and its playback strip: its own clock, Play/Pause and viewing Speed, so only it
 * redraws while it plays. The dropdown is the same choice as the Animations list. The selected
 * part's hand or foot path is drawn over it, with a dot at the donor's own moment. The camera turns
 * with the result view's: one shared camera (viewCamera). `notes` are drawn over the view. With `sync` (Tune) it has
 * no clock of its own: it shows the result view's moment (`sync.offset` ms into the animation,
 * looping when the donor animation is shorter), and its Play, seek and Speed drive both views. */
const DonorStage = memo(function DonorStage({ donor, sequence, onSequence, poseConfig, onPoseSelect, onPartBones, path, viewCamera, notes, frameKey = null, keepView = false, sync = null, selectTitle = 'The donor animation to look at and take from. The same choice as the Animations list.' }) {
  const interval = donor.model.Sequences?.[sequence]?.Interval;
  const [ownTime, setTime] = useState(interval?.[0] ?? 0), [ownPlaying, setPlaying] = useState(true), [ownSpeed, setSpeed] = useState(100);
  useEffect(() => { setTime(interval?.[0] ?? 0); }, [donor.model, sequence]);
  const length = interval ? interval[1] - interval[0] : 0;
  const time = sync && interval ? interval[0] + (length > 0 ? sync.offset % length : 0) : ownTime;
  const playing = sync ? sync.playing : ownPlaying, speed = sync ? sync.speed : ownSpeed;
  const clock = sync ? { time, playing: false, syncPlayback: true, playbackRunning: playing } : { time, onTimeChange: setTime, playing, playbackSpeed: speed };
  const overlay = useMemo(() => path?.points.length > 1 ? [{ points: path.points, motion: true, width: 3, alpha: .95, marker: pathMarker(path.frames, time) }] : undefined, [path, time]);
  const view = useRef(null), onViewReady = useCallback(api => { view.current = api; }, []);
  // Another form of the same donor (the crow of a druid) is a new body to look at: it is framed like a new model.
  const previewKey = useRef(donor.id);
  if (!keepView) previewKey.current = donor.id;
  const framedKey = useRef(frameKey), wasTuning = useRef(keepView);
  useEffect(() => {
    const changed = framedKey.current !== frameKey;
    if (changed && !keepView && !wasTuning.current) view.current?.resetView();
    framedKey.current = frameKey; wasTuning.current = keepView;
  }, [frameKey,keepView]);
  const options = useMemo(() => (donor.model.Sequences || []).map((s, i) => ({ value: String(i), label: sequenceName(donor.model, i), own: true })), [donor.model]);
  return <>
    <div className="xf-preview">
      <Suspense fallback={<span className="xf-note">Loading preview…</span>}>
        <GamePreview key={previewKey.current} presentation="preview" resetViewButton={false} interactivePreview fitModel fitSequenceExtent fitBox showGrid={false} showAxes={false} preserveCameraView model={donor.model} revision={donor.revision} textureAssets={donor.assets} sequenceIndex={sequence} {...clock} compareCamera={viewCamera}
          cleanAnimationPreview emptyDragRotates transformMode="select" poseConfig={poseConfig} poseDocumentModel={donor.model} onPoseSelect={onPoseSelect} onPartBones={onPartBones} onPoseCommit={noop} onCaptureReady={onViewReady} overlayPaths={overlay}/>
      </Suspense>
      {notes}
    </div>
    <TransferViewStrip name="Donor view" playing={playing} onPlay={sync ? sync.onPlay : () => setPlaying(v => !v)} donor onReset={() => view.current?.resetView()} playTitle={sync ? 'Play or pause both views.' : 'Play or pause the donor view.'}
      interval={interval} time={time} onSeek={sync ? value => sync.onSeek(value - interval[0]) : value => { setPlaying(false); setTime(value); }} speed={speed} onSpeed={sync ? sync.onSpeed : setSpeed}
      value={String(sequence)} options={options} onChange={value => onSequence(Number(value))} selectTitle={selectTitle}/>
  </>;
});

/** A slider in the shared look; double-click puts its default back. */
function PartSlider({ field, kind, value, mixed, onDraft, onCommit, onReset }) {
  const tip = field.tip(kind);
  return <div className="xf-slider" onDoubleClick={onReset} title={tip}>
    <RangeField label={field.label(kind)} title={tip} inputProps={{ title: tip, 'data-field': field.id }} min={field.min} max={field.max} step={field.step} ends={field.ends}
      output={shown => mixed && shown === value ? '–' : `${field.step < 1 ? Math.round(shown * 10) / 10 : Math.round(shown)}${field.unit}`} value={value} onDraft={onDraft} onCommit={onCommit}/>
  </div>;
}

/** Transfer: give the open model movement from another model (or another of its own
 * animations), body part by body part. Contract: docs/agent-tasks/transfer-xl.md (Round 2). */
export default function Transfer({ doc, edit, textureAssets, teamColor, modelPath, otherModels = [], onClose }) {
  const model = doc.model, sequences = model.Sequences || [];
  const dialog = useRef(null);
  // The window opens over the whole editor area (like the UV Wrapper): under the toolbars, across
  // the viewport and the sidebar. It follows that area's size; moving or resizing it by hand wins.
  useEditorArea(dialog);

  // The recipe is the whole editable state; every change rebuilds from it (src/anim-transfer.js).
  const initialBase = firstAnimation(model);
  const [mode, setMode] = useState('transplant'), transplanting = mode === 'transplant', tuning = mode === 'tune';
  const [retarget, setRetarget] = useState(() => ({ base: { sequence: initialBase }, length: null, sources: {}, parts: {} }));
  const [target, setTarget] = useState(null), [tunes, setTunes] = useState({});
  // Handles on this model's view: off leaves only the animation to look at. Double-clicking a part of the model
  // (on or off) selects it; while off, it shows that one part's handle (peek).
  const [handlesShown, setHandlesShown] = useState(true), [peek, setPeek] = useState(null);
  const shownHandle = key => handlesShown || key === peek;
  const sequence = sequences[target] ? target : Math.max(0, initialBase);
  // Swing marks carry to the next animation chosen in Tune. Save bakes the swing into the marked bones'
  // keys and keeps the marks shown; swingBases holds those bones' keys from before the first Save
  // (src/tune-swing.js swingBase), so changing the marks later swings the animation as it was made,
  // never the saved swing a second time. savedSwing: the tune each Save left and its keys, so Save and
  // the close warning know nothing new is waiting.
  const [swingCarry, setSwingCarry] = useState(null), [swingBases, setSwingBases] = useState({}), savedSwing = useRef({});
  const ownTune = useMemo(() => tunes[sequence] || { sequence, actor: 'both', parts: {}, sources: {}, ...(swingCarry && !swingBases[sequence] ? { swing: swingCarry } : {}) }, [tunes, sequence, swingCarry, swingBases]);
  const recipe = useMemo(() => tuning && sequences[sequence] ? tuneWindowRecipe(model, ownTune) : retarget,
    [tuning, model, ownTune, retarget, doc.revision]);
  const [draft, setDraft] = useState(null);
  const recipeRef = useRef(recipe); recipeRef.current = recipe;
  const history = useRef({ undo: [], redo: [] }), tuneHistory = useRef({});
  const stack = () => tuning ? (tuneHistory.current[sequence] ||= { undo: [], redo: [] }) : history.current;
  const [saved, setSaved] = useState(null), lastAdded = useRef(null);
  const setRecipe = next => {
    if (tuning) { setSaved(null); setTunes(old => ({ ...old, [sequence]: tuneFromRecipe(next) })); }
    else setRetarget(next);
  };
  // Unsaved tunes belong to an animation, not to a place in the list. Add all and Transplant delete,
  // replace or add animations, so the others move: on such a change each tune follows its animation
  // (same name and interval, found once), and one whose animation is gone is dropped. Their window
  // histories hold old places, so they are cleared.
  const sequenceKeys = useRef(null);
  useEffect(() => {
    const keys = tuneSequenceKeys(sequences), old = sequenceKeys.current;
    sequenceKeys.current = keys;
    if (!old || (old.length === keys.length && old.every((key, i) => key === keys[i]))) return;
    const moved = index => movedSequence(old, keys, index);
    setTunes(previous => remapTunes(previous, old, keys));
    setSwingBases(previous => Object.fromEntries(Object.entries(previous).map(([index, base]) => [moved(Number(index)), base]).filter(([index]) => index != null)));
    savedSwing.current = {};
    tuneHistory.current = {};
    setTarget(current => current == null ? current : moved(current));
    setSaved(null);
  }, [doc.revision, sequences.length]);
  const change = next => {
    if (next === recipeRef.current) return;
    const h = stack();
    h.undo.push(recipeRef.current);
    if (h.undo.length > 200) h.undo.shift();
    h.redo = [];
    recipeRef.current = next;
    setRecipe(next);
  };
  const stepHistory = redo => {
    const h = stack(), from = redo ? h.redo : h.undo, to = redo ? h.undo : h.redo;
    if (!from.length) return;
    to.push(recipeRef.current); const previous = from.pop(); recipeRef.current = previous; setRecipe(previous); setDraft(null); setWholeReason('');
  };
  // A base animation removed by an Undo in the editor falls back to the first one.
  useEffect(() => { if (!sequences[recipe.base.sequence] && sequences.length) change({ ...recipe, base: { ...recipe.base, sequence: initialBase } }); }, [doc.revision]);
  const effective = draft || recipe;
  const activeTune = useMemo(() => tuning && effective.tune ? tuneFromRecipe(effective) : null, [tuning, effective]);
  // Every taken part builds with its method: its own, else the suggestion for its region (Retarget; see rtSuggestion).
  const methodDefaults = useRef(() => null);
  const withMethods = value => value && { ...value, parts: Object.fromEntries(Object.entries(value.parts || {}).map(([key, part]) => [key, part?.method ? part : { ...part, method: methodDefaults.current(key) || 'A' }])) };

  // The open model's rig as its body animation moves it. An edit (Add animation, Undo) starts afresh.
  // In Tune the parts include the plates (src/tune-plates.js); Retarget and Transplant never see them.
  const rigB = useMemo(() => { clearTransferCache(model); const rig = rigFor(model, recipe.base.sequence, recipe.base.actor); return tuning ? withTunePlates(model, rig) : rig; }, [model, doc.revision, recipe.base.sequence, recipe.base.actor, tuning]);
  const partLabel = key => rigB.parts[key]?.kind === 'plate' ? rigB.parts[key].name : transferPartLabel(key);
  const poseB = useMemo(() => { try { return rigB.ok ? suggestPoseRig(model, rigB.reference.frame, Math.max(0, rigB.reference.sequence)) : null; } catch { return null; } }, [rigB]);

  // Donors loaded in this window. Never tabs, never changed. 'self' is the open model.
  const [donors, setDonors] = useState([]), [donorId, setDonorId] = useState(null), [donorSeqs, setDonorSeqs] = useState({});
  const [loading, setLoading] = useState(''), [message, setMessage] = useState(''), [picker, setPicker] = useState(false);
  // Transplant (the model onto the donor's skeleton, the default: owner, build 23) or Retarget (parts into a new animation).
  const releases = useRef([]);
  useEffect(() => () => { for (const release of releases.current) release(); }, []);
  const donor = useMemo(() => { const d = donors.find(item => item.id === donorId); return d?.id === 'self' ? { ...d, model, assets: textureAssets, revision: doc.revision } : d; }, [donors, donorId, model, textureAssets, doc.revision]);
  const modelOf = id => id === 'self' ? model : donors.find(d => d.id === id)?.model;
  const nameOf = id => id === 'self' ? 'This model' : plainName(donors.find(d => d.id === id)?.name);
  const sources = useMemo(() => new Map(donors.filter(d => d.id !== 'self').map(d => [d.id, d.model])), [donors]);
  const donorSeq = donor ? donorSeqs[donor.id] ?? firstAnimation(donor.model) : -1;
  // Each donor's reading (Both, Rider, Mount) lives in the recipe: sources[id].actor.
  const actorOf = id => recipe.sources?.[id]?.actor || 'both';
  const donorActor = donor ? actorOf(donor.id) : 'both';
  const rigA = useMemo(() => donor ? rigFor(donor.model, donorSeq, donorActor) : null, [donor?.model, donor?.revision, donorSeq, donorActor]);
  const poseA = useMemo(() => { try { return rigA?.ok ? suggestPoseRig(donor.model, rigA.reference.frame, Math.max(0, rigA.reference.sequence)) : null; } catch { return null; } }, [rigA]);
  const addDonor = (record, sequence) => {
    setDonors(list => [...list.filter(d => d.id !== record.id), record]);
    setDonorSeqs(old => ({ ...old, [record.id]: old[record.id] ?? sequence ?? firstAnimation(record.id === 'self' ? model : record.model) }));
    setDonorId(record.id); setMessage('');
  };
  const chooseSelf = () => donors.some(d => d.id === 'self') ? setDonorId('self') : addDonor({ id: 'self', name: 'This model' });
  const chooseTab = session => {
    const id = 'tab:' + session.id;
    if (donors.some(d => d.id === id)) { setDonorId(id); return; }
    // A snapshot, so the donor stays as it was when it was chosen.
    let copy; try { copy = structuredClone(session.doc.model); } catch { copy = session.doc.model; }
    addDonor({ id, name: session.doc.name, model: copy, assets: session.assets, revision: 0 });
  };
  const loaded = async (id, name, bytes, textures) => {
    const preview = await previewModel(name, bytes, textures);
    releases.current.push(preview.release);
    const record = { id, name, model: preview.model, assets: preview.assets, revision: 0, path: id.slice(id.indexOf(':') + 1) };
    addDonor(record);
    return record;
  };
  const openFile = async () => {
    if (!window.desktop?.openTransferModel) { setMessage('Opening a file needs the desktop app.'); return; }
    try {
      const record = await window.desktop.openTransferModel();
      if (!record) return;
      setLoading(record.name);
      await loaded('file:' + (record.path || record.name), record.name, record.bytes, await modelFileTextures(record));
    } catch (error) { setMessage(error.message); }
    finally { setLoading(''); }
  };
  const pickLibrary = async ({ name, path, bytes, textures }) => {
    setLoading(name);
    try { await loaded('lib:' + (path || name), name, bytes, textures || []); }
    catch (error) { setMessage(error.message); }
    finally { setLoading(''); }
  };

  const taken = Object.keys(effective.parts).filter(key => rigB.parts[key]);
  const [selected, setSelected] = useState(null), [clipAt, setClipAt] = useState(0);
  const select = (key, index = 0) => { setSelected(key); setClipAt(index); };
  const [tpSettings, setTpSettings] = useState({ sounds: true, effects: false, keep: [] });
  const mirrorOf = id => {
    const own = recipe.sources?.[id]?.mirror;
    if (own != null) return own;
    const rig = modelOf(id) && rigFor(modelOf(id), id === donor?.id ? donorSeq : undefined, actorOf(id));
    return id !== 'self' && !!rig?.weaponSide && !!rigB.weaponSide && rig.weaponSide !== rigB.weaponSide;
  };
  const donorMirror = donor ? mirrorOf(donor.id) : false;
  const feedsFrom = (key, flip = !!recipe.parts[key]?.flip) => sourcePartKey(key, donorMirror, flip);
  const donorLacks = key => !rigA?.parts?.[feedsFrom(key)];
  const clipNonLooping = part => !!modelOf(part.source)?.Sequences?.[part.sequence]?.NonLooping && part.loop !== true;
  const clipName = part => `${nameOf(part.source)} - ${sequenceName(modelOf(part.source), part.sequence)}`;
  const shareClip = (parts, part) => Object.values(parts).filter(other => other.source === part.source && other.sequence === part.sequence).length > 1;

  // A newly taken Retarget part starts at Pose 50%, halfway between Mine and Theirs (owner 27 Nov); Reset goes back there.
  const newPart = (key, whole) => withPose(defaultTransferPart(rigB, key, whole), rigB.parts[key]?.kind, 0.5);
  const sameClip = tuning && donor?.id === 'self' && donorSeq === sequence;
  const take = key => {
    if (sameClip) { select(key); return; }
    if (!donor || donorLacks(key) || donorSeq < 0) return;
    const old = recipe.parts[key];
    const seat = seatedMatch(donorActor, key), match = seat != null ? { match: seat } : {};
    change({ ...recipe, parts: { ...recipe.parts, [key]: old ? { ...old, source: donor.id, sequence: donorSeq, clip: old.source === donor.id && old.sequence === donorSeq ? old.clip ?? null : null, ...match } : { ...newPart(key, false), source: donor.id, sequence: donorSeq, ...match } } });
    select(key);
  };
  const remove = keys => { const parts = { ...recipe.parts }; for (const key of keys) delete parts[key]; change({ ...recipe, parts }); };
  const whole = useMemo(() => rigA?.ok ? wholeBodyParts(rigB, rigA) : { parts: [], reason: '' }, [rigB, rigA, donorMirror]);
  const [wholeReason, setWholeReason] = useState('');
  const takeWhole = () => {
    if (!donor || donorSeq < 0 || !whole.parts.length) return;
    const parts = { ...recipe.parts };
    for (const key of whole.parts) { const seat = seatedMatch(donorActor, key); parts[key] = { ...newPart(key, true), source: donor.id, sequence: donorSeq, ...(seat != null ? { match: seat } : {}) }; }
    change({ ...recipe, parts }); setWholeReason(whole.reason || ''); select('all');
  };
  const clearAll = () => { remove(Object.keys(recipe.parts)); setWholeReason(''); };
  const toggleMirror = () => { if (donor) change({ ...recipe, sources: { ...recipe.sources, [donor.id]: { ...recipe.sources?.[donor.id], mirror: !(transplanting ? shownMirror : donorMirror) } } }); };
  // Both, Rider or Mount for the donor: one Undo step; taken parts the new reading reads from other
  // joints (or lacks) are removed and named.
  const chooseActor = actor => {
    if (!donor || actor === donorActor) return;
    const next = rigFor(donor.model, donorSeq, actor), mine = Object.fromEntries(Object.entries(recipe.parts).filter(([, part]) => part.source === donor.id));
    const lost = partsLostByReading(mine, rigA, next, (key, part) => sourcePartKey(key, donorMirror, !!part.flip)), parts = { ...recipe.parts };
    for (const key of lost) delete parts[key];
    change({ ...recipe, sources: { ...recipe.sources, [donor.id]: { ...recipe.sources?.[donor.id], actor } }, parts });
    setWholeReason(lost.length ? removedSentence(lost) : '');
  };
  // The same for the open model (base.actor): the parts list shows that reading's parts.
  const chooseBaseActor = actor => {
    if (actor === (recipe.base.actor || 'both')) return;
    const lost = partsLostByReading(recipe.parts, rigB, rigFor(model, recipe.base.sequence, actor)), parts = { ...recipe.parts };
    for (const key of lost) delete parts[key];
    change({ ...recipe, base: { ...recipe.base, actor }, parts });
    setWholeReason(lost.length ? removedSentence(lost) : '');
  };
  const setPart = (key, values) => { if (recipe.parts[key]) change({ ...recipe, parts: { ...recipe.parts, [key]: Object.keys(values).every(name => PART_WIDE.includes(name)) ? withPartWide(recipe.parts[key], values) : { ...recipe.parts[key], ...values } } }); };
  const setParts = (keys, values) => { const parts = { ...recipe.parts }; for (const key of keys) if (parts[key]) parts[key] = withPartWide(parts[key], values); change({ ...recipe, parts }); };
  // Add after: the donor view's animation after what is taken, for the selected part (or every taken
  // part), starting a hand-over before the result ends.
  const addAfter = () => {
    if (!canAddAfter) return;
    const keys = afterKeys, start = Math.max(0, built.length - HAND_OVER), parts = { ...recipe.parts };
    for (const key of keys) { const part = parts[key], seat = seatedMatch(donorActor, key); parts[key] = { ...part, next: [...(part.next || []), { ...chainedClip(part, newPart(key, false), donor.id, donorSeq, start, HAND_OVER), ...(seat != null ? { match: seat } : {}) }] }; }
    change({ ...recipe, parts });
    select(keys.length > 1 ? 'all' : keys[0], partClips(parts[keys[0]]).length - 1);
  };
  const setBase = sequence => change({ ...recipe, base: { ...recipe.base, sequence } });

  // The donor's forms (a druid and its crow): each with its animations; shown as buttons when there are two or more.
  const donorForms = useMemo(() => {
    if (!donor?.model) return [];
    const forms = new Map();
    (donor.model.Sequences || []).forEach((_, index) => { try { const form = transferForm(donor.model, index); if (form.key != null && form.sequences.includes(index) && !forms.has(form.key)) forms.set(form.key, form); } catch { /* unreadable: no form */ } });
    const tagged = form => /alternate/i.test(donor.model.Sequences[form.stand]?.Name || '');
    const list = [...forms.values()].sort((x, y) => Number(tagged(x)) - Number(tagged(y)));
    const named = list.length === 2 && tagged(list[0]) !== tagged(list[1]);
    return list.length > 1 ? list.map((form, i) => ({ ...form, label: named ? (tagged(form) ? 'Alternate' : 'Normal') : null, number: i + 1 })) : [];
  }, [donor?.model, donor?.revision]);
  const shownForm = donorForms.find(form => form.sequences.includes(donorSeq)) ?? null;
  const rtSuggestion = useMemo(() => { if (transplanting || !donor || !rigA?.ok || !rigB.ok) return null; try { return suggestEngineRegions(model, rigB, donor.model, rigA); } catch { return null; } }, [transplanting, rigA, rigB]);
  const regionOfKey = key => /^(arm|wing)L/.test(key) ? 'armL' : /^(arm|wing)R/.test(key) ? 'armR' : /^legL/.test(key) ? 'legL' : /^legR/.test(key) ? 'legR' : null;
  methodDefaults.current = key => rtSuggestion?.suggested?.[regionOfKey(key)] === 2 ? 'B' : 'A';
  // Built motion. Slider drags change `draft` at most once per display frame.
  const swingBaseNow = tuning ? swingBases[sequence] : null;
  const tuneModel = useMemo(() => swingBaseModel(model, swingBaseNow), [model, swingBaseNow, doc.revision]);
  const outcome = useMemo(() => {
    if (!rigB.ok) return { error: '' };
    try { return { built: activeTune ? buildTune(tuneModel, sequence, tuneFromRecipe(withMethods(effective)), { sources, keep: swingBaseNow ? [...swingBaseNow.keys()] : null }) : buildTransfer(model, sources, withMethods(effective)) }; } catch (error) { return { error: error.message }; }
  }, [model, tuneModel, rigB, sources, effective, rtSuggestion]);
  const built = outcome.built;

  // The result view plays a private copy. It is rebuilt only when the body animation or
  // the result's length changes, and never during a drag; otherwise node tracks are swapped.
  const shape = tuning && built ? 'tune|' + doc.revision + '|' + sequence : built ? `${doc.revision}|${effective.base.sequence}|${built.length}|${built.nonLooping}|${built.baseClock.rate}` : null;
  // touched: nodes whose tracks were swapped since the copy was made; swapped: the renderer differs from the copy.
  const [preview, setPreview] = useState(null), touched = useRef(new Set()), swapped = useRef(false);
  useEffect(() => {
    if (!built || draft || preview?.shape === shape) return;
    if (tuning) {
      const [start, end] = model.Sequences[sequence].Interval;
      touched.current = new Set(); swapped.current = false;
      setPreview({ model, sequenceIndex: sequence, start, end, shape, built });
      return;
    }
    const made = transferPreviewModel(model, built, effective);
    // The copy skips extents; framing uses the body animation's own box (the camera is framed once, on opening).
    const own = made.model.Sequences[made.sequenceIndex], base = model.Sequences[effective.base.sequence];
    if (base?.MinimumExtent && base?.MaximumExtent) { own.MinimumExtent = Float32Array.from(base.MinimumExtent); own.MaximumExtent = Float32Array.from(base.MaximumExtent); }
    touched.current = new Set(built.driven); swapped.current = false;
    setPreview({ ...made, shape, built, start: made.model.Sequences[made.sequenceIndex].Interval[0], end: made.model.Sequences[made.sequenceIndex].Interval[1] });
  }, [shape, draft, built]);
  const liveTracks = useMemo(() => {
    if (!preview || !built) return [];
    if (tuning) {
      if (preview.shape !== shape) return [];
      const replacements = transferNodeTracks(model, sequence, built);
      const current = new Set(replacements.map(item => item.id + '/' + item.property));
      const nodes = new Map(allNodes(model).map(n => [n.ObjectId,n]));
      for (const key of touched.current) {
        if (typeof key !== 'string' || current.has(key)) continue;
        const [id,property] = key.split('/');
        replacements.push({ id: Number(id), property, track: nodes.get(Number(id))?.[property] });
      }
      touched.current = current;
      return replacements;
    }
    if (String(preview.shape).startsWith('tune|')) return []; // Tune's preview until Retarget's own copy is made
    if (built === preview.built && !swapped.current) return [];
    swapped.current = true;
    const ids = built.driven;
    for (const id of ids) touched.current.add(id);
    const back = [...touched.current].filter(id => !ids.includes(id));
    return [...(ids.length ? transferNodeTracks(preview.model, preview.sequenceIndex, built) : []), ...(back.length ? transferRestoreTracks(model, preview.start, built, back) : [])];
  }, [preview, built, model, tuning, shape]);

  // Playback: one clock for the result; the donor plays its own animation and pauses with it.
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(true), [resultSpeed, setResultSpeed] = useState(100);
  // viewSeq: null shows the new animation; an index shows one of the model's own animations (only to
  // look at: it never changes the Body animation or the recipe). Any recipe change, slider drag or use
  // of the timeline brings the view back to the new animation.
  const [viewSeq, setViewSeq] = useState(null);
  const showNew = () => { if (viewSeq == null) return; setViewSeq(null); if (preview) setTime(preview.start); };
  const sourceByMode = useRef({});
  const carryCamera = useRef(false);
  const resultHandoff = useMemo(() => {
    let saved;
    return {get current() { return carryCamera.current ? saved : null; }, set current(value) { saved = value; }};
  },[]);
  const activateMode = next => {
    if (mode === next) return;
    carryCamera.current = tuning || next === 'tune';
    if ((next === 'tune') !== tuning) {
      endDrag(); setRtChip(null); setHoverFeature(null); setWholeReason('');
      sourceByMode.current[tuning ? 'tune' : 'other'] = { donorId, donorSeqs, selected, viewSeq };
      const previous = sourceByMode.current[next === 'tune' ? 'tune' : 'other'];
      const first = target != null && sequences[target] ? target : sequences[lastAdded.current] ? lastAdded.current : viewSeq ?? 0;
      if (next === 'tune') {
        setTarget(first);
        if (!donors.some(d => d.id === 'self')) setDonors(list => [...list, { id:'self', name:'This model' }]);
        setDonorId(previous?.donorId ?? 'self'); setDonorSeqs(previous?.donorSeqs ?? { self: first });
      } else {
        setDonorId(previous?.donorId ?? null); setDonorSeqs(previous?.donorSeqs || {});
      }
      select(previous?.selected ?? null);
      setViewSeq(next === 'tune' ? null : previous?.viewSeq ?? null);
    }
    setMode(next);
  };
  const chooseTuneSequence = index => {
    endDrag(); setTarget(index); setTime(sequences[index].Interval[0]); setSaved(null);
    if (donorId === 'self') setDonorSeqs(old => ({ ...old, self:index }));
  };
  const showOwn = index => { if (!preview?.model.Sequences[index]) return; setViewSeq(index); setTime(preview.model.Sequences[index].Interval[0]); };
  useEffect(() => { showNew(); }, [recipe]);
  useEffect(() => { if (draft) showNew(); }, [draft]);
  useEffect(() => { if (preview && (time < preview.start || time > preview.end)) setTime(preview.start); }, [preview]);
  const sliderValue = useRef(null), slider = useRef(null);
  slider.current ||= createFrameCoalescer(() => { if (sliderValue.current) setDraft(sliderValue.current); });
  useEffect(() => () => { slider.current.cancel(); }, []);

  // Setups (N9): the recipe with sources by file or game path and animations by name. Saved setups
  // live in this window's store; Save to file writes one to share. Loading reopens the donors.
  const SETUPS = 'mdlxl.transfer.setups';
  const [setups, setSetups] = useState(() => { const list = readStored(SETUPS, []); return Array.isArray(list) ? list : []; });
  const [naming, setNaming] = useState(false), [setupName, setSetupName] = useState(''), [loadMenu, setLoadMenu] = useState(false), [setupStatus, setSetupStatus] = useState('');
  const describeSource = id => {
    if (id === 'self') return { kind: 'self', name: 'This model', model };
    const d = donors.find(item => item.id === id);
    if (!d) return null;
    return { kind: id.startsWith('lib:') ? 'library' : id.startsWith('file:') ? 'file' : 'tab', path: d.path || null, name: d.name, model: d.model };
  };
  const currentSetup = name => setupFromRecipe(recipeRef.current, model, describeSource, name, features);
  const saveSetup = () => {
    const name = sanitizePresetName(setupName);
    if (!name) return;
    const list = [...setups.filter(item => item.name !== name), currentSetup(name)];
    setSetups(list); writeStored(SETUPS, list); setNaming(false); setSetupStatus(`${name} saved.`);
  };
  const saveSetupFile = async () => {
    const name = sanitizePresetName(setupName) || 'Transfer setup';
    try { if (await writePresetFile(name, JSON.stringify(currentSetup(name), null, 1), translate('Save setup'))) { setNaming(false); setSetupStatus(`${name} saved to file.`); } } catch (error) { setSetupStatus(error.message); }
  };
  // One donor of a setup: already loaded, else reopened by its path, else asked for once.
  const reopen = async (source, asked) => {
    if (source.kind === 'self') return { id: 'self', model };
    const id = (source.kind === 'library' ? 'lib:' : 'file:') + source.path, known = donors.find(d => d.id === id);
    if (known) return known;
    try {
      if (source.kind === 'library' && window.desktop?.gameFilesFindPath) {
        const summary = await window.desktop.gameFilesSummary(), entry = await window.desktop.gameFilesFindPath({ path: source.path, variant: 'all' });
        if (entry) {
          const read = await window.desktop.gameFilesRead({ id: entry.id, signature: summary.signature }), names = (openDocument(read.bytes, entry.name).model?.Textures || []).map(t => t.Image).filter(Boolean);
          const textures = names.length ? (await window.desktop.gameFilesResolve({ id: entry.id, signature: summary.signature, names })).found : [];
          return await loaded(id, entry.name, read.bytes, textures);
        }
      } else if (source.kind === 'file' && window.desktop?.readTransferModel) {
        const record = await window.desktop.readTransferModel(source.path);
        return await loaded(id, record.name, record.bytes, await modelFileTextures(record));
      }
    } catch { /* asked for below */ }
    if (asked.has(source.name) || !window.desktop?.openTransferModel) return null;
    asked.add(source.name);
    setSetupStatus(`Find ${source.name}`);
    const record = await window.desktop.openTransferModel();
    if (!record) return null;
    return loaded('file:' + (record.path || record.name), record.name, record.bytes, await modelFileTextures(record));
  };
  const applySetup = async setup => {
    setLoadMenu(false); setSetupStatus('Loading model…');
    try {
      const opened = {}, asked = new Set();
      for (const [key, source] of Object.entries(setup.sources || {})) opened[key] = await reopen(source, asked);
      const { recipe: next, left } = recipeFromSetup(setup, model, rigB, opened, recipeRef.current.base.sequence, features);
      change(next); select(Object.keys(next.parts).length ? 'all' : null);
      const first = Object.values(next.parts)[0];
      if (first) { setDonorId(first.source); setDonorSeqs(old => ({ ...old, [first.source]: first.sequence })); if (first.source === 'self' && !donors.some(d => d.id === 'self')) setDonors(list => [...list.filter(d => d.id !== 'self'), { id: 'self', name: 'This model' }]); }
      const words = left.map(code => { const kind = code.slice(0, code.indexOf(':')), value = code.slice(code.indexOf(':') + 1); return kind === 'part' ? transferPartLabel(value) : kind === 'source' ? setup.sources?.[value]?.name || value : value; });
      setSetupStatus(left.length ? `${setup.name || 'Setup'} loaded. Left out: ${words.join(', ')}` : `${setup.name || 'Setup'} loaded.`);
    } catch (error) { setSetupStatus(error.message); }
  };
  const loadSetupFile = async () => {
    if (!window.desktop?.openPresetFile) { setSetupStatus('Opening a file needs the desktop app.'); return; }
    try { const picked = await window.desktop.openPresetFile({ title: translate('Load setup') }); if (picked) await applySetup(parseSetup(picked.text)); } catch (error) { setSetupStatus(error.message); }
  };
  const deleteSetup = name => { const list = setups.filter(item => item.name !== name); setSetups(list); writeStored(SETUPS, list); };

  // Selection, the handles and the path the selected limb's hand or foot draws.
  // 'all' edits every taken part at once (Strength, Pose, Timing, Travel, Keep foot on the ground).
  const allMode = !tuning && selected === 'all' && taken.length > 0;
  // Swing: 'swing' is the Swing row (the whole-result slider); 'swing:<id>' a bone picked on the model.
  const swingId = tuning && /^swing:\d+$/.test(selected || '') ? Number(selected.slice(6)) : null;
  const swingOn = tuning && (selected === 'swing' || swingId != null);
  const selectedPart = selected && selected !== 'all' && !swingOn ? rigB.parts[selected] : null, selectedTaken = selectedPart && effective.parts[selected] ? effective.parts[selected] : null;
  const selectedFrom = selectedTaken && selectedTaken.source === donor?.id ? feedsFrom(selected) : null;
  // at: which clip of the selected part(s) the sliders edit (0 = the first; chained clips after it).
  const clipCount = key => partClips(effective.parts[key]).length;
  const at = clipAt > 0 && (allMode ? taken.some(key => clipCount(key) > clipAt) : !!selectedTaken && clipCount(selected) > clipAt) ? clipAt : 0;
  const selectedClip = selectedTaken ? clipOfPart(selectedTaken, at) : null;
  const afterKeys = !donor || donorSeq < 0 || !rigA?.ok ? [] : (selectedTaken ? [selected] : taken).filter(key => !donorLacks(key));
  const canAddAfter = !!built && taken.length > 0 && afterKeys.length > 0;
  // The result view has handles for taken parts only; the parts list selects the others.
  // Own features of the open model (its body animation and reading), on parts it has. Hovering or
  // focusing a row lights the feature's joints up on the result, like the selected part's joints.
  const features = useMemo(() => { try { return transferFeatures(model, { sequence: recipe.base.sequence, actor: recipe.base.actor }).filter(feature => rigB.parts[feature.part]); } catch { return []; } }, [model, doc.revision, recipe.base.sequence, recipe.base.actor, rigB]);
  const [hoverFeature, setHoverFeature] = useState(null);
  const hoverJoints = useMemo(() => {
    const feature = features.find(item => item.id === hoverFeature);
    if (!feature) return null;
    const nodes = [...(model.Bones || []), ...(model.Helpers || [])];
    return feature.joints.map(name => nodes.find(node => node.Name === name)?.ObjectId).filter(id => id != null);
  }, [features, hoverFeature, model]);
  // Own features is a fold like Timing, closed at first; its header says how many there are and how many are kept.
  const keptCount = features.filter(feature => recipe.features?.[feature.id]?.keep).length;
  const keepFeature = (id, on) => { const kept = { ...(recipe.features || {}) }; if (on) kept[id] = { keep: 1 }; else delete kept[id]; change({ ...recipe, features: kept }); };
  // Retarget method (contract xfer-controls-design.md): stored on each taken part (`method`: 'A' Copy, 'B' Match, travels with
  // setups); a part without one takes the suggestion for its region. The row's switch is a view of the parts' methods.
  const partMethod = (key, part) => part?.method === 'A' || part?.method === 'B' ? part.method : rtSuggestion?.suggested?.[regionOfKey(key)] === 2 ? 'B' : 'A';
  const methodLimbs = taken.filter(key => rigB.parts[key]?.kind === 'limb');
  const [rtMix, setRtMix] = useState(false);
  const rtMethod = rtMix ? 'mix' : methodOf(Object.fromEntries(methodLimbs.map(key => [key, partMethod(key, recipe.parts[key]) === 'B' ? 2 : 1])), methodLimbs);
  const rtSuggested = rtSuggestion && methodLimbs.length ? methodOf(Object.fromEntries(methodLimbs.map(key => [key, rtSuggestion.suggested?.[regionOfKey(key)] ?? 1])), methodLimbs) : null;
  const setPartMethods = (keys, value) => { const parts = { ...recipe.parts }; for (const key of keys) if (parts[key]) parts[key] = { ...parts[key], method: value }; change({ ...recipe, parts }); };
  const chooseRtMethod = id => { setRtMix(id === 'mix'); if (id !== 'mix') setPartMethods(methodLimbs, id); };
  const [rtChip, setRtChip] = useState(null), rtPointer = useRef({ x: 0, y: 0 });
  const openRtChip = key => { if (!tuning && rtMethod === 'mix' && methodLimbs.includes(key)) setRtChip({ key, x: rtPointer.current.x, y: rtPointer.current.y, avoid: capture.current?.handlePoints?.() || [] }); };
  // While Swing is chosen the result shows only a dot per bone that may swing; clicking one picks it.
  // Handles off hides the dots too (owner, 8 Dec: "Hide handles should hide the dots").
  const swingDotList = useMemo(() => tuning && swingOn && rigB.ok ? swingDots(model, rigB) : [], [tuning, swingOn, model, doc.revision, rigB]);
  const swingPose = useMemo(() => poseB && swingDotList.length ? { ...poseB, chains: [], nodes: [], body: -1, dots: handlesShown ? swingDotList : [], enabled: true, picking: null, pins: [],
    target: handlesShown && swingId != null ? { kind: 'node', id: swingId } : null, inspectPaths: handlesShown && swingId != null ? [[allNodes(model).find(node => node.ObjectId === swingId)?.Parent, swingId].filter(id => id != null && id >= 0)] : [], inspectColor: HIGHLIGHT } : null, [poseB, swingDotList, swingId, handlesShown]);
  const resultPose = useMemo(() => { if (swingPose) return swingPose; const own = takenPoseConfig(poseB, rigB, (tuning ? Object.keys(rigB.parts) : taken).filter(shownHandle)); return own && { ...own, enabled: true, picking: null, pins: own.pins || [], target: (tuning ? selectedPart : selectedTaken) ? partHandle(rigB, poseB, selected) : null, inspectPaths: hoverJoints?.length ? [hoverJoints] : swingId != null ? [[allNodes(model).find(node => node.ObjectId === swingId)?.Parent, swingId].filter(id => id != null && id >= 0)] : (tuning ? selectedPart : selectedTaken) ? [rigB.parts[selected].joints] : [], inspectColor: HIGHLIGHT, ...(!tuning && rtMethod === 'mix' ? { marks: Object.fromEntries(methodLimbs.map(key => [partHandle(rigB, poseB, key)?.key, partMethod(key, recipe.parts[key]) === 'B' ? 'match' : 'copy']).filter(([chain]) => chain != null)) } : {}) }; }, [swingPose, poseB, rigB, tuning, selected, !!selectedTaken, taken.join(','), hoverJoints, rtMethod, handlesShown, peek, JSON.stringify(methodLimbs.map(key => partMethod(key, recipe.parts[key])))]);
  const donorPose = useMemo(() => {
    if (!poseA || !donor) return null;
    const shown = selectedPart && !donorLacks(selected) ? feedsFrom(selected) : null;
    // Only the parts of the body read (the shown form, the chosen rider or mount): never handles of a skeleton not shown.
    const handles = takenPoseConfig(poseA, rigA, Object.keys(rigA.parts)) || poseA;
    return { ...handles, enabled: true, picking: null, pins: handles.pins || [], target: shown ? partHandle(rigA, poseA, shown) : null, inspectPaths: selectedFrom && rigA.parts[selectedFrom] ? [rigA.parts[selectedFrom].joints] : [], inspectColor: HIGHLIGHT };
  }, [poseA, rigA, donor?.id, donorMirror, selected, selectedFrom, takenSummary(effective)]);
  const limb = selectedPart?.kind === 'limb' && (tuning || selectedTaken);
  const resultPath = useMemo(() => {
    if (!limb || !preview || viewSeq != null) return null;
    try { return jointPath(withNodeTracks(preview.model, liveTracks), preview.sequenceIndex, selectedPart.marker); } catch { return null; }
  }, [limb, preview, liveTracks, viewSeq, selectedPart]);
  const resultOverlayPath = useMemo(() => resultPath?.points.length > 1 ? [{ points: resultPath.points, motion: true, width: 3, alpha: .95, marker: pathMarker(resultPath.frames, time) }] : [], [resultPath, time]);
  const donorPath = useMemo(() => {
    const rig = limb && donor && selectedFrom ? rigFor(donor.model, donorSeq, donorActor) : null;
    if (!rig?.parts?.[selectedFrom]) return null;
    try { return jointPath(donor.model, donorSeq, rig.parts[selectedFrom].marker); } catch { return null; }
  }, [limb, donor?.model, donorSeq, selectedFrom]);
  // The two views share one camera through GamePreview's compareCamera (owner, 6 Dec 2026: "if i zoom one
  // the other zooms, move one the other moves"). A newly chosen donor takes the camera the views already
  // have, so picking a model never moves the result's viewpoint; Reset view frames both.
  const viewCamera = useRef(null); viewCamera.current ||= { saved: null, listeners: new Set(), home: null };
  const latestHandlers = useRef({});
  latestHandlers.current.donorHandle = target => {
    if (transplanting) return;
    const theirs = handlePart(rigA, poseA, target);
    if (!theirs) return;
    const key = sourcePartKey(theirs, donorMirror, false);
    if (!rigB.parts[key]) { setMessage(`This model has no ${transferPartLabel(key)}.`); return; }
    setMessage(''); take(key);
  };
  latestHandlers.current.resultHandle = target => { if (swingOn && target?.kind === 'node' && swingDotList.some(dot => dot.id === target.id)) { select('swing:' + target.id); return; } const key = handlePart(rigB, poseB, target); if (key) { select(key); if (!tuning) openRtChip(key); } };
  const onDonorHandle = useCallback(target => latestHandlers.current.donorHandle(target), []);
  // Stable props so the memoised donor preview does not redraw with every result-preview tick.
  const shownDonorId = donor?.id;
  const onDonorSequence = useCallback(index => setDonorSeqs(old => ({ ...old, [shownDonorId]: index })), [shownDonorId]);
  const donorNotes = useMemo(() => <>{!rigA?.ok && <div className="xf-overlay-note" role="status">{(rigA?.problems || []).map(text => <p key={text}>{text}</p>)}</div>}{(loading || message) && <div className="xf-overlay-note xf-message" role="status">{loading ? 'Loading model…' : message}</div>}</>, [rigA, loading, message]);
  const onResultHandle = useCallback(target => latestHandlers.current.resultHandle(target), []);
  // Double-click on the model: the part under the mouse, as if its handle were clicked.
  const partAt = (rig, shownModel, target) => partOfBones(rig, model, target.nodeId != null ? [target.nodeId] : partBones(shownModel, target.geosetIndex, target.vertexIndex));
  latestHandlers.current.resultPart = (target, shownModel = preview?.model || model) => {
    // While Swing is chosen, a double-click picks the very bone under the mouse to mark.
    if (swingOn) {
      const ids = (target.nodeId != null ? [target.nodeId] : partBones(shownModel, target.geosetIndex, target.vertexIndex)).filter(id => canSwing(model, id, rigB));
      const id = deepestBone(model, ids);
      if (id != null) { select('swing:' + id); return; }
    }
    const key = partAt(rigB, shownModel, target); if (!key) return; if (!handlesShown) setPeek(key); select(key); if (!tuning) openRtChip(key); };
  const onResultPart = useCallback(target => latestHandlers.current.resultPart(target), []);
  const onComparePart = useCallback(target => latestHandlers.current.resultPart(target, model), [model]);
  // In Tune the left view is the comparison: always this model's own animation as it is (unsaved
  // edits show only on the right), whatever From and Animations pick to borrow from. It has no handles
  // (owner, 6 Dec 2026): only the selected limb's motion line (its hand or foot path), to compare with
  // the result's. Double-clicking a part selects it there too. Its menu picks the animation to edit.
  const compareDonor = useMemo(() => tuning ? { id: 'self', name: 'This model', model, assets: textureAssets, revision: doc.revision } : null, [tuning, model, textureAssets, doc.revision]);
  const comparePath = useMemo(() => {
    if (!tuning || selectedPart?.kind !== 'limb' || !model.Sequences[sequence]) return null;
    try { return jointPath(model, sequence, selectedPart.marker); } catch { return null; }
  }, [tuning, model, doc.revision, sequence, selectedPart]);
  latestHandlers.current.compareSequence = index => chooseTuneSequence(index);
  const onCompareSequence = useCallback(index => latestHandlers.current.compareSequence(index), []);

  // Weapons (N8): the selected arm's weapon, the donor arm's, the effective "point like theirs", and
  // untaken arms the build drives because they hold the weapon.
  const weapon = selectedTaken && selectedPart?.weapon && typeof selectedPart.weapon === 'object' ? selectedPart.weapon : null;
  const donorWeapon = useMemo(() => {
    if (!weapon || !selectedTaken) return null;
    const theirs = modelOf(selectedTaken.source), rig = theirs && rigFor(theirs, selectedTaken.sequence, actorOf(selectedTaken.source));
    return rig?.parts?.[sourcePartKey(selected, mirrorOf(selectedTaken.source), !!selectedTaken.flip)]?.weapon || null;
  }, [weapon, selectedTaken?.source, selectedTaken?.sequence, selectedTaken?.flip, selected]);
  const aimEffective = selectedTaken?.aim == null ? !!donorWeapon && clipNonLooping(selectedTaken) : selectedTaken.aim > 0.5;
  const holders = useMemo(() => { const driven = new Set(built?.driven || []); return new Set(Object.values(rigB.parts).filter(part => part.kind === 'limb' && !effective.parts[part.key] && part.joints.some(id => driven.has(id))).map(part => part.key)); }, [built, rigB, effective.parts]);
  const onResultCapture = useCallback(api => { capture.current = api; }, []);
  // Sliders of the selected taken part. Values come from the committed recipe, so a release commits.
  const kind = selectedPart?.kind, targets = allMode ? taken.filter(key => clipCount(key) > at) : selectedTaken ? [selected] : [];
  const applies = (field, key) => field.only === 'hips' ? key === 'hips' : field.only === 'nonLooping' ? clipNonLooping(clipOfPart(effective.parts[key], at)) : !(allMode && /^offset/.test(field.id));
  const setField = (field, value, live) => {
    const base = recipeRef.current, parts = { ...base.parts };
    for (const key of targets) if (clipOfPart(parts[key], at) && applies(field, key)) parts[key] = withClip(parts[key], at, field.set(clipOfPart(parts[key], at), value, rigB.parts[key]?.kind));
    const next = { ...base, parts };
    if (live) { sliderValue.current = next; slider.current.schedule(); return; }
    slider.current.cancel(); sliderValue.current = null; setDraft(null); change(next);
  };
  // The slider's own draft ends (release or Escape): drop the live recipe; a release then commits.
  const endDrag = () => { slider.current.cancel(); sliderValue.current = null; setDraft(null); };

  // Drag to aim (N7): the selected taken limb's hand or foot handle on the result view is dragged to
  // where it should be at the paused moment. Whole movement writes the part's Raise / Turn (/ Roll);
  // This moment writes a moment fix. Pointer events only record; transferAim runs once per frame.
  const [aimScope, setAimScope] = useState('whole'), [aimNote, setAimNote] = useState(false), [ghost, setGhost] = useState(null);
  const capture = useRef(null), aim = useRef(null), aimFrame = useRef(null), aimApply = useRef(null);
  aimFrame.current ||= createFrameCoalescer(() => aimApply.current());
  useEffect(() => () => aimFrame.current.cancel(), []);
  const aimable = shownHandle(selected) && (tuning || !!selectedTaken) && at === 0 && (selectedPart?.kind === 'limb' || selectedPart?.kind === 'plate') && viewSeq == null && !!preview;
  const aimDown = event => {
    if (event.button !== 0 || !aimable || !capture.current?.project || !capture.current.ray) return;
    const t = Math.round(time0 - preview.start), base = recipeRef.current;
    let at; try { at = tuning ? tuneEndPoint(model, sources, tuneFromRecipe(withMethods(base)), selected, t) : transferEndPoint(model, sources, base, selected, t); } catch { return; }
    const canvas = event.currentTarget.querySelector('canvas'), box = canvas?.getBoundingClientRect();
    if (!box) return;
    const [x, y] = capture.current.project(at.end), scale = canvas.width / Math.max(1, box.width);
    if (Math.hypot(box.left + x / scale - event.clientX, box.top + y / scale - event.clientY) > 20) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setPlaying(false);
    aim.current = { key: selected, time: t, base, at, x: event.clientX, y: event.clientY, scope: aimScope, next: null, clamped: false };
  };
  const aimMove = event => {
    const d = aim.current;
    if (!d) return;
    event.stopPropagation();
    d.x = event.clientX; d.y = event.clientY; aimFrame.current.schedule();
  };
  aimApply.current = () => {
    const d = aim.current;
    if (!d || !capture.current) return;
    const point = dropPoint(capture.current.ray(d.x, d.y), d.at.root, d.at.end);
    if (tuning) {
      const editable = tuneFromRecipe(d.base), current = editable.parts[d.key] || {};
      let result;
      try { result = tuneAim(model,sources,tuneFromRecipe(withMethods(d.base)),d.key,d.time,point,{scope:d.scope}); }
      catch { return; }
      let next;
      if (d.scope === 'moment') {
        const fixes = [...(current.fixes || [])]; fixes[result.index < 0 ? fixes.length : result.index] = result.fix;
        next = { ...current, fixes };
      } else {
        const offset = result.offset, bend = result.bend;
        next = current.donor ? { ...current, donor:{...current.donor,offset}, bend } : { ...current,offset,bend };
      }
      d.next = tuneWindowRecipe(model,withTunePart(editable,d.key,next)); d.clamped=result.clamped;
      setDraft(d.next); setGhost({ root:d.at.root, point }); return;
    }
    let result; try { result = transferAim(model, sources, d.base, d.key, d.time, point, { scope: d.scope }); } catch { return; }
    const part = d.base.parts[d.key];
    let changed;
    if (d.scope === 'moment') { const fixes = [...(part.fixes || [])]; if (result.index >= 0) fixes[result.index] = result.fix; else fixes.push(result.fix); changed = { ...part, fixes }; }
    else changed = { ...part, offset: result.offset };
    d.next = { ...d.base, parts: { ...d.base.parts, [d.key]: changed } }; d.clamped = !!result.clamped;
    setDraft(d.next); setGhost({ root: d.at.root, point });
  };
  const aimUp = event => {
    const d = aim.current;
    if (!d) return;
    event.stopPropagation();
    aimFrame.current.flush(); aim.current = null; setGhost(null);
    if (d.next) { setDraft(null); change(d.next); setAimNote(d.clamped); } else { setDraft(null); if (rtMethod === 'mix') openRtChip(d.key); } // a click without movement opens the part's method popup
  };
  const aimCancel = () => { if (!aim.current) return; aimFrame.current.cancel(); aim.current = null; setGhost(null); setDraft(null); };
  useWindowKeyClaim(({ event }) => { if (event.key !== 'Escape' || !aim.current) return false; aimCancel(); return true; }, 0);
  useMousePressLost(aimCancel);
  useEffect(() => { setAimNote(false); }, [selected]);
  const clearFixes = () => tuning ? updateOwn({fixes:[]}) : setPart(selected, { fixes: [] });
  // The drag's ghost: a dashed line from the limb's root to where the hand or foot is dropped.
  const resultOverlay = useMemo(() => [...resultOverlayPath, ...(ghost ? [{ points: [ghost.root, ghost.point], color: '#ffffff', width: 7, alpha: .85 }, { points: [ghost.root, ghost.point], color: '#1d5fd1', width: 3.5, dash: [7, 4], alpha: 1, marker: 1 }] : [])], [resultOverlayPath, ghost]);
  // Double-click: every target back to its own default.
  const resetField = field => {
    const base = recipeRef.current, parts = { ...base.parts };
    for (const key of targets) if (clipOfPart(parts[key], at) && applies(field, key)) parts[key] = withClip(parts[key], at, field.set(clipOfPart(parts[key], at), field.reset(newPart(key, shareClip(base.parts, parts[key])), rigB.parts[key]?.kind), rigB.parts[key]?.kind));
    endDrag(); change({ ...base, parts });
  };
  // With All, a slider shows the shared value, or stays empty ('–') when the parts differ.
  const slidersFor = timing => FIELDS.filter(field => !!field.timing === timing && targets.some(key => applies(field, key))).map(field => {
    const values = targets.filter(key => applies(field, key)).map(key => Math.round(field.get(clipOfPart((laneLive ? effective.parts[key] : recipe.parts[key]) || effective.parts[key], at) || clipOfPart(effective.parts[key], at), rigB.parts[key]?.kind) * 100) / 100);
    // A chained clip starts late: Delay's slider reaches past it.
    const shown = field.id === 'start' ? { ...field, max: Math.max(field.max, Math.ceil((Math.max(0, ...values) + 500) / 1000) * 1000) } : field;
    return <PartSlider key={field.id} field={shown} kind={kind} value={values[0]} mixed={values.some(v => v !== values[0])}
      onDraft={value => value == null ? endDrag() : setField(field, value, true)} onCommit={value => setField(field, value, false)} onReset={() => resetField(field)}/>;
  });
  const legsTaken = targets.filter(key => /^leg/.test(key) && rigB.parts[key]?.kind === 'limb');
  const armKeys = taken.filter(key => /^arm/.test(key) && rigB.parts[key]?.kind === 'limb');
  // Taken arms whose weapon this model holds with the other hand too: one Both hands switch for all, under the parts list.
  const gripKeys = taken.filter(key => rigB.parts[key]?.weapon?.grip);
  // Tune: the same switch for the arms this animation keeps as its own.
  const tuneGripKeys = tuning ? Object.keys(rigB.parts).filter(key => rigB.parts[key]?.weapon?.grip && !recipe.parts[key]) : [];
  // One switch for both: taken arms keep it in their part, own arms in this animation's tune.
  const setGrip = on => tuneGripKeys.length ? writeTune(tuneGripKeys.reduce((tune, key) => withTunePart(tune, key, { ...(tune.parts[key] || {}), grip: on }), ownTune)) : setParts(gripKeys, { grip: on });

  const tunePart = ownTune.parts[selected] || {};
  const writeTune = (next, live = false) => {
    const value = tuneWindowRecipe(model, next);
    if (live) { sliderValue.current = value; slider.current.schedule(); }
    else { endDrag(); change(value); if (next.swing !== ownTune.swing) setSwingCarry(hasSwing(next.swing) ? next.swing : null); }
  };
  const updateOwn = (patch, live) => writeTune(withTunePart(ownTune, selected, { ...tunePart, ...patch }), live);
  const ownSlider = (field, getValue, patch) => <PartSlider key={field.id} field={field} kind={kind} value={getValue}
    onDraft={v => v == null ? endDrag() : updateOwn(patch(v), true)} onCommit={v => updateOwn(patch(v), false)}
    onReset={() => updateOwn(patch(field.reset()))}/>;
  const bends = tuning && tuneInnerJoints(selectedPart).map((id, i) => {
    const label = i === 0 && selectedPart.limbKind === 'arm' ? 'Elbow' : i === 0 && selectedPart.limbKind === 'leg' ? 'Knee' : translate('Bend {0}').replace('{0}', String(i+1));
    return ownSlider({ id: 'bend'+i, label: () => label, tip: () => 'Folds the joint further (plus) or opens it (minus).', min:-90, max:90, step:1, unit:'°', reset: () => 0 },
      tunePart.bend?.[i] || 0, v => ({ bend: tuneInnerJoints(selectedPart).map((_, index) => index === i ? v : tunePart.bend?.[index] || 0) }));
  });
  const aimControls = <><div className="xf-scope" role="group" aria-label="Drag the hand or foot" title="Drag the hand or foot handle on the result to aim it. Whole movement turns the whole movement; This moment changes only the paused moment.">
              <button data-hotkey="transfer:whole-movement" data-hotkey-manual data-hotkey-label="Whole movement" aria-pressed={aimScope === 'whole'} onClick={() => setAimScope('whole')}>Whole movement</button>
              <button data-hotkey="transfer:this-moment" data-hotkey-manual data-hotkey-label="This moment" aria-pressed={aimScope === 'moment'} onClick={() => setAimScope('moment')}>This moment</button>
              {(tuning ? tunePart.fixes : selectedTaken?.fixes)?.length > 0 && <button data-hotkey="transfer:clear-fixes" data-hotkey-manual data-hotkey-label="Clear fixes" title="Remove this part's moment fixes." onClick={clearFixes}>Clear fixes</button>}
            </div>{aimNote && <p className="xf-note xf-reason" role="status">The limb cannot reach that point; it goes as far as it can.</p>}</>;
  const plate = kind === 'plate';
  const ownControls = tuning && selectedPart && !selectedTaken && <div className="xf-part-controls" role="group" aria-label={partLabel(selected)}>
    <div className="xf-part-title"><b translate={plate ? 'no' : undefined}>{partLabel(selected)}</b></div>
    {(kind === 'limb' || plate) && aimControls}
    {ownSlider({ id:'motion', label: () => 'Motion', tip: () => 'How much this part moves. Under 100% calmer, over 100% bigger. 0% holds its average pose.', min:0, max:500, step:5, unit:'%', reset: () => 100 },
      (tunePart.motion ?? 1)*100, v => ({ motion: v/100 }))}
    {ownSlider(SYNC_FIELD, (tunePart.sync ?? 0)*100, v => ({ sync: v/100 }))}
    {!plate && <label className="xf-check" title="On: the All parts Sync slider also sets this part. Off: this part keeps its own Sync."><input type="checkbox" data-hotkey="transfer:follow-all" data-hotkey-manual data-hotkey-label="Follow All" checked={tunePart.follow !== false} onChange={e => updateOwn({follow:e.target.checked ? undefined : false})}/> Follow All</label>}
    {FIELDS.filter(f => f.id.startsWith('offset')).map(f => ownSlider(f, f.get(tunePart), v => ({ offset: f.set(tunePart,v).offset })))}
    {bends}
    {rigB.parts[otherSideKey(selected)] && !recipe.parts[otherSideKey(selected)] && <button data-hotkey="transfer:copy-other-side" data-hotkey-manual data-hotkey-label="Copy to the other side" disabled={!ownTune.parts[selected]}
      title="Copies this part's changes to the same part on the other side, mirrored. That part's own changes are replaced." onClick={() => writeTune(mirrorTunePart(ownTune, selected))}>Copy to the other side</button>}
    {donor && !sameClip && !plate && <button data-hotkey="transfer:take-from" data-hotkey-manual data-hotkey-label="Take from the donor view" disabled={donorLacks(selected) || donorSeq < 0} title="Take this part from the animation the donor view shows now." onClick={() => take(selected)}>Take from <span translate="no">{nameOf(donor.id)} - {sequenceName(donor.model, donorSeq)}</span></button>}
    {selectedPart.limbKind === 'leg' && <label className="xf-check"><input type="checkbox" data-hotkey="transfer:keep-foot" checked={tunePart.plant !== false} onChange={e => updateOwn({plant:e.target.checked})}/> Keep foot on the ground</label>}
  </div>;

  // All parts (Tune): one Sync slider for every own part that follows All; a dash when they differ.
  const syncKeys = tuning ? tuneSyncFollowers(ownTune, Object.keys(rigB.parts).filter(key => !recipe.parts[key] && rigB.parts[key].kind !== 'plate')) : [];
  const syncValues = syncKeys.map(key => Math.round((ownTune.parts[key]?.sync ?? 0) * 100));
  const tuneAllControls = tuning && selected === 'all' && <div className="xf-part-controls" role="group" aria-label="All parts">
    <div className="xf-part-title"><b>All parts</b></div>
    {syncKeys.length ? <PartSlider field={SYNC_FIELD} kind={kind} value={syncValues[0]} mixed={syncValues.some(v => v !== syncValues[0])}
      onDraft={v => v == null ? endDrag() : writeTune(withTuneSync(ownTune, syncKeys, v/100), true)} onCommit={v => writeTune(withTuneSync(ownTune, syncKeys, v/100))}
      onReset={() => writeTune(withTuneSync(ownTune, syncKeys, 0))}/> : <p className="xf-note">No part follows All.</p>}
  </div>;

  // Swing (src/tune-swing.js): bones marked Ball or Chain follow the animation with weight and a soft delay.
  const swing = ownTune.swing || {}, marks = swingMarks(swing);
  const boneName = id => allNodes(model).find(node => node.ObjectId === id)?.Name || translate('Bone {0}').replace('{0}', () => String(id));
  const writeSwing = (next, live) => writeTune({ ...ownTune, swing: next }, live);
  const setMark = (id, mark, live) => { const bones = { ...(swing.bones || {}) }; if (mark) bones[id] = mark; else delete bones[id]; writeSwing({ ...swing, bones }, live); };
  const swingSlider = (field, value, onValue) => <PartSlider key={field.id} field={field} value={value}
    onDraft={v => v == null ? endDrag() : onValue(v, true)} onCommit={v => onValue(v, false)} onReset={() => onValue(field.reset(), false)}/>;
  const swingRows = [...new Set([...Object.keys(marks).map(Number), ...(swingId != null ? [swingId] : [])])].sort((a, b) => a - b);
  const markOf = swingId == null ? null : marks[swingId] || null;
  const ballLinks = markOf?.kind === 'ball' ? chainAbove(model, swingId, rigB) : [];
  const markChain = () => writeSwing({ ...swing, bones: { ...(swing.bones || {}), ...Object.fromEntries(ballLinks.filter(id => marks[id]?.kind !== 'chain').map(id => [id, { kind: 'chain' }])) } });
  const markSlider = key => {
    const holder = swingHolders(model, swing).has(swingId), full = swingMark(markOf, holder);
    const field = { ...SWING_FIELDS[key], reset: () => swingMark({ kind: markOf.kind }, holder)[key] * SWING_FIELDS[key].scale };
    return swingSlider(field, Math.round(full[key] * field.scale / field.step) * field.step, (v, live) => setMark(swingId, { ...markOf, [key]: v / field.scale }, live));
  };
  const SWING_KINDS = [['none', 'None', 'Plays as animated.'], ['ball', 'Ball', 'Swings on the chain it hangs from, with weight, and meets other balls.'], ['chain', 'Chain', 'A link that follows the bone above it and swings with the weight below it.']];
  const swingControls = swingOn && <div className="xf-part-controls" role="group" aria-label={swingId == null ? 'Swing' : boneName(swingId)}>
    {swingId == null ? <>
      <div className="xf-part-title"><b>Swing</b></div>
      {swingSlider(SWING_FIELDS.amount, Math.round((swing.amount ?? SWING_DEFAULTS.amount) * 100), (v, live) => writeSwing({ ...swing, amount: v / 100 }, live))}
      <label className="xf-check" title="On: an animation that plays once, such as an attack, starts on its own pose, blends into the swing and back into its own pose at the end. Off: the swing plays from the first frame to the last."><input type="checkbox" data-hotkey="transfer:swing-keep-pose" data-hotkey-manual data-hotkey-label="Keep my pose" checked={swing.keepPose !== false} onChange={e => writeSwing({ ...swing, keepPose: e.target.checked ? undefined : false })}/> Keep my pose</label>
      <label className="xf-check" title="On: the swing follows the chain as it is modelled, straight like a pole, moved by the hand. Keys you gave the chain in this animation are ignored for the swing. With Keep my pose, it starts hanging on your pose and goes stiff as the hand moves. Off: the swing follows the chain's own keys."><input type="checkbox" data-hotkey="transfer:swing-stiff" data-hotkey-manual data-hotkey-label="Stiff chain" checked={swing.stiff !== false} onChange={e => writeSwing({ ...swing, stiff: e.target.checked ? undefined : false })}/> Stiff chain</label>
      <p className="xf-note">Double-click a part of the model to mark it as a ball or a chain.</p>
    </> : <>
      <div className="xf-part-title"><b translate="no">{boneName(swingId)}</b></div>
      <div className="xf-scope" role="group" aria-label="Swing as">
        {SWING_KINDS.map(([kind, label, tip]) => <button key={kind} data-swing-kind={kind} aria-pressed={(markOf?.kind || 'none') === kind} title={tip}
          onClick={() => (markOf?.kind || 'none') !== kind && setMark(swingId, kind === 'none' ? null : { kind })}>{label}</button>)}
      </div>
      {markOf?.kind === 'ball' && ['weight', 'size', 'overlap', 'bounce'].map(markSlider)}
      {markOf?.kind === 'ball' && ballLinks.length > 0 && <button data-hotkey="transfer:swing-mark-chain" data-hotkey-manual data-hotkey-label="Mark its chain" disabled={ballLinks.every(id => marks[id]?.kind === 'chain')}
        title="Marks every link this ball hangs from as Chain, up to where the chain starts. Links already marked keep their Slack." onClick={markChain}>Mark its chain</button>}
      {markOf?.kind === 'chain' && markSlider('slack')}
    </>}
  </div>;

  // Add animation: one edit, one Undo step, built afresh from the document's own model.
  const [name, setName] = useState(null), [added, setAdded] = useState(''), addedRecipe = useRef(null);
  const shownName = name ?? built?.suggestedName ?? '';
  const add = () => {
    if (!built || !taken.length || doc.readOnly) return;
    const finalName = shownName.trim() || built.suggestedName, current = recipeRef.current;
    const result = edit(`Transfer: add ${finalName}`, SECTIONS, m => { clearTransferCache(m); applyTransfer(m, buildTransfer(m, sources, withMethods(current)), current, { name: finalName }); });
    clearTransferCache(model);
    if (result === false) return;
    lastAdded.current = model.Sequences.length - 1;
    addedRecipe.current = JSON.stringify(current); setAdded({ name: finalName }); setName(null);
  };
  // Add all: the donor's whole set with the parts taken from it, one Undo for all (src/transfer-window.js addAllPlan).
  // An animation this model already has by name is replaced (built over its own of that name, which
  // is removed after the set is added), unless Keep own animations is on.
  const [keepOwn, setKeepOwn] = useState(false);
  const plan = useMemo(() => donor ? addAllPlan(model, donor.model, donor.id, recipe, recipe.base.sequence, { replace: !keepOwn }) : { clips: [] }, [donor, model, doc.revision, recipe, keepOwn]);
  // The set takes a few seconds on big models: the button says Adding... and the footer waits,
  // painted before the work starts.
  const [adding, setAdding] = useState(false);
  const addAll = () => {
    if (!plan.clips.length || doc.readOnly || adding) return;
    const clips = plan.clips, count = sequences.length, gone = [...new Set(clips.flatMap(clip => clip.replaces))].sort((a, b) => b - a);
    setAdding(true);
    requestAnimationFrame(() => setTimeout(() => {
      try {
        const result = edit(`Transfer: add ${clips.length} animations`, gone.length ? [...SECTIONS, 'Info'] : SECTIONS, m => {
          for (const clip of clips) { clearTransferCache(m); applyTransfer(m, buildTransfer(m, sources, withMethods(clip.recipe)), clip.recipe, { name: clip.name }); }
          for (const index of gone) deleteSequence(m, index);
        });
        clearTransferCache(model);
        if (result !== false) {
          // The open model's animations moved: the Body animation and parts from this model follow them.
          if (gone.length) {
            const moved = clip => clip.source === 'self' ? { ...clip, sequence: sequenceIndexAfter(clip.sequence, count, clips) } : clip, base = recipeRef.current;
            const next = { ...base, base: { ...base.base, sequence: sequenceIndexAfter(base.base.sequence, count, clips) }, parts: Object.fromEntries(Object.entries(base.parts).map(([key, part]) => [key, part.next ? { ...moved(part), next: part.next.map(moved) } : moved(part)])) };
            recipeRef.current = next; setRecipe(next);
          }
          lastAdded.current = model.Sequences.length - 1;
          addedRecipe.current = JSON.stringify(recipeRef.current); setAdded({ count: clips.length }); setName(null);
        }
      } finally { setAdding(false); }
    }, 0));
  };
  const fromDonor = donor && taken.some(key => effective.parts[key].source === donor.id);
  const replaced = plan.clips.filter(clip => clip.replaces.length).map(clip => clip.name);
  const addAllTip = !donor || !fromDonor ? 'Take a part from the donor first: Add all repeats those parts for each of its animations.' : !plan.clips.length ? 'This model already has every animation of the donor, or only Decay and Portrait animations are left.' : `Adds: ${plan.clips.map(clip => clip.name).join(', ')}` + (replaced.length ? `. Replaces: ${replaced.join(', ')}` : '');
  useEffect(() => { if (added && addedRecipe.current !== JSON.stringify(recipe)) setAdded(''); }, [recipe]);
  const tuneSaved = (index, tune) => { const last = savedSwing.current[index]; return !!last && last.tune === tune && last.print === swingKeysPrint(doc.model, index, [...(swingBases[index]?.keys() || [])]); };
  const tuneUnsaved = (index, tune) => !!tune && (tuneHasEdits(tune) || !!swingBases[index]) && !tuneSaved(index, tune);
  const unapplied = !doc.readOnly && (Object.entries(tunes).some(([index, tune]) => tuneUnsaved(Number(index), tune)) || Object.keys(retarget.parts).length > 0 && addedRecipe.current !== JSON.stringify(retarget));
  const saveTune = () => {
    if (!built || !tuneUnsaved(sequence, ownTune) || doc.readOnly) return;
    const base = hasSwing(ownTune.swing) || swingBases[sequence] ? swingBase(doc.model, ownTune.swing, swingBases[sequence]) : null;
    if (edit('Tune: ' + sequenceName(model, sequence), SECTIONS, m => applyTune(m, sequence, built)) === false) return;
    clearTransferCache(model); endDrag();
    // Other edits are now in the keys and leave the tune; the swing marks stay to be changed again.
    const kept = base?.size ? { sequence, actor: ownTune.actor, parts: {}, sources: {}, swing: ownTune.swing } : null;
    if (kept) {
      setSwingBases(old => ({ ...old, [sequence]: base }));
      savedSwing.current[sequence] = { tune: kept, print: swingKeysPrint(doc.model, sequence, [...base.keys()]) };
    }
    setTunes(old => { const next = { ...old }; if (kept) next[sequence] = kept; else delete next[sequence]; return next; });
    delete tuneHistory.current[sequence]; setSaved(sequence);
  };

  // Transplant mode: the open model's mesh on the donor's skeleton with the donor's animations
  // (src/skeleton-transplant.js, engine defaults). The result view plays it with the donor view's
  // animation; Transplant swaps it into the open model as one Undo step. Built in a worker
  // (app/transplant.worker.js, the engine and its per-animation extents), so the window never waits:
  // the last result stays on screen (and the camera where it is) with "Building…" while a setting
  // rebuilds it, and a newer setting stops the build still running (app/transplant-builder.js).
  const [tpBuilt, setTpBuilt] = useState(null), [tpApplied, setTpApplied] = useState(null), [tpWorking, setTpWorking] = useState(false);
  const [tpRepairs, setTpRepairs] = useState(null);
  // Leg timing (shown with Mirror legs): kept per pair, reset with the repair list.
  const [legTiming, setLegTiming] = useState({ context: null, value: LEG_TIMING.default });
  const tpDonor = transplanting && donor && donor.id !== 'self' ? donor : null;
  const tpMirrorOverride = tpDonor ? recipe.sources?.[tpDonor.id]?.mirror : null;
  const tpChoice = tpDonor ? `${tpDonor.id}|${tpDonor.revision}|${JSON.stringify(tpSettings)}|${tpMirrorOverride ?? ''}` : null;
  const tpShowsModel = !!tpApplied && tpApplied.revision === doc.revision && tpApplied.choice === tpChoice;
  const tpContext = tpChoice && rigB.ok && !tpShowsModel ? `${tpChoice}|${doc.revision}|${donorMirror}` : null;
  const activeRepairs = tpRepairs?.context === tpContext ? tpRepairs : null;
  const selectedRepairs = activeRepairs?.checked ?? [];
  const tpLegTiming = legTiming.context === tpContext ? legTiming.value : LEG_TIMING.default;
  // Engine per region (src/transplant-engine2.js): the suggestion for this pair until a box is changed; kept per pair.
  const [engineChoice, setEngineChoice] = useState({ context: null, value: null });
  const engineSuggestion = useMemo(() => {
    if (!tpContext || !rigA?.ok) return null;
    try { return suggestEngineRegions(model, rigB, tpDonor.model, rigA); } catch { return null; }
  }, [tpContext, rigA]);
  // Method per part (contract xfer-controls-design.md): `base` for every animation, `animations` for those with their own
  // (scope This animation), `mix` while Mix is pressed. The suggestion until the user changes it; kept per pair.
  const engineState = engineChoice.context != null && engineChoice.context === tpContext && engineChoice.value ? engineChoice.value : { base: engineSuggestion?.suggested || {}, animations: {}, mix: false };
  const engineAnimation = String(tpDonor?.model?.Sequences?.[donorSeq]?.Name || '').trim();
  const [methodScope, setMethodScope] = useState('all');
  const engineOwn = !!engineAnimation && Object.hasOwn(engineState.animations, engineAnimation);
  const tpEngines = engineOwn ? engineState.animations[engineAnimation] : engineState.base;
  const tpEngine = engineOptions(engineState.base, engineState.animations);
  const methodParts = engineSuggestion?.present || [];
  const shownMethod = engineState.mix ? 'mix' : methodOf(tpEngines, methodParts);
  const writeChoice = next => setEngineChoice({ context: tpContext, value: methodScope === 'this' && engineAnimation
    ? { ...engineState, animations: { ...engineState.animations, [engineAnimation]: next } } : { ...engineState, base: next } });
  const chooseMethod = id => {
    const current = methodScope === 'this' && engineOwn ? tpEngines : methodScope === 'this' ? { ...engineState.base } : engineState.base;
    const next = id === 'mix' ? current : Object.fromEntries(methodParts.map(key => [key, id === 'B' ? 2 : 1]));
    setEngineChoice({ context: tpContext, value: { ...(methodScope === 'this' && engineAnimation ? { ...engineState, animations: { ...engineState.animations, [engineAnimation]: next } } : { ...engineState, base: next }), mix: id === 'mix' } });
  };
  const choosePart = (key, value, bothSides) => {
    const next = { ...(methodScope === 'this' && engineOwn ? tpEngines : methodScope === 'this' ? engineState.base : engineState.base) };
    for (const part of bothSides && /^(arm|leg)[LR]$/.test(key) ? [key.slice(0, 3) + 'L', key.slice(0, 3) + 'R'] : [key]) next[part] = value;
    writeChoice(next);
  };
  const sameAsAll = () => { const animations = { ...engineState.animations }; delete animations[engineAnimation]; setEngineChoice({ context: tpContext, value: { ...engineState, animations } }); };
  // What the donor view shows is used: its form (the shown animation's) and, for rider and mount, its reading.
  // The form the donor view shows: the listed form the animation belongs to (a decay seen by two forms stays with the shown one).
  const readForm = useMemo(() => { try { return tpDonor ? transferForm(tpDonor.model, donorSeq) : null; } catch { return null; } }, [tpDonor?.model, donorSeq]);
  const donorForm = transplanting && shownForm ? shownForm : readForm;
  const tpActor = tpDonor ? recipe.sources?.[tpDonor.id]?.actor : null;
  const tpOptions = { ...transplantOptions({ ...tpSettings, mirror: donorMirror, autoFix: selectedRepairs.length ? repairFlags(selectedRepairs) : false, legTiming: tpLegTiming }), ...tpEngine,
    ...(donorForm?.key != null && donorForm.stand >= 0 ? { donorSequence: donorForm.stand } : {}), ...(tpActor ? { actor: tpActor } : {}) };
  const tpKey = tpContext ? `${tpContext}|${selectedRepairs.join(',')}${selectedRepairs.includes('mirrorLegs') ? '|' + tpLegTiming : ''}${tpEngine.engine ? '|engines:' + JSON.stringify(tpEngine.regions) : ''}|form:${donorForm?.key ?? ''}|actor:${tpActor ?? ''}` : null;
  const tpBuilder = useRef(null), tpResult = useRef(null), tpSuggestion = useRef(null);
  tpResult.current = next => setTpBuilt(next);
  tpSuggestion.current = next => {
    if (next.key !== tpKey) return;
    if (next.suggestion) setTpRepairs({ context: tpContext, ...next.suggestion, checked: defaultRepairKeys(next.suggestion.suggested) });
    else setTpBuilt(old => old?.key === next.key ? { ...old, ...next } : old);
  };
  tpBuilder.current ||= createTransplantBuilder({
    spawn: () => new Worker(new URL('./transplant.worker.js', import.meta.url), { type: 'module' }),
    buildHere: request => {
      const options = transplantRepairOptions(request.model, request.donor, request.options, request.automaticMirror);
      const built = transplantSkeleton(request.model, request.donor, options);
      built.report.mirrored = options.mirror ?? built.report.mirrorOffer;
      return built;
    },
    onResult: next => tpResult.current(next),
    onSuggestion: next => tpSuggestion.current(next),
  });
  useEffect(() => () => tpBuilder.current.dispose(), []);
  useEffect(() => {
    if (!tpKey) { tpBuilder.current.cancel(); return; }
    if (tpBuilt?.key === tpKey) return;
    tpBuilder.current.request({ key: tpKey, model, modelKey: `${doc.revision}`, donor: tpDonor.model, donorKey: `${tpDonor.id}|${tpDonor.revision}`,
      options: tpOptions, suggest: !activeRepairs, automaticMirror: tpMirrorOverride == null });
  }, [tpKey]);
  const tpReady = !!tpKey && tpBuilt?.key === tpKey && !!tpBuilt.model;
  const tpBuilding = !!tpKey && tpBuilt?.key !== tpKey;
  // No donor yet: the open model itself, in its own Stand (what you see is what you get: your model is always in view).
  const tpShown = !tpDonor ? (transplanting && rigB.ok ? { model, report: null, own: true } : null) : tpShowsModel ? { model, report: tpApplied.report } : tpBuilt?.model ? tpBuilt : null;
  // The settings column reads the result on screen, so it does not flicker while a setting rebuilds it.
  const tpReport = tpShown?.report || null;
  const shownMirror = tpMirrorOverride ?? tpReport?.mirrored ?? donorMirror;
  // The Mirror checkbox in the repair row shows the caption button's state; its suggested mark is the automatic choice,
  // remembered from the last build without an override for this donor.
  const autoMirror = useRef(null);
  if (tpMirrorOverride == null && tpReport && tpDonor) autoMirror.current = { donor: tpDonor.id, value: !!tpReport.mirrored };
  const mirrorSuggested = !!tpDonor && autoMirror.current?.donor === tpDonor.id && autoMirror.current.value;
  const changeMirror = value => { if (!!value !== !!shownMirror) toggleMirror(); };
  const changeRepair = (key, checked) => setTpRepairs(old => old?.context === tpContext
    ? { ...old, checked: toggleRepair(old.checked, key, checked) } : old);
  // The result's parts as dots (Mix) and warning marks (always): POSE handles of the shown result, marked per part.
  const rigM = useMemo(() => { if (!tpShown?.model) return null; try { const stand = standSequenceIndex(tpShown.model); return rigFor(tpShown.model, stand >= 0 ? stand : 0); } catch { return null; } }, [tpShown?.model]);
  const poseM = useMemo(() => { try { return rigM?.ok ? suggestPoseRig(tpShown.model, rigM.reference.frame, Math.max(0, rigM.reference.sequence)) : null; } catch { return null; } }, [rigM]);
  const regionOfPart = key => /^(arm|wing)L/.test(key) ? 'armL' : /^(arm|wing)R/.test(key) ? 'armR' : /^legL/.test(key) ? 'legL' : /^legR/.test(key) ? 'legR' : null;
  const tpWarnings = useMemo(() => Object.entries(tpReport?.parts || {}).filter(([, part]) => !part.matched || part.still), [tpReport]);
  const tpMarks = useMemo(() => {
    if (!rigM?.ok || !poseM) return null;
    const marks = {}, keys = [];
    for (const key of Object.keys(rigM.parts).filter(shownHandle)) {
      const warned = tpWarnings.find(([own]) => own === key), region = regionOfPart(key);
      const chain = partHandle(rigM, poseM, key);
      if (chain?.kind !== 'endpoint') continue;
      if (warned) { marks[chain.key] = 'warn'; keys.push(key); }
      else if (shownMethod === 'mix' && region && methodParts.includes(region)) { marks[chain.key] = tpEngines[region] === 2 ? 'match' : 'copy'; keys.push(key); }
    }
    if (!keys.length) return null;
    const config = takenPoseConfig(poseM, rigM, keys);
    return config && { ...config, enabled: true, picking: null, pins: [], target: null, marks, dotsOnly: true, body: -1, nodes: [] };
  }, [rigM, poseM, tpWarnings, shownMethod, JSON.stringify(tpEngines), methodParts.join(','), handlesShown, peek]);
  // The result view frames the whole model when a pair (or a donor form) first shows, and never again for that pair: method,
  // part, rebuild and animation changes keep the user's camera (preserveCameraView).
  const framedPair = useRef(null);
  useEffect(() => {
    const pair = tpDonor && tpShown && !tpShowsModel ? `${tpDonor.id}|${tpDonor.revision}|${doc.revision}|${donorForm?.key ?? ''}` : null;
    if (!pair || framedPair.current === pair || !capture.current) return;
    framedPair.current = pair;
    capture.current.resetView();
  }, [tpDonor?.id, tpDonor?.revision, doc.revision, donorForm?.key, !!tpShown, tpShowsModel]);
  const [tpChip, setTpChip] = useState(null), tpPointer = useRef({ x: 0, y: 0 });
  useEffect(() => { setTpChip(null); }, [tpContext, shownMethod === 'mix']);
  const tpWeaponSide = rigB.weaponSide;
  const openTpChip = target => openTpPart(handlePart(rigM, poseM, target));
  const openTpPart = key => {
    if (!key) return;
    const warn = tpReport?.parts?.[key], region = regionOfPart(key);
    if (shownMethod !== 'mix' && !(warn && (!warn.matched || warn.still))) return;
    setTpChip({ key, region: shownMethod === 'mix' && methodParts.includes(region) ? region : null, x: tpPointer.current.x, y: tpPointer.current.y, avoid: capture.current?.handlePoints?.() || [],
      reason: !warn ? null : warn.still ? translate('This part did not follow the donor.') : !warn.matched ? translate('The donor has no {0}. Keeps its own movement.').replace('{0}', () => translate(transferPartLabel(key)).toLowerCase()) : null, weapon: shownMethod === 'mix' && methodParts.includes('weapon') && region === 'arm' + tpWeaponSide });
  };
  latestHandlers.current.tpHandle = openTpChip;
  latestHandlers.current.tpPart = target => { if (!rigM?.ok) return; const key = partOfBones(rigM, tpShown.model, target.nodeId != null ? [target.nodeId] : partBones(tpShown.model, target.geosetIndex, target.vertexIndex)); if (!key) return; if (!handlesShown) setPeek(key); openTpPart(key); };
  const onTpPart = useCallback(target => latestHandlers.current.tpPart?.(target), []);
  const onTpHandle = useCallback(target => latestHandlers.current.tpHandle?.(target), []);
  const moreItems = ['donorPose', 'keepTorso', 'authoredMotion', 'headOnBody'].map(key => ({ key, label: AUTO_FIX_LABELS[key]?.[0] || key, tip: AUTO_FIX_LABELS[key]?.[1] || '', visible: !!activeRepairs?.visible?.includes(key), on: selectedRepairs.includes(key) }));
  const frontLegChoice = !!activeRepairs?.visible?.some(key => key === 'mirrorLegs' || key === 'useArms');
  const [ownSeq, setOwnSeq] = useState(null);
  const tpSeq = tpShown?.own ? (ownSeq != null && model.Sequences?.[ownSeq] ? ownSeq : Math.max(0, standSequenceIndex(model))) : tpShown ? transplantSequence(tpShown.model, tpDonor.model, donorSeq) : -1;
  const tpInterval = tpShown?.model?.Sequences?.[tpSeq]?.Interval;
  const [tpTime, setTpTime] = useState(0), [tpPlaying, setTpPlaying] = useState(true), [tpSpeed, setTpSpeed] = useState(100);
  useEffect(() => { setTpTime(tpInterval?.[0] ?? 0); }, [tpDonor?.id, tpDonor?.revision, doc.revision, tpSeq, tpInterval?.[0]]);
  const tpAssets = useMemo(() => tpSettings.effects && tpDonor?.assets instanceof Map && textureAssets instanceof Map ? new Map([...tpDonor.assets, ...textureAssets]) : textureAssets, [tpSettings.effects, tpDonor?.assets, textureAssets]);
  const tpOptionsList = useMemo(() => (tpShown?.model?.Sequences || []).map((s, i) => ({ value: String(i), label: sequenceName(tpShown.model, i), own: true })), [tpShown?.model]);
  const setTp = values => setTpSettings(old => ({ ...old, ...values }));
  const keepExtra = (id, on) => setTpSettings(old => ({ ...old, keep: on ? [...old.keep.filter(item => item !== id), id] : old.keep.filter(item => item !== id) }));
  const transplantNow = () => {
    if (!tpReady || doc.readOnly || tpWorking) return;
    const made = tpBuilt, choice = tpChoice;
    setTpWorking(true);
    requestAnimationFrame(() => setTimeout(() => {
      try {
        const staged = structuredClone(made.model);
        const result = edit('Transplant', TRANSPLANT_SECTIONS, m => { replaceModelContents(m, staged); });
        clearTransferCache(model);
        // doc.revision is read after the edit: the result view then shows the model itself and
        // Transplant stays off until a setting, the donor or the model changes.
        if (result !== false) { lastAdded.current = 0; setTpApplied({ revision: doc.revision, choice, report: made.report }); }
      } finally { setTpWorking(false); }
    }, 0));
  };

  useWindowHotkeys('transfer', windowCommandActions('transfer', 'Transfer', {undo: () => { if (!transplanting) stepHistory(false); }, redo: () => { if (!transplanting) stepHistory(true); }, play: () => (transplanting ? setTpPlaying : setPlaying)(v => !v)}).map(action => ({...action, allowInInput: action.bindingCommand !== 'play'})));
  useEffect(() => { dialog.current?.focus(); }, []);

  const sourceRows = [
    ['self', 'This model', 'Another animation of this model.', chooseSelf],
    ...otherModels.map(s => ['tab:' + s.id, plainName(s.doc.name), 'This open model. It is only read, never changed.', () => chooseTab(s)]),
    ...donors.filter(d => d.id !== 'self' && !d.id.startsWith('tab:')).map(d => [d.id, plainName(d.name), 'Only read, never changed.', () => setDonorId(d.id)]),
  ];
  const time0 = preview ? Math.max(preview.start, Math.min(preview.end, time)) : 0;
  // In Tune the donor (left) and result (right) views share this one clock, Play/Pause and Speed, so
  // both show the same moment of their animation. It steps once per display frame while playing.
  const shownInterval = preview ? preview.model.Sequences[viewSeq ?? preview.sequenceIndex]?.Interval : null;
  const syncViews = tuning && !!shownInterval, syncStart = shownInterval?.[0], syncEnd = shownInterval?.[1];
  useEffect(() => {
    if (!syncViews || !playing) return;
    let request, previous;
    const step = now => {
      const delta = previous == null ? 0 : Math.min(100, now - previous); previous = now;
      setTime(value => previewPlaybackStep([syncStart, syncEnd], value, scalePlaybackDelta(delta, resultSpeed)).frame);
      request = requestAnimationFrame(step);
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [syncViews, playing, resultSpeed, syncStart, syncEnd]);
  const syncOffset = syncViews ? Math.max(0, Math.min(syncEnd, time) - syncStart) : 0;
  const donorSync = useMemo(() => syncViews ? {
    offset: syncOffset, playing, speed: resultSpeed, onSpeed: setResultSpeed, onPlay: () => setPlaying(v => !v),
    onSeek: offset => { setPlaying(false); setTime(syncStart + Math.max(0, Math.min(syncEnd - syncStart, offset))); },
  } : null, [syncViews, syncOffset, playing, resultSpeed, syncStart, syncEnd]);
  // The clip timeline: the axis is the result as previewed (it changes on release, not mid-drag).
  const axis = preview ? Math.max(1, preview.end - preview.start) : 1;
  const bodyLane = useMemo(() => {
    const clock = built?.baseClock, sequence = model.Sequences[effective.base.sequence];
    if (!clock || !sequence) return null;
    if (tuning) return tuneBodyLane(activeTune,sequenceName(model,effective.base.sequence),axis);
    const period = clock.looping ? clock.length / (clock.rate || 1) : clock.length;
    return { id: 'body', label: sequenceName(model, effective.base.sequence), title: 'Body animation', blocks: clipBlocks(0, period, clock.looping, axis) };
  }, [built, axis, effective.base.sequence, model, tuning, activeTune]);
  const lanes = useMemo(() => clipLanes(effective.parts, clip => { const s = modelOf(clip.source)?.Sequences?.[clip.sequence]; return s?.Interval ? { length: s.Interval[1] - s.Interval[0], looping: !s.NonLooping } : null; }, chipOrder(taken)).map(lane => ({
    ...lane, fixes: tuning ? lane.keys.flatMap(key => (activeTune.parts[key].fixes || []).map((fix,index) => ({key,index,time:fix.time,...(fix.width > 0 ? {width:fix.width} : {})}))) : lane.fixes, editable: true, label: `${sequenceName(modelOf(lane.source), lane.sequence)} - ${nameOf(lane.source)}`, parts: lane.keys.map(transferPartLabel).join(', '),
    title: `${sequenceName(modelOf(lane.source), lane.sequence)} - ${nameOf(lane.source)}: ${lane.keys.map(transferPartLabel).join(', ')}`, blocks: clipBlocks(lane.start, lane.span, lane.looping, axis),
  })), [effective.parts, taken.join(','), axis, donors, model,tuning,activeTune]);
  // A lane's label selects its part; a lane of several parts selects All taken parts.
  const selectedLanes = lanes.filter(lane => lane.index === at && (allMode ? lane.keys.length > 1 : lane.keys.includes(selected))).map(lane => lane.id);
  const selectLane = lane => select(!tuning && lane.keys.length > 1 ? 'all' : lane.keys[0], lane.index);
  // A clip drag: Delay or a trim for that clip of every part in the lane, live once per frame, one history step on release.
  const [laneLive, setLaneLive] = useState(false);
  const changeLane = (lane, value, live) => {
    setLaneLive(!!value && live);
    if (!value) { endDrag(); return; }
    const base = recipeRef.current, parts = { ...base.parts };
    for (const key of lane.keys) { const clip = clipOfPart(parts[key], lane.index); if (clip) parts[key] = withClip(parts[key], lane.index, { ...clip, ...value }); }
    const next = { ...base, parts };
    if (live) { sliderValue.current = next; slider.current.schedule(); return; }
    slider.current.cancel(); sliderValue.current = null; setDraft(null); change(next);
  };
  // A chained clip can be removed on its own: the x on its lane, or Delete while its lane is selected.
  const removeClip = lane => {
    if (!(lane.index > 0)) return;
    const parts = { ...recipe.parts };
    for (const key of lane.keys) if (parts[key]) parts[key] = withoutClip(parts[key], lane.index);
    change({ ...recipe, parts }); select(selected, 0);
  };
  useWindowKeyClaim(({ event }) => {
    if ((event.key !== 'Delete' && event.key !== 'Backspace') || !(at > 0) || event.ctrlKey || event.altKey || event.metaKey) return false;
    if (!dialog.current?.contains(event.target) || event.target.closest?.('input,select,textarea,.xt-fix')) return false;
    const lane = lanes.find(item => selectedLanes.includes(item.id));
    if (!lane) return false;
    removeClip(lane); return true;
  }, 5);
  // The parts list names a part's clips in order: "Attack - 1, then Attack - 2".
  const chainName = part => partClips(part).map((clip, i) => i === 0 || clip.source !== part.source ? clipName(clip) : sequenceName(modelOf(clip.source), clip.sequence)).reduce((a, b) => translate('{0}, then {1}').replace('{0}', () => a).replace('{1}', () => b));
  useEffect(() => { exposeTransferForTests(() => ({ recipe: recipeRef.current, selected, clip: at, mode, tune: tuning ? activeTune : null, transplant: tpDonor ? { ready: tpReady, building: tpBuilding, applied: tpShowsModel, options: tpOptions, sequence: tpSeq, error: tpBuilt?.key === tpKey ? tpBuilt.error || null : null, suggestion: activeRepairs, checked: selectedRepairs, resultKey: tpBuilt?.key, time: tpTime, suggestionError: tpBuilt?.key === tpKey ? tpBuilt.suggestionError || null : null, fit: tpReport?.fit || null, reasons: tpReport?.reasons || [], extras: tpReport?.extras || [], names: (tpShown?.model?.Sequences || []).map(s => s.Name), events: tpShown?.model?.EventObjects?.length || 0, emitters: tpReport?.counts?.emitters ?? null } : null })); return () => exposeTransferForTests(null); });
  const resultOptions = useMemo(() => [{ value: 'new', label: 'New animation' }, ...sequences.map((s, i) => ({ value: String(i), label: sequenceName(model, i), own: true }))], [sequences, model, doc.revision]);
  const selectFix = fix => { showNew(); select(fix.key); setPlaying(false); if (preview) setTime(preview.start + fix.time); };
  const deleteFix = fix => {
    if (tuning) {
      const part = ownTune.parts[fix.key];
      writeTune(withTunePart(ownTune,fix.key,{...part,fixes:part.fixes.filter((_,i)=>i!==fix.index)}));
      return;
    }
    const part = recipe.parts[fix.key]; if (part?.fixes) setPart(fix.key, { fixes: part.fixes.filter((_, i) => i !== fix.index) }); };
  // How long a moment fix lasts (ms either side of it): live once per frame while its band edge drags, one history step on release.
  const fixWidth = (fix, width, live) => {
    if (width == null) { endDrag(); return; }
    const widen = fixes => fixes.map((f, i) => i === fix.index ? { ...f, width } : f);
    if (tuning) { const part = ownTune.parts[fix.key]; if (part?.fixes) writeTune(withTunePart(ownTune, fix.key, { ...part, fixes: widen(part.fixes) }), live); return; }
    const base = recipeRef.current, part = base.parts[fix.key];
    if (!part?.fixes) return;
    const next = { ...base, parts: { ...base.parts, [fix.key]: { ...part, fixes: widen(part.fixes) } } };
    if (live) { sliderValue.current = next; slider.current.schedule(); return; }
    endDrag(); change(next);
  };
  const lacksTip = key => !donor ? 'Choose a model to take animation from first.' : `The donor has no ${transferPartLabel(feedsFrom(key))}.`;
  // The three modes are a segmented switch in the caption bar beside the title: Transplant first.
  const caption = <span className="xf-caption-title"><span>Transfer</span>
    <span className="xf-mode-switch" role="group" aria-label="Mode">
      <button type="button" data-hotkey="transfer:mode-transplant" data-hotkey-manual data-hotkey-label="Transplant mode" data-mode="transplant" aria-pressed={transplanting} title="Puts this model on the donor's skeleton with all the donor's animations." onClick={() => activateMode('transplant')}><b>Transplant</b><small>Whole skeleton</small></button>
      <button type="button" data-hotkey="transfer:mode-retarget" data-hotkey-manual data-hotkey-label="Retarget" data-mode="retarget" aria-pressed={mode === 'retarget'} title="Takes movement from the donor part by part onto this model's own bones." onClick={() => activateMode('retarget')}><b>Retarget</b><small>Pick parts</small></button>
      <button type="button" data-hotkey="transfer:mode-tune" data-hotkey-manual data-hotkey-label="Tune" data-mode="tune" aria-pressed={tuning} title="Change one of this model's animations and save over it" onClick={() => activateMode('tune')}><b>Tune</b><small>Edit an animation</small></button>
    </span></span>;
  return <ToolWindow title="Transfer" caption={caption} overlayClass="resource-editor transfer-xl" className="re-window xf-window" headerClass="re-caption" closeClass="re-caption-close" closeTitle="Close. Parts not added are lost." windowRef={dialog} onClose={onClose} unapplied={unapplied} after={picker && <LibraryPicker onPick={pickLibrary} onClose={() => setPicker(false)}/>} sectionProps={{'data-hotkey-prefix': 'transfer', 'data-hotkey-scope': 'transfer'}}>
    {!rigB.ok ? <div className="xf-problems" role="alert">{rigB.problems.map(text => <p key={text}>{text}</p>)}</div> : <>
      <div className="xf-body">
        <aside className="xf-from" aria-label="From">
          <b className="xf-heading">From</b>
          <div className="gf-tree xf-list" role="group" aria-label="Take animation from">
            {sourceRows.map(([id, label, tip, choose]) => id === 'self'
              ? <button key={id} data-source={id} data-hotkey="transfer:this-model" data-hotkey-manual data-hotkey-label="This model" className={'gf-row xf-row' + (donor?.id === id ? ' selected' : '')} aria-pressed={donor?.id === id} title={tip} onClick={choose}>This model</button>
              : <GameLibraryRow as="button" key={id} data-source={id} className={'gf-row xf-row' + (donor?.id === id ? ' selected' : '')} aria-pressed={donor?.id === id} title={tip} name={label} onClick={choose}/>)}
            <button data-hotkey="transfer:open-file" data-hotkey-manual data-hotkey-label="Open file..." className="gf-row xf-row xf-action" title="A model file. It is only read and does not open as a tab." onClick={openFile}>Open file...</button>
            <button data-hotkey="transfer:library" data-hotkey-manual data-hotkey-label="Library..." className="gf-row xf-row xf-action" title="A Warcraft III model from the game files." onClick={() => setPicker(true)}>Library...</button>
          </div>
          <b className="xf-heading">Animations</b>
          <div className="gf-tree xf-list xf-animations" role="group" aria-label="Donor animations">
            {donor ? (donor.model.Sequences || []).map((s, i) => { const other = transplanting && shownForm && !shownForm.sequences.includes(i), own = transplanting && Object.hasOwn(engineState.animations, String(s.Name || '').trim());
              return <GameLibraryRow as="button" key={i} data-animation={i} className={'gf-row xf-row' + (i === donorSeq ? ' selected' : '') + (other ? ' xf-other-form' : '')} aria-pressed={i === donorSeq} title={other ? translate('Other form. Not transferred.') : 'Play this animation in the donor view.'} name={sequenceName(donor.model, i) + (own ? ' •' : '')} onClick={() => setDonorSeqs(old => ({ ...old, [donor.id]: i }))}/>; })
              : <span className="xf-note xf-empty">Choose a model above.</span>}
          </div>
        </aside>
        <main className="xf-center">
          <div className="xf-stage">
            <section className="xf-view" aria-label="Donor">
              <div className="xf-caption">{tuning ? <span>This model</span> : donor ? <span translate="no">{nameOf(donor.id)}</span> : <span>Donor</span>}
                {donor && <button data-hotkey="transfer:mirror" data-hotkey-manual data-hotkey-label="Mirror" aria-pressed={transplanting ? shownMirror : donorMirror} disabled={!rigA?.ok} title="Swap left and right for this whole donor. On by itself when the two models hold their weapon in opposite hands." onClick={toggleMirror}>Mirror</button>}
                {donorForms.length > 1 && donorForms.map(form => <button key={form.key} data-form={form.number} aria-pressed={shownForm?.key === form.key} title={translate('The donor form to show and use.')} onClick={() => setDonorSeqs(old => ({ ...old, [donor.id]: form.stand }))}>{form.label ? translate(form.label) : translate('Form {0}').replace('{0}', String(form.number))}</button>)}
                {donor && rigA?.actors?.length > 1 && <>
                  <button data-hotkey="transfer:donor-both" data-hotkey-manual data-hotkey-label="Donor: Both" data-actor="both" aria-pressed={donorActor === 'both'} title={ACTORS[0][2]} onClick={() => chooseActor('both')}>Both</button>
                  <button data-hotkey="transfer:donor-rider" data-hotkey-manual data-hotkey-label="Donor: Rider" data-actor="seated" aria-pressed={donorActor === 'seated'} title={ACTORS[1][2]} onClick={() => chooseActor('seated')}>Rider</button>
                  <button data-hotkey="transfer:donor-mount" data-hotkey-manual data-hotkey-label="Donor: Mount" data-actor="walker" aria-pressed={donorActor === 'walker'} title={ACTORS[2][2]} onClick={() => chooseActor('walker')}>Mount</button>
                </>}</div>
              {tuning ? <DonorStage donor={compareDonor} keepView sequence={sequence} onSequence={onCompareSequence} poseConfig={null} onPartBones={onComparePart} path={comparePath} viewCamera={viewCamera.current}
                  sync={donorSync} notes={donorNotes} selectTitle="Edit an animation"/>
                : donor ? <DonorStage donor={donor} keepView={tuning} frameKey={tuning ? null : shownForm?.key ?? null} sequence={donorSeq} onSequence={onDonorSequence} poseConfig={transplanting ? null : donorPose} onPoseSelect={onDonorHandle} path={transplanting ? null : donorPath} viewCamera={viewCamera.current}
                  sync={donorSync} notes={donorNotes}/>
                : <><div className="xf-preview"><div className="xf-placeholder">Choose a model under From.</div>{(loading || message) && <div className="xf-overlay-note xf-message" role="status">{loading ? 'Loading model…' : message}</div>}</div>
                  <TransferViewStrip name="Donor view" donor playing={false} onPlay={noop} onReset={noop} playTitle="Play or pause the donor view." interval={[0, 1]} time={0} onSeek={noop} speed={100} onSpeed={noop} value="" options={[]} onChange={noop} selectTitle="The donor animation to look at and take from. The same choice as the Animations list." disabled/></>}
            </section>
            {transplanting ? <section className="xf-view" aria-label="Result">
              <div className="xf-caption"><span translate="no">{plainName(doc.name)}</span>
                <button data-hotkey="transfer:handles" data-hotkey-manual data-hotkey-label="Handles" aria-pressed={handlesShown} title="Show or hide the handles on this model, to watch the animation without them. Double-click a part of the model to show its handle." onClick={() => { setHandlesShown(v => !v); setPeek(null); }}>Handles</button></div>
              {!tpShowsModel && tpDonor && <MethodRow method={shownMethod} suggested={engineSuggestion ? methodOf(engineSuggestion.suggested, methodParts) : null} onMethod={chooseMethod}
                scope={methodScope} onScope={value => { setMethodScope(value); if (value === 'this' && engineAnimation && !engineOwn) setEngineChoice({ context: tpContext, value: { ...engineState, animations: { ...engineState.animations, [engineAnimation]: { ...engineState.base } } } }); }}
                animation={engineAnimation} more={moreItems} onMore={changeRepair} warnings={tpWarnings.map(([key, part]) => ({ key, label: translate(transferPartLabel(key)), reason: part.still ? translate('This part did not follow the donor.') : translate('The donor has no {0}. Keeps its own movement.').replace('{0}', () => translate(transferPartLabel(key)).toLowerCase()) }))} disabled={!methodParts.length}/>}
              <div className="xf-preview" data-transplant-view="" onPointerDownCapture={event => { const rect = event.currentTarget.getBoundingClientRect(); tpPointer.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }; }}>
                {tpShown && tpSeq >= 0 ? <Suspense fallback={<span className="xf-note">Loading preview…</span>}>
                  <GamePreview presentation="preview" resetViewButton={false} interactivePreview fitModel fitBox showGrid={false} showAxes={false} preserveCameraView cameraHandoff={resultHandoff} model={tpShown.model} revision={tpShown.own ? `own|${doc.revision}` : tpShowsModel ? `doc|${doc.revision}` : tpBuilt.key} textureAssets={tpAssets} modelPath={modelPath} teamColor={teamColor} sequenceIndex={tpSeq} time={tpTime} onTimeChange={setTpTime} playing={tpPlaying} onPlayingChange={setTpPlaying} playbackSpeed={tpSpeed} compareCamera={viewCamera.current}
                    cleanAnimationPreview emptyDragRotates transformMode="select" poseConfig={tpShowsModel || tpBuilding ? null : tpMarks} poseDocumentModel={tpShown.model} onPoseSelect={onTpHandle} onPartBones={tpShowsModel || tpBuilding ? undefined : onTpPart} onPoseCommit={noop} onCaptureReady={onResultCapture}/>
                </Suspense> : <div className="xf-placeholder">{!tpDonor ? 'Choose a model under From.' : tpBuilding ? 'Building…' : 'Loading preview…'}</div>}
                {tpChip && <PartChip chip={{ label: transferPartLabel(tpChip.key), x: tpChip.x, y: tpChip.y, avoid: tpChip.avoid, region: tpChip.region, value: tpEngines[tpChip.region] === 2 ? 2 : 1, weapon: tpChip.weapon, weaponValue: tpEngines.weapon === 2 ? 2 : 1, reason: tpChip.reason }}
                  onPick={choosePart} onClose={() => setTpChip(null)} sameAsAll={methodScope === 'this' && engineOwn ? sameAsAll : null}
                  frontLegs={frontLegChoice && /^leg/.test(tpChip.key) && (tpChip.reason || /2$/.test(tpChip.key)) ? <FrontLegs mirrorLegs={selectedRepairs.includes('mirrorLegs')} useArms={selectedRepairs.includes('useArms')} onChange={changeRepair}
                    legTiming={tpLegTiming} onLegTiming={value => setLegTiming({ context: tpContext, value })} labels={AUTO_FIX_LABELS}/> : null}/>}
                {tpDonor && tpBuilt?.key === tpKey && tpBuilt.error && <div className="xf-overlay-note" role="status">{tpBuilt.error}</div>}
                {tpDonor && tpShown && tpBuilding && <div className="xf-overlay-note xf-message" role="status" data-transplant-building="">Building…</div>}
              </div>
              <TransferViewStrip name="Result view" playing={tpPlaying} onPlay={() => setTpPlaying(v => !v)} onReset={() => capture.current?.resetView()} playTitle="Play or pause this view."
                interval={tpInterval || null} time={tpTime} onSeek={value => { setTpPlaying(false); setTpTime(value); }} speed={tpSpeed} onSpeed={setTpSpeed}
                value={tpSeq >= 0 ? String(tpSeq) : ''} options={tpOptionsList} onChange={value => { if (!tpDonor) { setTpTime(tpShown?.model?.Sequences?.[Number(value)]?.Interval?.[0] ?? 0); setOwnSeq(Number(value)); return; } const index = transplantSequence(tpDonor.model, tpShown.model, Number(value)); if (index >= 0) setDonorSeqs(old => ({ ...old, [tpDonor.id]: index })); }} disabled={!tpShown || tpSeq < 0}
                selectTitle="The donor animation to look at. The same choice as the Animations list."/>
            </section> : <section className="xf-view" aria-label="Result">
              <div className="xf-caption"><span translate="no">{plainName(doc.name)}</span>
                <button data-hotkey="transfer:handles" data-hotkey-manual data-hotkey-label="Handles" aria-pressed={handlesShown} title="Show or hide the handles on this model, to watch the animation without them. Double-click a part of the model to show its handle." onClick={() => { setHandlesShown(v => !v); setPeek(null); }}>Handles</button>
                {rigB.actors?.length > 1 && <>
                  <button data-hotkey="transfer:model-both" data-hotkey-manual data-hotkey-label="This model: Both" data-actor="both" aria-pressed={(recipe.base.actor || 'both') === 'both'} title={ACTORS[0][2]} onClick={() => chooseBaseActor('both')}>Both</button>
                  <button data-hotkey="transfer:model-rider" data-hotkey-manual data-hotkey-label="This model: Rider" data-actor="seated" aria-pressed={recipe.base.actor === 'seated'} title={OWN_RIDER_TIP} onClick={() => chooseBaseActor('seated')}>Rider</button>
                  <button data-hotkey="transfer:model-mount" data-hotkey-manual data-hotkey-label="This model: Mount" data-actor="walker" aria-pressed={recipe.base.actor === 'walker'} title={ACTORS[2][2]} onClick={() => chooseBaseActor('walker')}>Mount</button>
                </>}</div>
              {!tuning && methodLimbs.length > 0 && <MethodRow method={rtMethod} suggested={rtSuggested} onMethod={chooseRtMethod}/>}
              <div className="xf-preview" onPointerDownCapture={event => { const rect = event.currentTarget.getBoundingClientRect(); rtPointer.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }; aimDown(event); }} onPointerMoveCapture={aimMove} onPointerUpCapture={aimUp} onPointerCancelCapture={aimUp}>
                {preview && <Suspense fallback={<span className="xf-note">Loading preview…</span>}>
                  <GamePreview presentation="preview" resetViewButton={false} interactivePreview fitModel fitSequenceExtent fitBox showGrid={false} showAxes={false} preserveCameraView cameraHandoff={resultHandoff} model={preview.model} revision={preview.shape} textureAssets={textureAssets} modelPath={modelPath} teamColor={teamColor} sequenceIndex={viewSeq ?? preview.sequenceIndex} {...(syncViews ? { time, playing: false, syncPlayback: true, playbackRunning: playing } : { time, onTimeChange: setTime, playing, onPlayingChange: setPlaying, playbackSpeed: resultSpeed })} liveNodeTracks={liveTracks} compareCamera={viewCamera.current}
                    cleanAnimationPreview emptyDragRotates transformMode="select" poseConfig={viewSeq == null ? resultPose : null} poseDocumentModel={preview.model} onPoseSelect={onResultHandle} onPartBones={viewSeq == null ? onResultPart : undefined} onPoseCommit={noop} onCaptureReady={onResultCapture} overlayPaths={viewSeq == null ? resultOverlay : undefined}/>
                </Suspense>}
                {outcome.error && <div className="xf-overlay-note" role="status">{outcome.error}</div>}
                {rtChip && <PartChip chip={{ label: transferPartLabel(rtChip.key), x: rtChip.x, y: rtChip.y, avoid: rtChip.avoid, region: rtChip.key, value: partMethod(rtChip.key, recipe.parts[rtChip.key]) === 'B' ? 2 : 1 }}
                  onPick={(key, value, both) => setPartMethods(both && /^(arm|leg)[LR]/.test(key) ? methodLimbs.filter(other => other.slice(0, 3) === key.slice(0, 3)) : [key], value === 2 ? 'B' : 'A')} onClose={() => setRtChip(null)}/>}
              </div>
              <TransferViewStrip name="Result view" playing={playing} onPlay={() => setPlaying(v => !v)} onReset={() => capture.current?.resetView()} playTitle={syncViews ? 'Play or pause both views.' : 'Play or pause this view.'}
                interval={shownInterval} time={time} onSeek={value => { setPlaying(false); setTime(value); }} speed={resultSpeed} onSpeed={setResultSpeed}
                value={tuning ? String(sequence) : viewSeq == null ? 'new' : String(viewSeq)} options={tuning ? resultOptions.slice(1) : resultOptions} onChange={value => tuning ? chooseTuneSequence(Number(value)) : value === 'new' ? showNew() : showOwn(Number(value))} disabled={!preview}
                selectTitle={tuning ? 'Edit an animation' : "What this view shows: the new animation, or one of this model's own animations to look at. Looking never changes the Body animation or the parts."}/>
            </section>}
          </div>
          {!transplanting && <TransferTimeline length={axis} time={viewSeq == null ? time0 - (preview?.start || 0) : 0} onSeek={t => { setPlaying(false); if (preview) setTime(preview.start + t); }} dimmed={viewSeq != null} onUse={showNew}
            bodyLane={bodyLane} lanes={lanes} limitClips={tuning} selectedLanes={selectedLanes} onLaneSelect={selectLane} onLaneChange={changeLane} onLaneRemove={removeClip} onFixSelect={selectFix} onFixDelete={deleteFix} onFixWidth={fixWidth} fixKey={selected}
            readout={`${preview && viewSeq == null ? ((time0 - preview.start) / 1000).toFixed(2) : '0.00'} s`}/>}
        </main>
        {transplanting ? <aside className="xf-controls xf-transplant" aria-label="Transplant">
          {tpReport?.fit === 'poor' && <div className="xf-poor" role="status"><b>Poor fit</b>{tpReport.reasons.map(text => <p key={text} className="xf-note xf-reason">{text}</p>)}</div>}
          <label className="xf-check" title={SOUNDS_TIP}><input data-hotkey="transfer:sounds" data-hotkey-manual data-hotkey-label="Sounds" type="checkbox" checked={tpSettings.sounds} onChange={event => setTp({ sounds: event.target.checked })}/> Sounds</label>
          <label className="xf-check" title={EFFECTS_TIP}><input data-hotkey="transfer:effects" data-hotkey-manual data-hotkey-label="Effects" type="checkbox" checked={tpSettings.effects} onChange={event => setTp({ effects: event.target.checked })}/> Effects</label>
          {tpReport?.extras?.length > 0 && <>
            <b className="xf-heading">Keep</b>
            <div className="gf-tree xf-list xf-features" role="group" aria-label="Keep">
              {tpReport.extras.map(extra => <label key={extra.id} className="gf-row xf-feature" title={KEEP_TIP} data-keep={extra.id}>
                <input type="checkbox" aria-label={translate('Keep {0}').replace('{0}', () => extra.name)} checked={tpSettings.keep.includes(extra.id)} onChange={event => keepExtra(extra.id, event.target.checked)}/>
                <span className="xf-feature-name" translate="no">{extra.name}</span>
              </label>)}
            </div>
          </>}
          {!tpDonor && <p className="xf-note">Choose where the animation comes from.</p>}
        </aside> : <aside className="xf-controls" aria-label="Parts">
          {!tuning && <><div className="preset-bar xf-setup-bar">
            <div className="preset-bar-main">
              <button type="button" data-hotkey="transfer:setup-save" data-hotkey-manual data-hotkey-label="Save setup" aria-expanded={naming} disabled={!taken.length} title="Keeps the taken parts and their settings as a setup, or writes it to a file to share. Load it on any model." onClick={() => { setLoadMenu(false); setNaming(open => !open); }}>Save as…</button>
              <button type="button" data-hotkey="transfer:setup-load" data-hotkey-manual data-hotkey-label="Load setup" aria-expanded={loadMenu} title="Uses a saved setup on this model: its donors open again, parts and animations are matched by name." onClick={() => { setNaming(false); setLoadMenu(open => !open); }}>Load from…</button>
            </div>
            {naming && <PresetNameRow domain="transfer" name={setupName} onName={setSetupName} onSave={saveSetup} onSaveFile={saveSetupFile} onClose={() => setNaming(false)}/>}
            {loadMenu && <div className="gf-tree xf-list xf-setups" role="group" aria-label="Saved setups">
              {setups.map(item => <div key={item.name} className="gf-row xf-setup-row"><button type="button" className="xf-part-name" title="Use this setup." onClick={() => applySetup(item)}><span translate="no">{item.name}</span></button><button type="button" className="preset-bar-delete" aria-label="Delete this setup" title="Deletes this saved setup." onClick={() => deleteSetup(item.name)}>×</button></div>)}
              <button type="button" className="gf-row xf-row xf-action" onClick={loadSetupFile}>Load from file…</button>
            </div>}
            {setupStatus && <div className="preset-bar-status" role="status">{setupStatus}</div>}
          </div>
          <label className="xf-field" title="This model's own animation under everything. Parts that are not taken keep moving as it does.">Body animation <select data-hotkey="transfer:body-animation" data-hotkey-manual data-hotkey-label="Body animation" aria-label="Body animation" value={recipe.base.sequence} onChange={event => setBase(Number(event.target.value))}>{sequences.map((s, i) => <option key={i} value={i} translate="no">{sequenceName(model, i)}</option>)}</select></label>
          <div className="xf-row-buttons">
            <button data-hotkey="transfer:take-whole-body" data-hotkey-manual data-hotkey-label="Take whole body" disabled={!rigA?.ok || donorSeq < 0 || !whole.parts.length} title="Take every part both models have from the animation the donor view shows." onClick={takeWhole}>Take whole body</button>
            <button data-hotkey="transfer:clear-all" data-hotkey-manual data-hotkey-label="Clear all" disabled={!Object.keys(recipe.parts).length} title="Remove every taken part." onClick={clearAll}>Clear all</button>
            <button data-hotkey="transfer:add-after" data-hotkey-manual data-hotkey-label="Add after" disabled={!canAddAfter} title="Plays the donor view's animation after what is already taken, for the same parts." onClick={addAfter}>Add after</button>
          </div>
          </>}
          {wholeReason && <p className="xf-note xf-reason" role="status">{wholeReason}</p>}
          <div className="gf-tree xf-list xf-parts" role="group" aria-label="Parts list">
            {tuning && <div className={'gf-row xf-part xf-all' + (selected === 'all' ? ' selected' : '')}><button data-part="all" data-hotkey="transfer:tune-all-parts" data-hotkey-manual data-hotkey-label="All parts" aria-pressed={selected === 'all'} className="xf-part-name" title="Set Sync for every part that follows All." onClick={() => select('all')}>All parts</button></div>}
            {!tuning && <div className={'gf-row xf-part xf-all' + (allMode ? ' selected' : '')}><button data-part="all" data-hotkey="transfer:all-taken-parts" data-hotkey-manual data-hotkey-label="All taken parts" aria-pressed={allMode} disabled={!taken.length} className="xf-part-name" title="Change every taken part at once." onClick={() => select('all')}>All taken parts</button></div>}
            {chipOrder(Object.keys(rigB.parts).filter(key => rigB.parts[key].kind !== 'plate')).flatMap(key => [key, ...Object.keys(rigB.parts).filter(other => rigB.parts[other].limb === key)]).map(key => {
              const part = effective.parts[key], lacks = !part && donorLacks(key), isPlate = rigB.parts[key].kind === 'plate';
              if (tuning) return <div key={key} className={'gf-row xf-part' + (isPlate ? ' xf-plate' : '') + (selected === key ? ' selected' : '')}>
                <button data-part={key} data-hotkey={'transfer:tune-part-' + key} data-hotkey-manual data-hotkey-label={partLabel(key)} aria-pressed={selected === key} className="xf-part-name" title={isPlate ? 'A plate over this limb. Double-click it on the model or drag its dot.' : undefined} onClick={() => select(key)}><span translate={isPlate ? 'no' : undefined}>{partLabel(key)}</span>
                  <small>{part ? translate('From {0}').replace('{0}', () => sequenceName(modelOf(part.source), part.sequence)) : activeTune?.parts[key] ? 'Edited' : ''}</small>
                </button></div>;
              return <div key={key} className={'gf-row xf-part' + (selected === key ? ' selected' : '')}>
                <input type="checkbox" data-part-switch={key} aria-label={`Take ${transferPartLabel(key)}`} checked={!!part} disabled={lacks} title={part ? 'Taken. Switch off to remove it.' : lacks ? lacksTip(key) : 'Take this part from the animation the donor view shows.'} onChange={event => event.target.checked ? take(key) : remove([key])}/>
                <button data-part={key} aria-pressed={selected === key} className="xf-part-name" title={part ? `Taken from ${chainName(part)}.` : holders.has(key) ? 'Keeps its hand on the weapon.' : 'Select this part.'} onClick={() => select(key)}>{transferPartLabel(key)}{part ? <small translate="no">{chainName(part)}</small> : holders.has(key) && <small className="xf-holds">holds the weapon</small>}</button>
              </div>;
            })}
            {tuning && <div className={'gf-row xf-part xf-all xf-swing-head' + (selected === 'swing' ? ' selected' : '')}><button data-part="swing" data-hotkey="transfer:tune-swing" data-hotkey-manual data-hotkey-label="Swing" aria-pressed={selected === 'swing'} className="xf-part-name" title="Bones marked as a ball or a chain swing with the animation. Choose this, then double-click a part of the model to mark it." onClick={() => select('swing')}>Swing</button></div>}
            {tuning && swingRows.map(id => <div key={'swing:' + id} className={'gf-row xf-part xf-plate' + (swingId === id ? ' selected' : '')}>
              <button data-part={'swing:' + id} aria-pressed={swingId === id} className="xf-part-name" onClick={() => select('swing:' + id)}><span translate="no">{boneName(id)}</span>
                <small>{marks[id]?.kind === 'ball' ? 'Ball' : marks[id]?.kind === 'chain' ? 'Chain' : ''}</small></button></div>)}
          </div>
          {gripKeys.length + tuneGripKeys.length > 0 && <SharedCheck data-hotkey="transfer:both-hands" data-hotkey-manual data-hotkey-label="Both hands on the weapon" label="Both hands on the weapon" title="The other hand stays on the weapon where it holds it." values={[...gripKeys.map(key => effective.parts[key].grip ?? true), ...tuneGripKeys.map(key => ownTune.parts[key]?.grip !== false)]} onChange={setGrip}/>}
          {!tuning && features.length > 0 && <Section className="xf-features-box" hotkeyId="Own features" defaultOpen={false} title={translate('Own features ({0})').replace('{0}', () => String(features.length))} note={keptCount ? translate('{0} kept').replace('{0}', () => String(keptCount)) : null}>
            <div className="gf-tree xf-list xf-features" role="group" aria-label="Own features">
              {features.map(feature => {
                const on = !!effective.parts[feature.part], label = translate(transferPartLabel(feature.part)), kept = !!recipe.features?.[feature.id]?.keep;
                const tip = on ? translate(FEATURE_TIP) + (feature.body ? ' ' + translate(FEATURE_BODY_TIP) : '') : translate('Take {0} first.').replace('{0}', () => label);
                const size = feature.joints.length === 1 ? translate('{0} · 1 bone').replace('{0}', () => label) : translate('{0} · {1} bones').replace('{0}', () => label).replace('{1}', () => String(feature.joints.length));
                return <label key={feature.id} className={'gf-row xf-feature' + (on ? '' : ' xf-off')} title={tip} data-feature={feature.id} translate="no"
                  onPointerEnter={() => setHoverFeature(feature.id)} onPointerLeave={() => setHoverFeature(null)} onFocus={() => setHoverFeature(feature.id)} onBlur={() => setHoverFeature(null)}>
                  <input type="checkbox" aria-label={translate('Keep {0}\'s own movement').replace('{0}', () => feature.name)} checked={kept} disabled={!on} onChange={event => keepFeature(feature.id, event.target.checked)}/>
                  <span className="xf-feature-name">{feature.name}</span><small>{size}</small>
                </label>;
              })}
            </div>
          </Section>}
          {allMode ? <div className="xf-part-controls" role="group" aria-label="All taken parts">
            <div className="xf-part-title"><b>All taken parts{at > 0 && targets.length > 0 && <small className="xf-clip-name" translate="no">{sequenceName(modelOf(clipOfPart(effective.parts[targets[0]], at).source), clipOfPart(effective.parts[targets[0]], at).sequence)}</small>}</b></div>
            {slidersFor(false)}
            {legsTaken.length > 0 && <label className="xf-check" title="Keeps each foot on the donor foot's path, scaled to the leg, so a planted foot stays on the ground. Works when Hips come from the same animation."><input data-hotkey="transfer:keep-foot" data-hotkey-manual data-hotkey-label="Keep foot on the ground" type="checkbox" checked={legsTaken.every(key => effective.parts[key].plant !== false)} onChange={event => setParts(legsTaken, { plant: event.target.checked })}/> Keep foot on the ground</label>}
            <SharedCheck data-hotkey="transfer:own-range" data-hotkey-manual data-hotkey-label="Stay in own range" label="Stay in own range" title={RANGE_TIP} values={taken.map(key => effective.parts[key].range > 0)} onChange={on => setParts(taken, { range: on ? 1 : 0 })}/>
            {armKeys.length > 0 && <SharedCheck data-hotkey="transfer:avoid-body" data-hotkey-manual data-hotkey-label="Keep arm out of the body" label="Keep arm out of the body" title={AVOID_TIP} values={armKeys.map(key => effective.parts[key].avoid > 0)} onChange={on => setParts(armKeys, { avoid: on ? 1 : 0 })}/>}
            <Section className="xf-timing" title="Timing" defaultOpen={false}>{slidersFor(true)}</Section>
          </div> : selectedTaken ? <div className="xf-part-controls" role="group" aria-label={transferPartLabel(selected)}>
            <div className="xf-part-title"><b>{transferPartLabel(selected)}{at > 0 && <small className="xf-clip-name" translate="no">{sequenceName(modelOf(selectedClip.source), selectedClip.sequence)}</small>}</b>
              {kind === 'limb' && <button data-hotkey="transfer:other-side" data-hotkey-manual data-hotkey-label="Other side" aria-pressed={!!selectedTaken.flip} disabled={!donor || !rigA?.parts?.[feedsFrom(selected, !selectedTaken.flip)]} title="Take this part from the donor's other side: this left arm does what their right arm does." onClick={() => setPart(selected, { flip: !selectedTaken.flip })}>Other side</button>}</div>
            {donor && !sameClip && at === 0 && (selectedTaken.source !== donor.id || selectedTaken.sequence !== donorSeq) && <button data-hotkey="transfer:take-from" data-hotkey-manual data-hotkey-label="Take from the donor view" disabled={donorLacks(selected) || donorSeq < 0} title="Take this part from the animation the donor view shows now." onClick={() => take(selected)}>Take from <span translate="no">{nameOf(donor.id)} - {sequenceName(donor.model, donorSeq)}</span></button>}
            {kind === 'limb' && at === 0 && aimControls}
            {slidersFor(false)}
            {weapon && <>
              <label className="xf-check" title="Lifts the arm where the weapon would go into the ground."><input data-hotkey="transfer:weapon-above-ground" data-hotkey-manual data-hotkey-label="Keep weapon above the ground" type="checkbox" checked={selectedTaken.clear ?? true} onChange={event => setPart(selected, { clear: event.target.checked })}/> Keep weapon above the ground</label>
              {donorWeapon && <label className="xf-check" title="Turns the weapon so it points the way the donor's weapon points."><input data-hotkey="transfer:point-weapon" data-hotkey-manual data-hotkey-label="Point weapon like theirs" type="checkbox" checked={aimEffective} onChange={event => setPart(selected, { aim: event.target.checked ? 1 : 0 })}/> Point weapon like theirs</label>}
            </>}
            {/^leg/.test(selected) && kind === 'limb' && <label className="xf-check" title="Keeps the foot on the donor foot's path, scaled to this leg, so a planted foot stays on the ground. Works when Hips come from the same animation."><input data-hotkey="transfer:keep-foot" data-hotkey-manual data-hotkey-label="Keep foot on the ground" type="checkbox" checked={selectedTaken.plant !== false} onChange={event => setPart(selected, { plant: event.target.checked })}/> Keep foot on the ground</label>}
            <label className="xf-check" title={RANGE_TIP}><input data-hotkey="transfer:own-range" data-hotkey-manual data-hotkey-label="Stay in own range" type="checkbox" checked={selectedTaken.range > 0} onChange={event => setPart(selected, { range: event.target.checked ? 1 : 0 })}/> Stay in own range</label>
            {/^arm/.test(selected) && kind === 'limb' && <label className="xf-check" title={AVOID_TIP}><input data-hotkey="transfer:avoid-body" data-hotkey-manual data-hotkey-label="Keep arm out of the body" type="checkbox" checked={selectedTaken.avoid > 0} onChange={event => setPart(selected, { avoid: event.target.checked ? 1 : 0 })}/> Keep arm out of the body</label>}
            <Section className="xf-timing" title="Timing" defaultOpen={false}>{slidersFor(true)}</Section>
            {tuning && <>{bends}<button data-hotkey="transfer:use-own-motion" data-hotkey-manual data-hotkey-label="Use own motion" title="Drop the taken movement and go back to this animation's own" onClick={() => remove([selected])}>Use own motion</button></>}
          </div> : tuning ? tuneAllControls || swingControls || ownControls : <p className="xf-note">{!donor ? 'Choose where the animation comes from.' : selected && selected !== 'all' ? 'Switch the part on to take it.' : 'Click a part on the donor to take it, or Take whole body.'}</p>}
          {tuning && selectedPart && <button data-hotkey="transfer:reset-part" data-hotkey-manual data-hotkey-label="Reset part" title="Remove every change to this part" onClick={() => writeTune(withTunePart(ownTune, selected, null))}>Reset part</button>}
        </aside>}
      </div>
      {transplanting ? <footer className="xf-footer">
        {tpShowsModel && <span className="xf-added" role="status">Transplanted</span>}
        <span className="xf-spacer"/>
        <button disabled={tpWorking} onClick={onClose} title="Close">Cancel</button>
        <button data-hotkey="transfer:transplant" data-hotkey-manual data-hotkey-label="Transplant" className="xf-add" disabled={tpWorking || !tpReady || doc.readOnly} title="Puts this model on the donor's skeleton with all the donor's animations. One Undo restores it." onClick={transplantNow}>{tpWorking ? 'Transplanting…' : 'Transplant'}</button>
      </footer> : tuning ? <footer className="xf-footer">
        {saved === sequence && <span className="xf-added" role="status">Saved</span>}
        <span className="xf-spacer"/>
        <button data-hotkey="transfer:tune-cancel" data-hotkey-manual data-hotkey-label="Cancel" onClick={onClose}>Cancel</button>
        <button data-hotkey="transfer:tune-save" data-hotkey-manual data-hotkey-label="Save" className="xf-add" disabled={!built || !tuneUnsaved(sequence, ownTune) || doc.readOnly} title={translate('Save over {0}. Undo brings the old one back.').replace('{0}', () => sequenceName(model, sequence))} onClick={saveTune}>Save</button>
      </footer> : <footer className="xf-footer">
        <label className="xf-name" title="Name of the new animation.">Name <input data-hotkey="transfer:name" data-hotkey-manual data-hotkey-label="Animation name" aria-label="Name" value={shownName} maxLength={79} onChange={event => setName(event.target.value)}/></label>
        {added && <span className="xf-added" role="status">{added.count ? `Added ${added.count} animations` : <>Added <span translate="no">{added.name}</span></>}</span>}
        <span className="xf-spacer"/>
        <button disabled={adding} onClick={onClose} title="Close. Parts not added are lost.">Cancel</button>
        <label className="xf-check xf-keep-own" title="On: Add all adds only the animations this model does not have. Off: an animation of the same name is replaced."><input data-hotkey="transfer:keep-own" data-hotkey-manual data-hotkey-label="Keep own animations" type="checkbox" checked={keepOwn} disabled={adding} onChange={event => setKeepOwn(event.target.checked)}/> Keep own animations</label>
        <button data-hotkey="transfer:add-all" data-hotkey-manual data-hotkey-label="Add all" className="xf-add-all" disabled={adding || !plan.clips.length || doc.readOnly || !built} title={addAllTip} onClick={addAll}>{adding ? 'Adding…' : <>{translate('Add all')} <span translate="no">({plan.clips.length})</span></>}</button>
        <button data-hotkey="transfer:add-animation" data-hotkey-manual data-hotkey-label="Add animation" className="xf-add" disabled={adding || !built || !taken.length || doc.readOnly} title="Add the result to this model as a new animation. One Undo removes it." onClick={add}>Add animation</button>
      </footer>}
    </>}
  </ToolWindow>;
}
