import test from 'node:test';
import assert from 'node:assert/strict';
import { remapTunes, tuneFromRecipe, tuneHasEdits, tuneSequenceKeys, tuneWindowRecipe, withTunePart } from '../src/tune-window.js';

const model = { Sequences: [{ Interval: [150, 500] }, { Interval: [1000, 1700] }] };
const tune = { sequence: 1, parts: {}, sources: {}, actor: 'both' };

test('a Tune clip edit round trips through the Retarget controls without dropping its elbow or changing T', () => {
  const own = withTunePart(tune, 'armR', { bend: [20] });
  const recipe = tuneWindowRecipe(model, own);
  assert.equal(recipe.length, 700);
  assert.deepEqual(recipe.parts, {});
  const donor = { source: 'grunt', sequence: 0, speed: 1.5 };
  const taken = tuneFromRecipe({ ...recipe, parts: { armR: donor } });
  assert.equal(taken.sequence, 1);
  assert.deepEqual(taken.parts.armR, { bend: [20], donor });
  const dropped = tuneFromRecipe({ ...tuneWindowRecipe(model, taken), parts: {} });
  assert.deepEqual(dropped.parts.armR.bend, [20]);
  assert.equal(dropped.parts.armR.donor, null);
  assert.deepEqual(tune.parts, {});
});

test('returning all Tune controls to default and resetting a part clear the dirty state', () => {
  const own = withTunePart(tune, 'legR', { plant: false });
  assert.ok(tuneHasEdits(own));
  assert.equal(tuneHasEdits(withTunePart(own, 'legR', { plant: true, offset: [0,0,0], bend: [0], motion: 1 })), false);
  assert.equal(tuneHasEdits(withTunePart(own, 'legR', null)), false);
});

test('unsaved tunes follow their animation when Add all or Transplant changes the list', () => {
  const seq = (Name, a, b) => ({ Name, Interval: [a, b] });
  const before = tuneSequenceKeys([seq('Stand', 0, 1000), seq('Attack', 1000, 2000), seq('Walk', 2000, 3000)]);
  // Attack deleted and replaced at the end (Add all): Walk moves from 2 to 1.
  const after = tuneSequenceKeys([seq('Stand', 0, 1000), seq('Walk', 2000, 3000), seq('Attack', 3500, 4500)]);
  const walk = { sequence: 2, parts: { armR: { offset: [30, 0, 0] } } }, attack = { sequence: 1, parts: { armL: { motion: 2 } } };
  const moved = remapTunes({ 1: attack, 2: walk }, before, after);
  assert.deepEqual(Object.keys(moved), ['1'], 'the replaced Attack edits are dropped, never moved onto Walk');
  assert.deepEqual(moved[1], { ...walk, sequence: 1 }, 'the Walk edits follow Walk to its new place');
  // Transplant replaces every animation: nothing survives.
  assert.deepEqual(remapTunes({ 2: walk }, before, tuneSequenceKeys([seq('Walk', 0, 800)])), {});
});
