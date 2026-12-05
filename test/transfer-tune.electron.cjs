// Full item 9 real-mouse probe. Run against a packaged build via scripts/hidden-run.ps1.
// It opens the work-order's Footman model directly; it does not copy it or alter the private corpus.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchApp, closeApp, stubDialogs } = require('./helpers/app.cjs');
const { fixturePath } = require('./helpers/fixtures.cjs');

const root = path.resolve('.');
const modelFile = 'D:\\Claude\\MDLxL\\TestBuilds\\test-models\\TEST XFER TUNE 01.mdx';
const gruntFile = fixturePath('transfer-grunt');
const out = path.join(root, 'out', 'xfer-tune-click-through');
const detailLog = path.join(root, 'qa', 'item9-click-through.json');
const results = { actions: [], screenshots: [], errors: [], consoleErrors: [], maxCameraQuaternionDelta:0, maxCameraDistanceDelta:0 };
let app;
let page;
let dialog;
let model;
let rig;
let pose;

const log = () => fs.writeFileSync(detailLog, JSON.stringify(results, null, 2));
const waitBuilt = async () => page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some(el => /Building…/.test(el.textContent)));
const assertNoCrash = async label => {
  assert.deepEqual(results.errors, [], `${label}: no page errors`);
  assert.equal(await page.locator('[data-error-boundary],.error-boundary').count(), 0, `${label}: no error screen`);
};

async function cameras() {
  await page.waitForFunction(() => ['Donor', 'Result'].every(name => {
    const node = document.querySelector('[role="dialog"][aria-label="Transfer"] section[aria-label="'+name+'"] .game-preview-root');
    return node && window.__mdlxl.preview(node)?.runtime?.controls?.object;
  }));
  return page.evaluate(() => ['Donor', 'Result'].map(name => {
    const root = document.querySelector(`[role="dialog"][aria-label="Transfer"] section[aria-label="${name}"] .game-preview-root`);
    const preview = window.__mdlxl.preview(root), camera = preview.runtime.controls.object, target = preview.runtime.controls.target;
    return { name, quaternion: camera.quaternion.toArray(), distance: camera.position.distanceTo(target) };
  }));
}
function assertSameCameras(before, after, label) {
  assert.equal(after.length, 2, `${label}: both views have cameras`);
  for (let i = 0; i < before.length; i++) {
    const a = before[i], b = after[i];
    const dot = Math.abs(a.quaternion.reduce((sum, v, j) => sum + v * b.quaternion[j], 0));
    const sign = a.quaternion.reduce((sum,v,j)=>sum+v*b.quaternion[j],0) < 0 ? -1 : 1;
    const qDelta = Math.max(...a.quaternion.map((v,j)=>Math.abs(v-sign*b.quaternion[j])));
    results.maxCameraQuaternionDelta=Math.max(results.maxCameraQuaternionDelta,qDelta);
    results.maxCameraDistanceDelta=Math.max(results.maxCameraDistanceDelta,Math.abs(a.distance-b.distance));
    assert.ok(qDelta < 1e-8, `${label}: ${a.name} camera quaternion unchanged (dot ${dot})`);
    assert.ok(Math.abs(a.distance - b.distance) < 1e-7, `${label}: ${a.name} camera distance unchanged (${a.distance} -> ${b.distance})`);
  }
}
async function control(label, action) {
  results.currentAction = label;
  const before = await cameras();
  await action();
  await waitBuilt();
  if (await dialog.locator('button[data-mode="tune"][aria-pressed="true"]').count()) {
    const notes = await dialog.locator('section[aria-label="Result"] .xf-overlay-note[role="status"]').allTextContents();
    assert.deepEqual(notes.filter(Boolean), [], label + ': completed Tune preview has no build error');
  }
  const after = await cameras();
  assertSameCameras(before, after, label);
  await assertNoCrash(label);
  results.actions.push(label);
  results.currentAction = null;
  log();
}

