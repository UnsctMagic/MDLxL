// Ring layouts from the Great Unclean One's simple digits and the Lord of Change's jointed digits.
export const digitKeys=['Length','Thickness','Spread','Curl','Turn'];
// A finger also has its own bend at each joint; a toe at the two where it leaves the foot and its last.
export const fingerKeys=[...digitKeys,'Knuckle','Middle','Tip'];
export const toeKeys=[...digitKeys,'Knuckle','Tip'];
export const digitDefaults={handType:'Fist',fingerCount:5,fingerLength:10.571,fingerThickness:5.237,fingerSpread:0,fingerCurl:42.68,handUnchunk:0,
  fingerKnuckle:0,fingerMiddle:0,fingerTip:0,thumbBend:0,thumbAcross:0,gripGap:.45,
  footType:'Block',toeCount:5,backToe:1,toeLength:11,toeThickness:6,toeSpread:0,toeCurl:0,toeKnuckle:0,toeTip:0,
  footTaper:0,footLift:0,footSplit:0,footSlope:0,clawTurn:0,clawTilt:0,clawSpread:0,toeClawTurn:0,toeClawTilt:0,toeClawSpread:0};
export const digitFields=[
  ['foot','toeCount','Toes',3,5,1,undefined,'toes'],
  ['foot','backToe','Back toe',0,1,1,undefined,'talon'],
  ['foot','toeLength','Toe length',2,20,.25,'At the middle the toes are about a third of the foot long.','toes'],
  ['foot','toeThickness','Toe thickness',.5,11.5,.25,'At the middle the toes fit side by side on the foot.','toes'],
  ['foot','toeSpread','Spread',-45,45,1,'Fans the toes apart, or draws them together below zero.','toes'],
  ['foot','toeCurl','Curl',-60,60,1,'Curls the toes down, or up below zero.','toes'],
  // A toe that would push into the ground lifts at its root, so its tip stays on the ground.
  ['foot','toeKnuckle','Knuckle bend',-90,90,1,'Bends the toes where they leave the foot. Above zero they arch and press their tips down; below zero they lift.','toes'],
  ['foot','toeTip','Tip bend',-90,90,1,'Bends the last joint of the toes. Above zero the tips press down; below zero they lift.','toes'],
  ['foot','footTaper','Front taper',0,100,5,undefined,'block'],
  ['foot','footLift','Heel lift',0,100,5,undefined,'block'],
  ['foot','footSplit','Split',0,200,5,'Splits the front of the foot in two, like a hoof. Past 100 the two toes also part at the bottom.','block'],
  ['foot','footSlope','Hoof slope',0,100,5,'Straightens the foot from the ankle down to the ground, like the sloping wall of a hoof.','block'],
  ...[['hand','claw','claws'],['foot','toeClaw','toeClaws']].flatMap(([part,prefix,needs])=>
    [['Turn','Claw turn',-90,90,2],['Tilt','Claw tilt',-90,90,2],['Spread','Claw spread',-100,100,5]]
      .map(([suffix,label,min,max,step])=>[part,prefix+suffix,label,min,max,step,undefined,needs])),
  ['hand','handUnchunk','Blend',0,100,5,'Smooths the wrist into the palm and joins the finger bases to the palm.'],
  ['hand','fingerCount','Fingers',2,5,1,undefined,'fingers'],
  ['hand','fingerLength','Finger length',2.5,18.5,.1,'At the middle the fingers are about as long as the palm.','fingers'],
  ['hand','fingerThickness','Finger thickness',.5,10,.1,'At the middle the fingers fit side by side on the palm.','fingers'],
  ['hand','fingerSpread','Spread',-8,8,.25,'Fans the fingers apart, or draws them together below zero.','fingers'],
  ['hand','fingerCurl','Curl',-10,95,.5,undefined,'fingers'],
  // Joint bends: together with Curl they reach an open hand, a grip, a fist, a claw and anything
  // in between. A bend stops where the finger meets the palm, the handle or the other fingers.
  ['hand','fingerKnuckle','Knuckle bend',-90,90,1,'Bends the fingers where they leave the hand. Below zero they bend back.','fingers'],
  ['hand','fingerMiddle','Middle bend',-90,90,1,'Bends the middle joint of the fingers.','fingers'],
  ['hand','fingerTip','Tip bend',-90,90,1,'Bends the last joint of the fingers. With the knuckles bent back it makes a raking claw.','fingers'],
  ['hand','thumbBend','Thumb bend',-90,90,1,'Bends the thumb toward the fingers.','fingers'],
  ['hand','thumbAcross','Thumb across',-100,100,5,'Swings the thumb across the palm, or out to the side below zero.','fingers'],
  ['hand','gripGap','Grip gap',0,90,5,'Room that bent fingers and thumb leave for a weapon handle. At zero they close into a fist.','fingers'],
];
// Quick starting points for the hand. A pose only sets the sliders above; it is not a mode.
export const HAND_POSES={
  Open:{fingerKnuckle:5,fingerMiddle:10,fingerTip:5,fingerCurl:0,thumbBend:0,thumbAcross:-.3,gripGap:.45},
  Grip:{fingerKnuckle:15,fingerMiddle:85,fingerTip:85,fingerCurl:0,thumbBend:40,thumbAcross:0,gripGap:.45},
  Fist:{fingerKnuckle:90,fingerMiddle:90,fingerTip:80,fingerCurl:0,thumbBend:40,thumbAcross:.8,gripGap:0},
  Claw:{fingerKnuckle:-25,fingerMiddle:45,fingerTip:55,fingerCurl:0,thumbBend:35,thumbAcross:-.1,gripGap:.45},
};
export const digitName=(kind,index)=>kind+index;
export function individualFields(kind,index) {
  const part=kind==='finger'?'hand':'foot';
  return (kind==='finger'?fingerKeys:toeKeys).map(suffix=>{
    const f=digitFields.find(row=>row[1]===kind+suffix);
    const [, ,label,min,max,step]=f || [null,null,'Turn',-45,45,1];
    return {part,key:digitName(kind,index)+suffix,label,min,max,step};
  });
}
export function digitSetting(params,key) {
  const match=/^(finger|toe)(\d+)(Length|Thickness|Spread|Curl|Turn|Knuckle|Middle|Tip)$/.exec(key);
  if(params[key]!=null || !match) return params[key] ?? undefined;
  // The thumb's own joints follow Thumb bend; Knuckle, Middle and Tip bend are the fingers'.
  if(match[1]==='finger' && +match[2]===(params.fingerCount ?? 5) && /^(Knuckle|Middle|Tip)$/.test(match[3]))
    return match[3]==='Knuckle' ? 0 : params.thumbBend ?? 0;
  return params[match[1]+match[3]] ?? 0;
}
// The leading digit faces and thumb have different placements on the palm but share the same
// three-joint motion. Coordinates are in the palm's frame, with across along its knuckle ridge.
const add=(a,b,d)=>a.map((v,i)=>v+b[i]*d);
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const unit=a=>a.map(v=>v/(Math.hypot(...a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// Length and Thickness are read against these: at them a digit is `lengthScale` and `thicknessScale`
// long and thick, which the hand or foot sets so the middle of the sliders fits it.
export const DIGIT_NORMAL={finger:{Length:10.571,Thickness:5.237},toe:{Length:11,Thickness:6}};
export function digitPath({kind,index,count,thumb,params,root,forward,across,inward,level,ringPhase=0,ringWinding=1,socketWidth,fit=0,lengthScale,thicknessScale}) {
  const read=s=>digitSetting(params,kind+index+s);
  const normal=DIGIT_NORMAL[kind];
  const thickness=read('Thickness')*(thicknessScale ? thicknessScale/normal.Thickness : 1);
  // Size the entire tapered digit from its socket so later rows cannot flare
  // back into adjacent fingers. Thickness remains responsive below the socket limit.
  const fitted=socketWidth ? thickness*socketWidth/Math.hypot(thickness,socketWidth) : thickness;
  const rootThickness=thickness+fit*(fitted-thickness);
  const position=count<=1?0:2*(index-1)/(count-1)-1;
  const yaw=(read('Turn')+read('Spread')*(thumb?-1:position))*Math.PI/180;
  const curl=read('Curl')*Math.PI/180, size=read('Length')*(lengthScale ? lengthScale/normal.Length : 1)*(thumb?.78:1);
  const straight=unit(add(forward.map(n=>n*Math.cos(yaw)),across,Math.sin(yaw)));
  const side=unit(cross(straight,inward));
  const direction=t=>unit(add(straight.map(n=>n*Math.cos(curl*t)),inward,Math.sin(curl*t)));
  const joints=[root];
  for(let i=0;i<3;i++) joints.push(add(joints[i],direction(i),size*[.42,.34,.24][i]));
  const shape=digitSections(level);
  function at(t) {
    const pos=t*3,i=Math.min(2,Math.floor(pos));
    return mix(joints[i],joints[i+1],pos-i);
  }
  // The last ring sits near the end, so the digit ends in a short round tip instead of a point.
  const rings=shape.map((sides,j)=>{
    const t=shape.length>1 ? .8*j/(shape.length-1) : 0, centre=at(t), axis=direction(Math.min(2,3*t));
    const normal=unit(cross(axis,side)), radius=.5*rootThickness*(1-.35*t);
    return Array.from({length:sides},(_,i)=>{
      const angle=i*2*Math.PI/sides;
      const a=ringPhase?ringPhase+ringWinding*angle:angle;
      return add(add(centre,side,Math.cos(a)*radius),normal,Math.sin(a)*radius);
    });
  });
  return {rings,tip:joints[3],direction:direction(2),across:side,inward,ringPhase,ringWinding};
}
export function digitSections(level) {
  return [[5,4],[4,4,4],[4,4,4,4],[3,4,4,4]][level] || [5,4];
}
