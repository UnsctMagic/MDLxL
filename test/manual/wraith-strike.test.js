import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {testModel} from '../helpers/fixtures.cjs';
import {openDocument} from '../../src/editor-document.js';
import {applyWraithStrike, fitWraithWeapon, WRAITH_SECTIONS} from '../../src/wraith-strike.js';
import {detectWraithMarks} from '../../src/wraith-strike-timing.js';
import {sampleGeosetAnimation} from '../../src/animation.js';

const read = n => openDocument(fs.readFileSync(testModel('fx-wraith-strike/Khamul'+n+'.mdx')), 'Khamul'+n+'.mdx');
const marks = {V:36817,S:37237,H:37320,E:37429};
const keys = (track, start, end) => (track?.Keys || []).filter(k=>k.Frame>=start && k.Frame<=end).map(k=>({...k,Frame:k.Frame-start}));
const check = (d, index, name) => d.apply('Wraith Strike',WRAITH_SECTIONS,m=>applyWraithStrike(m,{sequence:index,marks,name,fit:fitWraithWeapon(m,null,null,index)}));
test('Khamul attack copy writes the approved keys and fixed clouds, saves, reuses, and undoes',()=>{
 const d=read(20),before=structuredClone(d.model),expected=read(29).model;
 const index=before.Sequences.findIndex(s=>s.Name==='Nazgul Slam');
 const [start,end]=before.Sequences[index].Interval;
 const result=check(d,index,'Attack Slam - Wraith Strike');
 const bytes=d.serialize('mdx'),m=openDocument(bytes,'wraith.mdx').model;
 const [a,b]=m.Sequences[result.sequence].Interval;
 assert.deepEqual(m.Sequences.slice(0,-1),before.Sequences);
 for(const family of ['Bones','Helpers'])for(const [i,bone] of m[family].entries())for(const prop of ['Translation','Rotation','Scaling']){
  assert.deepEqual(keys(bone[prop],0,end),keys(before[family][i][prop],0,end),'unchanged original '+bone.Name);
  assert.deepEqual(keys(bone[prop],a,b),keys(before[family][i][prop],start,end),'copied '+bone.Name+' '+prop);
 }
 assert.deepEqual(m.Textures.slice(0,before.Textures.length),before.Textures);
 const shell=m.Geosets.at(-1),refShell=expected.Geosets.at(-1);
 assert.ok(Math.abs(shell.Vertices.length/refShell.Vertices.length-1)<=.1);
 assert.equal(m.Geosets.length,before.Geosets.length+1);
 assert.deepEqual(m.Materials[shell.MaterialID],expected.Materials[refShell.MaterialID]);
 assert.deepEqual(m.TextureAnims,expected.TextureAnims);assert.deepEqual(m.GlobalSequences,expected.GlobalSequences);
 // The window fits the weapon and detects the marks for the chosen attack.
 const auto=detectWraithMarks(before,index,fitWraithWeapon(before,null,null,index));
 for(const k of ['V','H','E'])assert.ok(Math.abs(auto[k]-marks[k])<=5,k+' auto mark '+auto[k]);
 // Solid is detected at the start of the weapon's final approach, on a 27 ms sample
 // grid: 50 ms before the approved mark, which sat just after the apex of the swing.
 assert.ok(auto.S<=marks.S&&marks.S-auto.S<=55,'S auto mark '+auto.S);
 assert.ok(Math.abs(m.RibbonEmitters.at(-1).HeightAbove/expected.RibbonEmitters.at(-1).HeightAbove-1)<.05);
 for(let i=0;i<m.Geosets.length;i++){
  const got=m.GeosetAnims.find(g=>g.GeosetId===i),want=expected.GeosetAnims.find(g=>g.GeosetId===i);
  assert.deepEqual(keys(got?.Alpha,a,b),keys(want?.Alpha,start,end),'geoset '+i);
  if(i<before.Geosets.length)for(const [si,seq] of before.Sequences.entries())for(const t of [seq.Interval[0],Math.round((seq.Interval[0]+seq.Interval[1])/2),seq.Interval[1]])
   assert.equal(sampleGeosetAnimation(m,i,t,si).alpha,sampleGeosetAnimation(before,i,t,si).alpha);
 }
 // The approved copy froze the body in recovery, so its middle flash reused the
 // standing cloud. The copy now keeps the authored follow-through: the body is
 // elsewhere at that flash and gets a cloud of its own there. Every approved
 // cloud and every approved emitting window is still written.
 const clouds=m.ParticleEmitters2.slice(before.ParticleEmitters2.length);
 const approved=expected.ParticleEmitters2.slice(before.ParticleEmitters2.length);
 assert.equal(approved.length,3);assert.equal(clouds.length,4);
 const windows=(list,from,to)=>list.flatMap(p=>keys(p.Visibility,from,to).filter(k=>k.Frame>0).map(k=>k.Frame+':'+k.Vector[0])).sort();
 assert.deepEqual(windows(clouds,a,b),windows(approved,start,end));
 const far=(p,q)=>Math.hypot(...p.PivotPoint.map((v,k)=>v-q.PivotPoint[k]));
 const matched=approved.map(ref=>clouds.reduce((best,p)=>far(p,ref)<far(best,ref)?p:best));
 assert.equal(new Set(matched).size,3);
 const extra=clouds.find(p=>!matched.includes(p));
 assert.ok(matched.every(p=>far(extra,p)>15),'the recovery cloud stands apart from the others');
 for(const [i,ref] of approved.entries()){
  const p=matched[i];
  assert.deepEqual(keys(p.Rotation,a,b),keys(ref.Rotation,start,end));
  assert.ok(Math.hypot(...p.PivotPoint.map((v,k)=>v-ref.PivotPoint[k]))<=8,'cloud '+i+' '+p.PivotPoint);
  for(const k of ['Length','Width'])assert.ok(Math.abs(p[k]/ref[k]-1)<=.15,k+' '+p[k]);
  for(const k of ['Parent','Flags','Speed','Variation','Latitude','Gravity','LifeSpan','EmissionRate','Time','Alpha','SegmentColor','Rows','Columns','FilterMode','FrameFlags','LifeSpanUVAnim','DecayUVAnim','TailUVAnim','TailDecayUVAnim','ParticleScaling'])assert.deepEqual(p[k],ref[k],k);
 }
 const ribbon=m.RibbonEmitters.at(-1),ref=expected.RibbonEmitters.at(-1);
 assert.deepEqual(keys(ribbon.Visibility,a,b),keys(ref.Visibility,start,end));
 for(const k of ['Parent','Alpha','Color','LifeSpan','EmissionRate','Rows','Columns','Flags'])assert.deepEqual(ribbon[k],ref[k],k);
 for(const p of [...clouds,ribbon,m.GeosetAnims.find(g=>g.GeosetId===m.Geosets.length-1)])for(const seq of before.Sequences){
  const k=keys(p.Visibility||p.Alpha,...seq.Interval);assert.deepEqual(k.map(v=>[v.Frame,...v.Vector]),[[0,0]]);
 }
 const saved=openDocument(bytes,'wraith.mdx'); check(saved,index,'Attack Slam - Wraith Strike 2');
 const twice=saved.model;
 for(const k of ['Geosets','Materials','Textures','TextureAnims','RibbonEmitters','ParticleEmitters2','GlobalSequences'])assert.equal(twice[k].length,m[k].length,k+' reused after reopen');
 d.undo(); assert.deepEqual(d.model.Sequences,before.Sequences);
 console.log('Khamul20 '+fs.statSync(testModel('fx-wraith-strike/Khamul20.mdx')).size+' bytes, named attack copy '+bytes.byteLength+' bytes.');
});
