import { TEAM_COLORS } from './team-colors.js';
import { gamePathKey } from './game-path.js';
import { visitTextureReferences } from './texture-references.js';

export const MATERIAL_PRESETS = ['Team Color Overlay', 'Color Tint', 'Team Color'];
export const MATERIAL_FILTER_MODES = ['None', 'Transparent', 'Alpha', 'Add', 'Add Alpha', 'Modulate', 'Modulate2x'];
export const tintTexturePath = index => `ReplaceableTextures\\TeamColor\\TeamColor${String(index ?? 24).padStart(2, '0')}.blp`;
const colorIndex = texture => TEAM_COLORS.findIndex(color => !texture?.ReplaceableId && gamePathKey(texture?.Image) === gamePathKey(tintTexturePath(color.index)));
const texture = (model, layer) => model.Textures?.[layer?.TextureID];
const sameTexture = (left, right) => !!left && !!right && (left.ReplaceableId || 0) === (right.ReplaceableId || 0) && gamePathKey(left.Image) === gamePathKey(right.Image);
const isBaseLayer = (model, layer) => {
  if (typeof layer?.TextureID !== 'number') return !!layer?.TextureID?.Keys;
  const info = texture(model, layer);
  return !!(info?.Image && !info.ReplaceableId && colorIndex(info) < 0);
};
const isLegacyTintStack = (model, layers) => layers.length === 3 && layers[0].FilterMode === 0 && layers[1].FilterMode === 3 && layers[2].FilterMode === 5 &&
  JSON.stringify(layers[0].TextureID) === JSON.stringify(layers[2].TextureID) &&
  (texture(model, layers[1])?.ReplaceableId === 1 || colorIndex(texture(model, layers[1])) >= 0);
const isModulateTintStack = (model, layers) => layers.length === 2 && layers[0].FilterMode === 0 && layers[1].FilterMode === 6 &&
  isBaseLayer(model, layers[0]) && colorIndex(texture(model, layers[1])) >= 0;
const materialSettings = new WeakMap();
const addedTintTextures = new WeakMap();

export function materialPreset(model, materialID) {
  const layers = model.Materials?.[materialID]?.Layers || [];
  if (layers.length === 2 && texture(model, layers[0])?.ReplaceableId === 1 && layers[0].FilterMode === 0 && layers[1].FilterMode === 2) return { preset: 'Team Color', tint: 0 };
  if (isModulateTintStack(model, layers) && layers[0].Shading === 16 && layers[1].Shading === 17 && layers[0].Alpha === 1 && layers[1].Alpha === 1) {
    return { preset: 'Color Tint', tint: colorIndex(texture(model, layers[1])) };
  }
  if (layers.length === 3 && layers[0].FilterMode === 0 && layers[2].FilterMode === 5 &&
      JSON.stringify(layers[0].TextureID) === JSON.stringify(layers[2].TextureID) && layers[1].FilterMode === 3 && layers[0].Shading === 16 && layers[2].Shading === 16 && layers[1].Shading === 0 &&
      layers[0].Alpha === 1 && layers[2].Alpha === 1 && Math.abs(layers[1].Alpha - 0.05) < 1e-7) {
    if (texture(model, layers[1])?.ReplaceableId === 1) return { preset: 'Team Color Overlay', tint: 0 };
    const tint = colorIndex(texture(model, layers[1]));
    if (tint >= 0) return { preset: 'Color Tint', tint };
  }
  if (layers.length && layers.every(layer => texture(model, layer)?.Image && !texture(model, layer).ReplaceableId && (layer.FilterMode ?? 0) === (layers[0].FilterMode ?? 0))) {
    return { preset: MATERIAL_FILTER_MODES[layers[0].FilterMode ?? 0] || '', tint: 0 };
  }
  return { preset: '', tint: 0 };
}

function ensureTexture(model, definition, trackTint = false) {
  const index = model.Textures.findIndex(item => sameTexture(item, definition));
  if (index >= 0) return index;
  const created = model.Textures.push(definition) - 1;
  if (trackTint && colorIndex(definition) >= 0) {
    let added = addedTintTextures.get(model);
    if (!added) { added = new Set(); addedTintTextures.set(model, added); }
    added.add(gamePathKey(definition.Image));
  }
  return created;
}

function pruneUnusedTintTextures(model) {
  const added = addedTintTextures.get(model);
  if (!added?.size || !model.Textures?.length) return;
  const used = new Set();
  visitTextureReferences(model, id => {
    if (Number.isFinite(id) && id >= 0) used.add(Math.round(id));
  });
  const removed = new Set();
  for (let id = 0; id < model.Textures.length; id++) {
    const item = model.Textures[id];
    if (!used.has(id) && colorIndex(item) >= 0 && added.has(gamePathKey(item.Image))) removed.add(id);
  }
  if (!removed.size) return;
  const indexMap = new Map();
  model.Textures = model.Textures.filter((_, id) => {
    if (removed.has(id)) return false;
    indexMap.set(id, indexMap.size);
    return true;
  });
  visitTextureReferences(model, (id, set) => {
    if (Number.isInteger(id) && indexMap.has(id) && indexMap.get(id) !== id) set(indexMap.get(id));
  });
}

