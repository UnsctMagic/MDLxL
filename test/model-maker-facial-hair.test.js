import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe, setBodyParam } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
const body=(params={},extra={})=>makeBody(normalizeRecipe({name:'Demon',params,...extra}));
const xyz=(b,v)=>Array.from(b.positions.subarray(3*v,3*v+3));
test('beard and moustache add different jaw and skull bound meshes even on a simple head',()=>{
  for(const face of [0,1,2]) for(const beardStyle of ['Full','Pointed','Forked']){
    const b=body({face,beard:12,moustache:5,beardStyle});
    const jaw=b.nodes.findIndex(n=>n.name==='Bone_Jaw'),head=b.nodes.findIndex(n=>n.name==='Bone_Head');
    for(const [prefix,bone] of [['beard',jaw],['moustache',head]]){
      const ids=Object.entries(b.rings).filter(([key])=>key.startsWith(prefix)).flatMap(([,ring])=>ring);
      assert.ok(ids.length>0,prefix+' is on the stage');
      assert.ok(ids.every(v=>b.groups[b.vertexGroup[v]].includes(bone)));
    }
  }
});
