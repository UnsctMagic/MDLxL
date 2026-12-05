import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransplantBuilder } from '../app/transplant-builder.js';
import { Worker } from 'node:worker_threads';
import { allNodes, sampleTrack } from '../src/animation.js';
import { buildTune } from '../src/anim-tune.js';
import { buildFeel, suggestFeelBones, tuneFeelSettings } from '../src/anim-feel.js';
import { buildTuneFeel } from '../src/tune-feel.js';
import { transferNodeTracks } from '../src/anim-transfer.js';
import { loadTuneModel, skipWithoutModels, testModel, tuneSequence } from './helpers/tune-samples.js';

const real = skipWithoutModels(test);
const ROWS = [
  ['ease', 50], ['overlap', 50], ['settle', 40], ['weight', 50], ['heavy', 60], ['loose', 60],
  ['steps', 60], ['anticipation', 50], ['exaggerate', 40], ['life', 50], ['hits', 60],
];
const clone = value => structuredClone(value);
const footmanPath = () => testModel('corpus-sd', 'human__footman.mdx');
const ghoulPath = () => testModel('corpus-sd', 'undead__ghoul.mdx');
const names = model => new Set((model.Sequences || []).map(sequence => sequence.Name));
function rowState(model, sequence, row, enabled) {
  const length = model.Sequences[sequence].Interval[1] - model.Sequences[sequence].Interval[0];
  const feel = { ease: 0, overlap: 0, settle: 0, weight: 0, heavy: 0, loose: 0, steps: 0, anticipation: 0, exaggerate: 0, life: 0,
    thunk: 60, flinch: 60, thunks: [Math.min(500, length - 60)], flinches: [Math.min(700, length - 60)] };
  if (row !== 'hits') feel[row] = ROWS.find(([key]) => key === row)[1];
  const on = enabled ? { [row]: true } : {};
  return { sequence, actor: 'both', parts: { armR: { offset: [30, 0, 0] } }, sources: {}, feel, on };
}
function stageAB(model, sequence, tune) { return buildTune(model, sequence, tune); }
function trackSnapshot(result) {
  return [...result.tracks].map(([id, properties]) => [id, Object.fromEntries(Object.entries(properties).map(([property, values]) => [property, Array.from(values)]))]).sort((a, b) => a[0] - b[0]);
}
function scratchWithStageAB(model, sequence, built) {
  const scratch = clone(model), byId = new Map(allNodes(scratch).map(node => [node.ObjectId, node]));
  for (const { id, property, track } of transferNodeTracks(scratch, sequence, built)) byId.get(id)[property] = track;
  return scratch;
}
function directFeelDense(model, sequence, tune, built) {
  const scratch = scratchWithStageAB(model, sequence, built), settings = tuneFeelSettings(scratch, tune), start = scratch.Sequences[sequence].Interval[0];
  for (const key of ['thunks', 'flinches']) if (settings[key]) settings[key] = settings[key].map(time => start + time);
  const direct = buildFeel(scratch, sequence, settings), tracks = new Map([...built.tracks].map(([id, props]) => [id, { ...props }]));
  for (const { id, property, track } of direct.tracks) {
    const rotation = property === 'Rotation', width = rotation ? 4 : 3, values = new Float32Array(built.times.length * width);
    built.times.forEach((time, index) => values.set(sampleTrack(track, start + time, {
      interval: scratch.Sequences[sequence].Interval, globalSequences: scratch.GlobalSequences, quaternion: rotation,
      fallback: rotation ? [0, 0, 0, 1] : [0, 0, 0],
    }), index * width));
    tracks.set(id, { ...tracks.get(id), [property]: values });
  }
  return { ...built, tracks, driven: [...tracks.keys()] };
}

