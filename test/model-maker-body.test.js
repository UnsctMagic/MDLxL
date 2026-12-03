import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody } from '../src/model-maker-body.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';

const moldHeights = {
  Human: 92.7, 'Human woman': 90.3, Orc: 99.5, Troll: 117.7, Tauren: 122.9,
  Ogre: 122.3, Dwarf: 69.7, 'Night elf': 112, 'Night elf woman': 106.2, Undead: 95, Demon: 126.6,
};

const details = {
  low: { vertices: 194, triangles: 374, trunk: 6, arm: 4, leg: 5 },
  medium: { vertices: 252, triangles: 490, trunk: 8, arm: 6, leg: 6 },
  high: { vertices: 310, triangles: 606, trunk: 10, arm: 8, leg: 7 },
};

const limits = {
  bulk: [0.6, 1.6], headHeight: [8, 45], headWidth: [8, 45], headDepth: [8, 45],
  jaw: [0.5, 1.3], chin: [0, 10], snout: [0, 25], brow: [0, 6], neckLength: [0, 20],
  neckWidth: [3, 30], headForward: [-5, 30], shoulderJointWidth: [12, 75],
  chestWidth: [8, 75], chestDepth: [6, 60], torsoLength: [12, 70], hunch: [-10, 40],
  waistWidth: [6, 70], waistDepth: [5, 60], belly: [-4, 20], hipsWidth: [8, 75],
  hipsDepth: [6, 60], stanceWidth: [4, 60], upperArmLength: [6, 45], shoulderThickness: [4, 40],
  upperArmThickness: [3, 35], forearmLength: [6, 45], elbowThickness: [3, 30],
  forearmThickness: [3, 35], wristThickness: [2, 30], handLength: [5, 30], handWidth: [2, 20],
  handThickness: [1.5, 15], thighLength: [8, 50], thighThickness: [5, 45], shinLength: [8, 50],
  kneeThickness: [4, 40], calfThickness: [4, 40], ankleThickness: [3, 30], footLength: [8, 55],
  footWidth: [4, 35], ankleHeight: [1, 20],
};

function point(positions, index) {
  return positions.subarray(3 * index, 3 * index + 3);
}

function checkBody(body, detail) {
  const { vertices, triangles, trunk, arm, leg } = details[detail];
  const { positions, normals, uvs, faces, mirror } = body;
  assert.equal(body.counts.vertices, vertices);
  assert.equal(body.counts.triangles, triangles);
  assert.equal(positions.length, vertices * 3);
  assert.equal(normals.length, vertices * 3);
  assert.equal(uvs.length, vertices * 2);
  assert.equal(faces.length, triangles * 3);
  assert.ok(faces instanceof Uint16Array);
  assert.ok(mirror instanceof Uint16Array);
  assert.equal(mirror.length, vertices);
  for (const array of [positions, normals, uvs]) assert.ok(array.every(Number.isFinite));
  const armStart = 11 * trunk + 2;
  const armCount = 6 * arm + 8;
  const legStart = armStart + 2 * armCount;
  const legCount = 6 * leg + 1;
  let highest = -Infinity;
  for (let index = 0; index < vertices; index++) {
    const [x, y, z] = point(positions, index);
    highest = Math.max(highest, z);
    let partner;
    let left;
    if (index < 11 * trunk) {
      const column = index % trunk;
      partner = index - column + ((trunk - column) % trunk);
      left = column <= trunk / 2;
    } else if (index < armStart) {
      partner = index;
      left = true;
    } else if (index < legStart) {
      left = index < armStart + armCount;
      partner = index + (left ? armCount : -armCount);
    } else {
      left = index < legStart + legCount;
      partner = index + (left ? legCount : -legCount);
    }
    assert.equal(mirror[index], partner, `mirror of vertex ${index}`);
    const [mx, my, mz] = point(positions, partner);
    assert.equal(mx, x);
    assert.equal(mz, z);
    assert.ok(my === -y, `mirrored Y at vertex ${index}: ${y} and ${my}`);
    if (partner === index) assert.ok(y === 0, `centre-line vertex ${index} at Y=${y}`);
    if (left) assert.ok(y >= 0, `left vertex ${index} at Y=${y}`);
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
  const thumbBase = armStart + 6 * arm + 1;
  const open = new Set([thumbBase, thumbBase + armCount].flatMap(base => [
    edgeKey(base, base + 1), edgeKey(base + 1, base + 2), edgeKey(base + 2, base),
  ]));
  for (const [key, uses] of edges) {
    const label = `edge (${Math.floor(key / vertices)}, ${key % vertices})`;
    if (open.delete(key)) {
      assert.equal(uses.length, 1, label);
    } else {
      assert.equal(uses.length, 2, label);
      assert.notEqual(uses[0], uses[1], `opposing winding on ${label}`);
    }
  }
  assert.equal(open.size, 0, 'all six thumb-base edges exist and are open');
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

for (const { name, params } of BODY_MOLDS) {
  for (const detail of Object.keys(details)) {
    const recipe = { name, params, detail, scale: 1 };
    test(`${name} ${detail}: counts, symmetry, winding, pivots, height and repeatable bytes`, () => {
      const body = buildBody(recipe);
      checkBody(body, detail);
      checkLengths(body.joints, params, 1);
      assert.ok(Math.abs(body.height - moldHeights[name]) <= 0.2,
        `height ${body.height}, expected ${moldHeights[name]} ± 0.2`);
      const repeat = buildBody(structuredClone(recipe));
      for (const key of ['positions', 'normals', 'uvs', 'faces', 'mirror', 'vertexGroup']) {
        const bytes = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
        assert.deepEqual(bytes(body[key]), bytes(repeat[key]), key);
      }
    });

    test(`${name} ${detail}: every individual slider limit keeps a valid body`, () => {
      for (const [key, [min, max]] of Object.entries(limits)) {
        for (const value of [min, max]) {
          const adjusted = { ...params, [key]: value };
          if (key === 'neckWidth') adjusted.neckDepth *= value / params.neckWidth;
          if (key === 'hipsWidth') adjusted.hipJointWidth *= value / params.hipsWidth;
          try {
            const body = buildBody({ ...recipe, params: adjusted });
            checkBody(body, detail);
            if (key === 'bulk') checkLengths(body.joints, adjusted, 1);
          } catch (error) {
            assert.fail(`${key}=${value}: ${error.message}`);
          }
        }
      }
      const baseline = buildBody(recipe);
      for (const height of [40, 230]) {
        const scale = height / baseline.height;
        const scaled = buildBody({ ...recipe, scale });
        checkBody(scaled, detail);
        checkLengths(scaled.joints, params, scale);
        assert.ok(Math.abs(scaled.height - height) <= 1e-4, `Height ${height} reached ${scaled.height}`);
      }
    });
  }
}
