import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {testModel} from '../helpers/fixtures.cjs';
import {openDocument} from '../../src/editor-document.js';
import {keysInInterval,sampleGeosetAnimation} from '../../src/animation.js';
import {gamePathKey} from '../../src/game-path.js';
import {applyWraithStrike,fitWraithWeapon,WRAITH_SECTIONS} from '../../src/wraith-strike.js';
import {detectWraithMarks,wraithTiming} from '../../src/wraith-strike-timing.js';
import {wraithShellIds} from '../../src/wraith-strike-shell.js';
import {WRAITH_VARIATIONS,wraithSettings,wraithStyle} from '../../src/wraith-strike-style.js';

// Stock Footman: every variation of the strike, saved and reopened.
const path=testModel('corpus-sd/human__footman.mdx'),bytes=fs.readFileSync(path);
const open=()=>openDocument(bytes,path);
const near=(a,b,eps=1e-4)=>a.length===b.length&&Array.from(a).every((v,i)=>Math.abs(v-b[i])<eps);
const attack=(model,name)=>model.Sequences.findIndex(s=>s.Name===name);
function strike(doc,name,settings,copy=name+' - Wraith Strike'){
 const index=attack(doc.model,name),fit=fitWraithWeapon(doc.model,null,null,index),marks=detectWraithMarks(doc.model,index,fit);
 const result=doc.apply('Wraith Strike',WRAITH_SECTIONS,m=>applyWraithStrike(m,{sequence:index,fit,marks,name:copy,settings}));
 return {...result,marks,timing:wraithTiming(doc.model.Sequences[index].Interval,marks),source:index};
}
const reopen=doc=>openDocument(doc.serialize('mdx'),path).model;
const picture=(model,id)=>gamePathKey(model.Textures[id].Image);
const emitting=(node,[a,b])=>keysInInterval(node.Visibility,[a,b]).filter(k=>k.Vector[0]>0).map(k=>k.Frame-a);

for(const [variation,label] of WRAITH_VARIATIONS)test(label+' strike writes its own colours and stays inside its copy',()=>{
 const source=open().model,doc=open(),settings=wraithSettings(variation),style=wraithStyle(settings);
 const made=strike(doc,'Attack - 1',settings),saved=reopen(doc);
 assert.deepEqual(saved.Sequences.slice(0,source.Sequences.length),source.Sequences);
 const copy=saved.Sequences[made.sequence].Interval,offset=copy[0]-source.Sequences[made.source].Interval[0];

 const shell=saved.GeosetAnims.find(a=>a.GeosetId===made.shell);
 assert.ok(near(shell.Color,style.tint),'shell tint');
 assert.deepEqual(wraithShellIds(saved),[made.shell]);
 const ribbons=saved.RibbonEmitters.slice(source.RibbonEmitters.length);
 assert.equal(ribbons.length,1);
 assert.ok(near(ribbons[0].Color,style.trail.ribbon.Color),'trail colour');
 const added=saved.ParticleEmitters2.slice(source.ParticleEmitters2.length);
 const clouds=added.filter(n=>n.Name.startsWith('Wraith Strike cloud'));
 assert.ok(clouds.length>=2);
 for(const cloud of clouds){
  assert.equal(picture(saved,cloud.TextureID),gamePathKey(style.clouds.texture));
  assert.ok(cloud.SegmentColor.every((c,i)=>near(c,style.clouds.colors[i])),'cloud colours');
 }

 const weapon=added.filter(n=>!clouds.includes(n)&&!/ hit /.test(n.Name)),burst=added.filter(n=>/ hit /.test(n.Name));
 if(variation==='spirit')assert.equal(added.length,clouds.length,'the original has no extra emitters');
 else{
  assert.deepEqual(weapon.map(n=>picture(saved,n.TextureID)),style.particles.emitters.map(e=>gamePathKey(e.texture)));
  assert.deepEqual(burst.map(n=>n.Name),['Wraith Strike hit flash','Wraith Strike hit sparks']);
  // The weapon sheds through the swing; the burst fires at the hit.
  for(const node of weapon)assert.deepEqual(emitting(node,copy),[Math.max(1,made.timing.S-22-(copy[0]-offset))]);
  for(const node of burst)assert.deepEqual(emitting(node,copy),[made.timing.H-(copy[0]-offset)]);
  for(const node of [...weapon,...burst])assert.ok(node.SegmentColor.every(c=>Array.from(c).every(Number.isFinite)));
 }

 // Nothing of the strike shows in any other animation.
 for(const [i,seq] of source.Sequences.entries()){
  for(const node of [...added,...ribbons])assert.deepEqual(emitting(node,seq.Interval),[],node.Name+' in '+seq.Name);
  for(const t of [seq.Interval[0],Math.round((seq.Interval[0]+seq.Interval[1])/2),seq.Interval[1]])
   assert.equal(sampleGeosetAnimation(saved,made.shell,t,i).alpha,0,'shell in '+seq.Name);
 }
});

