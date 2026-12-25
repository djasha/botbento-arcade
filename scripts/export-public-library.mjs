// Turn the local asset library index into the public catalog behind /library.
//   node scripts/export-public-library.mjs [--check-thumbs]
// Reads $BOTBENTO_ASSET_LIBRARY, or botbento-asset-library in the user's home.
// Only the fields built in `publicAsset` leave this machine: no file paths, no
// download state and no model files. Review the printed exclusions after a run.
import { strict as assert } from "node:assert";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../public/library/catalog.json", import.meta.url));
export const sketchfabThumbs = "https://media.sketchfab.com/models/";
export const templates = {
  url: "https://sketchfab.com/3d-models/{id}",
  polyhavenUrl: "https://polyhaven.com/a/{slug}",
  objaverseUrl: "https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/{shard}/{id}.glb",
  polyhavenFiles: "https://api.polyhaven.com/files/{slug}",
  thumb: sketchfabThumbs + "{a}/thumbnails/{b}/{c}.jpeg",
};

// Public listing rules. The library itself was screened by hand; these catch
// what should not be on a public page even so.
const slurs = /antisemit|hitler|nigg(?:er|a)\b|faggot|white[\s_-]?power|\bkkk\b/i;
const adult = /\b(?:nsfw|nude|nudity|naked|porn|hentai|erotic|lingerie|bikini|topless|brothel|stripper|fetish|lewd|onlyfans|ecchi|futanari)\b/i;
const reviewed = new Map([
  ["f3f772", "revealing swimwear-style outfit"],
]);
const noise = new Set(["3d", "model", "3dmodel", "3d-model", "free", "download", "downloadable", "3dsmax", "maya",
  "blender", "blender3d", "substance", "substancepainter", "substance-painter", "drivable", "wheel-nodes"]);

export function exclusion(a) {
  if (a.downloadStatus === "view_only") return "view only";
  if (slurs.test([a.author, a.authorUsername].join(" "))) return "offensive author name";
  if (slurs.test(a.title)) return "offensive title";
  if (adult.test([a.title, ...a.tags].join(" "))) return "adult content";
  for (const [id, why] of reviewed) if (a.id.startsWith(id)) return why;
  // The uploader's licence does not cover a model taken out of a commercial game.
  if (a.ipFlag === "game-rip") return "game rip";
}

