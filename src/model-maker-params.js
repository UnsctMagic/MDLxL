import { digitDefaults, digitFields } from './model-maker-digits.js';

// Ranges and steps are the values displayed by the sliders before uniform scaling.
export const BODY_PARTS = [
  { id: 'body', name: 'Body' },
  { id: 'head', name: 'Head' },
  { id: 'face', name: 'Face' },
  { id: 'neck', name: 'Neck' },
  { id: 'chest', name: 'Chest' },
  { id: 'waist', name: 'Waist' },
  { id: 'hips', name: 'Hips' },
  { id: 'upper-arm', name: 'Upper arm' },
  { id: 'forearm', name: 'Forearm' },
  { id: 'hand', name: 'Hand' },
  { id: 'thigh', name: 'Thigh' },
  { id: 'shin', name: 'Shin' },
  { id: 'foot', name: 'Foot' },
];

export const SEAMS = ['head|face', 'head|neck', 'face|neck', 'neck|chest', 'chest|waist', 'waist|hips', 'chest|upper-arm',
  'upper-arm|forearm', 'forearm|hand', 'hips|thigh', 'thigh|shin', 'shin|foot'];

export const BODY_PARAMS = [
  ['body', 'height', 'Height', 40, 460, 1, "Makes the whole body bigger or smaller."],
  ['body', 'bulk', 'Bulk', 60, 160, 2, "Makes arms, legs, chest and neck thicker or thinner together."],
  ['body', 'frame', 'Frame', 60, 140, 2, "Makes shoulders, chest, waist, hips and stance narrower or wider together."],
  ['body', 'legs', 'Legs', 70, 130, 2, "Longer legs with a shorter upper body, or the other way round. The height stays."],
  ['head', 'headHeight', 'Height', 0.5, 96.5, 0.5],
  ['head', 'headWidth', 'Width', 8, 90, 0.5],
  ['head', 'headDepth', 'Depth', 8, 90, 0.5],
  ['head', 'jaw', 'Jaw', 30, 140, 2, "Width of the lower face compared with the head."],
  ['head', 'chin', 'Chin', -10, 12, 0.25, "Drops the chin, or raises it below zero."],
  ['head', 'snout', 'Snout', 0, 50, 0.5, "Pushes the mouth and nose forward, for muzzles."],
  ['head', 'brow', 'Brow', 0, 12, 0.25],
  ['head', 'headTilt', 'Tilt', -10, 45, 1, "Tips the head forward."],
  ['head', 'ears', 'Ear length', 0, 50, 0.5, "Length of the ears. At zero the body has none."],
  ['head', 'earAngle', 'Ear upright', 0, 90, 2, "Turns the ears from sideways to upright.", 'ears'],
  ['head', 'earWidth', 'Ear base', 1, 28, 0.2, "How tall the ear is where it meets the head.", 'ears'],
  ['head', 'earSweep', 'Ear sweep', 0, 80, 1, "Sweeps the tips of the ears back.", 'ears'],
  ['head', 'earHeight', 'Ear raise', -100, 100, 5, "Moves the ears up or down on the head.", 'ears'],
  ['head', 'earTip', 'Ear round', 0, 100, 5, "From a pointed ear to a round one.", 'ears'],
  ['head', 'earDroop', 'Ear droop', 0, 90, 2, "Bends the outer half of the ears down.", 'ears'],
  ['head', 'earThickness', 'Ear thickness', 20, 400, 5, "How thick the ears are from front to back.", 'ears'],
  ['head', 'tusks', 'Tusk length', 0, 30, 0.5, "Length of the tusks. At zero the body has none."],
  ['head', 'tuskThickness', 'Tusk thickness', 0.4, 10, 0.1, undefined, 'tusks'],
  ['head', 'tuskSpread', 'Tusk lean out', 0, 60, 1, "Leans the tusks outward.", 'tusks'],
  ['head', 'tuskCurl', 'Tusk curl', -100, 200, 5, "Curls the tusks back toward the face, or forward below zero.", 'tusks'],
  ['head', 'tuskTip', 'Tusk tip', 20, 200, 5, "How thick the tusks stay toward the tip.", 'tusks'],
  ['head', 'horns', 'Horn length', 0, 80, 0.5, "Length of the horns. At zero the body has none."],
  ['head', 'hornAngle', 'Horn upright', 0, 90, 2, "Turns the horns from sideways to upright.", 'horns'],
  ['head', 'hornThickness', 'Horn thickness', 0.5, 16, 0.1, undefined, 'horns'],
  ['head', 'hornCurl', 'Horn curl', -100, 200, 5, "Curls the horns forward, or back below zero.", 'horns'],
  ['head', 'hornBend', 'Horn bend', -100, 100, 5, "Bends the horns outward, or inward below zero.", 'horns'],
  ['head', 'hornTwist', 'Horn twist', -100, 100, 5, "Winds the curl and the bend around the horn.", 'horns'],
  ['head', 'hornTip', 'Horn tip', 20, 200, 5, "How thick the horns are toward the tip.", 'horns'],
  ['head', 'hornPlace', 'Horn forward', -100, 100, 5, "Moves the horns forward or back on the head.", 'horns'],
  ['head','hornDetail','Horn detail',1,4,1,"More segments along it, so its curl and bend run smoothly.",'horns'],
  ['head','tuskDetail','Tusk detail',1,4,1,"More segments along it, so its curl and bend run smoothly.",'tusks'],
  ['hand','clawDetail','Claw detail',1,4,1,"More segments along it, so its curl and bend run smoothly.",'claws'],
  ['foot','toeClawDetail','Claw detail',1,4,1,"More segments along it, so its curl and bend run smoothly.",'toeClaws'],
  ['head','hornCount','Horns each side',1,3,1,undefined,'horns'],
  ['head','tuskCount','Tusks each side',1,3,1,undefined,'tusks'],
  ...['horn','tusk','ear'].flatMap(piece => [
    ...(piece === 'ear' ? [] : [['Raise','raise',-100,100,5,'Moves them up or down.']]),
    ['Apart','apart',-100,100,5,'Moves them apart, or closer together below zero.'],
    ['Turn','turn',-90,90,2,'Turns them to point more forward or more back.'],
    ['Tilt','tilt',-90,90,2,'Tips them up or down.'],
    // The full name ("Horn raise") is the hotkey list's; the panel shows the plain word under the piece.
  ].map(([suffix,label,min,max,step,tip]) => ['head',piece+suffix,piece[0].toUpperCase()+piece.slice(1)+' '+label,min,max,step,tip,piece+'s'])),
  ['face', 'faceWidth', 'Width', 40, 160, 1, "Narrows or widens the face below the brow. The back of the skull stays."],
  ['face', 'faceLength', 'Length', 40, 160, 1, "Makes the face below the eyes shorter or longer."],
  ['face', 'faceDepth', 'Depth', 40, 160, 1, "How far the face stands out in front of the skull."],
  ['face', 'jaw', 'Jaw', 30, 140, 2, "Width of the lower face compared with the head."],
  ['face', 'chin', 'Chin', -10, 12, 0.25, "Drops the chin, or raises it below zero."],
  ['face', 'noseLength', 'Nose length', -8, 12, 0.1, "How far the nose stands out, or sinks in below zero."],
  ['face', 'noseWidth', 'Nose width', 0.5, 12, 0.1],
  ['face', 'noseBridge', 'Nose bridge', -6, 8, 0.1, "Brings the top of the nose forward between the eyes, or back below zero."],
  ['face', 'noseTip', 'Nose tip', -8, 8, 0.1, "Moves the tip of the nose up or down."],
  ['face', 'eyeDepth', 'Eye sockets', -6, 8, 0.1, "How deep the eyes sit under the brow; below zero they stand out."],
  ['face', 'cheekbones', 'Cheekbones', -8, 10, 0.1, "Raises the cheekbones, or sinks them below zero, as on a skull."],
  ['face', 'cheeks', 'Cheeks', -8, 8, 0.1, "Hollow or full cheeks."],
  ['face', 'mouthWidth', 'Mouth width', 1, 13, 0.1],
  ['face', 'lips', 'Lips', -6, 8, 0.1, "How far the lower lip stands out, or sits back below zero."],
  ['face', 'mouthCorners', 'Mouth corners', -100, 100, 5, "Raises the corners of the mouth, or lowers them below zero.", 'mouth'],
  ['face', 'mouthDepth', 'Mouth inside', 30, 200, 5, "How deep the inside of the mouth goes. It shows while the mouth is open.", 'mouth'],
  ['face', 'forehead', 'Forehead', -8, 8, 0.1, "Slopes the forehead back or pushes it forward."],
  ['neck', 'neckLength', 'Length', 0, 40, 0.5],
  ['neck', 'neckWidth', 'Thickness', 3, 60, 0.5],
  ['neck', 'neckDepth', 'Depth', 3, 60, 0.5, "Thickness of the neck from front to back. Thickness changes both."],
  ['neck', 'headForward', 'Head forward', -10, 60, 0.5, "How far the head sits in front of the shoulders."],
  ['neck', 'mane', 'Mane length', 0, 40, 0.5, "Tufts down the back of the head and neck. At zero the body has none."],
  ['chest', 'shoulderJointWidth', 'Shoulder width', 12, 200, 0.5],
  ...['chest','waist','hips','forearm','shin','foot'].map(part=>[part,part+'Armour','Armour',0,100,5,'Makes this part flatter and harder, like a plate of armour. Its shape and polygons stay.']),
  ['chest', 'chestWidth', 'Chest width', 8, 150, 0.5],
  ['chest', 'chestDepth', 'Chest depth', 6, 120, 0.5],
  ['chest', 'torsoLength', 'Torso length', 6.5, 140, 0.5],
  ['chest', 'hunch', 'Hunch', -10, 40, 1, "Leans the upper body forward."],
  ['chest', 'bust', 'Bust', 0, 40, 0.25, "Shapes a bust on the chest: how far it stands out."],
  ['chest', 'bustWidth', 'Bust width', 1, 80, 0.5, "Width of each side of the bust. It follows the chest until you move it.", 'bust'],
  ['chest', 'bustHeight', 'Bust height', 1, 80, 0.5, "Height of each side of the bust. It follows the chest until you move it.", 'bust'],
  ['chest', 'bustLift', 'Bust lift', -30, 30, 0.25, "Moves the bust up, or down below zero.", 'bust'],
  ['chest', 'bustGap', 'Bust gap', -20, 40, 0.25, "Moves the two sides of the bust apart, or together below zero.", 'bust'],
  ['chest', 'spikes', 'Spike length', 0, 40, 0.5, "Spikes down the back. At zero the body has none."],
  ['chest', 'spikeWidth', 'Spike width', 1, 24, 0.2, "From a thin spike to a wide plate.", 'spikes'],
  ...['head','face'].flatMap(part=>[
    [part,'beard','Beard length',0,47.696,.25,'At zero the body has none.'],
    [part,'beardWidth','Beard width',20,200,5,undefined,'beard'],
    [part,'moustache','Moustache length',0,17.466,.25],
    [part,'moustacheDroop','Moustache droop',0,100,5,undefined,'moustache'],
  ]),
  ['waist', 'waistWidth', 'Width', 5.5, 140, 0.5],
  ['waist', 'waistDepth', 'Depth', 5, 120, 0.5],
  ['waist', 'waistLength', 'Length', 30, 300, 5, "Length of the waist. The torso grows or shrinks with it."],
  ...['waist','hips'].flatMap(part=>[
    [part,'belly','Belly',-11.5,47.5,.5],
    [part,'bellyHeight','Belly height',1,140,.5],
    [part,'bellyWidth','Belly width',1,160,.5],
    [part,'bellyDrop','Belly drop',0,100,5],
  ]),
  ['hips', 'hipsWidth', 'Width', 0.5, 150, 0.5],
  ['hips', 'hipsDepth', 'Depth', 6, 120, 0.5],
  ['hips', 'hipsLength', 'Length', 30, 300, 5, "Length of the hips. The torso grows or shrinks with it."],
  ['hips', 'stanceWidth', 'Stance', 4, 120, 0.5, "Distance between the feet."],
  ['hips', 'tail', 'Tail length', 0, 140, 1, "Length of the tail. At zero the body has none."],
  ['hips', 'tailThickness', 'Tail thickness', 0.5, 16, 0.1, undefined, 'tail'],
  ['hips', 'tailLift', 'Tail lift', -40, 90, 1, "Raises the tail, or lets it hang below zero.", 'tail'],
  ['hips','tailCurl','Tail curl',-100,200,5,undefined,'tail'],
  ['hips','tailSway','Tail sway',-100,100,5,undefined,'tail'],
  ['hips','tailTip','Tail tip',20,200,5,'How thick the tail stays toward the tip.','tail'],
  ['hips','tailDetail','Tail detail',1,4,1,"More segments along it, so its curl and bend run smoothly.",'tail'],
  ['upper-arm', 'shoulderJointWidth', 'Shoulder width', 12, 200, 0.5],
  ['upper-arm', 'upperArmLength', 'Length', 5, 90, 0.5],
  ['upper-arm', 'shoulderThickness', 'Shoulder', 4, 80, 0.5],
  ['upper-arm', 'upperArmThickness', 'Thickness', 3, 70, 0.5],
  ['upper-arm', 'upperArmDepth', 'Depth', 30, 300, 5, "Thickness of the upper arm from front to back. Thickness changes both."],
  ['upper-arm', 'armAngle', 'Arm angle', 0, 60, 1, "How far the arms hang away from the body."],
  ['forearm', 'forearmLength', 'Length', 6, 90, 0.5],
  ['forearm', 'elbowThickness', 'Elbow', 3, 60, 0.5],
  ['forearm', 'forearmThickness', 'Thickness', 3, 70, 0.5],
  ['forearm', 'wristThickness', 'Wrist', 2, 60, 0.5],
  ['forearm', 'forearmDepth', 'Depth', 30, 300, 5, "Thickness of the forearm from front to back. Thickness changes both."],
  ['forearm', 'armFur', 'Fur length', 0, 30, 0.5, "Tufts on the back of the forearm. At zero the body has none."],
  ...digitFields,
  ['hand', 'handLength', 'Length', 3.5, 60, 0.5],
  ['hand', 'handWidth', 'Width', 3, 66.5, 0.25],
  ['hand', 'handThickness', 'Thickness', 2, 50, 0.25],
  ['hand', 'claws', 'Claw length', 0, 24, 0.5, "Length of the claws. At zero the body has none."],
  ['hand', 'clawCount', 'Claw count', 1, 5, 1, "How many claws grow out of the front, spread evenly.", 'fistClaws'],
  ['thigh', 'thighLength', 'Length', 7.5, 100, 0.5],
  ['thigh', 'thighThickness', 'Thickness', 5, 90, 0.5],
  ['thigh', 'thighDepth', 'Depth', 30, 300, 5, "Thickness of the thigh from front to back. Thickness changes both."],
  ['thigh', 'crouch', 'Knee bend', 0, 70, 2, "Bends the knees and sets the feet back, as hoofed legs stand."],
  ['thigh', 'bow', 'Bow legs', 0, 35, 1, "Turns the knees outward."],
  ['shin', 'shinLength', 'Length', 8, 175, 0.5],
  ['shin', 'kneeThickness', 'Knee', 4, 80, 0.5],
  ['shin', 'calfThickness', 'Calf', 4, 80, 0.5],
  ['shin', 'ankleThickness', 'Ankle', 3, 60, 0.5],
  ['shin', 'shinDepth', 'Depth', 30, 300, 5, "Thickness of the shin from front to back. Thickness changes both."],
  ['shin', 'legFur', 'Fur length', 0, 30, 0.5, "Tufts on the back of the shin. At zero the body has none."],
  ['foot', 'footLength', 'Length', 5.5, 110, 0.5],
  ['foot', 'footWidth', 'Width', 4, 85.5, 0.5],
  ['foot', 'ankleHeight', 'Ankle height', 1, 40, 0.25, "Height of the ankle above the ground."],
  ['foot', 'toeClaws', 'Claw length', 0, 24, 0.5, "Length of the claws. At zero the body has none."],
  ['foot', 'toeClawCount', 'Claw count', 1, 5, 1, "How many claws grow out of the front, spread evenly.", 'blockClaws'],
// The last column names the piece a slider belongs to: it shows only while the body has that piece.
].map(([part, key, label, min, max, step, tooltip, needs]) => ({ part, key, label, min, max, step, tooltip, needs }));

