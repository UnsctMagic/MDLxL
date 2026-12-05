import { pickBodyPoint } from './model-maker-sculpt.js';
// Picking a body part by clicking it, the outline that shows the picked part, and the gold handles
// that are a second view of the part's sliders. Everything here reads a finished body (buildBody).
import { bustSize, bustValue } from './model-maker-body.js';
import { makeBody } from './model-maker-make.js';
import { BODY_PARAMS } from './model-maker-params.js';
import { partParams, setBodyParam, sliderValues } from './model-maker-recipe.js';

const X = [1,0,0], Y = [0,1,0], BACK = [-1,0,0];
const fields = new Map(BODY_PARAMS.map(field => [field.key, field]));
/** The ring's vertex farthest along `direction`: a point on the surface that exists at every detail. */
const far = (ring, direction, skip = () => []) => body => {
  let best = -Infinity, at = null;
  const skipped = new Set(skip(body));
  for (const v of body.rings[ring] || []) {
    if (skipped.has(v)) continue;
    const d = body.positions[3*v]*direction[0] + body.positions[3*v+1]*direction[1] + body.positions[3*v+2]*direction[2];
    if (d > best) { best = d; at = v; }
  }
  return at;
};
const vertex = pick => body => pick(body) ?? null;
// The neck's handles stand where the top of the neck is before it goes up into the head: that place
// follows the neck's sliders evenly and stays clear of the jaw.
const neckTop = direction => body => {
  if (!body.neckTop) return far('T7', direction)(body);
  let best = -Infinity, point = null;
  for (const p of body.neckTop) {
    const d = p[0]*direction[0] + p[1]*direction[1] + p[2]*direction[2];
    if (d > best) { best = d; point = p; }
  }
  return { point };
};
// Sliders whose piece grows unevenly with them: `size` gives how far the piece reaches for a value.
const CURVES = { bust: { size: bustSize, value: bustValue } };
const joint = name => body => ({ point: body.joints[name] });

// [part, slider, word, where]. `where` gives a vertex index, a point, or null when the piece is absent.
const HANDLES = [
  ['body', 'height', 'Height', body => ({ point: [body.positions[3*body.crown], 0, 1.06*body.height] })],
  ['head', 'headHeight', 'Height', vertex(body => body.crown)],
  // On the detailed head the cheekbones can stand out past the side of the skull: keep to the side point.
  ['head', 'headWidth', 'Width', body => body.rings.headSide ? body.rings.headSide[0] : far('H2', Y)(body)],
  ['head', 'headDepth', 'Depth', far('H3', BACK)],
  ['head', 'snout', 'Snout', far('H1', X)],
  ['head', 'ears', 'Ears', vertex(body => body.rings.earL?.[3])],
  ['head', 'tusks', 'Tusks', vertex(body => body.rings.tuskTipL?.[0])],
  ['head', 'horns', 'Horns', vertex(body => body.rings.hornTipL?.[0])],
  // The face has its handles only while the head has its detailed face.
  ['face', 'noseLength', 'Nose', vertex(body => body.rings.F4?.[0])],
  ['face', 'eyeDepth', 'Eye sockets', vertex(body => body.rings.F6?.[1])],
  ['face', 'cheekbones', 'Cheekbones', vertex(body => body.rings.cheekbone?.[0])],
  ['face', 'mouthWidth', 'Mouth width', vertex(body => body.rings.mouthCorner?.[0])],
  ['face', 'forehead', 'Forehead', vertex(body => body.rings.F8?.[0])],
  ['neck', 'neckLength', 'Length', neckTop(BACK)],
  ['neck', 'headForward', 'Head forward', neckTop(X)],
  ['neck', 'neckWidth', 'Thickness', neckTop(Y)],
  ['chest', 'shoulderJointWidth', 'Shoulder width', joint('shoulderL')],
  // A bust moves the chest points around it out of its way: the width stays on the side the chest itself sets.
  ['chest', 'chestWidth', 'Width', far('T3', Y, body => body.rings.bustEdgeL || [])],
  ['chest', 'chestDepth', 'Depth', vertex(body => body.rings.T3[0])],
  ['chest', 'bust', 'Bust', vertex(body => body.rings.bustTipL?.[0])],
  ['chest', 'torsoLength', 'Length', joint('shoulderMid')],
  ['waist', 'waistWidth', 'Width', far('T2', Y)],
  ['waist', 'belly', 'Belly', vertex(body => body.rings.T2[0])],
  ['waist', 'waistDepth', 'Depth', far('T2', BACK)],
  ['hips', 'hipsWidth', 'Width', far('T0', Y)],
  ['hips', 'hipsDepth', 'Depth', far('T1', BACK)],
  ['hips', 'stanceWidth', 'Stance', joint('ankleL')],
  ['hips', 'tail', 'Tail', vertex(body => body.rings.tailTip?.[0])],
  ['upper-arm', 'upperArmLength', 'Length', joint('elbowL')],
  ['upper-arm', 'shoulderThickness', 'Shoulder', far('A1L', Y)],
  ['upper-arm', 'upperArmThickness', 'Thickness', far('A2L', Y)],
  ['forearm', 'forearmLength', 'Length', joint('wristL')],
  ['forearm', 'forearmThickness', 'Thickness', far('A4L', Y)],
  ['forearm', 'elbowThickness', 'Elbow', far('A3L', BACK)],
  ['hand', 'handLength', 'Length', vertex(body => body.rings.handTipL[0])],
  ['hand', 'handWidth', 'Width', far('Hd1L', X)],
  ['hand', 'handThickness', 'Thickness', far('Hd1L', Y)],
  ['thigh', 'thighLength', 'Length', joint('hipL')],
  ['thigh', 'thighThickness', 'Thickness', far('L1L', Y)],
  ['shin', 'shinLength', 'Length', joint('kneeL')],
  ['shin', 'kneeThickness', 'Knee', far('L2L', X)],
  ['shin', 'calfThickness', 'Calf', far('L3L', BACK)],
  ['foot', 'footLength', 'Length', far('Ft2L', X)],
  ['foot', 'footWidth', 'Width', far('Ft2L', Y)],
  ['foot', 'ankleHeight', 'Ankle height', far('L4L', X)],
].map(([part, key, label, where]) => ({ part, key, label, where }));

