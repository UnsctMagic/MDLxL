import { recalculateNormals } from './editor-document.js';
import { applySculpt, transferSculpt } from './model-maker-sculpt.js';
import { buildBody } from './model-maker-body.js';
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
  return {...body,positions,normals:recalculateNormals({Vertices:positions,Faces:body.faces})};
}
