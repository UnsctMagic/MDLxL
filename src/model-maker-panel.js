import { BODY_PARAMS, BODY_PARTS } from './model-maker-params.js';

// How the right panel is sorted. Every part shows the same fixed order: Polygons, its type
// buttons, then Shape, Pose, one section per piece (in body order) and Texture. Each slider key is
// given its section and its short word here; the slider list itself (BODY_PARAMS) keeps its order,
// keys and ranges, so saved bodies load the same.

// Owner-pending choice (plan, "a limb's pose shows on every part of that limb"): Arm angle shows in
// the Pose of the upper arm, forearm and hand; Knee bend, Bow legs and Stance in the Pose of the
// thigh, shin and foot. The same numbers, reachable from every part of the limb. False shows each
// pose slider only on the part that owns it.
export const LIMB_POSE_EVERYWHERE = true;

// The heading's first line: the group a part belongs to and its parts, each one click away.
export const PART_GROUPS = [
  { id: 'head', name: 'Head', parts: ['head', 'face', 'neck'] },
  { id: 'torso', name: 'Torso', parts: ['chest', 'waist', 'hips'] },
  { id: 'arm', name: 'Arm', parts: ['upper-arm', 'forearm', 'hand'] },
  { id: 'leg', name: 'Leg', parts: ['thigh', 'shin', 'foot'] },
];
export const partName = id => BODY_PARTS.find(part => part.id === (id || 'body'))?.name;
export const partGroup = part => PART_GROUPS.find(group => group.parts.includes(part)) || null;
/** The parts the heading offers for a part: its group, without the face while the head has none. */
export function groupParts(part, features = {}) {
  const group = partGroup(part);
  return group ? group.parts.filter(id => id !== 'face' || features.face) : [];
}

const LIMB_POSE = { arm: ['armAngle'], leg: ['crouch', 'bow', 'stanceWidth'] };

// A piece: its heading, the flag that says the body has it (its first slider above zero, or its
// type picked) and the `needs` values of its own sliders. Pieces without a flag are always there.
const PIECES = {
  ears: { title: 'Ears', flag: 'ears' },
  horns: { title: 'Horns', flag: 'horns' },
  tusks: { title: 'Tusks', flag: 'tusks' },
  eyes: { title: 'Eyes and cheeks' },
  nose: { title: 'Nose' },
  mouth: { title: 'Mouth', needs: ['mouth'] },
  beard: { title: 'Beard', flag: 'beard' },
  moustache: { title: 'Moustache', flag: 'moustache' },
  mane: { title: 'Mane', flag: 'mane' },
  bust: { title: 'Bust', flag: 'bust' },
  spikes: { title: 'Back spikes', flag: 'spikes' },
  belly: { title: 'Belly' },
  tail: { title: 'Tail', flag: 'tail' },
  armFur: { title: 'Fur', flag: 'armFur', id: 'fur' },
  legFur: { title: 'Fur', flag: 'legFur', id: 'fur' },
  fingers: { title: 'Fingers', flag: 'fingers' },
  toes: { title: 'Toes', flag: 'toes', needs: ['toes', 'talon'] },
  claws: { title: 'Claws', flag: 'claws', needs: ['claws', 'fistClaws'] },
  toeClaws: { title: 'Claws', flag: 'toeClaws', id: 'claws', needs: ['toeClaws', 'blockClaws'] },
};
export const SECTION_TITLES = { shape: 'Shape', pose: 'Pose', texture: 'Texture', parts: 'Parts', pieces: 'Pieces' };

