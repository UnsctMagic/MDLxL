import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { sampleNodeMatrices } from '../src/animation.js';
import { buildTransfer, defaultTransferPart, transferRig } from '../src/anim-transfer.js';
import { buildTune } from '../src/anim-tune.js';
import { motionFootfalls, motionRig } from '../src/motion-rig.js';
import {
  fixturePath, limbEnd, loadTuneModel, rotationOf, skipWithoutModels, testModel,
  tipLocal, tuneSamples, tuneSequence,
} from './helpers/tune-samples.js';

const real = skipWithoutModels(test);
const footman = () => loadTuneModel(fixturePath('transfer-footman'));
const radians = degrees => degrees * Math.PI / 180;
const degrees = radians => radians * 180 / Math.PI;
const actor = 'both';
const up = new Vector3(0, 0, 1);
const sameAngle = (left, right) => left.clone().normalize().angleTo(right.clone().normalize());
const lowHigh = values => [Math.min(...values), Math.max(...values)];
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const build = (model, sequence, parts) => buildTune(model, sequence, { sequence, actor, parts, on: {} });
const baseBuild = (model, sequence) => buildTransfer(model, new Map(), { base: { sequence, actor }, parts: {} });

function referenceFor(model, rig) {
  return sampleNodeMatrices(model, rig.reference.frame, rig.reference.sequence);
}

function raiseAxis(samples, ref, rig, part) {
  const facing = new Vector3(...rig.facing);
  const left = up.clone().cross(facing).normalize();
  const line = (part.tip || samples.pivot(ref, part.marker)).clone().sub(samples.pivot(ref, part.joints[0]));
  const flat = line.clone().setZ(0);
  const bearing = flat.length() < line.length() * Math.sin(radians(15)) || flat.lengthSq() < 1e-12
    ? part.side === 'R' ? left.negate() : part.side === 'L' ? left : facing
    : flat.normalize();
  return bearing.cross(up).normalize();
}

function checkOutside(samples, affected, original, tuned, built, time, index) {
  for (const id of samples.ids) {
    if (affected.includes(id)) continue;
    const before = samples.localAt(id, time), after = samples.localAt(id, time, built, index);
    assert.ok(sameAngle(before.r, after.r) <= 1e-4, 'outside local rotation changed at ' + time + ': ' + samples.byId.get(id).Name);
    assert.ok(before.t.distanceTo(after.t) <= 1e-4, 'outside local translation changed at ' + time);
    // Descendants carry the limb rotation and retain their original local transforms.
    let parent = samples.byId.get(id)?.Parent;
    const lineage = new Set([id]);
    while (samples.byId.has(parent) && !affected.includes(parent) && !lineage.has(parent)) {
      lineage.add(parent);
      parent = samples.byId.get(parent).Parent;
    }
    if (!affected.includes(parent)) {
      assert.ok(samples.pivot(original, id).distanceTo(samples.pivot(tuned, id)) <= 1e-4,
        'unrelated pivot changed at ' + time + ': ' + samples.byId.get(id).Name);
    }
  }
}

real('Tune empty edits leave no driven tracks and retain the Retarget dense clock', () => {
  const model = footman(), sequence = tuneSequence(model, 'Attack - 1');
  const actual = build(model, sequence, {}), expected = baseBuild(model, sequence);
  assert.deepEqual(actual.driven, []);
  assert.equal(actual.tracks.size, 0);
  assert.equal(actual.length, expected.length);
  assert.deepEqual(actual.times, expected.times);
});

real('Tune Raise 30 rotates the Footman right arm endpoint rigidly in its anchor frame', () => {
  const model = footman(), sequence = tuneSequence(model, 'Attack - 1');
  const rig = transferRig(model, { sequence, actor }), part = rig.parts.armR;
  const samples = tuneSamples(model, sequence), ref = referenceFor(model, rig);
  const tip = tipLocal(part, ref), shoulder = part.joints[0];
  const offset = new Quaternion().setFromAxisAngle(raiseAxis(samples, ref, rig, part), radians(30));
  const built = build(model, sequence, { [part.key]: { offset: [30, 0, 0] } });
  assert.deepEqual(built.times, baseBuild(model, sequence).times);
  built.times.forEach((time, index) => {
    const original = samples.matrices(time), tuned = samples.matrices(time, built, index);
    const anchorInverse = rotationOf(ref.get(part.anchor)).multiply(rotationOf(original.get(part.anchor)).invert());
    const before = limbEnd(samples, original, part, tip).sub(samples.pivot(original, shoulder)).applyQuaternion(anchorInverse);
    const after = limbEnd(samples, tuned, part, tip).sub(samples.pivot(tuned, shoulder)).applyQuaternion(anchorInverse);
    const error = before.applyQuaternion(offset).distanceTo(after);
    assert.ok(error < 1e-4 * part.length, 'endpoint error at ' + time + ' ms: ' + error);
    checkOutside(samples, part.joints, original, tuned, built, time, index);
  });
});

