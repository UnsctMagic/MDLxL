import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const build=(params={},extra={})=>makeBody(normalizeRecipe({name:'Tauren',params,...extra}));
test('Block can taper, lift and split independently, keeping the ankle joint and the body still',()=>{
  const base=build();
  for(const key of ['footTaper','footLift','footSplit']){
    const b=build({[key]:1});
    assert.notDeepEqual(b.positions,base.positions,key+' must shape the Block');
    assert.deepEqual(b.joints,base.joints);
    assert.deepEqual(b.positions.slice(0,3*b.rings.T0.length),base.positions.slice(0,3*b.rings.T0.length));
    assert.deepEqual(b.positions.slice(3*b.crown,3*b.crown+3),base.positions.slice(3*base.crown,3*base.crown+3));
  }
});
test('toe counts change the actual front and rear digits',()=>{
  for(const [footType,toeCount,backToe,total] of [['Toes',3,0,3],['Toes',5,0,5],['Talon',2,1,3],['Talon',2,0,2]]){
    const b=build({footType,toeCount,backToe});
    assert.equal(Object.keys(b.rings).filter(k=>/^toe\d+TipL$/.test(k)).length,total);
  }
});
