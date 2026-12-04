import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyFeatures } from '../src/model-maker-body.js';
import { baseBody, makeBody } from '../src/model-maker-make.js';
import { BODY_DETAILS, BODY_PARTS, SEAMS } from '../src/model-maker-params.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { applySculpt, brushReach, clearSculpt, pickBodyPoint, startStroke, transferSculpt } from '../src/model-maker-sculpt.js';

const xyz = (p,v) => Array.from(p.subarray(3*v,3*v+3));
const length = a => Math.hypot(...a);
const sub = (a,b) => a.map((n,k) => n-b[k]);
const levels = n => Object.fromEntries(BODY_PARTS.slice(1).map(p => [p.id,n]));
const options = { size: 12, strength: 50, mirror: false };
function at(body,v) {
  return { point: xyz(body.positions,v), face: Math.floor(body.faces.indexOf(v)/3) };
}
function neighbours(body) {
  const edges = Array.from(body.mirror, () => new Set());
  for (let i=0;i<body.faces.length;i++) {
    const a=body.faces[i], b=body.faces[i%3===2 ? i-2 : i+1];
    edges[a].add(b); edges[b].add(a);
  }
  return edges;
}
// Independent shortest paths on the complete mesh, with the three point-to-corner seed lengths.
function weights(body, hit, radius, edges) {
  const distances = new Float64Array(body.mirror.length).fill(Infinity);
  for (const v of body.faces.slice(3*hit.face,3*hit.face+3)) distances[v]=length(sub(xyz(body.positions,v),hit.point));
  const pending = new Set(distances.keys());
  while (pending.size) {
    let v=null;
    for (const candidate of pending) if (v===null || distances[candidate]<distances[v]) v=candidate;
    if (distances[v]>=radius) break;
    pending.delete(v);
    for (const other of edges[v]) distances[other]=Math.min(distances[other],distances[v]+length(sub(xyz(body.positions,v),xyz(body.positions,other))));
  }
  return distances.map(d => d<radius ? (1-(d/radius)**2)**2 : 0);
}
function stored(recipe,deltas) {
  return normalizeRecipe({...recipe,sculpt:{ detail:recipe.detail, polygons:recipe.polygons,
    features:Object.keys(bodyFeatures(recipe.params)).filter(k=>bodyFeatures(recipe.params)[k]).join(','),deltas }});
}
for (const face of [0,1]) {
  const recipe=normalizeRecipe({params:{face}});
  test('stroke displacement, normals, simultaneous smoothing and mirror, face '+face, () => {
    const body=baseBody(recipe), v=body.rings.A4L[0], hit=at(body,v), edges=neighbours(body);
    const zero=new Float32Array(body.positions.length);
    assert.deepEqual(makeBody(stored(recipe,zero)).positions,body.positions);
    const R=options.size*body.height/100, w=weights(body,hit,R,edges), D=[2,3,-4];
    const ray=pickBodyPoint(body,[Math.max(...body.positions)+body.height,hit.point[1],hit.point[2]],[-1,0,0]);
    assert.ok(ray && ray.normal[0]>0 && ray.part===body.facePart[ray.face]);
    assert.ok(Math.abs(length(ray.normal)-1)<1e-6);
    for (const tool of ['Pull','Bulge','Dent','Smooth']) {
      const stroke=startStroke(body,null,hit,tool,options);
      if (tool==='Pull') {stroke.pull(D.map(x=>-x)); stroke.pull(D);} else stroke.dab(hit);
      const positions=stroke.positions();
      for (const i of body.mirror.keys()) {
        const p=xyz(body.positions,i), n=xyz(body.normals,i);
        const mean=p.map((_,k)=>Array.from(edges[i]).reduce((s,j)=>s+body.positions[3*j+k],0)/edges[i].size);
        const expected=p.map((a,k)=>a+w[i]*(tool==='Pull' ? D[k] : tool==='Smooth' ? .5*(mean[k]-a) : (tool==='Dent'?-1:1)*.025*R*n[k]));
        assert.ok(length(sub(xyz(positions,i),expected))<1e-5,tool+' vertex '+i);
        if (!w[i]) assert.deepEqual(xyz(positions,i),p);
      }
      const replay=applySculpt(body,stroke.deltas());
      assert.ok(replay.every((n,i)=>Math.abs(n-positions[i])<1e-5));
      const symmetric=startStroke(body,null,hit,tool,{...options,mirror:true});
      if(tool==='Pull') symmetric.pull(D); else symmetric.dab(hit);
      for(const [i,m] of body.mirror.entries()) {
        const p=xyz(symmetric.positions(),i); p[1]*=-1;
        assert.ok(length(sub(p,xyz(symmetric.positions(),m)))<1e-5);
      }
    }
  });
  test('sculpt mesh transfers and exact storage, face '+face, () => {
    const body=baseBody(recipe), v=body.rings.A4L[0], hit=at(body,v);
    const stroke=startStroke(body,null,hit,'Pull',options); stroke.pull([0,2,4]);
    const shaped=stored(recipe,stroke.deltas());
    assert.deepEqual(normalizeRecipe(JSON.parse(JSON.stringify(shaped))).sculpt.deltas,shaped.sculpt.deltas);
    assert.equal(clearSculpt(shaped).sculpt,null);
    const moved=makeBody({...shaped,params:{...shaped.params,armAngle:shaped.params.armAngle+5}});
    assert.ok(Math.abs(length(sub(xyz(moved.positions,v),xyz(moved.base,v)))-Math.hypot(2,4))<1e-3);
    const fine={...shaped,polygons:{...shaped.polygons,forearm:1}};
    assert.deepEqual(transferSculpt(fine).slice(0,body.positions.length),shaped.sculpt.deltas);
    assert.deepEqual(transferSculpt({...fine,polygons:recipe.polygons}),shaped.sculpt.deltas);
    const changed={...shaped,detail:Object.keys(BODY_DETAILS).find(d=>d!==shaped.detail)};
    const offsets=transferSculpt(changed), next=baseBody(changed);
    let largest=-1, index;
    for(const i of next.mirror.keys()) if(length(xyz(offsets,i))>largest) {largest=length(xyz(offsets,i));index=i;}
    assert.ok(largest>0 && largest<=Math.hypot(2,4)+1e-5);
    assert.ok(next.positions[3*index+1]>0 && next.faces.some((j,c)=>j===index && next.facePart[Math.floor(c/3)]==='forearm'));
    const bare=normalizeRecipe({...recipe,params:{...recipe.params,ears:0}}), head=baseBody(bare);
    const vertex=head.faces[3*head.facePart.indexOf('head')], h=at(head,vertex);
    const bump=startStroke(head,null,h,'Bulge',options); bump.dab(h);
    const original=stored(bare,bump.deltas()), ears={...original,params:{...bare.params,ears:5}};
    assert.ok(transferSculpt(ears).some(Boolean));
    assert.deepEqual(transferSculpt({...ears,params:bare.params}),original.sculpt.deltas);
  });
}
function descendants(part) {
  const children=SEAMS.filter(s=>s.split('|')[0]===part).map(s=>s.split('|')[1]);
  return [part,...children.flatMap(descendants)];
}
for(const mold of BODY_MOLDS) test(mold.name+' brush reach follows surface on both head meshes',()=>{
  for(const detail of Object.keys(BODY_DETAILS)) for(const face of [0,1]) for(const level of [0,1]) {
    const body=baseBody(normalizeRecipe({...mold,detail,params:{...mold.params,face},polygons:levels(level)}));
    for (const [v,excluded] of [[body.rings.handTipL[0],descendants('waist')],[body.rings.soleL[0],['chest',...descendants('forearm')]]]) {
      const reach=brushReach(body,at(body,v),body.height*.4);
      assert.ok(reach.vertices.includes(v));
      assert.ok(reach.vertices.every(i=>!excluded.includes(body.vertexPart[i])),[detail,face,level,v].join('/'));
    }
  }
});
