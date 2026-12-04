import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody } from '../src/model-maker-body.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_DETAILS, BODY_PARTS } from '../src/model-maker-params.js';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { refineBody } from '../src/model-maker-refine.js';

const all = level => Object.fromEntries(BODY_PARTS.slice(1).map(({ id }) => [id, level]));
function edgesOf(body) {
  const edges = new Map();
  for (let i = 0; i < body.faces.length; i++) {
    const a = body.faces[i], b = body.faces[i % 3 === 2 ? i - 2 : i + 1];
    const key = Math.min(a,b) * 65536 + Math.max(a,b);
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push(body.facePart[Math.floor(i / 3)]);
  }
  return Array.from(edges.values());
}

function untouched(body, part) {
  const faces = [];
  for (const [i, id] of body.facePart.entries()) if (id !== part) faces.push(...body.faces.subarray(3*i, 3*i+3));
  return faces;
}

function checkMesh(body) {
  const { positions, mirror, faces, vertexGroup, groups } = body;
  for (const [v, m] of mirror.entries()) {
    assert.equal(mirror[m], v);
    assert.ok(groups[vertexGroup[v]]?.length, 'vertex binding ' + v);
    for (let k = 0; k < 3; k++) {
      const error = Math.abs(positions[3*v+k] - (k === 1 ? -1 : 1)*positions[3*m+k]);
      assert.ok(error < 1e-5, 'mirror vertex ' + v + ', error ' + error);
    }
  }
  for (let f = 0; f < faces.length; f += 3) {
    const a = 3*faces[f], b = 3*faces[f+1], c = 3*faces[f+2];
    const x = positions[b]-positions[a], y = positions[b+1]-positions[a+1], z = positions[b+2]-positions[a+2];
    const u = positions[c]-positions[a], v = positions[c+1]-positions[a+1], w = positions[c+2]-positions[a+2];
    assert.ok(Math.hypot(y*w-z*v, z*u-x*w, x*v-y*u)/2 > 1e-9, 'degenerate face ' + f/3);
  }
}

for (const mold of BODY_MOLDS) for (const detail of Object.keys(BODY_DETAILS)) {
  test(mold.name + ' ' + detail + ': local and whole-body refinement', () => {
    const body = buildBody(normalizeRecipe({ ...mold, detail }));
    assert.equal(refineBody(body, all(0)), body);
    const edges = edgesOf(body), boundary = edges.filter(parts => parts.length === 1);
    for (const { id } of BODY_PARTS.slice(1)) {
      const next = refineBody(body, { [id]: 1 });
      const added = edges.reduce((count, parts) => count + (parts.every(p => p === id) ? parts.length : 0), 0);
      assert.equal(next.counts.triangles, body.counts.triangles + added, id);
      assert.deepEqual(untouched(next,id), untouched(body,id), id);
      assert.deepEqual(next.positions.subarray(0,body.positions.length), body.positions);
      const uses = edgesOf(next);
      assert.ok(uses.every(parts => parts.length <= 2), id);
      assert.equal(uses.filter(parts => parts.length === 1).length,
        boundary.reduce((count, [p]) => count + (p === id ? 2 : 1), 0));
      checkMesh(next);
    }
    for (const level of [1,2,3]) {
      const next = refineBody(body, all(level));
      assert.equal(next.counts.triangles, body.counts.triangles * 4**level);
      const uses = edgesOf(next);
      assert.equal(uses.filter(parts => parts.length === 1).length, boundary.length * 2**level);
      assert.ok(uses.every(parts => parts.length <= 2));
      checkMesh(next);
    }
  });
}

test('molds with matching detail, pieces and levels keep identical triangles', () => {
  const build = mold => buildBody(normalizeRecipe({ ...mold, params: { ...mold.params, ears: 4, tusks: 4, horns: 4, tail: 4 }, detail: 'high' }));
  const a = refineBody(build(BODY_MOLDS[0]), all(3));
  const b = refineBody(build(BODY_MOLDS.at(-1)), all(3));
  assert.deepEqual(a.faces, b.faces);
  assert.ok(a.counts.vertices < 65536);
});
