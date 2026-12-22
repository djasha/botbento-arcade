// Optional local QA for Wreckforge. Needs Playwright and an installed Chrome.
// Start `npx vite --port 5292` (for --room, with VITE_ARCADE_SERVICE=https://arcade.botbento.com
// so the page offers rooms; this script answers that host itself and nothing leaves the machine), then pass any of --covers --shots --fps --smoke --room --offline.
// PLAYWRIGHT_PATH points at Playwright, QA_SHOT_DIR receives screenshots, PORT is the Vite port.
import assert from "node:assert/strict";
import fs from "node:fs";
import { Match } from "../worker/match.js";
import { watchKey } from "../src/watch-key.js";

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const base = `http://127.0.0.1:${process.env.PORT || 5292}`, shots = process.env.QA_SHOT_DIR, asked = (flag) => process.argv.includes("--" + flag);
if (shots) fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
console.log("Chrome", browser.version());

const watchErrors = (page, name = "page") => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) errors.push(`${name}: ${m.text()} ${m.location().url}`); });
  page.on("requestfailed", (r) => errors.push(`${name}: failed ${r.url()}`));
  return errors;
};
// Stands in for the live service, and for the favicon the bare harness pages do not declare.
const isolate = async (context) => {
  await context.route(/^https:\/\/arcade\.botbento\.com\//, (r) => r.fulfill({ json: { scores: [] }, headers: { "access-control-allow-origin": "*" } }));
  await context.route("**/favicon.ico", (r) => r.fulfill({ status: 204 }));
};
const save = (file, data) => fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
const open = async (path, viewport, extra = {}) => {
  const context = await browser.newContext({ viewport, ...extra });
  await isolate(context);
  const page = await context.newPage(), errors = watchErrors(page);
  await page.goto(base + path);
  return { page, errors, close: () => context.close() };
};
const ready = (page) => page.waitForFunction(() => window.capture?.ready || window.capture?.errors?.length || window.assetView?.ready, null, { timeout: 60000 });
// Drives the shipped bot policy to a tick inside the capture harness.
const seek = (page, tick, skill = .95) => page.evaluate(async ({ tick, skill }) => {
  const { botPolicy } = await import("/src/games/wreckforge/sim.js"), c = window.capture;
  window.at ??= 0;
  let last = window.wasAlt ?? false;
  while (window.at < tick) { const b = botPolicy(c.state, skill); c.advance(1, { ...b, altPressed: b.alt && !last }); last = b.alt; window.at++; }
  window.wasAlt = last;
  return c.status;
}, { tick, skill });

async function covers() {
  for (const model of [false, true]) {
    const { page, errors, close } = await open(model ? "/scripts/studio.html?game=wreckforge" : "/scripts/capture.html?game=wreckforge&time=9", model ? { width: 530, height: 375 } : { width: 2176, height: 1360 }, { deviceScaleFactor: model ? 2 : 1 });
    await ready(page);
    if (model) await page.evaluate(() => window.assetView.angle(6.4, 3.5, -9.6));
    assert.deepEqual(await page.locator("canvas").evaluate((c) => [c.width, c.height]), model ? [1060, 750] : [2176, 1360]);
    const file = `public/covers/wreckforge${model ? "-model" : ""}.webp`;
    let quality = .93;
    do save(file, await page.evaluate((q) => window.capture?.image("image/webp", q) || window.assetView.image(), quality)); while (!model && fs.statSync(file).size > 445000 && (quality -= .03) > .5);
    console.log(file, fs.statSync(file).size, "bytes", model ? "" : "quality " + quality.toFixed(2));
    assert.deepEqual(errors, []);
    await close();
  }
}

async function actionShots() {
  assert(shots, "Set QA_SHOT_DIR");
  const list = (process.env.QA_TICKS || "300:mid-explosion,345:tower-collapse,900:turbo-ram-breach").split(",").map((s) => s.split(":"));
  const { page, errors, close } = await open("/scripts/capture.html?game=wreckforge", { width: 1600, height: 1000 });
  await ready(page);
  for (const [tick, name] of list) {
    const status = await seek(page, +tick);
    save(`${shots}/wreckforge-${name}.png`, await page.evaluate(() => window.capture.image("image/png")));
    console.log(name, "tick", tick, JSON.stringify(status));
  }
  assert.deepEqual(await page.evaluate(() => window.capture.errors), []);
  assert.deepEqual(errors, []);
  await close();
}

// Real play through the shipped page, driven by real key events.
async function fps() {
  const { page, errors, close } = await open("/wreckforge.html", { width: 1920, height: 1080 });
  await page.waitForSelector(".stage[data-mode=ready]", { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.click("#start");
  await page.waitForSelector(".stage[data-mode=play]");
  const canvas = await page.locator("#world").evaluate((c) => [c.width, c.height]);
  const gpu = await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), d = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(d.UNMASKED_RENDERER_WEBGL); });
  await page.evaluate(() => { window.frames = []; let last = performance.now(); const f = (t) => { window.frames.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await page.keyboard.down("Space");
  for (let i = 0; i < 10; i++) {
    const key = i % 2 ? "KeyA" : "KeyD";
    await page.keyboard.down(key); await page.waitForTimeout(700); await page.keyboard.up(key);
    if (i % 3 === 1) await page.keyboard.press("ShiftLeft", { delay: 80 });
    await page.waitForTimeout(1700);
  }
  await page.keyboard.up("Space");
  const list = (await page.evaluate(() => window.frames)).slice(5).sort((a, b) => a - b), mean = list.reduce((a, b) => a + b) / list.length, at = (q) => list[Math.floor(list.length * q)];
  console.log("fps", { gpu, canvas, frames: list.length, mean: +(1000 / mean).toFixed(1), median: +(1000 / at(.5)).toFixed(1), p99ms: +at(.99).toFixed(1), worstMs: +list.at(-1).toFixed(1), over20ms: list.filter((t) => t > 20).length, score: await page.textContent("#score") });
  if (shots) await page.screenshot({ path: `${shots}/wreckforge-live.png` });
  assert.deepEqual(errors, []);
  assert.ok(1000 / mean > 55, "expected a smooth 60 fps");
  await close();
}

async function smoke() {
  for (const [name, viewport, touch] of [["keyboard", { width: 1280, height: 800 }, false], ["touch", { width: 390, height: 844 }, true]]) {
    const { page, errors, close } = await open("/wreckforge.html", viewport, { isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
    await page.waitForSelector(".stage[data-mode=ready]", { timeout: 60000 });
    if (shots) await page.screenshot({ path: `${shots}/wreckforge-${name}-ready.png` });
    await (touch ? page.tap("#start") : page.click("#start"));
    await page.waitForSelector(".stage[data-mode=play]");
    if (touch) {
      const session = await page.context().newCDPSession(page), centre = async (s) => { const b = await page.locator(s).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const fire = { ...await centre('[data-input="action"]'), id: 1 }, right = { ...await centre('[data-input="right"]'), id: 2 }, ram = { ...await centre('[data-input="alt"]'), id: 3 };
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [fire] });
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [fire, right] });
      await page.waitForTimeout(3200);
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [fire, right, ram] });
      await page.waitForTimeout(300);
    } else {
      await page.keyboard.down("Space"); await page.keyboard.down("ArrowRight"); await page.waitForTimeout(3200);
      await page.keyboard.down("ShiftLeft"); await page.waitForTimeout(300);
    }
    const [score, ram] = [await page.textContent("#score"), await page.textContent("#secondary")];
    if (shots) await page.screenshot({ path: `${shots}/wreckforge-${name}.png` });
    assert.ok(+score.replace(/\D/g, "") > 0, name + " fire scores, got " + score);
    assert.equal(ram, "RAM", name + " ram engages");
    assert.deepEqual(errors, []);
    console.log("smoke", name, "OK", { score, ram });
    await close();
  }
}