real('Tune Motion 0 holds and Motion 2 doubles deviation from the Footman arm mean', () => {
  const model = footman(), sequence = tuneSequence(model, 'Attack - 1');
  const part = transferRig(model, { sequence, actor }).parts.armR, samples = tuneSamples(model, sequence);
  const held = build(model, sequence, { [part.key]: { motion: 0 } });
  const doubled = build(model, sequence, { [part.key]: { motion: 2 } });
  assert.deepEqual(held.times, baseBuild(model, sequence).times);
  assert.deepEqual(held.times, doubled.times);
  for (const id of part.joints) {
    const authored = held.times.map(time => samples.localAt(id, time).r.clone().normalize());
    const sum = [0, 0, 0, 0];
    for (const rotation of authored) {
      const sign = Math.sign(rotation.dot(authored[0])) || 1;
      rotation.toArray().forEach((value, i) => { sum[i] += value * sign; });
    }
    const average = new Quaternion(...sum).normalize();
    held.times.forEach((time, i) => {
      const still = sameAngle(samples.localAt(id, time, held, i).r, average);
      assert.ok(still <= 1e-4, 'Motion 0 angle error ' + still + ' at ' + time);
      const actual = sameAngle(samples.localAt(id, time, doubled, i).r, average);
      const expected = 2 * sameAngle(authored[i], average);
      assert.ok(Math.abs(actual - expected) <= 1e-3, 'Motion 2 expected ' + expected + ', got ' + actual + ' at ' + time);
    });
  }
});

function bendPoints(samples, matrices, part, tip) {
  const [first, joint] = part.joints.map(id => samples.pivot(matrices, id));
  const end = limbEnd(samples, matrices, part, tip);
  return [joint.clone().sub(first), end.sub(joint)];
}

for (const [partKey, title] of [['armR', 'Attack - 1'], ['armL', 'Attack - 1'], ['legR', 'Walk']]) {
  real('Tune Bend +30 folds Footman ' + partKey + ' about the same local hinge', t => {
    const model = footman(), sequence = tuneSequence(model, title);
    const rig = transferRig(model, { sequence, actor }), part = rig.parts[partKey];
    const samples = tuneSamples(model, sequence), ref = referenceFor(model, rig), tip = tipLocal(part, ref);
    const [first, joint] = part.joints;
    const [refU, refV] = bendPoints(samples, ref, part, tip);
    const axis = refU.angleTo(refV) < radians(5)
      ? raiseAxis(samples, ref, rig, part)
      : refU.clone().cross(refV).normalize();
    const localHinge = axis.transformDirection(ref.get(joint).clone().invert());
    const bend = new Quaternion().setFromAxisAngle(localHinge, radians(30));
    const refSamples = tuneSamples(model, rig.reference.sequence);
    const refTime = rig.reference.frame - refSamples.interval[0];
    const atRef = build(model, rig.reference.sequence, { [partKey]: { bend: [30], plant: false } });
    const refIndex = atRef.times.indexOf(refTime);
    assert.ok(refIndex >= 0, 'reference is an existing dense sample');
    const [actualRefU, actualRefV] = bendPoints(refSamples, refSamples.matrices(refTime, atRef, refIndex), part, tip);
    const refDelta = degrees(actualRefU.angleTo(actualRefV) - refU.angleTo(refV));

    const built = build(model, sequence, { [partKey]: { bend: [30], plant: false } });
    assert.deepEqual(built.times, baseBuild(model, sequence).times);
    const perSample = built.times.map((time, index) => {
      const before = samples.matrices(time), after = samples.matrices(time, built, index);
      const [u, v] = bendPoints(samples, before, part, tip), [u2, v2] = bendPoints(samples, after, part, tip);
      return { before, after, time, index, growth: degrees(u2.angleTo(v2) - u.angleTo(v)), lengthDelta: Math.abs(v2.length() - v.length()) };
    });
    const [min, max] = lowHigh(perSample.map(sample => sample.growth));
    t.diagnostic(partKey + ' reference growth ' + refDelta + ' deg; dense min/max ' + min + '/' + max + ' deg');
    assert.ok(Math.abs(refDelta - 30) <= 0.01, 'reference growth ' + refDelta + ' degrees');
    assert.ok(min > 0 && max <= 30.5, 'bounds ' + min + '–' + max + ' degrees');
    for (const { before, after, time, index, lengthDelta } of perSample) {
      const expected = samples.localAt(joint, time).r.multiply(bend);
      assert.ok(sameAngle(samples.localAt(joint, time, built, index).r, expected) <= 1e-4, 'local hinge at ' + time);
      assert.ok(samples.pivot(before, first).distanceTo(samples.pivot(after, first)) <= 1e-4, 'first position at ' + time);
      assert.ok(sameAngle(rotationOf(before.get(first)), rotationOf(after.get(first))) <= 1e-4, 'first rotation at ' + time);
      assert.ok(lengthDelta <= 1e-4 * part.length, 'terminal segment length at ' + time);
      checkOutside(samples, part.joints, before, after, built, time, index);
    }
  });
}

