import { readFileSync } from 'node:fs';
import { parseMDX, generateMDX } from 'war3-model';
import { buildTune, applyTune } from '../../src/anim-tune.js';
import { transferSample } from '../../src/anim-transfer.js';
import { swingEnds } from '../../src/tune-swing.js';
import { allNodes } from '../../src/animation.js';
const file = process.argv[2];
const model = parseMDX(readFileSync(file).buffer);
const id = name => allNodes(model).find(n => n.Name === name).ObjectId;
const bones = {};
for (const c of [1,2,3]) { bones[id(`Flail_Chain${c}_1`)] = {kind:'chain', slack:0.8}; bones[id(`Flail_Chain${c}_2`)] = {kind:'chain', slack:0.8}; bones[id(`Flail_Ball${c}`)] = {kind:'ball'}; }
for (const n of ['Cape_1','Cape_2','Cape_3','Cape_4','BackSkirt_1','BackSkirt_2','BackSkirt_3']) bones[id(n)] = {kind:'chain', slack:0.6};

const before = generateMDX(model).byteLength;
for (const name of ['Stand Ready','Attack Walk Stand Spin','Attack - 1']) {
  const seq = model.Sequences.findIndex(s => s.Name === name);
  const t0 = performance.now();
  const built = buildTune(model, seq, { sequence: seq, actor:'both', parts:{}, sources:{}, swing:{ amount:1, bones } });
  const ms = performance.now() - t0;
  let nan = 0; for (const [, d] of built.tracks) for (const v of d.Rotation || []) if (!Number.isFinite(v)) nan++;
  const ballIds = [1,2,3].map(c => id(`Flail_Ball${c}`));
  // sample world positions of ball centres after applying to a copy
  console.log(name, 'looping', !model.Sequences[seq].NonLooping, 'samples', built.times.length, 'driven', built.driven.length, 'NaN', nan, 'ms', ms.toFixed(0));
  // ends from engine directly for distance stats
  const { Interval:[start], NonLooping } = model.Sequences[seq];
  const samples = built.times.map(t => transferSample(model, seq, start + (!NonLooping && t === built.length ? 0 : t)));
  const frames = samples.map(() => new Map());
  const r = swingEnds(model, {bones}, { samples, frames, times: built.times, looping: !NonLooping });
  const bi = r.ids.map((x,i)=>[x,i]).filter(([x])=>ballIds.includes(x)).map(([,i])=>i);
  let minD = Infinity, maxDrop = 0, seam = 0, maxJump = 0;
  r.ends.forEach((pts,k) => { for (let p=0;p<bi.length;p++) for (let q=p+1;q<bi.length;q++) minD = Math.min(minD, pts[bi[p]].distanceTo(pts[bi[q]])); if (k) for (let i=0;i<pts.length;i++) maxJump = Math.max(maxJump, pts[i].distanceTo(r.ends[k-1][i])); });
  if (!NonLooping) seam = Math.max(...r.ends[0].map((p,i)=>p.distanceTo(r.ends.at(-1)[i])));
  const animVsSim = Math.max(...r.ends.flatMap((pts,k)=>bi.map(i=>pts[i].distanceTo(r.animated[k][i].tip))));
  const animJump = Math.max(...r.animated.slice(1).flatMap((s,k)=>bi.map(i=>s[i].tip.distanceTo(r.animated[k][i].tip)))); const steps = r.ends.slice(1).map((pts,k)=>Math.max(...bi.map(i=>pts[i].distanceTo(r.ends[k][i])))).map(v=>v.toFixed(0)).join(' ');
  console.log('  animated biggest step', animJump.toFixed(1), 'sim steps', steps);
  console.log('  closest balls', minD.toFixed(1), '(radius', r.radius[bi[0]].toFixed(1)+')', 'loop seam', seam.toFixed(3), 'biggest step', maxJump.toFixed(1), 'ball off animation max', animVsSim.toFixed(1));
  applyTune(model, seq, built);
}
console.log('size before', before, 'after', generateMDX(model).byteLength);
