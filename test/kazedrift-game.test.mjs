import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Group } from "three";
import { aura } from "../src/auras.js";
import { collection } from "../src/catalog.js";
import { createCoopLockstep } from "../src/coop-net.js";
import { medalCount, targets } from "../src/medals.js";
import { shots } from "../src/shots.js";
import { coneX, course, courseIds, vanAt, WALL } from "../src/games/kazedrift/course.js";
import { createAsset } from "../src/games/kazedrift/index.js";
import { cleanLook, createCloset, createReader, fields, LOOK_KEY, LOOK_TICKS, people, preset, spell, wardrobe } from "../src/games/kazedrift/look.js";
import { meta } from "../src/games/kazedrift/meta.js";
import { createRace, LIGHTS } from "../src/games/kazedrift/sim.js";

const dt = 1 / 60;
const pad = (input = {}) => ({ x: 0, y: 0, action: false, pressed: false, alt: false, altPressed: false, ...input });
/** A solo run with the lights already out and the rival far up the road, so only the road matters. */
function rolling({ options = {}, d = 20, x = 0, v = 20, empty = true } = {}) {
  const calls = [], race = createRace({ options: { mode: "solo", ...options }, finish: result => calls.push(result) });
  while (race.tick < LIGHTS) race.update(dt, pad());
  const me = race.riders[0], go = (n, input = {}) => { for (let i = 0; i < n; i++) race.update(dt, pad(typeof input === "function" ? input(i, me) : input)); return me; };
  place(race, me, { d, x, v });
  if (empty) { me.met = race.track.vans.length; race.riders[1].d = d + 400; race.riders[1].met = me.met; }
  return { race, me, go, calls };
}
function place(race, c, { d, x = 0, v = 20 }) {
  Object.assign(c, { d, x, v, vx: 0, lean: 0 });
  c.gate = race.track.gates.findIndex(g => g.d > d);
  if (c.gate < 0) c.gate = race.track.gates.length;
  c.lip = race.track.ramps.filter(r => r.d <= d).length;
}
const straight = track => { let d = 20; while (Math.abs(track.bend(d)) > 1e-4 || Math.abs(track.bend(d + 50)) > 1e-4) d++; return d; };
/** The start of a long bend with no cones or kickers in it. */
const bendAt = track => {
  const clear = d => [...track.gates, ...track.ramps].every(o => o.d < d - 2 || o.d > d + 90);
  for (let d = 150; d < track.length - 120; d++) if (clear(d) && [0, 20, 40, 55].every(s => Math.abs(track.bend(d + s)) > 0.013)) return d;
  throw Error("no clear bend");
};
const play = (options, seed = race => race.botPolicy(0)) => {
  const calls = [], race = createRace({ options, finish: result => calls.push(result) });
  while (!race.ended) race.update(dt, seed(race));
  return { race, calls, q: race.inspect() };
};

test("three descents are 1.8 to 2.4 km, run downhill and keep cones, kickers and traffic apart", () => {
  assert.deepEqual(courseIds, meta.coop.stages.map(s => s.id));
  for (const id of courseIds) {
    const track = course(id);
    assert.ok(track.length >= 1800 && track.length <= 2400, id + " " + track.length);
    let y = Infinity;
    for (let d = 0; d <= track.length; d += 10) { const p = track.sample(d); assert.ok(p.y < y && Number.isFinite(p.x + p.z)); y = p.y; }
    assert.ok(track.sample(0).y - y > 70, "a real hill");
    assert.ok(track.gates.length >= 6 && track.ramps.length === 4 && track.vans.length >= 10);
    for (const o of [...track.gates, ...track.ramps]) assert.ok(Math.abs(o.x) + o.half < WALL && o.d < track.length - 40, `${id} ${o.kind} at ${o.d}`);
    for (const van of track.vans) assert.ok(van.x > 1.8 && vanAt(van, 600) < van.start);
    assert.equal(course(id), track);
  }
  assert.equal(course("nowhere").id, "aozora");
});

