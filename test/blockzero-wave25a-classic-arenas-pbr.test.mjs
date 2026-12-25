import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { art, pack, webp } from "./blockzero-map-art.mjs";

const read = path => readFileSync(new URL(path, art));
const gallery = new URL("../docs/performance/blockzero-wave25a/", import.meta.url);
const capture = process.env.BZ_WAVE25A_CAPTURE === "1";
const surfaces = {
  depot: {asphalt:"dirty_concrete", concrete:"concrete_wall_006", corrugated:"rusty_corrugated_iron",
    paint:"rusty_metal_02", planks:"weathered_planks"},
  skydeck: {paving:"asphalt_pit_lane", concrete:"dirty_concrete", corrugated:"rusty_corrugated_iron", paint:"rusty_metal_02"},
  testsite: {asphalt:"asphalt_pit_lane", concrete:"concrete_wall_006", planks:"weathered_planks", corrugated:"rusty_corrugated_iron"},
};

// 6c1977a, in order of layout and lightmap, world, equipment, optional scenery.
const fingerprints = {
  "depot": [
    "f2f1eb50a2033c16e45bd311dd7aea36437c336a382c8fb0bbd30fdd17e211c0",
    "744534c21661aca2bb9cb88357063cac79a27c8c8f67731c59d6d2530590315c",
    "3c5857b0f20f05ea561064484b43411ea744322672b492ea65ea40da172c4550"
  ],
  "skydeck": [
    "53257cde4571c48d0d29e6bd00c35010cc7d58bc8abded5b9970e056f190c6fb",
    "dafb3835cb0d5b48e13ca33e9de71615f8a02fa59d885f40814773af2ddd655f",
    "09832bf0fc45866d5797e190f141647e7c4df77488b3261436c5bd58b10a1928"
  ],
  "testsite": [
    "833a7fdadb48b6363474a4344fed230d16dfb51a8192e1a21890afba438ae8fb",
    "5434b1f53938b014b087ee349d8937def67623e95c0a0390752e6d2f3a51b374",
    "964f98091ca1ca67689266882204f73d6407af844a3b4d008f190b23df94a92a",
    "185ab712a31166dee2d96e5bb016ee998f53162ab7f7331ddfa43b70a472fa35"
  ]
};

function glb(path) {
  const bytes = read(path+".glb"), end = 20+bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8",20,end));
  function data(view) {
    const start = end+8+(view.byteOffset ?? 0);
    return bytes.subarray(start,start+view.byteLength);
  }
  return {doc, data};
}

// Fingerprint all quantized geometry, including the original TEXCOORD_1
// charts. Paint adds a separate detail channel alongside the original UVs.
function geometry(path) {
  const { doc, data } = glb(path), hash = createHash("sha256");
  const add = value => hash.update(JSON.stringify(value));
  for (const { name, mesh, translation, scale, rotation, matrix } of doc.nodes) {
    add([name, mesh, translation, scale, rotation, matrix]);
    for (const { attributes, indices, material } of doc.meshes[mesh].primitives) {
      add(doc.materials[material].name);
      for (const [key, i] of Object.entries({ indices, ...attributes })) {
        if (key === "COLOR_0") continue;
        if (key === "TEXCOORD_2" && doc.materials[material].name === "paint") continue;
        const { bufferView, ...a } = doc.accessors[i];
        const v = doc.bufferViews[bufferView], e = v.extensions.EXT_meshopt_compression;
        add([key, a, v.byteStride, e.mode, e.filter, e.byteStride, e.count]);
        hash.update(data(e));
      }
    }
  }
  return hash.digest("hex");
}

function layout(id) {
  const hash = createHash("sha256");
  for (const f of ["manifest.json", "light.webp", ...(id === "testsite" ? [] : ["collision.glb", "navmesh.json"])])
    hash.update(read("maps/"+id+"/"+f));
  return hash.update(JSON.stringify(mapWorld(id).nav.export())).digest("hex");
}

const atlases = id => id === "testsite" ? [id, "testsite-detail"] : [id];

test("the seven lightmapped arena GLBs fit the original combined byte count", () => {
  let total = 0;
  for (const id of Object.keys(surfaces)) {
    const size = read("maps/"+id+"/world.glb").length;
    if (id === "testsite") assert.ok(size < 3_500_000, size+" bytes");
    total += size;
    for (const k of atlases(id)) total += read("tex/"+k+".glb").length;
  }
  assert.ok(total <= 11_886_540, total+" bytes");
});

