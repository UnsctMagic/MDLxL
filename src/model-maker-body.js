import { digitPath, digitSections } from './model-maker-digits.js';
import { archedHand, archSections, fingerProfile, PALM_DEPTH } from './model-maker-hand.js';
import { recalculateNormals } from './editor-document.js';
import { BODY_DETAILS, builtBySide } from './model-maker-params.js';
import { applyPieceEdits, turnPoint } from './model-maker-piece-edit.js';
import { footSections, toedFoot } from './model-maker-foot.js';

// Rings bottom to top. T4 and T5 give their side points to the armhole; H1-H4 are the head.
const TRUNK = ['T0','T1','T2','T3','T4','T5','T6','T7','H1','H2','H3','H4'];
const TRUNK_PARTS = ['hips','hips','waist','chest','chest','chest','neck','neck','head','head','head','head'];
const HOLE = 4, HEAD_ROW = 8;
// A bust's mound, in parts of the chest it stands on. `middle` is its height between the line under
// the bust and the armhole and `aside` its place between the middle of the chest and its side;
// `wide`, `up` and `down` place the ring around the tip, and `under`, `side` and `over` say how
// much of the bust's depth the ring has there. Toward the middle of the chest, where the ribs are
// already farther forward, it has `inner` in place of `side`, so the tip stays the farthest point. The ring is `grown[0]` of that size for the
// slightest bust and grows by `grows` for a bust as deep as the chest, up to `grown[1]`; it is
// never more than `round` times as wide as it is high. `around` is where the ring's points are,
// seen from the front: degrees from the body's side, turning up. `edge` says the same of the points
// of the mound's edge, for a mound that covers one column of the chest or two. Only their order
// against the ring matters: it decides which points the skin between them joins. A mound of its own
// size or place keeps the chest points around it at least `room` times its own size from its middle.
// A bust fuller than `full` (the fullest mold) has its mound grow with it, so it stays a dome, and a
// mound's inner half is at most `inside` of its distance from the middle of the chest.
const BUST = { middle: .64, aside: .5, wide: .58, up: .9, down: .8, under: .8, side: .72, inner: .55, over: .1,
  drop: .15, turn: .05, grown: [.8,1.25], grows: .7, round: 2, room: 1.3, full: 5, inside: .85, reach: .9, most: 4, top: 40, around: [225,270,315,0,45,90,135,180],
  edge: { 1: [225,313,347,20,100,191], 2: [225,290,315,350,15,35,100,190] } };
// The Bust slider is how far the bust stands out, up to `full` (the fullest mold). Past it the
// bust grows slowly at first and fastest at the end of the slider, to `most` times the fullest
// mold's at `top`, the slider's end.
export function bustSize(value) {
  if (!(value > BUST.full)) return value;
  return BUST.full*(1+(BUST.most-1)*Math.min(1,(value-BUST.full)/(BUST.top-BUST.full))**1.5);
}
/** The Bust slider value of a bust that stands out `size` (bustSize the other way round). */
export function bustValue(size) {
  if (!(size > BUST.full)) return size;
  return BUST.full+(BUST.top-BUST.full)*Math.min(1,(size/BUST.full-1)/(BUST.most-1))**(2/3);
}
// The detailed head: ten rings from the jaw line to the top of the skull, each with a point at
// these angles around the head (0 is the middle of the face, 180 the back). The front columns are
// close together, where the nose, eyes and mouth need points. Every second ring is only a face
// row (columns 0 to 4): the back of the skull needs half as many rows as the face.
// Jaw, lower lip, mouth, under the nose, nose tip, under the eye, eye, brow, forehead, top.
const FACE = ['F0','F1','F2','F3','F4','F5','F6','F7','F8','F9'];
const FACE_HEIGHTS = [.14,.215,.285,.385,.44,.51,.57,.645,.79,.91];
const FACE_AZIMUTHS = [0,10,22,38,60,95,140,180];
// Two heads share that face. The fine one has every row and every column. The plain one keeps
// seven rows (jaw, mouth, nose tip, eye, brow, forehead, top) and four columns across the face:
// `face` gives a row's columns from the middle of the face to its edge (the nose row keeps the
// nose wing, the others the mouth corner's column) and `back` the columns behind the face; 5.5 is
// halfway between columns 5 and 6. Every second row is a face row on both heads.
const HEADS = {
  fine: { rows: [0,1,2,3,4,5,6,7,8,9], face: () => [0,1,2,3,4], back: [5,6,7] },
  plain: { rows: [0,2,4,6,7,8,9], face: row => row === 4 ? [0,1,3,4] : [0,2,3,4], back: [5.5,7] },
};
// The jaw's turn, in radians, with the stage's Open at 100. Native talking portraits part the lips
// a few model units: the lower lip moves, the chin follows at half, the corners stay.
const MOUTH_GAPE = 16*Math.PI/180;
// How far Test mouth opens, as a share of MOUTH_GAPE.
const MOUTH_TEST = .75;
/** Enable the jaw at its closed rest, including recipes with an old or hand-set opening. */
export function closedMouthRecipe(recipe) {
  if(recipe.params.mouth===1 && recipe.params.mouthOpen===0) return recipe;
  return {...recipe,params:{...recipe.params,mouth:1,mouthOpen:0}};
}

/** Animate the closed stage mesh with the jaw, pivot and weights used by an exported model. */
export function mouthTestModel(model) {
  const jaw=model.Nodes.find(node=>node.Name==='Bone_Jaw');
  if(!jaw) return model;
  const half=MOUTH_TEST*MOUTH_GAPE/2;
  const rotation={LineType:1,GlobalSeqId:null,Keys:[0,1000,2000].map((Frame,i)=>({
    Frame,Vector:new Float32Array(i===1?[0,Math.sin(half),0,Math.cos(half)]:[0,0,0,1])
  }))};
  const posed={...jaw,Rotation:rotation};
  return {...model, Nodes:model.Nodes.map(node=>node===jaw?posed:node),
    Bones:model.Bones.map(node=>node===jaw?posed:node),
    Sequences:[{...model.Sequences[0],Interval:new Uint32Array([0,2000]),NonLooping:false}]};
}
const MOUTH_ROW = 2, MOUTH_CORNER = 2;
const between2 = (list,column) => { const i = Math.floor(column), t = column-i; return t ? list[i]+t*(list[i+1]-list[i]) : list[i]; };
// How much of the jaw bone a point of the face follows when the mouth opens: 2 all of it, 1 half.
// The lower lip goes with the jaw, the chin half as far and the corners stay, so the lips part
// along their line instead of the lower face dropping as one block.
const jawShare = (row,column) => row === 0 ? (column <= 3 ? 1 : 0)
  : row === 1 ? (column <= 2 ? 2 : column <= 3 ? 1 : 0) : 0;
/** The lip line of a mouth that opens, corner to corner through the middle, as upper lip points. */
export function mouthSeam(body) {
  const ring=body.rings?.[FACE[MOUTH_ROW]], lips=body.rings?.lipLower?.length;
  if(!ring || !lips) return [];
  const at=k=>ring[(ring.length-k)%ring.length];
  return [...Array.from({length:lips},(_,i)=>at(lips-i)),...Array.from({length:lips+1},(_,k)=>ring[k])];
}
// The face's columns of every row up to the forehead are the face; the rest of the detailed head is the head.
const ARM = ['A1','A2','A3','A4','A5','Hd1','Hd2'];
const ARM_PARTS = ['upper-arm','upper-arm','upper-arm','forearm','forearm','hand','hand'];
const ARM_BONES = [[0],[0],[0,1],[1],[1,2],[2],[2]];
const LEG = ['L1','L2','L3','L4','Ft1','Ft2'];
const LEG_PARTS = ['thigh','thigh','shin','shin','foot','foot'];
const LEG_BONES = [[0],[0,1],[1],[1,2],[2],[2]];
// Indices refer to the creation order in the skeleton table.
const ROOT = 0, PELVIS = 1, CHEST = 2, HEAD = 3;
const ARM_L = 4, ARM_R = 7, LEG_L = 10, LEG_R = 13, TAIL = 16;
// The jaw bone comes after the tail's two bones when there is a tail.
const jawBone = tail => tail ? TAIL+2 : TAIL;
const cached = new Map();

/** A body's normals. The two lips of a mouth that opens are one point of the skin while it is
 * shut: they share one normal, and the inside of the mouth does not turn it. */
export function bodyNormals(positions, faces, twin) {
  if (!twin) return recalculateNormals({ Vertices: positions, Faces: faces });
  const normals = recalculateNormals({ Vertices: positions, Faces: faces.map(v => Math.min(v,twin[v])) });
  for (let v = 0; v < normals.length/3; v++) if (twin[v] < v) normals.copyWithin(3*v,3*twin[v],3*twin[v]+3);
  return normals;
}

const detailPieces=['horn','tusk','claw','toeClaw'];
const detailFlag=(piece,level,side)=>piece+'Detail'+level+side;
export const detailNames=detailPieces.flatMap(piece=>['L','R'].flatMap(side=>[2,3,4].map(level=>detailFlag(piece,level,side))));
function pieceLevel(features,piece,side) {
  return [2,3,4].find(level=>features[detailFlag(piece,level,side)]) || 1;
}

/** Which optional pieces a recipe switches on: a slider at zero leaves its piece out of the mesh. */
export function bodyFeatures(params,right,polygons={}) {
  const flags = { beard:params.beard>0,moustache:params.moustache>0,bellyDome:true,neckTuck:true, ears: params.ears > 0, tusks: params.tusks > 0, horns: params.horns > 0, tail: params.tail > 0, face: params.face > 0, bust: params.bust > 0,
    fine: params.face > 1, mouth: params.face > 0 && params.mouth > 0, roundTusks: params.tusks > 0,
    // An ear that droops or ends round has a ring of points in its middle.
    earMid: params.ears > 0 && (params.earDroop > 0 || params.earTip > 0),
    claws: params.claws > 0, toeClaws: params.toeClaws > 0, spikes: params.spikes > 0, mane: params.mane > 0,
    armFur: params.armFur > 0, legFur: params.legFur > 0 };
  if(flags.tail) {
    if(params.tailDetail>1) flags['tailDetail'+Math.round(params.tailDetail)]=true;
    if(['Spade','Club','Tuft'].includes(params.tailEnd)) flags['tail'+params.tailEnd]=true;
  }
  for(const piece of ['horn','tusk']) for(const count of [2,3])
    flags[piece+count]=flags[piece+'s'] && params[piece+'Count']>=count;
  if (right && Object.keys(right).length) {
    const other=bodyFeatures({...params,...right});
    for (const key of ['ears','earMid','tusks','horns','claws','toeClaws','horn2','horn3','tusk2','tusk3']) {
      if (flags[key]===other[key]) continue;
      flags[key+(flags[key]?'LOnly':'ROnly')]=true;
      flags[key]=true;
    }
    // A piece one side of a part has (its slider above zero there) is on the body; the other side
    // makes it at its own size.
    for (const key of ['bust','armFur','legFur']) flags[key]||=other[key];
  }
  // The trunk's rings stay in order up the body: none sinks under the ring below it, so the skin
  // between them never folds (an armhole hanging under the chest, a belly pushed past the shoulders).
  // Shaping saved before it keeps its own rings.
  flags.ringOrder=true;
  for(const side of ['L','R']) for(const prefix of detailPieces) {
    const key=prefix+'Detail', level=Math.round((side==='R'?right?.[key]:undefined) ?? params[key] ?? 1);
    if(level>1) flags[detailFlag(prefix,level,side)]=true;
  }
  flags.fist=true;
  // Tusks after the first stand in a row along the jaw (`tuskRow`); saved shaping from before keeps the old places.
  flags.tuskRow=!!flags.tusks;
  // Horns after the first stand behind it on the skull, clear of it (`hornRow`).
  flags.hornRow=!!flags.horns;
  flags.fingers=params.handType==='Fingers';
  flags.block=!params.footType || params.footType==='Block';
  flags.talon=params.footType==='Talon'; flags.toes=flags.talon || params.footType==='Toes';
  // The Claw count slider shows while a fist or a block foot has claws.
  flags.fistClaws=flags.claws && !flags.fingers; flags.blockClaws=flags.toeClaws && flags.block;
  for(const side of ['L','R']) {
    const value=side==='L'?params:{...params,...right};
    if(value.footType==='Talon' || value.footType==='Toes') {
      flags['toes'+value.toeCount+side]=true;
      if(value.footType==='Talon') {flags['talon'+side]=true; if(value.backToe) flags['backToe'+side]=true;}
      if(polygons.foot) flags['footMesh'+polygons.foot+side]=true;
      // A foot with a heel, arch and ball and jointed toes; saved shaping from before it keeps its own foot.
      flags.footArch=true;
    } else if(value.footSplit>0) flags['split'+side]=true;
    if(value.handType==='Fingers') {
      flags['fingers'+(value.fingerCount ?? 5)+side]=true;
      // Jointed fingers on an arched knuckle line; saved shaping from before it keeps its own hand.
      flags.handArch=true;
      // The thumb seated low on the palm, pointing along the fingers, and digits that taper into
      // their tips and claws; saved shaping from before it keeps its own hand.
      flags.thumbTaper=true;
      if(polygons.hand) flags['handMesh'+polygons.hand+side]=true;
      if(value.handUnchunk>0) flags['handWeb'+side]=true;
    }
    // A fist or a block foot has three claws unless Claw count says otherwise.
    for(const [prefix,flag,digits] of [['claw','claws',value.handType==='Fingers'],['toeClaw','toeClaws',value.footType==='Talon' || value.footType==='Toes']]) {
      const count=Math.round(value[prefix+'Count'] ?? CLAW_ROW);
      if(!digits && value[flag]>0 && count!==CLAW_ROW && count>=1 && count<=5) flags[prefix+'Count'+count+side]=true;
    }
  }
  return flags;
}
function fingersOn(features,side) {
  return [2,3,4,5].find(n=>features['fingers'+n+side]) || 0;
}
function toesOn(features,side) {return [2,3,4,5].find(n=>features['toes'+n+side]) || 0;}
// How many claws a fist or a block foot has on this side.
function clawRow(features,prefix,side) {return [1,2,4,5].find(n=>features[prefix+'Count'+n+side]) || CLAW_ROW;}
// Where claw i of a row of n sits across the front, in steps of the three-claw row, and how wide
// its base may be: more than three share the same width, so they sit closer and get thinner.
function clawPlace(i,n) {
  const fit=n>CLAW_ROW ? (CLAW_ROW-1)/(n-1) : 1;
  return {o:(i-(n-1)/2)*fit,size:n>CLAW_ROW ? .9*fit : 1};
}
function footMesh(features,side) {return [1,2,3].find(n=>features['footMesh'+n+side]) || 0;}
function handMesh(features,side) {
  return [1,2,3].find(n=>features['handMesh'+n+side]) || 0;
}

// Small pieces. Claws: three on the fingers and one on the thumb, three on the toes. Spikes stand
// on these rings of the trunk, down the middle of the back; a mane has four tufts, two on the
// neck and two on the back of the head; fur is three tufts down the back of a forearm or a shin.
const CLAW_ROW = 3, TUFTS = 3;
// The sizes of the first, second and third tusk (or horn) on a side.
const TUSK_SIZES = [1,.7,.5], HORN_SIZES = [1,.7,.5];
const SPIKE_ROWS = [1,2,3,4,5], SPIKE_SIZES = [.6,.85,1,.9,.7];
const MANE_PARTS = ['neck','neck','head','head'], MANE_SIZES = [.8,1,1,.8];