test("carving leans the board across the road and the kerb stops it", () => {
  const track = course("aozora"), d = straight(track);
  const right = rolling({ d }).go(40, { x: 1 }), left = rolling({ d }).go(40, { x: -1 }), none = rolling({ d }).go(40);
  assert.ok(right.x > 1.5 && left.x < -1.5 && Math.abs(none.x) < 0.1, [left.x, none.x, right.x].join());
  assert.ok(right.lean > 0.9 && left.lean < -0.9);
  const wall = rolling({ d }), speed = wall.me.v;
  wall.go(160, { x: 1 });
  assert.ok(wall.me.x <= WALL && wall.me.bumps > 0 && wall.me.v < speed);
});

test("tucking gains speed, rolling holds it and braking sheds it", () => {
  const d = straight(course("aozora")), v = 17;
  const tuck = rolling({ d, v }).go(90, { y: 1 }), roll = rolling({ d, v }).go(90), brake = rolling({ d, v }).go(90, { y: -1 });
  assert.ok(tuck.v > roll.v + 2 && roll.v > brake.v + 5, [tuck.v, roll.v, brake.v].join());
  assert.ok(tuck.tuck && brake.brake && !roll.tuck);
  const run = rolling({ v: 4.6 });
  run.go(600, (i, c) => run.race.botPolicy(0));
  assert.ok(run.me.topSpeed * 3.6 > 85);
});

test("a powerslide charges through a bend, then pays points and a Tailwind boost on release", () => {
  const track = course("aozora"), d = bendAt(track), side = Math.sign(track.bend(d + 20));
  const slide = rolling({ d, v: 21 });
  slide.go(1, { x: side, alt: true, altPressed: true });
  assert.ok(slide.me.sliding);
  slide.go(70, (i, c) => ({ x: c.x * side < 0.5 ? side : 0, alt: true }));
  assert.ok(slide.me.charge > 0.7 && slide.me.slide > 0.95, "charge " + slide.me.charge);
  const charge = slide.me.charge, before = slide.me.prize, speed = slide.me.v;
  slide.go(1);
  const worth = Math.round(charge * 24) * 10;
  assert.equal(slide.me.prize - before, worth);
  assert.equal(slide.me.note, "Slide +" + worth);
  assert.ok(!slide.me.sliding && slide.me.wind > 1);
  slide.go(45);
  assert.ok(slide.me.v > speed + 3, "Tailwind " + speed + " to " + slide.me.v);

  const full = rolling({ d, v: 21 });
  full.me.sliding = true; full.me.charge = 1.5;
  full.go(1, { x: side });
  assert.equal(full.me.note, "Slide +360");

  const tap = rolling({ d, v: 21 });
  tap.go(8, { alt: true }); tap.go(1);
  assert.deepEqual([tap.me.slides, tap.me.prize, tap.me.wind], [0, 0, 0], "a dab earns nothing");
  const slow = rolling({ d, v: 6 });
  slow.go(1, { alt: true });
  assert.equal(slow.me.sliding, false);
});

test("an ollie clears the cones, chains to +480 and a low board scatters them", () => {
  const { race, me, go } = rolling(), gate = race.track.gates[1];
  const over = () => {
    place(race, me, { d: gate.d - 7, x: gate.x, v: 20 });
    go(1, { action: true, pressed: true });
    assert.ok(me.air > 0);
    while (me.air) go(1);
  };
  over();
  assert.equal(me.cones, 1);
  assert.equal(me.note, "Over the cones +240");
  over();
  assert.equal(me.note, "Over the cones +480 ×2");
  assert.deepEqual([me.prize, me.chain, race.knocked.size], [720, 2, 0]);
  go(260);
  assert.equal(me.chain, 0, "the combo runs out");

  const low = rolling(), g = low.race.track.gates[1];
  place(low.race, low.me, { d: g.d - 2, x: coneX(g, 0), v: 20 });
  low.go(12);
  assert.ok(low.race.knocked.has(1) && low.me.note === "Cone clipped" && low.me.v < 17 && low.me.prize === 0);

  const round = rolling(), wide = round.race.track.gates[1];
  place(round.race, round.me, { d: wide.d - 2, x: wide.x + wide.half + 1.2, v: 20 });
  round.go(12);
  assert.deepEqual([round.race.knocked.size, round.me.cones, round.me.bumps], [0, 0, 0]);
});

