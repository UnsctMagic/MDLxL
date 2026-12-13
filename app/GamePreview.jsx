import { solveViewMove, moveOffset, clearMoveLock } from '../src/shift-lock.js';
import { usePreferencesContext } from './PreferencesContext.jsx';
import { createNativeModelSmoothing } from './model-smoothing.js';
import { collisionStageSnapshot } from './collision-stage.js';
import { loadPortraitLights, portraitLightFromRig } from './portrait-lighting.js';
import { particlePreviewBounds, particleTravelDistance, installParticleNativeCompatibility, particleSurfaceAnchor, ParticleAuthoringPreview, updateParticlePreview, particleStageSnapshot, rememberParticlePicture, pickPreviewParticles, seededParticleRandom, withParticleRandom, replayParticlePreview, createEmitterScrub, forgetParticleSweep } from './particle-preview-adapter.js';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createEditorCameras, applyCameraButtons, editorCameraAngles, setEditorCameraAngles, zoomEditorCamera } from './editor-camera-controls.js';
import { viewportCursor, showcaseCursor } from './viewport-cursors.js';
import { createPreviewSceneGL } from './preview-scene-gl.js';
import { projectPreviewGeosets, pickPreviewGeoset, selectPreviewUVCoordinates, selectPreviewVertices } from './preview-selection.js';
import { cameraLeftLight, improveNativeTexture, captureDimensions, nativeTeamColor, DEFAULT_TEAM_COLOR, viewportPixelRatio } from './viewport-quality.js';
import { boneHighlightColors, createRigMarkersGL } from './rig-markers-gl.js';
import { boneInfluenceMap, boneVertexHighlights } from '../src/bone-tools.js';
import { billboardCameraCorrection } from './preview-pose.js';
import { drawModelCameraOverlay } from './model-camera-overlay.js';
import { drawCollisionShapes } from './optimizexl-overlays.js';
import { ModelRenderer } from 'war3-model';
import { guardRendererDestroy, previewTextureLayers } from './war3-model-patches.js';
import { advanceShowcaseModel } from './showcase-playback.js';
import { showcaseOrbitRadius, setShowcaseOrbitCamera, showcaseFraming } from './showcase-orbit.js';
import { cropPixels, containRect, recordingDimensions } from './showcase-crop.js';
import { textureFromAsset } from './Viewport.jsx';
import { drawGeosetHighlight } from './geoset-highlight.js';
import { needsFit } from './ai-watch.js';
import { createReplayStage } from './ai-replay-stage.js';
import { prepareOverlayCanvas } from './overlay-canvas.js';
import { motionPathInputs, motionPathMarker, motionPaths, sameInputs } from '../src/motion-path.js';
import { allNodes, NODE_COLLECTION_KEYS, localSequenceAtFrame, sampleGeosetAnimation, sampleNodeMatrices, sampleTrack, skinGeoset, skinGeosetNormals } from '../src/animation.js';
import { isolateGlobalSequence } from '../src/global-sequence-preview.js';
import { motionPose } from '../src/motion-inspector.js';
import { applyMovementPose, applyMovementTransform, movementRestricted, prepareMovementPose } from '../src/movement.js';
import { applyPortraitModelTransform } from '../src/portrait-model-control.js';
import { movementBoneVertexCenter } from '../src/movement-selection.js';
import { dragKeys, isModifierKey, modifierHeld, selectionKeys } from '../src/modifier-bindings.js';
import { holdGestureKey } from './gesture-keys.js';
import { boneDisplayOptions } from './bone-display.js';
import { beginGizmoRotation, gizmoMoveTranslation, drawGizmoRotationFeedback, rotationDisplayHandles, drawAttachGuide, drawBoneConnectors, drawMovementGizmo, drawPivotCrosses, drawMovementOverlay, movementAxisHandles, workplaneRotateHandles, movementDragAmount, movementRotationSpace, movementRotationAmount, movementViewRotationHandle, movementFreeScaleValues, movementNodeSelection, movementPinPosition, movementWorkplaneHandle, pickMovementHandle, pickMovementNode, projectMovementNodes } from './movement-overlay.js';
import { getLanguage, translate } from '../src/localization.js';
import { drawPoseOverlay, pickPoseHandle, poseHandleKey, poseHandleTarget, posePinPath, poseSymbolName, poseSkeletonHighlights, projectPoseHandles, projectPoseSkeleton } from './pose-overlay.js';
import { isPoseMaskSet, poseSymbolLayers } from '../src/pose-symbol-sets.js';
import { poseMaskUrl } from './pose-masks.js';
import { poseNodeControl, poseNodeConstraints, posePreviewModel, poseTrackScope, samplePoseChain, solvePoseNode, solvePoseLimb, turnPoseEndpoint, poseChainIds } from '../src/pose-ik.js';
import { applyRestPoseMatrices, applyUVRestAppearance, isUVOnlyPreviewChange, portraitBlankDragRotatesCamera } from './game-preview-data.js';
import { applyWiggleMatrices } from '../src/bone-wiggle.js';
import { installWarcraftPreviewAdapter, resetPreviewEffects, previewGeosetTint } from './warcraft-preview-adapter.js';
import { composePreviewCapture, composeViewportLayers, drawPreviewBackground, previewPlaybackStep } from './game-preview-capture.js';
import { rotationBehavior } from '../src/rotation-drag.js';
import { downstreamBoneIds } from '../src/node-hierarchy.js';
import { createGLPreviewBackground } from './game-preview-background-gl.js';
import { createAnimatedPreviewBackground } from './animated-preview-background.js';
import { createVideoPreviewBackground } from './video-preview-background.js';
import { drawPreviewGeometryOverlay, drawPresentationOverlay, previewOverlayOptions, visibleMovementPoints } from './preview-overlays.js';
import { installNodeEffectControls } from './node-effect-controls.js';
import { movementKindEditable, objectSwitches } from '../src/object-display.js';
import { createEventSoundPreview } from './event-sound-preview.js';
import { previewBillboarding, previewPresentationProps, previewOverlaySettings } from './preview-presentation.js';
import { watchContextLoss, bindScrollSensitivity, createFrameCoalescer, createRenderScheduler, graphicsOptions, pointerSensitivityValue, scrollSensitivityCallbacks, SensitivityIndicator } from './viewport-performance.js';

import { createEventPreview } from './event-preview-runtime.js';
import { createPreviewSketch, SKETCH_CURSORS } from './preview-sketch.js';
import { snapshotPreviewCamera, restorePreviewCamera, applyViewPreset, applyModelCamera, gridDepthExtent, gridFrameRadius, orthographicHalfHeight, perspectiveFitDistance, updateDepthClipping, modelClipRadius, screenPlaneTranslation } from './viewport-math.js';
import { shiftDragLatch } from './classic-gestures.js';
import { visualOptions, viewportAppearanceOptions, gridOptions, cameraBindings, layoutKey } from '../src/preferences.js';
import { scalePlaybackDelta } from '../src/playback-speed.js';
import { HUMAN_FRAME_CROP, HUMAN_FRAME_SIZE, HUMAN_TILE_LAYOUT, PORTRAIT_ASPECT, PORTRAIT_RECT, applyEvaluatedModelCamera, editorCameraSnapshot, evaluateModelCamera, portraitCaptureLayout, portraitCompositionRect } from './portrait-view.js';
import './portrait-view.css';
import ShowcaseLayers from './ShowcaseLayers.jsx';
import { exposePreviewForTests } from './test-hook.js';

import { gamePathKey as pathKey } from '../src/game-path.js';
import { addClayPreviewMaterials } from '../src/forge-clay.js';
let humanFramePromise;
// An edit in the preview pauses playback; with onEditPause (the main window) it resumes once the edit ends.
const editPause = props => props.onEditPause ? props.onEditPause() : props.onPlayingChange?.(false);
const portraitComposition = props => !!props.portraitMode && !props.showcase && !!props.portraitSettings?.composition;
const portraitHasFrame = props => props.portraitMode && props.showcasePortraitFrame !== false;
// Animation keys the renderer samples every frame: an object's movement/visibility track or a geoset's fade/colour.
// Edits that change only these update the built preview in place.
const LIVE_TRACKS = Object.freeze({ GeosetAnims: new Set(['Alpha', 'Color']), ...Object.fromEntries(NODE_COLLECTION_KEYS.filter(key => key !== 'Nodes').map(key => [key, new Set(['Translation', 'Rotation', 'Scaling', 'Visibility'])])) });
const liveTrackPath = path => path.length >= 3 && /^\d+$/.test(path[1]) && !!LIVE_TRACKS[path[0]]?.has(path[2]);

function textureCanvas(texture) {
  const image = texture?.image, canvas = document.createElement('canvas');
  if (!image?.width || !image?.height) throw Error('A Human console tile could not be decoded.');
  canvas.width = image.width; canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (image.data) context.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  else context.drawImage(image, 0, 0);
  return canvas;
}

async function loadHumanFrame() {
  if (!window.desktop?.loadHumanPortraitFrame) throw Error('Human UI frame unavailable. Use the complete packaged desktop app, including its resources folder.');
  const records = await window.desktop.loadHumanPortraitFrame();
  const tiles = new Map();
  for (const layout of HUMAN_TILE_LAYOUT) {
    const asset = records.find(record => pathKey(record.name).endsWith(layout.name));
    if (!asset) throw Error(`Human UI frame unavailable. Missing ${layout.name}.`);
    const texture = await textureFromAsset(asset);
    try { tiles.set(layout.name, textureCanvas(texture)); } finally { texture.dispose(); }
  }
  const consoleCanvas = document.createElement('canvas'); consoleCanvas.width = 1024; consoleCanvas.height = 352;
  const context = consoleCanvas.getContext('2d');
  for (const row of HUMAN_TILE_LAYOUT) context.drawImage(tiles.get(row.name), row.sx, row.sy, row.sw, row.sh, row.dx, row.dy, row.dw, row.dh);
  const frame = document.createElement('canvas'); frame.width = HUMAN_FRAME_SIZE; frame.height = HUMAN_FRAME_SIZE;
  frame.getContext('2d').drawImage(consoleCanvas, HUMAN_FRAME_CROP.x, HUMAN_FRAME_CROP.y, HUMAN_FRAME_CROP.width, HUMAN_FRAME_CROP.height, 0, 0, HUMAN_FRAME_SIZE, HUMAN_FRAME_SIZE);
  return { canvas: frame, url: frame.toDataURL('image/png') };
}

function composePortraitCapture(modelCanvas, frameCanvas, composition = false) {
  if (composition) {
    const crop = portraitCompositionRect(modelCanvas.width, modelCanvas.height), cropped = document.createElement('canvas');
    cropped.width = Math.round(crop.width); cropped.height = Math.round(crop.height);
    cropped.getContext('2d').drawImage(modelCanvas, crop.x, crop.y, crop.width, crop.height, 0, 0, cropped.width, cropped.height);
    modelCanvas = cropped;
  }
  const layout = portraitCaptureLayout(modelCanvas.width, modelCanvas.height), snapshot = document.createElement('canvas');
  snapshot.width = snapshot.height = layout.size;
  const context = snapshot.getContext('2d'); context.fillStyle = '#000000'; context.fillRect(0, 0, layout.size, layout.size);
  context.drawImage(modelCanvas, layout.model.x, layout.model.y, layout.model.width, layout.model.height);
  if (frameCanvas) context.drawImage(frameCanvas, 0, 0, layout.size, layout.size);
  return snapshot;
}

function releasePreviewGraphics(native, gl, canvas) {
  // war3-model 4.0.1 destroys HD environment shaders even for SD models,
  // where those shader objects were never created. Guard only missing shaders
  // so the rest of its normal resource cleanup can still run to completion.
  guardRendererDestroy(native);
  try { native?.destroy(); }
  catch (cause) { console.warn('Warcraft preview cleanup failed; releasing its graphics context.', cause); }
  finally {
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    finally { canvas.remove(); }
  }
}

