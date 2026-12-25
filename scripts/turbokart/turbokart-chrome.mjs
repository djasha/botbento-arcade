// Launch the game directly, using intercepted local files only.
import { picker } from "../../src/coop-picker.js";
import { coopConfig } from "../../src/coop.js";
import { meta } from "../../src/games/turbokart/meta.js";
import { CUP_KEY } from "../../src/games/turbokart/cup.js";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, existsSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const three = resolve(dirname(require.resolve("three")), "..");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = process.env.CAPTURE_DIR || resolve(root, "scripts/turbokart/test-results");
mkdirSync(out, { recursive: true });
const intel = "/usr/share/vulkan/icd.d/intel_icd.json";
const env = { ...process.env };
if (existsSync(intel)) {
  env.VK_ICD_FILENAMES = env.VK_DRIVER_FILES = intel;
  env.__EGL_VENDOR_LIBRARY_FILENAMES = "/usr/share/glvnd/egl_vendor.d/50_mesa.json";
  env.__GLX_VENDOR_LIBRARY_NAME = "mesa";
}
delete env.DISPLAY;
const args = process.env.SOFTWARE
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  : [
      "--enable-gpu",
      "--disable-frame-rate-limit",
      "--disable-gpu-vsync",
      "--enable-webgl-developer-extensions",
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      "--use-angle=vulkan",
      "--enable-features=Vulkan",
    ];
