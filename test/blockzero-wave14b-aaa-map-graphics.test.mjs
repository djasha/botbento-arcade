import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { maps, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { pads } from "../src/games/blockzero/vehicles.js";
import { rooftops } from "../src/games/blockzero/flags.js";
import { dressLevel, dressingPlan, instanceDressing } from "../src/games/blockzero/dressing.js";
import { setTextureTier, textureQuality } from "../src/games/blockzero/assets.js";
import { createVramCache } from "../src/games/blockzero/vram-cache.js";
import { lightRig, patchMaterial } from "../src/games/blockzero/world.js";

const root = new URL("../public/blockzero/",import.meta.url);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Keep the actual quantized geometry, material slots and node matrices in Node.
// The Chromium test below exercises WebP decoding and the real GL programs.
loader.register(()=>({ name:"EXT_texture_webp",loadTexture:async()=>new THREE.Texture() }));
const atlases = new Map();
async function atlas(name) {
  if (!atlases.has(name)) {
    const bytes=readFileSync(new URL("tex/"+name+".glb",root));
    const {scene}=await loader.parseAsync(new Uint8Array(bytes).buffer,"");
    atlases.set(name,scene);
  }
  return atlases.get(name);
}

function intersects(b,x,y,z,r,h) {
  const dx=Math.max(0,b.min.x-x,x-b.max.x), dz=Math.max(0,b.min.z-z,z-b.max.z);
  return b.min.y<y+h && b.max.y>y+.01 && dx*dx+dz*dz<r*r;
}

// Check between grid points too. Use the walk spacing in buildNav and keep
// the upper level clear all the way to a drop or vault's landing.
function checkRoutes(bounds,route,collision,tag) {
  for (const a of route.values()) {
    if (!intersects(bounds,a.x,a.y,a.z,2.8,4.4)) continue;
    assert.ok(!intersects(bounds,a.x,a.y,a.z,.36,1.82),tag+" on nav node "+a.i);
    for (const j of a.to) {
      const b=route.get(j);
      if (!b) continue;
      const climb=a.hop?.has(j), drop=a.y-b.y>=1.6;
      const steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.24);
      let y=a.y;
      for (let k=1;k<=steps;k++) {
        const x=a.x+(b.x-a.x)*k/steps, z=a.z+(b.z-a.z)*k/steps;
        if (climb) y=Math.max(a.y,b.y);
        else if (!drop) y=collision.ground(x,y,z,.2,.46);
        assert.ok(!intersects(bounds,x,y,z,climb || drop ? .3 : .36,climb ? 1.24 : 1.82),
          tag+" on route "+a.i+" to "+j);
      }
    }
  }
}

// For the original packed palms and trees a whole-tree box projects the crown
// onto the road. Narrow-phase test the indexed triangles against the body.
function solidAt(mesh,index,matrix,[x,y,z],r,h) {
  const {index:indices,attributes:{position}}=mesh.geometry;
  const range=mesh.getGeometryRangeAt(mesh.getGeometryIdAt(index));
  const area=new THREE.Box3(new THREE.Vector3(x-r,y+.01,z-r),new THREE.Vector3(x+r,y+h,z+r));
  const t=new THREE.Triangle();
  for (let i=range.indexStart;i<range.indexStart+range.indexCount;i+=3) {
    t.a.fromBufferAttribute(position,indices.getX(i)).applyMatrix4(matrix);
    t.b.fromBufferAttribute(position,indices.getX(i+1)).applyMatrix4(matrix);
    t.c.fromBufferAttribute(position,indices.getX(i+2)).applyMatrix4(matrix);
    if (area.intersectsTriangle(t)) return true;
  }
  return false;
}

