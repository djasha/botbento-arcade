// Wave 35C: live Poly Haven previews, lighting modes, the floor grid and
// previous / next in the /library asset inspector.
// The browser half drives Chrome over its DevTools protocol (no packages), with
// WebGL on SwiftShader, against dist/ served by the Worker under its own CSP.
// Poly Haven is answered from here by intercepting its real addresses, so the
// page's policy is tested too and nothing leaves the machine.
// Run `npm run build` first. WAVE35C_SHOTS=<folder> also captures the page.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { emptyState, lightingModes, links, prepare, previewSource, previewURL, search } from "../src/library.js";
import { gridStep, lightingPresets, polyhavenModel } from "../src/library-preview.js";
import { ids } from "../scripts/pack.mjs";
import { serveSite, siteOrigin } from "../worker/site.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const catalog = JSON.parse(readFileSync(join(root, "public/library/catalog.json"), "utf8"));
const assets = prepare(structuredClone(catalog.assets));
const byId = id => assets.find(a => a.id === id);
const pick = source => assets.find(a => a.source === source);
const originals = search(assets, { ...emptyState, src: "arcade" }).hits;

// A Poly Haven model as its API describes it: the buffer lives under another resolution.
const cdn = "https://dl.polyhaven.org/file/ph-assets/Models/";
const wrench = byId("polyhaven-adjustable_wrench");
const manifestURL = links(wrench, catalog.templates).files;
const entry = (path, size = 100) => ({ url: cdn + path, size, md5: "0" });
const listing = (...resolutions) => ({ gltf: Object.fromEntries(resolutions.map(res => [res, { gltf: {
  ...entry(`gltf/${res}/box/box_${res}.gltf`),
  include: {
    "box.bin": entry("gltf/8k/box/box.bin", 500),
    [`textures/box diff_${res}.png`]: entry(`png/${res}/box/box%20diff_${res}.png`, 200),
    [`textures/box_glow_${res}.png`]: entry(`png/${res}/box/box_glow_${res}.png`, 300),
  },
} }])) });

// ---------------------------------------------------------------- Node only

test("a Poly Haven file list resolves to its 1k glTF and everything it names", () => {
  const model = polyhavenModel(listing("8k", "2k", "1k"));
  assert.equal(model.resolution, "1k");
  assert.equal(model.url, cdn + "gltf/1k/box/box_1k.gltf");
  assert.deepEqual(model.files, {
    "box.bin": cdn + "gltf/8k/box/box.bin",
    "textures/box diff_1k.png": cdn + "png/1k/box/box%20diff_1k.png",
    "textures/box_glow_1k.png": cdn + "png/1k/box/box_glow_1k.png",
  });
  assert.equal(model.bytes, 1100);
  assert.equal(polyhavenModel(listing("4k", "2k")).resolution, "2k", "2k when there is no 1k");
  const bare = { gltf: { "1k": { gltf: { url: cdn + "gltf/1k/a/a.gltf" } } } };
  assert.deepEqual(polyhavenModel(bare), { resolution: "1k", url: cdn + "gltf/1k/a/a.gltf", files: {}, bytes: 0 });

  // A broken 1k gives way to a whole 2k.
  for (const spoil of [m => { m.url = "ftp://x/a.gltf"; }, m => { m.url = cdn + "a.glb"; }, m => { m.include["box.bin"] = {}; },
    m => { m.include["box.bin"] = entry("x.bin"); m.include["box.bin"].url = "https://example.test/x.bin"; }, m => { m.include = "no"; }]) {
    const both = listing("1k", "2k");
    spoil(both.gltf["1k"].gltf);
    assert.equal(polyhavenModel(both).resolution, "2k", String(spoil));
  }
});

test("an empty or malformed file list resolves to nothing", () => {
  for (const manifest of [undefined, null, 0, "text", [], {}, { gltf: null }, { gltf: {} }, { gltf: { "1k": {} } },
    { gltf: { "1k": { gltf: {} } } }, { gltf: { "1k": { gltf: { url: 7 } } } }, listing("4k", "8k"),
    { gltf: { "1k": { gltf: { url: "https://dl.polyhaven.org.example.test/a.gltf" } } } },
    { gltf: { "1k": { gltf: { url: cdn + "a.gltf", include: { "a.bin": null } } } } }]) {
    assert.equal(polyhavenModel(manifest), null, JSON.stringify(manifest));
  }
});

