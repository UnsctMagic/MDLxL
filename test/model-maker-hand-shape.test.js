import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const build=(params={},extra={})=>makeBody(normalizeRecipe({name:'Tauren',params,...extra}));
test('fresh and saved fists both have the requested closed shape and preserve unrelated vertices',()=>{
  const fresh=build(),old=build({},{version:4});
  assert.equal(fresh.rings.thumbBaseL,undefined);
  assert.equal(old.rings.thumbBaseL,undefined);
  assert.deepEqual(fresh.positions,old.positions);
  assert.ok(fresh.counts.triangles<=old.counts.triangles);
  assert.equal(fresh.rings.Hd2L.length,old.rings.Hd2L.length);
});
test('a Fingers hand adds the selected number of digits including its thumb',()=>{
  for(const fingerCount of [2,3,4,5]){
    const b=build({handType:'Fingers',fingerCount});
    assert.equal(Object.keys(b.rings).filter(k=>/^finger\d+TipL$/.test(k)).length,fingerCount);
  }
});
