import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody, bodyFeatures } from '../src/model-maker-body.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_DETAILS, BODY_PARAMS } from '../src/model-maker-params.js';

const moldHeights = {
  Human: 90.3, 'Human woman': 87.3, Orc: 96.4, Troll: 114, Tauren: 119,
  Ogre: 121, Dwarf: 70.6, 'Night elf': 110.7, 'Night elf woman': 103.1, Undead: 89.5, Demon: 137.1,
};
// Vertices and triangles each optional piece adds.
const pieces = { ears: [8, 6], tusks: [14, 18], horns: [26, 40], tail: [13, 20] };
const sides = { low: { trunk: 6, arm: 4, leg: 5 }, medium: { trunk: 8, arm: 6, leg: 6 }, high: { trunk: 10, arm: 8, leg: 7 } };
const percent = new Set(['jaw', 'bulk', 'crouch']);

function point(positions, index) {
  return positions.subarray(3 * index, 3 * index + 3);
}

function checkBody(body, detail, params) {
  const base = BODY_DETAILS[detail], features = bodyFeatures(params);
  let vertices = base.vertices, triangles = base.triangles;
  for (const [key, [v, t]] of Object.entries(pieces)) if (features[key]) { vertices += v; triangles += t; }
  const { positions, normals, uvs, faces, mirror, rings } = body;
  assert.equal(body.bodyVertices, base.vertices);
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
  for (const [name, count] of [['T0', sides[detail].trunk], ['H4', sides[detail].trunk], ['A1L', sides[detail].arm],
    ['Hd2R', sides[detail].arm], ['L1L', sides[detail].leg], ['Ft2R', sides[detail].leg]]) {
    assert.equal(rings[name].length, count, `sides of ring ${name}`);
  }

  let highest = -Infinity, centre = 0;
  for (let index = 0; index < vertices; index++) {
    const [x, y, z] = point(positions, index), partner = mirror[index];
    highest = Math.max(highest, z);
    assert.equal(mirror[partner], index, `mirror of vertex ${index} leads back`);
    const [mx, my, mz] = point(positions, partner);
    assert.equal(mx, x);
    assert.equal(mz, z);
    assert.ok(my === -y, `mirrored Y at vertex ${index}: ${y} and ${my}`);
    if (partner === index) { centre++; assert.ok(y === 0, `centre-line vertex ${index} at Y=${y}`); }
  }
  // Front and back of every trunk ring, crown and crotch, and the tail's top and bottom line.
  assert.equal(centre, 2 * 12 + 2 + (features.tail ? 7 : 0), 'centre-line vertices');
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
  // The body is one closed skin. Thumbs and optional pieces are pushed into it with an open base.
  const open = new Set();
  const openRing = ring => ring.forEach((v, i) => open.add(edgeKey(v, ring[(i + 1) % ring.length])));
  for (const side of ['L', 'R']) {
    openRing(rings['thumbBase' + side]);
    if (features.ears) openRing(rings['ear' + side].slice(0, 3));
    if (features.tusks) openRing(rings['tusk0' + side]);
    if (features.horns) openRing(rings['horn0' + side]);
  }
  if (features.tail) openRing(rings.tail0);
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
      const value = params[key] * (percent.has(key) ? 100 : 1);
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
