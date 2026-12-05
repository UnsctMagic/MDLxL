// No-regression check for the XFER key cleanup. Each target × donor pair is transplanted twice, with the 0.41.0 code
// (OLD tree) and with this branch, the way the XFER window does. Compared: every skinned vertex of every geoset and the
// world place of every node, at every 1/30 s of every animation and at every key time of either result; the saved
// sizes; key counts. Joints are also checked every 4 ms. Rule in AGENTS.md: transfers never inflate file sizes.
// Checks per pair (ok: false names the failed ones): each foot's planted spot (its skin while it is within 1% of the
// model's height above the animation's lowest foot) moves at most 0.1 unit and never sinks below the old one (0.001 unit
// of rounding); no point moves more than 0.2% of the model's height; no error; the result is no larger than the old one.
// Usage: node scripts/xfer-size-compare.mjs <old src folder> <pairs.json: [[target, donor], ...]> <out.json> [part k of n]
//   [method: A (default, engine 1) or B (engine 2, the donor's pose)]
// The old src folder is a worktree of the release to compare against, e.g. git worktree add ../old v0.41.0.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';

const [oldSrc, pairsFile, outFile, part = '0', parts = '1', method = 'A'] = process.argv.slice(2);
const OLD = path.resolve(oldSrc) + '/';
const NEW = path.resolve('src') + '/';
const load = async (root, file) => import(pathToFileURL(root + file).href);
const oldT = await load(OLD, 'skeleton-transplant.js'), newT = await load(NEW, 'skeleton-transplant.js');
const oldW = await load(OLD, 'transfer-window.js'), newW = await load(NEW, 'transfer-window.js');
const { openDocument } = await load(NEW, 'editor-document.js');
const { allNodes, nodePivot, sampleNodeMatrices, skinGeoset } = await load(NEW, 'animation.js');
const { standSequenceIndex } = await load(NEW, 'sequence-editor.js');

const pairs = JSON.parse(fs.readFileSync(pairsFile, 'utf8')).filter((_, i) => i % +parts === +part);
const results = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : [];
const done = new Set(results.map(r => r.target + '|' + r.donor));
const open = file => openDocument(new Uint8Array(fs.readFileSync(file)), file);
const keyCount = m => allNodes(m).reduce((n, node) => n + ['Translation', 'Rotation', 'Scaling'].reduce((s, p) => s + (node[p]?.Keys?.length || 0), 0), 0);

