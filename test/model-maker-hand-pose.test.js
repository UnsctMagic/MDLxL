import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBody } from '../src/model-maker-make.js';
import { normalizeRecipe, setHandPose, handPoseIs, setBodyParam } from '../src/model-maker-recipe.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { HAND_POSES } from '../src/model-maker-digits.js';
import { handCrossings } from './helpers/model-maker-hand-check.js';

// Jointed hands: knuckles on an arch, fingers of their own lengths, a thumb set low and opposed,
// and sliders that bend them into an open hand, a grip, a fist or a claw without cutting through.
const sub = (a, b) => a.map((v, k) => v - b[k]);
const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const unit = a => { const length = Math.hypot(...a); return a.map(v => v / length); };
const point = (body, v) => [0, 1, 2].map(k => body.positions[3 * v + k]);
const centre = (body, ids) => [0, 1, 2].map(k => ids.reduce((sum, v) => sum + body.positions[3 * v + k], 0) / ids.length);

function hand(mold, params = {}, pose = 'Open') {
  const base = BODY_MOLDS.find(item => item.name === mold);
  const recipe = setHandPose(normalizeRecipe({ name: mold, params: { ...base.params, handType: 'Fingers', ...params } }), pose);
  return makeBody(normalizeRecipe({ ...recipe, params: { ...recipe.params, ...params } }));
}
// The left hand's digits, by number (the last is the thumb), and the hand's own directions.
function digits(body) {
  const found = new Map();
  for (const digit of body.faceDigit) if (digit?.kind === 'finger' && digit.side === 'L') found.set(digit.index, digit);
  const fore = unit(sub(body.joints.handTipL, body.joints.wristL));
  return { found, fore };
}
const base = (body, digit) => centre(body, digit.rows[0]);
const end = (body, digit) => centre(body, digit.rows.at(-1));
// The far end of a digit: the point of it furthest from its base.
const reach = (body, digit) => Math.max(...digit.rows.flat().map(v => Math.hypot(...sub(point(body, v), base(body, digit)))));

test('the knuckles sit on an arch with the middle finger furthest forward', () => {
  for (const mold of ['Human', 'Orc', 'Night elf', 'Dwarf']) {
    const body = hand(mold, { fingerCount: 5 });
    const { found, fore } = digits(body);
    const along = [1, 2, 3, 4].map(i => dot(base(body, found.get(i)), fore));
    assert.ok(along[2] > along[0] && along[2] > along[3] && along[2] >= along[1], mold + ' middle knuckle furthest forward');
    // Not on one straight line: the middle knuckle stands clear of the line from the little to the index knuckle.
    const [little, middle, index] = [1, 3, 4].map(i => base(body, found.get(i)));
    const line = unit(sub(index, little)), off = sub(middle, little);
    const away = Math.hypot(...sub(off, line.map(v => v * dot(off, line))));
    assert.ok(away > .03 * body.joints.handTipL.reduce((s, v, k) => s + (v - body.joints.wristL[k]) ** 2, 0) ** .5, mold + ' knuckles on one line');
  }
});

test('fingers have their own lengths: the middle longest, the little shortest', () => {
  const body = hand('Human', { fingerCount: 5, fingerKnuckle: 0, fingerMiddle: 0, fingerTip: 0 });
  const { found } = digits(body);
  const lengths = [1, 2, 3, 4].map(i => reach(body, found.get(i)));
  assert.equal(Math.max(...lengths), lengths[2], 'middle finger longest');
  assert.equal(Math.min(...lengths), lengths[0], 'little finger shortest');
  assert.ok(lengths[2] - lengths[0] > .1 * lengths[2], 'lengths differ visibly');
});

