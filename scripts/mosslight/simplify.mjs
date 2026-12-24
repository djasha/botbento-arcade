// Run after meshopt compression with @gltf-transform/{core,extensions,functions} 4.5 and meshoptimizer 1.3.
// Keep pivots, quantized positions, painted AO and material boundaries intact.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { simplifyPrimitive } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder,
});
const document = await io.read(process.argv[2]);
const budgets = {
  bust: 1050, bull: 600, stump: 540, rock: 134, trunk: 420,
  lotus: 160, lilypad: 54, bell: 96, bell_glow: 32, mushroom: 98,
  column: 620, column_broken: 420, vault: 540, wheel_metal: 1600, gear: 460,
  ivy: 32, fern: 98, tuft: 30, leafball: 124, leaffar: 44,
};
for (const mesh of document.getRoot().listMeshes()) {
  const name = mesh.getName(), target = budgets[name.replace(/\d+$/, "")];
  if (!target) continue;
  for (const p of mesh.listPrimitives()) {
    const before = p.getIndices().getCount() / 3;
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: target / before, error: .045 });
    console.log(name, before, "→", p.getIndices().getCount() / 3);
  }
}
document.createExtension(EXTMeshoptCompression).setRequired(true);
await io.write(process.argv[3], document);
