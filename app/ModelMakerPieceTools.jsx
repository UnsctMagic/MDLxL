import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Vector3} from 'three';
import {useMousePressLost,useWindowKeyClaim} from './Hotkeys.jsx';
import {holdGestureKey} from './gesture-keys.js';
import {drawMovementGizmo,gizmoMoveTranslation,movementAxisHandles,movementFreeScaleValues,pickMovementHandle} from './movement-overlay.js';
import {useStageRotate} from './StageRotate.jsx';
import {createFrameCoalescer} from './viewport-performance.js';
import {dragKeys} from '../src/modifier-bindings.js';
import {viewportAppearanceOptions} from '../src/preferences.js';
import {movedPieceEdit,pieceEdit,piecePivot,pieceTip,setPieceEdit,sizedPieceEdit,turnedPieceEdit,twinCopy} from '../src/model-maker-piece-edit.js';

// The picked piece's own tools (a horn, a finger or toe, a claw, the tail, a spike...), in the
// stage's top-right corner: Move, Rotate and Size with the main editor's handles (arrows and
// squares, rings, a free-size handle), Mirror and Reset. The sliders stay the quick mirrored moves
// for all copies; these edit one piece (and its twin with Mirror; a piece on the middle has none).
// A drag previews once per frame and is one Undo step; the camera stays where it is.
const manual=(id,label)=>({'data-hotkey':'model-maker:'+id,'data-hotkey-manual':'','data-hotkey-label':label});
export const PIECE_TOOLS={
  Move:'Shows arrows on the picked piece. Drag an arrow or a square to move it.',
  Rotate:'Shows rings on the picked piece. Drag a ring to turn it about its base.',
  Size:'Shows a handle on the picked piece. Drag it right or up to make the piece bigger, left or down to make it smaller.',
};
const mirrorTip='The same piece on the other side follows, mirrored.';
const resetTip="Takes back this piece's own move, turn and size. With Mirror on, the other side's too. The sliders stay.";
const ARROWS=['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'];
const project=(point,camera,width,height)=>{
  const p=new Vector3(...point).project(camera);
  return {x:(p.x+1)*width/2,y:(1-p.y)*height/2,visible:p.z>=-1&&p.z<=1};
};

/** Something the Viewport reports the camera through, read by the tools without re-rendering the stage. */
export function createCameraFeed() {
  let last=null;const listeners=new Set();
  return {publish(view){last=view;for(const listener of listeners)listener();},get:()=>last,
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);}};
}

