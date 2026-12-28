import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

// A track loops on a global sequence when its id is a whole number >= 0. Given
// the durations (a model's GlobalSequences), the id must also name one longer
// than zero; otherwise the track plays in the model's sequences, as playback does.
const loopId = (id, durations) => Number.isInteger(id) && id >= 0 && (!durations || durations[id] > 0) ? id : null;

/** The global sequence a track loops on, or null. Pass the model to apply the
 * playback rule (the id exists and its duration is above zero). */
export const globalSequenceId = (track, model) => loopId(track?.GlobalSeqId, model && (model.GlobalSequences || []));
export const isGlobalTrack = (track, model) => globalSequenceId(track, model) !== null;

// WC3 timestamps are milliseconds. Keys outside the active sequence must never
// leak into it. Quaternion cubic tracks use squad, as in war3-model's renderer.
export function sampleTrack(track, frame, options = {}) {
  const { interval, globalSequences = [], globalTime = frame, fallback = 0, quaternion = false } = options;
  if (track == null) return fallback;
  if (typeof track === 'number' || Array.isArray(track) || ArrayBuffer.isView(track)) return track;
  let from = interval?.[0] ?? -Infinity, to = interval?.[1] ?? Infinity;
  const globalId = loopId(track.GlobalSeqId, globalSequences);
  if (globalId !== null) {
    to = globalSequences[globalId]; from = 0;
    frame = ((globalTime % to) + to) % to;
  }
  const keys = track.Keys || [];
  // Tracks are ordered by Frame (as required by the interpolation search
  // below). Locate this clip without walking keys from every other animation.
  let first,last;
  if(options.prepared){({first,last}=options.prepared);}
  else {
    let lo=0,hi=keys.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(keys[mid].Frame<from)lo=mid+1;else hi=mid;}
    first=lo;hi=keys.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(keys[mid].Frame<=to)lo=mid+1;else hi=mid;}
    last=lo-1;
  }
  if (first > last) return fallback;
  let left = keys[first], right = left;
  if (frame >= keys[last].Frame) left = right = keys[last];
  else if (frame > left.Frame) {
    let lo = first, hi = last;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (keys[mid].Frame <= frame) lo = mid; else hi = mid; }
    left = keys[lo]; right = keys[hi];
  }
  const a = left.Vector, b = right.Vector;
  const scalar = typeof fallback === 'number';
  if (left === right || track.LineType === 0) return scalar ? a[0] : Array.from(a);
  const t = Math.max(0, Math.min(1, (frame - left.Frame) / (right.Frame - left.Frame)));
  if (quaternion) {
    const prepared=options.prepared;
    const qa = prepared ? prepared.qa.copy(prepared.rotations.get(left).Vector) : new Quaternion().fromArray(a).normalize();
    const qb = prepared ? prepared.rotations.get(right).Vector : new Quaternion().fromArray(b).normalize();
    if ((track.LineType === 2 || track.LineType === 3) && left.OutTan && right.InTan) {
      const outer = (prepared ? prepared.outer.copy(qa) : qa.clone()).slerp(qb, t);
      const inner = prepared ? prepared.inner.copy(prepared.rotations.get(left).OutTan).slerp(prepared.rotations.get(right).InTan,t) : new Quaternion().fromArray(left.OutTan).normalize().slerp(new Quaternion().fromArray(right.InTan).normalize(), t);
      return outer.slerp(inner, 2 * t * (1 - t)).normalize().toArray(prepared?.output);
    }
    return qa.slerp(qb, t).normalize().toArray(prepared?.output);
  }
  const result = Array.from(a, (v, i) => {
    if ((track.LineType === 2 || track.LineType === 3) && left.OutTan && right.InTan) {
      const out = left.OutTan[i], incoming = right.InTan[i];
      if (track.LineType === 3) return (1 - t) ** 3 * v + 3 * t * (1 - t) ** 2 * out + 3 * t * t * (1 - t) * incoming + t ** 3 * b[i];
      return (2 * t ** 3 - 3 * t * t + 1) * v + (t ** 3 - 2 * t * t + t) * out + (t ** 3 - t * t) * incoming + (-2 * t ** 3 + 3 * t * t) * b[i];
    }
    return v + (b[i] - v) * t;
  });
  return scalar ? result[0] : result;
}

