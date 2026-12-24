// Real gameplay pictures for the game pages. Needs Playwright and Chrome.
// Start `npx vite --port 5399`, then:
//   node scripts/screenshots.mjs <folder> [game,game]      eight candidates of each run
//   node scripts/screenshots.mjs --pick <folder>           encode the choices in src/shots.js
// Every frame comes from the game's own renderer while the built-in pace bot plays.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url).pathname;
const [first, second] = process.argv.slice(2);
if (first === "--pick") {
  const { shots } = await import("../src/shots.js");
  const out = path.join(root, "public/shots");
  fs.mkdirSync(out, { recursive: true });
  for (const [id, list] of Object.entries(shots)) for (const [i, shot] of list.entries()) {
    const from = path.join(second, shot.from), name = `${id}-${i + 1}`;
    if (!fs.existsSync(from)) { console.log("keep", name); continue; }
    const crop = shot.crop ? ["-crop", ...shot.crop.map(String)] : [];
    execFileSync("cwebp", ["-quiet", "-m", "6", "-q", "80", ...crop, "-resize", "1600", "900", from, "-o", path.join(out, name + ".webp")]);
    execFileSync("cwebp", ["-quiet", "-m", "6", "-q", "74", ...crop, "-resize", "640", "360", from, "-o", path.join(out, name + "-s.webp")]);
    console.log(name, fs.statSync(path.join(out, name + ".webp")).size, fs.statSync(path.join(out, name + "-s.webp")).size);
  }
  process.exit();
}
const from = process.env.PLAYWRIGHT_PATH;
const playwright = await import(from ? pathToFileURL(path.join(from, "index.js")).href : "playwright");
const { chromium } = playwright.default ?? playwright;
const base = `http://127.0.0.1:${process.env.PORT || "5399"}`;
const ids = second?.split(",") ?? ["coastline", "skyloom", "afterglow", "breakwater", "ionwake", "frostline", "starvault", "sunspire", "ironveil", "ironroad", "wreckforge", "apexgt"];
const marks = (process.env.MARKS || ".04,.14,.27,.4,.53,.66,.8,.95").split(",").map(Number);
fs.mkdirSync(first, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
const queue = [...ids];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let id; (id = queue.shift()); ) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on("pageerror", e => console.log(id, "error", e.message));
    try {
      await page.goto(`${base}/scripts/capture.html?game=${id}`);
      await page.waitForFunction(() => window.capture?.ready, null, { timeout: 60000 });
      await page.waitForTimeout(1500); // streamed detail
      const { total, shots, score } = await page.evaluate(m => window.capture.tour(m), marks);
      shots.forEach((s, i) => fs.writeFileSync(path.join(first, `${id}-${marks[i]}.webp`), Buffer.from(s.split(",")[1], "base64")));
      console.log(id, JSON.stringify({ ticks: total, seconds: Math.round(total / 60), score, shots: shots.length }));
    } catch (e) { console.log(id, "failed", e.message.slice(0, 300)); }
    await page.close();
  }
}));
await browser.close();
