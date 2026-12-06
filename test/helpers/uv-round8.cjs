const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { appTarget, bundleHashes, closeApp, launchApp, root } = require('./app.cjs');
const { fixturePath, testModel } = require('./fixtures.cjs');
const { watchBusyPaint, stopBusyPaint } = require('./model-maker-round8.cjs');

const wrapper = '.uv-tab-window';

async function mouseClick(page, control) {
  await control.waitFor();
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  assert.ok(box?.width && box?.height);
  assert.equal(await control.isEnabled(), true, 'The control must be enabled for an actual click');
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  assert.ok(await control.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), { x, y }),
    'The UV control is visible at the mouse position');
  await page.mouse.click(x, y);
}

function projectionState(index) {
  const view = document.querySelector('.uv-tab-window');
  const doc = window.__mdlxl.document();
  const geo = doc.model.Geosets[index];
  const preview = mdlxlProbe('.uv-tab-window .game-preview-root')?.runtime;
  return { revision: doc.revision, count: geo.Vertices.length / 3, uv: Array.from(geo.TVertices[0]), faces: Array.from(geo.Faces),
    camera: preview ? [...preview.controls.object.position.toArray(), ...preview.controls.object.quaternion.toArray(),
      preview.controls.object.zoom, ...preview.controls.target.toArray()] : null,
    warning: view.querySelector('.uv-workspace-warning')?.textContent || '',
    busy: !!view.querySelector('[aria-busy="true"]') || view.getAttribute('aria-busy') === 'true',
  };
}

async function openProjection(page, index) {
  await mouseClick(page, page.locator('[data-hotkey="geosetsClear"]'));
  await mouseClick(page, page.getByLabel('Select geoset ' + index, { exact: true }));
  await mouseClick(page, page.getByLabel('3D model viewport', { exact: true }));
  await page.keyboard.press('Control+a');
  await mouseClick(page, page.locator('[data-hotkey="uv"]'));
  await page.locator(wrapper + ' .uv-editor canvas').waitFor();
  await page.waitForFunction(() => {
    const p = findFiberProps('.uv-editor', value => value?.geoset && value?.onSelectVertices);
    const view = findFiberState('.uv-tab-window .uv-workspace', value =>
      value?.viewMatrix?.length === 16 && value?.projectionMatrix?.length === 16);
    return p?.selectedVertices.length && view && mdlxlProbe('.uv-tab-window .game-preview-root')?.runtime;
  }, null, { timeout: 15000 });
}

async function clickProjection(page, id, index, expectFailure, errorMessage, takingBaselineTime = false) {
  const control = page.locator(wrapper + ' [data-hotkey="uv-wrapper:' + id + '"]');
  const before = await page.evaluate(projectionState, index);
  const started = performance.now();
  await watchBusyPaint(page, wrapper);
  let frames;
  try {
    await mouseClick(page, control);
    await page.waitForFunction(({ index, prior, fail, errorText }) => {
      const area = document.querySelector('.uv-tab-window');
      const working = area.getAttribute('aria-busy') === 'true' || !!area.querySelector('[aria-busy="true"]');
      const warning = area.querySelector('.uv-workspace-warning')?.textContent || '';
      return !working && (fail ? warning.includes(errorText) : window.__mdlxl.document().revision > prior);
    }, { index, prior: before.revision, fail: expectFailure, errorText: errorMessage }, { timeout: 20000 });
  } finally {
    frames = await stopBusyPaint(page);
  }
  const elapsedMs = performance.now() - started;
  if (!takingBaselineTime) assert.ok(frames.some(frame => frame.workingActions.includes('uv-wrapper:' + id) && frame.revision === before.revision),
    id + ' paints Working… on the clicked button while the old document is still present');
  const after = await page.evaluate(projectionState, index);
  assert.equal(after.busy, false, id + ' clears the busy state');
  assert.equal(await control.isEnabled(), true, id + ' clears the conflicting-edit lock');
  assert.deepEqual(after.camera, before.camera, id + ' leaves the 3D camera where the user left it');
  if (expectFailure) {
    assert.equal(after.revision, before.revision, 'Rejected projection did not create an undo step');
    assert.equal(after.count, before.count, 'Rejected projection did not split any model points');
    assert.deepEqual(after.uv, before.uv, 'Rejected projection did not change UVs');
    assert.deepEqual(after.faces, before.faces, 'Rejected projection did not change indices');
  } else {
    assert.notDeepEqual(after.uv, before.uv, 'Projected UVs must change');
    await page.keyboard.press('Control+z');
    await page.waitForFunction(expected => {
      const { Geosets } = window.__mdlxl.document().model, geo = Geosets[expected.index];
      return geo.Vertices.length / 3 === expected.count &&
        geo.TVertices[0].length === expected.uv.length && geo.TVertices[0].every((value, i) => value === expected.uv[i]);
    }, { index, count: before.count, uv: before.uv });
  }
  return { id, expectFailure, facesUnchangedOnFailure: expectFailure, elapsedMs, busyFrames: frames.length };
}

