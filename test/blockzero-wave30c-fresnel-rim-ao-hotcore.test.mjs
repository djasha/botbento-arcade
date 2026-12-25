import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { build } from "vite";
import { readGlb } from "../scripts/blockzero/cyber/glb.mjs";
import { vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { captureMaps, webp } from "./blockzero-map-art.mjs";

const asset=path=>readFileSync(new URL("../public/blockzero/"+path,import.meta.url));
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>new T.Texture()}));
const decode=async name=>{ const b=asset("tex/"+name+".glb"); return (await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),"")).scene; };
const world=mapWorld("verdantnexus"), quiet={engine(){},clink(){},dust(){}};
const fleetOf=(art={})=>{
  const scene=new T.Scene(), fleet=vehicleView(scene,new T.Texture(),quiet,{ground:()=>0},"verdantnexus",art.vehicles ?? null,art.quadra ?? null,art.bike ?? null);
  const vehicles=createMatch({world,size:1}).vehicles;
  vehicles.forEach((v,i)=>Object.assign(v,{x:i*9,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,team:0}));
  fleet.update(vehicles,null,1/60,0,9);
  return {scene,fleet,vehicles};
};
const streamed=async()=>({vehicles:await decode("vehicles"),quadra:await decode("quadra"),bike:await decode("bike")});
const meshes=root=>{ const out=[]; root.traverse(o=>{ if(o.isMesh) out.push(o); }); return out; };
const keyed=(root,key)=>meshes(root).filter(o=>[o.material].flat().some(m=>m.customProgramCacheKey()===key));

test("painted hulls and their lamps carry one cached hook each, streamed and offline",async()=>{
  for (const art of [await streamed(),{}]) {
    const {scene,fleet}=fleetOf(art);
    const hull=keyed(scene,"bz-hull30c"), lamps=keyed(scene,"bz-lamp30c");
    assert.ok(hull.length>0 && lamps.length>0);
    assert.equal(new Set(hull.map(o=>o.material.onBeforeCompile)).size,1,"one hull hook");
    assert.equal(new Set(lamps.map(o=>o.material.onBeforeCompile)).size,1,"one lamp hook");
    for (const o of hull) {
      const at=o.geometry.attributes.hull;
      assert.ok(at,o.name+" has no hull places");
      assert.equal(at.count,o.geometry.attributes.position.count);
      // The parked batch unpacks every attribute to floats; everything else keeps 8 bytes a vertex.
      assert.equal(at.itemSize,4);
      assert.ok(o.name.endsWith("_parked") ? at.array instanceof Float32Array : at.array instanceof Int16Array && at.normalized,o.name);
    }
    fleet.dispose();
  }
});

test("wheel arches and wheel insides sit darker than the roof, and the paint never goes black",async()=>{
  const {fleet}=fleetOf(await streamed());
  for (const model of fleet.models.filter(m=>m.wheels?.length)) {
    const car=!model.slim;
    const open=(root,keep=()=>true)=>{
      const out=[];
      for (const o of meshes(root)) { const at=o.geometry.attributes.hull; if(!at) continue; for(let i=0;i<at.count;i++) if(keep(at.getY(i)*8)) out.push(at.getW(i)); }
      return out;
    };
    const body=open(model.shell.children[0] ?? model.shell), wheel=open(model.wheels[0]);
    assert.ok(body.length && wheel.length);
    assert.ok(body.every(w=>w>.25 && w<=1),"body openness stays within range");
    assert.ok(Math.min(...body)<.75,"something is tucked into an arch");
    assert.ok(wheel.every(w=>w<0 && w>=-1),"spinning parts carry no height term");
    if(car) assert.ok(Math.max(...wheel.map(w=>-w))-Math.min(...wheel.map(w=>-w))>.2,"the inner face is darker than the outer one");
  }
  fleet.dispose();
});

test("the art learns its places once, however many theatres draw it",async()=>{
  const art=await streamed(), a=fleetOf(art), first=keyed(a.scene,"bz-hull30c").map(o=>o.geometry.attributes.hull);
  const b=fleetOf(art), second=keyed(b.scene,"bz-hull30c").map(o=>o.geometry.attributes.hull);
  const shared=second.filter(at=>first.includes(at));
  assert.ok(shared.length>=4,"cached vertex data is reused: "+shared.length);
  a.fleet.dispose(); b.fleet.dispose();
});

