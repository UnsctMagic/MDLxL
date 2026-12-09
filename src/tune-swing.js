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
const DRAG_BALL = 0.00030, DRAG_CHAIN_LOADED = 0.00036, DRAG_CLOTH = 0.0012;
const FRICTION_BALL = 0.42, FRICTION_CHAIN_LOADED = 0.52, FRICTION_CLOTH = 1.25;
const LINK_FRICTION = 95; // per second: transverse hinge friction between adjacent chain links
// Balls of one head keep to their lanes (perpendicular to the actual swing axis); a swivel turns at most
// SWIVEL degrees from its animated pose, easing over SWIVEL_EASE seconds; a link bends at most BEND_LINK
// from the one above, a ball's link BEND_BALL (with soft non-elastic straightening on heavy-ball chains
// above SOFT_BEND so steel chains stay taut while weightless capes/skirts flow freely). Slack below 100 %
// pulls a link toward the followed pose with a critically damped spring (HOLD, per s²).
const LANE = 26, LANE_AXIAL = 12, LANE_CALM = 3.0, SWIVEL = 84, SWIVEL_EASE = 0.036;
const BEND_LINK = 48, BEND_BALL = 36, SOFT_BEND = 14, HOLD = (2 * Math.PI / 0.14) ** 2;
const BODY_BALL_SCALE = 0.72, BALL_CUSHION = 0.10;
// Substepped XPBD: SUBSTEP ms steps, ITERATIONS alternating distance sweeps + LRA tether. Settle
// SETTLE ms (with SETTLE_CALM friction) before an animation that does not start on its own pose.
// Keep my pose: calmer from CALM_FROM, guided onto the moving last pose from GUIDE_FROM with critical
// damping. Loops: warm rounds, then guided smoothly onto the previous round's natural trajectory so the
// end runs on into the start without fighting the motion.
const SUBSTEP = 1, ITERATIONS = 16, SETTLE = 1200, SETTLE_CALM = 3.5;
const ANCHOR_SMOOTH_MS = 26; // zero-phase time-domain smoothing of driving anchor (body bones stay untouched)
const CALM = 6.0, CALM_FROM = 0.46, GUIDE_FROM = 0.48, GUIDE_PULL = 520, GUIDE_CALM = 46;
const LOOP_WARM = 5, LOOP_GUIDE_FROM = 0.5, LOOP_GUIDE_PULL = 320, LOOP_GUIDE_CALM = 36;
const PIN_IN = 0.03, PIN_OUT = 0.06;
const radians = Math.PI / 180;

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
function simulate(bones, sticks, times, looping, { start = null, end = null, keep = false, bodies = null, floor = null } = {}) {
  const n = bones.length, count = sticks.length, span = times[count - 1] - times[0];
  const period = looping && count > 2 ? count - 1 : 0;
  const at = k => period ? ((k % period) + period) % period : Math.max(0, Math.min(count - 1, k));
  const swivel = bones.map(bone => bone.children.length > 1);
  const isBall = bones.map(bone => bone.mark.kind === 'ball');
  const hasBall = bones.map(bone => bone.hasBallBelow);
  const mass = bones.map(bone => isBall[bones.indexOf(bone)] ? Math.max(1, Number(bone.mark.weight) || 1) : 1);
  const invMass = mass.map(m => 1 / m);
  const ballSize = bones.map((bone, i) => isBall[i] ? bone.radius * (Number(bone.mark.size) || 1) : bone.linkRadius);
  const bodyClear = bones.map((bone, i) => isBall[i] ? ballSize[i] * BODY_BALL_SCALE : bone.linkRadius);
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
    return bone.parent < 0 ? smoothPoints(raw, times, period, ANCHOR_SMOOTH_MS) : raw;
  });
  const pivotTracks = bones.map((_, i) => makeHermiteTrack(simPivots[i], segDt, period));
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
    body: bodies ? bodies[0].map(c => ({ a: new Vector3(), b: new Vector3(), r: c.r })) : [],
  };
  const evalRef = (k, f) => {
    const k0 = at(k), k1 = at(k + 1);
    for (let i = 0; i < n; i++) {
      pivotTracks[i](k0, f, refBuf.pivot[i]);
      tipTracks[i](k0, f, refBuf.tip[i]);
      refBuf.L[i] = sticks[k0][i].length + (sticks[k1][i].length - sticks[k0][i].length) * f;
      if (swivel[i]) refBuf.rot[i].copy(swivelRots[i][k0]).slerp(swivelRots[i][k1], f).normalize();
    }
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      let sum = 0;
      for (const j of chainAncestors[i]) sum += refBuf.L[j];
      refBuf.maxReach[i] = sum;
    }
    if (bodies) {
      const b0 = bodies[k0], b1 = bodies[k1];
      for (let j = 0; j < b0.length; j++) {
        refBuf.body[j].a.copy(b0[j].a).lerp(b1[j].a, f);
        refBuf.body[j].b.copy(b0[j].b).lerp(b1[j].b, f);
      }
    }
    return refBuf;
  };

  // Precompute which body capsules each bone is already clear of in the reference pose (per sample).
  const bodyActive = bodies ? sticks.map((frame, k) => bones.map((_, i) => bodies[k].map(c => {
    const ab = c.b.clone().sub(c.a), len = ab.lengthSq();
    const s = len > 1e-9 ? Math.max(0, Math.min(1, frame[i].tip.clone().sub(c.a).dot(ab) / len)) : 0;
    return c.a.clone().addScaledVector(ab, s).distanceTo(frame[i].tip) >= c.r + bodyClear[i];
  }))) : null;

  const x = bones.map(() => new Vector3()), v = bones.map(() => new Vector3());
  const before = bones.map(() => new Vector3());
  const turn = bones.map(() => new Quaternion()), lastRot = bones.map(() => null), lastSwivelAxis = bones.map(() => new Vector3(0, 1, 0));
  const P = bones.map(() => new Vector3()), Pv = bones.map(() => new Vector3()), lastP = bones.map(() => null);
  const rTipV = bones.map(() => new Vector3()), lastRTip = bones.map(() => null);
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
    }
  };

  const swivels = (r, h, guide = 0, targetTurn = null) => {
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
      if (angle > SWIVEL * radians) goal.copy(new Quaternion().slerp(goal, SWIVEL * radians / angle));
      let goalWorld = goal.multiply(r.rot[s]).normalize();
      if (guide > 0) {
        if (targetTurn?.[s]) goalWorld.slerp(targetTurn[s].clone().multiply(r.rot[s]).normalize(), guide);
        else if (end) goalWorld.slerp(end[s].rot, guide);
      }
      const prevWorld = turn[s].clone().multiply(lastRot[s] || r.rot[s]).normalize();
      const world = prevWorld.slerp(goalWorld, 1 - Math.exp(-h / SWIVEL_EASE)).normalize();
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
  const closestOnSeg = (c, pt, out) => {
    tmp4.copy(c.b).sub(c.a);
    const len = tmp4.lengthSq();
    const s = len > 1e-9 ? Math.max(0, Math.min(1, tmp3.copy(pt).sub(c.a).dot(tmp4) / len)) : 0;
    return out.copy(c.a).addScaledVector(tmp4, s);
  };

  const solveLink = (r, i) => {
    if (swivel[i]) return;
    const holder = bones[i].parent, free = holder >= 0 && !swivel[holder];
    const pivot = holder < 0 || swivel[holder] ? P[i] : x[holder];
    const d = tmp.copy(x[i]).sub(pivot), size = d.length();
    if (size < 1e-9) return;
    const wi = invMass[i], wp = free ? invMass[holder] : 0;
    const c = (size - r.L[i]) / (wi + wp);
    d.divideScalar(size);
    x[i].addScaledVector(d, -wi * c);
    if (free) x[holder].addScaledVector(d, wp * c);
  };

  const solveLRA = (r, i) => {
    if (swivel[i] || i === chainTop[i]) return;
    const rootP = P[chainTop[i]];
    const d = tmp.copy(x[i]).sub(rootP), dist = d.length(), maxR = r.maxReach[i];
    if (dist > maxR && dist > 1e-9) x[i].copy(rootP).addScaledVector(d, maxR / dist);
  };

  const solveLengthSweeps = (r, passes) => {
    for (let it = 0; it < passes; it++) {
      if ((it & 1) === 0) {
        for (let i = 0; i < n; i++) { solveLRA(r, i); solveLink(r, i); }
      } else {
        for (let i = n - 1; i >= 0; i--) { solveLink(r, i); solveLRA(r, i); }
      }
    }
  };

  const tensionShare = bones.map((bone, i) => {
    if (!hasBall[i]) return 0;
    const refBelow = isBall[i] ? bone.weight : bone.below - bone.weight;
    return Math.max(0, Math.min(1, (refBelow - 1) / (refBelow + 3)));
  });

  const solveBend = (r, i, strength) => {
    const holder = bones[i].parent;
    if (swivel[i] || holder < 0 || swivel[holder]) return;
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
    // Non-elastic post-velocity straightening on chains carrying a heavy ball: keeps steel chains taut
    // without adding kinetic energy, while leaving weightless capes/skirts (tensionShare = 0) completely free.
    const tShare = tensionShare[i] * (1 - 0.5 * guideAmt);
    const soft = SOFT_BEND * radians;
    if (tShare > 0.05 && angle > soft) {
      const relax = tShare * 0.06 * ((angle - soft) / Math.max(1e-4, limit - soft));
      const dir = turnToward(up.normalize(), seg.clone().normalize(), (soft + (angle - soft) * (1 - relax)) / angle);
      x[i].copy(pivot).addScaledVector(dir, seg.length());
    }
  };

  const bodyRoomOf = (c, i) => {
    const full = c.r + bodyClear[i];
    if (!end || guideAmt <= 0) return full;
    return full * (1 - 0.5 * guideAmt * guideAmt * guideAmt);
  };

  const floorOf = i => {
    if (floor == null) return -Infinity;
    const full = groundClear[i];
    if (!endFloorClear || guideAmt <= 0) return floor + full;
    const target = Math.min(full, endFloorClear[i]);
    return floor + full + (target - full) * (guideAmt * guideAmt);
  };

  const solveCollisions = (r, capMask, doLinks) => {
    for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
      const i = balls[a], j = balls[b], reach = reachOf(i, j);
      const gap = reach - x[i].distanceTo(x[j]);
      if (gap <= 0) continue;
      if (!sideOf(r, i, j, tmp)) continue;
      const wi = invMass[i] / (invMass[i] + invMass[j]), wj = 1 - wi;
      x[i].addScaledVector(tmp, gap * wi);
      x[j].addScaledVector(tmp, -gap * wj);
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
        if (x[i].z < minZ) x[i].z = minZ;
      }
      if (capMask) {
        const mask = capMask[i];
        for (let cIdx = 0; cIdx < r.body.length; cIdx++) {
          if (!mask[cIdx]) continue;
          const c = r.body[cIdx], near = closestOnSeg(c, x[i], tmp2);
          const d = tmp.copy(x[i]).sub(near), dist = d.length(), room = bodyRoomOf(c, i);
          if (dist < room && dist > 1e-6) x[i].copy(near).addScaledVector(d, room / dist);
        }
      }
    }
  };

  // Scratch vectors for lane math & target tracking
  const laneMid = new Vector3(), laneMidRef = new Vector3(), laneMidV = new Vector3();
  const laneRoot = new Vector3(), laneRefRoot = new Vector3(), laneAxis = new Vector3(), laneRefAxis = new Vector3();
  const capNear = new Vector3();

  const step = (r, h, calm, guide, target, targetV, targetTurn, capMask) => {
    guideAmt = guide;
    swivels(r, h, guide, targetTurn);
    pivots(r, h);

    // 1. External forces: gravity, realistic drag/friction, critically-damped Slack, and moving-target Guide.
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      const speed = v[i].length(), ball = isBall[i], loaded = hasBall[i];
      const drag = ball ? DRAG_BALL : loaded ? DRAG_CHAIN_LOADED : DRAG_CLOTH;
      const fric = ball ? FRICTION_BALL : loaded ? FRICTION_CHAIN_LOADED : FRICTION_CLOTH;
      const a = tmp.set(0, 0, -GRAVITY).addScaledVector(v[i], -drag * speed - fric - calm);
      // Scale-aware angular damping for standalone short pendulums (no chain above or below) so small
      // charms, earrings or lone balls don't spin violently when their rigid parent whips.
      if (bones[i].parent < 0 && bones[i].children.length === 0 && r.L[i] > 1e-3) {
        tmp2.copy(v[i]).sub(Pv[i]);
        const relSp = tmp2.length();
        const shortScale = Math.max(0, 1 - r.L[i] / 40);
        if (shortScale > 0) a.addScaledVector(tmp2, -(2.5 + 0.018 * relSp / Math.max(6, r.L[i])) * shortScale);
      }
      const stiff = 1 - bones[i].slack;
      if (stiff > 0) {
        const kHold = stiff * stiff * HOLD, cHold = 1.6 * Math.sqrt(kHold);
        const refPos = tmp2.copy(r.tip[i]).sub(r.pivot[i]);
        if (refPos.lengthSq() > 1e-9) {
          refPos.setLength(r.L[i]).add(P[i]);
          a.addScaledVector(refPos.sub(x[i]), kHold).addScaledVector(tmp3.copy(rTipV[i]).sub(v[i]), cHold);
        }
      }
      if (guide > 0 && target) {
        // Intermediate links carrying a heavy ball follow the guided ball naturally rather than kinking ahead of it.
        const gScale = !ball && loaded && end ? 0.35 : 1;
        const kG = (end ? GUIDE_PULL : LOOP_GUIDE_PULL) * guide * gScale;
        const cG = (end ? GUIDE_CALM : LOOP_GUIDE_CALM) * guide * gScale;
        a.addScaledVector(tmp2.copy(target[i]).sub(x[i]), kG);
        if (targetV) a.addScaledVector(tmp2.copy(targetV[i]).sub(v[i]), cG);
        else a.addScaledVector(tmp2.copy(Pv[topOf(i)]).sub(v[i]), cG);
      }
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
      // Deadlock-breaking orbit during Keep my pose landing: if sibling balls swapped sides during the swing,
      // latch a consistent orbit direction around the pull axis so they untwist smoothly around each other.
      let needSwirl = false;
      if (guide > 0.03 && end && target && hasAxis) {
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
      for (const i of lane) {
        const off = tmp.copy(r.tip[i]).sub(laneMidRef);
        if (qLane) off.applyQuaternion(qLane);
        const rel = tmp2.copy(x[i]).sub(laneMid);
        if (hasAxis) {
          const offDot = off.dot(laneAxis), relDot = rel.dot(laneAxis);
          off.addScaledVector(laneAxis, -offDot);
          const relPerp = tmp3.copy(rel).addScaledVector(laneAxis, -relDot);
          v[i].addScaledVector(off.sub(relPerp), laneScale * h);
          v[i].addScaledVector(laneAxis, -relDot * LANE_AXIAL * (1 - guide) * h);
          if (needSwirl && relPerp.lengthSq() > 1) {
            tmp.crossVectors(laneAxis, relPerp).normalize();
            v[i].addScaledVector(tmp, laneSwirl[li] * 1800 * Math.max(0.25, guide) * h);
          }
        } else {
          v[i].addScaledVector(off.sub(rel), laneScale * h);
        }
        v[i].addScaledVector(tmp3.copy(v[i]).sub(laneMidV), -LANE_CALM * h);
      }
    }

    // 3. Soft ball-ball cushion & velocity-level contact impulses (bounce, floor, body) — no depenetration pops.
    for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
      const i = balls[a], j = balls[b], reach = reachOf(i, j), cush = reach * BALL_CUSHION;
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
      if (floor != null && x[i].z <= floorOf(i) + 0.1 && v[i].z < 0) {
        v[i].z *= -0.08;
        const dragF = Math.exp(-h * 12);
        v[i].x *= dragF; v[i].y *= dragF;
      }
      if (capMask) {
        const mask = capMask[i];
        for (let cIdx = 0; cIdx < r.body.length; cIdx++) {
          if (!mask[cIdx]) continue;
          const c = r.body[cIdx], near = closestOnSeg(c, x[i], capNear);
          const d = tmp.copy(x[i]).sub(near), dist = d.length(), room = bodyRoomOf(c, i);
          if (dist < room + 0.1 && dist > 1e-6) {
            d.divideScalar(dist);
            const into = v[i].dot(d);
            if (into < 0) v[i].addScaledVector(d, -1.04 * into);
          }
        }
      }
    }

    // 4. Predict positions & solve pure distance + LRA constraints before velocity update (inextensible tension).
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      before[i].copy(x[i]);
      x[i].addScaledVector(v[i], h);
    }
    solveLengthSweeps(r, ITERATIONS);
    for (let i = 0; i < n; i++) if (!swivel[i]) v[i].copy(x[i]).sub(before[i]).divideScalar(h);

    // 5. Post-velocity geometric clean-up (bends, balls apart, sibling links, floor, body) followed by
    //    converged length + LRA sweeps so bone lengths stay exact without injecting depenetration velocity spikes.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) solveBend(r, i, isBall[i] ? 0.35 : 0.3);
      solveCollisions(r, capMask, true);
      solveLengthSweeps(r, 6);
    }
    solveCollisions(r, capMask, false);
    solveLengthSweeps(r, 4);

    // 6. Length-weighted hinge friction: damps transverse chain whip while preserving straight rigid rotation.
    const hingeAlpha = 1 - Math.exp(-h * LINK_FRICTION);
    for (let i = 0; i < n; i++) {
      if (swivel[i] || bones[i].children.length !== 1) continue;
      const child = bones[i].children[0], holder = bones[i].parent;
      const above = holder >= 0 && !swivel[holder] ? v[holder] : Pv[i];
      const L1 = r.L[i], L2 = r.L[child], wChild = (L1 + L2) > 1e-6 ? L1 / (L1 + L2) : 0.5;
      tmp.copy(above).multiplyScalar(1 - wChild).addScaledVector(v[child], wChild);
      v[i].addScaledVector(tmp.sub(v[i]), hingeAlpha);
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

  // Moving landing target for Keep my pose (world end pose offset carried by the root anchor, with exact
  // finite-difference target velocity so a moving hand has zero lag and zero overshoot).
  const targetBuf = bones.map(() => new Vector3());
  const targetVBuf = bones.map(() => new Vector3());
  const prevTargetBuf = bones.map(() => new Vector3());
  let hasPrevTarget = false;
  const evalEndTarget = (r, h) => {
    for (let i = 0; i < n; i++) {
      const t = topOf(i);
      targetBuf[i].copy(end[i].tip).sub(end[t].pivot).add(r.pivot[t]);
      if (hasPrevTarget && h > 0) targetVBuf[i].copy(targetBuf[i]).sub(prevTargetBuf[i]).divideScalar(h);
      else targetVBuf[i].copy(Pv[t]);
      prevTargetBuf[i].copy(targetBuf[i]);
    }
    hasPrevTarget = true;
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
      let tgt = null, tgtV = null, tgtT = null;
      if (guide > 0) {
        if (end) { evalEndTarget(r, h); tgt = targetBuf; tgtV = targetVBuf; }
        else if (prevRound) { evalLoopTarget(k, f); tgt = targetBuf; tgtV = targetVBuf; tgtT = targetTurnBuf; }
      } else {
        hasPrevTarget = false;
      }
      step(r, h, calm, guide, tgt, tgtV, tgtT, capMask);
    }
  };

  // Start: the bones' own first pose at rest (Keep my pose), or the followed pose settled under gravity.
  const first = evalRef(0, 0);
  bones.forEach((_, i) => { if (swivel[i] && start) turn[i].copy(start[i].rot).multiply(sticks[0][i].rot.clone().invert()).normalize(); });
  pivots(first, 0);
  for (let i = 0; i < n; i++) if (!swivel[i]) x[i].copy(start ? start[i].tip : first.tip[i]);
  pivots(first, 0);
  if (!start) {
    const h = SUBSTEP / 1000, capMask0 = bodyActive ? bodyActive[0] : null;
    for (let s = 0; s < SETTLE / SUBSTEP; s++) step(first, h, SETTLE_CALM, 0, null, null, null, capMask0);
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

  // Looping animation: warm up until periodic (or LOOP_WARM rounds), recording the last warm round as a
  // natural physical guide trajectory whose end equals the kept round's exact start state.
  let roundRec = null;
  for (let round = 0; round < LOOP_WARM; round++) {
    roundRec = [record()];
    for (let k = 0; k < period; k++) { runSample(k, null, null); roundRec.push(record()); }
    const seam = Math.max(...bones.map((_, i) => swivel[i] ? 0 : roundRec[period][i].distanceTo(roundRec[0][i])));
    if (round >= 1 && seam < 0.25) break;
  }
  prevRound = roundRec;
  const seamErr = Math.max(...bones.map((_, i) => swivel[i] ? 0 : prevRound[period][i].distanceTo(prevRound[0][i])));
  const loopGuideFn = seamErr > 0.25 ? f => f > LOOP_GUIDE_FROM ? quintic((f - LOOP_GUIDE_FROM) / (1 - LOOP_GUIDE_FROM)) : 0 : null;
  const out = [record()];
  for (let k = 0; k < period; k++) { runSample(k, null, loopGuideFn); out.push(record()); }
  out[period] = Object.assign(out[0].map(p => p.clone()), { v: out[0].v, pivots: out[0].pivots.map(p => p.clone()), turn: out[0].turn.map(t => t.clone()) });
  return out;
}

