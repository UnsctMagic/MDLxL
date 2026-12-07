// Mac check of the packaged MDLxL.app, run by .github/workflows/mac.yml on GitHub's Mac machines.
// MDLXL_TEST_EXE = MDLxL.app/Contents/MacOS/MDLxL. Writes screenshots and report.json to MDLXL_MAC_OUT.
// 1. A normal start (no test profile) with the app bundle made read-only, as macOS does to a
//    downloaded app: settings and personal folders must land in ~/MDLxL.
// 2. A test start with a model: Command works as Ctrl, the Mac menu bar, the game-file reader
//    and GIF tool inside the bundle answer, the page shows no errors, and nothing lands in ~/MDLxL.
// Both starts get a throwaway home folder, so the check is safe on a person's own Mac: their ~/MDLxL is never touched.
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { launchApp, closeApp, root } = require('../../test/helpers/app.cjs');
const { _electron } = require(process.env.MDLXL_PLAYWRIGHT_MODULE || 'playwright');

const exe = path.resolve(process.env.MDLXL_TEST_EXE || '');
const out = path.resolve(process.env.MDLXL_MAC_OUT || path.join(root, 'out/mac-smoke'));
const bundle = path.resolve(exe, '../../..'), resources = path.join(bundle, 'Contents/Resources');
const report = { checks: [], errors: [] };
const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + String(detail).slice(0, 200) : ''}`); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// MDLxL finds ~ through HOME, as every Mac program does.
const throwawayHome = () => { fs.mkdirSync(out, { recursive: true }); return fs.mkdtempSync(path.join(out, 'home-')); };

async function normalStart() {
  const fakeHome = throwawayHome(), home = path.join(fakeHome, 'MDLxL');
  execFileSync('chmod', ['-R', 'a-w', bundle]);
  const app = await _electron.launch({ executablePath: exe, args: [], env: { ...process.env, HOME: fakeHome, MDLXL_PROFILE: '', MDLVIS_HEADLESS: '' }, timeout: 90000 });
  const errors = [];
  try {
    // The startup graphics check opens a short-lived blank page first; wait for the editor itself.
    let page;
    for (let tries = 0; tries < 90 && !page; tries++) {
      page = app.windows().find(item => /index\.html/.test(item.url()));
      if (!page) await wait(1000);
    }
    check('editor window opens without restarting', page && app.process().exitCode === null, page ? '' : 'no editor window (MDLxL may have restarted in software rendering)');
    if (!page) return;
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForLoadState('load');
    // With a real graphics chip MDLxL must keep it; software rendering is only the fallback.
    const renderer = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const info = gl?.getExtension('WEBGL_debug_renderer_info'); return gl ? String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'no WebGL 2'; });
    const software = /swiftshader/i.test(renderer), expectSoftware = /swiftshader/.test(process.env.MDLXL_VARIANT_ARGS || '');
    check(expectSoftware ? '3D drawing uses software rendering on a Mac without graphics' : '3D drawing uses the graphics chip', software === expectSoftware && renderer !== 'no WebGL 2', renderer);
    await wait(8000);
    await page.screenshot({ path: path.join(out, '01-first-start.png') });
    execFileSync('screencapture', ['-x', path.join(out, '01-first-start-screen.png')]);
    check('first start makes ~/MDLxL/profile', fs.existsSync(path.join(home, 'profile')), fs.existsSync(home) ? fs.readdirSync(home).join(', ') : 'missing');
    for (const name of ['Backgrounds', 'BitsAndParts', 'Addons']) check(`first start copies ${name} to ~/MDLxL`, fs.existsSync(path.join(home, name)));
    const writable = (() => { try { fs.writeFileSync(path.join(resources, 'app', '.write-test'), ''); return true; } catch { return false; } })();
    check('app bundle stays read-only', !writable);
    check('first start has no page errors', !errors.length, errors.join(' | '));
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
    execFileSync('chmod', ['-R', 'u+w', bundle]);
  }
}

async function modelStart() {
  const folder = path.join(out, 'models'); fs.mkdirSync(folder, { recursive: true });
  const model = path.join(folder, 'TEST MAC 01.mdx');
  fs.copyFileSync(path.join(root, 'test/fixtures/geoset-save/Tzeentch_Knight_Max_Reduced.mdx'), model);
  const fakeHome = throwawayHome();
  const session = await launchApp({ fixture: model, out: path.join(out, 'profiles'), env: { HOME: fakeHome }, bounds: { x: 40, y: 40, width: 1280, height: 860 } });
  const { app, page, errors, profile } = session;
  try {
    await page.locator('.model-tabs').first().waitFor({ timeout: 60000 });
    await wait(3000);
    await page.screenshot({ path: path.join(out, '02-model.png') });
    check('model opens', await page.locator('.model-tabs').count() > 0);

    const keys = await page.evaluate(() => {
      const press = new KeyboardEvent('keydown', { key: 'z', metaKey: true }), click = new MouseEvent('mousedown', { metaKey: true }), plain = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true });
      return { command: press.ctrlKey && !press.metaKey, click: click.ctrlKey, ctrl: plain.ctrlKey };
    });
    check('Command counts as Ctrl for keys', keys.command, JSON.stringify(keys));
    check('Command counts as Ctrl for clicks', keys.click);
    check('Ctrl still counts as Ctrl', keys.ctrl);

    const dialogs = () => page.locator('.classic-modal-window, .mdlxl-window, [role="dialog"]').count();
    const before = await dialogs();
    await page.mouse.click(640, 430);
    await page.keyboard.press('Meta+k');
    await wait(1500);
    await page.screenshot({ path: path.join(out, '03-command-k-settings.png') });
    check('Command+K opens Settings like Ctrl+K', await dialogs() > before, `dialogs ${before} -> ${await dialogs()}`);
    await page.keyboard.press('Escape'); await wait(500);

    const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(item => ({ label: item.label, items: item.submenu?.items.map(entry => entry.role || entry.label) || [] })));
    check('Mac menu bar starts with the MDLxL menu', menu[0]?.label === 'MDLxL' && menu[0].items.includes('quit'), menu.map(item => item.label).join(' | '));
    const edit = menu.find(item => item.label.replace('&', '') === 'Edit');
    check('Edit menu has Text cut/copy/paste for typing fields', edit?.items.includes('Text'));

    const bridge = path.join(resources, 'app/electron/casc/CascBridge-0.9.0-mac');
    let answer = ''; try { answer = execFileSync(bridge, ['/nonexistent'], { input: '', encoding: 'utf8' }); } catch (error) { answer = String(error.stdout || ''); }
    check('packaged game-file reader runs', answer.startsWith('!'), answer.trim());
    const { verifyFFmpegBundle } = require(path.join(resources, 'app/electron/ffmpeg-verification.cjs'));
    const ffmpeg = await verifyFFmpegBundle(path.join(resources, 'app/electron/ffmpeg')).then(result => JSON.stringify(result), error => 'ERROR ' + error.message);
    check('packaged GIF tool (FFmpeg) passes its checks', !ffmpeg.startsWith('ERROR'), ffmpeg);

    check('model start has no page errors', !errors.length, errors.join(' | '));
    check('a start with a test profile leaves ~/MDLxL alone', !fs.existsSync(path.join(fakeHome, 'MDLxL')), fs.existsSync(path.join(fakeHome, 'MDLxL')) ? fs.readdirSync(path.join(fakeHome, 'MDLxL')).join(', ') : '');
    check('a start with a test profile keeps Backgrounds beside that profile', fs.existsSync(path.join(path.dirname(profile), 'Backgrounds')));
    check('a start with a test profile never uses the login keychain', await app.evaluate(({ app }) => app.commandLine.hasSwitch('use-mock-keychain')));
  } finally {
    await closeApp(app).catch(() => {});
  }
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  if (!exe.endsWith('/Contents/MacOS/MDLxL') || !fs.existsSync(exe)) throw Error('Set MDLXL_TEST_EXE to MDLxL.app/Contents/MacOS/MDLxL');
  for (const step of [normalStart, modelStart]) {
    try { await step(); } catch (error) { report.errors.push(`${step.name}: ${error.stack || error.message}`); console.error(error); }
  }
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  const failed = report.checks.filter(item => !item.ok).length + report.errors.length;
  console.log(`${report.checks.length - report.checks.filter(item => !item.ok).length}/${report.checks.length} checks passed, ${report.errors.length} errors`);
  process.exitCode = failed ? 1 : 0;
})();
