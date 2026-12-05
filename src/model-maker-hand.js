// A hand with jointed fingers (the `handArch` feature), laid out as the owner's own hands and
// Blizzard's are: the knuckles on an arched line with the middle finger furthest forward, fingers of
// different lengths that fan out a little, and a thumb set low on the palm side, turned to face the
// fingers. Each finger bends at three joints. A bend stops where the finger would meet the palm, the
// handle it grips or (for the thumb) the fingers, so any mix of the sliders keeps the hand whole.
// Coordinates are in the hand's frame: F along the hand, U across the knuckles toward the thumb and
// I into the palm.
import { digitSetting, DIGIT_NORMAL } from './model-maker-digits.js';

const add=(a,b,d)=>[a[0]+b[0]*d,a[1]+b[1]*d,a[2]+b[2]*d];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp01=t=>Math.min(1,Math.max(0,t));
const radians=d=>d*Math.PI/180;

// Read across the hand from the little finger (0) to the index finger (1): length against the
// middle finger, how far back the knuckle sits (share of the hand's length), how far it drops
// toward the palm (share of its thickness) and how far the finger fans out (degrees).
const PROFILE={length:[.78,.95,1,.9],along:[-.14,-.04,0,-.05],drop:[.10,.03,0,.04],yaw:[-10,-4,0,4]};
export function fingerProfile(key,q) {
  const s=PROFILE[key], x=clamp01(q)*3, i=Math.min(2,Math.floor(x));
  return s[i]+(s[i+1]-s[i])*(x-i);
}
/** Where finger `i` of `n` sits across the hand, 0 at the little finger and 1 at the index finger. */
export function fingerPlace(n,i) {
  return n<=1 ? 2/3 : n===2 ? (i===1 ? 1/3 : 1) : (i-1)/(n-1);
}
// The palm thins toward the knuckles, as a hand does: depth of its heel and knuckle rings against
// the mitt of a fist hand.
export const PALM_DEPTH=[.78,.62];
// The middle finger's knuckle and the palm's front, as shares of the hand's length.
export const KNUCKLE_ALONG=.72, PALM_END=.78;
/** Rings along a finger, in joints: 0 is the knuckle, 1 the middle joint, 2 the last joint. The
 * stretch from the knuckle starts inside the palm and keeps one band, so the knuckle bends the
 * same at every Polygons step; more polygons go to the two outer stretches. */
export function archSections(level) {
  return [[0,1,2],[0,1,1.5,2,2.5],[0,1,1.33,1.67,2,2.5],[0,1,1.33,1.67,2,2.35,2.65]][level] || [0,1,2];
}
const TIP=[2.75,2.8,2.9,2.95];
const FINGER=[.42,.34,.24], THUMB=[.40,.33,.27];
// The seated thumb and tapered digits (`thumbTaper`), from the reference hands (see seatedThumb).
// The thumb's root as shares of the hand's length, width and thickness; its bones as shares of its
// length; its ways as [degrees out from the fingers, degrees toward the palm].
const SEAT_ROOT=[.2,.38,.22], SEAT_THUMB=[.36,.36,.28], SEAT_SIZE=.95, SEAT_WEB_FIRST=.7, SEAT_WEB_ALONG=-.4;
const SEAT_WAYS={out:[48,20],rest:[22,25],over:[-25,25]}, SEAT_DIP=2;
// How much thinner a digit is at its last joint than at its root, and how far along its last
// stretch a claw starts, so the digit narrows into it instead of ending flat.
const SEAT_TAPER={finger:.5,thumb:.42}, SEAT_CLAW_BASE=.5, SEAT_CLEAR=1.3, SEAT_OUT=1, SEAT_NEAR=1.25, SEAT_HOLD=.5, SEAT_OVERBEND=radians(30), SEAT_BACK=12, SEAT_BASE_NEAR=1.5;

