import { recalculateNormals } from './editor-document.js';
import { BODY_DETAILS } from './model-maker-params.js';

// Rings bottom to top. T4 and T5 give their side points to the armhole; H1-H4 are the head.
const TRUNK = ['T0','T1','T2','T3','T4','T5','T6','T7','H1','H2','H3','H4'];
const TRUNK_PARTS = ['hips','hips','waist','chest','chest','chest','neck','neck','head','head','head','head'];
const HOLE = 4, HEAD_ROW = 8;
const ARM = ['A1','A2','A3','A4','A5','Hd1','Hd2'];
const ARM_PARTS = ['upper-arm','upper-arm','upper-arm','forearm','forearm','hand','hand'];
const ARM_BONES = [[0],[0],[0,1],[1],[1,2],[2],[2]];
const LEG = ['L1','L2','L3','L4','Ft1','Ft2'];
const LEG_PARTS = ['thigh','thigh','shin','shin','foot','foot'];
const LEG_BONES = [[0],[0,1],[1],[1,2],[2],[2]];
// Indices refer to the creation order in the skeleton table.
const ROOT = 0, PELVIS = 1, CHEST = 2, HEAD = 3;
const ARM_L = 4, ARM_R = 7, LEG_L = 10, LEG_R = 13, TAIL = 16;
const cached = new Map();

/** Which optional pieces a recipe switches on: a slider at zero leaves its piece out of the mesh. */
export function bodyFeatures(params) {
  return { ears: params.ears > 0, tusks: params.tusks > 0, horns: params.horns > 0, tail: params.tail > 0 };
}

