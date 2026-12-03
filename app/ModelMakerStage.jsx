import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { bodyToModel } from '../src/model-maker-commit.js';
import { bodyHandles, handleDragValue, partOutline, pickBodyPart, startHandleDrag } from '../src/model-maker-handles.js';
import { pickEditHandle } from './viewport-edit-handles.js';
import { normalDragTranslation } from './viewport-math.js';
import Viewport from './Viewport.jsx';

const GOLD = '#ffd166', PALE = '#f6f1e9';

/** The body part under a point of the stage, through the stage's own camera. */
function partAt(body, { x, y, width, height }, camera) {
  const near = new Vector3(2*x/width - 1, 1 - 2*y/height, -1).unproject(camera);
  const direction = new Vector3(2*x/width - 1, 1 - 2*y/height, 1).unproject(camera).sub(near).normalize();
  return pickBodyPart(body, near.toArray(), direction.toArray());
}

export default function ModelMakerStage({ play, playing: moving, animatedModel, sequenceIndex, body, recipe, height, part, onPart, fit, preview, commit, preferences }) {
  // The model, materials and rig belong to this stage for its entire lifetime.
  // Subsequent renders give the existing Viewport a new geoset buffer view.
  const [base] = useState(() => bodyToModel(body, {version: preferences.newModelVersion}));
  const model = useMemo(() => ({
    ...base,
    Geosets: [{ ...base.Geosets[0], Vertices: body.positions, Normals: body.normals,
      Faces: body.faces, VertexGroup: body.vertexGroup, TVertices: [body.uvs] }],
  }), [base, body]);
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
  const cursor = dragging ? 'grabbing' : hover?.handle ? 'grab' : 'default';
  const live = useRef(null), press = useRef(null);
  live.current = { body, recipe, height, part, onPart, preview, commit };
  const handles = useMemo(() => bodyHandles(body, part || 'body'), [body, part]);
  const editHandles = useMemo(() => {
    const outline = (name, color, dashed) => partOutline(body, name).map(points => ({ points, color, dashed }));
    return {
      points: handles.map(({ key, label, position }) => ({ id: key, position, color: GOLD,
        label: dragging === key || !dragging && hover?.handle === key ? label : '' })),
      lines: [...(part ? outline(part, GOLD, false) : []),
        ...(hover?.part && hover.part !== part && !dragging ? outline(hover.part, PALE, true) : [])],
    };
  }, [body, handles, part, hover, dragging]);
  const pickHandle = (at, camera) => {
    const { body, part } = live.current;
    return pickEditHandle({ points: bodyHandles(body, part || 'body') }, { end: at, camera });
  };
  // A press on a handle drags it. A press anywhere else stays the camera's; if it ends where it
  // began it was a click, which picks the part under it (or none).
  const startDrag = useCallback(({ start, camera }) => {
    const picked = pickHandle(start, camera);
    press.current = picked ? null : { at: start, camera };
    if (!picked) return null;
    const drag = startHandleDrag(live.current.recipe, live.current.body, picked.key, live.current.height);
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
    const handle = event ? pickHandle(event.end, event.camera)?.key ?? null : null;
    const over = event && !handle ? partAt(live.current.body, event.end, event.camera) : null;
    setHover(previous => previous?.handle === handle && previous?.part === over ? previous : handle || over ? { handle, part: over } : null);
  }, []);
  const down = useRef(null);
  const frameRequest = useMemo(() => fit ? { selection: false } : undefined, [fit]);
  return <div className="model-maker-stage" data-part={part || 'body'} data-hover={hover?.part || hover?.handle || ''}
    onPointerDownCapture={event => { down.current = event.button === 0 ? [event.clientX, event.clientY] : null; press.current = null; }}
    onPointerUp={event => {
      const from = down.current, pressed = press.current;
      down.current = press.current = null;
      if (play || !from || !pressed || Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 5) return;
      live.current.onPart(partAt(live.current.body, pressed.at, pressed.camera));
    }}>
    <Viewport model={playing ? animatedModel : model} presentation="preview" previewMode="textured" clayLook
      restPose={!playing} sequenceIndex={playing ? sequenceIndex : -1} playing={playing && !!moving} idleCursor={cursor}
      time={clock.current.time} onTimeChange={onTimeChange}
      view="perspective" cameraMode="rotate" forgeGeometryPreview preferences={preferences}
      showGrid={false} showVertices={false} showSkeleton={false}
      grabFirst={!play} frameRequest={frameRequest} editHandles={play ? undefined : editHandles}
      onStartPartDrag={play ? undefined : startDrag} onHoverParts={play ? undefined : hoverStage}/>
  </div>;
}
