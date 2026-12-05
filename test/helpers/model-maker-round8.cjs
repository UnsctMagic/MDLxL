const assert = require('node:assert/strict');

function stageBody() {
  const stage = document.querySelector('.model-maker-stage');
  const props = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  if (!props?.body || !stage) return null;
  const { body, recipe } = props;
  return { name: recipe.name, detail: recipe.detail, mirror: recipe.mirror, params: recipe.params,
    right: recipe.sides?.R, polygons: recipe.polygons, part: stage.dataset.part, counts: body.counts,
    positions: Array.from(body.positions), faces: Array.from(body.faces), rings: body.rings };
}

function choiceState() {
  const panel = document.querySelector('.model-maker-controls');
  return panel ? {
    heading: panel.querySelector('h3')?.textContent,
    side: panel.querySelector('[data-hotkey^="model-maker:side-"][aria-pressed="true"]')?.textContent,
  } : null;
}

function position(body, vertex) { return body.positions.slice(vertex * 3, vertex * 3 + 3); }
function ringPositions(body, ring) { return (body.rings[ring] || []).map(vertex => position(body, vertex)); }
function tipPositions(body, kind, side) {
  const pattern = new RegExp('^' + kind + '[0-9]+Tip' + side + '$');
  return Object.fromEntries(Object.keys(body.rings).filter(key => pattern.test(key))
    .map(key => [key, ringPositions(body, key)]));
}

