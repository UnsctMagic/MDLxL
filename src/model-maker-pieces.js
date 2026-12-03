import { buildTopology, bodyFeatures } from './model-maker-body.js';
import { BODY_PARTS, SEAMS } from './model-maker-params.js';
import { normalizedCuts } from './model-maker-recipe.js';
import { splitUVCorners } from './uv-unwrap.js';
import { add, sub, dot, cross, unit, length, scale } from './vec.js';

const meshCache=new WeakMap();
const seamNames=new Map(SEAMS.flatMap(id=>[[id,id],[id.split('|').reverse().join('|'),id]]));
const central=new Set(['head','face','neck','chest','waist','hips']);
const tau=2*Math.PI;
const point=(data,v,stride=3)=>Array.from(data.subarray(stride*v,stride*v+3));

/** Actual part boundaries, shared by cutting and by the stage ring overlay. */
export function bodySeams(body) {
  if(meshCache.has(body.faces)) return meshCache.get(body.faces);
  const uses=new Map(), seams=new Map();
  for(let i=0;i<body.faces.length;i++){
    const a=body.faces[i], b=body.faces[i%3===2?i-2:i+1], part=body.facePart[Math.floor(i/3)];
    const key=Math.min(a,b)*65536+Math.max(a,b), other=uses.get(key);
    if(other===undefined) {uses.set(key,part); continue;}
    if(other===part) continue;
    const seam=seamNames.get(part+'|'+other);
    if(!seam) throw Error('Unknown body seam '+part+'|'+other);
    if(!seams.has(seam)) seams.set(seam,[]);
    seams.get(seam).push([a,b]);
  }
  meshCache.set(body.faces,seams);
  return seams;
}

export function bodyPieces(recipe, topology=buildTopology(recipe.detail,bodyFeatures(recipe.params))) {
  const present=new Set(topology.facePart);
  const parts=BODY_PARTS.filter(part=>present.has(part.id)), groups=new Map(parts.map(p=>[p.id,p.id]));
  const cuts=normalizedCuts(recipe.cuts,present.has('face')), textures=recipe.textures || {};
  for(const seam of bodySeams(topology).keys()) {
    if(cuts.includes(seam)) continue;
    const [a,b]=seam.split('|'), left=textures[a], right=textures[b];
    if(left?.path!==right?.path || left?.repeat!==right?.repeat) continue;
    const before=groups.get(b), after=groups.get(a);
    for(const [id,g] of groups) if(g===before) groups.set(id,after);
  }
  const pieces=new Map();
  for(const part of parts) {
    const group=groups.get(part.id);
    if(!pieces.has(group)) pieces.set(group,{name:part.name,parts:[]});
    pieces.get(group).parts.push(part.id);
  }
  for(const p of pieces.values()) {
    if(pieces.size===1) p.name='Body';
    else if(p.parts.length>1){
      if(p.parts.includes('chest')) p.name='Torso';
      else if(p.parts.includes('thigh')) p.name='Legs';
      else if(p.parts.includes('upper-arm')) p.name='Arms';
    }
  }
  return [...pieces.values()];
}

function optionalVertices(body) {
  const optional=new Uint8Array(body.counts.vertices), cage=body.cageVertices;
  optional.fill(1,body.bodyVertices,cage-(body.mouthVertices || 0));
  for(let v=cage;v<optional.length;v++) optional[v]=optional[body.parents[2*v]] || optional[body.parents[2*v+1]];
  return optional;
}

function chartsFor(body,faces,optional) {
  const charts=new Map();
  for(const f of faces) {
    const id=body.facePart[f], tri=body.faces.subarray(3*f,3*f+3);
    if(!charts.has(id)) charts.set(id,new Set());
    // The right chart uses the left chart's basis and mirrored points.
    if(!central.has(id) && tri.reduce((s,v)=>s+body.base[3*v+1],0)<0) continue;
    for(const v of tri) charts.get(id).add(v);
  }
  const result=new Map();
  for(const [id,vertices] of charts) {
    let origin=[0,0,0], axis=[0,0,0];
    for(const v of vertices) {
      origin=add(origin,point(body.base,v)); axis=add(axis,point(body.frames,v,9));
    }
    origin=scale(origin,1/vertices.size); axis=unit(axis);
    const front=central.has(id)?[1,0,0]:[0,1,0];
    const e1=unit(sub(front,scale(axis,dot(front,axis)))), e2=cross(axis,e1);
    // The picture's height is the part's own: horns, ears and other added pieces do not stretch it.
    let radius=0, low=Infinity, high=-Infinity;
    for(const v of vertices) {
      const p=sub(point(body.base,v),origin), h=dot(p,axis);
      radius+=length(cross(p,axis));
      if(!optional[v]) { low=Math.min(low,h); high=Math.max(high,h); }
    }
    result.set(id,{origin,axis,e1,e2,radius:radius/vertices.size,low,span:Math.max(high-low,1e-6)});
  }
  return result;
}

