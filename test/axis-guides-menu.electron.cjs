const assert = require('node:assert/strict');
const path = require('node:path');
const { launchApp, closeApp, clickMenu } = require('./helpers/app.cjs');
const { fixturePath } = require('./helpers/fixtures.cjs');

(async () => {
  const { app, page, errors } = await launchApp({ fixture: fixturePath('footman'), out: path.resolve('out/axis-guides-menu'),
    settings: { preferences: { language: 'en', graphics: { pauseWhenHidden: false } } } });
  try {
    const click = async locator => {
      await locator.waitFor();
      const box = await locator.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const bar = page.getByRole('menubar', { name: 'Application menu' });
    const view = bar.getByRole('menuitem', { name: 'View', exact: true });
    const menu = bar.getByRole('menu', { name: 'View', exact: true });
    const axes = menu.getByRole('menuitemcheckbox', { name: 'Axis guides', exact: true });
    const search = page.getByPlaceholder('Search commands', { exact: true });
    // A Mac has no in-window menu: the same View menu is the native menu bar (its labels carry "\t<key>").
    const mac = process.platform === 'darwin';
    const nativeAxes = () => app.evaluate(({ Menu }) => { const viewMenu = Menu.getApplicationMenu()?.items.find(item => item.label.replace('&', '') === 'View'); const item = viewMenu?.submenu.items.find(entry => entry.label.split('\t')[0] === 'Axis guides'); return item ? { checked: item.checked, enabled: item.enabled } : null; });
    const settledAxes = async test => { const end = Date.now() + 5000; let state; do { state = await nativeAxes(); if (test(state)) return state; await new Promise(resolve => setTimeout(resolve, 50)); } while (Date.now() < end); return state; };
    const openSearch = async () => {
      await page.keyboard.press('Control+F2');
      await search.waitFor();
      await page.keyboard.type('Axis guides');
    };
    if (mac) {
      const first = await settledAxes(state => state);
      assert.ok(first, 'Vertex editor offers Axis guides');
      await clickMenu(app, 'Axis guides');
      assert.notEqual((await settledAxes(state => state && state.checked !== first.checked))?.checked, first.checked);
    } else {
    await click(view);
    assert.equal(await axes.count(), 1, 'Vertex editor offers Axis guides');
    const before = await axes.getAttribute('aria-checked');
    await click(axes);
    await click(view);
    assert.notEqual(await axes.getAttribute('aria-checked'), before);
    await page.keyboard.press('Escape');
    }
    await openSearch();
    assert.equal(await page.getByRole('option').filter({ hasText: 'Axis guides' }).count(), 1);
    await page.keyboard.press('Escape');
    await click(page.getByRole('button', { name: 'Animations', exact: true }));
    if (mac) assert.equal(await settledAxes(state => !state), null, 'clean Animations cannot display Axis guides');
    else {
    await click(view);
    assert.equal(await axes.count(), 0, 'clean Animations cannot display Axis guides');
    await page.keyboard.press('Escape');
    }
    await openSearch();
    assert.equal(await page.getByRole('option').filter({ hasText: 'Axis guides' }).count(), 0);
    await page.keyboard.press('Escape');
    await click(page.getByRole('button', { name: 'Movement', exact: true }));
    await click(page.getByRole('button', { name: 'Portrait settings', exact: true }));
    await click(page.getByRole('button', { name: 'New Camera', exact: true }));
    await page.getByRole('button', { name: 'Full Model View', exact: true }).waitFor();
    if (mac) assert.equal((await settledAxes(state => state && !state.enabled))?.enabled, false, 'portrait camera hides the axes, so the View toggle is disabled');
    else {
    await click(view);
    assert.equal(await axes.isEnabled(), false, 'portrait camera hides the axes, so the View toggle is disabled');
    await page.keyboard.press('Escape');
    }
    await openSearch();
    assert.equal(await page.getByRole('option').filter({ hasText: 'Axis guides' }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS Axis guides toggles in Vertex View, stays out of clean Animations, and is disabled in portrait-camera View');
  } finally { await closeApp(app); }
})().catch(error => { console.error(error); process.exitCode = 1; });
