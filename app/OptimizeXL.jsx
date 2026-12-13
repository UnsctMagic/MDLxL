import {localizedHiveMessage} from './hive-localization.js';
import BusyLabel from './BusyLabel.jsx';
import { translate } from '../src/localization.js';
import { RangeInput } from './Fields.jsx';
import {useWindowHotkeys} from './Hotkeys.jsx';
import {windowCommandActions} from '../src/commands.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import GamePreview from './GamePreview.jsx';
import OptimizeXLGeosets from './OptimizeXLGeosets.jsx';
import OptimizeXLReview from './OptimizeXLReview.jsx';
import OptimizeXLHelp from './OptimizeXLHelp.jsx';
import OptimizeXLFixSelection from './OptimizeXLFixSelection.jsx';
import { previewPlaybackStep } from './game-preview-capture.js';
import { GEOSET_REDUCTION_STAGES } from '../src/optimizexl-exclusions.js';
import { viewportAppearanceOptions } from '../src/preferences.js';
import { portraitSequenceIndices } from '../src/sequence-editor.js';
import { bindDropdownWheel } from '../src/dropdown-wheel.js';
import { openDocument } from '../src/editor-document.js';
import { OptimizeXLSession } from '../src/optimizexl-session.js';
import { STAGES, SPHERE_PRESETS, presetShapes, prepareOptimizeXL, simpleSettings, triangleCount, findIrregularities, sanityProposals, fixAllSettings } from '../src/optimizexl.js';
import { hiveSanity } from './optimizexl-hive.js';
import { collisionCenter } from '../src/model-collisions.js';
import CollisionOverlay, { useCollisionGesture } from './CollisionOverlay.jsx';
import { classifyHiveFindings } from '../src/optimizexl-diagnostics.js';
import './optimizexl.css';

const kb = n => `${(n / 1024).toFixed(2)} KB`;
const repairStages = new Set(['sanity','irregularities']);
const freshSettings = (stage, model) => simpleSettings(stage, 0, model);
const findingsFor = (stage, model) => stage==='irregularities'?findIrregularities(model):stage==='sanity'?sanityProposals(model):[];
const fixDefaults = f => f?fixAllSettings(f):{};
// Sphereomancer rows hold 4 numbers for a sphere (x, y, z, radius) or 6 for a
// box (two corners), before Size. The previews draw them as collision nodes.
const shapeNode=(row,i,size)=>row.length===6?{ObjectId:-1-i,Shape:0,Vertices:new Float32Array(row.map(v=>v*size)),BoundsRadius:0}:{ObjectId:-1-i,Shape:2,Vertices:new Float32Array(row.slice(0,3).map(v=>v*size)),BoundsRadius:row[3]*size};
const shapeRow=(node,size)=>node.Shape===0?Array.from(node.Vertices,v=>v/size):[...Array.from(node.Vertices,v=>v/size),node.BoundsRadius/size];
const BOX_FIELDS=['Min X','Min Y','Min Z','Max X','Max Y','Max Z'];
function NumberSetting({label,value,onChange,min=0,max=100000,step=.001}) {return <label className="ox-setting"><OptimizeXLHelp label={label}/><input aria-label={label} type="number" min={min} max={max} step={step} value={value} onChange={e=>onChange(Math.max(min,Math.min(max,Number(e.target.value)||0)))}/></label>;}

