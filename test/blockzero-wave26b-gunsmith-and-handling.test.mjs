import test from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { createPreview } from "../src/games/blockzero/preview.js";
import { buildGun, studioShot, studioSlot, _microNormal, _microRough } from "../src/games/blockzero/gunmodel.js";
import { createViewmodel, shellCases } from "../src/games/blockzero/viewmodel.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { cleanBuild, GUNS, SLOTS } from "../src/games/blockzero/weapons.js";

const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(setImmediate); };
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
const screen = box(0, 0, 1920, 1080), stage = box(710, 180, 1700, 780);
const holo = { optic: "holo", muzzle: "compensator", underbarrel: "foregrip", magazine: "extended" };

/** The real turntable, with the window's events collected so a test can send them. */
function gunsmith(t, options = {}) {
  const on = {}, old = [globalThis.addEventListener, globalThis.removeEventListener];
  globalThis.addEventListener = (type, fn) => (on[type] ??= new Set()).add(fn);
  globalThis.removeEventListener = (type, fn) => on[type]?.delete(fn);
  const theatre = { map: {}, post: { overlay: null }, renderer: null };
  const preview = createPreview({ theatre, canvas: { getBoundingClientRect: () => screen }, katana: async () => null, portraits: { get: async () => null }, ...options });
  let gone = false;
  const dispose = () => { if (!gone) { gone = true; preview.dispose(); } };
  t.after(() => { dispose(); [globalThis.addEventListener, globalThis.removeEventListener] = old; });
  const send = (type, event) => { for (const fn of [...on[type] ?? []]) fn({ type, ...event }); };
  const target = { closest: q => q.includes(".model") ? {} : null, setPointerCapture() {} };
  const point = (type, x, y = 400) => send(type, { button: 0, pointerId: 1, clientX: x, clientY: y, target });
  const press = action => send("click", { target: { closest: () => ({ dataset: { do: action } }) } });
  const run = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) preview.update(dt); };
  const show = extra => preview.show({ weapon: "bx14", build: cleanBuild("bx14", holo), camo: "factory", rect: stage, ...extra });
  const stand = preview.scene.children[0], range = () => preview.camera.position.distanceTo(look());
  // Where the lens points on the plane of the stand's axis.
  const look = () => { const d = new THREE.Vector3(); preview.camera.getWorldDirection(d); return preview.camera.position.clone().addScaledVector(d, -preview.camera.position.z / d.z); };
  return { preview, theatre, stand, on, point, press, run, show, dispose, range };
}
/** Drags to the right for some frames at a steady pace, then lets go. */
function flick(g, frames = 10, pace = 12) {
  g.point("pointerdown", 1000);
  for (let i = 1; i <= frames; i++) { g.point("pointermove", 1000 + i * pace); g.run(); }
  g.point("pointerup", 1000 + frames * pace);
}

test("a released gun keeps turning, slows down and goes back to a gentle sway", t => {
  const g = gunsmith(t); g.show(); g.run(90);
  flick(g); const from = g.stand.rotation.y;
  g.run(); const first = g.stand.rotation.y - from;
  assert.ok(first > .06, "no brake on release: " + first);
  let last = first, y = g.stand.rotation.y;
  for (let i = 0; i < 40; i++) { g.run(); const step = g.stand.rotation.y - y; assert.ok(step > 0 && step <= last + 1e-6, i + " " + step + " after " + last); last = step; y = g.stand.rotation.y; }
  assert.ok(y - from > .8, "it carries on: " + (y - from));
  g.run(240); let low = Infinity, high = -Infinity, most = 0; y = g.stand.rotation.y;
  for (let i = 0; i < 1200; i++) { g.run(); const now = g.stand.rotation.y; most = Math.max(most, Math.abs(now - y)); y = now; low = Math.min(low, y); high = Math.max(high, y); }
  assert.ok(high - low > .1 && high - low < .3, "sway " + (high - low)); assert.ok(most < .002, "slow " + most);
});

test("holding still before letting go leaves the gun where it was put", t => {
  const g = gunsmith(t); g.show(); g.run(90);
  g.point("pointerdown", 1000); for (let i = 1; i <= 10; i++) { g.point("pointermove", 1000 + i * 12); g.run(); }
  g.run(30); const held = g.stand.rotation.y; g.point("pointerup", 1120); g.run(10);
  assert.ok(Math.abs(g.stand.rotation.y - held) < .03);
});

