// Per chain: bend between link 1 and link 2, link 2 and ball; how fast it changes; twist per frame (turn not explained by direction).
import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Vector3, Quaternion, Matrix4 } from 'three';
import { allNodes } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
const rot = mat => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(mat));
const deg = r => r * 180 / Math.PI, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
for (const f of process.argv.slice(2)) { const m = parseMDX(readFileSync(f).buffer); console.log('##', f.split('/').pop());
  const node = n => allNodes(m).find(x => x.Name === n), piv = n => new Vector3().fromArray(node(n).PivotPoint);
  for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) { const seq = m.Sequences.findIndex(s => s.Name === name), [s, e] = m.Sequences[seq].Interval; const rows = [];
    for (const c of [1, 2, 3]) { const names = [`Flail_Base`, `Flail_Chain${c}_1`, `Flail_Chain${c}_2`, `Flail_Ball${c}`];
      const id = names.map(n => node(n).ObjectId); const cen = (() => { const sum = new Vector3(); let k = 0; for (const g of m.Geosets) g.VertexGroup.forEach((gr, v) => { if ([...g.Groups[gr]].includes(id[3])) { sum.add(new Vector3(g.Vertices[v*3], g.Vertices[v*3+1], g.Vertices[v*3+2])); k++; } }); return sum.divideScalar(k); })();
      const B = [[], [], []], tw = [[], [], []]; let prev = null;
      for (let t = s; t <= e; t += 1000 / 30) { const w = transferSample(m, seq, Math.round(t)).world;
        const p = [piv(names[1]).applyMatrix4(w.get(id[1])), piv(names[2]).applyMatrix4(w.get(id[2])), piv(names[3]).applyMatrix4(w.get(id[3])), cen.clone().applyMatrix4(w.get(id[3]))];
        const head = piv(names[1]).applyMatrix4(w.get(id[0])).sub(piv('Flail_Base').applyMatrix4(w.get(id[0])));
        const d = [p[1].clone().sub(p[0]), p[2].clone().sub(p[1]), p[3].clone().sub(p[2])];
        B[0].push(deg(head.angleTo(d[0]))); B[1].push(deg(d[0].angleTo(d[1]))); B[2].push(deg(d[1].angleTo(d[2])));
        const q = id.slice(1).map(i => rot(w.get(i)));
        if (prev) q.forEach((qq, j) => { const total = 2 * Math.acos(Math.min(1, Math.abs(qq.dot(prev.q[j])))); const dir = d[j].angleTo(prev.d[j]); tw[j].push(deg(Math.max(0, total - dir))); });
        prev = { q, d }; }
      const ch = a => a.slice(1).map((x, i) => Math.abs(x - a[i]));
      rows.push(`chain ${c}: bend head-link1 ${mean(B[0]).toFixed(0)}(${Math.min(...B[0]).toFixed(0)}-${Math.max(...B[0]).toFixed(0)}) link1-2 ${mean(B[1]).toFixed(0)}(${Math.min(...B[1]).toFixed(0)}-${Math.max(...B[1]).toFixed(0)}) chg ${mean(ch(B[1])).toFixed(0)}/${Math.max(...ch(B[1])).toFixed(0)} | link2-ball ${mean(B[2]).toFixed(0)}(${Math.min(...B[2]).toFixed(0)}-${Math.max(...B[2]).toFixed(0)}) chg ${mean(ch(B[2])).toFixed(0)}/${Math.max(...ch(B[2])).toFixed(0)} | twist/frame L1 ${mean(tw[0]).toFixed(0)}/${Math.max(...tw[0]).toFixed(0)} L2 ${mean(tw[1]).toFixed(0)}/${Math.max(...tw[1]).toFixed(0)} ball ${mean(tw[2]).toFixed(0)}/${Math.max(...tw[2]).toFixed(0)}`); }
    console.log(` ${name}\n  ` + rows.join('\n  ')); } }
