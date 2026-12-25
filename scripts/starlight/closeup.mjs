#!/usr/bin/env node
// Art check: dress both muses in any look and photograph them through the real game pipeline.
//   node scripts/starlight/closeup.mjs --out /tmp/looks [--venue shibuya-prism] [--size 900x1100] [--stand-in]
//        [--near gown,cyber] (walk the stylists up to these rails) [--stars 25] (wear the signatures that many stars unlock)
//        [--cast celine,ren] [--shots full,bust,back,crowd,arch,bloom,atelier] [--looks '[{"base":"gown",...},{...}]']
// Uses the same PLAYWRIGHT_PATH and CHROME_ARGS as starlight-chrome.mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), argv = process.argv.slice(2);
const arg = (name, fallback) => { const i = argv.indexOf("--" + name); return i < 0 ? fallback : argv[i + 1]; };
const out = resolve(arg("out", join(root, "node_modules/.cache/starlight-looks"))), [w, h] = arg("size", "900x1100").split("x").map(Number);
const SHOTS = { // where the camera stands and looks, in metres from the muses
  full: [[0, 1.5, 5.4], [0, 1.62, 0], 36], left: [[-.85, 1.75, 3.3], [-.85, 1.62, 0], 38], right: [[.85, 1.75, 3.3], [.85, 1.62, 0], 38], bustL: [[-.72, 2.48, 1.25], [-.82, 2.34, 0], 34], bustR: [[.72, 2.48, 1.25], [.82, 2.34, 0], 34],
  back: [[1.6, 2.0, -4.6], [0, 1.6, 0], 40], crowd: [[0, 2.1, .6], [-3.6, .95, -1.6], 46], crowdR: [[-.2, 1.5, 1.6], [3.2, .9, -1.4], 40], front: [[0, 1.5, 5.4], [-3.0, 1.0, 0], 50],
  arch: [[0, 3.0, -1.6], [0, 3.45, -12.3], 44], bloom: [[-1.9, 4.2, -9.6], [-2.8, 4.9, -12.3], 34], // the doorway and one shoulder of its garland
};
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
mkdirSync(out, { recursive: true });
const server = await createServer({ root, logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } }); await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`, browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? "chromium", args: (process.env.CHROME_ARGS ?? "--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist").split(" ") });
const page = await browser.newPage({ viewport: { width: w, height: h } }); let failed = 0;
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/vite|websocket/i.test(m.text())) { failed = 1; console.log(m.type(), m.text().slice(0, 900)); } }); page.on("pageerror", (e) => { failed = 1; console.log("page", (e.stack ?? e).slice(0, 700)); });
await page.route("**/starlight-looks.html", (r) => r.fulfill({ contentType: "text/html", body: '<!doctype html><base href="/"><script type="module" src="/@vite/client"></script><style>*{margin:0}.stage{position:relative;width:100vw;height:100vh;overflow:hidden}canvas{display:block;width:100%;height:100%}.stage>:not(canvas){display:none!important}</style><div class="stage" data-mode="play"><canvas></canvas></div>' }));
for (const venue of arg("venue", "grand-atelier").split(",")) {
  await page.goto(origin + "/starlight-looks.html"); await page.waitForTimeout(200);
  await page.evaluate(async (o) => {
    const { createStage } = await import("/src/scene.js"), game = await import("/src/games/starlight/index.js"); if (!o.bare) await game.prepare();
    const { createCollection } = await import("/src/games/starlight/collection.js"), { STATIONS } = await import("/src/games/starlight/sim.js"), collection = createCollection([], null); for (let i = 0; i < o.stars; i += 5) collection.record("", Math.min(5, o.stars - i));
    const stage = createStage(document.querySelector("canvas"), "high"), g = game.createGame({ ...stage, stage, seed: 721, options: { collection, coopMode: "local2p", stageId: o.venue, character: o.cast[0], partner: o.cast[1] }, finish() {} }), S = g.inspect(), cam = stage.camera;
    window.shoot = (looks, view, t) => {
      looks.forEach((l, i) => Object.assign(S.looks[i], { back: null, head: null, neck: null, feet: null }, l, { base: l.base ? { k: l.base, q: l.q ?? 2, d: l.d ?? 0 } : null }));
      o.near.forEach((k, i) => { const at = STATIONS.find((s) => s.k === k); Object.assign(S.players[i], { x: at.sx, z: at.sz, fx: 0, fz: -1, focus: at.id }); });
      S.phase = view ? "judging" : "atelier"; S.t = t; S.tick += 60; for (let i = 0; i < 60; i++) { S.tick += 1; g.render(0, "play", 1); }
      if (view) { const [e, l, fov] = view, z = -70 + 3.5; cam.position.set(e[0], e[1], z + e[2]); cam.lookAt(l[0], l[1], z + l[2]); cam.fov = fov; cam.zoom = 1; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
      stage.draw(); stage.draw();
    };
  }, { venue, bare: argv.includes("--stand-in"), cast: arg("cast", "celine,ren").split(","), near: arg("near") ? arg("near").split(",") : [], stars: +arg("stars", 0) });
  const looks = JSON.parse(arg("looks", '[{"base":"gown","d":0,"back":"cape","neck":"pearls","head":"tiara","feet":"heels"},{"base":"cyber","d":2,"back":"wings","feet":"boots"}]'));
  for (const s of arg("shots", "full").split(",")) {
    await page.evaluate(([l, v, t]) => shoot(l, v, t), [looks, SHOTS[s] ?? null, +arg("tick", 20)]); await page.waitForTimeout(150); writeFileSync(join(out, `${venue}-${s}.png`), await page.screenshot());
  }
}
await browser.close(); await server.close(); process.exit(failed);
