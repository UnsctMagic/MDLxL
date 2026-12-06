// XFER Tune plates (owner, 6 Dec 2026): armour pieces over an arm or leg that are rigid on their own
// keyed bone are parts of their own in Tune, and a solid piece is no longer read as part of the hips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { allNodes } from '../src/animation.js';
import { transferRig } from '../src/anim-transfer.js';
import { buildTune, tuneAim } from '../src/anim-tune.js';
import { tuneRig } from '../src/tune-plates.js';
import { otherSideKey } from '../src/tune-window.js';
import { fixturePath, loadTuneModel, skipWithoutModels, tuneSamples, tuneSequence } from './helpers/tune-samples.js';

const real = skipWithoutModels(test);
const actor = 'both';
const names = model => new Map(allNodes(model).map(node => [node.ObjectId, node.Name]));
const plates = rig => Object.values(rig.parts).filter(part => part.kind === 'plate');
const northener = () => loadTuneModel(fixturePath('tune-plates-northener'));

real('A solid hip plate is not read as part of the hips (Northener HipPlate_R/L, Graveguard Bone_HipL)', () => {
  const model = northener(), name = names(model);
  assert.deepEqual(transferRig(model, { actor }).parts.hips.joints.map(id => name.get(id)), ['Pelvis']);
  const graveguard = loadTuneModel(fixturePath('tune-plates-graveguard')), grave = names(graveguard);
  const hips = transferRig(graveguard, { actor }).parts.hips.joints.map(id => grave.get(id));
  assert.ok(!hips.includes('Bone_HipL'), hips.join(' > '));
  assert.ok(hips.includes('Bone_Pelvis'), hips.join(' > '));
});

real('Tune reads the Northener armour as plates under the limb each one covers', () => {
  const model = northener(), rig = tuneRig(model, { actor });
  const found = Object.fromEntries(plates(rig).map(part => [part.name, part.limb]));
  assert.deepEqual(found, {
    ShoulderGuard_L: 'armL', ShoulderGuard_R: 'armR',
    HipPlate_L: 'legL', Skirt_Front_L: 'legL', Skirt_Side_L: 'legL', Skirt_Flap: found.Skirt_Flap,
    HipPlate_R: 'legR', Skirt_Front_R: 'legR', Skirt_Side_R: 'legR',
  });
  assert.match(found.Skirt_Flap, /^leg[LR]$/);
  // Retarget and Transplant read the rig without plates.
  assert.equal(Object.values(transferRig(model, { actor }).parts).filter(part => part.kind === 'plate').length, 0);
  // Every left plate's other side is its mirror image on the right (Copy to the other side).
  for (const part of plates(rig).filter(part => /_L$/.test(part.name))) {
    assert.equal(rig.parts[otherSideKey(part.key)]?.name, part.name.replace(/_L$/, '_R'), part.key);
  }
});

real('Chaos warriors have plates; a chaos knight glues its plates to the arm and has none', () => {
  const warrior = loadTuneModel(fixturePath('glow-dual-weapon'));
  const found = plates(tuneRig(warrior, { actor })).map(part => part.name);
  assert.ok(found.includes('Pauldron_L') && found.includes('Pauldron_R'), found.join(', '));
  const knight = loadTuneModel(fixturePath('slaanesh-champion'));
  assert.deepEqual(plates(tuneRig(knight, { actor })), []);
});

// The plate as the tuned animation moves it at the built sample nearest `time`: its pivot and its middle.
function plateAt(model, sequence, built, part, time) {
  const k = built.times.reduce((best, t, i) => Math.abs(t - time) < Math.abs(built.times[best] - time) ? i : best, 0);
  const samples = tuneSamples(model, sequence), matrices = samples.matrices(built.times[k], built, k);
  return { pivot: samples.pivot(matrices, part.marker), middle: new Vector3().fromArray(part.middle).applyMatrix4(matrices.get(part.marker)) };
}

function plateScenario(name) {
  const model = northener(), sequence = tuneSequence(model, 'Attack - 1');
  const rig = tuneRig(model, { sequence, actor }), part = plates(rig).find(item => item.name === name);
  const tune = { sequence, actor, parts: {}, sources: {} };
  const with_ = edit => ({ ...tune, parts: { [part.key]: edit } });
  return { model, sequence, part, tune, with_ };
}

real('Raise turns only the plate, by the amount set', () => {
  const { model, sequence, part, tune, with_ } = plateScenario('ShoulderGuard_L');
  const plain = buildTune(model, sequence, tune), raised = buildTune(model, sequence, with_({ offset: [20, 0, 0] }));
  assert.deepEqual(raised.driven, [part.marker], 'only the plate bone is rewritten');
  for (const time of [0, 300, 600]) {
    const a = plateAt(model, sequence, plain, part, time), b = plateAt(model, sequence, raised, part, time);
    assert.ok(a.pivot.distanceTo(b.pivot) < 1e-4, 'the plate turns about its own pivot at ' + time);
    const angle = a.middle.clone().sub(a.pivot).angleTo(b.middle.clone().sub(b.pivot)) * 180 / Math.PI;
    assert.ok(angle > 12 && angle < 20.01, `turned ${angle.toFixed(2)} degrees at ${time}`);
  }
});

real('Motion 0% holds the plate still against what it hangs from', () => {
  const { model, sequence, part, with_ } = plateScenario('HipPlate_R');
  const built = buildTune(model, sequence, with_({ motion: 0 })), values = built.tracks.get(part.marker).Rotation;
  for (let k = 4; k < values.length; k += 4) assert.ok(Math.abs(values[k] * values[0] + values[k + 1] * values[1] + values[k + 2] * values[2] + values[k + 3] * values[3]) > 1 - 1e-6, 'one rotation at sample ' + k / 4);
});

for (const scope of ['whole', 'moment']) {
  real(`Dragging a plate's dot (${scope === 'whole' ? 'Whole movement' : 'This moment'}) points the plate at the mouse`, () => {
    const { model, sequence, part, tune, with_ } = plateScenario('ShoulderGuard_R'), time = 400, sources = new Map();
    const before = plateAt(model, sequence, buildTune(model, sequence, tune), part, time);
    const goal = before.middle.clone().add(new Vector3(0, -4, 6));
    const result = tuneAim(model, sources, tune, part.key, time, goal.toArray(), { scope });
    const edit = scope === 'whole' ? { offset: result.offset } : { fixes: [result.fix] };
    const after = plateAt(model, sequence, buildTune(model, sequence, with_(edit)), part, time);
    const miss = after.middle.clone().sub(after.pivot).angleTo(goal.clone().sub(after.pivot)) * 180 / Math.PI;
    assert.ok(miss < 1, `plate points ${miss.toFixed(2)} degrees off the mouse`);
    if (scope === 'moment') {
      const far = time + result.fix.width + 50;
      const plain = plateAt(model, sequence, buildTune(model, sequence, tune), part, far), fixed = plateAt(model, sequence, buildTune(model, sequence, with_(edit)), part, far);
      assert.ok(plain.middle.distanceTo(fixed.middle) < 1e-3, 'outside its band the moment fix changes nothing');
    }
  });
}
