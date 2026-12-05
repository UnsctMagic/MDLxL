import { buildFeel } from '../../src/anim-feel.js';
import { allNodes } from '../../src/animation.js';

export function applyResult(model, result) {
  const nodes = new Map(allNodes(model).map(node => [node.ObjectId, node]));
  for (const { id, property, track } of result.tracks) nodes.get(id)[property] = structuredClone(track);
}

// The frozen digests include two retired report fields. Restore those metadata bytes only
// when comparing with the historical full-result hashes; all motion data comes from Feel.
export function feelSnapshot(model, sequence, settings) {
  const result = buildFeel(model, sequence, settings);
  const legs = result.rig.legs;
  return { ...result, rig: { ...result.rig, deathStyle: legs && legs < 4 ? 'knees' : 'limp', shortFall: false } };
}
