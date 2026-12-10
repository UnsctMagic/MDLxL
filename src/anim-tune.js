import { Quaternion, Vector3 } from 'three';
import { allNodes, isGlobalTrack, nodePivot, TRANSFORM_DEFAULTS } from './animation.js';
import { buildTransfer, clearTransferCache, newSequenceExtents, transferNodeTracks, solveTransferLimb, transferAimAngles, transferPartOffset, transferGripArm, transferLimbAxes, transferPartOffsets,
  transferPoseTools, transferRotation, transferRotationAmount, transferSample, transferWorldPosition } from './anim-transfer.js';
import { motionFootfalls, motionRig } from './motion-rig.js';
import { tuneRig } from './tune-plates.js';

const radians = Math.PI / 180;
const identity = new Quaternion();
const nonzero = values => values?.some(value => Number(value) !== 0);

export function tuneInnerJoints(part) {
  return part?.kind === 'limb' ? part.joints.slice(1).filter(id => part.tip || id !== part.marker) : [];
}

function localTip(part, ref) {
  return part.tip?.clone().applyMatrix4(ref.world.get(part.marker).clone().invert());
}

function point(model, nodes, world, id) {
  return new Vector3().fromArray(nodePivot(model, nodes.get(id), id)).applyMatrix4(world(id));
}

function endpoint(model, nodes, world, part, tip) {
  return tip ? tip.clone().applyMatrix4(world(part.marker)) : point(model, nodes, world, part.marker);
}

function averageRotation(samples, id) {
  const first = samples[0].local.get(id).r, sum = [0, 0, 0, 0];
  for (const sample of samples) {
    const rotation = sample.local.get(id).r, sign = rotation.dot(first) < 0 ? -1 : 1;
    rotation.toArray().forEach((value, i) => { sum[i] += value * sign; });
  }
  return new Quaternion(...sum).normalize();
}

/** The main direction a list of equal-length number lists varies along (power iteration on their
 * covariance), and each list's position along it. Null when they barely vary. */
function principal(vectors) {
  const n = vectors.length, dim = vectors[0]?.length || 0;
  if (n < 2 || !dim) return null;
  const mean = new Array(dim).fill(0);
  for (const v of vectors) v.forEach((x, i) => { mean[i] += x / n; });
  const centred = vectors.map(v => v.map((x, i) => x - mean[i]));
  let axis = new Array(dim).fill(0).map((_, i) => centred.reduce((sum, v) => sum + Math.abs(v[i]), 0) + 1e-9);
  for (let pass = 0; pass < 40; pass++) {
    const next = new Array(dim).fill(0);
    for (const v of centred) { const d = v.reduce((sum, x, i) => sum + x * axis[i], 0); v.forEach((x, i) => { next[i] += d * x; }); }
    const size = Math.hypot(...next);
    if (size < 1e-18) return null;
    axis = next.map(x => x / size);
  }
  return { axis, at: centred.map(v => v.reduce((sum, x, i) => sum + x * axis[i], 0)) };
}

/** Sync's beat: where the chest (else the hips) is in its main movement at each sample, 0..1, with 1
 * the higher end. Its top joint's path through the animation; null when it hardly moves. */
function syncBeat(model, rig, samples) {
  const leader = rig.parts.chest || rig.parts.hips;
  if (!leader) return null;
  const id = leader.joints.at(-1), points = samples.map(s => transferWorldPosition(model, s, id));
  const found = principal(points.map(p => p.toArray()));
  if (!found) return null;
  const lo = Math.min(...found.at), hi = Math.max(...found.at);
  if (hi - lo < 0.01) return null;
  const up = found.axis[2] < 0 ? -1 : 1;
  return { key: leader.key, at: found.at.map(x => up > 0 ? (x - lo) / (hi - lo) : (hi - x) / (hi - lo)) };
}

/** How far each part moves off the beat when Sync is below 0, as a share of the animation: parts
 * spread both ways (early and late) by a fixed pattern, so the same setting always looks the same. */
function syncSpread(rig, key) {
  const index = Object.keys(rig.parts).filter(other => rig.parts[other].kind !== 'plate').sort().indexOf(key), f = ((index + 1) * 0.6180339887) % 1 * 2 - 1;
  return Math.sign(f || 1) * (0.3 + 0.7 * Math.abs(f)) * 0.25;
}