const coverage={
  testsite:["ac_unit","duct_square"],depot:["power_box","ac_unit"],skydeck:["utility_box","security_light"],
  spiredistrict:["apartments_facade","window_shutter"],
  neorebirth:["overhead_crane","forklift","sandbags","military_crate","security_camera","duct_round","street_lamp"],
  neonquay:["overhead_crane","container_open","street_lamp","wall_cables","ac_unit"],
  chromehelix:["utility_box","security_camera","duct_square","duct_round","fire_escape","ac_unit"],
  canyonoutpost:["power_poles","flood_light","barrel","generator"],
  coastalmeridian:["forklift","power_poles","fire_escape","generator"],
  froststation:["cliff_ledge","cliff_boulders","generator","ammo_box","pipes","flood_light"],
  citadelruins:["cliff_ledge","desert_trees","shrub","window_shutter","sandbags"],
  verdantnexus:["ac_unit","duct_square","utility_box","flood_light","security_light"],
};

function size(plan) {
  return [...plan.values()].flatMap(models=>[...models.values()]).flat().length;
}
for (const {id} of maps()) test(id+" uses tiered instancing and leaves spawns, pads and navigation clear",async t=>{
  const {manifest,nav,collision}=mapWorld(id), original=JSON.stringify(manifest);
  const route=new Map(nav.nodes.map(p=>[p.i,p]));
  const plan=dressingPlan(manifest,"high"), low=size(dressingPlan(manifest,"low")), medium=size(dressingPlan(manifest,"medium"));
  assert.ok(low>0 && low<medium && medium<size(plan));
  assert.deepEqual(dressingPlan(manifest,"ultra"),plan);
  const group=new THREE.Group(), handles=[];
  for (const [name,models] of plan) {
    const source=await atlas(name);
    for (const key of models.keys()) assert.ok(source.getObjectByName(key)?.geometry,name+"/"+key);
    handles.push(instanceDressing(group,source,manifest,models,true));
  }
  for (const key of coverage[id]) assert.ok(group.getObjectByName(key),id+" missing "+key);
  const draws=group.children.length;
  assert.equal(new Set(group.children.map(o=>o.geometry)).size,draws);
  assert.ok(draws<=20 && group.children.every(o=>o.isInstancedMesh));
  assert.equal(group.children.reduce((n,o)=>n+o.count,0),size(plan));
  const triangles=group.children.reduce((n,o)=>n+o.count*o.geometry.index.count/3,0);
  assert.ok(triangles<=210000);
  const releases=[];
  if (!manifest.night && !manifest.landscape) {
    releases.push(dressLevel(group,await atlas(id),id,manifest.props));
    if (manifest.detail || id==="testsite") releases.push(dressLevel(group,await atlas(id+"-detail"),id,manifest.detail,true));
    if (manifest.fixtures) releases.push(dressLevel(group,await atlas(id==="testsite"?"testsite-detail":id),id,manifest.fixtures,true));
  }
  const starts=Object.values(manifest.spawns).flat(), vehicles=pads[id]??[];
  const banners=rooftops[id].map(([x,y,z,yaw])=>
    new THREE.Box3(new THREE.Vector3(-3.11,0,-.16),new THREE.Vector3(3.11,2.04,.16))
      .applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x,y,z)));
  const matrix=new THREE.Matrix4(), bounds=new THREE.Box3();
  for (const mesh of group.children) {
    const packed=mesh.isBatchedMesh;
    for (let i=0;i<(packed?mesh.instanceCount:mesh.count);i++) {
      mesh.getMatrixAt(i,matrix);
      assert.ok(matrix.elements.every(Number.isFinite) && matrix.determinant()>0);
      if (packed) mesh.getBoundingBoxAt(mesh.getGeometryIdAt(i),bounds);
      else bounds.copy(mesh.geometry.boundingBox);
      bounds.applyMatrix4(matrix);
      const tag=id+" "+mesh.name+" "+i;
      assert.ok(!bounds.isEmpty() && [...bounds.min,...bounds.max].every(Number.isFinite),tag);
      function clear(p,r,h) {
        if (!intersects(bounds,...p.slice(0,3),r,h)) return;
        assert.ok(packed && !solidAt(mesh,i,matrix,p,r,h),tag+" overlaps "+p);
      }
      for (const p of starts) clear(p,packed ? .36 : 1.36,1.82);
      vehicles.forEach((p,j)=>clear(p,j?2.65:2.2,j?2.95:2.1));
      if (!packed) {
        assert.ok(!banners.some(b=>b.intersectsBox(bounds)),tag+" overlaps a rooftop banner");
        checkRoutes(bounds,route,collision,tag);
        vehicles.forEach((p,j)=>clear(p,j?4.8:2.25,j?45:2.3));
      }
    }
  }
  const fixtures=group.children.slice(0,draws), disposed=new Set();
  for (const o of fixtures) for (const resource of [o,o.material]) resource.addEventListener("dispose",()=>disposed.add(resource));
  const before=fixtures.map(o=>o.instanceMatrix.array.slice());
  for (const h of handles) {
    h.update({intersectsBox:box=>box.min.x>0});
    h.update({intersectsBox:()=>true});
    h.dispose();
  }
  fixtures.forEach((o,i)=>{
    assert.deepEqual(o.instanceMatrix.array,before[i]);
    assert.ok(disposed.has(o) && disposed.has(o.material));
  });
  releases.forEach(release=>release());
  assert.equal(group.children.length,0);
  assert.equal(JSON.stringify(manifest),original);
  t.diagnostic(id+" — "+[low,medium,size(plan)].join("/")+" instances, "+draws+" geometry batches, "+triangles+" triangles before culling");
});