test('the thumb is set low on the palm and points across it, toward where the fingers curl', () => {
  for (const mold of ['Human', 'Ogre', 'Night elf woman']) for (const count of [3, 5]) {
    const open = hand(mold, { fingerCount: count }), fist = hand(mold, { fingerCount: count }, 'Fist');
    const { found, fore } = digits(open), closed = digits(fist).found;
    const thumb = found.get(count);
    for (let i = 1; i < count; i++) assert.ok(dot(base(open, thumb), fore) < dot(base(open, found.get(i)), fore) - .05,
      mold + ' thumb root lower than finger ' + i);
    // The palm side: where the middle finger's end goes as the hand closes, across the hand's length.
    const middle = Math.max(1, Math.round(1 + (count - 2) * 2 / 3));
    const curl = sub(end(fist, closed.get(middle)), end(open, found.get(middle)));
    const palm = unit(sub(curl, fore.map(v => v * dot(curl, fore))));
    const axis = unit(sub(centre(open, thumb.rows[1]), base(open, thumb)));
    assert.ok(dot(axis, palm) > .15, mold + ' ' + count + ' thumb points toward the palm side');
  }
});

test('each starting pose closes the hand its own way', () => {
  const body = pose => hand('Human', { fingerCount: 5 }, pose);
  const open = body('Open'), grip = body('Grip'), fist = body('Fist'), claw = body('Claw');
  const { found, fore } = digits(open);
  const tip = (b, i) => dot(sub(end(b, digits(b).found.get(i)), base(b, digits(b).found.get(i))), fore);
  for (const i of [1, 2, 3, 4]) {
    assert.ok(tip(open, i) > .7 * reach(open, found.get(i)), 'open finger ' + i + ' points forward');
    // In a fist the stretch past the middle joint turns back toward the wrist.
    const fistFinger = digits(fist).found.get(i);
    assert.ok(dot(sub(end(fist, fistFinger), centre(fist, fistFinger.rows[1])), fore) < 0, 'fist finger ' + i + ' curls back toward the wrist');
    assert.ok(tip(grip, i) < tip(open, i), 'grip finger ' + i + ' closes');
  }
  // The claw bends its knuckles back: the first stretch leaves the hand toward the back.
  const curl = sub(end(fist, digits(fist).found.get(3)), end(open, found.get(3)));
  const palm = unit(sub(curl, fore.map(v => v * dot(curl, fore))));
  const clawFinger = digits(claw).found.get(3);
  assert.ok(dot(sub(centre(claw, clawFinger.rows[1]), base(claw, clawFinger)), palm) < 0, 'claw knuckle bends back');
  assert.ok(dot(sub(end(claw, clawFinger), centre(claw, clawFinger.rows[1])), palm) > 0, 'claw tips rake toward the palm');
  // Grip leaves its handle free: no point of the hand inside it, and the fingers reach round it.
  const handle = grip.gripHandles.L;
  assert.ok(handle && handle.radius > 0, 'Grip has a handle');
  const fromAxis = p => { const d = sub(p, handle.centre); return Math.hypot(...sub(d, handle.axis.map(v => v * dot(d, handle.axis)))); };
  for (let v = 0; v < grip.positions.length / 3; v++) if (grip.vertexPart[v] === 'hand' && grip.positions[3 * v + 1] > 0)
    assert.ok(fromAxis(point(grip, v)) > handle.radius - 1e-6, 'a hand point lies inside the handle');
  // The fingers hook round the handle's front toward the palm side, and a narrower handle lets
  // them close further, down to a fist at zero.
  const toward = (b, i) => dot(sub(end(b, digits(b).found.get(i)), base(b, digits(b).found.get(i))), palm);
  assert.ok(toward(grip, 3) > toward(open, 3), 'grip fingers bend toward the handle');
  const narrow = hand('Human', { fingerCount: 5, gripGap: .1 }, 'Grip');
  assert.ok(tip(narrow, 3) < tip(grip, 3), 'a narrower handle closes the grip further');
});