const browser = await chromium.launch({ env, headless: true, executablePath: process.env.CHROMIUM, args });
const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/play.css">
<div class="stage"><div id="overlay"></div></div>
<template id="menu"><div class="launch"><div><div class="eyeline">Standard</div>
<h1>${meta.title}</h1><p>${meta.objective}</p>${picker(coopConfig(meta))}</div>
<div class="launch-menu"><div class="launch-actions"><button class="button bright">Play solo</button></div>
<div class="race-links"><button>2P Split-Screen</button><button>Race Online 2P</button></div>
<div class="coop-seats"><span>P1 · Keys</span><span>P2 · Keys</span></div></div></div></template>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as T from "three";
import {GLTFExporter} from "three/addons/exporters/GLTFExporter.js";
import {BEAT} from "/game/sim.js";
import {createGame,prepare,createAsset} from "/game/index.js";
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance"});
const shell=document.querySelector(".stage"), overlay=document.querySelector("#overlay");
renderer.domElement.id="world";
shell.prepend(renderer.domElement);
function ready(){
  shell.dataset.mode="ready";
  overlay.hidden=false;
  overlay.replaceChildren(document.querySelector("#menu").content.cloneNode(true));
  for(const choice of overlay.querySelectorAll('[data-field="stage"] button')){
    choice.setAttribute("aria-pressed",String(choice.dataset.choice===game.inspect().stageId));
    choice.onclick=()=>window.selected=choice.dataset.choice;
  }
}
function finish({title,score,detail}){
  shell.dataset.mode="ended";
  overlay.hidden=false;
  overlay.innerHTML='<div class="result"><div class="kicker">Turbo Bento Kart · Standard</div><h2>'+title+
    '</h2><strong>'+score+'</strong><div class="best">Local Co-Op</div><p>'+detail+
    '</p><div class="actions"><button class="button bright">Play again</button><button id="modes" class="button glass">Menu</button></div></div>';
  overlay.querySelector("#modes").onclick=ready;
}
renderer.info.autoReset=false;
const gl=renderer.getContext();
window.device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,16/9,.08,900);
let draw,game,lateUploads;
const initTexture=renderer.initTexture.bind(renderer);
renderer.initTexture=(texture)=>{
  initTexture(texture);
  // Static art, including the HUD sheet, must stay resident for the race.
  // BatchedMesh matrix and visibility data are dynamic by design.
  texture.onUpdate=()=>{lateUploads++;};
};
await prepare();
window.gallerySize=(await new GLTFExporter().parseAsync(createAsset(),{binary:true})).byteLength;
window.setup=(stageId,coopMode="local2p",localSlot=0)=>{
  game?.dispose();
  lateUploads=0;
  window.peakDraws=0;
  const stage={setDraw:fn=>draw=fn};
  game=createGame({scene,camera,renderer,stage,finish,seed:845,options:{stageId,coopMode,localSlot,audible:()=>false}});
  ready();
  // A cold pair of road maps used to stall the first bend for over 100 ms.
  // Check uploads directly so slower hardware can run this test too.
  scene.traverse(({material})=>{
    if(!material)return;
    if(material.normalMap && !material.map?.image)throw Error("Missing track texture");
    for(const map of [material.map,material.normalMap,material.uniforms?.panorama?.value]){
      if(!map)continue;
      if(!map.image)throw Error("Missing track texture");
      map.onUpdate=()=>{lateUploads++;};
    }
  });
};
window.inspect=()=>game.inspect();
window.beat=BEAT;
window.frame=(n,state="play",alpha=1,dt=1/60)=>{
  if(state==="play" && shell.dataset.mode==="ready"){
    shell.dataset.mode="play";
    overlay.replaceChildren();
    overlay.hidden=true;
  }
  const w=innerWidth,h=innerHeight;
  if(renderer.domElement.width!==w || renderer.domElement.height!==h) renderer.setSize(w,h);
  camera.aspect=w/h;
  for(let i=0;i<n;i++)game.update(1/60,game.botPolicy(0),game.botPolicy(1));
  renderer.info.reset();
  game.render(dt,state,alpha);
  draw();
  if(state==="play")window.peakDraws=Math.max(window.peakDraws,renderer.info.render.calls);
  if(lateUploads) throw Error("Late texture uploads: "+lateUploads);
  if(renderer.getScissorTest() || !renderer.autoClear) throw Error("Leaked viewport state");
  return renderer.info.render;
};
window.bench=async count=>{
  const raf=()=>new Promise(requestAnimationFrame);
  const timer=gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const queries=timer ? Array.from({length:count},()=>gl.createQuery()) : [];
  // Bound the queue to one in-flight frame. An unlimited headless compositor
  // otherwise reports CPU submission rate and stalls when the queue fills.
  const pixel=new Uint8Array(4);
  function completeFrame(){
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    return raf();
  }
  // One authoritative tick per two rendered frames.
  const render=i=>window.frame(i%2,"play",i%2 ? .5 : 1,1/120);
  for(let i=0;i<60;i++){render(i);await completeFrame();}
  if(timer)gl.getParameter(timer.GPU_DISJOINT_EXT);
  const times=[],calls=[],gpu=[],triangles=[];
  const programs=renderer.info.programs.length;
  const {textures,geometries}=renderer.info.memory;
  await raf();
  let t=performance.now(),start=t;
  for(let i=0;i<count;i++){
    if(timer)gl.beginQuery(timer.TIME_ELAPSED_EXT,queries[i]);
    const stats=render(i);
    if(timer)gl.endQuery(timer.TIME_ELAPSED_EXT);
    calls.push(stats.calls);
    triangles.push(stats.triangles);
    await completeFrame();
    const now=performance.now();
    times.push(now-t);t=now;
  }
  if(timer){
    while(!gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE))await raf();
    if(gl.getParameter(timer.GPU_DISJOINT_EXT))throw Error("Disjoint GPU timer");
    for(const q of queries){
      gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
      gl.deleteQuery(q);
    }
  }
  const err=gl.getError();if(err!==gl.NO_ERROR)throw Error("WebGL error "+err);
  function summary(a){
    a.sort((a,b)=>a-b);
    const p=f=>+a[Math.ceil(a.length*f)-1].toFixed(3);
    return {median:p(.5),p95:p(.95),max:p(1)};
  }
  const growth={textures:renderer.info.memory.textures-textures,geometries:renderer.info.memory.geometries-geometries,
    programs:renderer.info.programs.length-programs};
  const overBudget=times.filter(ms=>ms>=8.3).length;
  return {count,lateUploads,growth,overBudget,fps:+(count*1000/(t-start)).toFixed(1),frameMs:summary(times),
    gpuMs:timer?summary(gpu):null,calls:summary(calls),triangles:summary(triangles)};
};
</script>`;
const errors = [];
try {
  const session = await browser.newBrowserCDPSession();
  const { gpu } = await session.send("SystemInfo.getInfo");
  console.log({ chromium: browser.version(), compositor: gpu.featureStatus.gpu_compositing, webgl: gpu.featureStatus.webgl });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error" || /WebGL.*INVALID/.test(m.text())) {
      errors.push(m.text());
      console.error(m.text());
    }
  });
  page.on("response", (r) => {
    if (!r.ok()) errors.push(r.status() + " " + r.url());
  });
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/style.css" || path === "/play.css") return route.fulfill({ path: root + "/src" + path });
    if (path === "/") return route.fulfill({ body: html, contentType: "text/html" });
    for (const [prefix, folder] of [
      ["/game/", root + "/src/games/turbokart"],
      ["/three/", three],
      ["/turbokart/", root + "/public/turbokart"],
    ])
      if (path.startsWith(prefix)) return route.fulfill({ path: folder + "/" + path.slice(prefix.length) });
    return route.fulfill({ status: 404 });
  });
  await page.goto("http://localhost/");
  await page.waitForFunction(() => window.setup !== undefined);
  const info = await page.evaluate(() => ({ device: window.device, galleryBytes: window.gallerySize }));
  console.log(info);
  if (!process.env.SOFTWARE && (!/Intel.*Vulkan/i.test(info.device) || /SwiftShader|llvmpipe/i.test(info.device)))
    throw Error("Hardware Vulkan unavailable");
  const shot = async (name, n, state = "play") => {
    await page.evaluate(([n, state]) => window.frame(n, state), [n, state]);
    await page.screenshot({ path: out + "/" + name + ".png" });
  };
  for (const track of ["coral-boardwalk", "lantern-skyway", "sugar-volcano"]) {
    await page.evaluate((id) => window.setup(id), track);
    await shot(track + "-ready", 0, "ready");
    if (await page.locator(".launch .tk-cup").count() !== 1) throw Error("Missing ready banner");
    const beat = await page.evaluate(() => window.beat);
    await shot(track + "-three", 0);
    if (await page.locator(".tk-cup").count()) throw Error("Cup visible during play");
    await shot(track + "-grid", beat);
    await shot(track + "-one", beat);
    await shot(track + "-go", beat);
    const grid = await page.evaluate(() => window.inspect());
    if (!grid.karts.slice(0, 2).every(k => k.rocket && k.boost && k.d === -3))
      throw Error("Both pilots must launch on GO");
    await shot(track + "-rocket", 15);
    await shot(track + "-pack", 52);
    await page.evaluate(() => {
      window.frame(65);
      for (let i = 0; i < 11; i++) window.frame(1);
    });
    await shot(track + "-split", 1);
    console.log(track, await page.evaluate((n) => window.bench(n), Number(process.env.FRAMES) || 300));
    await shot(track + "-turn", 85);
    // Exercise the jumps, item effects, both lap toasts and finish without
    // changing the measured section or touching any simulation state.
    for (const lap of [2, 3]) {
      await page.evaluate((lap) => {
        for (let i = 0; i < 320; i++) {
          if (window.inspect().karts[0].lap >= lap) return;
          window.frame(8);
        }
        throw Error("No lap split");
      }, lap);
      await shot(track + "-lap" + lap, 12);
    }
    const peak = await page.evaluate(() => {
      for (let i = 0; i < 350 && !window.inspect().ended; i++) window.frame(8);
      if (!window.inspect().ended) throw Error("Race did not finish");
      return window.peakDraws;
    });
    console.log(track, "sampled race peak", peak);
    if (peak > 34) errors.push(track + " exceeded 34 draws");
    await shot(track + "-podium", 0, "ended");
    await page.evaluate(() => window.frame(0, "ended", 1, 4.5));
    await shot(track + "-winners", 0, "ended");
    const result = page.locator(".result .tk-cup");
    if (await result.locator("li").count() !== 4) throw Error("Missing team standings");
    if (track === "sugar-volcano") {
      const save = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), CUP_KEY);
      if (save.trophies.standard !== "Gold" || Object.keys(save.laps).length !== 3 ||
          await result.locator(".tk-win svg").count() !== 1) throw Error("Missing trophy or lap records");
      console.log("Grand Prix", save);
    } else {
      const next = track === "coral-boardwalk" ? "lantern-skyway" : "sugar-volcano";
      await result.locator("button").click();
      if (await page.evaluate(() => window.selected) !== next) throw Error("Wrong next stage");
    }
  }
  await page.evaluate(() => window.setup("sugar-volcano"));
  await page.setViewportSize({ width: 720, height: 1080 });
  await shot("portrait", 245);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.setup("coral-boardwalk", "online2p", 1));
  await shot("online-p2", 207);
  await page.evaluate(() => window.setup("lantern-skyway", "online2p", 0));
  await shot("lantern-blossoms", await page.evaluate(() => 3 * window.beat + 15));
  await page.evaluate(() => window.setup("coral-boardwalk", "online2p", 0));
  await shot("coral-palms", 125);
  if (errors.length) throw Error(errors.join("\n"));
  console.log("No console or WebGL errors");
} finally {
  await browser.close();
}
