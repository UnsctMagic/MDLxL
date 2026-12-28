import { createResourceImporter } from './model-import.js';
import { TEXTURE_SLOTS } from './mdx-compatibility.js';
import { MODEL_COMMENTS_KEY, readModelComments, writeModelComments } from './model-comments.js';
import { versionConversionIssues, normalizeVersionFields, hdContentIssues, hdContentKind, clearHDMaterialSettings, HD_VIEW_ONLY_MESSAGE } from './model-version.js';
import { adaptPasteFormat } from './paste-format.js';
import { Buffer } from 'buffer';
import { parseMDL, generateMDL } from 'war3-model';
import { parseCompatibleMdx as parseMDX, generateCompatibleMdx as generateMDX, omitEmptyMdxNodeTracks } from './mdx-compatibility.js';
import { prepareCompatibleMdl, finishCompatibleMdl, formatGeneratedMdl, readMdlPivotPoints } from './mdl-compatibility.js';
import { canonicalizeSerializedNodeOrder, serializedNodes, SERIALIZED_NODE_COLLECTIONS } from './node-id-order.js';
import { plainTrackValues } from './plain-track-values.js';
import { assertModelEquivalent, formatSaveIssues, modelDifferenceReport } from './save-equivalence.js';
import { preserveMdxRecords, preserveMdlRecords } from './record-preservation.js';
import { parseMdx, SUPPORTED_FORMAT_VERSIONS, MDX_CHUNK_ORDER } from './mdx-container.js';
import { parseMdl, mdlStringEnd } from './mdl-lossless.js';
import { HistoryStore, createChanges, applyChanges } from './history-store.js';
import { prepareMdlEventObject, restoreMdxEventGlobalSequences, writeMdlEventGlobalSequences, writeMdxEventGlobalSequences } from './event-object-codec.js';
import { prepareMdlPopcornColors, restoreMdlPopcornRotations } from './popcorn-rotation-codec.js';
import { writeMdlUVSets } from './uv-coordinate-codec.js';
import { convertMdxGeosetColorTracks } from './geoset-color-codec.js';
import { geosetColorExportIssues, prepareGeosetAnimationColors, mdlDroppedGeosetColors } from './geoset-animation-defaults.js';
// Editor-only MDX chunks the game ignores (MDVI: MDLVis editor data). A format
// conversion may leave them out instead of refusing to save.
export const EDITOR_ONLY_CHUNKS = new Set(['MDVI']);
import {fxData,readFxData,writeFxData,isFxChunk} from './global-animation-data.js';
import { GEOSET_TABS_KEY, GEOSET_TAB_KEY, geosetTabsData, normalizeGeosetTabs, readGeosetTabs, writeGeosetTabs, isGeosetTabsChunk } from './geoset-tabs.js';
import { ANIMATION_SPEED_KEY, ANIMATION_SPEED_FRAME, ANIMATION_SPEED_EVENTS, stripAnimationSpeed, isAnimationSpeedChunk } from './animation-speed.js';
import { FORGE_ITEM_KEY, NO_MATERIAL } from './forge-clay.js';
import { keepsGeosetAnimationBounds } from './sequence-editor.js';

const V3 = (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]);
const clone = (value) => structuredClone(value);
export const NODE_TYPES = Object.freeze({
  Bone: ['Bones', 'BONE', 256], Helper: ['Helpers', 'HELP', 0],
  Attachment: ['Attachments', 'ATCH', 2048], Light: ['Lights', 'LITE', 512],
  EventObject: ['EventObjects', 'EVTS', 1024], CollisionShape: ['CollisionShapes', 'CLID', 8192],
  ParticleEmitter: ['ParticleEmitters', 'PREM', 4096],
  ParticleEmitter2: ['ParticleEmitters2', 'PRE2', 4096],
  RibbonEmitter: ['RibbonEmitters', 'RIBB', 16384],
  ParticleEmitterPopcorn: ['ParticleEmitterPopcorns', 'CORN', 4096],
});
const SECTION_TYPES = {
  Version: ['Version', 'VERS'], Info: ['Model', 'MODL'],
  Sequences: ['Sequences', 'SEQS'], GlobalSequences: ['GlobalSequences', 'GLBS'],
  Materials: ['Materials', 'MTLS'], Textures: ['Textures', 'TEXS'],
  TextureAnims: ['TextureAnims', 'TXAN'], Geosets: ['Geoset', 'GEOS'],
  GeosetAnims: ['GeosetAnim', 'GEOA'], PivotPoints: ['PivotPoints', 'PIVT'],
  Cameras: ['Camera', 'CAMS'], FaceFX: ['FaceFX', 'FAFX'], BindPoses: ['BindPose', 'BPOS'],
  Gliders: ['Glider', 'DILG'],
  ...Object.fromEntries(Object.entries(NODE_TYPES).map(([name, [key, tag]]) => [key, [name, tag]])),
};
const MDL_TO_KEY = Object.fromEntries(Object.entries(SECTION_TYPES).map(([k, v]) => [v[0], k]));
const nodeCollections = (model) => Object.values(NODE_TYPES).flatMap(([key]) => model[key] || []);
const fingerprint = (value) => JSON.stringify(value, (key, val) => {
  if ([GEOSET_TAB_KEY, ANIMATION_SPEED_KEY, ANIMATION_SPEED_FRAME, ANIMATION_SPEED_EVENTS].includes(key)) return undefined;
  if (ArrayBuffer.isView(val)) return { $type: val.constructor.name, $data: Array.from(val) };
  if (typeof val === 'number' && !Number.isFinite(val)) return { $number: String(val) };
  return val;
});
export const nodeCollectionKeys = new Set(Object.values(NODE_TYPES).map(([key]) => key));
// Node collections and PivotPoints alias the canonical Nodes list; diffs compare the canonical copy only.
export const ignoreHistoryAlias = (path) => path[0] === 'Nodes' || path.length === 3 && nodeCollectionKeys.has(path[0]) && path[2] === 'PivotPoint';
const ignoreSerializationAlias = path => ignoreHistoryAlias(path) || path[0] === GEOSET_TABS_KEY || path[0] === 'Geosets' && (path[2] === GEOSET_TAB_KEY || path[2] === FORGE_ITEM_KEY) || path.some(key => [ANIMATION_SPEED_KEY, ANIMATION_SPEED_FRAME, ANIMATION_SPEED_EVENTS].includes(key));
const pickSections = (model, keys) => Object.fromEntries([...keys].filter(key => key !== 'Nodes').map(key => [key, model[key]]));

export function emptyModel(version = 800, name = 'Untitled') {
  const model = {
    Version: version, Info: { Name: name, MinimumExtent: V3(), MaximumExtent: V3(), BoundsRadius: 0, BlendTime: 150 },
    Nodes: [],
  };
  for (const key of Object.keys(SECTION_TYPES)) if (!(key in model) && key !== 'Version') model[key] = [];
  return model;
}

/** Byte offsets are intentional: non-ASCII text, comments and line endings survive edits. */
export function scanMdlSections(input) {
  const bytes = Buffer.from(input);
  const sections = [];
  let start = -1, name = '', depth = 0, i = 0;
  while (i < bytes.length) {
    const c = bytes[i];
    if (c === 47 && bytes[i + 1] === 47) {
      i += 2; while (i < bytes.length && bytes[i] !== 10 && bytes[i] !== 13) i++;
    } else if (c === 47 && bytes[i + 1] === 42) {
      const end = bytes.indexOf(Buffer.from('*/'), i + 2);
      if (end < 0) throw new Error('Unterminated MDL block comment.');
      i = end + 2;
    } else if (c === 34) {
      const end = mdlStringEnd(bytes, i);
      if (end < 0) throw new Error('Unterminated MDL string.');
      i = end;
    } else if (c === 123) { depth++; i++; }
    else if (c === 125) {
      if (--depth < 0) throw new Error('Unmatched MDL closing brace.');
      i++;
      if (depth === 0 && start >= 0) {
        // Raw GEOA bits belong to this record even though MDL stores them in
        // a closing-line comment. Surgical saves must replace it with the owner.
        if (name === 'GeosetAnim') {
          let lineEnd = i;
          while (lineEnd < bytes.length && bytes[lineEnd] !== 10 && bytes[lineEnd] !== 13) lineEnd++;
          if (/^[\t ]*\/\/ MDLXL_RAW_MDX_V1: Flags [0-9]+[\t ]*$/.test(bytes.subarray(i, lineEnd).toString('utf8'))) i = lineEnd;
        }
        sections.push({ name, key: MDL_TO_KEY[name], start, end: i }); start = -1;
      }
    } else if (depth === 0 && start < 0 && ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95)) {
      start = i++;
      while (i < bytes.length && /[A-Za-z0-9_]/.test(String.fromCharCode(bytes[i]))) i++;
      name = bytes.subarray(start, i).toString('ascii');
    } else i++;
  }
  if (depth !== 0) throw new Error('Unterminated MDL section.');
  if (start >= 0) throw new Error(`Incomplete MDL section ${name}.`);
  return sections;
}

function stripBlockComments(text) {
  // Only used for semantic decoding; source bytes remain untouched.
  return text.replace(/"[^"]*"|\/\*[\s\S]*?\*\//g, (match) => match.startsWith('/*') ? ' ' : match);
}
// The upstream writer emits one empty triangle group; its parser rejects that.
// Zero groups represent an editable geoset containing loose points correctly.
function emptyFaceGroups(text) {
  return text.replace(/"(?:\\.|[^"\\])*"|Faces\s+1\s+0\s*\{\s*Triangles\s*\{\s*\{\s*\},?\s*\}\s*\}/g, match => match.startsWith('"') ? match : 'Faces 0 0 { Triangles { } }');
}
function decodeMdl(bytes, sections) {
  // war3-model assumes a node exists at each pivot index when parsing MDL.
  // Parse pivots separately so valid sparse object IDs remain stable after deletion.
  const eventGlobals = new Map();
  const body = sections.filter((s) => s.key && s.key !== 'PivotPoints').map((s) => {
    let source = bytes.subarray(s.start, s.end);
    if (s.key === 'EventObjects') {
      const prepared = prepareMdlEventObject(source); source = prepared.bytes;
      if (prepared.globalSeqId != null) eventGlobals.set(prepared.objectId, prepared.globalSeqId);
    }
    return stripBlockComments(source.toString('utf8'));
  }).join('\n');
  const compatible = prepareCompatibleMdl(emptyFaceGroups(body));
  const model = parseMDL(compatible.text);
  compatible.restore(model);
  for (const node of model.ParticleEmitters || []) node.Flags |= 4096;
  restoreMdlPopcornRotations(bytes, sections, model);
  for (const event of model.EventObjects || []) if (eventGlobals.has(event.ObjectId)) event.GlobalSeqId = eventGlobals.get(event.ObjectId);
  // MDL expresses the color flag by including Color; it has no separate flag
  // token. war3-model reads that property but leaves Flags at zero. MDX has an
  // explicit flag and must retain it, so infer this only on the MDL decode path.
  for (const anim of model.GeosetAnims || []) if (anim.Color != null) anim.Flags = (anim.Flags || 0) | 2;
  const pivots = sections.filter((s) => s.key === 'PivotPoints');
  if (pivots.length) {
    model.PivotPoints = readMdlPivotPoints(bytes.subarray(pivots.at(-1).start, pivots.at(-1).end));
  }
  normalizeModel(model);
  return model;
}
function normalizeModel(model, previous) {
  for (const key of Object.keys(SECTION_TYPES)) {
    if (key !== 'Version' && key !== 'Info' && model[key] == null) model[key] = [];
  }
  model.Nodes = [];
  for (const node of nodeCollections(model)) {
    const id = node.ObjectId;
    if (!Number.isInteger(id) || id < 0 || id > 1000000) continue;
    if (node.Parent === undefined) node.Parent = null;
    const previousNode = previous?.Nodes?.[id];
    const oldPivot = previous?.PivotPoints?.[id];
    const nodePivotChanged = previousNode && fingerprint(previousNode.PivotPoint) !== fingerprint(node.PivotPoint);
    const arrayPivotChanged = oldPivot && fingerprint(oldPivot) !== fingerprint(model.PivotPoints[id]);
    if (nodePivotChanged && !arrayPivotChanged) model.PivotPoints[id] = node.PivotPoint;
    if (!model.PivotPoints[id]) model.PivotPoints[id] = node.PivotPoint || V3();
    node.PivotPoint = model.PivotPoints[id];
    model.Nodes[id] = node;
  }
  // Pivot arrays require entries for unused IDs too; these are reserved zero pivots.
  for (let i = 0; i < model.PivotPoints.length; i++) model.PivotPoints[i] ||= V3();
  const visited = new Set();
  function normalizeTracks(value) {
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || visited.has(value)) return;
    visited.add(value);
    if (Array.isArray(value.Keys)) {
      if (value.GlobalSeqId === undefined) value.GlobalSeqId = null;
      // Keyframe values and tangents do not contain nested animation tracks.
      // Normalize track metadata once without visiting every baked sample.
      return;
    }
    // A stored base belongs to an animated field only (writers ignore it
    // otherwise). Drop it once the field is static or gone so no leftover
    // survives the edit, e.g. a colour that stopped being animated.
    const defaults = value._MdxDefaults;
    if (defaults && typeof defaults === 'object' && !ArrayBuffer.isView(defaults)) {
      for (const key of Object.keys(defaults)) if (!Array.isArray(value[key]?.Keys)) delete defaults[key];
      if (!Object.keys(defaults).length) delete value._MdxDefaults;
    }
    for (const child of Object.values(value)) normalizeTracks(child);
  }
  normalizeTracks(model);
  for (const material of model.Materials) for (const layer of material.Layers || []) {
    if (layer.TVertexAnimId === undefined) layer.TVertexAnimId = null;
    layer.CoordId ??= 0; layer.FilterMode ??= 0; layer.Shading ??= 0;
  }
  for (const node of model.Bones) { node.GeosetId ??= null; node.GeosetAnimId ??= null; }
  for (const node of model.Lights) { node.QuadraticFalloff ??= 0.0005; node.LinearFalloff ??= 0; node.Damping ??= 0.00001; }
  for (const [i, geoset] of model.Geosets.entries()) {
    // Cheap count check first: comparing face lists as text costs tens of ms per edit on big models.
    if (previous && geoset.PrimitiveCounts && Array.from(geoset.PrimitiveCounts).reduce((sum,n)=>sum+n,0) !== geoset.Faces.length && fingerprint(previous.Geosets[i]?.Faces) !== fingerprint(geoset.Faces)) {
      geoset.PrimitiveTypes = Uint32Array.of(4); geoset.PrimitiveCounts = Uint32Array.of(geoset.Faces.length);
    }
  }
  // The MDL writer omits these zero-valued emitter fields. Its parser leaves
  // them absent, but the MDX writer requires numbers (undefined becomes NaN).
  for (const node of model.ParticleEmitters2) for (const field of ['TailLength', 'Time', 'LifeSpan', 'PriorityPlane', 'ReplaceableId', 'Rows', 'Columns']) node[field] ??= 0;
  for (const node of model.ParticleEmitters) for (const field of ['EmissionRate','Gravity','Longitude','Latitude','LifeSpan','InitVelocity']) node[field] ??= 0;
  for (const node of model.ParticleEmitterPopcorns) {
    for (const field of ['LifeSpan','EmissionRate','Speed','Alpha']) node[field] ??= 1;
    node.ReplaceableId ??= 0; node.Path ??= ''; node.AnimVisibilityGuide ??= ''; node.Color ??= V3(1,1,1);
  }
  for (const node of model.RibbonEmitters) {
    node.HeightAbove ??= 0; node.HeightBelow ??= 0; node.Alpha ??= 1; node.TextureSlot ??= 0;
  }
  for (const item of [model.Info, ...model.Sequences, ...model.Geosets, ...model.Geosets.flatMap(g=>g.Anims || [])]) if (item) {
    item.MinimumExtent ||= V3(); item.MaximumExtent ||= V3(); item.BoundsRadius ??= 0;
  }
  if (model.Info) model.Info.BlendTime ??= 150;
  for (const texture of model.Textures) { texture.Image ??= ''; texture.ReplaceableId ??= 0; texture.Flags ??= 0; }
  for (const node of model.ParticleEmitters2) node.Squirt = !!node.Squirt;
  updateCounts(model);
  normalizeGeosetTabs(model);
}

