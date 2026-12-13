import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { allNodes } from '../src/animation.js';
import { transferSample } from '../src/anim-transfer.js';
import { applyTune, buildTune } from '../src/anim-tune.js';
import { tuneHasEdits } from '../src/tune-window.js';
import { canSwing, chainAbove, deepestBone, swingBase, swingBaseModel, swingDots, swingKeysPrint } from '../src/tune-swing.js';
import { tuneRig } from '../src/tune-plates.js';
import { fixturePath, skipWithoutModels } from './helpers/tune-samples.js';

// Tune Swing (owner, 8 Dec 2026): bones marked Ball or Chain follow the animation. The owner's bad
// examples were a free-physics solver whose balls passed through each other ("too uncontrollable and
// wild"); the owner's physics script of 9 Dec is the quality to reach ("a much nicer flail animation").
// These checks measure the saved animation as the game plays it, every 1/30 s.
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

real('Swing keeps the balls apart where the owner\'s bad solver ran them through each other', () => {
  const bad = measure(ballPath(load('tune-swing-bad'), 'Attack Walk Stand Spin'));
  assert.ok(bad.closest < TOUCH * 0.5 || bad.fastest > 100, `the bad example is caught by these checks (closest ${bad.closest.toFixed(1)}, fastest ${bad.fastest.toFixed(1)})`);

  const model = load('tune-swing-bazoka'), before = ballPath(model, 'Attack Walk Stand Spin');
  swingAndSave(model, 'Attack Walk Stand Spin', { amount: 1, bones: flailMarks(model, 0.8, CLASH), keepPose: false });
  const swung = ballPath(model, 'Attack Walk Stand Spin'), result = measure(swung);
  assert.ok(result.closest >= TOUCH - 1, `balls never sink in past Overlap (closest ${result.closest.toFixed(1)})`);
  const moved = Math.max(...swung.flatMap((balls, k) => balls.map((ball, i) => ball.distanceTo(before[k][i]))));
  assert.ok(moved > 10, 'the flail does swing away from its unanimated pose');
});

/** How the flail chains move in an animation every 1/30 s: the most a link or ball bends from the one above,
 * and the most one turns about itself from one moment to the next (its turn less what its pointing needs). */
function chainShape(model, name) {
  const sequence = sequenceOf(model, name), [start, end] = model.Sequences[sequence].Interval, nodes = allNodes(model);
  const node = bone => nodes.find(n => n.Name === bone), pivot = bone => new Vector3().fromArray(node(bone).PivotPoint);
  const centres = [1, 2, 3].map(n => {
    const ball = idOf(model, `Flail_Ball${n}`), sum = new Vector3();
    let count = 0;
    for (const geoset of model.Geosets) geoset.VertexGroup.forEach((group, v) => { if ([...geoset.Groups[group]].includes(ball)) { sum.add(new Vector3(geoset.Vertices[v * 3], geoset.Vertices[v * 3 + 1], geoset.Vertices[v * 3 + 2])); count++; } });
    return sum.divideScalar(count);
  });
  let bend = 0, twist = 0, last = null;
  for (let t = start; t <= end; t += 1000 / 30) {
    const { world } = transferSample(model, sequence, Math.round(t)), now = [];
    for (const n of [1, 2, 3]) {
      const names = [`Flail_Chain${n}_1`, `Flail_Chain${n}_2`, `Flail_Ball${n}`], at = bone => pivot(bone).applyMatrix4(world.get(idOf(model, bone)));
      const p = [...names.map(at), centres[n - 1].clone().applyMatrix4(world.get(idOf(model, names[2])))], dirs = [0, 1, 2].map(k => p[k + 1].clone().sub(p[k]));
      bend = Math.max(bend, dirs[0].angleTo(dirs[1]), dirs[1].angleTo(dirs[2]));
      names.forEach((bone, k) => now.push({ q: new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(world.get(idOf(model, bone)))), d: dirs[k] }));
    }
    if (last) now.forEach(({ q, d }, i) => { twist = Math.max(twist, 2 * Math.acos(Math.min(1, Math.abs(q.dot(last[i].q)))) - d.angleTo(last[i].d)); });
    last = now;
  }
  return { bend: bend * 180 / Math.PI, twist: twist * 180 / Math.PI };
}