test("a kicker gives big air for a grab or a 360, and letting one run into the road is sketchy", () => {
  const fly = (at, x) => {
    const run = rolling(), ramp = run.race.track.ramps[0];
    place(run.race, run.me, { d: ramp.d - 2, x: ramp.x, v: 21 });
    while (!run.me.air) run.go(1);
    run.go(at);
    run.go(1, { x, action: true, pressed: true });
    while (run.me.air) run.go(1);
    return run.me;
  };
  const grab = fly(6, 0), spin = fly(6, 1), late = fly(70, 1);
  assert.deepEqual([grab.tricks, grab.note], [1, "Grab +220"]);
  assert.deepEqual([spin.spins, spin.note], [1, "360 Spin +300"]);
  assert.deepEqual([late.tricks, late.note, late.prize], [0, "Sketchy landing", 0]);
});

test("passing a van close pays +250 and hitting one costs speed and the combo", () => {
  const meet = offset => {
    const run = rolling({ empty: false }), { race, me } = run;
    race.riders[1].d = 900;
    // A van with open road around it. Cones would end the combo too.
    me.met = race.track.vans.findIndex(v => race.track.gates.every(g => Math.abs(g.d - vanAt(v, 1)) > 40));
    const van = race.track.vans[me.met];
    place(race, me, { d: vanAt(van, race.tick - LIGHTS) - 12, x: van.x + offset, v: 20 });
    me.chain = 2; me.chainUntil = race.tick + 200;
    run.go(40);
    return me;
  };
  const near = meet(-1.9), hit = meet(-0.4), far = meet(-2.9);
  assert.deepEqual([near.closeCalls, near.bumps, near.note], [1, 0, "Close Call +750 ×3"]);
  assert.ok(hit.bumps === 1 && hit.chain === 0 && hit.v < 14 && hit.x < 1.4 && !hit.closeCalls);
  assert.deepEqual([far.closeCalls, far.bumps], [0, 0]);
});

test("every course finishes once with the same result, and a good run earns the top medal", () => {
  for (const stageId of courseIds) {
    const options = { mode: "solo", stageId, character: "aoi" }, one = play(options), two = play(options);
    assert.deepEqual(one.q, two.q);
    assert.deepEqual(one.calls, two.calls);
    assert.equal(one.calls.length, 1);
    const { score, title, detail } = one.calls[0], [me, rival] = one.q.riders;
    assert.ok(me.finishAt > LIGHTS && rival.finishAt > LIGHTS && me.d >= one.race.track.length);
    assert.equal(title, me.place === 1 ? "First to the harbour!" : rival.character[0].toUpperCase() + rival.character.slice(1) + " wins this one");
    assert.match(detail, /^1:\d\d\.\d · \d+ slides/);
    assert.equal(score, me.points);
    assert.ok(medalCount("kazedrift", score) >= 2, stageId + " " + score);
    one.race.update(dt, pad());
    assert.equal(one.calls.length, 1);
    assert.equal(one.race.status().progress, 1);
    one.race.reset();
    assert.equal(one.race.tick, 0);
    assert.deepEqual([one.race.status().progress, one.race.status().score], [0, 0]);
    while (!one.race.ended) one.race.update(dt, one.race.botPolicy(0));
    assert.deepEqual(one.race.inspect(), two.q, "a rematch starts clean");
  }
  const idle = play({ mode: "solo" }, () => pad()), empty = play({ mode: "solo" }, () => ({}));
  assert.deepEqual(empty, { ...idle, race: empty.race }, "missing controls are neutral controls");
  assert.ok(idle.q.riders[0].place === 2 && medalCount("kazedrift", idle.calls[0].score) === 0, "coasting does not earn a medal: " + idle.calls[0].score);
});