function surgicalMdl(original, sections, generated, keys) {
  const fresh = scanMdlSections(generated);
  const replacements = new Map();
  for (const key of keys) replacements.set(key, Buffer.concat(fresh.filter((s) => s.key === key).flatMap((s) => [generated.subarray(s.start, s.end), Buffer.from('\n')])));
  // As in MDX, a section new to this file goes before the first later one
  // instead of after PivotPoints at the end of the text.
  const order = new Map(); fresh.forEach((section, index) => { if (section.key && !order.has(section.key)) order.set(section.key, index); });
  const present = new Set(sections.map(section => section.key));
  const pending = [...replacements.keys()].filter(key => !present.has(key) && replacements.get(key).length).sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity));
  const parts = []; const inserted = new Set(); let cursor = 0;
  for (const section of sections) {
    if (pending.length && order.has(section.key) && (order.get(pending[0]) ?? Infinity) < order.get(section.key)) {
      parts.push(original.subarray(cursor, section.start)); cursor = section.start;
      while (pending.length && (order.get(pending[0]) ?? Infinity) < order.get(section.key)) { const key = pending.shift(); parts.push(replacements.get(key)); inserted.add(key); }
    }
    if (!replacements.has(section.key)) continue;
    parts.push(original.subarray(cursor, section.start));
    if (!inserted.has(section.key)) { parts.push(replacements.get(section.key)); inserted.add(section.key); }
    cursor = section.end;
  }
  parts.push(original.subarray(cursor));
  for (const [key, bytes] of replacements) if (!inserted.has(key) && bytes.length) parts.push(Buffer.from('\n'), bytes);
  const output = Buffer.concat(parts);
  return orderMdlNodes(output);
}
function orderMdlNodes(output) {
  // A newly introduced node family may have been appended after PivotPoints.
  // Retera resolves MDL references by encounter order, so place the resulting
  // node blocks in the same order used by the export snapshot.
  const nodes = scanMdlSections(output).filter(section => nodeCollectionKeys.has(section.key));
  const ordered = [...nodes].sort((a, b) => SERIALIZED_NODE_COLLECTIONS.indexOf(a.key) - SERIALIZED_NODE_COLLECTIONS.indexOf(b.key));
  const reordered = []; let cursor = 0;
  nodes.forEach((section, index) => { const from = ordered[index]; reordered.push(output.subarray(cursor, section.start), output.subarray(from.start, from.end)); cursor = section.end; });
  reordered.push(output.subarray(cursor));
  return Buffer.concat(reordered);
}
function surgicalMdx(original, container, generated, keys) {
  const fresh = parseMdx(generated);
  if (fresh.hasErrors) throw new Error('Generated MDX has an invalid chunk structure.');
  const tags = new Set(keys.map((key) => SECTION_TYPES[key][1]));
  const replacements = new Map([...tags].map((tag) => [tag, Buffer.concat(fresh.chunks.filter((chunk) => chunk.tag === tag).map((chunk) => generated.subarray(chunk.offset, chunk.payloadOffset + chunk.declaredSize)))]));
  // A section new to this file goes to its place in the game's order, before
  // the first later section. MdlVis reads GLBS only after SEQS (a GLBS at the
  // end made it hang), and the game reads node sections in file order: a
  // collision or ribbon section before the bones turns the mesh into spikes in
  // game. Node sections an earlier save put before the materials or geosets
  // are moved back the same way, so saving repairs such a file.
  const rank = tag => MDX_CHUNK_ORDER.indexOf(tag), lastSetup = rank('GEOA');
  const setupEnd = container.chunks.reduce((end, chunk, index) => rank(chunk.tag) >= 0 && rank(chunk.tag) <= lastSetup ? index : end, -1);
  const misplaced = new Set(container.chunks.filter((chunk, index) => index < setupEnd && rank(chunk.tag) > lastSetup).map(chunk => chunk.tag));
  const bytesOf = chunk => tags.has(chunk.tag) ? replacements.get(chunk.tag) : original.subarray(chunk.offset, chunk.payloadOffset + chunk.declaredSize);
  const present = new Set(container.chunks.map(chunk => chunk.tag));
  const parts = container.chunks.filter(chunk => !misplaced.has(chunk.tag)).map(chunk => ({ tag: chunk.tag, bytes: bytesOf(chunk) }));
  const placing = [
    ...container.chunks.filter(chunk => misplaced.has(chunk.tag)).map(chunk => ({ tag: chunk.tag, bytes: bytesOf(chunk) })),
    ...[...tags].filter(tag => !present.has(tag)).map(tag => ({ tag, bytes: replacements.get(tag) })),
  ].sort((a, b) => (rank(a.tag) < 0 ? Infinity : rank(a.tag)) - (rank(b.tag) < 0 ? Infinity : rank(b.tag)));
  for (const part of placing) {
    const at = rank(part.tag) < 0 ? -1 : parts.findIndex(chunk => rank(chunk.tag) > rank(part.tag));
    if (at < 0) parts.push(part); else parts.splice(at, 0, part);
  }
  return Buffer.concat([original.subarray(0, 4), ...parts.map(part => part.bytes), container.trailingBytes]);
}