// Rows: [key, short word, 'place' for the placement rows that move every copy]. Inside a piece the
// heading names it, so the row uses the plain job word; the slider's own label (BODY_PARAMS) keeps
// the full name for the hotkey list and the screen reader. A key listed here that the slider list
// does not have yet is skipped, so sliders still being built slot in once they exist.
// Some short words read differently in other languages for this job: those carry a context.
const tip = 'maker\u0004Tip';
const PANEL = {
  body: { shape: [['height', 'Height'], ['bulk', 'Bulk'], ['frame', 'body\u0004Frame'], ['legs', 'Legs']] },
  head: {
    shape: [['headHeight', 'Height'], ['headWidth', 'Width'], ['headDepth', 'Depth'], ['snout', 'Snout'], ['brow', 'Brow'], ['jaw', 'Jaw'], ['chin', 'Chin']],
    pose: [['headTilt', 'Tilt']],
    ears: [['ears', 'Length'], ['earThickness', 'Thickness'], ['earWidth', 'maker\u0004Base'], ['earTip', 'maker\u0004Round'], ['earSweep', 'maker\u0004Sweep'], ['earDroop', 'Droop'],
      ['earHeight', 'Raise', 'place'], ['earApart', 'Apart', 'place'], ['earTurn', 'Turn', 'place'], ['earAngle', 'Upright', 'place'], ['earTilt', 'Tilt', 'place']],
    horns: [['horns', 'Length'], ['hornCount', 'Each side'], ['hornDetail', 'Detail'], ['hornThickness', 'Thickness'], ['hornTip', tip], ['hornCurl', 'Curl'], ['hornBend', 'Bend'], ['hornTwist', 'Twist'],
      ['hornPlace', 'Forward', 'place'], ['hornRaise', 'Raise', 'place'], ['hornApart', 'Apart', 'place'], ['hornTurn', 'Turn', 'place'], ['hornAngle', 'Upright', 'place'], ['hornTilt', 'Tilt', 'place']],
    tusks: [['tusks', 'Length'], ['tuskCount', 'Each side'], ['tuskDetail', 'Detail'], ['tuskThickness', 'Thickness'], ['tuskTip', tip], ['tuskCurl', 'Curl'],
      ['tuskRaise', 'Raise', 'place'], ['tuskApart', 'Apart', 'place'], ['tuskSpread', 'Lean out', 'place'], ['tuskTurn', 'Turn', 'place'], ['tuskTilt', 'Tilt', 'place']],
    beard: [['beard', 'Length'], ['beardWidth', 'Width']],
    moustache: [['moustache', 'Length'], ['moustacheDroop', 'Droop']],
  },
  face: {
    shape: [['faceWidth', 'Width'], ['faceLength', 'Length'], ['faceDepth', 'Depth'], ['forehead', 'Forehead'], ['jaw', 'Jaw'], ['chin', 'Chin']],
    eyes: [['eyeDepth', 'Eye sockets'], ['cheekbones', 'Cheekbones'], ['cheeks', 'Cheeks']],
    nose: [['noseLength', 'Length'], ['noseWidth', 'Width'], ['noseBridge', 'Bridge'], ['noseTip', 'Nose tip']],
    mouth: [['mouthWidth', 'Width'], ['lips', 'Lips'], ['mouthCorners', 'Corners'], ['mouthDepth', 'Inside']],
    beard: [['beard', 'Length'], ['beardWidth', 'Width']],
    moustache: [['moustache', 'Length'], ['moustacheDroop', 'Droop']],
  },
  neck: {
    shape: [['neckLength', 'Length'], ['neckWidth', 'Thickness'], ['neckDepth', 'Depth']],
    pose: [['headForward', 'Head forward']],
    mane: [['mane', 'Length']],
  },
  chest: {
    shape: [['torsoLength', 'Torso length'], ['chestWidth', 'Chest width'], ['chestDepth', 'Chest depth'], ['shoulderJointWidth', 'Shoulder width'], ['chestArmour', 'Armour']],
    pose: [['hunch', 'Hunch']],
    bust: [['bust', 'Size'], ['bustWidth', 'Width'], ['bustHeight', 'Height'], ['bustLift', 'maker\u0004Lift'], ['bustGap', 'Gap']],
    spikes: [['spikes', 'Length'], ['spikeWidth', 'Width']],
  },
  waist: {
    shape: [['waistLength', 'Length'], ['waistWidth', 'Width'], ['waistDepth', 'Depth'], ['waistArmour', 'Armour']],
    belly: [['belly', 'Size'], ['bellyHeight', 'Height'], ['bellyWidth', 'Width'], ['bellyDrop', 'Drop']],
  },
  hips: {
    shape: [['hipsLength', 'Length'], ['hipsWidth', 'Width'], ['hipsDepth', 'Depth'], ['hipsArmour', 'Armour']],
    pose: [['stanceWidth', 'Stance']],
    belly: [['belly', 'Size'], ['bellyHeight', 'Height'], ['bellyWidth', 'Width'], ['bellyDrop', 'Drop']],
    tail: [['tail', 'Length'], ['tailDetail', 'Detail'], ['tailThickness', 'Thickness'], ['tailTip', tip], ['tailCurl', 'Curl'], ['tailSway', 'Sway'], ['tailLift', 'maker\u0004Lift']],
  },
  'upper-arm': {
    shape: [['upperArmLength', 'Length'], ['upperArmThickness', 'Thickness'], ['upperArmDepth', 'Depth'], ['shoulderThickness', 'Shoulder'], ['shoulderJointWidth', 'Shoulder width']],
    pose: [['armAngle', 'Arm angle']],
  },
  forearm: {
    shape: [['forearmLength', 'Length'], ['forearmThickness', 'Thickness'], ['forearmDepth', 'Depth'], ['elbowThickness', 'Elbow'], ['wristThickness', 'Wrist'], ['forearmArmour', 'Armour']],
    armFur: [['armFur', 'Length']],
  },
  hand: {
    shape: [['handLength', 'Length'], ['handWidth', 'Width'], ['handThickness', 'Thickness'], ['handUnchunk', 'maker\u0004Blend']],
    pose: [['fingerCurl', 'Curl'], ['fingerSpread', 'Spread'], ['fingerKnuckle', 'Knuckle bend'], ['fingerMiddle', 'Middle bend'], ['fingerTip', 'Tip bend'],
      ['thumbBend', 'Thumb bend'], ['thumbAcross', 'Thumb across'], ['gripGap', 'Grip gap']],
    fingers: [['fingerCount', 'Count'], ['fingerLength', 'Length'], ['fingerThickness', 'Thickness']],
    claws: [['claws', 'Length'], ['clawCount', 'Count'], ['clawDetail', 'Detail'], ['clawTurn', 'Turn'], ['clawTilt', 'Tilt'], ['clawSpread', 'Spread']],
  },
  thigh: {
    shape: [['thighLength', 'Length'], ['thighThickness', 'Thickness'], ['thighDepth', 'Depth']],
    pose: [['crouch', 'Knee bend'], ['bow', 'Bow legs']],
  },
  shin: {
    shape: [['shinLength', 'Length'], ['shinDepth', 'Depth'], ['kneeThickness', 'Knee'], ['calfThickness', 'Calf'], ['ankleThickness', 'Ankle'], ['shinArmour', 'Armour']],
    legFur: [['legFur', 'Length']],
  },
  foot: {
    shape: [['footLength', 'Length'], ['footWidth', 'Width'], ['ankleHeight', 'Ankle height'], ['footTaper', 'Front taper'], ['footSlope', 'Hoof slope'], ['footLift', 'Heel lift'], ['footSplit', 'Split'], ['footArmour', 'Armour']],
    pose: [['toeCurl', 'Curl'], ['toeSpread', 'Spread'], ['toeKnuckle', 'Knuckle bend'], ['toeTip', 'Tip bend']],
    toes: [['toeCount', 'Count'], ['backToe', 'Back toe'], ['toeLength', 'Length'], ['toeThickness', 'Thickness']],
    toeClaws: [['toeClaws', 'Length'], ['toeClawCount', 'Count'], ['toeClawDetail', 'Detail'], ['toeClawTurn', 'Turn'], ['toeClawTilt', 'Tilt'], ['toeClawSpread', 'Spread']],
  },
};

