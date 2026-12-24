import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import test from "node:test";

const art = new URL("../public/blockzero/", import.meta.url);
const gallery = new URL("../docs/performance/blockzero-wave21c/", import.meta.url);
const views = {
  verdantnexus: {
    street: [1.8, 1.61, 10.6, 0, 7.3, -17, 60],
    interior: [-39.1, 1.52, -33, -27.7, 1.56, -35.3, 74],
    forest: [-185.5, 7.76, -152.2, -155, 10.7, -132, 59],
    harbor: [104, 2.1, 209, 73, 11.7, 177, 65],
  },
  neorebirth: {
    plaza: [-3.62, 2.72, 29.51, -2.81, 7.55, 12.49, 54],
    street: [50.91, 1.53, 4.67, 57.6, 4.2, -11, 61],
  },
};

function webp(b) {
  assert.equal(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 12), "RIFFWEBP");
  assert.equal(b.readUInt32LE(4) + 8, b.length);
  if (b.toString("ascii", 12, 16) === "VP8X") return [24, 27].map(at => b.readUIntLE(at, 3) + 1);
  assert.equal(b.toString("ascii", 12, 16), "VP8 ");
  return [26, 28].map(at => b.readUInt16LE(at) & 16383);
}

function pack(path, limit) {
  const bytes = readFileSync(new URL(path + ".glb", art));
  assert.ok(bytes.length <= limit, path + " is " + bytes.length + " bytes");
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8", 20, end));
  assert.ok(doc.extensionsRequired.includes("EXT_meshopt_compression"));
  const meshes = Object.fromEntries(doc.nodes.map(({ name, mesh }) => [name, doc.meshes[mesh].primitives[0]]));
  function image(slot) {
    const texture = doc.textures[slot.index];
    const im = doc.images[texture.extensions.EXT_texture_webp.source];
    const view = doc.bufferViews[im.bufferView], offset = end + 8 + (view.byteOffset ?? 0);
    return { name: im.name, size: webp(bytes.subarray(offset, offset + view.byteLength)) };
  }
  function material(key) {
    assert.ok(meshes[key], path + " missing " + key);
    return doc.materials[meshes[key].material];
  }
  function scan(key, name) {
    const { normalTexture, occlusionTexture, pbrMetallicRoughness: pbr } = material(key);
    assert.ok(Object.hasOwn(meshes[key].attributes, "TEXCOORD_0"));
    assert.equal(image(pbr.baseColorTexture).name, name);
    assert.equal(image(normalTexture).name, name + "-normal");
    assert.equal(image(pbr.metallicRoughnessTexture).name, name + "-arm");
    assert.equal(occlusionTexture.index, pbr.metallicRoughnessTexture.index);
  }
  return { meshes, material, image, scan, nodes: doc.nodes };
}

test("Verdant Nexus binds the scans, lamp spill and glass facades to the intended UV sets", () => {
  const world = pack("maps/verdantnexus/world", 2_400_000);
  const props = pack("tex/verdantnexus", 1_400_000);
  const trees = pack("tex/verdantnexus-detail", 2_400_000);
  world.scan("road", "asphalt_pit_lane");
  world.scan("stone", "concrete_wall_006");
  world.scan("tile", "dirty_concrete");
  world.scan("sand", "brown_mud_leaves_01");
  world.scan("alloy", "rusty_metal_02");
  props.scan("steel", "rusty_corrugated_iron");
  props.scan("horizon1", "cliff_side");
  for (const key of ["road", "tile"]) {
    assert.equal(world.material(key).emissiveTexture.texCoord, 1);
    assert.ok(Object.hasOwn(world.meshes[key].attributes, "TEXCOORD_1"));
  }
  for (const key of ["pine", "fir"]) {
    const m = trees.material(key);
    assert.equal(m.alphaMode, "MASK");
    assert.equal(trees.image(m.normalTexture).name, "pine_bark_nor_gl");
    assert.equal(trees.image(m.pbrMetallicRoughness.metallicRoughnessTexture).name, "pine_bark_arm");
  }
  const facades = [0, 1, 2, 3].map(i => props.material("office" + i));
  assert.equal(new Set(facades.map(m => props.image(m.emissiveTexture).name)).size, 4);
});

test("Neo Rebirth upgrades the initial scans at matching material slots after streaming", () => {
  const world = pack("maps/neorebirth/world", 1_800_000);
  const props = pack("tex/neorebirth", 1_100_000);
  const detail = pack("tex/neorebirth-detail", 2_600_000);
  world.scan("wet", "asphalt_pit_lane");
  world.scan("alloy", "concrete_wall_006");
  world.scan("freight", "rusty_corrugated_iron");
  world.scan("metal", "rusty_metal_02");
  props.scan("towerCliffs", "cliff_side");
  for (const key of Object.keys(detail.meshes)) assert.ok(world.meshes[key] || props.meshes[key], key);
  for (const key of ["wet", "alloy"]) {
    const m = detail.material(key);
    assert.deepEqual(detail.image(m.pbrMetallicRoughness.baseColorTexture).size, [2048, 2048]);
    assert.deepEqual(detail.image(m.normalTexture).size, [1024, 1024]);
  }
});

