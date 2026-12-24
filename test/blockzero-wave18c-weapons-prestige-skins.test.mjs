// Wave 18C: Kestrel-77, Pulse-99 and four prestige finishes.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import * as wire from "../worker/fps-protocol.js";
import { weaponStats } from "../worker/fps-room.js";
import { mergeProfile } from "../worker/fps-profile.js";
import { ATTACHMENTS, GUNS, PRIMARIES, SLOTS, WEAPONS, WEAPON_ORDER, allows, byClass, cleanLoadout, damageAt, defaultBuild, defaultLoadout, gunAt, kick, packBuild, spreadOf, tune, unpackBuild, wireId } from "../src/games/blockzero/weapons.js";
import { ARMS, armOf } from "../src/games/blockzero/arms.js";
import { buildGun, carriedGun } from "../src/games/blockzero/gunmodel.js";
import { gunIcon } from "../src/games/blockzero/icons.js";
import { primaryAllowed, slotAllowed } from "../src/games/blockzero/rules.js";
import { ACHIEVEMENTS, CAMOS, STATS, unlocked } from "../src/games/blockzero/awards.js";
import { drawFinish, drawGlow, finishMaps } from "../src/games/blockzero/finishes.js";
import { createProfile } from "../src/games/blockzero/profile.js";
import { createCollision } from "../src/games/blockzero/collision.js";
import { BTN, TICK, createMatch } from "../src/games/blockzero/sim.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";

const NEW = ["kestrel77", "pulse99"], ID = { kestrel77: 17, pulse99: 18 };
const FINISHES = ["verdant_cyber", "solar_chrome", "sakura_neon", "alquds_gold"];
const near = (a, b, slack = 1e-9, note) => assert.ok(Math.abs(a - b) <= slack, `${note ?? ""} ${a} is not ${b}`);
const paintOf = id => CAMOS.find(c => c.id === id);
/** Every fitting combination the Gunsmith offers for a gun. */
const buildsOf = id => SLOTS.reduce((list, slot) => list.flatMap(b => ATTACHMENTS[slot].filter(a => allows(id, slot, a.id)).map(a => ({ ...b, [slot]: a.id }))), [{}]);

// Ids and stats ---------------------------------------------------------------
test("ids 0 to 16 keep their guns and the two new ones follow", () => {
  assert.deepEqual(WEAPON_ORDER.slice(0, 17), ["bx14", "koi9", "breach12", "longbow", "m9", "vectors", "sunbird", "scout", "magnum", "tern", "osprey", "wasp", "nightjar", "gale12", "heron", "knife", "gl40"]);
  assert.equal(wireId("knife"), 15); assert.equal(wire.KNIFE, 15); assert.equal(wireId("gl40"), 16); assert.equal(wire.GL40, 16);
  assert.equal(WEAPON_ORDER.length, 19); assert.equal(gunAt(15), undefined); assert.equal(gunAt(19), undefined);
  for (const id of NEW) { assert.equal(wireId(id), ID[id]); assert.equal(gunAt(ID[id]), id); assert.ok(PRIMARIES.includes(id)); }
  assert.deepEqual(GUNS.slice(-3), ["gl40", ...NEW]); assert.ok(byClass("mk").includes("kestrel77")); assert.deepEqual(byClass("hvy"), ["gl40", "pulse99"]);
});

