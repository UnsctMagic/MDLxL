import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { baseBody, makeBody } from '../src/model-maker-make.js';
import { normalizeRecipe, setHandPose, sculptMesh } from '../src/model-maker-recipe.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { HAND_POSES } from '../src/model-maker-digits.js';

// Round 15b: the thumb grows from the ball of the thumb low on the palm's side and points forward
// and in along the fingers, never sticking out square from the hand; fingers and thumb narrow
// toward their tips. New Fingers hands carry the `thumbTaper` flag; shaping saved before keeps its
// old hand.
const sub = (a, b) => a.map((v, k) => v - b[k]);
const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const unit = a => { const length = Math.hypot(...a); return a.map(v => v / length); };
// The owner's report: Hand piece, Grip, Polygons x1, with these sliders.
const OWNER = { claws: 6, handUnchunk: .1, handWidth: 14.98, handThickness: 9.48, fingerCurl: 0, fingerSpread: 0, fingerKnuckle: 15,
  fingerMiddle: 85, fingerTip: 85, thumbBend: 40, thumbAcross: 0, gripGap: .45 };

function hand(mold, pose, params = {}, polygons = 0) {
  const base = BODY_MOLDS.find(item => item.name === mold);
  const recipe = setHandPose(normalizeRecipe({ name: mold, params: { ...base.params, handType: 'Fingers', ...params } }), pose);
  return makeBody(normalizeRecipe({ ...recipe, polygons: { hand: polygons }, params: { ...recipe.params, ...params } }));
}
// The left thumb seen in the hand's own frame: how far its first bone turns out sideways from the fingers' way,
// and how far it reaches across past the rest of the hand, in hand lengths.
function thumbOf(body) {
  const point = v => [0, 1, 2].map(k => body.positions[3 * v + k]);
  const centre = ids => [0, 1, 2].map(k => ids.reduce((sum, v) => sum + body.positions[3 * v + k], 0) / ids.length);
  const found = new Map();
  for (const digit of body.faceDigit) if (digit?.kind === 'finger' && digit.side === 'L') found.set(digit.index, digit);
  const count = Math.max(...found.keys()), thumb = found.get(count);
  const wrist = body.joints.wristL, length = Math.hypot(...sub(body.joints.handTipL, wrist)), fore = unit(sub(body.joints.handTipL, wrist));
  let side = sub(centre(found.get(count - 1).rows[0]), centre(found.get(1).rows[0]));
  side = unit(sub(side, fore.map(v => v * dot(side, fore))));
  const axis = unit(sub(centre(thumb.rows[1]), centre(thumb.rows[0])));
  let out = -Infinity, rest = -Infinity;
  for (let f = 0; f < body.facePart.length; f++) {
    const digit = body.faceDigit[f];
    if (!(digit ? digit.kind === 'finger' && digit.side === 'L' : body.facePart[f] === 'hand')) continue;
    const t = [0, 1, 2].map(k => body.faces[3 * f + k]);
    if (!t.every(v => body.positions[3 * v + 1] > 0)) continue;
    for (const v of t) {
      const across = dot(sub(point(v), wrist), side);
      if (digit === thumb) out = Math.max(out, across); else rest = Math.max(rest, across);
    }
  }
  const size = row => { const c = centre(row); return row.reduce((sum, v) => sum + Math.hypot(...sub(point(v), c)), 0) / row.length; };
  const taper = Math.max(...[...found.values()].filter(d => d !== thumb).map(d => size(d.rows.at(-1)) / size(d.rows[0])));
  return { angle: Math.atan2(dot(axis, side), dot(axis, fore)) * 180 / Math.PI, out: (out - rest) / length, taper };
}

test("the owner's grip keeps its thumb along the hand at every Polygons setting and pose", () => {
  for (const polygons of [0, 2]) for (const pose of Object.keys(HAND_POSES)) {
    const { angle, out } = thumbOf(hand('Human', pose, OWNER, polygons));
    const label = [pose, 'polygons', polygons, 'angle', angle.toFixed(0), 'out', out.toFixed(2)].join(' ');
    assert.ok(angle <= 30, label + ': the thumb turns out square from the fingers');
    assert.ok(out <= .5, label + ': the thumb sticks out past the side of the hand');
  }
});

test('on every mold and pose the thumb points forward along the fingers, never out from the hand', () => {
  for (const { name } of BODY_MOLDS) for (const pose of Object.keys(HAND_POSES)) for (const fingerCount of [3, 4, 5]) {
    const { angle, out } = thumbOf(hand(name, pose, { fingerCount }));
    const label = [name, pose, fingerCount, 'angle', angle.toFixed(0), 'out', out.toFixed(2)].join(' ');
    assert.ok(angle <= 48, label);
    assert.ok(out <= .45, label);
  }
});

test('fingers narrow toward their tips instead of ending as square blocks', () => {
  for (const [mold, polygons] of [['Human', 0], ['Human', 2], ['Orc', 1], ['Night elf woman', 0]]) {
    const { taper } = thumbOf(hand(mold, 'Open', {}, polygons));
    assert.ok(taper <= .7, mold + ' polygons ' + polygons + ' tip ' + taper.toFixed(2) + ' of the base');
  }
});

test('new Fingers hands carry the seated thumb; shaping saved before it keeps its old hand exactly', () => {
  const fingers = normalizeRecipe({ name: 'Human', params: { handType: 'Fingers' } });
  assert.ok(sculptMesh(fingers).features.split(',').includes('thumbTaper'));
  assert.ok(!sculptMesh(normalizeRecipe({ name: 'Human' })).features.split(',').includes('thumbTaper'));
  // Hands built from features saved without the flag, pinned before the seated thumb existed.
  const pinned = [
    ['Human', 'Grip', { claws: 6, handUnchunk: .1, handWidth: 14.98, handThickness: 9.48 }, 0, 'fd9dc184d7783c27d71690f951b0098145b3454edece261a851e785f9e2f3101'],
    ['Orc', 'Fist', {}, 2, '75eafa983ad07c47ab7ac9d84e14e9335e4bcb9a6e4d4f702df337772a819676'],
    ['Night elf woman', 'Open', { claws: 10 }, 1, '14102180db23223ddfc772ae2a60c0dd6b8390e5bf0aa8ff5abb676dc9d4c6c0'],
    ['Ogre', 'Claw', { handUnchunk: .6 }, 3, 'ee660eb7da7ead54392c9323b92b1704a1bab7c9d67ebb52f58ed31659c50da5']];
  for (const [name, pose, extra, polygons, hash] of pinned) {
    const mold = BODY_MOLDS.find(item => item.name === name);
    const recipe = normalizeRecipe({ ...setHandPose(normalizeRecipe({ name, params: { ...mold.params, handType: 'Fingers' } }), pose), polygons: { hand: polygons } });
    const full = normalizeRecipe({ ...recipe, params: { ...recipe.params, ...extra } });
    const mesh = sculptMesh(full);
    mesh.features = mesh.features.split(',').filter(key => !['thumbTaper', 'ringOrder'].includes(key)).join(',');
    const body = baseBody(full, mesh);
    assert.equal(createHash('sha256').update(new Uint8Array(body.positions.buffer, body.positions.byteOffset, body.positions.byteLength)).digest('hex'), hash, name);
    // The new hand differs from the old one.
    const fresh = baseBody(full, sculptMesh(full));
    assert.notEqual(createHash('sha256').update(new Uint8Array(fresh.positions.buffer, fresh.positions.byteOffset, fresh.positions.byteLength)).digest('hex'), hash, name + ' new hand');
  }
});
