import test from 'node:test';
import assert from 'node:assert/strict';
import { BODY_PARAMS } from '../src/model-maker-params.js';
import { normalizeRecipe,setBodyParam,sliderValues } from '../src/model-maker-recipe.js';
test('the chest and upper arm expose the same Shoulder width and slider units',()=>{
  const fields=BODY_PARAMS.filter(f=>f.key==='shoulderJointWidth');
  assert.deepEqual(fields.map(f=>f.part),['chest','upper-arm']);
  const edited=setBodyParam(normalizeRecipe({name:'Orc'}),fields[1].key,61);
  for(const field of fields) assert.equal(sliderValues(edited,field).value,61);
});
