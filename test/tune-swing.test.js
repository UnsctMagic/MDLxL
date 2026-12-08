import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Vector3 } from 'three';
import { allNodes } from '../src/animation.js';
import { transferSample } from '../src/anim-transfer.js';
import { applyTune, buildTune } from '../src/anim-tune.js';
import { tuneHasEdits } from '../src/tune-window.js';
import { canSwing, chainAbove, deepestBone, swingBase, swingBaseModel, swingDots, swingKeysPrint } from '../src/tune-swing.js';
import { tuneRig } from '../src/tune-plates.js';
import { fixturePath, skipWithoutModels } from './helpers/tune-samples.js';

// Tune Swing (owner, 8 Dec 2026): bones marked Ball or Chain follow the animation. The owner's bad
// examples were free physics: "too uncontrollable and wild ... it will look like a mess". These
// checks measure the saved animation as the game plays it, every 1/30 s.
const real = skipWithoutModels(test);
const load = key => parseMDX(readFileSync(fixturePath(key)).buffer);
const sequenceOf = (model, name) => model.Sequences.findIndex(s => s.Name === name);
const idOf = (model, name) => allNodes(model).find(node => node.Name === name).ObjectId;
const BALLS = [1, 2, 3].map(n => `Flail_Ball${n}`);

/** The marks as the Tune window writes them: Ball and Chain with the window's defaults. */
function flailMarks(model, slack = 0.8, ball = {}) {
  const bones = {};
  for (const n of [1, 2, 3]) {
    bones[idOf(model, `Flail_Chain${n}_1`)] = { kind: 'chain', slack };
    bones[idOf(model, `Flail_Chain${n}_2`)] = { kind: 'chain', slack };
    bones[idOf(model, `Flail_Ball${n}`)] = { kind: 'ball', ...ball };
  }
  for (const name of ['Cape_1', 'Cape_2', 'Cape_3', 'Cape_4', 'BackSkirt_1', 'BackSkirt_2', 'BackSkirt_3']) bones[idOf(model, name)] = { kind: 'chain', slack: 0.5 };
  return bones;
}

/** The flail on BazokaGuy_Attack3 as the Tune window marks it (defaults). */
function attackMarks(model) {
  const bones = {};
  for (const n of [1, 2, 3]) for (const [bone, kind] of [[`Flail_Chain${n}_1`, 'chain'], [`Flail_Chain${n}_2`, 'chain'], [`Flail_Ball${n}`, 'ball']]) bones[idOf(model, bone)] = { kind };
  return bones;
}

function swingAndSave(model, name, swing) {
  const sequence = sequenceOf(model, name), tune = { sequence, actor: 'both', parts: {}, sources: {}, swing };
  assert.ok(tuneHasEdits(tune), 'marks alone make the animation saveable');
  const built = buildTune(model, sequence, tune);
  applyTune(model, sequence, built);
  return built;
}

/** Ball centres (the middle of each ball's skin) every 1/30 s of an animation. */
function ballPath(model, name) {
  const sequence = sequenceOf(model, name), [start, end] = model.Sequences[sequence].Interval;
  const centres = BALLS.map(ball => {
    const id = idOf(model, ball), sum = new Vector3();
    let count = 0;
    for (const geoset of model.Geosets) geoset.VertexGroup.forEach((group, v) => {
      if ([...geoset.Groups[group]].includes(id)) { sum.add(new Vector3(geoset.Vertices[v * 3], geoset.Vertices[v * 3 + 1], geoset.Vertices[v * 3 + 2])); count++; }
    });
    return { id, centre: sum.divideScalar(count) };
  });
  const frames = [];
  for (let t = start; t <= end; t += 1000 / 30) {
    const sample = transferSample(model, sequence, Math.round(t));
    frames.push(centres.map(({ id, centre }) => centre.clone().applyMatrix4(sample.world.get(id))));
  }
  return frames;
}

function measure(frames) {
  let closest = Infinity, fastest = 0;
  frames.forEach((balls, k) => {
    for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) closest = Math.min(closest, balls[a].distanceTo(balls[b]));
    if (k) balls.forEach((ball, i) => { fastest = Math.max(fastest, ball.distanceTo(frames[k - 1][i])); });
  });
  return { closest, fastest };
}

// Balls are 26.4 across (mean radius 13.2). At Size 100% and Overlap 10% they meet at 90% of that.
const TOUCH = 26.4 * 0.9, CLASH = { size: 1, overlap: 0.1 };

