import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody, bodyFeatures } from '../src/model-maker-body.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_DETAILS, BODY_PARAMS, SEAMS, UNSAVED_DEFAULTS } from '../src/model-maker-params.js';

const moldHeights = {
  Human: 90.3, 'Human woman': 86.6, Orc: 96.4, Troll: 114, Tauren: 119,
  Ogre: 121, Dwarf: 70.6, 'Night elf': 110.7, 'Night elf woman': 103.1, Demon: 137.1,
  'Lean human': 94, 'Lean elf': 109.5, 'Lean elf woman': 102.3, 'Lean demon': 133.1,
};
// Vertices and triangles each optional piece adds.
// An ear's middle ring: three points a side, and six triangles in place of three.
// A side tuft has a triangular base and tip. A centre tuft has a four-point base and tip.
// A facial-hair shell has three rows of eight vertices and two bands of seven quads.
const pieces = { ears: [8, 6], earMid: [6, 12], beard: [24, 28], moustache: [24, 28],
  spikes: [25, 30], mane: [20, 24], armFur: [24, 24], legFur: [24, 24] };
const tailSections = [3, 5, 7, 9];
const clawSections = [[1, 3], [2, 4], [2, 5], [3, 5]];
const sides = { low: { trunk: 6, arm: 4, leg: 5 }, medium: { trunk: 8, arm: 6, leg: 6 }, high: { trunk: 10, arm: 8, leg: 7 } };
const percent = new Set(['tuskCurl', 'tuskTip', 'faceWidth', 'faceLength', 'faceDepth', 'mouthCorners', 'mouthDepth', 'jaw', 'bulk', 'frame', 'legs', 'crouch', 'hornCurl', 'mouthOpen', 'hornBend', 'hornTwist', 'hornTip', 'hornPlace', 'earHeight', 'earTip',
  'hornApart','hornRaise','tuskApart','tuskRaise','earApart','earThickness', 'waistLength', 'hipsLength', 'upperArmDepth', 'forearmDepth', 'thighDepth', 'shinDepth',
  'bellyDrop', 'tailCurl', 'tailSway', 'tailTip', 'beardWidth', 'moustacheDroop',
  'chestArmour', 'waistArmour', 'hipsArmour', 'forearmArmour', 'shinArmour', 'footArmour',
  'footTaper', 'footLift', 'footSplit', 'footSlope', 'handUnchunk', 'clawSpread', 'toeClawSpread']);
const autoSize = new Set(['bustWidth', 'bustHeight', 'bellyWidth', 'bellyHeight']);
const facialHair = new Set(['beard', 'beardWidth', 'moustache', 'moustacheDroop']);
// The fine head: six whole rings of 14 points and four face rows of 9, in place of the simple
// head's four rings. Its triangles: the face, the bands behind it, the top and the join to the neck.
// The plain head: four whole rings of 10 points and three face rows of 7.
// A mouth adds the lower lip's points and the back of the mouth, and the pocket's triangles.
const heads = {
  fine: { ring: 14, whole: 6, rows: 4, vertices: 6 * 14 + 4 * 9, triangles: 9 * 16 + 4 * 14 + 12 + 14 + 14, mouth: [4, 8] },
  plain: { ring: 10, whole: 4, rows: 3, vertices: 4 * 10 + 3 * 7, triangles: 6 * 12 + 3 * 10 + 10 + 10, mouth: [2, 4] },
};

function point(positions, index) {
  return positions.subarray(3 * index, 3 * index + 3);
}