/** Section ids of a part in their fixed order (Texture, and the body's map, are the window's own). */
export function sectionOrder(part) {
  return ['shape', 'pose', ...Object.keys(PANEL[part] || {}).filter(id => id !== 'shape' && id !== 'pose').map(id => PIECES[id]?.id || id)];
}

// Where a slider no table row names goes: a bend or an angle to Pose, a piece's own slider to that
// piece, anything else to Shape.
const POSE_WORDS = new Set(['bend', 'curl', 'splay', 'spread', 'across', 'gap', 'angle', 'tilt', 'turn', 'twist', 'hunch', 'forward', 'stance', 'crouch', 'bow', 'pose', 'grip']);
// A finger's or toe's own Spread, Curl, Turn and joint bends (Knuckle, Middle, Tip) pose it.
const DIGIT_POSE = /^(?:finger|toe)\d+(?:Spread|Curl|Turn|Knuckle|Middle|Tip)$/;
const poseKey = key => DIGIT_POSE.test(key) || key.replace(/([A-Z]|\d+)/g, ' $1').toLowerCase().split(/[\s\d]+/).some(word => POSE_WORDS.has(word));
const DIGIT_NEEDS = new Set(['fingers', 'toes', 'talon']);
const DIGIT_WORDS = { Length: 'Length', Thickness: 'Thickness' };

