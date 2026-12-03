import { nameRegion } from './rig-names.js';
import { Matrix4, Vector3 } from 'three';
import { allNodes, nodePivot, sampleNodeMatrices } from './animation.js';
import { suggestPoseRig } from './pose-ik.js';
import { nodeIndex } from './node-hierarchy.js';

// Reading a rig for motion checks: the body that carries the weight, the feet that
// land and the spine/neck/head that react, plus the moments a foot touches down.
// Used by the AI's motion senses (ai-motion-style.js). Kept from the retired ANIM tool.

const isGlobal = (track, model) => Number.isInteger(track?.GlobalSeqId) && track.GlobalSeqId >= 0 && model.GlobalSequences?.[track.GlobalSeqId] > 0;
const asMap = value => value instanceof Map ? value : new Map(Object.entries(value || {}).map(([k, v]) => [Number(k), v]));

export function motionRigNodes(model) {
  const ids = new Set([...(model.Bones || []), ...(model.Helpers || [])].map(n => n.ObjectId));
  return allNodes(model).filter(node => {
    if (!ids.has(node.ObjectId) || (node.Flags || 0) & 120) return false;
    const r = node.Rotation;
    return r === undefined || r === null || (r.Keys && !isGlobal(r, model));
  });
}

/** What a motion check knows about the rig: the body that carries the weight, the
 * feet that land, and the spine/neck/head that react. Uses POSE's rig reading
 * and falls back to bone names. */
export function motionRig(model, sequenceIndex = 0, overrides = {}) {
  const nodes = motionRigNodes(model), ids = new Set(nodes.map(n => n.ObjectId)), tree = nodeIndex(model), { byId } = tree;
  let body = null, feet = [], legLength = 0, legs = [], arms = [];
  const roles = new Map();
  try {
    const seq = model.Sequences?.[sequenceIndex], rig = suggestPoseRig(model, seq ? seq.Interval[0] : 0, sequenceIndex, { clues: false });
    for (const [id, role] of asMap(rig.roles)) roles.set(Number(id), role);
    body = rig.body ?? null;
    // A limb owns its upper and middle bones. Two "legs" sharing a hip bone
    // cannot be solved apart, so such a limb is rebuilt from its end's own
    // parent and grandparent; toes of one foot that share a whole leg are dropped.
    const limbs = kind => {
      const valid = chain => byId.has(chain.root) && byId.has(chain.middle) && byId.has(chain.end) && new Set([chain.root, chain.middle, chain.end]).size === 3;
      const count = list => { const uses = new Map(); for (const chain of list) for (const id of [chain.root, chain.middle]) uses.set(id, (uses.get(id) || 0) + 1); return uses; };
      const found = (rig.chains || []).filter(chain => chain.kind === kind && valid(chain)).map(chain => ({ root: chain.root, middle: chain.middle, end: chain.end }));
      const shared = count(found);
      const rebuilt = found.map(chain => shared.get(chain.root) === 1 && shared.get(chain.middle) === 1 ? chain : { root: byId.get(byId.get(chain.end).Parent)?.Parent, middle: byId.get(chain.end).Parent, end: chain.end }).filter(valid);
      const uses = count(rebuilt);
      return rebuilt.filter(chain => uses.get(chain.root) === 1 && uses.get(chain.middle) === 1);
    };
    legs = limbs('leg'); arms = limbs('arm');
    const pivot = id => new Vector3().fromArray(nodePivot(model, byId.get(id), id));
    // A "Hand Ref" can make ground limbs look like arms (a bull's forelegs, a
    // crab's walking legs). On a rig without legs, a limb whose end stands at
    // the bottom of the rig is a leg.
    if (!legs.length && arms.length && seq) {
      const frames = [seq.Interval[0], Math.round((seq.Interval[0] + seq.Interval[1]) / 2), seq.Interval[1]].map(f => sampleNodeMatrices(model, f, sequenceIndex));
      const height = id => Math.min(...frames.map(m => pivot(id).applyMatrix4(m.get(id) || new Matrix4()).z));
      const zs = nodes.map(n => height(n.ObjectId)), bottom = Math.min(...zs), tall = Math.max(...zs) - bottom;
      const grounded = arms.filter(chain => height(chain.end) <= bottom + Math.max(4, tall * 0.15));
      legs = [...legs, ...grounded]; arms = arms.filter(chain => !grounded.includes(chain));
    }
    feet = legs.map(chain => chain.end).filter(id => byId.has(id));
    legLength = legs.length ? legs.reduce((sum, c) => sum + pivot(c.root).distanceTo(pivot(c.middle)) + pivot(c.middle).distanceTo(pivot(c.end)), 0) / legs.length : 0;
  } catch { /* unusual rigs fall back to names */ }
  for (const node of nodes) if (!roles.has(node.ObjectId)) {
    const role = nameRegion(node.Name, { detailed: true });
    if (role) roles.set(node.ObjectId, role);
  }
  if (body == null || !ids.has(body)) body = [...roles].find(([id, role]) => ['Pelvis', 'Body'].includes(role) && ids.has(id))?.[0] ?? null;
  if (body == null) {
    // The highest bone with a moving translation usually carries the body.
    const depth = node => tree.depth(node.ObjectId);
    body = nodes.filter(n => n.Translation?.Keys?.length > 1).sort((a, b) => depth(a) - depth(b))[0]?.ObjectId ?? null;
  }
  // Without leg chains, only bones named as feet count. Foot attachments alone
  // mislead: wheels, tails and pelvises carry them on legless rigs.
  if (!feet.length) feet = nodes.filter(n => /foot|feet|hoof|paw/i.test(n.Name || '') && !/\bref\b|tail|wheel/i.test(n.Name || '')).map(n => n.ObjectId);
  const torso = [...roles].filter(([id, role]) => ['Chest', 'Spine', 'Neck', 'Head'].includes(role) && ids.has(id)).map(([id]) => id);
  const spine = [...roles].filter(([id, role]) => ['Chest', 'Spine'].includes(role) && ids.has(id)).map(([id]) => id);
  // Your own picks win: a picked foot's leg is the foot and its two parents.
  if (Number.isInteger(overrides.bodyId) && byId.has(overrides.bodyId)) body = overrides.bodyId;
  if (overrides.footIds?.length) {
    const pivotOf = id => new Vector3().fromArray(nodePivot(model, byId.get(id), id));
    legs = overrides.footIds.filter(id => byId.has(id)).map(end => { const middle = byId.get(end).Parent, root = byId.get(middle)?.Parent; return { root, middle, end }; }).filter(leg => byId.has(leg.root) && byId.has(leg.middle));
    feet = legs.map(leg => leg.end);
    legLength = legs.length ? legs.reduce((sum, c) => sum + pivotOf(c.root).distanceTo(pivotOf(c.middle)) + pivotOf(c.middle).distanceTo(pivotOf(c.end)), 0) / legs.length : legLength;
  }
  return { body, feet, torso, spine, legLength, legs, arms };
}

