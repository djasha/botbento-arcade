// Wave 34C: quick filters, the agent copy and the asset inspector on /library.
// The browser half drives Chrome over its DevTools protocol (no packages), with
// WebGL on SwiftShader, against dist/ served by the Worker under its own CSP.
// Run `npm run build` first. WAVE34C_SHOTS=<folder> also captures the page.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseSync } from "vite";
import {
  activeFilters, agentSnippet, assetJSON, emptyState, links, prepare, previewURL, quickFilters, quickPatch,
  readState, search, writeState,
} from "../src/library.js";
import { ids } from "../scripts/pack.mjs";
import { serveSite, siteOrigin } from "../worker/site.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = name => readFileSync(join(root, name), "utf8");
const catalog = JSON.parse(read("public/library/catalog.json"));
const assets = prepare(JSON.parse(read("public/library/catalog.json")).assets);
const originals = assets.filter(a => a.source === "arcade");
const find = patch => search(assets, { ...emptyState, ...patch });
const pick = source => assets.find(a => a.source === source);

// ---------------------------------------------------------------- Node only

test("library.js stays free of static imports and loads the viewer on demand", () => {
  const code = read("src/library.js");
  const { module, errors } = parseSync("library.js", code);
  assert.equal(errors.length, 0);
  assert.deepEqual(module.staticImports, []);
  assert.equal(module.dynamicImports.length, 1);
  assert.match(code, /import\(url \? "\.\/library-preview\.js" : "\.\/library-preview\.js"\)/);
});

test("the quick filters narrow the catalog and live in shareable addresses", () => {
  assert.deepEqual(quickFilters.map(f => f.label),
    ["Arcade 3D", "Direct GLB", "Vehicles", "Weapons", "Characters", "Cyberpunk", "Animated", "CC0"]);
  const holds = {
    arcade: a => a.source === "arcade", glb: a => a.source === "arcade" || Boolean(a.shard),
    vehicles: a => a.category === "vehicles", weapons: a => a.category === "weapons", characters: a => a.category === "characters",
    cyberpunk: a => a.tags.includes("cyberpunk") || a.flags?.includes("cyberpunk"), animated: a => a.anims > 0,
    cc0: a => a.license.startsWith("CC0"),
  };
  for (const filter of quickFilters) {
    const on = { ...emptyState, ...quickPatch(emptyState, filter) };
    assert.deepEqual(readState(writeState(on)), on, filter.id);
    const { hits } = search(assets, on);
    assert.equal(hits.length, assets.filter(holds[filter.id]).length, filter.id);
    assert.ok(hits.length > 0, filter.id);
    assert.equal(activeFilters(on).length, 1, filter.id);
    assert.deepEqual({ ...on, ...quickPatch(on, filter) }, emptyState, filter.id + " turns off again");
  }
  assert.equal(writeState({ ...emptyState, glb: true }), "?glb=1");
  assert.equal(readState("?glb=true").glb, true);
  assert.equal(readState("?glb=0").glb, false);
  assert.ok(find({ glb: true }).hits.every(a => a.source !== "polyhaven" && a.source !== "sketchfab"));
  assert.equal(find({ glb: true }).hits.length, catalog.counts.directObjaverseCount + originals.length);
});

test("every filter in force has a summary chip", () => {
  assert.deepEqual(activeFilters(emptyState), []);
  assert.deepEqual(activeFilters({ ...emptyState, sort: "az" }), [], "sorting is not a filter");
  const state = readState("?q=gun&cat=weapons&tag=cyberpunk&src=objaverse&glb=1&direct=1&anim=1&wheels=1&license=by&game=blockzero");
  assert.deepEqual(activeFilters(state).map(f => f.label), ["“gun”", "Weapons", "#cyberpunk", "source: objaverse", "Direct GLB",
    "Direct download", "Animated", "Wheel nodes", "license: CC-BY", "game fit: blockzero"]);
  for (const { key } of activeFilters(state)) assert.ok(key in emptyState);
});