/**
 * Sync for one part, -1..1. Plus (Follow): the part swings between its own two furthest poses in
 * time with the beat (which end goes with the beat's top is the one its own movement already leans
 * to); 1 is fully on the beat, between blends with its own movement. Minus: the part's own movement
 * runs early or late by up to a quarter of the animation (wrapping when it loops, holding the end
 * pose when it does not). Hips also carry the body's position.
 */
function prepareSync(rig, samples, nodes, model, part, sync, beat, looping) {
  if (!sync || (sync > 0 && (!beat || beat.key === part.key))) return null;
  const joints = part.joints.filter(id => !isGlobalTrack(nodes.get(id)?.Rotation, model));
  const body = part.key === 'hips' && rig.body != null && !isGlobalTrack(nodes.get(rig.body)?.Translation, model) ? rig.body : null;
  if (!joints.length && body == null) return null;
  const n = samples.length;
  if (sync < 0) {
    const shift = Math.round(-sync * syncSpread(rig, part.key) * (n - 1)), period = looping ? n - 1 : 0;
    const from = k => period > 0 ? (((k + shift) % period) + period) % period : Math.max(0, Math.min(n - 1, k + shift));
    return (k, over) => {
      const at = samples[from(k)], here = samples[k];
      for (const id of joints) over.set(id, { ...(over.get(id) || here.local.get(id)), r: at.local.get(id).r.clone() });
      if (body != null) over.set(body, { ...(over.get(body) || here.local.get(body)), t: at.local.get(body).t.clone() });
    };
  }
  const means = joints.map(id => averageRotation(samples, id));
  const pose = sample => joints.flatMap((id, j) => { const r = sample.local.get(id).r; return (r.dot(means[j]) < 0 ? r.clone().set(-r.x, -r.y, -r.z, -r.w) : r).toArray(); });
  const found = principal(samples.map(pose));
  if (!found) return null;
  const at = found.at, low = at.indexOf(Math.min(...at)), high = at.indexOf(Math.max(...at));
  const mean = at.reduce((a, b) => a + b, 0) / n, beatMean = beat.at.reduce((a, b) => a + b, 0) / n;
  const leans = at.reduce((sum, x, k) => sum + (x - mean) * (beat.at[k] - beatMean), 0) >= 0;
  return (k, over) => {
    const w = leans ? beat.at[k] : 1 - beat.at[k], here = samples[k];
    for (const id of joints) {
      const follow = samples[low].local.get(id).r.clone().slerp(samples[high].local.get(id).r, w), current = over.get(id) || here.local.get(id);
      over.set(id, { ...current, r: current.r.clone().slerp(follow, sync) });
    }
    if (body != null) {
      const follow = samples[low].local.get(body).t.clone().lerp(samples[high].local.get(body).t, w), current = over.get(body) || here.local.get(body);
      over.set(body, { ...current, t: current.t.clone().lerp(follow, sync) });
    }
  };
}

const RANGE_FADE = 250;

/** A part's own range [from, to] in ms, or null when its changes cover the whole animation. */
export function tuneRange(range, length) {
  if (!Array.isArray(range)) return null;
  const from = Math.max(0, Number(range[0]) || 0), end = Number(range[1]);
  const to = Math.min(length, Number.isFinite(end) ? end : length);
  return from <= 0 && to >= length ? null : [from, Math.max(from, to)];
}

/**
 * How much of a part's slider changes (Motion, Sync, Raise / Turn / Roll, Bend) counts at `time`:
 * 1 inside its range, 0 outside, fading smoothly over up to 250 ms inside each edge. An edge on the
 * animation's own start or end does not fade, unless the animation loops: a loop's first and last
 * moment are the same one, so both stay untouched. No range: 1 everywhere.
 */
export function tuneRangeWeight(range, time, length, looping) {
  const span = tuneRange(range, length);
  if (!span) return 1;
  const [from, to] = span, fade = Math.min(RANGE_FADE, (to - from) / 2);
  if (!(fade > 0)) return 0;
  const smooth = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  const rise = from <= 0 && !looping ? 1 : smooth((time - from) / fade);
  const fall = to >= length && !looping ? 1 : smooth((to - time) / fade);
  return Math.min(rise, fall);
}

