import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {Vector3} from 'three';
import {testModel} from '../helpers/fixtures.cjs';
import {openDocument} from '../../src/editor-document.js';
import {isGlobalTrack,keysInInterval,sampleGeosetAnimation,sampleNodeMatrices} from '../../src/animation.js';
import {applyWraithStrike,fitWraithWeapon,WRAITH_SECTIONS} from '../../src/wraith-strike.js';
import {detectWraithMarks,wraithTiming} from '../../src/wraith-strike-timing.js';

const fixtures=['human__footman','orc__grunt','human__knight','orc__tauren',
 'creeps__archnathidgreen','nightelf__herodemonhunter','creeps__lobstrokkgreen'];
for(const unit of fixtures)test('stock Wraith Strike copies on '+unit,()=>{
 const path=testModel('corpus-sd/'+unit+'.mdx'),bytes=fs.readFileSync(path);
 const source=openDocument(bytes,path).model,doc=openDocument(bytes,path),cases=[];
 for(const [index,seq] of source.Sequences.entries()){
  if(!/attack|slam/i.test(seq.Name))continue;
  const fit=fitWraithWeapon(doc.model,null,null,index),marks=detectWraithMarks(doc.model,index,fit);
  const start=seq.Interval[0],timing=wraithTiming(seq.Interval,marks);
  if(unit==='orc__tauren'&&seq.Name==='Attack - 1')assert.ok(marks.H-start>=450&&marks.H-start<=550,'club landing');
  if(seq.Name==='Attack Alternate')assert.ok(marks.H-start>=200&&marks.H-start<=333,'hand fire burst');
  if(unit==='creeps__archnathidgreen'&&seq.Name!=='Attack'){
   let n=doc.model.Nodes[fit.parent];while(n&&!/claw/i.test(n.Name))n=doc.model.Nodes[n.Parent];
   assert.ok(n,'active claw');
  }
  const parentName=doc.model.Nodes[fit.parent].Name;
  const result=doc.apply('Wraith Strike',WRAITH_SECTIONS,m=>applyWraithStrike(m,{sequence:index,fit,marks,name:seq.Name+' - Wraith Strike'}));
  cases.push({seq,timing,fit,parentName,result});
 }
 assert.ok(cases.length);
 const saved=openDocument(doc.serialize('mdx'),path).model;
 assert.deepEqual(saved.Sequences.slice(0,source.Sequences.length),source.Sequences);
 const ribbon=saved.RibbonEmitters.find(n=>n.Name==='Wraith Strike ribbon');
 for(const {seq,timing,fit,parentName,result} of cases){
  const copy=saved.Sequences[result.sequence],offset=copy.Interval[0]-seq.Interval[0];
  assert.equal(copy.Interval[1]-seq.Interval[1],offset);
  const parent=saved.Bones.find(n=>n.Name===parentName),time=timing.H+offset;
  const matrices=sampleNodeMatrices(saved,time,result.sequence,time-copy.Interval[0]);
  const expected=fit.endpoints.map(v=>new Vector3(...v).applyMatrix4(matrices.get(parent.ObjectId)));
  const actual=[-ribbon.HeightBelow,ribbon.HeightAbove].map(y=>new Vector3(...ribbon.PivotPoint)
   .add(new Vector3(0,y,0)).applyMatrix4(matrices.get(ribbon.ObjectId)));
  const error=points=>Math.max(...points.map((p,i)=>p.distanceTo(expected[i])));
  assert.ok(Math.min(error(actual),error(actual.reverse()))<Math.max(3,fit.length*.07),'ribbon follows strike at hit');
  const sourceIndex=source.Sequences.indexOf(seq);
  for(const family of ['Bones','Helpers'])for(const [i,node] of source[family].entries()){
   for(const field of ['Translation','Rotation','Scaling']){
    const before=node[field],after=saved[family][i][field],label=node.Name+' '+field;
    if(!before?.Keys||isGlobalTrack(before)){
     assert.deepEqual(after,before,label);continue;
    }
    assert.equal(after.LineType,before.LineType,label);
    assert.equal(after.GlobalSeqId,before.GlobalSeqId,label);
    const authored=keysInInterval(before,seq.Interval);
    assert.deepEqual(keysInInterval(after,seq.Interval),authored,label+' original');
    assert.deepEqual(keysInInterval(after,copy.Interval).map(k=>({...k,Frame:k.Frame-offset})),authored,label+' copy');
   }
  }
  assert.equal(sampleGeosetAnimation(saved,result.shell,seq.Interval[0],sourceIndex).alpha,0);
 }
});