export class EditorDocument {
  constructor(input, name = 'Untitled.mdl', options = {}) {
    this.name = name;
    this.revision = 0;
    this.history = [];
    this._historyStore = new HistoryStore(options.history);
    this._serializedStates = new WeakMap();
    this._loadSource(input);
    this.model = emptyModel(this.version || 800, name);
    this.readOnly = this._sourceErrors.length > 0 || !SUPPORTED_FORMAT_VERSIONS.includes(this.version);
    if (!this.readOnly) {
      try {
        this.model = this.format === 'mdx' ? parseMDX(this._original) : decodeMdl(this._original, this._sections);
        if (this.format === 'mdx') {
          restoreMdxEventGlobalSequences(this._original, this.model);
          this.model.GeosetAnims = convertMdxGeosetColorTracks(this.model.GeosetAnims);
        }
        normalizeModel(this.model);
        const comments = readModelComments(this._original, this.format);
        if (comments) this.model[MODEL_COMMENTS_KEY] = comments;
        this._sourceWarnings.push(...readFxData(this._original,this.format,this.model,this._container));
        this._sourceWarnings.push(...readGeosetTabs(this._original, this.format, this.model, this._container));
      } catch (error) {
        this.readOnly = true;
        this._sourceErrors.push({ severity: 'error', code: 'SEMANTIC_DECODE_FAILED', message: `Editing unavailable: ${error.message}. The original file can still be copied exactly.` });
      }
    }
    // HD content is decoded for viewing only; editing and saving stay disabled.
    // allowHD is for internal decode checks and asset indexing, never user files.
    this.hdViewOnly = this.hdBorderline = false;
    if (!options.allowHD && !this.readOnly && hdContentIssues(this.model).length) this._viewOnlyHD();
    // decodeOnly: the caller only reads .model (see decodedModel); it skips the two full copies below.
    this._savedModel = options.decodeOnly ? this.model : clone(this.model);
    // One committed shadow supports closed-over inspector edits and rollback.
    // Each successful edit updates only its changed paths; history retains deltas.
    this._committedModel = options.decodeOnly ? this.model : clone(this.model);
    this._dirtyCandidates = new Set(Object.keys(this.model));
    this._trackedModel = this.model;
    this._recoverySavedChanges = [];
  }
  _loadSource(input) {
    this._original = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input instanceof ArrayBuffer ? new Uint8Array(input) : input);
    this.format = this._original.subarray(0, 4).toString('ascii') === 'MDLX' ? 'mdx' : 'mdl';
    this._container = this.format === 'mdx' ? parseMdx(this._original) : parseMdl(this._original);
    this.version = this._container.version;
    this._sourceErrors = this._container.diagnostics.filter((d) => d.severity === 'error');
    this._sourceWarnings = this._container.diagnostics.filter((d) => d.severity !== 'error');
    this._sections = [];
    if (this.format === 'mdl') {
      try { this._sections = scanMdlSections(this._original); }
      catch (error) { this._sourceErrors.push({ severity: 'error', code: 'MDL_STRUCTURE', message: error.message }); }
    }
  }
  _viewOnlyHD() {
    this.readOnly = this.hdViewOnly = true; this.hdBorderline = hdContentKind(this.model) === 'borderline';
    this._sourceErrors.push({ severity: 'error', code: 'HD_VIEW_ONLY', message: HD_VIEW_ONLY_MESSAGE });
  }
  /** Borderline HD only (a shader name or HD lighting values): an editable SD
   * copy with those settings cleared. The file changes only when it is saved. */
  convertToSD() {
    if (!this.hdBorderline) throw new Error(HD_VIEW_ONLY_MESSAGE);
    const state = this.captureRecoveryState({ includeHistory: false });
    clearHDMaterialSettings(state.model);
    return EditorDocument.restoreRecoveryState(state);
  }
  get originalBytes() { return new Uint8Array(this._original); }
  _candidateKeys() {
    if (this.model !== this._trackedModel) {
      // Staged UV/Paint documents can replace the model directly. Their scope
      // must be discovered in full rather than trusting an edit label.
      this._dirtyCandidates = new Set([...Object.keys(this._savedModel), ...Object.keys(this.model)]);
      this._trackedModel = this.model;
      this._changeCache = null;
    }
    return this._dirtyCandidates;
  }
  _changedKeys() {
    const candidates = this._candidateKeys();
    if (this._changeCache?.revision !== this.revision) {
      const changes = createChanges(pickSections(this._savedModel, candidates), pickSections(this.model, candidates), { ignore: ignoreSerializationAlias });
      // Once compared, clean sections need no further scans until a real edit
      // touches them. This also handles staged and restored saved baselines.
      this._dirtyCandidates = new Set(changes.map(change => change.path[0]));
      this._changeCache = { revision: this.revision, keys: [...new Set(changes.map(change => change.path[0]).filter(key => key in SECTION_TYPES))] };
    }
    return this._changeCache.keys;
  }
  get _fxChanged() {
    if(this._fxChangeCache?.revision!==this.revision||this._fxChangeCache.model!==this.model||this._fxChangeCache.saved!==this._savedModel)
      this._fxChangeCache={revision:this.revision,model:this.model,saved:this._savedModel,changed:JSON.stringify(fxData(this.model))!==JSON.stringify(fxData(this._savedModel))};
    return this._fxChangeCache.changed;
  }
  get _tabsChanged() { return JSON.stringify(geosetTabsData(this._savedModel)) !== JSON.stringify(geosetTabsData(this.model)); }
  get _commentsChanged() { return (this.model[MODEL_COMMENTS_KEY] || '') !== (this._savedModel[MODEL_COMMENTS_KEY] || ''); }
  get dirty() { return !!this.unreadableSave || this._changedKeys().length > 0 || this._fxChanged || this._tabsChanged || this._commentsChanged; }
  get canUndo() { return this._historyStore.stats.undoSteps > 0; }
  get canRedo() { return this._historyStore.stats.redoSteps > 0; }
  get historyStats() { return this._historyStore.stats; }
  configureHistory(options) { return this._historyStore.configure(options); }
  _recordHistory(entry) {
    this.history.push(entry);
    const limit = Math.max(1, this.historyStats.maxSteps);
    if (this.history.length > limit) this.history.splice(0, this.history.length - limit);
  }
  get diagnostics() {
    if (this._diagnosticCache?.revision === this.revision) return this._diagnosticCache.diagnostics;
    const diagnostics = [...this._sourceErrors, ...this._sourceWarnings];
    if (!this.readOnly) diagnostics.push(...validateModel(this.model));
    const opaque = this._unknownSections();
    if (opaque.length) diagnostics.push({ severity: 'info', code: 'OPAQUE_DATA_PRESERVED', message: `Unrecognized source data is retained: ${opaque.join(', ')}.` });
    this._diagnosticCache = { revision: this.revision, diagnostics };
    return diagnostics;
  }
  _unknownSections() {
    const known = new Set(Object.values(SECTION_TYPES).map((s) => s[1]));
    return this.format === 'mdx' ? [...new Set(this._container.chunks.filter((c) => !known.has(c.tag) && !isFxChunk(this._original,c) && !isGeosetTabsChunk(this._original, c) && !isAnimationSpeedChunk(this._original, c)).map((c) => c.tag))] : [...new Set(this._sections.filter((s) => !s.key).map((s) => s.name))];
  }
  convertVersion(target) {
    if (this.readOnly) throw new Error('This document is read-only.');
    if (target === this.model.Version) return false;
    const issues = versionConversionIssues(this.model, target);
    if (this._unknownSections().length) issues.push('Unrecognized source sections prevent safe version conversion.');
    if (issues.length) throw new Error(issues.join('\n'));
    // Prove the target writer/reader accepts the complete converted content before committing.
    const candidate=clone(this.model); normalizeVersionFields(candidate,target);
    const bytes=writeMdxEventGlobalSequences(generateMDX({...candidate,GeosetAnims:convertMdxGeosetColorTracks(candidate.GeosetAnims),BindPoses:candidate.BindPoses?.length?candidate.BindPoses:undefined}),candidate);
    const check=openDocument(bytes,'converted.mdx',{allowHD:true});
    if(check.readOnly || check.version!==target || check.diagnostics.some(d=>d.severity==='error')) throw new Error('Target format verification failed. The model was kept.');
    assertModelEquivalent(candidate,check.model,{keys:Object.keys(SECTION_TYPES),format:'mdx'});
    for(const key of Object.keys(SECTION_TYPES)) if(Array.isArray(candidate[key]) && candidate[key].length!==check.model[key]?.length) throw new Error('Target conversion changed '+key+' count.');
    this._versionConversion=true;
    try { return this.apply('Convert to MDX'+target,['Version','Materials','Geosets'],model=>normalizeVersionFields(model,target)); }
    finally { this._versionConversion=false; }
  }
  /** sections is the caller's declared list, kept on the history entry as
   * requestedSections; the recorded sections are the ones that actually
   * changed. beforeCommit(model, changedSections, before) runs once those are
   * known, inside the same undo step; it returns true when it changed the model. */
  apply(label, sections, mutator, { validate, beforeCommit } = {}) {
    if (this.readOnly) throw new Error(`This document is read-only (format ${this.version ?? 'unknown'} or unsupported data).`);
    if (typeof mutator !== 'function') throw new TypeError('apply requires a model mutator function.');
    if (this._applying) throw new Error('Nested document edits are not supported.');
    const before = this._committedModel, next = this.model;
    this._candidateKeys();
    let result, changes, changed, historyEntry;
    this._applying = true;
    try {
      result = mutator(next);
      if (result && typeof result.then === 'function') throw new Error('Document edits must be synchronous.');
      if (next.Version !== before.Version && !this._versionConversion) throw new Error('Changing the model version is not supported; no automatic downgrades are performed.');
      normalizeModel(next, before);
      validate?.(next, before);
      // Discover actual mutations first, including closed-over inspector edits
      // and changes outside the requested sections. Reference checks still run
      // against the entire model; unchanged numeric/track diagnostics can be
      // reused only after the complete byte-preserving diff proves their scope.
      changes = createChanges(before, next, { ignore: ignoreHistoryAlias });
      changed = [...new Set(changes.map((change) => change.path[0]).filter((key) => key in SECTION_TYPES))];
      if (changes.length && beforeCommit?.(next, changed, before)) {
        normalizeModel(next, before);
        validate?.(next, before);
        changes = createChanges(before, next, { ignore: ignoreHistoryAlias });
        changed = [...new Set(changes.map((change) => change.path[0]).filter((key) => key in SECTION_TYPES))];
      }
      const previousDiagnostics = this._committedDiagnostics ||= validateModel(before);
      const existingErrors = this._committedErrors ||= new Set(previousDiagnostics.filter((d) => d.severity === 'error').map((d) => `${d.code}:${d.path}`));
      const numericSections = changed.includes('GlobalSequences') ? null : new Set(changes.map(change => change.path[0]));
      if (numericSections && (numericSections.has('PivotPoints') || changed.some(key => nodeCollectionKeys.has(key)))) {
        // Node.PivotPoint and PivotPoints share storage. Recheck both owners
        // together so cached findings use the same canonical alias paths.
        numericSections.add('PivotPoints');
        for (const key of nodeCollectionKeys) numericSections.add(key);
      }
      const nextDiagnostics = validateModel(next, { numericSections, previousDiagnostics, changedPaths: changes.map(change => change.path) });
      const errors = nextDiagnostics.filter((d) => d.severity === 'error' && !existingErrors.has(`${d.code}:${d.path}`));
      if (errors.length) throw new Error(errors.slice(0, 4).map((d) => d.message).join('\n'));
      if (changes.length) historyEntry = this._historyStore.prepare({ label, sections: changed, changes });
      // Prepare the shadow before committing history. A thrown mutator, invalid
      // result or failed delta allocation leaves both undo and redo untouched.
      applyChanges(before, changes);
      normalizeModel(before);
      this._committedErrors = new Set(nextDiagnostics.filter((d) => d.severity === 'error').map((d) => `${d.code}:${d.path}`));
      this._committedDiagnostics = nextDiagnostics;
    } catch (error) { this.model = clone(before); this._trackedModel = this.model; throw error; }
    finally { this._applying = false; }
    if (!changes.length) return false;
    this._historyStore.commit(historyEntry);
    this.model = next;
    for (const change of changes) this._dirtyCandidates.add(change.path[0]);
    this.version = this.model.Version;
    this.revision++;
    // What this revision changed, for views that can update in place (GamePreview: animation keys only).
    this.lastEdit = { revision: this.revision, paths: changes.map(change => change.path) };
    this._recordHistory({ label, sections: changed, requestedSections: [...(sections || [])], revision: this.revision });
    // app/button-done.js lights the button whose click made this edit.
    globalThis.dispatchEvent?.(new Event('mdlxl-model-edited'));
    return result === undefined ? true : result;
  }
  undo() {
    if (this._applying) throw new Error('Cannot undo inside a document edit.');
    const state = this._historyStore.undo((changes, direction) => this._applyHistory(changes, direction));
    if (!state) return false;
    if (state.changes.length) { this.revision++; this.lastEdit = { revision: this.revision, paths: state.changes.map(change => change.path) }; }
    this._recordHistory({ label: `Undo: ${state.label}`, sections: state.sections, revision: this.revision });
    return true;
  }
  redo() {
    if (this._applying) throw new Error('Cannot redo inside a document edit.');
    const state = this._historyStore.redo((changes, direction) => this._applyHistory(changes, direction));
    if (!state) return false;
    if (state.changes.length) { this.revision++; this.lastEdit = { revision: this.revision, paths: state.changes.map(change => change.path) }; }
    this._recordHistory({ label: `Redo: ${state.label}`, sections: state.sections, revision: this.revision });
    return true;
  }
  _applyHistory(changes, direction) {
    // Apply to the shadow first: all paths and allocations are checked before
    // mutation, and the live document remains intact if recovery data is invalid.
    applyChanges(this._committedModel, changes, direction);
    normalizeModel(this._committedModel);
    try { applyChanges(this.model, changes, direction); normalizeModel(this.model); }
    catch { this.model = clone(this._committedModel); }
    this.version = this.model.Version;
    this._committedErrors = null;
    this._committedDiagnostics = null;
    for (const change of changes) this._dirtyCandidates.add(change.path[0]);
    this._trackedModel = this.model;
  }
  get recoveryHistoryRevision() { return this._historyStore.revision; }
  // Excludes recoveryHistoryRevision: a capture owns its history lists, so the
  // checkpointer tracks undo/selection history separately (see captureRecoveryState).
  recoverySignature() { return [this.revision, this.model, this._savedModel, this._original, this.name]; }
  captureRecoveryState({ includeHistory = true, compact = false, detached = true } = {}) {
    if (this._applying) throw new Error('Cannot capture recovery inside a document edit.');
    // History changes are immutable. Selection records are replaced, not mutated.
    // A shallow entry/list snapshot is stable while the bounded encoder yields;
    // its caller checks recoverySignature again before publishing the result.
    // A later history-only change (selection, undo list) cannot alter it.
    const history = includeHistory ? this._historyStore._recoveryState() : null;
    const snapshotHistory = !detached && history ? { ...history, undoEntries: history.undoEntries.map(entry => ({ ...entry })), redoEntries: history.redoEntries.map(entry => ({ ...entry })) } : history;
    if (compact) {
      this._candidateKeys();
      // Keep the immutable source once, plus only authored changes and history.
      // Copying two complete graphs of baked animation keys through Electron's
      // context bridge caused a second UI stall after each small mesh edit.
      return (detached ? clone : value => value)({ schema: 'mdlvis-document-recovery', version: 2, name: this.name,
        originalBytes: new Uint8Array(this._original.buffer, this._original.byteOffset, this._original.byteLength),
        savedChanges: this._recoverySavedChanges,
        // Checkpoints also capture direct in-place draft changes, even when
        // no document transaction or revision has been committed yet.
        modelChanges: createChanges(this._savedModel, this.model, { ignore: ignoreHistoryAlias }),
        revision: this.revision, history: snapshotHistory, activity: detached ? this.history : [...this.history] });
    }
    // Clone the complete graph once, avoiding two temporary copies of a large
    // undo cache while the desktop host checkpoints the document to disk.
    return clone({ schema: 'mdlvis-document-recovery', version: 1, name: this.name,
      originalBytes: new Uint8Array(this._original.buffer, this._original.byteOffset, this._original.byteLength), model: this.model, savedModel: this._savedModel,
      revision: this.revision, history: includeHistory ? this._historyStore._recoveryState() : null,
      activity: this.history });
  }
  static restoreRecoveryState(state, options) {
    if (state?.schema !== 'mdlvis-document-recovery' || ![1, 2].includes(state.version) || !(state.originalBytes instanceof Uint8Array) || typeof state.name !== 'string' || (state.version === 1 ? !state.model : !Array.isArray(state.savedChanges) || !Array.isArray(state.modelChanges))) throw new Error('Invalid document recovery data.');
    const doc = new EditorDocument(state.originalBytes, state.name, { ...options, allowHD: true });
    let savedModel, recovered;
    if (state.version === 2) {
      savedModel = clone(doc.model); applyChanges(savedModel, state.savedChanges); normalizeModel(savedModel);
      recovered = clone(savedModel); applyChanges(recovered, state.modelChanges);
    } else { savedModel = state.savedModel; recovered = clone(state.model); }
    if (!savedModel || savedModel.Version !== doc.version || ![800,1000,doc.version].includes(recovered.Version)) throw new Error('Recovery model version does not match its original file.');
    normalizeModel(recovered);
    const existingErrors = new Set(validateModel(doc.model).filter((d) => d.severity === 'error').map((d) => `${d.code}:${d.path}`));
    // Drafts from before the keyframe check can hold plain track values; they
    // restore as they were and the Fix model prompt repairs them.
    const errors = validateModel(recovered).filter((d) => d.severity === 'error' && d.code !== 'PLAIN_TRACK_VALUE' && !existingErrors.has(`${d.code}:${d.path}`));
    if (errors.length) throw new Error(`Recovery model is invalid: ${errors[0].message}`);
    doc.model = recovered; doc.version = recovered.Version; doc._committedModel = clone(recovered);
    doc._recoverySavedChanges = state.version === 2 ? clone(state.savedChanges) : createChanges(doc._savedModel, savedModel, { ignore: ignoreHistoryAlias });
    doc._savedModel = clone(savedModel); normalizeModel(doc._savedModel);
    doc._dirtyCandidates = new Set(Object.keys(recovered)); doc._trackedModel = recovered;
    if (state.history) doc._historyStore = HistoryStore.restore(state.history);
    doc.revision = Number.isSafeInteger(state.revision) && state.revision >= 0 ? state.revision : 0;
    doc.history = Array.isArray(state.activity) ? clone(state.activity.slice(-Math.max(1, doc.historyStats.maxSteps))) : [];
    // View-only follows the recovered content, so a model converted to SD stays editable.
    if (!options?.allowHD && !doc.readOnly && hdContentIssues(doc.model).length) doc._viewOnlyHD();
    return doc;
  }
  saveImpact(format = this.format) {
    format = format.toLowerCase();
    const conversion = format !== this.format || this.model.Version !== this._container.version;
    const changed = this._changedKeys();
    const warnings = [];
    if (conversion) warnings.push('Format conversion regenerates the entire file. Unknown chunks, unknown MDL sections, comments and unsupported fields cannot be carried into the other format.');
    else if (changed.length) warnings.push('Changed sections are regenerated. Their formatting, comments and unsupported subfields may change; all other source sections remain byte-for-byte intact.');
    if (this.version === 900) warnings.push('Version 900 support in the parser library is experimental.');
    if (this.readOnly && conversion) warnings.push('This document cannot be converted because its version or source data is unsupported.');
    if (conversion && this.model.Geosets?.some((g) => g.SkinWeights?.length) && format === 'mdl') warnings.push('Weighted HD geometry requires a compatible Reforged MDL consumer.');
    const stringIssues = (conversion || changed.length) && !this.readOnly ? serializationStringIssues(this.model, format, conversion ? Object.keys(SECTION_TYPES) : changed) : [];
    warnings.push(...stringIssues);
    const unknown = this._unknownSections();
    const blocking = conversion ? unknown.filter(tag => !EDITOR_ONLY_CHUNKS.has(tag)) : [];
    const dropped = conversion ? unknown.filter(tag => EDITOR_ONLY_CHUNKS.has(tag)) : [];
    const droppedColors = format === 'mdl' ? mdlDroppedGeosetColors(this.model.GeosetAnims) : [];
    if (blocking.length) warnings.push(`Cannot convert unrecognized source data: ${blocking.join(', ')}.`);
    if (this.hdViewOnly) warnings.push(HD_VIEW_ONLY_MESSAGE);
    return { format, conversion, leftOut: [...format === 'mdx' && this.model[MODEL_COMMENTS_KEY] ? ['MDX leaves out standard model comments. Save as MDL to keep them.'] : [], ...dropped.length ? [`Editor-only data the game ignores is left out: ${dropped.join(', ')}.`] : [], ...droppedColors.length ? [`MDL leaves out geoset colors whose tint is off (the game ignores them): ${droppedColors.length}. Save as MDX to keep them.`] : []], exact: !conversion && changed.length === 0 && !this._fxChanged && !this._tabsChanged && !this._commentsChanged && !this._speedChanged, readOnly: this.readOnly, changedSections: changed.map((key) => key === 'Info' ? 'Model' : key), preservedUnknown: unknown, warnings, canSave: !this.hdViewOnly && ['mdl', 'mdx'].includes(format) &&(!this.readOnly || !conversion && !changed.length && !this._fxChanged && !this._tabsChanged && !this._commentsChanged && !this._speedChanged) && !stringIssues.length && !blocking.length };
  }
  serialize(format = this.format, { timings = {}, strict = false } = {}) {
    Object.assign(timings, { serializationMs: 0, reparsingMs: 0, verificationMs: 0, errorFormattingMs: 0 });
    this.lastSaveWarnings = [];
    this.lastSaveUnreadable = false;
    let stage = 'serializationMs', start = performance.now();
    const nextStage = next => { const now = performance.now(); timings[stage] += now - start; stage = next; start = now; };
    try {
    format = format.toLowerCase();
    if (this.hdViewOnly) throw new Error(HD_VIEW_ONLY_MESSAGE);
    const impact = this.saveImpact(format);
    if (!impact.canSave) throw new Error(`This document cannot be saved in that format. ${impact.warnings.at(-1) || 'An exact copy in its original format is available.'}`);
    const remember = (data, expectedModel = this.model) => {
      // Strict callers (AI edits, import proofs) still refuse lossy output;
      // a user's own save never does.
      if (strict && this.lastSaveWarnings.length) throw new Error(this.lastSaveWarnings.join(' '));
      const original = Buffer.from(data);
      if (this.lastSaveUnreadable) return new Uint8Array(original);
      let compatible = format === 'mdx' && !this.readOnly ? omitEmptyMdxNodeTracks(original) : original;
      if (!compatible.equals(original)) {
        // Exact-copy and sibling-preservation paths can retain legacy empty
        // tracks. Verify their removal against the same export snapshot; if
        // it does not hold, keep the tracks rather than refuse the save.
        const reopened = openDocument(compatible, 'validation.mdx', { allowHD: true });
        const { total } = reopened.readOnly ? { total: 1 } : modelDifferenceReport(expectedModel, reopened.model, { keys: Object.keys(SECTION_TYPES), format });
        if (total) compatible = original;
      }
      const bytes = new Uint8Array(compatible);
      // Saving is asynchronous in the desktop host. Associate the bytes with
      // their model revision so an edit during disk I/O cannot be marked saved.
      this._serializedStates.set(bytes, { model: clone(this.model), revision: this.revision });
      return bytes;
    };
    if (impact.exact && (this.readOnly || stripAnimationSpeed(this._original, format).equals(this._original))) return remember(this._original);
    if (!impact.conversion && !impact.changedSections.length) {
      const output = writeFxData(writeModelComments(stripAnimationSpeed(writeGeosetTabs(this._original, format, this.model), format), format, this.model[MODEL_COMMENTS_KEY]),format,this.model);
      nextStage('reparsingMs');
      const reopened = openDocument(output, `validation.${format}`, { allowHD: true });
      nextStage('verificationMs');
      this.lastSaveUnreadable = reopened.readOnly;
      if (reopened.readOnly || JSON.stringify(geosetTabsData(this.model)) !== JSON.stringify(geosetTabsData(reopened.model))) this.lastSaveWarnings.push('Save verification failed: geoset tab metadata did not reopen.');
      if (format === 'mdl' && (reopened.model[MODEL_COMMENTS_KEY] || '') !== (this.model[MODEL_COMMENTS_KEY] || '')) this.lastSaveWarnings.push('Model comments did not reopen.');
      return remember(output);
    }
    // Object IDs stay stable in the editor and its undo history. Only the save
    // snapshot is numbered in the compatible node order for external editors.
    let saveModel = this.model;
    if (serializedNodes(saveModel).some((node, index) => node.ObjectId !== index)) {
      saveModel = clone(saveModel);
      canonicalizeSerializedNodeOrder(saveModel, { preserveUnusedPivots: true });
    }
    // MDL cannot store a color whose tint is off; the game ignores it, so the
    // MDL snapshot leaves it out (MDX keeps it). Verify against that snapshot.
    if (format === 'mdl' && mdlDroppedGeosetColors(saveModel.GeosetAnims).length) saveModel = { ...saveModel, GeosetAnims: prepareGeosetAnimationColors(saveModel.GeosetAnims, 'mdl') };
    const colorIssues = geosetColorExportIssues(this.model.GeosetAnims, format);
    if (colorIssues.length) {
      nextStage('errorFormattingMs');
      throw new Error(formatSaveIssues('Cannot export geoset colors', colorIssues));
    }
    // MDL's Color property itself enables tinting. Omit disabled MDX colors on
    // text export without changing the editable model or its cached RGB values.
    // war3-model allocates 12 bytes for an empty Reforged BindPoses array but
    // emits no BPOS chunk. Omit that empty export-only property to avoid junk
    // trailing bytes; the editable model and any nonempty bind poses stay intact.
    const animations = prepareGeosetAnimationColors(saveModel.GeosetAnims, format);
    // A Reforged MDL may omit LevelOfDetail, which means level 0. war3-model
    // writes a missing MDX level as -1 instead; export it as the 0 it means.
    const mdxGeosets = saveModel.Version >= 900 ? saveModel.Geosets.map(g => typeof g.LevelOfDetail === 'number' ? g : { ...g, LevelOfDetail: 0 }) : saveModel.Geosets;
    const exportModel = format === 'mdl' ? { ...saveModel, ParticleEmitterPopcorns: prepareMdlPopcornColors(saveModel.ParticleEmitterPopcorns), GeosetAnims: animations } : { ...saveModel, Geosets: mdxGeosets, GeosetAnims: convertMdxGeosetColorTracks(animations), BindPoses: saveModel.BindPoses?.length ? saveModel.BindPoses : undefined };
    const mdlModel = format === 'mdl' ? { ...exportModel, Geosets: exportModel.Geosets.map(g=>({...g,TVertices:g.TVertices.length?g.TVertices:[new Float32Array()]})), CollisionShapes: exportModel.CollisionShapes.map(n=>[1,3].includes(n.Shape)?{...n,Shape:0}:n) } : null;
    let generated = format === 'mdl' ? finishCompatibleMdl(Buffer.from(emptyFaceGroups(generateMDL(mdlModel)), 'utf8'), { ...saveModel, GeosetAnims: animations }) : Buffer.from(generateMDX(exportModel));
    if (format === 'mdl') generated = writeMdlUVSets(generated, scanMdlSections(generated), exportModel);
    generated = format === 'mdl' ? writeMdlEventGlobalSequences(generated, scanMdlSections(generated), exportModel) : writeMdxEventGlobalSequences(generated, exportModel);
    if (format === 'mdl') generated = orderMdlNodes(formatGeneratedMdl(generated));
    // After a remapped save the disk baseline and live IDs differ. Compare
    // source records against their actual decoded IDs, including subsequent
    // saves, recovery and edits that occurred while disk I/O was pending.
    const sourceModel = this._recoverySavedChanges.length ? decodedModel(this._original, this.name) : this._savedModel;
    if (!impact.conversion) generated = format === 'mdx' ? preserveMdxRecords(this._original, generated, sourceModel, saveModel, SECTION_TYPES) : preserveMdlRecords(this._original, generated, sourceModel, saveModel, SECTION_TYPES);
    const keys = saveModel !== this.model || this._recoverySavedChanges.length
      ? Object.keys(SECTION_TYPES).filter(key => fingerprint(sourceModel[key]) !== fingerprint(saveModel[key]))
      : this._changedKeys();
    const output = writeFxData(writeModelComments(stripAnimationSpeed(writeGeosetTabs(impact.conversion ? generated : format === 'mdl' ? surgicalMdl(this._original, this._sections, generated, keys) : surgicalMdx(this._original, this._container, generated, keys), format, saveModel), format), format, saveModel[MODEL_COMMENTS_KEY]),format,saveModel);
    // A writer can succeed while emitting a dialect the reader cannot parse.
    // Check the final surgical/conversion result before allowing it onto disk.
    nextStage('reparsingMs');
    const reopened = openDocument(output, `validation.${format}`, { allowHD: true });
    nextStage('verificationMs');
    // Saves are never blocked (owner rule): the file is written and anything
    // the reopen check finds is reported in lastSaveWarnings instead.
    const warn = message => this.lastSaveWarnings.push(message);
    if (reopened.readOnly) {
      this.lastSaveUnreadable = true;
      nextStage('errorFormattingMs');
      warn(formatSaveIssues('Save verification failed', reopened.diagnostics.filter(d => d.severity === 'error').map(d => d.message)));
      return remember(output, saveModel);
    }
    if (reopened.version !== this.version) warn('Save verification failed: model version changed.');
    if (format === 'mdl' && (reopened.model[MODEL_COMMENTS_KEY] || '') !== (saveModel[MODEL_COMMENTS_KEY] || '')) warn('Model comments did not reopen.');
    try { assertModelEquivalent(saveModel, reopened.model, { keys: Object.keys(SECTION_TYPES), timings, format }); } catch (error) { warn(error.message); }
    if (JSON.stringify(fxData(saveModel)) !== JSON.stringify(fxData(reopened.model))) warn('Save verification failed: FX layers changed.');
    if (JSON.stringify(geosetTabsData(saveModel)) !== JSON.stringify(geosetTabsData(reopened.model))) warn('Save verification failed: geoset tab metadata changed.');
    for (const key of Object.keys(SECTION_TYPES)) if (Array.isArray(this.model[key]) && this.model[key].length !== reopened.model[key]?.length) warn(`Save verification failed: ${key} count changed during serialization.`);
    for (let index = 0; index < this.model.Geosets.length; index++) if (this.model.Geosets[index].TVertices.length !== reopened.model.Geosets[index]?.TVertices.length) warn(`Save verification failed: Geoset ${index} UV set count changed during serialization.`);
    const existingErrors = new Set(validateModel(this.model).filter((d) => d.severity === 'error').map((d) => `${d.code}:${d.path}`));
    const newErrors = reopened.diagnostics.filter((d) => d.severity === 'error' && !existingErrors.has(`${d.code}:${d.path}`));
    if (newErrors.length) {
      nextStage('errorFormattingMs');
      warn(formatSaveIssues('Save verification failed', newErrors.map(d => d.message)));
    }
    return remember(output, saveModel);
    } finally {
      timings[stage] += performance.now() - start;
      // assertModelEquivalent measures formatting within the verification stage.
      if (stage === 'verificationMs') timings.verificationMs -= timings.errorFormattingMs;
      this.lastSaveTimings = { ...timings };
    }
  }
  /** owned: the caller hands over a private copy it will not change, so it is kept without copying. */
  rememberSerializedSnapshot(bytes, model, revision = this.revision, { owned = false } = {}) {
    this._serializedStates.set(bytes, { model: owned ? model : clone(model), revision });
  }
  markSaved(bytes, name = this.name) {
    const savedBytes = bytes || this.serialize();
    const savedState = this._serializedStates.get(savedBytes);
    // Both are private copies nothing changes in place (the saved baseline is only ever replaced), so the
    // saved baseline keeps one instead of copying the whole model again in the window after every save.
    const decoded = decodedModel(savedBytes, name);
    const savedModel = savedState ? savedState.model : decoded;
    this.name = name;
    this._loadSource(savedBytes);
    this.unreadableSave = false;
    this.version = this.model.Version;
    this._savedModel = savedModel;
    this._recoverySavedChanges = createChanges(decoded, savedModel, { ignore: ignoreHistoryAlias });
    this._dirtyCandidates = new Set([...Object.keys(this._savedModel), ...Object.keys(this.model)]);
    this._trackedModel = this.model;
    this.revision++;
    // Saving changes the file, not the model.
    this.lastEdit = { revision: this.revision, paths: [] };
  }
}
export function openDocument(bytes, name, options) { return new EditorDocument(bytes, name, options); }
/** The model a file decodes to, exactly as openDocument(...).model, without the document's two working copies. */
function decodedModel(bytes, name, options) { return new EditorDocument(bytes, name, { ...options, decodeOnly: true }).model; }