test("a newly authored spawn excludes the entire rotated prop footprint",()=>{
  const {manifest}=mapWorld("chromehelix");
  const plan=dressingPlan({...manifest,spawns:{ffa:[[17,2.5,3.5]]}},"high");
  assert.ok(size(plan)<size(dressingPlan(manifest,"high")));
});

test("evicting one map preserves a shared prop atlas until the last owner leaves",async()=>{
  const cache=createVramCache({maxMaps:2}), depot=await atlas("depot");
  const {geometry,material}=depot.getObjectByName("forklift");
  const resources=[geometry,material,material.map,material.normalMap,material.roughnessMap];
  const disposed=new Set();
  for (const r of resources) r.addEventListener("dispose",()=>disposed.add(r));
  cache.putMap("depot",{props:depot});
  const island=cache.putMap("neorebirth",{dressing:{}});
  island.dressing.depot=depot;
  cache.putMap("skydeck",{});
  assert.equal(disposed.size,0);
  cache.clear();
  assert.equal(disposed.size,resources.length);
});

test("quality follows the hardware cap across cached maps and shader uniforms",()=>{
  const t=new THREE.Texture(), textures=Array.from({length:4},()=>new THREE.Texture());
  const group=new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({
    map:textures[0],normalMap:textures[1],roughnessMap:textures[2],
  })),new THREE.Mesh(new THREE.BoxGeometry(),new THREE.ShaderMaterial({uniforms:{plate:{value:textures[3]}}})));
  const rt=new THREE.WebGLRenderTarget(4,4);
  for (const [tier,max,result] of [["low",16,2],["medium",16,4],["high",16,8],["ultra",16,8],["high",3,3],["low",0,1]]) {
    const renderer={capabilities:{getMaxAnisotropy:()=>max}};
    setTextureTier(renderer,tier);
    textureQuality(renderer,group,t,rt.texture);
    for (const map of [t,...textures]) {
      assert.equal(map.anisotropy,result);
      assert.equal(map.minFilter,THREE.LinearMipmapLinearFilter);
    }
    assert.equal(rt.texture.anisotropy,1);
  }
  rt.dispose();
});

test("surface patches affect the PBR normal before lighting and preserve the dry stone variant",()=>{
  const material=new THREE.MeshStandardMaterial({normalMap:new THREE.Texture()});
  const shader=coast=>{
    const code={...THREE.ShaderLib.standard,uniforms:{}};
    patchMaterial(material,lightRig(),{key:"road",detail:true,coast}).onBeforeCompile(code);
    return code.fragmentShader;
  };
  const coast=shader(true);
  assert.match(coast,/mapN.xy=.*slope.*puddle/);
  assert.match(coast,/skyLight,film/);
  assert.ok(coast.indexOf("float puddle")<coast.indexOf("#include <lights_fragment_begin>"));
  assert.doesNotMatch(shader(false),/puddle|skyLight,film/);
});