/** Bone i hangs (directly or further down) from bone s. */
function descends(bones, i, s) { for (let j = bones[i].parent; j >= 0; j = bones[j].parent) if (j === s) return true; return false; }

/**
 * Swing on Tune's frames (src/anim-tune.js buildTune): for each sample, the local rotations of the
 * marked bones in `frames[k]` (a Map of id -> { t, r, s }) are replaced by the swung ones. `amount`
 * (the Swing slider, 0..2) scales how far the swing moves them from the animated pose.
 */
export function applySwing(model, swing, { samples, frames, times, looping, rig = null }) {
  const marks = swingMarks(swing);
  if (!Object.keys(marks).length || !samples.length) return;
  const bones = prepare(model, marks);
  if (!bones.length) return;
  const amount = Math.max(0, Number(swing.amount ?? SWING_DEFAULTS.amount));
  const keep = !looping && swing.keepPose !== false;
  const { sticks, own, loop } = referenceSticks(model, bones, swing, { samples, frames, times, looping });
  // The weights swing on the pose without the blend into the bones' own: they start and land on it themselves.
  const physics = keep ? referenceSticks(model, bones, { ...swing, keepPose: false }, { samples, frames, times, looping }).sticks : sticks;
  const ends = amount ? simulate(bones, physics, times, keep ? false : loop, { keep, start: keep ? own[0] : null, end: keep ? own.at(-1) : null, ...bodyOf(model, rig, samples, frames) }) : null;
  if (!ends) return;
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
    // anchor and the untouched animated parent pivot so balls never sink past Overlap in the rendered pose.
    if (ballIndices.length > 1 && amount >= 0.99 && blend > 0) {
      const pinFrame = (times[k] - times[0]) * 2 < span ? own[0] : own[last];
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        const pos = ballIndices.map(i => bones[i].tip.clone().applyMatrix4(tools.world(bones[i].id)));
        const piv = ballIndices.map(i => bones[i].pivot.clone().applyMatrix4(tools.world(bones[i].id)));
        for (let a = 0; a < ballIndices.length; a++) for (let b = a + 1; b < ballIndices.length; b++) {
          const i = ballIndices[a], j = ballIndices[b];
          let minD = ballReach(i, j);
          if (blend < 1) {
            const pinD = pinFrame[i].tip.distanceTo(pinFrame[j].tip);
            minD = Math.min(minD, pinD) + (minD - Math.min(minD, pinD)) * blend;
          }
          const d = pos[a].clone().sub(pos[b]), dist = d.length();
          if (dist >= minD || dist < 1e-6) continue;
          const gap = (minD - dist) * 0.55;
          d.divideScalar(dist);
          pos[a].addScaledVector(d, gap);
          pos[b].addScaledVector(d, -gap);
          moved = true;
        }
        if (!moved) break;
        ballIndices.forEach((i, idx) => {
          const bone = bones[i], matrix = tools.world(bone.id), animated = transferRotation(matrix);
          const curTip = bone.tip.clone().applyMatrix4(matrix);
          from.copy(curTip).sub(piv[idx]);
          to.copy(pos[idx]).sub(piv[idx]);
          if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
          dir[i] = to.normalize().clone();
          rot[i] = unitTurn(from.normalize(), dir[i]).multiply(animated).normalize();
          tools.setWorld(bone.id, rot[i]);
        });
      }
    }
    dirs.push(dir); made.push(rot);
  });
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
export function swingEnds(model, swing, { samples, frames, times, looping, rig = null }) {
  const bones = prepare(model, swingMarks(swing)), keep = !looping && swing.keepPose !== false;
  const { sticks: blended, own, loop } = referenceSticks(model, bones, swing, { samples, frames, times, looping });
  const sticks = keep ? referenceSticks(model, bones, { ...swing, keepPose: false }, { samples, frames, times, looping }).sticks : blended;
  return { ids: bones.map(bone => bone.id), radius: bones.map(bone => bone.radius), animated: own, reference: sticks, ends: simulate(bones, sticks, times, keep ? false : loop, { keep, start: keep ? own[0] : null, end: keep ? own.at(-1) : null, ...bodyOf(model, rig, samples, frames) }) };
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

/** Keep my pose: how much of the swing plays at sample k: none on the first and last pose, all of it
 * from `blend` of the animation in to `blend` before the end, eased in and out. */
function keepShare(times, blend, out = blend) {
  const span = times[times.length - 1] - times[0] || 1;
  return k => { const f = (times[k] - times[0]) / span; return ease(Math.min(f / blend, (1 - f) / out)); };
}

/** The marked bones stand exactly where they started at the end: every pivot and end within 0.1 unit. */
function samePose(sticks) {
  const first = sticks[0], last = sticks[sticks.length - 1];
  return sticks.length > 2 && first.every((stick, i) => stick.pivot.distanceTo(last[i].pivot) < 0.1 && stick.tip.distanceTo(last[i].tip) < 0.1);
}
