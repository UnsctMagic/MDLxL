import { Buffer } from 'buffer';
import { parseMdl } from './mdl-lossless.js';
import { parseMdx } from './mdx-container.js';
import { globalSequenceId, isGlobalTrack, visitTracks } from './animation.js';

export const ANIMATION_SPEED_KEY = '_AnimationSpeed';
export const ANIMATION_SPEED_FRAME = '_AnimationSpeedFrame';
export const ANIMATION_SPEED_EVENTS = '_AnimationSpeedEvents';
export const ANIMATION_SPEED_LEGACY_TAG = 'MDLXL_ANIMATION_SPEED_V1:6324b9ab-c97d-4884-bffa-a623adc41438';
export const ANIMATION_SPEED_TAG = 'MDLXL_ANIMATION_SPEED_V2:6324b9ab-c97d-4884-bffa-a623adc41438';
export const ANIMATION_SPEED_CHUNK = 'XLAS';
export const ANIMATION_SPEED_SECTIONS = ['Sequences', 'GeosetAnims', 'Materials', 'TextureAnims', 'Nodes', 'Cameras', ANIMATION_SPEED_KEY];
const privateKeys = new Set([ANIMATION_SPEED_KEY, ANIMATION_SPEED_FRAME, ANIMATION_SPEED_EVENTS]);
const prefixes = [`// ${ANIMATION_SPEED_TAG} `, `// ${ANIMATION_SPEED_LEGACY_TAG} `];
const MAX_FRAME = 0x7fffffff;
const MIN_FRAME = -0x80000000;
const percentValid = value => Number.isInteger(value) && value >= 1 && value <= 300;
const intervalValid = value => Array.isArray(value) && value.length === 2 && value.every(frame => Number.isInteger(frame) && frame >= 0 && frame <= MAX_FRAME) && value[1] >= value[0];

export function animationSpeed(sequence) { return sequence?.[ANIMATION_SPEED_KEY]?.percent ?? 100; }
export function animationSpeedChecked(sequence) { return sequence?.[ANIMATION_SPEED_KEY]?.checked !== false; }
export function animationMasterSpeed(model) { return model[ANIMATION_SPEED_KEY]?.master ?? 100; }

export function forgetAnimationSpeed(model) {
  // Global-sequence channels carry speed records too, so visit every channel.
  visitTracks(model, track => { for (const key of track.Keys) delete key[ANIMATION_SPEED_FRAME]; }, {
    skip: [...privateKeys, 'Nodes', 'EventTrack'],
    event: node => { delete node[ANIMATION_SPEED_EVENTS]; },
  });
  for (const sequence of model.Sequences || []) delete sequence[ANIMATION_SPEED_KEY];
  delete model[ANIMATION_SPEED_KEY];
}

// Visit native records once, avoiding the Nodes aliases and editor annotations.
function timingRecords(model) {
  const tracks = [], events = [];
  visitTracks(model, (value, { path }) => { if (!isGlobalTrack(value)) tracks.push({ value, path }); }, {
    skip: [...privateKeys, 'Nodes', 'EventTrack'],
    event: (value, { path }) => { if (!isGlobalTrack(value)) events.push({ value, path }); },
  });
  return { tracks, events };
}

function mapFrame(frame, ranges, inverse = false) {
  let shift = 0;
  for (const range of ranges) {
    const from = inverse ? range.current : range.original, to = inverse ? range.original : range.current;
    if (frame < from[0]) break;
    if (frame <= from[1]) return to[0] + (from[1] === from[0] ? 0 : (frame - from[0]) / (from[1] - from[0]) * (to[1] - to[0]));
    shift = to[1] - from[1];
  }
  return frame + shift;
}

function rangesFor(model) {
  const sequences = (model.Sequences || []).map((sequence, index) => ({ sequence, index })).sort((a, b) => a.sequence.Interval[0] - b.sequence.Interval[0]);
  let shift = 0;
  return sequences.map(({ sequence, index }) => {
    const current = Array.from(sequence.Interval);
    const original = sequence[ANIMATION_SPEED_KEY]?.originalInterval || [current[0] - shift, current[1] - shift];
    shift = current[1] - original[1];
    return { sequence, index, original, current };
  });
}

function ensureBaseline(model) {
  const ranges = rangesFor(model);
  for (const { sequence, original } of ranges) sequence[ANIMATION_SPEED_KEY] = { originalInterval: original, percent: 100, checked: true, ...sequence[ANIMATION_SPEED_KEY] };
  (model[ANIMATION_SPEED_KEY] ||= {}).master ??= 100;
  return ranges;
}

function originalFrames(frames, stored, ranges) {
  const unused = [...(stored || [])], byFrame = new Map();
  unused.forEach((item, i) => {
    if (!item) return;
    if (!byFrame.has(item.frame)) byFrame.set(item.frame, { indices: [], cursor: 0 });
    byFrame.get(item.frame).indices.push(i);
  });
  return frames.map((frame, i) => {
    const candidates = byFrame.get(frame);
    while (candidates && candidates.cursor < candidates.indices.length && !unused[candidates.indices[candidates.cursor]]) candidates.cursor++;
    const match = unused[i]?.frame === frame ? i : candidates?.indices[candidates.cursor] ?? -1;
    const previous = match < 0 ? null : unused[match];
    if (match >= 0) unused[match] = null;
    return previous ? previous.originalFrame : mapFrame(frame, ranges, true);
  });
}