function build(T, W, targetPath, donorPath) {
  const target = open(targetPath), donor = open(donorPath);
  const options = { ...W.transplantRepairOptions(target.model, donor.model, W.transplantOptions(), true), ...(T.methodOptions ? T.methodOptions(method) : {}) };
  const t0 = Date.now(), built = T.transplantSkeleton(target.model, donor.model, options);
  if (!built.model) return { error: built.error || 'no result' };
  const doc = open(targetPath);
  W.replaceModelContents(doc.model, built.model);
  return { model: built.model, ms: Date.now() - t0, size: doc.serialize('mdx').length, keys: keyCount(built.model) };
}
/** Per leg of the old result's rig: which vertex positions (x, y, z flat indices / 3) of each geoset its foot carries. */
function feetOf(M) {
  const rig = newW.rigFor(M, Math.max(0, standSequenceIndex(M)));
  if (!rig?.ok) return [];
  const nodes = allNodes(M), children = new Map();
  for (const n of nodes) if (n.Parent != null) (children.get(n.Parent) || children.set(n.Parent, []).get(n.Parent)).push(n.ObjectId);
  return Object.values(rig.parts || {}).filter(p => p.limbKind === 'leg').map(p => {
    const ids = new Set([p.marker]), stack = [p.marker];
    while (stack.length) for (const c of children.get(stack.pop()) || []) if (!ids.has(c)) { ids.add(c); stack.push(c); }
    return { key: p.key, geosets: (M.Geosets || []).map(g => {
      const out = [], count = g.Vertices.length / 3, skin = g.SkinWeights;
      for (let v = 0; v < count; v++) {
        const bones = skin?.length >= (v + 1) * 8 ? [0, 1, 2, 3].filter(i => skin[v * 8 + 4 + i] > 0).map(i => skin[v * 8 + i]) : Array.from(g.Groups?.[g.VertexGroup?.[v]] || []);
        if (bones.length && bones.every(id => ids.has(id))) out.push(v);
      }
      return out;
    }) };
  }).filter(foot => foot.geosets.some(list => list.length));
}
function compare(A, B) {
  let vertex = 0, node = 0, frames = 0, height = 0, where = null, nodeWhere = null, footMove = 0, footSink = 0, footWhere = null, sinkWhere = null;
  for (const g of A.Geosets || []) for (let i = 2; i < g.Vertices.length; i += 3) height = Math.max(height, Math.abs(g.Vertices[i]));
  const feet = feetOf(A);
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
    const moments = [];
    for (const t of fine) {
      frames++;
      const ma = sampleNodeMatrices(A, t, si), mb = sampleNodeMatrices(B, t, si);
      if (ts.has(t)) {
        const skins = A.Geosets.map((g, gi) => [skinGeoset(g, ma), skinGeoset(B.Geosets[gi], mb)]);
        skins.forEach(([pa, pb]) => {
          for (let i = 0; i < pa.length; i += 3) { const d = Math.hypot(pa[i] - pb[i], pa[i + 1] - pb[i + 1], pa[i + 2] - pb[i + 2]); if (d > vertex) { vertex = d; where = seq.Name + ' @' + t; } }
        });
        // each foot: its lowest point (old, new) and how far its skin moved
        moments.push({ t, feet: feet.map(foot => {
          let lowA = Infinity, lowB = Infinity, move = 0;
          foot.geosets.forEach((list, gi) => { const [pa, pb] = skins[gi]; for (const v of list) {
            lowA = Math.min(lowA, pa[v * 3 + 2]); lowB = Math.min(lowB, pb[v * 3 + 2]);
            move = Math.max(move, Math.hypot(pa[v * 3] - pb[v * 3], pa[v * 3 + 1] - pb[v * 3 + 1], pa[v * 3 + 2] - pb[v * 3 + 2]));
          } });
          return { lowA, lowB, move };
        }) });
      }
      for (const n of nodesA) {
        const p = new Vector3(...nodePivot(A, n));
        const d = p.clone().applyMatrix4(ma.get(n.ObjectId)).distanceTo(p.clone().applyMatrix4(mb.get(n.ObjectId)));
        if (d > node) { node = d; nodeWhere = seq.Name + ' @' + t + ' ' + n.Name; }
      }
    }
    // Planted: a foot within 1% of the height above this animation's lowest foot (old result).
    const ground = Math.min(...moments.flatMap(m => m.feet.map(f => f.lowA)));
    for (const m of moments) m.feet.forEach((f, k) => {
      if (!(f.lowA <= ground + 0.01 * height)) return;
      if (f.move > footMove) { footMove = f.move; footWhere = seq.Name + ' @' + m.t + ' ' + feet[k].key; }
      if (f.lowA - f.lowB > footSink) { footSink = f.lowA - f.lowB; sinkWhere = seq.Name + ' @' + m.t + ' ' + feet[k].key; }
    });
  });
  return { vertex, node, frames, height, where, nodeWhere, feet: feet.length, footMove, footSink, footWhere, sinkWhere };
}
const verdict = row => {
  const failed = [];
  if (row.error || row.errorAfter && !row.errorBefore) failed.push('error');
  if (row.mismatch) failed.push('mismatch ' + row.mismatch);
  if (row.sizeAfter > row.sizeBefore) failed.push('size');
  if (row.footMove > 0.1) failed.push('foot moves');
  if (row.footSink > 0.001) failed.push('foot sinks');
  if (row.vertex > 0.002 * row.height) failed.push('point moves');
  return { ok: !failed.length, failed };
};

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
  Object.assign(row, { method }, verdict(row));
  results.push(row);
  fs.writeFileSync(outFile, JSON.stringify(results, null, 1));
}
console.log('done', results.length);
