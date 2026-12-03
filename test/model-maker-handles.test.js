import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBody } from '../src/model-maker-make.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_PARAMS } from '../src/model-maker-params.js';
import { normalizeRecipe, setBodyParam } from '../src/model-maker-recipe.js';
import { bodyHandles, handleDragValue, partOutline, pickBodyPart, startHandleDrag } from '../src/model-maker-handles.js';

const parts = ['body', ...new Set(BODY_PARAMS.map(field => field.part))];
const recipeOf = mold => normalizeRecipe({ name: mold.name, params: mold.params, detail: 'medium', scale: 1 });
const minus = (a, b) => a.map((value, axis) => value - b[axis]);
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
// The two sliders that carry a second measure with them, so the shape keeps its proportion.
const carried = { neckWidth: 'neckDepth', hipsWidth: 'hipJointWidth' };

for (const mold of BODY_MOLDS) for (const level of [0,1]) {
  const buildBody = recipe => makeBody({ ...recipe, polygons: Object.fromEntries(parts.map(id => [id,level])) });
  test(`${mold.name} ×${4**level}: a dragged handle stays under the pointer and moves only its own slider`, () => {
    const recipe = { ...recipeOf(mold), polygons: Object.fromEntries(parts.map(id => [id,level])) }, body = buildBody(recipe);
    let handles = 0;
    for (const part of parts) for (const handle of bodyHandles(body, part)) {
      handles++;
      const field = BODY_PARAMS.find(item => item.key === handle.key);
      assert.ok(part === 'body' || field.part === part, `${handle.key} belongs to ${part}`);
      const drag = startHandleDrag(recipe, body, handle.key, body.height);
      assert.ok(drag, `${handle.key} can be dragged`);
      assert.ok(Math.abs(Math.hypot(...drag.axis) - 1) < 1e-9, `${handle.key} axis`);
      for (const distance of [5, -5]) {
        const value = handleDragValue(drag, distance);
        assert.ok(value >= drag.min && value <= drag.max, `${handle.key} stays inside its slider`);
        const next = setBodyParam(recipe, handle.key, value, body.height);
        for (const [key, old] of Object.entries(recipe.params)) {
          if (key !== handle.key && key !== carried[handle.key]) assert.equal(next.params[key], old, `${handle.key} left ${key} alone`);
        }
        const after = bodyHandles(buildBody(next), part).find(item => item.key === handle.key);
        assert.ok(after, `${handle.key} keeps its handle after the drag`);
        const moved = minus(after.position, handle.position), along = dot(moved, drag.axis);
        // The pointer asked for `distance`; a slider limit may stop the handle short, never past it.
        const asked = (value - drag.start) * drag.rate;
        assert.ok(Math.abs(asked) <= Math.abs(distance) + 1e-6, `${handle.key} never outruns the pointer`);
        if (value > drag.min && value < drag.max) assert.ok(Math.abs(asked - distance) < 1e-6, `${handle.key} follows the pointer`);
        assert.ok(Math.abs(along - asked) < 0.25, `${handle.key} ${distance}: moved ${along}, pointer ${asked}`);
        assert.ok(Math.hypot(...minus(moved, drag.axis.map(n => n * along))) < 0.25, `${handle.key} ${distance}: drifted off its line`);
      }
    }
    assert.ok(handles >= 34, `${handles} handles`);
  });

  test(`${mold.name} ×${4**level}: no two handles of a part sit on the same spot`, () => {
    const body = buildBody(recipeOf(mold));
    for (const part of parts) {
      const handles = bodyHandles(body, part);
      assert.ok(handles.length, `${part} has handles`);
      for (const [index, a] of handles.entries()) for (const b of handles.slice(index + 1)) {
        assert.ok(Math.hypot(...minus(a.position, b.position)) >= 4, `${part}: ${a.key} and ${b.key}`);
      }
    }
  });

  test(`${mold.name} ×${4**level}: a click picks the part whose surface it lands on`, () => {
    const body = buildBody(recipeOf(mold)), { positions: P, faces: F } = body;
    const corner = v => [P[3*v], P[3*v+1], P[3*v+2]];
    const seen = new Set();
    for (let face = 0; face < F.length / 3; face++) {
      const [a, b, c] = [F[3*face], F[3*face+1], F[3*face+2]].map(corner);
      const u = minus(b, a), w = minus(c, a);
      const normal = [u[1]*w[2] - u[2]*w[1], u[2]*w[0] - u[0]*w[2], u[0]*w[1] - u[1]*w[0]];
      const size = Math.hypot(...normal);
      if (size < 1e-6) continue;
      const out = normal.map(n => n / size), centre = a.map((value, axis) => (value + b[axis] + c[axis]) / 3);
      // A short ray from a hair outside the face straight into it. The hair is thin: tusks and
      // horns are pushed into the body, so a thicker one can start above the skin that covers them.
      const origin = centre.map((value, axis) => value + 0.0002 * out[axis]);
      assert.equal(pickBodyPart(body, origin, out.map(n => -n)), body.facePart[face], `face ${face}`);
      seen.add(body.facePart[face]);
    }
    assert.deepEqual([...seen].sort(), parts.filter(part => part !== 'body').sort());
    // Empty space beside the body, and a ray that leaves it, pick nothing.
    assert.equal(pickBodyPart(body, [500, 0, 2 * body.height], [-1, 0, 0]), null);
    assert.equal(pickBodyPart(body, [500, 0, 0.5 * body.height], [1, 0, 0]), null);
    // A surface seen from its inside is not a hit: from the middle of the trunk, looking out, nothing.
    const { hipMid, shoulderMid } = body.joints;
    assert.equal(pickBodyPart(body, hipMid.map((value, axis) => (value + shoulderMid[axis]) / 2), [1, 0, 0]), null);
    // From far in front at head height the head is hit before anything behind it.
    const head = body.joints.headPivot;
    const front = [[500, 0, head[2] + 0.25 * mold.params.headHeight], [-1, 0, 0]];
    assert.equal(pickBodyPart(body, ...front), 'face');
    // Without its detailed face the head is one part again, with no face to pick, outline or drag.
    const simple = buildBody(normalizeRecipe({ ...recipeOf(mold), params: { ...mold.params, face: 0 } }));
    assert.equal(pickBodyPart(simple, ...front), 'head');
    assert.ok(!simple.facePart.includes('face'));
    assert.deepEqual(partOutline(simple, 'face'), []);
    assert.deepEqual(bodyHandles(simple, 'face'), []);
  });

  test(`${mold.name} ×${4**level}: every part has a closed outline on the body's surface`, () => {
    const body = buildBody(recipeOf(mold));
    for (const part of parts.filter(part => part !== 'body')) {
      const loops = partOutline(body, part);
      assert.ok(loops.length, part);
      for (const loop of loops) {
        assert.ok(loop.length >= 4, part);
        assert.deepEqual(loop.at(-1), loop[0], `${part} loop closes`);
        for (const point of loop) assert.ok(point.every(Number.isFinite), part);
      }
    }
    assert.deepEqual(partOutline(body, 'body'), []);
  });
}