function serializationStringIssues(model, format, keys) {
  const issues = [], seen = new Set();
  function walk(value, path, key) {
    if (typeof value === 'string') {
      if (format === 'mdl' && (/["\0]/.test(value) || key !== 'AnimVisibilityGuide' && /[\r\n]/.test(value))) issues.push(`${path} contains a quote, newline or NUL that this MDL writer cannot safely encode.`);
      if (format === 'mdx') {
        if ([...value].some((char) => char.charCodeAt(0) > 255)) issues.push(`${path} contains Unicode characters that this MDX writer cannot encode. Save as MDL or use a compatible name.`);
        const limit = ['Image', 'Path', 'AnimationFile', 'AnimVisibilityGuide'].includes(key) ? 260 : ['Name', 'Shader'].includes(key) ? 80 : null;
        if (limit && value.length > limit) issues.push(`${path} exceeds its ${limit}-byte MDX field; saving would truncate it.`);
      }
      return;
    }
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || seen.has(value)) return;
    seen.add(value);
    for (const [name, child] of Object.entries(value)) walk(child, `${path}.${name}`, name);
  }
  for (const key of keys) walk(model[key], key, key);
  return issues;
}

export function validateModel(model, { numericSections = null, previousDiagnostics = [], changedPaths = null } = {}) {
  const diagnostics = [];
  const add = (severity, code, message, path, details) => diagnostics.push({ severity, code, message, path, ...details });
  if (!model) return [{ severity: 'error', code: 'NO_MODEL', message: 'No model is loaded.' }];
  const nodes = nodeCollections(model), ids = new Map();
  for (const node of nodes) {
    const path = `Nodes[${node.ObjectId}]`;
    if (!Number.isInteger(node.ObjectId) || node.ObjectId < 0 || node.ObjectId > 1000000) add('error', 'NODE_ID', `Node ${node.Name} has an invalid object ID.`, path);
    if (ids.has(node.ObjectId)) add('error', 'DUPLICATE_NODE_ID', `Object ID ${node.ObjectId} is used by more than one node.`, path);
    ids.set(node.ObjectId, node);
    if (!node.PivotPoint || node.PivotPoint.length !== 3) add('error', 'NODE_PIVOT', `Node ${node.Name} has no valid pivot point.`, path);
  }
  for (const node of nodes) {
    const path = `Nodes[${node.ObjectId}]`;
    if (node.Parent != null && node.Parent !== -1 && !ids.has(node.Parent)) add('error', 'NODE_PARENT', `Node ${node.Name} references missing parent ${node.Parent}.`, path);
    const seen = new Set([node.ObjectId]); let cursor = node;
    while (cursor && cursor.Parent != null && cursor.Parent !== -1) {
      if (seen.has(cursor.Parent)) { add('error', 'HIERARCHY_CYCLE', `Node ${node.Name} would create a hierarchy cycle.`, path); break; }
      seen.add(cursor.Parent); cursor = ids.get(cursor.Parent);
    }
  }
  for (const [gi, g] of (model.Geosets || []).entries()) {
    const path = `Geosets[${gi}]`, count = (g.Vertices?.length || 0) / 3;
    if (!Number.isInteger(count) || !count) add('error', 'VERTEX_COUNT', `Geoset ${gi} has invalid or empty vertex data.`, path);
    if (count > 65536) add('error', 'FACE_INDEX_LIMIT', `Geoset ${gi} exceeds MDX's 16-bit face index capacity; split it into geosets.`, path);
    if (g.Normals?.length !== g.Vertices?.length) add('error', 'NORMAL_COUNT', `Geoset ${gi} normals do not match its vertices.`, path);
    if (!ArrayBuffer.isView(g.Faces) || g.Faces.length % 3) add('error', 'TRIANGLE_COUNT', `Geoset ${gi} has invalid triangle data.`, path);
    if (g.Faces?.some((index) => index >= count || index < 0 || !Number.isInteger(index))) add('error', 'FACE_REFERENCE', `Geoset ${gi} contains a face with a missing vertex.`, path);
    // A new Forge item has no material on purpose until the user assigns one; saving waits for it.
    if (g[FORGE_ITEM_KEY] && g.MaterialID === NO_MATERIAL) add('warning', 'FORGE_ITEM_MATERIAL', `Geoset ${gi} is a Forge item without a material yet.`, path);
    else if (!Number.isInteger(g.MaterialID) || !model.Materials?.[g.MaterialID]) add('error', 'MATERIAL_REFERENCE', `Geoset ${gi} references missing material ${g.MaterialID}.`, path);
    if (!g.TVertices?.length) add('warning', 'MISSING_UV', `Geoset ${gi} has no texture coordinates.`, path);
    if (g.TVertices?.length > 16) add('error', 'UV_SET_LIMIT', `Geoset ${gi} exceeds the 16 UV set limit.`, path);
    for (const [uv, values] of (g.TVertices || []).entries()) if (values.length !== count * 2) add('error', 'UV_COUNT', `Geoset ${gi} UV set ${uv} has a mismatched vertex count.`, `${path}.TVertices[${uv}]`);
    if (g.VertexGroup?.length !== count) add('error', 'VERTEX_GROUP_COUNT', `Geoset ${gi} vertex groups do not match its vertices.`, path);
    if (g.VertexGroup?.some((index) => index >= (g.Groups?.length || 0))) add('error', 'GROUP_REFERENCE', `Geoset ${gi} references a missing matrix group.`, path);
    for (const id of new Set((g.Groups || []).flat())) if (!ids.has(id)) add('error', 'BONE_REFERENCE', `Geoset ${gi} references missing matrix node ${id}.`, `${path}.Groups[${id}]`);
    if (g.SkinWeights?.length) {
      if (g.SkinWeights.length !== count * 8) add('error', 'SKIN_COUNT', `Geoset ${gi} skin weights do not match its vertices.`, path);
      if (g.SkinWeights.some((value,index)=>!Number.isInteger(value)||value<0||value>(index%8<4 && model.Version>=1400?65535:255))) add('error', 'SKIN_VALUE_RANGE', `Geoset ${gi} skin indices or weights exceed their format range.`, path);
      const missing = new Set(); let invalidWeights = false;
      for (let i = 0; i < g.SkinWeights.length; i += 8) {
        let total = 0;
        for (let j = 0; j < 4; j++) { const weight = g.SkinWeights[i + 4 + j]; total += weight; if (weight && !ids.has(g.SkinWeights[i + j])) missing.add(g.SkinWeights[i + j]); }
        if (total !== 255) invalidWeights = true;
      }
      for (const id of missing) add('error', 'SKIN_BONE_REFERENCE', `Geoset ${gi} weights reference missing node ${id}.`, `${path}.SkinWeights[${id}]`);
      if (invalidWeights) add('warning', 'SKIN_WEIGHT_SUM', `Geoset ${gi} has vertex weights that do not total 255.`, path);
    }
    if (g.Tangents?.length && g.Tangents.length !== count * 4) add('error', 'TANGENT_COUNT', `Geoset ${gi} tangents do not match its vertices.`, path);
    let degenerate = 0;
    for (let i = 0; i < (g.Faces?.length || 0); i += 3) if (g.Faces[i] === g.Faces[i + 1] || g.Faces[i] === g.Faces[i + 2] || g.Faces[i + 1] === g.Faces[i + 2]) degenerate++;
    if (degenerate) add('warning', 'DEGENERATE_FACES', `Geoset ${gi} has ${degenerate} triangles with repeated vertices.`, path);
  }
  const checkTexture = (id, path) => { if (id != null && id !== -1 && (!Number.isInteger(id) || !model.Textures?.[id])) add('error', 'TEXTURE_REFERENCE', `${path} references missing texture ${id}.`, path); };
  for (const [mi, material] of (model.Materials || []).entries()) {
    if (!material.Layers?.length) add('error', 'EMPTY_MATERIAL', `Material ${mi} needs at least one layer.`, `Materials[${mi}]`);
    for (const [li, layer] of (material.Layers || []).entries()) {
      const path = `Materials[${mi}].Layers[${li}]`;
      for (const slot of TEXTURE_SLOTS) if (typeof layer[slot] === 'number') checkTexture(layer[slot], `${path}.${slot}`);
      else if (layer[slot]?.Keys) for (const key of layer[slot].Keys) for (const id of key.Vector) checkTexture(id, `${path}.${slot}`);
      if (layer.TVertexAnimId != null && layer.TVertexAnimId !== -1 && !model.TextureAnims?.[layer.TVertexAnimId]) add('error', 'TEXTURE_ANIM_REFERENCE', `${path} references a missing texture animation.`, path);
      if (typeof layer.Alpha === 'number' && (layer.Alpha < 0 || layer.Alpha > 1)) add('warning', 'ALPHA_RANGE', `${path} alpha is outside 0–1.`, path);
    }
  }
  for (const [i, anim] of (model.GeosetAnims || []).entries()) if (!model.Geosets?.[anim.GeosetId]) add('error', 'GEOSET_ANIM_REFERENCE', `Geoset animation ${i} references missing geoset ${anim.GeosetId}.`, `GeosetAnims[${i}]`);
  for (const [i, glider] of (model.Gliders || []).entries()) if (!model.Geosets?.[glider.GeosetId]) add('error', 'GLIDER_REFERENCE', `Glider ${i} references missing geoset ${glider.GeosetId}.`, `Gliders[${i}]`);
  for (const node of model.Bones || []) {
    if (node.GeosetId != null && node.GeosetId !== -1 && !model.Geosets?.[node.GeosetId]) add('error', 'BONE_GEOSET_REFERENCE', `Bone ${node.Name} references missing geoset ${node.GeosetId}.`, `Nodes[${node.ObjectId}].GeosetId`);
    if (node.GeosetAnimId != null && node.GeosetAnimId !== -1 && !model.GeosetAnims?.[node.GeosetAnimId]) add('error', 'BONE_GEOSET_ANIM_REFERENCE', `Bone ${node.Name} references a missing geoset animation.`, `Nodes[${node.ObjectId}].GeosetAnimId`);
  }
  for (const node of model.ParticleEmitters2 || []) checkTexture(node.TextureID, `Nodes[${node.ObjectId}].TextureID`);
  for (const node of model.RibbonEmitters || []) if (!model.Materials?.[node.MaterialID]) add('error', 'RIBBON_MATERIAL_REFERENCE', `Ribbon ${node.Name} references a missing material.`, `Nodes[${node.ObjectId}].MaterialID`);
  for (const [i, sequence] of (model.Sequences || []).entries()) if (!sequence.Interval || sequence.Interval.length !== 2 || sequence.Interval[0] >= sequence.Interval[1]) add('error', 'SEQUENCE_INTERVAL', `Sequence ${sequence.Name || i} must end after it starts.`, `Sequences[${i}]`);
  for (const [i, duration] of (model.GlobalSequences || []).entries()) if (!Number.isInteger(duration) || duration <= 0) add('error', 'GLOBAL_SEQUENCE_DURATION', `Global sequence ${i} needs a positive integer duration.`, `GlobalSequences[${i}]`);
  for (const event of model.EventObjects || []) if (event.GlobalSeqId != null && event.GlobalSeqId !== -1 && (!Number.isInteger(event.GlobalSeqId) || event.GlobalSeqId < 0 || model.GlobalSequences?.[event.GlobalSeqId] === undefined)) add('error', 'GLOBAL_SEQUENCE_REFERENCE', `Event ${event.Name} references missing global sequence ${event.GlobalSeqId}.`, `Nodes[${event.ObjectId}].GlobalSeqId`);
  for (const item of plainTrackValues(model)) add('error', 'PLAIN_TRACK_VALUE', `${item.label} is a single value; Warcraft III needs keyframes here.`, item.path);
  const visited = new Set();
  const valuePath = ['Model'];
  const location = () => valuePath.join('.');
  function walk(value) {
    if (typeof value === 'number') { if (!Number.isFinite(value)) { const path = location(); add('error', 'NON_FINITE_NUMBER', `${path} contains a non-finite number.`, path); } return; }
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);
    if (ArrayBuffer.isView(value)) {
      for (let i = 0; i < value.length; i++) if (!Number.isFinite(value[i])) {
        const path = location(); add('error', 'NON_FINITE_NUMBER', `${path} contains a non-finite coordinate.`, path); break;
      }
      return;
    }
    if (value.Keys) {
      const path = location();
      if (!Number.isInteger(value.LineType) || value.LineType < 0 || value.LineType > 3) add('error', 'KEYFRAME_INTERPOLATION', `${path} has an invalid interpolation mode.`, path);
      if (value.GlobalSeqId != null && value.GlobalSeqId !== -1 && model.GlobalSequences?.[value.GlobalSeqId] === undefined) add('error', 'GLOBAL_SEQUENCE_REFERENCE', `${path} references missing global sequence ${value.GlobalSeqId}.`, path);
      let previous = -Infinity;
      const property = valuePath.at(-1);
      const width = property === 'Rotation' ? (valuePath.includes('Cameras') ? 1 : 4) : ['Translation', 'Scaling', 'Color', 'AmbColor', 'FresnelColor', 'TargetTranslation'].includes(property) ? 3 : 1;
      for (let index = 0; index < value.Keys.length; index++) {
        const key = value.Keys[index];
        if (!Number.isInteger(key.Frame) || key.Frame < -2147483648 || key.Frame > 2147483647 || key.Frame < previous)
          add('error', 'KEYFRAME_ORDER', `${path} keyframes must use signed 32-bit integer frames in increasing order.`, path,
            { frameOrder: { index, frame: key.Frame, previous } });
        previous = key.Frame;
        if (!key.Vector?.length) add('error', 'KEYFRAME_VECTOR', `${path} has a keyframe without a value.`, path);
        else if (key.Vector.length !== width) add('error', 'KEYFRAME_DIMENSIONS', `${path} keyframes need ${width} values.`, path);
        if (value.LineType >= 2 && (!key.InTan || !key.OutTan || key.InTan.length !== key.Vector?.length || key.OutTan.length !== key.Vector?.length)) add('error', 'KEYFRAME_TANGENTS', `${path} spline keyframes need matching in/out tangents.`, path);
      }
    }
    // Build diagnostic strings only when reporting a finding. Reusing this
    // path avoids hundreds of thousands of strings for valid baked tracks.
    for (const key in value) if (key !== 'Nodes' && Object.prototype.hasOwnProperty.call(value, key)) {
      valuePath.push(key); walk(value[key]); valuePath.pop();
    }
  }
  // Item-level recheck: when the rechecked sections had no number findings before, walk only the
  // items an edit changed (Bones[3], Geosets[0]); unchanged items still have none. Any finding falls
  // back to the whole-section walk below, so reports and their owners stay exactly the same.
  const itemCheck = () => {
    if (!changedPaths || previousDiagnostics.some(issue => issue.path?.startsWith('Model.') && numericSections.has(issue.path.split('.')[1]))) return false;
    const items = new Map();
    for (const [key, index] of changedPaths) if (key !== 'Nodes' && numericSections.has(key)) {
      if (index === undefined || items.get(key) === null) items.set(key, null);
      else items.set(key, (items.get(key) || new Set()).add(index));
    }
    for (const [key, indexes] of items) {
      valuePath.push(key);
      if (!indexes) walk(model[key]);
      else for (const index of indexes) { valuePath.push(index); walk(model[key]?.[index]); valuePath.pop(); }
      valuePath.pop();
    }
    return true;
  };
  if (numericSections) {
    const start = diagnostics.length;
    if (!itemCheck() || diagnostics.length !== start) {
      diagnostics.length = start; visited.clear();
      for (const key of Object.keys(model)) if (key !== 'Nodes' && numericSections.has(key)) {
        valuePath.push(key); walk(model[key]); valuePath.pop();
      }
    }
    diagnostics.push(...previousDiagnostics.filter(issue => issue.path?.startsWith('Model.') && !numericSections.has(issue.path.split('.')[1])));
  } else walk(model);
  return diagnostics;
}

export function createNode(model, type = 'Bone') {
  if (!NODE_TYPES[type]) throw new Error(`Unsupported node type: ${type}.`);
  const [collection, , flags] = NODE_TYPES[type];
  const id = Math.max(-1, ...nodeCollections(model).map((n) => n.ObjectId), (model.PivotPoints?.length || 0) - 1) + 1;
  const pivot = V3();
  const node = { Name: `${type}_${id}`, ObjectId: id, Parent: null, PivotPoint: pivot, Flags: flags };
  if (type === 'Bone') Object.assign(node, { GeosetId: null, GeosetAnimId: null });
  if (type === 'Attachment') Object.assign(node, { AttachmentID: Math.max(-1, ...(model.Attachments || []).map((n) => n.AttachmentID || 0)) + 1, Path: '' });
  if (type === 'EventObject') node.EventTrack = new Uint32Array([0]);
  if (type === 'CollisionShape') Object.assign(node, { Shape: 2, Vertices: V3(), BoundsRadius: 16 });
  if (type === 'Light') Object.assign(node, { LightType: 0, AttenuationStart: 80, AttenuationEnd: 200, Color: V3(0.2, 0.8, 1), Intensity: 1, AmbColor: V3(1, 1, 1), AmbIntensity: 0 });
  if (type === 'ParticleEmitter2') Object.assign(node, {
    Speed: 10, Variation: 0, Latitude: 20, Gravity: 0, LifeSpan: 1, EmissionRate: 10, Width: 4, Length: 4,
    FilterMode: 1, Rows: 1, Columns: 1, FrameFlags: 1, TailLength: 0, Time: 0.5,
    SegmentColor: [V3(0.2, 0.7, 1), V3(0.3, 0.9, 1), V3(0.1, 0.3, 1)], Alpha: new Uint8Array([255, 200, 0]), ParticleScaling: V3(1, 1, 0),
    LifeSpanUVAnim: new Uint32Array([0, 0, 1]), DecayUVAnim: new Uint32Array([0, 0, 1]), TailUVAnim: new Uint32Array([0, 0, 1]), TailDecayUVAnim: new Uint32Array([0, 0, 1]),
    TextureID: model.Textures?.length ? 0 : null, ReplaceableId: 0, PriorityPlane: 0,
  });
  if (type === 'RibbonEmitter') {
    if (!model.Materials?.length) throw new Error('Create a material before adding a ribbon emitter.');
    Object.assign(node, { HeightAbove: 4, HeightBelow: 4, Alpha: 1, Color: V3(0.3, 0.8, 1), LifeSpan: 0.5, TextureSlot: 0, EmissionRate: 10, Rows: 1, Columns: 1, MaterialID: 0, Gravity: 0 });
  }
  if (type === 'ParticleEmitter') Object.assign(node, { EmissionRate: 10, Gravity: 0, Longitude: 0, Latitude: 0, Path: '', LifeSpan: 1, InitVelocity: 0 });
  if (type === 'ParticleEmitterPopcorn') {
    if (model.Version < 900) throw new Error('Popcorn emitters need a Reforged model version.');
    Object.assign(node, { LifeSpan: 1, EmissionRate: 0, Speed: 0, Color: V3(1, 1, 1), Alpha: 1, ReplaceableId: 0, Path: '', AnimVisibilityGuide: '' });
  }
  (model[collection] ||= []).push(node);
  (model.Nodes ||= [])[id] = node; (model.PivotPoints ||= [])[id] = pivot;
  // Object IDs remain stable. Extend each bind-pose array up to the new ID,
  // before the camera matrices, leaving every existing matrix in its slot.
  for (const pose of model.BindPoses || []) {
    const cameras = pose.Matrices.splice(pose.Matrices.length - (model.Cameras?.length || 0));
    while (pose.Matrices.length <= id) pose.Matrices.push(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]));
    pose.Matrices.push(...cameras);
  }
  updateCounts(model);
  return node;
}
export function deleteNode(model, id) {
  const node = nodeCollections(model).find((n) => n.ObjectId === id);
  if (!node) throw new Error(`Node ${id} does not exist.`);
  for (const [index, g] of (model.Geosets || []).entries()) {
    if ((g.Groups || []).some((group) => group.includes(id))) throw new Error(`Node ${id} is used by geoset ${index}. Reassign its matrix groups before deleting it.`);
    for (let i = 0; i < (g.SkinWeights?.length || 0); i += 8) for (let j = 0; j < 4; j++) if (g.SkinWeights[i + j] === id && g.SkinWeights[i + 4 + j]) throw new Error(`Node ${id} has weighted vertices in geoset ${index}. Reassign them before deleting it.`);
  }
  if (model.BindPoses?.length) throw new Error('Deleting nodes in a model with bind-pose matrices is not supported yet.');
  for (const child of nodeCollections(model)) if (child.Parent === id) child.Parent = node.Parent ?? null;
  for (const [collection] of Object.values(NODE_TYPES)) model[collection] = (model[collection] || []).filter((n) => n.ObjectId !== id);
  delete model.Nodes[id];
  model.PivotPoints[id] = V3();
  updateCounts(model);
  return node;
}
export const MODEL_COUNT_FIELDS = Object.freeze({ NumGeosets: 'Geosets', NumGeosetAnims: 'GeosetAnims', NumBones: 'Bones', NumHelpers: 'Helpers', NumLights: 'Lights', NumAttachments: 'Attachments', NumEvents: 'EventObjects', NumParticleEmitters: 'ParticleEmitters', NumParticleEmitters2: 'ParticleEmitters2', NumRibbonEmitters: 'RibbonEmitters' });
export function updateCounts(model) {
  for (const [field, key] of Object.entries(MODEL_COUNT_FIELDS)) model.Info[field] = model[key]?.length || 0;
}
export function duplicateGeoset(model, index) {
  if (!model.Geosets?.[index]) throw new Error('Select an existing geoset to duplicate.');
  const geoset = clone(model.Geosets[index]);
  if (geoset.Name) geoset.Name += ' copy';
  const newIndex = model.Geosets.push(geoset) - 1;
  for (const anim of [...model.GeosetAnims]) if (anim.GeosetId === index) model.GeosetAnims.push({ ...clone(anim), GeosetId: newIndex });
  for (const bone of model.Bones || []) if (bone.GeosetId === index) bone.GeosetId = null;
  updateCounts(model);
  return newIndex;
}
const noReference = id => id == null || id === -1 || id === 0xffffffff;
/** Remove geosets and repair every reference to them: geoset animations,
 * Bone.GeosetId/GeosetAnimId, Gliders and the Info counts. `removed` is a Set
 * of indices, or a Map old index → kept target index (a merge) or null (a
 * delete). A merged geoset's references move to its target, and bones that
 * used its geoset animation use the target's one in the same position.
 * References that were already out of range are kept unless `clearInvalid`.
 * Returns oldToNew: the new index of every old geoset, or null. */
