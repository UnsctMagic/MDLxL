// Our engine on a given file (all three chains + head marked, window defaults), then the same measures as neon.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseMDX, generateMDX } from 'war3-model';
import { Vector3, Quaternion, Matrix4 } from 'three';
import { allNodes } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
import { applyTune, buildTune } from '../../src/anim-tune.js';
const [file, outFile, headArg] = process.argv.slice(2), head = headArg !== 'nohead';
const m = parseMDX(readFileSync(file).buffer), ref = parseMDX(readFileSync('D:/Claude/MDLxL-TestModels/tune-swing/BazokaGuy_Improved_v2.mdx').buffer);
const idOf = (mm, n) => allNodes(mm).find(x => x.Name === n).ObjectId;
const rot = mat => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(mat));
for (const name of ['Attack - 3', 'Attack Walk Stand Spin']) {
  const seq = m.Sequences.findIndex(s => s.Name === name), bones = {};
  if (head) bones[idOf(m, 'Flail_Base')] = { kind: 'chain' };
  for (const n of [1, 2, 3]) { bones[idOf(m, `Flail_Chain${n}_1`)] = { kind: 'chain' }; bones[idOf(m, `Flail_Chain${n}_2`)] = { kind: 'chain' }; bones[idOf(m, `Flail_Ball${n}`)] = { kind: 'ball' }; }
  applyTune(m, seq, buildTune(m, seq, { sequence: seq, actor: 'both', parts: {}, sources: {}, swing: { bones } }));
  const [s, e] = m.Sequences[seq].Interval, rseq = ref.Sequences.findIndex(x => x.Name === name);
  const cs = mm => [1, 2, 3].map(n => { const id = idOf(mm, `Flail_Ball${n}`), sum = new Vector3(); let c = 0; for (const g of mm.Geosets) g.VertexGroup.forEach((gr, v) => { if ([...g.Groups[gr]].includes(id)) { sum.add(new Vector3(g.Vertices[v*3], g.Vertices[v*3+1], g.Vertices[v*3+2])); c++; } }); return { id, c: sum.divideScalar(c) }; });
  const C = cs(m), t = [], r = [];
  for (let x = s; x <= e + 0.5; x += 1000 / 30) { const smp = transferSample(m, seq, Math.round(Math.min(x, e))); t.push({ balls: C.map(({ id, c }) => c.clone().applyMatrix4(smp.world.get(id))), world: smp.world }); const rs = transferSample(ref, rseq, Math.round(Math.min(x, e))); r.push(cs(ref).map(({ id, c }) => c.clone().applyMatrix4(rs.world.get(id)))); }
  const sp = t.slice(1).map((f, i) => f.balls.map((b, j) => b.distanceTo(t[i].balls[j]))).flat();
  const acc = t.slice(2).map((f, i) => f.balls.map((b, j) => b.clone().sub(t[i + 1].balls[j]).sub(t[i + 1].balls[j].clone().sub(t[i].balls[j])).length())).flat();
  let closest = 1e9; t.forEach(f => { for (let a = 0; a < 3; a++) for (let c = a + 1; c < 3; c++) closest = Math.min(closest, f.balls[a].distanceTo(f.balls[c])); });
  const tum = t.slice(1).map((f, i) => C.map(({ id }) => 2 * Math.acos(Math.min(1, Math.abs(rot(f.world.get(id)).dot(rot(t[i].world.get(id)))))) * 180 / Math.PI)).flat();
  const d = t.map((f, i) => f.balls.reduce((a, p, j) => a + p.distanceTo(r[i][j]), 0) / 3);
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`ours ${name}: speed mean ${mean(sp).toFixed(1)} max ${Math.max(...sp).toFixed(0)} | accel mean ${mean(acc).toFixed(1)} max ${Math.max(...acc).toFixed(0)} | closest ${closest.toFixed(1)} | tumble mean ${mean(tum).toFixed(1)} max ${Math.max(...tum).toFixed(0)} | vs Neon v2 mean ${mean(d).toFixed(1)} max ${Math.max(...d).toFixed(0)}`);
}
if (outFile) writeFileSync(outFile, Buffer.from(generateMDX(m)));
