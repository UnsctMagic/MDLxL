const { launchApp, closeApp, stubDialogs, sha256File, settle, clickMenu } = require('./helpers/app.cjs');
// Projector and SHAPE retain their data contracts with the shared vertex viewport.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

const root=path.resolve(__dirname,'..'),out=process.env.MDLXL_TEST_OUT||path.join(root,'out/forge-shared-regression');
// Commits recompute geoset bounds in double precision; MDX stores float32, so compare untouched geosets as they are saved.
const saved32=geosets=>geosets.map(g=>({...g,BoundsRadius:Math.fround(g.BoundsRadius)}));
function readView(selector='.forge-dialog .forge-editor'){
 const el=document.querySelector(selector+' [aria-label="3D model viewport"]');if(!el)throw Error('Missing viewport '+selector);

 { let p; const s = findFiberState(el, (s, props) => { if (s?.renderer&&s?.entries) { p=props; return true; } return false; }, { current: true }); if (s) {const r=s.renderer.domElement.getBoundingClientRect(),camera=s.camera;return {model:structuredClone(p.model),selection:structuredClone(p.selectionByGeoset),tool:p.transformMode,workplane:p.workplane,quad:p.quadView,camera:camera.position.toArray(),quaternion:camera.quaternion.toArray(),target:s.controls.target.toArray(),zoom:camera.zoom,rect:{x:r.x,y:r.y,width:r.width,height:r.height},points:p.model.Geosets.map(g=>Array.from({length:g.Vertices.length/3},(_,i)=>{const v=camera.position.clone().fromArray(g.Vertices,i*3).project(camera);return {x:r.x+(v.x+1)*r.width/2,y:r.y+(1-v.y)*r.height/2,z:v.z};}))};} }
 throw Error('Missing runtime');
}

