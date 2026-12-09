// Attack - 3 end: per 1/30 s, each ball's travel and the weapon's travel, over the last 14 frames.
import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Vector3 } from 'three';
import { allNodes } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
import { applyTune, buildTune } from '../../src/anim-tune.js';
const FILE = process.argv[2] || 'D:/Claude/MDLxL-TestModels/tune-swing/BazokaGuy_NeonBase.mdx', bytes = readFileSync(FILE);
const head = process.argv[3] === 'head', weights = (process.argv[4] || '11,12,13,14,15').split(',').map(Number);
for (const weight of weights) {
  const m = parseMDX(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), seq = m.Sequences.findIndex(s => s.Name === 'Attack - 3'), nodes = allNodes(m), node = n => nodes.find(x => x.Name === n), idOf = n => node(n).ObjectId, bones = {};
  if (head) bones[idOf('Flail_Base')] = { kind: 'chain' };
  for (const n of [1, 2, 3]) { bones[idOf(`Flail_Chain${n}_1`)] = { kind: 'chain' }; bones[idOf(`Flail_Chain${n}_2`)] = { kind: 'chain' }; bones[idOf(`Flail_Ball${n}`)] = { kind: 'ball', weight }; }
  applyTune(m, seq, buildTune(m, seq, { sequence: seq, actor: 'both', parts: {}, sources: {}, swing: { bones } }));
  const [s, e] = m.Sequences[seq].Interval, piv = n => new Vector3().fromArray(node(n).PivotPoint);
  const C = [1, 2, 3].map(n => { const id = idOf(`Flail_Ball${n}`), sum = new Vector3(); let c = 0; for (const g of m.Geosets) g.VertexGroup.forEach((gr, v) => { if ([...g.Groups[gr]].includes(id)) { sum.add(new Vector3(g.Vertices[v*3], g.Vertices[v*3+1], g.Vertices[v*3+2])); c++; } }); return sum.divideScalar(c); });
  const ts = []; for (let t = s; t <= e + 0.5; t += 1000 / 30) ts.push(Math.round(Math.min(t, e)));
  const pos = ts.map(t => { const w = transferSample(m, seq, t).world; return { b: [1, 2, 3].map(n => C[n - 1].clone().applyMatrix4(w.get(idOf(`Flail_Ball${n}`)))), h: piv('Flail_Base').applyMatrix4(w.get(idOf('Flail_Base'))) }; });
  const rows = [];
  for (let k = Math.max(1, pos.length - 14); k < pos.length; k++) rows.push(`[${Math.min(pos[k].b[0].distanceTo(pos[k].b[1]), pos[k].b[1].distanceTo(pos[k].b[2]), pos[k].b[0].distanceTo(pos[k].b[2])).toFixed(0)}]${pos[k].b.map((b, i) => b.distanceTo(pos[k - 1].b[i]).toFixed(0)).join('/')}(${pos[k].h.distanceTo(pos[k - 1].h).toFixed(0)})`);
  console.log(`w${weight} ${rows.join(' ')}`);
}