export function buildTopology(detail, features = {}) {
  const flags = ['ears','tusks','roundTusks','horns','tail','face','bust',...(features.face ? ['fine','mouth'] : []),'beard','moustache',
    ...(features.ears ? ['earMid'] : []),'claws','toeClaws','spikes','mane','armFur','legFur'].filter(key => features[key]);
  const head = features.face ? HEADS[features.fine ? 'fine' : 'plain'] : null, mouth = !!head && !!features.mouth;
  const JAW = jawBone(features.tail);
  const tailLevel=[2,3,4].find(n=>features['tailDetail'+n]) || 1;
  const tailRows=Array.from({length:3+2*(tailLevel-1)},(_,i)=>'tail'+i);
  if(features.tailClub || features.tailSpade) tailRows.push('tailEnd0','tailEnd1');
  const cacheKey = detail + ':' + [...flags,...Object.keys(features).filter(k=>(k.startsWith('tail') || k.endsWith('Only') || k.includes('Detail') || /^(fist|handArch|footArch|(?:fingers|handMesh|footMesh|toes|clawCount|toeClawCount)\d[LR]|(?:split|backToe|talon|handWeb)[LR])$/.test(k) || /^(horn|tusk)[23]$/.test(k)) && features[k]).sort()].join(',');
  if (cached.has(cacheKey)) return cached.get(cacheKey);
  const h = BODY_DETAILS[detail].columns;
  const N = 2*h + 2, A = 2*h, G = h+3;
  // The columns of the chest, from its middle, that a bust's mound covers.
  const bustColumns = Math.min(2,h-1);
  const rings = {}, groups = [], group = [], mirrorOf = [], vertexPart = [], facePart = [], indices = [];
  const groupIds = new Map();
  function vertex(part, bones) {
    const key = bones.join(',');
    if (!groupIds.has(key)) groupIds.set(key, groups.push(bones) - 1);
    group.push(groupIds.get(key));
    vertexPart.push(part);
    mirrorOf.push(group.length - 1);
    return group.length - 1;
  }
  function trunkBinding(r, k) {
    const mid = k === 0 || k === h+1, left = k <= h;
    if (r === 0) return mid ? [PELVIS,LEG_L,LEG_R] : [PELVIS,left ? LEG_L : LEG_R];
    if (r === 1) return [PELVIS];
    if (r === 2) return [PELVIS,CHEST];
    if ((r === HOLE || r === HOLE+1) && !mid) return [CHEST,left ? ARM_L : ARM_R];
    return r < 6 ? [CHEST] : r === 6 ? [CHEST,HEAD] : [HEAD];
  }
  const trunkRings = features.face ? TRUNK.slice(0,HEAD_ROW) : TRUNK;
  trunkRings.forEach((name, r) => {
    const ring = rings[name] = Array.from({ length: N }, (_, k) => vertex(TRUNK_PARTS[r], trunkBinding(r,k)));
    ring.forEach((v,k) => { mirrorOf[v] = ring[(N-k)%N]; });
  });
  // A bust needs a line under it: one more ring between the waist and the chest.
  const trunkNames = [...trunkRings], trunkParts = [...TRUNK_PARTS];
  if (features.bust) {
    const ring = rings.TB = Array.from({ length: N }, () => vertex('chest',[CHEST]));
    ring.forEach((v,k) => { mirrorOf[v] = ring[(N-k)%N]; });
    trunkNames.splice(3,0,'TB'); trunkParts.splice(3,0,'chest');
    // Each side of a bust is a mound of its own, set into the chest between that line and the
    // armhole: a ring of points around a tip. Its edge is the skin's own points around it.
    const top = rings[TRUNK[HOLE]], chest = rings[TRUNK[HOLE-1]];
    rings.bustEdgeL = [...ring.slice(0,bustColumns+1), chest[bustColumns], ...top.slice(0,bustColumns+1).reverse(), chest[0]];
    twice(side => {
      rings['bust'+side] = BUST.around.map(() => vertex('chest',[CHEST]));
      // With a point of the chest already in the middle of the mound, that point is its tip.
      rings['bustTip'+side] = [bustColumns > 1 ? chest[side === 'L' ? 1 : N-1] : vertex('chest',[CHEST])];
    });
  }
  // E is the face's edge column and S the columns around half a whole ring.
  const headRings = head ? head.rows.map(row => FACE[row]) : [], E = head ? head.face(0).length-1 : 0;
  const S = head ? E+head.back.length : 0, M = 2*S, FOREHEAD = headRings.length-2;
  const FACE_ROW = i => i%2 === 1 && i < headRings.length-1;
  const columnAt = (row,c) => c <= E ? head.face(row)[c] : head.back[c-E-1];
  // Left column c is entry c of a ring and right column c its entry length - c, on both kinds of ring.
  headRings.forEach((name, i) => {
    const size = FACE_ROW(i) ? 2*E+1 : M, row = head.rows[i];
    const ring = rings[name] = Array.from({ length: size }, (_, k) => {
      const c = Math.min(k,size-k), share = mouth ? jawShare(row,columnAt(row,c)) : 0;
      return vertex(c <= E && i <= FOREHEAD ? 'face' : 'head', share === 2 ? [JAW] : share ? [HEAD,JAW] : [HEAD]);
    });
    ring.forEach((v,k) => { mirrorOf[v] = ring[(size-k)%size]; });
  });
  const crown = vertex('head',[HEAD]), crotch = vertex('hips',[PELVIS,LEG_L,LEG_R]);

  // A left block and then the same block again for the right: vertex i mirrors vertex i + size.
  function twice(build) {
    const start = group.length;
    build('L');
    const size = group.length - start;
    build('R');
    for (let v = start; v < start + size; v++) { mirrorOf[v] = v + size; mirrorOf[v + size] = v; }
  }
  const unpaired=[];
  function pairedPiece(key,build) {
    if (!features[key+'LOnly'] && !features[key+'ROnly']) { twice(build); return; }
    const start=group.length;
    build(features[key+'LOnly']?'L':'R');
    for(let i=start;i<group.length;i++) unpaired[i]=true;
  }
  // Match rings by name only when both sides have the same section. One-sided
  // vertices retain their own sculpt and refinement instead of moving a different piece.
  function pairedRows(build) {
    const left=build('L'), right=build('R');
    for(const name of new Set([...Object.keys(left),...Object.keys(right)])) {
      const a=left[name] || [], b=right[name] || [];
      if(a.length===b.length) a.forEach((v,i)=>{mirrorOf[v]=b[i];mirrorOf[b[i]]=v;});
      else for(const v of [...a,...b]) unpaired[v]=true;
    }
  }
  const sided = (first, side) => first + (side === 'L' ? 0 : 3);
  twice(side => {
    const first = sided(ARM_L, side);
    ARM.forEach((name,i) => {
      rings[name+side] = Array.from({ length: A }, () => vertex(ARM_PARTS[i],ARM_BONES[i].map(n => n+first)));
    });
    rings['handTip'+side] = [vertex('hand',[first+2])];
    if(!features.fist) for (const name of ['thumbBase','thumbMiddle','thumbTip'])
      rings[name+side] = Array.from({ length: name === 'thumbTip' ? 1 : 3 }, () => vertex('hand',[first+2]));
  });
  twice(side => {
    const first = sided(LEG_L, side);
    LEG.forEach((name,i) => {
      rings[name+side] = Array.from({ length: G }, () => vertex(LEG_PARTS[i],LEG_BONES[i].map(n => n+first)));
    });
    rings['sole'+side] = [vertex('foot',[first+2])];
  });
  const hoofAngles={};
  pairedRows(side=>{
    const added={};
    if(!features['split'+side]) return added;
    const regular=Array.from({length:G},(_,i)=>i*2*Math.PI/G);
    const angles=[...new Set([...regular,...[.35,.5,.65].map(f=>f*Math.PI)].map(a=>+a.toFixed(9)))].sort((a,b)=>a-b);
    hoofAngles[side]=angles;
    for(const name of ['Ft1','Ft2']) {
      const row=rings[name+side];
      rings[name+side]=angles.map(a=>{
        const i=regular.findIndex(r=>Math.abs(a-r)<1e-8);
        if(i>=0) return row[i];
        const v=vertex('foot',[sided(LEG_L,side)+2]);
        added[name+a]=[v];return v;
      });
    }
    return added;
  });
  const bodyVertices = group.length;
  const digitRings=[];
  for(const [kind,part,bone] of [['finger','hand',ARM_L+2],['toe','foot',LEG_L+2]]) pairedRows(side=>{
    const made={}, count=kind==='finger'?fingersOn(features,side):toesOn(features,side)+Number(!!features['backToe'+side]);
    const level=kind==='finger'?handMesh(features,side):footMesh(features,side);
    for(let i=1;i<=count;i++) {
      const key=kind+i, layout=features[kind==='finger' ? 'handArch' : 'footArch'] ? archSections(level).map(()=>4) : digitSections(level), bones=[sided(bone,side)];
      const names=layout.map((_,j)=>key+'Ring'+j);
      // A digit with a claw ends in the claw's point: it has no tip of its own.
      const flag=kind==='finger'?'claws':'toeClaws', clawed=features[flag] && !features[flag+(side==='L'?'R':'L')+'Only'];
      for(const [j,name] of [...names,...(clawed ? [] : [key+'Tip'])].entries())
        made[name]=rings[name+side]=Array.from({length:layout[j] || 1},()=>vertex(part,bones));
      digitRings.push({part,kind,index:i,side,rows:names.map(n=>made[n]),tip:made[key+'Tip']?.[0]});
    }
    return made;
  });
  // Optional pieces come after every body vertex, so body indices never shift.
  if (features.ears) pairedPiece('ears',side => { rings['ear'+side] = Array.from({ length: 4 }, () => vertex('head',[HEAD])); });
  const earMid = features.ears && features.earMid;
  // Top, front and bottom, as the ear's own ring goes around.
  if (earMid) pairedPiece('earMid',side => { rings['earMid'+side] = Array.from({ length: 3 }, () => vertex('head',[HEAD])); });
  // The first pair keeps its original order, including Tusk before Horn.
  for(const copy of ['', '2', '3']) for(const piece of ['tusk','horn']) {
    const key=piece+copy, flag=copy?key:piece+'s';
    if(!features[flag]) continue;
    pairedRows(side=>{
      const made={};
      if(features[flag+(side==='L'?'R':'L')+'Only']) return made;
      const {rows,sides}=pieceResolution(piece,pieceLevel(features,piece,side),!!features.roundTusks);
      const bones=[piece==='tusk' && mouth ? JAW : HEAD];
      for(let i=0;i<=rows;i++) {
        const name=key+(i===rows?'Tip':i);
        made[name]=rings[name+side]=Array.from({length:i===rows?1:sides+(rows===7 && i===3?1:0)},()=>vertex('head',bones));
      }
      return made;
    });
  }
  if (features.tail) {
    tailRows.forEach((name,i) => {
      const bones=[i===0?PELVIS:i/(3+2*(tailLevel-1))<.6?TAIL:TAIL+1];
      const ring = rings[name] = Array.from({ length: 4 }, () => vertex('hips',bones));
      mirrorOf[ring[1]] = ring[3]; mirrorOf[ring[3]] = ring[1];
    });
    rings.tailTip = [vertex('hips',[TAIL+1])];
  }
  // A small piece on a limb is three points on the skin and a tip, and the other side has its
  // twin. One on the middle of the back is four points, up, left, down and right, and a tip.
  const sidePieces = (name, count, part, bone, key=name) => pairedPiece(key,side => {
    for (let i = 0; i < count; i++) rings[name+i+side] = Array.from({ length: 4 }, () => vertex(part,[sided(bone,side)]));
  });
  const midPieces = (name, rows) => rows.forEach(([part,bones],i) => {
    const ring = rings[name+i] = Array.from({ length: 5 }, () => vertex(part,bones));
    mirrorOf[ring[1]] = ring[3]; mirrorOf[ring[3]] = ring[1];
  });
  // How many fingers or toes carry their claws at the tip (none on a fist or a block foot).
  function clawDigits(prefix,side) {
    return prefix==='claw' ? fingersOn(features,side) : toesOn(features,side)+Number(!!features['backToe'+side]);
  }
  // The rings and tip of the claw on a digit's end, when it has one.
  function digitClaw(kind,index,side) {
    const key=(kind==='finger'?'claw':'toeClaw')+(index-1), ring=rings[key+side];
    if(!ring || !clawDigits(kind==='finger'?'claw':'toeClaw',side)) return null;
    const rows=[ring.slice(0,-1)];
    for(let j=1;rings[key+'Ring'+j+side];j++) rows.push(rings[key+'Ring'+j+side]);
    return {rows,tip:ring.at(-1)};
  }
  for (const [prefix,flag,part,bone] of [['claw','claws','hand',ARM_L+2],['toeClaw','toeClaws','foot',LEG_L+2]]) {
    if(!features[flag]) continue;
    pairedRows(side=>{
      const made={};
      if(features[flag+(side==='L'?'R':'L')+'Only']) return made;
      const level=pieceLevel(features,prefix,side);
      // A claw on a finger or toe grows out of its tip: its rings have the digit's last ring's four
      // points, and Claw detail adds rings along its curve.
      const [rows,sides]=clawDigits(prefix,side) ? [level,4] : [[1,3],[2,4],[2,5],[3,5]][level-1];
      const tips=clawDigits(prefix,side) || clawRow(features,prefix,side)+(prefix==='claw' && !features.fist ? 1 : 0);
      for(let i=0;i<tips;i++) {
        const key=prefix+i, allocate=(name,n)=>made[name]=rings[name+side]=Array.from({length:n},()=>vertex(part,[sided(bone,side)]));
        allocate(key,sides+1);
        for(let j=1;j<rows;j++) allocate(key+'Ring'+j,sides);
      }
      return made;
    });
  }
  if(features.tailTuft) midPieces('tailTuft',Array.from({length:3},()=>['hips',[TAIL+1]]));
  if (features.spikes) midPieces('spike',SPIKE_ROWS.map(r => [TRUNK_PARTS[r],trunkBinding(r,h+1)]));
  if (features.mane) midPieces('mane',MANE_PARTS.map((part,i) => [part,i ? [HEAD] : [CHEST,HEAD]]));
  if (features.armFur) sidePieces('armFur',TUFTS,'forearm',ARM_L+1);
  if (features.legFur) sidePieces('legFur',TUFTS,'shin',LEG_L+1);
  // A mouth that opens: the mouth line, from its middle to the corner, has a second row of points
  // for the lower lip, which follow the jaw. The corner itself is one point. Behind the lips a
  // small closed pocket, to one point at the back, is the inside of the mouth.
  for(const name of ['beard','moustache']) if(features[name]) {
    const part=features.face?'face':'head', bone=name==='beard'?JAW:HEAD;
    for(let i=0;i<3;i++) {
      const row=rings[name+i]=Array.from({length:8},()=>vertex(part,[bone]));
      row.forEach((v,k)=>{mirrorOf[v]=row[7-k];});
    }
  }
  // Adjacent open sockets divide the distal palm. Their common edges form the webs.
  pairedRows(side=>{
    const count=fingersOn(features,side), made={};
    if(!features['handWeb'+side]) return made;
    for(const name of ['handWebTop','handWebBottom']) {
      made[name]=rings[name+side]=Array.from({length:count+1},(_,i)=>name==='handWebTop' && i===Math.floor(count/2)
        ? rings['handTip'+side][0] : vertex('hand',[sided(ARM_L,side)+2]));
    }
    return made;
  });
  // A reused hand tip represents a different web point when the two layouts differ.
  if((features.handWebL || features.handWebR) &&
      (!features.handWebL || !features.handWebR || fingersOn(features,'L')!==fingersOn(features,'R'))) {
    for(const id of [rings.handTipL[0],rings.handTipR[0]]) {
      mirrorOf[id]=id;
      unpaired[id]=true;
    }
  }
  const beforeMouth = group.length, lips = mouth ? head.face(MOUTH_ROW).indexOf(MOUTH_CORNER) : 0;
  let twin = null;
  if (mouth) {
    const upper = rings[FACE[MOUTH_ROW]];
    rings.lipLower = [vertex('face',[JAW])];
    if (lips > 1) twice(side => { rings['lip'+side] = Array.from({ length: lips-1 }, () => vertex('face',[JAW])); });
    rings.lipLower.push(...(rings.lipL || []));
    rings.mouthBack = [vertex('face',[HEAD,JAW])];
    // Each lower lip point lies on its upper one while the mouth is shut: they are twins.
    twin = Array.from(group.keys());
    rings.lipLower.forEach((v,c) => {
      twin[v] = upper[c]; twin[upper[c]] = v;
      if (c) { const m = mirrorOf[v], n = mirrorOf[upper[c]]; twin[m] = n; twin[n] = m; }
    });
  }
  const mirror = Uint16Array.from(mirrorOf);

  function face(a,b,c,part) { indices.push(a,b,c); facePart.push(part); }
  const partAt = (part, k) => typeof part === 'function' ? part(k) : part;
  function pair(a,b,c,part) {
    face(a,b,c,part);
    face(mirror[c],mirror[b],mirror[a],part);
  }
  // Define only the left half, including centre-line edges. Mirroring each
  // triangle reverses both winding and the diagonal on its opposite quad.
  // `tip` null leaves the last ring open (the neck, when a detailed head is stitched onto it).
  function halfLoft(names, parts, tip) {
    for (let r = 0; r < names.length; r++) {
      const p = rings[names[r]], q = rings[names[r+1]], half = p.length/2;
      if (!q && tip == null) break;
      for (let k = 0; k < half; k++) {
        const part = partAt(parts[r],k);
        if (names[r] === TRUNK[HOLE] && k > 0 && k < h) continue;
        if (features.bust && k < bustColumns && (names[r] === 'TB' || names[r] === TRUNK[HOLE-1])) continue;
        if (!q) pair(p[k],p[k+1],tip,part);
        else {
          pair(p[k],p[k+1],q[k+1],part);
          pair(p[k],q[k+1],q[k],part);
        }
      }
    }
  }
  halfLoft(trunkNames,trunkParts,head ? null : crown);
  if (features.bust) {
    // The skin between the mound's edge and its ring: walk both around the tip from under the
    // mound and always step on the one whose next point comes first.
    const edge = rings.bustEdgeL, ring = rings.bustL, tip = rings.bustTipL[0];
    const turned = angles => [...angles,angles[0]].map((angle,i) => angle + (i && angle <= angles[0] ? 360 : 0));
    const edgeAt = turned(BUST.edge[bustColumns]), ringAt = turned(BUST.around);
    for (let i = 0, j = 0; i < edge.length || j < ring.length;) {
      const a = edge[i%edge.length], b = ring[j%ring.length];
      if (j === ring.length || (i < edge.length && edgeAt[i+1] <= ringAt[j+1])) pair(a,edge[++i%edge.length],b,'chest');
      else pair(a,ring[++j%ring.length],b,'chest');
    }
    ring.forEach((v,i) => pair(v,ring[(i+1)%ring.length],tip,'chest'));
  }
  if (head) {
    // The neck ring has the body's number of points, the jaw ring the head's own: walk both from
    // the front to the back and always step on the ring whose next point comes first. The skin
    // under the jaw is neck, as it is on the simple head.
    const lower = rings.T7, upper = rings.F0, neckAngle = k => 180*k/(h+1);
    const jawAngle = [...head.face(0),...head.back].map(column => between2(FACE_AZIMUTHS,column));
    for (let i = 0, j = 0; i < h+1 || j < S;) {
      if (j === S || (i < h+1 && neckAngle(i+1) <= jawAngle[j+1])) { pair(lower[i],lower[i+1],upper[j],'neck'); i++; }
      else { pair(lower[i],upper[j+1],upper[j],'neck'); j++; }
    }
    const quad = (lower, upper, k, part) => { pair(lower[k],lower[k+1],upper[k+1],part); pair(lower[k],upper[k+1],upper[k],part); };
    const mouthAt = headRings.indexOf(FACE[MOUTH_ROW]);
    for (let r = 0; r < headRings.length-1; r++) {
      let above = rings[headRings[r+1]];
      // The skin under the mouth ends at the lower lip.
      if (mouth && r+1 === mouthAt) { above = [...above]; rings.lipLower.forEach((v,c) => { above[c] = v; }); }
      for (let k = 0; k < E; k++) quad(rings[headRings[r]],above,k,r < FOREHEAD ? 'face' : 'head');
    }
    // Behind the face each band runs between two whole rings; a face row between them ends in a fan.
    for (let r = 0; r < headRings.length-1;) {
      const row = FACE_ROW(r+1) ? rings[headRings[r+1]] : null, lower = rings[headRings[r]];
      const upper = rings[headRings[r += row ? 2 : 1]];
      if (row) { pair(lower[E],lower[E+1],row[E],'head'); pair(row[E],lower[E+1],upper[E+1],'head'); pair(row[E],upper[E+1],upper[E],'head'); }
      else quad(lower,upper,E,'head');
      for (let k = E+1; k < S; k++) quad(lower,upper,k,'head');
    }
    for (let k = 0, last = rings[headRings.at(-1)]; k < S; k++) pair(last[k],last[k+1],crown,'head');
    if (mouth) {
      // The pocket: its roof hangs from the upper lip and its floor from the lower one.
      const upper = rings[FACE[MOUTH_ROW]], lower = [...rings.lipLower,upper[lips]], back = rings.mouthBack[0];
      for (let k = 0; k < lips; k++) { pair(upper[k+1],upper[k],back,'face'); pair(lower[k],lower[k+1],back,'face'); }
    }
    // The simple head's ring names, for everything that asks where the jaw or the brow is.
    rings.H1 = rings.F0; rings.H2 = rings.F4; rings.H3 = features.fine ? rings.F6 : rings.F7; rings.H4 = rings.F9;
    const side = Array.from({ length: FOREHEAD-1 }, (_, i) => rings[headRings[i+1]]);
    const top = rings[headRings[FOREHEAD]];
    rings.faceEdge = [...top.slice(0,E+1), ...side.map(ring => ring[E]).reverse(), ...rings.F0.slice(0,E+1).reverse(),
      ...rings.F0.slice(M-E).reverse(), ...side.map(ring => ring.at(-E)), ...top.slice(top.length-E)];
    // Points the handles hold: the side of the skull, the cheekbone and the corner of the mouth.
    rings.headSide = [rings.F4[E+1]]; rings.cheekbone = [features.fine ? rings.F5[4] : rings.F4[3]];
    rings.mouthCorner = [rings[FACE[MOUTH_ROW]][lips || head.face(MOUTH_ROW).indexOf(MOUTH_CORNER)]];
  }
  rings.A0L = [...rings[TRUNK[HOLE+1]].slice(1,h+1), ...rings[TRUNK[HOLE]].slice(1,h+1).reverse()];
  rings.L0L = [crotch,...rings.T0.slice(0,h+2)];
  rings.A0R = rings.A0L.map(v => mirror[v]); rings.L0R = rings.L0L.map(v => mirror[v]);
  function limbLoft(start, spans, tip, inward) {
    let lower = start;
    const add = inward ? (a,b,c,part) => pair(c,b,a,part) : pair;
    for (const [upper,part] of spans) {
      for (let i = 0; i < lower.length; i++) {
        const j = (i+1)%lower.length;
        add(lower[i],lower[j],upper[j],part); add(lower[i],upper[j],upper[i],part);
      }
      lower = upper;
    }
    const lastPart = spans.at(-1)[1];
    if(tip!=null) lower.forEach((v,i) => add(v,lower[(i+1)%lower.length],tip,lastPart));
  }
  const spans = (names, parts) => names.map((name,i) => [rings[name+'L'],parts[i]]);
  const hasHandWeb=features.handWebL || features.handWebR;
  limbLoft(rings.A0L,spans(ARM,ARM_PARTS),hasHandWeb?null:rings.handTipL[0],true);
  function handFace(side,a,b,c) {
    if(side==='L') face(c,b,a,'hand'); else face(a,b,c,'hand');
  }
  function bridgeRows(lo,hi,emit) {
    for(let a=0,b=0;a<lo.length || b<hi.length;) {
      const lower=lo[a%lo.length],upper=hi[b%hi.length];
      if(b===hi.length || a<lo.length && (a+1)*hi.length<=(b+1)*lo.length)
        emit(lower,lo[++a%lo.length],upper);
      else emit(lower,hi[++b%hi.length],upper);
    }
  }
  if(hasHandWeb) for(const side of ['L','R']) {
    const palm=rings['Hd2'+side], top=rings['handWebTop'+side], bottom=rings['handWebBottom'+side];
    if(top) bridgeRows(palm,[...top,...bottom.slice().reverse()],(a,b,c)=>handFace(side,a,b,c));
    else palm.forEach((v,i)=>handFace(side,v,palm[(i+1)%palm.length],rings['handTip'+side][0]));
  }
  if(rings.thumbBaseL) limbLoft(rings.thumbBaseL,[[rings.thumbMiddleL,'hand']],rings.thumbTipL[0],false);
  if(!features.splitL && !features.splitR) limbLoft(rings.L0L,spans(LEG,LEG_PARTS),rings.soleL[0],true);
  else {
    limbLoft(rings.L0L,spans(LEG.slice(0,4),LEG_PARTS),null,true);
    for(const side of ['L','R']) pieceLoft(side==='L'?'R':'L',
      ['L4','Ft1','Ft2'].map(k=>rings[k+side]),rings['sole'+side][0],'foot');
  }
  function pieceLoft(side,rows,tip,part) {
    const add=side==='L' ? (a,b,c)=>face(a,b,c,part) : (a,b,c)=>face(c,b,a,part);
    const last=rows.at(-1);
    for(let i=1;i<rows.length;i++) {
      const lower=rows[i-1],upper=rows[i];
      for(let j=0,k=0;j<lower.length || k<upper.length;) {
        const a=lower[j%lower.length],b=upper[k%upper.length];
        if(k===upper.length || j<lower.length && (j+1)*upper.length<=(k+1)*lower.length)
          add(a,lower[++j%lower.length],b);
        else add(a,upper[++k%upper.length],b);
      }
    }
    last.forEach((v,k)=>add(v,last[(k+1)%last.length],tip));
  }
  if (features.earsLOnly || features.earsROnly || features.earMidLOnly || features.earMidROnly) {
    for(const side of ['L','R']) if(rings['ear'+side]) {
      const [top,bottom,front,tip]=rings['ear'+side], mid=rings['earMid'+side];
      pieceLoft(side,mid ? [[top,front,bottom],mid] : [[top,front,bottom]],tip,'head');
    }
  } else if (features.ears) {
    const [top,bottom,front,tip] = rings.earL;
    if (earMid) limbLoft([top,front,bottom],[[rings.earMidL,'head']],tip,false);
    else { pair(top,front,tip,'head'); pair(front,bottom,tip,'head'); pair(bottom,top,tip,'head'); }
  }
  for(const piece of ['tusk','horn']) for(const copy of ['', '2','3']) {
    const key=piece+copy;
    // Keep the original paired triangle order whenever both mesh resolutions match.
    const all=['L','R'].map(side=>{
      if(!rings[key+'Tip'+side]) return null;
      const {rows}=pieceResolution(piece,pieceLevel(features,piece,side));
      return Array.from({length:rows},(_,i)=>rings[key+i+side]);
    });
    if(!all[0] && !all[1]) continue;
    if(all[0] && all[1] && all[0].length===all[1].length && all[0][0].length===all[1][0].length && all[0].every(r=>r.length===all[0][0].length)) {
      limbLoft(all[0][0],all[0].slice(1).map(r=>[r,'head']),rings[key+'TipL'][0],false);
    } else for(const [i,side] of ['L','R'].entries()) if(all[i])
      pieceLoft(side,all[i],rings[key+'Tip'+side][0],'head');
  }
  if (features.tail) halfLoft(tailRows,tailRows.map(()=>'hips'),rings.tailTip[0]);
  for (const [name,ring] of Object.entries(rings)) {
    if (/^(claw|toeClaw)\d+[LR]$/.test(name)) {
      const side=name.at(-1), key=name.slice(0,-1), other=side==='L'?'R':'L';
      // A claw on a digit is part of the digit's own skin, made with it below.
      if (clawDigits(key.replace(/\d+$/,''),side)) continue;
      if(unpaired[ring[0]] || ring.length!==4 || rings[key+other]?.length!==4 || rings[key+'Ring1'+side] || rings[key+'Ring1'+other]) {
        const base=ring.slice(0,-1), rows=[base], part=vertexPart[base[0]];
        for(let j=1;rings[key+'Ring'+j+side];j++) rows.push(rings[key+'Ring'+j+side]);
        pieceLoft(side,rows,ring.at(-1),part);
        for(let j=1;j<base.length-1;j++) if(side==='L') face(base[0],base[j+1],base[j],part); else face(base[j],base[j+1],base[0],part);
        continue;
      }
    }
    if (!/^(claw|toeClaw|armFur|legFur)\d+L$|^(spike|mane|tailTuft)\d+$/.test(name)) continue;
    const part = vertexPart[ring[0]];
    // Each is closed underneath, so it is whole from every side.
    if (ring.length === 4) { const [a,b,c,tip] = ring; pair(a,b,tip,part); pair(b,c,tip,part); pair(c,a,tip,part); pair(a,c,b,part); }
    else { const [up,left,down,,tip] = ring; pair(up,left,tip,part); pair(left,down,tip,part); pair(up,down,left,part); }
  }
  for(const name of ['beard','moustache']) if(features[name]) {
    const part=features.face?'face':'head';
    for(let j=0;j<2;j++) {
      const lo=rings[name+j],hi=rings[name+(j+1)];
      for(let k=0;k<7;k++) {
        if(k<4) {face(lo[k],lo[k+1],hi[k+1],part);face(lo[k],hi[k+1],hi[k],part);}
        else {face(lo[k],lo[k+1],hi[k],part);face(lo[k+1],hi[k+1],hi[k],part);}
      }
    }
  }
  const faceDigit=[];
  for(const digit of digitRings) {
    const {side,rows,tip,part,index,kind}=digit, first=rows[0];
    const web=kind==='finger' && features['handWeb'+side];
    const emit=(a,b,c)=>{
      faceDigit[facePart.length]=digit;
      if(web) handFace(side,a,b,c);
      else if(side==='L') face(a,b,c,part); else face(c,b,a,part);
    };
    if(web) {
      const column=fingersOn(features,side)-index;
      const top=rings['handWebTop'+side], bottom=rings['handWebBottom'+side];
      bridgeRows([top[column],top[column+1],bottom[column+1],bottom[column]],first,emit);
    } else for(let j=1;j+1<first.length;j++) emit(first[0],first[j+1],first[j]);
    // A claw continues the digit: the digit's last ring closes onto the claw's base, a seam the
    // claw comes out of, and the claw's point ends it instead of the digit's own tip.
    const claw=digitClaw(kind,index,side), chain=claw ? [...rows,...claw.rows] : rows;
    for(let j=1;j<chain.length;j++) bridgeRows(chain[j-1],chain[j],emit);
    chain.at(-1).forEach((v,i,last)=>emit(v,last[(i+1)%last.length],claw ? claw.tip : tip));
  }
  // Detailed shafts and claws have their own measured polygon budget. Whole-part
  // subdivision still shapes the surrounding head, hand and foot.
  const authored=new Uint8Array(group.length);
  for(const [name,row] of Object.entries(rings)) {
    const piece=/^(horn|tusk|toeClaw|claw).*([LR])$/.exec(name);
    if(piece && pieceLevel(features,piece[1],piece[2])>1)
      for(const v of row) authored[v]=1;
  }
  const ownDetail=Uint8Array.from(facePart,(_,f)=>authored[indices[3*f]]);
  const vertices = group.length, triangles = indices.length/3;
  const result = { rings, ownDetail, hoofAngles, crown, crotch, mirror, unpaired, faceDigit,  groups, vertexGroup: Uint8Array.from(group), vertexPart, facePart,
    faces: Uint16Array.from(indices), bodyVertices, tail: !!features.tail, counts: { vertices, triangles },
    // Mouth points are part of the face, not a piece standing on it.
    ...(features.beard && {jaw:JAW}), ...(mouth && { twin: Uint16Array.from(twin), mouthVertices: vertices-beforeMouth, jaw: JAW }) };
  cached.set(cacheKey,result);
  return result;
}