function preparePart(model, rig, ref, samples, nodes, part, edit, beat, looping) {
  const rotationAllowed = id => !isGlobalTrack(nodes.get(id)?.Rotation, model);
  const motion = edit.donor ? 1 : edit.motion ?? 1;
  const sync = edit.donor ? null : prepareSync(rig, samples, nodes, model, part, Math.max(-1, Math.min(1, Number(edit.sync) || 0)), beat, looping);
  const means = new Map();
  if (motion !== 1) for (const id of part.joints.filter(rotationAllowed)) means.set(id, averageRotation(samples, id));
  let centre;
  if (motion !== 1 && part.key === 'hips' && !isGlobalTrack(nodes.get(rig.body)?.Translation, model)) {
    centre = samples.reduce((sum, s) => sum.add(s.local.get(rig.body).t), new Vector3()).divideScalar(samples.length);
  }
  const bends = [];
  if (nonzero(edit.bend)) {
    const points = part.joints.map(id => transferWorldPosition(model, ref, id));
    if (part.tip) points.push(part.tip);
    tuneInnerJoints(part).forEach((id, i) => {
      if (!edit.bend[i] || !rotationAllowed(id)) return;
      const u = points[i + 1].clone().sub(points[i]), v = points[i + 2].clone().sub(points[i + 1]);
      const axis = u.angleTo(v) < 5 * radians ? transferLimbAxes(rig, part, ref, model).raiseAxis : u.cross(v).normalize();
      axis.transformDirection(ref.world.get(id).clone().invert());
      bends.push([id, new Quaternion().setFromAxisAngle(axis, edit.bend[i] * radians)]);
    });
  }
  const degrees = edit.donor ? [0,0,0] : edit.offset;
  const offsets = transferPartOffsets(model, rig, part, ref, { offset: degrees, fixes: edit.fixes });
  const top = part.joints[0], refAnchor = part.anchor == null ? identity : transferRotation(ref.world.get(part.anchor));
  const turnTop = (sample, over, offset) => {
    if (!rotationAllowed(top) || offset.equals(identity)) return;
    const tools = transferPoseTools(model, sample, over);
    const frame = part.anchor == null ? identity.clone() : transferRotation(tools.world(part.anchor)).multiply(refAnchor.clone().invert());
    const turn = frame.clone().multiply(offset).multiply(frame.invert());
    tools.setWorld(top, turn.multiply(transferRotation(tools.world(top))));
  };
  const moveJoints = (sample, over, k) => {
    const local = id => over.get(id) || sample.local.get(id);
    if (sync) sync(k, over);
    for (const [id, mean] of means) over.set(id, { ...local(id), r: transferRotationAmount(mean, local(id).r, motion) });
    if (centre) {
      const current = local(rig.body);
      over.set(rig.body, { ...current, t: centre.clone().lerp(current.t, motion) });
    }
  };
  const bendJoints = (sample, over) => {
    for (const [id, delta] of bends) {
      const current = over.get(id) || sample.local.get(id);
      over.set(id, { ...current, r: current.r.clone().multiply(delta).normalize() });
    }
  };
  // The part's own range (not for a borrowed part: its clip has its own start, end and ease).
  const ranged = !edit.donor && Array.isArray(edit.range);
  const touched = ranged ? [...new Set([...part.joints, ...(part.key === 'hips' && rig.body != null ? [rig.body] : [])])] : [];
  const fixesOnly = ranged ? transferPartOffsets(model, rig, part, ref, { offset: [0,0,0], fixes: edit.fixes }) : null;
  const apply = (sample, over, time, length, looping, k) => {
    const weight = ranged ? tuneRangeWeight(edit.range, time, length, looping) : 1;
    if (weight >= 1) {
      moveJoints(sample, over, k);
      turnTop(sample, over, offsets.offsetAt(time, length, looping));
      bendJoints(sample, over);
      return;
    }
    // Outside the range, or in its fade: the sliders count for `weight`; moment fixes keep their own time.
    if (weight > 0) {
      const before = new Map(touched.map(id => [id, over.get(id) || sample.local.get(id)]));
      moveJoints(sample, over, k);
      bendJoints(sample, over);
      for (const [id, was] of before) {
        const now = over.get(id);
        if (!now || now === was) continue;
        over.set(id, { ...now, r: was.r.clone().slerp(now.r, weight), t: was.t.clone().lerp(now.t, weight) });
      }
    }
    const scaled = weight > 0 ? transferPartOffsets(model, rig, part, ref, { offset: (degrees || [0,0,0]).map(value => (Number(value) || 0) * weight), fixes: edit.fixes }) : fixesOnly;
    turnTop(sample, over, scaled.offsetAt(time, length, looping));
  };
  return { part, edit, apply };
}

