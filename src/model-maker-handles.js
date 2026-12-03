// Picking a body part by clicking it, the outline that shows the picked part, and the gold handles
// that are a second view of the part's sliders. Everything here reads a finished body (buildBody).
import { makeBody } from './model-maker-make.js';
import { BODY_PARAMS } from './model-maker-params.js';
import { setBodyParam, sliderValues } from './model-maker-recipe.js';

const X = [1,0,0], Y = [0,1,0], BACK = [-1,0,0];
const fields = new Map(BODY_PARAMS.map(field => [field.key, field]));
/** The ring's vertex farthest along `direction`: a point on the surface that exists at every detail. */
const far = (ring, direction) => body => {
  let best = -Infinity, at = null;
  for (const v of body.rings[ring] || []) {
    const d = body.positions[3*v]*direction[0] + body.positions[3*v+1]*direction[1] + body.positions[3*v+2]*direction[2];
    if (d > best) { best = d; at = v; }
  }
  return at;
};
const vertex = pick => body => pick(body) ?? null;
const joint = name => body => ({ point: body.joints[name] });

// [part, slider, word, where]. `where` gives a vertex index, a point, or null when the piece is absent.
const HANDLES = [
  ['body', 'height', 'Height', body => ({ point: [body.positions[3*body.crown], 0, 1.06*body.height] })],
  ['head', 'headHeight', 'Height', vertex(body => body.crown)],
  // On the detailed head the cheekbones can stand out past the side of the skull: keep to the side point.
  ['head', 'headWidth', 'Width', body => body.rings.F4 ? body.rings.F4[5] : far('H2', Y)(body)],
  ['head', 'headDepth', 'Depth', far('H3', BACK)],
  ['head', 'snout', 'Snout', far('H1', X)],
  ['head', 'ears', 'Ears', vertex(body => body.rings.earL?.[3])],
  ['head', 'tusks', 'Tusks', vertex(body => body.rings.tuskTipL?.[0])],
  ['head', 'horns', 'Horns', vertex(body => body.rings.hornTipL?.[0])],
  // The face has its handles only while the head has its detailed face.
  ['face', 'noseLength', 'Nose', vertex(body => body.rings.F4?.[0])],
  ['face', 'eyeDepth', 'Eye sockets', vertex(body => body.rings.F6?.[1])],
  ['face', 'cheekbones', 'Cheekbones', vertex(body => body.rings.F5?.[4])],
  ['face', 'mouthWidth', 'Mouth width', vertex(body => body.rings.F2?.[2])],
  ['face', 'forehead', 'Forehead', vertex(body => body.rings.F8?.[0])],
  ['neck', 'neckLength', 'Length', far('T7', BACK)],
  ['neck', 'headForward', 'Head forward', far('T7', X)],
  ['neck', 'neckWidth', 'Thickness', far('T7', Y)],
  ['chest', 'shoulderJointWidth', 'Shoulder width', joint('shoulderL')],
  ['chest', 'chestWidth', 'Width', far('T3', Y)],
  ['chest', 'chestDepth', 'Depth', vertex(body => body.rings.T3[0])],
  ['chest', 'bust', 'Bust', vertex(body => body.rings.bustTipL?.[0])],
  ['chest', 'torsoLength', 'Length', joint('shoulderMid')],
  ['waist', 'waistWidth', 'Width', far('T2', Y)],
  ['waist', 'belly', 'Belly', far('T2', X)],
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
  ['foot', 'ankleHeight', 'Height', far('L4L', X)],
].map(([part, key, label, where]) => ({ part, key, label, where }));

function place(body, anchor) {
  if (anchor == null) return null;
  if (anchor.point) return anchor.point;
  return [body.positions[3*anchor], body.positions[3*anchor+1], body.positions[3*anchor+2]];
}

/** The handles of one part (`body` for the whole body): [{ key, label, position }]. */
export function bodyHandles(body, part) {
  return HANDLES.filter(handle => handle.part === part).map(({ key, label, where }) => {
    const position = place(body, where(body));
    return position && { key, label, position };
  }).filter(Boolean);
}

/** What a drag of one handle needs: the line the handle really moves along as its slider changes,
 * and how far it moves for one slider unit. Measured on the body itself, so the handle stays under
 * the pointer whatever else the slider moves. Null for a handle that does not move. */
export function startHandleDrag(recipe, body, key, height) {
  const handle = HANDLES.find(item => item.key === key), field = fields.get(key);
  const anchor = handle.where(body), origin = place(body, anchor);
  if (!origin) return null;
  const slider = sliderValues(recipe, field, height);
  // Measure toward the roomier side of the range, so a slider at its limit still gives a direction.
  const sign = slider.max - slider.value >= slider.value - slider.min ? 1 : -1, step = sign * slider.step;
  const probe = makeBody(setBodyParam(recipe, key, slider.value + step, height));
  const moved = place(probe, anchor?.point ? handle.where(probe) : anchor);
  if (!moved) return null;
  const delta = [0,1,2].map(i => (moved[i] - origin[i]) / step), rate = Math.hypot(...delta);
  if (rate < 1e-4) return null;
  // Feature pieces vanish at zero; a drag stops one step above it so the handle never loses its piece.
  const min = ['ears','tusks','horns','tail','bust'].includes(key) ? slider.min + slider.step : slider.min;
  return { key, origin, axis: delta.map(n => n / rate), rate, start: slider.value, min, max: slider.max };
}

/** The slider value after the handle has been dragged `distance` model units along the drag's axis. */
export function handleDragValue(drag, distance) {
  return Math.min(drag.max, Math.max(drag.min, drag.start + distance / drag.rate));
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
  const { positions: P, faces: F } = body;
  let nearest = Infinity, part = null;
  for (let i = 0; i < F.length; i += 3) {
    const a = 3*F[i], b = 3*F[i+1], c = 3*F[i+2];
    const e1x = P[b]-P[a], e1y = P[b+1]-P[a+1], e1z = P[b+2]-P[a+2];
    const e2x = P[c]-P[a], e2y = P[c+1]-P[a+1], e2z = P[c+2]-P[a+2];
    const px = direction[1]*e2z - direction[2]*e2y, py = direction[2]*e2x - direction[0]*e2z, pz = direction[0]*e2y - direction[1]*e2x;
    const det = e1x*px + e1y*py + e1z*pz;
    if (det < 1e-9) continue;
    const tx = origin[0]-P[a], ty = origin[1]-P[a+1], tz = origin[2]-P[a+2];
    const u = (tx*px + ty*py + tz*pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty*e1z - tz*e1y, qy = tz*e1x - tx*e1z, qz = tx*e1y - ty*e1x;
    const v = (direction[0]*qx + direction[1]*qy + direction[2]*qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x*qx + e2y*qy + e2z*qz) / det;
    if (t > 1e-6 && t < nearest) { nearest = t; part = body.facePart[i/3]; }
  }
  return part;
}
