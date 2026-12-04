// Owner, 4 Dec 2026: "file sizes cannot inflate due to transfers - they need to stay normal."
// pruneUnneededKeys keeps only the keys the motion needs and never changes what plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleTrack } from '../src/animation.js';
import { pruneUnneededKeys, PRUNE_LIMITS } from '../src/track-prune.js';

const STEP = 1000 / 30;
const dense = (from, to, value, extra = {}) => {
  const keys = [];
  for (let t = from; t <= to + 1e-6; t += STEP) keys.push({ Frame: Math.round(t), Vector: Float32Array.from(value(Math.round(t))), ...extra });
  return keys;
};
const model = (bone, sequences) => ({ Sequences: sequences.map((Interval, i) => ({ Name: 'S' + i, Interval })), Bones: [bone], GlobalSequences: [1000] });
const playsSame = (before, after, interval, quaternion = false) => {
  let worst = 0;
  for (let t = interval[0]; t <= interval[1]; t += 1) {
    const a = sampleTrack(before, t, { interval, fallback: [0, 0, 0], quaternion }), b = sampleTrack(after, t, { interval, fallback: [0, 0, 0], quaternion });
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  }
  return worst;
};

test('a still bone sampled every frame keeps only its first and last key in each animation', () => {
  const keys = [...dense(0, 2000, () => [1, 2, 3]), ...dense(3000, 63000, () => [1, 2, 3])];
  const bone = { Name: 'b', ObjectId: 0, Translation: { LineType: 1, Keys: keys } };
  const m = model(bone, [[0, 2000], [3000, 63000]]);
  pruneUnneededKeys(m);
  assert.deepEqual(m.Bones[0].Translation.Keys.filter(k => k.Frame <= 2000).map(k => k.Frame), [0, 2000]);
  const inLong = m.Bones[0].Translation.Keys.filter(k => k.Frame >= 3000);
  assert.ok(inLong.length <= 8, `a 60 s still stretch keeps ${inLong.length} keys`);
  assert.equal(inLong[0].Frame, 3000); assert.equal(inLong.at(-1).Frame, 63000);
});

test('a moving linear track loses its in-between keys only where the motion is a straight line', () => {
  const value = t => t < 500 ? [t / 10, 0, 0] : [50, (t - 500) / 10, 0];
  const before = { LineType: 1, Keys: dense(0, 1000, value) };
  const m = model({ Name: 'b', ObjectId: 0, Translation: before }, [[0, 1000]]);
  pruneUnneededKeys(m);
  const after = m.Bones[0].Translation;
  assert.ok(after.Keys.length <= 4, `${after.Keys.length} keys`);
  assert.ok(playsSame(before, after, [0, 1000]) <= PRUNE_LIMITS.distance);
});

test('curved (Hermite, flat tangents that bend between every key) and rotation tracks play the same at every ms after the cleanup', () => {
  const pos = t => [Math.sin(t / 300) * 20, Math.cos(t / 200) * 5, t / 100];
  const hermite = { LineType: 2, Keys: dense(0, 2000, pos).map((k, i, all) => ({ ...k, InTan: Float32Array.from([0, 0, 0]), OutTan: Float32Array.from([0, 0, 0]) })) };
  const rot = t => { const a = t / 1000; return [0, 0, Math.sin(a / 2), Math.cos(a / 2)]; };
  const rotation = { LineType: 1, Keys: dense(0, 2000, rot) };
  const bone = { Name: 'b', ObjectId: 0, Translation: hermite, Rotation: rotation };
  const m = model(bone, [[0, 2000]]);
  pruneUnneededKeys(m);
  assert.ok(playsSame(hermite, m.Bones[0].Translation, [0, 2000]) <= PRUNE_LIMITS.distance * 1.01);
  assert.ok(playsSame(rotation, m.Bones[0].Rotation, [0, 2000], true) <= 1e-3);
  assert.ok(m.Bones[0].Rotation.Keys.length < rotation.Keys.length, 'a steady turn needs few keys');
});

test('global-sequence tracks, short tracks and keys outside every animation are left alone', () => {
  const still = () => [0, 0, 0];
  const global = { LineType: 1, GlobalSeqId: 0, Keys: dense(0, 1000, still) };
  const outside = { LineType: 1, Keys: [...dense(0, 1000, still), ...dense(5000, 6000, still)] };
  const short = { LineType: 1, Keys: dense(0, 66, still) };
  const m = { Sequences: [{ Name: 'S', Interval: [0, 1000] }], GlobalSequences: [1000], Bones: [
    { Name: 'g', ObjectId: 0, Translation: global }, { Name: 'o', ObjectId: 1, Translation: outside }, { Name: 's', ObjectId: 2, Scaling: short }] };
  pruneUnneededKeys(m);
  assert.equal(m.Bones[0].Translation, global);
  assert.equal(m.Bones[2].Scaling, short);
  assert.equal(m.Bones[1].Translation.Keys.filter(k => k.Frame >= 5000).length, dense(5000, 6000, still).length);
});
