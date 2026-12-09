import { solveViewMove, moveOffset, clearMoveLock } from '../src/shift-lock.js';
import { usePreferencesContext } from './PreferencesContext.jsx';
import { createModelSmoothing, MODEL_LAYER } from './model-smoothing.js';
export { textureFromAsset, layerMaterial, updateWideWireGeometry, configureWideLine } from './viewport-materials.js';
import { textureFromAsset, layerMaterial, updateWideWireGeometry, configureWideLine } from './viewport-materials.js';
import { rotationBehavior, rotationDragDegrees } from '../src/rotation-drag.js';
import { dragKeys, isModifierKey, modifierHeld, selectionKeys } from '../src/modifier-bindings.js';
import { holdGestureKey, onMousePressLost } from './gesture-keys.js';
import React, { useEffect, useRef, useState } from 'react';
import { drawEditHandles } from './viewport-edit-handles.js';
import * as THREE from 'three';
import { createEditorCameras, applyCameraButtons, editorCameraAngles, setEditorCameraAngles } from './editor-camera-controls.js';
import { previewLighting, createEditorLights, configurePreviewLights, applyPreviewMaterialLighting } from './preview-lighting.js';
import { viewportCursor } from './viewport-cursors.js';
import { createPreviewPlatform } from './preview-platform.js';
import { drawPreviewGeometryOverlay, drawPresentationOverlay, HIDDEN_LINE_DASH, HIDDEN_LINE_FADE } from './preview-overlays.js';
import { previewBillboarding, previewPresentationProps, previewOverlaySettings } from './preview-presentation.js';
import { isUVOnlyPreviewChange } from './game-preview-data.js';
import { drawMovementGizmo, drawGizmoRotationFeedback, rotationDisplayHandles, beginGizmoRotation, gizmoMoveTranslation, drawMovementOverlay, movementAxisHandles, workplaneRotateHandles, projectMovementNodes, pickMovementHandle, pickMovementNode, movementNodeSelection } from './movement-overlay.js';
import {drawPoseOverlay} from './pose-overlay.js';
import {translate} from '../src/localization.js';
import { visibleMovementPoints } from './preview-overlays.js';
import { samplePreviewMatrices } from './preview-pose.js';
import { projectPreviewGeosets, pickPreviewGeoset } from './preview-selection.js';
import { configureGeosetHighlightMaterial } from './geoset-highlight.js';
import { configureEditorTexture, cameraLeftLight, viewportPixelRatio } from './viewport-quality.js';
import { createRigMarkersGL } from './rig-markers-gl.js';
import { drawModelCameraOverlay } from './model-camera-overlay.js';
import { cutTargets, sameSpot } from '../src/edge-cut.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { createOverlayDepth, needsSolidDepthPrepass } from './preview-depth.js';
import { vertexRgbPreviewState } from './vertex-rgb-preview.js';
import { advanceSequence, allNodes, geosetSkinMatrix, inverseGeosetSkinMatrix, sampleGeosetAnimation, sampleTrack, skinGeoset, skinGeosetNormals } from '../src/animation.js';
import { alignTowardView, applySelection, dragScale, insideTriangle, marqueeContainsPoint, rotationPieces, selectedPieces, shiftDragLatch, spreadPieceOffsets } from './classic-gestures.js';
import { watchContextLoss, bindScrollSensitivity, createFrameCoalescer, createRenderScheduler, graphicsOptions, pointerDragPoint, pointerSensitivityValue, scrollSensitivityCallbacks, SensitivityIndicator } from './viewport-performance.js';
import { viewportOverlayOptions } from './viewport-overlays.js';
import { makeChecker, makeTeamGlow, clearGroup, uniqueEdges, pointMarkerTexture, configurePointMaterial, emitSelection } from './viewport-shared.js';
import { projectCompassAxes } from './viewport-compass.js';

import { snapshotPreviewCamera, restorePreviewCamera, applyViewPreset, applyModelCamera, gridDepthExtent, gridFrameRadius, orthographicHalfHeight, perspectiveFitDistance, updateDepthClipping, modelClipRadius } from './viewport-math.js';
import { createViewportGrid } from './viewport-grid.js';
import { visualOptions, viewportAppearanceOptions, gridOptions, cameraBindings, chordFromEvent } from '../src/preferences.js';
import { QUAD_VIEWS, viewWorkplane, lockedQuadPlane, viewportRects } from './quad-view.js';
import { viewportPointDepth, viewportPointIndices } from './viewport-point-selection.js';
import { composeViewportLayers, drawPreviewBackground } from './game-preview-capture.js';
import { createViewportSketch, SKETCH_CURSORS } from './viewport-sketch.js';

const COLORS = [0xa9b6c1, 0x8caca8, 0xb9aa94, 0x939bb5, 0xb499a6, 0x9eac8b];
import { gamePathKey as normalizedPath } from '../src/game-path.js';
import { clayColors } from '../src/forge-clay.js';

function makerColourAttribute(values,clay) {
  const colours=new Float32Array(3*values.length), swatch=new THREE.Color();
  for(let v=0;v<values.length;v++) swatch.setHex(values[v] || clay).toArray(colours,3*v);
  return new THREE.BufferAttribute(colours,3);
}
import { needsFit } from './ai-watch.js';
import { createReplayStage } from './ai-replay-stage.js';
import { prepareOverlayCanvas } from './overlay-canvas.js';
function extendClayShader(shader) {
  // Basic (unlit) layers have no view-space normal.
  if (!shader.fragmentShader.includes('#define PHONG')) return;
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
    'outgoingLight += vec3(0.07, 0.08, 0.10) * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);\n#include <opaque_fragment>');
}

