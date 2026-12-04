import { Vector3 } from 'three';
import { bodyNormals } from './model-maker-body.js';
import { baseBody } from './model-maker-make.js';
import { sculptMesh } from './model-maker-recipe.js';

const graphs = new WeakMap(), transfers = new WeakMap();
const radiusFor = (body,size) => size * body.height / 100;
const meshKey = mesh => JSON.stringify([mesh.detail, mesh.features, Object.entries(mesh.polygons).sort()]);

export function applySculpt(body, deltas) {
  const positions = body.base.slice(), frames = body.frames;
  if (!deltas) return positions;
  for (let i=0; i<positions.length; i+=3) {
    if (!deltas[i] && !deltas[i+1] && !deltas[i+2]) continue;
    for (let k=0;k<3;k++) positions[i+k] += body.scale * (deltas[i]*frames[3*i+k] +
      deltas[i+1]*frames[3*i+3+k] + deltas[i+2]*frames[3*i+6+k]);
  }
  return positions;
}

export function pickBodyPoint(body, origin, direction) {
  const { positions: P, faces: F } = body;
  let nearest = Infinity, hit = null;
  for (let i=0;i<F.length;i+=3) {
    const a=3*F[i], b=3*F[i+1], c=3*F[i+2];
    const ax=P[b]-P[a], ay=P[b+1]-P[a+1], az=P[b+2]-P[a+2];
    const bx=P[c]-P[a], by=P[c+1]-P[a+1], bz=P[c+2]-P[a+2];
    const px=direction[1]*bz-direction[2]*by, py=direction[2]*bx-direction[0]*bz, pz=direction[0]*by-direction[1]*bx;
    const det=ax*px+ay*py+az*pz;
    if (det<1e-9) continue;
    const x=origin[0]-P[a], y=origin[1]-P[a+1], z=origin[2]-P[a+2];
    const u=(x*px+y*py+z*pz)/det;
    if (u<0 || u>1) continue;
    const qx=y*az-z*ay, qy=z*ax-x*az, qz=x*ay-y*ax;
    const v=(direction[0]*qx+direction[1]*qy+direction[2]*qz)/det;
    if (v<0 || u+v>1) continue;
    const t=(bx*qx+by*qy+bz*qz)/det;
    if (t<=1e-6 || t>=nearest) continue;
    nearest=t;
    const normal=[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx], length=Math.hypot(...normal);
    hit={ face:i/3, part:body.facePart[i/3], digit:body.faceDigit?.[i/3], point:Array.from(origin,(n,k)=>n+t*direction[k]),
      normal:normal.map(n=>n/length) };
  }
  return hit;
}

function graph(body) {
  if (graphs.has(body.faces)) return graphs.get(body.faces);
  const neighbours=Array.from(body.mirror,()=>new Set()), parts=Array.from(body.mirror,()=>new Set());
  for (let i=0;i<body.faces.length;i++) {
    const a=body.faces[i], b=body.faces[i%3===2 ? i-2 : i+1];
    neighbours[a].add(b); neighbours[b].add(a); parts[a].add(body.facePart[Math.floor(i/3)]);
  }
  const result={ neighbours:neighbours.map(s=>Array.from(s)), parts:parts.map(s=>Array.from(s)) };
  graphs.set(body.faces,result);
  return result;
}

// Walk connected triangle edges. Brushes stop at their radius; an outline stops at its next mark.
function edgeDistances(body,seeds,radius,end,parents,blocked) {
  const p=body.positions, neighbours=graph(body).neighbours, heap=[], distances=new Map();
  function offer(v,d,from) {
    if (blocked?.has(v) || d>=radius || d>=(distances.get(v) ?? Infinity)) return;
    distances.set(v,d);
    if (parents) parents.set(v,from);
    let i=heap.length;
    while (i>0) {
      const parent=(i-1)>>1;
      if (heap[parent][0]<=d) break;
      heap[i]=heap[parent]; i=parent;
    }
    heap[i]=[d,v];
  }
  for (const [v,d] of seeds) offer(v,d);
  while (heap.length) {
    const [d,v]=heap[0], last=heap.pop();
    if (heap.length) {
      let i=0, child;
      while ((child=2*i+1)<heap.length) {
        if (child+1<heap.length && heap[child+1][0]<heap[child][0]) child++;
        if (last[0]<=heap[child][0]) break;
        heap[i]=heap[child]; i=child;
      }
      heap[i]=last;
    }
    if (d!==distances.get(v)) continue;
    if (v===end) break;
    for (const other of neighbours[v]) {
      offer(other,d+Math.hypot(p[3*v]-p[3*other],p[3*v+1]-p[3*other+1],p[3*v+2]-p[3*other+2]),v);
    }
  }
  return distances;
}

