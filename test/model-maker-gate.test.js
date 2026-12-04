import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BODY_PARAMS} from '../src/model-maker-params.js';
import {buildBody} from '../src/model-maker-body.js';
import {normalizeRecipe,recipeToJSON,setBodyParam,sliderValues} from '../src/model-maker-recipe.js';

const gate=new URL('../gate/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('slider-moves.json',gate)));
test('every gate recipe replays from a starting mold with visible stepped controls',()=>{
  assert.equal(new Set(manifest.models.map(pair=>pair.mold)).size,14);
  for(const pair of manifest.models) {
    let recipe=normalizeRecipe({name:pair.mold});
    for(const move of pair.moves) {
      const field=BODY_PARAMS.find(field=>field.key===move.key);
      const body=buildBody(recipe), slider=sliderValues(recipe,field,body.height,body);
      assert.ok(Math.abs(slider.value-move.from)<1e-5,pair.mold+' '+move.key+' start');
      const steps=Math.round((move.to-slider.min)/slider.step);
      const target=+(slider.min+steps*slider.step).toFixed(9);
      assert.ok(Math.abs(target-move.to)<1e-5 && target>=slider.min-1e-7 && target<=slider.max+1e-7,pair.mold+' '+move.key);
      recipe=normalizeRecipe(setBodyParam(recipe,move.key,target,body.height));
    }
    assert.equal(recipeToJSON(recipe),readFileSync(new URL(pair.recipe,gate),'utf8'),pair.mold);
    assert.deepEqual(Array.from(readFileSync(new URL(pair.picture,gate)).subarray(0,8)),[137,80,78,71,13,10,26,10]);
  }
});
