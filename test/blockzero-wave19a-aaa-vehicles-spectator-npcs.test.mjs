import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createTheatre } from "../src/games/blockzero/theatre.js";
import { vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { createCivilians } from "../src/games/blockzero/civilians.js";
import { matchArt, prepareAssets, loadMapArt } from "../src/games/blockzero/assets.js";
import { hasMap, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";

const root=new URL("../public/blockzero/",import.meta.url);
const data=await readFile(new URL("tex/vehicles.glb",root));
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Decode all binary geometry. WebP pixels are checked in the browser captures.
loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>new T.Texture()}));
const {scene:vehicles}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),"");
const world=mapWorld("neorebirth");
const count=root=>{let n=0;root.traverseVisible(m=>{if(m.isMesh)n++;});return n;};
const repeat=(n,fn)=>{ for(let i=0;i<n;i++) fn(i); };

test("the complete motor pool fits in 480 kB with shared PBR maps and metre-scale pivots",()=>{
  assert.ok(data.length<480000);
  const json=JSON.parse(data.toString("utf8",20,20+data.readUInt32LE(12)));
  assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.equal(json.images.length,4);
  const names=["rover_body","rover_wheel_fl","rover_wheel_fr","rover_wheel_rl","rover_wheel_rr","rover_lights","rover_nitro",
    "heli_body","heli_rotor_main","heli_rotor_tail","heli_lights","heli_jets"];
  const bounds=new T.Box3();
  for(const name of names) {
    const part=vehicles.getObjectByName(name);
    assert.ok(part?.isMesh,name);
    const {geometry:g,material:m}=part,{position,normal,uv}=g.attributes;
    assert.ok(g.index.count>=100 && g.index.array.every(i=>i<position.count));
    for(const a of [position,normal,uv]) {
      assert.equal(a.count,position.count,name);
      assert.ok(a.array.every(Number.isFinite),name);
    }
    for(let i=0;i<normal.count;i++) {
      assert.ok(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<.015,name);
      assert.ok(uv.getX(i)>=0 && uv.getX(i)<=1 && uv.getY(i)>=0 && uv.getY(i)<=1);
    }
    if(name.endsWith("body")) {
      assert.ok(m.map && m.normalMap && m.roughnessMap && m.metalnessMap && m.emissiveMap);
      assert.ok(g.index.count>29000);
    }
    if(name.startsWith("rover_") && !name.endsWith("nitro")) bounds.expandByObject(part,true);
    if(name.includes("wheel")) assert.ok(Math.abs(new T.Box3().setFromObject(part,true).min.y)<.005);
  }
  const size=bounds.getSize(new T.Vector3());
  assert.ok(Math.abs(size.x-2.1)<.19 && Math.abs(size.y-1.65)<.04 && Math.abs(size.z-4.2)<.18);
});

test("instanced suspension, rotor pivots, lightbar, wash and jets survive movement, damage and disposal",()=>{
  const scene=new T.Scene(),calls={engine:0,clink:0,dust:0};
  const fx=Object.fromEntries(Object.keys(calls).map(k=>[k,()=>calls[k]++]));
  const fleet=vehicleView(scene,null,fx,{ground:()=>0},world.id,vehicles);
  const [car,heli]=createMatch({world,size:1}).vehicles;
  Object.assign(car,{x:0,y:0,z:0,yaw:0,speed:12,hp:94});
  Object.assign(heli,{x:5,y:1,padY:0,z:0,yaw:0,team:1,hp:85});
  const step=i=>fleet.update([car,heli],null,1/60,i/60,8);
  step(0);
  const [r,h]=fleet.models;
  assert.equal(r.tyres.count,4); assert.ok(r.tyres.isInstancedMesh);
  assert.equal(r.flare.visible,false); assert.ok(h.flare.visible);
  const start=r.tyres.instanceMatrix.array.slice();
  car.boost=true;
  repeat(90,i=>{ car.yaw+=.014; heli.y+=.027; step(i); });
  for(const w of r.wheels) {
    assert.ok(w.rotation.x < -30);
    assert.ok(w.position.z<0 ? w.rotation.y>.05 : w.rotation.y===0);
    assert.ok(Math.abs(w.position.y-.435)<.001);
  }
  assert.notDeepEqual(r.tyres.instanceMatrix.array,start);
  assert.ok(r.tyres.instanceMatrix.array.every(Number.isFinite));
  assert.ok(r.flare.visible && r.flare.scale.z>.7 && h.jets.visible && h.wash.visible);
  assert.ok(h.main.rotation.y>20 && h.tail.rotation.x>60 && !h.flare.visible);
  assert.ok(r.alarm.visible && h.alarm.visible && Object.values(calls).every(n=>n>0));
  car.hp=500; heli.hp=420; car.boost=false;
  repeat(60,step);
  assert.ok(!r.alarm.visible && !h.alarm.visible);
  assert.ok(count(r.root)<=4 && count(h.root)<=5);
  let freed=false;
  vehicles.getObjectByName("rover_body").geometry.addEventListener("dispose",()=>{freed=true;});
  fleet.dispose(); assert.equal(freed,false,"map cache owns the GLB"); assert.equal(scene.children.length,0);
});

