import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
import { movedPieceEdit, pieceEdit, piecePivot, pieceTip, setPieceEdit, turnedPieceEdit } from '../src/model-maker-piece-edit.js';
import { bodyFeatures, closedMouthRecipe, mouthSeam } from '../src/model-maker-body.js';
import { showsMouthTest } from '../src/model-maker-panel.js';

// Execute the real JSX component, not a regex over source.
async function component(file) {
  const result=await build({entryPoints:[new URL('../app/'+file,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}}, require=createRequire(import.meta.url);
  new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);
  return module.exports;
}
const { default: PieceTools, StageMouthTest, createCameraFeed, pieceToolHandles, sizeRuler, pieceDragRecipe }=await component('ModelMakerPieceTools.jsx');

function stage(recipe, piece) {
  const body=makeBody(recipe), at=piecePivot(body,piece);
  const camera=new PerspectiveCamera(40,800/600,1,5000);
  camera.up.set(0,0,1); camera.position.set(at[0]+300,at[1]-200,at[2]+80); camera.lookAt(...at); camera.updateMatrixWorld();
  const feed=createCameraFeed(); feed.publish({camera,width:800,height:600});
  return {feed,body};
}
const render=(recipe,piece,props) => renderToStaticMarkup(React.createElement(PieceTools,{...stage(recipe,piece),recipe,piece,
  tool:'Move',setTool(){},mirror:true,setMirror(){},draft(){},commit(){},preferences:{},...props}));

test('the picked copy shows its tools in the corner and the main editor\'s handles for the chosen tool', () => {
  const recipe=normalizeRecipe({name:'Demon',params:{hornCount:3}});
  const move=render(recipe,'horn2L');
  assert.match(move,/aria-label="Piece tools"/);
  for (const name of ['Move','Rotate','Size','Mirror','Reset']) assert.match(move,new RegExp('>'+name+'<'),name);
  assert.match(move,/aria-pressed="true"[^>]*>Move</);
  for (const axis of ['X','Y','Z']) assert.match(move,new RegExp('aria-label="Move '+axis+'"'),axis);
  assert.match(move,/aria-label="Move (XY|XZ|YZ)"/,'a plane square is there to drag');
  assert.match(move,/<button[^>]*disabled=""[^>]*>Reset</,'nothing to reset yet');
  const rotate=render(recipe,'horn2L',{tool:'Rotate'});
  for (const axis of ['X','Y','Z']) assert.match(rotate,new RegExp('aria-label="Rotate '+axis+'"'),axis);
  assert.doesNotMatch(rotate,/aria-label="Move X"/);
  const size=render(recipe,'horn2L',{tool:'Size'});
  assert.match(size,/aria-label="Size"[^>]*aria-valuenow="100"/);
  const edited=setPieceEdit(recipe,'horn2R',movedPieceEdit(null,[1,0,0]));
  assert.doesNotMatch(render(edited,'horn2L',{mirror:true}),/disabled=""[^>]*>Reset</,'with Mirror the twin\'s edit can be reset');
  assert.match(render(edited,'horn2L',{mirror:false}),/disabled=""[^>]*>Reset</,'without Mirror only this copy counts');
});

test('without a camera yet the tools still show, and no handles', () => {
  const recipe=normalizeRecipe({name:'Demon',params:{tusks:7}});
  const html=renderToStaticMarkup(React.createElement(PieceTools,{feed:createCameraFeed(),body:makeBody(recipe),recipe,piece:'tuskL',
    tool:'Move',setTool(){},mirror:true,setMirror(){},draft(){},commit(){},preferences:{}}));
  assert.match(html,/aria-label="Piece tools"/);
  assert.doesNotMatch(html,/Piece handles/);
});

// The owner on build 16: "controls are mirrored, at least for size - towards should be smaller". Every
// handle must follow the mouse on screen for a piece on the left and its twin on the right, whichever
// way the piece points, with Mirror on and off. The drags go through the tools' own layout and math.
const SIDES=normalizeRecipe({name:'Demon',params:{handType:'Fingers',footType:'Talon',claws:3,toeClaws:3,hornCount:1,horns:10}});
const PICKS=['hornL','hornR','finger2L','finger2R','toe1L','toe1R','claw1L','claw1R'];
const VIEWS={front:[1,0,.2],back:[-1,0,.2],left:[0,1,.2],right:[0,-1,.2],three:[1,-.7,.3]};
function view(body,id,direction) {
  const at=piecePivot(body,id), camera=new PerspectiveCamera(40,800/600,1,5000);
  camera.up.set(0,0,1); camera.position.set(...at.map((n,k) => n+direction[k]*300)); camera.lookAt(...at); camera.updateMatrixWorld();
  return camera;
}
const screen=(point,camera) => { const p=new Vector3(...point).project(camera); return {x:(p.x+1)*400,y:(1-p.y)*300}; };

test('Size: dragging the handle away from the piece\'s base makes it bigger, toward the base smaller, on the left and the right', () => {
  const body=makeBody(SIDES); let left=0, down=0;
  for (const id of PICKS) for (const mirror of [true,false]) for (const [name,direction] of Object.entries(VIEWS)) {
    const camera=view(body,id,direction), {centre,grip}=pieceToolHandles({body,piece:id,tool:'Size',camera,width:800,height:600});
    const label=id+' '+name+(mirror ? ' mirrored' : ''), length=Math.hypot(grip.x-centre.x,grip.y-centre.y), ux=(grip.x-centre.x)/length, uy=(grip.y-centre.y)/length;
    if (ux<-.5) left++;
    if (uy>.5) down++;
    const press={x:grip.x+3,y:grip.y-2}, drag={size:true,...press,start:{recipe:SIDES,edit:pieceEdit(SIDES,id)},ruler:sizeRuler(centre,grip,press)};
    const result=pointer => pieceDragRecipe(drag,pointer,{piece:id,mirror,scale:SIDES.scale}), size=pointer => pieceEdit(result(pointer),id).size;
    const away={x:press.x+ux*30,y:press.y+uy*30}, toward={x:press.x-ux*20,y:press.y-uy*20};
    assert.ok(size(away)>1.2,label+': away from the base grows it ('+size(away)+')');
    assert.ok(size(toward)<.85,label+': toward the base shrinks it ('+size(toward)+')');
    // What the user sees: the tip on screen goes farther from the base, or closer.
    if (name==='front' || name==='three') {
      const reach=recipe => { const b=makeBody(recipe), base=screen(piecePivot(b,id),camera), tip=screen(pieceTip(b,id),camera); return Math.hypot(tip.x-base.x,tip.y-base.y); };
      const before=reach(SIDES);
      assert.ok(reach(result(away))>before,label+': the tip goes away from the base on screen');
      assert.ok(reach(result(toward))<before,label+': the tip comes toward the base on screen');
    }
    // Past the base it never flips or vanishes: it stays at its least, the same as right at the base.
    const past=size({x:centre.x-ux*80,y:centre.y-uy*80}), least=size(centre);
    assert.ok(past>0 && past===least,label+': past the base it stays at its least ('+past+', '+least+')');
  }
  assert.ok(left>0 && down>0,'some pieces point left and some down on screen ('+left+', '+down+')');
});

test('Move: dragging an arrow moves the picked piece the way the arrow points on screen, left and right, Mirror on and off', () => {
  const body=makeBody(SIDES);
  for (const id of PICKS) for (const mirror of [true,false]) for (const name of ['front','three','right']) {
    const camera=view(body,id,VIEWS[name]), {at,centre,handles}=pieceToolHandles({body,piece:id,tool:'Move',camera,width:800,height:600});
    // An arrow pointing at the camera has no screen direction to follow.
    const shown=handle => Math.hypot(handle.projectedDx,handle.projectedDy), longest=Math.max(...handles.filter(handle => !handle.plane).map(shown));
    const arrows=handles.filter(handle => !handle.plane && shown(handle)>.35*longest);
    assert.ok(arrows.length>=2,id+' '+name+': arrows to drag');
    for (const handle of arrows) {
      const length=Math.hypot(handle.dx,handle.dy), ux=handle.dx/length, uy=handle.dy/length, press={x:handle.x-ux*10,y:handle.y-uy*10};
      const drag={move:true,...press,start:{recipe:SIDES,edit:pieceEdit(SIDES,id)},gesture:{handle,origin:new Vector3(...at),camera:camera.clone(),width:800,height:600}};
      const moved=makeBody(pieceDragRecipe(drag,{x:press.x+ux*40,y:press.y+uy*40},{piece:id,mirror,scale:SIDES.scale}));
      const now=screen(piecePivot(moved,id),camera), along=((now.x-centre.x)*ux+(now.y-centre.y)*uy)/40;
      assert.ok(along>.5,id+' '+name+' '+handle.axis+(mirror ? ' mirrored' : '')+': the piece follows the arrow ('+along.toFixed(2)+')');
    }
  }
});

test('Rotate: a ring turns the picked piece the way the main editor turns a selection dragged the same way', () => {
  // The main editor turns by the drag's degrees about the world axis (an Euler on that axis); the
  // piece's rings hand the piece the same axis and degrees.
  const body=makeBody(SIDES);
  for (const id of PICKS) for (const mirror of [true,false]) for (const [k,axis] of [[0,[1,0,0]],[1,[0,1,0]],[2,[0,0,1]]]) for (const degrees of [25,-40]) {
    const pivot=new Vector3(...piecePivot(body,id)), turns=[0,0,0];
    turns[k]=degrees*Math.PI/180;
    const main=new Vector3(...pieceTip(body,id)).sub(pivot).applyEuler(new Euler(...turns)).add(pivot);
    const turned=new Vector3(...pieceTip(makeBody(setPieceEdit(SIDES,id,turnedPieceEdit(null,axis,degrees),mirror)),id));
    assert.ok(turned.distanceTo(main)<1e-3,id+' '+'XYZ'[k]+' '+degrees+(mirror ? ' mirrored' : '')+': '+turned.toArray()+' vs '+main.toArray());
  }
});

// The owner: "test mouth button should be on the mouth itself - when i size and play with it (as well
// as in the mouth panel)". The stage shows Test mouth beside the lips on the head and the face.
test('Test mouth shows on the stage beside the mouth on the head and the face, only when the body has a mouth', () => {
  const plain=normalizeRecipe({name:'Orc'}), mouthed=closedMouthRecipe(plain);
  for (const part of ['head','face']) {
    assert.equal(showsMouthTest(part,bodyFeatures(mouthed.params)),true,part+' with a mouth');
    assert.equal(showsMouthTest(part,bodyFeatures(plain.params)),false,part+' without a mouth');
  }
  for (const part of [null,'chest','hand','neck']) assert.equal(showsMouthTest(part,bodyFeatures(mouthed.params)),false,String(part));
  const body=makeBody(mouthed), line=mouthSeam(body).map(v => Array.from(body.positions.subarray(3*v,3*v+3)));
  assert.ok(line.length>2,'the mouth has a lip line');
  const middle=[0,1,2].map(k => line.reduce((sum,p) => sum+p[k],0)/line.length);
  const render=testing => { const direction=[1,.3,.1];
    const camera=new PerspectiveCamera(40,800/600,1,5000);
    camera.up.set(0,0,1); camera.position.set(...middle.map((n,k) => n+direction[k]*250)); camera.lookAt(...middle); camera.updateMatrixWorld();
    const feed=createCameraFeed(); feed.publish({camera,width:800,height:600});
    return {camera,html:renderToStaticMarkup(React.createElement(StageMouthTest,{feed,line,testing,onTest(){},tip:'Opens and shuts the mouth on the body, to show which parts move with the jaw.'}))};
  };
  const {camera,html}=render(false);
  assert.match(html,/<button[^>]*class="model-maker-mouth-test"[^>]*aria-pressed="false"[^>]*>Test mouth<\/button>/);
  assert.match(html,/title="Opens and shuts the mouth on the body, to show which parts move with the jaw."/,'the same tooltip as the panel button');
  // Beside the lips: just past their right end on screen, at their height.
  const [, x, y]=html.match(/left:([\d.]+)px;top:([\d.]+)px/).map(Number), points=line.map(p => screen(p,camera));
  const right=Math.max(...points.map(p => p.x)), level=points.reduce((sum,p) => sum+p.y,0)/points.length;
  assert.ok(x>right && x-right<20 && Math.abs(y-level)<1,'beside the mouth: '+x+','+y+' vs '+right+','+level);
  assert.match(render(true).html,/aria-pressed="true"/,'pressed while the mouth is tested, like the panel button');
  assert.equal(renderToStaticMarkup(React.createElement(StageMouthTest,{feed:createCameraFeed(),line,testing:false,onTest(){},tip:''})),'','no camera yet, no button');
});
