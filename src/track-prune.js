import { allNodes, sampleTrack } from './animation.js';

// Owner, 4 Dec 2026: "file sizes cannot inflate due to transfers - they need to stay normal."
// Steps such as the floor fit write a key for every sampled frame (1/30 s), also where the motion does not change, so a
// 60-second Decay animation alone gave a bone 1,800 keys. This removes only keys the motion does not need: a key goes
// when the track without it plays the same at every one of its keys and between them, within limits far below what
// can be seen. It never touches the first and last key of an animation's values, a global-sequence track or keys
// outside an animation, and it never adds a key. A kept key of a curved track may get straight tangents for the longer
// stretch it now begins or ends, only where that plays the same.

const PROPERTIES = ['Translation', 'Rotation', 'Scaling'];
export const PRUNE_LIMITS = Object.freeze({
  angle: 0.01 * Math.PI / 180, // radians: 0.01 degree
  distance: 0.005,             // model units, for Translation
  scale: 1e-4,                 // for Scaling
  span: 10000,                 // ms: the longest stretch one pair of kept keys may cover
});

const isTrack = track => track && Array.isArray(track.Keys);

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

/** Removes keys no motion needs from every bone, helper and other node track of `model` (in place, new Keys arrays),
 * in every animation or only in `only` (a list of intervals). Returns how many keys went. */
export function pruneUnneededKeys(model, limits = PRUNE_LIMITS, { only = null } = {}) {
  const intervals = only || (model.Sequences || []).map(s => s?.Interval).filter(Boolean);
  let removed = 0;
  for (const node of allNodes(model)) for (const property of PROPERTIES) {
    const track = node[property];
    if (!isTrack(track) || track.GlobalSeqId != null && track.GlobalSeqId >= 0 || track.Keys.length < 3) continue;
    const keep = new Set(track.Keys), retuned = new Map();
    const copy = key => { if (!retuned.has(key)) retuned.set(key, { ...key }); return retuned.get(key); };
    for (const interval of intervals) {
      const [a, z] = interval;
      const inside = track.Keys.filter(k => k.Frame >= a && k.Frame <= z);
      if (inside.length < 3) continue;
      const { kept, straight } = neededKeys(track, inside, property, interval, limits);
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
  return removed;
}
