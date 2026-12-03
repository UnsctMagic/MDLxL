import { Quaternion, Vector3 } from 'three';
import { allNodes, isGlobalTrack, NODE_COLLECTION_KEYS, sampleGeosetAnimation, sampleNodeMatrices, sampleTrack } from './animation.js';
import { vertexBones } from './part-bones.js';
import { movementBoneVertexCenter } from './movement-selection.js';
import { poseRecognitionEvidence, inferPoseBranches, poseLimbOrCloth, poseNameConflicts, posePartGaps, poseExcludedBranchName, poseSkinFlatness } from './pose-recognition.js';
import { nameRegion } from './rig-names.js';
import { nodeIndex } from './node-hierarchy.js';
import { constrainMovementVector, applyMovementPose, applyMovementTransform, movementParentMatrix, movementProperties, movementRestricted, prepareMovementPose, sampleMovement } from './movement.js';

// POSE controls are editor-session identities. Only the resulting native keys
// pass through Movement's transactional writer; no controller enters the rig.
const v3 = value => value?.isVector3 ? value.clone() : new Vector3().fromArray(value);
const finite = value => {
  if (!value) return false;
  for (let i = 0; i < value.length; i++) if (!Number.isFinite(value[i])) return false;
  return true;
};
const transformNodes = model => [...(model.Bones || []), ...(model.Helpers || [])];
const options = (model, frame, sequence, globalTime) => ({ interval: model.Sequences?.[sequence]?.Interval, globalSequences: model.GlobalSequences, globalTime });

// Public entry points build one nodeIndex and pass it down; helpers called on
// their own build their own. Never reuse an index across edits.
function hierarchy(model, ids, index = nodeIndex(model)) {
  const { byId } = index;
  if (new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) throw new Error('Choose distinct nodes from this model.');
  for (const id of ids) {
    const seen = new Set(); let node = byId.get(id);
    while (node) {
      if (seen.has(node.ObjectId)) throw new Error('POSE cannot use a cyclic hierarchy.');
      seen.add(node.ObjectId);
      if (node.Flags & 120) throw new Error('POSE cannot use billboarding joints or ancestors.');
      if (node.Flags & 7) throw new Error('POSE cannot use non-default inherited transforms: the preview shows them, but the POSE joint solver does not account for them.');
      if (!finite(node.PivotPoint || model.PivotPoints?.[node.ObjectId])) throw new Error('A POSE joint has a missing or invalid pivot.');
      if (node.Parent == null || node.Parent < 0) break;
      node = byId.get(node.Parent);
      if (!node) throw new Error('A POSE joint has a missing parent.');
    }
  }
  return byId;
}

export const poseChainIds = chain => chain?.joints || [chain?.root, chain?.middle, chain?.end];

export function validatePoseChain(model, chain, index = nodeIndex(model)) {
  const ids = poseChainIds(chain), byId = hierarchy(model, ids, index);
  if (chain.grip && (chain.grip.length !== 3 || !finite(chain.grip))) throw new Error('The limb grip must be a finite point.');
  const joints = new Set(transformNodes(model).map(node => node.ObjectId));
  if (!joints.has(chain.root) || !joints.has(chain.middle)) throw new Error('The upper joint and elbow / knee must be Bone or Helper nodes.');
  if (ids.length < 3 || ids[1] !== chain.middle || ids[0] !== chain.root || ids.at(-1) !== chain.end || ids.slice(1).some((id, i) => chain.joints ? !index.isAncestor(id, ids[i]) : byId.get(id).Parent !== ids[i])) throw new Error('POSE requires two adjacent parent links. Include intervening helpers; joints are never skipped.');
  return ids.map(id => byId.get(id));
}

/** Build a user-picked chain along the existing hierarchy; excluded helpers
 * still inherit normally but do not receive their own IK rotation keys. */
export function poseChainBetween(model, root, end, excluded = []) {
  if (root == null || end == null) throw new Error('Choose both Start and End.');
  const index = nodeIndex(model), up = index.ancestors(end, true), path = up.slice(0, up.indexOf(root) + 1 || up.length).reverse();
  if (path[0] !== root) throw new Error('Start must be above End in the same bone branch.');
  const joints = path.filter(id => id === root || id === end || !excluded.includes(id));
  if (joints.length < 3) throw new Error('Keep at least one bending joint between Start and End.');
  const chain = { root, middle: joints[1], end, joints };
  validatePoseChain(model, chain, index);
  return chain;
}

export function suggestPoseChain(model, endpoint, index = nodeIndex(model)) {
  const { byId } = index, end = byId.get(endpoint);
  let middle = byId.get(end?.Parent), root = byId.get(middle?.Parent);
  // Mesh pivots are not always anatomical joints. A lower-leg joint plus its
  // skinned foot still form a rigid chain through intervening mesh nodes.
  const ancestors = middle ? index.ancestors(middle.ObjectId, true).map(id => byId.get(id)) : [];
  const knee = ancestors.find(node => /(?:leg2|calf|shin|knee)(?:$|[ _.-])/i.test(node.Name));
  if (knee && !/hoof/i.test(end?.Name || '') && !ancestors.some(node => /leg3/i.test(node.Name))) {
    middle = knee; root = byId.get(knee.Parent);
  }
  let chain = { root: root?.ObjectId, middle: middle?.ObjectId, end: end?.ObjectId };
  if (middle && root && end && end.Parent !== middle.ObjectId) chain.joints = [root.ObjectId, middle.ObjectId, end.ObjectId];
  if (/hoof/i.test(end?.Name || '')) {
    const joints = [end.ObjectId]; let node = byId.get(end.Parent);
    while (node && /(?:leg[0-9]*|calf|shin|knee|thigh)(?:$|[ _.-])/i.test(node.Name)) { joints.unshift(node.ObjectId); node = byId.get(node.Parent); }
    if (joints.length >= 3) chain = { root: joints[0], middle: joints[1], end: endpoint, joints, label: 'Hoof' };
  }
  if (!chain.joints) {
    const upper = ancestors.find(node => /(?:arm1|upperarm|thigh|leg1)(?:$|[ _.-])/i.test(node.Name));
    if (upper && upper !== root) {
      const links = ancestors.slice(0, ancestors.indexOf(upper) + 1).reverse().map(node => node.ObjectId).concat(endpoint);
      if (links.length > 3) chain = { ...chain, root: links[0], middle: links[1], joints: links };
    }
  }
  validatePoseChain(model, chain, index); return chain;
}

/** Extend an endpoint suggestion through its unbranched limb, stopping at the
 * first shared body joint. Uses native links and authored articulation. */
export function suggestPickedPoseChain(model, endpoint) {
  const index = nodeIndex(model), chain = suggestPoseChain(model, endpoint, index), nodes = transformNodes(model);
  const byId = new Map(nodes.map(node => [node.ObjectId, node]));
  const children = new Map();
  for (const node of nodes) { const list = children.get(node.Parent) || []; list.push(node); children.set(node.Parent, list); }
  const links = poseChainIds(chain).slice(), seen = new Set(links);
  let parent = byId.get(byId.get(links[0])?.Parent);
  while (parent && !seen.has(parent.ObjectId)) {
    const branches = (children.get(parent.ObjectId) || []).filter(node => node.Rotation?.Keys?.length || children.get(node.ObjectId)?.length);
    if (branches.length !== 1 || ['Body','Pelvis','Chest'].includes(poseNodeRole(parent))) break;
    links.unshift(parent.ObjectId); seen.add(parent.ObjectId); parent = byId.get(parent.Parent);
  }
  const result = { ...chain, root: links[0], middle: links[1], joints: links };
  validatePoseChain(model, result, index); return result;
}

/** Offer a repair for chains started at a common pelvis/body. Never silently
 * alter an existing handle, and never treat overlapping bend joints as safe. */
export function separatePoseChains(model, draft, existing) {
  const overlaps = existing.filter(chain => poseChainIds(chain).some(id => poseChainIds(draft).includes(id)));
  if (!overlaps.length) return null;
  const chains = [draft, ...overlaps], count = new Map(), index = nodeIndex(model);
  for (const chain of chains) for (const id of poseChainIds(chain)) count.set(id, (count.get(id) || 0) + 1);
  try {
    const trimmed = chains.map(chain => {
      const ids = poseChainIds(chain), start = ids.findIndex(id => count.get(id) === 1), joints = ids.slice(start);
      if (start < 0 || joints.length < 3 || joints.some(id => count.get(id) > 1)) throw new Error('No separate limb');
      const result = { ...chain, root: joints[0], middle: joints[1], joints };
      validatePoseChain(model, result, index); return result;
    });
    return { draft: trimmed[0], replacements: trimmed.slice(1) };
  } catch { return null; }
}

const poseNameKey = node => String(node?.Name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/(left|right)(hand|foot|wrist|ankle)/ig, '$1 $2').toLowerCase();
/** Names the reader rules out as anatomy (chains, reins, guards, cameras, cloth...). */
export const poseNonAnatomyName = node => /chain|rein|guard|camera|over\s*head|cloth|cape|banner|necklace|amulet|pendant/.test(poseNameKey(node));

export function poseNodeRole(node) {
  const name = poseNameKey(node);
  if (poseNonAnatomyName(node)) return node?.Name || 'Object';
  if (/(?:^|[\s_.-])(?:hand|wrist)(?=$|[\s_0-9.\-])|(?:^|[\s_.-])[lr]ah$/.test(name)) return 'Hand';
  if (/hoof/.test(name)) return 'Hoof';
  if (/(?:^|[\s_.-])(?:foot|ankle|toe)(?=$|[\s_0-9.\-])/.test(name)) return 'Foot';
  if (/(?:pelvis|hips?)(?=$|[\s_0-9.\-])/.test(name)) return 'Pelvis';
  if (/chest|thorax/.test(name)) return 'Chest';
  if (/neck/.test(name)) return 'Neck';
  if (/(?:^|[\s_.-])wings?(?=$|[\s_0-9.\-])/.test(name)) return 'Wing';
  if (/head/.test(name)) return 'Head';
  if (/spine/.test(name)) return 'Spine';
  if (/(?:^|[\s_.-])tail(?=$|[\s_0-9.\-])/.test(name)) return 'Tail';
  if (/(?:root|body|abdomen)(?=$|[\s_0-9.\-])/.test(name)) return 'Body';
  return node?.Name || 'Object';
}

export const poseRole = (model, config, id, nodes) => config.roles?.[id] || poseNodeRole((nodes || allNodes(model)).find(node => node.ObjectId === id));

/** Anatomy names locate candidates; hierarchy and skinned geometry resolve the
 * control, including mounted rigs and feet below unnamed mesh children.
 * With clues, a chain read as a leg that the recogniser calls hanging cloth
 * (`poseLimbOrCloth`, asked on the rig as read) is no leg: the rig is read again
 * with it as a plain bone chain (kind `arm`, label `Chain`) marked `cloth: true`. */
export function suggestPoseRig(model, frame, sequence, options = {}) {
  const clues = options.clues !== false, evidence = poseRecognitionEvidence(model, { clues });
  const rig = readPoseRig(model, clues, evidence);
  if (!clues) return rig;
  // A model whose Stand or Walk cannot be sampled keeps the rig as read (unsure reads as a limb).
  const isCloth = chain => { try { return poseLimbOrCloth(model, rig, chain, { evidence }).kind === 'cloth'; } catch { return false; } };
  const cloth = new Set(rig.chains.filter(chain => chain.kind === 'leg' && chain.label !== 'Wing' && isCloth(chain)).map(chain => chain.key));
  return cloth.size ? readPoseRig(model, clues, evidence, cloth) : rig;
}

