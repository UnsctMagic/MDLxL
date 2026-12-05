import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as recipes from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
import { bodyToModel } from '../src/model-maker-commit.js';
import { generateCompatibleMdx } from '../src/mdx-compatibility.js';
import { copyPart, copySection } from '../src/model-maker-panel.js';
import { bodyPieceCopies, mirrorPieceEdit, movedPieceEdit, normalizePieceEdits, pieceCopyAt, pieceCopyRows, pieceEdit,
  pieceFollowers, pieceOutline, piecePivot, pieceTip, setPieceEdit, sizedPieceEdit, turnedPieceEdit, twinCopy } from '../src/model-maker-piece-edit.js';

// Every separate piece the body can grow has the same tools as a horn: fingers and the thumb, toes
// and the back toe, claws on fingers, toes, a fist and a block foot, the tail and its tufts, back
// spikes, mane tufts, fur tufts, the beard and the moustache.
const everything = { handType:'Fingers', footType:'Talon', backToe:1, claws:3, toeClaws:3, tail:20, tailEnd:'Tuft', spikes:5, mane:5,
  armFur:5, legFur:5, beard:5, moustache:3, ears:10, tusks:5 };
const start = (params=everything, extra={}) => recipes.normalizeRecipe({ name:'Demon', params, ...extra });
// A fist and a block foot with claws: the claws stand on the hand and the foot themselves.
const fist = () => start({ claws:3, toeClaws:3 });
const own = (body,id) => new Set([...pieceCopyRows(body.rings,id),...pieceFollowers(body.rings,id)].flat());
const points = (body,ids) => [...ids].flatMap(v => Array.from(body.positions.subarray(3*v,3*v+3)));
const others = (body,vertices) => Array.from(body.positions).filter((_,i) => !vertices.has(Math.floor(i/3)));
const close = (a,b,message) => a.forEach((n,i) => assert.ok(Math.abs(n-b[i])<1e-3,message+': '+i+' '+n+' vs '+b[i]));
const hash = recipe => createHash('sha256').update(new Uint8Array(generateCompatibleMdx(bodyToModel(makeBody(recipe),{recipe})))).digest('hex');

const EVERY_KIND = ['finger1L','finger5L','finger5R','toe1L','toe3L','toe3R','claw0L','claw4R','toeClaw0L','toeClaw2R','tail','tailTuft0','tailTuft2',
  'spike0','spike4','mane0','mane3','armFur0L','armFur2R','legFur0L','legFur2R','beard','moustache','earL','tuskR'];

test('every separate piece is on the list the stage picks from', () => {
  const ids=bodyPieceCopies(makeBody(start()));
  for (const id of EVERY_KIND) assert.ok(ids.includes(id),id);
  for (const id of ['claw0L','claw2R','toeClaw0L','toeClaw2R']) assert.ok(bodyPieceCopies(makeBody(fist())).includes(id),'fist and block foot: '+id);
  // The back toe of a talon is the last toe; the thumb the last finger.
  const body=makeBody(start());
  assert.ok(pieceCopyRows(body.rings,'toe3L') && !pieceCopyRows(body.rings,'toe4L'));
  assert.ok(pieceCopyRows(body.rings,'finger5L') && !pieceCopyRows(body.rings,'finger6L'));
});

test('a click on a piece names that piece, a claw its own and not its finger, also after Polygons', () => {
  for (const polygons of [{},{hand:2,foot:2,hips:2,chest:2,head:2,forearm:2}]) {
    for (const recipe of [start(everything,{polygons}),fist()]) {
      const body=makeBody(recipe);
      for (const id of bodyPieceCopies(body)) {
        const vertices=new Set(pieceCopyRows(body.rings,id).flat());
        const face=body.facePart.findIndex((_,f) => vertices.has(body.faces[3*f]));
        assert.ok(face>=0,id+' has faces');
        assert.equal(pieceCopyAt(body,face),id,id);
      }
      assert.equal(pieceCopyAt(body,body.facePart.indexOf('chest')),null);
    }
  }
  const body=makeBody(start()), claw=new Set(pieceCopyRows(body.rings,'claw1L').flat());
  const face=body.facePart.findIndex((_,f) => claw.has(body.faces[3*f]));
  assert.equal(body.faceDigit[face].index,2,'the claw is on finger 2');
  assert.equal(pieceCopyAt(body,face),'claw1L');
});

