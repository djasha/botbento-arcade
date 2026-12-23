#!/usr/bin/env node
// Rebuild the starter pack from its sources: fetch, rig the people, optimize.
//   node scripts/assets/build-pack.mjs [--out /tmp/botbento-asset-pack] [--only operator_assault,cliff_side,sky_goegap,vista_sierra]
// People and vistas need Blender 5 on the PATH; materials and skies need ffmpeg.
// Everything lands in <out>/web under names the game's art route accepts.
import { execFile } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { fetchAsset, pack, readManifest, record } from "./catalog-search.mjs";
import { optimize } from "./optimize-glb.mjs";

const run = promisify(execFile), here = import.meta.dirname;
const { values } = parseArgs({ options: { out: { type: "string", default: pack }, only: { type: "string" } } });
const out = path.resolve(values.out);
const list = JSON.parse(await readFile(path.join(here, "../../docs/assets-catalog/starter-pack.json"), "utf8"));
const wanted = values.only?.split(",");
const pick = group => Object.entries(group).filter(([name]) => !wanted || wanted.includes(name));
const models = pick(list.models), skies = pick(list.skies), vistas = pick(list.vistas);
const materials = pick(Object.fromEntries(list.materials.map(ref => [ref.split(":")[1].toLowerCase(), ref])));
const found = [...models, ...skies, ...vistas, ...materials].map(([name]) => name);
if (!found.length || wanted?.some(name => !found.includes(name))) throw Error("Not in the starter pack: " + (wanted ?? []).filter(name => !found.includes(name)));
await mkdir(path.join(out, "web/tex"), { recursive: true });

async function each(items, limit, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => { while (queue.length) await work(queue.shift()); }));
}

const refs = new Set([...models.map(([, x]) => x.source), ...skies.map(x => x[1]), ...materials.map(x => x[1])]);
if (models.some(([, x]) => x.rig)) for (const clip of list.clips) refs.add(clip);
const have = (await readManifest(out)).assets, fetched = {};
await each([...refs].filter(ref => !have[ref]), 4, async ref => { fetched[ref] = await fetchAsset(ref, { out }); });
await record(out, fetched);
const assets = (await readManifest(out)).assets, file = ref => path.join(out, assets[ref].entry);

const blender = (script, ...options) => run("blender", ["-b", "--python-exit-code", "1", "-P", path.join(here, script), "--", ...options.map(String)], { maxBuffer: 1 << 26 });
const results = {};
await each(models, 4, async ([name, { source, rig, size = 1024, ratio = 1 }]) => {
  let input = file(source);
  if (rig) {
    input = path.join(out, "rigged", name + ".glb");
    await mkdir(path.dirname(input), { recursive: true });
    await blender("rig-character.py", "--fbx", file(source), "--out", input, "--clips", ...list.clips.map(file));
  }
  const { bytes, before, after, warnings } = await optimize(input, path.join(out, "web", name + ".glb"), { size, ratio });
  results[name] = { source, bytes, sourceTris: before.tris, tris: after.tris, draws: after.draws, joints: after.joints, clips: after.clips, parts: after.parts, warnings };
  console.log(`${name}\t${(bytes / 1024).toFixed(0)} KiB\t${after.tris} tris${warnings.length ? "\tCHECK ORIGIN" : ""}`);
});

await each(vistas, 2, async ([name, { lat, lon }]) => {
  const raw = path.join(out, "vista", name + ".glb");
  await mkdir(path.dirname(raw), { recursive: true });
  await blender("vista.py", "--lat", lat, "--lon", lon, "--out", raw);
  const { bytes, after } = await optimize(raw, path.join(out, "web", name + ".glb"), { size: 2048 });
  results[name] = { source: `usgs:${lat},${lon}`, bytes, sourceTris: after.tris, tris: after.tris, draws: after.draws, joints: 0, clips: [], parts: after.parts, warnings: [] };
  console.log(`${name}\t${(bytes / 1024).toFixed(0)} KiB\t${after.tris} tris`);
});

const webp = async (input, output, quality, ...filter) => {
  await run("ffmpeg", ["-v", "error", "-y", "-i", input, ...filter, "-c:v", "libwebp", "-quality", String(quality), output]);
  return (await stat(output)).size;
};
await each(skies, 2, async ([name, ref]) => {
  const bytes = await webp(file(ref).replace(/_\dk\.hdr$/, ".jpg"), path.join(out, "web", name + ".webp"), 80, "-vf", "scale=4096:2048:flags=lanczos");
  await copyFile(file(ref), path.join(out, "web", name + ".hdr"));
  results[name] = { source: ref, bytes, light: (await stat(file(ref))).size };
  console.log(`${name}\t${(bytes / 1024).toFixed(0)} KiB sky`);
});

const maps = { color: /_(diff_\w+|color)\.jpg$/i, normal: /_(nor_gl_\w+|normalgl)\.jpg$/i, rough: /_(rough_\w+|roughness)\.jpg$/i, arm: /_arm_\w+\.jpg$/i, metal: /_metalness\.jpg$/i, glow: /_emission\.jpg$/i };
await each(materials, 4, async ([name, ref]) => {
  const folder = path.join(out, assets[ref].folder), files = await readdir(folder, { recursive: true }), sizes = {};
  for (const [map, pattern] of Object.entries(maps)) {
    const from = files.find(x => pattern.test(x));
    if (from) sizes[map] = await webp(path.join(folder, from), path.join(out, "web/tex", `${name}_${map}.webp`), map === "normal" ? 90 : 82);
  }
  if (!sizes.color || !sizes.normal || !(sizes.rough || sizes.arm)) throw Error(ref + ": a texture map is missing");
  results[name] = { source: ref, bytes: Object.values(sizes).reduce((a, b) => a + b), maps: Object.keys(sizes) };
  console.log(`${name}\t${(results[name].bytes / 1024).toFixed(0)} KiB\t${results[name].maps}`);
});
await writeFile(path.join(out, "web", "report.json"), JSON.stringify(Object.fromEntries(Object.entries(results).sort()), null, 2) + "\n");
