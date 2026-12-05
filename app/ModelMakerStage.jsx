import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { segmentDistance } from '../src/forge-geometry.js';
import { bodySeams } from '../src/model-maker-pieces.js';
import { bodyToModel, modelPieces, stagePieceColours } from '../src/model-maker-commit.js';
import { bodyHandles, handleDragValue, partOutline, startHandleDrag } from '../src/model-maker-handles.js';
import { outlinePath, pickBodyPoint, startOutlineStroke, startStroke } from '../src/model-maker-sculpt.js';
import { pickEditHandle, projectEditHandle } from './viewport-edit-handles.js';
import { normalDragTranslation, screenPlaneTranslation } from './viewport-math.js';
import Viewport from './Viewport.jsx';
import ModelMakerPieceTools, { createCameraFeed } from './ModelMakerPieceTools.jsx';
import { pieceCopyAt, pieceCopyRows } from '../src/model-maker-piece-edit.js';

const GOLD = '#ffd166', PALE = '#f6f1e9';
// The shut lips' line: dark, as a mouth reads on clay.
const MOUTH_LINE = '#3a1d14';
// A picked horn, tusk or ear copy shows in the theme's accent colour.
const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--ui-accent').trim() || '#71b5f3';

// A copy's rings as closed loops, and the lines from its last ring to its tip.
function copyOutline(body, id, color, dashed) {
  const rows = pieceCopyRows(body.rings, id);
  if (!rows) return [];
  const at = v => Array.from(body.positions.subarray(3*v, 3*v+3)), tip = rows.at(-1)[0], last = rows.at(-2);
  return [...rows.slice(0,-1).map(row => ({ points: [...row, row[0]].map(at), color, dashed })),
    ...last.map(v => ({ points: [at(v), at(tip)], color, dashed }))];
}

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

