// Fetches the CC0 Poly Haven sources for Mosslight and packs them for the web.
//   node scripts/mosslight/textures.mjs [cache folder]
// Needs cwebp and ffmpeg. The sources stay in the cache folder, outside Git.
//
// Surfaces: 2K JPG in, one 1K WebP for colour plus one 1K WebP that carries
// normal x, normal y and roughness in its three channels.
// Skies: the tone-mapped plate, upper half only, and a 128 x 64 HDR for light.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cache = process.argv[2] ?? join(tmpdir(), "mosslight-sources");
const out = fileURLToPath(new URL("../../public/mosslight/tex/", import.meta.url));
export const surfaces = { stone: "worn_rock_natural_01", rock: "mossy_rock", marble: "marble_rock_01", ground: "leafy_grass", bark: "bark_willow" };
export const skies = { grove: "evening_road_01_puresky", aqueduct: "kloofendal_48d_partly_cloudy_puresky", sanctuary: "kloppenheim_06_puresky" };

mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });
const ff = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
const webp = (from, to, q, ...more) => execFileSync("cwebp", ["-quiet", "-m", "6", "-q", String(q), ...more, from, "-o", to]);

async function grab(url, name) {
  const file = join(cache, name);
  if (existsSync(file) && statSync(file).size) return file;
  const res = await fetch(url, { headers: { "user-agent": "asset-pipeline" } });
  if (!res.ok) throw new Error(name + ": " + res.status);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}
const files = async id => (await fetch("https://api.polyhaven.com/files/" + id, { headers: { "user-agent": "asset-pipeline" } })).json();

for (const [name, id] of Object.entries(surfaces)) {
  const f = await files(id), pick = map => f[map]["2k"].jpg.url;
  const diff = await grab(pick("Diffuse"), id + "_diff.jpg"), nor = await grab(pick("nor_gl"), id + "_nor.jpg"), rough = await grab(pick("Rough"), id + "_rough.jpg");
  const a = join(cache, name + "_diff.png"), b = join(cache, name + "_nor.png");
  ff("-i", diff, "-vf", "scale=1024:1024:flags=lanczos", a);
  ff("-i", nor, "-i", rough, "-filter_complex",
    "[0]scale=1024:1024:flags=lanczos,setsar=1,format=gbrp[n];[1]scale=1024:1024:flags=lanczos,setsar=1,format=gbrp,extractplanes=g[r];[n]extractplanes=g+r[g][x];[g][r][x]mergeplanes=0x001020:gbrp", "-frames:v", "1", b);
  webp(a, join(out, name + "_diff.webp"), 74);
  webp(b, join(out, name + "_nor.webp"), 82, "-sharp_yuv");
}
for (const [name, id] of Object.entries(skies)) {
  const f = await files(id);
  const plate = await grab(f.tonemapped.url, id + ".jpg"), hdr = await grab(f.hdri["1k"].hdr.url, id + "_1k.hdr");
  const sky = join(cache, name + "_sky.png");
  // Rows above the horizon plus a sliver below it, so the seam hides in the mist.
  ff("-i", plate, "-vf", "scale=3072:1536:flags=lanczos,crop=3072:832:0:0", sky);
  webp(sky, join(out, "sky_" + name + ".webp"), 76);
  ff("-i", hdr, "-vf", "scale=128:64:flags=area", join(out, "light_" + name + ".hdr"));
}
