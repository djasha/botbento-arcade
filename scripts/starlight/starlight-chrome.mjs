#!/usr/bin/env node
// Browser check for Starlight Runway. Starts its own Vite server, drives the real stage
// and game through a whole round, saves pictures and fails on any console or WebGL error.
//   node scripts/starlight/starlight-chrome.mjs [--out folder] [--venue id] [--quality low] [--size 1600x900]
//        [--baseline] [--fixed] [--uncapped] [--audio] [--check-budget] [--stars 25] (wear those signatures)
//        [--mode solo|local2p|online2p] [--versus] [--slot 1] [--only ready,atelier,...] [--no-fps]
// Set PLAYWRIGHT_PATH when playwright is installed elsewhere, and CHROME_ARGS for extra GPU flags.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), argv = process.argv.slice(2);
const arg = (name, fallback) => { const i = argv.indexOf("--" + name); return i < 0 ? fallback : argv[i + 1]; }, has = (name) => argv.includes("--" + name);
const out = resolve(arg("out", join(root, "node_modules/.cache/starlight-qa"))), size = arg("size", "1600x900").split("x").map(Number), venues = arg("venue") ? [arg("venue")] : ["grand-atelier", "shibuya-prism", "riviera-terrace"], quality = arg("quality", "high"), only = arg("only")?.split(",");
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
mkdirSync(out, { recursive: true });

