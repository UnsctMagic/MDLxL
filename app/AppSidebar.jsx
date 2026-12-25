import React, { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { EachPieceToggle, Tool, Coordinate, TransformTools, WorkplaneControls } from './EditorControls.jsx';
import { translate } from '../src/localization.js';
import { rotationPieces } from './classic-gestures.js';
import { sketchStore } from '../src/ai-sketch.js';
import SidebarSection from './SidebarSection.jsx';
import GeosetTabs from './GeosetTabs.jsx';
import './geoset-set.css';
import LookIcon from './LookIcon.jsx';
const MovementController = lazy(() => import('./MovementControllerRecomp.jsx'));
const AnimationController = lazy(() => import('./AnimationController.jsx'));

const geosetHighlightLabel='Highlight Geoset';

// New look only (hidden with VIS on): Stats and Coords fold under a slim header.
// The choice lasts until MDLxL closes, also when switching editors.
const folds = { stats: false, coords: true };
function FoldHeader({ name, title, tip, summary, open, onToggle }) {
  return <button type="button" className={`sidebar-fold sidebar-fold-${name}`} aria-expanded={open} title={tip} onClick={onToggle}><span className="sidebar-fold-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span><b>{title}</b>{!open && summary && <span className="sidebar-fold-summary">{summary}</span>}</button>;
}
function useFold(name) {
  const [open, setOpen] = useState(folds[name]);
  return [open, () => setOpen(value => folds[name] = !value)];
}

// The right-hand sidebar panels of App. Every prop is the App value of the same
// name, so this markup reads exactly as it did inline.

/** Vertices mode: counts, coordinates, workplane and the transform / mesh tool buttons. */
export function VertexTools({
  cameraRotating, centroid, commandEnabled, editable, lockedVertexPlane, quadView, meshAction,
  mode, model, preferences, selectedFaces, selectionCount, selectMode, setContext, setDialog, setWorkplane,
  setWorkplaneEnabled, setWorkTool, tool, totalFaces, totalVertices, transform, uvAction, validSelection,
  workplane, workplaneEnabled
}) {
  const rotate = mode === 'vertices' && tool === 'rotate';
  const resize = mode === 'vertices' && tool === 'scale';
  const heading = rotate ? translate('Rotation') + ' °' : resize ? translate('Scale') + ' %' : 'Coords';
  const commitAxis = (i, value) => {
    if (resize) {
      const scale = [1, 1, 1];
      scale[i] = value / 100;
      return transform({ scale, allowSingularScale: true });
    }
    if (rotate) {
      const rotation = [0, 0, 0];
      rotation[i] = value;
      const pieces = preferences.rotation.eachPiece ? Object.fromEntries(Object.entries(validSelection).map(([gi, ids]) => {
        const geoset = model.Geosets[gi];
        return [gi, rotationPieces(geoset.Faces || [], ids, geoset.Vertices)];
      })) : undefined;
      return transform({ rotation, pieces });
    }
    const translation = [0, 0, 0];
    translation[i] = value - centroid[i];
    return transform({ translation });
  };
  const singleTriangle = Object.values(validSelection).filter(ids => ids.length).length === 1 && selectionCount === 3;
  // While the AI console's Marker, Pen or Eraser has the left button, no editor tool shows as active.
  const drawing = !!useSyncExternalStore(sketchStore.subscribe, sketchStore.get, sketchStore.get).tool;
  const [statsOpen, toggleStats] = useFold('stats'), [coordsOpen, toggleCoords] = useFold('coords');
  const toolButton = (icon, name, title = name, condition = selectionCount > 0, extra) => <Tool look action={name} icon={icon} title={title} disabled={!editable || !condition || mode === 'uv'} onClick={() => meshAction(name)} {...extra}/>;
  return <><FoldHeader name="stats" title="Stats" tip="Vertex and triangle counts. Click to fold them into one line." summary={`${totalVertices} verts · ${selectionCount} sel · ${totalFaces} tris`} open={statsOpen} onToggle={toggleStats}/><div className="classic-counts" data-folded={statsOpen ? undefined : ''}><div>Vertices: <span>{totalVertices}</span></div><div>Selected: <span>{selectionCount}</span></div><div>Triangles: <span>{totalFaces}</span></div><div>Selected: <span>{selectedFaces}</span></div></div>
      <FoldHeader name="coords" title={heading} tip={rotate || resize ? heading : 'Position of the selection; type a number to move it. Click to fold.'} open={coordsOpen} onToggle={toggleCoords}/>
      <div className="classic-coordinates" data-folded={coordsOpen ? undefined : ''} data-label={rotate || resize ? heading : preferences.language === 'zh' ? 'Coords:' : translate('Coords:')}>
        {['X', 'Y', 'Z'].map((axis, i) => <Coordinate key={heading + axis} axis={axis}
          value={rotate ? 0 : resize ? 100 : centroid[i]} resetOnCommit={rotate || resize}
          disabled={!editable || !selectionCount || mode === 'uv'} onCommit={value => commitAxis(i, value)}/>)}
      </div>
      {quadView ? (mode === 'vertices' && <EachPieceToggle/>) : <WorkplaneControls enabled={workplaneEnabled} onEnabled={setWorkplaneEnabled} value={workplane} onChange={setWorkplane} locked={lockedVertexPlane} eachPiece={mode === 'vertices'}/> }
      {!cameraRotating && <div className="classic-tools"><TransformTools look value={drawing ? null : tool} onChange={setWorkTool}/><Tool look action="normalRotate" icon="sb_nrot" title="Rotate normals" disabled={!editable || !selectionCount || mode === 'uv'} onClick={() => setDialog({ type: 'normalRotate' })}/>
        {toolButton('sb_del', 'Delete vertices', 'Delete vertices')}{toolButton('sb_uncouple', 'Uncouple', 'Uncouple vertices', undefined, { description: 'Uncouple vertices. Right-click for options.', onContextMenu: event => { event.preventDefault(); event.stopPropagation(); setContext({ x: event.clientX, y: event.clientY, uncouple: true }); } })}<Tool look action="Mirror" icon="sb_mirror" title="Mirror in workplane" disabled={!editable || !selectionCount} onClick={() => mode === 'uv' ? uvAction('flip-u') : meshAction('Mirror')}/>{toolButton('b_extrude', 'Extrude', 'Extrude 10 units, then move', selectedFaces > 0)}{toolButton('b_detach', 'Detach', 'Detach as new geoset', selectedFaces > 0)}
        {toolButton('sb_triangle', 'Create triangle', 'Create triangle', singleTriangle)}<Tool look action="cut" className="classic-cut look-icon-only" title="Cut" description="Cut: click a vertex, then a point on a line across from it. The triangle splits there; the triangle behind that line splits too, so nothing tears. Click a corner instead of a line to draw the line to that corner." active={!drawing && tool === 'cut'} disabled={!editable || mode === 'uv'} onClick={() => setWorkTool('cut')}>Cut</Tool>{toolButton('sb_deltr', 'Delete triangles', 'Delete selected triangles', selectedFaces > 0)}<button data-hotkey="Collapse" className="classic-tool classic-collapse span-2 has-look-icon look-icon-only" title="Collapse points" disabled={!editable || selectionCount < 2 || mode === 'uv'} onClick={() => meshAction('Collapse')}><LookIcon name="Collapse"/>Collapse</button><button data-hotkey="Weld" className="classic-tool classic-weld has-look-icon look-icon-only" title="Weld points; retains last selected vertex attributes" disabled={!editable || selectionCount < 2 || mode === 'uv'} onClick={() => meshAction('Weld')}><LookIcon name="Weld"/>Weld</button>
        <Tool look className="look-icon-only" action="Reverse normals" title="Reverse normals" disabled={!editable || !selectionCount || mode === 'uv'} onClick={() => meshAction('Reverse normals')}>−1</Tool>{toolButton('sb_nsmooth', 'Smooth normals', 'Average selected normals')}{toolButton('sb_nrestore', 'Restore normals', 'Recalculate geoset normals')}<button data-hotkey="uv" className="classic-tool classic-uv-button uv-button has-look-icon" title="UV maps" disabled={!commandEnabled('uv')} onClick={() => selectMode('uv')}><LookIcon name="uv"/>UV-maps</button>
      </div>}
  </>;
}

/** The Geosets section: Show all / highlight options, All / Clear / Hide extras and the geoset tabs list. */
export function GeosetPicker({
  activeGeoset, changePreferences, chooseSet, chooseSets, cleanView, doc, edit, geosetTab,
  highlightAppearance, model, preferences, saving, selectable, selectGeosetTab, session, setContext,
  setSelectionHoveredGeoset, setShowAllGeosets, showAllGeosets, tabGeosets, tabVisibleGeosets, viewHoveredGeoset,
  visibleOnly, hiddenByUser, hideExtras, setHideExtras, visUI, floatAt, onFloat
}) {
  const [tabActionsContainer, setTabActionsContainer] = useState(null);
  const sectionMenu = event => { event.preventDefault(); setContext({ x: event.clientX, y: event.clientY }); };
  const compact = !visUI && preferences.viewportAppearance.geosetSet.style === 'compact';
  const body = <><div className="geoset-options"><label className="check"><input data-hotkey="showAllGeosets" aria-label="Show all geosets" type="checkbox" checked={showAllGeosets} onChange={event => setShowAllGeosets(event.target.checked)}/>Show all</label><label className="check"><input data-hotkey="highlightSelection" aria-label={geosetHighlightLabel} type="checkbox" checked={preferences.highlightSelection} onChange={event => changePreferences(previous => ({ ...previous, highlightSelection: event.target.checked }))}/>{geosetHighlightLabel}</label></div><div className="classic-selection-actions"><button data-hotkey="geosetsAll" onClick={() => chooseSets(new Set(tabVisibleGeosets))}>All</button><button data-hotkey="geosetsClear" onClick={() => chooseSets(new Set())}>{'geoset-selection\u0004Clear'}</button><button aria-pressed={hideExtras} title="Hides corpses, portrait backgrounds, hero glow and effects that only show in some animations from the list and view. Nothing is deleted; click again to bring them back." onClick={() => setHideExtras(value => !value)}>Hide extras</button></div><GeosetTabs actionsContainer={tabActionsContainer} key={session.id} model={model} active={geosetTab} onActive={selectGeosetTab} selected={selectable} edit={edit} disabled={doc.readOnly || saving}><div className={`classic-geoset-list${compact ? ' compact-geoset-list' : ''}`} style={{ '--geoset-rows': Math.max(1, Math.ceil(tabGeosets.size / 4)) }} role="listbox" aria-label="Geosets" aria-multiselectable="true">{[...tabGeosets].map(i => <div key={i} className={`geoset-row${activeGeoset === i ? ' selected' : ''}${!cleanView && preferences.highlightSelection && highlightAppearance.viaView && viewHoveredGeoset === i ? ' hovered' : ''}`} role="option" aria-selected={selectable.has(i)} title={hiddenByUser.has(i) ? 'Hide Geoset' : visibleOnly.has(i) ? 'Show Always' : undefined} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); setContext({ x: event.clientX, y: event.clientY, geosetIndex: i }); }} ><label className="geoset-hover-target" onMouseEnter={() => setSelectionHoveredGeoset(i)} onMouseLeave={() => setSelectionHoveredGeoset(null)}><input data-hotkey={`geoset:${i}`} type="checkbox" aria-label={`Select geoset ${i}`} checked={selectable.has(i)} disabled={!tabVisibleGeosets.has(i) || hiddenByUser.has(i)} onChange={event => chooseSet(i, event, event.target.checked)}/><span style={{ whiteSpace: 'nowrap' }}>{i + 1}{visibleOnly.has(i) && <span style={{ fontSize: 7, marginLeft: 1 }} aria-label={`Geoset ${i + 1} Show Always`}>◉</span>}</span></label></div>)}</div></GeosetTabs></>;
  // VIS keeps the classic look, so Geosets never floats there.
  const container = floatAt && !visUI && document.querySelector('.classic-app');
  if (!container) return <SidebarSection title={<>{translate('Geosets')}<span className="geoset-tab-controls" ref={setTabActionsContainer}/>{!visUI && onFloat && <button type="button" className="geosets-float-toggle" aria-label="Float Geosets" title="Float Geosets over the view; drag it anywhere by its title bar. It goes back to the sidebar when MDLxL restarts." onClick={event => { event.preventDefault(); event.stopPropagation(); const side = event.currentTarget.closest('.classic-sidebar')?.getBoundingClientRect(); onFloat({ x: Math.max(8, (side?.left ?? innerWidth) - 248), y: (side?.top ?? 100) + 44 }); }}><span aria-hidden="true">⇱</span></button>}</>} className="classic-geosets" onContextMenu={sectionMenu}>{body}</SidebarSection>;
  return <><div className="geosets-slot"><span>Geosets</span><button type="button" className="geosets-dock-back" title="Put Geosets back in the sidebar" onClick={() => onFloat(null)}>floating · <span aria-hidden="true">⇲</span> dock back</button></div>
    {createPortal(<FloatingGeosets actionsRef={setTabActionsContainer} at={floatAt} onMove={onFloat} onContextMenu={sectionMenu}>{body}</FloatingGeosets>, container)}</>;
}

