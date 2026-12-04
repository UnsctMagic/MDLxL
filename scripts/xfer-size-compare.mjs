// No-regression check for the XFER key cleanup. Each target × donor pair is transplanted twice, with the 0.41.0 code
// (OLD tree) and with this branch, the way the XFER window does. Compared: every skinned vertex of every geoset and the
// world place of every node, at every 1/30 s of every animation and at every key time of either result; the saved
// sizes; key counts. Joints are also checked every 4 ms. Rule in AGENTS.md: transfers never inflate file sizes.
// Usage: node scripts/xfer-size-compare.mjs <old src folder> <pairs.json: [[target, donor], ...]> <out.json> [part k of n]
// The old src folder is a worktree of the release to compare against, e.g. git worktree add ../old v0.41.0.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';

const [oldSrc, pairsFile, outFile, part = '0', parts = '1'] = process.argv.slice(2);
const OLD = path.resolve(oldSrc) + '/';
const NEW = path.resolve('src') + '/';
const load = async (root, file) => import(pathToFileURL(root + file).href);
const oldT = await load(OLD, 'skeleton-transplant.js'), newT = await load(NEW, 'skeleton-transplant.js');
const oldW = await load(OLD, 'transfer-window.js'), newW = await load(NEW, 'transfer-window.js');
const { openDocument } = await load(NEW, 'editor-document.js');
const { allNodes, nodePivot, sampleNodeMatrices, skinGeoset } = await load(NEW, 'animation.js');

const pairs = JSON.parse(fs.readFileSync(pairsFile, 'utf8')).filter((_, i) => i % +parts === +part);
const results = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : [];
const done = new Set(results.map(r => r.target + '|' + r.donor));
const open = file => openDocument(new Uint8Array(fs.readFileSync(file)), file);
const keyCount = m => allNodes(m).reduce((n, node) => n + ['Translation', 'Rotation', 'Scaling'].reduce((s, p) => s + (node[p]?.Keys?.length || 0), 0), 0);

function build(T, W, targetPath, donorPath) {
  const target = open(targetPath), donor = open(donorPath);
  const options = W.transplantRepairOptions(target.model, donor.model, W.transplantOptions(), true);
  const t0 = Date.now(), built = T.transplantSkeleton(target.model, donor.model, options);
  if (!built.model) return { error: built.error || 'no result' };
  const doc = open(targetPath);
  W.replaceModelContents(doc.model, built.model);
  return { model: built.model, ms: Date.now() - t0, size: doc.serialize('mdx').length, keys: keyCount(built.model) };
}
function compare(A, B) {
  let vertex = 0, node = 0, frames = 0, height = 0, where = null, nodeWhere = null;
  for (const g of A.Geosets || []) for (let i = 2; i < g.Vertices.length; i += 3) height = Math.max(height, Math.abs(g.Vertices[i]));
  if ((A.Sequences || []).length !== (B.Sequences || []).length) return { mismatch: 'sequences' };
  if ((A.Geosets || []).length !== (B.Geosets || []).length) return { mismatch: 'geosets' };
  const nodesA = allNodes(A);
  if (nodesA.length !== allNodes(B).length) return { mismatch: 'nodes' };
  A.Sequences.forEach((seq, si) => {
    if (!seq?.Interval) return;
    const [a, z] = seq.Interval, ts = new Set([a, z]);
    for (let t = a; t < z; t += 1000 / 30) ts.add(Math.round(t));
    for (const M of [A, B]) for (const n of allNodes(M)) for (const p of ['Translation', 'Rotation', 'Scaling'])
      for (const k of n[p]?.Keys || []) if (k.Frame >= a && k.Frame <= z) ts.add(k.Frame);
    // Joints also every 4 ms: a curve can stray between frames and keys.
    const fine = new Set(ts);
    for (let t = a; t < z; t += 4) fine.add(t);
    for (const t of fine) {
      frames++;
      const ma = sampleNodeMatrices(A, t, si), mb = sampleNodeMatrices(B, t, si);
      if (ts.has(t)) A.Geosets.forEach((g, gi) => {
        const pa = skinGeoset(g, ma), pb = skinGeoset(B.Geosets[gi], mb);
        for (let i = 0; i < pa.length; i++) { const d = Math.abs(pa[i] - pb[i]); if (d > vertex) { vertex = d; where = seq.Name + ' @' + t; } }
      });
      for (const n of nodesA) {
        const p = new Vector3(...nodePivot(A, n));
        const d = p.clone().applyMatrix4(ma.get(n.ObjectId)).distanceTo(p.clone().applyMatrix4(mb.get(n.ObjectId)));
        if (d > node) { node = d; nodeWhere = seq.Name + ' @' + t + ' ' + n.Name; }
      }
    }
  });
  return { vertex, node, frames, height, where, nodeWhere };
}

for (const [targetPath, donorPath] of pairs) {
  if (done.has(targetPath + '|' + donorPath)) continue;
  const row = { target: targetPath, donor: donorPath };
  try {
    const before = build(oldT, oldW, targetPath, donorPath), after = build(newT, newW, targetPath, donorPath);
    if (before.error || after.error) Object.assign(row, { errorBefore: before.error, errorAfter: after.error });
    else Object.assign(row, { sizeBefore: before.size, sizeAfter: after.size, keysBefore: before.keys, keysAfter: after.keys,
      msBefore: before.ms, msAfter: after.ms, targetSize: fs.statSync(targetPath).size, donorSize: fs.statSync(donorPath).size,
      ...compare(before.model, after.model) });
  } catch (error) { row.error = String(error?.stack || error).slice(0, 500); }
  results.push(row);
  fs.writeFileSync(outFile, JSON.stringify(results, null, 1));
}
console.log('done', results.length);
