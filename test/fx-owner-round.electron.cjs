const {addEmitter}=require('./helpers/fx-input.cjs');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launchApp,closeApp,root}=require('./helpers/app.cjs');const {testModel}=require('./helpers/fixtures.cjs');
(async()=>{
 const out=path.join(root,'out/owner-round');fs.mkdirSync(out,{recursive:true});
 const {app,page,errors}=await launchApp({fixture:testModel('WH_WOC_WarriorSlaaneshDual01.mdx'),out,bounds:{x:0,y:0,width:1450,height:960}});
 const fx=page.getByRole('dialog',{name:'Surface Effects',exact:true}),button=n=>fx.getByRole('button',{name:n,exact:true});
 const ready=()=>page.waitForFunction(()=>{const e=document.querySelector('.sfx-stage .game-preview-root');if(!e)return false;const p=mdlxlProbe(e);return p.runtime?.captureApi.isReady&&p.runtime.particleSourceModel===p.props.model&&!document.querySelector('.sfx-apply')?.disabled;});
 const model=()=>page.evaluate(()=>JSON.parse(JSON.stringify(mdlxlProbe('.sfx-stage .game-preview-root').props.model)));
 const choose=async name=>{await fx.getByLabel('Find a surface effect').fill(name);await fx.getByRole('button',{name:new RegExp('^'+name+' (global animation|impact)$')}).click();await ready();};
 const edit=async(label,value)=>{await fx.getByLabel(label,{exact:true}).fill(String(value));await fx.getByLabel(label,{exact:true}).press('Enter');await ready();};
 try{
  await page.getByRole('button',{name:'Surface Effects',exact:true}).click();await ready();await fx.getByLabel('Geoset',{exact:true}).selectOption('28');await choose('Fire');await addEmitter(page,fx,'Flames (recommended)',ready);
  await fx.locator('.sfx-cards .folder svg').first().waitFor({state:'visible',timeout:3000});
  // Owner, 1 December 2026: the look names show no icon; the folder rows keep their glyph.
  assert.equal(await fx.locator('.sfx-card :is(img,svg,canvas)').count(),0,'look names show no icon');
  for(const [i,name] of ['Born','Halfway','End'].entries()){
   assert.equal(await fx.getByLabel(name+' color',{exact:true}).count(),1,'FX exposes EMTR '+name+' color');
   const colour=['#ff0000','#00ff00','#0000ff'][i];
   await fx.getByLabel(name+' color',{exact:true}).click();await page.keyboard.press('Escape');await fx.getByLabel(name+' color',{exact:true}).fill(colour);await fx.getByLabel('Loop length',{exact:true}).click();await ready();
   await edit(name+' size',i+2);await edit(name+' see-through',i*25);
  }
  // Since 7e9660b2 (PR #645) a size typed for the layer scales every site's native size by the same ratio, so a site
  // can land a float32 step off the typed value (4 -> 3.9999998); the check allows that rounding, nothing more.
  // Fire starts with its own Blade flames (owner, 11 Nov), so the added copy is the last emitter layer.
  const m=await model(),added=m.Geosets[28]._FxStack.layers.filter(l=>l.type==='Particles').at(-1).id,flames=m.ParticleEmitters2.filter(n=>n._FxTag?.includes('/'+added+'/'));
  assert.ok(flames.length);for(const p of flames){assert.deepEqual(p.SegmentColor.map(c=>Object.values(c)),[[1,0,0],[0,1,0],[0,0,1]]);assert.ok(Object.values(p.ParticleScaling).every((v,i)=>Math.abs(v-[2,3,4][i])<1e-5),'Born/Halfway/End size '+JSON.stringify(Object.values(p.ParticleScaling)));assert.deepEqual(Object.values(p.Alpha),[255,191,128]);}
  await button('Pause').click();const stage=fx.locator('.sfx-stage'),before=await stage.screenshot();await fx.getByLabel('Highlight geoset',{exact:true}).check();
  await page.waitForFunction(()=>mdlxlProbe('.sfx-stage .game-preview-root').props.hoveredGeoset===28);const lit=await stage.screenshot();assert.notDeepEqual(lit,before,'Highlight changes rendered preview');await fx.getByLabel('Highlight geoset',{exact:true}).uncheck();
  const box=await stage.boundingBox(),camera=()=>page.evaluate(()=>mdlxlProbe('.sfx-stage .game-preview-root').runtime.controls.object.position.toArray()),old=await camera();
  await page.mouse.move(box.x+box.width*.75,box.y+box.height*.4);await page.mouse.down();await page.mouse.move(box.x+box.width*.75+45,box.y+box.height*.4+15,{steps:8});await page.mouse.up();assert.notDeepEqual(await camera(),old,'ordinary mouse orbit works');
  let picked=false;for(const [x,y] of [[.5,.45],[.5,.3],[.4,.45],[.4,.6],[.6,.4],[.5,.6]]){await page.mouse.dblclick(box.x+box.width*x,box.y+box.height*y);await ready();if(await fx.getByLabel('Geoset',{exact:true}).inputValue()!=='28'){picked=true;break;}}assert.ok(picked,'double-click selects the visible surface without Ctrl');
  await fx.getByLabel('Geoset',{exact:true}).selectOption('28');await fx.getByLabel('Find a surface effect').fill('Iron strike');assert.equal(await fx.locator('.sfx-card').count(),0);
  // PR #645 (ff2cedb1): Recall seal is a Wards variation and its Ground seal was dropped (no look offers one now).
  await choose('Wards');await fx.getByLabel('Variation',{exact:true}).selectOption('recall');await ready();assert.equal((await model()).EventObjects.filter(p=>p._FxTag).length,0);assert.equal(await fx.getByLabel('Enable Ground seal',{exact:true}).count(),0);
  // The Glow card is now Glow shell > Glowing texture (PR #645).
  await choose('Glow shell');await fx.getByLabel('Variation',{exact:true}).selectOption('texture');await ready();const strength=fx.getByRole('slider',{name:'Intensity',exact:true}),bounds=await strength.boundingBox(),prior=(await model()).Geosets[28]._FxStack.layers[0].strength;
  await page.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height/2);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width-3,bounds.y+bounds.height/2,{steps:8});assert.equal((await model()).Geosets[28]._FxStack.layers[0].strength,prior,'drag does not rebuild until release');await page.mouse.up();await ready();assert.ok((await model()).Geosets[28]._FxStack.layers[0].strength>3.5);
  await page.screenshot({path:path.join(out,'controls.png')});assert.deepEqual(errors,[]);console.log('PASS 3 colors + 3 sizes + 3 transparency fields, highlight, double-click, mouse orbit, retired impact search, optional ground and release-only strength.');
 }catch(e){await page.screenshot({path:path.join(out,'failure.png')});console.error((await page.locator('body').innerText()).slice(-1400));throw e;}finally{await closeApp(app);}
})().catch(e=>{console.error(e);process.exitCode=1;});