test("both guns carry the agreed stats", () => {
  const spec = {
    kestrel77: { name: "Kestrel-77", class: "mk", rpm: 310, head: 132, damage: 58, lower: 36, auto: false, mag: 16, reserve: 96, reload: 2.15, empty: 2.5, ads: .24, adsFov: .46, falloff: [68, 155], minDamage: .86 },
    pulse99: { name: "Pulse-99", class: "hvy", rpm: 680, head: 62, damage: 30, lower: 19, auto: true, mag: 65, reserve: 195, reload: 3.1, empty: 3.55, ads: .29, adsFov: .78, falloff: [34, 82], minDamage: .76, move: .91, adsMove: .52, optic: "holo" },
  };
  for (const id of NEW) {
    for (const [k, v] of Object.entries(spec[id])) assert.deepEqual(WEAPONS[id][k], v, id + " " + k);
    // Nothing a launcher or shotgun has, and no field the other guns fill in left out.
    assert.equal(WEAPONS[id].launcher, undefined); assert.equal(WEAPONS[id].pellets, 1);
    for (const k of Object.keys(WEAPONS.heron)) assert.notEqual(WEAPONS[id][k], undefined, id + " has no " + k);
    assert.match(WEAPONS[id].recoil.path, /^[a-g]+$/);
  }
  assert.ok(["acog", "reflex"].includes(WEAPONS.kestrel77.optic));
});

test("damage follows the falloff, and each gun fills its role", () => {
  const k = tune("kestrel77"), p = tune("pulse99");
  assert.deepEqual([damageAt(k, "head", 0), damageAt(k, "upper", 68), damageAt(k, "lower", 0), damageAt(k, "head", 200), damageAt(k, "upper", 200)], [132, 58, 36, 114, 50]);
  assert.deepEqual([damageAt(p, "head", 0), damageAt(p, "upper", 34), damageAt(p, "lower", 0), damageAt(p, "head", 200), damageAt(p, "upper", 200)], [62, 30, 19, 47, 23]);
  near(k.interval, 60 / 310); near(p.interval, 60 / 680);
  // Two chest hits at any range for the marksman rifle.
  assert.ok(2 * damageAt(k, "upper", 500) >= 100);
  // The recoil climbs far more than it drifts, and least sideways for the machine gun.
  const drift = s => { let yaw = 0, worst = 0, pitch = 0; for (let n = 0; n < s.mag; n++) { const [a, b] = kick(s, n, 1); assert.ok(a > 0); pitch += a; yaw += b; worst = Math.max(worst, Math.abs(yaw)); } return worst / pitch; };
  assert.ok(drift(k) < .1, "kestrel drifts " + drift(k)); assert.ok(drift(p) < .1, "pulse drifts " + drift(p)); assert.ok(p.recoil.yaw <= Math.min(...byClass("ar").map(id => WEAPONS[id].recoil.yaw)));
  for (const s of [k, p]) assert.ok(spreadOf(s, { ads: 1 }) < spreadOf(s, {}) / 10);
});

test("every fitting packs, comes back the same and gives finite stats", () => {
  for (const id of NEW) {
    const all = buildsOf(id), packed = new Set(); assert.ok(all.length > 100, id + " " + all.length);
    for (const b of all) {
      const bits = packBuild(b), s = tune(id, b); packed.add(bits); assert.deepEqual(unpackBuild(id, bits), b);
      for (const v of [s.ads, s.reload, s.empty, s.hip, s.recoil.pitch, s.recoil.yaw, s.interval, ...s.falloff]) assert.ok(Number.isFinite(v) && v > 0);
      assert.ok(Number.isInteger(s.mag) && s.mag >= WEAPONS[id].mag);
    }
    assert.equal(packed.size, all.length); assert.ok(allows(id, "optic", WEAPONS[id].optic)); assert.ok(!allows(id, "muzzle", "heavy"));
  }
  assert.equal(allows("kestrel77", "underbarrel", "laser"), false); assert.ok(allows("pulse99", "underbarrel", "laser"));
  const l = cleanLoadout({ primary: "kestrel77", builds: { kestrel77: { optic: "scope", underbarrel: "laser" } } }); assert.equal(l.primary, "kestrel77"); assert.equal(l.builds.kestrel77.optic, "scope"); assert.equal(l.builds.kestrel77.underbarrel, "none");
});

