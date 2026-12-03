import { Vector3 } from 'three';
import { solveTwoBone } from './pose-ik.js';
import { recalculateNormals } from './editor-document.js';
import { BODY_DETAILS } from './model-maker-params.js';

const TRUNK = ['T0','T1','T2','T3','T4','T5','T6','H1','H2','H3','H4'];
const ARM = ['A1','A2','A3','A4','Hd1','Hd2'];
const LEG = ['L1','L2','L3','L4','Ft1','Ft2'];
// Indices refer to the creation order in the skeleton table.
const ROOT = 0, PELVIS = 1, CHEST = 2, HEAD = 3;
const ARM_L = 4, ARM_R = 7, LEG_L = 10, LEG_R = 13;
const cached = new Map();

export function buildTopology(detail) {
  if (cached.has(detail)) return cached.get(detail);
  const { columns: h, vertices, triangles } = BODY_DETAILS[detail];
  const N = 2*h + 2, A = 2*h, G = h+3;
  const rings = {}, groups = [], vertexGroup = new Uint8Array(vertices);
  const mirror = new Uint16Array(vertices), vertexPart = [], facePart = [], indices = [];
  const groupIds = new Map();
  let next = 0;
  function vertex(part, bones) {
    const key = bones.join(',');
    if (!groupIds.has(key)) groupIds.set(key, groups.push(bones) - 1);
    vertexGroup[next] = groupIds.get(key);
    vertexPart[next] = part;
    return next++;
  }
  function trunkBinding(r, k) {
    const mid = k === 0 || k === h+1, left = k <= h;
    if (r === 0) return mid ? [PELVIS,LEG_L,LEG_R] : [PELVIS,left ? LEG_L : LEG_R];
    if (r === 1) return [PELVIS,CHEST];
    if ((r === 3 || r === 4) && !mid) return [CHEST,left ? ARM_L : ARM_R];
    return r < 5 ? [CHEST] : r === 5 ? [CHEST,HEAD] : [HEAD];
  }
  const trunkParts = ['hips','waist','chest','chest','chest','neck','head','head','head','head','head'];
  TRUNK.forEach((name, r) => {
    const ring = rings[name] = Array.from({ length: N }, (_, k) => vertex(trunkParts[r], trunkBinding(r,k)));
    ring.forEach((v,k) => { mirror[v] = ring[(N-k)%N]; });
  });
  const crown = vertex('head',[HEAD]), crotch = vertex('hips',[PELVIS,LEG_L,LEG_R]);
  mirror[crown] = crown; mirror[crotch] = crotch;

  function appendLimb(names, size, parts, firstBone, side) {
    const chain = [[0],[0,1],[1],[1,2],[2],[2]];
    const start = next;
    names.forEach((name,i) => {
      rings[name+side] = Array.from({ length: size }, () => vertex(parts[i],chain[i].map(n=>n+firstBone)));
    });
    const endPart = parts.at(-1), endBone = [firstBone+2];
    const tip = vertex(endPart,endBone);
    if (names === ARM) {
      rings['handTip'+side] = [tip];
      for (const name of ['thumbBase','thumbMiddle','thumbTip'])
        rings[name+side] = Array.from({length: name==='thumbTip'?1:3}, () => vertex(endPart,endBone));
    } else rings['sole'+side] = [tip];
    if (side === 'R') for (let v=start; v<next; v++) {
      const left = v - (next-start);
      mirror[left]=v; mirror[v]=left;
    }
  }
  for (const side of ['L','R']) appendLimb(ARM,A,['upper-arm','upper-arm','forearm','forearm','hand','hand'],side==='L'?ARM_L:ARM_R,side);
  for (const side of ['L','R']) appendLimb(LEG,G,['thigh','thigh','shin','shin','foot','foot'],side==='L'?LEG_L:LEG_R,side);
  function face(a,b,c,part) { indices.push(a,b,c); facePart.push(part); }
  function pair(a,b,c,part) {
    face(a,b,c,part);
    face(mirror[c],mirror[b],mirror[a],part);
  }
  // Define only the left half, including centre-line edges. Mirroring each
  // triangle reverses both winding and the diagonal on its opposite quad.
  for (let r=0; r<TRUNK.length; r++) {
    const p = rings[TRUNK[r]], q = rings[TRUNK[r+1]], part = trunkParts[r];
    for (let k=0; k<=h; k++) {
      if (r===3 && k>0 && k<h) continue;
      if (!q) pair(p[k],p[k+1],crown,part);
      else {
        pair(p[k],p[k+1],q[k+1],part);
        pair(p[k],q[k+1],q[k],part);
      }
    }
  }
  rings.A0L = [...rings.T4.slice(1,h+1), ...rings.T3.slice(1,h+1).reverse()];
  rings.L0L = [crotch,...rings.T0.slice(0,h+2)];
  rings.A0R = rings.A0L.map(v=>mirror[v]); rings.L0R = rings.L0L.map(v=>mirror[v]);
  function limbLoft(start, spans, tip, inward) {
    let lower = start;
    const add = inward ? (a,b,c,part) => pair(c,b,a,part) : pair;
    for (const [upper,part] of spans) {
      for (let i=0;i<lower.length;i++) {
        const j=(i+1)%lower.length;
        add(lower[i],lower[j],upper[j],part); add(lower[i],upper[j],upper[i],part);
      }
      lower = upper;
    }
    const lastPart = spans.at(-1)[1];
    lower.forEach((v,i)=>add(v,lower[(i+1)%lower.length],tip,lastPart));
  }
  function spans(names) { return names.map(name=>[rings[name+'L'],vertexPart[rings[name+'L'][0]]]); }
  limbLoft(rings.A0L,spans(ARM),rings.handTipL[0],true);
  limbLoft(rings.thumbBaseL,[[rings.thumbMiddleL,'hand']],rings.thumbTipL[0],false);
  limbLoft(rings.L0L,spans(LEG),rings.soleL[0],true);
  const result = { rings, crown, crotch, mirror, groups, vertexGroup, vertexPart, facePart,
    faces: Uint16Array.from(indices), counts: { vertices, triangles } };
  cached.set(detail,result);
  return result;
}

