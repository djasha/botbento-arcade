import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createContactShadow } from "../../pbr-craft.js";
import { createToy } from "./toys.js";
import { course } from "./circuit.js";
import { makePodium, posePodium } from "./podium.js";

test("the finish photo keeps each driver clear of the result card when the screen rotates", () => {
  const view = new T.PerspectiveCamera(),
    scene = new T.Scene();
  const fleet = ["zip", "jet", "pop"].map((id) => ({
    car: createToy("#c04138", id),
    shadow: createContactShadow({ width: 1.55, length: 2.4 }),
  }));
  for (const two of [true, false]) {
    const stand = makePodium(scene, course(two ? "sofa" : "toast"), two, true);
    assert.equal(stand.visible, false, "the stand must not block the home straight");
    const count = stand.children.length;
    assert.ok(count > 0 && count <= 10);
    for (const [clientWidth, clientHeight] of [
      [1366, 768],
      [320, 568],
      [844, 390],
      [390, 844],
      [768, 1024],
      [568, 320],
    ]) {
      view.aspect = clientWidth / clientHeight;
      posePodium(stand, fleet, view, two, { clientWidth, clientHeight });
      view.updateMatrixWorld();
      assert.equal(stand.visible, true);
      assert.equal(stand.children.length, count);
      const left = [];
      for (const [i, { car, shadow }] of fleet.entries()) {
        assert.equal(car.visible, i === 0 || (i === 1 && two));
        assert.equal(shadow.visible, car.visible);
        if (!car.visible) continue;
        car.updateMatrixWorld();
        const point = car.getObjectByName("toy-driver").getWorldPosition(new T.Vector3()).project(view);
        const x = ((1 + point.x) * clientWidth) / 2,
          y = ((1 - point.y) * clientHeight) / 2;
        assert.ok(y > 44 && x > 0 && x < clientWidth, "driver inside the photo");
        if (clientHeight >= clientWidth) assert.ok(y < clientHeight * 0.4, "leave room below the car");
        else assert.ok(x < clientWidth * 0.49, "leave room beside the car");
        left.push(x);
      }
      if (two) assert.ok(left[0] < left[1], "P1 on the left of P2");
    }
  }
});