test("taking hold of a swaying or spinning gun never makes it jump", t => {
  const g = gunsmith(t); g.show(); g.run(224); let y = g.stand.rotation.y;
  g.point("pointerdown", 1000); g.run(); assert.ok(Math.abs(g.stand.rotation.y - y) < 1e-9, "from the sway"); g.point("pointerup", 1000);
  flick(g); g.run(8); y = g.stand.rotation.y;
  g.point("pointerdown", 900); g.run(20); assert.ok(Math.abs(g.stand.rotation.y - y) < .02, "from a spin"); g.point("pointerup", 900);
});

test("reduced motion has no momentum, sway or float, and cuts straight to a slot", t => {
  const g = gunsmith(t, { motion: false }); g.show(); g.run(2); const start = g.stand.rotation.y, eye = g.preview.camera.position.clone();
  g.run(300); assert.equal(g.stand.rotation.y, start); assert.equal(g.stand.position.y, 0); assert.ok(eye.equals(g.preview.camera.position));
  flick(g); g.run(); const put = g.stand.rotation.y; assert.ok(Math.abs(put - start - 1.2) < 1e-9);
  g.run(60); assert.equal(g.stand.rotation.y, put);
  g.show({ focus: "muzzle" }); g.run(); const cut = g.preview.camera.position.clone(); g.run(60); assert.ok(cut.distanceTo(g.preview.camera.position) < 1e-9);
});

test("each slot has its own framing, reached smoothly and by the shortest way", t => {
  const g = gunsmith(t); g.show(); g.run(240); const wide = g.range(), seen = new Set([g.stand.rotation.y.toFixed(1)]);
  for (const slot of ["optic", "muzzle", "underbarrel", "mag"]) {
    g.show({ focus: slot }); let y = g.stand.rotation.y, z = g.preview.camera.position.z;
    for (let i = 0; i < 240; i++) {
      g.run(); const now = g.preview.camera.position.z;
      assert.ok(Math.abs(g.stand.rotation.y - y) < .16 && Math.abs(now - z) < .15, slot + " jumps in frame " + i); y = g.stand.rotation.y; z = now;
    }
    assert.ok(g.range() < wide * .6, slot + " is a close-up"); seen.add(y.toFixed(1));
  }
  assert.ok(seen.size >= 4, [...seen].join());
  g.show({ focus: "camo" }); g.run(300); assert.ok(g.range() > wide * .8 && g.range() < wide * 1.02, "finishes get the whole gun");
});

test("the menu's own buttons drive the focus, and swapping a part keeps the player's angle", t => {
  const g = gunsmith(t); g.show(); g.run(240); const wide = g.range(), turn = g.stand.rotation.y;
  g.press("pane:parts"); g.show(); g.run(240); assert.ok(g.range() < wide * .6 && g.stand.rotation.y < turn - .8, "optic, seen from behind the glass");
  g.press("fit:muzzle"); g.show(); g.run(240); assert.ok(g.stand.rotation.y > turn, "muzzle turned forward");
  g.point("pointerdown", 1000); g.point("pointermove", 1050); g.run(30); g.point("pointerup", 1050); g.run(120); const mine = g.stand.rotation.y;
  const build = cleanBuild("bx14", { ...holo, muzzle: "suppressor" }); g.show({ build }); g.run(120); assert.ok(Math.abs(g.stand.rotation.y - mine) < .12, "angle kept");
  g.press("pane:finishes"); g.show({ build }); g.run(300); assert.ok(g.range() > wide * .7);
  g.press("pane:guns"); g.show(); g.run(300); assert.ok(Math.abs(g.range() - wide) < .02);
});

