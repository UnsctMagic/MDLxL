import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Vector3 } from 'three';
import { allNodes } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
const m = parseMDX(readFileSync(process.argv[2]).buffer), idOf = n => allNodes(m).find(x => x.Name === n).ObjectId;
const C = [1, 2, 3].map(n => { const id = idOf(`Flail_Ball${n}`), sum = new Vector3(); let c = 0; for (const g of m.Geosets) g.VertexGroup.forEach((gr, v) => { if ([...g.Groups[gr]].includes(id)) { sum.add(new Vector3(g.Vertices[v*3], g.Vertices[v*3+1], g.Vertices[v*3+2])); c++; } }); return { id, c: sum.divideScalar(c) }; });
for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) { const seq = m.Sequences.findIndex(s => s.Name === name), [s, e] = m.Sequences[seq].Interval, row = [], sp = []; let prev;
  for (let t = s; t <= e + 0.5; t += 1000 / 30) { const w = transferSample(m, seq, Math.round(Math.min(t, e))).world, b = C.map(({ id, c }) => c.clone().applyMatrix4(w.get(id)));
    row.push(Math.min(b[0].distanceTo(b[1]), b[1].distanceTo(b[2]), b[0].distanceTo(b[2]))); if (prev) sp.push(Math.max(...b.map((x, i) => x.distanceTo(prev[i])))); prev = b; }
  console.log(name, 'closest per frame:', row.map(x => x.toFixed(0)).join(' ')); console.log('   fastest ball per frame:', sp.map(x => x.toFixed(0)).join(' ')); }
