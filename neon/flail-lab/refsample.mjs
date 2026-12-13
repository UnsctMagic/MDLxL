import {THREE,transferSample} from './common.mjs';import {nodes} from './common.mjs';
const {Matrix4,Vector3,Quaternion}=THREE;
export function sampledNode(m,i,t){const s=transferSample(m,i,t),by=new Map(nodes(m).concat(m.Attachments||[]).map(n=>[n.ObjectId,n])),done=new Map();
 const loc=id=>s.local.get?s.local.get(id):s.local[id];
 const go=id=>{if(done.has(id))return done.get(id);const n=by.get(id),l=loc(id),p=new Vector3(...m.PivotPoints[id]);
  const T=l?.t?new Vector3(...(l.t.toArray?.()??l.t)):new Vector3(),Q=l?.r?new Quaternion(...(l.r.toArray?.()??l.r)):new Quaternion(),S=l?.s?new Vector3(...(l.s.toArray?.()??l.s)):new Vector3(1,1,1);
  const par=n.Parent!=null&&n.Parent>=0?go(n.Parent):null;
  if(par&&(n.Flags&2)){const pr=new Quaternion(),a=new Vector3(),b=new Vector3();par.decompose(a,pr,b);Q.premultiply(pr.invert())}
  const M=new Matrix4().compose(p.clone().add(T),Q,S).multiply(new Matrix4().makeTranslation(-p.x,-p.y,-p.z));if(par)M.premultiply(par);done.set(id,M);return M};
 return go}