test("links and preview addresses for all four sources", () => {
  const t = catalog.templates;
  const mine = originals[0], id = mine.id.slice("arcade-".length);
  assert.equal(links(mine, t).glb, siteOrigin + "/artifacts/" + id + ".glb");
  assert.equal(previewURL(mine, t), siteOrigin + "/artifacts/" + id + ".glb");
  assert.equal(previewURL(mine, t, "http://127.0.0.1:4173/library?q=a"), "http://127.0.0.1:4173/artifacts/" + id + ".glb");
  assert.equal(previewURL(mine, t, "https://example.test/mirror/library.html"), "https://example.test/mirror/artifacts/" + id + ".glb");
  const open = pick("objaverse");
  assert.equal(links(open, t).objaverseUrl,
    `https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/${open.shard}/${open.id}.glb`);
  assert.equal(previewURL(open, t, "http://127.0.0.1/"), links(open, t).objaverseUrl);
  const sketch = pick("sketchfab");
  assert.equal(links(sketch, t).url, "https://sketchfab.com/3d-models/" + sketch.id);
  assert.equal(previewURL(sketch, t), undefined);
  const poly = pick("polyhaven");
  assert.match(links(poly, t).url, /^https:\/\/polyhaven\.com\/a\/\w+$/);
  assert.match(links(poly, t).files, /^https:\/\/api\.polyhaven\.com\/files\/\w+$/);
  assert.equal(previewURL(poly, t), undefined);
});

test("the agent copy is structured, and Copy JSON carries the whole entry", () => {
  for (const source of ["arcade", "objaverse", "sketchfab", "polyhaven"]) {
    const a = pick(source), copy = JSON.parse(agentSnippet(a, catalog.templates));
    for (const key of ["title", "id", "category", "source", "author", "license", "page", "tags", "anims", "gameFit", "fetch", "credit"]) {
      assert.ok(copy[key] !== undefined, source + " copy lacks " + key);
    }
    assert.deepEqual(copy.tags, a.tags);
    assert.deepEqual(copy.gameFit, a.gameFit ?? []);
    assert.equal(copy.category, a.category);
    assert.equal(copy.tris, a.tris);
    const full = JSON.parse(assetJSON(a, catalog.templates, { triangles: 12 }));
    assert.equal(full.id, a.id);
    assert.equal(full.links.url, copy.page);
    assert.deepEqual(full.inspected, { triangles: 12 });
    assert.ok(!("title_" in full) && !("text_" in full), "search helpers stay private");
  }
  assert.ok(!("inspected" in JSON.parse(assetJSON(pick("arcade"), catalog.templates))));
});

// ---------------------------------------------------------------- the build

const dist = join(root, "dist");
const built = existsSync(join(dist, "library.html")) && existsSync(join(dist, "artifacts/lantern.glb"));
const needsBuild = built ? false : "run `npm run build` first";

