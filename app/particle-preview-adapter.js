import { Matrix4, Quaternion, Vector3, Vector2, Raycaster, Triangle } from 'three';
import { ModelRenderer } from 'war3-model';
import { particleSweepPath } from '../src/particle-sweep.js';
import { samplePreviewMatrices } from './preview-pose.js';
import { screenPlaneTranslation } from './viewport-math.js';
import { teamColorPixels } from './viewport-quality.js';
import { sampleTrack, skinGeoset, sampleGeosetAnimation } from '../src/animation.js';
import {particleVertexSelection} from '../src/particle-selection.js';
import { pickParticleSamples } from '../src/particle-handles.js';
import { EFFECT_FAMILIES } from '../src/particle-recipes.js';
import { resetPreviewEffects } from './warcraft-preview-adapter.js';


const compatibleParticleRuntimes=new WeakSet();
/** Source audit: pinned 4.0.1 ignores ModelSpace and UV repeat, and divides atlas rows by Rows.
 * Model-space local integration and exclusive-end interval semantics are cross-checked
 * against mdx-m3-viewer/particle2.ts and shaders/particles.vert.ts. Game validation is separate.
 */
export function particleAtlasFrame(range,progress,columns,rows){
 const [first=0,end=0,repeat=1]=range||[],count=end-first;
 const offset=count>0?((Math.floor(count*repeat*(Number.isFinite(progress)?progress:0))%count)+count)%count:0;
 return Math.min(Math.max(0,columns*rows-1),first+offset);
}
/** Sequence ground speed is model units per second, along Warcraft's +X front. */
export function particleTravelDistance(model,sequenceIndex,elapsed){
 const speed=Number(model.Sequences?.[sequenceIndex]?.MoveSpeed);
 return Number.isFinite(speed)&&speed>0&&Number.isFinite(elapsed)&&elapsed>0?speed*elapsed/1000:0;
}
export function installParticleNativeCompatibility(native,{getTravelDistance=delta=>particleTravelDistance(native.model,native.getSequence(),delta)}={}){
 if(compatibleParticleRuntimes.has(native))return;compatibleParticleRuntimes.add(native);
 const ribbons=native.ribbonsController;
 const update=ribbons.updateEmitter;
  ribbons.updateEmitter=function(emitter,delta){
   update.call(this,emitter,delta);
   if(!emitter.props.Gravity||delta<=0)return;
   const now=Date.now();
   for(let i=0;i<emitter.creationTimes.length;i++){
    const age=Math.max(0,(now-emitter.creationTimes[i])/1000),previous=Math.max(0,age-delta/1000);
    const drop=.5*emitter.props.Gravity*(age*age-previous*previous);
    emitter.vertices[i*6+2]-=drop;emitter.vertices[i*6+5]-=drop;
   }
  };
 const particles=native.particlesController,create=particles.createParticle,buffers=particles.updateParticleBuffers,updateParticle=particles.updateParticle;
 // Keep the unit centered while emitted world-space particles retain their
 // position behind it. Model-space particles still follow their emitter.
 particles.updateParticle=function(particle,delta){
   const result=updateParticle.call(this,particle,delta);
   if(particle.lifeSpan>0&&!(particle.emitter.props.Flags&524288))particle.pos[0]-=getTravelDistance(delta);
   return result;
 };
 const identity=new Matrix4().elements,point=new Vector3(),velocity=new Vector3(),origin=new Vector3(),matrix=new Matrix4(),positionValues=new Float32Array(3),velocityValues=new Float32Array(3);
 particles.createParticle=function(emitter,transform){
   const props=emitter.props,spawnMatrix=props.Flags&524288?identity:transform;
   const {Width,Length}=props;
   if(Width===Length)return create.call(this,emitter,spawnMatrix);
   const hasWidth=Object.hasOwn(props,'Width'),hasLength=Object.hasOwn(props,'Length');
   // The renderer samples Width on X and Length on Y. Warcraft PRE2 uses Length on X and Width on Y.
   props.Width=Length;
   props.Length=Width;
   try{return create.call(this,emitter,spawnMatrix);}
   finally{
     if(hasWidth)props.Width=Width;else delete props.Width;
     if(hasLength)props.Length=Length;else delete props.Length;
   }
 };
 particles.updateParticleBuffers=function(particle,index,emitter){
   if(!(emitter.props.Flags&524288))return buffers.call(this,particle,index,emitter);
   const position=particle.pos,speed=particle.speed;matrix.fromArray(native.rendererData.nodes[emitter.props.ObjectId].matrix);
   point.fromArray(position).applyMatrix4(matrix);origin.set(0,0,0).applyMatrix4(matrix);velocity.fromArray(speed).applyMatrix4(matrix).sub(origin);
   positionValues.set(point.toArray());velocityValues.set(velocity.toArray());particle.pos=positionValues;particle.speed=velocityValues;
   try{return buffers.call(this,particle,index,emitter);}finally{particle.pos=position;particle.speed=speed;}
 };
 particles.updateParticleTexCoordsByType=function(index,emitter,early,progress,type){
   const props=emitter.props,columns=props.Columns,rows=props.Rows,range=type===2?(early?props.TailUVAnim:props.TailDecayUVAnim):(early?props.LifeSpanUVAnim:props.DecayUVAnim);
   const target=type===2?emitter.tailTexCoords:emitter.headTexCoords;if(!target||!(columns>0&&rows>0))return;
   const cell=particleAtlasFrame(range,progress,columns,rows),x=cell%columns,y=Math.floor(cell/columns);
   target.set([x/columns,y/rows,x/columns,(y+1)/rows,(x+1)/columns,y/rows,(x+1)/columns,(y+1)/rows],index*8);
 };
 // Native PE2 ReplaceableId overrides its texture reference, and is independent of other emitters sharing that picture.
 const layer=particles.setLayerProps;
 particles.setLayerProps=function(emitter){
  const id=emitter.props.TextureID,replacement=emitter.props.ReplaceableId,original=this.rendererData.model.Textures[id];
  if(replacement===1||replacement===2)this.rendererData.model.Textures[id]={Image:'',ReplaceableId:replacement,Flags:original?.Flags||0};
  try{return layer.call(this,emitter);}finally{if(replacement===1||replacement===2)this.rendererData.model.Textures[id]=original;}
 };
 const uv=ribbons.updateEmitterTexCoords,resizeRibbon=ribbons.resizeEmitterBuffers,renderRibbons=ribbons.render;
 // KRVS defaults to one when absent or when this clip has no keys:
 // mdx-m3-viewer sd.ts defVals.KRVS / SdSequence. Pinned 4.0.1 passes 0.
 // Evaluate that runtime default without changing authored visibility data.
 const updateRibbon=ribbons.updateEmitter;
 ribbons.updateEmitter=function(emitter,delta){
  const props=emitter.props,value=props.Visibility;if(typeof value==='number')return updateRibbon.call(this,emitter,delta);
  const owned=Object.hasOwn(props,'Visibility'),globalTime=native.rendererData.globalSequencesFrames[value?.GlobalSeqId]??native.getFrame();
  const sampled=sampleTrack(value,native.getFrame(),{interval:native.model.Sequences[native.getSequence()]?.Interval,globalSequences:native.model.GlobalSequences,globalTime,fallback:1});
  props.Visibility=Number(sampled?.[0]??sampled);
  try{return updateRibbon.call(this,emitter,delta);}finally{if(owned)props.Visibility=value;else delete props.Visibility;}
 };
 // Upstream caps ribbon allocation at its initial rate/lifetime estimate. Authoring can exceed it.
 ribbons.resizeEmitterBuffers=function(emitter,size){emitter.baseCapacity=Math.max(emitter.baseCapacity,size);return resizeRibbon.call(this,emitter,size);};
 ribbons.render=function(...args){
  const saved=[];for(const emitter of this.emitters)if(emitter.props.Color?.Keys){const track=emitter.props.Color;saved.push([emitter.props,track]);emitter.props.Color=sampleTrack(track,native.getFrame(),{interval:native.model.Sequences[native.getSequence()]?.Interval,globalSequences:native.model.GlobalSequences,globalTime:native.rendererData.globalSequencesFrames[track.GlobalSeqId]??native.getFrame(),fallback:[1,1,1]});}
  try{return renderRibbons.apply(this,args);}finally{for(const [props,color]of saved)props.Color=color;}
 };
 ribbons.updateEmitterTexCoords=function(emitter,now){
   uv.call(this,emitter,now);const rows=emitter.props.Rows,columns=emitter.props.Columns;if(!(rows>0&&columns>0))return;
   const cell=this.interp.animVectorVal(emitter.props.TextureSlot,0),y=Math.floor(cell/columns)/rows;
   for(let i=0;i<emitter.creationTimes.length;i++){emitter.texCoords[i*4+1]=y;emitter.texCoords[i*4+3]=y+1/rows;}
 };
}

