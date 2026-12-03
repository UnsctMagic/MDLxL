import { createEmptyDocument } from './starter-model.js';
import { createNode, recalculateExtents, validateModel } from './editor-document.js';
import { FORGE_ITEM_KEY, NO_MATERIAL } from './forge-clay.js';
import { createSequence } from './sequence-editor.js';
import { TRANSPLANT_SECTIONS, replaceModelContents } from './transfer-window.js';

export function applyBodyAnimations(doc, staged) {
  doc.apply('Transplant', TRANSPLANT_SECTIONS, model => { replaceModelContents(model, staged); });
}

export function bodyToDocument(body, {version = 800, name = 'Human body'} = {}) {
  const doc = createEmptyDocument(version);
  doc.name = name + '.mdx';
  doc.apply('Create body', ['Info','Geosets','Nodes','PivotPoints','Sequences'], model => {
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
    model.Geosets.push({
      Name: 'Body', Vertices: body.positions.slice(), Normals: body.normals.slice(),
      TVertices: [body.uvs.slice()], Faces: body.faces.slice(), Groups: groups,
      VertexGroup: body.vertexGroup.slice(), TotalGroupsCount: groups.reduce((sum,g) => sum + g.length,0),
      MaterialID: NO_MATERIAL, [FORGE_ITEM_KEY]: 'Body', SelectionGroup: 0,
      Unselectable: false, Anims: [], ...(version >= 900 ? {LevelOfDetail: 0} : {}),
    });
    model.Info.NumGeosets = 1;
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
