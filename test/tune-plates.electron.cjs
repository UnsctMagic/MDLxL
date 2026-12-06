// XFER Tune plates with the real mouse in a packaged build (run hidden via scripts/hidden-run.ps1, MDLXL_TEST_EXE set).
// The Northener's shoulder guard: listed under Left arm, double-clicked on the model with Handles off, its dot dragged
// (Whole movement), Save rewrites only that bone in that animation, and the editor's Ctrl+Z brings the old one back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchApp, closeApp } = require('./helpers/app.cjs');
const { fixturePath } = require('./helpers/fixtures.cjs');

const modelFile = fixturePath('tune-plates-northener');
const out = path.resolve('out', 'tune-plates-electron');
const results = { actions: [], errors: [], consoleErrors: [] };
const log = () => { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(results, null, 2)); };
let app, page, dialog, model;

const waitBuilt = () => page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some(el => /Building…/.test(el.textContent)));
const step = async (label, action) => { results.current = label; await action(); await waitBuilt(); assert.deepEqual(results.errors, [], label + ': no page errors'); results.actions.push(label); results.current = null; log(); };

async function readResult() {
  return page.evaluate(() => {
    const root = document.querySelector('[role="dialog"][aria-label="Transfer"] section[aria-label="Result"] .game-preview-root');
    const preview = window.__mdlxl.preview(root), canvas = root.querySelector('canvas'), box = canvas.getBoundingClientRect();
    return { config: preview.props.poseConfig, liveTracks: preview.props.liveNodeTracks || [], camera: preview.runtime.controls.object.toJSON(),
      frame: preview.runtime.native.getFrame(), sequence: preview.props.sequenceIndex, transformMode: preview.props.transformMode,
      box: { x: box.x, y: box.y, width: canvas.clientWidth, height: canvas.clientHeight } };
  });
}
async function cameraOf(view) {
  const { ObjectLoader } = await import('three');
  const camera = new ObjectLoader().parse(view.camera); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  return camera;
}
// The screen point of the plate vertex nearest the camera, as the result view shows it now.
async function plateScreenPoint(boneName) {
  const view = await readResult(), camera = await cameraOf(view);
  const { Vector3 } = await import('three'), { sampleNodeMatrices, allNodes } = await import('../src/animation.js'), { withNodeTracks } = await import('../src/transfer-window.js');
  const shown = withNodeTracks(model, view.liveTracks), bone = allNodes(model).find(node => node.Name === boneName).ObjectId;
  const matrix = sampleNodeMatrices(shown, view.frame, view.sequence).get(bone);
  let best = null;
  for (const geoset of model.Geosets) geoset.VertexGroup.forEach((group, v) => {
    const ids = [...geoset.Groups[group]];
    if (ids.length !== 1 || ids[0] !== bone) return;
    const world = new Vector3(geoset.Vertices[v * 3], geoset.Vertices[v * 3 + 1], geoset.Vertices[v * 3 + 2]).applyMatrix4(matrix), depth = world.distanceTo(camera.position);
    if (!best || depth < best.depth) best = { world, depth };
  });
  const screen = best.world.clone().project(camera);
  return { x: view.box.x + (screen.x + 1) * view.box.width / 2, y: view.box.y + (1 - screen.y) * view.box.height / 2 };
}
async function dotHandle(id) {
  const view = await readResult(), camera = await cameraOf(view);
  const { projectPoseHandles } = await import('../app/pose-overlay.js'), { withNodeTracks } = await import('../src/transfer-window.js');
  const handles = projectPoseHandles(withNodeTracks(model, view.liveTracks), view.config, view.frame, view.sequence, camera, view.box.width, view.box.height, view.frame, undefined, undefined, view.transformMode);
  return { dot: handles.find(handle => handle.dot && handle.id === id && handle.visible), handles, box: view.box };
}
const signature = () => page.evaluate(() => {
  const model = window.__mdlxl.model(), nodes = [...(model.Bones || []), ...(model.Helpers || [])];
  return Object.fromEntries(nodes.map(node => [node.Name, JSON.stringify([node.Translation, node.Rotation, node.Scaling])]));
});

