import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMDX, generateMDL } from 'war3-model';
import { createDemoDocument, createNode, openDocument } from '../src/editor-document.js';
import { parseEventRenderModel } from '../app/event-render-model.js';
import { createStarterDocument } from '../src/starter-model.js';
import { translate } from '../src/localization.js';
import { LANGUAGES as CATALOG_LANGUAGES, loadLanguage as loadCatalogForTests, catalog as loadedCatalog } from '../src/localization.js';
await Promise.all(CATALOG_LANGUAGES.map(({ id }) => loadCatalogForTests(id)));

function particleModel(version = 1200) {
  const model = createDemoDocument().model;
  for (const key of ['Materials', 'Geosets', 'GeosetAnims', 'Bones', 'Attachments', 'PivotPoints', 'Nodes']) model[key] = [];
  model.Version = version;
  model.Textures = [{ Image: 'Textures\\Test.blp', ReplaceableId: 0, Flags: 0 }];
  const helper = createNode(model, 'Helper');
  const emitter = createNode(model, 'ParticleEmitter2'); emitter.Parent = helper.ObjectId;
  return model;
}
// The fixture contains only chunks whose binary layout is shared by these
// versions. Avoid the upstream generator's empty FAFX allocation at >=900.
const encoded = model => {
  const bytes = new Uint8Array(generateMDX({ ...model, Version: 800 }));
  new DataView(bytes.buffer).setUint32(12, model.Version, true); return bytes;
};
function chunk(tag, data) {
  const result = new Uint8Array(8 + data.length); result.set(new TextEncoder().encode(tag));
  new DataView(result.buffer).setUint32(4, data.length, true); result.set(data, 8); return result;
}

test('1200 ParticleEmitter2 resources retain their version, tracks, texture and original bytes', () => {
  const model = particleModel(), emitter = model.ParticleEmitters2[0];
  emitter.EmissionRate = { LineType: 0, GlobalSeqId: null, Keys: [{ Frame: 0, Vector: new Float32Array([200]) }, { Frame: 200, Vector: new Float32Array([0]) }] };
  const bytes = encoded(model), original = bytes.slice();
  const parsed = parseEventRenderModel(bytes, 'Test.mdx');
  assert.equal(parsed.Version, 1200); assert.equal(parsed.ParticleEmitters2.length, 1);
  assert.equal(parsed.ParticleEmitters2[0].Parent, parsed.Helpers[0].ObjectId);
  assert.deepEqual(parsed.ParticleEmitters2[0].EmissionRate, emitter.EmissionRate);
  assert.equal(parsed.Textures[0].Image, 'Textures\\Test.blp'); assert.deepEqual(bytes, original);
  assert.equal(openDocument(bytes, 'Test.mdx').readOnly, false, '1200 is an editable format');
});

test('1200 geometry and the changed LITE layout remain explicitly unsupported', () => {
  const mesh = createDemoDocument().model; mesh.Version = 1200;
  assert.throws(() => parseEventRenderModel(encoded(mesh), 'Mesh.mdx'), /ParticleEmitter2 scenes only/);
  const bytes = encoded(particleModel());
  for (const tag of ['LITE', 'ZZZZ']) {
    const extra = chunk(tag, new Uint8Array(4)), combined = new Uint8Array(bytes.length + extra.length);
    combined.set(bytes); combined.set(extra, bytes.length);
    assert.throws(() => parseEventRenderModel(combined), /ParticleEmitter2 scenes only/);
  }
});

test('damaged chunks and invalid particle references/parameters cannot pass the runtime profile', () => {
  const bytes = encoded(particleModel());
  assert.throws(() => parseEventRenderModel(bytes.subarray(0, bytes.length - 1)), /damaged MDX chunks/);
  const invalidReference = particleModel(); invalidReference.ParticleEmitters2[0].TextureID = 9;
  assert.throws(() => parseEventRenderModel(encoded(invalidReference)), /missing texture 9/);
  const invalidParameters = particleModel(); invalidParameters.ParticleEmitters2[0].Rows = 0;
  assert.throws(() => parseEventRenderModel(encoded(invalidParameters)), /invalid rendering parameters/);
});

test('supported legacy MDX and MDL event resources continue decoding', () => {
  const model = particleModel(1100);
  assert.equal(parseEventRenderModel(encoded(model), 'Test.mdx').Version, 1100);
  assert.equal(parseEventRenderModel(new TextEncoder().encode(generateMDL(model)), 'Test.mdl').Version, 1100);
  const unknown = particleModel(1500);
  assert.throws(() => parseEventRenderModel(encoded(unknown)), /format 1500/);
});

test('HD event resources report that HD models are unsupported instead of rendering', () => {
  const resource = change => { const doc = createStarterDocument(1000); if (change) doc.apply('HD', [], change); return doc; };
  const shader = model => { model.Materials[0].Shader = 'Shader_HD_DefaultUnit'; };
  const skin = model => { const geoset = model.Geosets[0]; geoset.SkinWeights = new Uint8Array(geoset.Vertices.length / 3 * 8).map((_, index) => index % 8 === 4 ? 255 : 0); };
  for (const format of ['mdx', 'mdl']) {
    assert.equal(parseEventRenderModel(resource().serialize(format), `SD.${format}`).Version, 1000);
    for (const change of [shader, skin]) assert.throws(() => parseEventRenderModel(resource(change).serialize(format), `HD.${format}`), /^Error: HD models aren't supported yet\.$/);
  }
});

test('modern particle-only spawn layouts still decode and the earlier geometry gate remains', () => {
  // Warcraft III 3.0.1 serves SD spawn models such as HumanBloodKnight as 1800
  // with only VERS, MODL, SEQS, TEXS, HELP, PIVT and PRE2 chunks.
  for (const version of [1300, 1400, 1600, 1800]) {
    const parsed = parseEventRenderModel(encoded(particleModel(version)), 'Blood.mdx');
    assert.equal(parsed.Version, version); assert.equal(parsed.ParticleEmitters2.length, 1);
  }
  const mesh = createDemoDocument().model; mesh.Version = 1600;
  assert.throws(() => parseEventRenderModel(encoded(mesh), 'Mesh.mdx'), /Format 1600 event preview currently supports ParticleEmitter2 scenes only/);
  // The message is a {0} template, so every catalog translates it for any format.
  const message = (() => { try { parseEventRenderModel(encoded(mesh), 'Mesh.mdx'); } catch (error) { return error.message; } })();
  for (const locale of ['es', 'ru', 'zh']) assert.match(translate(message, locale), /^(?!Format).*1600/, locale);
  const unknown = particleModel(); unknown.Version = 1700;
  assert.throws(() => parseEventRenderModel(encoded(unknown), 'Odd.mdx'), /format 1700 needs a compatible Warcraft renderer/);
});
