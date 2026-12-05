// A horn, tusk or ear copy's own edit, on top of the mirrored placement sliders (Raise, Apart,
// Turn, Tilt, Horn place): a move, a turn and a size about the copy's base, where it is sunk into
// the skin. The sliders still move every copy on both sides; an edit moves one copy (and, with the
// stage's Mirror on, its twin on the other side, mirrored). A recipe without edits builds the very
// same body as before.
//
// An edit is { move:[x,y,z] in body units before Scale, turn:[x,y,z,w] a world turn, size }.
// Copies are named by piece and side: earL, hornL, horn2L, horn3L, tuskL, tusk2L, tusk3L and R.

export const PIECE_KEYS = ['ear','horn','horn2','horn3','tusk','tusk2','tusk3'];
export const PIECE_COPY_IDS = PIECE_KEYS.flatMap(key => ['L','R'].map(side => key+side));
const IDENTITY = { move:[0,0,0], turn:[0,0,0,1], size:1 };
const SIZE = [.05, 20];

/** The other side's copy of the same piece. */
export const twinCopy = id => id.slice(0,-1)+(id.endsWith('L') ? 'R' : 'L');

/** A copy's rings, its base first and its tip last; null when the body has no such copy. */
export function pieceCopyRows(rings, id) {
  const key=id.slice(0,-1), side=id.slice(-1);
  if (key==='ear') {
    const ear=rings['ear'+side];
    return ear ? [ear.slice(0,3),...(rings['earMid'+side] ? [rings['earMid'+side]] : []),[ear[3]]] : null;
  }
  if (!rings[key+'Tip'+side]) return null;
  const rows=[];
  for (let i=0; rings[key+i+side]; i++) rows.push(rings[key+i+side]);
  rows.push(rings[key+'Tip'+side]);
  return rows;
}

/** The copies a body has. */
export function bodyPieceCopies(body) {
  return PIECE_COPY_IDS.filter(id => pieceCopyRows(body.rings,id));
}

const owners = new WeakMap();
/** The copy a face of the (refined) body belongs to, or null. */
export function pieceCopyAt(body, face) {
  if (face == null || !body?.rings) return null;
  let owner=owners.get(body.rings);
  if (!owner) {
    owner=new Map();
    for (const id of PIECE_COPY_IDS) for (const row of pieceCopyRows(body.rings,id) || []) for (const v of row) owner.set(v,id);
    owners.set(body.rings,owner);
  }
  // A point added by Polygons lies between two points of the same piece.
  let v=body.faces[3*face];
  const cage=body.cageVertices ?? body.counts?.vertices ?? Infinity;
  while (v>=cage && body.parents) v=body.parents[2*v];
  return owner.get(v) ?? null;
}

const centroid = (positions, row) => [0,1,2].map(k => row.reduce((sum,v) => sum+positions[3*v+k],0)/row.length);

/** Where a copy's base is now: the middle of its first ring. Its turn and size go about this point. */
export function piecePivot(body, id) {
  const rows=pieceCopyRows(body.rings,id);
  return rows ? centroid(body.positions,rows[0]) : null;
}

function rotate(q, v) {
  const [x,y,z,w]=q, [a,b,c]=v;
  // v + 2w(q × v) + 2 q × (q × v)
  const tx=2*(y*c-z*b), ty=2*(z*a-x*c), tz=2*(x*b-y*a);
  return [a+w*tx+(y*tz-z*ty), b+w*ty+(z*tx-x*tz), c+w*tz+(x*ty-y*tx)];
}
function multiply(a, b) {
  const [ax,ay,az,aw]=a, [bx,by,bz,bw]=b;
  return [aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz];
}
function unitQuaternion(q) {
  const length=Math.hypot(...q);
  if (!(length>1e-9)) return [0,0,0,1];
  const sign=q[3]<0 ? -1 : 1;
  return q.map(n => sign*n/length);
}
const isIdentity = edit => edit.size===1 && edit.move.every(n => n===0) && edit.turn.slice(0,3).every(n => Math.abs(n)<1e-12);