test("playlist rules: the Kestrel joins snipers, both play everywhere else they should", () => {
  assert.ok(primaryAllowed("snipers", 17)); assert.ok(!primaryAllowed("snipers", 18)); assert.ok(slotAllowed("snipers", 17)); assert.ok(!slotAllowed("snipers", 18));
  for (const id of [17, 18]) { assert.ok(primaryAllowed("all", id)); assert.ok(slotAllowed("all", id)); assert.ok(!primaryAllowed("cqc", id)); for (const mode of ["pistols", "knives"]) assert.ok(!slotAllowed(mode, id)); }
  assert.deepEqual(WEAPON_ORDER.map((_, i) => i).filter(i => i < 17 && primaryAllowed("snipers", i)), [3, 7, 14]); assert.deepEqual(WEAPON_ORDER.map((_, i) => i).filter(i => primaryAllowed("cqc", i)), [1, 2, 11, 12, 13]);
});

// worker/fps-protocol.js belongs to Wave 18A. These start by themselves once it knows the ids.
const online = wire.validBuild(17, 4, packBuild(defaultBuild("kestrel77")), 0) ? false : "waits for ids 17 and 18 in worker/fps-protocol.js";
test("the room accepts the same fittings and uses the same numbers", { skip: online }, () => {
  for (const id of NEW) {
    const legal = new Set(buildsOf(id).map(packBuild));
    for (let bits = 0; bits < 4096; bits++) assert.equal(wire.validBuild(ID[id], 4, bits, 0), legal.has(bits), id + " " + bits);
    for (const b of buildsOf(id)) assert.ok(weaponStats(ID[id], packBuild(b)));
  }
  assert.equal(wire.validBuild(19, 4, 0, 0), false); assert.equal(weaponStats(19, 0), null);
});

// Models and icons ------------------------------------------------------------
const boxOf = o => new THREE.Box3().setFromObject(o), sizeOf = o => boxOf(o).getSize(new THREE.Vector3());
function soundMesh(root, note) {
  let triangles = 0, meshes = 0; root.updateMatrixWorld(true);
  root.traverse(o => { if (!o.isMesh) return; meshes++; const { index, attributes } = o.geometry; triangles += (index ?? attributes.position).count / 3;
    for (const [name, a] of Object.entries(attributes)) for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) assert.fail(`${note} ${o.name} ${name} has ${a.array[i]}`);
    assert.ok(o.matrixWorld.elements.every(Number.isFinite), note); });
  return { triangles, meshes };
}

test("both models build offline with finite bounds, moving parts and sockets on the gun", () => {
  for (const id of NEW) {
    const g = buildGun(null, id, defaultBuild(id)), { triangles, meshes } = soundMesh(g.root, id), b = boxOf(g.root), size = sizeOf(g.root), body = boxOf(g.parts.body);
    assert.ok(triangles > 2500 && triangles < 9000, id + " " + triangles); assert.ok(meshes < 40, id + " " + meshes);
    assert.ok(size.z > .8 && size.z < 1.35 && size.x > .03 && size.x < .15 && size.y > .15 && size.y < .4, id + " " + size.toArray());
    for (const part of ["body", "bolt", "mag", "irons"]) assert.ok(g.parts[part], id + " " + part); assert.equal(g.parts.irons.visible, false);
    assert.equal(armOf(id), ARMS[id]); assert.notEqual(armOf(id), ARMS.bx14); assert.deepEqual(Object.keys(ARMS.bx14.sockets).filter(k => k !== "native" && !g.sockets[k]), []);
    for (const [name, at] of Object.entries(g.sockets)) { assert.ok(at.length === 3 && at.every(Number.isFinite), id + " " + name); assert.ok(b.distanceToPoint(new THREE.Vector3(...at)) < .02, `${id} ${name} floats off the gun`); }
    // The round leaves the front of the barrel; the eye lines up behind the glass and above the bore.
    near(g.muzzle[2], body.min.z, .004, id); near(g.muzzle[1], .082, 1e-6); assert.ok(g.sight.every(Number.isFinite)); assert.ok(g.sight[1] > g.muzzle[1] + .03); near(g.sight[0], 0);
    assert.ok(g.parts[WEAPONS[id].optic]); g.dispose();
  }
});