// Owner, 9 Dec, of the physics script's flail: "a much nicer flail animation", then of its second result "it
// looks like real physics": its links never turn about themselves and its weights never jump. Build 10 turned
// links and balls about themselves up to 147° from one moment to the next (taking the animation's own twist),
// threw the balls 56 units in each of Attack - 3's last moments, and in the looping spin, blending two rounds
// that swung differently, folded balls back over their chains (173°). On the model the script started from,
// plain marks as Mark its chain makes them; on the script's own result, about as fast as its swing.
real('Swing defaults: the flail swings like the physics script the owner liked', () => {
  for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) {
    const model = load('tune-swing-neon-base');
    swingAndSave(model, name, { bones: attackMarks(model) });
    const { bend, twist } = chainShape(model, name);
    assert.ok(twist < 10, `${name}: links and balls never turn about themselves (${twist.toFixed(0)}° in 1/30 s)`);
    assert.ok(bend < 100, `${name}: no ball folds back over its chain (${bend.toFixed(0)}°)`);
    if (name === 'Attack - 3') {
      const path = ballPath(model, name), lurch = Math.max(...path.slice(-2).flatMap((balls, k) => balls.map((ball, i) => ball.distanceTo(path.at(-3 + k)[i]))));
      assert.ok(lurch < 35, `${name}: lands on its own last pose without a lurch (${lurch.toFixed(1)} in the last moments)`);
    }
    const script = load('tune-swing-improved'), swung = load('tune-swing-improved');
    swingAndSave(swung, name, { bones: attackMarks(swung) });
    const fast = measure(ballPath(swung, name)).fastest, madeFast = measure(ballPath(script, name)).fastest;
    assert.ok(fast >= madeFast * 0.75 && fast <= madeFast * 1.25, `${name}: as fast as the script's swing (${fast.toFixed(1)} against ${madeFast.toFixed(1)})`);
  }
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
// FROM the start and to the end". Keep my pose (on unless switched off), here with Stiff chain off: the
// weights start at rest on the bones' own first pose and are guided onto their own last pose.
real('Keep my pose: a play-once attack starts and ends on its own pose and swings strongly between', () => {
  const plain = load('tune-swing-attack3'), keep = load('tune-swing-attack3');
  const name = 'Attack - 3', sequence = sequenceOf(plain, name), [start, end] = plain.Sequences[sequence].Interval, bones = attackMarks(plain);
  swingAndSave(keep, name, { bones, stiff: false });
  const at = (model, ball, t) => new Vector3().setFromMatrixPosition(transferSample(model, sequence, t).world.get(idOf(model, ball)));
  for (const ball of BALLS) for (const t of [start, end]) assert.ok(at(keep, ball, t).distanceTo(at(plain, ball, t)) < 0.5, `${ball} on its own pose at ${t - start}`);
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
real('Stiff chain with Keep my pose: starts and ends hanging on its own pose, swings between, smoothly', () => {
  const plain = load('tune-swing-attack3'), keep = load('tune-swing-attack3');
  const name = 'Attack - 3', sequence = sequenceOf(plain, name), [start, end] = plain.Sequences[sequence].Interval, bones = attackMarks(plain);
  swingAndSave(keep, name, { bones });
  const at = (model, ball, t) => new Vector3().setFromMatrixPosition(transferSample(model, sequence, t).world.get(idOf(model, ball)));
  for (const ball of BALLS) for (const t of [start, end]) assert.ok(at(keep, ball, t).distanceTo(at(plain, ball, t)) < 0.5, `${ball} on its own pose at ${t - start}`);
  const swung = ballPath(keep, name), made = ballPath(plain, name);
  const most = Math.max(...swung.map((balls, k) => Math.max(...balls.map((ball, i) => ball.distanceTo(made[k][i])))));
  assert.ok(most > 60, `the chain swings out between (${most.toFixed(1)} from the hanging keys)`);
  assert.ok(measure(swung).fastest <= measure(made).fastest, `going in and out is no faster than the animation itself (${measure(swung).fastest.toFixed(1)} against ${measure(made).fastest.toFixed(1)})`);
});

// Owner, 8 Dec, moving a ball's Weight from 10 to 13 while the balls bumped: "the jumps in weight are not
// good - they jump a lot, theres no fine controls". Open (9 Dec): with real weight, balls that bump send
// each other onto other paths after a small change (the owner's physics script does the same); the owner
// decides between that and a gentler Weight.
real('Swing: one Weight step moves bumping balls a little, never onto another path', t => {
  t.todo('owner decides: real bumping or fine Weight steps');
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

// The four flails of D:/Claude/MDLxL-TestModels/tune-swing/flails: marked chain, chain, ball, no keys of their own.
const FLAILS = { behemot: [40, 41, 42], wolfrider: [26, 28, 27], gor: [2, 3, 9], tauren: [23, 36, 37] };
function flailSwing(key, name, { scale = 1, swing = {}, slack } = {}) {
  const model = load(`tune-swing-flail-${key}`), [top, link, ball] = FLAILS[key], chain = { kind: 'chain', ...(slack == null ? {} : { slack }) };
  if (scale !== 1) {
    for (const geoset of model.Geosets) geoset.Vertices.forEach((v, i) => { geoset.Vertices[i] = v * scale; });
    for (const pivot of model.PivotPoints) for (let i = 0; i < 3; i++) pivot[i] *= scale;
    for (const node of allNodes(model)) {
      if (node.PivotPoint && !model.PivotPoints.includes(node.PivotPoint)) for (let i = 0; i < 3; i++) node.PivotPoint[i] *= scale;
      for (const frame of node.Translation?.Keys || []) for (const f of ['Vector', 'InTan', 'OutTan']) if (frame[f]) for (let i = 0; i < 3; i++) frame[f][i] *= scale;
    }
  }
  swingAndSave(model, name, { bones: { [top]: { ...chain }, [link]: { ...chain }, [ball]: { kind: 'ball' } }, ...swing });
  return flailPath(model, name, top, ball);
}

/** The ball as the game plays it, 120 times a second: its middle, its direction from the chain's top, its radius. */
function flailPath(model, name, top, ball) {
  const sequence = sequenceOf(model, name), [start, end] = model.Sequences[sequence].Interval, skin = [];
  for (const geoset of model.Geosets) geoset.VertexGroup.forEach((group, v) => { const ids = geoset.Groups[group]; if (ids.length === 1 && ids[0] === ball) skin.push(new Vector3().fromArray(geoset.Vertices, v * 3)); });
  const middle = skin.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(skin.length), radius = skin.reduce((sum, p) => sum + p.distanceTo(middle), 0) / skin.length;
  const pivot = new Vector3().fromArray(model.PivotPoints[top]), frames = [], count = Math.round((end - start) / 1000 * 120);
  for (let k = 0; k <= count; k++) {
    const sample = transferSample(model, sequence, start + (end - start) * k / count), at = middle.clone().applyMatrix4(sample.world.get(ball));
    frames.push({ at, sample, dir: at.clone().sub(pivot.clone().applyMatrix4(sample.world.get(top))).normalize() });
  }
  return { model, frames, radius };
}
const fromDown = dir => Math.acos(Math.max(-1, Math.min(1, -dir.z))) * 180 / Math.PI;
const degrees = (a, b) => a.angleTo(b) * 180 / Math.PI;

// A flail's modelled pole is how it was drawn, not how it rests: build 14 began and ended every attack on it, with the
// ball standing up beside the rider (163 degrees from hanging).
real('Swing on a flail without keys: an attack starts and ends hanging, at any Slack', () => {
  for (const [key, name, slack] of [['behemot', 'Attack'], ['wolfrider', 'Attack -1'], ['tauren', 'Attack - 1'], ['gor', 'Attack - 2'], ['behemot', 'Attack', 0.5]]) {
    const { frames } = flailSwing(key, name, { slack });
    for (const frame of [frames[0], frames.at(-1)]) assert.ok(fromDown(frame.dir) < 25, `${key} ${name} Slack ${slack ?? 'as set'}: rests ${fromDown(frame.dir).toFixed(0)} degrees from hanging`);
  }
});

real('Swing on a flail: the same swing on the same model at twice the size', () => {
  const one = flailSwing('wolfrider', 'Attack -2').frames, two = flailSwing('wolfrider', 'Attack -2', { scale: 2 }).frames;
  const off = one.reduce((sum, frame, k) => sum + degrees(frame.dir, two[k].dir), 0) / one.length;
  assert.ok(off < 3, `twice the size swings ${off.toFixed(1)} degrees elsewhere`);
});

real('Swing on a flail: the ball stays out of the mount and the ground, also between keys', () => {
  const walk = flailSwing('behemot', 'Walk Fast'), nodes = new Map(allNodes(walk.model).map(node => [node.ObjectId, node]));
  const held = id => { for (let n = nodes.get(id); n; n = nodes.get(n.Parent)) if (/^Arm\d_R$/.test(n.Name) || FLAILS.behemot.includes(n.ObjectId)) return true; return false; };
  // (the first mesh is the rider on his mount)
  const body = [];
  const geoset = walk.model.Geosets.reduce((big, g) => g.Vertices.length > big.Vertices.length ? g : big);
  geoset.VertexGroup.forEach((group, v) => { const ids = [...geoset.Groups[group]]; if (!ids.some(held)) body.push([new Vector3().fromArray(geoset.Vertices, v * 3), ids]); });
  let deepest = Infinity;
  for (const { at, sample } of walk.frames) for (const [point, ids] of body) {
    const p = ids.reduce((sum, id) => sum.add(point.clone().applyMatrix4(sample.world.get(id))), new Vector3()).divideScalar(ids.length);
    deepest = Math.min(deepest, p.distanceTo(at) - walk.radius);
  }
  assert.ok(deepest > -0.25 * walk.radius, `the ball sinks ${(-deepest).toFixed(1)} into the mount (its radius is ${walk.radius.toFixed(1)})`);
  for (const [key, name] of [['tauren', 'Attack - 1'], ['wolfrider', 'Attack -1']]) {
    const { frames, radius } = flailSwing(key, name), low = Math.min(...frames.map(frame => frame.at.z)) - radius;
    assert.ok(low > -0.25 * radius, `${key} ${name}: the ball sinks ${(-low).toFixed(1)} into the ground (its radius is ${radius.toFixed(1)})`);
  }
});

real('Swing on a flail: no whipping round at the end of an attack, and no rattling on the ground', () => {
  const { frames } = flailSwing('gor', 'Attack - 2');
  const turns = frames.slice(4).map((frame, k) => degrees(frame.dir, frames[k].dir)).slice(Math.round(frames.length * 0.7));
  assert.ok(Math.max(...turns) < 60, `the ball whips ${Math.max(...turns).toFixed(0)} degrees in a 30th of a second while it lands`);
  const rest = flailSwing('gor', 'Stand - 3').frames, fastest = Math.max(...rest.slice(1).map((frame, k) => frame.at.distanceTo(rest[k].at) * 120));
  assert.ok(fastest < 700, `a ball lying on the ground moves ${fastest.toFixed(0)} units a second`);
});

real('Swing on a flail: the Swing slider scales it from hanging, not from the modelled pole', () => {
  const full = flailSwing('behemot', 'Attack').frames, half = flailSwing('behemot', 'Attack', { swing: { amount: 0.5 } }).frames;
  const wide = frames => frames.reduce((sum, frame) => sum + fromDown(frame.dir), 0) / frames.length;
  assert.ok(wide(half) < wide(full) * 0.75, `at 50% it stands ${wide(half).toFixed(0)} degrees from hanging, at 100% ${wide(full).toFixed(0)}`);
});
