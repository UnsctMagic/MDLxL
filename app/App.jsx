import React, { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback, useSyncExternalStore, lazy, Suspense } from 'react';
import { createValueStore } from './value-store.js';
import { lazyEngine } from './lazy-engine.js';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { flushSync } from 'react-dom';
import Viewport from './Viewport.jsx';
const ForgeVertexTools = lazy(() => import('./ForgeVertexTools.jsx'));
// The AI console and the editor bridge it drives load right after the first paint, not before it.
const AiAssistant = lazy(() => import('./AiAssistant.jsx'));
// Engines used only when their window commits; they load when the window opens (lazy-engine.js).
const forgeEngine = lazyEngine(() => Promise.all([import('../src/forge-vertex.js'), import('../src/forge-primitives.js')]).then(([vertex, primitives]) => ({ ...vertex, ...primitives })));
const corpseEngine = lazyEngine(() => import('../src/auto-corpse.js'));
const boneNamerEngine = lazyEngine(() => import('../src/bone-namer.js'));
// Holds the AI icon's place (same look) until the console has loaded, so the module icons never shift.
// Stands in for the AI button while the AI console loads; a click is kept and opens it once loaded.
const aiButtonPlaceholder = onClick => <button type="button" className="classic-tool ai-open ai-tool" data-hotkey="ai:open" data-hotkey-badges="false" aria-label="AI assistant" title="AI console: ask an AI to edit your model." tabIndex={-1} onClick={onClick}><img src="./classic/btn-metamorphosis.png" alt="" draggable={false}/><span className="module-icon-badge" aria-hidden="true">AI</span></button>;
import {visiblePaintGeosets} from '../src/paint-view.js';
import PaintBoundary from './PaintBoundary.jsx';
import {validatePaintAssignments,repairPaintMaterials} from '../src/paint-materials.js';
import {preparePaintModelCommit,commitPaintModel,adoptCommittedPaintUVs,adoptCommittedPaintMaterials} from '../src/paint-model-integration.js';
import Addons from './Addons.jsx';
import ModelTabs from './ModelTabs.jsx';
import WarningToasts from './WarningToasts.jsx';
import AiOffscreenRender from './AiOffscreenRender.jsx';
import { sketchStore } from '../src/ai-sketch.js';
import { directlyBoundBoneIds } from '../src/binding-inspection.js';
import { applyPortraitModelTransform, modelControlGroups, modelControlRoots } from '../src/portrait-model-control.js';
import { nodeSectionsChanged, refreshPortraitExtentsAfterRigEdit } from '../src/portrait-extents.js';
import { attachToBone, changeVertexBinding, createRigNode, deleteRigNode, detachFromBone, renameRigNode, setBoneBillboarded } from '../src/bone-tools.js';
import { applyAttachmentPlan, attachematorStandSequence } from '../src/attachemator.js';
import { builtinTextureAssets } from '../src/builtin-textures.js';
// Keep UV window styles available before its lazy workspace mounts.
import './uv-workspace.css';
import './mesh-density.css';
import { openOptimizeXLWindow } from './detached-window.js';
import UVWindow from './UVWindow.jsx';
import './optimizexl.css';
import { applyApplicationTheme } from './theme.js';
import { hasDesktop, resolveGameFiles, saveArtifact as writePaintArtifact } from './desktop.js';
import { useCaptureRegions } from './useCaptureRegions.js';
import { detectRenderer } from './renderer-detection.js';
import PressedKeys from './PressedKeys.jsx';
import Learn from './Learn.jsx';
import AppDialogs from './AppDialogs.jsx';
import useUpdates from './useUpdates.js';
import usePreferences from './usePreferences.js';
import usePortraitState from './usePortraitState.js';
import useEditorDisplay from '../src/useEditorDisplay.js';
import { PreferencesContext } from './PreferencesContext.jsx';
import ShiftLockBadge from './ShiftLockBadge.jsx';
import { Coordinate } from './EditorControls.jsx';
import { LANGUAGES, setLanguage, translate } from '../src/localization.js';
import { usePreviewBackgrounds } from './usePreviewBackgrounds.js';
const GamePreview = lazy(() => import('./GamePreview.jsx'));
import Dialog from './Dialog.jsx';
import SidebarSection from './SidebarSection.jsx';
const PaintWorkspace = lazy(() => import('./PaintWorkspace.jsx'));
const ShowcaseWorkspace = lazy(() => import('./ShowcaseWorkspace.jsx'));
const BoneNamer = lazy(() => import('./BoneNamer.jsx'));
const Attachemator = lazy(() => import('./Attachemator.jsx'));
const AutoCorpse = lazy(() => import('./AutoCorpse.jsx'));
import { AppUVWorkspace, AppTextureLibrary, AppTimeline } from './AppPanels.jsx';
import useMotionInspector from './useMotionInspector.js';
import { rememberMotionSave } from '../src/motion-decisions.js';
import { SHAPE_TOOLS } from '../src/shaping.js';
import { retainedForgeAssets, forgeExportArchive, isForgeAssetPath, missingForgeAssetPaths } from '../src/forge-assets.js';
import { forgeSaveBlock } from '../src/forge-clay.js';
import { nativeStarterTexture, repointStarterTextures } from '../src/particle-starters.js';
import { applyMovementTransform, applyMovementPose, movementRestricted, constrainMovementVector, movementProperties } from '../src/movement.js';
import { withPoseResult, samplePoseChain } from '../src/pose-ik.js';
import { poseTargetKey } from './pose-overlay.js';
import { classicTimelineDomain } from '../src/classic-keyframes.js';
import { beginUVPreview, applyUVPreviews, revertUVPreviews, dropUVPreviews, uvPreviewModel, restoreUVPreviews, addLibraryTexture, existingTextureIndex, addTextureMaterial, captureUVPreviewGuard, validateUVPreviewGuard, getUVPreviewSelection } from '../src/uv-preview.js';
import { uncoupleUVVertices } from '../src/uv-tools.js';
import { splitUVCorners } from '../src/uv-unwrap.js';
import './modules.css';
import './texture-library.css';
import './material-properties.css';
import { installTextureLibraryDecoder } from './asset-preload-client.js';
import { flushRecordingQueue } from './preview-recording-queue.js';
import { HotkeysProvider } from './Hotkeys.jsx';
import { usePlaybackHold, PlaybackHoldContext } from './playback-hold.js';
import { APPLICATION_THEMES, effectiveBindings, formatChord, SOFTWARE_RENDERING_GRAPHICS } from '../src/preferences.js';
import { readStored, readStoredText, writeStored, writeStoredText } from '../src/local-store.js';
import { lightDarkChange } from '../src/light-dark-switch.js';
import { COMMANDS } from '../src/commands.js';
import { SelectionHistory } from '../src/selection-history.js';
import { editTab, undoTab, selectTab } from '../src/ai-tab.js';
import { analyzeNormals, planNormalRebuild, planFacingFix, applyNormalRebuild, previewNormalRebuild, isShadedGeoset, DEFAULT_SMOOTHING_ANGLE } from '../src/normals-rebuild.js';
import NormalizerControls, { normalizerStatus } from './NormalizerControls.jsx';
import { EditorDocument, emptyModel, openDocument, recalculateExtents } from '../src/editor-document.js';
import { applyChanges, createChanges } from '../src/history-store.js';
import { calculateExtents, defaultExtentsChoice } from '../src/model-extents.js';
import { HD_VIEW_ONLY_MESSAGE, HD_BORDERLINE_MESSAGE, HD_CONVERTED_MESSAGE } from '../src/model-version.js';
import { separateGeosetsByLoosePart, nuclearSeparateGeosets, mergeSimilarGeosets, geosetMergeConflicts, deleteFreeVertices, nuclearWeldVertices } from '../src/geoset-operations.js';
import './geoset-merge.css';
import './new-look.css'; // last, so the new look sits over the classic rules (VIS keeps the classic look)
import { transformVertices, setVertexPositions } from '../src/editor-commands.js';
import { applyMeshAction, workplaneAxis, remapGeosetSet, remapMergedSelection, remapDeletedSelection, remapWeldedSelection, remapSeparatedSelection } from '../src/mesh-actions.js';
import { cutTriangles } from '../src/edge-cut.js';
import { captureMeshSelection } from '../src/mesh-clipboard.js';
import { captureNodeSelection } from '../src/node-clipboard.js';
import { prepareClipboardPaste } from '../src/clipboard-paste.js';
import { captureUVSelection } from '../src/uv-selection.js';
import { allGeosets, chooseGeosets, initialGeosetSelection, filterVertexSelection } from '../src/classic-selection.js';
import { createEmptyDocument } from '../src/starter-model.js';
import { applyBodyAnimations, bodyToDocument } from '../src/model-maker-commit.js';
import { bindDropdownWheel } from '../src/dropdown-wheel.js';
import { prepareModelSaveAsync } from './model-save.js';
import { clearEditorData, EDITOR_DATA_SECTIONS } from '../src/editor-data.js';
import { sampleTrack } from '../src/animation.js';
import { setPartRgbChannel } from '../src/geoset-animation-defaults.js';
import { ReplacementRgb } from './PartRgb.jsx';
import { partBones } from '../src/part-bones.js';
import { buildPaintExportArtifact, buildPaintProjectArtifact } from '../src/paint-export.js';
import { markPaintProjectSaved, restorePaintProject, travelPaintHistory } from '../src/paint-project.js';
import { enumeratePaintTargets, installFreshPaintLayer, paintTargetsForGeoset } from '../src/paint-targets.js';
import { paintMessage } from '../src/paint-messages.js';
import { decodePaintImage } from './paint-raster.js';
import { clearQuickDisplay, setEditorDisplay, textureToggleTarget } from '../src/display-overlays.js';
import { OBJECT_TYPE_KEYS } from '../src/object-display.js';
import { setCameraFromCurrentView, createPortraitCamera, makePortraitCamera, editPortraitCamera, framePortraitSubject, portraitShot, changedPortraitFields } from './portrait-camera-edit.js';
import { firstPortraitSequenceIndex, evaluateModelCamera } from './portrait-view.js';
import { currentBackdropLook, findPortraitBackground, refreshPortraitBackground } from './portrait-background.js';
import PortraitToolbar from './PortraitToolbar.jsx';
import AppToolbar, { AppViewLabel, ToolbarHiddenStatus } from './AppToolbar.jsx';
import CommandLauncher from './CommandLauncher.jsx';
import { launcherExtraRows } from '../src/command-launcher.js';
import { nextToolbarMode, TOOLBAR_MODES } from '../src/toolbar-mode.js';
import { TEAM_COLORS } from '../src/team-colors.js';
import GeosetAnimationRepair from './GeosetAnimationRepair.jsx';
import { VertexTools, GeosetPicker, RigSidebar } from './AppSidebar.jsx';
import { GEOSET_TABS_KEY, geosetsInTab } from '../src/geoset-tabs.js';
import { geosetsHiddenByExtras } from '../src/geoset-extras.js';
import { createPortraitSequence, portraitSequenceIndices } from '../src/sequence-editor.js';
import { effectNodes } from '../src/particle-recipes.js';
import { scanGeosetAnimationDuplicates, repairGeosetAnimations } from '../src/geoset-animation-repair.js';
import { plainTrackValues } from '../src/plain-track-values.js';
import SidebarResizer from './SidebarResizer.jsx';
import { exposeAppForTests, recordInfoForTests } from './test-hook.js';
import { gamePathKey } from '../src/game-path.js';
import { createRecoveryCheckpointer } from './recovery-checkpoint.js';

function sameTextureBytes(left, right) {
  if (left === right) return true;
  if (!left || !right || left.byteLength !== right.byteLength) return false;
  const a = left instanceof ArrayBuffer ? new Uint8Array(left) : new Uint8Array(left.buffer, left.byteOffset, left.byteLength);
  const b = right instanceof ArrayBuffer ? new Uint8Array(right) : new Uint8Array(right.buffer, right.byteOffset, right.byteLength);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
const views = ['orthographic', 'perspective', 'front', 'back', 'left', 'right', 'top', 'bottom'];
const resources = ['Materials', 'Textures', 'Nodes', 'Geosets', 'GeosetAnims', 'Sequences', 'TextureAnims', 'GlobalSequences'];
// The viewport still draws its grid when the editor has no document.
const emptyScene = emptyModel(800, '');
const settingsCommands = ['settings','hotkeys','graphics','captureSettings','appearanceSettings','configurationSettings','gridSettings','gameDataSettings'];
const emptyWorkspaceCommands = new Set([
  'new', 'open', 'recent', 'clearRecent', 'recovery', 'vertices', 'showcase', 'textureLibrary',
  'grid', 'axes', 'grid:xy', 'grid:xz', 'grid:yz', 'grid:small', 'cameraToggle', 'fit', ...views,
  'gameData', 'game-data-rescan', 'addons', 'launcher', 'help', 'about', 'reportProblem',
  'visToggle', 'pressedKeys', 'showHotkeys', 'learn', 'learnSettings', ...settingsCommands,
]);
const sessionDirty = session => !!session?.doc && (session.doc.dirty || Object.keys(session.uvPreviews || {}).length > 0 || Object.keys(session.animationDrafts || {}).length > 0 || !!session.paintProject?.dirty);
const defaultSessionView = model => {
  const selectable = initialGeosetSelection(model.Geosets.length);
  const citadel = model.Textures.some(texture => /^MDLxL_Citadel[\\/]/i.test(texture.Image || ''));
  return { mode: 'vertices', animationPanel: 'movement', selectable, selection: {}, activeGeoset: selectable.size ? 0 : -1, activeGeosetTab: 'all', uvSet: 0, selectedNodeIds: [], globalSeqId: null, sequence: -1, time: 0, rgbPreview: null, rgbSequence: attachematorStandSequence(model), renderMode: citadel ? 'textured' : 'wireframe', movementRenderMode: 'influence', showAllGeosets: !citadel };
};
const newSession = (doc, path = null, assets = builtinTextureAssets()) => ({ doc, path, assets, uvPreviews: {}, animationDrafts: {}, paintProject: null, paintOriginalModelBytes: null, paintWorkingModel: null, paintWorkingRevision: 0, id: crypto.randomUUID(), checkpoint: 0, viewState: defaultSessionView(doc.model) });
export async function readInputBytes(file){
  const bytes=typeof file.arrayBuffer==='function'?await file.arrayBuffer():file.bytes;
  if(bytes instanceof ArrayBuffer)return new Uint8Array(bytes);
  if(bytes instanceof Uint8Array)return bytes;
  if(ArrayBuffer.isView(bytes))return new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  throw new Error('The selected file did not provide readable binary data.');
}
function browserRecovery(operation, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mdlvis-classic-recovery', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { const db = request.result, tx = db.transaction('drafts', operation === 'put' ? 'readwrite' : 'readonly'), store = tx.objectStore('drafts'); const action = operation === 'put' ? store.put(value) : operation === 'get' ? store.get(value) : store.getAll(); let result; action.onsuccess = () => { result = action.result; }; tx.oncomplete = () => { db.close(); resolve(result); }; tx.onerror = () => { db.close(); reject(tx.error); }; };
  });
}

// Redraws only its children when a value store changes (play time, the dragged centre). A normal state update,
// not useSyncExternalStore: playback ticks arrive inside the preview's frame, and a synchronous redraw there
// would hold that frame back; this one runs right after it, as the whole window's redraw did before.
function Live({ store, children }) {
  const [value, setValue] = useState(store.get);
  useLayoutEffect(() => { setValue(store.get()); return store.subscribe(() => setValue(store.get())); }, [store]);
  return children(value);
}

function CameraAnglePanel({ store, onRequest }) {
  const cameraAngles = useSyncExternalStore(store.subscribe, store.get);
  return <fieldset className="camera-angle-panel"><legend>Rotate around Axis</legend>{['x','y','z'].map(axis=><Coordinate key={axis} axis={'Camera '+axis.toUpperCase()} displayAxis={axis.toUpperCase()} value={cameraAngles[axis]} onCommit={value=>onRequest(previous=>({...store.get(),[axis]:value,revision:(previous?.revision||0)+1}))}/>)}<small>World XYZ · degrees</small></fieldset>;
}

