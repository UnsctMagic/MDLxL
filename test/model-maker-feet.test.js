import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeBody } from '../src/model-maker-make.js';
import { normalizeRecipe, sculptMesh } from '../src/model-maker-recipe.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { buildTopology } from '../src/model-maker-body.js';
import { refineTopology } from '../src/model-maker-refine.js';
import { footCrossings } from './helpers/model-maker-foot-check.js';

// Feet with real toes: a Toes foot slopes from the ankle down to toes that leave its front side by
// side, the big toe longest; a Talon is a bird's foot with jointed toes forward and one back; Knuckle
// bend and Tip bend move only the toes, and no slider makes a toe pass through another, the foot or
// the ground.
const point = (body, v) => [0, 1, 2].map(k => body.positions[3 * v + k]);
const centre = (body, ids) => [0, 1, 2].map(k => ids.reduce((sum, v) => sum + body.positions[3 * v + k], 0) / ids.length);
const mold = name => BODY_MOLDS.find(item => item.name === name);
const foot = (name, params = {}, polygons = 0) => makeBody(normalizeRecipe({ name, params: { ...mold(name).params, ...params }, polygons: { foot: polygons } }));
// The left foot's toes, in order, the points of both feet's toes, and the left foot's own points.
function toes(body) {
  const all = [...new Set(body.faceDigit.filter(digit => digit?.kind === 'toe'))];
  const found = all.filter(digit => digit.side === 'L').sort((a, b) => a.index - b.index);
  const own = new Set(all.flatMap(digit => digit.rows.flat()));
  const sole = [];
  for (let v = 0; v < body.positions.length / 3; v++) if (body.vertexPart[v] === 'foot' && body.positions[3 * v + 1] > 0 && !own.has(v)) sole.push(point(body, v));
  return { found, sole, own };
}
const length = (body, digit) => Math.hypot(...[0, 1, 2].map(k => centre(body, digit.rows.at(-1))[k] - centre(body, digit.rows[0])[k]));

test('a Toes foot slopes down to jointed toes that leave its front side by side, the big toe longest', () => {
  for (const { name, params } of BODY_MOLDS) for (const toeCount of [3, 5]) {
    const body = foot(name, { footType: 'Toes', toeCount }), { found, sole } = toes(body), label = name + ' ' + toeCount;
    assert.equal(found.length, toeCount, label);
    // Each toe is jointed: a root inside the foot and two joints out of it.
    for (const digit of found) assert.equal(digit.rows.length, 3, label);
    // Graded: each toe shorter than the one inside it.
    const lengths = found.map(digit => length(body, digit));
    for (let i = 1; i < lengths.length; i++) assert.ok(lengths[i] < lengths[i - 1] - 1e-6, label + ' lengths ' + lengths.map(v => v.toFixed(2)));
    // Side by side across the front: together they are most of the foot's width.
    const width = found.reduce((sum, digit) => { const ys = digit.rows[1].map(v => point(body, v)[1]); return sum + Math.max(...ys) - Math.min(...ys); }, 0);
    assert.ok(width > .65 * params.footWidth, label + ' width ' + (width / params.footWidth).toFixed(2));
    // The foot's top comes down to where they leave it, and they are about as tall as it is there.
    const leave = Math.min(...found.map(digit => centre(body, digit.rows[1])[0]));
    const front = Math.max(0, ...sole.filter(p => p[0] > leave - .15 * params.footLength).map(p => p[2]));
    assert.ok(front > 0 && front < .4 * params.ankleHeight, label + ' front ' + front.toFixed(2));
    for (const digit of found) assert.ok(Math.max(...digit.rows[1].map(v => point(body, v)[2])) > .4 * front, label + ' toe height');
  }
});

test('a Talon has long jointed toes forward and a shorter one back, from a raised mound', () => {
  for (const { name, params } of BODY_MOLDS) {
    const body = foot(name, { footType: 'Talon', toeCount: 3, backToe: 1 }), { found } = toes(body), label = name;
    const ankle = body.joints.ankleL;
    assert.equal(found.length, 4, label);
    for (const digit of found) assert.equal(digit.rows.length, 3, label);
    const tips = found.map(digit => centre(body, digit.rows.at(-1)));
    for (const tip of tips.slice(0, 3)) assert.ok(tip[0] > ankle[0] + .3 * params.footLength, label + ' front toe forward');
    assert.ok(tips[3][0] < ankle[0] - .2 * params.footLength, label + ' back toe back');
    // The middle front toe is the longest, the back toe the shortest.
    const lengths = found.map(digit => length(body, digit));
    assert.ok(lengths[1] > lengths[0] && lengths[1] > lengths[2], label + ' middle longest');
    assert.ok(lengths[3] < Math.min(...lengths.slice(0, 3)), label + ' back shortest');
    // Each toe starts high in the mound and comes down to its point.
    found.forEach((digit, n) => assert.ok(centre(body, digit.rows[0])[2] > point(body, body.rings['toe' + (n + 1) + 'TipL'][0])[2], label + ' toe runs down'));
  }
});

