#!/usr/bin/env node
// GPU and frame timing for the three venues, two local players, high quality, fixed 1280x720.
//   node scripts/starlight/timing.mjs [--root checkout] [--scene shibuya,paris,riviera] [--frames 300] [--capped] [--wave5] [--check-budget] [--stars 25]
// `gpuMs` comes from EXT_disjoint_timer_query_webgl2 around the whole frame. `frameMs` is the wall time between
// frames with frame limiting off, each waiting for the GPU to finish. `cpuMs` is that same frame inside the script.
// --stars dresses the show in the signatures that many stars unlock.
// Pass --root with another checkout to time an older version with the same code.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const argv = process.argv.slice(2), arg = (name, fallback) => { const i = argv.indexOf("--" + name); return i < 0 ? fallback : argv[i + 1]; };
const root = resolve(arg("root", resolve(dirname(fileURLToPath(import.meta.url)), "../.."))), frames = +arg("frames", 300);
const SCENES = {};
const venues = { paris: "grand-atelier", shibuya: "shibuya-prism", riviera: "riviera-terrace" };
for (const [name, id] of Object.entries(venues)) {
  SCENES[name + "-backstage"] = [id, "atelier", 300];
  SCENES[name + "-runway"] = [id, "catwalk", name === "riviera" ? 1385 : 330];
}
// Preserve the original three abbreviated --scene names.
const defaults = Object.keys(SCENES).join(",");
for (const name of Object.keys(venues)) SCENES[name] = SCENES[name + (name === "paris" ? "-backstage" : "-runway")];
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
// Serve the pre-polish game with the same harness and shell.
const before = argv.includes("--wave5");
const plugins = before ? [{
  name: "starlight-wave5", enforce: "pre",
  load(id) {
    const file = id.slice(root.length + 1).split("?")[0];
    if (id.startsWith(root + "/") && /^src\/games\/starlight\/[^/]+\.js$/.test(file))
      return execFileSync("git", ["show", "255bd9c:" + file], { cwd: root, encoding: "utf8" });
  },
}] : [];
const server = await createServer({ root, plugins, logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null, fs: { strict: false } } }); await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? "chromium", args: [...(process.env.CHROME_ARGS ?? "--use-angle=vulkan --enable-features=Vulkan --enable-gpu --ignore-gpu-blocklist").split(" "), "--enable-webgl-developer-extensions", ...(argv.includes("--capped") ? [] : ["--disable-frame-rate-limit", "--disable-gpu-vsync"])] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/vite|websocket|GPU stall due to ReadPixels/i.test(m.text())) errors.push(m.text().slice(0, 300)); }); page.on("pageerror", (e) => errors.push(String(e.stack ?? e).slice(0, 400)));
await page.route("**/starlight-time.html", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><base href="/"><script type="module" src="/@vite/client"></script><style>*{margin:0}.stage{position:relative;width:100vw;height:100vh;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><div class="stage"><canvas></canvas></div>' }));
const report = { root, before, scenes: {} };
for (const name of arg("scene", defaults).split(",")) {
  const [venue, phase, tick] = SCENES[name];
  await page.goto(origin + "/starlight-time.html"); await page.waitForTimeout(300);
  report.scenes[name] = await page.evaluate(async ({ venue, phase, tick, frames, stars }) => {
    const { createStage } = await import("/src/scene.js"), game = await import("/src/games/starlight/index.js"), sim = await import("/src/games/starlight/sim.js"); await game.prepare(); let collection;
    if (stars) { collection = (await import("/src/games/starlight/collection.js")).createCollection([], null); for (let n = stars; n > 0; n -= 5) collection.record("", Math.min(5, n)); }
    const stage = createStage(document.querySelector("canvas"), "high"), g = game.createGame({ ...stage, stage, seed: 721, options: { collection, coopMode: "local2p", stageId: venue, character: "celine", partner: "ren" }, finish() {} }), gl = stage.renderer.getContext(), timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"), info = stage.renderer.info; stage.draw(); info.autoReset = false;
    const pad = (slot) => { const s = g.inspect(), p = s.players[slot], b = sim.botPolicy(s, .75, slot); return { ...b, pressed: b.action && !p.a, altPressed: b.alt && !p.b }; }, step = () => g.update(1 / 60, pad(0), pad(1)), S = g.inspect();
    for (let n = 0; n < 20000 && !(S.phase === phase && S.t >= tick); n++) { step(); if (n % 3 === 0) g.render(1 / 20, "play", 1); }
    if (S.phase !== phase || S.t < tick) throw new Error("Checkpoint was not reached");
    const programs = info.programs.length, open = [], gpu = [], wall = [], cpu = [], calls = [], tris = []; const px = new Uint8Array(4); let last = performance.now(), acc = 0, disjoint = 0;
    await new Promise((done) => { let n = 0; (function loop(now) {
      const start = performance.now(), ms = start - last; last = start; acc += Math.min(.05, ms / 1000); while (acc >= 1 / 60) { step(); acc -= 1 / 60; }
      const q = timer && gl.createQuery(); if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q); info.reset(); g.render(Math.min(.05, ms / 1000), "play", acc * 60); stage.draw(); if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); open.push([n, q]); }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // Wait for the GPU, so frames cannot queue up and flatter the clock.
      if (n >= 40) { wall.push(ms); cpu.push(performance.now() - start); calls.push(info.render.calls); tris.push(info.render.triangles); }
      while (open.length && gl.getQueryParameter(open[0][1], gl.QUERY_RESULT_AVAILABLE)) { const [k, r] = open.shift(); if (gl.getParameter(timer.GPU_DISJOINT_EXT)) disjoint++; else if (k >= 40) gpu.push(gl.getQueryParameter(r, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(r); }
      if (++n < frames + 40) requestAnimationFrame(loop); else done();
    })(); });
    const at = (list, k) => { const s = [...list].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * k))].toFixed(2) : null; }, dbg = gl.getExtension("WEBGL_debug_renderer_info"), canvas = gl.canvas;
    const out = { gpuMs: { median: at(gpu, .5), p95: at(gpu, .95), samples: gpu.length }, frameMs: { median: at(wall, .5), p95: at(wall, .95) }, cpuMs: { median: at(cpu, .5), p95: at(cpu, .95) }, calls: Math.max(...calls), triangles: Math.max(...tris), newPrograms: info.programs.length - programs, buffer: canvas.width + "x" + canvas.height, tick: S.t, glError: gl.getError(), disjoint, device: dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) };
    g.dispose(); stage.dispose(); return out;
  }, { venue, phase, tick, frames, stars: +arg("stars", 0) });
}
report.errors = errors; report.device = Object.values(report.scenes)[0]?.device; for (const s of Object.values(report.scenes)) delete s.device;
for (const [name, s] of Object.entries(report.scenes)) {
  if (s.glError || s.disjoint || !s.gpuMs.samples || s.buffer !== "1280x720") errors.push(name + " invalid WebGL measurement");
  if (argv.includes("--check-budget") && (s.calls > 37 || s.gpuMs.median > 3.8 || s.frameMs.p95 >= 8 || s.newPrograms > 0))
    errors.push(name + " exceeded budget");
}
console.log(JSON.stringify(report)); await browser.close(); await server.close(); process.exit(errors.length ? 1 : 0);