function stageLocals(sample, built, k) {
  const over = new Map();
  for (const [id, dense] of built.tracks) {
    const value = { ...sample.local.get(id) };
    if (dense.Rotation) value.r = new Quaternion().fromArray(dense.Rotation, k * 4).normalize();
    if (dense.Translation) value.t = new Vector3().fromArray(dense.Translation, k * 3);
    over.set(id, value);
  }
  return over;
}

function stanceSamples(model, sequence, rig, part, samples, times) {
  const start = model.Sequences[sequence].Interval[0], foot = part.marker;
  const landings = new Set(motionFootfalls(model, sequence, { ...rig, feet: [foot] }).map(frame => frame - start));
  const heights = samples.map(s => transferWorldPosition(model, s, foot).z);
  const lo = Math.min(...heights), hi = Math.max(...heights);
  let down = heights[0] <= lo + (hi - lo) * 0.12;
  return times.map((time, k) => {
    if (landings.has(time)) down = true;
    if (heights[k] > lo + (hi - lo) * 0.4) down = false;
    return down;
  });
}

function collectTracks(samples, frames, built) {
  const tracks = new Map(built.tracks), changed = new Map();
  for (const [k, over] of frames.entries()) for (const [id, value] of over) {
    const original = samples[k].local.get(id), dense = built.tracks.get(id);
    const rotation = dense?.Rotation ? new Quaternion().fromArray(dense.Rotation, 4*k).normalize() : original.r;
    const translation = dense?.Translation ? new Vector3().fromArray(dense.Translation, 3*k) : original.t;
    const props = changed.get(id) || new Set();
    if (1 - Math.abs(rotation.dot(value.r)) > 1e-12) props.add('Rotation');
    if (translation.distanceToSquared(value.t) > 1e-16) props.add('Translation');
    if (props.size) changed.set(id, props);
  }
  for (const [id, props] of changed) {
    const dense = { ...tracks.get(id) };
    for (const property of props) {
      const rotation = property === 'Rotation', width = rotation ? 4 : 3;
      const values = new Float32Array(samples.length * width);
      let prev;
      frames.forEach((over, k) => {
        const local = over.get(id) || samples[k].local.get(id);
        const value = rotation ? local.r : local.t;
        value.toArray(values, k * width);
        if (rotation) {
          if (prev && prev.dot(value) < 0) for (let j = 0; j < width; j++) values[k * width+j] *= -1;
          prev = new Quaternion().fromArray(values, k * width);
        }
      });
      dense[property] = values;
    }
    tracks.set(id, dense);
  }
  return { ...built, tracks, driven: [...tracks.keys()] };
}

/** Retarget owns donor sampling, timing, mirroring and the part switches. */
export function tuneRecipe(model, sequence, tune) {
  const [start, end] = model.Sequences[sequence].Interval;
  return {
    base: { sequence, actor: tune.actor },
    length: end - start,
    sources: tune.sources || {},
    parts: Object.fromEntries(Object.entries(tune.parts || {}).filter(([, edit]) => edit.donor)
      .map(([key, edit]) => [key, edit.donor])),
  };
}

