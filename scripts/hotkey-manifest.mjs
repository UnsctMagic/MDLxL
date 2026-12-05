// Builds src/hotkey-manifest.json: every data-hotkey-manual control (a control with no default key that
// the user can bind), so Settings lists windows never opened on this PC.
// Usage: node scripts/hotkey-manifest.mjs   (test/hotkey-default-overlaps.test.js fails when it is stale)
import { individualFields } from '../src/model-maker-digits.js';
import { BODY_DETAILS, BODY_PARAMS, BODY_PARTS, bodySliderHotkeyLabel } from '../src/model-maker-params.js';
import { TRANSFER_PART_LABELS } from '../src/anim-transfer.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { PIECE_MAP, partName } from '../src/model-maker-panel.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARKER = /data-hotkey="([^"]+)" data-hotkey-manual(?:="")?(?: data-hotkey-label="([^"]+)")?/g;

/** The id's first segment → the window it lives in (`group`, as controlWindow reports it) and its Settings category. */
export const MANUAL_WINDOWS = Object.freeze({
  eachPiece: { group: 'editor', category: 'Tools' },
  particles: { group: 'Particle Editor', category: 'Particle Editor' },
  'particle-library': { group: 'Particle Editor', category: 'Particle Library' },
  'particle-picture': { group: 'Particle Editor', category: 'Particle Editor' },
  transfer: { group: 'transfer', category: 'Transfer' },
  'texture-library': { group: 'texture-library', category: 'Texture Library' },
  'game-files': { group: 'texture-library', category: 'Game files' },
  showcase: { group: 'editor', category: 'Showcase' },
  optimizexl: { group: 'optimizexl', category: 'OptimizeXL' },
  'forge-image': { group: 'Forge', category: 'Forge' },
  uv: { group: 'UV Wrapper', category: 'UV' },
  'uv-wrapper': { group: 'UV Wrapper', category: 'UV Wrapper' },
  'animation-controller': { group: 'editor', category: 'Animation Controller' },
  portrait: { group: 'editor', category: 'Portrait' },
  pose: { group: 'editor', category: 'POSE' },
  'geoset-tabs': { group: 'editor', category: 'Geoset tabs' },
  'auto-corpse': { group: 'Auto Corpse', category: 'Auto Corpse' },
  'sort-my-mess': { group: 'Sort My Mess', category: 'Sort My Mess' },
  'model-maker': { group: 'Model Maker', category: 'Model Maker' },
  'surface-effects': { group: 'Surface Effects', category: 'Surface Effects' },
});

export function buildManifest(root = repoRoot) {
  const entries = new Map();
  const add = (id, label) => {
    const window = MANUAL_WINDOWS[id.split(':')[0]];
    if (!window) throw new Error(`No window is listed for ${id}: add its first segment to MANUAL_WINDOWS.`);
    if (entries.has(id) && entries.get(id).label !== label) throw new Error(`${id} has two labels: ${entries.get(id).label} and ${label}.`);
    entries.set(id, { id, label, ...window });
  };
  const dir = path.join(root, 'app');
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.jsx')).sort()) {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const match of source.matchAll(MARKER)) add(match[1], match[2] || source.slice(match.index, match.index + 300).match(/aria-label="([^"]+)"/)?.[1]);
    // The picked piece's tools on the stage use the same Model Maker ids.
    if (file === 'ModelMaker.jsx' || file === 'ModelMakerPieceTools.jsx' || file === 'ModelMakerPanel.jsx')
      for (const match of source.matchAll(/\bmanual\('([^']+)','([^']+)'\)/g)) add('model-maker:'+match[1],match[2]);
    if (file === 'Transfer.jsx') {
      for (const [part,label] of Object.entries(TRANSFER_PART_LABELS)) add('transfer:tune-part-' + part, label);
    }
    if (file === 'ModelMaker.jsx') {
      for (const label of ['Move','Rotate','Size']) add('model-maker:piece-'+label.toLowerCase(),label);
      for (const [prefix,values] of Object.entries({beard:['Full','Pointed','Forked'],'tail-end':['Point','Spade','Tuft','Club'],foot:['Block','Toes','Talon'],hand:['Fist','Fingers']})) {
        for (const value of values) add('model-maker:'+prefix+'-'+value.toLowerCase(),value);
      }
      for (const [id,label] of [['open','Open hand'],['grip','Grip'],['fist','Fist'],['claw','Claw']]) add('model-maker:hand-pose-'+id,label);
      for (const part of ['head','hand','foot']) {
        add('model-maker:mirror-'+part,'Mirror');
        add('model-maker:side-'+part+'-L','Left');
        add('model-maker:side-'+part+'-R','Right');
      }
      for (const label of ['Parts','Outline','Pull','Bulge','Dent','Smooth','Cut']) add('model-maker:tool-'+label.toLowerCase(),label);
      add('model-maker:texture-choose','Texture'); add('model-maker:texture-clear','Clear'); add('model-maker:edit-uv','Edit UV');
      for (const label of ['Select','Move','Rotate','Scale','All','Automatic']) add('model-maker:uv-'+label.toLowerCase(),'UV '+label);
      add('model-maker:mirror','Mirror'); add('model-maker:clear-shaping','Clear shaping');
      for (const [id,label] of Object.entries({chosen:'Animations',none:'None',library:'Library...',open:'Open file...'}))
        add('model-maker:animations-'+id,label);
      for (const [id,{name}] of Object.entries(BODY_DETAILS)) add('model-maker:detail-' + id,name);
      for (const {id,name} of BODY_MOLDS) add('model-maker:mold-' + id,name);
      // The panel heading and the whole body's map pick parts and open pieces.
      for (const {id,name} of BODY_PARTS) add('model-maker:go-' + id,name);
      for (const part of ['hand','foot']) add('model-maker:back-' + part,partName(part));
      for (const piece of PIECE_MAP) for (const part of piece.parts) add('model-maker:where-' + piece.id + '-' + part,piece.title + ': ' + partName(part));
      const digits = ['finger','toe'].flatMap(kind => [1,2,3,4,5].flatMap(index => individualFields(kind,index)));
      for (const field of [...BODY_PARAMS, ...digits, {key:'polygons',label:'Polygons'}, {key:'size',label:'Size'}, {key:'strength',label:'Strength'}, {key:'texture-repeat',label:'Repeat'}, {key:'simplify',label:'Simplify'}]) {
        const label = bodySliderHotkeyLabel(field);
        add('model-maker:slider-' + field.key,label);
        add('model-maker:' + field.key + '-up','Increase ' + label);
        add('model-maker:' + field.key + '-down','Decrease ' + label);
      }
    }
  }
  return [...entries.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export const manifestText = entries => '[\r\n' + entries.map(entry => '  ' + JSON.stringify(entry)).join(',\r\n') + '\r\n]\r\n';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const entries = buildManifest();
  fs.writeFileSync(path.join(repoRoot, 'src/hotkey-manifest.json'), manifestText(entries));
  console.log(`${entries.length} bindable controls with no default key.`);
}