test('two strikes of one variation share their parts; another variation gets its own',()=>{
 const doc=open(),before=doc.model.ParticleEmitters2.length;
 const first=strike(doc,'Attack - 1',wraithSettings('fire'));
 const count=m=>({shells:wraithShellIds(m).length,ribbons:m.RibbonEmitters.length,emitters:m.ParticleEmitters2.length-before,materials:m.Materials.length});
 const one=count(doc.model);
 const second=strike(doc,'Attack - 2',wraithSettings('fire'));
 const two=count(doc.model);
 assert.equal(second.shell,first.shell);
 assert.deepEqual({...two,emitters:0},{...one,emitters:0},'shell, trail and materials are shared');
 const fireTint=Array.from(doc.model.GeosetAnims.find(a=>a.GeosetId===first.shell).Color);

 const third=strike(doc,'Attack - 2',wraithSettings('frost'),'Attack - 2 - Frost');
 const three=count(doc.model);
 assert.notEqual(third.shell,first.shell);
 assert.equal(three.shells,2);assert.equal(three.ribbons,two.ribbons+1);
 // Fire glows over plain crystal, frost over ice: one more shell material. The trail shares.
 assert.equal(three.materials,two.materials+1,'only the glow over another picture adds a material');
 const fourth=strike(doc,'Attack - 1',wraithSettings('fel'),'Attack - 1 - Fel');
 const saved=reopen(doc),four=count(saved);
 assert.equal(four.shells,3);
 assert.equal(four.materials,three.materials,'a glow over the same picture shares its material');
 assert.equal(saved.Geosets[fourth.shell].MaterialID,saved.Geosets[third.shell].MaterialID);
 // The fire strikes keep their colours.
 assert.deepEqual(Array.from(saved.GeosetAnims.find(a=>a.GeosetId===first.shell).Color),fireTint);
 const frost=wraithStyle(wraithSettings('frost'));
 assert.ok(near(saved.GeosetAnims.find(a=>a.GeosetId===third.shell).Color,frost.tint));
 // Each copy shows only its own shell.
 const mid=(i)=>{const [a,b]=saved.Sequences[i].Interval;return Array.from({length:40},(_,k)=>Math.round(a+(b-a)*k/39));};
 assert.ok(mid(third.sequence).every(t=>sampleGeosetAnimation(saved,first.shell,t,third.sequence).alpha===0),'fire shell hidden in the frost copy');
 assert.ok(mid(third.sequence).some(t=>sampleGeosetAnimation(saved,third.shell,t,third.sequence).alpha>.5),'frost shell shows in its copy');
 assert.ok(mid(second.sequence).every(t=>sampleGeosetAnimation(saved,third.shell,t,second.sequence).alpha===0),'frost shell hidden in the fire copy');
});

