import React, { useMemo, useState } from 'react';
import { bodyToModel } from '../src/model-maker-commit.js';
import Viewport from './Viewport.jsx';

export default function ModelMakerStage({ body, preferences }) {
  // The model, materials and rig belong to this stage for its entire lifetime.
  // Subsequent renders give the existing Viewport a new geoset buffer view.
  const [base] = useState(() => bodyToModel(body, {version: preferences.newModelVersion}));
  const model = useMemo(() => ({
    ...base,
    Geosets: [{ ...base.Geosets[0], Vertices: body.positions, Normals: body.normals,
      Faces: body.faces, VertexGroup: body.vertexGroup, TVertices: [body.uvs] }],
  }), [base, body]);
  return <div className="model-maker-stage">
    <Viewport model={model} presentation="preview" previewMode="textured" restPose
      view="perspective" cameraMode="rotate" forgeGeometryPreview preferences={preferences}
      showGrid={false} showVertices={false} showSkeleton={false}/>
  </div>;
}
