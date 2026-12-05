import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const build=(params={},extra={})=>makeBody(normalizeRecipe({name:'Tauren',params,...extra}));
test('joined narrows the protruding upper thigh to the hip outline on the Dwarf at Width 21',()=>{
  const recipe=normalizeRecipe({name:'Dwarf',params:{hipsWidth:21}});
  const base=makeBody(recipe), joined=makeBody(normalizeRecipe({...recipe,joined:true}));
  const width=(b,r)=>Math.max(...b.rings[r].map(v=>b.positions[3*v+1]));
  assert.ok(width(base,'L1L')>width(base,'T0'),'fixture shows the reported thigh step');
  assert.ok(width(joined,'L1L')<=width(joined,'T0')+.00001,'thigh must join without protruding');
  assert.deepEqual(base.faces,joined.faces);
  assert.deepEqual(base.joints,joined.joints);
});