function shortWord(field) {
  const digit = /^(?:finger|toe)\d+([A-Z]\w*)$/.exec(field.key);
  return digit && DIGIT_WORDS[digit[1]] || field.label;
}

/**
 * The sections of one part's panel, in order, with the sliders that show now.
 * part: a part id, 'body', or a digit kind ('finger' / 'toe') with options.fields.
 * features: bodyFeatures of the shown side. Returns
 * [{ id, title, kind: 'shape' | 'pose' | 'piece', piece, present, defaultOpen, rows: [{ field, label, place, shared }] }].
 */
export function panelSections(part, features = {}, { fields, limbPose = LIMB_POSE_EVERYWHERE } = {}) {
  const id = part || 'body', own = fields || BODY_PARAMS.filter(field => field.part === id);
  const table = PANEL[id] || {};
  const sections = new Map();
  const add = (key, kind, piece) => {
    const info = PIECES[piece] || {};
    sections.set(key, { id: info.id || key, title: info.title || SECTION_TITLES[key], kind, piece, flag: info.flag,
      needs: info.needs || (info.flag ? [info.flag] : []), rows: [] });
  };
  add('shape', 'shape'); add('pose', 'pose');
  for (const key of Object.keys(table)) if (key !== 'shape' && key !== 'pose') add(key, 'piece', key);
  const placed = new Set();
  for (const [key, rows] of Object.entries(table)) for (const [slider, label, place] of rows) {
    const field = own.find(item => item.key === slider);
    if (!field) continue;
    sections.get(key).rows.push({ field, label, place: !!place });
    placed.add(slider);
  }
  for (const field of own) {
    if (placed.has(field.key)) continue;
    const pose = poseKey(field.key);
    const piece = field.needs && [...sections.values()].find(section => section.kind === 'piece' && section.needs.includes(field.needs));
    const section = piece && !(pose && DIGIT_NEEDS.has(field.needs)) ? piece : sections.get(pose ? 'pose' : 'shape');
    const row = { field, label: shortWord(field), place: false };
    // A piece's new slider goes with its look, above the rows that place it.
    const at = section.rows.findIndex(item => item.place);
    section.rows.splice(at < 0 ? section.rows.length : at, 0, row);
  }
  const group = Object.entries(LIMB_POSE).find(([limb]) => partGroup(id)?.id === limb);
  if (limbPose && group) for (const key of group[1]) {
    if (own.some(field => field.key === key)) continue;
    const field = BODY_PARAMS.find(item => item.key === key);
    const label = Object.values(PANEL).flatMap(item => item.pose || []).find(([slider]) => slider === key)?.[1] || field.label;
    sections.get('pose').rows.push({ field, label, place: false, shared: true });
  }
  return [...sections.values()].map(section => {
    const rows = section.rows.filter(row => !row.field.needs || features[row.field.needs]).map(row =>
      // A talon foot has toes in front and one at the back: its count says so.
      row.field.key === 'toeCount' && features.talon ? { ...row, field: { ...row.field, min: 2, max: 4, label: 'Toes in front' }, label: 'Toes in front' } : row);
    const present = section.kind !== 'piece' || !section.flag || !!features[section.flag];
    const defaultOpen = section.kind === 'shape' || (section.kind === 'pose' ? rows.some(row => !row.shared) : present);
    const { needs, flag, ...shown } = section;
    void needs; void flag;
    return { ...shown, rows, present, defaultOpen };
  }).filter(section => section.rows.length);
}

