import { bodyNormals } from './model-maker-body.js';
import { BODY_PARTS } from './model-maker-params.js';

const cache = new WeakMap();
const edgeKey = (a,b) => Math.min(a,b) * 65536 + Math.max(a,b);
const levelKey = levels => BODY_PARTS.slice(1).map(({ id }) => levels[id] || 0).join('');
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const read = (array,i) => array.subarray(i,i+3);
const unit = v => {
  const length = Math.hypot(...v);
  return length < 1e-6 ? null : v.map(n => n / length);
};

// Rotate the triangle's labels so the same winding-preserving patterns cover every mask.
function splitTriangle(a,b,c,ab,bc,ca,mirror,emit) {
  const count = Number(ab !== undefined) + Number(bc !== undefined) + Number(ca !== undefined);
  if (!count) { emit(a,b,c); return; }
  if (count === 3) { emit(a,ab,ca); emit(ab,b,bc); emit(ca,bc,c); emit(ab,bc,ca); return; }
  if (ab === undefined || (count === 2 && bc === undefined)) {
    splitTriangle(b,c,a,bc,ca,ab,mirror,emit);
    return;
  }
  if (count === 1) { emit(a,ab,c); emit(ab,b,c); return; }
  emit(ab,b,bc);
  const aKey = Math.min(a,mirror[a]), cKey = Math.min(c,mirror[c]);
  if (aKey < cKey || (aKey === cKey && a < c)) { emit(a,ab,bc); emit(a,bc,c); }
  else { emit(a,ab,c); emit(ab,bc,c); }
}

export function refineTopology(topology, levels = {}) {
  // buildBody shares its cage face buffer across poses and sliders.
  let variants = cache.get(topology.faces);
  if (!variants) { variants = new Map(); cache.set(topology.faces,variants); }
  const key = levelKey(levels);
  if (variants.has(key)) return variants.get(key);
  let faces = topology.faces, facePart = topology.facePart, faceDigit=topology.faceDigit || [], ownDetail=topology.ownDetail || [];
  const mirror = Array.from(topology.mirror), vertexPart = [...topology.vertexPart];
  const vertexGroup = Array.from(topology.vertexGroup), groups = [...topology.groups];
  const groupIds = new Map(groups.map((bones,index) => [bones.join(','),index]));
  const unpaired=[...(topology.unpaired || [])];
  const parents = mirror.flatMap((_,i) => [i,i]), passes = [];
  // The lip pairs of the mesh, also of a body whose open mouth keeps none in one place.
  const lips = topology.lips || topology.twin, twin = lips && Array.from(lips);
  const maxLevel = Math.max(0, ...Object.values(levels));
  for (let k = 1; k <= maxLevel; k++) {
    const edges = new Map();
    for (let i=0; i<faces.length; i++) {
      const a = faces[i], b = faces[i%3 === 2 ? i-2 : i+1], e = edgeKey(a,b);
      const part = facePart[Math.floor(i/3)], eligible = (levels[part] || 0) >= k && !faceDigit[Math.floor(i/3)] && !ownDetail[Math.floor(i/3)];
      if (!edges.has(e)) edges.set(e,{ a, b, part, split: eligible });
      else if (!eligible) edges.get(e).split = false;
    }
    const before = mirror.length;
    for (const edge of edges.values()) {
      if (!edge.split) continue;
      const { a,b,part } = edge;
      edge.mid = mirror.length;
      mirror.push(-1); parents.push(a,b); vertexPart.push(part);
      const bones = [...new Set([...groups[vertexGroup[a]], ...groups[vertexGroup[b]]])].sort((x,y) => x-y);
      const id = bones.join(',');
      if (!groupIds.has(id)) groupIds.set(id,groups.push(bones)-1);
      vertexGroup.push(groupIds.get(id));
    }
    if (before === mirror.length) break;
    for (const edge of edges.values()) if (edge.split) {
      const other=!unpaired[edge.a] && !unpaired[edge.b] && edges.get(edgeKey(mirror[edge.a],mirror[edge.b]));
      mirror[edge.mid]=other?.mid ?? edge.mid;
      if(other?.mid==null) unpaired[edge.mid]=true;
    }
    // The new point between two twins' own points is the twin of the one between those twins.
    if (twin) for (const edge of edges.values()) if (edge.split) {
      const other = (twin[edge.a] !== edge.a || twin[edge.b] !== edge.b) && edges.get(edgeKey(twin[edge.a],twin[edge.b]));
      twin[edge.mid] = other?.split ? other.mid : edge.mid;
      if(other?.split && edge.mid!==other.mid && vertexGroup[edge.mid]===vertexGroup[other.mid]) {
        // A shared corner or pocket back follows both head and jaw. Unioning its bones into
        // both sides sews this new pair shut during speech. Keep the roof on the head here
        // and let the floor keep its half-jaw binding as it approaches the shared point.
        const roof=[edge.a,edge.b].find(v=>twin[v]!==v && !groups[vertexGroup[v]].includes(topology.jaw));
        if(roof!==undefined) vertexGroup[edge.mid]=vertexGroup[roof];
      }
    }
    passes.push({ faces, before, after: mirror.length });
    const children = [], parts = [], digits=[], authored=[];
    for (let i=0; i<faces.length; i+=3) {
      const a=faces[i], b=faces[i+1], c=faces[i+2];
      splitTriangle(a,b,c,edges.get(edgeKey(a,b)).mid,edges.get(edgeKey(b,c)).mid,
        edges.get(edgeKey(c,a)).mid,mirror,(x,y,z) => { children.push(x,y,z); if(faceDigit[i/3]) digits[parts.length]=faceDigit[i/3]; if(ownDetail[i/3]) authored[parts.length]=1; parts.push(facePart[i/3]); });
    }
    faces = Uint16Array.from(children); facePart = parts; faceDigit=digits; ownDetail=authored;
  }
  const result = { faces, facePart, faceDigit, unpaired, groups, vertexPart, passes, parents: Uint16Array.from(parents),
    mirror: Uint16Array.from(mirror), vertexGroup: Uint8Array.from(vertexGroup),
    ...(twin && { twin: Uint16Array.from(twin) }),
    counts: { vertices: mirror.length, triangles: faces.length/3 } };
  variants.set(key,result);
  return result;
}