// Bends a three-joint chain one joint at a time. Each bend sweeps from where the joint is toward
// its slider value and stops just before the digit would touch something.
// turn(a) is the way a stretch points after bending by a; step is the spacing of the points tried.
function bendChain(root,turn,lengths,bends,...rest) {
  // A digit that cannot fit as asked (a long claw in a tight fist) opens up evenly until it does.
  let chain;
  for(const share of [1,.75,.5,.25,0]) {
    chain=bendOnce(root,turn,lengths,bends.map(b=>b*share),...rest);
    if(!chain.stuck) break;
  }
  return chain;
}
// `inside` is the palm: the first stretch starts in it, so there only its end must be clear of it.
function bendOnce(root,turn,lengths,bends,radius,hit,clawAt,step,inside,clawHit=hit) {
  const joints=[root], dirs=[], angles=[];
  let angle=0, stuck=false;
  for(let j=0;j<3;j++) {
    const start=joints[j], want=bends[j];
    const count=Math.max(3,Math.ceil(lengths[j]/Math.max(step,.6*radius(j))));
    const clear=a=>{
      const d=turn(a);
      // Each point is tried with the stretch back to the one before, so thin digits never slip
      // between the points tried.
      for(let k=1;k<=count;k++) {
        const p=add(start,d,lengths[j]*k/count), r=radius(j+k/count);
        if((j || k===count) && inside(p,r) || hit(p,r,add(start,d,lengths[j]*(k-1)/count))) return false;
      }
      if(j===2) { const claw=clawAt(add(start,d,lengths[2]),d,a); for(let k=0;k<claw.length;k++) if(inside(claw[k].p,claw[k].r) || clawHit(claw[k].p,claw[k].r,claw[k-1]?.p)) return false; }
      return true;
    };
    let reached=angle+want;
    if(!clear(angle)) {
      // Already touching where the last joint left it: turn the other way until it is free.
      // Try the wanted way first, then the other: the nearest free angle wins.
      const way=want ? Math.sign(want) : 1;
      reached=angle; stuck=true;
      for(let k=1;k<=18;k++) {
        if(clear(angle+way*k*radians(10))) { reached=angle+way*k*radians(10); stuck=false; break; }
        if(clear(angle-way*k*radians(10))) { reached=angle-way*k*radians(10); stuck=false; break; }
      }
    } else if(want) {
      const steps=Math.max(2,Math.ceil(Math.abs(want)/radians(10)));
      for(let k=1,lo=0;k<=steps;k++) {
        const f=k/steps;
        if(clear(angle+f*want)) { lo=f; continue; }
        let a=lo,b=f;
        for(let n=0;n<10;n++) { const m=(a+b)/2; if(clear(angle+m*want)) a=m; else b=m; }
        reached=angle+a*want;
        break;
      }
    }
    angle=reached;
    const d=turn(angle);
    dirs.push(d); angles.push(angle); joints.push(add(start,d,lengths[j]));
  }
  return {joints,dirs,angles,stuck};
}
// The closest the stretches p-q and a-b come.
function stretchDistance(p,q,a,b) {
  const d1=sub(q,p), d2=sub(b,a), r=sub(p,a), aa=dot(d1,d1), ee=dot(d2,d2), f=dot(d2,r);
  if(aa<1e-12) return segmentDistance(p,a,b);
  if(ee<1e-12) return segmentDistance(a,p,q);
  const c=dot(d1,r), bb=dot(d1,d2), den=aa*ee-bb*bb;
  let s=den>1e-12 ? clamp01((bb*f-c*ee)/den) : 0, t=(bb*s+f)/ee;
  if(t<0) { t=0; s=clamp01(-c/aa); } else if(t>1) { t=1; s=clamp01((bb-c)/aa); }
  return Math.hypot(...sub(add(p,d1,s),add(a,d2,t)));
}
function segmentDistance(p,a,b) {
  const ab=sub(b,a), t=clamp01(dot(sub(p,a),ab)/(dot(ab,ab)||1));
  return Math.hypot(...sub(p,add(a,ab,t)));
}

