import test from 'node:test';
import assert from 'node:assert/strict';
import {BODY_PARAMS} from '../src/model-maker-params.js';
const measured={headHeight:[.5,96.5],shoulderJointWidth:[12,200],waistWidth:[5.5,140],hipsWidth:[.5,150],belly:[-11.5,47.5],torsoLength:[6.5,140],upperArmLength:[5,90],handLength:[3.5,60],handWidth:[3,66.5],thighLength:[7.5,100],shinLength:[8,175],footLength:[5.5,110],footWidth:[4,85.5]};
test('the legal stepped sliders include the reference-calibrated bounds on every panel',()=>{
  for(const [key,[lo,hi]] of Object.entries(measured)) {
    const fields=BODY_PARAMS.filter(f=>f.key===key);assert.ok(fields.length,key);
    for(const f of fields)assert.ok(f.min<=lo && f.max>=hi,key+' '+f.min+'..'+f.max);
  }
});
