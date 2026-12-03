import {Quaternion,Vector3} from 'three';
import {createNode,updateCounts} from './editor-document.js';
import {skinGeoset,sampleNodeMatrices,sampleNodeProperty,isGlobalTrack,keysInInterval} from './animation.js';
import {makeKey} from './animation-tracks.js';
import {ensureGeosetAnimation, geosetAnimationOf} from './geoset-animation-defaults.js';
import {createSequenceFromCurrent,setSequenceName} from './sequence-editor.js';
import {animationSpeed,setAnimationActualSpeed,ANIMATION_SPEED_SECTIONS} from './animation-speed.js';
import {fitRibbonToPolygons,ribbonPolygonSelection} from './particle-ribbon-fit.js';
import {sweepRibbonStyle} from './ribbon-sweeps.js';
import {canonicalizeSerializedNodeOrder} from './node-id-order.js';
import {FX_SECTIONS} from './global-animation-model.js';
import {createStarterRecipe} from './particle-starters.js';
import {gamePathKey} from './game-path.js';
import {vertexBones} from './part-bones.js';
import {fittedTiming} from './wraith-strike-timing.js';
import {addWraithShell,findWraithShell,nativeTexture,nativeTrack,WRAITH_TEXTURES} from './wraith-strike-shell.js';