for (const id of EVERY_KIND) test(id+': move, turn and size change only it (and what rides on it); Reset gives the body back', () => {
  const initial=start(), before=makeBody(initial), scale=initial.scale, vertices=own(before,id);
  const moved=makeBody(setPieceEdit(initial,id,movedPieceEdit(null,[3,-2,5],scale)));
  assert.deepEqual(others(moved,vertices),others(before,vertices),'nothing else moves');
  close(points(moved,vertices),points(before,vertices).map((n,i) => n+[3,-2,5][i%3]),'the whole piece moves by the drag');
  const turnedRecipe=setPieceEdit(initial,id,turnedPieceEdit(null,[0,0,1],40)), turned=makeBody(turnedRecipe);
  assert.deepEqual(others(turned,vertices),others(before,vertices));
  close(piecePivot(turned,id),piecePivot(before,id),'it turns about its base');
  assert.notDeepEqual(points(turned,vertices),points(before,vertices));
  const sized=makeBody(setPieceEdit(initial,id,sizedPieceEdit(null,1.5)));
  assert.deepEqual(others(sized,vertices),others(before,vertices));
  close(piecePivot(sized,id),piecePivot(before,id),'it sizes from its base');
  const pivot=piecePivot(before,id);
  close(pieceTip(sized,id),pieceTip(before,id).map((n,k) => pivot[k]+1.5*(n-pivot[k])),'the tip is half as far again from the base');
  const reset=setPieceEdit(turnedRecipe,id,null,true);
  assert.equal(reset.pieces,undefined);
  assert.deepEqual(makeBody(reset).positions,before.positions);
  assert.ok(pieceOutline(before.rings,id).length,'it has an outline to show picked');
});

test('Mirror gives the twin the mirrored edit; a piece on the middle has no twin', () => {
  const initial=start(), before=makeBody(initial);
  for (const [id,twin] of [['finger2L','finger2R'],['toe3R','toe3L'],['claw0L','claw0R'],['toeClaw1R','toeClaw1L'],['armFur1L','armFur1R'],['legFur0R','legFur0L']]) {
    assert.equal(twinCopy(id),twin);
    const edit=turnedPieceEdit(sizedPieceEdit(movedPieceEdit(null,[2,3,-1],initial.scale),1.3),[1,.5,.2],25);
    const mirrored=setPieceEdit(initial,id,edit,true), body=makeBody(mirrored);
    const a=[...own(body,id)], b=a.map(v => body.mirror[v]);
    assert.ok(b.every(v => own(body,twin).has(v)),id+' and '+twin+' are mirror pieces');
    close(points(body,b),points(body,a).map((n,i) => i%3===1 ? -n : n),id+': the twin is the mirror image');
    assert.deepEqual(pieceEdit(mirrored,twin),mirrorPieceEdit(pieceEdit(mirrored,id)));
    const alone=makeBody(setPieceEdit(initial,id,edit,false));
    assert.deepEqual(points(alone,own(before,twin)),points(before,own(before,twin)),id+' without Mirror leaves the twin');
  }
  for (const id of ['tail','tailTuft1','spike2','mane0','beard','moustache']) {
    assert.equal(twinCopy(id),null,id);
    assert.deepEqual(Object.keys(setPieceEdit(initial,id,movedPieceEdit(null,[0,1,0]),true).pieces),[id],id+' edits itself alone');
  }
});