test('Dark shadow is saved as blended black parts with a trail material of its own',()=>{
 const source=open().model,doc=open();
 const made=strike(doc,'Attack - 1',wraithSettings('dark'));
 const lit=strike(doc,'Attack - 2',wraithSettings('shadow'));
 const saved=reopen(doc),style=wraithStyle(wraithSettings('dark'));
 const black=colour=>Array.from(colour).every(value=>value<=.1+1e-6);
 assert.ok(black(saved.GeosetAnims.find(a=>a.GeosetId===made.shell).Color));
 const [a,b]=saved.Sequences[made.sequence].Interval;
 const shown=node=>keysInInterval(node.Visibility,[a,b]).some(k=>k.Vector[0]>0);
 const emitters=saved.ParticleEmitters2.slice(source.ParticleEmitters2.length).filter(shown);
 assert.deepEqual(emitters.map(n=>n.Name.replace(/ \d+$/,'')).filter((n,i,list)=>list.indexOf(n)===i).sort(),['Wraith Strike cloud','Wraith Strike hit flash','Wraith Strike hit sparks','Wraith Strike smoke']);
 for(const node of emitters){
  assert.equal(node.FilterMode,0,node.Name+' blends');
  assert.ok(node.SegmentColor.every(black),node.Name+' is black');
 }
 const trails=saved.RibbonEmitters.slice(source.RibbonEmitters.length),dark=trails.filter(shown);
 assert.equal(dark.length,1);assert.equal(trails.length,2);
 assert.ok(black(dark[0].Color));
 const layer=saved.Materials[dark[0].MaterialID].Layers[0];
 assert.equal(layer.FilterMode,2);
 assert.equal(picture(saved,layer.TextureID),gamePathKey(style.trail.texture));
 // The Shadow strike in the same model keeps its glowing trail.
 const glowing=trails.find(n=>n!==dark[0]),other=saved.Materials[glowing.MaterialID].Layers[0];
 assert.notEqual(glowing.MaterialID,dark[0].MaterialID);
 assert.notEqual(other.FilterMode,2);
 assert.notEqual(picture(saved,other.TextureID),picture(saved,layer.TextureID));
 assert.notEqual(lit.shell,made.shell);
});

test('Disappearing off keeps the body as authored and still plays the whole effect',()=>{
 const base=wraithSettings('fire'),source=open().model;
 const run=settings=>{const doc=open(),made=strike(doc,'Attack - 1',settings);return {made,saved:reopen(doc)};};
 const full=run(base),kept=run({...base,layers:{...base.layers,vanish:false}});
 const [a,b]=kept.saved.Sequences[kept.made.sequence].Interval,from=source.Sequences[kept.made.source].Interval[0];
 const times=Array.from({length:120},(_,k)=>Math.round(a+(b-a)*k/119));
 const bodyAt=(model,t,i)=>source.Geosets.map((_,g)=>sampleGeosetAnimation(model,g,t,i).alpha);
 // Every body geoset shows exactly as in the source attack; with Disappearing on it hides.
 for(const t of times)assert.deepEqual(bodyAt(kept.saved,t,kept.made.sequence),bodyAt(source,t-a+from,kept.made.source),'body at '+(t-a)+' ms');
 assert.ok(times.some(t=>bodyAt(full.saved,t,full.made.sequence).includes(0)));
 // The glow, clouds, trail, particles and burst are the same as with Disappearing on.
 assert.ok(times.some(t=>sampleGeosetAnimation(kept.saved,kept.made.shell,t,kept.made.sequence).alpha>.5));
 const parts=r=>[...r.saved.ParticleEmitters2.slice(source.ParticleEmitters2.length),...r.saved.RibbonEmitters.slice(source.RibbonEmitters.length)].map(n=>[n.Name,keysInInterval(n.Visibility,r.saved.Sequences[r.made.sequence].Interval).map(k=>[k.Frame,k.Vector[0]])]);
 assert.deepEqual(parts(kept),parts(full));
 assert.deepEqual(keysInInterval(kept.saved.GeosetAnims.find(g=>g.GeosetId===kept.made.shell).Alpha,[a,b]),keysInInterval(full.saved.GeosetAnims.find(g=>g.GeosetId===full.made.shell).Alpha,[a,b]));
});

