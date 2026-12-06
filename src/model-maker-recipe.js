import { digitSetting, individualFields, HAND_POSES } from './model-maker-digits.js';
import { Buffer } from 'buffer';
import { BODY_MOLDS } from './model-maker-molds.js';
import { buildTopology, bodyFeatures, detailNames } from './model-maker-body.js';
import { refineTopology } from './model-maker-refine.js';
import { normalizePieceEdits } from './model-maker-piece-edit.js';
import { BODY_DETAILS, BODY_PARAMS, BODY_PARTS, SEAMS, UNSAVED_DEFAULTS, middlePieceKey } from './model-maker-params.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const percents = new Set(['tuskCurl','tuskTip','faceWidth','faceLength','faceDepth','mouthCorners','mouthDepth','jaw','bulk','frame','legs','crouch','hornCurl','mouthOpen','hornBend','hornTwist','hornTip','hornPlace','earHeight','earTip',
  'earThickness','waistLength','hipsLength','upperArmDepth','forearmDepth','thighDepth','shinDepth']);
const percent = key => percents.has(key);
const angles = new Set(['hunch','headTilt','earAngle','hornAngle','armAngle','bow','earSweep','tuskSpread','tailLift','earDroop']);
const hidden = { trunkSquare: [2, 3.5], rear: [0, 12], pecs: [0, 12], traps: [0, 0.6], face: [0, 2], mouth: [0, 1] };
// Zero means the piece follows the body (the bust's size follows the chest); any other value is its own.
const automatic = new Set(['bustWidth','bustHeight','bellyWidth','bellyHeight']);
const placementKeys = BODY_PARAMS.filter(field => /^(ear|tusk|horn)(Raise|Apart|Turn|Tilt)$/.test(field.key));
for (const {key} of placementKeys) {
  if (key.endsWith('Raise') || key.endsWith('Apart')) percents.add(key);
  else angles.add(key);
}
const sidePart = key => /^(ear|horn|tusk)/.test(key) ? 'head' :
  /^(claw|finger|thumb|grip|handType|handUnchunk)/.test(key) ? 'hand' : /^(toe|backToe|footType|footTaper|footLift|footSplit|footSlope)/.test(key) ? 'foot' : null;
export function partParams(recipe,side) {
  return side === 'R' ? {...recipe.params,...recipe.sides?.R} : recipe.params;
}
/**
 * Mirror on or off for a part's sliders. Nothing moves: a part made uneven with Mirror off keeps its
 * two sides when Mirror goes back on, and from then on a slider moves both by the same amount.
 */