test("the whole gun stays inside the free area while it sways", t => {
  const g = gunsmith(t), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (const weapon of GUNS) for (const focus of [null, "camo"]) {
    g.show({ weapon, build: cleanBuild(weapon, holo), focus }); g.run(200); let low = 1920, high = 0;
    for (let i = 0; i < 16; i++) {
      g.run(60); g.preview.scene.updateMatrixWorld(true); g.preview.camera.updateMatrixWorld(true);
      g.stand.traverse(o => { if (!o.isMesh || !o.visible) return; o.geometry.boundingBox ?? o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox;
        for (let c = 0; c < 8; c++) { p.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld); const x = (q.copy(p).project(g.preview.camera).x + 1) * 960; low = Math.min(low, x); high = Math.max(high, x); } });
    }
    assert.ok(low > stage.left - 25 && high < stage.right + 25, `${weapon} ${focus}: ${low | 0} to ${high | 0}`);
  }
});

test("no gun reaches the lens in any shot", t => {
  const g = gunsmith(t), p = new THREE.Vector3();
  for (const weapon of GUNS) for (const focus of [null, ...SLOTS, "camo"]) {
    g.show({ weapon, build: cleanBuild(weapon, { magazine: "extended" }), focus }); g.run(300);
    g.preview.scene.updateMatrixWorld(true); g.preview.camera.updateMatrixWorld(true);
    let near = -Infinity;
    g.stand.traverse(m => { if (!m.isMesh || !m.visible) return; const at = m.geometry.attributes.position; for (let i = 0; i < at.count; i += 3) near = Math.max(near, p.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).applyMatrix4(g.preview.camera.matrixWorldInverse).z); });
    assert.ok(near < -g.preview.camera.near * 1.5, weapon + " " + focus + " " + near);
  }
});

test("shots are finite for every gun and unknown slots fall back to the whole gun", () => {
  assert.equal(studioSlot("mag"), "magazine"); for (const odd of [undefined, null, "overview", "toString", "stock"]) assert.equal(studioSlot(odd), null);
  for (const id of GUNS) {
    const gun = buildGun(null, id, cleanBuild(id, holo), { rig: lightRig(), sheen: 1 });
    for (const slot of [...SLOTS, "mag"]) { const shot = studioShot(gun, slot); assert.ok(shot.span > .1 && [...shot.at, shot.turn, shot.pitch].every(Number.isFinite), id + " " + slot); }
    for (const slot of ["camo", null]) { const shot = studioShot(gun, slot); assert.equal(shot.at, null); assert.equal(shot.span, null); }
    gun.dispose();
  }
});

test("a close-up is drawn across the whole view and stays composed for the free area", t => {
  const g = gunsmith(t); g.show({ focus: "optic" }); g.run(300);
  const { x, y, width, height } = g.theatre.post.overlay; assert.deepEqual([x, y, width, height], [0, 0, 1920, 1080]);
  // The point the stand looks at lands in the middle of the free area.
  const d = new THREE.Vector3(); g.preview.camera.updateMatrixWorld(true); g.preview.camera.getWorldDirection(d); d.multiplyScalar(.6).add(g.preview.camera.position).project(g.preview.camera);
  assert.ok(Math.abs((d.x + 1) / 2 * 1920 - 1205) < 1 && Math.abs((1 - d.y) / 2 * 1080 - 480) < 1, d.toArray().join());
});

test("warm key and cool rim light the gun, and the operators get their own light back", t => {
  const g = gunsmith(t), lamps = () => g.preview.scene.children.filter(o => o.isDirectionalLight);
  const read = () => JSON.stringify([g.preview.scene.environmentIntensity, ...lamps().map(l => [l.color.getHex(), l.intensity, ...l.position.toArray()])]);
  const hero = { look: 0, gun: "bx14", build: holo, camo: "factory", hero: stage, rect: screen }, operator = { look: 0, gun: "bx14", build: holo, camo: "factory", rect: stage };
  g.preview.show(hero); const street = read(); g.preview.show(operator); const room = read(); assert.notEqual(street, room);
  g.show(); const studio = read(), [key, , rim] = lamps(); assert.ok(![street, room].includes(studio));
  assert.ok(key.color.r > key.color.b && key.position.z > 0, "warm, from the front"); assert.ok(rim.color.b > rim.color.r && rim.position.z < 0 && rim.position.y > 0, "cool, from behind");
  g.preview.show(hero); assert.equal(read(), street); g.show(); g.preview.show(operator); assert.equal(read(), room);
  // What the operators had before the Gunsmith had a rig of its own.
  assert.deepEqual(JSON.parse(room), [.92, [0xffdcaf, 4.2, -2.4, 3, 2.4], [0xbfd8e6, 1.08, 2.5, .6, 3], [0x60d9ff, 6.7, 3, 1.4, -2.6], [0xffab58, 3.9, -3, .4, -5.2]]);
  assert.deepEqual(JSON.parse(street), [.8, [0xffc68b, 4.35, -2.4, 3, 2.4], [0xbfd8e6, .87, 2.5, .6, 3], [0x4cdfff, 8.2, 3, 1.4, -2.6], [0xff973e, 3.6, -3, .4, -5.2]]);
});