const selectionArray = selection => Array.from(selection || []);
const sameCompassAxes = (left, right) => left?.length === right?.length && left.every((axis, index) => axis.id === right[index].id && Math.abs(axis.x - right[index].x) < .001 && Math.abs(axis.y - right[index].y) < .001 && Math.abs(axis.depth - right[index].depth) < .001);
const identityMatrix = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const isIdentityMatrix = matrix => matrix.elements.every((value, index) => Math.abs(value - identityMatrix[index]) < 1e-10);
export default function Viewport({ children, ...inputProps }) {
  const { preferences } = usePreferencesContext();
  const props = previewPresentationProps({ ...inputProps, preferences: inputProps.preferences === undefined ? preferences : inputProps.preferences });
  const { model, revision = 0, selectedGeoset = 0, selectedVertices = [], hiddenGeosets, mode = 'vertices', shaded = true, showSkeleton = false, showGrid = true, view = 'front', cameraMode = 'work', workplane = 'xy', transformMode = 'select', sequenceIndex = -1, time = 0, playing = false, teamColor = '#ff0000', textureAssets } = props;
  const host = useRef(null), runtime = useRef(null), latest = useRef(props);
  latest.current = { ...props, selectedGeoset, selectedVertices, mode, showSkeleton, showGrid, view, cameraMode, workplane, transformMode, sequenceIndex, time, playing, teamColor };
  const [error, setError] = useState(''), [textureMessage, setTextureMessage] = useState(''), [backgroundMessage, setBackgroundMessage] = useState(''), [box, setBox] = useState(null);
  const [compassAxes, setCompassAxes] = useState(() => projectCompassAxes());
  const [adjustingSensitivity, setAdjustingSensitivity] = useState(null);
  const cameraMemory = useRef(null);
  const graphics = graphicsOptions(props.preferences);
  const textureSignature = (model?.Textures || []).map(texture => `${texture.Image}|${texture.Flags}|${texture.ReplaceableId}`).join('\n');
  const texturesNeeded = graphics.textures && mode === 'textured';

  useEffect(() => {
    const viewportHost = host.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' }); }
    catch (cause) { setError(`The 3D viewport could not start: ${cause.message}. Model data and the other editors remain available.`); return; }
    setError('');
    renderer.setPixelRatio(viewportPixelRatio(graphics, window.devicePixelRatio));
    renderer.setClearColor(0xcccccc); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = 'display:block;position:absolute;left:0;top:0;width:100%;height:100%;touch-action:none;outline:none';
    renderer.domElement.tabIndex = 0;
    host.current.appendChild(renderer.domElement);
    const modelSmoothing = createModelSmoothing(renderer, { encodedModel: true });
    const scene = new THREE.Scene(), modelGroup = new THREE.Group();
    scene.add(modelGroup);
    // The classic single view uses the canvas; Quad View adds its own input panes.
    let surface = renderer.domElement;
    let { perspective, ortho, controls } = createEditorCameras(surface, { target: [0, 0, 45] });
    perspective.position.set(180, -260, 170); controls.update();
    let camera = perspective;
    const { ambient, key } = createEditorLights(scene); ambient.layers.enable(MODEL_LAYER); key.layers.enable(MODEL_LAYER);
    const back = new THREE.DirectionalLight(0x9db8ff, 0.9);
    back.position.set(-260, 240, 180);
    back.layers.set(MODEL_LAYER);
    back.visible = false;
    scene.add(back, back.target);
    let cameraCanvas, normalCanvas, nodeCanvas, previewCanvas, anchorCanvas, editCanvas, gizmoCanvas, magnetButton, rotating = false, altHover = false;
    let grid = createViewportGrid(); scene.add(grid);
    const rigMarkers = createRigMarkersGL(renderer.getContext()); renderer.resetState();
    const platform = createPreviewPlatform(() => invalidate()); scene.add(platform);
    // AI console Pen/Marker notes: display-only, never part of the model. They sit
    // beside modelGroup (same space), which is cleared on every geometry reload.
    const sketch = createViewportSketch({ parent: scene, entries: () => state.entries, invalidate: () => invalidate() });
    const backgroundCanvas = document.createElement('canvas'), backgroundTexture = new THREE.CanvasTexture(backgroundCanvas);
    backgroundTexture.colorSpace = THREE.SRGBColorSpace;
    const state = { renderer, modelSmoothing, scene, modelGroup, perspective, ortho, camera, controls, grid, entries: [], nodes: [], textures: new Map(), markerTextures: new Map(), checker: makeChecker(), background: { canvas: backgroundCanvas, texture: backgroundTexture, data: null, image: null, status: 'idle', drawKey: '' }, frame: 0, lastExternalTime: undefined, sequenceIndex: -1, wasPlaying: false, drag: null, anchorCandidate: null, dirty: true, radius: 100, center: new THREE.Vector3(0, 0, 40), loadedSignature: null, selectionKey: '', hoveredGeoset: null, disposed: false };
    runtime.current = state; state.sketch = sketch; state.cut = { start: null, targets: null, hover: null };
    state.teamGlow = makeTeamGlow();
    state.globalTime = 0;
    state.textureSources = new Map();
    const singlePane = { id: 'single', surface, perspective, ortho, camera, controls, grid, view: latest.current.view, center: state.center, radius: state.radius };
    const panes = [singlePane];
    let boundPane = singlePane, activePane = singlePane, quad = false;
    // Only camera/input/overlay state is per pane. Scene, geometry, selection,
    // drag snapshots, textures and the document commit path stay shared.
    function savePane() {
      Object.assign(boundPane, { camera, view: state.appliedView, center: state.center, radius: state.radius, floor: state.floor, cameraCanvas, normalCanvas, nodeCanvas, previewCanvas, anchorCanvas, editCanvas, gizmoCanvas });
    }
    function bindPane(pane) {
      savePane(); boundPane = pane;
      ({ surface, perspective, ortho, camera, controls, grid, cameraCanvas, normalCanvas, nodeCanvas, previewCanvas, anchorCanvas, editCanvas, gizmoCanvas } = pane);
      for (const item of panes) item.grid.visible = item === pane;
      Object.assign(state, { perspective, ortho, camera, controls, grid, appliedView: pane.view, center: pane.center, radius: pane.radius, floor: pane.floor });
    }
    function activatePane(pane) {
      if (down && pane !== activePane) return;
      bindPane(pane); activePane = pane;
      for (const item of panes) item.surface.classList.toggle('active', quad && item === pane);
      latest.current.onActivePaneChange?.(quad ? { id: pane.id, view: pane.view, workplane: pane.workplane } : null);
      invalidate();
    }
    // Orbits and drags invalidate on every pointer event; the compass and the
    // app's camera angles follow once per frame.
    let reportedCamera = null;
    const cameraReport = createFrameCoalescer(() => {
      const { compassAxes, angles } = reportedCamera;
      setCompassAxes(previous => sameCompassAxes(previous, compassAxes) ? previous : compassAxes);
      latest.current.onCameraAnglesChange?.(angles);
    });
    const invalidate = () => {
      if (boundPane !== activePane) { state.scheduler?.invalidate(); return; }
      reportedCamera = { compassAxes: projectCompassAxes(camera.quaternion), angles: editorCameraAngles(camera) };
      cameraReport.schedule(); state.scheduler?.invalidate();
    };
    const markerTexture = style => {
      if (style === 'square') return null;
      if (!state.markerTextures.has(style)) state.markerTextures.set(style, pointMarkerTexture(style));
      return state.markerTextures.get(style);
    };
    function syncViewportBackground(appearance) {
      const config = quad ? appearance.quadView.background : appearance.background, background = state.background;
      if (background.data !== config.imageData) {
        background.data = config.imageData; background.image = null; background.drawKey = ''; setBackgroundMessage('');
        if (config.imageData) {
          const picture = new Image(); background.status = 'loading';
          picture.onload = () => { if (state.disposed || background.data !== config.imageData) return; background.image = picture; background.status = 'ready'; background.drawKey = ''; setBackgroundMessage(''); invalidate(); };
          picture.onerror = () => { if (state.disposed || background.data !== config.imageData) return; background.status = 'failed'; background.image = null; setBackgroundMessage('Background image unavailable; using the preset color.'); invalidate(); };
          picture.src = config.imageData;
        } else background.status = 'idle';
      }
      if (config.type !== 'image' || !background.image) { scene.background = new THREE.Color(config.color); return; }
      const width = Math.max(1, Math.round(surface.clientWidth * renderer.getPixelRatio())), height = Math.max(1, Math.round(surface.clientHeight * renderer.getPixelRatio()));
      const key = `${width}|${height}|${config.color}|${config.display}|${config.opacity}`;
      if (background.drawKey !== key) {
        background.canvas.width = width; background.canvas.height = height;
        drawPreviewBackground(background.canvas.getContext('2d'), width, height, background.image, config.color, config);
        background.texture.needsUpdate = true; background.drawKey = key;
      }
      scene.background = background.texture;
    }
    state.refreshCursor = () => { surface.style.cursor = viewportCursor(latest.current.cameraMode, latest.current.rotationNormals ? 'rotateNormals' : latest.current.transformMode, rotating, latest.current.idleCursor); };
    state.restoreCamera = saved => { camera = restorePreviewCamera(saved, perspective, ortho, controls); state.camera = boundPane.camera = camera; };
    state.setCameraAngles = values => { if (quad && boundPane.workplane) return; if (setEditorCameraAngles(camera, controls.target, values)) { controls.update(); if (quad) activatePane(activePane); else invalidate(); } };
    function bindInput(pane) {
      const element = pane.surface;
      const activate = () => activatePane(pane);
      // Pane activation is only needed for Quad View. The classic canvas
      // keeps its original listener order and input ownership.
      if (pane !== singlePane) {
        element.addEventListener('pointerdown', activate, true);
        element.addEventListener('wheel', activate, true);
        element.addEventListener('focus', activate);
      }
      pane.controls.addEventListener('change', invalidate);
      const unbindScroll = bindScrollSensitivity(element, scrollSensitivityCallbacks(latest, {
        onIndicator: value => { setAdjustingSensitivity(value); latest.current.onSensitivityIndicator?.(value); },
        // A Wisp left-button wheel gesture is a settings gesture, never a select or transform.
        onPointerAdjustment: () => cancelGesture(),
        onWheel: (_event, sensitivity) => { pane.controls.zoomSpeed = sensitivity; },
      }));
      element.addEventListener('pointerdown', pointerDown, true);
      element.addEventListener('pointermove', pointerMove);
      element.addEventListener('pointerup', pointerUp);
      element.addEventListener('dblclick', doubleClickParts);
      element.addEventListener('pointercancel', cancelGesture);
      element.addEventListener('pointerleave', pointerLeave);
      element.addEventListener('contextmenu', contextMenu);
      pane.dispose = () => { unbindScroll(); pane.controls.removeEventListener('change', invalidate); pane.controls.dispose(); pane.gizmoCanvas?.remove(); element.remove(); };
    }

    function resizePane() {
      const width = Math.max(1, surface.clientWidth), height = Math.max(1, surface.clientHeight);
      perspective.aspect = width / height; perspective.updateProjectionMatrix();
      const half = orthographicHalfHeight(state.radius, width / height); ortho.left = -half * width / height; ortho.right = half * width / height; ortho.top = half; ortho.bottom = -half; ortho.updateProjectionMatrix();
    }
    function resize() {
      const width = Math.max(1, host.current?.clientWidth || 1), height = Math.max(1, host.current?.clientHeight || 1);
      renderer.setPixelRatio(viewportPixelRatio(graphicsOptions(latest.current.preferences), window.devicePixelRatio));
      renderer.setSize(width, height, false);
      const visible = quad ? panes.slice(1) : [singlePane], rects = viewportRects(width, height, quad);
      for (const pane of panes) {
        pane.surface.style.display = pane === singlePane || visible.includes(pane) ? 'block' : 'none';
        if (pane === singlePane) pane.surface.style.pointerEvents = quad ? 'none' : 'auto';
      }
      if (quad) Object.assign(renderer.domElement.style, { left: '0px', top: '0px', width: width + 'px', height: height + 'px' });
      visible.forEach((pane, index) => {
        pane.rect = rects[index];
        Object.assign(pane.surface.style, Object.fromEntries(Object.entries(pane.rect).map(([key, value]) => [key, value + 'px'])));
        bindPane(pane); resizePane();
      });
      bindPane(activePane); invalidate();
    }
    state.resize = resize;
    const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(host.current); resize();
    state.fit = (selectionOnly = false, points = null) => {
      const bounds = new THREE.Box3();
      const p = latest.current;
      // View AI work: frame these model-space points (the part the AI works on).
      for (let i = 0; points && i + 2 < points.length; i += 3) bounds.expandByPoint(new THREE.Vector3(points[i], points[i + 1], points[i + 2]));
      if (selectionOnly) {
        const active = editableGeosets(p);
        for (const [key, indices] of Object.entries(selections(p))) {
          const entry = state.entries[key], hidden = new Set(p.hiddenVertices?.[key] || []);
          if (!active.has(Number(key)) || !entry?.group.visible) continue;
          for (const index of selectionArray(indices)) if (index >= 0 && index < entry.geometry.attributes.position.count && !hidden.has(index)) bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(entry.geometry.attributes.position, index));
        }
      }
      if (bounds.isEmpty() && p.vertexPreviewSequence != null) {
        const meshBounds = new THREE.Box3();
        for (const entry of state.entries) if (entry.group.visible) bounds.union(meshBounds.setFromBufferAttribute(entry.geometry.attributes.position));
      }
      if (bounds.isEmpty()) for (const geo of p.model?.Geosets || []) {
        for (let i = 0; i < geo.Vertices.length; i += 3) bounds.expandByPoint(new THREE.Vector3().fromArray(geo.Vertices, i));
      }
      if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 100));
      bounds.getCenter(state.center); state.radius = Math.max(1, bounds.getSize(new THREE.Vector3()).length() / 2);
      state.floor = bounds.min.z;
      const gridVisible = !quad && (p.overlays?.grid ?? !!p.showGrid);
      const framed = gridVisible && p.frameGrid !== false ? Math.max(state.radius, gridFrameRadius(state.center, gridOptions(p.preferences).extent)) : state.radius;
      const direction = perspective.position.clone().sub(controls.target).normalize();
      const width = Math.max(1, surface.clientWidth), height = Math.max(1, surface.clientHeight);
      perspective.position.copy(state.center).addScaledVector(direction.lengthSq() ? direction : new THREE.Vector3(1, -1.5, .9).normalize(), perspectiveFitDistance(framed, perspective.fov, width / height));
      controls.target.copy(state.center); perspective.zoom = ortho.zoom = 1;
      if (quad) resizePane(); else resize();
      setPaneView(quad ? boundPane.view : latest.current.view || 'front');
    };
    function rememberView(next) {
      state.appliedView = boundPane.view = next;
      const label = surface.querySelector('.quad-pane-label');
      if (label) label.textContent = next === 'right' ? 'Side' : next[0].toUpperCase() + next.slice(1);
    }
    function setPaneView(next) {
      // A quad pane owns a fixed world plane, independent of view commands.
      if (quad && boundPane !== singlePane && (boundPane.workplane ? viewWorkplane(next) !== boundPane.workplane : next !== 'perspective')) return;
      rememberView(next);
      if (next === 'perspective') camera = perspective;
      else if (next === 'orthographic') {
        const previous = camera; camera = ortho; camera.position.copy(previous.position); camera.quaternion.copy(previous.quaternion); camera.up.copy(previous.up);
      }
      else {
        const p = latest.current, gridVisible = !quad && (p.overlays?.grid ?? !!p.showGrid);
        const framed = gridVisible && p.frameGrid !== false ? Math.max(state.radius, gridFrameRadius(state.center, gridOptions(p.preferences).extent)) : state.radius;
        camera = ortho; applyViewPreset(camera, next, controls.target, framed * 4);
      }
      controls.object = camera; controls.enableRotate = true;
      state.camera = camera; boundPane.view = next; boundPane.camera = camera; controls.update(); invalidate();
    }
    state.setView = next => {
      if (quad) cancelGesture();
      if (quad) {
        const plane = viewWorkplane(next);
        if (!plane && next !== 'perspective') return;
        activatePane(panes.slice(1).find(pane => pane.workplane === plane));
      }
      setPaneView(next);
      if (quad) activatePane(activePane);
    };
    state.setQuad = enabled => {
      if (quad === !!enabled) return;
      cancelGesture(); savePane(); quad = !!enabled;
      for (const overlay of [singlePane.cameraCanvas, singlePane.normalCanvas, singlePane.nodeCanvas, singlePane.previewCanvas, singlePane.anchorCanvas, singlePane.editCanvas, singlePane.gizmoCanvas]) if (overlay) overlay.style.display = quad ? 'none' : '';
      if (quad && panes.length === 1) {
        for (const definition of QUAD_VIEWS) {
          const element = document.createElement('div'); element.className = 'viewport-input quad-pane'; element.tabIndex = 0;
          element.dataset.viewport = definition.id; element.setAttribute('aria-label', definition.label + ' viewport');
          const label = document.createElement('span'); label.className = 'quad-pane-label'; label.textContent = definition.label;
          element.appendChild(label); host.current.appendChild(element);
          const { perspective, ortho, controls: paneControls } = createEditorCameras(element, { target: singlePane.controls.target });
          perspective.copy(singlePane.perspective); ortho.copy(singlePane.ortho);
          const camera = definition.view === 'perspective' ? perspective : ortho;
          paneControls.object = camera;
          const pane = { ...definition, workplane: viewWorkplane(definition.view), surface: element, perspective, ortho, camera, controls: paneControls, grid: createViewportGrid(), center: singlePane.center.clone(), radius: singlePane.radius, floor: singlePane.floor };
          scene.add(pane.grid);
          if (pane.id === 'perspective') {
            pane.constraintPlane = 'xy'; pane.constraints = false;
            const toolbar = document.createElement('div'); toolbar.className = 'quad-workplane-toolbar'; toolbar.setAttribute('role', 'toolbar'); toolbar.setAttribute('aria-label', 'Perspective workplane toolbar');
            toolbar.style.cssText = 'position:absolute;bottom:3px;left:4px;display:flex;gap:4px;align-items:center;z-index:4;font:11px Tahoma,sans-serif;background:#18202bdd;color:white;padding:2px 4px;border-radius:3px';
            toolbar.addEventListener('pointerdown', event => event.stopPropagation());
            for (const [value, name] of [['xy', 'XY'], ['xz', 'ZX'], ['yz', 'YZ']]) {
              const button = document.createElement('button'); button.textContent = name; button.setAttribute('aria-pressed', String(value === pane.constraintPlane));
              button.addEventListener('click', () => { cancelGesture(); pane.constraintPlane = value; for (const item of toolbar.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button)); invalidate(); }); toolbar.appendChild(button);
            }
            const label = document.createElement('label'), check = document.createElement('input'); check.type = 'checkbox'; check.checked = false; check.setAttribute('aria-label', 'Perspective Workplane Constraints');
            label.title = 'On: Rotate stays locked to the chosen plane. Off: use the handles.'; label.append(check, 'Workplane Constraints');
            check.addEventListener('change', () => { cancelGesture(); pane.constraints = check.checked; invalidate(); }); toolbar.appendChild(label); element.appendChild(toolbar);
            Object.assign(pane, { constraintToolbar: toolbar, constraintLabel: label, constraintToggle: check });
          }
          panes.push(pane); bindInput(pane); bindPane(pane);
          const saved = cameraMemory.current?.panes?.find(item => item.id === pane.id);
          if (saved) { state.restoreCamera(saved); state.center.copy(saved.center); state.radius = saved.radius; }
          setPaneView(saved && viewWorkplane(saved.view) === pane.workplane ? saved.view : definition.view);
        }
      }
      activePane = quad ? panes[1] : singlePane;
      bindPane(activePane); resize(); activatePane(activePane);
    };

    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(); raycaster.layers.enable(MODEL_LAYER);
    let down = null, editClicks = 0, partHover = null;
    function point(event) { const rect = surface.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top, width: rect.width, height: rect.height, shift: !!event.shiftKey }; }
    const partSnap = event => dragKeys(event, 'translate', latest.current.preferences).shiftKey;
    function clearHoveredGeoset() {
      if (state.hoveredGeoset === null) return;
      state.hoveredGeoset = null; latest.current.onHoverGeoset?.(null);
    }
    function inspectHoveredGeoset(event) {
      const p = latest.current;
      if (!p.highlightSelection || !p.onHoverGeoset) { clearHoveredGeoset(); return; }
      const end = point(event);
      const geometry = state.entries.flatMap((entry, index) => entry?.group.visible ? [{ index, faces: entry.geometry.index.array, vertices: entry.geometry.attributes.position.array }] : []);
      const hit = pickPreviewGeoset(projectPreviewGeosets(geometry, camera, end.width, end.height), end.x, end.y);
      const next = hit?.index ?? null;
      if (state.hoveredGeoset !== next) { state.hoveredGeoset = next; p.onHoverGeoset(next); }
    }
    function applyPreviewPose(p, poseCamera, sequence = p.sequenceIndex, frame = state.frame, globalTime = state.globalTime) {
      const animated = p.vertexPreviewSequence != null;
      const facesCamera = animated || previewBillboarding(p);
      state.matrices = samplePreviewMatrices(p.model, frame, sequence, globalTime, facesCamera ? poseCamera : undefined);
      if (facesCamera) (state.sampledPoseOrientation ||= new THREE.Quaternion()).copy(poseCamera.quaternion);
      else state.sampledPoseOrientation = null;
      for (const [index, entry] of state.entries.entries()) {
        if (!entry) continue;
        const positions = entry.geometry.attributes.position;
        skinGeoset(entry.geoset, state.matrices, positions.array);
        if (state.drag?.editedPose?.[index]) skinEditedVertices(entry, state.drag, index);
        positions.needsUpdate = true; entry.geometry.computeBoundingSphere(); updateWideWireGeometry(entry);
        const normals = entry.geometry.attributes.normal;
        if (entry.geoset.Normals?.length === positions.array.length) {
          skinGeosetNormals(entry.geoset, state.matrices, normals.array);
          normals.needsUpdate = true;
        } else entry.geometry.computeVertexNormals();
      }
    }
    function skinEditedVertices(entry, drag, key) {
      const source = drag.editedPose[key], target = entry.geometry.attributes.position;
      const point = new THREE.Vector3(), matrix = new THREE.Matrix4();
      for (const index of drag.selections[key]) {
        point.fromBufferAttribute(source, index).applyMatrix4(geosetSkinMatrix(entry.geoset, index, state.matrices, matrix));
        target.setXYZ(index, point.x, point.y, point.z);
      }
    }
    function syncAnimatedBillboards(p) {
      const sequence = p.vertexPreviewSequence, frame = p.vertexPreviewFrame;
      if (quad && sequence != null && !state.dirty && state.sampledSequence === sequence && state.sampledFrame === frame &&
          !state.sampledPoseOrientation?.equals(camera.quaternion) && state.nodes.some(node => node.Flags & 120)) {
        applyPreviewPose(p, camera, sequence, frame, frame);
      }
    }
    function editableGeosets(p) { return p.selectableGeosets == null ? new Set([p.selectedGeoset]) : new Set(p.selectableGeosets); }
    function selections(p) { return p.selectionByGeoset || { [p.selectedGeoset]: selectionArray(p.selectedVertices) }; }
    /** Workplane off in a single view: the Move tool shows the POSE arrows and plane squares at the selection. */
    function gizmoPivot(p) {
      if (!['translate', 'rotate'].includes(p.transformMode) || !p.onTransform || p.onStartPartDrag || p.normalizer || p.presentation === 'preview' || p.sequenceIndex >= 0 || p.playing) return null;
      const active = editableGeosets(p), pivot = new THREE.Vector3(); let count = 0;
      for (const [key, ids] of Object.entries(selections(p))) {
        const entry = state.entries[key], position = entry?.geometry.attributes.position, hidden = new Set(p.hiddenVertices?.[key] || []);
        if (!active.has(Number(key)) || !entry?.group.visible) continue;
        for (const i of selectionArray(ids)) if (Number.isInteger(i) && i >= 0 && i < position.count && !hidden.has(i)) { pivot.add(new THREE.Vector3().fromBufferAttribute(position, i)); count++; }
      }
      if (!count) return null;
      const anchor = p.zoomAnchor, anchorEntry = anchor && state.entries[anchor.geosetIndex];
      if (anchorEntry && selectionArray(selections(p)[anchor.geosetIndex]).includes(anchor.vertexIndex)) return pivot.fromBufferAttribute(anchorEntry.geometry.attributes.position, anchor.vertexIndex);
      return pivot.multiplyScalar(1 / count);
    }
    const currentLockedPlane = () => quad && boundPane.workplane ? lockedQuadPlane(boundPane.workplane, camera.getWorldDirection(new THREE.Vector3()).toArray()) : null;
    function screenPosition(value, rect) { const projected = value.clone().project(camera); return new THREE.Vector2((projected.x + 1) * rect.width / 2, (1 - projected.y) * rect.height / 2); }
    function anchorVertexInMarquee(p, start, end) {
      const active = editableGeosets(p), selected = selections(p), screen = new THREE.Vector3(), radius = Math.max(5, visualOptions(p.preferences).vertexSize / 2);
      let first = null, firstDistance = Infinity;
      for (const geosetIndex of active) {
        const entry = state.entries[geosetIndex], hidden = new Set(p.hiddenVertices?.[geosetIndex] || []);
        if (!entry?.group.visible) continue;
        for (const index of selectionArray(selected[geosetIndex])) {
          if (hidden.has(index) || index < 0 || index >= entry.geometry.attributes.position.count) continue;
          screen.fromBufferAttribute(entry.geometry.attributes.position, index).project(camera); if (screen.z < -1 || screen.z > 1) continue;
          const point = [(screen.x + 1) * end.width / 2, (1 - screen.y) * end.height / 2];
          if (!marqueeContainsPoint(point, start, end, radius)) continue;
          const distance = Math.hypot(point[0] - start.x, point[1] - start.y);
          if (distance < firstDistance) { firstDistance = distance; first = { geosetIndex, vertexIndex: index }; }
        }
      }
      return first;
    }
    // Cut tool: the first click picks a vertex; the second picks a point on the far
    // line of a triangle touching it, or the far corner of a quad it starts.
    function clearCut() { state.cut.start = state.cut.targets = state.cut.hover = null; }
    function cutStart(p) {
      const start = state.cut.start, entry = start && state.entries[start.geosetIndex];
      if (!start || p.transformMode !== 'cut' || start.revision !== p.revision || !entry?.group.visible || start.vertex >= entry.geometry.attributes.position.count) { state.cut.start = state.cut.targets = null; return null; }
      state.cut.targets ||= cutTargets(entry.geoset.Faces, entry.geoset.Vertices, start.vertex);
      return start;
    }
    function cutPick(p, at) {
      const screen = new THREE.Vector3(), radius = Math.max(7, visualOptions(p.preferences).vertexSize / 2 + 3);
      const project = (entry, i) => { screen.fromBufferAttribute(entry.geometry.attributes.position, i).project(camera); return screen.z < -1 || screen.z > 1 ? null : [(screen.x + 1) * at.width / 2, (1 - screen.y) * at.height / 2]; };
      let vertex = null, best = radius;
      for (const geosetIndex of editableGeosets(p)) {
        const entry = state.entries[geosetIndex]; if (!entry?.group.visible) continue;
        const hidden = new Set(p.hiddenVertices?.[geosetIndex] || []), count = entry.geometry.attributes.position.count;
        for (let i = 0; i < count; i++) {
          const spot = !hidden.has(i) && project(entry, i), distance = spot && Math.hypot(spot[0] - at.x, spot[1] - at.y);
          if (spot && distance < best) { best = distance; vertex = { geosetIndex, vertex: i }; }
        }
      }
      const start = cutStart(p);
      if (!start) return vertex && { kind: 'start', ...vertex };
      const targets = state.cut.targets, entry = state.entries[start.geosetIndex];
      if (vertex) {
        if (vertex.geosetIndex !== start.geosetIndex) return { kind: 'start', ...vertex };
        if (targets.start.has(vertex.vertex)) return { kind: 'cancel' };
        // Copies on one spot (texture seams) all count: any of them may be the far corner.
        const corner = [...sameSpot(entry.geoset.Vertices, vertex.vertex)].find(index => targets.corners.has(index));
        if (corner !== undefined) return { kind: 'corner', geosetIndex: start.geosetIndex, start: start.vertex, vertex: corner };
        return { kind: 'start', ...vertex };
      }
      const hidden = new Set(p.hiddenVertices?.[start.geosetIndex] || []), position = entry.geometry.attributes.position;
      let edge = null, closest = 8;
      for (const [a, b] of targets.edges) {
        const pa = !hidden.has(a) && !hidden.has(b) && project(entry, a), pb = pa && project(entry, b); if (!pb) continue;
        const dx = pb[0] - pa[0], dy = pb[1] - pa[1], length = dx * dx + dy * dy; if (length < 1) continue;
        const u = Math.max(0, Math.min(1, ((at.x - pa[0]) * dx + (at.y - pa[1]) * dy) / length)), distance = Math.hypot(pa[0] + u * dx - at.x, pa[1] + u * dy - at.y);
        if (distance < closest) { closest = distance; edge = { a, b, u }; }
      }
      if (!edge) return null;
      // Even screen steps are uneven along a line seen in perspective: undo the depth.
      const depth = i => Math.abs(new THREE.Vector4(position.getX(i), position.getY(i), position.getZ(i), 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix).w) || 1;
      const wa = depth(edge.a), wb = depth(edge.b), t = edge.u * wa / (edge.u * wa + (1 - edge.u) * wb);
      return t > 1e-4 && t < 1 - 1e-4 ? { kind: 'edge', geosetIndex: start.geosetIndex, start: start.vertex, a: edge.a, b: edge.b, t } : null;
    }
    function cutClick(p, at) {
      const target = cutPick(p, at);
      if (!target) return;
      if (target.kind === 'cancel') clearCut();
      else if (target.kind === 'start') { state.cut.start = { geosetIndex: target.geosetIndex, vertex: target.vertex, revision: p.revision }; state.cut.targets = state.cut.hover = null; }
      else { clearCut(); p.onCut(target); }
      invalidate();
    }
    function drawCut(context, p, width, height) {
      const start = cutStart(p), hover = state.cut.hover?.pane === boundPane.id ? state.cut.hover : null;
      const at = (geosetIndex, index, other, t = 0) => {
        const position = state.entries[geosetIndex]?.geometry.attributes.position; if (!position) return null;
        const point = new THREE.Vector3().fromBufferAttribute(position, index);
        if (other != null) point.lerp(new THREE.Vector3().fromBufferAttribute(position, other), t);
        point.project(camera); return point.z < -1 || point.z > 1 ? null : [(point.x + 1) * width / 2, (1 - point.y) * height / 2];
      };
      const line = (from, to, dashed) => { if (!from || !to) return; context.setLineDash(dashed ? [6, 4] : []); for (const [color, size] of [['#000', 5], ['#ffe14d', 2.5]]) { context.strokeStyle = color; context.lineWidth = size; context.beginPath(); context.moveTo(...from); context.lineTo(...to); context.stroke(); } context.setLineDash([]); };
      const ring = (spot, filled) => { if (!spot) return; context.beginPath(); context.arc(spot[0], spot[1], filled ? 4.5 : 7, 0, Math.PI * 2); context.lineWidth = 2; context.strokeStyle = '#000'; context.fillStyle = '#ffe14d'; if (filled) { context.fill(); context.stroke(); } else { context.stroke(); context.strokeStyle = '#ffe14d'; context.lineWidth = 1.5; context.stroke(); } };
      const from = start && at(start.geosetIndex, start.vertex);
      ring(from, false);
      if (hover?.kind === 'start') ring(at(hover.geosetIndex, hover.vertex), false);
      if (hover?.kind === 'edge') { const dot = at(hover.geosetIndex, hover.a, hover.b, hover.t); line(at(hover.geosetIndex, hover.a), at(hover.geosetIndex, hover.b)); line(from, dot, true); ring(dot, true); }
      if (hover?.kind === 'corner') { const corner = at(hover.geosetIndex, hover.vertex); line(from, corner, true); ring(corner, true); }
      return !!(from || hover);
    }
    function cameraAction(event) {
      const p = latest.current;
      const binding = cameraBindings(p.preferences);
      let action = event.button === 2 ? binding.right : event.button === 1 ? binding.middle : modifierHeld(event, 'view.orbit', p.preferences) ? 'rotate' : p.cameraMode;
      if (action === 'pan') action = 'move';
      return action;
    }
    // OrbitControls is used only for navigation. Capture configures it before its handler runs.
    function pointerDown(event) {
      if (event.target.closest?.('.quad-workplane-toolbar')) return;
      if (down) return;
      // A click acts on the hover it was aimed at.
      hoverFrame.flush();
      clearHoveredGeoset();
      if (quad) surface.focus(); else host.current?.focus();
      // Pen/Marker take the left button only in Work mode; Alt, rotate mode and the
      // other buttons keep the normal camera controls.
      if (sketch.tool && event.button === 0 && cameraAction(event) === 'work') {
        const start = point(event);
        down = { ...start, pointerId: event.pointerId, action: 'sketch' };
        controls.enabled = false; surface.setPointerCapture(event.pointerId);
        sketch.begin(start, camera, controls.target, state.radius);
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      // A stage that hands out its own handles in a preview (Model Maker): a left press on a handle
      // drags it; a press anywhere else keeps the camera action it would have had.
      if (latest.current.grabFirst && event.button === 0 && latest.current.onStartPartDrag && cameraAction(event) === latest.current.cameraMode) {
        const start = point(event), parts = latest.current.onStartPartDrag({ start, end: start, camera, grabThrough: false });
        if (parts) {
          down = { ...start, pointerId: event.pointerId, pointerSensitivity: pointerSensitivityValue(latest.current.preferences?.pointerSensitivity), action: 'parts', parts, partsEnd: start };
          controls.enabled = false; surface.setPointerCapture(event.pointerId);
          event.preventDefault(); event.stopImmediatePropagation(); return;
        }
      }
      const action = cameraAction(event);
      rotating = action === 'rotate'; latest.current.onCameraGestureChange?.(rotating);
      surface.style.cursor = viewportCursor(latest.current.cameraMode, latest.current.rotationNormals ? 'rotateNormals' : latest.current.transformMode, rotating, latest.current.idleCursor);
      controls.enabled = true;
      applyCameraButtons(controls, event, latest.current.preferences, { left: action === 'move' ? 'pan' : action, fine: action !== 'work', rotateAsPan: false, preserveShift: !quad });
      if (action === 'move' || action === 'rotate') return;
      if (latest.current.presentation === 'preview' && action !== 'zoom') return;
      if (event.button !== 0) return;
      const p = latest.current, start = point(event);
      syncAnimatedBillboards(p);
      down = { ...start, pointerId: event.pointerId, ...selectionKeys(event, p.preferences), pointerSensitivity: pointerSensitivityValue(p.preferences?.pointerSensitivity), action: action === 'zoom' ? 'zoom' : p.transformMode };
      controls.enabled = false; surface.setPointerCapture(event.pointerId);
      if (action === 'zoom') { down.zoomFactor = 1; return; }
      // The NormalsXL preview shows proposed geometry with new vertex indices:
      // camera navigation only, so no edit can target the wrong vertices.
      if (p.normalizer) { down.action = 'normalizer'; event.preventDefault(); event.stopImmediatePropagation(); return; }
      if (p.choosingZoomAnchor) { down.action = 'anchor'; state.anchorCandidate = null; return; }
      if (p.transformMode === 'cut' && p.onCut && !p.onStartPartDrag && !p.onSelectParts) { down.action = 'cut'; return; }
      if (p.onStartPartDrag) {
        down.action = 'parts'; start.shift = partSnap(event);
        down.parts = p.onStartPartDrag({ start, end: start, camera, grabThrough: false }); return;
      }
      const gizmoHandle = boundPane.gizmoHandles?.length ? pickMovementHandle(boundPane.gizmoHandles, start.x, start.y, p.transformMode === 'rotate' ? 'rotate' : 'move') : null;
      if(p.onSelectNodes&&!down.ctrl&&!gizmoHandle){
        const previewFrame = p.vertexPreviewSequence != null ? p.vertexPreviewFrame : undefined;
        const nodes=visibleMovementPoints(projectMovementNodes(p.model,previewFrame ?? state.frame,p.vertexPreviewSequence ?? p.sequenceIndex,camera,start.width,start.height,previewFrame ?? state.globalTime,state.matrices,p.vanilla),viewportOverlayOptions(p));
        const picked=pickMovementNode(nodes,start.x,start.y,p.selectedNodeIds,13,p.transformMode==='translate');
        if(picked){
          const ids=movementNodeSelection(p.selectedNodeIds||[],picked.node.ObjectId,{multiple:true,shift:down.shift,ctrl:false});
          p.onSelectNodes(ids);down.action='node';
          if(p.onNodeTransform&&p.transformMode==='translate'&&ids.includes(picked.node.ObjectId))state.nodeDrag={ids,pivot:picked.world.clone(),workplane:currentLockedPlane()||(quad ? boundPane.constraintPlane : p.workplane),workplaneEnabled:!!currentLockedPlane()||(quad ? boundPane.constraints !== false : p.workplaneEnabled !== false),delta:new THREE.Vector3(),moved:false,latch:shiftDragLatch(start,dragKeys(event,'translate',p.preferences).shiftKey)};
          invalidate();event.preventDefault();event.stopImmediatePropagation();return;
        }
      }
      // Cut without its handler (Forge picking, read-only) clicks like Select.
      if (p.transformMode === 'select' || p.transformMode === 'cut' || p.sequenceIndex >= 0 || p.playing || down.ctrl && p.onInspectGeoset) { down.action = 'select'; return; }
      const animated = p.vertexPreviewSequence != null;
      const posedEditing = animated || state.nodes.some(node => node.Flags & 120);
      replayStage.settle();
      if (!animated && posedEditing) applyPreviewPose(p, camera);
      const active = editableGeosets(p), selected = selections(p), snapshots = {}, selectedMap = {}, poseInverses = {}, pivot = new THREE.Vector3();
      const editedPose = animated ? {} : null, visiblePivot = new THREE.Vector3(), vertex = new THREE.Vector3();
      let count = 0, posedSelection = false, poseInvertible = true;
      for (const [key, ids] of Object.entries(selected)) {
        const index = Number(key), entry = state.entries[index], invisible = new Set(p.hiddenVertices?.[key] || []);
        if (!active.has(index) || !entry?.group.visible) continue;
        const indices = selectionArray(ids).filter(i => Number.isInteger(i) && i >= 0 && i < entry.geometry.attributes.position.count && !invisible.has(i));
        if (!indices.length) continue;
        selectedMap[index] = indices;
        const display = entry.geometry.attributes.position;
        snapshots[index] = animated ? entry.geoset.Vertices : new Float32Array(display.array);
        if (animated) editedPose[index] = new THREE.BufferAttribute(new Float32Array(snapshots[index]), 3);
        if (posedEditing) {
          const inverseCache = new Map(), skin = entry.geoset.SkinWeights;
          const inverses = indices.map(vertex => {
            const key = skin?.length >= (vertex + 1) * 8 ? `h:${Array.from(skin.subarray(vertex * 8, vertex * 8 + 8)).join(',')}` : `c:${entry.geoset.VertexGroup?.[vertex] ?? -1}`;
            if (!inverseCache.has(key)) inverseCache.set(key, inverseGeosetSkinMatrix(entry.geoset, vertex, state.matrices));
            return inverseCache.get(key);
          });
          if (inverses.some(matrix => !matrix)) poseInvertible = false;
          else if (inverses.some(matrix => !isIdentityMatrix(matrix))) posedSelection = true;
          poseInverses[index] = inverses;
        }
        for (const i of indices) {
          pivot.add(vertex.fromArray(snapshots[index], i * 3));
          if (animated) visiblePivot.add(vertex.fromBufferAttribute(display, i));
          count++;
        }
      }
      if (!count) { down.action = 'select'; return; }
      pivot.multiplyScalar(1 / count);
      const anchor = p.zoomAnchor, anchorIndices = anchor && selectedMap[anchor.geosetIndex];
      if (animated) visiblePivot.multiplyScalar(1 / count);
      if (anchorIndices?.includes(anchor.vertexIndex)) {
        pivot.fromArray(snapshots[anchor.geosetIndex], anchor.vertexIndex * 3);
        if (animated) visiblePivot.fromBufferAttribute(state.entries[anchor.geosetIndex].geometry.attributes.position, anchor.vertexIndex);
      }
      const viewPivot = animated ? visiblePivot : pivot;
      const animatedWorldEdit = animated && posedSelection && poseInvertible;
      if (animatedWorldEdit) {
        for (const key of Object.keys(selectedMap)) {
          snapshots[key] = new Float32Array(state.entries[key].geometry.attributes.position.array);
        }
        pivot.copy(visiblePivot);
      }
      // Align is locked to this view for the whole drag.
      if (down.action === 'scale' && anchor?.kind === 'align' && anchorIndices?.includes(anchor.vertexIndex)) down.align = camera.isOrthographicCamera ? { direction: camera.getWorldDirection(new THREE.Vector3()).toArray() } : { eye: camera.position.toArray() };
      down.pivotScreen = screenPosition(viewPivot, start);
      const lockedPlane = currentLockedPlane(), dragPlane = lockedPlane || (quad ? boundPane.constraintPlane || p.workplane : p.workplane), constrained = !!lockedPlane || (quad ? boundPane.constraints !== false : p.workplaneEnabled !== false);
      // Each piece: every separate piece turns on its own centre. The magnet solves one rotation, so it keeps the shared one.
      let rotatePieces = null;
      if (down.action === 'rotate') {
        const editor = p.rotationEditor || 'vertices';
        // Dragging away from the handles can be switched off: the press then does nothing.
        if (rotationBehavior(p.preferences, editor).offHandle === 'none' && !constrained && !gizmoHandle) return;
        if (p.rotateEachPiece && !p.constrainTransform && p.preferences?.rotation?.eachPiece === true) rotatePieces = Object.fromEntries(Object.entries(selectedMap).map(([key, indices]) => [key, rotationPieces(state.entries[key].geoset.Faces || [], indices, snapshots[key])]));
        down.rotationDrag = beginGizmoRotation({ x: down.x, y: down.y, world: viewPivot, camera, width: start.width, height: start.height, handle: gizmoHandle,
          workplaneEnabled: constrained, workplane: dragPlane, workplaneGrip: constrained ? gizmoHandle : null, preferences: p.preferences, editor, ctrl: dragKeys(event, 'rotate', p.preferences).ctrlKey, reach: screenPivot => selectionReach(selectedMap, animated ? null : snapshots, animated ? null : rotatePieces, screenPivot, start) });
      }
      state.drag = { ...down, paneId: boundPane.id, selections: selectedMap, snapshots, pivot, viewPivot, editedPose, animatedWorldEdit, poseInverses: posedSelection && poseInvertible ? poseInverses : null, workplane: dragPlane, workplaneEnabled: constrained, moveWorkplaneOnShift: p.moveWorkplaneOnShift, handle: gizmoHandle, payload: null, latch: shiftDragLatch(start, dragKeys(event, 'translate', p.preferences).shiftKey), rotatePieces };
      if (down.rotationDrag?.straight) invalidate();
    }
    /** Big selections: how far the selection reaches on screen from its pivot, or each piece from its own centre. */
    function selectionReach(selection, snapshots, pieces, pivot, rect) {
      const at = new THREE.Vector3(), screen = (x, y) => [(x + 1) * rect.width / 2, (1 - y) * rect.height / 2];
      let farthest = 0;
      const measure = (key, indices, cx, cy) => { const vertices = snapshots?.[key] || state.entries[key].geometry.attributes.position.array; for (const index of indices) { at.fromArray(vertices, index * 3).project(camera); const [x, y] = screen(at.x, at.y); farthest = Math.max(farthest, Math.hypot(x - cx, y - cy)); } };
      for (const [key, indices] of Object.entries(selection)) {
        if (!pieces) { measure(key, indices, pivot.x, pivot.y); continue; }
        for (const piece of pieces[key]) { at.fromArray(piece.center).project(camera); measure(key, piece.indices, ...screen(at.x, at.y)); }
      }
      return farthest;
    }
    function spreadOffsets(drag, scale) {
      // Pieces are found once per drag: vertices sharing a face move together.
      drag.pieces ||= Object.fromEntries(Object.entries(drag.selections).map(([key, indices]) => [key, selectedPieces(state.entries[key].geoset.Faces || [], indices)]));
      const groups = new Map();
      for (const [key, indices] of Object.entries(drag.selections)) indices.forEach((index, slot) => {
        const id = `${key}:${drag.pieces[key][slot]}`; if (!groups.has(id)) groups.set(id, { key, indices: [] });
        groups.get(id).indices.push(index);
      });
      const pieces = [...groups.values()], points = pieces.map(({ key, indices }) => indices.flatMap(index => Array.from(drag.snapshots[key].subarray(index * 3, index * 3 + 3))));
      const offsets = spreadPieceOffsets(points, drag.pivot.toArray(), scale), result = {};
      pieces.forEach(({ key, indices }, i) => { const offset = new THREE.Vector3(...offsets[i]); result[key] ||= {}; for (const index of indices) result[key][index] = offset; });
      return result;
    }
    function moveTranslation(drag, end, event) {
      if (drag.handle) {
        const gesture = drag.handleGesture ||= { handle: drag.handle, origin: drag.viewPivot || drag.pivot, camera: camera.clone(), width: end.width, height: end.height };
        return new THREE.Vector3().fromArray(gizmoMoveTranslation(gesture, end.x - drag.x, end.y - drag.y, event.shiftKey));
      }
      const result = solveViewMove(drag, end, event.shiftKey, camera, drag.viewPivot || drag.pivot, end.width, end.height, quad);
      if (quad) drag.movementPixels = result.movementPixels;
      return new THREE.Vector3().fromArray(moveOffset(result, surface.ownerDocument.defaultView, event));
    }
    function showBox(value) { setBox({ ...value, left: value.left + (boundPane.rect?.left || 0), top: value.top + (boundPane.rect?.top || 0) }); }
    function hoverParts(event) {
      const p = latest.current;
      partHover = !event.buttons && !event.altKey && (p.cameraMode === 'work' || p.grabFirst) ? { end: point(event), camera } : null;
      p.onHoverParts?.(partHover);
    }
    function pointerMove(event) {
      if (!down) {
        // Holding Alt over the model turns a drawing tool's drag into a camera rotation; show that.
        const orbitHeld = modifierHeld(event, 'view.orbit', latest.current.preferences);
        if (sketch.tool && altHover !== orbitHeld) { altHover = orbitHeld; invalidate(); }
        hoverMove = { event: { clientX: event.clientX, clientY: event.clientY, shiftKey: partSnap(event), altKey: orbitHeld, buttons: event.buttons }, pane: quad ? panes.find(pane => pane.surface === event.currentTarget) : null };
        hoverFrame.schedule(); return;
      }
      if (down.action === 'sketch') { for (const sample of event.getCoalescedEvents?.() || [event]) sketch.move(point(sample)); return; }
      // A sculpt dab follows the complete pointer path. The stage coalesces its redraw.
      if (down.action === 'parts' && down.parts?.sample) {
        for (const sample of event.getCoalescedEvents?.() || []) down.parts.sample(point(sample));
        down.parts.sample(point(event)); return;
      }
      const rawEnd = point(event), end = down.action === 'select' ? rawEnd : pointerDragPoint(down, rawEnd, down.pointerSensitivity), dx = end.x - down.x, dy = end.y - down.y;
      if ((latest.current.onDoubleClickParts || down.action === 'parts') && Math.hypot(rawEnd.x - down.x, rawEnd.y - down.y) > 5) down.traveled = true;
      if (down.action === 'parts') { end.shift=partSnap(event); down.partsEnd=end; if (down.traveled && down.parts) { partsMove = { parts: down.parts, end }; partsFrame.schedule(); } return; }
      if (down.action === 'normalizer') return;
      if (down.action === 'anchor') { anchorMove = { down, rawEnd }; anchorFrame.schedule(); return; }
      if (down.action === 'zoom') {
        const factor = Math.exp(-dy * .01);
        controls.zoomView(factor / down.zoomFactor); down.zoomFactor = factor;
        controls.update(); return;
      }
      if (down.action === 'select') { if (Math.hypot(dx, dy) > 5) showBox({ left: Math.min(down.x, end.x), top: Math.min(down.y, end.y), width: Math.abs(dx), height: Math.abs(dy) }); return; }
      if (!state.drag && !state.nodeDrag) return;
      // Forge double-clicks tolerate a little hand movement without moving the piece.
      if (latest.current.onDoubleClickParts && !down.traveled) return;
      // Turning around the pivot sums wrapped angle steps; feed every sample so a fast
      // turn between frames cannot flip direction. Repeating the last point adds nothing.
      if (state.drag?.rotationDrag) {
        for (const sample of event.getCoalescedEvents?.() || []) { const at = point(sample), keys = dragKeys(sample, 'rotate', latest.current.preferences); rotationDragDegrees(state.drag.rotationDrag, at.x - down.x, at.y - down.y, down.pointerSensitivity, keys.shiftKey, keys.ctrlKey); }
        const keys = dragKeys(event, 'rotate', latest.current.preferences);
        rotationDragDegrees(state.drag.rotationDrag, rawEnd.x - down.x, rawEnd.y - down.y, down.pointerSensitivity, keys.shiftKey, keys.ctrlKey);
      }
      transformMove = { down, rawEnd, end, dx, dy, clientX: event.clientX, clientY: event.clientY, ...dragKeys(event, state.nodeDrag ? 'translate' : state.drag.action, latest.current.preferences) }; transformFrame.schedule();
    }
    // These run at the start of the next drawn frame, so the drag is drawn in that frame.
    const drawFrames = { request: callback => state.scheduler.frames.request(callback), cancel: id => state.scheduler?.frames.cancel(id) };
    // Hover picking projects every visible vertex and updates Forge cut previews; once per frame.
    let hoverMove = null;
    const hoverFrame = createFrameCoalescer(() => {
      const move = hoverMove; hoverMove = null; if (!move || down) return;
      if (move.pane) bindPane(move.pane);
      hoverParts(move.event); inspectHoveredGeoset(move.event);
      const at = point(move.event), hovered = latest.current.cameraMode === 'work' ? pickMovementHandle(boundPane.gizmoHandles || [], at.x, at.y, latest.current.transformMode === 'rotate' ? 'rotate' : 'move')?.axis : null;
      if (boundPane.hoverAxis !== hovered) { boundPane.hoverAxis = hovered; invalidate(); }
      const p = latest.current, cutHover = p.transformMode === 'cut' && p.onCut && p.cameraMode === 'work' && !move.event.buttons ? cutPick(p, at) : null;
      const nextCut = cutHover && { ...cutHover, pane: boundPane.id };
      if (JSON.stringify(nextCut) !== JSON.stringify(state.cut.hover)) { state.cut.hover = nextCut; invalidate(); }
      if (move.pane) bindPane(activePane);
    }, drawFrames);
    // The zoom-anchor marquee searches every vertex; once per frame with the latest point.
    let anchorMove = null;
    const anchorFrame = createFrameCoalescer(() => {
      const move = anchorMove; anchorMove = null; if (!move || down !== move.down) return;
      const { rawEnd } = move, distance = Math.hypot(rawEnd.x - down.x, rawEnd.y - down.y);
      if (distance > 5) {
        showBox({ left: Math.min(down.x, rawEnd.x), top: Math.min(down.y, rawEnd.y), width: Math.abs(rawEnd.x - down.x), height: Math.abs(rawEnd.y - down.y) });
        down.anchorCandidate = anchorVertexInMarquee(latest.current, down, rawEnd); state.anchorCandidate = down.anchorCandidate; invalidate();
      } else { setBox(null); down.anchorCandidate = state.anchorCandidate = null; invalidate(); }
    }, drawFrames);
    // Forge part drags (mold, extrude, cut) rebuild their meshes; once per frame.
    let partsMove = null;
    const partsFrame = createFrameCoalescer(() => { const move = partsMove; partsMove = null; move?.parts.update(move.end); }, drawFrames);
    // Vertex transforms rebuild wires and update Coords; run them once per frame with the latest point.
    let transformMove = null;
    const transformFrame = createFrameCoalescer(applyTransformMove, drawFrames);
    function applyTransformMove() {
      const drag = state.nodeDrag || state.drag, move = transformMove;
      transformMove = null;
      if (!drag || !move) return;
      const { down, rawEnd, end, dx, dy } = move, event = move; drag.lastMove = move;
      if (drag === state.nodeDrag) {
        drag.delta = moveTranslation(drag, end, event);
        drag.moved = Math.hypot(dx, dy) > 1;
        invalidate(); return;
      }
      const payload ={ selections: drag.selections, geosetIndex: latest.current.selectedGeoset, indices: drag.selections[latest.current.selectedGeoset] || [], pivot: drag.pivot.toArray() };
      const rotation = new THREE.Euler(), scale = new THREE.Vector3(1, 1, 1), translation = new THREE.Vector3();
      if (drag.action === 'translate') {
        translation.copy(moveTranslation(drag, end, event));
        payload.translation = translation.toArray();
      }
      // Align only pulls inward and stops once everything is lined up.
      if (drag.action === 'scale' && drag.align) payload.scale = [1, 1, 1].fill(Math.min(1, dragScale(dx)[0]));
      else if (drag.action === 'scale') { scale.fromArray(dragScale(dx, drag.workplane, event.shiftKey)); payload.scale = scale.toArray(); payload.allowSingularScale = true; }
      // Resize with Ctrl held moves each piece toward or away from the pivot and keeps its size.
      const spread = drag.action === 'scale' && !drag.align && event.ctrlKey ? spreadOffsets(drag, scale.toArray()) : null;
      if (drag.action === 'rotate') {
        const angle = rotationDragDegrees(drag.rotationDrag, rawEnd.x - down.x, rawEnd.y - down.y, down.pointerSensitivity, event.shiftKey, event.ctrlKey);
        const degrees = [0, 0, 0], axis = drag.rotationDrag.axisName;
        if (axis) degrees['XYZ'.indexOf(axis)] = angle;
        payload.rotation = degrees; rotation.set(...degrees.map(THREE.MathUtils.degToRad));
        if (drag.rotatePieces) payload.pieces = drag.rotatePieces;
      }
      const constrained=latest.current.constrainTransform?.(payload);
      if(constrained)Object.assign(payload,constrained);
      const vertex = new THREE.Vector3(), pieceCenter = new THREE.Vector3();
      for (const [key, indices] of Object.entries(drag.selections)) {
        const entry = state.entries[key], display = entry.geometry.attributes.position;
        const position = drag.editedPose?.[key] || display;
        if (!drag.editedPose) position.array.set(drag.snapshots[key]);
        for (const piece of drag.rotatePieces?.[key] || []) {
          pieceCenter.fromArray(piece.center);
          for (const index of piece.indices) { vertex.fromArray(drag.snapshots[key], index * 3).sub(pieceCenter).applyEuler(rotation).add(pieceCenter); position.setXYZ(index, vertex.x, vertex.y, vertex.z); }
        }
        if (!drag.rotatePieces) for (const index of indices) {
          if (spread) vertex.fromArray(drag.snapshots[key], index * 3).add(spread[key][index]);
          else if (drag.align) vertex.fromArray(alignTowardView(Array.from(drag.snapshots[key].subarray(index * 3, index * 3 + 3)), drag.pivot.toArray(), drag.align, 1 - payload.scale[0]));
          else vertex.fromArray(drag.snapshots[key], index * 3).sub(drag.pivot).multiply(scale).applyEuler(rotation).add(drag.pivot).add(translation);
          position.setXYZ(index, vertex.x, vertex.y, vertex.z);
        }
        const positions=constrained?.modelPositions?.[key];
        if(positions)indices.forEach((index,i)=>position.setXYZ(index,...positions.slice(i*3,i*3+3)));
        if (drag.animatedWorldEdit) {
          // The gesture is solved on the frozen mesh. Keep its inverse-skinned
          // base positions for commit and for any resample during the drag.
          for (const [slot, index] of indices.entries()) {
            vertex.fromBufferAttribute(position, index).applyMatrix4(drag.poseInverses[key][slot]);
            position.setXYZ(index, vertex.x, vertex.y, vertex.z);
          }
        }
        if (drag.editedPose) skinEditedVertices(entry, drag, key);
        display.needsUpdate = true; entry.geometry.computeBoundingSphere(); updateWideWireGeometry(entry);
      }
      if (drag.animatedWorldEdit || drag.action === 'translate' && drag.poseInverses || drag.align || spread) {
        const modelPositions = {};
        for (const [key, indices] of Object.entries(drag.selections)) {
          const position = drag.editedPose?.[key] || state.entries[key].geometry.attributes.position, inverses = drag.editedPose ? null : drag.poseInverses?.[key], values = [];
          for (let slot = 0; slot < indices.length; slot++) {
            vertex.fromBufferAttribute(position, indices[slot]); if (inverses) vertex.applyMatrix4(inverses[slot]);
            values.push(vertex.x, vertex.y, vertex.z);
          }
          modelPositions[key] = values;
        }
        payload.modelPositions = modelPositions;
      }
      // Coords follows the preview without changing the document or undo history.
      if (latest.current.onTransformPreview) {
        const center = [0, 0, 0]; let count = 0;
        for (const [key, indices] of Object.entries(drag.selections)) {
          const positions = payload.modelPositions?.[key], edited = (drag.editedPose?.[key] || state.entries[key].geometry.attributes.position).array;
          for (let slot = 0; slot < indices.length; slot++) {
            for (let axis = 0; axis < 3; axis++) center[axis] += positions ? positions[slot * 3 + axis] : edited[indices[slot] * 3 + axis];
            count++;
          }
        }
        latest.current.onTransformPreview(center.map(value => value / count));
      }
      // Projection roundoff must not turn exactly one pixel into a committed drag.
      drag.payload = payload; drag.moved = drag.action === 'translate' && quad && !drag.handle ? drag.movementPixels > 1 + 1e-7 : Math.hypot(dx, dy) > 1;
      // A snap that lands on no turn at all leaves nothing to commit.
      if (drag.rotationDrag?.snapped && drag.rotationDrag.degrees === 0) drag.moved = false;
      invalidate();
    }
    function pointerUp(event) {
      anchorFrame.flush();
      rotating = false; latest.current.onCameraGestureChange?.(false);
      surface.style.cursor = viewportCursor(latest.current.cameraMode, latest.current.rotationNormals ? 'rotateNormals' : latest.current.transformMode, false, latest.current.idleCursor);
      const start = down; down = null; setBox(null); controls.enabled = true;
      if (latest.current.onDoubleClickParts) {
        const end = point(event);
        const click = start && ['select', 'translate', 'scale', 'rotate', 'parts'].includes(start.action) && !start.traveled && Math.hypot(end.x - start.x, end.y - start.y) <= 5;
        editClicks = click ? Math.min(2, editClicks + 1) : 0;
      }
      if (!start) return;
      if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
      if (start.action === 'sketch') { if (event.type === 'pointercancel') sketch.cancel(); else sketch.end(); return; }
      if (start.action === 'parts') { partsFrame.flush(); if (start.parts) start.parts.finish(); else latest.current.onCancelPartDrag?.(); return; }
      if(start.action==='node'){
        transformFrame.flush();
        const drag=state.nodeDrag;state.nodeDrag=null;
        if(event.type!=='pointercancel'&&drag?.moved)latest.current.onNodeTransform?.({nodeIds:drag.ids,mode:'move',space:'world',values:drag.delta.toArray(),restPose:true,workplaneEnabled:drag.workplaneEnabled,workplane:drag.workplane});
        invalidate();return;
      }
      transformFrame.flush();
      const drag = state.drag; state.drag = null;
      if (drag) {
        latest.current.onTransformPreview?.(null);
        if (drag.moved && drag.payload) latest.current.onTransform?.(drag.payload);
        state.dirty = true; state.selectionKey = ''; invalidate(); return;
      }
      if (start.action === 'anchor') {
        state.anchorCandidate = null; invalidate();
        if (start.anchorCandidate) latest.current.onChooseZoomAnchor?.(start.anchorCandidate);
        return;
      }
      if (start.action === 'cut') {
        const end = point(event);
        if (event.type !== 'pointercancel' && Math.hypot(end.x - start.x, end.y - start.y) <= 5) cutClick(latest.current, end);
        return;
      }
      if (start.action !== 'select') return;
      const end = point(event), distance = Math.hypot(end.x - start.x, end.y - start.y), p = latest.current;
      syncAnimatedBillboards(p);
      if (distance <= 5 && start.ctrl && p.onInspectGeoset) {
        const geometry = state.entries.flatMap((entry, index) => entry?.group.visible ? [{ index, faces: entry.geometry.index.array, vertices: entry.geometry.attributes.position.array }] : []);
        const hit = pickPreviewGeoset(projectPreviewGeosets(geometry, camera, end.width, end.height), end.x, end.y);
        if (hit) p.onInspectGeoset(hit.index);
        return;
      }
      // Every render mode stays editable; textured mode can reject vertices hidden by the surface.
      if (p.onSelectParts) {
        p.onSelectParts({ start, end, camera, grabThrough: p.grabThrough, mode: p.mode });
        return;
      }
      if (p.vertexSelection !== false) {
        const editable = editableGeosets(p), previousSelection = selections(p), found = {}, screen = new THREE.Vector3(), marqueeRadius = Math.max(3, visualOptions(p.preferences).vertexSize / 2); let closest = 5, nearest = null;
        const visibleOnly = p.mode === 'textured' && p.grabThrough === false;
        const selectionDepth = visibleOnly ? createOverlayDepth(projectPreviewGeosets(state.entries.flatMap((entry, index) => entry?.group.visible ? [{ index, faces: entry.geometry.index.array, vertices: entry.geometry.attributes.position.array }] : []), camera, end.width, end.height), end.width, end.height) : null;
        for (const geosetIndex of editable) {
          const entry = state.entries[geosetIndex], hidden = new Set(p.hiddenVertices?.[geosetIndex] || []); if (!entry?.group.visible) continue;
          const position = entry.geometry.attributes.position; found[geosetIndex] = [];
          for (let i = 0; i < position.count; i++) {
            if (hidden.has(i)) continue;
            screen.fromBufferAttribute(position, i).project(camera); if (screen.z < -1 || screen.z > 1) continue;
            const x = (screen.x + 1) * end.width / 2, y = (1 - screen.y) * end.height / 2;
            if (selectionDepth?.isOccludedForSelection({ x, y, z: screen.z })) continue;
            if (distance > 5) { if (marqueeContainsPoint([x, y], start, end, marqueeRadius)) found[geosetIndex].push(i); }
            else { const d = Math.abs(x - end.x) + Math.abs(y - end.y); if (d < closest) { closest = d; nearest = [geosetIndex, i]; } }
          }
        }
        if (nearest) found[nearest[0]].push(nearest[1]);
        else if (distance <= 5) {
          // Editing picks both sides independently of material culling. The
          // shared barycentric-depth picker retains first-face coincident ties.
          const geosets = [...editable].flatMap(index => {
            const entry = state.entries[index], hidden = new Set(p.hiddenVertices?.[index] || []);
            if (!entry?.group.visible) return [];
            const faces = entry.geometry.index?.array || [], visibleFaces = [];
            for (let i = 0; i + 2 < faces.length; i += 3) if (![faces[i], faces[i+1], faces[i+2]].some(id => hidden.has(id))) visibleFaces.push(faces[i], faces[i+1], faces[i+2]);
            return [{ index, vertices: entry.geometry.attributes.position.array, faces: new Uint32Array(visibleFaces) }];
          });
          const hit = pickPreviewGeoset(projectPreviewGeosets(geosets, camera, end.width, end.height), end.x, end.y);
          if (hit) found[hit.index].push(...hit.ids);
        }
        const next = start.shift || start.ctrl ? { ...previousSelection } : {};
        for (const index of editable) next[index] = applySelection(selectionArray(previousSelection[index]), found[index] || [], start);
        emitSelection(p, next);
        return;
      }
      if (distance > 5) return;
      pointer.set(end.x / end.width * 2 - 1, 1 - end.y / end.height * 2); raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(state.entries.flatMap(entry => entry?.meshes.filter(m => m.visible) || []), false);
      const hit = hits.find(h => h.object.parent?.visible);
      if (hit) p.onSelectGeoset?.(hit.object.userData.geosetIndex);
    }
    function doubleClickParts(event) {
      const p = latest.current;
      if (!p.onDoubleClickParts || editClicks < 2 || event.button !== 0 || cameraAction(event) !== 'work') return;
      editClicks = 0;
      const end = point(event);
      p.onDoubleClickParts({ start: { ...end, shift: modifierHeld(event, 'select.add', p.preferences) }, end, camera, grabThrough: false, mode: p.mode });
    }
    function cancelGesture() {
      if (state.nodeDrag || state.drag) clearMoveLock(surface.ownerDocument.defaultView);
      editClicks = 0;
      partsFrame.cancel(); partsMove = null; anchorFrame.cancel(); anchorMove = null;
      if (down?.action === 'parts') down.parts?.cancel();
      if (down?.action === 'sketch') sketch.cancel();
      state.nodeDrag=null; transformFrame.cancel(); transformMove = null;
      rotating = false; latest.current.onCameraGestureChange?.(false);
      const drag = state.drag;
      if (drag) latest.current.onTransformPreview?.(null);
      if (drag && !drag.editedPose) for (const [key, vertices] of Object.entries(drag.snapshots)) {
        const position = state.entries[key]?.geometry.attributes.position;
        if (position) { position.array.set(vertices); position.needsUpdate = true; }
      }
      if (quad && down && surface.hasPointerCapture(down.pointerId)) surface.releasePointerCapture(down.pointerId);
      state.drag = null; state.anchorCandidate = null; down = null; setBox(null); controls.enabled = true; state.dirty = true; invalidate();
    }
    state.cancelNormalizer = () => { if (down?.action === 'normalizer') cancelGesture(); };
    const frameModel = event => { cancelGesture(); state.fit(event.detail?.selection === true); };
    // View AI work: bring the part the AI works on back into view when most of it is off screen;
    // never during the user's own drag. Only the editor's own viewport (aiFollow) listens.
    const aiFollow = event => {
      const points = event.detail?.rest, view = state.camera || camera;
      if (!latest.current.aiFollow || down || !needsFit(points, p => new THREE.Vector3(p[0], p[1], p[2]).project(view).toArray())) return;
      state.fit(false, points); invalidate();
    };
    const viewCamera = event => { cancelGesture(); if (quad) activatePane(panes.find(pane => pane.id === 'perspective')); if (applyModelCamera(perspective, controls, event.detail)) { camera = perspective; state.camera = camera; state.appliedView = 'perspective'; invalidate(); } };
    window.addEventListener('mdlxl-view-camera', viewCamera);
    const cancelKey = event => { if (!quad && event.key === 'Escape' && down) { cancelGesture(); event.preventDefault(); } };
    const gestureKey = event => {
      // A drag key pressed or let go mid-drag redraws at once. Resize's plane lock waits for the mouse, as it always has.
      const held = state.nodeDrag || state.drag;
      if (held && isModifierKey(event.key)) {
        transformFrame.flush();
        const kind = state.nodeDrag ? 'translate' : held.action, last = held.lastMove, keys = dragKeys(event, kind, latest.current.preferences);
        const redraw = last && (['translate', 'rotate'].includes(kind) && keys.shiftKey !== last.shiftKey || (kind === 'scale' || held.rotationDrag?.snap) && keys.ctrlKey !== last.ctrlKey);
        if (redraw) { transformMove = {...last, ...keys}; transformFrame.schedule(); invalidate(); }
      }
      if (isModifierKey(event.key)) {
        const shift = partSnap(event);
        // A frame waiting from the last move carries the previous lock key state.
        if (down?.action === 'parts' && down.traveled && down.partsEnd.shift !== shift) {
          partsFrame.cancel(); partsMove = null;
          down.partsEnd = { ...down.partsEnd, shift };
          down.parts?.update(down.partsEnd);
        } else if (!down && hoverMove && hoverMove.event.shiftKey !== shift) {
          hoverMove.event.shiftKey = shift; hoverFrame.flush();
        } else if (!down && !hoverMove && partHover && partHover.end.shift !== shift) {
          partHover = { ...partHover, end: { ...partHover.end, shift } };
          latest.current.onHoverParts?.(partHover);
        }
      }
      if (!quad) return;
      if (event.key === 'Escape' && event.type === 'keydown' && down) { cancelGesture(); event.preventDefault(); event.stopPropagation(); }

    };
    // Hotkeys consumes Escape before viewport key listeners. Its Clear command
    // gives an in-progress drag first refusal through this cancelable event.
    const cancelCommand = event => { if (down) { cancelGesture(); event.preventDefault(); return true; } if (cutStart(latest.current)) { clearCut(); invalidate(); event.preventDefault(); return true; } if (!event.detail?.history && latest.current.onCancelPartDrag?.()) { event.preventDefault(); return true; } return false; };
    const claimWindowKey = claim => {
      const {event,localWindow}=claim.detail,canvas=renderer.domElement;
      // Forge's Undo and Redo do not edit behind a drag: they cancel it (historyAction in ForgeShapes.jsx).
      const cancelsDrag=()=>latest.current.historyCancelsDrag&&['undo','redo'].some(id=>claim.detail.shortcuts?.[id]?.includes(chordFromEvent(event)));
      claim.detail.claims.push({priority:0,run:()=>!cancelsDrag()&&holdGestureKey(claim.detail,canvas,()=>!!down&&down.action!=='zoom')});
      if(event.key!=='Escape'||(event.target?.ownerDocument||document)!==canvas.ownerDocument||!canvas.getClientRects().length||localWindow&&!localWindow.contains(canvas))return;
      claim.detail.claims.push({priority:0,run:()=>cancelCommand(claim)});
    };
    const contextMenu = event => event.preventDefault();
    const pointerLeave = event => { if (!down) { const pane = quad ? panes.find(pane => pane.surface === event.currentTarget) : singlePane; if (pane?.hoverAxis) { pane.hoverAxis = null; invalidate(); } hoverFrame.cancel(); hoverMove = null; clearHoveredGeoset(); partHover=null; if (state.cut.hover) { state.cut.hover = null; invalidate(); } latest.current.onHoverParts?.(null); } };
    bindInput(singlePane);
    window.addEventListener('mdlvis-frame', frameModel); window.addEventListener('mdlxl-ai-follow', aiFollow); window.addEventListener('keydown', cancelKey); window.addEventListener('keydown', gestureKey, true); window.addEventListener('keyup', gestureKey, true);
    window.addEventListener('mdlxl-cancel-gesture', cancelCommand);
    window.addEventListener('mdlxl-window-key',claimWindowKey);
    const stopPressLost = onMousePressLost(() => { if (down) cancelGesture(); });
    const unwatchContext = watchContextLoss(renderer.domElement, () => { state.scheduler?.dispose(); setError('The graphics context was lost. Reload the editor to restore the viewport. Save your work first.'); });

    let callbackTime = performance.now();
    // View AI work: a finished AI step replays here, in this view's own frame.
    const replayPoint = new THREE.Vector3(), replayWritten = new Set();
    const replayPosition = (entry, rest) => {
      const position = entry.geometry.attributes.position;
      if (state.matrices) skinGeoset(rest === entry.geoset.Vertices ? entry.geoset : { ...entry.geoset, Vertices: rest }, state.matrices, position.array);
      else position.array.set(rest);
      position.needsUpdate = true; updateWideWireGeometry(entry);
    };
    const replayView = (pane, view) => {
      const scale = renderer.domElement.width / Math.max(1, viewportHost.clientWidth), rect = quad && pane.rect ? pane.rect : { left: 0, top: 0, width: viewportHost.clientWidth, height: viewportHost.clientHeight };
      const x = rect.left * scale, y = rect.top * scale, width = rect.width * scale, height = rect.height * scale;
      view.updateMatrixWorld();
      return { x, y, width, height, key: view.matrixWorldInverse.elements.join() + '|' + view.projectionMatrix.elements.join() + '|' + width + 'x' + height,
        project(px, py, pz, out) { replayPoint.set(px, py, pz).project(view); if (!(replayPoint.z >= -1 && replayPoint.z <= 1)) return false; out[0] = x + (replayPoint.x + 1) * width / 2; out[1] = y + (1 - replayPoint.y) * height / 2; return true; } };
    };
    const replayStage = createReplayStage({
      kind: 'editor', host: viewportHost,
      target: () => ({ documentId: latest.current.aiFollow ? latest.current.aiDocument : null, revision: latest.current.revision }),
      size: () => ({ width: renderer.domElement.width, height: renderer.domElement.height }),
      source: () => { if (state.disposed || !state.scheduler) return null; render(performance.now(), 0); return renderer.domElement; },
      viewports: () => quad ? panes.slice(1).map(pane => replayView(pane, pane === boundPane ? camera : pane.camera)) : [replayView(singlePane, camera)],
      geometry: {
        count: () => state.entries.length,
        length: index => state.entries[index]?.geometry.attributes.position.array.length ?? -1,
        write(index, rest) { const entry = state.entries[index]; if (!entry) return false; replayPosition(entry, rest); replayWritten.add(index); return true; },
        uv(index, sets) {
          const entry = state.entries[index]; if (!entry) return false;
          for (const [layerIndex, mesh] of entry.meshes.entries()) {
            const set = sets[entry.layers[layerIndex].CoordId || 0] || sets[0], uv = mesh.geometry.attributes.uv;
            if (set && uv.array.length === set.length) { uv.array.set(set); uv.needsUpdate = true; }
          }
          replayWritten.add(index); return true;
        },
        restore() {
          for (const index of replayWritten) {
            const entry = state.entries[index]; if (!entry) continue;
            if (entry.geometry.attributes.position.array.length === entry.geoset.Vertices.length) replayPosition(entry, entry.geoset.Vertices);
            for (const mesh of entry.meshes) { const uv = mesh.geometry.attributes.uv; if (mesh.userData.baseUV?.length === uv.array.length) { uv.array.set(mesh.userData.baseUV); uv.needsUpdate = true; } }
          }
          replayWritten.clear(); state.dirty = true; state.scheduler?.invalidate();
        },
      },
      displayed: (index, rest) => { const entry = state.entries[index]; return !entry ? null : !rest ? entry.geometry.attributes.position.array : state.matrices ? skinGeoset({ ...entry.geoset, Vertices: rest }, state.matrices) : rest; },
      nodePoint: (id, at) => { const matrix = id != null && state.matrices?.get(id); return matrix ? replayPoint.fromArray(at).applyMatrix4(matrix).toArray() : at; },
      blocked: () => !!(state.drag || state.nodeDrag),
      invalidate: () => state.scheduler?.invalidate(),
    });
    function render(now, delta) {
      const visible = quad ? panes.slice(1) : [singlePane];
      renderer.setScissorTest(quad);
      for (const pane of visible) {
        bindPane(pane);
        const { left, top, width, height } = pane.rect;
        renderer.setViewport(left, viewportHost.clientHeight - top - height, width, height);
        renderer.setScissor(left, viewportHost.clientHeight - top - height, width, height);
        if (renderPane(now, delta) === false) { bindPane(activePane); return false; }
      }
      bindPane(activePane);
      syncAnimatedBillboards(latest.current);
      replayStage.end();
    }
    function renderPane(now, delta) {
      if (state.disposed) return;
      const p = latest.current, renderGraphics = graphicsOptions(p.preferences), visual = visualOptions(p.preferences), appearance = viewportAppearanceOptions(p.preferences);
      const lighting = previewLighting(p.preferences); configurePreviewLights(ambient, key, lighting);
      if (p.clayLook) {
        ambient.color.set(0xe6ecf5);
        ambient.groundColor.set(0x5a4a42);
        ambient.intensity = Math.PI * 0.6;
        key.intensity = Math.PI;
      }
      back.visible = !!p.clayLook && renderGraphics.lighting;
      surface.style.cursor = sketch.tool && !rotating && !altHover && p.cameraMode === 'work' ? SKETCH_CURSORS[sketch.tool] : viewportCursor(p.cameraMode, p.rotationNormals ? 'rotateNormals' : p.transformMode, rotating || sketch.tool && altHover, p.idleCursor);
      sketch.resolution(surface.clientWidth, surface.clientHeight);
      const overlayHost = quad ? surface : viewportHost;
      syncViewportBackground(appearance);
      ambient.visible = key.visible = renderGraphics.lighting;
      if (p.sequenceIndex !== state.sequenceIndex || !p.playing || !state.wasPlaying || (p.time !== state.lastExternalTime && Math.abs(p.time - (state.lastReportedFrame ?? -Infinity)) > 1)) state.frame = p.time || 0;
      state.sequenceIndex = p.sequenceIndex; state.lastExternalTime = p.time; state.wasPlaying = p.playing;
      if (p.playing && p.sequenceIndex >= 0) {
        state.globalTime += delta;
        state.frame = advanceSequence(p.model?.Sequences?.[p.sequenceIndex], state.frame, delta);
        if (now - callbackTime > 32) { callbackTime = now; state.lastReportedFrame = state.frame; p.onTimeChange?.(state.frame); }
      }
      const overlays = viewportOverlayOptions(p);
      const showMarkers = overlays.bones || overlays.boneLines || overlays.nodes || overlays.attachments || overlays.particles || overlays.ribbons || overlays.events || overlays.sounds || overlays.lights;
      const clipRadius = modelClipRadius(p.model, state.center, state.radius);
      grid.update(p.preferences, p.workplane, overlays.grid, overlays.axes, surface.clientWidth, surface.clientHeight, quad ? { camera, target: controls.target, settings: appearance.quadView.grid } : null);
      platform.update(p.preferences, state.center, state.radius, state.floor || 0);
      const selectedMap = selections(p), editable = editableGeosets(p), active = new Set(p.visibleGeosets ?? editable);
      // Everything in the key comes from the props, which only change when React renders: serialise once per
      // render, not once per drawn frame (orbiting draws every frame, four times over in Quad View).
      if (state.selectionKeyProps !== p) { state.selectionKeyProps = p; state.selectionKeyText = `${JSON.stringify(selectedMap,(_, value) => value instanceof Set ? [...value] : value)}|${[...active].join(',')}|${JSON.stringify(p.hiddenVertices, (_, value) => value instanceof Set ? [...value] : value)}|${p.mode}|${p.sequenceIndex}|${p.transformMode}|${JSON.stringify(visual)}`; }
      const selectionKey = state.selectionKeyText;
      const animated = p.vertexPreviewSequence != null, poseSequence = p.vertexPreviewSequence ?? p.sequenceIndex;
      const interval = p.model?.Sequences?.[poseSequence]?.Interval;
      const frame = animated ? p.vertexPreviewFrame : state.frame, globalTime = animated ? frame : state.globalTime;
      const rgbPreview = p.rgbPreview && !animated;
      const rgbState = vertexRgbPreviewState(p.model, { enabled: rgbPreview, sequenceIndex: rgbPreview ? p.rgbPreviewSequenceIndex : poseSequence, frame, globalTime });
      const animOptions = { interval, globalSequences: p.model?.GlobalSequences, globalTime };
      // Camera-facing bones only follow the camera when the pose uses it (animated or preview); in editing they
      // stay put, so turning the camera must not re-pose every vertex.
      const billboardChanged = (animated || previewBillboarding(p)) && !state.sampledPoseOrientation?.equals(camera.quaternion) && state.nodes.some(node => node.Flags & 120);
      const changed = state.dirty || billboardChanged || p.playing || state.sampledFrame !== frame || state.sampledSequence !== poseSequence || (showMarkers && !state.sampledSkeleton) || state.sampledExplicitOverlays !== overlays.explicit;
      if (changed && p.model && (!state.drag || state.drag.editedPose)) {
        applyPreviewPose(p, camera, poseSequence, frame, globalTime);
        state.sampledFrame = frame; state.sampledSequence = poseSequence; state.sampledSkeleton = showMarkers; state.sampledExplicitOverlays = overlays.explicit; state.dirty = false;
      }
      replayStage.begin(now);
      const hidden = p.hiddenGeosets instanceof Set ? p.hiddenGeosets : new Set(p.hiddenGeosets || []);
      const liveDepthBounds = [];
      for (let index = 0; index < state.entries.length; index++) {
        const entry = state.entries[index]; if (!entry) continue;
        const chosen = active.has(index), selection = selectionArray(selectedMap[index]);
        const hovered = p.hoveredGeoset === index;
        const geosetAnim = state.geosetAnims.get(index);
        const alpha = poseSequence >= 0 ? sampleTrack(geosetAnim?.Alpha, frame, { ...animOptions, fallback: 1 }) : typeof geosetAnim?.Alpha === 'number' ? geosetAnim.Alpha : 1;
        entry.group.visible = hovered || (!hidden.has(index) && (alpha > .001 || !animated && p.mode !== 'textured'));
        if (camera.isOrthographicCamera && entry.group.visible && entry.geometry.boundingSphere) liveDepthBounds.push(entry.geometry.boundingSphere);
        entry.hoverWire.visible = hovered; entry.hoverPoints.visible = hovered && appearance.geosetHighlight.type === 'wire-vertices' && (!chosen || editable.has(index));
        const pureWireframe = p.mode === 'wireframe' || p.mode === 'vertices';
        const activeAppearance = chosen ? appearance.selectedGeoset : appearance.otherGeoset;
        const pointDepth = viewportPointDepth(pureWireframe, appearance.xrayVertices, p.mode === 'textured' && p.grabThrough === true);
        const editOverlay = p.modelingOverlay?.[index];
        const showPoints = overlays.vertices && editable.has(index) && (!editOverlay || editOverlay.mode === 'Vertices'), showHiddenPoints = showPoints && pointDepth.showHidden;
        entry.points.visible = entry.selectedPoints.visible = showPoints;
        entry.hiddenPoints.visible = entry.hiddenSelectedPoints.visible = showHiddenPoints;
        configurePointMaterial(entry.points.material, appearance.unselectedVertex, markerTexture(appearance.unselectedVertex.style));
        configurePointMaterial(entry.hiddenPoints.material, appearance.unselectedVertex, markerTexture(appearance.unselectedVertex.style));
        configurePointMaterial(entry.selectedPoints.material, appearance.selectedVertex, markerTexture(appearance.selectedVertex.style));
        configurePointMaterial(entry.hiddenSelectedPoints.material, appearance.selectedVertex, markerTexture(appearance.selectedVertex.style));
        if (editOverlay) {
          entry.points.material.color.set(0x222222); entry.hiddenPoints.material.color.set(0x222222);
          entry.selectedPoints.material.color.set(0xff9a22); entry.hiddenSelectedPoints.material.color.set(0xff9a22);
        }
        entry.points.material.depthTest = entry.selectedPoints.material.depthTest = pointDepth.depthTest;
        entry.hiddenPoints.material.depthTest = entry.hiddenSelectedPoints.material.depthTest = true;
        entry.wire.visible = !!editOverlay || pureWireframe || overlays.wires;
        entry.hiddenWire.visible = pureWireframe && visual.occludedOpacity > 0 && activeAppearance.opacity > 0;
        // Textured/solid General View already produces the correct depth from
        // its real materials, including alpha-tested holes and translucent
        // layers. The geometry-only prepass is reserved for modes where those
        // surface meshes are absent; otherwise it turns alpha planes opaque.
        entry.depth.visible = needsSolidDepthPrepass(p.mode);
        configureWideLine(entry.wire.material, activeAppearance, surface.clientWidth, surface.clientHeight);
        // Hidden-line wireframe draws the edges the mesh hides as faint dashes.
        const hiddenLine = appearance.wireMode === 'hidden-line';
        configureWideLine(entry.hiddenWire.material, hiddenLine ? { ...activeAppearance, style: 'dashed', spacing: HIDDEN_LINE_DASH[0] } : activeAppearance, surface.clientWidth, surface.clientHeight, visual.occludedOpacity * (hiddenLine ? HIDDEN_LINE_FADE : 1));
        if (editOverlay) {
          configureWideLine(entry.wire.material, { color: editOverlay.preview?'#ffae38':'#303030', thickness: editOverlay.preview?2:1, opacity: editOverlay.preview?1:.7, style: 'solid' }, surface.clientWidth, surface.clientHeight);
          entry.wire.material.depthTest = !editOverlay.preview;
          configureWideLine(entry.selectedWire.material, { color: '#ff9a22', thickness: 1.7, opacity: 1, style: 'solid' }, surface.clientWidth, surface.clientHeight);
          entry.selectedWire.visible = editOverlay.selectedEdgeIndices.length > 0;
          entry.selectedSurface.visible = !pureWireframe && editOverlay.selectedFaceIndices.length > 0;
          entry.selectedWire.material.depthTest = entry.selectedSurface.material.depthTest = !editOverlay.preview;
          if (entry.appliedOverlay !== editOverlay) {
            entry.selectedEdgeIndices = editOverlay.selectedEdgeIndices;
            entry.selectedSurface.geometry.setIndex(editOverlay.selectedFaceIndices);
            updateWideWireGeometry(entry); entry.appliedOverlay = editOverlay;
          }
        }
        configureGeosetHighlightMaterial(entry.hoverWire.material, entry.hoverPoints.material, appearance.geosetHighlight);
        for (let layerIndex = 0; layerIndex < entry.meshes.length; layerIndex++) {
          const mesh = entry.meshes[layerIndex], material = mesh.material, layer = entry.layers[layerIndex];
          applyPreviewMaterialLighting(material, lighting);
          const coverage = layer.FilterMode === 1 && renderGraphics.antialias;
          if (material.alphaToCoverage !== coverage) { material.alphaToCoverage = coverage; material.needsUpdate = true; }
          mesh.visible = !pureWireframe && (p.mode === 'textured' || layerIndex === 0);
          const textureIndex = Math.round(sampleTrack(layer.TextureID, frame, { ...animOptions, fallback: 0 }));
          const textureInfo = p.model?.Textures?.[textureIndex];
          const textured = p.mode === 'textured' && renderGraphics.textures;
          // A geoset without a material (a new Forge item) shows its clay colour.
          const map = !textured || entry.clay !== undefined || textureInfo?.ReplaceableId === 1 ? null : textureInfo?.ReplaceableId === 2 ? state.teamGlow : state.textures.get(textureIndex) || state.checker;
          if (material.map !== map) { material.map = map; material.needsUpdate = true; }
          material.color.set(material.vertexColors ? 0xffffff : textured && entry.clay !== undefined ? entry.clay : textured ? textureInfo?.ReplaceableId === 1 || textureInfo?.ReplaceableId === 2 ? p.teamColor : 0xffffff : (p.rgbPreview || animated) ? 0xffffff : p.surfaceColors?.[index] ?? COLORS[index % COLORS.length]);
          material.userData.geosetTint.value.set(1, 1, 1);
          if ((animated || p.rgbPreview || p.presentation === 'preview') && !pureWireframe) {
            const sampled = sampleGeosetAnimation(p.model, index, rgbState.frame, rgbState.sequenceIndex, rgbState.globalTime);
            material.userData.geosetTint.value.fromArray(sampled.color);
          }
          material.opacity = editOverlay?.preview ? .45 : textured ? Math.max(0, Math.min(1, alpha * sampleTrack(layer.Alpha, frame, { ...animOptions, fallback: 1 }))) : 1;
          material.userData.additiveScale.value = textured && !editOverlay?.preview && layer.FilterMode === 3 ? material.opacity : 1;
          const transparent = !!editOverlay?.preview || textured && ((layer.FilterMode || 0) >= 2 || material.opacity < 1);
          if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
          // Clockwise faces are culled; counterclockwise winding is front-facing.
          material.side = layer.Shading & 16 ? THREE.DoubleSide : THREE.FrontSide;
          material.depthWrite = !editOverlay?.preview && (!textured || (!(layer.Shading & 128) && (layer.FilterMode || 0) < 2));
          material.blending = textured ? material.userData.layerBlending : THREE.NormalBlending;
          material.alphaTest = textured && layer.FilterMode === 1 ? .75 : 0;
          material.depthTest = !textured || !(layer.Shading & 64);
          if (changed && Number.isInteger(layer.TVertexAnimId) && layer.TVertexAnimId >= 0) {
            const uv = mesh.geometry.attributes.uv, baseUV = mesh.userData.baseUV, textureAnim = p.model?.TextureAnims?.[layer.TVertexAnimId];
            uv.array.set(baseUV);
            if (textureAnim && poseSequence >= 0) {
              const translation = new THREE.Vector3().fromArray(sampleTrack(textureAnim.Translation, frame, { ...animOptions, fallback: [0, 0, 0] }));
              const rotation = new THREE.Quaternion().fromArray(sampleTrack(textureAnim.Rotation, frame, { ...animOptions, fallback: [0, 0, 0, 1], quaternion: true }));
              const scale = new THREE.Vector3().fromArray(sampleTrack(textureAnim.Scaling, frame, { ...animOptions, fallback: [1, 1, 1] }));
              const transform = new THREE.Matrix4().compose(translation, rotation, scale), value = new THREE.Vector3();
              for (let vertex = 0; vertex < uv.count; vertex++) { value.set(baseUV[vertex * 2], baseUV[vertex * 2 + 1], 0).applyMatrix4(transform); uv.setXY(vertex, value.x, value.y); }
            }
            uv.needsUpdate = true;
          }
        }
        if (selectionKey !== state.selectionKey) {
          if (chosen) {
            const indices = viewportPointIndices(entry.geometry.attributes.position.count, selection, p.hiddenVertices?.[index]);
            entry.points.geometry.setIndex(indices.unselected); entry.hiddenPoints.geometry.setIndex(indices.unselected);
            entry.selectedPoints.geometry.setIndex(indices.selected); entry.hiddenSelectedPoints.geometry.setIndex(indices.selected);
          }
        }
      }
      state.selectionKey = selectionKey;
      controls.update();
      updateDepthClipping(camera, state.center, clipRadius, quad ? grid.userData.extent : gridDepthExtent(state.center, gridOptions(p.preferences).extent), liveDepthBounds);
      const light = cameraLeftLight(camera, controls.target, state.radius);
      key.position.copy(light.position); key.target.position.copy(controls.target);
      ambient.position.copy(light.direction);
      try { modelSmoothing.render(scene, camera, renderGraphics.antialias, [grid, platform]);
        if (p.editHandles) {
          if (!editCanvas) { editCanvas = document.createElement('canvas'); editCanvas.dataset.editHandles = ''; editCanvas.setAttribute('aria-label', 'Shaping handles'); editCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; overlayHost.appendChild(editCanvas); }
          drawEditHandles(editCanvas, p.editHandles, camera, surface.clientWidth, surface.clientHeight, renderer.getPixelRatio());
        } else if (editCanvas) { editCanvas.remove(); editCanvas = null; }
        // Stage tools drawn over the view (Model Maker's piece handles) need the camera it was
        // drawn with: reported once per drawn frame, and only when the view changed.
        if (p.onStageCamera) {
          const cameraKey = camera.matrixWorld.elements.join() + '|' + camera.projectionMatrix.elements.join() + '|' + surface.clientWidth + 'x' + surface.clientHeight;
          if (cameraKey !== state.stageCameraKey) { state.stageCameraKey = cameraKey; p.onStageCamera({ camera: camera.clone(), width: surface.clientWidth, height: surface.clientHeight }); }
        } else state.stageCameraKey = null;
        if (boundPane.constraintToolbar && boundPane.constraintLanguage !== p.preferences?.language) {
          const language = p.preferences?.language;
          boundPane.constraintToolbar.setAttribute('aria-label', translate('Perspective workplane toolbar', language));
          boundPane.constraintToggle.setAttribute('aria-label', translate('Perspective Workplane Constraints', language));
          boundPane.constraintLabel.title = translate('On: Rotate stays locked to the chosen plane. Off: use the handles.', language);
          boundPane.constraintLabel.lastChild.textContent = translate('Workplane Constraints', language);
          boundPane.constraintLanguage = language;
        }
        const gizmoAt = gizmoPivot(p), gizmoScreen = gizmoAt?.clone().project(camera), locked = !!currentLockedPlane() || (quad ? boundPane.constraints !== false : p.workplaneEnabled !== false);
        const appearance = viewportAppearanceOptions(p.preferences).controllers;
        const lockedPlane = currentLockedPlane() || (quad ? boundPane.constraintPlane || p.workplane : p.workplane), turning = p.transformMode === 'rotate';
        // Workplane on: Rotate keeps the one handle of the workplane's own axis; Move has none.
        const handles = gizmoScreen && (!locked || turning) ? movementAxisHandles({ world: gizmoAt, x: (gizmoScreen.x + 1) * surface.clientWidth / 2, y: (1 - gizmoScreen.y) * surface.clientHeight / 2, visible: gizmoScreen.z >= -1 && gizmoScreen.z <= 1 }, camera, surface.clientWidth, surface.clientHeight, state.radius, 'world', turning ? 'rotate' : 'move', appearance) : [];
        boundPane.gizmoHandles = locked ? workplaneRotateHandles(handles, lockedPlane) : handles;
        state.gizmoHandles = boundPane.gizmoHandles;
        const feedback = state.drag?.rotationDrag && state.drag.paneId === boundPane.id ? state.drag.rotationDrag : null;
        if (boundPane.gizmoHandles.length || feedback) {
          if (!gizmoCanvas) { gizmoCanvas = document.createElement('canvas'); gizmoCanvas.dataset.moveGizmo = ''; gizmoCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2'; overlayHost.appendChild(gizmoCanvas); }
          prepareOverlayCanvas(gizmoCanvas, Math.round(surface.clientWidth * renderer.getPixelRatio()), Math.round(surface.clientHeight * renderer.getPixelRatio()));
          drawMovementGizmo(gizmoCanvas.getContext('2d'), rotationDisplayHandles(boundPane.gizmoHandles, feedback), renderer.getPixelRatio(), state.drag?.handle?.axis || boundPane.hoverAxis, appearance);
          drawGizmoRotationFeedback(gizmoCanvas.getContext('2d'), feedback, renderer.getPixelRatio());
          gizmoCanvas.dataset.activeHandle = state.drag?.handle?.axis || boundPane.hoverAxis || '';
          gizmoCanvas.dataset.rotationFeedback = feedback ? `${feedback.axisName || ''} ${feedback.degrees}` : '';
          gizmoCanvas.dataset.rotationMode = feedback ? feedback.circle ? 'circle' : 'line' : '';
          gizmoCanvas.dataset.rotationDirection = feedback?.tangent ? `${feedback.tangent.x},${feedback.tangent.y}` : '';
        } else if (gizmoCanvas) { gizmoCanvas.remove(); gizmoCanvas = null; }
        if(p.detailMagnet&&(!quad||boundPane===activePane)){
          if(!magnetButton){
            magnetButton=document.createElement('button');magnetButton.type='button';magnetButton.dataset.detailMagnet='';magnetButton.appendChild(document.createElement('canvas'));
            magnetButton.style.cssText='position:absolute;z-index:4;border:0;padding:0;background:transparent;cursor:pointer;line-height:0';
            magnetButton.addEventListener('pointerdown',event=>event.stopPropagation());
            magnetButton.addEventListener('click',event=>{event.stopPropagation();latest.current.detailMagnet?.onToggle();});
          }
          if(magnetButton.parentNode!==overlayHost)overlayHost.appendChild(magnetButton);
          const appearance=viewportAppearanceOptions(p.preferences).controllers,size=appearance.size,diameter=size*2+8,ratio=renderer.getPixelRatio(),canvas=magnetButton.firstChild;
          magnetButton.style.width=magnetButton.style.height=diameter+'px';prepareOverlayCanvas(canvas,Math.round(diameter*ratio),Math.round(diameter*ratio));canvas.style.width=canvas.style.height=diameter+'px';
          magnetButton.setAttribute('aria-label',translate('Magnet'));magnetButton.setAttribute('aria-pressed',String(p.detailMagnet.enabled));
          magnetButton.title=translate(p.detailMagnet.enabled?'Magnet on: stays on this surface and stops at its edges. Click to release.':'Magnet: attach this block to the nearest surface and keep it within the edges.');
          magnetButton.dataset.shape=appearance.shape;
          drawPoseOverlay(canvas.getContext('2d'),[{visible:true,label:'Magnet',x:size+4,y:size+4,size,shape:appearance.shape}],ratio,null,{...appearance,symbols:true,color:p.detailMagnet.enabled?appearance.pinned:appearance.color});
          // Project the live block, not a cached sphere or a gizmo-dependent
          // offset. The magnet stays just above its visible bounds.
          const entry=state.entries[p.detailMagnet.geoset],positions=entry.geometry.attributes.position,points=[];
          for(let i=0;i<positions.count;i++)points.push(new THREE.Vector3().fromBufferAttribute(positions,i).project(camera));
          const width=surface.clientWidth,height=surface.clientHeight,minX=Math.min(...points.map(p=>(p.x+1)*width/2)),maxX=Math.max(...points.map(p=>(p.x+1)*width/2)),minY=Math.min(...points.map(p=>(1-p.y)*height/2));
          const x=Math.max(4,Math.min(width-diameter-4,(minX+maxX)/2-diameter/2)),y=Math.max(4,Math.min(height-diameter-4,minY-diameter-6));
          magnetButton.style.left=x+'px';magnetButton.style.top=y+'px';
        } else if(!p.detailMagnet&&magnetButton){magnetButton.remove();magnetButton=null;}
        if (p.presentation === 'preview' && previewOverlaySettings(p.previewOverlay).mode !== 'none') {
          if (!previewCanvas) { previewCanvas = document.createElement('canvas'); previewCanvas.dataset.geometryOverlay = ''; previewCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; overlayHost.appendChild(previewCanvas); }
          prepareOverlayCanvas(previewCanvas, Math.round(surface.clientWidth * renderer.getPixelRatio()), Math.round(surface.clientHeight * renderer.getPixelRatio()));
          const geometry = state.entries.flatMap((entry, index) => entry?.group.visible ? [{ index, faces: entry.geoset.Faces, vertices: entry.geometry.attributes.position.array }] : []);
          drawPresentationOverlay(previewCanvas.getContext('2d'), geometry, camera, surface.clientWidth, surface.clientHeight, p.previewOverlay, renderer.getPixelRatio());
        } else if (previewCanvas) { previewCanvas.remove(); previewCanvas = null; }
        if (p.overlays?.normals || p.showNormals || p.normalChanges) {
          if (!normalCanvas) { normalCanvas = document.createElement('canvas'); normalCanvas.dataset.normalOverlay = ''; normalCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; overlayHost.appendChild(normalCanvas); }
          prepareOverlayCanvas(normalCanvas, Math.round(surface.clientWidth * renderer.getPixelRatio()), Math.round(surface.clientHeight * renderer.getPixelRatio()));
          const geometry = state.entries.flatMap((entry, index) => entry?.group.visible && active.has(index) ? [{ index, vertices: entry.geometry.attributes.position.array, normals: entry.geometry.attributes.normal.array }] : []);
          drawPreviewGeometryOverlay(normalCanvas.getContext('2d'), geometry, camera, surface.clientWidth, surface.clientHeight, { normals: true, normalChanges: p.normalChanges, preferences: p.preferences }, state.center, state.radius, renderer.getPixelRatio());
        } else if (normalCanvas) { normalCanvas.remove(); normalCanvas = null; }
        if (showMarkers) {
          if (!nodeCanvas) { nodeCanvas = document.createElement('canvas'); nodeCanvas.dataset.nodeOverlay = ''; nodeCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; overlayHost.appendChild(nodeCanvas); }
          prepareOverlayCanvas(nodeCanvas, Math.round(surface.clientWidth * renderer.getPixelRatio()), Math.round(surface.clientHeight * renderer.getPixelRatio()));
          const width = surface.clientWidth, height = surface.clientHeight;
          const nodes = projectMovementNodes(p.model, frame, poseSequence, camera, width, height, globalTime, state.matrices,p.vanilla);
          if(state.nodeDrag)for(const point of nodes)if(state.nodeDrag.ids.includes(point.node.ObjectId)){point.world.add(state.nodeDrag.delta);const projected=point.world.clone().project(camera);point.x=(projected.x+1)*width/2;point.y=(1-projected.y)*height/2;}
          const options = { ...overlays, vanilla:p.vanilla, preferences: p.preferences, glMarkers: true, wireframeMarkers: p.mode === 'wireframe' || p.mode === 'vertices', occludedMarkerEdges: p.mode === 'solid' || p.mode === 'textured' };
          if (!quad) renderer.resetState();
          rigMarkers.draw(camera, nodes, p.selectedNodeIds || [], options); renderer.resetState(); renderer.setScissorTest(quad);
          drawMovementOverlay(nodeCanvas.getContext('2d'), nodes, p.selectedNodeIds || [], [], width, height, renderer.getPixelRatio(), options);
        } else if (nodeCanvas) { nodeCanvas.remove(); nodeCanvas = null; }
        if (p.overlays?.cameras ?? p.showCameras) {
          if (!cameraCanvas) { cameraCanvas = document.createElement('canvas'); cameraCanvas.dataset.cameraOverlay = ''; cameraCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; overlayHost.appendChild(cameraCanvas); }
          prepareOverlayCanvas(cameraCanvas, Math.round(surface.clientWidth * renderer.getPixelRatio()), Math.round(surface.clientHeight * renderer.getPixelRatio()));
          drawModelCameraOverlay(cameraCanvas.getContext('2d'), p.model || {}, camera, surface.clientWidth, surface.clientHeight, renderer.getPixelRatio(), frame, poseSequence, globalTime, state.radius, visual.node);
        } else if (cameraCanvas) { cameraCanvas.remove(); cameraCanvas = null; }
        const overlayPoint = value => {
          const entry = value && state.entries[value.geosetIndex], position = entry?.geometry.attributes.position;
          if (!position || value.vertexIndex < 0 || value.vertexIndex >= position.count || !entry.group.visible) return null;
          const projected = new THREE.Vector3().fromBufferAttribute(position, value.vertexIndex).project(camera);
          return projected.z >= -1 && projected.z <= 1 ? projected : null;
        };
        const anchorPoint = overlayPoint(p.zoomAnchor), candidatePoint = overlayPoint(p.choosingZoomAnchor ? state.anchorCandidate : null);
        // The Cut tool's marks share this canvas: Resize's anchor and Cut never show together.
        if (p.transformMode !== 'cut' || p.cameraMode !== 'work') { if (state.cut.start || state.cut.hover) clearCut(); }
        const cutting = !!(cutStart(p) || state.cut.hover?.pane === boundPane.id);
        if (anchorPoint || candidatePoint || cutting) {
          if (!anchorCanvas) { anchorCanvas = document.createElement('canvas'); anchorCanvas.dataset.anchorOverlay = ''; anchorCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2'; overlayHost.appendChild(anchorCanvas); }
          prepareOverlayCanvas(anchorCanvas, Math.round(surface.clientWidth * renderer.getPixelRatio()), Math.round(surface.clientHeight * renderer.getPixelRatio()));
          const context = anchorCanvas.getContext('2d'), pixelRatio = renderer.getPixelRatio(), width = surface.clientWidth, height = surface.clientHeight;
          context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, anchorCanvas.width, anchorCanvas.height);
          context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
          anchorCanvas.dataset.cut = cutting && drawCut(context, p, width, height) ? (state.cut.hover?.pane === boundPane.id && state.cut.hover.kind) || 'start' : '';
          context.fillStyle = p.choosingZoomAnchor === 'align' ? '#ff4fd8' : '#39ff14';
          if (candidatePoint) {
            context.beginPath(); context.arc((candidatePoint.x + 1) * width / 2, (1 - candidatePoint.y) * height / 2, 7, 0, Math.PI * 2); context.fill();
          }
          if (anchorPoint) {
            context.font = 'bold 12px Tahoma, Arial, sans-serif'; context.textAlign = 'center'; context.textBaseline = 'bottom';
            context.fillStyle = p.zoomAnchor.kind === 'align' ? '#ff4fd8' : '#39ff14';
            context.fillText(translate(p.zoomAnchor.kind === 'align' ? 'ALIGN' : 'ANCHOR'), (anchorPoint.x + 1) * width / 2, (1 - anchorPoint.y) * height / 2 - 10);
          }
        } else if (anchorCanvas) { anchorCanvas.remove(); anchorCanvas = null; }
      }
      catch (cause) { setError(`Preview error: ${cause.message}`); return false; }
    }
    state.scheduler = createRenderScheduler({ render,
      continuous: () => {
        const p = latest.current, sequence = p.model?.Sequences?.[p.sequenceIndex];
        return replayStage.active() || p.playing && p.sequenceIndex >= 0 && !(sequence?.NonLooping && state.frame >= sequence.Interval?.[1]);
      },
      paused: () => latest.current.suspended || (document.hidden && graphicsOptions(latest.current.preferences).pauseWhenHidden),
      maxFps: () => graphicsOptions(latest.current.preferences).maxFps,
    });
    document.addEventListener('visibilitychange', state.scheduler.sync);
    state.scheduler.invalidate();
    const rememberPane = pane => ({
      id: pane.id, view: pane.view, ...snapshotPreviewCamera(pane.camera, pane.perspective, pane.ortho, pane.controls),
      center: pane.center.clone(), radius: pane.radius, floor: pane.floor, constraintPlane: pane.constraintPlane, constraints: pane.constraints,
    });
    state.captureApi = {
      captureView() {
        if (state.disposed || render(performance.now(), 0) === false) throw new Error('The model viewport could not render a capture.');
        return composeViewportLayers(viewportHost, renderer.domElement);
      },
      snapshotView() {
        savePane();
        return { quad, activePane: activePane.id, panes: panes.map(rememberPane) };
      },
      restoreView(saved) {
        if (!saved || state.disposed) return;
        cancelGesture();
        state.setQuad(saved.quad);
        for (const snapshot of saved.panes) {
          const pane = panes.find(item => item.id === snapshot.id);
          if (!pane) continue;
          bindPane(pane);
          rememberView(snapshot.view);
          state.restoreCamera(snapshot);
          state.center.copy(snapshot.center);
          state.radius = snapshot.radius;
          state.floor = snapshot.floor;
          if (pane.constraintToolbar) {
            pane.constraintPlane = snapshot.constraintPlane;
            pane.constraints = snapshot.constraints;
            pane.constraintToggle.checked = pane.constraints;
            [...pane.constraintToolbar.querySelectorAll('button')].forEach((button, index) => {
              button.setAttribute('aria-pressed', String(['xy', 'xz', 'yz'][index] === pane.constraintPlane));
            });
          }
        }
        activatePane(panes.find(pane => pane.id === saved.activePane) || singlePane);
        resize();
      },
    };
    latest.current.onCaptureReady?.(state.captureApi);
    return () => {
      latest.current.onCaptureReady?.(null);
      if (state.drag) latest.current.onTransformPreview?.(null);
      savePane();
      cameraMemory.current = { ...rememberPane(singlePane), panes: panes.slice(1).map(rememberPane) };
      if (latest.current.cameraHandoff) {
        // Quad panes own their cameras. Other editors inherit the single view.
        latest.current.cameraHandoff.current = rememberPane(singlePane);
      }
      state.disposed = true; sketch.dispose(); transformFrame.cancel(); partsFrame.cancel(); anchorFrame.cancel(); hoverFrame.cancel(); cameraReport.cancel(); replayStage.dispose(); state.scheduler.dispose(); document.removeEventListener('visibilitychange', state.scheduler.sync); resizeObserver.disconnect(); panes.forEach(pane => { pane.dispose(); pane.grid.dispose(); });
      unwatchContext();
      window.removeEventListener('mdlvis-frame', frameModel); window.removeEventListener('mdlxl-ai-follow', aiFollow); window.removeEventListener('mdlxl-view-camera', viewCamera); window.removeEventListener('keydown', cancelKey); window.removeEventListener('keydown', gestureKey, true); window.removeEventListener('keyup', gestureKey, true);
      stopPressLost(); window.removeEventListener('mdlxl-cancel-gesture', cancelCommand); window.removeEventListener('mdlxl-window-key',claimWindowKey);
      cameraCanvas?.remove(); normalCanvas?.remove(); nodeCanvas?.remove(); previewCanvas?.remove(); anchorCanvas?.remove(); editCanvas?.remove(); gizmoCanvas?.remove(); magnetButton?.remove(); rigMarkers.dispose(); platform.dispose(); clearGroup(modelGroup); state.textures.forEach(texture => texture.dispose()); state.markerTextures.forEach(texture => texture.dispose()); state.background.texture.dispose(); state.checker.dispose(); state.teamGlow.dispose(); modelSmoothing.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); runtime.current = null;
    };
  }, []);

  useEffect(() => {
    const state = runtime.current; if (!state) return;
    const before = state.geometrySource;
    state.geometrySource = { model, revision, shaded, lighting: graphics.lighting, modelingOverlay: !!props.modelingOverlay, clayLook: !!props.clayLook };
    // The main viewport stays mounted behind UV Wrapper. Live UV previews must
    // update its existing buffers, just as GamePreview does, without rebuilding
    // every geoset, material and selection overlay on each drag frame.
    if (model && before && before.revision === revision && before.shaded === shaded && before.lighting === graphics.lighting && before.clayLook === !!props.clayLook &&
        before.modelingOverlay === !!props.modelingOverlay && isUVOnlyPreviewChange(before.model, model)) {
      for (const [index, entry] of state.entries.entries()) {
        const geoset = model.Geosets[index], previous = entry.geoset;
        entry.geoset = geoset;
        for (const [layerIndex, mesh] of entry.meshes.entries()) {
          const channel = entry.layers[layerIndex].CoordId || 0;
          const uv = geoset.TVertices?.[channel] || geoset.TVertices?.[0];
          if (!uv || uv === (previous.TVertices?.[channel] || previous.TVertices?.[0])) continue;
          mesh.geometry.attributes.uv.array.set(uv);
          mesh.geometry.attributes.uv.needsUpdate = true;
          mesh.userData.baseUV.set(uv);
        }
      }
      state.dirty = true; state.scheduler?.invalidate();
      return;
    }
    // Forge operates inside this viewport. Its preview keeps the model's
    // materials and rig, so replace only the edited geoset buffers, including
    // topology changes. Other geosets, their materials and camera stay alive.
    if (props.forgeGeometryPreview && before && before.shaded === shaded && before.lighting === graphics.lighting && before.clayLook === !!props.clayLook &&
        !props.modelingOverlay && !before.modelingOverlay && before.model.Materials === model.Materials &&
        state.entries.length === model.Geosets.length && state.entries.every((entry, i) => entry.geoset.MaterialID === model.Geosets[i].MaterialID)) {
      for (const [i,entry] of state.entries.entries()) {
        const g=model.Geosets[i];if(entry.geoset===g)continue;
        const surfaces=[...new Set([entry.geometry,...entry.meshes.map(mesh=>mesh.geometry)])];
        const markers=[entry.points,entry.hiddenPoints,entry.selectedPoints,entry.hiddenSelectedPoints,entry.hoverPoints];
        const resized=entry.geometry.attributes.position.array.length!==g.Vertices.length;
        if(resized)for(const geometry of new Set([...surfaces,...markers.map(mesh=>mesh.geometry)]))geometry.dispose();
        const attribute=(geometry,name,values,size)=>{
          const current=geometry.getAttribute(name);
          if(current?.array.length===values.length){current.array.set(values);current.needsUpdate=true;return current;}
          const next=new THREE.BufferAttribute(new Float32Array(values),size).setUsage(THREE.DynamicDrawUsage);geometry.setAttribute(name,next);return next;
        };
        const positions=attribute(entry.geometry,'position',g.Vertices,3),normals=attribute(entry.geometry,'normal',g.Normals,3);
        if(entry.geometry.index.array.length===g.Faces.length){entry.geometry.index.array.set(g.Faces);entry.geometry.index.needsUpdate=true;}
        else{if(!resized)for(const geometry of surfaces)geometry.dispose();entry.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(g.Faces),1));}
        for(const [layer,mesh] of entry.meshes.entries()){
          mesh.geometry.setAttribute('position',positions);mesh.geometry.setAttribute('normal',normals);mesh.geometry.setIndex(entry.geometry.index);
          if(props.clayLook && g.workingColours && entry.geoset.workingColours!==g.workingColours){
            mesh.geometry.setAttribute('color',makerColourAttribute(g.workingColours,entry.clay));
            mesh.material.vertexColors=true;
          }
          const uv=g.TVertices[entry.layers[layer].CoordId||0]||g.TVertices[0];
          attribute(mesh.geometry,'uv',uv,2);mesh.userData.baseUV=new Float32Array(uv);
        }
        for(const marker of markers)marker.geometry.setAttribute('position',positions);
        const sameFaces=entry.geoset.Faces.length===g.Faces.length&&g.Faces.every((v,i)=>v===entry.geoset.Faces[i]);
        entry.geoset=g;
        if(!sameFaces){entry.edgeIndices=uniqueEdges(g.Faces);entry.wireGeometry.dispose();}
        entry.geometry.computeBoundingSphere();updateWideWireGeometry(entry);
      }
      state.selectionKey='';state.dirty=true;state.scheduler.invalidate();return;
    }
    if (state.drag) latest.current.onTransformPreview?.(null);
    state.drag = null; clearGroup(state.modelGroup); state.entries = []; state.nodes = allNodes(model || {}); state.selectionKey = ''; state.dirty = true;
    state.geosetAnims = new Map((model?.GeosetAnims || []).map(anim => [anim.GeosetId, anim]));
    state.scheduler?.invalidate();
    if (!model) return;
    const clay = clayColors(model);
    for (let index = 0; index < (model.Geosets || []).length; index++) {
      const geoset = model.Geosets[index], group = new THREE.Group(), geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(geoset.Vertices), 3).setUsage(THREE.DynamicDrawUsage));
      geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(geoset.Faces), 1));
      if (geoset.Normals?.length === geoset.Vertices.length) geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(geoset.Normals), 3)); else geometry.computeVertexNormals();
      const layers = model.Materials?.[geoset.MaterialID]?.Layers?.length ? model.Materials[geoset.MaterialID].Layers : [{ TextureID: 0, Alpha: 1, Shading: 16 }];
      const meshes = [];
      for (let layerIndex = 0; layerIndex < layers.length; layerIndex++) {
        const layer = layers[layerIndex], layerGeometry = layerIndex === 0 ? geometry : new THREE.BufferGeometry();
        if (layerIndex) { layerGeometry.setAttribute('position', geometry.attributes.position); layerGeometry.setAttribute('normal', geometry.attributes.normal); layerGeometry.setIndex(geometry.index); }
        const uv = geoset.TVertices?.[layer.CoordId || 0] || geoset.TVertices?.[0];
        layerGeometry.setAttribute('uv', new THREE.BufferAttribute(uv?.length ? new Float32Array(uv) : new Float32Array(geoset.Vertices.length / 3 * 2), 2));
        const material = layerMaterial(layer, shaded && graphics.lighting, props.clayLook
          ? { encodedOutput: true, cacheKey: 'mdlxl-clay-look', extendShader: extendClayShader }
          : { encodedOutput: true });
        if(props.clayLook && geoset.workingColours) {
          layerGeometry.setAttribute('color',makerColourAttribute(geoset.workingColours,clay.get(index)));
          material.vertexColors=true;
        }
        material.polygonOffset = false;
        material.flatShading = !!props.modelingOverlay || !!props.clayLook;
        // Coverage is enabled only while rendering into the multisampled model target.
        material.alphaToCoverage = layer.FilterMode === 1 && graphics.antialias;
        const mesh = new THREE.Mesh(layerGeometry, material); mesh.layers.set(MODEL_LAYER); mesh.userData.geosetIndex = index; mesh.userData.baseUV = new Float32Array(layerGeometry.attributes.uv.array); mesh.renderOrder = index * 16 + layerIndex; mesh.frustumCulled = false; group.add(mesh); meshes.push(mesh);
      }
      const depth = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })); depth.layers.set(MODEL_LAYER); depth.renderOrder = -1; depth.frustumCulled = false; group.add(depth);
      const edgeIndices = props.modelingOverlay?.[index]?.edgeIndices || uniqueEdges(geoset.Faces), wireGeometry = new LineSegmentsGeometry();
      const wire = new LineSegments2(wireGeometry, new LineMaterial({ color: 0xffffff, linewidth: 1, transparent: true, opacity: 1, depthTest: true, depthWrite: false })); wire.renderOrder = 10000; wire.frustumCulled = false; wire.userData.overlay = 'wires'; group.add(wire);
      const hiddenWire = new LineSegments2(wireGeometry, new LineMaterial({ color: 0xffffff, linewidth: 1, transparent: true, opacity: .35, depthTest: true, depthFunc: THREE.GreaterDepth, depthWrite: false })); hiddenWire.renderOrder = 9999; hiddenWire.frustumCulled = false; group.add(hiddenWire);
      const pointGeometry = new THREE.BufferGeometry(); pointGeometry.setAttribute('position', geometry.attributes.position);
      const hiddenPointGeometry = new THREE.BufferGeometry(); hiddenPointGeometry.setAttribute('position', geometry.attributes.position);
      const selectedPointGeometry = new THREE.BufferGeometry(); selectedPointGeometry.setAttribute('position', geometry.attributes.position);
      const hiddenSelectedPointGeometry = new THREE.BufferGeometry(); hiddenSelectedPointGeometry.setAttribute('position', geometry.attributes.position);
      const pointMaterial = options => new THREE.PointsMaterial({ size: 5, sizeAttenuation: false, depthTest: true, depthWrite: false, ...options });
      const points = new THREE.Points(pointGeometry, pointMaterial()); points.frustumCulled = false; points.renderOrder = 11000; points.userData.overlay = 'vertices'; group.add(points);
      const hiddenPoints = new THREE.Points(hiddenPointGeometry, pointMaterial({ depthFunc: THREE.GreaterDepth })); hiddenPoints.frustumCulled = false; hiddenPoints.renderOrder = 10999; group.add(hiddenPoints);
      const selectedPoints = new THREE.Points(selectedPointGeometry, pointMaterial()); selectedPoints.frustumCulled = false; selectedPoints.renderOrder = 11001; selectedPoints.userData.overlay = 'vertices'; group.add(selectedPoints);
      const hiddenSelectedPoints = new THREE.Points(hiddenSelectedPointGeometry, pointMaterial({ depthFunc: THREE.GreaterDepth })); hiddenSelectedPoints.frustumCulled = false; hiddenSelectedPoints.renderOrder = 11000; group.add(hiddenSelectedPoints);
      const hoverWire = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x39ff14, wireframe: true, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide }));
      hoverWire.renderOrder = 13000; hoverWire.frustumCulled = false; hoverWire.visible = false; group.add(hoverWire);
      const hoverGeometry = new THREE.BufferGeometry(); hoverGeometry.setAttribute('position', geometry.attributes.position);
      const hoverPoints = new THREE.Points(hoverGeometry, new THREE.PointsMaterial({ color: 0x39ff14, size: 6, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true }));
      hoverPoints.renderOrder = 13001; hoverPoints.frustumCulled = false; hoverPoints.visible = false; group.add(hoverPoints);
      let selectedWire, selectedSurface;
      if (props.modelingOverlay) {
        selectedWire = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: 0xff9a22, linewidth: 1.7, depthTest: true, depthWrite: false })); selectedWire.renderOrder = 10001; selectedWire.frustumCulled = false; group.add(selectedWire);
        const selectedGeometry = new THREE.BufferGeometry(); selectedGeometry.setAttribute('position', geometry.attributes.position); selectedGeometry.setIndex([]);
        selectedSurface = new THREE.Mesh(selectedGeometry, new THREE.MeshBasicMaterial({ color: 0xff9a22, opacity: .22, transparent: true, side: THREE.DoubleSide, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); selectedSurface.renderOrder = 9998; selectedSurface.frustumCulled = false; group.add(selectedSurface);
      }
      state.modelGroup.add(group); state.entries[index] = { geoset, clay: clay.get(index), group, geometry, meshes, layers, depth, edgeIndices, wireGeometry, wire, hiddenWire, points, hiddenPoints, selectedPoints, hiddenSelectedPoints, hoverWire, hoverPoints, selectedWire, selectedSurface };
      updateWideWireGeometry(state.entries[index]);
    }
    const signature = `${model.Info?.Name}|${model.Geosets?.map(g => g.Vertices.length).join(',')}`;
    if (state.loadedSignature === null) {
      state.loadedSignature = signature; state.fit();
      const saved = cameraMemory.current || latest.current.cameraHandoff?.current;
      if (saved && (latest.current.quadView || saved.view === latest.current.view || latest.current.cameraHandoff?.current === saved)) { if (latest.current.quadView) state.setView(saved.view); state.restoreCamera(saved); if (saved.center) state.center.copy(saved.center); if (saved.radius) state.radius=saved.radius; state.resize(); state.controls.update(); }
    }
  }, [model, revision, shaded, graphics.lighting, !!props.modelingOverlay, !!props.clayLook]);

  useEffect(() => {
    const state = runtime.current; if (!state) return;
    let cancelled = false;
    setTextureMessage('');
    if (!graphics.textures) {
      state.textures.forEach(texture => texture.dispose()); state.textures.clear(); state.textureSources.clear(); state.scheduler?.invalidate(); return;
    }
    // Wireframe, solid and vertex editing do not decode textures. Switching view
    // modes keeps already loaded textures available without loading them again.
    if (!texturesNeeded) return;
    const assets = textureAssets instanceof Map ? textureAssets : new Map(Object.entries(textureAssets || {}));
    const normalized = new Map([...assets].map(([path, asset]) => [normalizedPath(path), asset]));
    for (const index of state.textureSources.keys()) if (index >= (model?.Textures?.length || 0)) { state.textures.get(index)?.dispose(); state.textures.delete(index); state.textureSources.delete(index); }
    const failures = [], jobs = (model?.Textures || []).map(async (texture, index) => {
      const path = normalizedPath(texture.Image);
      const asset = normalized.get(path) || normalized.get(path.split('\\').at(-1));
      const key = `${path}|${texture.Flags}|${texture.ReplaceableId}`, previous = state.textureSources.get(index);
      if (previous && previous.asset === asset && previous.key === key) { if (previous.error) failures.push(previous.error); return; }
      state.textures.get(index)?.dispose(); state.textures.delete(index);
      const source = { asset, key }; state.textureSources.set(index, source);
      if (!asset || texture.ReplaceableId) { state.scheduler?.invalidate(); return; }
      try {
        const loaded = await textureFromAsset(asset, texture);
        if (state.disposed || state.textureSources.get(index) !== source) loaded.dispose();
        else { configureEditorTexture(loaded, state.renderer.capabilities.getMaxAnisotropy()); state.textures.set(index, loaded); state.scheduler?.invalidate(); }
      }
      catch (cause) { source.error = `${texture.Image}: ${cause.message}`; failures.push(source.error); }
    });
    Promise.all(jobs).then(() => { if (!cancelled && failures.length) setTextureMessage(failures.join('; ')); });
    return () => { cancelled = true; };
  }, [textureSignature, textureAssets, texturesNeeded, graphics.textures]);

  useEffect(() => { props.onCaptureReady?.(runtime.current?.captureApi || null); }, [props.onCaptureReady]);
  useEffect(() => { runtime.current?.sketch?.configure({ enabled: props.sketchDocument != null, documentId: props.sketchDocument }); }, [props.sketchDocument]);
  useEffect(() => { if (!props.normalizer) runtime.current?.cancelNormalizer?.(); }, [!!props.normalizer]);
  useEffect(() => { runtime.current?.setQuad(props.quadView); }, [props.quadView]);
  useEffect(() => { if(!props.quadView && runtime.current && runtime.current.appliedView !== view) runtime.current.setView(view); }, [view, props.quadView]);
  useEffect(() => { if (props.quadView && props.viewRequest) runtime.current?.setView(props.viewRequest.view); }, [props.viewRequest]);
  useEffect(() => { if (props.cameraAnglesRequest) runtime.current?.setCameraAngles(props.cameraAnglesRequest); }, [props.cameraAnglesRequest]);
  useEffect(() => { runtime.current?.refreshCursor(); }, [cameraMode, transformMode, props.rotationNormals, props.idleCursor]);
  useEffect(() => { if (props.frameRequest) runtime.current?.fit(props.frameRequest.selection === true); }, [props.frameRequest]);
  useEffect(() => { setAdjustingSensitivity(null); }, [props.preferences?.wheelMode]);
  useEffect(() => { const controls = runtime.current?.controls; if (controls) controls.rotateSpeed = controls.panSpeed = pointerSensitivityValue(props.preferences?.pointerSensitivity); }, [props.preferences?.pointerSensitivity]);
  useEffect(() => { runtime.current?.resize(); }, [graphics.pixelRatio, showGrid, props.overlays?.grid, props.preferences?.grid]);
  useEffect(() => { runtime.current?.scheduler.sync(); }, [props.detailMagnet, props.constrainTransform, props.normalizer, props.normalChanges, props.presentation, props.previewMode, props.previewOverlay, props.modelingOverlay, props.editHandles, props.surfaceColors, props.selectedNodeIds, model, revision, props.hoveredGeoset, selectedGeoset, selectedVertices, props.selectionByGeoset, props.selectableGeosets, props.visibleGeosets, hiddenGeosets, props.hiddenVertices, mode, showSkeleton, showGrid, props.showAxes, props.showVertices, props.overlays, props.showCameras, props.preferences, props.grabThrough, props.rgbPreview, props.rgbPreviewSequenceIndex, props.vertexPreviewSequence, props.vertexPreviewFrame, workplane, props.workplaneEnabled, transformMode, props.zoomAnchor, props.choosingZoomAnchor, sequenceIndex, time, playing, teamColor, props.suspended, graphics.maxFps, graphics.pauseWhenHidden, graphics.textures, graphics.lighting]);
  return <div className="viewport" style={{ position: 'relative', width: '100%', height: '100%', minHeight: props.presentation === 'preview' ? 0 : 180, background: '#ccc', overflow: 'hidden' }}>
    <div ref={host} tabIndex={0} aria-label="3D model viewport" style={{ position: 'absolute', inset: 0, outline: 'none', cursor: viewportCursor(cameraMode, transformMode, false, props.idleCursor) }} />
    {!props.quadView && props.showOrientationCompass !== false && props.presentation !== 'preview' && <div className="viewport-orientation-compass" aria-label="View orientation" title="View orientation — click an axis to snap the camera" style={{ position: 'absolute', top: 31, left: 4, width: 82, height: 82, zIndex: 3, filter: 'drop-shadow(0 1px 2px #0008)' }}>
      <svg viewBox="0 0 82 82" width="82" height="82" aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <circle cx="41" cy="41" r="34" fill="#18202bdd" stroke="#c8d6e8aa" />
        {compassAxes.map(axis => <g key={axis.id} opacity={axis.depth < -.2 ? .48 : 1}><line x1="41" y1="41" x2={41 + axis.x * 25} y2={41 + axis.y * 25} stroke={axis.color} strokeWidth="3" strokeLinecap="round" /><circle cx={41 + axis.x * 25} cy={41 + axis.y * 25} r="7" fill={axis.color} stroke="#fff9" /></g>)}
        <circle cx="41" cy="41" r="5" fill="#e7eef8" stroke="#1b2430" />
      </svg>
      {compassAxes.map(axis => <button key={axis.id} type="button" aria-label={axis.title} title={axis.title} onPointerDown={event => event.stopPropagation()} onClick={() => props.onViewChange?.(axis.view)} style={{ position: 'absolute', left: 41 + axis.x * 25, top: 41 + axis.y * 25, width: 20, height: 20, transform: 'translate(-50%, -50%)', border: 0, borderRadius: '50%', padding: 0, background: 'transparent', color: '#fff', fontSize: 10, fontWeight: 800, lineHeight: '20px', textShadow: '0 1px 1px #000', cursor: 'pointer' }}>{axis.label}</button>)}
    </div>}
    {children}
    <SensitivityIndicator value={adjustingSensitivity} />
    {textureMessage && <div role="status" style={{ position: 'absolute', bottom: 4, left: 5, color: '#fff0cb', fontSize: 11, pointerEvents: 'none' }}>{textureMessage}</div>}
    {backgroundMessage && <div role="status" style={{ position: 'absolute', top: 4, left: 5, color: '#5b2500', background: '#fff4d6dd', padding: '2px 5px', fontSize: 11, pointerEvents: 'none' }}>{backgroundMessage}</div>}
    {box && <div style={{ position: 'absolute', ...box, border: '1px dotted white', pointerEvents: 'none' }} />}
    {error && <div role="alert" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 30, color: '#300', background: '#ddd', textAlign: 'center', fontSize: 13 }}>{error}</div>}
  </div>;
}
