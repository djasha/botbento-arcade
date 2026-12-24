// Launch the game directly, using intercepted local files only.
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
if (existsSync(intel) && !env.VK_DRIVER_FILES) env.VK_DRIVER_FILES = intel;
delete env.DISPLAY;
const args = process.env.SOFTWARE
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  : [
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      "--use-angle=vulkan",
      "--enable-features=Vulkan",
      "--disable-vulkan-surface",
    ];
const browser = await chromium.launch({ env, headless: true, executablePath: process.env.CHROMIUM, args });
const html = `<!doctype html><style>body{margin:0}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as T from "three";
import {GLTFExporter} from "three/addons/exporters/GLTFExporter.js";
import {createGame,prepare,createAsset} from "/game/index.js";
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance",preserveDrawingBuffer:true});
document.body.appendChild(renderer.domElement);
renderer.info.autoReset=false;
const gl=renderer.getContext();
window.device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,16/9,.08,900);
let draw,game;
await prepare();
window.gallerySize=(await new GLTFExporter().parseAsync(createAsset(),{binary:true})).byteLength;
window.setup=(stageId,coopMode="local2p",localSlot=0)=>{
  game?.dispose();
  const stage={setDraw:fn=>draw=fn};
  game=createGame({scene,camera,renderer,stage,seed:845,options:{stageId,coopMode,localSlot,audible:()=>false}});
  // A cold pair of road maps used to stall the first bend for over 100 ms.
  // Check uploads directly so slower hardware can run this test too.
  scene.traverse(({material})=>{
    if(!material?.normalMap)return;
    for(const map of [material.map,material.normalMap]){
      if(!map?.image)throw Error("Missing track texture");
      map.onUpdate=()=>{throw Error("Late texture upload: "+map.image.src)};
    }
  });
};
window.frame=(n,ready=false)=>{
  const w=innerWidth,h=innerHeight;
  if(renderer.domElement.width!==w || renderer.domElement.height!==h) renderer.setSize(w,h);
  camera.aspect=w/h;
  for(let i=0;i<n;i++)game.update(1/60,game.botPolicy(0),game.botPolicy(1));
  renderer.info.reset();
  game.render(1/60,ready?"ready":"play",1);
  draw();
  const err=gl.getError(); if(err!==gl.NO_ERROR || renderer.getScissorTest() || !renderer.autoClear) throw Error("WebGL error "+err+", scissor "+renderer.getScissorTest()+", autoClear "+renderer.autoClear);
  return {...renderer.info.render};
};
window.bench=async count=>{
  const raf=()=>new Promise(requestAnimationFrame);
  for(let i=0;i<20;i++){await raf();window.frame(1);}
  const times=[];
  let t=await raf(),start=t,stats;
  for(let i=0;i<count;i++){
    const now=await raf();stats=window.frame(1);
    times.push(now-t);t=now;
  }
  return {fps:(count*1000/(t-start)).toFixed(1),p95ms:times.sort((a,b)=>a-b)[Math.floor(count*.95)].toFixed(1),maxMs:times.at(-1).toFixed(1),stats};
};
</script>`;
const errors = [];
try {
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
  console.log(await page.evaluate(() => ({ device: window.device, galleryBytes: window.gallerySize })));
  const shot = async (name, n, ready = false) => {
    await page.evaluate(([n, ready]) => window.frame(n, ready), [n, ready]);
    await page.screenshot({ path: out + "/" + name + ".png" });
  };
  for (const track of ["coral-boardwalk", "lantern-skyway", "sugar-volcano"]) {
    await page.evaluate((id) => window.setup(id), track);
    await shot(track + "-ready", 0, true);
    await shot(track + "-grid", 67);
    await shot(track + "-split", 77);
    console.log(track, await page.evaluate((n) => window.bench(n), Number(process.env.FRAMES) || 300));
    await shot(track + "-turn", 85);
  }
  await page.setViewportSize({ width: 720, height: 1080 });
  await shot("portrait", 25);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.setup("coral-boardwalk", "online2p", 1));
  await shot("online-p2", 207);
  if (errors.length) throw Error(errors.join("\n"));
  console.log("No console or WebGL errors");
} finally {
  await browser.close();
}
