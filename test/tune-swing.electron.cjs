// XFER Tune Swing with the real mouse in a packaged build (run hidden via scripts/hidden-run.ps1, MDLXL_TEST_EXE set).
// BazokaGuy's flail: choose Swing, double-click a ball and a chain link on the model, mark them Ball and Chain, use
// every slider (drag and its − / +), the None button and the whole-result Swing slider; Save rewrites only the
// marked bones in that animation and keeps the marks (owner, 8 Dec), a change saves again on the same bones, and
// the editor's Ctrl+Z brings the old one back. Zero page errors throughout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchApp, closeApp } = require('./helpers/app.cjs');
const { fixturePath } = require('./helpers/fixtures.cjs');

const modelFile = fixturePath('tune-swing-bazoka');
const out = path.resolve('out', 'tune-swing-electron');
const results = { actions: [], errors: [], consoleErrors: [] };
const log = () => { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(results, null, 2)); };
let app, page, dialog, model;

const waitBuilt = () => page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some(el => /Building…/.test(el.textContent)));
const step = async (label, action) => { results.current = label; await action(); await waitBuilt(); assert.deepEqual(results.errors, [], label + ': no page errors'); results.actions.push(label); results.current = null; log(); };

async function readResult() {
  return page.evaluate(() => {
    const root = document.querySelector('[role="dialog"][aria-label="Transfer"] section[aria-label="Result"] .game-preview-root');
    const preview = window.__mdlxl.preview(root), canvas = root.querySelector('canvas'), box = canvas.getBoundingClientRect();
    return { config: preview.props.poseConfig, transformMode: preview.props.transformMode, liveTracks: preview.props.liveNodeTracks || [], camera: preview.runtime.controls.object.toJSON(), frame: preview.runtime.native.getFrame(),
      sequence: preview.props.sequenceIndex, box: { x: box.x, y: box.y, width: canvas.clientWidth, height: canvas.clientHeight } };
  });
}
// The screen point of the middle of the bone's own skin, as the result view shows it now.
async function boneScreenPoint(boneName) {
  const view = await readResult(), { ObjectLoader, Vector3 } = await import('three');
  const camera = new ObjectLoader().parse(view.camera); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  const { sampleNodeMatrices, allNodes } = await import('../src/animation.js'), { withNodeTracks } = await import('../src/transfer-window.js');
  const shown = withNodeTracks(model, view.liveTracks), bone = allNodes(model).find(node => node.Name === boneName).ObjectId;
  const matrix = sampleNodeMatrices(shown, view.frame, view.sequence).get(bone);
  // The middle of the bone's own skin: a thin chain link's nearest vertex sits on its outline.
  const sum = new Vector3();
  let count = 0;
  for (const geoset of model.Geosets) geoset.VertexGroup.forEach((group, v) => {
    const ids = [...geoset.Groups[group]];
    if (ids.length !== 1 || ids[0] !== bone) return;
    sum.add(new Vector3(geoset.Vertices[v * 3], geoset.Vertices[v * 3 + 1], geoset.Vertices[v * 3 + 2])); count++;
  });
  const best = { world: sum.divideScalar(count).applyMatrix4(matrix) };
  const screen = best.world.clone().project(camera);
  return { x: view.box.x + (screen.x + 1) * view.box.width / 2, y: view.box.y + (1 - screen.y) * view.box.height / 2 };
}
// A swing bone's dot on the result view, where the app draws it now.
async function dotPoint(id) {
  const view = await readResult(), { ObjectLoader } = await import('three');
  const camera = new ObjectLoader().parse(view.camera); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  const { projectPoseHandles } = await import('../app/pose-overlay.js'), { withNodeTracks } = await import('../src/transfer-window.js');
  const handles = projectPoseHandles(withNodeTracks(model, view.liveTracks), view.config, view.frame, view.sequence, camera, view.box.width, view.box.height, view.frame, undefined, undefined, view.transformMode);
  const dot = handles.find(handle => handle.dot && handle.id === id && handle.visible);
  results.dotsAt = handles.filter(handle => handle.dot).map(handle => [handle.id, Math.round(handle.x), Math.round(handle.y), handle.visible]);
  return dot && { x: view.box.x + dot.x, y: view.box.y + dot.y, count: handles.filter(handle => handle.dot).length };
}
const signature = () => page.evaluate(() => {
  const model = window.__mdlxl.model(), nodes = [...(model.Bones || []), ...(model.Helpers || [])];
  return Object.fromEntries(nodes.map(node => [node.Name, JSON.stringify([node.Translation, node.Rotation, node.Scaling])]));
});
const pressed = selector => page.waitForFunction(s => document.querySelector(`[role="dialog"][aria-label="Transfer"] ${s}`)?.getAttribute('aria-pressed') === 'true', selector, { timeout: 10000 });