/** Dense engine shared by Tune preview, aiming and Save. Does not mutate model or Stage A. */
export function buildTune(model, sequence, tune = {}, { sources = new Map(), stageA } = {}) {
  const { Interval: [start,end], NonLooping } = model.Sequences[sequence];
  const base = { sequence, actor: tune.actor };
  const built = stageA || buildTransfer(model, sources, tuneRecipe(model, sequence, tune));
  const parts = tune.parts || {};
  const edited = Object.entries(parts).filter(([,p]) => (p.motion ?? 1) !== 1 || nonzero(p.offset) || nonzero(p.bend) || p.fixes?.length || (!p.donor && Number(p.sync)));
  if (!edited.length) return built;
  const rig = tuneRig(model, base), ref = transferSample(model, rig.reference.sequence, rig.reference.frame);
  const nodes = new Map(allNodes(model).map(n => [n.ObjectId,n]));
  const looping = !NonLooping, { times,length } = built;
  const samples = times.map(t => transferSample(model, sequence, start + (looping && t === length ? 0 : t)));
  const rank = key => ({ hips:0, chest:1, head:2 }[key] ?? (rig.parts[key]?.kind === 'plate' ? 4 : 3));
  const stageSamples = built.driven.length ? samples.map((sample, index) => {
    const local = new Map([...sample.local, ...stageLocals(sample, built, index)]);
    return { ...sample, local };
  }) : samples;
  const beat = edited.some(([,edit]) => !edit.donor && Number(edit.sync) > 0) ? syncBeat(model, rig, stageSamples) : null;
  const edits = edited.filter(([key]) => rig.parts[key]).sort(([a],[b]) => rank(a)-rank(b))
    .map(([key,edit]) => preparePart(model,rig,ref,stageSamples,nodes,rig.parts[key],edit,beat,looping));
  const plant = [];
  if (edits.some(({part}) => part.key === 'hips' || part.key === 'chest') && rig.actor !== 'seated') {
    const feet = motionRig(model, sequence);
    for (const part of Object.values(rig.parts)) if (part.limbKind === 'leg' && (parts[part.key]?.plant ?? parts[part.key]?.donor?.plant) !== false) {
      const joints = part.joints.filter(id => !isGlobalTrack(nodes.get(id)?.Rotation, model));
      if (joints.length === part.joints.length) plant.push({ part, joints, stance: stanceSamples(model,sequence,feet,part,samples,times) });
    }
  }
  const arms = [];
  for (const {part,edit} of edits) {
    const grip = part.weapon?.grip, other = grip && rig.parts[grip.arm];
    if (!other || (edit.grip ?? edit.donor?.grip) === false) continue;
    const joints = other.joints.filter(id => !isGlobalTrack(nodes.get(id)?.Rotation,model));
    if (joints.length < 2) continue;
    const reach = joints.slice(1).reduce((sum,id,i) => sum + transferWorldPosition(model,ref,id).distanceTo(transferWorldPosition(model,ref,joints[i])), 0);
    arms.push({ entry: { own: part }, grip: { part: other, point: new Vector3(...grip.point), joints, reach } });
  }
  const frames = samples.map((sample,k) => {
    const over = stageLocals(sample,built,k), goals = [];
    for (const {part,joints,stance} of plant) {
      if (!stance[k]) continue;
      const leg = new Map(over);
      edits.find(e => e.part === part)?.apply(sample,leg,times[k],length,looping,k);
      const goal = point(model,nodes,transferPoseTools(model,sample,leg).world,part.marker);
      goals.push({ joints,goal });
    }
    for (const edit of edits) edit.apply(sample,over,times[k],length,looping,k);
    const tools = transferPoseTools(model,sample,over);
    for (const {joints,goal} of goals) solveTransferLimb(model,joints,goal,{...tools,over,base:sample});
    return over;
  });
  const gripFrame = (k,over) => {
    const tools = transferPoseTools(model,samples[k],over);
    for (const arm of arms) transferGripArm(model,arm,{w:1},tools,samples[k],over);
  };
  if (arms.length) {
    if (looping) for (let k = Math.max(0,frames.length-7); k < frames.length-1; k++) gripFrame(k,new Map(frames[k]));
    frames.forEach((over,k) => gripFrame(k,over));
  }
  if (looping && frames.length > 1) frames[frames.length-1] = frames[0];
  return collectTracks(samples,frames,built);
}