test("offline vehicles retain curved fairings, independent axles and both rotors",()=>{
  const scene=new T.Scene(),fleet=vehicleView(scene,null,{},world.collision,world.id);
  fleet.update(createMatch({world,size:1}).vehicles,null,.016,0,9);
  for(const m of fleet.models) {
    assert.ok(m.shell.children[0].geometry.attributes.position.count>250);
    assert.ok(m.main ? m.tail : m.wheels.length===4);
  }
  fleet.dispose(); assert.equal(scene.children.length,0);
  assert.equal(matchArt({},()=>assert.fail()),null);
});

const camera=new T.PerspectiveCamera(58,16/9,.05,200);
for(const id of ["neorebirth","neonquay","spiredistrict","coastalmeridian","citadelruins","verdantnexus"]) {
  test(id+" walkers stay on clear terrain and out of the simulation",()=>{
    // Exercise the future slug even before its map registration is merged.
    const city=id==="verdantnexus" && !hasMap(id) ? {...world,manifest:{...world.manifest,id}} : mapWorld(id);
    const scene=new T.Scene(),n=city.nav.nodes.length,spawns=JSON.stringify(city.manifest.spawns);
    const life=createCivilians({scene,world:city,tier:"high"});
    assert.ok(life.walkers.length>=10 && life.walkers.length<=18);
    assert.ok(life.batches.length<=3 && scene.children.length===life.batches.length);
    const w=life.walkers[0];
    camera.position.set(w.x+4,1.5,w.z+7);camera.lookAt(w.x+1,.95,w.z);camera.updateMatrixWorld();
    const before=w.d;
    repeat(160,i=>{
      life.update(.1,camera);
      if(i===0) assert.notEqual(w.d,before);
      for(const p of life.walkers) {
        assert.ok([p.x,p.y,p.z,p.yaw].every(Number.isFinite));
        assert.ok(!city.collision.blocked(p.x,p.y,p.z,.27,1.7,.05));
        assert.ok(Math.abs(city.collision.ground(p.x,p.y,p.z,.16,.12,false)-p.y)<.04);
        if(id==="spiredistrict") assert.ok(Math.abs(p.x)>6);
        if(id==="coastalmeridian") assert.ok(p.z < -6 || p.z > 10);
        if(id==="verdantnexus") {
          for (const a of [Math.abs(p.x),Math.abs(p.z)]) assert.ok(a>8 && a<110 && Math.abs(a-47)>4);
          assert.ok(Math.max(Math.abs(p.x),Math.abs(p.z))>16);
        }
        assert.equal(p.team,undefined); assert.equal(p.id,undefined);
      }
    });
    let disposed=0;
    for(const m of life.batches) {
      assert.ok(m.isInstancedMesh && m.frustumCulled && !m.matrixAutoUpdate);
      assert.ok(m.instanceMatrix.array.every(Number.isFinite));
      m.addEventListener("dispose",()=>disposed++);
    }
    assert.equal(new T.Raycaster().intersectObjects(scene.children).length,0);
    camera.position.set(5000,0,0);camera.updateMatrixWorld();life.update(.01,camera);
    assert.equal(count(scene),0);
    life.dispose(); assert.equal(scene.children.length,0); assert.equal(disposed,3);
    assert.equal(city.nav.nodes.length,n); assert.equal(JSON.stringify(city.manifest.spawns),spawns);
  });
}

test("gunfire, explosions and speeding vehicles start a bounded duck and escape, with one positional cue",()=>{
  const scene=new T.Scene();
  for(const reason of ["fire","explode","vehicle"]) {
    const life=createCivilians({scene,world}),w=life.walkers[1],cue=[];
    const {x,y,z}=w;
    life.react({type:"fire"});
    life.react({type:"vehicle",id:7});
    life.update(0,camera,[{hp:100,x,y,z,speed:3}]);
    life.react({type:"explode",x:x+24.1,y,z});
    assert.equal(w.panic,0);
    if(reason==="vehicle") life.update(0,camera,[{hp:100,x,y,z:z+4,speed:14}]);
    else life.react(reason==="fire"?{type:reason,ox:x,oy:y+1,oz:z+4}:{type:reason,x,y,z:z+4});
    life.update(.16,camera); assert.ok(w.duck>.8 && w.panic>0);
    life.drain(cue); life.drain(cue);
    assert.equal(cue.length,1); assert.equal(cue[0].own,false); assert.ok(Number.isFinite(cue[0].x));
    repeat(10,()=>life.update(.05,camera));
    assert.ok(w.z<z-1,"sprints away along the pavement");
    repeat(45,()=>life.update(.1,camera));
    assert.ok(!w.panic && w.duck<.01);
    life.dispose();
  }
});

