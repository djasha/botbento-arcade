// Optional local captures and browser checks for Apex GT. Needs Playwright and Chrome.
// Start `npx vite --port 5293`, then pass --covers, --shots <folder>, --fps or --room.
// With no flag it plays through the real shell with keys, then with touch.
// --room needs Vite started with VITE_ARCADE_SERVICE=https://arcade.botbento.com.
// The room socket is bridged to the local Worker class and other outside requests are blocked.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { Match } from "../worker/match.js";
import { watchKey } from "../src/watch-key.js";

const from = process.env.PLAYWRIGHT_PATH;
const playwright = await import(from ? pathToFileURL(path.join(from, "index.js")).href : "playwright");
const { chromium } = playwright.default ?? playwright;
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const base = `http://127.0.0.1:${process.env.PORT || "5293"}`, flag = name => process.argv.includes(name);
const errors = [];
function listen(page, name) {
  page.on("pageerror", e => errors.push(`${name}: ${e}`));
  // Failed requests are reported with their address below. The bare harness pages have no favicon.
  page.on("console", m => { if (m.type() === "error" && !/^Failed to load resource/.test(m.text()) || /WebGL|THREE/.test(m.text()) && m.type() === "warning") errors.push(`${name}: ${m.text()}`); });
  page.on("response", r => { if (r.status() >= 400 && new URL(r.url()).pathname !== "/favicon.ico") errors.push(`${name}: ${r.status()} ${r.url()}`); });
  page.on("request", r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base) && /\.(jpg|png|webp|hdr|glb|js)(\?|$)/.test(r.url())) errors.push(`${name}: outside request ${r.url()}`); });
}
const save = (file, data) => fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));

// Drives the real renderer with the built-in pilot, up to a chosen spot on the lap.
async function studio(size) {
  const page = await browser.newPage({ viewport: size });
  listen(page, "studio");
  await page.goto(`${base}/scripts/capture.html?game=coastline&quality=low`);
  await page.waitForFunction(() => window.capture?.ready);
  await page.evaluate(async () => {
    const { createStage, loadGame } = await import("/src/scene.js"), mod = await loadGame("apexgt"), canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh";
    document.body.append(canvas);
    const stage = createStage(canvas, "high"), game = mod.createGame({ ...stage, seed: 721, options: {}, reducedMotion: false, sound() {}, finish() {} });
    let last = {};
    const step = input => { game.update(1 / 60, { x: 0, y: 0, action: false, alt: false, ...input, pressed: !!input.action && !last.action, altPressed: !!input.alt && !last.alt }); last = input; };
    window.studio = {
      stage, game, canvas, step, pilot: skill => mod.botPolicy(game.inspect(), { skill, reaction: 1 }),
      run({ to, skill, hold = {}, span = 0 }) {
        game.reset(); last = {};
        while (game.inspect().d < to) {
          const { d } = game.inspect();
          step({ ...this.pilot(skill), ...(d > to - span ? hold : {}) });
          if (d > to - 240) game.render(1 / 60, "play");
        }
        stage.draw();
        return { state: game.inspect(), image: canvas.toDataURL("image/png") };
      },
    };
    game.reset(); game.render(1 / 60, "ready"); stage.draw();
  });
  return page;
}

async function covers() {
  for (const model of [false, true]) {
    const page = await browser.newPage({ viewport: model ? { width: 530, height: 375 } : { width: 2176, height: 1360 }, deviceScaleFactor: model ? 2 : 1 });
    listen(page, "cover");
    await page.goto(`${base}/scripts/${model ? "studio" : "capture"}.html?game=apexgt`);
    await page.waitForFunction(() => window.capture?.ready || window.assetView?.ready);
    if (model) await page.evaluate(() => window.assetView.angle(-6.6, 3.1, -8.6));
    assert.deepEqual(await page.locator("canvas").evaluate(c => [c.width, c.height]), model ? [1060, 750] : [2176, 1360]);
    const file = `public/covers/apexgt${model ? "-model" : ""}.webp`;
    save(file, await page.evaluate(() => window.capture?.image("image/webp", .9) || window.assetView.image()));
    console.log(file, fs.statSync(file).size, "bytes");
    await page.close();
  }
}