export function setPartMirror(recipe,part,on) {
  return {...recipe,mirror:{...recipe.mirror,[part]:on}};
}
// The parts with a Mirror of their own: every part (the whole body's sliders are one for both sides).
export const MIRROR_PARTS = BODY_PARTS.slice(1).map(part => part.id);
// Which part's Mirror decides a slider: the part whose panel it is moved on, else the part it belongs to.
function sliderPart(key,part) {
  if (middlePieceKey(key) || !fields.has(key) && !sidePart(key)) return null;
  const owner=part && part!=='body' ? part : sidePart(key) || fields.get(key)?.part;
  return owner && owner!=='body' && fields.get(key)?.part!=='body' ? owner : null;
}
// A value in the slider's own units, kept within its range.
function withinRange(key,value) {
  const field=fields.get(key);
  if (!field || !Number.isFinite(value)) return value;
  const unit=percent(key) ? 100 : 1;
  return clamp(value,field.min/unit,field.max/unit);
}
/** The part's sliders back to how the body type starts them, both sides the same. Other parts and piece edits stay. */
export function resetPart(recipe,part) {
  const mold=BODY_MOLDS.find(item => item.name === recipe.name) || BODY_MOLDS[0];
  const keys=partKeys(recipe,part), params={...recipe.params}, right={...recipe.sides?.R};
  for (const key of keys) {
    if (Object.hasOwn(mold.params,key)) { if (!choices[key]) params[key]=mold.params[key]; }
    else delete params[key];
    delete right[key];
  }
  return {...recipe,params,sides:{R:right}};
}
/** Whether Reset would change the part: a slider away from the body type's start, or uneven. */
export function partChanged(recipe,part) {
  const mold=BODY_MOLDS.find(item => item.name === recipe.name) || BODY_MOLDS[0];
  return partKeys(recipe,part).some(key => Object.hasOwn(recipe.sides?.R || {},key) ||
    !choices[key] && (recipe.params[key] ?? null)!==(mold.params[key] ?? null));
}
// A part's own sliders; the hand's and foot's include each finger's and toe's own values and the
// side's hand or foot type (Reset evens it, keeping the left side's).
function partKeys(recipe,part) {
  const keys=new Set(BODY_PARAMS.filter(field => field.part===part).map(field => field.key));
  const digit=part==='hand' ? /^finger\d+[A-Z]/ : part==='foot' ? /^toe\d+[A-Z]/ : null;
  if (digit) for (const key of [...Object.keys(recipe.params),...Object.keys(recipe.sides?.R || {})]) if (digit.test(key)) keys.add(key);
  for (const key of Object.keys(choices)) if (sidePart(key)===part) keys.add(key);
  return [...keys];
}
const unscaled = new Set([...angles,'hornCount','tuskCount','hornDetail','tuskDetail','clawDetail','toeClawDetail','clawCount','toeClawCount']);
for(const key of ['tailDetail','toeCount','backToe','toeSpread','toeCurl','toeClawTurn','toeClawTilt','clawTurn','clawTilt','fingerCount','fingerSpread','fingerCurl','fingerKnuckle','fingerMiddle','fingerTip','thumbBend']) unscaled.add(key);
for(const key of ['beardWidth','moustacheDroop','tailCurl','tailSway','tailTip','bellyDrop','chestArmour','waistArmour','hipsArmour','forearmArmour','shinArmour','footArmour','footTaper','footLift','footSplit','footSlope','handUnchunk','clawSpread','toeClawSpread','thumbAcross','gripGap']) percents.add(key);
// Claws on a fist or a block foot: a whole number of them, written only when not the usual three.
const clawRows=UNSAVED_DEFAULTS;
const choices={beardStyle:['Full','Pointed','Forked'],tailEnd:['Point','Spade','Tuft','Club'],handType:['Fist','Fingers'],footType:['Block','Toes','Talon']};
const partner = { neckWidth: 'neckDepth', hipsWidth: 'hipJointWidth' };
const fields = new Map(BODY_PARAMS.map(field => [field.key, field]));

for(const kind of ['finger','toe']) for(let index=1;index<=5;index++) for(const field of individualFields(kind,index)) {
  fields.set(field.key,field);
  if(/(Curl|Spread|Turn|Knuckle|Middle|Tip)$/.test(field.key)) unscaled.add(field.key);
}
/** Sets the hand's sliders to a starting pose (Open, Grip, Fist or Claw). Sliders stay free after it. */
export function setHandPose(recipe,name,side='L') {
  const pose=HAND_POSES[name];
  if(!pose) return recipe;
  return Object.entries(pose).reduce((next,[key,value])=>setParamValue(next,key,value,side),recipe);
}
/** Whether the hand's sliders are at a starting pose. */
export function handPoseIs(recipe,name,side='L') {
  const pose=HAND_POSES[name], params=partParams(recipe,side);
  return !!pose && Object.entries(pose).every(([key,value])=>Math.abs((params[key] ?? 0)-value)<1e-6);
}
export function setBodyChoice(recipe,key,value,side='L') {
  if(!choices[key]?.includes(value)) return recipe;
  const next=setParamValue(recipe,key,value,side);
  // A bird's foot has three toes in front of its back toe.
  return key==='footType' && value!==partParams(recipe,side).footType ? setParamValue(next,'toeCount',value==='Talon'?3:5,side) : next;
}
const parts = BODY_PARTS.slice(1).map(part => part.id);
const featureOrder = ['ears','tusks','horns','tail','face','bust','fine','mouth','earMid','claws','toeClaws','spikes','mane','armFur','legFur','roundTusks'];
featureOrder.push('beard','moustache','tailDetail2','tailDetail3','tailDetail4','tailSpade','tailClub','tailTuft','bellyDome','fist',...detailNames);
for(const side of ['L','R']) for(let n=2;n<=5;n++) featureOrder.push('fingers'+n+side);
for(const side of ['L','R']) {
  featureOrder.push('split'+side,'backToe'+side,'talon'+side,'handWeb'+side);
  for(let n=2;n<=5;n++) featureOrder.push('toes'+n+side);
  for(let n=1;n<=3;n++) featureOrder.push('handMesh'+n+side,'footMesh'+n+side);
}
featureOrder.push('horn2','horn3','tusk2','tusk3','neckTuck','tuskRow','hornRow');
// A hand with jointed fingers on an arched knuckle line (before it, fingers stood in one row).
featureOrder.push('handArch');
// A foot with a heel, arch and ball and jointed toes (before it, toes stood out of the bottom edge).
featureOrder.push('footArch');
featureOrder.push(...['ears','earMid','tusks','horns','claws','toeClaws','horn2','horn3','tusk2','tusk3'].flatMap(key=>[key+'LOnly',key+'ROnly']));
for(const side of ['L','R']) for(const n of [1,2,4,5]) featureOrder.push('clawCount'+n+side,'toeClawCount'+n+side);
// A thumb seated low on the palm and digits that taper (before it, the thumb stood out at the side).
featureOrder.push('thumbTaper');
// The trunk's rings kept in order up the body (before it, an armhole could hang under the chest).
featureOrder.push('ringOrder');
const normalizedPolygons = input => Object.fromEntries(parts.map(id =>
  [id, Number.isFinite(input?.[id]) ? clamp(Math.round(input[id]),0,3) : 0]));

