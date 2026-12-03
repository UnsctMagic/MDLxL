import React,{lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {ChoiceSelect,NumberField,RangeField} from './Fields.jsx';
import {KeyDiamonds,keyLeft} from './ParticleKeyTrack.jsx';
import {CameraTools} from './EditorControls.jsx';
import {createGlobalLibrary} from './global-animation-library.js';
import {applyWraithStrike,fitWraithWeapon,WRAITH_SECTIONS} from '../src/wraith-strike.js';
import {addTwitch,defaultTwitches,detectWraithMarks,fitTwitches,twitchLimits,wraithTiming} from '../src/wraith-strike-timing.js';
import {WRAITH_BOUNDS,WRAITH_LAYERS,WRAITH_VARIATIONS,wraithSettings,wraithTextures,wraithTint} from '../src/wraith-strike-style.js';
import {sequenceWords} from '../src/sequence-editor.js';

const Preview=lazy(()=>import('./GamePreview.jsx'));
const labels={V:'Vanish',S:'Reappear',H:'Hit',E:'End of hit'},markIds=Object.keys(labels);
const markTips={
 V:'The body disappears here.',
 S:'The body is back and solid for the strike.',
 H:'The moment the weapon lands.',
 E:'The body disappears again after this.',
};
// With Disappearing off the body stays visible; the same marks time the effect.
const effectTips={...markTips,V:'The effect flashes here.',S:'The effect flashes here.',E:'The effect flashes here.'};
const overlays={bones:false,nodes:false,particles:false,attachments:false};
const percent=value=>Math.round(value*100)+'%';
// The sliders of each part: [setting, label, shown value, tooltip].
const layerSliders={
 vanish:[],
 shell:[['glow','Glow',percent,'How strongly the glowing body shows.'],
  ['thickness','Thickness',value=>value.toFixed(1),'Distance of the glow above the body surface.']],
 clouds:[['clouds','Amount',percent,'How many cloud puffs each flash throws.']],
 trail:[['trail','Length',value=>value.toFixed(2)+' s','Seconds the trail stays behind the weapon. A short attack shortens it.']],
 particles:[['particles','Amount',percent,'How many particles the weapon sheds during the swing.']],
 burst:[['burst','Size',percent,'Size of the flash and spray at the hit.']],
};
const layerTips={
 vanish:'The body hides from Vanish to Reappear and again after End of hit. Off keeps the body visible and plays only the effect.',
 shell:'The glowing copy of the body that flickers while the body is hidden.',
 clouds:'Puffs where the body vanishes and returns.',
 trail:'The ribbon behind the weapon during the swing.',
 particles:'Particles along the weapon during the swing.',
 burst:'A flash and a spray from the weapon tip when it lands.',
};
const isAttack=s=>sequenceWords(s?.Name).some(w=>w==='attack'||w==='slam');
function copyName(model,s){
 const base=(sequenceWords(s?.Name)[0]==='attack'?s.Name:'Attack Slam')+' - Wraith Strike';
 let name=base,n=2;
 while(model.Sequences.some(seq=>seq.Name.toLowerCase()===name.toLowerCase()))name=base+' '+n++;
 return name;
}
function attempt(fn){try{return {value:fn()};}catch(e){return {error:e.message};}}

export default function WraithStrike({doc,edit,sequenceIndex,selection,textureAssets,modelPath,preferences,teamColor,ColourControl,onPlaced,onClose}){
 const model=doc.model;
 const [index,setIndex]=useState(()=>isAttack(model.Sequences[sequenceIndex])?sequenceIndex:Math.max(0,model.Sequences.findIndex(isAttack)));
 const seq=model.Sequences[index],range=seq?.Interval||[0,1];
 const [part,setPart]=useState('auto'),[custom,setCustom]=useState(null),[manualName,setName]=useState(null);
 const [sourceTime,setTime]=useState(null),[playing,setPlaying]=useState(true),[camera,setCamera]=useState('work');
 const [loaded,setLoaded]=useState(null),[assetError,setAssetError]=useState(''),[loadAssets]=useState(()=>createGlobalLibrary());
 const [edited,setEdited]=useState(null),[active,setActive]=useState(0),[markError,setMarkError]=useState('');
 const [settings,setSettings]=useState(()=>wraithSettings()),[layer,setLayer]=useState('shell');
 const trackBox=useRef(null),twitchBox=useRef(null),dragged=useRef(0);
 // The mark under the pointer while it is dragged, so its name and the hidden stretches follow it.
 const [live,setLive]=useState(null);

 const fit=useMemo(()=>attempt(()=>fitWraithWeapon(model,part==='auto'?selection:null,part==='auto'?null:Number(part),index)),[model,doc.revision,selection,part,index]);
 const detected=useMemo(()=>seq && fit.value?attempt(()=>detectWraithMarks(model,index,fit.value)):{},[model,seq,index,fit]);
 const marks=custom||detected.value;
 const name=manualName??(seq?copyName(model,seq):'');
 const twitches=useMemo(()=>edited??(marks?defaultTwitches(range,marks):[]),[edited,marks,range]);
 const selected=twitches[active],bounds=selected?twitchLimits(range,marks,twitches,active):null;
 // The preview shows the very model Apply writes.
 const preview=useMemo(()=>{
  if(!fit.value||!marks)return {};
  return attempt(()=>{
   const draft=structuredClone(model);
   const result=applyWraithStrike(draft,{sequence:index,marks,fit:fit.value,name:copyName(model,seq),twitches,settings});
   return {model:draft,index:result.sequence};
  });
 },[model,doc.revision,index,fit,seq,marks,twitches,settings]);

 // Stock pictures of the chosen variation.
 const pictures=useMemo(()=>JSON.stringify(wraithTextures(settings.variation)),[settings.variation]);
 useEffect(()=>{
  let current=true;setLoaded(null);
  loadAssets(pictures,textureAssets).then(v=>{if(current){setLoaded(v.assets);setAssetError('');}},e=>{if(current)setAssetError(e.message);});
  return ()=>{current=false;};
 },[textureAssets,loadAssets,pictures]);
 const kept=useRef(null);if(loaded)kept.current=loaded;
 const assets=useMemo(()=>new Map([...textureAssets,...(loaded||kept.current||[])]),[textureAssets,loaded]);

 const displayed=preview.value?.model||model,clip=preview.value?.index??index;
 const interval=displayed.Sequences[clip]?.Interval||range;
 const previewOffset=interval[0]-range[0];
 const seek=value=>{setPlaying(false);setTime(value);};
 const resetTiming=()=>{setCustom(null);setEdited(null);setActive(0);setMarkError('');setTime(null);setLive(null);};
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
 const remove=()=>{setEdited(twitches.filter((_,i)=>i!==active));setActive(Math.max(0,active-1));};
 const duration=n=>{
  const a=Math.max(bounds[0],Math.min(selected[0],bounds[1]-n));
  setEdited(twitches.map((span,i)=>i===active?[a,a+n]:span));seek(a);
 };
 const fitToAttack=()=>{setEdited(fitTwitches(range,marks,twitches));setMarkError('');};


 // What the tracks draw: where each mark is now, and the stretches where the body is hidden.
 const vanishes=settings.layers.vanish,tips=vanishes?markTips:effectTips;
 const shown=marks&&live?{...marks,[markIds[live.index]]:live.frame}:marks;
 const hidden=useMemo(()=>{
  if(!shown||!vanishes)return [];
  const spans=edited??attempt(()=>defaultTwitches(range,shown)).value??[];
  const body=attempt(()=>wraithTiming(range,shown,spans).body).value
   ??[[shown.V,0],...spans.flatMap(([a,b])=>[[a,1],[b,0]]),[shown.S,1],[shown.E,0],[range[1],1]].sort(([a],[b])=>a-b);
  return body.flatMap(([from,value],i)=>value?[]:[[from,body.slice(i+1).find(([,next])=>next)?.[0]??range[1]]]).filter(([a,b])=>b>a);
 },[shown,vanishes,edited,range]);
 const span=Math.max(1,range[1]-range[0]);
 const bands=hidden.map(([a,b])=><div key={a} className="wraith-hidden" style={{left:keyLeft(a,range[0],span),width:`calc((100% - 12px) * ${(b-a)/span})`}}/>);

 const change=values=>setSettings(current=>({...current,...values}));
 const toggle=(id,on)=>setSettings(current=>({...current,layers:{...current.layers,[id]:on}}));
 const defaultTint=wraithTint(settings.variation);

 const invalidName=!name.trim()?'Name the attack copy.':model.Sequences.some(s=>s.Name.toLowerCase()===name.trim().toLowerCase())?'Choose a unique copy name.':'';
 const error=fit.error||detected.error||preview.error||assetError||invalidName||(!seq?'Choose an animation.':'');
 const apply=()=>{
  const result=edit('Apply Wraith Strike',WRAITH_SECTIONS,m=>applyWraithStrike(m,{sequence:index,marks,name,fit:fit.value,twitches,settings}));
  if(result && result!==false){onPlaced(loaded,result.shell,result.sequence);onClose();}
 };

 return <><main className="sfx-center"><div className="sfx-stage">
   <Suspense fallback={null}><Preview model={displayed} revision={doc.revision} textureAssets={assets} modelPath={modelPath} preferences={preferences} teamColor={teamColor}
    presentation="preview" preserveCameraView emptyDragRotates mode="textured" view="perspective" playing={playing} onPlayingChange={setPlaying} sequenceIndex={clip}
    time={(sourceTime??range[0])+previewOffset} onTimeChange={v=>setTime(v-previewOffset)} cameraMode={camera}
    playbackSpeed={100} loop showParticles showGrid={false} showAxes={false} interactivePreview overlays={overlays}/></Suspense>
  </div>
  <div className="sfx-transport wraith-tracks"><div className="wraith-lead"><CameraTools value={camera} onChange={setCamera}/><button onClick={()=>setPlaying(v=>!v)}>{playing?'Pause':'Play'}</button></div>
   <div ref={trackBox} className="pe-key-track wraith-track wraith-marks">{bands}<input data-time-scrub type="range" aria-label="Attack frame" min={range[0]} max={range[1]} value={Math.round(sourceTime??range[0])} onChange={e=>seek(Number(e.target.value))}/>
    {marks&&<KeyDiamonds box={trackBox} start={range[0]} end={range[1]} groups={markIds.map(id=>[marks[id]])} onSelect={i=>{dragged.current=i;}}
     limits={(list,i)=>[(list[i-1]?.[0]??range[0])+1,(list[i+1]?.[0]??range[1])-1]}
     describe={(i,_side,t)=>({label:labels[markIds[i]]+' mark',title:labels[markIds[i]]+' · '+(t-range[0])+' ms. '+tips[markIds[i]],kind:'span-start'})}
     onContext={e=>e.preventDefault()} onScrub={frame=>{seek(frame);setLive({index:dragged.current,frame});}} onChange={groups=>{setLive(null);changeMarks(groups);}}/>}
    {shown&&markIds.map(id=><span key={id} className={'wraith-mark-name '+id} title={tips[id]} style={{left:keyLeft(shown[id],range[0],span)}}>{labels[id]}</span>)}
    {shown&&vanishes&&<span className="wraith-legend"><i/>Body hidden</span>}</div>
   {marks&&<><div className="wraith-lead wraith-caption" title={vanishes?'Brief flashes of the body while it is hidden.':'Brief flashes of the effect.'}><span>Twitches</span><small>{vanishes?'Body reappears briefly':'Effect flashes briefly'}</small></div>
   <div ref={twitchBox} className="pe-key-track wraith-track ribbon wraith-spans">{bands}
   <KeyDiamonds box={twitchBox} start={range[0]} end={range[1]} groups={twitches} onSelect={setActive}
    limits={(list,i,side)=>{const [lo,hi]=twitchLimits(range,marks,list,i);return side?[list[i][0]+1,hi]:[lo,list[i][1]-1];}}
    describe={(i,side,t)=>({label:(i===active?'Twitch':'Twitch '+(i+1))+(side?' end':' start'),title:'Twitch '+(i+1)+' · '+(t-range[0])+' ms',kind:(side?'hides':'shows')+(i===active?' wraith-selected':'')})}
    onChange={setEdited} onContext={e=>e.preventDefault()} onScrub={seek}/></div></>}
  </div>
 </main>
 <aside className="sfx-controls wraith-controls"><h3>Wraith Strike</h3>
  <label className="field"><span>Source attack</span><select aria-label="Source attack" value={index} onChange={e=>{setIndex(Number(e.target.value));setName(null);resetTiming();}}>{model.Sequences.map((s,i)=><option key={i} value={i}>{s.Name}</option>)}</select></label>
  <label className="field" title="The part that strikes. The trail, particles and hit burst follow it."><span>Weapon</span><select aria-label="Weapon" value={part} onChange={e=>{setPart(e.target.value);resetTiming();}}><option value="auto">{Object.values(selection||{}).some(ids=>ids.length)?'Selected polygons':'Detect weapon'}</option>
   {model.Geosets.map((g,i)=><option key={i} value={i}>Geoset {i+1}</option>)}</select></label>
  <label className="field" title="The same strike in another element. Choosing one resets the colour and the layers."><span>Variation</span><ChoiceSelect aria-label="Variation" value={settings.variation} onChange={value=>setSettings(wraithSettings(value))}>
   {WRAITH_VARIATIONS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</ChoiceSelect></label>
  <ColourControl resetKey={settings.variation} hint="Changes the colour of the whole strike." tint={settings.tint||defaultTint} defaultTint={defaultTint}
   update={(_,value)=>change({tint:value.every((v,i)=>Math.abs(v-defaultTint[i])<1/512)?null:value})}/>
  <div className="fx-layer-list" role="group" aria-label="Layers">{WRAITH_LAYERS.map(([id,label])=><div className="fx-layer-row" key={id}>
   <input type="checkbox" aria-label={'Enable '+label} checked={settings.layers[id]} onChange={e=>toggle(id,e.target.checked)}/>
   <button title={layerTips[id]} aria-pressed={layer===id} onClick={()=>setLayer(id)}>{label}</button></div>)}</div>
  <h4 className="fx-selected">{WRAITH_LAYERS.find(([id])=>id===layer)[1]}</h4>
  {layerSliders[layer].map(([key,label,output,tip])=>{
   const [min,max,step]=WRAITH_BOUNDS[key];
   return <RangeField key={layer+key} disabled={!settings.layers[layer]} title={tip} label={label} output={output} min={min} max={max} step={step} value={settings[key]} onCommit={value=>change({[key]:value})}/>;
  })}
  {marks&&<fieldset><legend title={vanishes?'Brief flashes of the body while it is hidden.':'Brief flashes of the effect.'}>Twitches</legend>
   {selected&&<><label>Twitch<select aria-label="Twitch" value={active} onChange={e=>{const i=Number(e.target.value);setActive(i);seek(twitches[i][0]);}}>
    {twitches.map(([a],i)=><option key={i} value={i}>{i+1} · {a<marks.S?'Wind-up':'Recovery'} · {a-range[0]} ms</option>)}</select></label>
    <NumberField label="Duration (ms)" value={selected[1]-selected[0]} min={1} max={bounds[1]-bounds[0]} step={1} onChange={duration}/></>}
   <div className="sfx-modes"><button onClick={add} disabled={!makeTwitch()}>Add twitch</button><button onClick={remove} disabled={!selected}>Remove twitch</button></div>
   <div className="sfx-modes"><button title="Shortens and spaces the twitches so they fit the attack." onClick={fitToAttack}>Fit to attack</button>
    <button title="Puts the four marks and the twitches back where they were detected." disabled={!custom&&!edited} onClick={resetTiming}>Reset timing</button></div>
  </fieldset>}
  <label className="field"><span>Copy name</span><input aria-label="Copy name" value={name} onChange={e=>setName(e.target.value)}/></label>
  {(error||markError)&&<p role="alert">{error||markError}</p>}
  <div className="sfx-footer"><button onClick={onClose}>Cancel</button><button className="sfx-apply" disabled={!preview.value||!!error||!loaded} onClick={apply}>Apply</button></div>
 </aside></>;
}
