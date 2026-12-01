import themes from './application-themes.json' with { type: 'json' };
import { normalizeTreeAppearance, treeAppearanceForTheme, rigNodeColorsForTheme } from './tree-appearance.js';
import { controllerAppearanceForTheme, normalizeControllerAppearance } from './controller-appearance.js';
import { normalizePaintAppearance } from './paint-appearance.js';

const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const number = (value, min, max, fallback) => value !== null && value !== '' && Number.isFinite(Number(value))
  ? Math.round(Math.max(min, Math.min(max, Number(value))) * 100) / 100 : fallback;
const choice = (value, choices, fallback) => choices.includes(value) ? value : fallback;
const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const geosetSetForTheme = theme => ({ style: 'compact', color: (themes[theme] || themes.light).accent });

// New and older appearance bundles get a Quadview palette derived from their
// own background, rather than importing another editor's colors.
function quadDefaults(background) {
  const rgb = [1, 3, 5].map(i => parseInt(background.color.slice(i, i + 2), 16));
  const contrast = rgb.reduce((a, b) => a + b, 0) > 384 ? 0 : 255;
  const mix = amount => '#' + rgb.map(value => Math.round(value + (contrast - value) * amount).toString(16).padStart(2, '0')).join('');
  return { background: { ...background }, grid: { enabled: true, spacing: 24, majorEvery: 4, thickness: 1, opacity: .55, majorOpacity: .85, minorColor: mix(.25), majorColor: mix(.45), axisColor: mix(.7) } };
}

// How bones, their connectors and the Bone influence view are drawn. The
// colours keep their rig identities while each preset owns its shades.
export const BONE_STYLES = Object.freeze(['cubes', 'diamond']);
export const BONE_CONNECTORS = Object.freeze(['shaded', 'tapered', 'cone', 'stick']);
export const WIRE_MODES = Object.freeze(['all', 'hidden-line']);
export const DEFAULT_BONE_APPEARANCE = Object.freeze({ style: 'cubes', connector: 'shaded', ...rigNodeColorsForTheme(), selected: '#ff0000', parent: '#000000', child: '#ffff00', thickness: 3, highlightThickness: 6, hoverNames: true });
export const boneAppearanceForTheme = theme => ({ ...DEFAULT_BONE_APPEARANCE, ...rigNodeColorsForTheme(theme) });
export const DEFAULT_BONE_INFLUENCE = Object.freeze({ opacity: .5, ghost: '#a9b6c1', direct: '#f08c1f', follow: '#facc80' });

const profile = (theme, value) => Object.freeze({
  controllers: Object.freeze(controllerAppearanceForTheme(theme)),
  tree: Object.freeze(treeAppearanceForTheme(theme)),
  geosetSet: Object.freeze(geosetSetForTheme(theme)),
  selectedGeoset: Object.freeze({ ...value.selectedGeoset }),
  otherGeoset: Object.freeze({ ...value.otherGeoset }),
  selectedVertex: Object.freeze({ ...value.selectedVertex }),
  unselectedVertex: Object.freeze({ ...value.unselectedVertex }),
  background: Object.freeze({ ...value.background }),
  quadView: Object.freeze({ background: Object.freeze({ ...value.background }), grid: Object.freeze(quadDefaults(value.background).grid) }),
  xrayVertices: value.xrayVertices === true,
  bones: Object.freeze(boneAppearanceForTheme(theme)),
  wireMode: 'all',
  boneInfluence: DEFAULT_BONE_INFLUENCE,
  geosetHighlight: Object.freeze({ color: theme === 'light' ? '#39ff14' : controllerAppearanceForTheme(theme).color, type: 'wire-vertices', viaView: true, viaSelection: true }),
});

