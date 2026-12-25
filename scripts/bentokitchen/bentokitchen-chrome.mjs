// Vite in memory, with all browser requests fulfilled from this checkout.
import { build } from "vite";
import { createRequire } from "node:module";
import { existsSync, readFileSync, mkdirSync, realpathSync } from "node:fs";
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
const output = resolve("scripts/bentokitchen/qa.local", process.env.ONLINE ? "online" : process.env.BENCH ? "bench" : ".");
mkdirSync(output, { recursive: true });
// Each scene is a stage, the bistro it opens with, and what to look at.
const grand = {
  rev: 1, day: 12, coins: 640, stars: 24, tier: 3, beds: 5,
  machines: ["cooker", "turbo", "burner", "heater", "brewer"],
  recipes: ["onigiri", "sashimi", "ramen", "tempura", "golden", "maki", "gyoza", "grill", "parfait", "imperial"],
  plots: [{ crop: 0, stage: 4 }, { crop: 1, stage: 4 }, { crop: 2, stage: 3 }, { crop: 3, stage: 4 }, { crop: 1, stage: 2, water: 1 }],
  fresh: [2, 3, 1, 4],
};
const terrace = { ...grand, tier: 2, day: 6, coins: 210, machines: ["cooker"], recipes: grand.recipes.slice(0, 8), beds: 3 };
const scenes = {
  "harbor-stall": {}, "bamboo-express": {}, "lantern-market": {}, portrait: { size: [390, 844] },
  "story-day-1": { stageId: "story", campaign: {} },
  "story-terrace": { stageId: "story", campaign: terrace },
  "story-grand": { stageId: "story", campaign: grand, frames: 600 },
  "story-critic": { stageId: "story", campaign: grand },
  // Day 12 above is a critic's day. These are the other three daily events.
  "story-lantern": { stageId: "story", campaign: { ...grand, day: 13 }, frames: 150 },
  "story-bloom": { stageId: "story", campaign: { ...grand, day: 14 }, frames: 150 },
  "story-rush": { stageId: "story", campaign: { ...grand, day: 11 }, frames: 150 },
  "cozy-grand": { stageId: "cozy", campaign: grand },
  "story-portrait": { stageId: "story", campaign: grand, size: [390, 844] },
  "story-landscape": { stageId: "story", campaign: grand, size: [844, 390] },
  "shop-portrait": { stageId: "cozy", campaign: terrace, shop: true, size: [360, 780] },
  "shop-landscape": { stageId: "cozy", campaign: terrace, shop: true, size: [844, 390] },
  shop: { stageId: "cozy", campaign: { ...terrace, coins: 900 }, shop: true },
};
// HARDWARE=1 BENCH=1 CHROMIUM=$(which chromium) node scripts/bentokitchen/bentokitchen-chrome.mjs story-grand
const bench = !!process.env.BENCH;
const adaptive = bench && !!process.env.ADAPTIVE;
const LIMIT = 25;
const customers = !!process.env.CUSTOMERS;
const online = !!process.env.ONLINE;
const entry = `
import * as T from "three";
${adaptive ? 'import {resolutionScale} from "/src/scene.js";' : ""}
import {createGame,prepare} from "/src/games/bentokitchen/index.js";
import {art} from "/src/games/bentokitchen/assets.js";
import {customerLine} from "/src/games/bentokitchen/customers.js";
import {highFives} from "/src/games/bentokitchen/chefs.js";
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:${!bench},powerPreference:"high-performance"});
document.body.appendChild(renderer.domElement);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const gl=renderer.getContext();
let game,scene,camera,watch;
// The view keeps its observers to itself. Run the same two beside the shift.
function observe(){
  const state=game.inspect(), line=customerLine(state), fives=highFives(state);
  let cues=[];
  return {
    state,
    step(){
      // inspect() hands out copies. A new orders array would mean a new shift.
      const next=game.inspect();
      state.orders.splice(0,2,...next.orders);
      Object.assign(state,next,{orders:state.orders});
      cues=[];line.step(cues);fives.step(cues);
    },
    seated:()=>line.sample(1).slice(4).filter(g=>g.size&&g.phase==="dining").length,
    heard:kind=>cues.some(e=>e.kind===kind)||state.events.some(e=>e.kind===kind),
  };
}
const seats = ${JSON.stringify(online ? {coopMode:"online2p",localSlot:1} : {coopMode:"local2p"})};
window.setup=async(stageId,campaign)=>{
  await prepare();
  if(!art()?.chef.getObjectByName("Head"))throw Error("Missing baked chef");
  if(${customers} && !game){
    const audio=new OfflineAudioContext(1,24000,24000);
    for(const name of ["door","joy","sigh"]){
      const effect=await audio.decodeAudioData(art().cues[name].slice(0));
      if(effect.duration<.3 || effect.duration>1.1)throw Error("Invalid customer effect "+name);
    }
  }
  if(game){
    game.dispose();
    if(document.querySelectorAll("canvas").length!==1)throw Error("Leaked HUD");
  }
  // The arcade reserves a rail below its local co-op stage.
  const height=innerHeight-${adaptive ? "(innerWidth <= 720 ? 76 : 46)" : 0};
  document.body.style.cssText+=";position:relative;height:"+height+"px";
  scene=new T.Scene();camera=new T.PerspectiveCamera(50,innerWidth/height,.08,1800);
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth,height);
  game=createGame({scene,camera,renderer,quality:"high",options:{stageId,campaign,audible:()=>false,...seats},seed:42});
  watch=observe();
  document.body.dataset.mode="ready";
  game.render(.016,"ready");renderer.render(scene,camera);
  return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
};
window.benchmark=async(frames)=>{
  // Count the shadow pass as well. Read timer queries only after all frames.
  const ext=gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if(!ext) throw Error("GPU timer unavailable");
  document.body.dataset.mode="play";
  for(let j=0;j<273;j++){game.update(1/60,game.botPolicy(0),game.botPolicy(1));watch.step();}
  // Time the busiest dining room: both stools taken, hearts and coins aloft.
  if(${!!process.env.FULL})for(let j=0;j<9000&&watch.seated()<2;j++){game.update(1/60,game.botPolicy(0),game.botPolicy(1));watch.step();}
  const gpu=[],frame=[],cpu=[],submit=[],calls=[],triangles=[],widths=[],heights=[];
  const adapt=${adaptive ? "resolutionScale(false)" : "null"};
  adapt?.aim(1/120);
  const queries=Array.from({length:frames},()=>gl.createQuery());
  renderer.info.autoReset=false;
  let previous,acc=0;
  for(let i=adapt?-600:-90;i<frames;i++){
    await new Promise(requestAnimationFrame);
    const start=performance.now();
    const interval=start-previous;
    const dt=Math.min(.1,interval/1000 || 1/60);
    previous=start;
    acc+=dt*60;
    while(acc>=1){
      game.update(1/60,game.botPolicy(0),game.botPolicy(1));
      acc--;
    }
    const ratio=adapt?.(dt);
    if(ratio)renderer.setPixelRatio(ratio);
    game.render(dt,"play",acc);
    renderer.info.reset();
    const draw=performance.now();
    if(i>=0)gl.beginQuery(ext.TIME_ELAPSED_EXT,queries[i]);
    renderer.render(scene,camera);
    if(i>=0){
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      submit.push(performance.now()-start);
      cpu.push(draw-start);
      frame.push(interval);
      calls.push(renderer.info.render.calls);
      triangles.push(renderer.info.render.triangles);
      widths.push(gl.drawingBufferWidth);
      heights.push(gl.drawingBufferHeight);
    }
    if(i===-1)gl.getParameter(ext.GPU_DISJOINT_EXT);
  }
  const deadline=performance.now()+10000;
  for(const query of queries){
    while(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
      if(gl.isContextLost()||performance.now()>deadline)throw Error("GPU timer timed out");
      await new Promise(requestAnimationFrame);
    }
    gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
    gl.deleteQuery(query);
  }
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)||gl.getError())throw Error("GPU timer or WebGL error");
  const stats=values=>{
    values.sort((a,b)=>a-b);
    const at=q=>+values[Math.ceil(q*values.length)-1].toFixed(3);
    return {median:at(.5),p95:at(.95),peak:at(1),mean:+(values.reduce((a,b)=>a+b)/values.length).toFixed(3)};
  };
  const meshes=[];
  scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;
    meshes.push([o.name||o.type,o.material.type,Math.min(g.drawRange.count,g.index?.count??g.attributes.position.count)/3*(o.count??1),o.castShadow]);
  });
  renderer.info.autoReset=true;
  return {frames,buffer:[stats(widths).median,stats(heights).median],gpu:stats(gpu),frame:stats(frame),game:stats(cpu),withSubmission:stats(submit),calls:stats(calls),triangles:stats(triangles),peak:Math.max(...calls),meshes};
};
window.play=async(frames)=>{
  document.body.dataset.mode="play";
  for(let j=0;j<273;j++)game.update(1/60,game.botPolicy(0),game.botPolicy(1));
  const timings=[],intervals=[];let previous,peak=0;
  for(let i=0;i<frames+3;i++){
    await new Promise(requestAnimationFrame);
    const start=performance.now();
    game.update(1/60,game.botPolicy(0),game.botPolicy(1));
    game.render(1/60,"play",.5);renderer.render(scene,camera);
    peak=Math.max(peak,renderer.info.render.calls);
    if(i>=3){timings.push(performance.now()-start);intervals.push(start-previous);}
    previous=start;
  }
  if(gl.getError())throw Error("WebGL error");
  const {calls,triangles}=renderer.info.render;
  intervals.sort((a,b)=>a-b);
  return {calls,peak,triangles,p95Ms:intervals[Math.ceil(.95*frames)-1],frameIntervalMs:intervals.reduce((s,t)=>s+t,0)/intervals.length,mainThreadMs:timings.reduce((s,t)=>s+t,0)/timings.length,status:game.status()};
};
// Follow actual bot inputs to the first delivery. Draw every simulation
// tick, including the event frame, so the handoff and reactions are live.
window.customerFrame=(mark)=>{
  document.body.dataset.mode="play";
  let peak=0, ticks=0, delivered=false;
  const advance=()=>{
    game.update(1/60,game.botPolicy(0),game.botPolicy(1));
    watch.step();
    game.render(1/60,"play",1);
    renderer.render(scene,camera);
    peak=Math.max(peak,renderer.info.render.calls);
    ticks++;
  };
  if(mark==="walk"){
    while(game.inspect().camp && game.inspect().phase!=="play" && ticks<400)advance();
    for(let i=0;i<38;i++)advance();
  }else if(mark==="order"){
    for(let i=0;i<88;i++)advance();
    const bubbles=scene.getObjectByName("customer-bubbles");
    if(bubbles.count<2 || bubbles.count>4)throw Error("Missing order bubble");
    // The ticket board is 72 logical pixels high, beneath the shell bar.
    const scale=Math.max(.53,Math.min(innerWidth/1032,innerHeight/675,1.48));
    const top=document.body.classList.contains("stage")?Math.max(75,65*scale):17*scale;
    const mat=new T.Matrix4(), corner=new T.Vector3();
    for(let i=0;i<bubbles.count;i++){
      bubbles.getMatrixAt(i,mat);
      corner.set(0,.5,0).applyMatrix4(mat).project(camera);
      if((1-corner.y)*innerHeight/2 < top+72*scale)throw Error("Bubble intrudes into tickets");
    }
  }else if(mark==="eager" || mark==="urgent" || mark==="missed"){
    // Let the first pair run out naturally. Skip rendering the long wait.
    if(mark==="eager")game.reset();
    const limit=game.inspect().orders[0].limit;
    const frame=mark==="eager"?Math.floor(limit*.62):mark==="urgent"?Math.floor(limit*.9):limit+14;
    for(let i=game.inspect().frame;i<frame;i++){
      game.update(1/60,{},{});
      if(i<frame-20)continue;
      game.render(1/60,"play",1);
      renderer.render(scene,camera);
      peak=Math.max(peak,renderer.info.render.calls);
    }
    if(mark==="missed" && !game.inspect().expired)throw Error("No ticket expired");
  }else if(mark==="slide"){
    while(!delivered && ticks<1800){
      advance();
      delivered=game.inspect().events.some(e=>e.kind==="serve");
    }
    if(!delivered)throw Error("No bot delivery");
    for(let i=0;i<11;i++)advance();
  }else if(mark==="critic"){
    // Day 12 brings a critic every third guest. Stop among their fireworks.
    const paid=()=>game.inspect().events.some(e=>e.kind==="serve"&&e.critic);
    do advance(); while(ticks<9000 && !paid());
    if(!paid())throw Error("No critic was served");
    for(let i=0;i<36;i++)advance();
  }else if(mark==="dine" || mark==="feast" || mark==="tip" || mark==="five"){
    // Bots keep cooking until a stool is taken, both are, or a meal is paid.
    const met=()=>mark==="dine"?watch.seated()>0:mark==="feast"?watch.seated()>1:watch.heard(mark);
    const s=watch.state;
    do advance(); while(ticks<9000 && !s.finished && s.phase!=="shop" && !met());
    if(!met())throw Error("Never saw "+mark);
    for(let i=0;i<(mark==="five"?14:mark==="tip"?18:40);i++)advance();
  }else{
    const n=mark==="celebrate"?50:62;
    for(let i=0;i<n;i++)advance();
    if(mark==="celebrate" && scene.getObjectByName("customer-bubbles").count<6)throw Error("Missing celebration");
  }
  if(gl.getError())throw Error("WebGL error during "+mark);
  const s=game.inspect();
  return {mark,frame:s.frame,served:s.served,peak};
};
window.card=()=>{
  document.body.dataset.mode="play";
  game.update(1/60,{},{});
  game.render(1/60,"play",1);
  renderer.render(scene,camera);
};
window.shop=()=>{
  document.body.dataset.mode="play";
  for(let j=0;j<400&&game.inspect().phase!=="play";j++)game.update(1/60,game.botPolicy(0),{});
  game.update(1/60,{action:true,alt:true,pressed:true,altPressed:true},{});
  for(let j=0;j<60;j++){game.update(1/60,{},{});game.render(1/60,"play",1);}
  renderer.render(scene,camera);
  return game.inspect().phase;
};
// The recipe book presses the arcade's own Pause, so stand in for the shell.
window.book=(open)=>{
  if(!document.querySelector("#pause")){
    for(const [id,mode] of [["pause","paused"],["resume","play"]]){
      const b=document.createElement("button");
      b.id=id;b.hidden=true;b.onclick=()=>{document.body.dataset.mode=mode;};
      document.body.append(b);
    }
  }
  const page=document.querySelector(".bk-cards"), before=game.inspect().frame;
  if(open===!page.hidden)throw Error("The recipe book is in the wrong state");
  window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyR",bubbles:true,cancelable:true}));
  if(page.hidden===open)throw Error("R did not toggle the recipe book");
  if(page.querySelectorAll(".bk-recipe").length!==10)throw Error("Missing recipe cards");
  const paused=document.body.dataset.mode==="paused";
  if(paused!==(open&&${!online}))throw Error("Wrong pause state for the recipe book");
  if(game.inspect().frame!==before)throw Error("Reading moved the simulation");
  if(open){
    const box=page.querySelector(".bk-pages").getBoundingClientRect();
    if(box.top<0||box.left<0||box.right>innerWidth+.5||box.bottom>innerHeight+.5)throw Error("The recipe book leaves the screen");
  }
  return {open,paused,known:page.querySelectorAll('[data-status="known"]').length,next:page.querySelectorAll('[data-status="next"]').length,fresh:page.querySelectorAll('[data-kind="fresh"]').length};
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
    rolldownOptions: {
      // Import the stage scaler without bundling every other game in its glob.
      external: [/games\/(?!bentokitchen\/)[^/]+\/index\.js$/],
      input: "check",
      output: { entryFileNames: "check.js" },
    },
  },
});
const bundle = Object.fromEntries(files.map((f) => ["/" + f.fileName, f.code ?? f.source]));
// On a hybrid laptop, name the Intel drivers so nothing wakes or probes NVIDIA.
const env = { ...process.env };
const intel = "/usr/share/vulkan/icd.d/intel_icd.json",
  mesa = "/usr/share/glvnd/egl_vendor.d/50_mesa.json";
if (existsSync(intel)) env.VK_DRIVER_FILES ??= intel;
if (existsSync(mesa)) env.__EGL_VENDOR_LIBRARY_FILENAMES ??= mesa;
delete env.DISPLAY;
const browser = await chromium.launch({
  env,
  headless: true,
  executablePath: process.env.CHROMIUM,
  args: [
    "--use-gl=angle",
    "--disable-dev-shm-usage",
    ...(bench ? ["--disable-frame-rate-limit","--disable-gpu-vsync","--enable-webgl-developer-extensions"] : []),
    ...(bench || process.env.HARDWARE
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
        body: '<body style="margin:0;--top:12px;--bottom:14px;font-family:system-ui,sans-serif;overflow:hidden"><script type="module" src="/check.js"></script></body>',
      });
    if (bundle[path]) return r.fulfill({ contentType: "application/javascript", body: bundle[path] });
    if (/^\/bentokitchen\/[\w.-]+$/.test(path)) return r.fulfill({ body: readFileSync("public" + path) });
    errors.push("Unexpected request " + path);
    return r.abort();
  });
  await page.goto("http://bento.test/");
  if (bench || process.env.SHELL_HUD) await page.evaluate(() => document.body.classList.add("stage"));
  for (const id of process.argv.length > 2 ? process.argv.slice(2) : bench ? ["story-grand"] : Object.keys(scenes)) {
    const { size: [width, height] = [1280, 720], stageId = id, campaign, shop, frames } = scenes[id];
    await page.setViewportSize({ width, height });
    await page.evaluate(() => localStorage.clear());
    const device = await page.evaluate(([id, camp]) => window.setup(id, camp), [stageId, campaign]);
    console.log(id, device);
    if ((bench || process.env.HARDWARE) && (!/Vulkan/.test(device) || /SwiftShader|llvmpipe/i.test(device))) throw Error("Hardware Vulkan required");
    await page.screenshot({ path: output + "/" + id + "-ready.png" });
    if (stageId === "story" && !bench && process.env.SHELL_HUD) {
      await page.evaluate(() => window.card());
      await page.waitForTimeout(400);
      await page.screenshot({ path: output + "/" + id + "-card.png" });
    }
    if (customers && !shop && !bench) {
      const marks = id === "story-critic" ? ["critic"] : ["walk", "order", "slide", "celebrate", "leave"];
      if (id !== "story-critic" && id !== "bamboo-express" && id !== "story-day-1") marks.push("dine", "tip", "feast", "five");
      if (id === "harbor-stall") marks.push("eager", "urgent", "missed");
      for (const mark of marks) {
        const report = await page.evaluate((m) => window.customerFrame(m), mark);
        console.log(report);
        if (report.peak > LIMIT) errors.push(id + ": " + report.peak + " draw calls");
        await page.screenshot({ path: output + "/" + id + "-" + mark + ".png" });
      }
      continue;
    }
    if (shop) {
      if ((await page.evaluate(() => window.shop())) !== "shop") errors.push(id + ": the panel did not open");
    } else {
      const report = bench
        ? await page.evaluate(() => window.benchmark(180))
        : await page.evaluate((n) => window.play(n), Number(process.env.FRAMES ?? frames ?? 8));
      console.log(report);
      if (bench && report.gpu.median >= 4.4) errors.push(id + ": GPU median exceeds budget");
      if (bench && report.triangles.peak >= 150000) errors.push(id + ": triangle budget exceeded");
      if (bench && report.frame.median < report.gpu.median / 2) errors.push(id + ": browser queued frames ahead of GPU");
      if (report.peak > LIMIT) errors.push(id + ": " + report.peak + " draw calls");
    }
    if (shop) await page.waitForTimeout(250);
    await page.screenshot({ path: output + "/" + id + "-play.png" });
    if (process.env.SHELL_HUD && !shop && !bench) {
      console.log(await page.evaluate(() => window.book(true)));
      await page.waitForTimeout(300);
      await page.screenshot({ path: output + "/" + id + "-book.png" });
      await page.evaluate(() => window.book(false));
    }
  }
  await page.evaluate(() => window.closeGame());
  if (errors.length) throw Error(errors.join("\n"));
  console.log("No browser or WebGL errors.", output);
} finally {
  await browser.close();
}
