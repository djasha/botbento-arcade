import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { credits, inside } from "../scripts/assets/catalog-search.mjs";
import { ripSigns, stats } from "../scripts/assets/optimize-glb.mjs";
import { assertLicense, provenance, sources } from "../scripts/assets/sources.mjs";

const read = async name => JSON.parse(await readFile(new URL("../docs/assets-catalog/" + name, import.meta.url), "utf8"));

test("only open licenses can be fetched", () => {
  for (const license of ["CC0-1.0", "CC-BY-3.0", "CC-BY-4.0", "MIT"]) assert.equal(assertLicense(license, "x"), license);
  for (const license of ["CC-BY-NC-4.0", "CC-BY-SA-4.0", "by-nc", "unknown", undefined]) assert.throws(() => assertLicense(license, "x"), /not CC0/);
});

test("downloads stay inside their folder", () => {
  assert.equal(inside("/tmp/a", "textures/b.jpg"), "/tmp/a/textures/b.jpg");
  for (const name of ["../b", "/etc/passwd", "x/../../b", "../ab/c"]) assert.throws(() => inside("/tmp/a", name), /Unsafe/);
});

test("likely game rips are flagged", () => {
  assert.equal(provenance("Halo Reach Spartan"), "review");
  assert.equal(provenance("Rusted shipping container"), "ok");
  assert.deepEqual(ripSigns({ materials: [{ name: "veh\\bus_01" }, { name: "Body" }], images: [{ uri: "truck_ac2965d8.dds" }] }), ["veh\\bus_01", "truck_ac2965d8.dds"]);
});

test("model reports count placed triangles and keep part names", () => {
  const report = stats({ accessors: [{ count: 12 }, { count: 30 }], meshes: [{ primitives: [{ indices: 1, attributes: { POSITION: 0 } }] }],
    nodes: [{ name: "bolt", mesh: 0 }, { name: "magazine", mesh: 0 }, { name: "socket" }] });
  assert.equal(report.tris, 20);
  assert.equal(report.draws, 2);
  assert.deepEqual(report.parts, ["bolt", "magazine"]);
});

test("every starter asset has a recorded author, source and license", async () => {
  const [pack, manifest] = await Promise.all([read("starter-pack.json"), read("starter-manifest.json")]);
  const used = new Set([...pack.clips, ...Object.values(pack.models).map(x => x.source), ...pack.materials, ...Object.values(pack.skies)]);
  assert.deepEqual([...used].sort(), Object.keys(manifest.assets).sort());
  // The art route only serves short lowercase names.
  const materials = pack.materials.map(x => x.split(":")[1].toLowerCase());
  const names = [pack.models, pack.skies, pack.vistas].flatMap(Object.keys);
  assert.equal(new Set([...names, ...materials]).size, names.length + materials.length, "two assets share a name");
  for (const name of [...names, ...materials.map(x => x + "_normal")]) assert.match(name, /^[a-z0-9_]{1,40}$/);
  for (const [ref, asset] of Object.entries(manifest.assets)) {
    assert(sources[ref.split(":")[0]], ref);
    assertLicense(asset.license, ref);
    assert(asset.author && asset.author !== "unknown" && asset.source.startsWith("https://") && asset.licenseUrl, ref);
    for (const file of asset.files) assert.match(file.sha256, /^[0-9a-f]{64}$/);
  }
  assert.equal(credits(manifest).split("\n").length, used.size + 2);
});
