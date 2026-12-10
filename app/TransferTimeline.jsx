import React, { useEffect, useRef } from 'react';
import { createFrameCoalescer } from './viewport-performance.js';
import { useMousePressLost, useWindowKeyClaim } from './Hotkeys.jsx';
import { restoredClip, trimmedClip } from '../src/transfer-window.js';

const DELAY_MAX = 2000, EDGE = 6, FIX_WIDTH = 250, FIX_MIN = 50;
const rulerStep = length => [100, 250, 500, 1000, 2000, 5000, 10000].find(step => length / step <= 8) || 20000;

/**
 * Transfer's clip timeline under the stage: the time, a ruler to scrub, the body animation
 * lane (its loops drawn as repeats) and one lane per clip group (src/transfer-window.js clipLanes):
 * a part's chained clips get lanes of their own under the first ones. A clip dragged sideways changes
 * Delay; dragging either edge trims it (the kept part stays where it is) and a double-click on an
 * edge puts that end back; Ease ramps sit at its ends; moment fixes are diamonds. A chained clip's
 * lane has a small x that removes it. The selected part's (`fixKey`) moment fixes also show how long
 * they last: a band `width` ms either side, whose edges drag like a clip's (both ends move together,
 * `onFixWidth(fix, width, live)`) and a double-click puts back. In Tune the body lane also carries the
 * selected own part's range (`bodyLane.range` {from, to, looping}): outside it the part's slider changes
 * do not count. Its two edges drag on their own (`onRange([from, to], live)`), a double-click puts that
 * end back, and Ease ramps show where it fades. Pointer events only record; the work runs once per display frame
 * (docs/ARCHITECTURE.md "Only do work someone can see"). Times are result ms, 0..length.
 * `dimmed`: the result view shows another animation; any press on the timeline first calls `onUse`
 * (which brings the view back to the new animation) and then works as usual.
 */