test("parked Quadra and Kusanagi stay one mesh each, carrying the same shading",async()=>{
  const {fleet}=fleetOf(await streamed());
  const parked=fleet.models.filter(m=>m.parked);
  assert.equal(parked.length,2,"the Quadra and the bike");
  for (const {parked:mesh,body,wheels} of parked) {
    assert.ok(mesh.visible && !body.visible && wheels.every(w=>!w.visible));
    assert.equal(mesh.material.customProgramCacheKey(),"bz-hull30c");
    assert.ok(mesh.geometry.attributes.hull);
    assert.equal(mesh.geometry.index.count,[body,...wheels].reduce((n,j)=>n+j.children[0].geometry.index.count,0));
  }
  fleet.dispose();
});

test("nitro and afterburner flames are painted hot at the mouth",async()=>{
  const {scene,fleet}=fleetOf({vehicles:await decode("vehicles")});
  const flames=meshes(scene).filter(o=>/_nitro$|_jets$/.test(o.name));
  assert.equal(flames.length>=2,true);
  for (const {name,geometry} of flames) {
    const at=geometry.attributes.position, color=geometry.attributes.color;
    assert.ok(color,name+" would draw black without vertex colours");
    let mouth=0, tip=0;
    for(let i=1;i<at.count;i++) { if(at.getZ(i)<at.getZ(mouth)) mouth=i; if(at.getZ(i)>at.getZ(tip)) tip=i; }
    assert.ok(color.getY(mouth)>color.getY(tip)*2,name+" cools toward the tip");
  }
  fleet.dispose();
});

test("streamed operator meshes are quantised from the sole at -1 to the crown at 1",async()=>{
  // The boot shading reads height straight from the bind pose, so this range is load-bearing.
  for (const family of ["operator","street","cyber","vanguard"]) {
    for (const mesh of await readGlb(new URL("../public/blockzero/weapons/"+family+".glb",import.meta.url).pathname)) {
      if (!/^look\d+/.test(mesh.name)) continue;
      const p=mesh.attributes.POSITION;
      let low=Infinity, high=-Infinity;
      for(let i=1;i<p.length;i+=3) { low=Math.min(low,p[i]); high=Math.max(high,p[i]); }
      const unit=Math.abs(high)>2 ? 32767 : 1;
      assert.ok(Math.abs(low/unit+1)<.01 && Math.abs(high/unit-1)<.01,mesh.name+" spans "+[low/unit,high/unit]);
    }
  }
});

// Real shaders on a software renderer -------------------------------------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking"];

