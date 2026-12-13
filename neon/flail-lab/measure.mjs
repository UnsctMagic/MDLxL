// node measure.mjs [--out dir] [--settings '{"weight":13}'] [--only Name] [--clips regexp] [--bad dx,dy,dz | --badarm x,y,z] [--scale k] [--json file] [--short]
// engine result vs hand-made original, every fighting/idle clip.
//  Gor's original is measured from its handle's grip by the older column; 'from the chain's top' compares the flail itself.
//  --bad     hangs the flail (bones and skin) elsewhere; --badarm carries the bone that holds it along x,y,z and back.
import fs from 'node:fs';import {read,generateMDX,nodes,buildTune,applyTune,THREE} from './common.mjs';import {sampledNode} from './refsample.mjs';
const {Vector3}=THREE,arg=k=>{const i=process.argv.indexOf('--'+k);return i<0?null:process.argv[i+1]},MAIN=process.argv[1].endsWith('measure.mjs');
const SET=JSON.parse(MAIN&&arg('settings')||'{}'),OUT=arg('out'),DIR=process.env.FLAILS||'D:/Claude/MDLxL-TestModels/tune-swing/flails/';
export const MODELS={Behemot:{o:[39,40,41,42],r:[40,41,42],arm:/^(Arm[123]_R)$/},Wolfrider:{o:[26,28,27],r:[26,28,27],arm:/rider r /},Gor:{o:[1,2,3,9],r:[2,3,9],arm:/W_handle|handR|HandR|forearmR|LowerArmR|UpArmR/},Tauren:{o:[63,64,65,23,36,37],r:[23,36,37],arm:/handR|HandR|forearmR|LowerArmR|UpArmR/}};
// The links as drawn (top of the chain to the ball), for the bend: the bones that carry the chain's own skin.
const LINKS={Behemot:[39,40,41,42],Wolfrider:[26,28,27],Gor:[2,3,9],Tauren:[23,36,37]};
export const SKIP=/Decay|Portrait(?! Talk)|Dissipate|Death/;const skip=SKIP;
export const swingOf=(c,set)=>{const ballMark={kind:'ball',...Object.fromEntries(['weight','size','overlap','bounce'].filter(k=>k in set).map(k=>[k,set[k]]))},link={kind:'chain',...('slack'in set?{slack:set.slack}:{})};
 return{amount:set.amount??1,...('keepPose'in set?{keepPose:set.keepPose}:{}),...('stiff'in set?{stiff:set.stiff}:{}),bones:{[c.r[0]]:link,[c.r[1]]:{...link},[c.r[2]]:ballMark}}};
/** A hand path that leaves no clean way: the flail hung elsewhere, or the holding bone carried through the body and back. */
export function makeBad(m,i,c,{bad,badarm}={}){if(bad){for(const id of c.r)for(let x=0;x<3;x++)m.PivotPoints[id][x]+=bad[x];for(const g of m.Geosets)for(let v=0;v<g.VertexGroup.length;v++)if([...g.Groups[g.VertexGroup[v]]].some(x=>c.r.includes(x)))for(let x=0;x<3;x++)g.Vertices[v*3+x]+=bad[x]}
 if(badarm){const holder=nodes(m).find(n=>n.ObjectId===nodes(m).find(n=>n.ObjectId===c.r[0]).Parent),[a,e]=m.Sequences[i].Interval;holder.Translation={LineType:1,InterpolationType:1,GlobalSeqId:null,Keys:[...Array(13)].map((_,k)=>({Frame:Math.round(a+(e-a)*k/12),Vector:Float32Array.from(badarm.map(x=>x*Math.sin(Math.PI*k/12)))}))}}return m}
export function scaleModel(m,k){for(const g of m.Geosets)for(let i=0;i<g.Vertices.length;i++)g.Vertices[i]*=k;for(const p of m.PivotPoints)for(let i=0;i<3;i++)p[i]*=k;
 for(const n of [...nodes(m),...(m.Attachments||[])]){if(n.PivotPoint&&!m.PivotPoints.includes(n.PivotPoint))for(let i=0;i<3;i++)n.PivotPoint[i]*=k;for(const key of n.Translation?.Keys||[])for(const f of['Vector','InTan','OutTan'])if(key[f])for(let i=0;i<key[f].length;i++)key[f][i]*=k}return m}