/** Compile immutable track bounds and normalized quaternion controls. The
 * returned sample lives until the next call; rebuild after track/domain edits. */
export function compileTrackSampler(track, options={}) {
 const globalId=loopId(track?.GlobalSeqId,options.globalSequences||[]);
 const [from,to]=globalId!==null?[0,options.globalSequences[globalId]]:options.interval||[-Infinity,Infinity];
 const keys=track?.Keys||[];
 let first=0;while(first<keys.length&&keys[first].Frame<from)first++;
 let last=keys.length-1;while(last>=first&&keys[last].Frame>to)last--;
 const prepared={first,last,qa:new Quaternion(),outer:new Quaternion(),inner:new Quaternion(),output:[],rotations:new Map()};
 if(options.quaternion)for(let i=first;i<=last;i++){
  const key=keys[i],controls={};for(const field of ['Vector','InTan','OutTan'])if(key[field])controls[field]=new Quaternion().fromArray(key[field]).normalize();
  prepared.rotations.set(key,controls);
 }
 const compiled={...options,prepared};
 return frame=>sampleTrack(track,frame,compiled);
}

// Every model collection that holds animated nodes. Later collections win when
// two share an ObjectId.
export const NODE_COLLECTION_KEYS = Object.freeze(['Nodes', 'Bones', 'Helpers', 'Attachments', 'EventObjects', 'CollisionShapes', 'ParticleEmitters', 'ParticleEmitters2', 'ParticleEmitterPopcorns', 'Lights', 'RibbonEmitters']);

export function allNodes(model) {
  const byId = new Map();
  for (const key of NODE_COLLECTION_KEYS) {
    for (const node of model?.[key] || []) if (node && Number.isInteger(node.ObjectId)) byId.set(node.ObjectId, node);
  }
  return [...byId.values()].sort((a, b) => a.ObjectId - b.ObjectId);
}

// A node with no track holds these values. Shared and frozen: copy before editing.
export const TRANSFORM_DEFAULTS = Object.freeze({ Translation: Object.freeze([0, 0, 0]), Rotation: Object.freeze([0, 0, 0, 1]), Scaling: Object.freeze([1, 1, 1]) });

/** A node's Translation, Rotation or Scaling at a time in one sequence, as a new array. */
export function sampleNodeProperty(model, node, property, frame, sequenceIndex, globalTime = frame) {
  return Array.from(sampleTrack(node[property], frame, {
    interval: model.Sequences?.[sequenceIndex]?.Interval, globalSequences: model.GlobalSequences,
    globalTime, fallback: TRANSFORM_DEFAULTS[property], quaternion: property === 'Rotation',
  }));
}

/** Bind-pose pivot. `normalizeModel` aliases the node's own PivotPoint and
 * model.PivotPoints, so the order only matters for raw parsed models. */
export const nodePivot = (model, node, id = node?.ObjectId) => node?.PivotPoint || model.PivotPoints?.[id] || [0, 0, 0];
/** Pivot moved by the node's matrix (identity when it has none). */
export const worldPivot = (model, id, matrices, node) => new Vector3().fromArray(nodePivot(model, node, id)).applyMatrix4(matrices.get(id) || new Matrix4());

/** Keys of a sorted track inside an inclusive [start, end] interval. */
export const keysInInterval = (track, [start, end]) => track.Keys.filter(key => key.Frame >= start && key.Frame <= end);

/** Visit every track (an object with a Keys array) in a model once, depth first
 * in property order, without entering the track or typed arrays. Objects reached
 * twice, such as nodes listed in both Nodes and Bones, are walked once. `path` is
 * the keys from the model, array positions as numbers. `skip` names keys never
 * entered; `event` sees each record with an EventTrack array, and is walked on. */
