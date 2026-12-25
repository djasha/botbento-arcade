import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { createWeather } from "../src/games/blockzero/weather.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { createTheatre } from "../src/games/blockzero/theatre.js";
import { vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { webp } from "./blockzero-map-art.mjs";

const sceneFor = (id, graphics = "high", reducedMotion = false) => {
  const world = mapWorld(id), stage = { scene:new THREE.Scene(), camera:new THREE.PerspectiveCamera() };
  const theatre = createTheatre({stage,world,reducedMotion,settings:{graphics}});
  const match = createMatch({world,mode:"tdm",size:2});
  for (const actor of match.list) actor.alive=false;
  theatre.attach(match);
  return {theatre,match,stage};
};

test("only wet cities have rain, with 352–480 streaks and 64 ripples in one static draw", () => {
  const scene=new THREE.Scene();
  for (const id of ["froststation","canyonoutpost","coastalmeridian","citadelruins"]) {
    assert.equal(createWeather(scene,mapWorld(id),"ultra"),null);
  }
  for (const id of ["neonquay","chromehelix","verdantnexus","neorebirth"]) {
    const world=mapWorld(id);
    assert.equal(createWeather(scene,world,"low"),null);
    const weather=createWeather(scene,world,"medium"), {mesh}=weather;
    assert.deepEqual(scene.children,[mesh]);
    assert.equal(mesh.visible,false);
    assert.ok(mesh.geometry.isInstancedBufferGeometry && mesh.material.isShaderMaterial);
    assert.ok(mesh.material.transparent && !mesh.material.depthWrite && mesh.material.forceSinglePass);
    assert.equal(mesh.geometry.instanceCount,416);
    const seed=mesh.geometry.attributes.seed, first=seed.array;
    weather.setTier("high");
    assert.equal(mesh.geometry.instanceCount,544);
    weather.setTier("ultra");
    assert.equal(mesh.geometry.instanceCount,544);
    const position=new THREE.Vector3(0,25,0);
    for (let i=0;i<500;i++) {
      position.x=i/100;
      weather.update(i/60,position,true,0);
    }
    assert.ok(mesh.visible);
    const {uTime,uCamPos,uRoof}=mesh.material.uniforms;
    assert.equal(uTime.value,499/60);
    assert.deepEqual(uCamPos.value,position);
    assert.equal(seed.version,0);
    assert.equal(seed.array,first);
    assert.equal(uRoof.value.version,1);
    let freed=0;
    for (const obj of [mesh.geometry,mesh.material,uRoof.value]) obj.addEventListener("dispose",()=>freed++);
    weather.dispose();
    assert.equal(freed,3);
    assert.equal(scene.children.length,0);
  }
});

test("the play camera stays dry in all 11 Verdant interiors, under the overpass, in menus and while paused", () => {
  const {theatre,stage}=sceneFor("verdantnexus");
  const {weather,world}=theatre, pos=new THREE.Vector3();
  const options={mode:"play",place(camera){camera.position.copy(pos);}};
  function visible(x,y,z) {
    pos.set(x,y,z);
    theatre.render(1/60,options);
    return weather.mesh.visible;
  }
  assert.equal(world.manifest.indoor.length,11);
  const mask=weather.mesh.material.uniforms.uRoof.value.image;
  for (const [a,b,c,d,e,f] of world.manifest.indoor) {
    const x=(a+d)/2, z=(c+f)/2;
    assert.ok(!visible(x,b+1.62,z) && theatre.ear.indoor>0);
    assert.ok(!visible(a+.1,e-.12,c+.1),"upper floor at the wall");
    const texel=Math.floor(z+mask.height/2)*mask.width+Math.floor(x+mask.width/2);
    assert.ok(mask.data[texel]>=e-.001,"also masked from outside");
  }
  assert.ok(!visible(102,1.62,232) && theatre.ear.indoor===0,"covered roadway outside a room");
  assert.ok(visible(102,6.62,232),"rain above the same deck");
  assert.ok(visible(0,1.62,0));
  options.mode="menu";
  assert.ok(!visible(0,1.62,0));
  options.mode="play"; options.active=false;
  assert.ok(!visible(0,1.62,0));
  theatre.configure({motion:false});
  assert.equal(theatre.weather,null);
  theatre.configure({motion:true,graphics:"medium"});
  assert.equal(theatre.weather.mesh.geometry.instanceCount,416);
  theatre.configure({graphics:"low"});
  assert.equal(theatre.weather,null);
  assert.equal(theatre.fleet.beams.visible,false);
  theatre.configure({graphics:"ultra"});
  assert.equal(theatre.weather.mesh.geometry.instanceCount,544);
  theatre.dispose();
  assert.equal(stage.scene.getObjectByName("City rain"),undefined);
  const reduced=sceneFor("neonquay","ultra",true).theatre;
  reduced.configure({motion:true});
  assert.equal(reduced.weather,null);
  reduced.dispose();
});

function fleetFor(id) {
  const scene=new THREE.Scene(), world=mapWorld(id), {vehicles}=createMatch({world,size:2});
  const fleet=vehicleView(scene,null,{dust(){}},world.collision,id);
  const step=(time=0)=>fleet.update(vehicles,null,1/60,time,9);
  step();
  return {scene,vehicles,fleet,beams:fleet.beams,step};
}

test("Frost Station adds no parked draws, including after driving, wrecking and changing tiers", () => {
  const {fleet,vehicles,beams,step,scene}=fleetFor("froststation");
  assert.ok(!beams.visible && beams.count===0);
  assert.equal(beams.instanceMatrix.version,0);
  const [car,hind,quadra]=vehicles;
  car.seats[0]=0;
  step();
  assert.ok(beams.visible && beams.count===2,"driver zero");
  car.seats[0]=null; quadra.speed=-2;
  step();
  assert.equal(beams.count,2,"reversing");
  quadra.hp=0; hind.seats[1]=1;
  step();
  assert.ok(!beams.visible && beams.count===0,"landed Hind and wreck");
  hind.y+=10; step();
  assert.equal(beams.count,1);
  fleet.setTier("low"); step();
  assert.ok(!beams.visible && beams.count===0);
  fleet.setTier("medium"); hind.y=hind.padY; hind.seats[1]=null; step();
  assert.ok(!beams.visible && beams.count===0);
  let freed=0;
  for (const obj of [beams,beams.geometry,beams.material]) obj.addEventListener("dispose",()=>freed++);
  fleet.dispose();
  assert.equal(freed,3);
  assert.equal(scene.children.length,0);
});

test("cool Terzo, amber Quadra, banking Kusanagi and sweeping Hind share a feathered pass", () => {
  const {fleet,vehicles,beams,step}=fleetFor("verdantnexus");
  const [car,hind,,,quadra,bike]=vehicles, lamp=beams.geometry.attributes.lamp;
  assert.equal(beams.count,5);
  assert.ok(lamp.getZ(0)>lamp.getX(0) && lamp.getX(2)>lamp.getZ(2) && lamp.getZ(4)>lamp.getX(4));
  assert.ok(beams.material.transparent && !beams.material.depthWrite && beams.material.forceSinglePass);
  assert.equal(beams.material.blending,THREE.AdditiveBlending);
  const matrix=new THREE.Matrix4();
  const origin=i=>{ beams.getMatrixAt(i,matrix); return new THREE.Vector3().setFromMatrixPosition(matrix); };
  const axis=i=>{ beams.getMatrixAt(i,matrix); return new THREE.Vector3(0,0,-1).transformDirection(matrix); };
  assert.ok(origin(0).distanceTo(origin(1))>1 && origin(2).distanceTo(origin(3))>1);
  const lens=origin(4);
  bike.roll=.39; step();
  assert.ok(origin(4).distanceTo(lens)>.25);
  assert.ok(Math.abs(axis(4).x)>.035);
  hind.y=hind.padY+12; step();
  assert.equal(beams.count,6);
  const before=axis(2);
  step(2);
  assert.ok(before.y<-.6 && axis(2).y<-.6 && before.distanceTo(axis(2))>.14);
  for (const v of [car,hind,quadra,bike]) v.hp=0;
  step();
  assert.equal(beams.visible,false);
  const day=fleetFor("coastalmeridian");
  assert.ok(!day.beams.visible);
  day.vehicles[0].speed=7; day.step();
  assert.ok(day.beams.visible && day.beams.material.uniforms.strength.value<beams.material.uniforms.strength.value);
  day.fleet.dispose(); fleet.dispose();
});

test("live fire selects the rail palette and resets one 55 ms light at the rendered muzzle", () => {
  const {theatre,match,stage}=sceneFor("neonquay"), {fx}=theatre, {muzzleLight:light}=fx;
  const tracers=fx.group.getObjectByName("Tracers"), {aA,aB,aC}=tracers.geometry.attributes;
  assert.deepEqual(fx.group.children.filter(o=>o.isPointLight),[light]);
  assert.ok(!light.visible && !light.castShadow && light.intensity===0);
  const fire=weapon=>theatre.react([{type:"fire",id:match.list[0].id,weapon,ox:2,oy:1.5,oz:4,rays:[{x:7,y:1,z:0}]}]);
  fire("bx14");
  const peak=light.intensity;
  assert.ok(light.visible && peak>0 && light.color.r>light.color.b);
  assert.ok(light.position.distanceTo(new THREE.Vector3().fromBufferAttribute(aA,0))<.0001);
  fx.update(.0275);
  assert.ok(Math.abs(light.intensity-peak*.25)<.001);
  fire("kestrel77");
  assert.equal(fx.muzzleLight,light);
  assert.ok(light.color.b>light.color.r && light.intensity>peak);
  assert.ok(aC.getW(0)>0 && aC.getW(1)<0 && aB.getW(1)>aB.getW(0) && aB.getW(0)>343);
  fx.update(.055);
  assert.ok(!light.visible && light.intensity===0);
  fx.update(1);
  assert.ok(!tracers.visible);
  fire("kestrel");
  fx.clear();
  assert.ok(!light.visible && light.intensity===0 && !tracers.visible);
  theatre.dispose();
  assert.equal(stage.scene.getObjectByName("Muzzle flash"),undefined);
});

// As in the katana benchmark, warm up the JIT before measuring the heap.
// The constant cost of process.memoryUsage() is included in every sample.
test("rain, muzzle flash and tracer hot loops reuse their storage without per-frame heap growth", t => {
  const world=mapWorld("neonquay"), scene=new THREE.Scene(), weather=createWeather(scene,world,"high");
  const fx=createEffects({scene,collision:world.collision,rig:lightRig(),high:true});
  const p=new THREE.Vector3(0,1.62,0), frame={list:[],strikes:[]};
  const tracers=fx.group.getObjectByName("Tracers"), {aA,aB,aC}=tracers.geometry.attributes;
  const buffers=[aA.array,aB.array,aC.array,weather.mesh.geometry.attributes.seed.array];
  const uploads=[aA,aB,aC];
  const particles=fx.group.children.find(o=>o.geometry?.attributes.aFrom);
  const {aFrom,aLook,aVel,aHue}=particles.geometry.attributes;
  uploads.push(aFrom,aLook,aVel,aHue);
  const light=fx.muzzleLight, position=light.position, tint=light.color;
  setFlagsFromString("--expose-gc");
  const gc=runInNewContext("gc"), count=100000;
  function measure(label,batch) {
    batch(); batch();
    let least=Infinity;
    for (let i=0;i<10 && least>=.5;i++) {
      gc();
      const before=process.memoryUsage().heapUsed;
      batch();
      least=Math.min(least,(process.memoryUsage().heapUsed-before)/count);
    }
    t.diagnostic(label+" "+least.toFixed(3)+" bytes per iteration including measurement overhead");
    assert.ok(least<.5,label+" allocated "+least+" B/iteration");
  }
  measure("rain",()=>{
    for (let i=0;i<count;i++) {
      p.x=(i%100)*.01;
      weather.update(i/60,p,true,0);
    }
  });
  measure("gunfire",()=>{
    for (let i=0;i<count;i++) {
      const rail=(i&1)===0;
      fx.muzzle(1,1.3,2,1,false,rail);
      fx.tracer(1,1.3,2,3,1,-40,rail?"kestrel":"rifle");
      fx.update(1/60,frame);
      // Simulate Three consuming the queued ranges, including ring wraps.
      for (let k=0;k<uploads.length;k++) uploads[k].clearUpdateRanges();
    }
  });
  assert.equal(light,fx.muzzleLight);
  assert.equal(light.position,position);
  assert.equal(light.color,tint);
  assert.equal(weather.mesh.geometry.attributes.seed.array,buffers[3]);
  for (const [i,a] of [aA,aB,aC].entries()) {
    assert.equal(a.array,buffers[i]);
    assert.ok(a.updateRanges.length<=8);
  }
  aA.clearUpdateRanges();
  fx.tracer(0,0,0,1,1,1);
  fx.update(1/60,frame);
  const range=aA.updateRanges[0];
  aA.clearUpdateRanges();
  fx.tracer(0,0,0,1,1,1);
  fx.update(1/60,frame);
  assert.equal(aA.updateRanges[0],range);
  fx.dispose(); weather.dispose();
  assert.equal(scene.children.length,0);
});

test("the fleet reuses beam geometry and instance buffers through motion and tier changes", () => {
  const {fleet,vehicles,beams}=fleetFor("verdantnexus");
  const {geometry,instanceMatrix,material}=beams, lamp=geometry.attributes.lamp;
  const transforms=instanceMatrix.array, colors=lamp.array;
  const [car,hind,,,quadra,bike]=vehicles;
  hind.y+=12;
  car.speed=quadra.speed=bike.speed=12;
  const people=[];
  for (let i=0;i<4000;i++) {
    bike.roll=.35*Math.sin(i*.01);
    fleet.setTier(i%31?"high":"low");
    fleet.update(vehicles,null,1/60,i/60,9,people);
    assert.equal(beams.count,i%31?6:0);
  }
  assert.equal(geometry,beams.geometry);
  assert.equal(transforms,beams.instanceMatrix.array);
  assert.equal(colors,beams.geometry.attributes.lamp.array);
  assert.equal(material.version,0);
  assert.ok(transforms.every(Number.isFinite) && colors.every(Number.isFinite));
  fleet.dispose();
});

const gallery = new URL("../docs/performance/blockzero-wave26a/", import.meta.url);
const views = {
  "rain-neonquay-night": ["neonquay", -17.84, 1.57, 2.49, -4.16, 4.26, -2.06, 62],
  "headlights-verdantnexus-fleet": ["verdantnexus", -3.8, 1.26, -2, 0, 2.9, 12, 46],
  "tracers-combat-flash": ["neonquay", -16, 1.23, 1, -6, 1.62, -.55, 58],
  "froststation-draw-guard": ["froststation", 2, 1.71, -7.7, -1.28, 2.38, 1.2, 76],
};
const capture = process.env.BZ_WAVE26A_CAPTURE === "1";

// Exercise the live High stage in play mode, including shadow passes, streamed
// art, ambient occlusion, bloom and SMAA. No map cards or game files are written.
test("1080p SwiftShader | one weather draw and at most 65 calls on Frost Station", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 480000,
}, async t => {
  const { build } = await import("vite");
  const playwright = process.env.BZ_PLAYWRIGHT || "playwright";
  const { chromium } = await import(playwright === "1" ? "playwright" : playwright);
  const entry = `
    import * as T from "three";
    import { mapWorld } from "/src/games/blockzero/maps/registry.js";
    import { createTheatre } from "/src/games/blockzero/theatre.js";
    import { loadMapArt, setArtBudget, prepareAssets, gunModel } from "/src/games/blockzero/assets.js";
    import { createMatch } from "/src/games/blockzero/sim.js";
    import * as lighting from "/src/games/blockzero/quality.js";
    window.draw = async ([id,x,y,z,tx,ty,tz,fov], combat, capture) => {
      const renderer = new T.WebGLRenderer({ powerPreference:"low-power" });
      const gl = renderer.getContext();
      const device = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
      if (!device.includes("SwiftShader")) throw Error(device);
      renderer.setSize(1920,1080);
      renderer.shadowMap.type = T.PCFShadowMap;
      document.body.appendChild(renderer.domElement);
      const world = mapWorld(id);
      setArtBudget("high");
      const art = await loadMapArt(id,world.manifest);
      const stage = {scene:new T.Scene(), camera:new T.PerspectiveCamera(fov,16/9,.05,900), renderer, setDraw(){}};
      const pack = combat ? await prepareAssets() : null;
      if (combat) await gunModel("kestrel77");
      const theatre = createTheatre({stage,world,art,pack,lighting,high:true,
        settings:{graphics:"high",aa:"smaa",shadows:true,bloom:true}});
      const match = createMatch({world,mode:"tdm",size:2});
      for (const p of match.list) p.alive=false;
      if (id==="verdantnexus") {
        if (!art.vehicles || !art.quadra || !art.bike) throw Error("missing fleet");
        const [terzo,hind,,,quadra,bike]=match.vehicles;
        Object.assign(terzo,{x:-3.65,z:11,yaw:.17});
        Object.assign(quadra,{x:3.6,z:11,yaw:.42});
        Object.assign(bike,{x:0,z:9.5,yaw:.19});
        Object.assign(hind,{x:1,y:7.45,z:16.6,padY:0,yaw:.82,team:0});
        hind.seats[0]=0;
      }
      const shots=[];
      if (combat) {
        function aim(p,weapon,x,z,bx,by,bz) {
          Object.assign(p,{alive:true,x,y:0,z,shield:0,yaw:Math.atan2(x-bx,z-bz),pitch:0,ads:1,gun:0,swap:0});
          p.guns[0].id=weapon;
          shots.push({type:"fire",id:p.id,weapon,ox:x,oy:1.52,oz:z,rays:[{x:bx,y:by,z:bz}]});
        }
        aim(match.list[0],"kestrel77",-6,4.6,-16,.42,-5.5);
        aim(match.list[1],"bx14",-11,-3.7,13,2.2,4.7);
      }
      theatre.attach(match,-1,[0,1]);
      theatre.post.resize();
      await theatre.map.details.start();
      if (combat) await theatre.warm();
      const options={mode:"play",place(camera){
        camera.position.set(x,y,z); camera.fov=fov; camera.lookAt(tx,ty,tz);
      }};
      function frame(dt) {
        theatre.capture();
        theatre.render(dt, options);
        theatre.hands.scene.visible=false;
        theatre.post();
        if (gl.getError()!==gl.NO_ERROR) throw Error("WebGL error rendering "+id);
        return renderer.info.render.calls;
      }
      frame(.12);
      // A stationary camera refreshes both cascades once more after placement.
      // Settle them before comparing play and menu without advancing the effects.
      frame(0);
      if (combat) theatre.react(shots);
      const calls=frame(combat ? .015 : .12);
      const image=capture?renderer.domElement.toDataURL("image/webp",.955):null;
      const beams=theatre.fleet.beams.count, rain=!!theatre.weather?.mesh.visible;
      const peak=theatre.fx.muzzleLight.intensity;
      options.mode="menu";
      const dry=frame(0);
      if (theatre.weather?.mesh.visible) throw Error("rain in menu");
      if (id==="verdantnexus") {
        options.mode="play";
        options.place=camera=>{ camera.position.set(-29,1.62,-32); camera.lookAt(-29,1.62,-22); };
        frame(.08);
        if (theatre.weather.mesh.visible || !theatre.ear.indoor) throw Error("rain indoors");
      }
      theatre.dispose(); theatre.post.dispose(); renderer.dispose();
      return {calls,dry,beams,rain,peak,image};
    };`;
  const { output } = await build({
    configFile:false, logLevel:"error", define:{ __ART_VERSION__:JSON.stringify("wave26a") },
    plugins:[{name:"wave26",resolveId:id=>id==="proof"?"\0proof":null,load:id=>id==="\0proof"?entry:null}],
    build:{write:false,copyPublicDir:false,minify:false,target:"es2022",
      rolldownOptions:{input:"proof",output:{entryFileNames:"proof.js"}}},
  });
  const bundle = new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const browser = await chromium.launch({
    headless:true,executablePath:process.env.CHROMIUM,
    env:{...process.env, LIBGL_ALWAYS_SOFTWARE:"1", CUDA_VISIBLE_DEVICES:""},
    args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
      "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking"],
  });
  t.after(()=>browser.close());
  if (capture) mkdirSync(gallery,{recursive:true});
  for (const [name,view] of Object.entries(views)) {
    const page = await browser.newPage({viewport:{width:1920,height:1080}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.stack));
    page.on("console",m=>{
      if(m.type()==="error" || /WebGL: INVALID|GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) {
        errors.push(m.text());
        t.diagnostic(m.text());
      }
    });
    page.on("response",r=>{ if(!r.ok()) errors.push(r.status()+" "+r.url()); });
    page.on("requestfailed",r=>errors.push(r.url()));
    await page.route("**/*",route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==="/") return route.fulfill({contentType:"text/html",body:'<!doctype html><body style="margin:0"><script type="module" src="/proof.js"></script>'});
      if(bundle.has(path)) return route.fulfill({contentType:"text/javascript",body:bundle.get(path)});
      if(path.startsWith("/blockzero/")) return route.fulfill({path:"public"+path});
      return route.fulfill({status:404});
    });
    await page.goto("http://localhost/");
    const combat = name.startsWith("tracers");
    const {image,calls,dry,beams,rain,peak}=await page.evaluate(args=>window.draw(...args),[view,combat,capture]);
    await page.close();
    t.diagnostic(name+" "+JSON.stringify({calls,dry,beams,rain,peak}));
    assert.deepEqual(errors,[]);
    assert.ok(calls>0);
    if(view[0]==="froststation") {
      assert.ok(calls<=65);
      assert.equal(calls,dry);
      assert.ok(!rain && !beams);
    } else {
      assert.ok(rain);
      assert.equal(calls,dry+1);
      if(combat) assert.ok(peak>0);
      if(view[0]==="verdantnexus") assert.equal(beams,6);
    }
    if (capture) writeFileSync(new URL(name+".webp",gallery),Buffer.from(image.split(",")[1],"base64"));
  }
});

test("the four proofs ship at full HD", () => {
  for (const name of Object.keys(views)) {
    assert.deepEqual(webp(readFileSync(new URL(name+".webp",gallery))),[1920,1080],name);
  }
});
