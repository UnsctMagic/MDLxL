import test from 'node:test';
import assert from 'node:assert/strict';
import * as recipes from '../src/model-maker-recipe.js';
import * as pieces from '../src/model-maker-piece-edit.js';
import { makeBody } from '../src/model-maker-make.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';

// The belly is a piece on the middle of the body (owner, 5 Dec 2026: "i cant just pull the belly out
// with normal tools"), and every part's sliders have a Mirror and a Reset of their own.
const start = (extra={}) => recipes.normalizeRecipe({ name:'Human', params:{ belly:20 }, ...extra });
const point = (body,v) => Array.from(body.positions.subarray(3*v,3*v+3));
const moved = (a,b) => { const out=[]; for (let v=0; v<a.positions.length/3; v++) if (point(a,v).some((n,k) => n!==b.positions[3*v+k])) out.push(v); return out; };
const bellyFaces = body => body.facePart.map((_,f) => f).filter(f => pieces.pieceCopyAt(body,f)==='belly');
const near = (a,b,limit,message) => assert.ok(Math.abs(a-b)<=limit,message+': '+a+' vs '+b);
// Points on the left (+y) and right (-y) of the body as it was.
const sideOf = (body,v) => Math.sign(Math.round(1e6*body.positions[3*v+1]));

test('a click where the belly stands out picks the belly; the rest of the trunk does not; it has no twin', () => {
  for (const polygons of [{}, { waist:2, chest:2, hips:2 }]) {
    const body=makeBody(start({ polygons }));
    assert.ok(pieces.pieceOnBody(body,'belly'));
    const faces=bellyFaces(body);
    assert.ok(faces.length>0,'some faces pick the belly');
    // Every face that picks it is on the front of the trunk.
    for (const f of faces) assert.ok([0,1,2].every(k => body.positions[3*body.faces[3*f+k]]>0),'face '+f+' is on the front');
    // The back of the waist and the chest's sides stay the trunk's own parts.
    const back=body.facePart.findIndex((id,f) => id==='waist' && [0,1,2].every(k => body.positions[3*body.faces[3*f+k]]<0));
    assert.equal(pieces.pieceCopyAt(body,back),null);
  }
  assert.equal(pieces.twinCopy('belly'),null,'Mirror has nothing to follow');
  assert.equal(pieces.pieceOnBody(makeBody(start({ params:{ belly:0 } })),'belly'),false,'no belly, nothing to pick');
});

test('Move sideways shifts the belly to that side; up, out, Size and Rotate reshape it; nothing else moves; Reset restores', () => {
  const initial=start(), before=makeBody(initial), scale=initial.scale, bump=before.bumps.belly;
  const top=pieces.piecePivot(before,'belly'), tip=pieces.pieceTip(before,'belly');
  const check=(edit,name) => {
    const recipe=pieces.setPieceEdit(initial,'belly',edit), body=makeBody(recipe);
    const area=new Set([...bump.weights.keys(),...body.bumps.belly.weights.keys()]);
    assert.deepEqual(moved(before,body).filter(v => !area.has(v)),[],name+': only the belly moves');
    assert.deepEqual(body.faces,before.faces,name+': same faces');
    return { recipe, body, top:pieces.piecePivot(body,'belly'), tip:pieces.pieceTip(body,'belly') };
  };
  // Sideways, to the body's left: the left side swells, the right side flattens.
  const side=check(pieces.movedPieceEdit(null,[0,6,0],scale),'sideways');
  assert.ok(side.top[1]>top[1]+3,'its middle goes left');
  let left=0, right=0;
  for (const v of moved(before,side.body)) {
    const out=side.body.positions[3*v]-before.positions[3*v];
    if (sideOf(before,v)>0) left+=out; else if (sideOf(before,v)<0) right+=out;
  }
  assert.ok(left>0 && right<0,'left out, right in: '+left+' '+right);
  // Up: its middle rises.
  const up=check(pieces.movedPieceEdit(null,[0,0,8],scale),'up');
  assert.ok(up.top[2]>top[2]+4,'its middle rises');
  near(up.top[1],0,1e-6,'still in the middle');
  // Out: it stands further out.
  const out=check(pieces.movedPieceEdit(null,[6,0,0],scale),'out');
  assert.ok(out.top[0]>top[0]+3,'it stands out further');
  // Size: bigger all round.
  const big=check(pieces.sizedPieceEdit(null,1.5),'size');
  assert.ok(big.top[0]>top[0]+5,'it stands out further');
  assert.ok(big.body.bumps.belly.reach>bump.reach*1.4,'it reaches further');
  // Rotate: tilted about the body's side-to-side line, it points down.
  const turned=check(pieces.turnedPieceEdit(null,[0,1,0],30),'rotate');
  assert.ok((turned.tip[2]-turned.top[2])<-.2*(tip[0]-top[0]),'it points down: '+turned.tip+' from '+turned.top);
  // Reset: back to exactly the body without an edit.
  for (const { recipe } of [side,up,out,big,turned]) {
    const reset=pieces.setPieceEdit(recipe,'belly',null);
    assert.deepEqual(reset,initial);
    assert.deepEqual(makeBody(reset).positions,before.positions);
  }
});

