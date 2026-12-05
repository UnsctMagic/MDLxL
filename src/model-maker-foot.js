// Feet with real toes (the `footArch` feature), laid out as the owner's creature feet and Blizzard's
// are. Toes: a foot with a rounded heel, a sole with a slight arch and a top that slopes from the
// ankle down to the toes, which leave the front of that slope side by side, the big toe on the inside
// largest and furthest forward, the others shorter toward the outside. Talon: a bird's foot, three
// toes forward and one back from a knuckled mound under the raised ankle, each toe jointed, lying on
// its pads and ending in a point or a claw.
// Each toe bends where it leaves the foot (Knuckle bend) and at its last joint (Tip bend); Curl
// splits between them. A toe that would push into the ground lifts its last joint and then the whole
// toe at its root instead, so it rests on the ground; a bend or a turn stops where the toe would meet
// the foot, another toe or a claw. Coordinates are the body's: X forward, Y out to the left, Z up; the right foot is the mirror.
import { digitSetting, DIGIT_NORMAL } from './model-maker-digits.js';
import { archSections } from './model-maker-hand.js';

const add=(a,b,d)=>[a[0]+b[0]*d,a[1]+b[1]*d,a[2]+b[2]*d];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clamp01=t=>Math.min(1,Math.max(0,t));
const smooth=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};
const radians=d=>d*Math.PI/180;
const signedPower=(x,e)=>Math.sign(x)*Math.abs(x)**(2/e);
const DOWN=[0,0,-1];

// Across a Toes foot from the big toe (0) to the little toe (1): length against the big toe, share of
// the front's width, and how far the toe turns out (degrees). Measured on the owner's Great Unclean One.
const TOE_PROFILE={length:[1,.82,.7,.56],width:[1.3,1,.94,.84],yaw:[-4,-1,2,6]};
function toeProfile(key,q) {
  const s=TOE_PROFILE[key], x=clamp01(q)*3, i=Math.min(2,Math.floor(x));
  return s[i]+(s[i+1]-s[i])*(x-i);
}
// Talon: the middle front toe is longest, the outer ones a little shorter, the back toe about half;
// the front toes fan about 20 degrees either side (Lord of Change).
const TALON_FAN=[0,0,13,21,27,31];
// Where the tip point sits on the last stretch, per Polygons step: toes end blunt.
const TOE_TIP=[2.62,2.7,2.8,2.85];
// A toe kept off the ground lifts its last joint first (out of its bend and up to 45 degrees past
// straight), then the whole toe at its root (up to 80 degrees).
const TIP_LIFT=radians(45), ROOT_LIFT=radians(80), TOE_LIFT_LIMIT=radians(90+45)+ROOT_LIFT;
// How far (degrees) a toe that meets something at rest may turn aside, nearest first.
const TURN_ASIDE=[0,...[3,6,9,12,16].flatMap(d=>[d,-d])];

/**
 * The foot's own rings for the Toes and Talon feet: `section(name)` gives a point for each ring
 * angle (0 is the inside of the foot, a quarter turn its front), `sole` the middle of the sole.
 */
