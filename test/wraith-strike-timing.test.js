import test from 'node:test';
import assert from 'node:assert/strict';
import {addTwitch,defaultTwitches,fitTwitches,fittedTiming,twitchLimits} from '../src/wraith-strike-timing.js';

const interval=[7500,8450],marks={V:7590,S:7835,H:7970,E:8032};
test('optional twitches switch with the shell and can be added, lengthened and removed',()=>{
 const original=defaultTwitches(interval,marks);
 assert.equal(original.length,3);
 const span=addTwitch(interval,marks,original,7660);
 assert.ok(span);
 const edited=[...original,span].sort(([a],[b])=>a-b);
 const index=edited.indexOf(span),[,hi]=twitchLimits(interval,marks,edited,index);
 span[1]=Math.min(hi,span[0]+52);
 const {timing}=fittedTiming(interval,marks,{twitches:edited});
 const shell=new Map(timing.shell),body=new Map(timing.body);
 for(const [a,b] of edited){
  assert.equal(body.get(a),1);assert.equal(body.get(b),0);
  assert.ok(shell.get(a)>=.9 && shell.get(b)>=.85);
 }
 assert.equal(timing.body.length,5+2*edited.length);
 const noBlinks=fittedTiming(interval,marks,{twitches:[]}).timing;
 assert.equal(noBlinks.body.length,5);
 assert.equal(new Map(noBlinks.shell).get(noBlinks.R),.5);
});
test('fit shortens long twitches within their own passages and keeps the chosen count',()=>{
 const spans=[[7610,7700],[8175,8260]];
 const fit=fitTwitches(interval,marks,spans);
 assert.equal(fit.length,spans.length);
 for(const [i,[start,end]] of fit.entries()){
  assert.ok(end-start<=25 && (i?start>marks.E:end<marks.S));
 }
 assert.deepEqual(spans,[[7610,7700],[8175,8260]]);
});
test('short and long attacks stay at source speed with the ribbon hit and rest inside the clip',()=>{
 for(const duration of [24,85,160,320,601,1250,2200]){
  const start=1200,at=f=>start+Math.round(duration*f);
  const m={V:at(.1),S:at(.33),H:at(.51),E:at(.62)},range=[start,start+duration];
  const {timing,length,speed}=fittedTiming(range,m);
  assert.equal(length,duration);assert.equal(speed,100);assert.equal(timing.H,m.H);
  for(const [f] of [...timing.body,...timing.shell])assert.ok(f>=start&&f<=range[1]);
  assert.deepEqual(timing.shell[0],[start,0]);assert.deepEqual(timing.shell.at(-1),[range[1],0]);
  assert.ok(timing.R>=timing.B && timing.B>=timing.E);
 }
});
test('fit keeps neighboring twitches disjoint even when the passage is full',()=>{
 const range=[0,24],m={V:2,S:7,H:10,E:12},spans=[[3,4],[5,6]];
 const fit=fitTwitches(range,m,spans);
 assert.deepEqual(fit,spans);assert.doesNotThrow(()=>fittedTiming(range,m,{twitches:fit}));
});
test('the optional 5% slowdown applies once relative to source speed',()=>{
 for(const sourceSpeed of [80,100,200]){
  const base=fittedTiming(interval,marks,{},sourceSpeed),slow=fittedTiming(interval,marks,{slow:true},sourceSpeed);
  assert.equal(base.speed,sourceSpeed);assert.equal(base.length,950);
  assert.equal(slow.speed,sourceSpeed*.95);
  assert.equal(slow.length,1000);assert.equal(slow.timing.H,interval[0]+Math.round((marks.H-interval[0])/.95));
 }
});
