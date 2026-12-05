// Transplant (XFER, stage 3): the open model's mesh on the donor's skeleton, with every donor
// animation. Contract: docs/agent-tasks/xfer-both-ways.md, "Stage 3: transplant"; design study:
// docs/agent-tasks/xfer-transplant-research.md. Pure module: no DOM, no React. Neither input
// model is changed; the result is a new model object the caller swaps in as one undo step.
//
// Outline (the study's section 3, with the owner's answers of 17 Nov 2026 where they differ):
// 1. Pair the bodies with the retargeting engine's own pairing (stage 1, read from
//    buildTransfer's probe). Trunk joints pair by what hangs from them: the donor joint the legs
//    hang from takes the open model's hips, the one the arms hang from its chest, the deepest
//    head joint its head.
// 2. No limb is converted (v2, owner 19 Nov 2026; skin contract): a donor joint no own joint takes
//    (a neck, a hock, a forearm) sits on this model's line between its neighbours and takes the
//    skin past its plane (src/transplant-skin.js). Skin goes onto the donor bone that carries
//    that joint's skin in the donor; a leg's foot is not corrected; the body's travel is scaled
//    by the fitted legs. A leg's run (knee > hock > foot) points along the donor's chord, so the
//    shin stays straight (owner's pick); `legs: 'folded'` folds it at the hock as the donor's.
// 3. Donor joints sit on this model's joints (paired), on this model's line between its
//    neighbours (a donor collar or neck it lacks), or at the donor's offset scaled by the size
//    ratio (a tail, a weapon root).
// 4. The mesh is bound to the donor joint each of its bones pairs with. An extra (weapon, plate,
//    belt: a skinned bone outside the body parts) goes with its bone and rides the donor's matching
//    chain (hair, cape, tail, claws: same part, same place), else the donor joint its own part joint
//    pairs with, held as the model holds it in its own reference pose; one in `keep` keeps its bone,
//    held the same way. Skin on joints outside the body rides the part joint it follows in the
//    model's own animations (the body joint when none, the world when it stays still there). The
//    weapon (v2: the extras on the weapon hand and the one the model's weapon attachment hangs from) instead rides the donor's weapon bone (the
//    joint its weapon attachment hangs from, else its weapon hand), from where the model holds it
//    in the result's reference moment, unless that bone is on the donor's other arm or on no hand (a head, a leg,
//    the body: then the weapon stays in the hand). Where the donor throws or drops its weapon as a loose copy (the
//    Grunt's Stand Victory), its weapon bone first takes the copy's motion there (`donorWeaponSwap`), so the
//    model's weapon leaves the hand with it.
// 5. The donor's keys are copied with its animation list, rotation keys as they are, position keys
//    scaled. The donor's rest turn is carried by the animation keys unless Donor pose is enabled.
//    That repair puts the turn into the stored skin, easing limbs that would penetrate.
// 6. Attachment points are the donor's (its weapon ones hang from the bone carrying the weapon,
//    where the model's own weapon attachment sits on it); its sounds and footprints (`events`) and particle effects
//    (`emitters`) come along when asked. The model's own camera, collision shapes and effects
//    stay; what they key inside its own animations is fitted into the donor animation of the
//    same kind (else its Stand).
import { Matrix4, Quaternion, Vector3 } from 'three';
import { allNodes, isGlobalTrack, keysInInterval, nodePivot, sampleNodeMatrices, sampleTrack, skinGeoset, skinGeosetNormals, sampleGeosetAnimation, visitTracks } from './animation.js';
import { nodeIndex } from './node-hierarchy.js';
import { vertexBones, vertexBoneWeights } from './part-bones.js';
import { physicalSurfaceComponents } from './geoset-operations.js';
import { SKIN_BAND, donorSkinCarriers, legTravelRatio, splitJoints, transplantRuns } from './transplant-skin.js';
import { standSequenceIndex, fillSequenceExtents } from './sequence-editor.js';
import { canonicalizeSerializedNodeOrder } from './node-id-order.js';
import { updateCounts } from './editor-document.js';
import { createResourceImporter } from './model-import.js';
import { adaptPasteFormat } from './paste-format.js';
import { corpseAndBackgroundGeosets, geosetMaterialLayers, hasOnlyAdditiveLayers } from './geoset-extras.js';
import { deathSkinTwins, mountedWeaponCopy, fitDroppedBlade } from './transplant-death-skin.js';
import { bendArmsAboveFloor, fitWalkContacts, followSupportFeet } from './transplant-floor.js';
import { ensureGeosetAnimation } from './geoset-animation-defaults.js';
import { supportLegSkin } from './transplant-support-skin.js';
import { fabricMotion } from './transplant-fabric.js';
import { secondarySurfaces, secondaryMotion, fitSplitCape, fitTailPlate } from './transplant-secondary.js';
import { nativeCloth } from './transplant-native-cloth.js';
import { ammoFollowsDonor } from './transplant-ammo.js';
import { rigidLivingForm } from './transplant-forms.js';
import { fitArmSurfaces } from './transplant-surface-arms.js';
import { fitHeadSkin } from './transplant-head.js';
import { fitIndependentBowGrip } from './transplant-bow-grip.js';
import { alignLooseItem, rigidItemSocket, detachedSurface, detachedGrip, transplantPropVisibility, fitHeldEquipment, seatLooseGrip } from './transplant-props.js';
import { readHeldItem } from './held-item.js';
import { animationMirror, keepInHand, seatWeapon, secondHandOnWeapon } from './transplant-weapon-seat.js';
import { orientHeldSurface } from './transplant-held-orientation.js';
import { motionFamilies, missedMotion, nativeShoulderCarrier } from './transplant-extra-motion.js';
import { bindLandmarks } from './transplant-bind-landmarks.js';
import { finishDonorPose, storedPoseClearance } from './transplant-donor-pose.js';
import { autoFixMirror, autoFixOptions, fixMarkers, LEG_TIMING, legTimingValue, standingHeight, TRUNK_LINE_SHARE } from './transplant-autofix.js';
import { engine2Pose } from './transplant-engine2.js';
import { pruneUnneededKeys } from './track-prune.js';
import { transplantGait, duplicateGaitChains, frontBodySupport } from './transplant-gait.js';
import {
  buildTransfer, clearTransferCache, copyBodyAnimation, defaultTransferPart, newSequenceExtents, sameKindSequence,
  jointMap, recipientForDonorWings, rigSizeRatio, transferForm, transferPartLabel, transferRig, transferWholeBody,
} from './anim-transfer.js';

const JOINT_KEYS = ['Bones', 'Helpers'];
const EFFECT_KEYS = ['ParticleEmitters', 'ParticleEmitters2', 'ParticleEmitterPopcorns', 'RibbonEmitters', 'Lights'];
const NODE_KEYS = [...JOINT_KEYS, 'Attachments', 'EventObjects', 'CollisionShapes', ...EFFECT_KEYS];
const TYPE_FLAGS = 0x7f00, BONE_FLAG = 256, NO_LENGTH = -2;
const v3 = value => new Vector3().fromArray(value);
const inv = q => q.clone().invert();
const near = (q, eps = 1e-6) => Math.abs(Math.abs(q.w) - 1) < eps;
const arc = (from, to) => from.lengthSq() > 1e-12 && to.lengthSq() > 1e-12 ? new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()) : new Quaternion();
const like = (template, values) => ArrayBuffer.isView(template) ? new template.constructor(values) : Array.from(values);
const sideSwap = key => key.replace(/^(arm|leg|wing)([LR])/, (_, kind, side) => kind + (side === 'L' ? 'R' : 'L'));

/** A copy of `model` reflected across its XZ plane (left and right exchanged), for a donor whose
 * weapon is in the other hand. Pivots, geometry, collision shapes and node keys are reflected. */
export function mirrorModel(model) {
  const copy = structuredClone(model), seen = new Set();
  const flip = array => { if (!array || seen.has(array)) return; seen.add(array); for (let i = 1; i < array.length; i += 3) array[i] = -array[i]; };
  for (const pivot of copy.PivotPoints || []) flip(pivot);
  for (const node of allNodes(copy)) flip(node.PivotPoint);
  for (const geoset of copy.Geosets || []) {
    flip(geoset.Vertices); flip(geoset.Normals);
    for (const box of [geoset, ...(geoset.Anims || [])]) if (box.MinimumExtent && box.MaximumExtent) { const lo = box.MinimumExtent[1]; box.MinimumExtent[1] = -box.MaximumExtent[1]; box.MaximumExtent[1] = -lo; }
  }
  for (const shape of copy.CollisionShapes || []) flip(shape.Vertices);
  const quat = v => { if (v) { v[0] = -v[0]; v[2] = -v[2]; } }, vec = v => { if (v) v[1] = -v[1]; };
  for (const node of allNodes(copy)) {
    for (const key of node.Rotation?.Keys || []) { quat(key.Vector); quat(key.InTan); quat(key.OutTan); }
    for (const key of node.Translation?.Keys || []) { vec(key.Vector); vec(key.InTan); vec(key.OutTan); }
  }
  return copy;
}

/** The transplant's reading of a rig is the shared one now: a limb that ends at a still skin carrier beside one joint that
 * moves ends at the moving joint in every reading (anim-transfer.js `endAtMovingJoints`, R2). Kept for callers. */
export function transplantReading(rig) { return rig; }

/** The turn that lays `from` along `to` and then, about `to`, turns `side` (when given) as near `sideTo` as it can. */
function alignFrames(from, to, side = null, sideTo = null) {
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return new Quaternion();
  const swing = arc(from, to);
  if (!side || !sideTo) return swing;
  const axis = to.clone().normalize();
  const s1 = side.clone().applyQuaternion(swing), s2 = sideTo.clone();
  s1.addScaledVector(axis, -s1.dot(axis)); s2.addScaledVector(axis, -s2.dot(axis));
  if (s1.lengthSq() < 1e-12 || s2.lengthSq() < 1e-12) return swing;
  const angle = Math.atan2(s1.clone().cross(s2).dot(axis), s1.dot(s2));
  return new Quaternion().setFromAxisAngle(axis, angle).multiply(swing);
}

// A broad rigid plate provides the twist about a wrist that a single handle
// cannot express. Look only at connected skin on the static hand carriers.
function wristPlateNormal(model, carriers) {
  let best = null, largest = 0;
  for (const geo of model.Geosets) {
    if (!geo.Faces?.length) continue;
    const ids = Array.from({length: geo.Vertices.length / 3}, (_, i) => vertexBones(geo, i));
    const eligible = i => ids[i].length === 1 && carriers.has(ids[i][0]);
    if (!ids.some((_, i) => eligible(i))) continue;
    for (const part of physicalSurfaceComponents(geo)) {
      if (part.faceIndices.length < 3 || !part.vertices.every(eligible)) continue;
      const faces = part.faceIndices.map(i => {
        const [a,b,c] = Array.from(geo.Faces.subarray(i * 3, i * 3 + 3), v => v3(geo.Vertices.subarray(v * 3, v * 3 + 3)));
        return b.sub(a).cross(c.sub(a));
      });
      const area = faces.reduce((sum, n) => sum + n.length(), 0);
      if (area <= largest) continue;
      const reference = faces.reduce((p, n) => n.lengthSq() > p.lengthSq() ? n : p).clone().normalize();
      const alignment = faces.reduce((sum,n) => sum + Math.abs(n.dot(reference)), 0);
      if (alignment < 0.85 * area) continue;
      best = reference;
      largest = area;
    }
  }
  return best;
}

/** Bind pivots of the first joints of the legs, averaged (else the body joint): the hip centre in the rest pose. */
function bindHipCentre(model, rig) {
  const byId = new Map(allNodes(model).map(n => [n.ObjectId, n])), at = id => v3(nodePivot(model, byId.get(id), id));
  const legs = Object.values(rig.parts || {}).filter(part => part.limbKind === 'leg');
  if (legs.length) return legs.map(part => at(part.joints[0])).reduce((a, b) => a.add(b), new Vector3()).divideScalar(legs.length);
  return rig.body != null ? at(rig.body) : new Vector3();
}

/** Pair one trunk part: the joint that carries `ownKey` with the joint that carries `theirKey`,
 * the joints above and below by order from there. Joints are listed from the top. */
function trunkMap(own, theirs, ownKey, theirKey) {
  const kB = Math.max(0, ownKey), kA = Math.max(0, theirKey), n = theirs.length;
  return own.map((_, i) => i === kB ? kA : i < kB ? Math.max(0, kA - (kB - i)) : Math.min(n - 1, kA + (i - kB)));
}

/** Every own track that is timed inside its animations (not on a global sequence), for refitting:
 * `{ owner, property, quaternion }` and event tracks `{ owner, event: true }`. */
function ownTimedTracks(roots) {
  const found = [];
  for (const root of roots) visitTracks(root, (track, { owner, property }) => { if (!Array.isArray(owner)) found.push({ owner, property, quaternion: property === 'Rotation' && track.Keys[0]?.Vector?.length === 4 }); }, {
    skip: ['Interval', 'Anims'],
    event(node) { found.push({ owner: node, event: true }); },
  });
  return found;
}

/** Refit the own tracks into the donor's animation list: each donor animation gets the keys of
 * the own animation of the same kind (else the own Stand), fitted to its length as the transfer
 * fits a body animation (whole loops for a looping one, stretched for one that plays once). */
function refitTracks(entries, ownSequences, globalSequences, newSequences, ownStand, sameTime = false) {
  if (!entries.length) return;
  const holderOf = list => ({ Sequences: ownSequences, GlobalSequences: globalSequences, Nodes: list });
  const plans = newSequences.map(sequence => {
    const start = sequence.Interval[0], length = sequence.Interval[1] - sequence.Interval[0];
    let kind = sameKindSequence({ Sequences: ownSequences }, sequence.Name);
    if (kind == null || !ownSequences[kind]?.Interval) kind = ownStand;
    const own = ownSequences[kind];
    if (!own?.Interval || length <= 0) return null;
    const ownLength = own.Interval[1] - own.Interval[0];
    if (ownLength <= 0) return null;
    const looping = !sameTime && !own.NonLooping;
    const rate = sameTime ? 1 : looping ? Math.max(1, Math.round(length / ownLength)) * ownLength / length : ownLength / length;
    // The own animation is read from a copy moved past the new one (geoset sweep): copyBodyAnimation clears the new
    // animation's time span first, so where the two share frames (a model on itself, or a donor animation lying over
    // the own one) the own keys were cleared before they were read and the track showed what no key shows.
    const shift = start + length + 1 - own.Interval[0];
    const sequences = ownSequences.map((s, i) => i === kind ? { ...s, Interval: [own.Interval[0] + shift, own.Interval[1] + shift] } : s);
    return { start, length, shift, from: own.Interval, sequences, clock: { sequence: kind, first: own.Interval[0] + shift, length: ownLength, looping, start: 0, rate, amount: 1, blend: 0 } };
  });
  const holderFor = (plan, list) => ({ ...holderOf(list), Sequences: plan.sequences });
  for (const entry of entries) {
    if (entry.event) {
      const original = entry.owner.EventTrack;
      if (isGlobalTrack(entry.owner, { GlobalSequences: globalSequences })) continue;
      const frames = [];
      for (const plan of plans) {
        if (!plan) continue;
        const copy = { EventTrack: Array.from(original).filter(f => f >= plan.from[0] && f <= plan.from[1]).map(f => f + plan.shift), GlobalSeqId: entry.owner.GlobalSeqId };
        copyBodyAnimation(holderFor(plan, [copy]), plan.clock, plan.start, plan.length);
        frames.push(...copy.EventTrack.filter(f => f >= plan.start && f <= plan.start + plan.length));
      }
      entry.owner.EventTrack = like(original, [...new Set(frames)].sort((a, b) => a - b));
      continue;
    }
    const track = entry.owner[entry.property];
    if (!track?.Keys || isGlobalTrack(track, { GlobalSequences: globalSequences })) continue;
    const keys = [], name = entry.quaternion ? 'Rotation' : 'Value';
    for (const plan of plans) {
      if (!plan) continue;
      const { Keys: _all, ...rest } = track;
      const copy = { [name]: { ...structuredClone(rest), Keys: keysInInterval(track, plan.from).map(key => ({ ...structuredClone(key), Frame: key.Frame + plan.shift })) } };
      copyBodyAnimation(holderFor(plan, [copy]), plan.clock, plan.start, plan.length);
      keys.push(...copy[name].Keys.filter(key => key.Frame >= plan.start && key.Frame <= plan.start + plan.length));
    }
    if (!keys.length && track.Keys.length) { holdTrack(entry, track, ownSequences[ownStand]?.Interval, globalSequences, newSequences); continue; }
    track.Keys = keys.sort((a, b) => a.Frame - b.Frame);
  }
}

/** Whether a key may go at an animation's start: a signed 32-bit frame and an end not before it (the Far Seer's "nothing"
 * runs from 4294967129 to 0: keys there broke the key order, KEYFRAME_ORDER, analysis-v2 class 8). */
const keyable = sequence => Number.isInteger(sequence?.Interval?.[0]) && sequence.Interval[0] >= -2147483648 && sequence.Interval[0] <= 2147483647 && sequence.Interval[1] >= sequence.Interval[0];
/** What the renderer shows for a track with no key in the playing animation (war3-model's defaults). */
const HELD = { EmissionRate: [0], Visibility: [1], Alpha: [1], Color: [1, 1, 1], Rotation: [0], Intensity: [0], AmbIntensity: [0] };
/** A refitted track that got no key in any new animation (its own animations have no counterpart in the donor's):
 * the preview reads a track's first key, so it is never left empty (failure sweep class 2). It shows what it showed
 * with no key: a node's move goes (its rest); anything else holds, in every animation, the value the renderer shows
 * where a track has no key (an effect's rate 0, a visibility, alpha or colour 1, a ribbon unseen), else its first value. */
function holdTrack(entry, track, stand, globalSequences, newSequences) {
  const { owner, property, quaternion } = entry;
  if (owner.ObjectId != null && ['Translation', 'Rotation', 'Scaling'].includes(property)) { delete owner[property]; return; }
  void stand; void globalSequences; void quaternion;
  let value = HELD[property] ?? null;
  if (property === 'Visibility' && ('HeightAbove' in owner || 'HeightBelow' in owner)) value = [0];
  const template = track.Keys[0].Vector;
  if (value == null) value = Array.from(template);
  track.LineType = 0;
  track.Keys = [...new Set(newSequences.filter(keyable).map(sequence => sequence.Interval[0]))].sort((a, b) => a - b).map(frame => ({ Frame: frame, Vector: like(template, [].concat(value)) }));
}

/** Keys in time order with no two on one frame (failure sweep class 8: a donor whose animation list is out of time
 * order, or whose animations share an interval, got per-animation keys in list order and twice). Only a track out of
 * order is touched. */
function orderKeys(M) {
  const visit = track => {
    const keys = track.Keys;
    if (!Array.isArray(keys) || keys.every((key, i) => i === 0 || key.Frame > keys[i - 1].Frame)) return;
    const list = [...keys].sort((a, b) => a.Frame - b.Frame);
    track.Keys = list.filter((key, i) => i === 0 || key.Frame !== list[i - 1].Frame);
  };
  for (const key of [...NODE_KEYS, 'GeosetAnims', 'Materials', 'TextureAnims', 'Cameras']) for (const owner of M[key] || []) visitTracks(owner, visit, { skip: ['Interval', 'Anims'] });
}

/** The weapon's vertices and attachments go back onto the hand they were baked onto (ids of the result). */
function holdWeaponOnHand(weapon, vertices, moves) {
  for (const [geoset, v, hand] of vertices) {
    const count = geoset.Vertices.length / 3, weights = geoset.SkinWeights;
    if (weights?.length >= count * 8) for (let i = 0; i < 4; i++) if (weights[v * 8 + i] === weapon && weights[v * 8 + 4 + i] > 0) weights[v * 8 + i] = hand;
    const group = geoset.Groups?.[geoset.VertexGroup?.[v]];
    if (!group) continue;
    const bones = [...new Set(Array.from(group, id => id === weapon ? hand : id))].sort((a, b) => a - b), key = bones.join(',');
    let index = geoset.Groups.findIndex(g => Array.from(g).join(',') === key);
    if (index < 0) index = geoset.Groups.push(bones) - 1;
    geoset.VertexGroup[v] = index;
    geoset.TotalGroupsCount = geoset.Groups.reduce((sum, g) => sum + g.length, 0);
  }
  for (const [node, hand] of moves) node.Parent = hand;
}

/** A matrix's inverse, or null when it has none (a node scaled to nothing) or holds a number that is not finite. */
function safeInverse(matrix) {
  if (!matrix) return null;
  const det = matrix.determinant();
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const inverse = matrix.clone().invert();
  return inverse.elements.every(Number.isFinite) ? inverse : null;
}

/** Safety net: no vertex, normal, pivot, key or extent of the result is left not finite. A bad vertex goes back to
 * the open model's bind place, a pivot to its parent's, a node's key to rest (no move, no turn, full size), any other
 * key to the track's last good value. -> counts of what was held. */
function holdNonFinite(M, source) {
  const ok = Number.isFinite, held = { vertices: 0, pivots: 0, keys: 0 };
  (M.Geosets || []).forEach((geoset, g) => {
    for (const name of ['Vertices', 'Normals']) {
      const a = geoset[name], b = source.Geosets?.[g]?.[name];
      if (!a) continue;
      for (let i = 0; i + 2 < a.length; i += 3) {
        if (ok(a[i]) && ok(a[i + 1]) && ok(a[i + 2])) continue;
        const rest = b && ok(b[i]) && ok(b[i + 1]) && ok(b[i + 2]) ? [b[i], b[i + 1], b[i + 2]] : name === 'Normals' ? [0, 0, 1] : [0, 0, 0];
        a[i] = rest[0]; a[i + 1] = rest[1]; a[i + 2] = rest[2];
        if (name === 'Vertices') held.vertices++;
      }
    }
  });
  const nodes = allNodes(M), byId = new Map(nodes.map(node => [node.ObjectId, node]));
  const finite = v => v == null || (typeof v === 'number' ? ok(v) : Array.from(v).every(ok));
  for (const node of nodes) if (node.PivotPoint && !finite(node.PivotPoint)) {
    let rest = [0, 0, 0];
    for (let at = byId.get(node.Parent); at; at = byId.get(at.Parent)) if (finite(at.PivotPoint)) { rest = Array.from(at.PivotPoint); break; }
    node.PivotPoint = new Float32Array(rest);
    held.pivots++;
  }
  const visit = (track, { owner, property }) => {
    let last = null;
    for (const key of track.Keys) {
      if ([key.Vector, key.InTan, key.OutTan].every(finite)) { last = key.Vector; continue; }
      const size = key.Vector?.length ?? 1;
      const rest = owner?.ObjectId != null && property === 'Rotation' ? [0, 0, 0, 1] : owner?.ObjectId != null && property === 'Scaling' ? [1, 1, 1] : owner?.ObjectId != null && property === 'Translation' ? [0, 0, 0] : last ? Array.from(last) : new Array(size).fill(0);
      const template = key.Vector ?? new Float32Array(size);
      key.Vector = like(template, rest);
      if (key.InTan) key.InTan = like(template, rest);
      if (key.OutTan) key.OutTan = like(template, rest);
      last = key.Vector;
      held.keys++;
    }
  };
  for (const key of [...NODE_KEYS, 'GeosetAnims', 'Materials', 'TextureAnims', 'Cameras']) for (const owner of M[key] || []) visitTracks(owner, visit, { skip: ['Interval', 'Anims'] });
  return held;
}

/** Extents that are not finite (from motion that was not) become the bind box of the result's vertices. */
function holdExtents(M) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const geoset of M.Geosets || []) for (let i = 0; i < (geoset.Vertices?.length || 0); i++) { const c = i % 3, v = geoset.Vertices[i]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  if (!Number.isFinite(lo[0])) { lo.fill(0); hi.fill(0); }
  const radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  let held = 0;
  for (const box of [...(M.Sequences || []), ...(M.Geosets || []), ...(M.Geosets || []).flatMap(geoset => geoset.Anims || [])]) {
    const bad = ['MinimumExtent', 'MaximumExtent'].some(name => box[name] && !Array.from(box[name]).every(Number.isFinite)) || (box.BoundsRadius != null && !Number.isFinite(box.BoundsRadius));
    if (!bad) continue;
    if (box.MinimumExtent) box.MinimumExtent = like(box.MinimumExtent, lo);
    if (box.MaximumExtent) box.MaximumExtent = like(box.MaximumExtent, hi);
    if (box.BoundsRadius != null) box.BoundsRadius = radius;
    held++;
  }
  return held;
}

/** Pivots within this share of the hip height count as one place (twin chains: the Ogre's second arm and the Ghoul's corpse
 * skeleton sit within 0.022; the nearest pair that is no twin, 0.044). */
const TWIN_NEAR = 0.03;
/** An own extra rides a donor chain whose top sits within this share of the hip height of its own top (class E1). */
const EXTRA_NEAR = 0.1;
/** Own skin outside the body rides a part joint (or stays still in the world) instead of the body joint when it drifts at most
 * this share as far against it as against the body joint, through the model's own everyday animations (class K1). */
const FOLLOW_SHARE = 0.75;
/** A neck counts as much shorter than the donor's when its share of the chest-to-head distance is under this share of the
 * donor's; its head then goes where the donor's sits from its chest, as for a model with no neck. From the 162 necked-on-necked
 * pairs of the humanoid set (humanoid r4): every same-kind pair whose neck pointed over 25 deg off the donor's has a ratio
 * under 0.72 (Minotaur on the Gnoll 0.71, 32 deg); above 0.75 the old turn left at most 22 deg (Draenei on the Furbolg). */
const SHORT_NECK = 0.75;
const DEATH_KIND = /death|decay|dissipate/i, NOT_EVERYDAY = /death|decay|dissipate|portrait/i;
/** Twin chains: own joints outside the recognised body whose pivots sit on body joints, each under its parent's twin, in
 * groups of two or more joints, whose skin shows in everyday animations and which move with their twins through the own
 * Stand (the Ogre's second left arm). A corpse skeleton (skin shown only in Death or Decay: the Ghoul's) is no twin: the
 * transplant hides it there. -> Map own joint -> body joint. */
function twinChains({ model, rigB, treeB, ownNodes, ownById, pB, partJoint, bodyAncestors }) {
  const twin = new Map();
  if (!rigB.ok) return twin;
  const isJoint = id => JOINT_KEYS.some(k => (model[k] || []).includes(ownById.get(id)));
  const inBody = id => partJoint(id) || bodyAncestors.has(id) || treeB.ancestors(id).some(partJoint);
  const ids = ownNodes.map(n => n.ObjectId).filter(isJoint);
  const body = ids.filter(inBody), near = TWIN_NEAR * rigB.hipHeight;
  const outside = ids.filter(id => !inBody(id)).sort((a, b) => treeB.ancestors(a).length - treeB.ancestors(b).length);
  const proposed = new Map();
  for (const id of outside) {
    const up = proposed.get(treeB.parentOf(id)), at = pB(id);
    let best = null, distance = Infinity;
    for (const b of body) {
      if (up != null && b !== up && !treeB.ancestors(b).includes(up)) continue;
      const d = at.distanceTo(pB(b));
      if (d < distance) { distance = d; best = b; }
    }
    if (best != null && distance <= near) proposed.set(id, best);
  }
  // Groups: a proposed joint whose parent is not proposed heads one.
  const groups = new Map();
  for (const id of proposed.keys()) {
    let head = id;
    while (proposed.has(treeB.parentOf(head))) head = treeB.parentOf(head);
    if (!groups.has(head)) groups.set(head, []);
    groups.get(head).push(id);
  }
  for (const [head, members] of groups) if (members.length < 2) groups.delete(head);
  // Skin per group: vertices under the head shown in an everyday animation.
  const sequences = model.Sequences || [], everyday = sequences.filter(s => s.Interval && !NOT_EVERYDAY.test(String(s.Name || '')));
  const shownEveryday = index => {
    const alpha = (model.GeosetAnims || []).find(item => item.GeosetId === index)?.Alpha;
    return !alpha?.Keys?.length || isGlobalTrack(alpha, model) || !everyday.length || everyday.some(sequence => sampleShows(model, alpha, sequence));
  };
  const headOf = new Map();
  for (const id of ids) { const h = treeB.ancestors(id, true).find(a => groups.has(a)); if (h != null) headOf.set(id, h); }
  const alive = new Map([...groups.keys()].map(h => [h, 0]));
  (model.Geosets || []).forEach((geoset, index) => {
    if (!shownEveryday(index)) return;
    const count = (geoset.Vertices?.length || 0) / 3, weights = geoset.SkinWeights;
    for (let v = 0; v < count; v++) {
      const bones = weights?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => weights[v * 8 + 4 + i] > 0).map(i => weights[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      for (const h of new Set(bones.map(id => headOf.get(id)).filter(h => h != null))) alive.set(h, alive.get(h) + 1);
    }
  });
  const stand = standSequenceIndex(model), interval = sequences[stand]?.Interval;
  const movesWith = members => {
    if (!interval) return false;
    for (let k = 0; k <= 8; k++) {
      const m = sampleNodeMatrices(model, Math.round(interval[0] + k / 8 * (interval[1] - interval[0])), stand);
      for (const id of members) {
        const a = pB(id).applyMatrix4(m.get(id) || new Matrix4()), b = pB(proposed.get(id)).applyMatrix4(m.get(proposed.get(id)) || new Matrix4());
        if (!(a.distanceTo(b) <= near)) return false;
      }
    }
    return true;
  };
  for (const [head, members] of groups) if (alive.get(head) > 0 && movesWith(members)) for (const id of members) twin.set(id, proposed.get(id));
  return twin;
}
/** Whether a geoset alpha track shows anywhere in an animation. */
function sampleShows(model, track, sequence) {
  const [start, end] = sequence.Interval, frames = [start, (start + end) / 2, end, ...track.Keys.map(key => key.Frame).filter(frame => frame >= start && frame <= end)];
  return frames.some(frame => sampleTrack(track, frame, { interval: sequence.Interval, globalSequences: model.GlobalSequences, globalTime: 0, fallback: 1 }) > 0.001);
}
/** In the result's Death and Decay animations every geoset shows as the open model's animation `source` shows it (hidden
 * where it hides it throughout, else at the highest value it gives it), and nothing shows where the donor hides its body. */
function holdShowing(M, model, source, newSequences, donor) {
  if (!source?.Interval) return;
  const targets = newSequences.filter(s => DEATH_KIND.test(String(s.Name || ''))), body = donorBodyAlpha(donor);
  // Where the donor hides its own body (the Grunt's Decay Bone: its bones lie on other joints), so does this model.
  const bodyShows = (sequence, frame) => !body || sampleTrack(body, frame, { interval: sequence.Interval, globalSequences: donor.GlobalSequences, globalTime: 0, fallback: 1 }) > 0.001;
  // A hero often has no GEOA at all. Its permanently visible skin still needs
  // the donor's disappearance. Keep the recipient's static opacity in every
  // other clip, including its team glow.
  const disappears = body && targets.some(s => [s.Interval[0], s.Interval[1],
    ...body.Keys.filter(k => k.Frame >= s.Interval[0] && k.Frame <= s.Interval[1]).map(k => k.Frame)]
    .some(frame => !bodyShows(s, frame)));
  if (disappears) for (const [gi] of M.Geosets.entries()) {
    const existing = M.GeosetAnims.find(a => a.GeosetId === gi);
    const alpha = existing?.Alpha ?? 1;
    if (typeof alpha !== 'number' || alpha <= 0) continue;
    const values = new Map();
    for (const seq of newSequences) {
      const [a,b] = seq.Interval;
      const death = DEATH_KIND.test(seq.Name);
      const frames = [a,b];
      if (death) for (const k of body.Keys) if (k.Frame > a && k.Frame < b) frames.push(k.Frame);
      for (const f of frames) values.set(f, death && !bodyShows(seq,f) ? 0 : alpha);
    }
    (existing ?? ensureGeosetAnimation(M,gi)).Alpha = { LineType: 0, GlobalSeqId: null,
      Keys: [...values].sort(([a],[b]) => a-b).map(([Frame,v]) => ({Frame,Vector:new Float32Array([v])})) };
  }
  (model.GeosetAnims || []).forEach(anim => {
    const index = anim.GeosetId, own = anim.Alpha, track = (M.GeosetAnims || []).find(item => item.GeosetId === index)?.Alpha;
    if (!own?.Keys?.length || !track?.Keys || isGlobalTrack(own, model)) return;
    const [start, end] = source.Interval, frames = [start, (start + end) / 2, end, ...own.Keys.map(key => key.Frame).filter(frame => frame >= start && frame <= end)];
    const value = Math.max(0, ...frames.map(frame => sampleTrack(own, frame, { interval: source.Interval, globalSequences: model.GlobalSequences, globalTime: 0, fallback: 1 })));
    const template = track.Keys[0]?.Vector ?? own.Keys[0].Vector;
    const key = (frame, x) => { const k = { Frame: frame, Vector: like(template, [x]) }; if (track.LineType >= 2) { k.InTan = like(template, [x]); k.OutTan = like(template, [x]); } return k; };
    for (const sequence of targets) {
      const [s0, s1] = sequence.Interval, frames = new Set([s0, s1]);
      if (body) for (const k of body.Keys) if (k.Frame > s0 && k.Frame < s1) frames.add(k.Frame);
      track.Keys = track.Keys.filter(k => k.Frame < s0 || k.Frame > s1);
      for (const frame of [...frames].sort((x, y) => x - y)) track.Keys.push(key(frame, bodyShows(sequence, frame) ? value : 0));
    }
    track.Keys.sort((x, y) => x.Frame - y.Frame);
  });
}

/** The alpha track of the donor's body: its biggest geoset shown in its Stand, when that one is keyed (else null). */
function donorBodyAlpha(D) {
  const stand = D.Sequences?.[standSequenceIndex(D)];
  let best = null, size = 0;
  (D.Geosets || []).forEach((geoset, index) => {
    const alpha = (D.GeosetAnims || []).find(item => item.GeosetId === index)?.Alpha, count = (geoset.Vertices?.length || 0) / 3;
    const keyed = alpha?.Keys?.length && !isGlobalTrack(alpha, D);
    if (keyed && stand?.Interval && !sampleShows(D, alpha, stand)) return;
    if (count > size) { size = count; best = keyed ? alpha : null; }
  });
  return best;
}

/** Donor corpse swap (xfer-overnight.md, 20 Nov 2026; the owner's Berserker on the Ghoul vanished when it died). Where a
 * donor animation of death kind hides the donor's living body (`donorBodyAlpha`) and shows a death body (its biggest
 * geoset hidden in the Stand):
 * - when the death body hangs on joints that twin the living ones (pivots within `TWIN_NEAR` hip heights, each under its
 *   parent's twin; at least `TWIN_DEATH_SHARE` of its vertices), the living joints move as their twins do in that
 *   animation (each pivot where its twin's goes, turned as it turns; keyed at the joints' own keys and wherever a
 *   straight line between keys would miss, down to 33 ms) and the
 *   living body shows where either shows;
 * - otherwise, in a Death (not Decay or Dissipate), the living body shows where either shows (it follows the living joints).
 * `D` (the engine's own copy of the donor) is changed in place. -> [{ sequence, twin, joints }] */
const TWIN_DEATH_SHARE = 0.9;
function donorDeathSwap(D, rigA, droppedWeapon) {
  const done = [], stand = standSequenceIndex(D), body = donorBodyAlpha(D);
  if (!rigA.ok || stand < 0 || !body) return done;
  const nodes = allNodes(D), byId = new Map(nodes.map(n => [n.ObjectId, n])), tree = nodeIndex(D, nodes);
  const isJoint = id => JOINT_KEYS.some(k => (D[k] || []).includes(byId.get(id)));
  const alphaOf = g => (D.GeosetAnims || []).find(item => item.GeosetId === g)?.Alpha;
  const keyed = track => track?.Keys?.length && !isGlobalTrack(track, D);
  const bonesOf = (geoset, v) => { const skin = geoset.SkinWeights; return skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []); };
  const standSequence = D.Sequences[stand];
  const living = [], deathOnly = [];
  (D.Geosets || []).forEach((geoset, g) => { const alpha = alphaOf(g); if (!keyed(alpha) || sampleShows(D, alpha, standSequence)) living.push(g); else deathOnly.push(g); });
  const livingJoints = new Set();
  for (const g of living) { const geoset = D.Geosets[g]; for (let v = 0; v < geoset.Vertices.length / 3; v++) for (const id of bonesOf(geoset, v)) for (const a of tree.ancestors(id, true)) livingJoints.add(a); }
  if (droppedWeapon) livingJoints.add(droppedWeapon.driver);
  const pivot = id => v3(nodePivot(D, byId.get(id), id)), near = TWIN_NEAR * rigA.hipHeight;
  const show = (track, sequence, frame) => sampleTrack(track, frame, { interval: sequence.Interval, globalSequences: D.GlobalSequences, globalTime: 0, fallback: 1 });
  const hasKeys = id => ['Translation', 'Rotation', 'Scaling'].some(p => byId.get(id)?.[p]?.Keys?.length);
  D.Sequences.forEach((sequence, si) => {
    if (!sequence.Interval || !DEATH_KIND.test(String(sequence.Name || ''))) return;
    const [a, b] = sequence.Interval, probe = [a, (a + b) >> 1, b, ...body.Keys.map(k => k.Frame).filter(f => f > a && f < b)];
    if (probe.every(f => show(body, sequence, f) > 0.001)) return;
    // The death body: the biggest geoset hidden in the Stand that shows here.
    let deathGeoset = -1;
    for (const g of deathOnly) if (sampleShows(D, alphaOf(g), sequence) && (deathGeoset < 0 || D.Geosets[g].Vertices.length > D.Geosets[deathGeoset].Vertices.length)) deathGeoset = g;
    if (deathGeoset < 0) return;
    const geoset = D.Geosets[deathGeoset], count = geoset.Vertices.length / 3;
    // Its joints' twins among the living joints (a joint of the living body is its own twin).
    const corpse = new Set();
    for (let v = 0; v < count; v++) for (const id of bonesOf(geoset, v)) for (const x of tree.ancestors(id, true)) if (isJoint(x) && !livingJoints.has(x)) corpse.add(x);
    const twin = new Map(), candidates = [...livingJoints].filter(isJoint);
    for (const c of [...corpse].sort((x, y) => tree.ancestors(x).length - tree.ancestors(y).length)) {
      const parent = tree.parentOf(c), up = parent == null ? null : livingJoints.has(parent) ? parent : twin.get(parent), at = pivot(c);
      let best = null, score = Infinity;
      for (const l of candidates) {
        if (up != null && l !== up && !tree.ancestors(l).includes(up)) continue;
        const d = at.distanceTo(pivot(l));
        if (d > near) continue;
        const s = d + (up != null && tree.parentOf(l) !== up ? near : 0); // a direct child of the parent's twin first
        if (s < score) { score = s; best = l; }
      }
      if (best != null) twin.set(c, best);
    }
    let twinned = 0;
    for (let v = 0; v < count; v++) if (bonesOf(geoset, v).every(id => livingJoints.has(id) || twin.has(id))) twinned++;
    // A twin skeleton is a chain (two joints or more, as `twinChains`): one joint on a living pivot is no copy of the body.
    let isTwin = count > 0 && twin.size >= 2 && twinned >= TWIN_DEATH_SHARE * count;
    let skinMatch = false;
    if (!isTwin && rigA.actors?.length > 1) {
      const dying = deathOnly.filter(i => sampleShows(D, alphaOf(i), sequence));
      const matches = deathSkinTwins(D,tree,living,dying);
      const confirmed = new Set(matches.values());
      const seated = transferRig(D, {actor:'seated',sequence:stand});
      const anchors = [seated.parts?.hips?.marker, seated.parts?.chest?.marker,
        ...Object.values(rigA.parts).filter(p => p.limbKind === 'leg').map(p => p.joints[0])];
      if (anchors.every(id => confirmed.has(id))) {
        twin.clear();
        for (const [c,l] of matches) if (isJoint(c) && isJoint(l) && c !== l) twin.set(c,l);
        isTwin = skinMatch = true;
      }
    }
    const drops = skinMatch && droppedWeapon && sampleShows(D,alphaOf(droppedWeapon.geoset),sequence);
    if (drops) {
      twin.set(droppedWeapon.copy, droppedWeapon.driver);
      droppedWeapon.used = true;
    }
    if (!isTwin && (!/death/i.test(String(sequence.Name || '')) || /decay|dissipate/i.test(String(sequence.Name || '')))) return;
    let moved = 0;
    if (isTwin && twin.size) {
      // Each living joint's world placement: its twin's where it has one, else carried by its parent (own local motion).
      const order = [...livingJoints].filter(isJoint).sort((x, y) => tree.ancestors(x).length - tree.ancestors(y).length);
      const livingTwin = new Map(); for (const [c, l] of twin) if (!livingTwin.has(l)) livingTwin.set(l, c);
      const skip = l => { const c = livingTwin.get(l); return c == null || (!hasKeys(l) && !hasKeys(c) && (tree.parentOf(l) ?? null) === (tree.parentOf(c) == null ? null : livingJoints.has(tree.parentOf(c)) ? tree.parentOf(c) : twin.get(tree.parentOf(c)) ?? -2)); };
      const global = l => ['Translation', 'Rotation', 'Scaling'].some(p => byId.get(l)?.[p]?.Keys?.length && isGlobalTrack(byId.get(l)[p], D));
      const written = order.filter(l => !skip(l) && !global(l));
      const cache = new Map();
      // The local placement (t, r, s as node keys) of every written joint at a frame.
      const localsAt = frame => {
        if (cache.has(frame)) return cache.get(frame);
        const W = sampleNodeMatrices(D, frame, si), placed = new Map(), out = new Map();
        for (const l of order) {
          const parent = tree.parentOf(l), P = parent != null && byId.has(parent) ? placed.get(parent) ?? W.get(parent) : null;
          const c = livingTwin.get(l);
          // Its pivot goes where the twin's goes (turned as the twin turns), so the joints stand exactly as the corpse's.
          if (skinMatch && show(body,sequence,frame) > show(alphaOf(deathGeoset),sequence,frame)) placed.set(l,W.get(l).clone());
          else if (drops && l === droppedWeapon.driver) placed.set(l,W.get(c).clone().multiply(droppedWeapon.relation));
          else if (c != null) placed.set(l, W.get(c).clone().multiply(new Matrix4().makeTranslation(pivot(c).sub(pivot(l)))));
          else placed.set(l, P ? P.clone().multiply(safeInverse(W.get(parent)) ?? new Matrix4()).multiply(W.get(l)) : W.get(l).clone());
          if (skip(l) || global(l)) continue;
          const local = (P ? safeInverse(P) ?? new Matrix4() : new Matrix4()).multiply(placed.get(l));
          const pos = new Vector3(), r = new Quaternion(), sc = new Vector3();
          local.decompose(pos, r, sc);
          const p = pivot(l);
          out.set(l, { t: pos.sub(p).add(p.clone().multiply(sc).applyQuaternion(r)), r, s: sc });
        }
        cache.set(frame, out);
        return out;
      };
      // Breakpoints, per joint: the ends and every key of its twin and its parent's twin inside; halves wherever a straight
      // line between two breakpoints misses it by more than 0.01 hip heights or a degree (down to 33 ms), as feet down does.
      const tolT = 0.01 * rigA.hipHeight, tolR = Math.PI / 180, twinOfLiving = l => livingTwin.get(l);
      const framesOf = l => {
        const ends = new Set([a, b]);
        if (skinMatch) for (const track of [body,alphaOf(deathGeoset)]) for (const k of track.Keys) {
          if (k.Frame >= a && k.Frame <= b) {
            ends.add(k.Frame);
            ends.add(Math.max(a,k.Frame-1));
          }
        }
        for (const id of [twinOfLiving(l), twinOfLiving(tree.parentOf(l))]) if (id != null) for (const p of ['Translation', 'Rotation', 'Scaling']) for (const k of byId.get(id)?.[p]?.Keys || []) if (k.Frame > a && k.Frame < b) ends.add(k.Frame);
        const sorted = [...ends].sort((x, y) => x - y), frames = [sorted[0]];
        const misses = (f0, f1, f) => {
          const u = (f - f0) / (f1 - f0), p = localsAt(f0).get(l), q = localsAt(f1).get(l), x = localsAt(f).get(l);
          return x.t.distanceTo(p.t.clone().lerp(q.t, u)) > tolT || x.r.angleTo(p.r.clone().slerp(q.r, u)) > tolR || x.s.distanceTo(p.s.clone().lerp(q.s, u)) > 0.01;
        };
        const refine = (f0, f1) => {
          if (f1 - f0 <= 33 || ![0.25, 0.5, 0.75].some(share => misses(f0, f1, Math.round(f0 + (f1 - f0) * share)))) return;
          const mid = Math.round((f0 + f1) / 2);
          refine(f0, mid); frames.push(mid); refine(mid, f1);
        };
        for (let i = 1; i < sorted.length; i++) { refine(sorted[i - 1], sorted[i]); frames.push(sorted[i]); }
        return frames;
      };
      const samples = written.map(l => [l, framesOf(l).map(frame => ({ frame, ...localsAt(frame).get(l) }))]);
      for (const [l, list] of samples) {
        const node = byId.get(l);
        for (let i = 1; i < list.length; i++) if (list[i].r.dot(list[i - 1].r) < 0) list[i].r = list[i].r.clone().set(-list[i].r.x, -list[i].r.y, -list[i].r.z, -list[i].r.w);
        const scaled = node.Scaling?.Keys?.length || list.some(k => Math.abs(k.s.x - 1) + Math.abs(k.s.y - 1) + Math.abs(k.s.z - 1) > 1e-3);
        for (const [property, get, size] of [['Translation', k => k.t.toArray(), 3], ['Rotation', k => k.r.toArray(), 4], ...(scaled ? [['Scaling', k => k.s.toArray(), 3]] : [])]) {
          if (!node[property]?.Keys) node[property] = { LineType: 1, GlobalSeqId: null, Keys: [] };
          const track = node[property], type = track.LineType, template = track.Keys[0]?.Vector ?? new Float32Array(size);
          const values = list.map(get), rest = track.Keys.filter(k => k.Frame < a || k.Frame > b);
          // Tangents that make every LineType move straight between the keys (a rotation's tangent is its own value).
          const fresh = list.map((k, i) => {
            const v = values[i], key = { Frame: k.frame, Vector: like(template, v) };
            if (type >= 2) {
              if (property === 'Rotation') { key.InTan = like(template, v); key.OutTan = like(template, v); }
              else {
                const prev = values[i - 1] ?? v, next = values[i + 1] ?? v;
                key.InTan = like(template, type === 3 ? v.map((x, j) => x - (x - prev[j]) / 3) : v.map((x, j) => x - prev[j]));
                key.OutTan = like(template, type === 3 ? v.map((x, j) => x + (next[j] - x) / 3) : v.map((x, j) => next[j] - x));
              }
            }
            return key;
          });
          track.Keys = [...rest, ...fresh].sort((x, y) => x.Frame - y.Frame);
        }
        moved++;
      }
    }
    // Visibility: the living body shows where it or the death body shows.
    const death = alphaOf(deathGeoset);
    for (const g of living) {
      const alpha = alphaOf(g);
      if (!keyed(alpha)) continue;
      const frames = [...new Set([a, b, ...alpha.Keys.map(k => k.Frame), ...death.Keys.map(k => k.Frame)].filter(f => f >= a && f <= b))].sort((x, y) => x - y);
      const values = frames.map(f => Math.max(show(alpha, sequence, f), show(death, sequence, f)));
      const template = alpha.Keys[0].Vector;
      alpha.Keys = [...alpha.Keys.filter(k => k.Frame < a || k.Frame > b), ...frames.map((f, i) => { const k = { Frame: f, Vector: like(template, [values[i]]) }; if (alpha.LineType >= 2) { k.InTan = like(template, [values[i]]); k.OutTan = like(template, [values[i]]); } return k; })].sort((x, y) => x.Frame - y.Frame);
    }
    done.push({ sequence: sequence.Name, twin: isTwin, joints: moved });
  });
  if (done.length) clearTransferCache(D);
  return done;
}

