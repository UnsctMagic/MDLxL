import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe, setBodyParam } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const body=(params={},extra={})=>makeBody(normalizeRecipe({name:'Demon',params,...extra}));
const xyz=(b,v)=>Array.from(b.positions.subarray(3*v,3*v+3));
test('belly is accessible on either side of the hips/waist seam and reaches above the waist',async()=>{
  const {BODY_PARAMS}=await import('../src/model-maker-params.js');
  for(const key of ['belly','bellyWidth','bellyHeight','bellyDrop'])
    assert.deepEqual(BODY_PARAMS.filter(f=>f.key===key).map(f=>f.part),['waist','hips']);
  const full=body({belly:20,bellyHeight:60,bellyWidth:40}), rest=body({belly:0});
  assert.ok(xyz(full,full.rings.T3[0])[0]>xyz(rest,rest.rings.T3[0])[0]);
  assert.deepEqual(xyz(full,full.crown),xyz(rest,rest.crown));
  assert.deepEqual(xyz(full,full.rings.L2L[0]),xyz(rest,rest.rings.L2L[0]));
});