export function visitTracks(model, visit, { skip = [], event } = {}) {
  const seen = new Set(), skipped = new Set(skip), path = [];
  function walk(value, owner, property) {
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value.Keys)) { visit(value, { owner, property, path: [...path] }); return; }
    if (event && (ArrayBuffer.isView(value.EventTrack) || Array.isArray(value.EventTrack))) event(value, { owner, property, path: [...path] });
    const list = Array.isArray(value);
    for (const [key, child] of Object.entries(value)) {
      if (skipped.has(key)) continue;
      const step = list ? Number(key) : key;
      path.push(step); walk(child, value, step); path.pop();
    }
  }
  walk(model, null, null);
}

/** The parent matrix a child sees: inherit-translation/rotation/scaling flags
 * (Flags & 1, 2, 4) drop that part of the parent. Returns `parent` itself when
 * nothing is dropped. */
export function inheritedParentMatrix(parent, flags) {
  if (!(flags & 7)) return parent;
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  parent.decompose(p, q, s);
  if (flags & 1) p.set(0, 0, 0);
  if (flags & 2) q.identity();
  if (flags & 4) s.set(1, 1, 1);
  return new Matrix4().compose(p, q, s);
}

/** World matrices from each node's local `{ t, r, s }` (Vector3, Quaternion,
 * Vector3), turned about its pivot and composed down the parent chain.
 * Parent loops resolve to identity. Optional scratch retains matrices with identical
 * local inputs and parent results; returned matrices live until the next call.
 * A scratch.version(node) callback may bypass input sampling: its revision MUST
 * change for edits to that node or any ancestor, including hierarchy/pivots. */
export function composeNodeMatrices(model, ids, localTRS, byId = new Map(allNodes(model).map(n => [n.ObjectId, n])), scratch) {
  const matrices = new Map(), visiting = new Set();
  const pool = scratch && !scratch.cyclic ? (scratch.nodes ||= new Map()) : undefined;
  const pivotWork = scratch && (scratch.pivot ||= new Vector3());
  const rotatedWork = scratch && (scratch.rotated ||= new Vector3());
  const positionWork = scratch && (scratch.position ||= new Vector3());
  function resolve(id) {
    if (matrices.has(id)) return matrices.get(id);
    const node = byId.get(id);
    if (!node) return new Matrix4();
    if (visiting.has(id)) { if(scratch)scratch.cyclic=true;return new Matrix4(); }
    let entry = pool?.get(id);
    const revision = scratch?.version?.(node);
    if (entry && revision !== undefined && entry.revision === revision) {
      visiting.add(id);
      if(node.Parent!=null&&byId.has(node.Parent))resolve(node.Parent);
      visiting.delete(id);matrices.set(id,entry.matrix);return entry.matrix;
    }
    visiting.add(id);
    // Resolve parents before using shared scratch vectors. Cycles retain the
    // same identity edge and traversal order as the uncached owner.
    const parent = node.Parent != null && byId.has(node.Parent) ? resolve(node.Parent) : null;
    const { t, r, s } = localTRS(node);
    const pivot = (pivotWork || new Vector3()).fromArray(nodePivot(model, node, id));
    const input = pool && [t.x,t.y,t.z,r.x,r.y,r.z,r.w,s.x,s.y,s.z,pivot.x,pivot.y,pivot.z,node.Flags];
    const parentVersion = parent && pool?.get(node.Parent)?.version;
    if (entry && entry.parent === parent && entry.parentVersion === parentVersion && input.every((v,i)=>Object.is(v,entry.input[i]))) {
      entry.revision=revision; visiting.delete(id); matrices.set(id,entry.matrix); return entry.matrix;
    }
    const matrix = (entry?.matrix || new Matrix4()).compose(t, r, s);
    const rotatedPivot = (rotatedWork || new Vector3()).copy(pivot).applyMatrix4(matrix).sub(t);
    matrix.setPosition((positionWork || new Vector3()).copy(t).add(pivot).sub(rotatedPivot));
    if (parent) matrix.premultiply(inheritedParentMatrix(parent, node.Flags));
    if (pool) pool.set(id,{matrix,input,parent,parentVersion,revision,version:(entry?.version || 0)+1});
    visiting.delete(id); matrices.set(id, matrix); return matrix;
  }
  for (const id of ids) resolve(id);
  return matrices;
}