function readPoseRig(model, clues, evidence, cloth = null) {
  const nodes = allNodes(model), transforms = transformNodes(model), tree = nodeIndex(model, nodes), { byId } = tree;
  const descendantOf = tree.isAncestor, joints = new Set(transforms.map(node => node.ObjectId)), chains = [], unavailable = [];
  const roles = {}, children = new Map();
  for (const node of transforms) { const siblings = children.get(node.Parent) || []; siblings.push(node); children.set(node.Parent, siblings); }
  const rootOf = node => tree.root(node?.ObjectId);
  const trunkAnchor = id => tree.ancestors(id).find(a => ['Chest', 'Spine', 'Pelvis', 'Body', 'Neck'].includes(poseNodeRole(byId.get(a)))) ?? null;
  // Native attachment references often name an otherwise anonymous rig. Prefer
  // its real joint, not the offset attachment (or a mesh's arbitrary pivot).
  for (const ref of model.Attachments || []) {
    const role = poseNodeRole(ref), parent = byId.get(ref.Parent);
    if (!parent || !joints.has(parent.ObjectId) || !['Head', 'Hand', 'Foot'].includes(role)) continue;
    // A hull can carry imported hand/foot references on the same rigid mesh.
    if ((model.Attachments || []).some(other => other.Parent === ref.Parent && ['Hand','Foot'].includes(poseNodeRole(other)) && poseNodeRole(other) !== role)) continue;
    if (['Head', 'Hand', 'Foot', 'Hoof'].includes(poseNodeRole(parent))) continue;
    if (role === 'Head') {
      const chestMarksHead = poseNodeRole(byId.get(parent.Parent)) === 'Chest' &&
        (!clues || !transforms.some(node => poseNodeRole(node) === 'Head' && descendantOf(node.ObjectId, parent.ObjectId)));
      if (chestMarksHead || (clues ? !transforms.some(node => poseNodeRole(node) === 'Head' && (descendantOf(parent.ObjectId, node.ObjectId) || descendantOf(node.ObjectId, byId.has(parent.Parent) ? parent.Parent : parent.ObjectId) || trunkAnchor(node.ObjectId) === trunkAnchor(parent.ObjectId))) : !transforms.some(node => rootOf(node) === rootOf(parent) && poseNodeRole(node) === 'Head'))) roles[parent.ObjectId] = role;
      continue;
    }
    if (/(?:arm2|forearm|leg2|leg3|calf|shin|knee)(?:$|[ _.-])/i.test(parent.Name)) continue;
    // Keep an already named wrist/ankle in this branch. A ref can be mounted on
    // a forearm or weapon rather than on the anatomical end joint.
    if (transforms.some(node => evidence.moving(node) && rootOf(node) === rootOf(parent) && (poseNodeRole(node) === role || role === 'Foot' && poseNodeRole(node) === 'Hoof') && (descendantOf(node.ObjectId, parent.ObjectId) || descendantOf(parent.ObjectId, node.ObjectId)))) continue;
    // A hand reference above a named foot marks a forepaw (Blizzard puts Hand refs on front paws for
    // attack effects): the foot below names the limb.
    if (clues && role === 'Hand' && transforms.some(node => evidence.moving(node) && ['Foot', 'Hoof'].includes(poseNodeRole(node)) && descendantOf(node.ObjectId, parent.ObjectId))) continue;
    const distance = node => v3(node.PivotPoint).distanceTo(v3(ref.PivotPoint));
    const next = (children.get(parent.ObjectId) || []).filter(node => evidence.moving(node) && (children.get(node.ObjectId) || []).length).sort((a,b) => distance(a) - distance(b))[0];
    const end = next && distance(next) < distance(parent) * .98 ? next : parent;
    roles[end.ObjectId] = role;
  }
  for (const [id, role] of Object.entries(clues ? poseNameConflicts(model, evidence, poseNodeRole, roles) : {})) if (roles[id] === undefined) roles[id] = role;
  const roleOf = node => roles[node?.ObjectId] || poseNodeRole(node);
  // Process real ancestors before their mesh children. A pairwise ancestor
  // comparator is not transitive when unrelated limbs sit between the two.
  const depthOf = node => tree.depth(node.ObjectId);
  const candidates = nodes.filter(node => ['Hand', 'Foot', 'Hoof'].includes(roleOf(node)))
    .filter(node => joints.has(node.ObjectId) || !(model.Attachments || []).some(other => other.Parent === node.Parent && ['Hand','Foot'].includes(poseNodeRole(other)) && poseNodeRole(other) !== roleOf(node)))
    .filter(node => !/wrist/i.test(node.Name) || !transforms.some(child => descendantOf(child.ObjectId, node.ObjectId) && /hand/i.test(child.Name) && roleOf(child) === 'Hand'))
    .sort((a, b) => Number(joints.has(b.ObjectId)) - Number(joints.has(a.ObjectId)) || depthOf(a) - depthOf(b));
  // A rider's boots may have generic mesh names. Locate the lowest descendant
  // pivot beneath each named knee, backed by geometry rather than a model ID.
  for (const knee of transforms.filter(node => /(?:leg2|calf|shin|knee)(?:$|[ _.-])/i.test(node.Name))) {
    if (candidates.some(node => descendantOf(node.ObjectId, knee.ObjectId))) continue;
    const pivot = v3(knee.PivotPoint || model.PivotPoints[knee.ObjectId]);
    const feet = transforms.filter(node => node.ObjectId !== knee.ObjectId && descendantOf(node.ObjectId, knee.ObjectId) && movementBoneVertexCenter(model, node.ObjectId, new Map()))
      .filter(node => v3(node.PivotPoint || model.PivotPoints[node.ObjectId]).z < pivot.z - 1e-4)
      .sort((a, b) => a.PivotPoint[2] - b.PivotPoint[2]);
    if (feet[0]) candidates.push(feet[0]);
  }
  // The joints a chain read through the joints that bend it passes over (twist joints, joints at one place): they belong to
  // that limb, so no other chain is read from them (the HD Forsaken Paladin's foot and hand refs on its ankle and wrist).
  const covered = new Set();
  for (const node of candidates) {
    try {
      // Prefer the actual hand/hoof over its child attachment marker.
      if (chains.some(chain => descendantOf(node.ObjectId, chain.end))) continue;
      const straight = clues ? straightLimb(model, node.ObjectId, tree, joints, roleOf(node) !== 'Hand') : null;
      const chain = { ...(straight || suggestPoseChain(model, node.ObjectId, tree)), kind: roleOf(node) === 'Hand' ? 'arm' : 'leg', key: `limb:${node.ObjectId}` };
      if (['Body','Pelvis'].includes(roleOf(byId.get(chain.root))) || roleOf(byId.get(chain.root)) === 'Chest' && /arm|thigh|leg1/i.test(byId.get(chain.middle)?.Name)) continue;
      // An arm of two joints (the Witch Hunter's ShoulderL > LowArmL, its hand ref on the forearm) read from its last joint
      // climbs into the chest, the joint both the head and the other arm hang from beside it, and the rig then has no chest (H7).
      // Where a hand ref hangs from that last joint, the arm is read from the ref instead (shoulder > forearm > ref).
      const beside = id => descendantOf(id, chain.root) && !descendantOf(id, chain.middle);
      if (clues && chain.kind === 'arm' && joints.has(node.ObjectId)
        && transforms.some(head => roleOf(head) === 'Head' && joints.has(head.ObjectId) && beside(head.ObjectId))
        && candidates.some(hand => hand !== node && joints.has(hand.ObjectId) && roleOf(hand) === 'Hand' && beside(hand.ObjectId))
        && candidates.some(ref => !joints.has(ref.ObjectId) && ref.Parent === node.ObjectId && roleOf(ref) === 'Hand')) continue;
      // A chain whose joints are all named a tail is that tail, not a leg: the Hydralisk rests on its tail and Blizzard put its
      // footprint slots there (R2; read as a leg it was a one-legged creature standing on its tail).
      if (clues && poseChainIds(chain).filter(id => joints.has(id)).every(id => poseNodeRole(byId.get(id)) === 'Tail')) continue;
      if (chains.some(existing => poseChainIds(chain).some(id => poseChainIds(existing).includes(id)))) continue;
      if (poseChainIds(chain).some(id => covered.has(id))) continue;
      // Mapping is structural and must not lose a hoof at an authored scale key.
      // Some imports attach a rigid boot mesh straight to the shin and leave
      // its mesh origin near the torso. Grip its skin, retaining the authored
      // pivot and hierarchy; the endpoint adapter compensates native keys.
      const skin = evidence.profiles.get(node.ObjectId)?.rigidSkin;
      const parent = byId.get(node.Parent);
      if (parent && skin && !/^bone[ _]|^helper/i.test(node.Name) && !(children.get(node.ObjectId) || []).length && skin.distanceTo(v3(node.PivotPoint)) > v3(node.PivotPoint).distanceTo(v3(parent.PivotPoint)) * .7) chain.grip = skin.toArray();
      const pivots = poseChainIds(chain).map(id => v3(id === chain.end && chain.grip || byId.get(id).PivotPoint));
      if (pivots.slice(1).some((point, i) => point.distanceTo(pivots[i]) < 1e-7)) throw new Error('Choose joints with nonzero segment lengths.');
      chains.push(chain);
      if (straight) for (const id of tree.ancestors(chain.end, true)) { if (id === chain.root) break; covered.add(id); }
    } catch (cause) { unavailable.push({ id: node.ObjectId, reason: cause.message }); }
  }
  const occupied = new Set([...chains.flatMap(poseChainIds), ...covered]);
  for (const branch of inferPoseBranches(evidence, roleOf, occupied, clues ? model : null, clues)) {
    if (branch.ids.some(id => occupied.has(id))) continue;
    const horseLimb = branch.kind === 'leg' && /horse|equine/i.test(byId.get(rootOf(byId.get(branch.ids[0])))?.Name || '');
    const chain = { root: branch.ids[0], middle: branch.ids[1], end: branch.ids.at(-1), joints: branch.ids, kind: branch.kind, key: `limb:${branch.ids.at(-1)}`, ...(branch.label || horseLimb ? { label: branch.label || 'Hoof' } : {}) };
    try { validatePoseChain(model, chain, tree); chains.push(chain); branch.ids.forEach(id => occupied.add(id)); } catch { /* Unsupported native inheritance remains available through bone editing. */ }
  }
  const stubs = clues ? limbTwinsAndStubs(model, { chains, tree, evidence, transforms, roleOf, ends: candidates, unavailable }) : [];
  // Hanging cloth is read as a plain bone chain from here on: no leg, and no arm that marks a chest.
  for (const chain of chains) if (cloth?.has(chain.key)) Object.assign(chain, { kind: 'arm', label: 'Chain', cloth: true });
  const bodies = transforms.filter(node => roleOf(node) === 'Body' && !/death|portrait/i.test(node.Name));
  const groups = new Map();
  for (const chain of chains) { const key = rootOf(byId.get(chain.root)), group = groups.get(key) || []; group.push(chain); groups.set(key, group); }
  const actors = [];
  for (const limbs of groups.values()) {
    let body;
    try { body = suggestPoseBody(model, limbs, tree); } catch { continue; }
    // The arm junction is a chest, not a whole-body translation root. Ascend
    // to the authored body driver so skirts, robes and spine travel together.
    body = tree.ancestors(body, true).find(id => bodies.includes(byId.get(id))) ?? body;
    if (roleOf(byId.get(body)) === 'Chest' && !bodies.some(node => node.ObjectId === body)) body = rootOf(byId.get(body));
    roles[body] = 'Body';
    const arms = limbs.filter(chain => chain.kind === 'arm' && chain.label !== 'Chain');
    if (arms.length >= 2) {
      try { const chest = suggestPoseBody(model, arms, tree); if (chest !== body && !['Body','Pelvis'].includes(roleOf(byId.get(chest)))) roles[chest] = 'Chest'; } catch { /* Separate shoulders remain native bones. */ }
    }
    const positions = limbs.flatMap(chain => poseChainIds(chain).map(id => v3(byId.get(id).PivotPoint)));
    const lo = new Vector3(Infinity,Infinity,Infinity), hi = lo.clone().negate(); positions.forEach(p => { lo.min(p); hi.max(p); });
    actors.push({ body, limbs, span: lo.distanceTo(hi) });
  }
  // Numbered SD helper rigs may have an extra ankle or upper limb. Continue
  // through those actual links up to the body's branching joint, rather than
  // silently dropping the first segment to force a two-bone template.
  for (const chain of chains) {
    const links = poseChainIds(chain).slice(); let parent = byId.get(byId.get(links[0])?.Parent);
    // Never through a joint another limb also hangs from (a hip both legs hang from).
    while (parent && /^(?:bone|helper)(?:[ _-]*any)?[ _-]*[0-9]+$/i.test(parent.Name) && !['Body','Pelvis','Chest'].includes(roleOf(parent))
      && !(clues && chains.some(other => other !== chain && descendantOf(other.root, parent.ObjectId) && !descendantOf(other.root, links[0])))) { links.unshift(parent.ObjectId); parent = byId.get(parent.Parent); }
    if (links.length !== poseChainIds(chain).length) {
      const extended = { ...chain, root: links[0], middle: links[1], joints: links };
      try { validatePoseChain(model, extended, tree); if (links.slice(1).some((id, i) => v3(byId.get(id).PivotPoint).distanceTo(v3(byId.get(links[i]).PivotPoint)) < 1e-7)) throw new Error('Coincident joint'); Object.assign(chain,extended); } catch { /* Keep the already validated endpoint chain. */ }
    }
  }
  actors.sort((a,b) => b.span - a.span);
  // An upper body with arms and no legs on a hierarchy root of its own, at the place of the root a pair of legs hangs
  // from (a Reforged rig's turret over its pelvis), is one creature with those legs: they are its body, which carries it
  // (`followers`, and `uppers` says it is that creature's own upper body, not a rider).
  const carriedUpper = new Map();
  if (clues) for (const upper of actors.slice()) {
    if (upper.limbs.some(chain => chain.kind === 'leg') || !upper.limbs.some(chain => chain.kind === 'arm' && !chain.label)) continue;
    const top = tree.root(upper.body), base = actors.find(other => other !== upper && tree.root(other.body) !== top && other.limbs.length === 2 && other.limbs.every(chain => chain.kind === 'leg' && !chain.label)
      && v3(byId.get(tree.root(other.body)).PivotPoint).distanceTo(v3(byId.get(top).PivotPoint)) < other.span * .02);
    if (!base) continue;
    carriedUpper.set(base.body, [...(carriedUpper.get(base.body) || []), top]);
    actors.splice(actors.indexOf(base), 1); actors.unshift(base);
  }
  // Bodies come from their limbs; a name only suggests a part. A trunk part
  // belongs to a found body: it hangs from that body, or from a joint the body
  // rides on that moves or carries skin (a mount, a beast's root). A static,
  // skinless container (a root holding a body and its weapon), a separate
  // skeleton (a flail, loose debris, an effect dummy) and a rigid prop held in
  // a found hand (a wrench, a hammer's ribbon) are no body part ('Object'),
  // whatever they are called. A wing may grow from a hand (a bat, a dragon);
  // a trunk part past a hand is a prop unless it articulates.
  if (actors.length) {
    const trunk = new Set(), hands = new Set(chains.filter(chain => chain.kind === 'arm' && !chain.label && roleOf(byId.get(chain.end)) === 'Hand').map(chain => chain.end));
    for (const actor of actors) for (const id of tree.ancestors(actor.body, true)) {
      if (id !== actor.body && !evidence.moving(byId.get(id)) && !evidence.profiles.get(id)?.skin) break;
      trunk.add(id);
    }
    const parts = transforms.filter(node => ['Head','Neck','Chest','Spine','Pelvis','Body','Tail','Wing'].includes(roleOf(node)));
    // A detached piece can stand in for the body's own part: a Death that
    // swaps the living head for a severed one. The two swap visibility: one
    // clip ends with the part hidden and the piece shown, another with the
    // part shown and the piece hidden. It stays that part, in every clip.
    // Equipment that is always shown (a flail) never swaps.
    const bones = (model.Geosets || []).map(geoset => new Set(Array.from({ length: (geoset.Vertices?.length || 0) / 3 }, (_, i) => vertexBones(geoset, i)).flat()));
    const skin = id => bones.flatMap((set, i) => [...set].some(bone => tree.isAncestor(bone, id)) ? [i] : []);
    const shown = (geosets, s) => geosets.some(i => sampleGeosetAnimation(model, i, model.Sequences[s].Interval[1], s).alpha > .01);
    const standsIn = (node, living) => {
      const own = skin(node.ObjectId), theirs = living.map(other => skin(other.ObjectId)).filter(list => list.length), clips = (model.Sequences || []).map((sequence, s) => s).filter(s => model.Sequences[s].Interval);
      const swapped = (piece, part) => clips.some(s => shown(piece, s) && part.every(list => !shown(list, s)));
      return own.length && theirs.length && swapped(own, theirs) && swapped(theirs.flat(), [own]);
    };
    const rejected = [];
    for (const node of parts) {
      const lineage = tree.ancestors(node.ObjectId, true), hand = lineage.findIndex((id, i) => i && hands.has(id));
      const held = hand > 0 && roleOf(node) !== 'Wing' && lineage.slice(0, hand).some(id => !evidence.moving(byId.get(id)));
      if (held) roles[node.ObjectId] = 'Object'; else if (!lineage.some(id => trunk.has(id))) rejected.push(node);
    }
    for (const node of rejected) {
      const living = parts.filter(other => roleOf(other) === roleOf(node) && !rejected.includes(other) && tree.ancestors(other.ObjectId, true).some(id => trunk.has(id)));
      if (!standsIn(node, living)) roles[node.ObjectId] = 'Object';
    }
  }
  const structuralRoots = transforms.filter(node => !byId.has(node.Parent) && evidence.supported(node) && evidence.articulated(node)).sort((a,b) => evidence.descendants(b.ObjectId).filter(evidence.supported).length - evidence.descendants(a.ObjectId).filter(evidence.supported).length);
  let body = actors[0]?.body ?? bodies[0]?.ObjectId ?? transforms.find(node => roleOf(node) === 'Pelvis')?.ObjectId ?? structuralRoots[0]?.ObjectId ?? null;
  // Keep authored global motion intact. A local descendant carrying the same
  // complete assembly is the usable body driver (for example a rocking hull).
  while (byId.get(body)?.Translation?.GlobalSeqId != null) {
    const links = (children.get(body) || []).filter(evidence.supported);
    if (links.length !== 1) break;
    body = links[0].ObjectId;
  }
  const followers = {}, carriers = {}, bodyNode = byId.get(body);
  if (bodyNode) {
    // Explicit seat/saddle anchors connect separately animated riders without
    // reparenting, changing skin weights, or rewriting their authored keys.
    const seats = transforms.filter(node => /(?:saddle|seat).*anchor|anchor.*(?:saddle|seat)/i.test(node.Name) && descendantOf(node.ObjectId,body));
    for (const actor of actors.slice(1)) {
      const rider = byId.get(actor.body);
      const seat = seats.slice().sort((a,b) => v3(a.PivotPoint).distanceTo(v3(rider.PivotPoint)) - v3(b.PivotPoint).distanceTo(v3(rider.PivotPoint)))[0];
      if (seat && actor.limbs.length >= 2) carriers[actor.body] = seat.ObjectId;
    }
    if (/horse|mount/i.test(bodyNode.Name)) {
      const carried = transforms.filter(node => node.ObjectId !== body && node.Parent === bodyNode.Parent && /horse|mount/i.test(node.Name) && poseNodeRole(node) === 'Body' && v3(node.PivotPoint).distanceTo(v3(bodyNode.PivotPoint)) < 1e-3 &&
        bodies.some(rider => rider.ObjectId !== body && descendantOf(rider.ObjectId, node.ObjectId)));
      if (carried.length) followers[body] = carried.map(node => node.ObjectId);
    }
    if (carriedUpper.has(body)) followers[body] = [...new Set([...(followers[body] || []), ...carriedUpper.get(body)])];
    // Detached reins are authored independently like the rider. Carry those
    // explicit accessories with the seat; unrelated effects/debris stay alone.
    if (Object.keys(carriers).length) for (const node of transforms) if (!byId.has(node.Parent) && /^(?:chain|reins?)[ _.-]/i.test(node.Name)) carriers[node.ObjectId] = seats[0].ObjectId;
  }
  for (const actor of actors) {
    const armEnds = actor.limbs.filter(chain => chain.kind === 'arm');
    for (const chain of armEnds) {
      const end = byId.get(chain.end), peers = children.get(end.Parent) || [];
      if (peers.filter(peer => v3(peer.PivotPoint).distanceTo(v3(end.PivotPoint)) < .01).length >= 3) chain.label = 'Wing';
    }
    // Cross-kind r2 WG1: an arm whose skin is a sheet (`poseSkinFlatness` under .3) and whose joints carry no arm, hand or
    // leg name is a wing when a second clue agrees: a wing name on its joints or on the skin carriers that hang from them (the
    // SD dragons' WingL_/WingR_ meshes on unnamed Bone18-23), or the joint it hangs from also carries a leg (a wing joins
    // the body where the legs do, an arm joins a chest: the Frost Wyrm, the war eagle). Read as arms, a dragon's wings took
    // a biped's arm motion and gave a four-legged donor arms on no chest. Over 651 models: 36 chains, every one a wing.
    if (clues) for (const chain of armEnds) {
      if (chain.label) continue;
      const ids = poseChainIds(chain);
      if (ids.some(id => ['arm', 'leg'].includes(nameRegion(byId.get(id)?.Name)))) continue;
      const flat = poseSkinFlatness(model, evidence, ids);
      if (!(flat != null && flat < .3)) continue;
      const named = ids.some(id => poseNodeRole(byId.get(id)) === 'Wing') || transforms.some(node => ids.includes(node.Parent) && !ids.includes(node.ObjectId) && poseNodeRole(node) === 'Wing');
      const parent = tree.parentOf(chain.root), withLegs = parent != null && chains.some(other => other.kind === 'leg' && other.label !== 'Wing' && descendantOf(other.root, parent));
      if (named || withLegs) chain.label = 'Wing';
    }
    // A long, unbranched rear spine opposite the chest is a tail. Skin child
    // pivots are ignored; helpers with their own joints define the articulation.
    const chest = transforms.find(node => roleOf(node) === 'Chest' && descendantOf(node.ObjectId,actor.body));
    if (!chest) continue;
    const origin = v3(byId.get(actor.body).PivotPoint), forward = v3(chest.PivotPoint).sub(origin);
    for (const first of transforms.filter(node => node.Parent === actor.body || ['Pelvis','Body'].includes(roleOf(byId.get(node.Parent) || {})) && descendantOf(node.ObjectId, actor.body))) {
      if (poseNodeRole(first) !== first.Name || actor.limbs.some(chain => descendantOf(chain.end,first.ObjectId))) continue;
      const tail = [first]; let next = first;
      while (true) { const links = evidence.links(next.ObjectId); if (links.length !== 1) break; next = links[0]; tail.push(next); }
      if (tail.length >= 3 && v3(next.PivotPoint).sub(origin).dot(forward) < 0) roles[next.ObjectId] = 'Tail';
    }
  }
  // A named wing can identify its unnamed mirrored partner when both branches
  // own skin and articulate in existing clips. Small face/accessory joints do
  // not satisfy the shared chest attachment and mirrored mesh evidence.
  for (const wing of transforms.filter(node => roleOf(node) === 'Wing' && evidence.moving(node))) {
    const parent = byId.get(wing.Parent), skin = evidence.profiles.get(wing.ObjectId)?.skin;
    if (!parent || !skin) continue;
    const span = skin.distanceTo(v3(parent.PivotPoint));
    const peer = (children.get(wing.Parent) || []).filter(node => node !== wing && evidence.moving(node) && evidence.profiles.get(node.ObjectId)?.skin && !chains.some(chain => poseChainIds(chain).includes(node.ObjectId)))
      .map(node => ({ node, error: evidence.mirrorError(skin, evidence.profiles.get(node.ObjectId).skin, v3(parent.PivotPoint), span) + evidence.mirrorError(v3(wing.PivotPoint), v3(node.PivotPoint), v3(parent.PivotPoint), span) }))
      .sort((a,b) => a.error - b.error)[0];
    if (peer?.error < .25) roles[peer.node.ObjectId] = 'Wing';
  }
  const inferred = {};
  for (const [id, role] of Object.entries(!clues ? {} : posePartGaps({ evidence, tree, chains, roles, roleOf, body, chainIds: poseChainIds, excluded: node => poseNonAnatomyName(node) || poseExcludedBranchName(node.Name) }))) if (roles[id] === undefined) roles[id] = inferred[id] = role;
  const controls = transforms.filter(node => ['Head','Neck','Chest','Spine','Pelvis','Body','Tail','Wing'].includes(roleOf(node)) && !/death|portrait/i.test(node.Name))
    // One anatomical head can own separately named meshes, flaps or eyelids
    // at any depth. Expose the controlling joint, not a second head handle.
    .filter(node => !(roleOf(node) === 'Head' && tree.ancestors(node.ObjectId).some(id => roleOf(byId.get(id)) === 'Head')))
    .filter(node => !(roleOf(node) === roleOf(byId.get(node.Parent) || {}) && !evidence.links(node.ObjectId).length && !/^bone[ _]/i.test(node.Name)))
    .filter(node => !model.Geosets?.length || evidence.supported(node) && (roles[node.ObjectId] || /^bone[ _]/i.test(node.Name) || evidence.articulated(node) || !byId.has(node.Parent)))
    .filter(node => roleOf(node) !== 'Tail' || !(children.get(node.ObjectId) || []).some(child => roleOf(child) === 'Tail' && evidence.moving(child)))
    .map(node => node.ObjectId).filter(id => id !== body);
  const uppers = carriedUpper.has(body) ? { [body]: carriedUpper.get(body) } : null;
  return { chains, body, nodes: controls, roles, inferred, followers, carriers, unavailable, ...(stubs.length ? { stubs } : {}), ...(uppers ? { uppers } : {}) };
}