const X = [1,0,0], Y = [0,1,0], Z = [0,0,1];
// Smooth a measured unbranched centreline through the existing shaping points.
function alongPiece(points,t) {
  const end=points.length-1, pos=Math.min(1,Math.max(0,t))*end;
  const i=Math.min(end-1,Math.floor(pos)), s=pos-i, s2=s*s,s3=s2*s;
  const a=points[Math.max(0,i-1)], b=points[i], c=points[i+1], d=points[Math.min(end,i+2)];
  return b.map((n,k)=>.5*(2*n+(-a[k]+c[k])*s+(2*a[k]-5*n+4*c[k]-d[k])*s2+(-a[k]+3*n-3*c[k]+d[k])*s3));
}
function pieceResolution(piece,level,round=true) {
  // Tusks start with four sides: three made a flat blade. Shaping saved on a three-sided tusk
  // (before `roundTusks`) is read on its own mesh and carried over.
  const horn=piece==='horn', start=horn?[3,4]:[2,round?4:3];
  // Seven seven-sided rings plus one extra sample on the middle ring make 93 triangles.
  const end=[7,7], t=(level-1)/3;
  return {rows:Math.round(start[0]+t*(end[0]-start[0])),sides:Math.round(start[1]+t*(end[1]-start[1]))};
}
const radians = degrees => degrees * Math.PI / 180;
const move = (p,a,d) => [p[0]+a[0]*d,p[1]+a[1]*d,p[2]+a[2]*d];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a => { const len = Math.hypot(a[0],a[1],a[2]); return [a[0]/len,a[1]/len,a[2]/len]; };
const between = (start,end,t) => move(start,sub(end,start),t);
const direction = (start,end) => unit(sub(end,start));
const reflect = p => [p[0],-p[1],p[2]];
const positiveW = (a,u,toward) => {
  const w = cross(a,u);
  return dot(w,toward) < 0 ? w.map(n => -n) : w;
};
const ringU = a => unit(move(X,a,-a[0]));
const signedPower = (x,e) => Math.sign(x)*Math.abs(x)**(2/e);
/** The middle joint of a two-part limb of lengths `a` and `b`, bent toward `pole`. */
function middleJoint(start,end,a,b,pole) {
  const span = sub(end,start), len = Math.hypot(span[0],span[1],span[2]), dir = span.map(n => n/len);
  const along = (a*a - b*b + len*len)/(2*len), side = unit(move(pole,dir,-dot(pole,dir)));
  return move(move(start,dir,along),side,Math.sqrt(Math.max(0,a*a - along*along)));
}

// Whether the segment between points p and q of the positions P passes through the inside of
// triangle a, b, c (point indices); touching does not count.
function segmentThrough(P,p,q,a,b,c) {
  const px=P[3*p], py=P[3*p+1], pz=P[3*p+2], ax=P[3*a], ay=P[3*a+1], az=P[3*a+2];
  const dx=P[3*q]-px, dy=P[3*q+1]-py, dz=P[3*q+2]-pz;
  const ex=P[3*b]-ax, ey=P[3*b+1]-ay, ez=P[3*b+2]-az, fx=P[3*c]-ax, fy=P[3*c+1]-ay, fz=P[3*c+2]-az;
  const hx=dy*fz-dz*fy, hy=dz*fx-dx*fz, hz=dx*fy-dy*fx, det=ex*hx+ey*hy+ez*hz;
  if (Math.abs(det)<1e-12) return false;
  const sx=px-ax, sy=py-ay, sz=pz-az, u=(sx*hx+sy*hy+sz*hz)/det;
  if (u<1e-6 || u>1-1e-6) return false;
  const kx=sy*ez-sz*ey, ky=sz*ex-sx*ez, kz=sx*ey-sy*ex, v=(dx*kx+dy*ky+dz*kz)/det;
  if (v<1e-6 || u+v>1-1e-6) return false;
  const t=(fx*kx+fy*ky+fz*kz)/det;
  return t>1e-6 && t<1-1e-6;
}
/** Whether two triangles (point indices into the positions P) pass through each other. */
function trianglesCross(P,[a0,a1,a2],[b0,b1,b2]) {
  return segmentThrough(P,a0,a1,b0,b1,b2) || segmentThrough(P,a1,a2,b0,b1,b2) || segmentThrough(P,a2,a0,b0,b1,b2) ||
    segmentThrough(P,b0,b1,a0,a1,a2) || segmentThrough(P,b1,b2,a0,a1,a2) || segmentThrough(P,b2,b0,a0,a1,a2);
}
/** The box around points of the positions P by index: [x low, y low, z low, x high, y high, z high]. */
function boxOf(P,indices,box=new Float64Array(6)) {
  box.fill(Infinity,0,3); box.fill(-Infinity,3,6);
  for (const i of indices) for (let k=0;k<3;k++) {
    const n=P[3*i+k];
    if (n<box[k]) box[k]=n;
    if (n>box[k+3]) box[k+3]=n;
  }
  return box;
}
const boxesMeet=(a,b) => a[0]<=b[3] && b[0]<=a[3] && a[1]<=b[4] && b[1]<=a[4] && a[2]<=b[5] && b[2]<=a[5];

function bodyJoints(p) {
  const legLen = p.thighLength+p.shinLength, lateral = (p.stanceWidth-p.hipJointWidth)/2;
  // Knee bend lowers the hips and sets the ankles behind them, as a hoofed leg stands.
  const setback = .45*p.crouch*p.shinLength, reach = legLen*(.998-.22*p.crouch);
  const rise2 = reach*reach-lateral*lateral-setback*setback;
  const hipZ = p.ankleHeight + Math.sqrt(rise2 < .04*reach*reach ? .25*reach*reach : rise2);
  const hipMid = [0,0,hipZ], hipL = [0,p.hipJointWidth/2,hipZ], ankleL = [-setback,p.stanceWidth/2,p.ankleHeight];
  const bow = radians(p.bow);
  const kneeL = middleJoint(hipL,ankleL,p.thighLength,p.shinLength,[Math.cos(bow),Math.sin(bow),0]);
  const lean = radians(p.hunch), shoulderMid = move(hipMid,[Math.sin(lean),0,Math.cos(lean)],p.torsoLength);
  // Blizzard hangs the arms behind the middle of a deep chest.
  const shoulderL = [shoulderMid[0]-.17*p.chestDepth,p.shoulderJointWidth/2,shoulderMid[2]];
  // Arms hang as Blizzard's do: a little out and back, the forearm coming forward from the elbow.
  const out = radians(p.armAngle), bend = radians(16);
  const upper = unit([-.07,Math.sin(out),-Math.cos(out)]);
  const fore = unit([Math.sin(bend),Math.sin(.7*out)*Math.cos(bend),-Math.cos(.7*out)*Math.cos(bend)]);
  const elbowL = move(shoulderL,upper,p.upperArmLength), wristL = move(elbowL,fore,p.forearmLength);
  const handTipL = move(wristL,fore,p.handLength);
  const headPivot = move(move(shoulderMid,X,p.headForward),Z,p.neckLength);
  const joints = {hipMid,shoulderMid,headPivot,ankleL,hipL,kneeL,shoulderL,wristL,elbowL,handTipL};
  for (const [key,point] of Object.entries(joints)) if (key.endsWith('L')) joints[key.slice(0,-1)+'R'] = reflect(point);
  return joints;
}

const bulkKeys = ['shoulderThickness','upperArmThickness','elbowThickness','forearmThickness','wristThickness',
  'thighThickness','kneeThickness','calfThickness','ankleThickness','chestWidth','chestDepth','neckWidth','neckDepth'];

const frameKeys = ['shoulderJointWidth','chestWidth','waistWidth','hipsWidth','hipJointWidth','stanceWidth'];

/**
 * The body a recipe makes. A part whose Mirror is off can have sliders of its own on the right side
 * (`recipe.sides.R`). The pieces that are built a side at a time (ears, horns, tusks, hands, feet,
 * the belly) read them as they are built; any other slider of a part makes the body once with each
 * side's values, and each half of the skin comes from its own side, the middle between them.
 */
export function buildBody(recipe, features = bodyFeatures(recipe.params,recipe.sides?.R,recipe.polygons)) {
  const right=recipe.sides?.R || {}, own={}, halves={};
  for (const [key,value] of Object.entries(right)) {
    if (builtBySide(key)) own[key]=value;
    else if (Number.isFinite(value) && value!==recipe.params[key]) halves[key]=value;
  }
  if (Object.keys(own).length===Object.keys(right).length) return buildSide(recipe,features);
  const shared={...recipe,sides:{R:own}};
  if (!Object.keys(halves).length) return buildSide(shared,features);
  return joinHalves(buildSide(shared,features),buildSide({...shared,params:{...recipe.params,...halves}},features));
}

// Pieces on the middle of the body: they come whole from between the two sides.
const MIDDLE_ROWS = /^(tail\d+|tailEnd\d|tailTip|tailTuft\d+|spike\d+|mane\d+|beard\d+|moustache\d+)$/;
function joinHalves(left, right) {
  const count=left.counts.vertices, positions=new Float32Array(left.positions), frames=new Float32Array(left.frames);
  const middle=new Set(Object.entries(left.rings).filter(([name]) => MIDDLE_ROWS.test(name)).flatMap(([,row]) => row));
  // Which side's body each point comes from: the left one (+y), the right one, or between them.
  const from=new Int8Array(count);
  for (let v=0; v<count; v++) {
    const y=left.positions[3*v+1];
    from[v]=middle.has(v) || (left.mirror[v]===v && !left.unpaired?.[v]) || y===0 ? 0 : y>0 ? 1 : -1;
    if (from[v]<0) { positions.set(right.positions.subarray(3*v,3*v+3),3*v); frames.set(right.frames.subarray(9*v,9*v+9),9*v); }
    else if (!from[v]) for (let k=0; k<3; k++) positions[3*v+k]=(left.positions[3*v+k]+right.positions[3*v+k])/2;
  }
  const pick=(name,a,b) => name.endsWith('L') ? a : name.endsWith('R') ? b : a.map((n,k) => (n+b[k])/2);
  const nodes=left.nodes.map((node,i) => ({...node,pivot:pick(node.name,node.pivot,right.nodes[i].pivot)}));
  const joints=Object.fromEntries(Object.entries(left.joints).map(([key,point]) => [key,pick(key,point,right.joints[key])]));
  let height=0;
  for (let i=2; i<positions.length; i+=3) height=Math.max(height,positions[i]);
  const neckTop=left.neckTop && left.rings.T7.map((v,k) => from[v]<0 ? right.neckTop[k] : from[v] ? left.neckTop[k] : left.neckTop[k].map((n,j) => (n+right.neckTop[k][j])/2));
  let bumps=left.bumps;
  if (bumps) bumps=Object.fromEntries(Object.entries(bumps).map(([id,bump]) => {
    const other=right.bumps?.[id] || bump, side=v => from[v]<0 ? other : bump;
    const weights=new Map([...new Set([...bump.weights.keys(),...other.weights.keys()])].map(v => [v,side(v).weights.get(v) || 0]));
    return [id,{...bump,weights,picks:new Set([...bump.picks].filter(v => from[v]>=0).concat([...other.picks].filter(v => from[v]<=0)))}];
  }));
  return {...left,positions,frames,nodes,joints,height,neckTop,bumps,uvs:placeholderUVs(positions),
    gripHandles:{...left.gripHandles,...(right.gripHandles?.R && {R:right.gripHandles.R})},
    normals:bodyNormals(positions,left.faces,left.twin)};
}

