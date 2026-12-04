import PoseControls from './PoseControls.jsx';
import { Coordinate } from './EditorControls.jsx';
import useDismiss from './useDismiss.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { allNodes, sampleNodeMatrices } from '../src/animation.js';
import { translate } from '../src/localization.js';
import { nodeKind } from '../src/editor-commands.js';
import {
  applyMovementPose, applyMovementTransform, constrainMovementVector, globalMovementView,
  movementControllerType, movementPlaneAxis, movementProperties, movementRestricted,
  setMovementBezierHandles, setMovementControllerType, setMovementHermiteCurve,
} from '../src/movement.js';
import { movementSelectionSummary } from '../src/movement-selection.js';
import { poseControlPoint, poseNodeControl, withPoseResult, poseNodeConstraints, samplePoseChain, solvePoseLimb, solvePoseNode } from '../src/pose-ik.js';
import { applyPortraitModelTransform } from '../src/portrait-model-control.js';
import { rigNodeListGroups, rigNodeListKind } from '../src/rig-node-order.js';
import { viewportAppearanceOptions } from '../src/preferences.js';
import { readableTextColor } from './theme.js';
import './movement.css';
import ModernIcon from './ModernIcon.jsx';
import BoneToolIcon from './BoneToolIcon.jsx';
import SidebarSection from './SidebarSection.jsx';
import EmitterVisibility from './EmitterVisibility.jsx';
import { addAnimationSequence } from './sequence-actions.js';
import { movementNodeSelection } from './movement-overlay.js';

const titles = { move: 'Move', rotate: 'Rotate', scale: 'Scale' };
const icons = { select: 'sb_select', move: 'sb_bonemove', rotate: 'sb_bonerot', scale: 'sb_bonescale' };
const labels = { Bones: 'Bone', Helpers: 'Helper Bone', Attachments: 'Ref Node', Lights: 'Light', ParticleEmitters: 'Particle Emitter', ParticleEmitters2: 'Particle Emitter', ParticleEmitterPopcorns: 'Popcorn Emitter', RibbonEmitters: 'Ribbon Emitter', EventObjects: 'Event Object', CollisionShapes: 'Collision Shape' };
const lockNames = ['Translation', 'Rotation', 'Scaling'];
const controllerOptions = [['Non-Interp', 0], ['Linear', 1], ['Bezier', 3], ['Hermite', 2]];
const formatted = value => Number.isFinite(value) ? String(Number(value.toFixed(4))) : '';
const vectorText = value => Array.from(value || []).map(number => Number(number.toFixed(5))).join(', ');

function curvePath({ tension, continuity, bias }) {
  const startTangent = (1 - tension) * (1 - continuity) * (1 - bias);
  const endTangent = (1 - tension) * (1 + continuity) * (1 + bias);
  return Array.from({ length: 41 }, (_, index) => {
    const t = index / 40, t2 = t * t, t3 = t2 * t;
    const value = (t3 - 2 * t2 + t) * startTangent + (-2 * t3 + 3 * t2) + (t3 - t2) * endTangent;
    return `${index ? 'L' : 'M'}${8 + t * 84},${47 - value * 36}`;
  }).join(' ');
}



