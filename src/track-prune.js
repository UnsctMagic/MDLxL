import { Vector3 } from 'three';
import { allNodes, nodePivot, sampleTrack } from './animation.js';

// Owner, 4 Dec 2026: "file sizes cannot inflate due to transfers - they need to stay normal."
// Steps such as the floor fit write a key for every sampled frame (1/30 s), also where the motion does not change, so a
// 60-second Decay animation alone gave a bone 1,800 keys. This removes only keys the motion does not need: a key goes
// when the track without it plays the same at every one of its keys and between them, within limits far below what
// can be seen. It never touches the first and last key of an animation's values, a global-sequence track or keys
// outside an animation, and it never adds a key. A kept key of a curved track may get straight tangents for the longer
// stretch it now begins or ends, only where that plays the same. A curved track whose every stretch is a straight step
// (a fitted correction's keys) is stored as a straight (linear) track, which plays the same in less than half the bytes.

const PROPERTIES = ['Translation', 'Rotation', 'Scaling'];
export const PRUNE_LIMITS = Object.freeze({
  // A key goes only where the motion misses by at most this (a planted foot then never sinks measurably): a turn by at
  // most `angle` and a scale by at most `scale`, both less on a joint that carries points far away, so no point it
  // carries moves more than `distance`.
  angle: 0.001 * Math.PI / 180, // radians: 0.001 degree
  distance: 0.0005,             // model units, for Translation
  scale: 1e-4,                 // for Scaling
  span: 10000,                 // ms: the longest stretch one pair of kept keys may cover
});

const isTrack = track => track && Array.isArray(track.Keys);
const v3 = a => new Vector3(a[0], a[1], a[2]);

/** How far a turn of each joint can carry a point: the farthest skinned vertex or joint below it, at rest (an upper bound
 * along the joint chain). Keys are fitted so a joint's turn misses by at most `budget / reach`, which moves no point more
 * than `budget`. */
export function reachOf(M) {
  const nodes = allNodes(M), byId = new Map(nodes.map(n => [n.ObjectId, n])), pivot = new Map(nodes.map(n => [n.ObjectId, v3(nodePivot(M, n, n.ObjectId))]));
  const own = new Map(), children = new Map();
  for (const n of nodes) if (n.Parent != null && byId.has(n.Parent)) (children.get(n.Parent) || children.set(n.Parent, []).get(n.Parent)).push(n.ObjectId);
  for (const g of M.Geosets || []) {
    const count = (g.Vertices?.length || 0) / 3, skin = g.SkinWeights, at = new Vector3();
    for (let v = 0; v < count; v++) {
      const bones = skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(g.Groups?.[g.VertexGroup?.[v]] || []);
      at.fromArray(g.Vertices, v * 3);
      for (const id of bones) if (pivot.has(id)) own.set(id, Math.max(own.get(id) || 0, at.distanceTo(pivot.get(id))));
    }
  }
  const reach = new Map(), visit = id => {
    if (reach.has(id)) return reach.get(id);
    reach.set(id, own.get(id) || 0);
    let r = own.get(id) || 0;
    for (const c of children.get(id) || []) r = Math.max(r, pivot.get(id).distanceTo(pivot.get(c)) + visit(c));
    reach.set(id, r);
    return r;
  };
  for (const n of nodes) visit(n.ObjectId);
  return reach;
}

function quatAngle(a, b) {
  // The angle of inverse(a) * b, stable near zero (both unit quaternions, either sign).
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  const w = aw * bw + ax * bx + ay * by + az * bz;
  const x = aw * bx - ax * bw - ay * bz + az * by, y = aw * by - ay * bw - az * bx + ax * bz, z = aw * bz - az * bw - ax * by + ay * bx;
  return 2 * Math.atan2(Math.hypot(x, y, z), Math.abs(w));
}

function differs(property, a, b, limits) {
  if (property === 'Rotation') return quatAngle(a, b) > limits.angle;
  const limit = property === 'Scaling' ? limits.scale : limits.distance;
  for (let i = 0; i < 3; i++) if (Math.abs(a[i] - b[i]) > limit) return true;
  return false;
}

/** The tangents that make a curved stretch from key `a` to key `b` a straight (constant-speed) step, as `sampleTrack`
 * plays them: Hermite takes the step as both tangents, Bezier the thirds, a rotation its two ends (a plain slerp). */
function straightTangents(type, property, a, b) {
  if (property === 'Rotation') return [Float32Array.from(a.Vector), Float32Array.from(b.Vector)];
  const step = Array.from(a.Vector, (v, i) => b.Vector[i] - v);
  if (type === 3) return [Float32Array.from(a.Vector, (v, i) => v + step[i] / 3), Float32Array.from(b.Vector, (v, i) => v - step[i] / 3)];
  return [Float32Array.from(step), Float32Array.from(step)];
}

/** Keys of one animation's stretch of `track` that the motion needs: `kept` (indices into `keys`, always the first and
 * the last) and `straight`, the kept indices whose stretch to the next kept key plays as a straight step. */