function checkBody(body, detail, params) {
  const base = BODY_DETAILS[detail], features = bodyFeatures(params);
  const around = sides[detail].trunk;
  let vertices = base.vertices, triangles = base.triangles;
  const head = features.face ? heads[features.fine ? 'fine' : 'plain'] : null;
  if (head) { vertices += head.vertices - 4 * around; triangles += head.triangles - 8 * around; }
  // A bust adds the ring under it and, on each side, a mound: a ring of eight points around a tip,
  // in place of the chest's own skin there. Where the chest has a point in the middle of the mound
  // that point is the tip; the coarsest chest has none, and gets one.
  if (features.bust) {
    const columns = Math.min(2, base.columns - 1), edge = 2 * columns + 4;
    vertices += around + 2 * (8 + (columns === 1 ? 1 : 0));
    triangles += 2 * around + 2 * (edge + 8 + 8 - 4 * columns);
  }
  // A split adds the cleft and two flanks on each of the two foot rings of both feet.
  const hoofExtras = features.splitL ? 3 : 0;
  vertices += 4 * hoofExtras;
  triangles += 8 * hoofExtras;
  const bodyVertices = vertices;
  for (const [key, [v, t]] of Object.entries(pieces)) if (features[key]) {
    vertices += v;
    triangles += t;
  }
  for (const prefix of ['horn', 'tusk']) if (features[prefix + 's']) {
    const level = params[prefix + 'Detail'] || 1, count = params[prefix + 'Count'] || 1;
    const start = prefix === 'horn' ? [3, 4] : [2, 4], fraction = (level - 1) / 3;
    const rows = Math.round(start[0] + fraction * (7 - start[0]));
    const columns = Math.round(start[1] + fraction * (7 - start[1]));
    vertices += 2 * count * (rows * columns + (level === 4 ? 1 : 0) + 1);
    triangles += 2 * count * ((2 * rows - 1) * columns + (level === 4 ? 2 : 0));
  }
  const fingers = features.fingers ? params.fingerCount : 0;
  const toes = features.toes ? params.toeCount + Number(features.talon && !!params.backToe) : 0;
  // At the unrefined part setting, each digit has a closed five-sided root, four-sided joint and tip.
  // A jointed finger has a closed four-sided ring at its root and at each of its two joints, and its tip.
  // A toe on a footed foot (Toes or Talon) is jointed the same way.
  const [fingerVertices, fingerTriangles] = features.handArch ? [13, 22] : [10, 16];
  const [toeVertices, toeTriangles] = features.footArch ? [13, 22] : [10, 16];
  vertices += 2 * fingers * fingerVertices + 2 * toes * toeVertices;
  triangles += 2 * fingers * fingerTriangles + 2 * toes * toeTriangles;
  for (const [piece, count, digits] of [['claw', fingers || 3, fingers], ['toeClaw', toes || 3, toes]]) {
    if (!features[piece + 's']) continue;
    const level = params[piece + 'Detail'] || 1;
    if (digits) {
      // A claw on a digit continues it: Claw detail four-point rings and its point, which ends the
      // digit instead of the digit's own tip, and the digit's last ring closed onto its base.
      vertices += 2 * count * 4 * level;
      triangles += 2 * count * 8 * level;
      continue;
    }
    const [rows, columns] = clawSections[level - 1];
    vertices += 2 * count * (rows * columns + 1);
    triangles += 2 * count * (2 * rows * columns - 2);
  }
  const tailRows = features.tail ? tailSections[(params.tailDetail || 1) - 1] +
    (['Spade', 'Club'].includes(params.tailEnd) ? 2 : 0) : 0;
  const tailTufts = features.tailTuft ? 3 : 0;
  if (tailRows) {
    vertices += 4 * tailRows + 1 + 5 * tailTufts;
    triangles += 8 * (tailRows - 1) + 4 + 6 * tailTufts;
  }
  if (features.mouth) { vertices += head.mouth[0]; triangles += head.mouth[1]; }
  const { positions, normals, uvs, faces, mirror, rings } = body;
  assert.equal(body.bodyVertices, bodyVertices);
  assert.equal(body.counts.vertices, vertices);
  assert.equal(body.counts.triangles, triangles);
  assert.equal(positions.length, vertices * 3);
  assert.equal(normals.length, vertices * 3);
  assert.equal(uvs.length, vertices * 2);
  assert.equal(faces.length, triangles * 3);
  assert.equal(body.vertexGroup.length, vertices);
  assert.ok(faces instanceof Uint16Array);
  assert.ok(mirror instanceof Uint16Array);
  assert.equal(mirror.length, vertices);
  for (const array of [positions, normals, uvs]) assert.ok(array.every(Number.isFinite));
  for (const [name, count] of [['T0', around], ['H4', head ? head.ring : around], ['A1L', sides[detail].arm],
    ['Hd2R', sides[detail].arm], ['L1L', sides[detail].leg], ['Ft2R', sides[detail].leg + hoofExtras]]) {
    assert.equal(rings[name].length, count, `sides of ring ${name}`);
  }

  // Tail sway translates each cross section sideways. Its two matched points still fold onto
  // each other around that section's centre. All other pieces retain the body's symmetry plane.
  const shifted = new Map();
  if (features.tail && params.tailSway) {
    for (const [name, ring] of Object.entries(rings)) if (/^tail(?:\d+|End\d+|Tuft\d+|Tip)$/.test(name)) {
      const offset = positions[3 * ring[0] + 1];
      for (const vertex of ring) shifted.set(vertex, offset);
    }
    assert.equal(shifted.get(rings.tail0[0]), 0, 'tail root stays in the symmetry plane');
    assert.ok(shifted.get(rings.tailTip[0]) * params.tailSway > 0, 'tail tip sways to the chosen side');
  }
  let highest = -Infinity, centre = 0;
  for (let index = 0; index < vertices; index++) {
    const [x, y, z] = point(positions, index), partner = mirror[index];
    highest = Math.max(highest, z);
    assert.equal(mirror[partner], index, `mirror of vertex ${index} leads back`);
    const [mx, my, mz] = point(positions, partner);
    assert.equal(mx, x);
    assert.equal(mz, z);
    const offset = shifted.get(index) || 0;
    if (offset) assert.ok(Math.abs((y - offset) + (my - offset)) < 1e-5, `tail section symmetry at ${index}`);
    else assert.ok(my === -y, `mirrored Y at vertex ${index}: ${y} and ${my}`);
    if (partner === index) { centre++; assert.ok(y === offset, `centre-line vertex ${index}`); }
  }
  // Front and back of every ring (a face row has no back), crown and crotch, and the tail's top and bottom line.
  // An opening mouth adds the middle of the lower lip and the back of the mouth.
  const ringCentres = head ? 2 * 8 + 2 * head.whole + head.rows : 2 * 12;
  // A piece on the middle of the back has its upper and lower point and its tip there.
  assert.equal(centre, ringCentres + (features.bust ? 2 : 0) + 2 + (tailRows ? 2 * tailRows + 1 + 3 * tailTufts : 0) + (features.mouth ? 2 : 0) +
    (features.spikes ? 5 * 3 : 0) + (features.mane ? 4 * 3 : 0), 'centre-line vertices');
  for (const side of ['L', 'R']) {
    for (const name of ['A1', 'Hd1', 'L1', 'Ft2']) {
      for (const v of rings[name + side]) {
        const y = positions[3 * v + 1];
        assert.ok(side === 'L' ? y >= 0 : y <= 0, `${name}${side} vertex ${v} at Y=${y}`);
      }
    }
  }
  assert.ok(Math.abs(body.height - highest) <= 1e-5, `reported height ${body.height}, highest vertex ${highest}`);

  const edges = new Map();
  const edgeKey = (a, b) => Math.min(a, b) * vertices + Math.max(a, b);
  let volume6 = 0;
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], b = faces[i + 1], c = faces[i + 2];
    assert.ok(a < vertices && b < vertices && c < vertices && a !== b && b !== c && c !== a,
      `invalid triangle ${i / 3}: [${a}, ${b}, ${c}]`);
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      const key = edgeKey(from, to);
      const uses = edges.get(key) ?? [];
      uses.push(from < to);
      edges.set(key, uses);
    }
    const [ax, ay, az] = point(positions, a);
    const [bx, by, bz] = point(positions, b);
    const [cx, cy, cz] = point(positions, c);
    volume6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  assert.ok(volume6 > 0, `signed volume ${volume6 / 6}`);
  // Ears, tusks, horns and tail have an open root. Facial hair is a sheet whose only open
  // edges follow its outer perimeter. The body, digits, claws and tufts are closed.
  const open = new Set();
  const openRing = ring => ring.forEach((v, i) => open.add(edgeKey(v, ring[(i + 1) % ring.length])));
  for (const side of ['L', 'R']) {
    assert.equal(rings['thumbBase' + side],undefined);
    if (features.ears) openRing(rings['ear' + side].slice(0, 3));
    for(const piece of ['horn','tusk']) for(const copy of ['',2,3]) {
      const ring=rings[piece+copy+'0'+side]; if(ring) openRing(ring);
    }
  }
  if (features.tail) openRing(rings.tail0);
  for (const shell of ['beard', 'moustache']) if (features[shell]) {
    const [top, mid, bottom] = [0, 1, 2].map(n => rings[shell + n]);
    assert.deepEqual([top.length, mid.length, bottom.length], [8, 8, 8], shell);
    openRing([...top, mid.at(-1), ...[...bottom].reverse(), mid[0]]);
  }
  const expectedOpen = open.size;
  for (const [key, uses] of edges) {
    const label = `edge (${Math.floor(key / vertices)}, ${key % vertices})`;
    if (open.delete(key)) {
      assert.equal(uses.length, 1, label);
    } else {
      assert.equal(uses.length, 2, label);
      assert.notEqual(uses[0], uses[1], `opposing winding on ${label}`);
    }
  }
  assert.equal(open.size, 0, `all ${expectedOpen} base edges exist and are open`);
}