test("the studio sheen is a Gunsmith-only uniform and the grain is filtered", () => {
  const map = new THREE.Texture(), root = new THREE.Group(), body = new THREE.Group(); body.name = "body"; root.add(body);
  body.add(new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .4), new THREE.MeshStandardMaterial({ map })));
  const sheen = options => { const gun = buildGun({ bx14: root }, "bx14", cleanBuild("bx14"), { rig: lightRig(), ...options }); let value; gun.root.traverse(m => { value ??= m.material?.userData?.uniforms?.uSheen?.value; }); gun.dispose(); return value; };
  assert.equal(sheen({}), 0); assert.equal(sheen({ sheen: 1 }), 1);
  for (const t of [_microNormal, _microRough]) { assert.equal(t.minFilter, THREE.LinearMipmapLinearFilter); assert.equal(t.generateMipmaps, true); }
  // The shader centres the grain on this mean, so a match keeps its overall gloss.
  const { data } = _microRough.image; let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i];
  assert.ok(Math.abs(sum / (data.length / 4) / 255 - .53) < .04, "mean " + sum / (data.length / 4) / 255);
});

/** Stands in for the streamed model: same frame, same userData. */
function forged(log) {
  return async () => {
    const root = new THREE.Group(), steel = new THREE.Mesh(new THREE.BoxGeometry(.02, .05, .92).translate(0, 0, -.34), new THREE.MeshStandardMaterial());
    root.name = "thermal katana"; root.add(steel); log.made++;
    root.userData.pulse = (time, motion) => { log.pulse = [time, motion]; }; root.userData.dispose = () => { log.freed++; root.removeFromParent(); };
    return root;
  };
}
test("the melee slot shows the katana, turns like a gun and frees it on the way out", async t => {
  const log = { made: 0, freed: 0 }, g = gunsmith(t, { katana: forged(log) }), blade = () => g.stand.getObjectByName("thermal katana");
  g.show(); g.run(10); assert.equal(log.made, 0, "nothing is decoded for a gun");
  for (const view of [{ weapon: "melee" }, { weapon: "katana" }, { melee: true }]) {
    g.preview.show({ rect: stage, ...view }); await settle(); g.run(30); assert.ok(blade(), JSON.stringify(view)); assert.equal(g.stand.children.length, 1);
  }
  assert.equal(log.made, 1, "three names, one slot"); assert.equal(log.pulse[1], 1);
  const middle = new THREE.Box3().setFromObject(g.stand).getCenter(new THREE.Vector3()); assert.ok(middle.length() < .02, "centred");
  const y = g.stand.rotation.y; flick(g); g.run(30); assert.ok(g.stand.rotation.y - y > 1.2);
  g.show(); g.run(5); assert.equal(blade(), undefined); assert.equal(log.freed, 1);
  // Leaving before it arrives must not put it on the stand or leak it.
  g.preview.show({ melee: true, rect: stage }); g.show(); await settle(); g.run(2); assert.equal(blade(), undefined); assert.equal(log.freed, log.made);
  g.preview.show({ melee: true, rect: stage }); await settle(); g.dispose(); assert.equal(log.freed, log.made);
  assert.equal(Object.values(g.on).reduce((n, s) => n + s.size, 0), 0, "every listener is gone");
});
for (const [name, katana] of [["an offline", async () => null], ["a lost", async () => { throw Error("404"); }]])
  test(name + " katana leaves a knife on the turntable", async t => {
    const g = gunsmith(t, { katana }); g.preview.show({ melee: true, rect: stage }); await settle(); g.run(30);
    const knife = g.stand.getObjectByName("melee fallback"); assert.ok(knife); let freed = 0, parts = 0;
    knife.traverse(m => { if (m.isMesh) { parts++; m.geometry.addEventListener("dispose", () => freed++); } }); g.dispose(); assert.ok(parts > 0); assert.equal(freed, parts);
  });

