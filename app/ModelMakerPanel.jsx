import React from 'react';
import { Section } from './Fields.jsx';
import { PART_GROUPS, PIECE_MAP, groupParts, partGroup, partName } from '../src/model-maker-panel.js';

// The right panel's own pieces: the heading that leads to every part of a group, the folding
// sections, and the whole body's map of parts and pieces. The sliders themselves stay in ModelMaker.
const manual = (id, label) => ({ 'data-hotkey': 'model-maker:' + id, 'data-hotkey-manual': '', 'data-hotkey-label': label });

/**
 * Two lines: "Body › Leg: Thigh · Shin · Foot", each name a button that picks that part as a click
 * on the body does, then the part's own name (with what is passed as children beside it, such as
 * Mirror). On a single finger or toe the hand or foot leads back.
 */
export function PanelHeading({ part, digit, digitLabel, features, onPart, children }) {
  const group = partGroup(part), parts = groupParts(part, features);
  return <>
    {group && <nav className="model-maker-crumbs" aria-label="Parts">
      <button {...manual('go-body', 'Body')} onClick={() => onPart(null)}>Body</button>
      <span aria-hidden="true">›</span>
      <span>{group.name}:</span>
      {parts.map((id, index) => <React.Fragment key={id}>
        {index > 0 && <span aria-hidden="true">·</span>}
        <button {...manual('go-' + id, partName(id))} aria-pressed={id === part && !digit} onClick={() => onPart(id)}>{partName(id)}</button>
      </React.Fragment>)}
    </nav>}
    <div className="model-maker-heading">
      {digit && <>
        <button {...manual('back-' + part, partName(part))} onClick={() => onPart(part)}>{partName(part)}</button>
        <span aria-hidden="true">›</span>
      </>}
      <h3>{digit ? digitLabel : partName(part)}</h3>
      {children}
    </div>
  </>;
}

/** One folding section. Folded, its sliders are not built; the heading keeps a short note. */
export function PanelSection({ id, title, note, open, onToggle, children }) {
  return <Section title={title} note={note} open={open} className="inspector-section model-maker-section" data-section={id}
    onToggle={next => { if (next !== open) onToggle(next); }}>{open ? children : null}</Section>;
}

/** Every part, by group: a click picks it. */
export function PartsMap({ features, onPart }) {
  return PART_GROUPS.map(group => <div key={group.id} className="model-maker-where">
    <span>{group.name}:</span>
    {group.parts.filter(id => id !== 'face' || features.face).map(id =>
      <button key={id} {...manual('go-' + id, partName(id))} onClick={() => onPart(id)}>{partName(id)}</button>)}
  </div>);
}

/** Every piece and the parts it lives on: a click picks that part and opens the piece there. */
export function PiecesMap({ features, onPiece }) {
  return PIECE_MAP.map(piece => <div key={piece.id} className="model-maker-where">
    <span>{piece.title}:</span>
    {piece.parts.filter(id => id !== 'face' || features.face).map(id =>
      <button key={id} {...manual('where-' + piece.id + '-' + id, piece.title + ': ' + partName(id))} onClick={() => onPiece(id, piece.id)}>{partName(id)}</button>)}
  </div>);
}
