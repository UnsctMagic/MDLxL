import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRecipe, recipeToJSON, setBodyParam, setPartMirror, sliderValues, sculptMesh } from '../src/model-maker-recipe.js';
import { bodyFeatures } from '../src/model-maker-body.js';
import { BODY_PARAMS } from '../src/model-maker-params.js';
import { makeBody } from '../src/model-maker-make.js';

const build = (params = {}, extra = {}) => makeBody(normalizeRecipe({ name: 'Orc', params, ...extra }));
const rows = [['foot', 'toeClaw', 'toeClaws', 'toeClawCount'], ['hand', 'claw', 'claws', 'clawCount']];
const claws = (body, prefix, side) => Object.keys(body.rings).filter(name => new RegExp('^' + prefix + '\\d+' + side + '$').test(name)).sort();
const at = (body, v) => [0, 1, 2].map(a => body.positions[3 * v + a]);
// The middle of a claw's base and how far its base reaches from that middle.
function base(body, name) {
  const ring = body.rings[name].slice(0, -1), points = ring.map(v => at(body, v));
  const centre = [0, 1, 2].map(a => points.reduce((sum, p) => sum + p[a], 0) / points.length);
  return { centre, radius: Math.max(...points.map(p => Math.hypot(...p.map((q, a) => q - centre[a])))), tip: at(body, body.rings[name].at(-1)) };
}
// Edges that do not have a face on each side. The claws add none.
function openEdges(body) {
  const uses = new Map();
  for (let f = 0; f < body.faces.length; f += 3) for (let k = 0; k < 3; k++) {
    const a = body.faces[f + k], b = body.faces[f + (k + 1) % 3], key = Math.min(a, b) + ',' + Math.max(a, b);
    uses.set(key, (uses.get(key) || 0) + 1);
  }
  return [...uses.values()].filter(n => n !== 2).length;
}

test('Claw count sets how many claws a block foot or a fist has, side by side without overlapping', () => {
  for (const [, prefix, length, key] of rows) for (const count of [1, 2, 3, 4, 5]) {
    const body = build({ [length]: 8, [key]: count });
    for (const side of ['L', 'R']) {
      const names = claws(body, prefix, side);
      assert.equal(names.length, count, `${key} ${count} ${side}`);
      const bases = names.map(name => base(body, name));
      for (let i = 0; i < bases.length; i++) for (let j = i + 1; j < bases.length; j++) {
        const gap = Math.hypot(...bases[i].centre.map((q, a) => q - bases[j].centre[a]));
        assert.ok(gap > bases[i].radius + bases[j].radius, `${key} ${count}: claws ${i} and ${j} overlap`);
        assert.ok(Math.hypot(...bases[i].tip.map((q, a) => q - bases[j].tip[a])) > 1e-3, `${key} ${count}: claws ${i} and ${j} share a tip`);
      }
    }
    assert.equal(openEdges(body), openEdges(build()), `${key} ${count}: the claws are closed`);
    // The claws grow out of the same front: the row's ends do not move out past the three-claw row.
    if (prefix === 'toeClaw') {
      const span = b => { const y = claws(b, prefix, 'L').map(name => base(b, name).centre[1]); return Math.max(...y) - Math.min(...y); };
      assert.ok(span(body) <= span(build({ [length]: 8 })) + 1e-6, `${key} ${count}: the row stays across the front`);
    }
  }
});

test('three claws stay the body it always was, and the count is not written into its file', () => {
  for (const [, , length, key] of rows) {
    const before = normalizeRecipe({ name: 'Orc', params: { [length]: 8 } });
    const same = normalizeRecipe({ name: 'Orc', params: { [length]: 8, [key]: 3 } });
    assert.equal(recipeToJSON(same), recipeToJSON(before));
    assert.equal(Object.hasOwn(JSON.parse(recipeToJSON(before)).params, key), false);
    assert.deepEqual(makeBody(same).positions, makeBody(before).positions);
    const body = makeBody(before);
    assert.equal(sliderValues(before, BODY_PARAMS.find(field => field.key === key), body.height, body).value, 3);
    // Whole steps only.
    assert.equal(normalizeRecipe({ name: 'Orc', params: { [length]: 8, [key]: 4.4 } }).params[key], 4);
  }
});

test('Claw count follows the Mirror box and the slider shows only for a fist or a block foot with claws', () => {
  for (const [part, prefix, length, key] of rows) {
    const recipe = normalizeRecipe({ name: 'Orc', params: { [length]: 8 } });
    const body = makeBody(recipe), height = body.height;
    const mirrored = setBodyParam(recipe, key, 5, height);
    assert.equal(claws(makeBody(normalizeRecipe(mirrored)), prefix, 'R').length, 5);
    const apart = setPartMirror(recipe, part, false, 'L');
    const own = normalizeRecipe(setBodyParam(setBodyParam(apart, key, 5, height, 'L'), key, 2, height, 'R'));
    const made = makeBody(own);
    assert.equal(claws(made, prefix, 'L').length, 5);
    assert.equal(claws(made, prefix, 'R').length, 2);
    // A body with a different count on each side still keeps its sculpt shape.
    assert.ok(sculptMesh(own).features.includes(key + '5L') && sculptMesh(own).features.includes(key + '2R'));
    assert.equal(openEdges(made), openEdges(build()));
    const shown = params => BODY_PARAMS.filter(field => field.key === key).every(field => bodyFeatures(params)[field.needs]);
    assert.ok(shown(recipe.params));
    assert.ok(!shown({ ...recipe.params, [length]: 0 }), 'no claws, no count');
    assert.ok(!shown({ ...recipe.params, ...(part === 'foot' ? { footType: 'Toes' } : { handType: 'Fingers' }) }), 'one claw per digit');
  }
});

test('Claw spread, turn and tilt still turn a row of five, and digits keep one claw each', () => {
  for (const [, prefix, length, key] of rows) {
    const row = { [length]: 8, [key]: 5 }, plain = build(row);
    for (const suffix of ['Spread', 'Turn', 'Tilt']) {
      const turned = build({ ...row, [prefix + suffix]: suffix === 'Spread' ? .5 : 30 });
      const tips = b => claws(b, prefix, 'L').map(name => base(b, name).tip);
      assert.notDeepEqual(tips(turned), tips(plain), prefix + suffix);
    }
  }
  const digits = { footType: 'Toes', toeCount: 4, handType: 'Fingers', fingerCount: 4, claws: 4, toeClaws: 4 };
  assert.deepEqual(build({ ...digits, clawCount: 1, toeClawCount: 5 }).positions, build(digits).positions);
});