// Two players and a viewer in one live room, bridged into the real worker/match.js.
async function room() {
  const sockets = [], RealResponse = globalThis.Response, RealPair = globalThis.WebSocketPair, contexts = [], errors = [];
  let active = null;
  class Bridge {
    constructor(ws) { this.ws = ws; this.readyState = 1; this.state = null; }
    send(s) { if (this.readyState === 1) this.ws.send(s); }
    close(code = 1000, reason = "") { this.readyState = 3; try { this.ws.close({ code, reason }); } catch { /* already closed */ } }
    serializeAttachment(s) { this.state = structuredClone(s); }
    deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
  }
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Bridge(active); } };
  globalThis.Response = class extends RealResponse { constructor(body, init) { if (init?.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; } else super(body, init); } };
  const match = new Match({ acceptWebSocket: (s) => sockets.push(s), getWebSockets: () => sockets, storage: { async setAlarm() {} } });
  const token = "b7c1d2e3f405162738495a6b7c8d9e0f", key = await watchKey(token);
  const tab = async (name, hash) => {
    const context = await browser.newContext({ viewport: { width: 960, height: 600 } }); contexts.push(context); await isolate(context);
    await context.routeWebSocket(/^wss:\/\/arcade\.botbento\.com\/v1\//, async (ws) => {
      active = ws;
      const { webSocket } = new URL(ws.url()).pathname.startsWith("/v1/watch/") ? await match.watch("wreckforge", "standard") : await match.join("wreckforge", "standard");
      if (!webSocket) return ws.close({ code: 1008, reason: "Rejected" });
      ws.onMessage((m) => { if (typeof m === "string") match.receive(webSocket, m); });
      ws.onClose(() => { webSocket.readyState = 3; match.roster(); });
    });
    const page = await context.newPage(); errors.push(watchErrors(page, name));
    await page.goto(`${base}/wreckforge.html#${hash}`);
    return page;
  };
  try {
    const join = async (name) => { const p = await tab(name, "race=" + token); await p.waitForSelector(".stage[data-mode=ready]", { timeout: 60000 }); await p.click("#start"); await p.waitForSelector("#room-status", { timeout: 10000 }); return p; };
    const p1 = await join("p1"), p2 = await join("p2"), viewer = await tab("viewer", "watch=" + key);
    await viewer.waitForSelector("#watch-badge", { timeout: 60000 });
    await p1.waitForSelector("#start-race:not([hidden])"); await p1.click("#start-race");
    await Promise.all([p1, p2].map((p) => p.waitForSelector(".stage[data-mode=play]", { timeout: 20000 })));
    await p1.keyboard.down("Space"); await p1.keyboard.down("KeyD"); await p2.keyboard.down("KeyA"); await p2.keyboard.down("Space");
    await viewer.waitForFunction(() => document.querySelector(".stage")?.dataset.watch === "live" && !document.querySelector("#watch-stats")?.hidden, null, { timeout: 20000 });
    await p1.waitForTimeout(4500);
    await viewer.waitForFunction(() => /[1-9]/.test(document.querySelector("#watch-stats b")?.textContent ?? ""), null, { timeout: 20000 });
    const text = (p, s) => p.locator(s).first().textContent(), out = { p1: await text(p1, "#score"), p2: await text(p2, "#score"), rivals1: await text(p1, "#rivals"), rivals2: await text(p2, "#rivals"), watching: await text(viewer, "#watch-players"), watchScore: await text(viewer, "#watch-stats b") };
    if (shots) await Promise.all([p1.screenshot({ path: `${shots}/wreckforge-room-p1.png` }), viewer.screenshot({ path: `${shots}/wreckforge-room-viewer.png` })]);
    const digits = (s) => +s.replace(/\D/g, "");
    assert.ok(digits(out.p1) > 0 && digits(out.p2) > 0 && digits(out.watchScore) > 0, JSON.stringify(out));
    assert.ok(out.rivals1.trim() && out.rivals2.trim());
    assert.deepEqual(errors.flat(), []);
    console.log("room OK", out);
  } finally {
    for (const c of contexts) await c.close();
    globalThis.WebSocketPair = RealPair; globalThis.Response = RealResponse;
  }
}

