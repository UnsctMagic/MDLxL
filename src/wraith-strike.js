import {Quaternion,Vector3} from 'three';
import {createNode,updateCounts} from './editor-document.js';
import {nodeIndex,sampleSomeNodeMatrices,skinGeoset,sampleNodeMatrices,sampleNodeProperty,isGlobalTrack,keysInInterval} from './animation.js';
import {makeKey} from './animation-tracks.js';
import {ensureGeosetAnimation, geosetAnimationOf} from './geoset-animation-defaults.js';
import {createSequenceFromCurrent,setSequenceName} from './sequence-editor.js';
import {animationSpeed,setAnimationActualSpeed,ANIMATION_SPEED_SECTIONS} from './animation-speed.js';
import {fitRibbonToPolygons,ribbonPolygonSelection} from './particle-ribbon-fit.js';
import {sweepRibbonStyle} from './ribbon-sweeps.js';
import {canonicalizeSerializedNodeOrder} from './node-id-order.js';
import {FX_SECTIONS} from './global-animation-model.js';
import {attackContact} from './fx-attack-contact.js';
import {physicalSurfaceComponents} from './geoset-operations.js';
import {gamePathKey} from './game-path.js';
import {vertexBones} from './part-bones.js';
import {fittedTiming} from './wraith-strike-timing.js';
import {addWraithShell,findWraithShell,wraithShellIds,nativeTexture,nativeTrack,WRAITH_TEXTURES} from './wraith-strike-shell.js';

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
// Split the last visible spline at the hold frame. Scaling its tangents keeps
// the authored wind-up and contact on the original curve.
function splitReturnCurve(model,index,node,prop,left,right,hold){
 const type=node[prop].LineType;
 if(type<2||!left||!right||left.Frame===hold.Frame)return [];
 if(prop==='Rotation'){
  // MDX blends two quaternion arcs for spline rotations. Subdivide only the
  // cut segment until plain slerp agrees with the authored arc within .02°.
  const extras=[],tolerance=Math.cos(.01*Math.PI/180);
  const sample=f=>new Quaternion(...sampleNodeProperty(model,node,prop,f,index)).normalize();
  const split=(a,b,qa,qb)=>{
   if(b-a<2)return;
   for(const fraction of [.25,.5,.75]){
    const f=Math.round(a+(b-a)*fraction);
    if(f===a||f===b)continue;
    const q=sample(f),linear=qa.clone().slerp(qb,(f-a)/(b-a));
    if(Math.abs(q.dot(linear))<tolerance){
     split(a,f,qa,q);extras.push(makeKey(f,q.toArray(),type,prop));split(f,b,q,qb);break;
    }
   }
  };
  split(left.Frame,hold.Frame,new Quaternion(...left.Vector).normalize(),new Quaternion(...hold.Vector).normalize());
  left.OutTan=left.Vector.slice();hold.InTan=hold.Vector.slice();
  return extras;
 }
 const u=(hold.Frame-left.Frame)/(right.Frame-left.Frame);
 for(let i=0;i<hold.Vector.length;i++){
  const p=left.Vector[i],q=right.Vector[i];
  const a=type===3?left.OutTan[i]:p+left.OutTan[i]/3;
  const b=type===3?right.InTan[i]:q-right.InTan[i]/3;
  const first=p+(a-p)*u,second=a+(b-a)*u,last=first+(second-first)*u;
  left.OutTan[i]=type===3?first:3*(first-p);
  hold.InTan[i]=type===3?last:3*(hold.Vector[i]-last);
 }
 return [];
}
function hiddenReturn(model,index,E,B,end){
 const range=model.Sequences[index].Interval;
 for(const node of [...model.Bones,...model.Helpers])for(const prop of ['Translation','Rotation','Scaling']){
  const track=node[prop];
  if(!track?.Keys||isGlobalTrack(track))continue;
  const keys=keysInInterval(track,range),last=keys.at(-1);
  if(keys.length<2||last.Frame<=E)continue;
  const type=track.LineType,holdValue=sampleNodeProperty(model,node,prop,E,index);
  const target=sampleNodeProperty(model,node,prop,end,index);
  const before=keys.filter(k=>k.Frame<=E),left=before.at(-1);
  let hold=left;
  if(left?.Frame!==E){
   hold=makeKey(E,holdValue,type,prop);
   before.push(...splitReturnCurve(model,index,node,prop,left,keys.find(k=>k.Frame>E),hold),hold);
  }
  const rest=makeKey(B,target,type,prop);
  if(prop==='Rotation'&&hold.Vector.reduce((sum,v,i)=>sum+v*rest.Vector[i],0)<0){
   rest.Vector=rest.Vector.map(v=>-v);
   if(type>=2)rest.InTan=rest.OutTan=rest.Vector.slice();
  }
  if(B>E&&type>=2){
   if(prop==='Rotation'){hold.OutTan=hold.Vector.slice();rest.InTan=rest.Vector.slice();}
   else for(let i=0;i<target.length;i++){
    const delta=target[i]-hold.Vector[i];
    hold.OutTan[i]=type===2?delta:hold.Vector[i]+delta/3;
    rest.InTan[i]=type===2?delta:target[i]-delta/3;
   }
  }
  const next=before;
  if(B>E&&B<end)next.push(rest);
  next.push(makeKey(end,rest.Vector,type,prop));
  track.Keys=[...track.Keys.filter(k=>k.Frame<range[0]||k.Frame>end),...next].sort((a,b)=>a.Frame-b.Frame);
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
 const boxes=t.cues.map(({frame})=>{
  if(!Array.isArray(frame))return sample(frame);
  const samples=frame.map(sample);
  return Object.fromEntries(['centre','size'].map(k=>[k,samples[0][k].map((_,i)=>samples.reduce((n,box)=>n+box[k][i],0)/samples.length)]));
 });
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
function writeRibbon(model,index,fit,t,offset,node){
 const example=fit.recipe.native.RibbonEmitters[0];
 if(!node){
  node=createNode(model,'RibbonEmitter');node.Name=ribbonName;node.Parent=fit.parent;
  node.PivotPoint.set(example.PivotPoint);
  const material=structuredClone(fit.recipe.native.Materials[example.MaterialID]);
  material.Layers[0].TextureID=nativeTexture(model,WRAITH_TEXTURES[3]);
  node.MaterialID=model.Materials.push(material)-1;
  Object.assign(node,sweepRibbonStyle('spirit'),{HeightAbove:example.HeightAbove,HeightBelow:example.HeightBelow,EmissionRate:example.EmissionRate});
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
export function applyWraithStrike(model,{sequence,marks,name,fit,twitches,slow=false}){
 const source=model.Sequences[sequence];
 if(!source || !name?.trim())throw Error('Choose an attack and name its copy.');
 if(model.Sequences.some(s=>s.Name.toLowerCase()===name.trim().toLowerCase()))throw Error('Choose a unique name for the attack copy.');
 const base=source.Interval[0],{timing:t,speed}=fittedTiming(source.Interval,marks,{twitches,slow},animationSpeed(source));
 const shells=wraithShellIds(model),body=visibleBody(model,sequence,shells),ribbon=ownedRibbon(model);
 const solid=ids=>ids.filter(i=>model.Materials[model.Geosets[i].MaterialID]?.Layers.some(l=>l.FilterMode<=2)).join(',');
 const signature=solid(body);
 const shell=shells.find(id=>model.Sequences.some((s,j)=>
  keysInInterval(geosetAnimationOf(model,id).Alpha,s.Interval).some(k=>k.Vector[0]>0) && solid(visibleBody(model,j,shells))===signature));
 const index=createSequenceFromCurrent(model,sequence);setSequenceName(model,index,name.trim());
 if(speed!==animationSpeed(source))setAnimationActualSpeed(model,index,speed);
 const [start,end]=model.Sequences[index].Interval,offset=start-base;
 const shift=pairs=>pairs.map(([time,value])=>[time+offset,value]);
 const id=shell??addWraithShell(model,body,model.Geosets[shells[0]]?.MaterialID);
 const shellAnim=ensureGeosetAnimation(model,id);
 shellAnim.Alpha=trackInCopy(model,shellAnim.Alpha,index,shift(t.shell),1);
 hiddenReturn(model,index,t.E+offset,t.B+offset,end);
 writeClouds(model,index,t,body,fit.weaponOnly,offset,ribbon);
 writeRibbon(model,index,fit,t,offset,ribbon);
 switchBody(model,body,index,shift(t.body));
 canonicalizeSerializedNodeOrder(model,{preserveUnusedPivots:true});updateCounts(model);
 return {sequence:index,shell:id};
}