function checkLengths(joints, params, scale) {
  for (const side of ['L', 'R']) {
    for (const [first, second, length] of [
      ['hip', 'knee', 'thighLength'], ['knee', 'ankle', 'shinLength'],
      ['shoulder', 'elbow', 'upperArmLength'], ['elbow', 'wrist', 'forearmLength'],
      ['wrist', 'handTip', 'handLength'], ['hipMid', 'shoulderMid', 'torsoLength'],
    ]) {
      const a = joints[first.endsWith('Mid') ? first : first + side];
      const b = joints[second.endsWith('Mid') ? second : second + side];
      const distance = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      assert.ok(Math.abs(distance - params[length] * scale) <= 1e-4,
        `${length} ${side}: actual ${distance}, expected ${params[length] * scale}`);
    }
  }
}

test('mold names are in the planned order', () => {
  assert.deepEqual(BODY_MOLDS.map(mold => mold.name), Object.keys(moldHeights));
});

test('every mold starts inside its slider ranges', () => {
  for (const { name, params } of BODY_MOLDS) {
    for (const { key, min, max } of BODY_PARAMS) {
      if (key === 'height') continue;
      const value = (params[key] ?? UNSAVED_DEFAULTS[key]) * (percent.has(key) ? 100 : 1);
      // A zero width or height lets the bust or belly follow its underlying body.
      if (autoSize.has(key) && value === 0) continue;
      assert.ok(value >= min && value <= max, `${name} ${key}=${value} outside ${min}..${max}`);
    }
  }
});