test("every fitting mounts, with and without the streamed pack", () => {
  const kit = new THREE.Group(), mark = new THREE.MeshStandardMaterial(); for (const name of ["reflex", "holo", "acog", "scope", "suppressor", "compensator", "brake", "foregrip", "angled", "laser", "fastmag"]) { const o = new THREE.Mesh(new THREE.BoxGeometry(.02, .02, .02), mark); o.name = name; kit.add(o); }
  // A streamed gun under another id must never stand in for these two.
  const pack = { attachments: kit, bx14: new THREE.Group(), kestrel77: new THREE.Group() };
  for (const id of NEW) for (const from of [null, pack]) for (const slot of SLOTS) for (const a of ATTACHMENTS[slot]) {
    if (!allows(id, slot, a.id)) continue; const g = buildGun(from, id, { ...defaultBuild(id), [slot]: a.id }), note = [id, a.id, from ? "pack" : "offline"].join(" ");
    soundMesh(g.root, note); assert.ok(g.parts.body, note); assert.ok([...g.muzzle, ...g.left, ...g.sight, g.relief].every(Number.isFinite), note);
    const plain = ["standard", "none", "iron"].includes(a.id), name = { fast: "fastmag" }[a.id] ?? a.id; if (!plain && a.id !== "extended") assert.ok(g.parts[name], note);
    if (a.id === "iron") assert.ok(g.parts.irons.visible, note); if (a.id === "extended") near(g.parts.mag.scale.y, 1.32); if (slot === "muzzle" && !plain) assert.ok(g.muzzle[2] < g.sockets.muzzle[2], note); g.dispose();
  }
});

test("guns share their geometry and free only what is their own", () => {
  for (const id of NEW) {
    const meshes = g => { const list = []; g.parts.body.traverse(o => o.isMesh && list.push(o)); return list; }, a = buildGun(null, id, defaultBuild(id)), b = buildGun(null, id, defaultBuild(id));
    let shared = 0, own = 0; meshes(a).forEach((m, i) => { assert.equal(m.geometry, meshes(b)[i].geometry); assert.notEqual(m.material, meshes(b)[i].material); m.geometry.addEventListener("dispose", () => shared++); m.material.addEventListener("dispose", () => own++); });
    const n = meshes(a).length; a.dispose(); assert.equal(own, n); assert.equal(shared, 0, "the other gun lost its shape"); b.dispose();
  }
});

test("the carried version is one light mesh in the operators' vertex layout", () => {
  assert.equal(carriedGun("bx14"), undefined); assert.equal(carriedGun("gl40"), undefined);
  const like = new THREE.BufferGeometry(); like.setAttribute("position", new THREE.BufferAttribute(new Int16Array(12), 4, true)); like.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(12), 4, true)); like.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(12), 4, true));
  for (const id of NEW) {
    const plain = carriedGun(id), packed = carriedGun(id, like), full = boxOf(buildGun(null, id, { ...defaultBuild(id), optic: "iron" }).root), attributes = o => Object.entries(o.g.attributes).map(([k, a]) => [k, a.array.constructor.name, a.itemSize, a.normalized]);
    assert.ok(plain.g.index.count / 3 < 3200, id + " " + plain.g.index.count / 3); assert.deepEqual(attributes(packed), attributes({ g: like }));
    for (const { g, base } of [plain, packed]) { const b = new THREE.Box3(), v = new THREE.Vector3(), p = g.attributes.position; for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(base)); assert.ok(b.min.distanceTo(full.min) < .01 && b.max.distanceTo(full.max) < .01, id + " changed size"); }
  }
});