export function outlinePath(body,start,end,blocked) {
  const parent=new Map();
  edgeDistances(body,[[start,0]],Infinity,end,parent,blocked);
  if (!parent.has(end)) return [];
  const path=[];
  for(let v=end;v!==undefined;v=parent.get(v)) path.push(v);
  return path.reverse();
}

export function brushReach(body, hit, radius) {
  const p=body.positions;
  const seeds=Array.from(body.faces.subarray(3*hit.face,3*hit.face+3),v=>
    [v,Math.hypot(p[3*v]-hit.point[0],p[3*v+1]-hit.point[1],p[3*v+2]-hit.point[2])]);
  const distances=edgeDistances(body,seeds,radius);
  // A brush that reaches one lip reaches the other as much: twins are one point of the skin.
  if (body.twin) for (const [v,d] of [...distances]) {
    const t=body.twin[v];
    if (t!==v && d<(distances.get(t) ?? Infinity)) distances.set(t,d);
  }
  return { vertices:Uint16Array.from(distances.keys()), weights:Float32Array.from(distances.values(),d=>(1-(d/radius)**2)**2) };
}

export function startStroke(body, deltas, hit, tool, {size,strength,mirror}) {
  const initial=deltas ? applySculpt(body,deltas) : body.positions, positions=initial.slice();
  const surface={...body,positions}, radius=radiusFor(body,size);
  const reach=tool==='Pull' ? brushReach(surface,hit,radius) : null;
  const neighbours=graph(body).neighbours;
  function move(p,area,point,offset) {
    const side=point[1]>=0 ? 1 : -1;
    for (const [j,v] of area.vertices.entries()) {
      if (mirror && p[3*v+1]*side<0) continue;
      const m=body.mirror[v], delta=offset(v,area.weights[j]);
      for (let k=0;k<3;k++) {
        const d=mirror && m===v && !body.unpaired?.[v] && k===1 ? 0 : delta[k];
        positions[3*v+k]=p[3*v+k]+d;
        if (mirror && m!==v) positions[3*m+k]=p[3*m+k]+(k===1 ? -d : d);
      }
    }
    // Both lips end a rub in one place.
    if (body.twin) for (const v of area.vertices) for (const u of [v,body.mirror[v]]) {
      const t=body.twin[u];
      if (t!==u) for (let k=0;k<3;k++) positions[3*u+k]=positions[3*t+k]=(positions[3*u+k]+positions[3*t+k])/2;
    }
  }
  return {
    pull(D) { move(initial,reach,hit.point,(_,w)=>D.map(d=>w*d)); },
    dab(next) {
      const area=brushReach(surface,next,radius), before=positions.slice(), smooth=tool==='Smooth';
      const normals=smooth ? null : bodyNormals(before,body.faces,body.twin);
      move(before,area,next.point,(v,w)=>[0,1,2].map(k=>{
        if (!smooth) return (tool==='Dent'?-1:1)*strength/100*.05*radius*w*normals[3*v+k];
        const peers=neighbours[v], mean=peers.reduce((sum,i)=>sum+before[3*i+k],0)/peers.length;
        return strength/100*w*(mean-before[3*v+k]);
      }));
    },
    positions:()=>positions,
    deltas:()=>sculptDeltas(body,positions),
  };
}

function sculptDeltas(body,positions) {
  const result=new Float32Array(positions.length);
  for (let i=0;i<result.length;i+=3) {
    const x=positions[i]-body.base[i], y=positions[i+1]-body.base[i+1], z=positions[i+2]-body.base[i+2];
    if (!x && !y && !z) continue;
    for(let k=0;k<3;k++) {
      const f=3*(i+k);
      result[i+k]=(x*body.frames[f]+y*body.frames[f+1]+z*body.frames[f+2])/body.scale;
    }
  }
  return result;
}