test('pose buttons only set the sliders, and the sliders stay free', () => {
  let recipe = normalizeRecipe({ name: 'Human', params: { handType: 'Fingers' } });
  for (const name of Object.keys(HAND_POSES)) {
    recipe = setHandPose(recipe, name);
    for (const [key, value] of Object.entries(HAND_POSES[name])) assert.ok(Math.abs(recipe.params[key] - value) < 1e-9, name + ' ' + key);
    assert.ok(handPoseIs(recipe, name), name + ' shows as set');
  }
  const moved = setBodyParam(recipe, 'fingerKnuckle', -20);
  assert.ok(!handPoseIs(moved, 'Claw'), 'a moved slider leaves the pose');
  assert.equal(moved.params.handType, 'Fingers');
});

test('every bend slider moves every finger of an open hand, and a finger panel bends only its finger', () => {
  for (const mold of ['Human', 'Troll', 'Lean elf woman']) {
    const open = hand(mold, { fingerCount: 5 });
    const ids = digits(open).found;
    const changed = (other, i) => ids.get(i).rows.flat().some(v => Math.hypot(...sub(point(open, v), point(other, v))) > 1e-4);
    for (const [key, value] of [['fingerKnuckle', 40], ['fingerKnuckle', -30], ['fingerMiddle', 60], ['fingerCurl', 50]]) {
      const bent = hand(mold, { fingerCount: 5, [key]: value });
      for (const i of [1, 2, 3, 4]) assert.ok(changed(bent, i), mold + ' ' + key + ' ' + value + ' finger ' + i);
    }
    const thumb = hand(mold, { fingerCount: 5, thumbBend: 50 });
    assert.ok(changed(thumb, 5), mold + ' Thumb bend moves the thumb');
    const one = hand(mold, { fingerCount: 5, finger3Knuckle: 50 });
    assert.ok(changed(one, 3), mold + ' finger 3 knuckle');
    for (const i of [1, 2, 4, 5]) assert.ok(!changed(one, i), mold + ' finger 3 knuckle moved finger ' + i);
  }
});

test('mirrored hands are equal', () => {
  for (const name of Object.keys(HAND_POSES)) {
    const body = hand('Orc', { fingerCount: 4, claws: 6 }, name);
    for (let v = 0; v < body.positions.length / 3; v++) {
      if (body.vertexPart[v] !== 'hand' || body.positions[3 * v + 1] <= 0) continue;
      const m = body.mirror[v];
      assert.ok(Math.abs(body.positions[3 * v] - body.positions[3 * m]) < 1e-4 && Math.abs(body.positions[3 * v + 1] + body.positions[3 * m + 1]) < 1e-4
        && Math.abs(body.positions[3 * v + 2] - body.positions[3 * m + 2]) < 1e-4, name + ' point ' + v);
    }
  }
});

test('no pose cuts the hand through itself, at any finger count, length or thickness, on any mold', () => {
  const sizes = [[10.571, 5.237], [18.5, 10], [2.5, .5], [18.5, .5], [2.5, 10]];
  for (const mold of BODY_MOLDS) for (const name of Object.keys(HAND_POSES)) for (const fingerCount of [2, 3, 4, 5]) for (const [fingerLength, fingerThickness] of sizes) {
    const found = handCrossings(hand(mold.name, { fingerCount, fingerLength, fingerThickness }, name));
    assert.deepEqual(found, [], [mold.name, name, fingerCount, fingerLength, fingerThickness].join(' '));
  }
  // Claws, a joined palm and a spread hand, on a few molds.
  for (const mold of ['Human', 'Troll', 'Ogre', 'Lean elf woman']) for (const name of Object.keys(HAND_POSES)) for (const extra of [{ claws: 10 }, { handUnchunk: 1 }, { fingerSpread: 8 }])
    for (const fingerCount of [2, 5]) for (const [fingerLength, fingerThickness] of sizes) {
      const found = handCrossings(hand(mold, { fingerCount, fingerLength, fingerThickness, ...extra }, name));
      assert.deepEqual(found, [], [mold, name, JSON.stringify(extra), fingerCount, fingerLength, fingerThickness].join(' '));
    }
});
