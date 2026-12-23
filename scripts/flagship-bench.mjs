// Run after npm run build. Set PLAYWRIGHT_PATH to the Playwright module if
// installed outside this checkout. QA_SHOT_DIR optionally saves the final frames.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { serveSite } from "../worker/site.js";

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const games = new Set(["ironveil", "ironroad", "wreckforge", "apexgt", "blockzero"]);
const browser = await chromium.launch({ channel: "chromium", args: [
  "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=gl", "--disable-frame-rate-limit", "--disable-gpu-vsync",
] });
const cache = new Map();

// Instrument the built shell in memory, including the unmodified baseline.
// Validate the four marks on every run in case minification changes.
function instrument(js) {
  return js.replace(/await (\w+)\.prepare\?\.\(\)/, '(performance.mark("prep"),await $1.prepare?.(),performance.mark("prepared"))')
    .replace(/(\w+)\.createGame\((\{\.\.\..*?\}\})\)(?=\}function)/, '(performance.mark("make"),$1.createGame($2))')
    .replace(/(performance.mark\("make"\),\w+.createGame\(.*?\)\))(?=\}function)/, '$1;performance.mark("made")');
}

const server = createServer(async (req, res) => {
  const response = await serveSite(new Request("http://localhost" + req.url), games, async url => {
    const file = "dist/" + new URL(url).pathname.split("botbento-arcade/")[1];
    let body;
    try { body = readFileSync(file); } catch { return new Response(null, { status: 404 }); }
    if (file.endsWith(".js")) body = instrument(body.toString());
    return new Response(body, { headers: { "content-type": file.endsWith(".html") ? "text/html" : "application/octet-stream" } });
  });
  let body = Buffer.from(await response.arrayBuffer());
  const headers = Object.fromEntries(response.headers);
  if (/\.(html|js|css|json)$/.test(req.url.split("?")[0])) {
    if (!cache.has(req.url)) cache.set(req.url, gzipSync(body));
    body = cache.get(req.url);
    headers["content-encoding"] = "gzip";
  }
  res.writeHead(response.status, { ...headers, "content-length": body.length });
  res.end(body);
});

async function run(id, rate) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), errors = [];
  page.on("console", m => {
    if (m.type() === "error" || /webgl|shader|three|built-in surfaces/i.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", e => errors.push(String(e)));
  page.on("response", r => { if (r.status() >= 400) errors.push(r.url()); });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (rate) await cdp.send("Network.emulateNetworkConditions", {
    offline: false, latency: 20, downloadThroughput: rate * 125000, uploadThroughput: rate * 125000,
  });
  await page.addInitScript(() => {
    window.long = [];
    new PerformanceObserver(b => window.long.push(...b.getEntries().map(e => [e.startTime, e.duration])))
      .observe({ type: "longtask", buffered: true });
    new MutationObserver((_, observer) => {
      if (!document.querySelector(".stage[data-mode=ready]")) return;
      observer.disconnect();
      requestAnimationFrame(() => { window.ready = performance.now(); });
    }).observe(document, { attributes: true, subtree: true });
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/" + id + ".html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const measure = initial => page.evaluate(early => {
    const resources = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")]
      .filter(r => r.name.startsWith("http") && (!early || r.responseEnd <= window.ready));
    return [resources.reduce((sum, r) => sum + r.transferSize, 0), resources.length];
  }, initial);
  const initial = await measure(true);
  await page.click("#start");
  await page.keyboard.down("KeyW");
  await page.keyboard.down("Space");
  const data = await page.evaluate(async () => {
    const times = [];
    let prev;
    await new Promise(done => requestAnimationFrame(function tick() {
      const now = performance.now();
      if (prev) times.push(now - prev);
      prev = now;
      if (times.length < 420 || now - window.ready < 3600) requestAnimationFrame(tick);
      else done();
    }));
    times.sort((a, b) => a - b);
    const gl = document.querySelector("canvas").getContext("webgl2");
    return {
      ready: window.ready, marks: Object.fromEntries(performance.getEntriesByType("mark").map(m => [m.name, m.startTime])),
      long: window.long.filter(([start]) => start < window.ready),
      frames: [.5, .95, .99].map(v => times[Math.floor(times.length * v)]),
      samples: times.length, mean: times.reduce((a, b) => a + b, 0) / times.length,
      gl: gl.getError(), width: gl.drawingBufferWidth,
    };
  });
  // Sample the framebuffer after the timing window. A black HDR frame can
  // still return NO_ERROR and leave the DOM controls looking healthy.
  const black = await page.evaluate(async () => {
    const scene = document.querySelector("#world"), probe = document.createElement("canvas");
    probe.width = 24;
    probe.height = 14;
    const ctx = probe.getContext("2d", { willReadFrequently: true });
    for (let i = 0; i < 8; i++) {
      await new Promise(resolve => setTimeout(resolve, 80));
      const lit = await new Promise(resolve => requestAnimationFrame(() => {
        ctx.drawImage(scene, 0, 0, probe.width, probe.height);
        const pixels = ctx.getImageData(0, 0, probe.width, probe.height).data;
        resolve(pixels.some((v, k) => k % 4 !== 3 && v > 24));
      }));
      if (!lit) return true;
    }
    return false;
  });
  if (black) errors.push("Black canvas during play");
  if (!rate && process.env.QA_SHOT_DIR) await page.screenshot({ path: process.env.QA_SHOT_DIR + "/" + id + ".png" });
  await page.waitForLoadState("networkidle");
  console.log(JSON.stringify({ id, rate, initial, total: await measure(false), ...data, errors }));
  if (data.gl || errors.length || ["prep", "prepared", "make", "made"].some(k => !(k in data.marks))) process.exitCode = 1;
  await page.close();
}

try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const probe = await browser.newPage();
  console.log(browser.version(), await probe.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  }));
  await probe.close();
  for (const rate of [25, 0]) for (const id of games) await run(id, rate);
} finally {
  server.close();
  await browser.close();
}