export default function ModelMakerPieceTools({feed,body,recipe,piece,tool,setTool,mirror,setMirror,draft,commit,preferences}) {
  const view=useSyncExternalStore(feed.subscribe,feed.get,feed.get),{camera,width,height}=view||{};
  const at=piecePivot(body,piece),scale=recipe.scale;
  const drag=useRef(null),frame=useRef(null),follow=useRef(null),canvas=useRef(null),[active,setActive]=useState(null),[hover,setHover]=useState(null);
  // A drag starts from the saved recipe and this copy's saved edit, and adds the gesture to them.
  const begin=()=>({recipe,edit:pieceEdit(recipe,piece)});
  const write=(start,edit)=>setPieceEdit(start.recipe,piece,edit,mirror);
  frame.current||=createFrameCoalescer(()=>follow.current?.());
  useEffect(()=>()=>frame.current.cancel(),[]);
  // A turn is the rotate rings' own drag: they end or cancel it themselves.
  useWindowKeyClaim(({event})=>{if(event.key!=='Escape'||!drag.current?.box)return false;abort();return true;},0);
  useWindowKeyClaim(detail=>holdGestureKey(detail,null,()=>!!drag.current),0);
  useMousePressLost(()=>{if(drag.current?.box)abort();});
  // Another copy or tool ends a drag that was going on.
  useEffect(()=>()=>{if(drag.current){frame.current.cancel();drag.current=null;draft(null);}},[piece,tool]);
  const rings=useStageRotate({editor:'vertices',at:tool==='Rotate'?at:null,camera,width,height,preferences,
    onBegin(){drag.current={turn:true,start:begin()};},
    onTurn(axis,degrees){const d=drag.current;if(d?.turn){d.next=write(d.start,turnedPieceEdit(d.start.edit,axis,degrees));draft(d.next);}},
    onEnd(){const d=drag.current;drag.current=null;if(d?.next)commit(d.next);else draft(null);},
    onCancel(){drag.current=null;draft(null);}});
  const appearance=viewportAppearanceOptions(preferences).controllers;
  const shown=!!(at&&camera&&width&&height);
  const centre=shown?project(at,camera,width,height):null;
  let handles=[];
  if(tool==='Move'&&shown){
    handles=movementAxisHandles({world:new Vector3(...at),x:centre.x,y:centre.y,visible:centre.visible},camera,width,height,body.height/2,'world','move',appearance);
  }
  // Size: one handle at the piece's tip, kept clear of its base on screen.
  let grip=null;
  if(tool==='Size'&&shown){
    const end=project(pieceTip(body,piece),camera,width,height);
    const dx=end.x-centre.x,dy=end.y-centre.y,length=Math.hypot(dx,dy),reach=Math.max(36,length);
    grip=(length>1?{x:centre.x+dx/length*reach,y:centre.y+dy/length*reach}:{x:centre.x+reach,y:centre.y-reach});
  }
  function draw() {
    const element=canvas.current;if(!element||!(width>0&&height>0))return;
    const ratio=window.devicePixelRatio||1,w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(element.width!==w||element.height!==h){element.width=w;element.height=h;}
    const context=element.getContext('2d');context.clearRect(0,0,element.width,element.height);
    drawMovementGizmo(context,handles,ratio,active||hover,appearance);
    // The size readout, in the same place and look as the turn's degree readout.
    const d=drag.current;
    if(d?.size&&d.pointer){
      context.save();context.scale(ratio,ratio);
      const text=Math.round(pieceEdit(d.next||d.start.recipe,piece).size*100)+'%';
      const x=Math.max(6,Math.min(width-140,d.pointer.x+16)),y=Math.max(22,Math.min(height-8,d.pointer.y+28));
      context.font='bold 15px Tahoma, sans-serif';context.textAlign='left';context.lineWidth=4;context.strokeStyle='#162137';context.strokeText(text,x,y);context.fillStyle='#fff64a';context.fillText(text,x,y);
      context.restore();
    }
  }
  useLayoutEffect(draw);
  const local=(event,box)=>({x:(event.clientX-box.left)*width/(box.width||width),y:(event.clientY-box.top)*height/(box.height||height)});
  function start(event,kind,own) {
    event.preventDefault();event.stopPropagation();
    const box=event.currentTarget.ownerSVGElement.getBoundingClientRect(),{x,y}=local(event,box);
    event.currentTarget.setPointerCapture(event.pointerId);event.currentTarget.focus();
    if(kind==='move'){
      const handle=pickMovementHandle(handles,x,y,'move',12)||own;
      drag.current={move:true,handle,handles,box,x,y,start:begin(),gesture:{handle,origin:new Vector3(...at),camera:camera.clone(),width,height}};
      setActive(handle.axis);
    } else {
      drag.current={size:true,box,x,y,start:begin()};
      setActive('size');
    }
  }
  function move(event) {
    const d=drag.current;if(!d||!d.box)return;
    d.pointer=local(event,d.box);d.keys=dragKeys(event,'move',preferences);
    frame.current.schedule();
  }
  function applyMove() {
    const d=drag.current;if(!d?.pointer)return;
    const dx=d.pointer.x-d.x,dy=d.pointer.y-d.y;
    if(d.move)d.next=write(d.start,movedPieceEdit(d.start.edit,gizmoMoveTranslation(d.gesture,dx,dy,d.keys.shiftKey),scale));
    else d.next=write(d.start,sizedPieceEdit(d.start.edit,movementFreeScaleValues(dx,dy)[0]));
    draft(d.next);
  }
  follow.current=applyMove;
  function end(){frame.current.flush();const d=drag.current;if(!d?.box)return;drag.current=null;setActive(null);if(d.next)commit(d.next);else draft(null);}
  function abort(){frame.current.cancel();const d=drag.current;if(!d?.box)return;drag.current=null;setActive(null);draft(null);}
  // Arrow keys on a focused handle: ten screen pixels along an arrow (a square's first axis left and
  // right, its second up and down), or a small step of size. Each press is one Undo step.
  function nudge(event,handle) {
    if(!ARROWS.includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const sign=['ArrowRight','ArrowUp'].includes(event.key)?1:-1,from=begin();
    if(!handle){commit(write(from,sizedPieceEdit(from.edit,movementFreeScaleValues(5*sign,0)[0])));return;}
    const axis=handle.plane?handle.plane.toUpperCase()[['ArrowRight','ArrowLeft'].includes(event.key)?0:1]:handle.axis,delta=[0,0,0];
    delta['XYZ'.indexOf(axis)]=sign*10*handle.unitsPerPixel;
    commit(write(from,movedPieceEdit(from.edit,delta,scale)));
  }
  const twin=twinCopy(piece),edited=!!(recipe.pieces?.[piece]||mirror&&twin&&recipe.pieces?.[twin]);
  const events={onPointerMove:move,onPointerUp:end,onPointerCancel:abort};
  // The handles follow the piece as it moves; their invisible targets stay the ones the drag started
  // on, so the pressed one is never taken away under the pointer.
  const targets=(drag.current?.handles||handles).map(handle=><g key={handle.axis} className="model-maker-piece-handle" role="slider" tabIndex={0} aria-label={'Move '+handle.axis} data-axis={handle.axis}
    onPointerDown={event=>start(event,'move',handle)} {...events} onKeyDown={event=>nudge(event,handle)}
    onPointerEnter={()=>setHover(handle.axis)} onPointerLeave={()=>setHover(axis=>axis===handle.axis?null:axis)}>
    {handle.plane?<polygon points={handle.polygon.map(p=>p.x+','+p.y).join(' ')}/>:<line x1={handle.startX} y1={handle.startY} x2={handle.x} y2={handle.y}/>}
    <title>Drag to move</title>
  </g>);
  return <>
    <div className="model-maker-piece-tools" role="toolbar" aria-label="Piece tools" data-piece={piece}>
      {Object.entries(PIECE_TOOLS).map(([name,tip])=><button key={name} {...manual('piece-'+name.toLowerCase(),name)} aria-pressed={tool===name}
        title={tip} onClick={()=>setTool(name)}>{name}</button>)}
      <label title={mirrorTip}><input type="checkbox" {...manual('piece-mirror','Mirror')} checked={mirror} disabled={!twin}
        onChange={event=>setMirror(event.target.checked)}/>Mirror</label>
      <button {...manual('piece-reset','Reset')} title={resetTip} disabled={!edited}
        onClick={()=>commit(setPieceEdit(recipe,piece,null,mirror))}>Reset</button>
    </div>
    {shown&&tool==='Rotate'&&rings.canvas}
    {shown&&tool!=='Rotate'&&<canvas className="model-maker-piece-gizmo" aria-hidden="true" data-active-handle={active||hover||''} ref={canvas}/>}
    {shown&&<svg className="model-maker-piece-gizmo" viewBox={'0 0 '+width+' '+height} aria-label="Piece handles">
      {tool==='Rotate'&&rings.targets}
      {targets}
      {grip&&<g className="model-maker-piece-size" role="slider" tabIndex={0} aria-label="Size" aria-valuenow={Math.round(pieceEdit(recipe,piece).size*100)}
        onPointerDown={event=>start(event,'size')} {...events} onKeyDown={event=>nudge(event,null)}>
        <line x1={centre.x} y1={centre.y} x2={grip.x} y2={grip.y}/><circle cx={grip.x} cy={grip.y} r="7"/><circle className="model-maker-piece-grab" cx={grip.x} cy={grip.y} r="16"/>
        <title>Drag to resize</title>
      </g>}
    </svg>}
  </>;
}
