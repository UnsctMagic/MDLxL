import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The shared field hooks run against a tiny hook runner: each render() calls the
// hook again with the kept state, then runs the effects whose inputs changed.
async function bundle(file) {
  const result = await build({ entryPoints: [new URL('../app/' + file, import.meta.url).pathname.replace(/^\/(\w:)/, '$1')], bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', loader: { '.css': 'empty', '.js': 'jsx' }, jsx: 'automatic', logLevel: 'silent' });
  return result.outputFiles[0].text;
}
function load(text, react = React, view = globalThis.window) {
  const module = { exports: {} }, require = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', 'window', text)(id => id === 'react' ? react : require(id), module, module.exports, view);
  return module.exports;
}
function hookRunner() {
  const states = [], refs = [], effects = [];
  let state = 0, ref = 0, effect = 0, queued = [];
  const react = {
    ...React,
    useState: initial => { const index = state++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], next => { states[index] = typeof next === 'function' ? next(states[index]) : next; }]; },
    useRef: initial => { const index = ref++; return refs[index] ??= { current: initial }; },
    useEffect: (run, deps) => { const index = effect++, old = effects[index]; if (!old || !deps || deps.some((value, i) => !Object.is(value, old[i]))) queued.push(run); effects[index] = deps; },
  };
  react.useLayoutEffect = react.useEffect;
  react.useCallback = run => run;
  return { react, render(hook, props) { state = ref = effect = 0; queued = []; const result = hook(props); queued.forEach(run => run()); return result; } };
}
const fieldsSource = await bundle('Fields.jsx');
const input = (value = '') => ({ value, blur() { this.onBlur?.({ currentTarget: this }); } });
function draftField(props) {
  const runner = hookRunner(), { useDraftNumber } = load(fieldsSource, runner.react);
  let current = props, field = runner.render(useDraftNumber, current);
  const element = input();
  const rerender = next => { current = { ...current, ...next }; field = runner.render(useDraftNumber, current); element.onBlur = field.onBlur; return field; };
  return {
    get field() { return runner.render(useDraftNumber, current); },
    rerender,
    type(text) { element.value = text; field.onFocus(); field.onChange({ target: element }); element.onBlur = field.onBlur; },
    key(key) { element.onBlur = field.onBlur; field.onKeyDown({ key, currentTarget: element }); },
    blur() { field.onBlur({ currentTarget: element }); },
  };
}

test('a typed number commits once on Enter, not again when Enter leaves the box', () => {
  const commits = [], box = draftField({ value: 2, onCommit: value => commits.push(value) });
  box.type('5'); box.key('Enter');
  assert.deepEqual(commits, [5]);
  assert.equal(box.field.value, 5);
  box.rerender({ value: 5 });
  box.type('6'); box.blur();
  assert.deepEqual(commits, [5, 6]);
});

test('Escape puts the value back without committing; invalid text is refused', () => {
  const commits = [], box = draftField({ value: 2, onCommit: value => commits.push(value) });
  box.type('7'); box.key('Escape');
  assert.equal(box.field.value, 2);
  box.type('abc'); box.blur();
  assert.equal(box.field.value, 2);
  box.type('   '); box.blur();
  assert.deepEqual(commits, []);
});

test('leaving the box commits; an unchanged number is not committed', () => {
  const commits = [], format = value => Number.isFinite(value) ? String(Number(value.toFixed(4))) : '0';
  const box = draftField({ value: 1.000001, format, onCommit: value => commits.push(value) });
  assert.equal(box.field.value, '1');
  box.type('1'); box.blur();
  assert.deepEqual(commits, []);
  box.type('3.25'); box.blur();
  assert.deepEqual(commits, [3.25]);
});

test('a refused commit shows the value again, also when refused later', async () => {
  const box = draftField({ value: 4, onCommit: () => false });
  box.type('9'); box.key('Enter');
  assert.equal(box.field.value, 4);
  const later = draftField({ value: 4, onCommit: () => Promise.resolve(false) });
  later.type('9'); later.key('Enter');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(later.field.value, 4);
});