real('each Feel row changes Stage C output independently at its ordered on value', async t => {
  const footman = loadTuneModel(footmanPath());
  for (const [row, value] of ROWS) {
    const model = row === 'loose' ? loadTuneModel(ghoulPath()) : footman;
    const seqName = row === 'loose' ? 'Attack -1' : row === 'steps' && names(model).has('Walk') ? 'Walk' : 'Attack - 1';
    const sequence = tuneSequence(model, seqName), off = rowState(model, sequence, row, false), on = rowState(model, sequence, row, true);
    off.feel[row] = value; on.feel[row] = value;
    const stage = stageAB(model, sequence, off), without = buildTuneFeel(model, sequence, off, stage), withRow = buildTuneFeel(model, sequence, on, stage);
    assert.notDeepEqual(trackSnapshot(withRow), trackSnapshot(without), row + ' at ' + value + ' changes the dense result');
    if (row === 'loose') assert.equal(suggestFeelBones(model).looseIds.length, 6, 'Ghoul Attack -1 has six suggested loose bones');
    await t.test(row, () => assert.ok(trackSnapshot(withRow).length > 0, row + ' produces a Stage C result'));
  }
});

real('all Feel rows off returns exactly the Stage A+B dense result', () => {
  const model = loadTuneModel(footmanPath()), sequence = tuneSequence(model, 'Attack - 1'), tune = rowState(model, sequence, 'ease', false);
  const built = stageAB(model, sequence, tune), result = buildTuneFeel(model, sequence, tune, built);
  assert.deepEqual(trackSnapshot(result), trackSnapshot(built));
});

real('Stage C matches buildFeel directly on a scratch pose with Stage A+B tracks and passthrough data', () => {
  const model = loadTuneModel(footmanPath()), sequence = tuneSequence(model, 'Attack - 1'), tune = rowState(model, sequence, 'hits', true);
  for (const [key, value] of ROWS) if (key !== 'hits') { tune.feel[key] = value; tune.on[key] = true; }
  tune.on.hits = true;
  const built = stageAB(model, sequence, tune), result = buildTuneFeel(model, sequence, tune, built);
  assert.deepEqual(trackSnapshot(result), trackSnapshot(directFeelDense(model, sequence, tune, built)));
});

real('the Feel worker holds the model and returns the direct dense Stage C result', async () => {
  const model = loadTuneModel(footmanPath()), sequence = tuneSequence(model, 'Attack - 1'), tune = rowState(model, sequence, 'hits', true);
  for (const [key, value] of ROWS) if (key !== 'hits') { tune.feel[key] = value; tune.on[key] = true; }
  tune.on.hits = true;
  const built = stageAB(model, sequence, tune), expected = buildTuneFeel(model, sequence, tune, built), id = 'tune-feel-worker-test';
  const bridge = `const { parentPort, workerData } = require('node:worker_threads');
    globalThis.self = { postMessage: value => parentPort.postMessage(value) };
    import(workerData.workerUrl).then(() => { parentPort.on('message', data => self.onmessage({ data })); parentPort.postMessage({ ready: true }); })
      .catch(error => parentPort.postMessage({ bridgeError: error.message }));`;
  const worker = new Worker(bridge, { eval: true, workerData: { workerUrl: new URL('../app/anim-feel.worker.js', import.meta.url).href } });
  try {
    const ready = await new Promise((resolve, reject) => {
      worker.once('error', reject);
      worker.once('message', value => value.bridgeError ? reject(new Error(value.bridgeError)) : resolve(value));
    });
    assert.equal(ready.ready, true, 'worker bridge imported the actual application worker');
    worker.postMessage({ hold: 'model', value: model });
    const response = new Promise((resolve, reject) => {
      worker.once('error', reject);
      worker.on('message', value => { if (value.id === id) value.error ? reject(new Error(value.error)) : resolve(value); });
    });
    worker.postMessage({ id, options: { sequence, tune, built } });
    const message = await response;
    assert.deepEqual(message.model, expected, 'worker Stage C dense result equals direct buildTuneFeel');
  } finally { await worker.terminate(); }
});

test('the window starts its Feel worker with only the recipient model', () => {
  const messages = [], worker = { postMessage: value => messages.push(value), terminate() {} };
  const builder = createTransplantBuilder({ spawn: () => worker, onResult() {} });
  const model = { Sequences: [] }, options = { sequence: 0 };
  try {
    builder.request({ key:'first', model, modelKey:1, options });
    assert.deepEqual(messages.filter(m => m.hold), [{hold:'model',value:model}]);
    assert.deepEqual(messages.at(-1).options, options);
  } finally { builder.dispose(); }
});
