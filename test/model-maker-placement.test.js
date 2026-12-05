import test from 'node:test';
import assert from 'node:assert/strict';
import * as recipes from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';

const start = () => recipes.normalizeRecipe({name:'Demon', params:{tusks:7}});
const points = (body,key) => body.rings[key].flatMap(v => Array.from(body.positions.subarray(3*v,3*v+3)));
for (const [piece,root,tip] of [['horn','horn0','hornTip'],['tusk','tusk0','tuskTip'],['ear','ear','ear']]) {
  test(piece+' moves and turns on the selected side; Mirror back on keeps both sides, in one undo', () => {
    const initial=start(), before=makeBody(initial);
    const history=recipes.createRecipeHistory(initial);
    const unlinked=recipes.setPartMirror(initial,'head',false,'R');
    const changed=recipes.setBodyParam(unlinked,piece+'Turn',32,before.height,'R');
    const moved=makeBody(changed);
    assert.deepEqual(points(moved,tip+'L'),points(before,tip+'L'));
    assert.notDeepEqual(points(moved,tip+'R'),points(before,tip+'R'));
    assert.deepEqual(moved.joints,before.joints);
    assert.deepEqual(moved.faces,before.faces);
    const offset=recipes.setBodyParam(changed,piece+'Apart',55,before.height,'R');
    const raised=recipes.setBodyParam(offset,piece==='ear'?'earHeight':piece+'Raise',50,before.height,'R');
    assert.notDeepEqual(points(makeBody(raised),root+'R'),points(moved,root+'R'));
    const tilted=recipes.setBodyParam(raised,piece+'Tilt',26,before.height,'R');
    assert.notDeepEqual(points(makeBody(tilted),tip+'R'),points(makeBody(raised),tip+'R'));
    history.push(tilted);
    const roundTrip=recipes.recipeFromJSON(recipes.recipeToJSON(tilted));
    assert.deepEqual(points(makeBody(roundTrip),tip+'R'),points(makeBody(tilted),tip+'R'));
    // Mirror back on: nothing jumps. The two sides stay as they are (owner, 5 Dec 2026: "it creates
    // a new center point if i turn mirror on").
    const linked=recipes.setPartMirror(roundTrip,'head',true,'R');
    history.push(linked);
    assert.deepEqual(linked.sides.R,roundTrip.sides.R);
    const body=makeBody(linked);
    assert.deepEqual(body.positions,makeBody(roundTrip).positions);
    assert.deepEqual(history.undo().sides,tilted.sides);
  });
}
test('a left-only zero length removes just the left horn; stored brush data survives the change',()=>{
  let recipe=start();
  const old=makeBody(recipe), deltas=new Float32Array(old.positions.length);
  deltas[3*old.rings.T1[0]]=1;
  recipe=recipes.normalizeRecipe({...recipe,sculpt:{...recipes.sculptMesh(recipe),deltas}});
  const edited=recipes.setBodyParam(recipes.setPartMirror(recipe,'head',false,'L'),'horns',0,old.height,'L');
  const body=makeBody(recipes.recipeFromJSON(recipes.recipeToJSON(edited)));
  assert.equal(body.rings.hornTipL,undefined);
  assert.deepEqual(points(body,'hornTipR'),points(old,'hornTipR'));
  assert.notDeepEqual(points(body,'T1'),points(old,'T1'));
  assert.ok(body.positions.every(Number.isFinite));
});
