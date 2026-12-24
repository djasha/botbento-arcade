// Rewrite public/covers/avif from the full-size covers. Needs ffmpeg and avifenc.
// Run it after a cover changes: node scripts/covers.mjs [game,game]
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { titles } from "../src/catalog.js";
import { artOf } from "../src/views.js";
import { avifWidths } from "../src/brand.js";

const run = promisify(execFile);
const root = new URL("../", import.meta.url).pathname, out = path.join(root, "public/covers/avif");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "covers-"));
const wanted = process.argv[2]?.split(",");
fs.mkdirSync(out, { recursive: true });
const jobs = titles.filter(g => !wanted || wanted.includes(g.id)).flatMap(g => avifWidths.map(width => ({ g, width })));
let bytes = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let job; (job = jobs.shift());) {
    const { g, width } = job, name = g.id + "-" + width, png = path.join(tmp, name + ".png"), file = path.join(out, name + ".avif");
    await run("ffmpeg", ["-v", "error", "-y", "-i", path.join(root, "public", artOf(g)), "-vf", `scale=${width}:-2:flags=lanczos`, png]);
    await run("avifenc", ["-q", width > 1200 ? "52" : "56", "-s", "4", "-y", "420", "-j", "3", png, file]);
    bytes += fs.statSync(file).size;
  }
}));
fs.rmSync(tmp, { recursive: true });
console.log("Wrote " + Math.round(bytes / 1024) + " KB to public/covers/avif");