test('the molds are different bodies, not one body rescaled', () => {
  // Brought to the same height, no two molds may have nearly the same outline.
  const outline = ({ params }) => {
    const body = buildBody({ params, detail: 'medium', scale: 1 }), { positions, rings } = body;
    return ['T0', 'T2', 'T3', 'H2', 'A1L', 'A4L', 'Hd1L', 'L1L', 'L3L', 'Ft2L'].flatMap(name => {
      const ring = rings[name];
      const span = axis => Math.max(...ring.map(v => positions[3 * v + axis])) - Math.min(...ring.map(v => positions[3 * v + axis]));
      return [span(0) / body.height, span(1) / body.height, positions[3 * ring[0] + 2] / body.height];
    });
  };
  const outlines = BODY_MOLDS.map(outline);
  for (let a = 0; a < outlines.length; a++) {
    for (let b = a + 1; b < outlines.length; b++) {
      const apart = Math.max(...outlines[a].map((value, i) => Math.abs(value - outlines[b][i])));
      assert.ok(apart > 0.02, `${BODY_MOLDS[a].name} and ${BODY_MOLDS[b].name} differ by only ${apart.toFixed(3)} of their height`);
    }
  }
});

for (const { name, params } of BODY_MOLDS) {
  for (const detail of Object.keys(BODY_DETAILS)) {
    const recipe = { name, params, detail, scale: 1 };
    test(`${name} ${detail}: counts, symmetry, winding, pivots, height and repeatable bytes`, () => {
      const body = buildBody(recipe);
      checkBody(body, detail, params);
      checkLengths(body.joints, params, 1);
      // The same body with the simple head, with the fine face, and with a mouth that opens on both faces.
      for (const change of [{ face: 0 }, { face: 2 }, { face: 1, mouth: 1 }, { face: 2, mouth: 1 }]) {
        const other = { ...params, ...change }, made = buildBody({ ...recipe, params: other });
        checkBody(made, detail, other);
        assert.equal(made.nodes.some(node => node.name === 'Bone_Jaw'), !!change.mouth);
      }
      assert.ok(Math.abs(body.height - moldHeights[name]) <= 0.2,
        `height ${body.height}, expected ${moldHeights[name]} ± 0.2`);
      const repeat = buildBody(structuredClone(recipe));
      for (const key of ['positions', 'normals', 'uvs', 'faces', 'mirror', 'vertexGroup']) {
        const bytes = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
        assert.deepEqual(bytes(body[key]), bytes(repeat[key]), key);
      }
    });

    test(`${name} ${detail}: every individual slider limit keeps a valid body`, () => {
      for (const { key, min, max } of BODY_PARAMS) {
        if (key === 'height') continue;
        for (const limit of [min, max]) {
          const value = percent.has(key) ? limit / 100 : limit;
          const adjusted = { ...params, [key]: value };
          if (key === 'neckWidth') adjusted.neckDepth *= value / params.neckWidth;
          if (key === 'hipsWidth') adjusted.hipJointWidth *= value / params.hipsWidth;
          try {
            const body = buildBody({ ...recipe, params: adjusted });
            checkBody(body, detail, adjusted);
            if (key === 'bulk') checkLengths(body.joints, adjusted, 1);
          } catch (error) {
            assert.fail(`${key}=${limit}: ${error.message}`);
          }
        }
      }
      const baseline = buildBody(recipe);
      for (const height of [40, 230]) {
        const scale = height / baseline.height;
        const scaled = buildBody({ ...recipe, scale });
        checkBody(scaled, detail, params);
        checkLengths(scaled.joints, params, scale);
        assert.ok(Math.abs(scaled.height - height) <= 1e-4, `Height ${height} reached ${scaled.height}`);
      }
    });
  }
}