function midpointFrame(frames,v,p,q) {
  const sum = offset => [0,1,2].map(j => frames[9*p+offset+j] + frames[9*q+offset+j]);
  const a = unit(sum(0)), rs = sum(3), bs = sum(6);
  const r = a && unit(rs.map((n,j) => n-a[j]*dot(rs,a)));
  const b = r && unit(bs.map((n,j) => n-a[j]*dot(bs,a)-r[j]*dot(bs,r)));
  frames.set(b ? [...a,...r,...b] : frames.subarray(9*p,9*p+9),9*v);
}

export function refineBody(body, levels = {}) {
  if (!Object.values(levels).some(level => level > 0)) return body;
  const topology = refineTopology(body,levels), { parents, mirror, counts, passes } = topology;
  // An open mouth has two lips: only a shut one keeps its twins in one place.
  const lips = topology.twin, twin = body.twin ? lips : undefined;
  const positions = new Float32Array(counts.vertices*3), frames = new Float32Array(counts.vertices*9);
  const uvs = new Float32Array(counts.vertices*2);
  positions.set(body.positions); frames.set(body.frames); uvs.set(body.uvs);
  for (const {before,after,faces} of passes) {
    const normals = bodyNormals(positions.subarray(0,3*before),faces,twin);
    for (let v=0; v<before; v++) if (mirror[v] === v && !topology.unpaired[v]) {
      const i=3*v, length = Math.hypot(normals[i],normals[i+2]);
      normals[i+1]=0;
      if (length) { normals[i]/=length; normals[i+2]/=length; }
    }
    for (let v=before; v<after; v++) {
      const a=parents[2*v], b=parents[2*v+1], p=read(positions,3*a), q=read(positions,3*b);
      const n=read(normals,3*a), m=read(normals,3*b), d=[q[0]-p[0],q[1]-p[1],q[2]-p[2]];
      const dn=dot(d,n), dm=dot(d,m);
      for (let j=0;j<3;j++) positions[3*v+j]=(p[j]+q[j])/2-(dn*n[j]-dm*m[j])/8;
      if (mirror[v] === v && !topology.unpaired[v] && Math.abs(p[1]+q[1])<1e-7) positions[3*v+1]=0;
      if(topology.vertexPart[v]==='foot' && (positions[3*v+1]>=0?body.rings.toe1TipL:body.rings.toe1TipR))
        positions[3*v+2]=Math.max(0,positions[3*v+2]);
      midpointFrame(frames,v,a,b);
      for (let j=0;j<2;j++) uvs[2*v+j]=(uvs[2*a+j]+uvs[2*b+j])/2;
    }
    if (twin) for (let v=before; v<after; v++) if (twin[v] > v) positions.copyWithin(3*twin[v],3*v,3*v+3);
  }
  const normals = bodyNormals(positions,topology.faces,twin);
  return { ...body, ...topology, lips, twin, positions, frames, normals, uvs, cageVertices: body.counts.vertices };
}
