const { gameFolder } = require('./helpers/fixtures.cjs');
const { launchApp, closeApp, settle } = require('./helpers/app.cjs');

const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const root=process.cwd(),out=path.join(root,'out','particle-prototype','ribbon-fit-'+Date.now());await fs.mkdir(out,{recursive:true});
 const {CascReader}=require('../electron/casc.cjs'),reader=new CascReader(await gameFolder(),root);let bytes;
 try{bytes=await reader.read('war3.w3mod:units\\orc\\heroblademaster\\heroblademaster.mdx');}finally{reader.close();}
 const fixture=path.join(out,'Blademaster.mdx');await fs.writeFile(fixture,bytes);
 const {openDocument}=await import('../src/editor-document.js'),{fitRibbonToPolygons,ribbonSwingWindow}=await import('../src/particle-ribbon-fit.js'),{Vector3,Matrix4}=await import('three');
 const original=openDocument(bytes,fixture).model,selection={3:[11,12,9,13,14]},expected=fitRibbonToPolygons(original,selection);assert.equal(expected.polygons,3);assert.equal(expected.parent,7);
 let app;const errors=[];
 try{
  const launched = await launchApp({ out, fixture, errors, timeout: 60000, bounds: { x: -3000, y: 0, width: 1400, height: 920 }, show: 'inactive', pageTimeout: 20000 }); app = launched.app;
  const page=launched.page;

  await page.waitForFunction(name=>mdlxlProbe().session?.path?.endsWith(name),path.basename(fixture));
  await page.locator('.classic-geosets').getByRole('button',{name:'Clear',exact:true}).click();
  await page.getByLabel('Select geoset 3',{exact:true}).check();await page.getByLabel('Show all geosets',{exact:true}).uncheck();
  await page.getByLabel('View direction',{exact:true}).selectOption('top');
  await page.locator('.viewport').click({position:{x:30,y:120}});await page.keyboard.press('ControlOrMeta+A');await page.getByRole('button',{name:'Fit selection',exact:true}).click();
  // Use the native camera only to locate triangle centers; real Shift-clicks own selection.
  await settle(page, 150);
  const centers=await page.evaluate(points=>{let el=document.querySelector('.viewport');{ const state = findFiberState(el, state => state?.renderer&&state?.camera); if (state) {const rect=state.renderer.domElement.getBoundingClientRect();return points.map(point=>{const v=state.camera.position.clone().set(...point).project(state.camera);return {x:rect.x+(v.x+1)*rect.width/2,y:rect.y+(1-v.y)*rect.height/2};});} }throw Error('Camera missing');},[8,9,10].map(face=>{const g=original.Geosets[3],ids=Array.from(g.Faces.slice(face*3,face*3+3));return [0,1,2].map(axis=>ids.reduce((sum,id)=>sum+g.Vertices[id*3+axis],0)/3);}));
  for(let i=0;i<centers.length;i++){if(i)await page.keyboard.down('Shift');await page.mouse.click(centers[i].x,centers[i].y);if(i)await page.keyboard.up('Shift');}
  await page.screenshot({path:path.join(out,'marked-polygons.png')});
  await page.getByRole('button',{name:'Emitter Editor',exact:true}).click();const editor=page.getByRole('dialog',{name:'Particle Editor',exact:true});
  await page.getByRole('button',{name:'Add ribbon',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Create',exact:true}).isEnabled(),true);
  for(const label of ['Attach effect to','Effect start','Effect end','Placement playhead'])assert.equal(await page.getByLabel(label,{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'End here',exact:true}).count(),0);
  const choices=page.locator('.pe-ribbon-sequences input');assert.equal(await choices.count(),original.Sequences.length);
  for(let i=0;i<original.Sequences.length;i++)await choices.nth(i).uncheck();
  assert.equal(await page.getByRole('button',{name:'Create',exact:true}).isEnabled(),false,'Create requires a visible animation (#491)');
  await choices.nth(3).check();await choices.nth(2).check();
  const seek=async(label,time)=>{const input=page.getByLabel(label,{exact:true});await input.click();await page.keyboard.press('Home');const step=Number(await input.getAttribute('step')||1),min=Number(await input.getAttribute('min')||0);for(let i=min;i<time;i+=step)await page.keyboard.press('ArrowRight');};
  await page.getByLabel('Fitted weapon edge',{exact:true}).waitFor();await page.screenshot({path:path.join(out,'choose-animations.png')});
  const read=()=>page.evaluate(()=>{let el=document.querySelector('.pe-window');{ const props = findFiberState(el, props => { const doc = props?.doc; return doc?.model; }, { props: true }); if (props) { const doc = props?.doc; return {model:JSON.parse(JSON.stringify(doc.model)),undo:doc.historyStats.undoSteps}; } }throw Error('Model missing');});
  const before=await read();await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.deepEqual(await read(),before);
  await page.getByRole('button',{name:'Add ribbon',exact:true}).click();for(let i=0;i<original.Sequences.length;i++)await choices.nth(i).uncheck();await choices.nth(3).check();await choices.nth(2).check();
  await page.getByRole('button',{name:'Create',exact:true}).click();await page.getByText('Ribbon added. Drag its two ends to adjust the edge.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Particle context',{exact:true}).inputValue(),'On model');assert.equal(await page.getByRole('button',{name:'Create',exact:true}).count(),0);
  const added=await read(),r=added.model.RibbonEmitters.at(-1);assert.equal(r.Parent,7);assert.equal(added.model.Helpers.length,before.model.Helpers.length);assert.equal(added.model.Materials[r.MaterialID].Layers[0].Shading,17);assert.equal(added.undo,before.undo+1);assert.deepEqual(added.model.Geosets,before.model.Geosets);assert.deepEqual(added.model.Bones,before.model.Bones);assert.deepEqual(added.model.Sequences,before.model.Sequences);
  const saved=await page.evaluate(()=>{let el=document.querySelector('.pe-window');{ const props = findFiberState(el, props => { const doc = props?.doc; return doc?.model; }, { props: true }); if (props) { const doc = props?.doc; return Array.from(doc.serialize('mdx')); } }throw Error('Model missing');});await fs.writeFile(path.join(out,'created-ribbon.mdx'),Buffer.from(saved));
  // Checked animations show the ribbon only while the sword swings, as Blizzard keys it.
  const key=frame=>r.Visibility.Keys.find(item=>item.Frame===frame)?.Vector[0];
  for(let i=0;i<original.Sequences.length;i++){
   const [start,end]=original.Sequences[i].Interval;
   if(![2,3].includes(i)){assert.equal(key(start),0);assert.equal(key(end),0);continue;}
   const [on,off]=ribbonSwingWindow(original,i,7,expected.endpoints);
   assert.equal(key(on),1,'Ribbon appears as the swing starts');if(off<end)assert.equal(key(off),0,'Ribbon ends after the swing');
  }
  assert.equal(key(original.Sequences[2].Interval[0]),0,'Attack wind-up has no ribbon');
  const [swingOn,swingOff]=ribbonSwingWindow(original,2,7,expected.endpoints);assert.ok(swingOn>14333&&swingOff<15500,'Attack window is inside the clip: '+swingOn+'-'+swingOff);
  await page.getByRole('button',{name:'Pause',exact:true}).click();await seek('Particle preview playhead',14900);
  const runtime=()=>page.evaluate(id=>{let el=document.querySelector('.pe-preview .game-preview-root');{ const v = mdlxlProbe(el).runtime; if (v) {const n=v.native,r=n.ribbonsController.emitters.find(e=>e.props.ObjectId===id);return {frame:n.getFrame(),ribbon:Array.from(n.rendererData.nodes[id].matrix),parent:Array.from(n.rendererData.nodes[7].matrix),segments:r.creationTimes.length};} }return null;},r.ObjectId);
  await page.waitForFunction(()=>!document.querySelector('.pe-window .re-status')?.textContent.includes('Updating effect'));
  for(const time of [swingOn+50,Math.round((swingOn+swingOff)/2),swingOff-25]){await seek('Particle preview playhead',time);await settle(page, 250);const state=await runtime();assert.equal(state.frame,time);const matrix=new Matrix4().fromArray(state.ribbon),parent=new Matrix4().fromArray(state.parent),pivot=Object.values(r.PivotPoint);for(let i=0;i<2;i++){const actual=new Vector3(...pivot).add(new Vector3(0,i?r.HeightAbove:-r.HeightBelow,0)).applyMatrix4(matrix),want=new Vector3(...expected.endpoints[i]).applyMatrix4(parent);assert.ok(actual.distanceTo(want)<.0002,'Native ribbon stays fitted to the moving sword');}assert.ok(state.segments>0);}
  await page.getByLabel('Particle preview animation',{exact:true}).selectOption('3');await seek('Particle preview playhead',original.Sequences[3].Interval[0]+300);await settle(page, 350);const second=await runtime();assert.ok(second.segments>0,'Second checked animation emits a ribbon');
  const secondMatrix=new Matrix4().fromArray(second.ribbon),secondParent=new Matrix4().fromArray(second.parent);for(let i=0;i<2;i++)assert.ok(new Vector3(...Object.values(r.PivotPoint)).add(new Vector3(0,i?r.HeightAbove:-r.HeightBelow,0)).applyMatrix4(secondMatrix).distanceTo(new Vector3(...expected.endpoints[i]).applyMatrix4(secondParent))<.0002,'Fitted orientation remains in the second animation');
  await page.getByLabel('Particle preview animation',{exact:true}).selectOption('0');await seek('Particle preview playhead',original.Sequences[0].Interval[0]+300);await settle(page, 350);assert.equal((await runtime()).segments,0,'Unchecked animation emits no ribbon');
  await page.getByLabel('Particle preview animation',{exact:true}).selectOption('2');await seek('Particle preview playhead',14800);await settle(page, 350);
  await page.getByRole('button',{name:'Fit view',exact:true}).click();await page.screenshot({path:path.join(out,'sword-ribbon.png')});
  const handle=page.getByRole('slider',{name:'Ribbon upper edge',exact:true}),box=await handle.locator('circle').boundingBox();await page.mouse.move(box.x+7,box.y+7);await page.mouse.down();await page.mouse.move(box.x+37,box.y-18,{steps:5});await page.mouse.up();
  const changed=await read();assert.notEqual(changed.model.RibbonEmitters.at(-1).HeightAbove,r.HeightAbove);assert.equal(changed.undo,added.undo+1);assert.deepEqual(changed.model.Geosets,added.model.Geosets);
  await editor.getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await read()).model,added.model);await editor.getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await read()).model,before.model);
  await editor.getByRole('button',{name:'New',exact:true}).click();await page.getByRole('button',{name:'Ribbon trail',exact:true}).click();await page.getByRole('button',{name:'Preview swing',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Preview swing',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Pause',exact:true}).click();await seek('Particle preview playhead',1000);await settle(page, 350);
  const lab=()=>page.evaluate(()=>{let el=document.querySelector('.pe-window');{ const value = findFiberState(el, value => value?.recipe&&value?.doc); if (value) return JSON.parse(JSON.stringify(value.doc.model)); }throw Error('Lab missing');});
  const newRibbon=await lab();assert.equal(newRibbon.Helpers.length,0);assert.equal(newRibbon.Materials[0].Layers[0].FilterMode,4);assert.equal(newRibbon.RibbonEmitters[0].Translation,undefined);
  const guideError=await page.evaluate(()=>{let el=document.querySelector('.pe-preview .game-preview-root');{ const state = mdlxlProbe(el).runtime; if (state) {const n=state.native,r=n.model.RibbonEmitters[0],camera=state.controls.object,point=state.controls.target.clone().set(r.PivotPoint[0],r.PivotPoint[1]+r.HeightAbove,r.PivotPoint[2]).applyMatrix4(camera.matrixWorld.clone().fromArray(n.rendererData.nodes[r.ObjectId].matrix)).project(camera),canvas=el.querySelector('[data-clean-model-canvas]'),handle=document.querySelector('[aria-label="Ribbon upper edge"] circle');return Math.hypot(Number(handle.getAttribute('cx'))-(point.x+1)*canvas.clientWidth/2,Number(handle.getAttribute('cy'))-(1-point.y)*canvas.clientHeight/2);} }throw Error('Native guide missing');});
  assert.ok(guideError<2,'Paused ribbon handles match the fitted camera and current native pose; error '+guideError);
  await page.screenshot({path:path.join(out,'new-ribbon.png')});await page.getByRole('button',{name:'Preview swing',exact:true}).click();assert.deepEqual(await lab(),newRibbon,'Preview swing never becomes authored weapon motion');assert.deepEqual((await read()).model,before.model);
  assert.deepEqual(await fs.readFile(fixture),bytes);assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,out,polygons:3,bone:'Sword',length:expected.length,checks:'Checkboxes then Create, two visible animations and one hidden, native moving ribbon, edge pointer edit, one undo, unchanged weapon and source'}));
 }catch(error){if(app){const page=await app.firstWindow();console.error((await page.locator('body').innerText()).slice(-1900));await page.screenshot({path:path.join(out,'failure.png')});}throw error;}
 finally{if(app)await closeApp(app);}
})().catch(error=>{console.error(error);process.exit(1);});
