const assert = require('node:assert/strict');
const path = require('node:path');
const { appDist, clickMenu, closeApp, launchApp, prepareWindow } = require('./helpers/app.cjs');
const { fixturePath } = require('./helpers/fixtures.cjs');

const managers = [
  ['Surface Effects', 'K'], ['Material Manager', 'M'], ['Texture Manager', 'T'],
  ['Object Manager', 'O'], ['Geoset Manager', 'G'], ['Geoset Animation Manager', 'H'],
  ['Sequence Manager', 'Q'], ['Texture Animation Manager', 'X'], ['Global Sequence Manager', 'L'],
];
const fixture = fixturePath('citadel-footman');
const editorNames = ['Vertices', 'Bones', 'Movement', 'Animations', 'Citadel Paint', 'Showcase'];
const tabs = page => page.locator('.editor-modules > button').evaluateAll(rows => rows.map(row => row.getAttribute('aria-label')));
const nativeMenus = app => app.evaluate(({ Menu }) => {
  const read = menu => menu.items.map(item => ({
    label: item.label.replace('&', ''), accelerator: item.accelerator, register: item.registerAccelerator,
    children: item.submenu && read(item.submenu),
  }));
  return read(Menu.getApplicationMenu());
});
const menuItem = (menus, group, label) => menus.find(menu => menu.label === group).children.find(item => item.label === label);