test('switches and sliders change exactly their part',()=>{
 const base=wraithSettings('fire');
 const run=settings=>{const doc=open(),source=open().model,made=strike(doc,'Attack - 1',settings),saved=reopen(doc);
  return {made,saved,source,added:saved.ParticleEmitters2.slice(source.ParticleEmitters2.length),ribbons:saved.RibbonEmitters.slice(source.RibbonEmitters.length)};};
 const full=run(base);

 // Only Disappearing left on: the body hides and returns and nothing else is added.
 const bare=run({...base,layers:{vanish:true,shell:false,clouds:false,trail:false,particles:false,burst:false}});
 assert.equal(bare.made.shell,undefined);
 assert.equal(bare.saved.Geosets.length,bare.source.Geosets.length);
 assert.equal(bare.added.length,0);assert.equal(bare.ribbons.length,0);
 assert.equal(bare.saved.Materials.length,bare.source.Materials.length);
 // The body still vanishes and returns.
 const [a,b]=bare.saved.Sequences[bare.made.sequence].Interval;
 const body=Array.from({length:60},(_,k)=>sampleGeosetAnimation(bare.saved,0,Math.round(a+(b-a)*k/59),bare.made.sequence).alpha);
 assert.ok(body.includes(0)&&body.includes(1));

 for(const layer of ['clouds','trail','particles','burst']){
  const off=run({...base,layers:{...base.layers,[layer]:false}});
  const names=list=>list.map(n=>n.Name.replace(/ \d+$/,'')).sort();
  const gone={clouds:n=>n.startsWith('Wraith Strike cloud'),trail:n=>n==='Wraith Strike ribbon',burst:n=>/ hit /.test(n),
   particles:n=>!/cloud|ribbon| hit /.test(n)}[layer];
  assert.deepEqual(names([...off.added,...off.ribbons]),names([...full.added,...full.ribbons]).filter(n=>!gone(n)),layer+' off');
 }

 const thick=run({...base,thickness:4});
 const spread=r=>{const v=r.saved.Geosets[r.made.shell].Vertices,g=r.saved.Geosets[0].Vertices;let far=0;
  for(let i=0;i<v.length;i+=3)far=Math.max(far,Math.hypot(v[i],v[i+1],v[i+2]));return far;};
 assert.ok(spread(thick)>spread(full)+2,'a thicker shell stands farther out');
 assert.equal(thick.saved.Geosets[thick.made.shell].Vertices.length,full.saved.Geosets[full.made.shell].Vertices.length);

 const dim=run({...base,glow:.5});
 const peak=r=>Math.max(...keysInInterval(r.saved.GeosetAnims.find(g=>g.GeosetId===r.made.shell).Alpha,r.saved.Sequences[r.made.sequence].Interval).map(k=>k.Vector[0]));
 assert.equal(peak(full),1);assert.ok(Math.abs(peak(dim)-.5)<1e-5);

 const cloud=r=>r.added.find(n=>n.Name.startsWith('Wraith Strike cloud')).EmissionRate;
 assert.equal(cloud(run({...base,clouds:2})),cloud(full)*2);
 const flames=r=>r.added.find(n=>n.Name==='Wraith Strike flames').EmissionRate;
 assert.equal(flames(run({...base,particles:2})),flames(full)*2);
 const flash=r=>r.added.find(n=>n.Name==='Wraith Strike hit flash').ParticleScaling[1];
 assert.ok(Math.abs(flash(run({...base,burst:2}))/flash(full)-2)<1e-4);
 assert.ok(Math.abs(run({...base,trail:.1}).ribbons[0].LifeSpan-.1)<1e-5);

 const tinted=run({...base,tint:[.2,.4,1]});
 assert.ok(near(tinted.saved.GeosetAnims.find(g=>g.GeosetId===tinted.made.shell).Color,[.2,.4,1]));
 assert.ok(near(tinted.ribbons[0].Color,[.2,.4,1]));
 for(const node of tinted.added)assert.ok(near(node.SegmentColor[1],[.2,.4,1]),node.Name+' colour');
});
