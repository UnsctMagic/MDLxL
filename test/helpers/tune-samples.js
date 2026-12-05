import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Quaternion, Vector3 } from 'three';
import { allNodes, composeNodeMatrices, nodePivot, sampleTrack } from '../../src/animation.js';
import { parseCompatibleMdx } from '../../src/mdx-compatibility.js';

export const { fixturePath, testModel, skipWithoutModels } = createRequire(import.meta.url)('./fixtures.cjs');

export function loadTuneModel(file) {
  const bytes = readFileSync(file);
  return parseCompatibleMdx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

export function tuneSequence(model, name) {
  const index = model.Sequences.findIndex(sequence => sequence.Name === name);
  assert.ok(index >= 0, 'missing sequence ' + name);
  return index;
}

export function tuneSamples(model, sequence) {
  const byId = new Map(allNodes(model).map(node => [node.ObjectId, node]));
  const ids = [...byId.keys()];
  const { Interval: interval, NonLooping } = model.Sequences[sequence];
  const length = interval[1] - interval[0];
  const frameAt = time => interval[0] + (NonLooping || time < length ? time : 0);

  function localAt(node, frame, dense, index) {
    const options = { interval, globalSequences: model.GlobalSequences, globalTime: frame };
    return {
      t: new Vector3().fromArray(dense?.Translation
        ? dense.Translation.slice(index * 3, index * 3 + 3)
        : sampleTrack(node.Translation, frame, { ...options, fallback: [0, 0, 0] })),
      r: new Quaternion().fromArray(dense?.Rotation
        ? dense.Rotation.slice(index * 4, index * 4 + 4)
        : sampleTrack(node.Rotation, frame, { ...options, fallback: [0, 0, 0, 1], quaternion: true })),
      s: new Vector3().fromArray(sampleTrack(node.Scaling, frame, { ...options, fallback: [1, 1, 1] })),
    };
  }

  return {
    byId, ids, interval, frameAt,
    localAt: (id, time, built, index) => localAt(byId.get(id), frameAt(time), built?.tracks.get(id), index),
    matrices: (time, built, index) => composeNodeMatrices(model, ids, node =>
      localAt(node, frameAt(time), built?.tracks.get(node.ObjectId), index), byId),
    pivot: (world, id) => new Vector3().fromArray(nodePivot(model, byId.get(id), id)).applyMatrix4(world.get(id)),
  };
}

export function rotationOf(matrix) {
  const rotation = new Quaternion();
  matrix.decompose(new Vector3(), rotation, new Vector3());
  return rotation.normalize();
}

export function tipLocal(part, reference) {
  return part.tip?.clone().applyMatrix4(reference.get(part.marker).clone().invert());
}

export function limbEnd(samples, world, part, tip) {
  return tip ? tip.clone().applyMatrix4(world.get(part.marker)) : samples.pivot(world, part.marker);
}
