const assert = require('node:assert/strict');
const path = require('node:path');
const { appTarget, launchApp, closeApp, root } = require('./helpers/app.cjs');
const { fixturePath, gameFolder } = require('./helpers/fixtures.cjs');

const report = [];
const preview = '.sfx-stage .game-preview-root';
const speed = seq => seq._AnimationSpeed?.percent ?? 100;
const duration = seq => seq.Interval[1] - seq.Interval[0];

async function drag(page, locator, offset) {
  const box = await locator.boundingBox();
  assert.ok(box);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + offset, y, { steps: 8 });
  await page.mouse.up();
}

async function main() {
  assert.ok(appTarget().packaged);
  assert.equal(process.env.MDLXL_SUITE_HIDDEN, '1');
  const fixture = fixturePath(process.argv[2] || 'transfer-grunt');
  assert.match(path.basename(fixture), /^(orc__grunt|human__footman)\.mdx$/i);
  const { app, page, errors } = await launchApp({
    fixture, out: path.join(root, 'out', 'wraith-controls'), env: { MDLVIS_GAME_DATA: await gameFolder() },
    bounds: { x: 0, y: 0, width: 1450, height: 960 },
    args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
  });
  const docBytes = async () => Buffer.from(await page.evaluate(() => Array.from(mdlxlProbe().session.doc.serialize('mdx'))));
  const sequences = () => page.evaluate(() => mdlxlProbe().session.doc.model.Sequences);
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const open = async () => {
    await button(page, 'Surface Effects').click();
    const fx = page.getByRole('dialog', { name: 'Surface Effects', exact: true });
    await fx.getByLabel('Find a surface effect').fill('Wraith Strike');
    await button(fx, 'Wraith Strike').click();
    return fx;
  };
  const apply = async (fx, name, original, expectedSpeed, expectedDuration) => {
    await fx.getByLabel('Copy name', { exact: true }).fill(name);
    await button(fx, 'Apply').click();
    await fx.waitFor({ state: 'hidden' });
    await page.waitForFunction(name => {
      const probe = mdlxlProbe();
      return probe.session?.doc.model.Sequences[probe.props?.sequenceIndex]?.Name === name;
    }, name);
    const changed = await sequences();
    assert.equal(changed.length, original.length + 1);
    const authored = ({ _AnimationSpeed, ...fields }) => ({ ...fields, percent: _AnimationSpeed?.percent ?? 100 });
    assert.deepEqual(changed.slice(0, -1).map(authored), original.map(authored));
    assert.equal(changed.at(-1).Name, name);
    assert.equal(speed(changed.at(-1)), expectedSpeed);
    assert.ok(Math.abs(duration(changed.at(-1)) - expectedDuration) <= 1);
    report.push({ copy: name, percent: speed(changed.at(-1)), duration: duration(changed.at(-1)) });
  };
  const undo = async (name, originalBytes) => {
    await page.keyboard.press('Control+z');
    await page.waitForFunction(name => !mdlxlProbe().session.doc.model.Sequences.some(seq => seq.Name === name), name);
    assert.deepEqual(await docBytes(), originalBytes);
    report.push('Undo restored original MDX bytes');
  };
  try {
    await page.waitForFunction(file => mdlxlProbe().session?.path?.endsWith(file), path.basename(fixture), { timeout: 45000 });
    await button(page, 'Animations').click();
    const original = await sequences();
    const originalBytes = await docBytes();
    const fx = await open();
    const sourceField = fx.getByLabel('Source attack', { exact: true });
    const source = original[Number(await sourceField.inputValue())];
    report.push({ model: path.basename(fixture), animation: source.Name, percent: speed(source), duration: duration(source) });
    await page.waitForFunction(selector => !!mdlxlProbe(selector).runtime?.captureApi.isReady, preview);
    const fxBox = await fx.locator(preview).boundingBox();
    assert.ok(fxBox);
    const originalCamera = await page.evaluate(selector => mdlxlProbe(selector).runtime.controls.object.position.toArray(), preview);
    await page.mouse.move(fxBox.x + fxBox.width * .72, fxBox.y + fxBox.height * .4);
    await page.mouse.down();
    await page.mouse.move(fxBox.x + fxBox.width * .72 + 53, fxBox.y + fxBox.height * .4 + 13, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(({ selector, originalCamera }) => mdlxlProbe(selector).runtime?.controls.object.position.toArray().some((value, i) => Math.abs(value - originalCamera[i]) > 1), { selector: preview, originalCamera });
    report.push('Real mouse drag rotated FX preview');

    const twitch = fx.getByRole('combobox', { name: 'Twitch', exact: true });
    const twitchCount = () => twitch.locator('option:not([value=""])').count();
    const initialCount = await twitchCount();
    assert.ok(initialCount >= 3);
    await twitch.selectOption(String(initialCount - 1));
    const vanish = fx.getByRole('slider', { name: 'Vanish mark', exact: true });
    const solid = fx.getByRole('slider', { name: 'Reappear mark', exact: true });
    const detectedVanish = Number(await vanish.getAttribute('aria-valuenow'));
    const gap = Number(await solid.getAttribute('aria-valuenow')) - detectedVanish;
    const track = await fx.getByLabel('Attack frame').boundingBox();
    await drag(page, vanish, (gap - 75) * (track.width - 12) / duration(source));
    assert.equal(await twitchCount(), initialCount - 1);
    assert.equal(await twitch.inputValue(), String(initialCount - 2));
    report.push('Dragging the vanish mark retained a valid recovery twitch selection');
    const chosenSource = await sourceField.inputValue();
    await sourceField.selectOption(String((Number(chosenSource) + 1) % original.length));
    await sourceField.selectOption(chosenSource);
    const beforeCount = await twitchCount();
    await button(fx, 'Add twitch').click();
    assert.equal(await twitchCount(), beforeCount + 1);
    const added = await twitch.inputValue();
    const field = fx.getByRole('spinbutton', { name: 'Duration (ms)', exact: true });
    const start = fx.getByRole('slider', { name: 'Twitch start', exact: true });
    const end = fx.getByRole('slider', { name: 'Twitch end', exact: true });
    const frame = async mark => Number(await mark.getAttribute('aria-valuenow'));
    for (const [mark, other, offset, label] of [[start, end, -8, 'start'], [end, start, 8, 'end']]) {
      const first = await frame(mark);
      const second = await frame(other);
      const length = await field.inputValue();
      await drag(page, mark, offset);
      if (await frame(mark) === first) await drag(page, mark, -offset);
      assert.notEqual(await frame(mark), first, label + ' diamond frame');
      assert.equal(await frame(other), second, label + ' drag held opposite endpoint');
      assert.notEqual(await field.inputValue(), length, label + ' drag changed duration');
    }
    const value = Number(await field.inputValue()) - 2;
    await field.fill(String(value));
    await field.press('Tab');
    assert.equal(Number(await field.inputValue()), value);
    const listed = await twitch.locator('option:not([value=""])').evaluateAll(options => options.map(option => option.value));
    const remove = listed.find(value => value !== added) ?? added;
    await twitch.selectOption(remove);
    await button(fx, 'Remove twitch').click();
    assert.equal(await twitchCount(), beforeCount);
    await button(fx, 'Fit to attack').click();
    assert.equal(await twitchCount(), beforeCount);
    report.push('Add, both endpoint drags, direct duration change, selection/removal and Fit to attack passed');

    // Reset timing: the marks and twitches return to where they were detected.
    const reset = button(fx, 'Reset timing');
    await drag(page, vanish, 14);
    assert.notEqual(await frame(vanish), detectedVanish);
    await reset.click();
    assert.equal(await frame(vanish), detectedVanish);
    assert.equal(await twitchCount(), initialCount);
    assert.ok(await reset.isDisabled());
    report.push('Reset timing restored the detected marks and twitches');

    // What the preview shows is the model Apply writes: read the strike's parts from it.
    const look = () => page.evaluate(({ selector, source }) => {
      const { model, sequenceIndex } = mdlxlProbe(selector).props, base = mdlxlProbe().session.doc.model;
      const [a, b] = model.Sequences[sequenceIndex].Interval;
      const shell = model.Geosets.length > base.Geosets.length ? model.Geosets.length - 1 : -1;
      const anim = model.GeosetAnims.find(item => item.GeosetId === shell);
      const added = model.ParticleEmitters2.slice(base.ParticleEmitters2.length);
      const clouds = added.filter(node => node.Name.startsWith('Wraith Strike cloud')), burst = added.filter(node => / hit /.test(node.Name));
      const weapon = added.filter(node => !clouds.includes(node) && !burst.includes(node));
      const ribbons = model.RibbonEmitters.slice(base.RibbonEmitters.length);
      // The body hides when its geosets have more hidden keys in the copy than in the attack it was copied from.
      const zeros = (from, [lo, hi]) => base.Geosets.reduce((count, _, id) => count + (from.GeosetAnims.find(item => item.GeosetId === id)?.Alpha?.Keys?.filter(key => key.Frame >= lo && key.Frame <= hi && key.Vector[0] === 0).length ?? 0), 0);
      const hides = zeros(model, [a, b]) > zeros(base, base.Sequences[source].Interval);
      let far = 0;
      if (shell >= 0) for (const value of model.Geosets[shell].Vertices) far = Math.max(far, Math.abs(value));
      return {
        vanish: hides ? 1 : 0, shell: shell >= 0 ? 1 : 0, tint: anim ? Array.from(anim.Color, value => Math.round(value * 100) / 100) : null,
        glow: anim ? Math.max(...anim.Alpha.Keys.filter(key => key.Frame >= a && key.Frame <= b).map(key => key.Vector[0])) : 0, thickness: far,
        clouds: clouds.length, cloudRate: clouds[0]?.EmissionRate ?? 0,
        trail: ribbons.length, trailLife: ribbons[0]?.LifeSpan ?? 0,
        particles: weapon.length, particleRate: weapon[0]?.EmissionRate ?? 0,
        burst: burst.length, burstSize: burst[0]?.ParticleScaling[1] ?? 0,
      };
    }, { selector: preview, source: Number(chosenSource) });
    const until = async (check, message) => {
      let seen;
      for (let i = 0; i < 100; i++) { seen = await look(); if (check(seen)) return seen; await page.waitForTimeout(50); }
      assert.fail(message + ' ' + JSON.stringify(seen));
    };
    const box = label => fx.getByRole('checkbox', { name: 'Enable ' + label, exact: true });
    const spirit = await until(state => state.shell === 1, 'Spirit preview');
    assert.deepEqual([spirit.particles, spirit.burst], [0, 0]);
    assert.equal(await box('Weapon particles').isChecked(), false);

    // Variation: Fire turns on the weapon particles and the hit burst and recolours the body glow.
    const variation = fx.getByLabel('Variation', { exact: true });
    assert.equal(await variation.locator('option').count(), 10);
    await variation.selectOption('fire');
    const fire = await until(state => state.particles > 0 && state.burst === 2 && state.tint[0] > state.tint[1] && state.tint[1] > state.tint[2], 'Fire preview');
    assert.ok(await box('Weapon particles').isChecked());
    assert.ok(await box('Hit burst').isChecked());
    report.push('Fire variation added its particles and burst');

    // Colour: a chosen colour tints the glow; Reset colour returns the variation's own.
    const resetColour = button(fx, 'Reset colour');
    assert.ok(await resetColour.isDisabled());
    await fx.getByLabel('RGB tint', { exact: true }).fill('#3366ff');
    await until(state => state.tint?.join() === '0.2,0.4,1', 'Chosen colour');
    await resetColour.click();
    await until(state => state.tint?.join() === fire.tint.join(), 'Reset colour');
    assert.ok(await resetColour.isDisabled());
    report.push('Colour and Reset colour passed');

    // Each part: its row shows its sliders, - and + move one step, and its switch removes and restores it.
    const parts = [
      ['vanish', 'Disappearing', []],
      ['shell', 'Body glow', [['Glow', 'glow', -1, 1], ['Thickness', 'thickness', 1, 1]]],
      ['clouds', 'Clouds', [['Amount', 'cloudRate', 1, 1]]],
      ['trail', 'Weapon trail', [['Length', 'trailLife', -1, 5]]],
      ['particles', 'Weapon particles', [['Amount', 'particleRate', 1, 1]]],
      ['burst', 'Hit burst', [['Size', 'burstSize', 1, 1]]],
    ];
    for (const [id, label, sliders] of parts) {
      await button(fx, label).click();
      assert.equal(await fx.locator('.wraith-controls h4.fx-selected').innerText(), label);
      for (const [name, fact, direction, steps] of sliders) {
        const slider = fx.getByRole('slider', { name, exact: true });
        const before = await look(), value = Number(await slider.inputValue());
        const step = word => fx.getByRole('button', { name: 'One step ' + word + ' ' + name, exact: true });
        for (let i = 0; i < steps; i++) await step(direction > 0 ? 'up' : 'down').click();
        assert.ok(direction * (Number(await slider.inputValue()) - value) > 0, label + ' ' + name + ' slider moved');
        await until(state => direction * (state[fact] - before[fact]) > 1e-6, label + ' ' + name + ' changed the preview');
        for (let i = 0; i < steps; i++) await step(direction > 0 ? 'down' : 'up').click();
        assert.ok(Math.abs(Number(await slider.inputValue()) - value) < 1e-6, label + ' ' + name + ' stepped back');
        await until(state => Math.abs(state[fact] - before[fact]) < 1e-6, label + ' ' + name + ' restored the preview');
      }
      const shown = (await look())[id];
      assert.ok(shown > 0, label + ' is in the preview');
      await box(label).click();
      await until(state => state[id] === 0, label + ' switched off');
      for (const [name] of sliders) assert.ok(await fx.getByRole('slider', { name, exact: true }).isDisabled(), label + ' ' + name + ' disabled while off');
      await box(label).click();
      await until(state => state[id] === shown, label + ' switched on');
    }
    report.push('Every part: row, slider steps and switch passed');

    // The tracks say what they do: each mark is named under its diamond and the hidden stretches are shaded.
    const names = fx.locator('.wraith-marks .wraith-mark-name');
    assert.deepEqual(await names.allInnerTexts(), ['Vanish', 'Reappear', 'Hit', 'End of hit']);
    const centre = async locator => { const rect = await locator.boundingBox(); return rect.x + rect.width / 2; };
    assert.ok(Math.abs(await centre(names.nth(0)) - await centre(vanish)) < 3, 'the Vanish name sits under its diamond');
    const bands = fx.locator('.wraith-marks .wraith-hidden'), twitchBands = fx.locator('.wraith-spans .wraith-hidden');
    assert.ok(await bands.count() >= 2);
    assert.equal(await twitchBands.count(), await bands.count());
    const first = await bands.first().boundingBox();
    assert.ok(Math.abs(first.x - await centre(vanish)) < 3, 'the first hidden stretch starts at Vanish');
    const caption = fx.locator('.wraith-caption small');
    assert.equal(await caption.innerText(), 'Body reappears briefly');
    const legend = fx.locator('.wraith-marks .wraith-legend');
    assert.equal(await legend.innerText(), 'Body hidden');
    // The name follows its diamond while it is dragged.
    const nameBefore = await centre(names.nth(0));
    const grip = await vanish.boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 + 16, grip.y + grip.height / 2, { steps: 6 });
    assert.ok(await centre(names.nth(0)) - nameBefore > 8, 'the name moved with the held diamond');
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2, { steps: 6 });
    await page.mouse.up();
    // Disappearing off: the body stays visible, the effect stays, and the tracks stop showing hidden stretches.
    const withBody = await look();
    await box('Disappearing').click();
    const kept = await until(state => state.vanish === 0, 'Disappearing off');
    assert.deepEqual({ ...kept, vanish: 1 }, withBody, 'only the body switching left the preview');
    assert.equal(await bands.count(), 0);
    assert.equal(await legend.count(), 0);
    assert.equal(await caption.innerText(), 'Effect flashes briefly');
    await box('Disappearing').click();
    await until(state => state.vanish === 1, 'Disappearing on');
    assert.ok(await bands.count() >= 2);
    report.push('Named marks, shaded hidden stretches and the Disappearing switch passed');

    const normalName = 'Attack - Wraith Strike QA';
    const shown = await look();
    await apply(fx, normalName, original, speed(source), duration(source));
    const written = await page.evaluate(() => mdlxlProbe().session.doc.model.ParticleEmitters2.map(node => node.Name));
    assert.equal(written.filter(name => / hit /.test(name)).length, shown.burst);
    assert.ok(written.includes('Wraith Strike hit flash'));
    await undo(normalName, originalBytes);

    assert.deepEqual(errors, []);
  } catch (error) {
    report.push(error.stack);
    throw error;
  } finally {
    console.log(JSON.stringify(report, null, 2));
    await closeApp(app);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
