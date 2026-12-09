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
// (speed² and speed) and friction slow balls and links; links pass a little speed to their neighbours.
const GRAVITY = 950, DRAG_BALL = 0.00026, DRAG_LINK = 0.001, FRICTION_BALL = 0.3, FRICTION_LINK = 0.85, LINK_CALM = 0.05;
// Balls of one head keep to their lanes (a weak spring, per second²); a swivel turns at most SWIVEL degrees
// from its animated pose, easing there over SWIVEL_EASE seconds; a link bends at most BEND_LINK from the
// one above, a ball's link BEND_BALL. Slack below 100 % pulls a link toward the followed pose (HOLD, per s²).
const LANE = 22, LANE_CALM = 2.4, SWIVEL = 84, SWIVEL_EASE = 0.036, BEND_LINK = 56, BEND_BALL = 40, HOLD = (2 * Math.PI / 0.12) ** 2, LINK_RADIUS = 3;
// Steps of SUBSTEP ms, ITERATIONS rounds of keeping lengths. Settle SETTLE ms (with SETTLE_CALM friction)
// before an animation that does not start on its own pose. Keep my pose: calmer from CALM_FROM of the
// animation (up to CALM per second), guided onto the last pose from GUIDE_FROM (GUIDE_PULL, GUIDE_CALM).
const SUBSTEP = 1, ITERATIONS = 14, SETTLE = 1200, SETTLE_CALM = 3, CALM = 5.2, CALM_FROM = 0.52, GUIDE_FROM = 0.6, GUIDE_PULL = 240, GUIDE_CALM = 32;
// LEAD (s): how fast the landing leads the weights onto the bones' own last pose at its end.
const LEAD = 0.02;
// Loops: WARM rounds before the one kept. Keep my pose: the share of the start and end blended into the bones' own pose.
const WARM = 3, PIN_IN = 0.02, PIN_OUT = 0.06;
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
    bone.joined = bone.children.length === 1; // its one marked child hangs from its end
    const centreOrTip = centre || tip;
    bone.radius = points.length ? points.reduce((sum, p) => sum + p.distanceTo(centreOrTip), 0) / points.length : bone.pivot.distanceTo(tip) * 0.3;
  }
  // Weight that hangs from each stick (its own plus everything below); Slack of a ball is its chain's.
  for (let i = bones.length - 1; i >= 0; i--) {
    const bone = bones[i];
    bone.weight = bone.mark.kind === 'ball' ? Math.max(1, Number(bone.mark.weight) || 1) : 1;
    bone.below = bone.weight + bone.children.reduce((sum, child) => sum + bones[child].below, 0);
  }
  for (const bone of bones) {
    const chain = bone.mark.kind === 'chain' ? bone : bone.parent >= 0 ? bones[bone.parent] : null;
    bone.slack = chain?.mark.kind === 'chain' ? Math.max(0, Math.min(1, Number(chain.mark.slack))) : 1;
    let top = bones.indexOf(bone);
    while (bones[top].parent >= 0) top = bones[top].parent;
    bone.top = top;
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

/** A direction turned from `a` toward `b` by the share `t` (0 = a, 1 = b). */
function turnToward(a, b, t) {
  const q = new Quaternion().setFromUnitVectors(a, b);
  return a.clone().applyQuaternion(new Quaternion().slerp(q, t)).normalize();
}


/**
 * The swing, worked out with weight (owner, 9 Dec 2026, of a physics script's flail: "I want to improve the
 * system you made to be of this quality"). Each marked bone's end is a weight: a ball weighs its Weight in
 * chain links, a link one. They hang on links that do not stretch, pulled along by the body, with gravity,
 * air and friction slowing them. A marked bone that several marked chains hang from (a flail's head) turns
 * toward where they pull, within a cone. Balls of one head keep to their own lanes, meet with a small
 * rebound (Bounce) and never sink in past their sizes less Overlap, each pushed toward its own side. Balls
 * and links stay above the floor and out of the body (only where the animation itself keeps them out).
 * Slack below 100 % pulls a link back toward the pose the swing follows. Returns the end of each stick at
 * each sample, as the controlled follow did.
 *
 * Play-once with Keep my pose: it starts on the bones' own first pose at rest, calms from half way and is
 * guided onto the bones' own last pose over the last part. Looping: a few rounds, then one guided back onto
 * where and how fast it began, so the end runs on into the start.
 */
function simulate(bones, sticks, times, looping, { start = null, end = null, keep = false, bodies = null, floor = null } = {}) {
  const n = bones.length, count = sticks.length, span = times[count - 1] - times[0];
  const period = looping && count > 2 ? count - 1 : 0;
  const at = k => period ? ((k % period) + period) % period : Math.max(0, Math.min(count - 1, k));
  const swivel = bones.map(bone => bone.children.length > 1);
  const mass = bones.map(bone => bone.mark.kind === 'ball' ? Math.max(1, Number(bone.mark.weight) || 1) : 1);
  const ballSize = bones.map(bone => bone.mark.kind === 'ball' ? bone.radius * (Number(bone.mark.size) || 1) : LINK_RADIUS);
  const isBall = bones.map(bone => bone.mark.kind === 'ball');
  // The balls of chains that hang from one swivel, or from one unmarked bone (a flail's head left
  // unmarked), keep to lanes together.
  const anchorOf = i => { let j = i; while (bones[j].parent >= 0 && !swivel[bones[j].parent]) j = bones[j].parent; return bones[j].parent >= 0 ? bones[j].parent : `node ${bones[j].node}`; };
  const groups = new Map();
  bones.forEach((bone, i) => { if (isBall[i]) { const key = anchorOf(i); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(i); } });
  const lanes = [...groups.values()].filter(list => list.length > 1);
  const pulled = bones.map((_, s) => swivel[s] ? bones.map((__, i) => i).filter(i => isBall[i] && descends(bones, i, s)) : []);
  const balls = isBall.map((ball, i) => ball ? i : -1).filter(i => i >= 0);
  const topOf = i => { let j = i; while (bones[j].parent >= 0) j = bones[j].parent; return j; };

  // The pose the swing follows at a moment: sample k plus a share f toward k + 1. Anchors run on a smooth
  // curve through the samples so the hand's path has no kinks.
  const curve = (list, k, f) => { const p0 = list[at(k - 1)], p1 = list[at(k)], p2 = list[at(k + 1)], p3 = list[at(k + 2)], f2 = f * f, f3 = f2 * f;
    return p1.clone().multiplyScalar(2).add(p2.clone().sub(p0).multiplyScalar(f)).add(p0.clone().multiplyScalar(2).sub(p1.clone().multiplyScalar(5)).add(p2.clone().multiplyScalar(4)).sub(p3).multiplyScalar(f2)).add(p1.clone().multiplyScalar(3).sub(p0).sub(p2.clone().multiplyScalar(3)).add(p3).multiplyScalar(f3)).multiplyScalar(0.5); };
  const pivotsOf = sticks.map(frame => frame.map(s => s.pivot)), tipsOf = sticks.map(frame => frame.map(s => s.tip));
  const ref = (k, f) => ({
    pivot: bones.map((_, i) => curve(pivotsOf.map(list => list[i]), k, f)),
    tip: bones.map((_, i) => curve(tipsOf.map(list => list[i]), k, f)),
    L: bones.map((_, i) => sticks[at(k)][i].length + (sticks[at(k + 1)][i].length - sticks[at(k)][i].length) * f),
    rot: bones.map((_, i) => swivel[i] ? sticks[at(k)][i].rot.clone().slerp(sticks[at(k + 1)][i].rot, f) : null),
    body: bodies ? bodies[at(k)].map((c, j) => ({ a: c.a.clone().lerp(bodies[at(k + 1)][j].a, f), b: c.b.clone().lerp(bodies[at(k + 1)][j].b, f), r: c.r })) : [],
  });

  const x = bones.map(() => new Vector3()), v = bones.map(() => new Vector3()), turn = bones.map(() => new Quaternion());
  const lastRot = bones.map(() => null);
  const P = bones.map(() => new Vector3()), Pv = bones.map(() => new Vector3()), lastP = bones.map(() => null);
  const tmp = new Vector3(), tmp2 = new Vector3(), q = new Quaternion();
  const inv = i => 1 / mass[i];
  // Where each stick hangs from now: its animated pivot at the top, the end of the link above, or its socket
  // on a swivel (turned with it).
  const pivots = (r, h) => {
    for (let i = 0; i < n; i++) {
      const holder = bones[i].parent;
      if (holder < 0) P[i].copy(r.pivot[i]);
      else if (swivel[holder]) P[i].copy(bones[i].pivot).sub(bones[holder].pivot).applyQuaternion(r.rot[holder]).applyQuaternion(turn[holder]).add(P[holder]);
      else P[i].copy(x[holder]);
      if (swivel[i]) x[i].copy(r.tip[i]).sub(r.pivot[i]).applyQuaternion(turn[i]).add(P[i]);
      if (h && lastP[i]) Pv[i].copy(P[i]).sub(lastP[i]).divideScalar(h);
      lastP[i] = (lastP[i] || new Vector3()).copy(P[i]);
    }
  };
  // A swivel turns toward the middle of the balls it carries, within SWIVEL of where the animation points it.
  const swivels = (r, h, guide = 0) => {
    for (let s = 0; s < n; s++) if (swivel[s] && pulled[s].length) {
      const was = tmp.set(0, 0, 0), now = tmp2.set(0, 0, 0);
      for (const i of pulled[s]) { was.add(r.tip[i]).sub(r.pivot[s]); now.add(x[i]).sub(P[s]); }
      if (was.lengthSq() < 1e-9 || now.lengthSq() < 1e-9) continue;
      const goal = new Quaternion().setFromUnitVectors(was.normalize(), now.normalize()), angle = 2 * Math.acos(Math.min(1, Math.abs(goal.w)));
      if (angle > SWIVEL * radians) goal.copy(new Quaternion().slerp(goal, SWIVEL * radians / angle));
      // Keep my pose: the guide turns it onto its own last pose as well.
      if (guide > 0 && end) goal.slerp(end[s].rot.clone().multiply(r.rot[s].clone().invert()), guide);
      else if (guide > 0 && home) goal.slerp(home.turn[s], guide);
      // It has weight of its own: where it points in the world eases toward the goal, so a fast turn of the
      // hand leaves it behind for a moment.
      const world = turn[s].clone().multiply(lastRot[s] || r.rot[s]).slerp(goal.multiply(r.rot[s]), 1 - Math.exp(-h / SWIVEL_EASE));
      turn[s].copy(world.multiply(r.rot[s].clone().invert())).normalize();
      lastRot[s] = r.rot[s].clone();
    }
  };
  const lengthPass = r => {
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      const holder = bones[i].parent, free = holder >= 0 && !swivel[holder];
      const pivot = holder < 0 ? P[i] : swivel[holder] ? P[i] : x[holder];
      const d = tmp.copy(x[i]).sub(pivot), size = d.length();
      if (size < 1e-9) continue;
      const wi = inv(i), wp = free ? inv(holder) : 0, c = (size - r.L[i]) / (wi + wp);
      d.divideScalar(size);
      x[i].addScaledVector(d, -wi * c);
      if (free) x[holder].addScaledVector(d, wp * c);
    }
  };
  // Where two balls meet: from one to the other; on top of each other, the side each has in the followed pose.
  const sideOf = (r, i, j) => { const nrm = x[i].clone().sub(x[j]); if (nrm.lengthSq() < 1e-12) nrm.copy(r.tip[i]).sub(r.tip[j]); return nrm.lengthSq() < 1e-12 ? null : nrm.normalize(); };
  // (Landing on the bones' own last pose, the limits give way as the guide takes over: the owner's pose may bend
  // further, or have balls overlap or touch the body, and the swing must still end exactly on it.)
  let give = 1;
  const reachOf = (i, j) => give * (ballSize[i] + ballSize[j]) * (1 - Math.max(0, Math.min(1, ((bones[i].mark.overlap ?? 0) + (bones[j].mark.overlap ?? 0)) / 2)));
  const capsule = (c, point) => { const ab = c.b.clone().sub(c.a), len = ab.lengthSq(), s = len > 1e-9 ? Math.max(0, Math.min(1, point.clone().sub(c.a).dot(ab) / len)) : 0; return c.a.clone().addScaledVector(ab, s); };

  const step = (r, h, calm, guide, target) => {
    give = end ? 1 - guide ** 4 : 1;
    swivels(r, h, guide);
    pivots(r, h);
    // Forces: gravity, air, friction, lanes, slack and the guide onto the last pose.
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      const a = tmp.set(0, 0, -GRAVITY), speed = v[i].length(), ball = isBall[i];
      a.addScaledVector(v[i], -(ball ? DRAG_BALL : DRAG_LINK) * speed - (ball ? FRICTION_BALL : FRICTION_LINK) - calm);
      const slack = 1 - bones[i].slack;
      if (slack > 0) a.add(tmp2.copy(r.tip[i]).sub(r.pivot[i]).setLength(r.L[i]).add(P[i]).sub(x[i]).multiplyScalar(slack * slack * HOLD));
      // (It slows only movement apart from the chain's top: slowing all of it held the weights back behind
      // a hand still moving at the end, as far as 40 units off the pose they had to land on.)
      if (guide > 0 && target) a.add(tmp2.copy(target[i]).sub(x[i]).multiplyScalar(GUIDE_PULL * guide)).addScaledVector(tmp2.copy(v[i]).sub(home ? home.v[i] : Pv[topOf(i)]), -GUIDE_CALM * guide);
      v[i].addScaledVector(a, h);
    }
    for (const lane of lanes) {
      const mid = new Vector3(), midRef = new Vector3(), midV = new Vector3(), s = anchorOf(lane[0]), spin = typeof s === 'number' ? turn[s] : null;
      for (const i of lane) { mid.add(x[i]); midRef.add(r.tip[i]); midV.add(v[i]); }
      mid.divideScalar(lane.length); midRef.divideScalar(lane.length); midV.divideScalar(lane.length);
      for (const i of lane) { const off = tmp.copy(r.tip[i]).sub(midRef); if (spin) off.applyQuaternion(spin); v[i].add(off.sub(x[i]).add(mid).multiplyScalar(LANE * (1 - guide) * h)).addScaledVector(tmp2.copy(v[i]).sub(midV), -LANE_CALM * h); }
    }
    // Meeting: balls lose their closing speed but for Bounce; the floor and the body stop what goes in.
    for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
      const i = balls[a], j = balls[b];
      if (x[i].distanceTo(x[j]) >= reachOf(i, j)) continue;
      const nrm = sideOf(r, i, j);
      if (!nrm) continue;
      const closing = tmp.copy(v[i]).sub(v[j]).dot(nrm);
      if (closing >= 0) continue;
      const bounce = Math.max(0, Math.min(1, ((bones[i].mark.bounce ?? 0) + (bones[j].mark.bounce ?? 0)) / 2));
      const J = -(1 + bounce) * closing / (inv(i) + inv(j));
      v[i].addScaledVector(nrm, J * inv(i)); v[j].addScaledVector(nrm, -J * inv(j));
    }
    for (let i = 0; i < n; i++) if (!swivel[i]) {
      if (floor != null && x[i].z <= floor + ballSize[i] * give && v[i].z < 0) { v[i].z *= -0.1; v[i].x *= 0.99; v[i].y *= 0.99; }
      if (give > 0) r.body.forEach(c => { const near = capsule(c, x[i]), d = x[i].clone().sub(near), size = d.length(); if (size < (c.r + ballSize[i]) * give && size > 1e-6 && capsule(c, r.tip[i]).distanceTo(r.tip[i]) >= c.r + ballSize[i]) { d.divideScalar(size); const into = v[i].dot(d); if (into < 0) v[i].addScaledVector(d, -1.04 * into); } });
    }
    const before = x.map(p => p.clone());
    for (let i = 0; i < n; i++) if (!swivel[i]) x[i].addScaledVector(v[i], h);
    for (let it = 0; it < ITERATIONS; it++) lengthPass(r);
    // Landing: over the last of the guide the weights are also led onto the pose, so whatever way the swing
    // happens to be moving when the guide begins, they arrive (the pull alone left them up to 45 units off).
    const lead = target ? guide ** 4 * (1 - Math.exp(-h / LEAD)) : 0;
    if (lead > 0) { for (let i = 0; i < n; i++) if (!swivel[i]) x[i].lerp(target[i], lead); lengthPass(r); }
    for (let i = 0; i < n; i++) if (!swivel[i]) v[i].copy(x[i]).sub(before[i]).divideScalar(h);
    // Clean-up that moves without adding speed: bends, balls apart, floor, body, lengths again.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) {
        const holder = bones[i].parent;
        if (swivel[i] || holder < 0 || swivel[holder]) continue;
        const above = bones[holder].parent, top = above >= 0 && !swivel[above] ? x[above] : P[holder];
        const pivot = x[holder], up = tmp.copy(x[holder]).sub(top), seg = tmp2.copy(x[i]).sub(pivot);
        if (up.lengthSq() < 1e-9 || seg.lengthSq() < 1e-9) continue;
        const bend = (isBall[i] ? BEND_BALL : BEND_LINK) * radians, limit = bend + (Math.PI - bend) * (1 - give), angle = up.angleTo(seg);
        if (angle <= limit) continue;
        const dir = turnToward(up.normalize(), seg.clone().normalize(), limit / angle);
        x[i].lerp(pivot.clone().addScaledVector(dir, seg.length()), isBall[i] ? 0.4 : 0.35);
      }
      for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
        const i = balls[a], j = balls[b], gap = reachOf(i, j) - x[i].distanceTo(x[j]);
        if (gap <= 0) continue;
        const nrm = sideOf(r, i, j);
        if (!nrm) continue;
        const wi = inv(i) / (inv(i) + inv(j)), wj = 1 - wi;
        x[i].addScaledVector(nrm, gap * wi); x[j].addScaledVector(nrm, -gap * wj);
      }
      for (let i = 0; i < n; i++) if (!swivel[i]) {
        if (floor != null) x[i].z = Math.max(x[i].z, floor + ballSize[i] * give);
        for (const c of r.body) { const near = capsule(c, x[i]), d = x[i].clone().sub(near), size = d.length(), room = (c.r + ballSize[i]) * give; if (size < room && size > 1e-6 && capsule(c, r.tip[i]).distanceTo(r.tip[i]) >= c.r + ballSize[i]) x[i].copy(near).addScaledVector(d.divideScalar(size), room); }
      }
      lengthPass(r);
    }
    // Links pass a little of their speed on to their neighbours (iron rubbing on iron).
    for (let i = 0; i < n; i++) {
      if (swivel[i] || bones[i].children.length !== 1) continue;
      const child = bones[i].children[0], holder = bones[i].parent, above = holder >= 0 && !swivel[holder] ? v[holder] : Pv[i];
      v[i].addScaledVector(tmp.copy(v[i]).sub(above.clone().add(v[child]).multiplyScalar(0.5)), -LINK_CALM);
    }
  };
  // Each moment: every stick's end, and how each swivel is turned from its animated pose (`turn`).
  const record = () => Object.assign(bones.map((_, i) => x[i].clone()), { turn: turn.map(t => t.clone()) });
  // Keep my pose lands on the bones' own last pose, a loop on where its last round began (`home`), carried
  // along with the top of each chain.
  let home = null;
  const landing = r => end ? bones.map((_, i) => { const t = topOf(i); return end[i].tip.clone().sub(end[t].pivot).add(r.pivot[t]); })
    : home ? bones.map((_, i) => { const t = topOf(i); return home.x[i].clone().sub(home.top[t]).add(r.pivot[t]); }) : null;
  const runSample = (k, calm, guide) => {
    const length = (times[at(k + 1)] - times[at(k)] + (period && k + 1 >= period && at(k + 1) === 0 ? span : 0)) / 1000;
    const steps = Math.max(1, Math.ceil(length * 1000 / SUBSTEP)), h = Math.max(1e-6, length) / steps;
    for (let s = 1; s <= steps; s++) { const r = ref(k, s / steps); step(r, h, calm, guide, guide > 0 ? landing(r) : null); }
  };

  // Start: the bones' own first pose at rest (Keep my pose), or the followed pose let hang still a while.
  const first = ref(0, 0);
  bones.forEach((bone, i) => { if (swivel[i] && start) turn[i].copy(start[i].rot).multiply(sticks[0][i].rot.clone().invert()).normalize(); });
  pivots(first, 0);
  for (let i = 0; i < n; i++) if (!swivel[i]) x[i].copy(start ? start[i].tip : first.tip[i]);
  pivots(first, 0);
  if (!start) { const h = SUBSTEP / 1000, still = { ...first, tip: first.tip, pivot: first.pivot }; for (let s = 0; s < SETTLE / SUBSTEP; s++) step(still, h, SETTLE_CALM, 0, null); }
  if (!period) {
    const out = [record()];
    for (let k = 0; k < count - 1; k++) {
      const f = (times[k] - times[0]) / (span || 1);
      const calm = keep && f > CALM_FROM ? CALM * ((f - CALM_FROM) / (1 - CALM_FROM)) ** 1.35 : 0;
      const g = keep && end && f > GUIDE_FROM ? ((f - GUIDE_FROM) / (1 - GUIDE_FROM)) : 0, guide = g * g * g * (10 - 15 * g + 6 * g * g);
      runSample(k, calm, guide);
      out.push(record());
    }
    return out;
  }
  // A loop: a few rounds so the swing forgets how it started, then one more that is guided over its last part
  // back onto where and how fast it began, so the end runs on into the start. (Blending two rounds instead,
  // which seldom swing alike, folded balls back over their chains half way through.)
  const quintic = f => { const g = Math.max(0, (f - GUIDE_FROM) / (1 - GUIDE_FROM)); return g * g * g * (10 - 15 * g + 6 * g * g); };
  for (let round = 0; round < WARM; round++) for (let k = 0; k < period; k++) runSample(k, 0, 0);
  home = { x: x.map(p => p.clone()), v: v.map(p => p.clone()), turn: turn.map(t => t.clone()), top: first.pivot.map(p => p.clone()) };
  const out = [record()];
  for (let k = 0; k < period; k++) { runSample(k, 0, quintic((times[k] - times[0]) / (span || 1))); out.push(record()); }
  out[period] = Object.assign(out[0].map(p => p.clone()), { turn: out[0].turn });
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
  if (loop && !looping && !keep) ends[ends.length - 1] = Object.assign(ends[0].map(end => end.clone()), { turn: ends[0].turn });
  const share = keep ? keepShare(times, PIN_IN, PIN_OUT) : () => 1;
  const swivel = bones.map(bone => bone.children.length > 1);
  // First where each stick points: a swivel turned as the physics turned it, every other stick toward its
  // swung end (turned the shortest way from its animated pose).
  const from = new Vector3(), to = new Vector3(), dirs = [], made = [], span = times[times.length - 1] - times[0] || 1, last = frames.length - 1;
  frames.forEach((over, k) => {
    const tools = transferPoseTools(model, samples[k], over), blend = share(k), dir = [], rot = [];
    bones.forEach((bone, i) => {
      const matrix = tools.world(bone.id), animated = transferRotation(matrix);
      // (The physics turns it from the pose it follows; Swing and Keep my pose turn it from the reference.)
      if (swivel[i] && ends[k].turn) { tools.setWorld(bone.id, sticks[k][i].rot.clone().slerp(ends[k].turn[i].clone().multiply(physics[k][i].rot), amount * blend).normalize()); return; }
      const reference = sticks[k][i];
      let goal = reference.tip.clone().lerp(ends[k][i], amount);
      // Keep my pose blends by turning, never through the bone's pivot, from where the bone points in its own
      // first or last pose: the physics starts there and is guided back there (blending into the pose of the
      // moment instead threw a ball out and back over the last frames where the animation still moves).
      if (blend < 1) { const pin = (times[k] - times[0]) * 2 < span ? own[0][i] : own[last][i], was = pin.tip.clone().sub(pin.pivot), swung = goal.sub(reference.pivot);
        goal = reference.pivot.clone().addScaledVector(turnToward(was.clone().normalize(), swung.clone().normalize(), blend), reference.length + (swung.length() - reference.length) * blend); }
      const pivot = bone.pivot.clone().applyMatrix4(matrix), tip = bone.tip.clone().applyMatrix4(matrix);
      from.copy(tip).sub(pivot); to.copy(goal).sub(pivot);
      if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
      dir[i] = to.clone().normalize();
      rot[i] = new Quaternion().setFromUnitVectors(from.normalize(), dir[i]).multiply(animated).normalize();
      tools.setWorld(bone.id, rot[i]);
    });
    dirs.push(dir); made.push(rot);
  });
  // Then how each link and ball turns about itself (owner, 9 Dec, of a flail that "looks like real physics":
  // its links never twisted, ours spun up to half a turn from one moment to the next, copying the animation's
  // twist): none, each carried on from the moment before by the smallest turn that points it. Where the
  // swing must end on a pose (Keep my pose, or a loop ending on its start) it is carried back from there
  // too, and the two meet gradually over the animation.
  const pinned = keep || loop;
  const carry = (q, a, b) => q && a && b ? new Quaternion().setFromUnitVectors(a, b).multiply(q).normalize() : null;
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
