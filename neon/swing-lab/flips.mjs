import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Quaternion, Matrix4, Vector3 } from 'three';
import { allNodes } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
const rot = mat => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(mat));
for (const f of process.argv.slice(2)) { const m = parseMDX(readFileSync(f).buffer); console.log('##', f.split('/').pop());
  for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) { const seq = m.Sequences.findIndex(s => s.Name === name), [s, e] = m.Sequences[seq].Interval; const rows = [];
    for (const n of allNodes(m).filter(x => /^Flail_/.test(x.Name))) { let prev = null, prevParent = null; const turns = [], local = [];
      const par = n.Parent;
      for (let t = s; t <= e; t += 1000 / 30) { const w = transferSample(m, seq, Math.round(t)).world; const q = rot(w.get(n.ObjectId)), qp = rot(w.get(par)); const l = qp.clone().invert().multiply(q);
        if (prev) { turns.push(2 * Math.acos(Math.min(1, Math.abs(q.dot(prev)))) * 180 / Math.PI); local.push(2 * Math.acos(Math.min(1, Math.abs(l.dot(prevParent)))) * 180 / Math.PI); } prev = q; prevParent = l; }
      const big = local.map((x, i) => [x, i]).filter(([x]) => x > 60).map(([x, i]) => `f${i}:${x.toFixed(0)}`);
      rows.push(`${n.Name.replace('Flail_', '').padEnd(9)} world max ${Math.max(...turns).toFixed(0).padStart(3)} | own turn mean ${(local.reduce((a, b) => a + b) / local.length).toFixed(0).padStart(3)} max ${Math.max(...local).toFixed(0).padStart(3)} ${big.slice(0, 6).join(' ')}`); }
    console.log(` ${name}\n  ` + rows.join('\n  ')); } }