const area=([a,b,c])=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
// The picture goes `n` times around the part and `n` times along it: once each, the whole picture
// lies on the part. Caps and added pieces are laid flat at the scale the picture has around the part.
function chartUVs(points,chart,n,optional) {
  const {axis,e1,e2,radius,low,span}=chart, d=n/(tau*radius);
  const normal=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])));
  let dropped=0;
  for(let k=1;k<3;k++) if(Math.abs(normal[k])>Math.abs(normal[dropped])) dropped=k;
  const flat=points.map(p=>[.5+p[dropped===0?1:0]*d,.5-p[dropped===2?1:2]*d]);
  if(optional || Math.abs(dot(normal,axis))>.8) return flat;
  const heights=points.map(p=>dot(p,axis)), radial=points.map((p,i)=>sub(p,scale(axis,heights[i])));
  const angles=radial.map(q=>Math.atan2(dot(q,e2),dot(q,e1)));
  if(Math.max(...angles)-Math.min(...angles)>Math.PI) angles.forEach((v,i)=>{if(v<0) angles[i]+=tau;});
  const wrap=angles.map((theta,i)=>{
    if(length(radial[i])<1e-6*radius) theta=(angles[(i+1)%3]+angles[(i+2)%3])/2;
    return [.5+n*theta/tau,n*(1-(heights[i]-low)/span)];
  });
  return area(wrap)<.05*area(flat)?flat:wrap;
}

function buffers(body,faceIds,whole) {
  if(whole) return {vertices:Uint16Array.from(body.mirror.keys()), Vertices:body.positions, Normals:body.normals,
    VertexGroup:body.vertexGroup,TVertices:[body.uvs],Faces:body.faces};
  const sources=[], local=new Map(), indices=[];
  for(const f of faceIds) for(const v of body.faces.subarray(3*f,3*f+3)){
    if(!local.has(v)) {local.set(v,sources.length);sources.push(v);}
    indices.push(local.get(v));
  }

  const copy=(data,stride)=>data.constructor.from(sources.flatMap(v=>Array.from(data.subarray(stride*v,stride*v+stride))));
  return {vertices:Uint16Array.from(sources),Vertices:copy(body.positions,3),Normals:copy(body.normals,3),
    VertexGroup:copy(body.vertexGroup,1),TVertices:[copy(body.uvs,2)],Faces:Uint16Array.from(indices)};
}

/** A piece's UV map as its triangles' corners hold it: two numbers a corner. */
export function cornerUVs(faces,uv) {
  const values=new Float32Array(2*faces.length);
  faces.forEach((v,c)=>{ values[2*c]=uv[2*v]; values[2*c+1]=uv[2*v+1]; });
  return values;
}

export function sliceBody(body,recipe={}) {
  const pieces=bodyPieces(recipe,body), byPart=new Map(), lists=pieces.map(()=>[]);
  for(const [i,piece] of pieces.entries()) for(const id of piece.parts) byPart.set(id,i);
  body.facePart.forEach((id,f)=>lists[byPart.get(id)].push(f));
  let optional;
  return pieces.map((piece,i)=>{
    const texture=recipe.textures?.[piece.parts[0]] || null, faceIds=lists[i];
    const g={...piece,texture,...buffers(body,faceIds,pieces.length===1)};
    if(!texture) return g;
    // A map edited by hand is kept corner by corner, and belongs to the mesh it was made on.
    const edited=recipe.uv?.[piece.parts[0]], corners=[];
    g.uvKey=[piece.parts.join(','),body.counts.vertices,faceIds.length].join(':');
    g.uvEdited=edited?.key===g.uvKey && edited.values.length===6*faceIds.length;
    if(g.uvEdited) for(let c=0;c<3*faceIds.length;c++) corners.push([c,g.Faces[c],edited.values[2*c],edited.values[2*c+1]]);
    else optional ||= optionalVertices(body);
    const charts=g.uvEdited ? null : chartsFor(body,faceIds,optional);
    if(charts) faceIds.forEach((f,j)=>{
      const part=body.facePart[f], chart=charts.get(part), src=body.faces.subarray(3*f,3*f+3);
      const right=!central.has(part) && src.reduce((s,v)=>s+body.base[3*v+1],0)<0;
      const points=Array.from(src,v=>sub(point(body.base,right?body.mirror[v]:v),chart.origin));
      const uv=chartUVs(points,chart,texture.repeat || 1,src.some(v=>optional[v]));
      uv.forEach(([u,v],k)=>corners.push([3*j+k,g.Faces[3*j+k],u,v]));
    });
    splitUVCorners(g,0,corners);
    const sources=new Uint16Array(g.Vertices.length/3); sources.set(g.vertices);
    faceIds.forEach((f,j)=>{for(let k=0;k<3;k++) sources[g.Faces[3*j+k]]=body.faces[3*f+k];});
    g.vertices=sources;
    return g;
  });
}
