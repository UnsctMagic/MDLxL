import {Quaternion,Vector3} from 'three';
import {createNode,updateCounts} from './editor-document.js';
import {nodeIndex,sampleSomeNodeMatrices,skinGeoset,sampleNodeMatrices,isGlobalTrack,keysInInterval} from './animation.js';
import {makeKey} from './animation-tracks.js';
import {ensureGeosetAnimation, geosetAnimationOf} from './geoset-animation-defaults.js';
import {createSequenceFromCurrent,setSequenceName} from './sequence-editor.js';
import {fitRibbonToPolygons,ribbonPolygonSelection} from './particle-ribbon-fit.js';
import {sweepEmitterFields} from './ribbon-sweeps.js';
import {canonicalizeSerializedNodeOrder} from './node-id-order.js';
import {FX_SECTIONS} from './global-animation-model.js';
import {attackContact} from './fx-attack-contact.js';
import {physicalSurfaceComponents} from './geoset-operations.js';
import {gamePathKey} from './game-path.js';
import {vertexBones} from './part-bones.js';
import {wraithTiming} from './wraith-strike-timing.js';
import {addWraithShell,buildWraithShell,findWraithShell,shellPictures,wraithShellIds,nativeTexture,nativeTrack} from './wraith-strike-shell.js';
import {wraithStyle} from './wraith-strike-style.js';