real('Swing keeps the spin controlled where the owner\'s free-physics examples ran wild', () => {
  const bad = measure(ballPath(load('tune-swing-bad'), 'Attack Walk Stand Spin'));
  assert.ok(bad.closest < TOUCH * 0.5 || bad.fastest > 100, `the bad example is caught by these checks (closest ${bad.closest.toFixed(1)}, fastest ${bad.fastest.toFixed(1)})`);

  const model = load('tune-swing-bazoka'), before = ballPath(model, 'Attack Walk Stand Spin'), handMade = measure(before);
  swingAndSave(model, 'Attack Walk Stand Spin', { amount: 1, bones: flailMarks(model, 0.8, CLASH), keepPose: false });
  const swung = ballPath(model, 'Attack Walk Stand Spin'), result = measure(swung);
  assert.ok(result.closest >= TOUCH - 1, `balls never sink in past Overlap (closest ${result.closest.toFixed(1)})`);
  assert.ok(result.fastest <= handMade.fastest * 1.35, `no ball moves much faster than the hand-made spin (${result.fastest.toFixed(1)} against ${handMade.fastest.toFixed(1)})`);
  const moved = Math.max(...swung.flatMap((balls, k) => balls.map((ball, i) => ball.distanceTo(before[k][i]))));
  assert.ok(moved > 10, 'the flail does swing away from its unanimated pose');
});

// Owner, 8 Dec, of his own saved spin (balls at most 46 per 1/30 s against the hand-made 80): "pretty good -
// so default settings should aim for results like this". Plain marks, nothing set: calmer than hand-made.
real('Swing defaults: the flail swings and stays calmer than the hand-made spin, like the owner result', () => {
  const model = load('tune-swing-bazoka'), before = ballPath(model, 'Attack Walk Stand Spin'), handMade = measure(before);
  const bones = {};
  for (const n of [1, 2, 3]) for (const [name, kind] of [[`Flail_Chain${n}_1`, 'chain'], [`Flail_Chain${n}_2`, 'chain'], [`Flail_Ball${n}`, 'ball']]) bones[idOf(model, name)] = { kind };
  // His spin's flail was not animated at all: the chain makes its own resting pose (Keep my pose off).
  swingAndSave(model, 'Attack Walk Stand Spin', { bones, keepPose: false });
  const swung = ballPath(model, 'Attack Walk Stand Spin'), result = measure(swung);
  assert.ok(result.fastest <= handMade.fastest, `no ball faster than the hand-made spin (${result.fastest.toFixed(1)} against ${handMade.fastest.toFixed(1)})`);
  const moved = Math.max(...swung.flatMap((balls, k) => balls.map((ball, i) => ball.distanceTo(before[k][i]))));
  assert.ok(moved > 20, `the flail swings away from its animated path (${moved.toFixed(1)})`);
});

real('Swing loops close and repeat: building twice gives the same keys', () => {
  const model = load('tune-swing-bazoka'), name = 'Stand Ready', sequence = sequenceOf(model, name);
  const swing = { amount: 1, bones: flailMarks(model, 0.8, CLASH), keepPose: false }, tune = { sequence, actor: 'both', parts: {}, sources: {}, swing };
  const first = buildTune(model, sequence, tune), second = buildTune(model, sequence, tune);
  for (const [id, dense] of first.tracks) assert.deepEqual([...dense.Rotation], [...second.tracks.get(id).Rotation]);
  const ball = idOf(model, 'Flail_Ball1'), track = first.tracks.get(ball).Rotation, last = track.length - 4;
  const same = Math.abs(track[0] * track[last] + track[1] * track[last + 1] + track[2] * track[last + 2] + track[3] * track[last + 3]);
  assert.ok(same > 1 - 1e-6, 'the loop ends where it starts (within 0.1°: the keys are 32-bit numbers)');
  swingAndSave(model, name, swing);
  const { closest } = measure(ballPath(model, name));
  assert.ok(closest >= TOUCH - 1, `Stand Ready balls touch but stay apart (closest ${closest.toFixed(1)})`);
});

real('Swing at 0% leaves the animation as it is, and only marked bones change', () => {
  const model = load('tune-swing-bazoka'), sequence = sequenceOf(model, 'Attack - 1');
  const still = buildTune(model, sequence, { sequence, actor: 'both', parts: {}, sources: {}, swing: { amount: 0, bones: flailMarks(model) } });
  assert.equal(still.driven.length, 0);
  const marks = flailMarks(model), swung = buildTune(model, sequence, { sequence, actor: 'both', parts: {}, sources: {}, swing: { amount: 1, bones: marks } });
  assert.ok(swung.driven.length > 0);
  for (const id of swung.driven) assert.ok(marks[id], 'only marked bones are written: ' + id);
});