/** Replace the dense result in an existing animation. The caller owns the editor transaction. */
export function applyTune(model, sequenceIndex, built) {
  const replacements = transferNodeTracks(model, sequenceIndex, built);
  if (!replacements.length) return;
  const sequence = model.Sequences[sequenceIndex];
  const [start, end] = sequence.Interval;
  const nodes = new Map(allNodes(model).map(node => [node.ObjectId, node]));
  for (const { id, property, track } of replacements) {
    const node = nodes.get(id);
    if (!node[property]?.Keys) {
      const current = node[property];
      const value = ArrayBuffer.isView(current) || Array.isArray(current) ? current : TRANSFORM_DEFAULTS[property];
      const boundaries = new Set();
      for (const other of model.Sequences) {
        for (const frame of other.Interval) if (frame < start || frame > end) boundaries.add(frame);
      }
      for (const frame of boundaries) track.Keys.push({ Frame: frame, Vector: new Float32Array(value) });
      track.Keys.sort((a, b) => a.Frame - b.Frame);
    }
    node[property] = track;
  }
  clearTransferCache(model);
  const fields = ['BoundsRadius', 'MinimumExtent', 'MaximumExtent'];
  const absent = fields.filter(field => !Object.hasOwn(sequence, field));
  const geosets = (model.Geosets || []).filter(g => g.Anims?.length > sequenceIndex && !g.Anims[sequenceIndex])
    .map(g => [g.Anims, Object.hasOwn(g.Anims, sequenceIndex), g.Anims[sequenceIndex]]);
  if (absent.length === fields.length && !model.Geosets?.some(g => g.Anims?.[sequenceIndex])) return;
  newSequenceExtents(model, sequenceIndex);
  for (const field of absent) delete sequence[field];
  for (const [entries, present, value] of geosets) {
    if (present) entries[sequenceIndex] = value;
    else delete entries[sequenceIndex];
  }
}

function tuneMoment(model, sources, tune, key, time, rig, ref) {
  const part = rig.parts[key], built = buildTune(model, tune.sequence, tune, { sources });
  const sequence = model.Sequences[tune.sequence], length = built.length, looping = !sequence.NonLooping;
  const sample = transferSample(model, tune.sequence, sequence.Interval[0] + (looping && time === length ? 0 : time));
  const high = built.times.findIndex(t => t >= time), right = high < 0 ? built.times.length-1 : high;
  const left = Math.max(0, right-1), span = built.times[right]-built.times[left];
  const w = span ? Math.max(0, Math.min(1, (time-built.times[left])/span)) : 0;
  const over = stageLocals(sample,built,left), later = stageLocals(sample,built,right);
  for (const [id, value] of over) {
    const props = built.tracks.get(id), next = later.get(id);
    if (props.Rotation) value.r.slerp(next.r,w);
    if (props.Translation) value.t.lerp(next.t,w);
  }
  const { world } = transferPoseTools(model,sample,over);
  const nodes = new Map(allNodes(model).map(n => [n.ObjectId,n]));
  const root = point(model,nodes,world,part.joints[0]);
  const joint = tuneInnerJoints(part)[0];
  const anchor = part.anchor == null ? identity.clone() : transferRotation(world(part.anchor)).multiply(transferRotation(ref.world.get(part.anchor)).invert());
  return { root, end: endpoint(model,nodes,world,part,localTip(part,ref)), middle: joint == null ? null : point(model,nodes,world,joint), anchor, length, looping };
}

export function tuneEndPoint(model,sources,tune,key,time) {
  const rig = tuneRig(model,{sequence:tune.sequence,actor:tune.actor});
  const ref = transferSample(model,rig.reference.sequence,rig.reference.frame);
  const at = tuneMoment(model,sources,tune,key,time,rig,ref);
  return { root:at.root.toArray(), end:at.end.toArray(), anchor:at.anchor.toArray() };
}

