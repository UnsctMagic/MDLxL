import test from 'node:test';
import assert from 'node:assert/strict';
import {wraithTiming,fittedTiming} from '../src/wraith-strike-timing.js';

const interval=[36650,38262],marks={V:36817,S:37237,H:37320,E:37429};
test('all body switches coincide with the approved shell flashes',()=>{
 const t=wraithTiming(interval,marks),alpha=new Map(t.shell);
 assert.equal(t.missing,0);
 assert.deepEqual(t.windows,[[36790,36860],[37125,37240],[37405,37470],[37730,37790],[38045,38095]]);
 assert.deepEqual(t.body,[[36650,1],[36817,0],[37140,1],[37165,0],[37190,1],[37212,0],[37237,1],[37440,0],[37750,1],[37775,0],[38070,1]]);
 for(const [frame] of t.body.slice(1))assert.ok(alpha.get(frame)>=.5);
 assert.equal(alpha.get(t.R),.5);
});
test('a short return offers distinct choices, leaving full speed and all marks intact by default',()=>{
 const late={...marks,E:37775};
 assert.ok(fittedTiming(interval,late).timing.missing>0);
 const drop=fittedTiming(interval,late,'drop'),slow=fittedTiming(interval,late,'slow');
 assert.equal(drop.timing.missing,0);assert.equal(drop.timing.windows.length,4);assert.equal(drop.speed,100);
 assert.equal(slow.timing.missing,0);assert.equal(slow.timing.windows.length,5);assert.ok(slow.speed<100);
 assert.equal(slow.timing.S-slow.timing.A,97);
 assert.deepEqual(late,{V:36817,S:37237,H:37320,E:37775});
});