function imports(name) {
  const code = readFileSync(join(dist, "assets", name), "utf8"), { module } = parseSync(name, code);
  const leaf = text => text.replace(/^['"`]\.\/|['"`]$/g, "").replace(/^\.\//, "");
  return {
    fixed: [...module.staticImports.map(i => i.moduleRequest.value),
      ...module.staticExports.flatMap(e => e.entries.map(x => x.moduleRequest?.value).filter(Boolean))].map(leaf),
    lazy: module.dynamicImports.map(i => leaf(code.slice(i.moduleRequest.start, i.moduleRequest.end))),
  };
}

test("the built page keeps Three.js out of its first load", { skip: needsBuild }, () => {
  const html = readFileSync(join(dist, "library.html"), "utf8");
  const entry = html.match(/src="\.\/assets\/(library-[\w-]{8}\.js)"/)[1];
  const preloaded = [...html.matchAll(/modulepreload"[^>]*href="\.\/assets\/([^"]+)"/g)].map(m => m[1]);
  assert.ok(preloaded.every(name => name.startsWith("modulepreload-polyfill")), "preloads " + preloaded);
  const { fixed, lazy } = imports(entry);
  assert.ok(fixed.every(name => name.startsWith("modulepreload-polyfill")), "library statically imports " + fixed);
  assert.equal(lazy.length, 1);
  assert.match(lazy[0], /^library-preview-[\w-]{8}\.js$/);
  assert.ok(statSync(join(dist, "assets", entry)).size < 24_000, "the library script grew past 24 kB");
});

test("no circular static imports and every offline game stays under 2.5 MB", { skip: needsBuild }, () => {
  const graph = new Map(readdirSync(join(dist, "assets")).filter(n => n.endsWith(".js")).map(n => [n, imports(n).fixed]));
  const state = new Map();
  const visit = (name, path) => {
    if (state.get(name) === 2) return;
    assert.notEqual(state.get(name), 1, "circular import: " + [...path, name].join(" → "));
    state.set(name, 1);
    for (const next of graph.get(name) ?? []) visit(next, [...path, name]);
    state.set(name, 2);
  };
  for (const name of graph.keys()) visit(name, []);
  const offline = readdirSync(join(dist, "offline")).filter(n => n.endsWith(".html"));
  assert.equal(offline.length, ids.length);
  for (const name of offline) assert.ok(statSync(join(dist, "offline", name)).size < 2_500_000, name);
});

// ---------------------------------------------------------------- the browser

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const shots = process.env.WAVE34C_SHOTS && resolve(process.env.WAVE34C_SHOTS);

/** A GLB with one tumbling box: no Arcade original has an animation clip to play. */
function animatedBox() {
  const corners = [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1];
  const faces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
  const half = Math.SQRT1_2;
  const parts = [new Float32Array(corners), new Uint16Array(faces), new Float32Array([0, .5, 1]),
    new Float32Array([0, 0, 0, 1, half * half, half * half, 0, half, half, half, 0, 0])].map(a => Buffer.from(a.buffer));
  let offset = 0;
  const bufferViews = parts.map(part => {
    const view = { buffer: 0, byteOffset: offset, byteLength: part.length };
    offset += Math.ceil(part.length / 4) * 4;
    return view;
  });
  const data = Buffer.alloc(offset);
  parts.forEach((part, i) => part.copy(data, bufferViews[i].byteOffset));
  let text = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    animations: [{ name: "tumble", channels: [{ sampler: 0, target: { node: 0, path: "rotation" } }], samplers: [{ input: 2, output: 3 }] }],
    buffers: [{ byteLength: data.length }], bufferViews,
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
      { bufferView: 2, componentType: 5126, count: 3, type: "SCALAR", min: [0], max: [1] },
      { bufferView: 3, componentType: 5126, count: 3, type: "VEC4" }],
  });
  text = text.padEnd(Math.ceil(text.length / 4) * 4);
  const words = (...n) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + text.length + data.length, text.length, 0x4e4f534a), Buffer.from(text),
    words(data.length, 0x004e4942), data]);
}