/**
 * The digits of one hand. `web` (when the palm opens into sockets) holds the socket centres, the
 * socket width, the ring phase and winding and how far Unchunk joins them.
 * Returns, for each digit from 1 to `count` (the last is the thumb), its rings, tip and frame.
 */
export function archedHand({wrist,F,U,I,HL,HWd,HT,WT,count,params,level,web,claw=0,clawRows=1,seat=false}) {
  const clawBase=seat ? SEAT_CLAW_BASE : .25;
  const at=(f,u,i)=>add(add(add(wrist,F,f),U,u),I,i);
  const local=p=>{const d=sub(p,wrist);return [dot(d,F),dot(d,U),dot(d,I)];};
  const heel=.5*HT*PALM_DEPTH[0], knuckle=.45*HT*PALM_DEPTH[1];
  // The palm as its rings make it: rounded-square sections, from the wrist to the palm's middle
  // and on to the knuckles, ending at the arched front. Grown by `r`, the digit's own radius.
  // More hand polygons round the palm outward between its rings; the fingers keep clear of that too.
  const bulge=level>0 ? .07*Math.min(HL,HT,HWd) : 0;
  function inPalm(p,r) {
    r+=bulge;
    const [f,u,i]=local(p);
    // The front rises to the palm's tip in the middle and falls back with the knuckles at the sides.
    const x=Math.max(-1,Math.min(1,u/(.47*HWd)));
    if(f>HL*(PALM_END+fingerProfile('along',(x+1)/2)*Math.abs(x))+r) return false;
    let a,b;
    // Behind the wrist the forearm widens.
    if(f<0) { a=b=.5*WT*(1+Math.min(.5,-f/HL)); }
    else if(f<.35*HL) { const t=clamp01(f/(.35*HL)); a=lerp(.5*WT,.5*HWd,t); b=lerp(.5*WT,heel,t); }
    else { const t=clamp01((f-.35*HL)/(.4*HL)); a=lerp(.5*HWd,.47*HWd,t); b=lerp(heel,knuckle,t); }
    return (Math.abs(u)/(a+r))**3+(Math.abs(i)/(b+r))**3<1;
  }
  const n=count-1, spacing=n>1 ? .76*HWd/(n-1) : .5*HWd;
  const read=(i,s)=>digitSetting(params,'finger'+i+s);
  const lengthOf=i=>read(i,'Length')*.9*HL/DIGIT_NORMAL.finger.Length;
  // A finger is never wider than its room on the palm, so neighbours never cut into each other.
  // The thumb is sized from the palm, whatever the number of fingers.
  const widthOf=i=>{
    const thumb=i===count, basis=thumb ? .76*HWd/3 : spacing;
    const t=read(i,'Thickness')*.92*basis/DIGIT_NORMAL.finger.Thickness*(thumb ? 1.15 : 1);
    const room=web ? web.socketWidth*(thumb?1.12:.96) : .98*basis*(thumb?1.15:1);
    const capped=t/(1+(t/room)**8)**.125;
    return web ? t+web.fit*(t*room/Math.hypot(t,room)-t) : capped;
  };
  // Grip gap: a handle across the hand, in front of the palm and on its side of the knuckles,
  // that bent fingers and thumb close around. Its width is a share of the longest finger's length.
  const middle=Math.max(1,Math.min(n,Math.round(1+(n-1)*2/3)));
  const middleLength=lengthOf(middle)*fingerProfile('length',fingerPlace(n,middle))*1.04;
  const gap=Math.max(0,params.gripGap ?? 0), R=.5*gap*middleLength;
  // Straight fingers pass clear above it, however low a knuckle sits and however thick its finger.
  let below=-Infinity;
  for(let i=1;i<=n;i++) below=Math.max(below,HT*(-.06+fingerProfile('drop',fingerPlace(n,i)))+1.6*.5*widthOf(i)*1.2);
  // It touches the front of the palm, as the owner's gripping hands hold theirs, and the fingers
  // hang along it and curl under it.
  const handle=R>0 && n ? {f:HL*PALM_END+R,i:below+.02*HL+R} : null;
  const inHandle=(p,r)=>{
    if(!handle) return false;
    const [f,,i]=local(p);
    return Math.hypot(f-handle.f,i-handle.i)<R+r;
  };
  const sections=archSections(level), tipAt=TIP[level] ?? TIP[0];
  function rings(chain,straight,sideAt,lengths,radius,ringPhase,ringWinding) {
    const {joints,dirs,angles,base}=chain;
    const made=sections.map(t=>{
      const j=Math.min(2,Math.floor(t)), frac=t-j;
      let centre,axis,stretch=1,side=sideAt(angles[j]);
      // A finger that bends ahead of its root keeps its root ring square in the palm.
      if(!t && base) { side=sideAt(0); axis=straight; centre=base; }
      else if(frac<1e-9) {
        side=sideAt(.5*((j ? angles[j-1] : 0)+angles[j]));
        const before=j ? dirs[j-1] : straight, after=dirs[j];
        axis=unit(add(before,after,1));
        // A ring on a bent joint lies across the bend, so it is longer that way.
        stretch=Math.min(1.3,1/Math.max(.1,Math.sqrt((1+dot(before,after))/2)));
        centre=joints[j];
      } else { axis=dirs[j]; centre=add(joints[j],dirs[j],lengths[j]*frac); }
      const normal=unit(cross(axis,side)), r=1.2*radius(t)*(t>2.3 ? .85 : 1);
      return Array.from({length:4},(_,k)=>{
        const angle=k*Math.PI/2, a=ringPhase ? ringPhase+ringWinding*angle : angle;
        return add(add(centre,side,Math.cos(a)*r),normal,Math.sin(a)*r*stretch);
      });
    });
    return {rings:made,tip:add(joints[2],dirs[2],lengths[2]*(tipAt-2)),direction:dirs[2],clawWay:dirs[2],across:sideAt(angles[2])};
  }
  // Square fingers, flat on the back of the hand, as the owner's and Blizzard's are.
  const ringPhase=web?.ringPhase || Math.PI/4, ringWinding=web?.ringWinding || 1;
  const digits=[], capsules=[], claws=[], step=.04*HL;
  const apart=(c,p,q)=>q ? stretchDistance(q,p,c.a,c.b) : segmentDistance(p,c.a,c.b);
  const nearCapsule=(list,p,r,q)=>list.some(c=>apart(c,p,q)<1.6*(c.r+r));
  // The hand is built on the body's left (y above zero); nothing of it may reach the middle,
  // where the body would flatten it.
  const pastMiddle=(p,r)=>p[1]<1.6*r;
  // The claw of digit k as the body places it, when the digit's last stretch ends at `end` going
  // `d`: points along its hook, each with its half thickness.
  const lastT=sections.at(-1);
  function clawPath(k,end,d,side,inward,radius,last) {
    if(!claw) return [];
    const fan=count<=1 ? 0 : 2*(k-1)/(count-1)-1;
    const turn=radians(params.clawTurn || 0)+(params.clawSpread || 0)*fan*Math.PI/2, tilt=radians(params.clawTilt || 0);
    const reach=last*(tipAt-lastT), centre=add(end,d,last*(lastT-3));
    const across=unit(sub(side,d.map(v=>v*dot(side,d))));
    let way=d, hookTo=unit(sub(inward,d.map(v=>v*dot(inward,d))));
    if(turn) way=unit(add(way.map(v=>v*Math.cos(turn)),across,Math.sin(turn)));
    if(tilt) way=unit(add(way.map(v=>v*Math.cos(tilt)),hookTo,Math.sin(tilt)));
    hookTo=unit(sub(hookTo,way.map(v=>v*dot(hookTo,way))));
    const base=add(centre,way,clawBase*reach);
    const hook=radians(40), thick=.62*1.2*radius(lastT)*(lastT>2.3 ? .85 : 1);
    // Its rings sit evenly along the hook and its point at the end, straight between them: points
    // close enough along those straights that none of it passes the palm unseen.
    const rows=Array.from({length:clawRows+1},(_,m)=>{
      const t=m/clawRows;
      return {p:add(add(base,way,claw*Math.sin(hook*t)/hook),hookTo,claw*(1-Math.cos(hook*t))/hook),r:Math.max(.02*HL,thick*(1-t)**.85)};
    });
    const points=[rows[0]];
    for(let m=1;m<rows.length;m++) {
      const a=rows[m-1], b=rows[m], steps=Math.max(1,Math.ceil(Math.hypot(...sub(b.p,a.p))/Math.max(step,thick)));
      for(let k=1;k<=steps;k++) points.push({p:add(a.p,sub(b.p,a.p),k/steps),r:a.r+(b.r-a.r)*k/steps});
    }
    return points;
  }
  const clawCapsules=list=>list.slice(1).map((c,m)=>({a:list[m].p,b:c.p,r:Math.max(list[m].r,c.r)}));
  // The thumb's place and resting way, clear of the palm and of the given fingers.
  function thumbBase(fingers,reach=1,plain=!seat) {
    if(!plain) return seatedThumb(reach);
    const i=count, size=lengthOf(i)*.9, lengths=THUMB.map(s=>s*size);
    const width=widthOf(i), radius=t=>.5*width*(1-.3*t/3);
    let root=web ? add(add(web.centers[0],web.centers[1],1).map(v=>v/2),F,.09*HL)
      : at(.3*HL,.42*HWd,.26*HT);
    // Out to the side, its resting place and across the palm; Thumb across moves between them.
    const out=unit(add(add(F.map(v=>.55*v),U,.8),I,.3)), rest=unit(add(add(F.map(v=>.75*v),U,.35),I,.55));
    const over=unit(add(add(F.map(v=>.45*v),U,-.45),I,.75));
    const yaw=radians(read(i,'Turn')-read(i,'Spread'));
    const spin=d=>{ // Turn and Spread swing the thumb about the palm's normal.
      if(!yaw) return d;
      const along=dot(d,I), flat=sub(d,I.map(v=>v*along)), turned=add(flat.map(v=>v*Math.cos(yaw)),cross(I,flat),Math.sin(yaw));
      return unit(add(turned,I,along));
    };
    const direction=phi=>spin(phi<0 ? unit(add(rest.map(v=>v*(1+phi)),out,-phi)) : unit(add(rest.map(v=>v*(1-phi)),over,phi)));
    const free=phi=>{
      const d=direction(phi);
      if([.25,.5,.75,1].some(s=>nearCapsule(fingers,add(root,d,lengths[0]*s),radius(s)) || nearCapsule(fingers,add(root,d,lengths[0]+lengths[1]*s),radius(1+s)))) return false;
      // Its first bone lies in the ball of the thumb: from its end on, the thumb is clear of the palm.
      return !inPalm(add(root,d,lengths[0]),1.6*radius(1)) && ![.5,1].some(s=>inPalm(add(root,d,lengths[0]+lengths[1]*s),1.6*radius(1+s)));
    };
    const across=Math.min(reach,Math.max(-1,params.thumbAcross ?? 0));
    let phi=-1;
    // Crowded by wide fingers, the thumb sits further back along the side of the palm.
    for(let k=0;k<12 && !free(-1);k++) root=add(add(root,F,-.04*HL),U,.02*HWd);
    for(let k=1;k<=20;k++) {
      const next=-1+(across+1)*k/20;
      if(!free(next)) break;
      phi=next;
    }
    const straight=direction(phi);
    // A short thumb still leaves the palm.
    for(let k=0;k<40 && inPalm(add(root,straight,lengths[0]),1.6*radius(1));k++) root=add(root,straight,Math.max(.1*lengths[0],.02*HL));
    return {i,root,straight,lengths,radius};
  }
  // The seated thumb (`thumbTaper`), measured on the reference hands: it grows from the ball of the
  // thumb low on the palm's inner edge and points forward and in, along the fingers (at rest about
  // 22 degrees out from them and 35 toward the palm). Thumb across swings it out to at most 48
  // degrees, never square to the hand, or across the palm. Bent fingers in the way swing it out
  // only as far as it must go; its bends then wrap it toward the fingers.
  function seatedThumb(reach) {
    const i=count, size=lengthOf(i)*SEAT_SIZE;
    // Joined to a palm that opens into sockets, its first bone starts at the socket, past the ball.
    const lengths=SEAT_THUMB.map((s,j)=>s*size*(web && !j ? SEAT_WEB_FIRST : 1));
    const width=widthOf(i), radius=t=>.5*width*(1-SEAT_TAPER.thumb*t/3);
    const way=([a,o])=>unit(add(add(F.map(v=>v*Math.cos(radians(a))*Math.cos(radians(o))),U,Math.sin(radians(a))*Math.cos(radians(o))),I,Math.sin(radians(o))));
    const out=way(SEAT_WAYS.out), rest=way(SEAT_WAYS.rest), over=way(SEAT_WAYS.over);
    const yaw=radians(read(i,'Turn')-read(i,'Spread'));
    const spin=d=>{
      if(!yaw) return d;
      const along=dot(d,I), flat=sub(d,I.map(v=>v*along)), turned=add(flat.map(v=>v*Math.cos(yaw)),cross(I,flat),Math.sin(yaw));
      return unit(add(turned,I,along));
    };
    const direction=phi=>spin(phi<0 ? unit(add(rest.map(v=>v*(1+phi)),out,-phi)) : unit(add(rest.map(v=>v*(1-phi)),over,phi)));
    const base=web ? add(web.centers[0],sub(web.centers[1],web.centers[0]),SEAT_WEB_ALONG)
      : at(SEAT_ROOT[0]*HL,SEAT_ROOT[1]*HWd,SEAT_ROOT[2]*HT);
    // Its first joint stands just clear of the palm: the root moves out of the ball until it does.
    const outward=unit(add(U.map(v=>SEAT_OUT*v),I,1));
    const seatFor=d=>{
      let root=base;
      for(let k=0;k<30 && inPalm(add(root,d,lengths[0]),SEAT_CLEAR*radius(1));k++) root=add(root,outward,.02*HL);
      return root;
    };
    // The ways to try, best first: as asked, then dipped under bent fingers toward the palm, then
    // swung out a step at a time.
    const dip=(d,k)=>{const down=unit(sub(I,d.map(v=>v*dot(I,d))));return unit(add(d.map(v=>v*Math.cos(k*radians(10))),down,Math.sin(k*radians(10))));};
    const across=Math.min(reach,Math.max(-1,params.thumbAcross ?? 0)), ways=[];
    for(let k=0;k<=20;k++) for(let j=0;j<=SEAT_DIP;j++) ways.push(dip(direction(across-(across+1)*k/20),j));
    return {i,lengths,radius,ways,seatFor,straight:ways[0],root:seatFor(ways[0])};
  }
  // Bent fingers keep off the ball of the thumb at its resting place (never swung across the palm,
  // where the fingers come first); the thumb then swings and bends around the fingers.
  const resting=count>=2 ? thumbBase([],0) : null;
  const thumbPath=resting ? [0].map(j=>{
    const a=add(resting.root,resting.straight,j ? resting.lengths[0] : 0);
    return {a,b:add(a,resting.straight,resting.lengths[j]),r:resting.radius(j)};
  }) : [];
  for(let i=1;i<n+1;i++) {
    const pos=n===1 ? 0 : 2*(i-1)/(n-1)-1, q=fingerPlace(n,i), column=count-i;
    const yaw=radians(read(i,'Turn')+read(i,'Spread')*pos+fingerProfile('yaw',q));
    // A finger fans out as it leaves the hand and curls straight back, so bent fingers never
    // close in on each other.
    const yawed=a=>{const y=yaw*Math.max(0,Math.cos(a));return unit(add(F.map(v=>v*Math.cos(y)),U,Math.sin(y)));};
    const straight=yawed(0), turn=a=>unit(add(yawed(a).map(v=>v*Math.cos(a)),I,Math.sin(a)));
    const sideAt=a=>unit(cross(yawed(a),I));
    const drop=HT*(-.06+fingerProfile('drop',q));
    let root=web ? add(add(web.centers[column],web.centers[column+1],1).map(v=>v/2),F,.09*HL).map((v,k)=>v+I[k]*drop)
      : at(HL*(KNUCKLE_ALONG+fingerProfile('along',q)),.38*HWd*pos,drop);
    const size=lengthOf(i)*fingerProfile('length',q)*1.04, lengths=FINGER.map(s=>s*size);
    const width=widthOf(i), radius=t=>.5*width*(1-(seat ? SEAT_TAPER.finger : .35)*t/3);
    // A short finger still leaves the palm: its first joint stands outside it.
    for(let k=0;k<40 && inPalm(add(root,straight,lengths[0]),1.6*radius(1));k++) root=add(root,straight,Math.max(.1*lengths[0],.02*HL));
    // The knuckle sits at the palm's front, ahead of the root, as the knuckles of a fist stand out
    // in front of the palm: a finger bent straight down there clears the palm.
    let ahead=0;
    while(ahead<.65*lengths[0] && inPalm(add(add(root,straight,ahead),I,lengths[0]-ahead),1.6*radius(1))) ahead+=.05*lengths[0];
    const knuckle=add(root,straight,ahead), stretches=[lengths[0]-ahead,lengths[1],lengths[2]];
    const curl=read(i,'Curl');
    const bends=[read(i,'Knuckle'),read(i,'Middle')+curl,read(i,'Tip')+curl].map(radians);
    const clawAt=(end,d,a)=>clawPath(i,end,d,sideAt(a),I,radius,lengths[2]);
    const hit=(p,r,q)=>inHandle(p,1.6*r) || pastMiddle(p,r)
      || claws.some(c=>apart(c,p,q)<1.1*(c.r+r));
    // A claw also keeps off the fingers and claws made before it; fingers sit closer than that.
    const clawHit=(p,r,q)=>hit(p,r,q) || capsules.some(c=>apart(c,p,q)<1.1*(c.r+r));
    const chain={...bendChain(knuckle,turn,stretches,bends,radius,hit,clawAt,step,(p,r)=>inPalm(p,1.6*r) || nearCapsule(thumbPath,p,r),clawHit),base:root};
    capsules.push({a:root,b:knuckle,r:radius(0),base:true});
    for(let j=0;j<3;j++) capsules.push({a:chain.joints[j],b:chain.joints[j+1],r:radius(j)});
    const made=clawCapsules(clawAt(chain.joints[3],chain.dirs[2],chain.angles[2]));
    capsules.push(...made); claws.push(...made);
    digits[i]={...rings(chain,straight,sideAt,stretches,radius,ringPhase,ringWinding),inward:I,ringPhase,ringWinding,root,axis:straight,...(seat && {clawBase})};
  }
  if(resting) {
    const placed=thumbBase(capsules), {i}=placed;
    const curl=read(i,'Curl');
    const bends=[read(i,'Knuckle'),read(i,'Middle')+curl,read(i,'Tip')+curl].map(radians);
    // `close`: a seated thumb lies close along the palm and the fingers it wraps toward; the fingers'
    // bases in the palm keep a wider gap, as their square sections reach past a round check.
    const clearOf=close=>close ? SEAT_CLEAR : 1.6;
    const hitOf=close=>{
      const clear=clearOf(close);
      const nearDigits=close ? (p,r,q)=>capsules.some(c=>apart(c,p,q)<(c.base ? SEAT_BASE_NEAR : SEAT_NEAR)*(c.r+r)) : (p,r,q)=>nearCapsule(capsules,p,r,q);
      // A seated thumb meets the grip handle by the way it is placed (below), so its bends only
      // stop at the palm and the fingers.
      return (p,r,q)=>!close && inHandle(p,clear*r) || nearDigits(p,r,q) || pastMiddle(p,r);
    };
    const build=({root,straight,lengths,radius},close)=>{
      const clear=clearOf(close);
      // The thumb bends toward the little finger's side of the palm. Swung across the palm, a
      // seated thumb curls across the fingers rather than down into the palm.
      const over=close ? clamp01(params.thumbAcross ?? 0) : 0;
      const pull=add(add(U.map(v=>-(.5+.4*over)*v),I,.6-.3*over),F,-.2+.1*over);
      let inward=sub(pull,straight.map(v=>v*dot(pull,straight)));
      inward=Math.hypot(...inward)>1e-6 ? unit(inward) : unit(cross(straight,U));
      // Its rings lie square to its bend; joined to the palm, they lie across the palm like its socket.
      const across=sub(U,straight.map(v=>v*dot(U,straight)));
      const side=web && Math.hypot(...across)>.2 ? unit(across) : unit(cross(straight,inward));
      const turn=a=>unit(add(straight.map(v=>v*Math.cos(a)),inward,Math.sin(a)));
      const clawAt=(end,d)=>clawPath(i,end,d,side,inward,radius,lengths[2]);
      const chain=bendChain(root,turn,lengths,bends,radius,hitOf(close),clawAt,step,(p,r)=>inPalm(p,clear*r));
      return {chain,root,straight,inward,side,lengths,radius};
    };
    // A seated thumb takes the first way where it bends as asked, never turned back out to get
    // free, and stays out of the grip handle; failing that, the first that bends as asked.
    const bentWell=({chain})=>!chain.stuck && !chain.angles[0] && chain.angles.every((a,j)=>{
      if(!j) return true;
      const turned=(a-chain.angles[j-1])*Math.sign(bends[j] || 1);
      return turned>=-1e-9 && turned<=Math.abs(bends[j])+SEAT_OVERBEND;
    });
    // Grip gap is room a bending thumb leaves; a straight thumb lies past it as straight fingers do.
    const intoHandle=({chain,radius})=>bends[1]+bends[2]>0 && chain.joints.slice(1).some((p,j)=>[.5,1].some(s=>inHandle(add(chain.joints[j],sub(p,chain.joints[j]),s),SEAT_HOLD*radius(j+s))));
    // A way whose first bone is already blocked can never bend as asked: it is passed over at once.
    const hitClose=hitOf(true);
    const firstFree=(root,d)=>{
      const {lengths:[first],radius}=placed, count=Math.max(3,Math.ceil(first/Math.max(step,.6*radius(0))));
      for(let k=1;k<=count;k++) {
        const p=add(root,d,first*k/count), r=radius(k/count);
        if(k===count && inPalm(p,SEAT_CLEAR*r) || hitClose(p,r,add(root,d,first*(k-1)/count))) return false;
      }
      return true;
    };
    let made=null;
    if(seat) {
      // Crowded by thick fingers, the thumb sits further out from the side of the palm, a little back.
      for(let k=0;k<=SEAT_BACK && !made;k++) {
        const back=add(F.map(v=>-.02*HL*k*v),U,.03*HL*k), tried=[];
        for(const straight of placed.ways) {
          const root=add(placed.seatFor(straight),back,1);
          if(!firstFree(root,straight)) continue;
          const one=build({...placed,straight,root},true); tried.push(one);
          if(bentWell(one) && !intoHandle(one)) { made=one; break; }
        }
        made||=tried.find(bentWell);
      }
      // No room at all beside fingers as thick as blocks: the thumb is placed the earlier way.
      made||=build(thumbBase(capsules,1,true),false);
    }
    made||=build(placed,false);
    const {chain,root,straight,inward,side,lengths,radius}=made;
    digits[i]={...rings(chain,straight,()=>side,lengths,radius,ringPhase,ringWinding),inward,ringPhase,ringWinding,root,axis:straight,...(seat && {clawBase})};
  }
  return {digits,handle:handle && {centre:at(handle.f,0,handle.i),axis:U,radius:R}};
}
