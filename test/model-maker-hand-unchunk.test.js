
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody } from '../src/model-maker-body.js';
import { makeBody } from '../src/model-maker-make.js';
import {
  normalizeRecipe, recipeFromJSON, recipeToJSON, sculptMesh, setBodyParam, setPartMirror, setPolygonStep,
} from '../src/model-maker-recipe.js';

const fingers = params => normalizeRecipe({name:'Human', params:{handType:'Fingers', ...params}});
const unchunk = (recipe, value, side) => setBodyParam(recipe, 'handUnchunk', value, undefined, side);
const point = (body, i) => body.positions.slice(i*3, i*3+3);
const edge = (a,b) => a<b ? a+':'+b : b+':'+a;

function edgesOf(body) {
  const edges=new Map();
  for(let offset=0;offset<body.faces.length;offset+=3) {
    const row=body.faces.subarray(offset,offset+3);
    row.forEach((v,i)=>{
      const next=row[(i+1)%3], k=edge(v,next);
      if(!edges.has(k))edges.set(k,[]);
      edges.get(k).push({winding:v<next?1:-1,digit:body.faceDigit[offset/3]});
    });
  }
  return edges;
}

test('zero Unchunk retains the legacy hand and a saved asymmetric value survives round-trip',()=>{
  const legacy=fingers();
  assert.equal(legacy.params.handUnchunk,0);
  const old=buildBody(legacy), zero=buildBody(unchunk(legacy,0));
  assert.deepEqual(zero.faces,old.faces);
  assert.deepEqual(zero.positions,old.positions);
  assert.equal(zero.rings.handWebTopL,undefined);

  const changed=unchunk(setPartMirror(legacy,'hand',false),95,'R');
  assert.equal(changed.params.handUnchunk,0);
  assert.equal(changed.sides.R.handUnchunk,.95);
  const saved=recipeFromJSON(recipeToJSON(changed));
  const body=buildBody(saved);
  assert.equal(body.rings.handWebTopL,undefined);
  for(const id of [body.rings.handTipL[0],body.rings.handTipR[0]]) {
    assert.equal(body.mirror[id],id,'a web point must not mirror onto an unrelated palm tip');
  }
  assert.equal(body.rings.handWebTopR.length,6);
  assert.ok(body.unpaired[body.rings.handTipL[0]]);
  for(const name of ['Hd1L','Hd2L','finger1Ring0L']) {
    body.rings[name].forEach((v,i)=>assert.deepEqual(point(body,v),point(old,old.rings[name][i])));
  }
});

test('each Unchunk finger shares its whole socket and consistently oriented edges with palm and web faces',()=>{
  for(const count of [2,3,4,5]) {
    const body=buildBody(unchunk(fingers({fingerCount:count}),100));
    const edges=edgesOf(body);
    for(const side of ['L','R']) {
      const top=body.rings['handWebTop'+side], bottom=body.rings['handWebBottom'+side];
      for(let i=0;i<count;i++) {
        const socket=[top[i],top[i+1],bottom[i+1],bottom[i]];
        for(const [j,v] of socket.entries()) {
          const adjoining=edges.get(edge(v,socket[(j+1)%4]));
          assert.equal(adjoining.length,2,'a socket edge has exactly two incident faces');
          assert.equal(adjoining[0].winding+adjoining[1].winding,0,'incident faces wind in opposite directions');
          assert.ok(adjoining.some(a=>a.digit?.index===count-i && a.digit.side===side),'socket faces still pick their digit');
          const sharedWithWeb=(j===1 && i<count-1) || (j===3 && i>0);
          assert.equal(adjoining.filter(a=>a.digit).length,sharedWithWeb?2:1);
        }
      }
    }
  }
});