/** dist/ behind the Worker, so every response carries the headers of the live site. */
async function serve(swaps) {
  const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
  const games = new Set(ids);
  const load = async url => {
    const name = url.slice(url.indexOf("botbento-arcade/") + "botbento-arcade/".length);
    const swap = swaps.get(name), file = join(dist, typeof swap === "string" ? swap : name);
    if (!Buffer.isBuffer(swap) && !existsSync(file)) return new Response("", { status: 404 });
    return new Response(Buffer.isBuffer(swap) ? swap : readFileSync(file), { headers: { "content-type": types[name.split(".").pop()] ?? "application/octet-stream" } });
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
  const profile = mkdtempSync(join(tmpdir(), "wave34c-chrome-"));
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

/** One tab at one size, with everything it complained about. */
async function open(chromium, base, { width, height, path = "library", offline = !shots }) {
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
  });
  for (const domain of ["Page", "Runtime", "Log", "Network"]) await send(domain + ".enable");
  // Files are swapped between checks, so nothing may come from the cache.
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  // Tests stay off the network. Captures need the real thumbnails.
  if (offline) await send("Network.setBlockedURLs", { urls: ["https://*"] });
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
    { format, ...(format === "webp" ? { quality: 86 } : {}), ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data;
  await goto(path);
  return { send, run, until, click, goto, capture, errors, requests, close: () => chromium.send("Target.closeTarget", { targetId }) };
}

const key = async (page, name, code) => {
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
};
const card = id => `.lib-card[data-id="${id}"]`;
const button = (id, text) => `[...document.querySelectorAll('${card(id)} .lib-look button')].find(b => b.textContent === ${JSON.stringify(text)})`;
const press = (page, id, text) => page.run(`(() => { const b = ${button(id, text)}; b.focus(); b.click(); return true; })()`);
const stage = `document.getElementById("insp-stage").dataset.state`;

/** The canvas as it is on screen, without the view buttons lying over it. Capture clips count from the top of the page. */
async function look(page) {
  const clip = await page.run(`new Promise(done => {
    document.getElementById("insp-tools").style.visibility = "hidden";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const r = document.querySelector("#insp-view canvas").getBoundingClientRect();
      done({ x: r.x + scrollX, y: r.y + scrollY, width: Math.floor(r.width), height: Math.floor(r.height) });
    }));
  })`);
  const data = await page.capture(clip);
  await page.run(`document.getElementById("insp-tools").style.visibility = ""`);
  return data;
}
/** The share of pixels that differ between two captures. */
const differ = (page, one, two) => page.run(`(async () => {
  const pixels = async data => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height), ink = canvas.getContext("2d");
    ink.drawImage(image, 0, 0);
    return ink.getImageData(0, 0, image.width, image.height).data;
  };
  const a = await pixels(${JSON.stringify(one)}), b = await pixels(${JSON.stringify(two)});
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) changed++;
  return changed / (a.length / 4);
})()`);
/** How much of the view the model itself paints: the same view with and without the canvas. */
async function painted(page) {
  const shown = await look(page);
  await page.run(`document.querySelector("#insp-view canvas").style.visibility = "hidden"`);
  const bare = await look(page);
  await page.run(`document.querySelector("#insp-view canvas").style.visibility = ""`);
  return differ(page, shown, bare);
}

/** Nothing sticks out sideways, and no button or heading of the chrome is cut short. */
const layout = page => page.run(`(() => {
  const wide = document.documentElement, box = document.getElementById("inspector");
  // Swiped rows and one-line card titles are meant to run on past their box.
  const scroller = node => node.closest("#cats, #quick, .lib-tags, .lib-body h2, .lib-by, pre");
  const out = [], cut = [];
  for (const node of (box.open ? box : document.body).querySelectorAll("*")) {
    const r = node.getBoundingClientRect();
    if (!r.width || scroller(node) || node.closest(".lib-offscreen, svg")) continue;
    if (r.right > wide.clientWidth + .5 || r.left < -.5) out.push(node.tagName + "." + node.className);
  }
  for (const node of document.querySelectorAll("button, .lib-btn, h1, .insp-head h2, .insp-facts dd, .lib-brand"))
    if (node.clientWidth && node.scrollWidth > node.clientWidth + 1) cut.push(node.tagName + " " + node.textContent.slice(0, 40));
  const inner = box.open ? [box, ...box.querySelectorAll(".insp-main, .insp-side")].filter(n => n.scrollWidth > n.clientWidth + 1).length : 0;
  // A short result list leaves the reserved scrollbar gutter empty, which reads as negative.
  return { overflow: Math.max(0, wide.scrollWidth - wide.clientWidth), body: Math.max(0, document.body.scrollWidth - wide.clientWidth), out: out.slice(0, 5), cut: cut.slice(0, 5), inner };
})()`);
const clean = { overflow: 0, body: 0, out: [], cut: [], inner: 0 };
const snap = async (page, name) => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  writeFileSync(join(shots, name + ".webp"), Buffer.from(await page.capture(undefined, "webp"), "base64"));
};
const heavy = url => /\/assets\/(?:library-preview|three-|GLTFLoader|OrbitControls)/.test(url);

