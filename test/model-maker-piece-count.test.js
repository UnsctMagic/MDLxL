import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe, setBodyParam } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const body=(params={},extra={})=>makeBody(normalizeRecipe({name:'Demon',params,...extra}));
const xyz=(b,v)=>Array.from(b.positions.subarray(3*v,3*v+3));
for (const [piece,name] of [['horn','horns'],['tusk','tusks']]) {
  test(piece+' count adds two independent smaller copies and detail adds lengthwise and radial samples',()=>{
    const first=body({[name]:15}), three=body({[name]:15,[piece+'Count']:3}), detailed=body({[name]:15,[piece+'Detail']:4});
    assert.ok(three.counts.vertices>first.counts.vertices,'count must add geometry');
    for(const side of ['L','R']) for(const copy of [2,3])
      assert.ok(three.rings[piece+copy+'Tip'+side]?.length,'extra tip '+copy+side);
    assert.ok(detailed.rings[piece+'0L'].length>first.rings[piece+'0L'].length);
    assert.ok(detailed.counts.triangles>first.counts.triangles);
    assert.deepEqual(xyz(first,first.rings.T0[0]),xyz(three,three.rings.T0[0]));
  });
}