function place(body, anchor) {
  if (anchor == null) return null;
  if (anchor.point) return anchor.point;
  return [body.positions[3*anchor], body.positions[3*anchor+1], body.positions[3*anchor+2]];
}

/** The handles of one part (`body` for the whole body): [{ key, label, position }]. */
const pieceHandles={ears:['ear',3],horns:['hornTip',0],tusks:['tuskTip',0]};
function handleAnchor(handle,body,side) {
  const piece=pieceHandles[handle.key];
  return piece ? body.rings[piece[0]+side]?.[piece[1]] : handle.where(body);
}
export function bodyHandles(body, part, side='L') {
  return HANDLES.filter(handle => handle.part === part).map(handle => {
    const {key,label}=handle;
    const position = place(body, handleAnchor(handle,body,side));
    return position && { key, label, position };
  }).filter(Boolean);
}

/** What a drag of one handle needs: the line the handle really moves along as its slider changes,
 * and how far it moves for one slider unit. Measured on the body itself, so the handle stays under
 * the pointer whatever else the slider moves. Null for a handle that does not move. */
export function startHandleDrag(recipe, body, key, height, side='L') {
  const handle = HANDLES.find(item => item.key === key), field = fields.get(key);
  const anchor = handleAnchor(handle,body,side), origin = place(body, anchor);
  if (!origin) return null;
  const slider = sliderValues({...recipe,params:partParams(recipe,side)}, field, height, body);
  // A slider whose piece does not grow evenly with it is measured by how far the piece grows.
  const curve = CURVES[key], unit = slider.max / field.max;
  const grow = curve ? value => curve.size(value / unit) * unit : value => value;
  const value = curve ? size => curve.value(size / unit) * unit : size => size;
  // Measure toward the roomier side of the range, so a slider at its limit still gives a direction.
  const sign = slider.max - slider.value >= slider.value - slider.min ? 1 : -1, step = sign * slider.step;
  const probe = makeBody(setBodyParam(recipe, key, value(grow(slider.value) + step), height, side));
  const moved = place(probe, anchor?.point ? handle.where(probe) : anchor);
  if (!moved) return null;
  const delta = [0,1,2].map(i => (moved[i] - origin[i]) / step), rate = Math.hypot(...delta);
  if (rate < 1e-4) return null;
  // Feature pieces vanish at zero; a drag stops one step above it so the handle never loses its piece.
  // Below zero the cheekbones sink back and meet the nose, where they stop coming in: the handle
  // stops at zero and the slider takes them further back.
  const min = ['ears','tusks','horns','tail','bust'].includes(key) ? slider.min + slider.step
    : key === 'cheekbones' ? Math.max(slider.min, 0) : slider.min;
  // `travel`: how far the handle goes for a slider value; `value`: the slider value for a travel.
  return { key, origin, axis: delta.map(n => n / rate), rate, start: slider.value, min, max: slider.max,
    travel: v => (grow(v) - grow(slider.value)) * rate, value: distance => value(grow(slider.value) + distance / rate) };
}

/** The slider value after the handle has been dragged `distance` model units along the drag's axis. */
export function handleDragValue(drag, distance) {
  return Math.min(drag.max, Math.max(drag.min, drag.value(distance)));
}

const OUTLINES = {
  head: ['H1','H3'], face: ['faceEdge'], neck: ['T6','T7'], chest: ['T3','T4'], waist: ['T2'], hips: ['T0','T1'],
  'upper-arm': ['A1','A2','A3'], forearm: ['A3','A4','A5'], hand: ['A5','Hd1','Hd2'],
  thigh: ['L1','L2'], shin: ['L2','L3','L4'], foot: ['L4','Ft1','Ft2'],
};

/** Closed loops around a part, on both sides of the body, as lists of points. */
export function partOutline(body, part) {
  const loops = [];
  for (const name of OUTLINES[part] || []) {
    for (const ring of body.rings[name] ? [body.rings[name]] : [body.rings[name+'L'], body.rings[name+'R']].filter(Boolean)) {
      const points = ring.map(v => [body.positions[3*v], body.positions[3*v+1], body.positions[3*v+2]]);
      loops.push([...points, points[0]]);
    }
  }
  return loops;
}

/** The part under a ray, or null: the nearest triangle the ray enters from outside. */
export function pickBodyPart(body, origin, direction) {
  return pickBodyPoint(body,origin,direction)?.part ?? null;
}
