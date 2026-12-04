import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { segmentDistance } from '../src/forge-geometry.js';
import { bodySeams } from '../src/model-maker-pieces.js';
import { bodyToModel, modelPieces, stagePieceColours } from '../src/model-maker-commit.js';
import { bodyHandles, handleDragValue, partOutline, startHandleDrag } from '../src/model-maker-handles.js';
import { pickBodyPoint, startStroke } from '../src/model-maker-sculpt.js';
import { pickEditHandle, projectEditHandle } from './viewport-edit-handles.js';
import { normalDragTranslation, screenPlaneTranslation } from './viewport-math.js';
import Viewport from './Viewport.jsx';

const GOLD = '#ffd166', PALE = '#f6f1e9';

function hitAt(body, { x, y, width, height }, camera) {
  const near = new Vector3(2*x/width - 1, 1 - 2*y/height, -1).unproject(camera);
  const direction = new Vector3(2*x/width - 1, 1 - 2*y/height, 1).unproject(camera).sub(near).normalize();
  return pickBodyPoint(body, near.toArray(), direction.toArray());
}

const ringId=seam=>seam==='face|neck'?'head|neck':seam;

function ringAt(lines,at,camera) {
  let nearest=null, distance=8;
  for(const line of lines) {
    const [a,b]=line.points.map(p=>projectEditHandle(p,camera,at.width,at.height));
    if(!a.visible || !b.visible) continue;
    const d=segmentDistance([at.x,at.y],[a.x,a.y],[b.x,b.y]);
    if(d<=distance) {nearest=ringId(line.seam);distance=d;}
  }
  return nearest;
}

function circle(hit,radius) {
  if (!hit) return [];
  const n=new Vector3(...hit.normal), u=new Vector3(Math.abs(n.x)<.8 ? 1:0,Math.abs(n.x)<.8 ? 0:1,0).cross(n).normalize();
  const v=n.clone().cross(u), center=new Vector3(...hit.point);
  const points=Array.from({length:32},(_,i)=>{
    const angle=i*Math.PI/16;
    return center.clone().addScaledVector(u,radius*Math.cos(angle)).addScaledVector(v,radius*Math.sin(angle)).toArray();
  });
  return [{color:GOLD,points:[...points,points[0]]}];
}

function brushDrag(state,start,camera,hit) {
  const {body,tool,brush}=state, origin=new Vector3(...hit.point);
  const stroke=startStroke(body,null,hit,tool,brush), surface={...body,positions:stroke.positions()};
  let currentHit=hit, previous=start, remaining=0;
  const radius=brush.size*body.height/100;
  const spacing=()=>Math.max(4,.25*radius/screenPlaneTranslation(camera,new Vector3(...(currentHit || hit).point),start.width,start.height,1,0).length());
  const preview=()=>state.previewStroke(body,stroke,currentHit);
  if(tool!=='Pull') {stroke.dab(hit); remaining=spacing(); preview();}
  return {
    sample(end) {
      if(tool==='Pull') {
        stroke.pull(screenPlaneTranslation(camera,origin,start.width,start.height,end.x-start.x,end.y-start.y).toArray());
      } else {
        // Keep arc length across raw samples. Only the scheduled preview copies and draws the mesh.
        const dx=end.x-previous.x, dy=end.y-previous.y, distance=Math.hypot(dx,dy);
        let travelled=remaining;
        while(travelled<=distance && distance>0) {
          const at={...end,x:previous.x+dx*travelled/distance,y:previous.y+dy*travelled/distance};
          currentHit=hitAt(surface,at,camera);
          if(currentHit) stroke.dab(currentHit);
          travelled+=spacing();
        }
        remaining=travelled-distance; previous=end;
      }
      currentHit=hitAt(surface,end,camera);
      preview();
    },
    finish:()=>state.endStroke(stroke),
    cancel:()=>state.endStroke(null),
  };
}

