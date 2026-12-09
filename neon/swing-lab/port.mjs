// One-to-one port of the owner's script's simulate_flail (Attack - 3 settings), on BazokaGuy_Improved's body.
import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { Vector3, Quaternion, Matrix4, Matrix3 } from 'three';
import { allNodes, nodePivot } from '../../src/animation.js';
import { transferSample } from '../../src/anim-transfer.js';
const m = parseMDX(readFileSync(JSON.parse(process.argv[2] || '{}').file || 'D:/Claude/MDLxL-TestModels/tune-swing/BazokaGuy_Improved.mdx').buffer);
const O = JSON.parse(process.argv[2] || '{}');
const name = O.seq || 'Attack - 3', seq = m.Sequences.findIndex(s => s.Name === name), [t0, t1] = m.Sequences[seq].Interval;
const byId = new Map(allNodes(m).map(n => [n.ObjectId, n])), piv = id => new Vector3().fromArray(nodePivot(m, byId.get(id), id));
const world = t => { const s = transferSample(m, seq, Math.round(t)); return id => s.world.get(id); };
const CH = [[31, 32, 33], [34, 35, 36], [37, 38, 39]], COM = { 33: [12.05, 7.20, -0.02], 36: [14.03, -0.01, -0.02], 39: [12.06, -7.19, -0.02] };
const G = new Vector3(0, 0, -950), MB = O.mb ?? 12, MC = O.mc ?? 0.9, BMIN = O.bmin ?? 25.2;
const N = O.n ?? 150, SUB = O.sub ?? 10, IT = 14, SPIN = name.includes('Spin'), P = SPIN ? { yoke: O.yoke ?? 72, dragB: 0.00035, dragC: 0.0012, visB: 0.95, visC: 1.7, link: 0.065, fan: O.fan ?? 24, rest: 0.12, rec: 9, guide: 9 } : { yoke: O.yoke ?? 84, dragB: 0.00026, dragC: 0.001, visB: O.visB ?? 0.3, visC: O.visC ?? 0.85, link: 0.05, fan: O.fan ?? 22, rest: 0.12, rec: O.rec ?? 0.52, guide: O.guide ?? 0.6 };
const ts = [...Array(N)].map((_, i) => t0 + (t1 - t0) * i / (N - 1)), dt = (t1 - t0) / (N - 1) / 1000 / SUB;
const pivY = piv(30), sock = [], seg = [], bindT = CH.map(([a, b, c]) => piv(c).add(new Vector3(...COM[c])).sub(pivY));
for (const [a, b, c] of CH) { const p0 = piv(a), p1 = piv(b), p2 = piv(c), p3 = p2.clone().add(new Vector3(...COM[c])); sock.push(p0.clone().sub(pivY)); seg.push([p0.distanceTo(p1), p1.distanceTo(p2), p2.distanceTo(p3)]); }
const rotOf = M => new Quaternion().setFromRotationMatrix(M);
const wq = [], yp = [], cA = [], cB = [], capR = [16.5, 14.5, 11.5, 11.5];
for (const t of ts) { const w = world(t), at = id => piv(id).applyMatrix4(w(id)); wq.push(rotOf(w(8))); yp.push(pivY.clone().applyMatrix4(w(8)));
  const pel = at(0), head = at(2).add(new Vector3(0, 0, 10)); cA.push([pel, at(9), pel, pel]); cB.push([head, at(29), at(13), at(16)]); }
