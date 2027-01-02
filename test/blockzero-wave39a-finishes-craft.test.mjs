// Wave 39A — every weapon finish: clean, repeatable, seamless, quick, and freed when the gun is.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import * as THREE from "three";
import { build, preview } from "vite";
import { ACHIEVEMENTS, CAMOS, STATS } from "../src/games/blockzero/awards.js";
import * as finishes from "../src/games/blockzero/finishes.js";
import { PROFILE_KEY, fromRemote } from "../src/games/blockzero/profile.js";

const { drawFinish, drawGlow, finishMaps }=finishes;
const PAINTS=CAMOS.filter(c=>c.tint);
const SHOWN=["alquds_gold","damascus_obsidian","sakura_glitch","tatreez","carbon","arctic_frost"];

// A canvas that writes down what is drawn and refuses what a real one would ignore -----
function sheet(width=512,height=width) {
  const calls=[],depth={now:0,low:0},ctx={};
  const color=v=>assert.match(v,/^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$|^rgb\(\d+,\d+,\d+\)$/i);
  for(const name of ["beginPath","moveTo","lineTo","quadraticCurveTo","arc","rect","clip","fill","stroke","fillRect","scale","translate","rotate","drawImage"])
    ctx[name]=(...args)=>{
      for(const n of args) if(typeof n!=="object") assert.ok(Number.isFinite(n),name+" "+args);
      calls.push(name+args.filter(n=>typeof n!=="object").map(n=>n.toFixed(3)));
    };
  ctx.save=()=>depth.now++;
  ctx.restore=()=>{depth.low=Math.min(depth.low,--depth.now);};
  for(const key of ["fillStyle","strokeStyle"]) Object.defineProperty(ctx,key,{set(v) {if(typeof v!=="object")color(v);calls.push(typeof v==="object"?"gradient":v);}});
  for(const key of ["lineWidth","globalAlpha"]) Object.defineProperty(ctx,key,{set(v) {assert.ok(Number.isFinite(v),key+" "+v);calls.push(key+v);}});
  ctx.createLinearGradient=()=>({addColorStop(at,c) {assert.ok(at>=0 && at<=1);color(c);calls.push("stop"+at+c);}});
  ctx.getImageData=(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(90),width:w,height:h});
  // Painted pixels count as drawing: the surfaces are made here and not by paths.
  ctx.putImageData=({data})=>calls.push("pixels"+createHash("sha1").update(data).digest("hex"));
  return {width,height,calls,depth,getContext:()=>ctx};
}

test("guns and menus still find the same three functions",()=>{
  assert.deepEqual(Object.keys(finishes).sort(),["drawFinish","drawGlow","finishMaps"]);
  assert.equal(CAMOS.length,37);
  for(const id of SHOWN) assert.ok(PAINTS.some(c=>c.id===id),id);
  assert.equal(finishMaps(undefined),null);
  assert.equal(finishMaps(CAMOS[0]),null,"Factory keeps the gun's own textures");
});

test("all 37 finishes draw the same valid picture twice, as a strip, a square and a full tile",()=>{
  for(const [width,height] of [[512,128],[512,512],[1024,1024]]) {
    const seen=new Map();
    for(const paint of CAMOS) {
      const [a,b]=[sheet(width,height),sheet(width,height)],where=paint.id+" "+width+"×"+height;
      drawFinish(a,paint);drawFinish(b,paint);
      assert.ok(a.calls.length>60 || a.calls.some(c=>c.startsWith("pixels")),where+" is blank");
      assert.deepEqual(a.calls,b.calls,where+" changes between draws");
      assert.deepEqual(a.depth,{now:0,low:0},where+" leaves the canvas changed");
      const [x,y]=a.calls.find(c=>c.startsWith("scale")).slice(5).split(",").map(Number);
      // A swatch holds a whole number of pixels per repeat, which may move one side by a hair.
      assert.ok(Math.abs(x/y-1)<.005,where+" is stretched");
      const look=a.calls.join();
      assert.ok(!seen.has(look),where+" looks like "+seen.get(look));
      seen.set(look,paint.id);
    }
  }
  for(const paint of CAMOS) {
    const [a,b]=[sheet(1024),sheet(1024)];
    assert.equal(drawGlow(a,paint),Boolean(paint.glow),paint.id);
    drawGlow(b,paint);
    assert.deepEqual(a.calls,b.calls,paint.id+" glow");
    assert.deepEqual(a.depth,{now:0,low:0});
  }
});