// The Vanilla colors are sampled from the supplied MDLVis reference: its
// viewport is #cccccc, its clean vertex markers are #0000ff and the primary
// active wire is the screenshot's pale #e5ffe5.
export const BUILT_IN_VIEWPORT_PRESETS = Object.freeze({
  'mdlvis-vanilla': Object.freeze({ id: 'mdlvis-vanilla', name: 'Lordaeron', theme: 'light', appearance: profile('light', {
    selectedGeoset: { color: '#ffffff', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#e5ffe5', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#ff0000', size: 6, style: 'square' },
    unselectedVertex: { color: '#0000ff', size: 6, style: 'square' },
    background: { type: 'color', color: '#cccccc', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
  'blender-style': Object.freeze({ id: 'blender-style', name: 'Blackrock', theme: 'dark', appearance: profile('dark', {
    selectedGeoset: { color: '#ff8a00', thickness: 1.5, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#707070', thickness: 1, opacity: 0.72, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#ff8a00', size: 5, style: 'circle' },
    unselectedVertex: { color: '#a8a8a8', size: 4, style: 'circle' },
    background: { type: 'color', color: '#181818', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
  'warm-graphite': Object.freeze({ id: 'warm-graphite', name: 'Ironforge', theme: 'warm-dark', appearance: profile('warm-dark', {
    selectedGeoset: { color: '#e6bd86', thickness: 1.5, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#a89f91', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#e6bd86', size: 6, style: 'square' },
    unselectedVertex: { color: '#eee8df', size: 4, style: 'square' },
    background: { type: 'color', color: '#262421', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
  'nord': Object.freeze({ id: 'nord', name: 'Northrend', theme: 'nord', appearance: profile('nord', {
    selectedGeoset: { color: '#88c0d0', thickness: 1.5, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#81a1c1', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#88c0d0', size: 6, style: 'square' },
    unselectedVertex: { color: '#d8dee9', size: 4, style: 'square' },
    background: { type: 'color', color: '#2e3440', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
  'solarized-light': Object.freeze({ id: 'solarized-light', name: 'Silvermoon', theme: 'solarized-light', appearance: profile('solarized-light', {
    selectedGeoset: { color: '#b34c1b', thickness: 1.5, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#657b83', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#b34c1b', size: 6, style: 'square' },
    unselectedVertex: { color: '#586e75', size: 4, style: 'square' },
    background: { type: 'color', color: '#fdf6e3', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
  'gruvbox-dark': Object.freeze({ id: 'gruvbox-dark', name: 'Durotar', theme: 'gruvbox-dark', appearance: profile('gruvbox-dark', {
    selectedGeoset: { color: '#fabd2f', thickness: 1.5, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#a89984', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#fabd2f', size: 6, style: 'square' },
    unselectedVertex: { color: '#b8bb26', size: 4, style: 'square' },
    background: { type: 'color', color: '#282828', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
  'catppuccin-mocha': Object.freeze({ id: 'catppuccin-mocha', name: 'Dalaran', theme: 'catppuccin-mocha', appearance: profile('catppuccin-mocha', {
    selectedGeoset: { color: '#cba6f7', thickness: 1.5, opacity: 1, style: 'solid', spacing: 3 },
    otherGeoset: { color: '#7f849c', thickness: 1, opacity: 1, style: 'solid', spacing: 3 },
    selectedVertex: { color: '#cba6f7', size: 6, style: 'square' },
    unselectedVertex: { color: '#89b4fa', size: 4, style: 'square' },
    background: { type: 'color', color: '#1e1e2e', imageData: '', imageName: '', display: 'fit', opacity: 0.7 },
    xrayVertices: false,
  }) }),
});

export const DEFAULT_VIEWPORT_PRESET_ID = 'mdlvis-vanilla';
export const DEFAULT_VIEWPORT_APPEARANCE = BUILT_IN_VIEWPORT_PRESETS[DEFAULT_VIEWPORT_PRESET_ID].appearance;
export const VIEWPORT_WIRE_STYLES = Object.freeze(['solid', 'dashed', 'dotted']);
export const VIEWPORT_VERTEX_STYLES = Object.freeze(['square', 'circle', 'diamond']);
export const GEOSET_HIGHLIGHT_TYPES = Object.freeze(['wire-vertices', 'wire', 'fill']);
export const VIEWPORT_BACKGROUND_DISPLAYS = Object.freeze(['fit', 'fill', 'stretch', 'center']);
export const MAX_VIEWPORT_PRESETS = 24;
export const MAX_VIEWPORT_BACKGROUND_DATA_LENGTH = 12_000_000;
/** The helper colours within preferences.visuals; the rest of visuals belongs to the Grid page. */
export const APPEARANCE_HELPER_KEYS = Object.freeze(['keyframe', 'activeKeyframe', 'bone', 'node', 'particle', 'event', 'selection', 'uvSelection', 'motionPath']);
/** The numbers in `visuals` that belong to the look, with the limits preferences.js holds them to. */
const APPEARANCE_SIZES = Object.freeze({ occludedOpacity: [0, 1], keyframeSize: [4, 24], helperSize: [3, 18] });
export const APPEARANCE_SIZE_KEYS = Object.freeze(Object.keys(APPEARANCE_SIZES));
export const APPEARANCE_LOOK_KEYS = Object.freeze([...APPEARANCE_HELPER_KEYS, ...APPEARANCE_SIZE_KEYS]);
const EMITTER_MARKERS = Object.freeze(['pentagram', 'tetrahedron', 'cube']);
const hexColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function normalizeWire(value, fallback) {
  const input = record(value);
  return {
    color: color(input.color, fallback.color),
    thickness: number(input.thickness, 0.5, 4, fallback.thickness),
    opacity: number(input.opacity, 0, 1, fallback.opacity),
    style: choice(input.style, VIEWPORT_WIRE_STYLES, fallback.style),
    spacing: number(input.spacing, 2, 32, fallback.spacing ?? 3),
  };
}

function normalizeVertex(value, fallback) {
  const input = record(value);
  return {
    color: color(input.color, fallback.color),
    size: number(input.size, 2, 16, fallback.size),
    style: choice(input.style, VIEWPORT_VERTEX_STYLES, fallback.style),
  };
}

function normalizeBones(value, fallback) {
  const input = record(value), base = { ...DEFAULT_BONE_APPEARANCE, ...record(fallback) };
  // Older styles coupled round markers to cone/stick links. Keep the links,
  // replacing only the round markers with the default cube.
  const legacyConnector = input.style === 'joint' ? 'cone' : input.style === 'stick' ? 'stick' : null;
  return {
    style: choice(input.style, BONE_STYLES, choice(base.style, BONE_STYLES, 'cubes')),
    connector: legacyConnector || choice(input.connector, BONE_CONNECTORS, base.connector),
    ...Object.fromEntries(['bone', 'root', 'helper', 'ref', 'selected', 'parent', 'child'].map(key => [key, color(input[key], base[key])])),
    thickness: number(input.thickness, 1, 12, base.thickness), highlightThickness: number(input.highlightThickness, 1, 16, base.highlightThickness),
    hoverNames: typeof input.hoverNames === 'boolean' ? input.hoverNames : base.hoverNames !== false,
  };
}

function normalizeBoneInfluence(value, fallback) {
  const input = record(value), base = { ...DEFAULT_BONE_INFLUENCE, ...record(fallback) };
  return { opacity: number(input.opacity, .05, .95, base.opacity), ...Object.fromEntries(['ghost', 'direct', 'follow'].map(key => [key, color(input[key], base[key])])) };
}

function normalizeBackground(value, fallback) {
  const input = record(value);
  const imageData = typeof input.imageData === 'string' && input.imageData.length <= MAX_VIEWPORT_BACKGROUND_DATA_LENGTH && /^data:image\/(?:png|jpeg|webp);base64,/i.test(input.imageData) ? input.imageData : '';
  return {
    type: input.type === 'image' && imageData ? 'image' : 'color',
    color: color(input.color, fallback.color),
    imageData,
    imageName: typeof input.imageName === 'string' ? input.imageName.replace(/[\u0000-\u001f]/g, '').slice(0, 260) : '',
    display: choice(input.display, VIEWPORT_BACKGROUND_DISPLAYS, fallback.display),
    opacity: number(input.opacity, 0, 1, fallback.opacity),
  };
}

export function normalizeViewportAppearance(value, fallback = DEFAULT_VIEWPORT_APPEARANCE) {
  const input = record(value), base = record(fallback);
  const background = normalizeBackground(input.background, base.background || DEFAULT_VIEWPORT_APPEARANCE.background);
  const quad = record(input.quadView), grid = record(quad.grid), defaults = quadDefaults(background);
  const highlight = record(input.geosetHighlight), highlightBase = base.geosetHighlight || DEFAULT_VIEWPORT_APPEARANCE.geosetHighlight;
  const viaView = typeof highlight.viaView === 'boolean' ? highlight.viaView : highlightBase.viaView;
  const viaSelection = typeof highlight.viaSelection === 'boolean' ? highlight.viaSelection : highlightBase.viaSelection;
  const geosetSet = record(input.geosetSet), setBase = base.geosetSet || DEFAULT_VIEWPORT_APPEARANCE.geosetSet;
  return {
    geosetSet: { style: choice(geosetSet.style, ['compact', 'classic'], setBase.style), color: color(geosetSet.color, setBase.color) },
    controllers: normalizeControllerAppearance(input.controllers, base.controllers),
    tree: normalizeTreeAppearance(input.tree, base.tree || treeAppearanceForTheme()),
    selectedGeoset: normalizeWire(input.selectedGeoset, base.selectedGeoset || DEFAULT_VIEWPORT_APPEARANCE.selectedGeoset),
    otherGeoset: normalizeWire(input.otherGeoset, base.otherGeoset || DEFAULT_VIEWPORT_APPEARANCE.otherGeoset),
    selectedVertex: normalizeVertex(input.selectedVertex, base.selectedVertex || DEFAULT_VIEWPORT_APPEARANCE.selectedVertex),
    unselectedVertex: normalizeVertex(input.unselectedVertex, base.unselectedVertex || DEFAULT_VIEWPORT_APPEARANCE.unselectedVertex),
    geosetHighlight: { color: color(highlight.color, highlightBase.color), type: choice(highlight.type, GEOSET_HIGHLIGHT_TYPES, highlightBase.type), viaView: viaView || !viaSelection, viaSelection },
    background,
    quadView: {
      background: normalizeBackground(quad.background, defaults.background),
      grid: {
        enabled: typeof grid.enabled === 'boolean' ? grid.enabled : true,
        spacing: number(grid.spacing, 12, 96, defaults.grid.spacing),
        majorEvery: Math.round(number(grid.majorEvery, 2, 10, defaults.grid.majorEvery)),
        thickness: number(grid.thickness, .5, 4, defaults.grid.thickness),
        opacity: number(grid.opacity, 0, 1, defaults.grid.opacity),
        majorOpacity: number(grid.majorOpacity, 0, 1, defaults.grid.majorOpacity),
        minorColor: color(grid.minorColor, defaults.grid.minorColor),
        majorColor: color(grid.majorColor, defaults.grid.majorColor),
        axisColor: color(grid.axisColor, defaults.grid.axisColor),
      },
    },
    xrayVertices: typeof input.xrayVertices === 'boolean' ? input.xrayVertices : base.xrayVertices === true,
    bones: normalizeBones(input.bones, base.bones),
    wireMode: choice(input.wireMode, WIRE_MODES, base.wireMode || 'all'),
    boneInfluence: normalizeBoneInfluence(input.boneInfluence, base.boneInfluence),
  };
}

/** The rest of a saved look. A field an older preset lacks stays absent, and applying that preset leaves the setting alone. */
function normalizePresetLook(item) {
  const look = {}, helpers = record(item.visuals);
  // normalizePaintAppearance would keep an array that reads as a colour.
  const paint = Object.fromEntries(Object.entries(record(item.citadelPaint)).filter(([, value]) => typeof value !== 'object'));
  if (item.toolHighlight === '' || hexColor(item.toolHighlight)) look.toolHighlight = item.toolHighlight.toLowerCase();
  const visuals = Object.fromEntries(APPEARANCE_HELPER_KEYS.filter(key => hexColor(helpers[key])).map(key => [key, helpers[key].toLowerCase()]));
  for (const [key, [min, max]] of Object.entries(APPEARANCE_SIZES)) if (Number.isFinite(helpers[key]) && helpers[key] >= min && helpers[key] <= max) visuals[key] = helpers[key];
  if (Object.keys(visuals).length) look.visuals = visuals;
  if (Object.keys(paint).length) look.citadelPaint = normalizePaintAppearance(paint);
  if (EMITTER_MARKERS.includes(item.emitterMarker)) look.emitterMarker = item.emitterMarker;
  return look;
}

export function normalizeViewportPresets(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set(), names = new Set(), output = [];
  for (const item of value) {
    if (output.length >= MAX_VIEWPORT_PRESETS || !item || typeof item !== 'object') break;
    const id = typeof item.id === 'string' && /^custom-[a-z0-9_-]{1,80}$/i.test(item.id) ? item.id : '';
    const name = typeof item.name === 'string' ? item.name.trim().replace(/[\u0000-\u001f]/g, '').slice(0, 80) : '';
    if (!id || !name || ids.has(id) || names.has(name.toLowerCase())) continue;
    ids.add(id); names.add(name.toLowerCase());
    const theme = Object.hasOwn(themes, item.theme) ? item.theme : null;
    const appearance = normalizeViewportAppearance(item.appearance, { ...DEFAULT_VIEWPORT_APPEARANCE, geosetSet: geosetSetForTheme(theme), tree: treeAppearanceForTheme(theme), controllers: controllerAppearanceForTheme(theme), bones: boneAppearanceForTheme(theme) });
    output.push({ id, name, appearance, ...(theme ? { theme, accent: color(item.accent, themes[theme].accent) } : {}), ...normalizePresetLook(item) });
  }
  return output;
}

export function viewportPresetById(id, customPresets = []) {
  return BUILT_IN_VIEWPORT_PRESETS[id] || customPresets.find(preset => preset.id === id) || null;
}

export function backgroundImageRect(imageWidth, imageHeight, width, height, display = 'fit') {
  if (![imageWidth, imageHeight, width, height].every(value => Number.isFinite(value) && value > 0)) return null;
  if (display === 'stretch') return { x: 0, y: 0, width, height };
  if (display === 'center') return { x: (width - imageWidth) / 2, y: (height - imageHeight) / 2, width: imageWidth, height: imageHeight };
  const scale = display === 'fill' ? Math.max(width / imageWidth, height / imageHeight) : Math.min(width / imageWidth, height / imageHeight);
  const drawnWidth = imageWidth * scale, drawnHeight = imageHeight * scale;
  return { x: (width - drawnWidth) / 2, y: (height - drawnHeight) / 2, width: drawnWidth, height: drawnHeight };
}