export function footSections({heel,ankle,FL,FW,AH,ankleRing,talon}) {
  const ay=ankle[1];
  // The ankle ring's point at the same place around, and its middle.
  const ankleCentre=ankleRing.reduce((s,p)=>add(s,p,1/ankleRing.length),[0,0,0]);
  const ankleAt=offset=>{
    const k=offset/(2*Math.PI)*ankleRing.length, i=Math.floor(k)%ankleRing.length, f=k-Math.floor(k);
    const a=ankleRing[i], b=ankleRing[(i+1)%ankleRing.length];
    return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
  };
  if(!talon) {
    // The sole: a round heel narrower than the ball, a square front as wide as the foot whose
    // outside falls back along the toe line, and the inside lifting a little under the arch.
    const Ft2=offset=>{
      const a=1.5*Math.PI+offset, cos=Math.cos(a), frontHalf=cos>0;
      const c=signedPower(cos,frontHalf ? 10 : 2.2), s=signedPower(Math.sin(a),frontHalf ? 10 : 2.2);
      const x0=heel+.42*FL+c*(frontHalf ? .40 : .42)*FL, u=clamp01((x0-heel)/FL);
      const x=x0-.07*FL*(s+1)/2*smooth(.5,.85,u);
      const z=.10*AH*Math.max(0,-s)**1.5*Math.sin(Math.PI*clamp01((u-.15)/.55));
      return [x,ay+s*.5*FW*(.72+.28*smooth(.1,.55,u)),z];
    };
    // The top slopes from the ankle down to the toes, low at the front where they leave it, and rounds
    // out a little at the sides.
    const Ft1=offset=>{
      const top=ankleAt(offset), bottom=Ft2(offset), front=Math.max(0,Math.cos(1.5*Math.PI+offset));
      const t=.62+.14*front, pt=[top[0]+(bottom[0]-top[0])*t,top[1]+(bottom[1]-top[1])*t,top[2]+(bottom[2]-top[2])*t];
      // However long the foot or thick the ankle, its front comes down just behind where the toes
      // leave it.
      pt[0]+=front*(Math.min(Math.max(pt[0],bottom[0]-.2*AH),bottom[0]-.1*AH)-pt[0]);
      const out=sub(pt,ankleCentre); out[2]=0; out[0]*=1-front;
      return add(pt,unit(out),.05*FL);
    };
    return {Ft1,Ft2,sole:[heel+.45*FL,ay,0]};
  }
  // A knuckled mound under the ankle that the toes leave from, widest on the ground and narrowing up
  // toward the ankle.
  const J=[ankleCentre[0]+.03*FL,ay];
  const ring=(scale,z)=>offset=>{
    const p=ankleAt(offset);
    return [J[0]+(p[0]-ankleCentre[0])*scale,J[1]+(p[1]-ankleCentre[1])*scale,z];
  };
  const spanX=Math.max(...ankleRing.map(p=>Math.abs(p[0]-ankleCentre[0]))), spanY=Math.max(...ankleRing.map(p=>Math.abs(p[1]-ankleCentre[1])));
  const scale=Math.min(.66,.2*FW/Math.max(1e-6,spanY)+.3);
  return {Ft1:ring(.72*scale,.4*AH),Ft2:ring(scale,.12*AH),sole:[J[0],J[1],.04*AH],mound:{centre:J,rx:scale*spanX,ry:scale*spanY}};
}


