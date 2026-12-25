// Optional browser check: plays Mosslight in headless Chrome and saves pictures.
//   node scripts/mosslight/mosslight-chrome.mjs <output folder>
// Needs Playwright. PLAYWRIGHT_PATH may name its folder, CHROME_PATH a browser.
// SwiftShader by default. Set MOSS_GPU=1 for ANGLE Vulkan, FRAMES for the
// timed sample count, SHOTS for a name regex, SWEEP for ticks per bot sample.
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
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), ...(process.env.MOSS_GPU && { channel: "chromium" }), args: process.env.MOSS_GPU ? ["--ignore-gpu-blocklist", "--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan", "--disable-vulkan-surface"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

const WIDE = [1280, 720], TALL = [420, 800], STAY = "[{x:0,y:0},null]", BOTH = "null";
// Walks a sprite to a spot. The getters read its place again on every tick.
const go = (who, x, z, more = "") => `{get x(){return Math.max(-1,Math.min(1,(${x}-qa.game.inspect().${who}[0])*2))},get y(){return Math.max(-1,Math.min(1,(qa.game.inspect().${who}[2]-(${z}))*2))},${more}}`;
const pair = (a, b) => `[${go("pip", ...a)},${go("lumi", ...b)}]`, HOP = "action:true";
const apart = r => Math.hypot(r.pip[0] - r.lumi[0], r.pip[2] - r.lumi[2]);
const I = "stage=whispering-grove", II = "stage=clockwork-aqueduct", III = "stage=sky-sanctuary";
// name, size, query, steps of [play until, inputs], what must hold in the last frame
const STILL = "[{x:0,y:0},{x:0,y:0}]", LIFT = [["s.beat>=1", BOTH], [130, pair([0, -21], [1.9, -21])], ["s.springs>0||i>90", pair([0, -21], [0, -21, HOP])]];
const shots = [
  ["ready-1-grove", WIDE, I + "&mode=local2p", "ready"],
  ["ready-2-aqueduct", WIDE, II + "&mode=local2p", "ready"],
  ["ready-3-sanctuary", WIDE, III + "&mode=local2p", "ready"],
  ["together", WIDE, I + "&mode=local2p", [["s.beat>=1&&s.gap<8", BOTH], ["s.gap<8&&i>80", BOTH]], r => assert.ok(r.split < .05, "one shared camera")],
  ["split", WIDE, I + "&mode=local2p", [["s.gap>16", STAY], [90, STAY]], r => assert.ok(r.split > .95, "two cameras")],
  ["split-aqueduct", WIDE, II + "&mode=local2p", [[1500, BOTH], ["s.gap>16", STAY], [65, STAY]], r => assert.ok(r.split > .95)],
  ["split-sanctuary", WIDE, III + "&mode=local2p", [[300, BOTH], ["s.gap>16", STAY], [65, STAY]], r => assert.ok(r.split > .95)],
  ["merged", WIDE, I + "&mode=local2p", [["s.gap>16", STAY], [90, STAY], ["s.gap<7&&i>60", BOTH], [120, BOTH]], r => assert.ok(r.split < .05, "one camera again")],
  ["split-portrait", TALL, I + "&mode=local2p", [["s.gap>16", STAY], [90, STAY]], r => assert.ok(r.split > .95)],
  // The raised drawbridge seen from the court, then on its way down.
  ["bridge-raised", WIDE, I + "&mode=local2p", [["s.beat>=1", BOTH], [130, pair([-1.6, -22.6], [1.6, -22.6])]], r => assert.equal(r.beat, 1)],
  ["bridge-falling", WIDE, I + "&mode=local2p", [["s.beat>=2", BOTH], [34, STILL]], r => assert.equal(r.beat, 2)],
  // Both sprites want the same spot, and stand side by side.
  ["side-by-side", WIDE, I + "&mode=local2p", [["s.beat>=1", BOTH], [150, pair([0, -18], [0, -18])]], r => assert.ok(apart(r) > .95, "bodies apart: " + apart(r))],
  ["spring", WIDE, I + "&mode=local2p", [...LIFT, [9, pair([0, -21], [0, -21, HOP])]], r => assert.equal(r.springs, 1)],
  ["relic-found", WIDE, I + "&mode=local2p", [...LIFT, ["s.relics>0||i>90", pair([0, -21], [0, -21, HOP])], [6, pair([0, -21], [0, -21, HOP])]], r => assert.equal(r.relics, 1)],
  ["guide", WIDE, I + "&mode=local2p", [["s.beat>=1", BOTH], [170, pair([-4.6, -20], [0, -16])]], r => assert.equal(r.call, 2, "Lumi is called")],
  ["split-guide", WIDE, II + "&mode=local2p", [["s.gap>16.4", pair([6.4, -1.7, "alt:true"], [-8, 7.5])], [100, pair([6.4, -1.7, "alt:true"], [-8, 7.5])]], r => { assert.equal(r.call, 2); assert.ok(r.split > .95, "two cameras " + r.split); }],
  ["online-guide", WIDE, II + "&mode=online2p&slot=1", [[170, pair([6.4, -1.7, "alt:true"], [0, 3])]], r => assert.equal(r.call, 2)],
  ["together-aqueduct", WIDE, II + "&mode=local2p", [["s.beat>=1", BOTH], ["s.gap<8&&i>40", BOTH]], r => assert.ok(r.split < .05)],
  ["together-sanctuary", WIDE, III + "&mode=local2p", [[150, BOTH]], r => assert.ok(r.split < .05)],
  ["online-away", WIDE, I + "&mode=online2p&slot=1", [["s.gap>16", STAY], [90, STAY]], r => assert.equal(r.split, 0)],
  ["online-pip", WIDE, II + "&mode=online2p&slot=0", [["s.beat>=2", BOTH]], r => assert.ok(r.split < .05)],
  ["online-lumi", WIDE, II + "&mode=online2p&slot=1", [["s.beat>=2", BOTH]], r => assert.ok(r.split < .05)],
  ["mirrors", WIDE, II + "&mode=local2p", [["s.beat>=3", BOTH], [40, BOTH]]],
  ["guardian", WIDE, III + "&mode=local2p", [["s.phase===1", BOTH], [150, BOTH]], r => assert.equal(r.phase, 1)],
  ["solo-low", WIDE, III + "&mode=solo&quality=low", [["s.beat>=2", BOTH]]],
  // Without its files the game must still run on the simple stand-ins.
  ["no-art", WIDE, I + "&mode=solo&bare", [["s.beat>=2", BOTH]], r => assert.equal(r.painted, false, "the art was blocked")],
];
function checkBudget(frame) {
  const split = frame.split > .001;
  assert.ok(frame.calls <= (split ? 38 : 29) && frame.triangles < (split ? 350000 : 200000),
    "Render budget exceeded " + JSON.stringify(frame));
}
let bad = 0;
try {
  for (const [name, [width, height], query, steps, check] of shots) {
    if (process.env.SHOTS && !new RegExp(process.env.SHOTS).test(name)) continue;
    const page = await browser.newPage({ viewport: { width, height } }), errors = [];
    // ANGLE reports readback stalls for screenshots and PMREM setup as
    // performance warnings. Keep them visible, separate from WebGL errors.
    page.on("console", m => {
      if (m.type() === "warning" && m.text().includes("GPU stall due to ReadPixels")) { console.warn(name, m.text()); return; }
      if (["error", "warning"].includes(m.type()) && !(query.includes("bare") && /ERR_FAILED/.test(m.text()))) errors.push(m.text().slice(0, 300)); });
    page.on("pageerror", e => errors.push(String(e)));
    if (query.includes("bare")) await page.route(/\/mosslight\/props\.glb/, r => r.abort());
    try {
      await page.goto(base + query);
      await page.waitForFunction("window.qa?.ready || window.qa?.errors.length", null, { timeout: 120_000 });
      if (name === "ready-1-grove") {
        await page.mouse.click(8, 8);
        const audio = await page.evaluate(async () => (await import("/scripts/mosslight/inputs.js")).audioLifecycle());
        assert.deepEqual(audio, ["running", "suspended", "running", "suspended", "closed"]);
        const result = await page.evaluate(async () => (await import("/scripts/mosslight/inputs.js")).inputs());
        assert.deepEqual(result, {
          keyboard: [[0, 1, true, false], [-1, 0, false, true]],
          gamepads: [[1, 0, true, false], [0, -1, false, true]],
          triggers: [[1, 0, false, true], [0, -1, true, false]],
          touch: [1, 1, true, true],
        });
      }
      if (process.env.PROFILE) await page.evaluate(() => {
        const renderer = qa.stage.renderer, draw = renderer.renderBufferDirect;
        qa.profile = [];
        renderer.renderBufferDirect = function(camera, scene, geometry, material, object, group) {
          const { triangles, calls } = renderer.info.render;
          draw.apply(this, arguments);
          if (renderer.info.render.calls > calls) qa.profile.push([object.name || material.type + Object.keys(material.uniforms || {}).slice(-2).join(","), renderer.info.render.triangles - triangles]);
        };
      });
      if (process.env.SWEEP && name.startsWith("ready-")) {
        const samples = await page.evaluate(interval => {
          qa.samples = [];
          const result = qa.play("s.phase===1", 20000, null, interval);
          if (result.phase !== 1) throw Error("Bots did not reach chapter outro");
          return qa.samples;
        }, Number(process.env.SWEEP));
        console.log("sweep", name, JSON.stringify(samples));
        samples.forEach(checkBudget);
        assert.deepEqual([...errors, ...await page.evaluate("qa.errors")], []);
        await page.close();
        continue;
      }
      let r;
      if (steps === "ready") r = await page.evaluate("qa.ready_(1.5)");
      else for (const [until, drive] of steps) r = await page.evaluate(([u, d]) => qa.play(u, 20_000, (0, eval)("(" + d + ")")), [until, drive]);
      if (process.env.PROFILE) console.log(await page.evaluate("JSON.stringify(qa.profile)"));
      if (name === "online-away") {
        const pointer = await page.evaluate(() => {
          const mate = document.querySelector("[data-mosslight]").shadowRoot.querySelector("#mate");
          return [mate.classList.contains("on"), mate.dataset.hero, mate.style.transform.includes("NaN")];
        });
        assert.deepEqual(pointer, [true, "0", false]);
      }
      await page.waitForTimeout(700); // let the words and the relic lanterns finish fading
      await page.screenshot({ path: join(out, name + ".png") });
      if (steps !== "ready") {
        // Once the story line has settled, a still frame must leave the page alone.
        const writes = await page.evaluate(() => {
          const quiet = () => qa.game.render(1 / 60, "play", 0), root = document.querySelector("[data-mosslight]");
          for (let i = 0; i < 900; i++) quiet();
          const seen = new MutationObserver(() => {}), all = { subtree: true, childList: true, attributes: true, characterData: true };
          seen.observe(root.shadowRoot, all); seen.observe(root, all);
          for (let i = 0; i < 120; i++) quiet();
          return seen.takeRecords().length;
        });
        assert.equal(writes, 0, "page writes in a steady view");
      }
      const { samples, ...timing } = await page.evaluate(([n, batch]) => qa.measure(n, batch), [Number(process.env.FRAMES ?? 6), Number(process.env.BATCH ?? 0)]);
      errors.push(...await page.evaluate("qa.errors"));
      assert.deepEqual(errors, []); check?.(r);
      checkBudget(r); samples.forEach(checkBudget);
      if (name.startsWith("split")) assert.equal(r.programs, r.warmed, "new shader programs after ready");
      const drawn = `${r.calls} calls, ${r.triangles} triangles, ${r.textures} textures`;
      const t = steps === "ready" ? null : await page.evaluate("qa.end ? null : qa.budget(300)");
      console.log("ok  ", name.padEnd(18), drawn, timing, (t ? `, script ${t.median.toFixed(1)} ms (p95 ${t.p95.toFixed(1)})` : ""));
    } catch (e) { bad++; console.log("FAIL", name, e.message, errors); }
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
if (bad) process.exitCode = 1;