test("both CC0 panoramas ship in 2:1 longitude and latitude projection",()=>{
  for (const id of ["neorebirth","spiredistrict"]) {
    const b=readFileSync(new URL("maps/"+id+"/sky.webp",root));
    assert.equal(b.toString("ascii",8,16),"WEBPVP8 ");
    assert.deepEqual([26,28].map(i=>b.readUInt16LE(i)&16383),[2048,1024]);
    assert.ok(b.length<200000);
  }
});

// Point BZ_PLAYWRIGHT at a local Playwright ESM entry, as in the other browser
// tests. Set BZ_WAVE14B_CAPTURE=1 to regenerate the full-size proof frames.
const cameras={
  neorebirth:[-30.3,10.68,59,-16,6.4,29,64],
  neonquay:[26.48,1.7,21.38,15,4.9,33,70],
  chromehelix:[-6.59,6.2,9.3,0,6.1,0,73],
  froststation:[26,4.26,23,17,4.7,12,64],
  citadelruins:[-3.2,4.77,17,-5,6.5,-7,62],
  canyonoutpost:[-39,10.63,-7.85,-23,7.45,-11.75,63],
  coastalmeridian:[36,6.78,13,21,7.46,26,65],
};
const entry=`
import * as THREE from "three";
import {mapWorld} from "/src/games/blockzero/maps/registry.js";
import {loadMapArt,forgetMapArt,setArtBudget} from "/src/games/blockzero/assets.js";
import {createVramCache} from "/src/games/blockzero/vram-cache.js";
import {createTheatre} from "/src/games/blockzero/theatre.js";
import {createMatch} from "/src/games/blockzero/sim.js";
import {dressingPlan} from "/src/games/blockzero/dressing.js";
import * as lighting from "/src/games/blockzero/quality.js";
const cache=createVramCache({maxMaps:2,onEvict:(_,id)=>forgetMapArt(id)});
const renderer=new THREE.WebGLRenderer(), gl=renderer.getContext();
const gpu=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
if(!gpu.includes("SwiftShader")) throw Error(gpu);
document.body.appendChild(renderer.domElement);
renderer.shadowMap.type=THREE.PCFShadowMap;
window.checkMap=async ({id,view,capture})=>{
  const world=mapWorld(id), {manifest}=world;
  const art=await cache.loadMap(id,()=>loadMapArt(id,manifest));
  cache.pinMap(id);
  const stage={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(60,16/9,.05,900),renderer,setDraw(){}};
  const theatre=createTheatre({stage,world,art,lighting,settings:{graphics:"high",aa:"smaa",shadows:true,bloom:true}});
  const match=createMatch({world,mode:"tdm",size:2});
  for(const p of match.list) p.alive=false;
  theatre.attach(match,-1);
  function draw(width) {
    renderer.setSize(width,width*9/16);
    theatre.post.resize();
    theatre.capture();
    theatre.render(.12,{mode:"menu",place(c){
      const [from,to]=manifest.cameras.menu;
      c.position.fromArray(view??from);
      c.lookAt(...(view?view.slice(3,6):to));
      c.fov=view?.[6]??60;
    }});
    theatre.hands.scene.visible=false;
    theatre.post();
    if(gl.getError()!==gl.NO_ERROR) throw Error("Invalid WebGL frame on "+id);
  }
  draw(160);
  if(Object.keys(art.dressing).length) throw Error("fixture load before first frame");
  await theatre.map.details.start();
  const group=theatre.map.group, plan=dressingPlan(manifest,"high");
  const fixtures=[...plan.values()].flatMap(models=>[...models.keys()].map(key=>group.getObjectByName(key)));
  if(fixtures.some(o=>!o?.isInstancedMesh)) throw Error("missing "+id+" instances");
  const limit=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  for(const o of fixtures) for(const t of [o.material.map,o.material.roughnessMap,o.material.normalMap]) {
    if(t && t.anisotropy!==limit) throw Error("unfiltered "+o.name);
  }
  renderer.compile(stage.scene,stage.camera);
  draw(capture?1920:320);
  const {calls,triangles}=renderer.info.render;
  const image=capture?renderer.domElement.toDataURL("image/webp",.955):null;
  let disposed=0;
  for(const mesh of fixtures) mesh.addEventListener("dispose",()=>disposed++);
  theatre.dispose();
  theatre.post.dispose();
  if(group.parent || stage.scene.environment || disposed!==fixtures.length) throw Error("map leaked "+id);
  return {image,calls,triangles};
};
setArtBudget("high");
window.release=()=>{cache.clear();renderer.dispose()};`;

