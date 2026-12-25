import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createPost } from "../src/games/blockzero/post.js";
import * as lighting from "../src/games/blockzero/quality.js";
import { webp } from "./blockzero-map-art.mjs";

const views = {
  verdantnexus: [-3.8,1.26,-2, 0,2.9,12, 50],
  neorebirth: [-30.3,10.68,59, -16,6.4,29, 64],
  neonquay: [-17.84,1.57,2.49, -4.16,4.26,-2.06, 62],
  spiredistrict: [.16,1.52,18.51, -2,4.4,-4, 65],
  froststation: [2,1.71,-7.7, -1.28,2.38,1.2, 76],
  testsite: [-8.8,2.58,8.7, -1.4,2.22,-4.7, 59],
};

// Run on the production site. Keep the simulation's first tick separate from
// first use of the weapon, then sample 600 completed frames with bots active.
async function measure({ map, view, graphics }) {
  const live = document.querySelector(".stage").blockzero;
  const r = live.theatre.renderer, gl = r.getContext();
  const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!gpu.includes("RTX 5050")) throw Error(gpu);
  const report = { map, graphics, gpu, linkWait: 0 };
  const now = () => performance.now();
  // Keep native resolution for both builds. The player uses this getter to
  // decide whether to run its adaptive scaler. Live input and bots still run.
  Object.defineProperty(live, "playing", { get: () => false });
  let links = 0, start, firstDraw, firstLinks, afterGrade;
  const compile = r.compile, reset = r.info.reset, render = r.render;
  const link = gl.linkProgram, info = gl.getProgramInfoLog;
  gl.linkProgram = function(program) { links++; return link.call(this,program); };
  gl.getProgramInfoLog = function(program) {
    const before = now(), result = info.call(this,program);
    if (firstDraw) report.linkWait += now() - before;
    return result;
  };
  r.compile = function(...args) { start ??= now(); return compile.apply(this,args); };
  r.info.reset = function() {
    if (start && !report.draw && !firstDraw) {
      firstDraw = now();
      report.prepare = firstDraw - start;
      firstLinks = links;
    }
    reset();
  };
  r.render = function(scene,camera) {
    const screen = r.getRenderTarget() === null;
    render.call(this,scene,camera);
    if (!screen) return;
    if (firstDraw) {
      report.draw = now() - firstDraw;
      report.drawLinks = links - firstLinks;
      firstDraw = 0;
    }
    afterGrade?.();
  };
  const large = map === "verdantnexus" || map === "neorebirth";
  await live.start({ map, mode: large ? "resurgence" : "tdm" });
  if (live.state !== "match" || live.theatre.world.id !== map) throw Error("Match did not start");
  const theatre = live.theatre, match = live.match, frame = live.frame, draw = theatre.render;
  const [x,y,z,tx,ty,tz,fov] = view;
  function place(camera) {
    camera.position.set(x,y,z);
    camera.lookAt(tx,ty,tz);
    camera.fov = fov;
  }
  theatre.render = (dt,options) => { options.place = place; draw(dt,options); };
  if (map === "verdantnexus") {
    const [car,heli,,,quadra,bike] = match.vehicles;
    Object.assign(car,{ x:-3.65,z:11,yaw:.17 });
    Object.assign(quadra,{ x:3.6,z:11,yaw:.42 });
    Object.assign(bike,{ x:0,z:9.5,yaw:.19 });
    Object.assign(heli,{ x:1,y:7.45,z:16.6,padY:0,yaw:.82,team:0 });
    heli.seats[0] = 0;
  }
  const step = match.step;
  match.step = function(...args) {
    const before = now(), value = step.apply(this,args);
    report.firstStep = now() - before;
    match.step = step;
    return value;
  };
  live.frame = () => frame(0);
  await theatre.map.details.start();
  await new Promise(resolve => setTimeout(resolve,950));
  report.actors = match.list.length;
  report.vehicles = match.vehicles.length;
  report.beams = theatre.fleet.beams.count;
  report.ship = !!theatre.map.group.getObjectByName("Thousand Sunny");
  report.rain = !!theatre.weather?.mesh.visible;
  const pixel = new Uint8Array(4);
  const finish = () => gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
  await new Promise(resolve => { afterGrade = () => { finish(); resolve(); }; });
  const fire = [{ type:"fire", id:0, weapon:"bx14", ox:x, oy:y, oz:z, rays:[{x:tx,y:ty,z:tz}] }];
  const times = [], calls = [], triangles = [], buffers = new Set();
  let tick = 0, shot, shotLinks, previous, steadyLinks;
  live.frame = () => {
    tick++;
    if (tick === 31 || (map === "neonquay" && tick > 31 && (tick-31)%23 === 0)) {
      if (tick === 31) { shot = now(); shotLinks = links; }
      theatre.react(fire);
    }
    frame(1/120);
  };
  await new Promise(resolve => {
    afterGrade = () => {
      finish();
      const time = now();
      if (tick === 31) { report.shot = time - shot; report.shotLinks = links - shotLinks; }
      if (tick === 120) { previous = time; steadyLinks = links; }
      if (tick > 120) {
        times.push(time - previous);
        previous = time;
        calls.push(r.info.render.calls);
        triangles.push(r.info.render.triangles);
        buffers.add(gl.drawingBufferWidth+"x"+gl.drawingBufferHeight);
      }
      if (times.length === 600) { afterGrade = null; resolve(); }
    };
  });
  const percentile = (values,p=.5) => values.sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
  if (gl.getError() || gl.isContextLost() || live.state !== "match") throw Error("Invalid run");
  const result = { ...report, p50:percentile(times), p95:percentile(times,.95), p99:percentile(times,.99),
    slow60:times.filter(v=>v>1000/60).length, slow120:times.filter(v=>v>1000/120).length,
    calls:percentile(calls), triangles:percentile(triangles), buffers:[...buffers],
    ...r.info.memory, programs:r.info.programs.length, steadyLinks:links-steadyLinks };
  // The Wave 23A budget is for the empty arena with parked vehicles. Keep
  // that check separate from the full match counts above. Start fresh so
  // the last combat frame cannot leave a grenade or moving vehicle in view.
  if (map === "froststation") {
    theatre.render=draw;
    live.frame=frame;
    await live.start({ map, mode:"tdm" });
    const parked=live.theatre;
    for (const actor of live.match.list) actor.alive=false;
    parked.attach(live.match,-1);
    live.frame = () => {
      parked.capture();
      parked.render(1/120,{mode:"play",place});
      parked.hands.scene.visible=false;
    };
    await parked.map.details.start();
    await new Promise(resolve=>{
      let frames=0;
      afterGrade=()=>{
        if (++frames===4) { result.parkedCalls=r.info.render.calls; afterGrade=null; resolve(); }
      };
    });
    if (gl.getError()) throw Error("Frost Station WebGL error");
  }
  return result;
}

