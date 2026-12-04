import { createEmptyDocument } from './starter-model.js';
import { createNode, recalculateExtents, validateModel } from './editor-document.js';
import { FORGE_ITEM_KEY, NO_MATERIAL } from './forge-clay.js';
import { sliceBody } from './model-maker-pieces.js';
import { addLibraryTexture, addTextureMaterial } from './uv-preview.js';
import { createSequence } from './sequence-editor.js';
import { TRANSPLANT_SECTIONS, replaceModelContents } from './transfer-window.js';

// Stage-only vertex colours. Subdivision keeps both parents on the same attached piece.
export function workingColours(body) {
  const colours=new Uint32Array(body.counts.vertices);
  for(const [name,ring] of Object.entries(body.rings)) {
    const hair=/^(mane|armFur|legFur|beard|moustache|tailTuft)/.test(name);
    if(!hair && !/^(horn|tusk|claw|toeClaw|spike|tail)/.test(name)) continue;
    for(const v of ring) colours[v]=hair?0x5f7590:0xe8dcc4;
  }
  for(let v=body.cageVertices;v<colours.length;v++)
    colours[v]=colours[body.parents[2*v]] || colours[body.parents[2*v+1]];
  return colours;
}

export function stagePieceColours(body,pieces) {
  const colours=workingColours(body);
  let byPosition;
  return pieces.map(piece=>{
    if(piece.texture) return undefined;
    if(piece.vertices) return Uint32Array.from(piece.vertices,v=>colours[v]);
    // Simplify removes points but never moves one.
    if(!byPosition) {
      byPosition=new Map();
      for(let v=0;v<colours.length;v++) byPosition.set(body.positions.subarray(3*v,3*v+3).join(','),colours[v]);
    }
    return Uint32Array.from({length:piece.Vertices.length/3},(_,v)=>byPosition.get(piece.Vertices.subarray(3*v,3*v+3).join(',')) || 0);
  });
}

export function applyBodyAnimations(doc, staged) {
  doc.apply('Transplant', TRANSPLANT_SECTIONS, model => { replaceModelContents(model, staged); });
}

// The inside of a mouth that opens: its back point and every point made between it and another.
function insideMouth(body) {
  const back = body.rings.mouthBack?.[0];
  if (back == null) return null;
  const inside = new Uint8Array(body.counts.vertices);
  inside[back] = 1;
  for (let v = body.cageVertices; v < inside.length; v++) inside[v] = inside[body.parents[2*v]] || inside[body.parents[2*v+1]];
  return inside;
}

// One piece as two: its faces inside the mouth (each has a point in there) and the rest.
function withoutMouth(piece, inside) {
  const part = wanted => {
    const local = new Map(), faces = [];
    for (let i = 0; i < piece.Faces.length; i += 3) {
      const corners = piece.Faces.subarray(i,i+3);
      if (corners.some(v => inside[piece.vertices[v]]) !== wanted) continue;
      for (const v of corners) { if (!local.has(v)) local.set(v,local.size); faces.push(local.get(v)); }
    }
    const from = [...local.keys()];
    const copy = (data,stride) => data.constructor.from(from.flatMap(v => Array.from(data.subarray(stride*v,stride*v+stride))));
    return { ...piece, vertices:from.map(v => piece.vertices[v]), Vertices:copy(piece.Vertices,3), Normals:copy(piece.Normals,3), TVertices:[copy(piece.TVertices[0],2)],
      VertexGroup:copy(piece.VertexGroup,1), Faces:Uint16Array.from(faces) };
  };
  return [part(false),part(true)];
}

// Blizzard's own black texture: the inside of a mouth is dark.
export const MOUTH_TEXTURE = 'Textures\\Black32.blp';

/** The body's pieces as the model gets them. `mouthInside` gives the inside of a mouth that opens
 * its own dark piece, after the others so they keep their places. */
export function modelPieces(body, recipe, mouthInside = false) {
  const pieces = sliceBody(body,recipe), inside = mouthInside ? insideMouth(body) : null;
  if (!inside) return pieces;
  const index = pieces.findIndex(piece => piece.vertices.some(v => inside[v]));
  const [skin,mouth] = withoutMouth(pieces[index],inside);
  pieces[index] = skin;
  return [...pieces,{ ...mouth, name:'Mouth', texture:{ path:MOUTH_TEXTURE } }];
}

/** `pieces` gives the pieces as they are to be made, when they are not the body's own (simplified). */
export function bodyToDocument(body, {version = 800, name = 'Human body',recipe,mouthInside = false,pieces: given} = {}) {
  const doc = createEmptyDocument(version);
  doc.name = name + '.mdx';
  doc.apply('Create body', ['Info','Geosets','Nodes','PivotPoints','Sequences','Materials','Textures'], model => {
    model.Info.Name = name;
    const ids = [];
    for (const spec of body.nodes) {
      const bone = createNode(model, 'Bone');
      bone.Name = spec.name;
      bone.Parent = spec.parent == null ? null : ids[spec.parent];
      bone.PivotPoint.set(spec.pivot);
      ids.push(bone.ObjectId);
    }
    const groups = body.groups.map(group => group.map(i => ids[i]));
    const materials=new Map();
    const pieces = given || modelPieces(body,recipe,mouthInside);
    for(const piece of pieces) {
      let material=NO_MATERIAL;
      if(piece.texture) {
        const texture=addLibraryTexture(model,{name:piece.texture.path});
        if(!materials.has(texture)) materials.set(texture,addTextureMaterial(model,texture));
        material=materials.get(texture);
      }
      model.Geosets.push({
        Name:piece.name, Vertices:piece.Vertices.slice(), Normals:piece.Normals.slice(),
        TVertices:[piece.TVertices[0].slice()], Faces:piece.Faces.slice(), Groups:groups,
        VertexGroup:piece.VertexGroup.slice(), TotalGroupsCount:groups.reduce((sum,g)=>sum+g.length,0),
        MaterialID:material,...(!piece.texture && {[FORGE_ITEM_KEY]:piece.name}), SelectionGroup:0,
        Unselectable:false, Anims:[], ...(version>=900 ? {LevelOfDetail:0} : {}),
      });
    }
    model.Info.NumGeosets=model.Geosets.length;
    recalculateExtents(model);
    // Transplant (XFER) pairs two bodies through their Stand animations: a body without one would stand
    // still under every donor. This one holds the pose the body was made in.
    createSequence(model, 1000, { name: 'Stand' });
    const error = validateModel(model).find(diagnostic => diagnostic.severity === 'error');
    if (error) throw new Error(error.message);
  });
  return doc;
}

export function bodyToModel(body, options) {
  return bodyToDocument(body, options).model;
}
