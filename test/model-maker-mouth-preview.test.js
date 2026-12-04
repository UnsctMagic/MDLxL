import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Vector3 } from 'three';
import { sampleNodeMatrices, skinGeoset } from '../src/animation.js';
import * as mouth from '../src/model-maker-body.js';
import { bodyToModel, modelPieces, MOUTH_TEXTURE } from '../src/model-maker-commit.js';
import { makeBody } from '../src/model-maker-make.js';
import { simplifyPieces } from '../src/model-maker-simplify.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { normalizeRecipe, sculptMesh, setPolygonStep } from '../src/model-maker-recipe.js';

const xyz=(data,index)=>Array.from(data.subarray(3*index,3*index+3));

test('enabling the mouth on every fresh mold keeps a sealed lip seam',()=>{
  for(const mold of BODY_MOLDS) {
    const recipe=normalizeRecipe({name:mold.name,params:{mouth:1}});
    assert.equal(recipe.params.mouthOpen,0,mold.name);
    const body=makeBody(recipe), lower=body.rings.lipLower[0];
    assert.deepEqual(xyz(body.positions,lower),xyz(body.positions,body.twin[lower]),mold.name);
  }
});

test('a saved opening is dropped: every body is made with its lips shut',()=>{
  for(const params of [{mouth:0,mouthOpen:.4},{mouth:1,mouthOpen:.65}]) {
    const saved=normalizeRecipe({name:'Orc',params});
    assert.equal(saved.params.mouthOpen,0);
  }
  const enabled=mouth.closedMouthRecipe(normalizeRecipe({name:'Orc'}));
  assert.equal(enabled.params.mouth,1);
  assert.equal(enabled.params.mouthOpen,0);
  assert.equal(mouth.closedMouthRecipe(enabled),enabled);
});

test('the shut lips sit in a crease and their line runs corner to corner',()=>{
  for(const face of [1,2]) {
    const plain=makeBody(normalizeRecipe({name:'Human',params:{face}}));
    const body=makeBody(normalizeRecipe({name:'Human',params:{face,mouth:1}}));
    const seam=mouth.mouthSeam(body), middle=seam[(seam.length-1)/2];
    assert.equal(seam.length%2,1);
    assert.equal(middle,body.twin[body.rings.lipLower[0]]);
    // The line is set into the face, so it reads while the lips are shut.
    const own=plain.rings.F2[0];
    assert.ok(plain.positions[3*own]-body.positions[3*middle]>.003*body.height,'crease depth');
    // Its two ends are the mouth corners, mirror images of each other.
    const [a,b]=[seam[0],seam.at(-1)];
    assert.ok(Math.abs(body.positions[3*a+1]+body.positions[3*b+1])<1e-4);
  }
});

// Shoot through the open lips from in front of the face, respecting the MDX triangle winding.
function firstSurface(model,positions,y,z) {
  const ray=new Ray(new Vector3(10000,y,z),new Vector3(-1,0,0));
  const points=[new Vector3(),new Vector3(),new Vector3()], hit=new Vector3();
  let first=null, front=-Infinity;
  for(const [i,geoset] of model.Geosets.entries()) {
    for(let f=0;f<geoset.Faces.length;f+=3) {
      points.forEach((point,k)=>point.fromArray(positions[i],3*geoset.Faces[f+k]));
      if(ray.intersectTriangle(...points,true,hit) && hit.x>front) {
        front=hit.x; first=geoset.Name;
      }
    }
  }
  return first;
}