(async () => {
  const bytes = fs.readFileSync(modelFile), { parseCompatibleMdx } = await import('../src/mdx-compatibility.js');
  model = parseCompatibleMdx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  try {
    ({ app, page } = await launchApp({ fixture: modelFile, out, errors: results.errors, timeout: 90000, pageTimeout: 30000 }));
    page.on('console', message => { if (message.type() === 'error') results.consoleErrors.push(message.text()); });
    await page.waitForFunction(() => !!window.__mdlxl?.model?.(), null, { timeout: 60000 });
    await page.locator('button.transfer-tool').click();
    dialog = page.getByRole('dialog', { name: 'Transfer' });
    await dialog.waitFor({ timeout: 30000 });
    await step('open Tune', async () => {
      await dialog.locator('button[data-mode="tune"]').click();
      await page.waitForFunction(() => document.querySelector('button[data-mode="tune"]')?.getAttribute('aria-pressed') === 'true');
    });

    await step('plates are listed under their limbs', async () => {
      const rows = await dialog.locator('[aria-label="Parts list"] button[data-part]').evaluateAll(list => list.map(button => [button.dataset.part, button.innerText.trim()]));
      const keys = rows.map(([key]) => key), text = Object.fromEntries(rows);
      assert.equal(text['armL.plate1'], 'ShoulderGuard_L');
      assert.equal(keys.indexOf('armL.plate1'), keys.indexOf('armL') + 1, 'Left arm, then its shoulder guard');
      assert.ok(/HipPlate_R/.test(Object.values(text).join(' ')), 'hip plates are listed');
      assert.ok(!keys.some(key => /plate/.test(key) && /Cape|Weapon|Shield/.test(text[key])), 'cape, weapon and shield are no plates');
    });

    await dialog.screenshot({ path: path.join(out, 'tune-plates-dots.png') });
    // Hold the moment still, then hide the handles so the double-click lands on the plate itself.
    const pause = dialog.locator('section[aria-label="Result"] button').filter({ hasText: /^Pause$/ });
    if (await pause.count()) await step('pause', () => pause.first().click());
    await step('Handles off', () => dialog.locator('section[aria-label="Result"] button[data-hotkey="transfer:handles"]').click());
    await step('double-click the left shoulder guard', async () => {
      const point = await plateScreenPoint('ShoulderGuard_L');
      await page.mouse.dblclick(point.x, point.y);
      await page.waitForFunction(() => document.querySelector('[role="dialog"][aria-label="Transfer"] button[data-part="armL.plate1"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
    });
    const guard = model.Bones.find(node => node.Name === 'ShoulderGuard_L').ObjectId;
    await step('its dot shows and the parts below hold Raise, Turn, Roll and the drag scope', async () => {
      const { dot } = await dotHandle(guard);
      assert.ok(dot, 'the shoulder guard has a visible dot');
      const controls = dialog.locator('aside[aria-label="Parts"] .xf-part-controls');
      for (const field of ['offset0', 'offset1', 'offset2', 'motion']) assert.equal(await controls.locator(`input[data-field="${field}"]`).count(), 1, field);
      await controls.getByRole('button', { name: 'Whole movement' }).click();
    });

    await dialog.screenshot({ path: path.join(out, 'tune-plate-selected.png') });
    const before = await signature();
    await step('drag the dot up', async () => {
      const { dot, box } = await dotHandle(guard), x = box.x + dot.x, y = box.y + dot.y;
      await page.mouse.move(x, y); await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(x + 2 * i, y - 5 * i);
      await page.mouse.up();
      const values = await Promise.all(['offset0', 'offset1', 'offset2'].map(field => dialog.locator(`aside[aria-label="Parts"] input[data-field="${field}"]`).inputValue()));
      results.dragged = values;
      assert.ok(values.some(value => Number(value) !== 0), 'the drag turned the plate: ' + values.join(', '));
    });
    const controls = dialog.locator('aside[aria-label="Parts"]');
    await step('This moment drag adds a fix, Clear fixes removes it', async () => {
      await controls.getByRole('button', { name: 'This moment' }).click();
      const { dot, box } = await dotHandle(guard), x = box.x + dot.x, y = box.y + dot.y;
      await page.mouse.move(x, y); await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(x - 3 * i, y - 2 * i);
      await page.mouse.up(); await waitBuilt();
      const clear = controls.getByRole('button', { name: 'Clear fixes' });
      await clear.waitFor({ timeout: 10000 });
      await clear.click();
      await clear.waitFor({ state: 'detached', timeout: 10000 });
      await controls.getByRole('button', { name: 'Whole movement' }).click();
    });
    await step('Copy to the other side marks the right shoulder guard edited', async () => {
      await controls.getByRole('button', { name: 'Copy to the other side' }).click();
      await page.waitForFunction(() => /Edited/.test(document.querySelector('[role="dialog"][aria-label="Transfer"] button[data-part="armR.plate1"]')?.innerText || ''));
    });
    for (const field of ['motion', 'sync']) await step(`${field} slider on the plate`, async () => {
      const input = controls.locator(`input[data-field="${field}"]`), before = Number(await input.inputValue()), box = await input.boundingBox();
      await page.mouse.click(box.x + box.width * (field === 'motion' ? .5 : .75), box.y + box.height / 2);
      await page.waitForFunction(({ field, before }) => Number(document.querySelector(`aside[aria-label="Parts"] input[data-field="${field}"]`)?.value) !== before, { field, before });
    });
    await step('Reset part clears the right shoulder guard', async () => {
      await dialog.locator('button[data-part="armR.plate1"]').click();
      await controls.getByRole('button', { name: 'Reset part' }).click();
      await page.waitForFunction(() => !/Edited/.test(document.querySelector('[role="dialog"][aria-label="Transfer"] button[data-part="armR.plate1"]')?.innerText || ''));
    });
    await step('a hip plate row selects it', async () => {
      await dialog.locator('button[data-part="legR.plate1"]').click();
      await page.waitForFunction(() => document.querySelector('[role="dialog"][aria-label="Transfer"] button[data-part="legR.plate1"]')?.getAttribute('aria-pressed') === 'true');
      await dialog.locator('button[data-part="armL.plate1"]').click();
    });
    await step('Save writes only the shoulder guard', async () => {
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await dialog.getByText('Saved', { exact: true }).waitFor();
      const after = await signature(), changed = Object.keys(after).filter(name => after[name] !== before[name]);
      assert.deepEqual(changed, ['ShoulderGuard_L']);
    });
    await step('Ctrl+Z brings the old animation back', async () => {
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await page.keyboard.press('Control+z');
      await page.waitForFunction(old => { const node = window.__mdlxl.model().Bones.find(bone => bone.Name === 'ShoulderGuard_L'); return JSON.stringify([node.Translation, node.Rotation, node.Scaling]) === old; }, before.ShoulderGuard_L, { timeout: 10000 });
      const after = await signature();
      assert.equal(after.ShoulderGuard_L, before.ShoulderGuard_L);
    });
    assert.deepEqual(results.errors, [], 'zero page errors');
    results.passed = true; log();
  } catch (error) {
    results.failure = error.stack || String(error); log(); process.exitCode = 1;
  } finally {
    if (app) await closeApp(app);
  }
})();
