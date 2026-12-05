import { allNodes, sampleTrack, TRANSFORM_DEFAULTS } from './animation.js';
import { buildFeel, tuneFeelSettings } from './anim-feel.js';
import { transferNodeTracks } from './anim-transfer.js';
import { withNodeTracks } from './transfer-window.js';

/** Stage C operates on T in a scratch rig. Keep untouched A+B samples at their original precision. */
export function buildTuneFeel(model, sequence, tune, built) {
  if (!Object.values(tune.on || {}).some(Boolean)) return built;
  const scratch = withNodeTracks(model, transferNodeTracks(model, sequence, built));
  const interval = model.Sequences[sequence].Interval;
  const settings = tuneFeelSettings(model, tune);
  for (const key of ['thunks','flinches']) {
    if (settings[key]) settings[key] = settings[key].map(t => interval[0] + t);
  }
  const answer = buildFeel(scratch,sequence,settings);
  const nodes = new Map(allNodes(scratch).map(n => [n.ObjectId,n]));
  const tracks = new Map(built.tracks);
  for (const { id,property,track } of answer.tracks) {
    const rotation = property === 'Rotation', width = rotation ? 4 : 3;
    const values = new Float32Array(built.times.length * width);
    let changed = false;
    for (const [k,t] of built.times.entries()) {
      const frame = interval[0]+t, opts = { interval, quaternion:rotation, fallback:TRANSFORM_DEFAULTS[property], globalTime:frame, globalSequences:model.GlobalSequences };
      const a = sampleTrack(track,frame,opts), b = sampleTrack(nodes.get(id)[property],frame,opts);
      const sign = rotation && a.reduce((acc,v,j)=>acc+v*b[j],0)<0 ? -1 : 1;
      if (a.some((v,j)=>Math.abs(v-sign*b[j])>1e-7)) changed=true;
      values.set(a,k*width);
    }
    if (changed) tracks.set(id,{...tracks.get(id),[property]:values});
  }
  return {...built,tracks,driven:[...tracks.keys()]};
}

export const FEEL_ROWS = [
  ['ease','Smooth',50,'Speeds up out of each pose and slows into the next.'],
  ['overlap','Follow-through',50,'Parts further from the body follow a moment later.'],
  ['settle','Wobble',40,'Parts overshoot a pose slightly and wobble back into it.'],
  ['weight','Weight',50,'The body is slower to start and stop.'],
  ['heavy','Weapon drag',60,'The weapon trails the swing and drags the arm holding it.'],
  ['loose','Cloth & hair',60,'Capes, hair, tails and plumes swing freely.'],
  ['steps','Heavy steps',60,'Each footfall drops the body into the step.'],
  ['anticipation','Wind-up',50,'Before each big move, parts first pull back the other way.'],
  ['exaggerate','Punch it up',40,'Pushes every pose further.'],
  ['life','Breathing',50,'Held poses drift a little so the unit never freezes.'],
  ['hits','Hits',60,'THUNK holds the pose for a beat where the weapon connects; Flinch knocks the body back.'],
];
