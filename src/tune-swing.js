// Swing for XFER Tune (owner, 8 Dec 2026): bones marked Ball or Chain react to the animation with
// weight, gravity and bumps instead of being keyed by hand. "I select the ball bone and set it as a
// ball with weight. I select each chain link and set it as a chain - they are connected to the ball so
// they react to it ... I can set how much overlap the ball can have with things (e.g with other balls)
// ... they touch and clank". The rest of the body plays as animated; the marked bones follow it and
// swing. A cape or skirt is marked as a chain the same way. One Swing slider scales the whole result.
//
// Controlled follow, not free physics (owner, 8 Dec 2026, on two free-swinging results: "too
// uncontrollable and wild ... it will look like a mess"). A loose chain with a heavy ball swinging
// freely is chaotic: a small change in the hand gives a different swing, and a loop never repeats.
// So each marked bone is a stiff stick (pivot to the next marked bone's pivot, else the middle of its
// own skin) that only aims:
// - where to: between the animated direction and where its weight hangs now (down, plus outward or
//   behind while the chain's top is pushed around), by Slack. That depends only on the animation.
// - how: it eases there with a soft delay and a small overshoot that always dies down; heavier
//   (Weight, and what hangs below a link) is slower; a tight link follows its animation quickly.
// - limits: a link bends only so far from the one above, a top link only so far from its animated
//   direction (by Slack), nothing turns faster than the fastest hand-made movement in the animation,
//   and balls push apart softly as they sink in past Overlap, each toward its own side, so a small change
//   in a setting gives a small change (owner, 8 Dec: "the jumps in weight are not good"). Bounce keeps
//   more of the speed they meet with.
// The ends are turned back into the bones' rotations, keeping each bone's own twist. Only rotations of
// the marked bones are written. A looping animation runs until a round repeats the one before; what
// little differs is faded over the last part of the loop, so it closes without a jump. Keep my pose
// (on unless swing.keepPose is false; owner, 8 Dec: "It has to find a way to animate what it did before
// FROM the start and to the end"): a play-once animation blends from its own first pose into the swing
// and from the swing back into its own last pose, each over the first and last fifth of the animation. A play-once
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

// Defaults (owner, 8 Dec: "the results I got with that model are pretty good - so default settings should
// aim for results like this"): measured from the owner's saved BazokaGuy20 spin. Heavy balls that meet
// softly, links that hang tighter at the top and loosest where the ball hangs (`holder`), Swing 175%.
export const SWING_DEFAULTS = Object.freeze({
  amount: 1.75,
  ball: Object.freeze({ weight: 18, size: 0.75, overlap: 0.5, bounce: 0.4 }),
  chain: Object.freeze({ slack: 0.45 }),
  holder: Object.freeze({ slack: 0.8 }),
});

// Model units per millisecond squared: 9.8 m/s² at about 60 units to the metre (a Footman is ~100 tall).
const GRAVITY = 9.8 * 60 / 1e6;
// Easing: how long a swing takes per unit of weight (ms, grows with the square root of the weight that
// hangs there), and how quickly the overshoot dies (0.6: one small overshoot, gone within a swing).
const PERIOD = 110, DAMPING = 0.6;
const BEND = 50, STEP = 1000 / 240, SETTLE = 1200, LOOPS = 8, REPEATS = 0.5, FADE = 0.4, BLEND = 0.2, PIN_IN = 0.08, PIN_OUT = 0.25, SOFT = 0.3, PUSHES = 4;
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
  const bones = order.map(id => ({ id, mark: swingMark(marks[id], holders.has(id)), holder: holder(id), pivot: pivot(id) }));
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
    const period = PERIOD * Math.sqrt(bone.below) * (0.3 + 0.7 * bone.slack);
    bone.omega = 2 * Math.PI / period;
    bone.reach = (10 + 170 * bone.slack ** 1.5) * radians; // a top stick: how far from its animated direction
  }
  return bones;
}

