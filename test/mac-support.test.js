// macOS support: Command acts as Ctrl, the Mac menu bar, and the Mac helper choices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { installMacKeys } from '../app/mac-keys.js';

const require = createRequire(import.meta.url);
const { buildMenuTemplate } = require('../electron/menu.cjs');
const { verifyFFmpegBundle } = require('../electron/ffmpeg-verification.cjs');

function fakeEventType() {
  class Event { constructor(init = {}) { this.init = init; } }
  for (const key of ['ctrlKey', 'metaKey']) Object.defineProperty(Event.prototype, key, { configurable: true, enumerable: true, get() { return !!this.init[key]; } });
  return Event;
}

test('on a Mac, Command counts as Ctrl for keys and clicks, and never as the Win key', () => {
  const saved = { KeyboardEvent: globalThis.KeyboardEvent, MouseEvent: globalThis.MouseEvent };
  try {
    globalThis.KeyboardEvent = fakeEventType(); globalThis.MouseEvent = fakeEventType();
    assert.equal(installMacKeys('Win32'), false);
    assert.equal(new KeyboardEvent({ metaKey: true }).ctrlKey, false, 'Windows keeps Win separate');
    assert.equal(installMacKeys('MacIntel'), true);
    for (const Type of [KeyboardEvent, MouseEvent]) {
      assert.deepEqual([new Type({ metaKey: true }).ctrlKey, new Type({ metaKey: true }).metaKey], [true, false]);
      assert.deepEqual([new Type({ ctrlKey: true }).ctrlKey, new Type({}).ctrlKey], [true, false]);
    }
  } finally { Object.assign(globalThis, saved); }
});

test('the Mac menu bar starts with the MDLxL menu and gives typing fields Cut/Copy/Paste', () => {
  const labels = items => items.map(item => item.label);
  const windows = buildMenuTemplate({}, () => {}, 'win32');
  assert.equal(labels(windows)[0], '&File');
  assert.ok(!windows.find(item => item.label === '&Edit').submenu.some(item => item.label === 'Text'));
  const mac = buildMenuTemplate({}, () => {}, 'darwin');
  assert.equal(mac[0].label, 'MDLxL');
  assert.ok(mac[0].submenu.some(item => item.role === 'quit'));
  assert.deepEqual(labels(mac).slice(1), labels(windows));
  const text = mac.find(item => item.label === '&Edit').submenu.find(item => item.label === 'Text');
  assert.deepEqual(text.submenu.filter(item => item.role).map(item => item.role), ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']);
});

test('a Mac FFmpeg bundle needs its own binary, licence and source note', async () => {
  const folder = (fs.mkdirSync(process.env.MDLXL_TEMP || 'out/tmp', { recursive: true }), fs.mkdtempSync(path.join(process.env.MDLXL_TEMP || 'out/tmp', 'mdlxl-mac-ffmpeg-')));
  try {
    fs.writeFileSync(path.join(folder, 'ffmpeg.exe'), '');
    await assert.rejects(verifyFFmpegBundle(folder, 'darwin'), /macOS FFmpeg file missing: ffmpeg/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('a Mac without working WebGL restarts with SwiftShader software rendering', async () => {
  const { restartWithSoftwareRendering } = require('../electron/software-rendering.cjs');
  const saved = process.env.MDLXL_TEST_HOOK; delete process.env.MDLXL_TEST_HOOK;
  try {
    const run = async (platform, usable) => {
      const calls = [];
      const api = { app: { commandLine: { hasSwitch: () => false }, relaunch: options => calls.push(options.args), exit: () => {} },
        WebContentsView: class { constructor() { this.webContents = { loadURL: async () => {}, executeJavaScript: async () => usable, close: () => {} }; } } };
      return [await restartWithSoftwareRendering(api, platform), calls];
    };
    const [restarted, [args]] = await run('darwin', false);
    assert.equal(restarted, true);
    assert.deepEqual(args.slice(-2), ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']);
    assert.deepEqual(await run('darwin', true), [false, []]);
    assert.deepEqual(await run('linux', false), [false, []]);
  } finally { if (saved !== undefined) process.env.MDLXL_TEST_HOOK = saved; }
});
