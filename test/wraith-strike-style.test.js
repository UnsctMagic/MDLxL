import test from 'node:test';
import assert from 'node:assert/strict';
import {RIBBON_SWEEPS,sweepEmitters,sweepRibbonStyle} from '../src/ribbon-sweeps.js';
import {WRAITH_BOUNDS,WRAITH_LAYERS,WRAITH_VARIATIONS,wraithSettings,wraithStyle,wraithTextures,wraithTint} from '../src/wraith-strike-style.js';

const ids=WRAITH_VARIATIONS.map(([id])=>id);
const sweeps=RIBBON_SWEEPS.map(([id])=>id).filter(id=>id!=='plain'),elements=ids.filter(id=>sweeps.includes(id));
test('the variations are the elements of Add ribbon with the original Spirit first, and Dark shadow after Shadow',()=>{
 assert.equal(ids[0],'spirit');
 assert.deepEqual([...elements].sort(),[...sweeps].sort());
 for(const id of elements)assert.equal(WRAITH_VARIATIONS.find(([own])=>own===id)[1],RIBBON_SWEEPS.find(([sweep])=>sweep===id)[1]);
 assert.deepEqual(ids.filter(id=>!sweeps.includes(id)),['dark']);
 assert.deepEqual(WRAITH_VARIATIONS[ids.indexOf('shadow')+1],['dark','Dark shadow']);
});
test('Dark shadow draws only blacks, over the scene instead of as added light',()=>{
 const settings=wraithSettings('dark'),style=wraithStyle(settings);
 assert.deepEqual(settings.layers,{vanish:true,shell:true,clouds:true,trail:true,particles:true,burst:true});
 const colours=[style.tint,Array.from(style.trail.ribbon.Color),...style.clouds.colors,...style.burst.colors,...style.particles.emitters.flatMap(e=>e.colors)];
 for(const [r,g,b] of colours)assert.ok(r===g&&g===b&&r<=.1,'black, not '+[r,g,b]);
 assert.ok(style.particles.emitters.length>0);
 // Added light cannot darken: every part blends.
 assert.equal(style.clouds.filter,0);assert.equal(style.trail.filter,2);assert.equal(style.burst.flash.filter,0);
 for(const emitter of style.particles.emitters)assert.equal(emitter.FilterMode,0,emitter.Name);
 for(const picture of [style.clouds.texture,style.trail.texture,style.burst.flash.texture,...style.particles.emitters.map(e=>e.texture)])assert.ok(wraithTextures('dark').includes(picture),'loads '+picture);
 // The other variations keep the glow pictures and their own blending.
 const fire=wraithStyle(wraithSettings('fire'));
 assert.equal(fire.trail.filter,null);assert.equal(fire.burst.flash.filter,1);
 assert.notEqual(fire.trail.texture,style.trail.texture);assert.notEqual(fire.burst.flash.texture,style.burst.flash.texture);
});
test('Spirit starts as the original strike: teal, three parts, standard amounts',()=>{
 const settings=wraithSettings(),style=wraithStyle(settings);
 assert.deepEqual(settings.layers,{vanish:true,shell:true,clouds:true,trail:true,particles:false,burst:false});
 assert.deepEqual(style.tint,[.28,1,.5]);
 assert.equal(style.original,true);
 assert.deepEqual(style.clouds,{on:true,amount:1,texture:'ReplaceableTextures\\Weather\\Clouds8x8.blp',filter:1,gravity:-8,alpha:[50,110,0],
  colors:[[.22,.95,.5],[.08,.65,.42],[0,.22,.2]]});
 assert.deepEqual(style.trail.ribbon,sweepRibbonStyle('spirit'));
 assert.deepEqual([style.shell.glow,style.shell.thickness],[1,1]);
 assert.deepEqual(wraithStyle(undefined),style);
});
test('every other element has its own colours and starts with weapon particles and a hit burst',()=>{
 const seen=new Set();
 for(const id of elements.filter(id=>id!=='spirit')){
  const settings=wraithSettings(id),style=wraithStyle(settings);
  assert.deepEqual(settings.layers,{vanish:true,shell:true,clouds:true,trail:true,particles:true,burst:true},id);
  assert.equal(style.original,false,id);
  assert.deepEqual(Array.from(style.trail.ribbon.Color),Array.from(sweepRibbonStyle(id).Color),id);
  assert.deepEqual(style.particles.emitters,sweepEmitters(id),id);
  assert.equal(style.burst.sparks.Name,sweepEmitters(id).at(-1).Name,id);
  const key=style.tint.join();
  assert.ok(!seen.has(key)&&key!==wraithTint('spirit').join(),id+' tint');seen.add(key);
  for(const picture of [style.clouds.texture,...style.particles.emitters.map(e=>e.texture)])assert.ok(wraithTextures(id).includes(picture),id+' loads '+picture);
 }
});
test('a chosen colour recolours every part; Reset (no tint) returns the variation colours',()=>{
 const tint=[.9,.2,.6],style=wraithStyle({...wraithSettings('frost'),tint});
 assert.deepEqual(style.tint,tint);
 assert.deepEqual(Array.from(style.trail.ribbon.Color),Array.from(new Float32Array(tint)));
 assert.deepEqual(style.clouds.colors[1],tint);
 for(const emitter of style.particles.emitters)assert.deepEqual(emitter.colors[1],tint);
 assert.deepEqual(style.burst.colors[1],tint);
 assert.deepEqual(wraithStyle({...wraithSettings('frost'),tint:null}),wraithStyle(wraithSettings('frost')));
});
test('Disappearing is the first switch, on in every variation',()=>{
 assert.deepEqual(WRAITH_LAYERS[0],['vanish','Disappearing']);
 for(const id of ids){
  assert.equal(wraithStyle(wraithSettings(id)).vanish.on,true,id);
  assert.equal(wraithStyle({...wraithSettings(id),layers:{vanish:false}}).vanish.on,false,id);
 }
});
test('every slider starts inside its range, and a switched-off part is reported off',()=>{
 for(const id of ids){
  const settings=wraithSettings(id);
  for(const [key,[min,max]] of Object.entries(WRAITH_BOUNDS))assert.ok(settings[key]>=min&&settings[key]<=max,id+' '+key+' '+settings[key]);
 }
 for(const [layer] of WRAITH_LAYERS){
  const settings=wraithSettings('fire');
  const style=wraithStyle({...settings,layers:{...settings.layers,[layer]:false}});
  for(const [other] of WRAITH_LAYERS)assert.equal(style[other].on,other!==layer,layer+' off, '+other);
 }
 assert.throws(()=>wraithSettings('plain'),/Unknown variation/);
});
