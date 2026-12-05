import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { buildTune, tuneEndPoint } from '../src/anim-tune.js';
import { fixturePath, loadTuneModel, skipWithoutModels } from './helpers/tune-samples.js';

const real = skipWithoutModels(test);
const footman = () => loadTuneModel(fixturePath('transfer-footman'));
const correlation = (x, y) => {
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let n = 0, dx = 0, dy = 0;
  x.forEach((v, i) => { n += (v - mx) * (y[i] - my); dx += (v - mx) ** 2; dy += (y[i] - my) ** 2; });
  return n / Math.sqrt(dx * dy || 1);
};
function rhythm(model, sequence, parts) {
  const [a, b] = model.Sequences[sequence].Interval, tune = { sequence, actor: 'both', parts, sources: {} }, chest = [], hand = [];
  for (let t = 0; t <= b - a; t += 66) {
    chest.push(tuneEndPoint(model, new Map(), tune, 'chest', t).end[2]);
    // The hand seen from the body it hangs on (its anchor turned back to the reference pose): the arm's own movement.
    const p = tuneEndPoint(model, new Map(), tune, 'armR', t), own = new Vector3(...p.end).sub(new Vector3(...p.root)).applyQuaternion(new Quaternion(...p.anchor).invert());
    hand.push(own.z);
  }
  return { chest, hand };
}

real('Sync 0 leaves the animation exactly as it is', () => {
  const model = footman(), sequence = model.Sequences.findIndex(s => s.Name === 'Stand - 1');
  const plain = buildTune(model, sequence, { sequence, actor: 'both', parts: {} });
  const zero = buildTune(model, sequence, { sequence, actor: 'both', parts: { armR: { sync: 0, follow: false } } });
  assert.deepEqual(zero.tracks, plain.tracks, 'nothing changes: the result is the untouched animation');
});

real('Sync plus puts the hand on the chest\'s beat; minus moves it off', () => {
  const model = footman(), sequence = model.Sequences.findIndex(s => s.Name === 'Stand - 1');
  const own = rhythm(model, sequence, {}), on = rhythm(model, sequence, { armR: { sync: 1 } }), off = rhythm(model, sequence, { armR: { sync: -1 } });
  // On the beat means rising and falling together or exactly opposite (the part keeps its own direction): |correlation| near 1.
  const before = Math.abs(correlation(own.chest, own.hand)), synced = Math.abs(correlation(on.chest, on.hand)), unsynced = Math.abs(correlation(off.chest, off.hand));
  assert.ok(synced > 0.9, `at +100% the hand rises and falls with the chest (${before.toFixed(2)} -> ${synced.toFixed(2)})`);
  assert.ok(synced > before, 'Sync plus brings it closer to the beat than it was');
  assert.ok(unsynced < before, `Sync minus takes it further off the beat (${before.toFixed(2)} -> ${unsynced.toFixed(2)})`);
  assert.deepEqual(on.chest, own.chest, 'the chest, the beat itself, is not moved');
});
