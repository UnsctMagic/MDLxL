import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createDemoDocument,createNode,openDocument} from '../src/editor-document.js';
import {applyMaterialPreset,materialPreset,tintTexturePath,setMaterialLayerTexture,MATERIAL_FILTER_MODES} from '../src/material-presets.js';
import {TEAM_COLORS} from '../src/team-colors.js';
import {beginUVPreview,uvPreviewModel,applyUVPreviews} from '../src/uv-preview.js';
import {compositeMaterialPixels} from '../src/uv-material-compositor.js';
const fixture=()=>{const doc=createDemoDocument();doc.apply('base',['Materials','Textures'],m=>{m.Textures.push({Image:'Armor.blp',ReplaceableId:0,Flags:3});m.Materials[0].Layers=[{TextureID:m.Textures.length-1,FilterMode:1,Shading:0,CoordId:0,Alpha:1,TVertexAnimId:null}];});return doc;};
// MDX stores static alpha as float32 and adds parser-only defaults to tracks.
const layerSettings=({_MdxDefaults,...layer})=>({...layer,Alpha:typeof layer.Alpha==='number'?Math.fround(layer.Alpha):layer.Alpha});

test('overlay reproduces the archer armor stack and Color Tint builds a 2-layer Modulate2x stack while preserving unrelated data',()=>{
 const doc=fixture(),before=structuredClone(doc.model),base=doc.model.Materials[0].Layers[0].TextureID;
 for(const preset of ['Team Color Overlay','Color Tint']){
  doc.apply(preset,['Materials','Textures'],m=>applyMaterialPreset(m,0,preset,12));
  const layers=doc.model.Materials[0].Layers;
  assert.deepEqual(layers.map(l=>[l.FilterMode,l.Shading,l.Alpha]),preset==='Color Tint'?[[0,16,1],[6,17,1]]:[[0,16,1],[3,0,.05],[5,16,1]]);
  assert.equal(layers[0].TextureID,base);
  if(preset==='Team Color Overlay')assert.equal(layers[2].TextureID,base);
  const middle=doc.model.Textures[layers[1].TextureID];
  assert.equal(middle.ReplaceableId,preset==='Color Tint'?0:1);
  if(preset==='Color Tint')assert.equal(middle.Image,tintTexturePath(12));
  assert.equal(materialPreset(doc.model,0).preset,preset);
  for(const key of Object.keys(before))if(!['Materials','Textures'].includes(key))assert.deepEqual(doc.model[key],before[key],key);
 }
});
test('standard Team Color draws opaque replaceable color before the alpha-blended base',()=>{
 const doc=fixture(),base=doc.model.Materials[0].Layers[0].TextureID;
 for(const preset of ['Team Color','Color Tint','Team Color Overlay','Team Color'])doc.apply(preset,['Materials','Textures'],m=>applyMaterialPreset(m,0,preset));
 const layers=doc.model.Materials[0].Layers;
 assert.equal(layers.length,2);assert.equal(layers[0].FilterMode,0);assert.ok(layers[0].Shading&1);
 assert.equal(doc.model.Textures[layers[0].TextureID].ReplaceableId,1);assert.equal(layers[1].TextureID,base);assert.equal(layers[1].FilterMode,2);
 assert.equal(materialPreset(doc.model,0).preset,'Team Color');
});
test('each fixed color survives save/reopen, repeated application reuses textures, and edits undo exactly',()=>{
 const doc=fixture(),before=doc.serialize('mdx');
 for(let tint=0;tint<TEAM_COLORS.length;tint++){
  doc.apply('Tint',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Color Tint',tint));
  const count=doc.model.Textures.length;
  applyMaterialPreset(doc.model,0,'Color Tint',tint);assert.equal(doc.model.Textures.length,count);
  const reopened=openDocument(doc.serialize('mdx'),'tint.mdx');assert.equal(materialPreset(reopened.model,0).tint,tint);
  doc.undo();assert.deepEqual(doc.serialize('mdx'),before);
  doc.redo();assert.equal(materialPreset(doc.model,0).tint,tint);doc.undo();
 }
});
test('Current is a no-op and invalid choices do not append textures',()=>{
 const doc=fixture(),before=structuredClone(doc.model);assert.equal(applyMaterialPreset(doc.model,0,''),false);
 assert.throws(()=>applyMaterialPreset(doc.model,0,'Color Tint',100),/tint/);assert.deepEqual(doc.model,before);
});
test('supplied archer armor matches the overlay stack without rewriting the input',{skip:!process.env.MDLXL_ARCHER},()=>{
 const bytes=fs.readFileSync(process.env.MDLXL_ARCHER),doc=openDocument(bytes,'archer.mdx');
 const before=structuredClone(doc.model.Materials[4]);assert.deepEqual(before.Layers.map(l=>[l.FilterMode,l.Shading]),[[0,16],[3,0],[5,16]]);before.Layers[1].TextureID=doc.model.Textures.findIndex(t=>t.ReplaceableId===1);
 doc.apply('Overlay',['Materials','Textures'],m=>applyMaterialPreset(m,4,'Team Color Overlay'));
 assert.deepEqual(openDocument(doc.serialize('mdx'),'archer.mdx').model.Materials[4],before);
 assert.ok(bytes.equals(fs.readFileSync(process.env.MDLXL_ARCHER)));
});

test('5% additive tint contributes 5% RGB while ignoring texture alpha',()=>{
 const result=compositeMaterialPixels([{pixels:new Uint8ClampedArray([100,100,100,255]),filterMode:0,alpha:1},{pixels:new Uint8ClampedArray([200,0,0,0]),filterMode:3,alpha:.05}],1,1);
 assert.deepEqual([...result],[110,100,100,255]);
});

test('UV replacement preserves overlay, tint and team-color settings through preview, save, reopen and undo',()=>{
 for(const preset of ['Team Color Overlay','Color Tint','Team Color']){
  const doc=fixture();doc.apply(preset,['Materials','Textures'],m=>applyMaterialPreset(m,0,preset,12));
  const original=structuredClone(doc.model.Materials[0]),before=doc.serialize('mdx');
  const drafts=beginUVPreview(doc.model,{},[0],{name:'Textures\\Replacement.blp',bytes:new Uint8Array([1])});
  const check=m=>{
   const materialID=m.Geosets[0].MaterialID,layers=m.Materials[materialID].Layers;
   assert.equal(layers.length,original.Layers.length);assert.equal(materialPreset(m,materialID).preset,preset);
   for(let i=0;i<layers.length;i++){
    const retained=preset==='Team Color'?i===0:i===1;
    if(retained)assert.deepEqual(layerSettings(layers[i]),layerSettings(original.Layers[i]));
    else {assert.deepEqual(layerSettings(layers[i]),layerSettings({...original.Layers[i],TextureID:layers[i].TextureID}));assert.equal(m.Textures[layers[i].TextureID].Image,'Textures\\Replacement.blp');}
   }
  };
  check(uvPreviewModel(doc.model,drafts));assert.deepEqual(doc.serialize('mdx'),before);
  doc.apply('Replace base',['Materials','Textures','Geosets'],m=>applyUVPreviews(m,drafts));check(doc.model);
  const reopened=openDocument(doc.serialize('mdx'),'replacement.mdx').model;check(reopened);
  doc.undo();assert.deepEqual(doc.serialize('mdx'),before);doc.redo();check(doc.model);
 }
});
test('new direct filters preserve base settings and a returning filter restores its previous settings',()=>{
 for(const previous of ['Team Color','Team Color Overlay','Color Tint'])for(const [mode,preset] of MATERIAL_FILTER_MODES.entries()){
  const doc=fixture(),index=previous==='Team Color'?1:0;
  const remembered=structuredClone(doc.model.Materials[0].Layers[0]);
  doc.apply('Previous material',['Materials','Textures'],m=>{
   applyMaterialPreset(m,0,previous,12);
   m.Materials[0].Layers[index].Alpha={LineType:1,GlobalSeqId:null,Keys:[{Frame:0,Vector:new Float32Array([.7])},{Frame:500,Vector:new Float32Array([.3])}]};
  });
  const base=structuredClone(doc.model.Materials[0].Layers[index]);
  const before=doc.serialize('mdx'),textures=structuredClone(doc.model.Textures);
  doc.apply(preset,['Materials','Textures'],m=>applyMaterialPreset(m,0,preset));
  const expected=preset==='Transparent'?remembered:{...base,FilterMode:mode};
  const check=m=>{assert.deepEqual(m.Materials[0].Layers.map(layerSettings),[layerSettings(expected)]);assert.equal(materialPreset(m,0).preset,preset);assert.equal(m.Textures[m.Materials[0].Layers[0].TextureID].ReplaceableId,0);};
  const expectedTextures=previous==='Color Tint'?textures.filter(t=>t.Image!==tintTexturePath(12)):textures;
  check(doc.model);assert.deepEqual(doc.model.Textures,expectedTextures);
  check(openDocument(doc.serialize('mdx'),'filter.mdx').model);
  doc.undo();assert.deepEqual(doc.serialize('mdx'),before);doc.redo();check(doc.model);
 }
});
test('direct filters persist while a replacement is pending and after repeated replacements',()=>{
 for(const [mode,preset] of MATERIAL_FILTER_MODES.entries()){
  const doc=fixture();applyMaterialPreset(doc.model,0,'Team Color');
  let drafts=beginUVPreview(doc.model,{},[0],{name:'First.blp',bytes:new Uint8Array([1])});
  doc.apply(preset,['Materials','Textures'],m=>applyMaterialPreset(m,0,preset));
  drafts=beginUVPreview(doc.model,drafts,[0],{name:'Second.blp',bytes:new Uint8Array([2])});
  const check=m=>{const id=m.Geosets[0].MaterialID;assert.equal(materialPreset(m,id).preset,preset);assert.equal(m.Materials[id].Layers.length,1);assert.equal(m.Materials[id].Layers[0].FilterMode,mode);assert.equal(m.Textures[m.Materials[id].Layers[0].TextureID].Image,'Second.blp');};
  check(uvPreviewModel(doc.model,drafts));
  doc.apply('Save replacement',['Materials','Textures','Geosets'],m=>applyUVPreviews(m,drafts));check(doc.model);
  check(openDocument(doc.serialize('mdx'),'replacement.mdx').model);
 }
});

test('changing a two-pass glow to Add and back restores its full brightness without Undo',()=>{
 const doc=fixture();doc.apply('Authored glow',['Materials'],m=>{
  const layer={...m.Materials[0].Layers[0],FilterMode:4,Shading:49};
  m.Materials[0].Layers=[structuredClone(layer),structuredClone(layer)];
 });
 const before=doc.serialize('mdx'),original=structuredClone(doc.model),layers=original.Materials[0].Layers;
 const pixels=new Uint8ClampedArray([100,20,100,128]);
 const render=m=>compositeMaterialPixels(m.Materials[0].Layers.map(layer=>({pixels,filterMode:layer.FilterMode,alpha:layer.Alpha})),1,1);
 const brightness=render(original);
 assert.equal(materialPreset(doc.model,0).preset,'Add Alpha');
 doc.apply('Add',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Add'));
 assert.deepEqual(doc.model.Materials[0].Layers,layers.map(layer=>({...layer,FilterMode:3})));
 assert.equal(materialPreset(doc.model,0).preset,'Add');
 doc.apply('Add Alpha',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Add Alpha'));
 assert.deepEqual(doc.model,original);assert.deepEqual(render(doc.model),brightness);assert.deepEqual(doc.serialize('mdx'),before);
 assert.deepEqual(render(openDocument(doc.serialize('mdx'),'glow.mdx').model),brightness);
 doc.undo();assert.equal(doc.model.Materials[0].Layers.length,2);assert.equal(materialPreset(doc.model,0).preset,'Add');
 doc.redo();assert.deepEqual(doc.serialize('mdx'),before);
});

test('direct filters retain authored image layers, animation settings and procedural glow layers',()=>{
 const doc=fixture();doc.apply('Authored stack',['Materials','Textures','TextureAnims'],m=>{
  m.Textures.push({Image:'',ReplaceableId:2,Flags:0});
  m.TextureAnims.push({});
  const base=m.Materials[0].Layers[0];
  m.Materials[0].Layers=[{...base,FilterMode:4,Shading:49},{...base,FilterMode:4,Shading:145,CoordId:1,TVertexAnimId:0,
   TextureID:{LineType:0,GlobalSeqId:null,Keys:[{Frame:0,Vector:new Uint32Array([base.TextureID])}]},
   Alpha:{LineType:1,GlobalSeqId:null,Keys:[{Frame:0,Vector:new Float32Array([.7])},{Frame:500,Vector:new Float32Array([.3])}]}},
   {...base,TextureID:m.Textures.length-1,FilterMode:3}];
 });
 const original=structuredClone(doc.model);
 for(const [mode,preset] of MATERIAL_FILTER_MODES.entries()){
  applyMaterialPreset(doc.model,0,preset);
  const expected=structuredClone(original);expected.Materials[0].Layers[0].FilterMode=mode;expected.Materials[0].Layers[1].FilterMode=mode;
  assert.deepEqual(doc.model,expected,preset);
 }
});

test('returning to a previous setting restores its last complete material configuration',()=>{
 const doc=fixture();doc.apply('Authored glow',['Materials'],m=>{
  const layer={...m.Materials[0].Layers[0],FilterMode:4,Shading:49};
  m.Materials[0].Layers=[structuredClone(layer),structuredClone(layer)];
 });
 const original=structuredClone(doc.model.Materials[0]);
 for(const preset of ['Add','Team Color','Add Alpha'])doc.apply(preset,['Materials','Textures'],m=>applyMaterialPreset(m,0,preset));
 assert.deepEqual(doc.model.Materials[0],original);
 doc.apply('Color Tint',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Color Tint',12));
 doc.apply('Edit tint',['Materials'],m=>{m.Materials[0].PriorityPlane=7;m.Materials[0].Layers[1].Alpha=.3;});
 const tinted=structuredClone(doc.model.Materials[0]);
 doc.apply('Add',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Add'));
 doc.apply('Color Tint',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Color Tint'));
 assert.deepEqual(doc.model.Materials[0],tinted);
 doc.undo();assert.equal(materialPreset(doc.model,0).preset,'Add');doc.redo();assert.deepEqual(doc.model.Materials[0],tinted);
 assert.deepEqual(openDocument(doc.serialize('mdx'),'restored.mdx').model.Materials[0].Layers.map(layerSettings),tinted.Layers.map(layerSettings));
});
test('manager changes to either base pass of a 3-layer stack keep static and animated textures paired, without changing the middle layer',()=>{
 const doc=fixture();applyMaterialPreset(doc.model,0,'Team Color Overlay');const mat=doc.model.Materials[0],middle=structuredClone(mat.Layers[1]);
 doc.model.Textures.push({Image:'Other.blp',ReplaceableId:0,Flags:0});const id=doc.model.Textures.length-1;
 setMaterialLayerTexture(mat,2,id);assert.equal(mat.Layers[0].TextureID,id);assert.deepEqual(mat.Layers[1],middle);
 mat.Layers[1].TextureID=0;mat.Layers[1].Alpha=.25;
 const track={LineType:0,GlobalSeqId:null,Keys:[{Frame:0,Vector:new Uint32Array([id])}]};
 setMaterialLayerTexture(mat,0,track);assert.deepEqual(mat.Layers[2].TextureID,track);assert.notEqual(mat.Layers[0].TextureID,mat.Layers[2].TextureID);
 setMaterialLayerTexture(mat,1,id);assert.deepEqual(mat.Layers[0].TextureID,track);assert.deepEqual(mat.Layers[2].TextureID,track);
});

test('Color Tint visibly tints grey and colored textures across colors and still recognises legacy saved stacks',()=>{
 const renderTint=(baseRgb,tint)=>{
  const doc=fixture();
  doc.apply('Tint',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Color Tint',tint));
  const color=TEAM_COLORS[tint],mat=doc.model.Materials[0];
  assert.equal(materialPreset(doc.model,0).preset,'Color Tint');
  assert.equal(materialPreset(doc.model,0).tint,tint);
  const layers=mat.Layers.map(layer=>{
   const isTint=doc.model.Textures[layer.TextureID]?.Image===tintTexturePath(color.index);
   return {pixels:new Uint8ClampedArray([...(isTint?color.rgb:baseRgb),255]),filterMode:layer.FilterMode,alpha:layer.Alpha};
  });
  return {pixel:Array.from(compositeMaterialPixels(layers,1,1)),tintLayer:mat.Layers.find(l=>doc.model.Textures[l.TextureID]?.Image===tintTexturePath(color.index))};
 };
 // Neutral grey and GargoyleSpire-like purple stone with 6 · Green must visibly turn green.
 const greenGrey=renderTint([128,128,128],6);
 assert.ok(greenGrey.pixel[1]-greenGrey.pixel[0]>100 && greenGrey.pixel[1]-greenGrey.pixel[2]>100,`green tint on grey was barely visible: ${greenGrey.pixel}`);
 const greenStone=renderTint([100,75,130],6);
 assert.ok(greenStone.pixel[1]>greenStone.pixel[0]*2 && greenStone.pixel[1]>greenStone.pixel[2]*2,`green tint on purple stone stayed untinted: ${greenStone.pixel}`);
 assert.ok((greenGrey.tintLayer?.Shading&17)===17,'tint layer is unshaded and two-sided for 3D previews');
 const redGrey=renderTint([128,128,128],0).pixel;
 assert.ok(redGrey[0]-redGrey[1]>100 && redGrey[0]-redGrey[2]>100,`red tint on grey was barely visible: ${redGrey}`);
 const blueGrey=renderTint([128,128,128],1).pixel;
 assert.ok(blueGrey[2]-blueGrey[0]>100 && blueGrey[2]-blueGrey[1]>100,`blue tint on grey was barely visible: ${blueGrey}`);
 const blackGrey=renderTint([128,128,128],24).pixel,snowGrey=renderTint([128,128,128],21).pixel;
 assert.ok(blackGrey[0]<70 && snowGrey[0]>200,`black and snow tints must separate clearly: black=${blackGrey}, snow=${snowGrey}`);
 // Legacy 3-layer saved Color Tint stacks remain recognised before and after MDX round-trip.
 const legacy=fixture();
 legacy.apply('Legacy tint',['Materials','Textures'],m=>{
  const base=m.Materials[0].Layers[0],id=m.Textures.push({Image:tintTexturePath(6),ReplaceableId:0,Flags:0})-1;
  m.Materials[0].Layers=[
   {...structuredClone(base),FilterMode:0,Shading:16,Alpha:1},
   {FilterMode:3,Shading:0,TextureID:id,TVertexAnimId:null,CoordId:0,Alpha:.05},
   {...structuredClone(base),FilterMode:5,Shading:16,Alpha:1},
  ];
 });
 assert.deepEqual(materialPreset(legacy.model,0),{preset:'Color Tint',tint:6});
 assert.deepEqual(materialPreset(openDocument(legacy.serialize('mdx'),'legacy.mdx').model,0),{preset:'Color Tint',tint:6});
});

test('changing or disabling Color Tint drops unused added tint textures, remaps all TextureIDs, preserves pre-existing ones, and undoes cleanly',()=>{
 const doc=fixture();
 let extraMatId,animMatId;
 doc.apply('Setup pre-existing tint and extra material',['Materials','Textures'],m=>{
  m.Textures.push({Image:tintTexturePath(4),ReplaceableId:0,Flags:0}); // pre-existing unused TeamColor04
  extraMatId=m.Materials.push({PriorityPlane:0,RenderMode:0,Layers:[{TextureID:1,FilterMode:0,Shading:0,CoordId:0,Alpha:1,TVertexAnimId:null}]})-1;
 });
 const preExistingPath=tintTexturePath(4);
 doc.apply('Color Tint Red',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Color Tint',0));
 // Add a texture AFTER TeamColor00 and reference it from a material, an animated TextureID track, a ribbon material, and a ParticleEmitter2.
 doc.apply('Add higher-index texture consumers',['Materials','Textures','Nodes','PivotPoints'],m=>{
  const trailId=m.Textures.push({Image:'Textures\\Trail.blp',ReplaceableId:0,Flags:0})-1;
  animMatId=m.Materials.push({PriorityPlane:0,RenderMode:0,Layers:[{
   TextureID:{LineType:0,GlobalSeqId:null,Keys:[{Frame:0,Vector:new Int32Array([trailId])}]},
   _MdxDefaults:{TextureID:trailId},FilterMode:0,Shading:0,CoordId:0,Alpha:1,TVertexAnimId:null,
  }]})-1;
  const ribbonMatId=m.Materials.push({PriorityPlane:0,RenderMode:0,Layers:[{TextureID:trailId,FilterMode:3,Shading:17,CoordId:0,Alpha:1,TVertexAnimId:null}]})-1;
  const ribbon=createNode(m,'RibbonEmitter');ribbon.MaterialID=ribbonMatId;
  const sparks=createNode(m,'ParticleEmitter2');sparks.TextureID=trailId;
 });
 const afterTrailAdd=doc.serialize('mdx');
 const tintImages=m=>m.Textures.filter(t=>!t.ReplaceableId && /TeamColor\d+\.blp$/i.test(t.Image)).map(t=>t.Image);
 const assertTrailValid=m=>{
  const trailIndex=m.Textures.findIndex(t=>t.Image==='Textures\\Trail.blp');
  assert.ok(trailIndex>=0,'Trail.blp must remain in Textures');
  const animLayer=m.Materials[animMatId].Layers[0];
  assert.equal(animLayer.TextureID.Keys[0].Vector[0],trailIndex,'animated TextureID key remapped');
  assert.equal(animLayer._MdxDefaults.TextureID,trailIndex,'_MdxDefaults.TextureID remapped');
  const ribbonMat=m.Materials[m.RibbonEmitters[0].MaterialID];
  assert.equal(ribbonMat.Layers[0].TextureID,trailIndex,'ribbon material TextureID remapped');
  assert.equal(m.ParticleEmitters2[0].TextureID,trailIndex,'ParticleEmitter2 TextureID remapped');
 };
 // Cycle through several colours: TeamColor00 must be dropped and Trail.blp references remapped.
 for(const tint of [6,1,4,12]) doc.apply('Color Tint',['Materials','Textures'],m=>applyMaterialPreset(m,0,'Color Tint',tint));
 assert.deepEqual(tintImages(doc.model).sort(),[preExistingPath,tintTexturePath(12)].sort());
 assertTrailValid(doc.model);
 // Another material shares TeamColor12: turning Color Tint off on Material 0 must keep TeamColor12.
 doc.apply('Mat extra Maroon',['Materials','Textures'],m=>applyMaterialPreset(m,extraMatId,'Color Tint',12));
 doc.apply('Mat 0 None',['Materials','Textures'],m=>applyMaterialPreset(m,0,'None'));
 assert.deepEqual(tintImages(doc.model).sort(),[preExistingPath,tintTexturePath(12)].sort());
 assertTrailValid(doc.model);
 // Turning Color Tint off on the second material drops TeamColor12, while keeping pre-existing TeamColor04.
 doc.apply('Mat extra None',['Materials','Textures'],m=>applyMaterialPreset(m,extraMatId,'None'));
 assert.deepEqual(tintImages(doc.model),[preExistingPath]);
 assertTrailValid(doc.model);
 // Undo all the way back to afterTrailAdd restores TeamColor00 and all Trail.blp indices cleanly.
 for(let i=0;i<7;i++) assert.equal(doc.undo(),true);
 assert.deepEqual(doc.serialize('mdx'),afterTrailAdd);
 assertTrailValid(doc.model);
 // Redo back to the cleaned state works cleanly too.
 for(let i=0;i<7;i++) assert.equal(doc.redo(),true);
 assert.deepEqual(tintImages(doc.model),[preExistingPath]);
 assertTrailValid(doc.model);
});
