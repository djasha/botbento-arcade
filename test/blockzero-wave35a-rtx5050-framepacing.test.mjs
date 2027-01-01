import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { loadavg } from "node:os";
import * as THREE from "three";
import { createPost } from "../src/games/blockzero/post.js";
import { webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave35a/",import.meta.url);
test("the three RTX Ultra proofs retain the native drawing buffer",()=>{
  for (const name of ["verdantnexus","spiredistrict","neonquay"]) {
    const file = new URL("rtx5050-"+name+"-ultra.webp",gallery);
    assert.deepEqual(webp(readFileSync(file)),[1920,1080],name);
  }
});

function browserGlobals(t) {
  for (const [key,value] of Object.entries({window:{devicePixelRatio:1},Image:class {}})) {
    const saved = Object.getOwnPropertyDescriptor(globalThis,key);
    globalThis[key] = value;
    t.after(()=>{ if (saved) Object.defineProperty(globalThis,key,saved); else delete globalThis[key]; });
  }
}

function pipeline({graphics="high",float=true,parallel=true,shadows=true}={}) {
  const world = new THREE.Scene(), effects = new THREE.Group(), camera = new THREE.PerspectiveCamera();
  const flash = new THREE.PointLight(0xffffff,0);
  flash.name = "Muzzle flash";
  flash.visible = false;
  const fog = world.fog = new THREE.Fog();
  world.add(effects);
  const casing = new THREE.MeshStandardMaterial(), geometry = new THREE.BoxGeometry();
  const rounds = Array.from({length:4},()=>{
    const mesh = new THREE.InstancedMesh(geometry,casing,16);
    mesh.visible = false;
    mesh.castShadow = true;
    return mesh;
  });
  const beacon = new THREE.InstancedMesh(geometry,casing,1);
  const other = new THREE.InstancedMesh(geometry,casing,1);
  other.castShadow = true;
  const owned = other.customDepthMaterial = new THREE.MeshDepthMaterial();
  effects.add(beacon,other,...rounds,flash);
  const depths = [], targets = new Map(), settings = { graphics,aa:"smaa",bloom:true };
  const renderer = {
    info:{autoReset:true,reset(){}}, shadowMap:{enabled:shadows}, xr:{enabled:false},
    domElement:{clientWidth:1920,clientHeight:1080}, getContext(){},
    getDrawingBufferSize(v){return v.set(1920,1080);},
    extensions:{has:name=>name==="EXT_color_buffer_float" ? float : name==="KHR_parallel_shader_compile" && parallel},
    current:null, getRenderTarget(){return this.current;},
    setRenderTarget(target){
      this.current = target;
      if (target?.texture.name) targets.set(target.texture.name,target);
    },
    compile(object,eye,lights){
      if (!object.isInstancedMesh) return;
      assert.equal(eye,camera);
      assert.equal(lights,world);
      assert.equal(flash.visible,true);
      assert.equal(world.fog,null);
      depths.push(object.material);
    },
    render(){},clear(){},
  };
  const post = createPost({renderer,camera,high:true,settings,scenes:{world,hands:{visible:false},handsCamera:camera}});
  assert.equal(world.fog,fog);
  assert.equal(flash.visible,false);
  assert.equal(other.customDepthMaterial,owned);
  assert.equal(beacon.customDepthMaterial,undefined);
  for (const mesh of rounds) assert.equal(mesh.material,casing);
  return {post,settings,rounds,depths,targets};
}

test("all four projectile batches reuse the one warmed shadow material and release only their own binding",t=>{
  browserGlobals(t);
  const {post,rounds,depths} = pipeline();
  assert.equal(depths.length,1);
  const [depth] = depths;
  assert.ok(depth.isMeshDepthMaterial);
  assert.equal(depth.side,THREE.BackSide);
  for (const mesh of rounds) assert.equal(mesh.customDepthMaterial,depth);
  const replacement = rounds[0].customDepthMaterial = new THREE.MeshDepthMaterial();
  let freed = 0;
  depth.addEventListener("dispose",()=>freed++);
  post.dispose();
  assert.equal(freed,1);
  assert.equal(rounds[0].customDepthMaterial,replacement);
  for (const mesh of rounds.slice(1)) assert.equal(mesh.customDepthMaterial,undefined);
});

test("no shadow override without parallel preparation or without shadows",t=>{
  browserGlobals(t);
  for (const options of [{parallel:false},{shadows:false}]) {
    const {post,rounds,depths} = pipeline(options);
    assert.deepEqual(depths,[]);
    for (const mesh of rounds) assert.equal(mesh.customDepthMaterial,undefined);
    post.dispose();
  }
});

for (const graphics of ["high","ultra"]) test(graphics+" keeps SMAA precision, four bloom levels and stable native targets",t=>{
  browserGlobals(t);
  for (const float of [true,false]) {
    const {post,settings,targets} = pipeline({graphics,float});
    post();
    const edges = targets.get("SMAAPass.edges"), weights = targets.get("SMAAPass.weights");
    assert.equal(edges.texture.format,float ? THREE.RGFormat : THREE.RGBAFormat);
    assert.equal(weights.texture.format,THREE.RGBAFormat);
    let freed = 0;
    for (const target of [edges,weights]) {
      assert.deepEqual([target.width,target.height],[1920,1080]);
      assert.equal(target.texture.type,THREE.HalfFloatType);
      assert.equal(target.texture.minFilter,THREE.LinearFilter);
      assert.equal(target.texture.magFilter,THREE.LinearFilter);
      target.addEventListener("dispose",()=>freed++);
    }
    for (let i=0;i<120;i++) post();
    assert.equal(post.pixelRatio(1,1),1);
    assert.equal(post.minFrameTime,1/120);
    assert.equal(post.levels,4);
    assert.equal(post.uniforms.uBloom.value,.19);
    assert.equal(targets.get("SMAAPass.edges"),edges);
    assert.equal(targets.get("SMAAPass.weights"),weights);
    assert.equal(freed,0);
    settings.aa = "off";
    post.configure();
    assert.equal(freed,2);
    post.dispose();
    assert.equal(freed,2);
  }
});

const views = {
  verdantnexus: [-3.8,1.26,-2, 0,2.9,12, 50],
  neonquay: [-17.84,1.57,2.49, -4.16,4.26,-2.06, 62],
  froststation: [2,1.71,-7.7, -1.28,2.38,1.2, 76],
  spiredistrict: [.16,1.52,18.51, -2,4.4,-4, 65],
};

// Keep the same renderer and context for all twelve mounts. Observe the first
// compile after teardown and the last graded frame after detail streaming.
async function mount({ map, view }) {
  const live = document.querySelector(".stage").blockzero;
  const r = live.theatre.renderer, gl = r.getContext();
  const counters = () => [r.info.memory.geometries, r.info.memory.textures, r.info.programs.length];
  const { compile, render } = r, frame = live.frame;
  let loading;
  r.compile = function(...args) {
    loading ??= counters();
    return compile.apply(this,args);
  };
  try {
    await live.start({ map, mode:"tdm" });
    const theatre = live.theatre;
    if (live.state !== "match" || theatre.world.id !== map || r !== theatre.renderer || gl !== r.getContext())
      throw Error("Unexpected map or context on " + map);
    for (const actor of live.match.list) actor.alive = false;
    theatre.attach(live.match,-1);
    const [x,y,z,tx,ty,tz,fov] = view;
    function place(camera) {
      camera.position.set(x,y,z);
      camera.lookAt(tx,ty,tz);
      camera.fov = fov;
    }
    live.frame = () => {
      theatre.capture();
      theatre.render(1/120,{mode:"play",place});
      theatre.hands.scene.visible = false;
    };
    await theatre.map.details.start();
    await new Promise(resolve => setTimeout(resolve,950));
    const pixel = new Uint8Array(4);
    await new Promise(resolve => {
      let count = 0;
      r.render = function(...args) {
        render.apply(this,args);
        if (r.getRenderTarget() !== null) return;
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if (++count === 120) resolve();
      };
    });
    if (gl.getError() || gl.isContextLost()) throw Error("WebGL failure on " + map);
    return { loading, mounted:counters(), calls:r.info.render.calls, triangles:r.info.render.triangles,
      size:[gl.drawingBufferWidth, gl.drawingBufferHeight] };
  } finally {
    r.compile = compile;
    r.render = render;
    live.frame = frame;
  }
}

const site = process.env.BZ_RESIDENCY_SITE;
test("RTX 5050 High releases every previous arena and stabilizes after a full return", {
  skip: !site, timeout: 300000,
}, async t => {
  const device = execFileSync("nvidia-smi",["--query-gpu=name,driver_version","--format=csv,noheader"],{encoding:"utf8"});
  assert.match(device,/RTX 5050/);
  const { chromium } = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_BIN,
    args:["--enable-gpu","--ignore-gpu-blocklist","--disable-software-rasterizer","--disable-frame-rate-limit",
      "--disable-gpu-vsync","--use-gl=angle","--use-angle=gl-egl"],
    env:{ ...process.env, __NV_PRIME_RENDER_OFFLOAD:"1", __GLX_VENDOR_LIBRARY_NAME:"nvidia",
      __EGL_VENDOR_LIBRARY_FILENAMES:"/usr/share/glvnd/egl_vendor.d/10_nvidia.json" },
  });
  t.after(()=>browser.close());
  const page = await browser.newPage({ viewport:{width:1920,height:1080}, deviceScaleFactor:1 });
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{
    if (m.type()==="error" || /GL_INVALID|WebGL: INVALID|CONTEXT_LOST_WEBGL/.test(m.text())) errors.push(m.text());
  });
  page.on("response",r=>{ if (r.status()>=400) errors.push(r.url()); });
  page.on("requestfailed",r=>errors.push(r.url()));
  await page.addInitScript(()=>{
    let seed = 271;
    Math.random = () => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    localStorage.setItem("blockzero.profile.v1",JSON.stringify({name:"Wave 27",stats:{matches:72},
      settings:{graphics:"high",scale:1,aa:"smaa",motion:true,shadows:true,bloom:true,master:0}}));
  });
  await page.goto(new URL("?game=blockzero",site).href);
  await page.waitForFunction(()=>{
    const stage = document.querySelector(".stage");
    return stage?.dataset.live==="lobby" && !stage.dataset.hero;
  });
  const gpu = await page.evaluate(()=>{
    const live = document.querySelector(".stage").blockzero, gl = live.theatre.renderer.getContext();
    Object.defineProperty(live,"playing",{get:()=>false});
    if (!(gl instanceof WebGL2RenderingContext)) throw Error("Expected WebGL2");
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  });
  assert.match(gpu,/RTX 5050/);
  t.diagnostic(device.trim()+" Chromium "+browser.version()+" "+gpu);
  const warmed = new Map();
  for (let pass=1; pass<=3; pass++) for (const [map,view] of Object.entries(views)) {
    const load = loadavg();
    const row = await page.evaluate(mount,{map,view});
    t.diagnostic(JSON.stringify({pass,map,load,...row}));
    assert.deepEqual(errors,[]);
    assert.deepEqual(row.size,[1920,1080]);
    assert.ok(row.calls>0 && row.triangles>0 && row.mounted.every(n=>n>0));
    assert.ok(row.loading?.every((n,i)=>n>0 && n<row.mounted[i]),map+" resource counts at first compile");
    if (map==="froststation") assert.ok(row.calls<=65);
    if (pass===2) warmed.set(map,row);
    if (pass===3) {
      assert.deepEqual(row.loading,warmed.get(map).loading,map+" loading");
      assert.deepEqual(row.mounted,warmed.get(map).mounted,map+" mounted");
    }
  }
});