/** The short note beside a section's heading, shown while it is folded too. */
export function sectionNote(section, params = {}) {
  if (section.kind !== 'piece') return null;
  if (!section.present) return 'none';
  const count = key => String(Math.round(params[key]));
  const shown = key => section.rows.some(row => row.field.key === key);
  switch (section.piece) {
    case 'horns': return count('hornCount') + ' each side';
    case 'tusks': return count('tuskCount') + ' each side';
    case 'fingers': return count('fingerCount');
    case 'toes': return count('toeCount');
    case 'tail': return params.tailEnd || null;
    case 'beard': return params.beardStyle || null;
    case 'claws': return shown('clawCount') ? count('clawCount') : null;
    case 'toeClaws': return shown('toeClawCount') ? count('toeClawCount') : null;
    default: return null;
  }
}

// The whole body's map: where every piece lives. A click picks that part and opens the piece.
export const PIECE_MAP = [
  ['ears', 'Ears', ['head']], ['horns', 'Horns', ['head']], ['tusks', 'Tusks', ['head']],
  ['beard', 'Beard', ['head', 'face']], ['moustache', 'Moustache', ['head', 'face']], ['mane', 'Mane', ['neck']],
  ['bust', 'Bust', ['chest']], ['spikes', 'Back spikes', ['chest']], ['belly', 'Belly', ['waist', 'hips']],
  ['tail', 'Tail', ['hips']], ['fur', 'Fur', ['forearm', 'shin']], ['fingers', 'Fingers', ['hand']],
  ['claws', 'Claws', ['hand', 'foot']], ['toes', 'Toes', ['foot']],
].map(([id, title, parts]) => ({ id, title, parts }));

// The piece section a picked piece belongs to. A finger or toe opens its own panel instead.
const COPY_SECTIONS = [[/^(ear|horn|tusk)/, piece => piece[1] + 's'], [/^(claw|toeClaw)\d/, () => 'claws'], [/^tail/, () => 'tail'],
  [/^spike\d/, () => 'spikes'], [/^mane\d/, () => 'mane'], [/^(armFur|legFur)\d/, () => 'fur'], [/^(beard|moustache)$/, piece => piece[1]],
  [/^belly$/, () => 'belly']];

/** The piece section a picked piece belongs to, or null. */
export function copySection(copy) {
  for (const [pattern, section] of COPY_SECTIONS) {
    const piece = pattern.exec(copy || '');
    if (piece) return section(piece);
  }
  return null;
}

/** The part whose panel holds a picked piece's section: the clicked part when it has it. */
export function copyPart(copy, part) {
  const section = copySection(copy), entry = PIECE_MAP.find(item => item.id === section);
  return entry && !entry.parts.includes(part) ? entry.parts[0] : part;
}

/**
 * Whether Test mouth shows on the stage beside the mouth: whenever the body has a mouth and the head
 * or the face is picked, so it is at hand while the mouth is sized and shaped. The face's Mouth
 * section keeps its own Open and Test mouth; both buttons switch the same test.
 */
export const showsMouthTest = (part, features = {}) => !!features.mouth && (part === 'head' || part === 'face');

/** Whether a section is open: what the user last chose for it, or how it starts. */
export const sectionOpen = (folds, key, defaultOpen) => folds?.[key] ?? defaultOpen;
