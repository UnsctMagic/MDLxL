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