real('Double-click picking: flail and cape bones can be marked, body parts and the root cannot', () => {
  const model = load('tune-swing-bazoka'), rig = tuneRig(model, { sequence: sequenceOf(model, 'Stand'), actor: 'both' });
  for (const name of ['Flail_Ball2', 'Flail_Chain1_1', 'Cape_2', 'BackSkirt_1']) assert.ok(canSwing(model, idOf(model, name), rig), name);
  for (const name of ['Pelvis', 'Hand_R', 'Torso']) assert.ok(!canSwing(model, idOf(model, name), rig), name);
  assert.equal(deepestBone(model, [idOf(model, 'Flail_Chain2_2'), idOf(model, 'Flail_Ball2')]), idOf(model, 'Flail_Ball2'));
});

real('Swing dots: one per bone that may swing, and Mark its chain finds the links a ball hangs from', () => {
  const model = load('tune-swing-bazoka'), rig = tuneRig(model, { sequence: sequenceOf(model, 'Stand'), actor: 'both' });
  const dots = swingDots(model, rig), names = dots.map(dot => allNodes(model).find(node => node.ObjectId === dot.id).Name);
  for (const name of ['Flail_Ball1', 'Flail_Chain1_1', 'Flail_Chain1_2', 'Flail_Chain3_2', 'Cape_1', 'BackSkirt_2']) assert.ok(names.includes(name), name);
  for (const name of ['Pelvis', 'Torso', 'Hand_R', 'ShoulderGuard_L']) assert.ok(!names.includes(name), name);
  // A chain link's dot sits in the middle of the link, not on a neighbour.
  const link = dots.find(dot => dot.id === idOf(model, 'Flail_Chain1_2')).point, pivots = model.PivotPoints;
  const middle = new Vector3().fromArray(pivots[idOf(model, 'Flail_Chain1_2')]).add(new Vector3().fromArray(pivots[idOf(model, 'Flail_Ball1')])).multiplyScalar(0.5);
  assert.ok(new Vector3().fromArray(link).distanceTo(middle) < 5, 'link dot near the middle of the link');
  for (const n of [1, 2, 3]) assert.deepEqual(chainAbove(model, idOf(model, `Flail_Ball${n}`), rig), [idOf(model, `Flail_Chain${n}_2`), idOf(model, `Flail_Chain${n}_1`)], `ball ${n}: its two links, not the flail head`);
});

// Owner, 8 Dec: after Save the marks vanished, so the settings looked lost and could not be saved
// again. The window now keeps them and builds from each bone's keys before the first Save.
real('After Save the marks stay: changing and saving again replaces the swing, never stacks it', () => {
  const model = load('tune-swing-bazoka'), name = 'Attack Walk Stand Spin', sequence = sequenceOf(model, name);
  const bones = flailMarks(model), ids = Object.keys(bones).map(Number);
  const tune = swing => ({ sequence, actor: 'both', parts: {}, sources: {}, swing });
  const strong = { amount: 1.5, bones }, calm = { amount: 0.5, bones };
  const fresh = load('tune-swing-bazoka');
  // The window passes keep: null until an animation has been saved with swing.
  assert.ok(buildTune(fresh, sequence, tune(calm), { keep: null }).driven.length > 0, 'builds with nothing kept');
  applyTune(fresh, sequence, buildTune(fresh, sequence, tune(calm)));
  const base = swingBase(model, strong);
  applyTune(model, sequence, buildTune(model, sequence, tune(strong)));
  const saved = swingKeysPrint(model, sequence, ids);
  assert.notEqual(saved, swingKeysPrint(fresh, sequence, ids));
  const again = buildTune(swingBaseModel(model, base), sequence, tune(calm), { keep: [...base.keys()] });
  applyTune(model, sequence, again);
  assert.equal(swingKeysPrint(model, sequence, ids), swingKeysPrint(fresh, sequence, ids), 'the second Save equals a single Save of the new marks');
  // Unmarking every bone and saving puts the animation back as it was made.
  const plain = load('tune-swing-bazoka');
  applyTune(model, sequence, buildTune(swingBaseModel(model, base), sequence, tune({ amount: 1, bones: {} }), { keep: [...base.keys()] }));
  const start = plain.Sequences[sequence].Interval[0];
  for (const id of ids) for (const t of [0, 300, 700]) {
    const a = transferSample(model, sequence, start + t).local.get(id).r, b = transferSample(plain, sequence, start + t).local.get(id).r;
    assert.ok(1 - Math.abs(a.dot(b)) < 1e-4, `bone ${id} back to its own keys at ${t}`);
  }
});