export function buildTopology(detail, features = {}) {
  const flags = ['ears','tusks','horns','tail'].filter(key => features[key]);
  const cacheKey = detail + ':' + flags.join(',');
  if (cached.has(cacheKey)) return cached.get(cacheKey);
  const h = BODY_DETAILS[detail].columns;
  const N = 2*h + 2, A = 2*h, G = h+3;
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
  TRUNK.forEach((name, r) => {
    const ring = rings[name] = Array.from({ length: N }, (_, k) => vertex(TRUNK_PARTS[r], trunkBinding(r,k)));
    ring.forEach((v,k) => { mirrorOf[v] = ring[(N-k)%N]; });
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
  const sided = (first, side) => first + (side === 'L' ? 0 : 3);
  twice(side => {
    const first = sided(ARM_L, side);
    ARM.forEach((name,i) => {
      rings[name+side] = Array.from({ length: A }, () => vertex(ARM_PARTS[i],ARM_BONES[i].map(n => n+first)));
    });
    rings['handTip'+side] = [vertex('hand',[first+2])];
    for (const name of ['thumbBase','thumbMiddle','thumbTip'])
      rings[name+side] = Array.from({ length: name === 'thumbTip' ? 1 : 3 }, () => vertex('hand',[first+2]));
  });
  twice(side => {
    const first = sided(LEG_L, side);
    LEG.forEach((name,i) => {
      rings[name+side] = Array.from({ length: G }, () => vertex(LEG_PARTS[i],LEG_BONES[i].map(n => n+first)));
    });
    rings['sole'+side] = [vertex('foot',[first+2])];
  });
  const bodyVertices = group.length;
  // Optional pieces come after every body vertex, so body indices never shift.
  if (features.ears) twice(side => { rings['ear'+side] = Array.from({ length: 4 }, () => vertex('head',[HEAD])); });
  if (features.tusks) twice(side => {
    rings['tusk0'+side] = Array.from({ length: 3 }, () => vertex('head',[HEAD]));
    rings['tusk1'+side] = Array.from({ length: 3 }, () => vertex('head',[HEAD]));
    rings['tuskTip'+side] = [vertex('head',[HEAD])];
  });
  if (features.horns) twice(side => {
    for (const name of ['horn0','horn1','horn2']) rings[name+side] = Array.from({ length: 4 }, () => vertex('head',[HEAD]));
    rings['hornTip'+side] = [vertex('head',[HEAD])];
  });
  if (features.tail) {
    [[PELVIS],[TAIL],[TAIL+1]].forEach((bones,i) => {
      const ring = rings['tail'+i] = Array.from({ length: 4 }, () => vertex('hips',bones));
      mirrorOf[ring[1]] = ring[3]; mirrorOf[ring[3]] = ring[1];
    });
    rings.tailTip = [vertex('hips',[TAIL+1])];
  }
  const mirror = Uint16Array.from(mirrorOf);

  function face(a,b,c,part) { indices.push(a,b,c); facePart.push(part); }
  function pair(a,b,c,part) {
    face(a,b,c,part);
    face(mirror[c],mirror[b],mirror[a],part);
  }
  // Define only the left half, including centre-line edges. Mirroring each
  // triangle reverses both winding and the diagonal on its opposite quad.
  function halfLoft(names, parts, tip) {
    for (let r = 0; r < names.length; r++) {
      const p = rings[names[r]], q = rings[names[r+1]], part = parts[r], half = p.length/2;
      for (let k = 0; k < half; k++) {
        if (names === TRUNK && r === HOLE && k > 0 && k < h) continue;
        if (!q) pair(p[k],p[k+1],tip,part);
        else {
          pair(p[k],p[k+1],q[k+1],part);
          pair(p[k],q[k+1],q[k],part);
        }
      }
    }
  }
  halfLoft(TRUNK,TRUNK_PARTS,crown);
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
    lower.forEach((v,i) => add(v,lower[(i+1)%lower.length],tip,lastPart));
  }
  const spans = (names, parts) => names.map((name,i) => [rings[name+'L'],parts[i]]);
  limbLoft(rings.A0L,spans(ARM,ARM_PARTS),rings.handTipL[0],true);
  limbLoft(rings.thumbBaseL,[[rings.thumbMiddleL,'hand']],rings.thumbTipL[0],false);
  limbLoft(rings.L0L,spans(LEG,LEG_PARTS),rings.soleL[0],true);
  if (features.ears) {
    const [top,bottom,front,tip] = rings.earL;
    pair(top,front,tip,'head'); pair(front,bottom,tip,'head'); pair(bottom,top,tip,'head');
  }
  if (features.tusks) limbLoft(rings.tusk0L,[[rings.tusk1L,'head']],rings.tuskTipL[0],false);
  if (features.horns) limbLoft(rings.horn0L,[[rings.horn1L,'head'],[rings.horn2L,'head']],rings.hornTipL[0],false);
  if (features.tail) halfLoft(['tail0','tail1','tail2'],['hips','hips','hips'],rings.tailTip[0]);
  const vertices = group.length, triangles = indices.length/3;
  const result = { rings, crown, crotch, mirror, groups, vertexGroup: Uint8Array.from(group), vertexPart, facePart,
    faces: Uint16Array.from(indices), bodyVertices, tail: !!features.tail, counts: { vertices, triangles } };
  cached.set(cacheKey,result);
  return result;
}

const X = [1,0,0], Y = [0,1,0], Z = [0,0,1];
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

export function buildBody(recipe, features = bodyFeatures(recipe.params)) {
  const { detail, scale } = recipe, p = { ...recipe.params };
  for (const key of bulkKeys) p[key] *= p.bulk;
  const topology = buildTopology(detail,features);
  const { rings, counts, mirror, faces } = topology;
  const positions = new Float32Array(counts.vertices*3), frames = new Float32Array(counts.vertices*9);
  const joints = bodyJoints(p);
  const {hipMid,hipL,ankleL,kneeL,shoulderMid,shoulderL,elbowL,wristL,handTipL,headPivot} = joints;
  const h = BODY_DETAILS[detail].columns;
  // The spine runs straight from hips to shoulders; a hunch rounds the back out behind that line.
  const lean = radians(p.hunch), backward = [-Math.cos(lean),0,Math.sin(lean)];
  const spine = t => move(between(hipMid,shoulderMid,t),backward,.012*p.hunch*p.torsoLength*Math.sin(Math.PI*t)*.35);
  // Each left-side sample writes its reflected partner. The frame is
  // (axis, radial, axis × radial), so its third vector changes handedness.
  function sample(v,x,y,z,center,axis,u,single=false) {
    const m=mirror[v], offset=3*v, f=9*v;
    y = m===v ? 0 : Math.max(0,y);
    positions[offset]=x*scale; positions[offset+1]=y*scale; positions[offset+2]=z*scale;
    let rx=x-center[0], ry=y-center[1], rz=z-center[2];
    const along=rx*axis[0]+ry*axis[1]+rz*axis[2];
    rx-=along*axis[0]; ry-=along*axis[1]; rz-=along*axis[2];
    const len=Math.sqrt(rx*rx+ry*ry+rz*rz);
    if (single || len<1e-6) [rx,ry,rz]=u;
    else { rx/=len; ry/=len; rz/=len; }
    frames.set(axis,f); frames[f+3]=rx; frames[f+4]=ry; frames[f+5]=rz;
    frames[f+6]=axis[1]*rz-axis[2]*ry; frames[f+7]=axis[2]*rx-axis[0]*rz; frames[f+8]=axis[0]*ry-axis[1]*rx;
    if (m!==v) {
      const o=3*m, g=9*m;
      positions[o]=positions[offset]; positions[o+1]=-positions[offset+1]; positions[o+2]=positions[offset+2];
      for (let i=0;i<9;i++) frames[g+i]=(i===1||i===4||i===6||i===8) ? -frames[f+i] : frames[f+i];
    }
  }
  const cap = (v,pt,a,u) => sample(v,...pt,pt,a,u,true);

  // ------------------------------------------------------------ trunk
  const HW=p.hipsWidth, HD=p.hipsDepth, WW=p.waistWidth, WD=p.waistDepth, CW=p.chestWidth, CD=p.chestDepth;
  const NW=p.neckWidth, ND=p.neckDepth, ST=p.shoulderThickness, sq=p.trunkSquare;
  const neckBase = move(move(shoulderMid,X,.35*p.headForward),Z,.20*ST+.25*p.neckLength);
  // [centre, half width, front depth, back depth]
  const trunk = [
    [spine(0), HW/2, .50*HD, .50*HD+p.rear],
    [spine(.20), (.55*HW+.45*WW)/2, (HD+WD)/4+.9*p.belly, (HD+WD)/4+.55*p.rear],
    [spine(.42), WW/2, WD/2+.55*p.belly, WD/2],
    [spine(.66), CW/2, CD/2+.45*p.pecs, .50*CD],
    [spine(.84), 0, CD/2+p.pecs, .54*CD],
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
      sample(ring[k],x,y,z,center,Z,X);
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
  head.forEach(([cx,cz,half,front,back],i) => {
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
  let armW=holeW;
  armRows.forEach(([center,axis,radii,exponent],i) => {
    const u=ringU(axis); armW=positiveW(axis,u,armW);
    ellipse(rings[ARM[i]+'L'],center,axis,u,armW,radii,Math.PI/(2*h),exponent);
  });
  const handU=ringU(fore);
  cap(rings.handTipL[0],handTipL,fore,handU);
  const thumbAxis=unit(move(fore.map(n => .6*n),handU,.8)), thumbU=ringU(thumbAxis), thumbW=cross(thumbAxis,thumbU);
  const thumbAt=move(move(palm,handU,.42*HWd),fore,-.12*HL), thumbR=.17*HWd;
  ellipse(rings.thumbBaseL,thumbAt,thumbAxis,thumbU,thumbW,[thumbR,thumbR,thumbR,thumbR],0);
  ellipse(rings.thumbMiddleL,move(thumbAt,thumbAxis,.22*HL),thumbAxis,thumbU,thumbW,[.8*thumbR,.8*thumbR,.8*thumbR,.8*thumbR],0);
  cap(rings.thumbTipL[0],move(thumbAt,thumbAxis,.40*HL),thumbAxis,thumbU);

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
  legRows.forEach(([center,axis,radii,exponent,slope],i) => {
    const u=ringU(axis), w=positiveW(axis,u,Y);
    ellipse(rings[LEG[i]+'L'],center,axis,u,w,radii,1.5*Math.PI,exponent,slope);
  });
  cap(rings.soleL[0],footMid,Z,X);

  // ------------------------------------------------------------ optional pieces
  if (rings.earL) {
    const lift=radians(p.earAngle), at=[hx-.14*D,.43*W,zb+.52*HH];
    const tip=move(at,unit([-.55*Math.cos(lift),Math.cos(lift),Math.sin(lift)+.15]),p.ears+.07*W);
    const center=headPoint(...at);
    [[at[0],at[1],at[2]+.11*HH],[at[0]-.02*D,at[1],at[2]-.10*HH],[at[0]+.11*D,at[1]-.02*W,at[2]-.01*HH],tip]
      .forEach((pt,i) => sample(rings.earL[i],...headPoint(...pt),center,headAxis,Y,i===3));
  }
  if (rings.tusk0L) {
    const size=p.tusks, r=.11*size+.5;
    // On the jaw's front corner, a little outside it, so the whole tusk shows.
    const at=[head[0][0]+.80*head[0][3],.74*head[0][2],head[0][1]+.02*HH];
    const local=(name,center,radius) => rings[name].forEach((v,k) => {
      const angle=Math.PI/2+2*Math.PI*k/3;
      sample(v,...headPoint(center[0]+radius*Math.cos(angle),center[1]+radius*Math.sin(angle),center[2]),
        headPoint(...center),headAxis,headU);
    });
    local('tusk0L',at,r);
    local('tusk1L',[at[0]+.16*size,at[1]+.24*size,at[2]+.50*size],.66*r);
    cap(rings.tuskTipL[0],headPoint(at[0]+.10*size,at[1]+.30*size,at[2]+size),headAxis,headU);
  }
  if (rings.horn0L) {
    const size=p.horns, lift=radians(p.hornAngle), r=.09*size+1;
    const start=[0,Math.cos(lift),Math.sin(lift)];
    const p0=[hx-.04*D,.27*W,zb+.84*HH], p1=move(p0,start,.42*size);
    const d1=unit(move(move(start,X,.55),Z,.40)), p2=move(p1,d1,.33*size);
    const d2=unit(move(move(start,X,.9),Z,.75).map((n,i) => i===1 ? .25*n : n));
    const tip=move(p2,d2,.30*size);
    const section=(name,center,axis,radius) => {
      const u=unit(move(X,axis,-axis[0])), w=cross(axis,u);
      rings[name].forEach((v,k) => {
        const angle=Math.PI/4+Math.PI*k/2;
        const pt=move(move(center,u,radius*Math.cos(angle)),w,radius*Math.sin(angle));
        sample(v,...headPoint(...pt),headPoint(...center),headAxis,headU);
      });
    };
    section('horn0L',p0,start,r); section('horn1L',p1,unit(move(start,d1,1)),.74*r); section('horn2L',p2,unit(move(d1,d2,1)),.46*r);
    cap(rings.hornTipL[0],headPoint(...tip),headAxis,headU);
  }
  let tailPivots=null;
  if (rings.tail0) {
    const size=p.tail, r=Math.max(1.2,.13*HD);
    const p0=move(spine(.08),X,-.80*trunk[0][3]);
    const d0=unit([-.70,0,-.71]), d1=unit([-.88,0,-.47]), d2=unit([-.98,0,-.18]);
    const p1=move(p0,d0,.34*size), p2=move(p1,d1,.33*size), tip=move(p2,d2,.33*size);
    const section=(name,center,axis,radius) => {
      const up=unit(move(Z,axis,-axis[2]));
      const ring=rings[name];
      sample(ring[0],...move(center,up,radius),center,axis,up);
      sample(ring[1],...move(center,Y,radius),center,axis,up);
      sample(ring[2],...move(center,up,-radius),center,axis,up);
    };
    section('tail0',p0,d0,r); section('tail1',p1,unit(move(d0,d1,1)),.70*r); section('tail2',p2,unit(move(d1,d2,1)),.42*r);
    cap(rings.tailTip[0],tip,d2,Z);
    tailPivots=[p0,p1];
  }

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
  const normals=recalculateNormals({Vertices:positions,Faces:faces});
  return { ...topology, positions, normals, uvs, frames, nodes, joints, height };
}