const clean = (text, max) => {
  const line = String(text ?? "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/https?:\/\/\S+|\S+@\S+\.[a-z]{2,}/gi, "")
    .replace(/\s+/g, " ").trim();
  return [...line].length > max ? [...line].slice(0, max - 1).join("").trimEnd() + "…" : line;
};
export const slugOf = id => id.replace(/^polyhaven-/, "");

function publicAsset(a, thumb) {
  const source = a.source;
  // A few older Sketchfab ids are not hexadecimal. The file is always named after the id.
  const path = source === "objaverse" ? /^glbs\/(\d{3}-\d{3})\/(\w+)\.glb$/.exec(a.objaversePath) : null;
  const shard = path?.[2] === a.id ? path[1] : undefined;
  const tags = [...new Set(a.tags.map(t => clean(t, 24).toLowerCase()).filter(t => t && !noise.has(t)))].slice(0, 5);
  // The brand check is by keyword, and a city skyline is not a Nissan.
  const brand = a.ipFlag === "trademarked-brand" && !(/\bskyline\b/i.test(a.title) && !/nissan|gt-?r\b/i.test(a.title));
  const licence = a.objaverseLicense && a.objaverseLicense !== a.license;
  const flags = [
    a.animations > 0 && "animated",
    a.rigged && "rigged",
    a.tags.includes("wheel-nodes") && "wheel-nodes",
    a.loaderWarning && "spec-gloss",
    a.ipFlag === "franchise-or-fan-art" && "fan-art",
    brand && "car-brand",
    licence && "license-changed",
  ].filter(Boolean);
  const notes = [a.ipFlag === "trademarked-brand" && !brand ? "" : clean(a.notes, 240), licence && shard && `The Objaverse copy was released under ${a.objaverseLicense}.`]
    .filter(Boolean).join(" ");
  return {
    id: a.id, title: clean(a.title, 80) || "Untitled", author: clean(a.author, 48) || "Unknown",
    license: a.license, source, category: a.category, tags,
    ...(Number.isFinite(a.tris) ? { tris: a.tris } : {}),
    ...(a.animations > 0 ? { anims: a.animations } : {}),
    likes: a.likes || 0,
    ...(shard ? { shard } : {}),
    ...(thumb ? { thumb } : {}),
    ...(a.games?.length ? { gameFit: a.games } : {}),
    ...(flags.length ? { flags } : {}),
    ...(notes ? { notes } : {}),
  };
}

// "<model>/thumbnails/<set>/<file>.jpeg" becomes "<model>/<set>/<file>".
const compact = url => {
  const m = /^https:\/\/media\.sketchfab\.com\/models\/(\w+)\/thumbnails\/(\w+)\/([\w-]+)\.jpeg$/.exec(url || "");
  return m ? m.slice(1).join("/") : /^https:\/\/(?:media\.sketchfab\.com|cdn\.polyhaven\.com)\//.test(url || "") ? url : undefined;
};
export const thumbURL = thumb => !thumb || thumb.startsWith("https://") ? thumb :
  templates.thumb.replace(/\{([abc])\}/g, (_, key) => thumb.split("/")["abc".indexOf(key)]);

// Sketchfab's API answers are cached beside the library. Take the preview
// nearest 640 pixels wide from whichever answer has one.
async function cachedThumbs(library) {
  const found = new Map();
  const walk = value => {
    if (!value || typeof value !== "object") return;
    const id = value.uid || value.id, images = value.thumbnails?.images;
    if (typeof id === "string" && images?.length && !found.has(id)) {
      found.set(id, [...images].sort((a, b) => Math.abs((a.width || 0) - 640) - Math.abs((b.width || 0) - 640))[0].url);
    }
    Object.values(value).forEach(walk);
  };
  const cache = join(library, ".cache");
  for (const name of await readdir(cache).catch(() => [])) {
    if (name.endsWith(".json")) walk(JSON.parse(await readFile(join(cache, name), "utf8")));
  }
  return found;
}

async function oembed(id) {
  const url = "https://sketchfab.com/oembed?url=" + encodeURIComponent("https://sketchfab.com/3d-models/" + id);
  const res = await fetch(url, { headers: { "User-Agent": "botbento-asset-library" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
  return res?.ok ? (await res.json()).thumbnail_url : undefined;
}

async function pool(items, size, work) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) await work(items[next++]); }));
}

async function loads(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (res?.ok) return res.headers.get("content-type")?.startsWith("image/") ?? false;
    if (res && res.status !== 429 && res.status < 500) return false;
    await new Promise(done => setTimeout(done, 1500 * (attempt + 1)));
  }
  return false;
}