// Owner, 8 Dec, on the added Attack - 3 (play-once, like every attack): "it creates a non-seamless loop for
// the chain even though the start and end pose are the same in this loop". The game plays it again and
// again, so the swing ends exactly where it starts.
real('Keep my pose off: a play-once animation that ends in its start pose closes the loop', () => {
  const model = load('tune-swing-attack3'), name = 'Attack - 3', sequence = sequenceOf(model, name);
  assert.ok(model.Sequences[sequence].NonLooping, 'Attack - 3 is a play-once animation');
  const bones = {};
  for (const n of [1, 2, 3]) for (const [bone, kind] of [[`Flail_Chain${n}_1`, 'chain'], [`Flail_Chain${n}_2`, 'chain'], [`Flail_Ball${n}`, 'ball']]) bones[idOf(model, bone)] = { kind };
  swingAndSave(model, name, { bones, keepPose: false });
  const path = ballPath(model, name), [start, end] = model.Sequences[sequence].Interval;
  const last = transferSample(model, sequence, end).world, first = transferSample(model, sequence, start).world;
  for (const ball of BALLS) {
    const id = idOf(model, ball), a = new Vector3().setFromMatrixPosition(first.get(id)), b = new Vector3().setFromMatrixPosition(last.get(id));
    assert.ok(a.distanceTo(b) < 0.5, `${ball} ends where it starts (${a.distanceTo(b).toFixed(2)} apart)`);
  }
  const moved = Math.max(...path.map((balls, k) => balls[0].distanceTo(path[0][0])));
  assert.ok(moved > 10, 'the flail still swings in between');
  // Closed smoothly, not snapped: the steps into the end and on into the start again are ordinary steps.
  const steps = path.slice(1).map((balls, k) => Math.max(...balls.map((ball, i) => ball.distanceTo(path[k][i]))));
  const seam = Math.max(...path[0].map((ball, i) => ball.distanceTo(path.at(-1)[i]))), typical = steps.slice().sort((x, y) => x - y)[Math.floor(steps.length * 0.9)];
  assert.ok(steps.at(-1) <= typical * 1.5 && seam <= typical * 1.5, `the last step ${steps.at(-1).toFixed(1)} and the seam ${seam.toFixed(1)} against a usual ${typical.toFixed(1)}`);
});

// Owner, 8 Dec: "if i cant get it from a perfect stand ready to a perfect stand ready", then of the swing
// that did not do that: "the result before WAS GOOD ... It has to find a way to animate what it did before
// FROM the start and to the end". Keep my pose (on unless switched off), here with Stiff chain off.
real('Keep my pose: a play-once attack starts and ends on its own pose and plays the same swing between', () => {
  const plain = load('tune-swing-attack3'), keep = load('tune-swing-attack3'), off = load('tune-swing-attack3');
  const name = 'Attack - 3', sequence = sequenceOf(plain, name), [start, end] = plain.Sequences[sequence].Interval, bones = attackMarks(plain);
  swingAndSave(keep, name, { bones, stiff: false });
  swingAndSave(off, name, { bones, keepPose: false, stiff: false });
  const at = (model, ball, t) => new Vector3().setFromMatrixPosition(transferSample(model, sequence, t).world.get(idOf(model, ball)));
  for (const ball of BALLS) for (const t of [start, end]) assert.ok(at(keep, ball, t).distanceTo(at(plain, ball, t)) < 0.5, `${ball} on its own pose at ${t - start}`);
  for (const ball of BALLS) for (const f of [0.3, 0.5, 0.7]) {
    const t = Math.round(start + (end - start) * f);
    assert.ok(at(keep, ball, t).distanceTo(at(off, ball, t)) < 1, `${ball} plays the same swing at ${Math.round(f * 100)}%`);
  }
  const swung = ballPath(keep, name), made = ballPath(plain, name), handMade = measure(made);
  const most = Math.max(...swung.map((balls, k) => Math.max(...balls.map((ball, i) => ball.distanceTo(made[k][i])))));
  assert.ok(most > 60, `the swing is strong (${most.toFixed(1)} from the animated path)`);
  assert.ok(measure(swung).fastest <= handMade.fastest, `blending in and out is no faster than the animation itself (${measure(swung).fastest.toFixed(1)} against ${handMade.fastest.toFixed(1)})`);
});

