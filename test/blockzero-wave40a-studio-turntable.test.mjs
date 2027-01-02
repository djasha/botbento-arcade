// Wave 40A — the studio: smooth softboxes, a turntable for people only, a lens that travels, and nothing left behind.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Session } from "node:inspector/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import * as THREE from "three";
import { build as bundle, preview as serve } from "vite";
import { ACHIEVEMENTS, STATS } from "../src/games/blockzero/awards.js";
import { FORMATION, createPreview } from "../src/games/blockzero/preview.js";
import { PROFILE_KEY, fromRemote } from "../src/games/blockzero/profile.js";

const settle=async()=>{ for(let i=0;i<4;i++) await new Promise(setImmediate); };
const box=(left,top,right,bottom)=>({left,top,right,bottom,width:right-left,height:bottom-top});
const screen=box(0,0,1920,1080), stage=box(710,180,1700,780), build={optic:"holo",muzzle:"compensator",underbarrel:"foregrip"};
const who={look:0,gun:"bx14",build,camo:"factory"}, friend=(id,look)=>({id,look,gun:"bx14",build,camo:"factory"});
const VIEWS={
  operator:{...who,rect:stage},
  gun:{weapon:"bx14",build,camo:"factory",rect:stage},
  muzzle:{weapon:"bx14",build,camo:"factory",rect:stage,focus:"muzzle"},
  katana:{weapon:"melee",rect:stage},
  hero:{...who,hero:stage,rect:screen},
  squad:{...who,hero:stage,rect:screen,squad:[friend(2,1),friend(3,2)],stages:[stage]},
};
const PEOPLE=["operator","hero","squad"];