export function sculptMesh(recipe) {
  const flags=bodyFeatures(recipe.params, recipe.sides?.R,recipe.polygons);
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
      params[key] = automatic.has(key) && value === 0 ? 0 : clamp(value, field.min / unit, field.max / unit);
    } else if (hidden[key]) params[key] = clamp(value, ...hidden[key]);
    else if (value > 0) params[key] = value;
  }
  for(const [key,allowed] of Object.entries(choices))
    if(allowed.includes(input.params?.[key])) params[key]=input.params[key];
  for(const [key,value] of Object.entries(input.params || {})) {
    if(!/^(?:finger|toe)\d+(Length|Thickness|Spread|Curl|Turn|Knuckle|Middle|Tip)$/.test(key) || !fields.has(key) || !Number.isFinite(value)) continue;
    const field=fields.get(key);
    params[key]=clamp(value,field.min,field.max);
  }
  if(params.footType==='Talon') params.toeCount=clamp(Math.round(input.params?.toeCount ?? 2),2,4);
  for(const [key,usual] of Object.entries(clawRows)) {
    const value=input.params?.[key], field=fields.get(key);
    const count=Number.isFinite(value) ? clamp(Math.round(value),field.min,field.max) : usual;
    if(count!==usual) params[key]=count;
  }
  // Before version 4 every detailed face was the fine one.
  const old = input.version < 4;
  if (old && params.face === 1) params.face = 2;
  params.face = Math.round(params.face); params.mouth = Math.round(params.mouth);
  // A model's mouth is always made shut, as every native one is; its jaw bone opens it. Opening
  // it on the stage is a look only, so an older recipe's saved opening is dropped.
  params.mouthOpen = 0;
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
  // Simplify: how much the shape may change, 0 to 100, for the triangles the body loses when it is created.
  const simplify = Number.isFinite(input.simplify) ? clamp(Math.round(input.simplify),0,100) : 0;
  const pieces=normalizePieceEdits(input.pieces);
  // Every part has its own Mirror; a saved body from before had one for the head, hands and feet.
  const mirror=Object.fromEntries(MIRROR_PARTS.filter(part=>['head','hand','foot'].includes(part) || input.mirror?.[part]===false).map(part=>[part,input.mirror?.[part]!==false]));
  // The right side's own values. They stay when Mirror goes back on: the part keeps both its sides.
  const right={};
  for (const [key,value] of Object.entries(input.sides?.R || {})) {
    const field=fields.get(key);
    if(value===null && /^(?:finger|toe)\d/.test(key) && fields.has(key)) {right[key]=null;continue;}
    if(sidePart(key) && choices[key]?.includes(value)) {right[key]=value;continue;}
    if (!field || !sliderPart(key) || !Number.isFinite(value)) continue;
    const divisor=percent(key) ? 100 : 1;
    right[key]=key==='toeCount' && (input.sides.R.footType ?? params.footType)==='Talon' ? clamp(Math.round(value),2,4) : clamp(value,field.min/divisor,field.max/divisor);
    if(Object.hasOwn(clawRows,key)) right[key]=Math.round(right[key]);
    // A right side the same as the left is no side of its own.
    if(!sidePart(key) && right[key]===params[key]) delete right[key];
  }
  return { schema: 'mdlxl-body', version: 5, joined:input.joined===true, mirror,sides:{R:right}, name: String(input.name || mold.name),
    detail, scale, params, features: {}, polygons,
    cuts, textures, simplify, sculpt: sculptBlock(input.sculpt,old),
    // A horn, tusk or ear copy's own move, turn and size; absent when no copy has one.
    ...(Object.keys(pieces).length && { pieces }) };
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

