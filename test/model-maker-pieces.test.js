import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_PARTS, BODY_DETAILS, SEAMS } from '../src/model-maker-params.js';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { sculptMesh } from '../src/model-maker-recipe.js';
import { baseBody, makeBody } from '../src/model-maker-make.js';
import { bodyPieces, sliceBody } from '../src/model-maker-pieces.js';
import { bodyToModel } from '../src/model-maker-commit.js';
import { validateModel } from '../src/editor-document.js';
import { generateCompatibleMdx } from '../src/mdx-compatibility.js';
import { FORGE_ITEM_KEY, NO_MATERIAL } from '../src/forge-clay.js';

const hashes=JSON.parse(readFileSync(new URL('./fixtures/model-maker-uncut-hashes.json',import.meta.url)));
const seamTo=(part,from)=>SEAMS.find(s=>s.split('|')[1]===part && (!from || s.split('|')[0]===from));
const neck=seamTo('neck','head'), faceNeck=seamTo('neck','face'), faceEdge=seamTo('face');
const walkLimb=id=>id==='thigh' || id==='upper-arm' || SEAMS.some(s=>s.endsWith('|'+id) && walkLimb(s.split('|')[0]));
const xyz=(a,i)=>Array.from(a.subarray(i*3,i*3+3));
const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
const minus=(a,b)=>a.map((n,k)=>n-b[k]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const tri=(list,i)=>Array.from(list.subarray(i*3,i*3+3));
function adjacency(body) {
  const edges=new Map(), seams=new Set();
  for(const [i,a] of body.faces.entries()) {
    const b=body.faces[i%3===2?i-2:i+1], key=[Math.min(a,b),Math.max(a,b)].join(',');
    const id=body.facePart[Math.floor(i/3)], other=edges.get(key);
    if(other && other!==id) seams.add(SEAMS.find(s=>s===id+'|'+other || s===other+'|'+id));
    edges.set(key,id);
  }
  return seams;
}
function chartScales(body,repeat) {
  const sets=new Map();
  for(const [f,id] of body.facePart.entries()) {
    const t=tri(body.faces,f);
    if(walkLimb(id) && t.reduce((s,v)=>s+body.base[3*v+1],0)<0) continue;
    if(!sets.has(id)) sets.set(id,new Set());
    for(const v of t) sets.get(id).add(v);
  }
  return new Map([...sets].map(([id,set])=>{
    const vertices=[...set], mean=read=>[0,1,2].map(k=>vertices.reduce((s,v)=>s+read(v,k),0)/set.size);
    const O=mean((v,k)=>body.base[3*v+k]), a=mean((v,k)=>body.frames[9*v+k]), A=a.map(n=>n/Math.hypot(...a));
    const radius=vertices.reduce((s,v)=>s+Math.hypot(...cross(minus(xyz(body.base,v),O),A)),0)/set.size;
    return [id,repeat/(2*Math.PI*radius)];
  }));
}
for(const mold of BODY_MOLDS) for(const detail of Object.keys(BODY_DETAILS)) for(const face of [0,1,2]) {
  test([mold.name,detail,['simple','plain face','fine face'][face]].join(' / '),()=>{
    const recipe=normalizeRecipe({...mold,detail,params:{...mold.params,face}});
    const body=makeBody(recipe), ids=new Set(body.facePart);
    assert.deepEqual(adjacency(body),new Set(SEAMS.filter(s=>s.split('|').every(id=>ids.has(id)))));
    assert.deepEqual(bodyPieces(recipe),[{name:'Body',parts:BODY_PARTS.filter(p=>ids.has(p.id)).map(p=>p.id)}]);
    const original=bodyToModel(body,{recipe});
    const bytes=generateCompatibleMdx(original);
    assert.ok(bytes.byteLength>0);
    // The fixture holds the bodies from before pieces existed: no face, or the fine face (then the only one).
    const pinned=face===1?null:hashes[JSON.stringify([mold.id,detail,face&&1])];
    if(pinned) {
      // Old sculpt blocks are decoded on their original cage. The approved fist, belly, round tusk and
      // neck tuck replacements change new model bytes, but the historical decoder must stay exact.
      // (Round 9 re-pinned the tusk and horn molds: their tusks and horn roots were reshaped.)
      const mesh=sculptMesh(recipe);
      mesh.features=mesh.features.split(',').filter(k=>!['fist','bellyDome','roundTusks','neckTuck','tuskRow','hornRow','ringOrder'].includes(k)).join(',');
      const legacy=baseBody(recipe,mesh);
      assert.equal(createHash('sha256').update(new Uint8Array(generateCompatibleMdx(bodyToModel(legacy,{recipe})))).digest('hex'),pinned);
    }
    const otherCuts=SEAMS.filter(s=>s===seamTo('upper-arm') || s===seamTo('thigh'));
    for(const alias of face?[neck,faceNeck]:[neck]) {
      const raw={...recipe,cuts:[...otherCuts,alias]}, canonical=normalizeRecipe(raw);
      assert.ok(canonical.cuts.includes(neck));
      assert.equal(canonical.cuts.includes(faceNeck),!!face);
      const pieces=bodyPieces(raw);
      assert.deepEqual(pieces.map(p=>p.name),['Head','Torso','Arms','Legs']);
      assert.ok(pieces.find(p=>p.name==='Torso').parts.includes('neck'));
      assert.equal(pieces.find(p=>p.name==='Head').parts.includes('face'),!!face);
      const slices=sliceBody(body,raw), model=bodyToModel(body,{recipe:raw});
      assert.deepEqual(model.Geosets.map(g=>g[FORGE_ITEM_KEY]),pieces.map(p=>p.name));
      assert.ok(model.Geosets.every(g=>g.MaterialID===NO_MATERIAL));
      assert.deepEqual(validateModel(model).filter(x=>x.severity==='error'),[]);
      for(const piece of slices) {
        const expected=body.facePart.flatMap((id,f)=>piece.parts.includes(id)?tri(body.faces,f):[]);
        assert.deepEqual(Array.from(piece.Faces,i=>piece.vertices[i]),expected);
        for(const [i,v] of piece.vertices.entries()){
          assert.deepEqual(xyz(piece.Vertices,i),xyz(body.positions,v)); assert.deepEqual(xyz(piece.Normals,i),xyz(body.normals,v));
        }
      }
    }
    if(face) {
      const edgeOnly=normalizeRecipe({...recipe,cuts:[faceEdge]});
      assert.deepEqual(edgeOnly.cuts,[faceEdge]);
    }
    for(const repeat of [1,3,8]) {
      const paint={path:'Textures\\Footman.blp',repeat};
      const textured={...recipe,textures:Object.fromEntries([...ids].map(id=>[id,paint]))};
      const [piece]=sliceBody(body,textured), model=bodyToModel(body,{recipe:textured});
      assert.equal(model.Materials.length,1); assert.equal(model.Textures.length,1);
      assert.deepEqual(validateModel(model).filter(x=>x.severity==='error'),[]);
      const scales=chartScales(body,repeat), mirrorFaces=new Map();
      for(const [f,id] of body.facePart.entries()){
        const source=tri(body.faces,f), corners=tri(piece.Faces,f);
        assert.deepEqual(corners.map(i=>piece.vertices[i]),source);
        const [a,b,c]=source.map(i=>xyz(body.base,i));
        const uv=corners.map(i=>Array.from(piece.TVertices[0].subarray(2*i,2*i+2)));
        const uvArea=Math.abs((uv[1][0]-uv[0][0])*(uv[2][1]-uv[0][1])-(uv[1][1]-uv[0][1])*(uv[2][0]-uv[0][0]));
        const d=scales.get(id);
        const bound=.02*Math.hypot(...cross(minus(b,a),minus(c,a)))*d*d;
        assert.ok(uvArea>=bound,id+' triangle '+f+' UV area '+uvArea+' < '+bound);
        if(walkLimb(id)) mirrorFaces.set([...source].sort((a,b)=>a-b).join(','),new Map(source.map((v,k)=>[v,uv[k]])));
      }
      for(const points of mirrorFaces.values()) {
        const mirror=[...points.keys()].map(v=>body.mirror[v]);
        const opposite=mirrorFaces.get(mirror.sort((a,b)=>a-b).join(','));
        for(const [v,uv] of points) assert.deepEqual(opposite.get(body.mirror[v]),uv);
      }
    }
  });
}

test('texture boundaries, shared materials, cut face and stable sculpt UVs',()=>{
  for(const face of [0,1,2]) {
    const recipe=normalizeRecipe({params:{face},polygons:{chest:1}}), body=makeBody(recipe);
    const paint={path:'Textures\\Footman.blp',repeat:1}, textures={head:paint,chest:{...paint,repeat:2}};
    const colorful={...recipe,textures};
    const slices=sliceBody(body,colorful), model=bodyToModel(body,{recipe:colorful});
    const painted=slices.flatMap((p,i)=>p.texture?[model.Geosets[i].MaterialID]:[]);
    assert.equal(painted.length,Object.keys(textures).length);
    assert.ok(painted.every(id=>id===painted[0] && id!==NO_MATERIAL));
    assert.ok(model.Geosets.some(g=>g.MaterialID===NO_MATERIAL));
    assert.equal(model.Materials.length,1); assert.equal(model.Textures.length,1);
    const shaped={...body,positions:body.positions.map((n,i)=>n+Math.sin(i))};
    const changed=sliceBody(shaped,colorful);
    for(const [i,p] of slices.entries()) assert.deepEqual(changed[i].TVertices,p.TVertices);
    const paintedNeck=bodyPieces({...recipe,textures:{...textures,neck:paint,...(face&&{face:paint})}});
    assert.ok(paintedNeck.find(p=>p.parts.includes('neck')).parts.includes('head'));
    const differentSize=bodyPieces({...recipe,textures:{head:paint,neck:{...paint,repeat:2}}});
    assert.ok(!differentSize.find(p=>p.parts.includes('head')).parts.includes('neck'));
    if(face) {
      const isolated=bodyPieces({...recipe,cuts:[faceEdge,faceNeck]});
      assert.ok(isolated.some(p=>p.name==='Face' && p.parts.length===1));
      assert.ok(isolated.some(p=>p.name==='Head' && p.parts.length===1));
    }
  }
});