test("which assets can be previewed, and from where", () => {
  const t = catalog.templates, mine = originals.find(a => a.id === "arcade-apexgt");
  assert.equal(previewSource(mine, t, "http://127.0.0.1/library"), "http://127.0.0.1/artifacts/apexgt.glb");
  assert.equal(previewSource(pick("objaverse"), t), links(pick("objaverse"), t).objaverseUrl);
  const poly = assets.filter(a => a.source === "polyhaven");
  assert.equal(poly.length, 135);
  for (const a of poly) {
    assert.match(previewSource(a, t), /^https:\/\/api\.polyhaven\.com\/files\/[\w-]+$/, a.id);
    assert.equal(previewURL(a, t), undefined, "still no direct GLB");
  }
  assert.equal(previewSource(pick("sketchfab"), t), undefined);
});

test("the lighting modes and the grid squares", () => {
  assert.deepEqual(lightingModes, ["studio", "daylight", "cyber"]);
  assert.deepEqual(Object.keys(lightingPresets), lightingModes);
  // The same number of lights, so switching never rebuilds a shader.
  for (const preset of Object.values(lightingPresets)) assert.equal(preset.lights.length, 4);
  assert.equal(lightingPresets.studio.environment, .65);
  assert.deepEqual([.05, .25, .9, 1, 4.5, 30, 31, 250, 900].map(gridStep), [.01, .1, .1, 1, 1, 1, 10, 10, 100]);
  assert.equal(gridStep(Infinity), 1);
});

test("only /library may reach Poly Haven", async () => {
  const games = new Set(["blockzero"]);
  const policy = async path => (await serveSite(new Request(siteOrigin + path), games,
    async () => new Response("<p>", { headers: { "Content-Type": "text/html" } }))).headers.get("Content-Security-Policy");
  const connect = text => /connect-src ([^;]+)/.exec(text)[1].split(" ");
  for (const path of ["/library", "/library.html"]) {
    const sources = connect(await policy(path));
    for (const host of ["https://api.polyhaven.com", "https://dl.polyhaven.org"]) assert.ok(sources.includes(host), path + " " + host);
    assert.ok(sources.includes("blob:") && !sources.includes("*"));
  }
  assert.doesNotMatch(/img-src ([^;]+)/.exec(await policy("/library"))[1], /dl\.polyhaven/, "textures arrive as blobs");
  for (const path of ["/", "/blockzero.html"]) assert.doesNotMatch(await policy(path), /polyhaven|huggingface/, path);
});

// ---------------------------------------------------------------- the browser

const dist = join(root, "dist");
const built = existsSync(join(dist, "library.html")) && existsSync(join(dist, "artifacts/lantern.glb"));
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const shots = process.env.WAVE35C_SHOTS && resolve(process.env.WAVE35C_SHOTS);

function png(red, green, blue) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(4);
  head.writeUInt32BE(4, 4);
  head.set([8, 2], 8);
  const row = [0, ...Array(4).fill([red, green, blue]).flat()];
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.from(Array(4).fill(row).flat()))), chunk("IEND", Buffer.alloc(0))]);
}

/** A half-metre box as Poly Haven ships one: .gltf, a separate .bin and textures. */
function box(resolution = "1k") {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const first = positions.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0], n = [0, 0, 0];
      p[axis] = .25 * side;
      p[(axis + 1) % 3] = .25 * u * side;
      p[(axis + 2) % 3] = .25 * v;
      n[axis] = side;
      positions.push(...p);
      normals.push(...n);
      uvs.push((u + 1) / 2, (v + 1) / 2);
    }
    indices.push(...[0, 1, 2, 0, 2, 3].map(i => first + i));
  }
  const parts = [new Float32Array(positions), new Float32Array(normals), new Float32Array(uvs), new Uint16Array(indices)]
    .map(a => Buffer.from(a.buffer));
  let offset = 0;
  const bufferViews = parts.map(part => {
    const view = { buffer: 0, byteOffset: offset, byteLength: part.length };
    offset += Math.ceil(part.length / 4) * 4;
    return view;
  });
  const bin = Buffer.alloc(offset);
  parts.forEach((part, i) => part.copy(bin, bufferViews[i].byteOffset));
  const gltf = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 },
      emissiveTexture: { index: 1 }, emissiveFactor: [1, 1, 1] }],
    textures: [{ source: 0 }, { source: 1 }],
    images: [{ uri: `textures/box%20diff_${resolution}.png` }, { uri: `textures/box_glow_${resolution}.png` }],
    buffers: [{ uri: "box.bin", byteLength: bin.length }], bufferViews,
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: "VEC3", min: [-.25, -.25, -.25], max: [.25, .25, .25] },
      { bufferView: 1, componentType: 5126, count: 24, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: 24, type: "VEC2" },
      { bufferView: 3, componentType: 5123, count: 36, type: "SCALAR" }],
  });
  const files = polyhavenModel(listing(resolution));
  return new Map([
    [files.url, { type: "model/gltf+json", body: gltf }],
    [files.files["box.bin"], { type: "application/octet-stream", body: bin }],
    [files.files[`textures/box diff_${resolution}.png`], { type: "image/png", body: png(20, 20, 20) }],
    // The glow is pure green: seeing it proves a texture was fetched and applied.
    [files.files[`textures/box_glow_${resolution}.png`], { type: "image/png", body: png(0, 255, 0) }],
  ]);
}
const json = value => ({ type: "application/json", body: JSON.stringify(value) });
/** Everything Poly Haven would answer for the wrench, which here is a box. */
const polyhaven = (resolution = "1k", manifest = listing(resolution, "4k")) => new Map([
  [manifestURL, json(manifest)],
  [links(wrench, catalog.templates).thumb.replace("width=512&height=288", "width=1280&height=720"), { type: "image/png", body: png(90, 90, 90) }],
  [links(wrench, catalog.templates).thumb, { type: "image/png", body: png(90, 90, 90) }],
  ...box(resolution),
]);

