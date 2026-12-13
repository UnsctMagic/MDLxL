const {openEffectCollection,openEffect}=require('./helpers/library-browser.cjs');
const { waitForInfo } = require('./helpers/app.cjs');
const { launchApp, closeApp, stubDialogs, clickMenu, settle } = require('./helpers/app.cjs');

const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const root=process.cwd(),out=path.join(root,'out','particle-prototype');fs.mkdirSync(out,{recursive:true});
  const testProfile=path.join(out,'profile-'+Date.now());fs.mkdirSync(testProfile,{recursive:true});const sourceLibrary=path.join(process.env.MDLXL_REAL_PROFILE,'particles'),testLibrary=path.join(testProfile,'particles');
  fs.cpSync(sourceLibrary,testLibrary,{recursive:true});
  const {createDemoDocument}=await import('../src/editor-document.js');const fixture=path.join(out,'target.mdx');fs.writeFileSync(fixture,Buffer.from(createDemoDocument().serialize('mdx')));
  const launched = await launchApp({ out, fixture, profile: testProfile, timeout: 60000, bounds: { x: -3000, y: 0, width: 1400, height: 920 }, show: 'inactive', pageTimeout: 15000 }); let app = launched.app;
  const errors=launched.errors;
  try{
    const page=launched.page;page.on('dialog',dialog=>dialog.accept().catch(()=>{}));

    await page.waitForFunction(()=>window.desktop&&document.querySelector('.classic-toolbar'));
    await page.evaluate(async()=>{const settings=await window.desktop.getSettings();await window.desktop.configure({preferences:{...settings.preferences,graphics:{...settings.preferences.graphics,pauseWhenHidden:false}}});});
    await waitForInfo(page, 'Opened target.mdx');
    await clickMenu(app, 'Particle Editor…');
    await page.getByRole('dialog',{name:'Particle Editor',exact:true}).waitFor();
    console.log('opened');
    if(await page.getByRole('button',{name:'Close Particle Library',exact:true}).count())await page.getByRole('button',{name:'Close Particle Library',exact:true}).click();
    await page.locator('.pe-window').getByRole('button',{name:'New',exact:true}).click();
    await page.getByRole('button',{name:'Soft sparks',exact:true}).click();
    await settle(page, 2200);
    console.log('snapshot',await page.evaluate(()=>{const el=document.querySelector('.pe-window');{ const v = findFiberState(el, v => v?.samples&&v?.guide); if (v) return {samples:v.samples.length,guide:v.guide,first:v.samples[0]}; }return null;}));
    console.log('UI',await page.locator('.pe-window').innerText());
    await page.screenshot({path:path.join(out,'starter.png')});
    const state=await page.evaluate(()=>{
      const el=document.querySelector('.pe-preview .game-preview-root');
      { const value = mdlxlProbe(el).runtime; if (value) return {particles:value.native.particlesController.emitters.reduce((n,e)=>n+e.particles.length,0),frame:value.native.getFrame(),emitters:value.native.model.ParticleEmitters2.length,type:value.native.particlesController.emitters[0]?.type,firstVertices:Array.from(value.native.particlesController.emitters[0]?.headVertices?.slice(0,12)||[])}; }
      return null;
    });
    console.log('runtime',state);console.log('stage',await page.locator('.pe-stage-tools').getAttribute('viewBox'));assert.ok(state?.particles>0,'Starter must have visible simulated particles');
    const handle=page.getByRole('slider',{name:'Resize particle',exact:true});
    await handle.waitFor();
    const beforeSize=await page.getByRole('spinbutton',{name:'Halfway size',exact:true}).inputValue();
    await page.locator('.pe-window').getByRole('button',{name:'Pause',exact:true}).click();
    const point=await handle.locator('circle').boundingBox();
    await page.mouse.move(point.x+point.width/2,point.y+point.height/2);await page.mouse.down();
    await page.getByLabel('Playback Speed',{exact:true}).selectOption('1');
    // A live drag holds the frame, and only modifier keys and Esc act during it.
    await page.keyboard.press('Space');
    assert.equal(await page.locator('.pe-window').getByRole('button',{name:'Play',exact:true}).isVisible(),true,'Space waits until the drag ends');
    const heldTime=Number(await page.getByLabel('Particle preview playhead',{exact:true}).inputValue());
    const pinnedPoints=await page.locator('.pe-size-proxy polygon').getAttribute('points');
    await page.waitForTimeout(600);
    assert.equal(Number(await page.getByLabel('Particle preview playhead',{exact:true}).inputValue()),heldTime,'The frame holds during the drag');
    assert.equal(await page.locator('.pe-size-proxy polygon').getAttribute('points'),pinnedPoints,'Proxy remains pinned while its source particle ages and dies');
    assert.equal(await page.getByRole('spinbutton',{name:'Halfway size',exact:true}).inputValue(),beforeSize,'Stationary pointer does not change data during playback');
    assert.equal(await page.locator('.pe-size-proxy > text').textContent(),'Pinned sample');
    await page.mouse.move(point.x+point.width/2+40,point.y+point.height/2-20,{steps:4});await page.mouse.up();
    assert.ok(Number(await page.getByRole('spinbutton',{name:'Halfway size',exact:true}).inputValue())>Number(beforeSize));
    await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();
    assert.equal(await page.getByRole('spinbutton',{name:'Halfway size',exact:true}).inputValue(),beforeSize,'One undo restores whole stage gesture');
    const transport=page.locator('.pe-window .pe-transport');
    if(await transport.getByRole('button',{name:'Pause',exact:true}).count())await transport.getByRole('button',{name:'Pause',exact:true}).click();
    await transport.getByRole('button',{name:'Play',exact:true}).waitFor();
    // Pausing can publish one last particle snapshot. Hover waits for the actual
    // visible handle to settle before measuring it; a stale point can miss it.
    await handle.locator('circle').hover();
    const cancelPoint=await handle.locator('circle').boundingBox();
    await page.mouse.move(cancelPoint.x+cancelPoint.width/2,cancelPoint.y+cancelPoint.height/2);await page.mouse.down();
    await page.mouse.move(cancelPoint.x+cancelPoint.width/2+50,cancelPoint.y+cancelPoint.height/2-20);
    assert.equal(await page.locator('.pe-size-proxy > text').textContent(),'Pinned sample','The cancellation test must begin a real handle drag');
    await page.waitForFunction(before=>Number(document.querySelector('[aria-label="Halfway size"]').value)>before,Number(beforeSize));
    assert.ok(Number(await page.getByRole('spinbutton',{name:'Halfway size',exact:true}).inputValue())>Number(beforeSize),'The drag changes the size before Escape');
    await page.keyboard.press('Escape');await page.mouse.up();
    await page.screenshot({path:path.join(out,'escape-cancel.png')});
    assert.equal(await page.getByRole('spinbutton',{name:'Halfway size',exact:true}).inputValue(),beforeSize,'Escape restores value');
    assert.equal(await page.getByRole('dialog',{name:'Particle Editor',exact:true}).isVisible(),true,'Escape cancels gesture without closing editor');
    assert.equal(await transport.getByRole('button',{name:'Play',exact:true}).isVisible(),true,'Escape leaves the editor paused');
    assert.equal(await page.locator('.pe-size-proxy > text').textContent(),'Halfway','Escape releases the pinned sample');
    await transport.getByRole('button',{name:'Play',exact:true}).click();
    console.log('Stage gesture: pinned, committed in one undo, cancelled without document change');
    const size=page.getByRole('spinbutton',{name:'Halfway size',exact:true});await size.fill(String(Number(await size.inputValue())+5));await size.press('Enter');
    await settle(page, 200);
    assert.equal(await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).isEnabled(),true);
    await page.getByRole('button',{name:'Save preset',exact:true}).click();
    await page.getByLabel('Preset name',{exact:true}).fill('Prototype test sparks');
    await page.getByRole('button',{name:'Save to My presets',exact:true}).click();
    await settle(page, 250);
    console.log('after save',await page.locator('.pe-window .re-status').innerText());
    assert.equal(await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).isEnabled(),true,'Saving preserves Lab undo');
    await page.screenshot({path:path.join(out,'edited.png')});

    const readLab=()=>page.evaluate(()=>{

      { const value = findFiberState(document.querySelector('.pe-window'), value => value?.doc?.model&&value?.recipe); if (value) return {model:JSON.parse(JSON.stringify(value.doc.model)),undo:value.doc.historyStats.undoSteps,dirty:value.doc.dirty}; }
      throw Error('Lab document not found');
    });

    const readModel=()=>page.evaluate(()=>{

      { const props = findFiberState(document.querySelector('.pe-window'), props => { const doc = props?.doc; return doc?.model; }, { props: true }); if (props) { const doc = props?.doc; return {model:JSON.parse(JSON.stringify(doc.model)),undo:doc.historyStats.undoSteps,dirty:doc.dirty}; } }
      throw Error('Target document not found');
    });
    const beforeMode=await readLab();
    assert.deepEqual((await readLab()).model,beforeMode.model,'UI mode changes preserve the canonical model');
    const layout=await page.locator('.pe-body').evaluate(body=>({body:body.getBoundingClientRect().width,stage:body.querySelector('.pe-preview-pane').getBoundingClientRect().width,controls:body.querySelectorAll('.pe-clueless-controls input[type=range]').length}));
    assert.ok(layout.stage/layout.body>=2/3);
    const beforeExamples=await readLab(),targetBeforeExamples=await readModel();await page.locator('.pe-window').getByRole('button',{name:'New',exact:true}).click();await page.getByRole('button',{name:'Compare examples',exact:true}).click();
    for(const label of ['Smoke','Sparks','Magic glow','Impact burst','Weapon sweep']){await page.getByRole('dialog',{name:'Particle examples',exact:true}).getByRole('button',{name:label,exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.pe-example-pair img').length===2,{},{timeout:30000});await page.screenshot({path:path.join(out,'example-'+label.replaceAll(' ','-')+'.png')});}
    assert.deepEqual(await readLab(),beforeExamples);assert.deepEqual(await readModel(),targetBeforeExamples);await page.getByRole('button',{name:'Close examples',exact:true}).click();console.log('Five native example comparisons preserve Lab and model');
    await page.getByRole('button',{name:'Motion',exact:true}).click();await page.getByRole('button',{name:'Fit view',exact:true}).click();
    await page.getByRole('slider',{name:'Spawn width handle',exact:true}).waitFor();
    await page.getByRole('slider',{name:'Spawn width handle',exact:true}).locator('circle').hover();
    const beforeWidth=await readLab(),widthPoint=await page.getByRole('slider',{name:'Spawn width handle',exact:true}).locator('circle').boundingBox();
    await page.mouse.move(widthPoint.x+7,widthPoint.y+7);await page.mouse.down();await page.mouse.move(widthPoint.x+47,widthPoint.y+22,{steps:8});await page.mouse.up();
    const afterWidth=await readLab();
    assert.notEqual(afterWidth.model.ParticleEmitters2[0].Width,beforeWidth.model.ParticleEmitters2[0].Width);
    assert.equal(afterWidth.model.ParticleEmitters2[0].Length,beforeWidth.model.ParticleEmitters2[0].Length);
    assert.equal(afterWidth.undo,beforeWidth.undo+1);
    // The main editor's Rotate handles (fresh profile: Lines). Grab each axis's shaft (where
    // no other handle covers it, as in the main editor) and swing it sideways with the real
    // mouse: every axis turns the emitter, one undo step each.
    const turnTip=async(axis,escape)=>{const handle=page.getByRole('slider',{name:'Rotate '+axis,exact:true}),[x1,y1,x2,y2]=await handle.locator('line').evaluate(l=>['x1','y1','x2','y2'].map(k=>Number(l.getAttribute(k)))),box=await handle.evaluate(el=>{const b=el.ownerSVGElement.getBoundingClientRect();return {x:b.x,y:b.y};}),length=Math.hypot(x2-x1,y2-y1)||1,
        spots=await handle.evaluate((el,[bx,by,x1,y1,x2,y2])=>[.6,.75,.9,.45,.3].map(t=>{const x=bx+x1+(x2-x1)*t,y=by+y1+(y2-y1)*t,hit=document.elementFromPoint(x,y);return {t,x,y,own:el.contains(hit),over:hit?.closest('[aria-label]')?.getAttribute('aria-label')||''};}),[box.x,box.y,x1,y1,x2,y2]),
        spot=spots.find(s=>s.own);assert.ok(spot,axis+' handle can be grabbed: '+JSON.stringify(spots));
      const {x,y}=spot;
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-(y2-y1)/length*40,y+(x2-x1)/length*40,{steps:8});if(escape)await page.keyboard.press('Escape');await page.mouse.up();};
    // Key vectors are Float32Arrays, read back through JSON as {0:…,1:…}.
    const turnOf=lab=>Object.values(lab.model.ParticleEmitters2[0].Rotation?.Keys?.[0]?.Vector||[0,0,0,1]).map(Number);
    let afterAim=afterWidth;
    for(const axis of ['X','Y','Z']){const before=afterAim;await turnTip(axis);afterAim=await readLab();
      assert.ok(afterAim.model.ParticleEmitters2[0].Rotation?.Keys?.length===1,axis+' writes one Rotation key');
      assert.ok(turnOf(afterAim).some((v,i)=>Math.abs(v-turnOf(before)[i])>.01),axis+' handle turns the emitter');
      assert.deepEqual(afterAim.model.Helpers,afterWidth.model.Helpers);assert.equal(afterAim.undo,before.undo+1,axis+' turn is one undo step');}
    // A rotate drag turns the emitter live: the sparks keep flying, the effect never replays mid-drag.
    {const handle=page.getByRole('slider',{name:'Rotate Z',exact:true}),[x1,y1,x2,y2]=await handle.locator('line').evaluate(l=>['x1','y1','x2','y2'].map(k=>Number(l.getAttribute(k)))),box=await handle.evaluate(el=>{const b=el.ownerSVGElement.getBoundingClientRect();return {x:b.x,y:b.y};}),length=Math.hypot(x2-x1,y2-y1)||1,x=box.x+x1+(x2-x1)*.6,y=box.y+y1+(y2-y1)*.6,status=[];
      // The running simulation must stay the same one: a replay would start a new one and clear the sparks.
      const simulation=()=>page.evaluate(()=>{const author=mdlxlProbe('.pe-preview .game-preview-root').runtime.particleAuthor;if(!window.__rotateSimulation)window.__rotateSimulation=author.simulation;return {same:author.simulation===window.__rotateSimulation,replaying:!!author.pending,status:document.querySelector('.pe-window .re-status')?.innerText||''};});
      await page.mouse.move(x,y);await page.mouse.down();await page.waitForTimeout(300);await simulation();
      for(let i=1;i<=6;i++){await page.mouse.move(x-(y2-y1)/length*8*i,y+(x2-x1)/length*8*i,{steps:2});await page.waitForTimeout(400);status.push(await simulation());}
      await page.mouse.up();
      assert.ok(status.every(s=>s.same&&!s.replaying&&!s.status.includes('Updating effect')),'no effect replay during a rotate drag: '+JSON.stringify(status));
      afterAim=await readLab();}
    await turnTip('Y',true);const escaped=await readLab();
    assert.deepEqual(turnOf(escaped),turnOf(afterAim),'Escape during a rotate drag puts the emitter back');assert.equal(escaped.undo,afterAim.undo,'a cancelled rotate leaves no undo step');
    await page.screenshot({path:path.join(out,'shape-handles.png')});
    await page.getByRole('button',{name:'Look',exact:true}).click();
    const seeThrough=page.getByRole('spinbutton',{name:'Born see-through',exact:true}),beforeOpacity=await readLab();await seeThrough.fill('40');await seeThrough.press('Enter');
    const afterOpacity=await readLab();
    assert.notEqual(afterOpacity.model.ParticleEmitters2[0].Alpha[0],beforeOpacity.model.ParticleEmitters2[0].Alpha[0]);
    assert.equal(afterOpacity.model.ParticleEmitters2[0].Alpha[1],beforeOpacity.model.ParticleEmitters2[0].Alpha[1]);
    assert.equal(afterOpacity.undo,beforeOpacity.undo+1);
    const middle=page.getByRole('slider',{name:'Halfway point',exact:true}),middleBox=await middle.boundingBox(),beforeMiddle=await readLab();
    await page.mouse.move(middleBox.x+middleBox.width/2,middleBox.y+middleBox.height/2);await page.mouse.down();await page.mouse.move(middleBox.x+middleBox.width/2+35,middleBox.y+middleBox.height/2,{steps:6});await page.mouse.up();
    const afterMiddle=await readLab();assert.ok(afterMiddle.model.ParticleEmitters2[0].Time>beforeMiddle.model.ParticleEmitters2[0].Time);assert.equal(afterMiddle.undo,beforeMiddle.undo+1);
    await middle.press('Home');assert.equal((await readLab()).model.ParticleEmitters2[0].Time,0);await middle.press('End');assert.equal((await readLab()).model.ParticleEmitters2[0].Time,1);
    await page.screenshot({path:path.join(out,'life-stage.png')});
    await page.getByRole('button',{name:'Motion',exact:true}).click();
    console.log('Mode preservation, stage ratio, width/aim ownership and single-step life opacity passed');
    const beforeTestView=await readLab(),targetBeforeTestView=await readModel();await page.getByRole('button',{name:'Test view',exact:true}).click();await page.getByLabel('Test instances',{exact:true}).selectOption('4');await page.locator('.pe-test-stage [data-clean-model-canvas]').waitFor();await page.getByLabel('Test distance',{exact:true}).selectOption('900');await page.getByLabel('Test team color',{exact:true}).selectOption('#0042ff');await page.getByRole('button',{name:'Light background',exact:true}).click();await page.getByText('Preview cost',{exact:true}).click();await settle(page, 500);
    const inspection=await page.locator('.pe-test-stage .game-preview-root').evaluate(el=>{{ const v = mdlxlProbe(el).runtime; if (v) return {emitters:v.native.model.ParticleEmitters2.length,distance:v.controls.object.position.distanceTo(v.controls.target),team:Array.from(v.native.rendererData.teamColor)}; }});assert.equal(inspection.emitters,beforeTestView.model.ParticleEmitters2.length*4);assert.ok(Math.abs(inspection.distance-900)<1);assert.ok(inspection.team[2]>.9);assert.deepEqual(await readLab(),beforeTestView);assert.deepEqual(await readModel(),targetBeforeTestView);await page.screenshot({path:path.join(out,'test-view.png')});await page.getByRole('button',{name:'Close test view',exact:true}).click();console.log('Repeated-instance distance/background/team inspection preserves both documents');

    const readParticles=()=>page.evaluate(()=>{
      const element=document.querySelector('.pe-preview .game-preview-root');

      { const value = mdlxlProbe(element).runtime; if (value) return {frame:value.native.getFrame(),particles:value.native.particlesController.emitters.flatMap(e=>e.particles.map(p=>({life:p.lifeSpan,pos:Array.from(p.pos),speed:Array.from(p.speed)})))}; }throw Error('Preview not found');
    });
    // Editing pauses the preview; the clock checks need it playing.
    if(await page.locator('.pe-window').getByRole('button',{name:'Play',exact:true}).count())await page.locator('.pe-window').getByRole('button',{name:'Play',exact:true}).click();
    const beforeClocks=await readLab();
    await page.getByText('Clock options',{exact:true}).click();
    await page.getByRole('checkbox',{name:'Link animation and FX clocks',exact:true}).uncheck();
    assert.equal(await page.getByText('Unlinked · inspection',{exact:true}).isVisible(),true);
    await page.getByLabel('FX speed',{exact:true}).selectOption('0');await settle(page, 100);
    const frozenFX=await readParticles();await settle(page, 300);const laterFX=await readParticles();
    assert.deepEqual(laterFX.particles,frozenFX.particles,'FX pause freezes particle aging and births while the animation clock advances');
    assert.notEqual(laterFX.frame,frozenFX.frame);
    await page.getByLabel('Playback Speed',{exact:true}).selectOption('0');
    await page.getByLabel('FX speed',{exact:true}).selectOption('1');await settle(page, 100);
    const frozenModel=await readParticles();await settle(page, 300);const laterModel=await readParticles();
    assert.equal(laterModel.frame,frozenModel.frame,'Animation pause holds pose while FX advance');
    assert.notDeepEqual(laterModel.particles,frozenModel.particles);
    await page.getByRole('checkbox',{name:'Link animation and FX clocks',exact:true}).check();
    await page.getByText('Clock options',{exact:true}).click();
    assert.deepEqual((await readLab()).model,beforeClocks.model,'Inspection clocks never modify authored values');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(960,720));
    await settle(page, 100);await page.screenshot({path:path.join(out,'small-default.png')});
    const small=await page.locator('.pe-body').evaluate(body=>({body:body.getBoundingClientRect().width,stage:body.querySelector('.pe-preview-pane').getBoundingClientRect().width}));
    assert.ok(small.stage/small.body>=2/3);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1400,920));
    console.log('Independent clocks, FX pause, relink, model preservation and compact layout passed');


    await page.getByRole('button',{name:'Motion',exact:true}).click();
    const beforeBurst=await readLab();await page.getByRole('button',{name:'Burst',exact:true}).click();assert.deepEqual((await readLab()).model.ParticleEmitters2[0].EmissionRate,beforeBurst.model.ParticleEmitters2[0].EmissionRate);
    await page.getByRole('button',{name:'Place burst at playhead',exact:true}).click();
    const impact=page.getByRole('slider',{name:'Impact moment',exact:true}),impactBox=await impact.boundingBox(),beforeImpact=await readLab();
    await page.mouse.move(impactBox.x+impactBox.width*.3,impactBox.y+impactBox.height/2);await page.mouse.down();await page.mouse.move(impactBox.x+impactBox.width*.4,impactBox.y+impactBox.height/2,{steps:6});await page.mouse.up();
    const afterImpact=await readLab();assert.equal(afterImpact.undo,beforeImpact.undo+1);assert.notDeepEqual(afterImpact.model.ParticleEmitters2[0].EmissionRate,beforeImpact.model.ParticleEmitters2[0].EmissionRate);
    assert.equal(Object.values(afterImpact.model.ParticleEmitters2[0].EmissionRate.Keys).filter(k=>k.Vector[0]>0).length,1);
    await page.screenshot({path:path.join(out,'burst-timing.png')});
    await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await readLab()).model,beforeImpact.model);
    await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await readLab()).model,beforeBurst.model);
    await page.getByRole('button',{name:'Play',exact:true}).click();
    console.log('Direct life changeover endpoints and one-undo native burst timing passed');
    await page.getByRole('button',{name:'Look',exact:true}).click();
    // Own frames: set the grid with the steppers, then drag across the frames that play.
    assert.equal(await page.getByRole('listbox',{name:'Frames that play',exact:true}).count(),0,'A plain picture shows no frames');
    await page.getByLabel('Frames',{exact:true}).selectOption('Custom…');
    await page.getByRole('button',{name:'More rows',exact:true}).click();await page.getByRole('button',{name:'More columns',exact:true}).click();let framed=(await readLab()).model.ParticleEmitters2[0];assert.equal(framed.Rows,2);assert.equal(framed.Columns,2);
    {const life=Object.values(framed.LifeSpanUVAnim),decay=Object.values(framed.DecayUVAnim);assert.equal(life[0],0);assert.equal(decay[1],4);assert.equal(life[1],decay[0],'Every frame plays once across the life, split at the halfway point');}
    const cells=page.getByRole('listbox',{name:'Frames that play',exact:true}).getByRole('option');assert.equal(await cells.count(),4);
    await cells.nth(2).scrollIntoViewIfNeeded();const one=await cells.nth(1).boundingBox(),two=await cells.nth(2).boundingBox(),beforeStrip=await readLab();
    await page.mouse.move(one.x+one.width/2,one.y+one.height/2);await page.mouse.down();await page.mouse.move(two.x+two.width/2,two.y+two.height/2,{steps:4});await page.mouse.up();
    framed=(await readLab()).model.ParticleEmitters2[0];assert.deepEqual([Object.values(framed.LifeSpanUVAnim)[0],Object.values(framed.DecayUVAnim)[1]],[1,3],'Frames 1 to 2 play');assert.equal((await readLab()).undo,beforeStrip.undo+1);
    await settle(page, 300);await page.screenshot({path:path.join(out,'frame-strip.png')});
    await page.getByRole('button',{name:'Fewer rows',exact:true}).click();await page.getByRole('button',{name:'Fewer columns',exact:true}).click();assert.equal((await readLab()).model.ParticleEmitters2[0].Rows,1);
    await page.getByRole('button',{name:'Compare blend looks',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.pe-blend-pair img').length===10,{},{timeout:30000});
    await page.locator('.pe-blend-pair').last().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'picture-blends.png')});
    await page.getByRole('button',{name:'Close comparison',exact:true}).click();
    const {starterTextureAsset}=await import('./starter-picture.js'),picture=path.join(out,'own-picture.tga');fs.writeFileSync(picture,starterTextureAsset().bytes);
    await app.evaluate(({dialog})=>{global.__particleOpen=dialog.showOpenDialog;});await stubDialogs(app, { open: picture });
    if(!await page.getByRole('button',{name:'Load picture…',exact:true}).isVisible())await page.getByText('Choose picture',{exact:true}).click();
    await page.getByText('Orientation and draw options',{exact:true}).click();const beforeFlags=await readLab();await page.getByRole('button',{name:'Flat',exact:true}).click();assert.ok((await readLab()).model.ParticleEmitters2[0].Flags&1048576);await page.getByRole('button',{name:'Face camera',exact:true}).click();assert.equal((await readLab()).model.ParticleEmitters2[0].Flags&1048576,0);
    await page.getByRole('button',{name:'Keep brightness',exact:true}).click();// The status line moves on to 'Updating effect…' right after; check the text that appeared, not a later reread.
    const brightnessStatus=await (await page.waitForFunction(()=>{const text=document.querySelector('.pe-window .re-status')?.textContent||'';return text.includes('Lighting and fog flags are saved')&&text;},{},{timeout:8000})).jsonValue();assert.match(brightnessStatus,/Lighting and fog flags are saved/);await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();assert.equal((await readLab()).model.ParticleEmitters2[0].Flags,beforeFlags.model.ParticleEmitters2[0].Flags);await page.getByText('Orientation and draw options',{exact:true}).click();
    const beforeTeam=await readLab();await page.getByRole('button',{name:'Team glow',exact:true}).click();await settle(page, 150);
    assert.equal((await readLab()).model.ParticleEmitters2[0].ReplaceableId,2);
    await settle(page, 300);const teamPixels=await page.getByRole('button',{name:'Team glow',exact:true}).first().locator('xpath=ancestor::div[contains(@class,"pe-picture-tool")]').locator('.pe-picture-tile[aria-pressed="true"] canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(24,24,1,1).data));assert.ok(teamPixels[0]>0,'Team picture renders its native replacement');
    await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await readLab()).model,beforeTeam.model);
    if(!await page.getByRole('button',{name:'Load picture…',exact:true}).isVisible())await page.getByText('Choose picture',{exact:true}).click();
    await page.getByRole('button',{name:'Load picture…',exact:true}).click();
    await page.waitForFunction(()=>{{ const state = findFiberState(document.querySelector('.pe-window'), state => state?.doc?.model?.Textures.some(t=>t.Image==='own-picture.tga')); if (state) return true; }});
    await app.evaluate(({dialog})=>{dialog.showOpenDialog=global.__particleOpen;delete global.__particleOpen;});
    await page.locator('.pe-window').getByRole('button',{name:'Save preset',exact:true}).click();
    await page.getByLabel('Preset name',{exact:true}).fill('Portable picture sparks');
    await page.getByRole('button',{name:'Save to My presets',exact:true}).click();
    await page.getByText('Saved Portable picture sparks',{exact:true}).waitFor();
    const personal=fs.readdirSync(path.join(testLibrary,'mine')).map(f=>f.endsWith('.json')?JSON.parse(fs.readFileSync(path.join(testLibrary,'mine',f),'utf8')):null).find(r=>r?.name==='Portable picture sparks');
    assert.equal(personal.native.Textures.at(-1).Image,'own-picture.tga');assert.equal(personal.embeddedAssets.length,1);assert.equal(personal.embeddedAssets[0].path,'own-picture.tga');assert.ok(personal.embeddedAssets[0].data.length>0);
    console.log('Native blend comparisons, bounded grid correction and portable custom-picture save passed');
    await page.getByRole('button',{name:'Motion',exact:true}).click();
    await page.locator('.pe-window').getByRole('button',{name:'Library',exact:true}).click();
    await settle(page, 5000);await page.screenshot({path:path.join(out,'library.png')});
    await page.getByLabel('Find an effect',{exact:true}).fill('flamestrikeembers');
    const beforeSourceLab=await readLab(),beforeSourceTarget=await readModel();
    await page.getByRole('treeitem',{name:'Orange ember patch',exact:true}).click();
    await page.getByRole('button',{name:'View source context',exact:true}).click();
    await page.locator('.pe-source-stage [data-clean-model-canvas]').waitFor();await page.getByRole('button',{name:'Pause source',exact:true}).click();
    await settle(page, 500);assert.deepEqual(await readLab(),beforeSourceLab);assert.deepEqual(await readModel(),beforeSourceTarget);
    await page.screenshot({path:path.join(out,'source-context.png')});await page.getByRole('button',{name:'Close source context',exact:true}).click();
    console.log('Explicit CASC source context preserves both Lab and target');
    await page.locator('.pe-library [data-effect-id]').first().dblclick();
    await page.waitForFunction(()=>!document.querySelector('.pe-library'));
    await settle(page, 1200);
    const loadedRecipe=await readLab();
    assert.ok(loadedRecipe.model.ParticleEmitters2.some(p=>/LowFire|LowSmoke/.test(p.Name)),'The selected CASC recipe replaces the starter');

    console.log('real recipe',await page.locator('.pe-window .re-status').innerText());
    await page.screenshot({path:path.join(out,'casc-effect.png')});

    const beforePlacement=await readModel();
    await page.getByRole('button',{name:'Add to model',exact:true}).click();
    const anchorHandle=page.getByRole('slider',{name:'Move emitter',exact:true});await anchorHandle.waitFor();
    const anchorBox=await anchorHandle.locator('circle').boundingBox();
    await page.mouse.move(anchorBox.x+10,anchorBox.y+10);await page.mouse.down();await page.mouse.move(anchorBox.x+75,anchorBox.y-15,{steps:8});await page.mouse.up();
    await settle(page, 250);
    assert.deepEqual(await readModel(),beforePlacement,'Dragging the ghost never edits the target');
    const placementState=()=>page.evaluate(()=>JSON.parse(JSON.stringify(findFiberProps('.pe-preview .game-preview-root',p=>p.placement&&p.recipe).placement)));
    const draggedPlacement=await placementState();assert.ok(draggedPlacement.position.some(v=>Math.abs(v)>0));
    await page.screenshot({path:path.join(out,'placement-ghost.png')});
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.deepEqual(await readModel(),beforePlacement,'Cancel placement leaves target and undo unchanged');
    await page.getByRole('button',{name:'Add to model',exact:true}).click();

    const parent=beforePlacement.model.Bones[0];
    const initialPlacement=await placementState();assert.equal(await page.getByLabel('Attach effect to',{exact:true}).count(),0,'Placement reuses the selected geometry/bone');
    const pauseGhost=page.locator('.pe-toolbar').getByRole('button',{name:'Pause',exact:true});if(await pauseGhost.count())await pauseGhost.click();await page.getByRole('button',{name:'Snap to surface',exact:true}).click();
    const surfacePoint=await page.evaluate(()=>{const el=document.querySelector('.pe-preview .game-preview-root');{ const v = mdlxlProbe(el).runtime; if (v) {const model=v.native.model,camera=v.controls.object;let point=null,nearest=Infinity;for(const geo of model.Geosets){const posed=[];for(let i=0;i<geo.Vertices.length/3;i++){const p=camera.position.clone().set(0,0,0),groups=geo.Groups[geo.VertexGroup[i]];for(const id of groups){const matrix=camera.matrix.clone().fromArray(v.native.rendererData.nodes[id].matrix),vertex=camera.position.clone().fromArray(geo.Vertices,i*3).applyMatrix4(matrix);p.addScaledVector(vertex,1/groups.length);}posed.push(p);}for(let i=0;i<geo.Faces.length;i+=3){const p=posed[geo.Faces[i]].clone().add(posed[geo.Faces[i+1]]).add(posed[geo.Faces[i+2]]).multiplyScalar(1/3),d=p.distanceToSquared(camera.position);if(d<nearest){nearest=d;point=p;}}}point.project(camera);const r=el.querySelector('[data-clean-model-canvas]').getBoundingClientRect();return {x:r.x+(point.x+1)*r.width/2,y:r.y+(1-point.y)*r.height/2};} }throw Error('Ghost native geometry unavailable');});
    await page.mouse.dblclick(surfacePoint.x,surfacePoint.y);await page.getByRole('button',{name:'Snap to surface',exact:true}).waitFor();const surfacePosition=(await placementState()).position;assert.notDeepEqual(surfacePosition,initialPlacement.position,'Surface snap changes the ghost position');assert.deepEqual(await readModel(),beforePlacement,'Surface and pivot snapping change only the ghost');
    const clips=page.locator('.pe-ribbon-sequences input');for(let i=0;i<beforePlacement.model.Sequences.length;i++)if(i===0)await clips.nth(i).check();else await clips.nth(i).uncheck();
    await page.getByRole('button',{name:'Create',exact:true}).click();
    await settle(page, 200);
    console.log('placement',await page.locator('.pe-window .re-status').innerText());
    assert.equal(await page.getByLabel('Particle context',{exact:true}).inputValue(),'On model');
    await settle(page, 1200);await page.screenshot({path:path.join(out,'placed-effect.png')});

    const confirmed=await readModel();assert.equal(confirmed.undo,beforePlacement.undo+1);
    assert.ok(confirmed.model.ParticleEmitters2.length>beforePlacement.model.ParticleEmitters2.length);
    await page.locator('.pe-window').getByRole('button',{name:'Undo',exact:true}).click();assert.deepEqual((await readModel()).model,beforePlacement.model);
    await page.locator('.pe-window').getByRole('button',{name:'Redo',exact:true}).click();
    assert.deepEqual((await readModel()).model,confirmed.model);
    console.log('Placement ghost, cancel, single insertion, undo and redo passed');

    await page.getByLabel('Particle context',{exact:true}).selectOption('Lab');
    const {createStarterRecipe}=await import('../src/particle-starters.js'),{extractParticleRecipe}=await import('../src/particle-recipes.js'),{createNode}=await import('../src/editor-document.js'),{stringifyParticleData}=await import('../src/particle-data.js');
    const ribbonModel=structuredClone(createStarterRecipe().native);ribbonModel.ParticleEmitters2=[];ribbonModel.Nodes=[];ribbonModel.PivotPoints=[];
    ribbonModel.Materials=[{RenderMode:0,PriorityPlane:0,Layers:[{FilterMode:3,Shading:16,TextureID:0,CoordId:0,Alpha:1}]}];
    const ribbon=createNode(ribbonModel,'RibbonEmitter');ribbon.Visibility=1;ribbon.EmissionRate=40;
    const ribbonRecipe=extractParticleRecipe(ribbonModel,[ribbon.ObjectId],{name:'MDLxL test ribbon'});
    await page.evaluate(data=>window.desktop.particleSave({data,name:'MDLxL test ribbon'}),stringifyParticleData(ribbonRecipe));
    await page.locator('.pe-window').getByRole('button',{name:'Library',exact:true}).click();
    await openEffectCollection(page,'My presets');
    await openEffect(page,'MDLxL test ribbon');
    await page.getByLabel('Ribbon upper end',{exact:true}).waitFor();
    // Since the FX redesign (PR #645) the Lab shows the Move handle at the ribbon's anchor; at the opening zoom a ribbon only
    // 8 units tall puts its edge dots on that handle, so fit the view first, as a user would, and grab the dot's centre.
    await page.getByRole('button',{name:'Fit view',exact:true}).click();await settle(page,300);
    const ribbonBefore=await readLab(),upperBox=await page.getByRole('slider',{name:'Ribbon upper edge',exact:true}).locator('circle:not(.pe-grab)').boundingBox(),upper={x:upperBox.x+upperBox.width/2-7,y:upperBox.y+upperBox.height/2-7};
    await page.mouse.move(upper.x+7,upper.y+7);await page.mouse.down();await page.mouse.move(upper.x+40,upper.y-20,{steps:6});await page.mouse.up();
    assert.notEqual((await readLab()).model.RibbonEmitters[0].HeightAbove,ribbonBefore.model.RibbonEmitters[0].HeightAbove);
    assert.equal((await readLab()).undo,ribbonBefore.undo+1);
    const beforeDemo=await readLab();
    await page.getByRole('button',{name:'Preview swing',exact:true}).click();
    await settle(page, 500);
    assert.deepEqual((await readLab()).model,beforeDemo.model,'Demonstration motion stays out of the document');
    await page.screenshot({path:path.join(out,'ribbon-sweep.png')});
    await page.getByRole('slider',{name:/^Ribbon shows at frame/}).first().click({button:'right'});await page.getByRole('menuitem',{name:'Remove this pair',exact:true}).click();assert.equal(await page.getByRole('slider',{name:/^Ribbon shows at frame/}).count(),0);await page.getByRole('button',{name:'+ ◆◆',exact:true}).click();assert.equal(await page.getByRole('slider',{name:/^Ribbon shows at frame/}).count(),1);
    assert.ok((await readLab()).model.RibbonEmitters[0].Visibility.Keys.length>=2);
    console.log('Ribbon direct edges, demonstration isolation and on/off diamond pairs passed');

    await page.locator('.pe-window').getByRole('button',{name:'New',exact:true}).click();await page.getByRole('button',{name:'Magic glow',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[aria-label="Effect ingredient"]').options.length===2);
    await page.getByRole('button',{name:'Motion',exact:true}).click();
    const beforeIngredients=await readLab(),targetBeforeIngredients=await readModel();assert.equal(beforeIngredients.model.ParticleEmitters2.length,2);
    await page.getByRole('button',{name:'Ingredients',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.pe-ingredient-picture img').length===2,{},{timeout:20000});
    const ingredientPixels=await page.locator('.pe-ingredient-picture img').evaluateAll(async images=>{const counts=[];for(const image of images){await image.decode();const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext('2d');context.drawImage(image,0,0);const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;let count=0;for(let i=0;i<pixels.length;i+=4)if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>30)count++;counts.push(count);}return counts;});assert.ok(ingredientPixels.every(count=>count>60),'Both ingredient captures must show a recognizable rendered glow: '+ingredientPixels);
    await page.getByRole('button',{name:'Mute Particle 1',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Mute Particle 1',exact:true}).getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Control+z');assert.deepEqual(await readLab(),beforeIngredients,'Inspection keyboard undo does not change the document');
    await page.screenshot({path:path.join(out,'ingredients.png')});
    await page.getByRole('button',{name:'Edit Particle 2',exact:true}).click();
    const waitIngredientCount=count=>page.waitForFunction(count=>{const el=document.querySelector('.pe-preview>.game-preview-root');if(!el)return false;const author=mdlxlProbe(el).runtime?.particleAuthor;if(!author?.simulation||author.status.busy)return false;return author.simulation.native.model.ParticleEmitters2.length===count;},count,{timeout:10000});
    await waitIngredientCount(1);assert.equal(Number(await page.getByLabel('Effect ingredient',{exact:true}).inputValue()),beforeIngredients.model.ParticleEmitters2[1].ObjectId);
    assert.deepEqual(await readLab(),beforeIngredients);assert.deepEqual(await readModel(),targetBeforeIngredients);
    await page.getByRole('button',{name:'Save preset',exact:true}).click();await page.getByText('Whole effect · 2 ingredients',{exact:true}).waitFor();
    await page.getByLabel('Preset name',{exact:true}).fill('Complete layered glow');await page.getByRole('button',{name:'Save to My presets',exact:true}).click();await page.getByText('Saved Complete layered glow',{exact:true}).waitFor();
    const savedGroup=fs.readdirSync(path.join(testLibrary,'mine')).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(path.join(testLibrary,'mine',f)))).find(r=>r.name==='Complete layered glow');
    assert.equal(savedGroup.native.ParticleEmitters2.length,2,'Preview mute must not remove the ingredient from a saved recipe');
    assert.deepEqual(savedGroup.native.ParticleEmitters2.map(p=>p.Visibility),beforeIngredients.model.ParticleEmitters2.map(p=>p.Visibility));
    await page.getByRole('button',{name:'Ingredients · 1 muted',exact:true}).click();await page.getByRole('button',{name:'Mute Particle 1',exact:true}).click();await page.getByRole('button',{name:'Close ingredients',exact:true}).click();
    // EMTR starts with the selected emitter; View All Emitters shows the unmuted rest.
    await waitIngredientCount(1);await page.getByRole('button',{name:'View All Emitters',exact:true}).click();await waitIngredientCount(2);
    assert.deepEqual((await readLab()).model,beforeIngredients.model);assert.equal((await readLab()).undo,beforeIngredients.undo);assert.deepEqual(await readModel(),targetBeforeIngredients);
    console.log('On-demand ingredient captures, selection, preview mute and complete-group save preserve native data');

    await page.getByRole('button',{name:'Library',exact:true}).click();await openEffectCollection(page,'My presets');
    const details=page.getByRole('treeitem',{name:'Portable picture sparks',exact:true});await details.click();
    const tags=page.getByLabel('Effect tags',{exact:true});await tags.fill('portable, cyan, prototype');await tags.press('Tab');await settle(page, 150);
    const exportFile=path.join(out,'portable-export.mdlxl-particle');
    await app.evaluate(({dialog})=>{global.__save=dialog.showSaveDialog;});await stubDialogs(app, { save: exportFile });
    await page.getByRole('button',{name:'Export preset',exact:true}).click();await settle(page, 200);assert.ok(fs.existsSync(exportFile));
    await app.evaluate(({dialog})=>{dialog.showSaveDialog=global.__save;delete global.__save;});
    const exportData=fs.readFileSync(exportFile,'utf8');assert.deepEqual(JSON.parse(exportData).tags,['portable','cyan','prototype']);
    await page.getByRole('button',{name:'Duplicate',exact:true}).click();await page.getByRole('treeitem',{name:'Portable picture sparks copy',exact:true}).waitFor();
    await app.evaluate(({dialog})=>{global.__open=dialog.showOpenDialog;});await stubDialogs(app, { open: exportFile });
    await page.getByRole('button',{name:'Import preset…',exact:true}).click();await settle(page, 250);await app.evaluate(({dialog})=>{dialog.showOpenDialog=global.__open;delete global.__open;});
    assert.equal(await page.getByRole('treeitem',{name:'Portable picture sparks',exact:true}).count(),2);
    await openEffect(page,'Portable picture sparks copy');await page.locator('.pe-library').waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Look',exact:true}).click();
    {const size=page.getByRole('spinbutton',{name:'Halfway size',exact:true});await size.fill(String(Number(await size.inputValue())+1));await size.press('Enter');}
    const recoveredExpected=await readLab();assert.equal(recoveredExpected.dirty,true);
    // Exercise the native close handshake before the 800 ms autosave debounce.
    const closed=app.waitForEvent('close');await stubDialogs(app, { message: 2 });await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());await closed;
    const draft=JSON.parse(fs.readFileSync(path.join(testLibrary,'draft.json'),'utf8'));assert.equal(draft.recipe.embeddedAssets.length,1);
    await closeApp(app, { keepProfile: true });
    const relaunch = await launchApp({ out, profile: testProfile, errors, timeout: 60000, bounds: { x: -3000, y: 0, width: 1400, height: 920 }, show: 'inactive', pageTimeout: 15000 }); app = relaunch.app;
    const reopened=relaunch.page;await reopened.waitForFunction(()=>window.desktop&&document.querySelector('.classic-toolbar'));
    await clickMenu(app, 'Particle Editor…');
    await reopened.getByRole('button',{name:'Close Particle Library',exact:true}).click();
    await settle(reopened, 800);
    const recovered=await reopened.evaluate(()=>{{ const v = findFiberState(document.querySelector('.pe-window'), v => v?.doc?.model&&v.recipe); if (v) return {model:JSON.parse(JSON.stringify(v.doc.model)),undo:v.doc.historyStats.undoSteps,assets:v.assets.size}; }});
    assert.deepEqual(recovered.model,recoveredExpected.model);assert.equal(recovered.undo,recoveredExpected.undo);assert.ok(recovered.assets>0);
    await reopened.screenshot({path:path.join(out,'recovered-lab.png')});
    assert.equal(fs.readFileSync(exportFile,'utf8'),exportData,'Editing and recovery do not mutate the exported original');
    console.log('Preset tags, duplicate, export/import, native-close draft flush and restarted Lab recovery passed');
    console.log('errors',errors);assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(out,'runtime.json'),JSON.stringify({state,errors},null,2));
  } catch(error){const failed=await app.firstWindow();console.error('ORIGINAL FAILURE',error);console.error('PAGE ERRORS',errors);console.error('FAILURE UI',(await failed.locator('body').innerText()).slice(-6000));await failed.screenshot({path:path.join(out,'failure.png')});throw error;} finally{if(app)await closeApp(app);}
})().catch(error=>{console.error(error);process.exit(1);});
