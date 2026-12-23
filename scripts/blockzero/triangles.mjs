// Plain triangles of the shipped guns in gun space, plus the arms table, for
// the Python grip solver.  node scripts/blockzero/triangles.mjs OUT_DIR
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { ARMS } from "../../src/games/blockzero/arms.js";

const cli = createRequire(execSync("readlink -f \"$(command -v gltf-transform)\"").toString().trim()), load = name => import(cli.resolve(name));
const [{ NodeIO }, { ALL_EXTENSIONS }, { MeshoptDecoder }] = await Promise.all(["@gltf-transform/core", "@gltf-transform/extensions", "meshoptimizer"].map(load));
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder }), out = process.argv[2], source = new URL("../../public/blockzero/weapons/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
for (const id of [...Object.keys(ARMS), "attachments"]) {
  const scene = (await io.read(`${source}${id}.glb`)).getRoot().getDefaultScene(), index = {}, all = [];
  const tops = scene.listChildren().flatMap(n => n.getMesh() ? [n] : n.listChildren());
  for (const top of tops) {
    // Attachments are laid out in a row; each is wanted at its own mount.
    const from = id === "attachments" ? top.getTranslation() : [0, 0, 0], start = all.length;
    top.traverse(node => {
      const m = node.getWorldMatrix(), v = [0, 0, 0];
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        const position = prim.getAttribute("POSITION"), indices = prim.getIndices();
        for (let i = 0; i < indices.getCount(); i++) { position.getElement(indices.getScalar(i), v); for (let a = 0; a < 3; a++) all.push(m[a] * v[0] + m[4 + a] * v[1] + m[8 + a] * v[2] + m[12 + a] - from[a]); }
      }
    });
    index[top.getName()] = [start, all.length - start];
  }
  writeFileSync(`${out}/${id}.f32`, Buffer.from(new Float32Array(all).buffer)); writeFileSync(`${out}/${id}.json`, JSON.stringify(index));
}
writeFileSync(`${out}/arms.json`, JSON.stringify(Object.fromEntries(Object.entries(ARMS).map(([id, { blocks, pivot, ...arm }]) => [id, arm]))));
