const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { appTarget, bundleHashes, launchApp, closeApp, stubDialogs } = require('./helpers/app.cjs');
const { fixturePath } = require('./helpers/fixtures.cjs');

const out = process.env.MDLXL_MODEL_MAKER_QA || path.resolve('out/model-maker');
const stageSelector = '.model-maker-stage';

function preview() {
  const selector = '.model-maker-stage .viewport';
  const runtime = findFiberState(selector, value => value?.camera?.quaternion && value?.entries, { current: true });
  const position = runtime?.entries[0]?.geometry?.attributes?.position;
  if (!position) return null;
  return {
    positions: Array.from(position.array),
    positionVersion: position.version,
    camera: [...runtime.camera.quaternion.toArray(), ...runtime.camera.position.toArray(), runtime.camera.zoom, ...runtime.controls.target.toArray()],
  };
}

async function result(page, read, condition, message) {
  const deadline = Date.now() + 5000;
  let value;
  do {
    value = await page.evaluate(read);
    if (value && condition(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  assert.fail(message + '; observed ' + JSON.stringify(value && { ...value, positions: value.positions?.length }));
}

async function settledPreview(page) {
  let previous;
  return result(page, preview, value => {
    const stable = previous?.positionVersion === value.positionVersion && !difference(previous.positions, value.positions);
    previous = value;
    return stable;
  }, 'Position buffer did not settle');
}

function makerLayout() {
  const shell = document.querySelector('.model-maker-window');
  if (!shell) return null;
  const rect = selector => shell.querySelector(selector).getBoundingClientRect();
  const bounds = shell.getBoundingClientRect();
  const detail = rect('.model-maker-detail'), stage = rect('.model-maker-stage'), footer = rect('.model-maker-footer');
  const columns = getComputedStyle(shell.querySelector('.model-maker-body')).gridTemplateColumns.split(' ').map(parseFloat);
  return { width: innerWidth, shellWidth: bounds.width, height: bounds.height, stageHeight: stage.height, columns,
    topGap: stage.top - detail.bottom, bottomGap: footer.top - stage.bottom, footerGap: bounds.bottom - footer.bottom };
}

async function checkLayout(app, page) {
  function assertLayout(layout, left, right) {
    assert.deepEqual([layout.shellWidth, layout.height], [Math.min(1140, layout.width - 32), 740],
      'Model Maker uses the FX shell dimensions');
    assert.equal(layout.columns.length, 3, JSON.stringify(layout));
    assert.deepEqual([layout.columns[0], layout.columns[2]], [left, right], 'Docked side columns');
    assert.ok(layout.footerGap >= 0 && layout.footerGap <= 8, 'Footer does not meet the window bottom: ' + JSON.stringify(layout));
    assert.ok(layout.topGap >= 0 && layout.topGap <= 12 && layout.bottomGap >= 0 && layout.bottomGap <= 12 &&
      layout.stageHeight > layout.height * 0.65, 'Stage does not fill the space between Detail and footer: ' + JSON.stringify(layout));
  }
  const normal = await page.evaluate(makerLayout);
  assertLayout(normal, 190, 230);
  const original = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  const resize = bounds => app.evaluate(({ BrowserWindow }, dimensions) =>
    BrowserWindow.getAllWindows()[0].setBounds(dimensions), bounds);
  let narrow;
  try {
    await resize({ ...original, width: original.width - (normal.width - 960) });
    narrow = await result(page, makerLayout, value => value.width <= 1000 && value.columns[0] === 160,
      'Narrow Model Maker grid did not reflow');
    assertLayout(narrow, 160, 205);
  } finally {
    await resize(original);
  }
  const restored = await result(page, makerLayout, value => value.width > 1000 && value.columns[0] === 190,
    'Model Maker grid did not restore after widening');
  assertLayout(restored, 190, 230);
  const restoredBounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.deepEqual(restoredBounds, original, 'The Electron window restores its original outer bounds');
  return { normal, narrow, restored };
}

async function click(page, locator) {
  await locator.waitFor();
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  assert.ok(box?.width && box?.height);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  assert.ok(await locator.evaluate((element, { x, y }) => element.contains(document.elementFromPoint(x, y)), { x, y }),
    'Click target is covered: ' + (await locator.getAttribute('aria-label') || await locator.textContent()));
  await page.mouse.click(x, y);
}

function activeDocument() {
  const session = window.__mdlxl.session(), doc = session?.doc;
  if (!doc) return null;
  return { name: doc.name, path: session.path, dirty: doc.dirty,
    materials: doc.model.Materials.length, geosets: doc.model.Geosets.map(geoset =>
      ({ clay: geoset._ForgeItem, material: geoset.MaterialID, positions: Array.from(geoset.Vertices) })) };
}

const difference = (a, b) => a.length !== b.length || a.some((value, index) => value !== b[index]);

async function main() {
  const target = appTarget();
  assert.ok(target.packaged, 'Set MDLXL_TEST_EXE or MDLXL_SUITE_PKG to the packaged build.');
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  console.log(JSON.stringify({ executable: target.executablePath, ...bundleHashes(target) }));
  const { app, page, errors } = await launchApp({ out, target });
  const fixture = process.env.MDLXL_MODEL_MAKER_FIXTURE || fixturePath('footman');
  const maker = page.locator('.model-maker-window');
  const dock = page.locator('button[data-hotkey="modelMaker"]');
  const tabs = page.locator('.model-tabs [role="tab"]');
  const action = id => maker.locator(`[data-hotkey="model-maker:${id}"]`);
  try {
    await page.locator('.classic-app canvas').first().waitFor();
    assert.equal(await dock.count(), 1, 'Model Maker is missing from the module dock');
    assert.equal(await page.evaluate(() => window.__mdlxl.document()), null);
    await click(page, dock);
    await maker.waitFor();
    assert.equal(await tabs.count(), 0, 'Model Maker opens with no model');
    console.log('PASS stage and footer layout ' + JSON.stringify(await checkLayout(app, page)));
    await click(page, action('cancel'));
    await maker.waitFor({ state: 'hidden' });
    console.log('PASS dock and Cancel with no document');
    const diskBytes = fs.readFileSync(fixture);
    await stubDialogs(app, { open: fixture });
    await page.keyboard.press('Control+o');
    const earlierTab = page.getByRole('tab', { name: path.basename(fixture), exact: true });
    await earlierTab.waitFor();
    const earlierBytes = () => page.evaluate(() => Array.from(new Uint8Array(window.__mdlxl.document().serialize('mdx'))));
    const earlier = await earlierBytes();
    await click(page, dock);
    const initial = await result(page, preview, () => true, 'Clay preview did not start');
    const stage = await page.locator(stageSelector + ' canvas').boundingBox();
    await page.mouse.move(stage.x + 22, stage.y + 35);
    await page.mouse.down();
    await page.mouse.move(stage.x + 104, stage.y + 91, { steps: 9 });
    await page.mouse.up();
    const rotated = await result(page, preview, value => difference(value.camera.slice(0, 4), initial.camera.slice(0, 4)), 'Real camera drag did not rotate');
    let current = rotated;
    const expectChange = async (label, condition = () => true) => {
      const expected = await result(page, preview, value => difference(value.positions, current.positions) && condition(value),
        label + ' did not change the live clay geometry');
      assert.deepEqual(expected.camera, rotated.camera, label + ' moved the camera');
      current = expected;
    };
    for (const [detail, vertices] of [['low', 194], ['high', 310], ['medium', 252]]) {
      await click(page, action('detail-' + detail));
      await expectChange(detail, value => value.positions.length === vertices * 3);
    }
    const ids = prefix => maker.locator(`[data-hotkey^="model-maker:${prefix}"]`)
      .evaluateAll(elements => elements.map(element => element.dataset.hotkey.split(':')[1]));
    const molds = await ids('mold-');
    assert.equal(molds.length, 11);
    for (const id of [...molds.slice(1), molds[0]]) {
      await click(page, action(id));
      await expectChange(id);
    }
    const parts = await ids('part-');
    assert.equal(parts.length, 12);
    let sliders = 0;
    for (const id of parts) {
      await click(page, action(id));
      assert.deepEqual((await page.evaluate(preview)).camera, rotated.camera, id + ' moved the camera');
      const ranges = maker.getByRole('slider');
      const count = await ranges.count();
      assert.ok(count, id + ' shows no sliders');
      for (let index = 0; index < count; index++) {
        const range = ranges.nth(index);
        const label = id + ' / ' + await range.getAttribute('aria-label');
        const read = () => range.evaluate(input => ({ value: input.valueAsNumber, min: +input.min, max: +input.max, step: +input.step }));
        const previous = await read();
        await range.scrollIntoViewIfNeeded();
        const box = await range.boundingBox();
        const drag = box.width * ((previous.value - previous.min) / (previous.max - previous.min));
        await page.mouse.move(box.x + Math.max(5, Math.min(box.width - 5, drag)), box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * (drag < box.width / 2 ? 0.7 : 0.3), box.y + box.height / 2, { steps: 5 });
        let held;
        try {
          const dragged = await read();
          assert.notEqual(dragged.value, previous.value, label + ' drag did not move value');
          await expectChange(label + ' live drag');
          held = await settledPreview(page);
        } finally {
          await page.mouse.up();
        }
        const released = await settledPreview(page);
        assert.equal(released.positionVersion, held.positionVersion, label + ' uploaded unchanged positions on release');
        assert.ok(!difference(released.positions, held.positions), label + ' changed the settled positions on release');
        assert.deepEqual(released.camera, rotated.camera, label + ' release moved the camera');
        const field = range.locator('..');
        for (const [direction, sign] of [['up', 1], ['down', -1]]) {
          const value = (await read()).value;
          await click(page, field.locator('.range-step-' + direction));
          assert.ok(Math.abs((await read()).value - value - sign * previous.step) < 1e-6,
            label + ' ' + direction + ' did not advance one step');
          await expectChange(label + ' ' + direction);
        }
        sliders++;
      }
    }
    assert.equal(sliders, 42, 'Every Phase 1 field must be exercised');
    const replace = page.getByRole('dialog', { name: 'Replace the current body?', exact: true });
    await click(page, action(molds[1]));
    await replace.waitFor();
    await click(page, replace.getByRole('button', { name: 'Cancel', exact: true }));
    await replace.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(preview), current, 'Declining replacement changed the body');
    await click(page, action(molds[1]));
    await replace.waitFor();
    await click(page, replace.getByRole('button', { name: 'Close Replace the current body?', exact: true }));
    await replace.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(preview), current, 'Closing replacement changed the body');
    await click(page, action(molds[1]));
    await replace.waitFor();
    await click(page, replace.getByRole('button', { name: 'OK', exact: true }));
    await replace.waitFor({ state: 'hidden' });
    await expectChange('Confirmed replacement');
    await click(page, action('detail-high'));
    await expectChange('Detail before closing');
    await click(page, action('part-body'));
    await click(page, maker.getByRole('button', { name: 'One step up Height', exact: true }));
    await expectChange('Height edit before closing');
    const kept = current.positions;
    await click(page, maker.getByRole('button', { name: 'Close Model Maker', exact: true }));
    await maker.waitFor({ state: 'hidden' });
    await click(page, dock);
    const afterClose = await result(page, preview, () => true, 'Preview did not reopen after title-bar Close');
    assert.ok(!difference(afterClose.positions, kept), 'Title-bar Close lost the recipe');
    await click(page, action('cancel'));
    await maker.waitFor({ state: 'hidden' });
    assert.equal(await tabs.count(), 1, 'Cancel created a model');
    await click(page, dock);
    const reopened = await result(page, preview, () => true, 'Preview did not reopen');
    assert.ok(!difference(reopened.positions, kept), 'Close and reopen lost the recipe');
    await page.screenshot({ path: path.join(out, 'model-maker-stage.png') });
    await click(page, action('create'));
    await maker.waitFor({ state: 'hidden' });
    const created = await result(page, activeDocument, value => / body\.mdx$/i.test(value.name), 'Create did not activate a body model');
    assert.equal(await tabs.count(), 2);
    assert.ok(created.dirty && !created.path, 'Created tab must be untitled on disk and dirty');
    assert.equal(created.materials, 0);
    assert.equal(created.geosets.length, 1);
    assert.equal(created.geosets[0].material, -1);
    assert.ok(created.geosets[0].clay, 'Created geoset lacks Forge clay');
    assert.ok(!difference(created.geosets[0].positions, kept), 'Created body differs from the stage');
    await click(page, earlierTab);
    assert.deepEqual(await earlierBytes(), earlier, 'Earlier model tab bytes changed');
    assert.deepEqual(fs.readFileSync(fixture), diskBytes, 'Earlier file bytes changed');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ pass: 1, fail: 0, skip: 0, molds: molds.length, details: 3, parts: parts.length, sliderDrags: sliders, releasesWithoutReupload: sliders, sliderSteps: sliders * 2, beforeQuaternion: initial.camera.slice(0, 4), afterQuaternion: rotated.camera.slice(0, 4) }));
  } finally {
    await closeApp(app);
  }
  const startup = await launchApp({ fixture, out, target });
  try {
    await startup.page.getByRole('tab', { name: path.basename(fixture), exact: true }).waitFor();
    assert.equal(await startup.page.evaluate(() => window.__mdlxl.session()?.path), fixture);
    assert.deepEqual(startup.errors, []);
    console.log('PASS packaged command-line Footman startup');
  } finally {
    await closeApp(startup.app);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
