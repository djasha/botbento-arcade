// Headless Playwright check. Serve the game and its art entirely in memory.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { build } from "vite";
const { chromium } = createRequire(import.meta.url)("playwright");
const output = process.argv[2] ?? "scripts/pawsfury/captures.local";
const entry = `
import * as T from "three";
import {prepare,createGame} from "/src/games/pawsfury/index.js";
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance",preserveDrawingBuffer:true});
document.body.append(renderer.domElement);
const gl=renderer.getContext();
const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
await prepare();
let game,scene,camera;
window.shot=(kind)=>{
  game?.dispose();
  scene=new T.Scene();
  const portrait=kind==="portrait";
  const w=portrait?540:1280,h=portrait?960:720;
  renderer.setSize(w,h);
  camera=new T.PerspectiveCamera(56,w/h,.08,1800);
  const versus=kind==="versus";
  game=createGame({scene,camera,seed:1,quality:"high",options:{
    coopMode:"local2p",subMode:versus?"versus":"coop",
    stageId:versus?"neon-dojo":kind.startsWith("deck")?"sky-galleon":"tea-pagoda",
    character:versus?"kitsune":"bao",partner:versus?"mochi":"shiba"
  }});
  const ready=kind.endsWith("ready")||portrait;
  const step=()=>game.update(1/60,game.botPolicy(0),game.botPolicy(1));
  if(kind==="boss"){
    // Flank the boss from opposite sides during the fourth intermission.
    for(let i=0;i<5000;i++) {
      const s=game.inspect();
      if(s.wave===5) break;
      if(s.wave===4 && s.waveWait) {
        const approach=(a,x,z)=>({x:Math.max(-1,Math.min(1,(x-a.x)*8)),y:Math.max(-1,Math.min(1,(a.z-z)*8))});
        game.update(1/60,approach(s.players[0],-3.36,.75),approach(s.players[1],3.36,.75));
      } else step();
    }
    if(game.inspect().wave!==5) throw Error("No boss");
    for(let i=0;i<8;i++) {
      game.update(1/60,{altPressed:i===0},{altPressed:i===0});
      game.render(1/60,"play");
    }
  } else if(!ready) {
    for(let i=0;i<(versus?6:31);i++){step();game.render(1/60,"play");}
  }
  game.render(1/60,ready?"ready":"play");
  renderer.render(scene,camera);
  if(gl.getError()) throw Error("WebGL error");
  return {device,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,image:renderer.domElement.toDataURL()};
};
window.bench=async(count)=>{
  const timings=[];
  for(let i=0;i<count+20;i++){
    const now=await new Promise(resolve=>requestAnimationFrame(resolve));
    if(i>=19)timings.push(now);
    game.update(1/60,game.botPolicy(0),game.botPolicy(1));
    game.render(1/60,"play");
    renderer.render(scene,camera);
    if(gl.getError()) throw Error("WebGL error");
  }
  return Math.round(count*10000/(timings.at(-1)-timings[0]))/10;
};`;
const { output: files } = await build({
  configFile: false,
  logLevel: "error",
  base: "./",
  root: process.cwd(),
  plugins: [
    {
      name: "paws-qa",
      resolveId: (id) => (id === "paws-qa" ? "\0paws-qa" : null),
      load: (id) => (id === "\0paws-qa" ? entry : null),
    },
  ],
  resolve: { alias: [{ find: /^three$/, replacement: new URL(import.meta.resolve("three")).pathname }] },
  build: {
    write: false,
    copyPublicDir: false,
    minify: false,
    target: "es2022",
    rolldownOptions: { input: "paws-qa", output: { entryFileNames: "qa.js" } },
  },
});
const bundle = Object.fromEntries(files.map((f) => ["/" + f.fileName, f.code ?? f.source]));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM,
  args: [
    "--disable-dev-shm-usage",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
    "--enable-gpu",
    ...(process.env.PAWS_FLAGS?.split(" ") ?? []),
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [],
    art = new Set();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || /WebGL: INVALID/.test(m.text())) errors.push(m.text());
  });
  page.on("response", (r) => {
    if (!r.ok()) errors.push(r.status() + " " + r.url());
  });
  page.on("requestfailed", (r) => errors.push(r.url()));
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><body style="margin:0"><script type="module" src="/qa.js"></script>',
      });
    if (bundle[path]) return route.fulfill({ contentType: "text/javascript", body: bundle[path] });
    if (path.startsWith("/pawsfury/")) {
      art.add(path);
      return route.fulfill({ path: "public" + path });
    }
    return route.fulfill({ status: 404 });
  });
  mkdirSync(output, { recursive: true });
  await page.goto("http://localhost/");
  await page
    .waitForFunction(() => !!window.shot, null, { timeout: 20000 })
    .catch((e) => {
      throw Error(errors.join("\n") || e.message);
    });
  if (art.size !== 7) throw Error("Expected seven art files");
  for (const key of ["ready", "portrait", "boss", "versus", "deck", "deck-ready"]) {
    const { image, ...stats } = await page.evaluate((key) => window.shot(key), key);
    writeFileSync(output + "/" + key + ".png", Buffer.from(image.split(",")[1], "base64"));
    console.log(key, stats);
    if (key === "boss" || key === "versus")
      console.log("FPS", await page.evaluate((n) => window.bench(n), Number(process.env.FRAMES ?? 120)));
  }
  if (errors.length) throw Error(errors.join("\n"));
  console.log("No console, request or WebGL errors");
} finally {
  await browser.close();
}
