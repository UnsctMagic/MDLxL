import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PerspectiveCamera } from 'three';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
import { movedPieceEdit, piecePivot, setPieceEdit } from '../src/model-maker-piece-edit.js';

// Execute the real JSX component, not a regex over source.
async function component(file) {
  const result=await build({entryPoints:[new URL('../app/'+file,import.meta.url).pathname.replace(/^\/(\w:)/,'$1')],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}}, require=createRequire(import.meta.url);
  new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);
  return module.exports;
}
const { default: PieceTools, createCameraFeed }=await component('ModelMakerPieceTools.jsx');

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
