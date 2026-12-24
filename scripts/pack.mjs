// Generate public downloads before Vite copies public/ into the release.
// All inputs are explicit. Never archive the entire checkout or node_modules.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { Box3, Vector3 } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { standalones } from "./standalone.mjs";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const ids = ["coastline", "skyloom", "afterglow", "breakwater", "ionwake", "frostline", "starvault", "sunspire", "ironveil", "ironroad", "wreckforge", "apexgt", "blockzero", "lantern"];
const gameFolder = id => id==="lantern" ? "src/lantern" : "src/games/"+id;
// Lantern and Block Zero keep their model apart from the game code.
const assetFile = id => gameFolder(id)+({ lantern: "/lamp.js", blockzero: "/model.js" }[id] ?? "/index.js");
const metadata = id => import("../"+gameFolder(id)+"/meta.js");
export const repository = "https://github.com/djasha/botbento-arcade";
export const projectURL = id => "https://app.botbento.com/projects/arcade-" + id;

const required = [
  "package.json", "package-lock.json", "index.html", "vite.config.js",
  "scripts/pack.mjs", "scripts/verify.mjs", "scripts/capture.html", "scripts/studio.html", "scripts/share-pages.mjs", "scripts/lantern.mjs", "scripts/standalone.mjs",
  "scripts/worker.mjs", "worker/arcade.js", "worker/board.js", "worker/match.js",
  "worker/wrangler.example.jsonc", "worker/site.js",
  "public/favicon.svg", "public/brand.svg", "public/social.jpg", "src/fonts/manrope-latin.woff2", "src/fonts/MANROPE-LICENSE.txt", "LICENSE", "README.md", "GAME_API.md", "BOT_ARENA_API.md", "THIRD_PARTY.md",
  ...["iris", "iris-six"].flatMap(name => ["glb","sculta","stl"].map(ext => "public/models/" + name + "." + ext)),
  ...ids.flatMap(id => [...(id==="blockzero"?[gameFolder(id)+"/index.js"]:[]), assetFile(id), gameFolder(id)+"/meta.js", "public/covers/" + id + ".webp", "public/covers/" + id + "-model.webp", "public/covers/card/" + id + ".webp"]),
  "public/covers/blockzero-art.webp",
];