/** An end joint that sits on the joint above it (an HD hand on its last forearm twist joint) has no limb segment
 * there: its limb is read through the joints that bend it, leaving out the ones at the same place and the twist
 * joints on the straight line between their neighbours. Null for any other end (R1). */
function straightLimb(model, endpoint, index, joints, leg = false) {
  const { byId } = index, at = id => v3(byId.get(id)?.PivotPoint || model.PivotPoints?.[id] || [0, 0, 0]);
  const parent = byId.get(endpoint)?.Parent;
  if (!joints.has(endpoint) || !joints.has(parent)) return null;
  // Humanoid r3: the HD Forsaken Paladin's last three joints have a stretch of nearly no length (leg_L0_4 > leg_L0_end, 0.4
  // apart, then 5.6 to its foot; arm_L0_4 > arm_L0_end, 0.2 after 5.8): read from them its leg started at the ankle, with
  // the hip and knee above as a girdle, and its two legs at different joints. A stretch under a tenth of the other one
  // counts as no stretch: the joints at one place and the twist joints are left out as at an HD hand.
  let same = 1e-7;
  if (at(endpoint).distanceTo(at(parent)) >= same) {
    const grand = byId.get(parent)?.Parent, first = joints.has(grand) ? at(parent).distanceTo(at(grand)) : 0, last = at(endpoint).distanceTo(at(parent));
    if (!joints.has(grand) || !(Math.min(first, last) < 0.1 * Math.max(first, last))) return null;
    same = 0.1 * Math.max(first, last);
  }
  // A leg read past such a stretch keeps going to its hip (a foot below the ankle: hip > knee > foot, the ankle in between
  // goes with the shin as a foot joint does), up to a trunk joint.
  const wide = leg && same > 1e-7, trunk = id => ['Pelvis', 'Body', 'Spine', 'Chest', 'Neck', 'Head'].includes(poseNodeRole(byId.get(id)));
  const up = index.ancestors(endpoint).filter(id => joints.has(id)), kept = [endpoint];
  for (const id of up) {
    if (wide && trunk(id)) break;
    // Two joints at one place: the end keeps itself (an HD hand on its twist joint); above it the upper one, which moves the
    // other (the Baron's named knee Bone_Leg2_R over the mesh bone Object12 at its place).
    if (at(id).distanceTo(at(kept[0])) < same) { if (kept[0] !== endpoint) kept[0] = id; continue; }
    // A joint on the straight line from the next one up to the last kept one (a twist joint) does not bend the limb.
    const next = up[up.indexOf(id) + 1];
    if (next != null && kept.length < (wide ? 4 : 3) && at(next).distanceTo(at(id)) > 1e-7 && !(wide && trunk(next))) {
      const a = at(next), b = at(kept[0]), line = b.clone().sub(a), t = at(id).sub(a).dot(line) / Math.max(line.lengthSq(), 1e-12);
      if (t > 0 && t < 1 && a.clone().addScaledVector(line, t).distanceTo(at(id)) < line.length() * .02) continue;
    }
    kept.unshift(id);
    if (kept.length === (wide ? 4 : 3)) break;
  }
  if (kept.length < 3) return null;
  const ids = kept.length === 4 ? [kept[0], kept[1], endpoint] : kept;
  const chain = { root: ids[0], middle: ids[1], end: endpoint, joints: ids };
  try { validatePoseChain(model, chain, index); return chain; } catch { return null; }
}

