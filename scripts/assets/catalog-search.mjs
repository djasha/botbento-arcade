#!/usr/bin/env node
// Find open-licensed art, download it, and record who made it.
//   node scripts/assets/catalog-search.mjs search "concrete barrier"
//   node scripts/assets/catalog-search.mjs fetch polyhaven:concrete_road_barrier_02 --res 1k
//   node scripts/assets/catalog-search.mjs credits
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { assertLicense, request, sources } from "./sources.mjs";

const run = promisify(execFile);
export const pack = "/tmp/botbento-asset-pack";

// A download name comes from someone else's server, so keep it inside its folder.
export function inside(folder, name) {
  const file = path.resolve(folder, name);
  if (!file.startsWith(path.resolve(folder) + path.sep)) throw Error("Unsafe file path: " + name);
  return file;
}

// Six downloads at a time. More made GitHub drop the large Rocketbox textures.
let free = 6;
const waiting = [];
async function save(folder, file) {
  if (free > 0) free--; else await new Promise(start => waiting.push(start));
  try { return await download(folder, file); }
  finally { const start = waiting.shift(); if (start) start(); else free++; }
}

async function download(folder, file) {
  const target = inside(folder, file.path);
  let bytes = Buffer.from(await (await request(file.url).catch(error => {
    if (file.fallback) return request(file.fallback);
    throw error;
  })).arrayBuffer());
  if (bytes.subarray(0, 40).toString() === "version https://git-lfs.github.com/spec/v") throw Error("Got a Git LFS pointer for " + file.path);
  if (file.md5 && createHash("md5").update(bytes).digest("hex") !== file.md5) throw Error("Checksum mismatch: " + file.path);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  if (file.unzip) {
    // unzip and 7z both refuse to write outside the target folder.
    const out = path.join(folder, "files");
    if (/\.7z$/i.test(target)) await run("7z", ["x", "-y", "-o" + out, target], { maxBuffer: 1 << 26 }).catch(error => {
      throw error.code === "ENOENT" ? Error("Install 7z (sudo apt install 7zip) to unpack " + target) : error;
    });
    else await run("unzip", ["-oq", target, "-d", out], { maxBuffer: 1 << 26 });
  }
  return { path: file.path, url: file.url, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

export async function readManifest(out) {
  try { return JSON.parse(await readFile(path.join(out, "manifest.json"), "utf8")); }
  catch (error) { if (error.code === "ENOENT") return { version: 1, assets: {} }; throw error; }
}

export async function record(out, entries) {
  const manifest = await readManifest(out);
  Object.assign(manifest.assets, entries);
  manifest.assets = Object.fromEntries(Object.entries(manifest.assets).sort(([a], [b]) => a < b ? -1 : 1));
  const file = path.join(out, "manifest.json");
  await writeFile(file + ".tmp", JSON.stringify(manifest, null, 2) + "\n");
  await rename(file + ".tmp", file);
}

export async function fetchAsset(ref, { out = pack, res = "1k", force = false } = {}) {
  const [source, ...rest] = ref.split(":"), id = rest.join(":");
  if (!sources[source] || !id) throw Error(`Use source:id with one of ${Object.keys(sources).join(", ")}`);
  const plan = await sources[source].plan(id, { res, cache: path.join(out, "cache") });
  assertLicense(plan.license, ref);
  if (plan.provenance === "review" && !force) throw Error(`${ref} ("${plan.name}") names a game or brand. Check who made it, then pass --force.`);
  if (!plan.files.length) throw Error(ref + ": no downloadable files on its page");
  const folder = path.join(out, "raw", source, id.replace(/[^\w.-]+/g, "_"));
  await mkdir(folder, { recursive: true });
  const { files, entry, ...facts } = plan;
  const saved = await Promise.all(files.map(file => save(folder, file)));
  return { ...facts, res: ["polyhaven", "ambientcg"].includes(source) ? res : undefined, folder: path.relative(out, folder),
    entry: entry && path.relative(out, inside(folder, entry)), fetched: new Date().toISOString().slice(0, 10), files: saved };
}

const cell = value => String(value).replace(/[\r\n]+/g, " ").replaceAll("|", "\\|").replaceAll("[", "(").replaceAll("]", ")").replaceAll("<", "&lt;");
// Markdown ready to paste into THIRD_PARTY.md.
export const credits = manifest => ["| Asset | Author | License | Source |", "|---|---|---|---|",
  ...Object.values(manifest.assets).map(x => `| ${cell(x.name)} | ${cell(x.author)} | [${x.license}](${x.licenseUrl}) | ${x.source} |`)].join("\n");

async function main() {
  const { positionals: [command, ...terms], values } = parseArgs({ allowPositionals: true, options: {
    source: { type: "string" }, type: { type: "string" }, license: { type: "string" }, limit: { type: "string", default: "12" },
    "max-tris": { type: "string" }, res: { type: "string", default: "1k" }, out: { type: "string", default: pack },
    json: { type: "boolean" }, force: { type: "boolean" } } });
  const limit = Number(values.limit);
  if (command === "search" && terms.length) {
    const chosen = values.source?.split(",") ?? ["polyhaven", "ambientcg", "objaverse", "rocketbox"];
    for (const name of chosen) if (!sources[name]) throw Error("Unknown source: " + name);
    const options = { type: values.type, kind: values.type, license: values.license, limit, cache: path.join(values.out, "cache") };
    const results = await Promise.allSettled(chosen.map(name => sources[name].search(terms.join(" "), options)));
    const rows = results.flatMap(x => x.status === "fulfilled" ? x.value.filter(y => !values["max-tris"] || !y.tris || y.tris <= Number(values["max-tris"])).slice(0, limit) : []);
    results.forEach((x, i) => { if (x.status === "rejected") { console.error(`${chosen[i]}: ${x.reason.message}`); process.exitCode = 1; } });
    if (values.json) console.log(JSON.stringify(rows, null, 2));
    else for (const x of rows) console.log([x.id, x.name, x.author, x.license, x.tris ? x.tris + " tris" : "-", x.animations ? x.animations + " clips" : "", x.provenance === "review" ? "CHECK ORIGIN" : ""].join("\t"));
  } else if (command === "fetch" && terms.length) {
    await mkdir(values.out, { recursive: true });
    const results = await Promise.allSettled(terms.map(ref => fetchAsset(ref, values)));
    const good = {};
    results.forEach((x, i) => {
      if (x.status === "fulfilled") { good[terms[i]] = x.value; console.log(`${terms[i]}\t${x.value.license}\t${x.value.author}\t${path.join(values.out, x.value.entry ?? x.value.folder)}`); }
      else { console.error(`${terms[i]}\tFAILED\t${x.reason.message}`); process.exitCode = 1; }
    });
    await record(values.out, good);
  } else if (command === "credits") console.log(credits(await readManifest(values.out)));
  else {
    console.error(`Usage:
  catalog-search.mjs search <words> [--source ${Object.keys(sources).join(",")}] [--type models|textures|hdris|audio] [--license by|cc0] [--max-tris n] [--limit n] [--json]
  catalog-search.mjs fetch <source:id>... [--res 1k|2k] [--out folder] [--force]
  catalog-search.mjs credits [--out folder]`);
    process.exitCode = 2;
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