/** dist/ behind the Worker, so every response carries the headers of the live site. */
async function serve() {
  const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
  const games = new Set(ids);
  const load = async url => {
    const name = url.slice(url.indexOf("botbento-arcade/") + "botbento-arcade/".length), file = join(dist, name);
    if (!existsSync(file)) return new Response("", { status: 404 });
    return new Response(readFileSync(file), { headers: { "content-type": types[name.split(".").pop()] ?? "application/octet-stream" } });
  };
  const server = createServer(async (request, response) => {
    const answer = await serveSite(new Request(siteOrigin + request.url), games, load);
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    response.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  return { server, base: "http://127.0.0.1:" + server.address().port + "/" };
}

async function browser() {
  const profile = mkdtempSync(join(tmpdir(), "wave35c-chrome-"));
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile,
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--disable-gpu-compositing",
    "--no-first-run", "--no-default-browser-check", "about:blank"],
  { env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" }, stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((done, fail) => {
    let text = "";
    child.stderr.on("data", data => {
      const found = /DevTools listening on (ws:\S+)/.exec(text += data);
      if (found) done(found[1]);
    });
    child.once("exit", code => fail(Error("Chrome exited " + code + "\n" + text)));
  });
  const socket = new WebSocket(address);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let sequence = 0;
  const waiting = new Map(), listeners = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach(listen => listen(message));
    const job = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) job.fail(Error(job.method + ": " + message.error.message));
    else job.done(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    waiting.set(++sequence, { method, done, fail });
    socket.send(JSON.stringify({ id: sequence, method, params, sessionId }));
  });
  async function close() {
    const gone = new Promise(done => child.once("exit", done));
    await send("Browser.close").catch(() => child.kill());
    await gone;
    socket.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return { send, listeners, close };
}

// Keeps hold of every WebGL context, blob address and fetch signal the page makes.
const spy = `{
  window.contexts = new Set();
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    const made = get.call(this, kind, ...rest);
    if (kind === "webgl2" && made) contexts.add(made);
    return made;
  };
  window.blobs = new Set();
  const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = blob => { const url = create(blob); blobs.add(url); return url; };
  URL.revokeObjectURL = url => { blobs.delete(url); revoke(url); };
  window.fetches = [];
  const load = window.fetch.bind(window);
  window.fetch = (url, options) => { fetches.push({ url: String(url), signal: options?.signal }); return load(url, options); };
}`;

/**
 * One tab at one size. Requests for other hosts are answered from `remote`:
 * a response, "hang", or, for an address it lacks, a failed connection.
 */