/** A cut or a different picture can change the material list. Slider and sculpt previews reuse it. */
export function useStageBodyModel(body,recipe,version) {
  const cached=useRef(null);
  const layout=useMemo(()=>{
    const pieces=modelPieces(body,recipe,true);
    const key=JSON.stringify([version,body.nodes.map(n=>n.name),...pieces.map(p=>[p.name,p.texture?.path || null])]);
    return {pieces,key,positions:body.positions,colours:stagePieceColours(body,pieces)};
  },[body.faces,body.base,recipe.cuts,recipe.textures,version]);
  return useMemo(()=>{
    if(cached.current?.key!==layout.key) {
      cached.current={key:layout.key,model:bodyToModel(body,{version,recipe,mouthInside:true})};
      cached.current.model.Geosets.forEach((g,i)=>{g.workingColours=layout.colours[i];});
      return cached.current.model;
    }
    const base=cached.current.model;
    const geosets=layout.pieces.map((p,i)=>{
      let positions=p.Vertices,normals=p.Normals;
      // A sculpt stroke changes positions and normals only. Keep the chart and its point-copy map.
      if(layout.positions!==body.positions){
        if(layout.pieces.length===1 && !p.texture) {positions=body.positions; normals=body.normals;}
        else {
          positions=new Float32Array(p.Vertices.length); normals=new Float32Array(p.Normals.length);
          for(const [j,v] of p.vertices.entries()) for(let k=0;k<3;k++){
            positions[3*j+k]=body.positions[3*v+k]; normals[3*j+k]=body.normals[3*v+k];
          }
        }
      }
      return {...base.Geosets[i],workingColours:layout.colours[i],Vertices:positions,Normals:normals,Faces:p.Faces,VertexGroup:p.VertexGroup,TVertices:p.TVertices,Groups:body.groups};
    });
    // The preview reuses materials while sliders move. Skinning reads its pivots from
    // the MDX nodes, including a jaw whose position follows head size and placement.
    const bones=base.Bones.map((bone,i)=>({...bone,PivotPoint:Float32Array.from(body.nodes[i].pivot)}));
    const nodes=base.Nodes.slice(), pivots=base.PivotPoints.slice();
    for(const bone of bones) {nodes[bone.ObjectId]=bone;pivots[bone.ObjectId]=bone.PivotPoint;}
    return {...base,Geosets:geosets,Nodes:nodes,Bones:bones,PivotPoints:pivots};
  },[layout,body]);
}