for (let i = 1; i < N; i++) if (wq[i].dot(wq[i - 1]) < 0) wq[i].set(-wq[i].x, -wq[i].y, -wq[i].z, -wq[i].w);
const w0 = world(t0), wE = world(t1), xAxis = q => new Vector3(1, 0, 0).applyQuaternion(q);
let yR = rotOf(w0(30)); const endYR = rotOf(wE(30));
const pt = (w, c, k) => { const [a, b, cc] = CH[c]; return k === 3 ? piv(cc).add(new Vector3(...COM[cc])).applyMatrix4(w(cc)) : piv([a, b, cc][k]).applyMatrix4(w([a, b, cc][k])); };
const p = CH.map((_, c) => [0, 1, 2, 3].map(k => pt(w0, c, k))), v = CH.map(() => [0, 1, 2, 3].map(() => new Vector3())), endP = CH.map((_, c) => [0, 1, 2, 3].map(k => pt(wE, c, k)));
const inv = [0, 1 / MC, 1 / MC, 1 / MB], wsum = [inv[0] + inv[1], inv[1] + inv[2], inv[2] + inv[3]];
const cosB = Math.cos(40 * Math.PI / 180), cosC = Math.cos(56 * Math.PI / 180), sinB = Math.sin(40 * Math.PI / 180), sinC = Math.sin(56 * Math.PI / 180), maxY = P.yoke * Math.PI / 180;
const cRb = capR.map(r => O.nocap ? -1e9 : r + 14 * 0.65), cRc = capR.map(r => r + 3), fanS = [1, 0, -1];
let prevSock = p.map(ch => ch[0].clone());
let rec = [p.map(ch => ch[3].clone())];
for (let cyc = 0; cyc < (SPIN ? (O.cycles ?? 9) : 1); cyc++) { rec = [p.map(ch => ch[3].clone())];
const closest = (pc, a, b) => { const ab = b.clone().sub(a), l = Math.max(ab.lengthSq(), 1e-12), s = Math.max(0, Math.min(1, pc.clone().sub(a).dot(ab) / l)); return a.clone().addScaledVector(ab, s); };
for (let si = 0; si < N - 1; si++) {
  const u = si / (N - 1); let extra = 0, gw = 0;
  if (u > P.rec) extra = 5.2 * ((u - P.rec) / (1 - P.rec)) ** 1.35;
  if (u > P.guide) { const g = (u - P.guide) / (1 - P.guide); gw = g ** 3 * (10 - 15 * g + 6 * g * g); }
  for (let sub = 0; sub < SUB; sub++) {
    const a = (sub + 1) / SUB, Y = yp[si].clone().lerp(yp[si + 1], a), WQ = wq[si].clone().slerp(wq[si + 1], a), A = cA[si].map((x, j) => x.clone().lerp(cA[si + 1][j], a)), B = cB[si].map((x, j) => x.clone().lerp(cB[si + 1][j], a));
    // 1 yoke
    const pull = new Vector3(); p.forEach(ch => pull.add(ch[3].clone().sub(Y))); pull.divideScalar(3);
    const fwd = xAxis(WQ); let tgt = pull.length() > 1e-4 ? pull.clone().normalize() : fwd.clone();
    const cs = Math.max(-1, Math.min(1, fwd.dot(tgt)));
    if (Math.acos(cs) > maxY) { const perp = tgt.clone().addScaledVector(fwd, -cs); if (perp.length() > 1e-6) tgt = fwd.clone().multiplyScalar(Math.cos(maxY)).addScaledVector(perp.normalize(), Math.sin(maxY)); }
    let tY = new Quaternion().setFromUnitVectors(fwd, tgt).multiply(WQ);
    if (gw > 0) tY = tY.clone().slerp(endYR, gw);
    yR = yR.clone().slerp(tY, 1 - Math.exp(-dt / 0.036));
    p.forEach((ch, c) => { ch[0].copy(sock[c]).applyQuaternion(yR).add(Y); v[c][0].copy(ch[0]).sub(prevSock[c]).divideScalar(dt); prevSock[c] = ch[0].clone(); });
    // 2 forces
    const aE = p.map((ch, c) => [1, 2, 3].map(k => { const vk = v[c][k], sp = vk.length(), ball = k === 3; return G.clone().addScaledVector(vk, -(ball ? P.dragB : P.dragC) * sp - (ball ? P.visB : P.visC) - extra); }));
    const fk = P.fan * (1 - gw);
    if (fk > 0 && O.mylane) { const bm = new Vector3(), vm = new Vector3(), rm = new Vector3(); p.forEach((ch, c) => { bm.add(ch[3]); vm.add(v[c][3]); rm.add(bindT[c]); }); bm.divideScalar(3); vm.divideScalar(3); rm.divideScalar(3);
      p.forEach((ch, c) => { const off = bindT[c].clone().sub(rm).multiplyScalar(O.mylane).applyQuaternion(yR); aE[c][2].add(off.sub(ch[3]).add(bm).multiplyScalar(fk)).addScaledVector(v[c][3].clone().sub(vm), -2.4); }); }
    else if (fk > 0) { const bm = new Vector3(), vm = new Vector3(); p.forEach((ch, c) => { bm.add(ch[3]); vm.add(v[c][3]); }); bm.divideScalar(3); vm.divideScalar(3); const yy = new Vector3(0, 1, 0).applyQuaternion(yR); if (O.lanedbg && (globalThis.dl = (globalThis.dl || 0) + 1) % 1200 === 1) console.log('lane', globalThis.dl, 'world', (q => q.w < 0 ? q.set(-q.x, -q.y, -q.z, -q.w) : q)(yR.clone()).toArray().map(q => q.toFixed(2)).join(','), 'weapon', WQ.toArray().map(q => q.toFixed(2)).join(','), yy.toArray().map(q => q.toFixed(2)).join(','));
      p.forEach((ch, c) => { const rel = ch[3].clone().sub(bm), cy = rel.dot(yy), dvy = v[c][3].clone().sub(vm).dot(yy), lane = yy.clone().multiplyScalar(fk * (fanS[c] * 17 - cy) - 2.4 * dvy), rp = rel.clone().addScaledVector(yy, -cy), vrp = v[c][3].clone().sub(vm).addScaledVector(yy, -dvy);
        aE[c][2].add(lane).addScaledVector(rp, -0.55 * fk).addScaledVector(vrp, -1.8); }); }
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) { const d = p[j][3].clone().sub(p[i][3]), dist = d.length(); if (!O.nofrep && dist > 1e-4 && dist < BMIN + 0.6) { const nn = d.divideScalar(dist), vn = v[j][3].clone().sub(v[i][3]).dot(nn), f = nn.multiplyScalar(30 * (BMIN + 0.6 - dist) - 6 * Math.min(0, vn)); aE[i][2].sub(f); aE[j][2].add(f); } }
    if (gw > 0) p.forEach((ch, c) => [1, 2, 3].forEach(k => aE[c][k - 1].addScaledVector(endP[c][k].clone().sub(ch[k]), 240 * gw).addScaledVector(v[c][k], -32 * gw)));
    p.forEach((ch, c) => [1, 2, 3].forEach(k => v[c][k].addScaledVector(aE[c][k - 1], dt)));
    // 3 impulses
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) { const d = p[j][3].clone().sub(p[i][3]), dist = d.length(); if (dist > 1e-4 && dist < BMIN) { const nn = d.divideScalar(dist), vn = v[j][3].clone().sub(v[i][3]).dot(nn); if (vn < 0) { const imp = nn.multiplyScalar(-0.5 * (1 + P.rest) * vn); v[i][3].sub(imp); v[j][3].add(imp); } } }
    p.forEach((ch, c) => { if (ch[3].z <= 16.1 && v[c][3].z < 0) { v[c][3].z *= -0.1; v[c][3].x *= 0.99; v[c][3].y *= 0.99; } });
    p.forEach((ch, c) => A.forEach((a0, h) => { const q = closest(ch[3], a0, B[h]), d = ch[3].clone().sub(q), dd = d.length(); if (dd < cRb[h]) { const nn = dd > 1e-6 ? d.divideScalar(dd) : new Vector3(1, 0, 0), vn = v[c][3].dot(nn); if (vn < 0) v[c][3].addScaledVector(nn, -1.04 * vn); } }));
    const prev = p.map(ch => ch.map(x => x.clone()));
    p.forEach((ch, c) => [1, 2, 3].forEach(k => ch[k].addScaledVector(v[c][k], dt)));
    const lengths = () => { for (let k = 0; k < 3; k++) p.forEach((ch, c) => { const d = ch[k + 1].clone().sub(ch[k]), dist = d.length(), nn = d.divideScalar(Math.max(dist, 1e-8)), dl = (dist - seg[c][k]) / wsum[k]; if (k > 0) ch[k].addScaledVector(nn, inv[k] * dl); ch[k + 1].addScaledVector(nn, -inv[k + 1] * dl); }); };
    for (let it = 0; it < IT; it++) lengths();
    p.forEach((ch, c) => [1, 2, 3].forEach(k => v[c][k].copy(ch[k]).sub(prev[c][k]).divideScalar(dt)));
    for (let pass = 0; pass < 3; pass++) {
      p.forEach(ch => {
        const u1 = ch[1].clone().sub(ch[0]).normalize(), u2 = ch[2].clone().sub(ch[1]).normalize(), u3 = ch[3].clone().sub(ch[2]).normalize();
        const c12 = u1.dot(u2); if (!O.nobend && c12 < cosC) { const perp = u2.clone().addScaledVector(u1, -c12), pn = perp.length(); const td = pn > 1e-6 ? u1.clone().multiplyScalar(cosC).addScaledVector(perp.divideScalar(pn), sinC) : u1; const L = ch[1].distanceTo(ch[2]); ch[2].lerp(ch[1].clone().addScaledVector(td, L), 0.35); }
      });
      // (python recomputes u from the original seg lengths)
      p.forEach((ch, c) => {
        const u2 = ch[2].clone().sub(ch[1]).normalize(), u3 = ch[3].clone().sub(ch[2]).normalize(), c23 = u2.dot(u3);
        if (!O.nobend && c23 < cosB) { const perp = u3.clone().addScaledVector(u2, -c23), pn = perp.length(); const td = pn > 1e-6 ? u2.clone().multiplyScalar(cosB).addScaledVector(perp.divideScalar(pn), sinB) : u2; ch[3].lerp(ch[2].clone().addScaledVector(td, seg[c][2]), 0.4); }
      });
      for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) { const d = p[j][3].clone().sub(p[i][3]), dist = d.length(); if (dist < BMIN) { const nn = dist > 1e-6 ? d.divideScalar(dist) : new Vector3(0, 1, 0), corr = nn.multiplyScalar(0.5 * (BMIN - dist)); p[i][3].sub(corr); p[j][3].add(corr); } }
      if (!O.nolinksep) for (const k of [1, 2]) for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) { const d = p[j][k].clone().sub(p[i][k]), dist = d.length(); if (dist > 1e-6 && dist < 8) { const corr = d.divideScalar(dist).multiplyScalar(0.35 * (8 - dist)); p[i][k].sub(corr); p[j][k].add(corr); } }
      p.forEach(ch => { ch[3].z = Math.max(ch[3].z, 16); ch[1].z = Math.max(ch[1].z, 6.5); ch[2].z = Math.max(ch[2].z, 6.5); });
      for (const [k, rads] of [[3, cRb], [2, cRc]]) p.forEach(ch => A.forEach((a0, h) => { const q = closest(ch[k], a0, B[h]), d = ch[k].clone().sub(q), dd = d.length(); if (dd < rads[h]) { const nn = dd > 1e-6 ? d.divideScalar(dd) : new Vector3(1, 0, 0); ch[k].copy(q).addScaledVector(nn, rads[h]); } }));
      lengths();
    }
    if (O.debug && si === 0 && sub % 4 === 0) console.log('port sub', sub, 'yoke vs weapon', (2 * Math.acos(Math.min(1, Math.abs(yR.clone().multiply(WQ.clone().invert()).w))) * 57.3).toFixed(0), 'ball v', v[0][3].toArray().map(q => q.toFixed(0)).join(','));
    if (O.sub2 && (globalThis.ds = (globalThis.ds || 0) + 1) >= (O.s0 ?? 100) && globalThis.ds <= (O.s1 ?? 200) && globalThis.ds % (O.se ?? 10) === 0) console.log('S', globalThis.ds, 'P3', p[2][0].toArray().map(q => q.toFixed(2)).join(','), 'Pv3', v[2][0].toArray().map(q => q.toFixed(0)).join(','), [1, 2, 3].map(k => p[2][k].toArray().map(q => q.toFixed(1)).join(',') + ' v ' + v[2][k].toArray().map(q => q.toFixed(0)).join(',')).join(' | '));
    p.forEach((ch, c) => { v[c][1].sub(v[c][1].clone().sub(v[c][0].clone().add(v[c][2]).multiplyScalar(0.5)).multiplyScalar(P.link)); v[c][2].sub(v[c][2].clone().sub(v[c][1].clone().add(v[c][3]).multiplyScalar(0.5)).multiplyScalar(P.link)); });
  }
  rec.push(p.map(ch => ch[3].clone()));
  if (O.bends) { globalThis.B = globalThis.B || [[],[]]; p.forEach(ch => { const u1 = ch[1].clone().sub(ch[0]), u2 = ch[2].clone().sub(ch[1]), u3 = ch[3].clone().sub(ch[2]); globalThis.B[0].push(u1.angleTo(u2)*57.3); globalThis.B[1].push(u2.angleTo(u3)*57.3); }); }
  if (O.all) console.log('A', si + 1, p.map(ch => (O.sock ? [0, 1, 2] : [1, 2, 3]).map(k => ch[k].toArray().map(q => q.toFixed(0)).join(',')).join(' ')).join(' '));
  if (O.turns) { const d = yR.clone().multiply(wq[si + 1].clone().invert()); console.log('turn', si + 1, (2 * Math.acos(Math.min(1, Math.abs(d.w))) * 57.3).toFixed(0), 'axis', new Vector3(d.x, d.y, d.z).normalize().toArray().map(q => q.toFixed(2)).join(',')); }
}
}
// Compare: the script's result balls (Improved, bone COMs) at the same moments.
const d = ts.map((t, i) => { const w = world(t); return [0, 1, 2].reduce((s, c) => s + pt(w, c, 3).distanceTo(rec[i][c]), 0) / 3; });
console.log(name, 'port vs script result: mean', (d.reduce((a, b) => a + b) / d.length).toFixed(1), 'max', Math.max(...d).toFixed(0));
console.log(d.filter((_, i) => i % 5 === 0).map(x => x.toFixed(0).padStart(4)).join(''));
if (O.print) for (let k = 0; k < 8; k++) { const i = Math.round(k * 33.33 / ((t1 - t0) / (N - 1))); console.log(k, 'port ball1', rec[i][0].toArray().map(x => x.toFixed(0)).join(',')); }
if (O.dump) for (let i = 0; i < N; i++) console.log('P', i, rec[i].map(q => q.toArray().map(x => x.toFixed(0)).join(',')).join(' | '));

if (O.bends) { const mean = a => a.reduce((x, y) => x + y, 0) / a.length; console.log('port bends link1-2', mean(globalThis.B[0]).toFixed(0), Math.max(...globalThis.B[0]).toFixed(0), 'link2-ball', mean(globalThis.B[1]).toFixed(0), Math.max(...globalThis.B[1]).toFixed(0)); }