// Compare the original game under the same browser, shell and measurement code.
// Serve its source from Git without switching branches or touching the worktree.
const baseline = "170b0e478fb58de3ee948cfefdc4fee1b57df329";
const plugins = has("baseline") ? [{
  name: "starlight-baseline", enforce: "pre",
  load(id) {
    const file = id.slice(root.length + 1).split("?")[0];
    if (id.startsWith(root + "/") && /^src\/games\/starlight\/\w+\.js$/.test(file))
      return execFileSync("git", ["show", baseline + ":" + file], { cwd: root, encoding: "utf8" });
  },
}] : [];
const server = await createServer({ root, plugins, logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? "chromium", args: [...(process.env.CHROME_ARGS ?? "--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist").split(" "), ...(has("uncapped") ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])] });
const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, hasTouch: has("touch") }), errors = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/vite|websocket/i.test(m.text())) errors.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
page.on("pageerror", (e) => errors.push("page: " + (e.stack ?? e).slice(0, 600)));
await page.route("**/starlight-qa.html", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width"><base href="/"><script type="module" src="/@vite/client"></script><style>*{margin:0}body{background:#111}.stage{position:relative;width:100vw;height:100vh;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><div class="stage" data-mode="play"><canvas></canvas></div>' }));

const report = { baseline: has("baseline"), fixed: has("fixed"), uncapped: has("uncapped"), readback: true, quality, size: size.join("x"), venues: {} };
for (const venue of venues) {
  await page.goto(origin + "/starlight-qa.html"); await page.waitForTimeout(300);
  await page.evaluate(async (o) => {
    const { createStage } = await import("/src/scene.js"), game = await import("/src/games/starlight/index.js"), sim = await import("/src/games/starlight/sim.js");
    const t0 = performance.now(); await game.prepare(); const t1 = performance.now(); const stage = createStage(document.querySelector("canvas"), o.quality); let end = null;
    let context, enabled = false;
    if (o.audio) window.AudioContext = class extends window.AudioContext {
      constructor() { super(); context = this; }
    };
    let collection; if (o.stars) { collection = (await import("/src/games/starlight/collection.js")).createCollection([], null); for (let n = o.stars; n > 0; n -= 5) collection.record("", Math.min(5, n)); }
    const g = game.createGame({ ...stage, stage, seed: 721, reducedMotion: o.reduced, options: { ...(collection && { collection }), audible: () => enabled, difficulty: "standard", coopMode: o.mode, subMode: o.versus ? "versus" : "coop", localSlot: o.slot, stageId: o.venue, character: "celine", partner: "ren" }, finish: (r) => { end = r; } }); stage.draw(); const t2 = performance.now(), gl = stage.renderer.getContext();
    // Count the complete frame, including mirrors, shadow maps and post passes.
    const draw = stage.draw, info = stage.renderer.info;
    info.autoReset = false;
    const warmPrograms = info.programs.length;
    let peakCalls = 0, peakTriangles = 0;
    stage.draw = () => {
      info.reset(); draw();
      peakCalls = Math.max(peakCalls, info.render.calls);
      peakTriangles = Math.max(peakTriangles, info.render.triangles);
    };
    const skill = .75, pad = (slot) => { const s = g.inspect(), p = s.players[slot], b = sim.botPolicy(s, skill, slot); return { ...b, pressed: b.action && !p.a, altPressed: b.alt && !p.b }; };
    const step = () => g.update(1 / 60, pad(0), o.mode === "solo" ? undefined : pad(1));
    window.qa = {
      load: { files: Math.round(t1 - t0), build: Math.round(t2 - t1) }, gpu: gl.getExtension("WEBGL_debug_renderer_info") && gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),
      ready(secs) { for (let i = 0; i < secs * 30; i++) g.render(1 / 30, "ready"); stage.draw(); stage.draw(); },
      until(phase, tick, round = 0) { let n = 0; while (!end && n++ < 20000) { const s = g.inspect(); if (s.round === round && s.phase === phase && s.t >= tick) break; if (s.round > round) break; step(); if (n % 2) g.render(1 / 30, "play", 1); } for (let i = 0; i < 6; i++) g.render(0, "play", 1); stage.draw(); stage.draw(); return g.status(); },
      transition() {
        const px = new Uint8Array(4), times = [];
        this.until("change", 55);
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        sync();
        const programs = info.programs.length;
        for (let i = 0; i < 75; i++) {
          const start = performance.now();
          step(); g.render(1 / 60, "play", 1); stage.draw(); sync();
          times.push(+(performance.now() - start).toFixed(2));
        }
        return { cutMs: times[4], catwalkMs: times[64], maxMs: Math.max(...times), newPrograms: info.programs.length - programs };
      },
      finish() { let n = 0; while (!end && n++ < 20000) { step(); if (n % 4 === 0) g.render(1 / 15, "play", 1); } document.querySelector(".stage").dataset.mode = "ended"; g.render(1 / 60, "ended"); stage.draw(); return end; },
      async orbit() {
        const camera = stage.camera.position.clone(), tick = g.inspect().tick;
        for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
        if (g.inspect().tick !== tick || camera.equals(stage.camera.position) !== o.reduced)
          throw new Error("Unexpected results camera or simulation movement");
        return o.reduced ? "still" : "orbit";
      },
      arm() {
        step();
        if (context) throw new Error("Muted startup created audio");
        enabled = true;
      },
      async audio() {
        const host = document.querySelector(".stage");
        const expect = async state => {
          for (let i = 0; i < 100 && context?.state !== state; i++) await new Promise(r => setTimeout(r, 10));
          if (context?.state !== state) throw new Error("Expected audio " + state + ", got " + context?.state);
        };
        if (!context) throw new Error("Gesture did not unlock audio");
        step(); await expect("running");
        host.dataset.mode = "paused"; await expect("suspended");
        host.dataset.mode = "play"; step(); await expect("running");
        enabled = false; step(); await expect("suspended");
        g.reset();
        return "unlock, pause, resume, mute passed";
      },
      async dispose() {
        g.dispose(); stage.dispose();
        if (context && context.state !== "closed") throw new Error("Audio still open after disposal");
      },
      totals: () => ({ peakCalls, peakTriangles, newPrograms: info.programs.length - warmPrograms }),
      error: () => gl.getError(), info: () => ({ calls: stage.renderer.info.render.calls, triangles: stage.renderer.info.render.triangles, programs: stage.renderer.info.programs.length, textures: stage.renderer.info.memory.textures }),
      // Real frames against the clock with the shell's adaptive resolution, simulation at 60 Hz.
      // `fps` is the first 1.2 s at the current scale, `settled` the last 3 s after it adapts.
      fps: (secs) => new Promise((done) => {
        let maxCalls = 0, maxTriangles = 0; const times = [], c = document.querySelector("canvas"), px = new Uint8Array(4), start = performance.now(); let last = start, acc = 0; const rate = (l) => Math.round(1000 * l.length / l.reduce((a, b) => a + b[1], 0));
        (function loop() {
          const now = performance.now(), ms = now - last, dt = Math.min(.067, ms / 1000); last = now; acc += dt; while (acc >= 1 / 60) { step(); acc -= 1 / 60; }
          g.render(dt, "play", acc * 60); stage.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); maxCalls = Math.max(maxCalls, info.render.calls); maxTriangles = Math.max(maxTriangles, info.render.triangles); if (!o.fixed) stage.adapt(ms / 1000); times.push([now - start, ms]);
          if (now - start < secs * 1000) return requestAnimationFrame(loop);
          const head = times.slice(4).filter((t) => t[0] < 1200), tail = times.filter((t) => t[0] > secs * 1000 - 3000), sorted = tail.map((t) => t[1]).sort((x, y) => x - y); done({ maxCalls, maxTriangles, maxMs: +Math.max(...times.slice(1).map(t => t[1])).toFixed(2), meanMs: +(tail.reduce((a,t)=>a+t[1],0)/tail.length).toFixed(2), fps: rate(head), settled: rate(tail), p95ms: +sorted[Math.floor(sorted.length * .95)].toFixed(1), scale: +(c.width / c.clientWidth).toFixed(2) });
        })();
      }),
    };
  }, { venue, quality, fixed: report.fixed, reduced: has("reduced-motion"), audio: has("audio"), mode: arg("mode", "local2p"), versus: has("versus"), slot: +arg("slot", 0), stars: +arg("stars", 0) });
  const r = report.venues[venue] = { load: await page.evaluate(() => qa.load) }; report.gpu ??= await page.evaluate(() => qa.gpu);
  if (has("audio")) {
    await page.evaluate(() => qa.arm());
    await page.mouse.click(8, 8);
    r.audio = await page.evaluate(() => qa.audio());
  }
  const shot = async (name) => { if (only && !only.includes(name)) return; await page.waitForTimeout(700); writeFileSync(join(out, `${venue}-${name}.png`), await page.screenshot()); };
  await page.evaluate(() => qa.ready(3)); await shot("ready"); r.ready = await page.evaluate(() => qa.info());
  for (const [name, phase, tick] of [["intro", "intro", 90], ["atelier", "atelier", 300], ["dressing", "atelier", 760], ["curtain", "catwalk", 40], ["strut", "catwalk", 330], ["side", "catwalk", 520], ["pose", "catwalk", 800], ["solo", "catwalk", 1010], ["finale", "catwalk", 1385], ["judges", "judging", 150]]) {
    if (only && !only.includes(name)) continue;
    if (phase === "catwalk" && !r.transition && !has("no-fps")) r.transition = await page.evaluate(() => qa.transition());
    r[name] = (await page.evaluate(([p, t]) => qa.until(p, t), [phase, tick])).primary; await shot(name); if (name === "dressing" || name === "pose") r[name + "Draw"] = await page.evaluate(() => qa.info()); if ((name === "atelier" || name === "strut") && !has("no-fps")) r[name + "Fps"] = await page.evaluate(() => qa.fps(9));
  }
  if (!only) { r.end = await page.evaluate(() => qa.finish()); r.results = await page.evaluate(() => qa.orbit()); await shot("end"); } r.glError = await page.evaluate(() => qa.error());
  r.totals = await page.evaluate(() => qa.totals());
  if (!only && !r.end) errors.push(venue + " failed to finish");
  if (has("check-budget")) {
    if (r.totals.peakCalls > 37) errors.push(venue + " reached " + r.totals.peakCalls + " draw calls");
    if (r.totals.newPrograms > 0) errors.push(venue + " compiled " + r.totals.newPrograms + " programs during play");
  }
  await page.evaluate(() => qa.dispose());
}
report.errors = errors; console.log(JSON.stringify(report, null, 1)); await browser.close(); await server.close();
process.exit(errors.length || Object.values(report.venues).some((v) => v.glError) ? 1 : 0);