export default function ModelMakerStage({ model, textureAssets, tool, brush, toggleCut, previewStroke, endStroke, still, play, playing: moving, animatedModel, sequenceIndex, body, recipe, height, part, digit, side, onPart, fit, preview, commit, preferences }) {

  // What the pointer is over, and the handle being dragged. A handle shows its word only then.
  // `playing` is an animation shown on the body; `moving` is its clock running. A pause holds the
  // frame it was on: the clock starts over only for another animation or another animated body.
  const playing = !!(play && animatedModel);
  const clock = useRef({});
  if (clock.current.model !== animatedModel || clock.current.sequence !== sequenceIndex || clock.current.playing !== playing) {
    clock.current = {model:animatedModel, sequence:sequenceIndex, playing,
      time:playing ? animatedModel.Sequences[sequenceIndex]?.Interval?.[0] || 0 : 0};
  }
  const onTimeChange = useCallback(time => { clock.current.time = time; },[]);
  const [hover, setHover] = useState(null), [dragging, setDragging] = useState(null);
  // The arrow at rest, a hand on a handle; the turning cursor shows only while the view turns.
  const cutting=tool==='Cut', brushing=!cutting && tool!=='Parts';
  const seamLines=useMemo(()=>cutting ? [...bodySeams(body)].flatMap(([seam,edges])=>edges.map(edge=>({
    seam,points:edge.map(v=>Array.from(body.positions.subarray(3*v,3*v+3)))
  }))) : [],[cutting,body]);
  const cursor = (brushing || cutting) && still ? 'crosshair' : dragging ? 'grabbing' : hover?.handle ? 'grab' : 'default';
  const live = useRef(null), press = useRef(null);
  live.current = { body, recipe, height, part, digit, side, onPart, preview, commit, brush, tool, previewStroke, endStroke, seamLines, toggleCut };
  const handles = useMemo(() => cutting || brushing || digit ? [] : bodyHandles(body, part || 'body',side), [body, part, digit, side, brushing, cutting]);
  const editHandles = useMemo(() => {
    if(cutting) return {points:[],lines:seamLines.map(l=>({...l,
      color:hover?.ring===ringId(l.seam)?'#ffffff':recipe.cuts.includes(l.seam)?GOLD:PALE,
      dashed:!recipe.cuts.includes(l.seam)}))};
    if (brushing) return {points:[],lines:circle(Object.hasOwn(body,'brushHit') ? body.brushHit : hover?.hit, brush.size*body.height/100)};
    const outline = (name, color, dashed) => partOutline(body, name).map(points => ({ points, color, dashed }));
    const selectedLoops=digit ? Object.entries(body.rings)
      .filter(([name])=>name.startsWith(digit.kind+digit.index+'Ring') && name.endsWith(recipe.mirror[part] ? digit.side : side))
      .map(([,row])=>({points:[...row,row[0]].map(v=>Array.from(body.positions.subarray(3*v,3*v+3))),color:GOLD,dashed:false}))
      : part ? outline(part,GOLD,false) : [];
    return {
      points: handles.map(({ key, label, position }) => ({ id: key, position, color: GOLD,
        label: dragging === key || !dragging && hover?.handle === key ? label : '' })),
      lines: [...selectedLoops,
        ...(hover?.part && hover.part !== part && !dragging ? outline(hover.part, PALE, true) : [])],
    };
  }, [body, handles, part, digit, side, hover, dragging, brushing, brush.size, cutting, seamLines, recipe.cuts, recipe.mirror]);
  const pickHandle = (at, camera) => {
    const { body, part, digit, side } = live.current;
    if(digit) return null;
    return pickEditHandle({ points: bodyHandles(body, part || 'body',side) }, { end: at, camera });
  };
  // A press on a handle drags it. A press anywhere else stays the camera's; if it ends where it
  // began it was a click, which picks the part under it (or none).
  const startDrag = useCallback(({ start, camera }) => {
    if(live.current.tool==='Cut') {
      const ring=ringAt(live.current.seamLines,start,camera);
      press.current=ring ? {ring} : null; return null;
    }
    if (live.current.tool!=='Parts') {
      const hit=hitAt(live.current.body,start,camera);
      return hit ? brushDrag(live.current,start,camera,hit) : null;
    }
    const picked = pickHandle(start, camera);
    press.current = picked ? null : { at: start, camera };
    if (!picked) return null;
    const drag = startHandleDrag(live.current.recipe, live.current.body, picked.key, live.current.height, live.current.side);
    if (!drag) return null;
    const origin = new Vector3(...drag.origin), axis = new Vector3(...drag.axis);
    let value = drag.start;
    setDragging(drag.key);
    return {
      update: end => {
        const moved = normalDragTranslation(camera, origin, axis, end.width, end.height, end.x - start.x, end.y - start.y);
        value = handleDragValue(drag, moved.dot(axis));
        live.current.preview(drag.key, value);
      },
      finish: () => {
        setDragging(null);
        if (value === drag.start) live.current.preview(drag.key, null);
        else live.current.commit(drag.key, value);
      },
      cancel: () => { setDragging(null); live.current.preview(drag.key, null); },
    };
  }, []);
  const hoverStage = useCallback(event => {
    if(live.current.tool==='Cut') {
      const ring=event && ringAt(live.current.seamLines,event.end,event.camera);
      setHover(previous=>previous?.ring===ring ? previous : ring ? {ring} : null); return;
    }
    if(live.current.tool!=='Parts') {
      const hit=event && hitAt(live.current.body,event.end,event.camera);
      setHover(hit ? {hit,part:hit.part} : null); return;
    }
    const handle = event ? pickHandle(event.end, event.camera)?.key ?? null : null;
    const over = event && !handle ? hitAt(live.current.body, event.end, event.camera)?.part : null;
    setHover(previous => previous?.handle === handle && previous?.part === over ? previous : handle || over ? { handle, part: over } : null);
  }, []);
  const down = useRef(null);
  const frameRequest = useMemo(() => fit ? { selection: false } : undefined, [fit]);
  return <div className="model-maker-stage" data-part={part || 'body'} data-hover={hover?.ring || hover?.part || hover?.handle || ''}
    onPointerDownCapture={event => { down.current = event.button === 0 ? [event.clientX, event.clientY] : null; press.current = null; }}
    onPointerMoveCapture={event=>{const from=down.current;
      if(cutting && from && Math.hypot(event.clientX-from[0],event.clientY-from[1])>5) down.current=null;
    }}
    onPointerUp={event => {
      const from = down.current, pressed = press.current;
      down.current = press.current = null;
      if (!still || brushing || !from || !pressed || Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 5) return;
      if(cutting) {if(pressed.ring) live.current.toggleCut(pressed.ring); return;}
      const hit=hitAt(live.current.body,pressed.at,pressed.camera);
      live.current.onPart(hit?.part ?? null,hit?.digit);
    }}>
    <Viewport textureAssets={textureAssets} model={playing ? animatedModel : model} presentation="preview" previewMode="textured" clayLook
      restPose={!playing} sequenceIndex={playing ? sequenceIndex : -1} playing={playing && !!moving} idleCursor={cursor}
      time={clock.current.time} onTimeChange={onTimeChange}
      view="perspective" cameraMode="rotate" forgeGeometryPreview preferences={preferences}
      showGrid={false} showVertices={false} showSkeleton={false}
      grabFirst={still} frameRequest={frameRequest} editHandles={still ? editHandles : undefined}
      onStartPartDrag={still ? startDrag : undefined} onHoverParts={still ? hoverStage : undefined}/>
  </div>;
}
