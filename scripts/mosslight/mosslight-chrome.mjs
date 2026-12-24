// Optional browser check: plays Mosslight in headless Chrome and saves pictures.
//   node scripts/mosslight/mosslight-chrome.mjs <output folder>
// Needs Playwright. PLAYWRIGHT_PATH may name its folder, CHROME_PATH a browser.
// It draws in software (SwiftShader), so it proves correctness and counts work;
// it says nothing about the frame rate of a real graphics card.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const out = process.argv[2];
if (!out) throw new Error("Pass a folder for the pictures");
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const server = await createServer({ root: fileURLToPath(new URL("../../", import.meta.url)), logLevel: "error", server: { host: "127.0.0.1", port: 0, hmr: false } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/mosslight/stage.html?`;
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

const WIDE = [1280, 720], TALL = [420, 800], STAY = "[{x:0,y:0},null]", BOTH = "null";
const I = "stage=whispering-grove", II = "stage=clockwork-aqueduct", III = "stage=sky-sanctuary";
// name, size, query, steps of [play until, inputs], what must hold in the last frame
const shots = [
  ["ready-1-grove", WIDE, I + "&mode=local2p", "ready"],
  ["ready-2-aqueduct", WIDE, II + "&mode=local2p", "ready"],
  ["ready-3-sanctuary", WIDE, III + "&mode=local2p", "ready"],
  ["together", WIDE, I + "&mode=local2p", [["s.beat>=1&&s.gap<8", BOTH], ["s.gap<8&&i>80", BOTH]], r => assert.ok(r.split < .05, "one shared camera")],
  ["split", WIDE, I + "&mode=local2p", [["s.gap>16", STAY], [90, STAY]], r => assert.ok(r.split > .95, "two cameras")],
  ["merged", WIDE, I + "&mode=local2p", [["s.gap>16", STAY], [90, STAY], ["s.gap<7&&i>60", BOTH], [120, BOTH]], r => assert.ok(r.split < .05, "one camera again")],
  ["split-portrait", TALL, I + "&mode=local2p", [["s.gap>16", STAY], [90, STAY]], r => assert.ok(r.split > .95)],
  ["online-pip", WIDE, II + "&mode=online2p&slot=0", [["s.beat>=2", BOTH]], r => assert.ok(r.split < .05)],
  ["online-lumi", WIDE, II + "&mode=online2p&slot=1", [["s.beat>=2", BOTH]], r => assert.ok(r.split < .05)],
  ["mirrors", WIDE, II + "&mode=local2p", [["s.beat>=3", BOTH], [40, BOTH]]],
  ["guardian", WIDE, III + "&mode=local2p", [["s.phase==='outro'", BOTH], [150, BOTH]]],
  ["solo-low", WIDE, III + "&mode=solo&quality=low", [["s.beat>=2", BOTH]]],
  // Without its files the game must still run on the simple stand-ins.
  ["no-art", WIDE, I + "&mode=solo&bare", [["s.beat>=2", BOTH]], r => assert.equal(r.painted, false, "the art was blocked")],
];
let bad = 0;
try {
  for (const [name, [width, height], query, steps, check] of shots) {
    const page = await browser.newPage({ viewport: { width, height } }), errors = [];
    page.on("console", m => { if (["error", "warning"].includes(m.type()) && !(query.includes("bare") && /ERR_FAILED/.test(m.text()))) errors.push(m.text().slice(0, 300)); });
    page.on("pageerror", e => errors.push(String(e)));
    if (query.includes("bare")) await page.route(/\/mosslight\/props\.glb/, r => r.abort());
    try {
      await page.goto(base + query);
      await page.waitForFunction("window.qa?.ready || window.qa?.errors.length", null, { timeout: 120_000 });
      let r;
      if (steps === "ready") r = await page.evaluate("qa.ready_(1.5)");
      else for (const [until, drive] of steps) r = await page.evaluate(([u, d]) => qa.play(u, 20_000, (0, eval)("(" + d + ")")), [until, drive]);
      await page.screenshot({ path: join(out, name + ".png") });
      errors.push(...await page.evaluate("qa.errors"));
      assert.deepEqual(errors, []); check?.(r);
      const drawn = `${r.calls} calls, ${(r.triangles / 1e6).toFixed(2)} M triangles, ${r.textures} textures`;
      const t = steps === "ready" ? null : await page.evaluate("qa.end ? null : qa.budget(300)");
      console.log("ok  ", name.padEnd(18), drawn + (t ? `, script ${t.median.toFixed(1)} ms (p95 ${t.p95.toFixed(1)})` : ""));
    } catch (e) { bad++; console.log("FAIL", name, e.message, errors); }
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
if (bad) process.exitCode = 1;
