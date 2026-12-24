import test from "node:test";
import assert from "node:assert/strict";
import { resizeBuffer, watchDensity } from "../src/display.js";

test("resize sets dimensions and density together and skips identical drawing buffers", () => {
  const calls = [];
  let width = 960, height = 540, dpr = 1;
  const renderer = {
    getSize: size => size.set(width, height),
    getPixelRatio: () => dpr,
    setDrawingBufferSize(w,h,r) {
      calls.push([w,h,r]);
      width = w; height = h; dpr = r;
    },
  };
  resizeBuffer(renderer,960,540,1);
  resizeBuffer(renderer,960,540,1.35);
  resizeBuffer(renderer,960,540,1.35);
  resizeBuffer(renderer,1200,600,1);
  assert.deepEqual(calls,[[960,540,1.35],[1200,600,1]]);
});

test("density follows multiple displays, stops after disposal and keeps only one live listener", () => {
  const queries = [], changes = [];
  const host = {
    devicePixelRatio:1,
    matchMedia(value) {
      assert.equal(value, `(resolution: ${this.devicePixelRatio}dppx)`);
      const target = new EventTarget();
      queries.push(target);
      return target;
    },
  };
  const density = watchDensity(()=>changes.push(host.devicePixelRatio),host);
  host.devicePixelRatio = 2;
  queries[0].dispatchEvent(new Event("change"));
  queries[0].dispatchEvent(new Event("change"));
  host.devicePixelRatio = 1.25;
  density.check(500);
  queries[1].dispatchEvent(new Event("change"));
  density.dispose();
  host.devicePixelRatio = 1;
  density.check(1000);
  queries[2].dispatchEvent(new Event("change"));
  assert.deepEqual(changes,[2,1.25]);
  assert.equal(queries.length,3);
});
