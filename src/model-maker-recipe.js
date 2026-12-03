import { Buffer } from 'buffer';
import { BODY_MOLDS } from './model-maker-molds.js';
import { buildTopology, bodyFeatures } from './model-maker-body.js';
import { refineTopology } from './model-maker-refine.js';
import { BODY_DETAILS, BODY_PARAMS, BODY_PARTS, SEAMS } from './model-maker-params.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const percents = new Set(['jaw','bulk','frame','legs','crouch','hornCurl','mouthOpen','hornBend','hornTwist','hornTip','hornPlace','earHeight','earTip']);
const percent = key => percents.has(key);
const angles = new Set(['hunch','headTilt','earAngle','hornAngle','armAngle','bow','earSweep','tuskSpread','tailLift','earDroop']);
const hidden = { trunkSquare: [2, 3.5], rear: [0, 12], pecs: [0, 12], traps: [0, 0.6], face: [0, 2], mouth: [0, 1] };
const partner = { neckWidth: 'neckDepth', hipsWidth: 'hipJointWidth' };
const fields = new Map(BODY_PARAMS.map(field => [field.key, field]));

const parts = BODY_PARTS.slice(1).map(part => part.id);
const featureOrder = ['ears','tusks','horns','tail','face','bust','fine','mouth','earMid','claws','toeClaws','spikes','mane','armFur','legFur'];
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

function sculptBlock(block, old) {
  if (!block || !Object.hasOwn(BODY_DETAILS,block.detail)) return null;
  const { detail } = block, named = String(block.features || '').split(',');
  // Before version 4 every detailed face was the fine one.
  if (old && named.includes('face')) named.push('fine');
  const features = featureOrder.filter(key => named.includes(key));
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

function uvJSON() {
  const bytes = Buffer.alloc(this.values.length*4);
  this.values.forEach((value,i) => bytes.writeFloatLE(value,i*4));
  return { key: this.key, values: bytes.toString('base64') };
}

// A piece's UV map edited by hand: the mesh it was made on, and two numbers for each corner.
function uvBlock(block) {
  if (typeof block?.key !== 'string') return null;
  let values = block.values;
  if (typeof values === 'string') {
    const bytes = Buffer.from(values,'base64');
    values = Float32Array.from({ length: Math.floor(bytes.length/4) }, (_,i) => bytes.readFloatLE(i*4));
  } else if (Array.isArray(values)) values = Float32Array.from(values);
  if (!(values instanceof Float32Array) || !values.length || values.length%6 || !values.every(Number.isFinite)) return null;
  const uv = { key: block.key, values };
  Object.defineProperty(uv,'toJSON',{ value: uvJSON });
  return uv;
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
  // Before version 4 every detailed face was the fine one.
  const old = input.version < 4;
  if (old && params.face === 1) params.face = 2;
  params.face = Math.round(params.face); params.mouth = Math.round(params.mouth);
  const polygons = normalizedPolygons(input.polygons);
  // The plain face has no finer steps of its own: its next step is the fine face.
  if (params.face < 2) polygons.face = 0;
  else polygons.face = Math.min(2,polygons.face);
  const detail = Object.hasOwn(BODY_DETAILS, input.detail) ? input.detail : 'medium';
  const scale = Number.isFinite(input.scale) && input.scale > 0 ? input.scale : 1;
  const cuts = normalizedCuts(input.cuts,params.face>0);
  const textures = {};
  for (const id of parts) {
    const texture = input.textures?.[id];
    // `repeat`: how many times the picture goes around and along its part. Once is the start;
    // recipes from before had a tile size instead and get the picture once.
    if (texture?.path) textures[id] = { path: texture.path,
      repeat: Number.isFinite(texture.repeat) ? clamp(Math.round(texture.repeat),1,8) : 1 };
  }
  // Only a part with a picture has a map to edit.
  const uv = {};
  for (const id of parts) {
    const block = textures[id] && uvBlock(input.uv?.[id]);
    if (block) uv[id] = block;
  }
  // Simplify: how much the shape may change, 0 to 100, for the triangles the body loses when it is created.
  const simplify = Number.isFinite(input.simplify) ? clamp(Math.round(input.simplify),0,100) : 0;
  return { schema: 'mdlxl-body', version: 4, name: String(input.name || mold.name),
    detail, scale, params, features: {}, polygons,
    cuts, textures, uv, simplify, sculpt: sculptBlock(input.sculpt,old) };
}

/** The Polygons step a part shows. The face has one step more than it has finer meshes: its
 * first step is the plain face and its second the fine one. Without a part: the highest of all. */
export function polygonStep(recipe, part) {
  if (!part) return Math.max(...parts.map(id => polygonStep(recipe,id)));
  if (part !== 'face') return recipe.polygons[part];
  return recipe.params.face > 1 ? 1+recipe.polygons.face : 0;
}

export function setPolygonStep(recipe, part, step) {
  const polygons = { ...recipe.polygons }, params = { ...recipe.params };
  for (const id of part ? [part] : parts) {
    if (id !== 'face') polygons[id] = step;
    else if (params.face > 0) { params.face = step > 0 ? 2 : 1; polygons.face = Math.max(0,step-1); }
  }
  return { ...recipe, polygons, params };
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
  if (data?.schema !== 'mdlxl-body' || ![2,3,4].includes(data.version)) throw new Error('This file is not a body.');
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
