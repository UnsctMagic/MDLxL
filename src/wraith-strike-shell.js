import {geosetBounds} from './editor-document.js';
import {fillSequenceExtents} from './sequence-editor.js';
import {gamePathKey} from './game-path.js';
import {isHdSkinned,vertexBones} from './part-bones.js';
import {Vector3} from 'three';
import {SHELL_ARC,SHELL_BASES} from './wraith-strike-style.js';

export function nativeTexture(model,image,flags=0){
 const found=model.Textures.findIndex(t=>gamePathKey(t.Image)===gamePathKey(image) && (!flags||(t.Flags&flags)===flags));
 return found>=0?found:model.Textures.push({Image:image,ReplaceableId:0,Flags:flags})-1;
}
export function nativeTrack(pairs,LineType=0,GlobalSeqId=null){
 const keys=new Map(pairs);
 return {LineType,GlobalSeqId,Keys:[...keys].sort(([a],[b])=>a-b).map(([Frame,v])=>({Frame,Vector:new Float32Array(typeof v==='number'?[v]:v)}))};
}
function shellMaterial(model,ice,lightning){
 const clock=ms=>{const i=model.GlobalSequences.indexOf(ms);return i>=0?i:model.GlobalSequences.push(ms)-1;};
 const steel=clock(1240),flow=clock(1033),burst=clock(500);
 const offset=[[0,[0,0,0]]],flash=[[0,0]];
 const positions=[[0,0,0],[.07,.29,0],[-.06,.61,0],[.04,.84,0]];
 for(let i=0;i<10;i++){offset.push([40+21*i,positions[i%4]]);flash.push([40+21*i,.41],[54+21*i,0]);}
 offset.push([500,[0,0,0]]);flash.push([500,0]);
 const uv=Translation=>model.TextureAnims.push({Translation})-1;
 const base=nativeTexture(model,ice,3),arc=nativeTexture(model,lightning,3);
 const layer=(TextureID,FilterMode,Shading,Alpha,TVertexAnimId=null)=>({TextureID,FilterMode,Shading,CoordId:0,Alpha,TVertexAnimId,...Alpha?.Keys?{_MdxDefaults:{Alpha:1}}:{}});
 const Layers=[layer(base,2,48,nativeTrack([[0,.8463],[682,.91],[1240,.8463]],1,steel)),
  layer(arc,3,49,.85,uv(nativeTrack([[0,[0,0,0]],[1033,[0,1,0]]],1,flow))),
  layer(arc,3,49,nativeTrack(flash,0,burst),uv(nativeTrack(offset,0,burst)))];
 return model.Materials.push({PriorityPlane:1,RenderMode:0,Layers})-1;
}
export function findWraithShell(model){return wraithShellIds(model)[0]??-1;}
/** The [base, arc] pictures of a shell's three layers, or null for any other geoset. */
export function shellPictures(model,geoset){
 const layers=model.Materials[geoset?.MaterialID]?.Layers||[];
 const pictures=layers.map(l=>gamePathKey(model.Textures[l.TextureID]?.Image));
 return layers.length===3 && SHELL_BASES.some(base=>pictures[0]===gamePathKey(base)) && pictures[1]===gamePathKey(SHELL_ARC) && pictures[2]===pictures[1]?pictures.slice(0,2):null;
}
// A shell is known by its three layers and its tinted, keyed geoset animation.
// The tint itself is the artist's choice.
export function wraithShellIds(model){
 return model.Geosets.map((g,i)=>{
  const anim=model.GeosetAnims.find(a=>a.GeosetId===i);
  return shellPictures(model,g) && (anim?.Flags&2)!==0 && anim.Color?.length===3 && anim.Alpha?.LineType===1?i:-1;
 }).filter(i=>i>=0);
}
function clusterShell(model,indices,thickness){
 const cells=new Map(),points=[],faces=[],seenFaces=new Set();
 for(const index of indices){
  const g=model.Geosets[index],local=[],hd=isHdSkinned(g);
  for(let i=0;i<g.Vertices.length/3;i++){
   const p=new Vector3().fromArray(g.Vertices,i*3),bones=vertexBones(g,i);
   const skin=hd?Array.from(g.SkinWeights.slice(i*8,i*8+8)):null;
   const binding=skin?'hd/'+skin.join(','):bones.join(',');
   const key=binding+':'+[p.x,p.y,p.z].map(x=>Math.floor(x/10)).join(',');
   if(!cells.has(key)){cells.set(key,points.length);points.push({p:new Vector3(),n:new Vector3(),count:0,bones,skin});}
   const id=cells.get(key),cell=points[id];local.push(id);
   cell.p.add(p);cell.n.add(new Vector3().fromArray(g.Normals,i*3));cell.count++;
  }
  for(let i=0;i<g.Faces.length;i+=3){
   const f=[local[g.Faces[i]],local[g.Faces[i+1]],local[g.Faces[i+2]]];
   if(new Set(f).size<3)continue;
   const key=[...f].sort((a,b)=>a-b).join(',');
   if(!seenFaces.has(key)){seenFaces.add(key);faces.push(...f);}
  }
 }
 const used=new Set(faces),map=new Map(),compact=points.filter((p,i)=>{
  if(!used.has(i))return false;
  map.set(i,map.size);p.p.divideScalar(p.count);p.n.normalize();return true;
 });
 if(!compact.length||compact.length>65535)throw Error('The body shell cannot be represented as one MDX geoset.');
 const centre=compact.reduce((a,p)=>a.add(p.p),new Vector3()).divideScalar(compact.length);
 const vertices=[],normals=[],coords=[],groups=[],groupIds=new Map(),vertexGroups=[],weights=[];
 const weighted=compact.some(p=>p.skin);
 for(const {p,n,bones,skin} of compact){
  p.addScaledVector(n,thickness);vertices.push(...p.toArray());normals.push(...n.toArray());
  coords.push(Math.atan2(p.y-centre.y,p.x-centre.x)/Math.PI,p.z/70);
  const binding=bones.join(',');
  if(!groupIds.has(binding)){groupIds.set(binding,groups.length);groups.push(bones);}
  vertexGroups.push(groupIds.get(binding));
  if(weighted){
   if(skin)weights.push(...skin);
   else {
    if(bones.length>4)throw Error('The shell cannot combine this classic skin with weighted skin.');
    const w=Array(8).fill(0);bones.forEach((id,j)=>{w[j]=id;w[j+4]=Math.round(255*(j+1)/bones.length)-Math.round(255*j/bones.length);});weights.push(...w);
   }
  }
 }
 if(groups.length>256)throw Error('The body has more bone groups than one classic shell can store.');
 const Vertices=new Float32Array(vertices),Faces=new Uint16Array(faces.map(i=>map.get(i)));
 const g={Vertices,Faces,Normals:new Float32Array(normals),TVertices:[new Float32Array(coords)],VertexGroup:new Uint8Array(vertexGroups),
  Groups:groups,TotalGroupsCount:groups.reduce((n,g)=>n+g.length,0),SelectionGroup:0,Unselectable:false,
  PrimitiveTypes:new Uint32Array([4]),PrimitiveCounts:new Uint32Array([Faces.length]),...geosetBounds(Vertices)};
 if(weighted)g.SkinWeights=model.Version>=1400?new Uint16Array(weights):new Uint8Array(weights);
 fillSequenceExtents(model,g);return g;
}
/** The shell geoset for this body, standing `thickness` units off its surface. Not yet in the model. */
export function buildWraithShell(model,body,thickness=1){
 const solid=body.filter(i=>model.Materials[model.Geosets[i].MaterialID].Layers.some(l=>l.FilterMode<=2));
 return clusterShell(model,solid.length?solid:body,thickness);
}
/** Adds a built shell with its tint. `material` shares the material of an existing shell. */
export function addWraithShell(model,shell,{tint,base,arc},material){
 shell.MaterialID=material??shellMaterial(model,base,arc);
 const index=model.Geosets.push(shell)-1;
 model.GeosetAnims.push({GeosetId:index,Color:new Float32Array(tint),Flags:2,Alpha:0,_MdxDefaults:{Alpha:1}});
 return index;
}
