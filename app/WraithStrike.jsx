import React,{lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {KeyDiamonds,pointLimits} from './ParticleKeyTrack.jsx';
import {CameraTools} from './EditorControls.jsx';
import {createGlobalLibrary} from './global-animation-library.js';
import {applyWraithStrike,fitWraithWeapon,WRAITH_SECTIONS} from '../src/wraith-strike.js';
import {detectWraithMarks,fittedTiming} from '../src/wraith-strike-timing.js';
import {WRAITH_TEXTURES} from '../src/wraith-strike-shell.js';
import {animationSpeed} from '../src/animation-speed.js';
import {sequenceWords} from '../src/sequence-editor.js';

const Preview=lazy(()=>import('./GamePreview.jsx'));
const labels={V:'Vanish',S:'Solid',H:'Hit',E:'End of hit'},markIds=Object.keys(labels);
const overlays={bones:false,nodes:false,particles:false,attachments:false};
const isAttack=s=>sequenceWords(s?.Name).some(w=>w==='attack'||w==='slam');
function copyName(model,s){
 const base=(sequenceWords(s?.Name)[0]==='attack'?s.Name:'Attack Slam')+' - Wraith Strike';
 let name=base,n=2;
 while(model.Sequences.some(seq=>seq.Name.toLowerCase()===name.toLowerCase()))name=base+' '+n++;
 return name;
}
function attempt(fn){try{return {value:fn()};}catch(e){return {error:e.message};}}
export default function WraithStrike({doc,edit,sequenceIndex,selection,textureAssets,modelPath,preferences,teamColor,onPlaced,onClose}){
 const model=doc.model;
 const [index,setIndex]=useState(()=>isAttack(model.Sequences[sequenceIndex])?sequenceIndex:Math.max(0,model.Sequences.findIndex(isAttack)));
 const seq=model.Sequences[index],range=seq?.Interval||[0,1];
 const [part,setPart]=useState('auto'),[custom,setCustom]=useState(null),[manualName,setName]=useState(null),[mode,setMode]=useState('full');
 const [sourceTime,setTime]=useState(null),[playing,setPlaying]=useState(true),[camera,setCamera]=useState('work');
 const [loaded,setLoaded]=useState(null),[assetError,setAssetError]=useState(''),[loadAssets]=useState(()=>createGlobalLibrary());
 const trackBox=useRef(null);
 const fit=useMemo(()=>attempt(()=>fitWraithWeapon(model,part==='auto'?selection:null,part==='auto'?null:Number(part))),[model,doc.revision,selection,part]);
 const detected=useMemo(()=>seq && fit.value?attempt(()=>detectWraithMarks(model,index,fit.value)):{},[model,seq,index,fit]);
 const marks=custom||detected.value;
 const name=manualName??(seq?copyName(model,seq):'');
 const regular=useMemo(()=>marks?attempt(()=>fittedTiming(range,marks,'full',animationSpeed(seq))):{},[range,marks,seq]);
 const chosen=useMemo(()=>marks?attempt(()=>fittedTiming(range,marks,mode,animationSpeed(seq))):{},[range,marks,seq,mode]);
 const preview=useMemo(()=>{
  if(!fit.value||!marks||!chosen.value||chosen.value.timing.missing)return {};
  return attempt(()=>{const draft=structuredClone(model);
   const result=applyWraithStrike(draft,{sequence:index,marks,fit:fit.value,name:copyName(model,seq),mode});
   return {model:draft,index:result.sequence};
  });
 },[model,index,fit,seq,marks,chosen,mode]);
 useEffect(()=>{let active=true;
  loadAssets(JSON.stringify(WRAITH_TEXTURES),textureAssets).then(v=>{if(active){setLoaded(v.assets);setAssetError('');}},e=>{if(active)setAssetError(e.message);});
  return ()=>{active=false;};
 },[textureAssets,loadAssets]);
 const assets=useMemo(()=>new Map([...textureAssets,...(loaded||[])]),[textureAssets,loaded]);
 const displayed=preview.value?.model||model,clip=preview.value?.index??index;
 const interval=displayed.Sequences[clip]?.Interval||range;
 const ratio=(interval[1]-interval[0])/Math.max(1,range[1]-range[0]);
 const seek=value=>{setPlaying(false);setTime(value);};
 const clear=()=>{setCustom(null);setMode('full');setTime(null);};
 const change=(id,t)=>{setCustom({...marks,[id]:t});setMode('full');seek(t);};
 const invalidName=!name.trim()?'Name the attack copy.':model.Sequences.some(s=>s.Name.toLowerCase()===name.trim().toLowerCase())?'Choose a unique copy name.':'';
 const missing=chosen.value?.timing.missing;
 const error=fit.error||detected.error||chosen.error||preview.error||assetError||invalidName||(!seq?'Choose an animation.':'');
 const apply=()=>{
  const result=edit('Apply Wraith Strike',WRAITH_SECTIONS,m=>applyWraithStrike(m,{sequence:index,marks,name,fit:fit.value,mode}));
  if(result && result!==false){onPlaced(loaded,result.shell,result.sequence);onClose();}
 };
 return <><main className="sfx-center"><div className="sfx-stage">
  <Suspense fallback={null}><Preview model={displayed} revision={doc.revision} textureAssets={assets} modelPath={modelPath} preferences={preferences} teamColor={teamColor}
   presentation="preview" preserveCameraView emptyDragRotates mode="textured" view="perspective" playing={playing} onPlayingChange={setPlaying} sequenceIndex={clip}
   time={interval[0]+((sourceTime??range[0])-range[0])*ratio} onTimeChange={v=>setTime(range[0]+(v-interval[0])/ratio)} cameraMode={camera}
   playbackSpeed={100} loop showParticles showGrid={false} showAxes={false} interactivePreview overlays={overlays}/></Suspense>
  </div><div className="sfx-transport"><CameraTools value={camera} onChange={setCamera}/><button onClick={()=>setPlaying(v=>!v)}>{playing?'Pause':'Play'}</button>
   <div ref={trackBox} className="pe-key-track wraith-track"><input data-time-scrub type="range" aria-label="Attack frame" min={range[0]} max={range[1]} value={Math.round(sourceTime??range[0])} onChange={e=>seek(Number(e.target.value))}/>
    {marks&&<KeyDiamonds box={trackBox} start={range[0]} end={range[1]} groups={markIds.map(id=>[marks[id]])} limits={pointLimits}
     describe={(i,_side,t)=>({label:labels[markIds[i]]+' mark',title:labels[markIds[i]]+' · '+t+' ms',kind:'span-start'})} onContext={e=>e.preventDefault()} onScrub={seek}
     onChange={groups=>{setCustom(Object.fromEntries(markIds.map((id,i)=>[id,groups[i][0]])));setMode('full');}}/>}</div></div></main>
  <aside className="sfx-controls wraith-controls"><strong>Wraith Strike</strong>
   <label>Source attack<select aria-label="Source attack" value={index} onChange={e=>{setIndex(Number(e.target.value));setName(null);clear();}}>{model.Sequences.map((s,i)=><option key={i} value={i}>{s.Name}</option>)}</select></label>
   <label>Weapon<select aria-label="Weapon" value={part} onChange={e=>{setPart(e.target.value);clear();}}><option value="auto">{Object.values(selection||{}).some(ids=>ids.length)?'Selected polygons':'Detect weapon'}</option>
    {model.Geosets.map((g,i)=><option key={i} value={i}>Geoset {i+1}</option>)}</select></label>
   {marks&&<fieldset><legend>Timing (ms)</legend>{markIds.map(id=><label key={id}>{labels[id]}<input type="number" aria-label={labels[id]} min={range[0]} max={range[1]} step={1} value={marks[id]} onChange={e=>{if(e.target.value!=='')change(id,Number(e.target.value));}}/></label>)}</fieldset>}
   {regular.value?.timing.missing>0&&<fieldset><legend>Short attack</legend>{[['slow','Slow down the copy'],['drop','Drop halfway twitch']].map(([value,label])=><label key={value}><input type="radio" name="wraith-timing" checked={mode===value} onChange={()=>setMode(value)}/>{label}</label>)}
    {mode==='slow'&&chosen.value&&<small>Copy speed {chosen.value.speed}%</small>}</fieldset>}
   <label>Copy name<input aria-label="Copy name" value={name} onChange={e=>setName(e.target.value)}/></label>
   {(error||missing>0)&&<p role="alert">{error||('Timing needs '+missing+' ms more room.')}</p>}
   <div className="sfx-footer"><button onClick={onClose}>Cancel</button><button className="sfx-apply" disabled={!preview.value||!!error||!loaded} onClick={apply}>Apply</button></div>
  </aside></>;
}