test("the rival skates to its difficulty and stays within reach", () => {
  // The same steady visitor each time. Only the rival changes.
  const arrival = (stageId, difficulty, risk) => {
    const race = createRace({ options: { mode: "solo", stageId, difficulty } }), rival = race.riders[1];
    let gap = 0;
    while (!race.ended && !rival.finishAt) {
      race.update(dt, race.botPolicy(0, { traits: { riskTolerance: risk } }));
      if (race.tick < LIGHTS + 2400) gap = Math.max(gap, Math.abs(race.gapOf(0)));
    }
    return { at: rival.finishAt || Infinity, gap, rival };
  };
  for (const stageId of courseIds) {
    const [relaxed, standard, expert] = ["relaxed", "standard", "expert"].map(d => arrival(stageId, d, 0.3));
    assert.ok(relaxed.at > standard.at + 30 && standard.at > expert.at + 30, stageId + " " + [relaxed.at, standard.at, expert.at]);
    const close = arrival(stageId, "standard", 0.68);
    assert.ok(close.gap < 40, stageId + " gap " + close.gap);
    assert.ok(close.rival.slides > 3 && close.rival.cones > 0 && close.rival.tricks > 0, "it slides, ollies and grabs for itself");
  }
});

test("two rooms on different delays reach the same race, outfits included", () => {
  const options = { coopMode: "online2p", subMode: "versus", stageId: "yugure", character: "ren", partner: "hana" };
  const looks = [{ hair: "ponytail", tint: "aqua", hoodie: "mint", deck: "gold", wheels: "grape" }, { hair: "spiky", tint: "ember", hoodie: "obsidian", deck: "amber", wheels: "teal" }];
  const wires = [[], []], calls = [[], []];
  const races = [0, 1].map(localSlot => createRace({ options: { ...options, localSlot }, finish: r => calls[localSlot].push(r) }));
  const peers = [0, 1].map(localSlot => createCoopLockstep({ localSlot, send: m => wires[1 - localSlot].push(structuredClone(m)) }));
  const say = looks.map(spell);
  for (let step = 0; step < 60 * 130 && !races.every(r => r.ended); step++) for (const slot of [0, 1]) {
    // Packets arrive in uneven bursts.
    if (step % (slot ? 4 : 3) === 0) for (const m of wires[slot].splice(0)) peers[slot].receiveRemote(m.tick, m.frames);
    const race = races[slot];
    peers[slot].pushLocal(step < LOOK_TICKS ? pad(say[slot][step]) : race.botPolicy(slot));
    peers[slot].flush();
    for (let pair; !race.ended && (pair = peers[slot].takeTick());) race.update(dt, pair.p1, pair.p2);
  }
  assert.ok(races.every(r => r.ended));
  assert.deepEqual(races[0].inspect(), races[1].inspect());
  assert.deepEqual(races[0].inspect().riders.map(c => c.look), looks);
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[0].length, 1);
  assert.deepEqual(races.map(r => r.focus), [0, 1]);
  assert.ok(calls[0][0].scores.every(s => s > 5000) && [0, 1].includes(calls[0][0].winner));
  assert.equal(races[0].gapOf(0), -races[1].gapOf(1));
});

test("Co-Op adds a shared rival and Tandem slides, and a player who leaves is skated home", () => {
  const options = { coopMode: "local2p", subMode: "coop", character: "aoi", partner: "kai" };
  const race = createRace({ options });
  assert.equal(race.riders.length, 3);
  assert.ok(!["aoi", "kai"].includes(race.riders[2].character));
  while (race.tick < LIGHTS) race.update(dt, pad(), pad());
  const d = bendAt(race.track), side = Math.sign(race.track.bend(d + 20));
  for (const [i, c] of race.riders.entries()) { place(race, c, { d: d - i * 3, x: i * 1.6 - 1, v: 21 }); c.met = 99; }
  for (let i = 0; i < 30; i++) race.update(dt, pad({ x: side, alt: true }), pad({ x: side, alt: true }));
  assert.equal(race.inspect().tandem, 1);
  assert.match(race.riders[0].note, /^Tandem \+200/);

  const calls = [], left = createRace({ options: { coopMode: "online2p", subMode: "versus" }, finish: r => calls.push(r) });
  while (!left.ended) left.update(dt, left.botPolicy(0), left.tick < 400 ? left.botPolicy(1) : null);
  assert.ok(left.riders[1].finishAt && calls.length === 1);
});

