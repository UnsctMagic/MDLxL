// BazokaGuy must not move: the flail's keys of Attack - 3 and the Spin, head marked and not.
// node frozen.mjs --save | node frozen.mjs   (compares to sweeps/frozen14.json within 1e-6). BazokaGuy20's Spin has no keys: shown only.
import fs from 'node:fs';import {read,nodes,buildTune,applyTune,idOf} from './common.mjs';
const T='D:/Claude/MDLxL-TestModels/tune-swing/',HERE=new URL('./sweeps/frozen14.json',import.meta.url);const out={};
for(const file of['BazokaGuy_NeonBase','BazokaGuy_Attack3','BazokaGuy20'])for(const head of[false,true])for(const name of['Attack - 3','Attack Walk Stand Spin']){const m=read(T+file+'.mdx'),i=m.Sequences.findIndex(s=>s.Name===name);if(i<0)continue;const bones={};
 if(head)bones[idOf(m,'Flail_Base')]={kind:'chain'};for(const n of[1,2,3]){bones[idOf(m,`Flail_Chain${n}_1`)]={kind:'chain'};bones[idOf(m,`Flail_Chain${n}_2`)]={kind:'chain'};bones[idOf(m,`Flail_Ball${n}`)]={kind:'ball'}}
 applyTune(m,i,buildTune(m,i,{sequence:i,actor:'both',parts:{},sources:{},swing:{bones}}));const [a,e]=m.Sequences[i].Interval;
 for(const id of Object.keys(bones).map(Number)){const n=nodes(m).find(x=>x.ObjectId===id);out[`${file} ${head?'head':'nohead'} ${name} ${n.Name}`]=n.Rotation.Keys.filter(k=>k.Frame>=a&&k.Frame<=e).map(k=>[k.Frame,...k.Vector])}}
if(process.argv.includes('--save')){fs.writeFileSync(HERE,JSON.stringify(out));console.log('saved',Object.keys(out).length,'tracks')}
else{const was=JSON.parse(fs.readFileSync(HERE)),worst={};for(const[k,keys]of Object.entries(was)){const now=out[k],g=k.replace(/ Flail_\S+$/,'');let d=now?.length===keys.length?0:Infinity;if(d===0)keys.forEach((row,x)=>row.forEach((v,y)=>{d=Math.max(d,Math.abs(v-now[x][y]))}));worst[g]=Math.max(worst[g]??0,d)}
 let bad=false;for(const[g,d]of Object.entries(worst)){const free=g.startsWith('BazokaGuy20');if(!free&&!(d<=1e-6))bad=true;console.log(`${free?(d<=1e-6?'same   ':'moves  '):d<=1e-6?'same   ':'CHANGED'} ${g}  biggest key difference ${d.toExponential(1)}`)}process.exitCode=bad?1:0}
