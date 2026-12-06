import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Quaternion } from 'three';
import { allNodes, sampleTrack } from '../src/animation.js';
import { buildTune } from '../src/anim-tune.js';
import { applyTune } from '../src/anim-tune.js';
import { generateCompatibleMdx } from '../src/mdx-compatibility.js';
import { openDocument } from '../src/editor-document.js';
import { TRANSFER_SECTIONS } from '../src/transfer-window.js';
import { fixturePath, skipWithoutModels, tuneSamples, tuneSequence } from './helpers/tune-samples.js';

const real = skipWithoutModels(test);
const clone = value => structuredClone(value);
const bytes = doc => Buffer.from(doc.serialize('mdx'));
const openFootman = () => {
  const name = fixturePath('transfer-footman');
  return openDocument(readFileSync(name), name);
};
function setup() {
  const doc = openFootman(), model = doc.model, sequence = tuneSequence(model, 'Attack - 1');
  const built = buildTune(model, sequence, { sequence, actor: 'both', parts: { armR: { offset: [30, 0, 0] } } });
  assert.ok(built.driven.length, 'Raise 30 drives the open model right arm');
  return { doc, model, sequence, built, interval: Array.from(model.Sequences[sequence].Interval) };
}
function bounds(value) {
  return {
    BoundsRadius: value.BoundsRadius,
    MinimumExtent: value.MinimumExtent && Array.from(value.MinimumExtent),
    MaximumExtent: value.MaximumExtent && Array.from(value.MaximumExtent),
  };
}
function stripBounds(model, sequence) {
  const seq = model.Sequences[sequence];
  seq.BoundsRadius = 0; seq.MinimumExtent = new Float32Array(3); seq.MaximumExtent = new Float32Array(3);
  for (const geoset of model.Geosets || []) {
    const entry = geoset.Anims?.[sequence];
    if (entry) { entry.BoundsRadius = 0; entry.MinimumExtent = new Float32Array(3); entry.MaximumExtent = new Float32Array(3); }
  }
}
function maskedTracks(model, original, built, start, end) {
  const byId = new Map(allNodes(model).map(node => [node.ObjectId, node]));
  const before = new Map(allNodes(original).map(node => [node.ObjectId, node]));
  for (const [id, dense] of built.tracks) {
    const node = byId.get(id), source = before.get(id);
    if (!node || !source) continue;
    for (const property of Object.keys(dense)) {
      if (source[property]?.Keys) {
        if (node[property]?.Keys) node[property].Keys = node[property].Keys.filter(key => key.Frame < start || key.Frame > end);
      } else {
        node[property] = clone(source[property]);
      }
    }
  }
  return model;
}
function maskedBytes(original, current, built, sequence, interval, includeBounds) {
  const model = maskedTracks(clone(current), original, built, interval[0], interval[1]);
  if (includeBounds) stripBounds(model, sequence);
  return Buffer.from(generateCompatibleMdx(model));
}
function chunkRanges(bytes) {
  const result = new Map();
  for (let at = 4; at + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', at, at + 4), size = bytes.readUInt32LE(at + 4);
    result.set(id, { start: at + 8, end: at + 8 + size, size }); at += 8 + size;
  }
  return result;
}
function chunkDiffs(left, right) {
  assert.equal(left.length, right.length, 'masked MDX lengths');
  const a = chunkRanges(left), b = chunkRanges(right), result = {};
  assert.deepEqual([...a.keys()], [...b.keys()], 'MDX chunk order');
  for (const [id, x] of a) {
    const y = b.get(id); assert.equal(x.size, y.size, id + ' chunk size');
    let changed = 0;
    for (let i = 0; i < x.size; i++) if (left[x.start + i] !== right[y.start + i]) changed++;
    if (changed) result[id] = changed;
  }
  return result;
}
function copyTargetBounds(destination, source, sequence) {
  for (const field of ['BoundsRadius', 'MinimumExtent', 'MaximumExtent']) destination.Sequences[sequence][field] = clone(source.Sequences[sequence][field]);
  for (let i = 0; i < (source.Geosets || []).length; i++) {
    const from = source.Geosets[i].Anims?.[sequence], to = destination.Geosets[i].Anims?.[sequence];
    if (from && to) for (const field of ['BoundsRadius', 'MinimumExtent', 'MaximumExtent']) to[field] = clone(from[field]);
  }
}

