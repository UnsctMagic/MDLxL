import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe, setBodyParam } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const body=(params={},extra={})=>makeBody(normalizeRecipe({name:'Demon',params,...extra}));
const xyz=(b,v)=>Array.from(b.positions.subarray(3*v,3*v+3));
for(const [part,ring,key] of [['chest','T3','chestArmour'],['waist','T2','waistArmour'],['hips','T1','hipsArmour'],['forearm','A4L','forearmArmour'],['shin','L3L','shinArmour'],['foot','Ft2L','footArmour']]){
  test(part+' plate reshapes the outline without changing polygons or head',()=>{
    const rest=body(), armoured=body({[key]:1});
    assert.notDeepEqual(armoured.rings[ring].map(v=>xyz(armoured,v)),rest.rings[ring].map(v=>xyz(rest,v)));
    assert.deepEqual(rest.faces,armoured.faces);
    assert.deepEqual(xyz(rest,rest.crown),xyz(armoured,armoured.crown));
  });
}
