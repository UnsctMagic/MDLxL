const assert = require('node:assert/strict');
const path = require('node:path');

function readBody() {
  const selector = '.model-maker-stage .viewport';
  const maker = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const props = findFiberProps(selector, value => value?.presentation === 'preview' && value?.model);
  const runtime = findFiberState(selector, value => value?.camera?.quaternion && value?.entries, { current: true });
  if (!maker || !props || !runtime) return null;
  const { body, recipe } = maker;
  return { detail: recipe.detail, polygons: recipe.polygons, params: recipe.params, right: recipe.sides?.R, counts: body.counts, rings: body.rings,
    positions: Array.from(body.positions), twin: Array.from(body.twin || []), frame: runtime.frame, playing: !!props.playing,
    outlinePoints: Number(document.querySelector('.model-maker-stage')?.dataset.outlinePoints),
    handles: props.editHandles?.points?.filter(handle => handle.id?.startsWith('outline-')) || [], lines: props.editHandles?.lines || [] };
}
const point = (body, index) => body.positions.slice(index * 3, index * 3 + 3);
const changed = (a, b) => a.length !== b.length || a.some((value, i) => value !== b[i]);
const close = (a, b, epsilon = 1e-4) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) < epsilon);

function projectVertices({ indices, world }) {
  const rt = findFiberState('.model-maker-stage .viewport', value => value?.camera?.quaternion && value?.entries, { current: true });
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const rect = document.querySelector('.model-maker-stage canvas').getBoundingClientRect();
  return { points: (world || indices.map(index => Array.from(body.positions.subarray(3 * index, 3 * index + 3)))).map(position => {
    const v = rt.camera.position.clone().fromArray(position).project(rt.camera);
    return [rect.left + (v.x + 1) * rect.width / 2, rect.top + (1 - v.y) * rect.height / 2];
  }), eye: rt.camera.position.toArray() };
}