test("the simulation produces next to no garbage while racing", () => {
  // A fresh process, so that the other tests do not change how the engine stores a rider.
  const script = `import { createRace } from ${JSON.stringify(new URL("../src/games/kazedrift/sim.js", import.meta.url).href)};
    const race = createRace({ options: { mode: "solo" } }), input = { x: 0, y: 1, action: false, pressed: false, alt: false, altPressed: false }, perTick = [];
    for (let round = 0; round < 6; round++) {
      race.reset();
      for (let i = 0; i < 300; i++) race.update(1 / 60, input);
      gc();
      const before = process.memoryUsage().heapUsed;
      for (let i = 0; i < 2400; i++) { input.x = i % 90 < 30 ? 1 : i % 90 < 60 ? -1 : 0; race.update(1 / 60, input); }
      perTick.push((process.memoryUsage().heapUsed - before) / 2400);
    }
    console.log(JSON.stringify(perTick));`;
  const perTick = JSON.parse(execFileSync(process.execPath, ["--expose-gc", "--input-type=module", "-e", script], { encoding: "utf8" }));
  assert.ok(Math.min(...perTick) < 250, "bytes per tick " + perTick.map(Math.round));
});

test("the wardrobe keeps one valid outfit per skater and survives bad or blocked storage", () => {
  assert.deepEqual(wardrobe.hair.map(o => o.name), ["Bob", "Ponytail", "Spiky", "Twin Buns"]);
  assert.deepEqual(wardrobe.hoodie.map(o => o.name), ["Navy", "Sakura", "Mint", "Sunset", "Cream", "Obsidian"]);
  assert.deepEqual(wardrobe.deck.map(o => o.name), ["Sunset", "Wave", "Sakura", "Amber", "Gold"]);
  const shelf = new Map(), storage = { getItem: k => shelf.get(k) ?? null, setItem: (k, v) => shelf.set(k, v) };
  const closet = createCloset(storage);
  assert.deepEqual(closet.read("aoi"), preset("aoi"));
  closet.write("aoi", { hoodie: "mint", hair: "buns" });
  closet.write("kai", { deck: "amber", wheels: "nonsense" });
  const again = createCloset(storage);
  assert.deepEqual(again.read("aoi"), { ...preset("aoi"), hoodie: "mint", hair: "buns" });
  assert.deepEqual(again.read("kai"), { ...preset("kai"), deck: "amber" });
  assert.deepEqual(again.read("ren"), preset("ren"));
  assert.deepEqual(again.reset("aoi"), preset("aoi"));
  assert.deepEqual(createCloset(storage).read("aoi"), preset("aoi"));
  for (const bad of ["{", "null", "[]", "7", '{"aoi":5}', '{"aoi":{"hair":"<b>","__proto__":{"deck":"gold"}}}']) {
    shelf.set(LOOK_KEY, bad);
    assert.deepEqual(createCloset(storage).read("aoi"), preset("aoi"));
  }
  const blocked = createCloset({ getItem() { throw Error("blocked"); }, setItem() { throw Error("blocked"); } });
  assert.equal(blocked.write("hana", { tint: "violet" }).tint, "violet");
  assert.equal(blocked.read("hana").tint, "violet");
  assert.deepEqual(cleanLook({ hair: "mohawk", extra: 1 }, "ren"), preset("ren"));
  assert.deepEqual(people, meta.coop.characters.map(c => c.id));
});

test("all 5,760 outfits survive the trip through countdown inputs and a damaged one is ignored", () => {
  const read = inputs => { const reader = createReader(); let look = null; for (const input of inputs) look = reader.push(input) ?? look; return look; };
  const all = fields.reduce((list, field) => list.flatMap(look => wardrobe[field].map(o => ({ ...look, [field]: o.id }))), [{}]);
  assert.equal(all.length, 5760);
  const still = { x: 0, y: 0 };
  for (const look of all) {
    const inputs = spell(look);
    assert.ok(inputs.length < LOOK_TICKS && inputs.every(i => Math.abs(i.x) <= 1 && Math.abs(i.y) <= 1));
    assert.deepEqual(read([still, still, still, ...inputs, still]), look);
  }
  const broken = spell(all[1234]);
  broken[2] = { x: broken[2].x === 1 ? 0 : 1, y: broken[2].y };
  assert.equal(read(broken), null);
  assert.equal(read(Array(40).fill(still)), null);
});