async function chooseNativeOption(select, label) {
  const options = await select.locator('option').evaluateAll(nodes => nodes.map(node => ({ value: node.value, text: node.textContent.trim() })));
  const target = options.findIndex(option => option.text === label);
  assert.ok(target >= 0, `animation dropdown contains ${label}`);
  const currentValue = await select.inputValue();
  const current = Math.max(0, options.findIndex(option => option.value === currentValue));
  const box = await select.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press('Home');
  for (let i = 0; i < target; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const selector = await select.evaluate(node => node.matches('select[aria-label="Animation in this view"]')
    ? `section[aria-label="${node.closest('section').getAttribute('aria-label')}"] select[aria-label="Animation in this view"]`
    : 'select[aria-label="Animation in this view"]');
  await page.waitForFunction(({ selector, value }) => document.querySelector(selector)?.value === value,
    { selector, value: options[target].value });
  assert.ok(current >= 0, `${label}: select has a current option`);
}

async function readView(name) {
  return page.evaluate(name => {
    const root = document.querySelector(`[role="dialog"][aria-label="Transfer"] section[aria-label="${name}"] .game-preview-root`);
    const preview = window.__mdlxl.preview(root), canvas = root.querySelector('canvas'), box = canvas.getBoundingClientRect();
    return {
      config: preview.props.poseConfig,
      liveTracks: preview.props.liveNodeTracks || [],
      camera: preview.runtime.controls.object.toJSON(),
      frame: preview.runtime.native.getFrame(),
      sequence: preview.props.sequenceIndex,
      transformMode: preview.props.transformMode,
      box: { x: box.x, y: box.y, width: canvas.clientWidth, height: canvas.clientHeight },
    };
  }, name);
}
async function projectedTarget(name, key) {
  const view = await readView(name);
  const { ObjectLoader } = await import('three');
  const { projectPoseHandles, poseHandleKey, pickPoseHandle } = await import('../app/pose-overlay.js');
  const { partHandle, withNodeTracks } = await import('../src/transfer-window.js');
  const camera = new ObjectLoader().parse(view.camera);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  const config = view.config;
  const target = partHandle(rig, pose, key);
  assert.ok(target, `${name}: part ${key} maps to a pose handle`);
  const handles = projectPoseHandles(withNodeTracks(model,view.liveTracks), config, view.frame, view.sequence, camera, view.box.width, view.box.height,
    view.frame, undefined, undefined, view.transformMode);
  const candidates = handles.filter(handle => handle.visible && !handle.hidden &&
    (target.kind === 'body' ? handle.kind === 'body' : target.kind === 'endpoint'
      ? handle.kind === 'endpoint' && handle.key === target.key
      : handle.kind === 'node' && handle.id === target.id));
  assert.equal(candidates.length, 1, `${name}: exactly one visible handle maps to ${key} (${candidates.map(poseHandleKey).join(',')})`);
  const handle = candidates[0], selected = handles.find(h => h.kind === 'endpoint' && h.key === config.target?.key);
  const points = [];
  for (let x=-12;x<=12;x+=2) for (let y=-12;y<=12;y+=2) {
    const px=handle.x+x, py=handle.y+y;
    if (px<0 || px>=view.box.width || py<0 || py>=view.box.height) continue;
    if (pickPoseHandle(handles,px,py,config.target) === handle) points.push({x:px,y:py,dist:Math.hypot(x,y),selectedDistance:selected?Math.hypot(px-selected.x,py-selected.y):Infinity});
  }
  points.sort((a,b)=>a.dist-b.dist);
  const click = points.find(p=>p.selectedDistance>20) || points[0];
  assert.ok(click, name+' '+key+' has a pickable point in its visible handle');
  return { handle, click, box:view.box };

}
async function clickPartHandle(key) {
  results.intendedPartKey = key;
  const { click, box } = await projectedTarget('Result', key);
  await page.mouse.click(box.x + click.x, box.y + click.y);
  await page.waitForFunction(key => document.querySelector(`[role="dialog"][aria-label="Transfer"] button[data-part="${key}"]`)?.getAttribute('aria-pressed') === 'true', key);
}
async function setRangeByMouse(input, desired = null) {
  await input.scrollIntoViewIfNeeded();
  const bounds = await input.boundingBox();
  const min = Number(await input.getAttribute('min')), max = Number(await input.getAttribute('max'));
  const step = Number(await input.getAttribute('step')) || 1;
  const before = Number(await input.inputValue());
  const target = desired == null ? (before < (min + max) / 2 ? Math.min(max, before + Math.max(step, (max - min) * .2)) : Math.max(min, before - Math.max(step, (max - min) * .2))) : desired;
  const fraction = Math.max(0, Math.min(1, (target - min) / (max - min)));
  const startFraction = Math.max(0, Math.min(1, (before - min) / (max - min)));
  const inset = Math.min(10, bounds.width * .1);
  const x = fraction => bounds.x + inset + fraction * (bounds.width - 2 * inset);
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x(startFraction), y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x(startFraction + (fraction - startFraction) * i / 8), y);
  await page.mouse.up();
  if (desired != null) {
    let value = Number(await input.inputValue());
    for (let tries = 0; value !== target && tries < 200; tries++) {
      await page.keyboard.press(value < target ? 'ArrowRight' : 'ArrowLeft');
      value = Number(await input.inputValue());
    }
    assert.equal(value, target, `mouse drag plus slider keys set ${target}`);
  }
  await page.waitForFunction(({ selector, previous }) => Number(document.querySelector(selector)?.value) !== previous,
    { selector: await input.evaluate(node => {
      const field = node.dataset.field; return `input[data-field="${field}"]`;
    }), previous: before });
  return { before, after: Number(await input.inputValue()) };
}
async function dragSelectedEndpoint(dx, dy) {
  const selected = await dialog.locator('button[data-part][aria-pressed="true"]').getAttribute('data-part');
  const { handle, box } = await projectedTarget('Result', selected);
  const x = box.x + handle.x, y = box.y + handle.y;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + dx * i / 10, y + dy * i / 10);
  await page.mouse.up(); await waitBuilt();
}
async function markValues() { return dialog.locator('[data-hit]').evaluateAll(nodes => nodes.map(node => ({ id: node.dataset.hit, x: node.getBoundingClientRect().x }))); }
async function chooseDonorAnimation(label) {
  const button = dialog.locator('aside[aria-label="From"] .xf-animations button[data-animation]').filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first();
  await button.click();
  await page.waitForFunction(label => [...document.querySelectorAll('aside[aria-label="From"] .xf-animations button[data-animation]')].some(node => node.getAttribute('aria-pressed') === 'true' && node.innerText.trim() === label), label);
}