// Limbs are read in mirrored pairs (R1, docs/agent-tasks/xfer-overnight.md). Changes `chains` in place and returns
// the short limbs: legs of one or two joints, too short for a POSE handle (`stubs`, read by Transfer as limbs).
//  - A paw that holds a Hand ref (Blizzard's attack-effect slot on a front paw) mirrored by a leg, both standing
//    with the feet, is a leg.
//  - A leg whose mirrored twin carries no part name (an unnamed front leg beside a named one) gives the twin.
//  - Mirrored paws that stand with the feet, read as arms with no leg beside them (a seal's front flippers), are legs.
//  - A chain that runs through a joint another limb also hangs from (a hip mesh both hind legs hang from, the body)
//    is no limb: each end below that joint is a short limb of its own joints.
//  - A knee or shin with nothing below it (a rat's leg ends at its shin) ends a short leg.
function limbTwinsAndStubs(model, { chains, tree, evidence, transforms, roleOf, ends, unavailable }) {
  const { byId } = tree, joints = new Set(transforms.map(node => node.ObjectId));
  // Mirrored left and right only (+Y is left): the two points lie on opposite sides of `origin` across Y, and the
  // distance of one reflected onto the other, as a share of `span`.
  const sameReach = (from, a, b) => { const la = from.distanceTo(a), lb = from.distanceTo(b); return Math.min(la, lb) / Math.max(la, lb, 1e-9) > .65; };
  const mirrorSides = (a, b, origin, span) => (a.y - origin.y) * (b.y - origin.y) >= 0 ? Infinity : new Vector3(a.x, 2 * origin.y - a.y, a.z).distanceTo(b) / Math.max(span, 1e-6);
  const pivotOf = id => v3(byId.get(id).PivotPoint || model.PivotPoints?.[id] || [0, 0, 0]);
  const own = ids => ids.filter(id => joints.has(id));
  const lengthOf = ids => ids.slice(1).reduce((sum, id, i) => sum + pivotOf(id).distanceTo(pivotOf(ids[i])), 0);
  const endOf = chain => chain.grip ? v3(chain.grip) : pivotOf(chain.end);
  const legLike = chain => chain.kind === 'leg' && chain.label !== 'Wing' && chain.label !== 'Chain';
  const plainArm = chain => chain.kind === 'arm' && !chain.label;
  const trunkRole = id => ['Body', 'Pelvis', 'Chest', 'Spine', 'Neck', 'Head', 'Tail', 'Wing'].includes(roleOf(byId.get(id)));
  // Two limbs are twins: their tops hang from one joint, mirrored across it, and their ends are mirrored.
  const twins = (a, b, ia = own(poseChainIds(a)), ib = own(poseChainIds(b))) => {
    const parent = byId.get(ia[0])?.Parent;
    if (parent == null || parent !== byId.get(ib[0])?.Parent || !byId.has(parent)) return false;
    const la = lengthOf([...ia, ...(a.end != null && !joints.has(a.end) ? [a.end] : [])]), lb = lengthOf([...ib, ...(b.end != null && !joints.has(b.end) ? [b.end] : [])]), span = Math.max(la, lb);
    if (!(span > 1e-4) || !(Math.min(la, lb) / span > .65)) return false;
    const origin = pivotOf(parent);
    return mirrorSides(pivotOf(ia[0]), pivotOf(ib[0]), origin, span) < .25 && mirrorSides(endOf(a), endOf(b), origin, span) < .4;
  };
  // Standing with the feet: the end is no higher than the lowest leg end of that skeleton by 30% of the limb's reach.
  const stands = (limb, legs) => {
    const bottom = Math.min(...legs.filter(other => tree.root(other.end) === tree.root(limb.end)).map(other => endOf(other).z));
    return Number.isFinite(bottom) && endOf(limb).z <= bottom + pivotOf(own(poseChainIds(limb))[0]).distanceTo(endOf(limb)) * .3;
  };
  for (const arm of chains.filter(plainArm)) {
    const leg = chains.find(other => legLike(other) && twins(arm, other));
    if (leg && stands(arm, chains.filter(legLike))) Object.assign(arm, { kind: 'leg', ...(leg.label ? { label: leg.label } : {}) });
  }
  const occupied = new Set(chains.flatMap(poseChainIds));
  const children = id => [...byId.values()].filter(node => node.Parent === id && !occupied.has(node.ObjectId));
  // The mirrored path of a limb's joints under the same parent, joint by joint, or null.
  const mirrorPath = chain => {
    const ids = own(poseChainIds(chain)), parent = byId.get(ids[0])?.Parent;
    if (parent == null || !byId.has(parent) || ids.length < 2) return null;
    const span = lengthOf([...ids, ...(joints.has(chain.end) ? [] : [chain.end])]), origin = pivotOf(parent);
    if (ids.some((id, i) => i && byId.get(id).Parent !== ids[i - 1])) return null;
    // Joint by joint, the nearest mirrored joint that lets the path go on: of two at one place (the Snapdragon's back left
    // shin and its copy `ShinX`, only the copy carries the toe) the one with the rest of the limb below it (R2).
    const walk = (i, from) => {
      if (i === ids.length) return [];
      const near = children(from).filter(node => joints.has(node.ObjectId) && node.ObjectId !== ids[i])
        .map(node => ({ id: node.ObjectId, error: mirrorSides(pivotOf(ids[i]), pivotOf(node.ObjectId), origin, span) }))
        .filter(item => item.error < .25).sort((a, b) => a.error - b.error);
      for (const item of near) { const rest = walk(i + 1, item.id); if (rest) return [item.id, ...rest]; }
      return null;
    };
    const path = walk(0, parent);
    if (!path) return null;
    if (path.filter(id => evidence.moving(byId.get(id))).length < 2) return null;
    // Its end: the mirrored end reference when the limb ends at one, else its last joint.
    const tail = chain.end != null && !joints.has(chain.end) ? children(path.at(-1)).find(node => !joints.has(node.ObjectId) && mirrorSides(pivotOf(chain.end), pivotOf(node.ObjectId), origin, span) < .4) : null;
    return { joints: path, end: tail ? tail.ObjectId : path.at(-1) };
  };
  // A found limb: a chain (pushed, or handed to `place`), else a short leg. An arm too short for a chain is not made.
  const stubs = [], add = (found, kind, label, place = chain => chains.push(chain)) => {
    const ids = found.end === found.joints.at(-1) ? found.joints : [...found.joints, found.end];
    if (ids.length >= 3) {
      const chain = { root: ids[0], middle: ids[1], end: ids.at(-1), ...(ids.length > 3 || byId.get(ids.at(-1)).Parent !== ids[1] ? { joints: ids } : {}), kind, key: `limb:${ids.at(-1)}`, ...(label ? { label } : {}) };
      try { validatePoseChain(model, chain, tree); found.joints.concat(found.end).forEach(id => occupied.add(id)); place(chain); return true; } catch { /* a short limb below */ }
    }
    if (kind !== 'leg') return false;
    found.joints.concat(found.end).forEach(id => occupied.add(id));
    stubs.push({ root: ids[0], end: ids.at(-1), joints: ids, kind, key: `limb:${ids.at(-1)}`, short: true });
    return true;
  };
  // A named leg's unnamed twin; mirrored paws standing with the feet.
  for (const chain of chains.slice()) {
    if (!(legLike(chain) || plainArm(chain)) || chains.some(other => other !== chain && twins(chain, other))) continue;
    if (plainArm(chain) && !stands(chain, chains.filter(legLike))) continue;
    const found = mirrorPath(chain);
    if (!found || found.joints.some(id => occupied.has(id))) continue;
    if (plainArm(chain)) { if (!stands({ ...chain, end: found.end, grip: null }, chains.filter(legLike))) continue; chain.kind = 'leg'; }
    add(found, 'leg', chain.label);
  }
  // Limb ends: the found ones, every Foot, Hoof or Hand end the reader proposed, and every knee or shin with no joint
  // below it. A reference node counts as the joint it hangs from (one on a forearm is that arm's own).
  const jointOf = id => joints.has(id) ? id : joints.has(byId.get(id)?.Parent) ? byId.get(id).Parent : null;
  const named = new Set([...chains.map(chain => chain.end), ...ends.map(node => node.ObjectId)].map(jointOf).filter(id => id != null));
  // Another limb end hangs from `id`, off the line of the limb that ends at `end`.
  const carriesOther = (id, end, among) => [...among].some(other => other !== end && other !== id && tree.isAncestor(other, id) && !tree.isAncestor(other, end) && !tree.isAncestor(end, other));
  // A knee ends a leg only where nothing else does: its joint above carries no other limb end (a kneecap beside a shin does).
  const knees = transforms.filter(node => /(?:leg2|calf|shin|knee)(?:$|[ _.-])/i.test(node.Name) && evidence.moving(node) && !occupied.has(node.ObjectId) && !transforms.some(child => child.Parent === node.ObjectId)
    && joints.has(node.Parent) && !carriesOther(node.Parent, node.ObjectId, named) && ![...named].some(end => end !== node.ObjectId && tree.isAncestor(node.ObjectId, end)));
  const legEnds = new Set([...chains.filter(legLike).map(chain => chain.end), ...ends.filter(node => roleOf(node) !== 'Hand').map(node => node.ObjectId), ...knees.map(node => node.ObjectId)].map(jointOf).filter(id => id != null));
  const limbEnds = new Set([...legEnds, ...named]);
  // A limb chain through a joint its mirrored twin also hangs from (a hip both hind legs hang from, the body, the chest
  // both arms hang from) runs through their common joint: it is read again from its end, below that joint.
  const cut = [];
  for (const chain of chains.filter(chain => legLike(chain) || plainArm(chain))) {
    // A leg's twin may be any leg end (one the reader could not chain yet); an arm's twin is a found arm.
    const end = jointOf(chain.end), ids = own(poseChainIds(chain)).filter(id => id !== end), among = legLike(chain) ? legEnds : new Set(chains.filter(other => other !== chain && plainArm(other)).map(other => jointOf(other.end)).filter(id => id != null));
    if (end == null || !ids.some(id => [...among].some(other => other !== end && other !== id && tree.isAncestor(other, id) && !tree.isAncestor(other, end) && !tree.isAncestor(end, other)
      && sameReach(pivotOf(id), pivotOf(end), pivotOf(other)) && mirrorSides(pivotOf(end), pivotOf(other), pivotOf(id), Math.max(pivotOf(end).distanceTo(pivotOf(id)), 1e-6)) < .4))) continue;
    cut.push(chain);
  }
  const order = chains.slice();
  for (const chain of cut) { chains.splice(chains.indexOf(chain), 1); poseChainIds(chain).forEach(id => occupied.delete(id)); }
  // Short limbs: from the end up through its own joints, to the first joint that is shared, a trunk part or a root.
  // An end with another limb end below it is no end (a foot above its toe); one hanging from a found limb belongs to it.
  const shortFrom = end => {
    const joint = jointOf(end);
    if (joint == null || occupied.has(joint) || [...limbEnds].some(other => other !== joint && tree.isAncestor(other, joint))) return null;
    // An end below a found limb's end belongs to that limb (a toe under a foot).
    if (chains.some(chain => tree.isAncestor(joint, chain.end) || tree.isAncestor(joint, jointOf(chain.end) ?? chain.end))) return null;
    if (occupied.has(byId.get(joint).Parent)) return null;
    const path = [];
    for (let id = joint; id != null && joints.has(id) && !occupied.has(id); id = byId.get(id).Parent) {
      if (path.length && (carriesOther(id, joint, limbEnds) || trunkRole(id) || !byId.has(byId.get(id).Parent))) break;
      path.unshift(id);
    }
    if (!path.length || trunkRole(path[0]) || path.some(id => poseNodeRole(byId.get(id)) === 'Wing') || !byId.has(byId.get(path[0]).Parent) || path.some(id => carriesOther(id, joint, limbEnds)) || !path.some(id => evidence.moving(byId.get(id)))) return null;
    const ref = joints.has(end) ? children(end).find(node => !joints.has(node.ObjectId) && ['Foot', 'Hand', 'Hoof'].includes(poseNodeRole(node))) : null;
    return { joints: path, end: joints.has(end) ? ref?.ObjectId ?? end : end };
  };
  // A cut limb keeps its kind and its place among the chains; the end it is read from is the deepest limb end on its
  // line (a toe below its foot). An arm that cannot be read again stays as it was.
  const replaced = new Map();
  for (const chain of cut) {
    const end = jointOf(chain.end), deeper = [...limbEnds].filter(other => other !== end && tree.isAncestor(other, end)).sort((a, b) => tree.depth(b) - tree.depth(a))[0];
    const found = shortFrom(deeper ?? chain.end);
    const made = found && !found.joints.some(id => occupied.has(id)) && add(found, chain.kind, chain.label, again => replaced.set(chain, again));
    if (!made && !legLike(chain)) { replaced.set(chain, chain); poseChainIds(chain).forEach(id => occupied.add(id)); }
  }
  chains.splice(0, chains.length, ...order.flatMap(chain => cut.includes(chain) ? (replaced.has(chain) ? [replaced.get(chain)] : []) : [chain]), ...chains.filter(chain => !order.includes(chain)));
  const short = new Map();
  for (const node of [...ends, ...knees]) {
    if (chains.some(chain => poseChainIds(chain).includes(node.ObjectId))) continue;
    const found = shortFrom(node.ObjectId), key = found && found.joints.at(-1);
    if (found && !short.has(key)) short.set(key, { ...found, kind: roleOf(node) === 'Hand' ? 'arm' : 'leg' });
  }
  // Only legs are read here, and legs come in mirrored pairs: a short limb with a mirrored twin (another short limb or a
  // leg) is a leg when it is a foot or a paw that stands with the feet; any other is left as it was.
  const legs = [...chains.filter(legLike), ...[...short.values()].filter(item => item.kind === 'leg')];
  const twinned = item => [...chains.filter(chain => legLike(chain) || plainArm(chain)), ...stubs, ...short.values()].some(other => other !== item && twins(item, other));
  for (const item of short.values()) {
    if (!twinned(item) || item.kind === 'arm' && !(legs.length && stands(item, legs))) continue;
    if (item.joints.some(id => occupied.has(id))) continue;
    add(item, 'leg');
  }
  if (unavailable) for (const stub of stubs) { const at = unavailable.findIndex(item => stub.joints.includes(item.id)); if (at >= 0) unavailable.splice(at, 1); }
  return stubs;
}