// ---------------------------------------------------------------- face, bust and piece sliders
const moldParams = name => BODY_MOLDS.find(mold => mold.name === name).params;
const build = params => buildBody({ params, detail: 'medium', scale: 1 });
const other = ({ key, min, max }, params) => {
  const unit = percent.has(key) ? 100 : 1;
  return (params[key] * unit < (min + max) / 2 ? max : min) / unit;
};
function movedVertices(before, after) {
  assert.equal(after.positions.length, before.positions.length, 'the same points before and after');
  const moved = [];
  for (let v = 0; v < before.counts.vertices; v++) {
    if ([0, 1, 2].some(axis => Math.abs(after.positions[3 * v + axis] - before.positions[3 * v + axis]) > 1e-6)) moved.push(v);
  }
  return moved;
}

for (const face of [1, 2]) test(`every face slider shapes the ${face > 1 ? 'fine' : 'plain'} face and leaves the rest of the body alone`, () => {
  const params = { ...moldParams('Human'), face }, before = build(params);
  const fields = BODY_PARAMS.filter(field => field.part === 'face' && !field.needs && !facialHair.has(field.key));
  // Ten of its own, Width, Length and Depth of the face, and the head's Jaw and Chin shown here too.
  assert.equal(fields.length, 15);
  for (const field of fields) {
    const moved = movedVertices(before, build({ ...params, [field.key]: other(field, params) }));
    assert.ok(moved.some(v => before.vertexPart[v] === 'face'), `${field.key} moves the face`);
    // The top of the neck sits inside the head and follows the head's lowest ring.
    const neckTop = new Set(before.rings.T7);
    assert.deepEqual(moved.filter(v => !['face', 'head'].includes(before.vertexPart[v]) && !neckTop.has(v)), [], `${field.key} stays on the head`);
  }
  // The nose tip is the middle point of its ring: it comes forward by exactly what the slider says.
  const tip = before.rings.F4[0], longer = build({ ...params, noseLength: params.noseLength + 3 });
  assert.ok(Math.abs(longer.positions[3 * tip] - before.positions[3 * tip] - 3) < 1e-5);
  assert.equal(longer.positions[3 * tip + 2], before.positions[3 * tip + 2]);
  // Mouth open belongs to a mouth that opens: the lower lip drops from the upper one, which stays.
  const shut = build({ ...params, mouth: 1, mouthOpen: 0 }), open = build({ ...params, mouth: 1, mouthOpen: 0.5 });
  assert.ok(shut.twin && !open.twin, 'only a shut mouth keeps its lips in one place');
  const lower = shut.rings.lipLower[0], upper = shut.twin[lower];
  assert.ok(open.positions[3 * lower + 2] < shut.positions[3 * lower + 2] - 1, 'the lower lip drops');
  for (let axis = 0; axis < 3; axis++) assert.equal(open.positions[3 * upper + axis], shut.positions[3 * upper + axis]);
  assert.deepEqual(movedVertices(shut, open).filter(v => !['face', 'head', 'neck'].includes(shut.vertexPart[v])), []);
  assert.deepEqual(movedVertices(before, build({ ...params, mouthOpen: 1 })), [], 'without a mouth the slider does nothing');
});