// Keep each intermediate vertex at its original depth in the current view. This
// makes a straight visible hem without flattening the chest or back beneath it.
export function startOutlineStroke(body,anchors,segments,vertex,camera,mirror) {
  const initial=body.positions, positions=initial.slice();
  const point=id=>new Vector3().fromArray(initial,3*id);
  const pivot=point(vertex), screen=pivot.clone().project(camera);
  const pinned=new Set(anchors.filter(id=>id!==vertex));
  const affected=new Set([vertex]);
  const paths=segments.filter(ids=>ids[0]===vertex || ids.at(-1)===vertex).map(ids=>{
    const points=ids.map(point), lengths=[0];
    for(let i=1;i<points.length;i++) lengths.push(lengths[i-1]+points[i].distanceTo(points[i-1]));
    const total=lengths.at(-1);
    const screens=points.map(p=>p.project(camera));
    const between=ids.slice(1,-1).map((id,i)=>{
      affected.add(id);
      return {id,t:total ? lengths[i+1]/total : (i+1)/(ids.length-1),depth:screens[i+1].z};
    });
    return {start:screens[0],end:screens.at(-1),movingStart:ids[0]===vertex,between};
  });
  const put=(id,p)=>{
    p.toArray(positions,3*id);
    const twin=body.twin?.[id];
    if(twin!=null && twin!==id) p.toArray(positions,3*twin);
  };
  function place(id,p) {
    const other=body.mirror[id];
    if(mirror && other===id && !body.unpaired?.[id]) p.y=initial[3*id+1];
    put(id,p);
    if(mirror && other!==id && !affected.has(other) && !pinned.has(other)){
      const delta=p.clone().sub(point(id));
      delta.y=-delta.y;
      put(other,point(other).add(delta));
    }
  }
  return {
    move(dx,dy) {
      if(!dx && !dy) {
        for(const id of affected) place(id,point(id));
        return;
      }
      const moved=screen.clone();
      moved.x+=dx; moved.y+=dy;
      const world=moved.unproject(camera);
      place(vertex,world);
      const target=world.project(camera);
      for(const path of paths){
        const start=path.movingStart ? target : path.start, end=path.movingStart ? path.end : target;
        for(const {id,t,depth} of path.between) {
          const p=start.clone().lerp(end,t);
          p.z=depth;
          place(id,p.unproject(camera));
        }
      }
    },
    positions:()=>positions,
    deltas:()=>sculptDeltas(body,positions),
  };
}

export function transferSculpt(recipe, currentBody) {
  const sculpt=recipe.sculpt;
  if (!sculpt) return null;
  const key=meshKey(sculptMesh(recipe));
  if (key===meshKey(sculpt)) return sculpt.deltas;
  let cache=transfers.get(sculpt);
  if (!cache) { cache=new Map(); transfers.set(sculpt,cache); }
  if (cache.has(key)) return cache.get(key);
  const old=baseBody(recipe,sculpt), next=currentBody || baseBody(recipe);
  const op=old.positions, np=next.positions, buckets=new Map();
  for (const [v,parts] of graph(old).parts.entries()) for (const part of parts) {
    if (!buckets.has(part)) buckets.set(part,[]);
    buckets.get(part).push(v);
  }
  for (const bucket of buckets.values()) bucket.sort((a,b)=>op[3*a]-op[3*b]);
  const result=new Float32Array(np.length);
  for (const [v,parts] of graph(next).parts.entries()) {
    const x=np[3*v], y=np[3*v+1], z=np[3*v+2], best=[];
    // Stable cage indices break ties between coincident vertices on a refinement.
    if (op[3*v]===x && op[3*v+1]===y && op[3*v+2]===z && graph(old).parts[v]?.some(p=>parts.includes(p))) {
      result.set(sculpt.deltas.subarray(3*v,3*v+3),3*v); continue;
    }
    for (const part of parts) {
      const bucket=buckets.get(part);
      if (!bucket) continue;
      let lo=0, hi=bucket.length;
      while (lo<hi) { const mid=(lo+hi)>>1; if(op[3*bucket[mid]]<x) lo=mid+1; else hi=mid; }
      // Walk outwards in each direction; x alone bounds every remaining distance.
      for (const step of [-1,1]) for (let i=step<0 ? lo-1 : lo;i>=0 && i<bucket.length;i+=step) {
        const u=bucket[i], dx=op[3*u]-x;
        if (best.length===3 && dx*dx>best[2].d) break;
        if (op[3*u+1]*y<0 || best.some(entry=>entry.u===u)) continue;
        const d=dx*dx+(op[3*u+1]-y)**2+(op[3*u+2]-z)**2;
        if (best.length===3 && d>best[2].d) continue;
        best.push({u,d}); best.sort((a,b)=>a.d-b.d || a.u-b.u);
        if (best.length>3) best.pop();
      }
    }
    if (!best.length) continue;
    if (best[0].d<1e-10) {
      const u=3*best[0].u; result.set(sculpt.deltas.subarray(u,u+3),3*v); continue;
    }
    const total=best.reduce((s,e)=>s+1/e.d,0);
    for(let k=0;k<3;k++) result[3*v+k]=best.reduce((s,e)=>s+sculpt.deltas[3*e.u+k]/e.d,0)/total;
  }
  cache.set(key,result);
  return result;
}

export function clearSculpt(recipe) { return {...recipe,sculpt:null}; }
