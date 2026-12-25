// One reusable model per game, with separate references for the other art
// shipped in its folder. Those files may have their own third-party credits.
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { titles, repo } from "../src/catalog.js";
import { buildStudioImportUrl } from "../src/studio-bridge.js";
import { siteOrigin } from "../worker/site.js";
import { digest, exportAsset, inspectGlb, root } from "./pack.mjs";
import { summary } from "./export-public-library.mjs";

const category = game => {
  if (/flight/i.test(game.genre)) return "aircraft";
  if (/sea rescue/i.test(game.genre)) return "ships";
  if (/race|racing|demolition/i.test(game.genre)) return "vehicles";
  if (/parkour|fighting|shooter|brawler|puzzle adventure/i.test(game.genre)) return "characters";
  return "props";
};

// Scenery and characters can have embedded textures or mesh compression.
function inspectArt(bytes) {
  assert(bytes.toString("ascii", 0, 4) === "glTF" && bytes.readUInt32LE(4) === 2 &&
    bytes.readUInt32LE(8) === bytes.length && bytes.toString("ascii", 16, 20) === "JSON", "Invalid game GLB");
  const data = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  let tris = 0;
  for (const mesh of data.meshes) for (const p of mesh.primitives) {
    const count = data.accessors[p.indices ?? p.attributes.POSITION].count;
    if ((p.mode ?? 4) === 4) tris += count / 3;
    else if (p.mode === 5 || p.mode === 6) tris += Math.max(0, count - 2);
  }
  assert(Number.isInteger(tris) && tris > 0, "Invalid game geometry");
  return { tris, anims: data.animations?.length ?? 0, ...digest(bytes) };
}

async function gameEntry(game, publicDir, refresh) {
  const { id, assetName: title, model, source } = game;
  // Release sync runs BEFORE pack.mjs. Export current geometry even if a
  // previous build left a stale manifest or GLB in public/artifacts.
  let asset;
  if (!refresh) {
    const bytes = await readFile(resolve(publicDir, model)).catch(error => { if (error.code !== "ENOENT") throw error; });
    if (bytes) asset = { bytes, geometry: await inspectGlb(bytes, id) };
  }
  asset ??= await exportAsset(id);
  const thumb = "./covers/" + id + "-model.webp";
  const url = siteOrigin + "/#asset-" + id;
  const glb = new URL(model, siteOrigin).href;
  const studio = buildStudioImportUrl({ kind: "asset", id, title, license: "MIT", assetUrl: glb,
    sourceUrl: source, coverUrl: thumb, pageUrl: url });
  const folder = resolve(publicDir, id);
  const files = await readdir(folder, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const related = [];
  for (const name of files.filter(f => f.isFile() && /^[a-z0-9][\w-]{0,39}\.glb$/.test(f.name)).map(f => f.name).sort()) {
    const bytes = await readFile(resolve(folder, name));
    if (!asset.bytes.equals(bytes)) related.push({ file: "./" + id + "/" + name, ...inspectArt(bytes) });
  }
  return {
    id: "arcade-" + id, title, author: game.creator, license: "MIT", source: "arcade", category: category(game),
    tags: ["arcade-original", id, ...game.genre.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)],
    gameFit: [id], notes: game.title + " · " + game.assetDescription, likes: 0,
    tris: asset.geometry.triangles, meshes: asset.geometry.meshes, ...digest(asset.bytes),
    thumb, url, glb, studio,
    ...(related.length && { related, credits: repo + "/blob/main/THIRD_PARTY.md" }),
  };
}

export async function syncLibraryGames({ publicDir = resolve(root, "public"), games = titles, refresh = false } = {}) {
  const file = resolve(publicDir, "library/catalog.json");
  const previous = await readFile(file, "utf8");
  const { assets, ...head } = JSON.parse(previous);
  const generated = new Set(games.map(game => "arcade-" + game.id));
  const curated = assets.filter(a => !generated.has(a.id) && !(a.source === "arcade" && a.tags?.includes("arcade-original")));
  const originals = [];
  for (const game of games) originals.push(await gameEntry(game, publicDir, refresh));
  const merged = [...curated, ...originals];
  assert.equal(new Set(merged.map(a => a.id)).size, merged.length, "Duplicate library IDs");
  head.usage = "Arcade originals and third-party models. Credit authors and respect each licence. Related game files have separate credits.";
  head.fields ??= {};
  head.fields.arcade = "Use url, glb and studio directly. Resolve thumb and related files from the Arcade root.";
  head.counts = summary(merged);
  const next = JSON.stringify(head).slice(0, -1) + ',"assets":[\n' + merged.map(a => JSON.stringify(a)).join(",\n") + "\n]}\n";
  if (next !== previous) await writeFile(file, next);
  return head.counts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const counts = await syncLibraryGames();
  console.log("Library:", counts.total, "assets including", counts.arcadeCount, "Arcade originals");
}
