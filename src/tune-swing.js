// Swing for XFER Tune (owner, 8 Dec 2026): bones marked Ball or Chain react to the animation with
// weight, gravity and bumps instead of being keyed by hand. "I select the ball bone and set it as a
// ball with weight. I select each chain link and set it as a chain - they are connected to the ball so
// they react to it ... I can set how much overlap the ball can have with things (e.g with other balls)
// ... they touch and clank". The rest of the body plays as animated; the marked bones follow it and
// swing. A cape or skirt is marked as a chain the same way. One Swing slider scales the whole result.
//
// Weight, worked out step by step (owner, 9 Dec 2026, of a physics script's flail: "I want to improve the
// system you made to be of this quality"; it replaced an earlier controlled follow). Balls and links are
// weights on links that do not stretch, carried by the body, with gravity, air and friction. A marked bone
// that several marked chains hang from (a flail's head) turns toward their pull within a cone and lags
// behind a fast turn of the hand. Balls of one head keep to their own lanes, meet with a small rebound
// (Bounce) and never sink in past their sizes less Overlap. Balls and links stay above the floor and out of
// the body. Slack below 100 % pulls a link back toward the pose the swing follows. See simulate.
// The ends are turned back into the bones' rotations, keeping each bone's own twist. Only rotations of
// the marked bones are written. A looping animation runs until a round repeats the one before; what
// little differs is faded over the last part of the loop, so it closes without a jump. Keep my pose
// (on unless swing.keepPose is false; owner, 8 Dec: "It has to find a way to animate what it did before
// FROM the start and to the end"): a play-once animation starts at rest on the bones' own first pose and
// is calmed and guided onto their own last pose over its second half. A play-once
// animation that ends in the pose it starts with (an attack played again and again) closes the same way
// (owner, 8 Dec: "it creates a non-seamless loop for the chain even though the start and end pose are
// the same").
// Stiff chain (on unless swing.stiff is false; owner, 8 Dec: "Stiff chain = geoset pose"): the swing
// follows the marked bones without their own rotation keys, carried by the body, so a chain the owner
// keyed hanging still swings out like a pole. With Keep my pose the chain starts hanging on its own
// pose, turns stiff as the hand moves and hangs again at the end (see referenceSticks).
import { Quaternion, Vector3 } from 'three';
import { allNodes, isGlobalTrack, nodePivot } from './animation.js';
import { transferPoseTools, transferRotation } from './anim-transfer.js';
import { geosetAlphaTrack, geosetMaterialLayers, geosetVisibleIn } from './geoset-extras.js';

/** Save bakes Swing into the marked bones' keys, and the window keeps the marks afterwards. The base
 * holds those bones' Rotation and Translation from before the animation's first Save (bones already
 * in `base` keep their entry). `swingBaseModel` shows the model with them, so a later build swings the
 * animation as it was made instead of swinging the saved swing again. */
export function swingBase(model, swing, base) {
  const next = new Map(base || []);
  for (const id of Object.keys(swing?.bones || {}).map(Number)) {
    const bone = (model.Bones || []).find(b => b.ObjectId === id);
    if (!bone || next.has(id)) continue;
    const entry = {};
    for (const property of ['Rotation', 'Translation']) if (Object.hasOwn(bone, property)) entry[property] = structuredClone(bone[property]);
    next.set(id, entry);
  }
  return next;
}

export function swingBaseModel(model, base) {
  if (!base?.size) return model;
  return { ...model, Bones: model.Bones.map(bone => base.has(bone.ObjectId) ? { ...bone, ...base.get(bone.ObjectId) } : bone) };
}

/** The keys of `ids` inside the animation, as text: tells whether the model still holds a Save. */
export function swingKeysPrint(model, sequence, ids) {
  const [start, end] = model.Sequences?.[sequence]?.Interval || [0, -1], wanted = new Set(ids);
  return JSON.stringify((model.Bones || []).filter(bone => wanted.has(bone.ObjectId)).map(bone => ['Rotation', 'Translation']
    .map(property => (bone[property]?.Keys || []).filter(key => key.Frame >= start && key.Frame <= end).map(key => [key.Frame, ...key.Vector]))));
}

// Defaults (owner, 9 Dec 2026): the weights of the physics script's flail the owner liked (a 12 kg ball on
// 0.9 kg links: 13 links' weight), meeting at their full size with a small rebound (the script's 12 %, on the
// slider's 5 % steps), as worked out (Swing 100 %).
export const SWING_DEFAULTS = Object.freeze({
  amount: 1,
  ball: Object.freeze({ weight: 13, size: 0.95, overlap: 0, bounce: 0.1 }),
  chain: Object.freeze({ slack: 1 }),
  holder: Object.freeze({ slack: 1 }),
});

// The weight (owner, 9 Dec 2026: "improve the system you made to be of this quality"). Model units and
// seconds: gravity about 10 m/s² at 90 units to the metre (a 168 unit warrior is about 1.85 m). Air
// (speed² and speed) and friction slow balls and links; links pass transverse speed to their neighbours
// via length-weighted hinge friction (preserving straight rigid rotation while damping chain whip).
const GRAVITY = 950;
const DRAG_BALL = 0.00040, DRAG_CHAIN_LOADED = 0.00034, DRAG_CLOTH = 0.0012;
const FRICTION_BALL = 0.34, FRICTION_CHAIN_LOADED = 0.30, FRICTION_CLOTH = 1.25;
const WHIP_DRAG = 1.4, WHIP_FROUDE = 10.0; // scale-invariant aerodynamic wake drag on balls above high Froude speed
const LINK_FRICTION = 140, LINK_FRICTION_CLOTH = 85; // per second: transverse hinge friction between adjacent chain links
// Balls of one head keep to their lanes (perpendicular to the actual swing axis); a swivel turns at most
// SWIVEL degrees from its animated pose, easing over SWIVEL_EASE seconds; a link bends at most BEND_LINK
// from the one above, a ball's link BEND_BALL (with non-elastic centrifugal straightening and exact-length
// arc equalization on heavy-ball chains so steel chains pull straight under swing tension while flexing
// naturally when slack and leaving weightless capes/skirts free). Slack below 100 % pulls a link toward
// the followed pose with a critically damped spring (HOLD, per s²).
const LANE = 26, LANE_AXIAL = 12, LANE_CALM = 3.0, SWIVEL = 74, SWIVEL_EASE = 0.042;
const BEND_LINK = 48, BEND_BALL = 36, HOLD = (2 * Math.PI / 0.14) ** 2;
const BODY_BALL_SCALE = 0.72, BALL_CUSHION = 0.10, BODY_CUSHION = 0.18;
// Substepped XPBD: SUBSTEP ms steps, ITERATIONS alternating distance sweeps + LRA tether. Settle
// SETTLE ms (with SETTLE_CALM friction) before an animation that does not start on its own pose.
// Keep my pose: calmer from CALM_FROM, guided onto the moving last pose from GUIDE_FROM with critical
// damping. Loops: warm rounds, then guided smoothly onto the previous round's natural trajectory so the
// end runs on into the start without fighting the motion.
const SUBSTEP = 1, ITERATIONS = 16, SETTLE = 1200, SETTLE_CALM = 3.5;
// A flail (swingParts) keeps the same swing at any size: gravity and every limit in units grow with its chain, against the
// 55.6 unit chain the numbers above were set on, so a chain twice as long takes the same time to swing. Its ball settles
// like a heavy pendulum, losing the share FLAIL_DAMPING of critical damping.
const FLAIL_REACH = 55.6, FLAIL_DAMPING = 0.15;
// The hand's own turn drives a flail from DRIVE_FROM radians per second, in full at DRIVE_FULL.
const DRIVE = 0.45, DRIVE_FROM = 2.5, DRIVE_FULL = 9;
// The way round the body (findRoute): how strongly (per second squared) and how calmly the ball is drawn onto it, ms around
// a blocked moment in which it may leave the free swing, what turning costs, and how deep, as a share of the ball's radius,
// the ball may brush the body before a way round is looked for.
const ROUTE_PULL = 3000, ROUTE_CALM = 0.8, ROUTE_EASE = 140, ROUTE_TURN = 3, ROUTE_GRAZE = 0.35;
// In the last part of the clip (from ROUTE_LAND) a turn over ROUTE_SNAP in a 30th of a second counts as whipping round to
// the end, anywhere one over ROUTE_JUMP as jumping; the route brakes over ROUTE_BRAKE ms and comes to rest over ROUTE_REST ms.
const ROUTE_SNAP = 30 * Math.PI / 180, ROUTE_JUMP = 130 * Math.PI / 180, ROUTE_LAND = 0.65, ROUTE_BRAKE = 110, ROUTE_REST = 150;
// Dips between keys (clearDips): how often they are looked for, and how far one key may turn (radians).
const DIP_ROUNDS = 4, DIP_MOST = 0.35;
const SKIN_FULL = 0.8; // share of a bone's skin inside its capsule (meshBody)
const ANCHOR_SMOOTH_MS = 26; // zero-phase time-domain smoothing of driving anchor (body bones stay untouched)
const CALM = 6.0, CALM_FROM = 0.46, GUIDE_FROM = 0.48, GUIDE_PULL = 780, GUIDE_CALM = 56;
const LOOP_WARM = 8, LOOP_GUIDE_FROM = 0.5, LOOP_GUIDE_PULL = 240, LOOP_GUIDE_CALM = 34;
const PIN_IN = 0.03, PIN_OUT = 0.06;
const radians = Math.PI / 180;
// Straight down, a hair off so a chain let down exactly over its own middle still has a side to fall to.
const HANG = new Vector3(0.02, 0.01, -1).normalize();

/** The swing marks of a tune that still name a bone: { [id]: mark }. */
export function swingMarks(swing) {
  const bones = swing?.bones || {};
  return Object.fromEntries(Object.entries(bones).filter(([, mark]) => mark?.kind === 'ball' || mark?.kind === 'chain'));
}

export const hasSwing = swing => Object.keys(swingMarks(swing)).length > 0;

/** A mark with its kind's defaults filled in; a link a ball hangs from directly (`holder`) starts looser. */
export function swingMark(mark, holder = false) {
  return { ...SWING_DEFAULTS[mark.kind], ...(holder && mark.kind === 'chain' ? SWING_DEFAULTS.holder : {}), ...mark };
}

/** The marked bones a marked ball hangs from directly: the nearest marked bone above each ball. */
export function swingHolders(model, swing) {
  const marks = swingMarks(swing), byId = new Map(allNodes(model).map(node => [node.ObjectId, node])), result = new Set();
  for (const [id, mark] of Object.entries(marks)) {
    if (mark.kind !== 'ball') continue;
    for (let p = byId.get(Number(id))?.Parent, seen = new Set(); p != null && p >= 0 && !seen.has(p); p = byId.get(p)?.Parent) {
      seen.add(p);
      if (marks[p]) { result.add(p); break; }
    }
  }
  return result;
}

/** Bones that may swing: animated by their own rotation (not a global sequence), not the root, and not a
 * joint of the body (hips, chest, head, an arm, a leg) or a plate. A tail is allowed: a back skirt or a
 * cape often reads as one. */
export function canSwing(model, id, rig) {
  const node = allNodes(model).find(item => item.ObjectId === id);
  if (!node || node.Parent == null || node.Parent < 0 || isGlobalTrack(node.Rotation, model)) return false;
  if (!(model.Bones || []).some(bone => bone.ObjectId === id)) return false;
  const tail = part => part.kind === 'tail' || part.limbKind === 'tail' || /^tail/.test(part.key || '');
  return !Object.values(rig?.parts || {}).some(part => !tail(part) && part.joints.includes(id));
}

/** The deepest bone of a list (the one the mouse is most likely on): the one with most ancestors. */
export function deepestBone(model, ids) {
  const byId = new Map(allNodes(model).map(node => [node.ObjectId, node]));
  const depth = id => { let n = 0; for (let p = byId.get(id)?.Parent, seen = new Set(); p != null && p >= 0 && !seen.has(p); p = byId.get(p)?.Parent) { seen.add(p); n++; } return n; };
  return [...ids].sort((a, b) => depth(b) - depth(a))[0] ?? null;
}

/**
 * The dots Tune shows while Swing is chosen (owner, 8 Dec 2026: "I find it impossible to click the bones"):
 * one per bone that may swing, at the middle of its own skin (a chain link's middle, a ball's centre), else
 * at its pivot. [{ id, point }] with the point in bind space, as plate dots.
 */
export function swingDots(model, rig) {
  const skin = skinOf(model);
  return allNodes(model).filter(node => canSwing(model, node.ObjectId, rig)).map(node => {
    const points = skin.get(node.ObjectId) || [];
    const point = points.length ? points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length) : new Vector3().fromArray(nodePivot(model, node, node.ObjectId));
    return { id: node.ObjectId, point: point.toArray() };
  });
}

/** The links a ball hangs from: its parents that may swing, up to the first that carries more than one bone
 * (where chains split, such as a flail's head) or may not swing. Nearest first. */
export function chainAbove(model, id, rig) {
  const nodes = allNodes(model), byId = new Map(nodes.map(node => [node.ObjectId, node]));
  const children = parent => nodes.filter(node => node.Parent === parent && (model.Bones || []).some(bone => bone.ObjectId === node.ObjectId)).length;
  const links = [], seen = new Set([id]);
  for (let p = byId.get(id)?.Parent; p != null && p >= 0 && !seen.has(p); p = byId.get(p)?.Parent) {
    seen.add(p);
    if (!canSwing(model, p, rig) || children(p) > 1) break;
    links.push(p);
  }
  return links;
}

function skinOf(model) {
  const sums = new Map();
  for (const geoset of model.Geosets || []) {
    const groups = geoset.Groups || [], vertices = geoset.Vertices || [];
    (geoset.VertexGroup || []).forEach((group, v) => {
      for (const id of groups[group] || []) {
        const entry = sums.get(id) || sums.set(id, []).get(id);
        entry.push(new Vector3(vertices[v * 3], vertices[v * 3 + 1], vertices[v * 3 + 2]));
      }
    });
  }
  return sums;
}

/** The marked bones in order (parents first), each with its stick in bind space and its settings. */
function prepare(model, marks) {
  const nodes = allNodes(model), byId = new Map(nodes.map(node => [node.ObjectId, node]));
  const parentOf = id => { const p = byId.get(id)?.Parent; return p == null || p < 0 ? null : p; };
  const ids = Object.keys(marks).map(Number).filter(id => byId.has(id) && !isGlobalTrack(byId.get(id).Rotation, model));
  const marked = new Set(ids);
  const holder = id => { for (let p = parentOf(id), seen = new Set(); p != null && !seen.has(p); p = parentOf(p)) { seen.add(p); if (marked.has(p)) return p; } return null; };
  const depth = id => { let n = 0; for (let p = parentOf(id), seen = new Set(); p != null && !seen.has(p); p = parentOf(p)) { seen.add(p); n++; } return n; };
  const skin = skinOf(model), pivot = id => new Vector3().fromArray(nodePivot(model, byId.get(id), id));
  const order = ids.sort((a, b) => depth(a) - depth(b));
  const holders = new Set(ids.filter(id => marks[id].kind === 'ball').map(holder).filter(id => id != null));
  const bones = order.map(id => ({ id, mark: swingMark(marks[id], holders.has(id)), holder: holder(id), node: parentOf(id), pivot: pivot(id) }));
  const index = new Map(bones.map((bone, i) => [bone.id, i]));
  for (const bone of bones) {
    bone.parent = bone.holder == null ? -1 : index.get(bone.holder);
    bone.children = bones.filter(other => other.holder === bone.id).map(other => index.get(other.id));
  }
  for (const bone of bones) {
    const points = skin.get(bone.id) || [], kids = nodes.filter(node => parentOf(node.ObjectId) === bone.id);
    const centre = points.length ? points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length) : null;
    let tip;
    if (bone.children.length === 1) tip = bones[bone.children[0]].pivot.clone();
    else if (centre && centre.distanceTo(bone.pivot) > 1e-3) tip = centre;
    else if (kids.length) tip = kids.reduce((sum, node) => sum.add(pivot(node.ObjectId)), new Vector3()).divideScalar(kids.length);
    if (!tip || tip.distanceTo(bone.pivot) < 1e-3) {
      const up = parentOf(bone.id) == null ? new Vector3(0, 0, 1) : bone.pivot.clone().sub(pivot(parentOf(bone.id)));
      tip = bone.pivot.clone().add(up.lengthSq() > 1e-6 ? up.normalize().multiplyScalar(10) : new Vector3(0, 0, -10));
    }
    bone.tip = tip;
    bone.length = bone.pivot.distanceTo(tip);
    bone.joined = bone.children.length === 1; // its one marked child hangs from its end
    const centreOrTip = centre || tip;
    bone.radius = points.length ? points.reduce((sum, p) => sum + p.distanceTo(centreOrTip), 0) / points.length : bone.length * 0.3;
    bone.linkRadius = Math.max(0.5, Math.min(bone.radius * 0.55, bone.length * 0.25));
  }
  // Weight that hangs from each stick (its own plus everything below); Slack of a ball is its chain's.
  for (let i = bones.length - 1; i >= 0; i--) {
    const bone = bones[i];
    bone.weight = bone.mark.kind === 'ball' ? Math.max(1, Number(bone.mark.weight) || 1) : 1;
    bone.below = bone.weight + bone.children.reduce((sum, child) => sum + bones[child].below, 0);
    bone.hasBallBelow = bone.mark.kind === 'ball' || bone.children.some(child => bones[child].hasBallBelow);
  }
  for (let i = 0; i < bones.length; i++) {
    const bone = bones[i];
    const chain = bone.mark.kind === 'chain' ? bone : bone.parent >= 0 ? bones[bone.parent] : null;
    bone.slack = chain?.mark.kind === 'chain' ? Math.max(0, Math.min(1, Number(chain.mark.slack))) : 1;
    let top = i, depth = 0;
    while (bones[top].parent >= 0) { top = bones[top].parent; depth++; }
    bone.top = top;
    bone.depth = depth;
  }
  return bones;
}