test("each gun has its own silhouette, inside the icon frame", () => {
  assert.equal(new Set(GUNS.map(gunIcon)).size, GUNS.length);
  for (const id of NEW) {
    const d = gunIcon(id).match(/ d="([^"]+)"/)[1], n = d.match(/[Mlz]|-?\d*\.?\d+/g); let x = 0, y = 0, sx = 0, sy = 0, cmd, loops = 0; const xs = [], ys = [];
    assert.notEqual(gunIcon(id), gunIcon("unknown")); assert.doesNotMatch(d, /NaN|undefined|[^Mlz\d\s.-]/); assert.ok(d.length < 1500, id + " " + d.length);
    for (let i = 0; i < n.length;) { if (/[Mlz]/.test(n[i])) { cmd = n[i++]; if (cmd === "z") { x = sx; y = sy; loops++; continue; } }
      if (cmd === "M") { x = sx = +n[i]; y = sy = +n[i + 1]; } else { x += +n[i]; y += +n[i + 1]; } i += 2; xs.push(x); ys.push(y); }
    assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= 96 && Math.min(...ys) >= 0 && Math.max(...ys) <= 32, id); assert.ok(Math.max(...xs) - Math.min(...xs) > 85); assert.ok(loops >= 2);
  }
});

// Finishes --------------------------------------------------------------------
/** A canvas that writes down what is drawn, and refuses anything a real one would. */
function sheet(width = 512, height = width) {
  const calls = [], colors = new Set(), depth = { now: 0, low: 0 }, ctx = {}, put = { image: null };
  const color = v => { assert.ok(typeof v === "object" || /^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(v) || /^rgb\(\d+,\d+,\d+\)$/.test(v), "bad colour " + v); if (typeof v === "string") colors.add(v); };
  for (const m of ["beginPath", "moveTo", "lineTo", "quadraticCurveTo", "arc", "rect", "clip", "fill", "stroke", "fillRect", "scale", "translate", "rotate", "drawImage", "putImageData"])
    ctx[m] = (...a) => { for (const n of a) if (typeof n !== "object") assert.ok(Number.isFinite(n), m + " " + a); if (m === "putImageData") put.image = a[0]; calls.push(m + (typeof a[0] === "object" ? "" : a.map(n => n.toFixed(2)))); };
  ctx.save = () => depth.now++; ctx.restore = () => { depth.low = Math.min(depth.low, --depth.now); };
  for (const k of ["fillStyle", "strokeStyle"]) Object.defineProperty(ctx, k, { set(v) { color(v); calls.push(typeof v === "object" ? "gradient" : v); } });
  ctx.createLinearGradient = () => ({ addColorStop(at, c) { assert.ok(at >= 0 && at <= 1); color(c); } });
  ctx.getImageData = (x, y, w, h) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = i / 4 % 2 ? 230 : 20; data[i + 3] = 255; } return { data, width: w, height: h }; };
  return { width, height, calls, colors, depth, put, getContext: () => ctx };
}
function withDocument(t) {
  const made = [], old = globalThis.document; globalThis.document = { createElement: () => { const c = sheet(); made.push(c); return c; } };
  t.after(() => { if (old === undefined) delete globalThis.document; else globalThis.document = old; }); return made;
}

test("four prestige finishes join the 33 and need no unlocking", () => {
  const zero = Object.fromEntries(STATS.map(k => [k, 0])); assert.equal(CAMOS.length, 37); assert.equal(new Set(CAMOS.map(c => c.id)).size, 37); assert.equal(CAMOS[0].id, "factory");
  for (const id of FINISHES) { const p = paintOf(id); assert.ok(p?.name && p.note, id); assert.equal(p.need, undefined); assert.ok(unlocked(id, zero)); assert.ok(p.glow > 0 && p.metal >= 0 && p.metal <= 1); assert.ok(p.tint.length === 3 && p.tint.every(v => v >= 0 && v <= 1)); }
  for (const a of ACHIEVEMENTS) assert.equal(CAMOS.filter(c => c.need === a.id).length, 1, a.id);
});

