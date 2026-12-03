import { Buffer } from 'buffer';
import { BODY_MOLDS } from './model-maker-molds.js';
import { BODY_DETAILS, BODY_PARAMS } from './model-maker-params.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const percent = key => key === 'jaw' || key === 'bulk' || key === 'crouch';
const angles = new Set(['hunch','headTilt','earAngle','hornAngle','armAngle','bow']);
const hidden = { trunkSquare: [2, 3.5], rear: [0, 12], pecs: [0, 12], traps: [0, 0.6] };
const partner = { neckWidth: 'neckDepth', hipsWidth: 'hipJointWidth' };
const fields = new Map(BODY_PARAMS.map(field => [field.key, field]));

function sculptBlock(block) {
  if (block == null) return null;
  const { detail } = block;
  const length = BODY_DETAILS[detail]?.vertices * 3;
  if (block.deltas?.length !== length ||
      !Array.from(block.deltas).every(Number.isFinite)) throw new Error('This file is not a body.');
  return { detail, deltas: new Float32Array(block.deltas) };
}

export function normalizeRecipe(input = {}) {
  const mold = BODY_MOLDS.find(item => item.name === input.name) || BODY_MOLDS[0];
  const params = { ...mold.params };
  for (const key of Object.keys(params)) {
    const value = input.params?.[key];
    if (!Number.isFinite(value)) continue;
    const field = fields.get(key);
    if (field) {
      const unit = percent(key) ? 100 : 1;
      params[key] = clamp(value, field.min / unit, field.max / unit);
    } else if (hidden[key]) params[key] = clamp(value, ...hidden[key]);
    else if (value > 0) params[key] = value;
  }
  const detail = Object.hasOwn(BODY_DETAILS, input.detail) ? input.detail : 'medium';
  const scale = Number.isFinite(input.scale) && input.scale > 0 ? input.scale : 1;
  return { schema: 'mdlxl-body', version: 2, name: String(input.name || mold.name),
    detail, scale, params, features: {}, sculpt: sculptBlock(input.sculpt) };
}

export function sliderValues(recipe, field, height) {
  const { key, min, max, step } = field;
  if (key === 'height') return { min, max, step, value: height };
  if (percent(key)) return { min, max, step, value: recipe.params[key] * 100 };
  const unit = angles.has(key) ? 1 : recipe.scale;
  return { min: min * unit, max: max * unit, step: step * unit, value: recipe.params[key] * unit };
}

export function setBodyParam(recipe, key, displayValue, height) {
  const { min, max } = sliderValues(recipe, fields.get(key), height);
  const value = clamp(displayValue, min, max);
  if (key === 'height') return { ...recipe, scale: recipe.scale * value / height };
  const unit = percent(key) ? 100 : angles.has(key) ? 1 : recipe.scale;
  const params = { ...recipe.params, [key]: value / unit };
  if (partner[key]) params[partner[key]] *= params[key] / recipe.params[key];
  return { ...recipe, params };
}

export function recipeToJSON(recipe) {
  const result = normalizeRecipe(recipe);
  if (result.sculpt) {
    const values = result.sculpt.deltas, bytes = Buffer.alloc(values.length * 4);
    for (let i = 0; i < values.length; i++) bytes.writeFloatLE(values[i], i * 4);
    result.sculpt.deltas = bytes.toString('base64');
  }
  return JSON.stringify(result);
}

export function recipeFromJSON(text) {
  const data = JSON.parse(text);
  if (data?.schema !== 'mdlxl-body' || data.version !== 2) throw new Error('This file is not a body.');
  if (data.sculpt != null) {
    const { detail, deltas } = data.sculpt;
    const length = BODY_DETAILS[detail]?.vertices * 3;
    if (typeof deltas !== 'string' || deltas.length !== 4 * Math.ceil(length * 4 / 3)) throw new Error('This file is not a body.');
    const bytes = Buffer.from(deltas, 'base64');
    if (bytes.length !== length * 4) throw new Error('This file is not a body.');
    data.sculpt.deltas = Float32Array.from({ length }, (_, i) => bytes.readFloatLE(i * 4));
  }
  return normalizeRecipe(data);
}

export function createRecipeHistory(initial) {
  const snapshots = [normalizeRecipe(initial)];
  let cursor = 0;
  return {
    push(recipe) {
      snapshots.splice(cursor + 1, Infinity, normalizeRecipe(recipe));
      if (snapshots.length > 101) snapshots.shift();
      cursor = snapshots.length - 1;
      return normalizeRecipe(snapshots[cursor]);
    },
    undo() { cursor = Math.max(0, cursor - 1); return normalizeRecipe(snapshots[cursor]); },
    redo() { cursor = Math.min(snapshots.length - 1, cursor + 1); return normalizeRecipe(snapshots[cursor]); },
  };
}