test("createAsset returns one sculpted skater on a longboard within budget", () => {
  const model = createAsset(meta.accent);
  assert.ok(model instanceof Group && model.name === meta.assetName);
  let triangles = 0, meshes = 0;
  model.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const { position, normal, color } = o.geometry.attributes;
    for (const a of [position, normal, color]) for (const v of a.array) if (!Number.isFinite(v)) assert.fail("broken vertex");
    triangles += (o.geometry.index?.count ?? position.count) / 3;
  });
  const { min, max } = model.children[0].geometry.boundingBox;
  assert.ok(meshes <= 4 && triangles > 8000 && triangles < 30000, triangles + " triangles");
  assert.ok(max.y - min.y > 1 && max.y - min.y < 2.2 && Math.max(max.x - min.x, max.z - min.z) < 2.4);
});

/** Width and height from a WebP header. */
function webp(path) {
  const b = readFileSync(new URL("../" + path, import.meta.url)), kind = b.toString("latin1", 12, 16);
  assert.equal(b.toString("latin1", 8, 12), "WEBP", path);
  if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  const bits = b.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}
test("the Arcade lists Kaze Drift with its cover, gallery, medals and captures", () => {
  const game = collection.find(g => g.id === "kazedrift");
  assert.equal(game.title, "Kaze Drift");
  assert.equal(shots.kazedrift.length, 4);
  assert.deepEqual(targets.kazedrift, [9000, 20000, 32000]);
  assert.match(aura("kazedrift"), /^data:image\/webp;base64,UklGR/);
  assert.deepEqual(webp("public/covers/card/kazedrift.webp"), [1120, 630]);
  assert.deepEqual(webp("public/covers/compact/kazedrift.webp"), [480, 270]);
  const [w, h] = webp("public/covers/kazedrift.webp");
  assert.ok(w >= 1920 && Math.abs(w / h - 16 / 9) < 0.01);
  for (let i = 1; i < 5; i++) for (const s of ["", "-s"]) { const [a, b] = webp(`public/shots/kazedrift-${i}${s}.webp`); assert.ok(Math.abs(a / b - 16 / 9) < 0.02); }
  for (const width of [640, 1120, 1920]) assert.ok(statSync(new URL(`../public/covers/avif/kazedrift-${width}.avif`, import.meta.url)).size > 5000);
  for (const name of ["aozora-wet-reflection", "powerslide-and-traffic", "ollie-cones-air-trick", "skater-customizer-3d", "yugure-sunset-coast"])
    assert.deepEqual(webp(`docs/performance/kazedrift-v1/${name}.webp`), [1920, 1080]);
});

// ---- The real page in Chromium, drawn on the CPU ---------------------------
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));

