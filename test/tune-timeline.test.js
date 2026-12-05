import test from 'node:test';
import assert from 'node:assert/strict';
import { tuneBodyLane, changeTuneHit } from '../src/tune-window.js';

const tune = {parts:{armL:{fixes:[{time:100}]},armR:{donor:{source:'grunt'},fixes:[{time:200}]}},on:{hits:true},feel:{thunks:[100],flinches:[200]}};
test('Tune places only own fixes and active hits on the full recipient lane',()=>{
  const lane=tuneBodyLane(tune,'Attack',350);
  assert.deepEqual(lane.blocks,[{from:0,to:350}]);
  assert.deepEqual(lane.fixes,[{key:'armL',index:0,time:100}]);
  assert.deepEqual(lane.hits.map(({kind,time})=>[kind,time]),[['thunks',100],['flinches',200]]);
  assert.deepEqual(tuneBodyLane({...tune,on:{}},'Attack',350).hits,[]);
});
test('moving and deleting a Tune hit preserves the other hit kind and original state',()=>{
  const hit={kind:'flinches',index:0};
  const moved=changeTuneHit(tune,hit,900,350);
  assert.deepEqual(moved.feel,{thunks:[100],flinches:[350]});
  assert.deepEqual(changeTuneHit(moved,hit,null,350).feel,{thunks:[100],flinches:[]});
  assert.deepEqual(tune.feel.flinches,[200]);
});
