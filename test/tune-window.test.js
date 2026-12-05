import test from 'node:test';
import assert from 'node:assert/strict';
import { tuneFromRecipe, tuneHasEdits, tuneWindowRecipe, withTunePart } from '../src/tune-window.js';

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
