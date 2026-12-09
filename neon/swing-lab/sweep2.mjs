// Many runs on Neon's base: per run, the worst ball turn per 1/30 s, frames with a flail bone over 90°/frame,
// worst link bend, closest balls, Attack - 3 end lurch. Prints medians and worst over the runs.
import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Vector3, Quaternion, Matrix4 } from 'three';
import { allNodes } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
import { applyTune, buildTune } from '../../src/anim-tune.js';
const FILE = 'D:/Claude/MDLxL-TestModels/tune-swing/BazokaGuy_NeonBase.mdx', bytes = readFileSync(FILE);
const rot = m => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m));
const rows = [];
for (const head of [false, true]) for (const weight of [11, 12, 13, 14, 15]) for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) {
  const m = parseMDX(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), seq = m.Sequences.findIndex(s => s.Name === name), nodes = allNodes(m), node = n => nodes.find(x => x.Name === n), idOf = n => node(n).ObjectId, bones = {};
  if (head) bones[idOf('Flail_Base')] = { kind: 'chain' };
  for (const n of [1, 2, 3]) { bones[idOf(`Flail_Chain${n}_1`)] = { kind: 'chain' }; bones[idOf(`Flail_Chain${n}_2`)] = { kind: 'chain' }; bones[idOf(`Flail_Ball${n}`)] = { kind: 'ball', weight }; }
  applyTune(m, seq, buildTune(m, seq, { sequence: seq, actor: 'both', parts: {}, sources: {}, swing: { bones } }));
  const [s, e] = m.Sequences[seq].Interval, flail = nodes.filter(x => /^Flail_/.test(x.Name)), piv = n => new Vector3().fromArray(node(n).PivotPoint);
  const C = [1, 2, 3].map(n => { const id = idOf(`Flail_Ball${n}`), sum = new Vector3(); let c = 0; for (const g of m.Geosets) g.VertexGroup.forEach((gr, v) => { if ([...g.Groups[gr]].includes(id)) { sum.add(new Vector3(g.Vertices[v*3], g.Vertices[v*3+1], g.Vertices[v*3+2])); c++; } }); return sum.divideScalar(c); });
  let prevQ = null, prevB = null, turn = 0, over90 = 0, bend = 0, closest = 1e9; const speeds = [];
  for (let t = s; t <= e + 0.5; t += 1000 / 30) { const w = transferSample(m, seq, Math.round(Math.min(t, e))).world;
    const q = flail.map(x => rot(w.get(x.ObjectId))); if (prevQ) { const fr = Math.max(...q.map((x, i) => 2 * Math.acos(Math.min(1, Math.abs(x.dot(prevQ[i])))) * 57.3)); turn = Math.max(turn, fr); if (fr > 90) over90++; } prevQ = q;
    const b = [1, 2, 3].map(n => C[n - 1].clone().applyMatrix4(w.get(idOf(`Flail_Ball${n}`))));
    for (const n of [1, 2, 3]) { const p = [piv(`Flail_Chain${n}_1`).applyMatrix4(w.get(idOf(`Flail_Chain${n}_1`))), piv(`Flail_Chain${n}_2`).applyMatrix4(w.get(idOf(`Flail_Chain${n}_2`))), piv(`Flail_Ball${n}`).applyMatrix4(w.get(idOf(`Flail_Ball${n}`))), b[n - 1]];
      bend = Math.max(bend, p[1].clone().sub(p[0]).angleTo(p[2].clone().sub(p[1])) * 57.3, p[2].clone().sub(p[1]).angleTo(p[3].clone().sub(p[2])) * 57.3); }
    if (t > s + 40 && t < e - 80) closest = Math.min(closest, b[0].distanceTo(b[1]), b[1].distanceTo(b[2]), b[0].distanceTo(b[2]));
    if (prevB) speeds.push(Math.max(...b.map((x, i) => x.distanceTo(prevB[i])))); prevB = b; }
  rows.push({ head, weight, name, turn, over90, bend, closest, lurch: name === 'Attack - 3' ? Math.max(...speeds.slice(-2)) : null, fastest: Math.max(...speeds) });
}
const med = a => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
for (const head of [false, true]) for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) { const r = rows.filter(x => x.head === head && x.name === name);
  const f = k => `${med(r.map(x => x[k])).toFixed(0)}/${Math.max(...r.map(x => x[k])).toFixed(0)}`;
  console.log(`${head ? 'head  ' : 'nohead'} ${name.padEnd(22)} turn ${f('turn')} >90:${f('over90')} bend ${f('bend')} closest ${med(r.map(x => x.closest)).toFixed(0)}/${Math.min(...r.map(x => x.closest)).toFixed(0)} fastest ${f('fastest')}${name === 'Attack - 3' ? ' lurch ' + f('lurch') : ''}`); }