/** Stands in for the streamed blade. */
const forged=log=>async()=>{
  const root=new THREE.Group(), steel=new THREE.Mesh(new THREE.BoxGeometry(.02,.05,.92).translate(0,0,-.34),new THREE.MeshStandardMaterial());
  root.name="thermal katana"; root.add(steel); log.made++;
  root.userData.pulse=()=>{}; root.userData.dispose=()=>{ log.freed++; steel.geometry.dispose(); steel.material.dispose(); };
  return root;
};
function put(t,values) {
  for(const [name,value] of Object.entries(values)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
}
// Nothing here sends an event. The tests of Wave 26B drive the real listeners.
globalThis.addEventListener??=()=>{}; globalThis.removeEventListener??=()=>{};
function studio(t,options={}) {
  const log={made:0,freed:0}, theatre={map:{},post:{overlay:null},renderer:null};
  const p=createPreview({theatre,canvas:{getBoundingClientRect:()=>screen},katana:forged(log),portraits:{get:async()=>null},...options});
  let gone=false; const dispose=()=>{ if(!gone) { gone=true; p.dispose(); } }; t.after(dispose);
  return {p,log,theatre,dispose,stand:p.scene.children[0],plinth:p.scene.getObjectByName("studio plinth"),floor:p.scene.getObjectByName("studio floor"),
    async show(name) { p.show(VIEWS[name]); await settle(); }, run(n=1) { for(let i=0;i<n;i++) p.update(1/60); }};
}

// The probe ---------------------------------------------------------------------------
const W=256,H=128;
/** What the studio had before: three rectangles cut out with comparisons. Every measure below has to notice it. */
function hardProbe() {
  const out=new Float32Array(W*H*3);
  for(let y=0,i=0;y<H;y++) for(let x=0;x<W;x++,i+=3) {
    const v=y/H,u=x/W,base=.067+.39*v,top=v>.66 && v<.84?1.28:0,cool=u>.11 && u<.29 && v>.39 && v<.68?2.1:0,warm=u>.65 && u<.79 && v>.33 && v<.79?2.5:0;
    out.set([base+top+.49*cool+warm,base+top+.77*cool+.72*warm,base+top+cool+.38*warm],i);
  }
  return out;
}
/** The largest step between neighbours and the sharpest bend, both as a share of the brightest value. u goes right round. */
function roughness(light) {
  let peak=0,step=0,bend=0;
  for(const v of light) peak=Math.max(peak,v);
  const at=(x,y,c)=>light[(y*W+(x+W)%W)*3+c];
  for(let y=0;y<H;y++) for(let x=0;x<W;x++) for(let c=0;c<3;c++) {
    const a=at(x,y,c), right=at(x+1,y,c);
    step=Math.max(step,Math.abs(right-a)); bend=Math.max(bend,Math.abs(at(x-1,y,c)+right-2*a));
    if(y+1<H) step=Math.max(step,Math.abs(at(x,y+1,c)-a));
    if(y && y+1<H) bend=Math.max(bend,Math.abs(at(x,y-1,c)+at(x,y+1,c)-2*a));
  }
  return {peak,step:step/peak,bend:bend/peak};
}

test("the softboxes fade without a single hard edge, stay inside a printable range and are freed once",async t=>{
  // A page that may fetch is what turns the probe on.
  put(t,{window:globalThis,document:{querySelector:()=>null}});
  const s=studio(t), map=s.p.scene.environment, {data,width,height}=map.image;
  assert.deepEqual([width,height,map.type,map.format,map.mapping],[W,H,THREE.HalfFloatType,THREE.RGBAFormat,THREE.EquirectangularReflectionMapping]);
  assert.deepEqual([map.minFilter,map.magFilter,map.wrapS],[THREE.LinearFilter,THREE.LinearFilter,THREE.RepeatWrapping],"read smoothly, across the seam too");
  const light=new Float32Array(W*H*3);
  for(let i=0,o=0;i<data.length;i+=4) { for(let c=0;c<3;c++) light[o++]=THREE.DataUtils.fromHalfFloat(data[i+c]); assert.equal(data[i+3],data[3]); }
  assert.ok(light.every(v=>Number.isFinite(v) && v>.01 && v<6),"bounded");
  const now=roughness(light), before=roughness(hardProbe());
  t.diagnostic(`largest step ${(now.step*100).toFixed(1)}% of peak ${now.peak.toFixed(2)}, was ${(before.step*100).toFixed(1)}% of ${before.peak.toFixed(2)}; sharpest bend ${(now.bend*100).toFixed(1)}%, was ${(before.bend*100).toFixed(1)}%`);
  assert.ok(now.step<.085 && now.bend<.02,JSON.stringify(now));
  assert.ok(before.step>.4 && before.bend>.4,"the measure notices the old panels");
  const mean=(u0,u1,v0,v1)=>{ const sum=[0,0,0]; let n=0; for(let y=Math.round(v0*H);y<v1*H;y++) for(let x=Math.round(u0*W);x<u1*W;x++,n++) for(let c=0;c<3;c++) sum[c]+=light[(y*W+x)*3+c]; return sum.map(v=>v/n); };
  const ground=mean(0,1,0,.12), scrim=mean(0,1,.94,1), behind=mean(.2,.28,.5,.58), kicker=mean(.08,.13,.5,.58), key=mean(.84,.9,.66,.74);
  assert.ok(Math.max(...ground)<.12,"a dark floor "+ground); assert.ok(Math.min(...scrim)>.8,"a bright scrim "+scrim);
  assert.ok(behind[2]>behind[0]*1.3,"cool steel behind "+behind); assert.ok(kicker[0]>kicker[2]*1.5,"tungsten on the left "+kicker);
  assert.ok(key[0]>key[2]*1.2 && key[0]>2,"a warm key "+key);
  let freed=0; map.addEventListener("dispose",()=>freed++);
  for(const name of Object.keys(VIEWS)) { await s.show(name); s.run(3); assert.equal(s.p.scene.environment,map,"drawn once"); }
  s.dispose(); assert.equal(freed,1);
});

// The turntable -----------------------------------------------------------------------
test("people stand on the plinth, guns and the blade never do, and every round uses the same two meshes",async t=>{
  const s=studio(t), {plinth,floor}=s, size=s.p.scene.children.length;
  const studioMeshes=()=>s.p.scene.children.filter(o=>o.isMesh);
  assert.deepEqual(studioMeshes(),[floor,plinth],"one plinth for everybody and one floor");
  assert.ok(plinth.isInstancedMesh && plinth.geometry.index.count/3<2500);
  const freed=new Map(), owned=[plinth.geometry,plinth.material,plinth,floor.geometry,floor.material];
  for(const o of owned) { freed.set(o,0); o.addEventListener("dispose",()=>freed.set(o,freed.get(o)+1)); }
  let crowd;
  for(let round=0;round<4;round++) for(const name of Object.keys(VIEWS)) {
    await s.show(name); s.run(240);
    const people=PEOPLE.includes(name);
    assert.equal(plinth.visible,people,name); assert.equal(floor.visible,people,name);
    if(people) { assert.equal(plinth.count,name==="squad"?3:1,name); assert.equal(floor.material.uniforms.count.value,plinth.count); }
    assert.deepEqual(studioMeshes(),[floor,plinth],name);
    if(name==="squad") { crowd??=s.p.scene.children.length; assert.equal(s.p.scene.children.length,crowd,"round "+round); }
    assert.ok([...freed.values()].every(n=>n===0),"pooled, not rebuilt");
  }
  assert.ok(crowd<=size+2,"only the two crowds were added");
  // A close-up of the squad belongs to the player alone.
  await s.show("squad"); s.run(240); s.p.frame(.54); s.run(300); assert.equal(plinth.count,1); s.p.frame(1.64); s.run(300); assert.equal(plinth.count,3);
  s.p.show(null); assert.equal(plinth.visible,false); assert.equal(floor.visible,false);
  s.dispose(); assert.deepEqual([...freed.values()],owned.map(()=>1)); assert.equal(s.log.freed,s.log.made); assert.equal(s.log.made,4);
});

test("the plinth is solid, fits between two friends and carries the boots at their own height",async t=>{
  const s=studio(t), {plinth,floor}=s, {position,normal,lit}=plinth.geometry.attributes, index=plinth.geometry.index, v=()=>new THREE.Vector3();
  const [a,b,c,n]=[v(),v(),v(),v()]; let wide=0,lines=0;
  for(let i=0;i<index.count;i+=3) {
    [a,b,c].forEach((p,k)=>p.fromBufferAttribute(position,index.getX(i+k)));
    n.subVectors(b,a).cross(c.sub(a)); if(n.lengthSq()<1e-16) continue; // the middle of the top
    assert.ok(n.normalize().dot(v().fromBufferAttribute(normal,index.getX(i)))>.99,"faces outwards "+i);
  }
  for(let i=0;i<position.count;i++) { wide=Math.max(wide,Math.hypot(position.getX(i),position.getZ(i))); assert.ok(Math.abs(v().fromBufferAttribute(normal,i).length()-1)<1e-5); lines+=lit.getX(i); }
  assert.ok(lines>0 && lines<position.count/3,"one lit bevel");
  const spots=[{x:0,z:0},...FORMATION]; let gap=Infinity;
  for(const [i,p] of spots.entries()) for(const q of spots.slice(i+1)) gap=Math.min(gap,Math.hypot(p.x-q.x,p.z-q.z));
  assert.ok(wide*2<gap,`${wide*2} wide, friends ${gap} apart`);
  await s.show("squad"); s.run(2);
  const m=new THREE.Matrix4(); for(const [i,p] of spots.entries()) { plinth.getMatrixAt(i,m); a.setFromMatrixPosition(m); assert.ok(Math.hypot(a.x-p.x,a.z-p.z)<1e-6); }
  assert.ok(Math.abs(plinth.position.y+.925)<1e-9,"the top is where the soles were drawn before"); assert.ok(floor.position.y<plinth.position.y-.05);
  // The boots' shadow follows the player's own feet and turns with them.
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <roughnessmap_fragment>\n#include <opaque_fragment>"}; plinth.material.onBeforeCompile(shader);
  const {soles,heading}=shader.uniforms, from=heading.value.clone(); assert.ok(Math.hypot(soles.value.x-soles.value.z,soles.value.y-soles.value.w)>.2,"two boots");
  assert.ok(Math.abs(from.length()-1)<1e-9); s.p.stick(1,0); s.run(1); assert.ok(from.distanceTo(heading.value)>.5,"the plate turns with the player");
});

// The lens ----------------------------------------------------------------------------
const pose=s=>[...s.p.camera.position.toArray(),s.stand.rotation.y,s.stand.position.y];
test("the lens travels between operator, gun, slot and blade, and arrives where a fresh one would be",async t=>{
  const s=studio(t); await s.show("operator"); s.run(200);
  let last=s.p.camera.position.length(); const seen=[];
  for(const name of ["gun","muzzle","katana","operator","katana","gun","operator"]) {
    await s.show(name); s.run(1); const first=s.p.camera.position.length(); let at=s.p.camera.position.clone(), yaw=s.stand.rotation.y, most=0, moved=0;
    for(let i=0;i<420;i++) {
      s.run(1); const step=s.p.camera.position.distanceTo(at), turn=Math.abs(s.stand.rotation.y-yaw); most=Math.max(most,step); moved+=step;
      assert.ok(step<.13 && turn<.16,`${name} jumps ${step} ${turn} in frame ${i}`); at.copy(s.p.camera.position); yaw=s.stand.rotation.y;
    }
    const end=s.p.camera.position.length(), fresh=studio(t); await fresh.show(name); fresh.run(700);
    assert.ok(Math.abs(end-fresh.p.camera.position.length())<.02,name+" ends at "+end+" not "+fresh.p.camera.position.length());
    assert.ok(moved>.04,name+" cut instead of moving: "+moved); assert.ok(first/end>.8 && first/end<(name==="muzzle"?4:1.3),name+" starts at "+first/end);
    seen.push(`${name} ${last.toFixed(2)}→${end.toFixed(2)} m, ${(most*60).toFixed(1)} m/s`); last=end; fresh.dispose();
  }
  t.diagnostic(seen.join(" · "));
});
test("Full body, Gear and Face glide to an exact stop, and a page without a model starts afresh",async t=>{
  const s=studio(t); await s.show("operator"); s.run(100);
  for(const value of [2.04,1.105,.54,2.04]) {
    s.p.frame(value); const track=[s.p.camera.position.z];
    for(let i=0;i<240;i++) { s.run(1); track.push(s.p.camera.position.z); }
    const way=Math.abs(track.at(-1)-track[0]), steps=track.slice(1).map((z,i)=>Math.abs(z-track[i]));
    assert.ok(way>.5 && steps[0]>0 && Math.max(...steps)<way*.14,`${value}: ${Math.max(...steps)} of ${way} in one frame`);
    const put=s.p.camera.position.clone(); s.run(60); assert.ok(put.equals(s.p.camera.position),"still at "+value);
  }
  // The whole plinth is in the picture under the boots, above the framing buttons.
  s.p.camera.updateMatrixWorld(true); const low=new THREE.Vector3(0,-1.009,.594).project(s.p.camera).y; assert.ok(low>-1+2*46/stage.height-.02 && low<-.6,"foot at "+low);
  s.p.show(null); await s.show("gun"); s.run(1); const cut=s.p.camera.position.length(); s.run(300); assert.ok(Math.abs(s.p.camera.position.length()-cut)<.05,"no travel from an empty page");
});
for(const [name,options,globals] of [["motion off",{motion:false},{}],["reducedMotion",{reducedMotion:true},{}],["the system setting",{},{matchMedia:q=>({matches:q.includes("prefers-reduced-motion")})}]])
  test("reduced motion ("+name+") cuts to every view in one frame and then holds perfectly still",async t=>{
    put(t,globals); const s=studio(t,options);
    for(let round=0;round<2;round++) for(const view of Object.keys(VIEWS)) {
      await s.show(view); s.run(1); const first=pose(s); s.run(1); const bones=crew(s); s.run(240);
      assert.deepEqual(pose(s),first,view); assert.equal(s.stand.position.y,0); assert.deepEqual(crew(s),bones,view+" breathes");
    }
    await s.show("operator"); s.p.frame(2.04); s.run(1); const cut=pose(s); s.run(30); assert.deepEqual(pose(s),cut,"framing cuts too");
  });
/** The skeletons on stage, as the GPU gets them. */
function crew(s) {
  return s.p.scene.children.filter(o=>o.name==="operators" && o.visible).map(group=>{
    const shader={uniforms:{},vertexShader:"",fragmentShader:""}; group.children[1].material.userData.after(shader);
    return Array.from(shader.uniforms.uBones.value.image.data.subarray(0,256),v=>Number(v.toFixed(5)));
  });
}

test("a settled studio makes no objects: only the odd boxed number crosses a call",{timeout:120000},async t=>{
  const session=new Session(), frames=6000, told=[]; session.connect(); t.after(()=>session.disconnect());
  for(const name of Object.keys(VIEWS)) {
    const s=studio(t); await s.show(name); s.run(4000);
    await session.post("HeapProfiler.startSampling",{samplingInterval:256,includeObjectsCollectedByMinorGC:true,includeObjectsCollectedByMajorGC:true});
    s.run(frames);
    const {profile}=await session.post("HeapProfiler.stopSampling"); let mine=0;
    (function walk(n) { if(n.callFrame.url.endsWith("blockzero/preview.js")) mine+=n.selfSize; n.children.forEach(walk); })(profile.head);
    told.push(name+" "+(mine/frames).toFixed(0)); s.dispose();
    // A boxed double is 16 bytes. One closure, array or string per friend would already pass this.
    assert.ok(mine/frames<240,`${name}: ${mine/frames} bytes a frame`);
  }
  t.diagnostic("preview.js bytes per frame · "+told.join(", "));
});

// Real Chromium on the CPU --------------------------------------------------------------
// Run after npm run build. Only BZ_WAVE40A_CAPTURE=1 updates the three proofs.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const ready={skip:!chrome || !existsSync("dist/blockzero.html"),timeout:240000};
const gallery=new URL("../docs/performance/blockzero-wave40a/",import.meta.url), capture=process.env.BZ_WAVE40A_CAPTURE==="1";
const PROOFS=["studio-gunsmith-gold-1920","studio-operator-pedestal-1920","studio-katana-rim-1920"];

const LAB=`
  import * as T from "three";
  import { createPreview } from "/src/games/blockzero/preview.js";
  const box=(left,top,right,bottom)=>({left,top,right,bottom,width:right-left,height:bottom-top});
  const screen=box(0,0,480,270), build={optic:"holo"}, who={look:0,gun:"bx14",build,camo:"factory"}, pal=(id,look)=>({id,...who,look});
  const views={operator:{...who,rect:screen},gun:{weapon:"bx14",build,camo:"factory",rect:screen},katana:{weapon:"melee",rect:screen},
    squad:{...who,hero:screen,rect:screen,squad:[pal(2,1),pal(3,2)],stages:[screen]}};
  const renderer=new T.WebGLRenderer({antialias:false}), gl=renderer.getContext();
  renderer.setSize(480,270); document.body.append(renderer.domElement);
  const wait=ms=>new Promise(r=>setTimeout(r,ms)), memory=()=>renderer.info.memory.geometries+"/"+renderer.info.memory.textures;
  const pixels=()=>{ const out=new Uint8Array(480*270*4); gl.readPixels(0,0,480,270,gl.RGBA,gl.UNSIGNED_BYTE,out); return out; };
  /** Opens a studio, looks at everything twice and closes it. */
  async function visit() {
    const theatre={map:{},post:{overlay:null},renderer}, p=createPreview({theatre,canvas:renderer.domElement,motion:false}), plinth=p.scene.getObjectByName("studio plinth"), held=[], seen={};
    const draw=()=>{ p.update(1/60); renderer.render(p.scene,p.camera); };
    for(let round=0;round<3;round++) for(const [name,view] of Object.entries(views)) {
      p.show(view); for(let i=0;i<200 && name==="katana" && !p.scene.getObjectByName("thermal katana");i++) await wait(20);
      if(name==="operator") p.frame(2.04);
      draw(); draw(); held.push(name+" "+memory());
      const calls=renderer.info.render.calls, lit=pixels(); plinth.visible=false; renderer.render(p.scene,p.camera);
      const bare=pixels(); let changed=0; for(let i=0;i<lit.length;i+=4) if(Math.abs(lit[i]-bare[i])+Math.abs(lit[i+1]-bare[i+1])+Math.abs(lit[i+2]-bare[i+2])>12) changed++;
      seen[name]={extra:calls-renderer.info.render.calls,changed}; 
    }
    const probe=p.scene.environment; p.dispose(); return {held,seen,probe,left:memory()};
  }
  /** A chrome ball under a probe: the largest jump between neighbouring pixels on its face, in 8-bit steps. */
  function ball(data) {
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(20,480/270,.1,20), map=new T.DataTexture(data,256,128,T.RGBAFormat,T.HalfFloatType);
    map.mapping=T.EquirectangularReflectionMapping; map.minFilter=map.magFilter=T.LinearFilter; map.wrapS=T.RepeatWrapping; map.needsUpdate=true;
    const mesh=new T.Mesh(new T.SphereGeometry(1,96,64),new T.MeshStandardMaterial({metalness:1,roughness:.16})); scene.add(mesh); scene.environment=map; camera.position.z=6.4;
    renderer.toneMapping=T.ACESFilmicToneMapping; renderer.render(scene,camera); renderer.toneMapping=T.NoToneMapping;
    const shot=pixels(), at=(x,y)=>shot[(y*480+x)*4+1]; let jump=0, low=255, high=0;
    for(let y=60;y<210;y++) for(let x=165;x<315;x++) { if(Math.hypot(x-240,y-135)>88) continue; const v=at(x,y); low=Math.min(low,v); high=Math.max(high,v); jump=Math.max(jump,Math.abs(at(x+1,y)-v),Math.abs(at(x,y+1)-v)); }
    mesh.geometry.dispose(); mesh.material.dispose(); map.dispose(); return {jump,low,high};
  }
  window.studio=async old=>{
    const visits=[await visit(),await visit()];
    const hard=new Uint16Array(256*128*4); old.forEach((v,i)=>{ const p=(i/3|0)*4; hard[p+i%3]=T.DataUtils.toHalfFloat(v); hard[p+3]=T.DataUtils.toHalfFloat(1); });
    const balls={now:ball(visits[0].probe.image.data),old:ball(hard)}, left=memory(), error=gl.getError();
    return {visits:visits.map(({held,seen,left})=>({held,seen,left})),balls,left,error,device:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)};
  };`;

async function browser(t) {
  const dir=mkdtempSync(join(tmpdir(),"bz-40a-")),errors=[],pending=new Map();
  const {output}=await bundle({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"lab"'},
    plugins:[{name:"lab",resolveId:id=>id==="lab"?"\0lab":null,load:id=>id==="\0lab"?LAB:null}],
    build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"lab",output:{entryFileNames:"lab.js"}}}});
  // The mesh decoder is a file of its own, and the real page asks for it by the same name.
  const files=new Map(output.map(f=>["/"+f.fileName,["text/javascript",f.code ?? f.source]]));
  files.set("/lab.html",["text/html",'<!doctype html><link rel="icon" href="data:,"><body style="margin:0;background:#05080b"><script type="module" src="/lab.js"></script>']);
  const server=await serve({preview:{host:"127.0.0.1",port:0},logLevel:"error",plugins:[{name:"lab-page",configurePreviewServer({middlewares}) {
    middlewares.use((req,res,next)=>{const hit=files.get(req.url);if(!hit)return next();res.setHeader("content-type",hit[0]);res.end(hit[1]);});
  }}]});
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking","--disable-dev-shm-usage",
    "--disable-extensions","--mute-audio","--remote-debugging-pipe","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","ignore","pipe","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  // DevTools pipe messages are NUL-delimited. No open debugging port or browser dependency.
  let buffer="",sequence=0,sessionId;
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence;
    pending.set(id,{resolve,reject});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0");
  });
  child.stdio[4].setEncoding("utf8").on("data",chunk=>{
    const messages=(buffer+chunk).split("\0");
    buffer=messages.pop();
    for(const message of messages) {
      const {id,method,params,result,error}=JSON.parse(message);
      if(method==="Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description??params.exceptionDetails.text);
      if(method==="Runtime.consoleAPICalled") {
        const text=params.args.map(a=>a.value??a.description).join(" ");
        if(params.type==="error" || /INVALID_|OUT_OF_MEMORY|WebGLProgram/.test(text)) errors.push(text);
      }
      // Chrome reports WebGL mistakes as warnings from its rendering log.
      if(method==="Log.entryAdded" && (params.entry.level==="error" || /INVALID_|GL_OUT_OF/.test(params.entry.text))) errors.push(params.entry.text);
      if(method==="Network.responseReceived" && params.response.status>=400) errors.push(params.response.status+" "+params.response.url);
      const job=pending.get(id);
      if(job) {pending.delete(id);if(error)job.reject(Error(error.message));else job.resolve(result);}
    }
  });
  const exited=new Promise(done=>child.once("exit",()=>{
    for(const job of pending.values()) job.reject(Error("Chrome exited"));
    done();
  }));
  t.after(async()=>{
    const timer=setTimeout(()=>child.kill(),5000);
    sessionId=undefined;
    if(child.exitCode===null) void send("Browser.close").catch(()=>{});
    await exited;clearTimeout(timer);
    await server.close();
    await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  const target=(await send("Target.getTargets")).targetInfos.find(target=>target.type==="page");
  ({sessionId}=await send("Target.attachToTarget",{targetId:target.targetId,flatten:true}));
  for(const domain of ["Page","Network","Log","Runtime"]) await send(domain+".enable");
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  async function open(path,loaded) {
    await send("Page.navigate",{url:server.resolvedUrls.local[0]+path});
    for(let i=0;i<900;i++) {
      await delay(100);
      assert.deepEqual(errors,[]);
      if(await run(loaded).catch(()=>false)) return;
    }
    throw Error(path+" did not start");
  }
  await send("Emulation.setDeviceMetricsOverride",{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  return {send,run,open,errors};
}

test("SwiftShader: one studio after another leaves nothing on the GPU, and chrome reflects the softboxes without a step",ready,async t=>{
  const {run,open,errors}=await browser(t);
  await open("lab.html","!!window.studio");
  const {visits,balls,left,error,device}=await run(`studio(${JSON.stringify(Array.from(hardProbe(),v=>Number(v.toFixed(4))))})`);
  assert.match(device,/SwiftShader/); assert.equal(error,0); assert.deepEqual(errors,[]);
  const [one,two]=visits;
  assert.deepEqual(two,one,"a new studio costs what the first did");
  for(const {held} of visits) assert.deepEqual(held.slice(8),held.slice(4,8),"once everybody has been on stage, another look adds nothing");
  assert.equal(left,two.left,"after closing "+left);
  for(const name of ["operator","squad"]) { assert.equal(two.seen[name].extra,1,name+" pays one draw"); assert.ok(two.seen[name].changed>600,name+" shows "+two.seen[name].changed); }
  for(const name of ["gun","katana"]) assert.deepEqual(two.seen[name],{extra:0,changed:0},name+" has no plinth");
  t.diagnostic(`geometries/textures after each visit ${visits.map(v=>v.left).join(", ")} · ball: largest step ${balls.now.jump} of ${balls.now.low}–${balls.now.high}, was ${balls.old.jump} of ${balls.old.low}–${balls.old.high}`);
  assert.ok(balls.now.high-balls.now.low>110,"and still has contrast"); assert.ok(balls.now.high<250,"without clipping");
  assert.ok(balls.now.jump<=12 && balls.old.jump>balls.now.jump*1.5,JSON.stringify(balls));
});

const stats=Object.fromEntries(STATS.map(k=>[k,0]));
for(const a of ACHIEVEMENTS) stats[a.stat]=Math.max(stats[a.stat],a.goal);
const career={name:"Raven",look:0,xp:50820,stats,achievements:ACHIEVEMENTS.map(a=>a.id),settings:{graphics:"high",motion:false,master:0},
  loadout:{primary:"bx14",secondary:"m9",camos:{bx14:"alquds_gold"},builds:{bx14:{optic:"holo",muzzle:"brake",underbarrel:"foregrip"}}}};
const HELPERS=`
  window.one=s=>document.querySelector(s);
  window.control=id=>one('.lobby [data-do="'+id+'"]');
  window.game=one(".stage").blockzero;
  window.frames=n=>new Promise(done=>{const next=()=>n--?requestAnimationFrame(next):done(true);next();});
  window.set=()=>{
    const {renderer,post}=game.theatre??{},scene=post?.overlay?.scene;if(!scene)return {held:""};const find=n=>scene.getObjectByName(n);
    return {plinth:!!find("studio plinth")?.visible,count:find("studio plinth")?.count,floor:!!find("studio floor")?.visible,katana:!!find("thermal katana"),
      probe:scene.environment?.name,draws:renderer.info.render.calls,held:renderer.info.memory.geometries+"/"+renderer.info.memory.textures,error:renderer.getContext().getError()};
  };1`;
const started='!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector(\'[data-do="page:loadout"]\')';

/** A player who has earned everything, on the page as it ships. */
async function lobby(t,width=1920,height=1080) {
  const page=await browser(t),{send,run,open}=page;
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(fromRemote(null,career)))});`});
  await open("blockzero.html",started);
  await run(HELPERS); await run("document.fonts.ready.then(()=>frames(2))");
  const press=async(...ids)=>{ for(const id of ids) await run(`control("${id}").click();frames(3)`); };
  return {...page,press,mouse:(type,x,y,more={})=>send("Input.dispatchMouseEvent",{type,x,y,...more}),
    /** Waits until nothing more arrives for the picture. */
    async rest() { let last,same=0; for(let i=0;i<80 && same<2;i++) { await delay(120); const now=(await run("frames(1).then(set)")).held; same=now && now===last?same+1:0; last=now; } },
    async shot(name) {
      mkdirSync(gallery,{recursive:true});
      // A mouse player never sees the keyboard's focus ring.
      await run("document.activeElement?.blur();frames(3)");
      const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
      writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
    }};
}

test("SwiftShader built /blockzero.html: operator, gunsmith and melee share one studio with no errors and no growth",ready,async t=>{
  // A small window: three tours of four tabs are about what is held, not about pixels.
  const {run,press,rest,errors}=await lobby(t,1180,664), held=[];
  assert.match(await run(`(()=>{const gl=game.theatre.renderer.getContext();return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);})()`),/SwiftShader/);
  await press("page:loadout");
  for(let round=0;round<3;round++) for(const [tab,people] of [["operator",true],["primary",false],["melee",false],["secondary",false]]) {
    await press("slot:"+tab); if(people) await press("frame:full");
    if(tab==="melee") for(let i=0;i<100 && !(await run("set()")).katana;i++) await delay(100);
    await rest(); const now=await run("set()");
    assert.deepEqual(errors,[],tab); assert.equal(now.error,0,tab+" WebGL"); assert.equal(now.probe,"studio probe");
    assert.deepEqual([now.plinth,now.floor],[people,people],tab); if(people) assert.equal(now.count,1); assert.equal(now.katana,tab==="melee",tab);
    (held[round]??=[]).push(tab+" "+now.held+" · "+now.draws+" draws");
  }
  assert.deepEqual(held[2],held[1],"a third tour holds what the second did"); t.diagnostic(held[2].join(", "));
  await press("page:settings"); assert.equal(await run("!game.theatre.post.overlay"),true); assert.deepEqual(errors,[]);
});

// The proofs come from the same page a player sees, so each is captured as it is.
test("proof: gold, the operator's plinth and the blade",{...ready,skip:ready.skip || !capture},async t=>{
  const {run,press,mouse,rest,shot,errors}=await lobby(t);
  // The finishes pane frames the gun its own way, so it settles before the player turns anything.
  await press("page:loadout"); await rest(); await press("pane:finishes"); await rest();
  const [x,y]=await run('(()=>{const b=one(".model").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height*.4];})()');
  await mouse("mousePressed",x,y,{button:"left",clickCount:1});
  for(let i=1;i<=5;i++) await mouse("mouseMoved",x-22*i,y,{button:"left",buttons:1});
  await mouse("mouseReleased",x-110,y,{button:"left"}); await mouse("mouseWheel",x,y,{deltaX:0,deltaY:-150}); await mouse("mouseMoved",3,3);
  // Swatches printed from skins.webp arrive a moment after the gun.
  await delay(1500); await rest(); await shot(PROOFS[0]);
  await press("slot:operator","frame:full"); await delay(1500); await rest(); await shot(PROOFS[1]);
  await press("slot:melee"); for(let i=0;i<100 && !(await run("set()")).katana;i++) await delay(100);
  await rest(); await shot(PROOFS[2]);
  assert.deepEqual(errors,[]);
});
test("the three proofs ship at 1920×1080",()=>{
  for(const name of PROOFS) {
    const file=readFileSync(new URL(name+".webp",gallery)),kind=file.toString("ascii",12,16);
    assert.equal(file.toString("ascii",0,4)+file.toString("ascii",8,12),"RIFFWEBP");
    const size=kind==="VP8X"?[file.readUIntLE(24,3)+1,file.readUIntLE(27,3)+1]:
      kind==="VP8L"?[(file.readUInt32LE(21)&0x3fff)+1,(file.readUInt32LE(21)>>>14&0x3fff)+1]:[file.readUInt16LE(26)&0x3fff,file.readUInt16LE(28)&0x3fff];
    assert.deepEqual(size,[1920,1080],name);
  }
});