// The downloadable single file must run with every network request refused.
async function offline() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await context.newPage(), errors = watchErrors(page);
  const html = fs.readFileSync("public/offline/wreckforge.html");
  await page.route("**/*", (r) => r.request().url() === "https://offline.test/" ? r.fulfill({ contentType: "text/html", body: html }) : r.abort());
  await page.goto("https://offline.test/");
  await page.waitForSelector(".stage[data-mode=ready]", { timeout: 60000 });
  if (shots) await page.screenshot({ path: `${shots}/wreckforge-offline-ready.png` });
  await page.click("#start"); await page.waitForSelector(".stage[data-mode=play]");
  await page.keyboard.down("Space"); await page.keyboard.down("KeyD"); await page.waitForTimeout(4000);
  if (shots) await page.screenshot({ path: `${shots}/wreckforge-offline.png` });
  assert.ok(+(await page.textContent("#score")).replace(/\D/g, "") > 0);
  assert.deepEqual(errors, []);
  console.log("offline OK", html.length, "bytes");
  await context.close();
}

try {
  const jobs = { covers, shots: actionShots, smoke, room, offline, fps };
  const chosen = Object.keys(jobs).filter(asked);
  for (const name of chosen.length ? chosen : ["smoke"]) await jobs[name]();
} finally {
  await browser.close();
}
