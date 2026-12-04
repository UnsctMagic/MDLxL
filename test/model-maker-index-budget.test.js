import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRecipe,setPolygonStep} from '../src/model-maker-recipe.js';
import {makeBody} from '../src/model-maker-make.js';
import {modelPieces} from '../src/model-maker-commit.js';

test('explicit piece resolution survives whole-body ×64 and MDX indices address every vertex',()=>{
  const recipe=setPolygonStep(normalizeRecipe({name:'Demon',detail:'high',params:{
    face:2,mouth:1,bust:8,horns:18,hornCount:3,hornDetail:4,tusks:12,tuskCount:3,tuskDetail:4,
    handType:'Fingers',fingerCount:5,claws:10,clawDetail:4,footType:'Talon',toeCount:4,backToe:1,
    toeClaws:10,toeClawDetail:4,tail:40,tailEnd:'Tuft',tailDetail:4,beard:10,moustache:5,
    spikes:8,mane:8,legFur:4,armFur:4,ears:8,earDroop:10
  }}),null,3);
  const body=makeBody(recipe);
  assert.ok(body.counts.vertices<=65536);
  assert.equal(new Set(body.faces).size,body.counts.vertices);
  assert.equal(modelPieces(body,recipe,true).reduce((sum,piece)=>sum+piece.Faces.length,0),body.faces.length);
});