// ball centre = middle of its own skin; radius = mean vertex distance
function prep(m,flail,ball,arm){const c=new Vector3(),pts=[];const body=[],tris=[];const armIds=new Set(nodes(m).filter(n=>arm.test(n.Name)).map(n=>n.ObjectId)),fl=new Set(flail);
 m.Geosets.forEach(g=>{const tx=m.Materials[g.MaterialID].Layers.map(l=>m.Textures[l.TextureID]);if(tx.some(t=>t.ReplaceableId===2&&g.Faces.length/3<=12)||/gutz|glow|shock|cloud/i.test(tx[0].Image||''))return;const at=[];
  for(let v=0;v<g.VertexGroup.length;v++){const l=[...g.Groups[g.VertexGroup[v]]],p=new Vector3(...g.Vertices.slice(v*3,v*3+3));at.push(-1);if(l.length===1&&l[0]===ball)pts.push(p);else if(!l.some(x=>fl.has(x)||armIds.has(x))){at[v]=body.length;body.push([p,l])}}
  for(let f=0;f<g.Faces.length;f+=3){const t=[0,1,2].map(x=>at[g.Faces[f+x]]);if(t.every(x=>x>=0))tris.push(t)}});
 pts.forEach(p=>c.add(p));c.divideScalar(pts.length);const r=pts.reduce((s,p)=>s+p.distanceTo(c),0)/pts.length;return{c,r,body,tris}}
const rootOf=flail=>flail.length>3&&flail.includes(39)?39:flail[0];
// Distance from a point to the body's surface, negative inside (the winding number tells inside, so open pieces do no harm).
const pa=new Vector3(),pb=new Vector3(),pc=new Vector3(),tri=new THREE.Triangle(),near=new Vector3();
function solid(p,q,tris){let d=1e9,w=0;for(const[a,b,c]of tris){pa.copy(q[a]).sub(p);pb.copy(q[b]).sub(p);pc.copy(q[c]).sub(p);const A=pa.length(),B=pb.length(),C=pc.length();if(pa.distanceToSquared(pb)<1e-8||pb.distanceToSquared(pc)<1e-8||pc.distanceToSquared(pa)<1e-8)continue;
  const det=pa.x*(pb.y*pc.z-pb.z*pc.y)-pa.y*(pb.x*pc.z-pb.z*pc.x)+pa.z*(pb.x*pc.y-pb.y*pc.x);if(Math.abs(det)<1e-9)continue;w+=2*Math.atan2(det,A*B*C+pa.dot(pb)*C+pb.dot(pc)*A+pc.dot(pa)*B);
  if(Math.min(A,B,C)-Math.max(pa.distanceTo(pb),pb.distanceTo(pc),pc.distanceTo(pa))>d)continue;tri.set(q[a],q[b],q[c]);tri.closestPointToPoint(p,near);d=Math.min(d,near.distanceTo(p))}
 return Math.abs(w)/(4*Math.PI)>.5?-d:d}
export function track(m,i,flail,ball,arm,step=1000/60,links=null){const P=prep(m,flail,ball,arm),[a,e]=m.Sequences[i].Interval,n=Math.max(8,Math.round((e-a)/step)),rows=[];const root=rootOf(flail);const v=new Vector3();
 const pose=P.body.map(()=>new Vector3());
 for(let k=0;k<=n;k++){const w=sampledNode(m,i,a+(e-a)*k/n);const b=P.c.clone().applyMatrix4(w(ball)),h=new Vector3(...m.PivotPoints[root]).applyMatrix4(w(root));
  let near=1e9,chain=1e9;P.body.forEach(([p,l],x)=>{const q=pose[x].set(0,0,0);for(const id of l)q.add(v.copy(p).applyMatrix4(w(id)));q.divideScalar(l.length);near=Math.min(near,q.distanceTo(b));for(const f of[.35,.6,.8])chain=Math.min(chain,v.copy(h).lerp(b,f).distanceTo(q))});
  const row={b,h,top:links?null:undefined,gap:near-P.r,chain};
  if(links){const pts=links.map(id=>new Vector3(...m.PivotPoints[id]).applyMatrix4(w(id)));pts.push(b);row.pts=pts;row.top=pts[0];row.solid=solid(b,pose,P.tris)-P.r;row.link=1e9;const all=pts.slice(1).reduce((s,p,x)=>s+p.distanceTo(pts[x]),0);let run=0;
   for(let x=1;x<pts.length;x++){const L=pts[x].distanceTo(pts[x-1]);for(let s=0;s<3;s++){const f=s/3;if((run+L*f)/all<.3||all-run-L*f<P.r)continue;row.link=Math.min(row.link,solid(v.copy(pts[x-1]).lerp(pts[x],f).clone(),pose,P.tris))}run+=L}}
  rows.push(row)}
 return{rows,r:P.r,dt:(e-a)/n/1000}}