function rigidRotation(matrix) {
  if (!matrix || !finite(matrix.elements) || matrix.determinant() <= 1e-18) throw new Error('POSE requires a finite, nonsingular, positive transform.');
  const e = matrix.elements, axes = [0, 4, 8].map(offset => new Vector3(e[offset], e[offset + 1], e[offset + 2])), lengths = axes.map(axis => axis.length());
  const largest = Math.max(...lengths);
  // Authored SD quaternions are often rounded decimal values. The evaluator
  // preserves them; allow their small matrix roundoff, never authored scale.
  if (Math.min(...lengths) <= 1e-10 || lengths.some(length => Math.abs(length - largest) > largest * 2e-2) || axes.some((axis, i) => axes.some((other, j) => i !== j && Math.abs(axis.dot(other)) > largest * largest * 2e-2))) throw new Error('POSE supports positive uniform scale; nonuniform scale, reflection and shear are unsupported.');
  const rotation = new Quaternion(); matrix.decompose(new Vector3(), rotation, new Vector3()); return rotation.normalize();
}

function poseMatrixDistortion(matrix) {
  const e=matrix.elements, lengths=[0,4,8].map(i=>Math.hypot(e[i],e[i+1],e[i+2]));
  return (Math.max(...lengths)-Math.min(...lengths))/Math.max(...lengths);
}

function sampled(model, frame, sequence, globalTime) {
  if (!model.Sequences?.[sequence]?.Interval || !Number.isFinite(frame) || !Number.isFinite(globalTime)) throw new Error('Choose a local animation pose before using POSE.');
  return sampleNodeMatrices(model, frame, sequence, globalTime);
}
function point(model, node, matrices) { return v3(node.PivotPoint || model.PivotPoints[node.ObjectId]).applyMatrix4(matrices.get(node.ObjectId)); }
function chainPoint(model, chain, node, matrices) { return node.ObjectId === chain.end && chain.grip ? v3(chain.grip).applyMatrix4(matrices.get(node.ObjectId)) : point(model, node, matrices); }

// Share one read-only sampled pose across handles. This context is deliberately
// scoped to a synchronous overlay/solve, never retained across edits or frames.
export function createPoseSample(model, frame, sequence, globalTime = frame, validatedTracks = new WeakMap()) {
  return { matrices: sampled(model, frame, sequence, globalTime), byId: new Map(allNodes(model).map(node => [node.ObjectId, node])), checked: new Set(), validatedTracks };
}

export function samplePoseChain(model, chain, frame, sequence, globalTime = frame, sample = createPoseSample(model, frame, sequence, globalTime)) {
  const nodes = validatePoseChain(model, chain), { matrices, byId, checked, validatedTracks } = sample;
  // Validate ancestry even when a descendant's effective matrix happens to
  // cancel an unsupported scale. No stripped flags or hidden rig repairs.
  for (const node of nodes) {
    let ancestor = node;
    const validAncestors = [];
    while (ancestor && !checked.has(ancestor.ObjectId)) {
      for (const [property, fallback, quaternion] of [['Translation', [0, 0, 0], false], ['Rotation', [0, 0, 0, 1], true], ['Scaling', [1, 1, 1], false]]) {
        const track = ancestor[property];
        if (track?.Keys && validatedTracks.get(track) !== fallback.length) {
          if (track.Keys.some(key => !finite(key.Vector) || key.Vector.length !== fallback.length || quaternion && Math.hypot(...key.Vector) < 1e-12)) throw new Error('A POSE ancestor has an invalid transform key.');
          validatedTracks.set(track, fallback.length);
        }
        const value = sampleTrack(track, frame, { ...options(model, frame, sequence, globalTime), fallback, quaternion });
        if (!finite(value) || value.length !== fallback.length || quaternion && Math.hypot(...value) < 1e-12) throw new Error('A sampled POSE transform is invalid.');
        if (property === 'Scaling' && (value.some(component => component <= 1e-10) || value.some(component => Math.abs(component - value[0]) > Math.abs(value[0]) * 1e-5))) throw new Error('POSE supports positive uniform scale only.');
      }
      rigidRotation(matrices.get(ancestor.ObjectId)); validAncestors.push(ancestor.ObjectId); ancestor = byId.get(ancestor.Parent);
    }
    // Only mark a path after its entire ancestry passed; a failed sibling
    // must not let another handle skip the same malformed ancestor.
    for (const id of validAncestors) checked.add(id);
  }
  const points = nodes.map(node => chainPoint(model, chain, node, matrices)), root = points[0], middle = points[1], end = points.at(-1);
  const lengths = points.slice(1).map((point, i) => point.distanceTo(points[i]));
  // Classic MDX rotations can be coarsely quantized (e.g. 0.9960938 for w).
  // Track scale was checked above. Bound their actual matrix distortion rather
  // than rejecting a normal SD rig as if it had an authored nonuniform scale.
  let distortion = 0;
  for (const node of nodes) distortion = Math.max(distortion, poseMatrixDistortion(matrices.get(node.ObjectId)));
  const tolerance = Math.max(1e-7, lengths.reduce((a,b) => a+b, 0) * Math.max(2e-5, distortion * 2));
  if (!finite(points.flatMap(point => point.toArray())) || Math.min(...lengths) <= 1e-7) throw new Error('Choose joints with nonzero segment lengths.');
  const rotations = [nodes[0], nodes[1], nodes.at(-1)].map(node => rigidRotation(matrices.get(node.ObjectId)));
  return { root, middle, end, points, lengths, tolerance, distortion, rotations, matrices };
}

function perpendicular(direction, candidate, fallback) {
  const project = vector => vector.clone().addScaledVector(direction, -vector.dot(direction));
  let result = candidate && project(candidate);
  if (!result || result.lengthSq() < 1e-12) result = fallback && project(fallback);
  if (!result || result.lengthSq() < 1e-12) {
    const axis = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].sort((a, b) => Math.abs(a.dot(direction)) - Math.abs(b.dot(direction)))[0];
    result = project(axis);
  }
  return result.normalize();
}

/** Analytical geometry only. The adapter below verifies the result through
 * Warcraft's pivot/hierarchy evaluator after each changed joint. */
export function solveTwoBone(pose, target, pole, bendMemory) {
  target = v3(target);
  if (!finite(target.toArray()) || pole && !finite(v3(pole).toArray())) throw new Error('POSE target must be finite.');
  const { root, middle, end, lengths: [a, b], tolerance } = pose;
  const offset = target.clone().sub(root), distance = offset.length();
  let direction = distance > tolerance ? offset.divideScalar(distance) : end.clone().sub(root).normalize();
  if (direction.lengthSq() < .5) direction = middle.clone().sub(root).normalize();
  // The current elbow/knee is the authority. Memory only resolves a genuinely
  // straight/folded chain; ordinary FK edits cannot pull toward an old bend.
  const sampledDirection = end.clone().sub(root).normalize();
  if (sampledDirection.lengthSq() < .5) sampledDirection.copy(middle).sub(root).normalize();
  const sampledBend = middle.clone().sub(root), projectedBend = sampledBend.clone().addScaledVector(sampledDirection, -sampledBend.dot(sampledDirection));
  const transport = new Quaternion().setFromUnitVectors(sampledDirection, direction);
  const fallback = bendMemory ? v3(bendMemory) : new Vector3(0, 0, 1).applyQuaternion(pose.rotations?.[0] || new Quaternion());
  const bend = perpendicular(direction, pole ? v3(pole).sub(root) : projectedBend.lengthSq() > tolerance * tolerance ? projectedBend.applyQuaternion(transport) : null, fallback.applyQuaternion(transport));
  const inner = Math.abs(a - b), outer = a + b;
  const reach = Math.max(Math.max(inner, tolerance * .1), Math.min(outer, distance));
  const along = (a * a - b * b + reach * reach) / (2 * reach), height = Math.sqrt(Math.max(0, a * a - along * along));
  return { middle: root.clone().addScaledVector(direction, along).addScaledVector(bend, height), end: root.clone().addScaledVector(direction, reach), bend, clamped: distance < inner - tolerance || distance > outer + tolerance };
}