test("the shaders link, add no sampler, rim the silhouette and whiten only the hot middle",{skip:!chrome,timeout:180000},async()=>{
  const files=Object.fromEntries(["tex/vehicles","tex/quadra","tex/bike","weapons/operator","weapons/lite"].map(p=>[p.split("/")[1],asset(p+".glb").toString("base64")]));
  const entry=`
    import * as T from "three";
    import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
    import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
    import { bakeHull, vehicleView } from "/src/games/blockzero/vehicle-mesh.js";
    import { createOperators } from "/src/games/blockzero/operators.js";
    import { lightRig } from "/src/games/blockzero/world.js";
    import { mapWorld } from "/src/games/blockzero/maps/registry.js";
    import { createMatch } from "/src/games/blockzero/sim.js";
    const files=${JSON.stringify(files)}, moves=${asset("weapons/moves.json")};
    const flat=()=>{ const t=new T.DataTexture(new Uint8Array([128,128,255,255]),1,1); t.needsUpdate=true; return t; };
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>flat()}));
    const decode=async name=>(await loader.parseAsync(Uint8Array.from(atob(files[name]),c=>c.charCodeAt(0)).buffer,"")).scene;
    (async()=>{
      const check=(ok,what)=>{ if(!ok) throw Error(what); };
      const renderer=new T.WebGLRenderer(), gl=renderer.getContext(), broken=[];
      check(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL).includes("SwiftShader"),"not on the processor");
      renderer.debug.onShaderError=(c,p,v,f)=>broken.push(c.getShaderInfoLog(v)+c.getShaderInfoLog(f));
      const camera=new T.PerspectiveCamera(50,1,.1,200); camera.position.set(0,6,26); camera.lookAt(0,1,0);
      const scene=new T.Scene(), sun=new T.DirectionalLight(0xffd0a0,3); sun.position.set(5,8,3); scene.add(sun);
      const world=mapWorld("verdantnexus"), art=[await decode("vehicles"),await decode("quadra"),await decode("bike")];
      const fleet=vehicleView(scene,null,{engine(){},clink(){},dust(){}},{ground:()=>0},"verdantnexus",...art), rides=createMatch({world,size:1}).vehicles;
      rides.forEach((v,i)=>Object.assign(v,{x:i*4-10,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,team:0,boost:true}));
      fleet.update(rides,null,1/60,0,9);
      renderer.render(scene,camera);
      // Active samplers of a linked material, against the same material without the hook.
      const samplers=material=>{
        const program=renderer.properties.get(material).currentProgram.program, out=[];
        check(gl.getProgramParameter(program,gl.LINK_STATUS),"link");
        for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
          const u=gl.getActiveUniform(program,i);
          if([gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_SHADOW,gl.UNSIGNED_INT_SAMPLER_2D,gl.INT_SAMPLER_2D].includes(u.type) && !/^(batching|dfgLUT)/.test(u.name)) out.push(u.name);
        }
        return out.sort().join();
      };
      const hooked=new Map(), lamps=[]; scene.traverseVisible(o=>{ if(!o.isMesh) return; const key=o.material.customProgramCacheKey(); if(key==="bz-hull30c") hooked.set(o.material,o); if(key==="bz-lamp30c") lamps.push(o.material); });
      check(hooked.size>0 && lamps.length>0,"nothing to check");
      for(const [material,mesh] of hooked) {
        const stock=material.clone(), probe=new T.Scene(); probe.add(sun.clone(),new T.Mesh(mesh.geometry,stock)); probe.children[1].frustumCulled=false;
        renderer.render(probe,camera);
        check(samplers(material)===samplers(stock),"samplers "+samplers(material)+" / "+samplers(stock));
      }
      // Operators: the crowd and the single studio subject.
      const names={};
      for(const [kind,capacity] of [["match",2],["studio",1]]) {
        const stage=new T.Scene(); stage.add(sun.clone());
        const ops=createOperators({scene:stage,pack:{moves,operator:await decode("operator"),lite:await decode("lite")},rig:lightRig(),camera,capacity,bodies:1});
        ops.update([{id:0,team:1,look:0,x:0,y:0,z:0,yaw:Math.PI,pitch:0,vx:0,vz:0,speed:0,height:1.82,grounded:true,slide:0,ads:0,sprint:0,gun:"bx14",fit:{},reload:0,throwing:0,melee:0,mantle:0,react:0,shield:0,alive:true,hp:100}],.016,0);
        renderer.render(stage,camera);
        check(ops.mesh.material.customProgramCacheKey().startsWith("bz:op30c"),"key "+ops.mesh.material.customProgramCacheKey());
        names[kind]=samplers(ops.mesh.material);
      }
      check(names.match==="map,normalMap,uBones,uCyber,uCyberRelief,uStreet,uStreetRelief,uVanguard,uVanguardRelief","match samplers "+names.match);
      check(names.studio==="map,normalMap,uBones,uHead,uHeadRelief,uHeadRough,uPortrait,uRelief,uRough","studio samplers "+names.studio);
      // Pixels, in linear light.
      const target=new T.WebGLRenderTarget(65,65,{type:T.FloatType}), eye=new T.OrthographicCamera(-1.1,1.1,1.1,-1.1,.1,10); eye.position.z=3;
      const draw=material=>{
        const ball=new T.SphereGeometry(1,96,64); bakeHull(ball,new T.Matrix4().makeTranslation(0,1,0));
        const probe=new T.Scene(); probe.add(new T.Mesh(ball,material));
        renderer.setRenderTarget(target); renderer.setClearColor(0,0); renderer.render(probe,eye);
        const data=new Float32Array(65*65*4); renderer.readRenderTargetPixels(target,0,0,65,65,data); renderer.setRenderTarget(null);
        return (x,y)=>[...data.slice((y*65+x)*4,(y*65+x)*4+3)];
      };
      const hull=[...hooked.keys()][0], black=new T.MeshStandardMaterial({color:0,roughness:1});
      black.onBeforeCompile=hull.onBeforeCompile; black.customProgramCacheKey=hull.customProgramCacheKey;
      const rim=draw(black), top=rim(32,61)[2], side=rim(3,32)[2], middle=rim(32,32)[2], under=rim(32,3)[2];
      check(top>.02 && top>middle*8+.01,"the crown of the silhouette catches the sky "+[top,middle]);
      check(side>middle,"the sides catch a little "+[side,middle]);
      check(under<top*.25,"the underside stays in shadow "+[under,top]);
      const diode=lamps.find(m=>!m.vertexColors) ?? lamps[0];
      const lamp=diode.clone(); lamp.onBeforeCompile=diode.onBeforeCompile; lamp.customProgramCacheKey=diode.customProgramCacheKey;
      Object.assign(lamp,{vertexColors:false,transparent:false,map:null,blending:T.NormalBlending}); lamp.color.setRGB(.2,3.6,4.2);
      const glow=draw(lamp), heart=glow(32,32), skirt=glow(3,32);
      check(heart[0]>2,"a white-hot middle "+heart);
      check(skirt[0]<.4 && skirt[2]>2,"a saturated skirt "+skirt);
      lamp.color.setRGB(.5,.05,.02);
      const dim=draw(lamp)(32,32);
      check(Math.abs(dim[0]-.5)<.01 && Math.abs(dim[1]-.05)<.01,"a dim colour is left alone "+dim);
      check(!broken.length,broken.join());
      check(gl.getError()===gl.NO_ERROR,"WebGL error");
      document.body.textContent="ALL PASS";
    })().catch(e=>{ document.body.textContent="FAIL "+e.stack; });`;
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"rim-test",resolveId:id=>id.endsWith("rim-test")?"\0rim-test":null,load:id=>id==="\0rim-test"?entry:null}],
    build:{write:false,lib:{entry:"rim-test",formats:["iife"],name:"RimTest"}}});
  const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true});
  const dir=mkdtempSync(join(home,"bz-30c-"));
  try {
    // A script element ends at its closing tag, so the bundle travels as its own file.
    writeFileSync(join(dir,"test.js"),chunk.code);
    writeFileSync(join(dir,"index.html"),'<!doctype html><body><script src="test.js"></script></body>');
    const html=execFileSync(chrome,[...flags,"--virtual-time-budget=60000","--user-data-dir="+join(dir,"user"),"--dump-dom",pathToFileURL(join(dir,"index.html")).href],
      {env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""},timeout:150000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:3e7});
    assert.match(html.slice(-4000),/ALL PASS/,html.slice(-4000));
  } finally { rmSync(dir,{recursive:true,force:true,maxRetries:3}); }
});

test("Frost Station keeps its parked draw budget",{skip:!process.env.BZ_PLAYWRIGHT,timeout:420000},
  t=>captureMaps(t,{froststation:{
    courtyard:[-6.8,1.54,21.13,.5,4.98,4.6,67],
    benchmark:[2,1.71,-7.7,-1.28,2.38,1.2,76],
  }},null,"wave30c","wave30c",{froststation:65}));

test("four 1080p proofs are on file",()=>{
  for (const name of ["vehicles-terzo-quadra-rim-hotcore","vehicles-kusanagi-hind-rim-glow","operators-lobby-fresnel-rim","combat-operators-vehicles-night"]) {
    const bytes=readFileSync(new URL("../docs/performance/blockzero-wave30c/"+name+".webp",import.meta.url));
    assert.deepEqual(webp(bytes),[1920,1080],name);
  }
});