async function verifyFinishing({ page, maker, action, click, result, until, stagePoints, preview, settledPreview, activeDocument, out }) {
  const belongs = name => !process.argv.some(arg => arg.startsWith('--only-')) || process.argv.includes('--only-' + name);
  const read = () => page.evaluate(readBody);
  const shot = name => maker.screenshot({ path: path.join(out, 'finishing-' + name + '.png') });
  const orbit = async (delta = 100, rise = 0) => {
    const before = await settledPreview(page);
    const canvas = await maker.locator('.model-maker-stage canvas').first().boundingBox();
    const x = delta > 0 ? canvas.x + 15 : canvas.x + canvas.width - 15;
    const y = canvas.y + 55;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + delta, y + rise, { steps: 8 });
    await page.mouse.up();
    await result(page, preview, now => changed(now.camera.slice(0, 4), before.camera.slice(0, 4)), 'normal mouse drag orbits the stage');
  };
  const pick = async (target, heading) => {
    for (let turn = 0; turn < 8; turn++) {
      if (turn) await orbit(145, turn % 3 === 0 ? -24 : 0);
      const { points } = await page.evaluate(stagePoints, target);
      for (const [x, y] of points) {
        await page.mouse.click(x, y);
        if (await until(page, () => document.querySelector('.model-maker-controls h3')?.textContent,
          value => value === heading, 100)) return;
      }
    }
    assert.fail('No visible stage selection for ' + heading);
  };

  const setRange = async (key, expected) => {
    const input = action('slider-' + key);
    await input.waitFor();
    await input.scrollIntoViewIfNeeded();
    const [min,max] = await Promise.all(['min','max'].map(field => input.getAttribute(field).then(Number)));
    const bounds = await input.boundingBox();
    assert.ok(bounds && min <= expected && expected <= max, 'Slider can select ' + key + '=' + expected);
    await page.mouse.click(bounds.x + 8 + (bounds.width - 16) * (expected - min) / (max - min),
      bounds.y + bounds.height / 2);
    for (let i=0; i<12; i++) {
      const current = Number(await input.inputValue());
      if (Math.abs(current - expected) < 1e-4) return;
      await click(page, action(key + (current < expected ? '-up' : '-down')));
    }
    assert.equal(Number(await input.inputValue()), expected, key);
  };
  const handCrop = async side => {
    const body = await read(), pins = Object.entries(body.rings)
      .filter(([name]) => name.endsWith(side) && /^(A5|Hd|finger)/.test(name)).flatMap(([,ids]) => ids);
    const canvas = await maker.locator('.model-maker-stage canvas').first().boundingBox();
    const { points } = await page.evaluate(projectVertices, { indices: pins });
    const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]), margin=24;
    const x=Math.ceil(Math.max(canvas.x, Math.min(...xs)-margin));
    const y=Math.ceil(Math.max(canvas.y, Math.min(...ys)-margin));
    return { x,y,width:Math.floor(Math.min(canvas.x+canvas.width,Math.max(...xs)+margin)-x),
      height:Math.floor(Math.min(canvas.y+canvas.height,Math.max(...ys)+margin)-y) };
  };
  await settledPreview(page);
  if (belongs('mouth')) {
    await pick({ part: 'face' }, 'Face');
    await click(page, action('mouth'));
    const closed = await result(page, readBody, value => value?.params.mouth && value.rings.lipLower?.length, 'Mouth enabled');
    assert.equal(closed.params.mouthOpen, 0, 'Enabling the Human mouth starts at zero');
    assert.ok(closed.rings.lipLower.every(index => close(point(closed, index), point(closed, closed.twin[index]))),
      'Lower and upper lip positions coincide at zero');
    const beforePlay = await settledPreview(page);
    await click(page, action('test-mouth'));
    await result(page, readBody, value => value?.playing && value.frame > 500 && value.frame < 1450, 'The closed mouth plays through its opening apex');
    await result(page, preview, value => changed(value.positions, beforePlay.positions), 'Actual rendered jaw vertices move');
    await result(page, readBody, value => value?.playing && value.frame > 1700, 'Mouth loop returns towards the closed pose');
    await click(page, action('test-mouth'));
    await result(page, preview, value => close(value.positions, beforePlay.positions), 'Stopping restores the exact closed view');
    await click(page, action('mouthOpen-up'));
    const shaped = await result(page, readBody, value => value?.params.mouthOpen > 0, 'Manual opening changes shape');
    const shapedView = await settledPreview(page);
    await click(page, action('test-mouth'));
    await result(page, preview, value => changed(value.positions, shapedView.positions), 'Test mouth opens from the manual pose');
    await click(page, action('test-mouth'));
    await result(page, preview, value => close(value.positions, shapedView.positions), 'Stopping restores the manually shaped view');
    assert.equal((await read()).params.mouthOpen, shaped.params.mouthOpen);
    await shot('mouth');
    console.log('PASS default closed Mouth, rendered Test mouth cycle and manual pose restored');
  }
  if (belongs('hand')) {
    await pick({ part: 'hand', excludeDigit: true }, 'Hand');
    await click(page, action('mirror-hand'));
    await click(page, action('side-hand-R'));
    await click(page, action('hand-fingers'));
    const slider = action('slider-handUnchunk');
    await slider.waitFor({ timeout: 5000 });
    assert.equal(Number(await slider.inputValue()), 0);
    assert.deepEqual(await Promise.all(['min','max'].map(key => slider.getAttribute(key))), ['0','100']);
    await setRange('handWidth',4.25);
    await setRange('handLength',7);
    await setRange('handThickness',9);
    await click(page, action('polygons-up'));
    const narrow = await result(page, readBody, value => value?.polygons.hand === 1 &&
      value.params.handWidth === 4.25 && value.params.handLength === 7 && value.params.handThickness === 9,
    'Narrow Human hand matches the supplied dimensions and ×4 polygons');
    assert.equal(narrow.right?.fingerCount ?? narrow.params.fingerCount,5);
    assert.equal(narrow.right?.fingerLength ?? narrow.params.fingerLength,10.571);
    assert.equal(narrow.right?.fingerThickness ?? narrow.params.fingerThickness,5.237);
    const { points: [palm] } = await page.evaluate(projectVertices, { indices: [narrow.rings.Hd1R[0]] });
    const wide = await settledPreview(page);
    await page.mouse.move(...palm);
    await page.mouse.wheel(0,-510);
    await result(page, preview, value => changed(value.camera,wide.camera), 'Mouse wheel gives a close hand view');
    const beforeCamera = (await settledPreview(page)).camera;
    const clip = await handCrop('R');
    assert.ok(clip.width > 40 && clip.height > 40, 'Crop shows a close right hand');
    await page.screenshot({path:path.join(out,'finishing-hand-before.png'),clip});
    const baseline = await read();
    for (let step = 1; step <= 20; step++) {
      await click(page, action('handUnchunk-up'));
      await result(page, readBody, value => Math.abs((value?.right?.handUnchunk ?? 0) * 100 - step * 5) < 1e-4, 'Right Unchunk step ' + step);
    }
    const full = await read();
    assert.deepEqual((await settledPreview(page)).camera,beforeCamera,'Unchunk preserves the close hand camera');
    await page.screenshot({path:path.join(out,'finishing-hand-after.png'),clip});
    assert.ok(changed(full.positions, baseline.positions), 'Unchunk changes the built hand geometry');
    for (const key of ['A5L','Hd1L','Hd2L']) {
      assert.deepEqual(full.rings[key].map(id => point(full,id)), baseline.rings[key].map(id => point(baseline,id)));
    }
    await page.keyboard.press('Control+z');
    await result(page, readBody, value => Math.abs(value?.right?.handUnchunk - .95) < 1e-4, 'One Undo restores the previous step');
    await page.keyboard.press('Control+y');
    await result(page, readBody, value => value?.right?.handUnchunk === 1, 'Redo restores the full value');
    await click(page, action('handUnchunk-down'));
    await result(page, readBody, value => Math.abs(value?.right?.handUnchunk - .95) < 1e-4, 'Minus moves one step');
    await click(page, action('handUnchunk-up'));
    const near = await settledPreview(page);
    await page.mouse.move(...palm);
    await page.mouse.wheel(0,510);
    await result(page, preview, value => changed(value.camera,near.camera), 'Mouse wheel returns to the full-stage hand-picking view');
    await pick({ part: 'hand', kind: 'finger', index: 1, side: 'R' }, 'Finger 1');
    assert.equal(await action('side-hand-R').getAttribute('aria-pressed'), 'true');
    await pick({ part: 'hand', excludeDigit: true }, 'Hand');
    await click(page, action('side-hand-L'));
    await click(page, action('hand-fingers'));
    const leftBase = await read();
    for (let step = 1; step <= 20; step++) {
      await click(page, action('handUnchunk-up'));
      await result(page, readBody, value => Math.abs((value?.params.handUnchunk ?? 0) * 100 - step * 5) < 1e-4, 'Left Unchunk step ' + step);
    }
    const both = await read();
    assert.ok(changed(both.positions, leftBase.positions), 'Left Unchunk also reshapes the built geometry');
    for (const key of ['A5R','Hd1R','Hd2R','handWebTopR']) {
      assert.deepEqual(both.rings[key].map(id => point(both,id)), leftBase.rings[key].map(id => point(leftBase,id)));
    }
    await shot('hand');
    console.log('PASS left and right Fingers Unchunk 0–100, opposite hand unchanged, Undo/Redo and finger picking');
  }
  if (belongs('outline')) {
    await action('tool-outline').waitFor({ timeout: 5000 });
    await click(page, action('detail-high'));
    await result(page, readBody, value => value?.detail === 'high', 'High-detail stage');
    await settledPreview(page);
    await click(page, action('tool-outline'));
    assert.equal(await action('tool-outline').getAttribute('aria-pressed'), 'true');
    const start = await read();
    const row = start.rings.T3;
    // The front-facing outer A1 vertices lie on the two sleeves, away from the torso seam.
    const pins = [start.rings.A1L[0], row[0], start.rings.A1R[0]];
    for (let i=0; i<10; i++) {
      const { eye } = await page.evaluate(projectVertices, { indices: pins });
      if (eye[0] > 0 && Math.abs(eye[1]) < eye[0] * .6) break;
      await orbit(95, i === 3 ? -18 : 0);
    }
    const { points } = await page.evaluate(projectVertices, { indices: pins });
    const { points: chest } = await page.evaluate(projectVertices, { indices: [row[2], row.at(-2)] });
    assert.ok(Math.abs(points[0][0]-points[2][0]) > Math.abs(chest[0][0]-chest[1][0]) * 1.4,
      'The outside shoulder pins bracket the lateral chest');
    for (let i=0; i<points.length; i++) {
      await page.mouse.click(...points[i]);
      await result(page, readBody, value => value?.outlinePoints === i+1 && value.handles.length === i+1 && value.handles[i]?.id === 'outline-' + pins[i], 'Exact outline pin ' + pins[i] + ' appears');
    }
    const guides = await read();
    const pivot = points[1];
    const {points: [waist]} = await page.evaluate(projectVertices,{ indices: [start.rings.T2[0]] });
    assert.ok(waist[1] > pivot[1], 'The projected waist sits below the center pin');
    await page.mouse.move(...pivot);
    await page.mouse.down();
    await page.mouse.move(pivot[0], waist[1], { steps: 9 });
    await page.mouse.up();
    const shaped = await result(page, readBody, value => value && changed(value.positions,start.positions), 'Outline changes actual mesh geometry');
    assert.deepEqual(point(shaped,pins[0]),point(start,pins[0]), 'First pin stays put');
    assert.deepEqual(point(shaped,pins[2]),point(start,pins[2]), 'Last pin stays put');
    assert.ok(point(shaped,pins[1])[2] < point(start,pins[1])[2], 'Center drops toward the waist');
    const originalLines = guides.lines.filter(line => line.color === '#63dbaa');
    const changedLines = shaped.lines.filter(line => line.color === '#63dbaa');
    assert.equal(changedLines.length, 2, 'The path joins all three vertices in order');
    assert.ok(changedLines.every(line => line.points.length > 2), 'Each edge contains intermediate mesh vertices');
    for (const [index, line] of changedLines.entries()) {
      assert.ok(line.points.some((p, i) => i>0 && i < line.points.length-1 && !close(p, originalLines[index].points[i])),
        'Mesh vertices between the pins are reshaped');
      const { points: projected } = await page.evaluate(projectVertices, { world: line.points });
      const [x0,y0] = projected[0], [x1,y1] = projected.at(-1), length = Math.hypot(x1-x0,y1-y0);
      assert.ok(projected.slice(1,-1).every(([x,y]) =>
        Math.abs((x-x0)*(y1-y0)-(y-y0)*(x1-x0)) / length < .75),
      'Projected mesh between stationary pin and dropped center is a straight side of the V');
    }
    await page.keyboard.press('Control+z');
    await result(page, readBody, value => value && close(value.positions,start.positions), 'Undo restores the original mesh');
    await page.keyboard.press('Control+y');
    await result(page, readBody, value => value && close(value.positions,shaped.positions), 'Redo restores the new outline');
    await shot('outline-shoulders');
    await click(page, action('new-outline'));
    await result(page, readBody, value => value && value.outlinePoints === 0 && !value.handles.length && close(value.positions,shaped.positions),
      'New outline clears only the guide');
    await orbit();
    assert.ok(close((await read()).positions,shaped.positions), 'Orbit does not change sculpted positions');
    await click(page, action('create'));
    await maker.waitFor({state:'hidden'});
    const document = await result(page, activeDocument, value => value?.geosets?.length, 'Finish shaping creates the body');
    const all = document.geosets.flatMap(g => g.positions);
    const moved = point(shaped,pins[1]);
    assert.ok(all.some((_,i) => i%3===0 && close(all.slice(i,i+3),moved)), 'Finish keeps the moved center point');
    console.log('PASS Outline pins, actual mesh drag, Undo/Redo, guide reset, orbit and Finish shaping');
  }
}

module.exports = { verifyFinishing };