(async () => {
  const { app, page, errors } = await launchApp({
    out: path.resolve('out/manager-menu-hotkeys'), fixture,
    settings: { preferences: { language: 'en', learn: { enabled: false } } },
  });
  try {
    await page.getByRole('tab', { name: path.basename(fixture), exact: true }).waitFor();
    assert.deepEqual(await tabs(page), editorNames);
    // A Mac has no in-window menu: its system menu bar carries the same Managers menu and shortcuts.
    if (process.platform === 'darwin') {
      const menus = await nativeMenus(app);
      assert.equal(await page.getByRole('menubar', { name: 'Application menu' }).count(), 0, 'a Mac uses its own menu bar');
      // Mac menu labels carry their key after a tab ("Material Manager…\tAlt+M").
      const entries = menus.find(menu => menu.label === 'Managers').children.map(item => ({ ...item, name: item.label.split('\t')[0], key: item.accelerator || item.label.split('\t')[1] }));
      assert.deepEqual(entries.map(item => item.name), managers.map(([label]) => label + '…'));
      for (const [name, key] of managers) {
        const entry = entries.find(item => item.name === name + '…');
        assert.equal(entry.key, 'Alt+' + key, name);
        await page.keyboard.press('Alt+' + key.toLowerCase());
        const popup = page.getByRole('dialog', { name, exact: true });
        await popup.locator('[data-hotkey="close"][aria-keyshortcuts="Escape"]').waitFor();
        await page.keyboard.press('Escape');
        await popup.waitFor({ state: 'detached' });
      }
      await clickMenu(app, 'Material Manager…');
      await page.getByRole('dialog', { name: 'Material Manager', exact: true }).waitFor();
      assert.deepEqual(errors, []);
      console.log('PASS Mac menu bar: nine manager entries with Option shortcuts; each shortcut and the menu open its manager');
      return;
    }
    const bar = page.getByRole('menubar', { name: 'Application menu' });
    assert.equal(await bar.count(), 1, 'Windows shows the MDLxL menu bar');
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMenuBarVisible()), false);
    const openMenu = name => bar.getByRole('menuitem', { name, exact: true }).click();
    const popupMenu = name => bar.getByRole('menu', { name, exact: true });
    await openMenu('Managers');
    const managerMenu = popupMenu('Managers');
    const managerLabels = managerMenu.getByRole('menuitem');
    assert.deepEqual(await managerLabels.locator('.desktop-menu-label').allTextContents(), managers.map(([name]) => name + '…'));
    assert.deepEqual(await managerLabels.locator('kbd').allTextContents(), managers.map(([, key]) => 'Alt+' + key));
    const shortcutStyles = await managerLabels.evaluateAll(rows => rows.map(row => {
      const label = row.querySelector('.desktop-menu-label'), key = row.querySelector('kbd');
      const text = document.createRange();
      text.selectNodeContents(key);
      return {
        gap: text.getBoundingClientRect().left - label.getBoundingClientRect().right,
        opacity: Number(getComputedStyle(key).opacity), right: text.getBoundingClientRect().right,
        rowBackground: getComputedStyle(row).backgroundColor,
      };
    }));
    assert.ok(shortcutStyles.every(style => style.gap >= 29 && style.opacity >= .7 && style.opacity <= .8), 'the shortcut column has breathing room and lighter text');
    assert.ok(shortcutStyles.every(style => Math.abs(style.right - shortcutStyles[0].right) < 1), 'Windows shortcuts line up on the right');
    assert.ok(shortcutStyles.every(style => style.rowBackground === 'rgba(0, 0, 0, 0)'), 'idle menu rows have a plain background');
    await managerMenu.getByRole('menuitem', { name: 'Material Manager…', exact: true }).click();
    const openedMaterial = page.getByRole('dialog', { name: 'Material Manager', exact: true });
    await openedMaterial.waitFor();
    await page.keyboard.press('Escape');
    await openedMaterial.waitFor({ state: 'detached' });

    await page.keyboard.press('Alt+f');
    await popupMenu('File').waitFor();
    await page.keyboard.press('ArrowDown');
    const recent = popupMenu('File').getByRole('menuitem', { name: 'Recent Files', exact: true });
    assert.equal(await recent.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('ArrowRight');
    await popupMenu('Recent Files').waitFor();
    await page.keyboard.press('Escape');
    await popupMenu('Recent Files').waitFor({ state: 'detached' });
    assert.equal(await recent.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('Escape');
    await popupMenu('File').waitFor({ state: 'detached' });
    await page.keyboard.press('F10');
    await page.keyboard.press('ArrowDown');
    await popupMenu('File').waitFor();
    await page.keyboard.press('Escape');
    await popupMenu('File').waitFor({ state: 'detached' });

    await openMenu('Settings');
    await popupMenu('Settings').getByRole('menuitem', { name: 'Toolbar', exact: true }).hover();
    await popupMenu('Toolbar').getByRole('menuitemradio', { name: 'Trim', exact: true }).click();
    await page.locator('.classic-app[data-toolbar="trim"]').waitFor();
    await openMenu('Settings');
    await popupMenu('Settings').getByRole('menuitem', { name: 'Toolbar', exact: true }).hover();
    await popupMenu('Toolbar').getByRole('menuitemradio', { name: 'Graphic', exact: true }).click();
    await page.locator('.classic-app:not([data-toolbar])').waitFor();
    await openMenu('View');
    const status = await page.locator('.classic-status').boundingBox();
    await page.mouse.click(status.x + status.width / 2, status.y + status.height / 2);
    await popupMenu('View').waitFor({ state: 'detached' });
    await openMenu('View');
    // Vertices and Animations have no Bones switch since the Objects display (PR #648); both have Grid.
    const viewGrid = popupMenu('View').getByRole('menuitemcheckbox', { name: 'Grid', exact: true });
    const quickGrid = page.locator('.quick-display [data-hotkey="grid"]');
    const wasChecked = await quickGrid.isChecked();
    assert.equal(await viewGrid.getAttribute('aria-checked'), String(wasChecked));
    await viewGrid.click();
    assert.equal(await quickGrid.isChecked(), !wasChecked, 'the mouse route toggles the same View setting');

    const { translate, LANGUAGES, loadLanguage } = await import('../src/localization.js');
    await Promise.all(LANGUAGES.map(({ id }) => loadLanguage(id)));
    await openMenu('Settings');
    await popupMenu('Settings').getByRole('menuitem', { name: 'Language', exact: true }).hover();
    await popupMenu('Language').getByRole('menuitemradio', { name: 'Français', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.lang === 'fr');
    const frSettings = translate('Settings', 'fr'), frLanguage = translate('Language', 'fr');
    await openMenu(frSettings);
    await popupMenu(frSettings).getByRole('menuitem', { name: frLanguage, exact: true }).hover();
    await popupMenu(frLanguage).getByRole('menuitemradio', { name: 'English', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    await bar.getByRole('menuitem', { name: 'Settings', exact: true }).waitFor();
    await page.keyboard.press('F5');
    await page.getByRole('button', { name: 'Animations', exact: true, pressed: true }).waitFor();
    const grid = page.locator('.quick-display [data-hotkey="grid"]');
    await page.waitForFunction(() => document.querySelector('.quick-display [data-hotkey="grid"]')?.getAttribute('data-hotkey-shortcuts'));
    const gridKey = await grid.getAttribute('data-hotkey-shortcuts');
    const menus = await nativeMenus(app);
    assert.equal(menuItem(menus, 'View', 'Grid').accelerator, gridKey, 'View shows the shortcut assigned to Quick Display Grid');
    const gridVisible = await grid.isChecked();
    await page.keyboard.press(gridKey);
    assert.equal(await grid.isChecked(), !gridVisible, 'the shortcut shown in View toggles Grid');
    assert.equal(menuItem(menus, 'Modules', 'Managers'), undefined);
    assert.deepEqual(menus.find(menu => menu.label === 'Managers').children.map(item => item.label), managers.map(([label]) => label + '…'));
    for (const [name, key] of managers) {
      const entry = menuItem(menus, 'Managers', name + '…');
      assert.equal(entry.accelerator, 'Alt+' + key, name);
      assert.equal(entry.register, false, name);
      await page.keyboard.press('Alt+' + key.toLowerCase());
      const popup = page.getByRole('dialog', { name, exact: true });
      await popup.locator('[data-hotkey="close"][aria-keyshortcuts="Escape"]').waitFor();
      await page.keyboard.press('Escape');
      await popup.waitFor({ state: 'detached' });
      assert.equal(await page.getByRole('button', { name: 'Animations', exact: true, pressed: true }).count(), 1, name);
    }
    await clickMenu(app, 'Material Manager…');
    const material = page.getByRole('dialog', { name: 'Material Manager', exact: true });
    await material.waitFor();
    await material.getByRole('navigation', { name: 'Resource managers' }).getByRole('button', { name: 'Model', exact: true }).click();
    const model = page.getByRole('dialog', { name: 'Model Manager', exact: true });
    await model.waitFor();
    await model.getByRole('button', { name: 'Close Model Manager', exact: true }).click();
    await model.waitFor({ state: 'detached' });

    await page.keyboard.press('Control+k');
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settings.getByRole('textbox', { name: 'Search Hotkeys', exact: true }).fill('Material Manager');
    const binding = settings.getByRole('row', { name: /^Material Manager Resources/ });
    await binding.getByRole('button', { name: 'Remove Alt+M from Material Manager', exact: true }).click();
    await binding.getByRole('button', { name: 'Assign shortcut to Material Manager', exact: true }).click();
    await settings.getByLabel('Press a key combination', { exact: true }).waitFor();
    await page.keyboard.press('Control+F9');
    await settings.getByRole('button', { name: 'Assign shortcut', exact: true }).click();
    await settings.getByRole('button', { name: 'Close Settings', exact: true }).click();
    await settings.waitFor({ state: 'detached' });
    await app.evaluate(async ({ Menu }) => {
      const end = Date.now() + 5000;
      while (Date.now() < end) {
        const material = Menu.getApplicationMenu().items.find(item => item.label === 'Managers').submenu.items.find(item => item.label === 'Material Manager…');
        if (material.accelerator === 'Ctrl+F9') return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw Error('Material Manager menu still shows the old shortcut after rebinding');
    });

    await openMenu('Managers');
    await managerMenu.getByRole('menuitem', { name: 'Material Manager…', exact: true }).getByText('Ctrl+F9', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await managerMenu.waitFor({ state: 'detached' });
    await page.keyboard.press('Control+F9');
    await material.waitFor();
    await page.keyboard.press('Escape');
    await material.waitFor({ state: 'detached' });

    const opened = app.waitForEvent('window');
    await app.evaluate(async ({ BrowserWindow }, file) => {
      globalThis.menuBrowser = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      globalThis.menuBrowser.setMenu(null);
      await globalThis.menuBrowser.loadFile(file);
    }, path.join(appDist(), 'index.html'));
    const browser = await opened;
    await prepareWindow(app, browser, { errors });
    await browser.locator('.classic-menu').waitFor();
    assert.deepEqual(await tabs(browser), editorNames);
    const checks = [
      ['File', 'open', 'Ctrl+O'], ['Edit', 'undo', 'Ctrl+Z'], ['Shape', 'shape:bend', 'Shift+B'],
      ['View', 'grid', 'Shift+G'], ['Modules', 'vertices', 'F1'], ['Settings', 'settings', 'Ctrl+,'],
      ['Help', 'launcher', 'Ctrl+F2'],
    ];
    for (const [group, action, expected] of checks) {
      const menu = browser.locator('.classic-menu details').filter({ has: browser.getByText(group, { exact: true }).and(browser.locator('summary')) });
      await menu.locator('summary').click();
      const key = menu.locator(`button[data-hotkey="${action}"] kbd`);
      await key.waitFor();
      assert.equal(await key.innerText(), expected, group);
      await menu.locator('summary').click();
    }
    const menu = browser.locator('.classic-menu details').filter({ has: browser.getByText('Managers', { exact: true }).and(browser.locator('summary')) });
    await menu.locator('summary').click();
    const keys = menu.locator('kbd');
    assert.ok((await keys.allInnerTexts()).includes('Alt+K'));
    const materialRow = menu.locator('button[data-hotkey="Materials"]');
    assert.equal(await materialRow.locator('kbd').innerText(), 'Ctrl+F9');
    const edge = node => node.getBoundingClientRect().right;
    const rightEdges = await keys.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().right));
    assert.ok(rightEdges.every(right => Math.abs(right - rightEdges[0]) < 1), 'shortcut column is right-aligned');
    assert.ok(await materialRow.locator('kbd').evaluate(edge) > await materialRow.locator('span').evaluate(edge), 'key is to the right of the label');
    await materialRow.click();
    await browser.getByRole('dialog', { name: 'Material Manager', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS Windows menu spacing, muted keys, mouse and keyboard navigation, View and Language; nine manager shortcuts, live remap, Model popup and browser alignment');
  } finally { await closeApp(app); }
})().catch(error => { console.error(error); process.exitCode = 1; });
