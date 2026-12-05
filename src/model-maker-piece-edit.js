// A piece's own edit, on top of the sliders that shape and place it: a move, a turn and a size about
// the piece's base, where it leaves the body. Every separate piece has one: each ear, horn and tusk
// copy, each finger (the thumb is the last) and toe (a back toe too), each claw, the tail and its
// tufts, each back spike and mane tuft, each fur tuft, the beard and the moustache. The sliders
// still move every copy on both sides; an edit moves one piece (and, with the stage's Mirror on,
// its twin on the other side, mirrored). A claw on a finger or toe follows its digit's edit and can
// have its own on top; the tail's tufts follow the tail. A recipe without edits builds the very
// same body as before.
//
// A bump on the skin is a piece too: the belly. It has no rings of its own; its edit reshapes the
// bump where the body is built (its middle moves, it grows, it tilts), so it stays smooth skin. The
// body says where it stands out (`body.bumps`), which is where a click picks it.
//
// An edit is { move:[x,y,z] in body units before Scale, turn:[x,y,z,w] a world turn, size }.
// Pieces are named by kind, number and side: earL, horn2R, finger3L, toe1R, claw0L, toeClaw2R,
// armFur1L, tail, tailTuft0, spike2, mane1, beard. A piece on the middle has no side and no twin.
// Everything is read from the body's own named rings, so a piece keeps its tools however its shape
// is made.

// The fixed order edits are kept and applied in: a digit before its claw, the tail before its tufts.
const KINDS = ['ear','horn','horn2','horn3','tusk','tusk2','tusk3','finger','toe','claw','toeClaw',
  'tail','tailTuft','spike','mane','armFur','legFur','beard','moustache','belly'];
export const PIECE_KEYS = KINDS.slice(0,7);
export const PIECE_COPY_IDS = PIECE_KEYS.flatMap(key => ['L','R'].map(side => key+side));
const ID = [
  [/^(ear|horn[23]?|tusk[23]?)([LR])$/, m => ({ kind:m[1], n:0, side:m[2] })],
  [/^(finger|toe)([1-9]\d?)([LR])$/, m => ({ kind:m[1], n:+m[2], side:m[3] })],
  [/^(claw|toeClaw|armFur|legFur)(\d{1,2})([LR])$/, m => ({ kind:m[1], n:+m[2], side:m[3] })],
  [/^(tailTuft|spike|mane)(\d{1,2})$/, m => ({ kind:m[1], n:+m[2], side:'' })],
  [/^(tail|beard|moustache|belly)$/, m => ({ kind:m[1], n:0, side:'' })],
];
const IDENTITY = { move:[0,0,0], turn:[0,0,0,1], size:1 };
const SIZE = [.05, 20];

/** What a piece name says: its kind, number and side ('' on the middle); null for no piece. */
export function parsePieceId(id) {
  if (typeof id!=='string') return null;
  for (const [pattern,read] of ID) { const m=pattern.exec(id); if (m) return read(m); }
  return null;
}
const rank = id => { const p=parsePieceId(id); return [KINDS.indexOf(p.kind),p.n,p.side]; };
function byOrder(a, b) {
  const x=rank(a), y=rank(b);
  return x[0]-y[0] || x[1]-y[1] || (x[2]<y[2] ? -1 : x[2]>y[2] ? 1 : 0);
}

/** The side a piece is on, or null for a piece on the middle. */
export const pieceSide = id => parsePieceId(id)?.side || null;
/** The other side's copy of the same piece; null for a piece on the middle. */
export const twinCopy = id => {
  const side=pieceSide(id);
  return side ? id.slice(0,-1)+(side==='L' ? 'R' : 'L') : null;
};

