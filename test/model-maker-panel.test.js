import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { BODY_PARAMS, BODY_PARTS } from '../src/model-maker-params.js';
import { individualFields } from '../src/model-maker-digits.js';
import { LIMB_POSE_EVERYWHERE, PART_GROUPS, PIECE_MAP, copySection, panelSections, sectionNote, sectionOpen, sectionOrder } from '../src/model-maker-panel.js';
import { LANGUAGES, catalog, loadLanguage, translate } from '../src/localization.js';

// Every piece, type and side switched on: every slider of a part shows.
const everything = new Proxy({}, { get: () => true });
const parts = BODY_PARTS.map(part => part.id);
const plain = label => label.slice(label.indexOf('\u0004') + 1);

test('every slider of every part shows in exactly one section of its panel', () => {
  for (const part of parts) {
    const sections = panelSections(part, everything);
    const keys = sections.flatMap(section => section.rows.map(row => row.field.key));
    assert.equal(new Set(keys).size, keys.length, part + ': a slider shows twice: ' + keys.join(', '));
    const own = BODY_PARAMS.filter(field => field.part === part).map(field => field.key);
    for (const key of own) assert.equal(keys.filter(item => item === key).length, 1, part + ': ' + key);
    // Besides its own, a part shows only its limb's pose.
    for (const key of keys) if (!own.includes(key)) assert.ok(['armAngle', 'crouch', 'bow', 'stanceWidth'].includes(key), part + ': ' + key);
  }
  for (const kind of ['finger', 'toe']) {
    const fields = individualFields(kind, 2), sections = panelSections(kind, everything, { fields });
    assert.deepEqual(sections.flatMap(section => section.rows.map(row => row.field.key)).sort(), fields.map(field => field.key).sort());
    assert.deepEqual(sections.map(section => section.id), ['shape', 'pose']);
  }
});

test('a slider the table does not name yet still gets a section', () => {
  const extra = [
    { part: 'hand', key: 'fingerKnuckleBend', label: 'Knuckle bend', needs: 'fingers' },
    { part: 'hand', key: 'thumbAcross', label: 'Thumb across', needs: 'fingers' },
    { part: 'hand', key: 'palmCup', label: 'Palm cup' },
    { part: 'head', key: 'hornWobble', label: 'Horn wobble', needs: 'horns' },
  ];
  const where = (part, key) => panelSections(part, everything, { fields: [...BODY_PARAMS.filter(field => field.part === part), ...extra.filter(field => field.part === part)] })
    .find(section => section.rows.some(row => row.field.key === key))?.id;
  assert.equal(where('hand', 'fingerKnuckleBend'), 'pose');
  assert.equal(where('hand', 'thumbAcross'), 'pose');
  assert.equal(where('hand', 'palmCup'), 'shape');
  assert.equal(where('head', 'hornWobble'), 'horns');
  const horns = panelSections('head', everything, { fields: [...BODY_PARAMS.filter(field => field.part === 'head'), extra[3]] }).find(section => section.id === 'horns');
  assert.ok(horns.rows.findIndex(row => row.field.key === 'hornWobble') < horns.rows.findIndex(row => row.place), 'A new piece slider goes above its placement');
});

test('every part keeps the fixed section order: Shape, Pose, then its pieces in body order', () => {
  const expected = {
    body: ['shape'], head: ['shape', 'pose', 'ears', 'horns', 'tusks', 'beard', 'moustache'],
    face: ['shape', 'eyes', 'nose', 'mouth', 'beard', 'moustache'], neck: ['shape', 'pose', 'mane'],
    chest: ['shape', 'pose', 'bust', 'spikes'], waist: ['shape', 'belly'], hips: ['shape', 'pose', 'belly', 'tail'],
    'upper-arm': ['shape', 'pose'], forearm: ['shape', 'pose', 'fur'], hand: ['shape', 'pose', 'fingers', 'claws'],
    thigh: ['shape', 'pose'], shin: ['shape', 'pose', 'fur'], foot: ['shape', 'pose', 'toes', 'claws'],
  };
  for (const part of parts) {
    assert.deepEqual(panelSections(part, everything).map(section => section.id), expected[part], part);
    assert.deepEqual(sectionOrder(part).filter(id => expected[part].includes(id)), expected[part], part);
  }
  // Inside a piece: Length first, its count next, placement last.
  const head = panelSections('head', everything);
  for (const id of ['ears', 'horns', 'tusks']) {
    const rows = head.find(section => section.id === id).rows;
    assert.equal(rows[0].label, 'Length', id);
    const place = rows.findIndex(row => row.place);
    assert.ok(place > 0 && rows.slice(place).every(row => row.place), id + ' placement rows stay together at the end');
  }
  assert.deepEqual(head.find(section => section.id === 'horns').rows.slice(0, 3).map(row => row.label), ['Length', 'Each side', 'Detail']);
  const hand = panelSections('hand', everything);
  assert.deepEqual(hand.find(section => section.id === 'claws').rows.map(row => row.field.key), ['claws', 'clawCount', 'clawDetail', 'clawTurn', 'clawTilt', 'clawSpread']);
  assert.deepEqual(hand.find(section => section.id === 'shape').rows.map(row => row.field.key), ['handLength', 'handWidth', 'handThickness', 'handUnchunk']);
  // Armour is the last row of Shape wherever a part has it.
  for (const part of ['chest', 'waist', 'hips', 'forearm', 'shin', 'foot'])
    assert.equal(panelSections(part, everything)[0].rows.at(-1).field.key, part + 'Armour', part);
});