/** Donor weapon swap (owner 20 Nov 2026, the Kurgan on the Grunt: "the grunt throws his weapon, the kurgans weapon is
 * welded to his hand"). A donor that throws, drops or puts down its weapon by hiding the weapon it holds and showing a loose
 * copy instead (the Grunt's Stand Victory, Death and Decay Flesh: `Grunt2_08Axe` hidden, `Grunt2_15AxeFree` shown; the
 * Headhunter's, Centaur's and Dryad's Death): where the copy shows and the held weapon is hidden, the held weapon's bone
 * moves as the copy does, so whatever rides it (the model's weapon) is thrown, caught and dropped with the donor's. Each
 * moment it is placed as the held weapon would sit to look like the copy: the copy's frame times the two frames' relation
 * at a swap moment (where one takes over from the other; of all swaps, the one where the two pieces match best in place
 * and size, within WEAPON_MATCH weapon lengths). Where the held weapon shows again, its own keys go on as before (a key
 * just before and at each switch).
 * - The held weapon: the geosets (each with WEAPON_SHARE of its vertices) skinned at or below the joint the transplant
 *   reads the weapon from (its weapon attachment's joint, else its weapon hand); its bone is the one most of them hang on
 *   alone. That bone is no part joint (it moves; the weapon attachment is hung from it when it hung elsewhere, so the
 *   transplant reads the weapon from it), or it is the hand itself (the weapon in the hand's own skin): then the copy's
 *   bone (`moves`) carries the weapon everywhere instead, hung from the hand where the weapon is held and moving as the
 *   copy where the copy shows, and the weapon attachment hangs from it, where it sat.
 * - A copy: a geoset hidden in the Stand, none of it skinned at or below that joint, WEAPON_SHARE of it on one bone of no
 *   part with nothing of the living body at or below it, the size of the held weapon within 0.5x to 2x, shown in some
 *   frame where every held weapon geoset is hidden. One that does not match the held weapon but hangs from the same hand
 *   is another weapon held there (Arthas's hammer): in each animation the weapon takes its grip where it first shows.
 * `D` (the engine's own copy of the donor) is changed in place. -> [{ sequence, copy (bone name), moves, spans: [[from, to]], miss }] */
const WEAPON_SHARE = 0.9, WEAPON_MATCH = 0.25;
export function donorWeaponSwap(D, rigA) {
  const done = [], stand = standSequenceIndex(D);
  if (!rigA.ok || stand < 0) return done;
  const nodes = allNodes(D), byId = new Map(nodes.map(n => [n.ObjectId, n])), tree = nodeIndex(D, nodes);
  const isJoint = id => JOINT_KEYS.some(k => (D[k] || []).includes(byId.get(id)));
  const partJoints = new Set(Object.values(rigA.parts || {}).flatMap(part => part.joints || []));
  // The joint the transplant reads the weapon from (its weapon attachment's joint, else its weapon hand); `point` is the
  // weapon attachment it reads (with no joint above it, the first one).
  const hung = (D.Attachments || []).find(node => /weapon/i.test(node?.Name || '') && node.Parent != null && node.Parent !== -1);
  const point = hung ?? (D.Attachments || []).find(node => /weapon/i.test(node?.Name || ''));
  const read = hung ? tree.ancestors(hung.ObjectId).find(isJoint) ?? null : Object.values(rigA.parts || {}).find(part => part.weapon)?.marker ?? null;
  if (!point || read == null) return done;
  const isHand = id => Object.values(rigA.parts || {}).some(part => part.limbKind === 'arm' && part.marker === id);
  if (partJoints.has(read) && !isHand(read)) return done;
  const subtree = top => new Set(nodes.map(n => n.ObjectId).filter(id => tree.ancestors(id, true).includes(top)));
  const below = subtree(read), hand = tree.ancestors(read, true).find(isHand) ?? null;
  const bonesOf = (geoset, v) => { const skin = geoset.SkinWeights; return skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []); };
  const alphaOf = g => (D.GeosetAnims || []).find(item => item.GeosetId === g)?.Alpha;
  const keyed = track => track?.Keys?.length && !isGlobalTrack(track, D);
  const show = (track, sequence, frame) => !keyed(track) ? 1 : sampleTrack(track, frame, { interval: sequence.Interval, globalSequences: D.GlobalSequences, globalTime: 0, fallback: 1 });
  const box = list => { const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity); for (const p of list) { lo.min(p); hi.max(p); } return { lo, hi, side: Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z) }; };
  const standSequence = D.Sequences[stand];
  const weaponGeosets = [], others = [], living = new Set();
  (D.Geosets || []).forEach((geoset, g) => {
    const count = geoset.Vertices?.length / 3 || 0;
    if (!count) return;
    let inside = 0, touches = false;
    const shown = !keyed(alphaOf(g)) || sampleShows(D, alphaOf(g), standSequence);
    for (let v = 0; v < count; v++) { const bones = bonesOf(geoset, v); if (bones.length && bones.every(id => below.has(id))) inside++; if (bones.some(id => below.has(id))) touches = true; if (shown) for (const id of bones) living.add(id); }
    if (inside >= WEAPON_SHARE * count) weaponGeosets.push(g); else if (!touches) others.push(g);
  });
  if (!weaponGeosets.length || !weaponGeosets.every(g => keyed(alphaOf(g)))) return done;
  // The held weapon's own bone: the one most of its vertices hang on alone (the Grunt's Grunt2_08Axe, the Centaur's Axe
  // under its hand mesh); on the hand itself, the weapon is skinned on the hand.
  const alone = new Map();
  for (const g of weaponGeosets) { const geoset = D.Geosets[g]; for (let v = 0; v < geoset.Vertices.length / 3; v++) { const bones = bonesOf(geoset, v); if (bones.length === 1 && below.has(bones[0])) alone.set(bones[0], (alone.get(bones[0]) || 0) + 1); } }
  const weapon = [...alone].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0] ?? null;
  const onHand = weapon != null && isHand(weapon);
  if (weapon == null || partJoints.has(weapon) && !onHand) return done;
  const weaponNode = byId.get(weapon), global = node => ['Translation', 'Rotation', 'Scaling'].some(p => node?.[p]?.Keys?.length && isGlobalTrack(node[p], D));
  if (global(weaponNode) || tree.parentOf(weapon) == null) return done;
  // Shapes are compared on the vertices skinned at or below each one's bone (the held weapon's, the copy's): a spear with
  // its feathers against the dropped spear with its own.
  const skinnedUnder = (top, geosets) => { const under = subtree(top); return geosets.map(g => [g, Array.from({ length: D.Geosets[g].Vertices.length / 3 }, (_, v) => v).filter(v => { const bones = bonesOf(D.Geosets[g], v); return bones.length && bones.every(id => under.has(id)); })]).filter(([, list]) => list.length); };
  const heldVertices = skinnedUnder(weapon, weaponGeosets);
  const held = box(heldVertices.flatMap(([g, list]) => list.map(v => new Vector3().fromArray(D.Geosets[g].Vertices, v * 3))));
  const copies = [];
  for (const g of others) {
    const alpha = alphaOf(g);
    if (!keyed(alpha) || sampleShows(D, alpha, standSequence)) continue;
    const geoset = D.Geosets[g], count = geoset.Vertices.length / 3, on = new Map();
    for (let v = 0; v < count; v++) { const bones = bonesOf(geoset, v); if (bones.length === 1) on.set(bones[0], (on.get(bones[0]) || 0) + 1); }
    const [carrier, share] = [...on].sort((x, y) => y[1] - x[1])[0] ?? [null, 0];
    if (carrier == null || share < WEAPON_SHARE * count || partJoints.has(carrier) || global(byId.get(carrier))) continue;
    // Nothing of the living body (the Stand's geosets, a part joint) hangs at or below the copy's bone.
    const under = subtree(carrier);
    if ([...under].some(id => living.has(id) || partJoints.has(id))) continue;
    const shape = box(skinnedUnder(carrier, others).flatMap(([c, list]) => list.map(v => new Vector3().fromArray(D.Geosets[c].Vertices, v * 3))));
    if (!(shape.side > 0.5 * held.side && shape.side < 2 * held.side)) continue;
    if (!copies.some(copy => copy.carrier === carrier)) copies.push({ g, alpha, carrier, shape });
  }
  if (!copies.length) return done;
  // Per animation, where each copy shows and every held weapon geoset is hidden: [[from, to]], `to` = the first frame the
  // held weapon shows again (or the animation's end, held then).
  const hiddenHeld = (sequence, frame) => weaponGeosets.every(g => show(alphaOf(g), sequence, frame) <= 0.001);
  const spansOf = (copy, sequence) => {
    const [a, b] = sequence.Interval, frames = new Set([a, b]);
    for (let f = a; f < b; f += 33) frames.add(f);
    for (const track of [copy.alpha, ...weaponGeosets.map(alphaOf)]) for (const k of track.Keys) if (k.Frame >= a && k.Frame <= b) { frames.add(k.Frame); if (k.Frame > a) frames.add(k.Frame - 1); }
    const sorted = [...frames].sort((x, y) => x - y), spans = [];
    let from = null;
    for (const f of sorted) {
      const on = hiddenHeld(sequence, f) && show(copy.alpha, sequence, f) > 0.001;
      if (on && from == null) from = f;
      if (!on && from != null) { spans.push([from, f]); from = null; }
    }
    if (from != null) spans.push([from, b]);
    return spans;
  };
  const worlds = new Map(), worldAt = (si, frame) => { const key = `${si}:${frame}`; if (!worlds.has(key)) worlds.set(key, sampleNodeMatrices(D, frame, si)); return worlds.get(key); };
  for (const copy of copies) {
    const found = D.Sequences.map((sequence, si) => ({ si, sequence, spans: sequence.Interval ? spansOf(copy, sequence) : [] })).filter(item => item.spans.length);
    if (!found.length) continue;
    // The two frames' relation at a swap moment (copy -> held weapon bone) and how well the two pieces match there: the held
    // weapon as posed there carried into the copy's bind frame against the copy's own box (both ends, in weapon lengths).
    // Moments where either is scaled (shrunk away, grown) are no swap.
    const relationAt = (si, at) => { const W = worldAt(si, at), copyFrame = W.get(copy.carrier), held0 = W.get(weapon), inverse = copyFrame && safeInverse(copyFrame); return inverse && held0 ? inverse.clone().multiply(held0) : null; };
    const rigid = m => m && new Vector3().setFromMatrixScale(m).toArray().every(x => x > 0.5 && x < 2);
    const candidates = [];
    for (const { si, spans } of found) spans.forEach(([from, to], k) => {
      for (const at of [from, to]) {
        const W = worldAt(si, at), r = relationAt(si, at);
        if (!r || !rigid(W.get(copy.carrier)) || !rigid(W.get(weapon))) continue;
        const inverse = safeInverse(W.get(copy.carrier));
        const posed = heldVertices.flatMap(([g, list]) => { const p = skinGeoset(D.Geosets[g], W); return list.map(v => new Vector3(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]).applyMatrix4(inverse)); });
        const carried = box(posed), m = Math.max(carried.lo.distanceTo(copy.shape.lo), carried.hi.distanceTo(copy.shape.hi)) / Math.max(held.side, 1e-6);
        candidates.push({ si, k, r, m });
      }
    });
    const best = list => list.reduce((x, y) => !x || y.m < x.m ? y : x, null);
    const top = best(candidates), relation = top?.r ?? null, miss = top?.m ?? Infinity;
    // Another weapon held in the same hand (Arthas holds a hammer in his Stand Fourth and Fifth, the sword hidden, and lets it
    // fall): not the same shape, so in each animation the weapon takes the other's grip where it first shows and goes with it.
    const inHand = !onHand && hand != null && tree.ancestors(copy.carrier).includes(hand);
    if (!relation || miss > WEAPON_MATCH && !inHand) continue;
    // Each stretch the copy shows takes the relation of its own swap moments when they match (so a change in one animation
    // leaves the others as they are), else the best of all; a weapon on the hand keeps one relation (it is held by it).
    const spanRelation = (si, k, from) => {
      if (onHand) return relation;
      const own = best(candidates.filter(c => c.si === si && c.k === k && c.m <= WEAPON_MATCH));
      return own?.r ?? (miss <= WEAPON_MATCH ? relation : relationAt(si, from) ?? relation);
    };
    // The node that moves: the weapon bone; on a hand, the copy's bone, hung from the hand.
    const mover = onHand ? copy.carrier : weapon, moverNode = byId.get(mover);
    const parent = onHand ? weapon : tree.parentOf(weapon), pivot = v3(nodePivot(D, moverNode, mover));
    const toLocal = (P, target) => {
      const m = (P ? safeInverse(P) ?? new Matrix4() : new Matrix4()).multiply(target);
      const pos = new Vector3(), r = new Quaternion(), sc = new Vector3();
      m.decompose(pos, r, sc);
      return { t: pos.sub(pivot).add(pivot.clone().multiply(sc).applyQuaternion(r)), r, s: sc };
    };
    const local = (si, frame, r = relation) => { const W = worldAt(si, frame); return toLocal(W.get(parent), onHand ? W.get(copy.carrier) : W.get(copy.carrier).clone().multiply(r)); };
    // On a hand, where the weapon is held the copy's bone sits where the held weapon is (the relation turned back).
    const heldLocal = onHand ? toLocal(null, safeInverse(relation) ?? new Matrix4()) : null;
    // The held weapon's own placement (its keys as they are), for the keys at the switches.
    const own = (si, frame) => {
      if (heldLocal) return { t: heldLocal.t.clone(), r: heldLocal.r.clone(), s: heldLocal.s.clone() };
      const sequence = D.Sequences[si], opts = (fallback) => ({ interval: sequence.Interval, globalSequences: D.GlobalSequences, fallback });
      const t = weaponNode.Translation?.Keys?.length ? sampleTrack(weaponNode.Translation, frame, opts([0, 0, 0])) : [0, 0, 0];
      const r = weaponNode.Rotation?.Keys?.length ? sampleTrack(weaponNode.Rotation, frame, opts([0, 0, 0, 1])) : [0, 0, 0, 1];
      const s = weaponNode.Scaling?.Keys?.length ? sampleTrack(weaponNode.Scaling, frame, opts([1, 1, 1])) : [1, 1, 1];
      return { t: new Vector3().fromArray(Array.from(t)), r: new Quaternion().fromArray(Array.from(r)).normalize(), s: new Vector3().fromArray(Array.from(s)) };
    };
    const tolT = 0.01 * rigA.hipHeight, tolR = Math.PI / 180;
    const writes = [];
    // On a hand the copy's bone is held in every animation: its keys are all new (held at each animation's ends).
    if (onHand) D.Sequences.forEach((sequence, si) => { if (sequence.Interval) for (const frame of new Set(sequence.Interval)) writes.push({ a: frame, b: frame, list: [{ frame, ...own(si, frame) }] }); });
    for (const { si, sequence, spans } of found) {
      const [a, b] = sequence.Interval;
      for (const [k, [from, to]] of spans.entries()) {
        const end = hiddenHeld(sequence, to) && to === b ? b : to - 1; // the last frame the copy carries the weapon
        // Breakpoints: the ends and every key of the copy's carrier and the joints above it and the weapon bone; halves
        // wherever a straight line between two breakpoints misses by more than 0.01 hip heights or a degree (down to 8 ms: a
        // thrown weapon spins fast).
        const ends = new Set([from, end]);
        for (const id of new Set([...tree.ancestors(copy.carrier, true), ...tree.ancestors(parent, true)])) for (const p of ['Translation', 'Rotation', 'Scaling']) for (const k of byId.get(id)?.[p]?.Keys || []) if (k.Frame > from && k.Frame < end) ends.add(k.Frame);
        const r = spanRelation(si, k, from);
        const cache = new Map(), at = f => { if (!cache.has(f)) cache.set(f, local(si, f, r)); return cache.get(f); };
        const sorted = [...ends].sort((x, y) => x - y), frames = [sorted[0]];
        const misses = (f0, f1, f) => { const u = (f - f0) / (f1 - f0), p = at(f0), q = at(f1), x = at(f); return x.t.distanceTo(p.t.clone().lerp(q.t, u)) > tolT || x.r.angleTo(p.r.clone().slerp(q.r, u)) > tolR || x.s.distanceTo(p.s.clone().lerp(q.s, u)) > 0.01; };
        const refine = (f0, f1) => { if (f1 - f0 <= 8 || ![0.25, 0.5, 0.75].some(share => misses(f0, f1, Math.round(f0 + (f1 - f0) * share)))) return; const mid = Math.round((f0 + f1) / 2); refine(f0, mid); frames.push(mid); refine(mid, f1); };
        for (let i = 1; i < sorted.length; i++) { refine(sorted[i - 1], sorted[i]); frames.push(sorted[i]); }
        const list = frames.map(frame => ({ frame, ...at(frame) }));
        // Its own keys go on at the switches: a key just before the copy takes over and where the held weapon shows again.
        const before = from > a ? { frame: from - 1, ...own(si, from - 1) } : null, after = end < b ? { frame: end + 1, ...own(si, end + 1) } : null;
        writes.push({ a: before ? before.frame : from, b: after ? after.frame : end, list: [...(before ? [before] : []), ...list, ...(after ? [after] : [])] });
      }
    }
    if (!writes.length) continue;
    // Write the keys (sampled above from the donor as it was).
    const scaled = !onHand && weaponNode.Scaling?.Keys?.length || writes.some(w => w.list.some(k => Math.abs(k.s.x - 1) + Math.abs(k.s.y - 1) + Math.abs(k.s.z - 1) > 1e-3));
    if (onHand) for (const property of ['Translation', 'Rotation', 'Scaling']) delete moverNode[property];
    for (const [property, get, size] of [['Translation', k => k.t.toArray(), 3], ['Rotation', k => k.r.toArray(), 4], ...(scaled ? [['Scaling', k => k.s.toArray(), 3]] : [])]) {
      if (!moverNode[property]?.Keys) moverNode[property] = { LineType: 1, GlobalSeqId: null, Keys: [] };
      const track = moverNode[property], type = track.LineType, template = track.Keys[0]?.Vector ?? new Float32Array(size);
      let keys = track.Keys;
      // A track with no key held its rest value everywhere: give the rest of every animation that value too.
      if (!keys.length && !onHand) keys = D.Sequences.filter(s => s.Interval).flatMap(s => [s.Interval[0], s.Interval[1]]).map(frame => ({ Frame: frame, Vector: like(template, property === 'Rotation' ? [0, 0, 0, 1] : property === 'Scaling' ? [1, 1, 1] : [0, 0, 0]) }));
      for (const w of writes) {
        const list = w.list.map(k => ({ ...k, r: k.r.clone() }));
        for (let i = 1; i < list.length; i++) if (list[i].r.dot(list[i - 1].r) < 0) list[i].r.set(-list[i].r.x, -list[i].r.y, -list[i].r.z, -list[i].r.w);
        const values = list.map(get);
        const fresh = list.map((k, i) => {
          const v = values[i], key = { Frame: k.frame, Vector: like(template, v) };
          if (type >= 2) {
            if (property === 'Rotation') { key.InTan = like(template, v); key.OutTan = like(template, v); }
            else {
              const prev = values[i - 1] ?? v, next = values[i + 1] ?? v;
              key.InTan = like(template, type === 3 ? v.map((x, j) => x - (x - prev[j]) / 3) : v.map((x, j) => x - prev[j]));
              key.OutTan = like(template, type === 3 ? v.map((x, j) => x + (next[j] - x) / 3) : v.map((x, j) => next[j] - x));
            }
          }
          return key;
        });
        keys = [...keys.filter(k => k.Frame < w.a || k.Frame > w.b), ...fresh];
      }
      track.Keys = keys.sort((x, y) => x.Frame - y.Frame);
    }
    if (onHand) {
      // The copy's bone hangs from the hand and carries the weapon attachment, which stays where it was.
      moverNode.Parent = weapon;
      const at = v3(nodePivot(D, point, point.ObjectId)).applyMatrix4(relation);
      point.Parent = mover;
      point.PivotPoint = like(point.PivotPoint ?? [0, 0, 0], at.toArray());
    } else if (read !== weapon) point.Parent = weapon; // the transplant reads the weapon from the held weapon's own bone
    for (const { sequence, spans } of found) done.push({ sequence: sequence.Name, copy: byId.get(copy.carrier)?.Name, moves: moverNode.Name, spans: spans.map(([from, to]) => [from - sequence.Interval[0], to - sequence.Interval[0]]), miss: Math.round(miss * 100) / 100 });
    break; // one copy carries the weapon
  }
  if (done.length) clearTransferCache(D);
  return done;
}

/** The open model's mesh on the donor's skeleton with the donor's animations.
 * -> { model, report } where model is a new model object (the caller swaps it in as one undo
 * step) and report = { fit: 'good' | 'poor', reasons: [...], follows: share of the body skin that follows the donor,
 * still: [own part keys none of whose joints got a donor joint], notes: [...], converted: [part keys],
 * extras: [{ id, name, vertices, kept, follows: the donor joint whose chain it rides, else null }],
 * riders: [{ id, name, joint, vertices, drift, follows }] (own skin outside the body and the part joint it rides), mirrorOffer: boolean, counts: {...},
 * actor: how the donor was read ('both', or 'walker': a rider-on-mount donor read as its mount alone),
 * ownNodes: { [own ObjectId]: ObjectId in the result }, donorNodes: { [donor ObjectId]: ObjectId in the result } }.
 * `keep`: ObjectIds of own extras (their top bone, as `report.extras` lists them) whose bone stays.
 * `events`: the donor's sounds and footprints (else the model's own, fitted to the new animations).
 * `emitters`: the donor's particle effects, ribbons and lights. `mirror`: true takes the donor
 * reflected, left and right exchanged (`report.mirrorOffer` says when its weapon is in the other hand).
 * `extents` (default true): per-animation extents from the sampled motion. `legs`: 'straight' (default) keeps a
 * straight shin along the donor's knee-to-foot chord; 'folded' bends it where the donor's bends. `feet`: 'down' (default)
 * moves the body (and the donor joints that hang from nothing) up or down so the lower foot is as high above the
 * ground as the donor's, times the travel ratio (owner's pick, TEST TRANSPLANT 09); 'free' leaves the height as the keys give it.
 * `floor`: 'bend' (default, owner's pick 20 Nov 2026) turns an arm up at its first joint, only in the moments its mesh (hand,
 * weapon, shield) would go under the floor deeper than the donor's own arm goes there, by the smallest angle that keeps it
 * above (`bendArmsAboveFloor`; `report.bend` says where); 'free' leaves every arm exactly the donor's.
 * In the donor's Death and Decay the model shows what its Stand shows (the living body dies; see holdShowing). */