export function removeGeosets(model, removed, { clearInvalid = false } = {}) {
  const targets = removed instanceof Map ? removed : new Map([...removed].map(id => [id, null]));
  const count = model.Geosets.length, oldToNew = new Array(count).fill(null);
  for (let i = 0, next = 0; i < count; i++) if (!targets.has(i)) oldToNew[i] = next++;
  for (const [id, target] of targets) oldToNew[id] = target == null ? null : oldToNew[target];
  if (!targets.size) return oldToNew;
  const valid = id => Number.isInteger(id) && id >= 0 && id < count;
  const old = model.GeosetAnims || [], owned = new Map(), animMap = new Map(), kept = [];
  old.forEach((anim, i) => {
    if (!owned.has(anim.GeosetId)) owned.set(anim.GeosetId, []);
    owned.get(anim.GeosetId).push(i);
    if (!targets.has(anim.GeosetId)) { animMap.set(i, kept.length); kept.push(anim); }
  });
  old.forEach((anim, i) => {
    if (!targets.has(anim.GeosetId)) return;
    const target = targets.get(anim.GeosetId), into = target == null ? [] : owned.get(target) || [];
    const owner = into[owned.get(anim.GeosetId).indexOf(i)] ?? into[0];
    animMap.set(i, owner == null ? null : animMap.get(owner));
  });
  for (const anim of kept) if (valid(anim.GeosetId)) anim.GeosetId = oldToNew[anim.GeosetId];
  model.GeosetAnims = kept;
  model.Geosets = model.Geosets.filter((_, i) => !targets.has(i));
  for (const geoset of model.Geosets) {
    const stack = geoset._FxStack;
    if (!stack) continue;
    // FX fits the original members and stores the impact vertex in geoset-local coordinates.
    const survives = id => valid(id) && !targets.has(id);
    if (Array.isArray(stack.group)) stack.group = stack.group.filter(survives).map(id => oldToNew[id]);
    if (stack.contact) {
      const id = stack.contact.geoset;
      if (survives(id)) stack.contact.geoset = oldToNew[id];
      else stack.contact = null;
    }
  }
  for (const bone of model.Bones || []) {
    if (valid(bone.GeosetId)) bone.GeosetId = oldToNew[bone.GeosetId];
    else if (clearInvalid && !noReference(bone.GeosetId)) bone.GeosetId = null;
    if (animMap.has(bone.GeosetAnimId)) bone.GeosetAnimId = animMap.get(bone.GeosetAnimId);
    else if (clearInvalid && !noReference(bone.GeosetAnimId)) bone.GeosetAnimId = null;
  }
  if (model.Gliders) model.Gliders = model.Gliders.filter(glider => !valid(glider.GeosetId) || oldToNew[glider.GeosetId] != null)
    .map(glider => valid(glider.GeosetId) ? { ...glider, GeosetId: oldToNew[glider.GeosetId] } : glider);
  if (model.Info) { model.Info.NumGeosets = model.Geosets.length; model.Info.NumGeosetAnims = model.GeosetAnims.length; }
  return oldToNew;
}
export function deleteGeoset(model, index) {
  if (!model.Geosets?.[index]) throw new Error('Select an existing geoset to delete.');
  removeGeosets(model, new Set([index]));
  updateCounts(model);
}