test("they draw detailed, repeatable tiles and swatches of their own", () => {
  const seen = new Set();
  for (const id of FINISHES) for (const [w, h] of [[512, 128], [1024, 1024]]) {
    const a = sheet(w, h), b = sheet(w, h); drawFinish(a, paintOf(id)); drawFinish(b, paintOf(id), { width: 1024 });
    assert.ok(a.calls.length > 1500, `${id} is too plain: ${a.calls.length}`); assert.ok(a.colors.size >= 8, id + " " + a.colors.size); assert.deepEqual(a.calls, b.calls, id + " differs between draws"); assert.equal(a.depth.now, 0); assert.equal(a.depth.low, 0);
    const [x, y] = a.calls.find(c => c.startsWith("scale")).slice(5).split(","); assert.equal(x, y, id + " swatch is squashed"); seen.add(a.calls.slice(0, 600).join());
  }
  assert.equal(seen.size, 8);
  for (const id of FINISHES) { const c = sheet(1024); assert.equal(drawGlow(c, paintOf(id)), true); assert.ok(c.calls.length > 60, id); assert.equal(c.depth.now, 0); assert.ok([...c.colors].some(v => v !== "#000"), id); }
});

test("their colour, surface and light maps are all 1024 px; the older ones cost what they did", t => {
  const made = withDocument(t);
  for (const id of FINISHES) {
    made.length = 0; const a = finishMaps(paintOf(id)), b = finishMaps(paintOf(id), { width: 1024 }); assert.equal(a, b); assert.equal(made.length, 3, id); const maps = [a.ink, a.pbr, a.glow];
    let freed = 0; for (const m of maps) { assert.equal(m.image.width, 1024, id); assert.equal(m.image.height, 1024, id); assert.equal(m.wrapS, THREE.RepeatWrapping); assert.equal(m.wrapT, THREE.RepeatWrapping); assert.ok(m.image.calls.length, id); m.addEventListener("dispose", () => freed++); }
    assert.equal(a.ink.colorSpace, THREE.SRGBColorSpace); assert.notEqual(a.pbr.colorSpace, THREE.SRGBColorSpace);
    // Height, roughness and metalness all vary, and light parts are smoother than dark ones.
    const { data, width } = a.pbr.image.put.image; assert.equal(width, 1024); const dark = [...data.slice(0, 4)], light = [...data.slice(4, 8)]; assert.ok(light[0] > dark[0] && light[1] < dark[1] && light[2] >= dark[2] && dark[1] >= 45, id + dark + light);
    a.dispose(); assert.equal(freed, 0); b.dispose(); assert.equal(freed, 3, id + " leaks");
  }
  for (const paint of CAMOS.filter(c => c.tint && !FINISHES.includes(c.id))) { made.length = 0; const m = finishMaps(paint); assert.equal(m.ink.image.width, 1024); assert.equal(m.pbr.image.width, 512, paint.id); assert.equal(made.length, m.glow ? 3 : 2, paint.id); m.dispose(); }
});

test("they dress old and new guns with no extra meshes, no bad numbers and nothing left behind", t => {
  const made = withDocument(t);
  for (const id of [...NEW, "bx14", "gl40"]) {
    const bare = buildGun(null, id, defaultBuild(id)), count = soundMesh(bare.root, id).meshes; bare.dispose();
    for (const camo of FINISHES) {
      const paint = paintOf(camo); made.length = 0; const g = buildGun(null, id, defaultBuild(id), { camo }), note = id + " " + camo, painted = [], lit = []; assert.equal(soundMesh(g.root, note).meshes, count, note);
      g.root.traverse(o => { if (!o.isMesh || !o.material.isMeshStandardMaterial) return; (o.material.map ? painted : lit).push(o.material); }); assert.ok(painted.length, note); assert.equal(made.length, 3, note);
      for (const m of painted) { assert.ok(m.roughnessMap && m.metalnessMap === m.roughnessMap && m.bumpMap === m.roughnessMap); assert.equal(m.emissiveMap.image.width, 1024); assert.equal(m.emissiveIntensity, paint.glow); assert.ok([...m.color.toArray(), ...m.emissive.toArray(), m.roughness, m.metalness, m.bumpScale].every(Number.isFinite), note); }
      // The cyan and amber parts keep their own light under a finish.
      if (NEW.includes(id)) assert.ok(lit.some(m => m.emissive.getHex() === 0x19dcff && m.emissiveIntensity > 1), note);
      const textures = new Set(painted.flatMap(m => [m.map, m.roughnessMap, m.emissiveMap])); let freed = 0; assert.equal(textures.size, 3); for (const x of textures) x.addEventListener("dispose", () => freed++); g.dispose(); assert.equal(freed, 3, note + " leaks");
    }
  }
});

