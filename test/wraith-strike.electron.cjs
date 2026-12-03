const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { appTarget, launchApp, closeApp } = require('./helpers/app.cjs');
const { testModel, gameFolder } = require('./helpers/fixtures.cjs');

const name = 'Attack Slam - Wraith Strike';
const offsets = [187, 500, 810, 1110, 1430];

async function main() {
  assert.ok(appTarget().packaged, 'MDLXL_TEST_EXE must identify the package');
  assert.equal(process.env.MDLXL_SUITE_HIDDEN, '1', 'Run on the hidden desktop');
  const { openDocument } = await import('../src/editor-document.js');
  const { isGlobalTrack, visitTracks } = await import('../src/animation.js');
  const fixture = testModel('fx-wraith-strike/Khamul20.mdx');
  const out = path.resolve('out/wraith-strike/profile');
  const evidence = process.env.MDLXL_WRAITH_EVIDENCE || path.resolve('out/wraith-strike/pictures');
  await fs.mkdir(evidence, { recursive: true });
  const { app, page, errors } = await launchApp({
    fixture, out, env: { MDLVIS_GAME_DATA: await gameFolder() },
    bounds: { x: 0, y: 0, width: 1450, height: 960 },
    args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
    pageTimeout: 25000,
  });
  const report = { captures: [], checks: [] };
  const docBytes = async () => Buffer.from(await page.evaluate(() => Array.from(mdlxlProbe().session.doc.serialize('mdx'))));
  const spin = (label, scope = page) => scope.getByRole('spinbutton', { name: label, exact: true });
  const seek = async frame => {
    const field = spin('Current animation frame');
    await field.fill(String(frame));
    await field.press('Enter');
    await page.waitForFunction(frame => Math.round(mdlxlProbe().runtime?.native.getFrame()) === frame, frame);
  };
  const { SERIALIZED_NODE_COLLECTIONS } = await import('../src/node-id-order.js');
  const originalMotion = (model, original) => {
    const recorded = [];
    const includes = frame => original.Sequences.some(({Interval:[a,b]}) => frame >= a && frame <= b);
    for (const family of SERIALIZED_NODE_COLLECTIONS) {
      for (let i=0; i<(original[family]?.length || 0); i++) {
        const node=model[family][i];
        visitTracks(node, (track, {path}) => {
          const keys=isGlobalTrack(track,model) ? track.Keys : track.Keys.filter(k=>includes(k.Frame));
          if(keys.length)recorded.push([family,i,path,track.LineType,track.GlobalSeqId,keys]);
        }, {event: object=>{
          const frames=Array.from(object.EventTrack).filter(includes);
          if(frames.length)recorded.push([family,i,'EventTrack',frames]);
        }});
      }
    }
    return recorded;
  };
  try {
    await page.waitForFunction(() => mdlxlProbe().session?.path?.endsWith('Khamul20.mdx'), null, { timeout: 45000 });
    await page.getByRole('button', { name: 'Animations', exact: true }).click();
    const before = await docBytes();
    const beforeModel = openDocument(before, 'original.mdx').model;
    await page.getByRole('button', { name: 'Surface Effects', exact: true }).click();
    const fx = page.getByRole('dialog', { name: 'Surface Effects', exact: true });
    await fx.getByLabel('Find a surface effect').fill('Wraith Strike');
    await fx.getByRole('button', { name: 'Wraith Strike', exact: true }).click();
    await fx.getByLabel('Source attack', { exact: true }).selectOption({ label: 'Nazgul Slam' });
    const fxView = fx.locator('.sfx-stage .game-preview-root');
    await page.waitForFunction(() => !!mdlxlProbe('.sfx-stage .game-preview-root').runtime?.captureApi.isReady);
    const fxCamera = () => page.evaluate(() => mdlxlProbe('.sfx-stage .game-preview-root').runtime.controls.object.position.toArray());
    const fxBefore = await fxCamera();
    const fxBox = await fxView.boundingBox();
    await page.mouse.move(fxBox.x + fxBox.width * .72, fxBox.y + fxBox.height * .4);
    await page.mouse.down();
    await page.mouse.move(fxBox.x + fxBox.width * .72 + 53, fxBox.y + fxBox.height * .4 + 13, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(before => mdlxlProbe('.sfx-stage .game-preview-root').runtime?.controls.object.position.toArray().some((value, i) => Math.abs(value - before[i]) > 1), fxBefore);
    report.checks.push('A normal mouse drag rotated the FX preview');
    const beforeDiamond = await spin('Vanish', fx).inputValue();
    const diamond = await fx.getByRole('slider', { name: 'Vanish mark', exact: true }).boundingBox();
    await page.mouse.move(diamond.x + diamond.width / 2, diamond.y + diamond.height / 2);
    await page.mouse.down();
    await page.mouse.move(diamond.x + diamond.width / 2 + 11, diamond.y + diamond.height / 2, { steps: 6 });
    await page.mouse.up();
    assert.notEqual(await spin('Vanish', fx).inputValue(), beforeDiamond);
    report.checks.push('Dragging the Vanish diamond changed its spinbox');
    await spin('Vanish', fx).fill('36817');
    await spin('End of hit', fx).fill('37775');
    const drop = fx.getByRole('radio', { name: 'Drop halfway twitch', exact: true });
    const slow = fx.getByRole('radio', { name: 'Slow down the copy', exact: true });
    await drop.check();
    assert.ok(await drop.isChecked());
    await slow.check();
    assert.ok(await slow.isChecked());
    await fx.getByText(/^Copy speed .+%$/).waitFor();
    report.checks.push('Both short attack choices accepted selection and slowdown displayed copy speed');

    for (const [label, value] of [['Vanish', 36817], ['Solid', 37237], ['Hit', 37320], ['End of hit', 37429]]) {
      await spin(label, fx).fill(String(value));
      await spin(label, fx).press('Tab');
    }
    await fx.getByLabel('Copy name', { exact: true }).fill(name);
    await fx.getByRole('button', { name: 'Apply', exact: true }).click();
    await fx.waitFor({ state: 'hidden' });
    await page.waitForFunction(name => {
      const probe = mdlxlProbe();
      return probe.session?.doc.model.Sequences[probe.props?.sequenceIndex]?.Name === name;
    }, name);
    report.checks.push('Apply selected the new copy');
    const changed = await docBytes();
    const afterModel = openDocument(changed, 'applied.mdx').model;
    assert.equal(afterModel.Sequences.length, beforeModel.Sequences.length + 1);
    assert.deepEqual(afterModel.Sequences.slice(0, -1), beforeModel.Sequences);
    assert.deepEqual(originalMotion(afterModel, beforeModel), originalMotion(beforeModel, beforeModel));
    report.checks.push('Original sequences and authored node motion preserved');
    const [start] = afterModel.Sequences.at(-1).Interval;
    assert.equal(afterModel.Sequences.at(-1).Name, name);
    const newCloudIds = afterModel.ParticleEmitters2.slice(beforeModel.ParticleEmitters2.length).map(emitter => emitter.ObjectId);
    assert.ok(newCloudIds.length > 0, 'Wraith cloud emitters exist');

    const animationButton = page.getByRole('button', { name: 'Animations', exact: true });
    if (!await page.getByLabel('Choose animation sequence', { exact: true }).isVisible()) await animationButton.click();
    assert.equal(await page.getByLabel('Choose animation sequence', { exact: true }).locator('option:checked').textContent(), name);
    const speed = spin('Playback speed percent');
    await speed.fill('3');
    await speed.press('Enter');
    await seek(start + 187);
    if (await page.getByRole('button', { name: 'Stop', exact: true }).isVisible()) await page.getByRole('button', { name: 'Stop', exact: true }).click();
    for (const angle of ['front', 'right']) {
      await page.getByLabel('View direction', { exact: true }).selectOption(angle);
      await page.waitForFunction(angle => mdlxlProbe().props.view === angle, angle);
      for (const offset of offsets) {
        const expected = start + offset;
        // A paused seek clears particles. Warm up from before the relevant
        // emission window with ordinary Play, then capture the real frame.
        await seek(expected - 115);
        await page.getByRole('button', { name: 'Play', exact: true }).click();
        const handle = await page.waitForFunction(({ expected, newCloudIds }) => {
          const { runtime } = mdlxlProbe();
          const frame = runtime?.native.getFrame();
          if (!runtime?.captureApi.isReady || frame < expected || frame > expected + 5) return false;
          const count = runtime.native.particlesController.emitters
            .filter(emitter => newCloudIds.includes(emitter.props.ObjectId))
            .reduce((total, emitter) => total + emitter.particles.filter(particle => particle.lifeSpan > 0).length, 0);
          if (!count) return false;
          const png = runtime.captureApi.captureFrame().toDataURL('image/png').split(',')[1];
          return { frame, count, camera: runtime.controls.object.position.toArray(), png };
        }, { expected, newCloudIds }, { timeout: 26000, polling: 10 });
        const { png, ...entry } = await handle.jsonValue();
        await handle.dispose();
        await page.getByRole('button', { name: 'Stop', exact: true }).click();
        const file = angle + '-' + offset + '.png';
        await fs.writeFile(path.join(evidence, file), Buffer.from(png, 'base64'));
        report.captures.push({ angle, offset, expected, ...entry, file });
      }
    }
    await page.keyboard.press('Control+z');
    await page.waitForFunction(name => !mdlxlProbe().session.doc.model.Sequences.some(sequence => sequence.Name === name), name);
    assert.deepEqual(await docBytes(), before);
    report.checks.push('Undo restored the complete serialized model byte for byte');
    assert.deepEqual(errors, []);
  } catch (error) {
    await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    await fs.writeFile(path.join(evidence, 'report.json'), JSON.stringify(report, null, 2));
    await closeApp(app);
  }
  console.log(JSON.stringify(report));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
