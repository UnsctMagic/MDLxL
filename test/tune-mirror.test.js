import test from 'node:test';
import assert from 'node:assert/strict';
import { mirrorTunePart, otherSideKey } from '../src/tune-window.js';

test('each limb has its counterpart on the other side; trunk parts have none', () => {
  assert.equal(otherSideKey('armL'), 'armR');
  assert.equal(otherSideKey('legR'), 'legL');
  assert.equal(otherSideKey('armR2'), 'armL2');
  assert.equal(otherSideKey('head'), null);
  assert.equal(otherSideKey('chest'), null);
});

test('Copy to the other side mirrors Turn and Roll, keeps Raise, Bend, Motion, fix times and lengths', () => {
  const tune = { sequence: 4, parts: {
    legL: { motion: 1.4, offset: [10, 20, -5], bend: [12], plant: false, fixes: [{ time: 300, raise: 4, turn: 6, roll: -2, width: 400 }] },
    legR: { motion: 0.5, offset: [1, 1, 1], grip: false },
  } };
  const out = mirrorTunePart(tune, 'legL');
  assert.deepEqual(out.parts.legR, { motion: 1.4, sync: 0, offset: [10, -20, 5], bend: [12], plant: false, grip: false, fixes: [{ time: 300, raise: 4, turn: -6, roll: 2, width: 400 }] });
  assert.deepEqual(out.parts.legL, tune.parts.legL, 'the source limb is unchanged');
  assert.deepEqual(tune.parts.legR, { motion: 0.5, offset: [1, 1, 1], grip: false }, 'the input is not modified');
});

test('a borrowed limb on either side is left alone', () => {
  const tune = { parts: { armL: { offset: [5, 0, 0] }, armR: { donor: { source: 'grunt' } } } };
  assert.equal(mirrorTunePart(tune, 'armL'), tune);
  assert.equal(mirrorTunePart({ parts: { armL: { donor: { source: 'grunt' } } } }, 'armL').parts.armR, undefined);
});