/** Where each marked bone's pivot and end are in a pose, its length, at every sample. */
function animatedSticks(model, bones, samples, frames) {
  return samples.map((sample, k) => {
    const { world } = transferPoseTools(model, sample, frames[k]);
    return bones.map(bone => {
      const matrix = world(bone.id), pivot = bone.pivot.clone().applyMatrix4(matrix), tip = bone.tip.clone().applyMatrix4(matrix);
      return { pivot, tip, length: pivot.distanceTo(tip), rot: transferRotation(matrix) };
    });
  });
}

/** A direction turned from `a` toward `b` by the share `t` (0 = a, 1 = b; t > 1 scales the angle cleanly). */
function turnToward(a, b, t) {
  if (t <= 0) return a.clone();
  if (t === 1) return b.clone();
  const angle = a.angleTo(b);
  if (angle < 1e-6) return b.clone();
  const axis = new Vector3().crossVectors(a, b);
  if (axis.lengthSq() < 1e-12) return t < 0.5 ? a.clone() : b.clone();
  return a.clone().applyAxisAngle(axis.normalize(), Math.min(Math.PI * 0.96, angle * t)).normalize();
}

/** Shortest rotation from unit vector `a` to `b`, guarding antiparallel flips with a stable fallback axis. */
function unitTurn(a, b, fallback = null) {
  const dot = a.dot(b);
  if (dot > 1 - 1e-9) return new Quaternion();
  if (dot < -1 + 1e-6) {
    const axis = fallback && fallback.lengthSq() > 1e-6 ? fallback.clone().addScaledVector(a, -fallback.dot(a)) : new Vector3();
    if (axis.lengthSq() < 1e-6) axis.crossVectors(a, Math.abs(a.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0));
    return new Quaternion().setFromAxisAngle(axis.normalize(), Math.PI);
  }
  return new Quaternion().setFromUnitVectors(a, b);
}

/**
 * Zero-phase time-domain Gaussian filter for a 3D point track (handles non-uniform sample times cleanly).
 * Smooths raw 1-frame keyframe acceleration jolts in the simulation's driving anchor without touching any
 * body bone. Pins non-looping endpoints exactly; wraps periodically on loops.
 */
function smoothPoints(pts, times, period, sigmaMs) {
  const count = pts.length;
  if (count < 3 || sigmaMs <= 0) return pts.map(p => p.clone());
  const span = times[count - 1] - times[0];
  if (span <= 1) return pts.map(p => p.clone());
  const n = period || count;
  // Trapezoidal integration weights per sample so uneven intervals (e.g. a 1 ms wrap stub) never bias the average.
  const wt = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const dp = period ? ((times[k] - times[(k - 1 + n) % n] + span) % span || span) : (k > 0 ? times[k] - times[k - 1] : times[1] - times[0]);
    const dn = period ? ((times[(k + 1) % n] - times[k] + span) % span || span) : (k < n - 1 ? times[k + 1] - times[k] : times[n - 1] - times[n - 2]);
    wt[k] = 0.5 * (dp + dn);
  }
  const out = new Array(count);
  for (let k = 0; k < n; k++) {
    const tk = times[k];
    // On non-looping clips, taper sigma smoothly to 0 at both ends so start and end anchor positions are exact.
    const edge = period ? 1 : Math.min(1, (tk - times[0]) / (sigmaMs * 1.5), (times[count - 1] - tk) / (sigmaMs * 1.5));
    const sig = sigmaMs * edge;
    if (sig < 2) { out[k] = pts[k].clone(); continue; }
    const inv2s2 = 0.5 / (sig * sig), cutoff = sig * 3.2;
    const sum = new Vector3();
    let wSum = 0;
    for (let j = 0; j < n; j++) {
      let dt = times[j] - tk;
      if (period) {
        if (dt > span * 0.5) dt -= span;
        else if (dt < -span * 0.5) dt += span;
      }
      if (Math.abs(dt) > cutoff) continue;
      const w = wt[j] * Math.exp(-dt * dt * inv2s2);
      sum.addScaledVector(pts[j], w);
      wSum += w;
    }
    out[k] = wSum > 0 ? sum.divideScalar(wSum) : pts[k].clone();
  }
  if (period) out[period] = out[0].clone();
  return out;
}

/**
 * Time-parameterized monotone cubic Hermite evaluator for a point track across possibly non-uniform
 * sample times (e.g. a 1 ms final sample before loop wrap). Never spikes on tiny intervals or overshoots
 * sharp reversals.
 */
function makeHermiteTrack(pts, dt, period) {
  const count = pts.length, last = count - 1;
  const tan = new Array(count);
  const vPrev = new Vector3(), vNext = new Vector3();
  for (let k = 0; k < count; k++) {
    if (period && k === period) { tan[k] = tan[0].clone(); continue; }
    if (!period && k === 0) { tan[k] = pts[Math.min(1, last)].clone().sub(pts[0]).divideScalar(dt[0] || 1); continue; }
    if (!period && k === last) { tan[k] = pts[last].clone().sub(pts[Math.max(0, last - 1)]).divideScalar(dt[Math.max(0, last - 1)] || 1); continue; }
    const kp = period ? (k - 1 + period) % period : k - 1;
    const kn = period ? (k + 1) % period : k + 1;
    const dp = dt[kp], dn = dt[k];
    const t = pts[kn].clone().sub(pts[kp]).divideScalar(dp + dn);
    if (dp >= 0.008 && dn >= 0.008) {
      vPrev.copy(pts[k]).sub(pts[kp]).divideScalar(dp);
      vNext.copy(pts[kn]).sub(pts[k]).divideScalar(dn);
      const maxSp = Math.max(vPrev.length(), vNext.length());
      if (vPrev.dot(vNext) <= 0) t.multiplyScalar(0.35);
      else if (t.length() > maxSp * 1.2) t.setLength(maxSp * 1.2);
    }
    tan[k] = t;
  }
  return (k, f, out) => {
    const kn = period ? (k + 1) % period : Math.min(last, k + 1);
    const h = dt[k], f2 = f * f, f3 = f2 * f;
    const h00 = 2 * f3 - 3 * f2 + 1, h10 = (f3 - 2 * f2 + f) * h;
    const h01 = -2 * f3 + 3 * f2, h11 = (f3 - f2) * h;
    const p0 = pts[k], p1 = pts[kn], m0 = tan[k], m1 = tan[kn];
    return out.set(
      h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
      h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
      h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
    );
  };
}

/**
 * Substepped XPBD chain & ball physics for any marked bones on any model.
 * - Distance constraints + Long-Range Attachment (LRA) tethers keep chains inextensible at any mass ratio.
 * - Ball-ball soft cushion + exact restitution, sibling link separation, floor and body capsules are solved
 *   inside the position loop with post-solve contact velocity clamping (no depenetration pops).
 * - Length-weighted hinge friction damps transverse chain whip while preserving straight rigid rotation.
 * - Sibling balls keep to lanes parallel-transported to the actual swing axis (whether or not a shared head
 *   bone is marked). Swivels turn smoothly toward their hanging weight (balls or leaf chains).
 * - Keep my pose: starts at rest on the bones' first pose and tracks the moving last pose with critical
 *   damping. Loops: warm rounds, then guided smoothly onto the previous round's natural trajectory so the
 *   end runs on into the start without fighting the motion.
 */