const tally = list => {
  const counts = new Map();
  for (const key of list) counts.set(key, (counts.get(key) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

export function summary(assets) {
  const arcadeCount = assets.filter(a => a.source === "arcade").length;
  return {
    total: assets.length,
    ...(arcadeCount && { arcadeCount }),
    directDownloadCount: arcadeCount + assets.filter(a => a.shard || a.source === "polyhaven").length,
    directObjaverseCount: assets.filter(a => a.shard).length,
    sketchfabCount: assets.filter(a => a.source === "sketchfab").length,
    polyhavenCount: assets.filter(a => a.source === "polyhaven").length,
    byCategory: Object.fromEntries(tally(assets.map(a => a.category))),
    byLicense: Object.fromEntries(tally(assets.map(a => a.license))),
    topTags: tally(assets.flatMap(a => a.tags)).slice(0, 30),
  };
}

async function main() {
  const library = resolve(process.env.BOTBENTO_ASSET_LIBRARY || join(homedir(), "botbento-asset-library"));
  const source = JSON.parse(await readFile(join(library, "catalog.json"), "utf8"));
  const previous = await readFile(output, "utf8").then(JSON.parse).catch(() => ({ assets: [] }));
  const known = new Map(previous.assets.map(a => [a.id, a.thumb]));
  const cached = await cachedThumbs(library);

  const dropped = [], kept = [];
  for (const a of source.assets) {
    const why = exclusion(a);
    if (why) dropped.push([why, a.title]);
    else kept.push(a);
  }

  const thumbs = new Map();
  await pool(kept, 4, async a => {
    if (a.source === "polyhaven") {
      thumbs.set(a.id, `https://cdn.polyhaven.com/asset_img/thumbs/${slugOf(a.id)}.png?width=512&height=288`);
      return;
    }
    const url = cached.get(a.id);
    thumbs.set(a.id, compact(url) ?? known.get(a.id) ?? compact(await oembed(a.id)));
  });
  if (process.argv.includes("--check-thumbs")) {
    const broken = [];
    await pool(kept, 8, async a => { if (!await loads(thumbURL(thumbs.get(a.id)) || "")) broken.push(a); });
    for (const a of broken) {
      const fresh = compact(await oembed(a.id));
      thumbs.set(a.id, fresh && await loads(thumbURL(fresh)) ? fresh : undefined);
    }
    console.log(`Thumbnails: ${kept.length - broken.length} loaded first time, ${broken.length} looked up again, ` +
      `${broken.filter(a => !thumbs.get(a.id)).length} left without one.`);
  }

  const assets = kept.map(a => publicAsset(a, thumbs.get(a.id))).sort((a, b) => b.likes - a.likes || a.id.localeCompare(b.id));
  const head = {
    name: "BotBento 3D Asset Library", version: 1, updated: source.updated,
    page: "https://arcade.botbento.com/library",
    endpoint: "https://arcade.botbento.com/library/catalog.json",
    usage: "An index of third-party models, not the files. Licences are as tagged by each uploader: credit the author, " +
      "respect NC/ND/SA terms, and note that no tag clears someone else's game or brand. Build links with `templates`.",
    fields: {
      url: "templates.url with {id}; Poly Haven uses templates.polyhavenUrl with {slug} (the id without 'polyhaven-')",
      objaverseUrl: "only when `shard` is present: templates.objaverseUrl with {shard} and {id}. A GLB, no account needed",
      polyhaven: "templates.polyhavenFiles lists the CC0 glTF, its buffers and textures. No account needed",
      thumb: "a full https URL, or 'a/b/c' for templates.thumb",
      omitted: "absent anims means 0; absent gameFit, flags and notes mean none",
    },
    templates, counts: summary(assets),
  };
  // One asset to a line, so diffs stay readable and a line search finds one.
  const text = JSON.stringify(head).slice(0, -1) + ',"assets":[\n' + assets.map(a => JSON.stringify(a)).join(",\n") + "\n]}\n";

  for (const secret of [homedir(), "/home/", "/Users/", "file://", "botbento-asset-library", "localFile", `"${userInfo().username}"`])
    assert(!text.includes(secret), "Refusing to export private text");
  assert.equal(new Set(assets.map(a => a.id)).size, assets.length, "Duplicate asset ids");

  await mkdir(resolve(output, ".."), { recursive: true });
  await writeFile(output, text);
  for (const [why, list] of Object.entries(Object.groupBy(dropped, d => d[0]))) {
    console.log(`Excluded ${list.length} (${why})${list.length < 20 ? ": " + list.map(d => d[1]).join(" | ") : ""}`);
  }
  console.log(`Wrote ${assets.length} assets, ${(Buffer.byteLength(text) / 1024).toFixed(0)} KiB, ` +
    `${assets.filter(a => !a.thumb).length} without a thumbnail.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