test("low, motion reduction and non-urban maps allocate no pedestrians, including on a live settings change",()=>{
  const scene=new T.Scene();
  for(const options of [{tier:"low"},{reducedMotion:true},{world:mapWorld("depot")}]) {
    assert.equal(createCivilians({scene,world,...options}),null);
  }
  const theatre=createTheatre({stage:{scene,camera},world});
  assert.ok(theatre.civilians);
  theatre.configure({graphics:"low"}); assert.equal(theatre.civilians,null);
  theatre.configure({graphics:"high"}); assert.ok(theatre.civilians);
  theatre.configure({motion:false}); assert.equal(theatre.civilians,null);
  theatre.dispose();
});

// Serve production bytes in memory and run the real mesh decoder. Hold the
// atlas independently of geometry to exercise both orders of arrival.
function browser(t) {
  const requested=[],idle=new Map(),real=fetch,blocked=new Map();
  let ticket=0;
  function set(name,value) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
  set("window",globalThis); set("self",globalThis); set("__ART_VERSION__","qa");
  set("ProgressEvent",class {});
  set("requestAnimationFrame",fn=>setTimeout(fn,1));
  set("requestIdleCallback",fn=>{idle.set(++ticket,fn);return ticket;});
  set("cancelIdleCallback",id=>idle.delete(id));
  set("createImageBitmap",async()=>({width:4,height:4,close(){}}));
  const context=new Proxy({}, {get:(_,key)=>key==="getImageData"?(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}):()=>context});
  async function record(url) {
    const path=new URL(url).pathname.replace("/blockzero/","");
    requested.push(path);
    await blocked.get(path)?.promise;
    return path;
  }
  set("document",{baseURI:"https://arcade.test/",querySelector:()=>null,createElement:()=>({getContext:()=>context}),
    createElementNS(){
      const events={};
      return {width:4,height:4,addEventListener(k,fn){events[k]=fn;},removeEventListener(){},
        set src(url){record(url).then(()=>events.load.call(this));}};
    }});
  set("Worker",class {
    async postMessage({id,args:[n,size,source,mode,filter]}) {
      await MeshoptDecoder.ready;
      const bytes=new Uint8Array(n*size);
      MeshoptDecoder.decodeGltfBuffer(bytes,n,size,new Uint8Array(source),mode,filter);
      this.onmessage({data:{id,bytes}});
    }
  });
  set("fetch",async input=>{
    const url=new URL(input.url??input);
    if (url.protocol==="blob:") return real(input);
    return new Response(await readFile(new URL(await record(url),root)));
  });
  return {requested,idle,hold(path){
    const gate=Promise.withResolvers();
    blocked.set(path,gate);
    return ()=>gate.resolve();
  },turn(){
    const [id,fn]=idle.entries().next().value; idle.delete(id); fn();
  }};
}
async function until(ready) {
  for(let i=0;i<500;i++) { if(ready()) return; await delay(5); }
  assert.fail("art did not resolve");
}
function hasGeometry(root,source) {
  const geometry=new Set();
  source.traverse(m=>{if(m.isMesh) geometry.add(m.geometry);});
  let shared=false;
  root.traverse(m=>{if(m.isMesh && geometry.has(m.geometry)) shared=true;});
  return shared;
}

test("vehicle art streams only on fleet maps and shares the decoded atlas",async t=>{
  const {requested}=browser(t);
  const load=id=>loadMapArt(id,mapWorld(id).manifest);
  assert.equal((await load("neonquay")).vehicles,null);
  assert.ok(!requested.includes("tex/vehicles.glb"));
  const [a,b]=await Promise.all([load("neorebirth"),load("coastalmeridian")]);
  assert.ok(a.vehicles.getObjectByName("heli_body"));
  assert.equal(a.vehicles,b.vehicles);
  const c=await loadMapArt("neonquay",{...mapWorld("neonquay").manifest,vehicles:{rover:[[0,0,0,0]]}});
  assert.equal(c.vehicles,a.vehicles);
  assert.equal(requested.filter(k=>k==="tex/vehicles.glb").length,1);
});