test('a live number commits each valid keystroke and clamps when the box is left', () => {
  const commits = [], parse = (text, final) => { const n = Number(text); if (!String(text).trim() || !Number.isFinite(n)) return undefined; return final ? Math.max(0, Math.min(100, n)) : n >= 0 && n <= 100 ? n : undefined; };
  const box = draftField({ value: 10, live: true, format: String, parse, onCommit: value => commits.push(value) });
  box.type('4'); box.type('48');
  assert.deepEqual(commits, [4, 48]);
  box.rerender({ value: 48 });
  box.type('480');
  assert.deepEqual(commits, [4, 48]);
  box.blur();
  assert.deepEqual(commits, [4, 48, 100]);
});

test('disabled fields never commit', () => {
  const commits = [], box = draftField({ value: 1, disabled: true, onCommit: value => commits.push(value) });
  box.type('2'); box.key('Enter');
  assert.deepEqual(commits, []);
  assert.equal(box.field.value, 1);
});

function rangeField(props) {
  const runner = hookRunner(), { useRangeCommit } = load(fieldsSource, runner.react);
  let current = props, range = runner.render(useRangeCommit, current);
  const listeners = {}, node = { addEventListener: (name, run) => { listeners[name] = run; }, removeEventListener: name => { delete listeners[name]; } };
  range.ref(node);
  return {
    get range() { return runner.render(useRangeCommit, current); },
    rerender(next) { current = { ...current, ...next }; range = runner.render(useRangeCommit, current); },
    move(value, nativeEvent) { range.onChange({ target: { value: String(value) }, nativeEvent }); },
    release(event) { listeners.change?.(event); },
    key(key) { const event = { key, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } }; range.onKeyDown(event); return event; },
    blur() { range.onBlur(); },
  };
}

test('a slider drag moves a draft and commits once on release', () => {
  const commits = [], drafts = [], slider = rangeField({ value: 10, onCommit: value => commits.push(value), onDraft: value => drafts.push(value) });
  slider.move(20); slider.move(35);
  assert.equal(slider.range.value, 35);
  assert.deepEqual(commits, []);
  slider.release();
  assert.deepEqual(commits, [35]);
  assert.deepEqual(drafts, [20, 35, null]);
  slider.release(); slider.blur();
  assert.deepEqual(commits, [35]);
});

test('Escape drops a slider draft without committing and keeps the key from closing the window', () => {
  const commits = [], slider = rangeField({ value: 10, onCommit: value => commits.push(value) });
  slider.move(50);
  const escape = slider.key('Escape');
  assert.equal(escape.stopped, true);
  assert.equal(slider.range.value, 10);
  slider.release();
  assert.deepEqual(commits, []);
  assert.equal(slider.key('Escape').stopped, false, 'without a drag Escape still reaches the window');
});

test('React passing the release on to onChange starts no new draft', () => {
  const commits = [], drafts = [], slider = rangeField({ value: 10, onCommit: value => commits.push(value), onDraft: value => drafts.push(value) });
  const release = { type: 'change' };
  slider.move(20); slider.release(release);
  slider.move(20, release);
  assert.deepEqual(drafts, [20, null]);
  assert.deepEqual(commits, [20]);
  slider.move(25, { type: 'input' });
  assert.deepEqual(drafts, [20, null, 25], 'the next drag still moves');
});