function transplantRun(model, donor, { keep = [], events = true, emitters = false, mirror = null, extents = true, legs = 'straight', feet = 'down', floor = 'bend', gait = 'back-and-arms', autoFix = null, legTiming = LEG_TIMING.default, engine = 1, regions = null, actor = null } = {}) {
  // `hard`: a body not read, no animations, no pairing, too many bone groups. `notes`: said only alongside a poor fit.
  // The report's `reasons` (what the window shows under Poor fit) is built from them at the end.
  const hard = [], notes = [], keepSet = new Set(keep.map(Number));
  // Auto fix (src/transplant-autofix.js): off, `fix` is null and nothing below reads it.
  const fix = autoFixOptions(autoFix), fixed = {};
  const trackMode = fix?.trackWindow ? 'trackWindow' : fix?.authoredMotion ? 'authoredMotion' : null;
  let markersCorrected = false;
  // ------------------------------------------------------------ read both bodies
  // A model with no bone or helper (an effect: Plague Cloud) has no skeleton: say so plainly before anything is read
  // (its joints would be undefined ids further on: "Geoset 0 references missing node NaN").
  const jointless = m => !JOINT_KEYS.some(k => (m?.[k] || []).length);
  if (jointless(donor)) throw new Error('The donor has no skeleton to transplant onto (it has no bones or helpers).');
  if (jointless(model)) throw new Error('This model has no skeleton to transplant (it has no bones or helpers).');
  const ownStand = standSequenceIndex(model);
  const donorStand0 = standSequenceIndex(donor);
  let rigA0 = transferRig(donor, { sequence: donorStand0 >= 0 ? donorStand0 : undefined });
  let recipient = model;
  model = recipientForDonorWings(recipient, rigA0);
  let rigB = transferRig(model, { sequence: ownStand });
  // `markers`: where a model's Hand or Weapon marker is off the item its arm holds, the weapon fit below reads the
  // measured grip and tip instead, from private copies of the two models (the caller's models are never changed).
  if (fix?.markers && rigB.ok && rigA0.ok) {
    const corrected = fixMarkers(model, donor, rigB, rigA0);
    if (corrected) {
      if (corrected.model !== model) recipient = corrected.model;
      if (corrected.donor !== donor) { donor = corrected.donor; rigA0 = transferRig(donor, { sequence: donorStand0 >= 0 ? donorStand0 : undefined }); }
      model = recipientForDonorWings(recipient, rigA0);
      rigB = transferRig(model, { sequence: ownStand });
      markersCorrected = true;
    }
  }
  // A donor that is two creatures (a rider on a mount) taken by a model that is one creature with no arms, standing on as
  // many legs as the mount: the donor is read as its mount alone (the walker reading), so a wolf on the Knight takes the
  // horse's body. Read together, the horse's legs carried the rider's trunk: the wolf's back rose as the rider sits.
  const legPairs = rig => { const legs = Object.keys(rig.parts || {}).filter(key => /^leg/.test(key)); return Math.max(legs.filter(key => /^legL/.test(key)).length, legs.filter(key => /^legR/.test(key)).length); };
  let donorActor = 'both';
  // `actor`: the reading the donor view shows (Both / Rider / Mount); none: the automatic choice below.
  if ((actor === 'walker' || actor === 'seated') && rigA0.ok && rigA0.actors?.includes(actor)) {
    const chosen = transferRig(donor, { sequence: donorStand0 >= 0 ? donorStand0 : undefined, actor });
    if (chosen.ok && chosen.actor === actor) { rigA0 = chosen; donorActor = actor; }
  } else if (actor !== 'both' && rigB.ok && rigA0.ok && rigA0.actors?.length > 1 && !(rigB.actors?.length > 1) && !Object.values(rigB.parts || {}).some(part => part.limbKind === 'arm')) {
    const walker = transferRig(donor, { sequence: donorStand0 >= 0 ? donorStand0 : undefined, actor: 'walker' });
    if (walker !== rigA0 && walker.ok && legPairs(walker) > 0 && legPairs(walker) === legPairs(rigB)) { rigA0 = walker; donorActor = 'walker'; notes.push("The donor is a rider on a mount: this model takes the mount's body; the rider's motion is left out."); }
  }
  const namedOffer = !!(rigB.ok && rigA0.ok && rigA0.weaponSide && rigB.weaponSide && rigA0.weaponSide !== rigB.weaponSide);
  // `hand`: the weapon hands read from what is held; where either is not read, the named offer stands.
  const heldOffer = fix?.hand && rigB.ok && rigA0.ok ? autoFixMirror(model, rigB, donor, rigA0) : null;
  if (fix?.hand) fixed.mirror = { held: heldOffer, named: namedOffer };
  const ownHeld = fix?.heldGeometry && rigB.ok ? readHeldItem(model, rigB) : null;
  const donorHeld = fix?.heldGeometry && rigA0.ok ? readHeldItem(donor, rigA0) : null;
  const geometryOffer = ownHeld && donorHeld ? ownHeld.side !== donorHeld.side : null;
  const nativeMatch = mirror == null && rigA0.ok && rigB.ok ? animationMirror(model,donor,rigB,rigA0) : null;
  const mirrorOffer = nativeMatch?.close ? nativeMatch.mirror : geometryOffer ?? heldOffer ?? namedOffer;
  if (mirror == null && nativeMatch?.close) mirror = mirrorOffer;
  if (fix?.heldGeometry && mirror == null) mirror = mirrorOffer;
  const reflected = mirror === true ? mirrorModel(donor) : donor;
  if (mirror === true) clearTransferCache(reflected);
  let rigA = mirror === true ? transferRig(reflected, { sequence: donorStand0 >= 0 ? donorStand0 : undefined, actor: donorActor }) : rigA0;
  if (donorActor !== 'both' || mirror === true) {
    model = recipientForDonorWings(recipient, rigA);
    rigB = transferRig(model, { sequence: ownStand });
  }
  if (fix?.arms && rigB.parts?.armL && rigB.parts.armR && !rigB.parts.armL2 && !rigB.parts.armR2 && rigA.parts?.armL2 && rigA.parts.armR2) {
    const preferred = transferRig(reflected, { sequence: donorStand0 >= 0 ? donorStand0 : undefined, actor: donorActor, mainArms: true });
    if (preferred.parts.armL.marker !== rigA.parts.armL.marker || preferred.parts.armR.marker !== rigA.parts.armR.marker) {
      rigA = preferred;
      fixed.arms = true;
    }
  }
  const reflectedHeld = mirror === true && donorHeld ? readHeldItem(reflected, rigA) : donorHeld;
  // The donor's node data in this model's format (materials and versioned fields).
  const D = reflected.Version === model.Version ? structuredClone(reflected) : adaptPasteFormat(reflected, model.Version);
  // Where the donor swaps its living body for a death body, the living joints and body take the death body's part.
  const droppedWeapon = mountedWeaponCopy(D,rigA,model,rigB,donorStand0);
  const deathSwap = donorDeathSwap(D, rigA, droppedWeapon);
  // Where the donor throws or drops its weapon as a loose copy, its weapon bone goes with the copy (the model's weapon rides it).
  // Only for a model that holds a weapon (its rig reads one): the Murloc's Weapon Ref hangs from its hand mesh, which rides the
  // weapon bone as its weapon, and went into the ground with the Clanrat's planted sword.
  const separateWeapon = (model.Attachments || []).some(n => /weapon/i.test(n.Name) && /spear|javelin|rifle|weapon|sword/i.test(model.Nodes?.[n.Parent]?.Name || '') && model.Nodes[n.Parent].Parent == null);
  const weaponSwap = separateWeapon || Object.values(rigB.parts || {}).some(part => part.weapon) ? donorWeaponSwap(D, rigA) : [];
  const swapSpans = [...deathSwap.map(item => D.Sequences.find(sequence => sequence.Name === item.sequence)?.Interval), ...(D.Sequences || []).filter(sequence => /birth|death|decay|dissipate/i.test(sequence.Name || '')).map(sequence => sequence.Interval)].filter(Boolean);
  if (!rigB.ok) hard.push(`The open model's body was not recognised: ${rigB.problems.join(' ')}`);
  if (!rigA.ok) hard.push(`The donor's body was not recognised: ${rigA.problems.join(' ')}`);
  if (!(D.Sequences || []).some(s => s.Interval)) hard.push('The donor has no animations.');

  const ownNodes = allNodes(model), ownById = new Map(ownNodes.map(n => [n.ObjectId, n])), treeB = nodeIndex(model, ownNodes);
  const pB = id => v3(nodePivot(model, ownById.get(id), id));
  const size = rigB.ok && rigA.ok ? rigSizeRatio(rigB, rigA) : 1;
  const hipB = rigB.ok ? bindHipCentre(model, rigB) : new Vector3(), hipA = rigA.ok ? bindHipCentre(D, rigA) : new Vector3();
  const groundB = new Vector3(hipB.x, hipB.y, 0), groundA = new Vector3(hipA.x, hipA.y, 0);

  // ------------------------------------------------------------ pairing (the engine's own)
  let entries = [];
  const whole = rigB.ok && rigA.ok ? transferWholeBody(rigB, rigA) : { parts: [], reason: null };
  const frontBody = frontBodySupport(D, rigA);
  const lowerBodyOnly = frontBody && legPairs(rigB) === 2 && !rigB.parts.armL && !rigB.parts.armR && !(rigB.actors?.length > 1);
  if (lowerBodyOnly) whole.parts = whole.parts.filter(key => key !== 'head' && key !== 'chest');
  // Front legs (Mirror legs with its Leg timing, Use arms): transplant-gait.js.
  const gaitSources = whole.reason ? transplantGait(model,D,rigB,rigA,gait,frontBody,{ useArms: !!fix?.useArms, mirrorLegs: !!fix?.mirrorLegs, legTiming: legTimingValue(legTiming) }) : new Map();
  if (gaitSources.size) {
    whole.parts.push(...gaitSources.keys());
    if (rigB.parts.hips && rigA.parts.hips) whole.parts.push('hips');
  }
  if (rigB.ok && rigA.ok && ownStand >= 0 && donorStand0 >= 0 && whole.parts.length) {
    const recipe = { base: { sequence: ownStand }, length: null, sources: { d: { mirror: false, actor: donorActor } }, parts: Object.fromEntries(whole.parts.map(key => [key, { ...defaultTransferPart(rigB, key, true), from: gaitSources.get(key)?.from ?? null, source: 'd', sequence: donorStand0, match: 1, plant: false, grip: false }])) };
    try { buildTransfer(model, new Map([['d', reflected]]), recipe, { times: [0], kneeToKnee: true, mainArms: fixed.arms, probe: ({ entries: found }) => { entries = found; } }); }
    catch (error) { hard.push(`The bodies could not be paired: ${error.message}`); }
  }
  // Count a second arm as an arm only when it hangs from the shoulder's
  // trunk. Lower-body fringe can have the same number of links as a forearm.
  const duplicateSources = new Map(gaitSources);
  const chestCarries = (m,rig,id) => {
    const chest = new Set(rig.parts.chest?.joints || []);
    for (let n=m.Nodes[id]; n; n=m.Nodes[n.Parent]) if (chest.has(n.ObjectId)) return true;
    return false;
  };
  const lowerFringe=new Set();
  const unweightedArms=new Set();
  for (const entry of entries) {
    if (!/^arm[LR][2-9]/.test(entry.key) || gaitSources.has(entry.key)) continue;
    const key = 'arm'+entry.own.side, primary = rigA.parts[key];
    if (!primary || !chestCarries(model,rigB,entry.own.joints[0]) ||
        chestCarries(D,rigA,entry.theirs.joints[0]) || !chestCarries(D,rigA,primary.joints[0])) continue;
    entry.theirs=primary;
    entry.map=entry.own.joints.map((_,i)=>Math.round(i*(primary.joints.length-1)/(entry.own.joints.length-1)));
    const unused=entries.find(e=>e.key===key);
    const family=unused && new Set(ownNodes.filter(n=>treeB.isAncestor(n.ObjectId,unused.own.joints[0])).map(n=>n.ObjectId));
    const weighted=family && model.Geosets.some((g,gi)=>sampleGeosetAnimation(model,gi,rigB.reference.frame,rigB.reference.sequence).alpha>.1 &&
      Array.from({length:g.Vertices.length/3},(_,v)=>v).some(v=>vertexBones(g,v).some(id=>family.has(id))));
    if(unused && !weighted) unweightedArms.add(unused);
    else duplicateSources.set(entry.key,{from:key,copy:true});
    for(const part of Object.values(rigA.parts)) if(part.limbKind==='arm' && !chestCarries(D,rigA,part.joints[0])) lowerFringe.add(part.key);
  }
  entries=entries.filter(e=>!unweightedArms.has(e));
  rigA = duplicateGaitChains(D,rigA,entries,duplicateSources);
  const donorNodes = allNodes(D), donorById = new Map(donorNodes.map(n => [n.ObjectId, n])), treeA = nodeIndex(D, donorNodes);
  const pA = id => v3(nodePivot(D, donorById.get(id), id));
  const contactTips = new Map();
  const solePoint = (m,rig,tree,id) => {
    const worlds=sampleNodeMatrices(m,rig.reference.frame,rig.reference.sequence), points=[];
    for (const [gi,g] of m.Geosets.entries()) {
      if (sampleGeosetAnimation(m,gi,rig.reference.frame,rig.reference.sequence).alpha<.5) continue;
      const vertices=skinGeoset(g,worlds);
      for(let i=0;i<g.Vertices.length/3;i++) {
        const ids=vertexBones(g,i);
        if(ids.length && ids.every(j=>tree.isAncestor(j,id))) points.push(v3(vertices.subarray(i*3,i*3+3)));
      }
    }
    if(!points.length) return null;
    points.sort((a,b)=>a.z-b.z);
    const toes=points.slice(0,Math.max(1,Math.ceil(points.length*.05)));
    return toes.reduce((sum,p)=>sum.add(p),new Vector3()).divideScalar(toes.length).applyMatrix4(worlds.get(id).clone().invert());
  };
  for (const entry of entries) {
    const { own, theirs } = entry;
    if (!(rigB.actors?.length>1) && own.limbKind === 'leg' && theirs.limbKind === 'leg' && entry.map[0] !== 0 && own.joints.length >= 3 && theirs.joints.length >= 3) {
      // Both POSE chains start at the leg socket. Anchoring only the last
      // three joints welds the recipient thigh to the pelvis or skips the donor hip.
      const last = theirs.joints.length-1;
      entry.map = own.joints.map((_,i)=>Math.round(last*i/(own.joints.length-1)));
      entry.map[1] = own.joints.length > theirs.joints.length ? 1 : entry.map[1];
    }
    if(!(rigB.actors?.length>1) && own.limbKind==='leg' && theirs.limbKind==='leg' && own.joints.length===3 && theirs.joints.length>=5) {
      const end=donorById.get(theirs.marker), parent=theirs.joints.at(-2);
      if (D.Bones.includes(end) && end.Parent===parent && !['Rotation','Scaling','Translation'].some(k=>end[k]?.Keys?.length)) {
        const foot=solePoint(model,rigB,treeB,own.marker), target=solePoint(D,rigA,treeA,theirs.marker);
        if(foot && target && foot.z < pB(own.marker).z-.22*rigB.hipHeight) {
          entry.map=[0,Math.round((theirs.joints.length-2)/2),theirs.joints.length-2];
          contactTips.set(theirs.marker,foot);
          // Its skin carrier has no authored local motion. A pivot in the
          // abdomen on that carrier gives a false inward foot direction.
          end.PivotPoint=new Float32Array(target.toArray());
          D.PivotPoints[end.ObjectId]=end.PivotPoint;
        }
      }
    }
    if (own.limbKind !== 'arm' || theirs.limbKind !== 'arm') continue;
    const wrist = theirs.joints.at(-2);
    if (!(rigB.actors?.length>1) && D.Attachments?.some(a=>/weapon/i.test(a.Name) && a.Parent === theirs.marker) &&
        D.Attachments?.some(a=>/hand/i.test(a.Name) && a.Parent === wrist)) {
      const joints=theirs.joints.slice(0,-1);
      const arm={...rigA.parts[theirs.key],key:theirs.key,limbKind:theirs.limbKind,kind:theirs.kind,side:theirs.side,joints,line:joints,marker:wrist,tip:null};
      entry.theirs=arm;
      entry.map=entry.map.map(i=>Math.min(i,joints.length-1));
      rigA=Object.assign(Object.create(rigA),{parts:{...rigA.parts,[arm.key]:arm}});
    }
  }
  const wristPositions=new Map(), wristPieces=new Map();
  for (const entry of entries) {
    const {own,theirs}=entry;
    if (own.limbKind!=='arm' || theirs.limbKind!=='arm' || !/forearm/i.test(ownById.get(own.marker)?.Name) ||
        !/hand/i.test(donorById.get(theirs.marker)?.Name) || theirs.joints.length<3) continue;
    const opposite=rigB.parts[sideSwap(own.key)];
    if (!opposite || opposite.joints.length===own.joints.length || !/forearm/i.test(ownById.get(opposite.marker)?.Name)) continue;
    const ref=model.Attachments.find(n=>n.Parent===own.marker && /hand/i.test(n.Name));
    if (!ref) continue;
    // Some articulated stone arms end at the elbow. The attachment locates
    // the fist beyond it; the last forearm pivot itself belongs to the elbow.
    const last=theirs.joints.length-1;
    entry.map=own.joints.map((id,i)=>i===own.joints.length-1 ? last-1 : 0);
    wristPositions.set(theirs.marker,pB(ref.ObjectId));
    const reach=pB(ref.ObjectId).distanceTo(pB(own.marker));
    for(const child of treeB.children.get(own.marker)||[]) if (model.Bones.includes(child) &&
        pB(child.ObjectId).distanceTo(pB(ref.ObjectId))<.6*reach) wristPieces.set(child.ObjectId,theirs.marker);
  }
  // A static hand mesh can have its pivot near the head. If its forearm also
  // carries an authored wrist attachment, use that endpoint for a recipient
  // with the same arm chain. The hand mesh stays on its forearm as authored.
  for (const entry of entries) {
    const { own, theirs } = entry;
    if (own.limbKind !== 'arm' || theirs.limbKind !== 'arm' || !own.tip ||
        theirs.joints.length !== own.joints.length + 1) continue;
    const hand = donorById.get(theirs.marker), elbow = theirs.joints.at(-2);
    const ownRef = own.line.at(-1);
    if (hand?.Parent !== elbow || ['Translation','Rotation','Scaling'].some(k => hand[k]?.Keys?.length) ||
        !model.Attachments?.some(n => n.ObjectId === ownRef && n.Parent === own.marker)) continue;
    const ref = D.Attachments?.find(n => n.Parent === elbow && /hand/i.test(n.Name));
    if (!ref || pA(ref.ObjectId).sub(pA(elbow)).dot(pA(theirs.marker).sub(pA(elbow))) >= 0) continue;
    const joints = theirs.joints.slice(0, -1);
    const arm = { ...theirs, joints, marker: elbow, line: [...joints, ref.ObjectId], tip: pA(ref.ObjectId) };
    entry.theirs = arm;
    entry.map = joints.map((_, index) => index);
    entry.wristRefs = [ownRef, ref.ObjectId];
    const carriers = new Set((treeB.children.get(own.marker) || [])
      .filter(n => !['Translation','Rotation','Scaling'].some(k => n[k]?.Keys?.length)).map(n => n.ObjectId));
    entry.plateNormals = [wristPlateNormal(model, carriers), wristPlateNormal(D, new Set([hand.ObjectId]))];
    rigA = Object.assign(Object.create(rigA), { parts: { ...rigA.parts, [arm.key]: arm } });
  }
  // Harpies have hands and a separate wing branch below each elbow. When a bird
  // takes that wing, follow the joints carrying its feathers past the elbow.
  for (const wing of Object.values(rigB.parts || {}).filter(p => p.limbKind === 'wing')) {
    const arm = rigA.parts['arm' + wing.side];
    if (!arm || rigA.parts[wing.key] || rigB.parts['arm' + wing.side]) continue;
    const root = arm.joints[0];
    const featherParents = new Set((D.Bones || []).filter(n => /wing/i.test(n.Name) &&
      treeA.isAncestor(n.ObjectId, root)).map(n => n.Parent));
    const tip = [...featherParents].sort((a,b) => treeA.depth(b) - treeA.depth(a))[0];
    if (tip == null || arm.joints.includes(tip)) continue;
    const path = treeA.ancestors(tip, true).reverse();
    const joints = path.slice(path.indexOf(root));
    if (joints.filter(id => featherParents.has(id) && !arm.joints.includes(id)).length < 2) continue;
    const theirs = { ...arm, key:wing.key, limbKind:'wing', joints, line:joints, marker:tip, tip:null, weapon:null };
    entries.push({key:wing.key, own:wing, theirs, clipIndex:0,
      map:jointMap(wing.joints.map(pB), joints.map(pA), wing.joints.length, joints.length)});
    rigA = Object.assign(Object.create(rigA), {parts:{...rigA.parts,[wing.key]:theirs}});
  }
  // Limbs the donor has no counterpart for (Poor fit reads `still` below).
  const ridesStill = [];
  for (const [key, part] of Object.entries(rigB.parts || {})) if (part.kind === 'limb' && !entries.some(entry => entry.key === key)) ridesStill.push(key);

  const jointTarget = new Map();   // own part joint -> donor joint id
  const pairedOwn = new Map();     // donor joint id -> own joint whose pivot it takes
  const keptOwn = new Set();       // own joints of converted limbs
  const dropped = new Set();       // donor joints of converted limbs
  const coverOf = new Map();       // dropped donor joint -> own joint that covers it
  const converted = [], transplanted = [], partOfDonor = new Map();
  for (const part of Object.values(rigA.parts || {})) for (const id of part.joints) partOfDonor.set(id, part.key);
  // The part a donor joint belongs to, or that of the part joint it twins (a second chain whose pivots sit on the part's, as
  // the LowPolyWorks Ogre's off-hand arm: root, chest and arm again, within TWIN_NEAR hip heights).
  const partJoints = [...partOfDonor.keys()].map(id => [id, pA(id)]);
  const partOrTwin = id => { if (partOfDonor.has(id)) return partOfDonor.get(id); const p = pA(id); const hit = partJoints.find(([, q]) => q.distanceTo(p) < TWIN_NEAR * rigA.hipHeight); return hit ? partOfDonor.get(hit[0]) : null; };
  const heldBy = id => { for (const at of treeA.ancestors(id)) { const key = partOrTwin(at); if (key != null) return rigA.parts[key]?.limbKind === 'arm' ? key : null; } return null; };
  const ownPartOf = new Map();
  for (const part of Object.values(rigB.parts || {})) for (const id of part.joints) ownPartOf.set(id, part.key);
  const trunkEntries = entries.filter(entry => entry.own.kind === 'trunk' && entry.clipIndex === 0);
  const limbEntries = entries.filter(entry => entry.own.kind === 'limb' && entry.clipIndex === 0);
  // v2 (owner, 19 Nov 2026; skin contract 4.1): no limb is converted. Every paired limb takes the donor's own
  // joints; a donor joint no own joint takes (a hock, a forearm) sits on this model's line between its
  // neighbours and gets the skin past its plane (runs, below).
  for (const entry of limbEntries) {
    transplanted.push(entry);
    entry.own.joints.forEach((id, i) => {
      if (entry.map[i] < 0) return;
      const target = entry.theirs.joints[entry.map[i]];
      jointTarget.set(id, target);
      if (!pairedOwn.has(target)) pairedOwn.set(target, id);
    });
  }
  // Trunk: by what hangs from each joint.
  const carrier = (rig, kind) => Object.values(rig.parts || {}).find(part => part.limbKind === kind)?.anchor;
  for (const entry of trunkEntries) {
    const own = entry.own.joints, theirs = entry.theirs.joints;
    let kB = own.length - 1, kA = theirs.length - 1;
    const hangs = entry.key === 'hips' ? 'leg' : entry.key === 'chest' ? 'arm' : null;
    if (hangs) { const b = own.indexOf(carrier(rigB, hangs)), a = theirs.indexOf(carrier(rigA, hangs)); if (b >= 0 && a >= 0) { kB = b; kA = a; } }
    trunkMap(own, theirs, kB, kA).forEach((j, i) => { const target = theirs[j]; jointTarget.set(own[i], target); if (!pairedOwn.has(target) || i === kB) pairedOwn.set(target, own[i]); });
  }
  // In the combined POSE reading, "hips" belongs to the mount. The rider's
  // pelvis is exposed by the seated reading. Skin on that joint must travel
  // with the rider even when the horse and rider separate during Death.
  const bothMounted = rigA.actors?.length > 1 && rigB.actors?.length > 1;
  const mountedLegs = bothMounted && legPairs(rigA) === 2 && legPairs(rigB) === 2;
  // A winged four-legged mount can take the two-legged mount's own rider seat.
  const fitSeat = fix?.riderSeat && bothMounted && legPairs(rigA) === 2 && legPairs(rigB) === 1 &&
    rigA.parts.wingL && rigA.parts.wingR && !rigB.parts.wingL && !rigB.parts.wingR;
  const seatedOwn = mountedLegs || fitSeat ? transferRig(model, { actor: 'seated', sequence: ownStand }) : null;
  const seatedDonor = mountedLegs || fitSeat ? transferRig(reflected, { actor: 'seated', sequence: donorStand0 }) : null;
  const seatRoot = seatedOwn?.parts?.hips?.joints[0], seatParent = treeB.parentOf(seatRoot);
  const riderChest = seatedDonor?.parts?.hips?.joints[0];
  const riderSeat = fitSeat && seatParent != null && treeB.isAncestor(seatParent, rigB.body) &&
    seatedOwn.parts.hips.marker !== seatRoot && riderChest === rigA.parts.chest?.joints[0] && treeA.parentOf(riderChest) === rigA.body;
  const seatJoints = new Set(riderSeat ? Object.values(seatedOwn.parts)
    .filter(part => part.key === 'hips' || part.limbKind === 'leg').flatMap(part => part.joints) : []);
  for (const id of seatJoints) keptOwn.add(id);
  const mountedPair = mountedLegs || riderSeat;
  if (mountedPair) {
    const mine = seatedOwn.parts?.hips, theirs = seatedDonor.parts?.hips;
    if (mine?.joints.length && theirs?.joints.length) {
      const map = trunkMap(mine.joints, theirs.joints, mine.joints.indexOf(mine.marker), theirs.joints.indexOf(theirs.marker));
      mine.joints.forEach((id, i) => {
        const joint = theirs.joints[map[i]];
        if (jointTarget.has(id) || rigA.parts.hips.joints.includes(joint)) return;
        ownPartOf.set(id, 'chest');
        partOfDonor.set(joint, 'chest');
        jointTarget.set(id, joint);
        if (!pairedOwn.has(joint)) pairedOwn.set(joint, id);
      });
    }
  }
  // Keep the recipient's animal head on the foreleg carrier below the humanoid torso.
  if (lowerBodyOnly) for (const key of ['head', 'chest'])
    for (const id of rigB.parts[key]?.joints || []) jointTarget.set(id, frontBody.carrier);
  // Poor fit: how much of the body moves as the donor's same part (docs/agent-tasks/xfer-transplant-fixes.md).
  // The front and rear limb sockets identify chest and pelvis even when both
  // appear in POSE's single hips chain. Preserve each authored torso weight.
  const fourSupports = ['L','R'].every(side => gaitSources.has('arm'+side) && gaitSources.has('leg'+side));
  const selectedFront = frontBody && whole.reason && frontBody.legs.every(p =>
    gaitSources.get('leg' + p.side)?.from === p.key);
  const socketMap = new Map();
  if (selectedFront) for (const id of rigB.parts.hips?.joints || []) socketMap.set(id, frontBody.carrier);
  if (mountedPair || fourSupports) {
    const socket = (tree, rig, keys) => {
      const roots = keys.map(key => rig.parts[key]?.joints[0]);
      if (roots.some(id => id == null)) return null;
      const right = new Set(tree.ancestors(roots[1]));
      return tree.ancestors(roots[0]).find(id => right.has(id));
    };
    const link = (own, donor) => {
      if (own == null || donor == null) return;
      socketMap.set(own, donor);
      jointTarget.set(own, donor);
      pairedOwn.set(donor, own);
    };
    const back = ['legL','legR'], front = ['legL2','legR2'];
    link(socket(treeB,rigB,back), socket(treeA,rigA,back));
    link(socket(treeB,rigB,fourSupports ? ['armL','armR'] : front), socket(treeA,rigA,front));
    link(rigB.parts.hips?.joints[0], rigA.parts.hips?.joints[0]);
    if (mountedPair) {
      if (riderSeat) {
        // The native seat is on the mount's chest. Route the mount skin to
        // the donor mount before attaching the independently moving rider.
        ownPartOf.set(seatParent, 'hips');
        link(seatParent, rigA.body);
      }
      const a = transferRig(reflected, {actor:'walker',sequence:donorStand0}).parts.head;
      const b = transferRig(model, {actor:'walker',sequence:ownStand}).parts.head;
      if (a && b && !rigB.parts.head?.joints.includes(b.marker) && !rigA.parts.head?.joints.includes(a.marker)) {
        const pairs = trunkMap(b.joints,a.joints,b.joints.indexOf(b.marker),a.joints.indexOf(a.marker));
        b.joints.forEach((id,i) => {
          const neckOnChest = id !== b.marker && a.joints.length === 1;
          const joint = neckOnChest ? treeA.parentOf(a.marker) : a.joints[pairs[i]];
          if (joint == null) return;
          ownPartOf.set(id,'mountHead');
          if (!neckOnChest) {
            partOfDonor.set(joint,'mountHead');
            link(id,joint);
          } else {
            jointTarget.set(id,joint);
            socketMap.set(id,joint);
          }
        });
      }
    }
  }
  // Seated legs take the other rider's joints even when the mounts have
  // different numbers of walking limbs. Keep their skin out of the gait map.
  const mountLegCount = rig => Object.values(rig.parts).filter(part => part.limbKind === 'leg').length;
  if (bothMounted && !riderSeat && mountLegCount(rigB) !== mountLegCount(rigA)) {
    const b = transferRig(model,{actor:'seated',sequence:ownStand});
    const a = transferRig(reflected,{actor:'seated',sequence:donorStand0});
    for (const key of ['legL','legR']) {
      const mine=b.parts[key], theirs=a.parts[key];
      if (!mine || !theirs || b.actor!=='seated' || a.actor!=='seated') continue;
      mine.joints.forEach((id,i)=>{
        const j=theirs.joints[Math.min(i,theirs.joints.length-1)];
        jointTarget.set(id,j);
        pairedOwn.set(j,id);
        socketMap.set(id,j);
        ownPartOf.set(id,'hips');
      });
    }
  }
  // POSE ends a tail at its handle. Serial tail joints beyond it still carry
  // skin and authored motion, even when different proportions move the tips apart.
  let ownTip = rigB.parts.tail?.joints.at(-1), donorTip = rigA.parts.tail?.joints.at(-1);
  while (ownTip != null && donorTip != null && jointTarget.get(ownTip) === donorTip) {
    const tailChildren = (tree,id) => (tree.children.get(id) || []).filter(n => /tail/i.test(n.Name));
    const mine = tailChildren(treeB,ownTip), theirs = tailChildren(treeA,donorTip);
    if (mine.length !== 1 || theirs.length !== 1 || mine[0].Name.toLowerCase() !== theirs[0].Name.toLowerCase()) break;
    ownTip = mine[0].ObjectId;
    donorTip = theirs[0].ObjectId;
    ownPartOf.set(ownTip,'tail');
    partOfDonor.set(donorTip,'tail');
    jointTarget.set(ownTip,donorTip);
    pairedOwn.set(donorTip,ownTip);
  }
  const still = Object.values(rigB.parts || {}).filter(part => !part.joints.some(id => jointTarget.has(id))).map(part => part.key);

  // ------------------------------------------------------------ own nodes: what stays, where skin goes
  const partJoint = id => ownPartOf.has(id);
  const bodyAncestors = new Set(rigB.ok && rigB.body != null ? treeB.ancestors(rigB.body) : []);
  const fallbackDonor = rigA.ok && rigA.body != null ? rigA.body : donorNodes.find(n => JOINT_KEYS.some(k => (D[k] || []).includes(n)))?.ObjectId;
  // Extras: skinned bones outside the parts that hang under a part joint, grouped by their top.
  const extraTop = new Map();
  for (const node of ownNodes) {
    if (!JOINT_KEYS.some(k => (model[k] || []).includes(node)) || partJoint(node.ObjectId)) continue;
    const line = treeB.ancestors(node.ObjectId, true), at = line.findIndex(partJoint);
    if (at > 0) extraTop.set(node.ObjectId, line[at - 1]);
  }
  const ownVertexCount = new Map(); // own bone -> vertices bound to it
  for (const geoset of model.Geosets || []) {
    const count = (geoset.Vertices?.length || 0) / 3, skin = geoset.SkinWeights;
    for (let v = 0; v < count; v++) {
      const bones = skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      for (const id of new Set(bones)) ownVertexCount.set(id, (ownVertexCount.get(id) || 0) + 1);
    }
  }
  // An extra is such a group that moves by itself: some bone in it has a track (not on a global
  // sequence) whose keys hold more than one value. A still skin carrier (the SD habit of skin on a
  // bone under each turning joint) is body skin: it rides its part joint and is not listed.
  const moves = id => ['Translation', 'Rotation', 'Scaling'].some(property => {
    const track = ownById.get(id)?.[property];
    if (!track?.Keys?.length || isGlobalTrack(track, model)) return false;
    const first = track.Keys[0].Vector;
    return track.Keys.some(key => Array.from(key.Vector).some((value, i) => Math.abs(value - first[i]) > 1e-6));
  });
  const groups = new Map();
  for (const [id, top] of extraTop) { if (!groups.has(top)) groups.set(top, []); groups.get(top).push(id); }
  // An authored weapon reference can sit on a rigid grip with no keys of its own.
  const donorGripPoint=D.Attachments?.find(a=>/weapon/i.test(a.Name) && a.Parent!=null);
  const gripBranches = new Map();
  for (const point of model.Attachments || []) {
    const id = point.Parent, top = extraTop.get(id);
    if (!/weapon/i.test(point.Name) || top == null || !ownVertexCount.has(id)) continue;
    const hand = treeB.ancestors(id).find(partJoint);
    if (Object.values(rigB.parts || {}).some(part => part.limbKind === 'arm' && part.marker === hand))
      gripBranches.set(top,{grip:id,hand});
  }
  const articulatedGrip = !!(ownHeld?.side ?? rigB.weaponSide ?? (fix?.gripRouting && gripBranches.size)) &&
    !mountedPair && donorGripPoint && D.Attachments.some(a => /hand/i.test(a.Name) && a.Parent === treeA.parentOf(donorGripPoint.Parent));
  const extras = new Map();
  for (const [top, bones] of groups) if (bones.some(moves) || articulatedGrip && gripBranches.has(top)) extras.set(top, { id: top, name: ownById.get(top).Name, vertices: 0, kept: keepSet.has(top), bones });
  for (const extra of extras.values()) {
    const bones = new Set(extra.bones);
    for (const geoset of model.Geosets || []) {
      const count = (geoset.Vertices?.length || 0) / 3, skin = geoset.SkinWeights;
      for (let v = 0; v < count; v++) {
        const list = skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
        if (list.some(id => bones.has(id))) extra.vertices++;
      }
    }
  }
  const keptExtra = id => extraTop.has(id) && extras.has(extraTop.get(id)) && keepSet.has(extraTop.get(id));
  // Own joints outside the body (a portrait background, a second skeleton) that carry skin stay still.
  const skinnedBelow = new Set();
  for (const [id, count] of ownVertexCount) if (count > 0) for (const a of treeB.ancestors(id, true)) skinnedBelow.add(a);
  const outsideKept = new Set(ownNodes.filter(n => JOINT_KEYS.some(k => (model[k] || []).includes(n)) && !partJoint(n.ObjectId) && !extraTop.has(n.ObjectId) && skinnedBelow.has(n.ObjectId) && !treeB.ancestors(n.ObjectId).some(partJoint)).map(n => n.ObjectId));
  for (const id of bodyAncestors) if (!(ownVertexCount.get(id) > 0)) outsideKept.delete(id);
  // Twin chains (docs/agent-tasks/xfer-both-ways.md, "Twin chains and how he dies"): own joints outside the body that sit
  // on body joints (a second left arm carrying the Ogre's off-hand weapon, the Ghoul's corpse skeleton). Their skin
  // goes where the twin's goes, so it moves as the twin does in every animation, instead of staying still.
  const twin = twinChains({ model, rigB, treeB, ownNodes, ownById, pB, partJoint, bodyAncestors });
  for (const id of [...outsideKept]) if (treeB.ancestors(id, true).some(a => twin.has(a))) outsideKept.delete(id);
  // Own skin outside the body (owner, 19 Nov 2026: "A TRANSPLANT IS 100% A TRANSPLANT"; overnight class K1): an outside
  // joint whose skin shows in an everyday animation (a staff, wheels, the Corrupted Ent's body) rides the part joint it
  // follows best through the model's own everyday animations (the body joint when none follows it better), held where the
  // model's reference pose holds it against that joint (as an extra is), instead of staying still in the world while the
  // donor's body moves away. One the donor has too (same name, same place) takes the donor's joint (below). Skin shown in
  // no everyday animation (a corpse, a portrait plane) stays as before. -> own outside joint -> own part joint.
  const livingForm = rigidLivingForm(model,ownStand,outsideKept);
  const rideOf = new Map(), ridersOut = [], outsideShown = new Set(), detachedWeapons = new Set();
  const wholeItems = new Map(), itemCarrier = new Map();
  // An outside joint stays only where skin that stays (not riding, not on a donor joint) hangs from it.
  const trimOutside = (away = id => rideOf.has(id)) => {
    const staying = new Set();
    for (const [id, count] of ownVertexCount) if (count > 0 && outsideKept.has(id) && !away(id)) for (const a of treeB.ancestors(id, true)) staying.add(a);
    for (const id of [...outsideKept]) if (!staying.has(id)) outsideKept.delete(id);
  };
  if (rigB.ok && outsideKept.size) {
    const hidden = corpseAndBackgroundGeosets(model), skinOf = new Map(), geosetsOf = new Map();
    (model.Geosets || []).forEach((geoset, index) => {
      if (hidden.has(index)) return;
      const count = (geoset.Vertices?.length || 0) / 3, skin = geoset.SkinWeights;
      for (let v = 0; v < count; v++) {
        const bones = skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
        for (const id of new Set(bones)) if (outsideKept.has(id)) {
          if (!skinOf.has(id)) { skinOf.set(id, []); geosetsOf.set(id, new Set()); }
          skinOf.get(id).push(v3(geoset.Vertices.subarray(v * 3, v * 3 + 3))); geosetsOf.get(id).add(index); outsideShown.add(id);
        }
      }
    });
    // Samples: the reference moment, then nine moments of the Stand and of the first everyday animation of each other kind
    // (six kinds at most); each joint is judged where its skin shows (the Grunt's berserk body shows only in Spell).
    const sequences = model.Sequences || [], ref = rigB.reference, kinds = new Map();
    const kindOf = sequence => String(sequence.Name || '').trim().split(/[\s\-_]+/)[0].toLowerCase();
    if (sequences[ownStand]?.Interval) kinds.set(kindOf(sequences[ownStand]), ownStand);
    sequences.forEach((sequence, index) => { if (sequence.Interval && !NOT_EVERYDAY.test(String(sequence.Name || '')) && !kinds.has(kindOf(sequence)) && kinds.size < 6) kinds.set(kindOf(sequence), index); });
    const frames = skinOf.size ? [[ref.frame, ref.sequence], ...[...kinds.values()].flatMap(index => { const [a, b] = sequences[index].Interval; return Array.from({ length: 9 }, (_, k) => [Math.round(a + k / 8 * (b - a)), index]); })] : [];
    const sampled = frames.map(([frame, sequence]) => {
      const options = { interval: sequences[sequence]?.Interval, globalSequences: model.GlobalSequences, globalTime: 0, fallback: 1 };
      const shows = new Set((model.Geosets || []).map((_, index) => index).filter(index => { const alpha = (model.GeosetAnims || []).find(item => item.GeosetId === index)?.Alpha; return !alpha?.Keys?.length || sampleTrack(alpha, frame, options) > 0.001; }));
      return { m: sampleNodeMatrices(model, frame, sequence), shows, sequence };
    });
    const parts = [...ownPartOf.keys()].sort((a, b) => treeB.depth(a) - treeB.depth(b) || a - b);
    /** How far the skin drifts against a joint where it shows: its centre and its farthest vertex, in the joint's frame. */
    const drift = (id, joint, probe, samples) => {
      let worst = 0, first = null;
      for (const { m } of samples) {
        const back = safeInverse(m.get(joint) || new Matrix4()), own = m.get(id) || new Matrix4();
        if (!back) return Infinity;
        const local = probe.map(p => p.clone().applyMatrix4(own).applyMatrix4(back));
        if (local.some(p => !Number.isFinite(p.x + p.y + p.z))) return Infinity;
        if (!first) { first = local; continue; }
        for (let i = 0; i < local.length; i++) worst = Math.max(worst, local[i].distanceTo(first[i]));
      }
      return worst;
    };
    // A joint that only grows and shrinks in place (no position or turn keys on it or on any joint above it: the Eredar
    // Warlock's ground ring on three roots that scale by keys of their own) never goes anywhere in its own model: it stays
    // in the world. Read by drift its pulse looked like moving, so it rode the body (Dissipate: the ring stood up with the
    // Chaos Blademaster's turning hips and flew 6 heights into the sky).
    const turnsOrMoves = id => treeB.ancestors(id, true).some(at => ['Translation', 'Rotation'].some(property => ownById.get(at)?.[property]?.Keys?.length));
    for (const [id, points] of skinOf) {
      if (livingForm && treeB.isAncestor(id,livingForm.carrier) && rigB.body != null && !keepSet.has(id)) {
        rideOf.set(id,rigB.body);
        ridersOut.push({id,name:ownById.get(id)?.Name,joint:ownById.get(rigB.body)?.Name,vertices:points.length,drift:null});
        continue;
      }
      if (!turnsOrMoves(id)) continue;
      const centre = points.reduce((s, p) => s.add(p), new Vector3()).divideScalar(points.length);
      const probe = [centre, points.reduce((far, p) => p.distanceTo(centre) > far.distanceTo(centre) ? p : far, centre)];
      // Where it shows and is not scaled to nothing.
      let samples = sampled.filter(({ m, shows }) => [...geosetsOf.get(id)].some(index => shows.has(index)) && Math.abs((m.get(id) || new Matrix4()).determinant()) > 1e-9);
      if (samples.length < 2) samples = sampled;
      // The body joint, unless the world (staying still, as a hero glow on the ground does) or another part joint holds it
      // clearly better: it drifts at most FOLLOW_SHARE as far against it (the Orc Warlock's staff slides and turns in his
      // left hand, 1.25 hip heights against 2.10 against his body). Pieces that follow nothing (a second form shown in one
      // animation) go with the body.
      const WORLD = -1, body = rigB.body ?? parts[0];
      if (body == null) continue;
      const bodyDrift = drift(id, body, probe, samples);
      let joint = body, least = bodyDrift;
      for (const at of [WORLD, ...parts.filter(at => at !== body)]) { const d = drift(id, at, probe, samples); if (d <= FOLLOW_SHARE * bodyDrift && d < least - 1e-6 * rigB.hipHeight) { least = d; joint = at; } }
      const alreadyOnArm = rigB.parts[ownPartOf.get(joint)]?.limbKind === 'arm';
      const gripSamples = samples.filter(s => s.sequence === ownStand || /^walk/i.test(sequences[s.sequence]?.Name || ''));
      const observedGrip = ownHeld?.detached && ownHeld.carrier === id ? ownHeld.hand : null;
      let grip = observedGrip ?? (alreadyOnArm ? null : detachedGrip(model, rigB, treeB, id, points, gripSamples, fourSupports));
      // Auto fix `detached`: a weapon on its own bone whose name is no weapon word (a sword bone called `sord`) is still
      // the weapon when it carries the Weapon attachment and stays in one hand.
      if (grip == null && !alreadyOnArm && fix?.detached && !keepSet.has(id)) {
        const candidate = detachedGrip(model, rigB, treeB, id, points, gripSamples, fourSupports, true);
        if (candidate != null) {
          const item = detachedSurface(model, treeB, id, keepSet);
          if (item && (!item.pieces.length || safeInverse(sampled[0]?.m.get(id)))) {
            (fixed.detached ||= []).push(ownById.get(id)?.Name ?? '');
            grip = candidate;
            if (item.pieces.length) wholeItems.set(id, { ...item, hand: grip });
          }
        }
      }
      if (grip != null && !keepSet.has(id)) {
        joint = grip;
        detachedWeapons.add(id);
      }
      if (joint === WORLD) continue;
      rideOf.set(id, joint);
      ridersOut.push({ id, name: ownById.get(id)?.Name, joint: ownById.get(joint)?.Name, vertices: points.length, drift: Number.isFinite(least) ? least / rigB.hipHeight : null });
    }
    for (const [carrier, item] of wholeItems) {
      for (const id of item.family) {
        rideOf.set(id, item.hand);
        const rider = ridersOut.find(entry => entry.id === id);
        if (rider) rider.joint = ownById.get(item.hand).Name;
      }
      for (const [gi, v] of item.pieces) {
        if (!itemCarrier.has(gi)) itemCarrier.set(gi, new Map());
        itemCarrier.get(gi).set(v, carrier);
      }
    }
    trimOutside();
  }
  // Own extras riding the donor's matching chain (class E1, filled once the donor's joints are placed, below):
  // own extra bone -> donor joint.
  const secondary = rigB.ok && rigA.ok ? secondarySurfaces(model,D,rigA,treeB,treeA,partJoint,keepSet,fix?.hangingChains ? rigB : null) : new Map();
  const cloak = n => /cape|cloak/i.test(n.Name);
  const cloakToTail = bothMounted && !!rigA.parts.tail && (treeB.children.get(rigB.parts.chest?.marker) || []).some(cloak) &&
    ![...treeA.byId.values()].some(cloak);
  const fabric = (fix?.chains || cloakToTail) && rigB.ok && rigA.ok ? fabricMotion(model,D,rigB,rigA,treeB,treeA,keepSet,jointTarget,cloakToTail) : new Map();
  if (fabric.size && fix?.chains) fixed.chains = true;
  if (fix?.extraMotion) {
    let nativePoses;
    const shoulderPoses = () => nativePoses ??= model.Sequences.flatMap((s,i) => /^(stand|walk|attack)/i.test(s.Name)
      ? [0,.5].map(t => sampleNodeMatrices(model,Math.round(s.Interval[0]+t*(s.Interval[1]-s.Interval[0])),i)) : []);
    for (const extra of extras.values()) {
      if (extra.kept) continue;
      const carrier=nativeShoulderCarrier(model,ownById.get(extra.id),rigB,treeB,shoulderPoses);
      if (carrier != null) for (const id of extra.bones) rideOf.set(id,carrier);
    }
  }
  const extraMatch = new Map();
  // Where an own bone's skin goes: a donor joint ({ donor }) or a joint that stays ({ own }); `via` is the
  // own part joint whose place the target takes (null for a joint that keeps its own place).
  const resolved = new Map();
  // A joint met again while its own target is being found (the Undead Car's master root rides its hips, and the hips'
  // anchor is the master root: "Maximum call stack size exceeded") is read as the joints above it place it, not riding.
  const resolving = new Set();
  const targetOf = id => {
    if (resolved.has(id)) return resolved.get(id);
    const again = resolving.has(id);
    resolving.add(id);
    try { return findTarget(id, again); } finally { if (!again) resolving.delete(id); }
  };
  const findTarget = (id, again) => {
    let result;
    if (again) {
      // As a joint outside every part is placed (below), from the nearest joint above it not being resolved; not cached.
      let up = treeB.ancestors(id).find(a => !resolving.has(a) && (partJoint(a) || keptOwn.has(a) || outsideKept.has(a) || twin.has(a) || extraMatch.has(a) || rideOf.has(a)));
      if (up != null && twin.has(up) && !resolving.has(twin.get(up))) up = twin.get(up);
      result = up != null ? { ...targetOf(up), via: extraMatch.has(up) ? null : rideOf.has(up) ? rideOf.get(up) : up } : { donor: fallbackDonor, via: null };
      return result.own != null ? { own: result.own, via: null } : result;
    }
    if (secondary.has(id) || fabric.has(id)) result = { own:id, via:null };
    else if (extraMatch.has(id)) result = { donor: extraMatch.get(id), via: null };
    else if (rideOf.has(id)) result = { ...targetOf(rideOf.get(id)), via: rideOf.get(id) };
    else if (keptOwn.has(id) || keptExtra(id) || outsideKept.has(id)) result = { own: id, via: null };
    else if (twin.has(id)) result = targetOf(twin.get(id));
    else if (jointTarget.has(id)) result = { donor: jointTarget.get(id), via: id };
    else if (ownPartOf.has(id)) { const part = rigB.parts[ownPartOf.get(id)], anchor = part.anchor ?? treeB.parentOf(part.joints[0]); result = anchor != null ? { ...targetOf(anchor), via: anchor } : { donor: fallbackDonor, via: null }; }
    else {
      let up = treeB.ancestors(id).find(a => partJoint(a) || keptOwn.has(a) || outsideKept.has(a) || twin.has(a) || extraMatch.has(a) || rideOf.has(a));
      if (up != null && twin.has(up)) up = twin.get(up);
      result = up != null ? { ...targetOf(up), via: extraMatch.has(up) ? null : rideOf.has(up) ? rideOf.get(up) : up } : { donor: fallbackDonor, via: null };
    }
    if (result.own != null) result = { own: result.own, via: null };
    resolved.set(id, result);
    return result;
  };
  // The share of the body skin that follows: skin whose bone hangs under a joint of a part that got a donor joint, weighted
  // as the file binds it (HD: each bone's weight; classic: equal shares of a group). Skin that keeps its own bone is not counted.
  let counted = 0, following = 0;
  if (rigB.ok && rigA.ok) for (const geoset of model.Geosets || []) {
    const count = (geoset.Vertices?.length || 0) / 3, skin = geoset.SkinWeights;
    for (let v = 0; v < count; v++) {
      const hd = skin?.length >= (v + 1) * 8, group = hd ? null : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      const bound = hd ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => [skin[v * 8 + i], skin[v * 8 + 4 + i] / 255]) : group.map(id => [id, 1 / group.length]);
      for (const [id, w] of bound) {
        if (targetOf(id).own != null) continue;
        const joint = treeB.ancestors(id, true).find(partJoint);
        if (joint == null) continue;
        counted += w;
        if (!still.includes(ownPartOf.get(joint))) following += w;
      }
    }
  }
  const follows = rigB.ok && rigA.ok && counted > 0 ? following / counted : 0;

  const offset = Math.max(-1, ...ownNodes.map(n => n.ObjectId)) + 1, newId = id => id + offset;
  const skinTarget = id => { const t = targetOf(id); return t.own != null ? t.own : newId(t.donor); };
  const viaOf = id => targetOf(id).via;

  // ------------------------------------------------------------ donor nodes kept, and where they sit
  const keepDonor = new Set();
  for (const node of donorNodes) {
    const isJoint = JOINT_KEYS.some(k => (D[k] || []).includes(node));
    if (isJoint) { if (!dropped.has(node.ObjectId)) keepDonor.add(node.ObjectId); }
    else if ((D.Attachments || []).includes(node)) keepDonor.add(node.ObjectId);
    else if ((D.EventObjects || []).includes(node)) { if (events) keepDonor.add(node.ObjectId); }
    else if (EFFECT_KEYS.some(k => (D[k] || []).includes(node))) { if (emitters) keepDonor.add(node.ObjectId); }
  }
  // The node a donor node hangs from in the result: its own parent, the nearest kept one above it, or for a
  // joint of a converted limb the open model's joint that covers it.
  const donorParent = id => {
    for (let parent = treeA.parentOf(id); parent != null; parent = treeA.parentOf(parent)) {
      if (dropped.has(parent)) return { own: coverOf.get(parent), from: parent };
      if (keepDonor.has(parent)) return { donor: parent };
    }
    return null;
  };
  const isDonorJoint = id => JOINT_KEYS.some(k => (D[k] || []).includes(donorById.get(id)));

  // ------------------------------------------------------------ the weapon (v2, owner 19 Nov 2026)
  // The model's weapon is every extra on its weapon hand and the extra its own weapon attachment hangs from.
  // It rides the donor's weapon bone (the joint the donor's weapon attachment hangs from; else the donor's
  // weapon hand), placed where the model holds it at the result's reference moment, so it swings and is
  // thrown off as the donor's weapon is. A weapon bone on the donor's other arm (no mirror taken), or on no hand, is not
  // used: the weapon then stays on the hand it pairs with. The donor's weapon attachments hang from the bone
  // that carries the weapon, where the model's own weapon attachment sits on it.
  const isWeaponPoint = node => /weapon/i.test(node?.Name || '');
  const ownWeaponHand = ownHeld?.hand ?? Object.values(rigB.parts || {}).find(part => part.weapon)?.marker ?? null;
  const ownWeaponPoints = (model.Attachments || []).filter(isWeaponPoint);
  const extraOf = id => { for (const at of treeB.ancestors(id, true)) if (extras.has(at)) return at; return null; };
  const explicitGrip = articulatedGrip && (fix?.gripRouting ? gripBranches.size > 0 : [...gripBranches.values()].some(grip=>grip.hand!==ownWeaponHand) || [...gripBranches.keys()].some(top=>!extras.get(top).bones.some(moves)));
  const weaponExtras = new Set(detachedWeapons);
  for (const extra of extras.values()) if (explicitGrip ? gripBranches.has(extra.id) : ownWeaponHand != null && targetOf(extra.id).via === ownWeaponHand) weaponExtras.add(extra.id);
  // A weapon attachment counts only where an arm holds it: the Kodo Beast's `Weapon Ref` sits on the kodo's head (it
  // butts with it), so its head and neck are no weapon to put in a rider's hand (WH1).
  const onArm = id => { const key = id != null ? ownPartOf.get(id) : null; return key != null && rigB.parts[key]?.limbKind === 'arm'; };
  for (const point of ownWeaponPoints) { const top = point.Parent != null ? extraOf(point.Parent) : null; if (top != null && onArm(targetOf(top).via)) weaponExtras.add(top); }
  const weaponVia = [...weaponExtras].map(id => targetOf(id).via).find(id => id != null) ?? ownWeaponHand;
  // Vertices of the donor's own skin per donor node.
  const donorSkin = new Map();
  for (const geoset of D.Geosets || []) {
    const count = (geoset.Vertices?.length || 0) / 3, weights = geoset.SkinWeights;
    for (let v = 0; v < count; v++) {
      const bones = weights?.length >= count * 8 ? [0, 1, 2, 3].filter(i => weights[v * 8 + 4 + i] > 0).map(i => weights[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      for (const id of new Set(bones)) donorSkin.set(id, (donorSkin.get(id) || 0) + 1);
    }
  }
  // A donor weapon bone that the donor scales to nothing (failure sweep classes 3 and 5). Only the bones between it and
  // the hand count (the weapon bone and those above it the hand does not hang from): where the whole body goes, the
  // weapon goes with it. Such a bone is not the weapon bone when it is scaled to nothing at the reference moment (the
  // first frame of the Stand), or carries no donor skin and is scaled to nothing in most animations (a hidden spare,
  // the Khorne knight's Axe). Else it is, and in the result it keeps its reference size where the donor hides it: the
  // weapon stays with the hand there.
  const donorStandD = standSequenceIndex(D), donorIntervals = (D.Sequences || []).map((s, i) => s.Interval ? i : -1).filter(i => i >= 0);
  const scaleAt = (id, sequence) => {
    const track = donorById.get(id)?.Scaling, interval = D.Sequences?.[sequence]?.Interval;
    if (!track?.Keys?.length || !interval || isGlobalTrack(track, D)) return [1, 1, 1];
    return sampleTrack(track, interval[0], { interval, globalSequences: D.GlobalSequences, fallback: [1, 1, 1] });
  };
  const collapsed = value => Array.from(value).some(x => Math.abs(x) < 1e-3);
  const weaponUse = (bone, hand) => {
    const handLine = new Set(hand != null ? treeA.ancestors(hand, true) : []);
    const chain = treeA.ancestors(bone, true).filter(id => !handLine.has(id)).filter(id => {
      const track = donorById.get(id)?.Scaling;
      return track?.Keys?.length && !isGlobalTrack(track, D) && track.Keys.some(key => collapsed(key.Vector));
    });
    if (!chain.length) return { ok: true, chain };
    if (donorStandD >= 0 && chain.some(id => collapsed(scaleAt(id, donorStandD)))) return { ok: false };
    const skinned = [...donorSkin].some(([id, count]) => count > 0 && treeA.ancestors(id, true).includes(bone));
    const hidden = donorIntervals.filter(i => chain.some(id => collapsed(scaleAt(id, i)))).length;
    if (!skinned && hidden * 2 > donorIntervals.length) return { ok: false };
    return { ok: true, chain };
  };
  const decollapse = new Map(); // donor node -> its scale at the reference moment, for keys that scale it to nothing
  let donorWeapon = null, weaponSkip = null, weaponChain = [];
  {
    const point = (D.Attachments || []).find(node => isWeaponPoint(node) && node.Parent != null && node.Parent !== -1);
    const handTarget = weaponVia != null ? targetOf(weaponVia) : null, handId = handTarget?.donor ?? null;
    let bone = reflectedHeld?.carrier ?? (point ? treeA.ancestors(point.ObjectId).find(id => isDonorJoint(id)) ?? null : null), use = null;
    const check = id => {
      if (id == null || handId == null) return id;
      const result = weaponUse(id, handId);
      if (!result.ok) { weaponSkip = `The donor hides its weapon bone (${donorById.get(id)?.Name}): the weapon stays in the hand.`; return null; }
      use = result;
      return id;
    };
    // A rigid spear on a flail follows its handle. The donor's weapon reference
    // may be on the striking head, several articulated weapon links from the hand.
    if (bone != null && !weaponSwap.length) {
      const chain = treeA.ancestors(bone, true);
      const end = chain.findIndex(id => !/weapon|flail|chain/i.test(donorById.get(id)?.Name || ''));
      const links = end < 0 ? chain : chain.slice(0, end);
      const ownLinks = [...weaponExtras].flatMap(id => extras.get(id)?.bones || [id])
        .filter(id => /weapon|flail|chain/i.test(ownById.get(id)?.Name || '') && moves(id));
      if (links.length >= 3 && ownLinks.length <= 1) {
        const proximal = links.at(-1);
        // An independent flail chain starts at the far end of the handle.
        // Its first pivot already swings away from the palm. The held handle
        // and a rigid recipient weapon follow the actual striking hand.
        bone = handId != null && !treeA.isAncestor(proximal,handId) ? handId : proximal;
      }
    }
    bone = check(bone);
    if (bone == null) bone = check(Object.values(rigA.parts || {}).find(part => part.weapon)?.marker ?? null);
    if (bone != null && (!keepDonor.has(bone) || !isDonorJoint(bone))) bone = null;
    weaponChain = bone != null && use ? use.chain : [];
    const ownArm = weaponVia != null ? ownPartOf.get(weaponVia) : null;
    const pairedArm = ownArm != null ? limbEntries.find(entry => entry.key === ownArm)?.theirs.key ?? null : null;
    // The first part joint at or above the bone decides: an arm's hand (the bone is the hand or hangs below it) gives that
    // arm; any other part joint (a head, a leg, the body, a forearm: Gargoyle, Kodo, the dragons' Bone_Head, the Frog's
    // leg, the Dire Wolf's body) is no hand, and the weapon stays in the hand. A bone under no part joint (a weapon root the
    // donor moves by itself, the Tauren's totem) is used as it is.
    const partAbove = id => treeA.ancestors(id, true).find(a => partOfDonor.has(a)) ?? null;
    const armOf = id => { const at = partAbove(id), key = at != null ? partOfDonor.get(at) : null; return key != null && rigA.parts[key]?.limbKind === 'arm' ? key : null; };
    // A hand bone beside the arm's last joint (the Ghoul's Bone_Hand_L hangs from its forearm next to Wrist2) is a hand too.
    const onHand = id => { const at = partAbove(id), part = at != null ? rigA.parts[partOfDonor.get(at)] : null; return at == null || part?.limbKind === 'arm' && (part.marker === at || id !== at && part.joints.at(-2) === at); };
    if (bone != null && handTarget) {
      const arm = armOf(bone);
      if (!onHand(bone)) weaponSkip = `The donor's weapon bone (${donorById.get(bone)?.Name}) is not on a hand: the weapon stays in the hand.`;
      else if (arm != null && arm !== pairedArm) weaponSkip = `The donor's weapon bone is on its other arm: the weapon stays in the hand${mirrorOffer && mirror !== true ? ' (mirroring moves it to the weapon hand)' : ''}.`;
      else donorWeapon = bone;
    }
  }
  // Where the weapon's skin goes: the donor's weapon bone, else (unchanged) the hand it pairs with.
  const weaponRides = donorWeapon != null && weaponExtras.size > 0 && [...weaponExtras].some(id => !keepSet.has(id));
  if (weaponRides) for (const id of weaponChain) decollapse.set(id, Array.from(scaleAt(id, donorStandD >= 0 ? donorStandD : donorIntervals[0])));

  const placed = new Map(), correction = new Map();
  const offsetJoint = new Map(); // donor joint placed at the donor's offset from this joint above it (no own counterpart)
  const byDepth = [...keepDonor].sort((a, b) => treeA.depth(a) - treeA.depth(b));
  // Paired joints first, then the rest from the top.
  for (const [donorId, ownId] of pairedOwn) if (keepDonor.has(donorId)) placed.set(donorId, pB(ownId));
  for (const [joint,point] of [...wristPositions,...contactTips]) if (keepDonor.has(joint)) placed.set(joint,point);
  const pairedBelow = id => { const found = []; const walk = at => { for (const child of treeA.children.get(at) || []) { if (!keepDonor.has(child.ObjectId)) continue; if (pairedOwn.has(child.ObjectId)) found.push(child.ObjectId); else walk(child.ObjectId); } }; walk(id); return found; };
  const placeFrom = (anchorPlace, anchorDonor, id, turn = null) => { const offset = pA(id).sub(pA(anchorDonor)).multiplyScalar(size); return anchorPlace.clone().add(turn ? offset.applyQuaternion(inv(turn)) : offset); };
  // A donor joint can hang from a node that is not a joint (the Hermit Crab's root hangs from its Origin Ref): that
  // node is placed first, from its own parent as the other nodes are (failure sweep class 4).
  const ensurePlaced = id => {
    if (placed.has(id)) return;
    if (isDonorJoint(id)) { placeJoint(id); return; }
    const parent = donorParent(id);
    if (parent?.own != null) placed.set(id, placeFrom(pB(parent.own), parent.from, id));
    else if (parent?.donor != null) { ensurePlaced(parent.donor); placed.set(id, placeFrom(placed.get(parent.donor), parent.donor, id)); }
    else placed.set(id, groundB.clone().add(pA(id).sub(groundA).multiplyScalar(size)));
  };
  const placeJoint = id => {
    if (placed.has(id)) return;
    const parent = donorParent(id);
    const below = pairedBelow(id);
    if (parent?.own != null) { placed.set(id, placeFrom(pB(parent.own), parent.from, id)); return; }
    const ancestor = parent?.donor;
    if (ancestor != null) ensurePlaced(ancestor);
    if (ancestor != null && below.length === 1) {
      // On this model's line between the joint above and the paired joint below, at the donor's share of that path.
      const q = below[0], path = [q]; for (let at = treeA.parentOf(q); at != null && at !== id; at = treeA.parentOf(at)) path.unshift(at);
      const pts = [pA(id), ...path.map(pA)]; let after = 0; for (let i = 1; i < pts.length; i++) after += pts[i].distanceTo(pts[i - 1]);
      const before = pA(ancestor).distanceTo(pA(id)), f = before + after > 1e-6 ? before / (before + after) : 0;
      placed.set(id, placed.get(ancestor).clone().lerp(placed.get(q), f));
      return;
    }
    if (ancestor != null) { placed.set(id, placeFrom(placed.get(ancestor), ancestor, id)); offsetJoint.set(id, ancestor); return; }
    if (below.length) {
      const same = below.find(q => partOfDonor.get(q) != null && partOfDonor.get(q) === partOfDonor.get(id)) ?? below.sort((a, b) => treeA.depth(a) - treeA.depth(b))[0];
      placed.set(id, placeFrom(placed.get(same), same, id));
      return;
    }
    placed.set(id, groundB.clone().add(pA(id).sub(groundA).multiplyScalar(size)));
  };
  for (const id of byDepth) if (isDonorJoint(id)) placeJoint(id);
  // Extras on the donor's matching chain (owner, 19 Nov 2026: "A TRANSPLANT IS 100% A TRANSPLANT"; overnight class E1):
  // an own extra (hair, a cape, a tail, a jaw, claws) whose donor counterpart hangs from the same part with its top where
  // this extra's is (EXTRA_NEAR of the hip height, in the result's placement) rides that chain: its bones take the donor
  // joints depth by depth (each child the donor child whose offset is nearest its own), which sit on this model's pivots,
  // so the donor's keys move it. Unpaired bones below ride the nearest paired one. With no such chain the extra rides its
  // part joint, held as the model's reference pose holds it (as before); one in `keep` keeps its bone.
  if (rigA.ok && rigB.ok && (extras.size || outsideShown.size)) {
    const donorMoves = id => ['Translation', 'Rotation', 'Scaling'].some(property => {
      const track = donorById.get(id)?.[property];
      if (!track?.Keys?.length || isGlobalTrack(track, D)) return false;
      const first = track.Keys[0].Vector;
      return track.Keys.some(key => Array.from(key.Vector).some((value, i) => Math.abs(value - first[i]) > 1e-6));
    });
    const free = id => isDonorJoint(id) && keepDonor.has(id) && !partOfDonor.has(id) && placed.has(id);
    const donorTops = new Map(); // donor chain top -> its part joint
    for (const node of donorNodes) {
      const id = node.ObjectId;
      if (!free(id)) continue;
      const line = treeA.ancestors(id, true), at = line.findIndex(a => partOfDonor.has(a));
      if (at === 1) donorTops.set(id, line[1]);
    }
    const chainMoves = top => { const walk = id => donorMoves(id) || (treeA.children.get(id) || []).some(child => free(child.ObjectId) && walk(child.ObjectId)); return walk(top); };
    // A chain with a part joint below it is body, not an extra (the Gryphon Rider's front carries its front legs, the Wyvern
    // Rider's its rider): left alone, so no body joint moves. The donor's weapon is the weapon's, no extra's.
    const holdsPart = (tree, isPart, top) => { const walk = id => (tree.children.get(id) || []).some(child => isPart(child.ObjectId) || walk(child.ObjectId)); return walk(top); };
    for (const top of [...donorTops.keys()]) if (!chainMoves(top) || holdsPart(treeA, id => partOfDonor.has(id), top) || donorWeapon != null && treeA.ancestors(donorWeapon, true).includes(top)) donorTops.delete(top);
    const used = new Set(), near = EXTRA_NEAR * rigB.hipHeight;
    const offsetOf = (id, parent) => pA(id).sub(pA(parent)).multiplyScalar(size);
    const pair = (own, theirs) => {
      extraMatch.set(own, theirs); used.add(theirs);
      for (const child of treeB.children.get(own) || []) {
        const id = child.ObjectId;
        if (!extraTop.has(id) || !JOINT_KEYS.some(k => (model[k] || []).includes(child))) continue;
        const mine = pB(id).sub(pB(own)), reach = Math.max(near, 0.5 * mine.length());
        let best = null, distance = Infinity;
        for (const other of treeA.children.get(theirs) || []) {
          if (!free(other.ObjectId) || used.has(other.ObjectId)) continue;
          const d = offsetOf(other.ObjectId, theirs).distanceTo(mine);
          if (d < distance) { distance = d; best = other.ObjectId; }
        }
        if (best != null && distance <= reach) pair(id, best);
      }
    };
    const candidates = [], ownMotion = new Map(), donorMotion = new Map();
    const profile = (cache, source, node) => {
      if (!cache.has(node.ObjectId)) cache.set(node.ObjectId, motionFamilies(source, node));
      return cache.get(node.ObjectId);
    };
    for (const extra of extras.values()) {
      if (extra.kept || extra.bones.some(id => secondary.has(id)) || weaponExtras.has(extra.id) || holdsPart(treeB, partJoint, extra.id)) continue;
      const anchor = treeB.parentOf(extra.id), target = anchor != null ? targetOf(anchor).donor : null;
      if (target == null || !partOfDonor.has(target)) continue;
      for (const [top, joint] of donorTops) {
        if (partOfDonor.get(joint) !== partOfDonor.get(target)) continue;
        const d = placed.get(top).distanceTo(pB(extra.id));
        if (d <= near && (!fix?.extraMotion || !rideOf.has(extra.id))) {
          const mismatch = fix?.extraMotion ? missedMotion(
            profile(ownMotion, model, ownById.get(extra.id)), profile(donorMotion, D, donorById.get(top))
          ) : 0;
          candidates.push({ own: extra.id, top, d: d + near * mismatch });
        }
      }
    }
    candidates.sort((a, b) => a.d - b.d || a.own - b.own || a.top - b.top);
    for (const { own, top } of candidates) if (!extraMatch.has(own) && !used.has(top)) pair(own, top);
    // Outside joints the donor has too (same name, same place: a family's second skeleton or wheels) take the donor's.
    const plain = name => String(name ?? '').trim().toLowerCase(), outside = new Map();
    for (const node of donorNodes) {
      const id = node.ObjectId;
      if (!free(id) || used.has(id) || treeA.ancestors(id).some(a => partOfDonor.has(a))) continue;
      if (!outside.has(plain(node.Name))) outside.set(plain(node.Name), []);
      outside.get(plain(node.Name)).push(id);
    }
    for (const id of [...outsideShown].sort((a, b) => treeB.depth(a) - treeB.depth(b) || a - b)) {
      let best = null, distance = TWIN_NEAR * rigB.hipHeight;
      for (const other of outside.get(plain(ownById.get(id)?.Name)) || []) { const d = placed.get(other).distanceTo(pB(id)); if (!used.has(other) && d <= distance) { distance = d; best = other; } }
      if (best != null) { extraMatch.set(id, best); used.add(best); }
    }
    trimOutside(id => rideOf.has(id) || extraMatch.has(id));
    if (extraMatch.size) {
      // The donor's chain joints sit on this model's pivots; the joints below them, at the donor's offsets from there.
      const moved = new Set();
      for (const [own, theirs] of extraMatch) { placed.set(theirs, pB(own)); offsetJoint.delete(theirs); moved.add(theirs); }
      for (const id of byDepth) {
        if (moved.has(id) || !placed.has(id) || !isDonorJoint(id) || partOfDonor.has(id) || pairedOwn.has(id)) continue;
        const parent = treeA.parentOf(id);
        if (parent != null && moved.has(parent)) { placed.set(id, placeFrom(placed.get(parent), parent, id)); moved.add(id); }
      }
      resolved.clear();
    }
  }
  // Runs (skin contract 4.2): donor joints placed on this model's line between two paired joints.
  const donorPartJoints = new Set(partOfDonor.keys()), ownPartJoints = new Set(ownPartOf.keys());
  const runs = rigB.ok && rigA.ok ? transplantRuns({ donorPartJoints, ownPartJoints, pairedOwn, isDonorJoint: id => isDonorJoint(id) && keepDonor.has(id), treeA, treeB, pA, pB, minLength: 1e-3 * rigB.hipHeight }) : [];
  // A run inside the trunk (a neck or collar the model lacks, in its chest) reaches half way from its line to the nearest
  // other limb's top (where its own line starts: the shoulder, not a collar): since the posture is the donor's, the neck
  // turns away from the chest at rest, and shoulder skin on it would go along.
  // The trunk posture (below) is read only where the donor has a trunk line: legs to stand on and two arms (hip centre to
  // shoulder centre). A donor with no legs (a snake, a ghost) or no arms keeps this model's trunk, as before.
  const count = (rig, kind) => Object.values(rig.parts || {}).filter(part => part.limbKind === kind).length;
  const bipeds = rigA.ok && rigB.ok && count(rigA, 'leg') >= 2 && count(rigA, 'arm') >= 2;
  const ownLimbRoots = Object.values(rigB.parts || {}).filter(part => part.kind === 'limb').map(part => part.line?.find(id => part.joints.includes(id)) ?? part.joints[0]);
  for (const run of rigA.ok && rigB.ok ? runs : []) {
    if (rigB.parts[ownPartOf.get(run.host)]?.kind !== 'trunk') continue;
    const end = pairedOwn.get(run.q), axis = run.end.clone().sub(run.start), length = axis.lengthSq();
    const toLine = p => { const t = length > 1e-12 ? Math.min(1, Math.max(0, p.clone().sub(run.start).dot(axis) / length)) : 0; return p.distanceTo(run.start.clone().addScaledVector(axis, t)); };
    const others = ownLimbRoots.filter(id => id !== end && !treeB.ancestors(end).includes(id) && !treeB.ancestors(id).includes(end)).map(id => toLine(pB(id)));
    if (others.length) run.radius = 0.5 * Math.min(...others);
  }
  const runsByHost = new Map();
  for (const run of runs) { if (!runsByHost.has(run.host)) runsByHost.set(run.host, []); runsByHost.get(run.host).push(run); }
  const isLeg = id => rigA.parts[partOfDonor.get(id)]?.limbKind === 'leg';
  // Legs (owner's pick, 19 Nov 2026: straight shin, TEST TRANSPLANT 07): the joints of a leg run point along the
  // donor's chord over the run, so this model's shin stays straight at rest. `legs: 'folded'` points each
  // stretch as the donor's instead (the shin folds at the hock; contract rule A, TEST TRANSPLANT 06).
  const chordOf = new Map();
  if (legs !== 'folded') for (const run of runs) if (isLeg(run.q)) { const chord = pA(run.q).sub(pA(run.a)); for (const id of run.seq) chordOf.set(id, chord); }
  // Corrections: each transplanted limb joint turns this model's stretch onto the donor's; a leg's end joint
  // (the foot) is not corrected, so its world turn is the donor's (contract 4.5).
  const useLandmarks = fix?.skinLandmarks && rigA.ok && rigB.ok;
  const surfaceA = useLandmarks ? bindLandmarks(D, rigA, treeA) : null;
  const surfaceB = useLandmarks ? bindLandmarks(model, rigB, treeB) : null;
  const bounded = q => new Quaternion().rotateTowards(q, Math.PI / 9);
  for (const entry of transplanted) {
    const joints = entry.theirs.joints;
    let previous = new Quaternion();
    joints.forEach((id, j) => {
      const next = joints[j + 1];
      let turn = previous;
      if (next == null && entry.wristRefs) {
        const [ownRef, donorRef] = entry.wristRefs;
        const from = pB(ownRef).sub(placed.get(id)), to = pA(donorRef).sub(pA(id));
        turn = arc(from, to);
        const [ownPlate, donorPlate] = entry.plateNormals;
        if (ownPlate && donorPlate) {
          const normal = ownPlate.clone().applyQuaternion(turn).dot(donorPlate) < 0 ? donorPlate.clone().negate() : donorPlate;
          turn = alignFrames(from, to, ownPlate, normal);
        }
      } else if (next == null && (entry.own.limbKind === 'leg' || entry.own.limbKind === 'arm' && entry.theirs.limbKind === 'leg')) turn = new Quaternion();
      else if (next != null && placed.has(id) && placed.has(next)) {
        const mine = placed.get(next).clone().sub(placed.get(id)), theirs = chordOf.get(id)?.clone() ?? pA(next).sub(pA(id));
        if (mine.length() > 1e-3 * rigB.hipHeight && theirs.length() > 1e-3 * rigA.hipHeight) turn = arc(mine, theirs);
      }
      if (useLandmarks && entry.own.limbKind==='arm' && entry.theirs.limbKind==='arm' && next!=null){
        const own=entry.own.joints, ia=surfaceA.sites.get(id),ib=surfaceA.sites.get(next),oa=surfaceB.sites.get(own[j]),ob=surfaceB.sites.get(own[j+1]);
        if(ia && ib && oa && ob && ia.distanceTo(ib)>.05*rigA.hipHeight && oa.distanceTo(ob)>.05*rigB.hipHeight)
          turn=arc(ob.clone().sub(oa),ib.clone().sub(ia));
        if(j===0 && surfaceB.cross.has(own[j]))turn=bounded(turn);
      }
      correction.set(id, turn.clone()); previous = turn;
    });
  }
  // Tail segments retain their own lengths and point along the matching donor
  // segments. Include the terminal joint beyond the POSE manipulation handle.
  const tailLine=[...ownPartOf].filter(([,key])=>key==='tail').map(([id])=>id)
    .filter(id=>jointTarget.has(id)).sort((a,b)=>treeB.depth(a)-treeB.depth(b));
  for (let i=1;i<tailLine.length;i++) {
    const a=jointTarget.get(tailLine[i-1]), b=jointTarget.get(tailLine[i]);
    if (treeA.parentOf(b)!==a || !placed.has(a) || !placed.has(b)) continue;
    const from=placed.get(b).clone().sub(placed.get(a)), to=pA(b).sub(pA(a));
    if (from.lengthSq()>1e-6 && to.lengthSq()>1e-6) correction.set(a,arc(from,to));
  }
  // The body's travel (position keys outside transplanted limbs, MoveSpeed): by the fitted legs (contract 4.5).
  // A leg that takes the donor's arm (transplant-gait.js, spare front legs) does not walk: it sets no travel.
  const legStretches = transplanted.filter(entry => entry.own.limbKind === 'leg' && entry.theirs.limbKind === 'leg').map(entry => {
    const joints = entry.theirs.joints.filter(id => placed.has(id)), own = [], theirs = [], along = [];
    for (let j = 0; j + 1 < joints.length; j++) { own.push(placed.get(joints[j + 1]).clone().sub(placed.get(joints[j]))); theirs.push(pA(joints[j + 1]).sub(pA(joints[j]))); along.push(chordOf.get(joints[j]) ?? theirs[j]); }
    return { own, donor: theirs, along };
  });
  const travel = rigB.ok && rigA.ok && rigB.hipMeasured && rigA.hipMeasured ? legTravelRatio(legStretches, size, 1e-3 * rigA.hipHeight) : size;
  // Measure vertical travel in standing body heights. Keep horizontal
  // stride on the leg ratio and articulated local translations on their own axes.
  const visibleStandHeight = m => {
    const si=standSequenceIndex(m), frame=m.Sequences[si]?.Interval?.[0];
    if (frame==null) return 0;
    const world=sampleNodeMatrices(m,frame,si);
    let low=Infinity,high=-Infinity;
    for(const [gi,g] of m.Geosets.entries()){
      if(sampleGeosetAnimation(m,gi,frame,si).alpha<.5)continue;
      const skin=skinGeoset(g,world);
      for(let i=2;i<skin.length;i+=3){low=Math.min(low,skin[i]);high=Math.max(high,skin[i]);}
    }
    return Math.max(0,high-low);
  };
  const verticalTravel = fix?.rootHeight ? visibleStandHeight(model) / visibleStandHeight(D) : 0;
  const bodyCarriers = verticalTravel > 0 && Number.isFinite(verticalTravel) ? new Set(treeA.ancestors(rigA.body, true)) : null;
  const limbCorrected = new Set(correction.keys());
  // Posture (owner, 19 Nov 2026: "A TRANSPLANT IS 100% A TRANSPLANT"): the trunk takes the donor's posture too, read
  // between landmarks, not between trunk pivots (riggers put a chest pivot anywhere: the Tauren's sits 5.8 behind its
  // root). The trunk (hips and chest joints) turns as one piece so the line from the hip centre (first leg joints) to the
  // shoulder centre (first arm joints) points as the donor's and the shoulder line follows the donor's; the neck joints
  // (head part above the head joint) turn so the neck (first neck joint to the head joint) points as the donor's. The
  // head joint keeps the donor's turn as it is (as a foot does). Places and bend points stay this model's.
  const posture = { spine: null, neck: null };
  let trunkSkin = null, seatSkin = null;
  // A model with no neck joint on a donor with one: where its head goes (`shift`, bind space before the re-pose) and how much
  // of that each neck joint and point of neck skin takes (`share`: 0 at the neck joint, 1 at the head).
  let neckBend = null;
  // This trunk over the donor's (fitTrunk): s1 its length (hip centre to shoulder centre), s2 its shoulder width.
  let trunkScale = null;
  /** The donor's trunk in this model's trunk. Frames: origin the hip centre, first axis to the shoulder centre (its length
   * scales heights and depths), second the shoulder line (its width scales widths). Each donor trunk joint is placed at its
   * donor coordinates in this model's frame and turns with the trunk. The donor's own trunk skin, read along its first
   * axis, gives each skinned trunk joint a level (the median of its vertices); this model's trunk vertices go to the joint
   * whose level span holds them, both joints within SKIN_BAND of a span's width from the line between two.
   * -> { levels: [{ id, at }], bounds, band, at(point) } or null. */
  const fitTrunk = ({ hipB, hipA, shoulderB, shoulderA, sideB, sideA, spine, trunkJoints, moves = false }) => {
    const frame = (h, s, side) => {
      const e1 = s.clone().sub(h), length = e1.length(); e1.normalize();
      const e2 = side.clone().addScaledVector(e1, -side.dot(e1)), width = e2.length(); e2.normalize();
      return { h, e1, e2, e3: e1.clone().cross(e2), length, width };
    };
    const fB = frame(hipB, shoulderB, sideB), fA = frame(hipA, shoulderA, sideA);
    const eps = 1e-3 * rigB.hipHeight, epsA = 1e-3 * rigA.hipHeight;
    if (fB.length < eps || fA.length < epsA || fB.width < eps || fA.width < epsA) return null;
    const s1 = fB.length / fA.length, s2 = fB.width / fA.width;
    // The trunk: hips and chest joints and the donor joints between the chest and the top hips joint, and between the other
    // hips joints and the top one (cross-kind r2 TW1: the Dragonspawn's waist joints carry its lower body's skin between its
    // root and its pelvis joints; left out, that skin read as the root's, and a Baron's horse body bound to the root stayed
    // up while the Dragonspawn's body fell in its Death).
    const top = rigA.parts.hips?.joints?.[0] ?? rigA.body, chain = new Set(trunkJoints);
    for (const id of trunkJoints) {
      const line = treeA.ancestors(id);
      if (!line.includes(top)) continue;
      for (const a of line) { if (keepDonor.has(a) && isDonorJoint(a) && placed.has(a)) chain.add(a); if (a === top) break; }
    }
    trunkScale = { s1, s2, axes: [fA.e1, fA.e2, fA.e3], chain, moves };
    // Levels from the donor's own skin (geosets its Stand shows).
    const stand = donorStandD >= 0 ? D.Sequences[donorStandD] : null, owners = new Map();
    const ownerOf = bone => {
      if (!owners.has(bone)) { const at = treeA.ancestors(bone, true).find(a => chain.has(a) || donorPartJoints.has(a)); owners.set(bone, at != null && chain.has(at) ? at : null); }
      return owners.get(bone);
    };
    const values = new Map();
    (D.Geosets || []).forEach((geoset, index) => {
      const alpha = (D.GeosetAnims || []).find(item => item.GeosetId === index)?.Alpha;
      if (alpha?.Keys?.length && !isGlobalTrack(alpha, D) && stand?.Interval && !sampleShows(D, alpha, stand)) return;
      const count = (geoset.Vertices?.length || 0) / 3, weights = geoset.SkinWeights, hd = weights?.length >= count * 8;
      for (let v = 0; v < count; v++) {
        const bones = hd ? [0, 1, 2, 3].filter(i => weights[v * 8 + 4 + i] > 0).map(i => weights[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
        const t = v3(geoset.Vertices.subarray(v * 3, v * 3 + 3)).sub(fA.h).dot(fA.e1) / fA.length;
        for (const o of new Set(bones.map(ownerOf).filter(o => o != null))) { if (!values.has(o)) values.set(o, []); values.get(o).push(t); }
      }
    });
    const median = list => { const s = [...list].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    const levels = [...values].filter(([, list]) => list.length >= 3).map(([id, list]) => ({ id, at: median(list) })).sort((a, b) => a.at - b.at || a.id - b.id);
    // The donor's trunk joints sit where the donor's sit in this trunk, so it bends where the donor bends, also when only one
    // of them carries skin (the Satyr's trunk skin is all on its chest, whose pivot sits at hip height: it bows from the hips;
    // its chest joint stayed at the Ghoul's own chest, half way up, and the Ghoul bowed 24 deg where the Satyr bows 61).
    // The skin is then not shared out: one skinned trunk joint, nothing to share.
    for (const id of chain) {
      const d = pA(id).sub(fA.h);
      placed.set(id, fB.h.clone().addScaledVector(fB.e1, s1 * d.dot(fA.e1)).addScaledVector(fB.e2, s2 * d.dot(fA.e2)).addScaledVector(fB.e3, s1 * d.dot(fA.e3)));
      correction.set(id, spine.clone());
    }
    if (levels.length < 2) return null;
    const bounds = levels.slice(1).map((level, i) => (levels[i].at + level.at) / 2);
    const band = levels.slice(1).map((level, i) => SKIN_BAND * (level.at - levels[i].at));
    const at = point => point.clone().sub(fB.h).dot(fB.e1) / fB.length;
    const result = { levels, bounds, band, chain, at };
    if (fix?.keepTorso) {
      // When both torsos already have skin on every corresponding bend, the
      // recipient's weights describe its joints and seams. Cutting its chest
      // into new height bands would put one rigid patch on different drivers.
      const represented = new Set(), authored = new Set();
      for (const [bone, vertices] of ownVertexCount) {
        if (vertices < 3) continue;
        const host = treeB.ancestors(bone, true).find(partJoint);
        const role = ownPartOf.get(host);
        if (role !== 'hips' && role !== 'chest') continue;
        const joint = jointTarget.get(host), target = targetOf(bone).donor;
        if (joint == null || target == null || pairedOwn.get(joint) !== host || ownerOf(target) !== joint) continue;
        represented.add(joint);
        authored.add(bone);
      }
      if (!levels.every(level => represented.has(level.id))) authored.clear();
      result.authored = authored;
    }
    if (fix?.sewnTorso) {
      result.authored = new Set();
      // Two independently hinged torso surfaces may meet at the same height.
      // A height cut is a candidate for correction only if the recipient already
      // has a skinned counterpart for both hinges.
      if (levels.length !== 2 || treeA.parentOf(levels[0].id) == null ||
          treeA.parentOf(levels[0].id) !== treeA.parentOf(levels[1].id)) return result;
      const candidates = new Map(), represented = new Set();
      for (const [bone, vertices] of ownVertexCount) {
        if (vertices < 3) continue;
        const host = treeB.ancestors(bone, true).find(partJoint), role = ownPartOf.get(host);
        if (role !== 'hips' && role !== 'chest') continue;
        const joint = jointTarget.get(host), target = targetOf(bone).donor;
        if (target == null || !levels.some(level => level.id === joint) || pairedOwn.get(joint) !== host || ownerOf(target) !== joint) continue;
        represented.add(joint);
        if (target === joint) candidates.set(bone, joint);
      }
      if (represented.size === 2 && candidates.size) {
        result.candidates = candidates;
        result.toDonor = point => {
          const delta = point.clone().sub(fB.h);
          return fA.h.clone().addScaledVector(fA.e1, delta.dot(fB.e1) / s1)
            .addScaledVector(fA.e2, delta.dot(fB.e2) / s2).addScaledVector(fA.e3, delta.dot(fB.e3) / s1);
        };
      }
    }
    return result;
  };
  if (rigA.ok && rigB.ok) {
    const at = (list, from) => list.length ? list.map(from).reduce((a, b) => a.add(b), new Vector3()).divideScalar(list.length) : null;
    const rootsOf = kind => Object.values(rigA.parts).filter(part => part.limbKind === kind && !lowerFringe.has(part.key) && placed.has(part.joints[0])).map(part => part.joints[0]);
    const legRoots = selectedFront ? frontBody.legs.map(p => p.joints[0]) : rootsOf('leg'), armRoots = rootsOf('arm');
    const trunkJoints = ['hips', 'chest'].flatMap(key => rigA.parts[key]?.joints || []).filter(id => placed.has(id)), headJoints = (rigA.parts.head?.joints || []).filter(id => placed.has(id));
    const headAt = rigA.parts.head?.marker != null && placed.has(rigA.parts.head.marker) ? rigA.parts.head.marker : null;
    const hipB = at(legRoots, id => placed.get(id).clone()) ?? (placed.has(rigA.body) ? placed.get(rigA.body).clone() : null), hipA = at(legRoots, pA) ?? pA(rigA.body);
    const shoulderB = at(armRoots, id => placed.get(id).clone()), shoulderA = at(armRoots, pA);
    const sideOf = from => rigA.parts.armL && rigA.parts.armR && placed.has(rigA.parts.armL.joints[0]) && placed.has(rigA.parts.armR.joints[0]) ? from(rigA.parts.armL.joints[0]).clone().sub(from(rigA.parts.armR.joints[0])) : null;
    const angle = q => 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI;
    // The upper end of the trunk line: the shoulders; a body with no arms, its head joint.
    const topB = shoulderB ?? (headAt != null ? placed.get(headAt) : null), topA = shoulderA ?? (headAt != null ? pA(headAt) : null);
    // Auto fix `trunk`: a model with no legs whose hip-to-shoulder line is next to nothing (the donor's hips land level
    // with its shoulders: the Dullahan's line is 4% of its height) has no trunk line to turn onto the donor's; turned, its
    // whole body tipped 81 deg. It keeps its own trunk, as a donor with no legs or arms already does. A model on legs is
    // left alone whatever its line (the Clanrat's is 5% of a height its raised weapon and tail stretch; the owner graded it 9).
    let twoLegged = bipeds;
    if (fix?.trunk && bipeds && hipB && topB) {
      const height = standingHeight(model, rigB);
      fixed.trunkLine = height > 0 ? topB.distanceTo(hipB) / height : null;
      if (fixed.trunkLine != null && fixed.trunkLine < TRUNK_LINE_SHARE && count(rigB, 'leg') < 2) { twoLegged = false; fixed.trunk = true; }
    }
    // A four-legged donor whose arms hang from no chest (forelimbs or wings read as arms on the body itself: the dragons,
    // the spiders) on as many legs reads its trunk between its leg pairs (below), not from the hip centre of four legs to
    // those arms: there a Spirit Pig on the Bronze Dragon Whelp leant 35 deg off it and a Knight on the Green Dragon 53.
    const legRoot = key => rigA.parts[key]?.joints?.[0], pairs = [['legL', 'legR'], ['legL2', 'legR2']].map(keys => keys.map(legRoot));
    // So does any four-legged donor taken by a winged model with no two arms (cross-kind r2 WG2): the donor's shoulders have
    // nothing to sit on here, and a Bronze Dragon Whelp (wings, no arms) on the Dragonspawn leant 57-70 deg off its back. A
    // model with neither keeps the shoulder line (WG2b): its head follows the donor's head on an upper body it lacks (U), and
    // along the leg pairs a Grizzly Bear's head pointed 126 deg away from the Crypt Fiend's.
    // And a rider on a four-legged mount taken by a rider on one (cross-kind r2 RR1): each mount's back is the line between
    // its leg pairs; from the hip centre to the rider's shoulders, the whole of both bodies tipped to seat the riders alike
    // (the Chaos Warlord on the Khorne Knight: the demon horse's back 21 deg off the knight's horse, the rider 12); the rider
    // then takes the donor rider's lean on its own (below).
    const riders = mountedPair;
    // RR1 reads the rider's lean separately from the line through the mount.
    const leanRider = () => {
      const chestIds = (rigA.parts.chest?.joints || []).filter(id => placed.has(id));
      if (!chestIds.length || !shoulderB || !shoulderA || !sideOf(pA)) return;
      const leanB = shoulderB.clone().sub(placed.get(chestIds[0])), leanA = shoulderA.clone().sub(pA(chestIds[0]));
      if (leanB.length() <= 1e-3 * rigB.hipHeight || leanA.length() <= 1e-3 * rigA.hipHeight) return;
      const lean = alignFrames(leanB, leanA, sideOf(id => placed.get(id)), sideOf(pA));
      for (const id of chestIds) correction.set(id, lean.clone());
    };
    const fourContacts = ['L','R'].every(side => gaitSources.has('arm'+side) && gaitSources.has('leg'+side));
    const byLegPairs = (!whole.reason || fourContacts) && count(rigA, 'leg') === 4 && (lowerBodyOnly || !twoLegged || (rigA.parts.armL && rigA.parts.armR && rigB.parts.armL && rigB.parts.armR && [rigA,rigB].every(r=>Object.values(r.parts).filter(p=>p.limbKind==='arm').every(p=>p.joints.some(j=>/claw/i.test((r===rigA?D:model).Nodes[j]?.Name))))) || !rigA.parts.chest?.joints?.length || count(rigB, 'arm') < 2 && count(rigB, 'wing') >= 2 || riders) && pairs.flat().every(id => id != null && placed.has(id)) && trunkJoints.length > 0;
    if (twoLegged && !riderSeat && !lowerBodyOnly && !byLegPairs && trunkJoints.length && hipB && topB && topA && topB.distanceTo(hipB) > 1e-3 * rigB.hipHeight) {
      const fitSpine = alignFrames((surfaceB?.head ?? topB).clone().sub(hipB), (surfaceA?.head ?? topA).clone().sub(hipA), sideOf(id => placed.get(id)), sideOf(pA));
      const spine = useLandmarks ? bounded(fitSpine) : fitSpine;
      for (const id of trunkJoints) correction.set(id, spine.clone());
      // Keep head on body (headOnBody, owner 5 Dec 2026, ticked by default in the window): a head with no donor neck joint
      // to fit it keeps the angle it has on its chest in this model's own standing pose, and moves from there as the donor's
      // moves from its own. Left out, it stayed at the donor's angle while the trunk leaned to this model's, so it nodded by
      // the lean (Dire Rifleman on the Footman: 11 deg, beard in the robe); turned with the trunk alone, it lost the angle
      // the model holds it at (the Murloc's head came up 35 deg).
      if (fix?.headOnBody && headAt != null && headJoints.length === 1) {
        const ownChest = pairedOwn.get(rigA.parts.chest?.marker) ?? rigB.parts.chest?.marker, ownHead = pairedOwn.get(headAt) ?? rigB.parts.head?.marker;
        const turnAt = (m, rig, id) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(sampleNodeMatrices(m, rig.reference.frame, rig.reference.sequence).get(id) ?? new Matrix4()));
        const onChest = (m, rig, chest, head) => chest != null && head != null && rig.reference ? turnAt(m, rig, chest).invert().multiply(turnAt(m, rig, head)) : new Quaternion();
        correction.set(headAt, onChest(D, rigA, rigA.parts.chest?.marker, headAt).invert().multiply(spine).multiply(onChest(model, rigB, ownChest, ownHead)));
        fixed.headOnBody = true;
      }
      posture.spine = angle(spine);
      // Bend where the donor bends (v2 item 4, "trunk included"): the donor's trunk joints (hips, chest and the joints
      // between them) sit in this model's trunk where they sit in the donor's, measured on the trunk itself (hip centre to
      // shoulder centre, shoulder width), and this model's trunk skin is shared between them where the donor's own skin
      // is (`trunkSkin`, used by the skin below). Needs legs and two arms; else the trunk keeps this model's joints.
      // Trunk moves by the trunk map (K1) only where the legs pair: on another number of legs the donor's legs are not this
      // model's, its hip centre is the donor's offsets, and the Chaos Dragon's rider moves flung a Magnataur's skin apart.
      // And only for a donor read as two creatures (a rider with its mount, cross-kind r2 HG1): a one-creature biped keeps the
      // travel ratio the humanoid rounds were measured on; on the trunk map the Orc Shaman's and the Mountain King's arms went
      // into their bodies under the Forest Troll Shadow Priest and the Graveguard.
      const sideB = sideOf(id => placed.get(id)), sideA = sideOf(pA);
      if (legRoots.length && shoulderB && sideB && sideA) trunkSkin = fitTrunk({ hipB, hipA, shoulderB, shoulderA, sideB, sideA, spine, trunkJoints, moves: legRoots.length === 2 && !whole.reason && rigA.actors?.length > 1 });
    }
    // A winged donor with no arms (its forelimbs are its wings: the Zombie Dragon) standing on as many legs as this model:
    // its trunk line runs from the hip centre to the wing roots, this model's from its hip centre to its own shoulders
    // (both where the forelimbs start), so the trunk takes the donor's posture as above. A Ghoul on the Zombie Dragon kept
    // its own upright trunk on the dragon's legs, 58 deg off the dragon's level body.
    const wingL = rigA.parts.wingL?.joints?.[0], wingR = rigA.parts.wingR?.joints?.[0], ownArmL = rigB.parts.armL?.joints?.[0], ownArmR = rigB.parts.armR?.joints?.[0];
    if (!twoLegged && !whole.reason && count(rigA, 'arm') === 0 && legRoots.length >= 2 && wingL != null && wingR != null && ownArmL != null && ownArmR != null && trunkJoints.length && hipB) {
      const wingsA = pA(wingL).add(pA(wingR)).multiplyScalar(0.5), armsB = pB(ownArmL).add(pB(ownArmR)).multiplyScalar(0.5);
      const acrossA = pA(wingL).sub(pA(wingR)), acrossB = pB(ownArmL).sub(pB(ownArmR));
      if (armsB.distanceTo(hipB) > 1e-3 * rigB.hipHeight) {
        const spine = alignFrames(armsB.clone().sub(hipB), wingsA.clone().sub(hipA), acrossB, acrossA);
        for (const id of trunkJoints) correction.set(id, spine.clone());
        posture.spine = angle(spine);
        trunkSkin = fitTrunk({ hipB, hipA, shoulderB: armsB, shoulderA: wingsA, sideB: acrossB, sideA: acrossA, spine, trunkJoints, moves: legRoots.length === 2 });
      }
    }
    // A donor on two pairs of legs with no two arms (a wolf, a horse read alone) taken by a model on two pairs: its trunk
    // line runs from one pair's centre (legL, legR) to the other's (legL2, legR2), read on the same donor joints in both
    // bodies, so the trunk takes the donor's posture and the donor's trunk joints sit along this trunk where they sit along
    // the donor's (fitTrunk). Paired by order, the Dire Wolf's two hips joints both sat on the Brown Wolf's centre joint
    // and its back stood 11 deg off the Dire Wolf's.
    if (byLegPairs && posture.spine == null) {
      const centre = (ids, from) => from(ids[0]).clone().add(from(ids[1])).multiplyScalar(0.5);
      const [backB, frontB] = pairs.map(ids => centre(ids, id => placed.get(id))), [backA, frontA] = pairs.map(ids => centre(ids, pA));
      const acrossB = placed.get(pairs[0][0]).clone().sub(placed.get(pairs[0][1])), acrossA = pA(pairs[0][0]).sub(pA(pairs[0][1]));
      if (frontB.distanceTo(backB) > 1e-3 * rigB.hipHeight && frontA.distanceTo(backA) > 1e-3 * rigA.hipHeight) {
        const spine = alignFrames(frontB.clone().sub(backB), frontA.clone().sub(backA), acrossB, acrossA);
        for (const id of trunkJoints) correction.set(id, spine.clone());
        posture.spine = angle(spine);
        // Fit the mount spine between its legs. The seated pelvis and chest
        // must stay on the recipient rider, whose shoulders determine its lean.
        if (fix?.saddleDriver && riders && rigA.parts.chest && rigB.parts.chest) {
          // The seat is the mount branch from which the rider spine emerges.
          // Material carried by the corresponding native seat uses that branch.
          const seat = (rig,tree) => {
            const path=tree.ancestors(rig.parts.chest.joints[0]);
            const at=path.findIndex(j=>rig.parts.hips.joints.includes(j));
            return at<0 ? null : {carrier:path[Math.max(0,at-1)],support:path[at]};
          };
          const a=seat(rigA,treeA), b=seat(rigB,treeB);
          if(a && b && keepDonor.has(a.carrier))seatSkin={joint:a.carrier,own:b.support};
        }
        const mountTrunk = riders ? trunkJoints.filter(id => rigA.parts.hips.joints.includes(id)) : trunkJoints;
        trunkSkin = fitTrunk({ hipB: backB, hipA: backA, shoulderB: frontB, shoulderA: frontA, sideB: acrossB, sideA: acrossA, spine, trunkJoints: mountTrunk, moves: true });
        // When hands take the donor's forepaws, the receiver's neck bends with
        // the trunk. Seat its skull relative to the forelegs in the same frame
        // as the donor's single head handle. Its own upright offset can rotate
        // the skull below its shoulders, even with all four feet on the ground.
        if (fourContacts && headJoints.length === 1 && pairedOwn.has(headAt)) {
          const scale = backB.distanceTo(frontB) / backA.distanceTo(frontA);
          const offset = pA(headAt).sub(frontA).multiplyScalar(scale).applyQuaternion(inv(spine));
          const shift = frontB.clone().add(offset).sub(placed.get(headAt));
          neckBend = { shift, of: new Map([[headAt, 1]]), extra: () => 0 };
        }
        if (riders) leanRider();
      }
    }
    if (riderSeat) leanRider();
    // The neck, for every donor with a neck joint (a snake's too: it needs no trunk line).
    const neckJoints = headAt != null ? headJoints.slice(0, headJoints.indexOf(headAt)) : [];
    const chestAt = rigA.parts.chest?.marker, ownChest = chestAt != null ? pairedOwn.get(chestAt) : null, ownHead = headAt != null ? pairedOwn.get(headAt) : null;
    // A model with no neck joint on a donor with one (humanoid r3, orchestrator 20 Nov 2026 by the owner's "a transplant is
    // 100% the donor"): the head sits where the donor's sits from its chest (the Gnoll's juts forward and down, 45 deg off
    // its chest; it stayed over the model's chest, 36-50 deg off). The head goes along the donor's chest-to-head line at
    // this model's own distance from its chest; the neck turns with the chest and its skin follows the head by its share of
    // the way from the neck joint up to the head, so it stretches to the head; the head keeps its own turn (as before).
    // A model whose neck is much shorter than the donor's (humanoid r4, orchestrator 20 Nov 2026): its neck run (first neck
    // joint to head) over its chest-to-head distance is under SHORT_NECK of the donor's, so turning its short neck to the
    // donor's neck leaves the head over its own chest (Daemonette and HD Footman on the Gnoll: 39-46 deg off). Its head goes
    // where the donor's head sits from its chest, as for a model with no neck.
    const neckShare = (p, chest, neck0, head) => { const whole = p(head).distanceTo(p(chest)); return whole > 1e-9 ? p(head).distanceTo(p(neck0)) / whole : 1; };
    const ownNeck0 = rigB.parts.head?.marker != null && (rigB.parts.head.joints || []).indexOf(rigB.parts.head.marker) > 0 ? rigB.parts.head.joints[0] : null;
    const shortNeck = posture.spine != null && neckJoints.length && ownChest != null && ownHead != null && ownNeck0 != null && placed.has(chestAt)
      && neckShare(pB, ownChest, ownNeck0, ownHead) < SHORT_NECK * neckShare(pA, chestAt, neckJoints[0], headAt);
    const neckless = posture.spine != null && neckJoints.length && ownChest != null && ownHead != null && placed.has(chestAt) && (!neckJoints.some(id => pairedOwn.has(id)) || shortNeck);
    if (neckless) {
      const turn = correction.get(chestAt) ?? new Quaternion(), from = placed.get(chestAt), head = placed.get(headAt);
      const toward = pA(headAt).sub(pA(chestAt)), length = head.distanceTo(from);
      if (toward.length() > 1e-3 * rigA.hipHeight && length > 1e-3 * rigB.hipHeight) {
        // The donor's chest > neck > head, scaled to this distance, in this model's bind (before the re-pose turns it).
        const scale = length / toward.length(), like = id => from.clone().add(pA(id).sub(pA(chestAt)).multiplyScalar(scale).applyQuaternion(inv(turn)));
        const start = pB(ownChest), axis = pB(ownHead).sub(start), span = axis.lengthSq();
        const along = p => span > 1e-12 ? p.clone().sub(start).dot(axis) / span : 1, base = along(placed.get(neckJoints[0]));
        const share = p => base < 1 - 1e-6 ? Math.min(1, Math.max(0, (along(p) - base) / (1 - base))) : 1;
        // The skin that stretches to the head: on the neck joints and on the joints the neck hangs from (the chest), near the
        // line (full within the neck run's reach, none from twice that: the shoulders; neck skin with no reach set: all of
        // it), so the neck stretches over its rings instead of tearing at the first.
        const run = runs.find(r => r.q === headAt && r.joints.includes(neckJoints[0])), radius = run?.radius ?? null;
        const near = p => { const t = Math.min(1, Math.max(0, along(p))); return radius > 0 ? Math.min(1, Math.max(0, 2 - p.distanceTo(start.clone().addScaledVector(axis, t)) / radius)) : null; };
        const neck = new Set(neckJoints), above = new Set(treeA.ancestors(neckJoints[0]));
        // How far a point bound to a donor joint goes beyond what that joint's pivot takes.
        const extra = (id, p) => neck.has(id) ? share(p) * (near(p) ?? 1) : above.has(id) && radius > 0 ? share(p) * near(p) : 0;
        neckBend = { shift: like(headAt).sub(head), extra, of: new Map([...neckJoints.map(id => [id, 0]), [headAt, 1]]) };
        // The neck joints sit where the donor's sit on that line (so the head swings about them as the donor's does: left on
        // this model's line, the head's swings in the Ghoul's Death went 13-27 deg astray) and turn with the chest, so the
        // chest and its skin stay as they were.
        for (const id of neckJoints) { placed.set(id, like(id)); correction.set(id, turn.clone()); }
        posture.neck = toward.angleTo(head.clone().sub(from).applyQuaternion(turn)) * 180 / Math.PI;
      }
    }
    if (!neckBend && neckJoints.length && placed.get(headAt).distanceTo(placed.get(neckJoints[0])) > 1e-3 * rigB.hipHeight) {
      const neck = alignFrames(placed.get(headAt).clone().sub(placed.get(neckJoints[0])), pA(headAt).sub(pA(neckJoints[0])), sideOf(id => placed.get(id)), sideOf(pA));
      // A backwards bind neck can already be folded into the authored pose.
      // Rotating it past a right angle again winds the joined collar around the
      // chest. Keep that seam in its chest frame and let the donor keys bend it.
      const chestTurn = correction.get(chestAt) ?? new Quaternion();
      if (neck.angleTo(chestTurn) > Math.PI/2 || angle(neck) > 90) {
        neck.copy(chestTurn);
        correction.set(headAt,chestTurn.clone());
      }
      for (const id of neckJoints) correction.set(id, neck.clone());
      posture.neck = angle(neck);
    }
  }
  // Identical four-leg joint layouts can have very different shell and belly
  // shapes. Keep the authored hinge positions where the paired trunk (including
  // its parent links) already exists instead of projecting it between the feet.
  const sameSupports = limbEntries.filter(e => e.own.limbKind === 'leg');
  const sharedHinges = new Set();
  if (!mountedPair && sameSupports.length === 4 && sameSupports.every(({own,theirs}) =>
      treeB.parentOf(own.joints[0]) !== rigB.body && treeA.parentOf(theirs.joints[0]) !== rigA.body &&
      own.joints.length === theirs.joints.length && own.joints.every((id,i) => ownById.get(id).Name === donorById.get(theirs.joints[i]).Name))) {
    for (const [joint, own] of pairedOwn) {
      const parent = treeA.parentOf(joint), nativeParent = treeB.parentOf(own);
      if (parent == null ? nativeParent != null : pairedOwn.get(parent) !== nativeParent) continue;
      sharedHinges.add(joint);
      placed.set(joint, pB(own));
    }
  }
  const trunkJoint = id => { const key = partOfDonor.get(id); return key != null && rigA.parts[key]?.kind === 'trunk'; };
  const correctionOf = id => {
    if (correction.has(id)) return correction.get(id);
    if (id == null || trunkJoint(id)) return new Quaternion();
    const parent = treeA.parentOf(id), value = parent == null || dropped.has(parent) ? new Quaternion() : correctionOf(parent).clone();
    correction.set(id, value);
    return value;
  };
  for (const id of byDepth) if (!isDonorJoint(id) && !placed.has(id)) {
    const parent = donorParent(id);
    if (parent?.own != null) placed.set(id, placeFrom(pB(parent.own), parent.from, id));
    else if (parent?.donor != null) placed.set(id, placeFrom(placed.get(parent.donor), parent.donor, id, correctionOf(parent.donor)));
    else placed.set(id, groundB.clone().add(pA(id).sub(groundA).multiplyScalar(size)));
  }

  // ------------------------------------------------------------ the new model
  const M = structuredClone({ ...model, Nodes: undefined });
  delete M.Nodes;
  const ownKeep = new Set([...fabric.keys(), ...secondary.keys(), ...keptOwn, ...ownNodes.filter(n => keptExtra(n.ObjectId) || outsideKept.has(n.ObjectId)).map(n => n.ObjectId)]);
  // The model's own effects and collision shapes stay; its attachments are replaced by the donor's;
  // its events stay only when the donor's are not taken.
  for (const node of ownNodes) {
    if ((model.CollisionShapes || []).includes(node) || EFFECT_KEYS.some(k => (model[k] || []).includes(node))) ownKeep.add(node.ObjectId);
    if (!events && (model.EventObjects || []).includes(node)) ownKeep.add(node.ObjectId);
  }
  const ownParent = id => {
    if (fabric.has(id)) return fabric.get(id).root ? newId(fabric.get(id).host) : treeB.parentOf(id);
    if (secondary.get(id)?.panelParent!=null) return secondary.get(id).panelParent;
    if (secondary.get(id)?.collar) return newId(rigA.parts.chest.marker);
    let parent = treeB.parentOf(id);
    while (parent != null && !ownKeep.has(parent)) {
      if (partJoint(parent) || jointTarget.has(parent) || twin.has(parent) || rideOf.has(parent) || extraMatch.has(parent)) { const target = targetOf(parent); return target.own != null ? target.own : newId(target.donor); }
      parent = treeB.parentOf(parent);
    }
    return parent;
  };
  const collections = Object.fromEntries(NODE_KEYS.map(key => [key, []]));
  const ownRef = rigB.ok ? sampleNodeMatrices(model, rigB.reference.frame, rigB.reference.sequence) : new Map();
  const refLocal = node => {
    const sequence = model.Sequences?.[rigB.reference.sequence], options = { interval: sequence?.Interval, globalSequences: model.GlobalSequences };
    if (!sequence?.Interval) return null;
    return { Translation: sampleTrack(node.Translation, rigB.reference.frame, { ...options, fallback: [0, 0, 0] }), Rotation: sampleTrack(node.Rotation, rigB.reference.frame, { ...options, fallback: [0, 0, 0, 1], quaternion: true }), Scaling: sampleTrack(node.Scaling, rigB.reference.frame, { ...options, fallback: [1, 1, 1] }) };
  };
  const newSequences = structuredClone(D.Sequences || []).filter(s => s.Interval);
  for (const sequence of newSequences) sequence.MoveSpeed = (Number(sequence.MoveSpeed) || 0) * travel;
  // A track holding one value in every animation (a joint kept still, a constant correction).
  // One key per distinct start, in time order (an HD donor lists its animations out of time order, two on one interval).
  const starts = [...new Set(newSequences.filter(keyable).map(sequence => sequence.Interval[0]))].sort((a, b) => a - b);
  const constantTrack = (value, template) => ({ LineType: 0, GlobalSeqId: null, Keys: starts.map(frame => ({ Frame: frame, Vector: like(template ?? new Float32Array(value.length), value) })) });
  const isDefault = (property, value) => property === 'Rotation' ? near(new Quaternion().fromArray(value).normalize(), 1e-7) : property === 'Scaling' ? value.every(v => Math.abs(v - 1) < 1e-7) : value.every(v => Math.abs(v) < 1e-7);
  const surfaceTracks = secondaryMotion(model,D,treeA,secondary,rigA.reference,size);
  for (const [id,match] of fabric) surfaceTracks.set(id,match.tracks);
  for (const node of ownNodes) {
    if (!ownKeep.has(node.ObjectId)) continue;
    const copy = structuredClone(node), key = NODE_KEYS.find(k => (model[k] || []).includes(node));
    copy.Parent = ownParent(node.ObjectId) ?? null;
    copy.PivotPoint = new Float32Array(nodePivot(model, node, node.ObjectId));
    if (seatJoints.has(node.ObjectId)) {
      if (node.ObjectId === seatRoot) copy.Parent = newId(rigA.body);
      refitTracks(ownTimedTracks([copy]), model.Sequences, model.GlobalSequences, newSequences, ownStand, true);
    } else if (surfaceTracks.has(node.ObjectId)) {
      for (const property of ['Translation','Rotation','Scaling']) delete copy[property];
      Object.assign(copy,surfaceTracks.get(node.ObjectId));
    } else if (JOINT_KEYS.includes(key) && !keptOwn.has(node.ObjectId)) {
      // Kept still where the model's own reference pose holds it; a global-sequence track keeps moving.
      const local = refLocal(node);
      for (const property of ['Translation', 'Rotation', 'Scaling']) {
        if (copy[property]?.Keys && isGlobalTrack(copy[property], model)) continue;
        const value = local?.[property];
        if (value && !isDefault(property, value)) copy[property] = constantTrack(value, node[property]?.Keys?.[0]?.Vector);
        else delete copy[property];
      }
    } else if (keptOwn.has(node.ObjectId)) {
      for (const property of ['Translation', 'Rotation', 'Scaling']) if (!(copy[property]?.Keys && isGlobalTrack(copy[property], model))) delete copy[property];
    }
    collections[key].push(copy);
  }
  // Donor nodes: new ids, fitted pivots, corrected keys.
  // The donor's global sequences that its kept nodes use, appended after the model's own.
  M.GlobalSequences ||= [];
  const globalMap = new Map();
  const globalShift = track => {
    if (!track || track.GlobalSeqId == null || track.GlobalSeqId === -1) return;
    if (!(D.GlobalSequences?.[track.GlobalSeqId] > 0)) { track.GlobalSeqId = NO_LENGTH; return; }
    if (!globalMap.has(track.GlobalSeqId)) globalMap.set(track.GlobalSeqId, M.GlobalSequences.push(D.GlobalSequences[track.GlobalSeqId]) - 1);
    track.GlobalSeqId = globalMap.get(track.GlobalSeqId);
  };
  for (const {tracks,clock} of fabric.values()) if (clock != null)
    for (const track of Object.values(tracks)) globalShift(track);
  // A donor weapon attachment hangs from the bone that carries the weapon, where the model's own one of the
  // same name (else its only one) sits on the weapon. Riding the donor's weapon bone, it is re-placed with the
  // weapon's skin after the keys are made (`weaponMoves`).
  const weaponMoves = [];
  const placeWeaponPoint = copy => {
    const plain = name => String(name).replace(/\s+/g, '').toLowerCase();
    const mine = ownWeaponPoints.find(point => plain(point.Name) === plain(copy.Name)) ?? (ownWeaponPoints.length === 1 ? ownWeaponPoints[0] : null);
    const top = mine?.Parent != null ? (detachedWeapons.has(mine.Parent) ? mine.Parent : extraOf(mine.Parent)) : null;
    const via = mine ? rideOf.get(mine.Parent) ?? treeB.ancestors(mine.ObjectId).find(partJoint) ?? null : weaponVia;
    if (top != null && keepSet.has(top)) { copy.Parent = top; copy.PivotPoint = new Float32Array(nodePivot(model, mine, mine.ObjectId)); return; }
    const onWeapon = mine ? top != null && weaponExtras.has(top) : weaponExtras.size > 0;
    if (onWeapon && weaponRides) { copy.Parent = newId(donorWeapon); if (!mine || via == null) return; }
    else if (mine && via != null) copy.Parent = skinTarget(via);
    else return;
    const back = safeInverse(ownRef.get(via) || new Matrix4());
    if (!back) return;
    const p = v3(nodePivot(model, mine, mine.ObjectId)).applyMatrix4(ownRef.get(mine.ObjectId) || new Matrix4()).applyMatrix4(back);
    copy.PivotPoint = new Float32Array(p.toArray());
    delete copy.Translation; delete copy.Rotation; delete copy.Scaling;
    if (copy.Parent === newId(donorWeapon) && skinTarget(via) !== copy.Parent) weaponMoves.push([copy, skinTarget(via)]);
  };
  // A quadruped can slide its front leg roots much farther than the collarbone
  // of the recipient can carry an upper arm. Measure its actual shoulder travel
  // relative to its chest through the recipient's living poses.
  const socketTravel = new Map();
  if (fourSupports || fix?.extraMotion) {
    const shoulders = limbEntries.filter(e => e.own.limbKind === 'arm').map(({own, theirs}) => {
      const shoulder = own.joints.length > 3 ? own.joints.at(-3) : own.joints[0];
      return { shoulder, chest: own.anchor, root: theirs.joints[0], reach: 0 };
    }).filter(s => s.chest != null && donorById.get(s.root)?.Translation?.Keys?.length);
    if (shoulders.length) for (const [si, sequence] of model.Sequences.entries()) {
      if (!/^(stand|walk|attack|spell)/i.test(sequence.Name) || !sequence.Interval) continue;
      const [start, end] = sequence.Interval, times = new Set([start, end]);
      for (const s of shoulders) for (const id of treeB.ancestors(s.shoulder, true)) {
        if (id === s.chest) break;
        for (const property of ['Translation', 'Rotation', 'Scaling']) for (const k of ownById.get(id)[property]?.Keys || []) {
          if (k.Frame > start && k.Frame < end) times.add(k.Frame);
        }
      }
      const sorted = [...times].sort((a,b) => a-b);
      for (let n = 1; n < sorted.length; n++) times.add(Math.round((sorted[n] + sorted[n-1]) / 2));
      for (const time of times) {
        const world = sampleNodeMatrices(model,time,si);
        for (const s of shoulders) {
          const back = safeInverse(world.get(s.chest));
          if (back) s.reach = Math.max(s.reach, pB(s.shoulder).applyMatrix4(world.get(s.shoulder)).applyMatrix4(back).distanceTo(pB(s.shoulder)));
        }
      }
    }
    for (const s of shoulders) socketTravel.set(s.root, s.reach);
  }
  const importer = emitters ? createResourceImporter(D, M, { reuseTextures: 'fingerprint' }) : null;
  for (const id of byDepth) {
    const node = donorById.get(id), copy = structuredClone(node), key = NODE_KEYS.find(k => (D[k] || []).includes(node));
    copy.ObjectId = newId(id);
    const parent = donorParent(id);
    copy.Parent = riderSeat && id === riderChest ? seatRoot : parent == null ? null : parent.own != null ? parent.own : newId(parent.donor);
    copy.PivotPoint = new Float32Array(placed.get(id).toArray());
    if (key === 'Bones') { copy.GeosetId = null; copy.GeosetAnimId = null; }
    visitTracks(copy, globalShift, { event: globalShift });
    // A track on a global sequence of no length never plays: it holds its first key.
    visitTracks(copy, (track, { owner, property }) => {
      if (track.GlobalSeqId !== NO_LENGTH) return;
      if (track.Keys.length && !Array.isArray(owner)) owner[property] = constantTrack(Array.from(track.Keys[0].Vector), track.Keys[0].Vector);
      else track.GlobalSeqId = null;
    });
    if (copy.GlobalSeqId === NO_LENGTH) copy.GlobalSeqId = null;
    // Where the donor hides its weapon by scaling it to nothing, the weapon keeps its reference size (in the hand).
    if (decollapse.has(id) && copy.Scaling?.Keys) {
      const rest = decollapse.get(id);
      for (const k of copy.Scaling.Keys) if (collapsed(k.Vector)) {
        k.Vector = like(k.Vector, rest);
        if (k.InTan) k.InTan = like(k.Vector, copy.Scaling.LineType === 3 ? rest : [0, 0, 0]);
        if (k.OutTan) k.OutTan = like(k.Vector, copy.Scaling.LineType === 3 ? rest : [0, 0, 0]);
      }
    }
    // Start with the donor rotation keys and a posed bind basis for the existing motion and equipment fits.
    // At export, move the bind correction into the keys if the stored donor pose is off or eased.
    // Translation: scaled to this model. Inside a transplanted limb a joint's move is scaled by its own stretch (this
    // model's length over the donor's), so the stretch keeps pointing as the donor's does; elsewhere by the travel ratio.
    const parentId = parent?.donor;
    // (A limb, or the neck and head: so the neck too keeps pointing as the donor's when its head moves.)
    const sameLimb = parentId != null && partOfDonor.has(id) && partOfDonor.get(id) === partOfDonor.get(parentId) && (!trunkJoint(id) || partOfDonor.get(id) === 'head');
    // An arm's first joint on a trunk joint (a shoulder; legs carry the body's travel, tails and cloth hang): its move is
    // scaled by the travel ratio held within the trunk's own ratios (fitTrunk: trunk length and shoulder width, this model's
    // over the donor's), so a shrug moves it as far for this trunk as the donor's. The Kobold pulls its right shoulder in by
    // 7.4 in Stand -1; at the travel ratio, 2.5, the Forest Troll's (trunk ratios 1.0-1.5) went in 18.2 and its shoulder
    // line turned 13 deg, 36 in Attack - 2.
    const rootOnTrunk = trunkScale && count(rigA, 'leg') === 2 && parentId != null && rigA.parts[partOfDonor.get(id)]?.limbKind === 'arm' && trunkJoint(parentId);
    const lengthA = sameLimb ? pA(id).distanceTo(pA(parentId)) : 0;
    // A thing the donor holds (a joint of no part, not twinning one, whose nearest part joint above it, or joint twinning one,
    // is an arm's: a club in the hand, also on the Ogre's off-hand twin arm) moves by that arm's stretch (this model's arm
    // length over the donor's), as the hand holding it does (humanoid r4: at the leg-travel ratio, 1.2 for an arm ratio
    // of 0.79, the Murloc threw the LowPolyWorks Ogre's club 3.3 of its heights where the Ogre's lands 1.9 of its own;
    // at the body ratio, 1.42 for an arm ratio of 1.13, the Headhunter's spear, slid down its hand in Attack Range, went 0.25 heights under the
    // ground in a Graveguard's and an Archer's hands).
    const heldArm = partOrTwin(id) == null ? heldBy(id) : null;
    const armJoints = heldArm != null ? (rigA.parts[heldArm].joints || []).filter(j => placed.has(j)) : [];
    const armA = armJoints.reduce((sum, j, i) => i ? sum + pA(j).distanceTo(pA(armJoints[i - 1])) : 0, 0), armB = armJoints.reduce((sum, j, i) => i ? sum + placed.get(j).distanceTo(placed.get(armJoints[i - 1])) : 0, 0);
    const held = heldArm == null ? null : armA > 1e-6 ? armB / armA : size;
    const sharedLength = sharedHinges.has(id) && sharedHinges.has(parentId) ? pA(id).distanceTo(pA(parentId)) : 0;
    const scale = sharedLength > 1e-6 ? placed.get(id).distanceTo(placed.get(parentId)) / sharedLength
      : sameLimb && lengthA > 1e-6 ? placed.get(id).distanceTo(placed.get(parentId)) / lengthA
      : rootOnTrunk ? Math.min(Math.max(travel, Math.min(trunkScale.s1, trunkScale.s2)), Math.max(trunkScale.s1, trunkScale.s2)) : held != null ? held : travel;
    // A trunk joint the donor's trunk was fitted into this trunk with (fitTrunk), below the top hips joint (which carries
    // the body's travel) and under another such joint: its move is mapped as its place was, the donor's trunk frame
    // scaled (length and depth by the trunk length ratio, across by the shoulder width ratio), so the trunk bends as the
    // donor's does. Only where the trunk line is read from one pair of legs (a body on two legs, or the two pairs of a
    // four-legged body without arms): a hip centre over four legs with arms above (a centaur, the Dragonspawn) keeps the
    // travel ratio (its own legs do not stand where the map puts the donor's: the Dragonspawn's Death, whose upper body moves
    // 171 from its hips, then turned the Bronze Dragon Whelp's trunk the other way). At the travel ratio the Chaos Dragon's
    // rider (hip moves 91 for an offset of 52, trunk ratio 0.14, travel 0.46) rocked the skink's trunk 98 deg forward where
    // the donor's is 54. Not in an animation where the body comes apart or together (Birth, Death, Decay, Dissipate: the
    // Rock Golem's chest flies 71 into place from an offset of 1.3, and on the trunk ratio a Handgunner's trunk line turned
    // 164 deg off the golem's for a moment) nor where the living joints were put on a death body's twins (donorDeathSwap):
    // those moves stay at the travel ratio, as the legs' do.
    const supportSocket = fourSupports && limbEntries.some(e => e.own.limbKind === 'arm' && e.theirs.joints[0] === id);
    const trunkMove = trunkScale?.moves && parentId != null && trunkScale.chain.has(parentId) &&
      (supportSocket || trunkScale.chain.has(id) && !(rigA.parts.hips?.joints || []).includes(id))
      ? v => { const [e1, e2, e3] = trunkScale.axes; return new Vector3().addScaledVector(e1, trunkScale.s1 * v.dot(e1)).addScaledVector(e2, trunkScale.s2 * v.dot(e2)).addScaledVector(e3, trunkScale.s1 * v.dot(e3)); }
      : null;
    if (copy.Translation?.Keys) {
      let socketRatio = 1;
      if ((trunkMove || fix?.extraMotion) && socketTravel.has(id)) {
        let peak = 0;
        for (const k of copy.Translation.Keys) if (!swapSpans.some(([a,b]) => k.Frame >= a && k.Frame <= b)) {
          peak = Math.max(peak, (trunkMove ? trunkMove(v3(k.Vector)) : v3(k.Vector).multiplyScalar(scale)).length());
        }
        if (peak > 0) socketRatio = Math.min(1, socketTravel.get(id) / peak);
      }
      const move = (v, mapped) => {
        if (!v) return v;
        const motion = mapped ? trunkMove(v3(v)).multiplyScalar(socketRatio)
          : v3(v).multiplyScalar(fix?.extraMotion ? scale * socketRatio : scale);
        if (!mapped && bodyCarriers?.has(id)) motion.z = v[2] * verticalTravel;
        return like(v, motion.toArray());
      };
      for (const k of copy.Translation.Keys) { const mapped = !!trunkMove && !swapSpans.some(([a, b]) => k.Frame >= a && k.Frame <= b); k.Vector = move(k.Vector, mapped); if (k.InTan) k.InTan = move(k.InTan, mapped); if (k.OutTan) k.OutTan = move(k.OutTan, mapped); }
    }
    if (riderSeat && id === riderChest) delete copy.Translation;
    if (importer && key === 'ParticleEmitters2' && copy.TextureID != null && copy.TextureID !== -1) copy.TextureID = importer.textureRef(node.TextureID);
    if (importer && key === 'RibbonEmitters') copy.MaterialID = importer.materialRef(node.MaterialID);
    if (key === 'ParticleEmitterPopcorns' && M.Version < 900) continue;
    if (key === 'Attachments' && isWeaponPoint(copy)) placeWeaponPoint(copy);
    collections[key].push(copy);
  }
  for (const key of NODE_KEYS) M[key] = collections[key];
  M.PivotPoints = [];
  M.Sequences = newSequences;

  // ------------------------------------------------------------ skin
  // The weapon's pieces: bones of a weapon extra that move by themselves or hang under one that does. Still
  // skin above them (a hand mesh carrying the weapon) is the hand's and stays with it.
  const weaponPiece = (id, top) => { for (const at of treeB.ancestors(id, true)) { if (moves(at)) return true; if (at === top) return false; } return false; };
  const weaponBones = new Set(weaponRides ? [...weaponExtras].filter(id => !keepSet.has(id)).flatMap(id => detachedWeapons.has(id) ? [id] : extras.get(id).bones.filter(bone => explicitGrip && gripBranches.has(id) && treeB.isAncestor(bone,gripBranches.get(id).grip) || weaponPiece(bone, id))) : []);
  // A bow's moving string tips and its still grip form one weapon. On a
  // non-archery donor the entire assembly below the bow's Weapon Ref carrier
  // takes the same swing or throw. Its parent is the archer's hand mesh.
  const hasArrow = (bones, weights) => bones.some(n => /arrow/i.test(n.Name) && weights.get(n.ObjectId) > 0);
  const bowBones = new Set();
  if (weaponRides && hasArrow(model.Bones,ownVertexCount) && !hasArrow(D.Bones,donorSkin)) {
    for (const point of ownWeaponPoints) {
      const grip = point.Parent, top = extraOf(grip);
      if (top == null || top === grip || !weaponExtras.has(top) || keepSet.has(top) || partJoint(grip)) continue;
      for (const id of extras.get(top).bones) if (treeB.isAncestor(id,grip)) { weaponBones.add(id); bowBones.add(id); }
    }
  }
  const weaponVertices = []; // [geoset, vertex, the hand the weapon was baked onto] to re-place on the weapon bone
  // ---- skin on the donor's bones (contract 4.3, 4.4)
  const carriers = donorSkinCarriers({ donor: D, donorPartJoints, treeA, skinCount: donorSkin, movingCarrier: fix?.movingCarrier });
  const carrierOf = id => keepDonor.has(carriers.get(id)) ? carriers.get(id) : id;
  // An extra (moves by itself) is decided once, by the centroid of its vertices in the bind pose, with no band.
  const extraCentre = new Map();
  for (const geoset of model.Geosets || []) {
    const count = (geoset.Vertices?.length || 0) / 3, weights = geoset.SkinWeights;
    for (let v = 0; v < count; v++) {
      const bones = weights?.length >= count * 8 ? [0, 1, 2, 3].filter(i => weights[v * 8 + 4 + i] > 0).map(i => weights[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      for (const top of new Set(bones.map(id => extraTop.get(id) ?? (rideOf.has(id) ? id : null)).filter(top => top != null && (extras.has(top) || rideOf.has(top))))) {
        if (!extraCentre.has(top)) extraCentre.set(top, { sum: new Vector3(), n: 0 });
        const entry = extraCentre.get(top); entry.sum.add(v3(geoset.Vertices.subarray(v * 3, v * 3 + 3))); entry.n++;
      }
    }
  }
  // A two-joint arm may finish at its forearm, with only an attachment at the
  // wrist. Skin mounted directly on that forearm (the Footman's shield) must
  // keep its forearm frame even when the donor also has an articulated hand.
  // Several wing fingers may fork at the same wrist pivot. Their skin goes
  // with the donor's distal wing, including fingers outside the POSE chain.
  const wingFingers = new Map();
  for (const {own,theirs} of limbEntries) {
    if (own.limbKind !== 'wing' || theirs.limbKind !== 'wing') continue;
    for (const sibling of treeB.children.get(treeB.parentOf(own.marker)) ?? []) {
      if (sibling.ObjectId === own.marker || !ownVertexCount.has(sibling.ObjectId) ||
          pB(sibling.ObjectId).distanceTo(pB(own.marker)) > own.length * .001) continue;
      for (const id of ownVertexCount.keys()) if (treeB.isAncestor(id,sibling.ObjectId) && !keptExtra(id))
        wingFingers.set(id,theirs.marker);
    }
  }
  const forearmSkin = new Map();
  const independentWeapon = weaponRides && !treeA.ancestors(donorWeapon,true)
    .some(id => rigA.parts[partOfDonor.get(id)]?.limbKind === 'arm');
  // This support wrist is posed independently of the donor's weapon. A shield
  // strapped to its forearm should not follow that wrist to the gun. For a
  // hand-held donor weapon retain the ordinary forearm-plane skin fitting.
  for (const entry of limbEntries.filter(e => independentWeapon && e.key !== ownPartOf.get(weaponVia))) {
    const mine = entry.own, theirs = entry.theirs;
    const forearm = /forearm|lower.?arm|low.?arm|arm.?2/i;
    if (mine.limbKind !== 'arm' || !forearm.test(ownById.get(mine.marker)?.Name || '') ||
        !/hand|wrist/i.test(donorById.get(theirs.marker)?.Name || '')) continue;
    const joint = theirs.joints.slice(0,-1).reverse().find(id => forearm.test(donorById.get(id)?.Name || ''));
    if (joint == null) continue;
    for (const child of treeB.children.get(mine.marker) || []) {
      if (ownVertexCount.has(child.ObjectId) && !moves(child.ObjectId) && !keptExtra(child.ObjectId))
        forearmSkin.set(child.ObjectId,joint);
    }
  }
  /** Donor joints ({ joint }) or a node that stays ({ own }) for one own bone of a vertex at `point` (bind space). */
  const jointsOf = (id, point, { trunk = true } = {}) => {
    if (droppedWeapon?.used && id === droppedWeapon.own) return [{joint:droppedWeapon.driver}];
    if (wingFingers.has(id)) return [{joint:wingFingers.get(id)}];
    if (wristPieces.has(id)) return [{joint:wristPieces.get(id)}];
    if (seatSkin && (id===seatSkin.own || rideOf.get(id)===seatSkin.own)) return [{joint:seatSkin.joint}];
    if (forearmSkin.has(id)) return [{joint:forearmSkin.get(id)}];
    const t = targetOf(id);
    if (t.own != null) return [{ own: t.own }];
    if (socketMap.has(t.via)) return [{joint:socketMap.get(t.via)}];
    const top = extraTop.get(id) ?? (rideOf.has(id) ? id : null), rigid = top != null && (extras.has(top) || rideOf.has(top)) && extraCentre.has(top);
    const at = rigid ? extraCentre.get(top).sum.clone().divideScalar(extraCentre.get(top).n) : point;
    const hosted = t.via != null ? runsByHost.get(t.via) : null;
    const first = hosted ? splitJoints(at, t.donor, hosted, { band: !rigid }) : [t.donor];
    // The trunk's skin goes where the donor's trunk skin is (fitTrunk); `trunk` marks a joint that share chose.
    const items = new Map();
    for (const joint of first) for (const share of joint === t.donor && trunk && !trunkSkin?.authored?.has(id) ? trunkShare(joint, at, !rigid) : [joint]) if (!items.has(share)) items.set(share, { joint: share, ...(joint === t.donor && share !== t.donor ? { trunk: true } : {}) });
    return [...items.values()];
  };
  /** Trunk joints for a point of this model's trunk skin: the donor trunk joint whose level span holds it, both near a line. */
  function trunkShare(joint, point, band) {
    if (!trunkSkin || !trunkSkin.chain.has(joint)) return [joint];
    const { levels, bounds } = trunkSkin, t = trunkSkin.at(point);
    if (band) {
      let nearest = -1, best = Infinity;
      bounds.forEach((b, i) => { const d = Math.abs(t - b); if (d <= trunkSkin.band[i] && d < best) { best = d; nearest = i; } });
      if (nearest >= 0) return [levels[nearest].id, levels[nearest + 1].id];
    }
    return [levels[bounds.filter(b => b <= t).length].id];
  }
  // Reject a height cut only at a sewn torso surface it would pull apart.
  // Pose the same edge using the proposed cut and its original paired weights.
  // Both comparisons include the donor's own scale and hinge motion.
  if (trunkSkin?.candidates) {
    const { candidates, levels, toDonor, authored } = trunkSkin;
    const [lower, upper] = levels.map(level => level.id);
    const edges = [];
    for (const [gi, geo] of model.Geosets.entries()) {
      if (!geo.Faces?.length || hasOnlyAdditiveLayers(geosetMaterialLayers(model, geo)) ||
          sampleGeosetAnimation(model, gi, rigB.reference.frame, rigB.reference.sequence).alpha < 0.5) continue;
      const vertices = Array.from({ length: geo.Vertices.length / 3 }, (_, v) => {
        const weights = vertexBoneWeights(geo, v);
        if (!weights.length || weights.some(([id]) => !candidates.has(id))) return null;
        const point = new Vector3().fromArray(geo.Vertices, 3 * v), changed = [];
        let cut = 0, paired = 0, total = 0;
        for (const [id, weight] of weights) {
          const joints = jointsOf(id, point);
          if (!joints.length || joints.some(j => j.joint !== lower && j.joint !== upper)) return null;
          const mix = joints.filter(j => j.joint === upper).length / joints.length;
          const original = candidates.get(id) === upper ? 1 : 0;
          if (mix !== original) changed.push(id);
          cut += weight * mix;
          paired += weight * original;
          total += weight;
        }
        return { point: toDonor(point), cut: cut / total, paired: paired / total, changed };
      });
      const seen = new Set();
      for (let f = 0; f + 2 < geo.Faces.length; f += 3) {
        const indices = [geo.Faces[f], geo.Faces[f + 1], geo.Faces[f + 2]];
        const [a, b, c] = indices.map(i => vertices[i]);
        if (!a || !b || !c) continue;
        for (let k = 0; k < 3; k++) {
          const i = indices[k], j = indices[(k + 1) % 3], end = vertices[j], start = vertices[i];
          const key = Math.min(i, j) * vertices.length + Math.max(i, j);
          if (seen.has(key) || start.cut === end.cut || (!start.changed.length && !end.changed.length) ||
              start.point.distanceToSquared(end.point) < 1e-8) continue;
          seen.add(key);
          edges.push([start, end]);
        }
      }
    }
    const reference = rigA.reference;
    const rest = sampleNodeMatrices(D, reference.frame, reference.sequence);
    const relativeTurn = matrices => {
      const inverse = safeInverse(matrices.get(lower)), second = matrices.get(upper);
      if (!inverse || !second) return null;
      const rotation = new Quaternion();
      inverse.multiply(second).decompose(new Vector3(), rotation, new Vector3());
      return rotation.lengthSq() > 0 ? rotation.normalize() : null;
    };
    const restTurn = edges.length && relativeTurn(rest);
    if (restTurn) for (const [si, seq] of (D.Sequences || []).entries()) {
      if (!seq.Interval || NOT_EVERYDAY.test(seq.Name) || /^birth/i.test(seq.Name)) continue;
      const [a, b] = seq.Interval;
      for (let k = 0; k <= 16; k++) {
        const matrices = sampleNodeMatrices(D, Math.round(a + (b - a) * k / 16), si);
        const turn = relativeTurn(matrices);
        if (!turn || restTurn.angleTo(turn) <= Math.PI / 2) continue;
        const low = matrices.get(lower), high = matrices.get(upper);
        const posed = (v, share) => v.point.clone().applyMatrix4(low).lerp(v.point.clone().applyMatrix4(high), share);
        for (const [start, end] of edges) {
          const paired = posed(start, start.paired).distanceToSquared(posed(end, end.paired));
          const cut = posed(start, start.cut).distanceToSquared(posed(end, end.cut));
          // An authored blend can itself collapse. Require an actual doubling
          // over both the intact bind edge and the paired edge in this pose.
          if (cut <= 4 * Math.max(paired, start.point.distanceToSquared(end.point))) continue;
          for (const id of start.changed) authored.add(id);
          for (const id of end.changed) authored.add(id);
        }
      }
    }
  }
  const firstChildJoint = new Map();
  const stretchDistance = (joint, point) => {
    if (!firstChildJoint.has(joint)) firstChildJoint.set(joint, (treeA.children.get(joint) || []).map(n => n.ObjectId).find(c => donorPartJoints.has(c) && placed.has(c)) ?? null);
    const a = placed.get(joint), child = firstChildJoint.get(joint);
    if (!a) return Infinity;
    if (child == null) return point.distanceTo(a);
    const ab = placed.get(child).clone().sub(a), length = ab.lengthSq(), s = length > 1e-12 ? Math.min(1, Math.max(0, point.clone().sub(a).dot(ab) / length)) : 0;
    return point.distanceTo(a.clone().addScaledVector(ab, s));
  };
  const resultId = item => item.own != null ? item.own : newId(carrierOf(item.joint));
  const skinCounts = { runs: runs.length, moved: 0, blended: 0, capped: 0, carriers: 0, helpersMadeBones: 0, offBody: 0, trunk: 0 };
  /** Result targets of a vertex: [[id, share of the bone's weight]] per bone, capped to four nodes. */
  const vertexTargets = (bones, point) => {
    // A vertex shared with a limb (an armpit, a groin) keeps its trunk bone's own target, the joint that limb hangs from:
    // shared by height with a lower trunk joint it would tear when the limb moves with the joint above.
    const withLimb = trunkSkin && bones.some(id => { const t = targetOf(id); return t.donor != null && rigA.parts[partOfDonor.get(t.donor)]?.kind === 'limb'; });
    const perBone = bones.map(id => ({ id, items: jointsOf(id, point, { trunk: !withLimb }) }));
    let moved = false, blended = false;
    let trunk = false;
    for (const { id, items } of perBone) { const t = targetOf(id); if (items.length > 1) blended = true; if (t.donor != null && items.some(item => item.joint !== t.donor && !item.trunk)) moved = true; if (items.some(item => item.trunk)) trunk = true; }
    if (trunk) skinCounts.trunk++;
    const unique = new Map();
    for (const { items } of perBone) for (const item of items) unique.set(resultId(item), item);
    if (unique.size > 4) {
      skinCounts.capped++;
      const keepIds = new Set([...unique].sort((x, y) => (x[1].own != null ? 0 : stretchDistance(x[1].joint, point)) - (y[1].own != null ? 0 : stretchDistance(y[1].joint, point)) || x[0] - y[0]).slice(0, 4).map(([id]) => id));
      for (const entry of perBone) { const kept = entry.items.filter(item => keepIds.has(resultId(item))); entry.items = kept.length ? kept : [entry.items[0]]; }
    }
    if (moved) skinCounts.moved++;
    if (blended) skinCounts.blended++;
    if (perBone.some(({ items }) => items.some(item => item.own != null))) skinCounts.offBody++;
    return perBone.map(({ id, items }) => ({ id, targets: items.map(item => [resultId(item), 1 / items.length]) }));
  };
  // The mount's covering spans the body and all four upper legs. Share its
  // corners between each thigh and the socket carrying it. The exposed lower
  // legs meet the same hem, while each hoof keeps the donor's stride.
  function mountCovering(geo) {
    const vertices = new Set();
    if (!mountedPair || !jointTarget.has(rigB.body)) return vertices;
    const legs = Object.values(rigB.parts).filter(p => p.limbKind === 'leg');
    const floor = Math.max(...legs.map(p => pB(p.joints.at(-1)).z));
    const ceiling = Math.min(...legs.map(p => pB(p.joints[0]).z));
    const branches = new Map();
    for (const leg of legs) for (const [i,id] of leg.joints.entries()) branches.set(id, i < 2 ? leg.key : false);
    branches.set(rigB.body, 'body');
    for (const leg of legs) branches.set(leg.anchor, 'body');
    for (const part of physicalSurfaceComponents(geo)) {
      if (!part.vertices.every(v => geo.Vertices[3*v+2] > floor && geo.Vertices[3*v+2] < ceiling)) continue;
      const weights = new Set(part.vertices.flatMap(v => vertexBones(geo,v)));
      const supports = new Set();
      for (const id of weights) {
        const owner = branches.has(id) ? id : treeB.parentOf(id);
        supports.add(branches.get(owner));
      }
      if (supports.size === legs.length + 1 && supports.has('body') && legs.every(p => supports.has(p.key))) {
        for (const v of part.vertices) vertices.add(v);
      }
    }
    return vertices;
  }
  // A material seam repeats the same cloth vertex in another geoset, often
  // joined there to a larger panel. Both copies must take the same weights.
  const coverSeams = new Set();
  const seam = (geo,v) => [geo.Vertices[3*v],geo.Vertices[3*v+1],geo.Vertices[3*v+2], ...vertexBones(geo,v)].join(',');
  let hem = Infinity;
  if (mountedPair) for (const geo of model.Geosets) for (const v of mountCovering(geo)) {
    coverSeams.add(seam(geo,v));
    hem = Math.min(hem, geo.Vertices[3*v+2]);
  }
  const coverLegs = new Map(), cuffVertices = new Map();
  if (coverSeams.size) {
    const rim = new Set(coverSeams);
    for (const geo of model.Geosets) for (const part of physicalSurfaceComponents(geo)) {
      if (part.vertices.filter(v => rim.has(seam(geo,v))).length < 2) continue;
      for (const v of part.vertices) coverSeams.add(seam(geo,v));
    }
    const legs = Object.values(rigB.parts).filter(p => p.limbKind === 'leg');
    for (const leg of legs) {
      const pair = [jointTarget.get(leg.anchor),jointTarget.get(leg.joints[0])];
      if (pair.some(id => id == null)) continue;
      for (const id of leg.joints.slice(0,2)) coverLegs.set(id,pair);
      for (const geo of model.Geosets) for (const part of physicalSurfaceComponents(geo)) {
        if (!part.vertices.some(v => geo.Vertices[3*v+2] < hem)) continue;
        if (!part.vertices.every(v => vertexBones(geo,v).every(id => treeB.isAncestor(id,leg.joints[0])))) continue;
        for (const v of part.vertices) if (geo.Vertices[3*v+2] > hem) cuffVertices.set(seam(geo,v),pair);
      }
    }
  }
  const tail = fourSupports && !rigA.parts.tail && rigB.parts.tail;
  const tailRoot = tail?.joints?.[0];
  const unweightedFeet=new Map();
  for (const {own,theirs} of limbEntries) {
    if(own.limbKind!=='leg' || theirs.joints.length!==3 || own.joints.length<5) continue;
    const knee=own.joints[1], ankle=own.joints.at(-2);
    if(own.joints.slice(2).some(j=>[...ownVertexCount.keys()].some(b=>treeB.isAncestor(b,j)))) continue;
    const plane=pB(ankle),axis=plane.clone().sub(pB(knee)).normalize();
    for(const id of ownVertexCount.keys()) if(treeB.isAncestor(id,knee)) unweightedFeet.set(id,{plane,axis,ankle:theirs.marker,knee:theirs.joints[1]});
  }
  const tailSkin = tailRoot == null ? new Set() : new Set(ownNodes.filter(n => treeB.isAncestor(n.ObjectId,tailRoot)).map(n => n.ObjectId));
  const tailGroups = new Map();
  if (tailSkin.size) for (const geo of model.Geosets) for (let v = 0; v < geo.Vertices.length/3; v++) {
    const bones = vertexBones(geo,v);
    if (!bones.some(id => tailSkin.has(id)) || bones.every(id => tailSkin.has(id))) continue;
    const mapped = bones.map(id => tailSkin.has(id) ? targetOf(tailRoot).donor : socketMap.get(targetOf(id).via));
    if (mapped.includes(undefined) || mapped.includes(null) || new Set(mapped).size < 2) continue;
    const key = mapped.sort((a,b)=>a-b).join(',');
    tailGroups.set(key, (tailGroups.get(key) || 0) + 1);
  }
  const tailGroup = [...tailGroups].sort((a,b)=>b[1]-a[1])[0]?.[0].split(',').map(Number);
  const skinned = new Set(), inverseRef = new Map();
  const refInverse = id => { if (!inverseRef.has(id)) inverseRef.set(id, safeInverse(ownRef.get(id) || new Matrix4())); return inverseRef.get(id); };
  let baked = 0;
  for (const geoset of M.Geosets || []) {
    const count = (geoset.Vertices?.length || 0) / 3;
    // Bake the complete disconnected item from the same native pose as its grip.
    // A vertex spanning two weights must keep its posed position when made rigid.
    const gi = M.Geosets.indexOf(geoset), claimed = itemCarrier.get(gi);
    if (claimed) {
      const native = model.Geosets[gi], positions = skinGeoset(native, ownRef);
      const normals = native.Normals?.length ? skinGeosetNormals(native, ownRef) : null;
      for (const [v, carrier] of claimed) {
        const inverse = refInverse(carrier);
        geoset.Vertices.set(new Vector3().fromArray(positions, 3*v).applyMatrix4(inverse).toArray(), 3*v);
        if (normals) geoset.Normals.set(new Vector3().fromArray(normals, 3*v).transformDirection(inverse).toArray(), 3*v);
        if (geoset.SkinWeights?.length >= count*8) {
          const weights = geoset.SkinWeights;
          const total = weights[v*8+4]+weights[v*8+5]+weights[v*8+6]+weights[v*8+7];
          weights.set([carrier,0,0,0,total,0,0,0], v*8);
        }
      }
    }
    const bake = (v, bones) => {
      // A vertex carried by extras alone rides the part joint they hang from, held as the model's own reference pose holds it
      // (an outside joint's skin: the part joint it rides). An extra on the donor's matching chain is not held (no `via`).
      if (!rigB.ok || !bones.length || !bones.every(id => extraTop.has(id) && !keptExtra(id) || rideOf.has(id))) return;
      const vias = new Set(bones.map(viaOf));
      if (vias.size !== 1) return;
      const via = [...vias][0];
      if (via == null || !refInverse(via)) return;
      const p = new Vector3(), n = new Vector3(), at = v3(geoset.Vertices.subarray(v * 3, v * 3 + 3)), normal = v3(geoset.Normals?.subarray(v * 3, v * 3 + 3) || [0, 0, 1]);
      for (const id of bones) { const m = ownRef.get(id) || new Matrix4(); p.add(at.clone().applyMatrix4(m)); n.add(normal.clone().transformDirection(m)); }
      p.divideScalar(bones.length).applyMatrix4(refInverse(via));
      n.transformDirection(refInverse(via));
      if (p.distanceTo(at) > 1e-4) baked++;
      geoset.Vertices.set(p.toArray(), v * 3);
      if (geoset.Normals?.length === geoset.Vertices.length) geoset.Normals.set(n.normalize().toArray(), v * 3);
    };
    const rides = bones => weaponBones.size > 0 && bones.length > 0 && bones.every(id => weaponBones.has(id)) && new Set(bones.map(viaOf)).size === 1;
    const ride = (v, bones) => { weaponVertices.push([geoset, v, skinTarget(viaOf(bones[0]))]); return newId(donorWeapon); };
    const source = model.Geosets[M.Geosets.indexOf(geoset)], bindAt = v => v3(source.Vertices.subarray(v * 3, v * 3 + 3));
    const resolveVertex = (v,bones) => {
      const foot=bones.length && unweightedFeet.get(bones[0]);
      if(foot && bones.every(id=>unweightedFeet.get(id)?.ankle===foot.ankle)) {
        const distance=bindAt(v).sub(foot.plane).dot(foot.axis), band=.07*rigB.hipHeight;
        const joints=distance>band?[foot.ankle]:distance< -band?[foot.knee]:[foot.knee,foot.ankle];
        return bones.map(id=>({id,targets:joints.map(j=>[newId(carrierOf(j)),1/joints.length])}));
      }
      const cuff = cuffVertices.size && cuffVertices.get(seam(source,v));
      if (cuff) {
        const entries = vertexTargets(bones,bindAt(v));
        for (const entry of entries) entry.targets = [...entry.targets.map(([id,w])=>[id,0.5*w]), ...cuff.map(id=>[newId(carrierOf(id)),0.25])];
        return entries;
      }
      if (coverSeams.size && coverSeams.has(seam(source,v))) {
        const entries = vertexTargets(bones,bindAt(v));
        for (const entry of entries) {
          const joint = coverLegs.get(entry.id) ?? coverLegs.get(treeB.parentOf(entry.id));
          if (joint) entry.targets = joint.map(id=>[newId(carrierOf(id)),0.5]);
        }
        return entries;
      }
      // A tail carried by a mixed torso seam follows that seam's motion.
      if (tailGroup && !bones.some(id=>fabric.has(id)) && bones.length && bones.every(id => tailSkin.has(id))) {
        const targets = tailGroup.map(j => [newId(carrierOf(j)),1/tailGroup.length]);
        return bones.map(id => ({id,targets}));
      }
      return vertexTargets(bones,bindAt(v));
    };
    if (geoset.SkinWeights?.length >= count * 8 && count) {
      const weights = geoset.SkinWeights;
      for (let v = 0; v < count; v++) {
        const merged = new Map(), bones = [];
        for (let i = 0; i < 4; i++) if (weights[v * 8 + 4 + i]) bones.push(weights[v * 8 + i]);
        const riding = rides(bones), resolved = riding ? null : resolveVertex(v,bones);
        for (let i = 0; i < 4; i++) {
          const w = weights[v * 8 + 4 + i]; if (!w) continue;
          const targets = riding ? [[newId(donorWeapon), 1]] : resolved.find(entry => entry.id === weights[v * 8 + i]).targets;
          for (const [t, share] of targets) merged.set(t, (merged.get(t) || 0) + w * share);
        }
        bake(v, bones);
        if (riding) ride(v, bones);
        let list = [...merged].sort((a, b) => b[1] - a[1]).slice(0, 4);
        if (list.some(([, w]) => w !== Math.round(w))) {
          // Shares of a split stretch: whole weights that still add up as before.
          const sum = Math.round(list.reduce((s, [, w]) => s + w, 0));
          list = list.map(([t, w]) => [t, Math.floor(w)]);
          for (let i = 0, rest = sum - list.reduce((s, [, w]) => s + w, 0); rest > 0; i = (i + 1) % list.length, rest--) list[i][1]++;
        }
        for (let i = 0; i < 4; i++) { weights[v * 8 + i] = list[i]?.[0] ?? 0; weights[v * 8 + 4 + i] = list[i]?.[1] ?? 0; }
        for (const [t] of list) skinned.add(t);
      }
    }
    const groups = [], index = new Map(), vertexGroup = [];
    for (let v = 0; v < count; v++) {
      const bones = claimed?.has(v) ? [claimed.get(v)] : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      const hd = geoset.SkinWeights?.length >= count * 8, riding = rides(bones);
      if (!hd) bake(v, bones);
      let targets;
      if (riding) targets = [hd ? newId(donorWeapon) : ride(v, bones)];
      else if (hd) targets = [...new Set(bones.map(id => { const t = targetOf(id); return t.own != null ? t.own : newId(carrierOf(t.donor)); }))];
      else {
        const entries = resolveVertex(v,bones);
        const slots = entries.flatMap(entry => entry.targets.map(([t]) => t));
        // Classic groups average their slots. When two recipient influences
        // reach the same socket, keep both votes on a mixed torso seam.
        if (coverSeams.size && (cuffVertices.has(seam(source,v)) || coverSeams.has(seam(source,v)) && entries.some(e=>e.targets.length === 2))) {
          const votes = new Map();
          for (const entry of entries) for (const [id, share] of entry.targets) votes.set(id, (votes.get(id)||0)+share/bones.length);
          // Four equal classic skin slots approximate the HD shares at this seam.
          const allocation = [...votes].map(([id, weight]) => {
            const exact = 4 * weight;
            return { id, count: Math.floor(exact), fraction: exact % 1 };
          }).sort((a,b) => b.fraction - a.fraction);
          const remaining = 4 - allocation.reduce((sum, item) => sum + item.count, 0);
          for (let i = 0; i < remaining; i++) allocation[i].count++;
          targets = allocation.flatMap(({id,count}) => Array(count).fill(id));
        } else if (tailGroup && !bones.some(id=>fabric.has(id)) && bones.length && bones.every(id => tailSkin.has(id))) targets = entries[0].targets.map(([id])=>id);
        else if ((fourSupports || coverSeams.size && coverSeams.has(seam(source,v))) && slots.length <= 4 && entries.every(e => e.targets.length === 1)) targets = slots;
        else targets = [...new Set(slots)];
      }
      targets.sort((a,b) => a-b);
      const key = targets.join(',');
      if (!index.has(key)) { index.set(key, groups.length); groups.push(targets); }
      vertexGroup.push(index.get(key));
      for (const t of targets) skinned.add(t);
    }
    if (groups.length > 256) hard.push(`A geoset needs ${groups.length} bone groups after the transplant; the format holds 256.`);
    geoset.Groups = groups;
    geoset.VertexGroup = like(geoset.VertexGroup || new Uint8Array(count), vertexGroup);
    geoset.TotalGroupsCount = groups.reduce((sum, group) => sum + group.length, 0);
  }
  if ((M.BindPoses || []).length) { notes.push('The open model has bind poses (Reforged skinning); they are left out of the result.'); M.BindPoses = []; }
  if (rigB.ok && rigA.ok && !(rigB.hipMeasured && rigA.hipMeasured)) notes.push("Sized by the bodies' overall size: one of them does not stand on legs.");
  // A donor helper that carries skin becomes a bone; a still donor joint with no skin, keys or children goes.
  const hasKeys = node => ['Translation', 'Rotation', 'Scaling'].some(p => node[p]?.Keys?.length);
  for (const [joint, bone] of carriers) if (bone !== joint && skinned.has(newId(bone))) skinCounts.carriers++;
  for (const node of [...M.Helpers]) if (skinned.has(node.ObjectId) && node.ObjectId >= offset) {
    skinCounts.helpersMadeBones++;
    M.Helpers = M.Helpers.filter(n => n !== node);
    node.Flags = (node.Flags & ~TYPE_FLAGS) | BONE_FLAG; node.GeosetId = null; node.GeosetAnimId = null;
    M.Bones.push(node);
  }
  // The hands the weapon was baked onto stay: the weapon is placed from them onto the weapon bone below, also where all
  // their skin went with the weapon (Revenant on the Skink High Priest: Wrist1 went, "reading 'elements'" of undefined).
  const weaponHands = new Set([...weaponVertices.map(([, , hand]) => hand), ...weaponMoves.map(([, hand]) => hand)]);
  for (let changed = true; changed;) {
    changed = false;
    const parents = new Set([...weaponHands, ...NODE_KEYS.flatMap(k => M[k]).map(n => n.Parent).filter(p => p != null && p !== -1)]);
    for (const key of JOINT_KEYS) {
      const before = M[key].length;
      // A donor bone exists to carry skin: without any here and with nothing hanging from it, it goes, keys or
      // not (the donor's weapon and gut pieces). A helper with keys stays (a tail, a weapon root): it costs nothing.
      M[key] = M[key].filter(n => n.ObjectId < offset || skinned.has(n.ObjectId) || parents.has(n.ObjectId) || key === 'Helpers' && hasKeys(donorById.get(n.ObjectId - offset)));
      if (M[key].length !== before) changed = true;
    }
  }

  // ------------------------------------------------------------ re-pose: the donor's rest posture in the bind pose
  // (owner, 19 Nov 2026: "A TRANSPLANT IS 100% A TRANSPLANT"). Every donor node sits where its parent's turn carries its
  // place here (from the top down), and the mesh follows the bones it is bound to: each vertex turned by its bone's
  // correction about that bone, blended by its weights. The keys are the donor's, so at every moment each stretch points
  // as the donor's does, on this model's proportions. The weapon's skin and points are re-posed with the hand they were
  // baked onto (they move onto the weapon bone below).
  const allM = NODE_KEYS.flatMap(k => M[k]), byIdM = new Map(allM.map(n => [n.ObjectId, n]));
  const turnOf = id => id >= offset && donorById.has(id - offset) ? correctionOf(id - offset) : null;
  const restPivot = new Map(allM.map(n => [n.ObjectId, v3(n.PivotPoint)])), reposed = new Map();
  const reposeVia = new Map(weaponMoves.map(([node, hand]) => [node.ObjectId, hand]));
  const skinUnder = new Set();
  for (const id of skinned) for (let at = id, guard = 0; at != null && at !== -1 && byIdM.has(at) && !skinUnder.has(at) && guard < 1e4; at = byIdM.get(at).Parent, guard++) skinUnder.add(at);
  const reposedPivot = id => {
    if (reposed.has(id)) return reposed.get(id);
    let p = restPivot.get(id) ?? new Vector3();
    const via = reposeVia.get(id) ?? byIdM.get(id)?.Parent;
    // A donor joint with no counterpart here and no skin of this model at or below it (a tail this model lacks) keeps the
    // donor's offset from the joint above it. One with skin (a skin carrier) moves with that joint, as its skin does.
    if (id >= offset && via === newId(offsetJoint.get(id - offset)) && byIdM.has(via) && !skinUnder.has(id) && !limbCorrected.has(id - offset)) p = reposedPivot(via).clone().add(pA(id - offset).sub(pA(offsetJoint.get(id - offset))).multiplyScalar(size));
    else if (id >= offset && via != null && via >= offset && byIdM.has(via)) {
      // A neckless model's head (and the donor's neck joints) on the donor's chest-to-head line (`neckBend`).
      if (neckBend?.of.has(id - offset)) p = p.clone().addScaledVector(neckBend.shift, neckBend.of.get(id - offset) - (neckBend.of.get(via - offset) ?? 0));
      p = reposeAbout(via, p);
    }
    reposed.set(id, p);
    return p;
  };
  const reposeAbout = (id, point) => { const turn = turnOf(id); const moved = point.clone().sub(restPivot.get(id)); if (turn) moved.applyQuaternion(turn); return moved.add(reposedPivot(id)); };
  {
    const riding = new Map(weaponVertices.map(([geoset, v, hand]) => [`${M.Geosets.indexOf(geoset)}:${v}`, hand]));
    M.Geosets.forEach((geoset, g) => {
      const count = (geoset.Vertices?.length || 0) / 3, weights = geoset.SkinWeights, hd = count && weights?.length >= count * 8;
      const normals = geoset.Normals?.length === geoset.Vertices.length ? geoset.Normals : null, tangents = geoset.Tangents?.length >= count * 4 ? geoset.Tangents : null;
      for (let v = 0; v < count; v++) {
        let bound = hd ? [0, 1, 2, 3].filter(i => weights[v * 8 + 4 + i] > 0).map(i => [weights[v * 8 + i], weights[v * 8 + 4 + i]]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || [], id => [id, 1]);
        if (riding.has(`${g}:${v}`)) bound = [[riding.get(`${g}:${v}`), 1]];
        const total = bound.reduce((s, [, w]) => s + w, 0);
        if (!(total > 0) || bound.every(([id]) => !turnOf(id) && !(id >= offset))) continue;
        const at = v3(geoset.Vertices.subarray(v * 3, v * 3 + 3)), p = new Vector3(), n = new Vector3(), t = new Vector3();
        const normal = normals ? v3(normals.subarray(v * 3, v * 3 + 3)) : null, tangent = tangents ? v3(tangents.subarray(v * 4, v * 4 + 3)) : null;
        for (const [id, w] of bound) {
          // Neck skin of a neckless model follows the head by its share of the way up the neck (`neckBend`).
          const more = neckBend && id >= offset ? neckBend.extra(id - offset, at) : 0;
          const point = more ? at.clone().addScaledVector(neckBend.shift, more) : at;
          p.addScaledVector(byIdM.has(id) ? reposeAbout(id, point) : point, w / total);
          const turn = turnOf(id);
          if (normal) n.addScaledVector(turn ? normal.clone().applyQuaternion(turn) : normal, w / total);
          if (tangent) t.addScaledVector(turn ? tangent.clone().applyQuaternion(turn) : tangent, w / total);
        }
        geoset.Vertices.set(p.toArray(), v * 3);
        if (normal && n.lengthSq() > 1e-12) normals.set(n.normalize().toArray(), v * 3);
        if (tangent && t.lengthSq() > 1e-12) tangents.set(t.normalize().toArray(), v * 4);
      }
    });
    for (const node of allM) if (node.ObjectId >= offset) node.PivotPoint = new Float32Array(reposedPivot(node.ObjectId).toArray());
  }

  // ------------------------------------------------------------ everything else timed in animations
  const ownSequences = model.Sequences || [];
  const timed = ownTimedTracks([M.GeosetAnims || [], M.Materials || [], M.TextureAnims || [], M.Cameras || [], ...NODE_KEYS.flatMap(k => M[k].filter(n => n.ObjectId < offset && !JOINT_KEYS.includes(k)))]);
  refitTracks(timed, ownSequences, M.GlobalSequences, newSequences, ownStand >= 0 ? ownStand : 0);
  // How he dies (owner, 19 Nov 2026, TEST GORE2 sheet): in the donor's Death and Decay he shows what his Stand shows, so
  // his living body dies with the donor and his own death-only meshes (corpse copies, gut piles) stay hidden; where the
  // donor hides its body, so does he.
  if (livingForm) for (const anim of M.GeosetAnims) {
    if (livingForm.visibility.has(anim.GeosetId)) anim.Alpha = constantTrack([livingForm.visibility.get(anim.GeosetId)]);
  }
  transplantPropVisibility(M, model, D, treeB, treeA, ownSequences[ownStand], weaponSwap, keepSet, constantTrack, Object.values(rigA.parts || {}).find(p => p.weapon)?.marker);
  holdShowing(M, model, ownSequences[ownStand], newSequences, D);
  // This model's own nodes that hang from a donor node (its own effects, a kept piece) stay where they were in the world
  // although their parent's bind pose was re-posed: their turn becomes C q and their move C t + (re-posed pivot - pivot),
  // the pivot itself kept, so their own skin and children need nothing.
  for (const node of allM) {
    if (node.ObjectId >= offset || seatJoints.has(node.ObjectId) || !(node.Parent >= offset) || !byIdM.has(node.Parent)) continue;
    const turn = turnOf(node.Parent) ?? new Quaternion(), shift = reposeAbout(node.Parent, restPivot.get(node.ObjectId)).sub(restPivot.get(node.ObjectId));
    if (!near(turn, 1e-9)) {
      const q = v => v && like(v, turn.clone().multiply(new Quaternion().fromArray(v)).toArray());
      if (node.Rotation?.Keys?.length) for (const k of node.Rotation.Keys) { k.Vector = q(k.Vector); if (k.InTan) k.InTan = q(k.InTan); if (k.OutTan) k.OutTan = q(k.OutTan); }
      else node.Rotation = constantTrack(turn.toArray());
    }
    if (node.Translation?.Keys?.length) {
      const bezier = node.Translation.LineType === 3, move = (v, offsetToo) => v && like(v, new Vector3().fromArray(v).applyQuaternion(turn).add(offsetToo ? shift : new Vector3()).toArray());
      for (const k of node.Translation.Keys) { k.Vector = move(k.Vector, true); if (k.InTan) k.InTan = move(k.InTan, bezier); if (k.OutTan) k.OutTan = move(k.OutTan, bezier); }
    } else if (shift.length() > 1e-6) node.Translation = constantTrack(shift.toArray());
  }
  for (const geoset of M.Geosets || []) fillSequenceExtents(M, geoset, { onlyIfPresent: false });

  // ------------------------------------------------------------ ids
  // A rigid tool held by a supporting palm needs a pivot of its own. Leave
  // the palm on the paw and turn the blade around that grip for clearance.
  const supportGear = [];
  if (fourSupports && floor === 'bend') for (const id of detachedWeapons) {
    const hand = limbEntries.find(e => e.own.marker === rideOf.get(id) && e.own.limbKind === 'arm');
    if (!hand) continue;
    const skin = [], parents = new Set();
    for (const [gi,geo] of model.Geosets.entries()) {
      if (geo.SkinWeights?.length) continue;
      for (let v=0; v<geo.Vertices.length/3; v++) {
        const source = vertexBones(geo,v);
        if (itemCarrier.get(gi)?.get(v) !== id && (source.length !== 1 || source[0] !== id)) continue;
        const group = vertexBones(M.Geosets[gi],v);
        if (group.length !== 1) continue;
        parents.add(group[0]); skin.push([gi,v]);
      }
    }
    if (!skin.length || parents.size !== 1) continue;
    const wrist = newId(hand.theirs.marker), driver = Math.max(...allM.map(n=>n.ObjectId)) + 1;
    const bone = {Name:ownById.get(id).Name + ' Grip',ObjectId:driver,Parent:[...parents][0],
      PivotPoint:new Float32Array(byIdM.get(wrist).PivotPoint),Flags:BONE_FLAG,GeosetId:null,GeosetAnimId:null};
    const groups = new Map();
    for (const [gi] of skin) groups.set(gi, M.Geosets[gi].Groups.length);
    if ([...groups.values()].some(index => index >= 256)) continue;
    for (const [gi] of groups) {
      M.Geosets[gi].Groups.push([driver]);
      M.Geosets[gi].TotalGroupsCount++;
    }
    for (const [gi,v] of skin) M.Geosets[gi].VertexGroup[v] = groups.get(gi);
    M.Bones.push(bone); allM.push(bone); supportGear.push(bone);
  }
  const rigidSockets = [];
  for (const [id, item] of wholeItems) {
    const refresh = rigidItemSocket(M, allM, byIdM, item.vertices, byIdM.get(skinTarget(item.hand)), ownById.get(id).Name, constantTrack);
    // A partly represented socket could stretch its item. Rebuild with this key off.
    if (refresh === false) return { detachedUnused: true };
    if (refresh) rigidSockets.push(refresh);
  }
  const supportSkin = fourSupports && supportLegSkin(M,model,D,rigB,rigA,limbEntries,treeB,newId,alignFrames);
  const bindNodes = allM.map(node => {
    const id = node.ObjectId;
    const role = id >= offset ? treeA.ancestors(id - offset,true).map(partOrTwin).find(Boolean) : null;
    return {node,native:restPivot.get(id),turn:turnOf(id),role};
  });
  const turnedNodes = bindNodes.filter(({ turn }) => turn && !near(turn, 1e-9)); // ids change below
  const remap = canonicalizeSerializedNodeOrder(M);
  const ownMap = {}, donorMap = {};
  for (const node of ownNodes) if (remap.has(node.ObjectId) && ownKeep.has(node.ObjectId)) ownMap[node.ObjectId] = remap.get(node.ObjectId);
  for (const node of donorNodes) if (remap.has(newId(node.ObjectId))) donorMap[node.ObjectId] = remap.get(newId(node.ObjectId));
  // How the bind pose was re-posed: result node -> the turn its skin took ([x, y, z, w]; only turned nodes).
  const reposeOut = {};
  for (const { node, turn } of turnedNodes) reposeOut[node.ObjectId] = turn.toArray();
  M.Info = { ...(M.Info || {}) };
  updateCounts(M);

  // ------------------------------------------------------------ ground (no limb is converted since v2)
  const convertedKeys = [];
  // Donor joints that hang from nothing (a thrown weapon's root) settle onto the ground with the body.
  const loose = Object.values(donorMap).filter(id => { const n = M.Nodes[id]; return JOINT_KEYS.some(k => M[k].includes(n)) && (n.Parent == null || n.Parent === -1); });
  // The result's body is the donor's, read through the id map: reading the result again can pick another skeleton
  // once its bind pose is the donor's posture (the Ghoul's corpse skeleton instead of its body).
  const rigM = rigB.ok && rigA.ok ? mappedRig(M, rigA, id => remap.get(newId(id))) : { ok: false };
  if (supportSkin) supportSkin.fit(donorMap);
  if (rigB.ok && rigA.ok && (donorActor === 'walker' || neckBend || legPairs(rigA) === 2 && legPairs(rigB) === 2 && !rigB.parts.chest && rigA.parts.chest && rigA.parts.head?.joints.length === 1))
    posture.face = fitHeadSkin(M,model,D,rigB,rigA,donorMap[rigA.parts.head?.marker]);
  if (rigB.ok && rigA.ok) {
    if (fourSupports) {
      rigM.supportShifts = [];

    }
    if (frontBody && !lowerBodyOnly && gaitSources.size) {
      const forelegs = limbEntries.filter(e => e.own.limbKind === 'leg').map(e => e.theirs);
      rigM.frontFeet = forelegs.map(p => p.marker);
      rigM.frontChains = forelegs.map(p => rigM.parts[p.key]).filter(Boolean);
    }
    rigM.walkContacts = Object.values(rigB.parts).some(p => p.limbKind==='leg') &&
      ![rigA,rigB].some(r => Object.values(r.parts).some(p => p.limbKind==='leg' && p.short));
    settleFeet(M, rigB, rigM, notes, loose);
  }
  // Feet down where the legs pair; else (G1) this model's own soles go down as the donor stands or hovers.
  let ground = null;
  if (rigB.ok && rigA.ok && feet !== 'free') {
    const hasLegs = rig => Object.values(rig.parts || {}).some(part => part.limbKind === 'leg');
    // Short legs on either side (one or two joints, R1: a rat's legs end at the shin, a pig's leg is one bone) have no foot joint to
    // stand on: this model's own soles go down, as G1's.
    const shortLegs = [rigB, rigA].some(rig => Object.values(rig.parts || {}).some(part => part.limbKind === 'leg' && part.short));
    if (!whole.reason && !shortLegs && hasLegs(rigB) && hasLegs(rigA) && hasLegs(rigM)) { feetDown(M, D, rigB, rigA, rigM, loose, travel, trackMode); ground = 'feet'; }
    // A legless flyer on a winged donor rises with the donor's body by the standing heights' ratio (as Jump height does):
    // the leg-travel ratio means nothing between bodies whose legs do not pair (plan step 10 fix).
    else ground = solesDown(M, D, model, rigB, rigA, rigM, loose, travel, trackMode, () => visibleStandHeight(model) / visibleStandHeight(D));
    // A rider on a root of its own comes down to the ground where the donor's does (riderDown).
    if (ground === 'feet') riderDown(M, D, rigA, rigB, id => remap.get(newId(id)), treeA, 0.01 * rigB.hipHeight);
  }
  // The terminal marker on some four-link legs is a moving skin carrier.
  // Its pivot can stand well above the mesh sole on only one rig.
  // A leg that takes the donor's arm is no walking leg: its donor end is a hand, not a sole.
  const walkingLegs=limbEntries.filter(e=>e.own.limbKind==='leg' && e.theirs.limbKind==='leg');
  const matchingFourLinkLegs = walkingLegs.length === 4 && walkingLegs.every(({own, theirs}) =>
    own.joints.length === 4 && theirs.joints.length === 4 &&
    own.joints.every((id, k) => ownById.get(id).Name === donorById.get(theirs.joints[k]).Name));
  if (feet !== 'free' && matchingFourLinkLegs && walkingLegs.every(({theirs}) => donorById.get(theirs.marker).Translation?.Keys?.length)) {
    const stand=standSequenceIndex(M), reference={frame:M.Sequences[stand].Interval[0],sequence:stand};
    const fittedTree=nodeIndex(M), fitted=walkingLegs.map(({theirs})=>{
      const source=solePoint(D,rigA,treeA,theirs.marker), id=donorMap[theirs.marker];
      const sole=solePoint(M,{reference},fittedTree,id);
      return {source,sole,joint:theirs.marker,id,part:{joints:theirs.joints.slice(-3).map(j=>donorMap[j]),marker:id}};
    });
    if (fitted.every(f=>f.source&&f.sole)) for (const [si,s] of M.Sequences.entries()) {
      if(!/^(walk|stand|attack)/i.test(s.Name) || !s.Interval)continue;
      const [a,b]=s.Interval, ts=new Set([a,b]);
      for(let k=1;a+Math.round(k*1000/60)<b;k++)ts.add(a+Math.round(k*1000/60));
      const times=[...ts].sort((x,y)=>x-y), heights=fitted.map(()=>[]);
      for(const f of times){
        const d=sampleNodeMatrices(D,f,si),m=sampleNodeMatrices(M,f,si);
        const dz=fitted.map(x=>x.source.clone().applyMatrix4(d.get(x.joint)).z);
        const mz=fitted.map(x=>x.sole.clone().applyMatrix4(m.get(x.id)).z);
        const ground=Math.min(...mz),floor=Math.min(...dz);
        fitted.forEach((x,j)=>heights[j].push(ground+(dz[j]-floor)*travel-mz[j]));
      }
      fitted.forEach((x,j)=>fitWalkContacts(M,si,[x.part],times,heights[j],.01*rigB.hipHeight,0,true,trackMode));
    }
  }
  // The weapon's skin and attachments, baked onto the hand, go onto the donor's weapon bone where the hand
  // holds them at the result's reference moment (the first frame of its Stand).
  const resultStand = standSequenceIndex(M);
  let weaponHeld = false;
  if ((weaponVertices.length || weaponMoves.length) && resultStand >= 0) {
    const m = sampleNodeMatrices(M, M.Sequences[resultStand].Interval[0], resultStand), toWeapon = safeInverse(m.get(remap.get(newId(donorWeapon)))), turns = new Map();
    // The weapon bone has no inverse there (scaled to nothing, or not finite): the weapon stays on the hand it was baked onto.
    if (!toWeapon) {
      weaponHeld = true;
      holdWeaponOnHand(remap.get(newId(donorWeapon)), weaponVertices.map(([geoset, v, hand]) => [geoset, v, remap.get(hand)]), weaponMoves.map(([node, hand]) => [node, remap.get(hand)]));
      weaponSkip = "The donor's weapon bone is scaled to nothing at the reference moment: the weapon stays in the hand.";
    } else {
    const weaponFit = explicitGrip && !mountedPair && !weaponSwap.length && fitHeldEquipment({model:M, own:model, donor:D, gripBranches, weaponVertices, weaponMoves,
      donorWeapon, donorMap, rigA, rigB, treeA, treeB, matrices:m, remap, donorStand:donorStandD,
      plateNormal:wristPlateNormal, reposeAbout, keep:keepSet, wristGrip:fix?.wristGrip});
    // Auto fix `markers`: the corrected markers are of use only where this fit ran on them (transplantSkeleton, below).
    if (markersCorrected && weaponFit) fixed.markers = true;
    const turnFrom = hand => { const id = remap.get(hand); if (!turns.has(id)) turns.set(id, toWeapon.clone().multiply(weaponFit || new Matrix4()).multiply(m.get(id))); return turns.get(id); };
    for (const [geoset, v, hand] of weaponVertices) {
      const t = turnFrom(hand);
      geoset.Vertices.set(v3(geoset.Vertices.subarray(v * 3, v * 3 + 3)).applyMatrix4(t).toArray(), v * 3);
      if (geoset.Normals?.length === geoset.Vertices.length) geoset.Normals.set(v3(geoset.Normals.subarray(v * 3, v * 3 + 3)).transformDirection(t).toArray(), v * 3);
    }
    for (const [node, hand] of weaponMoves) node.PivotPoint.set(v3(node.PivotPoint).applyMatrix4(turnFrom(hand)).toArray());
    }
  }
  // Safety net: nothing that is not a finite number leaves the engine; what was held is said in the report.
  orderKeys(M);
  const held = holdNonFinite(M, model);
  if (held.vertices || held.pivots || held.keys) notes.push(`Parts of the result were not a number (${held.vertices} vertices, ${held.pivots} pivots, ${held.keys} keys): they are held at rest.`);
  let bowHands = null;
  if (fix?.surfaceGrip && bowBones.size && independentWeapon && !weaponHeld && !weaponSwap.length && weaponVia != null) {
    const arms = Object.values(rigA.parts).filter(p=>p.limbKind==='arm' && donorMap[p.marker]!=null)
      .map(p=>({id:p.marker,result:donorMap[p.marker],own:limbEntries.find(e=>e.theirs.marker===p.marker)?.own.marker}));
    bowHands = fitIndependentBowGrip({model:M,own:model,donor:D,ownStand,stand:resultStand,ownBones:bowBones,
      ownHand:weaponVia,preferred:targetOf(weaponVia).donor,arms,donorWeapon,resultWeapon:donorMap[donorWeapon],ownTree:treeB,donorTree:treeA,hipHeight:rigA.hipHeight});
  }
  // Arms above the floor: the model's longer arm, weapon or shield turns up at the shoulder where it would dip (feet planted).
  let bend = [];
  if (floor === 'bend' && rigB.ok && rigA.ok && ground) {
    const mapped = part => ({ key: part.key, joints: part.joints.map(id => remap.get(newId(id))).filter(id => id != null && M.Nodes[id]) });
    const parts = Object.values(rigA.parts || {}), own = part => ({ key: part.key, joints: part.joints });
    // A supporting palm keeps the donor's stride as its elbow flexes to clear the sole plane.
    const forelegs = new Set(limbEntries.filter(e => e.own.limbKind === 'arm' && e.theirs.limbKind === 'leg').map(e => e.theirs.key));
    const arms = parts.filter(p => p.limbKind === 'arm' || forelegs.has(p.key));
    const legs = parts.filter(p => p.limbKind === 'leg' && !forelegs.has(p.key));
    let lo = Infinity, hi = -Infinity;
    for (const g of model.Geosets || []) for (let i = 2; i < g.Vertices.length; i += 3) { lo = Math.min(lo, g.Vertices[i]); hi = Math.max(hi, g.Vertices[i]); }
    // A homologous tail can be longer than the donor's. Use the same
    // skinned-surface floor solve for the articulated tail branch.
    const tailIds=tailLine.map(j=>jointTarget.get(j)).filter(j=>/tail/i.test(donorById.get(j)?.Name));
    // Winged donors can tuck their legs while airborne. Their tail keeps the donor's rotation.
    if (tailIds.length >= 2 && legPairs(rigB) > 0 && legPairs(rigA) > 0 && !rigA.parts.wingL && !rigA.parts.wingR) {
      const tail={key:'tail',joints:tailIds};
      bendArmsAboveFloor(M,{trackMode,ownHeight:hi-lo,arms:[mapped(tail)],legs:legs.map(mapped),weapon:{},tailFloor:true,
        donor:{model:D,arms:[tail],legs:legs.map(own),size}});
    }
    bend = bendArmsAboveFloor(M, {
      trackMode, ownHeight: hi - lo, arms: arms.map(p => ({ ...mapped(p), support: forelegs.has(p.key) })), legs: legs.map(mapped),
      weapon: { supportGear:supportGear.map(n => n.ObjectId), bone: donorWeapon != null ? remap.get(newId(donorWeapon)) ?? null : null, swap: weaponSwap, ...(bowHands ? {hands:bowHands} : {}) },
      // A paw serves as a foot. Its support plane is the recipient's sole plane.
      donor: { model: D, arms: arms.filter(p => !forelegs.has(p.key)).map(own), legs: legs.map(own), weapon: donorWeapon ?? null, size },
    });
  }
  if (wristPositions.size || unweightedArms.size) fitArmSurfaces(M,model,D,rigB,rigA,treeB,treeA,limbEntries,donorMap,trackMode);
  for (const motion of rigM.supportShifts || []) motion.restore();
  if (rigM.supportShifts?.length && floor === 'bend') {
    const chains = limbEntries.filter(e => e.theirs.limbKind==='leg').map(e=>({
      own:e.theirs.joints.map(j=>donorMap[j]), donor:e.theirs.joints,
      ratio:e.own.length/Math.max(1,e.theirs.length)
    }));
    const soles = soleReader(model,rigB,ownStand);
    if (soles) {
      const contact = followSupportFeet(M,D,chains,soles.standSole,supportGear.map(n=>n.ObjectId),!!supportSkin?.fitFeet,rigB.hipHeight,trackMode);
      for (const {node,index} of rigM.supportShifts) {
        const curve=contact.get(index);
        if (curve) addHeight(M,node,M.Sequences[index].Interval,curve.frames,curve.values);
      }
    }
  }
  if (!cloakToTail && fabric.size && rigB.parts.tail && floor === 'bend' && ground) {
    const joints=[...fabric.keys()].filter(id=>fabric.get(id).root || model.Nodes[id].Rotation?.Keys?.length).map(id=>remap.get(id));
    const legs=Object.values(rigA.parts).filter(p=>p.limbKind==='leg').map(p=>({key:p.key,joints:p.joints.map(j=>donorMap[j]).filter(j=>j!=null)}));
    const source=[...fabric.values()].find(match=>match.root).source;
    const donorLegs=Object.values(rigA.parts).filter(p=>p.limbKind==='leg');
    bendArmsAboveFloor(M,{trackMode,ownHeight:rigB.hipHeight,arms:[{key:'tail',joints}],legs,weapon:{},tailFloor:true,fallingSurface:true,
      donor:{model:D,arms:[{key:'tail',joints:[source]}],legs:donorLegs,size}});
  }
  if (matchingFourLinkLegs) fitTailPlate(M, model, rigB, treeB, trackMode);
  if (droppedWeapon?.used && donorMap[droppedWeapon.driver] != null) fitDroppedBlade(M,reflected,droppedWeapon,donorMap[droppedWeapon.driver],travel);
  if (fix?.surfaceGrip && !bowHands && !mountedPair && !weaponHeld && !weaponSwap.length) {
    orientHeldSurface({model:M, own:model, donor:D, rigA, rigB, treeA, donorWeapon, donorMap,
      weaponVertices, remap, ownHand:weaponVia, donorStand:donorStandD, resultStand, trackMode});
  }
  for (const refresh of rigidSockets) refresh();
  if (fix?.looseAxis && detachedWeapons.size === 1 && !weaponHeld && !weaponSwap.length && !mountedPair &&
      resultStand >= 0 && donorStandD >= 0) {
    const [loose] = detachedWeapons;
    const item = wholeItems.get(loose);
    const vertices = item ? item.vertices.map(([g, v]) => [M.Geosets[g], v]) : weaponVertices;
    const hand = limbEntries.find(entry => entry.own.marker === rideOf.get(loose))?.theirs;
    const arm = Object.values(rigA.parts).find(part => part.weapon && part.marker === donorWeapon) ?? hand;
    const carrier = vertices.length ? vertexBones(vertices[0][0], vertices[0][1])[0] : null;
    if (arm?.weapon && carrier != null &&
        alignLooseItem(M, D, arm, vertices, item ? [] : weaponMoves, carrier, resultStand, donorStandD)) fixed.looseAxis = true;
  }
  if (fix?.seatLooseGrip && wholeItems.size === 1 && !weaponHeld && !weaponSwap.length) {
    const item = wholeItems.values().next().value;
    const hand = limbEntries.find(entry => entry.own.marker === item.hand);
    if (hand && seatLooseGrip(M, model, D, item, hand, ownStand, donorMap, constantTrack)) fixed.seatLooseGrip = true;
  }
  if (riderSeat) fixed.riderSeat = true;
  const recipientParts = new Map(limbEntries.map(({own,theirs}) => [theirs.key,own.key]));
  const frames = new Map();
  for (const {node,native,turn,role} of bindNodes) {
    if (!native || !turn) continue;
    frames.set(node.ObjectId,{native,turn,pivot:v3(node.PivotPoint),part:recipientParts.get(role)});
  }
  const anchors = new Map();
  for (const {own,theirs} of limbEntries) {
    const root = M.Nodes[donorMap[theirs.joints[0]]];
    if (!root) continue;
    const anchor = frames.get(root.Parent);
    if (anchor && anchor.part !== own.key) anchors.set(own.key,anchor);
  }
  const sourceParts = new Map(Object.values(rigB.parts || {}).flatMap(part=>part.joints.map(id=>[id,part.key])));
  const partOfSkin = id => {
    for (const ancestor of treeB.ancestors(id,true)) {
      if (weaponBones.has(ancestor)) return null;
      if (sourceParts.has(ancestor)) return sourceParts.get(ancestor);
    }
    return null;
  };
  const donorPose = finishDonorPose(M,model,frames,{
    enabled:!!fix?.donorPose,
    measure:fix?.donorPose ? storedPoseClearance(model,partOfSkin,rigB.hipHeight || 1) : null,
    anchors, partOfSkin,
  });
  if (!donorPose.enabled || donorPose.retainedOwn) for (const id of Object.keys(reposeOut)) delete reposeOut[id];
  if (fix?.seatWeapon && rigA.ok && rigB.ok) {
    const seating = seatWeapon(M,model,reflected,rigB,rigA,donorMap,limbEntries,keepSet);
    if (seating) fixed.seatWeapon = seating;
  }
  // Weapon in hand (plan step 9): the weapon no further from the hand than the donor's, while the donor holds its own;
  // never with Seat (a seated weapon is on the hand already); before the second hand, which then reaches the moved weapon.
  if (fix?.gripInHand && !fix?.seatWeapon && rigA.ok && rigB.ok) {
    const kept = keepInHand(M,model,reflected,rigB,rigA,donorMap,limbEntries,keepSet);
    if (kept) fixed.gripInHand = kept;
  }
  // Two-hand grip (plan step 7): the other hand onto the weapon in the animations where the donor holds it with both
  // hands, unless Seat's own second hand already acted, or the bow grip above already fitted the holding palms per
  // animation (bowHands: it also moves a hand off the shaft where the donor switches hands; a second pull undid that).
  if (fix?.surfaceGrip && rigA.ok && rigB.ok && !bowHands && !fixed.seatWeapon?.some(item => item.support)) {
    const second = secondHandOnWeapon(M,model,reflected,rigB,rigA,donorMap,limbEntries,keepSet);
    if (second) fixed.secondHand = second;
  }
  let engine2Report = null;
  // Engine 2 (src/transplant-engine2.js): the paired limbs re-posed by the donor's bone directions and end spots.
  if (engine === 2 && rigA.ok && rigB.ok) {
    try { engine2Report = engine2Pose(M, D, { limbs: limbEntries, donorMap, rigA, rigB, model, regions }); }
    catch (error) { notes.push(`Engine 2 could not re-pose this pair: ${error.message}`); }
    clearTransferCache(M);
  }
  const cloth = nativeCloth(M,model,rigB,rigA,donorMap);
  const ammo = ammoFollowsDonor(M,model,reflected,rigA,rigB,donorMap);
  if (ammo) fixed.ammunition = ammo;
  if (cloth.vertices) fixed.nativeCloth = cloth.chains;
  const clothTops = new Set([...keepSet,...cloth.chains.flatMap(c => c.tops)]);
  if (rigA.ok && rigB.ok && rigB.parts.chest && rigA.parts.chest)
    fitSplitCape(M,model,reflected,rigB,rigA,donorMap[rigA.parts.chest.marker],clothTops);
  if (extents) for (let i = 0; i < M.Sequences.length; i++) newSequenceExtents(M, i);
  holdExtents(M);
  updateCounts(M);

  // Poor fit (docs/agent-tasks/xfer-transplant-fixes.md): a hard reason, the hips or an arm, leg or wing riding still, or
  // under half of the body following. One share line, one sentence per cause, then the hard reasons and the notes.
  // Also a body plan this model cannot follow on as many legs (overnight cross-kind class U): the donor carries its head on
  // an upper body of its own (a chest with two arms: a centaur, the Lobstrokk, the Crypt Fiend) and this model has neither
  // chest nor arms (a wolf, a hydra): its head follows the donor's head with nothing under it (a Dire Wolf's on the
  // Lobstrokk 66 deg off).
  const limbsOf = (rig, kind) => Object.values(rig.parts || {}).filter(part => part.limbKind === kind).length;
  const noUpper = !lowerBodyOnly && rigA.ok && rigB.ok && !whole.reason && !!rigA.parts.chest && !!rigA.parts.head && !!rigB.parts.head && limbsOf(rigA, 'arm') >= 2 && !rigB.parts.chest && limbsOf(rigB, 'arm') === 0;
  const changingBowHands = new Set((bowHands?.Keys || []).map(k=>k.Vector[0]).filter(id=>id>=0)).size > 1;
  const fit = hard.length || changingBowHands || livingForm || whole.reason || noUpper || still.some(key => key === 'hips' || /^(arm|leg|wing)/.test(key)) || follows < 0.5 ? 'poor' : 'good';
  const reasons = [`${Math.round(follows * 100)}% of the body follows the donor.`];
  if (gaitSources.size) reasons.push("The two models stand on a different number of legs. The model steps with the donor's gait, but their stances differ.");
  else if (whole.reason) reasons.push("The two models stand on a different number of legs: this model's hips and legs ride the donor's body without moving by themselves.");
  if (changingBowHands) reasons.push("The donor swings its weapon between both hands. This model carries a bow with a single grip.");
  if (livingForm) reasons.push("Most of the model's visible standing form is rigid. It follows the donor's body as one piece.");
  if (noUpper) reasons.push("The donor carries its head on an upper body (a chest with arms) this model does not have: this model's head follows the donor's head with nothing under it.");
  const listed = still.filter(key => !(whole.reason && !gaitSources.size && (key === 'hips' || /^leg/.test(key))));
  if (listed.length) reasons.push(`No counterpart in the donor: ${listed.map(key => transferPartLabel(key).toLowerCase()).join(', ')}. They ride the donor's body without moving by themselves.`);
  reasons.push(...hard, ...notes);
  const extrasOut = [...extras.values()].map(({ bones, ...rest }) => {
    const source = secondary.get(rest.id)?.driver ?? extraMatch.get(rest.id);
    return { ...rest, follows:donorById.get(source)?.Name ?? null };
  });
  return {
    model: M,
    report: {
      fit, reasons, follows, still, notes, actor: donorActor, converted: convertedKeys, extras: extrasOut, riders: ridersOut.map(rider => ({ ...rider, follows: extraMatch.has(rider.id) ? donorById.get(extraMatch.get(rider.id))?.Name ?? null : null })), mirrorOffer, twins: twin.size, deathSwap, weaponSwap, bend,
      weapon: { extras: [...weaponExtras], bone: donorWeapon != null ? remap.get(newId(donorWeapon)) ?? null : null, rides: weaponRides && !weaponHeld, vertices: new Set(weaponVertices.map(([g, v]) => `${M.Geosets.indexOf(g)}:${v}`)).size, note: weaponSkip },
      counts: {
        sequences: M.Sequences.length, ground, donorJoints: [...M.Bones, ...M.Helpers].filter(n => !Object.values(ownMap).includes(n.ObjectId)).length,
        ownJointsKept: Object.keys(ownMap).filter(id => JOINT_KEYS.some(k => (model[k] || []).includes(ownById.get(Number(id))))).length,
        attachments: (M.Attachments || []).length, events: (M.EventObjects || []).length, emitters: EFFECT_KEYS.reduce((n, k) => n + (M[k] || []).length, 0),
        vertices: (M.Geosets || []).reduce((n, g) => n + g.Vertices.length / 3, 0), bakedVertices: baked, sizeRatio: size, travel, ridesStill, skin: skinCounts, posture,
      },
      // Per part of this model: matched to a donor part or not, and which (never fail silently: the window shows it on the part).
      parts: Object.fromEntries(Object.values(rigB.parts || {}).map(part => {
        const entry = entries.find(item => item.own.key === part.key), matched = !still.includes(part.key);
        return [part.key, { matched, donor: entry?.theirs?.key ?? null, ...(matched ? {} : { reason: `The donor has no ${transferPartLabel(part.key).toLowerCase()}. Keeps its own movement.` }) }];
      })),
      ownNodes: ownMap, donorNodes: donorMap, repose: reposeOut, donorPose, ...(fix ? { autoFix: fixed } : {}), ...(engine === 2 ? { engine2: engine2Report } : {}),
    },
    ...(markersCorrected && !fixed.markers ? { markersUnused: true } : {}),
  };
}

/** The transplant (see `transplantRun` above for the options and the report). Auto fix `markers` corrects the Hand and
 * Weapon markers the weapon fit reads. Where no weapon fit ran on them, the corrected markers would only move the result's
 * own attachment points for nothing: the transplant is then built without that key, exactly as the plain one is. */
export function transplantSkeleton(model, donor, options = {}) {
  // What you see is what you get (owner 26 Nov): the donor is read in the form its shown animation shows (`donorSequence`,
  // the donor view's animation; else its Stand), and only that form's animations are donated. A model of one form is
  // used as it is.
  const { donorSequence = null, method = null, mix = null, ...rest } = options;
  const form = transferForm(donor, Number.isInteger(donorSequence) ? donorSequence : undefined);
  const all = (donor.Sequences || []).map((_, index) => index).filter(index => donor.Sequences[index]?.Interval);
  const formOnly = form.key != null && form.sequences.length && form.sequences.length < all.length;
  const shownDonor = formOnly ? { ...donor, Sequences: form.sequences.map(index => donor.Sequences[index]) } : donor;
  const made = transplantOnce(model, shownDonor, { ...rest, ...methodOptions(method, mix, rest) });
  followCheck(made, shownDonor);
  // Owner, 4 Dec 2026: "file sizes cannot inflate due to transfers". The fits above sample at 1/30 s; keys the motion
  // does not need go (src/track-prune.js), so the result plays the same and saves at a normal size.
  if (made.model) made.report.prunedKeys = pruneUnneededKeys(made.model);
  made.report.form = { key: form.key, sequences: form.sequences.map(index => donor.Sequences[index]?.Name), left: formOnly ? all.filter(index => !form.sequences.includes(index)).map(index => donor.Sequences[index]?.Name) : [] };
  return made;
}
function transplantOnce(model, donor, options) {
  const made = transplantRun(model, donor, options);
  if (made.detachedUnused) return transplantOnce(model, donor, { ...options, autoFix: { ...autoFixOptions(options.autoFix), detached: false, looseAxis: false, seatLooseGrip: false } });
  if (!made.markersUnused) return made;
  return transplantOnce(model, donor, { ...options, autoFix: { ...autoFixOptions(options.autoFix), markers: false } });
}

/** A matched limb that stayed still in the result although the donor's moved (the Footman whose legs did not walk): marked
 * in `report.parts` (`still`, with a reason), checked in the first walk, else the first animation where the donor limb
 * moves. Movement: the limb end's largest distance from its average place over the animation, against hip height. */
function followCheck(made, donor) {
  const parts = made.report.parts, M = made.model;
  if (!parts) return;
  try {
    const standM = standSequenceIndex(M), standD = standSequenceIndex(donor);
    const rigM = transferRig(M, { sequence: standM >= 0 ? standM : undefined }), rigD = transferRig(donor, { sequence: standD >= 0 ? standD : undefined });
    if (!rigM.ok || !rigD.ok) return;
    const reach = (model, rig, key, index) => {
      const part = rig.parts[key], seq = model.Sequences[index];
      if (!part || !seq?.Interval) return 0;
      const node = allNodes(model).find(item => item.ObjectId === part.marker), pivot = v3(nodePivot(model, node, part.marker)), points = [];
      for (let k = 0; k <= 8; k++) points.push(pivot.clone().applyMatrix4(sampleNodeMatrices(model, seq.Interval[0] + (seq.Interval[1] - seq.Interval[0]) * k / 8, index).get(part.marker)));
      const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
      return Math.max(...points.map(p => p.distanceTo(middle))) / Math.max(1e-6, rig.hipHeight);
    };
    const order = seqs => [...seqs.keys()].sort((a, b) => Number(!/^walk/i.test(seqs[a].Name || '')) - Number(!/^walk/i.test(seqs[b].Name || '')));
    for (const [key, entry] of Object.entries(parts)) {
      if (!entry.matched || !/^(arm|leg|wing|tail)/.test(key)) continue;
      const theirs = [entry.donor, entry.donor && entry.donor.replace(/^(arm|leg|wing)([LR])/, (_, kind, side) => kind + (side === 'L' ? 'R' : 'L'))].filter(Boolean);
      for (const index of order(donor.Sequences || [])) {
        const name = donor.Sequences[index]?.Name, mine = (M.Sequences || []).findIndex(seq => seq.Name === name);
        if (mine < 0) continue;
        const moves = Math.max(...theirs.map(other => reach(donor, rigD, other, index)));
        if (moves < 0.15) continue;
        if (reach(M, rigM, key, mine) < 0.02) Object.assign(entry, { still: true, reason: 'This part did not follow the donor.' });
        break;
      }
    }
  } catch { /* the check only adds marks */ }
}

/** The methods (owner 26 Nov): 'A' turns each joint as the donor's turns (engine 1); 'B' matches the donor's pose (engine 2,
 * every part); 'mix' picks per part ({armL, armR, legL, legR, weapon}: 'A' or 'B', or 1 or 2) with `animations`
 * ({animation name: the same}) for animations with their own choice. No method: the older `engine` / `regions` options. */
export function methodOptions(method, mix, { engine, regions } = {}) {
  const code = value => value === 'B' || value === 2 ? 2 : value === 'A' || value === 1 ? 1 : null;
  const choice = source => Object.fromEntries(Object.entries(source || {}).filter(([key]) => key !== 'animations').map(([key, value]) => [key, code(value)]).filter(([, value]) => value));
  if (method === 'A') return { engine: 1, regions: null };
  if (method === 'B') return { engine: 2, regions: { armL: 2, armR: 2, legL: 2, legR: 2, weapon: 2 } };
  if (method === 'mix') {
    const animations = Object.fromEntries(Object.entries(mix?.animations || {}).map(([name, value]) => [name, choice(value)]));
    const base = choice(mix);
    const any = Object.values(base).includes(2) || Object.values(animations).some(value => Object.values(value).includes(2));
    return any ? { engine: 2, regions: { ...base, ...(Object.keys(animations).length ? { animations } : {}) } } : { engine: 1, regions: null };
  }
  return { engine: engine ?? 1, regions: regions ?? null };
}

/** The ground the feet stand on in the result's reference pose, against the open model's own:
 * the body joint comes down or up by the difference, in every animation. */
function groundShift(M, rigM, rigB) {
  const legs = Object.values(rigM.parts || {}).filter(part => part.limbKind === 'leg');
  if (!legs.length || !rigB.ok) return 0;
  return rigB.ground - rigM.ground;
}
/** The joint that moves the body up and down. When the body joint hangs under a joint that is moved anyway (a parentless
 * donor joint in `loose`), moving both moved the body twice: then it is the topmost joint above the body joint whose
 * position keys are not on a global sequence (else the body joint), and the joints on that line are not moved again.
 * Otherwise (no joint above it, or only the open model's own) the body joint alone, as before. */
function bodyMover(M, body, loose = []) {
  const joint = node => node && JOINT_KEYS.some(key => (M[key] || []).includes(node)), line = [body];
  for (let parent = M.Nodes[body]?.Parent; parent != null && parent !== -1 && joint(M.Nodes[parent]); parent = M.Nodes[parent].Parent) line.unshift(parent);
  const free = id => !(M.Nodes[id]?.Translation?.Keys?.length && isGlobalTrack(M.Nodes[id].Translation, M));
  if (!line.some(id => id !== body && loose.includes(id))) return { mover: body, line: new Set([body]) };
  return { mover: line.find(free) ?? body, line: new Set(line) };
}
/** The nodes that carry a height for `ids`: each one, unless it moves by position keys on a global sequence (they take no
 * keys per animation: Kil'jaeden's cinematic body joint bobs on one) and carries no skin, then the nodes hanging from it,
 * which moves all it holds. Others are returned as they are. */
function heightCarriers(M, ids) {
  const skinned = new Set();
  for (const geoset of M.Geosets || []) {
    const count = (geoset.Vertices?.length || 0) / 3, skin = geoset.SkinWeights;
    for (let v = 0; v < count; v++) for (const id of skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || [])) skinned.add(id);
  }
  const out = new Set(), seen = new Set();
  const visit = id => {
    if (seen.has(id)) return; seen.add(id);
    const node = M.Nodes[id];
    if (!node || !(node.Translation?.Keys?.length && isGlobalTrack(node.Translation, M)) || skinned.has(id)) { out.add(id); return; }
    for (const child of M.Nodes) if (child && child.Parent === id && child.ObjectId !== id) visit(child.ObjectId);
  };
  for (const id of ids) visit(id);
  return [...out];
}
function shiftBody(M, body, dz, loose = []) {
  if (Math.abs(dz) < 1e-3) return;
  for (const id of new Set([...heightCarriers(M, [body]), ...loose])) shiftNode(M, id, dz);
  clearTransferCache(M);
}
function shiftNode(M, id, dz) {
  const node = M.Nodes[id];
  if (!node) return;
  // In the parent's rest frame (a body joint usually has no parent).
  const shift = new Vector3(0, 0, dz);
  if (node.Translation?.Keys?.length && !isGlobalTrack(node.Translation, M)) {
    for (const k of node.Translation.Keys) { k.Vector = like(k.Vector, new Vector3().fromArray(k.Vector).add(shift).toArray()); if (node.Translation.LineType === 3) { if (k.InTan) k.InTan = like(k.InTan, new Vector3().fromArray(k.InTan).add(shift).toArray()); if (k.OutTan) k.OutTan = like(k.OutTan, new Vector3().fromArray(k.OutTan).add(shift).toArray()); } }
    for (const sequence of M.Sequences) if (keyable(sequence) && !keysInInterval(node.Translation, sequence.Interval).length) {
      const k = { Frame: sequence.Interval[0], Vector: like(node.Translation.Keys[0].Vector, shift.toArray()) };
      if (node.Translation.LineType >= 2) { k.InTan = like(k.Vector, [0, 0, 0]); k.OutTan = like(k.Vector, [0, 0, 0]); }
      node.Translation.Keys.push(k);
    }
    node.Translation.Keys.sort((a, b) => a.Frame - b.Frame);
  } else if (!node.Translation?.Keys) node.Translation = { LineType: 0, GlobalSeqId: null, Keys: [...new Set(M.Sequences.filter(keyable).map(sequence => sequence.Interval[0]))].sort((a, b) => a - b).map(frame => ({ Frame: frame, Vector: new Float32Array(shift.toArray()) })) };
}
/** Feet down (owner's pick, 19 Nov 2026): per moment, the body joint and every parentless donor joint move up or down
 * by the same amount so the lower foot stands as high above the ground as the donor's lower foot, times `travel`.
 * The change is added onto their existing translation keys, linear in time between shared breakpoints (their own
 * key frames, more only where the change bends); curves are split exactly (de Casteljau), so how the totem root
 * moves against the body is unchanged. */
function feetDown(M, D, rigB, rigA, rigM, loose, travel, trackMode) {
  clearTransferCache(M);
  if (!rigM.ok) return;
  const legsOf = rig => Object.values(rig.parts).filter(part => part.limbKind === 'leg').map(part => part.marker);
  const feetM = legsOf(rigM), feetA = legsOf(rigA);
  if (!feetM.length || !feetA.length) return;
  const donorById = new Map(allNodes(D).map(n => [n.ObjectId, n]));
  const lowest = (model, byId, feet, ground, sequence, frame) => { const m = sampleNodeMatrices(model, frame, sequence); return Math.min(...feet.map(id => v3(nodePivot(model, byId(id), id)).applyMatrix4(m.get(id)).z)) - ground; };
  heightPerMoment(M, D, rigM, loose, 0.01 * rigB.hipHeight, (index, donorIndex) =>
    frame => lowest(D, id => donorById.get(id), feetA, rigA.ground, donorIndex, frame) * travel - lowest(M, id => M.Nodes[id], feetM, rigB.ground, index, frame), null, trackMode);
}
/** Soles down (G1, xfer-overnight.md): the legs are not paired (another number of legs, or one model has none), so the
 * result has no feet of the donor's to stand on. Per moment the body moves so this model's own sole stands as the donor
 * does: with a legged donor, as high above the ground as the donor's lower foot (times `travel`) plus where the sole
 * stands in this model's own Stand; with a legless donor (a Naga, a hovering Banshee), at its own Stand height plus the
 * donor body joint's rise from its Stand (times `travel`), so a flying donor's model flies.
 * The sole: the lowest vertex this model's legs carry, else (no legs) the 2nd percentile of its living body's heights.
 * A donor whose legs are short (one or two joints, R1: a rat's legs end at the shin) has no foot joint either: its rise
 * is its own sole's (the same reading) above where that sole stands in its Stand. */
function solesDown(M, D, model, rigB, rigA, rigM, loose, travel, trackMode, standRatio = () => travel) {
  clearTransferCache(M);
  if (!rigM.ok) return null;
  const ownStand = standSequenceIndex(model), donorStand = standSequenceIndex(D);
  if (ownStand < 0 || donorStand < 0) return null;
  const own = soleReader(model, rigB, ownStand);
  if (!own) return null;
  const { soleOf, sample, standSole: ownSole } = own;
  const donorById = new Map(allNodes(D).map(n => [n.ObjectId, n]));
  const legsA = Object.values(rigA.parts || {}).filter(part => part.limbKind === 'leg');
  const feetA = (rigM.frontFeet?.length ? rigM.frontFeet : legsA.map(part => part.marker)).filter(id => donorById.has(id));
  const pivotZ = (id, m) => v3(nodePivot(D, donorById.get(id), id)).applyMatrix4(m.get(id)).z;
  const donorBody = rigA.body != null && donorById.has(rigA.body) ? rigA.body : null;
  if (!feetA.length && donorBody == null) return null;
  const bodyRest = donorBody != null ? pivotZ(donorBody, sampleNodeMatrices(D, D.Sequences[donorStand].Interval[0], donorStand)) : 0;
  // A legless model hovers on the donor's body: when the donor has no feet, and when the donor is a flyer (a wing pair; plan
  // step 10, owner: "jumps up and down while the donor remains stable"): its dangling, tucking feet are no ground, and this
  // model's lowest point (a wingtip, the tail) is no sole.
  const wingedDonor = !!(rigA.parts?.wingL && rigA.parts?.wingR) && donorBody != null;
  if ((!feetA.length || wingedDonor) && !Object.values(rigB.parts).some(part => part.limbKind === 'leg') && M.Nodes[rigM.body]) {
    if (!feetA.length && [model,D].every((m,k)=>{
      const tail=(k?rigA:rigB).parts.tail, tree=nodeIndex(m);
      return tail && m.Nodes.filter(n=>n && /tail/i.test(n.Name) && tree.isAncestor(n.ObjectId,tail.marker)).length>=4;
    })) {
      const tailSurface=(m,r)=>{
        const tree=nodeIndex(m), root=r.parts.tail.joints[0], samples=[];
        for(const [gi,g] of m.Geosets.entries()){
          const ids=[];
          if(sampleGeosetAnimation(m,gi,r.reference.frame,r.reference.sequence).alpha<.5)continue;
          for(let i=0;i<g.Vertices.length/3;i++){
            const bones=vertexBones(g,i);
            if(bones.length && bones.every(id=>tree.isAncestor(id,root)))ids.push(i);
          }
          if(ids.length)samples.push({gi,ids});
        }
        return (target,f,si)=>{
          const matrices=sampleNodeMatrices(target,f,si),zs=[];
          for(const {gi,ids} of samples) {
            if(sampleGeosetAnimation(target,gi,f,si).alpha<.5)continue;
            const skin=skinGeoset(target.Geosets[gi],matrices);
            for(const id of ids)zs.push(skin[3*id+2]);
          }
          return zs.sort((a,b)=>a-b)[Math.floor(.02*zs.length)];
        };
      };
      const ownTail=tailSurface(model,rigB),donorTail=tailSurface(D,rigA);
      const base=ownTail(model,rigB.reference.frame,rigB.reference.sequence),reference=donorTail(D,rigA.reference.frame,rigA.reference.sequence);
      if (Number.isFinite(base) && Number.isFinite(reference)) {
        heightPerMoment(M,D,rigM,loose,.006*rigB.hipHeight,(si,di)=>f=>{
          const mine=ownTail(M,f,si),source=donorTail(D,f,di);
          return Number.isFinite(mine) && Number.isFinite(source) ? base+(source-reference)*travel-mine : 0;
        }, null, trackMode);
        return 'tail';
      }
    }
    // A wingtip, a trailing tentacle or a moving hem is not a supporting foot.
    // Follow the actual donor body's rise from Stand, using one fixed clearance.
    const body = m => v3(nodePivot(M,M.Nodes[rigM.body],rigM.body)).applyMatrix4(m).z;
    // A footless donor keeps the leg-travel ratio; a winged donor with feet (this model legless) the standing heights'.
    const ratio = feetA.length ? standRatio() : travel, rise = ratio > 0 && Number.isFinite(ratio) ? ratio : travel;
    const si = standSequenceIndex(M), at = M.Sequences[si].Interval[0];
    const base = body(sampleNodeMatrices(M,at,si).get(rigM.body));
    heightPerMoment(M,D,rigM,loose,0.01*rigB.hipHeight,(index,donorIndex) => frame =>
      base + (pivotZ(donorBody,sampleNodeMatrices(D,frame,donorIndex))-bodyRest)*rise -
      body(sampleNodeMatrices(M,frame,index).get(rigM.body)), null, trackMode);
    return 'hover';
  }
  const donorSole = feetA.length && legsA.some(part => part.short) ? soleReader(D, rigA, donorStand) : null;
  const donorRise = donorSole && donorSole.useLegs
    ? (donorIndex, frame) => { const sole = donorSole.soleOf(D, donorSole.sample, sampleNodeMatrices(D, frame, donorIndex)); return sole == null ? 0 : sole - donorSole.standSole; }
    : feetA.length
      ? (donorIndex, frame) => { const m = sampleNodeMatrices(D, frame, donorIndex); return Math.min(...feetA.map(id => pivotZ(id, m))) - rigA.ground; }
      : (donorIndex, frame) => pivotZ(donorBody, sampleNodeMatrices(D, frame, donorIndex)) - bodyRest;
  heightPerMoment(M, D, rigM, loose, 0.01 * rigB.hipHeight, (index, donorIndex) => frame => {
    const sole = soleOf(M, sample, sampleNodeMatrices(M, frame, index));
    return sole == null ? 0 : ownSole + donorRise(donorIndex, frame) * travel - sole;
  }, null, trackMode);
  return feetA.length ? 'soles' : 'hover';
}
/** A model's sole (G1): the vertices that make it (the living body = the geosets its Stand shows; the legs' skin when it
 * has legs), at most 1,500 of them, and where it stands in its Stand (median over twelve moments, G1b). `soleOf(target,
 * sample, matrices)` reads the same vertices in `target` (the model itself, or a result with its geosets). */
function soleReader(model, rig, standIndex) {
  const ownNodes = allNodes(model), treeB = nodeIndex(model, ownNodes), legJoint = new Set();
  for (const part of Object.values(rig.parts || {})) if (part.limbKind === 'leg') for (const id of part.joints) legJoint.add(id);
  const onLeg = new Map(), isLeg = id => { if (!onLeg.has(id)) onLeg.set(id, treeB.ancestors(id, true).some(a => legJoint.has(a))); return onLeg.get(id); };
  const stand = model.Sequences[standIndex];
  const shows = index => { const alpha = (model.GeosetAnims || []).find(item => item.GeosetId === index)?.Alpha; return !alpha?.Keys?.length || isGlobalTrack(alpha, model) || sampleShows(model, alpha, stand); };
  const legs = [], all = [];
  (model.Geosets || []).forEach((geoset, g) => {
    if (!shows(g)) return;
    const count = (geoset.Vertices?.length || 0) / 3, skin = geoset.SkinWeights;
    for (let v = 0; v < count; v++) {
      const bones = skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(geoset.Groups?.[geoset.VertexGroup?.[v]] || []);
      all.push([g, v]);
      if (legJoint.size && bones.some(isLeg)) legs.push([g, v]);
    }
  });
  const useLegs = legs.length > 0, pool = useLegs ? legs : all;
  if (!pool.length) return null;
  const at = (target, [g, v], m) => {
    const geoset = target.Geosets[g], skin = geoset.SkinWeights, x = geoset.Vertices[v * 3], y = geoset.Vertices[v * 3 + 1], z = geoset.Vertices[v * 3 + 2];
    const hd = skin?.length >= (v + 1) * 8, group = hd ? [0, 1, 2, 3].map(i => skin[v * 8 + i]) : geoset.Groups?.[geoset.VertexGroup?.[v]] || [];
    let sum = 0, total = 0;
    group.forEach((id, i) => { const w = hd ? skin[v * 8 + 4 + i] / 255 : 1, e = m.get(id)?.elements; if (!w) return; sum += (e ? e[2] * x + e[6] * y + e[10] * z + e[14] : z) * w; total += w; });
    return total > 0 ? sum / total : z;
  };
  const soleOf = (target, sample, m) => {
    const heights = sample.map(item => at(target, item, m)).filter(Number.isFinite);
    if (!heights.length) return null;
    if (useLegs) return Math.min(...heights);
    heights.sort((x, y) => x - y);
    return heights[Math.floor(0.02 * (heights.length - 1))];
  };
  // At most 1,500 vertices: the lowest 500 in the own Stand and an even share of the rest.
  const own0 = sampleNodeMatrices(model, stand.Interval[0], standIndex);
  let sample = pool;
  if (pool.length > 1500 && useLegs) {
    const ranked = pool.map(item => [item, at(model, item, own0)]).sort((x, y) => x[1] - y[1]);
    sample = [...ranked.slice(0, 500).map(([item]) => item), ...ranked.slice(500).filter((_, i) => i % Math.ceil((ranked.length - 500) / 1000) === 0).map(([item]) => item)];
  } else if (pool.length > 1500) sample = pool.filter((_, i) => i % Math.ceil(pool.length / 1500) === 0);
  // Where the sole stands in this model's own Stand: the median over twelve moments of it, not its first frame (G1b,
  // analysis-v2 class 6: the Faerie Dragon's dangling legs swing 1.3 hip heights through its Stand).
  const [standStart, standEnd] = stand.Interval;
  const standSoles = Array.from({ length: 12 }, (_, k) => soleOf(model, sample, k ? sampleNodeMatrices(model, Math.round(standStart + k / 11 * (standEnd - standStart)), standIndex) : own0)).filter(Number.isFinite).sort((x, y) => x - y);
  if (!standSoles.length) return null;
  const middle = standSoles.length >> 1, standSole = standSoles.length % 2 ? standSoles[middle] : (standSoles[middle - 1] + standSoles[middle]) / 2;
  return { useLegs, sample, soleOf, standSole };
}
/** A rider on a root of its own (humanoid r3: the Warhammer Knights' rider hangs from a parentless twin of the horse's
 * abdomen, so in Death it falls off onto the ground by its own position keys): those keys were scaled by the mount's
 * travel, and a rider seated higher on its mount than the donor's (an orc on a wolf: 1.05 of the knight's height where
 * the travel is 0.88) stopped a third of its height above the ground (Wolf Rider, Thrall, Far Seer on the Khorne Knight:
 * every limb 30-50 deg off the knight's). Per moment the rider's root moves up or down so the rider's lowest joint stands
 * as high above the ground as the donor rider's, times this rider's seat over the donor's (their lowest joints in their
 * Stand), by how far the donor's rider has come down from its seat (none while seated, all of it on the ground), so a
 * seated rider moves with its mount as before. -> true when done. */
function riderDown(M, D, rigA, rigB, mapId, treeA, tolerance) {
  clearTransferCache(M);
  const chest = rigA.parts?.chest?.marker, top = id => treeA.ancestors(id, true).at(-1);
  if (chest == null || rigA.body == null) return false;
  // A mount stands on four legs (the HD Footman's upper body hangs from a root of its own too, beside its two legs: one body).
  const root = top(chest), mover = mapId(root), legs = Object.values(rigA.parts).filter(part => part.limbKind === 'leg').length;
  if (legs < 4 || root === top(rigA.body) || mover == null || !M.Nodes[mover] || (M.Nodes[mover].Parent != null && M.Nodes[mover].Parent !== -1)) return false;
  const body = new Set(treeA.ancestors(rigA.body, true));
  const pairs = Object.values(rigA.parts).flatMap(part => part.joints).filter(id => !body.has(id) && treeA.ancestors(id, true).includes(root)).map(id => [id, mapId(id)]).filter(([, r]) => r != null && M.Nodes[r]);
  const donorStand = standSequenceIndex(D), resultStand = standSequenceIndex(M);
  if (!pairs.length || donorStand < 0 || resultStand < 0) return false;
  const donorById = new Map(allNodes(D).map(n => [n.ObjectId, n]));
  const low = (model, nodeOf, ids, index, frame) => { const m = sampleNodeMatrices(model, frame, index); return Math.min(...ids.map(id => v3(nodePivot(model, nodeOf(id), id)).applyMatrix4(m.get(id)).z)); };
  const donorLow = (index, frame) => low(D, id => donorById.get(id), pairs.map(([d]) => d), index, frame) - rigA.ground;
  const resultLow = (index, frame) => low(M, id => M.Nodes[id], pairs.map(([, r]) => r), index, frame) - rigB.ground;
  const seat = (model, index, of) => { const [a, z] = model.Sequences[index].Interval, list = Array.from({ length: 12 }, (_, k) => of(index, Math.round(a + k / 11 * (z - a)))).sort((x, y) => x - y); return (list[5] + list[6]) / 2; };
  const donorSeat = seat(D, donorStand, donorLow), resultSeat = seat(M, resultStand, resultLow);
  if (!(donorSeat > tolerance) || !(resultSeat > tolerance)) return false;
  const ratio = resultSeat / donorSeat;
  heightPerMoment(M, D, null, [], tolerance, (index, donorIndex) => frame => {
    const theirs = donorLow(donorIndex, frame), down = Math.min(1, Math.max(0, 1 - theirs / donorSeat));
    return down > 0 ? down * (theirs * ratio - resultLow(index, frame)) : 0;
  }, [mover]);
  return true;
}
/** The body joint (and the parentless donor joints) move up or down per moment by `changeOf(index, donorIndex)(frame)`
 * in every animation, added onto their keys linear between breakpoints (see `feetDown`). `only`: these nodes instead. */
function heightPerMoment(M, D, rigM, loose, tolerance, changeOf, only = null, trackMode = null) {
  const { mover, line } = only ? { mover: null, line: new Set() } : bodyMover(M, rigM.body, loose);
  const movers = (only ?? [...new Set([...heightCarriers(M, [mover]), ...loose.filter(id => !line.has(id))])]).map(id => M.Nodes[id]).filter(node => node && !(node.Translation?.Keys?.length && isGlobalTrack(node.Translation, M)));
  const donorSequences = (D.Sequences || []).filter(sequence => sequence.Interval);
  const done = new Set(); // two animations on one interval (an HD donor) share their keys: the height goes on once
  M.Sequences.forEach((sequence, index) => {
    const [a, z] = sequence.Interval || [];
    const donorIndex = D.Sequences.indexOf(donorSequences[index]);
    if (!(z > a) || donorIndex < 0 || done.has(`${a},${z}`)) return;
    done.add(`${a},${z}`);
    const cache = new Map(), measure = changeOf(index, donorIndex);
    const change = frame => {
      if (!cache.has(frame)) cache.set(frame, measure(frame));
      return cache.get(frame);
    };
    // Breakpoints: every mover's key frames inside the animation and its ends; then halves wherever the straight
    // line between two breakpoints misses the change by more than a hundredth of hip height (down to 16 ms).
    const ends = new Set([a, z]);
    for (const node of movers) for (const key of node.Translation?.Keys || []) if (key.Frame > a && key.Frame < z) ends.add(key.Frame);
    const sorted = [...ends].sort((x, y) => x - y), frames = [sorted[0]];
    const refine = (f0, f1) => {
      if (f1 - f0 <= 16) return;
      const misses = [0.25, 0.5, 0.75].some(share => { const f = Math.round(f0 + (f1 - f0) * share); return Math.abs(change(f) - (change(f0) + (change(f1) - change(f0)) * (f - f0) / (f1 - f0))) > tolerance; });
      if (!misses) return;
      const mid = Math.round((f0 + f1) / 2);
      refine(f0, mid); frames.push(mid); refine(mid, f1);
    };
    for (let i = 1; i < sorted.length; i++) { refine(sorted[i - 1], sorted[i]); frames.push(sorted[i]); }
    const values = frames.map(change);
    const walk = /^walk\b/i.test(sequence.Name) && !/swim|morph/i.test(sequence.Name);
    if (!only && rigM?.walkContacts &&
        ((walk && rigM.supportShifts) || (rigM.frontFeet?.length && /^stand\b/i.test(sequence.Name)))) {
      // The donor already articulates all four supports. Moving each knee
      // a second time introduces a bend reversal when the planted paw changes.
      const samples = new Set(frames);
      for (let f = a; f < z; f += 1000/60) samples.add(Math.round(f));
      const times = [...samples].sort((u,v) => u-v), heights = times.map(change);
      const bias = [...heights].sort((u,v) => u-v)[heights.length >> 1];
      if (!walk && rigM.frontChains?.length === 2)
        fitWalkContacts(M,index,rigM.frontChains,times,heights,tolerance,bias,false,trackMode);
      for (const node of movers) {
        if (walk && rigM.supportShifts) {
          addHeight(M,node,sequence.Interval,frames,values);
          // Fit the planted hand and its tool against the same floor first.
          rigM.supportShifts.push({node,index,restore() {
            addHeight(M,node,sequence.Interval,frames,values.map(dz=>bias-dz));
          }});
        } else addHeight(M,node,sequence.Interval,[a,z],[bias,bias]);
      }
      return;
    }
    if (walk && rigM?.walkContacts && !only) {
      const poses = new Set(frames);
      for (let t = a; t < z; t += 1000/60) poses.add(Math.round(t));
      for (const p of Object.values(rigM.parts)) for (const id of p.joints) {
        for (const key of M.Nodes[id]?.Rotation?.Keys || []) if (key.Frame > a && key.Frame < z) poses.add(key.Frame);
      }
      const times = [...poses].sort((u,v) => u-v);
      const heights = times.map(change);
      if (Math.max(...heights)-Math.min(...heights) <= tolerance) {
        for (const node of movers) addHeight(M,node,sequence.Interval,frames,values);
        return;
      }
      const bias = fitWalkContacts(M,index,Object.values(rigM.parts),times,heights,tolerance,null,false,trackMode);
      if (bias != null) {
        for (const node of movers) addHeight(M,node,sequence.Interval,[a,z],[bias,bias]);
        return;
      }
      // Within foot-contact tolerance the hips need no extra motion. Above
      // that band, spread the adjustment across the step and its loop seam.
      const median = [...heights].sort((x,y)=>x-y)[heights.length >> 1];
      const band = 1.5*tolerance, span = z-a;
      const smooth = times.map(f => {
        let sum = 0, weight = 0;
        for (let k=-4;k<=4;k++) {
          const t = a+((f-a+k*span/32)%span+span)%span;
          const w = 5-Math.abs(k);
          sum += w*change(Math.round(t)); weight += w;
        }
        // The lower-foot marker can change twice in a single contact. A
        // five-frame contact window rejects that one-frame reversal.
        let stance = 0;
        for (let k=-2;k<=2;k++) {
          const t = a+((f-a+k*1000/60)%span+span)%span;
          stance += (3-Math.abs(k))*change(Math.round(t));
        }
        stance /= 9;
        const desired = (sum/weight+median)/2;
        return Math.min(stance+band,Math.max(stance-band,desired));
      });
      for (const node of movers) addHeight(M,node,sequence.Interval,times,smooth);
      return;
    }
    for (const node of movers) addHeight(M, node, sequence.Interval, frames, values);
  });
  clearTransferCache(M);
}
/** Add a height that is linear between `frames` (`values` there; all inside `interval`) onto a node's translation keys
 * in that interval. Keys are added only at those frames, splitting curves exactly. */
/** A stepped (DontInterp) track as linear keys that hold the same values: inside each animation every key's value is keyed
 * again one millisecond before the next key. */
function unstep(M, track) {
  const keys = [...track.Keys].sort((x, y) => x.Frame - y.Frame), added = [];
  for (const sequence of M.Sequences || []) {
    const [a, z] = sequence.Interval || [];
    if (!(z >= a)) continue;
    const inside = keys.filter(key => key.Frame >= a && key.Frame <= z);
    for (let i = 0; i + 1 < inside.length; i++) {
      const hold = inside[i + 1].Frame - 1;
      if (hold > inside[i].Frame && !keys.some(key => key.Frame === hold) && !added.some(key => key.Frame === hold)) added.push({ Frame: hold, Vector: like(inside[i].Vector, Array.from(inside[i].Vector)) });
    }
  }
  track.Keys = [...keys, ...added].sort((x, y) => x.Frame - y.Frame);
  track.LineType = 1;
}
function addHeight(M, node, interval, frames, values) {
  const [a, z] = interval;
  if (!node.Translation?.Keys?.length) node.Translation = { LineType: 1, GlobalSeqId: null, Keys: [] };
  // Stepped keys (DontInterp: the HD Forsaken Paladin's body joint) hold each value to the next key, so a height added onto
  // them held between keys too (0.13 hip heights off between his 30-60 ms keys). They become linear keys that hold the same:
  // each value is keyed again just before the next key of its animation, so the body moves exactly as before.
  if (node.Translation.LineType === 0) unstep(M, node.Translation);
  const track = node.Translation, type = track.LineType, curved = type === 2 || type === 3;
  const template = track.Keys[0]?.Vector ?? new Float32Array(3);
  const sample = frame => sampleTrack(track, frame, { interval, globalSequences: M.GlobalSequences, fallback: [0, 0, 0] });
  const outside = track.Keys.filter(key => key.Frame < a || key.Frame > z);
  let keys = track.Keys.filter(key => key.Frame >= a && key.Frame <= z).map(key => ({ ...key }));
  // Bezier control points of a segment; Hermite tangents (per segment) converted to them and back.
  const controls = (k0, k1) => type === 3 ? [v3(k0.Vector), v3(k0.OutTan), v3(k1.InTan), v3(k1.Vector)] : [v3(k0.Vector), v3(k0.Vector).addScaledVector(v3(k0.OutTan), 1 / 3), v3(k1.Vector).addScaledVector(v3(k1.InTan), -1 / 3), v3(k1.Vector)];
  const asOut = (p0, p1) => type === 3 ? p1 : p1.clone().sub(p0).multiplyScalar(3), asIn = (p2, p3) => type === 3 ? p2 : p3.clone().sub(p2).multiplyScalar(3);
  const flat = vector => like(template, type === 3 ? vector : [0, 0, 0]);
  // 1. A key at every breakpoint, the curve unchanged.
  for (const frame of frames) {
    if (keys.some(key => key.Frame === frame)) continue;
    const right = keys.findIndex(key => key.Frame > frame);
    if (right <= 0 || !curved || !keys[right - 1].OutTan || !keys[right].InTan) {
      // Outside the keyed span (held value), a linear or stepped track, or a curve without tangents.
      const vector = like(template, sample(frame)), key = { Frame: frame, Vector: vector };
      if (curved) {
        key.InTan = flat(vector); key.OutTan = flat(vector);
        // The held value stays held: the neighbour's tangent toward the new key was unused, now flat.
        if (right === 0) keys[0].InTan = flat(keys[0].Vector);
        if (right < 0 && keys.length) keys[keys.length - 1].OutTan = flat(keys[keys.length - 1].Vector);
      }
      keys.push(key); keys.sort((x, y) => x.Frame - y.Frame);
      continue;
    }
    const k0 = keys[right - 1], k1 = keys[right], s = (frame - k0.Frame) / (k1.Frame - k0.Frame), [p0, p1, p2, p3] = controls(k0, k1);
    const p01 = p0.clone().lerp(p1, s), p12 = p1.clone().lerp(p2, s), p23 = p2.clone().lerp(p3, s), p012 = p01.clone().lerp(p12, s), p123 = p12.clone().lerp(p23, s), p = p012.clone().lerp(p123, s);
    const key = { Frame: frame, Vector: like(template, p.toArray()) };
    k0.OutTan = like(template, asOut(p0, p01).toArray()); key.InTan = like(template, asIn(p012, p).toArray());
    key.OutTan = like(template, asOut(p, p123).toArray()); k1.InTan = like(template, asIn(p23, p3).toArray());
    keys.splice(right, 0, key);
  }
  // 2. The height, linear between breakpoints, onto values and onto each segment's control points.
  const heightAt = frame => {
    const i = frames.findIndex(f => f >= frame);
    if (i < 0) return values[values.length - 1];
    if (frames[i] === frame || i === 0) return values[i];
    return values[i - 1] + (values[i] - values[i - 1]) * (frame - frames[i - 1]) / (frames[i] - frames[i - 1]);
  };
  const lift = (vector, dz) => like(vector, [vector[0], vector[1], vector[2] + dz]);
  const tangents = keys.map(key => ({ in: key.InTan, out: key.OutTan }));
  keys.forEach((key, i) => {
    const d0 = heightAt(key.Frame), next = keys[i + 1], previous = keys[i - 1];
    key.Vector = lift(key.Vector, d0);
    if (!curved) return;
    if (tangents[i].out) key.OutTan = next ? (type === 3 ? lift(tangents[i].out, d0 + (heightAt(next.Frame) - d0) / 3) : lift(tangents[i].out, heightAt(next.Frame) - d0)) : (type === 3 ? lift(tangents[i].out, d0) : tangents[i].out);
    if (tangents[i].in) key.InTan = previous ? (type === 3 ? lift(tangents[i].in, heightAt(previous.Frame) + 2 * (d0 - heightAt(previous.Frame)) / 3) : lift(tangents[i].in, d0 - heightAt(previous.Frame))) : (type === 3 ? lift(tangents[i].in, d0) : tangents[i].in);
  });
  track.Keys = [...outside, ...keys].sort((x, y) => x.Frame - y.Frame);
}

/** No converted limb: only the ground is settled (feet of the open model's proportions in the donor's stance). */
function settleFeet(M, rigB, rigM, notes, loose = []) {
  clearTransferCache(M);
  if (!rigM.ok) { notes.push("The result's legs were not read: its height was not settled."); return; }
  const { mover, line } = bodyMover(M, rigM.body, loose);
  shiftBody(M, mover, groundShift(M, rigM, rigB), loose.filter(id => !line.has(id)));
}
/** The result's body as the donor's, read through the id map (its legs are the donor's): { ok, body, parts (legs), ground },
 * the ground being the lower foot joint's height at the first frame of the result's Stand. */
function mappedRig(M, rigA, mapId) {
  const body = mapId(rigA.body);
  if (body == null || !M.Nodes[body]) return { ok: false };
  const legs = Object.values(rigA.parts).filter(part => part.limbKind === 'leg').map(part => ({ key: part.key, limbKind: 'leg', joints: part.joints.map(mapId), marker: mapId(part.marker) })).filter(part => part.marker != null && M.Nodes[part.marker]);
  const stand = standSequenceIndex(M), interval = M.Sequences?.[stand]?.Interval;
  let ground = 0;
  if (legs.length && interval) { const m = sampleNodeMatrices(M, interval[0], stand); ground = Math.min(...legs.map(part => v3(nodePivot(M, M.Nodes[part.marker], part.marker)).applyMatrix4(m.get(part.marker)).z)); }
  return { ok: true, body, parts: Object.fromEntries(legs.map(part => [part.key, part])), ground };
}