real('Tune Save changes only T interval tracks and T bounds; all masked MDX bytes match', t => {
  const { doc, model, sequence, built, interval } = setup(), original = clone(model), before = bytes(doc);
  doc.apply('Tune: Attack - 1', TRANSFER_SECTIONS, current => applyTune(current, sequence, built));
  const afterModel = clone(doc.model), after = bytes(doc);
  assert.notDeepEqual(after, before, 'Save writes the tuned animation');

  const boundsMaskedBefore = maskedBytes(original, original, built, sequence, interval, true);
  const boundsMaskedAfter = maskedBytes(original, afterModel, built, sequence, interval, true);
  assert.deepEqual(boundsMaskedAfter, boundsMaskedBefore, 'masking driven interval keys and T bounds removes every MDX difference');

  const motionMaskedBefore = maskedBytes(original, original, built, sequence, interval, false);
  const motionMaskedAfter = maskedBytes(original, afterModel, built, sequence, interval, false);
  const differences = chunkDiffs(motionMaskedBefore, motionMaskedAfter);
  t.diagnostic('bounds-only byte differences after masking motion: ' + JSON.stringify(differences));
  assert.ok(differences.SEQS > 0, 'T sequence bounds are the only SEQS difference');
  assert.ok(differences.GEOS > 0, 'existing T geoset animation bounds are the only GEOS difference');
  assert.deepEqual(Object.keys(differences).sort(), ['GEOS', 'SEQS'], 'no non-bounds chunk changed after masking motion');

  const restored = maskedTracks(clone(afterModel), original, built, ...interval); copyTargetBounds(restored, original, sequence);
  assert.deepEqual(Buffer.from(generateCompatibleMdx(restored)), motionMaskedBefore, 'reverting only T bounds removes every remaining byte difference');

  const sequencesBefore = clone(original.Sequences), sequencesAfter = clone(afterModel.Sequences);
  for (const field of ['BoundsRadius', 'MinimumExtent', 'MaximumExtent']) {
    delete sequencesBefore[sequence][field]; delete sequencesAfter[sequence][field];
  }
  assert.deepEqual(sequencesAfter, sequencesBefore, 'sequence count, order, metadata and every other record remain unchanged');
  assert.deepEqual(bounds(afterModel.Info), bounds(original.Info), 'model extents remain unchanged');
  for (let i = 0; i < original.Geosets.length; i++) {
    const a = clone(original.Geosets[i]), b = clone(afterModel.Geosets[i]);
    for (const field of ['BoundsRadius', 'MinimumExtent', 'MaximumExtent']) { delete a[field]; delete b[field]; }
    const ae = a.Anims?.[sequence], be = b.Anims?.[sequence];
    if (ae && be) for (const field of ['BoundsRadius', 'MinimumExtent', 'MaximumExtent']) { delete ae[field]; delete be[field]; }
    assert.deepEqual(b, a, 'geoset ' + i + ' changes only its existing T animation bounds');
    for (let j = 0; j < (original.Geosets[i].Anims || []).length; j++) if (j !== sequence)
      assert.deepEqual(bounds(afterModel.Geosets[i].Anims[j]), bounds(original.Geosets[i].Anims[j]), 'geoset ' + i + ' animation bounds at index ' + j);
  }

  doc.undo();
  assert.deepEqual(bytes(doc), before, 'one editor Undo restores exact original MDX bytes');
});