// Owner, 8 Dec, on a chain keyed hanging: "If you use a SLACKED position to measure - it wont work ... the
// pose it was before was the UNANIMATED pose", "Stiff chain = geoset pose". Stiff chain (on unless
// switched off) swings from the chain without its own keys.
real('Stiff chain: the swing ignores the keys of the chain and swings as if the chain had none', () => {
  const keyed = load('tune-swing-attack3'), bare = load('tune-swing-attack3'), loose = load('tune-swing-attack3'), name = 'Attack - 3';
  for (const node of allNodes(bare)) if (/^Flail_(Chain|Ball)/.test(node.Name)) node.Rotation = null;
  const bones = attackMarks(keyed);
  swingAndSave(keyed, name, { bones, keepPose: false });
  swingAndSave(bare, name, { bones, keepPose: false, stiff: false });
  swingAndSave(loose, name, { bones, keepPose: false, stiff: false });
  const stiff = ballPath(keyed, name), unkeyed = ballPath(bare, name), hanging = ballPath(loose, name);
  const apart = (a, b) => Math.max(...a.map((balls, k) => Math.max(...balls.map((ball, i) => ball.distanceTo(b[k][i])))));
  assert.ok(apart(stiff, unkeyed) < 1, `the same swing as the unkeyed chain (${apart(stiff, unkeyed).toFixed(2)} apart)`);
  assert.ok(apart(stiff, hanging) > 30, `a different swing from the hanging keys (${apart(stiff, hanging).toFixed(1)} apart)`);
});

// Owner, 8 Dec: "he starts the movement the chain is heavy - then he moves his hand thats when the chain
// becomes stiff ... make the transition smooth". Stiff chain with Keep my pose (both on by default).
real('Stiff chain with Keep my pose: starts and ends hanging on its own pose, swings stiff between, smoothly', () => {
  const plain = load('tune-swing-attack3'), keep = load('tune-swing-attack3'), stiff = load('tune-swing-attack3');
  const name = 'Attack - 3', sequence = sequenceOf(plain, name), [start, end] = plain.Sequences[sequence].Interval, bones = attackMarks(plain);
  swingAndSave(keep, name, { bones });
  swingAndSave(stiff, name, { bones, keepPose: false });
  const at = (model, ball, t) => new Vector3().setFromMatrixPosition(transferSample(model, sequence, t).world.get(idOf(model, ball)));
  for (const ball of BALLS) for (const t of [start, end]) assert.ok(at(keep, ball, t).distanceTo(at(plain, ball, t)) < 0.5, `${ball} on its own pose at ${t - start}`);
  const swung = ballPath(keep, name), held = ballPath(stiff, name), made = ballPath(plain, name);
  const apart = k => Math.max(...swung[k].map((ball, i) => ball.distanceTo(held[k][i])));
  for (const f of [0.4, 0.5, 0.6, 0.7]) { const k = Math.round((swung.length - 1) * f); assert.ok(apart(k) < 5, `the stiff swing at ${Math.round(f * 100)}% (${apart(k).toFixed(1)} apart)`); }
  assert.ok(measure(swung).fastest <= measure(made).fastest, `going in and out is no faster than the animation itself (${measure(swung).fastest.toFixed(1)} against ${measure(made).fastest.toFixed(1)})`);
});

// Owner, 8 Dec, moving a ball's Weight from 10 to 13 while the balls bumped: "the jumps in weight are not
// good - they jump a lot, theres no fine controls". Balls that meet push apart toward their own side and
// the push eases in, so one Weight step moves the swing a little, never onto another path.
real('Swing: one Weight step moves bumping balls a little, never onto another path', () => {
  const name = 'Attack - 3', paths = [];
  for (const weight of [8, 9, 10, 11, 12]) {
    const model = load('tune-swing-attack3'), bones = attackMarks(model), id = idOf(model, 'Flail_Ball1');
    // The owner's ball at Size 65 % and Overlap 25 %, the other balls big enough to bump into it.
    for (const key of Object.keys(bones)) if (bones[key].kind === 'ball') Object.assign(bones[key], { size: 2, overlap: 0 });
    Object.assign(bones[id], { weight, size: 0.65, overlap: 0.25 });
    swingAndSave(model, name, { bones });
    paths.push(ballPath(model, name));
  }
  for (let w = 1; w < paths.length; w++) {
    const moved = paths[w].map((balls, k) => Math.max(...balls.map((ball, i) => ball.distanceTo(paths[w - 1][k][i]))));
    const mean = moved.reduce((sum, d) => sum + d, 0) / moved.length, middle = moved[Math.round((moved.length - 1) / 2)];
    assert.ok(mean < 8 && middle < 15, `Weight ${7 + w} to ${8 + w}: the balls move ${mean.toFixed(1)} on average, ${middle.toFixed(1)} halfway`);
  }
});