export function setAnimationSpeedChecked(model, index, checked) {
  if (!model.Sequences?.[index]) throw new Error('Select an animation before adjusting speed.');
  (model.Sequences[index][ANIMATION_SPEED_KEY] ||= {}).checked = !!checked;
}

/** Change real native intervals, every local channel, and local event frames.
 * Original integer frames are retained in memory for the open session so
 * repeated adjustments cannot accumulate rounding errors. Key values and spline
 * controls are never changed, including when restoring the original timing. */
export function setAnimationActualSpeed(model, index, percent) {
  if (!percentValid(percent)) throw new Error('Animation speed must be a whole percent from 1 to 300.');
  if (index !== null && !model.Sequences?.[index]) throw new Error('Select an animation before adjusting speed.');
  if (!(model.Sequences || []).some((sequence, i) => (index === null ? animationSpeedChecked(sequence) : i === index) && animationSpeed(sequence) !== percent)) {
    if (index === null && model.Sequences?.some(sequence => sequence[ANIMATION_SPEED_KEY]?.originalInterval)) (model[ANIMATION_SPEED_KEY] ||= {}).master = percent;
    return;
  }
  const ranges = rangesFor(model), records = timingRecords(model);
  const next = ranges.map(range => ({ ...range, current: [...range.current] }));
  let shift = 0;
  for (let i = 0; i < next.length; i++) {
    const range = next[i], original = range.original;
    if (i && original[0] < next[i - 1].original[1]) throw new Error('Overlapping animation intervals must be separated before changing their speed.');
    const affected = index === null ? animationSpeedChecked(range.sequence) : range.index === index;
    const speed = affected ? percent : animationSpeed(range.sequence);
    const duration = original[1] - original[0];
    const length = affected ? duration ? Math.max(1, Math.round(duration * 100 / speed)) : 0 : range.current[1] - range.current[0];
    range.current = [original[0] + shift, original[0] + shift + length];
    if (!intervalValid(range.current)) throw new Error('There is not enough frame space for this animation speed.');
    shift += length - duration;
  }
  const edits = [];
  const retime = (frames, baselines) => originalFrames(frames, baselines, ranges).map(originalFrame => {
    const target = Math.round(mapFrame(originalFrame, next));
    if (target < MIN_FRAME || target > MAX_FRAME) throw new Error('There is not enough frame space for this animation speed.');
    return { originalFrame, frame: target };
  });
  for (const { value } of records.tracks) {
    const frames = value.Keys.map(key => key.Frame);
    const mapped = retime(frames, value.Keys.map(key => key[ANIMATION_SPEED_FRAME]));
    for (let i = 1; i < mapped.length; i++) if (frames[i] > frames[i - 1] && mapped[i].frame <= mapped[i - 1].frame) throw new Error('This animation speed would merge distinct keyframes. Choose a slower speed.');
    edits.push(() => value.Keys.forEach((key, i) => { key.Frame = mapped[i].frame; key[ANIMATION_SPEED_FRAME] = mapped[i]; }));
  }
  for (const { value } of records.events) {
    const mapped = retime(Array.from(value.EventTrack), value[ANIMATION_SPEED_EVENTS]);
    edits.push(() => {
      const frames = mapped.map(record => record.frame);
      value.EventTrack = ArrayBuffer.isView(value.EventTrack) ? new value.EventTrack.constructor(frames) : frames;
      value[ANIMATION_SPEED_EVENTS] = mapped;
    });
  }
  // Commit only after every interval/channel has been checked.
  ensureBaseline(model);
  for (const range of next) {
    const sequence = range.sequence;
    const affected = index === null ? animationSpeedChecked(sequence) : range.index === index;
    if (affected) sequence[ANIMATION_SPEED_KEY].percent = percent;
    sequence.Interval = ArrayBuffer.isView(sequence.Interval) ? new sequence.Interval.constructor(range.current) : range.current;
  }
  if (index === null) model[ANIMATION_SPEED_KEY].master = percent;
  for (const edit of edits) edit();
}

/** Speed state of each global sequence, kept beside model.GlobalSequences.
 * A record only counts while its duration still matches the global sequence;
 * after a typed length change the current timing becomes the new 100%. */
function globalSpeedRecord(model, globalSeqId) {
  const record = model[ANIMATION_SPEED_KEY]?.globals?.[globalSeqId];
  return record && record.duration === model.GlobalSequences?.[globalSeqId] ? record : null;
}

export function globalAnimationSpeed(model, globalSeqId) { return globalSpeedRecord(model, globalSeqId)?.percent ?? 100; }

/** Keep global speed records in step when global sequences are reordered
 * (order lists old indices) or one is deleted (removed index). */
