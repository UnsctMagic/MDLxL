// Checks for the toed foot: which surfaces of the left foot cut through each other or the ground.
import { trianglesCross } from './model-maker-hand-check.js';

/** Pairs of surfaces of the left foot that cut through each other (toe against toe, claws
 * included, and toe against the foot), and toes that reach under the ground. A toe's root sits
 * inside the foot on purpose and its next ring where it leaves it, so the bands touching those two
 * rings are left out of the foot test. */
export function footCrossings(body) {
  const point=v=>[body.positions[3*v],body.positions[3*v+1],body.positions[3*v+2]];
  const tri=f=>[0,1,2].map(k=>body.faces[3*f+k]);
  const digits=new Map(), foot=[];
  for(let f=0;f<body.facePart.length;f++) {
    const digit=body.faceDigit?.[f], t=tri(f);
    if(digit) { if(digit.kind==='toe' && digit.side==='L') { if(!digits.has(digit)) digits.set(digit,[]); digits.get(digit).push(f); } continue; }
    if(body.facePart[f]==='foot' && t.every(v=>body.positions[3*v+1]>0)) foot.push(f);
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
    const [digit,faces]=list[i], inside=new Set([...digit.rows[0],...(digit.rows[1] || [])]);
    for(const f of faces) if(tri(f).some(v=>point(v)[2]< -1e-6)) { found.push('toe '+digit.index+' / ground'); break; }
    test('toe '+digit.index+' / foot',faces.filter(f=>!tri(f).some(v=>inside.has(v))),foot);
    for(let j=i+1;j<list.length;j++) test('toe '+digit.index+' / toe '+list[j][0].index,faces,list[j][1]);
  }
  return found;
}
