import React, { useEffect, useMemo, useState } from 'react';
import { decodeTextureThumbnail } from '../src/texture-thumbnail.js';
import UVEditor from './UVEditor.jsx';

const modes = {
  select:['Select','Click or drag over points to choose them.'],
  move:['Move','Drag the chosen points over the picture.'],
  rotate:['Rotate','Turn the chosen points.'],
  scale:['Scale','Make the chosen points cover more or less of the picture.'],
};

/** The picked piece's UV map on its picture, in MDLxL's own UV editor. Every finished drag is one
 * change; `Automatic` gives the piece its laid-out map back. */
export default function ModelMakerUV({ piece, asset, edited, preferences, manual, onChange, onAutomatic }) {
  const [mode,setMode] = useState('move'), [texture,setTexture] = useState(null);
  useEffect(() => {
    let active = true; setTexture(null);
    if (asset) decodeTextureThumbnail(asset,512).then(url => { if (active) setTexture(url); },() => {});
    return () => { active = false; };
  },[asset]);
  // A piece with other points starts with all of them chosen, so Move takes the whole map.
  const count = piece.TVertices[0].length/2, all = useMemo(() => Array.from({ length:count },(_,i) => i),[count]);
  const [selected,setSelected] = useState(all);
  useEffect(() => setSelected(all),[all]);
  const geoset = useMemo(() => ({ Vertices:piece.Vertices, Faces:piece.Faces, TVertices:piece.TVertices }),[piece.Vertices,piece.Faces,piece.TVertices]);
  return <div className="model-maker-uv">
    <div className="model-maker-uv-tools">
      {Object.entries(modes).map(([id,[name,tip]]) => <button key={id} {...manual('uv-'+id,'UV '+name)} title={tip}
        aria-pressed={mode === id} onClick={() => setMode(id)}>{name}</button>)}
      <button {...manual('uv-all','UV All')} title="Chooses every point of the piece." onClick={() => setSelected(all)}>All</button>
      <button {...manual('uv-automatic','UV Automatic')} disabled={!edited} title="Back to the map the maker lays out itself."
        onClick={onAutomatic}>Automatic</button>
    </div>
    <div className="model-maker-uv-canvas">
      <UVEditor geoset={geoset} selectedVertices={selected} onSelectVertices={indices => setSelected(Array.from(indices))}
        textureUrl={texture} textureWrapping fitUVs transformMode={mode} preferences={preferences} onChange={onChange}/>
    </div>
  </div>;
}