/** Where each marked bone's pivot and end are in a pose, its length, at every sample. */
function animatedSticks(model, bones, samples, frames) {
  return samples.map((sample, k) => {
    const { world } = transferPoseTools(model, sample, frames[k]);
    return bones.map(bone => {
      const matrix = world(bone.id), pivot = bone.pivot.clone().applyMatrix4(matrix), tip = bone.tip.clone().applyMatrix4(matrix);
      return { pivot, tip, length: pivot.distanceTo(tip) };
    });
  });
}

/** A direction turned from `a` toward `b` by the share `t` (0 = a, 1 = b). */
function turnToward(a, b, t) {
  const q = new Quaternion().setFromUnitVectors(a, b);
  return a.clone().applyQuaternion(new Quaternion().slerp(q, t)).normalize();
}

const mix = (a, b, f) => { const v = a.clone().lerp(b, f); return v.lengthSq() > 1e-12 ? v.normalize() : a.clone(); };

/** Aims the sticks through the animation. Returns the end of each stick at each sample. */
function simulate(bones, sticks, times, looping) {
  const n = bones.length, count = sticks.length;
  const animated = sticks.map(frame => frame.map(s => s.tip.clone().sub(s.pivot).normalize()));
  // How the top of each chain is pushed around: its animated pivot's acceleration, smoothed. A loop's
  // last sample is its first pose again, one loop later.
  const period = looping && count > 2 ? count - 1 : 0, span = times[count - 1] - times[0];
  const at = k => period ? ((k % period) + period) % period : Math.max(0, Math.min(count - 1, k));
  const timeAt = k => period ? times[at(k)] + Math.floor(k / period) * span : times[at(k)];
  const accel = new Map();
  for (const top of new Set(bones.map(bone => bone.top))) {
    let list = [];
    for (let k = 0; k < count; k++) {
      const p0 = sticks[at(k - 1)][top].pivot, p1 = sticks[at(k)][top].pivot, p2 = sticks[at(k + 1)][top].pivot;
      const t0 = timeAt(k - 1), t1 = timeAt(k), t2 = timeAt(k + 1);
      if (t1 - t0 < 1e-6 || t2 - t1 < 1e-6) { list.push(new Vector3()); continue; }
      const v0 = p1.clone().sub(p0).divideScalar(t1 - t0), v1 = p2.clone().sub(p1).divideScalar(t2 - t1);
      list.push(v1.sub(v0).divideScalar((t2 - t0) / 2));
    }
    for (let pass = 0; pass < 3; pass++) list = list.map((a, k) => a.clone().multiplyScalar(2).add(list[at(k - 1)]).add(list[at(k + 1)]).multiplyScalar(0.25));
    accel.set(top, list.map(a => a.length() > 6 * GRAVITY ? a.setLength(6 * GRAVITY) : a));
  }
  // Where each stick aims: its weight's hang, mixed with its animated direction by Slack.
  const targets = sticks.map((_, k) => bones.map((bone, i) => {
    const hang = new Vector3(0, 0, -GRAVITY).sub(accel.get(bone.top)[k]);
    return turnToward(animated[k][i], hang.lengthSq() > 1e-18 ? hang.normalize() : new Vector3(0, 0, -1), bone.slack);
  }));
  // Nothing turns faster than the fastest hand-made movement of a marked bone in this animation.
  let fastest = 0.15;
  for (let k = 1; k < count; k++) {
    const dt = times[k] - times[k - 1];
    if (dt > 1e-6) for (let i = 0; i < n; i++) fastest = Math.max(fastest, sticks[k][i].tip.distanceTo(sticks[k - 1][i].tip) / dt);
  }
  const balls = bones.map((bone, i) => bone.mark.kind === 'ball' ? i : -1).filter(i => i >= 0);
  const pathOf = i => { const path = []; for (let j = i; j >= 0; j = bones[j].parent) path.push(j); return path; };
  const paths = bones.map((_, i) => pathOf(i));
  const d = animated[0].map(v => v.clone()), w = bones.map(() => new Vector3());
  const tips = bones.map(() => new Vector3()), pivots = bones.map(() => new Vector3());
  const axis = new Vector3(), r = new Vector3(), q = new Quaternion();
  const entered = new Map();
  let previous = null;

  const pose = (k0, k1, f) => ({
    A: animated[k0].map((a, i) => mix(a, animated[k1][i], f)),
    T: targets[k0].map((a, i) => mix(a, targets[k1][i], f)),
    pivot: sticks[k0].map((s, i) => s.pivot.clone().lerp(sticks[k1][i].pivot, f)),
    L: sticks[k0].map((s, i) => s.length + (sticks[k1][i].length - s.length) * f),
    R: sticks[k0].map((s, i) => s.tip.clone().lerp(sticks[k1][i].tip, f)),
  });
  const place = p => {
    for (let i = 0; i < n; i++) {
      const holder = bones[i].parent;
      if (holder < 0) pivots[i].copy(p.pivot[i]);
      else if (bones[holder].joined) pivots[i].copy(tips[holder]);
      else pivots[i].copy(p.pivot[i]).sub(p.pivot[holder]).applyQuaternion(q.setFromUnitVectors(p.A[holder], d[holder])).add(pivots[holder]);
      tips[i].copy(pivots[i]).addScaledVector(d[i], p.L[i]);
    }
  };
  const aim = (i, p, dt) => {
    const bone = bones[i], dir = d[i], spin = w[i];
    axis.crossVectors(dir, p.T[i]);
    const s = axis.length(), angle = Math.atan2(s, dir.dot(p.T[i]));
    if (s > 1e-9) axis.multiplyScalar(angle / s);
    else if (angle > 1) { axis.set(1, 0, 0).cross(dir); if (axis.lengthSq() < 1e-9) axis.set(0, 1, 0).cross(dir); axis.setLength(angle); }
    else axis.set(0, 0, 0);
    spin.addScaledVector(axis, bone.omega ** 2 * dt).multiplyScalar(Math.max(0, 1 - 2 * DAMPING * bone.omega * dt));
    spin.addScaledVector(dir, -spin.dot(dir)); // turning about its own length does not move it
    const most = fastest / Math.max(1, p.L[i]);
    if (spin.length() > most) spin.setLength(most);
    const turn = spin.length() * dt;
    if (turn > 1e-9) dir.applyQuaternion(q.setFromAxisAngle(axis.copy(spin).normalize(), turn)).normalize();
    // Limits: a link bends only so far from the one above it (more if the animation bends it more), a top
    // stick only so far from its animated direction. At a limit it stops turning further out and keeps the
    // rest of its speed (halving it all at once made a small change in a setting jump the swing).
    const holder = bone.parent, ref = holder < 0 ? p.A[i] : d[holder];
    const limit = holder < 0 ? bone.reach : Math.max(BEND * radians, p.A[i].angleTo(p.A[holder]) + 10 * radians);
    const off = dir.angleTo(ref);
    if (off > limit) { dir.copy(turnToward(ref, dir, limit / off)); const out = r.crossVectors(ref, dir); if (out.lengthSq() > 1e-12) { out.normalize(); const along = spin.dot(out); if (along > 0) spin.addScaledVector(out, -along); } }
  };
  // Balls that come near push apart along their chains (the lighter one gives way more), never closer than
  // their sizes less Overlap, and so that a small change in a setting gives a small change in the swing
  // (owner, 8 Dec: "the jumps in weight are not good - they jump a lot"):
  // - each ball goes toward the side it has in the pose the swing follows, so balls that cross always go
  //   round each other the same way (a push along where they happened to meet picked a side at random);
  // - the push eases in over a small zone around that distance instead of switching on at it;
  // - Bounce adds speed apart as they come into the zone, by how fast they met, spread over the zone.
  const collide = (p, dt) => {
    for (let pass = 0; pass < PUSHES; pass++) {
      let moved = false;
      for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
        const i = balls[a], j = balls[b], bi = bones[i], bj = bones[j], key = i * n + j;
        const reach = (bi.radius * bi.mark.size + bj.radius * bj.mark.size) * (1 - Math.max(0, Math.min(1, (bi.mark.overlap + bj.mark.overlap) / 2)));
        const zone = reach * SOFT, size = tips[i].distanceTo(tips[j]);
        if (size >= reach + zone || reach < 1e-6) { if (pass === 0) entered.delete(key); continue; }
        const normal = p.R[i].clone().sub(p.R[j]);
        if (normal.lengthSq() < 1e-12) normal.copy(tips[i]).sub(tips[j]);
        if (normal.lengthSq() < 1e-12) continue;
        normal.normalize();
        // Smooth floor: the distance they keep is `size` far out, `reach` deep in, eased between.
        const x = (size - reach) / zone, keep = x <= -1 ? reach : reach + zone * (x + 1) ** 2 / 4, gap = keep - size;
        let kick = 0;
        if (pass === 0) {
          const into = ease((1 - x) / 2), before = entered.get(key) ?? 0;
          entered.set(key, Math.max(before, into));
          if (into > before && previous) {
            const closing = Math.max(0, -normal.dot(tips[i].clone().sub(previous[i]).sub(tips[j].clone().sub(previous[j])).divideScalar(dt)));
            kick = Math.min(fastest, closing * (bi.mark.bounce + bj.mark.bounce) / 2 * 0.5) * (into - before);
          }
        }
        if (gap <= 1e-6 && kick <= 0) continue;
        for (const [ball, sign, share] of [[i, 1, bj.weight / (bi.weight + bj.weight)], [j, -1, bi.weight / (bi.weight + bj.weight)]]) {
          const top = bones[ball].top;
          r.copy(tips[ball]).sub(pivots[top]);
          if (r.lengthSq() < 1e-9) continue;
          axis.crossVectors(r, normal).multiplyScalar(sign);
          if (axis.lengthSq() < 1e-12) continue;
          axis.normalize();
          if (gap > 1e-6) { q.setFromAxisAngle(axis, gap * share / r.length()); for (const k of paths[ball]) d[k].applyQuaternion(q).normalize(); }
          if (kick > 0) for (const k of paths[ball]) w[k].addScaledVector(axis, kick * share / r.length());
        }
        if (gap > 1e-6) moved = true;
      }
      if (!moved) break;
      place(p);
    }
  };
  const step = (p, dt) => {
    for (let i = 0; i < n; i++) aim(i, p, dt);
    place(p);
    if (balls.length > 1) collide(p, dt);
    previous = tips.map(v => v.clone());
  };
  const run = (k0, k1) => {
    const length = Math.max(1e-6, times[k1] - times[k0]), steps = Math.max(1, Math.ceil(length / STEP)), dt = length / steps;
    for (let s = 1; s <= steps; s++) step(pose(k0, k1, s / steps), dt);
  };
  // Settle first: hold the first pose until the swing comes to rest, so the start does not jump.
  const still = pose(0, 0, 0);
  place(still);
  for (let s = 0; s < Math.ceil(SETTLE / STEP); s++) step(still, STEP);
  const record = () => tips.map(v => v.clone());
  if (!period) {
    const out = [record()];
    for (let k = 1; k < count; k++) { run(k - 1, k); out.push(record()); }
    return out;
  }
  // Looping: rounds until one repeats the one before. Its end is then (nearly) its own start; what is
  // left is faded over the last part of the loop into the round before, whose end is exactly this
  // round's start.
  const rounds = [];
  const differs = (a, b) => Math.max(...a.flatMap((points, k) => points.map((v, i) => v.distanceTo(b[k][i]))));
  for (let round = 0; round < LOOPS; round++) {
    const out = [record()];
    for (let k = 1; k < count; k++) { run(k - 1, k); out.push(record()); }
    rounds.push(out);
    if (round && differs(out, rounds[round - 1]) < REPEATS) break;
  }
  if (rounds.length < 2) return rounds[0];
  const last = rounds.at(-1), before = rounds.at(-2), fadeFrom = 1 - FADE;
  const weight = k => { const f = ((times[k] - times[0]) / (span || 1) - fadeFrom) / FADE; if (f <= 0) return 0; const c = Math.min(1, f); return c * c * (3 - 2 * c); };
  return last.map((points, k) => points.map((v, i) => v.clone().lerp(before[k][i], weight(k))));
}