function simulate(bones, sticks, times, looping, { start = null, end = null, keep = false, bodies = null, floor = null, flail = false, hang = null, route = null } = {}) {
  const n = bones.length, count = sticks.length, span = times[count - 1] - times[0];
  const period = looping && count > 2 ? count - 1 : 0;
  const at = k => period ? ((k % period) + period) % period : Math.max(0, Math.min(count - 1, k));
  const swivel = bones.map(bone => bone.children.length > 1);
  const isBall = bones.map(bone => bone.mark.kind === 'ball');
  const hasBall = bones.map(bone => bone.hasBallBelow);
  const mass = bones.map(bone => isBall[bones.indexOf(bone)] ? Math.max(1, Number(bone.mark.weight) || 1) : 1);
  const invMass = mass.map(m => 1 / m);
  const ballSize = bones.map((bone, i) => isBall[i] ? bone.radius * (Number(bone.mark.size) || 1) : bone.linkRadius);
  const bodyClear = bones.map((bone, i) => isBall[i] ? ballSize[i] * (flail ? 1 : BODY_BALL_SCALE) : bone.linkRadius);
  const groundClear = bones.map((bone, i) => isBall[i] ? ballSize[i] : bone.linkRadius * 1.4);

  // Chain root below any swivel (for LRA tether): every non-swivel link measures max reach from its chain root.
  const chainTop = bones.map((_, i) => {
    let j = i;
    while (bones[j].parent >= 0 && !swivel[bones[j].parent]) j = bones[j].parent;
    return j;
  });
  const chainAncestors = bones.map((_, i) => {
    const list = [];
    for (let j = i; j >= 0 && !swivel[j]; j = bones[j].parent) { list.push(j); if (j === chainTop[i]) break; }
    return list;
  });

  // How big each chain is against the one the units below were set on (1 for everything that is not a flail).
  const chainLength = bones.map((_, i) => Math.max(...bones.map((__, j) => chainTop[j] === chainTop[i] && !swivel[j] ? chainAncestors[j].reduce((sum, m) => sum + sticks[0][m].length, 0) : 0)));
  const size = bones.map((_, i) => flail && !swivel[i] ? Math.max(0.15, chainLength[i] / FLAIL_REACH) : 1);
  // Several balls on one hand would all be dragged onto the same line and burst apart there.
  const lone = flail && isBall.filter(Boolean).length === 1;
  const ballFriction = bones.map((_, i) => flail ? 2 * FLAIL_DAMPING * Math.sqrt(GRAVITY * size[i] / Math.max(1e-3, chainLength[i])) : FRICTION_BALL);

  // Group sibling balls under the same swivel or unmarked parent bone for lane keeping, and sibling
  // intermediate chain links at the same depth for link-link anti-tangle separation.
  const anchorOf = i => {
    const t = chainTop[i];
    return bones[t].parent >= 0 ? bones[t].parent : `node ${bones[t].node}`;
  };
  const ballGroups = new Map(), linkGroups = new Map();
  bones.forEach((bone, i) => {
    const key = anchorOf(i);
    if (isBall[i]) {
      if (!ballGroups.has(key)) ballGroups.set(key, []);
      ballGroups.get(key).push(i);
    } else if (!swivel[i]) {
      const lkey = `${key}:${bone.depth}`;
      if (!linkGroups.has(lkey)) linkGroups.set(lkey, []);
      linkGroups.get(lkey).push(i);
    }
  });
  const lanes = [...ballGroups.values()].filter(list => list.length > 1);
  const linkPairs = [];
  for (const list of linkGroups.values()) {
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const i = list[a], j = list[b], bindDist = bones[i].tip.distanceTo(bones[j].tip);
      const sep = Math.min(bindDist * 0.72, (bones[i].linkRadius + bones[j].linkRadius) * 1.25);
      if (sep > 0.5) linkPairs.push([i, j, sep]);
    }
  }
  // Swivel pull targets: descending balls if any exist, otherwise descending leaf chains.
  const pulled = bones.map((_, s) => {
    if (!swivel[s]) return [];
    const descBalls = bones.map((__, i) => i).filter(i => isBall[i] && descends(bones, i, s));
    if (descBalls.length) return descBalls;
    return bones.map((__, i) => i).filter(i => bones[i].children.length === 0 && descends(bones, i, s));
  });
  const balls = isBall.map((b, i) => b ? i : -1).filter(i => i >= 0);
  const topOf = i => bones[i].top;

  // Time intervals (seconds) and prebuilt non-uniform monotone Hermite tracks per bone.
  // Driving root pivots are zero-phase time-smoothed so raw 1-frame hand jolts don't whip chains violently
  // (body bones are never modified; applySwing keeps every marked bone locked to its true animated pivot).
  const segDt = new Array(Math.max(1, count - 1));
  for (let k = 0; k < count - 1; k++) segDt[k] = Math.max(1e-4, (times[k + 1] - times[k]) / 1000);
  const simPivots = bones.map((bone, i) => {
    const raw = sticks.map(f => f[i].pivot);
    // A marked swivel already filters angular jerk through SWIVEL_EASE, so use slightly lighter pivot smoothing on it.
    return bone.parent < 0 ? smoothPoints(raw, times, period, swivel[i] ? ANCHOR_SMOOTH_MS * 0.80 : ANCHOR_SMOOTH_MS) : raw;
  });
  const pivotTracks = bones.map((_, i) => makeHermiteTrack(simPivots[i], segDt, period));
  // The flail is drawn on the hand itself, not on the smoothed path the weights hang from: what it must stay clear of is
  // looked up that much to the side.
  const handTracks = bones.map((bone, i) => flail && bone.parent < 0 ? makeHermiteTrack(sticks.map(f => f[i].pivot), segDt, period) : null);
  const tipTracks = bones.map((_, i) => makeHermiteTrack(sticks.map(f => f[i].tip), segDt, period));
  // Align quaternion signs along each swivel track for smooth slerp.
  const swivelRots = bones.map((_, i) => {
    if (!swivel[i]) return null;
    const list = sticks.map(f => f[i].rot.clone());
    for (let k = 1; k < list.length; k++) if (list[k].dot(list[k - 1]) < 0) list[k].set(-list[k].x, -list[k].y, -list[k].z, -list[k].w);
    return list;
  });

  // Reusable reference frame struct (zero per-substep array allocations).
  const refBuf = {
    pivot: bones.map(() => new Vector3()),
    tip: bones.map(() => new Vector3()),
    L: new Float64Array(n),
    maxReach: new Float64Array(n),
    rot: bones.map((_, i) => swivel[i] ? new Quaternion() : null),
    shift: bones.map(() => new Vector3()),
    body: bodies ? bodies[0].map(c => ({ a: new Vector3(), b: new Vector3(), va: new Vector3(), vb: new Vector3(), r: c.r })) : [],
  };
  const evalRef = (k, f) => {
    const k0 = at(k), k1 = at(k + 1);
    for (let i = 0; i < n; i++) {
      pivotTracks[i](k0, f, refBuf.pivot[i]);
      tipTracks[i](k0, f, refBuf.tip[i]);
      refBuf.L[i] = sticks[k0][i].length + (sticks[k1][i].length - sticks[k0][i].length) * f;
      if (swivel[i]) refBuf.rot[i].copy(swivelRots[i][k0]).slerp(swivelRots[i][k1], f).normalize();
      if (handTracks[i]) refBuf.shift[i].copy(refBuf.pivot[i]).sub(handTracks[i](k0, f, tmp));
    }
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      let sum = 0;
      for (const j of chainAncestors[i]) sum += refBuf.L[j];
      refBuf.maxReach[i] = sum;
    }
    if (bodies) {
      const b0 = bodies[k0], b1 = bodies[k1], invDt = 1 / Math.max(0.008, segDt[k0]);
      for (let j = 0; j < b0.length; j++) {
        refBuf.body[j].a.copy(b0[j].a).lerp(b1[j].a, f);
        refBuf.body[j].b.copy(b0[j].b).lerp(b1[j].b, f);
        refBuf.body[j].va.copy(b1[j].a).sub(b0[j].a).multiplyScalar(invDt);
        refBuf.body[j].vb.copy(b1[j].b).sub(b0[j].b).multiplyScalar(invDt);
      }
    }
    return refBuf;
  };

  const nearestBody = new Vector3();
  function nearBody(c, next, hand, nextHand, reach) {
    const off = (cap, p) => { closestOnSeg(cap, p, nearestBody); return nearestBody.distanceTo(p) - cap.r; };
    return Math.min(off(c, hand), off(next, nextHand)) < reach * 1.1;
  }
  const x = bones.map(() => new Vector3()), v = bones.map(() => new Vector3());
  const before = bones.map(() => new Vector3());
  const turn = bones.map(() => new Quaternion()), lastRot = bones.map(() => null), lastSwivelAxis = bones.map(() => new Vector3(0, 1, 0));
  const P = bones.map(() => new Vector3()), Pv = bones.map(() => new Vector3()), lastP = bones.map(() => null);
  const rTipV = bones.map(() => new Vector3()), lastRTip = bones.map(() => null);
  // How fast the pole each link was modelled as turns with the hand (radians per second), for a flail's drive.
  const poleTurn = new Float64Array(n), poleDir = new Vector3(), lastPole = bones.map(() => null);
  const laneAxes = lanes.map(() => new Vector3());
  const laneQuats = lanes.map(() => new Quaternion());
  const laneInited = lanes.map(() => false);
  const laneSwirl = lanes.map(() => 0);
  const tmp = new Vector3(), tmp2 = new Vector3(), tmp3 = new Vector3(), tmp4 = new Vector3();

  const pivots = (r, h) => {
    for (let i = 0; i < n; i++) {
      const holder = bones[i].parent;
      if (holder < 0) P[i].copy(r.pivot[i]);
      else if (swivel[holder]) P[i].copy(bones[i].pivot).sub(bones[holder].pivot).applyQuaternion(r.rot[holder]).applyQuaternion(turn[holder]).add(P[holder]);
      else P[i].copy(x[holder]);
      if (swivel[i]) x[i].copy(r.tip[i]).sub(r.pivot[i]).applyQuaternion(turn[i]).add(P[i]);
      if (h > 0 && lastP[i]) Pv[i].copy(P[i]).sub(lastP[i]).divideScalar(h);
      else Pv[i].set(0, 0, 0);
      lastP[i] = (lastP[i] || new Vector3()).copy(P[i]);
      if (h > 0 && lastRTip[i]) rTipV[i].copy(r.tip[i]).sub(lastRTip[i]).divideScalar(h);
      else rTipV[i].set(0, 0, 0);
      lastRTip[i] = (lastRTip[i] || new Vector3()).copy(r.tip[i]);
      if (flail) {
        poleDir.copy(r.tip[i]).sub(r.pivot[i]).normalize();
        poleTurn[i] = h > 0 && lastPole[i] ? poleDir.angleTo(lastPole[i]) / h : 0;
        lastPole[i] = (lastPole[i] || new Vector3()).copy(poleDir);
      }
    }
  };

  // End swivel allowance: lets a marked swivel reach the owner's own end pose during Keep my pose landing.
  const endSwivel = end ? bones.map((_, s) => swivel[s] ? 2 * Math.acos(Math.min(1, Math.abs(end[s].rot.dot(sticks[count - 1][s].rot)))) : 0) : null;

  const swivels = (r, h, frac = 1, guide = 0, targetTurn = null) => {
    for (let s = 0; s < n; s++) if (swivel[s] && pulled[s].length) {
      const was = tmp.set(0, 0, 0), now = tmp2.set(0, 0, 0);
      for (const i of pulled[s]) {
        const w = mass[i];
        was.addScaledVector(tmp3.copy(r.tip[i]).sub(r.pivot[s]), w);
        now.addScaledVector(tmp3.copy(x[i]).sub(P[s]), w);
      }
      if (was.lengthSq() < 1e-9 || now.lengthSq() < 1e-9) continue;
      was.normalize(); now.normalize();
      const goal = unitTurn(was, now, lastSwivelAxis[s]);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(goal.w)));
      if (angle > 1e-4) lastSwivelAxis[s].set(goal.x, goal.y, goal.z).normalize();
      let maxSwivel = SWIVEL * radians;
      if (endSwivel && guide > 0) maxSwivel += Math.max(0, endSwivel[s] - maxSwivel) * guide;
      if (angle > maxSwivel) {
        if (goal.w < 0) goal.set(-goal.x, -goal.y, -goal.z, -goal.w);
        goal.copy(new Quaternion().slerp(goal, maxSwivel / angle));
      }
      let goalWorld = goal.multiply(r.rot[s]).normalize();
      if (guide > 0) {
        if (targetTurn?.[s]) goalWorld.slerp(targetTurn[s].clone().multiply(r.rot[s]).normalize(), guide);
        else if (end) goalWorld.slerp(end[s].rot, guide);
      }
      const prevWorld = turn[s].clone().multiply(lastRot[s] || r.rot[s]).normalize();
      const tau = SWIVEL_EASE * (1 - (end ? 0.55 : 0.30) * guide);
      const world = prevWorld.slerp(goalWorld, 1 - Math.exp(-h / Math.max(1e-3, tau))).normalize();
      turn[s].copy(world.multiply(r.rot[s].clone().invert())).normalize();
      lastRot[s] = (lastRot[s] || new Quaternion()).copy(r.rot[s]);
    }
  };

  // End-pose clearances (Keep my pose): limits only relax down to what the owner's own end pose requires,
  // never dropping to zero when the end pose already keeps balls apart or chains unbent.
  const endBend = end ? bones.map((bone, i) => {
    const h = bone.parent;
    if (swivel[i] || h < 0 || swivel[h]) return 0;
    const u1 = end[h].tip.clone().sub(end[h].pivot), u2 = end[i].tip.clone().sub(end[i].pivot);
    return u1.lengthSq() > 1e-9 && u2.lengthSq() > 1e-9 ? u1.angleTo(u2) : 0;
  }) : null;
  const endFloorClear = end && floor != null ? bones.map((_, i) => Math.max(0, end[i].tip.z - floor)) : null;

  let guideAmt = 0;
  const reachOf = (i, j) => {
    const full = (ballSize[i] + ballSize[j]) * (1 - Math.max(0, Math.min(1, ((bones[i].mark.overlap ?? 0) + (bones[j].mark.overlap ?? 0)) / 2)));
    if (!end || guideAmt <= 0) return full;
    const endDist = end[i].tip.distanceTo(end[j].tip);
    const target = Math.min(full, endDist);
    return full + (target - full) * (guideAmt * guideAmt);
  };
  const sideOf = (r, i, j, out) => {
    out.copy(x[i]).sub(x[j]);
    if (out.lengthSq() < 1e-12) out.copy(r.tip[i]).sub(r.tip[j]);
    return out.lengthSq() < 1e-12 ? null : out.normalize();
  };
  const closestOnSeg = (c, pt, out, velOut = null) => {
    tmp4.copy(c.b).sub(c.a);
    const len = tmp4.lengthSq();
    const s = len > 1e-9 ? Math.max(0, Math.min(1, tmp3.copy(pt).sub(c.a).dot(tmp4) / len)) : 0;
    if (velOut) velOut.copy(c.va).lerp(c.vb, s);
    return out.copy(c.a).addScaledVector(tmp4, s);
  };

  const treeReach = bones.map((_, t) => Math.max(...bones.map((bone, i) => { let sum = 0; if (bone.top === t) for (let j = i; j >= 0; j = bones[j].parent) sum += sticks[0][j].length; return sum; })));
  // Precompute which body capsules each bone is already clear of in the reference pose (per sample).
  // A flail's modelled pole says nothing about where the chain may be: the whole body counts for it.
  const bodyActive = bodies ? flail ? bodies.map((caps, k) => bones.map((bone, i) => caps.map((c, j) => nearBody(c, bodies[at(k + 1)][j], sticks[k][bone.top].pivot, sticks[at(k + 1)][bone.top].pivot, treeReach[bone.top] + bodyClear[i])))) : sticks.map((frame, k) => bones.map((_, i) => bodies[k].map(c => {
    const ab = c.b.clone().sub(c.a), len = ab.lengthSq();
    const s = len > 1e-9 ? Math.max(0, Math.min(1, frame[i].tip.clone().sub(c.a).dot(ab) / len)) : 0;
    return c.a.clone().addScaledVector(ab, s).distanceTo(frame[i].tip) >= c.r + bodyClear[i];
  }))) : null;

  // Prebuild linear non-swivel chains (every non-swivel bone has at most one marked child) for exact
  // coupled tridiagonal XPBD distance solves (zero mass-ratio sag at any ball weight, 1:1 to 20:1+).
  const linearChains = [];
  for (let i = 0; i < n; i++) {
    if (swivel[i] || i !== chainTop[i]) continue;
    const segs = [i];
    let cur = i;
    while (bones[cur].children.length === 1 && !swivel[bones[cur].children[0]]) {
      cur = bones[cur].children[0];
      segs.push(cur);
    }
    const m = segs.length;
    linearChains.push({
      segs,
      ux: new Float64Array(m), uy: new Float64Array(m), uz: new Float64Array(m),
      a: new Float64Array(m), b: new Float64Array(m), c: new Float64Array(m),
      rhs: new Float64Array(m), lam: new Float64Array(m),
    });
  }

  const solveLRA = (r, i) => {
    if (swivel[i] || i === chainTop[i]) return;
    const rootP = P[chainTop[i]];
    const d = tmp.copy(x[i]).sub(rootP), dist = d.length(), maxR = r.maxReach[i];
    if (dist > maxR && dist > 1e-9) x[i].copy(rootP).addScaledVector(d, maxR / dist);
  };

  // Direct coupled tridiagonal XPBD (Thomas algorithm) per chain: solves all linked distance constraints
  // simultaneously with exact mass weighting so heavy balls transmit instant tension through light links.
  const solveLengthSweeps = (r, passes) => {
    const iters = Math.max(2, Math.min(6, Math.ceil(passes * 0.4)));
    for (let it = 0; it < iters; it++) {
      for (const ch of linearChains) {
        const { segs, ux, uy, uz, a, b, c, rhs, lam } = ch, m = segs.length;
        for (let k = 1; k < m; k++) solveLRA(r, segs[k]);
        const rootP = P[segs[0]];
        for (let k = 0; k < m; k++) {
          const i = segs[k], qx = k === 0 ? rootP.x : x[segs[k - 1]].x, qy = k === 0 ? rootP.y : x[segs[k - 1]].y, qz = k === 0 ? rootP.z : x[segs[k - 1]].z;
          const dx = x[i].x - qx, dy = x[i].y - qy, dz = x[i].z - qz;
          const dist = Math.hypot(dx, dy, dz);
          if (dist > 1e-9) { ux[k] = dx / dist; uy[k] = dy / dist; uz[k] = dz / dist; rhs[k] = -(dist - r.L[i]); }
          else { ux[k] = 0; uy[k] = 0; uz[k] = -1; rhs[k] = 0; }
        }
        for (let k = 0; k < m; k++) {
          const wk = k === 0 ? 0 : invMass[segs[k - 1]], wk1 = invMass[segs[k]];
          b[k] = wk + wk1;
          a[k] = k > 0 ? -wk * (ux[k - 1] * ux[k] + uy[k - 1] * uy[k] + uz[k - 1] * uz[k]) : 0;
          c[k] = k < m - 1 ? -wk1 * (ux[k] * ux[k + 1] + uy[k] * uy[k + 1] + uz[k] * uz[k + 1]) : 0;
        }
        // Forward elimination (SPD tridiagonal Thomas algorithm).
        for (let k = 1; k < m; k++) {
          const mult = a[k] / Math.max(1e-12, b[k - 1]);
          b[k] -= mult * c[k - 1];
          rhs[k] -= mult * rhs[k - 1];
        }
        lam[m - 1] = rhs[m - 1] / Math.max(1e-12, b[m - 1]);
        for (let k = m - 2; k >= 0; k--) lam[k] = (rhs[k] - c[k] * lam[k + 1]) / Math.max(1e-12, b[k]);
        // Apply exact mass-weighted position updates to every joint on the chain.
        for (let k = 0; k < m; k++) {
          const i = segs[k], w = invMass[i], lk = lam[k];
          let dpx = lk * ux[k], dpy = lk * uy[k], dpz = lk * uz[k];
          if (k < m - 1) {
            const lnext = lam[k + 1];
            dpx -= lnext * ux[k + 1];
            dpy -= lnext * uy[k + 1];
            dpz -= lnext * uz[k + 1];
          }
          x[i].x += w * dpx;
          x[i].y += w * dpy;
          x[i].z += w * dpz;
        }
      }
    }
  };

  const tensionShare = bones.map((bone, i) => {
    if (!hasBall[i]) return 0;
    const refBelow = isBall[i] ? bone.weight : bone.below - bone.weight;
    return Math.max(0, Math.min(1, (refBelow - 1) / (refBelow + 3)));
  });

  // Exact-length circular-arc curvature equalization for chains carrying a heavy ball: eliminates S-zigzags
  // and single-joint kinks by placing intermediate links on the smooth equal-angle arc between the fixed root
  // socket and the fixed heavy ball. Preserves EVERY segment length to machine precision and never moves the
  // ball, so zero kinetic energy or velocity artifacts are ever injected; weightless capes/skirts stay free.
  const loadedBallChains = balls.filter(i => chainAncestors[i].length >= 2 && tensionShare[i] > 0.05)
    .map(i => ({ ball: i, segs: [...chainAncestors[i]].reverse(), prevN: new Vector3() }));
  const arcU = new Vector3(), arcN = new Vector3(), arcPerp = new Vector3();
  const equalizeChains = r => {
    for (const ch of loadedBallChains) {
      const { ball, segs, prevN } = ch;
      const m = segs.length, rootP = P[segs[0]], endP = x[ball];
      arcU.copy(endP).sub(rootP);
      const D = arcU.length(), Ltot = r.maxReach[ball];
      if (D < Ltot * 0.55 || Ltot < 1e-5) continue;
      arcU.divideScalar(D);
      if (D >= Ltot - 1e-4) {
        let run = 0;
        for (let s = 0; s < m - 1; s++) {
          run += r.L[segs[s]];
          x[segs[s]].copy(rootP).addScaledVector(arcU, run * (D / Ltot));
        }
        continue;
      }
      // Compute the chain's natural bend normal perpendicular to the chord; blend smoothly from the previous
      // substep's bend plane (parallel-transported onto the new chord) so the bend plane can never snap 180°
      // around the chord during a fast bounce or when passing through straight.
      arcPerp.set(0, 0, 0);
      for (let s = 0; s < m - 1; s++) {
        tmp.copy(x[segs[s]]).sub(rootP);
        arcPerp.add(tmp.addScaledVector(arcU, -tmp.dot(arcU)));
      }
      const hasPrev = prevN.lengthSq() > 0.5;
      if (hasPrev) {
        tmp2.copy(prevN).addScaledVector(arcU, -prevN.dot(arcU));
        if (tmp2.lengthSq() > 1e-8) tmp2.normalize();
        else tmp2.set(0, 0, 0);
      } else tmp2.set(0, 0, 0);
      if (arcPerp.lengthSq() < 1e-6) {
        if (tmp2.lengthSq() < 0.5) continue;
        arcN.copy(tmp2);
      } else {
        arcN.copy(arcPerp).normalize();
        if (tmp2.lengthSq() > 0.5) {
          // Near straight (D > 98.5% of Ltot), allow the bend plane to reverse cleanly through zero; when
          // genuinely bent, rate-limit plane rotation so a collision bounce never snaps a bent arc 140°.
          const ratio = D / Ltot;
          const maxStep = ratio > 0.985 ? Math.PI : 0.14 + 0.9 * Math.max(0, (ratio - 0.90) / 0.085);
          const ang = tmp2.angleTo(arcN);
          if (ang > maxStep) arcN.copy(turnToward(tmp2, arcN, maxStep / ang));
        }
      }
      prevN.copy(arcN);
      // Find the unique constant per-joint bend angle theta whose m-segment planar arc has chord length D.
      let lo = 0, hi = Math.PI / Math.max(1.5, m - 0.5);
      for (let it = 0; it < 12; it++) {
        const mid = 0.5 * (lo + hi);
        let cx = 0, cy = 0;
        for (let s = 0; s < m; s++) { cx += r.L[segs[s]] * Math.cos(s * mid); cy += r.L[segs[s]] * Math.sin(s * mid); }
        if (Math.hypot(cx, cy) > D) lo = mid; else hi = mid;
      }
      const theta = 0.5 * (lo + hi);
      let cx = 0, cy = 0;
      for (let s = 0; s < m; s++) { cx += r.L[segs[s]] * Math.cos(s * theta); cy += r.L[segs[s]] * Math.sin(s * theta); }
      const chordLen = Math.hypot(cx, cy);
      if (chordLen < 1e-6) continue;
      const cosR = cx / chordLen, sinR = cy / chordLen;
      let px = 0, py = 0;
      for (let s = 0; s < m - 1; s++) {
        px += r.L[segs[s]] * Math.cos(s * theta);
        py += r.L[segs[s]] * Math.sin(s * theta);
        const u = px * cosR + py * sinR;
        const v = px * sinR - py * cosR;
        x[segs[s]].copy(rootP).addScaledVector(arcU, u).addScaledVector(arcN, v);
      }
    }
  };

  // A ball on the ground under a hand too low to hang from: its chain goes slack, as chains do. Kept nearly straight
  // instead, the ball cannot pass under the hand and is thrown from one side of it to the other.
  const lying = bones.map(() => false);
  const findLying = r => {
    for (const i of balls) lying[chainTop[i]] = x[i].z <= floorOf(i) + size[i] && P[chainTop[i]].z - floorOf(i) < r.maxReach[i];
  };

  const solveBend = (r, i, strength) => {
    const holder = bones[i].parent;
    if (swivel[i] || holder < 0 || swivel[holder] || lying[chainTop[i]]) return;
    const above = bones[holder].parent, top = above >= 0 && !swivel[above] ? x[above] : P[holder];
    const pivot = x[holder], up = tmp.copy(pivot).sub(top), seg = tmp2.copy(x[i]).sub(pivot);
    if (up.lengthSq() < 1e-9 || seg.lengthSq() < 1e-9) return;
    const angle = up.angleTo(seg);
    const baseLimit = (isBall[i] ? BEND_BALL : BEND_LINK) * radians;
    const limit = end && guideAmt > 0 ? baseLimit + Math.max(0, endBend[i] - baseLimit) * (guideAmt * guideAmt) : baseLimit;
    if (angle > limit) {
      const dir = turnToward(up.normalize(), seg.clone().normalize(), limit / angle);
      x[i].lerp(tmp3.copy(pivot).addScaledVector(dir, seg.length()), strength);
      return;
    }
    // Non-elastic centrifugal tension straightening on heavy-ball chains: keeps spinning steel chains taut
    // (2-4° link-to-link) while leaving slow swings naturally flexible and weightless capes/skirts free.
    const tShare = tensionShare[i] * (end ? 1 - 0.5 * guideAmt : 1);
    const soft = 1.8 * radians;
    if (tShare > 0.05 && angle > soft) {
      const relSp = tmp3.copy(v[i]).sub(Pv[chainTop[i]]).length();
      const centrip = Math.min(1, (relSp * relSp) / (Math.max(10 * size[i], r.maxReach[i]) * GRAVITY * size[i] * 2.1));
      const relax = tShare * (0.05 + 0.27 * centrip) * ((angle - soft) / Math.max(1e-4, limit - soft));
      const dir = turnToward(up.normalize(), seg.clone().normalize(), (soft + (angle - soft) * (1 - relax)) / angle);
      x[i].copy(pivot).addScaledVector(dir, seg.length());
    }
  };

  const bodyRoomOf = (c, i) => {
    let full = c.r + bodyClear[i];
    if (flail) {
      // A hand held inside the body cannot have its first links outside it: no link is asked for more than it can reach.
      const top = chainTop[i], root = tmp3.copy(P[top]).sub(refBuf.shift[bones[i].top]);
      full = Math.min(full, 0.95 * (root.distanceTo(closestOnSeg(c, root, rootNear)) + refBuf.maxReach[i]));
    }
    if (!end || flail || guideAmt <= 0) return full; // (a flail's last pose is already clear of the body)
    return full * (1 - 0.5 * guideAmt * guideAmt * guideAmt);
  };

  const floorOf = i => {
    if (floor == null) return -Infinity;
    const full = groundClear[i], ground = floor + refBuf.shift[bones[i].top].z;
    if (!endFloorClear || flail || guideAmt <= 0) return ground + full;
    const target = Math.min(full, endFloorClear[i]);
    return ground + full + (target - full) * (guideAmt * guideAmt);
  };

  const solveCollisions = (r, capMask, doLinks) => {
    for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
      const i = balls[a], j = balls[b], reach = reachOf(i, j);
      const gap = reach - x[i].distanceTo(x[j]);
      if (gap <= 0) continue;
      if (!sideOf(r, i, j, tmp)) continue;
      const wi = invMass[i] / (invMass[i] + invMass[j]), wj = 1 - wi;
      const pi = gap * wi, pj = -gap * wj;
      x[i].addScaledVector(tmp, pi);
      x[j].addScaledVector(tmp, pj);
      // Carry part of a ball's contact deflection up its loaded links so impacts swing the chain rather than kinking the ball.
      for (const [bi, delta] of [[i, pi], [j, pj]]) {
        const anc = chainAncestors[bi];
        if (anc.length < 2 || tensionShare[bi] <= 0.05) continue;
        const tot = r.maxReach[bi] || 1;
        let run = 0;
        for (let m = anc.length - 1; m >= 1; m--) {
          const kIdx = anc[m];
          run += r.L[kIdx];
          x[kIdx].addScaledVector(tmp, delta * (run / tot) * 0.65 * tensionShare[bi]);
        }
      }
    }
    if (doLinks) {
      const linkGive = end ? Math.max(0.25, 1 - guideAmt * guideAmt) : 1;
      for (const [i, j, sep] of linkPairs) {
        const minD = sep * linkGive, d = tmp.copy(x[i]).sub(x[j]), dist = d.length();
        if (dist < minD && dist > 1e-6) {
          const corr = 0.35 * (minD - dist) / dist;
          x[i].addScaledVector(d, corr);
          x[j].addScaledVector(d, -corr);
        }
      }
    }
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      if (floor != null) {
        const minZ = floorOf(i);
        if (x[i].z < minZ) {
          const dz = minZ - x[i].z;
          x[i].z = minZ;
          if (isBall[i] && tensionShare[i] > 0.05 && chainAncestors[i].length >= 2) {
            const anc = chainAncestors[i], tot = r.maxReach[i] || 1;
            let run = 0;
            for (let m = anc.length - 1; m >= 1; m--) { run += r.L[anc[m]]; x[anc[m]].z += dz * (run / tot) * 0.65 * tensionShare[i]; }
          }
        }
      }
      if (capMask) {
        const mask = capMask[i];
        for (let cIdx = 0; cIdx < r.body.length; cIdx++) {
          if (!mask[cIdx]) continue;
          const c = r.body[cIdx], spot = capSpot.copy(x[i]).sub(r.shift[bones[i].top]), near = closestOnSeg(c, spot, tmp2);
          const d = tmp.copy(spot).sub(near), dist = d.length(), room = bodyRoomOf(c, i);
          if (dist < room && dist > 1e-6) {
            const push = room - dist;
            d.divideScalar(dist);
            x[i].addScaledVector(d, push);
            // Carry body-contact deflection smoothly along the loaded chain (both down from a brushing link and
            // up from a deflected ball) so chains curve organically around the body instead of kinking at one joint.
            if (!isBall[i] && hasBall[i] && bones[i].children.length === 1) {
              for (let ch = bones[i].children[0]; ch >= 0; ch = bones[ch].children.length === 1 ? bones[ch].children[0] : -1) {
                x[ch].addScaledVector(d, push * 0.75);
              }
            } else if (isBall[i] && tensionShare[i] > 0.05 && chainAncestors[i].length >= 2) {
              const anc = chainAncestors[i], tot = r.maxReach[i] || 1;
              let run = 0;
              for (let m = anc.length - 1; m >= 1; m--) {
                const kIdx = anc[m];
                run += r.L[kIdx];
                x[kIdx].addScaledVector(d, push * (run / tot) * 0.75 * tensionShare[i]);
              }
            }
          }
        }
      }
    }
  };

  // What lies on the ground or the body has no speed into it: kept, it bounces the ball back every step and a flail that
  // only leans there rattles.
  const restOnContact = (r, capMask) => {
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      if (floor != null && x[i].z <= floorOf(i) + 0.02 * size[i] && v[i].z < 0) v[i].z = 0;
      if (capMask) for (let cIdx = 0; cIdx < r.body.length; cIdx++) if (capMask[i][cIdx]) {
        const spot = capSpot.copy(x[i]).sub(r.shift[bones[i].top]), near = closestOnSeg(r.body[cIdx], spot, capNear, capVel), d = tmp.copy(spot).sub(near), dist = d.length();
        if (dist > bodyRoomOf(r.body[cIdx], i) + 0.02 * size[i] || dist < 1e-6) continue;
        const into = tmp2.copy(v[i]).sub(capVel).dot(d.divideScalar(dist));
        if (into < 0) v[i].addScaledVector(d, -into);
      }
    }
  };

  // Scratch vectors for lane math & target tracking
  const laneMid = new Vector3(), laneMidRef = new Vector3(), laneMidV = new Vector3();
  const laneRoot = new Vector3(), laneRefRoot = new Vector3(), laneAxis = new Vector3(), laneRefAxis = new Vector3();
  const capSpot = new Vector3(), rootNear = new Vector3(), capNear = new Vector3(), capVel = new Vector3(), laneAcc = new Vector3();

  // Moving landing target for Keep my pose: world end pose carried by each chain's live socket P[chainTop]
  // (works identically for marked swivels and unmarked parents), projected so sibling ball targets stay
  // collision-free on their reach spheres and converge smoothly to exact `end` at f = 1, with finite-difference
  // velocity and gently clamped feed-forward acceleration for zero tracking lag.
  const targetBuf = bones.map(() => new Vector3());
  const targetVBuf = bones.map(() => new Vector3());
  const targetABuf = bones.map(() => new Vector3());
  const prevTargetBuf = bones.map(() => new Vector3());
  const prevTargetVBuf = bones.map(() => new Vector3());
  let hasPrevTarget = false, hasPrevTargetV = false;
  const turnTargetChain = (i, push) => {
    const top = chainTop[i], pivot = P[top], was = tmp2.copy(targetBuf[i]).sub(pivot), to = tmp3.copy(was).add(push);
    if (was.lengthSq() < 1e-9 || to.lengthSq() < 1e-9) return;
    const q = unitTurn(was.normalize(), to.normalize());
    for (let j = 0; j < n; j++) if (chainTop[j] === top && !swivel[j]) targetBuf[j].sub(pivot).applyQuaternion(q).add(pivot);
  };
  const evalEndTarget = (h, guide) => {
    guideAmt = guide;
    for (let i = 0; i < n; i++) {
      if (swivel[i]) { targetBuf[i].copy(end[i].tip); continue; }
      const t = chainTop[i];
      targetBuf[i].copy(end[i].tip).sub(end[t].pivot).add(P[t]);
    }
    if (balls.length > 1) {
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
          const i = balls[a], j = balls[b];
          const reach = reachOf(i, j), d = tmp.copy(targetBuf[i]).sub(targetBuf[j]), dist = d.length();
          if (dist >= reach || dist < 1e-6) continue;
          const push = d.clone().multiplyScalar((reach - dist) * 0.52 / dist);
          turnTargetChain(i, push);
          turnTargetChain(j, push.negate());
          moved = true;
        }
        if (!moved) break;
      }
    }
    const aBlend = h > 0 ? 1 - Math.exp(-h / 0.030) : 0;
    for (let i = 0; i < n; i++) {
      const t = chainTop[i];
      if (hasPrevTarget && h > 0) targetVBuf[i].copy(targetBuf[i]).sub(prevTargetBuf[i]).divideScalar(h);
      else targetVBuf[i].copy(Pv[t]);
      if (hasPrevTargetV && h > 0) {
        tmp.copy(targetVBuf[i]).sub(prevTargetVBuf[i]).divideScalar(h);
        const mag = tmp.length();
        if (mag > 4500 * size[i]) tmp.multiplyScalar(4500 * size[i] / mag);
        targetABuf[i].lerp(tmp, aBlend);
      } else {
        targetABuf[i].set(0, 0, 0);
      }
      prevTargetBuf[i].copy(targetBuf[i]);
      prevTargetVBuf[i].copy(targetVBuf[i]);
    }
    hasPrevTargetV = hasPrevTarget;
    hasPrevTarget = true;
  };

  // Where the body blocks the free swing, the ball is drawn onto the way round chosen for the whole clip (findRoute). Its
  // links follow it loosely, so the chain still hangs and bends by its own weight.
  let routeK = 0, routeF = 0;
  const routeDir = new Vector3(), routeV = new Vector3();
  const routeHeld = i => { const { weight } = route[i], a = weight[at(routeK)]; return a + (weight[at(routeK + 1)] - a) * routeF; };
  const pullOntoRoute = (r, i, a) => {
    const { dirs } = route[i], k0 = at(routeK), k1 = at(routeK + 1), w = routeHeld(i);
    if (w < 1e-3) return;
    const reach = r.maxReach[i], root = P[chainTop[i]], pull = ROUTE_PULL * w * (isBall[i] ? 1 : 0.25);
    routeDir.copy(dirs[k0]).lerp(dirs[k1], routeF).normalize();
    routeV.copy(dirs[k1]).sub(dirs[k0]).multiplyScalar(reach / segDt[k0]).add(Pv[chainTop[i]]).sub(v[i]);
    a.addScaledVector(routeDir.multiplyScalar(reach).add(root).sub(x[i]), pull).addScaledVector(routeV, 2 * ROUTE_CALM * Math.sqrt(ROUTE_PULL) * w * (isBall[i] ? 1 : 0.25));
  };

  const carriedHang = bones.map((bone, i) => {
    if (!flail || bone.slack >= 1) return null;
    const first = sticks[0][i].rot.clone().invert(), still = hang ? hang[i].tip.clone().sub(hang[i].pivot).normalize() : HANG, dirs = sticks.map(frame => still.clone().applyQuaternion(frame[i].rot.clone().multiply(first)));
    const v = new Vector3();
    return { v, sample: out => { const k0 = at(routeK), k1 = at(routeK + 1); v.copy(dirs[k1]).sub(dirs[k0]).divideScalar(segDt[k0] || 1); return out.copy(dirs[k0]).lerp(dirs[k1], routeF); } };
  });

  const step = (r, h, frac, calm, guide, target, targetV, targetA, targetTurn, capMask) => {
    guideAmt = guide;
    swivels(r, h, frac, guide, targetTurn);
    pivots(r, h);
    if (guide > 0 && end) {
      evalEndTarget(h, guide);
      target = targetBuf; targetV = targetVBuf; targetA = targetABuf;
    }

    // 1. External forces: gravity, realistic drag/friction, critically-damped Slack, and moving-target Guide.
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      const ball = isBall[i], loaded = hasBall[i];
      const drag = (ball ? DRAG_BALL : loaded ? DRAG_CHAIN_LOADED : DRAG_CLOTH) / size[i];
      const fric = ball ? ballFriction[i] : loaded ? FRICTION_CHAIN_LOADED : FRICTION_CLOTH;
      // During Keep my pose landing, damp velocity relative to the moving target/hand so a hand still moving
      // at the end never drags the balls behind their end pose, while keeping full gravity so chains stay taut.
      if (end && guide > 0 && targetV) tmp2.copy(v[i]).addScaledVector(targetV[i], -guide);
      else tmp2.copy(v[i]);
      const spAir = tmp2.length();
      const a = tmp.set(0, 0, -GRAVITY * size[i]).addScaledVector(tmp2, -drag * spAir - fric);
      if (ball && spAir > 1) {
        // Scale-invariant supercritical wake drag on fast-swinging balls: leaves normal/lively swings
        // untouched while smoothly capping supersonic whip cracks from raw unsmoothed hand jolts.
        const frEx = spAir / Math.sqrt(GRAVITY * size[i] * Math.max(12 * size[i], r.maxReach[i])) - WHIP_FROUDE;
        if (frEx > 0) {
          const wRate = WHIP_DRAG * frEx * frEx;
          a.addScaledVector(tmp2, -(1 - Math.exp(-wRate * h)) / h);
        }
      }
      if (calm > 0) {
        if (end) a.addScaledVector(tmp3.copy(v[i]).sub(targetV ? targetV[i] : Pv[topOf(i)]), -calm);
        else a.addScaledVector(v[i], -calm);
      }
      // Scale-aware angular damping for standalone short pendulums (no chain above or below) so small
      // charms, earrings or lone balls don't spin violently when their rigid parent whips.
      if (bones[i].parent < 0 && bones[i].children.length === 0 && r.L[i] > 1e-3) {
        tmp2.copy(v[i]).sub(Pv[i]);
        const relSp = tmp2.length();
        const shortScale = Math.max(0, 1 - r.L[i] / (40 * size[i]));
        if (shortScale > 0) a.addScaledVector(tmp2, -(2.5 + 0.018 * relSp / Math.max(6 * size[i], r.L[i])) * shortScale);
      }
      // A fast turn of the hand drags a flail along with it, as a grip does; a still or slow hand leaves it hanging.
      const turning = lone ? Math.max(0, Math.min(1, (poleTurn[i] - DRIVE_FROM) / (DRIVE_FULL - DRIVE_FROM))) : 0;
      const drive = DRIVE * turning * turning * (1 - guide), stiff = flail ? drive : 1 - bones[i].slack;
      // Less Slack on a flail: a stiffer chain, carried by the hand the way it hangs at the start, not stood up on the pole.
      if (flail && bones[i].slack < 1) {
        const kHold = (1 - bones[i].slack) ** 2 * HOLD, cHold = 1.6 * Math.sqrt(kHold);
        carriedHang[i].sample(tmp2).normalize().multiplyScalar(r.L[i]).add(P[i]);
        a.addScaledVector(tmp2.sub(x[i]), kHold).addScaledVector(tmp3.copy(carriedHang[i].v).multiplyScalar(r.L[i]).add(Pv[i]).sub(v[i]), cHold);
      }
      if (stiff > 0) {
        const kHold = stiff * stiff * HOLD, cHold = 1.6 * Math.sqrt(kHold);
        const refPos = tmp2.copy(r.tip[i]).sub(r.pivot[i]);
        if (refPos.lengthSq() > 1e-9) {
          refPos.setLength(r.L[i]).add(P[i]);
          a.addScaledVector(refPos.sub(x[i]), kHold).addScaledVector(tmp3.copy(rTipV[i]).sub(v[i]), cHold);
        }
      }
      const led = route?.[i] ? routeHeld(i) : 0;
      if (guide > 0 && target && led < 1) {
        // Intermediate links carrying a heavy ball follow the guided ball naturally rather than kinking ahead of it.
        const gScale = !ball && loaded ? (end ? 0.35 : 0.30) : 1;
        const kG = (end ? GUIDE_PULL : LOOP_GUIDE_PULL) * guide * gScale * (1 - led);
        const cG = (end ? GUIDE_CALM : LOOP_GUIDE_CALM) * guide * gScale * (1 - led);
        if (!end && ball && loaded) {
          // Spherical geodesic loop guide on heavy balls: steers smoothly along the reach sphere without
          // pulling radially inward through the chord and buckling the chain slack.
          const rootP = P[chainTop[i]];
          const curV = tmp2.copy(x[i]).sub(rootP), curL = curV.length();
          const tgtV = tmp3.copy(target[i]).sub(rootP), tgtL = tgtV.length();
          if (curL > 1e-4 && tgtL > 1e-4) {
            curV.divideScalar(curL); tgtV.divideScalar(tgtL);
            const dot = Math.max(-1, Math.min(1, curV.dot(tgtV)));
            const ang = Math.acos(dot);
            if (ang > 1e-4) {
              tmp4.copy(tgtV).addScaledVector(curV, -dot);
              if (tmp4.lengthSq() > 1e-8) {
                tmp4.normalize().multiplyScalar(Math.min(r.maxReach[i] * 1.4, curL * ang));
                a.addScaledVector(tmp4, kG);
              }
            }
            if (tgtL > curL) a.addScaledVector(curV, (tgtL - curL) * kG * 0.5);
            tmp4.copy(targetV ? targetV[i] : Pv[topOf(i)]).sub(v[i]);
            const inD = tmp4.dot(curV);
            if (inD < 0) tmp4.addScaledVector(curV, -inD);
            a.addScaledVector(tmp4, cG);
          } else {
            a.addScaledVector(tmp2.copy(target[i]).sub(x[i]), kG);
            a.addScaledVector(tmp2.copy(targetV ? targetV[i] : Pv[topOf(i)]).sub(v[i]), cG);
          }
        } else {
          a.addScaledVector(tmp2.copy(target[i]).sub(x[i]), kG);
          if (targetV) a.addScaledVector(tmp2.copy(targetV[i]).sub(v[i]), cG);
          else a.addScaledVector(tmp2.copy(Pv[topOf(i)]).sub(v[i]), cG);
          if (end && targetA) a.addScaledVector(targetA[i], guide * guide * gScale * (1 - led));
        }
      }
      if (route?.[i]) pullOntoRoute(r, i, a);
      v[i].addScaledVector(a, h);
    }

    // 2. Singularity-free parallel-transported sibling ball lanes (works whether head bone is marked or unmarked).
    const laneScale = LANE * (1 - guide);
    for (let li = 0; li < lanes.length; li++) {
      const lane = lanes[li], invLen = 1 / lane.length;
      laneMid.set(0, 0, 0); laneMidRef.set(0, 0, 0); laneMidV.set(0, 0, 0);
      laneRoot.set(0, 0, 0); laneRefRoot.set(0, 0, 0);
      for (const i of lane) {
        laneMid.add(x[i]); laneMidRef.add(r.tip[i]); laneMidV.add(v[i]);
        laneRoot.add(P[chainTop[i]]); laneRefRoot.add(r.pivot[chainTop[i]]);
      }
      laneMid.multiplyScalar(invLen); laneMidRef.multiplyScalar(invLen); laneMidV.multiplyScalar(invLen);
      laneRoot.multiplyScalar(invLen); laneRefRoot.multiplyScalar(invLen);
      laneAxis.copy(laneMid).sub(laneRoot);
      laneRefAxis.copy(laneMidRef).sub(laneRefRoot);
      const hasAxis = laneAxis.lengthSq() > 1e-6;
      if (hasAxis) laneAxis.normalize();
      const s = anchorOf(lane[0]);
      let qLane = null;
      if (typeof s === 'number') {
        qLane = turn[s];
      } else if (hasAxis && laneRefAxis.lengthSq() > 1e-6) {
        laneRefAxis.normalize();
        if (!laneInited[li]) {
          laneQuats[li].copy(unitTurn(laneRefAxis, laneAxis));
          laneAxes[li].copy(laneAxis);
          laneInited[li] = true;
        } else {
          // Parallel-transport the lane frame step by step along laneAxis so 180° swings behind the hand never flip.
          const stepQ = unitTurn(laneAxes[li], laneAxis);
          laneQuats[li].premultiply(stepQ).normalize();
          // Gently re-align to reference spread only when well away from the antiparallel singularity.
          if (laneRefAxis.dot(laneAxis) > -0.3) {
            const refQ = unitTurn(laneRefAxis, laneAxis);
            laneQuats[li].slerp(refQ, 1 - Math.exp(-h * 3)).normalize();
          }
          laneAxes[li].copy(laneAxis);
        }
        qLane = laneQuats[li];
      }
      // Deadlock-breaking orbit during guided landing or loop closure: if sibling balls swapped sides during
      // the swing, latch a consistent orbit direction around the pull axis so they untwist smoothly around each other.
      let needSwirl = false;
      if (guide > 0.03 && target && hasAxis) {
        tmp4.set(0, 0, 0);
        for (const i of lane) tmp4.add(target[i]);
        tmp4.multiplyScalar(invLen);
        let torque = 0, oppCount = 0;
        for (const i of lane) {
          tmp.copy(x[i]).sub(laneMid);
          tmp.addScaledVector(laneAxis, -tmp.dot(laneAxis));
          tmp2.copy(target[i]).sub(tmp4);
          tmp2.addScaledVector(laneAxis, -tmp2.dot(laneAxis));
          if (tmp.lengthSq() > 1 && tmp2.lengthSq() > 1) {
            const d = tmp.dot(tmp2);
            if (d < 0) oppCount++;
            torque += tmp3.crossVectors(tmp, tmp2).dot(laneAxis);
          }
        }
        if (oppCount > 0) {
          needSwirl = true;
          if (!laneSwirl[li]) laneSwirl[li] = torque >= 0 ? 1 : -1;
        } else {
          laneSwirl[li] = 0;
        }
      } else {
        laneSwirl[li] = 0;
      }
      // Deadlock-free pass-around steering for Keep my pose landing: distinguishes a true head-on pair swap
      // (both balls pushing through each other -> symmetric "keep right" pass-around) from one ball arriving
      // behind an already-settled ball (only the arriving ball steers smoothly around the settled one).
      let pairCrossing = false;
      if (guide > 0.02 && end && target && hasAxis) {
        const kG = GUIDE_PULL * guide;
        for (let a = 0; a < lane.length; a++) for (let b = a + 1; b < lane.length; b++) {
          const i = lane[a], j = lane[b], reach = reachOf(i, j);
          const sep = tmp.copy(x[j]).sub(x[i]), dist = sep.length();
          if (dist < 1e-4 || dist > reach * 1.5) continue;
          const unit = size[i];
          sep.divideScalar(dist);
          const errI = tmp2.copy(target[i]).sub(x[i]);
          const errJ = tmp4.copy(target[j]).sub(x[j]);
          const wantI = errI.dot(sep), wantJ = -errJ.dot(sep);
          tmp3.crossVectors(laneAxis, sep);
          if (tmp3.lengthSq() < 1e-6) continue;
          tmp3.normalize();
          const prox = Math.min(1, (reach * 1.5 - dist) / (reach * 0.5));
          if (wantI > 4 * unit && wantJ > 4 * unit) {
            pairCrossing = true;
            const pref = errI.dot(tmp3) - errJ.dot(tmp3);
            const passSign = Math.abs(pref) > unit ? (pref >= 0 ? 1 : -1) : 1;
            const cross = wantI + wantJ;
            const jam = Math.min(14000 * unit, kG * cross * 0.5 * prox) * h;
            v[i].addScaledVector(sep, -jam * 0.5).addScaledVector(tmp3, jam * 0.85 * passSign);
            v[j].addScaledVector(sep, jam * 0.5).addScaledVector(tmp3, -jam * 0.85 * passSign);
          } else if (wantI > 10 * unit && errJ.length() < 12 * unit) {
            const sideSign = errI.dot(tmp3) >= 0 ? 1 : -1;
            const steer = Math.min(9000 * unit, kG * wantI * 0.5 * prox) * h;
            v[i].addScaledVector(sep, -steer * 0.4).addScaledVector(tmp3, steer * 0.85 * sideSign);
          } else if (wantJ > 10 * unit && errI.length() < 12 * unit) {
            const sideSign = errJ.dot(tmp3) >= 0 ? 1 : -1;
            const steer = Math.min(9000 * unit, kG * wantJ * 0.5 * prox) * h;
            v[j].addScaledVector(sep, steer * 0.4).addScaledVector(tmp3, steer * 0.85 * sideSign);
          }
        }
      }
      if (pairCrossing) needSwirl = false;
      for (const i of lane) {
        const off = tmp.copy(r.tip[i]).sub(laneMidRef);
        if (qLane) off.applyQuaternion(qLane);
        const rel = tmp2.copy(x[i]).sub(laneMid);
        laneAcc.set(0, 0, 0);
        if (hasAxis) {
          const offDot = off.dot(laneAxis), relDot = rel.dot(laneAxis);
          off.addScaledVector(laneAxis, -offDot);
          const relPerp = tmp3.copy(rel).addScaledVector(laneAxis, -relDot);
          laneAcc.addScaledVector(off.sub(relPerp), laneScale);
          laneAcc.addScaledVector(laneAxis, (offDot - relDot) * LANE_AXIAL * (1 - guide));
          if (needSwirl && relPerp.lengthSq() > 1) {
            // Velocity-regulated spiral untwist: overcomes head-on guide deadlock cleanly without ever overshooting
            // past the target slot once sibling balls begin orbiting smoothly around each other.
            tmp.crossVectors(laneAxis, relPerp).normalize().multiplyScalar(laneSwirl[li]);
            const vOrb = tmp3.copy(v[i]).sub(laneMidV).dot(tmp);
            const targetOrb = 420 * size[i] * Math.max(0.35, guide);
            if (vOrb < targetOrb) laneAcc.addScaledVector(tmp, Math.min(9000 * size[i], (targetOrb - vOrb) * 26));
          }
        } else {
          laneAcc.addScaledVector(off.sub(rel), laneScale);
        }
        v[i].addScaledVector(laneAcc, h);
        v[i].addScaledVector(tmp3.copy(v[i]).sub(laneMidV), -LANE_CALM * h);
      }
    }

    // 3. Soft ball-ball cushion & velocity-level contact impulses (bounce, floor, body) — no depenetration pops.
    for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
      const i = balls[a], j = balls[b], reach = reachOf(i, j), cush = reach * BALL_CUSHION * (end ? 1 - guide : 1);
      const dist = x[i].distanceTo(x[j]);
      if (dist >= reach + cush || dist < 1e-4) continue;
      if (!sideOf(r, i, j, tmp)) continue;
      const bounce = Math.max(0, Math.min(1, ((bones[i].mark.bounce ?? 0) + (bones[j].mark.bounce ?? 0)) / 2));
      const vn = tmp2.copy(v[i]).sub(v[j]).dot(tmp);
      const wi = invMass[i] / (invMass[i] + invMass[j]), wj = 1 - wi;
      if (cush > 0) {
        const pen = reach + cush - dist;
        const f = (35 * (1 - 0.5 * bounce) * pen - 7 * (1 - 0.7 * bounce) * Math.min(0, vn)) * h;
        v[i].addScaledVector(tmp, f * wi);
        v[j].addScaledVector(tmp, -f * wj);
      }
      if (dist < reach && vn < 0) {
        const vnNow = tmp2.copy(v[i]).sub(v[j]).dot(tmp);
        if (vnNow < 0) {
          const J = -(1 + bounce) * vnNow;
          v[i].addScaledVector(tmp, J * wi);
          v[j].addScaledVector(tmp, -J * wj);
        }
      }
    }
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      if (floor != null && x[i].z <= floorOf(i) + 0.1 * size[i] && v[i].z < 0) {
        v[i].z *= -0.08;
        const dragF = Math.exp(-h * 12);
        v[i].x *= dragF; v[i].y *= dragF;
      }
      if (capMask) {
        const mask = capMask[i];
        for (let cIdx = 0; cIdx < r.body.length; cIdx++) {
          if (!mask[cIdx]) continue;
          const c = r.body[cIdx], spot = capSpot.copy(x[i]).sub(r.shift[bones[i].top]), near = closestOnSeg(c, spot, capNear, capVel);
          const d = tmp.copy(spot).sub(near), dist = d.length(), room = bodyRoomOf(c, i);
          const bodyCush = room * BODY_CUSHION * (end ? 1 - guide : 1);
          if (dist < room + bodyCush && dist > 1e-6) {
            d.divideScalar(dist);
            const into = tmp2.copy(v[i]).sub(capVel).dot(d);
            // Pure inelastic gliding cushion: only damps inward approach velocity (never trampoline-launches away).
            if (bodyCush > 0 && into < 0) {
              const fracIn = (room + bodyCush - dist) / bodyCush;
              const dampV = -into * Math.min(1, fracIn * fracIn * 22 * h);
              v[i].addScaledVector(d, dampV);
              if (!isBall[i] && hasBall[i] && bones[i].children.length === 1) {
                for (let ch = bones[i].children[0]; ch >= 0; ch = bones[ch].children.length === 1 ? bones[ch].children[0] : -1) {
                  v[ch].addScaledVector(d, dampV * 0.45);
                }
              }
            }
            if (dist < room + 0.1 * size[i]) {
              const intoNow = tmp2.copy(v[i]).sub(capVel).dot(d);
              if (intoNow < 0) v[i].addScaledVector(d, -1.02 * intoNow);
            }
          }
        }
      }
    }

    if (flail && floor != null) findLying(r);

    // 4. Predict positions & solve pure distance + LRA constraints before velocity update (inextensible tension).
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      before[i].copy(x[i]);
      x[i].addScaledVector(v[i], h);
    }
    solveLengthSweeps(r, ITERATIONS);
    for (let i = 0; i < n; i++) if (!swivel[i]) v[i].copy(x[i]).sub(before[i]).divideScalar(h);

    // 5. Post-velocity geometric clean-up (bends, balls apart, sibling links, floor, body) followed by
    //    converged length + LRA sweeps and exact-length arc equalization (zero energy injection).
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) solveBend(r, i, isBall[i] ? 0.35 : 0.3);
      solveCollisions(r, capMask, true);
      solveLengthSweeps(r, 6);
    }
    solveCollisions(r, capMask, false);
    solveLengthSweeps(r, 6);
    equalizeChains(r);
    if (flail) restOnContact(r, capMask);

    // 6. Length-weighted hinge friction: damps transverse chain whip while preserving straight rigid rotation.
    const hingeLoaded = 1 - Math.exp(-h * LINK_FRICTION);
    const hingeCloth = 1 - Math.exp(-h * LINK_FRICTION_CLOTH);
    for (let i = 0; i < n; i++) {
      if (swivel[i] || bones[i].children.length !== 1) continue;
      const child = bones[i].children[0], holder = bones[i].parent;
      const above = holder >= 0 && !swivel[holder] ? v[holder] : Pv[i];
      const L1 = r.L[i], L2 = r.L[child], wChild = (L1 + L2) > 1e-6 ? L1 / (L1 + L2) : 0.5;
      tmp.copy(above).multiplyScalar(1 - wChild).addScaledVector(v[child], wChild);
      v[i].addScaledVector(tmp.sub(v[i]), hasBall[i] ? hingeLoaded : hingeCloth);
    }
  };

  const record = () => Object.assign(bones.map((_, i) => x[i].clone()), {
    v: bones.map((_, i) => v[i].clone()),
    pivots: bones.map((_, i) => P[i].clone()),
    turn: turn.map(t => t.clone()),
  });

  // Keep my pose: what the guide leaves between the weights and the bones' own last pose (after a fast last
  // swing of the hand) is closed gradually over the guided part of the animation, not in the final frame (owner,
  // 9 Dec: build 12 kept a landing jerk of up to 30 units in the last 1/30 s with the flail head unmarked).
  // Each link and ball turns (never shifts, which swung short balls around) by a growing share of the turn
  // that is left at the end. A link turns with the link above it and adds only its own remainder, so the
  // chain turns together and does not bend more than the swing or the pose bends it; the chain is rebuilt
  // from the top so links keep their lengths.
  const landOn = out => {
    const last = out.length - 1, none = new Quaternion(), carried = i => { const holder = bones[i].parent; return holder >= 0 && !swivel[holder]; };
    const left = [], whole = [];
    for (let i = 0; i < n; i++) {
      left[i] = whole[i] = null;
      if (swivel[i]) continue;
      const above = carried(i) ? whole[bones[i].parent] : null;
      const was = out[last][i].clone().sub(out[last].pivots[i]), want = end[i].tip.clone().sub(end[i].pivot);
      if (above) was.applyQuaternion(above);
      left[i] = was.lengthSq() > 1e-9 && want.lengthSq() > 1e-9 ? unitTurn(was.normalize(), want.normalize()) : new Quaternion();
      whole[i] = above ? left[i].clone().multiply(above) : left[i].clone();
    }
    const share = [];
    for (let k = 1; k <= last; k++) {
      const u = ((times[k] - times[0]) / (span || 1) - GUIDE_FROM) / (1 - GUIDE_FROM);
      if (u <= 0) continue;
      const w = u >= 1 ? 1 : u * u * (3 - 2 * u), frame = out[k];
      for (let i = 0; i < n; i++) {
        if (swivel[i]) continue;
        const above = carried(i) ? share[bones[i].parent] : null;
        share[i] = none.clone().slerp(left[i], w);
        if (above) share[i].multiply(above);
        const holder = bones[i].parent, from = frame.pivots[i].clone();
        const pivot = carried(i) ? frame[holder] : from, dir = frame[i].clone().sub(from).applyQuaternion(share[i]);
        frame.pivots[i].copy(pivot);
        frame[i].copy(pivot).add(dir);
      }
      // Turned balls keep apart as the swing keeps them (reach easing to the end pose's own as the guide
      // does): each turns its whole chain from the chain's top, so a ball is never kinked off its link.
      guideAmt = quintic(u);
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
          const i = balls[a], j = balls[b], reach = reachOf(i, j), d = frame[i].clone().sub(frame[j]), dist = d.length();
          if (dist >= reach || dist < 1e-6) continue;
          d.multiplyScalar((reach - dist) * 0.5 / dist);
          turnChain(frame, i, d);
          turnChain(frame, j, d.negate());
          moved = true;
        }
        if (!moved) break;
      }
    }
  };
  const turnChain = (frame, i, push) => {
    const top = chainTop[i], pivot = frame.pivots[top], was = frame[i].clone().sub(pivot), to = was.clone().add(push);
    if (was.lengthSq() < 1e-9 || to.lengthSq() < 1e-9) return;
    const q = unitTurn(was.normalize(), to.normalize());
    for (let j = 0; j < n; j++) if (chainTop[j] === top && !swivel[j]) {
      frame[j].sub(pivot).applyQuaternion(q).add(pivot);
      if (j !== top) frame.pivots[j].copy(frame[bones[j].parent]);
    }
  };

  // Loop guidance toward the previous round's natural trajectory (smoothly interpolated in time).
  let prevRound = null;
  const targetTurnBuf = bones.map(() => new Quaternion());
  const evalLoopTarget = (k, f) => {
    const k0 = k, k1 = k + 1;
    const p0 = prevRound[k0], p1 = prevRound[k1];
    for (let i = 0; i < n; i++) {
      targetBuf[i].copy(p0[i]).lerp(p1[i], f);
      targetVBuf[i].copy(p0.v[i]).lerp(p1.v[i], f);
      if (swivel[i]) targetTurnBuf[i].copy(p0.turn[i]).slerp(p1.turn[i], f).normalize();
    }
  };

  const quintic = u => { const c = Math.max(0, Math.min(1, u)); return c * c * c * (10 - 15 * c + 6 * c * c); };

  const runSample = (k, calmFn, guideFn) => {
    const segLen = segDt[at(k)];
    const steps = Math.max(1, Math.ceil(segLen * 1000 / SUBSTEP)), h = segLen / steps;
    const capMask = bodyActive ? bodyActive[at(k)] : null;
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      const frac = ((times[at(k)] - times[0]) + segLen * 1000 * f) / (span || 1);
      const calm = calmFn ? calmFn(frac) : 0;
      const guide = guideFn ? guideFn(frac) : 0;
      const r = evalRef(k, f);
      routeK = k; routeF = f;
      let tgt = null, tgtV = null, tgtA = null, tgtT = null;
      if (guide > 0) {
        if (!end && prevRound) { evalLoopTarget(k, f); tgt = targetBuf; tgtV = targetVBuf; tgtT = targetTurnBuf; }
      } else {
        hasPrevTarget = false;
        hasPrevTargetV = false;
      }
      step(r, h, frac, calm, guide, tgt, tgtV, tgtA, tgtT, capMask);
    }
  };

  // Start: the bones' own first pose at rest (Keep my pose), or the followed pose settled under gravity.
  const first = evalRef(0, 0);
  bones.forEach((_, i) => { if (swivel[i] && start) turn[i].copy(start[i].rot).multiply(sticks[0][i].rot.clone().invert()).normalize(); });
  pivots(first, 0);
  for (let i = 0; i < n; i++) if (!swivel[i]) {
    if (start) x[i].copy(start[i].tip);
    // A flail without keys settles from hanging: let down from its upright modelled pole it only falls over sideways.
    else if (flail) { pivots(first, 0); x[i].copy(P[i]).add(tmp.copy(HANG).multiplyScalar(first.L[i])); }
    else x[i].copy(first.tip[i]);
  }
  pivots(first, 0);
  if (!start) {
    const h = SUBSTEP / 1000, capMask0 = bodyActive ? bodyActive[0] : null;
    for (let s = 0; s < SETTLE / SUBSTEP; s++) step(first, h, 1, SETTLE_CALM, 0, null, null, null, null, capMask0);
  }

  if (!period) {
    const calmFn = keep ? f => f > CALM_FROM ? CALM * ((f - CALM_FROM) / (1 - CALM_FROM)) ** 1.35 : 0 : null;
    const guideFn = keep && end ? f => f > GUIDE_FROM ? quintic((f - GUIDE_FROM) / (1 - GUIDE_FROM)) : 0 : null;
    const out = [record()];
    for (let k = 0; k < count - 1; k++) {
      runSample(k, calmFn, guideFn);
      out.push(record());
    }
    if (keep && end) landOn(out);
    return out;
  }

  const restore = snap => {
    for (let i = 0; i < n; i++) {
      x[i].copy(snap[i]);
      v[i].copy(snap.v[i]);
      P[i].copy(snap.pivots[i]);
      lastP[i] = (lastP[i] || new Vector3()).copy(snap.pivots[i]);
      turn[i].copy(snap.turn[i]);
      lastRot[i] = null;
    }
    laneInited.fill(false);
    laneSwirl.fill(0);
    for (const ch of loadedBallChains) ch.prevN.set(0, 0, 0);
    hasPrevTarget = false;
  };

  // Seamless angular loop closure: spreads any residual end-to-start angular difference (both swivels and
  // chain links) smoothly across the guided tail of a loop with zero-slope endpoints, keeping link lengths
  // exact and sibling balls clear, so a looping animation never teleports across its final seam.
  const closeLoop = out => {
    const last = out.length - 1, none = new Quaternion(), carried = i => { const holder = bones[i].parent; return holder >= 0 && !swivel[holder]; };
    const swLeft = bones.map((_, s) => {
      if (!swivel[s]) return null;
      const qEnd = out[last].turn[s], qStart = out[0].turn[s];
      const d = qStart.clone().multiply(qEnd.clone().invert()).normalize();
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      return d;
    });
    const left = [], whole = [];
    for (let i = 0; i < n; i++) {
      left[i] = whole[i] = null;
      if (swivel[i]) continue;
      const above = carried(i) ? whole[bones[i].parent] : null;
      const was = out[last][i].clone().sub(out[last].pivots[i]), want = out[0][i].clone().sub(out[0].pivots[i]);
      if (above) was.applyQuaternion(above);
      left[i] = was.lengthSq() > 1e-9 && want.lengthSq() > 1e-9 ? unitTurn(was.normalize(), want.normalize()) : new Quaternion();
      whole[i] = above ? left[i].clone().multiply(above) : left[i].clone();
    }
    const share = [];
    for (let k = 1; k <= last; k++) {
      const u = ((times[k] - times[0]) / (span || 1) - LOOP_GUIDE_FROM) / (1 - LOOP_GUIDE_FROM);
      if (u <= 0) continue;
      const w = u >= 1 ? 1 : u * u * (3 - 2 * u), frame = out[k];
      for (let s = 0; s < n; s++) if (swivel[s] && swLeft[s]) {
        const dq = none.clone().slerp(swLeft[s], w);
        frame.turn[s].premultiply(dq).normalize();
      }
      for (let i = 0; i < n; i++) {
        if (swivel[i]) continue;
        const holder = bones[i].parent, above = carried(i) ? share[holder] : null;
        share[i] = none.clone().slerp(left[i], w);
        if (above) share[i].multiply(above);
        const from = frame.pivots[i].clone();
        let pivot;
        if (carried(i)) pivot = frame[holder];
        else if (holder >= 0 && swivel[holder]) {
          pivot = bones[i].pivot.clone().sub(bones[holder].pivot).applyQuaternion(sticks[k][holder].rot).applyQuaternion(frame.turn[holder]).add(frame.pivots[holder]);
        } else pivot = from;
        const dir = frame[i].clone().sub(from).applyQuaternion(share[i]);
        frame.pivots[i].copy(pivot);
        frame[i].copy(pivot).add(dir);
      }
      guideAmt = 0;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
          const i = balls[a], j = balls[b], reach = reachOf(i, j), d = frame[i].clone().sub(frame[j]), dist = d.length();
          if (dist >= reach || dist < 1e-6) continue;
          d.multiplyScalar((reach - dist) * 0.5 / dist);
          turnChain(frame, i, d);
          turnChain(frame, j, d.negate());
          moved = true;
        }
        if (!moved) break;
      }
    }
    out[last] = Object.assign(out[0].map(p => p.clone()), { v: out[0].v, pivots: out[0].pivots.map(p => p.clone()), turn: out[0].turn.map(t => t.clone()) });
  };

  // Looping animation: warm up until periodic (or LOOP_WARM rounds), keeping the round with the smallest
  // natural seam error, then guide smoothly onto that round's trajectory and close any tiny residual seam.
  const closed = 0.25 * Math.max(...size);
  let bestRound = null, bestScore = Infinity, bestSeam = Infinity;
  for (let round = 0; round < LOOP_WARM; round++) {
    const roundRec = [record()];
    for (let k = 0; k < period; k++) { runSample(k, null, null); roundRec.push(record()); }
    const posSeam = Math.max(...bones.map((_, i) => swivel[i] ? 0 : roundRec[period][i].distanceTo(roundRec[0][i])));
    const swSeam = Math.max(0, ...bones.map((_, s) => swivel[s] ? 2 * Math.acos(Math.min(1, Math.abs(roundRec[period].turn[s].dot(roundRec[0].turn[s])))) * 25 : 0));
    const seam = Math.max(posSeam, swSeam);
    // Avoid picking a loop seam where a heavy-ball chain happens to be pinched slack against the body.
    let seamSlack = 0;
    for (const bi of balls) {
      const Ltot = first.maxReach[bi] || 1;
      const dl = roundRec[period][bi].distanceTo(roundRec[period].pivots[chainTop[bi]]) / Ltot;
      seamSlack = Math.max(seamSlack, Math.max(0, 0.95 - dl));
    }
    const score = seam + seamSlack * 200;
    if (round >= 1 && score < bestScore) { bestScore = score; bestSeam = seam; bestRound = roundRec; }
    if (round >= 1 && seam < closed && seamSlack < 0.02) break;
  }
  prevRound = bestRound;
  if (bestSeam < closed) {
    bestRound[period] = Object.assign(bestRound[0].map(p => p.clone()), { v: bestRound[0].v, pivots: bestRound[0].pivots.map(p => p.clone()), turn: bestRound[0].turn.map(t => t.clone()) });
    return bestRound;
  }
  restore(bestRound[period]);
  const loopGuideFn = f => f > LOOP_GUIDE_FROM ? quintic((f - LOOP_GUIDE_FROM) / (1 - LOOP_GUIDE_FROM)) : 0;
  const out = [record()];
  for (let k = 0; k < period; k++) { runSample(k, null, loopGuideFn); out.push(record()); }
  closeLoop(out);
  return out;
}

