// node frames.mjs <model.mdx> "<Sequence>" <frames> <out.json> <chain ids,> <ball id>  -> posed triangles for draw.py
import fs from 'node:fs';import {read,THREE} from './common.mjs';import {sampledNode} from './refsample.mjs';const W=(m,i,t)=>sampledNode(m,i,t);
const [,,f,name,n,out,chain,ball]=process.argv;const m=read(f),i=m.Sequences.findIndex(s=>s.Name===name),[a,e]=m.Sequences[i].Interval;
const ch=new Set(chain.split(',').map(Number)),bl=Number(ball),res=[];const v=new THREE.Vector3(),q=new THREE.Vector3();
const skip=new Set();m.Geosets.forEach((g,gi)=>{let lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(let k=0;k<g.Vertices.length;k++){lo[k%3]=Math.min(lo[k%3],g.Vertices[k]);hi[k%3]=Math.max(hi[k%3],g.Vertices[k])}
 const tex=m.Materials[g.MaterialID].Layers.map(l=>m.Textures[l.TextureID]),flat=g.Faces.length/3<=12&&tex.some(t=>t.ReplaceableId===2||/glow|shock|cloud/i.test(t.Image||''));if(flat||/gutz/i.test(tex[0].Image||''))skip.add(gi)});
const tri=[];m.Geosets.forEach((g,gi)=>{if(skip.has(gi))return;const kind=[];for(let k=0;k<g.VertexGroup.length;k++){const l=[...g.Groups[g.VertexGroup[k]]];kind.push(l.every(x=>x===bl)?2:l.some(x=>ch.has(x)||x===bl)?1:0)}
 for(let t=0;t<g.Faces.length;t+=3)tri.push([gi,g.Faces[t],g.Faces[t+1],g.Faces[t+2],Math.max(...[0,1,2].map(x=>kind[g.Faces[t+x]]))])});
for(let k=0;k<n;k++){const t=a+(e-a)*k/(n-1),w=W(m,i,t),pos=m.Geosets.map((g,gi)=>{if(skip.has(gi))return null;const p=[];for(let x=0;x<g.VertexGroup.length;x++){const l=[...g.Groups[g.VertexGroup[x]]];q.set(0,0,0);for(const id of l){v.set(g.Vertices[x*3],g.Vertices[x*3+1],g.Vertices[x*3+2]).applyMatrix4(w(id));q.add(v)}q.divideScalar(l.length||1);p.push([+q.x.toFixed(2),+q.y.toFixed(2),+q.z.toFixed(2)])}return p});
 const bv=[];tri.forEach(t=>{if(t[4]===2)for(const x of t.slice(1,4))bv.push(pos[t[0]][x])});const c=[0,1,2].map(k=>bv.reduce((s,p)=>s+p[k],0)/bv.length);
 res.push({t:Math.round(t-a),ball:c,tris:tri.map(t=>[t[4],...t.slice(1,4).map(x=>pos[t[0]][x])])})}
fs.writeFileSync(out,JSON.stringify(res));