async function open(chromium, base, { width = 1280, height = 720, path = "library?src=arcade", remote = new Map() } = {}) {
  const { targetId } = await chromium.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await chromium.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => chromium.send(method, params, sessionId);
  const errors = [], requests = [];
  chromium.listeners.push(({ sessionId: from, method, params }) => {
    if (from !== sessionId) return;
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && (params.type === "error" || params.type === "assert"))
      errors.push(params.args.map(a => a.description ?? a.value).join(" "));
    if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(params.entry.text + " " + (params.entry.url ?? ""));
    if (method === "Network.requestWillBeSent") requests.push(params.request.url);
    if (method === "Fetch.requestPaused") {
      const { requestId, request } = params, answer = remote.get(request.url);
      if (answer === "hang") return;
      // The page may have given up on a request before its answer is sent.
      if (!answer) send("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" }).catch(() => {});
      else send("Fetch.fulfillRequest", { requestId, responseCode: answer.status ?? 200,
        responseHeaders: [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Content-Type", value: answer.type ?? "text/plain" }],
        body: Buffer.from(answer.body ?? "").toString("base64") }).catch(() => {});
    }
  });
  for (const domain of ["Page", "Runtime", "Log", "Network"]) await send(domain + ".enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Fetch.enable", { patterns: [{ urlPattern: "https://*" }] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: spy });
  const phone = width < 600;
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: phone });
  if (phone) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await send("Page.bringToFront");

  async function run(code) {
    const { result, exceptionDetails } = await send("Runtime.evaluate",
      { expression: code, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async function until(code, what = code, limit = 60_000) {
    for (const end = Date.now() + limit; Date.now() < end; await sleep(80)) if (await run(code)) return;
    throw Error("Timed out waiting for " + what + "\n" + errors.join("\n"));
  }
  const click = selector => run(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); node.focus(); node.click(); return true; })()`);
  const goto = async address => {
    await send("Page.navigate", { url: base + address });
    await until(`document.readyState === "complete" && / of /.test(document.getElementById("count")?.textContent)`, "the catalog");
  };
  const capture = async (clip, format = "png") => (await send("Page.captureScreenshot",
    { format, ...(format === "webp" ? { quality: 88 } : {}), ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data;
  await goto(path);
  return { send, run, until, click, goto, capture, errors, requests, remote, close: () => chromium.send("Target.closeTarget", { targetId }) };
}

const key = async (page, name, code, modifiers = 0) => {
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code, modifiers });
};
const right = page => key(page, "ArrowRight", 39), left = page => key(page, "ArrowLeft", 37);
const button = (id, text) => `[...document.querySelectorAll('.lib-card[data-id="${id}"] .lib-look button')].find(b => b.textContent === ${JSON.stringify(text)})`;
const press = (page, id, text) => page.run(`(() => { const b = ${button(id, text)}; b.focus(); b.click(); return true; })()`);
const stage = `document.getElementById("insp-stage").dataset.state`;
const text = (page, id) => page.run(`document.getElementById("${id}").textContent`);
const pressed = (page, selector) => page.run(`document.querySelector('${selector}').getAttribute("aria-pressed")`);
const ready = async page => {
  await page.until(`${stage} === "ready" || ${stage} === "failed"`, "the preview");
  assert.equal(await page.run(stage), "ready", await text(page, "insp-msg") + page.errors.join("\n"));
};
const canvases = page => page.run(`document.querySelectorAll("#insp-view canvas").length`);
const liveContexts = page => page.run(`[...contexts].filter(gl => !gl.isContextLost()).length`);
const glError = page => page.run(`document.querySelector("#insp-view canvas").getContext("webgl2").getError()`);
/** Hold the model still in its first view. */
const still = async page => {
  if (await pressed(page, "#insp-spin") === "true") await page.click("#insp-spin");
  await page.click("#insp-reset");
};

/** The canvas as it is on screen, without what lies over it. Capture clips count from the top of the page. */
async function look(page) {
  const clip = await page.run(`new Promise(done => {
    for (const id of ["insp-tools", "insp-scale"]) document.getElementById(id).style.visibility = "hidden";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const r = document.querySelector("#insp-view canvas").getBoundingClientRect();
      done({ x: r.x + scrollX, y: r.y + scrollY, width: Math.floor(r.width), height: Math.floor(r.height) });
    }));
  })`);
  const data = await page.capture(clip);
  await page.run(`for (const id of ["insp-tools", "insp-scale"]) document.getElementById(id).style.visibility = ""; true`);
  return data;
}
/** Run `code` over the pixels of captures, inside the page. */
const pixels = (page, captures, code) => page.run(`(async () => {
  const read = async data => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height), ink = canvas.getContext("2d");
    ink.drawImage(image, 0, 0);
    return ink.getImageData(0, 0, image.width, image.height).data;
  };
  const [a, b] = await Promise.all(${JSON.stringify(captures)}.map(read));
  ${code}
})()`);
const differ = (page, one, two) => pixels(page, [one, two], `let changed = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) changed++;
  return changed / (a.length / 4);`);

/** Nothing sticks out sideways, and no button or heading of the chrome is cut short. */
const layout = page => page.run(`(() => {
  const wide = document.documentElement, box = document.getElementById("inspector");
  const scroller = node => node.closest("#cats, #quick, .lib-tags, .lib-body h2, .lib-by, pre");
  const out = [], cut = [];
  for (const node of (box.open ? box : document.body).querySelectorAll("*")) {
    const r = node.getBoundingClientRect();
    if (!r.width || scroller(node) || node.closest(".lib-offscreen, svg")) continue;
    if (r.right > wide.clientWidth + .5 || r.left < -.5) out.push(node.tagName + "." + node.className);
  }
  for (const node of document.querySelectorAll("button, .lib-btn, h1, .insp-head h2, .insp-facts dd, .lib-brand, #insp-place"))
    if (node.clientWidth && node.scrollWidth > node.clientWidth + 1) cut.push(node.tagName + " " + node.textContent.slice(0, 40));
  const inner = box.open ? [box, ...box.querySelectorAll(".insp-head, .insp-main, .insp-side, .insp-tools, .insp-light")].filter(n => n.scrollWidth > n.clientWidth + 1).length : 0;
  return { overflow: Math.max(0, wide.scrollWidth - wide.clientWidth), body: Math.max(0, document.body.scrollWidth - wide.clientWidth), out: out.slice(0, 5), cut: cut.slice(0, 5), inner };
})()`);
const clean = { overflow: 0, body: 0, out: [], cut: [], inner: 0 };
const snap = async (page, name) => {
  if (!shots) return;
  await page.run(`document.activeElement?.blur(); true`);
  await sleep(500);
  mkdirSync(shots, { recursive: true });
  writeFileSync(join(shots, name + ".webp"), Buffer.from(await page.capture(undefined, "webp"), "base64"));
};
const heavy = url => /library-preview|three|GLTFLoader|OrbitControls|RoomEnvironment|arcade-shared|mesh-decoder|polyhaven\.org|api\.polyhaven/.test(url);

test("the Wave 35C inspector in Chrome on SwiftShader", { skip: (!built && "run `npm run build` first") || (!chrome && "no Chrome"), timeout: 900_000 }, async t => {
  const { server, base } = await serve();
  const chromium = await browser();
  t.after(async () => {
    await chromium.close();
    server.closeAllConnections();
    server.close();
  });

  await t.test("the first load takes neither Three.js nor arcade-shared", async () => {
    for (const path of ["library", "library?src=polyhaven", "library?src=arcade"]) {
      const page = await open(chromium, base, { path });
      await sleep(500);
      assert.deepEqual(page.requests.filter(heavy), [], path);
      const scripts = page.requests.filter(url => url.endsWith(".js"));
      assert.ok(scripts.every(url => /\/assets\/(?:library|modulepreload-polyfill)-[\w-]{8}\.js$/.test(url)), scripts.join());
      if (path.includes("polyhaven")) {
        assert.ok(await page.run(`[...document.querySelectorAll(".lib-card")].every(c => c.querySelector(".lib-look button").textContent === "3D Preview")`));
        assert.match(await text(page, "count"), /^135 of /);
      }
      await page.close();
    }
  });

  await t.test("lighting modes and the grid change the picture of an Arcade model", async () => {
    const page = await open(chromium, base);
    await press(page, "arcade-apexgt", "3D Preview");
    await ready(page);
    assert.match(await page.run(`(() => { const gl = document.querySelector("#insp-view canvas").getContext("webgl2");
      return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL); })()`), /SwiftShader/i);
    await still(page);
    // Each mode has its own backdrop; hold it black so only the rendering is compared.
    const black = on => page.run(`document.getElementById("insp-stage").style.background = "${on ? "#000" : ""}"; true`);
    await black(true);
    const seen = {};
    for (const mode of lightingModes) {
      await page.click(`[data-light="${mode}"]`);
      assert.deepEqual(await page.run(`[...document.querySelectorAll('[data-light][aria-pressed="true"]')].map(b => b.dataset.light)`), [mode]);
      seen[mode] = await look(page);
      assert.equal(await glError(page), 0, mode);
    }
    assert.ok(await differ(page, seen.studio, seen.daylight) > .03, "daylight relights the model");
    assert.ok(await differ(page, seen.studio, seen.cyber) > .03, "cyber rim relights the model");
    assert.ok(await differ(page, seen.daylight, seen.cyber) > .03);
    await page.click(`[data-light="studio"]`);
    assert.ok(await differ(page, seen.studio, await look(page)) < .001, "and studio comes back as it was");
    await black(false);
    const plain = await page.run(`getComputedStyle(document.getElementById("insp-stage")).backgroundImage`);
    await page.click(`[data-light="daylight"]`);
    assert.notEqual(await page.run(`getComputedStyle(document.getElementById("insp-stage")).backgroundImage`), plain, "a daylight backdrop");
    await page.click(`[data-light="studio"]`);

    for (const mode of lightingModes) {
      await page.click(`[data-light="${mode}"]`);
      const off = await look(page);
      await page.click("#insp-grid");
      assert.equal(await pressed(page, "#insp-grid"), "true");
      assert.equal(await page.run(`document.getElementById("insp-scale").hidden`), false);
      assert.equal(await text(page, "insp-scale"), "1 square = 1 m");
      assert.ok(await differ(page, off, await look(page)) > .004, mode + ": the grid shows");
      assert.equal(await glError(page), 0);
      await page.click("#insp-grid");
      assert.equal(await page.run(`document.getElementById("insp-scale").hidden`), true);
      assert.ok(await differ(page, off, await look(page)) < .001, mode + ": and goes");
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await t.test("previous and next walk the filtered list, one model at a time", async () => {
    const page = await open(chromium, base);
    const total = originals.length, place = () => text(page, "insp-place"), title = () => text(page, "insp-title");
    const disabled = () => page.run(`[document.getElementById("insp-prev").disabled, document.getElementById("insp-next").disabled]`);
    const focus = () => page.run(`document.activeElement.id`);
    await press(page, originals[0].id, "3D Preview");
    await ready(page);
    assert.equal(await place(), "1 / " + total);
    assert.deepEqual(await disabled(), [true, false]);
    await left(page);
    assert.equal(await place(), "1 / " + total, "nothing before the first");
    await page.click(`[data-light="cyber"]`);
    await page.click("#insp-grid");
    await page.click("#insp-wire");

    await page.run(`window.first = document.querySelector("#insp-view canvas").getContext("webgl2"); true`);
    await page.click("#insp-next");
    assert.equal(await title(), originals[1].title);
    assert.equal(await place(), "2 / " + total);
    assert.equal(await focus(), "insp-next", "the keyboard stays on the button");
    await ready(page);
    assert.equal(await canvases(page), 1);
    assert.equal(await page.run(`first.isContextLost() && !first.canvas.isConnected`), true, "the last model is let go");
    assert.equal(await liveContexts(page), 1);
    assert.equal(await pressed(page, `[data-light="cyber"]`), "true", "lighting stays");
    assert.equal(await pressed(page, "#insp-grid"), "true", "the grid stays");
    assert.equal(await page.run(`document.getElementById("insp-scale").hidden`), false);
    assert.equal(await pressed(page, "#insp-wire"), "false", "each model starts solid");
    assert.equal(await text(page, "insp-by"), "by " + originals[1].author);
    assert.match(await text(page, "insp-payload"), new RegExp(originals[1].id));

    await left(page);
    assert.equal(await title(), originals[0].title);
    await right(page);
    assert.equal(await title(), originals[1].title);
    await key(page, "ArrowRight", 39, 8);
    assert.equal(await title(), originals[1].title, "Shift+arrow is not a step");

    // Faster than any model can load: only the last one arrives.
    for (let i = 0; i < 6; i++) await right(page);
    assert.equal(await title(), originals[7].title);
    await ready(page);
    await sleep(1000);
    assert.equal(await canvases(page), 1);
    assert.equal(await liveContexts(page), 1);
    // Every download but the last one was told to stop; passed-over models need not start one at all.
    assert.deepEqual(await page.run(`(() => { const all = fetches.filter(f => f.url.endsWith(".glb"));
      return [all.slice(0, -1).every(f => f.signal.aborted), all.at(-1).signal.aborted, all.at(-1).url.split("/").pop()]; })()`),
      [true, false, originals[7].id.slice("arcade-".length) + ".glb"]);

    // To the end, where Next switches off and hands the keyboard to Prev.
    for (let i = 8; i < total; i++) await page.click("#insp-next");
    assert.equal(await place(), total + " / " + total);
    assert.deepEqual(await disabled(), [false, true]);
    assert.equal(await focus(), "insp-prev");
    await right(page);
    assert.equal(await title(), originals[total - 1].title);
    await ready(page);
    assert.equal(await liveContexts(page), 1);

    await key(page, "Escape", 27);
    await page.until(`!document.getElementById("inspector").open`);
    assert.equal(await liveContexts(page), 0);
    assert.equal(await page.run(`document.activeElement === ${button(originals[0].id, "3D Preview")}`), true, "focus returns to where it began");
    // Arrows belong to the page again once the dialog is shut.
    await right(page);
    assert.equal(await page.run(`document.getElementById("inspector").open`), false);

    // Opened from Details, stepping loads nothing until asked.
    await page.goto("library?src=arcade");
    await press(page, originals[0].id, "Details");
    const before = page.requests.filter(url => url.endsWith(".glb")).length;
    await right(page);
    assert.equal(await title(), originals[1].title);
    assert.equal(await page.run(stage), "idle");
    await sleep(300);
    assert.equal(page.requests.filter(url => url.endsWith(".glb")).length, before);
    await page.click("#insp-close");

    // One result: nowhere to step.
    await page.goto("library?q=arcade-lantern");
    await press(page, "arcade-lantern", "Details");
    assert.equal(await place(), "1 / 1");
    assert.deepEqual(await disabled(), [true, true]);
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await t.test("a Poly Haven model loads live from its file list", async () => {
    for (const resolution of ["1k", "2k"]) {
      const remote = polyhaven(resolution);
      const page = await open(chromium, base, { path: "library?q=" + wrench.id, remote });
      assert.deepEqual(page.requests.filter(heavy), []);
      await press(page, wrench.id, "3D Preview");
      await ready(page);
      const model = polyhavenModel(listing(resolution));
      for (const url of [manifestURL, model.url, ...Object.values(model.files)])
        assert.equal(page.requests.filter(seen => seen === url).length, 1, "fetched once: " + url);
      assert.deepEqual(await page.run(`[...document.querySelectorAll("#insp-stats dd")].map(d => d.textContent)`),
        ["12", "1", "0", "0.5 × 0.5 × 0.5 units", resolution + " glTF from Poly Haven"]);
      assert.equal(await page.run(`blobs.size`), 0, "every blob address is given back");
      await still(page);
      const shot = await look(page);
      assert.ok(await pixels(page, [shot, shot], `let green = 0;
        for (let i = 0; i < a.length; i += 4) if (a[i + 1] > 150 && a[i] < 90 && a[i + 2] < 90) green++;
        return green / (a.length / 4);`) > .03, "the green texture is on the box");
      await page.click("#insp-grid");
      assert.equal(await text(page, "insp-scale"), "1 square = 10 cm");
      assert.ok(await page.run(`Boolean(document.querySelector('#insp-actions a[href="${manifestURL}"]'))`));
      assert.equal(await glError(page), 0);
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });

  await t.test("Poly Haven trouble leaves the picture and the links", async () => {
    const model = polyhavenModel(listing("1k"));
    const without = url => { const remote = polyhaven(); remote.delete(url); return remote; };
    const cases = [
      [/no 1k or 2k glTF/, new Map([...polyhaven(), [manifestURL, json({})]])],
      [/no 1k or 2k glTF/, new Map([...polyhaven(), [manifestURL, { body: "<html>busy" }]])],
      [/did not serve/, new Map([...polyhaven(), [manifestURL, { status: 429, body: "slow down" }]])],
      [/did not serve/, new Map([...polyhaven(), [model.files["box.bin"], { status: 404 }]])],
      [/could not fetch/, without(manifestURL)],
      [/could not fetch/, without(model.files["textures/box_glow_1k.png"])],
      [/cannot read/, new Map([...polyhaven(), [model.url, { body: "not a glTF" }]])],
      // The glTF names a texture its file list does not.
      [/cannot read/, new Map([...polyhaven("1k", (() => {
        const manifest = listing("1k");
        delete manifest.gltf["1k"].gltf.include["textures/box_glow_1k.png"];
        return manifest;
      })())])],
    ];
    for (const [reason, remote] of cases) {
      const page = await open(chromium, base, { width: 320, height: 568, path: "library?q=" + wrench.id, remote });
      await press(page, wrench.id, "3D Preview");
      await page.until(`${stage} === "failed"`, String(reason));
      assert.match(await text(page, "insp-msg"), reason);
      assert.deepEqual(await page.run(`[...document.querySelectorAll("#insp-msg a")].map(a => [a.textContent, a.href])`),
        [["glTF files ↓", manifestURL], ["Open on Poly Haven ↗", links(wrench, catalog.templates).url]]);
      await page.until(`document.querySelector("#insp-poster img")?.naturalWidth > 0`, "the picture");
      assert.equal(await canvases(page), 0);
      assert.equal(await page.run(`blobs.size + contexts.size`), 0);
      assert.deepEqual(await layout(page), clean);
      // The browser notes a refused request. Nothing is thrown, and nothing else is logged.
      assert.deepEqual(page.errors.filter(e => !/^Failed to load resource/.test(e)), [], String(reason));
      await page.close();
    }
  });

  await t.test("closing or stepping away stops the downloads", async () => {
    const model = polyhavenModel(listing("1k"));
    const remote = new Map([...polyhaven(), [model.files["box.bin"], "hang"]]);
    const page = await open(chromium, base, { path: "library?q=" + wrench.id, remote });
    await press(page, wrench.id, "3D Preview");
    await page.until(`fetches.some(f => f.url.endsWith("box.bin"))`, "the buffer request");
    await page.click("#insp-close");
    await page.until(`fetches.filter(f => f.url.endsWith("box.bin")).every(f => f.signal.aborted)`, "the abort");
    await sleep(300);
    assert.equal(await page.run(`blobs.size + contexts.size`), 0);
    assert.equal(await canvases(page), 0);
    // The next opening is unharmed.
    remote.set(model.files["box.bin"], box().get(model.files["box.bin"]));
    await press(page, wrench.id, "3D Preview");
    await ready(page);
    assert.deepEqual(page.errors, []);
    await page.close();

    // Stepping on while a Poly Haven model is still arriving.
    const list = search(assets, { ...emptyState, src: "polyhaven" }).hits, at = list.indexOf(wrench);
    const to = at + 1 < list.length ? "#insp-next" : "#insp-prev";
    const second = await open(chromium, base, { path: "library?src=polyhaven&q=", remote: new Map([[manifestURL, "hang"]]) });
    await second.run(`while (!document.querySelector('.lib-card[data-id="${wrench.id}"]')) document.getElementById("more").click(); true`);
    await press(second, wrench.id, "3D Preview");
    await second.until(`fetches.some(f => f.url === ${JSON.stringify(manifestURL)})`);
    await second.click(to);
    assert.equal(await second.run(`fetches.find(f => f.url === ${JSON.stringify(manifestURL)}).signal.aborted`), true);
    await second.until(`${stage} === "failed"`, "the next model, which is not mocked");
    assert.equal(await text(second, "insp-title"), list[at + (to === "#insp-next" ? 1 : -1)].title);
    await second.close();
  });

  for (const [width, height] of [[1920, 1080], [1280, 720], [900, 700], [844, 390], [390, 844], [320, 568]]) {
    await t.test(`${width}×${height}: the inspector's controls fit`, async () => {
      const page = await open(chromium, base, { width, height });
      assert.deepEqual(await layout(page), clean);
      await press(page, originals[1].id, "3D Preview");
      await ready(page);
      await page.click("#insp-grid");
      await page.click(`[data-light="cyber"]`);
      assert.deepEqual(await layout(page), clean);
      // Every control is on screen, big enough and not under another.
      const bad = await page.run(`[...document.querySelectorAll("#insp-tools button, .insp-head button")].filter(b => {
        const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return r.width < 28 || r.height < 28 || r.bottom > innerHeight || !(hit === b || b.contains(hit));
      }).map(b => b.textContent)`);
      assert.deepEqual(bad, []);
      const boxes = await page.run(`(() => {
        const at = s => document.querySelector(s).getBoundingClientRect().toJSON();
        return { title: at("#insp-title").width, canvas: at("#insp-view canvas"), tools: at("#insp-tools"), stage: at("#insp-stage") };
      })()`);
      assert.ok(boxes.title > 150, "room for the title: " + boxes.title);
      assert.ok(boxes.canvas.height >= 190, "canvas " + boxes.canvas.height);
      assert.ok(boxes.tools.top >= boxes.stage.top && boxes.tools.bottom <= boxes.stage.bottom + 1);
      // On phones the buttons have their own strip under the model.
      if (width <= 860) assert.ok(boxes.canvas.bottom <= boxes.tools.top + 1);
      await page.click("#insp-next");
      await ready(page);
      assert.deepEqual(await layout(page), clean);
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }

  if (shots) await t.test("captures", async () => {
    const show = async (size, id, mode, grid) => {
      const page = await open(chromium, base, size);
      await press(page, id, "3D Preview");
      await ready(page);
      await still(page);
      await page.click(`[data-light="${mode}"]`);
      if (grid) await page.click("#insp-grid");
      return page;
    };
    let page = await show({ width: 1920, height: 1080 }, "arcade-apexgt", "cyber", true);
    await snap(page, "library-inspector-cyber-rim-grid");
    await page.close();
    page = await show({ width: 1920, height: 1080 }, "arcade-blockzero", "daylight", false);
    await snap(page, "library-inspector-daylight");
    await page.close();
    page = await show({ width: 390, height: 844 }, "arcade-apexgt", "cyber", true);
    assert.deepEqual(await layout(page), clean);
    await snap(page, "library-inspector-mobile-390");
    await page.close();
  });
});