/** How far bone i's end can be from where its chain starts. */
const reachOfBone = (bones, i) => { let sum = 0; for (let j = i; j >= 0; j = bones[j].parent) sum += bones[j].length; return sum; };

/** Bone i hangs (directly or further down) from bone s. */
function descends(bones, i, s) { for (let j = bones[i].parent; j >= 0; j = bones[j].parent) if (j === s) return true; return false; }

/**
 * Swing on Tune's frames (src/anim-tune.js buildTune): for each sample, the local rotations of the
 * marked bones in `frames[k]` (a Map of id -> { t, r, s }) are replaced by the swung ones. `amount`
 * (the Swing slider, 0..2) scales how far the swing moves them from the animated pose.
 */
export function applySwing(model, swing, context) {
  for (const part of swingParts(model, swing, context)) swingPart(model, part, context);
}

/**
 * Chains with a ball and no keys of their own in this animation (a flail as modelled) swing as flails: they rest
 * hanging, not on their modelled pole. Everything else (a flail keyed by hand, a cape, a skirt) swings on its
 * own poses as before. The two never hang from one another, so each is worked out on its own.
 */
function swingParts(model, swing, { samples, frames, looping }) {
  const marks = swingMarks(swing);
  if (!Object.keys(marks).length || !samples.length) return [];
  const bones = prepare(model, marks);
  // Played once with Keep my pose off, a stiff chain's own keys are not used anywhere: the same as no keys.
  const ignored = !looping && swing.keepPose === false && swing.stiff !== false;
  const keyed = bones.map(bone => !ignored && frames.some((over, k) => Math.abs((over.get(bone.id) || samples[k].local.get(bone.id)).r.w) < 1 - 1e-7));
  const flail = top => bones.some(bone => bone.top === top && bone.mark.kind === 'ball') && !bones.some((bone, i) => bone.top === top && keyed[i]);
  const pick = wanted => bones.filter(bone => flail(bone.top) === wanted);
  return [false, true].map(wanted => [wanted, pick(wanted)]).filter(([, list]) => list.length)
    .map(([wanted, list]) => ({ ...swing, flail: wanted, bones: Object.fromEntries(list.map(bone => [bone.id, marks[bone.id]])) }));
}

