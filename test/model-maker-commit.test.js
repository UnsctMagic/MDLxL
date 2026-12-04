import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody } from '../src/model-maker-body.js';
import { bodyToModel } from '../src/model-maker-commit.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { validateModel } from '../src/editor-document.js';
import { FORGE_ITEM_KEY, NO_MATERIAL, forgeSaveBlock } from '../src/forge-clay.js';
import { generateCompatibleMdx, parseCompatibleMdx } from '../src/mdx-compatibility.js';
import { suggestPoseRig } from '../src/pose-ik.js';
import { transferRig } from '../src/anim-transfer.js';
import { transplantSkeleton } from '../src/skeleton-transplant.js';
import fs from 'node:fs';
import { createRequire } from 'node:module';

import { makeBody } from '../src/model-maker-make.js';
import { normalizeRecipe } from '../src/model-maker-recipe.js';

test('Create preserves a locally refined chest and validates it', () => {
  const recipe = normalizeRecipe({ ...BODY_MOLDS[2], polygons: { chest: 2 } });
  const body = makeBody(recipe), geoset = bodyToModel(body).Geosets[0];
  assert.ok(body.counts.triangles > buildBody(recipe).counts.triangles);
  assert.deepEqual(geoset.Faces,body.faces);
  assert.deepEqual(geoset.Vertices,body.positions);
  assert.deepEqual(validateModel(bodyToModel(body)).filter(d => d.severity === 'error'), []);
});

const boneNames = [
  'Root', 'Pelvis', 'Chest', 'Head',
  'Arm1_L', 'Arm2_L', 'Hand_L', 'Arm1_R', 'Arm2_R', 'Hand_R',
  'Leg1_L', 'Leg2_L', 'Foot_L', 'Leg1_R', 'Leg2_R', 'Foot_R',
];

function verifySkeleton(model, joints) {
  const spine = t => Array.from(joints.hipMid, (value, axis) => value + t * (joints.shoulderMid[axis] - value));
  const table = [
    [null, joints.hipMid], ['Root', spine(0.10)], ['Root', spine(0.55)], ['Chest', joints.headPivot],
    ['Chest', joints.shoulderL], ['Arm1_L', joints.elbowL], ['Arm2_L', joints.wristL],
    ['Chest', joints.shoulderR], ['Arm1_R', joints.elbowR], ['Arm2_R', joints.wristR],
    ['Pelvis', joints.hipL], ['Leg1_L', joints.kneeL], ['Leg2_L', joints.ankleL],
    ['Pelvis', joints.hipR], ['Leg1_R', joints.kneeR], ['Leg2_R', joints.ankleR],
  ];
  assert.deepEqual(model.Bones.map(bone => bone.Name), boneNames.map(name => `Bone_${name}`));
  for (const [index, bone] of model.Bones.entries()) {
    const [parent, pivot] = table[index];
    if (parent) {
      assert.equal(bone.Parent, model.Bones[boneNames.indexOf(parent)].ObjectId, bone.Name);
    } else {
      assert.ok(bone.Parent == null || bone.Parent === -1, bone.Name);
    }
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(Math.abs(bone.PivotPoint[axis] - pivot[axis]) <= 1e-5,
        `${bone.Name} axis ${axis}: actual ${bone.PivotPoint[axis]}, expected ${pivot[axis]}`);
    }
  }
  for (const collection of ['Helpers', 'Attachments', 'CollisionShapes']) {
    assert.equal(model[collection]?.length ?? 0, 0, collection);
  }
  // One still Stand animation: Transplant pairs two bodies through their Stand animations.
  assert.deepEqual(model.Sequences.map(sequence => [sequence.Name, ...sequence.Interval]), [['Stand', 0, 1000]]);
}

