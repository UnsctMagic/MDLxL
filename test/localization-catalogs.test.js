import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import { translate } from '../src/localization.js';
import { LANGUAGES as CATALOG_LANGUAGES, loadLanguage as loadCatalogForTests, catalog as loadedCatalog } from '../src/localization.js';
await Promise.all(CATALOG_LANGUAGES.map(({ id }) => loadCatalogForTests(id)));
const russian = loadedCatalog('ru');
import ru from '../src/locales/ru.json' with { type: 'json' };
import es from '../src/locales/es.json' with { type: 'json' };
import zh from '../src/locales/zh.json' with { type: 'json' };
import additions from './fixtures/locale-french-german-sources.json' with { type: 'json' };
import fr from '../src/locales/fr.json' with { type: 'json' };
import de from '../src/locales/de.json' with { type: 'json' };

// Each language has exactly one catalog. These texts used to be defined
// several times across release-named files, and the later file won; the
// single catalog must keep that winning text.
test('consolidated catalogs keep the text that previously won each override', () => {
  const expected = {
    ru: { Rotation: 'Вращение', Light: 'Свет', Sequences: 'Анимации', 'Keyboard Shortcuts': 'Горячие клавиши', Intensity: 'Интенсивность', Name: 'Имя' },
    es: { 'Clear selection': 'Deseleccionar todo', 'Clear History': 'Borrar historial', 'Work mode': 'Modo de edición', Display: 'Visualización', Shade: 'Sombreado' },
    zh: { 'Citadel Paint': '城堡漆', Sequences: '序列', Intensity: '亮度' },
  };
  for (const [locale, rows] of Object.entries(expected)) for (const [source, text] of Object.entries(rows)) assert.equal(translate(source, locale), text, `${locale}: ${source}`);
});

test('each language catalog has the expected size and only usable entries', () => {
  assert.deepEqual(russian, ru);
  const catalogs = [ru, es, zh, fr, de];
  assert.deepEqual(catalogs.map(pack => Object.keys(pack).length), [9532, 9542, 9438, 9665, 9665]);
  for (const pack of catalogs) assert.ok(pack['Rise on Death']);
  // 0.41.0: Bone names on hover (PR 708) and the Simplified rotate settings (PR 720) shipped untranslated.
  for (const pack of catalogs) for (const label of ['Bone names on hover','Simplified','Separate handle speed','Dragging away from handles (Workplane off)','Starts a new outline. What you shaped stays.']) assert.ok(pack[label], label);
  for (const pack of catalogs) for (const label of ['Apply to all','Keep individual changes','Individual emitter changes','Delete emitter','Formation','Pull the emitters together or spread them apart.']) assert.ok(pack[label],label);
  for (const pack of catalogs) for (const label of ['Fire hair','Flames','Embers','Splinters','Glow orb','Drops','Bubbles','Spark spray','Circling stars','Circling lights','Grey cloud','Ghost flames','Rune discs','Falling stars','Sparkles','Flare sparks','Ghost wisps','Light wisps','Inward swirl','Rising glyphs','Small sparks','Green haze','Ground rune rings']) assert.ok(pack[label],label);
  for (const pack of catalogs) {
    assert.equal(Object.hasOwn(pack, 'Open the managers at Materials'), false);
    assert.equal(Object.hasOwn(pack, 'Loading managers…'), false);
  }
  for (const pack of [ru, es, zh, fr, de]) for (const label of ['Create as overlay','Arc welder','White ice','Rune glow','Ice surface','Drag the UV map to position the runes.']) assert.ok(pack[label],label);
  for (const pack of catalogs) for (const label of ['Preview RGB', 'Preview RGB {0}', 'Reset preview RGB', 'Hide extras']) {
    assert.ok(pack[label], label);
  }
  for (const pack of [ru, es, zh, fr, de]) for (const key of [
    'Use JavaScript for this job?', 'JavaScript can speed up repeated checks.', 'Open as new model',
    'Editing during the merge can bring this choice back. You can still change the view, selection or animation.',
  ]) assert.ok(Object.hasOwn(pack, key), key);
  // The removed delegation labels/tips are gone; the chat picker's texts are translated.
  for (const pack of [ru, es, zh, fr, de]) for (const key of ['Offload Mode', 'Job routing', 'Tiny job', 'Lighter model']) assert.equal(Object.hasOwn(pack, key), false);
  for (const pack of [ru, es, zh, fr, de]) for (const key of ['Current chat', 'Earlier chat', 'Earlier chats of this model are read only.', 'An earlier chat, read only. Use the current chat to continue.', 'The model for new requests.']) assert.ok(Object.hasOwn(pack, key), key);
  for (const source of Object.keys(ru)) assert.ok(Object.hasOwn(es, source), `es: ${source}`);
  for (const [locale, pack] of Object.entries({ ru, es, zh, fr, de })) for (const [source, value] of Object.entries(pack)) {
    assert.equal(source, source.trim(), `${locale}: ${source}`);
    assert.ok(typeof value === 'string' && value.trim() && !/�|undefined/.test(value), `${locale}: ${source}`);
  }
});

