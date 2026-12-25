// Real gameplay pictures for the game pages. Needs Playwright and Chrome.
// Start `npx vite --port 5399`, then:
//   node scripts/screenshots.mjs <folder> [game,game]      pace runs or staged co-op frames
//   node scripts/screenshots.mjs --pick <folder>           encode galleries and co-op covers
// For the five co-op games, follow --pick with scripts/auras.mjs and scripts/covers.mjs.
import { scenes } from "./coop-shots.mjs";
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
  for (const id of Object.keys(scenes)) {
    const cover = path.join(second, id + "-cover.webp");
    if (!fs.existsSync(cover)) continue;
    for (const [folder, width, quality] of [["", 2176, 84], ["card", 1120, 84], ["compact", 480, 80]]) {
      const file = path.join(root, "public/covers", folder, id + ".webp");
      execFileSync("cwebp", ["-quiet", "-m", "6", "-q", String(quality), "-resize", String(width), "0", cover, "-o", file]);
    }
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
const args = ["--enable-gpu", "--ignore-gpu-blocklist"];
if (process.env.VK_DRIVER_FILES) args.push("--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan");
const browser = await chromium.launch({ channel: "chrome", args });
async function capture(page, id, scene = "") {
  await page.goto(`${base}/scripts/capture.html?game=${id}${scene}`);
  await page.waitForFunction(() => window.capture?.ready || window.capture?.errors.length, null, { timeout: 60000 });
  const errors = await page.evaluate(() => window.capture.errors);
  if (errors.length) throw Error(errors.join("\n"));
}
async function gallery(page, id) {
  for (const [index, [stage, frames]] of scenes[id].entries()) {
    await capture(page, id, "&scene=" + index);
    for (const [name, tick] of Object.entries(frames).sort((a, b) => a[1] - b[1])) {
      const data = await page.evaluate(([name, tick]) => {
        const c = window.capture;
        c.play(name, tick);
        const canvas = document.querySelector("canvas"), gl = canvas.getContext("webgl2");
        const data = c.image("image/webp", .98);
        if (gl.getError() || gl.isContextLost() || canvas.width !== 2176 || canvas.height !== 1224)
          throw Error("Invalid capture buffer " + canvas.width + "x" + canvas.height);
        return data;
      }, [name, tick]);
      console.log(id, stage, name, tick);
      const file = path.join(first, id + "-" + name + ".webp");
      // These two moments include the game's own HTML overlay above WebGL.
      if (name === "finale" || name === "combo") {
        if (name === "finale") await page.locator(".slr .cover").waitFor({ timeout: 2000 });
        const png = file + ".png";
        await page.screenshot({ path: png, animations: "disabled" });
        try { execFileSync("cwebp", ["-quiet", "-lossless", png, "-o", file]); }
        finally { fs.unlinkSync(png); }
      } else fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
    }
  }
}
const queue = [...ids];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let id; (id = queue.shift()); ) {
    const page = await browser.newPage({ viewport: scenes[id] ? { width: 2176, height: 1224 } : { width: 1920, height: 1080 } });
    page.on("pageerror", e => { process.exitCode = 1; console.error(id, e.message); });
    try {
      if (scenes[id]) {
        await gallery(page, id);
        continue;
      }
      await capture(page, id);
      const { total, shots, score } = await page.evaluate(m => window.capture.tour(m), marks);
      shots.forEach((s, i) => fs.writeFileSync(path.join(first, `${id}-${marks[i]}.webp`), Buffer.from(s.split(",")[1], "base64")));
      console.log(id, JSON.stringify({ ticks: total, seconds: Math.round(total / 60), score, shots: shots.length }));
    } catch (e) { process.exitCode = 1; console.error(id, "failed", e); }
    finally { await page.close(); }
  }
}));
await browser.close();