/** The poses and limits one part swings between, and its swung ends. */
function swungPart(model, bones, swing, { samples, frames, times, looping, rig = null, sequence = null }) {
  const keep = !looping && swing.keepPose !== false, { sticks, own, loop: closes } = referenceSticks(model, bones, swing, { samples, frames, times, looping });
  // The weights swing on the pose without the blend into the bones' own: they start and land on it themselves.
  const physics = keep ? referenceSticks(model, bones, { ...swing, keepPose: false }, { samples, frames, times, looping }).sticks : sticks;
  const body = swing.flail ? meshBody(model, rig, sequence, bones, samples, frames) : bodyOf(model, rig, samples, frames);
  if (!swing.flail) {
    const run = () => simulate(bones, physics, times, keep ? false : closes, { keep, start: keep ? own[0] : null, end: keep ? own.at(-1) : null, ...body });
    return { keep, sticks, own, loop: closes, physics, run };
  }
  // An animation played once starts on the settled hang. It ends there too with Keep my pose, and without it when
  // the holding bone ends where it began, so an attack played again and again has no seam.
  const landed = !looping && (keep || samePose(physics, 0.005 * Math.max(...bones.map((_, i) => reachOfBone(bones, i))))), rest = own.map(frame => frame);
  if (!looping) for (const k of new Set([0, own.length - 1])) rest[k] = settledHang(bones, physics[k], body, k);
  const options = { keep: landed, start: looping ? null : rest[0], end: landed ? rest.at(-1) : null, ...body, flail: true, hang: looping ? settledHang(bones, physics[0], body, 0) : rest[0] };
  const run = () => {
    // The body turns the swing aside by itself; only where that fails (the hand drags the ball across it) a way round is
    // looked for, and kept when it does better.
    const own = simulate(bones, physics, times, looping, options);
    const found = body.bodies ? findRoutes(bones, physics, own, body, times, looping) : null;

    if (!found?.routes) return own;
    const check = ends => ({ ends, ...findRoutes(bones, physics, ends, body, times, looping) }), single = bones.filter(bone => bone.mark.kind === 'ball').length === 1;
    let best = check(simulate(bones, physics, times, looping, { ...options, route: found.routes }));
    // If the ball still leaves the way, it is laid onto it. (Several balls would be laid through one another.)
    if (single) for (const from of [best, null]) {
      const laid = from ? ontoRoute(bones, from.ends, found.routes) : best.routes ? ontoRoute(bones, best.ends, best.routes) : null, tried = laid && check(laid);
      if (tried && tried.trouble < best.trouble - 0.1) best = tried;
    }
    return best.trouble < found.trouble * 0.8 ? best.ends : own;
  };
  return { keep: landed, sticks, own: rest, loop: looping, physics, body, run };
}