for (const [id, tiles] of Object.entries(surfaces)) {
  const path = "maps/"+id+"/world";
  test(id+" retains the original collision, navigation, transforms, faces and light charts", () => {
    assert.deepEqual([layout(id), geometry(path), ...atlases(id).map(k => geometry("tex/"+k))], fingerprints[id]);
    const {doc} = glb(path);
    assert.deepEqual(doc.nodes.map(n => n.name), id === "depot" ? ["world","props"] : ["world","props","far"]);
    for (const node of doc.nodes) if (node.name !== "far") {
      for (const {attributes} of doc.meshes[node.mesh].primitives) {
        const light = doc.accessors[attributes.TEXCOORD_1];
        assert.equal(light.type, "VEC2");
        assert.equal(light.count, doc.accessors[attributes.POSITION].count);
      }
    }
  });

  test(id+" uses registered 2K colour, normal and packed material maps on the playable surfaces", () => {
    const {doc, data} = glb(path);
    function check(slot, name, side) {
      const im = doc.images[doc.textures[slot.index].extensions.EXT_texture_webp.source];
      assert.equal(im.name, name);
      assert.deepEqual(webp(data(doc.bufferViews[im.bufferView])), [side, side]);
    }
    for (const [key, name] of Object.entries(tiles)) {
      const m = doc.materials.find(m => m.name === key), p = m.pbrMetallicRoughness;
      check(p.baseColorTexture, name, 2048);
      check(m.normalTexture, name+"-normal", 512);
      check(p.metallicRoughnessTexture, name+"-arm", 256);
      assert.deepEqual(p.metallicRoughnessTexture, m.occlusionTexture);
      if (key === "paint") {
        const {attributes} = doc.meshes[0].primitives.find(pr => doc.materials[pr.material] === m);
        const uv = doc.accessors[attributes.TEXCOORD_2];
        assert.equal(uv.type, "VEC2");
        assert.equal(uv.count, doc.accessors[attributes.POSITION].count);
        for (const tex of [p.baseColorTexture, m.normalTexture, m.occlusionTexture]) {
          assert.equal(tex.texCoord, 2);
          assert.deepEqual(tex.extensions.KHR_texture_transform.scale, [24,24]);
        }
      }
    }
  });

  test(id+" equipment shares PBR channels and credits every catalog model", () => {
    const credits = read("maps/EXTRA_MAPS_CREDITS.md").toString().split("## Wave 25A").at(-1);
    for (const key of atlases(id)) {
      const atlas = pack("tex/"+key, 1_800_000);
      for (const {name, extras} of atlas.nodes) {
        atlas.scan(name, key+"-equipment");
        assert.ok(credits.includes("["+extras.name+"]("+extras.source+") | "+extras.author+" |"), name);
        assert.equal(extras.license, extras.source.startsWith("https://polyhaven.com/") ? "CC0-1.0" : "CC-BY-4.0");
      }
    }
  });
}

// The first view also supplies the lobby card. Draw ceilings were measured
// on 6c1977a with these same 1080p High cameras after all details streamed.
const views = {
  depot: {
    yard: [12.6, 5.9, 13.4, -3.5, 2.86, -1, 59],
    interior: [2.86, 1.3, -4.25, -5.7, 1.4, -10.6, 72],
  },
  skydeck: {
    helipad: [5.63, 5.8, 6.82, -1.7, 3.62, -1.25, 68],
    skyline: [-1.58, 4.43, -6.2, 9.6, 5.94, 5, 64],
  },
  testsite: {
    courtyard: [-8.8, 2.58, 8.7, -1.4, 2.22, -4.7, 59],
    lane: [-8.79, 1.5, -14.34, -10.25, 2.42, 1.8, 67],
  },
};
const budgets = {depot: 48, skydeck: 47, testsite: 73};