// The closest points of the stretches p-q and a-b: their distance and the way from the second to the first.
function closest(p,q,a,b) {
  const d1=sub(q,p), d2=sub(b,a), r=sub(p,a), aa=dot(d1,d1), ee=dot(d2,d2), f=dot(d2,r);
  let s=0, t=0;
  if(aa<1e-12 && ee<1e-12) { s=0; t=0; }
  else if(aa<1e-12) t=clamp01(f/ee);
  else {
    const c=dot(d1,r);
    if(ee<1e-12) s=clamp01(-c/aa);
    else {
      const bb=dot(d1,d2), den=aa*ee-bb*bb;
      s=den>1e-12 ? clamp01((bb*f-c*ee)/den) : 0; t=(bb*s+f)/ee;
      if(t<0) { t=0; s=clamp01(-c/aa); } else if(t>1) { t=1; s=clamp01((bb-c)/aa); }
    }
  }
  const gap=sub(add(p,d1,s),add(a,d2,t)), distance=Math.hypot(...gap);
  return {distance,way:distance>1e-9 ? gap.map(v=>v/distance) : [0,0,1]};
}
// Distance from a point to a closed polygon's edges in the ground plane, and whether it is inside.
function polygonTest(poly,x,y) {
  let inside=false, best=Infinity;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const [xi,yi]=poly[i], [xj,yj]=poly[j];
    if((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) inside=!inside;
    const ex=xj-xi, ey=yj-yi, t=clamp01(((x-xi)*ex+(y-yi)*ey)/(ex*ex+ey*ey||1));
    best=Math.min(best,Math.hypot(x-xi-ex*t,y-yi-ey*t));
  }
  return {inside,distance:best};
}
// Whether two stretches in the ground plane cross.
function segmentsCross(p,q,a,b) {
  const side=(o,s,t)=>(s[0]-o[0])*(t[1]-o[1])-(s[1]-o[1])*(t[0]-o[0]);
  return side(p,q,a)*side(p,q,b)<0 && side(a,b,p)*side(a,b,q)<0;
}
// A piece's middle and the ball around it, with the clearance margin.
const ball=c=>Object.assign(c,{mid:add(c.a,sub(c.b,c.a),.5),ball:Math.hypot(...sub(c.b,c.a))/2+1.04*c.r+1e-6});
// A toe's pieces with one ball around them all, and whether a piece's ball meets it.
function group(pieces) {
  const mid=pieces.reduce((s,c)=>add(s,c.mid,1/pieces.length),[0,0,0]);
  return {pieces,mid,ball:Math.max(0,...pieces.map(c=>Math.hypot(...sub(c.mid,mid))+c.ball))};
}
const near=(c,g)=>Math.hypot(...sub(c.mid,g.mid))<=c.ball+g.ball;
// How far a piece reaches from its middle line toward `way`: a toe is a box across its side and
// up, a claw is round.
const reachOf=(c,way)=>c.side ? Math.abs(dot(way,c.side))*c.hw+Math.abs(dot(way,c.up))*c.hv : c.r;
function touching(c,o) {
  // Pieces whose surrounding balls are apart do not touch.
  if(Math.hypot(c.mid[0]-o.mid[0],c.mid[1]-o.mid[1],c.mid[2]-o.mid[2])>c.ball+o.ball) return false;
  const {distance,way}=closest(c.a,c.b,o.a,o.b);
  return distance<1.04*(reachOf(c,way)+reachOf(o,way))+1e-6;
}

/**
 * The toes of one foot, on the body's left. `footRings` holds the foot's ring points (sole ring,
 * middle ring, ankle ring), which make the solid the toes keep out of.
 * Returns, for toe 1 to `count` (and the back toe after them), its rings, tip and frame.
 */
