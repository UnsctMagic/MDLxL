import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDemoDocument, openDocument } from '../src/editor-document.js';
import { setSequenceOptions } from '../src/animation.js';
import { parseMdx } from '../src/mdx-container.js';

async function loadComponent(file) {
  const result = await build({
    entryPoints: [new URL('../app/' + file, import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    packages: 'external',
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  const module = { exports: {} };
  const require = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  return module.exports.default;
}

const ModelManager = await loadComponent('ModelManager.jsx');
const Inspector = await loadComponent('Inspectors.jsx');
const AnimationController = await loadComponent('AnimationController.jsx');

function chunkPayload(bytes, tag) {
  const buf = Buffer.from(bytes);
  const chunk = parseMdx(buf).chunks.find(c => c.tag === tag);
  return chunk ? buf.subarray(chunk.payloadOffset, chunk.payloadOffset + chunk.declaredSize) : null;
}

test('MDL omitting BlendTime defaults to 150 while explicit BlendTime 0 is preserved', () => {
  const omitted = openDocument('Version { FormatVersion 800, }\nModel "Omitted" { MinimumExtent { 0, 0, 0 }, MaximumExtent { 0, 0, 0 }, BoundsRadius 0, }\n', 'omitted.mdl');
  assert.equal(omitted.model.Info.BlendTime, 150);
  const omittedMdx = omitted.serialize('mdx');
  assert.equal(chunkPayload(omittedMdx, 'MODL').readUInt32LE(368), 150);

  const explicitZero = openDocument('Version { FormatVersion 800, }\nModel "Zero" { BlendTime 0, MinimumExtent { 0, 0, 0 }, MaximumExtent { 0, 0, 0 }, BoundsRadius 0, }\n', 'zero.mdl');
  assert.equal(explicitZero.model.Info.BlendTime, 0);
  for (const format of ['mdx', 'mdl']) {
    const reopened = openDocument(explicitZero.serialize(format), `zero.${format}`);
    assert.equal(reopened.model.Info.BlendTime, 0);
  }
});

test('MODL BlendTime and AnimationFile survive undo/redo and both MDX and MDL saves', () => {
  const doc = createDemoDocument();
  doc.apply('Set blend and animation file', ['Info'], m => {
    m.Info.BlendTime = 225;
    m.Info.AnimationFile = 'Units\\Human\\Footman\\Footman.mdx';
  });
  assert.equal(doc.model.Info.BlendTime, 225);
  assert.equal(doc.model.Info.AnimationFile, 'Units\\Human\\Footman\\Footman.mdx');
  doc.undo();
  assert.equal(doc.model.Info.BlendTime, 150);
  assert.equal(doc.model.Info.AnimationFile || '', '');
  doc.redo();
  for (const format of ['mdx', 'mdl']) {
    const bytes = doc.serialize(format);
    if (format === 'mdx') {
      const modl = chunkPayload(bytes, 'MODL');
      assert.equal(modl.readUInt32LE(368), 225);
      assert.equal(modl.subarray(80, 340).toString('latin1').split('\0')[0], 'Units\\Human\\Footman\\Footman.mdx');
    } else {
      const text = Buffer.from(bytes).toString('utf8');
      assert.match(text, /BlendTime 225,/);
      assert.ok(text.includes('AnimationFile "Units\\Human\\Footman\\Footman.mdx",'));
    }
    const reopened = openDocument(bytes, `header.${format}`);
    assert.equal(reopened.model.Info.BlendTime, 225);
    assert.equal(reopened.model.Info.AnimationFile, 'Units\\Human\\Footman\\Footman.mdx');
  }
});

test('SEQS SyncPoint validates atomically and survives undo/redo and MDX/MDL saves', () => {
  const doc = createDemoDocument();
  assert.throws(() => setSequenceOptions(doc.model, 0, { syncPoint: -1 }), /Sync point/);
  assert.throws(() => setSequenceOptions(doc.model, 0, { syncPoint: 1.5 }), /Sync point/);
  assert.throws(() => setSequenceOptions(doc.model, 0, { syncPoint: 0x100000000 }), /Sync point/);
  doc.apply('Set sequence sync point', ['Sequences'], m => setSequenceOptions(m, 0, { syncPoint: 777 }));
  assert.equal(doc.model.Sequences[0].SyncPoint, 777);
  doc.undo();
  assert.equal(doc.model.Sequences[0].SyncPoint ?? 0, 0);
  doc.redo();
  for (const format of ['mdx', 'mdl']) {
    const bytes = doc.serialize(format);
    if (format === 'mdx') assert.equal(chunkPayload(bytes, 'SEQS').readUInt32LE(100), 777);
    const reopened = openDocument(bytes, `sync.${format}`);
    assert.equal(reopened.model.Sequences[0].SyncPoint, 777);
  }
});

test('ModelManager exposes Blend time, Animation file, and manual Model bounds controls', () => {
  const doc = createDemoDocument();
  doc.model.Info.BlendTime = 200;
  doc.model.Info.AnimationFile = 'Animations\\Shared.mdx';
  const html = renderToStaticMarkup(React.createElement(ModelManager, { doc, edit: () => {}, assets: {}, teamColor: 0 }));
  assert.match(html, /aria-label="Blend time \(ms\)"[^>]*value="200"/);
  assert.match(html, /aria-label="Animation file"[^>]*maxLength="259"[^>]*value="Animations\\Shared\.mdx"/);
  assert.match(html, /<summary>Bounds<\/summary>/);
  assert.match(html, /Minimum extent/);
  assert.match(html, /Maximum extent/);
  assert.match(html, /aria-label="Bounds radius"/);
  assert.match(html, /Calculate extents/);

  const readOnlyDoc = { ...doc, readOnly: true };
  const roHtml = renderToStaticMarkup(React.createElement(ModelManager, { doc: readOnlyDoc, edit: () => {}, assets: {}, teamColor: 0 }));
  assert.match(roHtml, /aria-label="Blend time \(ms\)"[^>]*disabled/);
  assert.match(roHtml, /aria-label="Animation file"[^>]*disabled/);
  assert.match(roHtml, /<fieldset disabled="" class="mm-bounds-fields">/);
});

test('Sequence Inspector and AnimationController expose Sync point', () => {
  const doc = createDemoDocument();
  doc.model.Sequences[0].SyncPoint = 321;
  const inspectorHtml = renderToStaticMarkup(React.createElement(Inspector, {
    doc, selection: { kind: 'Sequences', index: 0 }, edit: () => {}, select: () => {}, selectedVertices: [], frame: 0,
  }));
  assert.match(inspectorHtml, /aria-label="Sync point"[^>]*value="321"/);

  const acHtml = renderToStaticMarkup(React.createElement(AnimationController, {
    model: doc.model, sequenceIndex: 0, time: 0, selectedGeosets: [],
  }));
  assert.match(acHtml, /aria-label="Sequence sync point"/);
});
