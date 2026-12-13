// Rebuild each flail: one straight line in the geoset pose, on the handle's (or fist's) axis, with exactly
// FlailChain_1 → FlailChain_2 → Flail_Ball, no keys of their own, hanging from the handle or the hand.
import fs from 'node:fs';import assert from 'node:assert/strict';import {read,generateMDX,nodes,THREE} from './common.mjs';
const {Vector3,Quaternion}=THREE,D='C:/Users/PC/Downloads/',OUT='D:/Claude/MDLxL-TestModels/tune-swing/flails/';
const CFG={
 Behemot:{src:D+'Behemot Rider (by Callahan).mdx',parent:31,chain:[40,41],ball:42,drop:[39],start:[-16,-48,130],end:[97,-50,128]},
 Wolfrider:{src:D+'Wolfrider.mdx',parent:21,chain:[26,28],ball:27,start:[12,-31.7,78],end:[57,-31.8,78]},
 Gor:{src:'D:/Claude/tmp/flails/gor/Gor Flail.mdx',parent:1,chain:[2,3],ball:9,start:null,end:null},
 Tauren:{src:D+'Tauren.mdx',parent:7,chain:[23,36],ball:37,unused:[63,64,65],start:null,end:null,axisFrom:7},
};
const line=(g,v)=>new Vector3(g.Vertices[v*3],g.Vertices[v*3+1],g.Vertices[v*3+2]);
fs.mkdirSync(OUT+'original',{recursive:true});fs.mkdirSync(OUT+'rigged',{recursive:true});
for(const [name,c] of Object.entries(CFG)){
 const m=read(c.src),by=new Map(nodes(m).map(n=>[n.ObjectId,n])),piv=id=>new Vector3(...m.PivotPoints[id]),flail=new Set([...c.chain,c.ball,...(c.drop||[])]);
 const groupsOf=(g,v)=>[...g.Groups[g.VertexGroup[v]]],verts=[];
 m.Geosets.forEach((g,gi)=>{for(let v=0;v<g.VertexGroup.length;v++){const l=groupsOf(g,v);if(l.some(x=>flail.has(x)))verts.push({g,gi,v,l,ball:l.length===1&&l[0]===c.ball})}});
 // chain cards: every flail vertex that is not part of the ball's own solid part
 const ballParts=name==='Behemot'?[13]:null,isBall=x=>ballParts?ballParts.includes(x.gi):x.ball&&!(name==='Wolfrider'&&x.gi===6);
 const cards=verts.filter(x=>!isBall(x)),balls=verts.filter(isBall);
 let start=c.start&&new Vector3(...c.start),end=c.end&&new Vector3(...c.end);
 const old=c.chain.concat(c.ball).map(piv);start??=old[0].clone();end??=old[2].clone();
 let turned=0;
 if(c.axisFrom!=null){ // Tauren: swing the hanging chain up onto the stick's own axis, about the stick's tip
  const pts=[];m.Geosets.forEach(g=>{for(let v=0;v<g.VertexGroup.length;v++){const l=groupsOf(g,v);if(l.length===1&&l[0]===c.axisFrom)pts.push(line(g,v))}});
  // the stick is what reaches furthest from the fist: take its two ends
  const tip=cards.map(x=>line(x.g,x.v)).filter(p=>p.z>50).reduce((s,p)=>s.add(p),new Vector3()).divideScalar(cards.filter(x=>line(x.g,x.v).z>50).length);
  const far=pts.slice().sort((a,b)=>b.distanceTo(tip)-a.distanceTo(tip)).slice(0,4).reduce((s,p)=>s.add(p),new Vector3()).divideScalar(4);
  const axis=tip.clone().sub(far).normalize(),hang=end.clone().sub(tip).normalize(),q=new Quaternion().setFromUnitVectors(hang,axis);turned=2*Math.acos(Math.abs(q.w))*57.3;
  const tipSet=new Set(cards.filter(x=>line(x.g,x.v).z>50));
  for(const x of verts){if(tipSet.has(x))continue;const p=line(x.g,x.v).sub(tip).applyQuaternion(q).add(tip),n=new Vector3(x.g.Normals[x.v*3],x.g.Normals[x.v*3+1],x.g.Normals[x.v*3+2]).applyQuaternion(q);x.g.Vertices.set(p.toArray(),x.v*3);x.g.Normals.set(n.toArray(),x.v*3)}
  start=tip.clone();end=end.clone().sub(tip).applyQuaternion(q).add(tip);
  console.log('  stick from',far.toArray().map(Math.round),'to',tip.toArray().map(Math.round));
 }
 // pivots evenly on one line
 const mid=start.clone().lerp(end,.5),P=[start,mid,end],ids=[...c.chain,c.ball];
 const set=(id,p)=>{m.PivotPoints[id]=Float32Array.from(p.toArray());const n=by.get(id);if(n.PivotPoint)n.PivotPoint=m.PivotPoints[id]};
 ids.forEach((id,k)=>{const n=by.get(id);set(id,P[k]);for(const t of ['Translation','Rotation','Scaling'])delete n[t];n.Name=['FlailChain_1','FlailChain_2','Flail_Ball'][k];n.Parent=k?ids[k-1]:c.parent;n.Flags&=~7});
 // skin: ball solid to the ball; cards by place along the line
 const dir=end.clone().sub(start),L=dir.length();dir.normalize();
 const groupIndex=(g,list)=>{let k=g.Groups.findIndex(x=>x.length===list.length&&list.every((y,i)=>[...x][i]===y));if(k<0){g.Groups.push([...list]);k=g.Groups.length-1;g.TotalGroupsCount=g.Groups.reduce((s,x)=>s+x.length,0)}assert.ok(k<256);return k};
 for(const x of balls)x.g.VertexGroup[x.v]=groupIndex(x.g,[c.ball]);
 const at={};for(const x of cards){const s=line(x.g,x.v).sub(start).dot(dir)/L;const key=s<.08?'root':s<.42?'chain1':s<.58?'joint':s<.92?'chain2':'end';
  x.g.VertexGroup[x.v]=groupIndex(x.g,{root:[ids[0]],chain1:[ids[0]],joint:[ids[0],ids[1]],chain2:[ids[1]],end:[ids[1]]}[key]);(at[key]??=[]).push(+s.toFixed(2))}
 // a leftover chain root or helper keeps nothing that moves
 for(const id of [...(c.drop||[]),...(c.unused||[])]){const n=by.get(id);for(const t of ['Translation','Rotation','Scaling'])delete n[t];n.Parent=c.parent}
 fs.copyFileSync(c.src,OUT+'original/'+name+'.mdx');fs.writeFileSync(OUT+'rigged/'+name+'.mdx',Buffer.from(generateMDX(m)));
 // check on disk
 const r=read(OUT+'rigged/'+name+'.mdx'),o=read(c.src),pp=ids.map(id=>new Vector3(...r.PivotPoints[id])),bend=pp[1].clone().sub(pp[0]).angleTo(pp[2].clone().sub(pp[1]))*57.3;
 const keys=n=>['Translation','Rotation','Scaling'].reduce((s,t)=>s+(n[t]?.Keys.length||0),0);
 for(const n of nodes(o))if(!flail.has(n.ObjectId)&&!(c.unused||[]).includes(n.ObjectId))assert.deepEqual(nodes(r).find(x=>x.ObjectId===n.ObjectId),n,name+' '+n.Name+' changed');
 const bc=new Vector3();balls.forEach(x=>bc.add(line(x.g,x.v)));bc.divideScalar(balls.length);const rad=Math.max(...balls.map(x=>line(x.g,x.v).distanceTo(bc)));
 console.log(name.padEnd(10),'bones',ids.join('→'),'on',by.get(c.parent).Name,'| keys left',ids.map(id=>keys(nodes(r).find(n=>n.ObjectId===id))).join(','),'| bend',bend.toFixed(2)+'°','turned',turned.toFixed(0)+'°','| links',pp[0].distanceTo(pp[1]).toFixed(1),pp[1].distanceTo(pp[2]).toFixed(1),'ball centre off line',bc.clone().sub(start).projectOnPlane(dir).length().toFixed(1),'radius',rad.toFixed(0),'| cards',JSON.stringify(Object.fromEntries(Object.entries(at).map(([k,v])=>[k,v.length]))));
}
fs.copyFileSync('C:/Users/PC/Desktop/TakeWith/Nine/BazokaGuy.mdx',OUT+'original/BazokaGuy_accepted.mdx');fs.copyFileSync('D:/Claude/tmp/flails/gor/gor.blp',OUT+'original/gor.blp');fs.copyFileSync('D:/Claude/tmp/flails/gor/gor.blp',OUT+'rigged/gor.blp');