const base = process.env.BZ_GPU_SITE;
test("production RTX 5050 at native 1080p", { skip: !base, timeout: 480000 }, async t => {
  const device = execFileSync("nvidia-smi",["--query-gpu=name,driver_version","--format=csv,noheader"],{encoding:"utf8"});
  assert.match(device,/RTX 5050/);
  const playwright = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const browser = await (playwright.default ?? playwright).chromium.launch({
    executablePath:process.env.CHROME_BIN,
    args:["--enable-gpu","--ignore-gpu-blocklist","--disable-software-rasterizer","--disable-frame-rate-limit",
      "--disable-gpu-vsync","--use-gl=angle","--use-angle=gl-egl"],
    env:{ ...process.env, __NV_PRIME_RENDER_OFFLOAD:"1", __GLX_VENDOR_LIBRARY_NAME:"nvidia",
      __EGL_VENDOR_LIBRARY_FILENAMES:"/usr/share/glvnd/egl_vendor.d/10_nvidia.json" },
  });
  t.after(()=>browser.close());
  t.diagnostic(device.trim()+" Chromium "+browser.version());
  const errors = [];
  for (const graphics of ["high","ultra"]) for (const [map,view] of Object.entries(views)) {
    const page = await browser.newPage({ viewport:{width:1920,height:1080}, deviceScaleFactor:1 });
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{ if (m.type()==="error" || /GL_INVALID|WebGL: INVALID/.test(m.text())) errors.push(m.text()); });
    page.on("response",r=>{ if (r.status()>=400) errors.push(r.url()); });
    page.on("requestfailed",request=>errors.push(request.url()));
    await page.addInitScript(graphics=>{
      let seed = 271;
      Math.random = () => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      localStorage.setItem("blockzero.profile.v1",JSON.stringify({ name:"Wave 27", stats:{matches:72},
        settings:{graphics,scale:1,aa:"smaa",motion:true,shadows:true,bloom:true,master:0} }));
    },graphics);
    await page.goto(new URL("?game=blockzero",base).href);
    await page.waitForFunction(()=>{
      const stage = document.querySelector(".stage");
      return stage?.dataset.live==="lobby" && !stage.dataset.hero;
    });
    const result = await page.evaluate(measure,{map,view,graphics});
    console.log(JSON.stringify(result));
    assert.deepEqual(errors,[]);
    assert.deepEqual(result.buffers,["1920x1080"]);
    if (!process.env.BZ_GPU_BASELINE) {
      assert.equal(result.shotLinks,0,"no new shader links on the first shot");
      assert.ok(result.p95 <= 1000/60,"95% of completed frames must fit a 60 Hz interval");
      if (map==="froststation") assert.ok(result.parkedCalls<=65,JSON.stringify(result));
    }
    assert.equal(result.rain,["verdantnexus","neorebirth","neonquay"].includes(map));
    if (map === "verdantnexus" || map === "neorebirth") {
      assert.ok(result.ship && result.beams > 0 && result.actors === 48);
      assert.equal(result.vehicles,map === "verdantnexus" ? 6 : 5);
    }
    await page.context().close();
  }
});