/** Upstream Warcraft renderer runs on its own GL canvas; editing is separate. */
export default function GamePreview(inputProps) {
  const { preferences } = usePreferencesContext();
  const presentationProps = previewPresentationProps({ ...inputProps, preferences: inputProps.preferences === undefined ? preferences : inputProps.preferences });
  // Portrait keeps the v4 camera/frame path and normal Movement editing props.
  const props = presentationProps;
  if (props.showcase) props.portraitMode = !!props.showcasePortraitMode;
  const { model, revision = 0, sequenceIndex = -1, textureAssets, view = 'perspective' } = props;
  const root = useRef(null), host = useRef(null), stage = useRef(null), layerAPI = useRef(null), runtime = useRef(null), latest = useRef(props); latest.current = props;
  const [error, setError] = useState(''), [warnings, setWarnings] = useState([]), [eventWarnings, setEventWarnings] = useState([]), [adjustingSensitivity, setAdjustingSensitivity] = useState(null), [gestureLabel, setGestureLabel] = useState('');
  const [backgroundError, setBackgroundError] = useState('');
  const [selectionBox, setSelectionBox] = useState(null);
  const [portraitArea, setPortraitArea] = useState({width:256,height:256});
  const [portraitSize, setPortraitSize] = useState(256), [portraitFrameVersion, setPortraitFrameVersion] = useState(0);
  const portraitLight = useRef(null);
  const portraitFrame = useRef({ status: 'idle', canvas: null, url: '', error: '', promise: Promise.resolve() });
  const backgroundState = useRef({ url: null, status: 'ready', image: null, promise: Promise.resolve() });
  const layerComposite = useRef(null);
  const cameraMemory = useRef(null), glidedKey = useRef(undefined), framedKey = useRef(undefined);
  const rendererSource = useRef({ input: null, build: null, revision: null });
  // Collision-only proposals share all rendered resources with their accepted model.
  const previewModel = props.collisionPreviewModel || model;
  if (rendererSource.current.input !== previewModel) {
    // UV Wrapper fingerprints material and texture contents. A temporary
    // texture can create new arrays on every UV edit without changing either.
    const stableResourceRevision = typeof revision === 'string' && props.uvRevision !== undefined && rendererSource.current.revision === revision;
    if (!isUVOnlyPreviewChange(rendererSource.current.input, previewModel, stableResourceRevision)) rendererSource.current.build = previewModel;
    rendererSource.current.input = previewModel;
    rendererSource.current.revision = revision;
  }
  const rendererModel = rendererSource.current.build;
  const uvRestPose = props.previewEligibleByGeoset !== undefined;
  const rendererRevisionState = useRef({ seen: revision, stable: revision, tracks: null });
  if (rendererRevisionState.current.seen !== revision) {
    const previous = rendererRevisionState.current.seen, edit = props.lastEdit, built = runtime.current;
    rendererRevisionState.current.seen = revision;
    // The very next revision changed only skeleton animation keys (key edits, their undo/redo) or nothing
    // (a save): the renderer samples keys every frame, so the built preview takes the new keys in place.
    const inPlace = edit?.revision === revision && Number.isInteger(previous) && revision === previous + 1 && built?.particleSourceModel === rendererModel && !built.globalPreview && !built.particleAuthor && !uvRestPose && edit.paths.every(liveTrackPath);
    // A completed viewport bone drag already changed the owned renderer model.
    // Do not destroy/recreate WebGL (black flash) just to install the same keys.
    if (props.liveMovementRevision === revision) {}
    else if (inPlace) { if (edit.paths.length) rendererRevisionState.current.tracks = [...(rendererRevisionState.current.tracks || []), ...edit.paths]; }
    else rendererRevisionState.current.stable = revision;
  }
  const rendererRevision = rendererRevisionState.current.stable;
  const graphics = { ...graphicsOptions(props.preferences), ...(props.portraitMode ? { lighting: true, textures: true } : {}) };
  const viewportBackground = viewportAppearanceOptions(props.preferences).background;
  const appearanceBackgroundUrl = props.backgroundUrl || (viewportBackground.type === 'image' ? viewportBackground.imageData : '');
  const appearanceBackgroundType = props.backgroundUrl ? props.backgroundType : appearanceBackgroundUrl ? appearanceBackgroundUrl.slice(5, appearanceBackgroundUrl.indexOf(';')) : '';
  const globalPreviewId = !props.restPose && Number.isInteger(props.globalSeqId) && model?.GlobalSequences?.[props.globalSeqId] > 0 ? props.globalSeqId : null;
  // Equal comparison panes can occupy half a CSS pixel. Align the complete
  // render surface (including hover/collision overlays) to physical pixels.
  useLayoutEffect(() => {
    if (!props.pixelAligned || !root.current || props.portraitMode) return;
    const element=root.current, stage=element.querySelector('.game-preview-stage'), owner=element.ownerDocument.defaultView;
    const align=()=>{
      const r=element.getBoundingClientRect(), dpr=owner.devicePixelRatio||1;
      Object.assign(stage.style,{left:`${Math.ceil(r.x*dpr-1e-6)/dpr-r.x}px`,top:`${Math.ceil(r.y*dpr-1e-6)/dpr-r.y}px`,right:'auto',bottom:'auto',width:`${Math.max(1,Math.floor(r.width*dpr)-1)/dpr}px`,height:`${Math.max(1,Math.floor(r.height*dpr)-1)/dpr}px`});
    };
    const observer=new owner.ResizeObserver(align);observer.observe(element);owner.addEventListener('resize',align);align();
    return()=>{
      observer.disconnect();owner.removeEventListener('resize',align);
      for(const key of ['left','top','right','bottom'])stage.style[key]='';
      // React has already assigned the new portrait dimensions at cleanup.
      // Keep them even when the same portrait size needs no state update.
      if(!latest.current.portraitMode)for(const key of ['width','height'])stage.style[key]='';
    };
  },[props.pixelAligned,props.portraitMode]);
  const timelineStart = sequenceIndex < 0 ? globalPreviewId !== null ? 0 : Number(props.timelineInterval?.[0]) : NaN;
  const timelineEnd = sequenceIndex < 0 ? globalPreviewId !== null ? model.GlobalSequences[globalPreviewId] : Number(props.timelineInterval?.[1]) : NaN;

  // Experimental, opt-in DNC portrait rig. The default is the verified MiscData light.
  const portraitDnc = !!props.portraitMode && props.portraitSettings?.lighting !== false && !!props.portraitSettings?.dncLights;
  useEffect(() => {
    let active = true;
    portraitLight.current = null; runtime.current?.scheduler.invalidate();
    if (!portraitDnc) { latest.current.onPortraitLightingStatus?.(''); return; }
    latest.current.onPortraitLightingStatus?.('Loading game portrait lights…');
    loadPortraitLights(window.desktop,props.modelPath).then(lights => {
      if (!active) return;
      portraitLight.current = portraitLightFromRig(lights);
      latest.current.onPortraitLightingStatus?.(portraitLight.current ? 'Game portrait lights loaded.' : 'The game portrait lights have no usable direction. Standard portrait light is active.');
      runtime.current?.scheduler.invalidate();
    }).catch(error => { if (active) latest.current.onPortraitLightingStatus?.(error.message); });
    return () => { active = false; };
  },[portraitDnc,props.modelPath]);

  useEffect(() => {
    if (!portraitHasFrame(props) || !root.current) return;
    const PreviewResizeObserver = root.current.ownerDocument.defaultView?.ResizeObserver || ResizeObserver;
    const resize = () => {
      const width = root.current?.clientWidth || 1, height = root.current?.clientHeight || 1;
      setPortraitSize(Math.max(1, Math.floor(Math.min(width - 16, height - 16)))); setPortraitArea({width,height});
    };
    const observer = new PreviewResizeObserver(resize); observer.observe(root.current); resize(); return () => observer.disconnect();
  }, [props.portraitMode, props.showcasePortraitFrame]);

  useEffect(() => {
    if (!(portraitHasFrame(props) || props.preparePortraitFrame) || portraitFrame.current.status !== 'idle') return;
    const entry = portraitFrame.current = { status: 'loading', canvas: null, url: '', error: '', promise: null };
    humanFramePromise ||= loadHumanFrame().catch(error => { humanFramePromise = null; throw error; });
    entry.promise = humanFramePromise.then(result => { if (portraitFrame.current !== entry) return; Object.assign(entry, result, { status: 'ready' }); setPortraitFrameVersion(value => value + 1); })
      .catch(error => { if (portraitFrame.current !== entry) return; entry.status = 'failed'; entry.error = error.message; setPortraitFrameVersion(value => value + 1); });
  }, [props.portraitMode, props.showcasePortraitFrame, props.preparePortraitFrame]);

  useEffect(() => {
    setBackgroundError('');
    const url = appearanceBackgroundUrl;
    if (!url) {
      backgroundState.current = { url: null, status: 'ready', image: null, promise: Promise.resolve() };
      runtime.current?.drawBackground(); runtime.current?.scheduler.invalidate(); return;
    }
    let resolve, reject, active = true;
    const entry = { url, status: 'loading', image: null, promise: new Promise((yes, no) => { resolve = yes; reject = no; }) };
    entry.promise.catch(() => {}); backgroundState.current = entry;
    if (appearanceBackgroundType?.startsWith('video/')) {
      const animation = createVideoPreviewBackground(url, {
        getTrim: () => latest.current.backgroundTrim,
        onMetadata: duration => latest.current.onBackgroundMetadata?.(duration),
        onFrame: image => { if (!active) return; entry.status = 'ready'; entry.image = image; resolve(); runtime.current?.drawBackground(); runtime.current?.scheduler.invalidate(); },
        onError: cause => { if (!active) return; entry.status = 'failed'; entry.error = cause; setBackgroundError(cause.message); reject(cause); },
      });
      entry.animation = animation;
      return () => { active = false; animation.dispose(); resolve(); };
    }
    if (appearanceBackgroundType === 'image/gif' || /\.gif(?:[?#]|$)/i.test(url)) {
      const animation = createAnimatedPreviewBackground(url, {
        onFrame: image => { if (!active) return; entry.status = 'ready'; entry.image = image; resolve(); runtime.current?.drawBackground(); runtime.current?.scheduler.invalidate(); },
        onError: cause => { if (!active) return; entry.status = 'failed'; entry.error = cause; setBackgroundError(cause.message); reject(cause); },
      });
      entry.animation = animation;
      runtime.current?.drawBackground();
      return () => { active = false; animation.dispose(); resolve(); };
    }
    const picture = new Image();
    if (/^https?:/i.test(url) && new URL(url, window.location.href).origin !== window.location.origin) picture.crossOrigin = 'anonymous';
    picture.onload = () => { if (!active) return; entry.status = 'ready'; entry.image = picture; resolve(); runtime.current?.drawBackground(); runtime.current?.scheduler.invalidate(); };
    picture.onerror = () => { if (!active) return; entry.status = 'failed'; entry.error = new Error('The selected preview background could not be loaded.'); setBackgroundError(entry.error.message); reject(entry.error); runtime.current?.drawBackground(); };
    picture.src = url; runtime.current?.drawBackground();
    return () => { active = false; picture.onload = null; picture.onerror = null; resolve(); };
  }, [appearanceBackgroundUrl, appearanceBackgroundType]);
  useEffect(() => { backgroundState.current.animation?.setRange?.(); }, [props.backgroundTrim?.start, props.backgroundTrim?.end]);

  useEffect(() => {
    if (!model || !host.current) return;
    // The render loop can run once more after React clears the host ref and
    // before cleanup marks this preview disposed; keep the element it began with.
    const hostElement = host.current;
    const ownerDocument = hostElement.ownerDocument, ownerWindow = ownerDocument.defaultView || window, detachedPreview = ownerDocument !== document;
    const requestPreviewFrame = detachedPreview
      ? callback => ownerWindow.setTimeout(() => callback(ownerWindow.performance.now()), 16)
      : ownerWindow.requestAnimationFrame.bind(ownerWindow);
    const cancelPreviewFrame = detachedPreview ? ownerWindow.clearTimeout.bind(ownerWindow) : ownerWindow.cancelAnimationFrame.bind(ownerWindow);
    const backgroundCanvas = ownerDocument.createElement('canvas'); backgroundCanvas.dataset.previewBackground = ''; backgroundCanvas.style.cssText = 'position:absolute;z-index:0;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(backgroundCanvas);
    const canvas = ownerDocument.createElement('canvas'); canvas.dataset.cleanModelCanvas = ''; canvas.style.cssText = 'position:relative;z-index:1;width:100%;height:100%;display:block;touch-action:none;outline:none'; canvas.tabIndex = 0;
    hostElement.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!gl) { setError('This preview needs WebGL 2. The geometry editor remains available.'); canvas.remove(); backgroundCanvas.remove(); return; }
    let posePing = null, poseRight = null, revealStrip = null, revealSignature = '', revealLayout = '', pinButton, pinPlacement = null, pinOffset = null, native, showcaseTravelRate = 1, disposed = false, observer, scheduler, hoverCanvas, connectorCanvas, nodeCanvas, pathCanvas, motionPathCache = null, geometryCanvas, cameraCanvas, nodePoints = [], projectedNodePoints = [], nodeHandles = [], poseHandles = [], poseHoverTarget = null, nodeGesture = null, selectionGesture = null, posedGeosets = [], posedGeosetsLater = null, posedGeometryCache = null, rotating = false, portraitBackup = null, cameraGestureStart = null, attachPointer = null;
    const currentPosedGeosets = () => { if (posedGeosetsLater) { const later = posedGeosetsLater; posedGeosetsLater = null; later(); } return posedGeosets || []; };
    const cursorSampler=latest.current.showcase?ownerDocument.createElement('canvas'):null;
    const cursorContext=cursorSampler?.getContext('2d',{willReadFrequently:true});
    let cursorPixels=null,cursorPoint={x:.5,y:.5};
    // A plain-color background is drawn by the clear itself, which saves a
    // full-screen pass per frame on PCs that render without a graphics card.
    let solidBackground=null;
    const portraitFraming=new THREE.Vector2();
    const colorLuminance=color=>{const c=new THREE.Color(color);return c.r*.2126+c.g*.7152+c.b*.0722;};
    const cursorFor = (p, active = rotating) => {
      const sketching = !active && (p.cameraMode ?? 'work') === 'work' && previewSketch.toolFor(p);
      if (sketching) return SKETCH_CURSORS[sketching];
      if(!p.showcase)return p.previewSelectionMode&&!active?'default':viewportCursor(p.cameraMode,p.transformMode,active);
      let light=colorLuminance(p.portraitMode?'#000000':viewportAppearanceOptions(p.preferences).background.color);
      if(cursorPixels&&!p.portraitMode){
        const x=Math.max(0,Math.min(cursorSampler.width-1,Math.floor(cursorPoint.x*cursorSampler.width))),y=Math.max(0,Math.min(cursorSampler.height-1,Math.floor(cursorPoint.y*cursorSampler.height))),i=(y*cursorSampler.width+x)*4;
        light=[.2126,.7152,.0722].reduce((sum,weight,index)=>sum+weight*(cursorPixels[i+index]/255)**2.2,0);
      }
      const crop=p.showcaseCrop;
      if(crop&&(cursorPoint.x<crop.x||cursorPoint.x>crop.x+crop.width||cursorPoint.y<crop.y||cursorPoint.y>crop.y+crop.height))light*=.19;
      return showcaseCursor(active,light<.36);
    };
    const rememberShowcasePointer=event=>{
      if(!latest.current.showcase)return;
      const rect=canvas.getBoundingClientRect();cursorPoint={x:(event.clientX-rect.left)/Math.max(1,rect.width),y:(event.clientY-rect.top)/Math.max(1,rect.height)};
    };
    const endShowcaseCursor=()=>{
      if(!latest.current.showcase)return;
      rotating=false;latest.current.onCameraGestureChange?.(false);canvas.style.cursor=cursorFor(latest.current);
    };
    const invalidate = () => scheduler?.invalidate();
    // AI console notes in Movement (Arrow, Hold, Hit, Pen, Marker).
    const previewSketch = createPreviewSketch({ host: hostElement, ownerDocument: hostElement.ownerDocument, invalidate });
    // The click that ends a note never also picks an emitter or a part.
    let sketchClicks = 0;
    const swallowSketchClick = event => {
      if (event.type === 'dblclick' ? !previewSketch.toolFor(latest.current) : !sketchClicks) return;
      if (event.type === 'click') sketchClicks = 0;
      event.stopImmediatePropagation(); event.preventDefault();
    };
    canvas.addEventListener('click', swallowSketchClick, true); canvas.addEventListener('dblclick', swallowSketchClick, true);
    const ownedModel = structuredClone(rendererModel);
    for (const material of ownedModel.Materials) material.Layers = previewTextureLayers(material.Layers);
    if (uvRestPose) applyUVRestAppearance(ownedModel);
    // New Forge items have no material yet; the private clone shows them as clay.
    const clayPixels = addClayPreviewMaterials(ownedModel);
    ownedModel.Nodes = []; for (const node of allNodes(ownedModel)) ownedModel.Nodes[node.ObjectId] = node;
    // Global editing plays only its own tracks; the authored model is untouched.
    if (globalPreviewId !== null) isolateGlobalSequence(ownedModel, globalPreviewId);
    // Marker categories retain emitter membership even when effect simulation is
    // disabled; the shared node objects still receive the same live poses.
    const markerModel = { ...ownedModel };
    const billboardNodes = allNodes(ownedModel).filter(node => (node.Flags || 0) & 120).map(node => ({ node, flags: node.Flags }));
    const hasBillboardedNodes = billboardNodes.length > 0;
    let billboardPreview = previewBillboarding(props);
    for (const { node, flags } of billboardNodes) node.Flags = billboardPreview ? flags : flags & ~120;
    // Only the renderer's private clone changes; saved model data remains intact.
    const particlesEnabled = props.showParticles ?? graphics.particles;
    if (!graphics.lighting) for (const material of ownedModel.Materials || []) for (const layer of material.Layers || []) layer.Shading = (layer.Shading || 0) | 1;
    if (!ownedModel.Sequences.length) ownedModel.Sequences = [{ Name: 'Static', Interval: new Uint32Array([0, 1000]), NonLooping: true }];
    // An editor-wide reel spans gaps and multiple saved sequences. This range
    // belongs only to the renderer clone and is never serialized to the model.
    const timelineSequenceIndex = Number.isFinite(timelineStart) && Number.isFinite(timelineEnd) && timelineStart >= 0 && timelineEnd > timelineStart
      ? ownedModel.Sequences.push({ Name: 'Editor timeline', Interval: new Uint32Array([timelineStart, timelineEnd]), NonLooping: true }) - 1 : -1;
    const turntableCamera = new THREE.PerspectiveCamera();
    const turntableRotation = new THREE.Quaternion(), turntableOffset = new THREE.Vector3();
    let displayCamera;
    const displayLight = () => new THREE.Vector3(...(latest.current.showcaseLight === 'portrait' ? [.3,-.3,.25] : [-.65,.55,1])).applyQuaternion(turntableRotation);
    let influenceCache = null, influenceLook = null;
    const srgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const boneInfluence = (ids = [], preferences) => {
      const key = ids.join(',');
      if (influenceCache?.key !== key) influenceCache = { key, map: boneInfluenceMap(ownedModel, ids) };
      if (influenceLook?.preferences !== preferences) {
        const look = viewportAppearanceOptions(preferences).boneInfluence;
        influenceLook = { preferences, opacity: look.opacity, colors: { ghost: srgb(look.ghost), direct: srgb(look.direct), follow: srgb(look.follow) } };
      }
      return { ...influenceCache, opacity: influenceLook.opacity, colors: influenceLook.colors };
    };
    const isUVWorkingGeoset = index => !!latest.current.previewEligibleByGeoset?.[index]?.length;
    const previewAdapter = installWarcraftPreviewAdapter(gl, ownedModel, () => ({ frame: native.getFrame(), sequenceIndex: uvRestPose ? -1 : native.getSequence(), globalTime: globalClock,
      // Installed UI\\MiscData.txt [Light] Direction=0.3,0.3,-0.25;
      // the classic portrait scene maps this to (y,-x,-z), in model space.
      portraitLight: latest.current.portraitMode ? portraitLight.current : null,
      portrait: !!latest.current.portraitMode || !!latest.current.showcase && latest.current.showcaseLight === 'portrait',
      lightDirection: latest.current.portraitMode ? [.3,-.3,.25] : latest.current.showcase ? displayLight().toArray() : cameraLeftLight(camera, controls.target, radius).direction.toArray(),
      viewDirection: (displayCamera || camera).getWorldDirection(new THREE.Vector3()).negate().toArray(), preferences: latest.current.preferences, hiddenGeosets: latest.current.hiddenGeosets, hideRgbGeoset: latest.current.hideRgbGeoset, hideAllRgb: !latest.current.vanilla && latest.current.editorDisplayMode === 'animations' && latest.current.overlays?.rgb === false, rgbOverride: latest.current.rgbOverride, geosetRgb: uvRestPose ? latest.current.geosetRgb : null, surface: latest.current.mode === 'solid', boneInfluence: latest.current.mode === 'influence' ? boneInfluence(latest.current.selectedNodeIds, latest.current.preferences) : null, lighting: latest.current.portraitMode ? latest.current.portraitSettings?.lighting !== false : (latest.current.showcase ? latest.current.showcaseLight !== 'none' : latest.current.shaded !== false && graphicsOptions(latest.current.preferences).lighting) }), uvRestPose ? isUVWorkingGeoset : undefined);
    try {
      native = new ModelRenderer(ownedModel);
      // Synced Before/After previews run through playbackRunning; Showcase moves at its row speed,
      // the same rate its footprints use. The All timeline's sequence is looked up once per frame.
      let travelSequence = { frame: NaN, sequence: -1 };
      installParticleNativeCompatibility(native, { getTravelDistance: delta => {
        const p = latest.current;
        if (p.restPose || globalPreviewId !== null || !p.showcase && !(p.playing || p.syncPlayback && p.playbackRunning)) return 0;
        const frame = native.getFrame();
        if (p.sequenceIndex < 0 && travelSequence.frame !== frame) travelSequence = { frame, sequence: localSequenceAtFrame(p.model, frame) };
        return particleTravelDistance(p.model, p.sequenceIndex >= 0 ? p.sequenceIndex : travelSequence.sequence, delta * (p.showcase ? showcaseTravelRate : 1));
      } });
      native.initGL(gl); previewAdapter.ready(native);
      // Layered WC3 materials redraw the same triangles at identical depth.
      // WebGL's default LESS would discard diffuse layers over team color.
      gl.depthFunc(gl.LEQUAL);
    }
    catch (cause) { setError(`Warcraft preview could not load this model: ${cause.message}`); previewAdapter.dispose(); releasePreviewGraphics(native, gl, canvas); backgroundCanvas.remove(); return; }
    let collisionReportKey = '';
    let particleRandom=seededParticleRandom(),particleReportAt=0,particleStatusKey='',particleReportKey='',particleReportMarks;
    const particleAuthor=latest.current.particleAuthoring?new ParticleAuthoringPreview(native):null;
    // Paused timeline seeks replay emitters and ribbons up to that frame, as playing would show them.
    const emitterScrub=!particleAuthor&&(ownedModel.ParticleEmitters2?.length||ownedModel.RibbonEmitters?.length)?createEmitterScrub(native):null,scrubQuaternion=new THREE.Quaternion();
    // Set when animation keys change in place: a paused preview replays its effects at the same frame.
    let rescrub=false;
    const nativeBackground = createGLPreviewBackground(gl);
    const presentation = createPreviewSceneGL(gl, invalidate);
    const modelSmoothing = createNativeModelSmoothing(gl);
    const rigMarkers = createRigMarkersGL(gl);
    setError(''); setWarnings([]);
    const { perspective, ortho, controls } = createEditorCameras(canvas, { leftButton: THREE.MOUSE.ROTATE });
    let camera = perspective;
    controls.portraitDolly = () => !!latest.current.portraitMode && !latest.current.showcase;
    // Showcase framing fits its crop with the lens itself, so it keeps lens zoom.
    controls.wideLensZoom = () => !!latest.current.showcase;
    controls.keepWorldUp=()=>!!latest.current.showcase&&!latest.current.portraitMode;
    controls.lockScreenAxis=!!latest.current.showcase;
    let projectionKey = '';
    const reportProjectionView = () => {
      camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      const viewMatrix = Array.from(camera.matrixWorldInverse.elements), projectionMatrix = Array.from(camera.projectionMatrix.elements);
      const key = [...viewMatrix, ...projectionMatrix].map(value => value.toFixed(6)).join(',');
      if (key !== projectionKey) { projectionKey = key; latest.current.onProjectionViewChange?.({ viewMatrix, projectionMatrix }); }
    };
    let syncingCamera = false, compareRegistered = false, turnRegistered = false, collisionCanvas = null, externalSeek, externalPlaySeek;
    // Reset view: the camera as it was before the user's first own gesture since the view was last
    // framed by the program (opening, Fit, a newly framed part). Views on one compareCamera share it.
    const ownHome = { home: null }, homeStore = () => latest.current.compareCamera || ownHome;
    let userGesture = false, resettingView = false;
    controls.addEventListener('start', () => { userGesture = true; const store = homeStore(); if (!store.home) store.home = snapshotCamera(); });
    controls.addEventListener('end', () => { userGesture = false; });
    // turnCamera (Transfer): views that turn together. Only the viewing direction is shared, as a
    // unit vector from the target to the camera; each view keeps its own target, distance and zoom,
    // and world up stays up, so a sideways drag never tilts the horizon.
    const viewDirection = () => { const d = camera.position.clone().sub(controls.target); return d.lengthSq() > 1e-9 ? d.normalize().toArray() : null; };
    const receiveTurn = direction => {
      if (state.portraitActive || !direction) return;
      syncingCamera = true;
      const distance = Math.max(.001, camera.position.distanceTo(controls.target));
      camera.up.set(0, 0, 1); camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(...direction), distance); camera.lookAt(controls.target);
      controls.update(); reportProjectionView(); invalidate(); syncingCamera = false;
    };
    const snapshotCamera = () => ({ ...snapshotPreviewCamera(camera, perspective, ortho, controls), portraitActive: state.portraitActive, portraitDetached: !!latest.current.portraitMode && state.cameraDetached });
    const receiveCamera = saved => {
      // Each pane owns its pre-portrait backup. Do not replace that view while
      // its partner is already entering or leaving the portrait projection.
      if (!!saved.portraitActive !== state.portraitActive) return;
      syncingCamera = true;
      // A paired portrait must keep a user's navigation too; otherwise its
      // authored camera broadcasts back and cancels the other view's drag.
      if (latest.current.portraitMode) state.cameraDetached = !!saved.portraitDetached;
      camera = restorePreviewCamera(saved, perspective, ortho, controls); resize(); reportProjectionView(); invalidate(); syncingCamera = false;
    };
    // The app's camera angles follow once per frame, not per pointer event.
    let reportedAngles = null;
    const cameraReport = createFrameCoalescer(() => latest.current.onCameraAnglesChange?.(reportedAngles), { request: requestPreviewFrame, cancel: cancelPreviewFrame });
    const cameraChanged = () => {
      reportedAngles = editorCameraAngles(camera); cameraReport.schedule(); reportProjectionView(); invalidate();
      // The program framed the view again: that framing is what Reset view returns to from now on.
      if (!userGesture && !syncingCamera && !resettingView) homeStore().home = null;
      if(latest.current.showcase)latest.current.onShowcaseViewChange?.();
      const bus = latest.current.compareCamera;
      if (bus && compareRegistered && !syncingCamera) { bus.saved = snapshotCamera(); for (const receive of bus.listeners) if (receive !== receiveCamera) receive(bus.saved); }
      const turn = latest.current.turnCamera;
      if (turn && turnRegistered && !syncingCamera) {
        const direction = viewDirection(), old = turn.saved;
        if (direction && (!old || Math.abs(old[0] - direction[0]) + Math.abs(old[1] - direction[1]) + Math.abs(old[2] - direction[2]) > 1e-6)) { turn.saved = direction; for (const receive of turn.listeners) if (receive !== receiveTurn) receive(direction); }
      }
    };
    controls.addEventListener('change', cameraChanged);
    let leftGesture = null, previewSelectHeld = false;
    const cancelPreviewGesture = () => {
      if (nodeGesture) {
        restoreGestureTracks(nodeGesture); nodeGesture.adjusted = true; setGestureLabel(''); invalidate(); return;
      }
      if (!leftGesture || leftGesture.adjusted) return;
      // Wisp uses the same held-left gesture as the editor canvases. Restore
      // the camera before the DPI adjustment so a small pointer motion cannot
      // also rotate or pan the animation preview.
      camera.position.copy(leftGesture.position); camera.quaternion.copy(leftGesture.quaternion);
      camera.zoom = leftGesture.zoom; camera.updateProjectionMatrix(); controls.target.copy(leftGesture.target);
      controls.update(); leftGesture.adjusted = true; invalidate();
    };
    const suppressAdjustedMove = event => {
      if (leftGesture?.adjusted && leftGesture.id === event.pointerId) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    const finishLeftGesture = event => {
      if (event.type === 'pointercancel') { leftGesture = null; return; }
      if (event.button !== 0 || leftGesture?.id !== event.pointerId) return;
      leftGesture = null;
    };
    const unbindScroll = bindScrollSensitivity(canvas, scrollSensitivityCallbacks(latest, {
      onIndicator: value => { setAdjustingSensitivity(value); latest.current.onSensitivityIndicator?.(value); },
      onPointerAdjustment: cancelPreviewGesture,
      onWheel: (_event, sensitivity) => { controls.zoomSpeed = sensitivity; },
    }));
    const movementSequence = (p, frame) => {
      if (p.restPose) return -1;
      if (Number.isInteger(p.globalSeqId) && p.globalSeqId >= 0) return -1;
      const sequences = p.model.Sequences || [];
      return sequences[p.sequenceIndex] ? p.sequenceIndex : sequences.findIndex(item => frame >= item.Interval[0] && frame <= item.Interval[1]);
    };
    // Move/Rotate/Scale edit a global sequence on the renderer's private
    // 0..duration reel; POSE stays limited to the model's sequences.
    const nodeEditSequence = (p, frame) => !p.restPose && Number.isInteger(p.globalSeqId) && p.globalSeqId >= 0 ? globalPreviewId !== null ? timelineSequenceIndex : -1 : movementSequence(p, frame);
    const beginRotationDrag = (gesture, rotation, event, offHandle, turning) => {
      if (gesture.mode !== 'rotate') return;
      const p = latest.current, rect = canvas.getBoundingClientRect(), editor = p.rotationEditor || (p.showcase ? 'showcase' : 'movement');
      // Off the handles with that drag switched off: clicks still select, the drag does nothing.
      gesture.inert = offHandle && rotationBehavior(p.preferences, editor).offHandle === 'none';
      // Big selections: how far the bones that turn reach on screen from the pivot.
      const reach = pivot => { const ids = new Set(turning()); return projectedNodePoints.reduce((most, point) => ids.has(point.node.ObjectId) ? Math.max(most, Math.hypot(point.x - pivot.x, point.y - pivot.y)) : most, 0); };
      gesture.rotationDrag = beginGizmoRotation({ x: gesture.x, y: gesture.y, world: gesture.origin, camera, width: rect.width, height: rect.height, handle: gesture.handle,
        rotation, space: movementRotationSpace(gesture), workplaneEnabled: gesture.workplaneEnabled, workplane: gesture.workplane, workplaneGrip: gesture.workplaneGrip, preferences: p.preferences, editor, ctrl: dragKeys(event, 'rotate', p.preferences).ctrlKey, reach });
    };
    /** The two flags this gesture's math reads, from the keys the user has bound. */
    const gestureKeys = (event, gesture) => dragKeys(event, gesture.mode === 'scale' && !gesture.pose && !gesture.freeScaleDrag ? 'scale-handle' : gesture.mode, latest.current.preferences);
    const rotationAmount = (gesture, dx, dy, sensitivity, shift, ctrl) => {
      const amount = movementRotationAmount(gesture.rotationDrag, dx, dy, sensitivity, shift, ctrl);
      if (gesture.rotationDrag.axisName) gesture.handle.axis = gesture.rotationDrag.axisName;
      return amount;
    };
    const poseStamp = config => JSON.stringify(config && [config.enabled, config.restrict, config.chains, config.body, config.pins, config.hidden, config.bends, config.targets, config.nodes, config.roles, config.followers, config.carriers, config.picking]);
    const poseTargetStamp = target => JSON.stringify(target && [target.kind, target.key, target.id, !!target.marker]);
    const poseContextValid = (gesture, p) => gesture.model === (p.poseDocumentModel || p.model) && gesture.previewModel === p.model && gesture.revision === p.revision &&
      (Math.round(p.time) === gesture.inputTime || Math.round(p.time) === gesture.frame) && gesture.inputSequence === p.sequenceIndex &&
      gesture.tool === p.transformMode && gesture.space === p.transformSpace && gesture.cameraMode === p.cameraMode && !p.restPose && !p.suspended && !!p.onPoseCommit &&
      poseStamp(p.poseConfig) === gesture.configStamp && poseTargetStamp(p.poseConfig?.target) === poseTargetStamp(gesture.target) &&
      gesture.workplaneEnabled === !!p.workplaneEnabled && gesture.workplane === p.workplane && JSON.stringify(p.restrictions) === gesture.restrictionsStamp;
    const beginPoseGesture = (event, p, x, y, rect) => {
      if (!p.poseConfig?.enabled || p.restPose || !p.onPoseCommit || p.attachSourceIds?.length) return false;
      if (p.poseConfig.picking) {
        const picked = pickMovementNode(nodePoints, x, y, p.selectedNodeIds, 13, false);
        if (picked) p.onPoseSelect?.({ kind: 'node', id: picked.node.ObjectId, marker: true });
        event.preventDefault(); event.stopImmediatePropagation(); invalidate(); return true;
      }
      const active = poseHandles.find(handle => handle.selected), realPicked = pickMovementNode(nodePoints, x, y);
      // The visible gizmo belongs to the selected control, even when a
      // different object's marker happens to sit beneath it.
      const tip = !p.workplaneEnabled && active && p.transformMode !== 'select' ? pickMovementHandle(nodeHandles, x, y, p.transformMode === 'move' ? 'move' : 'tip') : null;
      // Workplane on: the workplane's own Rotate handle, over any control beneath it.
      const grip = p.workplaneEnabled && active && p.transformMode === 'rotate' ? pickMovementHandle(nodeHandles, x, y, 'rotate') : null;
      const picked = tip || grip ? null : pickPoseHandle(poseHandles, x, y, p.poseConfig.target, nodePoints, p.transformMode !== 'select');
      const axis = tip || (!picked && !p.workplaneEnabled && active ? pickMovementHandle(nodeHandles, x, y, p.transformMode) : null);
      const handle = picked || (axis || active && (grip || !realPicked) && (p.workplaneEnabled || p.transformMode === 'rotate') ? active : null);
      if (!handle) return false;
      const target = poseHandleTarget(handle);
      const next = picked && poseTargetStamp(target) === poseTargetStamp(p.poseConfig.target) ? pickPoseHandle(poseHandles, x, y, p.poseConfig.target, nodePoints) : null;
      if (picked) p.onPoseSelect?.(target);
      if (p.transformMode === 'select' || !['move', 'rotate', 'scale'].includes(p.transformMode)) {
        event.preventDefault(); event.stopImmediatePropagation(); return true;
      }
      try {
        if (handle.kind === 'bend' && p.transformMode === 'scale') throw new Error('Use Move or Rotate to steer the elbow or knee.');
        const frame = Math.round(native.getFrame()), sequence = movementSequence(p, frame), baseline = posePreviewModel(ownedModel);
        // The renderer's private All-line interval is never a saved sequence.
        if (timelineSequenceIndex >= 0) baseline.Sequences = baseline.Sequences.slice(0, timelineSequenceIndex);
        const config = p.poseConfig, scope = poseTrackScope(config, target, p.transformMode, baseline, p.restrictions);
        const byId = new Map(allNodes(baseline).map(node => [node.ObjectId, node])), snapshots = new Map();
        if (handle.chain) samplePoseChain(baseline, handle.chain, frame, sequence, globalClock);
        const currentChanges = scope.map(item => ({ ...item, value: sampleTrack(byId.get(item.id)?.[item.property], frame, { interval: baseline.Sequences[sequence]?.Interval, globalSequences: baseline.GlobalSequences, globalTime: globalClock, fallback: item.property === 'Rotation' ? [0, 0, 0, 1] : item.property === 'Scaling' ? [1, 1, 1] : [0, 0, 0], quaternion: item.property === 'Rotation' }) }));
        prepareMovementPose(baseline, currentChanges, frame, sequence, p.restrictions);
        for (const { id } of scope) if (!snapshots.has(id)) { const node = byId.get(id); snapshots.set(id, structuredClone({ Translation: node.Translation, Rotation: node.Rotation, Scaling: node.Scaling, PivotPoint: node.PivotPoint })); }
        const gesture = { pose: true, id: event.pointerId, x, y, target, baseline, config, configStamp: poseStamp(config), inputTime: Math.round(p.time), inputSequence: p.sequenceIndex,
          model: p.poseDocumentModel || p.model, previewModel: p.model, revision: p.revision, tool: p.transformMode, space: p.transformSpace, cameraMode: p.cameraMode, mode: p.transformMode, handle: axis ? { ...axis } : movementWorkplaneHandle(p.workplane || 'xy', handle.unitsPerPixel),
          camera: camera.clone(), width: rect.width, height: rect.height, origin: (handle.kind === 'bend' && p.transformMode === 'rotate' && handle.joint?.world || handle.world).clone(), snapshots, frame, sequence, globalTime: globalClock, workplaneEnabled: !!p.workplaneEnabled, workplane: p.workplane,
          workplaneGrip: grip, restrictionsStamp: JSON.stringify(p.restrictions), rotateOnOwnAxis: p.rotateOnOwnAxis, moved: false, changes: null, clickSelection: p.transformMode === 'rotate' && !Object.values(selectionKeys(event, p.preferences)).some(Boolean) && !axis && !picked && !grip ? [] : null, clickTarget: next ? poseHandleTarget(next) : null };
        if (!axis && !p.workplaneEnabled) gesture.handle = { axis: 'XYZ', free: true, dx: 1, dy: -1, unitsPerPixel: handle.unitsPerPixel };
        gesture.latch = shiftDragLatch({ x: 0, y: 0 }, dragKeys(event, 'move', p.preferences).shiftKey);
        beginRotationDrag(gesture, handle.rotation, event, !axis && !picked && !p.workplaneEnabled, () => scope.map(item => item.id));
        nodeGesture = gesture; controls.enabled = false; posedGeometryCache = null;
        editPause(p); p.onTimeChange?.(frame); canvas.setPointerCapture(event.pointerId);
        canvas.style.cursor = viewportCursor('work', gesture.mode);
      } catch (cause) { setGestureLabel(cause.message); controls.enabled = true; }
      event.preventDefault(); event.stopImmediatePropagation(); invalidate(); return true;
    };
    const pingPoseBlockers = targets => {
      if (!targets.length) return;
      const identity = JSON.stringify(targets), now = ownerWindow.performance.now();
      if (posePing?.identity !== identity || now - posePing.started > 1200) posePing = { identity, targets, started: now };
    };
    const moveNodeOffset = (gesture, event, dx, dy, sensitivity) => {
      if (!gesture.workplaneEnabled && !gesture.handle.free && !gesture.screenMove) return gizmoMoveTranslation(gesture, dx, dy, event.shiftKey, sensitivity);
      const pointer = {x: dx * sensitivity, y: dy * sensitivity};
      return moveOffset(solveViewMove(gesture, pointer, event.shiftKey, gesture.camera, gesture.origin, gesture.width, gesture.height), ownerWindow, event);
    };
    const previewPoseGesture = (gesture, event, p, rect, dx, dy) => {
      restoreGestureTracks(gesture); posedGeometryCache = null;
      if (!poseContextValid(gesture, p)) { gesture.adjusted = true; return; }
      try {
        const sensitivity = pointerSensitivityValue(p.preferences?.pointerSensitivity);
        const offset = new THREE.Vector3();
        if (gesture.mode === 'move') offset.fromArray(moveNodeOffset(gesture, event, dx, dy, sensitivity));
        if (gesture.mode === 'move' && offset.lengthSq() < 1e-20) { gesture.changes = []; gesture.bends = []; setGestureLabel(''); return; }
        let result;
        // Rotate on an elbow/knee turns that joint like any other handle's
        // Rotate: ordinary FK on the bend joint, with the same gizmo rings.
        // A pinned endpoint stays put; its limb follows the turned joint.
        const bendTurn = gesture.target.kind === 'bend' && gesture.mode === 'rotate';
        if (gesture.target.kind === 'body' || gesture.target.kind === 'node' || gesture.mode === 'scale' || bendTurn) {
          const bendChain = bendTurn && gesture.config.chains.find(chain => chain.key === gesture.target.key);
          const nodeTarget = bendTurn ? { kind: 'node', id: poseChainIds(bendChain)[1], marker: true } : gesture.target;
          const id = gesture.target.kind === 'body' ? gesture.config.body : bendTurn ? nodeTarget.id : gesture.target.kind === 'node' ? gesture.target.id : gesture.config.chains.find(chain => chain.key === gesture.target.key).end;
          const pins = poseNodeConstraints(gesture.baseline, gesture.config, id, gesture.mode, nodeTarget);
          let values = offset.toArray();
          if (gesture.mode === 'rotate') {
            let degrees = rotationAmount(gesture, dx, dy, sensitivity, event.shiftKey, event.ctrlKey);
            if (degrees === 0) { gesture.changes = []; gesture.bends = []; setGestureLabel(''); return; }
            const normal = gesture.handle.axis === 'XYZ' ? gesture.camera.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3().setComponent(({ X: 0, Y: 1, Z: 2 })[gesture.handle.axis], 1);
            values = normal.multiplyScalar(degrees).toArray();
          } else if (gesture.mode === 'scale') values = gesture.handle.free || gesture.workplaneEnabled ? movementFreeScaleValues(dx, dy, { sensitivity, workplaneEnabled: gesture.workplaneEnabled, workplane: gesture.workplane, shiftKey: event.shiftKey }) : ['X', 'Y', 'Z'].map(axis => axis === gesture.handle.axis ? movementDragAmount(gesture.handle, dx, dy, 'scale', sensitivity) : 1);
          result = solvePoseNode(gesture.baseline, id, pins, gesture.frame, gesture.sequence, { control: poseNodeControl(gesture.baseline, gesture.config, nodeTarget, gesture.mode), mode: gesture.mode, space: gesture.mode === 'rotate' ? gesture.space : 'world', values, rotateOnOwnAxis: gesture.rotateOnOwnAxis, restrictions: p.restrictions }, gesture.globalTime);
        } else {
          const chain = gesture.config.chains.find(chain => chain.key === gesture.target.key), pose = samplePoseChain(gesture.baseline, chain, gesture.frame, gesture.sequence, gesture.globalTime);
          if (gesture.mode === 'rotate') {
            let degrees = rotationAmount(gesture, dx, dy, sensitivity, event.shiftKey, event.ctrlKey);

            if (degrees === 0) { gesture.changes = []; gesture.bends = []; setGestureLabel(''); return; }
            const normal = gesture.rotationDrag.directions[gesture.rotationDrag.axisName].clone();
            result = turnPoseEndpoint(gesture.baseline, chain, gesture.frame, gesture.sequence, new THREE.Quaternion().setFromAxisAngle(normal.normalize(), degrees * Math.PI / 180).toArray(), gesture.globalTime);
          } else {
            result = solvePoseLimb(gesture.baseline, chain, gesture.frame, gesture.sequence, gesture.target.kind === 'bend' ? pose.end : pose.end.clone().add(offset), { globalTime: gesture.globalTime, restrictions: p.restrictions, bendMemory: gesture.config.bends?.[chain.key] && new THREE.Vector3().fromArray(gesture.config.bends[chain.key]).applyQuaternion(pose.rotations[0]), ...(gesture.target.kind === 'bend' ? { pole: gesture.origin.clone().add(offset) } : { config: gesture.config }) });
            result.bends = [...(result.bends || []), { key: chain.key, local: new THREE.Vector3().fromArray(result.bend).applyQuaternion(result.pose.rotations[0].clone().invert()).toArray() }];
          }
        }
        const writable = { ...ownedModel, Sequences: gesture.baseline.Sequences };
        const count = applyMovementPose(writable, result.changes, gesture.frame, gesture.sequence, p.restrictions);
        gesture.changes = count ? result.changes : [];
        gesture.bends = result.bends; gesture.targets = result.targets;
        const blockers = result.blockingKeys?.length ? result.blockingKeys.map(key => ({ kind: 'endpoint', key })) : result.clamped ? [gesture.target] : [];
        pingPoseBlockers(blockers);
        setGestureLabel(result.limited || result.clamped ? 'Reach limit' : `${gesture.target.kind === 'body' ? 'Body' : gesture.target.kind === 'node' ? 'Object' : gesture.target.kind === 'bend' && gesture.mode !== 'rotate' ? 'Bend' : gesture.mode === 'rotate' ? 'Turn' : 'Limb Move'}`);
      } catch (cause) {
        restoreGestureTracks(gesture);
        if (gesture.changes?.length) applyMovementPose({ ...ownedModel, Sequences: gesture.baseline.Sequences }, gesture.changes, gesture.frame, gesture.sequence, p.restrictions);
        pingPoseBlockers((cause.blockingKeys || []).map(key => ({ kind: 'endpoint', key })));
        setGestureLabel(cause.message);
      }
    };
    // A right click that stays put on a mapped handle offers Hide; a right drag stays the camera's.
    const poseMenuHit = (p, event) => {
      if (!p.poseConfig?.enabled || p.poseConfig.picking || p.restPose || p.suspended || !p.onPoseMenu) return null;
      const rect = canvas.getBoundingClientRect(), hit = pickPoseHandle(poseHandles.filter(handle => poseHandleKey(handle)), event.clientX - rect.left, event.clientY - rect.top, p.poseConfig.target, null, true);
      return hit && poseHandleKey(hit) ? hit : null;
    };
    const poseRightMove = event => { if (poseRight && event.pointerId === poseRight.id && Math.hypot(event.clientX - poseRight.x, event.clientY - poseRight.y) > 4) poseRight.moved = true; };
    const finishPoseRight = event => {
      const press = poseRight; if (!press || event.pointerId !== press.id) return;
      poseRight = null;
      if (event.type === 'pointerup' && event.button === 2 && !press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 4) latest.current.onPoseMenu?.(press.key, event.clientX, event.clientY);
    };
    // One small button per hidden handle, right-aligned on the POSE button's row; each shows its own symbol.
    const updateRevealStrip = (items, width, symbolSet) => {
      if (!items.length) { if (revealStrip) { revealStrip.remove(); revealStrip = null; revealSignature = ''; revealLayout = ''; } return; }
      const signature = getLanguage() + '|' + symbolSet + '|' + items.map(item => item.id + ':' + item.label).join('|');
      if (!revealStrip) {
        revealStrip = ownerDocument.createElement('div'); revealStrip.dataset.poseReveals = ''; revealStrip.className = 'pose-reveals';
        revealStrip.addEventListener('pointerdown', event => event.stopPropagation());
        revealStrip.addEventListener('click', event => { const id = event.target.closest?.('[data-pose-reveal]')?.dataset.poseReveal; if (id != null) { event.stopPropagation(); latest.current.onPoseReveal?.(id); } });
        hostElement.appendChild(revealStrip);
      }
      if (signature !== revealSignature) {
        revealSignature = signature; revealLayout = '';
        revealStrip.replaceChildren(...items.map(item => {
          const button = ownerDocument.createElement('button'), name = translate('Show') + ' ' + translate(item.label);
          button.type = 'button'; button.dataset.poseReveal = item.id; button.title = name; button.setAttribute('aria-label', name);
          const svg = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
          if (isPoseMaskSet(symbolSet)) {
            // The Modern set: the PNG mask filled with the Symbol Color (the button's svg takes it from --controller-symbolColor).
            const maskId = 'pose-reveal-mask-' + item.id.replace(/[^a-z0-9]/gi, ''), mask = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'mask'), image = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'image'), fillRect = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'rect');
            mask.setAttribute('id', maskId); mask.setAttribute('maskUnits', 'userSpaceOnUse'); mask.setAttribute('width', '24'); mask.setAttribute('height', '24'); mask.style.maskType = 'alpha';
            image.setAttribute('href', poseMaskUrl(poseSymbolName(item.label), true)); image.setAttribute('width', '24'); image.setAttribute('height', '24'); mask.appendChild(image);
            fillRect.setAttribute('width', '24'); fillRect.setAttribute('height', '24'); fillRect.setAttribute('fill', 'currentColor'); fillRect.setAttribute('mask', `url(#${maskId})`);
            svg.append(mask, fillRect);
          }
          else for (const { kind, d, width: strokeWidth } of poseSymbolLayers(symbolSet, poseSymbolName(item.label))) {
            const path = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', d); path.setAttribute('fill', kind === 'fill' ? 'currentColor' : 'none');
            if (kind !== 'fill') { path.setAttribute('stroke', kind === 'cut' ? 'var(--controller-background)' : 'currentColor'); path.setAttribute('stroke-width', String(strokeWidth)); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); }
            svg.appendChild(path);
          }
          button.appendChild(svg);
          return button;
        }));
      }
      const poseButton = ownerDocument.querySelector('[data-hotkey="pose:mode"]'), host = hostElement.getBoundingClientRect(), anchor = poseButton?.getBoundingClientRect();
      const size = Math.max(20, Math.round(anchor?.height || 24)), gap = 3, edge = 4, perRow = Math.max(1, Math.floor((width * .45 + gap) / (size + gap))), rows = Math.ceil(items.length / perRow), block = rows * size + (rows - 1) * gap;
      const top = Math.round(Math.max(0, Math.min(Math.max(0, host.height - block), anchor ? anchor.top - host.top : 0)));
      const layout = [width, top, size, items.length].join(':');
      if (layout === revealLayout) return;
      revealLayout = layout;
      [...revealStrip.children].forEach((button, index) => {
        button.style.width = button.style.height = size + 'px';
        button.style.left = (width - edge - size - (index % perRow) * (size + gap)) + 'px'; button.style.top = (top + Math.floor(index / perRow) * (size + gap)) + 'px';
      });
    };
    // cameraLocked (UV Wrapper's lock button): mouse drags and the wheel leave the
    // camera alone. Applied again at every press because view changes re-enable rotation.
    let cameraLockApplied = false;
    const applyCameraLock = () => {
      const locked = !!latest.current.cameraLocked;
      if (!locked && !cameraLockApplied) return;
      controls.enableRotate = controls.enablePan = controls.enableZoom = !locked; cameraLockApplied = locked;
    };
    const pointerDown = event => {
      applyCameraLock();
      nodeHoverFrame.flush();
      canvas.focus();
      const p = latest.current;
      if (p.suspended) return;
      rememberShowcasePointer(event);
      canvas.style.cursor = cursorFor(p);
      const work = (p.cameraMode ?? 'work') === 'work' && !modifierHeld(event, 'view.orbit', p.preferences), select = selectionKeys(event, p.preferences);
      const portraitCameraDrag = portraitBlankDragRotatesCamera(p, event);
      const pickable = nodePoints;
      if (event.button === 0 && work && previewSketch.toolFor(p)) {
        const rect = canvas.getBoundingClientRect(), frame = native.getFrame(), sequence = movementSequence(p, Math.round(frame)), item = p.model.Sequences?.[sequence];
        if (p.playing) editPause(p);
        previewSketch.begin(event, { p, x: event.clientX - rect.left, y: event.clientY - rect.top, camera, width: rect.width, height: rect.height, frame, sequence, sequenceName: item?.Name ?? null, end: item?.Interval?.[1], nodes: projectedNodePoints, center });
        controls.enabled = false; canvas.setPointerCapture(event.pointerId); invalidate();
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (event.button === 2) {
        poseRight = null;
        const hit = poseMenuHit(p, event);
        if (hit) poseRight = { id: event.pointerId, x: event.clientX, y: event.clientY, key: poseHandleKey(hit), moved: false };
      }
      if (!p.vanilla && event.button === 2 && !poseRight) {
        const rect = canvas.getBoundingClientRect(), picked = pickMovementNode(pickable,event.clientX-rect.left,event.clientY-rect.top);
        if (picked && (['particles','ribbons','sounds'].includes(picked.overlayKind) || picked.overlayKind === 'events' && (p.vanilla || ['SPL','UBR','FPT'].includes(picked.node.Name?.slice(0,3).toUpperCase())))) {
          const id = picked.node.ObjectId;
          if (picked.overlayKind === 'sounds') void soundPreview.play(id);
          else if (picked.overlayKind === 'events') eventPreview.trigger(id,native.getFrame(),movementSequence(p,native.getFrame()),globalClock);
          else nodeEffects.trigger(id);
          invalidate(); event.preventDefault(); event.stopImmediatePropagation(); return;
        }
      }
      if (event.button === 0 && p.attachSourceIds?.length) {
        const rect = canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
        attachPointer = { x, y };
        const target = pickMovementNode(pickable.filter(point => point.overlayKind === 'bones' && !p.attachSourceIds.includes(point.node.ObjectId)), x, y);
        if (target) p.onAttachTarget?.(target.node.ObjectId);
        invalidate(); event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      let moveClickSelection = null;
      if (event.button === 0 && work && (p.restPose || p.transformMode === 'rotate') && !p.poseConfig?.picking && p.onSelectNodes && (select.shift || select.ctrl)) {
        const rect = canvas.getBoundingClientRect();
        const marker = pickMovementNode(pickable, event.clientX - rect.left, event.clientY - rect.top, p.selectedNodeIds, 13, select.ctrl);
        if (marker) {
          const ids = movementNodeSelection(p.selectedNodeIds, marker.node.ObjectId, { multiple: true, ...select });
          if (p.restPose && p.transformMode === 'move') moveClickSelection = ids;
          else {
            p.onSelectNodes(ids);
            event.preventDefault(); event.stopImmediatePropagation(); return;
          }
        }
      }
      if (event.button === 0 && work && !(select.ctrl && p.onInspectGeoset)) {
        const rect = canvas.getBoundingClientRect();
        if (beginPoseGesture(event, p, event.clientX - rect.left, event.clientY - rect.top, rect)) return;
      }
      if (event.button === 0 && work && (moveClickSelection || !(select.ctrl && p.onInspectGeoset)) && pickable.length) {
        const rect = canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
        const editSequence = nodeEditSequence(p, Math.round(native.getFrame()));
        const selected = pickable.find(point => point.node.ObjectId === p.selectedNodeIds?.at(-1));
        // Workplane on: the workplane's own Rotate handle wins over a bone marker beneath it.
        const grip = selected && p.workplaneEnabled && p.transformMode === 'rotate' ? pickMovementHandle(nodeHandles, x, y, 'rotate') : null;
        const picked = grip ? null : pickMovementNode(pickable, x, y, p.selectedNodeIds,13,p.transformMode==='move');
        const gizmo = selected && !p.workplaneEnabled ? pickMovementHandle(nodeHandles, x, y, p.transformMode) : null;
        const markerRotate = p.transformMode === 'rotate' && picked && !gizmo && !select.shift && !select.ctrl;
        const active = (p.transformMode==='move'||markerRotate)&&picked&&!gizmo?picked:selected;
        // MDLxL Movement: only MOVEMENT_EDITABLE_KINDS move or rotate; other shown objects are selected only.
        const kindEditable = point => p.vanilla || p.restPose || !point || movementKindEditable(point.overlayKind);
        const editable = p.onNodeTransform && (!p.restPose || p.transformMode === 'move') && !movementRestricted(p.transformMode || 'rotate', p.restrictions) && (p.restPose || editSequence >= 0) && kindEditable(active);
        const directMove=!!picked&&!gizmo&&editable&&p.transformMode==='move',screenMove=directMove&&!p.workplaneEnabled;
        const workplaneDrag = active && editable && p.workplaneEnabled && ['move', 'rotate'].includes(p.transformMode) && (directMove||!picked || p.selectedNodeIds?.includes(picked.node.ObjectId));
        const axisHandle = active && editable ? gizmo : null;
        const directRotate = active && editable && p.transformMode === 'rotate' && !p.workplaneEnabled && !gizmo;
        const viewRotationHandle = directRotate ? movementViewRotationHandle(camera.getWorldDirection(new THREE.Vector3()), active.unitsPerPixel) : null;
        const freeScaleDrag = active && editable && p.transformMode === 'scale' && !picked && !axisHandle;
        const handle = active && editable && (workplaneDrag ? movementWorkplaneHandle(p.workplane, active.unitsPerPixel) : viewRotationHandle || (axisHandle || freeScaleDrag || screenMove ? axisHandle || { axis: 'XYZ', free: true, dx: 1, dy: -1, unitsPerPixel: active.unitsPerPixel } : null));
        if (handle) {
          const ids = (directMove||markerRotate)&&!p.selectedNodeIds?.includes(picked.node.ObjectId)?[picked.node.ObjectId]:[...(p.selectedNodeIds || [])], snapshots = new Map();
          if((directMove && !moveClickSelection)||markerRotate)p.onSelectNodes?.(ids, { record: !markerRotate });
          for (const node of allNodes(ownedModel)) if (ids.includes(node.ObjectId)) snapshots.set(node.ObjectId, structuredClone({ Translation: node.Translation, Rotation: node.Rotation, Scaling: node.Scaling, PivotPoint: node.PivotPoint }));
          nodeGesture = { id: event.pointerId, x, y, handle: { ...handle, offHandle: !!directRotate }, clickSelection: p.transformMode === 'rotate' && !select.shift && !select.ctrl && !axisHandle && !grip ? (picked ? [picked.node.ObjectId] : []) : null, camera: camera.clone(), width: rect.width, height: rect.height, ids, snapshots, frame: Math.round(native.getFrame()), sequence: editSequence, mode: p.transformMode || 'rotate', space: p.transformSpace || 'world', rotateOnOwnAxis: !!p.rotateOnOwnAxis, amount: p.transformMode === 'scale' ? 1 : 0, moved: false };
          if (moveClickSelection) {
            nodeGesture.clickSelection = moveClickSelection;
            nodeGesture.selectOnMove = directMove;
          }
          posedGeometryCache = null;
          Object.assign(nodeGesture, { restPose: !!p.restPose, workplaneEnabled: !!p.workplaneEnabled, workplane: p.workplane, workplaneGrip: grip, pivotPoints: structuredClone(ownedModel.PivotPoints), origin: active.world.clone() });
          if (p.transformMode === 'move' || p.transformMode === 'scale') nodeGesture.space = 'world';
          if (directRotate) nodeGesture.space = 'world';
          nodeGesture.freeScaleDrag = freeScaleDrag;nodeGesture.screenMove=screenMove;nodeGesture.latch=shiftDragLatch({x:0,y:0},dragKeys(event,'move',p.preferences).shiftKey);
          beginRotationDrag(nodeGesture, active.rotation, event, !!directRotate, () => downstreamBoneIds(ownedModel, ids));
          controls.enabled = false; canvas.style.cursor = viewportCursor('work', nodeGesture.mode); editPause(p); canvas.setPointerCapture(event.pointerId); invalidate();
          event.preventDefault(); event.stopImmediatePropagation(); return;
        }
        if (picked && p.onSelectNodes) {
          const ids = p.selectedNodeIds || [], id = picked.node.ObjectId;
          p.onSelectNodes(moveClickSelection || movementNodeSelection(ids, id, { multiple: true, ...select }), { record: p.transformMode !== 'rotate' });
          event.preventDefault(); event.stopImmediatePropagation(); return;
        }
      }
      if (event.button === 0 && work && !portraitCameraDrag && !p.previewSelectionMode && !p.emptyDragRotates && (p.onSelectionChange || p.onSelectNodes || p.onInspectGeoset)) {
        const rect = canvas.getBoundingClientRect();
        selectionGesture = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top, ...select };
        controls.enabled = false; canvas.setPointerCapture(event.pointerId);
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (event.button === 0 && p.previewSelectionMode && p.onSelectionChange && previewSelectHeld) {
        const rect = canvas.getBoundingClientRect();
        selectionGesture = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top,
          ...select, uv: true };
        controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (event.button === 0) leftGesture = { id: event.pointerId, x: event.clientX, y: event.clientY,
        position: camera.position.clone(), quaternion: camera.quaternion.clone(), target: controls.target.clone(), zoom: camera.zoom, adjusted: false };
      const binding = cameraBindings(p.preferences);
      // Tool windows that edit points (Attachemator) still spin the camera
      // when a drag starts on empty space.
      const action = modifierHeld(event, 'view.orbit', p.preferences) || portraitCameraDrag || event.button === 0 && work && p.emptyDragRotates ? 'rotate' : p.cameraMode ?? 'rotate';
      const buttonAction=event.button===0?(action==='move'?'pan':action):event.button===1?binding.middle:binding.right;
      rotating = p.showcase ? controls.enabled && controls.enableRotate && ((event.ctrlKey||event.metaKey)?buttonAction==='pan':buttonAction==='rotate')
        : event.button === 0 ? action === 'rotate' : event.button === 1 ? binding.middle === 'rotate' : binding.right === 'rotate';
      p.onCameraGestureChange?.(rotating); canvas.style.cursor = cursorFor(p);
      applyCameraButtons(controls, event, p.preferences, { left: action === 'move' ? 'pan' : action, fine: !p.showcase });
    };
    function restoreGestureTracks(gesture) {
      if (gesture.restPose) ownedModel.PivotPoints = structuredClone(gesture.pivotPoints);
      for (const node of allNodes(ownedModel)) {
        const original = gesture.snapshots.get(node.ObjectId); if (!original) continue;
        for (const property of ['Translation', 'Rotation', 'Scaling', 'PivotPoint']) {
          if (original[property] === undefined) delete node[property];
          // POSE installs detached tracks through applyMovementPose; its saved
          // tracks are read-only. FK's in-place writer still needs a fresh copy.
          else node[property] = gesture.pose ? original[property] : structuredClone(original[property]);
        }
      }
    }
    let gizmoHoverAxis = null, nodeHoverId = null, hoverTool = latest.current.transformMode;
    const clearGizmoHover = () => {
      nodeHoverMove = null;
      if (gizmoHoverAxis !== null || nodeHoverId !== null) { gizmoHoverAxis = null; nodeHoverId = null; invalidate(); }
    };
    const nodePointerMove = event => {
      const p = latest.current;
      // A second mouse button during a held drag arrives as pointermove.
      if ((event.buttons & 2) && nodeGesture?.mode === 'rotate' && !nodeGesture.pose) {
        finishNodeGesture({ pointerId: nodeGesture.id, type: 'pointercancel', preventDefault: () => event.preventDefault(), stopImmediatePropagation: () => event.stopImmediatePropagation() });
        return;
      }
      rememberShowcasePointer(event);
      if(p.showcase&&rotating&&!event.buttons)endShowcaseCursor();
      if (p.attachSourceIds?.length) {
        const rect = canvas.getBoundingClientRect();
        attachPointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        canvas.style.cursor = 'crosshair'; invalidate(); return;
      }
      if (selectionGesture?.id === event.pointerId) {
        const rect = canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
        if (Math.hypot(x - selectionGesture.x, y - selectionGesture.y) > 5) { selectionMove = { gesture: selectionGesture, box: { left: Math.min(x, selectionGesture.x), top: Math.min(y, selectionGesture.y), width: Math.abs(x - selectionGesture.x), height: Math.abs(y - selectionGesture.y) } }; selectionFrame.schedule(); }
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (!nodeGesture) {
        nodeHoverMove = { clientX: event.clientX, clientY: event.clientY }; nodeHoverFrame.schedule(); return;
      }
      if (event.pointerId !== nodeGesture.id) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (nodeGesture.adjusted) return;
      // Turning around the pivot sums wrapped angle steps; feed every sample so a fast
      // turn between frames cannot flip direction. Repeating the last point adds nothing.
      if (nodeGesture.rotationDrag) {
        const rect = canvas.getBoundingClientRect();
        for (const sample of [...(event.getCoalescedEvents?.() || []), event]) {
          const dx = sample.clientX - rect.left - nodeGesture.x, dy = sample.clientY - rect.top - nodeGesture.y, keys = gestureKeys(sample, nodeGesture);
          movementRotationAmount(nodeGesture.rotationDrag, dx, dy, pointerSensitivityValue(p.preferences?.pointerSensitivity), keys.shiftKey, keys.ctrlKey);
        }
      }
      nodeGesture.lastPointer = { clientX: event.clientX, clientY: event.clientY, ...gestureKeys(event, nodeGesture) };
      nodeMove = { gesture: nodeGesture, event: nodeGesture.lastPointer }; nodeFrame.schedule();
    };
    let nodeHoverMove = null;
    const nodeHoverFrame = createFrameCoalescer(() => {
      const event = nodeHoverMove; nodeHoverMove = null; if (!event || nodeGesture || selectionGesture) return;
      const p = latest.current;
      const pickable = nodePoints;
      if ((!pickable.length && !poseHandles.length) || rotating || (p.cameraMode ?? 'work') !== 'work') { if (nodeHoverId !== null) { nodeHoverId = null; invalidate(); } canvas.style.cursor = cursorFor(p); return; }
      const rect = canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
      const overHandle = (p.poseConfig?.enabled ? pickPoseHandle(poseHandles, x, y, p.poseConfig.target, nodePoints, true) : null) || pickMovementHandle(nodeHandles, x, y, p.transformMode);
      const nextAxis = overHandle?.axis || null; if (nextAxis !== gizmoHoverAxis) { gizmoHoverAxis = nextAxis; invalidate(); }
      const hovered = overHandle?.kind ? poseTargetStamp(poseHandleTarget(overHandle)) : null;
      if (hovered !== poseHoverTarget) { poseHoverTarget = hovered; invalidate(); }
      // The bone under the pointer shows its name.
      const overNode = overHandle ? null : pickMovementNode(pickable, x, y), nextNode = overNode?.node.ObjectId ?? null;
      if (nextNode !== nodeHoverId) { nodeHoverId = nextNode; invalidate(); }
      canvas.style.cursor = overHandle || p.workplaneEnabled && ['move', 'rotate', 'scale'].includes(p.transformMode) || p.transformMode === 'scale' && p.selectedNodeIds?.length ? viewportCursor('work', p.transformMode) : overNode ? 'pointer' : viewportCursor(p.cameraMode, p.transformMode);
    }, { request: callback => scheduler.frames.request(callback), cancel: id => scheduler?.frames.cancel(id) });
    // The marquee box re-renders the preview; once per frame.
    let selectionMove = null;
    const selectionFrame = createFrameCoalescer(() => {
      const move = selectionMove; selectionMove = null;
      if (move && move.gesture === selectionGesture) setSelectionBox(move.box);
    }, { request: requestPreviewFrame, cancel: cancelPreviewFrame });
    // Bone transforms, POSE solves and the gesture label run once per frame with the latest point.
    let nodeMove = null;
    const nodeFrame = createFrameCoalescer(() => {
      const move = nodeMove; nodeMove = null;
      if (move && move.gesture === nodeGesture && !nodeGesture.adjusted) applyNodeMove(move.event);
    }, { request: callback => scheduler.frames.request(callback), cancel: id => scheduler?.frames.cancel(id) });
    const applyNodeMove = event => {
      const p = latest.current;
      const rect = canvas.getBoundingClientRect(), dx = event.clientX - rect.left - nodeGesture.x, dy = event.clientY - rect.top - nodeGesture.y;
      const distance = Math.hypot(dx, dy);
      if (nodeGesture.inert) { if (distance > 5) nodeGesture.clickSelection = null; return; }
      const rotateClick = nodeGesture.mode === 'rotate' && (nodeGesture.clickSelection || nodeGesture.pose && nodeGesture.handle.free);
      if (!nodeGesture.moved && (rotateClick ? distance <= 5 : distance < 2)) return;
      if (nodeGesture.pose) {
        nodeGesture.moved = true; previewPoseGesture(nodeGesture, event, p, rect, dx, dy); invalidate(); return;
      }
      if (movementRestricted(nodeGesture.mode, p.restrictions)) { restoreGestureTracks(nodeGesture); nodeGesture.adjusted = true; invalidate(); return; }
      if (nodeGesture.selectOnMove && !nodeGesture.moved) p.onSelectNodes?.(nodeGesture.ids);
      nodeGesture.moved = true;
      if (nodeGesture.mode === 'move') {
        nodeGesture.values = moveNodeOffset(nodeGesture, event, dx, dy, pointerSensitivityValue(p.preferences?.pointerSensitivity));
        nodeGesture.amount = 0;
      } else if (nodeGesture.freeScaleDrag) {
        nodeGesture.values = movementFreeScaleValues(dx, dy, { sensitivity: pointerSensitivityValue(p.preferences?.pointerSensitivity), workplaneEnabled: nodeGesture.workplaneEnabled, workplane: nodeGesture.workplane, shiftKey: event.shiftKey });
        nodeGesture.amount = Math.max(...nodeGesture.values); nodeGesture.scaleConstrained = nodeGesture.workplaneEnabled && event.shiftKey;
      } else nodeGesture.amount = nodeGesture.mode === 'rotate'
        ? rotationAmount(nodeGesture, dx, dy, pointerSensitivityValue(p.preferences?.pointerSensitivity), event.shiftKey, event.ctrlKey)
        : movementDragAmount(nodeGesture.handle, dx, dy, nodeGesture.mode, pointerSensitivityValue(p.preferences?.pointerSensitivity));
      if (event.shiftKey && nodeGesture.mode === 'scale' && !nodeGesture.freeScaleDrag) nodeGesture.amount = Math.round(nodeGesture.amount * 20) / 20 || .05;
      restoreGestureTracks(nodeGesture);
      try {
        const transform = p.controlModel && ['move', 'rotate'].includes(nodeGesture.mode) ? applyPortraitModelTransform : applyMovementTransform;
        transform(ownedModel, nodeGesture.ids, nodeGesture.frame, nodeGesture.sequence, { mode: nodeGesture.mode, space: nodeGesture.space, rotateOnOwnAxis: nodeGesture.rotateOnOwnAxis, axis: nodeGesture.handle.axis, amount: nodeGesture.amount, values: nodeGesture.values, restPose: nodeGesture.restPose, workplaneEnabled: nodeGesture.mode === 'scale' ? nodeGesture.scaleConstrained : nodeGesture.workplaneEnabled, workplane: nodeGesture.workplane, restrictions: p.restrictions });
        if (!nodeGesture.restPose) p.onNodePosePreview?.(motionPose(ownedModel, nodeGesture.ids.at(-1), ({ move: 'Translation', rotate: 'Rotation', scale: 'Scaling' })[nodeGesture.mode], nodeGesture.frame, nodeGesture.sequence));
        const axisLabel = nodeGesture.freeScaleDrag && nodeGesture.scaleConstrained ? String(nodeGesture.workplane).toUpperCase().replace('XZ', 'ZX') : nodeGesture.handle.axis;
        setGestureLabel(`${nodeGesture.mode[0].toUpperCase() + nodeGesture.mode.slice(1)} ${axisLabel}: ${nodeGesture.amount.toFixed(2)}${nodeGesture.mode === 'rotate' ? 'Â°' : nodeGesture.mode === 'scale' ? 'Ã—' : ''}`);
      } catch (cause) { restoreGestureTracks(nodeGesture); setGestureLabel(cause.message); }
      canvas.style.cursor = viewportCursor('work', nodeGesture.mode); invalidate();
    };
    const finishNodeGesture = event => {
      rotating = false; latest.current.onCameraGestureChange?.(false); canvas.style.cursor = cursorFor(latest.current);
      if (selectionGesture?.id === event.pointerId) {
        selectionFrame.cancel(); selectionMove = null;
        const start = selectionGesture; selectionGesture = null; setSelectionBox(null); controls.enabled = true;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.type !== 'pointerup') return;
        const p = latest.current, rect = canvas.getBoundingClientRect(), end = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        if (!start.uv && !start.ctrl && !start.shift && (p.restPose || p.transformMode === 'rotate') && Math.hypot(end.x-start.x, end.y-start.y) <= 5) p.onSelectNodes?.([], { record: p.transformMode !== 'rotate' });
        if (start.uv && (!previewSelectHeld || end.x < 0 || end.y < 0 || end.x > rect.width || end.y > rect.height)) return;
        const geometry = projectPreviewGeosets(currentPosedGeosets(), camera, rect.width, rect.height);
        if (start.uv) {
          const point = Math.hypot(end.x - start.x, end.y - start.y) <= 5 ? { x: start.x, y: start.y } : end;
          p.onSelectionChange?.(selectPreviewUVCoordinates(geometry, p.selectionByGeoset || {}, start, point,
            p.previewEligibleByGeoset, p.previewSelectionMode === 'vertices', rect.width, rect.height, { grabThrough: p.previewOverlay?.grabThrough !== false }));
        } else if (start.ctrl && p.onInspectGeoset && Math.hypot(end.x - start.x, end.y - start.y) <= 5) {
          const hit = pickPreviewGeoset(geometry, end.x, end.y); if (hit) p.onInspectGeoset(hit.index);
        } else {
          p.onSelectionChange?.(selectPreviewVertices(geometry, p.selectionByGeoset || {}, start, end, p.selectableGeosets, {
            visibleOnly: p.restPose && p.mode === 'textured' && p.grabThrough === false,
            width: rect.width,
            height: rect.height,
          }));
        }
        invalidate(); return;
      }
      if (!nodeGesture || event.pointerId !== nodeGesture.id) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.type === 'pointerup') nodeFrame.flush(); else { nodeFrame.cancel(); nodeMove = null; }
      clearMoveLock(ownerWindow);
      const gesture = nodeGesture; nodeGesture = null; controls.enabled = true; canvas.style.cursor = cursorFor(latest.current); setGestureLabel('');
      posedGeometryCache = null;
      latest.current.onNodePosePreview?.(null);
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (event.type === 'pointerup' && gesture.clickSelection && !gesture.moved && !gesture.adjusted) latest.current.onSelectNodes?.(gesture.clickSelection, { record: gesture.mode === 'move' });
      if (gesture.pose) {
        const valid = poseContextValid(gesture, latest.current);
        if (event.type === 'pointercancel' || event.type === 'lostpointercapture' || !gesture.moved || gesture.adjusted || !gesture.changes?.length || !valid) restoreGestureTracks(gesture);
        else {
          try {
            const result = latest.current.onPoseCommit?.({ model: gesture.model, revision: gesture.revision, frame: gesture.frame, sequence: gesture.sequence, inputSequence: gesture.inputSequence, changes: gesture.changes, bends: gesture.bends, targets: gesture.targets,
              label: gesture.target.kind === 'bend' ? 'POSE Bend' : `POSE ${gesture.target.kind === 'body' ? 'Body' : gesture.target.kind === 'node' ? 'Object' : 'Limb'} ${gesture.mode[0].toUpperCase() + gesture.mode.slice(1)}` });
            if (result === false) restoreGestureTracks(gesture);
          } catch (cause) { restoreGestureTracks(gesture); setGestureLabel(cause.message); }
        }
        if (event.type === 'pointerup' && !gesture.moved && !gesture.adjusted && valid && gesture.clickTarget) latest.current.onPoseSelect?.(gesture.clickTarget);
        invalidate(); return;
      }
      // A snap that lands on no turn at all leaves nothing to commit.
      if (event.type !== 'pointerup' || !gesture.moved || gesture.adjusted || gesture.rotationDrag?.snapped && gesture.amount === 0 || movementRestricted(gesture.mode, latest.current.restrictions)) restoreGestureTracks(gesture);
      else {
        try { const result = latest.current.onNodeTransform?.({ mode: gesture.mode, space: gesture.space, rotateOnOwnAxis: gesture.rotateOnOwnAxis, axis: gesture.handle.axis, amount: gesture.amount, values: gesture.values, restPose: gesture.restPose, workplaneEnabled: gesture.mode === 'scale' ? gesture.scaleConstrained : gesture.workplaneEnabled, workplane: gesture.workplane, restrictions: latest.current.restrictions, time: gesture.frame, sequenceIndex: gesture.sequence, nodeIds: gesture.ids }); if (result === false) restoreGestureTracks(gesture); }
        catch (cause) { restoreGestureTracks(gesture); setError(cause.message); }
      }
      invalidate();
    };
    const cancelNodeGesture = event => {
      if (event.key === 'Escape' && latest.current.attachSourceIds?.length) {
        latest.current.onCancelAttach?.(); event.preventDefault(); event.stopImmediatePropagation(); invalidate(); return;
      }
      if (event.key === 'Escape' && selectionGesture) finishNodeGesture({ pointerId: selectionGesture.id, type: 'pointercancel', preventDefault: () => event.preventDefault(), stopImmediatePropagation: () => event.stopImmediatePropagation() });
      if (event.key === 'Escape' && nodeGesture) { finishNodeGesture({ pointerId: nodeGesture.id, type: 'pointercancel', preventDefault: () => event.preventDefault(), stopImmediatePropagation: () => event.stopImmediatePropagation() }); }
    };
    const cancelGestureCapture = event => { if (event.pointerId === nodeGesture?.id || event.pointerId === selectionGesture?.id) finishNodeGesture(event); };
    // The first click of a double-click may select the bone under an emitter
    // (Bones show by default), so cycling continues from the emitter picked last.
    let lastPickedParticle=null;
    const pickParticle=event=>{const p=latest.current;if(event.button!==0)return;if(p.onParticleSurfacePlace){const rect=canvas.getBoundingClientRect(),point=particleSurfaceAnchor(native,displayCamera||camera,rect.width,rect.height,event.clientX-rect.left,event.clientY-rect.top,p.particleAnchorId,{details:true});if(point){event.preventDefault();event.stopImmediatePropagation();p.onParticleSurfacePlace(point.position,point);}return;}if(!p.onParticlePick)return;const rect=canvas.getBoundingClientRect(),hits=pickPreviewParticles(native,displayCamera||camera,rect.width,rect.height,event.clientX-rect.left,event.clientY-rect.top,p.particleSelectedId,p.hiddenGeosets);if(hits.length){event.preventDefault();event.stopImmediatePropagation();const from=hits.some(h=>h.owner===p.particleSelectedId)?p.particleSelectedId:lastPickedParticle,current=hits.findIndex(h=>h.owner===from);lastPickedParticle=hits[(current+1)%hits.length].owner;p.onParticlePick(lastPickedParticle,hits.map(h=>h.owner));}};
    const pickFxPart=event=>{const p=latest.current;if(event.button!==0||!p.onDoubleClickGeoset||p.onParticleSurfacePlace)return;const rect=canvas.getBoundingClientRect(),geometry=projectPreviewGeosets(currentPosedGeosets(),displayCamera||camera,rect.width,rect.height),hit=pickPreviewGeoset(geometry,event.clientX-rect.left,event.clientY-rect.top);if(hit){event.preventDefault();event.stopImmediatePropagation();p.onDoubleClickGeoset(hit.index);}};
    let particlePress=null;
    const startParticleClick=event=>{if(latest.current.particlePickOnClick)particlePress={x:event.clientX,y:event.clientY,moved:false};};
    const trackParticleClick=event=>{if(particlePress&&Math.hypot(event.clientX-particlePress.x,event.clientY-particlePress.y)>=7)particlePress.moved=true;};
    // A plain click also places on the surface when a caller asks for placement (FX tattoo marks, Snap to surface).
    const pickParticleClick=event=>{if(latest.current.particlePickOnClick&&particlePress&&!particlePress.moved&&event.detail===1)pickParticle(event);};
    canvas.addEventListener('pointerdown',startParticleClick,true);canvas.addEventListener('pointermove',trackParticleClick,true);canvas.addEventListener('click',pickParticleClick,true);
    canvas.addEventListener('dblclick',pickFxPart,true);
    canvas.addEventListener('dblclick',pickParticle,true);
    // Double-click an emitter or ribbon symbol: open it in EMTR. The camera is not touched.
    const pickEmitterMarker=event=>{const p=latest.current;if(event.button!==0||!p.onOpenEmitter||p.poseConfig?.picking||modifierHeld(event,'view.orbit',p.preferences))return;const rect=canvas.getBoundingClientRect(),emitter=pickMovementNode(nodePoints.filter(point=>point.overlayKind==='particles'||point.overlayKind==='ribbons'),event.clientX-rect.left,event.clientY-rect.top,p.selectedNodeIds,13,true);
      if(emitter){event.preventDefault();event.stopImmediatePropagation();p.onOpenEmitter(emitter.node.ObjectId);}};
    canvas.addEventListener('dblclick',pickEmitterMarker,true);
    // Double-click a bone or a part of the model: its bones are selected with Focused Skeleton on.
    const pickPartBones=event=>{const p=latest.current;if(event.button!==0||modifierHeld(event,'view.orbit',p.preferences)||!p.onPartBones)return;const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top,bone=pickMovementNode(nodePoints.filter(point=>point.overlayKind==='bones'),x,y);
      if(bone){event.preventDefault();event.stopImmediatePropagation();p.onPartBones({nodeId:bone.node.ObjectId});return;}
      const geometry=projectPreviewGeosets(currentPosedGeosets(),camera,rect.width,rect.height),hit=pickPreviewGeoset(geometry,x,y);if(!hit)return;
      const points=geometry.find(geo=>geo.index===hit.index).points,distance=id=>Math.hypot(points[id].x-x,points[id].y-y);
      event.preventDefault();event.stopImmediatePropagation();p.onPartBones({geosetIndex:hit.index,vertexIndex:hit.ids.reduce((best,id)=>distance(id)<distance(best)?id:best)});};
    canvas.addEventListener('dblclick',pickPartBones,true);
    canvas.addEventListener('pointerleave', clearGizmoHover);
    // Notes come first so no other gesture sees their pointer.
    const sketchMove = event => { if (!previewSketch.drawing) return; previewSketch.move(event.getCoalescedEvents?.() || [event], canvas.getBoundingClientRect()); event.stopImmediatePropagation(); };
    const sketchEnd = event => {
      if (!previewSketch.drawing) return;
      if (event.type === 'pointerup') { previewSketch.end(projectedNodePoints); sketchClicks = 1; ownerWindow.setTimeout(() => { sketchClicks = 0; }, 400); } else previewSketch.cancel();
      controls.enabled = true; if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      event.stopImmediatePropagation();
    };
    canvas.addEventListener('pointermove', sketchMove, true); canvas.addEventListener('pointerup', sketchEnd, true); canvas.addEventListener('pointercancel', sketchEnd, true); canvas.addEventListener('lostpointercapture', sketchEnd, true);
    canvas.addEventListener('pointermove', nodePointerMove, true); canvas.addEventListener('pointerup', finishNodeGesture, true); canvas.addEventListener('pointercancel', finishNodeGesture, true); canvas.addEventListener('keydown', cancelNodeGesture, true);
    canvas.addEventListener('lostpointercapture', endShowcaseCursor);
    canvas.addEventListener('lostpointercapture', cancelGestureCapture);
    canvas.addEventListener('pointermove', poseRightMove, true); canvas.addEventListener('pointerup', finishPoseRight, true); canvas.addEventListener('pointercancel', finishPoseRight, true);
    canvas.addEventListener('pointerdown', pointerDown, true); canvas.addEventListener('wheel', applyCameraLock, true); canvas.addEventListener('pointermove', suppressAdjustedMove, true); canvas.addEventListener('pointerup', finishLeftGesture, true); canvas.addEventListener('pointercancel', finishLeftGesture, true);
    // A drag key pressed or let go redraws at once; the snap key only matters with a snap step set.
    const dragKeyChanged = event => {
      if (!isModifierKey(event.key) || !nodeGesture?.lastPointer) return;
      const last = nodeGesture.lastPointer, keys = gestureKeys(event, nodeGesture);
      if (keys.shiftKey === last.shiftKey && (keys.ctrlKey === last.ctrlKey || !nodeGesture.rotationDrag?.snap)) return;
      nodeFrame.flush(); nodeGesture.lastPointer = { ...nodeGesture.lastPointer, ...keys }; nodeMove = { gesture: nodeGesture, event: nodeGesture.lastPointer }; nodeFrame.schedule();
    };
    const previewKeyDown = event => {
      if (event.key === 'Escape' && (nodeGesture || selectionGesture)) cancelNodeGesture(event);
      if(event.key==='Shift') controls.shiftScreenDrag(event.shiftKey);
      dragKeyChanged(event);
      if (layoutKey(event)?.toLowerCase?.() === 'a' && !event.ctrlKey && !event.metaKey && !event.altKey &&
          // A checkbox keeps focus after a click but never types, so it must not block A.
          !event.target?.closest?.('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]') &&
          (!latest.current.previewSelectionMode || canvas.closest('.uv-workspace-body')?.dataset.pointerRegion === 'preview')) previewSelectHeld = true;
    };
    const previewKeyUp = event => {
      if(event.key==='Shift') controls.shiftScreenDrag(event.shiftKey);
      dragKeyChanged(event);
      if (layoutKey(event)?.toLowerCase?.() !== 'a') return;
      previewSelectHeld = false;
      if (selectionGesture?.uv) finishNodeGesture({ pointerId: selectionGesture.id, type: 'pointercancel', preventDefault() {}, stopImmediatePropagation() {} });
    };
    const previewWindowBlur = () => { previewSelectHeld = false; controls.screenDrag=null; endShowcaseCursor(); const gesture = nodeGesture || selectionGesture; if (gesture) finishNodeGesture({ pointerId: gesture.id, type: 'pointercancel', preventDefault() {}, stopImmediatePropagation() {} }); };
    const cancelPreviewCommand = event => {
      const gesture = nodeGesture || selectionGesture;
      if (!gesture) return;
      event.preventDefault();
      finishNodeGesture({ pointerId: gesture.id, type: 'pointercancel', preventDefault() {}, stopImmediatePropagation() {} });
    };
    const claimWindowKey = claim => {
      const {event,localWindow}=claim.detail;
      claim.detail.claims.push({priority:0,run:()=>holdGestureKey(claim.detail,canvas,()=>!!nodeGesture||!!selectionGesture)});
      if(event.key!=='Escape'||(event.target?.ownerDocument||document)!==ownerDocument||!canvas.getClientRects().length||localWindow&&!localWindow.contains(canvas))return;
      claim.detail.claims.push({priority:0,run:()=>{
        if(!nodeGesture&&!selectionGesture)return false;
        cancelPreviewCommand(claim);return true;
      }});
    };
    window.addEventListener('mdlxl-window-key',claimWindowKey);
    ownerWindow.addEventListener('keydown', previewKeyDown, true);
    ownerWindow.addEventListener('keyup', previewKeyUp, true);
    ownerWindow.addEventListener('blur', previewWindowBlur);
    ownerWindow.addEventListener('mdlxl-cancel-gesture', cancelPreviewCommand);
    let viewHoveredGeoset = null;
    // Hover picking projects every posed vertex; once per frame with the latest point.
    let hoverPoint = null;
    const hoverFrame = createFrameCoalescer(() => {
      const point = hoverPoint; hoverPoint = null; if (!point) return;
      const p = latest.current;
      const rect = canvas.getBoundingClientRect();
      const hit = p.highlightSelection && !nodeGesture && !selectionGesture && p.onHoverGeoset
        ? pickPreviewGeoset(projectPreviewGeosets(currentPosedGeosets(), camera, rect.width, rect.height), point.clientX - rect.left, point.clientY - rect.top)
        : null;
      const next = hit?.index ?? null;
      if (viewHoveredGeoset !== next) { viewHoveredGeoset = next; p.onHoverGeoset?.(next); }
    }, { request: requestPreviewFrame, cancel: cancelPreviewFrame });
    const hoverGeoset = event => { hoverPoint = { clientX: event.clientX, clientY: event.clientY }; hoverFrame.schedule(); };
    const leaveGeoset = () => { hoverFrame.cancel(); hoverPoint = null; if (poseHoverTarget !== null) { poseHoverTarget = null; invalidate(); } if (viewHoveredGeoset !== null) { viewHoveredGeoset = null; latest.current.onHoverGeoset?.(null); } };
    canvas.addEventListener('pointermove', hoverGeoset); canvas.addEventListener('pointerleave', leaveGeoset);
    const bounds = new THREE.Box3(), point = new THREE.Vector3();
    for (const [index, geo] of ownedModel.Geosets.entries()) if (!props.isolatedGeosets || props.isolatedGeosets.includes(index)) for (let i = 0; i < geo.Vertices.length; i += 3) bounds.expandByPoint(point.fromArray(geo.Vertices, i));
    if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 100));
    const center = bounds.getCenter(new THREE.Vector3()), boundsSize = bounds.getSize(new THREE.Vector3());
    let radius = Math.max(1, boundsSize.length() / 2);
    // fitSequenceExtent (Library browsing): frame the playing animation's own
    // extents, so hidden portrait or birth geometry does not shrink the model.
    const sequenceFit = () => {
      const p = latest.current; if (!p.fitSequenceExtent) return null;
      const sequence = ownedModel.Sequences?.[p.sequenceIndex], low = sequence?.MinimumExtent, high = sequence?.MaximumExtent;
      if (!low || !high || low.length < 3 || high.length < 3) return null;
      const a = new THREE.Vector3(low[0], low[1], low[2]), b = new THREE.Vector3(high[0], high[1], high[2]), size = b.clone().sub(a);
      if (!(size.x > 0 && size.y > 0 && size.z > 0) || !Number.isFinite(size.lengthSq())) return null;
      return { center: a.clone().add(b).multiplyScalar(.5).toArray(), radius: size.length() / 2 * 1.3, box: [a, b] };
    };
    // fitBox (Transfer): the camera distance at which the framed box itself fills the view,
    // instead of the sphere around it, so wide or tall units sit large in a small pane.
    const boxFitDistance = (box, direction, width, height) => {
      const [a, b] = box, middle = a.clone().add(b).multiplyScalar(.5), forward = direction.clone().negate();
      const points = box.points || [a.x, b.x].flatMap(x => [a.y, b.y].flatMap(y => [a.z, b.z].map(z => new THREE.Vector3(x, y, z))));
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 0, 1)).normalize(), up = new THREE.Vector3().crossVectors(right, forward).normalize();
      const tanV = Math.tan(perspective.fov * Math.PI / 360) * .8, tanH = tanV * width / height;
      let distance = 1;
      for (const at of points) {
        const corner = at.clone().sub(middle), toward = corner.dot(direction);
        distance = Math.max(distance, toward + Math.abs(corner.dot(right)) / tanH, toward + Math.abs(corner.dot(up)) / tanV);
      }
      return distance;
    };
    const fitRadius = () => {
      const p = latest.current, gridVisible = p.overlays?.grid ?? !!p.showGrid;
      if (p.previewSelectionMode || p.particleAuthoring || p.fitModel) return radius;
      return gridVisible ? Math.max(radius, gridFrameRadius(center, gridOptions(p.preferences).extent)) : radius;
    };
    function drawBackground() {
      if (backgroundCanvas.width !== canvas.width) backgroundCanvas.width = canvas.width;
      if (backgroundCanvas.height !== canvas.height) backgroundCanvas.height = canvas.height;
      const current = latest.current, appearance = viewportAppearanceOptions(current.preferences).background;
      drawPreviewBackground(backgroundCanvas.getContext('2d'), canvas.width, canvas.height, current.portraitMode ? null : backgroundState.current.image, current.portraitMode ? '#000000' : appearance.color, current.portraitMode ? { type: 'color', color: '#000000', display: 'fill', opacity: 1 } : current.backgroundUrl ? { display: 'fill', opacity: 1 } : appearance);
      nativeBackground.update(backgroundCanvas);
      const image = current.portraitMode ? null : backgroundState.current.image;
      try { solidBackground = image ? null : Array.from(backgroundCanvas.getContext('2d').getImageData(0, 0, 1, 1).data.slice(0, 3), value => value / 255); } catch { solidBackground = null; }
      if(cursorSampler){
        cursorPixels=null;
        if(!current.portraitMode&&backgroundState.current.image){
          cursorSampler.width=24;cursorSampler.height=Math.max(1,Math.min(64,Math.round(24*canvas.height/canvas.width)));
          drawPreviewBackground(cursorContext,cursorSampler.width,cursorSampler.height,backgroundState.current.image,appearance.color,current.backgroundUrl?{display:'fill',opacity:1}:appearance);
          cursorPixels=cursorContext.getImageData(0,0,cursorSampler.width,cursorSampler.height).data;
        }
        canvas.style.cursor=cursorFor(current);
        if(root.current)root.current.style.cursor=showcaseCursor(false,colorLuminance(appearance.color)<.36);
      }
    }
    function resize() {
      const rect=latest.current.pixelAligned?host.current?.getBoundingClientRect():null;
      const width = Math.max(1, rect?.width || host.current?.clientWidth || 1), height = Math.max(1, rect?.height || host.current?.clientHeight || 1), pixelRatio = latest.current.showcase ? graphicsOptions(latest.current.preferences).pixelRatio : viewportPixelRatio(graphicsOptions(latest.current.preferences), ownerWindow.devicePixelRatio);
      const pixelHeight = Math.round(height * pixelRatio), pixelWidth = portraitHasFrame(latest.current) && !portraitComposition(latest.current) ? Math.round(pixelHeight * PORTRAIT_ASPECT) : Math.round(width * pixelRatio);
      // Assigning even the same dimensions clears WebGL's visible surface.
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      gl.viewport(0, 0, canvas.width, canvas.height);
      perspective.aspect = portraitHasFrame(latest.current) ? PORTRAIT_ASPECT : width / height; perspective.updateProjectionMatrix();
      const aspect = portraitHasFrame(latest.current) ? PORTRAIT_ASPECT : width / height;
      const half = orthographicHalfHeight(radius, aspect);
      ortho.left = -half * aspect; ortho.right = -ortho.left; ortho.top = half; ortho.bottom = -half; ortho.updateProjectionMatrix();
      updatePortraitProjection(); drawBackground(); reportProjectionView();
      scheduler?.resize();
    }
    function updatePortraitProjection() {
      if (portraitComposition(latest.current)) {
        const crop = portraitCompositionRect(canvas.width,canvas.height);
        perspective.setViewOffset(crop.width,crop.height,-crop.x,-crop.y,canvas.width,canvas.height);
        if (camera === ortho) {
          const height = orthographicHalfHeight(radius,PORTRAIT_ASPECT), factor = canvas.height / crop.height;
          ortho.top = height * factor; ortho.bottom = -ortho.top;
          ortho.right = height * factor * canvas.width / canvas.height; ortho.left = -ortho.right; ortho.updateProjectionMatrix();
        }
      } else if (!latest.current.showcase && perspective.view?.enabled) perspective.clearViewOffset();
    }
    function setView(next) {
      state.appliedView = next;
      const previous = camera;
      camera = next === 'perspective' ? perspective : ortho;
      if (next === 'orthographic') { camera.position.copy(previous.position); camera.quaternion.copy(previous.quaternion); camera.up.copy(previous.up); }
      else if (next !== 'perspective') {
        applyViewPreset(camera, next, controls.target, fitRadius() * 4);
      }
      controls.object = camera; controls.enableRotate = true;
      if (state.portraitActive) { controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI; }
      controls.update(); reportProjectionView(); invalidate();
      if (state.portraitActive) { state.cameraDetached = true; editPause(latest.current); latest.current.onPortraitPreviewChange?.(true); }
      updatePortraitProjection();
    }
    const viewCamera = event => { if (latest.current.suspended)return;if (applyModelCamera(perspective, controls, event.detail)) { camera = perspective; state.appliedView = 'perspective'; invalidate(); } };
    window.addEventListener('mdlxl-view-camera', viewCamera);
    // fitBox: the box around the visible mesh as it is posed now (null before the first frame).
    function posedBox() {
      const nodes = native.rendererData?.nodes || [];
      if (!nodes.some(node => node?.matrix)) return null;
      const matrices = new Map(nodes.flatMap((node, index) => node?.matrix ? [[index, new THREE.Matrix4().fromArray(node.matrix)]] : [])), box = new THREE.Box3(), hidden = new Set(latest.current.hiddenGeosets || []), points = [];
      const step = Math.max(1, Math.ceil(ownedModel.Geosets.reduce((sum, geoset) => sum + geoset.Vertices.length / 3, 0) / 4000));
      ownedModel.Geosets.forEach((geoset, index) => {
        const layers = ownedModel.Materials[geoset.MaterialID]?.Layers || [];
        if (hidden.has(index) || !layers.some(layer => previewGeosetTint(ownedModel, index, layer, native.getFrame(), native.getSequence(), globalClock)[3] > .001)) return;
        const vertices = skinGeoset(geoset, matrices);
        for (let i = 0, n = 0; i < vertices.length; i += 3, n++) { box.expandByPoint(point.set(vertices[i], vertices[i + 1], vertices[i + 2])); if (n % step === 0) points.push(point.clone()); }
      });
      if (box.isEmpty()) return null;
      const result = [box.min.clone(), box.max.clone()]; result.points = points; return result;
    }
    // fitBox="rest" (Transfer compare sheet): the box around the mesh in its rest pose, with the geosets
    // shown at the start of the chosen animation. It does not depend on the moment the view first draws,
    // so views of one model frame alike however their animations have moved on. The whole box (its corners,
    // with a margin) is framed, since the animation reaches past the rest pose: crouches, lunges, the floor.
    function restBox() {
      const p = latest.current, hidden = new Set(p.hiddenGeosets || []), box = new THREE.Box3();
      const sequence = ownedModel.Sequences?.[p.sequenceIndex], frame = sequence?.Interval?.[0] ?? 0;
      ownedModel.Geosets.forEach((geoset, index) => {
        const layers = ownedModel.Materials[geoset.MaterialID]?.Layers || [];
        if (hidden.has(index) || !layers.some(layer => previewGeosetTint(ownedModel, index, layer, frame, sequence ? p.sequenceIndex : -1, frame)[3] > .001)) return;
        for (let i = 0; i + 2 < geoset.Vertices.length; i += 3) box.expandByPoint(point.fromArray(geoset.Vertices, i));
      });
      if (box.isEmpty()) return null;
      const size = box.getSize(new THREE.Vector3()); box.expandByScalar(.1 * Math.max(size.x, size.y, size.z));
      return [box.min.clone(), box.max.clone()];
    }
    // Where the selection is in the current pose: the selected vertices, or else
    // the selected bones and nodes. Model-space points [x,y,z,...].
    function selectionPoints() {
      const p = latest.current, points = [];
      const matrices = new Map((native.rendererData?.nodes || []).flatMap((node, index) => node?.matrix ? [[index, new THREE.Matrix4().fromArray(node.matrix)]] : []));
      for (const [index, ids] of Object.entries(p.selectionByGeoset || {})) {
        const geo = ownedModel.Geosets[index], list = [...(ids || [])];
        if (!geo || !list.length) continue;
        const posed = p.restPose ? geo.Vertices : skinGeoset(geo, matrices);
        for (const id of list) points.push(posed[id * 3], posed[id * 3 + 1], posed[id * 3 + 2]);
      }
      if (!points.length) for (const id of p.selectedNodeIds || []) {
        const pivot = ownedModel.PivotPoints?.[id], matrix = matrices.get(id);
        if (!pivot) continue;
        point.fromArray(pivot); if (matrix && !p.restPose) point.applyMatrix4(matrix);
        points.push(point.x, point.y, point.z);
      }
      return points;
    }
    // A close-up of points, with a little room around them.
    function pointsFit(points) {
      if (!points?.length) return null;
      const box = new THREE.Box3();
      for (let i = 0; i + 2 < points.length; i += 3) box.expandByPoint(point.set(points[i], points[i + 1], points[i + 2]));
      return { center: box.getCenter(new THREE.Vector3()).toArray(), radius: Math.max(1, radius * .04, box.getSize(new THREE.Vector3()).length() * .75), focus: true };
    }
    // points: frame these model-space points; detail.selection (Fit selection): the selection.
    // exact: the AI's pictures frame exactly these points, also when they reach past the
    // model's own size, so two models compared side by side get one scale.
    function frameGeosets(indices) {
      const matrices = new Map((native.rendererData.nodes || []).flatMap((node, index) => node?.matrix ? [[index, new THREE.Matrix4().fromArray(node.matrix)]] : []));
      bounds.makeEmpty();
      for (const index of indices) {
        const geoset = ownedModel.Geosets[index]; if (!geoset) continue;
        const vertices = skinGeoset(geoset, matrices);
        for (let i = 0; i < vertices.length; i += 3) bounds.expandByPoint(point.fromArray(vertices, i));
      }
      if (!bounds.isEmpty()) { bounds.getCenter(center); bounds.getSize(boundsSize); radius = Math.max(1, boundsSize.length() / 2); fit(); }
    }
    function fit({ initialize = false, detail, points, exact = false } = {}) {
      if (state.portraitActive || (latest.current.suspended && !initialize)) return;
      const width = Math.max(1, host.current?.clientWidth || 1), height = Math.max(1, host.current?.clientHeight || 1);
      const focus = pointsFit(points || (detail?.selection ? selectionPoints() : null));
      const effect=focus||(latest.current.particleAuthoring&&!initialize?particlePreviewBounds(native,{selectedId:latest.current.particleSelectedId,sweepRange:latest.current.particleSweepRange,camera,hiddenGeosets:latest.current.hiddenGeosets}):null||sequenceFit());
      const shared = latest.current.turnCamera?.saved, direction = shared ? new THREE.Vector3(...shared) : new THREE.Vector3(1, -1.5, .9).normalize(), fitBox = latest.current.fitBox && !focus ? (latest.current.fitBox === 'rest' && restBox()) || (!initialize && posedBox()) || effect?.box || [bounds.min.clone(), bounds.max.clone()] : null;
      const fitCenter = fitBox ? fitBox[0].clone().add(fitBox[1]).multiplyScalar(.5) : effect ? new THREE.Vector3(...effect.center) : center;
      perspective.position.copy(fitCenter).add(direction.multiplyScalar(fitBox ? boxFitDistance(fitBox, direction, width, height) : perspectiveFitDistance(effect?.radius||fitRadius(), perspective.fov, width / height)));
      controls.target.copy(fitCenter); perspective.zoom = 1; ortho.zoom = focus ? (exact ? Math.max(1, radius) / focus.radius : Math.max(1, radius / focus.radius)) : 1; resize(); setView(latest.current.view || 'perspective');
    }
    function centerShowcaseModel(crop, fullOrbit = false, horizontal = 1, vertical = 1) {
      const p=latest.current;if(!p.showcase)return;
      const x=crop?crop.x+crop.width/2:.5,y=crop?crop.y+crop.height/2:.5;
      if(p.portraitMode){
        // Reframe the authored portrait projection; its animated camera stays owned by the model.
        portraitFraming.set(x-.5,y-.5);invalidate();latest.current.onShowcaseViewChange?.();return;
      }
      // The unit is anchored to its own Z rotation axis, not the outline of
      // its weapon, glow, particles, or current animation pose. Use the fixed
      // model mid-height so centering also remains stable through an orbit.
      const anchor=new THREE.Vector3(0,0,center.z).add(turntableOffset);
      const matrices=new Map((native.rendererData?.nodes||[]).flatMap((node,index)=>node?.matrix?[[index,new THREE.Matrix4().fromArray(node.matrix)]]:[]));
      const points=[],hidden=new Set(p.hiddenGeosets||[]);
      for(let index=0;index<ownedModel.Geosets.length;index++){
        const geoset=ownedModel.Geosets[index],layers=ownedModel.Materials[geoset.MaterialID]?.Layers||[];
        if(hidden.has(index)||!layers.some(layer=>previewGeosetTint(ownedModel,index,layer,native.getFrame(),native.getSequence(),globalClock)[3]>.001))continue;
        const vertices=skinGeoset(geoset,matrices);
        for(const id of new Set(geoset.Faces))points.push(new THREE.Vector3().fromArray(vertices,id*3));
      }
      // Include the currently drawn particle/ribbon geometry, not buffer capacity
      // or future emissions. The animation pose and clocks remain untouched.
      for(const emitter of native.particlesController?.emitters||[]){
        for(const vertices of [emitter.headVertices,emitter.tailVertices])if(vertices)
          for(let i=0;i<emitter.particles.length*12;i+=3)points.push(new THREE.Vector3().fromArray(vertices,i));
      }
      for(const emitter of native.ribbonsController?.emitters||[]){
        if(emitter.vertices)for(let i=0;i<emitter.creationTimes.length*6;i+=3)points.push(new THREE.Vector3().fromArray(emitter.vertices,i));
      }
      if(points.length){
        const framing=showcaseFraming(camera,points,anchor,{crop,width:canvas.width,height:canvas.height,angle:showcaseSample?.angle||0,radius:showcaseOrbitRadius(center,boundsSize,p.showcaseRadius),fullOrbit});
        zoomEditorCamera(camera,framing.zoom);
        camera.position.addScaledVector(framing.back,framing.retreat);controls.target.addScaledVector(framing.back,framing.retreat);
      }
      camera.updateMatrixWorld();camera.updateProjectionMatrix();
      const projected=anchor.clone().project(camera);
      const dx=(x-(projected.x+1)/2)*canvas.width,dy=(y-(1-projected.y)/2)*canvas.height;
      const translation=screenPlaneTranslation(camera,anchor,canvas.width,canvas.height,dx,dy);
      if(points.length&&(horizontal!==1||vertical!==1)){
        const frame=crop||{x:0,y:0,width:1,height:1},angle=showcaseSample?.angle||0,r=showcaseOrbitRadius(center,boundsSize,p.showcaseRadius),c=Math.cos(angle),s=Math.sin(angle);
        const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion),up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
        const edgeX=horizontal===0?frame.x+1/canvas.width:frame.x+frame.width-1/canvas.width;
        const edgeY=vertical===0?frame.y+1/canvas.height:frame.y+frame.height-1/canvas.height;
        let shiftX=horizontal===0?-Infinity:Infinity,shiftY=vertical===0?Infinity:-Infinity;
        // Solve edge placement at each vertex's own depth: close weapons must
        // not skew the unit's center or make perspective alignment overshoot.
        for(const point of points){
          const world=new THREE.Vector3((point.x+r)*c-point.y*s-r,(point.x+r)*s+point.y*c,point.z),q=world.clone().project(camera);
          const movement=screenPlaneTranslation(camera,world,canvas.width,canvas.height,(edgeX-(q.x+1)/2)*canvas.width,(edgeY-(1-q.y)/2)*canvas.height);
          shiftX=horizontal===0?Math.max(shiftX,movement.dot(right)):Math.min(shiftX,movement.dot(right));
          shiftY=vertical===0?Math.min(shiftY,movement.dot(up)):Math.max(shiftY,movement.dot(up));
        }
        if(horizontal!==1)translation.addScaledVector(right,shiftX-translation.dot(right));
        if(vertical!==1)translation.addScaledVector(up,shiftY-translation.dot(up));
      }
      // Pan both ends of the view together, preserving angle and zoom.
      camera.position.sub(translation);controls.target.sub(translation);controls.update();
      cameraChanged();
    }

    // A live UV drag replaces only the dragged geosets' arrays; skip the rest.
    // A new revision re-uploads everything, since history patches arrays in place.
    const uploadedUV = [];
    let uploadedRevision;
    function updateUV(nextModel, revisionKey) {
      const priorBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING), full = revisionKey !== uploadedRevision;
      uploadedRevision = revisionKey;
      for (let i = 0; i < ownedModel.Geosets.length; i++) {
        const next = nextModel.Geosets?.[i]?.TVertices, geo = ownedModel.Geosets[i];
        if (!next || next[0]?.length !== geo.TVertices[0]?.length) continue;
        if (!full && uploadedUV[i]?.length === next.length && next.every((uv, k) => uv === uploadedUV[i][k])) continue;
        uploadedUV[i] = next.slice();
        geo.TVertices = next.map(uv => new Float32Array(uv));
        const buffer = native.texCoordBuffer?.[i];
        if (buffer) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, geo.TVertices[0]); }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, priorBuffer); invalidate();
    }
    const setCameraPreset = (name, fit = false) => {
      camera = ortho; state.appliedView = name;
      let frameBounds = bounds;
      if (fit) {
        // Invisible effect meshes must not push the UV model away from its working view.
        const visibleBounds = new THREE.Box3(), hidden = new Set(latest.current.hiddenGeosets || []);
        for (const [index, geoset] of ownedModel.Geosets.entries()) {
          const layers = ownedModel.Materials[geoset.MaterialID]?.Layers || [];
          if (hidden.has(index) || !layers.some(layer => previewGeosetTint(ownedModel, index, layer, native.getFrame(), uvRestPose ? -1 : native.getSequence(), globalClock, false, isUVWorkingGeoset(index))[3] > .001)) continue;
          for (const id of new Set(geoset.Faces)) visibleBounds.expandByPoint(point.fromArray(geoset.Vertices, id * 3));
        }
        if (!visibleBounds.isEmpty()) frameBounds = visibleBounds;
        frameBounds.getCenter(controls.target);
      }
      applyViewPreset(camera, name, controls.target, fitRadius() * 4);
      if (fit) {
        // Fit the requested projection itself; model depth must not shrink a frontal UV view.
        const size = frameBounds.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new THREE.Vector3());
        camera.zoom = Math.min((camera.right - camera.left) / Math.max(.001, size.x), (camera.top - camera.bottom) / Math.max(.001, size.y)) / 1.15;
        camera.updateProjectionMatrix();
      }
      controls.object = camera; controls.enableRotate = true; controls.update(); reportProjectionView(); invalidate();
    };
    function enterPortrait(evaluated) {
      if (!portraitBackup) portraitBackup = { ...snapshotPreviewCamera(camera, perspective, ortho, controls), appliedView: state.appliedView, minPolarAngle: controls.minPolarAngle, maxPolarAngle: controls.maxPolarAngle };
      state.portraitActive = true; state.cameraDetached = false; latest.current.onPortraitPreviewChange?.(false); state.appliedView = 'perspective'; camera = perspective; controls.object = camera; controls.enableRotate = true;
      controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI;
      if (evaluated) applyEvaluatedModelCamera(camera, controls, evaluated, PORTRAIT_ASPECT);
      resize(); reportProjectionView(); invalidate();
    }
    function exitPortrait() {
      if (!portraitBackup) { state.portraitActive = false; resize(); return; }
      camera = restorePreviewCamera(portraitBackup, perspective, ortho, controls); state.appliedView = portraitBackup.appliedView;
      controls.minPolarAngle = portraitBackup.minPolarAngle; controls.maxPolarAngle = portraitBackup.maxPolarAngle;
      portraitBackup = null; state.portraitActive = false; controls.update(); resize(); reportProjectionView(); invalidate();
    }
    const cameraView = () => editorCameraSnapshot(camera, controls.target, perspective, portraitComposition(latest.current) ? portraitCompositionRect(canvas.width,canvas.height).height / canvas.height : 1);
    const cameraStarted = () => {
      const p = latest.current;
      if (!p.portraitMode || !state.portraitActive) return;
      cameraGestureStart = { position: camera.position.clone(), target: controls.target.clone(), snapshot: cameraView() };
      state.cameraEditing = true; state.cameraDetached = true; editPause(p);
    };
    const cameraEnded = () => {
      endShowcaseCursor();
      const p = latest.current, started = cameraGestureStart; cameraGestureStart = null;
      if (!started || !p.portraitMode || !state.portraitActive) { state.cameraEditing = false; return; }
      // Keep the navigated projection unchanged. Set Current View converts it
      // back to WC3 camera units exactly once.
      state.cameraEditing = false;
      const next = cameraView();
      if (JSON.stringify(next) !== JSON.stringify(started.snapshot)) p.onPortraitPreviewChange?.(true);
      reportProjectionView(); invalidate();
    };
    controls.addEventListener('start', cameraStarted); controls.addEventListener('end', cameraEnded);
    const state = { native, controls, particleAuthor, particleSourceModel:rendererModel, globalPreview:globalPreviewId !== null, updateParticles: (source,field,id)=>{if(particleAuthor)particleAuthor.updateSource(source,field,id);else updateParticlePreview(native,source);invalidate();}, redraw: () => invalidate(), updateNodeTracks: list => { for (const item of list) { const node = ownedModel.Nodes[item.id]; if (node) node[item.property] = item.track; } invalidate(); }, updateKeys: list => { for (const item of list) if (item.geosetAnim !== undefined) { const animation = ownedModel.GeosetAnims?.[item.geosetAnim]; if (animation) animation[item.property] = item.track; } state.updateNodeTracks(list.filter(item => item.geosetAnim === undefined)); posedGeometryCache = null; forgetParticleSweep(native); if (emitterScrub) { emitterScrub.clear(); rescrub = true; } }, setView, setCameraPreset, fit, resize, updateUV, drawBackground, enterPortrait, exitPortrait, portraitActive: false, cameraEditing: false, cameraDetached: false, cameraView, refreshCursor: () => { canvas.style.cursor = cursorFor(latest.current); }, setCameraAngles: values => { if (state.portraitActive || latest.current.suspended) return; if (setEditorCameraAngles(camera, controls.target, values)) { controls.update(); cameraChanged(); } } }; runtime.current = state; state.applyCameraLock = applyCameraLock;
    observer = new ownerWindow.ResizeObserver(resize); observer.observe(host.current);
    const saved = cameraMemory.current || latest.current.cameraHandoff?.current;
    // UV edits may rebuild geometry/materials, but never own the user's view.
    // Preserve the active projection as well as its orbit, pan and zoom; an
    // angled/standard projection need not equal the outer editor's view prop.
    let glideFrame = 0;
    const glideSaved = saved && latest.current.glideCamera;
    if (saved && (latest.current.preserveCameraView || latest.current.cameraHandoff?.current === saved)) {
      camera = restorePreviewCamera(saved, perspective, ortho, controls);
      state.appliedView = latest.current.view || saved.view; resize(); reportProjectionView();
    } else if (glideSaved) {
      camera = restorePreviewCamera(saved, perspective, ortho, controls);
      state.appliedView = latest.current.view || saved.view; resize(); reportProjectionView();
      // Browsing models: keep the viewing direction and glide to frame the new
      // model instead of snapping. Grabbing the camera stops the glide.
      // glideKey: rebuilding the same model (edits, isolation) keeps the camera still.
      const glideKey = latest.current.glideKey, newModel = glideKey === undefined || glideKey !== glidedKey.current; glidedKey.current = glideKey;
      if (latest.current.glideCamera && newModel && camera === perspective) {
        const width = Math.max(1, host.current?.clientWidth || 1), height = Math.max(1, host.current?.clientHeight || 1);
        const fromTarget = controls.target.clone(), fromPosition = perspective.position.clone();
        const direction = fromPosition.clone().sub(fromTarget); if (direction.lengthSq() < 1e-6) direction.set(1, -1.5, .9); direction.normalize();
        // The destination is read on the first frame, when the new model's
        // animation choice has arrived with it.
        let toTarget = null, toPosition = null, began = 0;
        const duration = 450;
        const step = now => {
          if (disposed) return;
          if (!toTarget) {
            const framing = sequenceFit(); toTarget = framing ? new THREE.Vector3(...framing.center) : center.clone();
            toPosition = toTarget.clone().addScaledVector(direction, perspectiveFitDistance(framing?.radius || fitRadius(), perspective.fov, width / height)); began = now;
          }
          const t = Math.min(1, (now - began) / duration), ease = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          controls.target.lerpVectors(fromTarget, toTarget, ease); perspective.position.lerpVectors(fromPosition, toPosition, ease);
          controls.update(); invalidate();
          if (t < 1) glideFrame = requestPreviewFrame(step);
        };
        const stopGlide = () => { cancelPreviewFrame(glideFrame); controls.removeEventListener('start', stopGlide); };
        controls.addEventListener('start', stopGlide);
        glideFrame = requestPreviewFrame(step);
      }
    } else {
      fit({ initialize: true });
      if (saved && saved.view === view) { camera = restorePreviewCamera(saved, perspective, ortho, controls); reportProjectionView(); }
      // The first browsed model is framed again once its animation choice has arrived.
      else if (latest.current.glideCamera) { glidedKey.current = latest.current.glideKey; glideFrame = requestPreviewFrame(() => { if (!disposed) fit(); }); }
      // fitBox: frame the posed mesh once its first frame is drawn (a new model only; rebuilds keep the camera).
      // A view that joins a shared camera with joinKeepsView takes it as it is: framing here would move the others.
      else if (latest.current.fitBox && !(latest.current.compareCamera?.joinKeepsView && latest.current.compareCamera.saved)) {
        let tries = 0;
        const stopRefit = () => { cancelPreviewFrame(glideFrame); controls.removeEventListener('start', stopRefit); };
        const refit = () => { if (disposed) return; if (posedBox() || ++tries > 120) { stopRefit(); fit(); return; } glideFrame = requestPreviewFrame(refit); };
        controls.addEventListener('start', stopRefit); glideFrame = requestPreviewFrame(refit);
      }
    }
    if (latest.current.portraitMode) enterPortrait(evaluateModelCamera(model, model?.Cameras?.[latest.current.portraitCameraIndex], latest.current.time, sequenceIndex, latest.current.time));
    const compareCamera = latest.current.compareCamera;
    if (compareCamera) { if (compareCamera.saved) receiveCamera(compareCamera.saved); else compareCamera.saved = snapshotCamera(); compareCamera.listeners.add(receiveCamera); compareRegistered = true; }
    const turnCamera = latest.current.turnCamera;
    if (turnCamera) { if (turnCamera.saved) receiveTurn(turnCamera.saved); else turnCamera.saved = viewDirection(); turnCamera.listeners.add(receiveTurn); turnRegistered = true; }
    const checker = new Uint8ClampedArray(8 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const value = ((x >> 1) + (y >> 1)) % 2 ? 135 : 90; checker.set([value, value, value, 255], (y * 8 + x) * 4); }
    const assets = textureAssets instanceof Map ? textureAssets : new Map(Object.entries(textureAssets || {}));
    const normalized = new Map([...assets].map(([path, asset]) => [pathKey(path), asset]));
    const failures = []; let missing = 0;
    setEventWarnings([]);
    const eventPreview = createEventPreview({ gl, model:ownedModel, modelPath:props.modelPath, textureAssets, textureFromAsset, invalidate, onWarnings:setEventWarnings });
    const soundPreview = createEventSoundPreview({ model:ownedModel, modelPath:props.modelPath, onWarning:message => setEventWarnings(previous => [...previous,message]) });
    const effectSwitches = () => {
      const p=latest.current, grouped=p.overlays?.events!==undefined, objects=!p.vanilla&&objectSwitches(p.overlays);
      // MDLxL Movement: the Objects switch (Emitters ticked) plays the real particles and ribbons.
      const enabled=!p.vanilla && p.editorDisplayMode==='bones' ? false : objects ? objects.particles : !p.vanilla && grouped?p.overlays.particles:p.showParticles??graphics.particles;
      return {particles:enabled,ribbons:enabled};
    };
    const nodeEffects = installNodeEffectControls(native,effectSwitches,invalidate);
    Object.assign(state,{nodeEffects,eventPreview,soundPreview});
    if (particlesEnabled && (ownedModel.ParticleEmitters?.length || ownedModel.ParticleEmitterPopcorns?.length)) failures.push('Sprite particles and ribbons are previewed. External model / Popcorn effects are preserved but need a Warcraft effects renderer.');
    let texturesReady = false;
    const jobs = ownedModel.Textures.map(async (info,textureId) => {
      if (!info.Image || info.ReplaceableId === 1 || info.ReplaceableId === 2) return;
      if (clayPixels.has(info.Image)) { native.setTextureImageData(info.Image, [new ImageData(new Uint8ClampedArray([...clayPixels.get(info.Image), 255]), 1, 1)]); return; }
      // A deterministic placeholder also prevents absent samplers in HD materials.
      native.setTextureImageData(info.Image, [new ImageData(graphics.textures ? checker.slice() : new Uint8ClampedArray(8 * 8 * 4).fill(255), 8, 8)]);
      if (!graphics.textures) return;
      const normalizedPath = pathKey(info.Image);
      const asset = normalized.get(normalizedPath) || normalized.get(normalizedPath.split('\\').at(-1));
      if (!asset) { missing++; return; }
      let texture;
      try {
        texture = await textureFromAsset(asset, info); if (disposed) return;
        if (texture.image?.data) {
          const image = texture.image; native.setTextureImageData(info.Image, [new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)]);
        } else native.setTextureImage(info.Image, texture.image);
        if(latest.current.particleAuthoring||latest.current.onParticlePick)rememberParticlePicture(native,textureId,texture,info.Flags);
        improveNativeTexture(gl, native, info.Image, graphics);
      } catch (cause) { failures.push(`${info.Image}: ${cause.message}`); }
      finally { texture?.dispose(); if (!disposed) invalidate(); }
    });
    const texturePromise = Promise.all(jobs).then(() => { texturesReady = true; if (!disposed) setWarnings([...(missing ? [`${missing} textures unresolved · load the model's texture files`] : []), ...failures]); });
    let reportAt = performance.now(), activeSequence = -99, externalFrame, reportedFrame, lastPlaying = false, globalClock = 0, playbackStopped = false;
    let showcaseSample, recordingSink = null;
    let footprintTime = 0, footprintSegment = 0, footprintRangeKey = '';
    const color = new THREE.Color(), cameraQuaternion = new THREE.Quaternion();
    function setPreviewFrame(frame) {
      native.setFrame(frame);
      if (activeSequence === timelineSequenceIndex && timelineSequenceIndex >= 0) {
        // Upstream setFrame selects the first saved sequence containing a time.
        // Keep the private reel active even when it overlaps a saved sequence.
        native.rendererData.animation = timelineSequenceIndex;
        native.rendererData.animationInfo = ownedModel.Sequences[timelineSequenceIndex];
        native.rendererData.frame = frame;
      }
    }
    function useAuthoredSequenceInterval(frame) {
      if (activeSequence !== timelineSequenceIndex || timelineSequenceIndex < 0) return activeSequence;
      if (globalPreviewId !== null) return timelineSequenceIndex;
      const authored = localSequenceAtFrame(ownedModel, frame, timelineSequenceIndex);
      const index = authored >= 0 ? authored : timelineSequenceIndex;
      native.rendererData.animation = index;
      native.rendererData.animationInfo = ownedModel.Sequences[index];
      native.rendererData.frame = frame;
      return index;
    }
    // View AI work: a finished AI step replays here, in this preview's own frame. Only the
    // editor's own preview (aiFollow) takes part.
    const replayPoint = new THREE.Vector3(), replayFinal = new Map(), replayFinalUV = new Map();
    let replayMatrices = null;
    const replayPose = () => replayMatrices ||= new Map((native.rendererData?.nodes || []).flatMap((node, index) => node?.matrix ? [[index, new THREE.Matrix4().fromArray(node.matrix)]] : []));
    const replayUpload = (buffer, values) => { if (!buffer) return; const prior = gl.getParameter(gl.ARRAY_BUFFER_BINDING); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, values); gl.bindBuffer(gl.ARRAY_BUFFER, prior); };
    const replayStage = latest.current.aiFollow ? createReplayStage({
      kind: 'preview', host: hostElement, posed: true,
      target: () => ({ documentId: latest.current.aiDocument, revision: latest.current.revision }),
      size: () => ({ width: canvas.width, height: canvas.height }),
      source: () => { if (disposed || !scheduler) return null; render(performance.now(), 0); return canvas; },
      viewports: () => {
        const view = camera, width = canvas.width, height = canvas.height;
        view.updateMatrixWorld();
        return [{ x: 0, y: 0, width, height, key: view.matrixWorldInverse.elements.join() + '|' + view.projectionMatrix.elements.join() + '|' + width + 'x' + height,
          project(px, py, pz, out) { replayPoint.set(px, py, pz).project(view); if (!(replayPoint.z >= -1 && replayPoint.z <= 1)) return false; out[0] = (replayPoint.x + 1) * width / 2; out[1] = (1 - replayPoint.y) * height / 2; return true; } }];
      },
      geometry: {
        count: () => ownedModel.Geosets.length,
        length: index => ownedModel.Geosets[index]?.Vertices.length ?? -1,
        write(index, rest) {
          const geoset = ownedModel.Geosets[index]; if (!geoset) return false;
          if (!replayFinal.has(index)) replayFinal.set(index, Float32Array.from(geoset.Vertices));
          geoset.Vertices.set(rest); if (!native.softwareSkinning) replayUpload(native.vertexBuffer?.[index], geoset.Vertices);
          posedGeometryCache = null; return true;
        },
        uv(index, sets) {
          const geoset = ownedModel.Geosets[index], uv = geoset?.TVertices?.[0]; if (!uv || !sets[0] || sets[0].length !== uv.length) return false;
          if (!replayFinalUV.has(index)) replayFinalUV.set(index, Float32Array.from(uv));
          uv.set(sets[0]); replayUpload(native.texCoordBuffer?.[index], uv); return true;
        },
        restore() {
          for (const [index, vertices] of replayFinal) { const geoset = ownedModel.Geosets[index]; if (geoset?.Vertices.length !== vertices.length) continue; geoset.Vertices.set(vertices); if (!native.softwareSkinning) replayUpload(native.vertexBuffer?.[index], geoset.Vertices); }
          for (const [index, uv] of replayFinalUV) { const own = ownedModel.Geosets[index]?.TVertices?.[0]; if (own?.length !== uv.length) continue; own.set(uv); replayUpload(native.texCoordBuffer?.[index], own); }
          replayFinal.clear(); replayFinalUV.clear(); posedGeometryCache = null; invalidate();
        },
      },
      displayed: (index, rest) => { const geoset = ownedModel.Geosets[index]; return geoset ? skinGeoset(rest ? { ...geoset, Vertices: rest } : geoset, replayPose()) : null; },
      nodePoint: (id, at) => { const matrix = id != null && replayPose().get(id); return matrix ? replayPoint.fromArray(at).applyMatrix4(matrix).toArray() : at; },
      blocked: () => !!nodeGesture,
      invalidate,
    }) : null;
    function render(now, delta, { captureOnly = false } = {}) {
      if (disposed) return;
      const p = latest.current;
      replayMatrices = null;
      if (!captureOnly) replayStage?.begin(now);
      const viewingBillboards = previewBillboarding(p);
      if (viewingBillboards !== billboardPreview) {
        for (const { node, flags } of billboardNodes) node.Flags = viewingBillboards ? flags : flags & ~120;
        billboardPreview = viewingBillboards;
        resetPreviewEffects(native);
      }
      if (hoverTool !== p.transformMode) { hoverTool = p.transformMode; clearGizmoHover(); }
      if (nodeGesture?.pose && !poseContextValid(nodeGesture, p)) finishNodeGesture({ pointerId: nodeGesture.id, type: 'pointercancel', preventDefault() {}, stopImmediatePropagation() {} });
      const sharedGlobals = !p.showcase && p.syncPlayback && Number.isFinite(p.playbackGlobalTime);
      let showcaseNext;
      if (p.showcase) {
        showcaseNext = p.showcase.sample(captureOnly ? 0 : delta);
        p.sequenceIndex = showcaseNext.sequenceIndex; p.time = showcaseNext.frame;
      }
      const selected = p.restPose ? 0 : p.sequenceIndex < 0 && timelineSequenceIndex >= 0 ? timelineSequenceIndex : Math.max(0, Math.min(ownedModel.Sequences.length - 1, p.sequenceIndex ?? 0));
      const sequence = ownedModel.Sequences[selected];
      // Restrict playback only. Keep the authored sequence interval for evaluation,
      // so the focus edges never change interpolation partners or model data.
      const range = p.playbackRange;
      const focus = !p.restPose && p.sequenceIndex >= 0 && range?.[1] > sequence.Interval[0] && range?.[0] < sequence.Interval[1] ? range : null;
      const start = focus ? Math.max(sequence.Interval[0], focus[0]) : sequence.Interval[0];
      const end = focus ? Math.min(sequence.Interval[1], focus[1]) : sequence.Interval[1];
      const sequenceChanged = activeSequence !== selected;
      if (sequenceChanged && !p.showcase) { native.setSequence(selected); activeSequence = selected; }
      // A previous All-line frame is left configured with its authored local
      // interval for rendering. Restore the private reel before advancing so
      // playback can cross sequence gaps without looping at a local endpoint.
      if (selected === timelineSequenceIndex && timelineSequenceIndex >= 0) {
        native.rendererData.animation = timelineSequenceIndex;
        native.rendererData.animationInfo = sequence;
      }
      const userSeek = !p.showcase && (p.syncPlayback ? p.seekId !== externalSeek || (!sharedGlobals && p.time < externalFrame) : (p.time !== externalFrame && Math.abs((p.time || 0) - (reportedFrame ?? -Infinity)) > 1 || p.playSeek !== externalPlaySeek));
      externalSeek = p.seekId; externalPlaySeek = p.playSeek;
      if (sequenceChanged || userSeek || p.playing && !lastPlaying) playbackStopped = false;
      const scrubEffects = !!emitterScrub && !p.showcase && !p.syncPlayback && !p.restPose && globalPreviewId === null && effectSwitches().particles;
      const replay = rescrub && !p.playing; if (!p.playing) rescrub = false;
      if (!p.showcase && (sequenceChanged || userSeek || replay)) {
        // On the All line the replay starts where the animation under the playhead starts.
        const scrubFrame = Math.min(end, Math.max(start, p.time ?? start)), scrubSequence = selected === timelineSequenceIndex ? localSequenceAtFrame(ownedModel, scrubFrame, timelineSequenceIndex) : selected;
        if (scrubEffects && !p.playing && scrubSequence >= 0) emitterScrub.seek(scrubSequence, scrubFrame);
        else { emitterScrub?.clear(); resetPreviewEffects(native); }
      }
      const requestedSeek = p.syncPlayback ? sequenceChanged || userSeek || (!sharedGlobals && !p.playbackRunning) : sequenceChanged || userSeek || !p.playing || !lastPlaying;
      if (!p.showcase && (nodeGesture || requestedSeek)) {
        const frame = p.restPose ? start : nodeGesture?.frame ?? Math.min(end, Math.max(start, p.time ?? start));
        setPreviewFrame(frame); globalClock = sharedGlobals ? p.playbackGlobalTime : frame;
        // The pinned upstream renderer exposes no public global-sequence seek.
        // Synchronize its existing clock array so timeline scrubbing and the
        // editable skeleton agree on the same global pose.
        const clocks = native.rendererData?.globalSequencesFrames;
        if (clocks) for (let i = 0; i < (ownedModel.GlobalSequences?.length || 0); i++) {
          const duration = ownedModel.GlobalSequences[i]; if (duration > 0) clocks[i] = ((globalClock % duration) + duration) % duration;
        }
      }
      externalFrame = p.time; lastPlaying = p.playing;
      let playback = p.syncPlayback ? { frame: Math.min(end, Math.max(start, p.time ?? start)), elapsed: requestedSeek ? 0 : sharedGlobals ? Math.max(0,p.playbackGlobalTime-globalClock) : Math.max(0, Math.min(end,p.time)-native.getFrame()), finished: false } : previewPlaybackStep([start, end], native.getFrame(), p.playing && !p.restPose && !nodeGesture && !playbackStopped && !captureOnly ? scalePlaybackDelta(delta, p.playbackSpeed) : 0, p.loop !== false);
      const dt = p.showcase ? 0 : playback.elapsed;
      globalClock = sharedGlobals ? p.playbackGlobalTime : globalClock + dt;
      const updateNative = (step, globalFrame = globalClock) => {
        // OptimizeXL supplies one continuous clock for both views. Seed the
        // clock before update, which advances it before evaluating nodes and
        // effects. Preserve the wrap remainder the upstream increment drops.
        if (sharedGlobals) for (let i = 0; i < (ownedModel.GlobalSequences?.length || 0); i++) {
          const duration = ownedModel.GlobalSequences[i];
          if (duration > 0) native.rendererData.globalSequencesFrames[i] = ((globalFrame % duration) + duration) % duration - step;
        }
        if(latest.current.particleAuthoring)withParticleRandom(particleRandom,()=>native.update(step));else native.update(step);
      };
      controls.update();
      displayCamera = camera;
      if (p.showcase && !p.portraitMode) {
        // The model origin is the rotation axis. Radius adds an explicit path;
        // the navigated camera and its projection remain exactly as placed.
        displayCamera = setShowcaseOrbitCamera(camera, turntableCamera, showcaseNext.angle,
          showcaseOrbitRadius(center, boundsSize, p.showcaseRadius), turntableRotation, turntableOffset);
      }
      // Paused billboard previews may draw only once per orbit gesture. Supply
      // this camera before evaluating bones, not after their matrices are built.
      if (hasBillboardedNodes && !p.portraitMode) {
        cameraQuaternion.copy(displayCamera.quaternion).multiply(billboardCameraCorrection);
        native.setCamera(displayCamera.position.toArray(), cameraQuaternion.toArray());
      }
      const scrubCamera = () => ({ cameraPosition:displayCamera.position.toArray(), cameraQuaternion:scrubQuaternion.copy(displayCamera.quaternion).multiply(billboardCameraCorrection).toArray(), hiddenIds:p.hiddenParticleIds });
      if (emitterScrub?.active && (p.playing || !scrubEffects)) {
        // Playback carries on from the replayed effects at the paused frame.
        if (scrubEffects && !emitterScrub.show({ ...scrubCamera(), budgetMs:50 })) resetPreviewEffects(native);
        emitterScrub.clear();
      }
      let poseSequence = selected;
      try {
        // Narrow particle/ribbon visibility windows must survive a slow frame.
        // Substep effects during long frames rather than jumping over their keys.
        if (p.showcase) {
          showcaseTravelRate = showcaseNext?.effectTail ? 0 : showcaseNext?.speed ?? 1;
          showcaseSample = advanceShowcaseModel(native, ownedModel, showcaseNext, showcaseSample);
          activeSequence = selected; globalClock = showcaseSample.globalTime;
        } else if(particleAuthor) {
          particleAuthor.setHiddenIds(p.hiddenParticleIds);
          const quaternion=displayCamera.quaternion.clone().multiply(billboardCameraCorrection);
          const status=particleAuthor.advance({sequence:selected,frame:p.time??start,seek:sequenceChanged||userSeek,elapsed:captureOnly?0:delta,playing:p.playing&&!captureOnly,animationRate:Math.max(0,(p.playbackSpeed??100)/100),fxRate:Math.max(0,(p.particleFxSpeed??p.playbackSpeed??100)/100),linked:p.particleLinked!==false,loop:p.loop!==false,range:[start,end],cameraPosition:displayCamera.position.toArray(),cameraQuaternion:quaternion.toArray()});
          globalClock=status.global;playback={frame:status.frame,elapsed:0,finished:false};
          const statusKey=String(status.busy)+':'+(status.error||'');if(statusKey!==particleStatusKey){particleStatusKey=statusKey;p.onParticleStatus?.(status);}
          if(status.ended&&p.playing)p.onPlayingChange?.(false);
          if(status.busy)invalidate();
        } else if (dt > 0) {
          let remaining = dt;
          while (remaining > 1e-7) {
            if (native.getFrame() >= end) setPreviewFrame(start);
            const step = Math.min(particlesEnabled && dt > 33 ? 20 : remaining, remaining, end - native.getFrame());
            if (!(step > 0)) break;
            updateNative(step, globalClock - remaining + step); remaining -= step;
          }
        } else updateNative(0);
        if (!p.showcase && playback.finished) {
          playbackStopped = true; setPreviewFrame(start); globalClock = start; resetPreviewEffects(native);
          const clocks = native.rendererData?.globalSequencesFrames;
          if (clocks) for (let i = 0; i < (ownedModel.GlobalSequences?.length || 0); i++) { const duration = ownedModel.GlobalSequences[i]; if (duration > 0) clocks[i] = start % duration; }
          updateNative(0);
        } else if (!p.showcase && Math.abs(native.getFrame() - playback.frame) > 1e-5) { setPreviewFrame(playback.frame); updateNative(0); }
        // View AI work: the changed span plays once, on screen only (the timeline's frame stays).
        const replayFrame = captureOnly ? null : replayStage?.frame();
        if (replayFrame != null && replayStage.sequence() === selected && !p.playing && !p.showcase && !p.restPose && !nodeGesture && !particleAuthor) { setPreviewFrame(Math.min(end, Math.max(start, replayFrame))); updateNative(0); }
        else if (emitterScrub?.active && !p.playing && !nodeGesture && !emitterScrub.show({ ...scrubCamera(), budgetMs:captureOnly ? Infinity : 5 })) invalidate();
        poseSequence = useAuthoredSequenceInterval(native.getFrame());
        const footprintInterval = poseSequence === selected ? [start,end] : ownedModel.Sequences[poseSequence]?.Interval;
        const footprintKey = `${poseSequence}:${footprintInterval?.join(':')}:${!!p.restPose}:${globalPreviewId}`;
        if (sequenceChanged || userSeek || playback.finished || nodeGesture || footprintKey !== footprintRangeKey) {
          footprintTime = Math.max(0,native.getFrame() - (footprintInterval?.[0] ?? 0)); footprintSegment++; footprintRangeKey = footprintKey;
        } else footprintTime += dt;
        // Keep an unwrapped animation clock: a loop creates new prints while old
        // prints continue aging. Pauses retain this clock; deliberate seeks reset it.
        const footprintPlayback = p.showcase ? undefined : {motionSeconds:footprintTime/1000,clipTime:footprintTime,speed:1,segment:footprintSegment,interval:footprintInterval,loop:p.loop !== false};
        if (poseSequence !== selected) updateNative(0);
        if (applyRestPoseMatrices(native.rendererData, p.restPose) && p.wiggleNodeIds?.length) applyWiggleMatrices(native.rendererData, ownedModel, p.wiggleNodeIds, now / 1000, camera);
        if (dt === 0 && !captureOnly) nodeEffects.advancePaused(delta);
        soundPreview.update({ frame:native.getFrame(), sequenceIndex:poseSequence, globalTime:globalClock, playing:!!p.playing && !p.restPose, seek:sequenceChanged || userSeek },(!p.vanilla && objectSwitches(p.overlays)?.sounds) ?? p.overlays?.sounds ?? false);
        // frameKey: isolated parts are framed once per key. Edits, rebuilds,
        // seeks and animation changes keep the user's camera.
        const reframe = p.frameKey === undefined || p.frameKey !== framedKey.current;
        if (p.isolatedGeosets && (sequenceChanged || userSeek) && reframe) {
          framedKey.current = p.frameKey;
          frameGeosets(p.isolatedGeosets);
        }
        if (p.portraitMode && !state.cameraEditing && !state.cameraDetached) {
          const evaluated = evaluateModelCamera(p.model, p.model?.Cameras?.[p.portraitCameraIndex], native.getFrame(), poseSequence, globalClock);
          if (evaluated) {
            const view = p.showcasePortraitFrame === false ? {...evaluated,fieldOfView:evaluated.fieldOfView / Math.max(.5,Number(p.showcasePortraitZoom || 100)/100)} : evaluated;
            applyEvaluatedModelCamera(camera, controls, view, portraitHasFrame(p) ? PORTRAIT_ASPECT : canvas.width/canvas.height);
            if(p.showcase){
              if(!portraitHasFrame(p)&&(portraitFraming.x||portraitFraming.y))camera.setViewOffset(canvas.width,canvas.height,-portraitFraming.x*canvas.width,-portraitFraming.y*canvas.height,canvas.width,canvas.height);
              else if(camera.view?.enabled)camera.clearViewOffset();
            }
          }
        } else if (!p.portraitMode) {
          const clipRadius = modelClipRadius(ownedModel, center, radius);
          updateDepthClipping(camera, center, clipRadius, gridDepthExtent(center, gridOptions(p.preferences).extent));
        }
        updatePortraitProjection(); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
        // Depth changes belong to the real projection, never to orbit framing.
        if (p.showcase) {
          displayCamera.projectionMatrix.copy(camera.projectionMatrix);
          displayCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        }
        cameraQuaternion.copy(displayCamera.quaternion).multiply(billboardCameraCorrection);
        native.setCamera(displayCamera.position.toArray(), cameraQuaternion.toArray());
        native.setTeamColor(nativeTeamColor(p.teamColor || DEFAULT_TEAM_COLOR));
        native.setLightPosition(p.showcase ? displayLight().normalize().multiplyScalar(radius*10).add(center).toArray() : cameraLeftLight(camera, controls.target, radius).position.toArray());
        const background = new THREE.Color(p.portraitMode ? '#000000' : visualOptions(p.preferences).background).convertLinearToSRGB();
        const backdrop = !p.portraitMode || p.showcase, clear = backdrop && solidBackground || [background.r, background.g, background.b];
        modelSmoothing.prepare(graphicsOptions(p.preferences).antialias, canvas.width, canvas.height);
        gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(clear[0], clear[1], clear[2], 1); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (backdrop && !solidBackground) nativeBackground.draw();
        if (!captureOnly) presentation.draw(camera, p.preferences, p.workplane, p.overlays?.grid ?? !!p.showGrid, center, radius, bounds.min.z, { gridOnly: true, showAxes: p.showAxes ?? p.overlays?.axes ?? !!p.showGrid });
        modelSmoothing.beginModel();
        const wireframe = !captureOnly && (p.mode === 'wireframe' || p.mode === 'vertices');
        if (wireframe) gl.colorMask(false, false, false, false);
        try {
          native.render(displayCamera.matrixWorldInverse.elements, displayCamera.projectionMatrix.elements, { wireframe: false, useEnvironmentMap: p.shaded !== false && graphics.lighting });
          if (p.onCollisionStage) {
            const key = [native.getFrame(), p.collisionSelectedId, p.collisionMovePlane, JSON.stringify(p.collisionShapes), canvas.width, canvas.height, ...displayCamera.matrixWorldInverse.elements, ...displayCamera.projectionMatrix.elements].join(':');
            if (key !== collisionReportKey) {
              collisionReportKey = key;
              p.onCollisionStage(collisionStageSnapshot(native, displayCamera, canvas.clientWidth, canvas.clientHeight, p.collisionShapes, p.collisionSelectedId, p.collisionMovePlane));
            }
          }
          if(p.onParticleStage){
            // A paused view may draw only once after a seek, edit or camera change.
            // Publish that pose immediately; playback still uses the normal report rate.
            const reportKey=p.playing?'':[native.getFrame(),p.particleSelectedId,p.particleLiveRevision,particleStatusKey,canvas.width,canvas.height,...displayCamera.matrixWorldInverse.elements,...displayCamera.projectionMatrix.elements].join(':');
            if(now-particleReportAt>60||reportKey!==particleReportKey||p.particleStageMarks!==particleReportMarks){particleReportAt=now;particleReportKey=reportKey;particleReportMarks=p.particleStageMarks;const stageBox=canvas.getBoundingClientRect();p.onParticleStage(particleStageSnapshot(native,displayCamera,stageBox.width,stageBox.height,p.particleSelectedId,false,{sweepRange:p.particleSweepRange,anchorId:p.particleAnchorId,marks:p.particleStageMarks}));}
          }
        }
        finally { gl.colorMask(true, true, true, true); }
        if (wireframe && !p.vanilla) {
          native.particlesController?.render(displayCamera.matrixWorldInverse.elements,displayCamera.projectionMatrix.elements);
          native.ribbonsController?.render(displayCamera.matrixWorldInverse.elements,displayCamera.projectionMatrix.elements);
        }
        if (!p.vanilla || !wireframe) eventPreview.render({ frame:native.getFrame(), sequenceIndex:poseSequence, globalTime:globalClock, playback:p.showcase?showcaseSample:undefined, footprintPlayback, camera:displayCamera, teamColor:p.teamColor, bloodSteps:p.vanilla ? true : p.editorDisplayMode==='bones' ? false : objectSwitches(p.overlays)?.events ?? p.overlays?.events ?? particlesEnabled, spawn:p.vanilla || particlesEnabled, travel:!p.restPose && globalPreviewId === null });
        modelSmoothing.resolve();
        if (!captureOnly && !p.portraitMode) presentation.draw(camera, p.preferences, p.workplane, false, center, radius, bounds.min.z, { platformOnly: true });
      } catch (cause) { setError(`Warcraft preview error: ${cause.message}`); return false; }
      if (!captureOnly) {
      if (p.showCollisionSpheres) {
        if (!collisionCanvas) { collisionCanvas = ownerDocument.createElement('canvas'); collisionCanvas.dataset.collisionOverlay = ''; collisionCanvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:30'; hostElement.appendChild(collisionCanvas); }
        prepareOverlayCanvas(collisionCanvas,canvas.width,canvas.height);
        drawCollisionShapes(collisionCanvas.getContext('2d'),collisionStageSnapshot(native,camera,canvas.width,canvas.height,ownedModel.CollisionShapes,null));
      } else if (collisionCanvas) { collisionCanvas.remove(); collisionCanvas=null; }
      const overlayOptions = { ...previewOverlayOptions(p.overlays, p.showNodes, p.editorDisplayMode, p.vanilla), vanilla:p.vanilla, preferences: p.preferences, workplane: p.workplane };
      if (p.poseConfig?.picking) { overlayOptions.bones = true; overlayOptions.helpers = true; overlayOptions.nodes = true; overlayOptions.lights = true; overlayOptions.attachments = true; }
      overlayOptions.selectableGeosets = p.selectableGeosets ?? [];
      overlayOptions.visibleGeosets = p.visibleGeosets;
      overlayOptions.grid = false;
      overlayOptions.normals ||= !!p.showNormals;
      overlayOptions.selectionByGeoset = p.selectionByGeoset;
      if (p.restPose) overlayOptions.boneVertexColors = boneVertexHighlights(ownedModel, p.selectedNodeIds || []);
      overlayOptions.selectedGeoset = p.selectedGeoset;
      overlayOptions.wires ||= p.mode === 'wireframe' || p.mode === 'vertices';
      overlayOptions.showHiddenWires = p.mode === 'wireframe' || p.mode === 'vertices';
      overlayOptions.showHiddenVertices = p.mode === 'wireframe' || p.mode === 'vertices' || p.mode === 'influence' || viewportAppearanceOptions(p.preferences).xrayVertices || p.mode === 'textured' && p.grabThrough === true;
      overlayOptions.vertices ||= p.mode === 'vertices';
      let poseMatrices;
      const getPoseMatrices = () => poseMatrices ||= new Map((native.rendererData?.nodes || []).flatMap((node, index) => node?.matrix ? [[index, new THREE.Matrix4().fromArray(node.matrix)]] : []));
      const hidden = new Set(p.hiddenGeosets || []);
      const presentationGuides = p.presentation === 'preview' && previewOverlaySettings(p.previewOverlay).mode !== 'none';
      const drawsGeometry = presentationGuides || overlayOptions.normals || overlayOptions.wires || overlayOptions.vertices || Object.values(p.selectionByGeoset || {}).some(ids => ids.length || ids.size);
      const needsGeometry = drawsGeometry || p.onSelectionChange || p.onSelectNodes || p.onInspectGeoset || p.onDoubleClickGeoset || p.onPartBones || p.highlightSelection && p.onHoverGeoset;
      // Posing every point costs the most while playing. When nothing is drawn from it, it waits until a click
      // or hover asks (currentPosedGeosets), at most once per shown frame.
      posedGeosetsLater = null;
      const posePoints = () => {
        const cacheable = !p.playing && !nodeGesture && !hasBillboardedNodes && !(p.restPose && p.wiggleNodeIds?.length);
        const cacheKey = `${native.getFrame()}:${poseSequence}:${globalClock}:${!!p.restPose}:${!!overlayOptions.normals}`;
        if (!cacheable || posedGeometryCache?.key !== cacheKey || posedGeometryCache?.uvDomain !== p.previewEligibleByGeoset) {
          const geosets = ownedModel.Geosets.flatMap((geo, index) => (isUVWorkingGeoset(index) || sampleGeosetAnimation(ownedModel, index, native.getFrame(), poseSequence, globalClock).alpha > .001) ? [{ index, faces: geo.Faces, vertices: skinGeoset(geo, getPoseMatrices()), normals: overlayOptions.normals && geo.Normals?.length === geo.Vertices.length ? skinGeosetNormals(geo, getPoseMatrices()) : null }] : []);
          posedGeometryCache = cacheable ? { key: cacheKey, geosets, uvDomain: p.previewEligibleByGeoset } : null;
          posedGeosets = geosets.filter(geo => !hidden.has(geo.index));
        } else posedGeosets = posedGeometryCache.geosets.filter(geo => !hidden.has(geo.index));
      };
      if (!needsGeometry) posedGeosets = [];
      else if (drawsGeometry) posePoints();
      else { posedGeosets = null; posedGeosetsLater = posePoints; }
      const hovered = p.hoveredGeoset == null ? null : ownedModel.Geosets[p.hoveredGeoset];
      if (hovered) {
        if (!hoverCanvas) { hoverCanvas=ownerDocument.createElement('canvas'); hoverCanvas.dataset.geosetOverlay=''; hoverCanvas.style.cssText='position:absolute;z-index:10;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(hoverCanvas); }
        if (hoverCanvas.width !== canvas.width) hoverCanvas.width = canvas.width;
        if (hoverCanvas.height !== canvas.height) hoverCanvas.height = canvas.height;
        const matrices=getPoseMatrices();
        const highlight = viewportAppearanceOptions(p.preferences).geosetHighlight;
        const referenceOnly = p.visibleGeosets?.has(p.hoveredGeoset) && !p.selectableGeosets?.has(p.hoveredGeoset);
        drawGeosetHighlight(hoverCanvas.getContext('2d'),hovered.Faces,skinGeoset(hovered,matrices),camera,canvas.width,canvas.height,referenceOnly && highlight.type === 'wire-vertices' ? { ...highlight, type: 'wire' } : highlight);
      } else if (hoverCanvas) { hoverCanvas.remove(); hoverCanvas=null; }
      if (drawsGeometry) {
        if (!geometryCanvas) { geometryCanvas = ownerDocument.createElement('canvas'); geometryCanvas.dataset.geometryOverlay = ''; geometryCanvas.style.cssText = 'position:absolute;z-index:20;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(geometryCanvas); }
        if (geometryCanvas.width !== canvas.width) geometryCanvas.width = canvas.width;
        if (geometryCanvas.height !== canvas.height) geometryCanvas.height = canvas.height;
        if (presentationGuides) drawPresentationOverlay(geometryCanvas.getContext('2d'), posedGeosets, camera, canvas.clientWidth, canvas.clientHeight, p.previewOverlay, canvas.width / Math.max(1, canvas.clientWidth));
        else drawPreviewGeometryOverlay(geometryCanvas.getContext('2d'), posedGeosets, camera, canvas.clientWidth, canvas.clientHeight, overlayOptions, center, radius, canvas.width / Math.max(1, canvas.clientWidth));
      } else if (geometryCanvas) { geometryCanvas.remove(); geometryCanvas = null; }
      if (p.overlays?.cameras ?? p.showCameras) {
        if (!cameraCanvas) { cameraCanvas = ownerDocument.createElement('canvas'); cameraCanvas.dataset.cameraOverlay = ''; cameraCanvas.style.cssText = 'position:absolute;z-index:30;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(cameraCanvas); }
        if (cameraCanvas.width !== canvas.width) cameraCanvas.width = canvas.width;
        if (cameraCanvas.height !== canvas.height) cameraCanvas.height = canvas.height;
        drawModelCameraOverlay(cameraCanvas.getContext('2d'), ownedModel, camera, canvas.clientWidth, canvas.clientHeight, canvas.width / Math.max(1, canvas.clientWidth), native.getFrame(), poseSequence, globalClock, radius, visualOptions(p.preferences).node, p.portraitMode ? PORTRAIT_ASPECT : 4 / 3);
      } else if (cameraCanvas) { cameraCanvas.remove(); cameraCanvas = null; }
      const selectedControls = !!p.onNodeTransform && !!p.selectedNodeIds?.length && ['move', 'rotate', 'scale'].includes(p.transformMode), poseVisible = !!p.poseConfig?.enabled && !p.restPose;
      if (overlayOptions.bones || overlayOptions.helpers || overlayOptions.boneLines || overlayOptions.nodes || overlayOptions.attachments || overlayOptions.particles || overlayOptions.ribbons || overlayOptions.sounds || overlayOptions.events || overlayOptions.lights || selectedControls || poseVisible) {
        if (!connectorCanvas) { connectorCanvas = ownerDocument.createElement('canvas'); connectorCanvas.dataset.connectorOverlay = ''; connectorCanvas.style.cssText = 'position:absolute;z-index:15;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(connectorCanvas); }
        if (connectorCanvas.width !== canvas.width) connectorCanvas.width = canvas.width;
        if (connectorCanvas.height !== canvas.height) connectorCanvas.height = canvas.height;
        if (!nodeCanvas) { nodeCanvas = ownerDocument.createElement('canvas'); nodeCanvas.dataset.nodeOverlay = ''; nodeCanvas.style.cssText = 'position:absolute;z-index:40;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(nodeCanvas); }
        if (nodeCanvas.width !== canvas.width) nodeCanvas.width = canvas.width;
        if (nodeCanvas.height !== canvas.height) nodeCanvas.height = canvas.height;
        const width = canvas.clientWidth, height = canvas.clientHeight;
        const projectedNodes = projectMovementNodes(markerModel, native.getFrame(), poseSequence, camera, width, height, globalClock, getPoseMatrices(),p.vanilla)
          .filter(point=>!p.vanilla || !p.cleanAnimationPreview || point.overlayKind!=='particles' || p.selectedNodeIds?.includes(point.node.ObjectId));
        projectedNodePoints = projectedNodes;
        const focusHighlights = overlayOptions.focusedBoneMarkers && !(poseVisible && !p.poseConfig.picking) ? boneHighlightColors(projectedNodes, p.selectedNodeIds) : null;
        nodePoints = visibleMovementPoints(projectedNodes, overlayOptions, focusHighlights);
        const selectedPoint = projectedNodes.find(point => point.node.ObjectId === p.selectedNodeIds?.at(-1));
        if (selectedControls && selectedPoint && !nodePoints.includes(selectedPoint)) nodePoints.push(selectedPoint);
        const controllerAppearance = viewportAppearanceOptions(p.preferences).controllers;
        poseHandles = poseVisible ? projectPoseHandles(markerModel, p.poseConfig, native.getFrame(), movementSequence(p, native.getFrame()), camera, width, height, globalClock, new Set(nodePoints.map(point => point.node.ObjectId)), controllerAppearance, p.transformMode) : [];
        const limb = !p.poseConfig?.picking && poseHandles.find(handle => handle.visible && !handle.hidden && handle.key === p.poseConfig?.target?.key && handle.kind === 'endpoint' && handle.x >= 0 && handle.x <= width && handle.y >= 0 && handle.y <= height);
        if (limb && p.onPosePin && !p.suspended) {
          if (!pinButton) {
            pinButton = ownerDocument.createElement('button'); pinButton.type = 'button'; pinButton.dataset.posePin = ''; pinButton.className = 'pose-pin';
            const icon = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
            icon.setAttribute('viewBox', '0 0 16 16'); icon.setAttribute('aria-hidden', 'true'); path.setAttribute('d', posePinPath); icon.appendChild(path);
            pinButton.append(icon, ownerDocument.createElement('span'));
            pinButton.addEventListener('pointerdown', event => event.stopPropagation());
            pinButton.addEventListener('click', event => {
              event.stopPropagation(); const current = latest.current, key = pinButton?.dataset.key;
              if (!key || nodeGesture) return;
              const frame = Math.round(native.getFrame());
              editPause(current); current.onTimeChange?.(frame);
              current.onPosePin?.(key, frame, movementSequence(current, frame));
            });
            hostElement.appendChild(pinButton);
          }
          if (pinButton.dataset.key !== limb.key) { pinPlacement = null; pinOffset = null; }
          const name = limb.label.toLowerCase();
          pinButton.dataset.key = limb.key; pinButton.setAttribute('aria-label', `Pin selected ${name}`);
          if (pinButton.dataset.style !== controllerAppearance.pinStyle) { pinPlacement = null; pinOffset = null; pinButton.dataset.style = controllerAppearance.pinStyle; }
          pinButton.setAttribute('aria-pressed', String(limb.pinned));
          pinButton.title = limb.pinned ? `Pinned ${name}. Click to release it.` : `Pin this ${name} in place while moving the body.`;
          const pinText = limb.pinned ? 'Pinned' : 'Pin';
          if (pinButton.lastChild.textContent !== pinText) pinButton.lastChild.textContent = pinText;
          pinButton.hidden = !!nodeGesture;
        } else if (pinButton) { pinButton.remove(); pinButton = null; pinPlacement = null; pinOffset = null; }

        updateRevealStrip(poseVisible && !p.poseConfig.picking ? (p.poseConfig.hidden || []).flatMap(id => { const handle = poseHandles.find(item => item.hidden && poseHandleKey(item) === id); return handle ? [{ id, label: handle.label }] : []; }) : [], width, controllerAppearance.symbolSet);
        for (const handle of poseHandles) handle.hovered = poseTargetStamp(poseHandleTarget(handle)) === poseHoverTarget;
        // Method marks (Transfer: Copy / Match / a warning per part) ride on a limb's end handle; `dotsOnly` keeps its bend handle out.
        const marks = p.poseConfig?.marks;
        if (runtime.current) runtime.current.poseHandles = poseHandles; // read by the hidden app checks (test hook)
        if (marks) for (const handle of poseHandles) { handle.mark = handle.kind === 'endpoint' ? marks[handle.key] : undefined; if (p.poseConfig.dotsOnly && handle.kind === 'bend') handle.quiet = true; }
        const activePose = poseHandles.find(handle => handle.selected);
        const active = activePose || nodePoints.find(point => point.node.ObjectId === p.selectedNodeIds?.at(-1));
        const handleMode = p.transformMode || 'rotate', workplaneHidesHandles = p.workplaneEnabled && ['move', 'scale'].includes(handleMode);
        // An elbow/knee turns about its joint, so its rings sit there.
        let handleAnchor = activePose?.kind === 'bend' && handleMode === 'rotate' && activePose.joint?.world ? { ...activePose, ...activePose.joint, unitsPerPixel: activePose.unitsPerPixel } : active;
        if (active && !activePose && handleMode === 'rotate' && p.rotateOnOwnAxis) {
          const ownCenter = movementBoneVertexCenter(ownedModel, active.node.ObjectId, getPoseMatrices());
          if (ownCenter) {
            const screen = ownCenter.center.clone().project(camera);
            handleAnchor = { ...active, world: ownCenter.center, x: (screen.x + 1) * width / 2, y: (1 - screen.y) * height / 2, visible: screen.z >= -1 && screen.z <= 1 };
          }
        }
        const handleRestricted = activePose ? activePose.kind === 'bend' && handleMode === 'scale' || movementRestricted((activePose.kind === 'endpoint' || poseNodeControl(markerModel, p.poseConfig, poseHandleTarget(activePose), handleMode).joints.length > 0) && handleMode === 'move' || activePose.kind === 'bend' ? 'rotate' : handleMode, p.restrictions) : movementRestricted(handleMode, p.restrictions);
        nodeHandles = (activePose ? p.onPoseCommit : p.onNodeTransform) && (activePose || p.vanilla || p.restPose || !active || movementKindEditable(active.overlayKind)) && (!p.restPose || handleMode === 'move') && !workplaneHidesHandles && !handleRestricted && ['move', 'rotate', 'scale'].includes(handleMode) && (p.restPose || (activePose ? movementSequence : nodeEditSequence)(p, Math.round(native.getFrame())) >= 0) ? movementAxisHandles(handleAnchor, camera, width, height, radius, handleMode === 'rotate' ? p.transformSpace || 'world' : 'world', handleMode, controllerAppearance) : [];
        // Workplane on: Rotate keeps the one handle of the workplane's own axis.
        if (p.workplaneEnabled && handleMode === 'rotate') nodeHandles = workplaneRotateHandles(nodeHandles, p.workplane);
        if (pinButton && limb && !pinButton.hidden) {
          // Hold still under the pointer. Keyboard focus keeps the same side
          // of the limb, while still following camera pan/zoom.
          const held = pinPlacement && pinButton.matches(':hover') ? pinPlacement : null;
          const position = held ? { x: Math.max(4, Math.min(width - pinButton.offsetWidth - 4, held.x)), y: Math.max(4, Math.min(height - pinButton.offsetHeight - 4, held.y)) } : movementPinPosition(limb, nodeHandles, width, height, pinButton.offsetWidth, pinButton.offsetHeight, poseHandles, pinOffset);
          pinButton.style.left = `${position.x}px`; pinButton.style.top = `${position.y}px`;
          pinPlacement = position; pinOffset = { x: position.x - limb.x, y: position.y - limb.y };
        }
        if (!nodeHandles.length && gizmoHoverAxis !== null) clearGizmoHover();
        const activeAxis = nodeGesture?.rotationDrag?.lever || nodeGesture?.handle?.axis || gizmoHoverAxis;
        const focusedPose = poseVisible && !p.poseConfig.picking && overlayOptions.focusedBoneLines;
        const poseSkeleton = focusedPose ? projectPoseSkeleton(projectedNodes, poseHandles, p.poseConfig) : null;
        const markerOptions = { ...overlayOptions, activeAxis, preferences: p.preferences, ...(poseVisible && !p.poseConfig.picking ? { boneHighlights: poseSkeletonHighlights(projectedNodes, markerModel, p.poseConfig), focusedBoneMarkers: false } : {}), ...(focusedPose ? { boneLines: false, bones: false } : {}), modelRadius:radius, wireframeMarkers: p.mode === 'wireframe' || p.mode === 'vertices' || p.mode === 'influence' || !!p.markersOnTop, occludedMarkerEdges: p.mode === 'solid' || p.mode === 'textured' };
        rigMarkers.draw(camera, projectedNodes, p.selectedNodeIds || [], markerOptions);
        drawBoneConnectors(connectorCanvas.getContext('2d'), projectedNodes, p.selectedNodeIds || [], camera, width, height, canvas.width / Math.max(1, width), { ...markerOptions, preferences: p.preferences });
        drawMovementOverlay(nodeCanvas.getContext('2d'), projectedNodes, p.selectedNodeIds || [], activePose ? [] : rotationDisplayHandles(nodeHandles, nodeGesture?.rotationDrag), width, height, canvas.width / Math.max(1, width), { ...markerOptions, boneLines: false, glMarkers: true, nodeLabels: p.nodeLabels, hoverNodeId: nodeGesture || p.attachSourceIds?.length ? null : nodeHoverId });
        if (focusHighlights) drawPivotCrosses(nodeCanvas.getContext('2d'), projectedNodes, focusHighlights, camera, width, height, canvas.width / Math.max(1, width));
        const pingAge = posePing ? ownerWindow.performance.now() - posePing.started : 1200;
        const ping = poseVisible && p.poseConfig.crosshair !== false && !p.poseConfig?.picking && pingAge < 1200 ? posePing : null;
        nodeCanvas.dataset.poseBlockers = JSON.stringify(ping?.targets || []);
        nodeCanvas.dataset.poseSkeleton = String(poseSkeleton?.length || 0);
        drawPoseOverlay(nodeCanvas.getContext('2d'), p.poseConfig?.picking ? [] : poseHandles, canvas.width / Math.max(1, width), ping && { targets: ping.targets, age: pingAge }, controllerAppearance, poseSkeleton);
        const shownRotation = nodeGesture?.inert ? null : nodeGesture?.rotationDrag;
        if (activePose) drawMovementGizmo(nodeCanvas.getContext('2d'), rotationDisplayHandles(nodeHandles, shownRotation), canvas.width / Math.max(1, width), activeAxis, controllerAppearance);
        drawGizmoRotationFeedback(nodeCanvas.getContext('2d'), shownRotation, canvas.width / Math.max(1, width));
        nodeCanvas.dataset.activeHandle = activeAxis || '';
        nodeCanvas.dataset.rotationFeedback = shownRotation ? `${shownRotation.axisName || ''} ${shownRotation.degrees}` : '';
        nodeCanvas.dataset.rotationMode = shownRotation ? shownRotation.circle ? 'circle' : 'line' : '';
        nodeCanvas.dataset.rotationPivot = shownRotation?.circle ? `${shownRotation.pivot.x},${shownRotation.pivot.y}` : '';
        nodeCanvas.dataset.rotationSign = shownRotation?.circle ? String(shownRotation.sign) : '';
        nodeCanvas.dataset.rotationDirection = shownRotation?.tangent ? `${shownRotation.tangent.x},${shownRotation.tangent.y}` : '';
        if (ping) invalidate();
        // inspectIds: one joint path; inspectPaths: several (Transfer marks taken parts), in inspectColor; inspectThin draws those thinner.
        const inspected = poseVisible ? [[p.poseConfig.inspectIds, controllerAppearance.skeleton, false], ...(p.poseConfig.inspectPaths || []).map(path => [path, p.poseConfig.inspectColor || controllerAppearance.skeleton, !!p.poseConfig.inspectThin])].filter(([path]) => path?.length) : [];
        if (inspected.length) {
          const context = nodeCanvas.getContext('2d'), ratio = canvas.width / Math.max(1, width); context.save(); context.scale(ratio, ratio);
          for (const [path, color, thin] of inspected) {
            const joints = path.map(id => projectedNodes.find(point => point.node.ObjectId === id)).filter(point => point?.visible);
            context.lineWidth = thin ? 1 : 2; context.strokeStyle = color; context.beginPath(); joints.forEach((joint, i) => { if (i) context.lineTo(joint.x, joint.y); else context.moveTo(joint.x, joint.y); }); context.stroke();
            for (const joint of joints) { context.beginPath(); context.arc(joint.x, joint.y, thin ? 5 : 9, 0, Math.PI * 2); context.stroke(); }
          }
          context.restore();
        }
        if (p.attachSourceIds?.length) drawAttachGuide(nodeCanvas.getContext('2d'), projectedNodes, p.attachSourceIds, attachPointer, canvas.width / Math.max(1, width), now, visualOptions(p.preferences).helperSize, boneDisplayOptions(p.preferences).hoverNames);
      } else { if (pinButton) { pinButton.remove(); pinButton = null; } updateRevealStrip([], 0); nodePoints = []; nodeHandles = []; if (gizmoHoverAxis !== null) clearGizmoHover(); poseHandles = []; if (nodeCanvas) { nodeCanvas.remove(); nodeCanvas = null; } if (connectorCanvas) { connectorCanvas.remove(); connectorCanvas = null; } }
      }
      // Motion path (Movement): the curve each chosen joint draws through the animation, sampled
      // from this preview's own tracks so it follows a drag live; sampled again only when they change.
      let motionOverlay = [];
      if (p.motionPathIds?.length && !p.restPose) {
        const frame = native.getFrame(), sequence = movementSequence(p, Math.round(frame)), inputs = sequence >= 0 ? motionPathInputs(ownedModel, p.motionPathIds) : null;
        if (!inputs) motionPathCache = null;
        else if (!motionPathCache || motionPathCache.sequence !== sequence || !sameInputs(motionPathCache.inputs, inputs)) motionPathCache = { sequence, inputs, ...motionPaths(ownedModel, sequence, p.motionPathIds) };
        if (motionPathCache) { const marker = motionPathMarker(motionPathCache.frames, frame); motionOverlay = motionPathCache.paths.filter(path => path.points.length > 1).map(path => ({ points: path.points, motion: true, width: 3, alpha: .95, marker })); }
      } else motionPathCache = null;
      const pathOverlays = motionOverlay.length ? [...(p.overlayPaths || []), ...motionOverlay] : p.overlayPaths;
      // Motion arcs (Transfer): model-space polylines over the view, through the live camera.
      if (pathOverlays?.length) {
        if (!pathCanvas) { pathCanvas = ownerDocument.createElement('canvas'); pathCanvas.dataset.pathOverlay = ''; pathCanvas.style.cssText = 'position:absolute;z-index:41;inset:0;width:100%;height:100%;pointer-events:none'; hostElement.appendChild(pathCanvas); }
        if (pathCanvas.width !== canvas.width) pathCanvas.width = canvas.width;
        if (pathCanvas.height !== canvas.height) pathCanvas.height = canvas.height;
        const pw = canvas.clientWidth, ph = canvas.clientHeight, context = pathCanvas.getContext('2d'), point = new THREE.Vector3();
        context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, pathCanvas.width, pathCanvas.height); context.setTransform(pathCanvas.width / Math.max(1, pw), 0, 0, pathCanvas.width / Math.max(1, pw), 0, 0);
        const screen = value => { point.set(value[0], value[1], value[2]).project(camera); return point.z > 1 ? null : [(point.x + 1) / 2 * pw, (1 - point.y) / 2 * ph]; };
        const motionColor = visualOptions(p.preferences).motionPath;
        for (const path of pathOverlays) {
          context.strokeStyle = context.fillStyle = path.motion ? motionColor : path.color; context.lineWidth = path.width || 2; context.setLineDash(path.dash || []); context.globalAlpha = path.alpha ?? 1;
          context.beginPath(); let open = false;
          for (const value of path.points) { const xy = screen(value); if (!xy) { open = false; continue; } if (open) context.lineTo(xy[0], xy[1]); else { context.moveTo(xy[0], xy[1]); open = true; } }
          context.stroke(); context.setLineDash([]);
          const at = path.marker != null && path.points[path.marker] && screen(path.points[path.marker]);
          if (at) { context.beginPath(); context.arc(at[0], at[1], (path.width || 2) + 2.5, 0, Math.PI * 2); context.fill(); }
        }
        context.globalAlpha = 1;
      } else if (pathCanvas) { pathCanvas.remove(); pathCanvas = null; }
      { const shown = Math.round(native.getFrame()); previewSketch.draw(p, camera, canvas.clientWidth, canvas.clientHeight, canvas.width / Math.max(1, canvas.clientWidth), shown, movementSequence(p, shown)); }
      if (!captureOnly && playback.finished) { reportAt = now; reportedFrame = start; p.onTimeChange?.(start); p.onPlayingChange?.(false); }
      else if (!captureOnly && p.playing && !playbackStopped && now - reportAt > 32) { reportAt = now; reportedFrame = native.getFrame(); p.onTimeChange?.(reportedFrame); }
      layerAPI.current?.draw(showcaseSample?.globalTime || 0, {time:showcaseSample?.presentationTime || 0,enabled:!!p.showcase?.recording || !!p.showcasePlaying});
      if (!captureOnly && recordingSink) recordingSink(showcaseSample?.presentationTime || 0);
      if (!captureOnly) { replayMatrices = null; replayStage?.end(); }
    }
    const unwatchContext = watchContextLoss(canvas, () => { scheduler?.dispose(); setError('The graphics context was lost. Reopen this preview to restore it.'); });
    scheduler = state.scheduler = createRenderScheduler({ render,
      continuous: () => {
        return replayStage?.active() || nodeEffects.active || eventPreview.active || !!latest.current.showcase?.playing || !!latest.current.attachSourceIds?.length || !!(latest.current.restPose && latest.current.wiggleNodeIds?.length) || latest.current.playing && !latest.current.restPose && !playbackStopped;
      },
      // Electron may report an owned about:blank window as hidden during focus
      // transfer. Only the main-document preview uses hidden-tab suspension;
      // a detached preview must always be allowed to paint its first frame.
      paused: () => latest.current.suspended || (ownerDocument === document && ownerDocument.hidden && graphicsOptions(latest.current.preferences).pauseWhenHidden),
      maxFps: () => graphicsOptions(latest.current.preferences).maxFps,
      request: requestPreviewFrame,
      cancel: cancelPreviewFrame,
    });
    state.captureApi = {
      playbackClock() { return disposed?null:{frame:native.getFrame(),globalTime:globalClock,sequence:native.getSequence()}; },
      previewParticleAlpha(ids,alpha) {
        if(disposed)return;
        for(const id of ids)ownedModel.Nodes[id].Alpha=Uint8Array.from(alpha);
        invalidate();
      },
      previewMaterialLayers(index,layers) {
        if(disposed||!ownedModel.Materials[index])return;
        ownedModel.Materials[index].Layers=previewTextureLayers(layers);invalidate();
      },
      // A live fitting control re-uploads only this geoset's first UV set.
      previewGeosetUV(index,uv) {
        const geo=ownedModel.Geosets[index];
        if(disposed||!geo||geo.TVertices[0]?.length!==uv.length)return;
        geo.TVertices[0]=Float32Array.from(uv);
        const buffer=native.texCoordBuffer?.[index];
        if(buffer){const prior=gl.getParameter(gl.ARRAY_BUFFER_BINDING);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,geo.TVertices[0]);gl.bindBuffer(gl.ARRAY_BUFFER,prior);}
        invalidate();
      },
      frames: state.scheduler.frames,
      captureView() {
        if (disposed || render(performance.now(), 0) === false) throw new Error('The model viewport could not render a capture.');
        return composeViewportLayers(hostElement, canvas);
      },
      get isReady() { return !disposed && texturesReady && (!particleAuthor || particleAuthor.simulation && !particleAuthor.status.busy) && eventPreview.isReady && backgroundState.current.status === 'ready' && layerAPI.current?.isReady !== false && (!portraitHasFrame(latest.current) || portraitFrame.current.status !== 'loading'); },
      cameraView() { return state.cameraView(); },
      showcaseView() { return {camera:state.cameraView(),anchor:[0,0,center.z],radius,portraitFraming:portraitFraming.toArray(),detached:state.cameraDetached}; },
      restoreShowcaseView(saved) {
        portraitFraming.fromArray(saved.portraitFraming||[0,0]);
        if(latest.current.portraitMode&&!saved.detached){state.cameraDetached=false;invalidate();return;}
        const origin=saved.anchor||[0,0,center.z],scale=radius/(saved.radius||radius),anchor=[0,0,center.z];
        const view={...saved.camera,position:saved.camera.position.map((v,i)=>anchor[i]+(v-origin[i])*scale),target:saved.camera.target.map((v,i)=>anchor[i]+(v-origin[i])*scale)};
        camera=perspective;controls.object=camera;state.cameraDetached=true;
        applyEvaluatedModelCamera(camera,controls,view,canvas.width/canvas.height);invalidate();
      },
      invalidate() { state.scheduler.invalidate(); },
      fit(points) { fit({ points, exact: true }); },
      /** Where the POSE handles are drawn now, in view pixels (a window places its popups clear of them). */
      handlePoints() { return poseHandles.filter(handle => handle.visible && !handle.hidden && !handle.quiet).map(handle => ({ x: handle.x, y: handle.y })); },
      // Back to the view as the window framed it, before the user turned, zoomed or moved it.
      resetView() {
        if (disposed) return;
        const turn = latest.current.turnCamera;
        // Views that turn together (Transfer) go back to the opening direction and frame the model again.
        if (turn) { turn.saved = null; fit(); controls.update(); cameraChanged(); return; }
        const home = homeStore().home; if (!home) return;
        resettingView = true;
        try { camera = restorePreviewCamera(home, perspective, ortho, controls); resize(); reportProjectionView(); invalidate(); cameraChanged(); } finally { resettingView = false; }
      },
      frameGeosets,
      centerModel(crop) { centerShowcaseModel(crop); },
      maximalZoom(crop) { centerShowcaseModel(crop,true); },
      alignModel(crop,x,y) { centerShowcaseModel(crop,false,x,y); },
      realignModel() {
        if(!latest.current.showcase||latest.current.portraitMode)return;
        camera.up.set(0,0,1);controls.minPolarAngle=.0001;controls.maxPolarAngle=Math.PI-.0001;
        controls.update();cameraChanged();
      },
      setCameraView(view) { camera = perspective; controls.object = camera; state.cameraDetached = true; applyEvaluatedModelCamera(camera, controls, view, canvas.width / canvas.height); invalidate(); },
      modelCenter() { return center.toArray(); },
      // Canvas pixels of model-space points [x,y,z,...] in the current view, as [x,y,inFront,...].
      // The pointer's ray in model space, for a window that drags something of its own in the view (Transfer's aim).
      ray(clientX, clientY) {
        const rect = canvas.getBoundingClientRect(), raycaster = new THREE.Raycaster();
        camera.updateMatrixWorld();
        raycaster.setFromCamera(new THREE.Vector2((clientX - rect.left) / Math.max(1, rect.width) * 2 - 1, -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1), camera);
        return { origin: raycaster.ray.origin.toArray(), direction: raycaster.ray.direction.toArray() };
      },
      project(points) {
        const out = new Float32Array(points.length), point = new THREE.Vector3();
        camera.updateMatrixWorld();
        for (let i = 0; i < points.length; i += 3) {
          point.set(points[i], points[i + 1], points[i + 2]).project(camera);
          out[i] = (point.x + 1) / 2 * canvas.width; out[i + 1] = (1 - point.y) / 2 * canvas.height; out[i + 2] = point.z >= -1 && point.z <= 1 ? 1 : 0;
        }
        return out;
      },
      effectDefinitions() { return eventPreview.definitions; },
      recordingDimensions({crop,maxDimension,aspect}={}) {
        resize();
        const source=portraitHasFrame(latest.current)?composePortraitCapture(canvas,portraitFrame.current.canvas,portraitComposition(latest.current)):canvas;
        return recordingDimensions(source.width,source.height,crop,maxDimension,aspect);
      },
      async prepareRecording() {
        // Prepare the animation without changing the current framing or zoom.
        latest.current.showcase?.begin(state.cameraView(), { center: center.toArray() });
        render(performance.now(), 0, { captureOnly: true });
        await new Promise(resolve => requestPreviewFrame(resolve));
        await state.captureApi.whenReady();
        backgroundState.current.animation?.pause(); layerAPI.current?.pause();
        await Promise.all([backgroundState.current.animation?.seek?.(0), layerAPI.current?.seek(0)]);
      },
      beginRecording(options = {}) {
        latest.current.showcase?.begin(state.cameraView(), { ...options, center: center.toArray() });
        recordingSink = options.onFrame || null;
        if (options.live) { backgroundState.current.animation?.resume(); layerAPI.current?.resume(); }
        else { backgroundState.current.animation?.pause(); layerAPI.current?.pause(); }
        render(performance.now(), 0); state.scheduler.sync();
      },
      freezeRecording(time) {
        recordingSink = null; latest.current.showcase?.freeze(time);
        backgroundState.current.animation?.pause(); layerAPI.current?.pause(); render(performance.now(), 0); state.scheduler.sync();
      },
      endRecording() { recordingSink = null; latest.current.showcase?.end(); backgroundState.current.animation?.resume(); layerAPI.current?.resume(); invalidate(); },
      async seekRecordingFrame(time) {
        await Promise.all([backgroundState.current.animation?.seek?.(time / 1000), layerAPI.current?.seek(time / 1000)]);
        latest.current.showcase?.seekRecording(time); drawBackground();
        if (render(performance.now(), 0, { captureOnly: true }) === false) throw Error('The animation preview could not render a recording frame.');
      },
      recordingFrame(time, options) { latest.current.showcase?.seekRecording(time); render(performance.now(), 0, { captureOnly: true }); return state.captureApi.captureFrame(options); },
      copyVisibleFrame(destination, crop) {
        const context = destination.getContext('2d');
        let source = portraitHasFrame(latest.current) ? composePortraitCapture(canvas, portraitFrame.current.canvas, portraitComposition(latest.current)) : canvas;
        if (latest.current.showcaseLayers?.length) {
          if (source === canvas) {
            const composite = layerComposite.current ||= document.createElement('canvas');
            if (composite.width !== source.width) composite.width=source.width;
            if (composite.height !== source.height) composite.height=source.height;
            composite.getContext('2d').drawImage(source,0,0); source=composite;
          }
          layerAPI.current?.paint(source.getContext('2d'),source.width,source.height,showcaseSample?.globalTime || 0,{time:showcaseSample?.presentationTime || 0,enabled:true});
        }
        const selection = cropPixels(source.width,source.height,crop);
        context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
        const fitted=containRect(selection.width,selection.height,destination.width,destination.height);
        context.fillStyle=latest.current.portraitMode?'#000000':viewportAppearanceOptions(latest.current.preferences).background.color;
        context.fillRect(0,0,destination.width,destination.height);
        context.drawImage(source,selection.x,selection.y,selection.width,selection.height,fitted.x,fitted.y,fitted.width,fitted.height);
      },
      playbackState() { return showcaseSample; },
      focusPoint(values) {
        const next = new THREE.Vector3().fromArray(values), offset = next.clone().sub(controls.target);
        perspective.position.add(offset); ortho.position.add(offset); controls.target.copy(next);
        controls.update(); invalidate();
      },
      async whenReady() {
        while (!disposed) {
          const entry = backgroundState.current, human = portraitFrame.current, layers = layerAPI.current; await Promise.all([entry.promise, texturePromise, eventPreview.ready, layers?.whenReady(), (portraitHasFrame(latest.current) || latest.current.preparePortraitFrame) ? human.promise : undefined]);
          if (disposed) break;
          if (entry === backgroundState.current && layers === layerAPI.current && (!portraitHasFrame(latest.current) || human === portraitFrame.current)) { if (entry.status === 'failed') throw entry.error; if(particleAuthor?.status.error)throw Error(particleAuthor.status.error);if(particleAuthor&&(!particleAuthor.simulation||particleAuthor.status.busy)){render(performance.now(),0,{captureOnly:true});await new Promise(resolve=>setTimeout(resolve,0));continue;}
            // The replay can finish in the first draw, before the shown particles hold its
            // sparks. Draw once more so Fit and the capture see the finished replay.
            if(particleAuthor)render(performance.now(),0,{captureOnly:true});
            return; }
        }
        throw new Error('This animation preview is no longer open.');
      },
      captureFrame({ maxDimension } = {}) {
        if (disposed) throw new Error('This animation preview is no longer open.');
        if (!texturesReady || !eventPreview.isReady) throw new Error('The model preview textures or event effects are still loading.');
        const background = backgroundState.current;
        if (background.status === 'failed') throw background.error;
        if (background.status !== 'ready') throw new Error('The selected preview background is still loading.');
        const saved = { width: canvas.width, height: canvas.height };
        const limits = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        const outsideScale = portraitComposition(latest.current) ? Math.max(saved.width,saved.height) / portraitCompositionRect(saved.width,saved.height).height : 1;
        const requestedDimension = portraitHasFrame(latest.current) && Number(maxDimension) > 0 ? Number(maxDimension) * PORTRAIT_RECT.height / HUMAN_FRAME_SIZE * outsideScale : maxDimension;
        const dimensions = captureDimensions(saved.width, saved.height, requestedDimension, Math.min(8192, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...limits));
        try {
          canvas.width = dimensions.width; canvas.height = dimensions.height; drawBackground();
          if (render(performance.now(), 0, { captureOnly: true }) === false) throw new Error('The animation preview could not render a capture.');
          const captured = composePreviewCapture(backgroundCanvas, canvas);
          const result = portraitHasFrame(latest.current) ? composePortraitCapture(captured, portraitFrame.current.canvas, portraitComposition(latest.current)) : captured;
          layerAPI.current?.paint(result.getContext('2d'),result.width,result.height,showcaseSample?.globalTime || 0,{time:showcaseSample?.presentationTime || 0,enabled:true});
          return result;
        } finally {
          canvas.width = saved.width; canvas.height = saved.height; drawBackground();
          render(performance.now(), 0); state.scheduler.invalidate();
        }
      },
    };
    latest.current.onCaptureReady?.(state.captureApi);
    ownerDocument.addEventListener('visibilitychange', scheduler.sync);
    window.addEventListener('mdlvis-frame', fit);
    // View AI work: the editor's own preview brings the part the AI works on back into view
    // when most of it is off screen. Only the preview given aiFollow listens.
    const aiFollow = event => {
      const points = event.detail?.posed;
      if (!latest.current.aiFollow || !needsFit(points, p => point.set(p[0], p[1], p[2]).project(camera).toArray())) return;
      fit({ points });
    };
    window.addEventListener('mdlxl-ai-follow', aiFollow);
    // Publish a fully drawn surface before the compositor can see the new canvas.
    render(performance.now(), 0);
    scheduler.invalidate();
    return () => {
      previewSketch.dispose();
      cameraMemory.current = portraitBackup
        ? { ...snapshotPreviewCamera(portraitBackup.camera === 'ortho' ? portraitBackup.ortho : portraitBackup.perspective, portraitBackup.perspective, portraitBackup.ortho, { target: portraitBackup.target }), view: portraitBackup.appliedView }
        : { ...snapshotPreviewCamera(camera, perspective, ortho, controls), view: state.appliedView };
      if (latest.current.cameraHandoff) latest.current.cameraHandoff.current = cameraMemory.current;
      compareCamera?.listeners.delete(receiveCamera); turnCamera?.listeners.delete(receiveTurn); collisionCanvas?.remove();
      if (nodeGesture?.pose) { restoreGestureTracks(nodeGesture); nodeGesture = null; }
      canvas.removeEventListener('lostpointercapture', cancelGestureCapture);
      canvas.removeEventListener('pointerleave', clearGizmoHover);
      disposed = true; replayStage?.dispose(); cancelPreviewFrame(glideFrame); cameraReport.cancel(); nodeFrame.cancel(); nodeHoverFrame.cancel(); nodeHoverMove = null; selectionFrame.cancel(); hoverFrame.cancel(); pinButton?.remove(); revealStrip?.remove(); canvas.removeEventListener('pointermove', poseRightMove, true); canvas.removeEventListener('pointerup', finishPoseRight, true); canvas.removeEventListener('pointercancel', finishPoseRight, true); canvas.removeEventListener('pointerdown',startParticleClick,true); canvas.removeEventListener('pointermove',trackParticleClick,true); canvas.removeEventListener('click',pickParticleClick,true); canvas.removeEventListener('dblclick',pickEmitterMarker,true); canvas.removeEventListener('dblclick',pickParticle,true); canvas.removeEventListener('dblclick',pickFxPart,true); canvas.removeEventListener('dblclick',pickPartBones,true); leaveGeoset(); canvas.removeEventListener('pointermove', hoverGeoset); canvas.removeEventListener('pointerleave', leaveGeoset); latest.current.onCaptureReady?.(null); backgroundCanvas.remove(); hoverCanvas?.remove(); connectorCanvas?.remove(); nodeCanvas?.remove(); pathCanvas?.remove(); geometryCanvas?.remove(); cameraCanvas?.remove(); scheduler.dispose(); ownerDocument.removeEventListener('visibilitychange', scheduler.sync); window.removeEventListener('mdlvis-frame', fit); window.removeEventListener('mdlxl-ai-follow', aiFollow); window.removeEventListener('mdlxl-view-camera', viewCamera); unbindScroll(); observer?.disconnect(); ownerWindow.removeEventListener('keydown', previewKeyDown, true); ownerWindow.removeEventListener('keyup', previewKeyUp, true); ownerWindow.removeEventListener('blur', previewWindowBlur); ownerWindow.removeEventListener('mdlxl-cancel-gesture', cancelPreviewCommand); window.removeEventListener('mdlxl-window-key',claimWindowKey); canvas.removeEventListener('lostpointercapture', endShowcaseCursor); canvas.removeEventListener('pointerdown', pointerDown, true); canvas.removeEventListener('wheel', applyCameraLock, true); canvas.removeEventListener('pointermove', suppressAdjustedMove, true); canvas.removeEventListener('pointerup', finishLeftGesture, true); canvas.removeEventListener('pointercancel', finishLeftGesture, true); canvas.removeEventListener('pointermove', nodePointerMove, true); canvas.removeEventListener('pointerup', finishNodeGesture, true); canvas.removeEventListener('pointercancel', finishNodeGesture, true); canvas.removeEventListener('keydown', cancelNodeGesture, true); controls.removeEventListener('change', cameraChanged); controls.removeEventListener('start', cameraStarted); controls.removeEventListener('end', cameraEnded); controls.dispose(); unwatchContext(); runtime.current = null; modelSmoothing.dispose(); rigMarkers.dispose(); presentation.dispose(); nativeBackground.dispose(); nodeEffects.dispose(); soundPreview.dispose(); eventPreview.dispose(); previewAdapter.dispose(); releasePreviewGraphics(native, gl, canvas);
    };
  }, [rendererModel, rendererRevision, textureAssets, uvRestPose, props.isolatedGeosets?.join(','), props.modelPath, graphics.anisotropy, graphics.textureFiltering, graphics.lighting, graphics.textures, timelineStart, timelineEnd, globalPreviewId]);

  useEffect(() => {
    const current = runtime.current;
    if (!current) return;
    if (!props.portraitMode) { current.exitPortrait(); return; }
    const evaluated = evaluateModelCamera(model, model?.Cameras?.[props.portraitCameraIndex], props.time, sequenceIndex, props.time);
    current.enterPortrait(evaluated);
  }, [props.portraitMode, props.portraitCameraIndex, props.portraitSnapRevision, model, rendererRevision]);
  // Context/recipe replacement rebuilds in the passive effect above. Do not apply
  // its hierarchy to the old runtime during this earlier layout-effect phase.
  useLayoutEffect(()=>{const current=runtime.current;if(props.particleLiveModel&&current?.particleSourceModel===rendererModel)current.updateParticles(props.particleLiveModel,props.particleLiveField,props.particleSelectedId);},[props.particleLiveModel,props.particleLiveRevision,rendererModel]);
  // Redraw changed motion arcs or stage handles even while paused.
  useLayoutEffect(() => { runtime.current?.redraw?.(); }, [props.overlayPaths,props.motionPathIds,props.particleStageMarks]);
  // Transfer swaps node tracks in the renderer's own copy; no WebGL rebuild per change.
  useLayoutEffect(() => { const current = runtime.current; if (props.liveNodeTracks && current?.particleSourceModel === rendererModel) current.updateNodeTracks(props.liveNodeTracks); }, [props.liveNodeTracks, rendererModel]);
  useLayoutEffect(() => {
    const paths = rendererRevisionState.current.tracks; if (!paths) return;
    rendererRevisionState.current.tracks = null;
    const current = runtime.current, seen = new Set(), list = [];
    for (const [key, index, property] of paths) {
      const id = key + '/' + index + '/' + property; if (seen.has(id)) continue; seen.add(id);
      const item = rendererModel[key]?.[index]; if (!item) continue; // index is the path's text key ('3')
      const track = item[property] === undefined ? undefined : structuredClone(item[property]);
      list.push(key === 'GeosetAnims' ? { geosetAnim: Number(index), property, track } : { id: item.ObjectId, property, track });
    }
    if (current?.particleSourceModel === rendererModel) current.updateKeys(list);
  }, [revision]);
  useEffect(() => { if(runtime.current && runtime.current.appliedView !== view) runtime.current.setView(view); }, [view]);
  useEffect(() => { runtime.current?.refreshCursor(); }, [props.cameraMode, props.transformMode, props.showcaseCrop]);
  useEffect(() => { const state=runtime.current;state?.nodeEffects.cancelTests();state?.eventPreview.cancelTests();state?.soundPreview.stop();state?.scheduler.sync(); }, [props.vanilla]);
  useEffect(() => { if (props.cameraAnglesRequest) runtime.current?.setCameraAngles(props.cameraAnglesRequest); }, [props.cameraAnglesRequest]);
  useEffect(() => { if (props.cameraPresetRequest?.name) runtime.current?.setCameraPreset(props.cameraPresetRequest.name, props.cameraPresetRequest.fit); }, [props.cameraPresetRequest?.revision]);
  useEffect(() => { runtime.current?.applyCameraLock?.(); }, [props.cameraLocked]);
  useEffect(() => { setAdjustingSensitivity(null); }, [props.preferences?.wheelMode]);
  useEffect(() => { const controls = runtime.current?.controls; if (controls) controls.rotateSpeed = controls.panSpeed = pointerSensitivityValue(props.preferences?.pointerSensitivity); }, [props.preferences?.pointerSensitivity]);
  useEffect(() => { runtime.current?.resize(); }, [graphics.pixelRatio, props.showGrid, props.overlays?.grid, props.preferences?.grid, props.portraitSettings?.composition]);
  useEffect(() => { runtime.current?.drawBackground(); }, [props.preferences?.visuals?.background, props.preferences?.viewportAppearance?.background]);
  useEffect(() => { props.onCaptureReady?.(runtime.current?.captureApi || null); }, [props.onCaptureReady]);
  useEffect(() => exposePreviewForTests(root.current, () => ({ runtime: runtime.current, props: latest.current })), []);
  useEffect(() => { if (previewModel) runtime.current?.updateUV(previewModel, `${revision}|${props.uvRevision}`); }, [previewModel, revision, props.uvRevision]);

  useEffect(() => { runtime.current?.scheduler.sync(); }, [props.poseConfig, props.showcasePlaying, props.showcaseConfig, props.playbackRange, props.presentation, props.previewMode, props.previewOverlay, props.restPose, props.wiggleNodeIds, props.cleanAnimationPreview, props.restrictions, props.workplaneEnabled, props.selectableGeosets, props.visibleGeosets, props.multiple, props.showAxes, props.selectionByGeoset, props.hiddenGeosets, props.hideRgbGeoset, props.rgbOverride, props.geosetRgb, props.hiddenParticleIds, props.particleSelectedId, props.cameraMode, props.hoveredGeoset, props.mode, props.shaded, props.showGrid, props.workplane, props.preferences, props.grabThrough, props.showNodes, props.overlays, props.showCameras, props.selectedNodeIds, props.attachSourceIds, props.transformMode, props.transformSpace, props.rotateOnOwnAxis, props.playbackSpeed, props.playing, props.loop, props.time, sequenceIndex, props.globalSeqId, props.teamColor, props.suspended, graphics.maxFps, graphics.pauseWhenHidden]);

  useEffect(() => { runtime.current?.scheduler.sync(); }, [props.collisionShapes, props.collisionSelectedId, props.collisionMovePlane, props.showCollisionSpheres, props.seekId, props.playbackRunning, props.playbackGlobalTime, props.portraitSettings]);
  const marqueeColor = previewOverlaySettings(props.previewOverlay).color;
  // Reset view: every tool-window preview has the small button in its corner (presentation="preview",
  // or resetViewButton where a window uses another presentation). false leaves it to the window.
  const resetViewButton = (props.resetViewButton ?? (props.presentation === 'preview' && !props.showcase)) && !props.portraitMode;
  const frame = portraitFrame.current, portrait = !!props.portraitMode, framed = portraitHasFrame(props), hasCamera = !!model?.Cameras?.[props.portraitCameraIndex];
  const composition = portraitComposition(props), crop = portraitCompositionRect(portraitArea.width,portraitArea.height);
  const guideStyle = composition ? {left:crop.x,top:crop.y,width:crop.width,height:crop.height,'--portrait-mask':props.portraitSettings.mask} : {left:'calc(100% * 8 / 184)',top:'calc(100% * 9 / 184)',width:'calc(100% * 167 / 184)',height:'calc(100% * 170 / 184)'};
  return <div ref={root} className={`game-preview-root${framed ? ' portrait-preview-root' : ''}${resetViewButton ? ' preview-with-reset' : ''}`} style={{ minHeight: props.presentation === 'preview' ? 0 : 180, background: props.showcase && portrait ? viewportBackground.color : undefined }}>
    <div ref={stage} className={`game-preview-stage${composition ? ' portrait-composition-stage' : framed ? ' portrait-preview-stage' : ''}`} style={framed && !composition ? { width: portraitSize, height: portraitSize } : undefined}>
      <div ref={host} className={`game-preview-surface${composition ? ' portrait-composition-surface' : framed ? ' portrait-model-surface' : ''}`} />
      {selectionBox && <div className={`game-preview-selection-layer${composition ? ' portrait-composition-surface' : framed ? ' portrait-model-surface' : ''}`}><div data-selection-marquee="" style={{ position: 'absolute', zIndex: 90, pointerEvents: 'none', boxSizing: 'border-box', border: `1px dashed ${marqueeColor}`, background: `${marqueeColor}24`, boxShadow: '0 0 0 1px #fff', ...selectionBox }} /></div>}
      {framed && !composition && frame.status === 'ready' && <img className="portrait-human-frame" src={frame.url} alt="" aria-hidden="true" data-frame-version={portraitFrameVersion}/>}
      {portrait && !props.showcase && (composition || props.portraitSettings?.thirds) && <div aria-label="Portrait crop guides" className={'portrait-crop-guides' + (composition ? ' outside' : '') + (props.portraitSettings?.thirds ? ' thirds' : '')} style={guideStyle}/>}
      {props.showcase && <ShowcaseLayers preferences={props.preferences} ref={layerAPI} grid={props.showcaseGrid} gridDensity={props.showcaseGridDensity} crop={props.showcaseCrop} layers={props.showcaseLayers} activeId={props.showcaseActiveLayer} editing={props.showcaseLayerEditing} onSelect={props.onShowcaseLayerSelect} onChange={props.onShowcaseLayerChange} onError={props.onShowcaseLayerError} onInvalidate={()=>runtime.current?.scheduler.invalidate()}/>}
      {portrait && !hasCamera && <div className="portrait-message" role="status">Create or select a camera to view the portrait</div>}
      {framed && frame.status === 'loading' && <div className="portrait-frame-status busy-delay" role="status">Loading Human UI frame from installed Warcraft III data…</div>}
      {framed && frame.status === 'failed' && <div className="portrait-frame-status portrait-frame-error" role="status" data-alert="">{frame.error}</div>}
    </div>
    {resetViewButton && <button type="button" className="preview-reset-view" aria-label="Reset view" title="Reset view" onPointerDown={event => event.stopPropagation()} onClick={() => runtime.current?.captureApi?.resetView()}><span aria-hidden="true">↺</span></button>}
    <SensitivityIndicator value={adjustingSensitivity} />
    {gestureLabel && <div role="status" style={{ position:'absolute', top:8, left:8, padding:'4px 7px', background:'#182638', color:'#fff', fontSize:12 }}>{gestureLabel}</div>}
    {warnings.length>0&&<div role="status" style={{position:'absolute',bottom:3,left:4,fontSize:11,color:'#500'}}>{warnings.join(' ')}</div>}
    {eventWarnings.length > 0 && <div role="status" style={{position:'absolute',bottom:20,left:4,fontSize:11,color:'#753d12',maxWidth:'95%'}}>{eventWarnings.join(' ')}</div>}
    {backgroundError && <div role="status" style={{ position:'absolute', top:3, left:4, fontSize:11, color:'#700' }}>{backgroundError}</div>}
    {error && <div role="alert" style={{ position: 'absolute', inset: 0, background: '#ddd', display: 'grid', placeItems: 'center', padding: 20, color: '#300', textAlign: 'center',fontSize:11 }}>{error}</div>}
  </div>;
}