test('without Face detail the head is the simple head and the face sliders do nothing', () => {
  const params = { ...moldParams('Human'), face: 0 }, before = build(params);
  assert.ok(!before.vertexPart.includes('face') && !before.facePart.includes('face') && !before.rings.F0);
  assert.equal(before.counts.triangles, BODY_DETAILS.medium.triangles);
  // Jaw and Chin are the head's sliders, also shown with the face: they shape the simple head too.
  const headKeys = new Set(BODY_PARAMS.filter(field => field.part === 'head').map(field => field.key));
  for (const field of BODY_PARAMS.filter(field => field.part === 'face' && !facialHair.has(field.key) && !headKeys.has(field.key))) {
    assert.deepEqual(movedVertices(before, build({ ...params, [field.key]: other(field, params) })), [], field.key);
  }
  // The fine face gives the head several times the triangles of the simple one, all on the head and face.
  const detailed = build({ ...moldParams('Human'), face: 2 });
  const count = (body, parts) => body.facePart.filter(part => parts.includes(part)).length;
  assert.ok(count(detailed, ['face']) >= 100, `${count(detailed, ['face'])} face triangles`);
  assert.ok(count(detailed, ['head', 'face']) >= 3 * count(before, ['head']));
  assert.equal(count(detailed, ['chest']), count(before, ['chest']));
  // A face starts plain: about half the fine head's triangles.
  const plain = build(moldParams('Human'));
  assert.equal(count(plain, ['head', 'face']), 112);
  assert.equal(count(detailed, ['head', 'face']), 226);
  assert.equal(count(plain, ['chest']), count(before, ['chest']));
});

test('a bust is a mound on each side of the chest, with a line under it, and only there', () => {
  const params = { ...moldParams('Human woman'), bust: 0 }, flat = build(params);
  assert.ok(!flat.rings.TB && !flat.rings.bustL, 'no bust: no line under it and no mound');
  // Up to the fullest mold (5) a fuller bust only stands out farther; past it the mound grows too.
  const one = build({ ...params, bust: 4 }), two = build({ ...params, bust: 5 });
  assert.equal(one.rings.TB.length, flat.rings.T3.length);
  const at = (body, v) => point(body.positions, v), x = (body, v) => body.positions[3 * v];
  const tip = one.rings.bustTipL[0], ring = one.rings.bustL, middle = one.rings.T3[0];
  // The tip comes forward by the slider; the middle of the chest follows by much less.
  assert.ok(Math.abs(x(two, tip) - x(one, tip) - 1) < 0.05);
  assert.ok(x(two, middle) - x(one, middle) > 0.1 && x(two, middle) - x(one, middle) < 0.4);
  // A mound, not a point: the ring around the tip stands out of the chest too, all of it behind
  // the tip, and fuller under the tip than over it.
  const heights = ring.map(v => at(one, v)[2]), under = ring[heights.indexOf(Math.min(...heights))], over = ring[heights.indexOf(Math.max(...heights))];
  for (const v of ring) assert.ok(x(one, v) < x(one, tip) && x(two, v) > x(one, v), `ring point ${v}`);
  assert.ok(x(one, under) > x(one, over) + 0.5, 'fuller under the tip than over it');
  assert.ok(at(one, under)[2] < at(one, tip)[2] && at(one, tip)[2] < at(one, over)[2]);
  // Under the mound the skin turns straight back to the line under the bust: farther back than down.
  const line = one.rings.TB[1];
  assert.ok(x(one, under) - x(one, line) > 2 * (at(one, under)[2] - at(one, line)[2]), 'a short turn back under the mound');
  // Two sides, apart: each ring stays on its own side and the middle of the chest lies behind both.
  for (const v of ring) assert.ok(at(one, v)[1] > 0.5 && at(one, one.mirror[v])[1] < -0.5);
  const inner = ring.reduce((a, b) => at(one, a)[1] < at(one, b)[1] ? a : b);
  assert.ok(x(one, inner) > x(one, middle) + 1, 'a valley between the two sides');
  const moved = movedVertices(one, two);
  assert.ok(moved.length);
  assert.deepEqual(moved.filter(v => one.vertexPart[v] !== 'chest'), []);
});