export function tuneAim(model,sources,tune,key,time,point,{scope='whole'} = {}) {
  const rig = tuneRig(model,{sequence:tune.sequence,actor:tune.actor}), part = rig.parts[key];
  const ref = transferSample(model,rig.reference.sequence,rig.reference.frame);
  const target = new Vector3().fromArray(point), initial = tune.parts[key] || {};
  let edit = initial, clamped = false;
  // Whole movement sets the sliders, which count in full only inside the part's range: solve them
  // there (the range left out), so the values are right wherever the range lets them through.
  const inFull = value => scope === 'whole' && value.range ? { ...value, range: undefined } : value;
  const evaluate = () => tuneMoment(model,sources,{ ...tune, parts:{...tune.parts,[key]:inFull(edit)} },key,time,rig,ref);
  let pose = evaluate();
  const bounded = v => { const c = Math.max(-90,Math.min(90,v)); if (Math.abs(v-c)>1e-6) clamped=true; return c; };
  if (scope === 'whole' && pose.middle) {
    // Segment lengths at this moment, not at the reference pose: an animation that moves or scales
    // a joint changes them (Footman left arm at 450 ms: upper arm 17.12 against 18.08 at rest).
    for (let pass=0; pass<2; pass++) {
      const a = pose.root.distanceTo(pose.middle), b = pose.middle.distanceTo(pose.end);
      if (a*b <= 1e-9) break;
      const d = pose.root.distanceTo(target);
      if (Math.abs(d-pose.root.distanceTo(pose.end)) <= .02*part.length) break;
      const wanted = 180-Math.acos(Math.max(-1,Math.min(1,(a*a+b*b-d*d)/(2*a*b))))/radians;
      const fold = pose.middle.clone().sub(pose.root).angleTo(pose.end.clone().sub(pose.middle))/radians;
      const bend = [...(edit.bend || [])];
      bend[0] = bounded((bend[0] || 0) + wanted-fold);
      edit = { ...edit,bend };
      pose = evaluate();
    }
  }
  const fixes = edit.fixes || [], base = [...((edit.donor || edit).offset || [0,0,0])];
  const distance = fix => {
    const delta = Math.abs(time-fix.time);
    if (!pose.looping || !pose.length) return delta;
    const wrapped = delta % pose.length;
    return Math.min(wrapped, pose.length-wrapped);
  };
  const index = scope === 'moment' ? fixes.findIndex(f => distance(f)<(f.width || 250)) : -1;
  // A moment fix sits on top of the sliders as they count at this moment (the part's range).
  const share = scope === 'moment' && !edit.donor ? tuneRangeWeight(edit.range, time, pose.length, pose.looping) : 1;
  const others = base.map(value => (Number(value) || 0) * share);
  for (const [i,f] of fixes.entries()) {
    if (i===index) continue;
    const x = Math.max(0,1-distance(f)/(f.width || 250)), w=x*x*(3-2*x);
    [f.raise,f.turn,f.roll].forEach((value,k) => { others[k] += w*(value || 0); });
  }
  const fix = values => ({time,raise:values[0],turn:values[1],roll:values[2],width:fixes[index]?.width || 250});
  let answer = scope === 'whole' ? base : index < 0 ? [0,0,0] : [fixes[index].raise,fixes[index].turn,fixes[index].roll];
  for (let pass=0; pass<2; pass++) {
    const from = pose.end.clone().sub(pose.root), to = target.clone().sub(pose.root);
    if (from.angleTo(to) < radians) break;
    const degrees = scope === 'moment' ? others.map((v,i)=>v+answer[i]) : answer;
    const q = transferPartOffset(rig,part,ref,model,degrees);
    const inverse = pose.anchor.clone().invert();
    const solved = transferAimAngles(rig,part,ref,model,from.applyQuaternion(inverse).applyQuaternion(q.invert()),to.applyQuaternion(inverse),degrees[2],degrees[0]);
    answer = solved.map((v,i) => Math.round(bounded(scope === 'moment' ? v-others[i] : v)*100)/100);
    if (scope === 'moment') {
      const list = [...fixes]; list[index < 0 ? list.length : index] = fix(answer); edit = {...edit,fixes:list};
    } else edit = edit.donor ? {...edit,donor:{...edit.donor,offset:answer}} : {...edit,offset:answer};
    if (!pass) pose = evaluate();
  }
  return scope === 'moment' ? { fix:fix(answer),index,clamped } : { offset:answer,bend:edit.bend || [],clamped };
}
