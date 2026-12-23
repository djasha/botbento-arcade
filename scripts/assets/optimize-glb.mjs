#!/usr/bin/env node
// Shrink a downloaded model for the web and report what changed.
//   node scripts/assets/optimize-glb.mjs in.gltf out.glb --size 1024 --ratio 0.5
// Needs the gltf-transform CLI (npm i -g @gltf-transform/cli), and toktx for --textures ktx2.
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const run = promisify(execFile);

export async function readGltf(file) {
  const bytes = await readFile(file);
  if (bytes.readUInt32LE(0) !== 0x46546c67) return JSON.parse(bytes);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a) throw Error(file + ": the first GLB chunk is not JSON");
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
}

// Counts follow the scene graph, so a mesh placed twice is counted twice.
export function stats(gltf) {
  const count = primitive => {
    const n = gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count, mode = primitive.mode ?? 4;
    return mode === 4 ? n / 3 : mode > 4 ? Math.max(0, n - 2) : 0;
  };
  let tris = 0, vertices = 0, draws = 0;
  for (const node of gltf.nodes ?? []) if (node.mesh !== undefined) for (const x of gltf.meshes[node.mesh].primitives) {
    tris += count(x); vertices += gltf.accessors[x.attributes.POSITION].count; draws++;
  }
  return { tris: Math.round(tris), vertices, draws, materials: gltf.materials?.length ?? 0, textures: gltf.images?.length ?? 0,
    joints: Math.max(0, ...(gltf.skins ?? []).map(x => x.joints.length)), clips: (gltf.animations ?? []).map(x => x.name ?? "unnamed"),
    parts: (gltf.nodes ?? []).filter(x => x.mesh !== undefined).map(x => x.name ?? "unnamed") };
}

// Original work rarely carries a game engine's folder paths or capture hashes.
export function ripSigns(gltf) {
  const names = [...gltf.materials ?? [], ...gltf.images ?? [], ...gltf.meshes ?? [], ...gltf.nodes ?? []].flatMap(x => [x.name, x.uri]).filter(Boolean);
  return [...new Set(names.filter(x => /[a-z0-9]\\+[a-z0-9]/i.test(x) || /[0-9a-f]{8}\.dds/i.test(x) || /\.(vmt|vtf|mdl|ydr|ytd|xmodel|uasset)\b/i.test(x)))];
}

export async function optimize(input, output, { size = 1024, ratio = 1, error = 0.002, textures = "webp", quality = 82 } = {}) {
  if (![256, 512, 1024, 2048].includes(size)) throw Error("--size must be 256, 512, 1024 or 2048");
  if (!(ratio > 0 && ratio <= 1)) throw Error("--ratio must be above 0 and at most 1");
  if (!["webp", "ktx2"].includes(textures)) throw Error("--textures must be webp or ktx2");
  const source = await readGltf(input), before = stats(source);
  const folder = await mkdtemp(path.join(tmpdir(), "botbento-glb-"));
  try {
    // Nodes are never joined or flattened: bolts, magazines and wheels must stay separate.
    const steps = [];
    // three.js dropped spec/gloss, so those models would load without their textures.
    if (source.extensionsUsed?.includes("KHR_materials_pbrSpecularGlossiness")) steps.push(["metalrough"]);
    steps.push(["dedup"], ["prune", "--keep-leaves", "true"], ["resize", "--width", size, "--height", size]);
    if (ratio < 1) steps.push(["weld"], ["simplify", "--ratio", ratio, "--error", error]);
    if (textures === "webp") steps.push(["webp", "--quality", quality]);
    else steps.push(["uastc", "--slots", "{normalTexture,occlusionTexture,metallicRoughnessTexture}", "--level", 2, "--rdo", "--zstd", 18], ["etc1s", "--quality", 200]);
    steps.push(["meshopt", "--level", "medium"]);
    let at = path.resolve(input);
    for (const [i, [name, ...options]] of steps.entries()) {
      const next = path.join(folder, i + ".glb");
      await run("gltf-transform", [name, at, next, ...options.map(String)], { maxBuffer: 1 << 26 });
      at = next;
    }
    const after = stats(await readGltf(at));
    if (after.clips.length !== before.clips.length) throw Error("A clip was lost");
    if ((await readGltf(at)).extensionsUsed?.includes("KHR_materials_pbrSpecularGlossiness")) throw Error("Spec/gloss materials remain");
    if (after.joints < before.joints) throw Error("A skeleton lost joints");
    await mkdir(path.dirname(path.resolve(output)), { recursive: true });
    await copyFile(at, output);
    return { input, output, bytes: (await stat(output)).size, before, after, textures: `${size} ${textures}`, warnings: ripSigns(source) };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    size: { type: "string", default: "1024" }, ratio: { type: "string", default: "1" }, error: { type: "string", default: "0.002" },
    textures: { type: "string", default: "webp" }, quality: { type: "string", default: "82" }, report: { type: "string" } } });
  if (positionals.length !== 2) {
    console.error("Usage: optimize-glb.mjs <in.gltf|in.glb> <out.glb> [--size 512|1024|2048] [--ratio 0-1] [--error 0.002] [--textures webp|ktx2] [--quality 82] [--report file.json]");
    process.exitCode = 2;
    return;
  }
  const result = await optimize(...positionals, { ...values, size: +values.size, ratio: +values.ratio, error: +values.error, quality: +values.quality });
  const { before, after } = result;
  console.log(`${result.output}\t${(result.bytes / 1024).toFixed(0)} KiB\t${before.tris} -> ${after.tris} tris\t${after.vertices} verts\t${after.draws} draws\t${after.joints} joints\t${after.clips.length} clips\t${result.textures}`);
  for (const name of result.warnings) console.warn("CHECK ORIGIN: this looks like a game-engine asset name: " + name);
  if (values.report) await writeFile(values.report, JSON.stringify(result, null, 2) + "\n");
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
