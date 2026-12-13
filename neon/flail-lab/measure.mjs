// node measure.mjs [--out dir] [--settings '{"weight":13}'] [--only Name] : engine result vs hand-made original, every fighting/idle clip
import fs from 'node:fs';import {read,generateMDX,nodes,buildTune,applyTune,THREE} from './common.mjs';import {sampledNode} from './refsample.mjs';
const {Vector3}=THREE,arg=k=>{const i=process.argv.indexOf('--'+k);return i<0?null:process.argv[i+1]};
const SET=JSON.parse(arg('settings')||'{}'),OUT=arg('out'),DIR=process.env.FLAILS||'D:/Claude/MDLxL-TestModels/tune-swing/flails/';
export const MODELS={Behemot:{o:[39,40,41,42],r:[40,41,42],arm:/^(Arm[123]_R)$/},Wolfrider:{o:[26,28,27],r:[26,28,27],arm:/rider r /},Gor:{o:[1,2,3,9],r:[2,3,9],arm:/W_handle|handR|HandR|forearmR|LowerArmR|UpArmR/},Tauren:{o:[63,64,65,23,36,37],r:[23,36,37],arm:/handR|HandR|forearmR|LowerArmR|UpArmR/}};
const skip=/Decay|Portrait|Dissipate|Death|Hit/;
// ball centre = middle of its own skin; radius = mean vertex distance
function prep(m,flail,ball,arm){const c=new Vector3(),pts=[];const body=[];const armIds=new Set(nodes(m).filter(n=>arm.test(n.Name)).map(n=>n.ObjectId)),fl=new Set(flail);
 m.Geosets.forEach(g=>{const tx=m.Materials[g.MaterialID].Layers.map(l=>m.Textures[l.TextureID]);if(tx.some(t=>t.ReplaceableId===2&&g.Faces.length/3<=12)||/gutz|glow|shock|cloud/i.test(tx[0].Image||''))return;
  for(let v=0;v<g.VertexGroup.length;v++){const l=[...g.Groups[g.VertexGroup[v]]],p=new Vector3(...g.Vertices.slice(v*3,v*3+3));if(l.length===1&&l[0]===ball)pts.push(p);else if(!l.some(x=>fl.has(x)||armIds.has(x)))body.push([p,l])}});
 pts.forEach(p=>c.add(p));c.divideScalar(pts.length);const r=pts.reduce((s,p)=>s+p.distanceTo(c),0)/pts.length;return{c,r,body}}
export function track(m,i,flail,ball,arm,step=1000/60){const P=prep(m,flail,ball,arm),[a,e]=m.Sequences[i].Interval,n=Math.max(8,Math.round((e-a)/step)),rows=[];const root=flail.length>3&&flail.includes(39)?39:flail[0];const v=new Vector3(),q=new Vector3();
 for(let k=0;k<=n;k++){const w=sampledNode(m,i,a+(e-a)*k/n);const b=P.c.clone().applyMatrix4(w(ball)),h=new Vector3(...m.PivotPoints[root]).applyMatrix4(w(root));
  let near=1e9,chain=1e9;for(const[p,l]of P.body){q.set(0,0,0);for(const id of l)q.add(v.copy(p).applyMatrix4(w(id)));q.divideScalar(l.length);near=Math.min(near,q.distanceTo(b));for(const f of[.35,.6,.8])chain=Math.min(chain,v.copy(h).lerp(b,f).distanceTo(q))}
  rows.push({b,h,gap:near-P.r,chain})}
 return{rows,r:P.r,dt:(e-a)/n/1000}}
const f1=x=>x.toFixed(0).padStart(5);
export function stats(T){const R=T.rows,vel=R.slice(1).map((x,k)=>x.b.clone().sub(R[k].b).divideScalar(T.dt)),acc=vel.slice(1).map((x,k)=>x.clone().sub(vel[k]).length()/T.dt);
 const sharp=vel.slice(1).map((x,k)=>Math.min(x.length(),vel[k].length())>250?x.angleTo(vel[k])*57.3:0);
 return{speed:Math.max(...vel.map(v=>v.length())),acc:Math.max(...acc)/1000,turn:Math.max(...sharp),gap:Math.min(...R.map(x=>x.gap)),inside:100*R.filter(x=>x.gap<-.35*T.r).length/R.length,chain:Math.min(...R.map(x=>x.chain)),close:R[0].b.distanceTo(R.at(-1).b),path:vel.reduce((s,v)=>s+v.length()*T.dt,0),floor:Math.min(...R.map(x=>x.b.z-T.r))}}
if(process.argv[1].endsWith('measure.mjs')){
 console.log('settings',JSON.stringify(SET),'  speed u/s | acc k u/s² | sharpest turn °/frame at speed | gap ball surface→body | % frames inside | chain→body | start-end | path length | floor');
 for(const[name,c]of Object.entries(MODELS)){if(arg('only')&&!name.startsWith(arg('only')))continue;const o=read(DIR+'original/'+name+'.mdx'),base=read(DIR+'rigged/'+name+'.mdx');let far=0,cmp=0;
  for(const[i,s]of base.Sequences.entries()){if(skip.test(s.Name))continue;const m=read(DIR+'rigged/'+name+'.mdx');
   const ballMark={kind:'ball',...Object.fromEntries(['weight','size','overlap','bounce'].filter(k=>k in SET).map(k=>[k,SET[k]]))},link={kind:'chain',...('slack'in SET?{slack:SET.slack}:{})};
   const swing={amount:SET.amount??1,...('keepPose'in SET?{keepPose:SET.keepPose}:{}),...('stiff'in SET?{stiff:SET.stiff}:{}),bones:{[c.r[0]]:link,[c.r[1]]:{...link},[c.r[2]]:ballMark}};
   const built=buildTune(m,i,{sequence:i,actor:'both',parts:{},sources:{},swing});applyTune(m,i,built);
   const A=track(o,i,c.o,c.o.at(-1),c.arm),B=track(m,i,c.r,c.r[2],c.arm);const sa=stats(A),sb=stats(B);
   const dir=A.rows.map((x,k)=>{const u=x.b.clone().sub(x.h),v=B.rows[k].b.clone().sub(B.rows[k].h);return u.angleTo(v)*57.3});const mean=dir.reduce((s,x)=>s+x,0)/dir.length;
   const p=x=>`${f1(x.speed)} ${f1(x.acc)} ${f1(x.turn)} ${f1(x.gap)} ${f1(x.inside)} ${f1(x.chain)} ${f1(x.close)} ${f1(x.path)} ${f1(x.floor)}`;
   console.log(`${name} / ${s.Name}${s.NonLooping?'':' (loop)'}\n   original ${p(sa)}\n   engine   ${p(sb)}   mean direction off original ${mean.toFixed(0)}°`);
   if(OUT){fs.mkdirSync(OUT,{recursive:true});const file=`${OUT}/${name}.mdx`,all=fs.existsSync(file)?read(file):read(DIR+'rigged/'+name+'.mdx');applyTune(all,i,built);fs.writeFileSync(file,Buffer.from(generateMDX(all)))}}}}