(async () => {
  const bytes = fs.readFileSync(modelFile), { parseCompatibleMdx } = await import('../src/mdx-compatibility.js');
  model = parseCompatibleMdx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const idOf = name => [...model.Bones, ...(model.Helpers || [])].find(node => node.Name === name).ObjectId;
  try {
    ({ app, page } = await launchApp({ fixture: modelFile, out, errors: results.errors, timeout: 90000, pageTimeout: 30000 }));
    page.on('console', message => { if (message.type() === 'error') results.consoleErrors.push(message.text()); });
    await page.waitForFunction(() => !!window.__mdlxl?.model?.(), null, { timeout: 60000 });
    await page.locator('button.transfer-tool').click();
    dialog = page.getByRole('dialog', { name: 'Transfer' });
    await dialog.waitFor({ timeout: 30000 });
    await step('open Tune', async () => {
      await dialog.locator('button[data-mode="tune"]').click();
      await pressed('button[data-mode="tune"]');
      // An attack: with Keep my pose on, a gentle idle such as Stand gives the flail no swing to save.
      const menu = dialog.locator('section[aria-label="Result"] select.xs-animation');
      await menu.selectOption(await menu.locator('option', { hasText: /^Attack - 1$/ }).getAttribute('value'));
    });
    const controls = dialog.locator('aside[aria-label="Parts"]');
    await step('Swing row at the end of the parts list', async () => {
      const keys = await dialog.locator('[aria-label="Parts list"] button[data-part]').evaluateAll(list => list.map(button => button.dataset.part));
      assert.equal(keys.at(-1), 'swing', 'Swing is last: ' + keys.join(', '));
      await dialog.locator('button[data-part="swing"]').click();
      await pressed('button[data-part="swing"]');
      assert.equal(await controls.locator('input[data-field="swing"]').count(), 1, 'the whole-result Swing slider');
    });
    // Both views play on one clock: one Pause holds the moment still for the double-clicks.
    await step('pause', async () => {
      await dialog.getByRole('button', { name: 'Pause', exact: true }).last().click();
      await dialog.getByRole('button', { name: 'Play', exact: true }).first().waitFor({ timeout: 10000 });
    });
    await step('Handles off', () => dialog.locator('section[aria-label="Result"] button[data-hotkey="transfer:handles"]').click());
    await dialog.screenshot({ path: path.join(out, 'tune-swing-row.png') });

    const before = await signature();
    await step('double-click the first ball picks that bone', async () => {
      const point = await boneScreenPoint('Flail_Ball1');
      await page.mouse.dblclick(point.x, point.y);
      await pressed(`button[data-part="swing:${idOf('Flail_Ball1')}"]`);
    });
    await step('mark it Ball: Weight, Size, Overlap and Bounce appear', async () => {
      await controls.locator('button[data-swing-kind="ball"]').click();
      await pressed('button[data-swing-kind="ball"]');
      for (const field of ['weight', 'size', 'overlap', 'bounce']) assert.equal(await controls.locator(`input[data-field="${field}"]`).count(), 1, field);
      await page.waitForFunction(id => /Ball/.test(document.querySelector(`[role="dialog"][aria-label="Transfer"] button[data-part="swing:${id}"]`)?.innerText || ''), idOf('Flail_Ball1'));
    });
    for (const field of ['weight', 'size', 'overlap', 'bounce']) await step(`${field}: click the slider, then + and −`, async () => {
      const input = controls.locator(`input[data-field="${field}"]`), start = Number(await input.inputValue()), box = await input.boundingBox();
      const [min, max] = [Number(await input.getAttribute('min')), Number(await input.getAttribute('max'))];
      await page.mouse.click(box.x + box.width * ((start - min) / (max - min) > .5 ? .2 : .8), box.y + box.height / 2);
      await page.waitForFunction(({ field, start }) => Number(document.querySelector(`aside[aria-label="Parts"] input[data-field="${field}"]`)?.value) !== start, { field, start });
      const moved = Number(await input.inputValue()), row = input.locator('xpath=ancestor::div[contains(@class,"xf-slider")]');
      await row.locator('button.range-step-down').click();
      await page.waitForFunction(({ field, moved }) => Number(document.querySelector(`aside[aria-label="Parts"] input[data-field="${field}"]`)?.value) < moved, { field, moved });
      // Weight moves in half steps (owner, 8 Dec: "theres no fine controls"), and the label shows the half.
      if (field === 'weight') { assert.equal(Number(await input.inputValue()), moved - 0.5); assert.ok((await row.innerText()).includes(String(moved - 0.5)), `label shows ${moved - 0.5}`); }
      await row.locator('button.range-step-up').click();
    });
    await dialog.screenshot({ path: path.join(out, 'tune-swing-ball.png') });
    await step('Mark its chain marks both links the ball hangs from', async () => {
      await controls.getByRole('button', { name: 'Mark its chain' }).click();
      for (const name of ['Flail_Chain1_1', 'Flail_Chain1_2']) await page.waitForFunction(id => /Chain/.test(document.querySelector(`[role="dialog"][aria-label="Transfer"] button[data-part="swing:${id}"]`)?.innerText || ''), idOf(name));
    });
    // Owner, 8 Dec: "Hide handles should hide the dots".
    await step('Handles off hides the swing dots; on shows them again', async () => {
      const handles = dialog.locator('section[aria-label="Result"] button[data-hotkey="transfer:handles"]');
      assert.equal(await handles.getAttribute('aria-pressed'), 'false');
      assert.equal((await readResult()).config.dots?.length || 0, 0, 'no dots while Handles is off');
      await handles.click();
      await page.waitForFunction(() => document.querySelector('[role="dialog"][aria-label="Transfer"] section[aria-label="Result"] button[data-hotkey="transfer:handles"]')?.getAttribute('aria-pressed') === 'true');
      assert.ok((await readResult()).config.dots?.length > 0, 'dots back with Handles on');
    });
    await step('every chain link has a dot; clicking each picks it', async () => {
      results.dots = [];
      for (const name of ['Flail_Chain1_1', 'Flail_Chain1_2', 'Flail_Chain2_1', 'Flail_Chain2_2', 'Flail_Chain3_1', 'Flail_Chain3_2', 'Flail_Ball2', 'Flail_Ball3', 'Cape_2', 'BackSkirt_1']) {
        const point = await dotPoint(idOf(name));
        assert.ok(point, name + ' has a visible dot');
        // Dots on top of each other: each click on the same spot picks the next one there.
        const wanted = `[role="dialog"][aria-label="Transfer"] button[data-part="swing:${idOf(name)}"]`;
        for (let i = 0; i < 6 && await page.evaluate(s => document.querySelector(s)?.getAttribute('aria-pressed') !== 'true', wanted); i++) {
          await page.mouse.click(point.x, point.y); await page.waitForTimeout(250);
        }
        try { await pressed(`button[data-part="swing:${idOf(name)}"]`); } catch (error) {
          results.dotMiss = { name, point, others: results.dotsAt, picked: await dialog.locator('[aria-label="Parts list"] button[aria-pressed="true"]').evaluateAll(list => list.map(b => b.dataset.part)) };
          await dialog.screenshot({ path: path.join(out, 'tune-swing-dot-miss.png') }); throw error;
        }
        results.dots.push(name);
      }
    });
    await dialog.screenshot({ path: path.join(out, 'tune-swing-dots.png') });
    const link = 'Flail_Chain2_2';
    await step('a link picked by its dot is marked Chain: Slack appears', async () => {
      const point = await dotPoint(idOf(link));
      await page.mouse.click(point.x, point.y);
      await pressed(`button[data-part="swing:${idOf(link)}"]`);
      await controls.locator('button[data-swing-kind="chain"]').click();
      await pressed('button[data-swing-kind="chain"]');
      const input = controls.locator('input[data-field="slack"]'), start = Number(await input.inputValue()), box = await input.boundingBox();
      await page.mouse.click(box.x + box.width * (start > 50 ? .15 : .85), box.y + box.height / 2);
      await page.waitForFunction(start => Number(document.querySelector('aside[aria-label="Parts"] input[data-field="slack"]')?.value) !== start, start);
    });
    await step('None unmarks, Chain marks again', async () => {
      await controls.locator('button[data-swing-kind="none"]').click();
      await pressed('button[data-swing-kind="none"]');
      assert.equal(await controls.locator('input[data-field="slack"]').count(), 0);
      await controls.locator('button[data-swing-kind="chain"]').click();
      await pressed('button[data-swing-kind="chain"]');
    });
    await step('the Swing row slider changes the whole result', async () => {
      await dialog.locator('button[data-part="swing"]').click();
      const input = controls.locator('input[data-field="swing"]'), start = Number(await input.inputValue()), box = await input.boundingBox();
      await page.mouse.click(box.x + box.width * (start > 100 ? .25 : .75), box.y + box.height / 2);
      await page.waitForFunction(start => Number(document.querySelector('aside[aria-label="Parts"] input[data-field="swing"]')?.value) !== start, start);
    });
    await step('Keep my pose: on by default, switches off and on again', async () => {
      const box = controls.getByRole('checkbox', { name: 'Keep my pose' });
      assert.equal(await box.isChecked(), true);
      await box.click(); await waitBuilt(); assert.equal(await box.isChecked(), false);
      await box.click(); await waitBuilt(); assert.equal(await box.isChecked(), true);
    });
    await step('Stiff chain: on by default, switches off and on again', async () => {
      const box = controls.getByRole('checkbox', { name: 'Stiff chain' });
      assert.equal(await box.isChecked(), true);
      await box.click(); await waitBuilt(); assert.equal(await box.isChecked(), false);
      await box.click(); await waitBuilt(); assert.equal(await box.isChecked(), true);
    });
    await step('the camera still turns with the mouse', async () => {
      const first = (await readResult()).camera, { box } = await readResult(), x = box.x + box.width * .3, y = box.y + box.height * .5;
      await page.mouse.move(x, y); await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(x + 8 * i, y + 2 * i);
      await page.mouse.up();
      assert.notDeepEqual((await readResult()).camera.object.matrix, first.object.matrix, 'a drag on the result turns the view');
    });
    await dialog.screenshot({ path: path.join(out, 'tune-swing-marked.png') });
    await step('Save writes only the marked bones', async () => {
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await dialog.getByText('Saved', { exact: true }).waitFor();
      const after = await signature(), changed = Object.keys(after).filter(name => after[name] !== before[name]).sort();
      results.changed = changed;
      assert.deepEqual(changed, ['Flail_Ball1', 'Flail_Chain1_1', 'Flail_Chain1_2', link].sort());
    });
    // Owner, 8 Dec: after Save the marks vanished and nothing could be saved again.
    const marked = ['Flail_Ball1', 'Flail_Chain1_1', 'Flail_Chain1_2', link];
    const marksShown = () => page.waitForFunction(ids => ids.every(id => /Ball|Chain/.test(document.querySelector(`[role="dialog"][aria-label="Transfer"] button[data-part="swing:${id}"]`)?.innerText || '')), marked.map(idOf), { timeout: 10000 });
    const saveButton = dialog.getByRole('button', { name: 'Save', exact: true });
    await step('after Save the marks stay, and Save waits for a change', async () => {
      await marksShown();
      assert.equal(await saveButton.isDisabled(), true, 'nothing new to save');
    });
    await step('another animation and back: the marks are still there', async () => {
      const menu = dialog.locator('section[aria-label="Result"] select.xs-animation'), spin = await menu.inputValue();
      const other = await menu.locator('option', { hasText: /^Stand$/ }).getAttribute('value');
      await menu.selectOption(other); await waitBuilt();
      await menu.selectOption(spin); await waitBuilt();
      await marksShown();
      assert.equal(await saveButton.isDisabled(), true, 'still saved');
    });
    const firstSave = await signature();
    await step('a change after Save can be saved again, on the same bones', async () => {
      await dialog.locator('button[data-part="swing"]').click();
      const input = controls.locator('input[data-field="swing"]'), start = Number(await input.inputValue());
      await input.locator('xpath=ancestor::div[contains(@class,"xf-slider")]').locator('button.range-step-up').click();
      await page.waitForFunction(start => Number(document.querySelector('aside[aria-label="Parts"] input[data-field="swing"]')?.value) > start, start);
      await waitBuilt();
      await saveButton.click();
      await dialog.getByText('Saved', { exact: true }).waitFor();
      const after = await signature();
      assert.deepEqual(Object.keys(after).filter(name => after[name] !== before[name]).sort(), [...marked].sort());
      assert.notEqual(after.Flail_Ball1, firstSave.Flail_Ball1, 'the new swing replaced the first');
      await marksShown();
    });
    await step('Ctrl+Z twice brings the old animation back', async () => {
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
      await page.waitForFunction(old => { const node = window.__mdlxl.model().Bones.find(bone => bone.Name === 'Flail_Ball1'); return JSON.stringify([node.Translation, node.Rotation, node.Scaling]) === old; }, before.Flail_Ball1, { timeout: 10000 });
    });
    assert.deepEqual(results.errors, [], 'zero page errors');
    results.passed = true; log();
  } catch (error) {
    results.failure = error.stack || String(error); log(); process.exitCode = 1;
  } finally {
    if (app) await closeApp(app);
  }
})();
