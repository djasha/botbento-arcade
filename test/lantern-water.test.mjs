import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { sea } from "../src/lantern/sea.js";

const combos = [0, 1, 2].flatMap((world) =>
  [4, 5, 6].flatMap((size) =>
    [false, true].flatMap((reduced) =>
      [true, false].map((high) => ({ world, size, reduced, high })),
    ),
  ),
);

const label = (c) =>
  `world ${c.world} size ${c.size} ${c.reduced ? "reduced" : "normal"} ${c.high ? "high" : "low"}`;

function build(c, root = new T.Group()) {
  const tick = sea(root, c);
  const group = root.children[root.children.length - 1];
  const water = group.getObjectByName("lantern-sea-surface");
  const glints = group.getObjectByName("lantern-sea-glints");
  return { root, tick, group, water, glints };
}

const isFiniteArray = (arr) => Array.from(arr).every(Number.isFinite);

test("sea builds finite surface and glint geometry for every world, size and quality", () => {
  for (const c of combos) {
    const { water, glints, group } = build(c);
    assert.equal(group.name, "lantern-sea", label(c));
    assert.ok(Number.isFinite(water.position.y), label(c));
    assert.ok(
      isFiniteArray(water.geometry.attributes.position.array),
      label(c),
    );
    assert.ok(
      isFiniteArray(glints.geometry.attributes.position.array),
      label(c),
    );
    assert.ok(isFiniteArray(glints.geometry.attributes.aSize.array), label(c));
  }
});

test("glints stay outside the island play area", () => {
  for (const c of combos) {
    const { glints } = build(c);
    const half = c.size / 2;
    const pos = glints.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      const outside = Math.max(Math.abs(pos[i]), Math.abs(pos[i + 2])) > half;
      assert.ok(outside, `${label(c)} glint ${i / 3} inside play area`);
    }
  }
});

test("completion is clamped to 0..1 in every shader uniform set", () => {
  const cases = [
    [5, 0],
    [5, 1],
    [5, 2.5],
    [5, -4],
    [5, Number.NaN],
  ];
  for (const c of combos) {
    const { tick, water, glints } = build(c);
    for (const [t, comp] of cases) {
      tick(t, comp);
      const expected = Number.isFinite(comp)
        ? Math.min(1, Math.max(0, comp))
        : 0;
      assert.equal(
        water.material.uniforms.uCompletion.value,
        expected,
        label(c),
      );
      assert.equal(
        glints.material.uniforms.uCompletion.value,
        expected,
        label(c),
      );
    }
  }
});

test("each call owns its objects: no shared or leaked scene state", () => {
  const shared = new T.Group();
  const a = build({ world: 1, size: 5, reduced: false, high: true }, shared);
  const b = build({ world: 2, size: 4, reduced: true, high: false }, shared);
  assert.equal(shared.children.length, 2);
  assert.notEqual(a.water.material, b.water.material);
  assert.notEqual(a.glints.geometry, b.glints.geometry);
  a.tick(3, 1);
  b.tick(7, 0);
  assert.equal(a.water.material.uniforms.uCompletion.value, 1);
  assert.equal(b.water.material.uniforms.uCompletion.value, 0);
  assert.equal(a.water.material.uniforms.uTime.value, 3);
  assert.equal(b.water.material.uniforms.uTime.value, 7 * 0.06);
  // Rebuilding with no root must not throw or touch other scenes.
  assert.doesNotThrow(() => sea(null, { world: 0, size: 5 }));
  assert.equal(shared.children.length, 2);
});
