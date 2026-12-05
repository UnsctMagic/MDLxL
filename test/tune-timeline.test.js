import test from 'node:test';
import assert from 'node:assert/strict';
import { tuneBodyLane } from '../src/tune-window.js';

const tune = {parts:{armL:{fixes:[{time:100}]},armR:{donor:{source:'grunt'},fixes:[{time:200}]}}};
test('Tune places only own fixes on the full recipient lane',()=>{
  const lane=tuneBodyLane(tune,'Attack',350);
  assert.deepEqual(lane.blocks,[{from:0,to:350}]);
  assert.deepEqual(lane.fixes,[{key:'armL',index:0,time:100}]);
});
