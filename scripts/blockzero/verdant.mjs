// CPU authoring companion for verdant.py. The client derives this same graph
// on load. The public file uses contiguous ids so tools can follow every arc.
import {readFileSync,writeFileSync,mkdirSync,realpathSync} from "node:fs";
import {homedir} from "node:os";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {deflateRawSync} from "node:zlib";
import {arenas} from "../../src/games/blockzero/maps/catalog.js";
import {buildNav} from "../../src/games/blockzero/nav.js";
import {createCollision} from "../../src/games/blockzero/collision.js";

const id="verdantnexus", root=new URL("../../",import.meta.url);
const scratch=homedir()+"/.cache/botbento-scratch/verdant18b";
const file=(map,name)=>new URL("public/blockzero/maps/"+map+"/"+name,root);
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const write=(name,data)=>writeFileSync(file(id,name),JSON.stringify(data)+"\n");

function packLayouts() {
  const all=arenas.map(map=>read(file(map,"manifest.json")));
  // Use the existing column codec to retain exact JSON numbers and key order.
  function columns(v) {
    if (!v || typeof v!=="object") return v;
    if (!Array.isArray(v)) return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,columns(x)]));
    if (v.length>3 && v.every(r=>Array.isArray(r) && r.length===v[0].length && r.length>1))
      return {$:v[0].map((_,i)=>columns(v.map(r=>r[i])))};
    return v.map(columns);
  }
  const data=deflateRawSync(JSON.stringify(columns(all)),{level:9,memLevel:9}).toString("base64");
  const path=new URL("src/games/blockzero/maps/extra-maps.js",root);
  const src=readFileSync(path,"utf8");
  if (!src.includes("const table =")) throw Error("Expected the column decoder in extra-maps.js");
  writeFileSync(path,src.replace(/atob\("[^"]+"/,()=>`atob("${data}"`));
  console.log("Bundled layouts",data.length,"base64 bytes");
}

function spawnPools(layout,col) {
  const pads=Object.values(layout.vehicles).flat(), pool=[];
  for (let x=-264;x<=264;x+=6) for (let z=-264;z<=264;z+=6) {
    if (x>-113 && z>=196 || col.blocked(x,0,z,2,2,.01) || col.ceiling(x,.01,z,1.6)!==Infinity) continue;
    if (pads.some(([a,,b])=>Math.hypot(x-a,z-b)<11)) continue;
    if (layout.hardpoints.some(({p:[a,,b]})=>Math.hypot(x-a,z-b)<12)) continue;
    if (layout.detail.some(([k,a,,b,,height])=>Math.hypot(x-a,z-b)<(
      k==="jacaranda"?height*.66+2:k==="fern"?2:k==="boulder"?height+2:k==="maglevLight"?4:height*.24+2))) continue;
    if ([[0,0],[2,0],[-2,0],[0,2],[0,-2]].some(([u,v])=>col.ground(x+u,0,z+v,0,.5)!==0)) continue;
    pool.push({point:[x,0,z,x<0?-90:90],dist:Infinity});
  }
  function spread(count,ok) {
    const choices=pool.filter(({point:[x,,z]})=>ok(x,z));
    return Array.from({length:count},()=>{
      const {point,dist}=choices.reduce((a,b)=>a.dist>=b.dist?a:b);
      if (dist<6) throw Error("Spawn spacing "+dist);
      const [x,,z]=point;
      for (const item of pool) item.dist=Math.min(item.dist,Math.hypot(x-item.point[0],z-item.point[2]));
      return point;
    });
  }
  // Keep the smaller team modes in fighting distance of the central streets.
  const alpha=spread(60,(x,z)=>x<-17 && x>=-114 && Math.abs(z)<=105);
  const bravo=spread(60,(x,z)=>x>17 && x<=114 && Math.abs(z)<=105);
  const ffa=[...spread(16,x=>Math.abs(x)<18),...alpha,...bravo];
  for (const item of pool) if (item.dist>0) item.dist=Infinity;
  const drops=spread(128,()=>true);
  return {alpha,bravo,ffa,br:drops,resurgence:drops};
}

function layoutMap(path) {
  const layout=read(path), col=createCollision(layout.colliders,layout.size);
  layout.spawns=spawnPools(layout,col);
  layout.domination=layout.hardpoints.slice(0,3);
  write("manifest.json",layout);
  packLayouts();
  console.time("buildNav");
  const nav=buildNav(layout,col);
  console.timeEnd("buildNav");
  const graph=nav.export(), ids=new Map(nav.nodes.map((p,i)=>[p.i,i]));
  const incoming=graph.nodes.map(()=>[]);
  let edges=0;
  for (const [i,row] of graph.nodes.entries()) {
    row[5]=row[5].map(n=>ids.get(n));
    for (const j of row[5]) incoming[j].push(i);
    edges+=row[5].length;
  }
  for (const links of [incoming,graph.nodes.map(n=>n[5])]) {
    const reached=new Set([0]);
    for (const i of reached) for (const j of links[i]) reached.add(j);
    if (reached.size!==links.length) {
      const lost=graph.nodes.filter((n,i)=>!reached.has(i));
      console.log("Disconnected",lost.length,lost.slice(0,12).map(row=>row.slice(0,3)));
      throw Error("Check return routes");
    }
  }
  write("navmesh.json",graph);
  console.log("Graph",graph.nodes.length,"nodes",edges,"links",layout.colliders.length,"colliders");
}

if (process.argv[2]==="--vehicles") await depotModels();
else if (process.argv[2]==="--capture") await capture();
else if (process.argv[2]==="--pack") packLayouts();
else layoutMap(process.argv[2]??scratch+"/layout.json");

// Exercise the shipping theatre, post effects, streamed models, vehicles and
// shader paths entirely in memory. No network, display server or hardware GL.
async function capture() {
  const {build}=await import("vite");
  const {chromium}=createRequire(import.meta.url)("playwright");
  const sharp=createRequire(realpathSync(execFileSync("which",["gltf-transform"],{encoding:"utf8"}).trim()))("sharp");
  const output="docs/performance/blockzero-wave18b/";
  const shots={
    "aerial":[186,226,301,-12,2,10,68],
    "city-street":[-.1,1.88,22,1.55,7.4,-14,69],
    "interior":[-39.6,1.63,-31.3,-27,1.78,-34,79],
    "forest-ridge":[-185,8.18,-151.5,-151,11,-125,67],
    "biodome-harbor":[113,14,222,162,3,132,54],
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
  if(!device.includes("SwiftShader")) throw Error("Expected SwiftShader");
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
    if(!stage.scene.getObjectByName("Scenery") || !stage.scene.getObjectByName("Palestinian flags"))
      throw Error("Incomplete scenery");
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
      const {triangles,calls}=renderer.info.render;
      return {image,triangles,calls};
    };
    window.release=()=>theatre.dispose();
    return device;
  };`;
  const {output:files}=await build({
    configFile:false,logLevel:"error",base:"./",define:{__ART_VERSION__:'"verdant"'},
    plugins:[{name:"capture",resolveId:k=>k==="check"?"\0check":null,load:k=>k==="\0check"?entry:null}],
    build:{write:false,copyPublicDir:false,minify:false,target:"es2022",
      rolldownOptions:{input:"check",output:{entryFileNames:"check.js"}}},
  });
  const bundle=Object.fromEntries(files.map(f=>["/"+f.fileName,f.code??f.source]));
  mkdirSync(scratch,{recursive:true});
  process.env.TMPDIR=scratch;
  process.env.LIBGL_ALWAYS_SOFTWARE="1";
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,
    args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
      "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage",
      "--disable-background-networking"]});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.stack));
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
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>typeof window.setup==="function");
    console.log(id,await page.evaluate(id=>window.setup(id),id));
    for(const [key,v] of Object.entries(shots)) {
      // Warm the shaders and shadow maps before collecting frame statistics.
      if(key==="aerial") await page.evaluate(v=>{window.draw(v);},v);
      const {image:url,triangles,calls}=await page.evaluate(v=>window.draw(v),v);
      if(errors.length) throw Error(errors.join("\n"));
      const bytes=Buffer.from(url.split(",")[1],"base64");
      const {width,height}=await sharp(bytes).metadata();
      if(triangles>=240000) throw Error(key+" above High budget at "+triangles+" triangles");
      if(width!==1920 || height!==1080) throw Error("Wrong viewport");
      const path=output+id+"-"+key+".webp";
      writeFileSync(path,bytes);
      console.log(path,width,height,bytes.length,triangles,"triangles",calls,"draws");
      if(key==="aerial") await sharp(bytes).resize(864,486).extract({left:0,top:84,width:864,height:268})
        .webp({quality:87}).toFile("public/blockzero/maps/"+id+"/preview.webp");
    }
    await page.evaluate(()=>window.release());
    if(errors.length) throw Error(errors.join("\n"));
    console.log("No browser, HTTP or WebGL errors.");
  } finally {
    await browser.close();
  }
}

// Bake the parked reserve vehicles directly from the game's Cyber-Rover and
// Cyber-Heli models. Discard transient shadows, damage and exhaust effects.
async function depotModels() {
  const {Scene,Vector3,Matrix3}=await import("three");
  const {vehicleView}=await import("../../src/games/blockzero/vehicle-mesh.js");
  const scene=new Scene(), view=vehicleView(scene,null,{}, {ground:()=>0},null);
  view.update([false,true].map(air=>({air,x:0,y:0,z:0,padY:0,yaw:0,roll:0,pitch:0,
    speed:0,hp:420,maxHp:420,team:null})),null,0,.5,0);
  scene.updateMatrixWorld(true);
  const parked=view.models.map(model=>{
    const meshes=[];
    model.root.traverseVisible(mesh=>{
      if(!mesh.isMesh || mesh.material.transparent) return;
      const {position,normal,color}=mesh.geometry.attributes;
      const directions=new Matrix3().getNormalMatrix(mesh.matrixWorld);
      const vertices=[],normals=[],colors=[];
      for(let i=0;i<position.count;i++) {
        vertices.push(new Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).toArray());
        normals.push(new Vector3().fromBufferAttribute(normal,i).applyNormalMatrix(directions).toArray());
        colors.push(new Vector3().fromBufferAttribute(color,i).toArray());
      }
      meshes.push({light:!!mesh.material.isMeshBasicMaterial,vertices,normals,colors,index:[...mesh.geometry.index.array]});
    });
    return meshes;
  });
  view.dispose();
  writeFileSync(scratch+"/vehicles.json",JSON.stringify(parked));
}