export default function MovementController({ cameraPanel = null, vanilla = false, motionPath = false, onMotionPath, objectDisplay, onObjectDisplay, poseConfig, onPoseChange, onPoseSelect, model, revision = 0, sequenceIndex = -1, time = 0, selectedNodeIds = [], selectionByGeoset = {}, onSelectNodes, onEdit, onVertexTransform, onPlayingChange, transformMode = 'move', onTransformMode, transformSpace = 'world', onTransformSpace, onOpenNodeManager, onOpenEmitter, globalSeqId = null, onTimelineChange, onSeek, highlightKeyframes = false, onHighlightKeyframes, highlightChain = false, onHighlightChain, preferences, disabled = false, restPose = false, workplaneEnabled = false, onWorkplaneEnabled, workplane = 'xy', onWorkplane, restrictions = {}, onRestrictions, portraitMode = false, controlModel = false, portraitCameraIndex = 0, onPortraitCameraIndex, onPortraitNew, onPortraitUpdate, onDeleteNode, onRenameNode, onBillboarded, onCreateRigNode, onAttach, onDetach, onSoftBind, onHardBind, onDetachVertices, onAttachemator, onBoneNamer, attachActive = false, createOpen = false, onCreateOpen, canDeleteNode = false, canAttach = false, canDetach = false, canBind = false, wiggleActive = false, onWiggle }) {
  const [values, setValues] = useState([0, 0, 0]), [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [curveOpen, setCurveOpen] = useState(false), [curve, setCurve] = useState({ tension: 0, continuity: 0, bias: 0 });
  const [incoming, setIncoming] = useState(''), [outgoing, setOutgoing] = useState('');
  const [nameText, setNameText] = useState(''), cancelName = useRef(false), createAnchor = useRef(null);
  // Shift adds and Ctrl removes, the same as clicking objects in the preview.
  const listKeys = useRef({ shift: false, ctrl: false });
  const nodes = useMemo(() => allNodes(model), [model, revision]);
  const nodeGroups = useMemo(() => rigNodeListGroups(model), [model, revision]);
  const selected = nodes.filter(node => selectedNodeIds.includes(node.ObjectId));
  const selectedBone = selected.length === 1 && model.Bones?.some(bone => bone.ObjectId === selected[0].ObjectId) ? selected[0] : null;
  useEffect(() => setNameText(selected.length === 1 ? selected[0].Name || '' : ''), [selected.length, selected[0]?.ObjectId, selected[0]?.Name, revision]);
  useEffect(() => {
    const keys = event => { listKeys.current = { shift: !!event.shiftKey, ctrl: !!(event.ctrlKey || event.metaKey) }; };
    const reset = () => { listKeys.current = { shift: false, ctrl: false }; };
    addEventListener('keydown', keys, true); addEventListener('keyup', keys, true); addEventListener('blur', reset);
    return () => { removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true); removeEventListener('blur', reset); };
  }, []);
  useDismiss(createOpen, [createAnchor], () => onCreateOpen?.(false), {claimEscape:true, escapePriority:-10});
  const frame = Math.round(time), globalDomain = !restPose && Number.isInteger(globalSeqId) && globalSeqId >= 0;
  const editSequenceIndex = restPose || globalDomain ? -1 : sequenceIndex >= 0 ? sequenceIndex : (model.Sequences || []).findIndex(item => frame >= item.Interval[0] && frame <= item.Interval[1]);
  // A global sequence is measured as the preview shows it: other animation frozen.
  const globalView = useMemo(() => globalDomain && model.GlobalSequences?.[globalSeqId] > 0 ? globalMovementView(model, globalSeqId) : null, [model, revision, globalDomain, globalSeqId]);
  const summary = useMemo(() => movementSelectionSummary(globalView?.model ?? model, selectedNodeIds, selectionByGeoset, { time: frame, sequenceIndex: globalView?.sequenceIndex ?? editSequenceIndex, restPose }), [model, globalView, revision, selectedNodeIds, selectionByGeoset, frame, editSequenceIndex, restPose]);
  const editableNodes = !disabled && selected.length > 0 && (restPose || editSequenceIndex >= 0 || !!globalView);
  const poseTarget = !restPose && !globalDomain && poseConfig?.enabled && poseConfig.target;
  const connected = poseTarget && poseNodeControl(model, poseConfig, poseTarget, 'move').joints.length > 0;
  const coordinateCenter = useMemo(() => connected ? poseControlPoint(model, poseConfig, poseTarget.id, sampleNodeMatrices(model, frame, editSequenceIndex, frame)).toArray() : summary.center, [connected, model, revision, poseConfig, poseTarget, frame, editSequenceIndex, summary.center]);
  const blocked = mode => poseTarget && mode !== 'select' ? poseTarget.kind === 'bend' && mode === 'scale' || movementRestricted((poseTarget.kind === 'endpoint' || connected) && mode === 'move' || poseTarget.kind === 'bend' ? 'rotate' : mode, restrictions) : movementRestricted(mode, restrictions) || restPose && mode !== 'move' && mode !== 'select';
  const normalAxis = workplaneEnabled ? movementPlaneAxis(workplane) : -1;
  const controllerMode = connected && transformMode === 'move' ? 'rotate' : movementProperties[transformMode] ? transformMode : null;
  const controllerProperty = controllerMode ? movementProperties[controllerMode] : null;
  const controllerType = useMemo(() => selected.length && controllerMode ? movementControllerType(model, selectedNodeIds, controllerMode) : null, [model, revision, selectedNodeIds, selected.length, controllerMode]);
  const selectedKey = selected.length === 1 && controllerProperty ? selected[0][controllerProperty]?.Keys?.find(key => key.Frame === frame) : null;

  useEffect(() => { setValues(transformMode === 'scale' ? [1, 1, 1] : [0, 0, 0]); setError(''); }, [transformMode, restPose]);
  useEffect(() => { setIncoming(vectorText(selectedKey?.InTan || selectedKey?.Vector)); setOutgoing(vectorText(selectedKey?.OutTan || selectedKey?.Vector)); }, [selectedKey, revision, controllerType]);

  const poseResult = useRef(null);
  const run = (label, mutate, globalEdit = false) => {
    if (disabled || globalDomain && !globalEdit) return false;
    setError(''); onPlayingChange?.(false); poseResult.current = null;
    try {
      let cause;
      const result = onEdit?.(label, restPose ? ['Nodes', 'PivotPoints'] : ['Nodes'], current => { try { return mutate(current); } catch (failure) { cause = failure; throw failure; } });
      if (cause) throw cause;
      // The document returns false for a valid no-op (for example, changing
      // T/C/B on a single constant key). Only thrown validation failures are errors.
      if (result === false) return true;
      if (poseResult.current) onPoseChange?.(withPoseResult(poseConfig, poseResult.current));
      return true;
    } catch (cause) { setError(cause.message); return false; }
  };
  const options = { restPose, workplaneEnabled, workplane, restrictions };
  const transform = (current, change) => {
    if (globalDomain) return applyMovementTransform(current, selectedNodeIds, frame, -1, { ...change, globalSeqId });
    if (poseTarget && selected.length === 1) {
      const chain = poseConfig.chains.find(item => item.key === poseTarget.key);
      const id = poseTarget.kind === 'body' ? poseConfig.body : poseTarget.kind === 'node' ? poseTarget.id : chain?.end;
      let result;
      if (chain && change.mode === 'move') {
        const pose = samplePoseChain(current, chain, frame, editSequenceIndex);
        result = solvePoseLimb(current, chain, frame, editSequenceIndex, pose.end.clone().add({ x: change.values[0], y: change.values[1], z: change.values[2] }), { config: poseConfig, restrictions });
      } else result = solvePoseNode(current, id, poseNodeConstraints(current, poseConfig, id, change.mode), frame, editSequenceIndex, { ...change, control: poseNodeControl(current, poseConfig, poseTarget, change.mode) });
      const applied = applyMovementPose(current, result.changes, frame, editSequenceIndex, restrictions);
      if (applied) poseResult.current = result;
      return applied;
    }
    return controlModel && ['move', 'rotate'].includes(change.mode)
      ? applyPortraitModelTransform(current, selectedNodeIds, frame, editSequenceIndex, change)
      : applyMovementTransform(current, selectedNodeIds, frame, editSequenceIndex, change);
  };
  const commitPosition = (index, value) => {
    if (!coordinateCenter || blocked('move')) return;
    const translation = [0, 0, 0]; translation[index] = value - coordinateCenter[index];
    if (summary.source === 'nodes') run(controlModel ? 'Control Model' : restPose ? 'Move rest-pose pivots' : 'Move bones and nodes', current => transform(current, { ...options, mode: 'move', space: 'world', values: translation }), true);
    else if (restPose && onVertexTransform) { onPlayingChange?.(false); onVertexTransform({ translation: constrainMovementVector(translation, options), selections: selectionByGeoset }); }
  };
  const coordinateValues = ['rotate', 'scale'].includes(transformMode) ? values : coordinateCenter;
  const coordinateDisabled = index => disabled || transformMode !== 'rotate' && index === normalAxis || !coordinateValues || (['move', 'select'].includes(transformMode) ? blocked('move') || !summary.center || (summary.source === 'nodes' ? !editableNodes : !restPose || !onVertexTransform) : !editableNodes || blocked(transformMode));
  const commitCoordinate = (index, value) => {
    if (['move', 'select'].includes(transformMode)) return commitPosition(index, value);
    const transformValues = transformMode === 'scale' ? [1, 1, 1] : [0, 0, 0];
    transformValues[index] = value;
    setValues(previous => previous.map((entry, i) => i === index ? value : entry));
    if (!blocked(transformMode)) run(controlModel ? 'Control Model' : `${titles[transformMode]} bones and nodes`, current => transform(current, { ...options, mode: transformMode, space: transformMode === 'rotate' ? transformSpace : 'world', values: transformValues }), true);
  };
  const chooseNode = event => {
    if (event.target.value === '') { onSelectNodes?.([]); return; }
    const id = Number(event.target.value);
    onSelectNodes?.(movementNodeSelection(selectedNodeIds, id, { multiple: true, ...listKeys.current }));
  };
  const changeController = lineType => {
    if (!controllerMode) return;
    if (run(`Set ${controllerProperty} controller`, current => setMovementControllerType(current, selectedNodeIds, sequenceIndex, controllerMode, lineType)) && lineType >= 2) { setCurve({ tension: 0, continuity: 0, bias: 0 }); setCurveOpen(true); }
  };
  const commitCurve = next => { setCurve(next); run(`Set ${controllerProperty} Hermite curve`, current => setMovementHermiteCurve(current, selectedNodeIds, sequenceIndex, controllerMode, next)); };
  const parseHandle = text => text.split(',').map(value => Number(value.trim()));
  const commitBezier = () => run(`Edit ${controllerProperty} Bezier handles`, current => setMovementBezierHandles(current, selectedNodeIds, frame, sequenceIndex, controllerMode, { incoming: parseHandle(incoming), outgoing: parseHandle(outgoing) }));
  const modeTitle = mode => mode === 'select' ? 'Select' : titles[mode];
  const commitName = () => {
    if (cancelName.current) { cancelName.current = false; return; }
    if (!restPose || selected.length !== 1 || nameText === selected[0].Name) return;
    if (onRenameNode?.(selected[0].ObjectId, nameText) === false) setNameText(selected[0].Name || '');
  };
  const selectedKind = selected.length === 1 ? rigNodeListKind(model, selected[0]) : null;
  const nodeColors = viewportAppearanceOptions(preferences).tree.nodes;
  const rigColors = { bone: nodeColors.bone, helper: nodeColors.helper, ref: nodeColors.attachment }, boneListColor = rigColors.bone;
  const isRef = node => model.Attachments?.some(ref => ref.ObjectId === node.ObjectId);
  const listColor = selectedKind === 'bone' ? boneListColor : selectedKind === 'helper' ? rigColors.helper : selected.length === 1 && isRef(selected[0]) ? rigColors.ref : undefined;
  const option = (node, color) => <option key={node.ObjectId} value={node.ObjectId} translate="no" style={{ color }}>{selectedNodeIds.includes(node.ObjectId) ? '✓ ' : ''}{node.Name || `Node ${node.ObjectId}`}</option>;
  const nodePicker = <select className="movement-object-picker" data-node-kind={selectedKind || undefined} style={restPose ? { color: '#000' } : listColor ? { color: listColor } : undefined} aria-label="Movement bone or node" title={selected.map(node => node.Name || `Node ${node.ObjectId}`).join(', ')} value={selected.length === 1 ? selected[0].ObjectId : ''} onPointerDown={event => { listKeys.current = { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey }; }} onChange={chooseNode}>
    <option value="">{selected.length > 1 ? `${selected.length} objects selected` : 'No selection'}</option>
    {!!nodeGroups.bones.length && <optgroup label="Bones" style={{ color: boneListColor }}>{nodeGroups.bones.map(node => option(node, boneListColor))}</optgroup>}
    {!!nodeGroups.others.length && <optgroup label="Other Objects">{nodeGroups.others.map(node => option(node, isRef(node) ? rigColors.ref : undefined))}</optgroup>}
    {!!nodeGroups.helpers.length && <optgroup label="Helpers" style={{ color: rigColors.helper }}>{nodeGroups.helpers.map(node => option(node, rigColors.helper))}</optgroup>}
  </select>;
  const objectStats = <><div className="movement-object-type">Object type - {selected.length === 1 ? labels[nodeKind(model, selected[0])] || 'Node' : selected.length ? 'Multiple' : '—'}</div><div title="Vertices directly influenced by selected bones; each vertex counted once.">Child Vertices: <output>{summary.childVertexCount}</output></div><div>Selected: <output>{summary.selectedCount}</output></div></>;

  return <section className="movement-controller" aria-label={restPose ? 'Bones controller' : 'Movement controller'} onFocusCapture={event => { if (event.target.matches('input[type="number"]')) onPlayingChange?.(false); }}>

    {!restPose && <SidebarSection title="Current Sequence"><div className="movement-sequence"><select data-hotkey="animationSequence" aria-label="Movement current sequence" value={globalSeqId === null ? sequenceIndex : `global:${globalSeqId}`} onChange={event => onTimelineChange?.(event.target.value)}>{!portraitMode && <option value={-1}>All line</option>}{model.Sequences.map((item, index) => <option key={index} value={index} translate="no">{item.Name}</option>)}{(!portraitMode ? model.GlobalSequences || [] : []).map((duration, index) => <option key={`global:${index}`} value={`global:${index}`}>Global {index + 1} · {duration} ms</option>)}</select><button disabled={disabled} title="Make a new blank one-second animation and switch to it." onClick={() => addAnimationSequence({ onEdit, onTimelineChange, onSeek: value => { onPlayingChange?.(false); onSeek?.(value); }, onNotice: setNotice, onError: setError })}>Create</button></div></SidebarSection>}{cameraPanel}
    <SidebarSection title="Object"><div className="movement-object">
      {restPose ? <div className="movement-object-combo"><input aria-label="Selected object name" style={listColor ? { color: readableTextColor(listColor) } : undefined} value={nameText} disabled={disabled || selected.length !== 1} onChange={event => setNameText(event.target.value)} onBlur={commitName} onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); event.currentTarget.blur(); } else if (event.key === 'Escape') { event.stopPropagation(); cancelName.current = true; setNameText(selected[0]?.Name || ''); event.currentTarget.blur(); } }}/>{nodePicker}</div> : nodePicker}
      {restPose && !vanilla && <div className="movement-object-filters" role="group" aria-label="Visible object types">{[['attachments', 'Refs', 'ref']].map(([key, label, color]) => <label key={key} title={key === 'attachments' ? 'Show reference attachment points so you can select and move them' : 'Show ' + label.toLowerCase() + ' so you can select and move them'} style={{ color: readableTextColor(rigColors[color]) }}><input type="checkbox" checked={!!objectDisplay?.[key]} onChange={event => onObjectDisplay?.(key, event.target.checked)}/>{label}</label>)}</div>}
      {restPose ? objectStats : <details className="movement-object-details"><summary>Details</summary>{objectStats}</details>}
      {(restPose || !poseConfig?.enabled || selected.length > 0) && <><div className="movement-section-label">Coordinates:</div><div className="movement-vector" title={transformMode === 'rotate' ? 'Rotation delta in degrees' : transformMode === 'scale' ? 'Resize factor' : summary.source === 'vertices' ? 'Center of the selected vertices' : 'Model-space center of the selected node pivots'}>{['X', 'Y', 'Z'].map((axis, index) => <Coordinate key={axis} className={null} format={formatted} axis={axis} value={coordinateValues?.[index]} disabled={coordinateDisabled(index)} onCommit={value => commitCoordinate(index, value)}/>)}</div></>}
      {restPose && <label className="movement-check movement-billboard" title="Toggle to turn on billboarded, the selected bone, and the model parts attached to it, turn toward the viewer as the camera moves."><input aria-label="Billboarded" type="checkbox" checked={!!(selectedBone?.Flags & 8)} disabled={disabled || !selectedBone} onChange={event => onBillboarded?.(selectedBone.ObjectId, event.target.checked)}/>Billboarded</label>}
    </div></SidebarSection>
    <EmitterVisibility model={model} selectedNodeIds={selectedNodeIds} frame={frame} sequenceIndex={editSequenceIndex} globalSeqId={globalSeqId} restPose={restPose} disabled={disabled} onEdit={onEdit} onOpen={onOpenEmitter} onPause={onPlayingChange} onTimelineChange={onTimelineChange} vanilla={vanilla}/>
    <SidebarSection title="Workplane"><div className="movement-workplane"><label className="movement-check" title="On: Rotate stays locked to the chosen plane. Off: use the handles."><input aria-label="Workplane Constraints" data-hotkey="workplaneEnabled" type="checkbox" checked={workplaneEnabled} onChange={event => onWorkplaneEnabled?.(event.target.checked)}/>Workplane Constraints</label><div className="movement-planes" role="group" aria-label="Movement workplane">{[['xy', 'XY'], ['xz', 'ZX'], ['yz', 'YZ']].map(([value, label]) => <label key={value}><input data-hotkey={`plane:${value}`} type="radio" name={`movement-plane-${restPose ? 'bones' : 'animation'}`} checked={(workplane === 'zx' ? 'xz' : workplane) === value} onChange={() => onWorkplane?.(value)}/>{label}</label>)}<label title="On: Rotate's handles and the XY/ZX/YZ planes tilt with the selected bone. Off: they follow the model's axes."><input aria-label="Local axes" data-hotkey="animation-controller:local-axes" data-hotkey-manual="" data-hotkey-label="Local axes" type="checkbox" checked={transformSpace === 'local'} onChange={event => onTransformSpace?.(event.target.checked ? 'local' : 'world')}/>Local</label></div></div></SidebarSection>
    <SidebarSection title="Tools">{restPose ? <div className="movement-tools bone-tools" role="group" aria-label="Bones tools">
      <button type="button" data-hotkey="select" title="Select Tool (A)" aria-label="Select Tool" aria-pressed={transformMode === 'select' && !attachActive} onClick={() => onTransformMode?.('select')}><ModernIcon name={icons.select}/></button>
      <button type="button" data-hotkey="translate" title="Move (M/Q)" aria-label="Move" aria-pressed={transformMode === 'move' && !attachActive} disabled={disabled || blocked('move')} onClick={() => onTransformMode?.('move')}><ModernIcon name={icons.move}/></button>
      <button type="button" data-hotkey="Delete vertices" title="Delete selected object (Delete)" aria-label="Delete selected object" disabled={disabled || !canDeleteNode} onClick={onDeleteNode}><BoneToolIcon kind="delete"/></button>
      <div className="bone-create-anchor" ref={createAnchor}><button type="button" title="Create" aria-label="Create" aria-expanded={createOpen} disabled={disabled} onClick={() => onCreateOpen?.(!createOpen)}><BoneToolIcon kind="create"/></button>{createOpen && <div className="bone-create-menu" role="menu" aria-label="Create bone or ref"><button role="menuitem" onClick={() => onCreateRigNode?.('Bone')}><BoneToolIcon kind="bone"/>Bone</button><button role="menuitem" onClick={() => onCreateRigNode?.('Attachment')}><BoneToolIcon kind="attachment"/>Ref</button></div>}</div>
      <button type="button" data-hotkey="Create triangle" title="Attach (T)" aria-label="Attach" aria-pressed={attachActive} disabled={disabled || !canAttach} onClick={onAttach}><BoneToolIcon kind="attach"/></button>
      <button type="button" data-hotkey="bone:detach" title="Detach (D)" aria-label="Detach" disabled={disabled || !canDetach} onClick={onDetach}><BoneToolIcon kind="detach"/></button>
      <button type="button" data-hotkey="Collapse" title="Soft Bind (C)" aria-label="Soft Bind" disabled={disabled || !canBind} onClick={onSoftBind}><BoneToolIcon kind="soft"/></button>
      <button type="button" data-hotkey="rotate" title="Hard Bind (R)" aria-label="Hard Bind" disabled={disabled || !canBind} onClick={onHardBind}><BoneToolIcon kind="hard"/></button>
      <button type="button" data-hotkey="bone:detachVertices" title="Detach Vertices (V)" aria-label="Detach Vertices" disabled={disabled || !canBind} onClick={onDetachVertices}><BoneToolIcon kind="detachVertices"/></button>
      <button type="button" data-hotkey="bone:wiggle" title="Wiggle (J): swings the selected bones back and forth in the preview so you can see which parts follow them. Only the preview moves; the model is not changed." aria-label="Wiggle" aria-pressed={wiggleActive} disabled={disabled} onClick={onWiggle}><BoneToolIcon kind="wiggle"/></button>
    </div> : <div className={onDeleteNode && !poseConfig?.enabled ? 'movement-tools with-delete' : 'movement-tools'} role="group" aria-label="Movement tool">{['select', 'move', 'rotate', 'scale'].map(mode => <button key={mode} type="button" data-hotkey={mode === 'move' ? 'translate' : mode} title={modeTitle(mode)} aria-label={modeTitle(mode)} aria-pressed={transformMode === mode} disabled={mode !== 'select' && (disabled || blocked(mode))} onClick={() => { if (!blocked(mode)) onTransformMode?.(mode); }}><ModernIcon name={icons[mode]}/></button>)}{/* Delete here is the button only: the Delete key removes keyframes in Movement. */}{onDeleteNode && !poseConfig?.enabled && <button type="button" title="Delete selected object" aria-label="Delete selected object" disabled={disabled || !canDeleteNode} onClick={onDeleteNode}><BoneToolIcon kind="delete"/></button>}</div>}
      {restPose && onAttachemator && <div className="classic-geoset-operations"><button type="button" disabled={disabled} title="Places Origin, Overhead, Head, Chest, Hands, Feet and Weapon points where Blizzard's own units have them, on the right bones. Opens a preview first; you can drag points, untick any you want kept, and nothing changes until Commit." onClick={onAttachemator}>Attachemator</button>{onBoneNamer && <button type="button" title="Renames the rig's bones to Warcraft III's standard names (Bone_Head, Bone_Arm1_L, Bone_Hand_L…) from the parts POSE recognises. Opens a preview first; nothing changes until Commit." onClick={onBoneNamer}>Bone Namer</button>}</div>}
      {!restPose && !portraitMode && poseConfig && <PoseControls model={model} revision={revision} config={poseConfig} onChange={onPoseChange} onSelect={onPoseSelect} onSelectNodes={onSelectNodes} onTransformMode={onTransformMode} selectedNodeIds={selectedNodeIds} frame={frame} sequence={editSequenceIndex} disabled={disabled} symbolSet={viewportAppearanceOptions(preferences).controllers.symbolSet} symbolColor={viewportAppearanceOptions(preferences).controllers.symbolColor}/>}
    </SidebarSection>
    {!restPose && <SidebarSection title={<>{translate('Controller')}<span className="movement-controller-select" onClick={event => event.preventDefault()}><select aria-label="Controller type" title={controllerMode ? undefined : 'Pick Move, Rotate or Scale first to choose which controller this changes.'} disabled={disabled || globalDomain || !!poseTarget && !['node', 'body'].includes(poseTarget.kind) || !selected.length || !controllerMode} value={controllerType ?? ''} onChange={event => changeController(Number(event.target.value))}><option value="" disabled>{selected.length ? 'Mixed / unset' : 'No controller'}</option>{controllerOptions.map(([label, lineType]) => <option key={lineType} value={lineType}>{label}</option>)}</select></span></>}><section className="movement-controller-type" aria-label="Movement controller type"><label className="movement-check"><input type="checkbox" checked={highlightKeyframes} onChange={event => onHighlightKeyframes?.(event.target.checked)}/>Highlight KF</label><label className="movement-check"><input type="checkbox" checked={highlightChain} onChange={event => onHighlightChain?.(event.target.checked)}/>Highlight Chain</label>{!vanilla && onMotionPath && <label className="movement-check movement-motion-path" title="Draws the curve the selected bone, or the picked POSE handle, travels through the animation. The curve follows your drags while you adjust them."><input aria-label="Motion path" type="checkbox" checked={motionPath} onChange={event => onMotionPath(event.target.checked)}/>Motion path</label>}{controllerType >= 2 && <button onClick={() => setCurveOpen(true)}>Curve Properties…</button>}</section></SidebarSection>}
    {!restPose && <SidebarSection title="Restrictions" defaultOpen={false}><div className="movement-restrictions" role="group" aria-label="Transform restrictions"><strong>Restrict:</strong>{lockNames.map(name => <label className="movement-check" key={name}><input type="checkbox" checked={!!restrictions[name.toLowerCase()]} onChange={event => onRestrictions?.({ ...restrictions, [name.toLowerCase()]: event.target.checked })}/>{name}</label>)}<button disabled={!lockNames.some(name => restrictions[name.toLowerCase()])} onClick={() => onRestrictions?.({ translation: false, rotation: false, scaling: false })}>Release Restrictions</button></div></SidebarSection>}
    {selected.length > 0 && !restPose && editSequenceIndex < 0 && sequenceIndex >= 0 && <p className="movement-hint">Choose an animation to edit movement.</p>}{error && <p role="alert">{error}</p>}{notice && <p className="movement-hint" role="status">{notice}</p>}
    {curveOpen && controllerType >= 2 && <div className="movement-curve-dialog" role="dialog" aria-modal="false" aria-label="Curve Properties"><header><strong>Curve Properties</strong><button aria-label="Close Curve Properties" onClick={() => setCurveOpen(false)}>×</button></header><div className="movement-curve-graph"><svg viewBox="0 0 100 54" aria-label="Interpolation curve"><line className="curve-axis" x1="50" y1="3" x2="50" y2="51"/><path d={curvePath(curve)}/>{controllerType === 3 && <><line className="curve-handle" x1="8" y1="47" x2="30" y2="32"/><line className="curve-handle" x1="92" y1="11" x2="70" y2="26"/><circle cx="30" cy="32" r="2"/><circle cx="70" cy="26" r="2"/></>}</svg></div>{controllerType === 2 ? <div className="movement-curve-fields">{[['tension', 'Tension:'], ['continuity', 'Continuity:'], ['bias', 'Bias:']].map(([name, label]) => <label key={name}>{label}<input type="number" min="-1" max="1" step="0.05" value={curve[name]} onChange={event => setCurve(previous => ({ ...previous, [name]: Number(event.target.value) }))} onBlur={() => commitCurve(curve)}/></label>)}</div> : <div className="movement-bezier-fields"><p>Edit the selected keyframe's tangent handles.</p><label>Incoming tangent:<input aria-label="Incoming Bezier tangent" value={incoming} onChange={event => setIncoming(event.target.value)}/></label><label>Outgoing tangent:<input aria-label="Outgoing Bezier tangent" value={outgoing} onChange={event => setOutgoing(event.target.value)}/></label><button disabled={!selectedKey} onClick={commitBezier}>Apply Handles</button></div>}</div>}
  </section>;
}