// Sample the browser's animation frames from before the click. A DOM mutation alone
// cannot establish that the indicator was still visible at a frame boundary.
async function watchBusyPaint(page, selector) {
  await page.evaluate(scope => {
    window.round8BusyObserver?.stop();
    const rows = [];
    let frame;
    const sample = () => {
      const root = document.querySelector(scope);
      if (root) {
        const rendered = element => element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility === 'visible';
        const busy = [root, ...root.querySelectorAll('[aria-busy="true"]')]
          .some(element => element.getAttribute('aria-busy') === 'true' && rendered(element));
        if (busy) rows.push({
          working: Array.from(root.querySelectorAll('button, [role="status"], output')).some(element =>
            element.textContent.trim() === 'Working…' && rendered(element)),
          bodyCount: root.querySelector('.model-maker-counts')?.textContent.trim(),
          workingActions: Array.from(root.querySelectorAll('button[data-hotkey]'))
            .filter(element => element.textContent.trim() === 'Working…' && rendered(element))
            .map(element => element.dataset.hotkey),
          revision: window.__mdlxl?.document()?.revision,
        });
      }
      frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    window.round8BusyObserver = { rows, stop: () => cancelAnimationFrame(frame) };
  }, selector);
}

async function stopBusyPaint(page) {
  return page.evaluate(() => {
    const { rows, stop } = window.round8BusyObserver;
    stop();
    delete window.round8BusyObserver;
    return rows;
  });
}

function drawnColours() {
  const selector = '.model-maker-stage .viewport';
  const runtime = findFiberState(selector, value => value?.camera?.quaternion && value?.entries, { current: true });
  const props = findFiberProps(selector, value => value?.presentation === 'preview' && value?.model);
  if (!runtime || !props) return null;
  const linear = byte => byte / 255 <= 0.04045 ? byte / (255 * 12.92) : ((byte / 255 + 0.055) / 1.055) ** 2.4;
  return runtime.entries.map(entry => {
    const mesh = entry.meshes[0];
    const layer = props.model.Materials[entry.geoset.MaterialID]?.Layers[0];
    const tex = layer && props.model.Textures[layer.TextureID]?.Image;
    const attr = mesh.geometry.attributes.color;
    const matches = hex => {
      const index = entry.geoset.workingColours?.indexOf(hex) ?? -1;
      const expected = [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(linear);
      return index >= 0 && !!attr && mesh.material.vertexColors &&
        expected.every((value, i) => Math.abs(attr.array[3 * index + i] - value) < 1e-6);
    };
    return { name: entry.geoset.Name, tex, hasColours: !!attr && mesh.material.vertexColors,
      loaded: !!layer && !!mesh.material.map && mesh.material.map !== runtime.checker &&
        mesh.material.map === runtime.textures.get(layer.TextureID),
      ivory: matches(0xe8dcc4), blueGrey: matches(0x5f7590) };
  });
}
async function verifyRound8({ app, page, maker, action, click, result, until, stagePoints, preview, settledPreview }) {
  const read = () => page.evaluate(stageBody);
  const scope = '.model-maker-window';
  const emptyPoint = async () => {
    const stage = await maker.locator('.model-maker-stage canvas').first().boundingBox();
    assert.ok(stage, 'Model Maker canvas has visible bounds');
    return [stage.x + 12, stage.y + 12];
  };
  const clearPicked = async () => {
    await page.mouse.click(...await emptyPoint());
    await result(page, stageBody, state => state.part === 'body', 'Clicking bare stage selects the whole body');
  };
  const rotate = async (direction, rise = 32) => {
    await clearPicked();
    const before = await settledPreview(page);
    const stage = await maker.locator('.model-maker-stage canvas').first().boundingBox();
    const x = stage.x + (direction > 0 ? 12 : stage.width - 12);
    const y = stage.y + Math.max(12, -rise + 12);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + direction * 125, y + rise, { steps: 8 });
    await page.mouse.up();
    const after = await result(page, preview, value => value.camera.slice(0, 4)
      .some((value, i) => value !== before.camera[i]), 'Normal mouse drag rotates the stage camera');
    assert.deepEqual(after.positions, before.positions, 'Mouse rotation did not reshape the body');
  };
  const pick = async (target, heading, side) => {
    let zoomed = false;
    const sweeps = target.kind ? [null, [1, 0], [1, 0], [1, -24], [1, 0], [1, 40], [1, 0], [1, -24], [1, 0]]
      : [null, [1, 32], [1, 32], [1, 32], [1, 32]];
    for (const turn of sweeps) {
      if (turn) await rotate(...turn);
      else await clearPicked();
      let { points, eye } = await page.evaluate(stagePoints, target);
      if (heading === 'Thumb' && points.length && !zoomed) {
        const before = await settledPreview(page);
        await page.mouse.move(...points[0]);
        await page.mouse.wheel(0, -180);
        await until(page, preview, value => value && value.camera.some((v, i) => v !== before.camera[i]), 1000);
        ({ points, eye } = await page.evaluate(stagePoints, target));
        zoomed = true;
      }
      if (target.kind && process.env.MDLXL_MODEL_MAKER_ROUND8_SECTION)
        console.log('PICK ' + heading + ' ' + points.length + ' front-visible candidates from ' + eye.map(Math.round).join(','));
      for (const [x, y] of points) {
        await page.mouse.move(x, y);
        const over = await until(page, () => document.querySelector('.model-maker-stage').dataset.hover,
          value => value === target.part, 180);
        if (!over) continue;
        await page.mouse.click(x, y);
        const picked = await until(page, choiceState,
          value => value?.heading === heading && (!side || value.side === side), 230);
        if (picked) return;
      }
    }
    assert.fail('Could not pick visible ' + heading + (side ? ' on ' + side : '') + ' through the stage');
  };
  const assertDigitOutline = async (kind, index, side) => {
    const body = await read();
    const prefix = kind + index + 'Ring';
    const loops = Object.keys(body.rings).filter(name => name.startsWith(prefix) && name.endsWith(side))
      .map(name => {
        const points = ringPositions(body, name);
        return [...points, points[0]];
      });
    const overlay = await page.evaluate(() => {
      const props = findFiberProps('.model-maker-stage .viewport', value => value?.editHandles);
      return { handles: props.editHandles.points.length, loops: props.editHandles.lines.filter(line => !line.dashed).map(line => line.points) };
    });
    assert.ok(loops.length, 'The picked digit owns rendered rings');
    assert.deepEqual(overlay, { handles: 0, loops }, 'Only the picked digit is outlined, with no whole-part handles');
  };
  const choose = async (field, names, selected) => {
    const choice = name => maker.getByRole('button', { name, exact: true });
    for (const name of names) {
      assert.equal(await choice(name).count(), 1, field + ' exposes one ' + name + ' choice');
      assert.ok(['true', 'false'].includes(await choice(name).getAttribute('aria-pressed')), name + ' is a choice button');
    }
    assert.equal(await choice(selected).getAttribute('aria-pressed'), 'true');
    assert.equal(await Promise.all(names.map(name => choice(name).getAttribute('aria-pressed')))
      .then(values => values.filter(value => value === 'true').length), 1, field + ' has one active choice');
  };
  const settleEdit = async (label, button, condition) => {
    await click(page, button);
    const state = await result(page, stageBody, condition, label);
    await settledPreview(page);
    return state;
  };

  // Wait for the default Human stage before requesting a clean replacement.
  await settledPreview(page);
  await settleEdit('Demon starts from the clean mold', action('mold-demon'), state => state.name === 'Demon');
  await rotate(1);
  const stepFields = async (...keys) => {
    for (const key of keys) {
      if (process.env.MDLXL_MODEL_MAKER_ROUND8_SECTION) console.log('STEP ' + key);
      const field = action('slider-' + key);
      await field.waitFor();
      const direction = await action(key + '-up').isEnabled() ? ['up', 'down'] : ['down', 'up'];
      for (const suffix of direction) {
        const previous = await field.inputValue();
        await click(page, action(key + '-' + suffix));
        await page.waitForFunction(({ key, previous, suffix }) => {
          const el = document.querySelector('[data-hotkey="model-maker:slider-' + key + '"]');
          return el && (suffix === 'up' ? Number(el.value) > previous : Number(el.value) < previous);
        }, { key, previous: Number(previous), suffix }, { timeout: 5000 })
          .catch(() => assert.fail(key + ' ' + suffix + ' did not update its displayed value'));
      }
    }
  };
  console.log('PASS Round 8 stage rotates by normal mouse drag');
  let before, after;
  const focus = process.env.MDLXL_MODEL_MAKER_ROUND8_SECTION;
  assert.ok(!focus || ['head','hand','foot','armour','tail-hair','busy','moustache','remaining-fingers','remaining-toes'].includes(focus),
    'Unknown Round 8 stage section');
  const run = async (name, check) => {
    if (focus && focus !== name) return;
    console.log('RUN Round 8 ' + name);
    const watchdog = setTimeout(() => {
      console.error('TIMEOUT Round 8 ' + name + ' did not finish in 75 seconds');
      app.process()?.kill();
    }, 75000);
    try { await check(); }
    finally { clearTimeout(watchdog); }
  };
  await run('head', async () => {
    await pick({ part: 'head' }, 'Head');
    await click(page, action('mirror-head'));
    await click(page, action('side-head-L'));
    await click(page, action('side-head-R'));
    if (!(await read()).params.tusks) await click(page, action('tusks-up'));
    if (!(await read()).params.ears) await click(page, action('ears-up'));
    await settleEdit('The right horn count increases independently', action('hornCount-up'),
      value => value.right?.hornCount === 2 && !!value.rings.horn2TipR && !value.rings.horn2TipL);
    await stepFields('hornRaise', 'hornApart', 'hornTurn', 'hornTilt', 'hornCount', 'hornDetail',
      'tuskRaise', 'tuskApart', 'tuskTurn', 'tuskTilt', 'tuskCount', 'tuskDetail',
      'earHeight', 'earApart', 'earTurn', 'earTilt');
    await click(page, action('mirror-head'));
    await result(page, stageBody, state => state.mirror.head && !Object.keys(state.right || {}).some(key => /^(ear|tusk|horn)/.test(key)),
      'Relinking the Head adopts the chosen side');
    console.log('PASS Round 8 head Mirror, lopsided counts, horn/tusk Details and all head placement step controls');
  });
  await run('hand', async () => {

    await pick({ part: 'hand', excludeDigit: true }, 'Hand');
    await choose('Hand', ['Fist', 'Fingers'], 'Fist');
    console.log('CHECKPOINT Hand Fist panel');
    await click(page, action('mirror-hand'));
    await click(page, action('side-hand-R'));
    await settleEdit('Right Fingers has five digits', action('hand-fingers'),
      state => state.right?.handType === 'Fingers' && Object.keys(tipPositions(state, 'finger', 'R')).length === 5);
    await choose('Hand', ['Fist', 'Fingers'], 'Fingers');
    console.log('CHECKPOINT right Fingers live controls');
    await stepFields('fingerCount', 'fingerLength', 'fingerThickness', 'fingerSpread', 'fingerCurl');
    if (!(await read()).right?.claws) await click(page, action('claws-up'));
    await stepFields('clawDetail', 'clawTurn', 'clawTilt', 'clawSpread');
    console.log('CHECKPOINT hand-wide and claw steps');
    await pick({ part: 'hand', kind: 'finger', index: 1, side: 'R' }, 'Finger 1', 'Right');
    await assertDigitOutline('finger', 1, 'R');
    before = await read();
    after = await settleEdit('The selected right finger turns', action('finger1Turn-up'),
      value => value.right?.finger1Turn > 0 &&
        JSON.stringify(tipPositions(value, 'finger', 'R').finger1TipR) !== JSON.stringify(tipPositions(before, 'finger', 'R').finger1TipR));
    const otherFingers = body => Object.fromEntries(Object.entries(tipPositions(body, 'finger', 'R'))
      .filter(([name]) => name !== 'finger1TipR'));
    assert.deepEqual(otherFingers(after), otherFingers(before));
    assert.deepEqual(tipPositions(after, 'finger', 'L'), {});
    await stepFields('finger1Length', 'finger1Thickness', 'finger1Spread', 'finger1Curl', 'finger1Turn');
    await pick({ part: 'hand', kind: 'finger', index: 5, side: 'R' }, 'Thumb', 'Right');
    await assertDigitOutline('finger', 5, 'R');
    await pick({ part: 'hand', excludeDigit: true }, 'Hand');
    await click(page, action('side-hand-R'));
    await settleEdit('Fist removes the right fingers', action('hand-fist'),
      state => state.right?.handType === 'Fist' && Object.keys(tipPositions(state, 'finger', 'R')).length === 0);
    await choose('Hand', ['Fist', 'Fingers'], 'Fist');
    console.log('CHECKPOINT Hand Fist panel');
    await click(page, action('mirror-hand'));
    console.log('PASS Round 8 Finger and Thumb picks and isolated right Finger 1 edit');
  });
  await run('foot', async () => {

    await pick({ part: 'foot', excludeDigit: true }, 'Foot');
    await choose('Foot', ['Block', 'Toes', 'Talon'], 'Block');
    await click(page, action('mirror-foot'));
    await click(page, action('side-foot-R'));
    await stepFields('footTaper', 'footLift', 'footSplit');
    await settleEdit('Right Toes creates five front toes', action('foot-toes'),
      state => state.right?.footType === 'Toes' && Object.keys(tipPositions(state, 'toe', 'R')).length === 5);
    await choose('Foot', ['Block', 'Toes', 'Talon'], 'Toes');
    await stepFields('toeCount', 'toeLength', 'toeThickness', 'toeSpread', 'toeCurl');
    await settleEdit('Right Talon has two front toes and one rear toe', action('foot-talon'),
      state => state.right?.footType === 'Talon' && Object.keys(tipPositions(state, 'toe', 'R')).length === 3);
    await choose('Foot', ['Block', 'Toes', 'Talon'], 'Talon');
    await stepFields('toeCount', 'backToe');
    if (!(await read()).right?.toeClaws) await click(page, action('toeClaws-up'));
    await stepFields('toeClawDetail', 'toeClawTurn', 'toeClawTilt', 'toeClawSpread');
    await pick({ part: 'foot', kind: 'toe', index: 3, side: 'R' }, 'Toe 3', 'Right');
    await assertDigitOutline('toe', 3, 'R');
    before = await read();
    after = await settleEdit('The selected rear toe turns', action('toe3Turn-up'),
      value => value.right?.toe3Turn > 0 &&
        JSON.stringify(tipPositions(value, 'toe', 'R').toe3TipR) !== JSON.stringify(tipPositions(before, 'toe', 'R').toe3TipR));
    assert.deepEqual(tipPositions(after, 'toe', 'R').toe1TipR, tipPositions(before, 'toe', 'R').toe1TipR);
    assert.deepEqual(tipPositions(after, 'toe', 'R').toe2TipR, tipPositions(before, 'toe', 'R').toe2TipR);
    assert.deepEqual(tipPositions(after, 'toe', 'L'), {});
    await stepFields('toe3Length', 'toe3Thickness', 'toe3Spread', 'toe3Curl', 'toe3Turn');
    await pick({ part: 'foot', excludeDigit: true }, 'Foot');
    await click(page, action('side-foot-R'));
    await settleEdit('Block removes the right toes', action('foot-block'),
      state => state.right?.footType === 'Block' && Object.keys(tipPositions(state, 'toe', 'R')).length === 0);
    await choose('Foot', ['Block', 'Toes', 'Talon'], 'Block');
    await click(page, action('mirror-foot'));
    console.log('PASS Round 8 Toe pick, Talon count and isolated right rear toe edit');
  });
  await run('armour', async () => {

    for (const [part, heading, ring] of [['chest','Chest','T3'], ['waist','Waist','T2'], ['hips','Hips','T1'],
      ['forearm','Forearm','A4L'], ['shin','Shin','L3L'], ['foot','Foot','Ft2L']]) {
      await pick({ part, excludeDigit: true }, heading);
      before = await read();
      const camera = (await settledPreview(page)).camera;
      after = await settleEdit(heading + ' Armour changes the visible outline', action(part + 'Armour-up'),
        value => value.params[part + 'Armour'] > 0 &&
          JSON.stringify(ringPositions(value, ring)) !== JSON.stringify(ringPositions(before, ring)));
      assert.deepEqual(after.faces, before.faces, heading + ' controls keep the triangle indices');
      assert.deepEqual(ringPositions(after, 'T7'), ringPositions(before, 'T7'));
      assert.deepEqual((await settledPreview(page)).camera, camera);
      await stepFields(part + 'Armour');
      if (part === 'chest') await stepFields('shoulderJointWidth');
      if (part === 'waist' || part === 'hips') await stepFields('belly', 'bellyHeight', 'bellyWidth', 'bellyDrop');
    }
    console.log('PASS Round 8 all six Armour controls and camera retention');
    await pick({ part: 'upper-arm', excludeDigit: true }, 'Upper arm');
    await stepFields('shoulderJointWidth');
    // Pull together is a way of moving: ticking and unticking it leave the body as it is.
    const joined = maker.getByRole('checkbox', { name: 'Pull together', exact: true });
    const still = (await settledPreview(page)).positions;
    for (const checked of [!(await joined.isChecked()), await joined.isChecked()]) {
      await click(page, joined);
      await page.waitForFunction(([element, on]) => element.checked === on, [await joined.elementHandle(), checked]);
      assert.deepEqual((await settledPreview(page)).positions, still, 'Pull together changed the body by itself');
    }
    console.log('PASS Round 8 shared Belly and Shoulder controls, and Pull together leaves the body alone');
  });
  await run('tail-hair', async () => {

    await pick({ part: 'hips' }, 'Hips');
    if (!(await read()).params.tail) await settleEdit('Tail is added', action('tail-up'), value => value.params.tail > 0);
    await choose('Tail end', ['Point', 'Spade', 'Tuft', 'Club'], 'Point');
    before = await read();
    await settleEdit('Spade tail adds end geometry', maker.getByRole('button', { name: 'Spade', exact: true }),
      value => value.counts.triangles > before.counts.triangles);
    await choose('Tail end', ['Point', 'Spade', 'Tuft', 'Club'], 'Spade');
    await settleEdit('Tail curls', action('tailCurl-up'), value => value.params.tailCurl > 0);
    for (const end of ['Tuft', 'Club', 'Point']) {
      await settleEdit('Tail end changes to ' + end, maker.getByRole('button', { name: end, exact: true }),
        value => value.params.tailEnd === end);
      await choose('Tail end', ['Point', 'Spade', 'Tuft', 'Club'], end);
    }
    await stepFields('tailCurl', 'tailSway', 'tailTip', 'tailDetail');

    const hairPart = (await read()).params.face ? 'face' : 'head';
    await pick({ part: hairPart }, hairPart === 'face' ? 'Face' : 'Head');
    before = await read();
    await settleEdit('Beard appears on the stage', action('beard-up'),
      value => value.params.beard > 0 && value.counts.triangles > before.counts.triangles);
    await choose('Beard', ['Full', 'Pointed', 'Forked'], 'Full');
    before = await read();
    await settleEdit('Forked beard updates the body', maker.getByRole('button', { name: 'Forked', exact: true }),
      value => JSON.stringify(value.positions) !== JSON.stringify(before.positions));
    await choose('Beard', ['Full', 'Pointed', 'Forked'], 'Forked');
    for (const style of ['Pointed', 'Full']) {
      await settleEdit('Beard changes to ' + style, maker.getByRole('button', { name: style, exact: true }),
        value => value.params.beardStyle === style);
      await choose('Beard', ['Full', 'Pointed', 'Forked'], style);
    }
    await click(page, action('moustache-up'));
    await stepFields('beard', 'beardWidth', 'moustache', 'moustacheDroop');
    if (hairPart === 'head') {
      await settleEdit('Face Detail makes the Mouth control available', action('face-detail'), value => value.params.face > 0);
      await pick({ part: 'face' }, 'Face');
    }
    if (!(await read()).params.mouth) await settleEdit('Mouth opens', action('mouth'), value => !!value.params.mouth);
    await pick({ part: 'face' }, 'Face');
    const still = await settledPreview(page);
    await click(page, action('test-mouth'));
    assert.equal(await action('test-mouth').getAttribute('aria-pressed'), 'true');
    await result(page, preview, value => value.positions.some((n, i) => n !== still.positions[i]),
      'The real mouth loop visibly moves the renderer geometry');
    await click(page, action('test-mouth'));
    assert.equal(await action('test-mouth').getAttribute('aria-pressed'), 'false');
    await result(page, preview, value => value.positions.every((n, i) => n === still.positions[i]),
      'Stopping Test mouth restores the authored static positions');
    console.log('PASS Round 8 Test mouth and stop on the shaped face with beard');
    console.log('PASS Round 8 Tail shapes and Beard choices change the stage');
    await result(page, drawnColours, entries => entries.some(entry => entry.ivory) && entries.some(entry => entry.blueGrey),
      'The renderer draws both ivory and blue-grey on the untextured body');
    await pick({ part: 'chest', excludeDigit: true }, 'Chest');
    await click(page, action('texture-choose'));
    const library = page.getByRole('dialog', { name: 'Material and Texture Library', exact: true });
    await click(page, library.locator('.tl-grid button.tl-tile').first());
    const useTexture = library.locator('[data-hotkey="texture-library:use-texture"]');
    await page.waitForFunction(button => !button.disabled, await useTexture.elementHandle(), { timeout: 120000 });
    const texturePath = await library.locator('.tl-details > code').first().innerText();
    await click(page, useTexture);
    await library.waitFor({ state: 'hidden' });
    await result(page, drawnColours, entries => entries.some(entry => entry.tex === texturePath && entry.loaded && !entry.hasColours) &&
      entries.some(entry => entry.ivory) && entries.some(entry => entry.blueGrey),
    'The chosen game texture overrides working colours on its actual mesh while other mesh colours remain');
    console.log('PASS Round 8 renderer working colours and a real textured mesh');
  });
  const remainingDigits = async (kind, part, choice, excluded) => {
    const title = part[0].toUpperCase() + part.slice(1);
    await pick({ part, excludeDigit: true }, title);
    await click(page, action('mirror-' + part));
    await click(page, action('side-' + part + '-R'));
    await settleEdit('The right ' + part + ' starts with five ' + kind + 's', action(part + '-' + choice),
      value => Object.keys(tipPositions(value, kind, 'R')).length === 5);
    const covered = [];
    for (const index of [1, 2, 3, 4, 5].filter(n => n !== excluded)) {
      const label = kind === 'finger' && index === 5 ? 'Thumb' : kind[0].toUpperCase() + kind.slice(1) + ' ' + index;
      await pick({ part, kind, index, side: 'R' }, label, 'Right');
      await assertDigitOutline(kind, index, 'R');
      const fields = ['Length', 'Thickness', 'Spread', 'Curl', 'Turn'].map(suffix => kind + index + suffix);
      await stepFields(...fields);
      const ids = fields.flatMap(key => ['up','down'].map(suffix => 'model-maker:' + key + '-' + suffix));
      covered.push(...ids);
      console.log('PASS ' + label + ' IDs ' + ids.join(', '));
    }
    assert.equal(new Set(covered).size, 40);
    console.log('PASS remaining ' + kind + ' independently bound IDs ' + covered.length + '/40');
  };
  if (focus === 'remaining-fingers') await run(focus, () => remainingDigits('finger', 'hand', 'fingers', 1));
  if (focus === 'remaining-toes') await run(focus, () => remainingDigits('toe', 'foot', 'toes', 3));
  if (focus === 'moustache') await run('moustache', async () => {
    const hairPart = (await read()).params.face ? 'face' : 'head';
    await pick({ part: hairPart }, hairPart === 'face' ? 'Face' : 'Head');
    const moustache = action('slider-moustache');
    assert.equal(Number(await moustache.getAttribute('max')), 17.466, 'Moustache uses the measured maximum');
    await stepFields('moustache');
    await click(page, action('moustache-up'));
    await stepFields('moustacheDroop');
    console.log('PASS Round 8 measured moustache range, visible step controls and droop');
  });
  await run('busy', async () => {

    if (focus === 'busy') {
      await clearPicked();
      await click(page, action('height-up'));
      await settledPreview(page);
    }
    before = await read();
    const confirm = page.locator('.model-maker-confirm');
    await click(page, action('mold-orc'));
    await confirm.waitFor();
    assert.equal(await confirm.getByRole('button', { name: 'Cancel', exact: true }).count(), 1);
    assert.equal(await confirm.getByRole('button', { name: 'OK', exact: true }).count(), 1);
    await click(page, confirm.getByRole('button', { name: 'Cancel', exact: true }));
    await confirm.waitFor({ state: 'hidden' });
    assert.deepEqual((await read()).positions, before.positions);
    await click(page, action('mold-orc'));
    await click(page, confirm.getByRole('button', { name: 'OK', exact: true }));
    await confirm.waitFor({ state: 'hidden' });
    await result(page, stageBody, value => value.name === 'Orc' && !value.params.beard, 'Replacement cleared the previous body');
    await settledPreview(page);
    await clearPicked();
    for (const level of [1, 2, 3]) {
      await settleEdit('Whole-body Polygons level ' + level, action('polygons-up'),
        value => value.polygons.chest === level && value.polygons.hips === level);
    }
    await watchBusyPaint(page, scope);
    const preDetail = await maker.locator('.model-maker-counts').textContent();
    await settleEdit('Large body Detail rebuild completes', action('detail-high'), value => value.detail === 'high');
    const detailFrames = await stopBusyPaint(page);
    assert.ok(detailFrames.some(frame => frame.working && frame.bodyCount === preDetail.trim()),
      'Large Detail change paints Working… while the old mesh is still present');
    assert.equal(await maker.locator('[aria-busy="true"]').count(), 0, 'Detail clears busy');
    await watchBusyPaint(page, scope);
    await click(page, action('create'));
    await maker.waitFor({ state: 'hidden' });
    const finishFrames = await stopBusyPaint(page);
    assert.ok(finishFrames.some(frame => frame.working), 'Finish shaping paints Working… before closing the stage');
    assert.equal(await page.locator(scope + '[aria-busy="true"]').count(), 0, 'Finish shaping clears busy');
    console.log('PASS Round 8 mold replacement and large body busy frames');
  });
}

module.exports = { verifyRound8, watchBusyPaint, stopBusyPaint };