/** Moments a foot touches down in this animation (source time, ms). */
export function motionFootfalls(model, sequenceIndex, rig = motionRig(model, sequenceIndex)) {
  const seq = model.Sequences?.[sequenceIndex];
  if (!seq || !rig.feet.length) return [];
  const [from, to] = Array.from(seq.Interval), byId = new Map(allNodes(model).map(n => [n.ObjectId, n]));
  const frames = [];
  for (let t = from; t <= to; t += 1000 / 30) frames.push(Math.round(t));
  const heights = rig.feet.map(() => []), point = new Vector3();
  for (const frame of frames) {
    const matrices = sampleNodeMatrices(model, frame, sequenceIndex);
    rig.feet.forEach((id, k) => { point.fromArray(nodePivot(model, byId.get(id), id)).applyMatrix4(matrices.get(id)); heights[k].push(point.z); });
  }
  const falls = [], ground = Math.min(...heights.flat());
  for (const h of heights) {
    const lo = Math.min(...h), hi = Math.max(...h), range = hi - lo;
    // Only feet that reach the ground land: a rider's feet in stirrups do not.
    if (range < Math.max(1, rig.legLength * 0.04) || lo > ground + Math.max(4, rig.legLength * 0.25)) continue;
    let lifted = h[0] > lo + range * 0.4;
    for (let i = 1; i < h.length; i++) {
      if (lifted && h[i] < lo + range * 0.12) { falls.push(frames[i]); lifted = false; }
      else if (!lifted && h[i] > lo + range * 0.4) lifted = true;
    }
  }
  // Feet landing together (or a four-legged gait) make one thump, not several.
  const merged = [];
  for (const t of [...new Set(falls)].sort((a, b) => a - b)) if (!merged.length || t - merged[merged.length - 1] > 90) merged.push(t);
  return merged;
}