// Which bones carry each ring, stated here on its own: the trunk rings by column, the limbs by ring.
function expectedBindings(body, trunk) {
  const bindings = [];
  const set = (vertices, ...bones) => {
    for (const v of vertices) bindings[v] = bones.map(name => `Bone_${name}`).sort();
  };
  const { rings } = body, threeWay = ['Pelvis', 'Leg1_L', 'Leg1_R'];
  ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'H1', 'H2', 'H3', 'H4'].forEach((name, ring) => {
    // The detailed head is its own set of rings, all on the head bone.
    if (ring > 7 && rings.F0) return;
    rings[name].forEach((v, column) => {
      const centre = column === 0 || column === trunk / 2;
      const side = column < trunk / 2 ? 'L' : 'R';
      if (ring === 0) set([v], ...(centre ? threeWay : ['Pelvis', `Leg1_${side}`]));
      else if (ring === 1) set([v], 'Pelvis');
      else if (ring === 2) set([v], 'Pelvis', 'Chest');
      else if (ring === 3 || (ring < 6 && centre)) set([v], 'Chest');
      else if (ring < 6) set([v], 'Chest', `Arm1_${side}`);
      else if (ring === 6) set([v], 'Chest', 'Head');
      else set([v], 'Head');
    });
  });
  for (const name of Object.keys(rings).filter(name => /^F\d$/.test(name))) set(rings[name], 'Head');
  for (const name of ['TB', 'bustL', 'bustR', 'bustTipL', 'bustTipR']) if (rings[name]) set(rings[name], 'Chest');
  set([body.crown], 'Head');
  set([body.crotch], ...threeWay);
  for (const side of ['L', 'R']) {
    const upper = `Arm1_${side}`, lower = `Arm2_${side}`, hand = `Hand_${side}`;
    set([...rings['A1' + side], ...rings['A2' + side]], upper);
    set(rings['A3' + side], upper, lower);
    set(rings['A4' + side], lower);
    set(rings['A5' + side], lower, hand);
    for (const name of ['Hd1', 'Hd2', 'handTip']) set(rings[name + side], hand);
    for (const name of ['thumbBase','thumbMiddle','thumbTip']) assert.equal(rings[name+side],undefined);
    const thigh = `Leg1_${side}`, shin = `Leg2_${side}`, foot = `Foot_${side}`;
    set(rings['L1' + side], thigh);
    set(rings['L2' + side], thigh, shin);
    set(rings['L3' + side], shin);
    set(rings['L4' + side], shin, foot);
    for (const name of ['Ft1', 'Ft2', 'sole']) set(rings[name + side], foot);
    for (const name of ['ear', 'tusk0', 'tusk1', 'tuskTip', 'horn0', 'horn1', 'horn2', 'hornTip']) {
      if (rings[name + side]) set(rings[name + side], 'Head');
    }
  }
  if (rings.tail0) {
    set(rings.tail0, 'Pelvis');
    set(rings.tail1, 'Tail1');
    set([...rings.tail2, ...rings.tailTip], 'Tail2');
  }
  assert.equal(bindings.filter(Boolean).length, body.counts.vertices, 'every vertex has a stated binding');
  return bindings;
}

function readBindings(geoset, bones, expected) {
  const namesById = new Map(bones.map(bone => [bone.ObjectId, bone.Name]));
  const groups = geoset.Groups.map(group => Array.from(group, id => {
    assert.ok(namesById.has(id), `group bone ID ${id} is missing`);
    return namesById.get(id);
  }).sort());
  assert.equal(new Set(groups.map(group => group.join(','))).size, groups.length, 'distinct matrix groups');
  assert.equal(groups.length, new Set(expected.map(group => group.join(','))).size, 'only expected groups');
  assert.equal(geoset.VertexGroup.length, expected.length);
  for (const [index, group] of geoset.VertexGroup.entries()) {
    assert.deepEqual(groups[group], expected[index], `binding at vertex ${index}`);
  }
}

