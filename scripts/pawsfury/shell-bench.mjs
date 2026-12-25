// Measure the built arcade page, with the shell's own HUD and adaptive resolution.
// Run `npm run build` first, then `node scripts/pawsfury/shell-bench.mjs [dist] [captures]`.
// Uses the same CHROMIUM, PAWS_FLAGS and FRAMES variables as pawsfury-chrome.mjs.
// CASES picks a comma-separated subset. UNCAPPED=0 keeps browser frame pacing.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname } from "node:path";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
const dist = process.argv[2] ?? "dist",
  output = process.argv[3],
  frames = Number(process.env.FRAMES ?? 600);
const cases = [
  ["tea-ready", "tea-pagoda", "coop"],
  ["ship-ready", "sky-galleon", "coop"],
  ["dojo-ready", "neon-dojo", "coop"],
  ["tea-coop", "tea-pagoda", "coop"],
  ["ship-coop", "sky-galleon", "coop"],
  ["dojo-coop", "neon-dojo", "coop"],
  ["tea-wave4", "tea-pagoda", "coop"],
  ["ship-wave4", "sky-galleon", "coop"],
  ["dojo-wave4", "neon-dojo", "coop"],
  ["tea-boss", "tea-pagoda", "coop"],
  ["ship-boss", "sky-galleon", "coop"],
  ["dojo-boss", "neon-dojo", "coop"],
  ["tea-versus", "tea-pagoda", "versus"],
  ["ship-versus", "sky-galleon", "versus"],
  ["dojo-versus", "neon-dojo", "versus"],
].filter(([name]) => !process.env.CASES || process.env.CASES.split(",").includes(name));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".wasm": "application/wasm" };
// Expose the match the page builds, so bots can hold both seats.
const expose = (js) => js.replace(/(\w+)\.createGame\((\{\.\.\..*?\}\})\)/, "(window.match=$1.createGame($2))");

/** Runs in the page before any script. Times every frame that draws. */
function probe() {
  localStorage.setItem("arcade.sound", "off");
  let gl, ext, draws = 0, last = 0;
  const queries = [];
  window.samples = [];
  window.recording = false;
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const found = get.apply(this, args);
    if (this.id === "world" && found && !gl) {
      gl = window.gl = found;
      ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    }
    return found;
  };
  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const draw = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...args) {
      draws++;
      return draw.apply(this, args);
    };
  }
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (callback) =>
    raf.call(window, (now) => {
      if (!window.recording || !gl) return callback(now);
      const query = ext && gl.createQuery(),
        before = draws,
        start = performance.now();
      if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      callback(now);
      if (query) gl.endQuery(ext.TIME_ELAPSED_EXT);
      const cpu = performance.now() - start;
      if (draws === before) return query && gl.deleteQuery(query);
      const sample = { frame: last ? now - last : 0, cpu, draws: draws - before, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
      last = now;
      window.samples.push(sample);
      if (query) queries.push([query, sample]);
      while (queries.length && gl.getQueryParameter(queries[0][0], gl.QUERY_RESULT_AVAILABLE)) {
        const [done, into] = queries.shift();
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) into.gpu = gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(done);
      }
    });
}
const at = (list, q) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))];
const ms = (list) => at(list, 0.5).toFixed(2) + " / " + at(list, 0.95).toFixed(2);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  // Full Chromium paces frames like a real window. The headless shell queues them in bursts.
  ...(process.env.CHROMIUM ? {} : { channel: "chromium" }),
  args: [
    "--ignore-gpu-blocklist", "--enable-gpu", "--enable-unsafe-swiftshader",
    ...(process.env.UNCAPPED === "0" ? [] : ["--disable-frame-rate-limit", "--disable-gpu-vsync"]),
    ...(process.env.PAWS_FLAGS?.split(" ") ?? []),
  ],
});
const errors = [];
try {
  for (const [name, stage, mode] of cases) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => errors.push(name + ": " + e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || /THREE\.|WebGL: INVALID|GL_INVALID/.test(m.text())) errors.push(name + ": " + m.text());
    });
    await page.route("**/*", (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.startsWith("/v1/")) return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      const file = dist + pathname;
      if (!existsSync(file)) return route.fulfill({ status: 404 });
      const contentType = types[extname(file)] ?? "application/octet-stream";
      return file.endsWith(".js") ? route.fulfill({ contentType, body: expose(readFileSync(file, "utf8")) }) : route.fulfill({ contentType, path: file });
    });
    await page.addInitScript(probe);
    await page.goto("http://localhost/pawsfury.html");
    await page.waitForSelector(".stage[data-mode=ready]");
    await page.waitForSelector("#local-2p");
    if (name === cases[0][0])
      console.log(browser.version(), await page.evaluate(() => gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)));
    for (const choice of [stage, mode]) await page.locator(`[data-choice="${choice}"]`).first().click();
    if (!name.endsWith("ready")) {
      await page.click("#local-2p");
      await page.waitForSelector(".stage[data-mode=play]");
      await page.evaluate((boss) => {
        const step = match.update,
          bots = () => step(1 / 60, match.botPolicy(0), match.botPolicy(1));
        match.update = bots;
        // Skip ahead without drawing. Three quarters of the way to a boss is a boss.
        for (let i = 0; i < 9000 && (boss ? match.inspect().wave < 5 : i < 175); i++) bots();
        if (boss && match.inspect().wave < 5) throw Error("No boss");
      }, name.endsWith("boss"));
    } else if (await page.evaluate(() => window.match.inspect().arena) !== stage) throw Error("Lobby did not switch to " + stage);
    // Let adaptive resolution settle, as it would a few seconds into a match.
    await page.waitForTimeout(Number(process.env.SETTLE ?? 3000));
    // Catch the six-enemy peak after shaders and adaptive resolution settle.
    if (name.endsWith("wave4")) await page.evaluate(() => {
      for (let i = 0; i < 9000 && match.inspect().wave < 4; i++) match.update();
      if (match.inspect().wave !== 4) throw Error("Missed fourth wave");
    });
    await page.evaluate(() => { samples.length = 0; recording = true; });
    await page.waitForFunction((n) => samples.length > n + 40, frames, { polling: 100 });
    const data = await page.evaluate((n) => { recording = false; return { list: samples.slice(30, 30 + n), error: gl.getError(), mode: document.querySelector(".stage").dataset.mode }; }, frames);
    if (data.error) errors.push(name + ": WebGL " + data.error);
    const list = data.list,
      pick = (key) => list.map((s) => s[key]).filter((v) => v !== undefined);
    const size = (q) => at(pick("width"), q) + "×" + at(pick("height"), q);
    console.log(
      name.padEnd(12), "buffer", size(0.5), size(0) === size(1) ? "" : `(${size(0)} to ${size(1)})`,
      "| draws", at(pick("draws"), 0.5) + " / " + at(pick("draws"), 1),
      "| gpu", pick("gpu").length ? ms(pick("gpu")) : "n/a", "| cpu", ms(pick("cpu")),
      "| frame", ms(pick("frame")), "mean", (pick("frame").reduce((a, b) => a + b, 0) / list.length).toFixed(2), "max", at(pick("frame"), 1).toFixed(1), "|", data.mode,
    );
    if (output) {
      mkdirSync(output, { recursive: true });
      await page.screenshot({ path: output + "/" + name + ".png" });
    }
    await context.close();
  }
  if (errors.length) throw Error(errors.join("\n"));
  console.log("No console, request or WebGL errors");
} finally {
  await browser.close();
}