const sampledTRS = (frame, options) => node => ({
  t: new Vector3().fromArray(sampleTrack(node.Translation, frame, { ...options, fallback: [0, 0, 0] })),
  r: new Quaternion().fromArray(sampleTrack(node.Rotation, frame, { ...options, fallback: [0, 0, 0, 1], quaternion: true })),
  s: new Vector3().fromArray(sampleTrack(node.Scaling, frame, { ...options, fallback: [1, 1, 1] })),
});

export function sampleNodeMatrices(model, frame = 0, sequenceIndex = -1, globalTime = frame) {
  const nodes = allNodes(model), byId = new Map(nodes.map(n => [n.ObjectId, n]));
  const interval = model.Sequences?.[sequenceIndex]?.Interval;
  if (sequenceIndex < 0 || !interval) return new Map(nodes.map(node => [node.ObjectId, new Matrix4()]));
  const options = { interval, globalSequences: model.GlobalSequences, globalTime };
  return composeNodeMatrices(model, nodes.map(node => node.ObjectId), sampledTRS(frame, options), byId);
}

/** The model's nodes by ObjectId and whether any parent chain loops, for sampleSomeNodeMatrices. */
export function nodeIndex(model) {
  const byId = new Map(allNodes(model).map(n => [n.ObjectId, n])), done = new Set();
  let loop = false;
  for (const id of byId.keys()) {
    const path = new Set();
    for (let at = id; at != null && byId.has(at) && !done.has(at); at = byId.get(at).Parent) {
      if (path.has(at)) { loop = true; break; }
      path.add(at);
    }
    if (loop) break;
    for (const at of path) done.add(at);
  }
  return { byId, loop };
}

/** sampleNodeMatrices for the nodes `ids` and their parents only, added to `into` (a Map from an earlier
 * call at the same time grows; entries it holds are kept). Each matrix equals sampleNodeMatrices'. A
 * model whose parents loop gets every node, since there the result depends on the order nodes resolve. */
export function sampleSomeNodeMatrices(model, ids, frame = 0, sequenceIndex = -1, globalTime = frame, into = new Map(), index = nodeIndex(model)) {
  const interval = model.Sequences?.[sequenceIndex]?.Interval;
  if (sequenceIndex < 0 || !interval || index.loop) {
    if (into.size) return into;
    for (const [id, matrix] of sampleNodeMatrices(model, frame, sequenceIndex, globalTime)) into.set(id, matrix);
    return into;
  }
  const missing = ids.filter(id => !into.has(id) && index.byId.has(id));
  if (!missing.length) return into;
  const options = { interval, globalSequences: model.GlobalSequences, globalTime };
  for (const [id, matrix] of composeNodeMatrices(model, missing, sampledTRS(frame, options), index.byId)) if (!into.has(id)) into.set(id, matrix);
  return into;
}

/** The bones a geoset vertex is skinned to (geosetSkinMatrix's group). */
export function geosetVertexBones(geoset, vertex) {
  const skin = geoset.SkinWeights;
  return skin?.length >= (vertex + 1) * 8 ? Array.prototype.slice.call(skin, vertex * 8, vertex * 8 + 4) : geoset.Groups?.[geoset.VertexGroup?.[vertex]] || [];
}

