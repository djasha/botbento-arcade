// Inspect the actual Vite output. No browser, remote service or API key needed.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "vite";
import { unzipSync } from "three/addons/libs/fflate.module.js";
import { isPairGame } from "../src/catalog.js";
import { coopModels, artGames, serveSite, siteOrigin } from "../worker/site.js";
import { buildFiles, chunkSize, limit } from "./pack-fursan-webgl.mjs";
import { esc } from "../src/releases.js";
import { shots } from "../src/shots.js";
import { avifWidths } from "../src/brand.js";
import {
  checkPublicText, collectSources, createManifest, digest, exportAsset,
  ids, inspectGlb, projectURL, root,
} from "./pack.mjs";

// Mount below a path, as on GitHub Pages. This catches a leading slash that
// works at a host root but silently breaks a copy in another project.
const base = new URL("https://arcade.invalid/portable/");

function localPath(link, from = base) {
  const url = new URL(link, from);
  assert(url.origin === base.origin && url.pathname.startsWith(base.pathname),
    "Resource is external or outside the project: " + link);
  return decodeURIComponent(url.pathname.slice(base.pathname.length)) || "index.html";
}

async function loadRelease() {
  const files = new Map();
  async function visit(prefix) {
    const entries = await readdir(resolve(root, "dist", prefix), { withFileTypes: true });
    for (const entry of entries) {
      const name = prefix + entry.name;
      assert(!entry.isSymbolicLink(), "Unexpected release link: " + name);
      if (entry.isDirectory()) {
        await visit(name + "/");
        continue;
      }
      assert(!/(?:^|\/)(?:\.env|\.git|node_modules|src\/|scripts\/|test\/)|\.map$/.test(name),
        "Unexpected private or development file: " + name);
      const bytes = await readFile(resolve(root, "dist", name));
      if (/\.(?:html|m?js|json|css|svg|txt)$/i.test(name)) checkPublicText(name, bytes.toString("utf8"));
      files.set(name, bytes);
    }
  }
  await visit("").catch(error => {
    if (error.code === "ENOENT") throw Error("Missing release output. Run npm run build to populate dist/.");
    throw error;
  });
  return files;
}

export function verifyUnity(files) {
  const prefix = "fursan-play/", build = prefix + "Build/";
  const paths = [...files.keys()].filter(name => name.startsWith(prefix));
  if (!paths.length) return false;
  for (const name of paths) assert(files.get(name).length < limit, "Oversized Unity file: " + name);
  assert(files.has(prefix + "index.html"), "Missing Unity player");
  const manifest = JSON.parse(files.get(build + "chunks.json")?.toString() || "null");
  assert(manifest?.chunks?.length && manifest.chunks.length <= 100, "Missing or invalid Unity manifest");
  const expected = new Set([...buildFiles, "chunks.json"]);
  // The tracked Wave 4 player still carries its bootstrap inline.
  if (files.get(prefix + "index.html").toString().includes("Build/fursan-player.js")) {
    expected.add("fursan-player.js");
    assert(files.get(build + "fursan-player.js")?.length, "Missing Unity player script");
  }
  const hash = createHash("sha256");
  let total = 0;
  for (const [i, part] of manifest.chunks.entries()) {
    const file = "WebGL.data.part" + String(i).padStart(2, "0");
    const bytes = files.get(build + file);
    assert(bytes?.length && bytes.length <= chunkSize, "Missing or oversized Unity part: " + file);
    assert.deepEqual(part, { file, ...digest(bytes) }, "Corrupt Unity part: " + file);
    expected.add(file);
    total += bytes.length;
    hash.update(bytes);
  }
  assert.deepEqual(new Set(paths.filter(name => name.startsWith(build)).map(name => name.slice(build.length))), expected);
  assert.equal(total, manifest.totalBytes);
  assert.equal(hash.digest("hex"), manifest.dataSha256);
  return true;
}