test("a menu whose canvas gives out no pixels still opens",()=>{
  const ctx=new Proxy({},{get:(o,key)=>o[key]??(()=>({addColorStop() {}})),set:(o,key,v)=>{o[key]=v;return true;}});
  for(const paint of CAMOS) {
    drawFinish({width:512,height:128,getContext:()=>ctx},paint);
    drawFinish({width:512,height:128,getContext:()=>null},paint);
  }
});

test("a finish paints two maps, or three when lit, shares them, and frees each one once",t=>{
  const old=globalThis.document;let made=0;
  globalThis.document={createElement:()=>{made++;return sheet();}};
  t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old;});
  for(const paint of PAINTS) for(let round=0;round<2;round++) {
    made=0;
    const first=finishMaps(paint),again=finishMaps(paint),maps=[first.ink,first.pbr,first.glow].filter(Boolean),freed=[];
    assert.equal(first,again,paint.id);
    assert.equal(maps.length,paint.glow?3:2,paint.id);
    assert.equal(made,maps.length,paint.id+" keeps no spare canvas, and round two starts clean");
    for(const map of maps) {
      assert.ok(map.wrapS===THREE.RepeatWrapping && map.wrapT===THREE.RepeatWrapping,paint.id);
      assert.equal(map.flipY,false,paint.id+" is the right way up on a gun");
      map.addEventListener("dispose",()=>freed.push(map));
    }
    assert.equal(first.ink.colorSpace,THREE.SRGBColorSpace);
    assert.equal(first.pbr.colorSpace,THREE.NoColorSpace);
    first.dispose();assert.equal(freed.length,0,paint.id+" is still worn by another gun");
    again.dispose();assert.deepEqual(new Set(freed),new Set(maps));assert.equal(freed.length,maps.length);
  }
});

// Real Chromium on the CPU --------------------------------------------------------------
// Run after npm run build. Only BZ_WAVE39A_CAPTURE=1 updates the three proofs.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const ready={skip:!chrome || !existsSync("dist/blockzero.html"),timeout:480000};
const gallery=new URL("../docs/performance/blockzero-wave39a/",import.meta.url),capture=process.env.BZ_WAVE39A_CAPTURE==="1";
const PROOFS=["finishes-alquds-gold-3d","finishes-damascus-obsidian-3d","finishes-gallery-career-swatches"];

const LAB=`
  import * as T from "three";
  import { drawFinish, finishMaps } from "/src/games/blockzero/finishes.js";
  import { CAMOS } from "/src/games/blockzero/awards.js";
  const pixels=c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data;
  const digest=async c=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pixels(c))),b=>b.toString(16).padStart(2,"0")).join("");
  const sheet=(width,height)=>Object.assign(document.createElement("canvas"),{width,height});
  // How much each row or column differs from the next. The last one is the join with the repeat.
  const steps=(c,cut=c.width)=>{
    const S=c.width,data=pixels(c);
    return [[4,S*4],[S*4,4]].map(([along,across])=>{
      const all=Array.from({length:cut},(_,i)=>{
        const j=(i+1)%cut;let sum=0;
        for(let k=0;k<S;k++)for(let q=0;q<3;q++)sum+=Math.abs(data[i*along+k*across+q]-data[j*along+k*across+q]);
        return sum/S/3;
      });
      return {join:all.pop(),worst:Math.max(...all)};
    });
  };
  window.craft=async(backwards,seams)=>{
    const atlas=new Image();atlas.src="/blockzero/weapons/skins.webp";await atlas.decode();
    const renderer=new T.WebGLRenderer({antialias:false}),out={},canvases=[],create=document.createElement;
    document.createElement=function(...args) {const n=create.apply(this,args);if(args[0]==="canvas")canvases.push(new WeakRef(n));return n;};
    for(const paint of backwards?[...CAMOS].reverse():CAMOS) {
      const one=out[paint.id]={maps:{},seams:{}},swatch=sheet(512,128),large=sheet(1024,256);
      // The best of a few goes measures the drawing and not whatever else the computer is doing.
      const best=draw=>{let ms=Infinity;for(let i=0;i<3;i++){const t=performance.now();draw();ms=Math.min(ms,performance.now()-t);}return ms;};
      drawFinish(swatch,paint,atlas);
      one.swatchMs=best(()=>{const c=sheet(513,128);drawFinish(c,paint,atlas);pixels(c);});
      // The menu is rebuilt on each click, and its new swatch is copied from the old one.
      const copy=sheet(512,128);drawFinish(copy,paint,atlas);one.copied=await digest(copy)===await digest(swatch);
      drawFinish(large,paint,atlas);one.maps.swatch=await digest(swatch);one.maps.large=await digest(large);
      if(!paint.tint) continue;
      one.ms=best(()=>{const m=finishMaps(paint,atlas);pixels(m.ink.image);m.dispose();});
      const maps=finishMaps(paint,atlas);
      for(const name of ["ink","pbr","glow"]) if(maps[name]) {
        const c=maps[name].image;
        one.maps[name]=await digest(c);renderer.initTexture(maps[name]);
        if(seams) one.seams[name]=steps(c);
      }
      if(seams) one.cut=steps(maps.ink.image,950);
      one.held=renderer.info.memory.textures;maps.dispose();one.left=renderer.info.memory.textures;
    }
    document.createElement=create;
    const error=renderer.getContext().getError();
    renderer.dispose();renderer.forceContextLoss();
    window.alive=()=>canvases.filter(r=>r.deref()).length;
    return {out,error,made:canvases.length};
  };`;