test('every face of a bust looks forward, on any body, at any detail or size', () => {
  // A mound is on the front of the chest. A face of it that looks backward is skin folded under
  // its neighbour: it shows as a dark slit, as it did where a mound rose past a low armhole.
  for (const mold of BODY_MOLDS) for (const detail of Object.keys(BODY_DETAILS)) for (const bust of [0.25, 2, 5, 10]) {
    const body = buildBody({ params: { ...mold.params, bust }, detail, scale: 1 }), { faces, positions } = body;
    for (const side of ['L', 'R']) {
      const own = new Set([...body.rings['bust' + side], body.rings['bustTip' + side][0]]);
      let seen = 0;
      for (let face = 0; face < faces.length; face += 3) {
        const corners = [faces[face], faces[face + 1], faces[face + 2]];
        // The mound's own faces: two of their corners are on its ring or its tip.
        if (corners.filter(v => own.has(v)).length < 2) continue;
        seen++;
        const [a, b, c] = corners.map(v => point(positions, v));
        const forward = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
        assert.ok(forward > 0, `${mold.name} ${detail} bust ${bust}: face ${face / 3} of the ${side} mound looks backward`);
      }
      assert.equal(seen, 16, `${mold.name} ${detail}: faces of the ${side} mound`);
    }
  }
});

test('ear, tusk, horn, tail and spike sliders shape their own piece and nothing else', () => {
  const features = Object.keys(bodyFeatures(moldParams('Human')));
  // The bust's own sliders shape the chest it stands on: they have a test of their own.
  const testedPieces = new Set(['ears', 'tusks', 'horns', 'tail', 'spikes']);
  const fields = BODY_PARAMS.filter(field => testedPieces.has(field.needs) && !/(Count|Detail)$/.test(field.key));
  assert.deepEqual(fields.map(field => field.key).sort(), ['earAngle', 'earDroop', 'earHeight', 'earSweep', 'earThickness', 'earTip', 'earWidth',
    'hornAngle', 'hornBend', 'hornCurl', 'hornPlace', 'hornThickness', 'hornTip', 'hornTwist', 'spikeWidth',
    'tailLift', 'tailThickness', 'tailCurl', 'tailSway', 'tailTip', 'tuskCurl', 'tuskSpread', 'tuskThickness', 'tuskTip', 'hornRaise','hornApart','hornTurn','hornTilt','earApart','earTurn','earTilt','tuskRaise','tuskApart','tuskTurn','tuskTilt'].sort());
  for (const field of fields) {
    assert.ok(features.includes(field.needs), `${field.key} needs a piece the body knows`);
    // The ears start with their middle ring and the back with its spikes, so every slider has its piece.
    const params = { ...moldParams(['ears', 'tusks'].includes(field.needs) ? 'Orc' : 'Tauren'), earTip: .3, earDroop: 20, spikes: 8 };
    const before = build(params);
    assert.ok(bodyFeatures(params)[field.needs]);
    const moved = movedVertices(before, build({ ...params, [field.key]: other(field, params) }));
    assert.ok(moved.length, `${field.key} moves its piece`);
    assert.deepEqual(moved.filter(v => v < before.bodyVertices), [], `${field.key} leaves the body alone`);
    const own = new Set(Object.entries(before.rings).filter(([name]) => name.startsWith(field.needs.replace(/s$/, ''))).flatMap(([, ring]) => ring));
    assert.deepEqual(moved.filter(v => !own.has(v)), [], `${field.key} moves only the ${field.needs}`);
  }
});