test("finishes and skins on the new guns survive the loadout, the saved game and the cloud", () => {
  for (const id of FINISHES) {
    assert.equal(cleanLoadout({ camos: { kestrel77: id, bx14: id } }).camos.kestrel77, id);
    const skins = Object.fromEntries(WEAPON_ORDER.map((_, i) => [i, id])), saved = mergeProfile(null, { skins }); assert.deepEqual(saved?.skins, skins); assert.deepEqual(mergeProfile(JSON.parse(JSON.stringify(saved)), { xp: 5 }).skins, skins);
  }
  for (const skins of [{ 19: "solar_chrome" }, { 99: "solar_chrome" }, { 100: "solar_chrome" }, { "017": "solar_chrome" }, { "-1": "solar_chrome" }, { 17: "solar_chromium" }, { 17: "gold" }]) assert.equal(mergeProfile(null, { skins }), null, JSON.stringify(skins));
  const disk = new Map(), storage = { getItem: k => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, v) }; let p = createProfile({ storage });
  p.change({ loadout: { ...p.data.loadout, primary: "pulse99", camos: { pulse99: "alquds_gold", kestrel77: "sakura_neon" } } }); p.dispose(); p = createProfile({ storage });
  assert.equal(p.data.loadout.primary, "pulse99"); assert.equal(p.data.loadout.camos.pulse99, "alquds_gold"); assert.equal(p.data.loadout.camos.kestrel77, "sakura_neon"); p.dispose();
});

// In a match ------------------------------------------------------------------
const DISTANCE = 12, EYE = 1.65;
/** A flat field, the player and one bot that stands still. */
function range(primary, weapons = "all") {
  const m = createMatch({ world: { ...mapWorld("testsite"), collision: createCollision([[0, -.5, 0, 40, .5, 40, 0, 0, 0]], [80, 80]) }, rules: { difficulty: "standard", botCount: 1, regen: false, weapons }, mode: "ffa" }), p = m.byId(0), foe = m.byId(1);
  const place = () => m.list.forEach((e, i) => Object.assign(e, { x: 0, y: 0, z: -DISTANCE * i, vx: 0, vy: 0, vz: 0, shield: 0, safe: 0, protect: 0, ...i && { swap: 9 } })), idle = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, slot: -1 };
  assert.ok(m.equip(p, cleanLoadout({ ...defaultLoadout(), primary })) !== false); const events = [];
  const step = (n, cmd = {}) => { const from = events.length; for (let i = 0; i < n; i++) { place(); m.step({ 0: { ...idle, ...cmd }, 1: idle }); events.push(...m.drain()); } return events.slice(from); }; step(260);
  return { m, p, foe, events, step, gun: p.guns[0], at: y => Math.atan2(y - EYE, DISTANCE) };
}

test("a bot match pays the listed damage to head, chest and legs", () => {
  for (const id of NEW) for (const [zone, y] of [["head", 1.66], ["damage", 1.2], ["lower", .5]]) {
    const r = range(id), want = WEAPONS[id][zone]; assert.equal(r.gun.id, id); r.step(120, { buttons: BTN.ads, pitch: r.at(y) }); near(r.p.ads, 1); r.foe.hp = 100;
    const got = r.step(1, { buttons: BTN.ads | BTN.fire, pitch: r.at(y) }), hit = got.find(e => e.type === "hit" && e.id === 0); assert.ok(got.some(e => e.type === "fire" && e.weapon === id)); assert.ok(hit, `${id} missed the ${zone}`);
    assert.equal(hit.target, 1); assert.equal(hit.damage, want, `${id} ${zone}`); assert.equal(r.gun.mag, WEAPONS[id].mag - 1);
    if (want >= 100) assert.ok(got.some(e => e.type === "kill" && e.id === 0), id + " headshot"); else assert.equal(r.foe.hp, 100 - want);
  }
});

