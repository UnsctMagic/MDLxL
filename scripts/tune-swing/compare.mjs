import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { transferSample, transferWorldPosition } from '../../src/anim-transfer.js';
import { allNodes } from '../../src/animation.js';
for (const file of process.argv.slice(2)) {
  const m = parseMDX(readFileSync(file).buffer);
  const nodes = allNodes(m), id = n => nodes.find(x => x.Name === n)?.ObjectId;
  console.log('\n==', file.split(/[\/]/).pop(), 'bones', nodes.length, 'seqs', m.Sequences.length);
  const fl = nodes.filter(n => /Flail|Cape|Skirt/.test(n.Name));
  console.log('keys:', fl.map(n => `${n.Name}:${n.Rotation?.Keys?.length ?? 0}`).join(' '));
  for (const [si, s] of m.Sequences.entries()) {
    if (/Portrait|Dissipate|Death/.test(s.Name)) continue;
    const [a, b] = s.Interval, step = 33; let minD = 1e9, maxV = 0, aboveHand = 0, n = 0, prev = null, lowest = 1e9, spread=0;
    for (let t = a; t <= b; t += step) {
      const smp = transferSample(m, si, t);
      const balls = [1,2,3].map(c => transferWorldPosition(m, smp, id(`Flail_Ball${c}`)));
      const hand = transferWorldPosition(m, smp, id('Flail_Base'));
      for (let p = 0; p < 3; p++) for (let q = p+1; q < 3; q++) minD = Math.min(minD, balls[p].distanceTo(balls[q]));
      if (prev) maxV = Math.max(maxV, ...balls.map((x,i)=>x.distanceTo(prev[i])));
      aboveHand += balls.filter(x => x.z > hand.z).length; n += 3; prev = balls;
      lowest = Math.min(lowest, ...balls.map(x=>x.z - hand.z));
    }
    console.log(`${s.Name.padEnd(24)} ball-pivot min gap ${minD.toFixed(1).padStart(5)} | max move/33ms ${maxV.toFixed(1).padStart(5)} | above handle ${(100*aboveHand/n).toFixed(0).padStart(3)}% | lowest below handle ${(-lowest).toFixed(0)}`);
  }
}
