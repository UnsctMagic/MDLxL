import { tuneRecipe } from './anim-tune.js';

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

function cleanTunePart(part) {
  if (!part) return null;
  const changed = (part.motion ?? 1) !== 1 || part.offset?.some(Boolean) || part.bend?.some(Boolean)
    || part.fixes?.length || part.plant === false || part.grip === false || part.donor;
  return changed ? part : null;
}

export function withTunePart(tune, key, edit) {
  const parts = { ...tune.parts };
  const updated = cleanTunePart(edit);
  if (updated) parts[key] = updated;
  else delete parts[key];
  return { ...tune, parts };
}

export function tuneHasEdits(tune) {
  return !!tune && (Object.keys(tune.parts || {}).some(key => cleanTunePart(tune.parts[key])) || Object.values(tune.on || {}).some(Boolean));
}

/** The recipient lane always covers T. A borrowed part carries its corrections on its clip lane. */
export function tuneBodyLane(tune,label,length) {
  const fixes = Object.entries(tune.parts).flatMap(([key,part]) => part.donor ? [] :
    (part.fixes || []).map((fix,index) => ({...fix,key,index})));
  const hits = tune.on?.hits ? ['thunks','flinches'].flatMap(kind =>
    (tune.feel?.[kind] || []).map((time,index) => ({ kind,index,time }))) : [];
  return { id:'body',label,title:label,blocks:[{from:0,to:length}],fixes,hits };
}

export function changeTuneHit(tune,hit,time,length) {
  const marks = [...tune.feel[hit.kind]];
  if (time == null) marks.splice(hit.index,1);
  else marks[hit.index] = Math.round(Math.max(0,Math.min(length,time)));
  return {...tune,feel:{...tune.feel,[hit.kind]:marks}};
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
