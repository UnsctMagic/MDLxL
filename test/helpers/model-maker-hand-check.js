// Checks for the jointed hand: which triangles of one hand cut through each other.
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

// Does the segment p-q pass through the inside of triangle a,b,c?
function segmentHits(p,q,a,b,c) {
  const e1=sub(b,a), e2=sub(c,a), d=sub(q,p), h=cross(d,e2), det=dot(e1,h);
  if(Math.abs(det)<1e-12) return false;
  const s=sub(p,a), u=dot(s,h)/det;
  if(u<=1e-6 || u>=1-1e-6) return false;
  const k=cross(s,e1), v=dot(d,k)/det;
  if(v<=1e-6 || u+v>=1-1e-6) return false;
  const t=dot(e2,k)/det;
  return t>1e-6 && t<1-1e-6;
}
export function trianglesCross(A,B) {
  for(let i=0;i<3;i++) if(segmentHits(A[i],A[(i+1)%3],...B) || segmentHits(B[i],B[(i+1)%3],...A)) return true;
  return false;
}

/** Pairs of surfaces of the left hand that cut through each other: digit against digit, and digit
 * against palm. A digit's base sits inside the palm on purpose, so its first band is left out
 * of the palm test. */
export function handCrossings(body) {
  const point=v=>[body.positions[3*v],body.positions[3*v+1],body.positions[3*v+2]];
  const tri=f=>[0,1,2].map(k=>body.faces[3*f+k]);
  const digits=new Map(), palm=[];
  for(let f=0;f<body.facePart.length;f++) {
    const digit=body.faceDigit?.[f], t=tri(f);
    if(digit) { if(digit.kind==='finger' && digit.side==='L') { if(!digits.has(digit)) digits.set(digit,[]); digits.get(digit).push(f); } continue; }
    if(body.facePart[f]==='hand' && t.every(v=>body.positions[3*v+1]>0)) palm.push(f);
  }
  const found=[];
  const test=(name,left,right)=>{
    for(const f of left) {
      const a=tri(f), A=a.map(point);
      for(const g of right) {
        const b=tri(g);
        if(a.some(v=>b.includes(v))) continue;
        if(trianglesCross(A,b.map(point))) { found.push(name); return; }
      }
    }
  };
  const list=[...digits];
  for(let i=0;i<list.length;i++) {
    const [digit,faces]=list[i], base=new Set(digit.rows[0]);
    const clear=faces.filter(f=>!tri(f).some(v=>base.has(v)));
    test('finger '+digit.index+' / palm',clear,palm);
    for(let j=i+1;j<list.length;j++) test('finger '+digit.index+' / finger '+list[j][0].index,faces,list[j][1]);
  }
  return found;
}