export function stats(T){const R=T.rows,vel=R.slice(1).map((x,k)=>x.b.clone().sub(R[k].b).divideScalar(T.dt)),acc=vel.slice(1).map((x,k)=>x.clone().sub(vel[k]).length()/T.dt);
 const sharp=vel.slice(1).map((x,k)=>Math.min(x.length(),vel[k].length())>250?x.angleTo(vel[k])*57.3:0);
 return{speed:Math.max(...vel.map(v=>v.length())),acc:Math.max(...acc)/1000,turn:Math.max(...sharp),gap:Math.min(...R.map(x=>x.gap)),inside:100*R.filter(x=>x.gap<-.35*T.r).length/R.length,chain:Math.min(...R.map(x=>x.chain)),close:R[0].b.distanceTo(R.at(-1).b),path:vel.reduce((s,v)=>s+v.length()*T.dt,0),floor:Math.min(...R.map(x=>x.b.z-T.r))}}
// Rest, bend (240/s), jerk and end lurch (1/30 s) in degrees and % of the chain's length; `fine` is a track at 240 per second.
export function more(m,i,flail,ball,arm,fine,coarse){const R=fine.rows,down=r=>{const u=r.b.clone().sub(r.top).normalize();return Math.acos(Math.max(-1,Math.min(1,-u.z)))*57.3};
 const L=Math.max(...R.map(r=>r.b.distanceTo(r.top))),sp=coarse.rows.slice(1).map((x,k)=>x.b.distanceTo(coarse.rows[k].b));let bendMax=0,bendSum=0,count=0;
 for(const r of R)for(let x=1;x<r.pts.length-1;x++){const u=r.pts[x].clone().sub(r.pts[x-1]),w=r.pts[x+1].clone().sub(r.pts[x]);if(Math.min(u.length(),w.length())<.02*L)continue;const b=u.angleTo(w)*57.3;bendMax=Math.max(bendMax,b);bendSum+=b;count++}
 const dirs=coarse.rows.map((r,k)=>{const f=R[Math.round(k*(R.length-1)/(coarse.rows.length-1))];return f.b.clone().sub(f.top).normalize()}),turn=dirs.slice(1).map((u,k)=>u.angleTo(dirs[k])*57.3);
 return{tops:R.filter((_,k)=>k%4===0).map(r=>r.b.clone().sub(r.top).normalize().toArray()),rest0:down(R[0]),rest1:down(R.at(-1)),deep:Math.min(...R.map(r=>r.gap)),solid:Math.min(...R.map(r=>r.solid)),link:Math.min(...R.map(r=>r.link)),low:Math.min(...R.map(r=>r.b.z-fine.r)),in240:100*R.filter(r=>r.solid<-.25*fine.r).length/R.length,
  bend:bendSum/Math.max(1,count),bendMax,jerk:Math.max(...sp.slice(1).map((x,k)=>Math.abs(x-sp[k])))/L*100,lurch:Math.max(...sp.slice(-2))/L*100,first:Math.max(...sp.slice(0,1))/L*100,step:Math.max(...turn),r:fine.r,L}}