/** The way round the body for each ball of a flail, with its links: { dirs, weight } per bone, or null where the swing is free. */
function findRoutes(bones, physics, free, { bodies, floor }, times, looping) {
  const swivel = bones.map(bone => bone.children.length > 1), routes = bones.map(() => null);
  let trouble = 0;
  bones.forEach((bone, i) => {
    if (bone.mark.kind !== 'ball') return;
    const links = [i];
    while (bones[links[0]].parent >= 0 && !swivel[bones[links[0]].parent]) links.unshift(bones[links[0]].parent);
    const lengths = links.map(j => physics[0][j].length), reach = lengths.reduce((sum, l) => sum + l, 0), ballRoom = bone.radius * (Number(bone.mark.size) || 1);
    const spots = [];
    for (let j = 0, from = 0; j < links.length; from += lengths[j++]) for (const f of [0.5, 1]) {
      const s = from + lengths[j] * f;
      if (j === links.length - 1 ? f === 1 : s > reach * 0.3 && s < reach - ballRoom) spots.push({ s, r: f === 1 && j === links.length - 1 ? ballRoom : bones[links[j]].linkRadius });
    }
    const hand = free.map((_, k) => bones[links[0]].parent < 0 ? physics[k][links[0]].pivot : free[k].pivots[links[0]]);
    const route = findRoute(hand, free.map(frame => frame[i].clone().sub(frame.pivots[links[0]]).normalize()), bodies, { reach, spots, floor, times, looping });
    trouble = Math.max(trouble, route.trouble);
    if (route.dirs) for (const j of links) routes[j] = route;
  });
  return { trouble, routes: routes.some(Boolean) ? routes : null };
}

/**
 * The finished keys of a flail, seen as the game plays them: the chain turns evenly between two keys, so the ball cuts the
 * corner of its arc and can dip into the body or the ground where both keys are clear. The keys around such a dip turn
 * outward by its depth, their neighbours a little with them. The first and the last key stay.
 */
function clearDips(bones, dirs, made, sticks, { bodies, floor }, times, looping, most) {
  const swivel = bones.map(bone => bone.children.length > 1), last = dirs.length - 1, p = new Vector3(), away = new Vector3(), near = new Vector3(), push = new Vector3(), d = new Vector3();
  if (last < 2) return;
  bones.forEach((bone, i) => {
    if (bone.mark.kind !== 'ball') return;
    const links = [i];
    while (bones[links[0]].parent >= 0 && !swivel[bones[links[0]].parent]) links.unshift(bones[links[0]].parent);
    const holder = bones[links[0]].parent, lengths = links.map(j => sticks[0][j].length), reach = lengths.reduce((sum, l) => sum + l, 0);
    if (holder >= 0 || dirs.some(frame => links.some(j => !frame[j]))) return; // (a chain on a marked head hangs from that head's own swing)
    const dt = times.slice(1).map((t, k) => (t - times[k]) / 1000), hand = makeHermiteTrack(sticks.map(frame => frame[links[0]].pivot), dt, looping ? last : 0);
    const radius = links.map(j => j === i ? bone.radius * (Number(bone.mark.size) || 1) : bones[j].linkRadius), root = new Vector3(), side = new Vector3(), still = reach / 1000;
    const spent = dirs.map(() => 0);
    for (let round = 0; round < DIP_ROUNDS * most / DIP_MOST; round++) {
      const turn = dirs.map(() => new Vector3());
      let dips = false;
      for (let k = 0; k < last; k++) {
        const steps = Math.max(1, Math.ceil(dt[k] * 240));
        for (let s = 0; s < steps; s++) {
          const f = s / steps;
          hand(k, f, root);
          p.copy(root); push.set(0, 0, 0);
          links.forEach((j, at) => {
            d.copy(dirs[k][j]).lerp(dirs[k + 1][j], f).normalize();
            p.addScaledVector(d, lengths[at]);
            const ball = j === i;
            if (!ball && at === 0 && links.length > 2) return;
            const carry = ball ? 1 : reach / Math.max(1e-6, p.distanceTo(root));
            const low = Math.min(floor + radius[at], root.z + reach * 0.95) - p.z;
            if (low > still) push.z = Math.max(push.z, low * carry);
            if (bodies) for (let c = 0; c < bodies[k].length; c++) {
              const a = bodies[k][c], b = bodies[k + 1][c];
              closestBetween(a, b, f, p, near);
              away.copy(p).sub(near);
              const far = away.length(), room = a.r + radius[at];
              if (far >= room - still || far < 1e-6) continue;
              side.copy(away.divideScalar(far)).multiplyScalar((room - far) * carry);
              const has = push.dot(away);
              if (has < (room - far) * carry) push.addScaledVector(away, (room - far) * carry - Math.max(0, has));
            }
          });
          if (push.length() < 2 * still) continue;
          dips = true;
          const both = (1 - f) * (1 - f) + f * f;
          for (const [key, w] of [[k, (1 - f) / both], [k + 1, f / both]]) if (w > 0) {
            side.copy(push).multiplyScalar(w);
            if (side.lengthSq() > turn[key].lengthSq()) turn[key].copy(side);
          }
        }
      }
      if (!dips) break;
      if (looping) (turn[0].lengthSq() > turn[last].lengthSq() ? turn[last] : turn[0]).copy(turn[0].lengthSq() > turn[last].lengthSq() ? turn[0] : turn[last]);
      const eased = turn.map((own, k) => {
        const best = own.clone();
        for (const [step, share] of [[-2, 0.3], [-1, 0.65], [1, 0.65], [2, 0.3]]) {
          const n = looping ? (k + step + 2 * last) % last : k + step;
          if (turn[n] && turn[n].length() * share > best.length()) best.copy(turn[n]).multiplyScalar(share);
        }
        return best;
      });
      eased.forEach((shift, k) => {
        if (shift.length() < 0.2 * still || !looping && (k === 0 || k === last)) return;
        p.set(0, 0, 0);
        links.forEach((j, at) => p.addScaledVector(dirs[k][j], lengths[at]));
        const was = p.clone().normalize(), limit = p.length() * (most - spent[k]), raw = shift.length();
        shift.addScaledVector(was, -shift.dot(was));
        const across = shift.length();
        if (across < 1e-6 || limit <= 0) return;
        const moved = Math.min(limit, raw * Math.min(2.2, raw / across));
        shift.multiplyScalar(moved / across);
        spent[k] += moved / p.length();
        const q = unitTurn(was, p.add(shift).normalize());
        for (const j of links) { dirs[k][j].applyQuaternion(q).normalize(); made[k][j].premultiply(q).normalize(); }
      });
    }
  });
}