export default function OptimizeXL({doc,workplane,workplaneEnabled,filePath,textureAssets,preferences,teamColor,initialStage=STAGES[0].id,onSave,onCommit,onClose}) {
  const [initial] = useState(()=>{try{return {session:new OptimizeXLSession(prepareOptimizeXL(doc),doc.name)}}catch(e){return {error:e.message}}});
  const session=initial.session, [revision,refresh]=useState(0), [stage,setStage]=useState(initialStage),[advanced,setAdvanced]=useState(false),[strength,setStrength]=useState(0),[custom,setCustom]=useState(false);
  const [settings,setSettings]=useState(()=>session?freshSettings(initialStage,openDocument(session.accepted,'before.mdx').model):{});
  const [candidate,setCandidate]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(initial.error||''),[saved,setSaved]=useState(null),[saving,setSaving]=useState(false);
  const [sequence,setSequence]=useState(0),[clock,setClock]=useState({time:0,globalTime:0}),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(100),[seekId,setSeekId]=useState(0),[loop,setLoop]=useState(true);
  const {time,globalTime}=clock;
  const [selectedFix,setSelectedFix]=useState(null),[skippedFixes,setSkippedFixes]=useState(new Set()),[hive,setHive]=useState(null),[hiveBusy,setHiveBusy]=useState(false),[finished,setFinished]=useState(false);
  const [excluded,setExcluded]=useState(new Set()),[listHovered,setListHovered]=useState(null),[viewHovered,setViewHovered]=useState(null),[highlight,setHighlight]=useState(true),[,refreshReviews]=useState(0);
  const [checkingStages,setCheckingStages]=useState(true),[confirm,setConfirm]=useState(null),[backedUp,setBackedUp]=useState(null),[savedBytes,setSavedBytes]=useState(null);
  const [checkedFixes,setCheckedFixes]=useState(new Set()),[fixSettings,setFixSettings]=useState({}),[previewMode,setPreviewMode]=useState('single');
  const [collisionStage,setCollisionStage]=useState(null),[shapeDraft,setShapeDraft]=useState(null),[selectedShape,setSelectedShape]=useState(0);
  const exclusionsKey=[...excluded].sort((a,b)=>a-b).join(','),showGeosets=GEOSET_REDUCTION_STAGES.has(stage)&&!finished;
  const highlightAppearance=viewportAppearanceOptions(preferences).geosetHighlight;
  const hoveredGeoset=showGeosets&&highlight?((highlightAppearance.viaSelection?listHovered:null)??(highlightAppearance.viaView?viewHovered:null)):null;
  const leaving=useRef(false),root=useRef(null),camera=useRef({saved:null,listeners:new Set()}),request=useRef(0),worker=useRef(null),inspection=useRef(null);
  // Review viewports always use the wheel to zoom. Keep the main editor's
  // persistent sensitivity-adjustment mode outside this detached editor.
  const previewPreferences=useMemo(()=>({...preferences,wheelMode:'rotate'}),[preferences]);
  const before=useMemo(()=>session?openDocument(session.accepted,'before.mdx').model:null,[session,revision]);
  const original=useMemo(()=>session?openDocument(session.before,'original.mdx').model:null,[session]);
  const after=useMemo(()=>candidate?openDocument(candidate.bytes,'after.mdx').model:before,[candidate,before]);
  const findings=useMemo(()=>before?findingsFor(stage,before):[],[before,stage]);
  const checkerFindings=useMemo(()=>classifyHiveFindings(hive?.findings||[],findings),[hive,findings]);
  const available=findings.filter(f=>!skippedFixes.has(f.id)),fix=available.find(f=>f.id===selectedFix)||null;
  const selectedEntries=useMemo(()=>findings.filter(f=>!f.inspectionOnly&&!skippedFixes.has(f.id)&&checkedFixes.has(f.id)).map(f=>({fix:f,settings:fixSettings[f.id]||fixDefaults(f)})),[findings,skippedFixes,checkedFixes,fixSettings]);
  const previewFix=useMemo(()=>previewMode==='all'?{kind:'fixAll',stage}:previewMode==='selection'?(selectedEntries.length?{kind:'batch',stage,entries:selectedEntries}:null):previewMode==='single'&&!fix?.inspectionOnly?fix:null,[previewMode,stage,selectedEntries,fix]);
  const sanityClean=stage==='sanity'&&!hiveBusy&&hive&&hive.errors+hive.severe+hive.warnings+hive.unused===0&&!findings.some(f=>!f.optional);
  const sequenceInfo=before?.Sequences[sequence],interval=sequenceInfo?.Interval||[0,1000];
  const seek=(frame)=>{setClock(current=>({...current,time:frame}));setSeekId(v=>v+1);};
  // A finding borrows the timeline. Keep the user's return point through
  // multiple findings, without overriding authored geoset visibility.
  function inspectFix(f,returnView){inspection.current??=returnView||{sequence,time};setSequence(f.sequence);seek(f.frame);}
  function restoreInspection(){const view=inspection.current;inspection.current=null;if(view){setSequence(view.sequence);seek(view.time);}return view;}
  function relocateInspection(model){const view=inspection.current;if(view)view.time+=model.Sequences[view.sequence].Interval[0]-before.Sequences[view.sequence].Interval[0];}
  function enter(next,restore){
    const returnView=restoreInspection(),all=restore?.fix?.kind==='fixAll',batch=restore?.fix?.kind==='batch'?restore.fix.entries:[],first=all?null:batch[0]?.fix||restore?.fix;
    worker.current?.terminate();session.candidate=null;request.current++;setCandidate(null);setBusy(false);setError('');setSaved(null);setFinished(false);setStage(next);
    setSettings(batch[0]?.settings||restore||freshSettings(next,before));if(restore?.excludedGeosets)setExcluded(new Set(restore.excludedGeosets));setListHovered(null);setViewHovered(null);setStrength(0);setCustom(!!restore);
    setCheckedFixes(new Set(batch.map(e=>e.fix.id)));setFixSettings(batch.length?Object.fromEntries(batch.map(e=>[e.fix.id,e.settings])):first?{[first.id]:restore}:{});
    setPreviewMode(all?'all':batch.length?'selection':'single');setSelectedFix(first?.id||null);if(first)inspectFix(first,returnView);
  }
  useEffect(()=>{if(before?.Sequences.length){setSequence(i=>Math.min(i,before.Sequences.length-1));}},[before]);
  useEffect(()=>{setListHovered(null);},[candidate,busy]);
  useEffect(()=>{const owner=root.current?.ownerDocument;if(owner&&owner!==document)return bindDropdownWheel(owner);},[session]);
  useEffect(()=>{if(time<interval[0]||time>interval[1])seek(interval[0]);},[before,sequence]);
  useEffect(()=>{if(!playing||!before||speed===0)return;const owner=root.current?.ownerDocument.defaultView||window;let id,last;const tick=now=>{if(last!==undefined){const elapsed=Math.min(100,now-last)*speed/100;setClock(current=>{const step=previewPlaybackStep(interval,current.time,elapsed,loop);return {time:step.finished?interval[1]:step.frame,globalTime:current.globalTime+step.elapsed};});}last=now;id=owner.requestAnimationFrame(tick);};id=owner.requestAnimationFrame(tick);return()=>owner.cancelAnimationFrame(id);},[playing,speed,sequence,loop,before]);
  useEffect(()=>{if(playing&&!loop&&time>=interval[1])setPlaying(false);},[playing,loop,time,interval[1]]);
  useEffect(()=>{
    if(!session)return;
    const baseline=session.accepted,w=new Worker(new URL('./optimizexl-worker.js',import.meta.url),{type:'module'});
    let active=true;setCheckingStages(true);
    w.onmessage=({data})=>{if(!active||baseline!==session.accepted)return;
      if(data.availability){const a=data.availability;session.recordAvailability(a.stage,a.hasChanges,GEOSET_REDUCTION_STAGES.has(a.stage)?exclusionsKey:'',a.error);refreshReviews(v=>v+1);}
      if(data.error)setError(data.error);
      if(data.complete||data.error){setCheckingStages(false);w.terminate();}
    };
    w.onerror=event=>{if(active){setCheckingStages(false);setError(event.message||'The stage availability check failed.');}w.terminate();};
    w.postMessage({operation:'availability',bytes:baseline,excludedGeosets:[...excluded]});
    return()=>{active=false;w.terminate();};
  },[session,before,exclusionsKey]);
  useEffect(()=>{
    if(!session||finished||repairStages.has(stage)&&!previewFix){request.current++;setCandidate(null);setBusy(false);session&&(session.candidate=null);return;}
    const id=++request.current,sessionRevision=session.revision;setBusy(true);setError('');session.candidate=null;session.reviews.delete(stage);
    const timer=setTimeout(()=>{
      const w=new Worker(new URL('./optimizexl-worker.js',import.meta.url),{type:'module'});worker.current=w;
      w.onmessage=({data})=>{if(id!==request.current)return;setBusy(false);if(data.error){setError(data.error);setCandidate(null);}else if(session.propose(data.result,sessionRevision)){
        // Zero Nuclear strength and disabled cleanup options are untried,
        // not evidence that a stage has nothing left to offer.
        const attempted=stage==='nuclear'?settings.target<triangleCount(before)||before.Geosets.every((g,i)=>excluded.has(i)||g.Faces.length<=3):stage==='unused'?settings.vertices||settings.resources||settings.nodes:true;
        if(attempted&&stage!=='spheres')session.recordReview(stage,!data.result.changed,GEOSET_REDUCTION_STAGES.has(stage)?exclusionsKey:'');setCandidate(data.result);
      }w.terminate();};
      w.onerror=event=>{if(id===request.current){setBusy(false);setError(event.message||'The optimizer worker failed.');setCandidate(null);}w.terminate();};
      w.postMessage({bytes:session.accepted,stage,settings:{...settings,excludedGeosets:[...excluded]},fix:previewFix});
    },120);
    return()=>{clearTimeout(timer);worker.current?.terminate();};
  },[session,revision,stage,settings,previewFix,finished,excluded]);
  useEffect(()=>{if(session&&repairStages.has(stage)){session.recordReview(stage,!findings.some(f=>!f.inspectionOnly&&!f.optional));refreshReviews(v=>v+1);}},[session,stage,findings]);
  useEffect(()=>{if(!['sanity','unused'].includes(stage)||!session)return;let active=true;setHive(null);setHiveBusy(true);hiveSanity(session.accepted).then(result=>{if(active)setHive(result);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setHiveBusy(false);});return()=>{active=false;};},[stage,revision]);
  function chooseFix(id){const f=findings.find(f=>f.id===id);setSelectedFix(id);setSettings(fixSettings[id]||fixDefaults(f));if(!f||previewMode!=='selection')setPreviewMode('single');if(f)inspectFix(f);else restoreInspection();}
  // One step for everything the checker can repair; choices use their defaults.
  function fixEverything(){restoreInspection();setSelectedFix(null);setSettings({});setPreviewMode('all');}
  function selectFixes(next){setCheckedFixes(next);setPreviewMode(null);setSaved(null);}
  function previewSelected(){if(!selectedEntries.length)return;setPreviewMode('selection');const selected=selectedEntries.find(e=>e.fix.id===selectedFix)||selectedEntries[0];setSelectedFix(selected.fix.id);setSettings(selected.settings);inspectFix(selected.fix);}
  function adjust(key,value){setCustom(true);const next={...settings,[key]:value};setSettings(next);if(repairStages.has(stage)&&fix)setFixSettings(s=>({...s,[fix.id]:next}));setSaved(null);}
  function adjustStrength(value){setStrength(value);setCustom(false);setSettings(simpleSettings(stage,value,before,settings.mode));setSaved(null);}
  function advance(){const index=STAGES.findIndex(s=>s.id===stage);if(index===STAGES.length-1){setFinished(true);setCandidate(null);}else enter(STAGES[index+1].id);}
  function nextFinding(model,consumed,skipped=skippedFixes){const list=findingsFor(stage,model).filter(f=>!skipped.has(f.id)&&!consumed.has(f.id)),last=Math.max(-1,...available.map((f,i)=>consumed.has(f.id)?i:-1)),next=available.slice(last+1).map(f=>list.find(n=>n.id===f.id)).find(Boolean)||list[0];setCheckedFixes(s=>new Set([...s].filter(id=>!consumed.has(id))));setPreviewMode('single');setSelectedFix(next?.id||null);setSettings(next?(fixSettings[next.id]||fixDefaults(next)):{});if(next)inspectFix(next);else restoreInspection();}
  function approve(){if(busy||!candidate||repairStages.has(stage)&&!previewFix)return;session.approve(stage,{...settings,excludedGeosets:[...excluded],fix:previewFix});refresh(v=>v+1);setSaved(null);setCandidate(null);if(repairStages.has(stage)){const ids=new Set(previewFix.kind==='batch'?previewFix.entries.map(e=>e.fix.id):previewFix.kind==='fixAll'?available.map(f=>f.id):[previewFix.id]),model=openDocument(session.accepted,'approved.mdx').model;relocateInspection(model);nextFinding(model,ids);}else advance();}
  function skip(){if(previewFix?.kind==='fixAll'){setPreviewMode(null);setCandidate(null);session.candidate=null;return;}if(repairStages.has(stage)&&fix){const ids=new Set(previewFix?.kind==='batch'?previewFix.entries.map(e=>e.fix.id):[fix.id]),skipped=new Set([...skippedFixes,...ids]);setSkippedFixes(skipped);setCandidate(null);session.candidate=null;setBusy(false);nextFinding(before,ids,skipped);return;}session.skip(stage);advance();}
  function back(){const step=session.back();if(step){relocateInspection(openDocument(session.accepted,'restored.mdx').model);refresh(v=>v+1);enter(step.stage,step.settings);}else enter(STAGES[0].id);}
  const approvedSteps=session?session.steps.filter(s=>!s.skipped).length:0,unsaved=!!session&&(savedBytes?savedBytes!==session.accepted:approvedSteps>0); // after a save, Back to fewer (even zero) steps still differs from the file
  // Work happens on the open file. The first save in a session offers to keep
  // a copy of the file as it is on disk; later saves just save.
  function requestSave(close=false){if(filePath&&!backedUp)setConfirm({close});else save(false,close);}
  async function save(backup,close=false){setConfirm(null);setSaving(true);setError('');try{const accepted=session.accepted,result=await onSave({bytes:accepted,backup});if(result){if(result.backup)setBackedUp(result.backup);setSavedBytes(accepted);setSaved(result);if(close)closeNow();}}catch(e){setError(e.message);}finally{setSaving(false);}}
  // Commit applies the approved changes to the open model and returns to the
  // editor without saving the file.
  async function commit(){setSaving(true);setError('');try{await onCommit({bytes:session.accepted});closeNow();}catch(e){setError(e.message);setSaving(false);}}
  function requestClose(){if(unsaved)setConfirm({closing:true});else closeNow();}
  function closeNow(){leaving.current=true;onClose();}
  // The window's own close button asks too while approved work is unsaved.
  useEffect(()=>{const owner=root.current?.ownerDocument?.defaultView;if(!owner||!unsaved)return;
    const guard=event=>{if(leaving.current)return;event.preventDefault();event.returnValue='';setConfirm({closing:true});};
    owner.addEventListener('beforeunload',guard,true);return()=>owner.removeEventListener('beforeunload',guard,true);},[unsaved]);
  if(!session)return <div className="ox-root"><header><h1>OptimizeXL</h1><button onClick={onClose}>Close</button></header><p role="alert">{error}</p></div>;
  const previewProps={pixelAligned:true,textureAssets,preferences:previewPreferences,teamColor,presentation:'preview',interactivePreview:showGeosets,hoveredGeoset,highlightSelection:showGeosets&&highlight&&highlightAppearance.viaView,onHoverGeoset:showGeosets?setViewHovered:undefined,overlays:{grid:false,axes:false,boneLines:false},showGrid:false,showAxes:false,showParticles:true,portraitMode:portraitSequenceIndices(before).includes(sequence),portraitCameraIndex:0,portraitSnapRevision:sequence,playing:false,syncPlayback:true,playbackRunning:playing,playbackGlobalTime:globalTime,seekId,sequenceIndex:sequence,time,compareCamera:camera.current,preserveCameraView:true,cameraMode:'rotate',showCollisionSpheres:stage==='spheres'&&!finished,loop};
  const editingShapes=stage==='spheres'&&!finished,shapeSize=settings.size??1,shapeRows=editingShapes?settings.spheres||[]:[];
  const shapeIndex=Math.max(0,Math.min(selectedShape,shapeRows.length-1)),selectedShapeId=-1-shapeIndex;
  const proposedShapes=useMemo(()=>shapeRows.map((row,i)=>shapeDraft?.ObjectId===-1-i?shapeDraft:shapeNode(row,i,shapeSize)),[shapeRows,shapeSize,shapeDraft]);
  // The After preview edits the proposal with the Managers collision handles.
  const shapeGesture=useCollisionGesture({selected:proposedShapes[shapeIndex]&&shapeNode(shapeRows[shapeIndex],shapeIndex,shapeSize),readOnly:false,stage:collisionStage,selectedId:selectedShapeId,setDraft:setShapeDraft,
    onCommit:value=>adjust('spheres',shapeRows.map((row,i)=>-1-i===value.ObjectId?shapeRow(value,shapeSize):row))});
  const previewFrame=model=>time+(model.Sequences[sequence]?.Interval[0]||0)-interval[0];
  function removeShape(){shapeGesture.cancel();adjust('spheres',shapeRows.filter((_,i)=>i!==shapeIndex));setSelectedShape(Math.max(0,shapeIndex-1));}
  function addShape(square){
    shapeGesture.cancel();
    const center=proposedShapes.length?[0,1,2].map(axis=>proposedShapes.reduce((n,shape)=>n+collisionCenter(shape)[axis],0)/proposedShapes.length):[0,0,40];
    const selected=proposedShapes[shapeIndex],radius=selected?.Shape===2?selected.BoundsRadius:38.076;
    const row=square?[center[0]-30,center[1]-30,0,center[0]+30,center[1]+30,80]:[...center,radius];
    adjust('spheres',[...shapeRows,row.map(v=>v/shapeSize)]);setSelectedShape(shapeRows.length);
  }
  const updateSphere=(i,j,value)=>adjust('spheres',(settings.spheres||[]).map((s,k)=>k===i?s.map((v,l)=>l===j?value:v):s));
  useWindowHotkeys('optimizexl',windowCommandActions('optimizexl','OptimizeXL',{play:()=>setPlaying(v=>!v)}));
  return <div className="ox-root" ref={root} data-hotkey-window data-hotkey-scope="optimizexl" data-hotkey-prefix="optimizexl" aria-label="OptimizeXL">
    <header><h1>OptimizeXL</h1><div className="ox-mode" role="group" aria-label="Controls"><button data-hotkey="optimizexl:simple" data-hotkey-manual data-hotkey-label="Simple" aria-pressed={!advanced} onClick={()=>setAdvanced(false)}>Simple</button><button data-hotkey="optimizexl:advanced" data-hotkey-manual data-hotkey-label="Advanced" aria-pressed={advanced} onClick={()=>setAdvanced(true)}>Advanced</button></div><span className="ox-file">{doc.name}</span><button data-hotkey="optimizexl:commit" data-hotkey-manual data-hotkey-label="Commit" disabled={saving||!unsaved} title={unsaved?'Apply the approved changes to the open model and return to the editor. The file is not saved.':'Approve a change first.'} onClick={commit}>Commit</button><button data-hotkey="optimizexl:save" data-hotkey-manual data-hotkey-label="Save" disabled={saving||!unsaved} title={unsaved?'Save the approved changes into this model file.':'Approve a change first.'} onClick={()=>requestSave()}><BusyLabel busy={saving} idle="Save">Saving…</BusyLabel></button><button data-hotkey="close" disabled={saving} onClick={requestClose}>Close</button></header>
    <nav aria-label="Optimization stages" aria-busy={checkingStages}>{STAGES.map(s=>{const pending=session.needsReview(s.id,GEOSET_REDUCTION_STAGES.has(s.id)?exclusionsKey:''),check=session.availability.get(s.id),checkError=check?.before===session.accepted&&check.error;return <button key={s.id} disabled={saving} aria-current={stage===s.id&&!finished?'step':undefined} onClick={()=>enter(s.id)} title={checkError?`Check unavailable: ${checkError}`:pending?'Changes available to review':'Approved or no changes found'}>{pending&&<span className="ox-stage-star" aria-hidden="true">★</span>}{s.name}</button>;})}</nav>
    <main>
      <section className="ox-preview" aria-label="Before preview"><h2>Before <small>Original · {kb(session.before.length)}</small></h2><GamePreview {...previewProps} model={original} time={previewFrame(original)} revision={0}/></section>
      <section className="ox-preview" aria-label="After preview"><h2>After <small>{busy?'Updating…':candidate?kb(candidate.afterBytes):kb(session.accepted.length)}</small></h2><div className="ox-stage"><GamePreview {...previewProps} model={after} collisionMovePlane={editingShapes && workplaneEnabled ? workplane : null} collisionPreviewModel={editingShapes?before:undefined} time={previewFrame(after)} revision={revision} showCollisionSpheres={false} collisionShapes={editingShapes?proposedShapes:undefined} collisionSelectedId={selectedShapeId} onCollisionStage={editingShapes?setCollisionStage:undefined}/>{editingShapes&&<CollisionOverlay className="ox-collision" stage={collisionStage} selectedId={selectedShapeId} readOnly={false} onSelect={id=>setSelectedShape(-1-id)} gesture={shapeGesture} onRemove={removeShape}/>}</div></section>
      <section className="ox-controls" aria-label="Optimization controls">
        <h2>{finished?'Ready to save':STAGES.find(s=>s.id===stage).name}</h2>
        <label>Animation<select data-hotkey="optimizexl:animation" data-hotkey-manual data-hotkey-label="Animation" aria-label="Animation" value={sequence} onChange={e=>{const i=Number(e.target.value);setSequence(i);seek(before.Sequences[i].Interval[0]);}}>{before.Sequences.map((s,i)=><option value={i} key={i}>{s.Name}</option>)}</select></label>
        <div className="ox-play"><button data-hotkey="optimizexl:play" data-hotkey-absolute aria-label={playing?'Pause':'Play'} disabled={!before.Sequences.length} onClick={()=>setPlaying(v=>!v)}>{playing?'Pause':'Play'}</button><button data-hotkey="optimizexl:start" data-hotkey-manual data-hotkey-label="Start" onClick={()=>{setPlaying(false);seek(interval[0]);}}>Start</button><button data-hotkey="optimizexl:end" data-hotkey-manual data-hotkey-label="End" onClick={()=>{setPlaying(false);seek(interval[1]);}}>End</button></div>
        <input data-time-scrub data-hotkey="optimizexl:frame" data-hotkey-manual data-hotkey-label="Animation frame" type="range" aria-label="Animation frame" min={interval[0]} max={interval[1]} step="1" value={time} onChange={e=>{setPlaying(false);seek(Number(e.target.value));}}/><output className="ox-frame">{Math.round(time)} / {interval[1]}</output>
        <div className="ox-play"><label className="ox-speed">Playback Speed (%)<input data-hotkey="optimizexl:playback-speed" data-hotkey-manual data-hotkey-label="Playback speed" aria-label="Playback speed (%)" type="number" min="0" max="200" step="1" value={speed} onChange={e=>setSpeed(Math.max(0,Math.min(200,Number(e.target.value)||0)))}/></label><label><input data-hotkey="optimizexl:loop" data-hotkey-manual data-hotkey-label="Loop" type="checkbox" checked={loop} onChange={e=>setLoop(e.target.checked)}/>Loop</label></div>
        <hr/>
        {showGeosets&&<OptimizeXLGeosets count={before.Geosets.length} excluded={excluded} onChange={next=>{setExcluded(next);setSaved(null);}} hovered={hoveredGeoset} onHover={setListHovered} highlight={highlight} onHighlight={setHighlight} color={highlightAppearance.color}/>}
        {!finished&&['duplicates','animation','nuclear'].includes(stage)&&!advanced&&<label>Strength {custom?'(Custom)':`${strength.toFixed(2)}%`}<RangeInput data-hotkey="optimizexl:strength" data-hotkey-manual data-hotkey-label="Strength" aria-label="Strength" min="0" max="100" step="0.01" value={strength} onChange={e=>adjustStrength(Number(e.target.value))}/><span className="ox-range"><small>Conservative</small><small>Aggressive</small></span></label>}
        {!finished&&advanced&&stage==='duplicates'&&<><NumberSetting label="Position tolerance" value={settings.position} onChange={v=>adjust('position',v)}/><NumberSetting label="UV tolerance" value={settings.uv} max="1" step="0.0001" onChange={v=>adjust('uv',v)}/><NumberSetting label="Normal angle (degrees)" value={settings.normal} max="180" step=".1" onChange={v=>adjust('normal',v)}/><label><input data-hotkey="optimizexl:merge-leaf-bones" data-hotkey-manual data-hotkey-label="Merge equivalent leaf bones" type="checkbox" aria-label="Merge equivalent leaf bones" checked={settings.bones} onChange={e=>adjust('bones',e.target.checked)}/><OptimizeXLHelp label="Merge equivalent leaf bones"/></label></>}
        {!finished&&advanced&&stage==='animation'&&<><label><OptimizeXLHelp label="Reduction method"/><select data-hotkey="optimizexl:reduction-method" data-hotkey-manual data-hotkey-label="Reduction method" aria-label="Reduction method" value={settings.mode||'local'} onChange={e=>{setSettings(simpleSettings(stage,strength,before,e.target.value));setCustom(false);setSaved(null);}}><option value="local">Local tracks</option><option value="world">World-space bound</option></select></label>{settings.mode==='world'?<NumberSetting label="World-space tolerance" value={settings.worldTolerance} onChange={v=>adjust('worldTolerance',v)}/>:<><NumberSetting label="Translation tolerance" value={settings.position} onChange={v=>adjust('position',v)}/><NumberSetting label="Rotation tolerance (degrees)" value={settings.rotation} max="180" step=".1" onChange={v=>adjust('rotation',v)}/><NumberSetting label="Scale tolerance" value={settings.scale} step=".0001" onChange={v=>adjust('scale',v)}/></>}</>}
        {!finished&&stage==='unused'&&(advanced?<>{[['vertices','Unreferenced vertices'],['resources','Unused materials, textures and globals'],['nodes','Unused bones and helpers']].map(([key,label])=><label key={key}><input type="checkbox" aria-label={label} checked={settings[key]} onChange={e=>adjust(key,e.target.checked)}/><OptimizeXLHelp label={label}/></label>)}</>:<p>Remove unreferenced vertices, resources and unused rig nodes.</p>)}
        {!finished&&stage==='nuclear'&&<><p className="ox-poly">{triangleCount(before).toLocaleString()} → {(candidate?.triangles??triangleCount(before)).toLocaleString()} polygons<br/>{(triangleCount(before)-(candidate?.triangles??triangleCount(before))).toLocaleString()} removed</p>{advanced&&<><NumberSetting label="Target polygons" value={settings.target} max={triangleCount(before)} step="1" onChange={v=>adjust('target',v)}/><NumberSetting label="Shape/texture error (%)" value={settings.error*100} max={100} step={.001} onChange={v=>adjust('error',v/100)}/><NumberSetting label="Sharp-edge angle" value={settings.normalLimit} max="180" step="1" onChange={v=>adjust('normalLimit',v)}/>{[['protectSeams','Protect UV seams and boundaries'],['protectNormals','Protect sharp edges'],['protectSkin','Protect skinning boundaries']].map(([key,label])=><label key={key}><input type="checkbox" aria-label={label} checked={settings[key]} onChange={e=>adjust(key,e.target.checked)}/><OptimizeXLHelp label={label}/></label>)}</>}</>}
        {!finished&&stage==='spheres'&&<><label>{advanced?<OptimizeXLHelp label="Preset"/>:"Preset"}<select data-hotkey="optimizexl:sphere-preset" data-hotkey-manual data-hotkey-label="Sphere preset" aria-label="Sphere preset" value={settings.preset??''} onChange={e=>{const p=Number(e.target.value);setSelectedShape(0);setSettings(s=>({...s,preset:p,spheres:presetShapes(p,before)}));}}>{settings.preset===null&&<option value="" disabled>Collision shapes</option>}{SPHERE_PRESETS.map((p,i)=><option key={p.name} value={i}>{p.name}</option>)}</select></label><label>{advanced?<OptimizeXLHelp label="Size">Size: {settings.size?.toFixed(2)}×</OptimizeXLHelp>:<>{translate("Size: ")}{settings.size?.toFixed(2)}×</>}<RangeInput aria-label="Sphere size" min=".1" max="3" step=".01" value={settings.size} onChange={e=>adjust('size',Number(e.target.value))}/></label><div className="ox-play"><button data-hotkey="optimizexl:add-sphere" data-hotkey-manual data-hotkey-label="Add sphere" onClick={()=>addShape(false)}>Add sphere</button><button data-hotkey="optimizexl:add-square" data-hotkey-manual data-hotkey-label="Add square" onClick={()=>addShape(true)}>Add square</button></div>{advanced&&<div className="ox-spheres">{settings.spheres?.map((s,i)=>{const box=s.length===6,kind=translate(box?'Box':'Sphere').toLowerCase();return <fieldset key={i} aria-current={i===shapeIndex?'true':undefined} onFocus={()=>setSelectedShape(i)}><legend>{box?'Box':'Sphere'} {i+1} <button title={`Remove this collision ${kind} from the proposal. It is kept only after approval.`} aria-label={`Remove ${kind} ${i+1}`} onClick={()=>adjust('spheres',settings.spheres.filter((_,k)=>k!==i))}>×</button></legend>{(box?BOX_FIELDS:['X','Y','Z','Radius']).map((label,j)=><NumberSetting key={label} label={`${label} ${i+1}`} value={s[j]} min={!box&&j===3?.01:-100000} step=".1" onChange={v=>updateSphere(i,j,v)}/>)}</fieldset>;})}</div>}<small>{SPHERE_PRESETS[settings.preset]?.source}</small></>}
        {!finished&&repairStages.has(stage)&&<>{stage==='sanity'&&<><p role="status">{hiveBusy?<BusyLabel busy>Running mdx-m3-viewer sanity check…</BusyLabel>:hive?`mdx-m3-viewer: ${hive.errors} errors · ${hive.severe} severe · ${hive.warnings} warnings · ${hive.unused} notices`:'mdx-m3-viewer check unavailable'}</p>{checkerFindings.length>0&&<details><summary>Checker findings ({checkerFindings.length})</summary><ul>{checkerFindings.map((f,i)=><li key={i}><span translate="no">{f.path}</span>{': '}<span translate="no">{localizedHiveMessage(f.message||f.name)}</span> <small>{f.reason}</small>{f.fixId&&<button onClick={()=>chooseFix(f.fixId)}>{f.status==='preview'||f.status==='note'?'Preview fix':'Inspect finding'}</button>}{f.status==='stage'&&<button onClick={()=>enter(f.owner)}>Review unused objects</button>}</li>)}</ul></details>}{hive?.unused>0&&<p>{hive.unused} unused notices remain. Supported fixes appear below; other findings retain their review explanation.</p>}</>}{sanityClean&&<p>No mdx-m3-viewer issues found. Choose Next stage to continue.</p>}{(!sanityClean||available.length>0)&&<label>{stage==='irregularities'?'Findings':'Proposed fixes'}<select aria-label="Proposed fix" value={selectedFix||''} onChange={e=>chooseFix(e.target.value)}><option value="">Select a finding to preview</option>{available.map(f=><option key={f.id} value={f.id} style={{color:f.motionContext?.level==='red'?'#d53b35':f.motionContext?.level==='orange'?'#c66b08':undefined}}>{f.label}</option>)}</select></label>}{stage==='sanity'&&available.some(f=>!f.inspectionOnly&&!f.optional)&&<button data-hotkey="optimizexl:fix-everything" data-hotkey-manual data-hotkey-label="Fix everything" className="ox-fix-all" aria-pressed={previewMode==='all'} title="Preview every automatic repair at once, checking again until nothing more can be fixed. Choices use their default." onClick={fixEverything}>Fix everything</button>}{!available.length&&!sanityClean&&<p>No further automatic proposals. {stage==='sanity'?'Checker findings without a supported correction remain for manual editing.':'Intentional animation differences can be left unchanged.'}</p>}{fix&&<><p>{fix.detail}</p>{fix.choices&&<label>{fix.choiceLabel?<OptimizeXLHelp label={fix.choiceLabel}/>:'Choice'}<select aria-label="Repair choice" value={settings.choice??fix.choice} onChange={e=>adjust('choice',e.target.value)}>{fix.choices.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}{fix.kind==='gravity'&&<NumberSetting label="Static gravity" min={-100000} value={settings.gravity??fix.value} onChange={v=>adjust('gravity',v)}/>} {advanced&&fix.kind==='pose'&&<label><input type="checkbox" aria-label="Use the destination pose as the reference instead" checked={!!settings.reverse} onChange={e=>adjust('reverse',e.target.checked)}/><OptimizeXLHelp label="Use the destination pose as the reference instead"/></label>}</>}</>}
        {!finished&&fix?.motionContext&&<div className="ox-motion-context" data-motion-level={fix.motionContext.level} role="status"><strong>{fix.motionContext.level==='red'?'Red · Inspect erratic movement':'Orange · Inspect the pattern'}</strong><p>{fix.motionContext.summary}</p></div>}
        {!finished&&repairStages.has(stage)&&available.length>0&&<OptimizeXLFixSelection findings={available} checked={checkedFixes} onChange={selectFixes} onInspect={chooseFix} onPreview={previewSelected} previewing={previewMode==='selection'}/>}
        {!finished&&(!sanityClean||available.length>0)&&<div className="ox-savings" aria-live="polite"><BusyLabel busy={busy} idle={candidate?<><strong>{candidate.afterBytes>session.before.length?`${kb(candidate.afterBytes-session.before.length)} larger`:`${kb(session.before.length-candidate.afterBytes)} saved`}</strong><span>{kb(session.before.length)} → {kb(candidate.afterBytes)}</span>{candidate.stats.constrained&&<small>Protection settings limit further reduction.</small>}</>:fix?.inspectionOnly?(fix.kind==='skinCollapse'?fix.detail:'Inspection only — play or scrub this animation.'):repairStages.has(stage)&&previewMode===null?'Choose Preview all selected fixes.':'Choose a proposed fix to compare.'}>Updating preview…</BusyLabel></div>}
        {!finished&&!busy&&candidate?.review&&<OptimizeXLReview key={stage} review={candidate.review} model={before} onInspect={inspectFix} onHover={setListHovered} onClose={restoreInspection}/>}
        {!finished&&stage==='unused'&&<p className="ox-hive-unused" role="status">{hiveBusy?<BusyLabel busy>Checking mdx-m3-viewer unused notices…</BusyLabel>:hive?.unused>0?<>{hive.unused}{translate(" mdx-m3-viewer unused notices remain in the approved model. ")}<button data-hotkey="optimizexl:review-mdx-m3-viewer-cleanup" data-hotkey-manual data-hotkey-label="Review mdx-m3-viewer cleanup" onClick={()=>enter('sanity')}>Review mdx-m3-viewer cleanup</button></>:hive?'No mdx-m3-viewer unused notices.':'mdx-m3-viewer unused check unavailable.'}</p>}
        {candidate&&advanced&&<small>{Object.entries(candidate.stats).filter(([k])=>!['originalMaterials','constrained'].includes(k)).map(([k,v])=>`${k}: ${v}`).join(' · ')}</small>}
        {error&&<p className="ox-error" role="alert">{error}</p>}
        {finished&&<p>{unsaved?'Use Save above to write the approved changes into this model.':'All approved changes are saved.'}</p>}
        <div className="ox-actions"><button data-hotkey="optimizexl:back" data-hotkey-manual data-hotkey-label="Back" disabled={saving||!session.steps.length} onClick={back}>{'navigation\u0004Back'}</button>{!finished&&<><button disabled={saving||busy||!candidate||!!error||repairStages.has(stage)&&!previewFix} onClick={approve}>{previewFix?.kind==='batch'?'Approve selected':previewFix?.kind==='fixAll'?'Approve all fixes':'Approve'}</button><button disabled={saving} onClick={skip}>{previewFix?.kind==='fixAll'?'Cancel':previewFix?.kind==='batch'?'Skip selected':repairStages.has(stage)&&fix?'Skip fix':'Skip stage'}</button></>}</div>
        {!finished&&repairStages.has(stage)&&<button data-hotkey="optimizexl:next-stage" data-hotkey-manual data-hotkey-label="Next stage" onClick={advance}>Next stage</button>}
        {saved&&<p role="status">Saved {saved.name}.{saved.backup&&<><br/>{translate("Backup: ")}{saved.backup}</>}</p>}
      </section>
    </main>
    <footer>{`Original: ${kb(session.before.length)} · Approved: ${kb(session.accepted.length)} · Total saved: ${kb(session.before.length-session.accepted.length)}`}<span>{unsaved?'Approved changes are not saved yet':'Only approved stages are kept'}</span></footer>
    {confirm&&<div className="ox-confirm-backdrop"><div className="ox-confirm" role="dialog" aria-label={confirm.closing?'Unsaved changes':'Save changes'}>{confirm.closing?<><p>{`Save the approved changes to ${doc.name} before closing?`}</p><p>Commit keeps them in the open model without saving the file.</p><div className="ox-actions"><button onClick={()=>{setConfirm(null);requestSave(true);}}>Save</button><button onClick={()=>{setConfirm(null);commit();}}>Commit</button><button onClick={closeNow}>Close without saving</button><button onClick={()=>setConfirm(null)}>Cancel</button></div></>:<><p>{`Save the approved changes into ${doc.name}?`}</p><p>A backup keeps a copy of the file as it is now, next to it.</p><div className="ox-actions"><button onClick={()=>save(true,confirm.close)}>Back up, then save</button><button onClick={()=>save(false,confirm.close)}>Save without backup</button><button onClick={()=>setConfirm(null)}>Cancel</button></div></>}</div></div>}
  </div>;
}
