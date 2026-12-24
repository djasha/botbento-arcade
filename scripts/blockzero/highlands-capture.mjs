// Capture the shipping WebGL theatre entirely in memory, without a dev server.
// Use Playwright from the art workstation, not a dependency of the game.
import {createRequire} from "node:module";
import {mkdirSync,realpathSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {build} from "vite";

const {chromium}=createRequire(import.meta.url)("playwright");
const sharp=createRequire(realpathSync(execFileSync("which",["gltf-transform"],{encoding:"utf8"}).trim()))("sharp");
const output="docs/performance/blockzero-maps10-11/";
const shots={
  froststation:{outpost:[-9,6,28,3,7,0,55],peaks:[22,6,6,32,8,-14,58]},
  citadelruins:{keep:[8,5,-6,0,8,-24,62],square:[-4.7,4.5,14,2,5,-2,65]},
  testsite:{"upgraded-vista":[2,4.8,11,-15,5,-4,60]},
  depot:{"upgraded-vista":[4,4,10,-9,4,-7,62]},
  skydeck:{"upgraded-vista":[5,5,14,-12,5,-1,60]},
};
const entry=`
import * as THREE from "three";
import {mapWorld} from "/src/games/blockzero/maps/registry.js";
import {createTheatre} from "/src/games/blockzero/theatre.js";
import {loadMapArt,setArtBudget} from "/src/games/blockzero/assets.js";
import {createMatch} from "/src/games/blockzero/sim.js";
import * as lighting from "/src/games/blockzero/quality.js";

const renderer=new THREE.WebGLRenderer({powerPreference:"low-power"});
const gl=renderer.getContext();
const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
if (!device.includes("SwiftShader")) throw Error("Expected SwiftShader");
document.body.appendChild(renderer.domElement);
renderer.setSize(1920,1080);
renderer.shadowMap.type=THREE.PCFShadowMap;
window.setup=async id=>{
  const world=mapWorld(id);
  setArtBudget("high");
  const art=await loadMapArt(id,world.manifest);
  const stage={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(62,16/9,.05,900),renderer,setDraw(){}};
  const theatre=createTheatre({stage,world,art,lighting,high:true,
    settings:{graphics:"high",aa:"smaa",shadows:true,bloom:true}});
  const match=createMatch({world,mode:"tdm",size:2});
  for(const p of match.list) p.alive=false;
  theatre.attach(match,-1);
  theatre.post.resize();
  await theatre.map.details.start();
  window.draw=v=>{
    theatre.capture();
    theatre.render(.12,{mode:"menu",place(c){
      c.position.set(...v.slice(0,3));
      c.fov=v[6];
      c.aspect=16/9;
      c.lookAt(...v.slice(3,6));
    }});
    theatre.hands.scene.visible=false;
    theatre.post();
    const image=renderer.domElement.toDataURL("image/webp",.955);
    const error=gl.getError();
    if(error) throw Error("WebGL error "+error);
    return image;
  };
  window.release=()=>theatre.dispose();
  return device;
};`;
const {output:files}=await build({
  configFile:false,logLevel:"error",base:"./",define:{__ART_VERSION__:'"highlands"'},
  plugins:[{name:"capture",resolveId:id=>id==="check"?"\0check":null,load:id=>id==="\0check"?entry:null}],
  build:{write:false,copyPublicDir:false,minify:false,target:"es2022",
    rolldownOptions:{input:"check",output:{entryFileNames:"check.js"}}},
});
const bundle=Object.fromEntries(files.map(f=>["/"+f.fileName,f.code??f.source]));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
    "--disable-dev-shm-usage","--disable-background-networking"]});
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" || /WebGL: INVALID/.test(m.text())) errors.push(m.text());});
  page.on("response",r=>{if(!r.ok()) errors.push(r.status()+" "+r.url());});
  page.on("requestfailed",r=>errors.push(r.url()));
  await page.route("**/*",route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/") return route.fulfill({contentType:"text/html",
      body:'<!doctype html><body style="margin:0"><script type="module" src="/check.js"></script>'});
    if(bundle[path]) return route.fulfill({contentType:"text/javascript",body:bundle[path]});
    if(path.startsWith("/blockzero/")) return route.fulfill({path:"public"+path});
    return route.fulfill({status:404});
  });
  mkdirSync(output,{recursive:true});
  for(const [id,views] of Object.entries(shots)) {
    if(process.argv[2] && id!==process.argv[2]) continue;
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>typeof window.setup==="function");
    console.log(id,await page.evaluate(id=>window.setup(id),id));
    for(const [key,v] of Object.entries(views)) {
      const url=await page.evaluate(v=>window.draw(v),v);
      if(errors.length) throw Error(errors.join("\n"));
      const bytes=Buffer.from(url.split(",")[1],"base64");
      const {width,height}=await sharp(bytes).metadata();
      if(width!==1920 || height!==1080) throw Error("Wrong viewport");
      const path=output+id+"-"+key+".webp";
      writeFileSync(path,bytes);
      console.log(path,width,height,bytes.length);
      if(key==="outpost" || key==="square") {
        await sharp(bytes).resize(864,486).extract({left:0,top:84,width:864,height:268})
          .webp({quality:87}).toFile("public/blockzero/maps/"+id+"/preview.webp");
      }
    }
    await page.evaluate(()=>window.release());
  }
  if(errors.length) throw Error(errors.join("\n"));
  console.log("No browser, HTTP or WebGL errors.");
} finally {
  await browser.close();
}