/** The detached Geosets panel: dragged by its title bar, kept inside the window. */
function FloatingGeosets({ at, onMove, onContextMenu, actionsRef, children }) {
  const [drag, setDrag] = useState(null), panel = useRef(null), frame = useRef(0), latest = useRef(null);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const width = panel.current?.offsetWidth || 228;
  const clamp = place => ({ x: Math.min(Math.max(0, place.x), Math.max(0, innerWidth - width)), y: Math.min(Math.max(0, place.y), Math.max(0, innerHeight - 32)) });
  const { x: left, y: top } = clamp(drag?.at || at);
  const grab = event => {
    if (event.button !== 0 || event.target.closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    latest.current = { x: left, y: top };
    setDrag({ from: [event.clientX, event.clientY], start: { x: left, y: top }, at: { x: left, y: top } });
  };
  // The pointer is recorded per event; the panel moves once per display frame.
  const move = event => {
    if (!drag) return;
    latest.current = { x: drag.start.x + event.clientX - drag.from[0], y: drag.start.y + event.clientY - drag.from[1] };
    if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; const next = latest.current; setDrag(current => current && { ...current, at: next }); });
  };
  const drop = () => { cancelAnimationFrame(frame.current); frame.current = 0; if (drag) { onMove(clamp(latest.current || drag.at)); setDrag(null); } };
  return <section ref={panel} className="geosets-float" aria-label="Geosets" style={{ left, top }} onContextMenu={onContextMenu}>
    <header title="Drag to move Geosets anywhere over the view." onPointerDown={grab} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}><span className="geosets-float-grip" aria-hidden="true">⠿</span><b>Geosets</b><span className="geoset-tab-controls" ref={actionsRef}/><button type="button" className="geosets-dock-back" aria-label="Dock Geosets back" title="Put Geosets back in the sidebar" onClick={() => onMove(null)}><span aria-hidden="true">⇲</span></button></header>
    <div className="classic-geosets">{children}</div>
  </section>;
}

