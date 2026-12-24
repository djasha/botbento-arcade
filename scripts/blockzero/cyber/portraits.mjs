// Run from the project root with Playwright and Sharp on NODE_PATH.
// node scripts/blockzero/cyber/portraits.mjs WORK
// Inspect the two frames per look in WORK before copying the WebPs to weapons/.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright"), sharp = require("sharp");
const out = process.argv[2];
if (!out) throw Error("Expected an output directory");
mkdirSync(out, { recursive: true });

// Serve the game code in memory. The same preview, materials, pose, lights,
// camera framing and post pass are used by the picker.
const entry = `
import * as THREE from "three";
import { createPreview, portraitCache } from "/src/games/blockzero/preview.js";
import { familyOf, prepareHero, setArtBudget, setTextureTier } from "/src/games/blockzero/assets.js";
import { createPost } from "/src/games/blockzero/post.js";

window.setup = async () => {
  const renderer = new THREE.WebGLRenderer({ powerPreference:"low-power", preserveDrawingBuffer:true });
  const gl = renderer.getContext();
  const name = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!name.includes("SwiftShader")) throw Error("CPU renderer required, got " + name);
  const canvas = renderer.domElement;
  document.body.appendChild(canvas);
  renderer.setSize(innerWidth, innerHeight);
  setArtBudget("high");
  setTextureTier(renderer, "high");
  const pack = await prepareHero({primary:"bx14"}, 0);
  for (const id of [5,8,14]) await prepareHero({primary:"bx14"}, id);
  const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, .05, 900);
  const post = createPost({renderer, camera, scenes:{world:new THREE.Scene(), hands:{visible:false}},
    settings:{graphics:"high", aa:"smaa", shadows:true, bloom:true}, high:true});
  const portraits = portraitCache();
  const preview = createPreview({theatre:{renderer, post, map:{}}, pack, canvas, motion:false, portraits});
  let angle = 0;
  window.draw = async ({look, turn, first}) => {
    if (first) {
      preview.show({look, gun:"bx14", rect:canvas.getBoundingClientRect()});
      preview.stick((turn-angle)/2.6, 0);
      angle = turn;
      preview.frame(.535);
      preview.update(.016);
    } else {
      const maps = await portraits.get(look, renderer);
      if (maps?.length!==3 || maps.some(t=>t.image.width!==2048 || t.image.height!==2048))
        throw Error("Invalid studio chart for " + look);
      await new Promise(requestAnimationFrame);
      for (let i=0; i<35; i++) preview.update(.033);
    }
    const source = pack[familyOf(look) ?? "operator"].getObjectByName("look"+look);
    const body = preview.scene.getObjectByName("operators").children.find(o=>o.material?.map && o.isBatchedMesh && o.geometry.attributes.skinIndex);
    const shader = {uniforms:{}, vertexShader:"", fragmentShader:""};
    body.material.userData.after(shader);
    const {uBlend,uBones} = shader.uniforms;
    const {data,width} = uBones.value.image;
    if (body.material.map!==source.material.map || body.material.normalMap!==source.material.normalMap ||
        data[(width-2)*4+3]!==look || uBlend.value!==(first?0:1)) throw Error("Atlas mismatch for " + look);
    post();
    if (gl.getError()) throw Error("WebGL failure on " + look);
  };
  return name;
};`;
const { output } = await build({
  configFile:false, logLevel:"error", base:"./", define:{__ART_VERSION__:'"studio"'},
  plugins:[{name:"studio", resolveId:id=>id==="studio"?"\0studio":null, load:id=>id==="\0studio"?entry:null}],
  build:{write:false, copyPublicDir:false, minify:false, target:"es2022",
    rolldownOptions:{input:"studio",output:{entryFileNames:"studio.js"}}},
});
const bundle = Object.fromEntries(output.map(f=>["/"+f.fileName, f.code ?? f.source]));
const browser = await chromium.launch({
  headless:true, executablePath:process.env.CHROMIUM,
  env:{...process.env,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""},
  args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking"],
});
try {
  const page = await browser.newPage({viewport:{width:660,height:720}});
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  page.on("console", m=>{if(m.type()==="error") errors.push(m.text());});
  await page.route("**/*", route=>{
    const path = new URL(route.request().url()).pathname;
    if (path==="/") return route.fulfill({contentType:"text/html",
      body:'<!doctype html><body style="margin:0;position:absolute;inset:0"><script type=module src="/studio.js"></script>'});
    if (bundle[path]) return route.fulfill({contentType:"text/javascript",body:bundle[path]});
    if (path.startsWith("/blockzero/")) return route.fulfill({path:"public"+path});
    return route.fulfill({status:404});
  });
  await page.goto("http://localhost/");
  console.log(await page.evaluate(()=>window.setup()));
  const angles = [0,0,0,0,0,-.12,0,-.12,-.47,-.025,-.03,-.34,-.32,-.55,-.52,-.25,-.36,-.35,-.53,-.43];
  for (const [look,turn] of angles.entries()) {
    for (const first of [true,false]) {
      await page.evaluate(options=>window.draw(options), {look,turn,first});
      const bytes = await page.screenshot({path:join(out, "card"+look+(first?"-first":"")+".png")});
      if (errors.length) throw Error(errors.join("\n"));
      if (first || look<8) continue;
      let quality=94, card;
      do {
        card = await sharp(bytes).resize(220,240).webp({quality,effort:6}).toBuffer();
        quality-=2;
      } while (card.length>15000 && quality>=78);
      if (card.length>15000) throw Error("Portrait exceeds budget for " + look);
      writeFileSync(join(out, "portrait"+look+".webp"), card);
      console.log(look, card.length);
    }
  }
} finally {
  await browser.close();
}