async function browser(t) {
  const dir=mkdtempSync(join(tmpdir(),"bz-39a-")),errors=[],pending=new Map();
  const {output}=await build({configFile:false,logLevel:"error",
    plugins:[{name:"lab",resolveId:id=>id==="lab"?"\0lab":null,load:id=>id==="\0lab"?LAB:null}],
    build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"lab",output:{entryFileNames:"lab.js"}}}});
  const page=body=>'<!doctype html><link rel="icon" href="data:,"><body style="margin:0;background:#05080b">'+body;
  const extra={"/lab.html":["text/html",page('<script type="module" src="/lab.js"></script>')],"/lab.js":["text/javascript",output[0].code],
    "/pair.html":["text/html",page('<iframe src="/blockzero.html"></iframe><iframe src="/blockzero.html"></iframe><style>body{display:flex;overflow:hidden}iframe{flex:1;height:1080px;border:0}iframe+iframe{border-left:2px solid #2d5b58}</style>')]};
  const server=await preview({preview:{host:"127.0.0.1",port:0},logLevel:"error",plugins:[{name:"lab-page",configurePreviewServer({middlewares}) {
    middlewares.use((req,res,next)=>{const hit=extra[req.url];if(!hit)return next();res.setHeader("content-type",hit[0]);res.end(hit[1]);});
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

test("Chromium paints every finish to the same pixels on two visits, joins its edges and lets go of it",ready,async t=>{
  const {send,run,open,errors}=await browser(t),visits=[];
  // The second visit works from the last finish to the first, so no finish may lean on another.
  for(const backwards of [false,true]) {
    await open("lab.html","!!window.craft");
    const visit=await run(`craft(${backwards},${!backwards})`);
    visits.push(visit.out);
    assert.equal(visit.error,0);
    assert.deepEqual(errors,[]);
    await send("HeapProfiler.collectGarbage");await delay(50);await send("HeapProfiler.collectGarbage");
    const alive=await run("alive()");
    assert.ok(visit.made>500 && alive===0,alive+" of "+visit.made+" canvases were kept");
  }
  const [one,two]=visits,looks=new Set();
  assert.equal(Object.keys(one).length,37);
  let caught=0;
  for(const paint of CAMOS) {
    const {id}=paint,a=one[id],b=two[id];
    assert.deepEqual(a.maps,b.maps,id+" differs between visits");
    assert.ok(a.copied && b.copied,id+" swatch copy");
    looks.add(a.maps.swatch);
    const swatch=Math.min(a.swatchMs,b.swatchMs);
    assert.ok(swatch<200,id+" swatch took "+swatch);
    if(!paint.tint) continue;
    assert.deepEqual([a.held,a.left],[paint.glow?3:2,0],id+" stays on the GPU");
    assert.ok(Math.min(a.ms,b.ms)<400,id+" maps took "+a.ms+" and "+b.ms);
    for(const [map,ways] of Object.entries(a.seams)) for(const [way,{join,worst}] of ways.entries()) {
      // One whole flag fills the tile, so its red hoist meets the fly of the flag before it.
      if(id==="flag" && way===0) continue;
      assert.ok(join<=worst*1.03+.5,`${id} ${map} ${way?"top to bottom":"left to right"}: ${join} at the join, ${worst} inside`);
    }
    // The same measure has to notice a tile that was cut short.
    if(a.cut.some(({join,worst})=>join>worst*1.03+.5)) caught++;
  }
  assert.equal(looks.size,37,"every swatch has its own look");
  assert.ok(caught>=30,"the join check only noticed "+caught+" of 36 cut tiles");
  const rank=key=>Object.entries(one).filter(([,v])=>v[key]).map(([id,v])=>[id,Math.round(Math.min(v[key],two[id][key]))]).sort((a,b)=>b[1]-a[1]);
  for(const [name,key] of [["3D maps","ms"],["swatch","swatchMs"]]) {
    const all=rank(key);
    t.diagnostic(name+" ms · median "+all[all.length>>1][1]+" · "+all.map(r=>r.join(" ")).join(", "));
  }
  t.diagnostic("cut tiles noticed "+caught+"/36");
});

const stats=Object.fromEntries(STATS.map(k=>[k,0]));
for(const a of ACHIEVEMENTS) stats[a.stat]=Math.max(stats[a.stat],a.goal);
const career={name:"Raven",xp:50820,stats,achievements:ACHIEVEMENTS.map(a=>a.id),settings:{graphics:"high",motion:false,master:0},
  loadout:{primary:"bx14",secondary:"m9",camos:{},builds:{bx14:{optic:"holo",muzzle:"brake",underbarrel:"foregrip"}}}};
const HELPERS=`
  window.one=s=>document.querySelector(s);
  window.control=id=>one('.lobby [data-do="'+id+'"]');
  window.game=one(".stage").blockzero;
  window.frames=n=>new Promise(done=>{const next=()=>n--?requestAnimationFrame(next):done(true);next();});
  // What the turntable costs: draw calls in a frame, the most textures one shader reads, and what is on the GPU.
  window.cost=()=>{
    const {renderer,post}=game.theatre,gl=renderer.getContext(),types=[gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_SHADOW];
    let samplers=0,painted=0;
    post.overlay.scene.traverse(o=>{for(const m of [o.material].flat()) {
      const p=m && renderer.properties.get(m).currentProgram;if(!p) continue;
      if(m.userData.uniforms?.uSkins?.value?.image?.width===1024) painted++;
      let n=0;
      for(let i=0;i<gl.getProgramParameter(p.program,gl.ACTIVE_UNIFORMS);i++) {const u=gl.getActiveUniform(p.program,i);if(types.includes(u.type))n+=u.size;}
      samplers=Math.max(samplers,n);
    }});
    return {draws:renderer.info.render.calls,samplers,painted,textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries,error:gl.getError()};
  };`;
const started='!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector(\'[data-do="page:loadout"]\')';

/** A player who has earned everything, in the Gunsmith or on the paired page. */
async function lobby(t,path="blockzero.html",loaded=started) {
  const page=await browser(t),{send,run,open}=page;
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`
    localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(fromRemote(null,career)))});
    // Seven finishes are printed from skins.webp. Note when the swatches first use it.
    const copy=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...at) {
      if(this.canvas.dataset?.skin && !(image instanceof HTMLCanvasElement)) window.printed=true;
      return copy.call(this,image,...at);
    };`});
  await open(path,loaded);
  if(loaded===started) await run(HELPERS+'document.fonts.ready.then(()=>frames(2))');
  return {...page,mouse:(type,x,y,more={})=>send("Input.dispatchMouseEvent",{type,x,y,...more}),async shot(name) {
    mkdirSync(gallery,{recursive:true});
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
    writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
  }};
}

test("SwiftShader built /blockzero.html shows six finishes on the turntable for no extra draw, and both galleries",ready,async t=>{
  const {send,run,errors}=await lobby(t);
  assert.match(await run(`(()=>{
    const gl=game.theatre.renderer.getContext();
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  })()`),/SwiftShader/);
  await run('control("page:loadout").click();control("pane:finishes").click();control("finish:key").click();frames(20)');
  for(let i=0;i<300 && !await run('control("pane:finishes").click();!!window.printed');i++) await delay(100);
  const swatches=()=>run(`Promise.all([...document.querySelectorAll("canvas[data-skin]")].map(async c=>{
    const hash=await crypto.subtle.digest("SHA-256",c.getContext("2d").getImageData(0,0,c.width,c.height).data);
    return c.dataset.skin+":"+new Uint32Array(hash).join("-");
  }))`);
  const grid=await swatches();
  assert.equal(grid.length,37,"the Gunsmith offers every finish");
  assert.equal(new Set(grid.map(s=>s.split(":")[1])).size,37);

  const box=await run('(()=>{const {x,y,width,height}=one(".model").getBoundingClientRect();return {x,y,width,height};})()');
  const wear=async id=>{
    const ms=await run(`(()=>{const t=performance.now();control("finish:${id}").click();
      one('[data-skin="${id}"]').getContext("2d").getImageData(0,0,1,1);return performance.now()-t;})()`);
    await run("frames(5)");
    return {ms,...await run("cost()"),pressed:await run(`control("finish:${id}").getAttribute("aria-pressed")`)};
  };
  const plain=await wear("factory"),looks=new Set(),held=[],clicks={};
  assert.equal(plain.painted,0);
  for(let round=0;round<2;round++) for(const id of SHOWN) {
    const now=await wear(id);
    assert.deepEqual(errors,[],id);
    assert.equal(now.error,0,id+" WebGL");
    assert.equal(now.pressed,"true",id);
    assert.ok(now.painted>0,id+" is on the gun");
    assert.equal(now.draws,plain.draws,id+" adds draw calls");
    assert.ok(now.samplers<=15,id+" reads "+now.samplers+" textures");
    clicks[id]=Math.min(clicks[id]??Infinity,now.ms);
    assert.equal(now.geometries,plain.geometries,id);
    (held[round]??=[]).push(now.textures);
    if(round) continue;
    const {data}=await send("Page.captureScreenshot",{format:"png",clip:{...box,scale:1}});
    looks.add(data);
    t.diagnostic(`${id} · ${now.draws} draws (+${now.draws-plain.draws}) · ${now.samplers} samplers`);
  }
  assert.equal(looks.size,SHOWN.length,"each finish changes the picture");
  for(const [id,ms] of Object.entries(clicks)) assert.ok(ms<300,id+" held the menu for "+ms+" ms");
  t.diagnostic("click to repainted menu ms · "+Object.entries(clicks).map(([id,ms])=>id+" "+Math.round(ms)).join(", "));
  assert.deepEqual(held[1],held[0],"a second look through them leaves nothing behind");
  assert.equal((await wear("factory")).textures,plain.textures,"Factory gives the finish back");
  assert.deepEqual(await swatches(),grid,"swatches survive every menu rebuild unchanged");

  await run('control("page:career").click();frames(6)');
  const wall=new Map((await swatches()).map(s=>s.split(":")));
  for(const {id} of CAMOS.filter(c=>c.need)) assert.ok(wall.has(id),id+" is missing from Career");
  assert.equal(new Set(wall.values()).size,wall.size);
  assert.deepEqual(errors,[]);
});

// The proofs come from the same page a player sees, so each is captured as it is.
const proof={...ready,skip:ready.skip || !capture};
test("proof: both 3D finishes, turned until the receiver faces the player and brought close",proof,async t=>{
  const {run,mouse,shot,errors}=await lobby(t);
  await run('control("page:loadout").click();control("pane:finishes").click();frames(5)');
  const [x,y]=await run('(()=>{const b=one(".model").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height*.4];})()');
  for(const [id,name,turn,zoom] of [["alquds_gold",PROOFS[0],-150,-900],["damascus_obsidian",PROOFS[1],30,0]]) {
    await run(`control("finish:${id}").click();frames(5)`);
    await run(`one('[data-skin="${id}"]').scrollIntoView({block:"center"});frames(2)`);
    await mouse("mousePressed",x,y,{button:"left",clickCount:1});
    for(let i=1;i<=5;i++) await mouse("mouseMoved",x+turn*i/5,y,{button:"left",buttons:1});
    await mouse("mouseReleased",x+turn,y,{button:"left"});
    if(zoom) await mouse("mouseWheel",x,y,{deltaX:0,deltaY:zoom});
    await mouse("mouseMoved",3,3);
    // Let the turntable settle and the swatches printed from skins.webp arrive.
    await delay(1500);await run('control("pane:finishes").click();frames(15)');
    await run(`one('[data-skin="${id}"]').scrollIntoView({block:"center"});frames(2)`);
    await shot(name);
  }
  assert.deepEqual(errors,[]);
});

test("proof: Career and the Gunsmith side by side",proof,async t=>{
  const both=`[...document.querySelectorAll("iframe")].every(f=>{const document=f.contentDocument;return ${started};})`;
  const {run,shot,errors}=await lobby(t,"pair.html",both);
  const side=(n,find,act)=>`document.querySelectorAll("iframe")[${n}].contentDocument.querySelector('${find}')${act}`;
  const press=async(n,id)=>{
    const button=side(n,`.lobby [data-do="${id}"]`,"");
    for(let i=0;i<100 && !await run("!!"+button);i++) await delay(100);
    await run(button+".click()");
  };
  await press(0,"page:career");
  for(const id of ["page:loadout","pane:finishes","finish:alquds_gold"]) await press(1,id);
  await delay(4000);
  await press(1,"pane:finishes");
  // Career ends on the earned finishes, and the Gunsmith shows the ones every player has.
  await run(side(0,'canvas[data-skin="golden_olive"]','.parentElement.scrollIntoView({block:"end"})'));
  await run(side(1,'canvas[data-skin="midnight_tatreez"]','.parentElement.scrollIntoView({block:"start"})'));
  await delay(1500);
  await shot(PROOFS[2]);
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