/** Bones mode (Movement controller with the rig tools) and Animation mode (Movement or Animations panel). */
export function RigSidebar({
  activePortrait, animationPanel, attachSourceIds, cameraPanel, beginAttach, bindSelectedVertices, boneCreateOpen, boneWiggle, setBoneWiggle, cameraGesture,
  controlsWholeModel, createBoneOrAttachment, deleteSelectedNode, detachSelectedNode, doc, edit, geosetPicker,
  globalSeqId, materialVisibility, mode, model, movementControllerProps, openAttachemator, openBoneNamer, parentedRigNodes,
  renameSelectedNode, saving, selectable, selectedBone, selectedNodeIds, selectedRigNodes, selectionCount,
  selectTimeline, sequence, session, setBoneCreateOpen, setMaterialVisibility, setPlaying, setSelectedBoneBillboarded,
  setSelectedNodeIds, setTime, singleRigNode, time, visUI
}) {
  return <>
      {mode === 'bones' && <Suspense fallback={<p className="busy-delay">Loading controller…</p>}><MovementController key={session.id} {...movementControllerProps()} onDeleteNode={deleteSelectedNode} onRenameNode={renameSelectedNode} onBillboarded={setSelectedBoneBillboarded} onCreateRigNode={createBoneOrAttachment} onAttach={beginAttach} onDetach={detachSelectedNode} onSoftBind={() => bindSelectedVertices('soft')} onHardBind={() => bindSelectedVertices('hard')} onDetachVertices={() => bindSelectedVertices('detach')} wiggleActive={boneWiggle} onWiggle={() => setBoneWiggle(value => !value)} onAttachemator={openAttachemator} onBoneNamer={openBoneNamer} attachActive={attachSourceIds.length > 0} createOpen={boneCreateOpen} onCreateOpen={setBoneCreateOpen} canDeleteNode={!!singleRigNode} canAttach={selectedRigNodes.length > 0} canDetach={parentedRigNodes.length > 0} canBind={!!selectedBone && selectionCount > 0} /></Suspense>}
      {/* Rotate camera mode carries over between tabs, so only an active camera
          drag may swap the Animations controls for the camera view. */}
      {mode === 'animation' && (!cameraGesture || animationPanel === 'movement') && <Suspense fallback={<p className="busy-delay">Loading controller…</p>}>

        {animationPanel === 'movement' ? <MovementController key={session.id} {...movementControllerProps()} cameraPanel={cameraPanel} portraitMode={activePortrait} controlModel={controlsWholeModel(selectedNodeIds)} onDeleteNode={activePortrait || visUI ? undefined : deleteSelectedNode} canDeleteNode={!!singleRigNode} /> : <>
          <AnimationController cameraPanel={cameraPanel} materialVisibility={materialVisibility} selectedNodeIds={[]} globalSeqId={globalSeqId} key={session.id} model={model} revision={doc.revision} sequenceIndex={sequence} time={time} selectedGeosets={[...selectable]} onEdit={edit} onTimelineChange={selectTimeline} onSeek={value => { setPlaying(false); setTime(value); }} disabled={doc.readOnly || saving} />
          {geosetPicker}
          {/* VIS keeps its Nodes list; XL Animations shows no objects (their visibility is edited in EMTR or Movement). */}

        </>}
      </Suspense>}
  </>;
}