// A shared slider has one key binding even when two parts display it.
export function bodySliderHotkeyLabel(field) {
  const digit = /^(finger|toe)(\d+)([A-Z].*)$/.exec(field.key);
  if (digit) return (digit[1] === 'finger' ? 'Finger ' : 'Toe ') + digit[2] + ' ' + digit[3].toLowerCase();
  const canonical = BODY_PARAMS.find(item => item.key === field.key) || field;
  const part = BODY_PARTS.find(item => item.id === canonical.part);
  return part && field.key !== 'polygons' ? part.name + ' ' + canonical.label : canonical.label;
}

// Sliders added after bodies were saved without them. Their value here is how every earlier body
// was made, so it is not written into a recipe: earlier bodies and their files stay the same.
export const UNSAVED_DEFAULTS = { clawCount: 3, toeClawCount: 3 };

// Vertices and triangles of the bare body; ears, tusks, horns, a tail and the small pieces add their own.
export const PIECE_DEFAULTS = {...digitDefaults,faceWidth:1,faceLength:1,faceDepth:1,mouthCorners:0,mouthDepth:1,tuskCurl:0,tuskTip:1,beard:0,beardWidth:1,moustache:0,moustacheDroop:0,beardStyle:'Full',tailCurl:0,tailSway:0,tailTip:1,tailDetail:1,tailEnd:'Point',bellyHeight:0,bellyWidth:0,bellyDrop:0,...Object.fromEntries(['chest','waist','hips','forearm','shin','foot'].map(part=>[part+'Armour',0])),hornCount:1,tuskCount:1,hornDetail:1,tuskDetail:1,clawDetail:1,toeClawDetail:1,...Object.fromEntries(BODY_PARAMS
  .filter(field => /^(ear|tusk|horn)(Raise|Apart|Turn|Tilt)$/.test(field.key))
  .map(({key}) => [key,0]))};

export const BODY_DETAILS = {
  low: { name: 'Low', columns: 2, vertices: 194, triangles: 384 },
  medium: { name: 'Medium', columns: 3, vertices: 258, triangles: 512 },
  high: { name: 'High', columns: 4, vertices: 322, triangles: 640 },
};

// A part's sliders can differ on the right side (its Mirror off). These are read by the pieces that
// are built a side at a time: the ears, horns and tusks, the hands and feet, and the belly. Any other
// slider of a part shapes each half of the body from its own side.
export const builtBySide = key => /^(ear|horn|tusk|claw|finger|thumb|grip|handType|handUnchunk|toe|backToe|footType|footTaper|footLift|footSplit|belly)/.test(key);
// Pieces on the middle of the body (the tail, spikes, mane, beard, moustache) are one piece: their
// sliders are the same on both sides.
export const middlePieceKey = key => /^(tail|spike|mane|beard|moustache)/.test(key);
