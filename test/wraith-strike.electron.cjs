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
    const solid = fx.getByRole('slider', { name: 'Solid mark', exact: true });
    const gap = Number(await solid.getAttribute('aria-valuenow')) - Number(await vanish.getAttribute('aria-valuenow'));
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
    const slower = scope => scope.getByRole('checkbox', { name: 'Slow copy by 5%', exact: true });
    assert.equal(await slower(fx).isChecked(), false);
    await slower(fx).check();
    await button(fx, 'Fit to attack').click();
    assert.equal(await twitchCount(), beforeCount);
    assert.equal(await slower(fx).isChecked(), false);
    report.push('Add, both endpoint drags, direct duration change, selection/removal and Fit to attack passed');

    const normalName = 'Attack - Wraith Strike QA';
    await apply(fx, normalName, original, speed(source), duration(source));
    await undo(normalName, originalBytes);

    const slowerFx = await open();
    await slowerFx.getByLabel('Source attack', { exact: true }).selectOption(String(original.indexOf(source)));
    assert.equal(await slower(slowerFx).isChecked(), false);
    await slower(slowerFx).check();
    const slowName = 'Attack - Wraith Strike Slow QA';
    const reducedSpeed = Math.round(speed(source) * .95);
    await apply(slowerFx, slowName, original, reducedSpeed, duration(source) * speed(source) / reducedSpeed);
    assert.ok(reducedSpeed >= speed(source) * .9);
    await undo(slowName, originalBytes);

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