const X = [1,0,0], Y = [0,1,0], Z = [0,0,1];
const radians = degrees => degrees * Math.PI / 180;
const armDir = [0,Math.sin(radians(38)),-Math.cos(radians(38))];
const move = (p,a,d) => [p[0]+a[0]*d,p[1]+a[1]*d,p[2]+a[2]*d];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a => { const len = Math.hypot(...a); return a.map(x=>x/len); };
const between = (start,end,t) => move(start,sub(end,start),t);
const direction = (start,end) => unit(sub(end,start));
const reflect = p => [p[0],-p[1],p[2]];
const positiveW = (a,u,toward) => {
  const w = cross(a,u);
  return dot(w,toward) < 0 ? w.map(n=>-n) : w;
};
const ringU = a => unit(move(X,a,-a[0]));
const signedPower = (x,e) => Math.sign(x)*Math.abs(x)**(2/e);
function jointBetween(start,end,upper,lower,bend) {
  const root = new Vector3(...start), target = new Vector3(...end);
  const pole = root.clone(); pole.x += bend;
  return solveTwoBone({ root, middle:pole, end:target, lengths:[upper,lower], tolerance:1e-8 },target,pole).middle.toArray();
}

function bodyJoints(p) {
  const legLen = .998*(p.thighLength+p.shinLength), lateral = (p.stanceWidth-p.hipJointWidth)/2;
  const rise2 = legLen*legLen-lateral*lateral;
  const hipZ = p.ankleHeight + Math.sqrt(rise2<0 ? .25*legLen*legLen : rise2);
  const hipMid = [0,0,hipZ], ankleL = [0,p.stanceWidth/2,p.ankleHeight], hipL = [0,p.hipJointWidth/2,hipZ];
  const kneeL = jointBetween(hipL,ankleL,p.thighLength,p.shinLength,1);
  const lean = radians(p.hunch), shoulderMid = move(hipMid,[Math.sin(lean),0,Math.cos(lean)],p.torsoLength);
  const shoulderL = move(shoulderMid,Y,p.shoulderJointWidth/2);
  const wristL = move(shoulderL,armDir,.998*(p.upperArmLength+p.forearmLength));
  const elbowL = jointBetween(shoulderL,wristL,p.upperArmLength,p.forearmLength,-1);
  const handTipL = move(wristL,direction(elbowL,wristL),p.handLength);
  const headPivot = move(move(shoulderMid,X,p.headForward),Z,p.neckLength);
  const joints = {hipMid,shoulderMid,headPivot,ankleL,hipL,kneeL,shoulderL,wristL,elbowL,handTipL};
  for (const [key,point] of Object.entries(joints)) if (key.endsWith('L')) joints[key.slice(0,-1)+'R'] = reflect(point);
  return joints;
}

const bulkKeys = ['shoulderThickness','upperArmThickness','elbowThickness','forearmThickness','wristThickness',
  'thighThickness','kneeThickness','calfThickness','ankleThickness','chestWidth','chestDepth','neckWidth','neckDepth'];