real('Tune Save matches dense own-arm samples at every writer sample within rotation and translation tolerances', t => {
  let worstRotation = 0, worstTranslation = 0;
  const { doc, model, sequence, built, interval } = setup();
  doc.apply('Tune: Attack - 1', TRANSFER_SECTIONS, current => applyTune(current, sequence, built));
  const saved = openDocument(bytes(doc), 'saved.mdx').model, samples = tuneSamples(model, sequence);
  const nodes = new Map(allNodes(saved).map(node => [node.ObjectId, node]));
  for (const [id, dense] of built.tracks) for (const [property, values] of Object.entries(dense)) {
    const rotation = property === 'Rotation', width = rotation ? 4 : 3;
    for (let i = 0; i < built.times.length; i++) {
      const expected = values.slice(i * width, (i + 1) * width);
      const actual = sampleTrack(nodes.get(id)?.[property], interval[0] + built.times[i], {
        interval, globalSequences: model.GlobalSequences, quaternion: rotation,
        fallback: rotation ? [0, 0, 0, 1] : [0, 0, 0],
      });
      const error = rotation
        ? new Quaternion().fromArray(expected).normalize().angleTo(new Quaternion().fromArray(actual).normalize()) * 180 / Math.PI
        : Math.hypot(...expected.map((value, axis) => value - actual[axis]));
      if (rotation) worstRotation = Math.max(worstRotation,error);
      else worstTranslation = Math.max(worstTranslation,error);
      assert.ok(error <= (rotation ? 0.5 : 0.2) + 1e-5, property + ' error on ' + samples.byId.get(id)?.Name + ' at ' + built.times[i] + ' ms: ' + error);
    }
  }
  t.diagnostic('worst rotation '+worstRotation+' degrees, worst translation '+worstTranslation+' units');
});

real('Tune Save leaves sequence and per-geoset extents absent when T stores none', () => {
  const { doc, sequence, built } = setup(), target = doc.model.Sequences[sequence];
  delete target.BoundsRadius; delete target.MinimumExtent; delete target.MaximumExtent;
  for (const geoset of doc.model.Geosets || []) if (geoset.Anims) delete geoset.Anims[sequence];
  // The document loader supplies default sequence bounds. Exercise the writer directly on a sparse input.
  applyTune(doc.model, sequence, built);
  assert.equal(Object.hasOwn(doc.model.Sequences[sequence], 'BoundsRadius'), false);
  assert.equal(Object.hasOwn(doc.model.Sequences[sequence], 'MinimumExtent'), false);
  assert.equal(Object.hasOwn(doc.model.Sequences[sequence], 'MaximumExtent'), false);
  for (const geoset of doc.model.Geosets || []) assert.equal(geoset.Anims?.[sequence], undefined, 'no target geoset bounds entry is created');
});

real('a newly driven bone holds its original rotation at the boundaries of other animations', () => {
  const { doc, sequence, interval } = setup(), model = doc.model;
  const node = [...model.Bones, ...model.Helpers].find(candidate => candidate.Rotation == null);
  assert.ok(node, 'fixture has a bone without a rotation track');
  const length = interval[1] - interval[0], times = [0, length];
  const q = [0, 0, Math.sin(Math.PI / 12), Math.cos(Math.PI / 12)];
  const built = { length, times, driven: [node.ObjectId], tracks: new Map([[node.ObjectId, { Rotation: new Float32Array([...q, ...q]) }]]) };
  doc.apply('Tune: Attack - 1', TRANSFER_SECTIONS, current => applyTune(current, sequence, built));
  const saved = doc.model.Nodes[node.ObjectId];
  assert.equal(saved.Rotation.LineType, 1);
  for (const [index, other] of model.Sequences.entries()) if (index !== sequence) for (const frame of other.Interval) {
    if (frame >= interval[0] && frame <= interval[1]) continue;
    const value = sampleTrack(saved.Rotation, frame, { interval: other.Interval, globalSequences: model.GlobalSequences, quaternion: true, fallback: [0, 0, 0, 1] });
    const error = new Quaternion().fromArray(value).normalize().angleTo(new Quaternion(0, 0, 0, 1)) * 180 / Math.PI;
    assert.ok(error <= 1e-5, other.Name + ' boundary ' + frame + ' holds original identity rotation; got ' + error + ' degrees');
  }
});
