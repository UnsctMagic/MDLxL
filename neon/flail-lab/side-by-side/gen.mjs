// node gen.mjs old|new  -> posed frames (60 per second) for the side-by-side page
import fs from 'node:fs';import {pathToFileURL} from 'node:url';
const LAB='D:/Claude/MDLxL/.claude/worktrees/neon-tune-swing/neon/flail-lab/';const imp=f=>import(pathToFileURL(LAB+f));
const {read,nodes,buildTune,applyTune,THREE,idOf}=await imp('common.mjs');const {sampledNode}=await imp('refsample.mjs');const {MODELS,swingOf,makeBad}=await imp('measure.mjs');
const who=process.argv[2],D='D:/Claude/MDLxL-TestModels/tune-swing/',out={};
function pose(m,name,chain,ball){const i=m.Sequences.findIndex(s=>s.Name===name),[a,e]=m.Sequences[i].Interval,n=Math.round((e-a)/1000*60),ch=new Set(chain),bl=new Set(ball),v=new THREE.Vector3(),q=new THREE.Vector3();
 const gs=m.Geosets.filter(g=>{const tex=m.Materials[g.MaterialID].Layers.map(l=>m.Textures[l.TextureID]);return!(g.Faces.length/3<=12&&tex.some(t=>t?.ReplaceableId===2||/glow|shock|cloud/i.test(t?.Image||''))||/gutz/i.test(tex[0]?.Image||''))});
 const idx=[],kind=[],owners=[];let base=0;for(const g of gs){for(const f of g.Faces)idx.push(base+f);for(let x=0;x<g.VertexGroup.length;x++){const l=[...g.Groups[g.VertexGroup[x]]];owners.push([g.Vertices[x*3],g.Vertices[x*3+1],g.Vertices[x*3+2],l]);kind.push(l.every(b=>bl.has(b))?2:l.some(b=>ch.has(b)||bl.has(b))?1:0)}base+=g.VertexGroup.length}
 const buf=new Int16Array((n+1)*owners.length*3);let p=0;for(let k=0;k<=n;k++){const w=sampledNode(m,i,a+(e-a)*k/n);for(const[x,y,z,l]of owners){q.set(0,0,0);for(const b of l)q.add(v.set(x,y,z).applyMatrix4(w(b)));q.divideScalar(l.length||1);buf[p++]=Math.round(q.x*10);buf[p++]=Math.round(q.y*10);buf[p++]=Math.round(q.z*10)}}
 return{n:n+1,verts:owners.length,ms:e-a,idx,kind,pos:Buffer.from(buf.buffer).toString('base64')}}
const skip=/Decay|Portrait|Dissipate|Death/;
for(const name of Object.keys(MODELS)){const c=MODELS[name],o=read(D+'flails/original/'+name+'.mdx');o.Sequences.forEach((s,i)=>{if(skip.test(s.Name))return;
  if(who==='orig'){out[name+'|'+s.Name]=pose(o,s.Name,c.o.slice(0,-1),[c.o.at(-1)]);return}
  const m=read(D+'flails/rigged/'+name+'.mdx');applyTune(m,i,buildTune(m,i,{sequence:i,actor:'both',parts:{},sources:{},swing:swingOf(c,{})}));out[name+'|'+s.Name]=pose(m,s.Name,c.r.slice(0,-1),[c.r[2]])})}
const bads=[['Gor','Attack - 1',{bad:[-10,35,0]}],['Gor','Attack - 2',{bad:[-10,35,0]}],['Behemot','Attack',{badarm:JSON.parse(process.env.BADARM||'null')}]];
if(who!=='orig')for(const[name,seq,b]of bads){const c=MODELS[name],m=read(D+'flails/rigged/'+name+'.mdx'),i=m.Sequences.findIndex(s=>s.Name===seq);makeBad(m,i,c,b);applyTune(m,i,buildTune(m,i,{sequence:i,actor:'both',parts:{},sources:{},swing:swingOf(c,{})}));out['Bad hand path|'+name+' '+seq]=pose(m,seq,c.r.slice(0,-1),[c.r[2]])}
{const seq='Attack Walk Stand Spin',m=read(D+(who==='orig'?'flails/original/BazokaGuy_accepted.mdx':'BazokaGuy20.mdx')),i=m.Sequences.findIndex(s=>s.Name===seq),id=n=>idOf(m,n),ch=[id('Flail_Base')],ba=[],bones={};
 for(const n of[1,2,3]){for(const k of[1,2]){const b=id(`Flail_Chain${n}_${k}`);ch.push(b);bones[b]={kind:'chain'}}const b=id(`Flail_Ball${n}`);ba.push(b);bones[b]={kind:'ball'}}
 if(who!=='orig')applyTune(m,i,buildTune(m,i,{sequence:i,actor:'both',parts:{},sources:{},swing:{bones}}));out['BazokaGuy20|Spin']=pose(m,seq,ch,ba)}
fs.mkdirSync('D:/Claude/tmp/flails/opus/sbs',{recursive:true});fs.writeFileSync(`D:/Claude/tmp/flails/opus/sbs/${who}.json`,JSON.stringify(out));console.log(who,Object.keys(out).length,Object.entries(out).map(([k,v])=>k+':'+v.n).join('  '));