const betweenA = new Vector3(), betweenB = new Vector3();
/** The point nearest to p on the middle line of a body stick, f of the way from where it is (a) to where it is next (b). */
function closestBetween(a, b, f, p, out) {
  betweenA.copy(a.a).lerp(b.a, f);
  betweenB.copy(a.b).lerp(b.b, f).sub(betweenA);
  const long = betweenB.lengthSq(), t = long > 1e-9 ? Math.max(0, Math.min(1, out.copy(p).sub(betweenA).dot(betweenB) / long)) : 0;
  return out.copy(betweenA).addScaledVector(betweenB, t);
}

/** The swing with each led chain turned, as it is, onto its way round, as firmly as it is held to it there. */
function ontoRoute(bones, ends, routes) {
  const none = new Quaternion();
  return ends.map((frame, k) => {
    const out = Object.assign(frame.map(p => p.clone()), { v: frame.v, pivots: frame.pivots.map(p => p.clone()), turn: frame.turn });
    bones.forEach((bone, i) => {
      if (bone.mark.kind !== 'ball' || !routes[i]) return;
      const links = [i];
      while (bones[links[0]].parent >= 0 && routes[bones[links[0]].parent] === routes[i]) links.unshift(bones[links[0]].parent);
      const root = frame.pivots[links[0]], q = none.clone().slerp(unitTurn(frame[i].clone().sub(root).normalize(), routes[i].dirs[k]), routes[i].weight[k]);
      for (const j of links) for (const p of [out[j], out.pivots[j]]) p.sub(root).applyQuaternion(q).add(root);
    });
    return out;
  });
}

/** One moment's pose with the chain hanging at rest from its holder, clear of the body and the ground. */
function settledHang(bones, pose, { bodies, floor }, k) {
  const [hang] = simulate(bones.map(bone => ({ ...bone, slack: 1 })), [pose, pose], [0, 1], false, { bodies: bodies && [bodies[k], bodies[k]], floor, flail: true });
  return pose.map((stick, i) => ({ pivot: hang.pivots[i].clone(), tip: hang[i].clone(), length: stick.length, rot: hang.turn[i].clone().multiply(stick.rot).normalize() }));
}

function swingPart(model, swing, context) {
  const { samples, frames, times, looping } = context;
  const bones = prepare(model, swingMarks(swing));
  if (!bones.length) return;
  const amount = Math.max(0, Number(swing.amount ?? SWING_DEFAULTS.amount));
  if (!amount) return;
  const { keep, sticks, own, loop, physics, body, run } = swungPart(model, bones, swing, context), ends = run();
  if (loop && !looping && !keep) ends[ends.length - 1] = Object.assign(ends[0].map(end => end.clone()), { pivots: ends[0].pivots, turn: ends[0].turn });
  const share = keep ? keepShare(times, PIN_IN, PIN_OUT) : () => 1;
  const swivel = bones.map(bone => bone.children.length > 1);
  const ballIndices = bones.map((bone, i) => bone.mark.kind === 'ball' ? i : -1).filter(i => i >= 0);
  const ballReach = (i, j) => (bones[i].radius * (Number(bones[i].mark.size) || 1) + bones[j].radius * (Number(bones[j].mark.size) || 1))
    * (1 - Math.max(0, Math.min(1, ((bones[i].mark.overlap ?? 0) + (bones[j].mark.overlap ?? 0)) / 2)));
  // First where each stick points: a swivel turned as the physics turned it, every other stick toward its
  // swung end (scaled cleanly by `amount` in direction space so Swing > 100 % never folds through a pivot).
  const from = new Vector3(), to = new Vector3(), refDir = new Vector3(), simDir = new Vector3();
  const dirs = [], made = [], span = times[times.length - 1] - times[0] || 1, last = frames.length - 1;
  frames.forEach((over, k) => {
    const tools = transferPoseTools(model, samples[k], over), blend = share(k), dir = [], rot = [];
    bones.forEach((bone, i) => {
      const matrix = tools.world(bone.id), animated = transferRotation(matrix);
      // (The physics turns it from the pose it follows; Swing and Keep my pose turn it from the reference.)
      if (swivel[i] && ends[k].turn) {
        const targetRot = ends[k].turn[i].clone().multiply(physics[k][i].rot).normalize();
        const baseRot = sticks[k][i].rot;
        let qOut = baseRot.clone().slerp(targetRot, Math.min(1, amount)).normalize();
        if (amount > 1) {
          const delta = targetRot.clone().multiply(baseRot.clone().invert()).normalize();
          const a = 2 * Math.acos(Math.min(1, Math.abs(delta.w)));
          if (a > 1e-4) {
            const ax = new Vector3(delta.x, delta.y, delta.z).normalize();
            qOut = new Quaternion().setFromAxisAngle(ax, Math.min(Math.PI * 0.9, a * amount)).multiply(baseRot).normalize();
          }
        }
        if (blend < 1) {
          const pinRot = ((times[k] - times[0]) * 2 < span ? own[0][i] : own[last][i]).rot;
          qOut = pinRot.clone().slerp(qOut, blend).normalize();
        }
        tools.setWorld(bone.id, qOut);
        return;
      }
      const reference = sticks[k][i];
      const pivot = bone.pivot.clone().applyMatrix4(matrix), tip = bone.tip.clone().applyMatrix4(matrix);
      from.copy(tip).sub(pivot);
      if (from.lengthSq() < 1e-12) return;
      // Simulated stick direction relative to the chain's exact simulated pivot at sample k.
      const simPivot = ends[k].pivots ? ends[k].pivots[i] : (bone.parent < 0 ? physics[k][i].pivot : swivel[bone.parent] ? pivot : ends[k][bone.parent]);
      refDir.copy(reference.tip).sub(reference.pivot);
      simDir.copy(ends[k][i]).sub(simPivot);
      if (simDir.lengthSq() < 1e-12) simDir.copy(refDir);
      if (refDir.lengthSq() < 1e-12) refDir.copy(simDir);
      // A flail's modelled pole is not a pose: Swing scales how far it swings from hanging.
      if (swing.flail) refDir.copy(HANG);
      let targetDir = amount === 1 ? simDir.clone().normalize() : turnToward(refDir.normalize(), simDir.normalize(), amount);
      // Keep my pose blends cleanly in direction space into the bones' own first/last pose.
      if (blend < 1) {
        const pin = (times[k] - times[0]) * 2 < span ? own[0][i] : own[last][i];
        const was = pin.tip.clone().sub(pin.pivot);
        if (was.lengthSq() > 1e-12) targetDir = turnToward(was.normalize(), targetDir, blend);
      }
      to.copy(targetDir).normalize();
      dir[i] = to.clone();
      rot[i] = unitTurn(from.normalize(), dir[i]).multiply(animated).normalize();
      tools.setWorld(bone.id, rot[i]);
    });
    // Exact world-space ball clearance polish: absorbs the tiny socket offset between the smoothed driving
    // anchor and the untouched animated parent pivot by turning each colliding ball's whole chain from its top
    // so balls never sink past Overlap and never kink off their link.
    if (ballIndices.length > 1 && amount >= 0.99 && blend > 0) {
      const pinFrame = (times[k] - times[0]) * 2 < span ? own[0] : own[last];
      const chainRootOf = i => { let j = i; while (bones[j].parent >= 0 && !swivel[bones[j].parent]) j = bones[j].parent; return j; };
      const ballTop = ballIndices.map(chainRootOf);
      for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        const pos = ballIndices.map(i => bones[i].tip.clone().applyMatrix4(tools.world(bones[i].id)));
        const push = ballIndices.map(() => new Vector3());
        for (let a = 0; a < ballIndices.length; a++) for (let b = a + 1; b < ballIndices.length; b++) {
          const i = ballIndices[a], j = ballIndices[b];
          let minD = ballReach(i, j) + 0.08;
          if (blend < 1) {
            const pinD = pinFrame[i].tip.distanceTo(pinFrame[j].tip);
            minD = Math.min(minD, pinD) + (minD - Math.min(minD, pinD)) * blend;
          }
          const d = pos[a].clone().sub(pos[b]), dist = d.length();
          if (dist >= minD || dist < 1e-6) continue;
          const gap = (minD - dist) * 0.7;
          d.divideScalar(dist);
          push[a].addScaledVector(d, gap);
          push[b].addScaledVector(d, -gap);
          moved = true;
        }
        if (!moved) break;
        ballIndices.forEach((i, idx) => {
          if (push[idx].lengthSq() < 1e-12) return;
          const top = ballTop[idx], rootPiv = bones[top].pivot.clone().applyMatrix4(tools.world(bones[top].id));
          from.copy(pos[idx]).sub(rootPiv);
          if (from.lengthSq() < 1e-12) return;
          const len = from.length(), u = from.clone().divideScalar(len), rawLen = push[idx].length();
          // Project push onto the chain's tangent plane and preserve its magnitude so turning around rootPiv
          // always delivers full lateral separation even when colliding balls are slightly staggered radially.
          push[idx].addScaledVector(u, -push[idx].dot(u));
          const perpLen = push[idx].length();
          if (perpLen > 1e-6) push[idx].multiplyScalar(Math.min(2.2, rawLen / perpLen));
          to.copy(from).add(push[idx]);
          if (to.lengthSq() < 1e-12) return;
          const q = unitTurn(u, to.normalize());
          for (let j = 0; j < bones.length; j++) if (!swivel[j] && chainRootOf(j) === top && dir[j] && rot[j]) {
            dir[j].applyQuaternion(q).normalize();
            rot[j].premultiply(q).normalize();
            tools.setWorld(bones[j].id, rot[j]);
          }
        });
      }
    }
    dirs.push(dir); made.push(rot);
  });
  if (swing.flail && ballIndices.length === 1) clearDips(bones, dirs, made, physics, body, times, looping, amount === 1 ? DIP_MOST : 3 * DIP_MOST);
  // Parallel-transport twist removal: carry each link/ball's orientation along its direction path with zero
  // axial spin; where start and end poses are pinned (Keep my pose or loop), carry backward too and blend.
  const pinned = keep || loop;
  const carry = (q, a, b) => q && a && b ? unitTurn(a, b).multiply(q).normalize() : null;
  const forward = [], back = [];
  for (let k = 0; k <= last; k++) forward.push(bones.map((_, i) => made[k][i] && (carry(forward[k - 1]?.[i], dirs[k - 1]?.[i], dirs[k][i]) || made[k][i].clone())));
  if (pinned) for (let k = last; k >= 0; k--) back[k] = bones.map((_, i) => made[k][i] && (k === last ? (keep ? made[last][i] : forward[0][i]).clone() : carry(back[k + 1][i], dirs[k + 1]?.[i], dirs[k][i]) || made[k][i].clone()));
  frames.forEach((over, k) => {
    const tools = transferPoseTools(model, samples[k], over), w = pinned ? ease((times[k] - times[0]) / span) : 0;
    bones.forEach((bone, i) => { if (forward[k][i]) tools.setWorld(bone.id, w > 0 ? forward[k][i].clone().slerp(back[k][i], w) : forward[k][i]); });
  });
}

/**
 * What the swing follows. Stiff chain off: the marked bones as animated. Stiff chain on (owner, 8 Dec:
 * "the pose it was before was the UNANIMATED pose of stand ready ... if I use that the path is correct",
 * "Stiff chain = geoset pose"): the marked bones without their own rotation keys, carried by the rest of
 * the body. With Keep my pose on a play-once animation the reference starts on the bones' own pose (a
 * hanging chain) and turns into the stiff one as the hand moves (owner: "he starts the movement the chain
 * is heavy - then he moves his hand thats when the chain becomes stiff"), over one chain length of the
 * chain end's travel; before the end it turns back the same way.
 */
function referenceSticks(model, bones, swing, { samples, frames, times, looping }) {
  const own = animatedSticks(model, bones, samples, frames);
  if (swing.stiff === false) return { sticks: own, own, loop: looping || samePose(own) };
  const stiffFrames = frames.map((over, k) => {
    const copy = new Map(over);
    for (const bone of bones) { const current = over.get(bone.id) || samples[k].local.get(bone.id); copy.set(bone.id, { t: current.t, r: new Quaternion(), s: current.s }); }
    return copy;
  });
  const stiff = animatedSticks(model, bones, samples, stiffFrames);
  const keep = !looping && swing.keepPose !== false;
  if (!keep) return { sticks: stiff, own, loop: looping || samePose(stiff) };
  // How far into the stiff reference each chain is at each sample, by its end's travel.
  const reach = [], ends = new Map();
  bones.forEach((bone, i) => {
    reach[i] = stiff[0][i].length + (bone.parent >= 0 ? reach[bone.parent] : 0);
    if (!ends.has(bone.top) || reach[i] > ends.get(bone.top).length) ends.set(bone.top, { i, length: reach[i] });
  });
  const grip = new Map();
  for (const top of new Set(bones.map(bone => bone.top))) {
    const { i, length } = ends.get(top), travel = [0];
    for (let k = 1; k < stiff.length; k++) travel.push(travel[k - 1] + stiff[k][i].tip.distanceTo(stiff[k - 1][i].tip));
    const total = travel.at(-1), size = Math.max(1, length);
    grip.set(top, travel.map(done => Math.min(ease(done / size), ease((total - done) / size))));
  }
  const sticks = frames.map((over, k) => {
    const mixed = new Map(over), mine = transferPoseTools(model, samples[k], over), held = transferPoseTools(model, samples[k], stiffFrames[k]), tools = transferPoseTools(model, samples[k], mixed);
    for (const bone of bones) tools.setWorld(bone.id, transferRotation(mine.world(bone.id)).slerp(transferRotation(held.world(bone.id)), grip.get(bone.top)[k]));
    return mixed;
  });
  const reference = animatedSticks(model, bones, samples, sticks);
  return { sticks: reference, own, loop: samePose(reference) };
}

const ease = f => { const c = Math.max(0, Math.min(1, f)); return c * c * (3 - 2 * c); };

/** For tests and reports: the swung ends of the marked bones without writing rotations. */
export function swingEnds(model, swing, { samples, frames, times, looping, rig = null, sequence = null }) {
  const context = { samples, frames, times, looping, rig, sequence }, all = { ids: [], radius: [], animated: frames.map(() => []), reference: frames.map(() => []), ends: frames.map(() => []) };
  for (const part of swingParts(model, swing, context)) {
    const bones = prepare(model, swingMarks(part)), { own, physics, run } = swungPart(model, bones, part, context), ends = run();
    all.ids.push(...bones.map(bone => bone.id));
    all.radius.push(...bones.map(bone => bone.radius));
    frames.forEach((_, k) => { all.animated[k].push(...own[k]); all.reference[k].push(...physics[k]); all.ends[k].push(...ends[k]); });
  }
  return all;
}

/**
 * The body the balls stay out of, at each sample: round sticks (capsules) through the trunk, across the
 * shoulders and down each leg, as thick as the skin around them. The floor is the ground the feet stand on.
 * Only for a rig with a trunk; nothing for a model Tune cannot read as a body.
 */
function bodyOf(model, rig, samples, frames) {
  const parts = rig?.parts;
  if (!parts?.hips || !parts?.chest) return { bodies: null, floor: null };
  const nodes = new Map(allNodes(model).map(node => [node.ObjectId, node])), skin = skinOf(model), pivot = id => new Vector3().fromArray(nodePivot(model, nodes.get(id), id));
  const pairs = [], add = (a, b) => { if (a != null && b != null && a !== b && nodes.has(a) && nodes.has(b)) pairs.push([a, b]); };
  add(parts.hips.marker, parts.chest.marker);
  if (parts.head) add(parts.chest.marker, parts.head.marker);
  if (parts.armL?.joints?.length && parts.armR?.joints?.length) add(parts.armL.joints[0], parts.armR.joints[0]);
  const legs = Object.values(parts).filter(part => part.limbKind === 'leg');
  for (const leg of legs) { add(parts.hips.marker, leg.joints[0]); leg.joints.forEach((id, i) => add(id, leg.joints[i + 1])); }
  // Thickness: the middle distance of the first bone's own skin from its stick, in the bind pose.
  const sticks = pairs.map(([a, b]) => {
    const pa = pivot(a), pb = pivot(b), ab = pb.clone().sub(pa), length = ab.lengthSq();
    const far = (skin.get(a) || []).map(p => { const t = length > 1e-9 ? Math.max(0, Math.min(1, p.clone().sub(pa).dot(ab) / length)) : 0; return p.distanceTo(pa.clone().addScaledVector(ab, t)); }).sort((x, y) => x - y);
    return { a, b, r: far.length ? far[Math.floor(far.length / 2)] : 0 };
  }).filter(stick => stick.r > 1);
  if (!sticks.length) return { bodies: null, floor: null };
  let floor = 0;
  const bodies = samples.map((sample, k) => {
    const { world } = transferPoseTools(model, sample, frames[k]);
    for (const leg of legs) floor = Math.min(floor, pivot(leg.marker).applyMatrix4(world(leg.marker)).z);
    return sticks.map(stick => ({ a: pivot(stick.a).applyMatrix4(world(stick.a)), b: pivot(stick.b).applyMatrix4(world(stick.b)), r: stick.r }));
  });
  return { bodies, floor: legs.length ? floor : null };
}