export function digest(bytes) {
  return { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

// Fail closed rather than accidentally baking a machine path or a credential
// into a reusable project. The diagnostic deliberately omits the matched text.
export function checkPublicText(name, text) {
  const privateText = [
    /\/(?:Users|home)\/[^/\s]+\/|[a-z]:[\\/]+Users[\\/]|file:\/\/\//i,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----|https?:\/\/[^\s/:]+:[^/\s@]+@/i,
    /\b(?:password|api[_-]?key|client[_-]?secret|access[_-]?token|authorization)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']/i,
    /\b(?:sk-[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/,
  ];
  assert(!privateText.some(pattern => pattern.test(text)), "Private content detected in " + name);
}

export async function collectSources() {
  const names = new Set(required);
  const missing = [];
  for (const name of required) {
    const entry = await lstat(resolve(root, name)).catch(error => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!entry?.isFile()) missing.push(name);
  }
  assert(!missing.length, "Missing source files or unsupported links: " + missing.join(", "));

  async function visit(dir) {
    const entries = await readdir(resolve(root, dir), { withFileTypes: true });
    for (const entry of entries) {
      const name = dir + "/" + entry.name;
      if (entry.name.startsWith(".") || ["node_modules", "dist", "coverage"].includes(entry.name)) continue;
      if (entry.isSymbolicLink()) throw Error("Source links are not portable: " + name);
      if (entry.isDirectory() && dir !== "test") await visit(name);
      if (!entry.isFile()) continue;
      const allowed = dir === "test" ? /\.test\.mjs$/ : /\.(?:js|mjs|css|json|md)$/i;
      if (allowed.test(entry.name)) names.add(name);
    }
  }

  for (const dir of ["public", "public/covers", "src", "scripts", "test"]) {
    const entry = await lstat(resolve(root, dir)).catch(error => {
      if (dir === "test" && error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!entry) continue;
    assert(entry.isDirectory(), "Expected a source directory: " + dir);
    if (dir === "src" || dir === "test") await visit(dir);
  }
  const inputs = {};
  for (const name of [...names].sort()) {
    assert(/^[\w./-]+$/.test(name) && !name.includes(".."), "Nonportable source path: " + name);
    const bytes = await readFile(resolve(root, name));
    assert(bytes.length > 0, "Empty source file: " + name);
    if (name.endsWith(".webp")) {
      assert(bytes.length > 30 && bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP" && bytes.readUInt32LE(4) + 8 === bytes.length,
      "Invalid WebP cover: " + name);
    } else if (name.endsWith(".glb")) {
      assert.equal(bytes.toString("ascii", 0, 4), "glTF");
    } else if (name.endsWith(".woff2")) {
      assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
    } else if (name.endsWith(".jpg")) {
      assert.equal(bytes.readUInt16BE(0), 0xffd8, "Invalid JPEG: " + name);
    } else if (name.endsWith(".stl")) {
      assert.equal(bytes.length, 84 + bytes.readUInt32LE(80)*50);
    } else {
      checkPublicText(name, bytes.toString("utf8"));
    }
    inputs[name] = bytes;
  }
  return inputs;
}

export async function inspectGlb(bytes, id, { requireColor = true } = {}) {
  const check = (value, problem) => assert(value, id + ".glb: " + problem);
  check(bytes.length > 28 && bytes.toString("ascii", 0, 4) === "glTF" &&
    bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length, "invalid GLB v2 header");
  const binary = 20 + bytes.readUInt32LE(12);
  check(bytes.toString("ascii", 16, 20) === "JSON" && binary + 8 < bytes.length &&
    bytes.toString("ascii", binary + 4, binary + 8) === "BIN\0" &&
    binary + 8 + bytes.readUInt32LE(binary) === bytes.length, "missing JSON or binary data");
  const json = bytes.toString("utf8", 20, binary);
  checkPublicText(id + ".glb", json);
  const gltf = JSON.parse(json);
  check(gltf.asset.version === "2.0" && gltf.buffers?.length === 1 &&
    !("uri" in gltf.buffers[0]) && !gltf.images?.length && !gltf.textures?.length,
  "expected one embedded buffer and no external resources");
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene } = await new GLTFLoader().parseAsync(buffer, "");
  const extents = new Box3().setFromObject(scene).getSize(new Vector3());
  check(extents.toArray().every(v => Number.isFinite(v) && v > 0.001), "empty or flat model");
  let meshes = 0, triangles = 0, colored = false;
  const v = new Vector3();
  scene.traverse(node => {
    if (!node.isMesh) return;
    const g = node.geometry;
    const { position, normal, color } = g.attributes;
    const n = g.index?.count ?? position.count;
    check(n >= 3 && n % 3 === 0 && position.array.every(Number.isFinite), "invalid triangles");
    if (g.index) check(g.index.array.every(i => i < position.count), "index out of range");
    check(normal?.count === position.count, "missing normals");
    if (color) check(color.count === position.count && color.array.every(c => Number.isFinite(c) && c >= 0 && c <= 1),
      "invalid vertex colors");
    for (let i = 0; i < position.count; i++) {
      check(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 0.001, "non-unit normal");
      if (color && !colored) colored = Math.abs(color.getX(i) - color.getZ(i)) > 0.002;
    }
    if (node.material.color) colored ||= Math.abs(node.material.color.r - node.material.color.b) > 0.002;
    triangles += n / 3;
    meshes++;
    g.dispose();
    node.material.dispose();
  });
  check(meshes && triangles, "missing geometry");
  if (requireColor) check(colored, "missing colored geometry");
  return { meshes, triangles };
}

export async function exportAsset(id) {
  assert(ids.includes(id), "Unknown game");
  const { createAsset } = await import("../"+assetFile(id));
  const { meta } = await metadata(id);
  let lens;
  if (id==="lantern") {
    const bytes=await readFile(resolve(root,"public/models/iris-six.glb"));
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,"");
    scene.traverse(node=>{if(node.isMesh)lens=node.geometry});
    assert(lens, "The spring lamp requires its Sculta lens.");
  }
  const model = createAsset(meta.accent,lens);
  lens?.dispose();
  // Vertex colors can exceed white in the live scene. GLB uses [0, 1].
  model.traverse(node => {
    const colors = node.geometry?.attributes.color;
    if (!colors || colors.normalized) return;
    for (let i = 0; i < colors.array.length; i++) {
      const c = colors.array[i];
      assert(Number.isFinite(c), id + " contains a non-finite color");
      colors.array[i] = Math.min(1, Math.max(0, c));
    }
  });
  // GLTFExporter reads binary Blob data through the browser FileReader API.
  const existing = globalThis.FileReader;
  if (!existing) globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend({ target: this });
    }
  };
  try {
    const binary = await new GLTFExporter().parseAsync(model, { binary: true });
    const bytes = Buffer.from(binary);
    return { bytes, geometry: await inspectGlb(bytes, id) };
  } finally {
    if (!existing) delete globalThis.FileReader;
  }
}

export async function createManifest(files, assets, playable) {
  const pkg = JSON.parse(files["package.json"]);
  const lock = JSON.parse(files["package-lock.json"]);
  const stack = {
    language: "JavaScript ES modules", renderer: "WebGL 2", node: pkg.engines.node,
    three: pkg.dependencies.three, vite: pkg.devDependencies.vite,
  };
  for (const name of ["three", "vite"]) {
    assert.equal(stack[name], lock.packages["node_modules/" + name].version, name + " needs a pinned, current lockfile");
  }
  assert.equal(pkg.license, "MIT");
  const games = [];
  for (const id of ids) {
    const { meta } = await metadata(id);
    for (const key of ["title", "creator", "description", "tagline", "assetName", "assetDescription", "objective", "scoring"]) {
      assert(meta[key]?.trim(), id + ": missing " + key);
    }
    for (const key of ["models", "tools"]) {
      assert(meta[key]?.length && meta[key].every(value => value.trim()), id + ": missing " + key);
    }
    assert(meta.controls?.length && /^#[\da-f]{6}$/i.test(meta.accent), id + ": incomplete controls or accent");
    const { bytes, geometry } = assets[id];
    const folder = gameFolder(id);
    games.push({
      ...meta, id, play: "?game=" + id, sharePath: id + ".html", cover: "covers/" + id + ".webp",
      offline: { url: "offline/" + id + ".html", mediaType:"text/html", mode:"solo", ...digest(playable[id]) },
      features: id==="lantern"
        ? {saves:"local",publicScores:"automatic",touch:true,editor:true,offlineExport:"html",room:"solo"}
        : { saves:"local", rivals:"adaptive", publicScores:"automatic", touch:true, offlineExport:"html", room:"2–4 players", spectators:8 },
      project: projectURL(id), source: repository + "/tree/main/" + folder,
      stack, license: pkg.license,
      customize: id==="lantern"?"Use Create in the game to draw new paths. Pick a setting and island size and share the resulting link. Edit src/lantern/board.js for game rules.":"Open " + folder + "/meta.js to change the default accent. Edit the game in " + folder + " and run npm run dev.",
      asset: {
        preview: "covers/" + id + "-model.webp",
        name: meta.assetName, description: meta.assetDescription, url: "artifacts/" + id + ".glb",
        format: "glTF 2.0", mediaType: "model/gltf-binary", license: pkg.license,
        ...digest(bytes), ...geometry,
        reuse: id==="lantern"?"Import the GLB or call createAsset(accent, lensGeometry) in src/lantern/lamp.js using the geometry in public/models/iris-six.glb. The lamp can also be built without the lens.":"Import the GLB into Blender or Three.js, or call createAsset(accent) from " + assetFile(id) + " for an editable model.",
      },
    });
  }
  return {
    schemaVersion: 2, title: "BotBento Arcade", version: pkg.version,
    base: "../", repository, license: pkg.license, stack,
    llms: "llms.txt", sitemap: "sitemap.xml",
    gallery: "https://app.botbento.com/arcade",
    components: ["iris","iris-six"].map(name => ({
      name, game: "breakwater", engine: "Sculta 0.4.6",
      files: ["glb","sculta","stl"].map(ext => {
        const url = "models/" + name + "." + ext;
        return {url, ...digest(files["public/" + url])};
      }),
    })),
    games,
  };
}

// Runs inside a packed page. It unpacks the game, whose checksum gzip verifies, and starts it as an
// ordinary inline script with the same edition, so the game cannot tell that it was ever packed.
const unpack = `(async(tag,data)=>{try{
const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const code=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
const game=document.createElement("script");
Object.assign(game.dataset,tag.dataset);game.textContent=code;tag.after(game);
}catch(error){document.getElementById("app").textContent="This game could not be unpacked. Please open it in a current browser.";throw error}
})(document.currentScript,"`;

/** The same single-file page with its script stored as gzip. Nothing about the game changes, only how it is written down. */
export function compactPage(html) {
  const [, head, code, tail] = /^([^]*?<script data-race="[^"]+" data-finish="[^"]+">)([^]*)(<\/script>[^]*)$/.exec(html) ?? [];
  assert(code && !code.includes("</script"), "A portable page must hold one game script");
  const packed = gzipSync(code, { level: 9 });
  packed[9] = 255;   // the system that wrote it, which would make the page differ between machines
  return head + unpack + packed.toString("base64") + '")' + tail;
}

async function pack() {
  const files = await collectSources();
  const assets = {};
  for (const id of ids) assets[id] = await exportAsset(id);
  const playable = await standalones(files);
  // Block Zero is by far the largest page. Its text is checked here because a reader cannot search it once packed.
  checkPublicText("offline/blockzero.html", playable.blockzero.toString());
  playable.blockzero = Buffer.from(compactPage(playable.blockzero.toString()));
  const manifest = await createManifest(files, assets, playable);
  await rm(resolve(root, "public", "sources"), { recursive: true, force: true });
  for (const name of ["artifacts", "offline"]) {
    const dir = resolve(root, "public", name);
    await mkdir(dir, { recursive: true });
    assert((await lstat(dir)).isDirectory(), "Invalid output folder: " + name);
  }
  for (const game of manifest.games) {
    await writeFile(resolve(root,"public",game.offline.url),playable[game.id]);
    await writeFile(resolve(root, "public", game.asset.url), assets[game.id].bytes);
    console.log(game.title, game.asset.bytes, "bytes,", game.asset.triangles, "triangles");
  }
  await writeFile(resolve(root, "public/artifacts/manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log("Verified sources:", Object.keys(files).length, "files (bulk ZIP removed)");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  pack().catch(error => { console.error("Arcade pack:", error.message); process.exitCode = 1; });
}