/**
 * Swing on Tune's frames (src/anim-tune.js buildTune): for each sample, the local rotations of the
 * marked bones in `frames[k]` (a Map of id -> { t, r, s }) are replaced by the swung ones. `amount`
 * (the Swing slider, 0..2) scales how far the swing moves them from the animated pose.
 */
export function applySwing(model, swing, { samples, frames, times, looping }) {
  const marks = swingMarks(swing);
  if (!Object.keys(marks).length || !samples.length) return;
  const bones = prepare(model, marks);
  if (!bones.length) return;
  const amount = Math.max(0, Number(swing.amount ?? SWING_DEFAULTS.amount));
  const { sticks, loop } = referenceSticks(model, bones, swing, { samples, frames, times, looping });
  const ends = amount ? simulate(bones, sticks, times, loop) : null;
  if (!ends) return;
  if (loop && !looping) ends[ends.length - 1] = ends[0].map(end => end.clone());
  const share = !looping && swing.keepPose !== false ? swing.stiff !== false ? keepShare(times, PIN_IN, PIN_OUT) : keepShare(times, BLEND) : () => 1;
  const from = new Vector3(), to = new Vector3();
  frames.forEach((over, k) => {
    const tools = transferPoseTools(model, samples[k], over), blend = share(k);
    bones.forEach((bone, i) => {
      const reference = sticks[k][i];
      let goal = reference.tip.clone().lerp(ends[k][i], amount);
      // Keep my pose blends by turning from the reference direction, never through the bone's pivot.
      if (blend < 1) { const made = reference.tip.clone().sub(reference.pivot), swung = goal.sub(reference.pivot); goal = reference.pivot.clone().addScaledVector(turnToward(made.clone().normalize(), swung.clone().normalize(), blend), made.length() + (swung.length() - made.length()) * blend); }
      const matrix = tools.world(bone.id), pivot = bone.pivot.clone().applyMatrix4(matrix), tip = bone.tip.clone().applyMatrix4(matrix);
      from.copy(tip).sub(pivot); to.copy(goal).sub(pivot);
      if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
      const turn = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
      tools.setWorld(bone.id, turn.multiply(transferRotation(matrix)).normalize());
    });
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
  if (swing.stiff === false) return { sticks: own, loop: looping || samePose(own) };
  const stiffFrames = frames.map((over, k) => {
    const copy = new Map(over);
    for (const bone of bones) { const current = over.get(bone.id) || samples[k].local.get(bone.id); copy.set(bone.id, { t: current.t, r: new Quaternion(), s: current.s }); }
    return copy;
  });
  const stiff = animatedSticks(model, bones, samples, stiffFrames);
  const keep = !looping && swing.keepPose !== false;
  if (!keep) return { sticks: stiff, loop: looping || samePose(stiff) };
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
  return { sticks: reference, loop: samePose(reference) };
}

const ease = f => { const c = Math.max(0, Math.min(1, f)); return c * c * (3 - 2 * c); };

/** For tests and reports: the swung ends of the marked bones without writing rotations. */
export function swingEnds(model, swing, { samples, frames, times, looping }) {
  const bones = prepare(model, swingMarks(swing));
  const own = animatedSticks(model, bones, samples, frames), { sticks, loop } = referenceSticks(model, bones, swing, { samples, frames, times, looping });
  return { ids: bones.map(bone => bone.id), radius: bones.map(bone => bone.radius), animated: own, reference: sticks, ends: simulate(bones, sticks, times, loop) };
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