/**
 * The body a flail stays out of, read from the mesh itself, so it works for any build and any mount: one round stick
 * (capsule) per skinned bone along its skin's longest way, as thick as most of that skin. Left out: meshes not shown in
 * this animation (gore, backgrounds), see-through and glowing ones, the flail with all it carries, and what holds it
 * (the whole arm when the rig knows it). The ground is always there.
 */
function meshBody(model, rig, sequence, bones, samples, frames) {
  const nodes = new Map(allNodes(model).map(node => [node.ObjectId, node])), parts = Object.values(rig?.parts || {});
  const above = id => { const list = []; for (let p = nodes.get(id)?.Parent; p != null && p >= 0 && !list.includes(p); p = nodes.get(p)?.Parent) list.push(p); return list; };
  const left = new Set(bones.map(bone => bone.id)), trunk = new Set(parts.filter(part => part.kind === 'trunk').flatMap(part => part.joints));
  for (const bone of bones) if (bone.parent < 0 && bone.node != null) {
    const holders = [bone.node, ...above(bone.node)], arm = parts.find(part => part.limbKind === 'arm' && part.joints.some(id => holders.includes(id)));
    if (arm) arm.joints.forEach(id => left.add(id));
    else if (!trunk.has(bone.node)) left.add(bone.node);
  }
  for (const id of nodes.keys()) if (above(id).some(p => left.has(p))) left.add(id);
  const skin = new Map(), shown = model.Sequences?.[sequence];
  (model.Geosets || []).forEach((geoset, index) => {
    const alpha = geosetAlphaTrack(model, index), layers = geosetMaterialLayers(model, geoset);
    if (shown && !isGlobalTrack(alpha, model) && !geosetVisibleIn(model, alpha, shown)) return;
    if (!layers.length || layers[0].FilterMode >= 2 || layers.every(layer => model.Textures?.[layer.TextureID]?.ReplaceableId === 2)) return;
    (geoset.VertexGroup || []).forEach((group, v) => {
      const ids = [...(geoset.Groups[group] || [])];
      if (!ids.length || ids.some(id => left.has(id))) return;
      (skin.get(ids[0]) || skin.set(ids[0], []).get(ids[0])).push(new Vector3().fromArray(geoset.Vertices, v * 3));
    });
  });
  const tall = Math.max(1, ...[...skin.values()].flat().map(p => p.z)), capsules = [];
  for (const [id, points] of skin) {
    const capsule = points.length >= 4 && nodes.has(id) && skinCapsule(points);
    if (capsule && capsule.r > tall * 0.01) capsules.push({ id, ...capsule });
  }
  let floor = 0;
  const legs = parts.filter(part => part.limbKind === 'leg'), foot = leg => new Vector3().fromArray(nodePivot(model, nodes.get(leg.marker), leg.marker));
  const bodies = samples.map((sample, k) => {
    const { world } = transferPoseTools(model, sample, frames[k]);
    for (const leg of legs) if (nodes.has(leg.marker)) floor = Math.min(floor, foot(leg).applyMatrix4(world(leg.marker)).z);
    return capsules.map(({ id, a, b, r }) => ({ a: a.clone().applyMatrix4(world(id)), b: b.clone().applyMatrix4(world(id)), r }));
  });
  return { bodies: capsules.length ? bodies : null, floor };
}

/** The round stick that fills a bone's skin: along its longest way, SKIN_FULL of the points inside its thickness. */
function skinCapsule(points) {
  const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length), d = new Vector3();
  let axis = new Vector3(1, 0.7, 0.4).normalize();
  for (let pass = 0; pass < 30; pass++) {
    const next = new Vector3();
    for (const p of points) { d.copy(p).sub(middle); next.addScaledVector(d, d.dot(axis)); }
    if (next.lengthSq() < 1e-9) break;
    axis = next.normalize();
  }
  const along = points.map(p => d.copy(p).sub(middle).dot(axis));
  const out = points.map((p, k) => d.copy(p).sub(middle).addScaledVector(axis, -along[k]).length()).sort((x, y) => x - y);
  const r = out[Math.floor((out.length - 1) * SKIN_FULL)], low = Math.min(...along), high = Math.max(...along), half = Math.max(0, (high - low) / 2 - r);
  return { a: middle.clone().addScaledVector(axis, (low + high) / 2 - half), b: middle.clone().addScaledVector(axis, (low + high) / 2 + half), r };
}

// Directions the ball can take around the hand, evenly spread.
const ROUTE_DIRS = (() => {
  const count = 162, list = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) { const z = 1 - 2 * (i + 0.5) / count, r = Math.sqrt(1 - z * z); list.push(new Vector3(Math.cos(golden * i) * r, Math.sin(golden * i) * r, z)); }
  return list;
})();

/**
 * One way round the body for a whole clip. The ball is thought of on a sphere around the hand (the chain stretched), where
 * at each moment the body and the ground block some directions. `free` is the swing without a body: if it is never
 * blocked there is nothing to do. Otherwise the cheapest path through all moments is searched: near the free swing, turning
 * the same way, without sudden turns, and not through the body, also between two moments. Because the whole clip is weighed
 * at once, the side is chosen once and the ball leaves its way early instead of dodging.
 */
function findRoute(hand, free, bodies, { reach, spots, floor, times, looping }) {
  const count = hand.length, caps = bodies.map((list, k) => Float64Array.from(list.flatMap(c => [c.a.x, c.a.y, c.a.z, c.b.x, c.b.y, c.b.z, c.r])));
  const ball = spots.at(-1).r, held = new Float64Array(caps[0].length / 7), here = new Float64Array(caps[0].length);
  // Room left around the stretched chain pointing along u: negative inside the body or the ground.
  const gap = (list, o, px, py, pz) => {
    const ax = list[o], ay = list[o + 1], az = list[o + 2], bx = list[o + 3] - ax, by = list[o + 4] - ay, bz = list[o + 5] - az, l = bx * bx + by * by + bz * bz;
    const t = l > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / l)) : 0;
    return Math.hypot(px - ax - bx * t, py - ay - by * t, pz - az - bz * t);
  };
  const place = (f, k) => { // the body and the hand between moment k and the next
    const a = caps[k], b = caps[Math.min(count - 1, k + 1)], p = hand[k], q = hand[Math.min(count - 1, k + 1)];
    for (let i = 0; i < here.length; i++) here[i] = a[i] + (b[i] - a[i]) * f;
    here.x = p.x + (q.x - p.x) * f; here.y = p.y + (q.y - p.y) * f; here.z = p.z + (q.z - p.z) * f;
    for (let c = 0, o = 0; o < here.length; o += 7, c++) held[c] = gap(here, o, here.x, here.y, here.z);
  };
  const clear = (ux, uy, uz) => {
    let least = Infinity;
    for (const { s, r } of spots) {
      const px = here.x + ux * s, py = here.y + uy * s, pz = here.z + uz * s;
      least = Math.min(least, pz - Math.min(floor + r, here.z + s * 0.95));
      for (let c = 0, o = 0; o < here.length; o += 7, c++) {
        if (held[c] - here[o + 6] > s + r) continue;
        least = Math.min(least, gap(here, o, px, py, pz) - Math.min(here[o + 6] + r, 0.95 * (held[c] + s)));
      }
    }
    return least;
  };
  const between = new Vector3();
  const clearBetween = (k, a, b, angle) => { // the least room on the way from a (moment k) to b (the next)
    const steps = Math.min(6, Math.floor(angle / 0.2) + 1);
    let least = Infinity;
    for (let s = 1; s <= steps; s++) { const f = s / (steps + 1); between.copy(a).lerp(b, f).normalize(); place(f, k); least = Math.min(least, clear(between.x, between.y, between.z)); }
    return least;
  };
  const blocked = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    place(0, k);
    blocked[k] = Math.max(blocked[k], -clear(free[k].x, free[k].y, free[k].z));
    if (k + 1 < count) { const b = -clearBetween(k, free[k], free[k + 1], free[k].angleTo(free[k + 1])); blocked[k] = Math.max(blocked[k], b); blocked[k + 1] = Math.max(blocked[k + 1], b); }
  }
  // A landing that whips round to its last pose (the swing ended on the wrong side of the body or the arm), and anywhere
  // a jump to the other side: turns faster than the hand drives them.
  let snap = 0;
  const snaps = new Float64Array(count);
  if (!looping) for (let k = 1; k < count; k++) {
    const angle = free[k].angleTo(free[k - 1]), rate = angle * 33.3 / Math.max(1, times[k] - times[k - 1]);
    if (rate < (times[k] - times[0] > ROUTE_LAND * (times[count - 1] - times[0]) ? ROUTE_SNAP : ROUTE_JUMP) || angle * reach < 2 * hand[k].distanceTo(hand[k - 1])) continue;
    snaps[k] = snaps[k - 1] = 1;
    snap = Math.max(snap, rate);
  }
  const graze = ball * ROUTE_GRAZE, depth = Math.max(0, ...blocked), trouble = (depth <= graze ? 0 : 2 * depth / ball) + snap;
  if (!trouble) return { trouble };
  // How near each moment is to a blocked one: the route may leave the free swing there, and is held to it elsewhere.
  const nearTo = (moments, ease) => times.map(t => {
    let most = 0;
    for (let j = 0; j < count; j++) if (moments(j)) {
      let apart = Math.abs(times[j] - t);
      if (looping) apart = Math.min(apart, times[count - 1] - times[0] - apart);
      most = Math.max(most, Math.exp(-((apart / ease) ** 2) / 2));
    }
    return most;
  });
  const share = nearTo(j => blocked[j] > graze, ROUTE_EASE), loose = nearTo(j => snaps[j], ROUTE_BRAKE).map(v => (1 - v) ** 2);
  // Cheapest path, moment by moment, over all directions (dynamic programming).
  const size = ROUTE_DIRS.length, margin = reach * 0.03, cameFrom = [];
  const squeeze = room => room < 0 ? 60 + 60 * (room / ball) ** 2 : room < margin ? 2 * (1 - room / margin) ** 2 : 0;
  const turns = routeTurns(), pinned = k => !looping && (k === 0 || k === count - 1);
  // The room on the way between two moments, at three points of it.
  const halves = routeBetween(), rooms = [0, 1, 2].map(() => []);
  for (let k = 0; k + 1 < count; k++) for (let s = 0; s < 3; s++) {
    place((s + 1) / 4, k);
    rooms[s].push(Float64Array.from(ROUTE_DIRS, u => squeeze(clear(u.x, u.y, u.z))));
  }
  let before = null;
  const cross = new Vector3(), step = new Vector3(), carried = new Quaternion();
  for (let k = 0; k < count; k++) {
    place(0, k);
    const own = new Float64Array(size), now = new Float64Array(size).fill(Infinity), from = new Int16Array(size).fill(-1);
    for (let j = 0; j < size; j++) {
      const u = ROUTE_DIRS[j], off = u.angleTo(free[k]);
      own[j] = squeeze(clear(u.x, u.y, u.z)) + (1 + 2 * (1 - share[k])) * loose[k] * off * off + (pinned(k) ? 40 * off * off : 0);
    }
    if (!before) own.forEach((c, j) => { now[j] = c; });
    else {
      // The ball keeps the turn the free swing had here (less and less of it where that only whips round at the end).
      const wish = free[k - 1].angleTo(free[k]), keeps = wish * loose[k], allow = Math.max(0.2, wish * 1.15);
      cross.crossVectors(free[k - 1], free[k]);
      carried.identity();
      if (cross.lengthSq() > 1e-8) carried.setFromAxisAngle(cross.normalize(), keeps);
      for (let i = 0; i < size; i++) {
        if (before[i] === Infinity) continue;
        step.copy(ROUTE_DIRS[i]).applyQuaternion(carried);
        for (let j = 0; j < size; j++) {
          const u = ROUTE_DIRS[j], angle = turns[i * size + j];
          let total = before[i] + own[j] + ROUTE_TURN * 2 * (1 - step.x * u.x - step.y * u.y - step.z * u.z) + 22 * Math.max(0, angle - allow) ** 2;
          for (let s = 0; s < 3 && total < now[j]; s++) total += rooms[s][k - 1][halves[s][i * size + j]] / 3;
          if (total < now[j]) { now[j] = total; from[j] = i; }
        }
      }
    }
    before = now;
    cameFrom.push(from);
  }
  let pick = 0;
  for (let j = 1; j < size; j++) if (before[j] < before[pick]) pick = j;
  const dirs = new Array(count);
  for (let k = count - 1; k >= 0; k--) { dirs[k] = ROUTE_DIRS[pick].clone(); pick = cameFrom[k][pick]; }
  // Round off the steps of the search: toward the free swing where that is clear, toward both neighbours, off the body.
  const away = new Vector3(), side = new Vector3(), other = new Vector3(), last = count - 1;
  for (let pass = 0; pass < 24; pass++) {
    const next = dirs.map((dir, k) => {
      if (!looping && (k === 0 || k === last)) return free[k].clone();
      const prev = dirs[looping ? (k - 1 + last) % last : k - 1], after = dirs[looping ? (k + 1) % last : k + 1];
      const goal = dir.clone().multiplyScalar(0.35).addScaledVector(prev, 0.2).addScaledVector(after, 0.2).addScaledVector(free[k], 0.25 * loose[k]).normalize();
      place(0, k);
      const room = clear(goal.x, goal.y, goal.z);
      if (room < margin) {
        side.set(Math.abs(goal.x) < 0.8 ? 1 : 0, Math.abs(goal.x) < 0.8 ? 0 : 1, 0).cross(goal).normalize();
        other.crossVectors(goal, side);
        const along = axis => { const at = s => { away.copy(goal).addScaledVector(axis, s).normalize(); return clear(away.x, away.y, away.z); }; return at(0.04) - at(-0.04); };
        const a = along(side), b = along(other), steep = Math.hypot(a, b);
        if (steep > 1e-6) goal.addScaledVector(side, a / steep * Math.min(0.22, (margin - room) / reach * 1.3)).addScaledVector(other, b / steep * Math.min(0.22, (margin - room) / reach * 1.3)).normalize();
      }
      return goal;
    });
    if (looping) next[last] = next[0].clone();
    next.forEach((dir, k) => dirs[k].copy(dir));
  }
  // Played once, it comes to rest on its last pose instead of arriving at full turn.
  if (!looping) dirs.forEach((dir, k) => {
    const left = Math.min(1, (times[last] - times[k]) / ROUTE_REST);
    if (left < 1) dir.lerp(dirs[last], (1 - left) ** 2).normalize();
  });
  return { trouble, dirs, weight: routeHold(dirs, free, loose, times, looping) };
}

/** How firmly the swing is held to the route: where the two part, eased in and out. */
function routeHold(dirs, free, loose, times, looping) {
  const last = dirs.length - 1, apart = dirs.map((dir, k) => loose[k] < 0.5 ? 1 : Math.max(0, Math.min(1, (dir.angleTo(free[k]) - 0.1) / 0.35)));
  return Float64Array.from(apart, (_, k) => {
    let most = 0;
    for (let j = k - 3; j <= k + 3; j++) { const i = looping ? (j + 2 * last) % last : j; if (i >= 0 && i <= last) most = Math.max(most, apart[i] * (1 - Math.abs(j - k) / 4)); }
    return most;
  });
}

let betweenTable = null;
/** The direction a quarter, half and three quarters of the way between every two route directions. */
function routeBetween() {
  const size = ROUTE_DIRS.length, p = new Vector3();
  return betweenTable ||= [0.25, 0.5, 0.75].map(f => {
    const table = new Int16Array(size * size);
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      p.copy(ROUTE_DIRS[i]).lerp(ROUTE_DIRS[j], f);
      let most = -Infinity;
      for (let m = 0; m < size; m++) { const d = p.dot(ROUTE_DIRS[m]); if (d > most) { most = d; table[i * size + j] = m; } }
    }
    return table;
  });
}

let turnTable = null;
/** The angle between every two route directions. */
function routeTurns() {
  if (!turnTable) { turnTable = new Float32Array(ROUTE_DIRS.length ** 2); ROUTE_DIRS.forEach((a, i) => ROUTE_DIRS.forEach((b, j) => { turnTable[i * ROUTE_DIRS.length + j] = a.angleTo(b); })); }
  return turnTable;
}

/** Keep my pose: how much of the swing plays at sample k: none on the first and last pose, all of it
 * from `blend` of the animation in to `blend` before the end, eased in and out. */
function keepShare(times, blend, out = blend) {
  const span = times[times.length - 1] - times[0] || 1;
  return k => { const f = (times[k] - times[0]) / span; return ease(Math.min(f / blend, (1 - f) / out)); };
}

/** The marked bones stand exactly where they started at the end: every pivot and end within `near` units. */
function samePose(sticks, near = 0.1) {
  const first = sticks[0], last = sticks[sticks.length - 1];
  return sticks.length > 2 && first.every((stick, i) => stick.pivot.distanceTo(last[i].pivot) < near && stick.tip.distanceTo(last[i].tip) < near);
}