function snapshotMaterial(model, material) {
  const textures = new Map();
  visitTextureReferences({ Materials: [material] }, id => {
    const rounded = Number.isFinite(id) ? Math.round(id) : -1;
    if (rounded >= 0 && model.Textures?.[rounded] && !textures.has(rounded)) {
      textures.set(rounded, structuredClone(model.Textures[rounded]));
    }
  });
  return { material: structuredClone(material), textures };
}

function restoreMaterialSnapshot(model, material, snapshot) {
  const restored = structuredClone(snapshot.material);
  visitTextureReferences({ Materials: [restored] }, (id, set) => {
    if (!Number.isInteger(id)) return;
    const saved = snapshot.textures.get(id);
    if (!saved) return;
    if (colorIndex(saved) >= 0) {
      set(ensureTexture(model, structuredClone(saved), true));
      return;
    }
    const found = model.Textures.findIndex(item => sameTexture(item, saved));
    if (found >= 0) set(found);
  });
  for (const key of Object.keys(material)) delete material[key];
  Object.assign(material, restored);
}

/** Apply one image filter, Modulate2x Color Tint, or the archer armor/team-color stack. */
export function applyMaterialPreset(model, materialID, preset, tint = 0) {
  if (!preset) return false;
  const filterMode = MATERIAL_FILTER_MODES.indexOf(preset);
  if (!MATERIAL_PRESETS.includes(preset) && filterMode < 0) throw Error('Unknown material preset.');
  const material = model.Materials?.[materialID];
  if (!material) throw Error('Choose a material first.');
  const isBase = layer => isBaseLayer(model, layer);
  const base = material.Layers.find(isBase);
  if (!base) throw Error('Choose a base texture for this material before applying a material preset.');
  const color = TEAM_COLORS[tint];
  if (preset === 'Color Tint' && !color) throw Error('Choose an available tint color.');
  const remembered = materialSettings.get(material) || { active: '', settings: new Map() };
  const previous = materialPreset(model, materialID).preset || remembered.active;
  const returning = previous !== preset && remembered.settings.get(preset);
  if (previous && previous !== preset) remembered.settings.set(previous, snapshotMaterial(model, material));
  remembered.active = preset;
  materialSettings.set(material, remembered);
  if (returning) {
    restoreMaterialSnapshot(model, material, returning);
    pruneUnusedTintTextures(model);
    return true;
  }
  if (filterMode >= 0) {
    const layers = material.Layers;
    // Direct filters replace the generated team/tint stack, but an authored
    // image stack (including repeated glow passes) keeps every layer.
    const teamStack = layers.length === 2 && texture(model, layers[0])?.ReplaceableId === 1 && layers[0].FilterMode === 0 && layers[1].FilterMode === 2;
    const tintStack = isLegacyTintStack(model, layers) || isModulateTintStack(model, layers);
    if (teamStack || tintStack) material.Layers = [{ ...structuredClone(base), FilterMode: filterMode }];
    else for (const layer of layers) if (isBase(layer)) layer.FilterMode = filterMode;
    pruneUnusedTintTextures(model);
    return true;
  }
  const textureID = ensureTexture(model, preset === 'Color Tint'
    ? { Image: tintTexturePath(color.index), ReplaceableId: 0, Flags: 0 }
    : { Image: '', ReplaceableId: 1, Flags: 0 }, preset === 'Color Tint');
  if (preset === 'Team Color') {
    material.Layers = [{ FilterMode: 0, Shading: (base.Shading & 16) | 1, TextureID: textureID, CoordId: base.CoordId || 0, Alpha: 1 }, { ...structuredClone(base), FilterMode: 2 }];
  } else if (preset === 'Color Tint') {
    // Modulate2x (2 * base * tint) preserves texture contrast and shading while
    // visibly tinting across all 25 team colours in WC3, 3D previews and UV backdrop.
    material.Layers = [
      { ...structuredClone(base), FilterMode: 0, Shading: 16, Alpha: 1 },
      { FilterMode: 6, Shading: 17, TextureID: textureID, TVertexAnimId: null, CoordId: base.CoordId || 0, Alpha: 1 },
    ];
  } else {
    material.Layers = [
      { ...structuredClone(base), FilterMode: 0, Shading: 16, Alpha: 1 },
      { FilterMode: 3, Shading: 0, TextureID: textureID, TVertexAnimId: null, CoordId: base.CoordId || 0, Alpha: 0.05 },
      { ...structuredClone(base), FilterMode: 5, Shading: 16, Alpha: 1 },
    ];
  }
  pruneUnusedTintTextures(model);
  return true;
}

/** A tint's opaque and modulate passes always sample the same base texture. */
export function setMaterialLayerTexture(material, layerIndex, value) {
  const layers = material.Layers;
  const linked = (layerIndex === 0 || layerIndex === 2) && layers.length === 3 &&
    layers[0].FilterMode === 0 && layers[1].FilterMode === 3 && layers[2].FilterMode === 5 &&
    JSON.stringify(layers[0].TextureID) === JSON.stringify(layers[2].TextureID);
  material.Layers[layerIndex].TextureID = structuredClone(value);
  if (linked) material.Layers[layerIndex === 0 ? 2 : 0].TextureID = structuredClone(value);
}