export const WRAITH_SECTIONS=[...FX_SECTIONS,'Sequences','Cameras'];
const cloudName='Wraith Strike cloud ',ribbonName='Wraith Strike ribbon',partName='Wraith Strike ';
const UNSHADED=32768,LEGACY_CLOUDS='ReplaceableTextures\\Weather\\Clouds8x8.blp';
const near=(a,b,eps=1e-4)=>a?.length===b.length&&Array.prototype.every.call(a,(v,i)=>Math.abs(v-b[i])<eps);
const pictureIs=(model,id,image)=>gamePathKey(model.Textures[id]?.Image)===gamePathKey(image);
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
  (node.Flags&32768)!==0 && pictureIs(model,node.TextureID,LEGACY_CLOUDS) &&
  node.Alpha?.[0]===50 && node.Alpha?.[1]===110 && node.Rotation?.LineType===0;
}
// The ribbon a new copy may share: the same colour and see-through, and a lifetime no
// longer than this copy asks for (a shared lifetime only ever shortens).
function ownedRibbon(model,style){
 const look=style.trail.ribbon;
 const named=model.RibbonEmitters.find(n=>n.Name.startsWith(ribbonName) && near(n.Color,look.Color) &&
  pictureIs(model,model.Materials[n.MaterialID]?.Layers[0]?.TextureID,style.trail.texture) &&
  Math.abs(n.Alpha-look.Alpha)<1e-4 && n.LifeSpan<=look.LifeSpan+1e-4);
 if(named || !style.original || findWraithShell(model)<0 || !model.ParticleEmitters2.some(n=>wraithCloud(model,n)))return named;
 // Older artist-authored strikes have native names, without editor metadata.
 return model.RibbonEmitters.find(n=>n.Name==='Spirit sweep' && n.LifeSpan===.5 && n.EmissionRate===35 &&
  Math.abs(n.Alpha-.35)<1e-5 && n.Visibility?.LineType===0 && n.Rotation?.LineType===0);
}
function strikingRefs(model,index){
 const refs=model.Attachments.filter(n=>/weapon/i.test(n.Name)&&n.Parent!=null);
 const natural=n=>/claw|tail|pincer|talon|mandible|fang/i.test(model.Nodes[n.Parent]?.Name);
 if(!refs.some(natural))return new Set(refs.map(n=>n.Parent));
 const choices=model.Attachments.filter(n=>/hand|weapon/i.test(n.Name)&&natural(n));
 const [a,b]=model.Sequences[index].Interval,rig=nodeIndex(model);
 const groups=choices.map(n=>({id:n.Parent,pivot:new Vector3(...n.PivotPoint),peak:0,reach:0}));
 for(let i=0;i<=36;i++){
  const t=Math.round(a+(b-a)*i/40),m=sampleSomeNodeMatrices(model,groups.map(g=>g.id),t,index,t,new Map(),rig);
  for(const g of groups){
   const point=g.pivot.clone().applyMatrix4(m.get(g.id));
   g.origin??=point;
   if(g.last)g.peak=Math.max(g.peak,point.distanceTo(g.last));
   g.reach=Math.max(g.reach,point.distanceTo(g.origin));g.last=point;
  }
 }
 const score=g=>g.peak+.12*g.reach;
 return new Set([groups.reduce((a,b)=>score(b)>score(a)?b:a).id]);
}
export function fitWraithWeapon(model, selection, geoset, sequence=0){
 const selected=selection && Object.values(selection).some(ids=>ids.length);
 let picks=selected?selection:null,hit;
 if(!picks && geoset!=null && model.Geosets[geoset])picks={[geoset]:verticesOf(model.Geosets[geoset])};
 if(!picks){
  const shells=new Set(wraithShellIds(model)),refs=strikingRefs(model,sequence);
  const named=new Set(model.Bones.filter(n=>/weapon|sword|blade|mace|axe|staff|spear|hammer|lance/i.test(n.Name)).map(n=>n.ObjectId));
  const descends=(id,parents)=>{
   const seen=new Set();
   while(id!=null && !seen.has(id)){if(parents.has(id))return true;seen.add(id);id=model.Nodes[id]?.Parent;}
   return false;
  };
  const eligible=(i)=>!shells.has(i) && model.Materials[model.Geosets[i].MaterialID]?.Layers.some(l=>l.FilterMode<=2);
  let result;
  for(const parents of [refs,named,null]){
   if(parents?.size===0)continue;
   result=attackContact(model,sequence,undefined,(i,v)=>eligible(i)&&(!parents||vertexBones(model.Geosets[i],v).some(id=>descends(id,parents))));
   if(result.contact)break;
  }
  if(!result?.contact)throw Error('Choose a visible strike surface in Vertices.');
  hit=result.hit;
  const {geoset:i,vertex}=result.contact,g=model.Geosets[i];
  const component=physicalSurfaceComponents(g).find(c=>c.vertices.includes(vertex));
  const bones=new Set(vertexBones(g,vertex));
  const rigid=component.vertices.filter(v=>vertexBones(g,v).some(id=>bones.has(id)));
  picks={[i]:rigid};
  if(!ribbonPolygonSelection(model,picks).polygons){
   // A fingertip can have a different blend of bones from the adjacent knuckle.
   const faces=Array.from(component.faces),local=new Set();
   for(let j=0;j<faces.length;j+=3){const tri=faces.slice(j,j+3);if(tri.some(v=>rigid.includes(v)))tri.forEach(v=>local.add(v));}
   picks={[i]:[...local]};
  }
  // A weapon built from separate pieces: every other piece held rigidly by the
  // same bone belongs to it, so the trail spans the whole weapon.
  for(const [j,other] of model.Geosets.entries()){
   if(!eligible(j))continue;
   for(const piece of physicalSurfaceComponents(other)){
    if((j===i&&piece===component)||!piece.vertices.every(v=>{const ids=vertexBones(other,v);return ids.length&&ids.every(id=>bones.has(id));}))continue;
    picks[j]=[...(picks[j]||[]),...piece.vertices];
   }
  }
 }
 let fit=fitRibbonToPolygons(model,picks);
 if(!selected&&geoset==null&&fit.parent!=null)fit=autoEdge(model,picks,fit);
 if(fit.parent==null)throw Error('Choose strike polygons attached to the attack rig.');
 const weaponOnly=Object.keys(picks).map(Number).filter(i=>boundTo(model.Geosets[i],new Set([fit.parent])));
 return {...fit,hit,weaponOnly};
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
function visibleBody(model,index,shells){
 const interval=model.Sequences[index].Interval;
 return model.Geosets.flatMap((g,i)=>{
  if(shells.includes(i) || !g.Faces.length)return [];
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
function sameCloud(model,node,look){
 return pictureIs(model,node.TextureID,look.texture) && node.FilterMode===look.filter && node.EmissionRate===look.rate &&
  node.Gravity===look.gravity && near(node.Alpha,look.alpha) && node.SegmentColor.every((c,i)=>near(c,look.colors[i]));
}
function writeClouds(model,index,t,body,weaponOnly,offset,style,legacy){
 const look={...style.clouds,rate:Math.max(1,Math.round(450*style.clouds.amount))};
 const torso=body.filter(i=>!weaponOnly.includes(i));
 const sample=frame=>bodyBox(model,torso.length?torso:body,frame+offset,index);
 const boxes=t.cues.map(({frame})=>{
  if(!Array.isArray(frame))return sample(frame);
  const samples=frame.map(sample);
  return Object.fromEntries(['centre','size'].map(k=>[k,samples[0][k].map((_,i)=>samples.reduce((n,box)=>n+box[k][i],0)/samples.length)]));
 });
 const scale=new Float32Array([.12,.18,.24].map(n=>Math.max(1,Math.round(n*boxes[0].size[2]))));
 const groups=[];
 boxes.forEach((box,i)=>{
  const candidates=model.ParticleEmitters2.filter(n=>((n.Name.startsWith(cloudName)&&sameCloud(model,n,look))||(legacy&&wraithCloud(model,n)))&&vectorDistance(n.PivotPoint,box.centre)<=15);
  let node=candidates.sort((a,b)=>vectorDistance(a.PivotPoint,box.centre)-vectorDistance(b.PivotPoint,box.centre))[0];
  if(!node){
   node=createNode(model,'ParticleEmitter2');node.Name=cloudName+node.ObjectId;
   node.PivotPoint.set(box.centre.map(Math.round));
   Object.assign(node,{Flags:node.Flags|UNSHADED,TextureID:nativeTexture(model,look.texture),FilterMode:look.filter,Speed:5,Variation:.5,Latitude:180,Gravity:look.gravity,LifeSpan:.2,EmissionRate:look.rate,
    Width:Math.max(1,Math.round(.42*box.size[2])),Length:Math.max(1,Math.round(.37*(box.size[0]+box.size[1])/2)),
    Rows:8,Columns:8,Time:.35,Alpha:new Uint8Array(look.alpha),ParticleScaling:scale.slice(),
    SegmentColor:look.colors.map(c=>new Float32Array(c))});
   for(const k of ['LifeSpanUVAnim','TailUVAnim'])node[k]=new Uint32Array([0,31,1]);
   for(const k of ['DecayUVAnim','TailDecayUVAnim'])node[k]=new Uint32Array([32,63,1]);
  }
  let group=groups.find(g=>g.node===node);if(!group){group={node,windows:[]};groups.push(group);}
  group.windows.push(t.cues[i].window.map(f=>f+offset));
 });
 const rot=[.6532815,.27059805,.27059805,.6532815];
 const [start,end]=model.Sequences[index].Interval;
 for(const {node,windows} of groups){
  const merged=[];
  for(const [a,b] of windows.sort((x,y)=>x[0]-y[0])){
   const last=merged.at(-1);
   if(last&&a<=last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);
  }
  node.Visibility=trackInCopy(model,node.Visibility,index,[[start,0],...merged.flatMap(([a,b])=>[[a,1],[b,0]])]);
  node.Rotation=trackInCopy(model,node.Rotation,index,[[start,rot],[end,rot]],0,false);
 }
}
// A model may use a different sword, claw or skeleton in its next attack.
// Store only the emitting window in world space when one native ribbon must serve both.
function bakeEdge(model,index,node,from,to,edgeAt,landmarks=[]){
 const pivot=new Vector3(...node.PivotPoint),up=new Vector3(0,1,0),translation=[],rotation=[],scale=[];
 const rig=nodeIndex(model),length=node.HeightAbove+node.HeightBelow;
 const frames=new Set([from,to,...landmarks.filter(f=>f>=from&&f<=to)]);
 for(let f=from+8;f<to;f+=8)frames.add(f);
 for(const f of [...frames].sort((a,b)=>a-b)){
  const edge=edgeAt(f,rig);if(!edge)return null;
  const [a,b]=edge,axis=b.clone().sub(a);
  const q=new Quaternion().setFromUnitVectors(up,axis.clone().normalize());
  rotation.push([f,q.toArray()]);scale.push([f,[1,axis.length()/length,1]]);
  translation.push([f,a.lerp(b,node.HeightBelow/length).sub(pivot).toArray()]);
 }
 return {index,translation,rotation,scale};
}
function writeBaked(model,node,{index,translation,rotation,scale}){
 for(const [field,pairs] of [['Translation',translation],['Rotation',rotation],['Scaling',scale]]){
  node[field]=trackInCopy(model,node[field],index,pairs,1,false);
 }
}
function detachRibbon(model,node,except){
 const pivot=new Vector3(...node.PivotPoint);
 const base=[-node.HeightBelow,node.HeightAbove].map(y=>pivot.clone().add(new Vector3(0,y,0)));
 const old=[];
 for(const [i,s] of model.Sequences.entries()){
  if(i===except)continue;
  const keys=keysInInterval(node.Visibility,s.Interval),on=keys.find(k=>k.Vector[0]>0);
  if(!on)continue;
  const off=keys.find(k=>k.Frame>on.Frame && !k.Vector[0]);
  old.push(bakeEdge(model,i,node,on.Frame,off?.Frame??s.Interval[1],(f,rig)=>{
   const mat=sampleSomeNodeMatrices(model,[node.ObjectId],f,i,f-s.Interval[0],new Map(),rig).get(node.ObjectId);
   return base.map(p=>p.clone().applyMatrix4(mat));
  }));
 }
 node.Parent=null;
 for(const baked of old)writeBaked(model,node,baked);
}
function writeRibbon(model,index,fit,t,offset,node,style){
 const example=fit.recipe.native.RibbonEmitters[0];
 if(!node){
  node=createNode(model,'RibbonEmitter');node.Parent=fit.parent;
  node.Name=model.RibbonEmitters.some(n=>n!==node&&n.Name===ribbonName)?ribbonName+' '+node.ObjectId:ribbonName;
  node.PivotPoint.set(example.PivotPoint);
  // Trails drawn with the same picture share one material.
  const twin=model.RibbonEmitters.find(n=>n!==node&&n.Name.startsWith(ribbonName)&&pictureIs(model,model.Materials[n.MaterialID]?.Layers[0]?.TextureID,style.trail.texture));
  if(twin)node.MaterialID=twin.MaterialID;
  else{
   const material=structuredClone(fit.recipe.native.Materials[example.MaterialID]);
   material.Layers[0].TextureID=nativeTexture(model,style.trail.texture);
   if(style.trail.filter!=null)material.Layers[0].FilterMode=style.trail.filter;
   node.MaterialID=model.Materials.push(material)-1;
  }
  Object.assign(node,{HeightAbove:example.HeightAbove,HeightBelow:example.HeightBelow,EmissionRate:example.EmissionRate},style.trail.ribbon);
 }
 const [a,b]=model.Sequences[index].Interval,rotation=example.Rotation.Keys[0].Vector;
 const from=Math.max(a+1,t.S-22+offset),to=Math.min(b,t.H+20+offset);
 // The native lifetime is shared by the ribbon. Let the last strip die before
 // the rest pose appears, including when a short attack immediately loops.
 node.LifeSpan=Math.min(node.LifeSpan,Math.max(.06,(t.B+offset-to)/1000));
 node.Visibility=trackInCopy(model,node.Visibility,index,[[a,0],[from,1],[to,0]]);
 if(node.Parent===fit.parent && vectorDistance(node.PivotPoint,example.PivotPoint)<.02 && Math.abs(node.HeightAbove-example.HeightAbove)<.02){
  node.Rotation=trackInCopy(model,node.Rotation,index,[[a,rotation],[b,rotation]],0,false);
 }else{
  const bake=parent=>bakeEdge(model,index,node,from,to,(f,rig)=>{
   const ids=parent==null?[fit.parent]:[fit.parent,parent];
   const mats=sampleSomeNodeMatrices(model,ids,f,index,f-a,new Map(),rig);
   const target=mats.get(fit.parent).clone();
   if(parent!=null){
    const base=mats.get(parent);
    if(Math.abs(base.determinant())<1e-10)return null;
    target.premultiply(base.clone().invert());
   }
   return fit.endpoints.map(v=>new Vector3(...v).applyMatrix4(target));
  },[t.S+offset,t.H+offset]);
  let pose=bake(node.Parent);
  if(!pose){detachRibbon(model,node,index);pose=bake(null);}
  writeBaked(model,node,pose);
 }
}
// One emitter of a strike: an equal one already on this weapon is shared between copies.
function strikeEmitter(model,name,parent,pivot,texture,fields){
 let node=model.ParticleEmitters2.find(n=>n.Name===name && n.Parent===parent && vectorDistance(n.PivotPoint,pivot)<.02 &&
  pictureIs(model,n.TextureID,texture) && n.EmissionRate===fields.EmissionRate && near(n.ParticleScaling,fields.ParticleScaling,1e-3) &&
  n.SegmentColor.every((c,i)=>near(c,fields.SegmentColor[i])));
 if(!node){
  node=createNode(model,'ParticleEmitter2');node.Name=name;node.Parent=parent;node.PivotPoint.set(pivot);
  Object.assign(node,fields,{Name:name,Flags:node.Flags|UNSHADED,TextureID:nativeTexture(model,texture)});
 }
 return node;
}
// The sweep's own emitters along the weapon, emitting through the swing like the ribbon.
function writeParticles(model,index,fit,t,offset,style){
 const example=fit.recipe.native.RibbonEmitters[0],rotation=example.Rotation.Keys[0].Vector;
 const [a,b]=model.Sequences[index].Interval;
 const from=Math.max(a+1,t.S-22+offset),to=Math.min(b,t.H+20+offset);
 for(const spec of style.particles.emitters){
  const {texture,fields}=sweepEmitterFields(spec,fit.length);
  fields.EmissionRate=Math.max(1,Math.round(fields.EmissionRate*style.particles.amount));
  const node=strikeEmitter(model,partName+spec.Name.replace(/^\S+ sweep /,''),fit.parent,example.PivotPoint,texture,fields);
  node.Visibility=trackInCopy(model,node.Visibility,index,[[a,0],[from,1],[to,0]]);
  node.Rotation=trackInCopy(model,node.Rotation,index,[[a,rotation],[b,rotation]],0,false);
 }
}
// A flash and a spray of the sweep's sparks, thrown from the weapon's tip at the hit.
function writeBurst(model,index,fit,t,offset,style){
 const grip=new Vector3(...model.Nodes[fit.parent].PivotPoint);
 const tip=fit.endpoints.map(v=>new Vector3(...v)).sort((p,q)=>q.distanceToSquared(grip)-p.distanceToSquared(grip))[0].toArray();
 const [a,b]=model.Sequences[index].Interval,{size,colors,sparks,flash:look}=style.burst;
 const from=Math.min(b-1,Math.max(a+1,t.H+offset)),to=Math.min(b,from+60);
 const reach=Math.max(12,Math.min(60,fit.length))*size;
 const flash={FilterMode:look.filter,LifeSpan:.2,EmissionRate:34,Speed:0,Variation:0,Latitude:0,Gravity:0,Width:0,Length:0,Time:.25,
  ParticleScaling:new Float32Array([reach*.15,reach*.55,reach*.7]),SegmentColor:colors.map(c=>new Float32Array(c)),Alpha:new Uint8Array([255,150,0])};
 const spray=sweepEmitterFields(sparks,fit.length);
 Object.assign(spray.fields,{Width:reach*.05,Length:reach*.05,Latitude:180,Variation:.6,Speed:reach*4,
  LifeSpan:Math.min(.5,spray.fields.LifeSpan),EmissionRate:Math.round(520*size)});
 for(const [name,texture,fields] of [['hit flash',look.texture,flash],['hit sparks',spray.texture,spray.fields]]){
  const node=strikeEmitter(model,partName+name,fit.parent,tip,texture,fields);
  node.Visibility=trackInCopy(model,node.Visibility,index,[[a,0],[from,1],[to,0]]);
 }
}
export function applyWraithStrike(model,{sequence,marks,name,fit,twitches,settings}){
 const source=model.Sequences[sequence];
 if(!source || !name?.trim())throw Error('Choose an attack and name its copy.');
 if(model.Sequences.some(s=>s.Name.toLowerCase()===name.trim().toLowerCase()))throw Error('Choose a unique name for the attack copy.');
 const style=wraithStyle(settings);
 const base=source.Interval[0],t=wraithTiming(source.Interval,marks,twitches);
 const shells=wraithShellIds(model),body=visibleBody(model,sequence,shells),ribbon=ownedRibbon(model,style);
 const solid=ids=>ids.filter(i=>model.Materials[model.Geosets[i].MaterialID]?.Layers.some(l=>l.FilterMode<=2)).join(',');
 const signature=solid(body);
 // Shells already worn over this same body in another attack.
 const worn=shells.filter(id=>model.Sequences.some((s,j)=>
  keysInInterval(geosetAnimationOf(model,id).Alpha,s.Interval).some(k=>k.Vector[0]>0) && solid(visibleBody(model,j,shells))===signature));
 const index=createSequenceFromCurrent(model,sequence);setSequenceName(model,index,name.trim());
 const offset=model.Sequences[index].Interval[0]-base;
 const shift=pairs=>pairs.map(([time,value])=>[time+offset,value]);
 let id;
 if(style.shell.on){
  // A worn shell is shared when it has this tint and stands this far off the body.
  // A hand-made shell (another vertex count) is shared at the standard distance.
  const built=buildWraithShell(model,body,style.shell.thickness);
  const sameBase=i=>shellPictures(model,model.Geosets[i])[0]===gamePathKey(style.shell.base);
  const fits=i=>{
   const g=model.Geosets[i];
   return near(geosetAnimationOf(model,i).Color,style.tint) && sameBase(i) &&
    (g.Vertices.length===built.Vertices.length?near(g.Vertices,built.Vertices,1e-3):style.shell.thickness===1);
  };
  id=worn.find(fits)??addWraithShell(model,built,{...style.shell,tint:style.tint},model.Geosets[shells.find(sameBase)]?.MaterialID);
  const shellAnim=ensureGeosetAnimation(model,id);
  const glow=shift(t.shell).map(([time,value])=>[time,Math.min(1,value*style.shell.glow)]);
  shellAnim.Alpha=trackInCopy(model,shellAnim.Alpha,index,glow,1);
 }
 if(style.clouds.on)writeClouds(model,index,t,body,fit.weaponOnly,offset,style,style.original&&!!ribbon);
 if(style.trail.on)writeRibbon(model,index,fit,t,offset,ribbon,style);
 if(style.particles.on)writeParticles(model,index,fit,t,offset,style);
 if(style.burst.on)writeBurst(model,index,fit,t,offset,style);
 // Without its disappearing the copy keeps the body's authored visibility: only the effect plays.
 if(style.vanish.on)switchBody(model,body,index,shift(t.body));
 canonicalizeSerializedNodeOrder(model,{preserveUnusedPivots:true});updateCounts(model);
 return {sequence:index,shell:id};
}