async function shots(folder) {
  fs.mkdirSync(folder, { recursive: true });
  const page = await studio({ width: 1920, height: 1080 });
  for (const [name, spec] of [
    ["coastal-sweeper", { to: 2255, skill: .5 }],
    ["tunnel-ers", { to: 4330, skill: .5, hold: { action: true, y: 1, alt: false }, span: 90 }],
    ["overtake", { to: 330, skill: 1 }],
    ["hairpin-drift", { to: 3592, skill: 1, hold: { x: -1, alt: true }, span: 26 }],
    ["harbour-chicane", { to: 4720, skill: 1 }],
  ]) {
    const { state, image } = await page.evaluate(s => window.studio.run(s), spec);
    save(path.join(folder, `apexgt-${name}.png`), image);
    console.log(name, JSON.stringify({ d: state.d | 0, kmh: Math.round(state.v * 3.6), boost: state.boost, drift: state.drift, brake: state.brake, rank: state.rank }));
  }
  await page.close();
}

// Times whole frames, waiting for the GPU each time, at points around the lap.
async function fps() {
  const page = await studio({ width: 1920, height: 1080 });
  const report = await page.evaluate(() => {
    const { game, stage, canvas, step, pilot } = window.studio, gl = stage.renderer.getContext(), pixel = new Uint8Array(4), all = [], out = {};
    game.reset();
    for (const [name, to] of [["start", 60], ["straight", 600], ["bridge", 1250], ["cliffs", 2100], ["hairpin", 3500], ["tunnel", 4300], ["city", 4950]]) {
      while (game.inspect().d < to) step(pilot(.5));
      const times = [];
      for (let i = 0; i < 60; i++) {
        const t = performance.now();
        step(pilot(.5)); game.render(1 / 60, "play"); stage.draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i > 9) times.push(performance.now() - t);
      }
      all.push(...times); times.sort((a, b) => a - b);
      out[name] = +times[25].toFixed(1);
    }
    all.sort((a, b) => a - b);
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return { gpu: gl.getParameter(info.UNMASKED_RENDERER_WEBGL), size: [canvas.width, canvas.height], medianMs: out, p50: +all[all.length >> 1].toFixed(1), p95: +all[Math.floor(all.length * .95)].toFixed(1), p99: +all[Math.floor(all.length * .99)].toFixed(1) };
  });
  console.log(JSON.stringify(report, null, 1));
  assert.ok(report.p95 < 16.7, "95% of frames must fit a 60 Hz refresh");
  await page.close();
}

async function smoke() {
  for (const touch of [false, true]) {
    const size = touch ? { width: 390, height: 844 } : { width: 1280, height: 800 }, name = touch ? "touch" : "keys";
    const page = await browser.newPage({ viewport: size, isMobile: touch, hasTouch: touch, ...(touch ? { deviceScaleFactor: 2 } : {}) });
    listen(page, name);
    await page.goto(`${base}/apexgt.html`);
    await page.waitForSelector(".stage[data-mode=ready]", { timeout: 20000 });
    await page.waitForTimeout(500);
    if (process.env.QA_SHOT_DIR) await page.screenshot({ path: `${process.env.QA_SHOT_DIR}/apexgt-${name}-ready.png` });
    if (touch) await page.tap("#start"); else await page.click("#start");
    await page.waitForSelector(".stage[data-mode=play]");
    const speed = async () => parseInt(await page.locator("#primary").textContent());
    if (!touch) {
      await page.keyboard.down("KeyW"); await page.keyboard.down("Space");
      await page.waitForTimeout(2200);
      const fast = await speed();
      await page.keyboard.up("Space"); await page.keyboard.up("KeyW");
      if (process.env.QA_SHOT_DIR) await page.screenshot({ path: `${process.env.QA_SHOT_DIR}/apexgt-${name}-play.png` });
      await page.keyboard.down("Shift");
      await page.waitForTimeout(900);
      const slow = await speed();
      await page.keyboard.up("Shift");
      assert.ok(fast > 240 && slow < fast - 60, `keys: ${fast} then ${slow} km/h`);
      const rate = await page.evaluate(() => new Promise(done => { let n = 0; const t = performance.now(); (function tick() { if (++n < 121) requestAnimationFrame(tick); else done(120000 / (performance.now() - t)); })(); }));
      console.log("keys OK", { fast, slow, rafPerSecond: Math.round(rate) });
    } else {
      const controls = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetParent && b.closest(".stage, .touch, [class*=touch]")).map(b => b.getAttribute("aria-label") || b.textContent.trim()));
      // Hold the Boost pad with a real touch pointer.
      const pad = page.locator("button", { hasText: /^\s*Boost/ }).last(), box = await pad.boundingBox();
      assert.ok(box, "boost pad is on screen");
      const cdp = await page.context().newCDPSession(page), point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await page.waitForTimeout(1800);
      if (process.env.QA_SHOT_DIR) await page.screenshot({ path: `${process.env.QA_SHOT_DIR}/apexgt-${name}-play.png` });
      const fast = await speed();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      assert.ok(fast > 225, `touch boost reached ${fast} km/h`);
      console.log("touch OK", { fast, controls });
    }
    await page.close();
  }
}