// First person ---------------------------------------------------------------
function hands(t, id = "bx14", build = {}) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9); camera.sunDir = new THREE.Vector3(0, 1, 0);
  const model = createViewmodel({ sunDir: camera.sunDir, sunColor: [1, 1, 1], katana: async () => null });
  let gone = false; const dispose = () => { if (!gone) { gone = true; model.dispose(); } }; t?.after(dispose);
  model.equip([{ id, build: cleanBuild(id, build) }]);
  const view = { gun: id, knife: false, visible: true, grounded: true, ads: 0, sprint: 0, speed: 0, slide: 0, throwing: 0, melee: 0, mantle: 0, blocked: 0,
    lookX: 0, lookY: 0, shade: 1, indoor: 0, strafe: 0, time: 0, reload: 0, swap: 0, mag: 20, motion: 1 };
  const step = (n = 1, change = {}) => { Object.assign(view, change); for (let i = 0; i < n; i++) { view.time += 1 / 60; model.update(1 / 60, view, camera); } };
  step(30);
  return { model, view, step, camera, dispose, cases: model.scene.getObjectByName("spent cases"), wisp: model.root.getObjectByName("barrel heat") };
}
/** Where each live case is. */
function flying({ cases }) {
  const out = [], m = new THREE.Matrix4(); if (!cases.visible) return out;
  for (let i = 0; i < cases.count; i++) { cases.getMatrixAt(i, m); if (m.elements.some((v, n) => n < 12 && v)) out.push(new THREE.Vector3().setFromMatrixPosition(m)); }
  return out;
}
const attitude = h => h.model.gun.root.quaternion.clone();

test("sprinting cants the gun to a high ready and swings it from foot to foot", t => {
  const h = hands(t), hip = attitude(h); h.step(1, { sprint: 1, speed: 7 }); const once = attitude(h).angleTo(hip); h.step(60);
  const bore = new THREE.Vector3(0, 0, -1).applyQuaternion(attitude(h)), side = new THREE.Vector3(1, 0, 0).applyQuaternion(attitude(h));
  assert.ok(once < .3, "it swings up, " + once); assert.ok(bore.y > .3 && bore.x < -.3, "muzzle up and inboard " + bore.toArray()); assert.ok(side.y > .2, "canted " + side.toArray());
  let low = Infinity, high = -Infinity; for (let i = 0; i < 90; i++) { h.step(); low = Math.min(low, h.model.gun.root.position.y); high = Math.max(high, h.model.gun.root.position.y); }
  assert.ok(high - low > .008 && high - low < .06, "weight " + (high - low));
});
test("a slow walk, a reload, a throw and a melee never cant it", t => {
  const h = hands(t); h.step(60, { sprint: .12, speed: 5 }); assert.ok(Math.abs(h.model.gun.root.rotation.y) < .02);
  const plain = hands(t); for (const pose of [{ reload: .5 }, { throwing: .5 }, { melee: .5 }]) {
    h.step(60, { sprint: 1, speed: 7, reload: 0, throwing: 0, melee: 0, ...pose }); plain.step(60, { sprint: 0, speed: 7, reload: 0, throwing: 0, melee: 0, ...pose });
    assert.ok(attitude(h).angleTo(attitude(plain)) < .12, JSON.stringify(pose) + attitude(h).angleTo(attitude(plain)));
  }
});
test("fire is on target in the same frame, and aiming is within a tenth of a second", t => {
  const h = hands(t); h.step(60, { sprint: 1, speed: 7 }); h.model.fire(); h.step(); assert.ok(Math.abs(h.model.gun.root.rotation.y) < .06, "yaw " + h.model.gun.root.rotation.y);
  h.step(60); assert.ok(h.model.gun.root.rotation.y > .3, "back to the carry"); h.step(6, { ads: .3 });
  assert.ok(Math.abs(h.model.gun.root.rotation.y) < .06, "yaw " + h.model.gun.root.rotation.y);
});