test('a slider released at its old value commits nothing; leaving it commits the drag', () => {
  const commits = [], slider = rangeField({ value: 10, onCommit: value => commits.push(value) });
  slider.move(10); slider.release();
  assert.deepEqual(commits, []);
  slider.move(12); slider.blur();
  assert.deepEqual(commits, [12]);
});
test('every slider wrapper draws the one shared slider look', () => {
  const { RangeField } = load(fieldsSource);
  const html = renderToStaticMarkup(React.createElement(RangeField, { className: 'ax-slider', label: 'Weight', output: 40, ends: ['Light', 'Heavy'], min: 0, max: 100, value: 40, onChange() {} }));
  assert.match(html, /^<label class="range-field ax-slider"><span class="range-field-head"><span>Weight<\/span><output>40<\/output><\/span><span class="range-steps"><input class="range-input" type="range"[^>]*aria-label="Weight"/);
  assert.match(html, /<span class="range-field-ends"><span>Light<\/span><span>Heavy<\/span><\/span><\/label>$/);
  const bare = renderToStaticMarkup(React.createElement(RangeField, { 'aria-label': 'Speed', min: 1, max: 300, value: 100, onCommit() {} }));
  assert.doesNotMatch(bare, /range-field-head/, 'a slider without label or value has no top row');
  const source = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  for (const file of ['AutoCorpse.jsx', 'ShowcaseWorkspace.jsx', 'PaintStudioLayout.jsx', 'ParticleRibbonFields.jsx', 'AnimationController.jsx']) assert.match(source(file), /<RangeField /, file + ' uses the shared slider');
  for (const file of ['ParticleCluelessControls.jsx', 'MeshDensitySlider.jsx']) assert.match(source(file), /<RangeInput className="range-input" /, file + ' adopts the shared look');
  // The wrappers no longer style their own slider.
  assert.doesNotMatch(source('auto-corpse.css'), /\.ax-slider|\.ax-ends/);
  assert.doesNotMatch(source('showcase.css'), /\.showcase-slider (input|output)|\.showcase-dialog input\[type=range\]/);
  assert.doesNotMatch(source('paint-studio.css'), /\.studio-slider\{|\.studio-slider input\[type=range\]/);
  assert.doesNotMatch(source('mesh-density.css') + source('particle-editor.css') + source('AnimationController.css'), /accent-color:#dfa94c|ribbon-box-row input\[type=range\]|ac-actual-speed input\[type=range\]/);
  assert.match(source('styles.css'), /\.range-field\.range-field\{/);
  assert.match(source('theme.css'), /input\[type=range\]\.range-input\{accent-color:var\(--ui-accent\)\}/);
});
test('a slider step moves one step on its grid and stays inside min and max', () => {
  const { rangeStepValue } = load(fieldsSource);
  assert.equal(rangeStepValue({ value: 40, min: 0, max: 100, step: 5 }, 1), 45);
  assert.equal(rangeStepValue({ value: 40, min: 0, max: 100, step: 5 }, -1), 35);
  assert.equal(rangeStepValue({ value: 42, min: 0, max: 100, step: 5 }, 1), 45, 'off the grid snaps to the next step up');
  assert.equal(rangeStepValue({ value: 42, min: 0, max: 100, step: 5 }, -1), 40, 'off the grid snaps to the next step down');
  assert.equal(rangeStepValue({ value: 0.3, min: 0, max: 1, step: '0.1' }, 1), 0.4, 'no float noise');
  assert.equal(rangeStepValue({ value: 99, min: 0, max: 100, step: 5 }, 1), 100);
  assert.equal(rangeStepValue({ value: 25, min: '25', max: '200', step: '5' }, -1), 25);
  assert.equal(rangeStepValue({ value: 7, min: '1', max: '4', step: null }, 1), 4, 'no step attribute moves 1');
  assert.equal(rangeStepValue({ value: 0.5, min: 0, max: 2, step: 'any' }, 1), 0.52, 'step any moves 1% of the range');
  const stored = Math.fround(3.6); // a model keeps 3.6 as 3.5999999
  assert.equal(rangeStepValue({ value: stored, min: -180, max: 180, step: 'any' }, 1), 7.2, 'a 32-bit stored step still moves on');
  assert.equal(rangeStepValue({ value: stored, min: -180, max: 180, step: 'any' }, -1), 0);
});
test('every slider has a small − and + after its input, and only time scrubbers stay plain', () => {
  const { RangeField } = load(fieldsSource);
  const html = renderToStaticMarkup(React.createElement(RangeField, { label: 'Weight', min: 0, max: 100, step: 5, value: 100, onChange() {} }));
  assert.match(html, /<span class="range-steps"><input class="range-input" type="range"[^>]*aria-label="Weight"[^>]*\/><button type="button" tabindex="-1" class="range-step range-step-down" aria-label="One step down Weight" title="One step down">−<\/button><button type="button" tabindex="-1" class="range-step range-step-up" aria-label="One step up Weight" title="One step up" disabled="">\+<\/button><\/span>/, 'the input comes first so a label still names the slider; + is off at the top');
  // Every <input type="range"> outside the shared control is a time scrubber marked data-time-scrub.
  const tagAt = (text, start) => { let depth = 0, quote = null; for (let i = start; i < text.length; i++) { const c = text[i]; if (quote) { if (c === quote) quote = null; continue; } if (depth === 0 && (c === '"' || c === "'")) quote = c; else if (c === '{') depth++; else if (c === '}') depth--; else if (depth === 0 && c === '>') return text.slice(start, i + 1); } return text.slice(start); };
  const plain = [];
  const visit = dir => { for (const entry of readdirSync(dir, { withFileTypes: true })) { const path = join(dir, entry.name); if (entry.isDirectory()) visit(path); else if (/\.jsx$/.test(entry.name) && entry.name !== 'Fields.jsx') { const text = readFileSync(path, 'utf8'); for (let at = text.indexOf('<input'); at >= 0; at = text.indexOf('<input', at + 1)) { const tag = tagAt(text, at); if (/\btype=(["'])range\1|\btype=\{\s*(["'])range\2\s*\}/.test(tag) && !/\bdata-time-scrub\b/.test(tag)) plain.push(entry.name + ': ' + tag.slice(0, 90)); } } } };
  visit(fileURLToPath(new URL('../app/', import.meta.url)));
  assert.deepEqual(plain, [], 'use RangeInput or RangeField (they carry − and +); only time scrubbers stay plain with data-time-scrub');
});
test('Section takes a note and a starting state; Check takes a description and its own key id', () => {
  const { Section, Check } = load(fieldsSource);
  const closed = renderToStaticMarkup(React.createElement(Section, { className: 'ax-section', defaultOpen: false, title: 'Fine-tune', note: '1 stiff' }, 'body'));
  assert.match(closed, /^<details data-hotkey-prefix="Fine-tune" class="ax-section"><summary data-hotkey="expand"/);
  assert.match(closed, /Fine-tune<small> · 1 stiff<\/small>/);
  assert.match(renderToStaticMarkup(React.createElement(Section, { title: 'Geoset' }, 'body')), /class="inspector-section" open=""/);
  const plain = renderToStaticMarkup(React.createElement(Check, { label: 'Loop', value: true, onChange() {} }));
  assert.match(plain, /^<label class="check"><input data-hotkey="toggle:Loop" data-hotkey-label="Toggle Loop" aria-label="Loop" type="checkbox" checked=""/);
  const setting = renderToStaticMarkup(React.createElement(Check, { className: 'settings-toggle', id: 'graphics:antialias', label: 'Smooth edges', description: 'Turn off to reduce rendering cost.', value: false, onChange() {} }));
  assert.equal(setting, '<label class="settings-toggle"><input data-hotkey="graphics:antialias" data-hotkey-label="Smooth edges" type="checkbox"/><span>Smooth edges<small>Turn off to reduce rendering cost.</small></span></label>');
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(Check, { className: 'settings-toggle', id: null, label: 'Symbols', value: false, onChange() {} })), /data-hotkey=/, 'a Settings toggle without an id has no key');
  const settings = readFileSync(new URL('../app/Settings.jsx', import.meta.url), 'utf8');
  assert.match(settings, /function Toggle\(\{ id = null, checked, \.\.\.props \}\) \{\r?\n  return <Check className="settings-toggle"/);
});
test('tool windows share one shell: backdrop, movable window, close key and Tab trap', async () => {
  const ToolWindow = load(await bundle('ToolWindow.jsx')).default;
  const html = renderToStaticMarkup(React.createElement(ToolWindow, { title: 'Sort My Mess', overlayClass: 'smm-overlay', className: 'smm-window', sectionProps: { 'data-hotkey-scope': 'sort-my-mess' }, after: React.createElement('aside', null, 'over') }, 'body'));
  assert.match(html, /^<div class="mdlxl-overlay smm-overlay"><section tabindex="-1" class="mdlxl-window smm-window" data-hotkey-prefix="Sort My Mess" data-hotkey-scope="sort-my-mess" role="dialog" aria-modal="true" aria-label="Sort My Mess">/);
  assert.match(html, /<header style="cursor:move[^"]*"><span>Sort My Mess<\/span><button data-hotkey="close" aria-label="Close Sort My Mess">×<\/button><\/header>body<\/section><\/div><aside>over<\/aside>$/);
  const source = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  for (const [file, feature] of [['ResourceEditors.jsx', 're-window'], ['ModelMaker.jsx', 're-window model-maker-window'], ['ParticleEditor.jsx', 're-window pe-window'], ['SortMyMess.jsx', 'smm-window'], ['Attachemator.jsx', 'atm-window'], ['AutoCorpse.jsx', 'atm-window acp-window']]) {
    assert.match(source(file), new RegExp(`<ToolWindow [^\\n]*className=\\{?[\`"]${feature}`), file + ' renders through ToolWindow and keeps its class');
    assert.doesNotMatch(source(file), /useMovableWindow|trapTab/, file + ' leaves moving and Tab to ToolWindow');
  }
});

test('Dialog takes a window class and an OK/Cancel form; the hand-made dialogs use it', async () => {
  const Dialog = load(await bundle('Dialog.jsx')).default;
  const html = renderToStaticMarkup(React.createElement(Dialog, { title: 'Add animation', className: 'showcase-dialog', onSubmit() {}, onClose() {} }, 'fields'));
  assert.match(html, /^<div class="classic-modal mdlxl-overlay"><section data-hotkey-scope="dialog" data-hotkey-prefix="Add animation" class="classic-modal-window mdlxl-window showcase-dialog" role="dialog" aria-modal="true" aria-label="Add animation">/);
  assert.match(html, /<form><div class="classic-modal-body">fields<\/div><footer><button type="button">Cancel<\/button><button type="submit">OK<\/button><\/footer><\/form><\/section><\/div>$/);
  assert.match(renderToStaticMarkup(React.createElement(Dialog, { title: 'Info', onClose() {} }, 'x')), /<footer><button data-hotkey="app:action:1">Close<\/button><\/footer>/);
  const source = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  assert.match(source('EmitterTextDialog.jsx'), /<Dialog title="Adjust emitter manually" className="emitter-text-dialog"/);
  assert.match(source('PortraitSetup.jsx'), /<Dialog title="Set up Portrait Frame View"/);
  assert.doesNotMatch(source('ShowcaseWorkspace.jsx'), /<dialog|showModal/);
  assert.doesNotMatch(source('showcase.css'), /::backdrop|:not\(\[open\]\)/);
});

test('window styles name the shared classes once and the layers come from three tokens', () => {
  const css = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  const look = css('new-look.css');
  assert.doesNotMatch(look, /\.(smm|atm|ax|pe|re)-window|\.classic-modal-window|\.showcase-dialog|\.emitter-text-dialog|\.geoset-merge-dialog|\.geoset-repair-window|\.classic-dialog/, 'new-look.css styles windows through .mdlxl-window');
  assert.match(look, /:is\(\.mdlxl-window,\.uv-tab-window,\.movement-curve-dialog,\.paint-save-dialog,\.forge-shape-dialog,\.paint-start-card\)\{border:1px solid var\(--m-line\)/);
  assert.match(css('styles.css'), /\.mdlxl-overlay\{position:fixed;inset:0;display:flex;align-items:center;justify-content:center\}/);
  assert.match(css('theme.css'), /:root\{--z-modal:100;--z-tool-window:2100;--z-workspace-modal:16000\}/);
  assert.match(css('styles.css'), /\.classic-modal,\.modal-backdrop\{[^}]*z-index:var\(--z-modal,100\)/);
  assert.match(css('styles.css'), /\.smm-overlay,\.atm-overlay\{z-index:var\(--z-tool-window,2100\)/);
  assert.match(css('resource-editors.css'), /\.resource-editor\{z-index:var\(--z-modal,100\)/);
  assert.match(css('paint-workspace.css'), /\.paint-modal-shade\{[^}]*z-index:var\(--z-workspace-modal,16000\)/);
  assert.doesNotMatch(css('sort-my-mess.css') + css('attachemator.css'), /border-radius:7px;box-shadow/, 'the Sort My Mess and Attachemator windows share one rule');
});
test('the UV tool row uses the main toolbar Tool with its own icons', async () => {
  const { Tool } = load(await bundle('EditorControls.jsx'));
  const { hasModernIcon } = load(await bundle('ModernIcon.jsx'));
  for (const name of ['select', 'move', 'rotate', 'scale', 'mirrorX', 'mirrorY', 'uncouple', 'fold', 'straighten', 'mirrorCopy', 'unwrap', 'relax']) assert.ok(hasModernIcon('uv_' + name), 'ModernIcon draws uv_' + name);
  const html = renderToStaticMarkup(React.createElement(Tool, { action: 'translate', icon: 'uv_move', title: 'Move', active: true, className: 'uv-tool', 'data-hotkey-category': 'UV' }, 'Move'));
  assert.match(html, /^<button data-hotkey="translate" data-hotkey-category="UV" type="button" class="classic-tool active uv-tool" title="Move" aria-label="Move" aria-pressed="true"><svg[^>]*class="modern-retro-icon"/);
  const uv = readFileSync(new URL('../app/UVWorkspace.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(uv, /UV_ICONS|from 'lucide-react'/);
  assert.match(uv, /<EditorTool action=\{action\} icon=\{`uv_\$\{icon\}`\}[^>]*className="uv-tool" data-hotkey-category="UV">/);
});
test('Showcase numeric controls defer typing, restore on Escape and keep negative Extra Time', async () => {
  const source = await bundle('ShowcaseNumber.jsx');
  function box(props) {
    const runner = hookRunner(), ShowcaseNumber = load(source, runner.react).default;
    let current;
    const render = () => (current = runner.render(ShowcaseNumber, props).props);
    const element = { value: '', blur() { current.onBlur({ currentTarget: this }); } };
    render();
    return {
      type(value) { element.value = value; current.onFocus(); current.onChange({ target: element }); render(); },
      key(key) { current.onKeyDown({ key, currentTarget: element, stopPropagation() {} }); render(); },
      get value() { return render().value; },
    };
  }
  const commits = [], size = box({ value: 48, min: 6, max: 300, onChange: value => commits.push(value) });
  size.type('72');
  assert.deepEqual(commits, [], 'typing must not apply the format');
  size.key('Escape');
  assert.equal(size.value, '48');
  assert.deepEqual(commits, [], 'Escape must leave the old format intact');
  size.type('72'); size.key('Enter');
  assert.deepEqual(commits, [72], 'Enter commits once even when it blurs');
  size.type('800'); size.key('Enter');
  assert.deepEqual(commits, [72, 300], 'existing bounded fields still clamp at commit');
  const extra = [], timing = box({ value: 0, onChange: value => extra.push(value) });
  timing.type('-2.5');
  assert.deepEqual(extra, []);
  timing.key('Enter');
  assert.deepEqual(extra, [-2.5], 'Extra Time remains unbounded and accepts negative values');
});

const [poseControlsSource, reelSource] = await Promise.all([bundle('PoseControls.jsx'), bundle('KeyframeTimeline.jsx')]);
const poseLimb = { root: 1, middle: 2, end: 3, kind: 'arm', key: 'hand' };
function posePanel(source, initial) {
  const runner = hookRunner();
  runner.react.useMemo = read => read();
  runner.react.useSyncExternalStore = (_, read) => read();
  const component = load(source, runner.react, new EventTarget()).default;
  let props = initial;
  return (patch = {}) => { props = { ...props, ...patch }; return runner.render(component, props); };
}
function hotkeyButton(element, key) {
  if (!React.isValidElement(element)) return undefined;
  if (element.props['data-hotkey'] === key) return element.props;
  return React.Children.toArray(element.props.children).map(child => hotkeyButton(child, key)).find(Boolean);
}
function poseToggle(config, callbacks = {}) {
  const panel = posePanel(poseControlsSource, { model: { Bones: [], Sequences: [] }, selectedNodeIds: [], sequence: 0, frame: 0, ...callbacks });
  return () => hotkeyButton(panel({ config, onChange: next => { config = next; } }), 'pose:mode').onClick();
}

test('first POSE enable picks Move and re-entry keeps the animator’s tool', () => {
  let tool = 'rotate';
  const toggle = poseToggle({ enabled: false, chains: [], pins: [] }, { onTransformMode: next => { tool = next; } });
  toggle(); assert.equal(tool, 'move');
  toggle(); tool = 'scale'; toggle();
  assert.equal(tool, 'scale');
});

test('turning POSE off hands an endpoint or bend to its real end bone', () => {
  for (const kind of ['endpoint', 'bend']) {
    let selected = [];
    const toggle = poseToggle({ enabled: true, initialized: true, chains: [poseLimb], pins: [], target: { kind, key: 'hand' } },
      { onSelectNodes: ids => { selected = ids; } });
    toggle(); assert.deepEqual(selected, [3], kind);
  }
});

function poseReel() {
  const rotation = { LineType: 1, Keys: [{ Frame: 100, Vector: new Float32Array([0, 0, 0, 1]) }] };
  const bones = [0, 1, 2, 3].map(ObjectId => ({ ObjectId, Name: 'Bone ' + ObjectId, Rotation: structuredClone(rotation) }));
  const model = { Bones: bones, Sequences: [{ Name: 'Stand', Interval: [0, 1000] }] };
  const config = { enabled: true, chains: [poseLimb], pins: [], body: 0, target: { kind: 'endpoint', key: 'hand' } };
  let commands, status;
  const render = posePanel(reelSource, { model, sequenceIndex: 0, time: 100, activeController: 'rotate', poseEnabled: true,
    poseConfig: config, poseScope: [{ id: 3, property: 'Rotation' }], highlightKeyframes: true,
    onCommands: value => { commands = value; }, onStatus: message => { status = message; }, onEdit: (_, __, apply) => apply(model) });
  return { render, bones, config, get commands() { return commands; }, get status() { return status; } };
}

test('timeline Copy uses the virtual highlight while Delete requires a real selection', () => {
  const reel = poseReel(), view = { innerWidth: 1000, innerHeight: 700 };
  reel.render().props.onContextMenu({ target: { closest: () => null }, preventDefault() {}, currentTarget: { ownerDocument: { defaultView: view } }, clientX: 20, clientY: 20 });
  const menu = reel.render(), copy = hotkeyButton(menu, 'keyframe:copy'), remove = hotkeyButton(menu, 'keyframe:delete');
  assert.equal(copy.disabled, false);
  assert.equal(remove.disabled, true);
  copy.onClick(); assert.equal(reel.status, '1 stored keys copied.');
  reel.commands.delete();
  assert.ok(reel.bones.every(bone => bone.Rotation.Keys.length === 1));
  reel.render({ poseConfig: { ...reel.config, target: null }, poseScope: null, selectedNodeIds: [0, 1, 2, 3], time: 200 });
  reel.commands.paste();
  assert.deepEqual(reel.bones.filter(bone => bone.Rotation.Keys.some(key => key.Frame === 200)).map(bone => bone.ObjectId), [3]);
});

test('stored keys copied from a virtual handle paste back while it stays selected', () => {
  const reel = poseReel();
  reel.render();
  reel.commands.copy(); assert.equal(reel.status, '1 stored keys copied.');
  reel.render({ time: 300 });
  reel.commands.paste();
  assert.equal(reel.status, 'Paste keyframes');
  assert.deepEqual(reel.bones.filter(bone => bone.Rotation.Keys.some(key => key.Frame === 300)).map(bone => bone.ObjectId), [3]);
});

test('sampled POSE shortcut copies just the selected chain and the full pose with no handle', () => {
  const all = [0, 1, 2, 3], limb = [1, 2, 3];
  for (const [target, selectedHandle, expected] of [
    [{ kind: 'endpoint', key: 'hand' }, true, limb], [{ kind: 'bend', key: 'hand' }, true, limb],
    [{ kind: 'body' }, true, [0]], [null, true, all], [{ kind: 'node', id: 2, marker: true }, true, all],
    [{ kind: 'endpoint', key: 'hand' }, false, all], // Explicit Copy Pose in the timeline menu.
  ]) {
    const reel = poseReel();
    reel.render({ poseConfig: { ...reel.config, target }, time: 150 });
    reel.commands.copyPose({ selectedHandle });
    reel.render({ poseConfig: { ...reel.config, target: null }, time: 250 });
    reel.commands.paste();
    for (const property of ['Translation', 'Rotation', 'Scaling']) {
      const written = reel.bones.filter(bone => bone[property]?.Keys?.some(key => key.Frame === 250));
      assert.deepEqual(written.map(bone => bone.ObjectId), expected, JSON.stringify(target) + ' ' + property);
    }
  }
});
