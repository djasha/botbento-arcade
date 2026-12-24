#!/usr/bin/env node
// Browser check for Starlight Runway. Starts its own Vite server, drives the real stage
// and game through a whole round, saves pictures and fails on any console or WebGL error.
//   node scripts/starlight/starlight-chrome.mjs [--out folder] [--venue id] [--quality low] [--size 1600x900]
//        [--mode solo|local2p|online2p] [--versus] [--slot 1] [--only ready,atelier,...] [--no-fps]
// Set PLAYWRIGHT_PATH when playwright is installed elsewhere, and CHROME_ARGS for extra GPU flags.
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

const server = await createServer({ root, logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? "chromium", args: (process.env.CHROME_ARGS ?? "--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist").split(" ") });
const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, hasTouch: has("touch") }), errors = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/vite|websocket/i.test(m.text())) errors.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
page.on("pageerror", (e) => errors.push("page: " + (e.stack ?? e).slice(0, 600)));
await page.route("**/starlight-qa.html", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width"><base href="/"><script type="module" src="/@vite/client"></script><style>*{margin:0}body{background:#111}.stage{position:relative;width:100vw;height:100vh;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><div class="stage"><canvas></canvas></div>' }));

const report = { quality, size: size.join("x"), venues: {} };
for (const venue of venues) {
  await page.goto(origin + "/starlight-qa.html"); await page.waitForTimeout(300);
  await page.evaluate(async (o) => {
    const { createStage } = await import("/src/scene.js"), game = await import("/src/games/starlight/index.js"), sim = await import("/src/games/starlight/sim.js");
    const t0 = performance.now(); await game.prepare(); const t1 = performance.now(); const stage = createStage(document.querySelector("canvas"), o.quality); let end = null;
    const g = game.createGame({ ...stage, stage, seed: 721, options: { difficulty: "standard", coopMode: o.mode, subMode: o.versus ? "versus" : "coop", localSlot: o.slot, stageId: o.venue, character: "celine", partner: "ren" }, finish: (r) => { end = r; } }); stage.draw(); const t2 = performance.now(), gl = stage.renderer.getContext();
    const skill = .75, pad = (slot) => { const s = g.inspect(), p = s.players[slot], b = sim.botPolicy(s, skill, slot); return { ...b, pressed: b.action && !p.a, altPressed: b.alt && !p.b }; };
    const step = () => g.update(1 / 60, pad(0), o.mode === "solo" ? undefined : pad(1));
    window.qa = {
      load: { files: Math.round(t1 - t0), build: Math.round(t2 - t1) }, gpu: gl.getExtension("WEBGL_debug_renderer_info") && gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),
      ready(secs) { for (let i = 0; i < secs * 30; i++) g.render(1 / 30, "ready"); stage.draw(); stage.draw(); },
      until(phase, tick, round = 0) { let n = 0; while (!end && n++ < 20000) { const s = g.inspect(); if (s.round === round && s.phase === phase && s.t >= tick) break; if (s.round > round) break; step(); if (n % 2) g.render(1 / 30, "play", 1); } for (let i = 0; i < 6; i++) g.render(0, "play", 1); stage.draw(); stage.draw(); return g.status(); },
      finish() { let n = 0; while (!end && n++ < 20000) { step(); if (n % 4 === 0) g.render(1 / 15, "play", 1); } g.render(1 / 60, "ended"); stage.draw(); return end; },
      error: () => gl.getError(), info: () => ({ calls: stage.renderer.info.render.calls, triangles: stage.renderer.info.render.triangles, programs: stage.renderer.info.programs.length, textures: stage.renderer.info.memory.textures }),
      // Real frames against the clock with the shell's adaptive resolution, simulation at 60 Hz.
      // `fps` is the first 1.2 s at full resolution, `settled` the last 3 s after it adapts.
      fps: (secs) => new Promise((done) => {
        const times = [], c = document.querySelector("canvas"), px = new Uint8Array(4), start = performance.now(); let last = start, acc = 0; const rate = (l) => Math.round(1000 * l.length / l.reduce((a, b) => a + b[1], 0));
        (function loop() {
          const now = performance.now(), ms = now - last, dt = Math.min(.067, ms / 1000); last = now; acc += dt; while (acc >= 1 / 60) { step(); acc -= 1 / 60; }
          g.render(dt, "play", acc * 60); stage.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); stage.adapt(ms / 1000); times.push([now - start, ms]);
          if (now - start < secs * 1000) return requestAnimationFrame(loop);
          const head = times.slice(4).filter((t) => t[0] < 1200), tail = times.filter((t) => t[0] > secs * 1000 - 3000), sorted = tail.map((t) => t[1]).sort((x, y) => x - y); done({ fps: rate(head), settled: rate(tail), p95ms: +sorted[Math.floor(sorted.length * .95)].toFixed(1), scale: +(c.width / c.clientWidth).toFixed(2) });
        })();
      }),
    };
  }, { venue, quality, mode: arg("mode", "local2p"), versus: has("versus"), slot: +arg("slot", 0) });
  const r = report.venues[venue] = { load: await page.evaluate(() => qa.load) }; report.gpu ??= await page.evaluate(() => qa.gpu);
  const shot = async (name) => { if (only && !only.includes(name)) return; await page.waitForTimeout(700); writeFileSync(join(out, `${venue}-${name}.png`), await page.screenshot()); };
  await page.evaluate(() => qa.ready(3)); await shot("ready"); r.ready = await page.evaluate(() => qa.info());
  for (const [name, phase, tick] of [["intro", "intro", 90], ["atelier", "atelier", 300], ["dressing", "atelier", 760], ["curtain", "catwalk", 40], ["strut", "catwalk", 330], ["side", "catwalk", 520], ["pose", "catwalk", 800], ["solo", "catwalk", 1010], ["finale", "catwalk", 1385], ["judges", "judging", 150]]) {
    if (only && !only.includes(name)) continue;
    r[name] = (await page.evaluate(([p, t]) => qa.until(p, t), [phase, tick])).primary; await shot(name); if (name === "dressing" || name === "pose") r[name + "Draw"] = await page.evaluate(() => qa.info()); if ((name === "atelier" || name === "strut") && !has("no-fps")) r[name + "Fps"] = await page.evaluate(() => qa.fps(9));
  }
  if (!only) { r.end = await page.evaluate(() => qa.finish()); await shot("end"); } r.glError = await page.evaluate(() => qa.error());
}
report.errors = errors; console.log(JSON.stringify(report, null, 1)); await browser.close(); await server.close();
process.exit(errors.length || Object.values(report.venues).some((v) => v.glError) ? 1 : 0);
