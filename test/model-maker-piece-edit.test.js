import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as recipes from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
import { bodyToModel } from '../src/model-maker-commit.js';
import { generateCompatibleMdx } from '../src/mdx-compatibility.js';
import { bodyPieceCopies, mirrorPieceEdit, movedPieceEdit, pieceCopyAt, pieceCopyRows, pieceEdit, piecePivot,
  setPieceEdit, sizedPieceEdit, turnedPieceEdit } from '../src/model-maker-piece-edit.js';

// A Demon with three horns and three tusks a side, and ears.
const start = (extra={}) => recipes.normalizeRecipe({ name:'Demon', params:{ tusks:7, hornCount:3, tuskCount:3, ears:12 }, ...extra });
const copyPoints = (body,id) => pieceCopyRows(body.rings,id).flat().flatMap(v => Array.from(body.positions.subarray(3*v,3*v+3)));
const others = (body,id) => Array.from(body.positions).filter((_,i) => !pieceCopyRows(body.rings,id).flat().includes(Math.floor(i/3)));
const close = (a,b,message) => a.forEach((n,i) => assert.ok(Math.abs(n-b[i])<1e-4,message+': '+i+' '+n+' vs '+b[i]));
const hash = recipe => createHash('sha256').update(new Uint8Array(generateCompatibleMdx(bodyToModel(makeBody(recipe),{recipe})))).digest('hex');

test('the body has every copy the stage can pick', () => {
  const body=makeBody(start());
  for (const id of ['earL','earR','hornL','horn2L','horn3L','hornR','horn2R','horn3R','tuskL','tusk2L','tusk3L','tuskR','tusk2R','tusk3R'])
    assert.ok(bodyPieceCopies(body).includes(id),id);
});

test('a click on a face of a copy names that copy, also after Polygons', () => {
  for (const polygons of [{},{head:2}]) {
    const body=makeBody(start({polygons}));
    for (const id of bodyPieceCopies(body)) {
      const vertices=new Set(pieceCopyRows(body.rings,id).flat());
      const face=body.facePart.findIndex((_,f) => vertices.has(body.faces[3*f]));
      assert.equal(pieceCopyAt(body,face),id);
    }
    const chest=body.facePart.indexOf('chest');
    assert.equal(pieceCopyAt(body,chest),null);
  }
});

for (const [id,twin] of [['horn2L','horn2R'],['tusk3R','tusk3L'],['earL','earR']]) test(id+': move, turn and size change only that copy; Mirror moves its twin mirrored; Reset restores', () => {
  const initial=start(), before=makeBody(initial), scale=initial.scale;
  // Move.
  const moved=setPieceEdit(initial,id,movedPieceEdit(null,[3,-2,5],scale));
  let body=makeBody(moved);
  assert.deepEqual(others(body,id),others(before,id),'nothing else moves');
  close(copyPoints(body,id),copyPoints(before,id).map((n,i) => n+[3,-2,5][i%3]),'the whole copy moves by the drag');
  // Turn about the base: the base stays where it is, the tip swings.
  const turned=setPieceEdit(initial,id,turnedPieceEdit(null,[0,0,1],40));
  body=makeBody(turned);
  assert.deepEqual(others(body,id),others(before,id));
  close(piecePivot(body,id),piecePivot(before,id),'the base stays sunk where it was');
  assert.notDeepEqual(copyPoints(body,id),copyPoints(before,id));
  // Size about the base.
  const sized=setPieceEdit(initial,id,sizedPieceEdit(null,1.5));
  body=makeBody(sized);
  assert.deepEqual(others(body,id),others(before,id));
  close(piecePivot(body,id),piecePivot(before,id),'the base stays sunk where it was');
  const tip=v => Array.from(body.positions.subarray(3*v,3*v+3)), rows=pieceCopyRows(body.rings,id), end=rows.at(-1)[0];
  const old=Array.from(before.positions.subarray(3*end,3*end+3)), pivot=piecePivot(before,id);
  close(tip(end),old.map((n,k) => pivot[k]+1.5*(n-pivot[k])),'the tip is half as far again from the base');
  // Mirror: all three at once on this copy and its twin.
  let edit=turnedPieceEdit(sizedPieceEdit(movedPieceEdit(null,[2,3,-1],scale),1.3),[1,.5,.2],25);
  const mirrored=setPieceEdit(initial,id,edit,true);
  body=makeBody(mirrored);
  const flip=points => points.map((n,i) => i%3===1 ? -n : n);
  close(copyPoints(body,twin),flip(copyPoints(body,id)),'the twin is the mirror image');
  assert.deepEqual(pieceEdit(mirrored,twin),mirrorPieceEdit(pieceEdit(mirrored,id)));
  // Without Mirror the twin stays.
  const alone=setPieceEdit(initial,id,edit,false);
  assert.deepEqual(copyPoints(makeBody(alone),twin),copyPoints(before,twin));
  // Reset clears the copy's own edit (and its twin's with Mirror) and gives back the body exactly.
  const reset=setPieceEdit(mirrored,id,null,true);
  assert.equal(reset.pieces,undefined);
  assert.deepEqual(makeBody(reset).positions,before.positions);
  const resetOne=setPieceEdit(mirrored,id,null,false);
  assert.deepEqual(Object.keys(resetOne.pieces),[twin]);
});

test('the sliders still move every copy; an edit rides on top of them', () => {
  const initial=start(), height=makeBody(initial).height;
  const edited=setPieceEdit(initial,'horn2L',movedPieceEdit(null,[0,0,4]));
  const raised=recipes.setBodyParam(edited,'hornRaise',30,height);
  const plain=recipes.setBodyParam(initial,'hornRaise',30,height);
  const a=makeBody(raised), b=makeBody(plain);
  close(copyPoints(a,'horn2L'),copyPoints(b,'horn2L').map((n,i) => n+(i%3===2 ? 4 : 0)),'the edit stays on the raised horn');
  assert.deepEqual(copyPoints(a,'hornL'),copyPoints(b,'hornL'));
});

test('edits survive save, reopen and undo; a recipe without them is unchanged', () => {
  const initial=start();
  assert.equal(Object.hasOwn(initial,'pieces'),false);
  assert.equal(recipes.recipeToJSON(initial),JSON.stringify(initial));
  const edited=setPieceEdit(initial,'tuskL',turnedPieceEdit(movedPieceEdit(null,[1,2,3]),[0,1,0],30),true);
  const reopened=recipes.recipeFromJSON(recipes.recipeToJSON(edited));
  assert.deepEqual(reopened.pieces,edited.pieces);
  assert.deepEqual(makeBody(reopened).positions,makeBody(edited).positions);
  const history=recipes.createRecipeHistory(initial);
  history.push(edited);
  assert.equal(history.undo().pieces,undefined);
  assert.deepEqual(history.redo().pieces,edited.pieces);
  // Nonsense in a saved file is dropped, never built.
  const junk=recipes.normalizeRecipe({...edited,pieces:{tuskL:{move:[NaN,0,0],turn:'x',size:-2},nose:{size:2},hornR:{size:1}}});
  assert.equal(junk.pieces,undefined);
  assert.equal(hash(recipes.normalizeRecipe({...initial,pieces:{}})),hash(initial));
});
