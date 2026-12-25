// Live pacing of Mosslight: buffer size, draw calls, GPU and frame times.
//   node scripts/mosslight/pace-chrome.mjs [name regex]
// Same environment as mosslight-chrome.mjs, always on the machine's GPU. Each
// row covers FRAMES (180) consecutive frames after a warm-up, in a 1280×674
// canvas with adaptive resolution, the frame limiter and vsync off.
// RUNS repeats every row. FIXED=1 holds full resolution instead of adapting.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const server = await createServer({ root: fileURLToPath(new URL("../../", import.meta.url)), logLevel: "error", server: { host: "127.0.0.1", port: 0, hmr: false } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/scripts/mosslight/stage.html?mode=local2p&stage=`;
const STAY = [{ x: 0, y: 0 }, null], APART = "s.gap>16", TOGETHER = "s.beat>=1&&s.gap<8&&i>80";
const rows = [
  ["grove-unified", "whispering-grove", [[TOGETHER, null]], [{}, {}]],
  ["grove-split", "whispering-grove", [[APART, STAY], [90, STAY]], [{}, {}]],
  ["aqueduct-unified", "clockwork-aqueduct", [["s.gap<8&&i>400", null]], [{}, {}]],
  ["aqueduct-split", "clockwork-aqueduct", [[1500, null], [APART, STAY], [65, STAY]], [{}, {}]],
  ["sanctuary-unified", "sky-sanctuary", [["s.gap<8&&i>300", null]], [{}, {}]],
  ["sanctuary-split", "sky-sanctuary", [[300, null], [APART, STAY], [65, STAY]], [{}, {}]],
].filter(r => !process.argv[2] || new RegExp(process.argv[2]).test(r[0]));
const args = ["--ignore-gpu-blocklist", "--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan", "--disable-vulkan-surface", "--disable-frame-rate-limit", "--disable-gpu-vsync"];
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chromium" }), args });
let bad = 0;
try {
  for (let run = 0; run < Number(process.env.RUNS ?? 1); run++) for (const [name, stage, steps, drive] of rows) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 674 } }), errors = [];
    page.on("console", m => { if (["error", "warning"].includes(m.type()) && !m.text().includes("GPU stall due to ReadPixels")) errors.push(m.text().slice(0, 300)); });
    page.on("pageerror", e => errors.push(String(e)));
    try {
      await page.goto(base + stage + (process.env.BARE ? "&bare" : ""));
      await page.waitForFunction("window.qa?.ready || window.qa?.errors.length", null, { timeout: 120_000 });
      for (const [until, hands] of steps) await page.evaluate(([u, d]) => { qa.play(u, 20_000, d); }, [until, hands]);
      const r = await page.evaluate(o => qa.live(o), { frames: Number(process.env.FRAMES ?? 180), warm: Number(process.env.WARM ?? 120), drive, adapt: !process.env.FIXED });
      errors.push(...await page.evaluate("qa.errors"));
      if (errors.length) throw new Error(errors.join("\n"));
      console.log(name.padEnd(18), JSON.stringify(r));
    } catch (e) { bad++; console.log("FAIL", name, e.message); }
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
if (bad) process.exitCode = 1;