test("SwiftShader renders and releases all eleven theatres with shared post-frame atlases",
  {skip:!process.env.BZ_PLAYWRIGHT,timeout:420000},async t=>{
    const {build}=await import("vite");
    const {chromium}=await import(process.env.BZ_PLAYWRIGHT);
    const {output}=await build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"wave14b"'},
      plugins:[{name:"wave14b",resolveId:id=>id==="check"?"\0check":null,load:id=>id==="\0check"?entry:null}],
      build:{write:false,copyPublicDir:false,minify:false,target:"es2022",
        rolldownOptions:{input:"check",output:{entryFileNames:"check.js"}}}});
    const bundle=new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
    const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN,
      env:{...process.env,LIBGL_ALWAYS_SOFTWARE:"1"},
      args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
        "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox"]});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    const errors=[], requests=new Map();
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error" || /WebGL: INVALID|GL_INVALID/.test(m.text())) errors.push(m.text());});
    page.on("response",r=>{if(!r.ok()) errors.push(r.url()+" "+r.status());});
    page.on("requestfailed",r=>errors.push(r.url()));
    await page.route("**/*",route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==="/") return route.fulfill({contentType:"text/html",body:'<!doctype html><body><script type="module" src="/check.js"></script>'});
      if(bundle.has(path)) return route.fulfill({contentType:"text/javascript",body:bundle.get(path)});
      if(!path.startsWith("/blockzero/")) return route.fulfill({status:404});
      requests.set(path,1+(requests.get(path)??0));
      return route.fulfill({path:"public"+path});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>typeof window.checkMap==="function");
    const shots=new URL("../docs/performance/blockzero-wave14b/",import.meta.url);
    for(const id of [...Object.keys(cameras),"depot","skydeck","testsite","spiredistrict"]) {
      const capture=process.env.BZ_WAVE14B_CAPTURE==="1" && !!cameras[id];
      const result=await page.evaluate(args=>window.checkMap(args),{id,view:cameras[id],capture});
      assert.deepEqual(errors,[]);
      assert.ok(result.calls>0 && result.calls<=105,id+" "+result.calls+" calls");
      t.diagnostic(id+" — "+result.calls+" draws, "+result.triangles+" triangles including shadows and post");
      if(id==="chromehelix") for(const name of ["depot","skydeck","spiredistrict"]) {
        assert.equal(requests.get("/blockzero/tex/"+name+".glb"),1,name+" downloaded twice on adjacent maps");
      }
      if(capture) {
        const b=Buffer.from(result.image.split(",")[1],"base64");
        const dimensions=b.toString("ascii",12,16)==="VP8X" ? [24,27].map(i=>b.readUIntLE(i,3)+1) :
          [26,28].map(i=>b.readUInt16LE(i)&16383);
        assert.deepEqual(dimensions,[1920,1080]);
        mkdirSync(shots,{recursive:true});
        writeFileSync(new URL(id+"-aaa.webp",shots),b);
      }
    }
    await page.evaluate(()=>window.release());
    assert.deepEqual(errors,[]);
  });
