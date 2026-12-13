import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const unzip=async s=>new Uint8Array(await new Response(new Blob([b64(s)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const COL=[[.62,.62,.62],[.2,.42,.95],[.92,.2,.15]],$=id=>document.getElementById(id);
const canvas=$('c'),R=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});R.setScissorTest(true);
const cam=new THREE.PerspectiveCamera(35,1,1,8000);cam.up.set(0,0,1);const ctl=new OrbitControls(cam,canvas);ctl.enablePan=true;
let cur=null,t=0,play=true,speed=1,last=0,model='';
const mk=async v=>{if(!v)return null;const i16=new Int16Array((await unzip(v.pos)).buffer),g=new THREE.BufferGeometry(),N=v.idx.length,pos=new Float32Array(N*3),col=new Float32Array(N*3);
 for(let t=0;t<N;t+=3){const k=Math.max(...[0,1,2].map(x=>v.kind[v.idx[t+x]]));for(let x=0;x<3;x++)col.set(COL[k],(t+x)*3)}
 g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));const s=new THREE.Scene();s.background=new THREE.Color(0xe9ebee);
 const mesh=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true,side:THREE.DoubleSide}));mesh.frustumCulled=false;s.add(mesh);s.add(new THREE.HemisphereLight(0xffffff,0x888888,2));const d=new THREE.DirectionalLight(0xffffff,1.6);d.position.set(1,-.6,1.5);s.add(d);
 const grid=new THREE.GridHelper(600,12,0xb4b8bd,0xd0d3d7);grid.rotation.x=Math.PI/2;s.add(grid);return{v,i16,g,s}};
const pose=(o,f)=>{const n=o.v.verts*3,a=Math.floor(f),b=Math.min(o.v.n-1,a+1),w=f-a,p=o.g.attributes.position.array,A=a*n,B=b*n;for(let i=0;i<o.v.idx.length;i++){const q=o.v.idx[i]*3;for(let x=0;x<3;x++)p[i*3+x]=(o.i16[A+q+x]*(1-w)+o.i16[B+q+x]*w)/10}o.g.attributes.position.needsUpdate=true};
async function show(key){const c=window.DATA[key];document.querySelectorAll('.clip').forEach(b=>b.classList.toggle('on',b.dataset.k===key));const parts=await Promise.all([mk(c.orig),mk(c.old),mk(c.new)]);cur={key,parts,ms:c.new.ms};t=0;
 $('l0').textContent=!c.orig?'':key.startsWith('BazokaGuy')?'Accepted BazokaGuy':'Hand-made';const m=key.startsWith('Bad')?key:key.split('|')[0];
 if(m!==model){model=m;const o=parts[2],lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(let i=0;i<o.i16.length;i++){const x=i%3,y=o.i16[i]/10;lo[x]=Math.min(lo[x],y);hi[x]=Math.max(hi[x],y)}const z=(lo[2]+hi[2])/2,r=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2;ctl.target.set((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,z);window.VIEW={r,c:ctl.target.clone()};cam.position.copy(ctl.target).add(new THREE.Vector3(.62,-.95,.3).normalize().multiplyScalar(r*2.9))}}
const view=d=>{const{r,c}=window.VIEW;ctl.target.copy(c);cam.position.copy(c).add(new THREE.Vector3(...d).normalize().multiplyScalar(r*2.9))};
for(const b of document.querySelectorAll('.view'))b.onclick=()=>view(b.dataset.d.split(',').map(Number));
for(const b of document.querySelectorAll('.speed'))b.onclick=()=>{speed=+b.dataset.s;document.querySelectorAll('.speed').forEach(x=>x.classList.toggle('on',x===b))};
const setPlay=p=>{play=p;$('play').textContent=p?'Pause':'Play'};$('play').onclick=()=>setPlay(!play);$('scrub').oninput=e=>{setPlay(false);t=+e.target.value*cur.ms};
for(const b of document.querySelectorAll('.clip'))b.onclick=()=>show(b.dataset.k);
addEventListener('keydown',e=>{if(!cur)return;if(e.key===' '){e.preventDefault();setPlay(!play)}if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();setPlay(false);t=Math.max(0,Math.min(cur.ms,t+(e.key==='ArrowRight'?1:-1)*1000/60))}});
function loop(now){const dt=now-last;last=now;if(cur){if(play){t+=Math.min(dt,100)*speed;if(t>cur.ms)t%=cur.ms}const W=canvas.clientWidth,H=canvas.clientHeight,pr=Math.min(devicePixelRatio,2);if(canvas.width!==Math.round(W*pr)||canvas.height!==Math.round(H*pr)){R.setPixelRatio(pr);R.setSize(W,H,false)}ctl.update();
 const w=W/3;cam.aspect=w/H;cam.updateProjectionMatrix();R.setScissor(0,0,W,H);R.setViewport(0,0,W,H);R.setClearColor(0xe9ebee);R.clear();cur.parts.forEach((o,i)=>{if(!o)return;pose(o,Math.min(o.v.n-1,t/cur.ms*(o.v.n-1)));R.setViewport(i*w,0,w-2,H);R.setScissor(i*w,0,w-2,H);R.render(o.s,cam)});$('scrub').value=t/cur.ms;$('time').textContent=(t/1000).toFixed(2)+' s'}requestAnimationFrame(loop)}
requestAnimationFrame(loop);show('Behemot|Spell Slam');window.TEST={set:(x)=>{setPlay(false);t=x},show,get cur(){return cur}};