const f1=x=>x.toFixed(0).padStart(5),cache=process.env.FLAIL_CACHE||'D:/Claude/tmp/flails/opus/cache';
export function measureClip(name,i,{set=SET,bad=null,badarm=null,scale=1,engine=true,link=true}={}){const c=MODELS[name],o=read(DIR+'original/'+name+'.mdx'),key=`${cache}/${name}-${i}.json`;let A;
 if(fs.existsSync(key)){A=JSON.parse(fs.readFileSync(key))}
 else{const T=track(o,i,c.o,c.o.at(-1),c.arm);A={...stats(T),...more(o,i,c.o,c.o.at(-1),c.arm,track(o,i,c.o,c.o.at(-1),c.arm,1000/240,LINKS[name]),track(o,i,c.o,c.o.at(-1),c.arm,1000/30)),dirs:T.rows.map(x=>x.b.clone().sub(x.h).normalize().toArray())};fs.mkdirSync(cache,{recursive:true});fs.writeFileSync(key,JSON.stringify(A))}
 const m=makeBad(read(DIR+'rigged/'+name+'.mdx'),i,c,{bad,badarm});if(scale!==1)scaleModel(m,scale);const t0=performance.now(),built=buildTune(m,i,{sequence:i,actor:'both',parts:{},sources:{},swing:swingOf(c,set)}),ms=performance.now()-t0;applyTune(m,i,built);
 const T=track(m,i,c.r,c.r[2],c.arm),B={...stats(T),...more(m,i,c.r,c.r[2],c.arm,track(m,i,c.r,c.r[2],c.arm,1000/240,c.r),track(m,i,c.r,c.r[2],c.arm,1000/30)),ms};
 const dirs=T.rows.map(x=>x.b.clone().sub(x.h).normalize());B.dirs=dirs.map(x=>x.toArray());B.off=dirs.reduce((s,u,k)=>s+u.angleTo(new Vector3(...A.dirs[k]))*57.3,0)/dirs.length;
 B.offTop=B.tops.reduce((s,u,k)=>s+new Vector3(...u).angleTo(new Vector3(...A.tops[Math.min(k,A.tops.length-1)]))*57.3,0)/B.tops.length;
 return{name,seq:o.Sequences[i].Name,loop:!o.Sequences[i].NonLooping,o:A,e:B,built,model:m}}
const p=x=>`${f1(x.speed)} ${f1(x.acc)} ${f1(x.turn)} ${f1(x.gap)} ${f1(x.inside)} ${f1(x.chain)} ${f1(x.close)} ${f1(x.path)} ${f1(x.floor)}`;
const p2=x=>`| ${f1(x.rest0)} ${f1(x.rest1)} | ${f1(x.deep)} ${f1(x.solid)} ${f1(x.link)} ${f1(x.low)} ${f1(x.in240)} | ${f1(x.bend)} ${f1(x.bendMax)} | ${f1(x.jerk)} ${f1(x.lurch)} ${f1(x.step)}`;
/** What breaks the plan's pass marks (notes/PLAN.md step 0). */
export function marks(x){const{o,e,loop}=x,R=[],attack=/Attack|Spell|Slam/.test(x.seq)&&!loop;if(!loop){if(e.rest0>25||e.rest1>25)R.push(`rest ${e.rest0.toFixed(0)}/${e.rest1.toFixed(0)}`);if(e.lurch>35)R.push(`end lurch ${e.lurch.toFixed(0)}`);if(e.jerk>o.jerk*1.25)R.push(`jerk ${e.jerk.toFixed(0)} > ${(o.jerk*1.25).toFixed(0)}`)}
 if(e.deep<Math.min(0,o.deep)-.5||e.deep<-.25*e.r)R.push(`ball in ${e.deep.toFixed(0)} (orig ${o.deep.toFixed(0)}, limit ${(-.25*e.r).toFixed(0)})`);if(e.low<Math.min(0,o.low)-.5||e.low<-.25*e.r)R.push(`floor ${e.low.toFixed(0)}`);
 if(attack&&(e.bend<3||e.bend>15))R.push(`bend mean ${e.bend.toFixed(1)}`);if(e.bendMax>60)R.push(`bend max ${e.bendMax.toFixed(0)}`);
 if(loop){const v=o.speed<150?e.speed<150:e.speed>=.5*o.speed&&e.speed<=1.5*o.speed;if(!v)R.push(`energy ${e.speed.toFixed(0)} vs ${o.speed.toFixed(0)}`)}return R}
