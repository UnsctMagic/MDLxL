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
  for (const collection of ['Helpers', 'Attachments', 'CollisionShapes', 'Sequences']) {
    assert.equal(model[collection]?.length ?? 0, 0, collection);
  }
}

function expectedBindings(trunk, arm, leg) {
  const bindings = [];
  const append = (count, ...bones) => {
    for (let i = 0; i < count; i++) bindings.push(bones.map(name => `Bone_${name}`).sort());
  };
  const threeWay = ['Pelvis', 'Leg1_L', 'Leg1_R'];
  for (let ring = 0; ring < 11; ring++) {
    for (let column = 0; column < trunk; column++) {
      const centre = column === 0 || column === trunk / 2;
      const side = column < trunk / 2 ? 'L' : 'R';
      if (ring === 0) append(1, ...(centre ? threeWay : ['Pelvis', `Leg1_${side}`]));
      else if (ring === 1) append(1, 'Pelvis', 'Chest');
      else if (ring === 2 || (ring < 5 && centre)) append(1, 'Chest');
      else if (ring < 5) append(1, 'Chest', `Arm1_${side}`);
      else if (ring === 5) append(1, 'Chest', 'Head');
      else append(1, 'Head');
    }
  }
  append(1, 'Head');
  append(1, ...threeWay);
  for (const side of ['L', 'R']) {
    const first = `Arm1_${side}`, second = `Arm2_${side}`, hand = `Hand_${side}`;
    append(arm, first);
    append(arm, first, second);
    append(arm, second);
    append(arm, second, hand);
    append(2 * arm + 8, hand);
  }
  for (const side of ['L', 'R']) {
    const first = `Leg1_${side}`, second = `Leg2_${side}`, foot = `Foot_${side}`;
    append(leg, first);
    append(leg, first, second);
    append(leg, second);
    append(leg, second, foot);
    append(2 * leg + 1, foot);
  }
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

for (const [detail, trunk, arm, leg] of [['low', 6, 4, 5], ['medium', 8, 6, 6], ['high', 10, 8, 7]]) {
  for (const version of [800, 1000]) {
    const expected = expectedBindings(trunk, arm, leg);
    test(`${detail} MDX${version}: bone pivots, each vertex binding, clay save block and raw MDX reopen`, () => {
      const { name, params } = BODY_MOLDS[0];
      const body = buildBody({ name, params, detail, scale: 1 });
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
