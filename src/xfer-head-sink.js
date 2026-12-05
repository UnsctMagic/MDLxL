// Head sinking into the body, for the Keep head on body default (owner, 5 Dec 2026: on by default only where it is
// better; graded rows in docs/agent-tasks/xfer-no-bloat.md). Same mesh in the model and the result: the head skin
// (skin on the head joints and bones hanging under them) and the chest skin, read from the model's own rig and skinning.
// A head point sinks when it comes closer to the chest skin than half its largest distance in the model's own Stand.
// headSinking returns the worst share of sunk head points at any sampled moment of the result's Stand, Walk, Attack and
// Spell clips, or null when the model has too little head or chest skin to tell.
import { allNodes, sampleNodeMatrices, skinGeoset } from './animation.js';
import { standSequenceIndex } from './sequence-editor.js';
import { rigFor } from './transfer-window.js';

const HEAD_POINTS = 150, CHEST_POINTS = 300, STEP_MS = 100;

function dominantBone(geoset, v) {
  const skin = geoset.SkinWeights;
  if (skin?.length >= (v + 1) * 8) {
    let bone = -1, weight = -1;
    for (let i = 0; i < 4; i++) if (skin[v * 8 + 4 + i] > weight) { weight = skin[v * 8 + 4 + i]; bone = skin[v * 8 + i]; }
    return bone;
  }
  return geoset.Groups?.[geoset.VertexGroup?.[v]]?.[0] ?? -1;
}

const thin = (list, most) => list.filter((_, i) => i % Math.ceil(list.length / most) === 0);

/** The model's head and chest skin points ([geoset, vertex] pairs), or null when either is too small. */
export function headAndChest(model, rig = rigFor(model, Math.max(0, standSequenceIndex(model)))) {
  const parts = rig?.parts;
  if (!parts?.head || !parts?.chest) return null;
  const nodes = allNodes(model), limbs = new Set(Object.entries(parts).filter(([key]) => /^(arm|leg|tail)/.test(key)).flatMap(([, part]) => part.joints || []));
  const head = new Set(parts.head.joints || []);
  for (let grew = true; grew;) { grew = false; for (const node of nodes) if (!head.has(node.ObjectId) && head.has(node.Parent) && !limbs.has(node.ObjectId)) { head.add(node.ObjectId); grew = true; } }
  const chest = new Set(parts.chest.joints || []), headPoints = [], chestPoints = [];
  model.Geosets.forEach((geoset, gi) => {
    for (let v = 0; v < geoset.Vertices.length / 3; v++) {
      const bone = dominantBone(geoset, v);
      if (head.has(bone)) headPoints.push([gi, v]); else if (chest.has(bone)) chestPoints.push([gi, v]);
    }
  });
  if (headPoints.length < 4 || chestPoints.length < 4) return null;
  return { head: thin(headPoints, HEAD_POINTS), chest: thin(chestPoints, CHEST_POINTS) };
}

// Per sampled moment: each head point's distance to the nearest chest point.
function gaps(model, points, pick) {
  const out = [];
  (model.Sequences || []).forEach((sequence, si) => {
    if (!sequence?.Interval || !pick.test(sequence.Name.trim())) return;
    for (let t = sequence.Interval[0]; t <= sequence.Interval[1]; t += STEP_MS) {
      const matrices = sampleNodeMatrices(model, t, si), skinned = new Map();
      const at = ([gi, v]) => { let p = skinned.get(gi); if (!p) skinned.set(gi, p = skinGeoset(model.Geosets[gi], matrices)); return [p[3 * v], p[3 * v + 1], p[3 * v + 2]]; };
      const chest = points.chest.map(at);
      out.push(points.head.map(point => {
        const [x, y, z] = at(point); let near = Infinity;
        for (const c of chest) near = Math.min(near, Math.hypot(x - c[0], y - c[1], z - c[2]));
        return near;
      }));
    }
  });
  return out;
}

/** Worst share (0..1) of head points sunk toward the chest in the result, or null when it cannot be read. */
export function headSinking(model, result, points = headAndChest(model)) {
  if (!points) return null;
  const own = gaps(model, points, /^stand/i);
  if (!own.length) return null;
  const reference = points.head.map((_, i) => Math.max(...own.map(moment => moment[i])));
  let worst = 0;
  for (const moment of gaps(result, points, /^(stand|walk|attack|spell)/i)) {
    const sunk = moment.filter((gap, i) => gap < 0.5 * reference[i]).length / moment.length;
    if (sunk > worst) worst = sunk;
  }
  return worst;
}