/** All Particle Editor private access is pinned to war3-model 4.0.1 here. */
export function updateParticlePreview(native, source) {
  if (!native || !source) return;
  for (const family of ['ParticleEmitters2','RibbonEmitters','Helpers',...(source.eventPlacement?['EventObjects']:[])]) {
    for (const node of source[family] || []) {
      const target=native.model[family]?.find(item=>item.ObjectId===node.ObjectId);
      if (!target) continue;
      for (const key of Object.keys(target)) if (!Object.hasOwn(node,key)) delete target[key];
      Object.assign(target,structuredClone(node));
      if(native.model.__particleDemoParents?.[node.ObjectId]!=null)target.Parent=native.model.__particleDemoParents[node.ObjectId];
    }
  }
  sweepCache.delete(native);
}
const sweepCache=new WeakMap();
/** Animation keys changed in place: the selected emitter's sweep path is drawn again. */
export function forgetParticleSweep(native){sweepCache.delete(native);}
export function particleStageSnapshot(native,camera,width,height,selectedId,all=false,options={}) {
  const project=value=>{const world=new Vector3().fromArray(value),depth=camera.isPerspectiveCamera?-world.clone().applyMatrix4(camera.matrixWorldInverse).z:1,p=world.project(camera);return [(p.x+1)*width/2,(1-p.y)*height/2,p.z,1/depth];};
  const samples=[];let count=0;
  for(const wrapper of native.particlesController?.emitters||[]) {
    count+=wrapper.particles.length;
    if(!all&&wrapper.props.ObjectId!==selectedId)continue;
    const n=all?wrapper.particles.length:Math.min(wrapper.particles.length,24);
    for(let i=0;i<n;i++)for(const [flag,vertices,uv]of [[1,wrapper.headVertices,wrapper.headTexCoords],[2,wrapper.tailVertices,wrapper.tailTexCoords]]) {
      if(!vertices||!(wrapper.type&flag))continue;
      const points=[0,1,2,3].map(k=>project(vertices.subarray(i*12+k*3,i*12+k*3+3)));
      if(points.some(p=>!p.every(Number.isFinite)||p[2]<-1||p[2]>1))continue;
      samples.push({owner:wrapper.props.ObjectId,textureId:[1,2].includes(wrapper.props.ReplaceableId)?'replacement:'+wrapper.props.ReplaceableId:wrapper.props.TextureID,filterMode:wrapper.props.FilterMode,kind:flag===1?'sprite':'streak',points,age:1-wrapper.particles[i].lifeSpan/Math.max(.00001,wrapper.props.LifeSpan),uv:Array.from(uv?.subarray(i*8,i*8+8)||[]),color:Array.from(wrapper.colors?.subarray(i*16,i*16+3)||[1,1,1]),opacity:wrapper.colors?.[i*16+3]??1});
    }
  }
  for(const wrapper of native.ribbonsController?.emitters||[]){
    if(!all&&wrapper.props.ObjectId!==selectedId)continue;
    const material=native.model.Materials[wrapper.props.MaterialID],at=(value,fallback)=>sampleTrack(value,native.getFrame(),{interval:native.model.Sequences[native.getSequence()]?.Interval,globalSequences:native.model.GlobalSequences,globalTime:native.rendererData.globalSequencesFrames[value?.GlobalSeqId]??native.getFrame(),fallback});
    for(const layer of material?.Layers||[]){const textureId=Number(at(layer.TextureID,0)),color=Array.from(at(wrapper.props.Color,[1,1,1])),opacity=Number(at(wrapper.props.Alpha,1))*Number(at(layer.Alpha,1)),n=all?wrapper.creationTimes.length:Math.min(wrapper.creationTimes.length,25);
      for(let i=1;i<n;i++){const offsets=[(i-1)*6,(i-1)*6+3,i*6,i*6+3],points=offsets.map(offset=>project(wrapper.vertices.subarray(offset,offset+3)));if(points.some(p=>!p.every(Number.isFinite)||p[2]<-1||p[2]>1))continue;
        samples.push({owner:wrapper.props.ObjectId,textureId,filterMode:[4,4,0,1,1,2,3][layer.FilterMode]??0,opaque:layer.FilterMode===0,kind:'ribbon',points,uv:Array.from(wrapper.texCoords.subarray((i-1)*4,(i+1)*4)),color,opacity});
      }
    }
  }
  const node=native.model.ParticleEmitters2.find(p=>p.ObjectId===selectedId);let guide=null;
  if(node) {
    const transform=new Matrix4().fromArray(native.rendererData.nodes[node.ObjectId]?.matrix||new Matrix4().elements),pivot=new Vector3().fromArray(node.PivotPoint||[0,0,0]);
    const point=offset=>project(pivot.clone().add(new Vector3(...offset)).applyMatrix4(transform).toArray());
    const value=field=>native.particlesController.interp.animVectorVal(node[field],0);
    const w=value('Width'),l=value('Length'),latitude=value('Latitude');
    // Drawn where particles start: Length along local X, Width along local Y (see createParticle above).
    // Same local launch distribution as particles.ts: rotate +Z around Y then Z;
    // LineEmitter removes its local X component. No tangent/cone approximation.
    const direction=angle=>{const a=angle*Math.PI/180;return point(node.Flags&131072?[0,60*Math.sin(a),60*Math.cos(a)]:[60*Math.sin(a),0,60*Math.cos(a)]);};
    const low=Math.min(0,latitude),high=Math.max(180,latitude);
    const spreadArc=Array.from({length:181},(_,i)=>{const angle=low+(high-low)*i/180;return {angle,point:direction(angle)};});
    guide={origin:point([0,0,0]),area:[point([-l,-w,0]),point([l,-w,0]),point([l,w,0]),point([-l,w,0])],widthHandle:point([0,w,0]),widthUnit:point([0,w+1,0]),lengthHandle:point([l,0,0]),lengthUnit:point([l+1,0,0]),aim:point([0,0,60]),spread:direction(latitude),spreadArc};
  }

  const ribbon=native.model.RibbonEmitters.find(p=>p.ObjectId===selectedId);
  if(ribbon){
    const transform=new Matrix4().fromArray(native.rendererData.nodes[ribbon.ObjectId]?.matrix||new Matrix4().elements);
    const point=offset=>project(new Vector3().fromArray(ribbon.PivotPoint||[0,0,0]).add(new Vector3(...offset)).applyMatrix4(transform).toArray());
    const at=field=>native.ribbonsController.interp.animVectorVal(ribbon[field],0),above=at('HeightAbove'),below=at('HeightBelow');
    guide={origin:point([0,0,0]),upper:point([0,above,0]),upperUnit:point([0,above+1,0]),lower:point([0,-below,0]),lowerUnit:point([0,-below-1,0])};
  }
  // Rotate handles: the selected emitter's world pivot and its parent's world turn,
  // so a world-axis turn can be written into the emitter's own Rotation.
  const worldTurn=id=>{const matrix=id==null?null:native.rendererData.nodes[id]?.matrix,turn=new Quaternion();if(matrix)new Matrix4().fromArray(matrix).decompose(new Vector3(),turn,new Vector3());return turn.toArray();};
  const turning=node||ribbon;
  const turn=turning&&{world:new Vector3().fromArray(turning.PivotPoint||[0,0,0]).applyMatrix4(new Matrix4().fromArray(native.rendererData.nodes[turning.ObjectId]?.matrix||new Matrix4().elements)).toArray(),parent:worldTurn(turning.Parent),
    globalTime:native.rendererData.globalSequencesFrames[turning.Rotation?.GlobalSeqId]??native.getFrame()};
  let sweep;
  if(options.sweepRange){
    const key=selectedId+':'+native.getSequence()+':'+options.sweepRange.join(':');let cached=sweepCache.get(native);
    if(cached?.key!==key){cached={key,path:particleSweepPath(native.model,selectedId,native.getSequence(),options.sweepRange,camera)};sweepCache.set(native,cached);}
    sweep=cached.path.map(p=>({...p,point:project(p.world)}));
    if(ribbon)for(const p of sweep.filter((_,i)=>i%8===0)){
      const matrix=samplePreviewMatrices(native.model,p.time,native.getSequence(),p.time,camera).get(selectedId),at=field=>sampleTrack(ribbon[field],p.time,{interval:native.model.Sequences[native.getSequence()].Interval,globalSequences:native.model.GlobalSequences,globalTime:p.time,fallback:0});
      p.edges=[-at('HeightBelow'),at('HeightAbove')].map(y=>project(new Vector3().fromArray(ribbon.PivotPoint).add(new Vector3(0,y,0)).applyMatrix4(matrix).toArray()));
    }
  }
  let anchor;
  const anchorNode=native.model.Nodes?.[options.anchorId];
  if(anchorNode){
    const shown=native.model.Nodes?.[selectedId]||anchorNode;
    const world=new Vector3().fromArray(shown.PivotPoint||[0,0,0]).applyMatrix4(new Matrix4().fromArray(native.rendererData.nodes[shown.ObjectId].matrix));
    const parentMatrix=anchorNode.Parent==null?new Matrix4():new Matrix4().fromArray(native.rendererData.nodes[anchorNode.Parent].matrix),inverse=parentMatrix.clone();
    if(Math.abs(inverse.determinant())>1e-10){inverse.invert();const local=world.clone().applyMatrix4(inverse);anchor={point:project(world.toArray()),dx:world.clone().add(screenPlaneTranslation(camera,world,width,height,1,0)).applyMatrix4(inverse).sub(local).toArray(),dy:world.clone().add(screenPlaneTranslation(camera,world,width,height,0,1)).applyMatrix4(inverse).sub(local).toArray()};}
  }
  // Other stage handles (Glow Up): bind-pose points carried by a node's current
  // transform; `radius` adds the on-screen size of a camera-facing square.
  // A mark with `turn` also reports its world position and its node's world turn.
  const marks={},turns={};
  for(const [key,mark] of Object.entries(options.marks||{})){
    const world=new Vector3().fromArray(mark.point),matrix=mark.node==null?null:native.rendererData.nodes[mark.node]?.matrix;
    if(matrix)world.applyMatrix4(new Matrix4().fromArray(matrix));
    if(mark.turn)turns[key]={world:world.toArray(),rotation:worldTurn(mark.node)};
    const point=project(world.toArray());
    if(mark.radius){const edge=project(world.clone().add(new Vector3().setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(mark.radius)).toArray());point.push(Math.hypot(edge[0]-point[0],edge[1]-point[1]));}
    marks[key]=point;
  }
  return {width,height,samples,guide,sweep,anchor,marks,turn,turns,camera:camera.clone(),liveParticles:count,frame:native.getFrame()};

}
const particlePictures=new WeakMap();
export function rememberParticlePicture(native,id,texture,flags=0,compressedPixels) {
  const source=compressedPixels||texture.image;
  if(!source?.width||!source?.height)return;
  let data=source.data;
  if(!data){const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;const context=canvas.getContext('2d');context.drawImage(source,0,0);data=context.getImageData(0,0,canvas.width,canvas.height).data;}
  let pictures=particlePictures.get(native);if(!pictures)particlePictures.set(native,pictures=new Map());
  pictures.set(id,{width:source.width,height:source.height,data:new Uint8Array(data),flags});
}
export function pickPreviewParticles(native,camera,width,height,x,y,selectedId,hiddenGeosets) {
  const pictures=new Map(particlePictures.get(native)||[]);
  const replacements=[...native.model.Textures.map((texture,id)=>[texture,id]),...native.model.ParticleEmitters2.filter(p=>[1,2].includes(p.ReplaceableId)).map(p=>[{ReplaceableId:p.ReplaceableId},'replacement:'+p.ReplaceableId])];
  replacements.forEach(([texture,id])=>{
    if(texture.ReplaceableId!==1&&texture.ReplaceableId!==2)return;
    const size=32,data=teamColorPixels(texture.ReplaceableId,native.rendererData.teamColor||[1,0,0],size);
    pictures.set(id,{width:size,height:size,data,flags:0});
  });
  const depth=particleOpaqueDepth(native,camera,width,height,x,y,hiddenGeosets,pictures);
  return pickParticleSamples(particleStageSnapshot(native,camera,width,height,selectedId,true).samples,x,y,pictures,depth);
}
export function seededParticleRandom(seed=0x4d444c58) {
  let state=seed>>>0;
  return {next(){state=(state+0x6d2b79f5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;},get state(){return state;},set state(value){state=value>>>0;}};
}
/** Scope deterministic randomness to synchronous native simulation, never application UI. */
export function withParticleRandom(random,operation) {
  const prior=Math.random;Math.random=()=>random.next();
  try{return operation();}finally{Math.random=prior;}
}
export function particleEventTimes(model,interval) {
  const times=new Set(interval);
  const walk=value=>{
    if(!value||typeof value!=='object'||ArrayBuffer.isView(value))return;
    if(value.Keys && (value.GlobalSeqId==null||value.GlobalSeqId===-1))for(const key of value.Keys)if(key.Frame>=interval[0]&&key.Frame<=interval[1])times.add(key.Frame);
    for(const child of Object.values(value))walk(child);
  };
  for(const family of ['ParticleEmitters2','RibbonEmitters','Helpers','Bones'])for(const node of model[family]||[])walk(node);
  return [...times].sort((a,b)=>a-b);
}
export function replayParticlePreview(native,frame,sequence,seed=0x4d444c58) {
  const model=native.model,[start,end]=model.Sequences[sequence].Interval,target=Math.min(end,Math.max(start,frame)),random=seededParticleRandom(seed);
  resetPreviewEffects(native);native.setSequence(sequence);native.setFrame(start);
  const events=particleEventTimes(model,[start,target]);
  const update=(step,time)=>{
    const clocks=native.rendererData.globalSequencesFrames;
    for(let i=0;i<model.GlobalSequences.length;i++)if(model.GlobalSequences[i]>0)clocks[i]=(time%model.GlobalSequences[i])-step;
    withParticleRandom(random,()=>native.update(step));
  };
  update(0,start);
  let time=start;
  for(const event of events)while(time<event-1e-7){const step=Math.min(10,event-time);time+=step;update(step,time);}
  native.setFrame(target);
  return random;
}

/** Pinned native CPU simulation. It uses the same controller as the GL preview. */
export function particleTimelineAt(timeline,time) {
  let segment=timeline[0];
  for(const next of timeline){if(next.at>time+1e-8)break;segment=next;}
  const elapsed=Math.max(0,time-segment.at);
  const rawFrame=segment.frame+elapsed*segment.poseRate,span=segment.loop?segment.loop[1]-segment.loop[0]:0,cycles=span>0?Math.floor((rawFrame-segment.loop[0]+1e-8)/span):0;
  return {frame:span>0?segment.loop[0]+phaseOf(rawFrame-segment.loop[0],span):rawFrame,global:segment.global+elapsed*segment.poseRate,fx:segment.fx+elapsed*segment.fxRate,poseRate:segment.poseRate,fxRate:segment.fxRate,cycle:(segment.cycle||0)+cycles,loop:segment.loop};
}
function simulationTracks(model) {
  const result=[],seen=new Set();
  const walk=value=>{
    if(!value||typeof value!=='object'||ArrayBuffer.isView(value)||seen.has(value))return;seen.add(value);
    if(value.Keys)result.push(value);
    for(const child of Object.values(value))walk(child);
  };
  for(const family of ['ParticleEmitters2','RibbonEmitters','Helpers','Bones'])for(const node of model[family]||[])walk(node);
  return result;
}
const phaseOf=(time,period)=>((time%period)+period)%period;
function nativeEffectState(native) {
  return {
    particles:(native.particlesController?.emitters||[]).map(e=>({id:e.props.ObjectId,emission:e.emission,squirtFrame:e.squirtFrame,particles:e.particles.map(p=>{const {emitter,...data}=p;return structuredClone(data);})})),
    ribbons:(native.ribbonsController?.emitters||[]).map(e=>({id:e.props.ObjectId,emission:e.emission,creationTimes:e.creationTimes.slice(),vertices:e.vertices?.slice(0,e.creationTimes.length*6)})),
  };
}
function restoreNativeEffectState(native,state) {
  for(const item of state.particles){
    const e=native.particlesController.emitters.find(e=>e.props.ObjectId===item.id);if(!e)continue;
    e.emission=item.emission;e.squirtFrame=item.squirtFrame;e.particles=item.particles.map(p=>({...structuredClone(p),emitter:e}));
    native.particlesController.resizeEmitterBuffers(e,e.particles.length);
  }
  for(const item of state.ribbons){
    const e=native.ribbonsController.emitters.find(e=>e.props.ObjectId===item.id);if(!e)continue;
    native.ribbonsController.resizeEmitterBuffers(e,Math.max(1,item.creationTimes.length));
    e.emission=item.emission;e.creationTimes=item.creationTimes.slice();if(item.vertices)e.vertices.set(item.vertices);
  }
}
/** Emitters and their parent chain only: a timeline replay never needs meshes or materials. */
function emitterSimulationModel(model) {
  const particles=model.ParticleEmitters2||[],ribbons=model.RibbonEmitters||[],nodes=[];
  for(const emitter of [...particles,...ribbons]){
    let node=model.Nodes[emitter.ObjectId];
    while(node&&!nodes[node.ObjectId]){nodes[node.ObjectId]=node;node=model.Nodes[node.Parent];}
  }
  return structuredClone({Nodes:nodes,ParticleEmitters2:particles,RibbonEmitters:ribbons,Sequences:model.Sequences,GlobalSequences:model.GlobalSequences||[],Geosets:[],GeosetAnims:[],Materials:[],Textures:[]});
}
function emitterChainTracks(model) {
  const result=[],seen=new Set();
  const walk=value=>{
    if(!value||typeof value!=='object'||ArrayBuffer.isView(value)||seen.has(value))return;seen.add(value);
    if(value.Keys)result.push(value);
    for(const child of Object.values(value))walk(child);
  };
  for(const node of [...model.Nodes,...model.ParticleEmitters2,...model.RibbonEmitters])walk(node);
  return result;
}
export class ParticlePreviewBudgetError extends Error {constructor(limit){super('Preview paused at the '+limit.toLocaleString('en-US')+' live-particle budget. Authored values are unchanged.');this.name='ParticlePreviewBudgetError';this.limit=limit;}}
export class NativeParticleSimulation {
  // emittersOnly + seekable: the main preview's timeline replay (emitter chain only, and
  // checkpoints kept across the clip so dragging back is quick). EMTR uses neither.
  constructor(model,sequence=0,{seed=0x4d444c58,timeline,maxLive=12000,emittersOnly=false,seekable=false}={}) {
    this.maxLive=maxLive;this.native=new ModelRenderer(emittersOnly?emitterSimulationModel(model):structuredClone(model));this.poseToFxRate=1;
    installParticleNativeCompatibility(this.native,{getTravelDistance:delta=>particleTravelDistance(this.native.model,this.sequence,delta*this.poseToFxRate)});this.sequence=sequence;this.native.setSequence(sequence);
    const start=model.Sequences[sequence].Interval[0];
    this.timeline=structuredClone(timeline||[{at:0,frame:start,global:start,fx:0,poseRate:1,fxRate:1}]);
    this.time=0;this.random=seededParticleRandom(seed);this.seed=seed;this.tracks=emittersOnly?emitterChainTracks(this.native.model):simulationTracks(this.native.model);this.burstStamps=new Map();this.checkpoints=[];
    for(const controller of [this.native.particlesController,this.native.ribbonsController])for(const emitter of controller.emitters)emitter.baseCapacity=Math.min(emitter.baseCapacity,256);
    this.step(0,0,true);
    if(seekable){
      const duration=model.Sequences[sequence].Interval[1]-start;
      this.checkpointInterval=Math.max(250,Math.ceil(duration/320)*10);
      this.clipCheckpoints=new Map([[0,this.snapshot()]]);
    }
  }
  setCamera(position,quaternion){this.native.setCamera(position,quaternion);}
  nextEvent(target) {
    let next=Math.min(target,(Math.floor((this.time+1e-7)/10)+1)*10);
    const current=particleTimelineAt(this.timeline,this.time),model=this.native.model;
    for(const segment of this.timeline)if(segment.at>this.time+1e-7)next=Math.min(next,segment.at);
    if(current.poseRate>0&&current.loop)next=Math.min(next,this.time+(current.loop[1]-current.frame)/current.poseRate);
    if(current.poseRate>0)for(const track of this.tracks) {
      const period=model.GlobalSequences?.[track.GlobalSeqId];
      if(period>0) {
        const phase=phaseOf(current.global,period),wrap=(period-phase)/current.poseRate;
        if(wrap>1e-7)next=Math.min(next,this.time+wrap);
        for(const key of track.Keys){let distance=key.Frame-phase;if(distance<=1e-7)distance+=period;if(distance>1e-7)next=Math.min(next,this.time+distance/current.poseRate);}
      }else for(const key of track.Keys){
        if(current.loop&&(key.Frame<current.loop[0]||key.Frame>current.loop[1]))continue;
        let delta=key.Frame-current.frame;if(current.loop&&delta<=1e-7)delta+=current.loop[1]-current.loop[0];
        const distance=delta/current.poseRate;
        if(distance>1e-7)next=Math.min(next,this.time+distance);
      }
    }
    return next;
  }
  step(from,to,events=true,{poseOnly=false}={}) {
    const native=this.native,model=native.model,old=particleTimelineAt(this.timeline,from),current=particleTimelineAt(this.timeline,to);
    const delta=poseOnly?0:Math.max(0,current.fx-old.fx),epsilon=to>from?Math.min(1e-4,(to-from)/2):0;
    const sample=particleTimelineAt(this.timeline,to-epsilon),saved=[];
    // EMTR can run animation and FX at separate speeds; travel follows the pose.
    this.poseToFxRate=sample.fxRate>0?sample.poseRate/sample.fxRate:0;
    const prepare=(frame,global,step)=>{
      native.rendererData.animation=this.sequence;native.rendererData.animationInfo=model.Sequences[this.sequence];
      native.rendererData.frame=frame-step;
      for(let i=0;i<model.GlobalSequences.length;i++)if(model.GlobalSequences[i]>0)native.rendererData.globalSequencesFrames[i]=phaseOf(global,model.GlobalSequences[i])-step;
    };
    const at=(value,fallback,phase)=>sampleTrack(value,phase.frame,{interval:model.Sequences[this.sequence].Interval,globalSequences:model.GlobalSequences,globalTime:phase.global,fallback});
    const run=(step,phase,allowBirths,exactEvents,sampling=phase)=>{
      prepare(phase.frame,phase.global,step);
      for(const [controller,ribbon]of [[native.particlesController,false],[native.ribbonsController,true]])for(const emitter of controller?.emitters||[]){
        const props=emitter.props,visibility=props.Visibility,rate=props.EmissionRate;
        saved.push([props,visibility,rate]);
        const sampledVisibility=at(visibility,1,sampling);
        props.Visibility=allowBirths?Number(sampledVisibility?.[0]??sampledVisibility):0;
        if(!ribbon&&props.Squirt&&rate?.Keys){
          // Native's "left key changed" heuristic can fire a future first key.
          // Visit actual authored events exactly, including repeated global phases.
          const period=model.GlobalSequences[rate.GlobalSeqId],value=period>0?phaseOf(phase.global,period):phase.frame;
          props.EmissionRate=0;
          if(exactEvents)for(const key of rate.Keys)if(Math.abs(key.Frame-value)<1e-5||(period>0&&phase.global>0&&Math.abs(value)<1e-5&&Math.abs(key.Frame-period)<1e-5)){
            const stamp=period>0?Math.floor((phase.global+1e-6)/period)-(key.Frame===period?1:0):this.sequence+':'+(phase.cycle||0);
            const identity=props.ObjectId+':'+key.Frame;
            if(this.burstStamps.get(identity)!==stamp){
              this.burstStamps.set(identity,stamp);
              if(allowBirths&&props.Visibility>0&&key.Vector[0]>0)emitter.emission+=key.Vector[0]*1000;
            }
          }
        }else if(!ribbon&&rate?.Keys){const value=at(rate,0,sampling);props.EmissionRate=Number(value?.[0]??value);}
      }
      const priorNow=Date.now;Date.now=()=>current.fx;
      try{
        let projected=0;
        for(const e of native.particlesController.emitters)projected+=e.particles.length+(e.props.Visibility>0?Math.max(0,Math.floor((e.emission+Number(e.props.EmissionRate||0)*step)/1000)):0);
        for(const e of native.ribbonsController.emitters)projected+=e.creationTimes.length+(e.props.Visibility>0?1:0);
        if(!Number.isFinite(projected)||projected>this.maxLive)throw new ParticlePreviewBudgetError(this.maxLive);
        withParticleRandom(this.random,()=>native.update(step));
      }
      finally{Date.now=priorNow;for(const [props,visibility,rate]of saved.splice(0)){props.Visibility=visibility;props.EmissionRate=rate;}}
    };
    // Integrate the interval using its left-hand visibility/rate at an event,
    // then fire exact event keys without aging their newly born particles.
    const wrapped=current.loop&&current.cycle>sample.cycle,priorEnd=wrapped?{...current,frame:current.loop[1],cycle:current.cycle-1}:current;
    if(to>from&&!poseOnly)run(delta,priorEnd,current.fxRate>0,false,sample);
    if(wrapped&&!poseOnly)run(0,priorEnd,current.fxRate>0,events);
    run(0,current,!poseOnly&&current.fxRate>0,events&&!poseOnly);
    this.time=to;
  }
  advance(target,{budgetMs=Infinity,now=()=>performance.now()}={}) {
    if(this.clipCheckpoints)return this.seek(target,{budgetMs,now});
    if(target<this.time-1e-7)throw Error('Backward particle time requires restoring a checkpoint.');
    const began=now();
    if(this.partialBase&&target>this.time+1e-7){const base=this.partialBase;this.partialBase=null;this.restore(base);}
    while(this.time<target-1e-7){
      const boundary=this.nextEvent(Infinity),next=Math.min(target,boundary);
      if(next<boundary-1e-7)this.partialBase=this.snapshot();
      this.step(this.time,next,true);
      if(this.time-this.lastCheckpoint>=500||this.lastCheckpoint===undefined){
        this.lastCheckpoint=this.time;this.checkpoints.push(this.snapshot());if(this.checkpoints.length>12)this.checkpoints.shift();
      }
      if(now()-began>=budgetMs)return {complete:this.time>=target-1e-7,time:this.time};
    }
    return {complete:true,time:this.time};
  }
  seek(target,{budgetMs=Infinity,now=()=>performance.now()}={}) {
    const began=now(),interval=this.checkpointInterval;
    // Start from the latest saved point at or before the target when going back or far ahead.
    for(let time=Math.floor(target/interval)*interval;time>=0;time-=interval){
      const checkpoint=this.clipCheckpoints.get(time);
      if(!checkpoint)continue;
      if(this.time>target+1e-7||time>this.time)this.restore(checkpoint);
      break;
    }
    if(this.partialBase&&target>this.time+1e-7){const base=this.partialBase;this.partialBase=null;this.restore(base);}
    while(this.time<target-1e-7){
      const boundary=this.nextEvent(Infinity),next=Math.min(target,boundary);
      if(next<boundary-1e-7)this.partialBase=this.snapshot();
      this.step(this.time,next,true);
      if(next%interval===0&&!this.clipCheckpoints.has(next))this.clipCheckpoints.set(next,this.snapshot());
      if(now()-began>=budgetMs)return {complete:this.time>=target-1e-7,time:this.time};
    }
    return {complete:true,time:this.time};
  }
  snapshot(){return {time:this.time,random:this.random.state,burstStamps:[...this.burstStamps],phase:particleTimelineAt(this.timeline,this.time),...nativeEffectState(this.native)};}
  restore(snapshot){
    this.partialBase=null;
    restoreNativeEffectState(this.native,snapshot);this.random.state=snapshot.random;this.burstStamps=new Map(snapshot.burstStamps);this.time=snapshot.time;
    this.step(this.time,this.time,false,{poseOnly:true});
  }
  refresh(){this.step(this.time,this.time,false,{poseOnly:true});}
}

function copyParticleSimulationToPreview(simulation,native,phase,hiddenIds) {
  const source=simulation.native,particles=native.particlesController,ribbons=native.ribbonsController;
  // Evaluate model pose/materials at the displayed time without triggering FX twice.
  const savedParticleUpdate=particles.update,savedRibbonUpdate=ribbons.update;
  particles.update=()=>{};ribbons.update=()=>{};
  native.rendererData.animation=simulation.sequence;native.rendererData.animationInfo=native.model.Sequences[simulation.sequence];native.rendererData.frame=phase.frame;
  for(let i=0;i<native.model.GlobalSequences.length;i++)if(native.model.GlobalSequences[i]>0)native.rendererData.globalSequencesFrames[i]=phaseOf(phase.global,native.model.GlobalSequences[i]);
  try{native.update(0);}finally{particles.update=savedParticleUpdate;ribbons.update=savedRibbonUpdate;}
  for(const from of source.particlesController.emitters){
    if(hiddenIds?.has(from.props.ObjectId))continue;
    const to=particles.emitters.find(e=>e.props.ObjectId===from.props.ObjectId);if(!to)continue;
    // Reserve modest buffers; actual particle count and exported data are never capped here.
    to.baseCapacity=Math.min(to.baseCapacity,256);
    if(to.type!==from.type){
      to.type=from.type;to.capacity=0;
      if(particles.gl)for(const [flag,names]of [[1,['headVertexBuffer','headTexCoordBuffer']],[2,['tailVertexBuffer','tailTexCoordBuffer']]])
        if(to.type&flag)for(const name of names)to[name]||=particles.gl.createBuffer();
    }
    particles.resizeEmitterBuffers(to,Math.max(1,from.particles.length));
    to.emission=from.emission;to.squirtFrame=from.squirtFrame;
    to.particles=from.particles.map(p=>({...p,emitter:to,pos:p.pos.slice(),speed:p.speed.slice()}));
    for(const [field,stride]of [['headVertices',12],['tailVertices',12],['headTexCoords',8],['tailTexCoords',8],['colors',16]])
      if(from[field]&&to[field])to[field].set(from[field].subarray(0,from.particles.length*stride));
  }
  for(const from of source.ribbonsController.emitters){
    if(hiddenIds?.has(from.props.ObjectId))continue;
    const to=ribbons.emitters.find(e=>e.props.ObjectId===from.props.ObjectId);if(!to)continue;
    to.baseCapacity=Math.min(to.baseCapacity,256);ribbons.resizeEmitterBuffers(to,Math.max(1,from.creationTimes.length));
    to.emission=from.emission;to.creationTimes=from.creationTimes.slice();
    if(from.vertices)to.vertices.set(from.vertices.subarray(0,from.creationTimes.length*6));
    if(from.texCoords)to.texCoords.set(from.texCoords.subarray(0,from.creationTimes.length*4));
  }
}
/**
 * Timeline scrubbing in the main preview: EMTR's replay, run up to the paused frame
 * and copied into the live renderer. Playback carries on from the copied effects.
 * Until a replay finishes, the previous picture stays (no blank flash while dragging).
 */
export function createEmitterScrub(native) {
  let sequence=-1,target=0,pending=false,simulation=null,failed=false;
  const model=native.model;
  return {
    get active(){return pending||!!simulation;},
    get busy(){return pending;},
    seek(index,frame){
      if(index!==sequence){simulation=null;failed=false;}
      const start=model.Sequences[index].Interval[0];
      sequence=index;target=Math.max(0,frame-start);pending=!failed;
    },
    clear(){pending=false;simulation=null;sequence=-1;failed=false;},
    /** Returns true once the effects at the target frame are shown. */
    show({cameraPosition,cameraQuaternion,hiddenIds,budgetMs=5}={}){
      if(failed)return true;
      try{
        simulation||=new NativeParticleSimulation(model,sequence,{emittersOnly:true,seekable:true});
        if(cameraPosition&&cameraQuaternion)simulation.setCamera(cameraPosition,cameraQuaternion);
        pending=!simulation.advance(target,{budgetMs}).complete;
      }catch(error){
        if(!(error instanceof ParticlePreviewBudgetError))console.warn('Emitter scrub replay failed',error);
        failed=true;pending=false;simulation=null;resetPreviewEffects(native);return true;
      }
      if(pending)return false;
      simulation.refresh();
      // Ribbons age against the wall clock: synchronize before copying the replayed state.
      native.ribbonsController?.update(0);
      const phase=particleTimelineAt(simulation.timeline,target);
      copyParticleSimulationToPreview(simulation,native,phase,hiddenIds);
      // The replay fired exact bursts itself; mark the native left key as already fired.
      for(const emitter of native.particlesController?.emitters||[])
        if(emitter.props.Squirt&&emitter.props.EmissionRate?.Keys)
          emitter.squirtFrame=native.particlesController.interp.findKeyframes(emitter.props.EmissionRate)?.left?.Frame??-1;
      const offset=Date.now()-phase.fx;
      for(const emitter of native.ribbonsController?.emitters||[])
        for(let i=0;i<emitter.creationTimes.length;i++)emitter.creationTimes[i]+=offset;
      return true;
    },
  };
}
// Updated in place: sparks already flying stay, new ones follow. Rotation too, so a
// Rotate drag turns the emitter live instead of replaying the effect every step.
const appearanceParticleFields=new Set(['Rotation','ParticleScaling','Alpha','SegmentColor','Time','TailLength','FilterMode','Rows','Columns','TextureID','PriorityPlane','ReplaceableId','Color','MaterialID','TextureSlot']);
/** Keep the GL instance and last valid FX frame while the newest recipe is replayed. */
export class ParticleAuthoringPreview {
  constructor(native) {
    this.native=native;this.sequence=-1;this.target=0;this.timeline=[];this.simulation=null;this.pending=null;this.revision=0;this.linked=true;this.status={busy:false};
  }
  // The replay runs every effect and hidden ones are only left out of the drawn copy, so
  // switching the solo emitter is instant. Only when the whole effect is over the live-particle
  // budget does the replay drop to the visible effects (visibleOnly) and rebuild on each switch.
  makeSimulation(){
    this.limit=null;
    const source=this.native.model,filter=this.visibleOnly&&this.hiddenIds?.size;
    const model=filter?{...source}:source;
    if(filter)for(const family of EFFECT_FAMILIES)model[family]=(source[family]||[]).filter(node=>!this.hiddenIds.has(node.ObjectId));
    try{return new NativeParticleSimulation(model,this.sequence,{timeline:this.timeline});}
    catch(error){if(!(error instanceof ParticlePreviewBudgetError))throw error;return this.overBudget(error);}
  }
  overBudget(error){
    if(!this.visibleOnly&&this.hiddenIds?.size){this.visibleOnly=true;return this.makeSimulation();}
    this.limit=error;return null;
  }
  setHiddenIds(hiddenIds){
    if(this.hiddenIds===hiddenIds)return;
    this.hiddenIds=hiddenIds;
    // Drop hidden samples immediately; the next drawn copy shows the newly visible ones.
    for(const emitter of this.native.particlesController.emitters)if(hiddenIds?.has(emitter.props.ObjectId))emitter.particles.length=0;
    for(const emitter of this.native.ribbonsController.emitters)if(hiddenIds?.has(emitter.props.ObjectId))emitter.creationTimes.length=0;
    if(!hiddenIds?.size)this.visibleOnly=false;
    if(this.sequence>=0&&(this.visibleOnly||this.limit))this.pending=this.makeSimulation();
  }
  phase(){return particleTimelineAt(this.timeline,this.target);}
  reset(sequence,frame){
    this.sequence=sequence;const start=this.native.model.Sequences[sequence].Interval[0];
    this.timeline=[{at:0,frame:start,global:start,fx:0,poseRate:1,fxRate:1,loop:this.fullLoop?Array.from(this.native.model.Sequences[sequence].Interval):undefined}];this.target=Math.max(0,frame-start);
    this.pending=this.makeSimulation();this.rates=null;
    // The first replay may need several frames. Initialize the visible pose
    // and material texture indices before GL renders that waiting frame.
    if(!this.simulation&&this.pending)copyParticleSimulationToPreview(this.pending,this.native,particleTimelineAt(this.timeline,0),this.hiddenIds);
  }
  updateSource(source,field,id){
    const before=[...this.native.model.ParticleEmitters2,...this.native.model.RibbonEmitters].find(node=>node.ObjectId===id);
    const after=[...source.ParticleEmitters2,...source.RibbonEmitters].find(node=>node.ObjectId===id);
    const same=field&&before&&after&&JSON.stringify(before[field])===JSON.stringify(after[field]);
    updateParticlePreview(this.native,source);
    if(same||this.sequence<0)return;
    this.revision++;
    if(appearanceParticleFields.has(field)&&this.simulation&&!this.pending){
      updateParticlePreview(this.simulation.native,source);this.simulation.refresh();
    }else {
      this.pending=this.makeSimulation();
    }
  }
  advance({sequence,frame,seek=false,elapsed=0,playing=false,animationRate=1,fxRate=animationRate,linked=true,loop=true,range,cameraPosition,cameraQuaternion,budgetMs=5}){
    const clip=this.native.model.Sequences[sequence],start=range?.[0]??clip.Interval[0],end=range?.[1]??clip.Interval[1];
    if(seek||sequence!==this.sequence||playing)this.holdEnd=!playing&&frame===end;
    const fullLoop=loop&&!this.holdEnd&&start===clip.Interval[0]&&end===clip.Interval[1],loopChanged=this.fullLoop!==fullLoop;this.fullLoop=fullLoop;
    if(sequence!==this.sequence||seek||linked&&!this.linked||loopChanged)this.reset(sequence,Math.max(start,Math.min(end,frame)));
    this.linked=linked;
    if(this.limit)return this.status={busy:false,frame:this.native.getFrame(),global:this.phase().global,fx:this.phase().fx,ended:true,error:this.limit.message,limit:this.limit.limit};
    const maximum=Math.max(animationRate,fxRate),poseRate=maximum>0?animationRate/maximum:0,effectRate=maximum>0?fxRate/maximum:0;
    const rates=poseRate+':'+effectRate;
    if(rates!==this.rates){
      const phase=this.phase();this.timeline.push({at:this.target,frame:phase.frame,global:phase.global,fx:phase.fx,poseRate,fxRate:effectRate,loop:phase.loop,cycle:phase.cycle});
      if(this.simulation)this.simulation.timeline=structuredClone(this.timeline);
      if(this.pending)this.pending.timeline=structuredClone(this.timeline);
      this.rates=rates;
    }
    let ended=false;
    if(playing&&maximum>0)this.target+=Math.max(0,elapsed)*maximum;
    let phase=this.phase();
    if(phase.frame>end+1e-7&&poseRate>0){
      if(loop){
        const next=start+((phase.frame-end)%(end-start));
        this.reset(sequence,next);this.rates=null;
        // Rate changes are inspection history; each focused loop starts coherently.
        if(!linked){const point=this.phase();this.timeline.push({at:this.target,...point,poseRate,fxRate:effectRate});if(this.pending)this.pending.timeline=structuredClone(this.timeline);}
      }else {
        this.target-=(phase.frame-end)/poseRate;ended=true;
      }
      phase=this.phase();
    }
    const limited=()=>this.status={busy:false,frame:this.native.getFrame(),global:this.phase().global,fx:this.phase().fx,ended:true,error:this.limit.message,limit:this.limit.limit};
    // Over budget with every effect replayed: retry with only the visible ones before stopping.
    const overLimit=error=>{
      if(!(error instanceof ParticlePreviewBudgetError))throw error;
      if(this.visibleOnly||!this.hiddenIds?.size){this.limit=error;return limited();}
      this.visibleOnly=true;this.simulation=null;this.pending=this.makeSimulation();
      return this.limit?limited():this.status={...this.status,busy:true};
    };
    if(this.limit)return limited();
    const candidate=this.pending||this.simulation;
    if(cameraPosition&&cameraQuaternion)candidate.setCamera(cameraPosition,cameraQuaternion);
    let result;try{result=candidate.advance(this.target,{budgetMs});}catch(error){return overLimit(error);}
    if(result.complete&&this.pending){this.simulation=this.pending;this.pending=null;}
    const visible=this.simulation;
    if(visible){
      if(cameraPosition&&cameraQuaternion)visible.setCamera(cameraPosition,cameraQuaternion);
      if(visible!==candidate&&this.target>=visible.time)try{visible.advance(this.target,{budgetMs:Math.min(2,budgetMs)});}catch(error){return overLimit(error);}
      visible.refresh();copyParticleSimulationToPreview(visible,this.native,phase,this.hiddenIds);
    }
    this.status={busy:!!this.pending||!result.complete,frame:phase.frame,global:phase.global,fx:phase.fx,ended,liveRibbons:this.native.ribbonsController.emitters.reduce((sum,e)=>sum+e.creationTimes.length,0),liveParticles:this.native.particlesController.emitters.reduce((sum,e)=>sum+e.particles.length,0)};
    return this.status;
  }
}

/** Native posed triangle hit, converted through the chosen attachment's full affine transform. */
export function particleSurfaceAnchor(native,camera,width,height,x,y,anchorId,{details=false}={}) {
 const anchor=native.model.Nodes?.[anchorId];if(!anchor)return null;
 const raycaster=new Raycaster();raycaster.setFromCamera(new Vector2(x/width*2-1,1-y/height*2),camera);
 const matrices=new Map(native.rendererData.nodes.flatMap((n,i)=>n?.matrix?[[i,new Matrix4().fromArray(n.matrix)]]:[]));
 let nearest=null,distance=Infinity,binding;
 for(const [index,geo]of native.model.Geosets.entries()){
  if(sampleGeosetAnimation(native.model,index,native.getFrame(),native.getSequence()).alpha<=.001)continue;
  const vertices=skinGeoset(geo,matrices);
  for(let i=0;i<geo.Faces.length;i+=3){
   const triangle=[0,1,2].map(k=>new Vector3().fromArray(vertices,geo.Faces[i+k]*3)),point=raycaster.ray.intersectTriangle(...triangle,false,new Vector3());
   if(point){const d=point.distanceToSquared(camera.position);if(d<distance){distance=d;nearest=point;binding={index,ids:[geo.Faces[i],geo.Faces[i+1],geo.Faces[i+2]],barycentric:Triangle.getBarycoord(point,...triangle,new Vector3()).toArray()};}}
  }
 }
 if(!nearest)return null;
 const parent=details?particleVertexSelection(native.model,{[binding.index]:binding.ids}).parent:anchor.Parent;
 const matrix=matrices.get(parent)||new Matrix4();if(Math.abs(matrix.determinant())<1e-10)return null;
 const position=nearest.applyMatrix4(matrix.clone().invert()).toArray();
 const geo=native.model.Geosets[binding.index],bindPosition=[0,1,2].map(axis=>binding.ids.reduce((sum,v,i)=>sum+geo.Vertices[v*3+axis]*binding.barycentric[i],0));
 return details?{position,parent,geoset:binding.index,vertices:binding.ids,bindPosition,barycentric:binding.barycentric}:position;
}

/** Depth-writing mesh coverage in the pinned SD renderer. Picking uses base-level
 * bilinear alpha; multisample coverage and distant mip edges remain approximate. */
export function particleOpaqueDepth(native,camera,width,height,x,y,hiddenGeosets=new Set(),pictures=particlePictures.get(native)||new Map()) {
 const raycaster=new Raycaster();raycaster.setFromCamera(new Vector2(x/width*2-1,1-y/height*2),camera);
 const matrices=new Map(native.rendererData.nodes.flatMap((n,i)=>n?.matrix?[[i,new Matrix4().fromArray(n.matrix)]]:[]));let depth=Infinity;
 const at=(value,fallback)=>sampleTrack(value,native.getFrame(),{interval:native.model.Sequences[native.getSequence()]?.Interval,globalSequences:native.model.GlobalSequences,globalTime:native.rendererData.globalSequencesFrames[value?.GlobalSeqId]??native.getFrame(),fallback});
 for(const [index,geo]of native.model.Geosets.entries()){
  if(hiddenGeosets.has(index)||(geo.LevelOfDetail!=null&&geo.LevelOfDetail!==0))continue;
  const geoAlpha=Number(at(native.model.GeosetAnims?.find(animation=>animation.GeosetId===index)?.Alpha,1));
  const layers=(native.model.Materials[geo.MaterialID]?.Layers||[]).map((layer,index)=>({layer,index})).filter(({layer})=>layer.FilterMode<=1&&!(layer.Shading&(64|128))&&geoAlpha*Number(at(layer.Alpha,1))>=.999999);
  if(!layers.length)continue;
  const vertices=skinGeoset(geo,matrices);
  for(let i=0;i<geo.Faces.length;i+=3){
   const indices=[geo.Faces[i],geo.Faces[i+1],geo.Faces[i+2]],triangle=indices.map(index=>new Vector3().fromArray(vertices,index*3));
   for(const {layer,index:layerIndex} of layers){
    const hit=raycaster.ray.intersectTriangle(...triangle,!(layer.Shading&16),new Vector3());if(!hit)continue;
    const z=hit.clone().project(camera).z;if(z< -1||z>1||z>=depth)continue;
    if(layer.FilterMode===1){
     const textureId=native.rendererData.materialLayerTextureID?.[geo.MaterialID]?.[layerIndex]??Number(at(layer.TextureID,0));
     if(![1,2].includes(native.model.Textures[textureId]?.ReplaceableId)){
      const picture=pictures.get(textureId),uvs=geo.TVertices?.[0];if(!picture?.data||!uvs)continue;
      const weights=Triangle.getBarycoord(hit,...triangle,new Vector3()).toArray();
      const uv=[0,1].map(axis=>indices.reduce((sum,index,k)=>sum+uvs[index*2+axis]*weights[k],0)),matrix=native.getTexCoordMatrix(layer);
      // Pinned native SD rendering uses TVertices[0], including its animated UV matrix.
      const u=matrix[0]*uv[0]+matrix[3]*uv[1]+matrix[6],v=matrix[1]*uv[0]+matrix[4]*uv[1]+matrix[7];
      const px=u*picture.width-.5,py=v*picture.height-.5,ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy;
      const coordinate=(n,size,repeat)=>repeat?((n%size)+size)%size:Math.max(0,Math.min(size-1,n));
      const alpha=(dx,dy)=>picture.data[(coordinate(iy+dy,picture.height,picture.flags&2)*picture.width+coordinate(ix+dx,picture.width,picture.flags&1))*4+3]/255;
      if((alpha(0,0)*(1-fx)+alpha(1,0)*fx)*(1-fy)+(alpha(0,1)*(1-fx)+alpha(1,1)*fx)*fy<.75)continue;
     }
    }
    depth=z;
   }
  }
 }
 return depth;
}

/** Fit the visible effect and optional authored path, using only live geometry rather than buffer capacity. */
export function particlePreviewBounds(native,{sweepRange,selectedId,camera,hiddenGeosets=[]}={}){
 const minimum=[Infinity,Infinity,Infinity],maximum=[-Infinity,-Infinity,-Infinity],add=values=>{if(!values.every(Number.isFinite))return;for(let i=0;i<3;i++){minimum[i]=Math.min(minimum[i],values[i]);maximum[i]=Math.max(maximum[i],values[i]);}},hidden=new Set(hiddenGeosets);
 const matrices=new Map(native.rendererData.nodes.flatMap((n,i)=>n?.matrix?[[i,new Matrix4().fromArray(n.matrix)]]:[]));
 for(const [index,geo]of native.model.Geosets.entries())if(!hidden.has(index)&&sampleGeosetAnimation(native.model,index,native.getFrame(),native.getSequence()).alpha>.001){const vertices=skinGeoset(geo,matrices);for(let i=0;i<vertices.length;i+=3)add(Array.from(vertices.subarray(i,i+3)));}
 for(const emitter of native.particlesController.emitters)for(const [flag,vertices]of [[1,emitter.headVertices],[2,emitter.tailVertices]])if(vertices&&emitter.type&flag)for(let i=0;i<emitter.particles.length*12;i+=3)add(Array.from(vertices.subarray(i,i+3)));
 for(const emitter of native.ribbonsController.emitters)if(emitter.vertices)for(let i=0;i<emitter.creationTimes.length*6;i+=3)add(Array.from(emitter.vertices.subarray(i,i+3)));
 const selected=native.model.Nodes[selectedId];
 if(selected&&native.model.ParticleEmitters2.some(p=>p.ObjectId===selectedId)){
  const matrix=matrices.get(selectedId)||new Matrix4(),pivot=new Vector3().fromArray(selected.PivotPoint||[0,0,0]),at=field=>native.particlesController.interp.animVectorVal(selected[field],0),w=Math.max(60,Math.abs(at('Width'))),l=Math.max(60,Math.abs(at('Length')));
  for(const x of [-w,w])for(const y of [-l,l])for(const z of [-60,90])add(pivot.clone().add(new Vector3(x,y,z)).applyMatrix4(matrix).toArray());
 }
 // A still thumbnail frames live geometry; the moving Lab keeps its demo path.
 const fitRange=sweepRange===false?null:sweepRange||(native.model.__particleDemoParents?native.model.Sequences[native.getSequence()]?.Interval:null);
 if(fitRange)for(const point of particleSweepPath(native.model,selectedId,native.getSequence(),fitRange,camera))add(point.world);
 if(!Number.isFinite(minimum[0]))return null;return {center:minimum.map((v,i)=>(v+maximum[i])/2),radius:Math.max(8,Math.hypot(...minimum.map((v,i)=>maximum[i]-v))/2)*1.15};
}
