const { launchApp, closeApp } = require('./helpers/app.cjs');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
(async()=>{
 const input=path.resolve(process.argv[2]),original=fs.readFileSync(input),out=path.resolve('out/material-presets');fs.mkdirSync(out,{recursive:true});
 const { app, page } = await launchApp({ out: out, profile: path.join(out,'profile-'+Date.now()), env: { MDLVIS_HEADLESS:'1' }, timeout: 60000, fixture: input , pageTimeout: 20000, bounds: {x:-3000,y:0,width:1920,height:1080}, show: 'inactive' });
 let uv;
 try{

  await page.getByLabel('Select geoset 4',{exact:true}).waitFor({timeout:60000});
  await page.locator('[data-hotkey="geosetsClear"]').click();await page.getByLabel('Select geoset 4',{exact:true}).check();
  await page.locator('[aria-label="3D model viewport"]').click();await page.keyboard.press('Control+a');
  uv=page;const uvw=page.locator('.uv-tab-window');await page.locator('[data-hotkey="uv"]').click();
  await uvw.getByLabel('Material Properties',{exact:true}).waitFor();
  await uv.waitForFunction(()=>innerWidth>1800);
  const colors=await page.evaluate(async()=>{const names=Array.from({length:25},(_,i)=>'ReplaceableTextures\\TeamColor\\TeamColor'+String(i).padStart(2,'0')+'.blp');const records=await window.desktop.resolveTextures({names});return records.map(r=>({name:r.name,bytes:Array.from(r.bytes)}));});
  global.ImageData=class{constructor(width,height){this.width=width;this.height=height;this.data=new Uint8ClampedArray(width*height*4);}};
  const {decodeBLP,getBLPImageData}=await import('war3-model');
  const {decodeDds}=await import('../src/dds.js'),{decodeBlp2}=await import('../src/blp2.js'),{TGALoader}=await import('three/addons/loaders/TGALoader.js');
  const colorSamples=colors.map(r=>{const bytes=Uint8Array.from(r.bytes),magic=Buffer.from(bytes.slice(0,4)).toString(),pixels=magic==='DDS '?decodeDds(bytes.buffer):magic==='BLP2'?decodeBlp2(bytes.buffer):magic==='BLP1'?getBLPImageData(decodeBLP(bytes.buffer),0):new TGALoader().parse(bytes.buffer);return {name:r.name,pixel:Array.from(pixels.data.slice(0,4))};});
  assert.equal(colorSamples.length,25);assert.deepEqual(colorSamples[12].pixel,[156,0,0,255]);assert.deepEqual(colorSamples[24].pixel,[46,45,46,255]);console.log('PASS: all 25 native fixed colors resolve; Maroon and Black pixels verified');
  await uv.evaluate(()=>{
   window.uvState=()=> { const props = findFiberProps('.uv-workspace', props => props?.onMaterialPreset); if (props) return props; throw Error('Missing UV state'); };
   window.nativeState=()=>mdlxlProbe('.uv-tab-window .game-preview-root').runtime?.native||null;
  });
  await uv.waitForFunction(()=>nativeState()?.model?.Materials[4]?.Layers.length===3);
  await uvw.getByLabel('Material Properties',{exact:true}).selectOption('Team Color Overlay');
  assert.equal(await uvw.getByLabel('Material Properties',{exact:true}).inputValue(),'Team Color Overlay');
  await uvw.getByLabel('Material Properties',{exact:true}).selectOption('Color Tint');
  await uvw.getByLabel('Tint color',{exact:true}).selectOption('1');
  await uv.waitForFunction(()=>{const n=nativeState(),l=n?.model.Materials[4].Layers[1];return n?.model.Textures[l?.TextureID]?.Image.endsWith('TeamColor01.blp');});
  await uv.waitForFunction(()=>!document.querySelector('.uv-workspace-warning'));
  // Every value must come back; the order of an object's fields may differ after Undo.
  await uv.evaluate(()=>{window.modelValues=()=>JSON.stringify(uvState().model,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1)):v);});
  const tinted=await uv.evaluate(()=>modelValues());
  await uv.screenshot({path:path.join(out,'uv-blue.png')});
  const placement=await uv.evaluate(()=>{const side=document.querySelector('.uv-side-panel')||document.querySelector('.uv-live-preview');return {material:document.querySelector('[aria-label="UV material"]').getBoundingClientRect().toJSON(),properties:document.querySelector('[aria-label="Material Properties"]').getBoundingClientRect().toJSON(),header:document.querySelector('.uv-tab-window>header').getBoundingClientRect().toJSON(),side:side?.getBoundingClientRect().toJSON()};});
  assert.ok(Math.abs(placement.material.x-placement.side.x)<20,'material controls open the right column');assert.ok(placement.properties.x>placement.material.x);assert.ok(placement.material.y>=placement.header.bottom, 'material controls sit below the UV Wrapper title bar');
  await uvw.getByLabel('Material Properties',{exact:true}).selectOption('Team Color');
  await uv.waitForFunction(()=>nativeState()?.model.Materials[4].Layers.length===2);
  assert.equal(await uvw.getByLabel('Tint color',{exact:true}).count(),0);
  await uv.keyboard.press('Control+z');await uv.waitForFunction(v=>modelValues()===v,tinted);
  await uv.keyboard.press('Control+y');await uv.waitForFunction(()=>nativeState()?.model.Materials[4].Layers.length===2);
  await uvw.getByLabel('Material Properties',{exact:true}).selectOption('Team Color Overlay');
  await uv.waitForFunction(()=>nativeState()?.model.Materials[4].Layers.length===3);
  await uv.screenshot({path:path.join(out,'uv-overlay.png')});
  await uvw.getByRole('button',{name:'Close UV Wrapper',exact:true}).click();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.send('menu','Materials'));
  await page.getByRole('dialog',{name:'Material Manager',exact:true}).waitFor();
  await page.getByLabel('Material Properties',{exact:true}).selectOption('Color Tint');
  await page.getByLabel('Tint color',{exact:true}).selectOption('12');
  const textureFields=page.getByLabel('Texture',{exact:true});
  assert.equal(await textureFields.count(),2);
  await page.getByLabel('Material Properties',{exact:true}).selectOption('Team Color Overlay');
  const middleTexture=await textureFields.nth(1).inputValue();
  await textureFields.nth(0).selectOption('4');assert.equal(await textureFields.nth(2).inputValue(),'4');
  await textureFields.nth(2).selectOption('10');assert.equal(await textureFields.nth(0).inputValue(),'10');assert.equal(await textureFields.nth(1).inputValue(),middleTexture);
  await page.screenshot({path:path.join(out,'manager-matched-base.png')});
  console.log('PASS: changing either base texture through Material Manager keeps both texture selectors matched and the tint unchanged');
  const layers=await page.locator('.inspector-fields').innerText();assert.ok(layers.includes('Layer 2'));
  assert.ok(fs.readFileSync(input).equals(original));
  console.log('PASS: UV placement, all presets, live native renderer update, fixed blue texture resolved, tint visibility, undo/redo, manager tint selection, input file unchanged');
 }catch(error){console.error('Original failure:',error);if(uv&&!uv.isClosed()){await uv.screenshot({path:path.join(out,'failure.png')});console.error(await uv.locator('body').innerText());}else if(page)console.error(await page.locator('body').innerText());throw error;}
 finally{await closeApp(app);}
})().catch(e=>{console.error(e);process.exitCode=1;});