function pipeline(t, { graphics="high", parallel=true, ao=true, aa="smaa", grenade=false }={}) {
  const frames = new Map();
  let id = 0, sizes = 0;
  const globals = {
    window:{devicePixelRatio:3}, Image:class {},
    requestAnimationFrame(run) { frames.set(++id,run); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  };
  for (const [name,value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,name);
    globalThis[name] = value;
    t.after(()=>{ if (old) Object.defineProperty(globalThis,name,old); else delete globalThis[name]; });
  }
  const world = new THREE.Scene(), hands = new THREE.Scene(), effects = new THREE.Group();
  const flash = new THREE.PointLight(0xffffff,0);
  flash.name = "Muzzle flash";
  flash.visible = false;
  effects.add(flash);
  world.add(effects);
  const fog = world.fog = new THREE.Fog();
  const projectile = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),1);
  const colour = projectile.material;
  if (grenade) { projectile.castShadow=true; effects.add(projectile); }
  const camera = new THREE.PerspectiveCamera(65,16/9,.05,900), previous = {}, prepared = [];
  const renderer = {
    info:{reset(){},autoReset:true}, autoClear:true, capabilities:{maxSamples:4}, xr:{enabled:false},
    domElement:{clientWidth:1920,clientHeight:1080}, shadowMap:{enabled:true,autoUpdate:true,needsUpdate:false},
    getContext(){}, getDrawingBufferSize(v){ sizes++; return v.set(1920,1080); },
    current:previous, getRenderTarget(){ return this.current; }, setRenderTarget(to){ this.current=to; },
    extensions:{has:ext=>parallel && ext==="KHR_parallel_shader_compile"},
    compile(scene,eye,lights) {
      if (scene===projectile) {
        assert.equal(eye,camera);
        assert.equal(lights,world);
        assert.equal(flash.visible,true);
        assert.equal(world.fog,null);
        prepared.push([this.current,projectile.material]);
        return;
      }
      const mesh = scene.children[0];
      assert.equal(mesh.geometry.attributes.position.count,3);
      assert.equal(mesh.geometry.attributes.normal,undefined);
      prepared.push([this.current,...[mesh.material].flat()]);
    },
    clear(){}, clearDepth(){}, render(){},
  };
  const post = createPost({renderer,camera,scenes:{world,hands,handsCamera:camera},high:true,
    settings:{graphics,aa,bloom:true},lighting:ao ? lighting : undefined});

  return {post,renderer,world,hands,flash,frames,prepared,previous,sizes:()=>sizes,projectile,colour,fog};
}

test("preparing instanced grenade shadows leaves world fog, flash and colour material intact",t=>{
  const {post,world,flash,prepared,projectile,colour,fog}=pipeline(t,{grenade:true});
  const [target,depth]=prepared[1];
  assert.equal(target,post.target);
  assert.ok(depth.isMeshDepthMaterial);
  assert.equal(depth.side,THREE.BackSide);
  assert.equal(projectile.material,colour);
  assert.equal(world.fog,fog);
  assert.equal(flash.visible,false);
  let freed=0;
  depth.addEventListener("dispose",()=>freed++);
  post.dispose();
  assert.equal(freed,1);
});

test("parallel preparation covers every active fullscreen material with the actual output colour space", t=>{
  const {post,renderer,world,hands,prepared,previous} = pipeline(t);
  assert.equal(renderer.current,previous);
  const [[hdr,...passes],[screen,grade]] = prepared;
  assert.equal(hdr,post.target);
  assert.equal(screen,null);
  assert.equal(passes.length,9); // 4 AO, 2 bloom, 3 SMAA
  assert.equal(grade.uniforms,post.uniforms);
  const used = new Set(), disposed = new Set();
  for (const material of [...passes,grade]) material.addEventListener("dispose",()=>disposed.add(material));
  let count=0;
  renderer.render = scene=>{
    if (scene===hands || scene===world) return;
    const material = scene.material ?? scene.children[0].material;
    if (material===grade) assert.equal(renderer.current,null);
    else assert.ok(renderer.current);
    used.add(material);
    count++;
  };
  post();
  assert.equal(count,15); // no second 1080p AO copy
  assert.deepEqual(used,new Set([...passes,grade]));
  post.dispose();
  assert.deepEqual(disposed,used);
});