test("sights stay on the crosshair through a long burst for every optic", t => {
  for (const optic of ["iron", "holo", "reflex"]) {
    const h = hands(t, "bx14", { optic }); h.step(60, { ads: 1 }); const p = new THREE.Vector3(), rest = h.model.gun.root.position.z; let kick = 0;
    for (let i = 0; i < 180; i++) {
      if (i < 120 && i % 5 === 0) h.model.fire(); h.step(); const { root, sight } = h.model.gun; p.fromArray(sight).applyQuaternion(root.quaternion).add(root.position);
      assert.ok(Math.hypot(p.x, p.y) < 1e-6, optic + " sight leaves the middle"); assert.ok(Math.abs(root.rotation.x) + Math.abs(root.rotation.y) < 1e-6 && Math.abs(root.rotation.z) < .12, optic + " roll " + root.rotation.z);
      kick = Math.max(kick, root.position.z - rest); assert.ok(root.position.z > rest - .004, "never springs forward past rest");
    }
    assert.ok(kick > .004 && kick < .05, optic + " kick " + kick); assert.ok(Math.abs(h.model.gun.root.position.z - rest) < 5e-4, "settled");
  }
});
test("one aimed shot is back at rest within a fifth of a second", t => {
  const h = hands(t); h.step(90, { ads: 1 }); const rest = h.model.gun.root.position.z; h.model.fire(); let peak = 0; for (let i = 0; i < 4; i++) { h.step(); peak = Math.max(peak, h.model.gun.root.position.z - rest); }
  h.step(8); assert.ok(peak > .004 && h.model.gun.root.position.z - rest < peak * .2, peak + " then " + (h.model.gun.root.position.z - rest));
});

test("each shot throws one spinning case up and to the right, clear of the sight and the lens", t => {
  for (const ads of [0, 1]) {
    const h = hands(t); h.step(60, { ads }); assert.equal(h.cases.visible, false); h.model.fire(); h.step(); assert.equal(h.cases.visible, true); h.step();
    let [at] = flying(h), top = at.y; const from = at.clone(); assert.equal(flying(h).length, 1);
    while (h.cases.visible) { h.step(); const next = flying(h)[0]; if (!next) break; assert.ok(next.x > at.x, "always outward"); assert.ok(next.z < -.1, "in front of the lens"); top = Math.max(top, next.y); at = next; }
    assert.ok(from.x > .015, "right of the bore"); assert.ok(top > from.y + .025 && at.y < from.y - .2, "an arc: " + [from.y, top, at.y]); assert.equal(h.cases.visible, false);
  }
});
test("cases fall in the world, so a turn of the head leaves them behind", t => {
  const h = hands(t); h.model.fire(); h.step(3); const [before] = flying(h); h.camera.rotation.y = .5; h.camera.updateMatrixWorld(); h.step(); const [after] = flying(h); assert.ok(before.distanceTo(after) < .06);
});
test("a fixed pool of twelve serves any rate of fire", t => {
  const h = hands(t), matrices = h.cases.instanceMatrix.array; assert.equal(h.cases.count, 12);
  for (let i = 0; i < 200; i++) { h.model.fire(); h.step(); assert.ok(flying(h).length <= 12); } assert.equal(h.cases.instanceMatrix.array, matrices); assert.ok(matrices.every(Number.isFinite));
  h.step(1, { visible: false }); assert.equal(h.cases.visible, false); h.step(1, { visible: true }); assert.equal(flying(h).length, 0, "nothing left over after a death");
});
test("the rail, the launcher and the blade throw nothing; pumps and bolts wait for the stroke", t => {
  for (const id of GUNS) {
    const h = hands(t, id); h.model.fire(); h.step(3); const now = h.cases.visible; let ever = now; for (let i = 0; i < 60; i++) { h.step(); ever ||= h.cases.visible; }
    const none = id === "kestrel77" || id === "gl40", late = ["breach12", "longbow", "scout"].includes(id); assert.equal(ever, !none, id); assert.equal(now, !none && !late, id + " timing");
  }
  const h = hands(t); h.step(5, { knife: true, melee: .6 }); assert.equal(h.cases.visible, false);
});
test("the world's own case takes over outside the frame", t => {
  const h = hands(t), out = new THREE.Vector3();
  for (const aspect of [16 / 9, 21 / 9, .5]) for (const ads of [0, 1]) {
    h.camera.aspect = aspect; h.camera.updateProjectionMatrix(); h.camera.updateMatrixWorld(true); h.step(40, { ads });
    h.model.point("eject", out, h.camera).project(h.camera); assert.ok(out.x > 1, aspect + " " + ads + " " + out.x);
    h.model.point("muzzle", out, h.camera).project(h.camera); assert.ok(Math.abs(out.x) < 1, "the muzzle stays put");
  }
});