test("cold 1P, hot swap, late skin, 3P and killer all follow the viewed inventory",async t=>{
  const io=browser(t),pack=await prepareAssets({primary:"bx14",secondary:"m9"});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,16/9,.05,300);
  const theatre=createTheatre({stage:{scene,camera},world,pack});
  t.after(()=>theatre.dispose());
  const match=createMatch({world,mode:"tdm",roster:["bx14","longbow","sunbird","heron"].map((primary,id)=>({
    id,team:id%2,bot:false,loadout:{primary,secondary:["m9","magnum","vectors","m9"][id]}}))});
  const [me,watched,killer,other]=match.list;
  for (const p of match.list) Object.assign(p,{x:-3,y:0,z:41+p.id,yaw:0,pitch:0,shield:0});
  killer.x+=16; other.x-=18;
  watched.loadout.camos={longbow:"cyber_pulse"};
  killer.loadout.camos={sunbird:"tatreez"};
  theatre.attach(match,me.id,[0,10,6,2]); theatre.capture();
  const first=()=>theatre.render(.016,{watched});
  const releaseSkin=io.hold("weapons/skins.webp"),releaseGun=io.hold("weapons/longbow.glb");
  io.requested.length=0;
  const initial=theatre.ops.group;
  repeat(4,first);
  for(const file of ["longbow.glb","magnum.glb","cyber.glb","skins.webp"]) {
    assert.equal(io.requested.filter(k=>k==="weapons/"+file).length,1,file);
  }
  assert.ok(!pack.longbow && hasGeometry(theatre.hands.gun.root,pack.lite),"no procedural blocks during a cold request");
  assert.equal(theatre.viewer,me.id);
  assert.equal(theatre.pov,watched.id);
  theatre.render(.016);
  releaseGun();
  await until(()=>pack.cyber && pack.longbow && pack.magnum);
  theatre.render(.016);
  assert.equal(theatre.hands.gun.id,"bx14","late completions cannot steal the camera");
  first();
  assert.ok(theatre.ops.group!==initial,"cyber family swapped");
  const gun=theatre.hands.gun;
  assert.ok(hasGeometry(gun.root,pack.longbow));
  assert.ok(hasGeometry(theatre.hands.guns.get("magnum").root,pack.magnum));
  releaseSkin(); await until(()=>pack.skins); first();
  assert.notEqual(theatre.hands.gun,gun,"late atlas invalidates an otherwise identical cache key");
  assert.ok(hasGeometry(theatre.hands.gun.root,pack.longbow));
  const place=c=>{c.position.set(-1,1.65,40);c.lookAt(-3,1,42);};
  theatre.render(.016,{watched,place});
  assert.ok(hasGeometry(scene,pack.longbow),"textured third-person gun");
  assert.ok(!theatre.hands.scene.visible);
  const street=theatre.ops.group;
  me.alive=false;
  theatre.react([{type:"kill",id:killer.id,target:me.id,weapon:"sunbird"}]);
  for(const name of ["street","sunbird","vectors"]) assert.ok(io.requested.includes("weapons/"+name+".glb"),name);
  await until(()=>pack.sunbird && pack.street && pack.vectors);
  Object.assign(killer,{x:-6,y:0,z:45}); theatre.capture();
  theatre.render(.016);
  assert.ok(theatre.ops.group!==street,"street family swapped");
  assert.ok(hasGeometry(scene,pack.sunbird));
  assert.equal(theatre.pov,-1);
  Object.assign(other,{x:-3,y:0,z:38});
  theatre.capture(); theatre.render(.016,{watched});
  await until(()=>pack.heron);
  assert.equal(io.requested.filter(k=>k==="weapons/heron.glb").length,1,"also streams the visible opponent");
});

test("idle streaming starts after 30 active frames, serializes the roster and stops on detach",async t=>{
  const io=browser(t),refreshed=[];
  const match={list:[{guns:[{id:"tern"},{id:"wasp"}]},{guns:[{id:"tern"},{id:"osprey"}]}]};
  const stream=matchArt(match,id=>refreshed.push(id));
  const frames=n=>repeat(n,()=>stream.frame(true));
  repeat(60,()=>stream.frame(false)); frames(30);
  assert.equal(io.idle.size,0);
  frames(1);assert.equal(io.idle.size,1);
  const release=io.hold("weapons/tern.glb");
  io.turn(); frames(70);
  assert.equal(io.idle.size,0); assert.deepEqual(io.requested,["weapons/tern.glb"]);
  release(); await until(()=>refreshed.length===1);
  frames(12); io.turn(); await until(()=>refreshed.length===2);
  assert.deepEqual(refreshed,["tern","wasp"]);
  frames(12); assert.equal(io.idle.size,1);
  match.finished=true; io.turn(); frames(50);
  assert.equal(io.idle.size,0); assert.equal(io.requested.length,2);
  match.finished=false; frames(12); stream.dispose(); assert.equal(io.idle.size,0);
});