async function open(t, { width, height, touch = false }) {
  const { createServer } = await import("vite");
  const dir = mkdtempSync(join(tmpdir(), "kazedrift-")), errors = [], pending = new Map();
  const server = await createServer({
    configFile: false, logLevel: "error", cacheDir: join(dir, "vite"), define: { __ART_VERSION__: '"test"' },
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null }, optimizeDeps: { include: ["three"], noDiscovery: true },
    plugins: [{
      name: "kazedrift-test", enforce: "pre",
      // Another game's packed file exists only after a build.
      resolveId: id => (id.includes(".studio-dist/") ? "\0packed" : null), load: id => (id === "\0packed" ? 'export default ""' : null),
      transform: (code, id) => (id.endsWith("/src/player.js")
        ? code.replace("game=factory.createGame(", "game=globalThis.kaze=factory.createGame(").replace("stage=createStage(", "stage=globalThis.kazeStage=createStage(") : null),
    }],
  });
  await server.listen();
  const child = spawn(chrome, ["--headless=new", "--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--disable-vulkan", "--no-sandbox", "--no-first-run", "--disable-background-networking", "--disable-extensions", "--mute-audio", "--remote-debugging-pipe", "--user-data-dir=" + join(dir, "chrome"), "about:blank"],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], env: { ...process.env, TMPDIR: dir, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" } });
  let buffer = "", sequence = 0, sessionId;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
  child.stdio[4].setEncoding("utf8").on("data", chunk => {
    const messages = (buffer + chunk).split("\0");
    buffer = messages.pop();
    for (const message of messages) {
      const { id, method, params, result, error } = JSON.parse(message);
      if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") errors.push(params.args.map(a => a.value ?? a.description).join(" "));
      // Chrome reports its own readback advice as a GL warning. Anything else counts.
      if (method === "Log.entryAdded" && ["error", "warning"].includes(params.entry.level) && !/GPU stall due to ReadPixels|favicon/.test(params.entry.text + params.entry.url)) errors.push(params.entry.text);
      if (method === "Network.responseReceived" && params.response.status >= 400 && !/favicon/.test(params.response.url)) errors.push(params.response.status + " " + params.response.url);
      const job = pending.get(id);
      if (job) { pending.delete(id); if (error) job.reject(Error(error.message)); else job.resolve(result); }
    }
  });
  const exited = new Promise(done => child.once("exit", () => { for (const job of pending.values()) job.reject(Error("Chrome exited")); done(); }));
  t.after(async () => {
    const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
    sessionId = undefined;
    if (child.exitCode === null) void send("Browser.close").catch(() => {});
    await exited; clearTimeout(timer);
    await server.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });
  const page = (await send("Target.getTargets")).targetInfos.find(target => target.type === "page");
  ({ sessionId } = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true }));
  for (const domain of ["Page", "Network", "Log", "Runtime"]) await send(domain + ".enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch });
  await send("Emulation.setTouchEmulationEnabled", { enabled: touch });
  const run = async expression => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (expression, what, seconds = 60) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(60)) {
      const value = await run(expression).catch(() => null);
      if (value) return value;
      assert.deepEqual(errors, []);
    }
    assert.fail("Timed out waiting for " + what + ": " + await run("JSON.stringify(globalThis.kaze?.inspect().riders[0])"));
  };
  const key = (code, down, windowsVirtualKeyCode) => send("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", code, key: code.replace(/^Key/, "").toLowerCase(), windowsVirtualKeyCode });
  const press = async selector => {
    const [x, y] = await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    if (touch) { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  // Every finger on the glass, by name. Chrome wants the whole set each time.
  const fingers = new Map();
  const middle = selector => run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const finger = async (name, x, y) => {
    const type = fingers.has(name) ? "touchMove" : "touchStart";
    fingers.set(name, { x, y, id: fingers.get(name)?.id ?? fingers.size + 1 });
    await send("Input.dispatchTouchEvent", { type, touchPoints: [...fingers.values()] });
  };
  const lift = async name => { fingers.delete(name); await send("Input.dispatchTouchEvent", { type: fingers.size ? "touchMove" : "touchEnd", touchPoints: [...fingers.values()] }); };
  await send("Page.navigate", { url: server.resolvedUrls.local[0] + "?game=kazedrift" });
  await until('document.querySelector(".stage")?.dataset.mode==="ready" && !!globalThis.kaze', "the start card");
  return { run, until, key, press, errors, send, middle, finger, lift };
}

// Draws one frame and reads it back, with the mirror on and off.
const frame = `(()=>{
  const {renderer}=kazeStage, gl=renderer.getContext(), info=renderer.info, w=gl.drawingBufferWidth, h=gl.drawingBufferHeight;
  const road=kazeStage.scene.getObjectByName("Wet road").material.uniforms, draw=()=>{
    info.autoReset=false; info.reset(); kazeStage.draw(); const calls=info.render.calls; info.autoReset=true;
    const p=new Uint8Array(w*h*4); gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p); return {p,calls};
  };
  const wet=draw(); road.uMirrorOn.value=0; const dry=draw(); road.uMirrorOn.value=1;
  const colors=new Set(); let changed=0, sky=0;
  for(let i=0;i<wet.p.length;i+=4){
    colors.add(wet.p[i]>>4|wet.p[i+1]>>4<<4|wet.p[i+2]>>4<<8);
    const d=Math.abs(wet.p[i]-dry.p[i])+Math.abs(wet.p[i+1]-dry.p[i+1])+Math.abs(wet.p[i+2]-dry.p[i+2]);
    if(d>24) i/4<w*h*.7 ? changed++ : sky++;
  }
  return {calls:wet.calls, colors:colors.size, changed:changed/(w*h), sky:sky/(w*h), glError:gl.getError(), lost:gl.isContextLost(),
    gpu:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)};
})()`;
const spill = `Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth`;
function checkFrame(f) {
  assert.match(f.gpu, /SwiftShader/);
  assert.ok(f.colors > 120, "a painted frame, " + f.colors + " colours");
  assert.ok(f.changed > 0.01, "the wet road mirrors the scene, " + f.changed);
  assert.ok(f.sky < f.changed / 4, "only the road changes");
  assert.ok(f.calls > 15 && f.calls < 65, f.calls + " draws");
  assert.deepEqual([f.glError, f.lost], [0, false]);
}

for (const [name, view] of Object.entries({ "1920×1080": { width: 1920, height: 1080 }, "390×844": { width: 390, height: 844, touch: true } }))
  test(`a real ${name} page starts, reflects, dresses the skater and answers every control`, { skip: !chrome && "Chrome is not installed", timeout: 240_000 }, async t => {
    const { run, until, key, press, errors, send, middle, finger, lift } = await open(t, view);
    checkFrame(await run(frame));
    assert.ok(await run(spill) <= 0);

    // The wardrobe changes the saved look and the model behind it.
    await press(".launch .kz-open");
    await until('!!document.querySelector(".kz-card")', "the wardrobe");
    const shot = async () => run(`(()=>{kazeStage.draw();const gl=kazeStage.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);let mint=0;for(let i=0;i<p.length;i+=4)if(p[i+1]>p[i]+45&&p[i+1]>p[i+2]+12&&p[i+2]>p[i]+25)mint++;return mint/(w*h)})()`);
    await delay(400);
    const before = await shot();
    for (const [field, id] of [["hoodie", "mint"], ["hair", "buns"], ["deck", "gold"]]) {
      await press(`[data-field=${field}] [data-pick=${id}]`);
      await until(`document.querySelector("[data-field=${field}] [data-pick=${id}]").getAttribute("aria-checked")==="true"`, field);
    }
    await delay(300);
    const after = await shot();
    assert.ok(after > before + 0.002, "the hoodie turns mint: " + before + " to " + after);
    assert.ok(await run(spill) <= 0);
    assert.deepEqual(await run(`(({hoodie,hair,deck})=>[hoodie,hair,deck])(JSON.parse(localStorage.getItem("${LOOK_KEY}")).aoi)`), ["mint", "buns", "gold"]);
    await press(".kz-done");
    await until('!document.querySelector(".kz-card")', "the wardrobe to close");

    await press("#start");
    await until('document.querySelector(".stage").dataset.mode==="play" && kaze.inspect().riders[0].v>6', "the race");
    assert.equal(await run("kaze.inspect().riders[0].look.hoodie"), "mint", "the outfit travelled through the countdown");
    const rider = "kaze.inspect().riders[0]";
    // The same four moves from the keyboard, or from the stick and buttons on a phone.
    const [sx, sy] = view.touch ? await middle("#stick") : [];
    const moves = view.touch ? {
      tuck: on => (on ? finger("left", sx, sy).then(() => finger("left", sx, sy - 44)) : lift("left")),
      carve: on => finger("left", on ? sx + 42 : sx, sy - 40),
      slide: async on => (on ? finger("right", ...await middle('[data-input="alt"]')) : lift("right")),
      ollie: async on => (on ? finger("hop", ...await middle('[data-input="action"]')) : lift("hop")),
    } : { tuck: on => key("ArrowUp", on, 38), carve: on => key("ArrowRight", on, 39), slide: on => key("Space", on, 32), ollie: on => key("KeyJ", on, 74) };
    await moves.tuck(true);
    await until(rider + ".v>11", "a tuck");
    const x = await run(rider + ".x");
    await moves.carve(true);
    await until(`${rider}.x>${x}+.7`, "a carve");
    await moves.carve(false);
    await moves.slide(true);
    await until(rider + ".sliding", "a powerslide");
    checkFrame(await run(frame));
    await moves.slide(false);
    await until("!" + rider + ".sliding", "the release");
    await moves.ollie(true);
    await until(rider + ".air>0", "an ollie");
    await moves.ollie(false);
    await moves.tuck(false);
    assert.ok(await run(spill) <= 0);
    checkFrame(await run(frame));
    await send("Page.navigate", { url: "about:blank" });
    assert.deepEqual(errors, []);
  });
