// Plates for XFER Tune (owner, 6 Dec 2026): armour pieces over an arm or leg that are rigid and
// move with their own bone, such as shoulder guards, pauldrons, hip plates and skirt flaps. They
// often cover a bad joint, so Tune edits each one as a part of its own: double-click it or drag its
// small dot, with the same Raise / Turn / Roll, Motion, Sync and moment fixes as a limb. Only the
// plate's own bone is rewritten; nothing is added to the model.
//
// Found by how the piece is built, never by its name:
// - a bone of the body that is no part's joint and carries no skinned bone below it;
// - solid: most of its skin hangs on it alone (at least MIN_RIGID such points and half of all);
// - animated: its rotation has keys of its own (not a global sequence);
// - hangs from a body joint (directly or through bare helpers);
// - over a limb: it hangs from the hips, the chest or an arm or leg joint (not from a hand or foot:
//   that is a held weapon or shield, nor from the head), and its middle is within a limb's length
//   of that arm's or leg's top joint, or it hangs from that limb itself.
import { Vector3 } from 'three';
import { allNodes, isGlobalTrack } from './animation.js';
import { transferRig, transferSample } from './anim-transfer.js';

const MIN_RIGID = 3;
const cache = new WeakMap();

/** A plate's key is its limb's key, so the other side's plate is found as the other side's limb is. */
export const isPlateKey = key => /^(arm|leg)[LR]\d*\.plate\d+$/.test(String(key || ''));