test("unready effects defer reflection, disposal cancels pending work, and the flash keeps its light slot", t=>{
  const {post,renderer,world,flash,frames} = pipeline(t,{ao:false,aa:"off"});
  const rain = new THREE.Mesh();
  rain.name="City rain";
  rain.visible=false;
  world.add(rain);
  let ready=false, reflected=0, draws=0;
  const program={program:{},isReady:()=>ready,getUniforms(){ assert.ok(ready); reflected++; }};
  renderer.properties={get:()=>({programs:new Map([["rain",program]])})};
  renderer.render=scene=>{
    if (scene!==world) return;
    draws++;
    assert.equal(flash.visible,true);
    assert.equal(flash.intensity,draws===1 ? 0 : 23);
  };
  function advance() {
    const [[id,run]] = frames;
    frames.delete(id);
    run();
  }
  post.warming=true;
  post(); advance();
  assert.deepEqual([draws,reflected,frames.size],[0,0,1]);
  ready=true; advance();
  assert.deepEqual([reflected,frames.size],[1,0]);
  post.warming=false;
  post(); assert.equal(flash.visible,false);
  flash.intensity=23; flash.visible=true;
  post(); assert.equal(flash.visible,true);
  flash.intensity=0; flash.visible=false;
  renderer.render=()=>{throw Error("draw failed");};
  assert.throws(()=>post(),/draw failed/);
  assert.equal(flash.visible,false);
  post.warming=true;
  post.dispose();
  assert.equal(frames.size,0);
});

for (const graphics of ["high","ultra"]) test(graphics+" reuses all bloom storage and preserves native scale without parallel compilation", t=>{
  const {post,renderer,prepared,sizes} = pipeline(t,{graphics,parallel:false,ao:false,aa:"off"});
  t.after(()=>post.dispose());
  assert.deepEqual(prepared,[]);
  assert.equal(post.minFrameTime,1/120);
  assert.equal(post.pixelRatio(1,1),graphics==="high" ? 1.5 : 2);
  window.devicePixelRatio=1;
  assert.equal(post.pixelRatio(.95,.8),.95*.8);
  const targets=[], spacing=[];
  let n=0;
  renderer.render=scene=>{
    const filter=scene.children?.[0]?.material?.uniforms.px;
    if (!filter) return;
    if (n<7) { targets.push(renderer.current); spacing.push(filter.value); }
    else {
      assert.equal(renderer.current,targets[n%7]);
      assert.equal(filter.value,spacing[n%7]);
    }
    n++;
  };
  const reads=sizes();
  for (let i=0;i<500;i++) { post(); assert.equal(post.pixelRatio(1,1),1); }
  assert.equal(n,3500);
  assert.equal(sizes(),reads);
  assert.equal(post.levels,4);
  assert.deepEqual(targets.map(v=>v.width),[960,480,240,120,240,480,960]);
  assert.equal(post.uniforms.uBloom.value,.19);
});

test("cascades sleep only in a still scene and refresh on movement, stream changes, projection or caster removal", t=>{
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(70,16/9,.05,900);
  const group=new THREE.Group(), sun=new THREE.DirectionalLight();
  sun.castShadow=true;
  scene.add(group); group.add(sun);
  const detail=lighting.detailLighting(scene,camera,{group,sun,sunDir:new THREE.Vector3(1,2,1).normalize()},false);
  t.after(()=>detail.dispose());
  const lights=group.children.filter(c=>c.isDirectionalLight && c!==sun);
  assert.equal(lights.length,2);
  function frame(update) {
    camera.updateMatrixWorld();
    detail.update();
    for (const {shadow} of lights) {
      assert.equal(shadow.autoUpdate,false);
      assert.equal(shadow.needsUpdate,update);
      shadow.needsUpdate=false;
    }
  }
  frame(true); frame(true); frame(false);
  const grenade=new THREE.Mesh();
  grenade.castShadow=true;
  scene.add(grenade);
  frame(true); frame(true);
  grenade.visible=false;
  frame(true); frame(false);
  sun.shadow.needsUpdate=true;
  frame(true); frame(false);
  camera.position.z+=.0001;
  frame(true);
  camera.fov=60; camera.updateProjectionMatrix(); frame(true);
  camera.layers.enable(1); frame(true);
});

test("the four hardware captures retain the full native buffer",()=>{
  for (const name of ["verdantnexus","neonquay-rain","spiredistrict-sunset","froststation"]) {
    const image=new URL("../docs/performance/blockzero-wave27a/"+name+"-gpu-high.webp",import.meta.url);
    assert.deepEqual(webp(readFileSync(image)),[1920,1080],name);
  }
});