export function remapGlobalAnimationSpeed(model, { order, removed } = {}) {
  const globals = model[ANIMATION_SPEED_KEY]?.globals;
  if (!globals) return;
  if (order) model[ANIMATION_SPEED_KEY].globals = order.map(index => globals[index]);
  else if (Number.isInteger(removed)) globals.splice(removed, 1);
}

/** Retime one global sequence: its length and every key and event frame on
 * that clock scale together, so it loops faster or slower. Original frames are
 * kept for the open session, so repeated changes do not drift. Key values and
 * spline controls are never changed. */
export function setGlobalAnimationSpeed(model, globalSeqId, percent) {
  if (!percentValid(percent)) throw new Error('Animation speed must be a whole percent from 1 to 300.');
  const duration = model.GlobalSequences?.[globalSeqId];
  if (!Number.isInteger(globalSeqId) || !(duration > 0)) throw new Error('Select a global sequence before adjusting speed.');
  const record = globalSpeedRecord(model, globalSeqId) || { originalDuration: duration, duration, percent: 100 };
  if (record.percent === percent) return false;
  const scale = 100 / percent, nextDuration = Math.max(1, Math.round(record.originalDuration * scale));
  if (nextDuration > MAX_FRAME) throw new Error('There is not enough frame space for this animation speed.');
  const original = (frame, stored) => stored?.frame === frame ? stored.originalFrame : frame * record.percent / 100;
  const target = originalFrame => Math.round(originalFrame * scale);
  const edits = [];
  visitTracks(model, track => {
    if (globalSequenceId(track) !== globalSeqId) return;
    const mapped = track.Keys.map(key => { const originalFrame = original(key.Frame, key[ANIMATION_SPEED_FRAME]); return { originalFrame, frame: target(originalFrame) }; });
    for (let i = 1; i < mapped.length; i++) if (track.Keys[i].Frame > track.Keys[i - 1].Frame && mapped[i].frame <= mapped[i - 1].frame) throw new Error('This animation speed would merge distinct keyframes. Choose a slower speed.');
    edits.push(() => track.Keys.forEach((key, i) => { key.Frame = mapped[i].frame; key[ANIMATION_SPEED_FRAME] = mapped[i]; }));
  }, {
    skip: [...privateKeys, 'Nodes', 'EventTrack'],
    event: node => {
      if (globalSequenceId(node) !== globalSeqId) return;
      const stored = [...(node[ANIMATION_SPEED_EVENTS] || [])];
      const mapped = Array.from(node.EventTrack).map(frame => {
        const index = stored.findIndex(item => item?.frame === frame);
        const originalFrame = original(frame, index < 0 ? null : stored.splice(index, 1)[0]);
        return { originalFrame, frame: target(originalFrame) };
      });
      edits.push(() => {
        const frames = mapped.map(item => item.frame);
        node.EventTrack = ArrayBuffer.isView(node.EventTrack) ? new node.EventTrack.constructor(frames) : frames;
        node[ANIMATION_SPEED_EVENTS] = mapped;
      });
    },
  });
  // Commit only after every channel on this clock has been checked.
  for (const edit of edits) edit();
  model.GlobalSequences[globalSeqId] = nextDuration;
  const globals = ((model[ANIMATION_SPEED_KEY] ||= {}).globals ||= []);
  globals[globalSeqId] = { originalDuration: record.originalDuration, duration: nextDuration, percent };
  return true;
}

export function isAnimationSpeedChunk(bytes, chunk) {
  return chunk.tag === ANIMATION_SPEED_CHUNK && prefixes.includes(Buffer.from(bytes).subarray(chunk.payloadOffset, chunk.payloadOffset + prefixes[0].length).toString('utf8'));
}

export function animationSpeedRecords(bytes, format, container) {
  if (format === 'mdl') return (container || parseMdl(bytes)).tokens.filter(token => token.kind === 'line-comment' && prefixes.some(tag => token.raw.toString('utf8').startsWith(tag))).map(token => ({ start: token.start, end: token.end + (bytes[token.end] === 13 ? (bytes[token.end + 1] === 10 ? 2 : 1) : bytes[token.end] === 10 ? 1 : 0), payload: token.raw }));
  return (container || parseMdx(bytes)).chunks.filter(chunk => isAnimationSpeedChunk(bytes, chunk)).map(chunk => ({ start: chunk.offset, end: chunk.payloadOffset + chunk.declaredSize, payload: bytes.subarray(chunk.payloadOffset, chunk.payloadOffset + chunk.declaredSize) }));
}

/** Remove MDLxL animation speed annotations written by earlier versions.
 * Speed changes are saved as native timing only, so a stale annotation must not
 * outlive the next save. Native data and other comments/chunks stay intact. */
export function stripAnimationSpeed(input, format) {
  const bytes = Buffer.from(input), parts = [];
  let cursor = 0;
  for (const record of animationSpeedRecords(bytes, format)) { parts.push(bytes.subarray(cursor, record.start)); cursor = record.end; }
  parts.push(bytes.subarray(cursor));
  return Buffer.concat(parts);
}