test('the belly sliders still work with an edit on top; the edit survives save and reopen', () => {
  const edit=pieces.turnedPieceEdit(pieces.sizedPieceEdit(pieces.movedPieceEdit(null,[1,4,-3],1),1.3),[0,1,0],10);
  const edited=pieces.setPieceEdit(start(),'belly',edit), body=makeBody(edited);
  const bigger=makeBody({ ...edited, params:{ ...edited.params, belly:30 } });
  assert.ok(pieces.piecePivot(bigger,'belly')[0]>pieces.piecePivot(body,'belly')[0]+3,'Belly still pushes it out');
  const reopened=recipes.recipeFromJSON(recipes.recipeToJSON(edited));
  assert.deepEqual(reopened.pieces,edited.pieces);
  assert.deepEqual(makeBody(reopened).positions,body.positions);
});

test('Mirror off on a middle part: a slider changes only the side shown', () => {
  const initial=start(), before=makeBody(initial), height=before.height;
  const unlinked=recipes.setPartMirror(initial,'waist',false);
  assert.deepEqual(makeBody(unlinked).positions,before.positions,'unticking moves nothing');
  for (const [key,value] of [['waistWidth',60],['bellyWidth',90]]) for (const side of ['L','R']) {
    const body=makeBody(recipes.setBodyParam(unlinked,key,value,height,side,'waist')), changed=moved(before,body);
    const own=side==='L' ? 1 : -1;
    assert.ok(changed.length>0,key+' '+side+' changes the body');
    assert.deepEqual(changed.filter(v => sideOf(before,v)!==own),[],key+' '+side+': the other side and the middle stay');
  }
  // The same slider with Mirror on changes both sides.
  const both=moved(before,makeBody(recipes.setBodyParam(initial,'waistWidth',60,height,'L','waist')));
  assert.ok(both.some(v => sideOf(before,v)>0) && both.some(v => sideOf(before,v)<0));
});

test('Mirror back on: nothing jumps; then a slider moves both sides by the same amount', () => {
  const initial=start(), height=makeBody(initial).height;
  const uneven=recipes.setBodyParam(recipes.setPartMirror(initial,'waist',false),'waistWidth',60,height,'L','waist');
  const linked=recipes.setPartMirror(uneven,'waist',true);
  assert.deepEqual(makeBody(linked).positions,makeBody(uneven).positions,'nothing jumps');
  const left=linked.params.waistWidth, right=linked.sides.R.waistWidth;
  assert.notEqual(left,right);
  const again=recipes.setBodyParam(linked,'waistWidth',70,height,'L','waist');
  near(again.params.waistWidth-left,10/initial.scale,1e-9,'the left side moves by the drag');
  near(again.sides.R.waistWidth-right,again.params.waistWidth-left,1e-9,'the right side moves by the same amount');
  // Saved and reopened, the two sides stay.
  assert.deepEqual(recipes.recipeFromJSON(recipes.recipeToJSON(again)).sides.R,again.sides.R);
});

test('Reset on a part: its sliders back to the body type, both sides the same; other parts and piece edits stay', () => {
  const initial=start(), height=makeBody(initial).height, mold=BODY_MOLDS.find(item => item.name==='Human');
  let recipe=recipes.setBodyParam(recipes.setPartMirror(initial,'waist',false),'waistWidth',60,height,'R','waist');
  recipe=recipes.setBodyParam(recipe,'waistDepth',40,height,'L','waist');
  recipe=recipes.setBodyParam(recipe,'chestWidth',50,height,'L','chest');
  recipe=pieces.setPieceEdit(recipe,'belly',pieces.movedPieceEdit(null,[0,3,0],1));
  assert.ok(recipes.partChanged(recipe,'waist'));
  const reset=recipes.resetPart(recipe,'waist');
  assert.equal(recipes.partChanged(reset,'waist'),false);
  for (const key of ['waistWidth','waistDepth','belly']) assert.equal(reset.params[key],mold.params[key],key);
  assert.deepEqual(reset.sides.R,{},'even');
  assert.equal(reset.params.chestWidth,recipe.params.chestWidth,'the chest stays');
  assert.deepEqual(reset.pieces,recipe.pieces,'the belly edit stays');
  assert.equal(reset.mirror.waist,false,'Mirror stays as it was');
  // Without the belly edit, the body is the body type's own with just the chest changed.
  const plain=recipes.normalizeRecipe({ name:'Human', params:{ chestWidth:recipe.params.chestWidth } });
  assert.deepEqual(makeBody({ ...reset, pieces:undefined }).positions,makeBody(plain).positions);
});

test('a recipe saved before per-part Mirror opens and builds the same', () => {
  const old={ schema:'mdlxl-body', version:5, name:'Orc', mirror:{ head:true, hand:false, foot:true }, sides:{ R:{ fingerCount:3 } }, params:{ belly:8 } };
  const recipe=recipes.recipeFromJSON(JSON.stringify(old));
  assert.deepEqual(recipe.mirror,{ head:true, hand:false, foot:true });
  assert.equal(recipe.sides.R.fingerCount,3);
  assert.deepEqual(makeBody(recipe).positions,makeBody(recipes.normalizeRecipe(old)).positions);
});
