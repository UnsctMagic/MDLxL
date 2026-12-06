import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const build=(params={},extra={})=>makeBody(normalizeRecipe({name:'Tauren',params,...extra}));
import * as maker from '../src/model-maker-commit.js';
test('working colours are assigned to the actual refined pieces and do not enter a created model',()=>{
  const r=normalizeRecipe({name:'Demon',params:{mane:8,horns:17,armFur:4,spikes:7},polygons:{head:1}});
  const b=makeBody(r), colours=maker.workingColours(b);
  for(const [ring,value] of [['horn0L',0xe8dcc4],['spike0',0xe8dcc4],['tail0',0xe8dcc4],['armFur0L',0x5f7590],['mane0',0x5f7590],['T0',0]]){
    assert.ok(b.rings[ring].every(v=>colours[v]===value),ring);
  }
  assert.ok(colours.slice(b.cageVertices).some(v=>v===0xe8dcc4));
  const created=maker.bodyToModel(b,{recipe:r});
  assert.equal(created.Geosets.length,1);
  assert.equal(created.Textures.length,0);
});