(async()=>{
 fs.mkdirSync(out,{recursive:true});const {createStarterDocument}=await import('../src/starter-model.js'),{openDocument}=await import('../src/editor-document.js'),{buildForgePrimitive}=await import('../src/forge-primitives.js'),{commitForge,encodeForgeTga}=await import('../src/forge.js');
 const doc=createStarterDocument();doc.apply('Shield fixture',[],m=>commitForge(m,buildForgePrimitive({shape:'Plane',width:100,height:100,complexity:1}),{texturePath:'Textures\\white.blp'}));const fixture=path.join(out,'fixture.mdx');fs.writeFileSync(fixture,doc.serialize('mdx'));const hash=()=>sha256File(fixture),originalHash=hash();
 const launched = await launchApp({ out, fixture, timeout: 60000, bounds: {x:0,y:0,width:1600,height:1000}, show: 'hide', pageTimeout: 12000 }); const app = launched.app; const executable = launched.target.executablePath;const checks=[],errors=launched.errors;let page;
 const capture=async name=>{const data=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.capturePage().then(i=>i.toPNG().toString('base64')));const b=Buffer.from(data,'base64');fs.writeFileSync(path.join(out,name+'.png'),b);return b;};
 try{
 page=launched.page;await page.getByLabel('3D model viewport',{exact:true}).waitFor();
 const original=(await page.evaluate(readView,'.classic-view')).model,sidebar=await page.locator('.classic-sidebar').boundingBox();
 const forge=async()=>{await page.getByRole('button',{name:'Forge',exact:true}).click();return page.getByRole('dialog',{name:'Forge',exact:true});};
 let d=await forge();await d.getByRole('tab',{name:'Projector',exact:true}).click();
 const image=path.join(out,'image.tga');fs.writeFileSync(image,encodeForgeTga({width:8,height:8,data:new Uint8Array(256).fill(255)}));await d.locator('input[type=file]').setInputFiles(image);await d.getByRole('button',{name:'FORGE',exact:true}).waitFor();await settle(page, 500);
 const projector=d.locator('.forge-preview-canvas');await projector.getByRole('button',{name:'Quad View',exact:true}).click();assert.equal(await projector.locator('.quad-pane').count(),4);await capture('projector-quad');
 await d.getByLabel('Trim',{exact:true}).check();await settle(page, 300);assert.ok((await page.evaluate(readView,'.forge-mesh .forge-editor')).model.Geosets.length>1);await d.getByLabel('Trim',{exact:true}).uncheck();
 await d.getByRole('button',{name:'FORGE',exact:true}).click();await d.waitFor({state:'hidden'});let after=(await page.evaluate(readView,'.classic-view')).model;assert.equal(after.Geosets.length,original.Geosets.length+1);assert.deepEqual(saved32(after.Geosets.slice(0,original.Geosets.length)),saved32(original.Geosets));await page.keyboard.press('Control+z');assert.deepEqual((await page.evaluate(readView,'.classic-view')).model.Geosets,original.Geosets);checks.push('Projector: Quad View, trim, commit, preservation, undo');
 await page.locator('[data-hotkey="geosetsClear"]').click();await page.getByLabel('Select geoset 1',{exact:true}).check();
 const shape=async()=>{await clickMenu(app,'Bend');const d=page.getByRole('dialog',{name:'Shape geosets',exact:true});await d.waitFor();return d;};
 d=await shape();const shaped=()=>page.evaluate(readView,'.forge-shape-dialog .forge-editor');let effect=await shaped();assert.ok(effect.model.Geosets[0].Vertices.length>original.Geosets[1].Vertices.length);
 for(const name of ['Fold','Twist','Dome','Roll','Taper','Curve']){await d.getByRole('button',{name,exact:true}).click();await settle(page, 100);assert.equal(await d.getByRole('alert').count(),0);assert.notDeepEqual((await shaped()).model.Geosets[0].Vertices,original.Geosets[1].Vertices);}
 await d.getByRole('button',{name:'Quad View',exact:true}).click();assert.equal(await d.locator('.quad-pane').count(),4);await capture('shape-quad');await d.getByRole('button',{name:'Apply',exact:true}).click();await d.waitFor({state:'hidden'});after=(await page.evaluate(readView,'.classic-view')).model;assert.deepEqual(saved32([after.Geosets[0]]),saved32([original.Geosets[0]]));assert.notDeepEqual(after.Geosets[1].Vertices,original.Geosets[1].Vertices);assert.deepEqual(after.Bones,original.Bones);await page.keyboard.press('Control+z');assert.deepEqual((await page.evaluate(readView,'.classic-view')).model.Geosets,original.Geosets);checks.push('All six SHAPE effects, automatic support, Quad View, authored rig preservation and one-step undo');
 d=await shape();await d.getByRole('button',{name:'Reset',exact:true}).click();await d.getByRole('button',{name:'All',exact:true}).click();const input=d.getByLabel('X coordinate',{exact:true});await input.fill('45');await input.press('Tab');effect=await shaped();await d.getByRole('button',{name:'Apply',exact:true}).click();await d.waitFor({state:'hidden'});after=(await page.evaluate(readView,'.classic-view')).model;assert.deepEqual(after.Geosets[1].Vertices,effect.model.Geosets[0].Vertices);assert.deepEqual(after.Geosets[1].TVertices,original.Geosets[1].TVertices);await page.keyboard.press('Control+z');checks.push('SHAPE uses standard Move/coordinate transforms and preserves UVs');
 d=await shape();await d.getByRole('button',{name:'Cancel',exact:true}).click();assert.deepEqual((await page.evaluate(readView,'.classic-view')).model.Geosets,original.Geosets);
 d=await forge();assert.equal(await d.getByRole('tab',{name:'Glow Up',exact:true}).count(),0);await d.getByRole('button',{name:'Close Forge',exact:true}).click();await d.waitFor({state:'hidden'});after=(await page.evaluate(readView,'.classic-view')).model;checks.push('Glow Up is not a Forge mode (it lives in EMTR)');
 for(const format of ['MDX','MDL']){const saved=path.join(out,'saved.'+format.toLowerCase());await stubDialogs(app, { save: saved });await page.keyboard.press('F12');await page.getByRole('button',{name:'Save '+format+'…',exact:true}).click();await settle(page, 400);assert.equal(openDocument(fs.readFileSync(saved)).model.Geosets.length,after.Geosets.length);}
 checks.push('MDL/MDX native Save As');
 assert.equal((await page.locator('.classic-sidebar').boundingBox()).width,sidebar.width);assert.equal(hash(),originalHash);assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({executable,checks,rendererErrors:errors,fixtureSHA256:originalHash},null,2));console.log(JSON.stringify({pass:true,checks},null,2));
 }catch(e){if(page)await capture('failure');console.error('Renderer errors:',errors);throw e;}finally{if(app)await closeApp(app);}
})().catch(e=>{console.error(e);process.exitCode=1;});
