import test from 'node:test';
import assert from 'node:assert/strict';
import { MIRROR_PARTS, createRecipeHistory, normalizeRecipe, pullTogether, recipeFromJSON, recipeToJSON, setBodyParam } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';

// Pull together is a way of moving: a slider moved while it is on takes the parts joined to it
// along, and what it pulled is plain slider values that stay. The owner's case: the Human's upper
// arm Thickness dragged to 40.
const human = normalizeRecipe({ name: 'Human' });
const move = (recipe, key, value, pull) => {
  const next = setBodyParam(recipe, key, value, makeBody(recipe).height);
  return pull ? pullTogether(recipe, next, key) : next;
};
// How far a ring reaches around its own middle, on average.
function girth(body, name) {
  const ring = body.rings[name], at = v => [0, 1, 2].map(k => body.positions[3 * v + k]);
  const mid = ring.map(at).reduce((sum, p) => sum.map((n, k) => n + p[k] / ring.length), [0, 0, 0]);
  return ring.map(at).reduce((sum, p) => sum + Math.hypot(...p.map((n, k) => n - mid[k])), 0) / ring.length;
}
const same = (a, b) => assert.deepEqual(Array.from(a.positions), Array.from(b.positions));

test('upper arm Thickness pulled to 40 sizes the shoulder above and the forearm and hand below with it', () => {
  const before = makeBody(human), alone = makeBody(move(human, 'upperArmThickness', 40, false));
  const pulled = makeBody(move(human, 'upperArmThickness', 40, true));
  // Off: only the upper arm's own ring changes.
  for (const ring of ['A1L', 'A3L', 'A4L', 'A5L', 'Hd1L', 'T3']) assert.equal(girth(alone, ring), girth(before, ring), ring + ' moved without Pull together');
  assert.ok(girth(alone, 'A2L') > 2 * girth(before, 'A2L'));
  // On: the shoulder and the chest above, the elbow, forearm, wrist and hand below grow, less the further away.
  const grew = ring => girth(pulled, ring) / girth(before, ring);
  for (const ring of ['A1L', 'A3L', 'A4L', 'A5L', 'Hd1L', 'T3']) assert.ok(grew(ring) > 1.05, ring + ' did not follow: ' + grew(ring));
  assert.ok(grew('A1L') > grew('A4L') && grew('A4L') > grew('A5L') && grew('A5L') > grew('Hd1L'), 'Each ring further down follows less');
  assert.ok(grew('A1L') > grew('T3'), 'The chest follows less than the shoulder');
  // The step between the upper arm and the parts next to it is smaller than without the pull.
  const step = (body, a, b) => girth(body, a) / girth(body, b);
  assert.ok(step(pulled, 'A2L', 'A4L') < step(alone, 'A2L', 'A4L'));
  assert.ok(step(pulled, 'A2L', 'A1L') < step(alone, 'A2L', 'A1L'));
  // The legs and the head are not joined to the arm closely enough to move.
  for (const ring of ['L1L', 'L3L', 'H2']) assert.equal(girth(pulled, ring), girth(before, ring), ring);
});

test('the forearm pulled sizes the upper arm and the hand near it; off it does not', () => {
  const before = makeBody(human);
  const pulled = makeBody(move(human, 'forearmThickness', 24, true)), alone = makeBody(move(human, 'forearmThickness', 24, false));
  for (const ring of ['A3L', 'A2L', 'A5L', 'Hd1L']) {
    assert.ok(girth(pulled, ring) > girth(before, ring), ring + ' must grow with the forearm');
    assert.equal(girth(alone, ring), girth(before, ring), ring + ' must stay without Pull together');
  }
});

test('turning Pull together on or off changes nothing, and what a move pulled stays', () => {
  // Pull together is not part of the recipe: the same recipe makes the same body either way.
  assert.equal(Object.hasOwn(human, 'pull'), false);
  const pulled = move(human, 'upperArmThickness', 40, true);
  // Off again: the pulled sliders are the body's own; a saved and opened body keeps them.
  same(makeBody(recipeFromJSON(recipeToJSON(pulled))), makeBody(pulled));
  // A move made while it is off pulls nothing and keeps what the earlier move pulled.
  const later = move(pulled, 'forearmThickness', pulled.params.forearmThickness * 1.5, false);
  for (const key of ['shoulderThickness', 'elbowThickness', 'wristThickness', 'handWidth', 'chestWidth'])
    assert.equal(later.params[key], pulled.params[key], key);
  assert.ok(pulled.params.shoulderThickness > human.params.shoulderThickness);
});

test('a pulled move is one Undo step', () => {
  const history = createRecipeHistory(human);
  const pulled = move(human, 'upperArmThickness', 40, true);
  history.push(pulled);
  assert.deepEqual(history.undo().params, human.params);
  assert.deepEqual(history.redo().params, normalizeRecipe(pulled).params);
});

test('a drag pulls from where it started, however many frames it takes', () => {
  // Every frame of a drag is worked from the body before the drag: the end is the same as one jump.
  const frames = [14, 18, 25, 33, 40].map(value => move(human, 'upperArmThickness', value, true));
  assert.deepEqual(frames.at(-1).params, move(human, 'upperArmThickness', 40, true).params);
  // Back to the start value gives the body back.
  assert.deepEqual(move(human, 'upperArmThickness', human.params.upperArmThickness, true).params, human.params);
});

test('Smooth armpits and hips stays a body setting: old bodies open as they were', () => {
  for (const joined of [true, false]) {
    const recipe = normalizeRecipe({ name: 'Dwarf', params: { hipsWidth: 21 }, joined });
    assert.equal(recipe.joined, joined);
    same(makeBody(recipeFromJSON(recipeToJSON(recipe))), makeBody(recipe));
  }
  const plain = makeBody(normalizeRecipe({ name: 'Dwarf', params: { hipsWidth: 21 } }));
  const smooth = makeBody(normalizeRecipe({ name: 'Dwarf', params: { hipsWidth: 21 }, joined: true }));
  assert.notDeepEqual(Array.from(smooth.positions), Array.from(plain.positions));
});

test('with Mirror off, Pull together pulls only the side being moved', () => {
  const loose = normalizeRecipe({ ...human, mirror: Object.fromEntries(MIRROR_PARTS.map(part => [part, false])) });
  const before = makeBody(loose), height = before.height;
  for (const [side, own, other] of [['R', 'R', 'L'], ['L', 'L', 'R']]) {
    const next = setBodyParam(loose, 'upperArmThickness', 40, height, side);
    const pulled = makeBody(pullTogether(loose, next, 'upperArmThickness', side));
    const grew = ring => girth(pulled, ring) / girth(before, ring);
    for (const ring of ['A1', 'A4', 'Hd1']) {
      assert.ok(grew(ring + own) > 1.05, ring + own + ' did not follow on the moved side: ' + grew(ring + own));
      assert.equal(girth(pulled, ring + other), girth(before, ring + other), ring + other + ' moved on the other side');
    }
  }
});