test('Knuckle bend and Tip bend move only the toes, and each bends its own joint', () => {
  for (const footType of ['Toes', 'Talon']) {
    const shape = { footType, toeCount: 3, backToe: 1 };
    const rest = foot('Orc', shape), restToes = toes(rest).found;
    const rows = (body, digit) => digit.rows.map(row => centre(body, row));
    for (const [key, value] of [['toeKnuckle', 45], ['toeKnuckle', -45], ['toeTip', -45]]) {
      const body = foot('Orc', { ...shape, [key]: value }), label = footType + ' ' + key + ' ' + value;
      const { own } = toes(body);
      let moved = 0;
      for (let v = 0; v < body.positions.length / 3; v++) {
        const same = [0, 1, 2].every(k => body.positions[3 * v + k] === rest.positions[3 * v + k]);
        if (!same) { moved++; assert.ok(own.has(v) || body.vertexPart[v] === 'foot' && Object.keys(body.rings).some(ring => /^toe\d+Tip[LR]$/.test(ring) && body.rings[ring].includes(v)), label + ' moved ' + v); }
      }
      assert.ok(moved > 0, label + ' moved nothing');
      toes(body).found.slice(0, 3).forEach((digit, n) => {
        const [, knuckle, joint] = rows(body, digit), [, restKnuckle, restJoint] = rows(rest, restToes[n]);
        const drop = knuckle[2] - joint[2], restDrop = restKnuckle[2] - restJoint[2];
        // Above zero the toe arches down from its knuckle; below zero it lifts.
        if (value > 0) assert.ok(drop > restDrop + 1e-3, label + ' arches');
        else { const tip = body => point(body, body.rings['toe' + (n + 1) + 'TipL'][0])[2]; assert.ok(tip(body) > tip(rest) + 1e-3, label + ' lifts'); }
      });
    }
  }
});

test('a long, wide foot under a thick ankle still lets every toe slider move its toes', () => {
  const shape = { footType: 'Toes', footLength: 82, footWidth: 63.5, ankleThickness: 44.5, ankleHeight: 29.5, toeClaws: 17.5, toeClawTurn: -42, toeClawTilt: -42 };
  const rest = foot('Human', shape);
  for (const key of ['toeCurl', 'toeKnuckle', 'toeTip', 'toeSpread']) {
    const body = foot('Human', { ...shape, [key]: -28 });
    assert.ok(body.positions.some((value, i) => Math.abs(value - rest.positions[i]) > 1e-4), key);
  }
});

test('no slider makes a toe pass through another toe, its claw, the foot or the ground, on any mold', () => {
  const feet = [{ footType: 'Toes', toeCount: 5 }, { footType: 'Toes', toeCount: 3 }, { footType: 'Talon', toeCount: 3, backToe: 1 }, { footType: 'Talon', toeCount: 2, backToe: 0 }];
  const settings = [{}, { toeCurl: 60, toeKnuckle: 90, toeTip: 90, toeClaws: 24 }, { toeCurl: -60, toeKnuckle: -90, toeTip: -90 },
    { toeSpread: -45, toeThickness: 11.5, toeLength: 20 }, { toeClaws: 24, toeClawTurn: -90 }, { toeClaws: 24, toeClawTilt: 90 },
    // A long, wide foot under a thick ankle that leans out over the toes.
    { footLength: 82, footWidth: 63.5, ankleThickness: 44.5, ankleHeight: 29.5, toeClaws: 17.5, toeClawTurn: -42, toeClawTilt: -42, toeCurl: -28 }];
  for (const { name } of BODY_MOLDS) for (const shape of feet) for (const set of settings) for (const polygons of [0, 2]) {
    assert.deepEqual(footCrossings(foot(name, { ...shape, ...set }, polygons)), [], [name, JSON.stringify(shape), JSON.stringify(set), polygons].join(' '));
  }
});

test('the toed foot is its own saved mesh: shaping saved on the old foot still opens on it', () => {
  const recipe = normalizeRecipe({ name: 'Orc', params: { ...mold('Orc').params, footType: 'Toes' } });
  const features = sculptMesh(recipe).features.split(',');
  assert.ok(features.includes('footArch'));
  assert.ok(!sculptMesh(normalizeRecipe({ name: 'Orc' })).features.split(',').includes('footArch'));
  // Shaping saved before toes were jointed names the old mesh and keeps its own number of points.
  const old = features.filter(key => key !== 'footArch'), count = features => 3 * refineTopology(buildTopology(recipe.detail, Object.fromEntries(features.map(key => [key, true]))), recipe.polygons).counts.vertices;
  assert.notEqual(count(old), count(features));
  const saved = normalizeRecipe({ ...recipe, sculpt: { detail: recipe.detail, features: old.join(','), polygons: recipe.polygons, deltas: new Array(count(old)).fill(0) } });
  assert.ok(saved.sculpt, 'old shaping kept');
  assert.equal(saved.sculpt.features, old.join(','));
  assert.equal(normalizeRecipe({ ...recipe, sculpt: { detail: recipe.detail, features: features.join(','), polygons: recipe.polygons, deltas: new Array(count(old)).fill(0) } }).sculpt, null);
});