export default function App() {
  useEffect(() => installTextureLibraryDecoder(window.desktop), []);
  const settings = useRef({});
  const { preferences, preferencesReady, openHotkeySettings, settingsTab, setSettingsTab, setPreferencesReady, preferencesRef, changePreferences, loadPreferences, flushPreferences } = usePreferences({ settings, say: (...args) => say(...args) });
  // A newly chosen language shows once its catalog has loaded; until then the previous one stays.
  setLanguage(preferences.language);
  useEffect(()=>{document.documentElement.lang=preferences.language;},[preferences.language]);
  const updates = useUpdates({ disableSounds: preferences.disableSounds, preferencesReady });
  const pressedKeysIcon = './classic/btn-magical-sentry.png';
  useEffect(() => bindDropdownWheel(document), []);
  const textureUrls = useRef(new Set());
  const timelineCommands = useRef({});
  const [materialVisibility,setMaterialVisibility] = useState(null);
  const registerTimelineCommands = useCallback(value=>{timelineCommands.current=value;},[]);
  const saveBeforeCloseRef = useRef(async () => false), modelOpenQueue = useRef(Promise.resolve());
  function switchLightDark(scheme) {
    const change = lightDarkChange(preferencesRef.current, scheme);
    if (!change) { say(`Already using a ${scheme} look.`); return; }
    changePreferences({ ...preferencesRef.current, ...change }); say(`${APPLICATION_THEMES[preferencesRef.current.theme].name} loaded.`);
  }
  const changeSensitivity = value => changePreferences({ ...preferencesRef.current, scrollSensitivity: value });
  const changePointerSensitivity = value => changePreferences({ ...preferencesRef.current, pointerSensitivity: value });
  const toggleWheelMode = mode => changePreferences(previous => ({ ...previous, wheelMode: previous.wheelMode === mode ? 'rotate' : mode }));
  // One tool owns the left mouse button: choosing an editor tool, camera mode or
  // another tab puts the AI console's Marker/Pen/Eraser away.
  const chooseCameraMode = next => { sketchStore.clearTool(); setCameraMode(next); };
  const toggleCamera = () => { sketchStore.clearTool(); setCameraMode(previous => previous === 'work' ? 'rotate' : 'work'); };
  const [showcaseHistoryState,setShowcaseHistoryState]=useState({undo:false,redo:false});
  const showcaseHistoryChanged=useCallback(value=>setShowcaseHistoryState(prior=>prior.undo===value.undo&&prior.redo===value.redo?prior:value),[]);
  const [showcaseSession,setShowcaseSession]=useState(null),[showcaseVisited,setShowcaseVisited]=useState(false);
  const [activeSession, setSession] = useState(null);
  const [workspaceView] = useState(() => ({ id: null, doc: null, path: null, uvPreviews: {}, animationDrafts: {}, assets: new Map() }));
  const session = activeSession ?? workspaceView;
  const [bitReplacement, setBitReplacement] = useState(null);
  const [sessions, setSessions] = useState([]);
  const aiReferences = useRef([]);
  const aiDrafts = useRef(new Map());
  const [tick, setTick] = useState(0), [warnings, setWarnings] = useState([]), warningId = useRef(0);
  const [addonsOpen, setAddonsOpen] = useState(false);
  const [fileDrag, setFileDrag] = useState(false), fileDragTimer = useRef();
  const [mode, setMode] = useState('vertices'), [cameraMode, setCameraMode] = useState('work'), [view, setStoredView] = useState('orthographic'), [portraitView, setPortraitView] = useState('perspective'), [storedWorkplane, setStoredWorkplane] = useState('xy');
  const [adjustingInput, setAdjustingInput] = useState(null);
  // VIS switches display controls while retaining editing and portrait state.
  const [visUI, setVisUI] = useState(false);
  // Null while closed; otherwise the text the search field opens with.
  const [launcherQuery, setLauncherQuery] = useState(null);
  const toolbarHidden = preferences.toolbarMode === 'hidden' && !visUI;
  // Where the detached Geosets panel floats; null = in the sidebar. Never saved, so a restart docks it back.
  const [geosetsFloat, setGeosetsFloat] = useState(null);
  const [quadView, setQuadView] = useState(false), [activeVertexPane, setActiveVertexPane] = useState(null);
  const [vertexViewRequest, setVertexViewRequest] = useState(null);
  const [vertexAnimation, setVertexAnimation] = useState({ enabled: false, index: 0 });
  // The selection centre while a drag previews; only the Coords panel reads it.
  const vertexDragCenter = useMemo(() => createValueStore(null), []);
  const setView = value => {
    if (quadView && mode === 'vertices') setVertexViewRequest(previous => ({ view: value, revision: (previous?.revision || 0) + 1 }));
    else setStoredView(value);
  };
  const toggleQuadView = () => setQuadView(value => !value);
  const lockedVertexPlane = mode === 'vertices' && quadView ? activeVertexPane?.workplane : null;
  // Camera angles change every frame while orbiting; only the Rotate around Axis box reads them.
  const cameraAngleStore = useMemo(() => createValueStore({x:0,y:0,z:0}), []);
  const [cameraAnglesRequest,setCameraAnglesRequest] = useState(null), [cameraGesture,setCameraGesture] = useState(false);
  const { portraitEnabled, setPortraitEnabled, portraitCameraIndex, setPortraitCameraIndex, portraitSnapRevision, setPortraitSnapRevision, portraitSettings, setPortraitSettings, portraitPreviewChanged, setPortraitPreviewChanged, portraitLightingStatus, setPortraitLightingStatus, controlModelIds, setControlModelIds, controlModelGroup, setControlModelGroup, lastBackdropLook, rememberBackdropLook } = usePortraitState(session.id);
  useEffect(() => { setMaterialVisibility(null); }, [session.id]);
  const receiveCameraAngles = useCallback(value => cameraAngleStore.set(previous => ['x','y','z'].some(axis=>Math.abs(previous[axis]-value[axis])>.001)?value:previous), []);
  const grabThrough = preferences.grabThroughByEditor[mode] ?? false;
  const setGrabThrough = value => changePreferences(previous => ({...previous,grabThroughByEditor:{...previous.grabThroughByEditor,[mode]:value}}));
  const cameraProps = {onCameraAnglesChange:receiveCameraAngles,cameraAnglesRequest,onCameraGestureChange:setCameraGesture,onSensitivityIndicator:setAdjustingInput,grabThrough};
  useEffect(()=>setCameraGesture(false),[mode,session.id]);
  const [tool, setTool] = useState('select'), [teamColor, setTeamColor] = useState('#ff0303'), [renderMode, setRenderMode] = useState('wireframe'), [movementRenderMode, setMovementRenderMode] = useState('influence'), untexturedModes = useRef({});
  const [previewRenderModes, setPreviewRenderModes] = useState({});
  const [visibleOnly, setVisibleOnly] = useState(new Set());
  const [hiddenByUser, setHiddenByUser] = useState(new Set());
  const [checkedGeosets, setSelectable] = useState(new Set()), [selection, setSelection] = useState({}), [activeGeoset, setActiveGeoset] = useState(0), [uvSet, setUvSet] = useState(0);
  const [normalizer, setNormalizer] = useState(null), normalizerKeepRef = useRef(null);
  const [forgeToolsOpen,setForgeToolsOpen]=useState(false),[forgePreview,setForgePreview]=useState(null),[forgePicking,setForgePicking]=useState(null);
  const [showAllGeosets, setShowAllGeosets] = useState(true);
  // Hide extras is one saved setting shared by the Vertex, Bones and Movement editors and the UV Wrapper.
  const hideExtras = preferences.hideExtras === true;
  const setHideExtras = value => changePreferences(previous => ({ ...previous, hideExtras: typeof value === 'function' ? value(previous.hideExtras === true) : value === true }));
  const [activeGeosetTab, setActiveGeosetTab] = useState('all');
  const [viewHoveredGeoset, setViewHoveredGeoset] = useState(null), [selectionHoveredGeoset, setSelectionHoveredGeoset] = useState(null);
  useEffect(() => { setViewHoveredGeoset(null); setSelectionHoveredGeoset(null); }, [mode, preferences.highlightSelection, preferences.viewportAppearance.geosetHighlight.viaView, preferences.viewportAppearance.geosetHighlight.viaSelection]);
  const [globalSeqId, setGlobalSeqId] = useState(null), [highlightByPanel, setHighlightByPanel] = useState({ movement: false, animations: false }), [highlightChain, setHighlightChain] = useState(false);
  const [sequence, setSequence] = useState(-1), [time, setSettledTime] = useState(0), [playing, setPlayingState] = useState(false), [playbackSpeed, setPlaybackSpeed] = useState(100), [dialog, setDialog] = useState(null), [context, setContext] = useState(null);
  // Play time lives in `clock`. Seeks set both; while playing, the preview's ticks (~30 a second) move only the
  // clock, so just the parts that show the time (Live) redraw and the rest of the window waits for the pause.
  const clock = useMemo(() => createValueStore(0), []);
  // A seek while playing can land on the time already settled, so it also counts up `playSeek` for the preview.
  const playingNow = useRef(false); playingNow.current = playing;
  const [playSeek, setPlaySeek] = useState(0);
  const settleTime = useCallback(next => { clock.set(next); setSettledTime(clock.get()); }, [clock]);
  const setTime = useCallback(next => { settleTime(next); if (playingNow.current) setPlaySeek(value => value + 1); }, [settleTime]);
  // Bone drags and other reports while paused are seeks.
  const playTick = useCallback(frame => { if (playingNow.current) clock.set(frame); else settleTime(frame); }, [clock, settleTime]);
  useLayoutEffect(() => { if (!playing) setSettledTime(clock.get()); }, [playing, clock]);
  useEffect(()=>setAdjustingInput(null),[mode,settingsTab,dialog?.type]);
  // Editing pauses playback and resumes it when done (playback-hold.js); Play, Stop and seeks stay the user's.
  const { playback, setPlaying, stopPlayback, holdForEdit } = usePlaybackHold(playing, setPlayingState, () => document);
  // Open windows that edit (the Nodes manager and other tools) hold playback until closed.
  useEffect(() => dialog ? playback.hold() : undefined, [!!dialog, playback]);
  const [animationPanel, setAnimationPanel] = useState('movement'), [selectedNodeIds, setSelectedNodeIdsState] = useState([]), [movementMode, setMovementMode] = useState('select'), [movementSpace, setMovementSpace] = useState('world'), [showNodes, setShowNodes] = useState(true);
  // Leaving Movement or Animations ends a camera drag the preview never finished.
  useEffect(()=>setCameraGesture(false),[animationPanel]);
  const poseConfig = session.pose || { enabled: false, chains: [], body: null, pins: [], target: null };
  const poseSelectionOnly = useRef(false);
  const changePose = value => { if (value.enabled) session.poseView ||= poseView; session.pose = value; setTick(tick => tick + 1); };
  const pinPose = (key, frame, sequence) => {
    const config = session.pose || poseConfig, chain = config.chains.find(item => item.key === key);
    if (!chain || doc.readOnly || saving) return;
    samplePoseChain(model, chain, frame, sequence);
    const targets = { ...config.targets }; delete targets[key];
    changePose({ ...config, targets, pins: config.pins.includes(key) ? config.pins.filter(value => value !== key) : [...config.pins, key] });
  };
  // Hiding a handle only takes it out of sight: no animation key, no Undo step, the model is not marked changed.
  const hidePose = id => {
    const config = session.pose || poseConfig;
    if (!id || (config.hidden || []).includes(id)) return;
    const selected = poseTargetKey(config.target) === id;
    if (selected) { poseSelectionOnly.current = true; setSelectedNodeIdsState([]); }
    changePose({ ...config, hidden: [...(config.hidden || []), id], ...(selected ? { target: null } : {}) });
  };
  const revealPose = id => { const config = session.pose || poseConfig; if ((config.hidden || []).includes(id)) changePose({ ...config, hidden: config.hidden.filter(value => value !== id) }); };
  const selectPose = target => { poseSelectionOnly.current = true; setSelectedNodeIdsState(target?.kind === 'node' ? [target.id] : target?.kind === 'body' ? [session.pose.body] : []); changePose({ ...(session.pose || poseConfig), target, ...(session.pose?.picking ? { pickSerial: (session.pose.pickSerial || 0) + 1 } : {}) }); };
  const setSelectedNodeIds = (value, { record = true } = {}) => {
    if (!record) poseSelectionOnly.current = true;
    if (session.pose?.enabled && value.length === 1) {
      const id = value[0], chain = session.pose.chains.find(item => item.end === id);
      if (session.pose.picking) { poseSelectionOnly.current = true; session.pose = { ...session.pose, pickSerial: (session.pose.pickSerial || 0) + 1 }; }
      session.pose = { ...session.pose, target: chain ? { kind: 'endpoint', key: chain.key } : id === session.pose.body ? { kind: 'body' } : { kind: 'node', id } };
    } else if (session.pose?.target) session.pose = { ...session.pose, target: null };
    setSelectedNodeIdsState(value);
  };
  const [attachSourceIds, setAttachSourceIds] = useState([]), [boneCreateOpen, setBoneCreateOpen] = useState(false), [boneWiggle, setBoneWiggle] = useState(false), [attachematorOpen, setAttachematorOpen] = useState(false), [boneNamerOpen, setBoneNamerOpen] = useState(false), [autoCorpseOpen, setAutoCorpseOpen] = useState(false);
  // Each model tab keeps its own cameras, so switching tabs returns to the view left there.
  const cameraHandoff = session.cameraHandoff ||= { current: null };
  const paintCamera = session.paintCamera ||= { current: null };
  const portraitModeActive = portraitEnabled && mode === 'animation';
  const cameraRotating = cameraMode === 'rotate' && !lockedVertexPlane || cameraGesture;
  const [storedWorkplaneEnabled, setStoredWorkplaneEnabled] = useState(true);
  const [restrictions, setRestrictions] = useState({translation:false,rotation:false,scaling:false});
  const rigWorkspace = mode === 'bones' || mode === 'animation' && animationPanel === 'movement';
  const restPose = mode === 'bones', cleanAnimationPreview = mode === 'animation' && animationPanel === 'animations';
  const highlightKeyframes = highlightByPanel[animationPanel];
  const setHighlightKeyframes = value => { setHighlightByPanel(previous => ({ ...previous, [animationPanel]: value })); if (animationPanel === 'movement' && !value) setHighlightChain(false); };
  const changeHighlightChain = value => { setHighlightChain(value); if (value) setHighlightByPanel(previous => ({ ...previous, movement: true })); };
  // Renderer handles belong in refs: storing one in render state lets a new
  // preview's callback closure retain the previous preview, forming a chain.
  const captureAPI = useRef(null);
  const setCaptureAPI = useCallback(api => { captureAPI.current = api; }, []);
  const captureViewport = useRef(null), captureToolbox = useRef(null);
  // Hides the editing panel on the right; it stays mounted so its folds and scroll survive.
  const [panelHidden, setPanelHidden] = useState(false);
  const viewportCaptureAPI = useRef(null);
  const setViewportCaptureAPI = useCallback(api => { viewportCaptureAPI.current = api; }, []);
  const [recentFiles, setRecentFiles] = useState([]);
  const [uvEntrySelection, setUVEntrySelection] = useState({}), [uvEntryId,setUVEntryId] = useState(0);
  const [uvWindow, setUVWindowState] = useState(null), [uvFocused, setUVFocused] = useState(false);
  const uvEditing = !!uvWindow && !uvWindow.minimized && uvFocused;
  useCaptureRegions(captureViewport, captureToolbox, preferencesReady && preferences.capture.shareXRegions, uvEditing ? 'uv' : mode);
  const setUVWindow = next => {
    const value = typeof next === 'function' ? next(session.uvWindow || null) : next;
    session.uvWindow = value; setUVWindowState(value);
  };
  const closeUVWindow = () => { document.activeElement?.blur?.(); setUVWindow(null); setUVFocused(false); setLiveUV(null); if (dialog?.host === 'uv') setDialog(null); };
  // RGB null follows the look: on in MDLxL, like Animations (owner, 16 Nov 2026); off in VIS, which has no RGB switch.
  const [rgbPreview, setRGBPreview] = useState(null), [rgbSequence, setRGBSequence] = useState(-1);
  const rgbShown = rgbPreview ?? !visUI;
  // The RGB switch and the UV Wrapper's Preview RGB are one switch.
  const toggleRGBPreview = () => { setRGBSequence(attachematorStandSequence(latest.current.model)); setRGBPreview(value => !(value ?? !visUI)); };
  const [background, setBackground] = useState(() => readStoredText('mdlvis-preview-background', ''));
  // Movement's Motion path tick: one remembered choice for plain Movement and POSE.
  const [motionPath, setMotionPathState] = useState(() => readStored('mdlxl-movement-motion-path', false, value => value === true));
  const setMotionPath = next => { setMotionPathState(next); writeStored('mdlxl-movement-motion-path', next); };
  const displayMode = mode === 'animation' ? animationPanel : mode;
  const poseViewActive = mode === 'animation' && animationPanel === 'movement' && poseConfig.enabled;
  const changePoseView = patch => { session.poseView = { ...(session.poseView || poseView), ...patch }; setTick(tick => tick + 1); };
  const { poseView, cleanViews, overlayModes, setCleanViews, setOverlayModes, cleanView, overlays, panelOverlays } = useEditorDisplay(visUI, { mode, displayMode, poseViewActive, poseView: session.poseView, changePoseView, storedWorkplane });
  const workplaneEnabled = poseViewActive ? poseView.workplaneEnabled : storedWorkplaneEnabled;
  const workplane = poseViewActive ? poseView.workplane : storedWorkplane;
  const setWorkplaneEnabled = next => poseViewActive ? changePoseView({ workplaneEnabled: typeof next === 'function' ? next(workplaneEnabled) : next }) : setStoredWorkplaneEnabled(next);
  const setWorkplane = next => poseViewActive ? changePoseView({ workplane: typeof next === 'function' ? next(workplane) : next }) : setStoredWorkplane(next);
  // Double-click in the preview: select the bones a part hangs on and show them as Focused Skeleton.
  const selectPartBones = target => {
    const ids = target.nodeId != null ? [target.nodeId] : partBones(model, target.geosetIndex, target.vertexIndex);
    if (!ids.length) { say('No bone moves this part.', true); return; }
    setSelectedNodeIds(ids);
    // VIS (MDLVis) has no Focused Skeleton; its selection colours show parent and children.
    if (!visUI && !overlays.focusedSkeleton) changeOverlay('focusedSkeleton', true);
  };
  function changeOverlay(key, value) { setOverlayModes(previous => setEditorDisplay(previous, displayMode, key, value, visUI)); setCleanViews(previous => ({ ...previous, [mode]: false })); }
  const shaded = overlays.shaded, setShaded = value => changeOverlay('shaded', value);
  const showGrid = overlays.grid, setShowGrid = value => changeOverlay('grid', value), showVertices = overlays.vertices, setShowVertices = value => changeOverlay('vertices', value);
  const portraitOverlays = useMemo(() => ({ ...panelOverlays, grid: false, cameras: false }), [panelOverlays]);
  const [liveUV, setLiveUV] = useState(null), [saving, setSaving] = useState(false);
  const [saveDataChoice, setSaveDataChoice] = useState(null);
  // One small modal for HD notices; editors raise it with an mdlxl-notice event.
  const [notice, setNotice] = useState(null);
  useEffect(() => { const show = event => setNotice({ message: event.detail }); window.addEventListener('mdlxl-notice', show); return () => window.removeEventListener('mdlxl-notice', show); }, []);
  const savingRef = useRef(false);
  // Model edits join the drawings' Undo timeline; Undo and Redo themselves do not.
  const travelRevision = useRef(null), lastRevision = useRef(null);
  // Undo/Redo availability also follows the drawings.
  const sketchState = useSyncExternalStore(sketchStore.subscribe, sketchStore.get, sketchStore.get);
  // Pen, Marker and Eraser draw with the left button in Work mode, so picking one leaves camera Zoom/Rotate/Move.
  useEffect(() => { if (sketchState.tool) setCameraMode('work'); }, [sketchState.tool]);
  const liveMovementRevision = useRef(-1);
  const [recoveries, setRecoveries] = useState([]), [historyMB, setHistoryMB] = useState(512), [historySteps, setHistorySteps] = useState(10000), [anchor, setAnchor] = useState(''), [normalAngle, setNormalAngle] = useState(90), [gameDataPath, setGameDataPath] = useState('');
  const [gameDataSources, setGameDataSources] = useState([]);
  const [zoomAnchor, setZoomAnchor] = useState(null), [choosingZoomAnchor, setChoosingZoomAnchor] = useState(false);
  const files = useRef(), textures = useRef(), managerTextures = useRef(), folder = useRef(), clipboard = useRef(null), latest = useRef(), commands = useRef({}), rangeAnchor = useRef(0), textureResolutions = useRef(new WeakMap()), pendingTextureResolutions = useRef(new WeakMap());
  const doc = activeSession?.doc ?? null;
  const model = doc?.model ?? emptyScene, revision = doc?.revision ?? 0, geoset = model.Geosets[activeGeoset];
  const cameraPortraitActive = portraitModeActive && !!model.Cameras?.[portraitCameraIndex];
  const axesEnabled = Object.values(preferences.grid.axes).some(Boolean);
  const axesAvailable = !cleanView && !cleanAnimationPreview && !cameraPortraitActive;
  const showAxes = axesAvailable && axesEnabled;
  useEffect(() => {
    const was = lastRevision.current;
    lastRevision.current = { id: session.id, revision };
    if (doc && was?.id === session.id && was.revision !== revision && travelRevision.current !== revision) sketchStore.noteModelEdit(session.id);
  }, [session.id, revision]);
  const geosetTab = activeGeosetTab === 'ungrouped' || (model[GEOSET_TABS_KEY] || []).some(tab => tab.id === activeGeosetTab) ? activeGeosetTab : 'all';
  // Hide extras only takes corpse, background, hero glow and part-time effect geosets out of the work area; nothing is deleted.
  // The list is decided when Hide extras is clicked (or the geoset count changes), not after
  // every edit: baking a geoset's visibility to 0 must not pull it out of the list mid-work.
  const extraGeosets = useMemo(() => hideExtras ? geosetsHiddenByExtras(model) : new Set(), [session.id, model.Geosets.length, hideExtras]);
  const tabGeosets = useMemo(() => new Set([...geosetsInTab(model, geosetTab)].filter(index => !extraGeosets.has(index))), [model, revision, geosetTab, extraGeosets]);
  const tabVisibleGeosets = useMemo(() => new Set([...geosetsInTab(model, geosetTab, { visible: true })].filter(index => !extraGeosets.has(index))), [model, revision, geosetTab, extraGeosets]);
  const selectable = useMemo(() => new Set([...checkedGeosets].filter(index => tabVisibleGeosets.has(index) && !hiddenByUser.has(index))), [checkedGeosets, tabVisibleGeosets, hiddenByUser]);
  const selectGeosetTab = next => {
    setActiveGeosetTab(next);
    const indices = geosetsInTab(model, next);
    setActiveGeoset(previous => indices.has(previous) ? previous : indices.values().next().value ?? -1);
    setUvSet(0); rangeAnchor.current = -1;
  };
  const inspectingMotion = mode === 'animation' && globalSeqId === null;
  const motion = useMotionInspector(session, sequence, revision, inspectingMotion && sequence >= 0);
  const [motionAnchor, setMotionAnchor] = useState(8);
  const motionOrigin = useRef(null);
  const closeMotion = () => { motion.setActive(null); motion.setFocus(null); motionOrigin.current?.focus({ preventScroll: true }); };
  const sharedMotionChannel = inspectingMotion && model.Nodes?.some(node => {
    const global = node?.[movementProperties[movementMode]]?.GlobalSeqId;
    return selectedNodeIds.includes(node?.ObjectId) && Number.isInteger(global) && global >= 0;
  });
  const seekMotionTime = value => {
    stopPlayback(); setTime(value);
    if (motion.focus && (value < motion.focus[0] || value > motion.focus[1])) motion.setFocus(null);
  };
  const selectMotion = finding => {
    const target = finding.targets?.[0] || { time: finding.time, keyTimes: finding.selectionKeys || [finding.time] };
    const channel = Object.keys(movementProperties).find(mode => movementProperties[mode] === finding.property) || 'rotate';
    selectAnimationPanel('movement');
    seekMotionTime(Math.round(target.time)); setSelectedNodeIds([finding.nodeId]);
    setMovementMode(channel); setTool(channel === 'move' ? 'translate' : channel);
    setHighlightByPanel(previous => ({ ...previous, movement: true }));
    timelineCommands.current.selectKeys?.(target.keyTimes || [target.time], { kind: 'node', id: finding.nodeId, property: finding.property });
    setCameraMode('work');
    setShowNodes(true); setCleanViews(previous => ({ ...previous, animation: false }));
    setOverlayModes(previous => setEditorDisplay(setEditorDisplay(previous, 'animation', 'bones', true), 'animation', 'nodes', true));
  };
  const replayMotion = finding => {
    const interval = model.Sequences[sequence]?.Interval;
    if (!interval) return;
    const padding = Math.max(100, Math.round((finding.end - finding.start) * .2));
    const focus = [Math.max(interval[0], Math.floor(finding.start - padding)), Math.min(interval[1], Math.ceil(finding.end + padding))];
    motion.setFocus(focus); setTime(focus[0]); setPlaying(true);
  };
  const duplicateAnimations = useMemo(() => scanGeosetAnimationDuplicates(model), [model, revision]);
  useEffect(() => { if (!model.Cameras?.[portraitCameraIndex]) setPortraitCameraIndex(model.Cameras?.length ? 0 : -1); }, [model, revision, portraitCameraIndex]);
  useEffect(() => {
    if (portraitEnabled && !model.Cameras?.length) setPortraitEnabled(false);
  }, [model, revision, sequence, portraitEnabled]);
  const paintOriginalModel=useMemo(()=>session.paintOriginalModelBytes?openDocument(session.paintOriginalModelBytes,doc.name).model:model,[session.paintOriginalModelBytes,session.id,model]);
  const animationDomain = useMemo(() => classicTimelineDomain(model, model.Sequences[sequence] ? sequence : -1, model.GlobalSequences?.[globalSeqId] > 0 ? globalSeqId : null), [model, revision, sequence, globalSeqId]);
  useLayoutEffect(() => {
    const missingSequence = sequence >= 0 && !model.Sequences[sequence];
    const missingGlobal = globalSeqId !== null && !(model.GlobalSequences?.[globalSeqId] > 0);
    if (missingSequence || missingGlobal) {
      if (missingSequence) setSequence(-1);
      if (missingGlobal) setGlobalSeqId(null);
      setPlaying(false); setTime(value => Math.max(animationDomain.start, Math.min(animationDomain.end, value)));
    }
  }, [model, revision, sequence, globalSeqId, animationDomain]);
  const selectionHistory = useMemo(() => doc && new SelectionHistory(doc), [doc]);
  const selectionState = { selectable, visibleOnly, hiddenByUser, selection, activeGeoset, uvSet, selectedNodeIds };
  useLayoutEffect(() => { const record = !poseSelectionOnly.current; poseSelectionOnly.current = false; if (selectionHistory?.observe(selectionState, { record })) setTick(value => value + 1); }, [selectionHistory, selectable, visibleOnly, hiddenByUser, selection, activeGeoset, uvSet, selectedNodeIds, revision]);
  latest.current = { session, sessions, bitReplacement, showcaseSession, doc, model, selection, checkedGeosets, activeGeosetTab, selectable, visibleOnly, hiddenByUser, mode, animationPanel, activeGeoset, uvSet, selectedNodeIds, globalSeqId, sequence, get time() { return clock.get(); }, rgbPreview, rgbSequence, vertexAnimation, renderMode, movementRenderMode, showAllGeosets, uvEntrySelection, uvEntryId, dialog, settingsTab, preferencesReady };
  useEffect(() => exposeAppForTests(() => latest.current.doc ? latest.current : { ...latest.current, session: null }), []);
  const refresh = () => setTick(value => value + 1);
  // Info stays quiet. Repeating a warning replaces it and restarts its fade.
  const say = (message, error = false) => {
    if (!error) { recordInfoForTests(message); return; }
    const warning = { id: ++warningId.current, message: 'Error: ' + message };
    setWarnings(previous => [warning, ...previous.filter(item => item.message !== warning.message)].slice(0, 2));
  };
  // A one-off tip in the toast corner: no "Error:" label, flash or sound.
  const note = message => setWarnings(previous => [{ id: ++warningId.current, message, quiet: true, title: 'Click to dismiss' }, ...previous.filter(item => item.message !== message)].slice(0, 2));
  const selectBackground = value => { setBackground(value); writeStoredText('mdlvis-preview-background', value); };
  // Backgrounds belong to Showcase only; the editors always show the plain view.
  const backgroundLibrary = usePreviewBackgrounds(mode === 'showcase', background, selectBackground, say);
  const {validSelection,selectionCount,centroid,totalVertices,totalFaces,selectedFaces} = useMemo(() => {
    const validSelection = filterVertexSelection(selection, selectable, model);
  const selectionCount = Object.values(validSelection).reduce((sum, ids) => sum + ids.length, 0);
  const centroid = [0, 0, 0];
  for (const [gi, ids] of Object.entries(validSelection)) for (const id of ids) for (let axis = 0; axis < 3; axis++) centroid[axis] += model.Geosets[gi].Vertices[id * 3 + axis] / (selectionCount || 1);
  const totalVertices = model.Geosets.reduce((sum, g, i) => sum + (selectable.has(i) ? g.Vertices.length / 3 : 0), 0), totalFaces = model.Geosets.reduce((sum, g, i) => sum + (selectable.has(i) ? g.Faces.length / 3 : 0), 0);
  let selectedFaces = 0; for (const [gi, ids] of Object.entries(validSelection)) { const picked = new Set(ids), faces = model.Geosets[gi].Faces; for (let i = 0; i < faces.length; i += 3) if (picked.has(faces[i]) && picked.has(faces[i + 1]) && picked.has(faces[i + 2])) selectedFaces++; }
    return {validSelection,selectionCount,centroid,totalVertices,totalFaces,selectedFaces};
  }, [doc, revision, selection, selectable]);
  useEffect(() => {
    if (!zoomAnchor) return;
    const anchorGeoset = model.Geosets[zoomAnchor.geosetIndex];
    if (mode !== 'vertices' || tool !== 'scale' || !anchorGeoset || zoomAnchor.vertexIndex < 0 || zoomAnchor.vertexIndex >= anchorGeoset.Vertices.length / 3 || !validSelection[zoomAnchor.geosetIndex]?.includes(zoomAnchor.vertexIndex)) clearZoomAnchor();
  }, [zoomAnchor, mode, tool, model, revision, validSelection]);
  // The NormalsXL preview is transient: any other change discards it, except
  // its own Fix facing edit, after which the panel stays open on the result.
  useEffect(() => {
    const keep = normalizerKeepRef.current === revision;
    normalizerKeepRef.current = null;
    if (!keep) setNormalizer(null);
  }, [session.id, revision, mode, selection, selectable, showAllGeosets, activeGeosetTab, dialog, settingsTab, saving]);
  const editable = !!doc && !doc.readOnly && mode !== 'animation' && mode !== 'paint' && mode !== 'showcase' && !saving;
  const edit = (label, sections, operation, options = {}) => {
    if (!doc || savingRef.current) return false;
    forgePreview?.cancel();
    try {
      const ticket = selectionHistory.captureEdit(selectionState), guard = captureUVPreviewGuard(doc.model, session.uvPreviews);
      const result = doc.apply(label, sections, m => {
        const value = operation(m);
        validateUVPreviewGuard(m, session.uvPreviews, guard);
        return value;
      }, {
        validate: options.validate,
        // Numeric fields, timeline edits and mouse drags share this commit.
        // Temporary drag poses never pay for a complete animation sweep. The
        // check uses the sections the edit actually changed, not the declared list.
        beforeCommit: portraitModeActive ? (m, changed, before) => nodeSectionsChanged(changed) && refreshPortraitExtentsAfterRigEdit(before, m) : undefined,
      });
      selectionHistory.recordEdit(ticket, selectionState); refresh(); if (result !== false) say(label); return result;
    } catch (error) { refresh(); say(error.message, true); if(options.rethrow)throw error; return false; }
  };
  const singleRigNode = selectedNodeIds.length === 1 ? model.Nodes?.[selectedNodeIds[0]] : null;
  const selectedBone = singleRigNode && model.Bones.some(bone => bone.ObjectId === singleRigNode.ObjectId) ? singleRigNode : null;
  const parentBone = singleRigNode && model.Bones.some(bone => bone.ObjectId === singleRigNode.Parent);
  const selectedRigNodes = selectedNodeIds.map(id => model.Nodes?.[id]).filter(Boolean);
  const parentedRigNodes = selectedRigNodes.filter(node => model.Bones.some(bone => bone.ObjectId === node.Parent));
  const showAttachments = () => { if (visUI) { changeOverlay('attachments', true); return; } changeOverlay('objectTypesAttachments', true); changeOverlay('objects', true); };
  const createBoneOrAttachment = type => {
    if (type === 'Bone' && !selectionCount) captureAPI.current?.focusPoint?.([0, 0, 0]);
    const created = edit(`Create ${type.toLowerCase()}`, ['Nodes', 'PivotPoints', 'Info'], current => createRigNode(current, type, validSelection));
    setBoneCreateOpen(false);
    if (created && created !== false) {
      setSelectedNodeIds([created.ObjectId]);
      if (type === 'Attachment') showAttachments();
    }
  };
  useEffect(() => { if (boneNamerOpen) boneNamerEngine.load().catch(error => say('Bone Namer: ' + error.message, true)); }, [boneNamerOpen]);
  useEffect(() => { if (autoCorpseOpen) corpseEngine.load().catch(error => say('Auto Corpse: ' + error.message, true)); }, [autoCorpseOpen]);
  useEffect(() => { if (forgeToolsOpen) forgeEngine.load().catch(error => say('Forge: ' + error.message, true)); }, [forgeToolsOpen]);
  const openBoneNamer = () => { setBoneCreateOpen(false); setAttachSourceIds([]); setBoneNamerOpen(true); };
  const commitBoneNamer = ({ rows, chosen }) => {
    const { applyBoneNames } = boneNamerEngine.get();
    const result = edit('Bone Namer', ['Nodes'], current => applyBoneNames(current, rows, chosen), { rethrow: true });
    if (result === false) return false;
    say(`Bone Namer renamed ${result.changed} bone${result.changed === 1 ? '' : 's'}.`);
    return result;
  };
  const openAttachemator = () => { setBoneCreateOpen(false); setAttachSourceIds([]); setAttachematorOpen(true); };
  const commitAttachemator = ({ rows, chosen, pivots, parents }) => {
    const result = edit('Attachemator', ['Nodes', 'PivotPoints', 'Info'], current => applyAttachmentPlan(current, rows, { chosen, pivots, parents }), { rethrow: true });
    if (result === false) return false;
    showAttachments(); setSelectedNodeIds([]);
    say(`Attachemator placed ${result.changed} attachment point${result.changed === 1 ? '' : 's'}.`);
    return result;
  };
  const deleteSelectedNode = () => {
    const ids=singleRigNode?[singleRigNode.ObjectId]:[];
    if (!ids.length) return;
    const result = edit('Delete object', ['Nodes', 'PivotPoints', 'Geosets', 'Info'], current => {for(const id of ids.sort((a,b)=>b-a))deleteRigNode(current,id);});
    if (result !== false) { setSelectedNodeIds([]); setAttachSourceIds([]); }
  };
  const renameSelectedNode = (id, value) => edit('Rename object', ['Nodes'], current => renameRigNode(current, id, value));
  const setSelectedBoneBillboarded = (id, enabled) => edit('Set bone billboarded', ['Nodes'], current => setBoneBillboarded(current, id, enabled));
  const beginAttach = () => {
    if (!selectedRigNodes.length) return;
    setCameraMode('work'); setMovementMode('select'); setAttachSourceIds(selectedRigNodes.map(node => node.ObjectId));
  };
  const finishAttach = parentId => {
    if (!attachSourceIds.length) return;
    const changed = attachSourceIds.filter(id => model.Nodes?.[id]?.Parent !== parentId);
    if (!changed.length) { setAttachSourceIds([]); return; }
    const result = edit('Attach to parent bone', ['Nodes'], current => changed.forEach(id => attachToBone(current, id, parentId)));
    if (result !== false) setAttachSourceIds([]);
  };
  const detachSelectedNode = () => {
    if (!parentedRigNodes.length) return;
    edit('Detach from parent bone', ['Nodes'], current => parentedRigNodes.forEach(node => detachFromBone(current, node.ObjectId)));
  };
  const bindSelectedVertices = kind => {
    if (!selectedBone || !selectionCount) return;
    edit(kind === 'soft' ? 'Soft bind vertices' : kind === 'hard' ? 'Hard bind vertices' : 'Detach vertices from bone', ['Geosets'], current => {
      for (const [index, ids] of Object.entries(validSelection)) if (ids.length) changeVertexBinding(current, current.Geosets[Number(index)], ids, selectedBone.ObjectId, kind);
    });
  };
  // Portrait is a view within Movement: preserve its selection, tools and undo path.
  const enterPortrait = (cameraIndex, sequenceIndex) => {
    setPortraitCameraIndex(cameraIndex); setGlobalSeqId(null);
    setSequence(sequenceIndex); setTime(model.Sequences[sequenceIndex]?.Interval[0] || 0);
    setRenderMode('textured'); setCleanViews(previous => ({ ...previous, animation: false }));
    setCameraMode('work'); setPortraitView('perspective'); setPortraitEnabled(true); setPlaying(sequenceIndex >= 0); setPortraitPreviewChanged(false);
  };
  const enablePortrait = () => {
    const cameraIndex = model.Cameras?.[portraitCameraIndex] ? portraitCameraIndex : model.Cameras?.length ? 0 : -1;
    const portraitSequence = firstPortraitSequenceIndex(model);
    if (cameraIndex < 0) {
      setDialog({ type: 'portraitSetup', missingCamera: true, missingSequence: false });
      return;
    }
    enterPortrait(cameraIndex, portraitSequence);
  };
  const currentCameraView = () => captureAPI.current?.cameraView?.();
  const completePortraitSetup = ({ duration, sourceIndex }) => {
    const cameraIndex = model.Cameras?.[portraitCameraIndex] ? portraitCameraIndex : model.Cameras?.length ? 0 : -1;
    if (cameraIndex < 0) throw Error('Use Set Current View to create a camera first.');
    const sequenceIndex = edit('Create Portrait sequence', ['Sequences', 'Geosets', 'GeosetAnims', 'Materials', 'Nodes', 'Info'], current => createPortraitSequence(current, duration, sourceIndex), { rethrow: true });
    if (sequenceIndex === false) return;
    setDialog(null); enterPortrait(cameraIndex, sequenceIndex);
  };
  const updatePortraitCamera = () => {
    const view = currentCameraView();
    if (!view) { say('The model viewport is still loading.', true); return false; }
    if (model.Cameras?.[portraitCameraIndex] && !Object.keys(changedPortraitFields(model, portraitCameraIndex, view, clock.get(), sequence)).length) {
      // The preview already matches the camera: nothing to apply or undo.
      setPortraitView('perspective'); setPortraitPreviewChanged(false); return portraitCameraIndex;
    }
    const index = edit('Set camera to current view', ['Cameras', 'BindPoses'], current => setCameraFromCurrentView(current, portraitCameraIndex, view, clock.get(), sequence));
    if (index !== false) { setPortraitCameraIndex(index); setPortraitView('perspective'); setPortraitPreviewChanged(false); }
    return index;
  };
  const newPortraitCamera = () => {
    const previewSequence = firstPortraitSequenceIndex(model), previewFrame = model.Sequences[previewSequence]?.Interval[0] || 0;
    const index = edit('New portrait camera', ['Cameras', 'BindPoses'], current => createPortraitCamera(current, framePortraitSubject(current, null, previewFrame, previewSequence)));
    if (index !== false) enterPortrait(index, previewSequence);
  };
  const promotePortraitCamera = () => {
    const index = edit('Make game portrait camera', ['Cameras','BindPoses'], current => makePortraitCamera(current, portraitCameraIndex));
    if (index !== false) { setPortraitCameraIndex(index); setPortraitPreviewChanged(false); }
  };
  const editPortraitFields = patch => {
    let changed;
    try { changed = changedPortraitFields(model, portraitCameraIndex, patch, clock.get(), sequence); } catch (error) { say(error.message, true); return false; }
    // Unchanged values are not edits: no undo step and no Modified state.
    if (!Object.keys(changed).length) return true;
    holdForEdit();
    const result = edit('Edit portrait camera', ['Cameras'], current => editPortraitCamera(current, portraitCameraIndex, changed, clock.get(), sequence));
    if (result !== false) { setPortraitView('perspective'); setPortraitPreviewChanged(false); }
    return result;
  };
  const composePortraitShot = kind => {
    const view = (portraitModeActive && currentCameraView()) || evaluateModelCamera(model, model.Cameras?.[portraitCameraIndex], clock.get(), sequence);
    const index = edit(kind === 'frame' ? 'Frame portrait subject' : kind === 'front' ? 'Front portrait shot' : 'Level portrait shot', ['Cameras','BindPoses'], current => setCameraFromCurrentView(current, portraitCameraIndex, kind === 'frame' ? framePortraitSubject(current, view, clock.get(), sequence) : portraitShot(view, kind), clock.get(), sequence));
    if (index !== false) { holdForEdit(); setPortraitView('perspective'); setPortraitPreviewChanged(false); }
  };
  const hasPortraitBackground = useMemo(() => findPortraitBackground(model) >= 0, [model, revision]);
  const portraitBackdropLook = () => (hasPortraitBackground && currentBackdropLook(model, portraitCameraIndex, clock.get(), sequence)) || lastBackdropLook();
  const placePortraitBackground = look => {
    rememberBackdropLook(look);
    const label = hasPortraitBackground ? 'Refresh portrait background' : 'Add portrait background';
    // Without a chosen look, Refresh keeps the background's own size and height.
    edit(label, ['Geosets', 'GeosetAnims', 'Materials', 'Textures', 'Bones', 'Nodes', 'PivotPoints', 'BindPoses', 'Sequences', 'Cameras', 'Info'], current => refreshPortraitBackground(current, portraitCameraIndex, { frame: clock.get(), sequenceIndex: sequence, portraitFile: /_portrait\.md[lx]$/i.test(doc.name), look, fallback: lastBackdropLook() }));
  };
  const openPortraitSequenceSetup = () => setDialog({ type: 'portraitSetup', missingCamera: !model.Cameras?.length, missingSequence: true });
  const selectControlModel = (group = controlModelGroup) => {
    try {
      const ids = group === 'all' ? modelControlRoots(model).map(root => root.id) : modelControlGroups(model)[Number(group)]?.ids;
      if (!ids?.length) throw new Error('Control Model group is unavailable.');
      setControlModelGroup(group); setControlModelIds(ids); setSelectedNodeIds(ids); setMovementMode('move'); setMovementSpace('world'); setTool('translate'); setCameraMode('work'); holdForEdit();
    } catch (cause) { say(cause.message, true); }
  };
  const setMissingPortraitCamera = () => {
    const index = updatePortraitCamera();
    if (index === false) return;
    if (dialog.missingSequence) setDialog(previous => ({ ...previous, missingCamera: false }));
    else { setDialog(null); enterPortrait(index, firstPortraitSequenceIndex(model)); }
  };
  const clearDisplay = () => {
    setOverlayModes(previous => clearQuickDisplay(previous, displayMode, visUI));
    setCleanViews(previous => ({ ...previous, [mode]: false }));
    if (mode === 'vertices') setRGBPreview(false);
  };
  const clearZoomAnchor = () => { setZoomAnchor(null); setChoosingZoomAnchor(false); };
  const openOptimizeXL = initialStage => {
    if (dialog?.type === 'optimizeModel' && dialog.child && !dialog.child.closed) { dialog.child.focus(); return; }
    const child = openOptimizeXLWindow(window);
    if (!child) { say('The OptimizeXL window could not be opened.', true); return; }
    setDialog({ type:'optimizeModel', child, initialStage });
  };
  // Animations does not show the bones picked in Movement or Bones, yet any
  // node selection takes Visibility & Color away from the checked geosets.
  // Park those bones on entering Animations and give them back on leaving
  // unless Animations picked its own nodes; neither step is an undo entry.
  const parkNodeSelection = () => {
    if (selectedNodeIds.length) { session.parkedNodeIds = selectedNodeIds; poseSelectionOnly.current = true; setSelectedNodeIdsState([]); }
    setMaterialVisibility(null);
  };
  const returnParkedNodes = () => {
    const parked = session.parkedNodeIds; delete session.parkedNodeIds;
    if (!parked || selectedNodeIds.length) return false;
    const existing = new Set(model.Nodes.filter(Boolean).map(node => node.ObjectId)), ids = parked.filter(id => existing.has(id));
    if (!ids.length) return false;
    poseSelectionOnly.current = true; setSelectedNodeIdsState(ids); return true;
  };
  const selectMode = async next => {
    if (!doc && !['vertices', 'showcase'].includes(next)) return;
    if (bitReplacement && next !== 'vertices') return;
    if (savingRef.current || next === mode && next !== 'uv') { if (next === 'vertices') setUVFocused(false); return; }
    // Views drawn by the Warcraft preview need keyframe tracks: offer the fix first.
    if (['bones', 'animation', 'showcase'].includes(next) && !(next === 'showcase' && showcaseSession) && doc && !doc.readOnly && plainTrackValues(doc.model).length) { setDialog({ type: 'trackFix', next }); return; }
    sketchStore.clearTool();
    // Function-key mode changes can remove a focused blur-committed field
    // before React sees its blur. Commit that pending value while its editor
    // is still mounted (notably the final RGB channel in Animations).
    document.activeElement?.blur?.();
    if (mode === 'showcase') { const pending = []; window.dispatchEvent(new CustomEvent('mdlvis-flush-captures', { detail: pending })); await Promise.all(pending); }
    if (mode === 'paint') { window.dispatchEvent(new CustomEvent('mdlxl-paint-flush')); if (session.paintProject && !await applyPaintToModel()) return; setRenderMode('textured'); setSelectable(new Set(visiblePaintGeosets(paintOriginalModel, activeGeoset))); setShowAllGeosets(false); }
    if (next === 'paint' && session.paintAppliedRevision !== undefined) { session.paintWorkingModel = structuredClone(doc.model); adoptCommittedPaintMaterials(session.paintProject, session.paintWorkingModel); session.paintWorkingRevision++; }
    if (next === 'uv' && uvWindow) { setUVWindow(previous => ({ ...previous, minimized: false })); setUVFocused(true); return; }
    if (next === 'uv') {
      const entry = captureUVSelection(model, validSelection, selectable), eligible = Object.keys(entry)[0];
      if (eligible === undefined) return;
      setUVEntrySelection(entry); setUVEntryId(value => value + 1);
      if (!entry[activeGeoset]?.length) { setActiveGeoset(Number(eligible)); setUvSet(0); }
    }
    setUVFocused(next === 'uv');
    if (next !== 'vertices') clearZoomAnchor();
    if (next !== 'bones') { setAttachSourceIds([]); setBoneCreateOpen(false); }
    if (next !== 'animation') returnParkedNodes();
    setMode(next === 'uv' ? 'vertices' : next); setPlaying(false); setLiveUV(null);
    if (next === 'uv') { setUVWindow({ minimized: false, expanded: true, position: null }); setGlobalSeqId(null); setSequence(-1); setTime(0); }
    if (next === 'animation' && mode !== next && sequence < 0 && globalSeqId === null && model.Sequences.length) { setSequence(0); setTime(model.Sequences[0].Interval[0]); }
  };
  // A body made by the Model Maker's Edit UV: its tab shows with that piece selected, then the UV Wrapper opens on it.
  const openUVOnInstall = useRef(null);
  useEffect(() => {
    if (!openUVOnInstall.current || openUVOnInstall.current !== session) return;
    openUVOnInstall.current = null;
    selectMode('uv');
  });
  const selectAnimationPanel = async panel => {
    if (bitReplacement) return;
    if (panel === 'animations' && !(mode === 'animation' && animationPanel === 'animations')) parkNodeSelection();
    if (panel === 'movement') setCleanViews(previous => ({ ...previous, animation: false }));
    if (panel === 'movement' && !returnParkedNodes() && !selectedNodeIds.length && model.Nodes?.length) setSelectedNodeIds([model.Nodes[0].ObjectId]);
    setAnimationPanel(panel);
    await selectMode('animation');
  };

  const setWorkTool = next => {
    forgePreview?.cancel();
    sketchStore.clearTool();
    const movement = next === 'translate' ? 'move' : next;
    if (uvEditing) { uvAction('tool', movement); return; }
    if (rigWorkspace && (movementRestricted(movement, restrictions) || restPose && !['select','move'].includes(movement))) return;
    if(next!=='scale'||tool==='scale')clearZoomAnchor();
    if (mode === 'bones') setAttachSourceIds([]);
    setTool(next); setCameraMode('work');
    if (rigWorkspace) setMovementMode(movement);
  };
  const toggleMiddleCamera = () => {
    sketchStore.clearTool();
    if (cameraMode !== 'rotate') { setCameraMode('rotate'); return; }
    setCameraMode('work');
    if (tool === 'rotate') setTool('select');
    if (rigWorkspace && movementMode === 'rotate') setMovementMode('select');
  };
  const selectSequence = index => { setGlobalSeqId(null); setSequence(index); setTime(model.Sequences[index]?.Interval[0] || 0); };
  const selectTimeline = value => { if (portraitModeActive && String(value).startsWith('global:')) return; if (String(value).startsWith('global:')) { setGlobalSeqId(Number(value.split(':')[1])); setSequence(-1); setTime(0); } else selectSequence(Number(value)); };
  const showParticlePreview = value => changePreferences(previous => ({ ...previous, graphics: { ...previous.graphics, particles: value } }));
  const texturedModel = useMemo(() => uvPreviewModel(model, session.uvPreviews), [model, revision, session.uvPreviews]);
  const previewModel = useMemo(() => {
    const result = uvPreviewModel(texturedModel, {}, liveUV);
    if (!uvWindow || !uvSet || !result.Geosets[activeGeoset]?.TVertices?.[uvSet]) return result;
    const materialID = result.Geosets[activeGeoset].MaterialID, mapped = { ...result, Geosets: result.Geosets.slice() };
    for (const index of new Set([...Object.keys(uvEntrySelection).map(Number), activeGeoset])) {
      const g = result.Geosets[index]; if (!g || g.MaterialID !== materialID || !g.TVertices?.[uvSet]) continue;
      mapped.Geosets[index] = { ...g, TVertices: g.TVertices.map((value, i) => i === 0 ? g.TVertices[uvSet] : value) };
    }
    return mapped;
  }, [texturedModel, liveUV, uvWindow, uvSet, activeGeoset, uvEntrySelection]);
  const hasUVPreview = Object.keys(session.uvPreviews).length > 0;
  const hasTrackDrafts = Object.keys(session.animationDrafts).length > 0;
  const hasPaintChanges = !!session.paintProject?.dirty;
  const previewSuspended = saving || (!!settingsTab && settingsTab !== 'visuals') || (!!dialog && dialog.type !== 'resource');
  // full: the Library button shows every game file; texture pickers (UV, managers) stay texture-only.
  const openLibrary = (preview = uvEditing, full = false, tab) => setDialog({ type: 'library', preview, full, tab, host: preview && uvWindow ? 'uv' : 'main', returnTo: dialog?.type === 'resource' ? dialog : null });
  const openParticles = (id, initialView) => {
    // Like Forge, the Emitter Editor started with no model works in a new one.
    if (!doc) { install(newSession(createEmptyDocument(preferences.newModelVersion))); setDialog({ type: 'particles', initialView, selection: {} }); return; }
    const effects = effectNodes(model), selected = Number.isInteger(id) ? id : selectedNodeIds.at(-1);
    const nodeId = effects.find(({ node }) => node.ObjectId === selected)?.node.ObjectId
      ?? model.RibbonEmitters[0]?.ObjectId ?? effects[0]?.node.ObjectId;
    setDialog({type:'particles',nodeId,initialView,attachmentId:singleRigNode&&[...model.Bones,...model.Helpers,...model.Attachments].some(node=>node.ObjectId===singleRigNode.ObjectId)?singleRigNode.ObjectId:undefined,selection:validSelection});
  };
  const inspectGeoset = index => { if(model.Geosets[index])setActiveGeoset(index); };
  const openNodeManager = () => setDialog({ type: 'resource', kind: 'Nodes' });
  const controlsWholeModel = ids => portraitModeActive && portraitSequenceIndices(model).includes(sequence) && controlModelIds.length > 0 && ids.length === controlModelIds.length && controlModelIds.every(id => ids.includes(id));
  const moveNodes = payload => {
    const pose=payload.restPose??restPose;
    const change = {...payload, restPose:pose, workplaneEnabled: payload.workplaneEnabled ?? workplaneEnabled, workplane:payload.workplane??workplane, restrictions, globalSeqId: pose ? null : globalSeqId};
    if (movementRestricted(payload.mode || movementMode, restrictions)) return false;
    holdForEdit(); if (!pose) setTime(payload.time ?? clock.get());
    const ids = payload.nodeIds || selectedNodeIds, controlModel = controlsWholeModel(ids) && ['move', 'rotate'].includes(change.mode);
    const result = edit(controlModel ? 'Control Model' : pose ? 'Move rest-pose nodes' : 'Transform bones and nodes', pose ? ['Nodes','PivotPoints'] : ['Nodes'], m => controlModel ? applyPortraitModelTransform(m, ids, Math.round(payload.time ?? clock.get()), payload.sequenceIndex ?? sequence, change) : applyMovementTransform(m, ids, Math.round(payload.time ?? clock.get()), payload.sequenceIndex ?? sequence, change));
    if (result !== false) liveMovementRevision.current = doc.revision;
    return result;
  };
  const commitPose = payload => {
    if (restPose || !rigWorkspace || doc.readOnly || saving || globalSeqId !== null || payload.model !== model || payload.revision !== doc.revision || payload.frame !== Math.round(clock.get()) || payload.inputSequence !== sequence) return false;
    holdForEdit();
    const result = edit(payload.label, ['Nodes'], current => applyMovementPose(current, payload.changes, payload.frame, payload.sequence, restrictions), { rethrow: true });
    if (result !== false) {
      liveMovementRevision.current = doc.revision;
      if (result && payload.bends?.length) changePose(withPoseResult(session.pose, payload));
    }
    return result;
  };
  const chooseSets = next => { next = new Set([...next].filter(index => tabVisibleGeosets.has(index) && !hiddenByUser.has(index))); if (mode === 'animation' && animationPanel === 'animations') { setSelectedNodeIds([]); setMaterialVisibility(null); } setSelectable(next); setSelection(previous => filterVertexSelection(previous, next, model)); setActiveGeoset(previous => next.has(previous) ? previous : next.size ? next.values().next().value : -1); };
  const stepGeoset = direction => {
    const indices = [...tabVisibleGeosets], index = indices.indexOf(activeGeoset);
    if (indices.length) chooseSets(new Set([indices[index < 0 ? (direction > 0 ? 0 : indices.length - 1) : (index + direction + indices.length) % indices.length]]));
  };
  const leaveGeosetVisible = index => {
    setVisibleOnly(previous => { const pinned = new Set(previous); pinned.has(index) ? pinned.delete(index) : pinned.add(index); return pinned; });
    if (!visibleOnly.has(index)) setHiddenByUser(previous => { const hidden = new Set(previous); hidden.delete(index); return hidden; });
  };
  const hideGeoset = index => {
    if (!hiddenByUser.has(index)) {
      chooseSets(new Set([...selectable].filter(value => value !== index)));
      setVisibleOnly(previous => { const pinned = new Set(previous); pinned.delete(index); return pinned; });
    }
    setHiddenByUser(previous => { const hidden = new Set(previous); hidden.has(index) ? hidden.delete(index) : hidden.add(index); return hidden; });
  };
  const chooseSet = (index, event, checked) => { const shift = !!(event.shiftKey || event.nativeEvent?.shiftKey), ctrl = !!(event.ctrlKey || event.metaKey || event.nativeEvent?.ctrlKey); const next = chooseGeosets(selectable, index, { shift, ctrl, checked, anchor: rangeAnchor.current, count: model.Geosets.length }); chooseSets(next); if (next.has(index)) setActiveGeoset(index); setUvSet(0); if (!shift) rangeAnchor.current = index; };
  const selectAll = () => { if(mode==='paint')return window.dispatchEvent(new CustomEvent('mdlxl-paint-command',{detail:'all'})); if(uvEditing)return uvAction('select-all'); if (mode === 'animation' || mode === 'bones') { setSelectedNodeIds(model.Nodes.filter(Boolean).map(node => node.ObjectId)); return; } const next = {}; for (const gi of selectable) { next[gi] = Array.from({ length: model.Geosets[gi]?.Vertices.length / 3 || 0 }, (_, i) => i); } setSelection(next); };
  const frame = selectionOnly => window.dispatchEvent(new CustomEvent('mdlvis-frame', { detail: { selection: !!selectionOnly } }));
  const isPreviewMode = cleanAnimationPreview || mode==='uv';
  // Movement keeps its own render mode (Bone influence by default); the other
  // editors share the ordinary one, which never holds Bone influence.
  const boneInfluenceAvailable = mode === 'animation' && animationPanel === 'movement';
  const viewRenderMode = boneInfluenceAvailable ? movementRenderMode : renderMode === 'influence' ? 'wireframe' : renderMode;
  const setChosenRenderMode = boneInfluenceAvailable ? setMovementRenderMode : setRenderMode;
  const effectiveRenderMode = mode === 'uv' ? 'textured' : isPreviewMode ? (previewRenderModes[mode] || 'textured') : cleanView ? 'textured' : viewRenderMode;
  const setViewRenderMode = next => {
    if (uvEditing) return;
    if (isPreviewMode) setPreviewRenderModes(previous=>({...previous,[mode]:next}));
    else { setChosenRenderMode(next); setCleanViews(previous=>({...previous,[mode]:false})); }
  };
  // F swaps between Textured View and whichever view the user last chose here.
  const textureToggleContext = isPreviewMode ? `preview:${mode}` : boneInfluenceAvailable ? 'movement' : 'editor';
  if (effectiveRenderMode !== 'textured') untexturedModes.current[textureToggleContext] = effectiveRenderMode;
  const toggleTextured = () => setViewRenderMode(textureToggleTarget(effectiveRenderMode, untexturedModes.current[textureToggleContext], boneInfluenceAvailable ? 'influence' : 'wireframe'));
  const uvAction = (kind, value) => window.dispatchEvent(new CustomEvent('mdlvis-uv-action', { detail: { kind, value } }));

  function releaseUnusedTextureUrls() {
    const keep = new Set([...[...(latest.current.sessions || []), latest.current.session, ...aiReferences.current, ...aiDrafts.current.values(), ...Array.from(aiBridge?.targets.values() || [], t => t.job).filter(Boolean)].flatMap(item => [...item.assets.values()]), ...(latest.current.showcaseSession?.assets.values()||[]), ...(clipboard.current?.assets.values() || [])].map(asset=>asset.url));
    for(const url of textureUrls.current) if(!keep.has(url)) {URL.revokeObjectURL(url);textureUrls.current.delete(url);}
  }
  useEffect(() => {
    const owners = new Set(sessions.map(item => item.id));
    for (const reference of aiReferences.current) {
      if (!owners.has(reference.referenceOwnerId)) nextTextureResolution(reference);
    }
    aiReferences.current = aiReferences.current.filter(item => owners.has(item.referenceOwnerId));
    releaseUnusedTextureUrls();
  },[sessions, session.assets,showcaseSession,showcaseSession?.assets]);
  useEffect(() => () => {for(const url of textureUrls.current)URL.revokeObjectURL(url);textureUrls.current.clear();},[]);
  const nextTextureResolution = target => {
    const generation = (textureResolutions.current.get(target) || 0) + 1;
    textureResolutions.current.set(target, generation); return generation;
  };
  async function loadTextures(records, target = session, { resolutionGeneration = null, source = 'manual' } = {}) {
    if (!target.doc) return 0;
    if (resolutionGeneration === null) nextTextureResolution(target);
    const current = () => resolutionGeneration === null || textureResolutions.current.get(target) === resolutionGeneration;
    if (!current()) return 0;
    // Replacing a configured Warcraft folder must also remove old native
    // bytes that the newly selected folder did not provide. User-loaded
    // texture files remain available as explicit overrides.
    const assets = source === 'gameData' ? new Map([...target.assets].filter(([, asset]) => asset.source !== 'gameData')) : new Map(target.assets);
    const createdUrls = []; let count = 0;
    const discard = () => { for (const url of createdUrls) { URL.revokeObjectURL(url); textureUrls.current.delete(url); } };
    for (const record of records || []) {
      try {
        if (!current()) { discard(); return 0; }
        const bytes = await readInputBytes(record), name = record.logicalName || record.texturePath || record.webkitRelativePath || record.name;
        if (!name) continue;
        if (source === 'gameData' && assets.get(gamePathKey(name))?.source === 'gameFile') continue;
        const previous = target.assets.get(gamePathKey(name)), assetSource = isForgeAssetPath(name) ? 'forge' : source;
        if (previous?.name === name && previous.source === assetSource && sameTextureBytes(previous.bytes, bytes)) { assets.set(gamePathKey(name), previous); assets.set(gamePathKey(name.split(/[\\/]/).at(-1)), previous); count++; continue; }
        const asset = { name, bytes, source: assetSource }; const mime = /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.webp$/i.test(name) ? 'image/webp' : null;
        if (mime) { asset.url = URL.createObjectURL(new Blob([bytes], { type: mime })); textureUrls.current.add(asset.url); createdUrls.push(asset.url); }
        if (!current()) { discard(); return 0; }
        assets.set(gamePathKey(name), asset); assets.set(gamePathKey(name.split(/[\\/]/).at(-1)), asset); count++;
      } catch (error) { say(`${record.name || 'Texture'}: ${error.message}`, true); }
    }
    if (!current()) { discard(); return 0; }
    const unchanged = assets.size === target.assets.size && [...assets].every(([key, asset]) => target.assets.get(key) === asset);
    if (!unchanged) { target.assets = assets; releaseUnusedTextureUrls(); if (latest.current.session.id === target.id || latest.current.showcaseSession?.id === target.id) refresh(); }
    return count;
  }
  function resolveTextures(target = session) {
    if (!target.doc || !hasDesktop('resolveTextures')) return Promise.resolve();
    const names = target.doc.model.Textures.map(texture => texture.Image).filter(Boolean);
    if (!names.length) return Promise.resolve();
    const key = JSON.stringify([target.path, names, settings.current.gameData, settings.current.gameDataSources, settings.current.gameDataDiscovery]);
    const pending = pendingTextureResolutions.current.get(target);
    if (pending?.key === key && textureResolutions.current.get(target) === pending.generation) return pending.promise;
    const generation = nextTextureResolution(target), request = { key, generation };
    request.promise = (async () => {
      try {
        // Validate loose files again on re-entry, but preserve the existing assets
        // and renderer when their bytes did not change. Concurrent callers share I/O.
        const records = await resolveGameFiles(names, target.path);
        if (textureResolutions.current.get(target) !== generation) return;
        await loadTextures(records, target, { resolutionGeneration: generation, source: 'gameData' });
      } catch (error) { say(error.message, true); }
      finally { if (pendingTextureResolutions.current.get(target) === request) pendingTextureResolutions.current.delete(target); }
    })();
    pendingTextureResolutions.current.set(target, request); return request.promise;
  }
  const recovery = useMemo(() => createRecoveryCheckpointer(payload => window.desktop?.writeRecovery ? window.desktop.writeRecovery(payload) : browserRecovery('put', payload), { binary: !!window.desktop?.writeRecovery }), []);
  const checkpoint = recovery.checkpoint;
  function rememberSessionView(target = session) {
    if (!target?.doc) return;
    const view=target===latest.current.session?latest.current:{ mode, animationPanel, checkedGeosets, activeGeosetTab, selectable, visibleOnly, hiddenByUser, selection, activeGeoset, uvSet, selectedNodeIds, globalSeqId, sequence, time: clock.get(), rgbPreview, rgbSequence, vertexAnimation, renderMode, movementRenderMode, showAllGeosets };
    target.viewState = { mode:view.mode, animationPanel:view.animationPanel, selectable:new Set(view.checkedGeosets), activeGeosetTab:view.activeGeosetTab, visibleOnly:new Set(view.visibleOnly), hiddenByUser:new Set(view.hiddenByUser), selection:structuredClone(view.selection), activeGeoset:view.activeGeoset, uvSet:view.uvSet, selectedNodeIds:[...view.selectedNodeIds], globalSeqId:view.globalSeqId, sequence:view.sequence, time:view.time, rgbPreview:view.rgbPreview, rgbSequence:view.rgbSequence, vertexAnimation:view.vertexAnimation, renderMode:view.renderMode, movementRenderMode:view.movementRenderMode, showAllGeosets:view.showAllGeosets, uvEntrySelection:structuredClone(view.uvEntrySelection), uvEntryId:view.uvEntryId };
  }
  function restoreSessionView(target) {
    const viewState = target ? target.viewState || (target.viewState = defaultSessionView(target.doc.model)) : defaultSessionView(emptyScene);
    setActiveGeosetTab(viewState.activeGeosetTab || 'all'); setMode(viewState.mode); setAnimationPanel(viewState.animationPanel); setSelectable(new Set(viewState.selectable)); setVisibleOnly(new Set(viewState.visibleOnly)); setHiddenByUser(new Set(viewState.hiddenByUser)); setSelection(structuredClone(viewState.selection)); setActiveGeoset(viewState.activeGeoset); setUvSet(viewState.uvSet); setSelectedNodeIds([...viewState.selectedNodeIds]); setGlobalSeqId(viewState.globalSeqId); setSequence(viewState.sequence); setTime(viewState.time); setRGBPreview(viewState.rgbPreview); setRGBSequence(viewState.rgbSequence); setRenderMode(viewState.renderMode); setMovementRenderMode(viewState.movementRenderMode || 'influence'); setShowAllGeosets(viewState.showAllGeosets);
    setVertexAnimation(viewState.vertexAnimation || { enabled: false, index: 0 });
    setUVWindowState(target?.uvWindow || null); setUVFocused(false); setUVEntrySelection(viewState.uvEntrySelection || {}); setUVEntryId(viewState.uvEntryId || 0);
    setPlaying(false); setAttachSourceIds([]); setLiveUV(null); setNormalizer(null); setDialog(null); setContext(null); setPortraitEnabled(false); setShowcaseSession(null); setCleanViews({}); rangeAnchor.current = 0;
  }
  function activateSession(next, { remember = true } = {}) {
    if (!next || next === session || savingRef.current || bitReplacement) return;
    window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
    if (remember) {
      rememberSessionView(session);
      if (sessionDirty(session)) checkpoint(session).catch(error => say(`Recovery checkpoint failed: ${error.message}`, true));
    }
    setSession(next); restoreSessionView(next);
    if (latest.current.preferencesReady) resolveTextures(next);
    say(next.doc.hdViewOnly ? HD_VIEW_ONLY_MESSAGE : next.doc.readOnly ? 'Read-only model; original data retained.' : `Switched to ${next.doc.name}`, next.doc.hdViewOnly || next.doc.readOnly);
  }
  function install(next, { replace = false } = {}) {
    const history = settings.current; next.doc.configureHistory({ budgetBytes: history.historyBudgetBytes ?? 512 * 1024 * 1024, maxSteps: history.historyMaxSteps ?? 10000 });
    // Effects from earlier versions used generated pictures; point them at the stock game pictures (one undo step).
    if (!next.doc.readOnly && next.doc.model.Textures?.some(t => nativeStarterTexture(t.Image))) next.doc.apply('Use stock effect pictures', ['Textures'], repointStarterTextures);
    const currentSessions = latest.current.sessions || sessions, active = latest.current.session || session;
    if (latest.current.bitReplacement) {
      setSessions([...currentSessions, next]);
      return;
    }
    const nextSessions = replace ? currentSessions.map(item => item === active ? next : item) : [...currentSessions, next];
    if (!replace) rememberSessionView(active);
    setSessions(nextSessions); setSession(next); restoreSessionView(next);
    say(next.doc.hdViewOnly ? HD_VIEW_ONLY_MESSAGE : next.doc.readOnly ? 'Read-only model; original data retained.' : `Opened ${next.doc.name}`, next.doc.hdViewOnly || next.doc.readOnly);
    if (next.doc.hdViewOnly) setNotice(next.doc.hdBorderline ? { message: HD_BORDERLINE_MESSAGE, convert: next } : { message: HD_VIEW_ONLY_MESSAGE });
    // The boot effect resolves once after installing the initial model and settings.
    if (latest.current.preferencesReady) resolveTextures(next);
  }
  function convertToSD(target) {
    if (target !== (latest.current.session || session)) return;
    try { install(newSession(target.doc.convertToSD(), target.path, target.assets), { replace: true }); say(HD_CONVERTED_MESSAGE, true); }
    catch (error) { say(error.message, true); }
  }
  function removeSession(target) {
    const currentSessions = latest.current.sessions || sessions, index = currentSessions.indexOf(target);
    if (index < 0) return;
    aiBridge?.closeDocument(target.id);
    const remaining = currentSessions.filter(item => item !== target);
    setSessions(remaining);
    if (target === (latest.current.bitReplacement?.original ?? latest.current.session ?? session)) {
      const next = remaining[Math.min(index, remaining.length - 1)] ?? null;
      if (!next) {
        sketchStore.clearTool(); clearZoomAnchor();
        setForgeToolsOpen(false); setForgePreview(null); setForgePicking(null);
        setAutoCorpseOpen(false); setBoneNamerOpen(false); setAttachematorOpen(false);
      }
      setSession(next); restoreSessionView(next); say(`Closed ${target.doc.name}`);
    } else { releaseUnusedTextureUrls(); refresh(); }
  }
  function requestCloseSession(target) {
    if (savingRef.current) return;
    if (target === bitReplacement?.original) { setDialog({ type: 'closeTab', target, replacement: true }); return; }
    closeModelTab(target);
  }
  function closeModelTab(target) {
    window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
    if (target === session) rememberSessionView(target);
    if (sessionDirty(target)) setDialog({ type: 'closeTab', target });
    else removeSession(target);
  }
  async function loadFile(record) {
    try {
      const bytes=await readInputBytes(record);
      if(/\.mdlxlpaint$/i.test(record.name)){
        const restored=await restorePaintProject(bytes);
        if(!restored.modelBytes)throw new Error('The paint project does not contain its working model.');
        const opened=openDocument(restored.originalModelBytes||restored.modelBytes,restored.modelName||record.name.replace(/\.mdlxlpaint$/i,'.mdl'));
        if(!opened.model||opened.version==null)throw new Error('The paint project contains no readable model. The current model was kept.');
        const next=newSession(opened,null);next.paintProject=restored.project;next.paintOriginalModelBytes=restored.originalModelBytes;next.paintWorkingModel=openDocument(restored.modelBytes,restored.modelName).model;if(next.paintProject.materialMode){repairPaintMaterials(next.paintProject,opened.model,next.paintWorkingModel);validatePaintAssignments(next.paintProject,next.paintWorkingModel);}install(next);
        if(restored.sourceTextures.length)await loadTextures(restored.sourceTextures,next,{source:'paint-project'});
        setRenderMode('textured');setView('perspective');setMode('paint');say(paintMessage('paint.projectOpened'));refresh();return;
      }
      const opened = openDocument(bytes, record.name); if (!opened.model || opened.version == null) throw new Error('This file has no readable model header. The current model was kept.'); install(newSession(opened, record.path || null));
    } catch (error) { say(error.message, true); }
  }
  // A model from the Library's game files opens as a new unsaved tab. Its
  // textures come from the same game module (Reforged, Forsaken Kingdom) and
  // are kept when the ordinary game-data lookup runs for the new tab.
  async function openGameModel({ name, bytes, textures = [] }) {
    const opened = openDocument(bytes, name); if (!opened.model || opened.version == null) throw new Error('This file has no readable model header.');
    const next = newSession(opened, null);
    await loadTextures(textures, next, { source: 'gameFile' });
    install(next); say(`Opened ${name} from the game files. Save As keeps your own copy.`);
  }
  // Files dragged from Explorer open like File > Open: with their real path, so
  // neighbouring textures resolve, Save writes back and Recent Files remembers them.
  function dragFiles(event) {
    event.preventDefault();
    if (bitReplacement || ![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.dataTransfer.dropEffect = 'copy'; setFileDrag(true);
    clearTimeout(fileDragTimer.current); fileDragTimer.current = setTimeout(() => setFileDrag(false), 250);
  }
  async function dropFiles(event) {
    event.preventDefault(); clearTimeout(fileDragTimer.current); setFileDrag(false);
    if (bitReplacement) return;
    const dropped = [...event.dataTransfer.files], models = dropped.filter(file => /\.(mdl|mdx|mdlxlpaint)$/i.test(file.name));
    try {
      if (!models.length) { if (dropped.length) await loadTextures(dropped); return; }
      const showcase = mode === 'showcase', paths = models.map(file => window.desktop?.droppedPath?.(file) || '');
      const records = paths.some(Boolean) ? await window.desktop.openDropped(paths.filter(Boolean), showcase) : [];
      records.push(...models.filter((_, index) => !paths[index]));
      if (showcase) await loadShowcaseModel(records[0]); else await queueModelRecords(records);
    } catch (error) { say(error.message, true); }
  }
  function queueModelRecords(records) {
    modelOpenQueue.current=modelOpenQueue.current.catch(()=>{}).then(async()=>{for(const record of records||[]){await loadFile(record);await new Promise(resolve=>requestAnimationFrame(resolve));}});
    return modelOpenQueue.current;
  }
  async function loadShowcaseModel(record){
    try{
      record ||= await window.desktop?.openShowcaseModel();if(!record)return;
      const opened=openDocument(await readInputBytes(record),record.name);
      if(!opened.model||opened.version==null)throw Error('This file has no readable model. The Showcase model was kept.');
      const next=newSession(opened,record.path||null);
      latest.current.showcaseSession=next;setShowcaseSession(next);
      await resolveTextures(next);refresh();say('Showcase: '+record.name);return next;
    }catch(error){say(error.message,true);}
  }
  useEffect(()=>{if(mode==='showcase')setShowcaseVisited(true);},[mode]);
  async function showRecent() { try { setRecentFiles(await window.desktop.recent()); setDialog({type:'recent'}); } catch(error) { say(error.message,true); } }
  function openRecent(path) { if(mode==='showcase'){window.desktop.openRecent(path,true).then(loadShowcaseModel).catch(error=>say(error.message,true));return;} window.desktop.openRecent(path).then(loadFile).catch(error=>say(error.message,true)); }
  async function clearRecent() { try { setRecentFiles(await window.desktop.clearRecent()); say('Recent files history cleared.'); } catch(error) { say(error.message,true); } }
  function open() { if(mode==='showcase'){if(window.desktop)loadShowcaseModel();else files.current.click();return;} (async () => { try { if (window.desktop) { const records = await window.desktop.open(); if (records?.length) await loadFile(records[0]); } else files.current.click(); } catch (error) { say(error.message, true); } })(); }
  function repairDuplicateAnimations(options) {
    if (doc.readOnly || saving) return;
    const report = edit('Fix duplicate geoset animations', ['GeosetAnims', 'Bones', 'Geosets', 'Info'], m => repairGeosetAnimations(m, options));
    if (report === false) return;
    setDialog(null);
    say('Fixed duplicate geoset animations. Undo reverses it.');
  }
  async function save(saveAs = false, requestedFormat = session.doc?.format, target = session, calculateSaveExtents = false) {
    if (!target.doc || savingRef.current) return false;
    if (target.doc.hdViewOnly) { say(HD_VIEW_ONLY_MESSAGE, true); setNotice({ message: HD_VIEW_ONLY_MESSAGE }); return false; }
    if (Object.keys(target.animationDrafts).length) { if (target !== session) activateSession(target); setAnimationPanel('animations'); selectMode('animation'); say('Press Bake Text in Animations to apply the edited track text before saving.', true); return false; }
    if (!target.doc.readOnly && plainTrackValues(target.doc.model).length) { if (target !== session) activateSession(target); setDialog({ type: 'trackFix', save: { saveAs, format: requestedFormat, calculateSaveExtents } }); return false; }
    savingRef.current = true; setSaving(true);
    const previousPath = target.path;
    try {
      const pending = target.uvPreviews, hasPreviews = Object.keys(pending).length > 0;
      // Copying the model and calculating extents can take seconds: let "Saving…" paint first (the
      // first frame callback runs before that frame paints, so wait for the second).
      if (hasPreviews || calculateSaveExtents) await afterPaint(2);
      const staged = hasPreviews || calculateSaveExtents ? EditorDocument.restoreRecoveryState(target.doc.captureRecoveryState({ includeHistory: false })) : target.doc;
      const extentSections = ['Info', 'Sequences', 'Geosets'];
      let extentChanges = [], extentWarning;
      if (calculateSaveExtents) {
        try {
          if (staged.apply('Calculate extents', extentSections, model => { calculateExtents(model, { necessaryOnly: defaultExtentsChoice(model) === 'necessary' }); })) {
            const sections = model => Object.fromEntries(extentSections.map(key => [key, model[key]]));
            extentChanges = createChanges(sections(target.doc.model), sections(staged.model));
          }
        } catch (error) { extentWarning = translate('Extents were left as they were. {0}').replace('{0}', () => error.message); }
      }
      if (hasPreviews) staged.apply('Save UV texture previews', ['Geosets', 'Textures', 'Materials'], m => applyUVPreviews(m, pending));
      const unfinished = forgeSaveBlock(staged.model);
      if (unfinished) { say(unfinished, true); setNotice({ title: 'Save', message: unfinished }); return false; }
      // Save As must bring reopened Forge textures along, even before preview
      // resolution completes or when texture rendering is disabled.
      const missing = missingForgeAssetPaths(target.assets, staged.model);
      if (missing.length && hasDesktop('resolveTextures')) {
        const records = await resolveGameFiles(missing, target.path);
        await loadTextures(records, target, { source: 'forge' });
      }
      if (missingForgeAssetPaths(target.assets, staged.model).length) throw Error('A Forge texture is missing. Load the model beside its MDLxL_Forge folder, or import the missing texture before saving.');
      const prepared = await prepareModelSaveAsync(staged,requestedFormat,target.doc.name);
      let removeData = false;
      if (prepared.editorDataBytes > 512) {
        removeData = await new Promise(resolve => setSaveDataChoice({ name: prepared.name, bytes: prepared.editorDataBytes, resolve }));
        if (removeData === null) return false;
      }
      const { format, name } = prepared, bytes = removeData ? prepared.withoutEditorData : prepared.bytes;
      let savedName = name, backupPath;
      if (window.desktop) {
        const result = await window.desktop.save({ bytes, name, path: target.path, format, saveAs: saveAs || format !== target.doc.format, forgeAssets: retainedForgeAssets(target.assets, staged.model), unreadable: prepared.unreadable });
        if (!result) return false;
        if (result.backupFailed) {
          if (saveAs) setDialog(previous => previous?.type === 'saveFormat' ? null : previous);
          setNotice({ title: 'Save', message: translate('The saved model could not be read back and the safety copy could not be made. The previous file is intact. Use Save as to choose another location.'), saveAs: () => save(true, requestedFormat, target, calculateSaveExtents) });
          return false;
        }
        if (!prepared.unreadable) target.path = result.path;
        savedName = result.name; backupPath = result.backupPath;
        say(`Saved ${result.name}`);
      }
      else { const forgeAssets=retainedForgeAssets(target.assets,staged.model), blob=forgeAssets.length?forgeExportArchive(name,bytes,forgeAssets):new Blob([bytes]); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = forgeAssets.length?name.replace(/\.(mdl|mdx)$/i,'')+'.zip':name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); say(`Downloaded ${name}`); }
      if (prepared.notes?.length || extentWarning) say([...(prepared.notes || []), ...(extentWarning ? [extentWarning] : [])].join(' '), true);
      if (extentChanges.length) target.doc.apply('Calculate extents', extentSections, model => applyChanges(model, extentChanges));
      if (prepared.unreadable) {
        target.doc.unreadableSave = true;
        if (saveAs) setDialog(previous => previous?.type === 'saveFormat' ? null : previous);
        setNotice({ title: 'Save', message: backupPath
          ? translate('The saved file could not be read back. The previous file was copied to {0}.').replace('{0}', () => backupPath)
          : translate('The saved file could not be read back.') });
        if (latest.current.session.id === target.id) refresh();
        return false;
      }
      if (hasPreviews) target.doc.apply('Save UV texture previews', ['Geosets', 'Textures', 'Materials'], m => applyUVPreviews(m, pending));
      if (removeData && !target.doc.readOnly) target.doc.apply('Remove MDLxL editor data', EDITOR_DATA_SECTIONS, clearEditorData);
      // Keep the target document's semantic serialization snapshot. Re-parsing
      // a staged document's bytes can differ in harmless object key order and
      // incorrectly leave an otherwise identical saved texture list dirty.
      if (staged !== target.doc) {
        const savedModel = structuredClone(staged.model);
        if (removeData) clearEditorData(savedModel);
        target.doc.rememberSerializedSnapshot(bytes, savedModel, undefined, { owned: true });
      }
      target.uvPreviews = {}; target.doc.markSaved(bytes, savedName);
      try { await rememberMotionSave(target, bytes, target.path, savedName); }
      catch (error) { say(`Model saved; Motion Inspector decisions could not follow this save: ${error.message}`, true); }
      try { await checkpoint(target); } catch (error) { say(`Saved; recovery checkpoint failed: ${error.message}`, true); }
      // The AI console offers to tidy this model's AI chats after a save.
      window.dispatchEvent(new CustomEvent('mdlxl-model-saved', { detail: { documentId: target.id, path: target.path, previousPath, name: target.doc.name } }));
      if (latest.current.session.id === target.id) refresh(); return !target.doc.dirty;
    } catch (error) { say(error.message, true); return false; }
    finally { savingRef.current = false; setSaving(false); }
  }
  const paintArtifactName = (extension, target = session) => `${target.doc.name.replace(/\.(?:mdl|mdx)$/i,'').replace(/[^a-z0-9_-]+/gi,'-') || 'model'}${extension}`;
  function paintDocument(target = session) {
    const staged=EditorDocument.restoreRecoveryState(target.doc.captureRecoveryState({includeHistory:false}));
    if(target.paintWorkingModel)staged.model=structuredClone(target.paintWorkingModel);
    return staged;
  }
  async function applyPaintToModel(){
    window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
    const value=session.paintProject;if(!value)return true;
    if(savingRef.current||doc.readOnly)return false;
    savingRef.current=true;setSaving(true);
    try{
      repairPaintMaterials(value,paintOriginalModel,session.paintWorkingModel||doc.model);
      const prepared=await preparePaintModelCommit(session.paintWorkingModel||doc.model,value,paintOriginalModel);
      const assets=new Map(session.assets);
      for(const asset of prepared.assets){if(!asset.bytes?.byteLength)throw Error('A painted texture is empty.');assets.set(gamePathKey(asset.name),asset);assets.set(gamePathKey(asset.name.split(/[\\/]/).at(-1)),asset);}
      commitPaintModel(doc,prepared);
      nextTextureResolution(session);session.assets=assets;adoptCommittedPaintUVs(value);
      session.paintWorkingModel=structuredClone(doc.model);adoptCommittedPaintMaterials(value,session.paintWorkingModel);session.paintWorkingRevision++;
      session.paintAppliedRevision=value.revision;refresh();
      say('Paint applied to the model. Save the model to keep its BLP textures beside it.');return true;
    }catch(error){say('Could not apply paint: '+error.message,true);return false;}
    finally{savingRef.current=false;setSaving(false);}
  }
  async function savePaintProject(value=session.paintProject, target=session) {
    if(target===session)window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
    if(!value||savingRef.current)return false;savingRef.current=true;setSaving(true);
    try{const artifact=await buildPaintProjectArtifact(paintDocument(target),value,target.assets,target.paintOriginalModelBytes||target.doc.originalBytes);if(!await writePaintArtifact(artifact,paintArtifactName('.mdlxlpaint',target)))return false;markPaintProjectSaved(value);refresh();say(paintMessage('paint.projectSaved'));return true;}
    catch(error){say(error.message,true);return false;}finally{savingRef.current=false;setSaving(false);}
  }
  async function exportPaintProject(value=session.paintProject) {
    window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
    if(!value||savingRef.current)return false;savingRef.current=true;setSaving(true);
    try{const result=await buildPaintExportArtifact(paintDocument(),value,session.assets,session.paintOriginalModelBytes||doc.originalBytes);if(!await writePaintArtifact(result.archive,paintArtifactName('-warcraft.zip')))return false;markPaintProjectSaved(value);refresh();say(paintMessage('paint.packageSaved'));return true;}
    catch(error){say(error.message,true);return false;}finally{savingRef.current=false;setSaving(false);}
  }
  async function ensurePaintTarget(geosetIndex) {
    const working=session.paintWorkingModel ||= structuredClone(model);
    const existing=paintTargetsForGeoset(enumeratePaintTargets(working),geosetIndex);
    if(existing.length)return enumeratePaintTargets(working);
    const base=doc.name.replace(/\.(?:mdl|mdx)$/i,'').replace(/[^a-z0-9_-]+/gi,'-').toLowerCase()||'model';
    const used=new Set(working.Textures.map(texture=>gamePathKey(texture.Image)));let number=1,imagePath;
    do{imagePath='CitadelPaint/'+base+'_texture_'+(number++)+'.blp';}while(used.has(gamePathKey(imagePath)));
    installFreshPaintLayer(working,geosetIndex,imagePath);session.paintWorkingRevision++;refresh();
    return enumeratePaintTargets(working);
  }
  async function addTexture(asset, _item, { material } = {}) {
    if (savingRef.current || doc.readOnly) return;
    const existing = existingTextureIndex(model, asset.name);
    if (existing >= 0 && material === 'new') {
      const result = edit('Add material for existing texture', ['Materials'], m => addTextureMaterial(m, existing));
      if (result !== false) { await loadTextures([asset], session, { source: 'library' }); say(`Added Material ${model.Materials.length} using ${asset.name}.`); }
      return;
    }
    if (existing >= 0 && Number.isSafeInteger(material)) { await loadTextures([asset], session, { source: 'library' }); say(`Kept Material ${material + 1}, which already uses ${asset.name}.`); return; }
    if (model.Textures.some(texture => gamePathKey(texture.Image) === gamePathKey(asset.name))) { await loadTextures([asset], session, { source: 'library' }); say('This texture is already in the model.'); return; }
    const result = edit('Add library texture', ['Textures'], m => addLibraryTexture(m, asset));
    if (result !== false) { await loadTextures([asset], session, { source: 'library' }); say(`Added ${asset.name} to the model.`); }
  }
  async function previewTexture(asset, _item, { material } = {}) {
    if (savingRef.current || doc.readOnly) return;
    try {
      session.uvPreviews = beginUVPreview(model, session.uvPreviews, (uvEditing || dialog?.host === 'uv')?[activeGeoset]:[...selectable], asset, { material });
      await loadTextures([asset], session, { source: 'library' });
      setDialog(null); selectMode('uv'); refresh();
      say('Temporary texture loaded. Save keeps it; Revert removes it and keeps your geometry and UV edits.');
    } catch (error) { say(error.message, true); }
  }
  function finishUVPreview(revert = false) {
    if (savingRef.current) return;
    if (revert) {
      revertUVPreviews(model, session.uvPreviews); session.uvPreviews = {}; setLiveUV(null); refresh(); say('Reverted temporary textures; geometry and UV edits kept.'); return;
    }
    // A preview can already match the model (an existing material chosen for
    // the geoset that uses it): saving then changes nothing but still ends it.
    let result;
    try { result = edit('Save UV texture previews', ['Geosets','Textures','Materials'], m => applyUVPreviews(m, session.uvPreviews), { rethrow: true }); }
    catch { return; }
    session.uvPreviews = {}; setLiveUV(null); refresh();
    if (result === false) say('Texture kept: the model already uses this material.');
  }
  function assignUVMaterial(geosetIndices, materialID) {
    if (savingRef.current || doc.readOnly) return;
    session.uvPreviews = dropUVPreviews(session.uvPreviews, geosetIndices); setLiveUV(null);
    const changing = geosetIndices.filter(index => model.Geosets[index]?.MaterialID !== materialID);
    // A test texture on the geoset's own material: cancelling it is the whole change.
    if (!changing.length) { refresh(); return; }
    edit('Assign material', ['Geosets'], m => { for (const index of changing) m.Geosets[index].MaterialID = materialID; });
  }
  const importTextures = async () => { try { if (window.desktop) say(`Loaded ${await loadTextures(await window.desktop.textures())} textures.`); else textures.current.click(); } catch (error) { say(error.message, true); } };
  const textureFolder = async () => { try { if (window.desktop) say(`Loaded ${await loadTextures(await window.desktop.textureFolder(model.Textures.map(t => t.Image)))} textures.`); else folder.current.click(); } catch (error) { say(error.message, true); } };
  const selectManagerTextures = async records => {
    try {
      if (!records.length) return;
      const selected = await Promise.all(records.map(async record => ({ name: record.name, bytes: await readInputBytes(record) })));
      const loaded = await loadTextures(selected);
      const existing = new Set(model.Textures.map(texture => gamePathKey(texture.Image.split(/[\\/]/).at(-1))));
      const additions = selected.filter(record => {
        const name = gamePathKey(record.name);
        if (existing.has(name)) return false;
        existing.add(name);
        return true;
      });
      if (additions.length && edit('Add texture files', ['Textures'], m => additions.forEach(asset => addLibraryTexture(m, asset))) === false) return;
      say(`Loaded ${loaded} textures${additions.length ? `; added ${additions.length} to the model` : ''}.`);
    } catch (error) { say(error.message, true); }
  };
  const selectManagerTextureFiles = async () => { try { if (window.desktop) await selectManagerTextures(await window.desktop.textures()); else managerTextures.current.click(); } catch (error) { say(error.message, true); } };
  // In Showcase, Undo belongs to Showcase's own settings, except in a Manager window: its Undo undoes the model edit it made.
  const undo = (redo, { model: modelEdit = false } = {}) => {
    if (savingRef.current) return;
    if(mode==='showcase'&&!modelEdit)return window.dispatchEvent(new CustomEvent('mdlxl-showcase-command',{detail:redo?'redo':'undo'}));
    try {
      if(mode!=='paint'){
        // Drawings for the AI share Ctrl+Z / Ctrl+Y with the model while they are shown:
        // whichever happened last goes first, and an active drawing tool undoes drawings.
        const sketches = sketchStore.get();
        const step = sketches.visible ? sketchStore.step(session.id, redo, { drawingsOnly: !!sketches.tool }) : sketchStore.step(session.id, redo, { modelOnly: true });
        if (step === 'sketch') { say(redo ? 'Redid a drawing for the AI.' : 'Undid a drawing for the AI.'); return; }
      }
      if(mode==='paint'){
        window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
        const entry=session.paintProject&&travelPaintHistory(session.paintProject,redo);if(!entry){say(paintMessage(redo?'paint.redoEmpty':'paint.undoEmpty'));return;}
        refresh();say(redo?paintMessage('paint.redo'):paintMessage('paint.undo'));return;
      }
      const guard = captureUVPreviewGuard(doc.model, session.uvPreviews);
      let validBefore = true; try { validateUVPreviewGuard(doc.model, session.uvPreviews); } catch { validBefore = false; }
      const restored = selectionHistory.travel(redo ? 'redo' : 'undo', selectionState);
      if (!restored) return;
      travelRevision.current = doc.revision;
      // A cached older document may already have mismatched geometry. Permit
      // travelling back through that history so it can be repaired by Undo.
      if (validBefore) {
        try { validateUVPreviewGuard(doc.model, session.uvPreviews, guard); }
        catch { selectionHistory.travel(redo ? 'undo' : 'redo', restored); refresh(); say('Save or Revert temporary UV textures before undoing changes to their geoset targets.', true); return; }
      }
      setSelection(restored.selection); setSelectable(restored.selectable); setVisibleOnly(restored.visibleOnly || new Set()); setHiddenByUser(restored.hiddenByUser || new Set()); setActiveGeoset(restored.activeGeoset); setUvSet(restored.uvSet); if(restored.selectedNodeIds)setSelectedNodeIds(restored.selectedNodeIds); setLiveUV(null); refresh(); say(redo ? 'Redo' : 'Undo');
    } catch (error) { refresh(); say(error.message, true); }
  };
  const transform = payload => { if (restPose) { if (restrictions.translation && payload.translation?.some(value=>value!==0) || restrictions.rotation && payload.rotation?.some(value=>value!==0) || restrictions.scaling && payload.scale?.some(value=>value!==1)) return false; if(payload.translation&&!payload.modelPositions)payload={...payload,translation:constrainMovementVector(payload.translation,{workplaneEnabled,workplane})}; } const picked = filterVertexSelection(payload.selections || validSelection, selectable, model); const result = edit('Transform vertices', ['Geosets'], m => { for (const [gi, ids] of Object.entries(picked)) if (ids.length) { const positions=payload.modelPositions?.[gi]; if(positions)setVertexPositions(m.Geosets[gi],ids,positions); else if(payload.pieces?.[gi]){const kept=new Set(ids);for(const piece of payload.pieces[gi]){const part=piece.indices.filter(id=>kept.has(id));if(part.length)transformVertices(m.Geosets[gi],part,[0,0,0],[1,1,1],payload.rotation,piece.center);}} else transformVertices(m.Geosets[gi], ids, payload.translation || [0, 0, 0], payload.scale || [1, 1, 1], payload.rotation || [0, 0, 0], payload.pivot || centroid, {allowSingularScale:payload.allowSingularScale===true}); } }); return result; };
  // NormalsXL: analyse once per opening (and after Fix facing), re-plan on
  // each angle change, and preview the plan on a copy of the model. Apply
  // commits it as one edit. Vertex indices never change, so the selection
  // carries over as it is.
  const normalAnalysis = useMemo(() => {
    if (!normalizer) return null;
    try { return { analysis: analyzeNormals(normalizer.doc.model, { geosets: normalizer.geosets, selection: normalizer.selection }) }; }
    catch (error) { return { error: error.message }; }
  }, [normalizer?.doc, normalizer?.revision, normalizer?.geosets, normalizer?.selection]);
  const normalPlan = useMemo(() => {
    if (!normalAnalysis?.analysis) return normalAnalysis || {};
    try { return { plan: planNormalRebuild(normalAnalysis.analysis, { smoothingAngle: normalizer.smoothingAngle }) }; }
    catch (error) { return { error: error.message }; }
  }, [normalAnalysis, normalizer?.smoothingAngle]);
  const normalizerModel = useMemo(() => normalPlan.plan ? previewNormalRebuild(previewModel, normalPlan.plan) : null, [normalPlan, previewModel]);
  // Which normals NormalsXL visibly changes, so the overlay can highlight them.
  const normalChanges = useMemo(() => {
    if (!normalPlan.plan) return null;
    const changes = {};
    for (const { index, Normals: after } of normalPlan.plan.geosets) {
      const before = model.Geosets[index]?.Normals, changed = new Uint8Array(after.length / 3);
      for (let v = 0; v < changed.length; v++) {
        const a = after.subarray(v * 3, v * 3 + 3), b = before?.subarray(v * 3, v * 3 + 3), length = b ? Math.hypot(b[0], b[1], b[2]) * Math.hypot(a[0], a[1], a[2]) : 0;
        changed[v] = !(length > 1e-12 && (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / length >= Math.cos(Math.PI / 180)) ? 1 : 0;
      }
      changes[index] = changed;
    }
    return changes;
  }, [normalPlan, model]);
  const beginNormalizer = () => {
    if (!editable || mode !== 'vertices' || normalizer) return;
    // Whole visible model, or only the selected vertices.
    const geosets = model.Geosets.map((g, index) => !hiddenGeosets.has(index) && isShadedGeoset(model, g) ? index : -1).filter(index => index >= 0);
    const selection = selectionCount ? Object.fromEntries(Object.entries(validSelection).filter(([key, ids]) => ids.length && !hiddenGeosets.has(Number(key)))) : null;
    setPlaying(false);
    setNormalizer({ doc, revision: doc.revision, geosets, selection, scope: selection ? 'selection' : 'model', smoothingAngle: DEFAULT_SMOOTHING_ANGLE, showNormals: true, flipped: null, renderMode: viewRenderMode === 'wireframe' ? 'solid' : viewRenderMode });
  };
  const changeNormalizer = changes => setNormalizer(previous => previous && ({ ...previous, ...changes }));
  const normalizerReady = () => normalizer && !savingRef.current && normalizer.doc === doc && normalizer.revision === doc.revision && normalAnalysis?.analysis;
  const applyNormalizer = () => {
    const plan = normalPlan.plan;
    if (!normalizerReady() || !plan) return;
    if (!plan.stats.changed) { setNormalizer(null); say('No changes needed.'); return; }
    try { edit('NormalsXL', ['Geosets'], current => applyNormalRebuild(current, plan), { rethrow: true }); } catch { return; }
    clearZoomAnchor(); setNormalizer(null); say(normalizerStatus(plan.stats));
  };
  // Fix facing is its own undo step; the panel stays open on the new model.
  const fixNormalizerFacing = () => {
    if (!normalizerReady()) return;
    let plan;
    try { plan = planFacingFix(normalAnalysis.analysis, { smoothingAngle: normalizer.smoothingAngle }); } catch (error) { say(error.message, true); return; }
    if (plan.stats.changed) {
      normalizerKeepRef.current = doc.revision + 1;
      try { edit('NormalsXL · Fix facing', ['Geosets'], current => applyNormalRebuild(current, plan), { rethrow: true }); } catch { normalizerKeepRef.current = null; return; }
    }
    setNormalizer(previous => previous && ({ ...previous, revision: doc.revision, flipped: plan.stats.trianglesFlipped }));
    say(normalizerStatus(plan.stats, true));
  };
  function meshAction(name) {
    if (!editable || !selectionCount) return;
    if (uvEditing) {
      if (name === 'Mirror') uvAction('flip-u');
      if (name === 'Collapse') uvAction('collapse');
      if (name === 'Uncouple') uvAction('uncouple');
      return;
    }
    // The same mesh tools run on AI jobs' hidden models (src/mesh-actions.js).
    let updated = {}, removedGeosets = [];
    const result = edit(name, ['Geosets', 'GeosetAnims', 'Nodes'], m => {
      ({ updated, removedGeosets } = applyMeshAction(m, name, validSelection, { axis: workplaneAxis(lockedVertexPlane || workplane), centroid, uncoupleNuke: preferences.uncoupleNuke, normalAngle }));
    });
    if (result !== false) { if (name === 'Delete vertices') {
      const remap = index => index - removedGeosets.filter(removed => removed < index).length;
      const next = new Set([...selectable].filter(index => !removedGeosets.includes(index)).map(remap));
      setSelection({}); setSelectable(next); setVisibleOnly(previous => new Set([...previous].filter(index => !removedGeosets.includes(index)).map(remap))); setHiddenByUser(previous => new Set([...previous].filter(index => !removedGeosets.includes(index)).map(remap))); setActiveGeoset(removedGeosets.includes(activeGeoset) ? next.values().next().value ?? -1 : remap(activeGeoset));
    } else if (Object.keys(updated).length) { setSelection(updated); setSelectable(previous => new Set([...previous, ...Object.keys(updated).map(Number)])); setActiveGeoset(Number(Object.keys(updated)[0])); } if (name === 'Extrude') setWorkTool('translate'); }
  }
  // Cut tool: the viewport sends the clicked vertex and line (or corner); the new point stays selected.
  function cutAt(request) {
    if (!editable || uvEditing) return;
    let outcome;
    const result = edit('Cut', ['Geosets'], m => { outcome = cutTriangles(m, request); });
    if (result !== false && outcome?.selection?.length) { setSelection({ [request.geosetIndex]: outcome.selection }); setActiveGeoset(request.geosetIndex); }
  }
  function copy() {
    if(mode==='paint')return window.dispatchEvent(new CustomEvent('mdlxl-paint-command',{detail:'copy'}));
    if (mode === 'animation') return poseViewActive && globalSeqId === null ? timelineCommands.current.copyPose?.({ selectedHandle: true }) : timelineCommands.current.copy?.();
    if ((mode === 'bones' || visUI) && selectedNodeIds.length) {
      const captured = captureNodeSelection(model, selectedNodeIds);
      if (!captured.nodeIds.length) { say('Select nodes to copy.', true); return; }
      clipboard.current = { ...captured, sourceDocument: doc, assets: new Map(session.assets) };
      say(`Copied ${captured.nodeIds.length} node${captured.nodeIds.length === 1 ? '' : 's'}.`); refresh(); return;
    }
    // Copy freezes RGB into the paste only when RGB was switched on by hand, as before RGB started on.
    const captured = captureMeshSelection(model, validSelection, selectable, { rgbPreview: rgbPreview === true, rgbSequence });
    if (!captured.indices.length) { say('Select vertices, triangles or geosets to copy.', true); return; }
    clipboard.current = { ...captured, sourceDocument: doc, assets: new Map(session.assets) };
    say(`Copied ${captured.vertexCount} vertices and ${captured.triangleCount} triangles.`); refresh();
  }
  function paste(parent, special = false, fix = false, pasteSource = clipboard.current) {
    if(mode==='paint')return window.dispatchEvent(new CustomEvent('mdlxl-paint-command',{detail:'paste'}));
    if (mode === 'animation') return timelineCommands.current.paste?.();
    if (!pasteSource || doc.readOnly) return;
    const source = pasteSource;
    const prepared = prepareClipboardPaste(model, source, { parent, special, sameModel: source.sourceDocument === doc, targetGeoset: activeGeoset });
    if (prepared.repairs.length && !fix) { setDialog({ type: 'pasteRepair', source, parent, special, repairs: prepared.repairs }); return; }
    const commit = model => { Object.assign(model, prepared.model); return prepared.result; };
    if (source.kind === 'nodes') {
      const result = edit('Paste nodes', ['Nodes', 'PivotPoints', 'Materials', 'Textures', 'TextureAnims', 'GlobalSequences', 'BindPoses', 'Info'], commit);
      if (result !== false) { session.assets = new Map([...source.assets, ...session.assets]); setSelectedNodeIds(result.nodeIds); setSelection({}); setDialog(null); say(`Pasted ${result.nodeIds.length} node${result.nodeIds.length === 1 ? '' : 's'} on DummyBone.`); refresh(); }
      return;
    }
    const result = edit('Paste geosets', ['Geosets', 'Materials', 'Textures', 'Nodes', 'PivotPoints', 'GeosetAnims', 'GlobalSequences', 'TextureAnims', 'BindPoses'], commit);
    if (result !== false) { session.assets = new Map([...source.assets, ...session.assets]); setSelectedNodeIds([]); setSelectable(new Set(result.geosetIndices)); setSelection(result.selection || Object.fromEntries(result.geosetIndices.map(gi => [gi, Array.from({ length: doc.model.Geosets[gi].Vertices.length / 3 }, (_, i) => i)]))); setActiveGeoset(result.geosetIndices[0] ?? 0); setDialog(null); say('Pasted geosets.'); refresh(); }
  }
  async function listRecovery() { try { const items = window.desktop?.listRecovery ? await window.desktop.listRecovery() : await browserRecovery('list'); setRecoveries((items || []).map(({ state, ...item }) => ({ ...item, name: item.name || state?.name }))); setDialog({ type: 'recovery' }); } catch (error) { say(error.message, true); } }
  async function restoreRecovery(item) { try { const envelope = window.desktop?.readRecovery ? await window.desktop.readRecovery(item.id) : await browserRecovery('get', item.id), restored = newSession(EditorDocument.restoreRecoveryState(envelope.state || envelope), envelope.path || null); restored.id = envelope.id || restored.id; restored.checkpoint = envelope.version || 0; restored.animationDrafts = envelope.animationDrafts || {}; restored.paintProject = envelope.paintProject || null; restored.paintOriginalModelBytes = envelope.paintOriginalModelBytes || null; restored.paintWorkingModel = envelope.paintWorkingModel || null;restored.paintAppliedRevision=envelope.paintAppliedRevision;if(restored.paintProject?.materialMode){const original=restored.paintOriginalModelBytes?openDocument(restored.paintOriginalModelBytes,restored.doc.name).model:restored.doc.model;repairPaintMaterials(restored.paintProject,original,restored.paintWorkingModel||restored.doc.model);validatePaintAssignments(restored.paintProject,restored.paintWorkingModel||restored.doc.model);} for(const asset of envelope.forgeAssets||[]){const record={...asset,source:asset.source||'forge'};restored.assets.set(gamePathKey(asset.name),record);restored.assets.set(gamePathKey(asset.name.split(/[\\/]/).at(-1)),record);} restored.uvPreviews = restoreUVPreviews(restored.doc.model, envelope.uvPreviews); for (const draft of Object.values(restored.uvPreviews)) { restored.assets.set(gamePathKey(draft.asset.name), draft.asset); restored.assets.set(gamePathKey(draft.asset.name.split(/[\\/]/).at(-1)), draft.asset); } install(restored); say(`Recovered ${restored.doc.name} with undo history${restored.paintProject ? ' and paint coats' : ''}.`); } catch (error) { say(error.message, true); } }
  async function gameData() {
    if (!window.desktop?.chooseGameData) { say('Choose a Warcraft III installation folder in the desktop application.', true); return; }
    try {
      const next = await window.desktop.chooseGameData();
      if (!next) return;
      settings.current = next;
      setGameDataPath(next.gameData || '');
      await resolveTextures();
      say(next.gameData ? 'Warcraft III installation saved. Native textures will now load automatically.' : 'Warcraft III installation was not changed.');
    } catch (error) { say(error.message, true); }
  }
  async function clearGameData() {
    if (!window.desktop?.clearGameData) return;
    try {
      const next = await window.desktop.clearGameData();
      settings.current = next || settings.current;
      setGameDataPath('');
      await resolveTextures();
      say('Saved Warcraft III installation folder removed.');
    } catch (error) { say(error.message, true); }
  }
  async function changeGameDataSource(kind, file) {
    try {
      const next = file ? await window.desktop.removeGameDataSource(file) : await window.desktop.addGameDataSource(kind);
      if (!next) return;
      settings.current = next;
      setGameDataSources(next.gameDataSources || []);
      const target = latest.current.session;
      target.assets = new Map([...target.assets].filter(([, asset]) => asset.source !== 'gameData'));
      releaseUnusedTextureUrls();
      await resolveTextures(target);
      refresh();
      say(file ? 'Custom game archive removed.' : 'Custom game archives saved.');
    } catch (error) { say(error.message, true); }
  }
  function showHistory() { setHistoryMB(Math.round(doc.historyStats.budgetBytes / 1048576)); setHistorySteps(doc.historyStats.maxSteps); setDialog({ type: 'history' }); }
  async function createBody(recipe, body, extras = {}) {
    const document = bodyToDocument(body, {version: preferences.newModelVersion, name: recipe.name + ' body', recipe, mouthInside: true, pieces: extras.pieces});
    if (extras.staged) applyBodyAnimations(document, extras.staged);
    const created = newSession(document);
    created.viewState.renderMode = 'textured';
    created.viewState.selection = Object.fromEntries(document.model.Geosets.map((g,i) => [i,Array.from({length:g.Vertices.length/3},(_,v)=>v)]));
    // Edit UV in the Model Maker: the named piece alone, opened in the UV Wrapper once its tab shows.
    const uvGeoset = extras.uvPiece ? document.model.Geosets.findIndex(g => g.Name === extras.uvPiece) : -1;
    if (uvGeoset >= 0) {
      created.viewState.selection = { [uvGeoset]: created.viewState.selection[uvGeoset] };
      created.viewState.selectable = new Set([uvGeoset]);
      created.viewState.activeGeoset = uvGeoset;
      openUVOnInstall.current = created;
    }
    install(created);
    requestAnimationFrame(() => frame(false));
    if(extras.assets?.length) await loadTextures(extras.assets,created,{source:'library'});
  }
  async function forgeItem({mesh,name,items}) {
    const {commitForge}=await import('../src/forge.js');
    if(latest.current.session!==session || savingRef.current)return false;
    const drafts=items||[{mesh,name}];
    // Forge adds geometry only; each item shows as clay until it gets a material.
    const sections = ['Geosets','Materials','Textures','Nodes','PivotPoints','GeosetAnims','Info'];
    const addItems = model => {
      const added = drafts.map(draft => commitForge(model, draft.mesh, { name: draft.name }));
      return { ...added[0], geosetIndices: added.flatMap(item => item.geosetIndices) };
    };
    const created = doc ? null : newSession(createEmptyDocument(preferences.newModelVersion));
    const result = created ? created.doc.apply('Forge item', sections, addItems) : edit('Forge item', sections, addItems);
    if(result===false)return false;
    if (created) install(created);
    const geosets = (created?.doc ?? doc).model.Geosets;
    setSelectable(new Set(result.geosetIndices));setSelection(Object.fromEntries(result.geosetIndices.map(i=>[i,Array.from({length:geosets[i].Vertices.length/3},(_,v)=>v)])));setActiveGeoset(result.geosetIndices[0]);setSelectedNodeIds([result.boneId]);selectMode('vertices');setRenderMode('textured');setDialog(null);requestAnimationFrame(()=>frame(false));
    say('Forge item created and attached to DummyBone. It shows as clay until you give it a material and texture.');return result;
  }
  function applyGeosetDensity(changes) {
    try {
      if (!changes?.length || changes.some(change => !Number.isSafeInteger(change.index) || !model.Geosets[change.index] || !change.geoset?.Vertices?.length || !change.geoset?.Faces?.length)) throw Error('Choose a valid geoset density preview.');
      const result = edit('Change geoset triangle density', ['Geosets'], current => {
        for (const change of changes) current.Geosets[change.index] = structuredClone(change.geoset);
        return changes;
      }, { rethrow: true });
      if (result === false) return false;
      const nextSelection = Object.fromEntries(changes.map(change => [change.index, change.selectedVertices]));
      setSelection(previous => ({ ...previous, ...nextSelection }));
      if (uvWindow) setUVEntrySelection(previous => ({ ...previous, ...Object.fromEntries(changes.map(change => [change.index, [...new Set([...(previous[change.index] || []), ...change.selectedVertices])]])) }));
      setLiveUV(null); clearZoomAnchor(); say(changes.map(change => `Geoset ${change.index + 1}: ${change.trianglesBefore} → ${change.trianglesAfter} triangles.`).join(' ')); return result;
    } catch (error) { say(error.message, true); return false; }
  }
  async function stageBitReplacement({ source, look, assets, replacement, textureAssets }) {
    const { commitPart } = await import('../src/bits-and-parts.js');
    if (latest.current.session !== session || latest.current.dialog?.type !== 'bitsAndParts' || savingRef.current) return;
    if (Object.keys(session.uvPreviews).length) throw Error('Save or Revert the temporary UV textures before replacing a part.');
    const state = doc.captureRecoveryState({ includeHistory: false });
    const result = commitPart(state.model, source, { look, replacement });
    const draftDoc = EditorDocument.restoreRecoveryState(state, {
      history: { budgetBytes: settings.current.historyBudgetBytes ?? 512 * 1024 * 1024, maxSteps: settings.current.historyMaxSteps ?? 10000 },
    });
    const previewAssets = new Map([...textureAssets, ...session.assets]);
    for (const asset of assets) previewAssets.set(gamePathKey(asset.name), asset);
    const draft = newSession(draftDoc, null, previewAssets);
    Object.assign(draft.viewState, {
      selectable: new Set(result.geosetIndices),
      selection: Object.fromEntries(result.geosetIndices.map(i => [i, Array.from({ length: draftDoc.model.Geosets[i].Vertices.length / 3 }, (_, v) => v)])),
      activeGeoset: result.geosetIndices[0], selectedNodeIds: result.boneIds, renderMode: 'textured', rgbPreview: true, showAllGeosets: true,
    });
    rememberSessionView(session);
    const survivingGeosets = new Map();
    let draftIndex = 0;
    doc.model.Geosets.forEach((geoset, index) => {
      if (replacement[index]?.length !== geoset.Vertices.length / 3) survivingGeosets.set(index, draftDoc.model.Geosets[draftIndex++]);
    });
    setBitReplacement({
      original: session, revision: doc.revision, history: selectionHistory, before: selectionState, survivingGeosets,
      geosets: new Set(result.geosetIndices.map(index => draftDoc.model.Geosets[index])),
      editorView: { view, quadView, tool, cameraMode, storedWorkplane, storedWorkplaneEnabled, overlayModes, cleanViews,
        viewport: viewportCaptureAPI.current?.snapshotView() },
    });
    sketchStore.clearTool(); clearZoomAnchor(); setSession(draft); restoreSessionView(draft);
    setQuadView(true); setTool('translate'); setCameraMode('work');
  }

  function finishBitReplacement(commit, close = false) {
    const { original, revision, history, before, survivingGeosets, editorView } = bitReplacement;
    if (commit) {
      try {
        if (original.doc.revision !== revision || Object.keys(original.uvPreviews).length) throw Error('The original model changed while editing the replacement.');
        const ticket = history.captureEdit(before);
        const stagedModel = structuredClone(doc.model);
        original.doc.apply('Replace Part', [], target => {
          for (const key of Object.keys(target)) if (!Object.hasOwn(stagedModel, key)) delete target[key];
          Object.assign(target, stagedModel);
        });
        const remap = indices => [...indices].map(index => doc.model.Geosets.indexOf(survivingGeosets.get(index))).filter(index => index >= 0);
        const restoredSelection = {
          selectable: new Set([...remap(original.viewState.selectable), ...checkedGeosets]),
          visibleOnly: new Set(remap(original.viewState.visibleOnly)),
          hiddenByUser: new Set(remap(original.viewState.hiddenByUser)),
          selection: validSelection, activeGeoset, uvSet, selectedNodeIds,
        };
        Object.assign(original.viewState, restoredSelection);
        history.recordEdit(ticket, restoredSelection);
        history.settle(restoredSelection);
        // Carry the assets the finished model references, including any textures
        // introduced by normal vertex-editor tools such as Paste.
        const assets = new Map(original.assets);
        for (const { Image } of stagedModel.Textures) {
          if (!Image) continue;
          const key = gamePathKey(Image), basename = gamePathKey(Image.split(/[\\/]/).at(-1));
          const asset = session.assets.get(key) || session.assets.get(basename);
          if (asset && asset !== assets.get(key)) { assets.set(key, asset); assets.set(basename, asset); }
        }
        original.assets = assets;
        say('Replace Part');
      } catch (error) { say(error.message, true); return; }
    }
    viewportCaptureAPI.current?.restoreView(editorView.viewport);
    setBitReplacement(null); setSession(original); restoreSessionView(original);
    setStoredView(editorView.view); setQuadView(editorView.quadView); setVertexViewRequest(null); setCameraAnglesRequest(null);
    setTool(editorView.tool); setCameraMode(editorView.cameraMode);
    setStoredWorkplane(editorView.storedWorkplane); setStoredWorkplaneEnabled(editorView.storedWorkplaneEnabled);
    setOverlayModes(editorView.overlayModes); setCleanViews(editorView.cleanViews);
    if (close) { setDialog(null); closeModelTab(original); }
  }

  // keepOpen: the Library stays open so more geosets can be imported in a row.
  async function importPart({source,look=null,assets,keepOpen=false}) {
    const {commitPart}=await import('../src/bits-and-parts.js');
    if(latest.current.session!==session || savingRef.current)return false;
    const target = activeSession ?? newSession(createEmptyDocument(preferences.newModelVersion));
    const sections = ['Geosets','Materials','Textures','TextureAnims','GlobalSequences','Sequences','Nodes','PivotPoints','GeosetAnims','Gliders','Info'];
    const addPart = model => commitPart(model, source, { look });
    const result = activeSession ? edit('Import BitsAndParts', sections, addPart, { rethrow: true }) : target.doc.apply('Import BitsAndParts', sections, addPart);
    if (result === false) return false;
    if (!activeSession) {
      install(target);
      if (keepOpen) setDialog(dialog);
    }
    // Select the new part in the same tick as its edit, so the selection joins the
    // import's undo step instead of becoming a separate 'Change selection'.
    setSelectable(new Set(result.geosetIndices));setSelection(Object.fromEntries(result.geosetIndices.map(i=>[i,Array.from({length:target.doc.model.Geosets[i].Vertices.length/3},(_,v)=>v)])));setActiveGeoset(result.geosetIndices[0]);setSelectedNodeIds(result.boneIds);selectMode('vertices');setRenderMode('textured');if(look?.channels?.some(value=>value!=null)){setRGBPreview(true);setRGBSequence(-1);}if(!keepOpen)setDialog(null);requestAnimationFrame(()=>frame(false));
    await loadTextures(assets,target,{source:'parts'});
    if(latest.current.session!==target)return result;
    say('Part imported and attached to DummyBone.');return result;
  }
  commands.current = { 'paint:select':()=>window.dispatchEvent(new CustomEvent('mdlxl-paint-tool',{detail:'select'})), 'paint:draw':()=>window.dispatchEvent(new CustomEvent('mdlxl-paint-tool',{detail:'draw'})), open, recent:showRecent, openRecent, clearRecent, save: () => mode==='paint'?savePaintProject():save(), saveAs: () => mode==='paint'?savePaintProject():doc.hdViewOnly?save(true):setDialog({type:'saveFormat'}), new: () => install(newSession(createEmptyDocument(preferences.newModelVersion))), recovery: listRecovery, gameData, undo: () => undo(false), redo: () => undo(true), copy, paste: () => paste(), pasteSpecial: () => { if (clipboard.current?.kind !== 'nodes') { setAnchor(''); setDialog({ type: 'pasteSpecial' }); } }, selectAll, clear: () => { if(mode==='paint')return window.dispatchEvent(new CustomEvent('mdlxl-paint-command',{detail:'clear'})); if (normalizer) { setNormalizer(null); return; } if (mode === 'bones' && attachSourceIds.length) { setAttachSourceIds([]); return; } if ((mode === 'vertices' || rigWorkspace) && !window.dispatchEvent(new Event('mdlxl-cancel-gesture', { cancelable: true }))) return; if(uvEditing)return uvAction('select-none');setSelectedNodeIds([]); setSelection({}); }, history: showHistory, grid: () => setShowGrid(v => !v), frame: toggleTextured, frameSelection: () => setViewRenderMode('solid'), fit: () => frame(false), fitSelection: () => frame(true), vertices: () => selectMode('vertices'), bones: () => {setMovementMode('select');selectMode('bones');}, uv: () => selectMode('uv'), paint: () => {setRenderMode('textured');setView('perspective');selectMode('paint');}, animation: () => selectAnimationPanel('movement'), animations: () => selectAnimationPanel('animations'), textureLibrary: () => openLibrary(uvEditing, true), sanityCheck: () => setDialog({ type: 'sanityCheck' }), help: () => setDialog({ type: 'help' }), about: () => setDialog({ type: 'about' }), reportProblem: () => setDialog({ type: 'reportProblem' }), ...Object.fromEntries(resources.map(kind => [kind, () => setDialog({ type: 'resource', kind })])), ...Object.fromEntries(views.map(name => [name, () => setView(name)])) };
  const vertexAnimationIndex = model.Sequences[vertexAnimation.index] ? vertexAnimation.index : 0;
  const vertexAnimationInterval = model.Sequences[vertexAnimationIndex]?.Interval;
  const [firstVertexFrame, lastVertexFrame] = vertexAnimationInterval || [];
  const savedVertexFrame = vertexAnimation.frame;
  const vertexAnimationFrame = vertexAnimation.index === vertexAnimationIndex && Number.isInteger(savedVertexFrame) &&
    savedVertexFrame >= firstVertexFrame && savedVertexFrame <= lastVertexFrame ? savedVertexFrame : firstVertexFrame;
  const vertexAnimationAvailable = mode === 'vertices' && !normalizer && !!vertexAnimationInterval;
  const vertexPreviewSequence = vertexAnimationAvailable && vertexAnimation.enabled ? vertexAnimationIndex : null;
  const changeVertexAnimation = (index, frame) => {
    window.dispatchEvent(new Event('mdlxl-cancel-gesture', { cancelable: true }));
    setVertexAnimation(previous => index === undefined
      ? { ...previous, enabled: !previous.enabled }
      : { enabled: true, index, frame });
  };
  Object.assign(commands.current, {
    vertexAnimated: () => changeVertexAnimation(),
    launcher: () => setLauncherQuery(''), toolbarCycle: () => changePreferences(previous => ({ ...previous, toolbarMode: nextToolbarMode(previous.toolbarMode) })),
    showcase: () => selectMode('showcase'), autoCorpse: () => setAutoCorpseOpen(true), visToggle: () => setVisUI(value => !value),
    modelMaker:()=>setDialog({type:'modelMaker'}), forge:()=>setDialog({type:'forge'}), optimizeModel:()=>openOptimizeXL(), bitsAndParts:()=>setDialog({type:'bitsAndParts'}), particles:()=>openParticles(), surfaceEffects:()=>setDialog({type:'surfaceEffects'}), transfer:()=>setDialog({type:'transfer'}),
    ...Object.fromEntries(SHAPE_TOOLS.map(tool=>['shape:'+tool.toLowerCase(),()=>setDialog({type:'shape',tool})])),
    ...Object.fromEntries(['set','copy','paste','copyPose','delete','clear','selectAll','previous','next'].map(id=>['keyframe:'+id,()=>timelineCommands.current[id]?.()])),
    addons: () => setAddonsOpen(true), exit: () => window.desktop?.close?.(), settings: () => setSettingsTab('mouse'), hotkeys: () => setSettingsTab('hotkeys'), graphics: () => setSettingsTab('graphics'), appearanceSettings: () => setSettingsTab('visuals'), configurationSettings: () => setSettingsTab('configuration'), gridSettings: () => setSettingsTab('grid'), gameDataSettings: () => setSettingsTab('gameData'),
    'theme:dark': () => switchLightDark('dark'), 'theme:light': () => switchLightDark('light'),
    pressedKeys: () => changePreferences(previous=>({...previous,showPressedKeys:!previous.showPressedKeys})), learn: () => changePreferences(previous=>({...previous,learn:{...previous.learn,enabled:!previous.learn.enabled}})), captureSettings:()=>setSettingsTab('capture'),
    importTextures, textureFolder,
    cameraToggle: toggleCamera,
    'wheel:scroll': () => toggleWheelMode('scroll'), 'wheel:pointer': () => toggleWheelMode('pointer'), 'wheel:rotate': () => changePreferences(previous => ({ ...previous, wheelMode: 'rotate' })),
    pointerUp: () => changePointerSensitivity(preferencesRef.current.pointerSensitivity * 1.15), pointerDown: () => changePointerSensitivity(preferencesRef.current.pointerSensitivity / 1.15),
    'game-data-rescan': async () => { if (!window.desktop?.rescanGameData) { say('Choose a Warcraft III installation folder in the desktop application.', true); return; } try { say('Refreshing Warcraft III texture locations…'); const found = await window.desktop.rescanGameData(); settings.current.gameDataDiscovery = found; await resolveTextures(); say(`Warcraft III texture locations refreshed: ${found.archives?.length || 0} archives available.`); } catch (error) { say(error.message, true); } },
    'grid:small': () => changePreferences(previous=>({...previous,grid:{...previous.grid,small:!previous.grid.small}})),
    ...Object.fromEntries(['xz','yz','xy'].map(plane=>['grid:'+plane,()=>{setShowGrid(true);changePreferences(previous=>({...previous,grid:{...previous.grid,planes:{...previous.grid.planes,[plane]:!previous.grid.planes[plane]}}}));}])),
    axes: () => changePreferences(previous=>{const visible=Object.values(previous.grid.axes).some(Boolean);return {...previous,grid:{...previous.grid,axes:{x:!visible,y:!visible,z:!visible}}};}),
    wireframe: () => setViewRenderMode('wireframe'),
    workplaneEnabled: () => setWorkplaneEnabled(value=>!value),
    normals: () => changeOverlay('normals', value => !value), rgb: () => { if (!visUI && displayMode === 'animations') { changeOverlay('rgb', value => !value); return; } toggleRGBPreview(); }, shaded: () => setShaded(v => !v), showVertices: () => setShowVertices(v => !v), showAllGeosets: () => setShowAllGeosets(v => !v), clearDisplay,
    ...Object.fromEntries(['bones','boneTypesBones','boneTypesHelpers','skeleton','focusedSkeleton','wires','nodes','attachments','particles','sounds','events','cameras','objects','lights',...OBJECT_TYPE_KEYS].map(key=>[`display:${key}`,()=>changeOverlay(key,value=>!value)])),
    showParticles: () => showParticlePreview(!preferencesRef.current.graphics.particles),
    cleanView: () => setCleanViews(previous => ({...previous,[mode]:!previous[mode]})),
    geosetsAll: () => chooseSets(new Set(tabVisibleGeosets)), geosetsClear: () => chooseSets(new Set()), geosetsInvert: () => chooseSets(new Set([...tabVisibleGeosets].filter(index => !selectable.has(index)))),
    invertSelection: () => { if(uvEditing)return uvAction('select-invert'); const next={}; for(const gi of selectable) { const exclude=new Set(validSelection[gi]||[]); next[gi]=Array.from({length:model.Geosets[gi]?.Vertices.length/3||0},(_,i)=>i).filter(i=>!exclude.has(i)); } setSelection(next); },
    nextGeoset: () => stepGeoset(1), previousGeoset: () => stepGeoset(-1),
    nextUV: () => setUvSet(v => (v+1)%(geoset?.TVertices.length||1)),
    convertVersion: () => { if (hasUVPreview || hasTrackDrafts) { say('Apply or revert pending previews before conversion.',true); return; } try { const target=model.Version===800?1000:800; doc.convertVersion(target); refresh(); say('Converted to MDX'+target+'. Undo is available; Save writes the result.'); } catch(error) { refresh(); say(error.message,true); } },
    normalRotate: () => setDialog({type:'normalRotate'}),
    anchorSelect: () => { setChoosingZoomAnchor('anchor'); say('Drag a selection box over one selected vertex.'); },
    alignSelect: () => { setChoosingZoomAnchor('align'); say('Drag a selection box over one selected vertex.'); },
    play: () => setPlaying(v => !v),
    nextSequence: () => { const ids = model.Sequences.map((_, i) => i); if (ids.length) selectSequence(ids[(ids.indexOf(sequence) + 1) % ids.length]); },
    previousSequence: () => { const ids = model.Sequences.map((_, i) => i); if (ids.length) selectSequence(ids[(ids.indexOf(sequence) + ids.length - 1) % ids.length]); },
    firstFrame: () => {stopPlayback();setTime(animationDomain.start);}, lastFrame: () => {stopPlayback();setTime(animationDomain.end);},
    nextFrame: () => {stopPlayback();setTime(v=>Math.min(animationDomain.end,Math.round(v)+1));}, previousFrame: () => {stopPlayback();setTime(v=>Math.max(animationDomain.start,Math.round(v)-1));},
    sensitivityUp: () => changeSensitivity(preferencesRef.current.scrollSensitivity*1.15), sensitivityDown: () => changeSensitivity(preferencesRef.current.scrollSensitivity/1.15),
    ...Object.fromEntries(['work','zoom','rotate','move'].map(v=>['camera:'+v,()=>chooseCameraMode(v)])),
    ...Object.fromEntries(['select','translate','rotate','scale'].map(v=>[v,()=>mode === 'bones' && v === 'rotate' ? bindSelectedVertices('hard') : setWorkTool(v)])),
    ...Object.fromEntries(['xy','xz','yz'].map(v=>['plane:'+v,()=>setWorkplane(v)])),
    ...Object.fromEntries(['Delete vertices','Create triangle','Delete triangles','Uncouple','Collapse','Weld','Mirror','Extrude','Detach','Reverse normals','Smooth normals','Restore normals'].map(v=>[v,()=>mode === 'bones' && v === 'Delete vertices' ? deleteSelectedNode() : mode === 'bones' && v === 'Create triangle' ? beginAttach() : mode === 'bones' && v === 'Collapse' ? bindSelectedVertices('soft') : mode==='animation' && v==='Collapse' ? timelineCommands.current.copyPose?.() : mode==='animation' && v==='Delete vertices' ? timelineCommands.current.delete?.() : meshAction(v)])),
    'bone:detach': detachSelectedNode,
    'bone:detachVertices': () => bindSelectedVertices('detach'),
    'bone:wiggle': () => setBoneWiggle(value => !value),
    ...Object.fromEntries(['flip-u','flip-v','rotate','fold','select-connected','select-invert'].map(v=>['uv:'+v,()=>uvAction(v)])),
  });
  // Presentation choices for the menus and the launcher. They stay out of commands.current, which the AI console is offered.
  const uiCommands = {
    ...Object.fromEntries(TOOLBAR_MODES.map(value => ['toolbar:' + value, () => changePreferences(previous => ({ ...previous, toolbarMode: value }))])),
    ...Object.fromEntries(LANGUAGES.map(item => ['language:' + item.id, () => changePreferences(previous => ({ ...previous, language: item.id }))])),
    ...Object.fromEntries(TEAM_COLORS.map(row => ['team:' + row.rgbHex, () => { setTeamColor(row.rgbHex); setRenderMode('textured'); }])),
    smoothEdges: () => changePreferences(previous => ({ ...previous, graphics: { ...previous.graphics, antialias: !previous.graphics.antialias } })),
    showHotkeys: () => changePreferences(previous => ({ ...previous, showHotkeys: !previous.showHotkeys })),
    learnSettings: () => setSettingsTab('learn'),
    'ai:open': () => document.querySelector('[data-hotkey="ai:open"]')?.click(),
  };
  function commandEnabled(id) {
    if (id === 'modelMaker') return !saving && !bitReplacement && mode !== 'showcase';
    if (!doc) {
      if (id === 'exit') return !!window.desktop;
      if (id === 'undo' || id === 'redo') return mode === 'showcase' && showcaseHistoryState[id];
      if (id === 'toolbarCycle' || id.startsWith('toolbar:')) return !visUI;
      if (id === 'forge' || id === 'bitsAndParts' || id === 'particles') return !saving && mode !== 'showcase';
      return emptyWorkspaceCommands.has(id) || /^(language|theme|camera|wheel):/.test(id);
    }
    if (id === 'axes') return axesAvailable && ['vertices', 'bones', 'animation'].includes(mode);
    if (bitReplacement && (
      id !== 'exit' && COMMANDS.some(command => command.id === id && command.category === 'File') ||
      ['recent', 'openRecent', 'bones', 'uv', 'animation', 'animations', 'managers', 'paint', 'showcase', 'forge', 'bitsAndParts',
        'textureLibrary', 'particles', 'transfer', 'surfaceEffects', 'ai:open', 'autoCorpse', 'optimizeModel', 'convertVersion'].includes(id)
    )) return false;
    if (id === 'vertexAnimated') return vertexAnimationAvailable && !uvEditing && !saving;
    if (id === 'toolbarCycle' || id === 'ai:open' || id.startsWith('toolbar:')) return !visUI;
    if (id === 'autoCorpse') return !doc.readOnly && !saving && !dialog && !settingsTab && mode !== 'paint' && mode !== 'showcase';
    if (mode === 'showcase' && (['paste', 'pasteSpecial', 'optimizeModel', 'forge', 'bitsAndParts', 'particles', 'transfer', 'GeosetAnims', 'convertVersion'].includes(id) || id.startsWith('shape:') || id.startsWith('keyframe:'))) return false;
    if(id==='surfaceEffects')return !doc.readOnly&&!saving&&mode!=='showcase'&&mode!=='paint'&&model.Geosets.length>0;
    if(id==='particles')return !saving;
    if(id==='paint')return !doc.readOnly&&!saving&&model.Version===800;
    if(id.startsWith('paint:'))return mode==='paint'&&!doc.readOnly&&!saving;
    if(id==='optimizeModel')return !doc.readOnly&&!saving&&!liveUV&&!Object.keys(session.uvPreviews).length;
    if (mode === 'bones') {
      if (id === 'Delete vertices') return editable && !!singleRigNode;
      if (id === 'Create triangle') return editable && selectedRigNodes.length > 0;
      if (id === 'Collapse' || id === 'rotate' || id === 'bone:detachVertices') return editable && !!selectedBone && selectionCount > 0;
      if (id === 'bone:detach') return editable && parentedRigNodes.length > 0;
      if (id === 'bone:wiggle') return true;
      if (['scale', 'Delete triangles', 'Uncouple', 'Weld', 'Mirror', 'Extrude', 'Detach', 'Reverse normals', 'Smooth normals', 'Restore normals'].includes(id)) return false;
    } else if (id.startsWith('bone:')) return false;
    // N is easy to hit while wrapping UVs and would leave normals on in the main view.
    // The UV mapper may still turn them off.
    if (id==='normals' && uvEditing && !overlays.normals) return false;
    // View and workplane keys would change the 3D editor hidden behind the focused UV window.
    if (uvEditing && (id.startsWith('plane:') || ['orthographic','perspective','front','back','left','right','top','bottom'].includes(id))) return false;
    if (id==='uv' && uvWindow) return true;
    if (id==='uv') return Object.entries(validSelection).some(([index,ids])=>ids.length && model.Geosets[index]?.TVertices?.length);
    if (id==='anchorSelect' || id==='alignSelect') return editable && mode === 'vertices' && tool === 'scale' && selectionCount > 1;
    if (rigWorkspace && ['select','translate','rotate','scale'].includes(id)) return !movementRestricted(id === 'translate' ? 'move' : id, restrictions) && (!restPose || ['select','translate'].includes(id));
    if (id==='exit') return !!window.desktop;
    if (['undo','redo'].includes(id)&&mode==='showcase')return showcaseHistoryState[id];
    if (['undo','redo'].includes(id)) { if (mode==='paint') return !!session.paintProject?.history?.[id==='undo'?'undo':'redo']?.length; const sketches = sketchStore.get(); return (id==='undo'?doc.canUndo:doc.canRedo) || sketches.visible && sketchStore.canStep(session.id, id==='redo', { drawingsOnly: !!sketches.tool }); }
    if (mode === 'animation' && ['Collapse','Delete vertices'].includes(id)) return !doc.readOnly && !saving;
    if(['forge','bitsAndParts','particles','transfer','GeosetAnims','convertVersion'].includes(id))return !doc.readOnly&&!saving;
    if(id.startsWith('shape:'))return !doc.readOnly&&!saving&&selectable.size>0;
    if(id.startsWith('keyframe:'))return ['animation','uv'].includes(mode)&&!doc.readOnly&&!saving;
    if(id==='paste'&&mode==='animation')return !doc.readOnly&&!saving;
    if (id==='pasteSpecial') return clipboard.current?.kind !== 'nodes' && !doc.readOnly && mode!=='animation';
    if (id==='paste') return (mode==='paint'?!!session.paintProject:!!clipboard.current) && !doc.readOnly && mode!=='animation';
    if (id==='copy') return mode==='animation'||selectedNodeIds.length>0||selectable.size>0;
    if (['play','firstFrame','lastFrame','nextFrame','previousFrame'].includes(id)) return (mode==='animation' || mode==='uv' && sequence>=0);
    if (['nextSequence','previousSequence'].includes(id)) return (mode==='animation' || mode==='uv') && model.Sequences.length>0;
    if (['nextGeoset','previousGeoset'].includes(id)) return model.Geosets.length>0;
    if (id.startsWith('uv:')) return uvEditing && !doc.readOnly;
    if (id==='nextUV') return uvEditing && !!geoset;
    if (['normalRotate','Delete vertices','Create triangle','Delete triangles','Uncouple','Collapse','Weld','Mirror','Extrude','Detach','Reverse normals','Smooth normals','Restore normals'].includes(id)) {
      if(!editable || !selectionCount || (uvEditing && !['Mirror','Uncouple','Collapse'].includes(id))) return false;
      if(['Collapse','Weld'].includes(id)) return selectionCount>=2;
      if(['Extrude','Detach','Delete triangles'].includes(id)) return selectedFaces>0;
      if(id==='Create triangle') return selectionCount===3 && Object.values(validSelection).filter(ids=>ids.length).length===1;
    }
    return true;
  }
  // Playback time changes do not change available commands or shortcut bindings.
  const commandCatalog = useMemo(() => COMMANDS.map(command => ({...command,scope:['undo','redo','launcher','toolbarCycle'].includes(command.id)?'global':command.scope,label: mode === 'bones' ? ({ rotate: 'Hard Bind', 'Delete vertices': 'Delete object', 'Create triangle': 'Attach', Collapse: 'Soft Bind' }[command.id] || command.label) : command.label,allowInModal:settingsCommands.includes(command.id),enabled:commandEnabled(command.id)})), [doc, revision, bitReplacement, uvEditing, overlays.normals, doc?.historyStats.undoSteps, doc?.historyStats.redoSteps, mode, tool, sequence, validSelection, selectable, selectionCount, selectedNodeIds, singleRigNode, selectedBone, parentBone, selectedFaces, geoset, clipboard.current, restrictions, restPose, rigWorkspace, axesAvailable, cleanAnimationPreview, visUI, saving, vertexAnimationAvailable, session.paintProject?.revision,showcaseHistoryState,sketchState]);
  const runCommand = id => { if(commandEnabled(id)) (uiCommands[id] || commands.current[id])?.(); };
  const runLatest = useRef(runCommand); runLatest.current = runCommand;
  // Waits for React to commit and the viewport to paint before the AI reads the editor again.
  // A minimized or covered window gets no screen refreshes, so each wait also ends after 100 ms.
  const afterPaint = frames => new Promise(resolve => { const step = n => { if (!n) return resolve(); let done = false; const go = () => { if (!done) { done = true; step(n - 1); } }; requestAnimationFrame(go); setTimeout(go, 100); }; step(frames); });
  const aiHost = useRef();
  // The part an AI edit step changed, flashed for a moment when its chip in the chat is clicked.
  const [aiFlash, setAiFlash] = useState(null), aiFlashTimer = useRef(0);
  useEffect(() => () => clearTimeout(aiFlashTimer.current), []);
  const [aiOffscreen, setAiOffscreen] = useState(null);
  aiHost.current = {
    capture: async () => {
      const api = mode === 'vertices' ? viewportCaptureAPI.current : captureAPI.current;
      if (!api?.captureView) throw Error('The model viewport is not visible.');
      await api.whenReady?.();
      return api.captureView().toDataURL('image/png');
    },
    state: () => ({...latest.current,selection:validSelection,workplane,view,cameraAngles:cameraAngleStore.get(),playing,saving,uvEditing,uvEligibleSelection:uvEditing?uvEntrySelection:undefined,renderMode:effectiveRenderMode,hiddenGeosets,keyframes:timelineCommands.current.selectionContext?.()}),
    sessions: () => [...latest.current.sessions, ...aiReferences.current, ...aiDrafts.current.values()],
    makeAiDraft: (recovery, assets, view) => {
      const doc = EditorDocument.restoreRecoveryState(recovery);
      const draft = newSession(doc, null, new Map(assets));
      Object.assign(draft.viewState, structuredClone(view), { selectable: new Set(view.checkedGeosets) });
      aiDrafts.current.set(draft.id, draft);
      return draft;
    },
    deliverAiSelection: (id, selection) => {
      if (id === latest.current.session.id) flushSync(() => aiHost.current.select(selection));
      else selectTab(aiHost.current.sessionOf(id), selection);
    },
    dropAiDraft: draft => { aiDrafts.current.delete(draft.id); releaseUnusedTextureUrls(); },
    openAiDraft: draft => {
      const extension = '.' + draft.doc.format;
      const stem = draft.doc.name.replace(/\.(mdl|mdx)$/i, '');
      const used = new Set(latest.current.sessions.map(s => s.doc.name.toLowerCase()));
      let name = stem + ' (AI)' + extension;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = stem + ' (AI ' + n + ')' + extension;
      draft.doc.name = name;
      flushSync(() => install(draft));
    },
    // Cheap header data for the open AI panel; state() is only built when the AI acts.
    summary: () => ({documentId:session.id,path:session.path||null,mode,sketchSpace:uvWindow&&!uvWindow.minimized?'uv':mode==='animation'&&animationPanel==='movement'?'motion':'model',name:doc?.name,reference:!!session.reference,vertices:Object.values(validSelection||{}).reduce((n,ids)=>n+ids.length,0),nodes:selectedNodeIds.length,sequenceName:sequence>=0?model.Sequences[sequence]?.Name:null,time:clock.get()}),
    commands: () => Object.entries(commands.current).filter(([,run])=>typeof run==='function'&&run.length===0).map(([id])=>({id,label:commandCatalog.find(command=>command.id===id)?.label||id,enabled:commandEnabled(id)})),
    command: id => { if(!commandEnabled(id))throw Error('Editor command is unavailable.');return runCommand(id); },
    edit,
    select: value => {
      if(value.vertices)setSelection(filterVertexSelection(value.vertices,new Set(Object.keys(value.vertices).map(Number)),doc.model));
      if(value.nodeIds)setSelectedNodeIds(value.nodeIds);
      if(value.geosetIds)setSelectable(new Set(value.geosetIds));
      if(value.activeGeoset!==undefined)setActiveGeoset(value.activeGeoset);
    },
    selectKeys: async value => {
      await selectAnimationPanel('movement');setSelectedNodeIds([value.nodeId]);setMovementMode(({Translation:'move',Rotation:'rotate',Scaling:'scale'})[value.property]);
      await afterPaint(2);
      if(!timelineCommands.current.selectKeys)throw Error('The Movement timeline is not available.');
      timelineCommands.current.selectKeys(value.frames,{kind:'node',id:value.nodeId,property:value.property});
      await afterPaint(1);
    },
    restoreContext: async value => {
      await selectMode(value.mode);setWorkplane(value.workplane);setUvSet(value.uvSet);setActiveGeoset(value.activeGeoset);setSelectable(new Set(value.checkedGeosets));setSelection(value.selection);setSelectedNodeIds(value.selectedNodeIds);
      if(value.globalSequence!=null)selectTimeline('global:'+value.globalSequence);else selectSequence(value.sequence);
      setPlaying(false);setTime(value.liveFrame??value.frame);
      await afterPaint(2);
      if(value.keyframes){if(value.keyframes.keys?.length){await selectAnimationPanel('movement');setMovementMode(value.keyframes.controller);await afterPaint(2);}timelineCommands.current.restoreSelection?.(value.keyframes);await afterPaint(1);}
    },
    view: async value => {if(value.mode)await selectMode(value.mode);if(value.view)setView(value.view);if(value.globalSequence!==undefined)selectTimeline(value.globalSequence==null?String(value.sequence??sequence):'global:'+value.globalSequence);else if(value.sequence!==undefined)selectSequence(value.sequence);if(value.frame!==undefined){setPlaying(false);setTime(value.frame);}if(value.playing!==undefined)setPlaying(value.playing);if(value.renderMode)setViewRenderMode(value.renderMode);if(value.fit)frame(value.fit==='selection');},
    open: record => queueModelRecords([record]),
    // View AI work (the console's switch): show the AI's model tab, wait for the editor to
    // draw, and keep the part it works on in view (posed points for the preview, rest for the editor).
    showTab: id => { const next = latest.current.sessions.find(item => item.id === id); if (next && next !== latest.current.session) flushSync(() => activateSession(next)); },
    afterPaint,
    followFit: points => window.dispatchEvent(new CustomEvent('mdlxl-ai-follow', { detail: points })),
    flashGeoset: index => { if (!doc.model.Geosets[index]) return false; clearTimeout(aiFlashTimer.current); setAiFlash(index); aiFlashTimer.current = setTimeout(() => setAiFlash(null), 1600); return true; },
    assets: () => retainedForgeAssets(session.assets,doc.model),
    addAssets: records => loadTextures(records,session,{source:'forge'}),
    // A model tab the AI works on while another tab is showing: its own document,
    // Undo history, tab view and textures, never the tab on screen.
    sessionOf: id => {
      const target = aiHost.current.sessions().find(item => item.id === id);
      if (!target) throw Error('The model this task works on was closed.');
      target.viewState ||= defaultSessionView(target.doc.model);
      return target;
    },
    editIn: (id, ...change) => {
      if (id === latest.current.session.id) return edit(...change);
      const target = aiHost.current.sessionOf(id);
      if (savingRef.current) throw Error('Wait for the current save to finish.');
      if (aiDrafts.current.has(id)) return editTab(target, ...change);
      const result = editTab(target, ...change);
      checkpoint(target).catch(error => say(`Recovery checkpoint failed: ${error.message}`, true));
      refresh(); return result;
    },
    undoIn: (id, redo) => {
      if (id === latest.current.session.id) return undo(redo);
      const target = aiHost.current.sessionOf(id);
      if (savingRef.current) throw Error('Wait for the current save to finish.');
      if (!undoTab(target, redo)) throw Error(redo ? 'Nothing to redo on this model.' : 'Nothing to undo on this model.');
      if (!aiDrafts.current.has(id)) {
        checkpoint(target).catch(error => say(`Recovery checkpoint failed: ${error.message}`, true));
        refresh();
      }
    },
    selectIn: (id, value) => selectTab(aiHost.current.sessionOf(id), value),
    // The user's mesh-tool settings, so AI jobs on hidden models run the tools as on screen.
    meshOptions: () => ({ uncoupleNuke: preferences.uncoupleNuke, normalAngle }),
    assetsIn: id => { const target = aiHost.current.sessionOf(id); return retainedForgeAssets(target.assets, target.doc.model); },
    addAssetsIn: (id, records) => loadTextures(records, aiHost.current.sessionOf(id), { source: 'forge' }),
    render: async spec => {
      const target = aiHost.current.sessionOf(spec.documentId);
      if (!aiOffscreen) throw Error('The off-screen preview is not ready.');
      // The hidden preview gets its own copy: the renderer must never touch the document.
      // spec.model is the AI review's kept original, drawn with this tab's textures.
      return aiOffscreen.render({ ...spec, model: spec.model || structuredClone(target.doc.model), revision: target.doc.revision, assets: target.assets, path: target.path });
    },
    // Chat references retain models and textures for AI reads and off-screen pictures only.
    removeReference: id => {
      const target = aiReferences.current.find(item => item.id === id);
      if (!target) return;
      nextTextureResolution(target);
      aiReferences.current = aiReferences.current.filter(item => item !== target);
      releaseUnusedTextureUrls();
      aiBridge?.editorChanged();
    },
    addReference: async (record, scope = { documentId: latest.current.session.id, chatId: null }) => {
      if (!latest.current.sessions.some(item => item.id === scope.documentId)) throw Error('The model this reference belongs to was closed.');
      const opened = openDocument(record.bytes, record.name);
      if (!opened.model || opened.version == null) throw Error('This reference has no readable model.');
      const next = newSession(opened, record.path);
      Object.assign(next, { reference: true, referenceOwnerId: scope.documentId, referenceChatId: scope.chatId });
      aiReferences.current.push(next);
      try {
        if (record.textures?.length) await loadTextures(record.textures, next, { source: 'gameFile', resolutionGeneration: nextTextureResolution(next) });
        if (aiReferences.current.includes(next)) await resolveTextures(next);
        if (!aiReferences.current.includes(next)) throw Error('This reference was removed while loading.');
        aiBridge?.editorChanged();
        return { id: next.id, name: next.doc.name };
      } catch (error) {
        aiHost.current.removeReference(next.id);
        throw error;
      }
    },
  };
  // AI tool requests wait for the bridge's ready signal (preload `onAiTool`), so loading it after the first paint loses none.
  const [aiBridge, setAiBridge] = useState(null);
  const [aiOpenRequested, setAiOpenRequested] = useState(false), requestAiOpen = useCallback(() => setAiOpenRequested(true), []), aiOpenRequestHandled = useCallback(() => setAiOpenRequested(false), []);
  useEffect(() => { let live = true; import('./ai-editor.js').then(({ AiEditorBridge }) => { if (live) setAiBridge(new AiEditorBridge(() => aiHost.current)); }); return () => { live = false; }; }, []);
  useEffect(() => aiBridge?.attach(window.desktop), [aiBridge]);
  useEffect(() => {aiBridge?.editorChanged();});


  const menuChecks = {shaded:overlays.shaded,'display:bones':overlays.bones,'display:boneTypesBones':overlays.boneTypesBones !== false,'display:boneTypesHelpers':overlays.boneTypesHelpers !== false,'display:skeleton':overlays.skeleton,'display:focusedSkeleton':overlays.focusedSkeleton,'display:wires':overlays.wires,'display:nodes':overlays.nodes,'display:attachments':overlays.attachments,'display:particles':overlays.particles,'display:sounds':overlays.sounds,'display:events':overlays.events,showVertices:overlays.vertices,grid:overlays.grid,
    ...Object.fromEntries(Object.entries(preferences.grid.planes).map(([plane, enabled]) => ['grid:' + plane, enabled])),
    axes:axesEnabled,normals:overlays.normals,rgb:mode==='vertices'?rgbShown:!visUI&&displayMode==='animations'&&!!overlays.rgb,'display:objects':overlays.objects,'display:lights':overlays.lights,...Object.fromEntries(OBJECT_TYPE_KEYS.map(key=>['display:'+key,overlays[key]!==false]))};
  // The first time the toolbar goes away, by any route, say how to bring it back.
  useEffect(() => {
    if (!preferencesReady || !toolbarHidden || preferences.toolbarHiddenNoted) return;
    changePreferences(previous => ({ ...previous, toolbarHiddenNoted: true }));
    const key = effectiveBindings(commandCatalog, preferences.hotkeys).toolbarCycle?.[0];
    note(key ? `Toolbar hidden. Settings > Toolbar or ${formatChord(key)} brings it back.` : 'Toolbar hidden. Settings > Toolbar brings it back.');
  }, [preferencesReady, toolbarHidden, preferences.toolbarHiddenNoted]);
  useEffect(() => window.desktop?.onPreferences?.(patch => changePreferences(previous => ({ ...previous, ...patch }))), []);
  useEffect(() => window.desktop?.onMenu(action => { if (action?.action === 'openRecent') { if (!latest.current.bitReplacement && !latest.current.dialog && !latest.current.settingsTab) commands.current.openRecent(action.path); return; } if(['exit',...settingsCommands].includes(action) || /^(toolbar|language):/.test(action) || latest.current.dialog?.type === 'resource' && (['undo','redo'].includes(action) || latest.current.dialog.emittersOnly && action === 'Nodes') || (!latest.current.dialog && !latest.current.settingsTab)) { runLatest.current(action); window.dispatchEvent(new CustomEvent('mdlxl-menu-command', { detail: { id: action } })); } }), []);
  useEffect(() => { const boot = session.id; window.desktop?.initial?.().then(async initial => { settings.current = initial.settings || {}; setGameDataPath(settings.current.gameData || ''); setGameDataSources(settings.current.gameDataSources || []); loadPreferences(); const current = latest.current.session; current.doc?.configureHistory({ budgetBytes: settings.current.historyBudgetBytes ?? 512 * 1048576, maxSteps: settings.current.historyMaxSteps ?? 10000 }); setRecoveries(initial.recovery || []); const records=initial.models?.length?initial.models:initial.model?[initial.model]:[]; if(records.length&&current.id===boot&&!current.doc?.dirty)await queueModelRecords(records); else refresh(); setPreferencesReady(true); if(initial.recoveryPrompt && initial.recovery?.length)setDialog({type:'recovery'}); }).catch(error => { setPreferencesReady(true); say(error.message, true); }); }, []);
  useEffect(() => window.desktop?.onExternalModels?.(records => { queueModelRecords(records).catch(error=>say(error.message,true)); }), []);
  const hasUnsavedWork=!!doc?.dirty||hasUVPreview||hasTrackDrafts||hasPaintChanges;
  const hasAnyUnsavedWork=!!bitReplacement || sessions.some(sessionDirty);
  const recoverySession = bitReplacement?.original ?? session, recoveryDoc = recoverySession.doc;
  async function saveSessionWork(target, includeNeverSaved = false) {
    const hasModelWork = target.doc.dirty || Object.keys(target.uvPreviews).length > 0 || Object.keys(target.animationDrafts).length > 0;
    let saved = !target.paintProject?.dirty || await savePaintProject(target.paintProject, target);
    if (saved && (hasModelWork || includeNeverSaved && !target.path)) saved = await save(false, target.doc.format, target);
    return saved;
  }
  saveBeforeCloseRef.current=async()=>{
    if (latest.current.bitReplacement) {
      setNotice({ title: 'Save model?', message: 'Commit or discard the replacement before saving.' });
      return false;
    }
    window.dispatchEvent(new CustomEvent('mdlxl-paint-flush'));
    for (const target of latest.current.sessions) if ((sessionDirty(target) || !target.path) && !await saveSessionWork(target, true)) return false;
    return true;
  };
  useEffect(() => { const pending=sessions.filter(item=>sessionDirty(item)||!item.path);window.desktop?.setDirty({dirty:hasAnyUnsavedWork,saved:pending.length===0,replacement:!!bitReplacement,name:pending.length>1?`${pending.length} open models`:pending[0]?.doc.name||doc?.name}); document.title = doc ? `${hasUnsavedWork ? '* ' : ''}${session.path || doc.name} — MDLxL` : 'MDLxL'; }, [doc, tick, sessions, session.path, hasUnsavedWork, hasAnyUnsavedWork, bitReplacement]);
  useEffect(() => { applyApplicationTheme(preferences); }, [preferences]);
  // Without a graphics card the processor draws every frame. Lighten such a
  // PC once; later choices in Graphics settings are kept.
  useEffect(() => { if (preferencesReady && !preferencesRef.current.graphics.softwareLow && detectRenderer().software) changePreferences(previous => ({ ...previous, graphics: { ...previous.graphics, ...SOFTWARE_RENDERING_GRAPHICS } })); }, [preferencesReady]);
  useEffect(() => { const handler = event => { if (latest.current.bitReplacement || latest.current.sessions.some(sessionDirty)) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', handler); return () => window.removeEventListener('beforeunload', handler); }, []);
  useEffect(() => {
    if (!recoveryDoc || (!bitReplacement && !sessionDirty(recoverySession) && recoveryDoc.revision === 0 && recoverySession.checkpoint === 0)) return;
    const timer = setTimeout(async () => { try { await checkpoint(recoverySession); } catch (error) { say(`Recovery checkpoint failed: ${error.message}`, true); } }, 350);
    return () => clearTimeout(timer);
  }, [bitReplacement, recoveryDoc, recoveryDoc?.revision, recoveryDoc?.recoveryHistoryRevision, recoverySession, recoverySession.uvPreviews, recoverySession.animationDrafts, recoverySession.paintProject, recoverySession.paintProject?.revision, recoverySession.paintProject?.dirty, recoverySession.paintWorkingRevision, recoverySession.paintAppliedRevision]);
  // After "Close without saving" a failed recovery copy loses nothing the user kept, so it does not block closing.
  useEffect(() => window.desktop?.onBeforeClose?.(async ({ discarded } = {}) => { window.dispatchEvent(new CustomEvent('mdlxl-paint-flush')); const captures=[]; window.dispatchEvent(new CustomEvent('mdlvis-flush-captures',{detail:captures})); window.dispatchEvent(new CustomEvent('mdlxl-flush-particle-draft',{detail:captures})); await Promise.all(captures); await flushRecordingQueue(); await flushPreferences(latest.current.preferencesReady); const drafts=recovery.flush(latest.current.sessions.filter(target => target.doc.revision || target.checkpoint || sessionDirty(target) || latest.current.bitReplacement?.original === target)); await (discarded ? drafts.catch(error => console.warn('Recovery on close: '+error.message)) : drafts); }),[]);
  useEffect(() => window.desktop?.onSaveBeforeClose?.(() => saveBeforeCloseRef.current()),[]);
  useEffect(() => { if(preferencesReady && !bitReplacement) resolveTextures(); },[preferencesReady, bitReplacement, JSON.stringify(model.Textures.map(texture => texture.Image))]);


  // NonLooping is a Warcraft III serialization flag. Editor playback loops
  // until the user explicitly pauses it.
  const previewLoop = true;
  const previewSelection = getUVPreviewSelection(model, (uvEditing || dialog?.host === 'uv')?[activeGeoset]:[...selectable]);
  // Movement and Animations show Rotate around Axis under Current Sequence.
  const sequenceShown = mode === 'animation' && (!cameraGesture || animationPanel === 'movement');
  const cameraPanel = <CameraAnglePanel store={cameraAngleStore} onRequest={setCameraAnglesRequest}/>;
  // Shown only on the rig screens; elsewhere it would walk the selection on every render.
  const boundBoneIds=useMemo(()=>rigWorkspace?directlyBoundBoneIds(model,validSelection):[],[rigWorkspace,model,revision,validSelection]);
  const bindingPanel=<SidebarSection className="binding-panel" title="Connected Bones"><section className="binding-inspection" aria-label="List of bones connected to selected vertices">{boundBoneIds.map(id=>{const name=model.Nodes.find(node=>node?.ObjectId===id)?.Name||'Bone '+id;return <button type="button" className="binding-bone" aria-pressed={selectedNodeIds.includes(id)} title={`Select ${name} without clearing selected vertices`} key={id} onClick={()=>setSelectedNodeIds([id])}>{name}</button>;})}</section></SidebarSection>;
  const highlightAppearance = preferences.viewportAppearance.geosetHighlight;
  const highlightedFromSelection = !cleanView && preferences.highlightSelection && highlightAppearance.viaSelection && !hiddenByUser.has(selectionHoveredGeoset) ? selectionHoveredGeoset : null;
  const inputStrength = <div className="compact-input-strength" aria-label="Input strengths" title="Adjust in Settings → Mouse, or use the existing input hotkeys"><span className={adjustingInput?.kind === 'pointer' ? 'adjusting' : ''}>DPI {preferences.pointerSensitivity}×</span><span className={adjustingInput?.kind === 'scroll' ? 'adjusting' : ''}>Scroll {preferences.scrollSensitivity}×</span></div>;
  const grabThroughToggle = <label className="check grabthrough-option"><input aria-label="Grabthrough" type="checkbox" checked={grabThrough} onChange={event => setGrabThrough(event.target.checked)}/>Grabthrough</label>;
  // Kept as the same Sets between renders: the 3D views redraw when these change.
  const displayedGeosets = useMemo(() => new Set([...selectable, ...visibleOnly].filter(index => tabVisibleGeosets.has(index) && !hiddenByUser.has(index))), [selectable, visibleOnly, tabVisibleGeosets, hiddenByUser]);
  const hiddenGeosets = useMemo(() => new Set([...allGeosets(model.Geosets.length)].filter(index => hiddenByUser.has(index) || !tabVisibleGeosets.has(index) || !showAllGeosets && !displayedGeosets.has(index))), [model.Geosets.length, hiddenByUser, tabVisibleGeosets, showAllGeosets, displayedGeosets]);
  const geosetPicker = doc && <GeosetPicker {...{
    activeGeoset, changePreferences, chooseSet, chooseSets, cleanView, doc, edit, geosetTab,
    highlightAppearance, model, preferences, saving, selectable, selectGeosetTab, session, setContext,
    setSelectionHoveredGeoset, setShowAllGeosets, showAllGeosets, tabGeosets, tabVisibleGeosets, viewHoveredGeoset,
    visibleOnly, hiddenByUser, hideExtras, setHideExtras, visUI, floatAt: geosetsFloat, onFloat: setGeosetsFloat
  }}/>;
  const changeGeosetStructure = (label, sections, operation) => {
    let result;
    try { result = edit(label, sections, operation, { rethrow: true }); }
    catch { return; }
    if (result === false) { say('No geosets share compatible materials and RGB.', true); return false; }
    setSelection(previous => remapMergedSelection(previous, result));
    setSelectable(previous => remapGeosetSet(previous, result));
    setVisibleOnly(previous => remapGeosetSet(previous, result)); setHiddenByUser(previous => remapGeosetSet(previous, result));
    setActiveGeoset(previous => result.oldToNew[previous] ?? -1); setUvSet(0); clearZoomAnchor();
    say(`Merged ${result.merged} geosets.`);
    return result;
  };
  const mergeSelectedGeosets = () => {
    const review = geosetMergeConflicts(model, validSelection);
    if (!review.groups.length) { say('No geosets share compatible materials and RGB.', true); return; }
    if (review.conflicts.length) {
      setDialog({ type: 'mergeGeosets', review, selection: structuredClone(validSelection), resolutions: {}, doc, revision: doc.revision });
      return;
    }
    changeGeosetStructure('Merge geosets', ['Geosets', 'GeosetAnims', 'Bones', 'Gliders', 'Info'], current => mergeSimilarGeosets(current, validSelection));
  };
  const resolveGeosetMerge = () => {
    if (dialog.doc !== doc || dialog.revision !== doc.revision) { setDialog(null); say('The model changed. Select the geosets and merge again.', true); return; }
    const result = changeGeosetStructure('Merge geosets', ['Geosets', 'GeosetAnims', 'Bones', 'Gliders', 'Info'], current => mergeSimilarGeosets(current, dialog.selection, dialog.resolutions));
    if (result !== undefined) {
      setDialog(null);
      if (result === false) say('Selected geosets exceed the model format limits and were kept separate.', true);
    }
  };
  const separateSelectedGeosets = nuclear => {
    const label = nuclear ? 'Nuclear Seperation' : 'Seperate by Loose parts';
    let result;
    try { result = edit(label, ['Geosets', 'GeosetAnims', 'Gliders', 'Info'], current => (nuclear ? nuclearSeparateGeosets : separateGeosetsByLoosePart)(current, validSelection), { rethrow: true }); }
    catch { return; }
    if (result === false) { say('The selected vertices contain no parts to separate.', true); return; }
    setSelection(previous => remapSeparatedSelection(previous, result));
    setSelectable(previous => new Set([...previous, ...result.geosetIndices]));
    setActiveGeoset(result.geosetIndices[0] ?? activeGeoset); setUvSet(0); clearZoomAnchor();
    say(`Separated selected geometry into ${result.parts} new geoset${result.parts === 1 ? '' : 's'}.`);
  };
  const deleteSelectedGeosetFreeVertices = () => {
    let result;
    try { result = edit('Delete free vertices', ['Geosets', 'GeosetAnims', 'Bones', 'Gliders', 'Info'], current => deleteFreeVertices(current, selectable), { rethrow: true }); }
    catch { return; }
    if (result === false) { say('No free vertices found in selected geosets.'); return; }
    setSelection(previous => remapDeletedSelection(previous, result));
    setSelectable(previous => remapGeosetSet(previous, result));
    setVisibleOnly(previous => remapGeosetSet(previous, result)); setHiddenByUser(previous => remapGeosetSet(previous, result));
    setActiveGeoset(previous => result.oldToNew[previous] ?? -1); setUvSet(0); clearZoomAnchor();
    say(`Deleted ${result.removedVertices} free ${result.removedVertices === 1 ? 'vertex' : 'vertices'} from selected geosets.`);
  };
  // Quick cleaner: same spot + same material welds, even across geosets.
  // OptimizeXL is the careful option.
  const nuclearWeld = () => {
    let result;
    try { result = edit('Nuclear Weld', ['Geosets', 'GeosetAnims', 'Bones', 'Gliders', 'Info'], current => nuclearWeldVertices(current, validSelection), { rethrow: true }); }
    catch { return; }
    if (result === false) { say('Nuclear Weld found no selected vertices on the same spot.'); return; }
    const remap = index => result.oldToNew[index];
    setSelection(previous => remapWeldedSelection(previous, result, validSelection));
    setSelectable(previous => remapGeosetSet(previous, result));
    setVisibleOnly(previous => remapGeosetSet(previous, result)); setHiddenByUser(previous => remapGeosetSet(previous, result));
    setActiveGeoset(previous => remap(previous) ?? -1); clearZoomAnchor();
    say(result.geosetsMerged ? `Nuclear Weld: vertices welded: ${result.welded}, geosets merged: ${result.geosetsMerged}.` : `Nuclear Weld: vertices welded: ${result.welded}.`);
  };
  const commitUVChanges = (changes, label = 'Edit UV coordinates') => {
    setLiveUV(null);
    return edit(label, ['Geosets'], current => {
      for (const change of changes || []) {
        const target = current.Geosets[change.geosetIndex]?.TVertices?.[change.uvSet];
        if (!target || target.length !== change.values?.length) throw Error('The UV map changed structure before the edit could be applied.');
        current.Geosets[change.geosetIndex].TVertices[change.uvSet] = new Float32Array(change.values);
      }
    });
  };
  const uncoupleUVSelection = (currentSelection, coordByGeoset = {}) => {
    let nextSelection = { ...validSelection }, nextDomain = { ...uvEntrySelection };
    const result = edit('Uncouple UV vertices', ['Geosets'], current => {
      for (const [indexText, ids] of Object.entries(currentSelection || {})) {
        const index = Number(indexText), uncoupled = uncoupleUVVertices(current.Geosets[index], ids, coordByGeoset[index] ?? uvSet);
        nextSelection[index] = [];
        nextDomain[index] = [...new Set([...(nextDomain[index] || []), ...uncoupled.created])];
      }
    });
    if (result !== false) { setSelection(nextSelection); setUVEntrySelection(nextDomain); setLiveUV(null); }
  };
  // Box Projection, Cylinder Projection and Unwrap: one UV per triangle corner, in one undo step. A
  // point that needs two UV spots gets a copy; the selection keeps its points and gains the copies.
  // `added`: points the tool brought along (Box, Cylinder, Unwrap from loose points); they join the selection.
  const commitUVCorners = (plans, label, added = {}) => {
    const created = {};
    const result = edit(label, ['Geosets'], current => {
      for (const plan of plans || []) {
        const split = splitUVCorners(current.Geosets[plan.geosetIndex], plan.uvSet, plan.corners);
        if (split.created.length) created[plan.geosetIndex] = split.created;
      }
    });
    setLiveUV(null);
    if (result === false) return;
    const joined = Object.fromEntries([...new Set([...Object.keys(added), ...Object.keys(created)])].map(index => [index, [...(added[index] || []), ...(created[index] || [])]]).filter(([, ids]) => ids.length));
    if (!Object.keys(joined).length) return;
    const grow = previous => ({ ...previous, ...Object.fromEntries(Object.entries(joined).map(([index, ids]) => [index, [...new Set([...(previous[index] || []), ...ids])]])) });
    setSelection(grow(validSelection)); setUVEntrySelection(grow);
  };
  const uvWorkspace = <AppUVWorkspace {...{
    activeGeoset, applyGeosetDensity, assignUVMaterial, cameraMode, cameraProps, changePointerSensitivity, changePreferences,
    changeSensitivity, commitUVChanges, commitUVCorners, doc, edit, finishUVPreview, model, openLibrary, preferences, previewModel,
    previewSuspended: previewSuspended || !!uvWindow?.minimized, saving, closeUVWindow, session, setActiveGeoset, setLiveUV, setSelection, setUVEntrySelection,
    setUvSet, teamColor, texturedModel, toggleMiddleCamera, uncoupleUVSelection, uvEntryId, uvEntrySelection,
    validSelection, view, uvMinimized: !!uvWindow?.minimized, rgbShown, rgbSequence: rgbSequence >= 0 ? rgbSequence : attachematorStandSequence(model), toggleRGBPreview, hideExtras, setHideExtras
  }}/>;
  const textureLibraryDialog = dialog?.type === 'library' && <AppTextureLibrary {...{
    addTexture, dialog, doc, importPart, model, openGameModel, preferences, previewSelection, previewTexture, session, setDialog
  }}/>;
  const timeline = <Live store={clock}>{time => <AppTimeline {...{
    animationPanel, closeMotion, doc, edit, globalSeqId, highlightChain, highlightKeyframes, inspectingMotion,
    materialVisibility, mode, model, motion, motionAnchor, motionOrigin, movementMode, playbackSpeed, playing,
    poseConfig, poseViewActive, preferences, registerTimelineCommands, replayMotion, restPose, restrictions,
    rigWorkspace, saving, say, seekMotionTime, selectable, selectedNodeIds, selectMotion, sequence, session,
    setMotionAnchor, setPlaybackSpeed, setPlaying, time, visUI
  }}/>}</Live>;
  const bitRgbGeosets = bitReplacement ? Object.keys(validSelection).map(Number)
    .filter(id => validSelection[id].length && bitReplacement.geosets.has(model.Geosets[id])) : [];
  const activePortrait = portraitModeActive;
  const controlGroups = useMemo(() => { try { return modelControlGroups(model); } catch { return []; } }, [model, revision]);
  // Props shared by both Movement controller render sites: Bones mode and the
  // Animation > Movement panel. Called while rendering each site, as before.
  // Motion path: the selected bones; in POSE the picked handle's joint (hand or foot, the
  // elbow or knee for a bend handle, the object for an object or body handle).
  const motionTargetKey = poseConfig.enabled && poseConfig.target ? JSON.stringify(poseConfig.target) : '';
  const motionPathIds = useMemo(() => {
    if (!motionPath || visUI || restPose || mode !== 'animation' || animationPanel !== 'movement') return undefined;
    const target = poseConfig.enabled ? poseConfig.target : null, chain = target && poseConfig.chains?.find(item => item.key === target.key);
    if (target?.kind === 'node') return [target.id];
    if (target?.kind === 'body') return poseConfig.body == null ? undefined : [poseConfig.body];
    if (chain) return [target.kind === 'bend' ? chain.middle : chain.end];
    return selectedNodeIds.length ? selectedNodeIds : undefined;
  }, [motionPath, visUI, restPose, mode, animationPanel, motionTargetKey, poseConfig.body, poseConfig.chains, selectedNodeIds]);
  const movementControllerProps = () => ({
    vanilla: visUI, motionPath, onMotionPath: setMotionPath,
    // MDLxL: the Bones sidebar's Refs tick shows attachments through Objects and its Attachments type.
    objectDisplay: visUI ? overlays : { ...overlays, attachments: !!overlays.objects && overlays.objectTypesAttachments !== false },
    onObjectDisplay: visUI ? changeOverlay : (key, value) => { if (key !== 'attachments') { changeOverlay(key, value); return; } changeOverlay('objectTypesAttachments', value); if (value) changeOverlay('objects', true); },
    poseConfig, onPoseChange: changePose, onPoseSelect: selectPose, onOpenEmitter: openParticles, restPose, selectionByGeoset: validSelection,
    workplaneEnabled, onWorkplaneEnabled: setWorkplaneEnabled, workplane, onWorkplane: setWorkplane, restrictions, onRestrictions: setRestrictions,
    onVertexTransform: transform, globalSeqId: restPose ? null : globalSeqId,
    onTimelineChange: selectTimeline, highlightKeyframes, onHighlightKeyframes: setHighlightKeyframes, highlightChain,
    onHighlightChain: changeHighlightChain, preferences, disabled: doc.readOnly || saving, model, revision: doc.revision, sequenceIndex: sequence,
    time: clock.get(), selectedNodeIds, onSelectNodes: setSelectedNodeIds, onEdit: edit, onSeek: setTime, onSequenceChange: selectSequence, playing,
    onPlayingChange: setPlaying, transformMode: movementMode, onTransformMode: value => setWorkTool(value==='move'?'translate':value),
    transformSpace: movementSpace, onTransformSpace: setMovementSpace, showNodes, onShowNodes: setShowNodes,
    showParticles: preferences.graphics.particles, onShowParticles: showParticlePreview, onOpenNodeManager: openNodeManager
  });
  // changePreferences only touches refs and state setters, so an earlier render's copy stays valid.
  const preferencesContext = useMemo(() => ({ preferences, openHotkeySettings, changePreferences }), [preferences, openHotkeySettings]);
  return <PreferencesContext.Provider value={preferencesContext}><PlaybackHoldContext.Provider value={playback}><HotkeysProvider preferences={preferences} catalog={commandCatalog} activeScope={settingsTab?'settings':dialog?'dialog':mode==='paint'?'paint':mode==='showcase'?['editor','showcase']:'editor'} onAction={id=>runLatest.current(id)}><div data-vis-ui={visUI || undefined} data-toolbar={preferences.toolbarMode === 'graphic' ? undefined : preferences.toolbarMode} data-hotkey-scope={mode==='paint'?'paint':'editor'} className={`classic-app${rigWorkspace?' rig-workspace':''}${mode==='bones'?' bones-workspace':''}${activePortrait?' portrait-workspace':''}${mode==='uv'?' uv-mode':''}${mode==='paint'?' paint-mode':''}`} onPointerDownCapture={event => setUVFocused(!!event.target.closest('.uv-tab-window'))} onFocusCapture={event => setUVFocused(!!event.target.closest('.uv-tab-window'))} onDragOver={dragFiles} onDrop={dropFiles} onClick={() => context && setContext(null)}>{fileDrag && <div className="file-drop-overlay" aria-hidden="true"/>}
    <input hidden ref={files} type="file" accept=".mdl,.mdx,.mdlxlpaint" onChange={event => { const file = event.target.files[0]; event.target.value = ''; if (file) (mode==='showcase'?loadShowcaseModel:loadFile)(file); }}/><input hidden ref={textures} type="file" accept=".blp,.tga,.dds,.png,.jpg,.jpeg,.webp" multiple onChange={event => { loadTextures([...event.target.files]); event.target.value = ''; }}/><input hidden ref={managerTextures} type="file" accept=".blp,.tga,.dds,.png,.jpg,.jpeg,.webp" multiple onChange={event => { const selected = [...event.target.files]; event.target.value = ''; selectManagerTextures(selected); }}/><input hidden ref={folder} type="file" webkitdirectory="" multiple onChange={event => loadTextures([...event.target.files])}/>
    <AppToolbar {...{
      animationPanel, changePreferences, clearDisplay, commandEnabled, commands,
      dialog, displayMode, doc, inputStrength, menuChecks, mode, model, openLibrary, bitReplacement,
      openOptimizeXL: () => openOptimizeXL(), openParticles, preferences, pressedKeysIcon, resources,
      runCommand, runLatest, saving, selectAnimationPanel, selectMode,
      setDialog, setRenderMode,
      setTeamColor, setVisUI, settingsTab, setSettingsTab, teamColor, visUI,
      placeCorpse: () => setAutoCorpseOpen(true),
      onHiddenTeamColor: () => setLauncherQuery(translate('Team color')),
      onCallForge: async () => { await selectMode('vertices'); setNormalizer(null); setForgeToolsOpen(true); }
    }} aiControl={doc && (aiBridge ? <Suspense fallback={aiButtonPlaceholder(requestAiOpen)}><AiAssistant bridge={aiBridge} visUI={visUI} openRequested={aiOpenRequested} onOpenRequestHandled={aiOpenRequestHandled}/></Suspense> : aiButtonPlaceholder(requestAiOpen))}/>
    <Addons open={addonsOpen} onClose={() => setAddonsOpen(false)} onCommand={runCommand} isEnabled={id=>!dialog&&!settingsTab&&commandEnabled(id)}/>
    {autoCorpseOpen && <Suspense fallback={null}><AutoCorpse key={session.id} doc={doc} modelPath={session.path} textureAssets={session.assets} teamColor={teamColor} onCommit={options => {
      const { autoCorpse, AUTO_CORPSE_SECTIONS } = corpseEngine.get();
      const result = edit('Auto Corpse', AUTO_CORPSE_SECTIONS, current => autoCorpse(current, options), { rethrow: true });
      if (result) Promise.resolve(selectAnimationPanel('animations')).then(() => selectSequence(result.corpses[0].bone));
      return !!result;
    }} onClose={() => setAutoCorpseOpen(false)}/></Suspense>}
    {boneNamerOpen && <Suspense fallback={null}><BoneNamer key={session.id} doc={doc} modelPath={session.path} textureAssets={session.assets} teamColor={teamColor} onCommit={commitBoneNamer} onClose={() => setBoneNamerOpen(false)}/></Suspense>}
    {attachematorOpen && <Suspense fallback={null}><Attachemator key={session.id} doc={doc} modelPath={session.path} textureAssets={session.assets} teamColor={teamColor} onCommit={commitAttachemator} onClose={() => setAttachematorOpen(false)}/></Suspense>}
    {mode === 'animation' && <Live store={clock}>{time => <PortraitToolbar model={model} active={activePortrait} cameraIndex={portraitCameraIndex} disabled={doc.readOnly || saving} allowControlModel={animationPanel === 'movement' && portraitSequenceIndices(model).includes(sequence)} controlModel={controlsWholeModel(selectedNodeIds)} controlGroups={controlGroups} controlModelGroup={controlModelGroup} onControlModel={() => selectControlModel()} onControlModelGroup={selectControlModel} onToggle={() => activePortrait ? setPortraitEnabled(false) : enablePortrait()} onCameraIndex={value => { setPortraitView('perspective'); setPortraitCameraIndex(value); }} frame={time} sequenceIndex={sequence} onSequence={selectSequence} onNew={newPortraitCamera} onMakePortrait={promotePortraitCamera} onEdit={editPortraitFields} onShot={composePortraitShot} onPause={holdForEdit} settings={portraitSettings} onSettings={patch => setPortraitSettings(value => ({...value,...patch}))} previewChanged={portraitPreviewChanged} lightingStatus={portraitLightingStatus} onCreatePortraitSequence={openPortraitSequenceSetup} onSetView={updatePortraitCamera} hasBackground={hasPortraitBackground} onBackground={placePortraitBackground} backgroundLook={portraitBackdropLook} teamColor={teamColor} onSnap={() => { setPortraitView('perspective'); setPortraitSnapRevision(value => value + 1); }}/>}</Live>}
    <main className={`classic-workspace${mode === 'vertices' && quadView ? ' quad-workspace' : ''}${mode === 'animation' ? ' animation-workspace' : ''}${mode === 'uv' ? ' uv-immersive' : ''}${mode === 'paint' ? ' paint-immersive' : ''}${mode === 'showcase' ? ' showcase-immersive' : ''}`} inert={saving || undefined}>
      {doc&&mode==='vertices'&&forgeToolsOpen&&<Suspense fallback={null}><ForgeVertexTools key={session.id} model={model} revision={doc.revision} selection={validSelection} selectable={selectable} activeGeoset={activeGeoset} readOnly={doc.readOnly||saving} onPreview={setForgePreview} onPick={setForgePicking} onSelection={setSelection} onWorkTool={setWorkTool} onClose={()=>setForgeToolsOpen(false)} onCommit={(label,result,revision)=>{
        if(doc.revision!==revision)return false;
        const changed=edit(`Forge ${label}`,['Geosets'],m=>{for(let i=0;i<result.Geosets.length;i++)if(result.Geosets[i]!==model.Geosets[i])m.Geosets[i]=result.Geosets[i];});
        if(changed!==false)setSelection(previous=>({...previous,...result.forgeSelection}));return changed;
      }} onAdd={settings=>{
        const { appendVertexForgeShape, buildForgePrimitive } = forgeEngine.get();
        const added=edit('Forge add '+settings.shape,['Geosets'],m=>appendVertexForgeShape(m,activeGeoset,validSelection[activeGeoset]||[],buildForgePrimitive(settings),selectionCount?centroid:[0,0,0]),{rethrow:true});
        if(added){setSelection(added.selection);setSelectable(previous=>new Set([...previous,activeGeoset]));setTool('translate');}return added;
      }}/></Suspense>}<section className="classic-view" ref={captureViewport}>
      <WarningToasts messages={warnings} onDismiss={id => setWarnings(previous => previous.filter(item => item.id !== id))} actionWarning={duplicateAnimations.length ? { id: session.id, message: 'Duplicate geoset animations', title: 'Some geosets have more than one animation record. The model works; click to choose which record to keep.', onAction: () => setDialog({ type: 'geosetRepair' }) } : null}/>
      <AppViewLabel {...{
        activeVertexPane, cameraPortraitActive, cleanAnimationPreview, frame, mode, portraitView, quadView, renderMode,
        setCleanViews, setPortraitView, setRenderMode, setView, toggleQuadView, view, views
      }} vertexAnimation={mode === 'vertices' ? {
        sequences: model.Sequences, index: vertexAnimationIndex, frame: vertexAnimationFrame, active: vertexPreviewSequence !== null,
        disabled: !commandEnabled('vertexAnimated'), onToggle: () => runCommand('vertexAnimated'), onChoose: changeVertexAnimation,
        onFrame: frame => changeVertexAnimation(vertexAnimationIndex, frame)
      } : null} boneInfluenceAvailable={boneInfluenceAvailable && !normalizer} renderMode={normalizer?.renderMode || viewRenderMode} setRenderMode={normalizer ? value => changeNormalizer({ renderMode: value }) : setChosenRenderMode}/>
      {(mode === 'showcase'||showcaseVisited) && <div style={{display:mode==='showcase'?'contents':'none'}}><Suspense fallback={<div className="classic-empty-view busy-delay">Loading Showcase…</div>}><ShowcaseWorkspace onHistoryState={showcaseHistoryChanged} active={mode==='showcase'} onLoadModel={loadShowcaseModel} model={showcaseSession?.doc.model||model} modelName={showcaseSession?.doc.name || doc?.name || ''} modelPath={showcaseSession?showcaseSession.path:session.path} revision={showcaseSession?.doc.revision??revision} textureAssets={showcaseSession?.assets||session.assets} preferences={preferences} teamColor={teamColor} sessionId={showcaseSession?.id||session.id} background={background} backgroundLibrary={backgroundLibrary} onBackground={selectBackground} onStatus={say}/></Suspense></div>}
      {normalizer && <NormalizerControls session={normalizer} plan={normalPlan.plan} error={normalPlan.error} onChange={changeNormalizer} onApply={applyNormalizer} onFixFacing={fixNormalizerFacing} onCancel={() => setNormalizer(null)}/>}
      {preferencesReady && mode === 'vertices' && <Viewport rotateEachPiece moveWorkplaneOnShift={!quadView} onCaptureReady={setViewportCaptureAPI} sketchDocument={session.id}
        vanilla={visUI}
        cameraHandoff={cameraHandoff} quadView={quadView} viewRequest={vertexViewRequest} onActivePaneChange={setActiveVertexPane} workplaneEnabled={workplaneEnabled}
        {...cameraProps}
        rotationNormals={dialog?.type==='normalRotate'} onInspectGeoset={inspectGeoset} onHoverGeoset={setViewHoveredGeoset}
        highlightSelection={!cleanView && preferences.highlightSelection && highlightAppearance.viaView} onViewChange={setView}
        onSensitivityChange={changeSensitivity} onPointerSensitivityChange={changePointerSensitivity} onCameraModeToggle={toggleMiddleCamera}
        suspended={!!dialog || (!!settingsTab && settingsTab !== 'visuals')} key={bitReplacement?.original.id || session.id}
        onSelectParts={forgePicking?.select} forgeGeometryPreview={!!forgePreview} editHandles={forgePreview?.editHandles} onStartPartDrag={forgePreview?.onStartPartDrag} onCancelPartDrag={forgePreview?.cancel}
        hoveredGeoset={aiFlash ?? highlightedFromSelection} aiFollow aiDocument={session.id} model={forgePreview?.model || normalizerModel || previewModel} revision={revision} selectedGeoset={activeGeoset}
        selectedVertices={forgePreview?.model?.forgeSelection?.[activeGeoset] || validSelection[activeGeoset] || []}
        visibleGeosets={displayedGeosets} selectableGeosets={selectable} selectionByGeoset={forgePreview ? {...validSelection,...forgePreview.model.forgeSelection} : validSelection}
        onSelectionChange={next => {if(forgePreview){forgePreview.cancel();return;}setSelectedNodeIds([]);setSelection(filterVertexSelection(next, selectable, model));}}
        normalizer={!!normalizer} normalChanges={normalizer?.showNormals ? normalChanges || {} : null}
        hiddenGeosets={hiddenGeosets} onSelectGeoset={setActiveGeoset}
        mode={normalizer ? normalizer.renderMode : cleanView ? 'textured' : viewRenderMode} overlays={normalizer ? { ...overlays, normals: normalizer.showNormals } : overlays} showVertices={showVertices}
        showSkeleton={overlays.bones || overlays.nodes || overlays.attachments || overlays.particles}
        showGrid={showGrid} showAxes={showAxes} shaded={normalizer ? true : shaded} view={view} cameraMode={cameraMode}
        workplane={workplane} transformMode={tool} onCut={editable && !forgePreview && !normalizer ? cutAt : undefined}
        zoomAnchor={zoomAnchor} choosingZoomAnchor={!normalizer && choosingZoomAnchor}
        onChooseZoomAnchor={next => { if (tool === 'scale' && validSelection[next.geosetIndex]?.includes(next.vertexIndex)) { setZoomAnchor({ ...next, kind: choosingZoomAnchor }); setChoosingZoomAnchor(false); say(choosingZoomAnchor === 'align' ? 'Align vertex selected.' : 'Anchor vertex selected.'); } }}
        rgbPreview={rgbShown} rgbPreviewSequenceIndex={rgbSequence} vertexPreviewSequence={forgePreview ? null : vertexPreviewSequence} vertexPreviewFrame={vertexAnimationFrame} sequenceIndex={-1} time={0} playing={false}
        teamColor={teamColor} textureAssets={session.assets} onTransform={transform} onTransformPreview={vertexDragCenter.set}>
          {bitReplacement && <div className="bit-replacement-actions" role="group" aria-label="Replace Part">
            <ReplacementRgb model={model} geosetIds={bitRgbGeosets} disabled={!!dialog || !!settingsTab || saving}
              onChange={(axis, value) => edit('Set Bit RGB', ['GeosetAnims'], current => setPartRgbChannel(current, bitRgbGeosets, axis, value))}/>
            <button disabled={!!dialog || !!settingsTab || saving} onClick={() => finishBitReplacement(false)}>Cancel</button>
            <button className="bit-replacement-commit" disabled={!!dialog || !!settingsTab || saving} onClick={() => finishBitReplacement(true)}>Commit</button>
          </div>}
      </Viewport>}
      {uvWindow && <UVWindow key={`uv:${session.id}`} state={uvWindow} onChange={setUVWindow} onClose={closeUVWindow}>{uvWorkspace}{dialog?.host === 'uv' && textureLibraryDialog}</UVWindow>}
      {preferencesReady && mode === 'paint' && <Suspense fallback={<div className="classic-empty-view busy-delay">{paintMessage('paint.loading')}</div>}><PaintBoundary key={session.id} onSave={()=>savePaintProject()} onExit={()=>selectMode('vertices')}><PaintWorkspace key={session.id} model={session.paintWorkingModel||model} originalModel={paintOriginalModel} revision={doc.revision+session.paintWorkingRevision} modelName={doc.name} modelPath={session.path} textureAssets={session.assets} project={session.paintProject} activeGeoset={activeGeoset} onGeosetChange={setActiveGeoset} onWorkingModelChange={value=>{session.paintWorkingModel=value;session.paintWorkingRevision++;refresh();}} onInteractionChange={active=>recovery.setInteracting(session,active)} onProjectChange={value=>{if(!session.paintProject&&value){session.paintOriginalModelBytes=doc.serialize(doc.format);session.paintWorkingModel ||= structuredClone(model);}if(!value){session.paintWorkingModel=null;session.paintWorkingRevision++;delete session.paintAppliedRevision;}session.paintProject=value;refresh();}} onEnsureTarget={ensurePaintTarget} onSaveProject={savePaintProject} onOpenProject={open} onExport={exportPaintProject} onApply={applyPaintToModel} onExit={()=>selectMode('vertices')} onStatus={say} preferences={preferences} cameraMemory={paintCamera} cameraProps={{...cameraProps,onWorkMode:()=>setCameraMode('work'),onSensitivityChange:changeSensitivity,onPointerSensitivityChange:changePointerSensitivity,onCameraModeToggle:toggleMiddleCamera}} view={view} cameraMode={cameraMode} teamColor={teamColor} readOnly={doc.readOnly||saving||model.Version!==800}/></PaintBoundary></Suspense>}

      {(mode === 'animation' || mode === 'bones') && <Suspense fallback={<div className="classic-empty-view busy-delay">Loading model preview…</div>}><GamePreview
        vanilla={visUI} editorDisplayMode={displayMode} sketchDocument={mode === 'animation' && animationPanel === 'movement' && !visUI ? session.id : null}
        onParticlePick={id=>{setMaterialVisibility(null);setSelectedNodeIds([id]);if(!visUI||mode!=='animation'||animationPanel!=='animations')openParticles(id);}} onOpenEmitter={visUI||cleanAnimationPreview?undefined:openParticles} particleSelectedId={selectedNodeIds[0]}
        cameraHandoff={cameraHandoff} attachSourceIds={mode === 'bones' ? attachSourceIds : []} onAttachTarget={finishAttach} onCancelAttach={() => setAttachSourceIds([])}
        previewMode={previewRenderModes.animation} presentation={cleanAnimationPreview?"preview":"editor"} rotationEditor={mode === 'bones' ? 'bones' : 'movement'} restPose={restPose} wiggleNodeIds={mode === 'bones' && boneWiggle ? selectedNodeIds : undefined} cleanAnimationPreview={cleanAnimationPreview}
        workplaneEnabled={workplaneEnabled} restrictions={restrictions}
        {...cameraProps}
        onInspectGeoset={inspectGeoset} onHoverGeoset={setViewHoveredGeoset} highlightSelection={!cleanView && preferences.highlightSelection && highlightAppearance.viaView}
        selectedGeoset={activeGeoset} selectionByGeoset={validSelection} visibleGeosets={displayedGeosets} selectableGeosets={selectable}
        onSelectionChange={next=>setSelection(filterVertexSelection(next,selectable,doc.model))} hiddenGeosets={hiddenGeosets} modelPath={session.path}
        mode={cleanView ? 'textured' : viewRenderMode} shaded={shaded} showGrid={cameraPortraitActive ? false : showGrid} showAxes={showAxes} workplane={workplane}
        onCaptureReady={setCaptureAPI} timelineInterval={[animationDomain.start,animationDomain.end]}
        overlays={cameraPortraitActive ? portraitOverlays : panelOverlays} loop={previewLoop} hoveredGeoset={aiFlash ?? highlightedFromSelection} aiFollow aiDocument={session.id}
        onSensitivityChange={changeSensitivity} onPointerSensitivityChange={changePointerSensitivity} onCameraModeToggle={toggleMiddleCamera}
        suspended={previewSuspended} key={session.id} model={previewModel} revision={doc.revision} lastEdit={doc.lastEdit}
        sequenceIndex={sequence} time={time} playbackSpeed={playbackSpeed} playing={playing} onTimeChange={playTick} playSeek={playSeek} onPlayingChange={setPlaying} onEditPause={holdForEdit}
        teamColor={teamColor} textureAssets={session.assets} view={cameraPortraitActive ? portraitView : view} cameraMode={cameraMode}
        poseConfig={rigWorkspace && !restPose && !activePortrait ? poseConfig : null} poseDocumentModel={model} onPoseSelect={selectPose} onPosePin={pinPose} onPoseCommit={commitPose} onPoseMenu={(id, x, y) => setContext({ pose: id, x, y })} onPoseReveal={revealPose}
        portraitMode={activePortrait} portraitSettings={portraitSettings} onPortraitPreviewChange={setPortraitPreviewChanged} onPortraitLightingStatus={setPortraitLightingStatus} controlModel={controlsWholeModel(selectedNodeIds)} portraitCameraIndex={portraitCameraIndex} portraitSnapRevision={portraitSnapRevision}
        motionPathIds={motionPathIds} liveMovementRevision={liveMovementRevision.current} playbackRange={inspectingMotion ? motion.focus : null} globalSeqId={globalSeqId}
        selectedNodeIds={selectedNodeIds} onSelectNodes={(ids, { record = true } = {})=>{if (!record) poseSelectionOnly.current = true; if(animationPanel==='animations')setMaterialVisibility(null);setSelectedNodeIds(ids);}}
        onPartBones={selectPartBones}
        onNodeTransform={doc.readOnly || saving || sharedMotionChannel || !rigWorkspace ? undefined : moveNodes}
        showNodes={showNodes} showParticles={overlays.particles} transformMode={rigWorkspace ? movementMode : 'select'} transformSpace={movementSpace} /></Suspense>}

      {panelHidden && mode !== 'uv' && mode !== 'paint' && mode !== 'showcase' && <button type="button" className="panel-show-tab" data-hotkey="editingPanel" data-hotkey-label="Show panel" aria-label="Show panel" title="Show the editing panel." onClick={() => setPanelHidden(false)}><ChevronsLeft size={14} aria-hidden="true"/></button>}
    </section>{mode !== 'uv' && mode !== 'paint' && mode !== 'showcase' && <aside className={'classic-sidebar' + (panelHidden ? ' panel-hidden' : '')} ref={captureToolbox}>
      <SidebarResizer/>
      {cameraRotating && !activePortrait && !sequenceShown && cameraPanel}
      {!rigWorkspace && mode !== 'animation' && !cameraRotating && <Live store={vertexDragCenter}>{dragged => <VertexTools {...{
        cameraRotating, centroid: dragged || centroid, commandEnabled, editable, lockedVertexPlane, quadView,
        meshAction, mode, model, preferences, selectedFaces, selectionCount, selectMode,
        setContext, setDialog, setWorkplane, setWorkplaneEnabled, setWorkTool, tool, totalFaces, totalVertices, transform,
        uvAction, validSelection, workplane, workplaneEnabled
      }}/>}</Live>}
      <Live store={clock}>{time => <RigSidebar {...{
        activePortrait, animationPanel, attachSourceIds, cameraPanel: cameraRotating && !activePortrait ? cameraPanel : null, beginAttach, bindSelectedVertices, boneCreateOpen, boneWiggle, setBoneWiggle,
        cameraGesture, controlsWholeModel, createBoneOrAttachment, deleteSelectedNode, detachSelectedNode, openAttachemator, openBoneNamer,
        doc, edit, geosetPicker, globalSeqId, materialVisibility, mode, model, movementControllerProps,
        parentedRigNodes, renameSelectedNode, saving, selectable, selectedBone, selectedNodeIds, selectedRigNodes,
        selectionCount, selectTimeline, sequence, session, setBoneCreateOpen, setMaterialVisibility, setPlaying,
        setSelectedBoneBillboarded, setSelectedNodeIds, setTime, singleRigNode, time, visUI
      }}/>}</Live>
      {mode === 'vertices' && !cameraRotating && <div className="classic-geoset-operations"><div className="classic-geoset-split"><button disabled={!editable || !selectionCount} title="Splits the selected geometry into one geoset per separate piece." onClick={() => separateSelectedGeosets(false)}>Seperate by Loose parts</button><button disabled={!editable || !selectionCount} title="Nuclear: splits the selected geometry wherever triangles do not share vertices, even inside one piece." onClick={() => separateSelectedGeosets(true)}>Nuclear</button></div><button disabled={!editable || !selectable.size} onClick={deleteSelectedGeosetFreeVertices}>Delete free vertices</button><button disabled={!editable || !selectionCount} title="Quick cleaner: selected vertices on exactly the same spot become one when they use the same material, even across geosets (those geosets merge). The first vertex keeps its UVs, normal and bones. For the careful version use OptimizeXL." onClick={nuclearWeld}>Nuclear Weld</button><button disabled={!editable || !!normalizer} title="Recalculate normals from the faces, like Model Studio. The vertex count never changes. With vertices selected, only those change." onClick={beginNormalizer}>NormalsXL</button><button disabled={!editable || !selectionCount} onClick={mergeSelectedGeosets}>Merge Geosets</button></div>}
      {(mode === 'vertices' || mode === 'bones') && grabThroughToggle}
      {(mode !== 'animation' || animationPanel === 'movement' || cameraGesture) && geosetPicker}
      {rigWorkspace && boundBoneIds.length > 0 && bindingPanel}
      {!panelHidden && <button type="button" className="panel-hide-button" data-hotkey="editingPanel" data-hotkey-label="Hide panel" aria-label="Hide panel" title="Hide the editing panel to see more of the model." onClick={() => setPanelHidden(true)}><ChevronsRight size={14} aria-hidden="true"/></button>}
    </aside>}</main>
    {mode==='animation' && timeline}
    <div className="classic-status"><ModelTabs sessions={sessions} session={bitReplacement?.original ?? activeSession} activateSession={activateSession} sessionDirty={sessionDirty} requestCloseSession={requestCloseSession}/>{saving && <span className="saving-indicator busy-delay" role="status">Saving…</span>}{toolbarHidden && <ToolbarHiddenStatus {...{adjustingInput, animationPanel, commands, doc, mode, model, preferences, saving}}/>}</div>
    <Live store={clock}>{time => <AppDialogs {...{
      visUI, activeGeoset, anchor, changeGameDataSource, changeOverlay, changePreferences, chooseSets,
      clearGameData, clearRecent, completePortraitSetup, context, convertToSD, dialog, doc, edit, editable,
      createBody, forgeItem, gameData, gameDataPath, gameDataSources, geosetTab, grabThrough, historyMB, historySteps,
      importPart, stageBitReplacement, finishBitReplacement, latest, leaveGeosetVisible, hideGeoset, hidePose, hiddenByUser, meshAction, mode, model, normalAngle, notice,
      openLibrary, openOptimizeXL, openParticles, openRecent, paste, preferences, quadView, recentFiles, recoveries, refresh,
      removeSession, resolveGeosetMerge, restoreRecovery, save, saveDataChoice, saveSessionWork, saving, say,
      selectAnimationPanel, selectManagerTextureFiles, selectMode, selectSequence, selectable, selectedNodeIds,
      sequence, session, setActiveGeoset, setAnchor, setDialog, setHistoryMB, setHistorySteps,
      setMaterialVisibility, setMissingPortraitCamera, setNormalAngle, setNotice, setPlaying, setSaveDataChoice,
      setSelectable, setSelectedNodeIds, setSelection, setSettingsTab, setTime, setUvSet, setView,
      settings, settingsTab, tabVisibleGeosets, teamColor, textureLibraryDialog, time, tool, undo, updates,
      validSelection, view, visibleOnly, workplane, workplaneEnabled
    }}/>}</Live>
    {dialog?.type === 'geosetRepair' && duplicateAnimations.length > 0 && <GeosetAnimationRepair key={session.id} Frame={Dialog} model={model} groups={duplicateAnimations} busy={saving}
      unavailable={doc.readOnly ? 'This model is read-only; the fix is disabled to preserve unsupported data.' : ''} onRepair={repairDuplicateAnimations} onClose={() => setDialog(null)}/>}
    <PressedKeys enabled={preferences.showPressedKeys}/>
    <Learn settings={preferences.learn}/>
    <AiOffscreenRender onReady={setAiOffscreen} preferences={preferences} teamColor={teamColor}/>
  </div>{launcherQuery !== null && <CommandLauncher initialQuery={launcherQuery} extras={launcherExtraRows({ toolbarMode: preferences.toolbarMode, visUI, language: preferences.language, antialias: preferences.graphics.antialias, showHotkeys: preferences.showHotkeys, teamColor, modelVersion: model.Version, displayMode, checks: menuChecks, translate })} isEnabled={commandEnabled} onRun={id => runLatest.current(id)} onClose={() => setLauncherQuery(null)}/>}</HotkeysProvider><ShiftLockBadge/></PlaybackHoldContext.Provider></PreferencesContext.Provider>;
}