/** A clean edit, or null when it changes nothing. */
export function normalizePieceEdit(input) {
  if (!input || typeof input!=='object') return null;
  const move=Array.isArray(input.move) && input.move.length===3 && input.move.every(Number.isFinite) ? input.move.map(Number) : [0,0,0];
  const turn=Array.isArray(input.turn) && input.turn.length===4 && input.turn.every(Number.isFinite) ? unitQuaternion(input.turn) : [0,0,0,1];
  const size=Number.isFinite(input.size) && input.size>0 ? Math.min(SIZE[1],Math.max(SIZE[0],input.size)) : 1;
  // -0 and 0 are one value: a saved and reopened edit is the same edit.
  const edit={ move:move.map(n => n+0), turn:turn.map(n => n+0), size };
  return isIdentity(edit) ? null : edit;
}

/** The recipe's edits, only real ones, in a fixed order. Empty when there are none. */
export function normalizePieceEdits(input) {
  const edits={};
  for (const id of PIECE_COPY_IDS) {
    const edit=normalizePieceEdit(input?.[id]);
    if (edit) edits[id]=edit;
  }
  return edits;
}

export const pieceEdit = (recipe, id) => recipe.pieces?.[id] || IDENTITY;

/** The same edit for the copy on the other side: mirrored across the body's middle. */
export function mirrorPieceEdit(edit) {
  const { move, turn, size }=edit || IDENTITY;
  return { move:[move[0],-move[1],move[2]], turn:[-turn[0],turn[1],-turn[2],turn[3]], size };
}

/** Moves a copy by `delta`, in stage units (Scale included). */
export function movedPieceEdit(edit, delta, scale=1) {
  const base=edit || IDENTITY;
  return { ...base, move:base.move.map((n,k) => n+delta[k]/scale) };
}
/** Turns a copy about its base by `degrees` around the world `axis`. */
export function turnedPieceEdit(edit, axis, degrees) {
  const base=edit || IDENTITY, length=Math.hypot(...axis) || 1, half=degrees*Math.PI/360, s=Math.sin(half)/length;
  return { ...base, turn:unitQuaternion(multiply([axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(half)],base.turn)) };
}
/** Sizes a copy about its base by `factor`. */
export function sizedPieceEdit(edit, factor) {
  const base=edit || IDENTITY;
  return { ...base, size:Math.min(SIZE[1],Math.max(SIZE[0],base.size*factor)) };
}

/** The recipe with copy `id` given `edit` (null clears it). With `mirror` its twin gets the mirrored edit. */
export function setPieceEdit(recipe, id, edit, mirror=false) {
  const pieces={ ...recipe.pieces };
  const write=(copy,value) => {
    const clean=normalizePieceEdit(value);
    if (clean) pieces[copy]=clean; else delete pieces[copy];
  };
  write(id,edit);
  if (mirror) write(twinCopy(id),edit && mirrorPieceEdit(edit));
  const next={ ...recipe, pieces:normalizePieceEdits(pieces) };
  if (!Object.keys(next.pieces).length) delete next.pieces;
  return next;
}

/** Applies the edits to a freshly placed body: positions (Scale included) and the points' frames. */
export function applyPieceEdits(positions, frames, rings, edits, scale=1) {
  if (!edits) return;
  for (const [id,edit] of Object.entries(edits)) {
    const rows=pieceCopyRows(rings,id);
    if (!rows) continue;
    const pivot=centroid(positions,rows[0]), { turn, size }=edit, move=edit.move.map(n => n*scale);
    for (const v of new Set(rows.flat())) {
      const o=3*v, turned=rotate(turn,[0,1,2].map(k => size*(positions[o+k]-pivot[k])));
      for (let k=0; k<3; k++) positions[o+k]=pivot[k]+move[k]+turned[k];
      for (let f=9*v; f<9*v+9; f+=3) frames.set(rotate(turn,[frames[f],frames[f+1],frames[f+2]]),f);
    }
  }
}
