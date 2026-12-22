// Optional local covers and checks for Ironroad in installed Chrome on a real GPU.
// Start `npx vite --host 127.0.0.1 --port 5291` first. Then run with `--covers`,
// `--shots` (needs QA_SHOT_DIR), `--room`, or no flag for the solo checks.
import fs from "node:fs";
import assert from "node:assert/strict";
import { Match } from "../worker/match.js";
import { watchKey } from "../src/watch-key.js";

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const base = `http://127.0.0.1:${process.env.PORT || "5291"}/`;
const shots = process.env.QA_SHOT_DIR;
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] });
console.log("Chrome", browser.version());

// WebGL reports shader and state problems as console warnings, so keep both.
function listen(page, name, errors) {
  page.on("pageerror", e => errors.push(`${name}: ${e}`));
  page.on("console", m => { if (m.type() === "error" || (m.type() === "warning" && /webgl|three|shader/i.test(m.text()))) errors.push(`${name}: ${m.text()}`); });
  page.on("request", r => { if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(r.url())) errors.push(`${name}: outside request ${new URL(r.url()).host}`); });
}
const shoot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/ironroad-${name}.png` }); };
const save = (data, path) => { fs.writeFileSync(path, Buffer.from(data.split(",")[1], "base64")); console.log(path, fs.statSync(path).size); };
const speed = page => page.locator("#secondary").textContent().then(t => parseInt(t));
const gpu = page => page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
});

async function covers() {
  for (const model of [false, true]) {
    const errors = [], page = await browser.newPage({
      viewport: model ? { width: 530, height: 375 } : { width: 2176, height: 1360 }, deviceScaleFactor: model ? 2 : 1,
    });
    listen(page, model ? "studio" : "capture", errors);
    await page.goto(`${base}scripts/${model ? "studio" : "capture"}.html?game=ironroad`);
    await page.waitForFunction(() => window.capture?.ready || window.assetView?.ready);
    if (model) await page.evaluate(() => window.assetView.angle(-6.6, 3.3, -8.6));
    assert.deepEqual(await page.locator("canvas").evaluate(c => [c.width, c.height]), model ? [1060, 750] : [2176, 1360]);
    save(await page.evaluate(() => window.capture?.image("image/webp", .72) || window.assetView.image()), `public/covers/ironroad${model ? "-model" : ""}.webp`);
    assert.deepEqual(errors.filter(e => !/favicon|404/.test(e)), []);
    await page.close();
  }
}

// Drive the capture page with the pace bot and keep the frames that show each move.
async function action() {
  assert.ok(shots, "Set QA_SHOT_DIR to a folder outside the repository");
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }), errors = [];
  listen(page, "shots", errors);
  await page.goto(`${base}scripts/capture.html?game=ironroad`);
  await page.waitForFunction(() => window.capture?.ready);
  const take = (name, when) => page.evaluate(async ([code]) => {
    const { pilot } = await import("/src/games/ironroad/sim.js"), wanted = new Function("s", "return " + code);
    for (let i = 0; i < 4200; i++) {
      window.capture.advance(1, pilot(window.capture.state, { fast: true }));
      if (wanted(window.capture.state)) return window.capture.image("image/png");
    }
    return null;
  }, [when]).then(data => { assert.ok(data, name); save(data, `${shots}/ironroad-${name}.png`); });
  await page.evaluate(() => window.capture.advance(1));
  await take("overtake", "s.boosting && s.rivals.some(r => r.d - s.d > 3 && r.d - s.d < 9 && Math.abs(r.x - s.x) < 5)");
  await take("drift", "s.drifting && s.drift > 26 && s.speed > 50");
  await take("jump", "s.airborne > 16 && s.height > 1.2");
  await take("nitro", "s.boosting && s.speed > 74 && s.d > 1700");
  assert.deepEqual(errors.filter(e => !/favicon|404/.test(e)), []);
  await page.close();
}

async function solo() {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const errors = [], touch = width < 900;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    listen(page, String(width), errors);
    await page.goto(`${base}ironroad.html`);
    await page.waitForSelector(".stage[data-mode=ready]", { timeout: 60000 });
    if (!touch) console.log(await gpu(page));
    await page.waitForTimeout(700);
    await shoot(page, `ready-${width}`);
    if (touch) await page.tap("#start"); else await page.click("#start");
    await page.waitForSelector(".stage[data-mode=play]");
    if (touch) {
      // Hold the real pedals with two fingers through the browser's touch input.
      const cdp = await page.context().newCDPSession(page);
      const centre = async sel => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const [up, nitro, left] = await Promise.all(["up", "action", "left"].map(n => centre(`[data-input=${n}]`)));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...nitro, id: 1 }] });
      await page.waitForTimeout(1500);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...nitro, id: 1 }, { ...left, id: 2 }] });
      await page.waitForTimeout(260);
      await shoot(page, "touch");
      assert.ok(await speed(page) > 150, "touch nitro");
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...up, id: 3 }] });
      await page.waitForTimeout(600);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.keyboard.down("KeyW");
      await page.waitForTimeout(1800);
      const cruise = await speed(page);
      await page.keyboard.down("Space");
      const times = page.evaluate(() => new Promise(done => {
        const list = []; let last = 0;
        requestAnimationFrame(function step(t) { if (last) list.push(t - last); last = t; if (list.length < 240) requestAnimationFrame(step); else done(list.sort((a, b) => a - b)); });
      }));
      await page.waitForTimeout(1500);
      const fast = await speed(page);
      await shoot(page, "nitro-play");
      await page.keyboard.up("Space");
      await page.keyboard.down("KeyA");
      await page.keyboard.down("ShiftLeft");
      await page.waitForTimeout(500);
      await shoot(page, "drift-play");
      for (const key of ["KeyA", "ShiftLeft", "KeyW"]) await page.keyboard.up(key);
      const list = await times, p50 = list[120], p95 = list[228];
      console.log({ cruise, fast, p50, p95 });
      assert.ok(fast > cruise + 20, "nitro is faster");
      assert.ok(p95 < 34, "95% of frames under 34 ms");
      await page.keyboard.press("Escape");
      await page.waitForSelector(".stage[data-mode=pause],.stage[data-mode=paused]");
    }
    assert.deepEqual(errors, []);
    console.log("solo", width, height, "OK");
    await page.close();
  }
}

// Two players and a viewer in real tabs, bridged to the Worker's own room code.
async function room() {
  const sockets = [], RealResponse = globalThis.Response, RealPair = globalThis.WebSocketPair;
  let active = null;
  class Bridge {
    constructor(ws) { this.ws = ws; this.readyState = 1; this.state = null; }
    send(s) { if (this.readyState === 1) this.ws.send(s); }
    close(code = 1000, reason = "") { this.readyState = 3; try { this.ws.close({ code, reason }); } catch { /* Already gone. */ } }
    serializeAttachment(s) { this.state = structuredClone(s); }
    deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
  }
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Bridge(active); } };
  globalThis.Response = class extends RealResponse {
    constructor(body, init) {
      if (init?.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; } else super(body, init);
    }
  };
  const match = new Match({ acceptWebSocket: s => sockets.push(s), getWebSockets: () => sockets, storage: { async setAlarm() {} } });
  const errors = [], contexts = [], token = "7c1e90ab34d25f68a1b0c9d8e7f60512";
  const tab = async (name, hash) => {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
    contexts.push(ctx);
    await ctx.routeWebSocket(/^wss?:\/\/[^/]+\/v1\//, async ws => {
      active = ws;
      const res = new URL(ws.url()).pathname.startsWith("/v1/watch/") ? await match.watch("ironroad", "standard") : await match.join("ironroad", "standard");
      const socket = res.webSocket;
      if (!socket) return ws.close({ code: 1008, reason: "Rejected" });
      ws.onMessage(m => { if (typeof m === "string") match.receive(socket, m); });
      ws.onClose(() => { socket.readyState = 3; match.roster(); });
    });
    const page = await ctx.newPage();
    listen(page, name, errors);
    await page.goto(`${base}ironroad.html#${hash}`);
    return page;
  };
  try {
    const players = [];
    for (const name of ["p1", "p2"]) {
      const page = await tab(name, "race=" + token);
      await page.waitForSelector("#start", { timeout: 60000 });
      await page.click("#start");
      await page.waitForSelector("#room-status");
      players.push(page);
    }
    const [p1, p2] = players, watcher = await tab("watch", "watch=" + await watchKey(token));
    await watcher.waitForSelector("#watch-badge", { timeout: 60000 });
    await p1.waitForSelector("#start-race:not([hidden])");
    await p1.click("#start-race");
    await Promise.all(players.map(p => p.waitForSelector(".stage[data-mode=play]", { timeout: 20000 })));
    for (const p of players) await p.keyboard.down("KeyW");
    await p1.keyboard.down("Space");
    await watcher.waitForFunction(() => document.querySelector(".stage")?.dataset.watch === "live", null, { timeout: 20000 });
    await p1.waitForTimeout(4000);
    const [a, b, seen] = await Promise.all([p1.locator("#rivals").textContent(), p2.locator("#rivals").textContent(), watcher.locator("#watch-stats").textContent()]);
    await shoot(p1, "room"); await shoot(watcher, "watch");
    assert.match(a, /P2|Player 2/);
    assert.match(b, /P1|Player 1/);
    assert.match(seen, /km\/h/);
    assert.deepEqual(errors, []);
    console.log("room OK", { a, b, seen });
  } finally {
    for (const ctx of contexts) await ctx.close();
    globalThis.WebSocketPair = RealPair;
    globalThis.Response = RealResponse;
  }
}

try {
  const has = flag => process.argv.includes(flag);
  await (has("--covers") ? covers : has("--shots") ? action : has("--room") ? room : solo)();
} finally {
  await browser.close();
}