/** Applies classic equal-weight matrix groups or HD's four byte bone weights. */
export function skinGeoset(geoset, matrices, out = new Float32Array(geoset.Vertices.length)) {
  const vertices = geoset.Vertices, skin = geoset.SkinWeights;
  for (let vertex = 0; vertex < vertices.length / 3; vertex++) {
    const start = vertex * 3, x = vertices[start], y = vertices[start + 1], z = vertices[start + 2];
    let px = 0, py = 0, pz = 0, total = 0;
    const hd = skin?.length >= (vertex + 1) * 8;
    const group = hd ? [skin[vertex * 8], skin[vertex * 8 + 1], skin[vertex * 8 + 2], skin[vertex * 8 + 3]] : geoset.Groups?.[geoset.VertexGroup?.[vertex]] || [];
    for (let i = 0; i < group.length; i++) {
      const weight = hd ? skin[vertex * 8 + 4 + i] / 255 : 1;
      if (!weight) continue;
      const m = matrices.get(group[i])?.elements;
      px += (m ? m[0] * x + m[4] * y + m[8] * z + m[12] : x) * weight;
      py += (m ? m[1] * x + m[5] * y + m[9] * z + m[13] : y) * weight;
      pz += (m ? m[2] * x + m[6] * y + m[10] * z + m[14] : z) * weight;
      total += weight;
    }
    out[start] = total ? px / total : x; out[start + 1] = total ? py / total : y; out[start + 2] = total ? pz / total : z;
  }
  return out;
}

/** Linear skinning is one affine weighted matrix per vertex. */
export function geosetSkinMatrix(geoset, vertex, matrices, out = new Matrix4()) {
  const skin = geoset.SkinWeights, hd = skin?.length >= (vertex + 1) * 8;
  const group = hd ? [skin[vertex * 8], skin[vertex * 8 + 1], skin[vertex * 8 + 2], skin[vertex * 8 + 3]] : geoset.Groups?.[geoset.VertexGroup?.[vertex]] || [];
  const elements = new Array(16).fill(0), identity = new Matrix4().elements;
  let total = 0;
  for (let index = 0; index < group.length; index++) {
    const weight = hd ? skin[vertex * 8 + 4 + index] / 255 : 1;
    if (!weight) continue;
    const source = matrices.get(group[index])?.elements || identity;
    for (let component = 0; component < 16; component++) elements[component] += source[component] * weight;
    total += weight;
  }
  if (!total) return out.identity();
  for (let component = 0; component < 16; component++) elements[component] /= total;
  return out.fromArray(elements);
}

/** Direct preview editing caches the inverse for the duration of a pointer gesture. */
export function inverseGeosetSkinMatrix(geoset, vertex, matrices, out = new Matrix4()) {
  geosetSkinMatrix(geoset, vertex, matrices, out);
  const determinant = out.determinant();
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return null;
  return out.invert();
}

/** Convert one posed preview point back to the geoset's authored vertex space. */
export function unskinGeosetPoint(geoset, vertex, matrices, point, out = new Vector3()) {
  const inverse = inverseGeosetSkinMatrix(geoset, vertex, matrices);
  return inverse ? out.copy(point).applyMatrix4(inverse) : null;
}

/** Keep authored split/smoothed normals while the skeleton deforms the mesh. */
export function skinGeosetNormals(geoset, matrices, out = new Float32Array(geoset.Normals.length)) {
  const normalMatrices = new Map([...matrices].map(([id, matrix]) => [id, new Matrix3().getNormalMatrix(matrix).elements]));
  const normals = geoset.Normals, skin = geoset.SkinWeights;
  for (let vertex = 0; vertex < normals.length / 3; vertex++) {
    const start = vertex * 3, x = normals[start], y = normals[start + 1], z = normals[start + 2];
    let nx = 0, ny = 0, nz = 0, total = 0;
    const hd = skin?.length >= (vertex + 1) * 8;
    const group = hd ? [skin[vertex * 8], skin[vertex * 8 + 1], skin[vertex * 8 + 2], skin[vertex * 8 + 3]] : geoset.Groups?.[geoset.VertexGroup?.[vertex]] || [];
    for (let i = 0; i < group.length; i++) {
      const weight = hd ? skin[vertex * 8 + 4 + i] / 255 : 1;
      if (!weight) continue;
      const m = normalMatrices.get(group[i]);
      nx += (m ? m[0] * x + m[3] * y + m[6] * z : x) * weight;
      ny += (m ? m[1] * x + m[4] * y + m[7] * z : y) * weight;
      nz += (m ? m[2] * x + m[5] * y + m[8] * z : z) * weight;
      total += weight;
    }
    if (!total) { nx = x; ny = y; nz = z; }
    const length = Math.hypot(nx, ny, nz) || 1;
    out[start] = nx / length; out[start + 1] = ny / length; out[start + 2] = nz / length;
  }
  return out;
}