// Two players and one spectator, bridged into the real Worker room class.
async function room() {
  const sockets = [], { WebSocketPair: pair, Response: RealResponse } = globalThis;
  let active = null;
  class Bridge {
    constructor(ws) { this.ws = ws; this.readyState = 1; this.state = null; }
    send(text) { if (this.readyState === 1) this.ws.send(text); }
    close(code = 1000, reason = "") { this.readyState = 3; try { this.ws.close({ code, reason }); } catch {} }
    serializeAttachment(v) { this.state = structuredClone(v); }
    deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
  }
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Bridge(active); } };
  globalThis.Response = class extends RealResponse {
    constructor(body, init) { super(init?.status === 101 ? null : body, init?.status === 101 ? { status: 200 } : init); this.webSocket = init?.webSocket; }
  };
  const match = new Match({ acceptWebSocket: s => { sockets.push(s); }, getWebSockets: () => sockets, storage: { async setAlarm() {} } });
  const contexts = [], token = "b2c3d4e5f60718293a4b5c6d7e8f90a1", key = await watchKey(token);
  async function tab(name, hash) {
    const context = await browser.newContext({ viewport: { width: 960, height: 640 } });
    contexts.push(context);
    await context.route(url => /^https?:$/.test(url.protocol) && url.origin !== base, route => route.abort());
    await context.routeWebSocket(/^wss:\/\/arcade\.botbento\.com\/v1\//, async ws => {
      active = ws;
      const watch = new URL(ws.url()).pathname.startsWith("/v1/watch/");
      const socket = (watch ? await match.watch("apexgt", "standard") : await match.join("apexgt", "standard")).webSocket;
      if (!socket) { ws.close({ code: 1008, reason: "Rejected" }); return; }
      ws.onMessage(text => { if (typeof text === "string") match.receive(socket, text); });
      ws.onClose(() => { socket.readyState = 3; match.roster(); });
    });
    const page = await context.newPage();
    listen(page, name);
    await page.goto(`${base}/apexgt.html#${hash}`);
    return page;
  }
  try {
    const players = [];
    for (const name of ["p1", "p2"]) {
      const page = await tab(name, `race=${token}`);
      await page.waitForSelector("#start", { timeout: 20000 });
      await page.click("#start");
      await page.waitForSelector("#room-status");
      players.push(page);
    }
    const [p1, p2] = players, watcher = await tab("watch", `watch=${key}`);
    await watcher.waitForSelector("#watch-badge", { timeout: 20000 });
    await p1.waitForSelector("#start-race:not([hidden])", { timeout: 15000 });
    await p1.click("#start-race");
    await Promise.all(players.map(p => p.waitForSelector(".stage[data-mode=play]", { timeout: 15000 })));
    await p1.keyboard.down("KeyW"); await p1.keyboard.down("Space");
    await watcher.waitForFunction(() => document.querySelector(".stage")?.dataset.watch === "live" && !document.querySelector("#watch-stats")?.hidden, undefined, { timeout: 15000 });
    await p1.waitForTimeout(2500);
    const text = (page, selector) => page.locator(selector).textContent();
    const [one, two, list, stats, view] = await Promise.all([text(p1, "#primary"), text(p2, "#primary"), text(watcher, "#watch-players"), text(watcher, "#watch-stats"), text(p1, "#rivals")]);
    assert.ok(parseInt(one) > parseInt(two) + 20, `each player drives their own car: ${one} and ${two}`);
    assert.match(stats, /km\/h/);
    if (process.env.QA_SHOT_DIR) await watcher.screenshot({ path: `${process.env.QA_SHOT_DIR}/apexgt-watch.png` });
    console.log("room OK", { one, two, list: list.trim(), stats: stats.replace(/\s+/g, " ").trim(), rivals: view.trim() });
  } finally {
    for (const context of contexts) await context.close();
    globalThis.WebSocketPair = pair; globalThis.Response = RealResponse;
  }
}

try {
  if (flag("--covers")) await covers();
  else if (flag("--shots")) await shots(process.argv[process.argv.indexOf("--shots") + 1] || "test-results/apexgt");
  else if (flag("--fps")) await fps();
  else if (flag("--room")) await room();
  else await smoke();
  assert.deepEqual(errors, []);
  console.log("No console or WebGL errors.");
} finally {
  await browser.close();
}