test('Unchunk tapers a wide fist at the wrist and retains the wrist and fingertip dimensions',()=>{
  const recipe=normalizeRecipe({params:{handWidth:30,handThickness:20,wristThickness:4}});
  const before=buildBody(recipe), after=buildBody(unchunk(recipe,100));
  const diameter=(body,name)=>{
    const row=body.rings[name].map(i=>point(body,i));
    return Math.max(...row.flatMap(a=>row.map(b=>Math.hypot(...a.map((v,k)=>v-b[k])))));
  };
  assert.ok(diameter(after,'Hd1L')<diameter(before,'Hd1L')*.9);
  assert.deepEqual(after.faces,before.faces);
  assert.deepEqual(after.joints.wristL,before.joints.wristL);
  assert.deepEqual(point(after,after.rings.handTipL[0]),point(before,before.rings.handTipL[0]));
});

test('Unchunk keeps sculpt data, claws and addressable MDX indices through whole-body ×64',()=>{
  const recipe=fingers({face:2,claws:10,clawDetail:4});
  const body=makeBody(recipe), deltas=new Float32Array(body.positions.length);
  for(const v of body.rings.Hd1L)deltas[3*v]=.5;
  const sculpted=normalizeRecipe({...recipe,sculpt:{...sculptMesh(recipe),deltas}});
  const shaped=unchunk(sculpted,100);
  const data=makeBody(shaped);
  const plain=makeBody(unchunk(recipe,100));
  assert.ok(data.rings.Hd1L.some(v=>data.positions[3*v]!==plain.positions[3*v]));
  assert.ok(data.rings.claw0L.length>3);
  assert.ok(sculptMesh(shaped).features.includes('handWebL'));
  for(const level of [0,1,2,3]) {
    const result=makeBody(setPolygonStep(shaped,null,level));
    assert.ok(result.positions.every(Number.isFinite));
    assert.ok(result.counts.vertices<=65536);
    assert.equal(new Set(result.faces).size,result.counts.vertices);
    assert.ok(result.faceDigit.some(d=>d?.kind==='finger' && d.side==='R'));
  }
});


test('a narrow unchunked hand tapers from wrist through the palm and every finger fits its socket to the tip',()=>{
  const recipe=normalizeRecipe({name:'Human',detail:'medium',params:{
    handType:'Fingers',handLength:7,handWidth:4.25,handThickness:9,
  },polygons:{hand:1}});
  const original=makeBody(recipe), body=makeBody(unchunk(recipe,100));
  const centre=(mesh,ids)=>[0,1,2].map(k=>ids.reduce((sum,id)=>sum+mesh.positions[3*id+k],0)/ids.length);
  const a=centre(original,original.rings.finger1Ring0L), b=centre(original,original.rings.finger4Ring0L);
  // Across the hand: from the little finger's knuckle to the index finger's, without the step
  // along the hand that the arched knuckle line puts between them.
  const fore=original.joints.handTipL.map((v,k)=>v-original.joints.wristL[k]), foreLength=Math.hypot(...fore);
  const step=a.map((v,k)=>b[k]-v), along=step.reduce((sum,v,k)=>sum+v*fore[k],0)/foreLength**2;
  const flat=step.map((v,k)=>v-along*fore[k]), length=Math.hypot(...flat), axis=flat.map(v=>v/length);
  const across=p=>axis.reduce((sum,v,k)=>sum+v*p[k],0);
  const span=ids=>{
    const values=ids.map(id=>across(point(body,id)));
    return Math.max(...values)-Math.min(...values);
  };
  const top=body.rings.handWebTopL;
  for(let i=1;i<=5;i++){
    const slot=[top[5-i],top[6-i]], width=span(slot);
    for(let j=0;j<3;j++)
      assert.ok(span(body.rings['finger'+i+'Ring'+j+'L'])<=width*1.25,
        'finger '+i+' section '+j+' flares beyond its available width');
  }
  const wrist=span(body.rings.A5L), first=span(body.rings.Hd1L), last=span(body.rings.Hd2L);
  assert.ok(wrist>first && first>last && last>span(top),'wrist, palm and knuckles progressively taper');
  assert.ok(wrist-first<wrist-last,'the palm transition is spread along the hand');
});