// The shared captureMaps fixture requires a streetscape mesh. These arenas
// instead use light charts and separately streamed, batched field equipment.
test("SwiftShader loads every lightmap and renders both High views within the original draw counts", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 420000,
}, async t => {
  const { build } = await import("vite");
  const { chromium } = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const entry = `
    import * as THREE from "three";
    import { mapWorld } from "/src/games/blockzero/maps/registry.js";
    import { createTheatre } from "/src/games/blockzero/theatre.js";
    import { loadMapArt, setArtBudget } from "/src/games/blockzero/assets.js";
    import { createMatch } from "/src/games/blockzero/sim.js";
    import * as lighting from "/src/games/blockzero/quality.js";
    window.setup = async id => {
      const renderer = new THREE.WebGLRenderer({powerPreference:"low-power"});
      const gl = renderer.getContext();
      const device = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
      if (!device.includes("SwiftShader")) throw Error(device);
      renderer.setSize(1920,1080);
      renderer.shadowMap.type = THREE.PCFShadowMap;
      document.body.appendChild(renderer.domElement);
      const world = mapWorld(id);
      setArtBudget("high");
      const art = await loadMapArt(id,world.manifest);
      const stage = {scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(62,16/9,.05,900),renderer,setDraw(){}};
      const theatre = createTheatre({stage,world,art,lighting,high:true,
        settings:{graphics:"high",aa:"smaa",shadows:true,bloom:true}});
      const match = createMatch({world,mode:"tdm",size:2});
      for (const p of match.list) p.alive=false;
      theatre.attach(match,-1);
      theatre.post.resize();
      await theatre.map.details.start();
      const required = ["Field equipment", "Scenery", "Palestinian flags"];
      if (id === "skydeck") required.push("City");
      for (const name of required)
        if (!stage.scene.getObjectByName(name)) throw Error("Missing "+name+" on "+id);
      if (!art.sky || !art.hdr || art.light?.channel !== 1) throw Error("Missing environment on "+id);
      art.scene.traverse(o => {
        if (o.isMesh && o.geometry.attributes.uv1 && o.material.lightMap !== art.light)
          throw Error("Missing baked lighting on "+o.name);
      });
      window.draw = ({view,card,capture}) => {
        theatre.capture();
        theatre.render(.12,{mode:"menu",place(camera){
          camera.position.fromArray(view);
          camera.fov=view[6];
          camera.aspect=16/9;
          camera.lookAt(...view.slice(3,6));
        }});
        theatre.hands.scene.visible=false;
        theatre.post();
        if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw Error("WebGL error rendering "+id);
        const {calls,triangles}=renderer.info.render;
        if (!capture) return {calls,triangles};
        let preview;
        if (card) {
          const canvas=document.createElement("canvas");
          canvas.width=864; canvas.height=268;
          const ctx=canvas.getContext("2d");
          ctx.imageSmoothingQuality="high";
          ctx.drawImage(renderer.domElement,0,-85,864,486);
          preview=canvas.toDataURL("image/webp",.87);
        }
        return {calls,triangles,frame:renderer.domElement.toDataURL("image/webp",.955),preview};
      };
      window.release = () => { theatre.dispose(); theatre.post.dispose(); renderer.dispose(); };
      return device;
    };`;
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: JSON.stringify("wave25a") },
    plugins: [{ name: "capture", resolveId: k => k === "proof" ? "\0proof" : null, load: k => k === "\0proof" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022",
      rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  if (capture) mkdirSync(gallery, { recursive: true });
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.CHROMIUM,
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
  });
  t.after(() => browser.close());
  for (const [id, shots] of Object.entries(views)) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.stack));
    page.on("console", m => { if (m.type() === "error" || /WebGL: INVALID|GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text()); });
    page.on("response", r => { if (!r.ok()) errors.push(r.status() + " " + r.url()); });
    page.on("requestfailed", r => errors.push(r.url()));
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html",
        body: '<!doctype html><body style="margin:0"><script type="module" src="/proof.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
      if (path.startsWith("/blockzero/")) return route.fulfill({ path: "public"+path });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => typeof window.setup === "function");
    t.diagnostic(await page.evaluate(id => window.setup(id), id));
    const decode = url => Buffer.from(url.split(",")[1], "base64");
    for (const [name, view] of Object.entries(shots)) {
      const card = name === Object.keys(shots)[0];
      if (card) await page.evaluate(view => { window.draw({view}); }, view);
      const { frame, preview, calls, triangles } = await page.evaluate(args => window.draw(args), { view, card, capture });
      t.diagnostic(id + " " + name + " — " + calls + " draws, " + triangles + " triangles");
      assert.deepEqual(errors, []);
      assert.ok(calls > 0 && calls <= budgets[id], id + " " + name + " " + calls + " draws");
      if (!capture) continue;
      writeFileSync(new URL(id + "-" + name + ".webp", gallery), decode(frame));
      if (preview) writeFileSync(new URL("maps/" + id + "/preview.webp", art), decode(preview));
    }
    await page.evaluate(() => window.release());
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("each classic arena ships a matched hemisphere, HDR probe, lobby card and two 1080p proofs", () => {
  for (const [id, shots] of Object.entries(views)) {
    const folder = "maps/"+id+"/";
    assert.deepEqual(webp(read(folder+"sky.webp")), [2048, 1024]);
    assert.match(read(folder+"probe.hdr").toString("ascii", 0, 80), /-Y 128 \+X 256/);
    assert.deepEqual(webp(read(folder+"preview.webp")), [864, 268]);
    for (const name of Object.keys(shots))
      assert.deepEqual(webp(readFileSync(new URL(id+"-"+name+".webp", gallery))), [1920, 1080]);
  }
});