export function toedFoot({heel,ankle,FL,FW,AH,count,back,talon,params,level,footRings,mound,claw=0,clawRows=1}) {
  const ay=ankle[1];
  // The foot as a solid: its rings joined straight from one to the next, its lowest ring down to the
  // ground (the sole is a little lower than it), and the shin above the ankle.
  const layers=footRings.map(ring=>({z:ring.reduce((s,p)=>s+p[2],0)/ring.length,ring,poly:ring.map(p=>[p[0],p[1]])}))
    .sort((a,b)=>a.z-b.z);
  layers.push({z:layers.at(-1).z+3*AH,ring:layers.at(-1).ring.map(p=>add(p,[0,0,1],3*AH)),poly:layers.at(-1).poly});
  // More foot polygons round the foot out between its rings, by about a seventh of the edges there;
  // the toes keep clear of that too.
  const edges=ring=>ring.map((p,k)=>Math.hypot(...sub(p,ring[(k+1)%ring.length])));
  const bulges=layers.slice(0,-1).map((A,n)=>{
    const B=layers[n+1], longest=Math.max(...edges(A.ring),...edges(B.ring),...A.ring.map((p,k)=>Math.hypot(...sub(p,B.ring[k]))));
    return level>0 ? longest/7*(level>1 ? 1.4 : 1) : 0;
  });
  const bulgeNear=(z,r)=>Math.max(0,...bulges.filter((_,n)=>(n===0 || layers[n].z<=z+r) && layers[n+1].z>=z-r));
  const bulge=bulges[0];
  // The ground plan of the whole foot, to pass by pieces far from it quickly.
  const footBox=layers.reduce((box,l)=>l.poly.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],box),[Infinity,Infinity,-Infinity,-Infinity]);
  // The foot's outline at a height.
  function outlineAt(z) {
    let i=0;
    while(i<layers.length-2 && z>layers[i+1].z) i++;
    const A=layers[i], B=layers[i+1], t=clamp01((z-A.z)/((B.z-A.z)||1));
    return A.poly.map((q,k)=>[q[0]+(B.poly[k][0]-q[0])*t,q[1]+(B.poly[k][1]-q[1])*t]);
  }
  // Whether a piece meets the foot: its outline seen from above (a toe's box, a claw's round
  // section) against the foot's outline along its middle line and at its top. Its underside may rest against
  // the sole's edge, where the foot only narrows upward.
  function inFoot(c) {
    const box=!!c.side, high=box ? c.hv*Math.abs(c.up[2]) : c.r, middle=(c.a[2]+c.b[2])/2;
    const grow=bulgeNear(middle,high);
    let d=[c.b[0]-c.a[0],c.b[1]-c.a[1]];
    const l=Math.hypot(...d);
    d=l>1e-9 ? [d[0]/l,d[1]/l] : box ? [-c.side[1],c.side[0]] : [1,0];
    const across=(box ? c.hw : c.r)+grow, ahead=(box ? c.hv*Math.hypot(c.up[0],c.up[1]) : c.r)+grow;
    const n=[-d[1],d[0]], a=[c.a[0]-d[0]*ahead,c.a[1]-d[1]*ahead], len=l+2*ahead;
    const rect=[[0,-1],[len,-1],[len,1],[0,1]].map(([u,v])=>[a[0]+d[0]*u+n[0]*v*across,a[1]+d[1]*u+n[1]*v*across]);
    if(rect.every(p=>p[0]<footBox[0]) || rect.every(p=>p[0]>footBox[2]) || rect.every(p=>p[1]<footBox[1]) || rect.every(p=>p[1]>footBox[3])) return false;
    const inRect=([x,y])=>{const u=(x-a[0])*d[0]+(y-a[1])*d[1], v=(x-a[0])*n[0]+(y-a[1])*n[1];return u>=0 && u<=len && Math.abs(v)<=across;};
    for(const z of [Math.min(c.a[2],c.b[2]),middle,Math.max(c.a[2],c.b[2])+high]) {
      if(z< -grow || z-high>layers.at(-1).z) continue;
      const poly=outlineAt(z);
      if(poly.some(inRect) || rect.some(([x,y])=>polygonTest(poly,x,y).inside)) return true;
      for(let i=0,j=poly.length-1;i<poly.length;j=i++) for(let k=0;k<4;k++) if(segmentsCross(poly[j],poly[i],rect[k],rect[(k+1)%4])) return true;
    }
    return false;
  }
  // Where a ray from inside the sole at height zero along `h` leaves the sole's outline.
  function exitAt(poly,from,h) {
    let lo=0, hi=2*FL;
    for(let n=0;n<24;n++) { const m=(lo+hi)/2; if(polygonTest(poly,from[0]+h[0]*m,from[1]+h[1]*m).inside) lo=m; else hi=m; }
    return lo;
  }
  const read=(i,s)=>digitSetting(params,'toe'+i+s);
  const total=count+(back?1:0);
  const sections=archSections(level), tipAt=TOE_TIP[level] ?? TOE_TIP[0];
  const toes=[];
  // Lay the toes out: root inside the foot, where the toe leaves it, lengths, widths and their rest.
  if(!talon) {
    // The front's width at the ball shares out between the toes, the big toe the widest.
    const ballX=heel+.7*FL, sole=layers[0].poly;
    let lo=Infinity, hi=-Infinity;
    for(let y=ay-FW;y<=ay+FW;y+=FW/200) if(polygonTest(sole,ballX,y).inside) { lo=Math.min(lo,y); hi=Math.max(hi,y); }
    if(!Number.isFinite(lo)) { lo=ay-.4*FW; hi=ay+.4*FW; }
    const span=.98*(hi-lo), mid=(lo+hi)/2;
    const qs=Array.from({length:count},(_,k)=>count<=1 ? 0 : k/(count-1));
    const shares=qs.map(q=>toeProfile('width',q)), sum=shares.reduce((s,v)=>s+v,0);
    let at=mid-span/2;
    for(let i=1;i<=count;i++) {
      const q=qs[i-1], slot=span*shares[i-1]/sum, y=at+slot/2; at+=slot;
      const thick=read(i,'Thickness')*slot/DIGIT_NORMAL.toe.Thickness;
      // At the middle of Thickness a toe nearly fills its room; it never grows past it.
      const width=thick/(1+(thick/(.96*slot))**8)**.125;
      const length=Math.max(.05*FL,read(i,'Length')*.38*FL/DIGIT_NORMAL.toe.Length*toeProfile('length',q));
      const hidden=Math.min(.08*FL,.4*length), shown=Math.max(.04*FL,length-hidden);
      // Flat toes, never much taller than 60% of the ankle's height however wide the foot.
      const hv=.4*width/(1+(.4*width/(.3*AH))**8)**.125;
      const heading=radians(toeProfile('yaw',q));
      const h=[Math.cos(heading),Math.sin(heading),0];
      // The toe leaves the front of the foot at the ground, its root hidden inside it.
      // Both its sides leave the front too, where the front falls back toward the outside.
      const start=[ballX,y,0], across=[-h[1],h[0],0];
      // Up to its top too, where a thick ankle can lean out over the toes.
      const top=outlineAt(2*hv);
      const out=Math.max(...[-.8,0,.8].flatMap(s=>[exitAt(sole,add(start,across,s*.5*width),h),exitAt(top,add(start,across,s*.5*width),h)]))+bulge;
      const knuckle=add(start,h,out-Math.min(.03*FL,.2*shown));
      const root=add(knuckle,h,-hidden);
      toes.push({i,pos:count<=1 ? 0 : 2*q-1,heading,root:[root[0],root[1],hv+.004*FL],lengths:[hidden,.6*shown,.4*shown],
        rest:[0,0,radians(14)],halfWidth:.5*width,halfHeight:hv,top:.88,pads:1});
    }
  } else {
    const {centre:J,rx,ry}=mound;
    for(let i=1;i<=total;i++) {
      const rear=i>count, q=count<=1 ? .5 : (i-1)/(count-1);
      const fan=TALON_FAN[count] ?? 30;
      const heading=rear ? Math.PI+radians(10) : radians((2*q-1)*fan+3);
      const h=[Math.cos(heading),Math.sin(heading),0];
      // About as long as the foot, the outer ones a little shorter and the back toe about half.
      const length=Math.max(.05*FL,read(i,'Length')*.85*FL/DIGIT_NORMAL.toe.Length*(rear ? .6 : 1-.12*Math.abs(2*q-1)));
      const thick=read(i,'Thickness')*.24*FW/DIGIT_NORMAL.toe.Thickness*(rear ? .9 : 1);
      // The toes start across the mound, inside it, and come out of it at its foot.
      const across=rear ? -.15*ry : (count<=1 ? 0 : (2*q-1)*.45*ry);
      const root=[J[0]+(rear ? -.4 : .2)*rx,J[1]+across,.3*AH];
      // The back toe leaves under the mound's widest part, behind the ankle: clear of it up to its top.
      const top=Math.min(1.2*thick*1.12,layers.at(-2).z);
      const out=(rear ? Math.max(exitAt(layers[0].poly,root,h),exitAt(outlineAt(top),root,h))+bulgeNear(top/2,top/2) : exitAt(layers[0].poly,root,h)+bulge)+.25*thick;
      toes.push({i,pos:rear ? 0 : (count<=1 ? 0 : 2*q-1),heading,root,out,length,
        halfWidth:.5*thick,halfHeight:.6*thick,top:.42,pads:1.12,taper:.5,rootScale:.5,rear});
    }
    const settle=t=>{
      // The first stretch runs down out of the mound so the toe lies on its pads; it is always seen.
      // A thick toe starts high enough in the mound to lie on its pads.
      const hv=t.halfHeight*t.pads; t.root[2]=Math.max(.3*AH,1.05*hv);
      const drop=t.root[2]-hv, hidden=Math.hypot(t.out,drop);
      const shown=Math.max(.06*FL,t.length-hidden);
      t.lengths=[hidden,.5*shown,.5*shown];
      t.rest=[Math.asin(Math.min(.95,drop/hidden)),0,radians(28)];
    };
    toes.forEach(settle);
    // Neighbouring toes are never wider than the room between them from the middle of their first
    // stretch to past the knuckle, where they are widest.
    const near=t=>{
      const h=[Math.cos(t.heading),Math.sin(t.heading),0], d=unit(add(h.map(v=>v*Math.cos(t.rest[0])),DOWN,Math.sin(t.rest[0])));
      const knuckle=add(t.root,d,t.lengths[0]);
      return [add(t.root,d,.5*t.lengths[0]),add(knuckle,h,t.lengths[1]/3)];
    };
    const rooms=toes.map(t=>{const [a,b]=near(t);return Math.min(Infinity,...toes.filter(o=>o!==t).map(o=>closest(a,b,...near(o)).distance));});
    toes.forEach((t,n)=>{
      const w=2*t.halfWidth, most=.95*rooms[n]/(1.04*t.pads), capped=w/(1+(w/most)**8)**.125;
      t.halfHeight*=capped/w; t.halfWidth=.5*capped;
      settle(t);
    });
  }
  // Half width and half height along the toe (t in joints): thinner toward the tip, knuckle pads.
  const size=(toe,t)=>{
    const taper=1-(toe.taper ?? .22)*t/3, pad=t>.5 && Math.abs(t-Math.round(t))<1e-6 ? toe.pads : t>.5 ? 2-toe.pads : toe.rootScale ?? 1;
    return [toe.halfWidth*taper*pad,toe.halfHeight*taper*pad];
  };
  // `light` leaves out the pieces, when only the lowest point is wanted.
  function build(toe,yaw,b1,b2,lift,ease,light=false) {
    const heading=toe.heading+yaw, h=[Math.cos(heading),Math.sin(heading),0];
    const side=unit(cross(h,DOWN));
    const way=a=>unit(add(h.map(v=>v*Math.cos(a)),DOWN,Math.sin(a)));
    const most=Math.max(0,toe.rest[2]+b2)+TIP_LIFT, tipLift=Math.min(lift,most), whole=Math.min(ROOT_LIFT,lift-tipLift);
    const angles=[toe.rest[0]-whole,toe.rest[1]+b1-whole,toe.rest[2]+b1+b2-whole-tipLift];
    const dirs=angles.map(way), joints=[toe.root];
    for(let j=0;j<3;j++) joints.push(add(joints[j],dirs[j],toe.lengths[j]));
    const rings=sections.map(t=>{
      const j=Math.min(2,Math.floor(t)), frac=t-j;
      let centre,axis,stretch=1;
      if(!t) { centre=toe.root; axis=dirs[0]; }
      else if(frac<1e-9) {
        const before=dirs[j-1], after=dirs[j];
        axis=unit(add(before,after,1));
        stretch=Math.min(1.3,1/Math.max(.1,Math.sqrt((1+dot(before,after))/2)));
        centre=joints[j];
      } else { axis=dirs[j]; centre=add(joints[j],dirs[j],toe.lengths[j]*frac); }
      const normal=unit(cross(axis,side)), [hw,hv]=size(toe,t);
      return [[toe.top*hw,hv*stretch],[-toe.top*hw,hv*stretch],[-hw,-hv*stretch],[hw,-hv*stretch]]
        .map(([s,n])=>add(add(centre,side,s),normal,n));
    });
    const tip=add(joints[2],dirs[2],toe.lengths[2]*(tipAt-2));
    const digit={rings,tip,direction:dirs[2],clawWay:dirs[2],across:side,inward:DOWN,ringPhase:Math.PI/4,ringWinding:1,
      root:toe.root,axis:h,joints,clawEase:ease};
    // The claw as the body places it out of the last ring, sampled along its hook.
    const clawPoints=[];
    if(claw>0) {
      const last=rings.at(-1), centre=last.reduce((s,p)=>add(s,p,1/last.length),[0,0,0]);
      const radius=last.reduce((s,p)=>s+Math.hypot(...sub(p,centre)),0)/last.length;
      let d=dirs[2];
      const across=unit(sub(side,d.map(v=>v*dot(side,d))));
      let inward=unit(sub(DOWN,d.map(v=>v*dot(DOWN,d))));
      const fan=total<=1 ? 0 : 2*(toe.i-1)/(total-1)-1;
      const turn=(radians(params.toeClawTurn || 0)+(params.toeClawSpread || 0)*fan*Math.PI/2)*ease, tilt=radians(params.toeClawTilt || 0)*ease;
      if(turn) d=unit(add(d.map(v=>v*Math.cos(turn)),across,Math.sin(turn)));
      if(tilt) d=unit(add(d.map(v=>v*Math.cos(tilt)),inward,Math.sin(tilt)));
      inward=unit(sub(inward,d.map(v=>v*dot(inward,d))));
      const reach=Math.hypot(...sub(tip,centre)), base=add(centre,d,.25*reach), hook=radians(40);
      // Its rings sit along the hook and its point at the end, joined straight between them.
      const at=t=>({p:add(add(base,d,claw*Math.sin(hook*t)/hook),inward,claw*(1-Math.cos(hook*t))/hook),r:.62*radius*(1-t)**.85});
      // The body keeps the point a little off the ground.
      const point=at(1); point.p[2]=Math.max(point.p[2],.02*claw);
      const rows=[...Array.from({length:clawRows},(_,j)=>at(j/clawRows)),point];
      clawPoints.push(rows[0]);
      for(let j=1;j<rows.length;j++) for(let k=1;k<=4;k++) clawPoints.push({p:add(rows[j-1].p,sub(rows[j].p,rows[j-1].p),k/4),r:rows[j-1].r+(rows[j].r-rows[j-1].r)*k/4});
    }
    // The toe as pieces for the clearance tests: boxes along its stretches (the first one, inside
    // the foot, only against other toes), then its claw.
    const pieces=[];
    if(light) return {digit,pieces,clawPoints};
    // A bent joint's ring stands taller, as the rings above place it.
    const stretchAt=j=>j===1 || j===2 ? Math.min(1.3,1/Math.max(.1,Math.sqrt((1+dot(dirs[j-1],dirs[j]))/2))) : 1;
    const along=(from,to,t0,t1,n,inside)=>{
      for(let k=0;k<n;k++) {
        const a=add(from,sub(to,from),k/n), b=add(from,sub(to,from),(k+1)/n), d=unit(sub(to,from));
        let [hw,hv]=size(toe,t0+(t1-t0)*(k+1)/n).map((v,m)=>Math.max(v,size(toe,t0+(t1-t0)*k/n)[m]));
        hv*=Math.max(k===0 ? stretchAt(t0) : 1,k===n-1 && t1===Math.round(t1) ? stretchAt(t1) : 1);
        pieces.push(ball({a,b,hw,hv,side,up:unit(cross(d,side)),r:Math.hypot(hw,hv),inside:inside || (t0===1 && k===0)}));
      }
    };
    along(joints[0],joints[1],0,1,2,true);
    along(joints[1],joints[2],1,2,3,false);
    along(joints[2],tip,2,tipAt,2,false);
    for(let k=1;k<clawPoints.length;k++) pieces.push(ball({a:clawPoints[k-1].p,b:clawPoints[k].p,r:Math.max(clawPoints[k-1].r,clawPoints[k].r),claw:true}));
    return {digit,pieces,clawPoints};
  }
  // Lowest point of the toe and its claw.
  const lowest=({digit,clawPoints:c})=>Math.min(...digit.rings.flat().map(p=>p[2]),digit.tip[2],
    ...c.slice(1).map((q,k)=>Math.min(c[k].p[2],q.p[2])-Math.max(c[k].r,q.r)));
  let others=[];
  function clear(made,toe) {
    for(const c of made.pieces) {
      // Out in front of where the toe leaves the foot, nothing of it is inside the foot.
      if(!c.inside && inFoot(c)) return false;
      // Nothing of the foot reaches the body's middle, where the other foot is.
      if(toe.root[1]>4*toe.halfWidth && Math.min(c.a[1],c.b[1])<c.r) return false;
      for(const g of others) if(near(c,g)) for(const o of g.pieces) if(touching(c,o)) return false;
    }
    return true;
  }
  // The toe at a pose, lifted at its root as little as keeps it off the ground; null when it cannot be.
  // `ground` only keeps it off the ground, whatever it meets.
  // `fine` finds the lift closely, for the pose that is kept; the sweeps only ask whether a pose is clear.
  function pose(toe,yaw,b1,b2,ease,ground=false,fine=false) {
    let lift=0;
    if(lowest(build(toe,yaw,b1,b2,0,ease,true))<0) {
      if(lowest(build(toe,yaw,b1,b2,TOE_LIFT_LIMIT,ease,true))<0) return ground ? build(toe,yaw,b1,b2,TOE_LIFT_LIMIT,ease) : null;
      let lo=0, hi=TOE_LIFT_LIMIT;
      for(let n=fine ? 12 : 7;n>0;n--) { const m=(lo+hi)/2; if(lowest(build(toe,yaw,b1,b2,m,ease,true))<0) lo=m; else hi=m; }
      lift=hi;
    }
    const made=build(toe,yaw,b1,b2,lift,ease);
    return ground || clear(made,toe) ? made : null;
  }
  // From `from` toward `want`, the furthest value that stays clear, swept so nothing is passed through.
  function sweep(from,want,ok) {
    if(Math.abs(want-from)<1e-9) return from;
    const steps=Math.max(2,Math.ceil(Math.abs(want-from)/radians(8)));
    let lo=0;
    for(let k=1;k<=steps;k++) {
      const f=k/steps;
      if(ok(from+f*(want-from))) { lo=f; continue; }
      let a=lo, b=f;
      for(let n=0;n<6;n++) { const m=(a+b)/2; if(ok(from+m*(want-from))) a=m; else b=m; }
      return from+a*(want-from);
    }
    return want;
  }
  // Each toe at rest with its claw straight, which the toes posed before it keep clear of.
  const resting=toes.map(toe=>group(pose(toe,0,0,0,0,true).pieces));
  const placed=[], digits=[];
  toes.forEach((toe,n)=>{
    const i=toe.i, curl=read(i,'Curl');
    others=[...placed,...resting.slice(n+1)];
    const yawWant=radians(read(i,'Turn')+read(i,'Spread')*toe.pos);
    const b1Want=radians(read(i,'Knuckle')+.5*curl), b2Want=radians(read(i,'Tip')+.5*curl);
    // A claw that cannot sit clear of the other toes or the ground turns less; a toe that still
    // meets something at rest turns aside a little first.
    let ease=claw>0 ? 0 : 1, start=0;
    found: for(const d of TURN_ASIDE) for(const e of claw>0 ? [1,.75,.5,.25,0] : [1]) {
      if(pose(toe,radians(d),0,0,e)) { ease=e; start=radians(d); break found; }
    }
    const yaw=sweep(start,yawWant,a=>!!pose(toe,a,0,0,ease));
    const b1=sweep(0,b1Want,a=>!!pose(toe,yaw,a,0,ease));
    const b2=sweep(0,b2Want,a=>!!pose(toe,yaw,b1,a,ease));
    const made=pose(toe,yaw,b1,b2,ease,false,true) || pose(toe,yaw,b1,b2,ease) || pose(toe,start,0,0,ease) || pose(toe,start,0,0,ease,true,true);
    placed.push(group(made.pieces));
    digits[i]=made.digit;
  });
  return {digits};
}