test("rate of fire, trigger and recoil match the stats", () => {
  const seconds = 2, n = Math.round(seconds / TICK), shots = list => list.filter(e => e.type === "fire" && e.id === 0).length;
  const pulse = range("pulse99"), held = shots(pulse.step(n, { buttons: BTN.fire, yaw: Math.PI })); near(held, seconds * 680 / 60, 1.01, "pulse");
  assert.ok(pulse.p.kp > 0, "no climb"); assert.ok(pulse.p.kp < .12); assert.ok(Math.abs(pulse.p.ky) < pulse.p.kp);
  // The rifle fires once for each pull, however long it is held.
  const kestrel = range("kestrel77"); assert.equal(shots(kestrel.step(n, { buttons: BTN.fire, yaw: Math.PI })), 1); kestrel.step(30);
  let taps = 0; for (let i = 0; i < n; i++) taps += shots(kestrel.step(1, { buttons: i % 6 < 3 ? BTN.fire : 0, yaw: Math.PI })); near(taps, seconds * 310 / 60, 1.01, "kestrel");
  const r = range("kestrel77"); r.step(1, { buttons: BTN.fire, yaw: Math.PI }); near(r.p.kp, kick(r.gun.stats, 0, r.p.ads)[0] * Math.PI / 180, 1e-9, "first kick"); r.step(120); assert.ok(r.p.kp < 1e-3, "the sights do not settle");
});

test("aiming and both reloads take the listed time", () => {
  for (const id of NEW) {
    const w = WEAPONS[id], r = range(id); let ticks = 0; while (r.p.ads < 1 && ticks < 400) { r.step(1, { buttons: BTN.ads }); ticks++; } near(ticks * TICK, w.ads, TICK * 1.5, id + " ads"); r.step(60);
    const reload = seconds => { let n = 0; r.step(1, { buttons: BTN.reload }); assert.ok(r.p.reloading, id); while (r.p.reloading && n < 1200) { r.step(1); n++; } near(n * TICK, seconds, TICK * 2, id + " reload"); };
    r.step(1, { buttons: BTN.fire, yaw: Math.PI }); r.step(60); reload(w.reload); assert.equal(r.gun.mag, w.mag); assert.equal(r.gun.reserve, w.reserve - 1);
    r.gun.mag = 0; reload(w.empty); assert.equal(r.gun.mag, w.mag); assert.equal(r.gun.reserve, w.reserve - 1 - w.mag);
  }
});

test("the sniper playlist lets the Kestrel in and swaps the Pulse out", () => {
  assert.equal(range("kestrel77", "snipers").gun.id, "kestrel77"); assert.equal(range("pulse99", "snipers").gun.id, "longbow");
});

test("bots can carry both guns through a whole fight", () => {
  const roster = Array.from({ length: 8 }, (_, id) => ({ id, team: id % 2, bot: true, loadout: { primary: NEW[(id >> 1) % 2] } })), m = createMatch({ world: mapWorld("testsite"), mode: "tdm", seed: 18, roster }), fired = new Set(), hurt = new Set();
  assert.ok(m.list.every(p => NEW.includes(p.guns[0].id)));
  for (let i = 0; i < 60 / TICK; i++) { m.step({}); for (const e of m.drain()) { if (e.type === "fire") fired.add(e.weapon); if (e.type === "hit") hurt.add(e.how); } }
  for (const id of NEW) { assert.ok(fired.has(id), id + " never fired"); assert.ok(hurt.has(id), id + " never hit"); }
  for (const p of m.list) for (const v of [p.x, p.y, p.z, p.hp, p.kp, p.ky]) assert.ok(Number.isFinite(v));
});
