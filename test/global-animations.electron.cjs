const {addEmitter,clickEmitterDot}=require('./helpers/fx-input.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launchApp,closeApp,stubDialogs,root}=require('./helpers/app.cjs');
const {testModel}=require('./helpers/fixtures.cjs');
(async()=>{
 const fixture=testModel('optimizexl-diagnostics/WH_WOC_WarriorKhorneGW02.mdx'),out=path.join(root,'out','global-animation-workflow');
 const {app,page,errors}=await launchApp({fixture,out,bounds:{x:0,y:0,width:1450,height:960}});
 const fx=page.getByRole('dialog',{name:'Surface Effects',exact:true}),button=n=>fx.getByRole('button',{name:n,exact:true});
 const ready=()=>page.waitForFunction(()=>{const el=document.querySelector('.sfx-stage .game-preview-root');return el&&mdlxlProbe(el).runtime?.captureApi.isReady&&mdlxlProbe(el).runtime.particleSourceModel===mdlxlProbe(el).props.model&&!document.querySelector('.sfx-apply')?.disabled;},null,{timeout:45000});
 const open=async()=>{await page.getByRole('button',{name:'Surface Effects',exact:true}).click();await ready();};
 const stack=()=>page.evaluate(()=>mdlxlProbe('.sfx-stage .game-preview-root').props.model.Geosets[18]._FxStack);
 const drag=async(label,dx,dy)=>{
  const knob=fx.getByRole('slider',{name:label,exact:true}).locator('circle:not(.pe-grab)');await knob.waitFor();
  const b=await knob.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up();await ready();
 };
 try{
  await stubDialogs(app,{message:1});await open();
  await fx.getByLabel('Geoset',{exact:true}).selectOption('18');await button('Fire global animation').click();await ready();
  // Fire starts with its Blade flames (owner, 11 Nov), so only the embers are added.
  await addEmitter(page,fx,'Rising embers',ready);await fx.getByRole('group',{name:'Layers'}).getByRole('button',{name:/^Flames/}).click();
  // Hot core, Blade flames, Flame cards (offered, off since 11 Nov) and the added embers.
  const previous=await stack();assert.equal(previous.layers.length,4);
  const stage=fx.locator('.sfx-stage'),box=await stage.boundingBox();
  const cam=()=>page.evaluate(()=>mdlxlProbe('.sfx-stage .game-preview-root').runtime.controls.object.position.toArray());
  const oldCamera=await cam(),x=box.x+box.width*.72,y=box.y+box.height*.4;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+72,y+16,{steps:8});await page.mouse.up();assert.notDeepEqual(await cam(),oldCamera);
  await button('Fit selection').click();await button('Position & size').click();await button('Pause').click();await ready();
  // PR #645 (owner, 14 Nov): a layer with several emitters shows one dot per emitter instead of a handle cluster;
  // clicking a dot gives that one emitter EMTR's Move handle.
  assert.equal(await fx.getByRole('slider',{name:'Move emitter',exact:true}).count(),0,'no handle before an emitter is chosen');
  await fx.locator('.fx-emitter-markers [role=button]').first().waitFor();assert.ok(await clickEmitterDot(page,fx),'an emitter dot is inside the preview');await ready();
  await drag('Move emitter',-22,14);
  const changed=(await stack()).layers[1];assert.ok(Object.values(changed.individuals||{}).some(r=>r.position),'the dragged emitter keeps its own place');assert.deepEqual({...changed,individuals:undefined},{...previous.layers[1],individuals:undefined},'the rest of the layer is unchanged');
  await page.keyboard.press('Escape');await ready();
  await fx.getByLabel('RGB tint').fill('#ff7645');await fx.getByLabel('Loop length').fill('2380');await fx.getByLabel('Loop length').press('Enter');await ready();
  for(const anim of ['Stand','Walk','Attack','Death']){
   const seq=await fx.getByLabel('Preview animation').locator('option').evaluateAll((a,n)=>a.find(v=>v.textContent.startsWith(n)).value,anim);
   await fx.getByLabel('Preview animation').selectOption(seq);await ready();
   assert.ok(await page.evaluate(()=>mdlxlProbe('.sfx-stage .game-preview-root').props.model.ParticleEmitters2.filter(n=>n._FxTag).every(n=>n.Visibility.GlobalSeqId>=0)));
  }
  await button('Apply effect').click();await fx.waitFor({state:'hidden'});
  const count=()=>page.evaluate(()=>{const m=mdlxlProbe().session.doc.model;return [m.Bones.length,m.ParticleEmitters2.length,m.Geosets.length];});
  const a=await count();
  const surface=await page.evaluate(()=>mdlxlProbe().session.doc.model.Geosets.findIndex(g=>g._FxTag?.endsWith('/shape')));
  const selection=page.getByRole('checkbox',{name:'Select geoset '+surface,exact:true});
  if(await selection.isChecked())await selection.uncheck();
  await selection.check();await open();assert.equal(await fx.getByLabel('Geoset',{exact:true}).inputValue(),'18');
  assert.equal((await stack()).loop,2380);
  await fx.getByLabel('Loop length').fill('2200');await fx.getByLabel('Loop length').press('Enter');await ready();await button('Apply effect').click();await fx.waitFor({state:'hidden'});assert.deepEqual(await count(),a);
  await page.keyboard.press('Control+z');await page.waitForFunction(()=>mdlxlProbe().session.doc.model.Geosets[18]._FxStack?.loop===2380);
  const dest=path.join(out,'reopened.mdx');await stubDialogs(app,{save:dest});await page.keyboard.press('F12');await page.getByRole('button',{name:'Save MDX…',exact:true}).click();await page.getByRole('dialog',{name:'Save model'}).getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[role=dialog][aria-label="Save as"]'));await page.waitForFunction(()=>!mdlxlProbe().session.doc.dirty);
  const {openDocument}=await import('../src/editor-document.js');assert.equal(openDocument(fs.readFileSync(dest),dest).model.Geosets[18]._FxStack.loop,2380);
  for(const [name,key] of [['Fly swarm','size']]){
   await open();await fx.getByLabel('Geoset',{exact:true}).selectOption('18');await fx.getByLabel('Find a surface effect').fill(name);await button(name+' global animation').click();await ready();await addEmitter(page,fx,'Orbiting flies (recommended)',ready);
   // A swarm is wider than its part: zoom the preview out so the round size handle is inside the stage.
   await button('Fit selection').click();await fx.locator('.sfx-stage').hover();for(let i=0;i<3;i++){await page.mouse.wheel(0,240);await page.waitForTimeout(150);}
   await button('Position & size').click();
   if(await button('Pause').count())await button('Pause').click();
   const before=(await stack()).layers.at(-1);await drag('Resize particle',18,-8);
   assert.notEqual((await stack()).layers.at(-1)[key],before[key],name+' radius');
   await drag('Move emitter',14,3);assert.notDeepEqual((await stack()).layers.at(-1).offset,before.offset,name+' position');
   if(name==='Fly swarm'){
    // Flies are quads on billboarded bones (native Flies.mdx technique); Amount adds sets of five.
    /* Typed like a user (fill set no value since the unified sliders of 7e9660b2, PR #645). */const amount=fx.getByLabel('Amount value',{exact:true});await amount.click();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.type('15');await page.keyboard.press('Enter');await ready();assert.equal((await stack()).layers.at(-1).amount,15);
    // The look starts with its own five-fly swarm; the added layer has fifteen of its own.
    assert.equal(await page.evaluate(()=>{const m=mdlxlProbe(document.querySelector('.sfx-stage .game-preview-root')).props.model,s=m.Geosets.find(g=>g._FxStack?.layers.some(l=>l.swarm))._FxStack,l=s.layers.at(-1),prefix=s.owner+'/'+l.id+'/fly';return m.Bones.filter(b=>b._FxTag?.startsWith(prefix)&&b.Flags===264).length;}),15,'fifteen billboarded fly bones for the added swarm');
   }
   await button('Cancel').click();await fx.waitFor({state:'hidden'});
  }
  await open();await fx.getByLabel('Geoset',{exact:true}).selectOption('18');await ready();await fx.getByRole('group',{name:'Layers'}).getByRole('button',{name:/Flames/}).click();await button('Open in EMTR').click();
  await page.getByRole('dialog',{name:'Particle Editor',exact:true}).waitFor();assert.deepEqual(errors,[]);
  console.log('Both blade ends, colour, clock, four clips, actual orbit, Apply, Undo, re-edit, MDX and EMTR passed.');
 }catch(error){console.error((await page.locator('body').innerText()).slice(-1100));await page.screenshot({path:path.join(out,'failure.jpg')});throw error;}
 finally{await closeApp(app);}
})().catch(e=>{console.error(e);process.exitCode=1;});