real('Tune planted Footman feet drift less when Hips Lean rotates during Walk', t => {
  const model = footman(), sequence = tuneSequence(model, 'Walk'), samples = tuneSamples(model, sequence);
  const rig = transferRig(model, { sequence, actor }), feet = motionRig(model, sequence);
  const legs = Object.values(rig.parts).filter(part => part.limbKind === 'leg');
  const withPlant = plant => build(model, sequence, {
    hips: { offset: [20, 0, 0] }, ...Object.fromEntries(legs.map(part => [part.key, { plant }])),
  });
  const off = withPlant(false), on = withPlant(true);
  assert.deepEqual(on.times, off.times);
  const footfallSamples = feet.feet.flatMap(id =>
    motionFootfalls(model, sequence, { ...feet, feet: [id] }).map(frame => ({ id, time: frame - samples.interval[0] })));
  assert.ok(footfallSamples.length > 0, 'Walk must provide per-foot touchdown samples');
  const paired = footfallSamples.map(({ id, time }) => {
    const index = on.times.indexOf(time);
    assert.ok(index >= 0, 'no dense sample for plant at ' + time);
    const before = samples.pivot(samples.matrices(time), id);
    return [on, off].map(built => samples.pivot(samples.matrices(time, built, index), id).distanceTo(before));
  });
  const onMean = mean(paired.map(([value]) => value)), offMean = mean(paired.map(([, value]) => value));
  t.diagnostic('mean foot drift (model units), plant on ' + onMean + ', plant off ' + offMean);
  assert.ok(onMean < offMean, 'planting should reduce drift');
});

real('Tune Hips Lean preserves the Footman looping seam', () => {
  const model = footman(), sequence = tuneSequence(model, 'Walk'), samples = tuneSamples(model, sequence);
  const built = build(model, sequence, { hips: { offset: [20, 0, 0] } });
  const head = samples.matrices(built.times[0], built, 0);
  const tail = samples.matrices(built.times.at(-1), built, built.times.length - 1);
  assert.ok(built.driven.length > 0);
  for (const id of samples.ids) {
    assert.ok(samples.pivot(head, id).distanceTo(samples.pivot(tail, id)) <= 1e-4, 'seam position for ' + samples.byId.get(id).Name);
    assert.ok(sameAngle(rotationOf(head.get(id)), rotationOf(tail.get(id))) <= 1e-4, 'seam rotation for ' + samples.byId.get(id).Name);
  }
});

real('Tune Tauren-from-Kroxigor matches Retarget offhand grip after Raise 20', t => {
  const model = loadTuneModel(testModel('anim-xfer/08-Tauren-from-Kroxigor.mdx'));
  const sequence = tuneSequence(model, 'Attack - 1');
  const rig = transferRig(model, { sequence, actor });
  const part = Object.values(rig.parts).find(part => part.weapon?.grip && rig.parts[part.weapon.grip.arm]);
  assert.ok(part, 'Retarget grip detection did not identify a two-handed attack');
  const other = rig.parts[part.weapon.grip.arm];
  const offset = [20, 0, 0];
  const built = build(model, sequence, { [part.key]: { offset } });
  const samples = tuneSamples(model, sequence);
  const retarget = buildTransfer(model, new Map([['self', model]]), {
    base: { sequence, actor }, length: samples.interval[1] - samples.interval[0],
    sources: { self: { mirror: false } },
    parts: { [part.key]: { ...defaultTransferPart(rig, part.key), source: 'self', sequence,
      from: part.key, offset, grip: true, aim: 0, clear: false, blend: 0 } },
  });
  assert.deepEqual(built.times, retarget.times);
  const distances = built.times.map((time, index) => {
    const world = samples.matrices(time, built, index), marker = world.get(part.marker);
    const expected = samples.matrices(time, retarget, index);
    const grip = new Vector3(...part.weapon.grip.point).applyMatrix4(marker);
    const shaft = new Vector3(...part.weapon.tip).applyMatrix4(marker).sub(new Vector3(...part.weapon.butt).applyMatrix4(marker)).normalize();
    const hand = samples.pivot(world, other.marker);
    assert.ok(hand.distanceTo(samples.pivot(expected, other.marker)) <= 1e-4, 'Retarget offhand parity at ' + time + ' ms');
    const error = hand.sub(grip), along = error.dot(shaft);
    return { perpendicular: error.clone().addScaledVector(shaft, -along).length(), along: Math.abs(along), total: error.length() };
  });
  const max = field => Math.max(...distances.map(distance => distance[field]));
  t.diagnostic('Attack - 1 ' + part.key + ': max grip distance ' + max('total')
    + ', perpendicular ' + max('perpendicular') + ', along shaft ' + max('along') + ', shaft threshold ' + 0.1 * part.weapon.length);
  assert.ok(max('perpendicular') <= 1.5, 'Retarget N2 perpendicular limit');
});