/** `body` is the body the recipe makes: a size that follows the body (zero) shows the size it has there. */
export function sliderValues(recipe, field, height, body) {
  const { key, min, max, step } = field;
  if (key === 'height') return { min, max, step, value: height };
  if (automatic.has(key) && !recipe.params[key])
    return { min: min * recipe.scale, max: max * recipe.scale, step: step * recipe.scale, value: (body?.bustMeasure?.[key] ?? body?.bellyMeasure?.[key] ?? min) * recipe.scale };
  if (percent(key)) return { min, max, step, value: recipe.params[key] * 100 };
  const unit = unscaled.has(key) ? 1 : recipe.scale;
  return { min: min * unit, max: max * unit, step: step * unit, value: (digitSetting(recipe.params,key) ?? clawRows[key]) * unit };
}

export function setBodyParam(recipe, key, displayValue, height, side='L', part) {
  const field=fields.get(key), ownParams=partParams(recipe,side);
  const { min, max } = sliderValues(recipe,key==='toeCount' && ownParams.footType==='Talon'?{...field,min:2,max:4}:field,height);
  const value = clamp(displayValue, min, max);
  if (key === 'height') return { ...recipe, scale: recipe.scale * value / height };
  const unit = percent(key) ? 100 : unscaled.has(key) ? 1 : recipe.scale;
  return setParamValue(recipe,key,value/unit,side,part);
}
function setParamValue(recipe,key,own,side,part) {
  const owner=sliderPart(key,part), right={...recipe.sides?.R}, params={...recipe.params};
  const twin=partner[key], value=(values,k) => Object.hasOwn(values,k) ? values[k] : params[k];
  if (owner && recipe.mirror?.[owner]===false) {
    // Mirror off: only the side shown changes.
    if (side==='R') {
      if (twin && Number.isFinite(value(right,key))) right[twin]=value(right,twin)*own/value(right,key);
      right[key]=own;
      return {...recipe,sides:{R:right}};
    }
    if(!Object.hasOwn(right,key)) right[key]=recipe.params[key] ?? clawRows[key] ?? null;
    if (twin) { if(!Object.hasOwn(right,twin)) right[twin]=params[twin]; params[twin]*=own/recipe.params[key]; }
    params[key]=own;
    return {...recipe,params,sides:{R:right}};
  }
  // Mirror on: both sides move by the same amount, each from where it is.
  const from=side==='R' ? value(right,key) : params[key], change=own-from;
  const even=!owner || !Object.hasOwn(right,key) || !Number.isFinite(change) || !Number.isFinite(right[key]);
  if (side==='R' && Number.isFinite(change)) params[key]=withinRange(key,params[key]+change); else params[key]=own;
  if (twin) params[twin]*=params[key]/recipe.params[key];
  if (owner && Object.hasOwn(right,key)) {
    if (even) delete right[key];
    else {
      const before=right[key];
      right[key]=withinRange(key,(side==='R' ? own : before+change));
      if (twin && Object.hasOwn(right,twin)) right[twin]*=right[key]/before;
    }
  }
  return owner && Object.hasOwn(recipe.sides?.R || {},key) ? { ...recipe, params, sides:{R:right} } : { ...recipe, params };
}

