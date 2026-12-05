import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTransfer, defaultTransferPart, transferRig } from '../src/anim-transfer.js';
import { buildTune } from '../src/anim-tune.js';
import { fixturePath, limbEnd, loadTuneModel, skipWithoutModels, tipLocal, tuneSamples, tuneSequence } from './helpers/tune-samples.js';
import { sampleNodeMatrices } from '../src/animation.js';

const real = skipWithoutModels(test);

function story() {
  const model = loadTuneModel(fixturePath('transfer-footman'));
  const grunt = loadTuneModel(fixturePath('transfer-grunt'));
  const sequence = tuneSequence(model, 'Attack - 1'), actor = 'both';
  const rig = transferRig(model, { sequence, actor }), part = rig.parts.armR;
  const donor = {
    ...defaultTransferPart(rig, part.key), source: 'grunt', sequence: tuneSequence(grunt, 'Attack - 1'), from: part.key,
  };
  const sources = new Map([['grunt', grunt]]), sourceSettings = { grunt: { mirror: false } };
  const [start, end] = model.Sequences[sequence].Interval;
  const expected = buildTransfer(model, sources, {
    base: { sequence, actor }, length: end - start, sources: sourceSettings, parts: { [part.key]: donor },
  });
  assert.ok(expected.tracks.size > 0, 'Retarget must produce tracks for the donor arm');
  const tune = bend => buildTune(model, sequence, {
    sequence, actor, sources: sourceSettings, parts: { [part.key]: { donor, bend } }, on: {},
  }, { sources });
  return { model, sequence, rig, part, expected, tune };
}

real('Tune donor right arm matches direct Retarget track values element by element', () => {
  const { expected, tune } = story(), actual = tune([]);
  assert.equal(actual.length, expected.length);
  assert.deepEqual(actual.times, expected.times);
  assert.deepEqual(actual.driven, expected.driven);
  assert.deepEqual(actual.tracks, expected.tracks);
});

real('Tune donor Bend +20 changes only the Footman inner joint and descendants', () => {
  const { model, sequence, rig, part, expected, tune } = story();
  const actual = tune([20]), samples = tuneSamples(model, sequence);
  assert.deepEqual(actual.times, expected.times);
  const inner = part.joints.slice(1).filter(id => part.tip || id !== part.marker);
  const [joint] = inner;
  assert.ok(joint != null && part.tip, 'Footman right arm needs the tip and an eligible inner joint');
  assert.ok(expected.tracks.get(joint)?.Rotation && actual.tracks.get(joint)?.Rotation, 'donor and bent rotations must exist');
  assert.notDeepEqual(actual.tracks.get(joint).Rotation, expected.tracks.get(joint).Rotation);
  const ref = sampleNodeMatrices(model, rig.reference.frame, rig.reference.sequence), tip = tipLocal(part, ref);
  let largestTipShift = 0;
  actual.times.forEach((time, index) => {
    const before = samples.matrices(time, expected, index), after = samples.matrices(time, actual, index);
    for (const id of samples.ids) {
      let parent = id;
      const seen = new Set();
      while (samples.byId.has(parent) && parent !== joint && !seen.has(parent)) {
        seen.add(parent);
        parent = samples.byId.get(parent).Parent;
      }
      if (parent !== joint) {
        const error = Math.max(...before.get(id).elements.map((entry, col) => Math.abs(entry - after.get(id).elements[col])));
        assert.ok(error < 1e-4, 'joint outside bent branch changed at ' + time + ': ' + samples.byId.get(id).Name);
      }
    }
    largestTipShift = Math.max(largestTipShift, limbEnd(samples, before, part, tip).distanceTo(limbEnd(samples, after, part, tip)));
  });
  assert.ok(largestTipShift > 1e-4 * part.length, 'the tip should follow the elbow bend');
});