export function buildBody(recipe) {
  const { detail, scale } = recipe, p = { ...recipe.params };
  for (const key of bulkKeys) p[key] *= p.bulk;
  const topology = buildTopology(detail);
  const { rings, counts, mirror, faces } = topology;
  const positions = new Float32Array(counts.vertices*3), frames = new Float32Array(counts.vertices*9);
  const joints = bodyJoints(p);
  const {hipMid,hipL,ankleL,kneeL,shoulderMid,shoulderL,elbowL,wristL,handTipL,headPivot} = joints;
  const spine = t => between(hipMid,shoulderMid,t);
  const hx = headPivot[0] + .12*p.headDepth, z0 = headPivot[2] - .10*p.headHeight;
  const drop = .5*p.thighThickness, crotchZ = hipMid[2]-drop;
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
  const trunk = [
    [spine(0),p.hipsWidth,p.hipsDepth], [spine(.40),p.waistWidth,p.waistDepth],
    [spine(.62),p.chestWidth,p.chestDepth],[spine(.84),0,.95*p.chestDepth],
    [shoulderMid,0,(p.chestDepth+p.neckDepth)/2],
    [move(move(shoulderMid,X,.3*p.headForward),Z,Math.max(.30*p.neckLength,.15*p.shoulderThickness)),1.35*p.neckWidth,1.25*p.neckDepth],
    [headPivot,p.neckWidth,p.neckDepth],
    [[hx+.04*p.headDepth+.5*p.snout,0,z0+.14*p.headHeight],p.headWidth*p.jaw,.82*p.headDepth+p.snout],
    [[hx+.25*p.snout,0,z0+.42*p.headHeight],p.headWidth,p.headDepth+.5*p.snout],
    [[hx,0,z0+.68*p.headHeight],.97*p.headWidth,.96*p.headDepth],
    [[hx-.03*p.headDepth,0,z0+.90*p.headHeight],.70*p.headWidth,.74*p.headDepth],
  ];
  const h=BODY_DETAILS[detail].columns;
  const holeCenter=move(move(shoulderL,Y,-.10*p.shoulderThickness),Z,-.25*p.shoulderThickness);
  const holeNormal=unit(move([0,.6,0],armDir,.4)), holeW=positiveW(holeNormal,X,Z);
  for (let r=0;r<trunk.length;r++) {
    const [center,width,depth]=trunk[r], ring=rings[TRUNK[r]], exponent=r<7?p.trunkSquare:2.4;
    for (let k=0;k<=h+1;k++) {
      const angle=Math.PI*k/(h+1);
      let x=center[0]+depth/2*signedPower(Math.cos(angle),exponent);
      let y=width/2*signedPower(Math.sin(angle),exponent), z=center[2];
      if (r===0 && (k===0 || k===h+1)) {
        x=(k===0?.40:-.45)*p.hipsDepth; z=crotchZ+(k===0?.5:.6)*drop;
      } else if ((r===3 || r===4) && k>0 && k<=h) {
        const phi=(r===4?1:-1)*Math.PI*(k-.5)/h;
        const pt=move(move(holeCenter,X,.50*p.shoulderThickness*Math.cos(phi)),holeW,.55*p.shoulderThickness*Math.sin(phi));
        [x,y,z]=pt;
      } else if (k===0) {
        if (r===1) x+=p.belly;
        if (r===7) z-=p.chin;
        if (r===8) x+=.05*p.headDepth;
        if (r===9) x+=p.brow;
      }
      sample(ring[k],x,y,z,center,Z,X);
    }
  }
  cap(topology.crown,[hx-.03*p.headDepth,0,z0+p.headHeight],Z,X);
  cap(topology.crotch,[0,0,crotchZ],Z,X);
  function ellipse(vertices,center,axis,u,w,radiusU,radiusW,startAngle,exponent=2) {
    for (let k=0;k<vertices.length;k++) {
      const angle=startAngle+2*Math.PI*k/vertices.length;
      const du=radiusU*signedPower(Math.cos(angle),exponent), dw=radiusW*signedPower(Math.sin(angle),exponent);
      sample(vertices[k],center[0]+du*u[0]+dw*w[0],center[1]+du*u[1]+dw*w[1],
        center[2]+du*u[2]+dw*w[2],center,axis,u);
    }
  }
  const upper=direction(shoulderL,elbowL), fore=direction(elbowL,wristL), armBisector=unit(move(upper,fore,1));
  const palm=move(wristL,fore,.45*p.handLength);
  const armRows=[
    [between(shoulderL,elbowL,.45),upper,p.upperArmThickness/2,p.upperArmThickness/2],
    [elbowL,armBisector,p.elbowThickness/2,p.elbowThickness/2],
    [between(elbowL,wristL,.30),fore,p.forearmThickness/2,p.forearmThickness/2],
    [wristL,fore,p.wristThickness/2,p.wristThickness/2],
    [palm,fore,p.handWidth/2,p.handThickness/2],
    [move(wristL,fore,.92*p.handLength),fore,.40*p.handWidth,.30*p.handThickness],
  ];
  let armW=holeW;
  armRows.forEach(([center,axis,ru,rw],i)=>{
    const u=ringU(axis); armW=positiveW(axis,u,armW);
    ellipse(rings[ARM[i]+'L'],center,axis,u,armW,ru,rw,Math.PI/(2*h));
  });
  const handU=ringU(fore);
  cap(rings.handTipL[0],handTipL,fore,handU);
  const thumbAxis=unit(move(fore.map(n=>.6*n),handU,.8)), thumbU=ringU(thumbAxis), thumbW=cross(thumbAxis,thumbU);
  const q=move(move(palm,handU,.45*p.handWidth),fore,-.10*p.handLength);
  ellipse(rings.thumbBaseL,q,thumbAxis,thumbU,thumbW,.16*p.handWidth,.16*p.handWidth,0);
  ellipse(rings.thumbMiddleL,move(q,thumbAxis,.20*p.handLength),thumbAxis,thumbU,thumbW,.13*p.handWidth,.13*p.handWidth,0);
  cap(rings.thumbTipL[0],move(q,thumbAxis,.36*p.handLength),thumbAxis,thumbU);

  const thigh=direction(hipL,kneeL), shin=direction(kneeL,ankleL), kneeAxis=unit(move(thigh,shin,1));
  const sole=[ankleL[0]+.22*p.footLength,ankleL[1],0];
  const legRows=[
    [between(hipL,kneeL,.30),thigh,.56*p.thighThickness,.45*p.thighThickness],
    [kneeL,kneeAxis,p.kneeThickness/2,p.kneeThickness/2],
    [move(between(kneeL,ankleL,.30),X,-.08*p.calfThickness),shin,.54*p.calfThickness,.46*p.calfThickness],
    [ankleL,Z,p.ankleThickness/2,p.ankleThickness/2],
    [[ankleL[0]+.16*p.footLength,ankleL[1],.45*p.ankleHeight],Z,.40*p.footLength,.46*p.footWidth],
    [sole,Z,.50*p.footLength,.50*p.footWidth],
  ];
  legRows.forEach(([center,axis,ru,rw],i)=>{
    const u=ringU(axis), w=positiveW(axis,u,Y);
    ellipse(rings[LEG[i]+'L'],center,axis,u,w,ru,rw,1.5*Math.PI,i>=4?2.6:2);
  });
  cap(rings.soleL[0],sole,Z,X);
  const pivots=[['Root',null,hipMid],['Pelvis',ROOT,spine(.10)],['Chest',ROOT,spine(.55)],['Head',CHEST,headPivot]];
  for (const side of ['L','R']) {
    const first=side==='L'?ARM_L:ARM_R;
    pivots.push(['Arm1_'+side,CHEST,joints['shoulder'+side]],['Arm2_'+side,first,joints['elbow'+side]],['Hand_'+side,first+1,joints['wrist'+side]]);
  }
  for (const side of ['L','R']) {
    const first=side==='L'?LEG_L:LEG_R;
    pivots.push(['Leg1_'+side,PELVIS,joints['hip'+side]],['Leg2_'+side,first,joints['knee'+side]],['Foot_'+side,first+1,joints['ankle'+side]]);
  }
  const nodes=pivots.map(([name,parent,pivot])=>({name:'Bone_'+name,parent,pivot:pivot.map(n=>n*scale)}));
  for (const key of Object.keys(joints)) joints[key]=joints[key].map(n=>n*scale);
  let halfWidth=0,height=0;
  for (let i=0;i<positions.length;i+=3) {
    halfWidth=Math.max(halfWidth,positions[i+1]); height=Math.max(height,positions[i+2]);
  }
  const uvs=new Float32Array(counts.vertices*2);
  for (let v=0;v<counts.vertices;v++) {
    uvs[2*v]=.5+positions[3*v+1]/(2*halfWidth); uvs[2*v+1]=1-positions[3*v+2]/height;
  }
  const normals=recalculateNormals({Vertices:positions,Faces:faces});
  return { ...topology, positions, normals, uvs, frames, nodes, joints, height };
}
