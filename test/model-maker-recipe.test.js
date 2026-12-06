import { SEAMS } from '../src/model-maker-params.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import {
  createRecipeHistory, normalizeRecipe, recipeFromJSON, recipeToJSON, setBodyParam,
} from '../src/model-maker-recipe.js';

const human = { name: 'Human', detail: 'medium', scale: 1, params: BODY_MOLDS[0].params };

test('normalization clamps values and drops unknown recipe and parameter keys', () => {
  const input = {
    ...human,
    mystery: true,
    params: { ...human.params, headHeight: 200, handThickness: -1, hunch: -99, bulk: 99, jaw: 0, mystery: 5 },
  };
  const actual = normalizeRecipe(input);
  assert.equal(actual.schema, 'mdlxl-body');
  assert.equal(actual.version, 5);
  assert.equal(actual.params.headHeight, 96.5);
  assert.equal(actual.params.handThickness, 2);
  assert.equal(actual.params.hunch, -10);
  assert.equal(actual.params.bulk, 1.6);
  assert.equal(actual.params.jaw, 0.3);
  assert.equal(actual.params.hipJointWidth, human.params.hipJointWidth);
  assert.ok(!Object.hasOwn(actual, 'mystery'));
  assert.ok(!Object.hasOwn(actual.params, 'mystery'));
  assert.equal(input.params.headHeight, 200);
});

test('older versions upgrade with empty shaping and keep the fine face they were made with', () => {
  const recipe = recipeFromJSON(JSON.stringify({ schema: 'mdlxl-body', version: 2, ...human }));
  assert.equal(recipe.version, 5);
  // Before version 4 a detailed face was always the fine one; a new body starts with the plain one.
  assert.equal(recipe.params.face, 2);
  assert.equal(recipeFromJSON(JSON.stringify({ schema: 'mdlxl-body', version: 3, ...human })).params.face, 2);
  assert.equal(normalizeRecipe(human).params.face, 1);
  assert.deepEqual(Object.values(recipe.polygons), Array(12).fill(0));
  assert.deepEqual([recipe.cuts, recipe.textures, recipe.sculpt], [[], {}, null]);
  const edited = normalizeRecipe({ ...recipe, polygons: { head: 9, chest: 1.8, hips: -2 },
    cuts: ['head|neck', 'chest|upper-arm', 'head|neck'], textures: { head: {path: 'Textures\\\\Face.blp', repeat: 2} } });
  assert.deepEqual([edited.polygons.head, edited.polygons.chest, edited.polygons.hips], [3,2,0]);
  assert.deepEqual(edited.cuts, SEAMS.filter(seam => seam.endsWith('|neck') || seam.endsWith('|upper-arm')).sort());
  assert.deepEqual(recipeFromJSON(recipeToJSON(edited)), edited);
});

test('slider values account for scale and keep hidden neck and hip partners in ratio', () => {
  const recipe = normalizeRecipe({ ...human, scale: 2 });
  const neck = setBodyParam(recipe, 'neckWidth', 24);
  assert.equal(neck.params.neckWidth, 12);
  assert.equal(neck.params.neckDepth, recipe.params.neckDepth * (12 / recipe.params.neckWidth));
  const hips = setBodyParam(recipe, 'hipsWidth', 78);
  assert.equal(hips.params.hipsWidth, 39);
  assert.equal(hips.params.hipJointWidth, recipe.params.hipJointWidth * (39 / recipe.params.hipsWidth));
  assert.equal(setBodyParam(recipe, 'height', 150, 100).scale, 3);
  assert.equal(setBodyParam(recipe, 'bulk', 120).params.bulk, 1.2);
  assert.equal(setBodyParam(recipe, 'jaw', 90).params.jaw, 0.9);
});

test('JSON stores sculpt as little-endian Float32 bytes and restores the entire recipe', () => {
  const deltas = new Float32Array(208 * 3);
  deltas[0] = 1.5;
  deltas[1] = -0.75;
  deltas[deltas.length - 1] = 0.125;
  const recipe = normalizeRecipe({ ...human, sculpt: { detail: 'low', deltas } });
  const json = recipeToJSON(recipe);
  const bytes = Buffer.from(JSON.parse(json).sculpt.deltas, 'base64');
  assert.equal(bytes.length, deltas.length * 4);
  assert.deepEqual([...bytes.subarray(0, 8)], [0, 0, 192, 63, 0, 0, 64, 191]);
  assert.equal(bytes.readFloatLE(bytes.length - 4), 0.125);
  assert.deepEqual(recipeFromJSON(json), recipe);
  const invalid = JSON.parse(json);
  invalid.sculpt.deltas = bytes.subarray(4).toString('base64');
  assert.equal(recipeFromJSON(JSON.stringify(invalid)).sculpt, null);
  assert.throws(() => recipeFromJSON(JSON.stringify({ ...invalid, schema: 'unrelated' })));
  assert.equal(normalizeRecipe({ ...human, sculpt: { detail: 'low', deltas: deltas.subarray(1) } }).sculpt, null);
});

test('window history snapshots changes, supports undo and redo, and discards a replaced future', () => {
  const initial = normalizeRecipe(human);
  const one = normalizeRecipe({ ...initial, name: 'One' });
  const two = normalizeRecipe({ ...initial, name: 'Two' });
  const replacement = normalizeRecipe({ ...initial, name: 'Replacement' });
  const history = createRecipeHistory(initial);
  history.push(one);
  history.push(two);
  assert.deepEqual(history.undo(), one);
  assert.deepEqual(history.undo(), initial);
  assert.deepEqual(history.redo(), one);
  assert.deepEqual(history.redo(), two);
  history.undo();
  history.push(replacement);
  assert.deepEqual(history.redo(), replacement);
  assert.deepEqual(history.undo(), one);
});

test('history retains the last 100 undo steps', () => {
  const recipe = normalizeRecipe(human);
  const history = createRecipeHistory(recipe);
  for (let step = 1; step <= 105; step++) history.push({ ...recipe, name: String(step) });
  for (let step = 104; step >= 5; step--) assert.equal(history.undo().name, String(step));
  assert.equal(history.undo().name, '5');
  for (let step = 6; step <= 105; step++) assert.equal(history.redo().name, String(step));
  assert.equal(history.redo().name, '105');
});
