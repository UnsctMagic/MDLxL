// Columns follow the mold list. All dimensions are game units at scale 1.
// Human follows Blizzard's Villager and Orc its Peon, measured part by part; the other molds are
// set by eye against Blizzard's units of that race.
// The lean molds are slender builds: trunk, limb lengths and thicknesses of the human and the
// elves are measured on hand-made bodies of that build, the rest is set by eye. The Lean demon
// is the Demon with the Lean human's build.
const names = ['Human', 'Human woman', 'Orc', 'Troll', 'Tauren', 'Ogre', 'Dwarf', 'Night elf', 'Night elf woman', 'Demon', 'Lean human', 'Lean elf', 'Lean elf woman', 'Lean demon'];
const dimensions = {
  ankleHeight: [8.8, 7.5, 9.5, 9, 13, 11, 6.5, 9.5, 8.5, 14, 6, 10.5, 8.5, 11],
  shinLength: [19.5, 19.5, 20, 28, 25, 22, 11.5, 25, 24.5, 27, 25, 28, 27.5, 31],
  thighLength: [18.5, 19, 19.5, 28, 26, 23, 11, 24, 23.5, 27, 22.5, 25.5, 23.5, 30],
  hipJointWidth: [12, 11, 15, 13, 20, 26, 14, 12.5, 11.5, 18, 10, 9, 9.5, 15],
  stanceWidth: [20, 15, 30, 24, 38, 46, 26, 21, 16, 34, 19, 21.5, 19.5, 28],
  torsoLength: [27, 24, 33, 32, 44, 48, 24, 31, 26, 42, 20.5, 22.5, 21, 32],
  hunch: [0, 0, 10, 14, 20, 2, 0, 0, 0, 6, 0, 0, 0, 6],
  shoulderJointWidth: [40, 28, 52, 42, 66, 70, 42, 42, 29, 64, 22.5, 22, 20.5, 36],
  neckLength: [1.5, 3, 1, 3, 0, 1, 0.5, 3, 3.5, 2, 5, 5, 4.9, 4.5],
  headForward: [1, 0.5, 6, 7, 16, 6, 3, 1, 0.5, 6, 1, 0.9, 0.4, 6],
  headHeight: [17, 16, 18, 19, 24, 20, 20, 18, 17, 21, 17, 18, 17, 21],
  headWidth: [14, 13, 17, 13.5, 20, 18, 18, 14, 13, 16, 14, 14, 13, 16],
  headDepth: [19, 17.5, 21, 23, 26, 21, 21, 19.5, 18, 21, 19, 19.5, 18, 21],
  jaw: [0.85, 0.78, 1.1, 0.8, 0.85, 1.1, 1.05, 0.8, 0.74, 0.95, 0.85, 0.8, 0.74, 0.95],
  chin: [0, 0, 2, 3.5, 1, 1, 0, 0.5, 0, 2, 0, 0.5, 0, 2],
  snout: [0, 0, 2.5, 4.5, 13, 1, 0, 0, 0, 1.5, 0, 0, 0, 1.5],
  brow: [0.5, 0.2, 1.8, 1, 2, 1.5, 1, 0.5, 0.2, 2, 0.5, 0.5, 0.2, 2],
  headTilt: [0, 0, 10, 10, 30, 4, 0, 0, 0, 8, 0, 0, 0, 8],
  ears: [0, 0, 4, 11, 7, 0, 0, 13, 12, 6, 0, 13, 12, 6],
  earAngle: [20, 20, 8, 10, 0, 20, 20, 50, 50, 30, 20, 50, 50, 30],
  tusks: [0, 0, 4, 8, 0, 2.5, 0, 0, 0, 0, 0, 0, 0, 0],
  horns: [0, 0, 0, 0, 26, 0, 0, 0, 0, 20, 0, 0, 0, 20],
  hornAngle: [40, 40, 40, 40, 10, 40, 40, 40, 40, 60, 40, 40, 40, 60],
  upperArmLength: [14, 13, 16, 23, 25, 23, 11.5, 17.5, 15.5, 26, 16.5, 17, 16, 27],
  forearmLength: [15, 12.5, 17, 23, 25, 21, 11.5, 18, 15, 24, 13.5, 17.5, 16.5, 23],
  armAngle: [6, 8, 12, 8, 14, 16, 12, 6, 8, 12, 14, 14, 14, 14],
  handLength: [9, 7.5, 11, 13, 13, 13, 8, 9.5, 8, 13, 8, 8.5, 8, 11.5],
  handWidth: [11.5, 8.5, 15, 13.5, 18, 19, 12, 11, 8.5, 17, 9.5, 9, 8.5, 14],
  handThickness: [9, 6.5, 12, 10, 15, 16, 9.5, 8.5, 6.5, 14, 7.5, 7, 6.5, 11.5],
  hipsWidth: [29, 25, 33, 25, 40, 62, 33, 28, 25, 38, 23.5, 20, 20.5, 31],
  hipsDepth: [21, 17, 24, 19, 30, 48, 24, 20, 17, 26, 18.5, 15.5, 16.5, 23],
  tail: [0, 0, 0, 0, 28, 0, 0, 0, 0, 34, 0, 0, 0, 34],
  waistWidth: [24, 16, 30, 20, 36, 60, 30, 22, 15.5, 28, 19.5, 16, 14.5, 23],
  waistDepth: [19, 12.5, 23, 15.5, 30, 52, 23, 17, 12, 21, 16.5, 13, 12.5, 18],
  belly: [0, 0, 1.5, 0, 2, 9, 3, 0, 0, 0, 0, 0, 0, 0],
  chestWidth: [28, 20, 38, 28, 50, 56, 31, 29, 20.5, 48, 21, 20.5, 18.5, 33],
  chestDepth: [24.5, 17, 30, 21.5, 42, 50, 26, 23.5, 17, 36, 17.5, 18.5, 17.5, 25.5],
  neckWidth: [9, 6.5, 13, 9, 19, 17, 12, 9, 6.5, 15, 8, 7.5, 6.5, 13.5],
  neckDepth: [9, 6.5, 12, 9, 18, 16, 11, 9, 6.5, 14, 8, 7.5, 6.5, 12.5],
  shoulderThickness: [16, 10, 22, 16, 30, 30, 18, 16, 10.5, 30, 13, 11.5, 9.5, 20],
  upperArmThickness: [12, 7, 16, 11, 22, 24, 14, 11.5, 7.5, 22, 12, 11, 9, 17],
  elbowThickness: [10.5, 6, 13.5, 10, 19, 19, 12.5, 10, 6.5, 18, 10, 9.5, 8, 14],
  forearmThickness: [14.5, 8, 20, 15, 27, 27, 17, 14, 8.5, 26, 10.5, 10, 9, 16],
  wristThickness: [10, 6, 14, 10.5, 18, 19, 12, 9.5, 6, 17, 7.5, 6.5, 6, 13],
  thighThickness: [16.5, 13, 19, 14, 24, 32, 18, 15.5, 13.5, 22, 17.5, 14.5, 13.5, 20],
  crouch: [0, 0, 0.12, 0.1, 0.5, 0.06, 0, 0, 0, 0.5, 0, 0, 0, 0.5],
  bow: [4, 0, 14, 8, 12, 12, 10, 3, 0, 10, 4, 3, 0, 10],
  kneeThickness: [13.5, 9.5, 15, 12, 18, 26, 14.5, 12.5, 10, 17, 11.5, 11.5, 10.5, 14.5],
  calfThickness: [15.5, 10.5, 17, 13.5, 19, 28, 16, 14, 11, 18, 14, 13, 12, 16.5],
  ankleThickness: [15, 9.5, 16, 12, 15, 26, 16, 13.5, 9.5, 14, 9, 8.5, 8, 10.5],
  footLength: [25.5, 18, 27, 30, 24, 36, 22, 25, 19, 28, 29, 30, 26, 30],
  footWidth: [15.5, 10, 20, 18, 22, 30, 16, 14.5, 10.5, 22, 14, 14, 12, 18],
  bulk: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  frame: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  legs: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  bust: [0, 5, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 5, 0],
  earSweep: [28.81, 28.81, 28.81, 28.81, 28.81, 28.81, 28.81, 28.81, 28.81, 28.81, 29, 29, 29, 28.81],
  tuskSpread: [16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.7, 16.5, 16.5, 16.5, 16.7],
  hornCurl: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  tailLift: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  // The face, when Face detail is on (set by eye against good hand-made faces). `face` is 1 for the
  // plain face and 2 for the fine one; `mouth` is 1 for a mouth that opens.
  face: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  mouth: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  mouthOpen: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4],
  noseLength: [2.4, 2, 2.2, 5, 2.5, 2.8, 3.4, 2.4, 2, 2.8, 2.4, 2.2, 1.8, 2.8],
  noseWidth: [4, 3.2, 6, 4.4, 9, 6.5, 5.6, 3.6, 3, 5, 4, 3.2, 2.7, 5],
  noseBridge: [1.2, 0.8, 0.6, 1.6, 0.5, 0.8, 1.2, 1.3, 0.9, 1.5, 1.2, 1.2, 0.8, 1.5],
  noseTip: [0, 0.3, 0.4, -1, 0, 0, -0.3, 0, 0.3, -0.5, 0, 0, 0.3, -0.5],
  eyeDepth: [1.2, 0.9, 1.8, 1.5, 1.6, 1.6, 1.3, 1.1, 0.9, 2.2, 1.2, 1, 0.8, 2.2],
  cheekbones: [0.8, 1, 1.5, 1.2, 1, 1.2, 1.2, 1.2, 1.3, 2, 0.8, 1.1, 1.1, 2],
  cheeks: [0, 0.2, 0.5, -0.6, 0.5, 1.5, 0.8, -0.2, 0, -0.5, 0, -0.2, 0, -0.5],
  mouthWidth: [6.5, 5.5, 10, 8, 10, 10, 7.5, 6, 5.2, 9, 6.5, 5.4, 4.6, 9],
  lips: [0.6, 0.9, 1, 0.6, 0.8, 1.2, 0.7, 0.6, 0.9, 0.6, 0.6, 0.5, 0.8, 0.6],
  forehead: [0, 0, -1.5, -1.2, -1, -0.5, 0, 0, 0, -1, 0, 0, 0, -1],
  // Shape of the mold itself; these have no slider.
  trunkSquare: [2.5, 2.2, 2.7, 2.3, 2.8, 2.4, 2.7, 2.4, 2.2, 2.8, 2.5, 2.4, 2.2, 2.8],
  rear: [1.5, 2.5, 1.5, 1, 2, 3, 2, 1.5, 2.5, 1.5, 2, 2, 2.2, 2],
  pecs: [1.5, 2.5, 2.5, 1, 3, 2, 1.5, 1.5, 2.5, 3, 1, 1, 2.2, 2],
  traps: [0.2, 0.1, 0.3, 0.16, 0.34, 0.26, 0.28, 0.18, 0.1, 0.32, 0.2, 0.18, 0.1, 0.25],
};

// The pieces' own measures start where the fixed proportions used to put them.
dimensions.earWidth = dimensions.headHeight.map(height => 0.21 * height);
dimensions.tuskThickness = dimensions.tusks.map(length => 0.11 * length + 0.5);
dimensions.hornThickness = dimensions.horns.map(length => 0.09 * length + 1);
dimensions.tailThickness = dimensions.hipsDepth.map(depth => Math.max(1.2, 0.13 * depth));

export const BODY_MOLDS = names.map((name, column) => ({
  id: name.toLowerCase().replaceAll(' ', '-'), name,
  params: Object.fromEntries(Object.entries(dimensions).map(([key, values]) => [key, values[column]])),
}));