test('Call Upon Forge controls and actionable errors are translated in every catalog',()=>{
  for(const pack of [ru,es,zh,fr,de])for(const key of [
    'Enter the Forge','Call Upon Forge','Forge tools','Forge selection','Vertices','Edges','Faces','Commit','Cancel','Sections','Turn cuts',
    'Drag a selected face to extrude.','Select vertices to work on.','Select a complete face to use {0}.',
    'Select faces that follow the same surface to inset.','Choose between 2 and 64 sections.',
    'This operation exceeds the 65536-vertex geoset limit.','Select individual vertices.','Select complete edges.','Select complete faces.',
    'Number of sections made by the cuts.','Turn the cut direction.','Set the number of faces in the new shape.',
    'Keep this operation as one Undo step.','Discard this preview.',
  ])assert.ok(Object.hasOwn(pack,key)&&pack[key].trim(),key);
});

// The new catalogs use the same ordered union, including community Chinese-only labels.
test('French and German cover the ordered catalog union and preserve every data slot', () => {
 const keys = [...new Set([...Object.keys(es), ...Object.keys(ru), ...Object.keys(zh), ...additions])];
 const slots = value => [...value.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
 for (const [locale, pack] of Object.entries({fr,de})) {
  assert.deepEqual(Object.keys(pack), keys, locale);
  for (const key of keys) assert.deepEqual(slots(pack[key]), slots(key), locale + ': ' + key);
 }
});

test('French and German catalogs use UTF-8 text without double-decoded accents', () => {
 for(const [locale,pack] of Object.entries({fr,de}))for(const [key,value]of Object.entries(pack))
  assert.doesNotMatch(value,/\u00c3[\u0080-\u00bf\u0152\u0153\u0178\u0160\u0161\u017d\u017e]|\u00c2[\u0080-\u00bf]|\u00e2\u20ac|\ufffd/,locale+': '+key);
});

test('new catalogs retain CRLF source files with UTF-8 JSON', () => {
 for(const locale of ['fr','de']){
  const raw=readFileSync(new URL('../src/locales/'+locale+'.json',import.meta.url),'utf8');
  assert.doesNotMatch(raw,/(?<!\r)\n/,locale+' line endings');
  assert.doesNotMatch(raw,/\ufffd/,locale+' UTF-8');
  assert.ok(Object.keys(JSON.parse(raw)).length>7500);
 }
});

test('Sanity Check labels, statuses and displayed Hive diagnostic templates are translated', () => {
  const labels = [
    'Sanity Check', 'by GhostWolf and contributors', 'Close', 'Untitled', '· Format',
    'Check could not complete', 'Checking current model…', 'Advisory findings (',
    'errors ·', 'severe ·', 'warnings ·', 'unused notices',
    'Findings use zero-based indices. Naming, unused data and older compatibility heuristics require review; they are not proof of a game failure.',
    'Checks the current model, including unsaved edits. No model data is changed. Texture file availability and in-game behavior are not tested.',
    'Check partially completed', 'Review findings', 'No issues found by these checks',
    'The bundled mdx-m3-viewer checker supports this comparison for classic version 800 only.',
    'The bundled mdx-m3-viewer checker could not load.', 'warning', 'error', 'severe', 'unused',
  ];
  const templates = [
    ['mdx-m3-viewer comparison could not complete: {0}', ['The bundled mdx-m3-viewer checker could not load.']],
    ['Track {0} at frame {1} is not in any sequence', ['17', '171667']],
    ['Expected {0} pivot points, got {1}', ['116', '119']],
    ['Missing opening track for sequence "{0}" at frame {1} where it is needed', ['Attack - Slam', '170000']],
  ];
  for (const [locale, pack] of Object.entries({ ru, es, zh, fr, de })) {
    for (const source of labels) {
      const translated = translate(source, locale);
      assert.ok(Object.hasOwn(pack, source) || translated !== source, `${locale}: ${source}`);
      if (Object.hasOwn(pack, source)) assert.equal(translated, pack[source], `${locale}: ${source}`);
    }
    for (const [source, values] of templates) {
      assert.ok(Object.hasOwn(pack, source), `${locale}: ${source}`);
      const populated = source.replace(/\{(\d+)\}/g, (_, index) => values[index]);
      const expected = pack[source].replace(/\{(\d+)\}/g, (_, index) => translate(values[index], locale));
      assert.equal(translate(populated, locale), expected, `${locale}: ${source}`);
    }
  }
});

test('the UV preview and emitter visibility controls have translated labels', () => {
  const controls = ['Preview RGB', 'Test RGB', 'Preview RGB R', 'Reset preview RGB',
    'The active geoset’s RGB (0–255). Change a value to preview a different RGB; the model is not changed.',
    'Shows the whole model’s RGB in the preview, like the RGB switch in Vertices.', 'View All Emitters'];
  for (const locale of ['ru', 'es', 'zh', 'fr', 'de']) {
    for (const label of controls) assert.notEqual(translate(label, locale), label, `${locale}: ${label}`);
  }
});
