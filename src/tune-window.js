import { tuneRange, tuneRecipe } from './anim-tune.js';

/** Keep the three Stage B values local to Tune while the existing clip controls edit the donor recipe. */
export function tuneWindowRecipe(model, tune) {
  return { ...tuneRecipe(model, tune.sequence, tune), tune };
}

export function tuneFromRecipe(recipe) {
  const { tune } = recipe, parts = { ...tune.parts };
  for (const key of new Set([...Object.keys(parts), ...Object.keys(recipe.parts)])) {
    const donor = recipe.parts[key] || null;
    if ((parts[key]?.donor || null) === donor) continue;
    const updated = cleanTunePart({ ...parts[key], donor });
    if (updated) parts[key] = updated;
    else delete parts[key];
  }
  return { ...tune, sequence: recipe.base.sequence, actor: recipe.base.actor, sources: recipe.sources, parts };
}

function changesMotion(part) {
  return !!part && ((part.motion ?? 1) !== 1 || part.offset?.some(Boolean) || part.bend?.some(Boolean)
    || part.fixes?.length || part.plant === false || part.grip === false || !!part.donor || !!Number(part.sync));
}

/** A part entry stays while it changes the motion, while it is kept out of All parts (Follow All
 * off), or while it has its own range (set before the sliders it is for). */
function cleanTunePart(part) {
  return part && (changesMotion(part) || part.follow === false || Array.isArray(part.range)) ? part : null;
}

export function withTunePart(tune, key, edit) {
  const parts = { ...tune.parts };
  const updated = cleanTunePart(edit);
  if (updated) parts[key] = updated;
  else delete parts[key];
  return { ...tune, parts };
}

/** The same limb on the other side (armL <-> armR, legR2 <-> legL2), or null. */
export function otherSideKey(key) {
  const match = /^(arm|leg)([LR])(.*)$/.exec(key || '');
  return match ? match[1] + (match[2] === 'L' ? 'R' : 'L') + match[3] : null;
}

/**
 * Copies a limb's changes to the same limb on the other side, mirrored, replacing that limb's own
 * changes (a borrowed limb and the weapon grip choice stay its own). Raise keeps its sign (it is
 * measured from each limb's own outward side); Turn (about the vertical) and Roll (about the limb)
 * flip, because a mirror turns them the other way. Bend, Motion, the range, moment-fix times and
 * lengths and Keep foot on the ground copy as they are.
 */
export function mirrorTunePart(tune, key) {
  const other = otherSideKey(key), from = tune.parts?.[key];
  if (!other || !from || from.donor) return tune;
  const flip = ([raise = 0, turn = 0, roll = 0] = []) => [raise, -turn || 0, -roll || 0];
  const target = tune.parts?.[other] || {};
  if (target.donor) return tune;
  const copy = { ...target, motion: from.motion ?? 1, sync: from.sync ?? 0, offset: flip(from.offset), bend: [...(from.bend || [])],
    fixes: (from.fixes || []).map(fix => ({ ...fix, turn: -(fix.turn || 0) || 0, roll: -(fix.roll || 0) || 0 })) };
  if (/^leg/.test(key)) copy.plant = from.plant;
  if (copy.plant === undefined) delete copy.plant;
  if (Array.isArray(from.range)) copy.range = [...from.range];
  else delete copy.range;
  return withTunePart(tune, other, copy);
}

/** The parts All parts' Sync moves: own (not borrowed) parts with Follow All on. */
export function tuneSyncFollowers(tune, keys) {
  return keys.filter(key => !tune.parts?.[key]?.donor && tune.parts?.[key]?.follow !== false);
}

/** Sets Sync (-1..1) on the given parts. */
export function withTuneSync(tune, keys, sync) {
  return keys.reduce((next, key) => withTunePart(next, key, { ...(next.parts?.[key] || {}), sync }), tune);
}

export function tuneHasEdits(tune) {
  return !!tune && (Object.keys(tune.parts || {}).some(key => changesMotion(tune.parts[key])));
}

/** The recipient lane always covers T. A borrowed part carries its corrections on its clip lane.
 * `rangeKey`: the selected own part, whose range (when its slider changes apply) the lane shows. */
export function tuneBodyLane(tune,label,length,rangeKey = null,looping = false) {
  const fixes = Object.entries(tune.parts).flatMap(([key,part]) => part.donor ? [] :
    (part.fixes || []).map((fix,index) => ({...fix,key,index})));
  const lane = { id:'body',label,title:label,blocks:[{from:0,to:length}],fixes };
  if (rangeKey == null || tune.parts[rangeKey]?.donor) return lane;
  const [from,to] = tuneRange(tune.parts[rangeKey]?.range,length) || [0,length];
  return { ...lane, range:{ from,to,looping } };
}

/** Sets when a part's slider changes apply ([from, to] ms); the whole animation clears it. */
export function withTuneRange(tune, key, range, length) {
  const { range: old, ...rest } = tune.parts?.[key] || {}, span = tuneRange(range, length);
  return withTunePart(tune, key, span ? { ...rest, range: span } : rest);
}

/** One key per animation: its name and interval. */
export function tuneSequenceKeys(sequences) {
  return (sequences || []).map(s => [s.Name, s.Interval?.[0], s.Interval?.[1]].join('|'));
}

/** Where the animation at `index` of the old list is now, or null when it is gone or not unique. */
export function movedSequence(oldKeys, newKeys, index) {
  const key = oldKeys[index], once = (list, k) => list.indexOf(k) === list.lastIndexOf(k);
  if (key == null || !once(oldKeys, key) || !once(newKeys, key)) return null;
  const to = newKeys.indexOf(key);
  return to < 0 ? null : to;
}

/** Unsaved tunes follow their animation when the list changes; a tune whose animation is gone is dropped. */
export function remapTunes(tunes, oldKeys, newKeys) {
  const next = {};
  for (const [index, tune] of Object.entries(tunes || {})) {
    const to = movedSequence(oldKeys, newKeys, Number(index));
    if (to != null) next[to] = { ...tune, sequence: to };
  }
  return next;
}
