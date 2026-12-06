const { stubDialogs } = require('./helpers/app.cjs');
const { launchApp, closeApp, settle: settlePage } = require('./helpers/app.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
// A Mac package folder holds MDLxL.app; its program files are in Contents/Resources/app.
const mac = process.platform === 'darwin';

(async () => {
  const output = path.join(root, 'out/shredder-ui');
  await fs.mkdir(output, { recursive: true });
  const run = await fs.mkdtemp(path.join(output, 'run-'));
  const packaged = process.env.MDLXL_TEST_PACKAGE || path.join(root, mac ? `out/pkg/MDLxL-darwin-${process.arch}` : 'out/shredder-package/MDLxL-win32-x64');
  const fixture = path.join(run, path.basename(packaged));
  await fs.cp(packaged, fixture, { recursive: true, verbatimSymlinks: true });
  const runtime = path.join(fixture, mac ? 'MDLxL.app/Contents/Resources/app' : 'resources/app');
  const entry = path.join(runtime, 'electron/main.cjs');
  const runtimeDist = path.join(runtime, 'dist');
  assert.equal((await fs.readdir(runtimeDist)).some(name => /shredder.*\.png$/i.test(name)), false, 'sprite sheets are embedded in the bundle');
  const bootstrap = `
    (()=>{
    const {app,BrowserWindow,dialog}=require('electron');
    const nativeSavePrompt=dialog.showMessageBoxSync;
    global.shredderTest={installs:0,closePrompts:0};
    dialog.showMessageBoxSync=(...args)=>{shredderTest.closePrompts++;return process.env.MDLXL_REAL_SAVE_PROMPT==='1'?nativeSavePrompt(...args):1;};
    const {Updater}=require('./updater.cjs');
    Updater.prototype.initialize=async function(){shredderTest.updater=this;return this.publish({canInstall:true});};
    Updater.prototype.check=async function(){this.release={version:'0.20.2'};return this.publish({state:'available',currentVersion:'0.20.1',release:{version:'0.20.2',summary:['Model saving improved.'],notes:{},url:'https://github.com/UnsctMagic/MDLxL/releases/tag/v0.20.2'}});};
    Updater.prototype.prepare=async function(){shredderTest.installs++;this.publish({state:'downloading',total:100,received:3});return new Promise(resolve=>{shredderTest.finish=()=>resolve(this.publish({state:'ready'}));});};
    app.on('browser-window-created',(_,win)=>win.webContents.setBackgroundThrottling(false));
    })();
  `;
  await fs.writeFile(entry, bootstrap + await fs.readFile(entry, 'utf8'));
  await fs.writeFile(path.join(output, 'last-fixture.txt'), fixture);
  const profile = path.join(run, 'profile');
  await fs.mkdir(profile);
  await fs.writeFile(path.join(profile, 'settings.json'), JSON.stringify({preferences:{language:'en',checkUpdatesOnStartup:false}}));
  const { app, page, errors } = await launchApp({ out: path.dirname(profile), profile: profile, target: { executablePath: path.join(fixture, mac ? 'MDLxL.app/Contents/MacOS/MDLxL' : 'MDLxL.exe'), args: [], packaged: true }, env: {  }, timeout: 30000 , pageTimeout: 15000 });

  try {

    await page.waitForFunction(() => !!document.querySelector('.classic-app canvas'));
    await page.keyboard.press('Control+n');
    await page.getByRole('tab', { name: 'Untitled.mdx', exact: true }).waitFor();
    assert.equal(await page.locator('.update-shredder-layer').count(),0);
    const sidebar = await page.locator('.classic-sidebar').first().boundingBox();
    await app.evaluate(() => shredderTest.updater.check());
    await page.getByRole('dialog',{name:'MDLxL update'}).waitFor();
    assert.equal(await page.locator('.update-shredder-layer').count(),0);
    await page.clock.install({time:new Date('2026-10-07T12:00:00Z')});
    await page.clock.pauseAt(new Date('2026-10-07T12:00:01Z'));
    const capture = async name => {
      if(process.env.MDLVIS_HEADLESS==='1') return;
      await page.clock.resume();
      try { await page.screenshot({path:path.join(output,name)}); }
      finally { await page.clock.pauseAt(await page.evaluate(()=>Date.now())+500); }
    };
    for (let spot = 0; spot < 4; spot++) {
      await page.mouse.move(10, 10);
      await page.evaluate(value => { Math.random = () => value; }, (spot + .1) / 4);
      if (spot === 0) await page.locator('[data-hotkey="update:install"]').click({force:true});
      else await app.evaluate(() => shredderTest.updater.publish({state:'downloading',received:3}));
      await page.locator('.update-shredder').waitFor({state:'attached'});
      const box = page.getByRole('dialog',{name:'MDLxL update'});
      const before = await box.boundingBox();
      const bird = page.locator('.update-shredder');
      for (let step=0; step<40 && await bird.getAttribute('data-phase')!=='peek'; step++) await page.clock.runFor(250);
      await page.clock.runFor(3200);
      assert.equal(await bird.getAttribute('data-phase'),'peek');
      assert.equal(await bird.getAttribute('data-spot'),String(spot));
      assert.match(await bird.locator('div').evaluate(node => node.style.backgroundImage), /^url\("?data:image\/png;base64,/, 'the visible sprite uses the embedded asset');
      assert.deepEqual(await box.boundingBox(),before,'the visitor takes no dialog space');
      assert.equal((await page.locator('.classic-sidebar').first().boundingBox()).width,sidebar.width);
      await capture(`peek-${spot}.png`);
      const hit = await page.evaluate(spot => {
        const box = document.querySelector('.update-overlay [role="dialog"]'), r = box.getBoundingClientRect();
        const x = [r.left+r.width*.28,r.right+22,r.left+r.width*.78,r.left-22][spot];
        const y = [r.top-22,r.top+r.height*.24,r.bottom+22,r.top+r.height*.86][spot];
        return {x,y,bird:!!document.elementFromPoint(x,y)?.closest('.update-shredder'),covered:!!document.elementFromPoint(r.left+20,r.top+40)?.closest('[role="dialog"]')};
      },spot);
      assert.equal(hit.bird,true,'the visible portion is behind the edge of the box');
      assert.equal(hit.covered,true,'the box hides the rest of the body');
      if (spot === 0) {
        const picture = bird.locator('div');
        const left = await picture.evaluate(node => node.style.backgroundPosition);
        await page.clock.runFor(2700);
        assert.notEqual(await picture.evaluate(node => node.style.backgroundPosition),left,'he looks in both directions');
        const peckFrames = [];
        for (let step=0; step<25; step++) {
          await page.clock.runFor(100);
          peckFrames.push(await picture.evaluate(node => node.style.backgroundPosition));
        }
        assert.ok(peckFrames.includes('0px -1560px'),'the head dips toward the box');
      }
      await page.mouse.move(hit.x,hit.y);
      await page.mouse.down(); await page.mouse.up();
      await page.clock.runFor(400);
      assert.equal(await bird.evaluate(node => node.style.visibility),'hidden','a click attempt makes him escape');
      await page.mouse.move(10,10);
      await page.clock.runFor(900);
      assert.equal(await bird.getAttribute('data-phase'),'peek','he returns soon after dodging a click');
      await page.clock.runFor(1200);
      assert.equal(await page.evaluate(({x,y}) => !!document.elementFromPoint(x,y)?.closest('.update-shredder'), hit),true,'the quicker return is visibly exposed');
      await app.evaluate(() => shredderTest.updater.publish({state:'available'}));
      await page.locator('.update-shredder-layer').waitFor({state:'detached'});
    }
    await app.evaluate(() => shredderTest.updater.publish({state:'downloading',received:3,total:100}));
    await page.clock.runFor(4000);
    await app.evaluate(() => shredderTest.updater.publish({received:94}));
    await page.clock.runFor(600);
    assert.equal(await page.locator('.update-shredder').getAttribute('data-phase'),'fly');
    await capture('flight.png');
    await page.clock.runFor(3000);
    assert.equal(await page.locator('.update-shredder').getAttribute('data-phase'),'gone');
    await page.clock.fastForward(45000);
    assert.equal(await page.locator('.update-shredder').getAttribute('data-phase'),'gone','the departure is final');
    await app.evaluate(() => shredderTest.finish());
    // Cancelling the close prompt returns the update to "available". An async page predicate
    // is a truthy Promise to waitForFunction and never waits, so poll the real status here.
    for (const end = Date.now() + 15000; (await page.evaluate(() => window.desktop.updateStatus())).state !== 'available';) {
      if (Date.now() > end) throw Error('The update did not return to available after the close prompt was cancelled.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(await app.evaluate(() => shredderTest.closePrompts) > 0,'the normal unsaved-model prompt still runs');
    await page.locator('.update-shredder-layer').waitFor({state:'detached'});
    await page.locator('[data-hotkey="update:later"]').click({force:true});
    assert.equal(await page.locator('.update-overlay').count(),0);
    await app.evaluate(() => {shredderTest.updater.publish({state:'available'});shredderTest.updater.publish({state:'downloading',total:0,received:0});});
    await page.locator('.update-shredder').waitFor({state:'attached'});
    await page.clock.runFor(4000);
    await app.evaluate(() => shredderTest.updater.publish({state:'ready'}));
    await page.clock.runFor(600);
    assert.equal(await page.locator('.update-shredder').getAttribute('data-phase'),'fly','ready starts the exit when download size is unknown');
    await app.evaluate(() => shredderTest.updater.publish({state:'error',error:'Fixture download interrupted.'}));
    await page.locator('.update-shredder-layer').waitFor({state:'detached'});
    assert.equal(await app.evaluate(() => shredderTest.installs),1);
    assert.deepEqual(errors,[]);
    console.log('PASS packaged Shredder: four locations, slow looks/peck, escape, final departure, unchanged dialog and save flow');
  } finally {
    await page?.clock.resume();
    await stubDialogs(app, { message: 2 });
    await closeApp(app);
  }
})().catch(error => {console.error(error);process.exitCode=1;});
