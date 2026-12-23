// Simplifies one triangle mesh and keeps its texture seams.
//   node scripts/blockzero/simplify.mjs IN.json OUT.json
// IN: { position: [x,y,z…], attribute: [u,v…], weights: [..], index: [..], triangles, lock: [0|1…] }
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const cli = createRequire(execSync("readlink -f \"$(command -v gltf-transform)\"").toString().trim());
const { MeshoptSimplifier } = await import(cli.resolve("meshoptimizer")); await MeshoptSimplifier.ready;
const [from, to] = process.argv.slice(2), m = JSON.parse(readFileSync(from));
const [index, error] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(m.index), new Float32Array(m.position), 3, new Float32Array(m.attribute), m.weights.length, m.weights, m.lock ? new Uint8Array(m.lock) : null, m.triangles * 3, 1, ["Prune"]);
writeFileSync(to, JSON.stringify({ index: [...index], error }));
