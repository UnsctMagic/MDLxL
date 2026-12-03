import { applySculpt, transferSculpt } from './model-maker-sculpt.js';
import { bodyNormals, buildBody } from './model-maker-body.js';
import { refineBody, refineTopology } from './model-maker-refine.js';

export function baseBody(recipe, mesh) {
  const features = mesh && Object.fromEntries(mesh.features.split(',').filter(Boolean).map(id => [id, true]));
  const cage = buildBody(mesh ? { ...recipe, detail: mesh.detail } : recipe, features || undefined);
  const levels = mesh?.polygons || recipe.polygons || {};
  const body = refineBody(cage, levels);
  const parents = body.parents || refineTopology(cage, levels).parents;
  return { ...body, parents, base: body.positions, cageVertices: cage.counts.vertices, scale: recipe.scale };
}

export function makeBody(recipe) {
  const body=baseBody(recipe), deltas=transferSculpt(recipe,body);
  if (!deltas) return body;
  const positions=applySculpt(body,deltas);
  // The lips stay shut whatever was shaped on them: the mouth opens by its jaw bone.
  if (body.twin) for (let v=0;v<body.twin.length;v++) if (body.twin[v]>v) {
    const t=body.twin[v];
    for (let k=0;k<3;k++) positions[3*v+k]=positions[3*t+k]=(positions[3*v+k]+positions[3*t+k])/2;
  }
  return {...body,positions,normals:bodyNormals(positions,body.faces,body.twin)};
}