test('facial hair, digit, hoof and claw sliders move only their own surfaces', () => {
  const cases = [
    { keys: ['beardWidth'], setup: { beard: 10 }, rings: /^beard\d+$/ },
    { keys: ['moustacheDroop'], setup: { moustache: 6 }, rings: /^moustache\d+$/ },
    { keys: ['fingerLength', 'fingerThickness', 'fingerSpread', 'fingerCurl', 'fingerKnuckle', 'fingerMiddle', 'fingerTip', 'thumbBend', 'thumbAcross'],
      setup: { handType: 'Fingers' }, rings: /^finger\d+(?:Ring\d+|Tip)[LR]$/ },
    // The handle only stops fingers that close on it.
    { keys: ['gripGap'], setup: { handType: 'Fingers', fingerMiddle: 85, fingerTip: 85, fingerCurl: 0 }, rings: /^finger\d+(?:Ring\d+|Tip)[LR]$/ },
    { keys: ['toeLength', 'toeThickness', 'toeSpread', 'toeCurl'],
      setup: { footType: 'Toes' }, rings: /^toe\d+(?:Ring\d+|Tip)[LR]$/ },
    { keys: ['footTaper', 'footLift', 'footSlope'], setup: { footType: 'Block' }, rings: /^(?:Ft[12]|sole)[LR]$/ },
    { keys: ['footSplit'], setup: { footType: 'Block', footSplit: .05 }, rings: /^(?:Ft[12]|sole)[LR]$/ },
    { keys: ['clawTurn', 'clawTilt', 'clawSpread'], setup: { claws: 6 }, rings: /^claw\d+(?:Ring\d+)?[LR]$/ },
    { keys: ['toeClawTurn', 'toeClawTilt', 'toeClawSpread'], setup: { toeClaws: 6 }, rings: /^toeClaw\d+(?:Ring\d+)?[LR]$/ },
  ];
  for (const { keys, setup, rings } of cases) {
    const params = { ...moldParams('Human'), ...setup };
    const before = build(params);
    const own = new Set(Object.entries(before.rings).filter(([name]) => rings.test(name)).flatMap(([, row]) => row));
    for (const key of keys) {
      const field = BODY_PARAMS.find(field => field.key === key);
      const after = build({ ...params, [key]: other(field, params) });
      const moved = movedVertices(before, after);
      assert.ok(moved.length, key + ' moves its surface');
      assert.deepEqual(moved.filter(vertex => !own.has(vertex)), [], key + ' moves only its own surface');
    }
  }
});

test('each claw level closes on the selected digits and each tail end keeps its own winding', () => {
  const params = { ...moldParams('Tauren'), claws: 4, toeClaws: 4, handType: 'Fingers', footType: 'Talon' };
  const ends = ['Point', 'Spade', 'Club', 'Tuft'];
  for (const [i, level] of [1, 2, 3, 4].entries()) {
    const shaped = { ...params, fingerCount: i + 2, toeCount: 2 + i % 2, backToe: i % 2,
      clawDetail: level, toeClawDetail: level, tailDetail: level, tailEnd: ends[i], tailSway: i % 2 ? .6 : -.6 };
    checkBody(build(shaped), 'medium', shaped);
  }
});

test('beard and moustache each have a three-row open shell on both the simple and detailed head', () => {
  for (const face of [0, 1, 2]) for (const piece of ['beard', 'moustache']) {
    const baseline = { ...moldParams('Human'), face };
    const params = { ...baseline, [piece]: 8 };
    const plain = build(baseline), body = build(params);
    checkBody(body, 'medium', params);
    assert.equal(body.counts.vertices - plain.counts.vertices, 24);
    assert.equal(body.counts.triangles - plain.counts.triangles, 28);
    assert.deepEqual(body.positions.subarray(0, plain.positions.length), plain.positions);
  }
});

test('parts touch only along the listed seams, with either head', () => {
  const touching = body => {
    const owner = new Map(), seams = new Set(), { faces, facePart, counts } = body;
    for (let face = 0; face < facePart.length; face++) for (let corner = 0; corner < 3; corner++) {
      const a = faces[3 * face + corner], b = faces[3 * face + (corner + 1) % 3];
      const key = Math.min(a, b) * counts.vertices + Math.max(a, b), other = owner.get(key);
      if (other === undefined) owner.set(key, facePart[face]);
      else if (other !== facePart[face]) seams.add(SEAMS.find(seam => seam === other + '|' + facePart[face] || seam === facePart[face] + '|' + other) ?? other + ' and ' + facePart[face]);
    }
    return [...seams].sort();
  };
  for (const { name, params } of BODY_MOLDS) {
    assert.deepEqual(touching(build(params)), [...SEAMS].sort(), name);
    assert.deepEqual(touching(build({ ...params, face: 2, mouth: 1 })), [...SEAMS].sort(), name + ' with the fine face and a mouth');
    assert.deepEqual(touching(build({ ...params, face: 0 })), SEAMS.filter(seam => !seam.includes('face')).sort(), name + ' with the simple head');
  }
});