export const WRAITH_SECTIONS=[...new Set([...FX_SECTIONS,...ANIMATION_SPEED_SECTIONS])];
const cloudName='Wraith Strike cloud ',ribbonName='Wraith Strike ribbon';
const vectorDistance=(a,b)=>Math.hypot(...Array.from(a,(v,i)=>v-b[i]));
const verticesOf=g=>Array.from({length:g.Vertices.length/3},(_,i)=>i);
function boundTo(geo,ids){
 return verticesOf(geo).every(v=>{const bones=vertexBones(geo,v);return bones.length && bones.every(id=>ids.has(id));});
}
function autoEdge(model,picks,fit){
 const grip=new Vector3(...model.Nodes[fit.parent].PivotPoint),ends=fit.endpoints.map(v=>new Vector3(...v));
 ends.sort((a,b)=>a.distanceToSquared(grip)-b.distanceToSquared(grip));
 const axis=ends[1].clone().sub(ends[0]).normalize();
 const up=new Vector3(0,0,1);if(Math.abs(axis.z)>.9)up.set(0,1,0);
 up.addScaledVector(axis,-up.dot(axis)).normalize();
 const side=up.clone().cross(axis),point=new Vector3(),marks={};
 let width=0;
 for(const p of fit.points)width=Math.max(width,Math.abs(point.fromArray(p).sub(grip).dot(side)));
 for(const [id,ids] of Object.entries(picks)){
  const g=model.Geosets[id];
  marks[id]=ids.filter(i=>{
   point.fromArray(g.Vertices,i*3).sub(grip);
   return point.dot(axis)>=0 && point.dot(up)>=-fit.length*.004 && point.dot(side)>=-width*.25;
  });
 }
 if(!ribbonPolygonSelection(model,marks).polygons)return fit;
 const edge=fitRibbonToPolygons(model,marks);
 return edge.length>=fit.length*.4?edge:fit;
}
function wraithCloud(model,node){
 return node.Parent==null && node.EmissionRate===450 && Math.abs(node.LifeSpan-.2)<1e-5 && node.Rows===8 && node.Columns===8 &&
  (node.Flags&32768)!==0 && gamePathKey(model.Textures[node.TextureID]?.Image)===gamePathKey(WRAITH_TEXTURES[2]) &&
  node.Alpha?.[0]===50 && node.Alpha?.[1]===110 && node.Rotation?.LineType===0;
}
function ownedRibbon(model){
 const named=model.RibbonEmitters.find(n=>n.Name===ribbonName);
 if(named || findWraithShell(model)<0 || !model.ParticleEmitters2.some(n=>wraithCloud(model,n)))return named;
 // Older artist-authored strikes have native names, without editor metadata.
 return model.RibbonEmitters.find(n=>n.Name==='Spirit sweep' && n.LifeSpan===.5 && n.EmissionRate===35 &&
  Math.abs(n.Alpha-.35)<1e-5 && n.Visibility?.LineType===0 && n.Rotation?.LineType===0);
}
export function fitWraithWeapon(model, selection, geoset){
 const named=new Set(model.Bones.filter(b=>/weapon|sword|blade|mace|axe|staff|spear|hammer|lance/i.test(b.Name)).map(b=>b.ObjectId));
 const weaponOnly=model.Geosets.flatMap((g,i)=>boundTo(g,named)?[i]:[]);
 const selected=selection && Object.values(selection).some(ids=>ids.length);
 if(!selected && geoset==null){
  const existing=ownedRibbon(model);
  if(existing){
   const recipe=createStarterRecipe('ribbon'),ribbon=recipe.native.RibbonEmitters[0],rotation=existing.Rotation.Keys[0].Vector;
   const pivot=new Vector3(...existing.PivotPoint),axis=new Vector3(0,1,0).applyQuaternion(new Quaternion().fromArray(rotation));
   ribbon.Rotation=nativeTrack([[0,rotation]]);ribbon.PivotPoint.set(existing.PivotPoint);
   ribbon.HeightBelow=existing.HeightBelow;ribbon.HeightAbove=existing.HeightAbove;ribbon.EmissionRate=existing.EmissionRate;
   return {recipe,parent:existing.Parent,center:pivot.toArray(),length:existing.HeightBelow+existing.HeightAbove,weaponOnly,
    endpoints:[pivot.clone().addScaledVector(axis,-existing.HeightBelow).toArray(),pivot.clone().addScaledVector(axis,existing.HeightAbove).toArray()]};
  }
 }
 let picks=selected?selection:null;
 if(!picks && geoset!=null && model.Geosets[geoset])picks={[geoset]:verticesOf(model.Geosets[geoset])};
 if(!picks && weaponOnly.length){
  // Use one complete weapon assembly; a second weapon on another bone is a separate choice.
  const longest=weaponOnly.reduce((a,b)=>model.Geosets[a].BoundsRadius>=model.Geosets[b].BoundsRadius?a:b);
  const bones=new Set(vertexBones(model.Geosets[longest],0));
  picks=Object.fromEntries(weaponOnly.filter(i=>boundTo(model.Geosets[i],bones)).map(i=>[i,verticesOf(model.Geosets[i])]));
 }
 if(!picks)throw Error('Choose the weapon geoset or mark its polygons in Vertices.');
 let fit=fitRibbonToPolygons(model,picks);
 if(!selected && geoset==null && fit.parent!=null)fit=autoEdge(model,picks,fit);
 if(fit.parent==null)throw Error('Choose weapon polygons attached to the attack rig.');
 const selectedParts=Object.keys(picks).map(Number);
 const exclude=new Set([...weaponOnly,...selectedParts.filter(i=>boundTo(model.Geosets[i],new Set([fit.parent])))]);
 return {...fit,weaponOnly:[...exclude]};
}
function replaceWindow(track,pairs,range,type){
 const keys=(track?.Keys||[]).filter(k=>k.Frame<range[0]||k.Frame>range[1]);
 const mapped=nativeTrack(pairs,type).Keys.map(k=>makeKey(k.Frame,k.Vector,type,'Alpha'));
 return {LineType:type,GlobalSeqId:null,Keys:[...keys,...mapped].sort((a,b)=>a.Frame-b.Frame)};
}
function trackInCopy(model,track,index,pairs,type=0,hidden=true){
 const interval=model.Sequences[index].Interval;
 const existing=new Set((track?.Keys||[]).map(k=>k.Frame));
 const result=replaceWindow(track,pairs,interval,type);
 if(hidden)for(const [i,s] of model.Sequences.entries()){
  if(i!==index && !existing.has(s.Interval[0]))result.Keys.push(makeKey(s.Interval[0],[0],type,'Alpha'));
 }
 result.Keys.sort((a,b)=>a.Frame-b.Frame);return result;
}
function visibleBody(model,index,shell){
 const interval=model.Sequences[index].Interval;
 return model.Geosets.flatMap((g,i)=>{
  if(i===shell || !g.Faces.length)return [];
  const a=geosetAnimationOf(model,i)?.Alpha;
  if(!a?.Keys)return (a??1)>0?[i]:[];
  const keys=isGlobalTrack(a)?a.Keys:keysInInterval(a,interval);
  return !keys.length||keys.some(k=>k.Vector[0]>0)?[i]:[];
 });
}
function switchBody(model,body,index,pairs){
 const interval=model.Sequences[index].Interval;
 for(const i of body){
  const anim=ensureGeosetAnimation(model,i),old=anim.Alpha;
  if(isGlobalTrack(old))throw Error('Geoset '+(i+1)+' uses global visibility and cannot switch independently in one attack.');
  // A single native track owns interpolation across all clips. Preserve earlier
  // authored fades. Adjacent integer keys implement the step on the new copy.
  const fades=old?.LineType>0 && model.Sequences.some((s,j)=>{
   if(j===index)return false;
   const keys=keysInInterval(old,s.Interval);
   return keys.length>1 && keys.some(k=>k.Vector[0]!==keys[0].Vector[0]||old.LineType>=2);
  });
  const type=fades?old.LineType:0;
  let switches=pairs;
  if(fades)switches=pairs.flatMap(([t,v],j)=>j?[[t-1,pairs[j-1][1]],[t,v]]:[[t,v]]);
  const track=replaceWindow(old,switches,interval,type);
  if(typeof old==='number' && old!==1)for(const [j,s] of model.Sequences.entries())if(j!==index)track.Keys.push(makeKey(s.Interval[0],[old],0,'Alpha'));
  track.Keys.sort((a,b)=>a.Frame-b.Frame);anim.Alpha=track;
 }
}
function hiddenReturn(model,index,E,B,end){
 for(const bone of model.Bones)for(const prop of ['Translation','Rotation','Scaling']){
  const track=bone[prop];
  if(!track?.Keys || isGlobalTrack(track) || !track.Keys.some(k=>k.Frame>E && k.Frame<end))continue;
  const value=sampleNodeProperty(model,bone,prop,end,index);
  const last=keysInInterval(track,model.Sequences[index].Interval).at(-1);
  const key=last?{...structuredClone(last),Frame:B}:makeKey(B,value,track.LineType,prop);
  key.Vector=new Float32Array(value);
  const previous=track.Keys.filter(k=>k.Frame<=E && k.Frame>=model.Sequences[index].Interval[0]).at(-1);
  if(prop==='Rotation' && previous && key.Vector.reduce((sum,v,i)=>sum+v*previous.Vector[i],0)<0){
   for(const k of ['Vector','InTan','OutTan'])if(key[k])key[k]=key[k].map(v=>-v);
  }
  track.Keys=track.Keys.filter(k=>k.Frame<=E||k.Frame>=end);
  track.Keys.push(key);track.Keys.sort((a,b)=>a.Frame-b.Frame);
 }
}
function bodyBox(model,body,frame,index){
 const mats=sampleNodeMatrices(model,frame,index),axes=[[],[],[]];
 for(const i of body){
  const pts=skinGeoset(model.Geosets[i],mats);
  for(let j=0;j<pts.length;j++)axes[j%3].push(pts[j]);
 }
 if(!axes[0].length)throw Error('Choose a weapon part that leaves a visible body for the clouds.');
 const centre=[],size=[];
 for(const a of axes){
  a.sort((x,y)=>x-y);const lo=a[Math.floor((a.length-1)*.02)],hi=a[Math.floor((a.length-1)*.98)];
  centre.push((lo+hi)/2);size.push(hi-lo);
 }
 return {centre,size};
}
function writeClouds(model,index,t,body,weaponOnly,offset,existing){
 const torso=body.filter(i=>!weaponOnly.includes(i));
 const sample=frame=>bodyBox(model,torso.length?torso:body,frame+offset,index);
 const air1=sample(t.A),air2=sample(t.A+50);
 const air=Object.fromEntries(['centre','size'].map(k=>[k,air1[k].map((v,i)=>(v+air2[k][i])/2)]));
 const boxes=[sample(t.V),air,sample(t.OUT),...(t.dropMid?[]:[sample(t.MID)]),sample(t.R)];
 const scale=new Float32Array([.12,.18,.24].map(n=>Math.max(1,Math.round(n*boxes[0].size[2]))));
 const groups=[];
 boxes.forEach((box,i)=>{
  const candidates=model.ParticleEmitters2.filter(n=>(n.Name.startsWith(cloudName)||(existing&&wraithCloud(model,n)))&&vectorDistance(n.PivotPoint,box.centre)<=15);
  let node=candidates.sort((a,b)=>vectorDistance(a.PivotPoint,box.centre)-vectorDistance(b.PivotPoint,box.centre))[0];
  if(!node){
   node=createNode(model,'ParticleEmitter2');node.Name=cloudName+node.ObjectId;
   node.PivotPoint.set(box.centre.map(Math.round));
   Object.assign(node,{Flags:node.Flags|32768,TextureID:nativeTexture(model,WRAITH_TEXTURES[2]),Speed:5,Variation:.5,Latitude:180,Gravity:-8,LifeSpan:.2,EmissionRate:450,
    Width:Math.max(1,Math.round(.42*box.size[2])),Length:Math.max(1,Math.round(.37*(box.size[0]+box.size[1])/2)),
    Rows:8,Columns:8,Time:.35,Alpha:new Uint8Array([50,110,0]),ParticleScaling:scale.slice(),
    SegmentColor:[[.22,.95,.50],[.08,.65,.42],[0,.22,.20]].map(c=>new Float32Array(c))});
   for(const k of ['LifeSpanUVAnim','TailUVAnim'])node[k]=new Uint32Array([0,31,1]);
   for(const k of ['DecayUVAnim','TailDecayUVAnim'])node[k]=new Uint32Array([32,63,1]);
  }
  let group=groups.find(g=>g.node===node);if(!group){group={node,windows:[]};groups.push(group);}
  group.windows.push(t.windows[i].map(f=>f+offset));
 });
 const rot=[.6532815,.27059805,.27059805,.6532815];
 const [start,end]=model.Sequences[index].Interval;
 for(const {node,windows} of groups){
  node.Visibility=trackInCopy(model,node.Visibility,index,[[start,0],...windows.flatMap(([a,b])=>[[a,1],[b,0]])]);
  node.Rotation=trackInCopy(model,node.Rotation,index,[[start,rot],[end,rot]],0,false);
 }
}
function writeRibbon(model,index,fit,t,offset,node){
 const example=fit.recipe.native.RibbonEmitters[0];
 if(node && (node.Parent!==fit.parent || vectorDistance(node.PivotPoint,example.PivotPoint)>.02 || Math.abs(node.HeightAbove-example.HeightAbove)>.02))
  throw Error('Choose the same weapon edge as the existing Wraith Strike ribbon.');
 if(!node){
  node=createNode(model,'RibbonEmitter');node.Name=ribbonName;node.Parent=fit.parent;
  node.PivotPoint.set(example.PivotPoint);
  const material=structuredClone(fit.recipe.native.Materials[example.MaterialID]);
  material.Layers[0].TextureID=nativeTexture(model,WRAITH_TEXTURES[3]);
  node.MaterialID=model.Materials.push(material)-1;
  Object.assign(node,sweepRibbonStyle('spirit'),{HeightAbove:example.HeightAbove,HeightBelow:example.HeightBelow,EmissionRate:example.EmissionRate});
 }
 const [a,b]=model.Sequences[index].Interval,rotation=example.Rotation.Keys[0].Vector;
 node.Visibility=trackInCopy(model,node.Visibility,index,[[a,0],[t.S-22+offset,1],[t.H+20+offset,0]]);
 node.Rotation=trackInCopy(model,node.Rotation,index,[[a,rotation],[b,rotation]],0,false);
}
export function applyWraithStrike(model,{sequence,marks,name,fit,mode='full'}){
 const source=model.Sequences[sequence];
 if(!source || !name?.trim())throw Error('Choose an attack and name its copy.');
 if(model.Sequences.some(s=>s.Name.toLowerCase()===name.trim().toLowerCase()))throw Error('Choose a unique name for the attack copy.');
 const base=source.Interval[0],{timing:t,speed}=fittedTiming(source.Interval,marks,mode,animationSpeed(source));
 if(t.missing)throw Error('The timing needs '+t.missing+' ms more room. Move a mark, slow the copy, or drop the halfway twitch.');
 const shell=findWraithShell(model),body=visibleBody(model,sequence,shell),ribbon=ownedRibbon(model);
 const index=createSequenceFromCurrent(model,sequence);setSequenceName(model,index,name.trim());
 if(speed!==animationSpeed(source))setAnimationActualSpeed(model,index,speed);
 const [start,end]=model.Sequences[index].Interval,offset=start-base;
 const shift=pairs=>pairs.map(([time,value])=>[time+offset,value]);
 const id=shell<0?addWraithShell(model,body):shell;
 const shellAnim=ensureGeosetAnimation(model,id);
 shellAnim.Alpha=trackInCopy(model,shellAnim.Alpha,index,shift(t.shell),1);
 hiddenReturn(model,index,t.E+offset,t.B+offset,end);
 writeClouds(model,index,t,body,fit.weaponOnly,offset,ribbon);
 writeRibbon(model,index,fit,t,offset,ribbon);
 switchBody(model,body,index,shift(t.body));
 canonicalizeSerializedNodeOrder(model,{preserveUnusedPivots:true});updateCounts(model);
 return {sequence:index,shell:id};
}
