const {waitForInfo,infoMessageCursor}=require('./helpers/app.cjs');
const { launchApp, closeApp, settle } = require('./helpers/app.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');

(async()=>{
  const root=process.cwd(),out=path.join(root,'out/showcase');fs.mkdirSync(out,{recursive:true});
  const {createDemoDocument,createNode}=await import('../src/editor-document.js'),demo=createDemoDocument(),model=demo.model;
  model.Sequences.push({...structuredClone(model.Sequences[0]),Name:'Portrait Talk',Interval:new Uint32Array([2000,4000])},{...structuredClone(model.Sequences[0]),Name:'Death',Interval:new Uint32Array([4000,5000]),NonLooping:true});
  const offset=[650,-300,50];
  for(const geo of model.Geosets)for(let i=0;i<geo.Vertices.length;i++)geo.Vertices[i]+=offset[i%3];
  for(const node of [...model.Bones,...model.Attachments])for(let i=0;i<3;i++)node.PivotPoint[i]+=offset[i];
  model.GlobalSequences=new Uint32Array([1000]);
  const emitter=createNode(model,'ParticleEmitter2');emitter.Name='Showcase Sparks';emitter.Parent=model.Bones[0].ObjectId;emitter.PivotPoint=new Float32Array([650,-300,200]);emitter.Squirt=false;emitter.EmissionRate=20;
  model.Cameras=[{Name:'Portrait Camera',Position:new Float32Array([650,-650,170]),TargetPosition:new Float32Array([650,-300,155]),FieldOfView:Math.PI/4,NearClip:1,FarClip:1000}];
  const fixture=path.join(out,'ShowcaseTest.mdx');fs.writeFileSync(fixture,demo.serialize('mdx'));
  const videoFile=path.join(out,'trim-test.mp4'),mac=process.platform==='darwin',ffmpeg=path.join(root,mac?'electron/ffmpeg/ffmpeg':'electron/ffmpeg/ffmpeg.exe');
  // The Mac ffmpeg has no H.264 encoder: it writes a ProRes movie that macOS's own avconvert turns into the same H.264/AAC MP4.
  if(mac){const source=path.join(out,'trim-test-source.mov');execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=size=160x120:rate=20','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','4','-c:v','prores','-c:a','aac','-y',source]);execFileSync('/usr/bin/avconvert',['--source',source,'--preset','Preset640x480','--output',videoFile,'--replace']);}
  else execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=size=160x120:rate=20','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','4','-c:v','libopenh264','-c:a','aac','-y',videoFile],{windowsHide:true});
  const entry=path.join(out,'main.cjs');
  fs.writeFileSync(entry,'const {app}=require("electron");app.getAppPath=()=>'+JSON.stringify(root)+';require('+JSON.stringify(path.join(root,'electron/main.cjs'))+');');
  const launched = await launchApp({ out, fixture, entry, settings: { preferences: { rendererRevision: 3, graphics: { antialias: true }, updateOfferAnswered: true } }, timeout: 60000, bounds: { x: -3000, y: 0, width: 1280, height: 920 }, show: 'hide', pageTimeout: 15000 }); const app = launched.app;
  const errors=launched.errors;
  try{
    const page=launched.page;
    await page.getByRole('button',{name:'Showcase',exact:true}).click();
    const record=page.getByRole('button',{name:'RECORD',exact:true});
    await record.waitFor();await page.waitForFunction(()=>!document.querySelector('.showcase-record').disabled);
    const controls=await page.locator('.showcase-sidebar').boundingBox(),preview=await page.locator('.showcase-preview').boundingBox();
    assert.ok(controls.x>=preview.x+preview.width-1&&controls.width<=251,'Compact controls must occupy the right side');
    assert.equal(await page.locator('.showcase-preview [data-geometry-overlay],.showcase-preview [data-node-overlay]').count(),0);
    const canvas=page.locator('.showcase-preview [data-clean-model-canvas]');
    const sampling=async()=>{
      await page.evaluate(()=>{
        const state=mdlxlProbe('.showcase-preview .game-preview-root').runtime,gl=state.controls.domElement.getContext('webgl2'),render=state.native.render;
        window.showcaseModelSamples=null;
        state.native.render=function(...args){window.showcaseModelSamples=gl.getParameter(gl.SAMPLES);return render.apply(this,args);};
        window.restoreShowcaseSampling=()=>{state.native.render=render;};state.redraw();
      });
      await page.waitForFunction(()=>window.showcaseModelSamples!==null);
      const value=await canvas.evaluate(c=>({aa:c.getContext('webgl2').getContextAttributes().antialias,ratio:c.width/c.clientWidth,modelSamples:window.showcaseModelSamples}));
      await page.evaluate(()=>window.restoreShowcaseSampling());return value;
    };
    await page.getByRole('group',{name:'GIF quality',exact:true}).getByRole('button',{name:'High',exact:true}).click();await settle(page, 700);
    let high=await sampling();assert.equal(high.aa,false);assert.equal(high.modelSamples,4);assert.ok(high.ratio>1.95);
    await page.getByRole('group',{name:'GIF quality',exact:true}).getByRole('button',{name:'Low',exact:true}).click();await settle(page, 700);
    const low=await sampling();assert.equal(low.aa,false);assert.equal(low.modelSamples,0);assert.ok(low.ratio<1.05);
    await page.getByRole('group',{name:'GIF quality',exact:true}).getByRole('button',{name:'Medium',exact:true}).click();await settle(page, 700);
    const medium=await sampling();assert.equal(medium.aa,false);assert.equal(medium.modelSamples,4);assert.ok(medium.ratio>1.45&&medium.ratio<1.55);
    await page.screenshot({path:path.join(out,'compact-menu.png')});
    assert.equal(await record.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(186, 32, 40)');console.log('LAYOUT AND PRESET SAMPLING',JSON.stringify({controls,preview,low,medium,high}));
    // Since ecc30f3d/2582431d the Showcase opens on a color background, sizes sequences automatically (plus Extra Time)
    // and records a centered Z-axis turntable: the free-camera list, orbit-axis dialog and screenshot batches are gone.
    await page.getByLabel('Background source').selectOption('folder');const backgrounds=page.getByLabel('Backgrounds',{exact:true});
    await page.waitForFunction(()=>document.querySelector('[aria-label="Backgrounds"]')?.options.length>1);
    console.log('STEP folder');await backgrounds.selectOption({index:1});
    await settle(page, 700);
    assert.ok(await page.locator('[data-preview-background]').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const colors=new Set();for(let i=0;i<d.length;i+=1024)colors.add(d[i]+','+d[i+1]+','+d[i+2]);return colors.size>16;}),'Folder background must render');
    console.log('STEP color');await page.getByLabel('Background source').selectOption('color');
    await page.getByLabel('Background color').fill('#22aa66');await settle(page, 150);
    assert.deepEqual(await page.locator('[data-preview-background]').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,1,1).data)),[34,170,102,255]);
    const list=page.getByRole('list',{name:'Animation sequence'});
    console.log('STEP length');const extra=page.getByLabel('Extra Time',{exact:true}),base=Number((await page.locator('label.showcase-extra-time:has([aria-label="Extra Time"]) output').getAttribute('title')).match(/Sequence: ([0-9.]+)s/)[1]);
    assert.ok(base>0&&base<10,'automatic sequence length '+base);await extra.fill(String(Math.round((10-base)*100)/100));await extra.press('Enter');
    await page.locator('label.showcase-extra-time:has([aria-label="Extra Time"]) output').filter({hasText:/^10s$/}).waitFor();
    console.log('STEP video');await page.getByLabel('Background source').selectOption('media');
    await page.evaluate(()=>{const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.testVideo=this;return play.apply(this,arguments);};});
    await page.getByRole('region',{name:'Background',exact:true}).locator('input[type=file]').setInputFiles(videoFile);
    await page.getByLabel('To (s)').waitFor();await page.getByLabel('From (s)').fill('1');await page.getByLabel('To (s)').fill('2.5');await page.getByLabel('To (s)').press('Enter');
    await settle(page, 400);
    const video=await page.evaluate(()=>({muted:window.testVideo.muted,volume:window.testVideo.volume,time:window.testVideo.currentTime}));
    assert.equal(video.muted,true);assert.equal(video.volume,0);assert.ok(video.time>=1&&video.time<2.6);
    console.log('VIDEO TRIM',JSON.stringify(video));
    // Access the React-owned director only in the test, without adding a product debug API.
    const clock=()=>page.locator('.game-preview-root').evaluate(el=>{const props=findFiberState(el,p=>p?.showcase,{props:true});return props.showcase.sample(0);});
    // Supply regular render ticks to this hidden preview. Restore browser RAF
    // immediately after GamePreview binds its scheduler so UI automation retains
    // the native compositor API.
    await page.evaluate(()=>{window.savedRAF=window.requestAnimationFrame;window.savedCancelRAF=window.cancelAnimationFrame;window.requestAnimationFrame=callback=>setTimeout(()=>callback(performance.now()),16);window.cancelAnimationFrame=clearTimeout;});
    await page.getByRole('group',{name:'GIF quality',exact:true}).getByRole('button',{name:'Low',exact:true}).click();await page.getByLabel('Recording FPS').selectOption('10');await settle(page, 500);
    await page.evaluate(()=>{window.requestAnimationFrame=window.savedRAF;window.cancelAnimationFrame=window.savedCancelRAF;});
    await page.locator('.game-preview-root').evaluate(el=>{
      const props=findFiberState(el,p=>p?.showcase,{props:true});
      const director=props.showcase,begin=director.begin,freeze=director.freeze,sample=director.sample;
      window.testRecordingTiming={samples:0};director.sample=(...args)=>{window.testRecordingTiming.samples++;return sample.apply(director,args);};
      director.begin=(...args)=>{window.testRecordingTiming.started=performance.now();return begin.apply(director,args);};
      director.freeze=(...args)=>{window.testRecordingTiming.finished=performance.now();return freeze.apply(director,args);};
    });
    console.log('STEP record');await record.click();await page.waitForSelector('.showcase-capture-status');await settle(page, 2200);
    const during=await clock();assert.ok(during.presentationTime>1700&&during.presentationTime<3000,'Visible clock must follow elapsed time');
    // The turntable (2582431d) has no free camera: it turns about the model's own center.
    assert.ok(Number.isFinite(during.angle),'Turntable angle follows the recording clock');
    assert.deepEqual((await record.evaluate(el=>{return findFiberState(el,p=>p?.captureAPI,{props:true}).captureAPI.modelCenter();})).map(Math.round),[650,-300,154]);
    await page.waitForFunction(()=>document.querySelector('.showcase-capture-status')?.textContent.includes('Creating GIF')||window.__mdlxl?.infoMessages().some(m=>m.message.startsWith('Saved '))||document.querySelector('.capture-error'),{},{timeout:18000});
    const elapsed=await page.evaluate(()=>window.testRecordingTiming.finished-window.testRecordingTiming.started);assert.ok(elapsed>=9900&&elapsed<10600,'10 seconds must visibly complete in ~10 seconds: '+elapsed);
    await waitForInfo(page,/^Saved /,{timeout:120000});
    assert.equal(await page.locator('.capture-error').count(),0,await page.locator('.showcase-capture').innerText());
    const status=await waitForInfo(page,/^Saved /),gifPath=status.match(/Saved (.+\.gif)/)?.[1];assert.ok(gifPath,status);
    const gif=fs.readFileSync(gifPath);let at=13,frames=0,delay=0;if(gif[10]&0x80)at+=3*(1<<((gif[10]&7)+1));
    while(at<gif.length){const marker=gif[at++];if(marker===0x3b)break;if(marker===0x21){const label=gif[at++];if(label===0xf9){assert.equal(gif[at++],4);at++;delay+=gif.readUInt16LE(at);at+=3;assert.equal(gif[at++],0);}else{while(true){const size=gif[at++];if(!size)break;at+=size;}}continue;}assert.equal(marker,0x2c);at+=9;const packed=gif[at-1];if(packed&0x80)at+=3*(1<<((packed&7)+1));at++;while(true){const size=gif[at++];if(!size)break;at+=size;}frames++;}
    assert.equal(delay,1000);assert.ok(frames>80&&frames<=101,'Captured real-time frame count '+frames);
    console.log('LIVE RECORDING',JSON.stringify({elapsed,frames,gifSeconds:delay/100,gifPath}));
    console.log('ERRORS',JSON.stringify(errors));assert.deepEqual(errors,[]);
    await page.screenshot({path:path.join(out,'completed-menu.png')});
  }catch(error){console.error('ORIGINAL FAILURE',error);const page=launched.page;await page.screenshot({path:path.join(out,'failure.png'),timeout:3000}).catch(()=>{});console.error((await page.locator('body').innerText({timeout:3000})).slice(-5000));throw error;}
  finally{if(app)await closeApp(app);}
})().catch(error=>{console.error(error);process.exitCode=1;});
