import React,{lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {NumberField} from './Fields.jsx';
import {KeyDiamonds} from './ParticleKeyTrack.jsx';
import {CameraTools} from './EditorControls.jsx';
import {createGlobalLibrary} from './global-animation-library.js';
import {applyWraithStrike,fitWraithWeapon,WRAITH_SECTIONS} from '../src/wraith-strike.js';
import {addTwitch,defaultTwitches,detectWraithMarks,fitTwitches,twitchLimits} from '../src/wraith-strike-timing.js';
import {WRAITH_TEXTURES} from '../src/wraith-strike-shell.js';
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
 const [part,setPart]=useState('auto'),[custom,setCustom]=useState(null),[manualName,setName]=useState(null),[slow,setSlow]=useState(false);
 const [sourceTime,setTime]=useState(null),[playing,setPlaying]=useState(true),[camera,setCamera]=useState('work');
 const [loaded,setLoaded]=useState(null),[assetError,setAssetError]=useState(''),[loadAssets]=useState(()=>createGlobalLibrary());
 const [edited,setEdited]=useState(null),[active,setActive]=useState(0),[markError,setMarkError]=useState('');
 const trackBox=useRef(null),twitchBox=useRef(null);
 const fit=useMemo(()=>attempt(()=>fitWraithWeapon(model,part==='auto'?selection:null,part==='auto'?null:Number(part),index)),[model,doc.revision,selection,part,index]);
 const detected=useMemo(()=>seq && fit.value?attempt(()=>detectWraithMarks(model,index,fit.value)):{},[model,seq,index,fit]);
 const marks=custom||detected.value;
 const name=manualName??(seq?copyName(model,seq):'');
 const twitches=useMemo(()=>edited??(marks?defaultTwitches(range,marks):[]),[edited,marks,range]);
 const selected=twitches[active],bounds=selected?twitchLimits(range,marks,twitches,active):null;
 const preview=useMemo(()=>{
  if(!fit.value||!marks)return {};
  return attempt(()=>{const draft=structuredClone(model);
   const result=applyWraithStrike(draft,{sequence:index,marks,fit:fit.value,name:copyName(model,seq),twitches,slow});
   return {model:draft,index:result.sequence};
  });
 },[model,index,fit,seq,marks,twitches,slow]);
 useEffect(()=>{let active=true;
  loadAssets(JSON.stringify(WRAITH_TEXTURES),textureAssets).then(v=>{if(active){setLoaded(v.assets);setAssetError('');}},e=>{if(active)setAssetError(e.message);});
  return ()=>{active=false;};
 },[textureAssets,loadAssets]);
 const assets=useMemo(()=>new Map([...textureAssets,...(loaded||[])]),[textureAssets,loaded]);
 const displayed=preview.value?.model||model,clip=preview.value?.index??index;
 const interval=displayed.Sequences[clip]?.Interval||range;
 const ratio=(interval[1]-interval[0])/Math.max(1,range[1]-range[0]);
 const seek=value=>{setPlaying(false);setTime(value);};
 const clear=()=>{setCustom(null);setEdited(null);setActive(0);setSlow(false);setMarkError('');setTime(null);};
 const changeMarks=groups=>{
  const next=Object.fromEntries(markIds.map((id,i)=>[id,groups[i][0]]));
  const result=attempt(()=>edited?fitTwitches(range,marks,twitches,next):defaultTwitches(range,next));
  if(result.error){setMarkError(result.error);return;}
  setMarkError('');setCustom(next);if(edited)setEdited(result.value);
  setActive(i=>Math.max(0,Math.min(i,result.value.length-1)));
 };
 const makeTwitch=()=>addTwitch(range,marks,twitches,playing?null:sourceTime);
 const add=()=>{
  const span=makeTwitch();if(!span)return;
  const next=[...twitches,span].sort(([a],[b])=>a-b);
  setEdited(next);setActive(next.indexOf(span));seek(span[0]);
 };
 const remove=()=>{
  setEdited(twitches.filter((_,i)=>i!==active));setActive(Math.max(0,active-1));
 };
 const duration=n=>{
  const a=Math.max(bounds[0],Math.min(selected[0],bounds[1]-n));
  setEdited(twitches.map((span,i)=>i===active?[a,a+n]:span));seek(a);
 };
 const fitToAttack=()=>{setEdited(fitTwitches(range,marks,twitches));setSlow(false);setMarkError('');};
 const invalidName=!name.trim()?'Name the attack copy.':model.Sequences.some(s=>s.Name.toLowerCase()===name.trim().toLowerCase())?'Choose a unique copy name.':'';
 const error=fit.error||detected.error||preview.error||assetError||invalidName||(!seq?'Choose an animation.':'');
 const apply=()=>{
  const result=edit('Apply Wraith Strike',WRAITH_SECTIONS,m=>applyWraithStrike(m,{sequence:index,marks,name,fit:fit.value,twitches,slow}));
  if(result && result!==false){onPlaced(loaded,result.shell,result.sequence);onClose();}
 };
 return <><main className="sfx-center"><div className="sfx-stage">
  <Suspense fallback={null}><Preview model={displayed} revision={doc.revision} textureAssets={assets} modelPath={modelPath} preferences={preferences} teamColor={teamColor}
   presentation="preview" preserveCameraView emptyDragRotates mode="textured" view="perspective" playing={playing} onPlayingChange={setPlaying} sequenceIndex={clip}
   time={interval[0]+((sourceTime??range[0])-range[0])*ratio} onTimeChange={v=>setTime(range[0]+(v-interval[0])/ratio)} cameraMode={camera}
   playbackSpeed={100} loop showParticles showGrid={false} showAxes={false} interactivePreview overlays={overlays}/></Suspense>
  </div><div className="sfx-transport"><CameraTools value={camera} onChange={setCamera}/><button onClick={()=>setPlaying(v=>!v)}>{playing?'Pause':'Play'}</button>
   <div ref={trackBox} className="pe-key-track wraith-track"><input data-time-scrub type="range" aria-label="Attack frame" min={range[0]} max={range[1]} value={Math.round(sourceTime??range[0])} onChange={e=>seek(Number(e.target.value))}/>
    {marks&&<KeyDiamonds box={trackBox} start={range[0]} end={range[1]} groups={markIds.map(id=>[marks[id]])}
     limits={(list,i)=>[(list[i-1]?.[0]??range[0])+1,(list[i+1]?.[0]??range[1])-1]}
     describe={(i,_side,t)=>({label:labels[markIds[i]]+' mark',title:labels[markIds[i]]+' · '+(t-range[0])+' ms',kind:'span-start'})} onContext={e=>e.preventDefault()} onScrub={seek} onChange={changeMarks}/>}</div>
   </div>
   {marks&&<div className="sfx-transport"><span>Twitches</span><div ref={twitchBox} className="pe-key-track wraith-track ribbon wraith-spans">
    <KeyDiamonds box={twitchBox} start={range[0]} end={range[1]} groups={twitches} onSelect={setActive}
     limits={(list,i,side)=>{const [lo,hi]=twitchLimits(range,marks,list,i);return side?[list[i][0]+1,hi]:[lo,list[i][1]-1];}}
     describe={(i,side,t)=>({label:(i===active?'Twitch':'Twitch '+(i+1))+(side?' end':' start'),title:'Twitch '+(i+1)+' · '+(t-range[0])+' ms',kind:(side?'hides':'shows')+(i===active?' wraith-selected':'')})}
     onChange={setEdited} onContext={e=>e.preventDefault()} onScrub={seek}/></div></div>}
  </main>
  <aside className="sfx-controls wraith-controls"><strong>Wraith Strike</strong>
   <label>Source attack<select aria-label="Source attack" value={index} onChange={e=>{setIndex(Number(e.target.value));setName(null);clear();}}>{model.Sequences.map((s,i)=><option key={i} value={i}>{s.Name}</option>)}</select></label>
   <label>Weapon<select aria-label="Weapon" value={part} onChange={e=>{setPart(e.target.value);clear();}}><option value="auto">{Object.values(selection||{}).some(ids=>ids.length)?'Selected polygons':'Detect weapon'}</option>
    {model.Geosets.map((g,i)=><option key={i} value={i}>Geoset {i+1}</option>)}</select></label>
   {marks&&<fieldset><legend>Twitches</legend>
    {selected&&<><label>Twitch<select aria-label="Twitch" value={active} onChange={e=>{const i=Number(e.target.value);setActive(i);seek(twitches[i][0]);}}>
     {twitches.map(([a],i)=><option key={i} value={i}>{i+1} · {a<marks.S?'Wind-up':'Recovery'} · {a-range[0]} ms</option>)}</select></label>
     <NumberField label="Duration (ms)" value={selected[1]-selected[0]} min={1} max={bounds[1]-bounds[0]} step={1} onChange={duration}/></>}
    <div className="sfx-modes"><button onClick={add} disabled={!makeTwitch()}>Add twitch</button><button onClick={remove} disabled={!selected}>Remove twitch</button></div>
    <button onClick={fitToAttack}>Fit to attack</button>
   </fieldset>}
   <label className="wraith-slow"><input type="checkbox" checked={slow} onChange={e=>setSlow(e.target.checked)}/>Slow copy by 5%</label>
   <label>Copy name<input aria-label="Copy name" value={name} onChange={e=>setName(e.target.value)}/></label>
   {(error||markError)&&<p role="alert">{error||markError}</p>}
   <div className="sfx-footer"><button onClick={onClose}>Cancel</button><button className="sfx-apply" disabled={!preview.value||!!error||!loaded} onClick={apply}>Apply</button></div>
  </aside></>;
}