function setWorldRotation(model, node, desired, matrices, frame, sequence, globalTime) {
  const parentRotation = rigidRotation(movementParentMatrix(node, matrices));
  const local = parentRotation.invert().multiply(desired).normalize();
  const reference = new Quaternion().fromArray(sampleTrack(node.Rotation, frame, { ...options(model, frame, sequence, globalTime), fallback: [0, 0, 0, 1], quaternion: true })).normalize();
  if (local.dot(reference) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
  const change = { id: node.ObjectId, property: 'Rotation', value: local.toArray() };
  const prepared = prepareMovementPose(model, [change], frame, sequence);
  for (const item of prepared) node[item.property] = item.track;
  return change;
}

// An imported mesh origin may be far from its visible endpoint. Rotate that
// endpoint around its grip using ordinary native Translation compensation.
// The model's pivot, parent, geometry and weights are never rewritten.
function orientChainEnd(model, chain, node, desired, matrices, frame, sequence, globalTime) {
  const grip = chain.grip && chainPoint(model, chain, node, matrices);
  const changes = [setWorldRotation(model, node, desired, matrices, frame, sequence, globalTime)];
  if (grip) {
    const delta = grip.sub(chainPoint(model, chain, node, sampled(model, frame, sequence, globalTime)));
    const inverse = movementParentMatrix(node, matrices).clone().invert();
    const local = delta.applyMatrix4(inverse).sub(new Vector3().applyMatrix4(inverse));
    const change = { id: node.ObjectId, property: 'Translation', value: v3(sampleMovement(model, node, 'Translation', frame, sequence)).add(local).toArray() };
    for (const item of prepareMovementPose(model, [change], frame, sequence)) node[item.property] = item.track;
    changes.push(change);
  }
  return changes;
}

function solveChainOnClone(model, chain, frame, sequence, target, { pole, orientation, bendMemory, strict = false, globalTime = frame, validatedTracks = new WeakMap() } = {}) {
  if (orientation && (!finite(orientation) || orientation.length !== 4 || Math.hypot(...orientation) < 1e-12)) throw new Error('POSE endpoint orientation must be a finite quaternion.');
  const pose = samplePoseChain(model, chain, frame, sequence, globalTime, createPoseSample(model, frame, sequence, globalTime, validatedTracks));
  if (poseChainIds(chain).length > 3 || pose.distortion > 2e-4) return solveExtendedChain(model, chain, pose, frame, sequence, target, { pole, orientation, strict, bendMemory, globalTime, validatedTracks });
  const geometry = solveTwoBone(pose, target, pole, bendMemory);
  if (!pole && v3(target).distanceToSquared(pose.end) < 1e-20 && (!orientation || 1 - Math.abs(new Quaternion().fromArray(orientation).normalize().dot(pose.rotations[2])) < 1e-12)) return { changes: [], bend: geometry.bend.toArray(), clamped: false, pose };
  if (strict && geometry.clamped) throw new Error('Pinned foot is out of reach. Move the body closer; this preview is rejected.');
  const nodes = validatePoseChain(model, chain), changes = [];
  const swing = (from, to) => new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
  const rootRotation = swing(pose.middle.clone().sub(pose.root), geometry.middle.clone().sub(pose.root)).multiply(pose.rotations[0]);
  changes.push(setWorldRotation(model, nodes[0], rootRotation, pose.matrices, frame, sequence, globalTime));
  let matrices = sampled(model, frame, sequence, globalTime), currentMiddle = point(model, nodes[1], matrices), currentEnd = chainPoint(model, chain, nodes[2], matrices);
  if (currentMiddle.distanceTo(geometry.middle) > pose.tolerance * 4) throw new Error('This hierarchy does not preserve rigid limb motion. No pose was applied.');
  const middleRotation = swing(currentEnd.sub(currentMiddle), geometry.end.clone().sub(currentMiddle)).multiply(rigidRotation(matrices.get(chain.middle)));
  changes.push(setWorldRotation(model, nodes[1], middleRotation, matrices, frame, sequence, globalTime));
  matrices = sampled(model, frame, sequence, globalTime);
  const endpointRotation = orientation ? new Quaternion().fromArray(orientation).normalize() : pose.rotations[2];
  changes.push(...orientChainEnd(model, chain, nodes[2], endpointRotation, matrices, frame, sequence, globalTime));
  const result = samplePoseChain(model, chain, frame, sequence, globalTime, createPoseSample(model, frame, sequence, globalTime, validatedTracks));
  if (result.root.distanceTo(pose.root) > pose.tolerance || result.end.distanceTo(geometry.end) > pose.tolerance * 4 || result.lengths.some((length, i) => Math.abs(length - pose.lengths[i]) > pose.tolerance * 4) || 1 - Math.abs(result.rotations[2].dot(endpointRotation)) > 1e-7) throw new Error('POSE verification failed. The limb remains unchanged.');
  return { changes, bend: geometry.bend.toArray(), clamped: geometry.clamped, pose: result };
}

// FABRIK keeps all of a horse leg's native segments. The native evaluator is
// the final authority, including the small errors from quantized SD rotations.
function solveExtendedChain(model, chain, pose, frame, sequence, target, { pole, orientation, strict, bendMemory, globalTime, validatedTracks }) {
  const nodes = validatePoseChain(model, chain), goal = v3(target), points = pose.points.map(point => point.clone());
  const total = pose.lengths.reduce((a,b) => a+b,0), inner = Math.max(0, 2*Math.max(...pose.lengths)-total);
  const distance = goal.distanceTo(points[0]), clamped = distance > total + pose.tolerance || distance < inner - pose.tolerance;
  if (strict && clamped) throw new Error('Pinned foot is out of reach.');
  const direction = goal.clone().sub(points[0]).normalize();
  const rememberedBend = perpendicular(direction, pose.middle.clone().sub(pose.root), bendMemory && v3(bendMemory));
  if (distance < total - pose.tolerance && points.slice(1,-1).every(point => point.clone().sub(points[0]).cross(direction).length() < pose.tolerance)) {
    let along=0; const height=Math.sqrt(Math.max(0,total*total-distance*distance))*.25;
    for(let i=1;i<points.length-1;i++){along+=pose.lengths[i-1];points[i].addScaledVector(rememberedBend,Math.sin(Math.PI*along/total)*height);}
  }
  if (pole) {
    const axis = points.at(-1).clone().sub(points[0]).normalize(), from = perpendicular(axis, points[1].clone().sub(points[0])), to = perpendicular(axis, v3(pole).sub(points[0]));
    const turn = new Quaternion().setFromAxisAngle(axis, Math.atan2(axis.dot(from.clone().cross(to)), from.dot(to)));
    for (let i=1;i<points.length-1;i++) points[i].sub(points[0]).applyQuaternion(turn).add(points[0]);
  }
  if (distance >= total) {
    const direction = goal.clone().sub(points[0]).normalize();
    for (let i=1;i<points.length;i++) points[i].copy(points[i-1]).addScaledVector(direction,pose.lengths[i-1]);
  } else {
    const root = points[0].clone();
    for (let sweep=0;sweep<48;sweep++) {
      points.at(-1).copy(goal);
      for (let i=points.length-2;i>=0;i--) { const direction=points[i].clone().sub(points[i+1]); if(direction.lengthSq()<1e-16) direction.copy(pose.points[i]).sub(pose.points[i+1]); points[i].copy(points[i+1]).addScaledVector(direction.normalize(),pose.lengths[i]); }
      points[0].copy(root);
      for (let i=1;i<points.length;i++) { const direction=points[i].clone().sub(points[i-1]); if(direction.lengthSq()<1e-16) direction.copy(pose.points[i]).sub(pose.points[i-1]); points[i].copy(points[i-1]).addScaledVector(direction.normalize(),pose.lengths[i-1]); }
      if(points.at(-1).distanceTo(goal)<Math.max(1e-6,total*1e-6)) break;
    }
  }
  for (let i=0;i<nodes.length-1;i++) {
    const matrices=sampled(model,frame,sequence,globalTime), origin=point(model,nodes[i],matrices);
    const from=chainPoint(model,chain,nodes[i+1],matrices).sub(origin), to=points[i+1].clone().sub(points[i]);
    if(from.lengthSq()>1e-16&&to.lengthSq()>1e-16) setWorldRotation(model,nodes[i],new Quaternion().setFromUnitVectors(from.normalize(),to.normalize()).multiply(rigidRotation(matrices.get(nodes[i].ObjectId))),matrices,frame,sequence,globalTime);
  }
  const desired = orientation ? new Quaternion().fromArray(orientation).normalize() : pose.rotations[2];
  const endpointChanges=orientChainEnd(model,chain,nodes.at(-1),desired,sampled(model,frame,sequence,globalTime),frame,sequence,globalTime);
  const result=samplePoseChain(model,chain,frame,sequence,globalTime,createPoseSample(model,frame,sequence,globalTime,validatedTracks));
  if(strict && result.end.distanceTo(goal)>Math.max(pose.tolerance*8,total*1e-3)) throw new Error('Move closer to the pinned foot.');
  const solvedDirection=result.end.clone().sub(result.root).normalize(), bend=perpendicular(solvedDirection,result.middle.clone().sub(result.root),rememberedBend);
  return { changes:[...nodes.slice(0,-1).map(node=>({id:node.ObjectId,property:'Rotation',value:sampleMovement(model,node,'Rotation',frame,sequence)})),...endpointChanges], bend:bend.toArray(), clamped, pose:result };
}

// A shallow model with detached node/track records is sufficient: solvers never
// mutate geometry, pivots, resources, intervals or the model's editor metadata.
export function posePreviewModel(model) {
  const copy = { ...model }, copies = new Map();
  for (const key of NODE_COLLECTION_KEYS) if (model[key]) copy[key] = model[key].map(node => {
    if (!node) return node;
    if (!copies.has(node)) copies.set(node, { ...node });
    return copies.get(node);
  });
  return copy;
}

export function solvePoseLimb(model, chain, frame, sequence, target, settings = {}) {
  const copy = posePreviewModel(model), { config, restrictions = {}, globalTime = frame } = settings;
  const bodyTarget = config && !settings.pole ? limbBodyTarget(model, config, chain, restrictions) : null;
  if (!bodyTarget) return solveChainOnClone(copy, chain, frame, sequence, target, settings);
  const pose = samplePoseChain(model, chain, frame, sequence, globalTime);
  const offset = v3(target).sub(pose.end).multiplyScalar(.15);
  if (offset.lengthSq() < 1e-20) return solveChainOnClone(copy, chain, frame, sequence, target, settings);
  const id = bodyTarget.kind === 'body' ? config.body : bodyTarget.id;
  const body = solvePoseNode(model, id, poseNodeConstraints(model, config, id, 'move', bodyTarget).filter(pin => pin.chain.key !== chain.key), frame, sequence,
    { mode: 'move', space: 'world', values: offset.toArray(), restrictions, control: poseNodeControl(model, config, bodyTarget, 'move') }, globalTime);
  applyMovementPose(copy, body.changes, frame, sequence, restrictions);
  const result = solveChainOnClone(copy, chain, frame, sequence, target, { ...settings, orientation: settings.orientation || pose.rotations[2].toArray() });
  const changes = [...new Map([...body.changes, ...result.changes].map(item => [`${item.id}:${item.property}`, item])).values()];
  prepareMovementPose(model, changes, frame, sequence, restrictions);
  return { ...body, ...result, changes, bends: [...(body.bends || []), { key: chain.key, local: v3(result.bend).applyQuaternion(result.pose.rotations[0].clone().invert()).toArray() }] };
}

/** Turn the limb's bending plane around its fixed root and endpoint. Rotating
 * the native root carries every intermediate joint, including long SD chains;
 * the endpoint's orientation is restored through the existing native writer. */
export function swivelPoseLimb(model, chain, frame, sequence, radians, globalTime = frame, bendMemory) {
  if (!Number.isFinite(radians)) throw new Error('Bend needs a finite angle.');
  const copy = posePreviewModel(model), pose = samplePoseChain(copy, chain, frame, sequence, globalTime);
  const angle = radians % (Math.PI * 2);
  if (Math.abs(angle) < 1e-12) return { changes: [], pose };
  const axis = pose.end.clone().sub(pose.root);
  // A completely folded limb has no root-to-end direction. Use a stable axis
  // perpendicular to its first segment; its coincident endpoint stays fixed.
  if (axis.lengthSq() < pose.tolerance * pose.tolerance) axis.copy(perpendicular(pose.middle.clone().sub(pose.root).normalize(), new Vector3(0, 0, 1).applyQuaternion(pose.rotations[0])));
  axis.normalize();
  const turn = new Quaternion().setFromAxisAngle(axis, angle), nodes = validatePoseChain(copy, chain);
  const projected = pose.middle.clone().sub(pose.root); projected.addScaledVector(axis, -projected.dot(axis));
  const fallback = bendMemory ? v3(bendMemory) : perpendicular(axis, new Vector3(0, 0, 1).applyQuaternion(pose.rotations[0]), new Vector3(1, 0, 0).applyQuaternion(pose.rotations[0]));
  const bend = perpendicular(axis, projected.lengthSq() > pose.tolerance * pose.tolerance ? projected : null, fallback);
  const desiredBend = bend.clone().applyQuaternion(turn);
  const changes = [setWorldRotation(copy, nodes[0], turn.clone().multiply(pose.rotations[0]), pose.matrices, frame, sequence, globalTime)];
  // Use the existing native-evaluated solver for rounded SD rotations, just
  // as endpoint Move does. Their sampled matrices are only approximately rigid.
  if (pose.distortion > 2e-4) {
    const pole = pose.middle.clone().addScaledVector(bend, Math.max(...pose.lengths) * .45).sub(pose.root).applyQuaternion(turn).add(pose.root);
    return solveChainOnClone(copy, chain, frame, sequence, pose.end, { pole, orientation: pose.rotations[2].toArray(), bendMemory: desiredBend, strict: true, globalTime });
  }
  changes.push(...orientChainEnd(copy, chain, nodes.at(-1), pose.rotations[2], sampled(copy, frame, sequence, globalTime), frame, sequence, globalTime));
  const result = samplePoseChain(copy, chain, frame, sequence, globalTime);
  if (result.root.distanceTo(pose.root) > pose.tolerance * 4 || result.end.distanceTo(pose.end) > pose.tolerance * 4 || result.lengths.some((length, index) => Math.abs(length - pose.lengths[index]) > pose.tolerance * 4) || 1 - Math.abs(result.rotations[2].dot(pose.rotations[2])) > 1e-7) throw new Error('This limb cannot keep its endpoint fixed while bending.');
  return { changes, pose: result, bend: desiredBend.toArray() };
}

export function turnPoseEndpoint(model, chain, frame, sequence, rotation, globalTime = frame) {
  const copy = posePreviewModel(model), pose = samplePoseChain(copy, chain, frame, sequence, globalTime), nodes = validatePoseChain(copy, chain);
  const delta = new Quaternion().fromArray(rotation);
  if (!finite(delta.toArray()) || delta.lengthSq() < 1e-12) throw new Error('Turn needs a finite rotation.');
  return { changes: orientChainEnd(copy, chain, nodes.at(-1), delta.normalize().multiply(pose.rotations[2]), pose.matrices, frame, sequence, globalTime) };
}

export function validatePoseBody(model, bodyId, legs, index = nodeIndex(model)) {
  const byId = hierarchy(model, [bodyId], index);
  const used = new Set();
  for (const chain of legs) {
    const nodes = validatePoseChain(model, chain, index);
    for (const node of nodes) { if (used.has(node.ObjectId)) throw new Error('Pinned legs must have separate joint chains.'); used.add(node.ObjectId); }
    let child = nodes[0], parent = byId.get(child.Parent);
    while (parent) {
      if (child.Flags & 1) throw new Error('This leg disables inherited translation from the body. Choose a body that drives the leg roots.');
      if (parent.ObjectId === bodyId) break;
      child = parent; parent = byId.get(parent.Parent);
    }
    if (!parent) throw new Error('Choose a body node whose hierarchy drives every configured leg root.');
  }
  return byId.get(bodyId);
}

export function suggestPoseBody(model, legs, index = nodeIndex(model)) {
  if (!legs.length) throw new Error('No limb roots are mapped yet. Choose a body node directly.');
  const { byId } = index, seen = new Set();
  let parent = byId.get(byId.get(legs[0].root)?.Parent);
  while (parent && !seen.has(parent.ObjectId)) {
    seen.add(parent.ObjectId);
    try { validatePoseBody(model, parent.ObjectId, legs, index); return parent.ObjectId; } catch { parent = byId.get(parent.Parent); }
  }
  throw new Error('No shared Bone or Helper ancestor drives these legs.');
}

export function solvePoseBody(model, bodyId, pinnedLegs, frame, sequence, displacement, globalTime = frame) {
  return solvePoseNode(model, bodyId, pinnedLegs, frame, sequence, { mode: 'move', space: 'world', values: v3(displacement).toArray() }, globalTime);
}

export function poseAffectedPins(model, config, id, index = nodeIndex(model)) {
  return config.chains.filter(chain => config.pins.includes(chain.key) && chain.end !== id && index.isAncestor(chain.end, id));
}

const upperBodyRoles = new Set(['Spine', 'Chest', 'Neck', 'Head', 'Tail', 'Wing']);

/** A handle grips the part, while its native marker remains at the joint.
 * Use the existing skin centroid reader, including SD mesh children below a
 * helper. The grip is a fixed model-space point, never a new rig node. */
export function poseControlGrip(model, id, nodes = allNodes(model)) {
  const node = nodes.find(node => node.ObjectId === id);
  const pivot = v3(node.PivotPoint || model.PivotPoints[id]), identity = new Map();
  const centers = [node, ...nodes.filter(child => child.Parent === id && !upperBodyRoles.has(poseNodeRole(child)))]
    .map(child => movementBoneVertexCenter(model, child.ObjectId, identity)?.center).filter(Boolean);
  if (centers.length) {
    const center = centers.reduce((sum, center) => sum.add(center), new Vector3()).divideScalar(centers.length);
    if (center.distanceToSquared(pivot) > 1e-8) return center;
  }
  const child = nodes.find(child => child.Parent === id && upperBodyRoles.has(poseNodeRole(child)));
  if (child) {
    const toward = v3(child.PivotPoint || model.PivotPoints[child.ObjectId]);
    if (toward.distanceToSquared(pivot) > 1e-8) return pivot.clone().lerp(toward, .5);
  }
  const parent = nodes.find(parent => parent.ObjectId === node.Parent);
  const direction = parent ? pivot.clone().sub(v3(parent.PivotPoint || model.PivotPoints[parent.ObjectId])).multiplyScalar(.5) : new Vector3(0, 0, 1);
  if (direction.lengthSq() < 1e-8) direction.set(0, 0, 1);
  return pivot.add(direction);
}

export function poseNodeControl(model, config, target, mode = 'move', index = nodeIndex(model)) {
  const id = target?.kind === 'body' ? config.body : target?.id, { byId } = index;
  const node = byId.get(id), joints = [];
  if (!node || target?.marker || !['move', 'rotate'].includes(mode)) return { joints, heads: [] };
  if (mode === 'move' && id !== config.body && (config.nodes || []).includes(id) && (upperBodyRoles.has(poseRole(model, config, id)) || poseRole(model, config, id) === 'Body')) {
    const transforms = new Set(transformNodes(model).map(node => node.ObjectId)), visited = new Set();
    let joint = node; const pending = [];
    const limbJoints = new Set(config.chains.flatMap(chain => [chain.root, chain.middle, chain.end]));
    while (joint && joint.ObjectId !== config.body && transforms.has(joint.ObjectId) && !visited.has(joint.ObjectId) && !limbJoints.has(joint.ObjectId) && (!['Body', 'Pelvis'].includes(poseRole(model, config, joint.ObjectId)) || joint.ObjectId === id)) {
      pending.unshift(joint.ObjectId);
      if (upperBodyRoles.has(poseRole(model, config, joint.ObjectId)) || joint.ObjectId === id) { joints.unshift(...pending); pending.length = 0; }
      visited.add(joint.ObjectId); joint = byId.get(joint.Parent);
    }
    if (joint && (joint.ObjectId === config.body || ['Body','Pelvis'].includes(poseRole(model,config,joint.ObjectId)))) joints.unshift(...pending);
  }
  let driver = joints[0] ?? id;
  if (poseRole(model, config, id) === 'Pelvis') {
    let parent = byId.get(node.Parent);
    while (parent) {
      if (parent.ObjectId === config.body || poseRole(model, config, parent.ObjectId) === 'Body') { driver = parent.ObjectId; break; }
      parent = byId.get(parent.Parent);
    }
  }
  if (poseRole(model, config, id) === 'Pelvis' && config.carriers?.[driver] != null) { joints.push(id); driver = id; }
  const followers = [...(config.followers?.[driver] || [])], carriers = config.carriers || {};
  for (let added = true; added;) {
    added = false;
    for (const [key, anchor] of Object.entries(carriers)) {
      const follower = Number(key);
      if (follower !== driver && !followers.includes(follower) && [driver,...followers].some(root => index.isAncestor(anchor, root))) { followers.push(follower); added = true; }
    }
  }
  const heads = (config.nodes || []).filter(head => head !== id && poseRole(model, config, head) === 'Head' && [driver, ...followers].some(root => index.isAncestor(head, root)));
  return { joints, heads, driver, followers, carriers };
}

export function poseControlPoint(model, config, id, matrices, nodes = allNodes(model)) {
  const node = nodes.find(node => node.ObjectId === id);
  const grip = id !== config.body && (upperBodyRoles.has(poseRole(model, config, id, nodes)) || poseRole(model, config, id, nodes) === 'Body') && (config.nodes || []).includes(id);
  return (grip ? poseControlGrip(model, id, nodes) : v3(node.PivotPoint || model.PivotPoints[id])).applyMatrix4(matrices.get(id));
}

// Solve only rotations on the existing upper-body links. Damped coordinate
// descent shares a drag through the neck/spine without translating a joint or
// imposing anatomical angle limits. Geometry iterations stay off the model;
// the final rotations go through the same native adapter as limb IK.
function solveConnectedOnClone(model, joints, grip, target, frame, sequence, globalTime) {
  const byId = hierarchy(model, joints), matrices = sampled(model, frame, sequence, globalTime);
  const nodes = joints.map(id => byId.get(id)), points = nodes.map(node => point(model, node, matrices));
  const checked = new Set();
  for (let node of nodes) while (node && !checked.has(node.ObjectId)) {
    checked.add(node.ObjectId);
    const scale = sampleTrack(node.Scaling, frame, { ...options(model, frame, sequence, globalTime), fallback: [1, 1, 1] });
    if (!finite(scale) || scale.some(value => value <= 1e-10 || Math.abs(value - scale[0]) > Math.abs(scale[0]) * 1e-5)) throw new Error('Connected posing requires positive uniform scale.');
    node = byId.get(node.Parent);
  }

  points.push(grip.clone().applyMatrix4(matrices.get(joints.at(-1))));
  const start = points.map(point => point.clone()), rotations = nodes.map(node => rigidRotation(matrices.get(node.ObjectId)));
  const distortion = Math.max(...nodes.map(node => poseMatrixDistortion(matrices.get(node.ObjectId))));
  const tolerance = Math.max(1e-6, points.slice(1).reduce((sum, point, i) => sum + point.distanceTo(points[i]), 0) * Math.max(2e-5, distortion * 2));
  if (points.at(-1).distanceTo(target) <= tolerance * .01) return;
  for (let iteration = 0; iteration < 32; iteration++) {
    for (let i = joints.length - 1; i >= 0; i--) {
      const from = points.at(-1).clone().sub(points[i]), to = target.clone().sub(points[i]);
      if (from.lengthSq() < 1e-16 || to.lengthSq() < 1e-16) continue;
      const swing = new Quaternion().slerp(new Quaternion().setFromUnitVectors(from.normalize(), to.normalize()), .65);
      for (let j = i + 1; j < points.length; j++) points[j].sub(points[i]).applyQuaternion(swing).add(points[i]);
      for (let j = i; j < rotations.length; j++) rotations[j].premultiply(swing).normalize();
    }
    if (points.at(-1).distanceTo(target) < tolerance) break;
  }
  for (let i = 0; i < nodes.length; i++) setWorldRotation(model, nodes[i], rotations[i], sampled(model, frame, sequence, globalTime), frame, sequence, globalTime);
  const after = sampled(model, frame, sequence, globalTime), actual = nodes.map(node => point(model, node, after));
  actual.push(grip.clone().applyMatrix4(after.get(joints.at(-1))));
  if (actual.some((point, i) => point.distanceTo(points[i]) > tolerance * 8) || actual.slice(1).some((point, i) => Math.abs(point.distanceTo(actual[i]) - start[i + 1].distanceTo(start[i])) > tolerance * 8)) throw new Error('This upper-body hierarchy cannot preserve connected motion.');
}

// Automatic targets belong to ancestors of a complete limb. Selecting a limb's
// own joints still permits ordinary FK; explicit pins retain their constraint.
export function poseNodeConstraints(model, config, id, mode = 'move', target = config.target) {
  const index = nodeIndex(model), control = poseNodeControl(model, config, target, mode, index);
  id = control.driver ?? control.joints[0] ?? id;
  const drivers = [id, ...(control.followers || [])];
  const pinned = new Set(drivers.flatMap(id => poseAffectedPins(model, config, id, index)).map(chain => chain.key));
  return config.chains.filter(chain => pinned.has(chain.key) ||
    ['move', 'rotate'].includes(mode) && chain.root !== id && index.isAncestor(chain.root, id))
    .map(chain => ({ chain, pinned: pinned.has(chain.key), bendLocal: config.bends?.[chain.key], target: config.targets?.[chain.key] }));
}

/** True when a Pelvis handle would only repeat Body: Move and Rotate both resolve to
 * exactly Body's control (driver, joints, followers, carriers and head compensation,
 * hence the same constraints). A rider's pelvis drives its own rider body and stays.
 * Scale is not compared: it acts on the selected bone itself, so Pelvis Scale differs. */
export function poseDuplicatesBody(model, config, id) {
  if (id === config.body || config.body == null || poseRole(model, config, id) !== 'Pelvis') return false;
  try {
    return ['move', 'rotate'].every(mode => JSON.stringify(poseNodeControl(model, config, { kind: 'node', id }, mode)) === JSON.stringify(poseNodeControl(model, config, { kind: 'body' }, mode)));
  } catch { return false; }
}

// Reuse an unreachable automatic goal only while its sampled pose still matches.
// FK edits, Undo, scrubbing and changed mappings therefore rebase from native data.
function matchesPoseTarget(target, chain, pose, frame, sequence) {
  return target?.frame === frame && target.sequence === sequence &&
    poseChainIds(chain).length === target.joints.length && poseChainIds(chain).every((id, i) => id === target.joints[i]) &&
    [pose.root, pose.middle, pose.end].every((point, i) => point.distanceTo(v3(target.points[i])) <= pose.tolerance * .1) &&
    pose.rotations.every((rotation, i) => 1 - Math.abs(rotation.dot(new Quaternion().fromArray(target.rotations[i]))) < 1e-9);
}

export function withPoseResult(config, result) {
  return { ...config,
    bends: { ...config.bends, ...Object.fromEntries((result.bends || []).map(bend => [bend.key, bend.local])) },
    targets: { ...config.targets, ...Object.fromEntries((result.targets || []).map(target => [target.key, target])) },
  };
}

// First intersection along a body translation, including an inner reach limit.
// Keeping the valid prefix makes continued dragging stay at the boundary.
function reachFraction(relative, delta, inner, outer) {
  const a = delta.lengthSq(); if (a < 1e-20) return 1;
  const b = 2 * relative.dot(delta), distance = relative.length();
  const roots = radius => { const c = relative.lengthSq() - radius * radius, d = b * b - 4 * a * c; return d < 0 ? null : [(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)]; };
  const far = roots(Math.max(outer, distance)), near = inner > 1e-8 ? roots(Math.min(inner, distance)) : null;
  let fraction = far ? Math.max(0, far[1]) : 1;
  if (near && near[0] >= 0 && near[1] > near[0]) fraction = Math.min(fraction, near[0]);
  return Math.min(1, fraction);
}

function limbBracketFrames(byId, chain, time, [start, end]) {
  let before = -Infinity, after = Infinity;
  for (const id of poseChainIds(chain)) for (const property of Object.values(movementProperties)) {
    const track = byId.get(id)?.[property];
    if (!track?.Keys || isGlobalTrack(track)) continue;
    for (const { Frame } of track.Keys) {
      if (Frame >= start && Frame < time) before = Math.max(before, Frame);
      if (Frame <= end && Frame > time) after = Math.min(after, Frame);
    }
  }
  return [before, after].filter(Number.isFinite);
}

/** Ancestor moves solve affected limbs toward their current endpoint poses.
 * Automatic targets yield at reach; only explicit pins limit the body move. */
export function solvePoseNode(model, id, constraints, frame, sequence, change, globalTime = frame) {
  const validatedTracks = new WeakMap();
  const poseAt = (source, chain) => samplePoseChain(source, chain, frame, sequence, globalTime, createPoseSample(source, frame, sequence, globalTime, validatedTracks));
  const node = allNodes(model).find(node => node.ObjectId === id), property = movementProperties[change.mode];
  if (!node || !property) throw new Error('Select an object and a Movement tool.');
  const values = change.values || ['X', 'Y', 'Z'].map(axis => axis === change.axis ? change.amount : change.mode === 'scale' ? 1 : 0);
  if (values.length !== 3 || !finite(values)) throw new Error('Enter finite X, Y, and Z values.');
  const control = change.control || { joints: [], heads: [] }, driver = control.driver ?? control.joints[0] ?? id, followers = control.followers || [];
  if (!control.joints.length) id = driver;
  const initialMatrices = control.joints.length || control.heads.length ? sampled(model, frame, sequence, globalTime) : null;
  const grip = control.joints.length ? poseControlGrip(model, id) : null;
  let offset = v3(values);
  if (grip && change.space === 'local') offset.applyQuaternion(rigidRotation(initialMatrices.get(id)));
  offset.fromArray(constrainMovementVector(offset.toArray(), change));
  const headRotations = control.heads.map(id => ({ id, rotation: rigidRotation(initialMatrices.get(id)) }));
  const index = nodeIndex(model), used = new Set(), captured = constraints.filter(pin => [driver, ...followers].some(root => pin.chain.end !== root && index.isAncestor(pin.chain.end, root))).map(pin => {
    for (const joint of poseChainIds(pin.chain)) { if (used.has(joint)) throw new Error('Limb controls must have separate joint chains.'); used.add(joint); }
    const pose = poseAt(model, pin.chain);
    const target = pin.pinned === false && matchesPoseTarget(pin.target, pin.chain, pose, frame, sequence) ? pin.target : null;
    return { ...pin, pinned: pin.pinned !== false, pose, position: v3(pin.position || target?.position || pose.end), orientation: pin.orientation || target?.orientation || pose.rotations[2].toArray() };
  });
  const fixed = captured.filter(pin => pin.pinned);
  const reachBounds = pose => { const outer = pose.lengths.reduce((a,b) => a+b,0); return [Math.max(0, 2 * Math.max(...pose.lengths) - outer), outer]; };
  const transformed = fraction => {
    const copy = posePreviewModel(model), target = allNodes(copy).find(item => item.ObjectId === id);
    if (grip) {
      const goal = grip.clone().applyMatrix4(initialMatrices.get(id)).addScaledVector(offset, fraction);
      solveConnectedOnClone(copy, control.joints, grip, goal, frame, sequence, globalTime);
    } else {
      // Ordinary Movement owns these tracks in-place; detach just its channels.
      for (const channel of Object.values(movementProperties)) if (target[channel]) target[channel] = structuredClone(target[channel]);
      const scaled = values.map(value => change.mode === 'scale' ? 1 + (value - 1) * fraction : value * fraction);
      applyMovementTransform(copy, [id], frame, sequence, { ...change, values: scaled });
    }
    if (followers.length) {
      const before = sampled(model, frame, sequence, globalTime);
      for (const follower of followers) {
        const anchor = control.carriers?.[follower] ?? id, after = sampled(copy, frame, sequence, globalTime);
        const delta = after.get(anchor).clone().multiply(before.get(anchor).clone().invert());
        const carried = allNodes(copy).find(node => node.ObjectId === follower);
        for (const channel of ['Translation', 'Rotation']) if (carried[channel]) carried[channel] = structuredClone(carried[channel]);
        const origin = point(model, carried, before), goal = origin.clone().applyMatrix4(delta);
        applyMovementTransform(copy, [follower], frame, sequence, { mode: 'move', space: 'world', values: goal.sub(origin).toArray() });
        setWorldRotation(copy, carried, rigidRotation(delta).multiply(rigidRotation(before.get(follower))), sampled(copy, frame, sequence, globalTime), frame, sequence, globalTime);
      }
    }
    return copy;
  };
  const reachable = copy => fixed.every(pin => {
    const pose = poseAt(copy, pin.chain), distance = pose.root.distanceTo(pin.position);
    return distance <= reachBounds(pose)[1] + pose.tolerance * .1 && distance >= reachBounds(pose)[0] - pose.tolerance * .1;
  });
  let fraction = 1, copy = transformed(1), blockingKeys = [];
  if (fixed.length) {
    let linear = change.mode === 'move' && !grip;
    const poses = fixed.map(pin => poseAt(copy, pin.chain));
    linear &&= poses.every((pose, i) => pose.lengths.every((length, j) => Math.abs(length - fixed[i].pose.lengths[j]) < pose.tolerance));
    if (linear) for (let i = 0; i < fixed.length; i++) {
      const pin = fixed[i], delta = poses[i].root.clone().sub(pin.pose.root);
      const boundary = reachFraction(pin.pose.root.clone().sub(pin.position), delta, ...reachBounds(pin.pose));
      if (boundary < fraction - 1e-7) { fraction = boundary; blockingKeys = [pin.chain.key]; }
      else if (boundary < 1 && Math.abs(boundary - fraction) <= 1e-7) blockingKeys.push(pin.chain.key);
      fraction = Math.min(fraction, boundary);
    }
    else {
      // Rotated/scaled ancestry follows the existing transform, not a linear
      // substitute. Locate its first reach boundary without running IK loops.
      let previous = 0;
      for (let step = 1; step <= 8; step++) {
        const next = step / 8;
        if (!reachable(next === 1 ? copy : transformed(next))) {
          let low = previous, high = next;
          for (let iteration = 0; iteration < 20; iteration++) { const middle = (low + high) / 2; if (reachable(transformed(middle))) low = middle; else high = middle; }
          fraction = low;
          const beyond = transformed(high);
          blockingKeys = fixed.filter(pin => {
            const pose = poseAt(beyond, pin.chain), distance = pose.root.distanceTo(pin.position), [inner, outer] = reachBounds(pose);
            return distance > outer + pose.tolerance * .1 || distance < inner - pose.tolerance * .1;
          }).map(pin => pin.chain.key);
          break;
        }
        previous = next;
      }
    }
    if (fraction < 1) copy = transformed(Math.max(0, fraction * (1 - 1e-7)));
  }
  const byId = new Map(allNodes(copy).map(node => [node.ObjectId, node])), target = byId.get(id);
  const changes = grip ? control.joints.map(id => ({ id, property: 'Rotation', value: sampleMovement(copy, byId.get(id), 'Rotation', frame, sequence) })) : [{ id, property, value: sampleMovement(copy, target, property, frame, sequence) }], bends = [];
  for (const id of followers) for (const property of ['Translation', 'Rotation']) changes.push({ id, property, value: sampleMovement(copy, byId.get(id), property, frame, sequence) });
  if (change.rotateOnOwnAxis && change.mode === 'rotate') changes.push({ id, property: 'Translation', value: sampleMovement(copy, target, 'Translation', frame, sequence) });
  // Only native ancestors drive a given foot or hand during MDX playback.
  // Carried branches have their own driver keys on the follower nodes above.
  const driverTracks = new Set(changes.map(item => `${item.id}:${item.property}`));
  const brackets = captured.map(({ chain }) => ({
    ancestors: new Set(index.ancestors(chain.end)),
    frames: limbBracketFrames(index.byId, chain, frame, model.Sequences[sequence].Interval),
  }));
  for (const pin of captured) {
    let result;
    try { result = solveChainOnClone(copy, pin.chain, frame, sequence, pin.position, { orientation: pin.orientation, bendMemory: pin.bendLocal && v3(pin.bendLocal).applyQuaternion(pin.pose.rotations[0]), strict: pin.pinned, globalTime, validatedTracks }); }
    catch (cause) { if (pin.pinned) cause.blockingKeys = [pin.chain.key]; throw cause; }
    changes.push(...result.changes); bends.push({ key: pin.chain.key, local: v3(result.bend).applyQuaternion(result.pose.rotations[0].clone().invert()).toArray() });
  }
  for (const head of headRotations) changes.push(setWorldRotation(copy, byId.get(head.id), head.rotation, sampled(copy, frame, sequence, globalTime), frame, sequence, globalTime));
  for (const pin of fixed) {
    const after = poseAt(copy, pin.chain);
    if (after.end.distanceTo(pin.position) > pin.pose.tolerance * 4 || 1 - Math.abs(after.rotations[2].dot(new Quaternion().fromArray(pin.orientation))) > 1e-7) throw Object.assign(new Error('This transform cannot retain the pins.'), { blockingKeys: [pin.chain.key] });
  }
  const targets = captured.filter(pin => !pin.pinned).map(pin => {
    const pose = poseAt(copy, pin.chain);
    return { key: pin.chain.key, frame, sequence, joints: poseChainIds(pin.chain),
      position: pin.position.toArray(), orientation: pin.orientation,
      points: [pose.root, pose.middle, pose.end].map(point => point.toArray()), rotations: pose.rotations.map(rotation => rotation.toArray()) };
  });
  const unique = [...new Map(changes.map(item => [`${item.id}:${item.property}`, item])).values()];
  for (const item of unique) {
    if (!driverTracks.has(`${item.id}:${item.property}`)) continue;
    const frames = brackets.flatMap(limb => limb.ancestors.has(item.id) ? limb.frames : []);
    if (frames.length) item.bracketFrames = [...new Set(frames)];
  }
  // Validate ownership against the original tracks, after all compensations.
  const prepared = prepareMovementPose(model, unique, frame, sequence, change.restrictions);
  return { changes: unique.filter(item => prepared.some(track => track.id === item.id && track.property === item.property)), bends, targets, limited: fraction < 1, fraction, blockingKeys };
}

const chainTrackScope = chain => [...poseChainIds(chain).map(id => ({ id, property: 'Rotation' })), ...(chain.grip ? [{ id: chain.end, property: 'Translation' }] : [])];

// Hands pull the nearest mapped torso; feet pull their connected pelvis/body.
// Only existing anatomical controls participate, with their native owner and pins.
function limbBodyTarget(model, config, chain, restrictions = {}) {
  if (config.restrict !== false) return null;
  if (!['arm', 'leg'].includes(chain.kind) || ['Wing', 'Tail', 'Chain'].includes(chain.label)) return null;
  const byId = new Map(allNodes(model).map(node => [node.ObjectId, node])), visited = new Set();
  let node = byId.get(byId.get(chain.root)?.Parent);
  while (node && !visited.has(node.ObjectId)) {
    visited.add(node.ObjectId);
    if (node.ObjectId === config.body || (config.nodes || []).includes(node.ObjectId) && ['Chest', 'Spine', 'Pelvis', 'Body'].includes(poseRole(model, config, node.ObjectId))) {
      const target = node.ObjectId === config.body ? { kind: 'body' } : { kind: 'node', id: node.ObjectId };
      const control = poseNodeControl(model, config, target, 'move');
      return movementRestricted(control.joints.length ? 'rotate' : 'move', restrictions) ? null : target;
    }
    node = byId.get(node.Parent);
  }
  return null;
}

export function poseTrackScope(config, target, mode, model, restrictions = {}) {
  if (!target) return [];
  if (target.kind === 'body' || target.kind === 'node') {
    const id = target.kind === 'body' ? config.body : target.id;
    const control = model ? poseNodeControl(model, config, target, mode) : { joints: [], heads: [] };
    const direct = control.joints.length ? control.joints.map(id => ({ id, property: 'Rotation' })) : [{ id: control.driver ?? id, property: movementProperties[mode] || 'Translation' },  ];
    direct.push(...(control.followers || []).flatMap(id => ['Translation','Rotation'].map(property => ({ id, property }))));
    const pins = model ? poseNodeConstraints(model, config, id, mode, target).map(item => item.chain) : config.chains.filter(chain => config.pins.includes(chain.key));
    return [...new Map([...direct, ...control.heads.map(id => ({ id, property: 'Rotation' })), ...pins.flatMap(chainTrackScope)].map(item => [`${item.id}:${item.property}`, item])).values()];
  }
  const chain = config.chains.find(item => item.key === target.key);
  if (chain && mode === 'scale') return [{ id: chain.end, property: 'Scaling' }];
  if (chain && model && mode === 'move' && target.kind === 'endpoint') {
    const body = limbBodyTarget(model, config, chain, restrictions);
    if (body) return [...new Map([...poseTrackScope(config, body, mode, model, restrictions), ...chainTrackScope(chain)].map(item => [`${item.id}:${item.property}`, item])).values()];
  }
  return chain ? mode === 'rotate' && target.kind !== 'bend' ? chainTrackScope(chain).filter(item => item.id === chain.end) : chainTrackScope(chain) : [];
}
