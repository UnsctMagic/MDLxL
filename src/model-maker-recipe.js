import { Buffer } from 'buffer';
import { BODY_MOLDS } from './model-maker-molds.js';
import { buildTopology, bodyFeatures } from './model-maker-body.js';
import { refineTopology } from './model-maker-refine.js';
import { BODY_DETAILS, BODY_PARAMS, BODY_PARTS, SEAMS } from './model-maker-params.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const percent = key => key === 'jaw' || key === 'bulk' || key === 'crouch' || key === 'hornCurl';
const angles = new Set(['hunch','headTilt','earAngle','hornAngle','armAngle','bow','earSweep','tuskSpread','tailLift']);
const hidden = { trunkSquare: [2, 3.5], rear: [0, 12], pecs: [0, 12], traps: [0, 0.6], face: [0, 1] };
const partner = { neckWidth: 'neckDepth', hipsWidth: 'hipJointWidth' };
const fields = new Map(BODY_PARAMS.map(field => [field.key, field]));

const parts = BODY_PARTS.slice(1).map(part => part.id);
const featureOrder = ['ears','tusks','horns','tail','face','bust'];
const normalizedPolygons = input => Object.fromEntries(parts.map(id =>
  [id, Number.isFinite(input?.[id]) ? clamp(Math.round(input[id]),0,3) : 0]));

export function sculptMesh(recipe) {
  const flags=bodyFeatures(recipe.params);
  return {detail:recipe.detail,features:featureOrder.filter(key=>flags[key]).join(','),polygons:recipe.polygons};
}

function sculptJSON() {
  const { detail, features, polygons, deltas } = this;
  const bytes = Buffer.alloc(deltas.length*4);
  deltas.forEach((value,i) => bytes.writeFloatLE(value,i*4));
  return { detail, features, polygons, deltas: bytes.toString('base64') };
}

function sculptBlock(block) {
  if (!block || !Object.hasOwn(BODY_DETAILS,block.detail)) return null;
  const { detail } = block;
  const features = featureOrder.filter(key => String(block.features || '').split(',').includes(key));
  const polygons = normalizedPolygons(block.polygons);
  const cage = buildTopology(detail,Object.fromEntries(features.map(id => [id,true])));
  const length = 3*refineTopology(cage,polygons).counts.vertices;
  let deltas = block.deltas;
  if (typeof deltas === 'string') {
    const bytes = Buffer.from(deltas,'base64');
    if (bytes.length !== length*4) return null;
    deltas = Float32Array.from({ length }, (_,i) => bytes.readFloatLE(i*4));
  } else {
    if (!(deltas instanceof Float32Array || Array.isArray(deltas)) || deltas.length !== length) return null;
    deltas = new Float32Array(deltas);
  }
  if (!deltas.every(Number.isFinite)) return null;
  const sculpt = { detail, features: features.join(','), polygons, deltas };
  Object.defineProperty(sculpt,'toJSON',{ value: sculptJSON });
  return sculpt;
}

export function normalizedCuts(input, face) {
  const cuts=new Set(input || []);
  if(face && (cuts.has('head|neck') || cuts.has('face|neck'))) {
    cuts.add('head|neck'); cuts.add('face|neck');
  }
  if(!face) cuts.delete('face|neck');
  return SEAMS.filter(seam=>cuts.has(seam)).sort();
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
  const cuts = normalizedCuts(input.cuts,params.face>0);
  const textures = {};
  for (const id of parts) {
    const texture = input.textures?.[id];
    if (texture?.path) textures[id] = { path: texture.path,
      size: Number.isFinite(texture.size) ? clamp(Math.round(texture.size),8,128) : 48 };
  }
  return { schema: 'mdlxl-body', version: 3, name: String(input.name || mold.name),
    detail, scale, params, features: {}, polygons: normalizedPolygons(input.polygons),
    cuts, textures, sculpt: sculptBlock(input.sculpt) };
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
  return JSON.stringify(normalizeRecipe(recipe));
}

export function recipeFromJSON(text) {
  const data = JSON.parse(text);
  if (data?.schema !== 'mdlxl-body' || ![2,3].includes(data.version)) throw new Error('This file is not a body.');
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