(async () => {
  fs.mkdirSync(path.dirname(detailLog), { recursive: true });
  const bytes = fs.readFileSync(modelFile);
  const { parseCompatibleMdx } = await import('../src/mdx-compatibility.js');
  model = parseCompatibleMdx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const { suggestFeelBones } = await import('../src/anim-feel.js');
  const { motionRig } = await import('../src/motion-rig.js');
  const footmanPicks = suggestFeelBones(model), footmanRig = motionRig(model, 0);
  assert.equal(footmanPicks.looseIds.length, 0, 'work-order Footman has no suggested Cloth & hair bones');
  assert.ok(footmanRig.body != null && footmanRig.legs.length > 0, 'work-order Footman has a body and feet for enabled Feel rows');
  const errors = results.errors;
  try {
    ({ app, page } = await launchApp({ fixture: modelFile, out, errors, timeout: 90000, pageTimeout: 30000 }));
    page.on('console', message => {
      if (message.type() === 'error') results.consoleErrors.push({ text: message.text(), location: message.location() });
    });
    await page.waitForFunction(() => !!window.__mdlxl?.model?.(), null, { timeout: 60000 });
    await page.locator('button.transfer-tool').click();
    dialog = page.getByRole('dialog', { name: 'Transfer' });
    await dialog.waitFor({ timeout: 30000 });

    // The exact caption order and accessibility state are the item 5 baseline gate.
    const order = await dialog.locator('header .xf-mode-switch button').evaluateAll(list => list.map(button => button.dataset.mode + ':' + button.innerText.replace(/\s+/g, ' ').trim()));
    results.modeOrder = order;
    log();
    assert.deepEqual(order, ['transplant:Transplant Whole skeleton', 'retarget:Retarget Pick parts', 'tune:Tune Edit an animation'],
      'item 5: caption bar holds Transplant, Retarget, then Tune with their sub-labels');
    // Materialize the donor preview before camera comparisons across modes.
    // This is the existing Transplant source choice, operated through its button.
    await dialog.locator('button[data-mode="transplant"]').click();
    await page.waitForFunction(() => document.querySelector('button[data-mode="transplant"]')?.getAttribute('aria-pressed') === 'true');
    const thisModel = dialog.locator('aside[aria-label="From"] button[data-source]').filter({ hasText: /^This model$/ });
    if (await thisModel.count()) await thisModel.click();
    await dialog.locator('section[aria-label="Donor"] .game-preview-root').waitFor({ timeout: 30000 });
    await control('switch to Tune', async () => {
      await dialog.locator('button[data-mode="tune"]').click();
      await page.waitForFunction(() => document.querySelector('button[data-mode="tune"]')?.getAttribute('aria-pressed') === 'true');
    });
    await control('choose model animation T: Attack - 1', async () => {
      await chooseNativeOption(dialog.locator('section[aria-label="Result"] select[aria-label="Animation in this view"]'), 'Attack - 1');
    });

    for (const name of ['Donor','Result']) {
      const play = dialog.locator('section[aria-label="'+name+'"] .xs-play');
      if ((await play.innerText()) === 'Pause') await control('pause ' + name.toLowerCase(), () => play.click());
    }
    await control('seek a repeatable Footman pose', async () => {
      const box = await dialog.locator('.xt-ruler').boundingBox();
      await page.mouse.click(box.x+box.width*.2,box.y+box.height/2);
    });
    const sequence = model.Sequences.findIndex(item => item.Name === 'Attack - 1');
    assert.ok(sequence >= 0, 'test Footman contains Attack - 1');
    rig = (await import('../src/transfer-window.js')).rigFor(model, sequence, 'both');
    pose = (await import('../src/pose-ik.js')).suggestPoseRig(model, rig.reference.frame, Math.max(0, rig.reference.sequence));

    const keys = await dialog.locator('aside[aria-label="Parts"] button[data-part]').evaluateAll(nodes => nodes.map(node => node.dataset.part));
    assert.ok(keys.length >= 5, `Tune exposes part rows (${keys.join(', ')})`);
    for (const key of keys) await control(`select ${key} by result handle`, () => clickPartHandle(key));

    // Capture the requested edit on its own, before exercising the other body parts.
    const pictureFold = dialog.locator('summary').filter({ hasText:/^Feel$/ });
    const pictureArm = dialog.locator('button[data-part="armR"]');
    await control('select the right arm for the reference pictures',()=>pictureArm.click());
    const pictureRaise = dialog.locator('input[data-field="offset0"]');
    await control('set isolated right arm Raise 45',()=>setRangeByMouse(pictureRaise,45));
    assert.equal(Number(await pictureRaise.inputValue()),45);
    assert.deepEqual(await page.evaluate(()=>Object.keys(window.__mdlxl.transfer().tune.parts)),['armR']);
    assert.equal(await pictureFold.evaluate(el=>el.parentElement.open),false);
    await pictureArm.scrollIntoViewIfNeeded();
    const capturePicture = async name => {
      const file = path.join(root,'qa',name);
      await page.screenshot({path:file}); results.screenshots.push(file); log();
    };
    await capturePicture('tune-window.png');
    await control('open Feel for the reference picture',()=>pictureFold.click());
    for (const key of ['overlap','weight']) {
      const checkbox=dialog.locator('input[data-feel="'+key+'"]');
      await control('enable '+key+' for the reference picture',()=>checkbox.click());
      assert.equal(await checkbox.isChecked(),true);
    }
    await dialog.locator('input[data-feel="weight"]').scrollIntoViewIfNeeded();
    assert.equal(await pictureFold.evaluate(el=>el.parentElement.open),true);
    await capturePicture('tune-feel.png');
    for (const key of ['overlap','weight']) await control('clear reference '+key,()=>dialog.locator('input[data-feel="'+key+'"]').click());
    await control('close the reference Feel fold',()=>pictureFold.click());
    await control('reset the reference arm',()=>dialog.getByRole('button',{name:'Reset part',exact:true}).click());

    const exerciseParts = ['armR', 'legL', 'hips', 'chest', 'head'];
    for (const key of exerciseParts) {
      await control(`select ${key} for slider exercise`, () => dialog.locator('button[data-part="'+key+'"]').click());
      const fields = await dialog.locator('aside[aria-label="Parts"] input[data-field]').evaluateAll(nodes => nodes.map(node => node.dataset.field));
      assert.ok(fields.length, `${key} has sliders`);
      for (const field of fields) {
        const input = dialog.locator(`aside[aria-label="Parts"] input[data-field="${field}"]`);
        await control(`move ${key} ${field}`, async () => {
          const value = await setRangeByMouse(input);
          assert.notEqual(value.before, value.after, `${key} ${field} changes with the mouse`);
        });
      }
    }

    await control('select armR for Bend', () => dialog.locator('button[data-part="armR"]').click());
    await control('bend arm', async () => { const bend = dialog.locator('input[data-field="bend0"]'); assert.ok(await bend.count()); await setRangeByMouse(bend); });
    await control('select legL for Bend', () => dialog.locator('button[data-part="legL"]').click());
    await control('bend leg', async () => { const bend = dialog.locator('input[data-field="bend0"]'); assert.ok(await bend.count()); await setRangeByMouse(bend); });

    await control('select armR for aiming', () => dialog.locator('button[data-part="armR"]').click());
    const fixesBefore = await dialog.locator('.xt-fix').count();
    await control('Whole movement drag', async () => {
      await dialog.getByRole('button', { name: 'Whole movement', exact: true }).click();
      const prior = await page.evaluate(() => JSON.stringify(window.__mdlxl.transfer().tune.parts.armR));
      await dragSelectedEndpoint(24, 14);
      await page.waitForFunction(before => JSON.stringify(window.__mdlxl.transfer()?.tune?.parts?.armR) !== before, prior);
      assert.equal(await dialog.locator('.xt-fix').count(),fixesBefore,'whole movement edits the part without adding a moment fix');
    });
    const wholeFixes = await dialog.locator('.xt-fix').count();
    await control('This moment drag', async () => {
      await dialog.getByRole('button', { name: 'This moment', exact: true }).click();
      await dragSelectedEndpoint(-18, 12);
      await page.waitForFunction(previous => document.querySelectorAll('.xt-fix').length > previous, wholeFixes);
    });
    await control('Clear fixes', async () => {
      await dialog.getByRole('button', { name: 'Clear fixes', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('.xt-fix').length === 0);
    });

    // Attach the Grunt through XFER's file picker, then choose its real Attack - 1 row.
    await stubDialogs(app, { open: gruntFile });
    await control('open Grunt donor', async () => {
      await dialog.locator('aside[aria-label="From"]').getByRole('button', {name:'Open file...'}).click();
      await dialog.locator('button[data-source^="file:"][aria-pressed="true"]').waitFor();
      await page.waitForFunction(()=>window.__mdlxl.preview(document.querySelector('section[aria-label="Donor"] .game-preview-root'))?.runtime?.native);
    });
    await control('choose Grunt Attack - 1',()=>chooseDonorAnimation('Attack - 1'));
    const mirror = dialog.locator('button[data-hotkey="transfer:mirror"]');
    if (await mirror.getAttribute('aria-pressed') === 'true') await control('align donor right with model right',()=>mirror.click());
    const gruntBytes = fs.readFileSync(gruntFile), gruntModel = parseCompatibleMdx(gruntBytes.buffer.slice(gruntBytes.byteOffset, gruntBytes.byteOffset + gruntBytes.byteLength));
    const donorSequence = gruntModel.Sequences.findIndex(item => item.Name === 'Attack - 1');
    const transferWindow = await import('../src/transfer-window.js');
    const donorRig = transferWindow.rigFor(gruntModel, donorSequence, 'both');
    const donorPose = (await import('../src/pose-ik.js')).suggestPoseRig(gruntModel, donorRig.reference.frame, Math.max(0, donorRig.reference.sequence));
    const donorView = await readView('Donor'), { ObjectLoader } = await import('three'), { projectPoseHandles } = await import('../app/pose-overlay.js');
    const donorCamera = new ObjectLoader().parse(donorView.camera); donorCamera.updateProjectionMatrix(); donorCamera.updateMatrixWorld(true);
    const donorHandle = projectPoseHandles(gruntModel, donorView.config, donorView.frame, donorView.sequence, donorCamera,
      donorView.box.width, donorView.box.height, donorView.frame, undefined, undefined, donorView.transformMode)
      .find(handle => handle.kind === 'endpoint' && handle.visible && handle.key === transferWindow.partHandle(donorRig, donorPose, 'armR')?.key);
    assert.ok(donorHandle, 'Grunt right arm endpoint is visible');
    await control('take Grunt right arm from Attack - 1', async () => {
      await page.mouse.click(donorView.box.x + donorHandle.x, donorView.box.y + donorHandle.y);
      await page.waitForFunction(() => document.querySelector('button[data-part="armR"]')?.innerText.includes('Attack - 1'));
    });
    await control('Use own motion', async () => {
      await dialog.getByRole('button', { name: 'Use own motion', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('button[data-part="armR"]')?.innerText.includes('Attack - 1'));
    });

    const feelSummary = dialog.locator('summary').filter({ hasText: /^Feel$/ });
    await control('open Feel fold', async () => { await feelSummary.click(); await dialog.locator('input[data-feel]').first().waitFor(); });
    const feelKeys = await dialog.locator('input[data-feel]').evaluateAll(nodes => [...new Set(nodes.map(node => node.dataset.feel).filter(Boolean))]);
    assert.ok(feelKeys.length, 'Feel exposes rows');
    let needsLooseFixture = false;
    for (const key of feelKeys) {
      const checkbox = dialog.locator(`input[data-feel="${key}"]`);
      if (await checkbox.isDisabled()) {
        assert.equal(await checkbox.evaluate(input=>input.closest('label.xf-check')?.title), 'This model has nothing for this.', `disabled Feel ${key} explains the missing model capability`);
        if (key === 'loose') needsLooseFixture = true;
        else assert.fail(`unexpected disabled Feel ${key} row on Footman; no alternate fixture was prepared`);
        continue;
      }
      if (!await checkbox.isChecked()) await control(`Feel ${key} on`, async () => { await checkbox.click(); assert.equal(await checkbox.isChecked(), true); });
      await control(`Feel ${key} off`, async () => { await checkbox.click(); assert.equal(await checkbox.isChecked(), false); });
    }
    // Enable the Hits row if it is independently toggled on this UI build.
    for (const key of ['hits', 'thunk', 'flinch']) {
      const checkbox = dialog.locator(`input[data-feel="${key}"]`);
      if (await checkbox.count()) {
        assert.equal(await checkbox.isDisabled(), false, `Feel ${key} can be toggled for hit controls`);
        if (!await checkbox.isChecked()) await control(`Feel ${key} on for hit controls`, async () => { await checkbox.click(); assert.equal(await checkbox.isChecked(), true); });
      }
    }
    const thunkButton = dialog.locator('button[data-hotkey="transfer:thunk-here"]');
    const flinchButton = dialog.locator('button[data-hotkey="transfer:flinch-here"]');
    let hitsBefore = await markValues();
    const hitRuler = dialog.locator('.xt-ruler');
    const seekHit = async fraction => {
      const box = await hitRuler.boundingBox(); await page.mouse.click(box.x+box.width*fraction,box.y+box.height/2);
    };
    await control('seek THUNK time',()=>seekHit(.3));
    await control('THUNK here', async () => { await thunkButton.click(); await page.waitForFunction(() => document.querySelector('[data-hit^="thunk"]')); });
    await control('seek Flinch time',()=>seekHit(.65));
    await control('Flinch here', async () => { await flinchButton.click(); await page.waitForFunction(() => document.querySelector('[data-hit^="flinch"]')); });
    const hitCount = await dialog.locator('[data-hit]').count();
    assert.ok(hitCount >= hitsBefore.length + 2, `THUNK and Flinch marks exist (${hitCount})`);
    const thunkMark = dialog.locator('[data-hit^="thunk"]').first(), oldBox = await thunkMark.boundingBox();
    await control('move THUNK hit', async () => {
      await page.mouse.move(oldBox.x + oldBox.width / 2, oldBox.y + oldBox.height / 2); await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(oldBox.x + oldBox.width / 2 + 25 * i / 8, oldBox.y + oldBox.height / 2);
      await page.mouse.up();
      await page.waitForFunction(({ selector, oldX }) => Math.abs(document.querySelector(selector)?.getBoundingClientRect().x - oldX) > 3,
        { selector: '[data-hit^="thunk"]', oldX: oldBox.x });
    });
    await control('delete THUNK hit', async () => {
      await thunkMark.click(); await page.keyboard.press('Delete');
      await page.waitForFunction(count => document.querySelectorAll('[data-hit]').length < count, hitCount);
    });
    const afterDelete = await dialog.locator('[data-hit]').count();
    await control('window Ctrl+Z restores deleted hit', async () => {
      await page.keyboard.press('Control+z'); await page.waitForFunction(count => document.querySelectorAll('[data-hit]').length === count, hitCount);
    });
    await control('window Ctrl+Y deletes hit again', async () => {
      await page.keyboard.press('Control+y'); await page.waitForFunction(count => document.querySelectorAll('[data-hit]').length === count, afterDelete);
    });

    await control('select armR before Reset part', () => dialog.locator('button[data-part="armR"]').click());
    await control('Reset part', async () => {
      await dialog.getByRole('button', { name: 'Reset part', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('button[data-part="armR"]')?.innerText.includes('Edited') === false);
    });
    await control('select armR before Save', () => dialog.locator('button[data-part="armR"]').click());
    const raise = dialog.locator('aside[aria-label="Parts"] input[data-field="offset0"]');
    await control('set right arm Raise to 45', async () => {
      await setRangeByMouse(raise, 45);
      assert.equal(Number(await raise.inputValue()), 45, 'right arm Raise field is exactly 45');
    });
    await control('close Feel before Save',()=>feelSummary.click());
    const modelSignature = () => page.evaluate(() => {
      const model = window.__mdlxl.model();
      const sequence = model.Sequences.find(clip => clip.Name === 'Attack - 1');
      const nodes = [...(model.Bones || []), ...(model.Helpers || [])].map(node => [node.ObjectId, node.Translation, node.Rotation, node.Scaling]);
      return JSON.stringify([sequence, nodes]);
    });
    const beforeSave = await modelSignature();
    await control('Save Tune', async () => {
      const save = dialog.getByRole('button', { name: 'Save', exact: true }); assert.equal(await save.isEnabled(), true);
      await save.click(); await dialog.getByText('Saved', { exact: true }).waitFor();
    });
    const afterSave = await modelSignature();
    assert.notEqual(afterSave, beforeSave, 'Save changes the editor model');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.keyboard.press('Control+z');
    await page.waitForFunction(async before => {
      const model = window.__mdlxl.model();
      const sequence = model.Sequences.find(clip => clip.Name === 'Attack - 1');
      const nodes = [...(model.Bones || []), ...(model.Helpers || [])].map(node => [node.ObjectId, node.Translation, node.Rotation, node.Scaling]);
      return JSON.stringify([sequence, nodes]) === before;
    }, beforeSave);
    assert.equal(await modelSignature(), beforeSave, 'editor Ctrl+Z reverses the saved Tune change');
    await page.keyboard.press('Control+y');
    await page.waitForFunction(async after => {
      const model = window.__mdlxl.model();
      const sequence = model.Sequences.find(clip => clip.Name === 'Attack - 1');
      const nodes = [...(model.Bones || []), ...(model.Helpers || [])].map(node => [node.ObjectId, node.Translation, node.Rotation, node.Scaling]);
      return JSON.stringify([sequence, nodes]) === after;
    }, afterSave);
    assert.equal(await modelSignature(), afterSave, 'editor Ctrl+Y reapplies the saved Tune change');
    await page.locator('button.transfer-tool').click();
    dialog = page.getByRole('dialog', { name: 'Transfer' });
    await dialog.waitFor({ timeout: 30000 });
    await dialog.locator('button[data-source="self"]').click();
    await dialog.locator('button[data-mode="tune"]').click();
    await page.waitForFunction(() => document.querySelector('button[data-mode="tune"]')?.getAttribute('aria-pressed') === 'true');
    await chooseNativeOption(dialog.locator('section[aria-label="Result"] select[aria-label="Animation in this view"]'), 'Attack - 1');
    await control('editor Ctrl+Z and Ctrl+Y verified after reopening Tune', async () => {
      assert.equal(await modelSignature(), afterSave, 'reopened editor retains the redone saved state');
    });

    for (const mode of ['retarget', 'transplant', 'tune']) await control(`switch to ${mode}`, async () => {
      await dialog.locator(`button[data-mode="${mode}"]`).click();
      await page.waitForFunction(mode => document.querySelector(`button[data-mode="${mode}"]`)?.getAttribute('aria-pressed') === 'true', mode);
    });

    // Verify the ordinary empty-preview drag turns the linked views without an overlay handle hit.
    const emptyBefore = await cameras(), view = await readView('Donor');
    const { ObjectLoader: ViewObjectLoader } = await import('three'), { projectPoseHandles: projectForEmpty } = await import('../app/pose-overlay.js');
    const camera = new ViewObjectLoader().parse(view.camera); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    const handles = projectForEmpty(model, view.config, view.frame, view.sequence, camera, view.box.width, view.box.height, view.frame);
    let point = null;
    for (let y = .18; y < .85 && !point; y += .11) for (let x = .12; x < .88 && !point; x += .11) {
      const px = view.box.width * x, py = view.box.height * y;
      if (handles.every(handle => !handle.visible || Math.hypot(handle.x - px, handle.y - py) > (handle.size || 16) + 35)) point = { x: view.box.x + px, y: view.box.y + py };
    }
    assert.ok(point, 'Donor view has an empty patch away from visible handles');
    await page.mouse.move(point.x, point.y); await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(point.x - 12 * i, point.y + 3 * i);
    await page.mouse.up();
    await page.waitForFunction(before => {
      const names = ['Donor', 'Result'];
      return names.every(name => {
        const root = document.querySelector(`[role="dialog"][aria-label="Transfer"] section[aria-label="${name}"] .game-preview-root`);
        const current = window.__mdlxl.preview(root).runtime.controls.object.quaternion.toArray();
        const prior = before.find(item => item.name === name).quaternion;
        const dot = Math.abs(current.reduce((sum, value, i) => sum + value * prior[i], 0)); return dot < .99999;
      });
    }, emptyBefore);
    results.actions.push('empty-view mouse drag turns both cameras');
    await assertNoCrash('empty-view camera drag');

    if (needsLooseFixture) {
      // The Footman has no loose suggestions; exercise that disabled row on a
      // second real model whose suggested loose bones and motion rig are present.
      await closeApp(app); app = null;
      const ghoulFile = fixturePath('transfer-ghoul');
      assert.ok(ghoulFile && fs.existsSync(ghoulFile), 'second Cloth & hair fixture exists locally');
      const ghoulBytes = fs.readFileSync(ghoulFile), ghoulModel = parseCompatibleMdx(ghoulBytes.buffer.slice(ghoulBytes.byteOffset, ghoulBytes.byteOffset + ghoulBytes.byteLength));
      const ghoulPicks = suggestFeelBones(ghoulModel), ghoulRig = motionRig(ghoulModel, 0);
      assert.ok(ghoulPicks.looseIds.length > 0, `second model suggests loose bones (${ghoulPicks.looseIds.join(', ')})`);
      assert.ok(ghoulRig.body != null && ghoulRig.legs.length > 0, 'second model has a body and motion rig');
      ({ app, page } = await launchApp({ fixture: ghoulFile, out: path.join(root, 'out', 'item9-loose'), errors, timeout: 90000, pageTimeout: 30000 }));
      page.on('console', message => {
        if (message.type() === 'error') results.consoleErrors.push({ text: message.text(), location: message.location() });
      });
      await page.waitForFunction(() => !!window.__mdlxl?.model?.(), null, { timeout: 60000 });
      await page.locator('button.transfer-tool').click();
      dialog = page.getByRole('dialog', { name: 'Transfer' }); await dialog.waitFor({ timeout: 30000 });
      await dialog.locator('button[data-mode="tune"]').click();
      await page.waitForFunction(() => document.querySelector('button[data-mode="tune"]')?.getAttribute('aria-pressed') === 'true');
      const ghoulFeel = dialog.locator('summary').filter({ hasText: /^Feel$/ });
      await ghoulFeel.click();
      const loose = dialog.locator('input[data-feel="loose"]'); await loose.waitFor();
      assert.equal(await loose.isDisabled(), false, 'Cloth & hair is enabled on the loose-bone fixture');
      await loose.click(); assert.equal(await loose.isChecked(), true, 'Cloth & hair toggles on with suggested bones');
      await loose.click(); assert.equal(await loose.isChecked(), false, 'Cloth & hair toggles off with suggested bones');
      results.actions.push('Cloth & hair on/off on Ghoul with suggested loose bones');
      await assertNoCrash('second model Cloth & hair');
      log();
    }
    log();
    assert.deepEqual(errors, [], 'item 9: zero page errors');
  } catch (error) {
    results.failure = error.stack || String(error);
    results.actionAtFailure = results.currentAction || null;
    results.selectionIntentAtFailure = results.intendedPartKey || null;
    try {
      results.domAtFailure = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"][aria-label="Transfer"]');
        const boundary = document.querySelector('[role="alert"], [data-error-boundary], .error-boundary');
        return {
          mode: dialog?.querySelector('button[data-mode][aria-pressed="true"]')?.dataset.mode || null,
          selectedParts: [...(dialog?.querySelectorAll('button[data-part]') || [])].map(button => ({ key: button.dataset.part, pressed: button.getAttribute('aria-pressed'), text: button.innerText.trim() })),
          feel: [...(dialog?.querySelectorAll('input[data-feel]') || [])].map(input => ({ key: input.dataset.feel, checked: input.checked, disabled: input.disabled, title: input.closest('label.xf-check')?.title || input.title })),
          boundary: boundary?.innerText || null,
          bodyText: (document.body?.innerText || '').slice(0, 4000),
        };
      });
    } catch (snapshotError) {
      results.domAtFailure = { snapshotError: snapshotError.message };
    }
    log();
    process.exitCode = 1;
  } finally {
    if (app) await closeApp(app);
  }
})().catch(error => {
  results.failure = error.stack || String(error); log(); process.exitCode = 1;
});
