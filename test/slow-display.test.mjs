import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { softwareRenderer, renderRatio } from "../src/display.js";

test("only identified software rasterizers use the automatic pixel ceiling",()=>{
  const gpu = value => ({getContext:()=>({getExtension:()=>({UNMASKED_RENDERER_WEBGL:1}),getParameter:k=>k===1?value:""})});
  for (const name of ["ANGLE (Google, Vulkan SwiftShader)","llvmpipe","softpipe","Microsoft Basic Render Driver"])
    assert.equal(softwareRenderer(gpu(name)),true);
  for (const device of [gpu("Apple M2 Pro"),gpu("ANGLE (NVIDIA)"),{getContext:()=>null},{getContext:()=>{throw Error()}}])
    assert.equal(softwareRenderer(device),false);
  const automatic = (software,preset,ratio=2)=>renderRatio(ratio,1366,768,software,preset);
  assert.ok(automatic(true,"auto") < .5);
  assert.equal(automatic(true,undefined),automatic(true,"auto"));
  assert.equal(automatic(false,"auto"),2);
  assert.equal(automatic(true,"high"),2);
  assert.equal(automatic(true,"low"),2);
  assert.equal(automatic(true,"auto",.22),.22);
});

test("repeated clamped game frames lower scale, a solitary hitch or suspension does not",async()=>{
  const source=readFileSync(new URL("../src/scene.js",import.meta.url),"utf8")
   .replace(/^import .* from .*;$/gm,"").replace(/import\.meta\.glob\([^)]*\)/,"{}");
  const { resolutionScale }=await import("data:text/javascript,"+encodeURIComponent(source));
  const rolling=resolutionScale(false);
  for (let i=0;i<240;i++) assert.equal(rolling(i === 50 ? .1 : 1/60),undefined);
  for (let i=0;i<80;i++) assert.equal(rolling(.4),undefined);
  const steps=Array.from({length:40},()=>rolling(.1)).filter(Boolean);
  assert.deepEqual(steps,[.9,.8,.7]);
});