export function verifyApp(files) {
  const visited = new Set();
  const scripts = [];
  function visit(name) {
    if (visited.has(name)) return;
    const data = files.get(name);
    assert(data?.length, "Missing release resource: " + name);
    visited.add(name);
    // The game pages sit one folder down and set their base to the root.
    const root = name.endsWith(".html") && /<base href="([^"]+)">/.exec(data.toString("utf8"))?.[1];
    const src = new URL(root || "", new URL(name, base));
    function follow(ref) {
      if (!ref || ref.startsWith("#") || ref.startsWith("data:")) return;
      visit(localPath(ref, src));
    }
    if (name.endsWith(".html")) {
      const html = data.toString("utf8");
      for (const [tag] of html.matchAll(/<(?:script|img|source|video|audio|link)\b[^>]*>/gi)) {
        if (/^<link/i.test(tag) && !/\b(?:stylesheet|icon|preload|modulepreload)\b/i.test(tag)) continue;
        for (const [, ref] of tag.matchAll(/\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi)) follow(ref);
      }
    } else if (name.endsWith(".css")) {
      const styles = data.toString("utf8");
      for (const [, ref] of styles.matchAll(/\burl\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)) follow(ref.trim());
    } else if (/\.m?js$/.test(name)) {
      const code = data.toString("utf8");
      scripts.push(code);
      const { module, errors } = parseSync(name, code);
      assert(!errors.length, "Invalid built JavaScript: " + name);
      for (const entry of module.staticImports) follow(entry.moduleRequest.value);
      for (const item of module.staticExports) {
        for (const entry of item.entries) follow(entry.moduleRequest?.value);
      }
      for (const { moduleRequest } of module.dynamicImports) {
        const value = code.slice(moduleRequest.start, moduleRequest.end);
        assert(/^(['"`])[^'"`]+\1$/.test(value) && !value.includes("${"),
          "Unresolved game import in " + name + ": " + value);
        follow(value.slice(1, -1));
      }
    }
  }
  visit("index.html");
  visit("library.html");
  visit("reports.html");
  if (verifyUnity(files)) visit("fursan-play/index.html");
  assert(files.get("library/catalog.json")?.length, "Missing the asset library catalog");
  const sitemap=files.get("sitemap.xml")?.toString("utf8");
  const previews = JSON.parse(files.get("releases/catalog.json").toString("utf8")).external;
  assert.equal(sitemap?.match(/<loc>/g)?.length,ids.length*2+2+previews.length);
  for (const project of previews) {
    const file = "showcase-" + project.id + ".html";
    visit(file);
    assert(sitemap.includes("/" + file + "</loc>") && files.get("llms.txt").toString().includes(file));
    const html = files.get(file).toString("utf8");
    const info = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
    assert(info.url.endsWith("/" + file) && info.name === project.title);
    assert.equal(info.screenshot.length, project.gallery.length);
    if (project.repoVisibility === "private" && project.repository) assert(!html.includes(project.repository));
  }
  assert(sitemap?.includes("<lastmod>"), "Sitemap entries should include lastmod");
  const llms=files.get("llms.txt")?.toString("utf8");
  assert(llms?.includes("# BotBento Arcade") && llms.includes("artifacts/manifest.json"), "Missing or incomplete llms.txt");
  const robots=files.get("robots.txt")?.toString("utf8");
  assert(robots?.includes("Sitemap:") && robots.includes("llms.txt"), "Missing or incomplete robots.txt");
  assert(!files.has("sources/arcade.zip"), "Bulk arcade.zip download must not be published");
  for(const id of ids){
    assert(files.has("offline/"+id+".html"), "Missing offline game: "+id);
    visit(id+".html");
    const page=files.get(id+".html").toString("utf8");
    const info=JSON.parse(page.match(/<script type="application\/ld\+json">(.+?)<\/script>/)?.[1]);
    assert(info["@type"].includes("VideoGame") && info.url.endsWith("/"+id+".html"));
    assert.equal(info.playMode.includes("https://schema.org/MultiPlayer"),id!=="lantern","Check multiplayer metadata for "+id);
    assert(sitemap.includes("<loc>"+info.url+"</loc>") && info.image.endsWith("/covers/"+id+".webp"));
    assert(llms.includes(info.url), "Missing game in llms.txt: " + id);
    assert(page.includes('rel="canonical" href="'+info.url+'"') && page.includes('<h1>' + esc(info.name) + '</h1>'));
    assert.equal(page.match(/property="og:title"/g)?.length,1);
    assert(page.includes('property="og:image" content="'+info.image+'"'));
    const about = "games/"+id+".html";
    visit(about);
    const story=files.get(about).toString("utf8");
    const facts=JSON.parse(story.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
    assert(facts.url.endsWith("/games/"+id) && sitemap.includes("<loc>"+facts.url+"</loc>") && llms.includes(facts.url));
    assert(story.includes('rel="canonical" href="'+facts.url+'"') && story.includes("<h1>" + esc(info.name) + "</h1>") && story.includes('href="./'+id+'.html"'));
    assert.equal(facts.screenshot.length, shots[id].length);
    assert(files.get("index.html").includes('href="./games/'+id+'"'), "The home page does not link "+id);
  }
  assert(scripts.length, "No browser bundle reachable from index.html");
  for (const id of ids) assert(scripts.some(js => js.includes(id)), "Missing game in browser bundle: " + id);
  return visited.size;
}

// Ask the Worker for every built file. A file it does not know would load from
// a preview server and then 404 on the public site.
export async function verifyServed(files) {
  const games = new Set(ids);
  for (const [name, bytes] of files) {
    // The public address of a game's page has no ending.
    const result = await serveSite(new Request(siteOrigin + "/" + name.replace(/^(games\/[a-z]+)\.html$/, "$1"), { headers: { Accept: "text/html" } }), games,
      async () => new Response(bytes, { headers: { "content-type": name.endsWith(".html") ? "text/html" : "application/octet-stream" } }));
    // The page for a lost link says so in its status too.
    assert.equal(result.status, name === "404.html" ? 404 : 200, "The Worker does not serve " + name);
    if (name === "404.html") assert.match(await result.text(), /<h1>This page isn’t here<\/h1>/);
    if (name.endsWith(".webp")) {
      assert.equal(result.headers.get("content-type"), "image/webp");
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP", name);
    }
  }
  for (const id of artGames) {
    if (coopModels[id]) {
      assert(files.has(id + "/" + coopModels[id]), "Missing character model: " + id);
      assert([...files.keys()].some(name => name.startsWith(id + "/") && name.endsWith(".webp")), "Missing textures: " + id);
      continue;
    }
    assert(files.has(id + "/poster.webp"), "Missing poster: " + id);
    if (id === "blockzero") { for (const name of ["maps/testsite/manifest.json", "maps/testsite/world.glb", "weapons/lite.glb", "audio/manifest.json", "audio/hit_head.opus", "audio/hit_head.mp3"]) assert(files.has(id + "/" + name), "Missing " + name); continue; }
    assert(files.has(id + "/props.glb"), "Missing game art: " + id);
    if (id !== "ironveil") assert(files.has(id + "/tex/preview.webp"), "Missing previews: " + id);
    if (id !== "apexgt") assert(files.has(id + "/detail.glb"), "Missing scenery: " + id);
  }
}

async function verify() {
  const files = await loadRelease();
  const resources = verifyApp(files);
  await verifyServed(files);
  const inputs = await collectSources();
  const products = new Set();
  function output(path) {
    const data = files.get(path);
    assert(data?.length, "Missing release file: " + path);
    products.add(path);
    return data;
  }

  const manifestPath = "artifacts/manifest.json";
  const manifest = JSON.parse(output(manifestPath));
  const mount = new URL(manifest.base, new URL(manifestPath, base));
  assert.equal(mount.href, base.href, "Manifest base does not point at the arcade");
  assert.deepEqual(manifest.games.map(game => game.id), ids, "Unexpected game list");
  assert.equal(manifest.source, undefined, "Bulk source ZIP must not appear in manifest");
  for (const name of ["favicon.svg", "brand.svg", "social.jpg", "covers/blockzero-art.webp"])
    assert(output(name).equals(inputs["public/" + name]), "Stale artwork: " + name);
  for (const component of manifest.components) for (const file of component.files) {
    const bytes = output(localPath(file.url, mount));
    assert.equal(digest(bytes).sha256, file.sha256, "Stale model: " + file.url);
    if (file.url.endsWith(".glb")) {
      // These raw Sculta exports get their brass material in the scene.
      const geometry = await inspectGlb(bytes, component.name, { requireColor: false });
      const stl = output(localPath(file.url.replace(/\.glb$/, ".stl"), mount));
      assert.equal(geometry.triangles, stl.readUInt32LE(80), "Mismatch between solid exports");
    }
  }
  const library = JSON.parse(output("library/catalog.json"));
  const originals = library.assets.filter(a => a.source === "arcade");
  assert.equal(originals.length, ids.length, "Missing or duplicate Arcade originals");
  const assets = {}, playable = {};
  for (const game of manifest.games) {
    const { id, asset } = game;
    const portable = output(localPath(game.offline.url, mount));
    assert.equal(game.offline.sha256, digest(portable).sha256, "Stale portable game: " + id);
    const html = portable.toString("utf8");
    assert(html.includes(id==="lantern" ? "<script data-puzzle=" : '<script data-race="'+id+'" data-finish="standard-'));
    assert.equal(html.match(/<\/script>/gi)?.length,1);
    assert(html.includes("connect-src 'none'") && !/<script[^>]*\ssrc=/i.test(html));
    playable[id] = portable;
    const play = new URL(game.play, mount);
    assert(localPath(play) === "index.html" && play.searchParams.get("game") === id, "Invalid play link: " + id);
    assert.equal(localPath(game.sharePath,mount),id+".html");
    assert.equal(game.project, projectURL(id), "Wrong public project: " + id);
    const cover = output(localPath(game.cover, mount));
    assert(cover.equals(inputs["public/covers/" + id + ".webp"]), "Stale cover: " + id);
    assert(output("covers/card/" + id + ".webp").equals(inputs["public/covers/card/" + id + ".webp"]), "Stale card cover: " + id);
    for (const width of avifWidths) {
      const file = "covers/avif/" + id + "-" + width + ".avif", bytes = output(file);
      assert(bytes.equals(inputs["public/" + file]) && bytes.toString("ascii", 4, 12) === "ftypavif", "Invalid AVIF cover: " + file);
    }
    const compactCover = output("covers/compact/" + id + ".webp");
    assert(compactCover.length > 30 && compactCover.toString("ascii", 0, 4) === "RIFF" && compactCover.toString("ascii", 8, 12) === "WEBP", "Invalid compact cover: " + id);
    for (const { small, large } of shots[id]) for (const path of [small, large])
      assert(output(path.slice(2)).equals(inputs["public/" + path.slice(2)]), "Stale screenshot: " + path);
    const preview = output(localPath(asset.preview, mount));
    assert(preview.equals(inputs["public/covers/" + id + "-model.webp"]) && !preview.equals(cover), "Stale model image: " + id);
    const bytes = output(localPath(asset.url, mount));
    assert.equal(digest(bytes).sha256, asset.sha256, "GLB integrity mismatch: " + id);
    const listing = originals.find(a => a.id === "arcade-" + id);
    assert(listing && listing.sha256 === asset.sha256 && listing.tris === asset.triangles &&
      listing.glb === siteOrigin + "/" + asset.url && listing.thumb === "./" + asset.preview,
    "Stale library model: " + id);
    for (const extra of listing.related ?? [])
      assert.equal(digest(output(localPath(extra.file))).sha256, extra.sha256, "Stale game art: " + extra.file);
    const geometry = await inspectGlb(bytes, id);
    assert(bytes.equals((await exportAsset(id)).bytes), "GLB differs from the playable model: " + id);
    assets[id] = { bytes, geometry };
    assert.equal(Boolean(game.bundle), isPairGame(id), "Wrong bundle availability: " + id);
    if (game.bundle) {
      const zip = output(localPath(game.bundle.url, mount));
      assert.equal(digest(zip).sha256, game.bundle.sha256, "Stale portable ZIP: " + id);
      const entries = unzipSync(zip);
      assert.deepEqual(Object.keys(entries).sort(), ["LICENSE", "THIRD_PARTY.md", id + ".glb", id + ".html"].sort());
      assert(bytes.equals(entries[id + ".glb"]) && portable.equals(entries[id + ".html"]), "Mismatched ZIP: " + id);
    }
  }
  const expected = await createManifest(inputs, assets, playable);
  assert.deepEqual(manifest, expected, "Manifest has stale metadata, links, versions or asset counts");
  const releasesRaw = output("releases/catalog.json");
  const releases = JSON.parse(releasesRaw.toString("utf8"));
  assert.equal(releases.schemaVersion, 1, "Unsupported releases catalog version");
  for (const ext of releases.external || []) {
    for (const media of [ext.cover, ...(ext.gallery || [])].filter(Boolean)) {
      assert(/^releases\/[a-z0-9-]{1,48}\.webp$/.test(media.url), "Invalid release media path: " + media.url);
      const bytes = output(media.url);
      assert(bytes.length > 30 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
        "Invalid release WebP: " + media.url);
      assert.equal(digest(bytes).sha256, media.sha256, "Stale release media checksum: " + media.url);
      assert.equal(bytes.length, media.bytes, "Stale release media size: " + media.url);
    }
  }
  for (const name of files.keys()) {
    if (/^(?:artifacts|covers|shots|sources|models|offline|releases)\//.test(name)) assert(products.has(name), "Unexpected public download: " + name);
  }
  console.log("Verified", resources, "web resources,", ids.length, "play links and GLBs,",
    Object.keys(inputs).length, "source files and their checksums.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verify().catch(error => { console.error("Arcade verify:", error.message); process.exitCode = 1; });
}