// Picture coordinates until the body is unwrapped: straight across from the front.
function placeholderUVs(positions) {
  let halfWidth=0,height=0,low=Infinity;
  for (let i=0;i<positions.length;i+=3) {
    halfWidth=Math.max(halfWidth,positions[i+1]); height=Math.max(height,positions[i+2]); low=Math.min(low,positions[i+2]);
  }
  const uvs=new Float32Array(positions.length/3*2);
  for (let v=0;v<positions.length/3;v++) {
    uvs[2*v]=.5+positions[3*v+1]/(2*halfWidth); uvs[2*v+1]=1-(positions[3*v+2]-low)/(height-low);
  }
  return uvs;
}

function buildSide(recipe, features) {
  const { detail, scale } = recipe, p = { ...recipe.params };
  for (const key of bulkKeys) p[key] *= p.bulk;
  // Frame narrows or widens the body across: shoulders, chest, waist, hips and stance together.
  for (const key of frameKeys) p[key] *= p.frame ?? 1;
  // Legs trades length between the legs and the upper body, so the body keeps its height.
  const legs = p.legs ?? 1, longer = (legs-1)*(p.thighLength+p.shinLength);
  p.thighLength *= legs; p.shinLength *= legs;
  p.torsoLength = Math.max(.5*p.torsoLength,p.torsoLength-longer);
  // Hips and waist each have a length of their own: the torso grows with them, and the spine's
  // places (a share of the way from hips to shoulders) move to keep the chest its own length.
  const hipsLength = p.hipsLength ?? 1, waistLength = p.waistLength ?? 1;
  let along = t => t;
  if (hipsLength !== 1 || waistLength !== 1) {
    const hipsShare = .31*hipsLength, waistShare = .23*waistLength, total = hipsShare+waistShare+.46;
    p.torsoLength *= total;
    along = t => (t <= .31 ? t/.31*hipsShare : t <= .54 ? hipsShare+(t-.31)/.23*waistShare : hipsShare+waistShare+(t-.54)/.46*.46)/total;
  }
  const topology = buildTopology(detail,features);
  const { rings, counts, mirror, faces } = topology;
  const positions = new Float32Array(counts.vertices*3), frames = new Float32Array(counts.vertices*9);
  const rightParams={...p,...recipe.sides?.R};
  const digitTips={};
  // The handle a jointed hand closes around (Grip gap), per side, in the left side's frame.
  const gripHandles={};
  const joints = bodyJoints(p);
  const {hipMid,hipL,ankleL,kneeL,shoulderMid,shoulderL,elbowL,wristL,handTipL,headPivot} = joints;
  const h = BODY_DETAILS[detail].columns;
  // The spine runs straight from hips to shoulders; a hunch rounds the back out behind that line.
  const lean = radians(p.hunch), backward = [-Math.cos(lean),0,Math.sin(lean)];
  const spine = s => { const t = along(s); return move(between(hipMid,shoulderMid,t),backward,.012*p.hunch*p.torsoLength*Math.sin(Math.PI*t)*.35); };
  // Each left-side sample writes its reflected partner. The frame is
  // (axis, radial, axis × radial), so its third vector changes handedness.
  let writingSide=null;
  function sample(v,x,y,z,center,axis,u,single=false) {
    const m=mirror[v], offset=3*v, f=9*v;
    y = !writingSide && m===v ? 0 : Math.max(0,y);
    positions[offset]=x*scale; positions[offset+1]=y*scale; positions[offset+2]=z*scale;
    let rx=x-center[0], ry=y-center[1], rz=z-center[2];
    const along=rx*axis[0]+ry*axis[1]+rz*axis[2];
    rx-=along*axis[0]; ry-=along*axis[1]; rz-=along*axis[2];
    const len=Math.sqrt(rx*rx+ry*ry+rz*rz);
    if (single || len<1e-6) [rx,ry,rz]=u;
    else { rx/=len; ry/=len; rz/=len; }
    frames.set(axis,f); frames[f+3]=rx; frames[f+4]=ry; frames[f+5]=rz;
    frames[f+6]=axis[1]*rz-axis[2]*ry; frames[f+7]=axis[2]*rx-axis[0]*rz; frames[f+8]=axis[0]*ry-axis[1]*rx;
    if (writingSide) {
      if(writingSide==='R') {
        positions[offset+1]=-positions[offset+1];
        for(const n of [1,4,6,8]) frames[f+n]=-frames[f+n];
      }
    } else if (m!==v) {
      const o=3*m, g=9*m;
      positions[o]=positions[offset]; positions[o+1]=-positions[offset+1]; positions[o+2]=positions[offset+2];
      for (let i=0;i<9;i++) frames[g+i]=(i===1||i===4||i===6||i===8) ? -frames[f+i] : frames[f+i];
    }
  }
  const cap = (v,pt,a,u) => sample(v,...pt,pt,a,u,true);

  // ------------------------------------------------------------ trunk
  const HW=p.hipsWidth, HD=p.hipsDepth, WW=p.waistWidth, WD=p.waistDepth, CW=p.chestWidth, CD=p.chestDepth;
  const NW=p.neckWidth, ND=p.neckDepth, ST=p.shoulderThickness, sq=p.trunkSquare;
  // A bust stands on the ribs: the chest muscle's own shelf is not under it.
  const pecs = p.bust > 0 ? 0 : p.pecs;
  const neckBase = move(move(shoulderMid,X,.35*p.headForward),Z,.20*ST+.25*p.neckLength);
  // [centre, half width, front depth, back depth]
  const wedge=features.bellyDome ? 0 : p.belly;
  const trunk = [
    [spine(0), HW/2, .50*HD, .50*HD+p.rear],
    [spine(.20), (.55*HW+.45*WW)/2, (HD+WD)/4+.9*wedge, (HD+WD)/4+.55*p.rear],
    [spine(.42), WW/2, WD/2+.55*wedge, WD/2],
    [spine(.66), CW/2, CD/2+.45*pecs, .50*CD],
    [spine(.84), 0, CD/2+pecs, .54*CD],
    [shoulderMid, 0, .34*CD+.12*ND, .47*CD],
    [neckBase, NW/2+p.traps*p.shoulderJointWidth/2, .60*ND, .72*ND],
    [move(headPivot,X,-.02*p.headDepth), NW/2, ND/2, ND/2],
  ];
  const drop=.5*p.thighThickness, crotchZ=hipMid[2]-drop;
  const upperArm=direction(shoulderL,elbowL), fore=direction(elbowL,wristL);
  // The armhole sits on the side of the chest; the shoulder ball hangs outside it.
  const holeCenter=[shoulderL[0],Math.min(CW/2,shoulderL[1]-.20*ST),shoulderL[2]-.22*ST];
  const holeNormal=unit(move([0,.8,0],upperArm,.2)), holeW=positiveW(holeNormal,X,Z);
  const holeX=.53*ST, holeUp=.42*ST;
  for (let r=0;r<trunk.length;r++) {
    const [center,half,front,back]=trunk[r], ring=rings[TRUNK[r]], exponent=r<6?sq:2.2;
    for (let k=0;k<=h+1;k++) {
      const angle=Math.PI*k/(h+1), c=signedPower(Math.cos(angle),exponent);
      let x=center[0]+(c>=0?front:back)*c, y=half*signedPower(Math.sin(angle),exponent), z=center[2];
      if (r===0 && (k===0 || k===h+1)) {
        x=k===0?.80*front:-.86*back; z=crotchZ+(k===0?.55:.78)*drop;
      } else if ((r===HOLE || r===HOLE+1) && k>0 && k<=h) {
        const phi=(r===HOLE+1?1:-1)*Math.PI*(k-.5)/h;
        [x,y,z]=move(move(holeCenter,X,holeX*Math.cos(phi)),holeW,holeUp*Math.sin(phi));
      }
      // Between the two sides of a bust the middle of the chest follows them a little.
      if (r === HOLE-1 && k === 0) x += .15*bustSize(p.bust);
      sample(ring[k],x,y,z,center,Z,X);
    }
  }
  let bustMeasure=null;
  if (rings.TB) {
    // The line under the bust follows the ribs, halfway between the waist and the chest.
    const [low,high]=[trunk[2],trunk[3]], center=spine(.53), mid=n => .5*low[n]+.5*high[n];
    const under=[center,mid(1),mid(2)];
    for (let k=0;k<=h+1;k++) {
      const angle=Math.PI*k/(h+1), c=signedPower(Math.cos(angle),sq);
      sample(rings.TB[k],center[0]+(c>=0?under[2]:mid(3))*c,under[1]*signedPower(Math.sin(angle),sq),center[2],center,Z,X);
    }
    // The chest's own front at a place on it, which is what a mound stands on: round up to the
    // chest line, and from there up to the straight line from the collar to the armhole. That line
    // is the top of the mound's place: on broad shoulders the armhole hangs low, and a mound that
    // rose past it would fold the skin between them.
    const zLow=center[2], zChest=high[0][2];
    const round=(row,y) => row[0][0]+row[2]*(1-Math.min(1,Math.max(0,y)/row[1])**sq)**(1/sq);
    const placed=v => [0,1,2].map(n => positions[3*v+n]/scale);
    const collar=placed(rings[TRUNK[HOLE]][0]), armhole=placed(rings[TRUNK[HOLE]][1]);
    const top=(y,n) => collar[n]+(armhole[n]-collar[n])*Math.min(1,y/Math.max(1e-3,armhole[1]));
    // The mound keeps a place of its own however low the armhole hangs: never under the chest line.
    const roof=y => Math.max(top(y,2),zChest);
    const wall=(y,z) => {
      const chest=round(high,y);
      if (z<=zChest) { const t=Math.max(0,(z-zLow)/(zChest-zLow)); return round(under,y)*(1-t)+chest*t; }
      const t=Math.min(1,(z-zChest)/Math.max(1e-3,top(y,2)-zChest));
      return chest*(1-t)+top(y,0)*t;
    };
    // A mound: fullest a little under its middle, a long slope down to the tip from above and a
    // short turn back to the ribs under it, and it stands apart from the other side.
    // A fuller bust is a bigger mound too, and a mound stays about as wide as it is high.
    const yRest=BUST.aside*CW/2, zRest=zLow+BUST.middle*(roof(yRest)-zLow);
    const bust=bustSize(p.bust), grown=Math.min(BUST.grown[1],BUST.grown[0]+BUST.grows*bust/CD);
    // Past `full` the mound keeps growing with the bust: wider, and lower under its middle. Above
    // it, it never rises past the line from the collar to the armhole, where the skin would fold.
    const beyond=Math.max(1,bust/BUST.full);
    const up=Math.min(.95,BUST.up*grown*beyond), down=Math.min(.95,BUST.down*grown)*(zRest-zLow)*beyond;
    const autoWide=Math.min(BUST.wide*grown*CW/2*beyond,BUST.round*(up*(roof(yRest)-zRest)+down)/2);
    // Bust width and height start by following the chest (zero); once set they are the mound's own,
    // whatever the chest does. Lift and gap move the mound on the chest.
    const autoHigh=down+up*Math.max(0,roof(yRest)-zRest), share=autoHigh>0 ? down/autoHigh : .5;
    bustMeasure={bustWidth:2*autoWide,bustHeight:autoHigh};
    const wide=p.bustWidth>0 ? p.bustWidth/2 : autoWide, tall=p.bustHeight>0 ? p.bustHeight : 0;
    // A mound that reaches the side of the chest needs room there too.
    const own=p.bustWidth>0 || p.bustHeight>0 || !!p.bustLift || !!p.bustGap || beyond>1 || yRest+wide>BUST.reach*CW/2;
    // A wide mound grows toward the side of the chest, not past the middle: the two sides never meet.
    const yMid=yRest+.5*(p.bustGap ?? 0), zMid=zRest+(p.bustLift ?? 0), inner=Math.min(wide,BUST.inside*Math.max(0,yMid));
    const below=tall ? tall*share : down, above=y => tall ? tall*(1-share) : up*Math.max(0,roof(y)-zMid), aboveMid=above;
    rings.bustL.forEach((v,i) => {
      const angle=radians(BUST.around[i]), cos=Math.cos(angle), sin=Math.sin(angle);
      const y=yMid+(cos<0 ? inner : wide)*cos, z=zMid+(sin<0?below:above(y))*sin;
      const full=sin<0 ? BUST.under+(BUST.side-BUST.under)*(1+sin) : BUST.side+(BUST.over-BUST.side)*sin;
      sample(v,wall(y,z)+bust*(cos<0 ? full+(BUST.inner-BUST.side)*-cos : full),y,z,high[0],Z,X);
    });
    const tipY=yMid+BUST.turn*bust, tipZ=zMid-BUST.drop*(zRest-zLow)*(tall && down>0 ? below/down : 1);
    sample(rings.bustTipL[0],wall(tipY,tipZ)+bust,tipY,tipZ,high[0],Z,X);
    // A mound of its own size or place, or one grown past `full`, can reach past the chest points
    // around it. They move out to frame it with `room` to spare: the line under it below, the
    // armhole line above (the middle of the chest only up or down) and the side of the chest beside
    // it, so the skin between them never folds.
    if (own) {
      const mound=[...rings.bustL,rings.bustTipL[0]].map(v => [positions[3*v+1]/scale,positions[3*v+2]/scale]);
      const spare=(BUST.room-1)*Math.max(wide,.5*(below+aboveMid(yMid)));
      const yOut=Math.max(...mound.map(m => m[0]))+spare, zLowest=Math.min(...mound.map(m => m[1]))-spare;
      const zHighest=Math.max(...mound.map(m => m[1]))+spare;
      const c=Math.min(2,h-1), under=rings.TB, chestRow=rings[TRUNK[HOLE-1]], topRow=rings[TRUNK[HOLE]];
      const side=positions[3*chestRow[c]+1]/scale, widen=Math.max(1,yOut/Math.max(1e-3,side));
      const frame=(v,z) => {
        const y=positions[3*v+1]/scale*widen;
        sample(v,wall(y,z),y,z,high[0],Z,X);
      };
      for (let k=0;k<=c;k++) {
        frame(under[k],Math.min(positions[3*under[k]+2]/scale,zLowest));
        frame(topRow[k],Math.max(positions[3*topRow[k]+2]/scale,zHighest));
      }
      frame(chestRow[c],positions[3*chestRow[c]+2]/scale);
    }
  }
  const bellyMeasure={bellyWidth:1.28*WW,bellyHeight:1.18*(shoulderMid[2]-hipMid[2])};
  // The belly is a bump on the skin. Its own edit (the piece tools: move, turn, size) and a side of
  // its own (Mirror off on the waist or hips) reshape the bump itself; without them it is built as
  // it always was. `bump` keeps where it stands out, for picking it on the stage.
  const bellyEdit=recipe.pieces?.belly, bellyRight=['belly','bellyHeight','bellyWidth','bellyDrop'].some(key => rightParams[key]!==p[key]);
  const BELLY_ROWS=[['T0',0],['T1',.20],['T2',.42],['TB',.53],['T3',.66],['T4',.84]];
  const fall=d=>Math.abs(d)>=1 ? 0 : .5+.5*Math.cos(Math.PI*d);
  let bump=null;
  if(features.bellyDome && p.belly && !bellyEdit && !bellyRight) {
    const wide=(p.bellyWidth || bellyMeasure.bellyWidth)/2, tall=(p.bellyHeight || bellyMeasure.bellyHeight)/2;
    const center=spine(.38);
    bump={weights:new Map(),push:X,reach:tall,stands:[]};
    for(const [name,t] of BELLY_ROWS) {
      const row=rings[name];
      if(!row) continue;
      for(let k=0;k<row.length;k++) {
        const v=3*row[k], front=Math.max(0,Math.cos(2*Math.PI*Math.min(k,row.length-k)/row.length));
        const dz=(positions[v+2]/scale-center[2])/tall;
        const weight=fall(dz)*fall(positions[v+1]/(scale*wide))*front;
        positions[v]+=scale*p.belly*weight;
        positions[v+2]-=scale*Math.min(.25*tall,Math.abs(p.belly))*(p.bellyDrop || 0)*weight*(1-t);
        if(weight>0) { bump.weights.set(row[k],weight); bump.stands.push([row[k],Math.abs(p.belly)*weight]); }
      }
    }
  } else if(features.bellyDome && (p.belly || rightParams.belly || bellyEdit)) {
    bump=bellyBump(p,rightParams,bellyEdit);
  }
  function bellyBump(left,right,edit) {
    // Each side's own Size, Height, Width and Drop. Each half of the bump reaches its own side's
    // width, so a wider left side grows only the left half. Near the middle the other sliders ease
    // from one side's value to the other's, so the two halves meet without a crease.
    const half=q => ({amount:q.belly || 0,wide:(q.bellyWidth || bellyMeasure.bellyWidth)/2,tall:(q.bellyHeight || bellyMeasure.bellyHeight)/2,drop:q.bellyDrop || 0});
    const L=half(left), R=half(right), size=edit?.size ?? 1, shift=edit?.move ?? [0,0,0], turn=edit?.turn ?? [0,0,0,1];
    const acrossL=size*L.wide, acrossR=size*R.wide, middle=shift[1];
    // Moved sideways the bump goes round the body: it faces and pushes out where its middle is.
    const around=Math.asin(Math.max(-1,Math.min(1,middle/(WW/2)))), c=Math.cos(around), s=Math.sin(around);
    const [px,py,pz]=turnPoint(turn,X), push=[px*c-py*s,px*s+py*c,pz];
    // A turn about the way it pushes leans the bump; the rest of a turn tilts the way it pushes.
    const aside=turnPoint(turn,Y), lean=Math.hypot(aside[1],aside[2]) || 1, sy=aside[1]/lean, sz=aside[2]/lean;
    const center=spine(.38), cz=center[2]+shift[2];
    const result={weights:new Map(),push,reach:size*(L.tall+R.tall)/2,stands:[]};
    for(const [name,t] of BELLY_ROWS) {
      const row=rings[name];
      if(!row) continue;
      for(let k=0;k<row.length;k++) {
        const v=3*row[k], angle=2*Math.PI*(k<=row.length/2 ? k : k-row.length)/row.length;
        const front=Math.max(0,Math.cos(angle-around));
        const dy=positions[v+1]/scale-middle, dz=positions[v+2]/scale-cz;
        const u=dy*sy+dz*sz, w=dz*sy-dy*sz, across=u>=0 ? acrossL : acrossR, t=across>0 ? u/across : 0;
        const blend=Math.max(0,Math.min(1,2*t+.5)), share=blend*blend*(3-2*blend);
        const amount=size*(R.amount+(L.amount-R.amount)*share)+shift[0], tall=size*(R.tall+(L.tall-R.tall)*share);
        const drop=R.drop+(L.drop-R.drop)*share;
        const weight=tall>0 && across>0 ? fall(w/tall)*fall(t)*front : 0;
        if(!weight) continue;
        for(let n=0;n<3;n++) positions[v+n]+=scale*amount*weight*push[n];
        positions[v+2]-=scale*Math.min(.25*tall,Math.abs(amount))*drop*weight*(1-t);
        result.weights.set(row[k],weight); result.stands.push([row[k],Math.abs(amount)*weight]);
      }
    }
    return result;
  }
  // Where the belly clearly stands out: a click there picks it (its middle half, and out by more than
  // a twenty-fifth of the waist's depth).
  if(bump) bump.picks=new Set(bump.stands.filter(([v,out]) => bump.weights.get(v)>=.5 && out>=.04*WD).map(([v]) => v));
  if(features.ringOrder) keepRingsInOrder();
  // Up each column of the trunk, from the hips to the shoulders, every ring stays above the one under
  // it. When a ring hangs down past the rings under it (an armhole below the chest under a thick
  // shoulder), the rings between the hips and it move down together, spaced as they were, so the skin
  // there is not squeezed into a thin crease. A ring still out of order (a belly dropped past the hips)
  // is then moved straight up or down, clear of its neighbour by a small gap. A column in order stays
  // as it is. The hips' and shoulders' rings stay; when the column is short the gap shrinks.
  function keepRingsInOrder() {
    const names=['T0','T1','T2','TB','T3',TRUNK[HOLE],TRUNK[HOLE+1]].filter(name => rings[name]);
    // The trunk's rings lie level (a hunch leans the spine, not the rings): up is straight up.
    const axis=Z, gap=.05*p.torsoLength*scale, count=names.length-1;
    const along=v => positions[3*v]*axis[0]+positions[3*v+1]*axis[1]+positions[3*v+2]*axis[2], moved=new Map();
    for(let k=0;k<rings.T0.length;k++) {
      const column=names.map(name => rings[name][k]), at=column.map(along);
      const room=Math.min(gap,(at[count]-at[0])/(2*count));
      if(!(room>0)) continue;
      const wanted=at.slice();
      // The rings under a ring that reaches down into them (the armhole's or the bust's lowest ring;
      // the shoulders' ring stays the top) shrink toward the hips, the highest going twice as fast as
      // that ring comes down, until they are evenly spaced up to it. No jump: a ring that only just
      // nearly touches moves nothing.
      for(let top=count-1;top>1;top--) {
        const high=Math.max(...wanted.slice(1,top)), safe=wanted[top]-room/4;
        const even=wanted[0]+(wanted[top]-wanted[0])*(top-1)/top;
        if(!(high>safe) || !(safe>wanted[0]+room)) continue;
        const to=Math.max(Math.min(even,safe),safe-(high-safe));
        for(let r=1;r<top;r++) wanted[r]=wanted[0]+(wanted[r]-wanted[0])*(to-wanted[0])/(high-wanted[0]);
      }
      // A ring that keeps a little room is left where it is; one that crosses or nearly touches gets the gap.
      for(let r=count-1;r>0;r--) if(wanted[r+1]-wanted[r]<room/4) wanted[r]=wanted[r+1]-room;
      for(let r=1;r<count;r++) if(wanted[r]-wanted[r-1]<room/4) wanted[r]=wanted[r-1]+room;
      for(let r=1;r<count;r++) if(wanted[r]!==at[r]) {
        const v=column[r], d=wanted[r]-at[r];
        for(let n=0;n<3;n++) positions[3*v+n]+=d*axis[n];
        moved.set(v,d);
      }
    }
    // A bust's mound goes with the chest points around it, the nearest the most.
    if(rings.bustL && moved.size) for(const side of ['L','R']) {
      const edge=rings.bustEdgeL.map(v => side==='L' ? v : mirror[v]), own=new Set(edge);
      for(const v of [...rings['bust'+side],...rings['bustTip'+side].filter(v => !moved.has(v) && !own.has(v))]) {
        let sum=0,total=0;
        for(const e of edge) {
          const w=1/Math.max(1e-6,(positions[3*v]-positions[3*e])**2+(positions[3*v+1]-positions[3*e+1])**2+(positions[3*v+2]-positions[3*e+2])**2);
          sum+=w*(moved.get(e) || 0); total+=w;
        }
        for(let n=0;n<3;n++) positions[3*v+n]+=sum/total*axis[n];
      }
    }
  }
  cap(topology.crotch,[0,0,crotchZ],Z,X);

  // ------------------------------------------------------------ head (built upright, then tilted about its pivot)
  const D=p.headDepth, W=p.headWidth, HH=p.headHeight, tilt=radians(p.headTilt);
  const cosT=Math.cos(tilt), sinT=Math.sin(tilt);
  const headPoint = (x,y,z) => [headPivot[0]+x*cosT+z*sinT, y, headPivot[2]-x*sinT+z*cosT];
  const headAxis=[sinT,0,cosT], headU=[cosT,0,-sinT];
  const hx=.10*D, zb=-.10*HH;
  // [centre x, centre z, half width, front depth, back depth]
  const head = [
    [hx+.05*D+.40*p.snout, zb+.14*HH, .46*W*p.jaw, .40*D+.55*p.snout, .34*D],
    [hx+.02*D+.25*p.snout, zb+.42*HH, .50*W, .49*D+.55*p.snout, .50*D],
    [hx, zb+.68*HH, .49*W, .46*D, .50*D],
    [hx-.03*D, zb+.90*HH, .35*W, .33*D, .38*D],
  ];
  let lipCorner=null, jawPivot=features.beard?headPoint(hx-.12*D,0,zb+.44*HH):null;
  if (rings.F0) {
    const fine=!!features.fine, layout=HEADS[fine ? 'fine' : 'plain'], edge=layout.face(0).length-1;
    // The simple head's outline at any height, so both heads answer to the same head sliders.
    const stops=[.14,.42,.68,.90];
    const outline = s => {
      const i=s<=stops[1]?0:s<=stops[2]?1:2, t=(s-stops[i])/(stops[i+1]-stops[i]);
      return head[i].map((value,n) => value+(head[i+1][n]-value)*t);
    };
    const nose=p.noseLength, noseHalf=p.noseWidth/2, bridge=p.noseBridge, eye=p.eyeDepth, bone=p.cheekbones;
    const cheek=p.cheeks, mouthHalf=p.mouthWidth/2, lips=p.lips, slope=p.forehead, brow=p.brow;
    // Per ring: how far each front column comes forward (columns 0 to 4). Read down a column for
    // a profile line: the middle column is chin, lower lip, mouth, under the nose, nose tip,
    // nose ridge, bridge, brow, forehead; the next ones run through the nose wing and the eye.
    // The mouth and the nose stand on a low block of their own, so the cheeks fall back beside it.
    const block=.03*D;
    const forward=[
      [.03*D,.02*D,0,0,0],
      [block+.9*lips,block+.65*lips,.5*block,.5*cheek,.4*cheek],
      [block+.15*lips,block+.1*lips,.4*block-.3*lips,.6*cheek,.5*cheek],
      [block+.25*nose+.4*lips,block+.1*nose+.3*lips,.6*block,.25*cheek,.1*cheek],
      [nose,.3*nose,.1*bone,.3*bone,.1*bone],
      [.6*nose+.4*bridge,.1*nose,.2*bone,.6*bone,.3*bone],
      [bridge,-eye,-.8*eye,-.3*eye,0],
      [.6*brow+.4*bridge,brow,brow,.7*brow,.2*brow],
      [slope+.02*D,slope+.02*D,slope+.02*D,.6*slope+.01*D,.2*slope],
      [0,0,0,0,0],
    ];
    // Per ring: how far each front column moves out to the side.
    const outward=[
      [0,0,0,0,0],
      [0,0,0,.55*cheek,.65*cheek],
      [0,0,0,.55*cheek,.65*cheek],
      [0,0,0,0,0],
      [0,0,0,.2*bone,.3*bone],
      [0,0,0,.5*bone,.8*bone],
      [0,0,0,.1*bone,.3*bone],
      [0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],
    ];
    if (!fine) {
      // The plain face has one row for the mouth and none under the eye: its mouth line carries
      // the lip, and the cheekbone sits on the row of the nose tip.
      forward[2][0]=forward[1][0];
      for (const c of [3,4]) { forward[4][c]=forward[5][c]; outward[4][c]=outward[5][c]; }
    }
    // Points that sit at a set distance from the middle: the lips, the mouth corner, the nose wing.
    const placed=[null,[null,.55*mouthHalf],[null,.5*mouthHalf,mouthHalf],[null,.8*noseHalf],[null,noseHalf],[null,.6*noseHalf]];
    const chinDrop=[1,.8,.4,.1];
    // The jaw line climbs from the chin to under the ear, and the skull meets the neck higher
    // still: the lowest rings rise toward the back, each one less than the one below it.
    const rise=[0,0,0,.04,.10,.14,.15,.15];
    // The chin is narrower than the jaw behind it.
    const taper=[[1,.62,.70,.82,.94],[1,1,.86,.90,.97],[1,1,1,.95,.99]];
    // The brows dip toward the nose.
    const dip=[.02,.012];
    const lip=[];
    const faceWidth=p.faceWidth ?? 1, faceDepth=p.faceDepth ?? 1, faceLength=p.faceLength ?? 1, corners=p.mouthCorners ?? 0;
    const eyeZ=outline(FACE_HEIGHTS[6])[1];
    for (const r of layout.rows) {
      let [cx,cz,half,front,back]=outline(FACE_HEIGHTS[r]);
      // A skull is round on top: the simple head's outline is pinched at this height.
      if (r===8) { half*=1.08; front*=1.12; back*=1.06; }
      if (r===9) { half*=1.04; front*=1.08; }
      const center=headPoint(cx,0,cz), ring=rings[FACE[r]];
      let inner=0;
      // A face row has the face's columns only; `c` is a column of FACE_AZIMUTHS, `at` its place on this ring.
      [...layout.face(r),...(ring.length>2*edge+1 ? layout.back : [])].forEach((c,at) => {
        // The face is flatter across than the back of the skull is round.
        const angle=radians(between2(FACE_AZIMUTHS,c)), power=c<5?3:2.4, cs=signedPower(Math.cos(angle),power);
        let x=cx+(cs>=0?front:back)*cs, y=half*signedPower(Math.sin(angle),power), z=cz;
        if (r<4) z+=between2(rise,c)*HH*(1-r/4);
        if (c<5) {
          if (taper[r]) y*=taper[r][c];
          x+=forward[r][c]; y+=outward[r][c];
          if (placed[r]?.[c] != null) y=placed[r][c];
          if (r===0) z-=(chinDrop[c]||0)*p.chin;
          if (r===4 && c===0) z+=p.noseTip;
          if (r===7) z-=(dip[c]||0)*HH;
          // A wide mouth or nose pushes the points beside it outward instead of folding over them.
          if (c>0) y=Math.max(y,inner+.06*half);
          inner=y;
        }
        // Width, Length and Depth of the face: below the brow, never flat (the sliders stop at 40%).
        if (c<5 && r<8) {
          const reach=(r<7 ? 1 : .5)*(c<4 ? 1 : .6);
          y*=1+(faceWidth-1)*reach;
          if (cs>=0) x=cx+(x-cx)*(1+(faceDepth-1)*reach);
        }
        if (r<6) z=eyeZ+(z-eyeZ)*faceLength;
        if (r===MOUTH_ROW && c===MOUTH_CORNER) z+=.05*HH*corners;
        // A mouth that opens sits in a shallow crease, so its line shows while the lips are shut.
        if (rings.lipLower && r===MOUTH_ROW && c<=MOUTH_CORNER) x-=(c<MOUTH_CORNER ? 1 : .5)*(.025*D+.12*Math.max(0,lips));
        if (c===2 && r===(fine ? 1 : MOUTH_ROW)) lipCorner=[x,y,z];
        if (r===MOUTH_ROW && c<MOUTH_CORNER) lip.push([x,y,z,center]);
        sample(ring[at],...headPoint(x,y,z),center,headAxis,headU);
      });
    }
    if (rings.lipLower) {
      // The lower lip lies on the upper one while the mouth is shut. The inside of the mouth ends
      // a quarter of the head behind the lips, and the jaw turns about a point in front of the ear.
      rings.lipLower.forEach((v,c) => { const [x,y,z,center]=lip[c]; sample(v,...headPoint(x,y,z),center,headAxis,headU); });
      const [x,,z,center]=lip[0];
      sample(rings.mouthBack[0],...headPoint(x-.25*D*(p.mouthDepth ?? 1),0,z),center,headAxis,headU);
      jawPivot=headPoint(hx-.12*D,0,zb+.44*HH);
    }
  } else head.forEach(([cx,cz,half,front,back],i) => {
    const ring=rings[TRUNK[HEAD_ROW+i]], center=headPoint(cx,0,cz);
    for (let k=0;k<=h+1;k++) {
      const angle=Math.PI*k/(h+1), c=signedPower(Math.cos(angle),2.4);
      let x=cx+(c>=0?front:back)*c, z=cz;
      const y=half*signedPower(Math.sin(angle),2.4);
      if (k===0) {
        if (i===0) { z-=p.chin; x+=.03*D; }
        if (i===1) x+=.11*D;
        if (i===2) x+=p.brow;
      }
      sample(ring[k],...headPoint(x,y,z),center,headAxis,headU);
    }
  });
  cap(topology.crown,headPoint(hx-.04*D,0,zb+HH),headAxis,headU);

  // The top of the neck goes up into the head: the jaw's underside slopes up from the chin into
  // the throat, and at the back the neck rises into the base of the skull, instead of the head
  // sitting on the neck like a flat lid. Shaping saved before `neckTuck` keeps the old neck.
  function tuckNeck() {
    const at=v => [0,1,2].map(n => positions[3*v+n]/scale);
    const xs=rings.H1.map(v => positions[3*v]/scale), cx=(Math.max(...xs)+Math.min(...xs))/2;
    // The ring's height at its middle: halfway between its front and its back.
    const ends=rings.H1.filter(v => mirror[v]===v).map(at), zC=(ends[0][2]+ends.at(-1)[2])/2;
    const smooth=t => { const s=Math.min(1,Math.max(0,t)); return s*s*(3-2*s); };
    // Seen from above, a ray from the middle of the head's lowest ring through `p`: where it leaves
    // that ring (`reach`), the ring's height there, and how far `p` is along the ray.
    const hit=p => {
      const loop=rings.H1, dx=p[0]-cx, dy=Math.abs(p[1]), d=Math.hypot(dx,dy), ux=d ? dx/d : 1, uy=d ? dy/d : 0;
      let best={reach:1e-9,z:p[2]};
      loop.forEach((i,n) => {
        const a=at(i), b=at(loop[(n+1)%loop.length]), ex=b[0]-a[0], ey=b[1]-a[1], ax=a[0]-cx, ay=a[1];
        const det=ex*uy-ey*ux;
        if (Math.abs(det)<1e-9) return;
        const t=(ex*ay-ey*ax)/det, s=(ux*ay-uy*ax)/det;
        if (s>=0 && s<=1 && t>best.reach) best={reach:t,z:a[2]+s*(b[2]-a[2])};
      });
      return {...best,d,ux,uy};
    };
    // The neck's top stays inside this share of the head's lowest ring. The throat rises a little
    // above the chin's lowest point (and never stays under the collar in front of it); the nape as
    // far above the back of that ring, which the head already lifts toward the skull's base.
    const inside=.85, lift=.05*HH;
    const ratio=p => { const {reach,d}=hit(p); return d/reach; };
    // The skin around the head and the neck, and how many of its triangles the ones at a point of the
    // neck's top pass through.
    const moving=new Set(rings.T7);
    // Only skin near the neck can meet it: around the top of the trunk and the head's lowest ring,
    // up to where the neck's top can rise.
    const zone=boxOf(positions,[...rings.T6,...rings.T7,...rings.H1]);
    zone[5]+=.5*HH*scale;
    const skin=[];
    for (let f=0;f<faces.length/3;f++) {
      if (!['neck','head','face','chest'].includes(topology.facePart[f])) continue;
      // Ears, tusks and the other pieces never move the neck: only the body's own skin counts.
      const c=[faces[3*f],faces[3*f+1],faces[3*f+2]];
      if (c.some(i => i>=topology.bodyVertices)) continue;
      const box=boxOf(positions,c);
      if (boxesMeet(box,zone)) skin.push({c,box,moves:c.some(i => moving.has(i))});
    }
    const ownBox=new Float64Array(6);
    const crossings=(own,others) => {
      let n=0;
      for (const a of own) {
        boxOf(positions,a.c,ownBox);
        for (const b of others) {
          const [i,j,k]=b.c;
          if (a.c.includes(i) || a.c.includes(j) || a.c.includes(k)) continue;
          if (boxesMeet(ownBox,b.box) && trianglesCross(positions,a.c,b.c)) n++;
        }
      }
      return n;
    };
    rings.T7.forEach((v,k) => {
      if (positions[3*v+1]<0) return;
      const p=at(v), base=at(rings.T6[k]), z=p[2], {reach,z:edge,d,ux,uy}=hit(p);
      // Behind the jaw the head's lowest ring is often narrower than the neck: there the neck's top
      // narrows to fit inside it, unless that would take it far in (a head hung out in front).
      const angle=Math.atan2(uy,ux), behind=smooth((angle-Math.PI/3)/(Math.PI/6));
      const over=d/(inside*reach), fit=over>1 ? behind*(1-smooth((over-2.2)/.8)) : 0;
      const r=d+fit*(inside*reach-d), xy=[cx+ux*r,uy*r];
      const share=smooth((1-r/reach)/(1-inside));
      if (!share) return;
      // The bottom of the head above the point: the ring's height between its middle and its edge.
      const under=zC+(edge-zC)*r/reach;
      // The neck under the top stays inside the head's lowest ring where it passes through it.
      const fits=high => high<=edge || base[2]>=edge ||
        ratio(between(base,[...xy,high],(edge-base[2])/(high-base[2])))<=inside;
      let high=Math.max(z,under+lift,base[2]+.02*HH), low=Math.max(z,Math.min(edge,high));
      if (!fits(low)) low=z;
      if (!fits(high)) for (let i=0;i<16;i++) { const mid=(low+high)/2; if (fits(mid)) low=mid; else high=mid; }
      else low=high;
      // Of the way there, the highest place where the skin around the point crosses the least other skin.
      const goal=[p[0]+(xy[0]-p[0])*share,p[1]+(xy[1]-p[1])*share,z+share*(low-z)];
      const own=skin.filter(t => t.c.includes(v) || t.c.includes(mirror[v])), corners=own.flatMap(t => t.c);
      const room=boxOf(positions,corners);
      sample(v,...goal,trunk[7][0],Z,X);
      const far=boxOf(positions,corners);
      for (let n=0;n<3;n++) { room[n]=Math.min(room[n],far[n]); room[n+3]=Math.max(room[n+3],far[n+3]); }
      const others=[];
      for (const t of skin) {
        if (own.includes(t)) continue;
        const box=t.moves ? boxOf(positions,t.c) : t.box;
        if (boxesMeet(box,room)) others.push({c:t.c,box});
      }
      let best=null;
      for (let i=8;i>=0;i--) {
        const q=between(p,goal,i/8);
        sample(v,...q,trunk[7][0],Z,X);
        const n=crossings(own,others);
        if (!best || n<best.n) best={n,q};
        if (!n) break;
      }
      sample(v,...best.q,trunk[7][0],Z,X);    });
  }

  // ------------------------------------------------------------ limbs
  // radii: [toward u, away from u, toward w, away from w]; u points forward, w to the outer side.
  function ellipse(vertices,center,axis,u,w,radii,startAngle,exponent=2,slope=0) {
    for (let k=0;k<vertices.length;k++) {
      const angle=startAngle+2*Math.PI*k/vertices.length;
      const c=signedPower(Math.cos(angle),exponent), s=signedPower(Math.sin(angle),exponent);
      const du=c*(c>=0?radii[0]:radii[1]), dw=s*(s>=0?radii[2]:radii[3]), lift=slope*du;
      sample(vertices[k],center[0]+du*u[0]+dw*w[0]+lift*axis[0],center[1]+du*u[1]+dw*w[1]+lift*axis[1],
        center[2]+du*u[2]+dw*w[2]+lift*axis[2],center,axis,u);
    }
  }
  const UT=p.upperArmThickness, ET=p.elbowThickness, FT=p.forearmThickness, WT=p.wristThickness;
  const HL=p.handLength, HWd=p.handWidth, HT=p.handThickness;
  const elbowAxis=unit(move(upperArm,fore,1)), palm=move(wristL,fore,.35*HL);
  const armRows=[
    [between(shoulderL,elbowL,.20),upperArm,[.52*ST,.52*ST,.32*ST,.24*ST]],
    [between(shoulderL,elbowL,.60),upperArm,[.55*UT,.52*UT,.46*UT,.42*UT]],
    [elbowL,elbowAxis,[.47*ET,.56*ET,.47*ET,.45*ET]],
    [between(elbowL,wristL,.30),fore,[.48*FT,.50*FT,.58*FT,.46*FT]],
    [wristL,fore,[.50*WT,.50*WT,.50*WT,.50*WT]],
    [palm,fore,[.50*HWd,.50*HWd,.50*HT,.50*HT],3],
    [move(wristL,fore,.92*HL),fore,[.47*HWd,.47*HWd,.45*HT,.45*HT],3],
  ];
  // Depth: a limb part's own thickness from front to back.
  const deep = { 'upper-arm':p.upperArmDepth ?? 1, forearm:p.forearmDepth ?? 1, thigh:p.thighDepth ?? 1, shin:p.shinDepth ?? 1 };
  const deeper = (radii,part) => { const d = deep[part] ?? 1; return d === 1 ? radii : [radii[0]*d,radii[1]*d,radii[2],radii[3]]; };
  let armW=holeW;
  armRows.forEach(([center,axis,given,exponent],i) => {
    const radii=deeper(given,ARM_PARTS[i]);
    const u=ringU(axis); armW=positiveW(axis,u,armW);
    ellipse(rings[ARM[i]+'L'],center,axis,u,armW,radii,Math.PI/(2*h),exponent);
  });
  const handU=ringU(fore);
  cap(rings.handTipL[0],handTipL,fore,handU);
  const thumbAxis=unit(move(fore.map(n => .6*n),handU,.8)), thumbU=ringU(thumbAxis), thumbW=cross(thumbAxis,thumbU);
  const thumbAt=move(move(palm,handU,.42*HWd),fore,-.12*HL), thumbR=.17*HWd;
  if(rings.thumbBaseL) {
  ellipse(rings.thumbBaseL,thumbAt,thumbAxis,thumbU,thumbW,[thumbR,thumbR,thumbR,thumbR],0);
  ellipse(rings.thumbMiddleL,move(thumbAt,thumbAxis,.22*HL),thumbAxis,thumbU,thumbW,[.8*thumbR,.8*thumbR,.8*thumbR,.8*thumbR],0);
  cap(rings.thumbTipL[0],move(thumbAt,thumbAxis,.40*HL),thumbAxis,thumbU);
  } else for(const side of ['L','R']) {
    writingSide=side;
    const params=side==='L'?p:rightParams,count=fingersOn(features,side);
    const unchunk=params.handUnchunk || 0, web=features['handWeb'+side];
    const webWidth=HWd*(.94-.13*unchunk), socketWidth=web ? webWidth/count : 0;
    const arch=!!features.handArch;
    const knuckleDepth=(web ? Math.min(.20*HT,.55*socketWidth) : .36*HT)*(arch ? PALM_DEPTH[1]/.9 : 1);
    const inward=armW.map(n=>-n);
    // Fist knuckles form one distal ridge. The inner thumb pad is part of the palm ring.
    const u=ringU(fore);
    for(const [j,name] of ['Hd1','Hd2'].entries()) {
      const row=rings[name+side];
      row.forEach((v,k)=>{
        const theta=Math.PI/(2*h)+2*Math.PI*k/row.length, x=Math.cos(theta), y=Math.sin(theta);
        const inset=!count && y<0 && x>0 ? .12*HT*Math.min(-y,x) : 0;
        const oldAlong=j ? (count?.75:.86)+(!count?.12*(1-Math.abs(y)):0) : .35;
        const xShape=signedPower(x,3), yShape=signedPower(y,3);
        // Jointed fingers: the palm's front follows the arched knuckle line and the palm thins
        // toward the knuckles.
        const front=arch && j && count && !web ? fingerProfile('along',(xShape+1)/2) : 0;
        const along=(web && j ? .46 : oldAlong-.07*unchunk*Number(!j))+front;
        const center=move(wristL,fore,HL*along);
        let across=xShape*(j?.47:.5)*HWd;
        let depth=yShape*(j?.45:.5)*HT*(arch ? PALM_DEPTH[j] : 1);
        if(unchunk) {
          // Follow the actual wrist diameter toward the chosen knuckle span. A
          // narrow palm then tapers over its length instead of stepping in at the wrist.
          const t=Math.min(1,along/(web ? .76 : .94));
          const blend=t*t*(3-2*t);
          const endWidth=web ? .5*webWidth : .45*HWd;
          const wristRadius=.5*WT*(1-blend);
          across+=unchunk*(wristRadius*x+blend*endWidth*xShape-across);
          depth+=unchunk*(wristRadius*y+blend*knuckleDepth*yShape-depth);
        }
        const pt=move(move(center,u,across),armW,depth-inset);
        sample(v,...pt,center,fore,u);
      });
    }
    const webCenters=[];
    if(web) {
      const top=rings['handWebTop'+side], bottom=rings['handWebBottom'+side];
      for(let i=0;i<top.length;i++) {
        const across=(.5-i/count)*webWidth;
        // The inner thumb exits earlier than the knuckle line.
        const along=HL*(i===0?.52:i===1?.71:.77-.04*(i/count)**2+(arch ? fingerProfile('along',1-i/count) : 0));
        const center=move(move(wristL,fore,along),u,across);
        const oldRadius=HT*(i===0 || i===count ? .24 : .20);
        const radius=oldRadius+(knuckleDepth-oldRadius)*unchunk;
        sample(top[i],...move(center,armW,radius),center,fore,u);
        sample(bottom[i],...move(center,armW,-radius),center,fore,u);
        webCenters.push(center);
      }
    }
    const palmTip=move(wristL,fore,(count?.78:1)*HL);
    if(!web) cap(rings['handTip'+side][0],palmTip,fore,u);
    const winding=dot(cross(fore,inward),handU)>0 ? 1 : -1;
    // Jointed fingers: knuckles on an arched line, a thumb set low and opposed, bends that stop
    // where a finger meets the palm, the handle or another finger.
    const jointed=arch && archedHand({wrist:wristL,F:fore,U:handU,I:inward,HL,HWd,HT,WT,count,params,level:handMesh(features,side),
      claw:features.claws && !features[side==='L'?'clawsROnly':'clawsLOnly'] ? params.claws || 0 : 0,clawRows:pieceLevel(features,'claw',side),
      web:web && {centers:webCenters,socketWidth,fit:unchunk,ringPhase:winding>0?Math.PI/4:3*Math.PI/4,ringWinding:winding},seat:!!features.thumbTaper});
    if(jointed) gripHandles[side]=jointed.handle;
    for(let i=1;i<=count;i++) {
      if(jointed) {
        const digit=jointed.digits[i], key='finger'+i;
        digit.rings.forEach((row,j)=>row.forEach((pt,k)=>sample(rings[key+'Ring'+j+side][k],...pt,digit.root,digit.axis,handU)));
        if(rings[key+'Tip'+side]) cap(rings[key+'Tip'+side][0],digit.tip,digit.axis,handU);
        digitTips[key+side]=digit;
        continue;
      }
      const thumb=i===count, pos=count===2?0:2*(i-1)/(count-2)-1;
      const axis=thumb?unit(move(fore,handU,.8)):fore;
      const column=count-i;
      const root=web ? move(between(webCenters[column],webCenters[column+1],.5),axis,.09*HL)
        : thumb ? move(move(palm,handU,.34*HWd),inward,.32*HT) : move(move(wristL,fore,.74*HL),handU,.38*HWd*pos);
      const winding=dot(cross(fore,inward),handU)>0 ? 1 : -1;
      // At the middle of their sliders the fingers are about as long as the palm and sit side by
      // side across it without overlapping.
      const spacing=count>2 ? .76*HWd/(count-2) : .5*HWd;
      const level=handMesh(features,side), digit=digitPath({kind:'finger',index:i,count:count-1,thumb,params,
        root,forward:axis,across:handU,inward,level,lengthScale:.9*HL,thicknessScale:.92*spacing,...(web && {
          ringPhase:winding>0?Math.PI/4:3*Math.PI/4,ringWinding:winding,
          socketWidth:socketWidth*(thumb?1.12:.96),fit:unchunk,
        })});
      const key='finger'+i;
      digit.rings.forEach((row,j)=>{
        row.forEach((pt,k)=>sample(rings[key+'Ring'+j+side][k],...pt,root,axis,handU));
      });
      if(rings[key+'Tip'+side]) cap(rings[key+'Tip'+side][0],digit.tip,axis,handU);
      digitTips[key+side]=digit;
    }
    writingSide=null;
  }

  const TT=p.thighThickness, KT=p.kneeThickness, CT=p.calfThickness, AT=p.ankleThickness;
  const FL=p.footLength, FW=p.footWidth, AH=p.ankleHeight;
  const thigh=direction(hipL,kneeL), shin=direction(kneeL,ankleL), kneeAxis=unit(move(thigh,shin,1));
  const heel=ankleL[0]-.26*FL, footMid=[heel+.5*FL,ankleL[1],0];
  const legRows=[
    [between(hipL,kneeL,.30),thigh,[.54*TT,.58*TT,.50*TT,.45*TT]],
    [kneeL,kneeAxis,[.60*KT,.50*KT,.44*KT,.42*KT]],
    [between(kneeL,ankleL,.28),shin,[.40*CT,.66*CT,.52*CT,.46*CT]],
    [ankleL,Z,[.55*AT,.55*AT,.49*AT,.49*AT]],
    [[heel+.49*FL,ankleL[1],.46*AH],Z,[.43*FL,.43*FL,.47*FW,.47*FW],2.6,-.10*AH/(.43*FL)],
    [footMid,Z,[.50*FL,.50*FL,.50*FW,.50*FW],2.8],
  ];
  legRows.forEach(([center,axis,given,exponent,slope],i) => {
    const radii=deeper(given,LEG_PARTS[i]);
    const u=ringU(axis), w=positiveW(axis,u,Y);
    if(i<4 || (!features.splitL && !features.splitR))
      ellipse(rings[LEG[i]+'L'],center,axis,u,w,radii,1.5*Math.PI,exponent,slope);
  });
  cap(rings.soleL[0],footMid,Z,X);
  function footPoint(pt,settings) {
    const [x,y,z]=pt, reach=Math.max(0,Math.min(1,(x-heel)/FL)), lateral=(y-ankleL[1])/(FW*.5);
    const block=settings.footType==='Block';
    const split=block ? settings.footSplit || 0 : 0;
    const taper=block ? settings.footTaper || 0 : .35;
    const lift=block ? settings.footLift || 0 : 0;
    const middle=1-Math.min(1,Math.abs(lateral)*3), front=Math.max(0,(reach-.55)/.45);
    const out=[x-.24*FL*split*front*middle,
      ankleL[1]+(y-ankleL[1])*(1-.52*taper*reach*reach),z+lift*.62*FL*(1-reach)**1.5];
    // Past a whole split the two toes also part at the ground, so the gap shows from the front.
    if(split>1) out[2]+=(split-1)*front*middle*.3*AH*Math.max(0,1-z/(.5*AH));
    return out;
  }
  for(const side of ['L','R']) {
    const settings=side==='L'?p:rightParams, count=toesOn(features,side), back=!!features['backToe'+side];
    if(!count && !settings.footTaper && !settings.footLift && !settings.footSplit && !settings.footSlope && !features.splitL && !features.splitR) continue;
    writingSide=side;
    if(features.footArch && count) {
      // A heel, arch and ball (or a talon's mound), and toes that leave its front.
      const ankleRing=rings.L4L.map(v=>[0,1,2].map(k=>positions[3*v+k]/scale));
      const talon=!!features['talon'+side], shape=footSections({heel,ankle:ankleL,FL,FW,AH,ankleRing,talon});
      const footRings=[];
      for(const name of ['Ft2','Ft1']) {
        const ring=rings[name+side], points=ring.map((_,k)=>shape[name](2*Math.PI*k/ring.length));
        const centre=points.reduce((sum,pt)=>move(sum,pt,1/points.length),[0,0,0]);
        ring.forEach((v,k)=>sample(v,...points[k],centre,Z,X));
        footRings.push(points);
      }
      footRings.push(ankleRing);
      cap(rings['sole'+side][0],shape.sole,Z,X);
      const clawed=features.toeClaws && !features[side==='L'?'toeClawsROnly':'toeClawsLOnly'];
      const foot=toedFoot({heel,ankle:ankleL,FL,FW,AH,count,back,talon,params:settings,level:footMesh(features,side),footRings,
        mound:shape.mound,claw:clawed ? settings.toeClaws || 0 : 0,clawRows:pieceLevel(features,'toeClaw',side)});
      for(let i=1;i<=count+Number(back);i++) {
        const digit=foot.digits[i], key='toe'+i;
        digit.rings.forEach((row,j)=>row.forEach((pt,k)=>sample(rings[key+'Ring'+j+side][k],...pt,digit.root,digit.axis,Y)));
        if(rings[key+'Tip'+side]) cap(rings[key+'Tip'+side][0],digit.tip,digit.axis,Y);
        digitTips[key+side]=digit;
      }
      writingSide=null;
      continue;
    }
    const angles=topology.hoofAngles[side] || rings['Ft1'+side].map((_,k)=>2*Math.PI*k/rings['Ft1'+side].length);
    const made=[4,5].map(i=>{
      const [center,,radii,exponent,slope]=legRows[i], ring=rings[LEG[i]+side];
      const canonical=BODY_DETAILS[detail].columns+3;
      return ring.map((v,k)=>{
        const offset=angles[k],a=1.5*Math.PI+offset;
        let dx=signedPower(Math.cos(a),exponent)*radii[0], dy=signedPower(Math.sin(a),exponent)*radii[2];
        if(topology.hoofAngles[side]) {
          // A newly inserted cleft point starts on the old straight polygon edge.
          const step=2*Math.PI/canonical, pos=offset/step, low=Math.floor(pos), ratio=pos-low;
          const angle=1.5*Math.PI+step*low, s=Math.min(1,settings.footSplit || 0);
          const edge=(fn,r)=>r*((1-ratio)*signedPower(fn(angle),exponent)+ratio*signedPower(fn(angle+step),exponent));
          dx=s*dx+(1-s)*edge(Math.cos,radii[0]); dy=s*dy+(1-s)*edge(Math.sin,radii[2]);
        }
        return footPoint([center[0]+dx,center[1]+dy,center[2]+(slope||0)*dx],settings);
      });
    });
    // Hoof slope straightens the walls, as a hoof's are: the middle ring moves onto the straight line
    // from the ankle down to the sole, all round. At full the foot runs straight from the ankle to
    // the ground.
    const hoof=settings.footType==='Block' ? settings.footSlope || 0 : 0;
    if(hoof) {
      const ankle=rings.L4L.map(v=>[0,1,2].map(k=>positions[3*v+k]/scale));
      const ankleAt=offset=>{
        const at=offset/(2*Math.PI)*ankle.length, i=Math.floor(at)%ankle.length, f=at-Math.floor(at), a=ankle[i], b=ankle[(i+1)%ankle.length];
        return [0,1,2].map(n=>a[n]+(b[n]-a[n])*f);
      };
      made[0]=made[0].map((pt,k)=>{
        const top=ankleAt(angles[k]), bottom=made[1][k], h=Math.min(1,Math.max(0,(pt[2]-bottom[2])/((top[2]-bottom[2]) || 1)));
        return pt.map((n,m)=>n+hoof*(bottom[m]+(top[m]-bottom[m])*h-n));
      });
    }
    [4,5].forEach((i,n)=>rings[LEG[i]+side].forEach((v,k)=>sample(v,...made[n][k],legRows[i][0],Z,X)));
    cap(rings['sole'+side][0],footPoint(footMid,settings),Z,X);
    for(let i=1;i<=count+Number(back);i++) {
      const rear=i>count, f=rear?0:2*(i-1)/Math.max(1,count-1)-1;
      const root=[heel+(rear?.12:.87)*FL,ankleL[1]+.32*FW*f,.26*AH];
      const axis=unit([rear?-1:1,.26*f,0]);
      // At the middle of their sliders the toes are about a third of the foot long and sit side by side.
      const digit=digitPath({kind:'toe',index:i,count,thumb:false,params:settings,root,forward:axis,across:Y,
        inward:[0,0,-1],level:footMesh(features,side),lengthScale:.32*FL,thicknessScale:.92*(count>1 ? .64*FW/(count-1) : .5*FW)});
      const key='toe'+i;
      // A ring that would dip under the ground is lifted onto it; the claw starts from where it lies.
      digit.rings=digit.rings.map((row,j)=>{
        const lift=Math.max(0,-Math.min(...row.map(pt=>pt[2])));
        row.forEach((pt,k)=>sample(rings[key+'Ring'+j+side][k],pt[0],pt[1],pt[2]+lift,root,axis,Y));
        return row.map(pt=>[pt[0],pt[1],pt[2]+lift]);
      });
      const clawRadius=settings.toeClaws?Math.min(.14*FW,.10*settings.toeClaws+.5):0;
      digit.tip[2]=Math.max(1.35*clawRadius,digit.tip[2]);
      if(rings[key+'Tip'+side]) cap(rings[key+'Tip'+side][0],digit.tip,axis,Y);
      digitTips[key+side]=digit;
    }
    writingSide=null;
  }

  // Fit each authored cross-section in its own plane. Restoring its two measured spans
  // keeps armour from inflating a ring whose sample angles miss the principal axes.
  function plate(ring,amount,u,w) {
    if(!amount) return;
    const points=ring.map(v=>Array.from(positions.subarray(3*v,3*v+3)));
    const local=points.map(pt=>[dot(pt,u),dot(pt,w)]);
    const bounds=values=>[0,1].map(k=>[Math.min(...values.map(p=>p[k])),Math.max(...values.map(p=>p[k]))]);
    const old=bounds(local), half=old.map(([lo,hi])=>(hi-lo)/2), mid=old.map(([lo,hi])=>(lo+hi)/2);
    if(half.some(n=>n<1e-8)) return;
    const targets=local.map(pt=>{
      const [x,y]=pt.map((v,k)=>(v-mid[k])/half[k]), norm=(Math.abs(x)**2.525+Math.abs(y)**2.525)**(1/2.525);
      return norm ? [x/norm,y/norm] : [x,y];
    });
    const targetBounds=bounds(targets);
    ring.forEach((v,i)=>{
      const d=targets[i].map((n,k)=>{
        const [lo,hi]=targetBounds[k];
        return amount*(old[k][0]+2*half[k]*(n-lo)/(hi-lo)-local[i][k]);
      });
      const point=move(move(points[i],u,d[0]),w,d[1]);
      if(mirror[v]===v) point[1]=0;
      positions.set(point,3*v);
    });
  }
  for(const [part,names] of [['hips',['T0','T1']],['waist',['T2']],['chest',['TB','T3','T4','T5']]]) {
    if(p[part+'Armour']) for(const name of names) if(rings[name]) plate(rings[name],p[part+'Armour'],X,Y);
  }
  for(const [part,names,axis] of [['forearm',['A4','A5'],fore],['shin',['L3'],shin],['shin',['L4'],Z],['foot',['Ft1','Ft2'],Z]]) {
    if(p[part+'Armour']) for(const side of ['L','R']) for(const name of names) {
      const a=side==='L'?axis:reflect(axis),u=ringU(a);
      plate(rings[name+side],p[part+'Armour'],u,cross(a,u));
    }
  }

  if(recipe.joined) {
    // These are the only independently dimensioned openings. The other part boundaries
    // use exactly the same vertex indices on both sides of their shared ring.
    const blend=(socket,limb,axis)=>{
      for(let i=0;i<socket.length;i++){
        const a=socket[i], b=limb[i], p=Array.from(positions.subarray(3*a,3*a+3)),q=Array.from(positions.subarray(3*b,3*b+3));
        const delta=sub(q,p), radial=move(delta,axis,-dot(delta,axis));
        const left=move(p,radial,.5), right=move(q,radial,-.5);
        if(mirror[a]===a) left[1]=right[1]=0;
        for(const [v,point] of [[a,left],[b,right]]) {
          positions.set(point,3*v);
          if(mirror[v]!==v) positions.set(reflect(point),3*mirror[v]);
        }
      }
    };
    blend(rings.L0L,rings.L1L,Z);
    blend(rings.A0L,rings.A1L,holeNormal);
  }

  // With the trunk, the arms and the head in place, the neck goes up into the head. Its handles stay where
  // the top of the neck was before (`neckTop`), which follows the neck's sliders evenly. Pieces
  // placed after it see the tucked neck.
  let neckTop=null;
  if (features.neckTuck) {
    neckTop=rings.T7.map(v => Array.from(positions.subarray(3*v,3*v+3)));
    tuckNeck();
  }

  // ------------------------------------------------------------ optional pieces
  // Move a root along the actual head mesh. A horizontal ray through the chosen height
  // finds the skin on its way out, preserving the piece's original inset into that skin.
  // A height with no skin (a piece lowered under the jaw) takes the nearest height that has some,
  // so the piece stays on the skin and Apart still moves it.
  function skinAt(angle,z) {
    for(let k=0;k<=40;k++) for(const sign of k?[1,-1]:[1]) {
      const point=skinRay(angle,z+sign*k*.025*HH);
      if(point) return point;
    }
    return [hx,0,z];
  }
  function skinRay(angle,z) {
    const origin=headPoint(hx,0,z), dx=Math.cos(angle), dy=Math.sin(angle);
    const dir=[dx*cosT,dy,-dx*sinT];
    let reach=0;
    for(let f=0;f<faces.length;f+=3) {
      if (!['head','face'].includes(topology.facePart[f/3])) continue;
      const ids=faces.subarray(f,f+3);
      if(ids.some(v=>v>=topology.bodyVertices)) continue;
      const at=v=>Array.from(positions.subarray(3*v,3*v+3),n=>n/scale);
      const [a,b,c]=Array.from(ids,at), ab=sub(b,a), ac=sub(c,a);
      const h=cross(dir,ac), det=dot(ab,h);
      if(Math.abs(det)<1e-8) continue;
      const delta=sub(origin,a), u=dot(delta,h)/det, q=cross(delta,ab);
      const v=dot(dir,q)/det, distance=dot(ac,q)/det;
      if(u>=0 && v>=0 && u+v<=1 && distance>reach) reach=distance;
    }
    return reach>0 ? [hx+reach*dx,reach*dy,z] : null;
  }
  for(const name of ['beard','moustache']) if(rings[name+'0']) {
    const beard=name==='beard', length=p[name], baseZ=zb+(beard?.19:.36)*HH;
    for(let k=0;k<4;k++) {
      const lateral=1-2*k/7, root=skinAt((beard?1.12:.85)*lateral,baseZ);
      for(let j=0;j<3;j++) {
        const t=j/2;
        const taper=beard?(p.beardStyle==='Pointed'?.89:p.beardStyle==='Forked'?.21:.39):-.65;
        const y=root[1]*(beard?p.beardWidth:1)*(1-taper*t);
        const fall=beard?(p.beardStyle==='Forked'?.50+.50*Math.sin(Math.PI*lateral):1-.30*lateral*lateral):.13+.20*lateral+.67*lateral*(p.moustacheDroop || 0);
        const x=root[0]+.018*D+Math.sin(Math.PI*t)*.08*D+(beard?-.12:.12)*length*t;
        sample(rings[name+j][k],...headPoint(x,y,baseZ-t*length*fall),headPivot,headAxis,headU);
      }
    }
  }
  // A point in the head's own frame, before its tilt.
  const headLocal=([x,y,z]) => {
    const dx=x-headPivot[0], dz=z-headPivot[2];
    return [dx*cosT-dz*sinT,y,dx*sinT+dz*cosT];
  };
  // The height of the head's lowest ring (the jaw's edge) at a bearing around the head's axis.
  const jawEdge=rings.H1.filter(v => positions[3*v+1]>=0).map(v => {
    const [x,y,z]=headLocal([0,1,2].map(n => positions[3*v+n]/scale));
    return [Math.atan2(y,x-hx),z];
  }).sort((a,b) => a[0]-b[0]);
  function jawHeight(angle) {
    if (angle<=jawEdge[0][0]) return jawEdge[0][1];
    for (let i=1;i<jawEdge.length;i++) if (angle<=jawEdge[i][0]) {
      const [a,b]=[jawEdge[i-1],jawEdge[i]];
      return a[1]+(b[1]-a[1])*(angle-a[0])/Math.max(1e-9,b[0]-a[0]);
    }
    return jawEdge.at(-1)[1];
  }
  // The jaw's underside from below: the neck's top band, between the top of the neck and the jaw's
  // edge, in the head's own frame. `under(x,y)` is its height over a point, or -Infinity off it.
  // `skull` is the head's own skin in the same frame.
  const underside=[], skull=[], lowest=new Set(rings.H1);
  for(let f=0;f<faces.length;f+=3) {
    const part=topology.facePart[f/3], ids=faces.subarray(f,f+3);
    const list=part==='neck' && ids.some(v => lowest.has(v)) ? underside
      : (part==='head' || part==='face') && ids.every(v => v<topology.bodyVertices) ? skull : null;
    if(list) list.push(Array.from(ids,v => headLocal([0,1,2].map(n => positions[3*v+n]/scale))));
  }
  const under=(x,y) => heightOver(underside,x,y);
  // `skinAt` on the skull list: the same horizontal ray out from the head's axis, without the walk
  // over the whole body, for pieces placed many times over.
  function skullAt(angle,z) {
    const dir=[Math.cos(angle),Math.sin(angle),0];
    for(let k=0;k<=40;k++) for(const sign of k?[1,-1]:[1]) {
      const origin=[hx,0,z+sign*k*.025*HH];
      let reach=0;
      for(const [a,b,c] of skull) {
        if(Math.min(a[2],b[2],c[2])>origin[2] || Math.max(a[2],b[2],c[2])<origin[2]) continue;
        const ab=sub(b,a), ac=sub(c,a), h=cross(dir,ac), det=dot(ab,h);
        if(Math.abs(det)<1e-8) continue;
        const delta=sub(origin,a), u=dot(delta,h)/det, q=cross(delta,ab);
        const v=dot(dir,q)/det, distance=dot(ac,q)/det;
        if(u>=0 && v>=0 && u+v<=1 && distance>reach) reach=distance;
      }
      if(reach>0) return [hx+reach*dir[0],reach*dir[1],origin[2]];
    }
    return [hx,0,z];
  }
  function heightOver(triangles,x,y) {
    let top=-Infinity;
    for(const [a,b,c] of triangles) {
      const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(d)<1e-12) continue;
      const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d, v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;
      if(u<0 || v<0 || u+v>1) continue;
      top=Math.max(top,u*a[2]+v*b[2]+(1-u-v)*c[2]);
    }
    return top;
  }
  // A ring of a piece's tube, square to the tube's own way: its middle and its point at `angle`.
  function tubeRing(path,widths,t) {
    const center=alongPiece(path,t), axis=direction(alongPiece(path,Math.max(0,t-.01)),alongPiece(path,t+.01));
    const radius=alongPiece(widths,t)[0], u=unit(move(X,axis,-axis[0])), w=cross(axis,u);
    return {center,point:angle => move(move(center,u,radius*Math.cos(angle)),w,radius*Math.sin(angle))};
  }
  // How far a tusk must go up so its buried root stays above the jaw's edge and its underside: the
  // middle of the root over the edge, and all round its lowest rings over the underside.
  function tuskLow(place,{path,widths,at,r,rows}) {
    // Points pulled past the middle of the face are written on it, as `sample` does.
    const seen=p => { const [x,y,z]=headLocal(place(...p)); return [x,Math.max(0,y),z]; };
    let low=0;
    for(const center of [path[0],at]) {
      const [x,y,z]=seen(center);
      low=Math.max(low,jawHeight(Math.atan2(y,x-hx))+1.5*r-z);
    }
    for(const t of [0,1/rows,2/rows]) {
      const ring=tubeRing(path,widths,t);
      for(let k=0;k<8;k++) {
        const [x,y,z]=seen(ring.point(k*Math.PI/4));
        low=Math.max(low,under(x,y)+.25*r-z);
      }
    }
    return low;
  }
  function placePiece(piece,p,at) {
    const raise=p[piece+'Raise'] || 0, apart=p[piece+'Apart'] || 0;
    const turn=radians(p[piece+'Turn'] || 0), tilt=radians(p[piece+'Tilt'] || 0);
    if(!(raise || apart || turn || tilt)) return headPoint;
    const angle=Math.atan2(at[1],at[0]-hx);
    const z=Math.max(zb+.15*HH,Math.min(zb+.92*HH,at[2]+raise*.32*HH));
    const azimuth=angle+apart*.65*(angle>Math.PI/2 ? -1 : 1);
    const root=raise || apart ? move(at,sub(skinAt(azimuth,z),skinAt(angle,at[2])),1) : at;
    return (x,y,z)=>{
      const a=x-at[0], b=y-at[1], c=z-at[2];
      const outward=b*Math.cos(turn)-a*Math.sin(turn);
      return headPoint(root[0]+a*Math.cos(turn)+b*Math.sin(turn),
        root[1]+outward*Math.cos(tilt)-c*Math.sin(tilt),
        root[2]+outward*Math.sin(tilt)+c*Math.cos(tilt));
    };
  }
  for (const side of ['L','R']) {
  writingSide=side;
  const pieceParams=side==='L'?p:rightParams;
  if (rings['ear'+side]) {
    const p=pieceParams;
    const lift=radians(p.earAngle), at=[hx-.14*D,.43*W,zb+.52*HH+.25*HH*(p.earHeight ?? 0)], tall=p.earWidth;
    const out=unit([-Math.tan(radians(p.earSweep))*Math.cos(lift),Math.cos(lift),Math.sin(lift)+.15]), length=p.ears+.07*W;
    let tip=move(at,out,length);
    const place=placePiece('ear',p,at), center=place(...at);
    const top=[at[0],at[1],at[2]+.524*tall], bottom=[at[0]-.02*D,at[1],at[2]-.476*tall], front=[at[0]+.11*D*(p.earThickness ?? 1),at[1]-.02*W,at[2]-.048*tall];
    if (rings['earMid'+side]) {
      // The ring in the middle of the ear: a round tip keeps the ear wide toward its end, and a
      // droop bends the half beyond the ring down.
      const round=p.earTip ?? 0, far=.5+.25*round, wide=.5+.35*round, middle=move(at,out,far*length);
      const droop=radians(p.earDroop ?? 0), fall=move([0,0,-1],out,out[2]);
      const down=Math.hypot(...fall) < 1e-3 ? Y : unit(fall);
      tip=move(middle,unit(move(out.map(n => n*Math.cos(droop)),down,Math.sin(droop))),(1-far)*length);
      [top,front,bottom].forEach((pt,i) => sample(rings['earMid'+side][i],...place(...move(middle,sub(pt,at),wide)),center,headAxis,Y));
    }
    [top,bottom,front,tip].forEach((pt,i) => sample(rings['ear'+side][i],...place(...pt),center,headAxis,Y,i===3));
  }
  if (rings['tusk0'+side]) {
    const p=pieceParams;
    for(const [copy,factor] of [['',TUSK_SIZES[0]],['2',TUSK_SIZES[1]],['3',TUSK_SIZES[2]]]) {
    const key='tusk'+copy;
    if(!rings[key+'Tip'+side]) continue;
    const size=p.tusks*factor, r=p.tuskThickness*factor, out=Math.tan(radians(p.tuskSpread))*size;
    const curl=p.tuskCurl ?? 0, end=p.tuskTip ?? 1;
    // On the jaw's front corner; a detailed face seats them in the lower lip, beside the corner of
    // the mouth. The base sits a tusk's thickness inside the skin, so the tusk grows out of the
    // face instead of standing on it.
    const seat=r => lipCorner ? [lipCorner[0]-.4*r,lipCorner[1]-.3*r,lipCorner[2]] : [head[0][0]+.80*head[0][3],.74*head[0][2],head[0][1]+.02*HH];
    const rows=pieceResolution('tusk',pieceLevel(features,'tusk',side)).rows;
    // The tusk's way from its buried root through `at` on the skin to its tip.
    // Curl bends the upper tusk back toward the face as it rises, or forward below zero.
    const shape=at => {
      const root=[at[0]-.9*r,at[1]-.4*r,at[2]-.5*r];
      const middle=[at[0]+.16*size-.10*curl*size,at[1]+.8*out,at[2]+.50*size];
      const tip=[at[0]+.10*size-.45*curl*size,at[1]+out,at[2]+(1-.25*Math.max(0,curl-1))*size];
      return {path:[root,at,middle,tip],widths:[[r],[r],[.70*r*(.5+.5*end)],[0]],at,r,rows};
    };
    let at=seat(r), place;
    if(!features.tuskRow) {
      if(copy) { at[0]-=.12*D*(Number(copy)-1); at[2]-=.075*HH*(Number(copy)-1); }
      place=placePiece('tusk',p,at);
    } else if(!copy) {
      // The root stays above the jaw's underside, which rises from the jaw's edge into the throat.
      for(let tries=0;tries<3;tries++) {
        place=placePiece('tusk',p,at);
        const low=tuskLow(place,shape(at));
        if(low<=1e-6) break;
        at=[at[0],at[1],at[2]+low];
      }
    } else {
      // More tusks stand in a row behind the first along the jaw, each on the skin a little lower
      // above the jaw's edge than the one before, and never under it.
      const first=seat(p.tuskThickness), start=Math.atan2(first[1],first[0]-hx), n=Number(copy)-1;
      const above=Math.max(0,first[2]-jawHeight(start)), around=Math.hypot(first[1],first[0]-hx);
      let angle=start;
      for(let j=1;j<=n;j++) angle+=Math.max(.12*D,1.3*p.tuskThickness*(TUSK_SIZES[j-1]+TUSK_SIZES[j]))/Math.max(around,1e-3);
      const onSkin=z => {
        const skin=skullAt(angle,z), inset=1-Math.min(.5,.5*r/Math.max(Math.hypot(skin[1],skin[0]-hx),1e-3));
        return [hx+(skin[0]-hx)*inset,skin[1]*inset,skin[2]];
      };
      at=onSkin(jawHeight(angle)+Math.max(1.5*r,above*(1-.25*n)));
      // Raise and Apart move it along the skin; it still stops above the jaw's edge and underside,
      // going up along the skin.
      for(let tries=0;tries<3;tries++) {
        place=placePiece('tusk',p,at);
        const low=tuskLow(place,shape(at));
        if(low<=1e-6) break;
        at=onSkin(at[2]+low);
      }
    }
    const {path,widths}=shape(at);
    // Round rings square to the tusk's own way, like the horns'.
    for(let i=0;i<rows;i++) {
      const ring=rings[key+i+side], {center,point}=tubeRing(path,widths,i/rows);
      ring.forEach((v,k) => sample(v,...place(...point(Math.PI/4+2*Math.PI*k/ring.length)),place(...center),headAxis,headU));
    }
    cap(rings[key+'Tip'+side][0],place(...path[3]),headAxis,headU);
    }
  }
  if (rings['horn0'+side]) {
    const p=pieceParams;
    for(const [copy,factor] of [['',HORN_SIZES[0]],['2',HORN_SIZES[1]],['3',HORN_SIZES[2]]]) {
    const key='horn'+copy;
    if(!rings[key+'Tip'+side]) continue;
    const size=p.horns*factor, lift=radians(p.hornAngle), r=p.hornThickness*factor, curl=p.hornCurl;
    const bend=p.hornBend ?? 0, twist=Math.PI*(p.hornTwist ?? 0), end=p.hornTip ?? 1, forward=p.hornPlace ?? 0;
    const start=[0,Math.cos(lift),Math.sin(lift)];
    // A twist turns the horn's way about its own first direction, so its curl winds around it.
    const turned=(v,angle) => {
      if (!angle) return v;
      const c=Math.cos(angle), s=Math.sin(angle), k=dot(start,v)*(1-c), x=cross(start,v);
      return v.map((n,i) => n*c+x[i]*s+start[i]*k);
    };
    const offset=copy ? (Number(copy)-1) : 0;
    let p0=[hx-.04*D+.30*D*forward-.14*D*offset,.27*W,zb+.84*HH-.10*HH*forward*forward-.07*HH*offset];
    if(features.hornRow && copy) {
      // More horns stand in a row behind the first, far enough apart to clear each other, sunk into
      // the skull as deep as the first. Without room behind (horns placed far back) the row goes
      // forward instead; a row longer than the skull has room for either way closes up to fit.
      const first=[hx-.04*D+.30*D*forward,.27*W,zb+.84*HH-.10*HH*forward*forward];
      const steps=[1,2].map(j => Math.max(.14*D,1.15*p.hornThickness*(HORN_SIZES[j-1]+HORN_SIZES[j])));
      const last=rings['horn3Tip'+side] ? 2 : 1, row=steps.slice(0,last).reduce((a,b) => a+b,0);
      // How far the skull reaches from the first horn, forward (1) or back (-1), seen from above.
      let ends=[first[0],first[0]];
      for(const triangle of skull) for(let n=0;n<3;n++) {
        const a=triangle[n], b=triangle[(n+1)%3];
        if((a[1]-first[1])*(b[1]-first[1])>0 || a[1]===b[1]) continue;
        const x=a[0]+(b[0]-a[0])*(first[1]-a[1])/(b[1]-a[1]);
        ends=[Math.min(ends[0],x),Math.max(ends[1],x)];
      }
      const room=way => Math.max(0,(way<0 ? first[0]-ends[0] : ends[1]-first[0])-.5*p.hornThickness*HORN_SIZES[last]);
      let way=-1, space=room(way);
      if(space<row && room(-way)>space) { way=-way; space=room(way); }
      const shift=steps.slice(0,offset).reduce((a,b) => a+b,0)*Math.min(1,space/row);
      const top=heightOver(skull,first[0],first[1]), depth=Number.isFinite(top) ? Math.max(0,top-first[2]) : 0;
      const x=first[0]+way*shift, below=heightOver(skull,x,first[1]);
      p0=[x,first[1],Number.isFinite(below) ? below-depth : first[2]-.5*shift*HH/D];
    }
    const p1=move(p0,start,.42*size);
    const d1=turned(unit(move(move(move(start,X,.55*curl),Z,.40*curl),Y,.55*bend)),.5*twist), p2=move(p1,d1,.33*size);
    const d2=turned(unit(move(move(move(start,X,.9*curl),Z,.75*curl).map((n,i) => i===1 ? .25*n : n),Y,.9*bend)),twist);
    const tip=move(p2,d2,.30*size);
    const place=placePiece('horn',p,p0);
    const section=(name,center,axis,radius) => {
      const u=unit(move(X,axis,-axis[0])), w=cross(axis,u);
      rings[key+name+side].forEach((v,k) => {
        const sides=rings[key+name+side].length;
        const angle=Math.PI/4+(sides===4?Math.PI*k/2:2*Math.PI*k/sides);
        const pt=move(move(center,u,radius*Math.cos(angle)),w,radius*Math.sin(angle));
        sample(v,...place(...pt),place(...center),headAxis,headU);
      });
    };
    const rows=pieceResolution('horn',pieceLevel(features,'horn',side)).rows;
    if(rows===3) {
      // The base sits inside the skull, so the horn grows out of the head instead of standing on it.
      section('0',move(p0,start,-.8*r),start,r); section('1',p1,unit(move(start,d1,1)),.74*r*(.5+.5*end)); section('2',p2,unit(move(d1,d2,1)),.46*r*end);
    } else {
      const curve=[move(p0,start,-.8*r),p1,p2,tip], widths=[[r],[.74*r*(.5+.5*end)],[.46*r*end],[0]];
      for(let i=0;i<rows;i++) {
        const t=i/rows, axis=direction(alongPiece(curve,t-.001),alongPiece(curve,t+.001));
        section(i,alongPiece(curve,t),axis,alongPiece(widths,t)[0]);
      }
    }
    cap(rings[key+'Tip'+side][0],place(...tip),headAxis,headU);
    }
  }
  }
  writingSide=null;
  let tailPivots=null;
  if (rings.tail0) {
    const size=p.tail, r=p.tailThickness;
    const p0=move(spine(.08),X,-.80*trunk[0][3]);
    const hang = degrees => { const a=radians(degrees+p.tailLift); return [-Math.cos(a),0,Math.sin(a)]; };
    const curl=p.tailCurl || 0, sway=p.tailSway || 0;
    const d0=hang(-45.4), d1=hang(-28.1+curl*44), d2=hang(-10.4+curl*88);
    const p1=move(p0,d0,.34*size), p2=move(p1,d1,.33*size), tip=move(p2,d2,.33*size);
    const section=(name,center,axis,radius,width=radius) => {
      const up=unit(move(Z,axis,-axis[2]));
      const ring=rings[name];
      sample(ring[0],...move(center,up,radius),center,axis,up);
      sample(ring[1],...move(center,Y,width),center,axis,up);
      sample(ring[2],...move(center,up,-radius),center,axis,up);
    };
    const path=[p0,p1,p2,tip], thickness=p.tailTip ?? 1;
    const rows=Object.keys(rings).filter(name=>/^tail\d+$/.test(name)), levels=rows.length;
    const at=t=>alongPiece(path,t);
    const bend=(ring,t)=>{
      if(sway) for(const v of ring) positions[3*v+1]+=scale*.45*size*sway*t*t;
    };
    rows.forEach((name,i)=>{
      const t=i/levels;
      const center=levels===3?path[i]:at(t);
      const axis=levels===3?[d0,unit(move(d0,d1,1)),unit(move(d1,d2,1))][i]:direction(at(Math.max(0,t-.005)),at(t+.005));
      const radius=levels===3?[1,.70,.42][i]:1-.87*t;
      section(name,center,axis,r*radius*(1+(thickness-1)*Math.min(1,t*1.5)));
      bend(rings[name],t);
    });
    if(rings.tailEnd0) {
      const club=features.tailClub, endR=.42*r*thickness;
      const last=levels===3?p2:at((levels-1)/levels);
      const root=between(last,tip,.25), crown=between(last,tip,.68);
      section('tailEnd0',root,d2,endR*(club?1.35:.42),endR*(club?1.35:2.4));
      section('tailEnd1',crown,d2,endR*(club?1.8:.35),endR*(club?1.8:1.55));
      bend(rings.tailEnd0,(levels-.75)/levels); bend(rings.tailEnd1,(levels-.32)/levels);
    }
    cap(rings.tailTip[0],tip,d2,Z); bend(rings.tailTip,1);
    if(features.tailTuft) for(let i=0;i<3;i++) {
      const t=.74+.10*i, base=at(t), up=unit(move(Z,d2,-d2[2]));
      spike(rings['tailTuft'+i],base,up,d2.map(n=>-n),r*.60,r*.54,move(d2,up,.65-.45*i),r*(2.5-.3*i),d2,up);
      bend(rings['tailTuft'+i],t);
    }
    tailPivots=[p0,move(p1,Y,.45*size*sway/9)];
  }
  // A small piece stands on the skin at `c`, where `n` is the way out of the skin and `t` a way
  // along it. Its base lies a little under the skin, `long` along and `wide` across; `way` and
  // `length` set its tip, which stays above the ground. It takes the frame of the part it is on.
  function spike(ring,c,n,t,long,wide,way,length,axis,u,clawKey) {
    n=unit(move(n,t,-dot(n,t)));
    const s=cross(n,t), base=move(c,n,-.3*Math.min(long,wide)), count=ring.length-1;
    for (let k=0;k<count;k++) {
      // The right point of a piece on the middle follows its left one.
      if (!clawKey && count===4 && k===3) continue;
      const angle=2*Math.PI*k/count;
      sample(ring[k],...move(move(base,t,long*Math.cos(angle)),s,wide*Math.sin(angle)),base,axis,u);
    }
    if(clawKey) {
      const p=writingSide==='L'?recipe.params:rightParams,foot=clawKey.startsWith('toe'),prefix=foot?'toeClaw':'claw';
      const index=Number(clawKey.slice(prefix.length));
      const count=(foot?toesOn(features,writingSide)+Number(!!features['backToe'+writingSide]):fingersOn(features,writingSide)) || clawRow(features,prefix,writingSide);
      const fan=count<=1?0:2*index/(count-1)-1;
      const turn=radians(p[prefix+'Turn']||0)+(p[prefix+'Spread']||0)*fan*Math.PI/2, tilt=radians(p[prefix+'Tilt']||0);
      if(turn || tilt) {
        const d=unit(way), across=unit(move(foot?Y:t,d,-dot(foot?Y:t,d))), up=unit(cross(d,across));
        const yaw=move(d.map(q=>q*Math.cos(turn)),across,Math.sin(turn));
        way=move(yaw.map(q=>q*Math.cos(tilt)),up,Math.sin(tilt));
      }
    }
    const tip=move(c,unit(way),length);
    const end=[tip[0],tip[1],Math.max(tip[2],.02*length)];
    cap(ring[count],end,axis,u);
    if(clawKey) {
      const added=[];
      for(let j=1;rings[clawKey+'Ring'+j+writingSide];j++) added.push(rings[clawKey+'Ring'+j+writingSide]);
      added.forEach((row,j)=>{
        const f=(j+1)/(added.length+1), mid=between(base,end,f), taper=1-f*f;
        row.forEach((v,k)=>{
          const a=2*Math.PI*k/count;
          const pt=move(move(mid,t,long*taper*Math.cos(a)),s,wide*taper*Math.sin(a));
          sample(v,...pt,mid,axis,u);
        });
      });
    }
  }
  // A claw on a finger or toe comes out of the digit's end: its base ring sits just inside the
  // digit's last ring, narrower, so the skin closes onto it as a seam, and it curls the way the
  // digit curls. Its rings are tall and thin, a claw's section, and Claw detail adds rings along
  // the curve. Claw turn, tilt and spread turn it as they turn the other claws.
  function placeDigitClaw(key,digit,length,params,prefix,index,count,axis0,u0) {
    const last=digit.rings.at(-1), n=last.length;
    const centre=last.reduce((sum,pt)=>move(sum,pt,1/n),[0,0,0]);
    const radius=last.reduce((sum,pt)=>sum+Math.hypot(...sub(pt,centre)),0)/n;
    // The claw leaves along the digit's last stretch as it shows, then hooks the way the digit curls.
    const before=digit.rings.length>1 ? digit.rings.at(-2) : null;
    const previous=before && before.reduce((sum,pt)=>move(sum,pt,1/before.length),[0,0,0]);
    const reach=Math.hypot(...sub(digit.tip,centre));
    // A jointed finger names its last stretch itself, so the claw carries on its tip bend.
    let d=digit.clawWay || (previous && Math.hypot(...sub(centre,previous))>1e-6 ? unit(sub(centre,previous)) : reach>1e-6 ? unit(sub(digit.tip,centre)) : digit.direction);
    const side=unit(move(digit.across,d,-dot(digit.across,d)));
    let inward=unit(move(digit.inward,d,-dot(digit.inward,d)));
    if(!Number.isFinite(inward[0])) inward=unit(cross(d,side));
    const fan=count<=1?0:2*index/(count-1)-1;
    // A toe whose claw would meet another toe or the ground eases its claw's turn (`clawEase`).
    const ease=digit.clawEase ?? 1;
    const turn=(radians(params[prefix+'Turn']||0)+(params[prefix+'Spread']||0)*fan*Math.PI/2)*ease, tilt=radians(params[prefix+'Tilt']||0)*ease;
    if(turn) d=unit(move(d.map(q=>q*Math.cos(turn)),side,Math.sin(turn)));
    if(tilt) d=unit(move(d.map(q=>q*Math.cos(tilt)),inward,Math.sin(tilt)));
    inward=unit(move(inward,d,-dot(inward,d)));
    const base=move(centre,d,(digit.clawBase ?? .25)*reach), hook=radians(40);
    const along=t=>Math.abs(hook)<1e-6 ? move(base,d,length*t)
      : move(move(base,d,length*Math.sin(hook*t)/hook),inward,length*(1-Math.cos(hook*t))/hook);
    const way=t=>unit(move(d.map(q=>q*Math.cos(hook*t)),inward,Math.sin(hook*t)));
    const rows=[rings[key+writingSide].slice(0,-1)];
    for(let j=1;rings[key+'Ring'+j+writingSide];j++) rows.push(rings[key+'Ring'+j+writingSide]);
    rows.forEach((row,j)=>{
      const t=j/rows.length, c=along(t), a=way(t), s=unit(move(side,a,-dot(side,a))), up=unit(cross(a,s));
      const taper=(1-t)**.85, wide=.42*radius*taper, tall=.62*radius*taper;
      row.forEach((v,k)=>{
        const angle=2*Math.PI*k/row.length, turned=digit.ringPhase ? digit.ringPhase+digit.ringWinding*angle : angle;
        sample(v,...move(move(c,s,wide*Math.cos(turned)),up,tall*Math.sin(turned)),c,axis0,u0);
      });
    });
    const tip=along(1);
    cap(rings[key+writingSide].at(-1),[tip[0],tip[1],Math.max(tip[2],.02*length)],axis0,u0);
  }
  for(const side of ['L','R']) {
  writingSide=side;
  const clawParams=side==='L'?p:rightParams;
  if (rings['claw0'+side]) {
    const size=clawParams.claws, end=move(wristL,fore,.90*HL);
    const count=fingersOn(features,side), row=clawRow(features,'claw',side);
    for (let i=0;i<(count || row);i++) {
      if(count) {
        placeDigitClaw('claw'+i,digitTips['finger'+(i+1)+side],size,clawParams,'claw',i,count,fore,handU);
        continue;
      }
      const {o,size:fit}=clawPlace(i,row), r=Math.min(.15*fit*HWd,.10*size+.5);
      // Claws curve toward the palm, which faces the body.
      spike(rings['claw'+i+side],move(end,handU,.30*o*HWd),fore,handU,r,r,move(move(fore,handU,.30*o),armW,-.30),size,fore,handU,'claw'+i);
    }
    if(!features.fist) spike(rings['claw'+row+side],move(thumbAt,thumbAxis,.34*HL),thumbAxis,thumbU,.6*thumbR,.6*thumbR,thumbAxis,.7*size,fore,handU,'claw'+row);
  }
  if (rings['toeClaw0'+side]) {
    const size=clawParams.toeClaws, z=.20*AH;
    const count=toesOn(features,side)+Number(!!features['backToe'+side]), row=clawRow(features,'toeClaw',side);
    for (let i=0;i<(count || row);i++) {
      if(count) {
        placeDigitClaw('toeClaw'+i,digitTips['toe'+(i+1)+side],size,clawParams,'toeClaw',i,count,Z,X);
        continue;
      }
      const {o,size:fit}=clawPlace(i,row), r=Math.min(.14*fit*FW,.10*size+.5);
      spike(rings['toeClaw'+i+side],footPoint([heel+.94*FL,ankleL[1]+.30*o*FW,z],clawParams),X,Z,r,r,[1,.18*o,-Math.min(.10,.6*z/Math.max(size,1e-3))],size,Z,X,'toeClaw'+i);
    }
  }
  }
  writingSide=null;
  // The middle of the back, ring by ring, and the way along it at each of its points.
  const backOf=r => [trunk[r][0][0]-trunk[r][3],0,trunk[r][0][2]];
  const placedAt=v => [0,1,2].map(n => positions[3*v+n]/scale);
  function ridge(name,path,sizes,size,long,frame) {
    sizes.forEach((share,i) => {
      const c=path[i+1], t=direction(path[i],path[i+2]), n=cross(t,Y);
      const gap=Math.min(Math.hypot(...sub(c,path[i])),Math.hypot(...sub(path[i+2],c)));
      const [axis,u,way]=frame(i,n,t);
      spike(rings[name+i],c,n,cross(Y,n),Math.min(long(share),.48*gap),Math.max(.4,.10*share*size+.3),way,share*size,axis,u);
    });
  }
  if (rings.spike0) {
    const path=[SPIKE_ROWS[0]-1,...SPIKE_ROWS,SPIKE_ROWS.at(-1)+1].map(backOf);
    ridge('spike',path,SPIKE_SIZES,p.spikes,share => .5*share*(p.spikeWidth ?? 3),(i,n,t) => [Z,X,move(n,t,.25)]);
  }
  if (rings.mane0) {
    // Tufts lie back and down, as hair does.
    const back=ring => placedAt(ring[ring.length/2]);
    const path=[backOf(5),backOf(6),backOf(7),back(rings.H2),back(rings.H3),back(rings.H4)];
    ridge('mane',path,MANE_SIZES,p.mane,() => Infinity,(i,n,t) => [...(i<2 ? [Z,X] : [headAxis,headU]),move(n.map(m => .9*m),t,-.45)]);
  }
  // Fur hangs down the back of a limb, toward the hand or the foot.
  function tufts(name,points,size,long,wide,axis,u) {
    points.forEach((c,i) => {
      const t=direction(points[0],points.at(-1)), n=u.map(m => -m);
      spike(rings[name+i+'L'],c,n,t,long,wide,move(unit(move(n,t,-dot(n,t))).map(m => .75*m),t,.65),size*[1,.85,.7][i],axis,u);
    });
  }
  if (rings.armFur0L) {
    const radius=f => f<.3 ? .56*ET+(.50*FT-.56*ET)*f/.3 : .50*FT+(.50*WT-.50*FT)*(f-.3)/.7;
    tufts('armFur',[.12,.40,.68].map(f => move(between(elbowL,wristL,f),handU,-radius(f))),p.armFur,.14*p.forearmLength,.22*FT,fore,handU);
  }
  if (rings.legFur0L) {
    const u=ringU(shin), calf=move(between(kneeL,ankleL,.28),u,-.66*CT), ankle=move(ankleL,X,-.55*AT);
    tufts('legFur',[.25,.60,.95].map(f => between(calf,ankle,f)),p.legFur,.12*p.shinLength,.20*CT,shin,u);
  }
  // Each piece's own move, turn and size (the stage's piece tools) go on top of the sliders, once
  // every piece is placed: a finger or toe carries its claw, the tail its tufts and its bones.
  applyPieceEdits(positions,frames,rings,recipe.pieces,scale,tailPivots && {tail:tailPivots});

  // ------------------------------------------------------------ skeleton
  const pivots=[['Root',null,hipMid],['Pelvis',ROOT,spine(.10)],['Chest',ROOT,spine(.55)],['Head',CHEST,headPivot]];
  for (const side of ['L','R']) {
    const first=side==='L'?ARM_L:ARM_R;
    pivots.push(['Arm1_'+side,CHEST,joints['shoulder'+side]],['Arm2_'+side,first,joints['elbow'+side]],['Hand_'+side,first+1,joints['wrist'+side]]);
  }
  for (const side of ['L','R']) {
    const first=side==='L'?LEG_L:LEG_R;
    pivots.push(['Leg1_'+side,PELVIS,joints['hip'+side]],['Leg2_'+side,first,joints['knee'+side]],['Foot_'+side,first+1,joints['ankle'+side]]);
  }
  if (tailPivots) pivots.push(['Tail1',PELVIS,tailPivots[0]],['Tail2',TAIL,tailPivots[1]]);
  if (jawPivot) pivots.push(['Jaw',HEAD,jawPivot]);
  const nodes=pivots.map(([name,parent,pivot]) => ({name:'Bone_'+name,parent,pivot:pivot.map(n => n*scale)}));
  for (const key of Object.keys(joints)) joints[key]=joints[key].map(n => n*scale);
  let halfWidth=0,height=0,low=Infinity;
  for (let i=0;i<positions.length;i+=3) {
    halfWidth=Math.max(halfWidth,positions[i+1]); height=Math.max(height,positions[i+2]); low=Math.min(low,positions[i+2]);
  }
  const uvs=new Float32Array(counts.vertices*2);
  for (let v=0;v<counts.vertices;v++) {
    uvs[2*v]=.5+positions[3*v+1]/(2*halfWidth); uvs[2*v+1]=1-(positions[3*v+2]-low)/(height-low);
  }
  // A mouth that opens is built shut and then opened the way its jaw bone turns it, so the bone can
  // shut it again. Open, the two lips are apart: they are no longer one point of the skin.
  const gape=features.mouth && jawPivot ? Math.max(0,p.mouthOpen ?? 0)*MOUTH_GAPE : 0;
  if (gape) {
    const jaw=topology.jaw, [px,,pz]=nodes[jaw].pivot, c=Math.cos(gape), s=Math.sin(gape);
    for (let v=0;v<counts.vertices;v++) {
      const bones=topology.groups[topology.vertexGroup[v]];
      if (!bones.includes(jaw)) continue;
      const w=1/bones.length, x=positions[3*v]-px, z=positions[3*v+2]-pz;
      positions[3*v]+=w*(x*c+z*s-x); positions[3*v+2]+=w*(z*c-x*s-z);
    }
  }
  // `lips` pairs each lower lip point with its upper one whatever the mouth does; `twin` is that
  // pairing only while they share a place.
  const lips=topology.twin, twin=gape ? undefined : lips;
  const normals=bodyNormals(positions,faces,twin);
  return { ...topology, lips, twin, positions, normals, uvs, frames, nodes, joints, height, bustMeasure, bellyMeasure, gripHandles, neckTop, ...(bump && { bumps:{ belly:bump } }) };
}