function neededKeys(track, keys, property, interval, limits) {
  const options = { interval, fallback: [0, 0, 0], quaternion: property === 'Rotation' };
  const sample = (t, f) => Array.from(sampleTrack(t, f, options));
  const curved = (track.LineType === 2 || track.LineType === 3) && keys.every(k => k.InTan && k.OutTan);
  // What the track plays now: at every key and between neighbours. A straight stretch strays most at a key, a curved one
  // anywhere along its bend, so a curved gap is checked at eight points (one at its middle only missed a 0.2-unit bend).
  const between = curved ? 8 : 2, frames = [], at = [];
  for (let i = 0; i < keys.length; i++) {
    at.push(frames.length); frames.push(keys[i].Frame);
    const gap = i + 1 < keys.length ? keys[i + 1].Frame - keys[i].Frame : 0;
    if (gap > 1) for (let j = 1; j < between; j++) frames.push(keys[i].Frame + gap * j / between);
  }
  const reference = frames.map(f => sample(track, f));
  const plays = (anchor, end, straight) => {
    let left = keys[anchor], right = keys[end];
    if (straight) {
      const [out, incoming] = straightTangents(track.LineType, property, left, right);
      left = { ...left, OutTan: out }; right = { ...right, InTan: incoming };
    }
    const pair = { ...track, Keys: [left, right] };
    for (let i = at[anchor] + 1; i < at[end]; i++)
      if (differs(property, sample(pair, frames[i]), reference[i], limits)) return false;
    return true;
  };
  // How the stretch from `anchor` to `end` can play with the keys between them gone: 'own' tangents, 'line' (straight
  // ones, curved tracks only) or null (it cannot).
  const fit = (anchor, end) => keys[end].Frame - keys[anchor].Frame > limits.span ? null
    : plays(anchor, end, false) ? 'own' : curved && plays(anchor, end, true) ? 'line' : null;
  const kept = [0], straight = new Set(), last = keys.length - 1;
  let anchor = 0;
  while (anchor < last) {
    // The farthest key the stretch reaches: double the reach while it fits, then halve the gap to the first miss.
    // Every chosen stretch is checked; a longer one that would also fit past a miss is simply not looked for.
    let good = anchor + 1, mode = 'own', bad = null;
    for (let step = 2; ; step *= 2) {
      const end = Math.min(anchor + step, last), how = fit(anchor, end);
      if (!how) { bad = end; break; }
      good = end; mode = how;
      if (end === last) break;
    }
    while (bad !== null && bad - good > 1) {
      const mid = (good + bad) >> 1, how = fit(anchor, mid);
      if (how) { good = mid; mode = how; } else bad = mid;
    }
    if (mode === 'line') straight.add(anchor);
    kept.push(good); anchor = good;
  }
  return { kept, straight };
}

/** Whether every stretch of a curved track plays as a straight step (see `straightTangents`), so a linear track of the
 * same keys plays the same. Every key must lie in an animation; stretches across animations never play. */
function playsStraight(track, property, intervals) {
  if (track.LineType !== 2 && track.LineType !== 3) return false;
  const keys = track.Keys, near = (a, b) => a && b && a.length === b.length && Array.prototype.every.call(a, (v, i) => Math.abs(v - b[i]) <= 1e-5 * Math.max(1, Math.abs(v)));
  const at = key => intervals.findIndex(([a, z]) => key.Frame >= a && key.Frame <= z);
  for (let i = 0; i < keys.length; i++) {
    if (at(keys[i]) < 0) return false;
    if (i + 1 >= keys.length || at(keys[i + 1]) !== at(keys[i])) continue;
    const [out, incoming] = straightTangents(track.LineType, property, keys[i], keys[i + 1]);
    if (!near(keys[i].OutTan, out) || !near(keys[i + 1].InTan, incoming)) return false;
  }
  return true;
}

/** Removes keys no motion needs from every bone, helper and other node track of `model` (in place, new Keys arrays),
 * in every animation or only in `only` (a list of intervals). Returns how many keys went. */
export function pruneUnneededKeys(model, limits = PRUNE_LIMITS, { only = null } = {}) {
  const intervals = only || (model.Sequences || []).map(s => s?.Interval).filter(Boolean);
  const reach = reachOf(model);
  let removed = 0;
  for (const node of allNodes(model)) for (const property of PROPERTIES) {
    const track = node[property];
    if (!isTrack(track) || track.GlobalSeqId != null && track.GlobalSeqId >= 0 || track.Keys.length < 3) continue;
    const far = limits.distance / Math.max(reach.get(node.ObjectId) || 0, 1e-9);
    const own = { ...limits, angle: Math.min(limits.angle, far), scale: Math.min(limits.scale, far) };
    const keep = new Set(track.Keys), retuned = new Map();
    const copy = key => { if (!retuned.has(key)) retuned.set(key, { ...key }); return retuned.get(key); };
    for (const interval of intervals) {
      const [a, z] = interval;
      const inside = track.Keys.filter(k => k.Frame >= a && k.Frame <= z);
      if (inside.length < 3) continue;
      const { kept, straight } = neededKeys(track, inside, property, interval, own);
      const needed = new Set(kept);
      inside.forEach((key, i) => { if (!needed.has(i)) keep.delete(key); });
      kept.forEach((i, n) => {
        if (!straight.has(i)) return;
        const left = inside[i], right = inside[kept[n + 1]];
        const [out, incoming] = straightTangents(track.LineType, property, left, right);
        copy(left).OutTan = out; copy(right).InTan = incoming;
      });
    }
    if (keep.size === track.Keys.length) continue;
    removed += track.Keys.length - keep.size;
    node[property] = { ...track, Keys: track.Keys.filter(k => keep.has(k)).map(k => retuned.get(k) || k) };
  }
  // Straight curved tracks as linear ones (only when every animation was cleaned: `only` leaves the others as they are).
  if (!only) for (const node of allNodes(model)) for (const property of PROPERTIES) {
    const track = node[property];
    if (!isTrack(track) || track.GlobalSeqId != null && track.GlobalSeqId >= 0 || !playsStraight(track, property, intervals)) continue;
    node[property] = { ...track, LineType: 1, Keys: track.Keys.map(({ InTan, OutTan, ...key }) => key) };
  }
  return removed;
}