export default function TransferTimeline({ length, time, onSeek, bodyLane, lanes, selectedLanes = [], onLaneSelect, onLaneChange, onLaneRemove, onFixSelect, onFixDelete, onFixWidth, onRange, fixKey = null, limitClips = false, readout, dimmed = false, onUse }) {
  const track = useRef(null), drag = useRef(null), apply = useRef(null), frame = useRef(null);
  frame.current ||= createFrameCoalescer(() => apply.current());
  useEffect(() => () => frame.current.cancel(), []);
  const span = Math.max(1, length), pct = t => `${Math.max(0, Math.min(100, t / span * 100))}%`, widthPct = (a, b) => `${Math.max(0, (Math.min(b, span) - Math.max(a, 0)) / span * 100)}%`;
  const timeAt = (clientX, box) => Math.max(0, Math.min(span, (clientX - box.left) / Math.max(1, box.width) * span));
  const cancel = () => { const d = drag.current; drag.current = null; frame.current.cancel(); if (d?.lane) onLaneChange(d.lane, null, false); if (d?.fix) onFixWidth(d.fix, null, false); if (d?.range) onRange(null, false); };
  useWindowKeyClaim(({ event }) => { if (event.key !== 'Escape' || !drag.current) return false; cancel(); return true; }, 0);
  useMousePressLost(() => { if (drag.current) cancel(); });

  // Scrub: the ruler and the empty lane space.
  const seekDown = event => {
    if (event.button !== 0) return;
    const box = track.current.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { seek: true, box, x: event.clientX }; frame.current.schedule();
  };
  // A clip: the body moves it (Delay), either edge trims it.
  const edgeAt = (event, clip) => event.clientX - clip.left <= EDGE ? 'left' : clip.right - event.clientX <= EDGE ? 'right' : null;
  const clipDown = (event, lane) => {
    if (event.button !== 0 || !lane.editable) return;
    event.stopPropagation();
    const box = track.current.getBoundingClientRect(), clip = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { lane, box, origin: event.clientX, x: event.clientX, edge: edgeAt(event, clip), start: lane.start, value: null };
    onLaneSelect(lane);
  };
  // A moment fix's band edge: both ends move together, so the fix stays centred on its moment.
  const fixEdgeDown = (event, fix, side) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { fix, side, box: track.current.getBoundingClientRect(), origin: event.clientX, x: event.clientX, width: fix.width > 0 ? fix.width : FIX_WIDTH, value: null };
  };
  // The selected part's range (Tune): each edge moves on its own, like a clip's trim.
  const rangeEdgeDown = (event, range, side) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { range: [range.from, range.to], side, box: track.current.getBoundingClientRect(), origin: event.clientX, x: event.clientX, value: null };
  };
  const clipDoubleClick = (event, lane) => {
    const edge = edgeAt(event, event.currentTarget.getBoundingClientRect());
    if (!edge || !lane.editable) return;
    onLaneChange(lane, restoredClip(lane, edge), false);
  };
  function move(event) {
    const d = drag.current;
    if (!d) return;
    d.x = event.clientX; frame.current.schedule();
  }
  function applyMove() {
    const d = drag.current;
    if (!d) return;
    if (d.seek) { onSeek(timeAt(d.x, d.box)); return; }
    if (d.fix) {
      const grow = (d.x - d.origin) / Math.max(1, d.box.width) * span * (d.side === 'right' ? 1 : -1);
      d.value = Math.round(Math.max(FIX_MIN, Math.min(span, d.width + grow)) / 10) * 10;
      onFixWidth(d.fix, d.value, true);
      return;
    }
    if (d.range) {
      const moved = (d.x - d.origin) / Math.max(1, d.box.width) * span, [from, to] = d.range, snap = t => Math.round(t / 10) * 10;
      d.value = d.side === 'left' ? [Math.max(0, Math.min(to - FIX_MIN, snap(from + moved))), to] : [from, Math.min(span, Math.max(from + FIX_MIN, snap(to + moved)))];
      onRange(d.value, true);
      return;
    }
    const dt = (d.x - d.origin) / Math.max(1, d.box.width) * span;
    d.value = d.edge
      ? trimmedClip(d.lane, d.edge, dt)
      : { start: Math.round(Math.max(0, Math.min(limitClips ? span : Math.max(DELAY_MAX, span), d.start + dt)) / 10) * 10 };
    if (limitClips && d.value.start != null) d.value.start = Math.min(span,d.value.start);
    onLaneChange(d.lane, d.value, true);
  }
  apply.current = applyMove;
  const up = () => {
    frame.current.flush();
    const d = drag.current; drag.current = null;
    if (d?.lane) onLaneChange(d.lane, d.value, false);
    if (d?.fix) onFixWidth(d.fix, d.value, false);
    if (d?.range) onRange(d.value, false);
  };
  const ticks = [];
  // No tick crammed against the right end, where its number would be cut.
  for (let t = 0, step = rulerStep(span); t <= span - step * 0.35; t += step) ticks.push(t);
  const laneRow = (lane, body) => {
    const selected = !body && selectedLanes.includes(lane.id);
    // Keyed by its parts, not by Delay and Speed, so a drag keeps the same element (and its pointer capture).
    return <div key={lane.keys ? `${lane.index || 0}:${lane.keys.join(',')}` : lane.id} className={'xt-lane' + (body ? ' xt-body' : '') + (selected ? ' selected' : '') + (lane.index > 0 ? ' xt-chained' : '')} data-lane={lane.id} data-clip-index={body ? undefined : lane.index || 0}>
      <button type="button" className="xt-label" title={lane.title} disabled={body} onClick={() => onLaneSelect(lane)}><span translate="no">{lane.label}</span>{lane.parts && <small>{lane.parts}</small>}</button>
      <div className="xt-cells" onPointerDown={seekDown} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {lane.blocks.map((block, i) => {
          const first = i === 0 && !body, ease = first && !lane.looping && lane.blend > 0 ? `${Math.min(45, lane.blend / Math.max(1, block.to - block.from) * 100)}%` : null;
          const cutLeft = first && lane.clip?.[0] > 0, cutRight = first && lane.clip && lane.clip[1] < lane.full;
          return <div key={i} className={'xt-clip' + (first ? ' xt-main' : ' xt-repeat') + (cutLeft ? ' xt-cut-left' : '') + (cutRight ? ' xt-cut-right' : '')} data-clip={first ? lane.id : undefined} style={{ left: pct(block.from), width: widthPct(block.from, block.to) }}
            title={first ? 'Drag to change when it starts (Delay); drag an edge to trim it. Double-click an edge to put that end back.' : undefined} onPointerDown={first ? event => clipDown(event, lane) : undefined} onPointerMove={first ? move : undefined} onPointerUp={first ? up : undefined} onPointerCancel={first ? up : undefined} onDoubleClick={first ? event => clipDoubleClick(event, lane) : undefined}>
            {ease && <><i className="xt-ease xt-ease-in" style={{ width: ease }}/><i className="xt-ease xt-ease-out" style={{ width: ease }}/></>}
            {first && lane.editable && <><i className="xt-edge xt-edge-left"/><i className="xt-edge xt-edge-right"/></>}
          </div>;
        })}
        <i className="xt-cursor" style={{ left: pct(time) }}/>
        {body && onRange && lane.range && (() => {
          const { from, to, looping } = lane.range, cut = from > 0 || to < span, fade = `${Math.min(50, Math.min(250, (to - from) / 2) / Math.max(1, to - from) * 100)}%`;
          const edge = side => <i className={'xt-edge xt-edge-' + side} data-range-edge={side} title="Drag to choose when this part's changes apply. Double-click puts this end back."
            onPointerDown={event => rangeEdgeDown(event, lane.range, side)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={event => { event.stopPropagation(); onRange(side === 'left' ? [0, to] : [from, span], false); }}/>;
          return <div className={'xt-range' + (cut ? ' xt-range-cut' : '')} data-range={`${Math.round(from)}:${Math.round(to)}`} style={{ left: pct(from), width: widthPct(from, to) }}>
            {cut && (from > 0 || looping) && <i className="xt-ease xt-ease-in" style={{ width: fade }}/>}
            {cut && (to < span || looping) && <i className="xt-ease xt-ease-out" style={{ width: fade }}/>}
            {edge('left')}{edge('right')}
          </div>;
        })()}
        {onFixWidth && (lane.fixes || []).filter(fix => fix.key === fixKey).map(fix => {
          const width = fix.width > 0 ? fix.width : FIX_WIDTH, edge = side => <i className={'xt-edge xt-edge-' + side} data-fix-edge={side} title="Drag to make this moment fix last longer or shorter. Double-click puts it back."
            onPointerDown={event => fixEdgeDown(event, fix, side)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={event => { event.stopPropagation(); onFixWidth(fix, FIX_WIDTH, false); }}/>;
          return <div key={'span' + fix.key + fix.index} className="xt-fix-span" data-fix-span={`${fix.key}:${fix.index}`} style={{ left: pct(fix.time - width), width: widthPct(fix.time - width, fix.time + width) }}>{edge('left')}{edge('right')}</div>;
        })}
        {(lane.fixes || []).map(fix => <button type="button" key={fix.key + fix.index} className="xt-fix" data-fix={`${fix.key}:${fix.index}`} style={{ left: pct(fix.time) }} title="A moment fix. Click to go there; Delete removes it." onPointerDown={event => event.stopPropagation()} onClick={() => onFixSelect(fix)} onKeyDown={event => { if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onFixDelete(fix); } }}/>)}
      </div>
      {!body && lane.index > 0 ? <span className="xt-gap"><button type="button" className="xt-remove" aria-label="Remove this clip" title="Remove this clip" onClick={() => onLaneRemove?.(lane)}>×</button></span> : <span className="xt-gap"/>}
    </div>;
  };
  return <div className={'xt-timeline' + (dimmed ? ' xt-dimmed' : '')} role="group" aria-label="Clip timeline" aria-disabled={dimmed || undefined} onPointerDownCapture={() => { if (dimmed) onUse?.(); }}>
    <div className="xt-head">
      <span className="xt-readout" title="Time in the new animation.">{readout}</span>
      <div ref={track} className="xt-ruler" role="slider" aria-label="Time" aria-valuemin={0} aria-valuemax={Math.round(span)} aria-valuenow={Math.round(time)} title="Time in the new animation. Click or drag to go there." onPointerDown={seekDown} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {ticks.map(t => <span key={t} style={{ left: pct(t) }}>{t ? `${(t / 1000).toFixed(t % 1000 ? 2 : 1)}` : '0'}</span>)}
        <i className="xt-head-cursor" style={{ left: pct(time) }}/>
      </div>
      <span className="xt-gap"/>
    </div>
    <div className="xt-lanes">
      {bodyLane && laneRow(bodyLane, true)}
      {lanes.map(lane => laneRow(lane, false))}
    </div>
  </div>;
}
