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
// squares, rings, a size handle at the tip), Mirror and Reset. The sliders stay the quick mirrored moves
// for all copies; these edit one piece (and its twin with Mirror; a piece on the middle has none).
// A drag previews once per frame and is one Undo step; the camera stays where it is.
const manual=(id,label)=>({'data-hotkey':'model-maker:'+id,'data-hotkey-manual':'','data-hotkey-label':label});
export const PIECE_TOOLS={
  Move:'Shows arrows on the picked piece. Drag an arrow or a square to move it.',
  Rotate:'Shows rings on the picked piece. Drag a ring to turn it about its base.',
  Size:"Shows a handle on the picked piece. Drag the handle away from the piece's base to make it bigger, toward the base to make it smaller.",
};
const mirrorTip='The same piece on the other side follows, mirrored.';
const resetTip="Takes back this piece's own move, turn and size. With Mirror on, the other side's too. The sliders stay.";
const ARROWS=['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'];
const project=(point,camera,width,height)=>{
  const p=new Vector3(...point).project(camera);
  return {x:(p.x+1)*width/2,y:(1-p.y)*height/2,visible:p.z>=-1&&p.z<=1};
};

// Size goes by the distance from the piece's base on screen, along the handle's line: away from the
// base is bigger and toward it smaller, whichever way the piece points and on either side. Past the
// base it stays at its least instead of flipping; a press right at the base still has room to work.
const SIZE_LEAST=.1,SIZE_PRESS=8;

/** The chosen tool's handles on screen: Move's arrows and squares, or Size's handle at the piece's tip. */
export function pieceToolHandles({body,piece,tool,camera,width,height,appearance}) {
  const at=piecePivot(body,piece);
  if(!(at&&camera&&width&&height))return {at,centre:null,handles:[],grip:null};
  const centre=project(at,camera,width,height);
  const handles=tool==='Move'?movementAxisHandles({world:new Vector3(...at),x:centre.x,y:centre.y,visible:centre.visible},camera,width,height,body.height/2,'world','move',appearance):[];
  // Size: one handle at the piece's tip, kept clear of its base on screen.
  let grip=null;
  if(tool==='Size'){
    const end=project(pieceTip(body,piece),camera,width,height);
    const dx=end.x-centre.x,dy=end.y-centre.y,length=Math.hypot(dx,dy),reach=Math.max(36,length);
    grip=length>1?{x:centre.x+dx/length*reach,y:centre.y+dy/length*reach}:{x:centre.x+reach,y:centre.y-reach};
  }
  return {at,centre,handles,grip};
}
/** A size drag's ruler: the line from the base through the handle, and how far along it the press was. */
export function sizeRuler(base,grip,press) {
  const dx=grip.x-base.x,dy=grip.y-base.y,length=Math.hypot(dx,dy)||1,ux=dx/length,uy=dy/length;
  return {base:{x:base.x,y:base.y},ux,uy,from:Math.max(SIZE_PRESS,(press.x-base.x)*ux+(press.y-base.y)*uy)};
}
/** How much bigger: the pointer's distance from the base along the ruler over the press's. */
export function sizeFactor(ruler,pointer) {
  return Math.max(SIZE_LEAST,((pointer.x-ruler.base.x)*ruler.ux+(pointer.y-ruler.base.y)*ruler.uy)/ruler.from);
}
/** The recipe a Move or Size drag gives with the pointer at `pointer` (stage pixels). */
export function pieceDragRecipe(drag,pointer,{piece,mirror,scale,shift=false}) {
  const edit=drag.move?movedPieceEdit(drag.start.edit,gizmoMoveTranslation(drag.gesture,pointer.x-drag.x,pointer.y-drag.y,shift),scale)
    :sizedPieceEdit(drag.start.edit,sizeFactor(drag.ruler,pointer));
  return setPieceEdit(drag.start.recipe,piece,edit,mirror);
}

/** Something the Viewport reports the camera through, read by the tools without re-rendering the stage. */
export function createCameraFeed() {
  let last=null;const listeners=new Set();
  return {publish(view){last=view;for(const listener of listeners)listener();},get:()=>last,
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);}};
}

/**
 * Where the stage's Test mouth button goes: just beside the lip line on screen (its right end, or its
 * left end when the right has no room), or null when the mouth is off the stage or behind the camera.
 */
export function mouthTestPlace(line,camera,width,height) {
  if(!(line?.length&&camera&&width&&height))return null;
  const points=line.map(point=>project(point,camera,width,height));
  if(!points.every(point=>point.visible))return null;
  const y=points.reduce((sum,point)=>sum+point.y,0)/points.length,right=Math.max(...points.map(point=>point.x)),left=Math.min(...points.map(point=>point.x));
  if(y<0||y>height||right<0||left>width)return null;
  return right+96<=width?{x:right+10,y,side:'right'}:{x:left-10,y,side:'left'};
}

/** Test mouth on the stage, beside the mouth: the same switch as the Mouth section's button. */
export function StageMouthTest({feed,line,testing,onTest,tip}) {
  const view=useSyncExternalStore(feed.subscribe,feed.get,feed.get),{camera,width,height}=view||{};
  const place=mouthTestPlace(line,camera,width,height);
  if(!place)return null;
  // Its own press and release: the stage underneath must not pick a part or turn the view.
  const own=event=>event.stopPropagation();
  return <button type="button" className="model-maker-mouth-test" data-side={place.side} aria-pressed={!!testing} title={tip}
    style={{left:place.x+'px',top:place.y+'px'}} onPointerDown={own} onPointerUp={own} onClick={onTest}>Test mouth</button>;
}

export default function ModelMakerPieceTools({feed,body,recipe,piece,tool,setTool,mirror,setMirror,draft,commit,preferences}) {
  const view=useSyncExternalStore(feed.subscribe,feed.get,feed.get),{camera,width,height}=view||{};
  const scale=recipe.scale,appearance=viewportAppearanceOptions(preferences).controllers;
  const {at,centre,handles,grip}=pieceToolHandles({body,piece,tool,camera,width,height,appearance});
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
  const shown=!!(at&&camera&&width&&height);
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
      drag.current={size:true,box,x,y,start:begin(),ruler:sizeRuler(centre,grip,{x,y})};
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
    d.next=pieceDragRecipe(d,d.pointer,{piece,mirror,scale,shift:d.keys.shiftKey});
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
