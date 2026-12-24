import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

export const art = new URL("../public/blockzero/", import.meta.url);
export function webp(b) {
  assert.equal(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 12), "RIFFWEBP");
  assert.equal(b.readUInt32LE(4) + 8, b.length);
  if (b.toString("ascii", 12, 16) === "VP8X") return [24, 27].map(at => b.readUIntLE(at, 3) + 1);
  assert.equal(b.toString("ascii", 12, 16), "VP8 ");
  return [26, 28].map(at => b.readUInt16LE(at) & 16383);
}

export function pack(path, limit) {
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

export async function captureMaps(t, views, gallery, version, cache, budgets = {}) {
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
      const flags = stage.scene.getObjectByName("Palestinian flags");
      if (!flags) throw Error("Missing flag rig");
      if ((id==="neonquay" || id==="chromehelix") &&
          flags.material.uniforms.linen?.value !== art.props.getObjectByName("billboard").material.map)
        throw Error("Missing woven cloth atlas");
      if (id==="citadelruins" && flags.material.uniforms.linen?.value !== art.props.getObjectByName("cloth").material.map)
        throw Error("Missing woven cloth on the ramparts");
      if (["canyonoutpost","coastalmeridian","spiredistrict"].includes(id)) {
        const cloth = stage.scene.getObjectByName("cloth")?.material.map;
        if (!cloth || flags.material.uniforms.linen?.value !== cloth || !stage.scene.getObjectByName("streetscape"))
          throw Error("Missing woven cloth or artist props on "+id);
        if (world.manifest.detail && !Object.keys(art.dressing).length)
          throw Error("Missing streamed details on "+id);
        if (id==="coastalmeridian" && !stage.scene.getObjectByName("Thousand Sunny"))
          throw Error("Missing ship at the mooring");
      }
      if (["froststation","citadelruins","neorebirth"].includes(id) &&
          (!art.vehicles?.getObjectByName("rover_body") || !Object.keys(art.dressing).length))
        throw Error("Missing vehicle or streamed fixtures on "+id);
      if (!art.props.getObjectByName("streetscape")) throw Error("Missing street models");
      if (id==="verdantnexus" && !stage.scene.getObjectByName("Scenery")) throw Error("Missing woodland");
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
        if (gl.getError()!==gl.NO_ERROR) throw Error("WebGL error rendering "+id);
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
    configFile: false, logLevel: "error", define: { __ART_VERSION__: JSON.stringify(version) },
    plugins: [{ name: "capture", resolveId: k => k === "proof" ? "\0proof" : null, load: k => k === "\0proof" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022",
      rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const scratch = homedir() + "/.cache/botbento-scratch/" + cache;
  mkdirSync(scratch, { recursive: true });
  if (gallery) mkdirSync(gallery, { recursive: true });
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
    page.on("console", m => { if (m.type() === "error" || /WebGL: INVALID|GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text()); });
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
      // The first shot supplies the card. A dedicated "card" angle can
      // accommodate the wider crop. Benchmarks never overwrite map art.
      const card = name === Object.keys(shots)[0], capture = !!gallery && name !== "benchmark";
      if (card) await page.evaluate(view => { window.draw({view}); }, view);
      const { frame, preview, calls, triangles } = await page.evaluate(args => window.draw(args), { view, card, capture });
      t.diagnostic(id + " " + name + " — " + calls + " draws, " + triangles + " triangles");
      assert.deepEqual(errors, []);
      if (budgets[id]) assert.ok(calls > 0 && calls <= budgets[id], id + " " + name + " " + calls + " draws");
      if (!capture) continue;
      if (name !== "card") writeFileSync(new URL(id + "-" + name + ".webp", gallery), decode(frame));
      if (preview) writeFileSync(new URL("maps/" + id + "/preview.webp", art), decode(preview));
    }
    await page.evaluate(() => window.release());
    assert.deepEqual(errors, []);
    await page.close();
  }
}