test('a claw follows its finger or toe and can be edited on its own on top', () => {
  const initial=start(), before=makeBody(initial);
  for (const [digit,claw] of [['finger2L','claw1L'],['finger5R','claw4R'],['toe1L','toeClaw0L'],['toe3R','toeClaw2R']]) {
    assert.deepEqual(pieceFollowers(before.rings,digit),pieceCopyRows(before.rings,claw),digit+' carries '+claw);
    const turn=turnedPieceEdit(null,[0,1,0],30), withDigit=setPieceEdit(initial,digit,turn), body=makeBody(withDigit);
    const pivot=piecePivot(before,digit), q=pieceEdit(withDigit,digit).turn;
    const rotate=([a,b,c]) => { const [x,y,z,w]=q, tx=2*(y*c-z*b), ty=2*(z*a-x*c), tz=2*(x*b-y*a); return [a+w*tx+(y*tz-z*ty), b+w*ty+(z*tx-x*tz), c+w*tz+(x*ty-y*tx)]; };
    const clawPoints=new Set(pieceCopyRows(before.rings,claw).flat());
    const expected=[...clawPoints].flatMap(v => rotate([0,1,2].map(k => before.positions[3*v+k]-pivot[k])).map((n,k) => n+pivot[k]));
    close(points(body,clawPoints),expected,claw+' turns with '+digit);
    // The claw's own edit rides on the digit's: about the claw's base where the digit put it.
    const both=makeBody(setPieceEdit(withDigit,claw,movedPieceEdit(null,[0,0,2])));
    close(points(both,clawPoints),points(body,clawPoints).map((n,i) => n+(i%3===2 ? 2 : 0)),claw+' moves on its own');
    const digitOnly=new Set(pieceCopyRows(before.rings,digit).flat());
    assert.deepEqual(points(both,digitOnly),points(body,digitOnly),'the claw does not move its '+digit);
  }
});

test('the tail carries its tufts and its bones', () => {
  const initial=start(), before=makeBody(initial);
  const edited=setPieceEdit(initial,'tail',movedPieceEdit(null,[0,4,3],initial.scale)), body=makeBody(edited);
  const tufts=new Set(['tailTuft0','tailTuft1','tailTuft2'].flatMap(id => pieceCopyRows(before.rings,id).flat()));
  close(points(body,tufts),points(before,tufts).map((n,i) => n+[0,4,3][i%3]),'the tufts go with the tail');
  for (const name of ['Bone_Tail1','Bone_Tail2']) {
    const a=before.nodes.find(node => node.name===name).pivot, b=body.nodes.find(node => node.name===name).pivot;
    close(b,a.map((n,k) => n+[0,4,3][k]),name+' goes with the tail');
  }
});

test('edits of every piece survive save and reopen; a body without them is byte-identical', () => {
  const initial=start();
  let edited=initial;
  for (const [i,id] of EVERY_KIND.entries()) edited=setPieceEdit(edited,id,movedPieceEdit(null,[i%3,1,0]),false);
  const reopened=recipes.recipeFromJSON(recipes.recipeToJSON(edited));
  assert.deepEqual(reopened.pieces,edited.pieces);
  assert.deepEqual(makeBody(reopened).positions,makeBody(edited).positions);
  // One fixed order: the horn, tusk and ear copies keep their old place first.
  assert.deepEqual(Object.keys(normalizePieceEdits({ spike1:{size:2}, finger1L:{size:2}, hornR:{size:2}, earL:{size:2}, tail:{size:2}, claw0L:{size:2} })),
    ['earL','hornR','finger1L','claw0L','tail','spike1']);
  // Names that are no piece are dropped, never built.
  assert.equal(recipes.normalizeRecipe({...initial,pieces:{finger0L:{size:2},tail1:{size:2},spikeL:{size:2},toeClaw1:{size:2}}}).pieces,undefined);
  assert.equal(hash(recipes.normalizeRecipe({...initial,pieces:{}})),hash(initial));
  assert.equal(Object.hasOwn(initial,'pieces'),false);
});

test('a picked piece opens its own section, on the part that holds it', () => {
  for (const [id,section,part,owner] of [['claw2L','claws','hand','hand'],['toeClaw0R','claws','foot','foot'],['tail','tail','hips','hips'],
    ['tailTuft1','tail','hips','hips'],['spike3','spikes','waist','chest'],['mane2','mane','head','neck'],['armFur0L','fur','forearm','forearm'],
    ['legFur2R','fur','shin','shin'],['beard','beard','face','face'],['moustache','moustache','head','head'],['horn2L','horns','head','head']]) {
    assert.equal(copySection(id),section,id); assert.equal(copyPart(id,part),owner,id);
  }
  // A finger or toe opens its own panel.
  assert.equal(copySection('finger2L'),null); assert.equal(copyPart('toe1R','foot'),'foot');
});
