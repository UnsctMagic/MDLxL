import {nodeIndex, sampleSomeNodeMatrices} from './animation.js';
import {Vector3} from 'three';

const vanish = [[-77,0],[-17,.75],[0,1],[15,.45],[31,.95],[49,.4],[65,.8],[113,0]];
const appear = [[-80,0],[-30,.6],[-15,.35],[0,1],[12,.5],[25,.9],[38,.3],[50,1],[61,.5],[72,.9],[85,.35],[97,1],[122,.5],[190,0]];
const middle = [[-80,0],[-30,.6],[-15,.35],[0,1],[12,.5],[25,.9],[38,.3],[95,0]];
const rest = [[-70,0],[-30,.35],[-15,.2],[0,.5],[25,.25],[90,0]];
const at = (frame, pattern) => pattern.map(([offset,value])=>[frame+offset,value]);

function referenceTiming([start,end], marks, dropMid=false) {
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

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const between=(a,b,f)=>Math.round(a+(b-a)*f);

function phases([start,end],{V,S,H,E}){
 if(![start,end,V,S,H,E].every(Number.isInteger)||!(start<V&&V<S&&S<=H&&H<=E&&E<end))
  throw Error('Place Vanish, Solid, Hit and End of hit in order inside the attack.');
 const R=end-Math.min(192,Math.floor((end-E)*.25)), OUT=E+Math.min(11,Math.floor((R-E)*.12));
 const B=R-Math.min(80,Math.floor((R-OUT)*.2));
 return {V,S,H,E,OUT,B,R};
}

// Twitch spans use the selected animation’s frame times.
export function twitchBands(interval,marks){
 const {V,S,OUT,R}=phases(interval,marks);
 return [[V+1,S-1],[OUT+1,R-1]];
}
export function defaultTwitches(interval,marks){
 const [[a,b],[c,d]]=twitchBands(interval,marks),spans=[];
 const count=b-a>=135?2:b-a>=55?1:0;
 const step=Math.min(49,Math.floor((b-a)/(count+1)));
 for(let i=count;i>0;i--){
  const start=b+1-i*step+(i===2?1:2);
  spans.push([start,start+Math.min(i===1?22:25,Math.max(20,Math.ceil(step*.5)))]);
 }
 if(d-c>=52){
  const mid=clamp(Math.floor((c+d)/20)*10,c+5,d-22);
  spans.push([mid,mid+Math.min(25,Math.round((d-c)*.22))]);
 }
 return spans;
}
export function twitchLimits(interval,marks,spans,i){
 const [a,b]=spans[i],band=twitchBands(interval,marks).find(([lo,hi])=>lo<=a&&b<=hi);
 if(!band)throw Error('Place twitches in the vanished wind-up or recovery.');
 return [Math.max(band[0],(spans[i-1]?.[1]??-Infinity)+1),Math.min(band[1],(spans[i+1]?.[0]??Infinity)-1)];
}
export function addTwitch(interval,marks,spans,at){
 const gaps=[];
 for(const [lo,hi] of twitchBands(interval,marks)){
  let left=lo;
  for(const [a,b] of spans.filter(([a])=>a>=lo&&a<=hi)){
   gaps.push([left,a-1]);left=b+1;
  }
  gaps.push([left,hi]);
 }
 const room=gaps.filter(([a,b])=>b-a>=2).sort(([a,b],[c,d])=>(d-c)-(b-a));
 const gap=room.find(([a,b])=>at>=a&&at<=b)||room[0];
 if(!gap)return null;
 const [a,b]=gap,width=Math.min(25,Math.max(1,Math.floor((b-a)/3)));
 const start=clamp(at>=a&&at<=b?Math.round(at):between(a,b-width,.5),a,b-width);
 return [start,start+width];
}
// Re-space the chosen number of pulses within each hidden passage, restoring
// a readable gap between flashes even after lengthening individual pulses.
export function fitTwitches(interval,oldMarks,spans,newMarks=oldMarks){
 const old=twitchBands(interval,oldMarks),bands=twitchBands(interval,newMarks);
 return bands.flatMap(([a,b],i)=>{
  const selected=spans.filter(([s])=>s>=old[i][0]&&s<=old[i][1]);
  const count=selected.length;
  if(!count)return [];
  if(b-a+1<count*2)throw Error('Leave more room for these twitches or remove one.');
  const pitch=(b-a+1)/count;
  return selected.map(([s,e],n)=>{
   const width=Math.min(e-s,25,Math.max(1,Math.floor(pitch*.48)));
   const center=a+pitch*(n+.5);
   const cellStart=a+Math.floor(n*pitch),cellEnd=a+Math.floor((n+1)*pitch)-1;
   const from=clamp(Math.round(center-width/2),cellStart,cellEnd-width);
   return [from,from+width];
  });
 });
}
function makeCues(t,spans,start,end){
 const window=(a,b)=>[clamp(a,start,end-1),clamp(b,start+1,end)];
 const ones=spans.map(([a,b])=>({frame:a,window:window(a-15,Math.min(b+12,a+75))}));
 return [{frame:t.V,window:window(t.V-27,t.V+43)},...ones,{frame:t.S,window:window(t.S-15,t.S+3)},
  {frame:t.OUT,window:window(t.OUT-35,t.OUT+30)},{frame:t.R,window:window(t.R-25,t.R+25)}].sort((a,b)=>a.frame-b.frame);
}

export function wraithTiming(interval,marks,spans=defaultTwitches(interval,marks)){
 const [start,end]=interval,t=phases(interval,marks);
 for(let i=0;i<spans.length;i++){
  const [a,b]=spans[i],[lo,hi]=twitchLimits(interval,marks,spans,i);
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<lo||b>hi||a>=b)throw Error('Leave space between twitch endpoints.');
 }
 const ref=referenceTiming(interval,marks);
 if(!ref.missing&&JSON.stringify(spans)===JSON.stringify([[ref.A,ref.A+25],[ref.A+50,ref.A+72],[ref.MID,ref.MID+25]])){
  const frames=[ref.V,[ref.A,ref.A+50],ref.OUT,ref.MID,ref.R];
  return {...ref,twitches:spans,cues:frames.map((frame,i)=>({frame,window:ref.windows[i]}))};
 }
 const entry=[[-80,0],[-30,.6],[-15,.35],[0,1],[25,.5],[93,0]];
 const on=[[-80,0],[-30,.6],[-15,.35],[0,1]];
 const events=[{frame:t.V,pattern:vanish},{frame:t.S,pattern:entry},{frame:t.OUT,pattern:vanish},{frame:t.R,pattern:rest},
  ...spans.map(([a,b])=>({frame:a,until:b,pattern:on}))].sort((a,b)=>a.frame-b.frame);
 const alpha=new Map([[start,0],[end,0]]);
 for(const [i,event] of events.entries()){
  const {frame,until=frame,pattern}=event;
  const previous=events[i-1],prevEnd=previous?.until??previous?.frame;
  const next=events[i+1]?.frame;
  const left=prevEnd==null?start:between(prevEnd,frame,frame-prevEnd>=70?.66:.5);
  const right=next==null?end:between(until,next,next-until>=70?.34:.5);
  const pre=Math.min(1,(frame-left)/-pattern[0][0]);
  const tail=event.until==null?pattern.filter(([d])=>d>0):[[13,.3],[70,0]];
  const post=Math.min(1,(right-until)/tail.at(-1)[0]);
  for(const [d,v] of pattern.filter(([d])=>d<=0))alpha.set(frame+Math.round(d*pre),v);
  if(event.until!=null){
   alpha.set(between(frame,until,.48),.5);alpha.set(until,.9);
  }
  for(const [d,v] of tail)alpha.set(until+Math.round(d*post),v);
  if(prevEnd!=null && frame-prevEnd<64 && (event.until!=null||previous.until!=null))alpha.set(left,.3);
 }
 const body=[[start,1],[t.V,0],...spans.flatMap(([a,b])=>[[a,1],[b,0]]),[t.S,1],[t.OUT,0],[t.R,1]].sort(([a],[b])=>a-b);
 // A compressed tail can collapse onto a switch at millisecond resolution.
 for(const [f] of body.slice(1))alpha.set(f,f===t.R?.5:Math.max(alpha.get(f)??0,.9));
 alpha.set(start,0);alpha.set(end,0);
 const cues=makeCues(t,spans,start,end);
 return {...t,twitches:spans,shell:[...alpha].sort(([a],[b])=>a-b),body,cues,windows:cues.map(c=>c.window),missing:0};
}

