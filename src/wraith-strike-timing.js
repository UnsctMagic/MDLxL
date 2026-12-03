import {isGlobalTrack, nodeIndex, sampleSomeNodeMatrices} from './animation.js';
import {Vector3} from 'three';

const vanish = [[-77,0],[-17,.75],[0,1],[15,.45],[31,.95],[49,.4],[65,.8],[113,0]];
const appear = [[-80,0],[-30,.6],[-15,.35],[0,1],[12,.5],[25,.9],[38,.3],[50,1],[61,.5],[72,.9],[85,.35],[97,1],[122,.5],[190,0]];
const middle = [[-80,0],[-30,.6],[-15,.35],[0,1],[12,.5],[25,.9],[38,.3],[95,0]];
const rest = [[-70,0],[-30,.35],[-15,.2],[0,.5],[25,.25],[90,0]];
const at = (frame, pattern) => pattern.map(([offset,value])=>[frame+offset,value]);

// Keep all pattern durations in milliseconds. Round MID on the source timeline,
// so moving an identical copy to a different interval cannot change the flicker.
export function wraithTiming([start,end], marks, dropMid=false) {
 const {V,S,H,E}=marks, A=S-97, OUT=E+11, R=end-192, B=R-80;
 const MID=Math.floor((OUT+R)/20)*10;
 if (![start,end,V,S,H,E].every(Number.isInteger) || !(start<V && V<S && S<=H && H<=E && E<end))
  throw Error('Set the four marks in order inside the attack.');
 const missing=Math.max(0,start-(V-77),V+114-(A-80),A+191-(OUT-77),
  dropMid?OUT+114-(R-70):OUT+114-(MID-80),dropMid?0:MID+96-(R-70),E+1-B);
 const shell=[[start,0],...at(V,vanish),...at(A,appear),...at(OUT,vanish),...(dropMid?[]:at(MID,middle)),...at(R,rest),[end,0]];
 const body=[[start,1],[V,0],...at(A,[[0,1],[25,0],[50,1],[72,0],[97,1]]),[OUT,0],...(dropMid?[]:[[MID,1],[MID+25,0]]),[R,1]];
 const windows=[[V-27,V+43],[A-15,A+100],[OUT-35,OUT+30],...(dropMid?[]:[[MID-20,MID+40]]),[R-25,R+25]];
 return {V,S,H,E,A,OUT,MID,B,R,shell,body,windows,missing,dropMid};
}

export function fittedTiming(interval,marks,mode='full',currentSpeed=100) {
 const [start,end]=interval;
 const normal=wraithTiming(interval,marks,mode==='drop');
 if (!normal.missing || mode!=='slow') return {timing:normal,speed:currentSpeed,length:end-start};
 // Whole-percent speeds match the editor's Animation Speed command.
 for(let speed=currentSpeed-1;speed>=1;speed--){
  const length=Math.round((end-start)*currentSpeed/speed);
  const mapped=Object.fromEntries(Object.entries(marks).map(([k,t])=>[k,start+Math.round((t-start)*length/(end-start))]));
  const timing=wraithTiming([start,start+length],mapped);
  if(!timing.missing)return {timing,speed,length};
 }
 throw Error('Move the timing marks farther apart to fit the strike.');
}

export function detectWraithMarks(model,index,fit){
 const [start,end]=model.Sequences[index].Interval, length=end-start;
 if(length<5)throw Error('The attack needs room for four distinct timing marks.');
 const count=Math.max(8,Math.min(140,Math.ceil(length/15)));
 const frames=new Set(Array.from({length:count+1},(_,i)=>start+Math.round(i*length/count)));
 const authored=new Set([start,end]),parents=new Set();
 for(let n=model.Nodes[fit.parent]; n && !parents.has(n.ObjectId); n=model.Nodes[n.Parent]){
  parents.add(n.ObjectId);
  for(const field of ['Translation','Rotation','Scaling']){
   const tr=n[field]; if(isGlobalTrack(tr))continue;
   for(const k of tr?.Keys||[])if(k.Frame>=start && k.Frame<=end){frames.add(k.Frame);authored.add(k.Frame);}
  }
 }
 const pivot=model.Nodes[fit.parent]?.PivotPoint||fit.center;
 const grip=new Vector3(...pivot),ends=fit.endpoints.map(v=>new Vector3(...v));
 const tip=ends.sort((a,b)=>b.distanceToSquared(grip)-a.distanceToSquared(grip))[0];
 const rig=nodeIndex(model),cache=new Map();
 const sample=t=>{
  if(!cache.has(t)){
   const matrix=sampleSomeNodeMatrices(model,[fit.parent],t,index,t,new Map(),rig).get(fit.parent);
   const p=tip.clone(),g=grip.clone();if(matrix){p.applyMatrix4(matrix);g.applyMatrix4(matrix);}
   cache.set(t,{t,p,g});
  }
  return cache.get(t);
 };
 const samples=[...frames].sort((a,b)=>a-b).map(sample);
 const peak=samples.filter(s=>s.t>start && s.t<end-length*.18).reduce((a,b)=>a.p.z>b.p.z?a:b,samples[1]);
 const descending=samples.filter(s=>s.t>peak.t && s.t<end-length*.12);
 const low=descending.find((s,i)=>i>0 && descending[i+1]?.p.z>=s.p.z && descending[i-1].p.z>s.p.z+.01)
  ||descending.reduce((a,b)=>a.p.z<=b.p.z?a:b,descending[0]||samples.at(-2));
 const step=Math.ceil(length/count);
 let apex=peak;
 for(let t=Math.max(start,peak.t-step);t<=Math.min(low.t,peak.t+step);t++)if(sample(t).p.z>apex.p.z)apex=sample(t);
 const snap=(time,limit)=>[...authored].filter(t=>Math.abs(t-time)<=limit).sort((a,b)=>Math.abs(a-time)-Math.abs(b-time))[0]??time;
 const S=Math.min(low.t,snap(apex.t+17,4)),H=low.t;
 const before=samples.filter(s=>authored.has(s.t)&&s.t>start&&s.t<peak.t);
 // End of wind-up: the held/backmost weapon position before its climb to the apex.
 const wind=before.reduce((a,b)=>b.p.distanceToSquared(peak.p)>a.p.distanceToSquared(peak.p)?b:a,before[0]||samples[1]);
 // The weapon can still rotate through a held hit. Detect the grip settling
 // and resuming movement, rather than treating tip drift as the end of hold.
 const gripSpeed=(t,dt)=>sample(t).g.distanceTo(sample(t+dt).g)/Math.abs(dt);
 const incoming=gripSpeed(H,-Math.max(1,Math.min(5,H-start)));
 const outgoing=gripSpeed(H,Math.max(1,Math.min(5,end-H)));
 let held=H;
 if(outgoing<=Math.max(.025,incoming*.5)){
  const next=[...authored].sort((a,b)=>a-b).find(t=>{
   if(t<=H || t>=end-2)return false;
   const before=gripSpeed(t,-2),after=gripSpeed(t,2);
   return after>Math.max(.01,before*1.5,outgoing*1.4);
  });
  if(next!=null)held=next;
 }
 return {V:Math.min(wind.t,S-1),S,H,E:Math.min(end-1,held)};
}