test('a missing piece shows only the slider that adds it, folded, and says none', () => {
  const head = panelSections('head', { face: false });
  for (const id of ['ears', 'horns', 'tusks', 'beard', 'moustache']) {
    const section = head.find(item => item.id === id);
    assert.equal(section.rows.length, 1, id);
    assert.equal(section.rows[0].label, 'Length', id);
    assert.equal(section.present, false); assert.equal(section.defaultOpen, false);
    assert.equal(sectionNote(section, {}), 'none');
  }
  const horns = panelSections('head', { horns: true }).find(item => item.id === 'horns');
  assert.equal(horns.defaultOpen, true);
  assert.equal(sectionNote(horns, { hornCount: 2 }), '2 each side');
  // A fist has no finger rows: no Fingers section. A talon foot counts its toes in front.
  assert.ok(!panelSections('hand', { claws: true, fistClaws: true }).some(section => section.id === 'fingers'));
  const talon = panelSections('foot', { toes: true, talon: true }).find(section => section.id === 'toes');
  assert.equal(talon.rows[0].label, 'Toes in front');
  assert.equal(sectionNote(panelSections('hips', { tail: true }).find(item => item.id === 'tail'), { tailEnd: 'Spade' }), 'Spade');
});

test('a limb pose shows on every part of the limb, behind one switch', () => {
  assert.equal(LIMB_POSE_EVERYWHERE, true);
  const pose = (part, limbPose) => panelSections(part, everything, { limbPose }).find(section => section.id === 'pose')?.rows.map(row => row.field.key) || [];
  for (const part of ['thigh', 'shin', 'foot']) for (const key of ['crouch', 'bow', 'stanceWidth']) assert.ok(pose(part).includes(key), part + ' ' + key);
  for (const part of ['upper-arm', 'forearm', 'hand']) assert.ok(pose(part).includes('armAngle'), part);
  assert.deepEqual(pose('shin', false), []);
  assert.deepEqual(pose('foot', false), ['toeCurl', 'toeSpread', 'toeKnuckle', 'toeTip']);
  // A pose of only the limb's rows starts folded; a part's own pose starts open.
  assert.equal(panelSections('shin', everything).find(section => section.id === 'pose').defaultOpen, false);
  assert.equal(panelSections('thigh', everything).find(section => section.id === 'pose').defaultOpen, true);
});

test('names are unique: every row inside a section, and every slider name on a panel', () => {
  for (const part of [...parts, 'finger', 'toe']) {
    const sections = panelSections(part, everything, part === 'finger' || part === 'toe' ? { fields: individualFields(part, 1) } : undefined);
    for (const section of sections) {
      const words = section.rows.map(row => plain(row.label));
      assert.equal(new Set(words).size, words.length, part + '/' + section.id + ': ' + words.join(', '));
    }
    const names = sections.flatMap(section => section.rows.map(row => row.field.label));
    assert.equal(new Set(names).size, names.length, part + ': ' + names.join(', '));
  }
  // The hotkey list no longer has three "Head Raise".
  const head = BODY_PARAMS.filter(field => field.part === 'head').map(field => field.label);
  assert.equal(new Set(head).size, head.length, head.join(', '));
});

test('the panel words are translated in every language', async () => {
  await Promise.all(LANGUAGES.map(({ id }) => loadLanguage(id)));
  const words = new Set(['Shape', 'Pose', 'Texture', 'Parts', 'Pieces', 'Body', 'none', 'clay', 'Placement (both sides)', 'Style', 'maker\u0004End',
    'These move every copy together, mirrored. To move just one, click it on the body and use the tools in the corner.',
    ...PART_GROUPS.map(group => group.name), ...PIECE_MAP.map(piece => piece.title)]);
  for (const part of parts) for (const section of panelSections(part, everything)) {
    words.add(section.title);
    for (const row of section.rows) { words.add(row.label); words.add(row.field.label); if (row.field.tooltip) words.add(row.field.tooltip); }
  }
  const coming = new Set(['Knuckle bend', 'Middle bend', 'Tip bend', 'Thumb bend', 'Thumb across', 'Splay', 'Grip gap']);
  for (const { id } of LANGUAGES) if (id !== 'en') for (const word of words) {
    if (coming.has(word)) continue;
    // Some words read the same in a language (Pose): an entry of its own is enough.
    assert.ok(Object.hasOwn(catalog(id), word) || translate(word, id) !== plain(word), id + ': ' + word);
  }
  for (const { id } of LANGUAGES) if (id !== 'en') assert.notEqual(translate('2 each side', id), '2 each side', id);
});

