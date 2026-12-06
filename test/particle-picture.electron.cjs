const { launchApp, closeApp, stubDialogs } = require('./helpers/app.cjs');

const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const root=process.cwd(),out=path.join(root,'out','particle-prototype','picture-'+Date.now()),profile=path.join(out,'profile');await fs.mkdir(profile,{recursive:true});
 let app;const errors=[];
 try{
  const launched = await launchApp({ out, profile, errors, timeout: 60000, bounds: { x: -3000, y: 0, width: 1100, height: 760 }, show: 'inactive', pageTimeout: 20000 }); app = launched.app;
  const page=launched.page;

  await page.getByRole('button',{name:'Emitter Editor',exact:true}).waitFor();
  await page.getByRole('button',{name:'Emitter Editor',exact:true}).click();const editor=page.getByRole('dialog',{name:'Particle Editor',exact:true});
  await editor.getByRole('button',{name:'New',exact:true}).click();await page.getByRole('button',{name:'Soft sparks',exact:true}).click();await page.locator('.pe-library').waitFor({state:'hidden'});
  await editor.getByRole('button',{name:'Look',exact:true}).click();await page.getByRole('button',{name:'Pause',exact:true}).click();
  const read=()=>page.evaluate(()=>{const el=document.querySelector('.pe-window');{ const v = findFiberState(el, v => v?.doc?.model&&v?.recipe); if (v) return {model:JSON.parse(JSON.stringify(v.doc.model)),undo:v.doc.historyStats.undoSteps}; }throw Error('Lab missing');});
  const runtime=()=>page.evaluate(()=>{const el=document.querySelector('.pe-preview .game-preview-root');{ const v = mdlxlProbe(el).runtime; if (v) {const p=v.native.particlesController.emitters[0];return {texture:p.props.TextureID,replaceable:p.props.ReplaceableId,images:v.native.model.Textures.map(t=>t.Image),count:p.particles.length,camera:v.controls.object.position.toArray()};} }return null;});
  const original=await read();
  const cameraBefore=(await runtime()).camera,canvas=page.locator('.pe-preview .game-preview-root canvas').first(),box=await canvas.boundingBox();
  // Start on empty preview space: an emitter handle can sit at the centre (it does in a Mac's layout), and dragging it moves the emitter.
  const start=await page.evaluate(box=>{for(let ring=0;ring<12;ring++)for(let step=0;step<8;step++){const a=step*Math.PI/4,x=box.x+box.width/2+Math.cos(a)*ring*20,y=box.y+box.height/2+Math.sin(a)*ring*20;if(document.elementFromPoint(x,y)?.tagName==='CANVAS'&&document.elementFromPoint(x+70,y+35)?.closest('.pe-preview'))return {x,y};}return null;},box);assert.ok(start,'empty preview space to drag from');
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(start.x+70,start.y+35,{steps:8});await page.mouse.up();
  // The preview moves its camera on its next drawn frame; a slower software renderer (a Mac) draws it after the drag returns.
  await page.waitForFunction(before=>mdlxlProbe(document.querySelector('.pe-preview .game-preview-root')).runtime?.controls.object.position.toArray().some((value,index)=>Math.abs(value-before[index])>0.001),cameraBefore).catch(()=>{});
  const cameraAfter=(await runtime()).camera;assert.ok(cameraAfter.some((value,index)=>Math.abs(value-cameraBefore[index])>0.001),'The normal mouse drag rotates the EMTR preview camera');
  await page.locator('.pe-picture-actions').getByRole('button',{name:'Team color',exact:true}).click();
  await page.locator('.pe-picture-actions').getByRole('button',{name:'Team glow',exact:true}).click();
  assert.equal((await read()).model.Textures.length,3);
  await page.locator('.pe-picture-choices').getByRole('button',{name:'Picture 1',exact:true}).click();
  assert.equal((await read()).model.ParticleEmitters2[0].ReplaceableId,0);
  await page.waitForFunction(()=>!document.querySelector('.pe-window .re-status')?.textContent.includes('Updating effect'));
  assert.equal((await runtime()).replaceable,0,'Switching from team glow clears the live override');
  await page.locator('.pe-picture-choices').getByRole('button',{name:'Team color',exact:true}).click();
  await page.getByRole('button',{name:'Remove team color picture',exact:true}).click();
  assert.equal((await read()).model.Textures.length,2);assert.equal((await read()).model.ParticleEmitters2[0].ReplaceableId,0);
  await editor.getByRole('button',{name:'Undo',exact:true}).click();assert.equal((await read()).model.Textures.length,3);
  await page.getByRole('button',{name:'Remove team color picture',exact:true}).click();await page.getByRole('button',{name:'Remove team glow picture',exact:true}).click();
  assert.deepEqual((await read()).model,original.model,'Both added team pictures are removable');
  await page.getByRole('button',{name:'Library…',exact:true}).click();const library=page.getByRole('dialog',{name:'Material and Texture Library',exact:true});await library.waitFor();
  await page.getByRole('button',{name:'Standard',exact:true}).click();await page.getByLabel('Search textures',{exact:true}).fill('GenericGlow64');
  const tile=page.locator('.tl-tile').filter({hasText:/GenericGlow64/i}).first();await tile.waitFor({timeout:60000});await tile.click();
  const use=page.getByRole('button',{name:'Use picture',exact:true});await use.waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('.tl-actions button')].some(b=>b.textContent==='Use picture'&&!b.disabled),null,{timeout:60000});
  // The Library may list a game picture by its stored .dds name; an emitter always names it by its .blp path (owner, 16 Nov).
  const nativePath=(await library.locator('.tl-details > code').first().innerText()).replace(/\.dds$/i,'.blp');
  await page.screenshot({path:path.join(out,'library.png')});await use.click();await library.waitFor({state:'hidden'});
  const imported=await read(),picture=imported.model.Textures.at(-1);assert.equal(picture.Image,nativePath);assert.equal(imported.model.ParticleEmitters2[0].ReplaceableId,0);assert.equal(imported.model.ParticleEmitters2[0].TextureID,1);
  await page.waitForFunction(()=>!document.querySelector('.pe-window .re-status')?.textContent.includes('Updating effect'));
  assert.equal((await runtime()).images[1],picture.Image);assert.ok((await runtime()).count>0);
  await page.screenshot({path:path.join(out,'picture.png')});
  await editor.getByRole('button',{name:'Save preset',exact:true}).click();await page.getByLabel('Preset name',{exact:true}).fill('Library picture proof');await page.getByRole('button',{name:'Save to My presets',exact:true}).click();await page.getByText('Saved Library picture proof',{exact:true}).waitFor();
  const names=await fs.readdir(path.join(profile,'particles','mine'));const saved=JSON.parse(await fs.readFile(path.join(profile,'particles','mine',names.find(n=>n.endsWith('.json'))),'utf8'));assert.equal(saved.native.Textures[0].Image,nativePath);assert.equal(saved.embeddedAssets.length,0);
  await editor.getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await read()).model,original.model,'One undo removes the library picture and reference together');
  const customName='OriginalSpark.tga',customFile=path.join(out,customName),{starterTextureAsset}=await import('./starter-picture.js');await fs.writeFile(customFile,starterTextureAsset().bytes);
  await app.evaluate(({dialog})=>{global.__originalOpen=dialog.showOpenDialog;});await stubDialogs(app, { open: customFile });
  await page.getByRole('button',{name:'Load picture…',exact:true}).click();await app.evaluate(({dialog})=>{dialog.showOpenDialog=global.__originalOpen;delete global.__originalOpen;});
  assert.equal((await read()).model.Textures.at(-1).Image,customName);
  await editor.getByRole('button',{name:'Save preset',exact:true}).click();await page.getByLabel('Preset name',{exact:true}).fill('Original picture proof');await page.getByRole('button',{name:'Save to My presets',exact:true}).click();await page.getByText('Saved Original picture proof',{exact:true}).waitFor();
  const personal=await Promise.all((await fs.readdir(path.join(profile,'particles','mine'))).filter(name=>name.endsWith('.json')).map(async name=>JSON.parse(await fs.readFile(path.join(profile,'particles','mine',name),'utf8'))));
  const custom=personal.find(item=>item.name==='Original picture proof');assert.equal(custom.native.Textures[0].Image,customName);assert.equal(custom.embeddedAssets[0].path,customName);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,out,checks:'Native and custom picture paths, preset storage, preview rotation by mouse drag, team color/glow removal, and undo'}));
 }catch(error){if(app){const page=await app.firstWindow();console.error((await page.locator('body').innerText()).slice(-1800));await page.screenshot({path:path.join(out,'failure.png')});}throw error;}
 finally{if(app)await closeApp(app);}
})().catch(error=>{console.error(error);process.exit(1);});