// Pull together: while it is on, a size change on one place of the body carries into the places
// joined to it, less with each step away, so a limb or the trunk sizes as one. It is worked into
// the sliders of those places when the move is made, so the result is plain slider values: it
// stays when Pull together goes off, and moves made while it is off pull nothing.
// Each place: its size sliders with the way each one sizes ('width', 'depth', 'both' or 'length',
// and 'share' for a limb part's front-to-back percent).
const PULL_PLACES = {
  head: [['headWidth','width'],['headDepth','depth']],
  neck: [['neckWidth','width'],['neckDepth','depth']],
  chest: [['chestWidth','width'],['chestDepth','depth']],
  waist: [['waistWidth','width'],['waistDepth','depth']],
  // The hip joints stay in the hip sockets, as Width keeps them there.
  hips: [['hipsWidth','width'],['hipJointWidth','width'],['hipsDepth','depth']],
  shoulder: [['shoulderThickness','both']],
  upperArm: [['upperArmThickness','both'],['upperArmLength','length'],['upperArmDepth','share']],
  elbow: [['elbowThickness','both']],
  forearm: [['forearmThickness','both'],['forearmLength','length'],['forearmDepth','share']],
  wrist: [['wristThickness','both']],
  hand: [['handWidth','width'],['handThickness','depth'],['handLength','length']],
  thigh: [['thighThickness','both'],['thighLength','length'],['thighDepth','share']],
  knee: [['kneeThickness','both']],
  calf: [['calfThickness','both'],['shinLength','length'],['shinDepth','share']],
  ankle: [['ankleThickness','both']],
  foot: [['footWidth','width'],['footLength','length']],
};
// The places joined along the body, ring by ring. Crossing from a limb into the trunk is a longer
// step: an arm or a leg takes its socket along fully and the trunk beyond it less.
const PULL_JOINS = [['head','neck',1],['neck','chest',1],['chest','waist',1],['waist','hips',1],
  ['chest','shoulder',2],['shoulder','upperArm',1],['upperArm','elbow',1],['elbow','forearm',1],['forearm','wrist',1],['wrist','hand',1],
  ['hips','thigh',2],['thigh','knee',1],['knee','calf',1],['calf','ankle',1],['ankle','foot',1]];
// A place `cost` steps away takes the change to the power PULL_SHARE**cost; past PULL_REACH it stays.
const PULL_SHARE = .7, PULL_REACH = 4;
// Neck Thickness sizes the neck both ways (its Depth follows it).
const PULL_OWN = { neckWidth: 'both' };
const pullFollows = (moved, way) => moved === way || (moved === 'both' && (way === 'width' || way === 'depth'))
  || (way === 'both' && (moved === 'width' || moved === 'depth'));
function pullReach(start) {
  const cost = new Map([[start,0]]), queue = [start];
  while (queue.length) {
    const place = queue.shift();
    for (const [a,b,step] of PULL_JOINS) {
      const next = a === place ? b : b === place ? a : null, total = cost.get(place)+step;
      if (next && total <= PULL_REACH && !(cost.get(next) <= total)) { cost.set(next,total); queue.push(next); }
    }
  }
  cost.delete(start);
  return cost;
}

/** `after` is `before` with the slider `key` moved. Pulled together, the places joined to that
 * slider's place size with it, by the same factor taken to a smaller power the further they are. */
export function pullTogether(before, after, key, side = 'L') {
  // The side the slider shows: with Mirror off the right side keeps its own values.
  const read = (recipe, k) => side === 'R' && Object.hasOwn(recipe.sides?.R || {}, k) ? recipe.sides.R[k] : recipe.params[k];
  const place = Object.keys(PULL_PLACES).find(id => PULL_PLACES[id].some(([own]) => own === key));
  const old = read(before, key), now = read(after, key);
  if (!place || !(old > 0) || !(now > 0) || old === now) return after;
  const moved = PULL_OWN[key] || PULL_PLACES[place].find(([own]) => own === key)[1], ratio = now/old;
  let next = after;
  for (const [other,cost] of pullReach(place)) for (const [own,way] of PULL_PLACES[other]) {
    const from = read(before, own);
    if (!pullFollows(moved,way) || !(from > 0)) continue;
    const field = fields.get(own), unit = percent(own) ? 100 : 1, value = from*ratio**(PULL_SHARE**cost);
    const own2 = field ? clamp(value, field.min/unit, field.max/unit) : value, owner = sliderPart(own);
    // A neighbour with Mirror off, or with uneven sides, follows on the moved side the slider way.
    if (owner && (next.mirror?.[owner] === false || Object.hasOwn(next.sides?.R || {}, own))) next = setParamValue(next, own, own2, side);
    else next = { ...next, params: { ...next.params, [own]: own2 } };
  }
  return next;
}

export function recipeToJSON(recipe) {
  return JSON.stringify(normalizeRecipe(recipe));
}

export function recipeFromJSON(text) {
  const data = JSON.parse(text);
  if (data?.schema !== 'mdlxl-body' || ![2,3,4,5].includes(data.version)) throw new Error('This file is not a body.');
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
