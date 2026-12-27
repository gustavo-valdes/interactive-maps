// Extrae de la app en desarrollo (npm run dev) la geometría del palacio y el relieve, para tools/bake_topkapi.c
// Uso: S=<dir de salida> node tools/dump_topkapi.cjs   (requiere Playwright)
const { chromium } = require('playwright'), fs = require('fs'), S = process.env.S
const open=async(o={})=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:o.mob?{width:390,height:760}:{width:960,height:540},isMobile:!!o.mob,hasTouch:!!o.mob});p.log=[];p.on('pageerror',e=>p.log.push('PAGE '+e.stack.slice(0,400)));p.on('console',m=>m.type()==='error'&&p.log.push(m.text().slice(0,300)))
await p.goto('http://localhost:5173/');await p.waitForFunction(()=>window.app&&!document.getElementById('topkapi').disabled,null,{timeout:40000})
await p.evaluate(()=>{const s=app.scenario;app.ctx.renderer.setAnimationLoop(null);window.L=s.landing;window.draw=()=>app.ctx.renderer.render(app.ctx.scene,app.ctx.camera);window.A=26.7*Math.PI/180;window.site=(t,s)=>[t*Math.cos(A)+s*Math.sin(A),t*Math.sin(A)-s*Math.cos(A)];window.ax=(x,z)=>[x*Math.cos(A)+z*Math.sin(A),x*Math.sin(A)-z*Math.cos(A)]})
await p.click('#topkapi');await p.waitForFunction(()=>{app.scenario.update(.05);if(L.phase==='descenso')L.t=99;return L.landed},null,{timeout:60000,polling:150});return{b,p}}
;(async()=>{const {b,p}=await open();
const r=await p.evaluate(()=>{const P=L.w.town.palace,a=[];P.group.updateMatrixWorld(true);P.group.traverse(m=>{if(!m.isMesh)return;const g=m.geometry,q=g.attributes.position,e=g.attributes.aE;for(let i=0;i<q.count;i++){const [t,s]=ax(q.getX(i),q.getZ(i));a.push(t,q.getY(i),s,e?e.getX(i):0)}});
const f=new Float32Array(a),g=[];for(let s=-345;s<200;s++)for(let t=-62;t<130;t++){const [x,z]=site(t+.5,s+.5);g.push(L.w.terrain.height(x,z))}
const enc=u=>{const c=new Uint8Array(u.buffer);let o='';for(let i=0;i<c.length;i+=32768)o+=String.fromCharCode(...c.subarray(i,i+32768));return btoa(o)};return[enc(f),enc(new Float32Array(g)),f.length/12]})
fs.writeFileSync(S+'/geo.f32',Buffer.from(r[0],'base64'));fs.writeFileSync(S+'/gnd.f32',Buffer.from(r[1],'base64'));console.log('tri',r[2],p.log);await b.close()})()