async function component(file) {
  const result = await build({ entryPoints: [new URL('../app/' + file, import.meta.url).pathname.replace(/^\/(\w:)/, '$1')], bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', loader: { '.css': 'empty' }, logLevel: 'silent' });
  const module = { exports: {} }, require = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}
const { PanelHeading, PanelSection, PartsMap, PiecesMap } = await component('ModelMakerPanel.jsx');
// The buttons a component draws, by its hotkey id, run as the user's click would run them.
function buttons(element, found = {}) {
  if (Array.isArray(element)) { element.forEach(item => buttons(item, found)); return found; }
  if (!element || typeof element !== 'object') return found;
  if (typeof element.type === 'function') return buttons(element.type(element.props), found);
  if (element.type === 'button') found[element.props['data-hotkey'].replace('model-maker:', '')] = element.props;
  buttons(element.props?.children, found);
  return found;
}

test('the heading leads to every part of the group, and Body back to the whole body', () => {
  for (const group of PART_GROUPS) for (const part of group.parts) {
    const picked = [];
    const shown = buttons(React.createElement(PanelHeading, { part, features: { face: true }, onPart: id => picked.push(id) }));
    assert.deepEqual(Object.keys(shown), ['go-body', ...group.parts.map(id => 'go-' + id)], part);
    for (const id of group.parts) shown['go-' + id].onClick();
    shown['go-body'].onClick();
    assert.deepEqual(picked, [...group.parts, null], part);
    assert.equal(shown['go-' + part]['aria-pressed'], true);
  }
  // Without Face detail the head's group has no face; the whole body has no group line.
  assert.ok(!('go-face' in buttons(React.createElement(PanelHeading, { part: 'neck', features: {}, onPart() {} }))));
  assert.deepEqual(buttons(React.createElement(PanelHeading, { part: null, features: {}, onPart() {} })), {});
  // A finger leads back to its hand.
  const picked = [];
  const finger = buttons(React.createElement(PanelHeading, { part: 'hand', digit: { kind: 'finger', index: 2 }, digitLabel: 'Finger 2', features: {}, onPart: id => picked.push(id) }));
  finger['back-hand'].onClick();
  assert.deepEqual(picked, ['hand']);
  assert.equal(finger['go-hand']['aria-pressed'], false);
});

test('the body map picks parts and opens a piece where it lives', () => {
  const picked = [], opened = [];
  const map = buttons(React.createElement(PartsMap, { features: { face: true }, onPart: id => picked.push(id) }));
  assert.deepEqual(Object.keys(map).sort(), parts.filter(id => id !== 'body').map(id => 'go-' + id).sort());
  for (const props of Object.values(map)) props.onClick();
  assert.equal(picked.length, parts.length - 1);
  const pieces = buttons(React.createElement(PiecesMap, { features: { face: true }, onPiece: (part, id) => opened.push(part + '/' + id) }));
  pieces['where-claws-foot'].onClick(); pieces['where-tail-hips'].onClick(); pieces['where-fur-shin'].onClick();
  assert.deepEqual(opened, ['foot/claws', 'hips/tail', 'shin/fur']);
  // Every map target is a section that part really has.
  for (const piece of PIECE_MAP) for (const part of piece.parts)
    assert.ok(panelSections(part, everything).some(section => section.id === piece.id), piece.id + ' on ' + part);
  assert.equal(copySection('horn2L'), 'horns'); assert.equal(copySection('earR'), 'ears'); assert.equal(copySection(null), null);
});

test('a section remembers being folded or opened, and builds no sliders while folded', () => {
  assert.equal(sectionOpen({}, 'hand/claws', true), true);
  assert.equal(sectionOpen({ 'hand/claws': false }, 'hand/claws', true), false);
  assert.equal(sectionOpen({ 'hand/claws': true }, 'hand/claws', false), true);
  const toggled = [];
  const shut = PanelSection({ id: 'claws', title: 'Claws', open: false, onToggle: open => toggled.push(open), children: 'rows' });
  assert.equal(shut.props.children, null);
  assert.equal(shut.props['data-section'], 'claws');
  shut.props.onToggle(false); shut.props.onToggle(true);
  assert.deepEqual(toggled, [true], 'Only a real change is stored');
  assert.equal(PanelSection({ id: 'claws', title: 'Claws', open: true, onToggle() {}, children: 'rows' }).props.children, 'rows');
  // The window keeps the choices under one stored key, per part and section.
  const source = readFileSync(new URL('../app/ModelMaker.jsx', import.meta.url), 'utf8');
  assert.match(source, /useStoredState\('mdlxl-model-maker-sections',\{\}\)/);
  assert.match(source, /foldPart\+'\/'\+id/);
});
