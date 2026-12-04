// Ring layouts from the Great Unclean One's simple digits and the Lord of Change's jointed digits.
export const digitKeys=['Length','Thickness','Spread','Curl','Turn'];
export const digitDefaults={handType:'Fist',fingerCount:5,fingerLength:10.571,fingerThickness:5.237,fingerSpread:0,fingerCurl:42.68};
export const digitFields=[
  ['hand','fingerCount','Fingers',2,5,1,undefined,'fingers'],
  ['hand','fingerLength','Finger length',8.457,22.678,.1,undefined,'fingers'],
  ['hand','fingerThickness','Finger thickness',4.19,18.197,.1,undefined,'fingers'],
  ['hand','fingerSpread','Spread',-8.016,6.564,.25,undefined,'fingers'],
  ['hand','fingerCurl','Curl',42.68,98.676,.5,undefined,'fingers'],
];
export const digitName=(kind,index)=>kind+index;
export function individualFields(kind,index) {
  const part=kind==='finger'?'hand':'foot';
  return digitKeys.map(suffix=>{
    const f=digitFields.find(row=>row[1]===kind+suffix);
    const [, ,label,min,max,step]=f || [null,null,'Turn',-45,45,1];
    return {part,key:digitName(kind,index)+suffix,label,min,max,step};
  });
}
export function digitSetting(params,key) {
  const match=/^(finger|toe)\d+(Length|Thickness|Spread|Curl|Turn)$/.exec(key);
  return params[key] ?? (match ? params[match[1]+match[2]] ?? 0 : undefined);
}
// The leading digit faces and thumb have different placements on the palm but share the same
// three-joint motion. Coordinates are in the palm's frame, with across along its knuckle ridge.
const add=(a,b,d)=>a.map((v,i)=>v+b[i]*d);
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const unit=a=>a.map(v=>v/(Math.hypot(...a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function digitPath({kind,index,count,thumb,params,root,forward,across,inward,level}) {
  const read=s=>digitSetting(params,kind+index+s);
  const position=count<=1?0:2*(index-1)/(count-1)-1;
  const yaw=(read('Turn')+read('Spread')*(thumb?-1:position))*Math.PI/180;
  const curl=read('Curl')*Math.PI/180, size=read('Length')*(thumb?.78:1);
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
  const rings=shape.map((sides,j)=>{
    const t=j/shape.length, centre=at(t), axis=direction(Math.min(2,3*t));
    const normal=unit(cross(axis,side)), radius=.5*read('Thickness')*(1-.65*t);
    return Array.from({length:sides},(_,i)=>{
      const a=i*2*Math.PI/sides;
      return add(add(centre,side,Math.cos(a)*radius),normal,Math.sin(a)*radius);
    });
  });
  return {rings,tip:joints[3],direction:direction(2),across:side};
}
export function digitSections(level) {
  return [[5,4],[4,4,4],[4,4,4,4],[3,4,4,4]][level] || [5,4];
}
