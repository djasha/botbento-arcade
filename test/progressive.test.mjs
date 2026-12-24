import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { detailQueue } from "../src/art.js";
import { motion, resolutionController } from "../src/motion.js";

test("detail streaming is idempotent, limits concurrency and applies one upload per frame", async () => {
  let active = 0, peak = 0, frame = 0;
  const frames = [], queue = detailQueue(next => queueMicrotask(() => next(++frame)));
  for (let i = 0; i < 9; i++) queue.add(async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (i === 1) throw new Error("missing optional map");
    return () => frames.push(frame);
  });
  assert.equal(peak, 0);
  await Promise.all([queue.start(), queue.start()]);
  assert.equal(peak, 3);
  assert.deepEqual(frames, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("render poses interpolate the latest fixed tick without modifying simulation state", () => {
  const pose = motion("x"), sim = { x: 3, boost: false };
  pose.capture(sim);
  sim.x = 7;
  pose.capture(sim);
  sim.x = 11;
  sim.boost = true;
  assert.equal(pose.sample(sim, .25).x, 8);
  assert.equal(pose.sample(sim, .5).x, 9);
  assert.equal(pose.sample(sim, .5).boost, true);
  assert.equal(sim.x, 11);
  assert.equal(pose.sample({ x: -10 }, .5).x, -10);
});

test("resolution ignores a 60 Hz cap and recovers gradually after sustained overload", () => {
  const adjust = resolutionController(false);
  for (let i = 0; i < 300; i++) assert.equal(adjust(1 / 60), undefined);
  let resolution = 1;
  for (let i = 0; i < 300; i++) resolution = adjust(.032) ?? resolution;
  assert.equal(resolution, .7);
  for (let i = 0; i < 900; i++) resolution = adjust(1 / 144) ?? resolution;
  assert.equal(resolution, .75);
});

test("compressed fighters retain their skin, weight and animation channels", async () => {
  const clips = JSON.parse(await readFile("public/ironveil/anims.json", "utf8"));
  assert.equal(Object.keys(clips).length, 17);
  for (const id of ["kaelen", "nadia", "tariq", "vesper"]) {
    const data = await readFile("public/ironveil/" + id + ".glb");
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
    const bones = gltf.skins[0].joints.map(i => gltf.nodes[i].name.replace(/^mixamorig:/, ""));
    assert.ok(bones.length >= 65);
    for (const clip of Object.values(clips)) {
      assert.ok(clip.tracks.length && clip.tracks.every(t => bones.includes(t.name.split(".")[0])));
    }
    assert.ok(gltf.nodes.some(n => n.skin != null));
    for (const node of gltf.nodes.filter(n => n.skin != null)) {
      for (const { attributes } of gltf.meshes[node.mesh].primitives) {
        assert.ok(attributes.JOINTS_0 != null && attributes.WEIGHTS_0 != null);
      }
    }
  }
});

test("a measured display budget corrects modest sustained misses in half steps",()=>{
  const adjust=resolutionController(false);
  adjust.aim(1/60);
  let scale=1;
  for(let i=0;i<75;i++) scale=adjust(1/54,1/120)??scale;
  assert.equal(scale,.95);
  for(let i=0;i<320;i++) scale=adjust(1/60,1/120)??scale;
  assert.equal(scale,1);
});
