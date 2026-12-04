import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe, setBodyParam } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const body=(params={},extra={})=>makeBody(normalizeRecipe({name:'Demon',params,...extra}));
const xyz=(b,v)=>Array.from(b.positions.subarray(3*v,3*v+3));
test('tail curl, sway, end thickness, detail and each end shape the tail alone',()=>{
  const base=body({tail:30});
  for(const [key,value] of [['tailCurl',1],['tailSway',.7],['tailTip',1.8],['tailDetail',4],['tailEnd','Spade'],['tailEnd','Tuft'],['tailEnd','Club']]){
    const b=body({tail:30,[key]:value});
    const ring=key==='tailTip'?'tail2':'tailTip';
    if(key==='tailDetail'||key==='tailEnd') assert.ok(b.counts.vertices>base.counts.vertices,key+': '+value);
    else assert.notDeepEqual(b.rings[ring].map(v=>xyz(b,v)),base.rings[ring].map(v=>xyz(base,v)),key);
    assert.deepEqual(xyz(b,b.crown),xyz(base,base.crown));
    assert.deepEqual(xyz(b,b.rings.T0[0]),xyz(base,base.rings.T0[0]));
    assert.ok(b.positions.every(Number.isFinite));
  }
});
