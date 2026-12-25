// Fetches the CC0 Poly Haven scans that kit.py reshapes into ruins.
//   node scripts/mosslight/models.mjs <folder>
// Geometry only: the kit textures every stone with its own surfaces.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const scans = ["rock_moss_set_01", "rock_moss_set_02", "marble_bust_01", "bull_head", "tree_stump_01"];
const root = process.argv[2];
if (!root) throw new Error("Pass a folder for the downloads");
const ask = url => fetch(url, { headers: { "user-agent": "asset-pipeline" } });
for (const id of scans) {
  const dir = join(root, id), { gltf } = await (await ask("https://api.polyhaven.com/files/" + id)).json(), f = gltf["1k"].gltf;
  mkdirSync(dir, { recursive: true });
  const bins = Object.entries(f.include).filter(([name]) => name.endsWith(".bin"));
  for (const [name, { url }] of [[id + ".gltf", f], ...bins]) writeFileSync(join(dir, name.split("/").pop()), Buffer.from(await (await ask(url)).arrayBuffer()));
}
