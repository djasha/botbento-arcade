#!/usr/bin/env node
// The Lookbook in the real Arcade shell: mouse, keyboard, touch and controller, saved
// progress across a reload, blocked storage, and the badge clear of the shell's own controls.
//   node scripts/starlight/lookbook.mjs [--out /tmp/lookbook] [--show]
// --show also plays one whole show in real time (about four minutes) and checks it is recorded.
// Uses the same PLAYWRIGHT_PATH and CHROME_ARGS as starlight-chrome.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), argv = process.argv.slice(2), KEY = "botbento.arcade.starlight.collection.v1";
const out = resolve(argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : join(root, "node_modules/.cache/starlight-lookbook"));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ["scripts/lantern.mjs"], { cwd: root }); // The shell imports this bundle, as in "npm run dev".
const server = await createServer({ root, logLevel: "error", server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } }); await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}/?game=starlight`;
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? "chromium", args: (process.env.CHROME_ARGS ?? "--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist").split(" ") });
const problems = [], done = (name) => console.log("ok", name);
const RICH = { v: 1, shows: 5, stars: 19, best: { "grand-atelier": 4, "shibuya-prism": 5, "riviera-terrace": 3 }, off: [] };

async function open({ view = { width: 1440, height: 900 }, touch = false, data = null, setup = null } = {}) {
  const context = await browser.newContext({ viewport: view, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 }), page = await context.newPage();
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/vite|websocket|Failed to load resource/i.test(m.text())) problems.push(m.text().slice(0, 400)); });
  page.on("pageerror", (e) => problems.push(String(e.stack ?? e).slice(0, 400)));
  if (setup) await page.addInitScript(setup);
  if (data) await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(data)]);
  await page.goto(url); await page.waitForSelector('.stage[data-mode="ready"]', { timeout: 60000 }); await page.waitForSelector(".slb-badge", { state: "visible" }); await page.waitForTimeout(500);
  return { context, page, shot: async (name) => writeFileSync(join(out, name + ".png"), await page.screenshot()), mode: () => page.evaluate(() => document.querySelector(".stage").dataset.mode), isOpen: () => page.evaluate(() => !!document.querySelector(".slb").open), stored: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY) };
}
/** The badge may not cover, or be covered by, any other control on screen. */
const clear = (page) => page.evaluate(() => {
  const badge = document.querySelector(".slb-badge"), a = badge.getBoundingClientRect();
  if (a.height < 44 || a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight) return "badge off screen or too small " + JSON.stringify(a);
  if (!badge.contains(document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2))) return "badge is covered";
  for (const el of document.querySelectorAll(".hudtop a,.hudtop button,#overlay button,#overlay a,#overlay h1,#overlay h2,#overlay p,#overlay strong")) { const b = el.getBoundingClientRect(); if (b.width && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top) return "badge overlaps " + (el.id || el.textContent.trim().slice(0, 30)); }
  return "";
});

{ // Mouse, on a first visit and with a collection.
  const first = await open(); assert.equal(await clear(first.page), ""); await first.shot("ready-new"); await first.page.click(".slb-badge"); await first.shot("lookbook-new"); assert.equal(await first.page.locator(".slb [role=switch]").count(), 0); await first.context.close();
  const { page, context, shot, isOpen, stored, mode } = await open({ data: RICH });
  assert.equal(await clear(page), ""); await shot("ready"); await page.click(".slb-badge"); assert.ok(await isOpen()); await page.waitForTimeout(200); await shot("lookbook");
  assert.equal(await page.locator(".slb [role=switch]").count(), 3); assert.match(await page.locator(".slb .total").innerText(), /19 stars from 5 shows/);
  await page.click('.slb [data-id="cape"]'); assert.deepEqual((await stored()).off, ["cape"]);
  await page.mouse.click(5, 450); assert.equal(await isOpen(), false, "a click outside closes it"); assert.equal(await mode(), "ready");
  await page.reload(); await page.waitForSelector(".slb-badge", { state: "visible", timeout: 60000 }); assert.deepEqual((await stored()).off, ["cape"], "the choice survives a reload"); await context.close(); done("mouse, reload");
}
{ // Keyboard only.
  const { page, context, isOpen, mode, stored } = await open({ data: RICH }); await page.focus(".slb-badge"); await page.keyboard.press("Enter"); assert.ok(await isOpen()); assert.equal(await mode(), "ready", "Enter opens the Lookbook, not a run");
  await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => document.activeElement.dataset.id), "sheen"); await page.keyboard.press("Space"); assert.deepEqual((await stored()).off, ["sheen"]); assert.equal(await page.evaluate(() => document.activeElement.dataset.id), "sheen", "focus stays on the switch"); assert.equal(await mode(), "ready");
  await page.keyboard.press("Escape"); assert.equal(await isOpen(), false); assert.equal(await mode(), "ready"); assert.ok(await page.evaluate(() => document.activeElement.classList.contains("slb-badge")), "focus returns to the badge");
  await page.keyboard.press("Space"); assert.ok(await isOpen()); await page.keyboard.press("Escape"); await context.close(); done("keyboard");
}
for (const [name, view] of [["portrait", { width: 390, height: 844 }], ["small", { width: 360, height: 640 }], ["landscape", { width: 844, height: 390 }]]) { // Touch.
  const { page, context, shot, isOpen, stored, mode } = await open({ view, touch: true, data: RICH }); await shot("ready-" + name); assert.equal(await clear(page), "", name);
  await page.tap(".slb-badge"); assert.ok(await isOpen()); await page.waitForTimeout(200); await shot("lookbook-" + name);
  assert.ok(await page.evaluate(() => { const d = document.querySelector(".slb"); return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll("button")].every((b) => b.getBoundingClientRect().height >= 44); }), name + ": fits, with full-size targets");
  await page.locator('.slb [data-id="tiara"]').tap(); assert.deepEqual((await stored()).off, ["tiara"]); await page.locator(".slb .shut").tap(); assert.equal(await isOpen(), false); assert.equal(await mode(), "ready"); await context.close(); done("touch " + name);
}
{ // A controller, driven through the Arcade's own pad menu.
  const { page, context, isOpen, mode, stored } = await open({ data: RICH, setup: () => {
    const pad = { id: "Xbox Wireless Controller", index: 0, connected: true, mapping: "standard", timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    navigator.getGamepads = () => [pad, null, null, null];
    window.padPress = async (i) => { const set = (on) => { pad.timestamp++; pad.buttons[i] = { pressed: on, touched: on, value: +on }; }; set(true); await new Promise((r) => setTimeout(r, 90)); set(false); await new Promise((r) => setTimeout(r, 90)); };
  } });
  await page.evaluate(() => window.dispatchEvent(new Event("gamepadconnected"))); const press = (i) => page.evaluate((k) => window.padPress(k), i), at = () => page.evaluate(() => document.activeElement.className + (document.activeElement.dataset.id ?? ""));
  await page.waitForTimeout(300); for (let i = 0; i < 14 && !(await at()).includes("slb-badge"); i++) await press(i % 3 === 2 ? 15 : 12); assert.match(await at(), /slb-badge/, "the pad menu reaches the badge");
  await press(0); assert.ok(await isOpen()); assert.equal(await mode(), "ready", "A opens the Lookbook, not a run"); for (let i = 0; i < 6 && !(await at()).includes("sheen"); i++) await press(13); assert.match(await at(), /sheen/); await press(0); assert.deepEqual((await stored()).off, ["sheen"]);
  await press(1); assert.equal(await isOpen(), false, "B closes it"); assert.equal(await mode(), "ready"); await context.close(); done("controller");
}
{ // Storage that throws: the game still opens and says so.
  const { page, context } = await open({ setup: () => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); } }); await page.click(".slb-badge"); assert.match(await page.locator(".slb .note").innerText(), /not saving/); await context.close(); done("blocked storage");
}
{ // A run hides the badge and closes an open Lookbook.
  const { page, context, isOpen, mode, shot, stored } = await open({ data: { ...RICH, stars: 8, shows: 3 } }); await page.click(".slb-badge"); await page.evaluate(() => document.querySelector("#start").click()); await page.waitForTimeout(300); assert.equal(await mode(), "play"); assert.equal(await isOpen(), false); assert.equal(await page.locator(".slb-badge").isVisible(), false); done("run");
  if (argv.includes("--show")) {
    await page.waitForSelector('.stage[data-mode="ended"]', { timeout: 420000 }); await page.waitForTimeout(700); await shot("ended"); assert.equal(await clear(page), ""); const saved = await stored(); assert.equal(saved.shows, 4); assert.ok(saved.stars > 8); await page.click(".slb-badge"); await page.waitForTimeout(200); await shot("lookbook-ended"); done("whole show " + JSON.stringify(saved));
    await page.keyboard.press("Escape"); for (const [name, view] of [["portrait", { width: 390, height: 844 }], ["landscape", { width: 844, height: 390 }]]) { await page.setViewportSize(view); await page.waitForTimeout(500); await shot("ended-" + name); assert.equal(await clear(page), "", "ended " + name); }
  }
  await context.close();
}
await browser.close(); await server.close();
assert.deepEqual(problems, [], "no console, page or WebGL errors"); console.log("no console, page or WebGL errors; screenshots in " + out);