test("the library in Chrome on SwiftShader", { skip: needsBuild || (!chrome && "no Chrome"), timeout: 900_000 }, async t => {
  // Requests for these names are answered with another built file.
  const swaps = new Map();
  const { server, base } = await serve(swaps);
  const chromium = await browser();
  t.after(async () => {
    await chromium.close();
    server.closeAllConnections();
    server.close();
  });
  await chromium.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });

  for (const [width, height] of [[1920, 1080], [1280, 720], [390, 844], [320, 568]]) {
    await t.test(`${width}×${height}: filters, copy, inspector and no sideways scroll`, async () => {
      const page = await open(chromium, base, { width, height });
      const count = () => page.run(`document.getElementById("count").textContent`);
      const total = catalog.assets.length.toLocaleString("en-US");
      assert.ok(catalog.assets.length > 2100);
      assert.equal(await count(), `${total} of ${total} models`);
      assert.equal(await page.run(`document.getElementById("clear").hidden`), true);
      assert.deepEqual(await layout(page), clean);

      for (const filter of quickFilters) {
        const chip = `[data-quick="${filter.id}"]`;
        await page.click(chip);
        const on = { ...emptyState, ...quickPatch(emptyState, filter) };
        assert.equal(await count(), `${search(assets, on).hits.length.toLocaleString("en-US")} of ${total} models`, filter.id);
        await page.until(`location.search === ${JSON.stringify(writeState(on))}`, "the address for " + filter.id);
        assert.equal(await page.run(`document.querySelector('${chip}').getAttribute("aria-pressed")`), "true");
        assert.equal(await page.run(`document.querySelectorAll("#active .lib-chip").length`), 1);
        await page.click(chip);
        await page.until(`location.search === ""`);
      }
      // The address drives the chips, and one pill clears everything.
      await page.goto("library?cat=weapons&tag=cyberpunk&glb=1&sort=az");
      assert.deepEqual(await page.run(`[...document.querySelectorAll('[data-quick][aria-pressed="true"]')].map(b => b.dataset.quick)`),
        ["glb", "weapons", "cyberpunk"]);
      assert.equal(await page.run(`document.querySelectorAll("#active .lib-chip").length`), 3);
      assert.deepEqual(await layout(page), clean);
      await page.click("#clear");
      await page.until(`location.search === "?sort=az"`);
      assert.equal(await count(), `${total} of ${total} models`);
      await page.goto("library?q=zzzznotamodel");
      await page.click("#empty button");
      assert.equal(await count(), `${total} of ${total} models`);

      // Copy for Agent, with the card and with the Clipboard API refused.
      await page.goto("library?src=arcade");
      const mine = originals.find(a => a.id === "arcade-apexgt");
      const copyButton = `${card(mine.id)} .lib-actions > button.primary`;
      await page.click(copyButton);
      await page.until(`document.querySelector('${copyButton}').textContent === "Copied!"`);
      assert.equal(await page.run(`navigator.clipboard.readText()`), agentSnippet(mine, catalog.templates));
      await page.until(`document.querySelector('${copyButton}').textContent === "Copy for Agent"`);
      await page.run(`navigator.clipboard.writeText = () => Promise.reject(Error("refused")); true`);
      await page.click(copyButton);
      await page.until(`document.querySelector('${copyButton}').textContent === "Copied!"`, "the fallback copy");

      // Details never downloads the viewer.
      assert.equal(page.requests.filter(heavy).length, 0, "nothing 3D before it is asked for");
      await press(page, mine.id, "Details");
      assert.equal(await page.run(`document.getElementById("inspector").open`), true);
      assert.equal(await page.run(stage), "idle");
      assert.equal(await page.run(`getComputedStyle(document.body).overflow`), "hidden", "the page behind is locked");
      assert.equal(page.requests.filter(heavy).length, 0);
      assert.deepEqual(await layout(page), clean);

      await page.click("#insp-msg button");
      assert.equal(await page.run(`document.activeElement.id`), "insp-close", "focus stays in the dialog");
      await page.until(`${stage} === "ready"`, "the preview");
      assert.ok(page.requests.some(heavy));
      assert.match(page.requests.find(url => url.endsWith(".glb")), /^http:\/\/127\.0\.0\.1:\d+\/artifacts\/apexgt\.glb$/);
      assert.match(await page.run(`(() => { const gl = document.querySelector("#insp-view canvas").getContext("webgl2");
        const info = gl.getExtension("WEBGL_debug_renderer_info"); return gl.getParameter(info.UNMASKED_RENDERER_WEBGL); })()`), /SwiftShader/i);
      const stats = await page.run(`[...document.querySelectorAll("#insp-stats dd")].map(d => d.textContent)`);
      assert.equal(stats[0], mine.tris.toLocaleString("en-US"), "measured triangles match the catalog");
      assert.ok(Number(stats[1]) > 0 && stats[2] === "0" && /^[\d.,]+ × [\d.,]+ × [\d.,]+ units$/.test(stats[3]), stats.join(" | "));
      assert.ok(await painted(page) > .04, "the model paints the canvas");
      assert.deepEqual(await layout(page), clean);

      // Auto-rotate moves it; off, it holds still.
      const pressed = id => page.run(`document.getElementById("${id}").getAttribute("aria-pressed")`);
      assert.equal(await pressed("insp-spin"), "true");
      let first = await look(page);
      await sleep(900);
      assert.ok(await differ(page, first, await look(page)) > .005, "auto-rotate turns the model");
      await page.click("#insp-spin");
      assert.equal(await pressed("insp-spin"), "false");
      await sleep(900);
      await page.click("#insp-reset");
      first = await look(page);
      await sleep(500);
      assert.ok(await differ(page, first, await look(page)) < .001, "a stopped turntable is still");

      await page.click("#insp-wire");
      assert.equal(await pressed("insp-wire"), "true");
      assert.ok(await differ(page, first, await look(page)) > .01, "wireframe changes the picture");
      await page.click("#insp-wire");
      assert.ok(await differ(page, first, await look(page)) < .001, "and back");

      // Drag to orbit, wheel to zoom, Reset to return.
      const centre = await page.run(`(() => { const canvas = document.querySelector("#insp-view canvas"); canvas.scrollIntoView({ block: "nearest" });
        const r = canvas.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 3 }; })()`);
      const mouse = (type, dx = 0, extra = {}) => page.send("Input.dispatchMouseEvent",
        { type, x: centre.x + dx, y: centre.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra });
      await mouse("mousePressed");
      for (let dx = 15; dx <= 90; dx += 15) await mouse("mouseMoved", dx);
      await mouse("mouseReleased", 90);
      await sleep(700);
      assert.ok(await differ(page, first, await look(page)) > .005, "dragging orbits");
      await page.click("#insp-reset");
      await sleep(300);
      assert.ok(await differ(page, first, await look(page)) < .001, "reset returns to the first view");
      if (width < 600) {
        const touch = (type, spread) => page.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] :
          [{ x: centre.x - spread, y: centre.y, id: 1 }, { x: centre.x + spread, y: centre.y, id: 2 }] });
        await touch("touchStart", 30);
        for (let spread = 40; spread <= 90; spread += 10) await touch("touchMove", spread);
        await touch("touchEnd");
      } else await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: centre.x, y: centre.y, deltaX: 0, deltaY: -600 });
      await sleep(700);
      assert.ok(await differ(page, first, await look(page)) > .005, "the wheel or a pinch zooms");

      // Copy from inside the inspector.
      await page.run(`delete navigator.clipboard.writeText; true`);
      assert.equal(await page.run(`document.querySelector("#insp-actions").children[1].textContent`), "Copy JSON");
      await page.run(`document.querySelector("#insp-actions").children[1].click(); true`);
      await page.until(`document.querySelector("#insp-actions").children[1].textContent === "Copied!"`);
      const full = JSON.parse(await page.run(`navigator.clipboard.readText()`));
      assert.equal(full.id, mine.id);
      assert.equal(full.inspected.triangles, mine.tris);

      // Escape closes, gives the GPU context back and returns focus.
      await page.run(`window.held = document.querySelector("#insp-view canvas"); window.gl = held.getContext("webgl2"); true`);
      await key(page, "Escape", 27);
      await page.until(`!document.getElementById("inspector").open`);
      await page.until(`!held.isConnected && gl.isContextLost()`, "the context to be released");
      assert.equal(await page.run(`document.documentElement.classList.contains("lib-locked")`), false);
      assert.equal(await page.run(`document.activeElement === ${button(mine.id, "Details")}`), true, "focus returns");

      // Closing mid-load leaves nothing behind; the next opening works.
      await press(page, mine.id, "3D Preview");
      await page.click("#insp-close");
      await sleep(400);
      assert.equal(await page.run(`document.querySelectorAll("#insp-view canvas").length`), 0);
      await press(page, mine.id, "3D Preview");
      await page.until(`${stage} === "ready"`, "a second preview");
      assert.equal(await page.run(`document.querySelectorAll("#insp-view canvas").length`), 1);
      // Reopened before the late close event lands: the new preview survives it.
      await page.run(`document.getElementById("inspector").close(); ${button(mine.id, "3D Preview")}.click(); true`);
      await page.until(`${stage} === "ready"`, "a preview opened in the same breath");
      assert.equal(await page.run(`document.querySelectorAll("#insp-view canvas").length`), 1);
      await key(page, "Escape", 27);
      assert.deepEqual(page.errors, []);
      await page.close();
    });
  }

  await t.test("every Arcade original renders live", async () => {
    const page = await open(chromium, base, { width: 1280, height: 720, path: "library?src=arcade" });
    assert.equal(originals.length, ids.length);
    for (const a of originals) {
      await press(page, a.id, "3D Preview");
      await page.until(`${stage} === "ready" || ${stage} === "failed"`, a.id);
      assert.equal(await page.run(stage), "ready", a.id);
      await page.click("#insp-spin");
      await page.click("#insp-reset");
      const share = await painted(page);
      assert.ok(share > .02, `${a.id} paints only ${(share * 100).toFixed(1)}% of the view`);
      await key(page, "Escape", 27);
      await page.until(`!document.getElementById("inspector").open`);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await t.test("a compressed, textured model decodes under the live security policy", async () => {
    swaps.set("artifacts/lantern.glb", "blockzero/weapons/m9.glb");
    const page = await open(chromium, base, { width: 1280, height: 720, path: "library?q=arcade-lantern" });
    await press(page, "arcade-lantern", "3D Preview");
    await page.until(`${stage} === "ready" || ${stage} === "failed"`);
    assert.equal(await page.run(stage), "ready", page.errors.join("\n"));
    assert.ok(page.requests.some(url => /mesh-decoder\.worker/.test(url)), "the Arcade's decoder worker ran");
    assert.ok(await painted(page) > .02);
    assert.deepEqual(page.errors, []);
    swaps.clear();
    await page.close();
  });

  await t.test("an animated model plays its first clip", async () => {
    swaps.set("artifacts/lantern.glb", animatedBox());
    const page = await open(chromium, base, { width: 1280, height: 720, path: "library?q=arcade-lantern" });
    await press(page, "arcade-lantern", "3D Preview");
    await page.until(`${stage} === "ready" || ${stage} === "failed"`);
    assert.equal(await page.run(stage), "ready", page.errors.join("\n"));
    assert.deepEqual(await page.run(`[...document.querySelectorAll("#insp-stats dd")].map(d => d.textContent)`),
      ["12", "1", "1 · playing “tumble”", "2 × 2 × 2 units"]);
    await page.click("#insp-spin");
    const first = await look(page);
    await sleep(300);
    assert.ok(await differ(page, first, await look(page)) > .005, "the clip moves the model");
    assert.deepEqual(page.errors, []);
    swaps.clear();
    await page.close();
  });

  await t.test("an unreachable or broken file falls back to the picture and the links", async () => {
    const page = await open(chromium, base, { width: 390, height: 844, path: "library", offline: true });
    const fallback = async a => {
      await page.goto("library?q=" + a.id);
      await press(page, a.id, "3D Preview");
      await page.until(`${stage} === "failed"`, a.id);
      const text = await page.run(`document.getElementById("insp-msg").textContent`);
      assert.match(text, /Live 3D preview unavailable/);
      assert.equal(await page.run(`document.querySelectorAll("#insp-view canvas").length`), 0);
      assert.ok(await page.run(`Boolean(document.querySelector("#insp-poster img, #insp-poster .lib-noimage"))`));
      const hrefs = await page.run(`[...document.querySelectorAll("#insp-msg a")].map(link => link.href)`);
      assert.ok(hrefs.some(href => href.endsWith(".glb")), "a direct download");
      assert.ok(hrefs.includes(links(a, catalog.templates).url), "the source page");
      assert.deepEqual(await layout(page), clean);
      await page.click("#insp-close");
      return text;
    };
    // The host is out of reach (blocked here; the live policy blocks it too).
    assert.match(await fallback(pick("objaverse")), /could not fetch the file/);
    swaps.set("artifacts/lantern.glb", "library.html");
    const lantern = originals.find(a => a.id === "arcade-lantern");
    assert.match(await fallback(lantern), /did not serve|cannot read/);
    swaps.set("artifacts/lantern.glb", "favicon.svg");
    assert.match(await fallback(lantern), /cannot read it/);
    swaps.clear();
    // Only the browser's own notes about the refused request; nothing thrown.
    assert.deepEqual(page.errors.filter(e => !/huggingface\.co|Content Security Policy|Failed to load resource/.test(e)), []);

    // Sites without a direct GLB/glTF preview have Details only, and never load the viewer.
    for (const source of ["sketchfab"]) {
      const a = pick(source);
      await page.goto("library?q=" + a.id);
      assert.deepEqual(await page.run(`[...document.querySelectorAll('${card(a.id)} .lib-look button')].map(b => b.textContent)`), ["Details"]);
      await press(page, a.id, "Details");
      assert.equal(await page.run(stage), "none");
      assert.match(await page.run(`document.getElementById("insp-msg").textContent`), /No direct GLB/);
      await page.click("#insp-close");
    }
    await page.close();
  });

  if (shots) await t.test("captures", async () => {
    let page = await open(chromium, base, { width: 1920, height: 1080, path: "library?tag=cyberpunk" });
    const settled = `[...document.querySelectorAll(".lib-shot img")].filter(i => i.getBoundingClientRect().top < innerHeight).every(i => i.complete && i.naturalWidth)`;
    await page.until(settled, "thumbnails");
    await sleep(600);
    await snap(page, "library-desktop-1920");
    await page.goto("library?src=arcade");
    await page.until(settled, "covers");
    await press(page, "arcade-apexgt", "3D Preview");
    await page.until(`${stage} === "ready"`);
    await sleep(700);
    await page.run(`document.activeElement.blur(); true`);
    await snap(page, "library-3d-preview-modal");
    await page.close();
    page = await open(chromium, base, { width: 390, height: 844, path: "library?src=arcade" });
    await page.until(settled, "phone covers");
    // Past the introduction, to the filters and the first cards.
    await page.run(`window.scrollTo(0, document.querySelector(".lib-filters").getBoundingClientRect().top + scrollY - 124); true`);
    await page.until(settled, "phone covers");
    await sleep(600);
    await snap(page, "library-mobile-390");
    assert.deepEqual(await layout(page), clean);
    await page.close();
  });
});