test("a barrel smokes after five quick shots, for under two seconds, and never while aiming", t => {
  const h = hands(t), burst = n => { for (let i = 0; i < n; i++) { h.model.fire(); h.step(5); } };
  burst(4); h.step(20); assert.equal(h.wisp.visible, false, "four are not enough");
  h.step(60); for (let i = 0; i < 8; i++) { h.model.fire(); h.step(30); } assert.equal(h.wisp.visible, false, "slow fire keeps it cool");
  h.step(60); burst(6); h.step(20); assert.equal(h.wisp.visible, true); const heat = h.wisp.material.uniforms.heat.value; assert.ok(heat.y > .5);
  const muzzle = new THREE.Vector3().fromArray(h.model.gun.muzzle).applyQuaternion(h.model.gun.root.quaternion).add(h.model.gun.root.position); assert.ok(h.wisp.position.distanceTo(muzzle) < 1e-6);
  h.step(1, { ads: 1 }); assert.equal(h.wisp.visible, false); h.step(1, { ads: 0 }); assert.equal(h.wisp.visible, true);
  let frames = 0; while (h.wisp.visible && frames < 200) { h.step(); frames++; } assert.ok(frames > 60 && frames < 108, frames + " frames");
  burst(6); h.step(10); h.step(1, { visible: false }); h.step(1, { visible: true }); assert.equal(h.wisp.visible, false);
});

test("twelve cases in the air allocate nothing", t => {
  setFlagsFromString("--expose-gc"); const gc = runInNewContext("gc"), pool = shellCases(), at = new THREE.Vector3(0, 0, -.4), way = new THREE.Vector3(1, 1, 0), turn = new THREE.Quaternion();
  // A step of no time keeps all of them flying, so every pass does the full work.
  for (let i = 0; i < 12; i++) pool.eject(at, way, turn, 1); const batch = () => { for (let i = 0; i < 40000; i++) pool.step(0); };
  batch(); batch(); let least = Infinity; for (let i = 0; i < 10 && least >= .5; i++) { gc(); const before = process.memoryUsage().heapUsed; batch(); least = Math.min(least, (process.memoryUsage().heapUsed - before) / 40000); }
  t.diagnostic(least.toFixed(3) + " bytes a frame"); assert.equal(pool.mesh.visible, true); assert.ok(least < .5, least + " bytes a frame"); pool.dispose();
});
test("a long fire fight adds no objects, buffers or uniforms to the view", t => {
  const h = hands(t), census = () => { const out = new Set(); h.model.scene.traverse(o => { out.add(o); if (o.geometry) { out.add(o.geometry); for (const a of Object.values(o.geometry.attributes)) out.add(a.array ?? a.data.array); } if (o.material) { out.add(o.material); for (const u of Object.values(o.material.uniforms ?? {})) out.add(u); } }); return out; };
  const before = census(), heat = h.wisp.material.uniforms.heat.value; for (let i = 0; i < 900; i++) { if (i % 90 < 45 && i % 5 === 0) h.model.fire(); h.step(); }
  const after = census(); assert.equal(after.size, before.size); for (const o of after) assert.ok(before.has(o)); assert.equal(h.wisp.material.uniforms.heat.value, heat);
});

test("every new buffer and material is freed once with the view", t => {
  const h = hands(t), freed = []; for (const o of [h.cases, h.cases.geometry, h.cases.material, h.wisp.geometry, h.wisp.material]) o.addEventListener("dispose", () => freed.push(o));
  h.model.fire(); h.step(2); h.dispose(); assert.equal(freed.length, 5); assert.equal(new Set(freed).size, 5);
});