test("both maps batch the selected artist models and ship their attribution with the meshes", () => {
  const credits = readFileSync(new URL("maps/EXTRA_MAPS_CREDITS.md", art), "utf8");
  const shared = [
    "c9043d3066954260aef09877526f5b16", "92a9fab2c7e64bccbc0511be0096994e",
    "5849c107ecb7472bb1eef028f5b97f0d", "f4fb7741b2a94ae3938355c1c34554a8",
    "f13930bcb012407bb11360f2861b6536", "3f1e626ed7374579ac6aa51b37a26eae",
  ];
  const verdant = [
    "c271103cd2f84ed3992baeda6416bbb0", "ab3efdd259a54d4aba5f878eacbe3f20",
    "8bc4ca48b2e244ff8b5ba714a2ec1963", "da77a8c75ddd4d7a8391912ba35735b8",
    "b0d0304c927b450d904163fa43978519",
  ];
  for (const id of Object.keys(views)) {
    const nexus = id === "verdantnexus";
    const props = pack("tex/" + id, nexus ? 1_400_000 : 1_100_000);
    const m = props.material("streetscape");
    assert.equal(m.name, "props"); // Untiled in both world shaders.
    assert.equal(props.image(m.pbrMetallicRoughness.baseColorTexture).name, "streetscape");
    assert.equal(props.image(m.emissiveTexture).name, "shop-lights");
    const { sources } = props.nodes.find(n => n.name === "streetscape").extras;
    const expected = nexus ? [...shared, ...verdant] : [...shared];
    assert.deepEqual(sources.map(s => s.source.slice(-32)).sort(), expected.sort());
    for (const { author, source, license } of sources) {
      assert.match(license, /^CC-BY-4\.0 /);
      assert.ok(credits.includes(source) && credits.includes(author.split(" (")[0]), source);
    }
  }
});

// Optional, local proof run. Use the production theatre, streamed detail,
// shadows and colour grade. Intercept all URLs in memory, including the GLBs.
if (process.env.BZ_WAVE21C_CAPTURE === "1") test("capture both High maps on SwiftShader", { timeout: 420000 }, async t => {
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
      if (!stage.scene.getObjectByName("Palestinian flags")) throw Error("Missing flag rig");
      if (id==="verdantnexus" && !stage.scene.getObjectByName("Scenery")) throw Error("Missing woodland");
      window.draw = ({view,card}) => {
        theatre.capture();
        theatre.render(.12,{mode:"menu",place(camera){
          camera.position.fromArray(view);
          camera.fov=view[6];
          camera.aspect=16/9;
          camera.lookAt(...view.slice(3,6));
        }});
        theatre.hands.scene.visible=false;
        theatre.post();
        if (gl.getError()!==gl.NO_ERROR) throw Error("WebGL error rendering "+id);
        let preview;
        if (card) {
          const canvas=document.createElement("canvas");
          canvas.width=864; canvas.height=268;
          const ctx=canvas.getContext("2d");
          ctx.imageSmoothingQuality="high";
          ctx.drawImage(renderer.domElement,0,-85,864,486);
          preview=canvas.toDataURL("image/webp",.87);
        }
        return {frame:renderer.domElement.toDataURL("image/webp",.955),preview};
      };
      window.release = () => { theatre.dispose(); theatre.post.dispose(); renderer.dispose(); };
      return device;
    };`;
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave21c"' },
    plugins: [{ name: "capture", resolveId: k => k === "proof" ? "\0proof" : null, load: k => k === "\0proof" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022",
      rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const scratch = homedir() + "/.cache/botbento-scratch/w21c";
  mkdirSync(scratch, { recursive: true });
  mkdirSync(gallery, { recursive: true });
  process.env.TMPDIR = scratch;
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
    page.on("console", m => { if (m.type() === "error" || /WebGL: INVALID/.test(m.text())) errors.push(m.text()); });
    page.on("response", r => { if (!r.ok()) errors.push(r.status() + " " + r.url()); });
    page.on("requestfailed", r => errors.push(r.url()));
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html",
        body: '<!doctype html><body style="margin:0"><script type="module" src="/proof.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
      if (path.startsWith("/blockzero/")) return route.fulfill({ path: "public" + path });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => typeof window.setup === "function");
    t.diagnostic(await page.evaluate(id => window.setup(id), id));
    const decode = url => Buffer.from(url.split(",")[1], "base64");
    for (const [name, view] of Object.entries(shots)) {
      const card = name === Object.keys(shots)[0];
      if (card) await page.evaluate(view => { window.draw({view}); }, view);
      const { frame, preview } = await page.evaluate(args => window.draw(args), { view, card });
      assert.deepEqual(errors, []);
      writeFileSync(new URL(id + "-" + name + ".webp", gallery), decode(frame));
      if (preview) writeFileSync(new URL("maps/" + id + "/preview.webp", art), decode(preview));
    }
    await page.evaluate(() => window.release());
    await page.close();
  }
});

for (const [id, shots] of Object.entries(views)) test(id + " ships its sky, HDR probe, signage and full-HD proof", () => {
  const read = file => readFileSync(new URL("maps/" + id + "/" + file, art));
  assert.deepEqual(webp(read("sky.webp")), [2048, 1024]);
  assert.deepEqual(webp(read("preview.webp")), [864, 268]);
  const header = read("probe.hdr").toString("ascii", 0, 80);
  assert.ok(header.includes(id === "verdantnexus" ? "-Y 256 +X 512" : "-Y 128 +X 256"));
  const props = pack("tex/" + id, id === "verdantnexus" ? 1_400_000 : 1_100_000);
  assert.equal(props.material("lane").alphaMode, "MASK");
  assert.equal(props.image(props.material("tapestry").emissiveTexture).name, "displays");
  for (const key of Object.keys(shots)) {
    const path = new URL(id + "-" + key + ".webp", gallery);
    assert.deepEqual(webp(readFileSync(path)), [1920, 1080], path.pathname);
  }
});