for(const [step,opening] of [[0,.4],[1,1],[3,1]]) {
  test(`mouth test animates a closed, lined face at step ${step} and preserves a saved opening of ${opening}`,()=>{
    // The stage's Open shows the opening; the recipe itself stays shut.
    const shut=setPolygonStep(normalizeRecipe({name:'Human',params:{mouth:1}}),'face',step);
    const saved={...shut,params:{...shut.params,mouthOpen:opening}};
    const original=JSON.stringify(saved), shaped=makeBody(saved);
    const rest=mouth.closedMouthRecipe(saved), body=makeBody(rest);
    const lower=body.rings.lipLower[0], upper=body.twin[lower];
    assert.ok(xyz(shaped.positions,upper)[2]-xyz(shaped.positions,lower)[2]>1);
    // Closed lips and all refined pairs shade as the same skin, including the cut copies.
    let pairs=0;
    for(const [v,twin] of body.twin.entries()) if(v<twin) {
      pairs++;
      assert.deepEqual(xyz(body.positions,v),xyz(body.positions,twin));
      assert.deepEqual(xyz(body.normals,v),xyz(body.normals,twin));
    }
    assert.ok(pairs>=(step===3 ? 10 : 1));
    const pieces=modelPieces(body,rest,true), model=bodyToModel(body,{recipe:rest,pieces});
    const preview=mouth.mouthTestModel(model), skin=pieces.findIndex(p=>p.name!=='Mouth' && p.vertices.includes(lower));
    const lining=pieces.find(p=>p.name==='Mouth');
    assert.equal(lining.texture.path,MOUTH_TEXTURE);
    assert.ok(lining.Faces.length>=12);
    assert.deepEqual([...preview.Sequences[0].Interval],[0,2000]);
    const jaw=preview.Nodes.find(node=>node.Name==='Bone_Jaw');
    assert.deepEqual(jaw.Rotation.Keys.map(k=>k.Frame),[0,1000,2000]);
    assert.equal(preview.Nodes.filter(n=>n.Rotation?.Keys?.length).length,1);
    assert.ok(!model.Nodes.find(n=>n.Name==='Bone_Jaw').Rotation);
    const sample=time=>preview.Geosets.map(g=>skinGeoset(g,sampleNodeMatrices(preview,time,0)));
    const lo=pieces[skin].vertices.indexOf(lower), hi=pieces[skin].vertices.indexOf(upper);
    const start=sample(0), mid=sample(1000), end=sample(2000);
    assert.deepEqual(xyz(start[skin],lo),xyz(start[skin],hi));
    assert.deepEqual(end,start);
    assert.deepEqual(xyz(mid[skin],hi),xyz(start[skin],hi));
    const top=xyz(mid[skin],hi), bottom=xyz(mid[skin],lo);
    assert.ok(top[2]-bottom[2]>1);
    // The lips part at their line: the corners stay, and the chin moves less than the lower lip,
    // so the lower face does not drop as one block.
    const seam=mouth.mouthSeam(body);
    for(const corner of [seam[0],seam.at(-1)]) {
      const at=pieces[skin].vertices.indexOf(corner);
      assert.deepEqual(xyz(mid[skin],at),xyz(start[skin],at),'mouth corner '+corner);
    }
    const chin=pieces[skin].vertices.indexOf(body.rings.F0[0]);
    const lipDrop=xyz(start[skin],lo)[2]-bottom[2], chinDrop=xyz(start[skin],chin)[2]-xyz(mid[skin],chin)[2];
    assert.ok(chinDrop>0 && chinDrop<.75*lipDrop,`chin ${chinDrop} lip ${lipDrop}`);
    const y=.1, z=(top[2]+bottom[2])/2;
    assert.equal(firstSurface(preview,mid,y,z),'Mouth');
    assert.equal(firstSurface(preview,start,y,z),pieces[skin].name);
    for(const [v,twin] of body.twin.entries()) if(v<twin) {
      const first=pieces[skin].vertices.indexOf(v), second=pieces[skin].vertices.indexOf(twin);
      if(first<0 || second<0) continue; // Only the outside rim of the lips.
      const rise=Math.abs(mid[skin][3*first+2]-mid[skin][3*second+2]);
      assert.ok(rise>.01,`rim points ${v} and ${twin} still meet at full gape`);
    }
    assert.equal(JSON.stringify(saved),original);
    assert.deepEqual(makeBody(saved).positions,shaped.positions);
  });
}

test('an asymmetrically sculpted lip can close and reveal its lining after simplifying',async()=>{
  const closed=setPolygonStep(normalizeRecipe({name:'Human',params:{mouth:1}}),'face',2);
  const base={...closed,params:{...closed.params,mouthOpen:.65}};
  const shaped=makeBody(base), lower=shaped.rings.lipLower[0], upper=shaped.lips[lower];
  const deltas=new Float32Array(shaped.positions.length);
  deltas[3*lower]=.35;
  const kept=normalizeRecipe({...base,sculpt:{...sculptMesh(base),deltas}});
  const saved={...kept,params:{...kept.params,mouthOpen:.65}};
  const rest=mouth.closedMouthRecipe(saved), body=makeBody(rest);
  assert.deepEqual(xyz(body.positions,lower),xyz(body.positions,upper));
  assert.deepEqual(xyz(body.normals,lower),xyz(body.normals,upper));
  assert.notDeepEqual(xyz(makeBody(saved).positions,lower),xyz(body.positions,lower));
  const pieces=await simplifyPieces(modelPieces(body,rest,true),body.groups,75,body.height);
  const model=mouth.mouthTestModel(bodyToModel(body,{recipe:rest,pieces}));
  const at=time=>model.Geosets.map(g=>skinGeoset(g,sampleNodeMatrices(model,time,0)));
  const mid=at(1000), start=at(0);
  const jaw=body.nodes[body.jaw].pivot, lip=xyz(body.positions,upper);
  // Test mouth turns the jaw 12 degrees at its widest.
  const gape=12*Math.PI/180, drop=(lip[0]-jaw[0])*Math.sin(gape)+(lip[2]-jaw[2])*(1-Math.cos(gape));
  const rayHeight=lip[2]-drop/2;
  assert.equal(firstSurface(model,mid,.1,rayHeight),'Mouth');
  assert.equal(firstSurface(model,start,.1,rayHeight),pieces[0].name);
  assert.deepEqual(at(2000),start);
  assert.equal(saved.params.mouthOpen,.65);
  assert.equal(saved.sculpt.deltas[3*lower],Math.fround(.35));
});