if(MAIN){const num=s=>s?.split(',').map(Number),bad=num(arg('bad')),badarm=num(arg('badarm')),scale=Number(arg('scale')||1),clips=arg('clips')?new RegExp(arg('clips')):null,short=process.argv.includes('--short'),all=[];
 console.log('settings',JSON.stringify(SET),bad?`bad ${bad}`:'',badarm?`badarm ${badarm}`:'',scale!==1?`scale ${scale}`:'','\n  speed u/s | acc k u/s² | sharpest turn °/frame at speed | gap ball surface→body | % frames inside | chain→body | start-end | path length | floor'
  +'\n  | rest first last ° from down | 240/s: ball→corners  ball→surface  link→surface  ball→floor  % ball inside | link bend mean max | jerk  end lurch % of chain per 1/30 s  biggest direction step °');
 for(const name of Object.keys(MODELS)){if(arg('only')&&!name.startsWith(arg('only')))continue;const base=read(DIR+'rigged/'+name+'.mdx');
  for(const[i,s]of base.Sequences.entries()){if(skip.test(s.Name)||clips&&!clips.test(name+'/'+s.Name))continue;const x=measureClip(name,i,{bad,badarm,scale}),bad2=marks(x);
   if(short)console.log(`${(name+' / '+s.Name).padEnd(26)} off ${f1(x.e.off)} ${f1(x.e.offTop)} turn ${f1(x.e.turn)} path ${f1(x.e.path)}/${f1(x.o.path)} speed ${f1(x.e.speed)}/${f1(x.o.speed)} ${p2(x.e)} ${x.e.ms.toFixed(0)}ms ${bad2.length?'  MISSES '+bad2.join('; '):''}`);
   else console.log(`${name} / ${s.Name}${s.NonLooping?'':' (loop)'}\n   original ${p(x.o)} ${p2(x.o)}\n   engine   ${p(x.e)} ${p2(x.e)}   mean direction off original ${x.e.off.toFixed(0)}° (from the chain's top ${x.e.offTop.toFixed(0)}°)  ${x.e.ms.toFixed(0)} ms${bad2.length?'\n   misses: '+bad2.join('; '):''}`);
   const keep=({dirs,tops,...r})=>r;all.push({name,seq:s.Name,loop:x.loop,o:keep(x.o),e:keep(x.e),misses:bad2});
   if(OUT){fs.mkdirSync(OUT,{recursive:true});const file=`${OUT}/${name}.mdx`;let m=fs.existsSync(file)?read(file):null;if(!m){m=read(DIR+'rigged/'+name+'.mdx');if(bad)makeBad(m,i,MODELS[name],{bad})}if(badarm)makeBad(m,i,MODELS[name],{badarm});applyTune(m,i,x.built);fs.writeFileSync(file,Buffer.from(generateMDX(m)))}}}
 const at=all.filter(x=>!x.loop),mean=(a,f)=>a.reduce((s,x)=>s+f(x),0)/Math.max(1,a.length),ms=all.map(x=>x.e.ms).sort((a,b)=>a-b);
 console.log(`ALL ${all.length} clips, ${all.filter(x=>x.misses.length).length} miss a mark | attacks: off ${mean(at,x=>x.e.off).toFixed(0)}° (top ${mean(at,x=>x.e.offTop).toFixed(0)}°) turn ${mean(at,x=>x.e.turn).toFixed(0)} jerk ${mean(at,x=>x.e.jerk).toFixed(0)}/${mean(at,x=>x.o.jerk).toFixed(0)} | build ms mean ${mean(all,x=>x.e.ms).toFixed(0)} median ${ms[ms.length>>1]?.toFixed(0)} slowest ${ms.at(-1)?.toFixed(0)}`);
 if(arg('json'))fs.writeFileSync(arg('json'),JSON.stringify(all,null,1))}
