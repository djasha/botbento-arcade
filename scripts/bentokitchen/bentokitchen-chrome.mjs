// Vite in memory, with all browser requests fulfilled from this checkout.
import { build } from "vite";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  const cli = realpathSync(execFileSync("which", ["playwright"], { encoding: "utf8" }).trim());
  ({ chromium } = createRequire(cli)("playwright"));
}
const output = resolve("scripts/bentokitchen/qa.local");
mkdirSync(output, { recursive: true });
const entry = `
import * as T from "three";
import {createGame,prepare} from "/src/games/bentokitchen/index.js";
import {art} from "/src/games/bentokitchen/assets.js";
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
document.body.appendChild(renderer.domElement);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const gl=renderer.getContext();
let game,scene,camera;
window.setup=async(stageId)=>{
  await prepare();
  if(!art()?.chef.getObjectByName("Head"))throw Error("Missing baked chef");
  if(game){
    game.dispose();
    if(document.querySelectorAll("canvas").length!==1)throw Error("Leaked HUD");
  }
  scene=new T.Scene();camera=new T.PerspectiveCamera(50,innerWidth/innerHeight,.08,1800);
  renderer.setSize(innerWidth,innerHeight);
  game=createGame({scene,camera,renderer,quality:"high",options:{stageId,coopMode:"local2p"},seed:42});
  game.render(.016,"ready");renderer.render(scene,camera);
  return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
};
window.play=async(frames)=>{
  for(let j=0;j<273;j++)game.update(1/60,game.botPolicy(0),game.botPolicy(1));
  const timings=[],intervals=[];let previous;
  for(let i=0;i<frames+3;i++){
    await new Promise(requestAnimationFrame);
    const start=performance.now();
    game.update(1/60,game.botPolicy(0),game.botPolicy(1));
    game.render(1/60,"play",.5);renderer.render(scene,camera);
    if(i>=3){timings.push(performance.now()-start);intervals.push(start-previous);}
    previous=start;
  }
  if(gl.getError())throw Error("WebGL error");
  const {calls,triangles}=renderer.info.render;
  intervals.sort((a,b)=>a-b);
  return {calls,triangles,p95Ms:intervals[Math.ceil(.95*frames)-1],frameIntervalMs:intervals.reduce((s,t)=>s+t,0)/intervals.length,mainThreadMs:timings.reduce((s,t)=>s+t,0)/timings.length,status:game.status()};
};
window.closeGame=()=>{game.dispose();renderer.dispose();};
`;
const { output: files } = await build({
  configFile: false,
  logLevel: "error",
  define: { __ART_VERSION__: JSON.stringify("bento-qa") },
  resolve: {
    alias: [
      { find: /^three$/, replacement: resolve(dirname(require.resolve("three")), "three.module.js") },
      { find: "three/addons", replacement: resolve(dirname(require.resolve("three")), "../examples/jsm") },
    ],
  },
  plugins: [
    {
      name: "bento-qa",
      resolveId: (id) => (id === "check" ? resolve("scripts/bentokitchen/check.js") : null),
      load: (id) => (id === resolve("scripts/bentokitchen/check.js") ? entry : null),
    },
  ],
  build: {
    write: false,
    copyPublicDir: false,
    minify: false,
    target: "es2022",
    rolldownOptions: { input: "check", output: { entryFileNames: "check.js" } },
  },
});
const bundle = Object.fromEntries(files.map((f) => ["/" + f.fileName, f.code ?? f.source]));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM,
  args: [
    "--use-gl=angle",
    "--disable-dev-shm-usage",
    ...(process.env.HARDWARE
      ? [
          "--enable-gpu",
          "--use-angle=vulkan",
          "--enable-features=Vulkan",
          "--disable-vulkan-surface",
          "--ignore-gpu-blocklist",
        ]
      : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || /WebGL: INVALID/.test(m.text())) errors.push(m.text());
  });
  await page.route("**/*", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/")
      return r.fulfill({
        headers: {
          "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:",
        },
        contentType: "text/html",
        body: '<body style="margin:0"><script type="module" src="/check.js"></script></body>',
      });
    if (bundle[path]) return r.fulfill({ contentType: "application/javascript", body: bundle[path] });
    if (/^\/bentokitchen\/[\w.-]+$/.test(path)) return r.fulfill({ body: readFileSync("public" + path) });
    errors.push("Unexpected request " + path);
    return r.abort();
  });
  await page.goto("http://bento.test/");
  for (const id of process.argv.length > 2
    ? process.argv.slice(2)
    : ["harbor-stall", "bamboo-express", "lantern-market", "portrait"]) {
    await page.setViewportSize(id === "portrait" ? { width: 390, height: 844 } : { width: 1280, height: 720 });
    if (process.env.SHELL_HUD) await page.evaluate(() => document.body.classList.add("stage"));
    console.log(id, await page.evaluate((id) => window.setup(id), id));
    await page.screenshot({ path: output + "/" + id + "-ready.png" });
    console.log(await page.evaluate((n) => window.play(n), Number(process.env.FRAMES ?? 8)));
    await page.screenshot({ path: output + "/" + id + "-play.png" });
  }
  await page.evaluate(() => window.closeGame());
  if (errors.length) throw Error(errors.join("\n"));
  console.log("No browser or WebGL errors.", output);
} finally {
  await browser.close();
}