async function limitFixture(folder, modules) {
  const { openDocument } = modules.document;
  const { copyVertexAttribute } = modules.uv;
  const source = fixturePath('citadel-footman');
  const document = openDocument(fs.readFileSync(source), source);
  document.apply('Build a point-limit test fixture from the real Footman torso', ['Geosets'], model => {
    const geo = model.Geosets[0];
    const count = geo.Vertices.length / 3;
    const sources = Array.from({ length: 65536 }, (_, index) => index % count);
    for (const [name, stride] of [['Vertices', 3], ['Normals', 3], ['VertexGroup', 1], ['Tangents', 4], ['SkinWeights', 8]]) {
      if (geo[name]?.length) geo[name] = copyVertexAttribute(geo[name], sources, stride);
    }
    geo.TVertices = geo.TVertices.map(channel => copyVertexAttribute(channel, sources, 2));
  });
  const bytes = document.serialize('mdx', { strict: true });
  const file = path.join(folder, 'TEST UV CORNER LIMIT 08.mdx');
  fs.writeFileSync(file, bytes);
  return file;
}

async function verifyRound8UV({ takingBaselineTime = false } = {}) {
  const { pathToFileURL } = require('node:url');
  const sourceModule = file => import(pathToFileURL(path.join(root, 'src', file)).href);
  const [document, uv, unwrap] = await Promise.all(['editor-document.js', 'uv-tools.js', 'uv-unwrap.js'].map(sourceModule));
  const target = appTarget();
  assert.ok(target.packaged, 'This UV check requires a packaged build');
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  console.log(JSON.stringify({ executable: target.executablePath, ...bundleHashes(target) }));
  const out = path.resolve(process.env.MDLXL_UV_NEW_TOOLS_OUT || path.join(root, 'out', 'uv-round8'));
  const successModel = path.resolve(process.env.MDLXL_UV_ROUND8_MODEL || testModel('pose', 'Footman.mdx'));
  const data = document.openDocument(fs.readFileSync(successModel), successModel);
  assert.equal(data.readOnly, false, 'The largest candidate for the actual UV click-through must be editable');
  const [geoIndex] = data.model.Geosets.map((geo, index) => [index, geo.TVertices?.[0]?.length ? geo.Faces.length : 0])
    .sort((a, b) => b[1] - a[1])[0];
  fs.mkdirSync(out, { recursive: true });
  const checks = [];
  const run = async (fixture, index, fail) => {
    const { app, page, errors } = await launchApp({ fixture, out, target, bounds: { x: 0, y: 0, width: 1440, height: 1000 },
      args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
      settings: { preferences: { graphics: { pauseWhenHidden: false } } } });
    try {
      await openProjection(page, index);
      for (const id of fail ? ['box-projection'] : ['box-projection', 'cylinder-projection']) {
        const check = await clickProjection(page, id, index, fail, unwrap.POINT_LIMIT_ERROR, takingBaselineTime);
        checks.push(check);
        console.log('PASS UV ' + JSON.stringify(check));
      }
      assert.deepEqual(errors, [], 'UV projection had no page errors');
    } finally { await closeApp(app); }
  };
  let limit;
  try {
    await run(successModel, geoIndex, false);
    if (!takingBaselineTime) {
      limit = await limitFixture(out, { document, uv });
      await run(limit, 0, true);
    }
  } finally {
    if (limit) fs.rmSync(limit, { force: true });
    fs.writeFileSync(path.join(out, 'round8-uv-results.json'),
      JSON.stringify({ fixture: successModel, geoIndex, checks, ...bundleHashes(target) }, null, 2));
  }
}

module.exports = { verifyRound8UV };