function outlineHit(body,at,camera) {
  const hit=hitAt(body,at,camera);
  if (!hit) return null;
  const triangle=Array.from(body.faces.subarray(3*hit.face,3*hit.face+3));
  let vertex=triangle[0], best=Infinity;
  for(const id of triangle) {
    const p=projectEditHandle(body.positions.subarray(3*id,3*id+3),camera,at.width,at.height);
    const distance=Math.hypot(p.x-at.x,p.y-at.y);
    if(distance<best) {vertex=id;best=distance;}
  }
  return {vertex,triangle,face:hit.face};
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

export default function ModelMakerStage({ piece, pieceTools, seam, onOutline, model, textureAssets, tool, brush, outlineKey, toggleCut, previewStroke, endStroke, still, play, playing: moving, animatedModel, sequenceIndex, body, recipe, height, part, digit, side, onPart, fit, preview, commit, preferences }) {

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
  const cutting=tool==='Cut', outlining=tool==='Outline', brushing=!cutting && !outlining && tool!=='Parts';
  const session=useMemo(()=>({anchors:[],segments:[]}),[body.faces,recipe.name,outlineKey,tool,still]);
  const [marked,setMarked]=useState(null);
  const guide=marked?.session===session ? marked : session;
  // The window's top bar says how far the outline has come.
  const outlineCount=outlining ? guide.anchors.length : 0;
  useEffect(()=>{ onOutline?.(outlineCount); },[outlineCount,onOutline]);
  const position=id=>Array.from(body.positions.subarray(3*id,3*id+3));
  const marks=useMemo(()=>guide.anchors.map(vertex=>({
    id:'outline-'+vertex,vertex,position:position(vertex),color:GOLD,label:'',
  })),[guide,body.positions]);
  const seamLines=useMemo(()=>cutting ? [...bodySeams(body)].flatMap(([seam,edges])=>edges.map(edge=>({
    seam,points:edge.map(v=>Array.from(body.positions.subarray(3*v,3*v+3)))
  }))) : [],[cutting,body]);
  const cursor = dragging ? 'grabbing' : outlining && hover?.anchor!=null ? 'grab'
    : (brushing || cutting || outlining) && still ? 'crosshair' : hover?.handle ? 'grab' : 'default';
  const live = useRef(null), press = useRef(null);
  live.current = { piece, body, recipe, height, part, digit, side, onPart, preview, commit, brush, tool, previewStroke, endStroke, seamLines, toggleCut, guide, session, marks };
  // A picked copy has the piece tools instead of the gold handles.
  const handles = useMemo(() => cutting || outlining || brushing || digit || piece ? [] : bodyHandles(body, part || 'body',side), [body, part, digit, piece, side, brushing, cutting, outlining]);
  const editHandles = useMemo(() => {
    if(outlining) {
      const lines=guide.segments.map(ids=>({points:ids.map(position),color:'#63dbaa'}));
      const points=marks.slice();
      if(hover?.candidate && !dragging && !guide.anchors.includes(hover.candidate.vertex)) {
        const {triangle,vertex}=hover.candidate;
        lines.push({points:[...triangle,triangle[0]].map(position),color:PALE,dashed:true});
        points.push({id:'candidate',position:position(vertex),label:'',color:PALE});
      }
      return {points,lines};
    }
    if(cutting) return {points:[],lines:seamLines.map(l=>({...l,
      color:hover?.ring===ringId(l.seam)?'#ffffff':recipe.cuts.includes(l.seam)?GOLD:PALE,
      dashed:!recipe.cuts.includes(l.seam)}))};
    if (brushing) return {points:[],lines:circle(Object.hasOwn(body,'brushHit') ? body.brushHit : hover?.hit, brush.size*body.height/100)};
    const outline = (name, color, dashed) => partOutline(body, name).map(points => ({ points, color, dashed }));
    const selectedLoops=digit ? Object.entries(body.rings)
      .filter(([name])=>name.startsWith(digit.kind+digit.index+'Ring') && name.endsWith(recipe.mirror[part] ? digit.side : side))
      .map(([,row])=>({points:[...row,row[0]].map(v=>Array.from(body.positions.subarray(3*v,3*v+3))),color:GOLD,dashed:false}))
      : piece ? copyOutline(body,piece,accent(),false) : part ? outline(part,GOLD,false) : [];
    return {
      points: handles.map(({ key, label, position }) => ({ id: key, position, color: GOLD,
        label: dragging === key || !dragging && hover?.handle === key ? label : '' })),
      lines: [...selectedLoops,
        ...(seam?.length ? [{ points: seam, color: MOUTH_LINE, dashed: false }] : []),
        // A copy under the pointer shows that copy alone: a click picks just it.
        ...(dragging ? [] : hover?.copy ? hover.copy !== piece ? copyOutline(body, hover.copy, PALE, true) : []
          : hover?.part && (hover.part !== part || piece) ? outline(hover.part, PALE, true) : [])],
    };
  }, [body, handles, part, digit, piece, side, hover, dragging, brushing, brush.size, cutting, seamLines, recipe.cuts, recipe.mirror, outlining, guide, marks, seam]);
  const pickHandle = (at, camera) => {
    const { body, part, digit, side, piece } = live.current;
    if(digit || piece) return null;
    return pickEditHandle({ points: bodyHandles(body, part || 'body',side) }, { end: at, camera });
  };
  // A press on a handle drags it. A press anywhere else stays the camera's; if it ends where it
  // began it was a click, which picks the part under it (or none).
  const startDrag = useCallback(({ start, camera }) => {
    if(live.current.tool==='Outline') {
      const state=live.current;
      const mark=pickEditHandle({points:state.marks},{end:start,camera});
      if(!mark) {
        const candidate=outlineHit(state.body,start,camera);
        press.current=candidate ? {vertex:candidate.vertex} : null;
        return null;
      }
      const stroke=startOutlineStroke(state.body,state.guide.anchors,state.guide.segments,mark.vertex,camera,state.brush.mirror);
      setDragging(mark.id);
      return {
        update(end) {
          stroke.move(2*(end.x-start.x)/start.width,-2*(end.y-start.y)/start.height);
          state.previewStroke(state.body,stroke,null);
        },
        finish() {
          setDragging(null);
          state.endStroke(live.current.session===state.session && live.current.recipe===state.recipe ? stroke : null);
        },
        cancel() {setDragging(null);state.endStroke(null);},
      };
    }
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
    if(live.current.tool==='Outline') {
      const mark=event && pickEditHandle({points:live.current.marks},event);
      const candidate=event && !mark && outlineHit(live.current.body,event.end,event.camera);
      const anchor=mark?.vertex;
      setHover(old=>old?.anchor===anchor && old?.candidate?.face===candidate?.face && old?.candidate?.vertex===candidate?.vertex
        ? old : {anchor,candidate});
      return;
    }
    if(live.current.tool==='Cut') {
      const ring=event && ringAt(live.current.seamLines,event.end,event.camera);
      setHover(previous=>previous?.ring===ring ? previous : ring ? {ring} : null); return;
    }
    if(live.current.tool!=='Parts') {
      const hit=event && hitAt(live.current.body,event.end,event.camera);
      setHover(hit ? {hit,part:hit.part} : null); return;
    }
    const handle = event ? pickHandle(event.end, event.camera)?.key ?? null : null;
    const hit = event && !handle ? hitAt(live.current.body, event.end, event.camera) : null, over = hit?.part ?? null;
    const copy = hit ? pieceCopyAt(live.current.body, hit.face) : null;
    setHover(previous => previous?.handle === handle && previous?.part === over && previous?.copy === copy ? previous : handle || over ? { handle, part: over, copy } : null);
  }, []);
  const down = useRef(null);
  const frameRequest = useMemo(() => fit ? { selection: false } : undefined, [fit]);
  const cameraFeed = useMemo(createCameraFeed, []);
  const tools = piece && still && tool === 'Parts' && pieceTools;
  return <div className="model-maker-stage" data-part={part || 'body'} data-outline-points={outlining ? guide.anchors.length : undefined} data-hover={hover?.ring || hover?.part || hover?.handle || ''} data-piece={piece || ''} data-hover-piece={hover?.copy || ''}
    onPointerDownCapture={event => { down.current = event.button === 0 ? [event.clientX, event.clientY] : null; press.current = null; }}
    onPointerMoveCapture={event=>{const from=down.current;
      if((cutting || outlining) && from && Math.hypot(event.clientX-from[0],event.clientY-from[1])>5) down.current=null;
    }}
    onPointerUp={event => {
      const from = down.current, pressed = press.current;
      down.current = press.current = null;
      if (!still || brushing || !from || !pressed || Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 5) return;
      if(outlining) {
        const vertex=pressed.vertex;
        if(vertex==null || guide.anchors.includes(vertex)) return;
        const last=guide.anchors.at(-1), used=new Set(guide.segments.flat());
        used.delete(last);
        const segment=last==null ? [] : outlinePath(body,last,vertex,used);
        // A point the outline cannot reach along the surface starts a new outline there.
        if(last!=null && !segment.length) {
          setMarked({session,anchors:[vertex],segments:[]});
        } else {
          setMarked({session,anchors:[...guide.anchors,vertex],segments:last==null ? [] : [...guide.segments,segment]});
        }
        return;
      }
      if(cutting) {if(pressed.ring) live.current.toggleCut(pressed.ring); return;}
      const hit=hitAt(live.current.body,pressed.at,pressed.camera);
      // A click on a horn, tusk or ear picks that one copy for the piece tools.
      live.current.onPart(hit?.part ?? null,hit?.digit,hit ? pieceCopyAt(live.current.body,hit.face) : null);
    }}>
    <Viewport textureAssets={textureAssets} model={playing ? animatedModel : model} presentation="preview" previewMode="textured" clayLook
      restPose={!playing} sequenceIndex={playing ? sequenceIndex : -1} playing={playing && !!moving} idleCursor={cursor}
      time={clock.current.time} onTimeChange={onTimeChange}
      view="perspective" cameraMode="rotate" forgeGeometryPreview preferences={preferences}
      showGrid={false} showVertices={false} showSkeleton={false}
      grabFirst={still} frameRequest={frameRequest} editHandles={still ? editHandles : undefined}
      onStartPartDrag={still ? startDrag : undefined} onHoverParts={still ? hoverStage : undefined}
      onStageCamera={still && tool === 'Parts' ? cameraFeed.publish : undefined}/>
    {tools && <ModelMakerPieceTools feed={cameraFeed} body={body} piece={piece} preferences={preferences} {...pieceTools}/>}
  </div>;
}