// Quick area-weighted normals for generated geometry (Forge, shaping); user-facing buttons use NormalsXL.
export function recalculateNormals(geoset) {
  const vertices = geoset.Vertices, faces = geoset.Faces;
  const normals = new Float32Array(vertices.length);
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i] * 3, b = faces[i + 1] * 3, c = faces[i + 2] * 3;
    const ux = vertices[b] - vertices[a], uy = vertices[b + 1] - vertices[a + 1], uz = vertices[b + 2] - vertices[a + 2];
    const vx = vertices[c] - vertices[a], vy = vertices[c + 1] - vertices[a + 1], vz = vertices[c + 2] - vertices[a + 2];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const offset of [a, b, c]) for (let k = 0; k < 3; k++) normals[offset + k] += normal[k];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length > 1e-12) for (let k = 0; k < 3; k++) normals[i + k] /= length;
    else { normals[i] = 0; normals[i + 1] = 0; normals[i + 2] = 1; }
  }
  geoset.Normals = normals;
  return normals;
}
/** Box and radius (farthest vertex from the box centre) of flat XYZ vertices.
 * No vertices give zero extents. Throws when the radius cannot be stored. */
export function geosetBounds(vertices) {
  const min = V3(Infinity, Infinity, Infinity), max = V3(-Infinity, -Infinity, -Infinity);
  if (!vertices.length) return { MinimumExtent: V3(), MaximumExtent: V3(), BoundsRadius: 0 };
  for (let i = 0; i < vertices.length; i++) { const k = i % 3; min[k] = Math.min(min[k], vertices[i]); max[k] = Math.max(max[k], vertices[i]); }
  const center = min.map((v, i) => (v + max[i]) / 2); let radius = 0;
  for (let i = 0; i < vertices.length; i += 3) radius = Math.max(radius, Math.hypot(vertices[i] - center[0], vertices[i + 1] - center[1], vertices[i + 2] - center[2]));
  if (!Number.isFinite(Math.fround(radius))) throw new Error('The resulting mesh bounds exceed the file format’s coordinate range.');
  return { MinimumExtent: min, MaximumExtent: max, BoundsRadius: radius };
}
/** With geosetIndices, only those geosets are rewritten; the others keep their stored bounds. */
export function recalculateExtents(model, geosetIndices = null) {
  const min = V3(Infinity, Infinity, Infinity), max = V3(-Infinity, -Infinity, -Infinity), only = geosetIndices && new Set(geosetIndices);
  for (const [index, g] of (model.Geosets || []).entries()) {
    const stored = g.MinimumExtent?.length === 3 && g.MaximumExtent?.length === 3;
    const extent = !only || only.has(index) ? Object.assign(g, geosetBounds(g.Vertices)) : stored ? g : geosetBounds(g.Vertices);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], extent.MinimumExtent[k]); max[k] = Math.max(max[k], extent.MaximumExtent[k]); }
  }
  const vertices = model.Geosets?.length ? new Float32Array([...min, ...max]) : new Float32Array();
  Object.assign(model.Info, geosetBounds(vertices));
  // Existing animation bounds are intentionally retained; bind-pose geometry is
  // insufficient to compute their animated swept bounds.
  return model.Info;
}
/** Rotation is Euler XYZ in degrees, about the model origin. */
export function transformGeoset(geoset, { translation = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  if (typeof scale === 'number') scale = [scale, scale, scale];
  for (const value of [translation, rotation, scale]) if (value.length !== 3 || [...value].some((n) => !Number.isFinite(n))) throw new Error('Transforms need three finite values per vector.');
  if (scale.some((n) => Math.abs(n) < 1e-8)) throw new Error('Scale cannot be zero.');
  const angles = rotation.map((v) => v * Math.PI / 180);
  const [sx, sy, sz] = angles.map(Math.sin), [cx, cy, cz] = angles.map(Math.cos);
  const rotate = (x, y, z) => {
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    return [x * cz - y * sz, x * sz + y * cz, z];
  };
  for (let i = 0; i < geoset.Vertices.length; i += 3) {
    const value = rotate(geoset.Vertices[i] * scale[0], geoset.Vertices[i + 1] * scale[1], geoset.Vertices[i + 2] * scale[2]);
    for (let k = 0; k < 3; k++) geoset.Vertices[i + k] = value[k] + translation[k];
    const normal = rotate(geoset.Normals[i] / scale[0], geoset.Normals[i + 1] / scale[1], geoset.Normals[i + 2] / scale[2]);
    const length = Math.hypot(...normal) || 1;
    for (let k = 0; k < 3; k++) geoset.Normals[i + k] = normal[k] / length;
  }
  if (geoset.Tangents?.length) for (let i = 0; i < geoset.Tangents.length; i += 4) {
    const tangent = rotate(geoset.Tangents[i] * scale[0], geoset.Tangents[i + 1] * scale[1], geoset.Tangents[i + 2] * scale[2]);
    const length = Math.hypot(...tangent) || 1;
    for (let k = 0; k < 3; k++) geoset.Tangents[i + k] = tangent[k] / length;
    if (scale[0] * scale[1] * scale[2] < 0) geoset.Tangents[i + 3] *= -1;
  }
  if (scale[0] * scale[1] * scale[2] < 0) for (let i = 0; i < geoset.Faces.length; i += 3) [geoset.Faces[i + 1], geoset.Faces[i + 2]] = [geoset.Faces[i + 2], geoset.Faces[i + 1]];
  Object.assign(geoset, geosetBounds(geoset.Vertices));
  return geoset;
}

export function appendGeosetGeometry(target, source) {
  const targetCount = target.Vertices.length / 3, sourceCount = source.Vertices.length / 3;
  if (targetCount + sourceCount > 65536) throw new Error('Pasted geometry would exceed the geoset 16-bit vertex limit.');
  if (target.TVertices.length !== source.TVertices.length) throw new Error('Pasted geometry must have the same UV set count as its destination geoset.');
  if (!!target.Tangents?.length !== !!source.Tangents?.length) throw new Error('Pasted geometry must use the same tangent format as its destination geoset.');
  if (!!target.SkinWeights?.length !== !!source.SkinWeights?.length) throw new Error('Pasted geometry must use the same skin-weight format as its destination geoset.');

  const append = (left, right) => {
    const output = new left.constructor(left.length + right.length);
    output.set(left); output.set(right, left.length);
    return output;
  };
  const groups = target.Groups.map((group) => [...group]);
  const vertexGroups = new target.VertexGroup.constructor(source.VertexGroup.length);
  for (let vertex = 0; vertex < source.VertexGroup.length; vertex++) {
    const sourceGroup = source.Groups[source.VertexGroup[vertex]];
    if (!sourceGroup) throw new Error('Pasted geometry references a missing matrix group.');
    let mapped = groups.findIndex((group) => group.length === sourceGroup.length && group.every((id, index) => id === sourceGroup[index]));
    if (mapped < 0) mapped = groups.push([...sourceGroup]) - 1;
    if (mapped > 255) throw new Error('Pasted geometry would exceed the geoset matrix-group limit.');
    vertexGroups[vertex] = mapped;
  }
  const faces = new target.Faces.constructor(target.Faces.length + source.Faces.length);
  faces.set(target.Faces);
  for (let index = 0; index < source.Faces.length; index++) faces[target.Faces.length + index] = source.Faces[index] + targetCount;

  target.Vertices = append(target.Vertices, source.Vertices);
  target.Normals = append(target.Normals, source.Normals);
  target.Faces = faces;
  target.TVertices = target.TVertices.map((values, index) => append(values, source.TVertices[index]));
  target.VertexGroup = append(target.VertexGroup, vertexGroups);
  target.Groups = groups;
  target.TotalGroupsCount = groups.reduce((total, group) => total + group.length, 0);
  if (target.Tangents?.length) target.Tangents = append(target.Tangents, source.Tangents);
  if (target.SkinWeights?.length) target.SkinWeights = append(target.SkinWeights, source.SkinWeights);
  Object.assign(target, geosetBounds(target.Vertices));
  return Array.from({ length: sourceCount }, (_, index) => targetCount + index);
}

// The key value used most often (earliest wins a tie).
function mostCommonKeyValue(track) {
  const counts = new Map();
  for (const key of track.Keys) {
    const id = Array.from(key.Vector, v => Math.round(v * 1e4)).join(',');
    const entry = counts.get(id) || counts.set(id, { value: key.Vector, count: 0 }).get(id);
    entry.count++;
  }
  let best = null;
  for (const entry of counts.values()) if (!best || entry.count > best.count) best = entry;
  return best?.value;
}
/** Parts pasted from another model take one RGB, the geoset's most common, and
 * never bring a global sequence along on their geoset animation. */
function flattenPastedGeosetAnimation(anim) {
  const flatten = (property, keep) => {
    const track = anim[property];
    if (!track?.Keys || keep(track)) return;
    const value = mostCommonKeyValue(track) ?? anim._MdxDefaults?.[property];
    if (value == null) delete anim[property];
    else anim[property] = property === 'Color' ? new Float32Array(value) : (value.length ? value[0] : value);
    if (anim._MdxDefaults) { delete anim._MdxDefaults[property]; if (!Object.keys(anim._MdxDefaults).length) delete anim._MdxDefaults; }
  };
  flatten('Color', () => false);
  flatten('Alpha', track => track.GlobalSeqId == null || track.GlobalSeqId === -1);
}

/** Append selected geometry with its required rig, textures and animation dependencies. */
export function importGeosets(target, source, selectedIndices = source.Geosets.map((_, i) => i), anchor = null, { sameModel = false, targetGeoset = null, rigidNode = null, existingNodeMap = null, flattenGeosetAnimations = false, newGeosets = false } = {}) {
  source = adaptPasteFormat(source, target.Version);
  if (anchor && typeof anchor === 'object') anchor = anchor.ObjectId;
  if (anchor != null && !target.Nodes?.[anchor]) throw new Error('The destination anchor node does not exist.');
  if (rigidNode && typeof rigidNode === 'object') rigidNode = rigidNode.ObjectId;
  if (rigidNode != null && !target.Nodes?.[rigidNode]) throw new Error('The rigid paste anchor node does not exist.');
  const rigid = rigidNode != null, reuseExisting = sameModel && anchor == null && !rigid;
  const indices = [...new Set(selectedIndices)];
  if (!indices.length) return { geosetIndices: [], selection: {}, nodeMap: {}, materialMap: {}, textureMap: {}, warnings: [] };
  for (const index of indices) if (!source.Geosets?.[index]) throw new Error(`Source geoset ${index} does not exist.`);
  const { requireNode, requiredNodes: neededNodes, globalRef, textureRef, materialRef, maps } = createResourceImporter(source, target, {
    // Reuse identical global sequences, texture animations and materials already
    // in the destination so a remapped material still matches its twin.
    reuseTextures: 'fingerprint', reuseGlobals: true, reuseTextureAnims: true,
    validGlobalId: (id, model) => model.GlobalSequences[id] !== undefined,
    keyArrayType: 'int32', fingerprint, requireLayers: true, defaultsAfterSlots: true,
    reuseMaterials: true,
    existingMaterial: old => {
      if (!reuseExisting) return -1;
      const original = fingerprint(target.Materials[old]) === fingerprint(source.Materials[old]) ? old : -1;
      return original >= 0 ? original : target.Materials.findIndex(material => fingerprint(material) === fingerprint(source.Materials[old]));
    },
  });
  for (const index of indices) {
    const g = source.Geosets[index];
    if (!rigid) {
      for (const id of (g.Groups || []).flat()) requireNode(id);
      for (let i = 0; i < (g.SkinWeights?.length || 0); i += 8) for (let k = 0; k < 4; k++) if (g.SkinWeights[i + 4 + k]) requireNode(g.SkinWeights[i + k]);
    }
  }
  maps.geosets = new Map(); maps.geosetAnims = new Map();
  const createdNodes = new Set(), createdGeosets = new Set(), selections = new Map();
  // A destination that keeps no geoset animation bounds gets none with pasted geosets.
  const keepBounds = keepsGeosetAnimationBounds(target);
  for (const id of neededNodes) {
    if (reuseExisting) {
      const destinationId = existingNodeMap?.get(id) ?? id;
      if (!target.Nodes?.[destinationId]) throw new Error(`The original pasted bone or node ${id} no longer exists in this model.`);
      maps.nodes.set(id, destinationId);
      continue;
    }
    const original = source.Nodes[id];
    const type = Object.keys(NODE_TYPES).find((name) => source[NODE_TYPES[name][0]]?.some((n) => n.ObjectId === id));
    const created = createNode(target, type);
    maps.nodes.set(id, created.ObjectId);
    createdNodes.add(id);
    const newID = created.ObjectId;
    Object.assign(created, clone(original), { ObjectId: newID, Parent: original.Parent == null || original.Parent === -1 ? anchor : maps.nodes.get(original.Parent), Name: `${original.Name}_import` });
    created.PivotPoint = clone(source.PivotPoints[id] || original.PivotPoint || V3()); target.PivotPoints[newID] = created.PivotPoint;
    for (const [index, pose] of (target.BindPoses || []).entries()) if (source.BindPoses?.[index]?.Matrices?.[id]) pose.Matrices[newID] = clone(source.BindPoses[index].Matrices[id]);
    if (type === 'Bone') { created.GeosetId = null; created.GeosetAnimId = null; }
    if (type === 'ParticleEmitter2') created.TextureID = textureRef(created.TextureID);
    if (type === 'RibbonEmitter') created.MaterialID = materialRef(created.MaterialID);
    globalRef(created);
  }
  for (const index of indices) {
    const g = clone(source.Geosets[index]);
    g.MaterialID = materialRef(g.MaterialID);
    if (!g.Faces.length) { g.PrimitiveTypes = new Uint32Array(); g.PrimitiveCounts = new Uint32Array(); }
    if (rigid) {
      const count = g.Vertices.length / 3;
      g.Groups = [[rigidNode]]; g.TotalGroupsCount = 1; g.VertexGroup = new Uint8Array(count);
      if (g.SkinWeights?.length) {
        const maximum = target.Version >= 1400 ? 65535 : 255;
        if (rigidNode > maximum) throw new Error(`DummyBone must have an object ID from 0 to ${maximum} for weighted geometry.`);
        g.SkinWeights = new (target.Version >= 1400 ? Uint16Array : Uint8Array)(count * 8);
        for (let vertex = 0; vertex < count; vertex++) g.SkinWeights.set([rigidNode, 0, 0, 0, 255, 0, 0, 0], vertex * 8);
      }
    } else {
      g.Groups = g.Groups.map((group) => group.map((id) => maps.nodes.get(id)));
      // Widen before assigning destination IDs, which can exceed a donor's
      // eight-bit range. Keep the donor width until remapping when narrowing.
      if (g.SkinWeights?.length && target.Version >= 1400) g.SkinWeights = Uint16Array.from(g.SkinWeights);
      for (let i = 0; i < (g.SkinWeights?.length || 0); i += 8) for (let k = 0; k < 4; k++) {
        if (g.SkinWeights[i + 4 + k]) {
          const mapped = maps.nodes.get(g.SkinWeights[i + k]);
          if (mapped > (target.Version >= 1400 ? 65535 : 255)) throw new Error('Imported weighted skin would exceed the format bone-index capacity.');
          g.SkinWeights[i + k] = mapped;
        } else g.SkinWeights[i + k] = 0;
      }
      if (g.SkinWeights?.length) g.SkinWeights = (target.Version >= 1400 ? Uint16Array : Uint8Array).from(g.SkinWeights);
    }
    const requestedTarget = indices.length === 1 && Number.isInteger(targetGeoset) && targetGeoset >= 0 ? targetGeoset : index;
    const destination = reuseExisting && !newGeosets && target.Geosets[requestedTarget]?.MaterialID === g.MaterialID ? requestedTarget : null;
    if (destination != null) {
      const added = appendGeosetGeometry(target.Geosets[destination], g);
      maps.geosets.set(index, destination);
      selections.set(destination, [...(selections.get(destination) || []), ...added]);
    } else {
      if (!keepBounds) g.Anims = [];
      const added = target.Geosets.push(g) - 1;
      maps.geosets.set(index, added); createdGeosets.add(index);
      selections.set(added, Array.from({ length: g.Vertices.length / 3 }, (_, vertex) => vertex));
    }
  }
  for (const [index, anim] of source.GeosetAnims.entries()) if (createdGeosets.has(anim.GeosetId)) {
    const copy = clone(anim); copy.GeosetId = maps.geosets.get(anim.GeosetId);
    if (flattenGeosetAnimations) flattenPastedGeosetAnimation(copy);
    globalRef(copy);
    maps.geosetAnims.set(index, target.GeosetAnims.push(copy) - 1);
  }
  for (const old of createdNodes) {
    const id = maps.nodes.get(old);
    const original = source.Nodes[old], node = target.Nodes[id];
    if ('GeosetId' in original) node.GeosetId = maps.geosets.get(original.GeosetId) ?? null;
    if ('GeosetAnimId' in original) node.GeosetAnimId = maps.geosetAnims.get(original.GeosetAnimId) ?? null;
  }
  normalizeModel(target); updateCounts(target); recalculateExtents(target);
  const warnings = reuseExisting && !maps.textureAnims.size ? [] : ['Imported animation keys retain their source frame times. Destination sequence definitions are unchanged; align intervals when needed.'];
  if (rigid) warnings.push('Pasted geometry is rigidly attached to DummyBone.');
  else if (anchor != null) warnings.push('Imported roots are parented to the anchor; its transforms now affect the imported rig.');
  return { geosetIndices: [...new Set(maps.geosets.values())], geosetMap: Object.fromEntries(maps.geosets), selection: Object.fromEntries(selections), nodeMap: Object.fromEntries(maps.nodes), materialMap: Object.fromEntries(maps.materials), textureMap: Object.fromEntries(maps.textures), warnings };
}

function makeGeoset(vertices, faces, material, bone = 0) {
  const geoset = {
    Vertices: new Float32Array(vertices), Faces: new Uint16Array(faces), Normals: new Float32Array(vertices.length),
    TVertices: [new Float32Array(vertices.length / 3 * 2)], VertexGroup: new Uint8Array(vertices.length / 3), Groups: [[bone]], TotalGroupsCount: 1,
    ...geosetBounds(vertices), Anims: [], MaterialID: material, SelectionGroup: 0, Unselectable: false,
  };
  for (let i = 0; i < vertices.length / 3; i++) { geoset.TVertices[0][i * 2] = (vertices[i * 3] + 50) / 100; geoset.TVertices[0][i * 2 + 1] = vertices[i * 3 + 2] / 200; }
  recalculateNormals(geoset); return geoset;
}
function prism(outline, depth, material, bone = 0) {
  const vertices = [], faces = [], n = outline.length;
  for (const y of [-depth / 2, depth / 2]) for (const [x, z] of outline) vertices.push(x, y, z);
  // Convex outlines are ordered counterclockwise in X/Z space.
  for (let i = 1; i < n - 1; i++) faces.push(0, i, i + 1, n, n + i + 1, n + i);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push(i, j + n, j, i, i + n, j + n); }
  return makeGeoset(vertices, faces, material, bone);
}
export function createDemoDocument() {
  const model = emptyModel(800, 'Aether Runeblade');
  model.Textures = [{ Image: '', ReplaceableId: 1, Flags: 0 }];
  model.Materials = [
    { PriorityPlane: 0, RenderMode: 0, Layers: [{ FilterMode: 0, Shading: 16, TextureID: 0, TVertexAnimId: null, CoordId: 0, Alpha: 1 }] },
    { PriorityPlane: 0, RenderMode: 0, Layers: [{ FilterMode: 0, Shading: 16, TextureID: 0, TVertexAnimId: null, CoordId: 0, Alpha: 1 }] },
    { PriorityPlane: 0, RenderMode: 0, Layers: [{ FilterMode: 0, Shading: 16, TextureID: 0, TVertexAnimId: null, CoordId: 0, Alpha: 1 }] },
    { PriorityPlane: 1, RenderMode: 0, Layers: [{ FilterMode: 3, Shading: 17, TextureID: 0, TVertexAnimId: null, CoordId: 0, Alpha: 1 }] },
  ];
  const root = createNode(model, 'Bone'); root.Name = 'Blade_Root'; root.PivotPoint[2] = 80;
  root.Translation = { LineType: 1, Keys: [0, 1000, 2000].map((Frame, i) => ({ Frame, Vector: V3(0, 0, i === 1 ? 8 : 0) })) };
  root.Rotation = { LineType: 1, Keys: [0, 1000, 2000].map((Frame, i) => ({ Frame, Vector: new Float32Array([0, 0, Math.sin((i === 1 ? 0.08 : -0.08) / 2), Math.cos(0.08 / 2)]) })) };
  const rune = createNode(model, 'Bone'); rune.Name = 'Rune_Core'; rune.Parent = root.ObjectId; rune.PivotPoint[2] = 128;
  const attachment = createNode(model, 'Attachment'); attachment.Name = 'weapon'; attachment.Parent = root.ObjectId; attachment.PivotPoint[2] = 46;
  model.Geosets = [
    prism([[-11, 74], [11, 74], [15, 112], [9, 157], [0, 193], [-9, 157], [-15, 112]], 5, 0),
    prism([[-48, 69], [-38, 59], [0, 70], [38, 59], [48, 69], [0, 82]], 10, 1),
    prism([[-6, 30], [6, 30], [6, 69], [-6, 69]], 9, 2),
    prism([[-10, 24], [0, 15], [10, 24], [0, 36]], 10, 1),
    prism([[0, 104], [5, 127], [0, 151], [-5, 127]], 5.6, 3, rune.ObjectId),
  ];
  const colors = [[0.70, 0.82, 0.92], [0.70, 0.44, 0.12], [0.15, 0.18, 0.25], [0.78, 0.52, 0.16], [0.16, 0.82, 1]];
  model.GeosetAnims = model.Geosets.map((_, i) => ({ GeosetId: i, Alpha: i === 4 ? { LineType: 1, Keys: [0, 1000, 2000].map((Frame, k) => ({ Frame, Vector: new Float32Array([k === 1 ? 0.5 : 1]) })) } : 1, Color: new Float32Array(colors[i]), Flags: 2 }));
  recalculateExtents(model);
  const extent = { MinimumExtent: V3(-58, -20, 5), MaximumExtent: V3(58, 20, 211), BoundsRadius: 124 };
  model.Sequences = [{ Name: 'Stand', Interval: new Uint32Array([0, 2000]), NonLooping: false, MoveSpeed: 0, Rarity: 0, ...clone(extent) }];
  for (const g of model.Geosets) g.Anims = [clone(extent)];
  updateCounts(model);
  normalizeModel(model);
  const source = '// MDLVis Modern — original synthetic demonstration model.\n// Free to edit and redistribute. No Blizzard assets are included.\n' + generateMDL(model);
  return openDocument(source, 'Aether-Runeblade.mdl');
}
