import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { maps, mapWorld } from "../src/games/blockzero/maps/registry.js";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createWorldView, lightRig, patchMaterial } from "../src/games/blockzero/world.js";
import { art, webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave30a/", import.meta.url);
const views = {
  verdantnexus: ["caustics-foliage-sss", -123, 2.5, 208, -153, 4.1, 214, 72],
  neonquay: ["wet-reflections-canal", 6.7, 3.4, 31.2, 19, 2.4, 37, 69],
  coastalmeridian: ["water-mie-horizon", 8, 2.45, 35, -11, 6.4, 59, 78],
  froststation: ["snow-sss-and-draws", -12.65, 1.48, -20.4, 1.55, 4.6, -4.6, 68],
};
const parked = [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76];
const capture = process.env.BZ_WAVE30A_CAPTURE === "1";

// Exercise the actual atlas/material routing without a DOM. The browser pass
// below repeats it with real WebP textures, streamed geometry, shadows and post.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({name:"EXT_texture_webp", loadTexture:async()=>new THREE.Texture()}));
async function model(path) {
  const b = readFileSync(new URL(path,art));
  return (await loader.parseAsync(Uint8Array.from(b).buffer,"")).scene;
}

const water = { verdantnexus:"sea", coastalmeridian:"sea", neorebirth:"ocean", neonquay:"harbour" };
const cloth = new Set(["cloth","fabric","tapestry"]);
function compile(m) {
  const shader = {...THREE.ShaderLib.standard, uniforms:{}};
  m.onBeforeCompile(shader);
  return shader;
}

test("High and Low route sun, water, cloth, snow and lamps only to their intended surfaces", async t=>{
  const programs = new Map();
  const ids = maps().map(m=>m.id);
  assert.equal(ids.length,12);
  let count = 0;
  for (const id of ids) {
    const {manifest} = mapWorld(id);
    const assets = {id,scene:await model("maps/"+id+"/world.glb"),props:await model("tex/"+id+".glb"),
      light:manifest.files.light ? new THREE.Texture() : null,sky:new THREE.Texture(),
      shade:manifest.files.shade ? new THREE.Texture() : null};
    if (assets.light) assets.light.channel = 1;
    for (const high of [true,false]) {
      const view = createWorldView({scene:new THREE.Scene(),manifest,art:assets,rig:lightRig(),high});
      const names = new Set(), camera = new THREE.PerspectiveCamera();
      const winds = new Set();
      view.group.traverse(o=>{
        const m = o.material;
        if (!m?.userData.ready) return;
        const tag = id+"/"+m.name+(high?" High":" Low");
        const {vertexShader:v,fragmentShader:f,uniforms:u} = compile(m);
        const key = m.customProgramCacheKey();
        assert.equal(key,m.customProgramCacheKey(),tag);
        const source = v+"\n"+f;
        assert.doesNotMatch(source,/\b(?:undefined|NaN)\b|\[object /,tag);
        if (programs.has(key)) assert.ok(programs.get(key)===source,"cache collision on "+tag+" "+key);
        programs.set(key,source);
        count++;
        names.add(m.name);
        if (!high) assert.doesNotMatch(f,/uScanMix|uRelief/,tag);
        assert.equal(u.uSunDir.value,view.sunDir,tag);
        assert.match(f,/mieHaze\(fogColor,mu\)/,tag);
        assert.match(f,/smogHt/,tag);
        if (m.name==="far") {
          assert.match(f,/aerialFog\(length\(vViewPosition\)\)/,tag);
          assert.doesNotMatch(f,/fogDensity/,tag);
        } else assert.match(f,/length\(sight\)-35\./,tag);
        const wet = water[id]===m.name;
        assert.equal(f.includes("waterCaustics("),wet,tag);
        if (wet) {
          assert.match(f,/float a=lightThread[\s\S]+float b=lightThread/,tag);
          assert.match(f,/shallow\*\(1\.-fresnel\)/,tag);
          assert.match(f,/fwidth\(bed\)/,tag);
          assert.match(f,/reflect\(/,tag);
          assert.match(f,/uWind\*vec2\(\.32,-\.23\)/,tag);
          if (id!=="neonquay") assert.match(f,/1\.-smoothstep\(0\.,\.42,shore\)/,tag);
          winds.add(u.uWind);
        }
        const snow = id==="froststation" && ["slush","sand"].includes(m.name);
        const thin = snow || m.name==="foliage" || cloth.has(m.name);
        assert.equal(f.includes("backlitSSS("),thin,tag);
        if (thin) assert.match(f,/pow\(clamp\(dot\(V,-L\+N\*\.38\),0\.,1\.\),3\.\)/,tag);
        if (snow) assert.match(f,/iceBlue=[^;]*lip\*\(1\.-smoothstep/,tag);
        if (cloth.has(m.name)) {
          assert.match(f,/transmitted=.*\*hem;/,tag);
          if (manifest.night) assert.match(f,/transmission=.*\*\.13\*/,tag);
        }
        assert.equal(f.includes("hotCore("),m.name==="glow",tag);
        if (m.name==="glow") {
          assert.equal(o.geometry.attributes.lens.count,o.geometry.attributes.position.count,tag);
          assert.match(f,/hotCore\(outgoingLight,.*lensCore/,tag);
        }
        if (m.name==="wet" || high && (id==="coastalmeridian" && m.name==="road" || id==="depot" && m.name==="asphalt")) {
          assert.match(f,/filmNormal\(normal\*mat3\(viewMatrix\)/,tag);
          assert.match(f,/\.72,\.92/,tag);
          assert.match(f,/uWind\*vec2\(-5\.,4\.\)/,tag);
          winds.add(u.uWind);
        }
      });
      assert.ok(names.has("glow"),id);
      if (water[id]) assert.ok(names.has(water[id]),id);
      if (id==="testsite") assert.ok(names.has("foliage") && names.has("fabric"));
      if (id==="neorebirth") assert.match(view.group.getObjectByName("Comms beacon").material.fragmentShader,/hotCore\(vec3/);
      if (id==="froststation") assert.ok(names.has("slush") && names.has("sand"));
      if (id==="coastalmeridian" || id==="canyonoutpost") assert.ok(names.has("cloth"));
      if (manifest.night) assert.ok(names.has("tapestry"));
      assert.ok(winds.size<=1,id+" must use the shared clock");
      for (let i=0;i<120;i++) view.update(1/120,camera,1080);
      for (const wind of winds) assert.ok(Math.abs(wind.value-1)<1e-8,id+" wind did not advance");
      view.dispose();
    }
  }
  t.diagnostic(count+" material bindings, "+programs.size+" cache keys with no source collisions");
});

test("shoreline geometry and mapped normal paths have distinct program keys",()=>{
  const keys = new Set();
  for (const key of ["sea","road"]) for (const variant of [true,false]) {
    const m = new THREE.MeshStandardMaterial();
    if (key==="road" && variant) m.normalMap=new THREE.Texture();
    patchMaterial(m,lightRig(),{key,verdant:key==="sea" && variant,coast:true,detail:true,atmosphere:true});
    assert.equal(compile(m).fragmentShader.includes(key==="sea" ? "float jetty" : "filmNormal("),variant);
    keys.add(m.customProgramCacheKey());
    m.normalMap?.dispose();
    m.dispose();
  }
  assert.equal(keys.size,4);
});

test("standalone collider maps do not require a streamed water, light or foliage texture",()=>{
  for (const {id} of maps()) {
    const view = createWorldView({scene:new THREE.Scene(),manifest:mapWorld(id).manifest,rig:lightRig(),high:false});
    view.group.traverse(({material:m})=>{
      if (m?.isMeshStandardMaterial) assert.doesNotMatch(compile(m).fragmentShader,/waterCaustics|uRelief|uSky|backlitSSS|uField/);
    });
    view.dispose();
  }
});

// Second parked frame on 29b7155, same cameras, seeded play mode and post.
// Each row is [High calls, Low calls, High samplers, Low samplers].
const budget = {
  testsite:[74,43,14,12], depot:[47,25,15,12], skydeck:[46,24,14,12],
  spiredistrict:[46,28,12,12], canyonoutpost:[63,39,13,12], coastalmeridian:[40,17,14,12],
  neonquay:[46,21,15,11], chromehelix:[49,25,14,10], neorebirth:[61,35,14,12],
  froststation:[53,30,12,11], citadelruins:[46,25,13,12], verdantnexus:[40,22,14,13],
};

// Compile the real Three.js sources after includes, defines and light counts have
// been resolved. Intercept links to include off-camera materials, temporary PMREM
// programs, both shadow cascades and the full post chain in the sampler audit.
const entry = `
import * as T from "three";
import { mapWorld } from "/src/games/blockzero/maps/registry.js";
import { createMatch } from "/src/games/blockzero/sim.js";
import { createTheatre } from "/src/games/blockzero/theatre.js";
import { loadMapArt, setArtBudget } from "/src/games/blockzero/assets.js";
import * as lighting from "/src/games/blockzero/quality.js";
window.audit = async ({id, graphics, views, capture}) => {
  let seed = 30;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const high = graphics === "high";
  const renderer = new T.WebGLRenderer({powerPreference:"low-power"});
  const gl = renderer.getContext();
  const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!gpu.includes("SwiftShader")) throw Error(gpu);
  let stages = 0, peak = 0, total = 0;
  const samplers = new Set(Object.getOwnPropertyNames(WebGL2RenderingContext.prototype)
    .filter(name => /^(?:UNSIGNED_INT_|INT_)?SAMPLER_/.test(name)).map(name => gl[name]));
  const link = gl.linkProgram;
  gl.linkProgram = function(program) {
    link.call(this,program);
    for (const s of gl.getAttachedShaders(program)) {
      if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      stages++;
    }
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const count = gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);
    let units = 0;
    for (let i=0; i<count; i++) {
      const u = gl.getActiveUniform(program,i);
      if (samplers.has(u.type)) units += u.size;
    }
    peak = Math.max(peak,units);
    total += units;
  };
  const width = high && views.length ? 1920 : 320;
  renderer.setSize(width,width*9/16);
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  const world = mapWorld(id);
  setArtBudget(graphics);
  const art = await loadMapArt(id,world.manifest);
  const stage = {scene:new T.Scene(),camera:new T.PerspectiveCamera(62,16/9,.05,900),renderer,setDraw(){}};
  const theatre = createTheatre({stage,world,art,high,lighting:high ? lighting : undefined,
    settings:{graphics,aa:high?"smaa":"off",shadows:true,bloom:high}});
  const match = createMatch({world, mode:"tdm", size:2});
  for (const p of match.list) p.alive = false;
  theatre.attach(match,-1);
  theatre.post.resize();
  await theatre.map.details.start();
  const plants = new Set(["pine","fir","fern","jacaranda","palm_date","shrub","desert_trees"]);
  for (const [name,items] of [["Scenery",world.manifest.detail],["Field equipment",world.manifest.props]]) {
    if (!Array.isArray(items) || !items.some(([key])=>plants.has(key))) continue;
    const batch = theatre.map.group.getObjectByName(name);
    const mask = batch?.geometry.attributes.plant;
    if (!mask || !batch.material.customProgramCacheKey().startsWith("bz:canopy")) throw Error("Missing leaves on "+id);
    items.forEach(([key],i)=>{
      const {vertexStart,vertexCount}=batch.getGeometryRangeAt(batch.getGeometryIdAt(i));
      const expected = Number(plants.has(key));
      if (mask.getX(vertexStart)!==expected || mask.getX(vertexStart+vertexCount-1)!==expected)
        throw Error("Incorrect transmission on "+id+"/"+key);
    });
  }
  renderer.compile(stage.scene,stage.camera);
  const results = [];
  if (!views.length) views.push([...world.manifest.cameras.menu.flat(),62]);
  for (const [x,y,z,tx,ty,tz,fov] of views) {
    const options = {mode:"play",place(camera){
      camera.position.set(x,y,z);
      camera.fov=fov;
      camera.lookAt(tx,ty,tz);
    }};
    function frame() {
      theatre.capture();
      theatre.render(.12,options);
      theatre.hands.scene.visible=false;
      theatre.post();
      if (gl.getError() || gl.isContextLost()) throw Error("WebGL failure on "+id);
    }
    frame();
    frame();
    const calls = renderer.info.render.calls;
    const image = capture && !results.length ? renderer.domElement.toDataURL("image/webp",.965) : null;
    results.push({calls,image});
  }
  theatre.dispose();
  theatre.post.dispose();
  renderer.dispose();
  return {results,stages,peak,total};
};`;

test("SwiftShader compiles and links all 12 maps offline on High and Low", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 900000,
}, async t => {
  const { build } = await import("vite");
  const { chromium } = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const { output } = await build({
    configFile:false, logLevel:"error", define:{__ART_VERSION__:'"wave30a"'},
    plugins:[{name:"wave30a",resolveId:k=>k==="audit"?"\0audit":null,load:k=>k==="\0audit"?entry:null}],
    build:{write:false,copyPublicDir:false,minify:false,target:"es2022",
      rolldownOptions:{input:"audit",output:{entryFileNames:"audit.js"}}},
  });
  const bundle = new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_BIN || "/usr/bin/google-chrome",
    env:{...process.env,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""},
    args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
      "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking"],
  });
  t.after(()=>browser.close());
  if (capture) mkdirSync(gallery,{recursive:true});
  for (const graphics of ["high","low"]) for (const {id} of maps()) {
    const page = await browser.newPage({viewport:{width:1920,height:1080}});
    const errors = [];
    page.on("pageerror",e=>errors.push(e.stack));
    page.on("console",m=>{
      if (m.type()==="error" || /GL_INVALID|WebGL: INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text());
    });
    page.on("requestfailed",r=>errors.push(r.url()));
    page.on("response",r=>{ if (!r.ok()) errors.push(r.url()+" "+r.status()); });
    await page.route("**/*",route=>{
      const path = new URL(route.request().url()).pathname;
      if (path==="/") return route.fulfill({contentType:"text/html",body:'<!doctype html><body style="margin:0"><script type="module" src="/audit.js"></script>'});
      if (bundle.has(path)) return route.fulfill({contentType:"text/javascript",body:bundle.get(path)});
      if (path.startsWith("/blockzero/")) return route.fulfill({path:"public"+path});
      return route.fulfill({status:404});
    });
    await page.goto("http://localhost/");
    const [name,...view] = views[id] ?? [];
    const cameras = name ? [view] : [];
    if (id==="froststation") cameras.push(parked);
    const result = await page.evaluate(args=>window.audit(args),{id,graphics,views:cameras,capture:capture && !!name && graphics==="high"});
    await page.close();
    const {stages,peak,total,results} = result;
    const tier = graphics==="high" ? 0 : 1;
    const tag = id+" "+graphics;
    t.diagnostic([tag,stages+" stages",peak+" samplers",results.map(r=>r.calls).join("/")+" calls",total+" linked sampler slots"].join(" "));
    assert.deepEqual(errors,[]);
    assert.ok(stages>0 && stages%2===0,tag);
    assert.ok(peak>0 && peak<=15 && peak<=budget[id][tier+2],tag+" uses "+peak+" samplers");
    assert.ok(results[0].calls<=budget[id][tier],tag+" used "+results[0].calls+" draws");
    if (id==="froststation") assert.ok(results[1].calls<=[64,41][tier],tag+" parked benchmark");
    for (const r of results) {
      assert.ok(r.calls>0);
      if (id==="froststation") assert.ok(r.calls<=65);
      if (r.image) {
        const b = Buffer.from(r.image.split(",")[1],"base64");
        assert.deepEqual(webp(b),[1920,1080]);
        writeFileSync(new URL(id+"-"+name+".webp",gallery),b);
      }
    }
  }
});

test("all four inspected proofs are 1920 by 1080 WebP frames",()=>{
  for (const [id,[name]] of Object.entries(views))
    assert.deepEqual(webp(readFileSync(new URL(id+"-"+name+".webp",gallery))),[1920,1080],id);
});
