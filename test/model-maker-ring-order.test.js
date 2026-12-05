import test from 'node:test';
import assert from 'node:assert/strict';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_PARAMS } from '../src/model-maker-params.js';
import { normalizeRecipe, setPolygonStep } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';

// The trunk's rings stay in order up the body, so its skin never folds over itself (owner, 5 Dec
// 2026: the belly skin folded at Polygons ×64). The cause was the bottom of the armhole hanging
// below the chest rings under a thick shoulder; the belly only made it show.
const ORDER = ['T0','T1','T2','TB','T3','T4','T5'];
const rows = body => ORDER.filter(name => body.rings[name]);
// Without Polygons: each point of a ring is above the same point of the ring below.
function cageCrossings(body) {
  const P=body.positions, names=rows(body), out=[];
  for (let r=0; r+1<names.length; r++) {
    const a=body.rings[names[r]], b=body.rings[names[r+1]];
    for (let k=0; k<a.length; k++) if (P[3*b[k]+2]-P[3*a[k]+2]<=0) out.push(names[r]+'>'+names[r+1]+'@'+k);
  }
  return out;
}
// With Polygons: walking up each column from one ring to the next through the points Polygons adds,
// the skin never turns back on itself nor runs backwards along the column.
function refinedCrossings(body) {
  const P=body.positions, names=rows(body), out=[], child=new Map(), cage=body.cageVertices;
  for (let v=cage; v<body.parents.length/2; v++) {
    const a=body.parents[2*v], b=body.parents[2*v+1];
    child.set(Math.min(a,b)+','+Math.max(a,b),v);
  }
  const chain=(a,b) => { const m=child.get(Math.min(a,b)+','+Math.max(a,b)); return m==null ? [a,b] : [...chain(a,m),...chain(m,b).slice(1)]; };
  const step=(a,b) => [0,1,2].map(n => P[3*b+n]-P[3*a+n]), dot=(a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  for (let r=0; r+1<names.length; r++) {
    const a=body.rings[names[r]], b=body.rings[names[r+1]];
    for (let k=0; k<a.length; k++) {
      const c=chain(a[k],b[k]), whole=step(a[k],b[k]);
      for (let i=1; i<c.length; i++) {
        const s=step(c[i-1],c[i]);
        if (dot(s,whole)<=0 || i>1 && dot(s,step(c[i-2],c[i-1]))<=0) { out.push(names[r]+'>'+names[r+1]+'@'+k); break; }
      }
    }
  }
  return out;
}
const field = key => BODY_PARAMS.find(item => item.key===key);
const extremes = [{}];
for (const belly of [field('belly').min,field('belly').max]) for (const bellyHeight of [field('bellyHeight').min,field('bellyHeight').max])
  for (const bellyWidth of [field('bellyWidth').min,field('bellyWidth').max]) for (const bellyDrop of [0,1])
    extremes.push({ belly, bellyHeight, bellyWidth, bellyDrop });

for (const mold of BODY_MOLDS) test(mold.name+': no trunk ring crosses the next at any Belly slider end, at Polygons ×1 and ×64', () => {
  for (const params of extremes) {
    const recipe=normalizeRecipe({ name:mold.name, params });
    assert.deepEqual(cageCrossings(makeBody(recipe)),[],JSON.stringify(params));
    assert.deepEqual(refinedCrossings(makeBody(setPolygonStep(recipe,null,3))),[],JSON.stringify(params)+' at ×64');
  }
});

test('the reported fold: a big low belly under a thick shoulder, at every Polygons step', () => {
  const recipe=normalizeRecipe({ name:'Human', params:{ belly:15.27, bellyHeight:24.5, bellyWidth:70.5, bellyDrop:1, shoulderThickness:23.85,
    hipsWidth:29.2, hipsDepth:44.87, hipJointWidth:12.09, crouch:.48, shinLength:29.5, ankleHeight:18.57 } });
  assert.deepEqual(cageCrossings(makeBody(recipe)),[]);
  for (const step of [1,2,3]) assert.deepEqual(refinedCrossings(makeBody(setPolygonStep(recipe,'waist',step))),[],'waist ×'+4**step);
});
