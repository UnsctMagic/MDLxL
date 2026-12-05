import test from 'node:test';
import assert from 'node:assert/strict';
import {afterWorkPaint} from '../app/painted-work.js';
test('the busy message receives a paint opportunity before work enters the main thread',async()=>{
  const frames=[], events=['busy'];
  const job=afterWorkPaint(fn=>frames.push(fn)).then(()=>events.push('work'));
  assert.equal(frames.length,1);frames.shift()();await Promise.resolve();
  events.push('paint');assert.equal(frames.length,1);frames.shift()();await job;
  assert.deepEqual(events,['busy','paint','work']);
});