/** The plates of a read rig: { [key]: part } with kind 'plate'. */
export function tunePlates(model, rig) {
  if (!rig?.ok) return {};
  if (cache.has(rig)) return cache.get(rig).plates;
  const nodes = allNodes(model), byId = new Map(nodes.map(node => [node.ObjectId, node]));
  const parentOf = id => { const p = byId.get(id)?.Parent; return p == null || p < 0 ? null : p; };
  const isAncestor = (a, id) => { for (let p = parentOf(id); p != null; p = parentOf(p)) if (p === a) return true; return false; };
  const bones = new Set((model.Bones || []).map(node => node.ObjectId));
  const rigid = new Map(), skin = new Map(), sums = new Map();
  for (const geoset of model.Geosets || []) {
    const groups = geoset.Groups || [], vertices = geoset.Vertices || [];
    (geoset.VertexGroup || []).forEach((group, v) => {
      const ids = [...(groups[group] || [])];
      for (const id of ids) skin.set(id, (skin.get(id) || 0) + 1);
      if (ids.length !== 1) return;
      const id = ids[0];
      rigid.set(id, (rigid.get(id) || 0) + 1);
      const sum = sums.get(id) || sums.set(id, [0, 0, 0]).get(id);
      for (let k = 0; k < 3; k++) sum[k] += vertices[v * 3 + k];
    });
  }
  const partOf = new Map();
  for (const part of Object.values(rig.parts)) for (const id of part.joints) partOf.set(id, part);
  const limbs = Object.values(rig.parts).filter(part => part.kind === 'limb' && (part.limbKind === 'arm' || part.limbKind === 'leg'));
  const ref = transferSample(model, rig.reference.sequence, rig.reference.frame);
  const at = id => { const node = byId.get(id); return new Vector3().fromArray(node.PivotPoint || model.PivotPoints?.[id] || [0, 0, 0]).applyMatrix4(ref.world.get(id)); };
  const found = [];
  for (const node of nodes) {
    const id = node.ObjectId, count = rigid.get(id) || 0;
    if (!bones.has(id) || partOf.has(id) || id === rig.body || !isAncestor(rig.body, id)) continue;
    if (count < MIN_RIGID || count * 2 < (skin.get(id) || 0)) continue;
    if (!node.Rotation?.Keys?.length || isGlobalTrack(node.Rotation, model)) continue;
    if (nodes.some(other => (skin.get(other.ObjectId) || 0) > 0 && isAncestor(id, other.ObjectId))) continue;
    // It hangs from a body joint itself, or through bare helpers only (no skin, no turns of their own):
    // the last bone of a cape or a hair chain hangs from the bone above it and is no plate.
    let home = parentOf(id);
    while (home != null && !partOf.has(home) && !(skin.get(home) > 0) && !byId.get(home).Rotation?.Keys?.length) home = parentOf(home);
    if (home == null || !partOf.has(home)) continue;
    const homePart = home == null ? null : partOf.get(home);
    if (!homePart || homePart.key === 'head' || homePart.kind === 'tail' || homePart.limbKind === 'tail' || homePart.limbKind === 'wing') continue;
    if (homePart.kind === 'limb' && home === homePart.marker) continue;
    const sum = sums.get(id), middle = new Vector3(sum[0] / count, sum[1] / count, sum[2] / count);
    const tip = middle.clone().applyMatrix4(ref.world.get(id));
    let limb = limbs.includes(homePart) ? homePart : null;
    if (!limb) {
      let best = Infinity;
      for (const candidate of limbs) {
        const distance = at(candidate.joints[0]).distanceTo(tip);
        if (distance <= candidate.length && distance < best) { best = distance; limb = candidate; }
      }
    }
    if (!limb) continue;
    found.push({ id, limb, home, middle, tip, pivot: at(id) });
  }
  // Numbers: per limb top to bottom, then nearest first. A plate and its mirror image on the other
  // side's limb (each the other's nearest) share a number, so Copy to the other side finds it; the
  // rest are numbered after the pairs.
  found.sort((a, b) => a.limb.key.localeCompare(b.limb.key) || b.pivot.z - a.pivot.z || a.pivot.distanceTo(at(a.limb.joints[0])) - b.pivot.distanceTo(at(b.limb.joints[0])));
  // Compared at rest (bind pose): the reference pose of a Stand or Walk is not symmetric.
  const left = new Vector3(0, 0, 1).cross(new Vector3().fromArray(rig.facing)).normalize(), centre = new Vector3().fromArray(byId.get(rig.body).PivotPoint || model.PivotPoints?.[rig.body] || [0, 0, 0]);
  const mirror = p => p.clone().addScaledVector(left, -2 * p.clone().sub(centre).dot(left));
  const otherLimb = key => key.replace(/^(arm|leg)([LR])/, (_, kind, side) => kind + (side === 'L' ? 'R' : 'L'));
  const nearest = (item, list) => list.reduce((best, other) => !best || mirror(item.middle).distanceTo(other.middle) < mirror(item.middle).distanceTo(best.middle) ? other : best, null);
  const numbers = new Map();
  for (const key of [...new Set(found.map(item => item.limb.key))].sort()) {
    const mine = found.filter(item => item.limb.key === key), theirs = found.filter(item => item.limb.key === otherLimb(key));
    let n = 0;
    if (!mine.some(item => numbers.has(item))) {
      for (const item of mine) {
        const pair = nearest(item, theirs);
        if (pair && nearest(pair, mine) === item) { numbers.set(item, ++n); numbers.set(pair, n); }
      }
    }
    n = Math.max(0, ...[...mine, ...theirs].map(item => numbers.get(item) || 0));
    for (const item of mine) if (!numbers.has(item)) numbers.set(item, ++n);
  }
  const plates = {};
  for (const item of found) {
    const key = `${item.limb.key}.plate${numbers.get(item)}`;
    plates[key] = { key, kind: 'plate', side: item.limb.side, joints: [item.id], anchor: item.home, marker: item.id, length: item.pivot.distanceTo(item.tip), weapon: null, limb: item.limb.key, name: byId.get(item.id).Name || `Bone ${item.id}` };
    // Its end point is the middle of the plate: where its dot sits and what a drag aims.
    Object.defineProperty(plates[key], 'tip', { value: item.tip, enumerable: false });
    Object.defineProperty(plates[key], 'middle', { value: item.middle.toArray(), enumerable: false });
  }
  const tuneRig = Object.create(rig, { parts: { value: { ...rig.parts, ...plates }, enumerable: true } });
  cache.set(rig, { plates, tuneRig });
  return plates;
}

/** The rig Tune reads: transferRig's parts plus the plates. Retarget and Transplant never see plates. */
export function withTunePlates(model, rig) {
  if (!rig?.ok) return rig;
  tunePlates(model, rig);
  return cache.get(rig).tuneRig;
}

export function tuneRig(model, options) {
  return withTunePlates(model, transferRig(model, options));
}

/** The dots the result view draws for the plates: [{ id, point }] with the plate's middle in bind space. */
export function plateDots(rig, keys) {
  return keys.map(key => rig?.parts?.[key]).filter(part => part?.kind === 'plate').map(part => ({ id: part.marker, point: part.middle }));
}