const numbered = (rings, prefix) => Object.keys(rings).filter(name => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
  .sort((a,b) => a.slice(prefix.length)-b.slice(prefix.length));

/** A piece's own rings, its base first and its tip last; null when the body has no such piece. */
export function pieceCopyRows(rings, id) {
  const p=parsePieceId(id);
  if (!p || !rings) return null;
  const { kind, n, side }=p;
  if (kind==='ear') {
    const ear=rings['ear'+side];
    return ear ? [ear.slice(0,3),...(rings['earMid'+side] ? [rings['earMid'+side]] : []),[ear[3]]] : null;
  }
  if (/^(horn|tusk)/.test(kind)) {
    if (!rings[kind+'Tip'+side]) return null;
    const rows=[];
    for (let i=0; rings[kind+i+side]; i++) rows.push(rings[kind+i+side]);
    rows.push(rings[kind+'Tip'+side]);
    return rows;
  }
  if (kind==='finger' || kind==='toe') {
    // A digit's rings from the knuckle out; a digit with a claw ends in the claw instead of a tip.
    const key=kind+n, rows=[];
    for (let j=0; rings[key+'Ring'+j+side]; j++) rows.push(rings[key+'Ring'+j+side]);
    if (!rows.length) return null;
    if (rings[key+'Tip'+side]) rows.push(rings[key+'Tip'+side]);
    return rows;
  }
  if (kind==='tail') {
    if (!rings.tail0) return null;
    return [...numbered(rings,'tail'),'tailEnd0','tailEnd1','tailTip'].filter(name => rings[name]).map(name => rings[name]);
  }
  if (kind==='beard' || kind==='moustache') {
    const rows=numbered(rings,kind).map(name => rings[name]);
    return rows.length ? rows : null;
  }
  // A claw, a tuft, a spike: a ring on the skin (or a digit's end), any rings along it, and a tip.
  const ring=rings[kind+n+side];
  if (!ring) return null;
  const rows=[ring.slice(0,-1)];
  for (let j=1; rings[kind+n+'Ring'+j+side]; j++) rows.push(rings[kind+n+'Ring'+j+side]);
  rows.push([ring.at(-1)]);
  return rows;
}

/** What rides on a piece and follows its edit: a digit's claw, the tail's tufts. */
export function pieceFollowers(rings, id) {
  const p=parsePieceId(id);
  if (!p) return [];
  if (p.kind==='finger' || p.kind==='toe') {
    // A body with fingers (toes) on a side has its claws on their ends: claw n-1 is on digit n.
    const claw=(p.kind==='finger' ? 'claw' : 'toeClaw')+(p.n-1)+p.side;
    return pieceCopyRows(rings,claw) || [];
  }
  if (p.kind==='tail') return numbered(rings,'tailTuft').flatMap(name => pieceCopyRows(rings,name) || []);
  return [];
}

/** Whether a piece's rings are open rows rather than loops (a beard hangs as a sheet). */
export const openRows = id => /^(beard|moustache)$/.test(id);

/** The pieces a body has, in the fixed order. */
export function bodyPieceCopies(body) {
  const rings=body.rings, ids=new Set(PIECE_COPY_IDS.filter(id => pieceCopyRows(rings,id)));
  for (const name of Object.keys(rings)) {
    const digit=/^((?:finger|toe)\d+)Ring0([LR])$/.exec(name);
    const id=digit ? digit[1]+digit[2] : /^(tail|beard|moustache)0$/.test(name) ? name.slice(0,-1) : name;
    if (!ids.has(id) && parsePieceId(id) && !PIECE_KEYS.includes(parsePieceId(id).kind) && pieceCopyRows(rings,id)) ids.add(id);
  }
  return [...ids].sort(byOrder);
}

// A bump's points around one ring of the trunk, in order across the front, and the rows bottom to top.
function bumpRows(body, id) {
  const picks=body.bumps?.[id]?.picks;
  if (!picks?.size) return [];
  const rows=[];
  for (const name of ['T0','T1','T2','TB','T3','T4']) {
    const ring=body.rings[name];
    if (!ring) continue;
    const half=ring.length/2, order=[...ring.keys()].map(k => (k+Math.ceil(half))%ring.length);
    const row=order.map(k => ring[k]).filter(v => picks.has(v));
    if (row.length) rows.push(row);
  }
  return rows;
}
/** Whether the body has piece `id` now: a piece's rings, or a bump that stands out. */
export const pieceOnBody = (body, id) => !!(body && (pieceCopyRows(body.rings,id) || bumpRows(body,id).length));

const owners = new WeakMap();
/** The piece a face of the (refined) body belongs to, or null. A claw is its own piece, not its digit's. */
export function pieceCopyAt(body, face) {
  if (face == null || face < 0 || !body?.rings) return null;
  let owner=owners.get(body.rings);
  if (!owner) {
    owner=new Map();
    for (const id of bodyPieceCopies(body)) for (const row of pieceCopyRows(body.rings,id)) for (const v of row) owner.set(v,id);
    owners.set(body.rings,owner);
  }
  // A point added by Polygons lies between two points of the same piece.
  const cage=body.cageVertices ?? body.counts?.vertices ?? Infinity;
  const climb=v => { while (v>=cage && body.parents) v=body.parents[2*v]; return v; };
  const own=owner.get(climb(body.faces[3*face]));
  if (own) return own;
  // A face on a bump picks it when most of its corners are where the bump stands out.
  for (const [id,bump] of Object.entries(body.bumps || {})) {
    let on=0;
    for (let k=0; k<3; k++) if (bump.picks?.has(climb(body.faces[3*face+k]))) on++;
    if (on>=2) return id;
  }
  return null;
}

const centroid = (positions, row) => [0,1,2].map(k => row.reduce((sum,v) => sum+positions[3*v+k],0)/row.length);

// Where a bump stands out most, on the skin as it is now: its points, the highest the most.
function bumpTop(body, id) {
  const bump=body.bumps?.[id];
  if (!bump?.picks?.size) return null;
  let total=0;
  const sum=[0,0,0];
  for (const v of bump.picks) {
    const w=bump.weights.get(v)**4;
    total+=w;
    for (let k=0; k<3; k++) sum[k]+=w*body.positions[3*v+k];
  }
  return sum.map(n => n/total);
}

/** Where a piece's base is now: the middle of its first ring (a bump: where it stands out most). Its turn and size go about this point. */
export function piecePivot(body, id) {
  const rows=pieceCopyRows(body.rings,id);
  return rows ? centroid(body.positions,rows[0]) : bumpTop(body,id);
}
/** Where a piece's far end is now: its tip, or the middle of its last ring (a bump: out the way it pushes). */
export function pieceTip(body, id) {
  const rows=pieceCopyRows(body.rings,id);
  if (rows) return centroid(body.positions,rows.at(-1));
  const top=bumpTop(body,id), bump=body.bumps?.[id], reach=(bump?.reach || 1)*(body.scale || 1);
  return top && top.map((n,k) => n+reach*bump.push[k]);
}

/** A piece's outline as lines of points: its rings (closed unless the piece is a sheet) and lines to its tip.
 * A bump (given the body) is outlined where it can be picked: across each ring and down both edges. */
export function pieceOutline(rings, id, body) {
  const rows=pieceCopyRows(rings,id);
  if (!rows) {
    const bump=body ? bumpRows(body,id) : [];
    const lines=bump.filter(row => row.length>1);
    for (let i=1; i<bump.length; i++) lines.push([bump[i-1][0],bump[i][0]],[bump[i-1].at(-1),bump[i].at(-1)]);
    return lines;
  }
  const tip=rows.at(-1).length===1 && rows.length>1 ? rows.at(-1)[0] : null, loops=tip==null ? rows : rows.slice(0,-1);
  const lines=loops.map(row => openRows(id) || row.length<3 ? row : [...row,row[0]]);
  if (openRows(id)) for (let i=1; i<rows.length; i++) lines.push([rows[i-1][0],rows[i][0]],[rows[i-1].at(-1),rows[i].at(-1)]);
  if (tip!=null) for (const v of rows.at(-2)) lines.push([v,tip]);
  return lines;
}

/** Vector `v` turned by the turn (quaternion) `q`. */
export const turnPoint = (q, v) => rotate(q, v);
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

/** The recipe's edits, only real ones of known pieces, in the fixed order. Empty when there are none. */
export function normalizePieceEdits(input) {
  const edits={};
  if (!input || typeof input!=='object') return edits;
  for (const id of Object.keys(input).filter(parsePieceId).sort(byOrder)) {
    const edit=normalizePieceEdit(input[id]);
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

/** Moves a piece by `delta`, in stage units (Scale included). */
export function movedPieceEdit(edit, delta, scale=1) {
  const base=edit || IDENTITY;
  return { ...base, move:base.move.map((n,k) => n+delta[k]/scale) };
}
/** Turns a piece about its base by `degrees` around the world `axis`. */
export function turnedPieceEdit(edit, axis, degrees) {
  const base=edit || IDENTITY, length=Math.hypot(...axis) || 1, half=degrees*Math.PI/360, s=Math.sin(half)/length;
  return { ...base, turn:unitQuaternion(multiply([axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(half)],base.turn)) };
}
/** Sizes a piece about its base by `factor`. */
export function sizedPieceEdit(edit, factor) {
  const base=edit || IDENTITY;
  return { ...base, size:Math.min(SIZE[1],Math.max(SIZE[0],base.size*factor)) };
}

/** The recipe with piece `id` given `edit` (null clears it). With `mirror` its twin, if it has one, gets the mirrored edit. */
export function setPieceEdit(recipe, id, edit, mirror=false) {
  const pieces={ ...recipe.pieces };
  const write=(copy,value) => {
    const clean=normalizePieceEdit(value);
    if (clean) pieces[copy]=clean; else delete pieces[copy];
  };
  write(id,edit);
  const twin=twinCopy(id);
  if (mirror && twin) write(twin,edit && mirrorPieceEdit(edit));
  const next={ ...recipe, pieces:normalizePieceEdits(pieces) };
  if (!Object.keys(next.pieces).length) delete next.pieces;
  return next;
}

/**
 * Applies the edits to a freshly placed body: positions (Scale included) and the points' frames.
 * `points` names other points that go with a piece, before Scale (the tail's bone pivots); they
 * are changed in place.
 */
export function applyPieceEdits(positions, frames, rings, edits, scale=1, points={}) {
  if (!edits) return;
  for (const id of Object.keys(edits).filter(parsePieceId).sort(byOrder)) {
    const rows=pieceCopyRows(rings,id), edit=edits[id];
    if (!rows) continue;
    const pivot=centroid(positions,rows[0]), { turn, size }=edit, move=edit.move.map(n => n*scale);
    const place=point => { const turned=rotate(turn,[0,1,2].map(k => size*(point[k]-pivot[k]))); return [0,1,2].map(k => pivot[k]+move[k]+turned[k]); };
    for (const v of new Set([...rows,...pieceFollowers(rings,id)].flat())) {
      positions.set(place(positions.subarray(3*v,3*v+3)),3*v);
      for (let f=9*v; f<9*v+9; f+=3) frames.set(rotate(turn,[frames[f],frames[f+1],frames[f+2]]),f);
    }
    for (const point of points?.[id] || []) point.splice(0,3,...place(point.map(n => n*scale)).map(n => n/scale));
  }
}
