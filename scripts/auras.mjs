// Rewrite src/auras.js from the covers. Needs ffmpeg and cwebp.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { titles } from "../src/catalog.js";
const root = new URL("../", import.meta.url).pathname, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aura-"));
let out = "// Each cover at 48 x 27 pixels, blurred, deepened and saturated by scripts/auras.mjs.\n// Stretched behind the page, it lights the background with the colours of the game.\nconst art = {\n";
for (const { id } of titles) {
  const cover = path.join(root, "public/covers", id === "blockzero" ? "blockzero-art.webp" : "card/" + id + ".webp");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", cover, "-vf", "scale=48:27,gblur=sigma=4,curves=all='0/0 0.5/0.34 1/0.74',eq=saturation=1.8", tmp + "/a.png"]);
  execFileSync("cwebp", ["-quiet", "-q", "70", "-m", "6", tmp + "/a.png", "-o", tmp + "/a.webp"]);
  out += `  ${id}: "${fs.readFileSync(tmp + "/a.webp").toString("base64")}",\n`;
}
fs.writeFileSync(path.join(root, "src/auras.js"), out + '};\nexport const aura = id => "data:image/webp;base64," + art[id];\n');
fs.rmSync(tmp, { recursive: true });