export function advanceSequence(sequence, frame, delta) {
  if (!sequence?.Interval) return frame;
  const [start, end] = sequence.Interval, length = end - start;
  if (length <= 0) return start;
  const next = Math.max(start, frame) + delta;
  if (sequence.NonLooping) return Math.min(end, next);
  return next <= end ? next : start + ((next - start) % length);
}

/** Resolve the authored local sequence at a reel time. MdlVis temporarily
 * evaluates All line frames against that sequence's own interval; otherwise
 * keys from the following sequence become interpolation partners. */
export function localSequenceAtFrame(model, frame, excludedIndex = -1) {
  return (model?.Sequences || []).findIndex((sequence, index) => index !== excludedIndex && sequence?.Interval && frame >= sequence.Interval[0] && frame <= sequence.Interval[1]);
}

/** Static model value used when no animation is being evaluated. */
export function unanimatedTrackValue(owner, property, fallback) {
  const value = owner?.[property];
  return (value?.Keys ? owner._MdxDefaults?.[property] : value) ?? fallback;
}

/** Shared preview color in editor RGB order; EditorDocument normalizes MDX KGAC. */
export function sampleGeosetAnimation(model, geosetId, frame, sequenceIndex, globalTime = frame) {
  const animation = model.GeosetAnims?.find(item => item.GeosetId === geosetId);
  const options = { interval: model.Sequences?.[sequenceIndex]?.Interval, globalSequences: model.GlobalSequences, globalTime };
  const unit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
  // MDX stores a static base beside an animated track. Retera's Unanimated
  // view uses that base; sampling the first key instead applies an arbitrary
  // sequence tint to the bind-pose model. The compatibility reader retains
  // these otherwise hidden fields in _MdxDefaults.
  const unanimated = !options.interval;
  const color = animation?.Flags & 2
    ? unanimated && animation.Color?.Keys
      ? unanimatedTrackValue(animation, 'Color', [1, 1, 1])
      : sampleTrack(animation.Color, frame, { ...options, fallback: [1, 1, 1] })
    : [1, 1, 1];
  const alpha = unanimated && animation?.Alpha?.Keys
    ? unanimatedTrackValue(animation, 'Alpha', 1)
    : sampleTrack(animation?.Alpha, frame, { ...options, fallback: 1 });
  return {
    color: Array.from(color, unit),
    alpha: unit(alpha),
  };
}

/** Zero disables rarity; 1..40 encode a 1/(rarity + 1) play chance. */
export function setSequenceOptions(model, sequenceIndex, { nonLooping, rarity, syncPoint } = {}) {
  const sequence = model.Sequences?.[sequenceIndex];
  if (!sequence) throw new Error('Select an animation before editing sequence options.');
  if (nonLooping !== undefined && typeof nonLooping !== 'boolean') throw new Error('Non-looping must be enabled or disabled.');
  if (rarity !== undefined && (!Number.isInteger(rarity) || rarity < 0 || rarity > 40)) throw new Error('Rarity must be a whole number from 0 to 40.');
  if (syncPoint !== undefined && (!Number.isInteger(syncPoint) || syncPoint < 0 || syncPoint > 0xffffffff)) throw new Error('Sync point must be a whole number from 0 to 4294967295.');
  if (nonLooping !== undefined) sequence.NonLooping = nonLooping;
  if (rarity !== undefined) sequence.Rarity = rarity;
  if (syncPoint !== undefined) sequence.SyncPoint = syncPoint;
}