export function detectWraithMarks(model,index,fit){
 const [start,end]=model.Sequences[index].Interval,duration=end-start;
 if(duration<6)throw Error('The attack needs at least six milliseconds.');
 const from=f=>between(start,end,f);
 const authoredHit=fit.hit;
 const rig=nodeIndex(model),pivot=model.Nodes[fit.parent].PivotPoint;
 const grip=new Vector3(...pivot),tip=fit.endpoints.map(v=>new Vector3(...v)).sort((a,b)=>b.distanceToSquared(grip)-a.distanceToSquared(grip))[0];
 const samples=Array.from({length:61},(_,i)=>{
  const time=from(i/60),mat=sampleSomeNodeMatrices(model,[fit.parent],time,index,time,new Map(),rig).get(fit.parent);
  return {time,p:mat?tip.clone().applyMatrix4(mat):tip.clone()};
 });
 const reach=samples.reduce((best,s)=>s.p.x>best.p.x?s:best);
 let impact=clamp(authoredHit??reach.time,from(.12),from(.9));
 // The farthest-forward pose may be a slow drift during a held impact. Find
 // the preceding approach to that pose and its first sustained deceleration.
 const atImpact=samples.reduce((a,b)=>Math.abs(a.time-impact)<Math.abs(b.time-impact)?a:b).p;
 const approach=samples.slice(1).map((s,i)=>({time:s.time,advance:samples[i].p.distanceTo(atImpact)-s.p.distanceTo(atImpact)}))
  .filter(s=>s.time<=impact);
 if(approach.length){
  const peak=approach.reduce((a,b)=>b.advance>a.advance?b:a);
  const recent=approach.filter(s=>s.time>=impact-duration*.15);
  if(peak.advance>0){
   const arrived=approach.find((s,i)=>s.time>peak.time && s.advance<peak.advance*.24 &&
    (approach[i+1]?.advance??0)<peak.advance*.35);
   const extent=Math.max(...samples.map(s=>s.p.distanceTo(atImpact)));
   const close=s=>s.p.distanceTo(atImpact)<=.45*extent;
   if(recent.every(s=>s.advance<peak.advance*.55)){
    if(arrived&&close(samples.find(s=>s.time===arrived.time)))impact=Math.max(from(.12),arrived.time);
   }else{
    // A short hold: the weapon lands, then creeps on to its farthest pose. The hit is
    // the landing, where the last fast step ends, not the end of the creep.
    const last=samples.findLastIndex(s=>s.time<=impact),step=i=>samples[i].p.distanceTo(samples[i-1].p);
    let fastest=0;
    for(let i=1;i<=last;i++)fastest=Math.max(fastest,step(i));
    for(let i=1;i<=last-2;i++){
     if(samples[i].time<=peak.time||step(i)<fastest*.55)continue;
     let still=true;
     for(let j=i+1;j<=last;j++)still&&=step(j)<fastest*(j===i+1?.24:.35);
     if(still&&close(samples[i])){impact=Math.max(from(.12),samples[i].time);break;}
    }
   }
  }
 }
 // Find the forward swing leading into contact. In a thrust or horizontal cut
 // weapon height alone gives the wrong answer.
 // A short authored attack burst identifies the release on ranged attack rigs.
 // Use the fastest forward part of that burst to place the hit.
 for(const emitter of model.ParticleEmitters2){
  if(!/attack|strike|impact|missile|projectile/i.test(emitter.Name) || /wraith strike/i.test(emitter.Name))continue;
  const keys=(emitter.Visibility?.Keys||[]).filter(k=>k.Frame>=start&&k.Frame<=end);
  const on=keys.findIndex(k=>k.Vector[0]>0),off=on>=0?keys.slice(on+1).find(k=>k.Vector[0]===0):null;
  if(!off||off.Frame-keys[on].Frame>duration*.45)continue;
  const inBurst=approach.filter(s=>s.time>=keys[on].Frame&&s.time<=off.Frame);
  if(inBurst.length){
   impact=inBurst.reduce((a,b)=>a.advance>b.advance?a:b).time;
   break;
  }
 }
 const target=samples.reduce((a,b)=>Math.abs(a.time-impact)<Math.abs(b.time-impact)?a:b).p;
 const window=samples.filter(s=>s.time>=impact-duration*.4&&s.time<impact);
 const back=window.reduce((a,b)=>b.p.distanceToSquared(target)>a.p.distanceToSquared(target)?b:a,window[0]||samples[0]);
 // The final approach is the unbroken run of steps that close in on the landing.
 // The body is solid no earlier than its start.
 let swing=samples.findLastIndex(s=>s.time<=impact);
 while(swing>1&&samples[swing-1].p.distanceTo(target)>samples[swing].p.distanceTo(target))swing--;
 const H=clamp(impact,start+3,end-2);
 const S=clamp(Math.max(back.time,samples[swing].time,H-Math.min(175,Math.round(duration*.19))),start+2,H-1);
 const V=clamp(S-Math.min(420,Math.max(2,Math.round((S-start)*.68))),start+1,S-1);
 const E=clamp(H+Math.min(110,Math.max(1,Math.round(duration*.075))),H,end-1);
 return {V,S,H,E};
}