for (const [detail, trunk] of [['low', 6], ['medium', 8], ['high', 10]]) {
  for (const version of [800, 1000]) {
    test(`${detail} MDX${version}: bone pivots, each vertex binding, clay save block and raw MDX reopen`, () => {
      const { name, params } = BODY_MOLDS[0];
      const body = buildBody({ name, params, detail, scale: 1 });
      const expected = expectedBindings(body, trunk);
      const model = bodyToModel(body, { version, name: 'Human body' });
      assert.equal(model.Version, version);
      assert.equal(model.Info.Name, 'Human body');
      assert.deepEqual(validateModel(model).filter(entry => entry.severity === 'error'), []);
      assert.equal(model.Geosets.length, 1);
      const geoset = model.Geosets[0];
      assert.deepEqual(geoset.Vertices, body.positions);
      assert.deepEqual(geoset.Normals, body.normals);
      assert.deepEqual(geoset.TVertices[0], body.uvs);
      assert.deepEqual(geoset.Faces, body.faces);
      assert.equal(geoset.MaterialID, NO_MATERIAL);
      assert.ok(geoset[FORGE_ITEM_KEY]);
      assert.equal(model.Materials.length, 0);
      assert.equal(model.Textures.length, 0);
      assert.ok(forgeSaveBlock(model).includes(`${geoset[FORGE_ITEM_KEY]} (geoset 1)`));
      verifySkeleton(model, body.joints);
      readBindings(geoset, model.Bones, expected);
      readBindings({ Groups: body.groups, VertexGroup: body.vertexGroup },
        boneNames.map((name, ObjectId) => ({ Name: `Bone_${name}`, ObjectId })), expected);

      // Exercise the file bytes below the save gate, which is covered above.
      const bytes = generateCompatibleMdx(model);
      assert.equal(Buffer.from(bytes).subarray(0, 4).toString('ascii'), 'MDLX');
      const reopened = parseCompatibleMdx(bytes);
      assert.equal(reopened.Version, version);
      assert.equal(reopened.Geosets.length, 1);
      const readGeoset = reopened.Geosets[0];
      assert.deepEqual(readGeoset.Vertices, geoset.Vertices);
      assert.deepEqual(readGeoset.Faces, geoset.Faces);
      assert.deepEqual(readGeoset.Groups, geoset.Groups);
      assert.deepEqual(readGeoset.VertexGroup, geoset.VertexGroup);
      verifySkeleton(reopened, body.joints);
      readBindings(readGeoset, reopened.Bones, expected);
    });
  }
}

for (const { name, params } of BODY_MOLDS) {
  test(`${name}: the existing POSE and transfer recognizers read the unanimated body`, () => {
    const model = bodyToModel(buildBody({ name, params, detail: 'medium', scale: 1 }), { version: 800, name });
    const rig = suggestPoseRig(model, 0);
    assert.equal(rig.chains.filter(chain => chain.kind === 'arm').length, 2);
    assert.equal(rig.chains.filter(chain => chain.kind === 'leg').length, 2);
    assert.ok(model.Bones.some(bone => bone.ObjectId === rig.body), `body joint ID ${rig.body}`);
    const transfer = transferRig(model);
    assert.equal(transfer.ok, true, JSON.stringify(transfer));
  });
}

test('Tauren: ears, horns and tail ride the head and two tail bones under the pelvis', () => {
  const { name, params } = BODY_MOLDS.find(mold => mold.name === 'Tauren');
  const body = buildBody({ name, params, detail: 'medium', scale: 1 });
  const model = bodyToModel(body, { version: 800, name });
  assert.deepEqual(validateModel(model).filter(entry => entry.severity === 'error'), []);
  assert.deepEqual(model.Bones.map(bone => bone.Name), [...boneNames, 'Tail1', 'Tail2'].map(bone => `Bone_${bone}`));
  const id = bone => model.Bones.find(node => node.Name === `Bone_${bone}`).ObjectId;
  assert.equal(model.Bones.at(-2).Parent, id('Pelvis'));
  assert.equal(model.Bones.at(-1).Parent, id('Tail1'));
  readBindings(model.Geosets[0], model.Bones, expectedBindings(body, 8));
});

// The owner's report on the first build: "anims dont transplant". A made body had no animation, so
// Transplant could not pair it with the donor and every part stood still ("0% of the body follows").
{
  const { fixturePath } = createRequire(import.meta.url)('./helpers/fixtures.cjs');
  const donorPath = fixturePath('transfer-footman');
  const skip = donorPath && fs.existsSync(donorPath) ? false : 'private test model not on this machine: transfer-footman';
  for (const { name, params } of BODY_MOLDS) {
    test(`${name}: Transplant gives the made body the Footman's animations, every part following`, { skip }, () => {
      const bytes = fs.readFileSync(donorPath);
      const donor = parseCompatibleMdx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      const own = bodyToModel(buildBody({ name, params, detail: 'medium', scale: 1 }), { version: 800, name });
      const { model, report } = transplantSkeleton(own, donor, {});
      // The Footman has no tail: a tail rides the hips, which is the right answer for it.
      assert.deepEqual(report.still.filter(part => part !== 'tail'), [], report.reasons.join(' '));
      assert.ok(report.follows >= 0.95, report.reasons.join(' '));
      assert.equal(report.fit, 'good', report.reasons.join(' '));
      assert.equal(model.Sequences.length, donor.Sequences.length);
      assert.deepEqual(validateModel(model).filter(entry => entry.severity === 'error'), []);
    });
  }
}