// Hooves (round 15c). Blizzard's satyr and demon hooves and the reference beastmen's run in straight
// walls from the top of the hoof down to a flat sole, with the toe at the front on the ground. Hoof
// slope straightens the Block foot that way; Split past 100 also parts the two toes at the bottom, so
// the cleft shows from the front.
const ring = (body, name) => body.rings[name].map(v => point(body, v));
const block = (name, params = {}, polygons = 0) => foot(name, { footType: 'Block', ...params }, polygons);
// How far the middle of the foot stands off the straight line from the ankle down to the sole, at
// its furthest, against the ankle's height.
function offLine(body, ankleHeight) {
  const top = ring(body, 'L4L'), middle = ring(body, 'Ft1L'), bottom = ring(body, 'Ft2L');
  assert.equal(middle.length, top.length);
  return Math.max(...middle.map((p, k) => {
    const a = top[k], b = bottom[k], d = [0, 1, 2].map(n => b[n] - a[n]);
    const t = Math.min(1, Math.max(0, [0, 1, 2].reduce((s, n) => s + (p[n] - a[n]) * d[n], 0) / [0, 1, 2].reduce((s, n) => s + d[n] * d[n], 0)));
    return Math.hypot(...[0, 1, 2].map(n => p[n] - a[n] - d[n] * t));
  })) / ankleHeight;
}

test('Hoof slope straightens a Block foot from the ankle down to the ground all round, like a hoof', () => {
  for (const { name, params } of BODY_MOLDS) {
    const scale = normalizeRecipe({ name }).scale, rest = block(name), half = block(name, { footSlope: .5 }), full = block(name, { footSlope: 1 });
    const off = body => offLine(body, params.ankleHeight * scale);
    assert.ok(off(rest) > .03, name + ' the plain Block bulges out ' + off(rest).toFixed(3));
    assert.ok(off(full) < 1e-3, name + ' at 100 the foot is straight ' + off(full).toFixed(4));
    assert.ok(off(half) < off(rest) && off(half) > off(full), name + ' halfway');
    // The ankle and the sole stay where they were; the toe stays on the ground at the front.
    for (const key of ['L4L', 'Ft2L', 'soleL']) assert.deepEqual(ring(full, key), ring(rest, key), name + ' ' + key);
  }
});

test('Split past 100 parts the two toes at the bottom, so the cleft shows from the front', () => {
  for (const { name, params } of BODY_MOLDS) {
    const scale = normalizeRecipe({ name }).scale;
    const at = split => {
      const body = block(name, { footSplit: split }), sole = ring(body, 'Ft2L'), y = body.joints.ankleL[1];
      const front = Math.max(...sole.map(p => p[0]));
      // The middle of the front, between the two toes, and the two toe tips either side of it.
      const middle = sole.filter(p => Math.abs(p[1] - y) < .02 * params.footWidth * scale).sort((a, b) => b[0] - a[0])[0];
      const tips = sole.filter(p => p[0] > front - .05 * params.footLength * scale);
      return { gap: middle[2] / (params.ankleHeight * scale), back: (front - middle[0]) / (params.footLength * scale), tips: Math.max(...tips.map(p => Math.abs(p[2]))) };
    };
    const whole = at(1), past = at(1.5), most = at(2);
    assert.ok(whole.gap < 1e-6, name + ' at 100 the middle stays on the ground');
    assert.ok(past.gap > .08 && most.gap > past.gap, name + ' past 100 the toes part at the bottom ' + past.gap.toFixed(3) + ' ' + most.gap.toFixed(3));
    assert.ok(most.back > whole.back, name + ' and the cleft runs deeper');
    for (const shape of [whole, past, most]) assert.ok(shape.tips < 1e-6, name + ' the toe tips stay on the ground');
  }
});

test('a Block foot saved before Hoof slope keeps every point', () => {
  // The owner's build-16 foot (Front taper 20, Split 50), its points hashed on the code before Hoof
  // slope and the longer Split (a57b7057), at Polygons x1 and x4.
  const pinned = ['38:80a6932983b21448b0a4d8e81cab252c8f13bba636ccc091bcd6adead74d4a14', '158:f4451b36e36682465f90bcbcd526ec2a97d42123f97bf56104f195cbde3de2ef'];
  [0, 1].forEach((polygons, n) => {
    const body = foot('Human', { footLength: 19, footWidth: 16.5, ankleHeight: 18.5, footTaper: .2, footSplit: .5 }, polygons), points = [];
    for (let v = 0; v < body.positions.length / 3; v++) if (body.vertexPart[v] === 'foot') points.push(...point(body, v));
    assert.equal(points.length / 3 + ':' + createHash('sha256').update(new Uint8Array(Float32Array.from(points).buffer)).digest('hex'), pinned[n]);
  });
});
