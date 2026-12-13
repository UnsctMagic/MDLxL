// Step 8: what each Tune Swing slider does to the attack and walk clips. Usage: node matrix.mjs [--only Model]
import {MODELS,SKIP,measureClip} from './measure.mjs';import {read} from './common.mjs';
const only=process.argv.includes('--only')?process.argv[process.argv.indexOf('--only')+1]:'',DIR='D:/Claude/MDLxL-TestModels/tune-swing/flails/rigged/';
const SETS=[['default',{}],...[1,40].map(v=>['Weight '+v,{weight:v}]),...[.8,.5,.2].map(v=>['Slack '+v,{slack:v}]),...[.6,1.5].map(v=>['Swing '+v,{amount:v}]),...[.5,2].map(v=>['Size '+v,{size:v}]),['Bounce 0.5',{bounce:.5}],['Keep off',{keepPose:false}],['Stiff off',{stiff:false}]];
const pick=process.argv.includes('--sets')&&new RegExp(process.argv[process.argv.indexOf('--sets')+1]);
const base={};const f=x=>x.toFixed(0).padStart(5);
console.log('setting'.padEnd(14),'  mean change°  worst rest°  deepest ball (clip)          floor   inside%>5   biggest step° (clip)          lurch  energy>2.5x  ms');
const run=(label,set,extra={})=>{let diff=0,n=0,rest=0,deep=[99,''],low=99,ins=0,step=[0,''],lurch=0,wild=[],ms=0;
 for(const name of Object.keys(MODELS)){if(only&&name!==only)continue;read(DIR+name+'.mdx').Sequences.forEach((s,i)=>{if(SKIP.test(s.Name)||/Portrait/.test(s.Name))return;const x=measureClip(name,i,{set,...extra}),e=x.e,k=name+i,c=(name+' '+s.Name);
  base[k]??=e.dirs;diff+=e.dirs.reduce((a,u,j)=>a+Math.acos(Math.max(-1,Math.min(1,u[0]*base[k][j][0]+u[1]*base[k][j][1]+u[2]*base[k][j][2])))*57.3,0)/e.dirs.length;n++;
  if(!x.loop){rest=Math.max(rest,e.rest0,e.rest1);lurch=Math.max(lurch,e.lurch)}const z=extra.scale||1,d=Math.min(0,e.deep)/z;if(d<deep[0])deep=[d,c];low=Math.min(low,e.low/z);if(e.in240>5)ins++;if(e.step>step[0])step=[e.step,c];if(x.loop&&e.speed/z>2.5*x.o.speed&&e.speed/z>400)wild.push(c+' '+(e.speed/z).toFixed(0));ms=Math.max(ms,e.ms);if(!Number.isFinite(e.deep+e.step))console.log('  NOT A NUMBER',c)})}
 console.log(label.padEnd(14),f(diff/n).padStart(10),f(rest).padStart(12),f(deep[0]),deep[1].padEnd(24),f(low),f(ins).padStart(8),f(step[0]).padStart(10),step[1].padEnd(24),f(lurch),' ',wild.join('; ')||'-',' ',ms.toFixed(0))};
for(const [l,s] of SETS)if(!pick||l==='default'||pick.test(l))run(l,s);if(!pick||pick.test('scale')){run('half the size',{},{scale:.5});run('twice the size',{},{scale:2})}
