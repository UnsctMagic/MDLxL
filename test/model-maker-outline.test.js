import test from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera, Vector3 } from 'three';
import { makeBody } from '../src/model-maker-make.js';
import { normalizeRecipe, recipeFromJSON, recipeToJSON, sculptMesh } from '../src/model-maker-recipe.js';
import { outlinePath, startOutlineStroke } from '../src/model-maker-sculpt.js';

const at=(body,v)=>new Vector3().fromArray(body.positions,3*v);
const near=(a,b)=>assert.ok(a.distanceTo(b)<1e-4,`expected ${a.toArray()} at ${b.toArray()}`);
const view=new OrthographicCamera(-100,100,100,-100,.1,1000);
view.up.set(0,0,1);view.position.set(300,0,60);view.lookAt(0,0,60);view.updateMatrixWorld();

test('shape the actual chest edge into a V with pinned sides and save the result',()=>{
  const recipe=normalizeRecipe({name:'Human',detail:'high',polygons:{chest:1}});
  const body=makeBody(recipe), row=body.rings.T3;
  const [a,m,b]=[row[2],row[0],row.at(-2)];
  const left=outlinePath(body,a,m), right=outlinePath(body,m,b,new Set(left.slice(0,-1)));
  assert.ok(left.length>2 && right.length>2);
  const stroke=startOutlineStroke(body,[a,m,b],[left,right],m,view,true);
  stroke.move(0,-.12);
  const shaped={...body,positions:stroke.positions()};
  near(at(shaped,a),at(body,a)); near(at(shaped,b),at(body,b));
  const displacement=at(shaped,m).sub(at(body,m));
  assert.ok(Math.abs(displacement.z+12)<1e-4);
  for(const path of [left,right]) {
    const start=at(shaped,path[0]).project(view), end=at(shaped,path.at(-1)).project(view);
    for(const id of path.slice(1,-1)){
      const p=at(shaped,id).project(view);
      assert.ok(Math.abs((p.x-start.x)*(end.y-start.y)-(p.y-start.y)*(end.x-start.x))<1e-6);
      assert.ok(Math.abs(p.z-at(body,id).project(view).z)<1e-5,'surface depth was flattened');
    }
  }
  const edited=normalizeRecipe({...recipe,sculpt:{...sculptMesh(recipe),deltas:stroke.deltas()}});
  const loaded=makeBody(recipeFromJSON(recipeToJSON(edited)));
  for (const id of [...left,...right]) near(at(loaded,id),at(shaped,id));
  near(at(loaded,body.rings.L2L[0]),at(body,body.rings.L2L[0]));
});

test('one marked point moves alone with Mirror off and brings its twin with Mirror on',()=>{
  const body=makeBody(normalizeRecipe({name:'Human'})), v=body.rings.T3[1], mirror=body.mirror[v];
  for(const paired of [false,true]){
    const stroke=startOutlineStroke(body,[v],[],v,view,paired);
    stroke.move(0,.04);
    const changed={...body,positions:stroke.positions()};
    assert.ok(Math.abs(at(changed,v).z-at(body,v).z-4)<1e-4);
    assert.ok(Math.abs(at(changed,mirror).z-at(body,mirror).z-(paired?4:0))<1e-4);
  }
  const fingerBody=makeBody(normalizeRecipe({name:'Human',params:{handType:'Fingers'}}));
  assert.deepEqual(outlinePath(fingerBody,fingerBody.rings.T3[1],fingerBody.rings.finger1TipL[0]),[]);
});
