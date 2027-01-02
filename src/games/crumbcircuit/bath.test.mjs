import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as T from "three";
import { course, KICK, LEAP, SUDS, WIDTH } from "./circuit.js";
import { createRace } from "./sim.js";
import { melt, peaks, soapFilm } from "./bath-foam.js";
import { bathroom } from "./bath.js";
import { washSound } from "./bath-sound.js";
import { createDriver, drive, DRIFT_READY } from "./handling.js";

// Recorded before Bubble Bay. A replay, a saved run or a player in an older
// room must still get the same race on the first three courses.
const before = {
  "toast/solo": "2151:e505fb94ea013a9cb71cffc6",
  "toast/easy": "2118:b837b7b44141995eea9f9589",
  "toast/coop": "2164:15bf56638e174257b7d3b123",
  "sofa/solo": "2391:c42430c0b199e5a3ef103d6c",
  "sofa/easy": "2387:ff31fd39bcb118f77c973202",
  "sofa/coop": "2462:9ca141dc6dc93b18598270ce",
  "moon/solo": "2851:9da8fc161c8edc682522f3fb",
  "moon/easy": "2859:841b02c82cfb7c0bbb1114cc",
  "moon/coop": "2939:0abd20b457dce31effa61aaf",
};
const modes = {
  solo: { difficulty: "expert" },
  easy: { difficulty: "relaxed" },
  coop: { difficulty: "standard", coopMode: "local2p", subMode: "coop" },
};
for (const [key, expected] of Object.entries(before))
  test(key + " still runs exactly the race it did before foam existed", () => {
    const [stageId, mode] = key.split("/");
    const race = createRace({ options: { ...modes[mode], stageId } });
    const hash = createHash("sha256");
    while (!race.ended) {
      race.update(1 / 60, race.botPolicy(0), race.two ? race.botPolicy(1) : undefined);
      hash.update(
        race.cars
          .map((c) =>
            [c.distance, c.x, c.vx, c.speed, c.air, c.charge, c.drift, c.boost, c.points, c.combo].join(),
          )
          .join("|") + race.status().hint,
      );
    }
    assert.equal(race.tick + ":" + hash.digest("hex").slice(0, 24), expected);
  });

test("foam lies only where it is drawn and only in the tub", () => {
  for (const id of ["toast", "sofa", "moon"]) {
    const dry = course(id);
    assert.equal(dry.suds.length, 0);
    for (let d = 0; d < dry.length; d += 7) assert.equal(dry.slick(d, 0), false);
  }
  const track = course("bath");
  assert.equal(track.suds.length, 4);
  for (const { d, x } of track.suds) {
    assert.ok(track.slick(d, x));
    assert.ok(track.slick(d + track.length * 2, x), "the same patch is there on every lap");
    assert.ok(!track.slick(d, x + SUDS.halfWidth + 0.01));
    assert.ok(!track.slick(d + SUDS.run / 2 + 0.01, x));
    // A dry lane always remains beside the foam.
    assert.ok(Math.abs(x) + SUDS.halfWidth < WIDTH);
    assert.ok(Math.abs(x) > 0.5);
  }
});

test("the big leap flies further than an ordinary ramp and lines up both hoops", () => {
  const track = course("bath");
  const ramp = track.items.find((o) => o.kind === "ramp" && o.kick);
  assert.equal(ramp.kick, LEAP);
  assert.ok(LEAP > KICK);
  const hoops = track.items.filter((o) => o.kind === "sky" && o.d > ramp.d && o.d < ramp.d + 20);
  assert.equal(hoops.length, 2);
  const race = createRace({ options: { stageId: "bath", difficulty: "standard" } });
  while (!race.ended) race.update(1 / 60, race.botPolicy(0));
  const [car] = race.cars;
  assert.ok(car.launches > 0, "the leap is counted");
  assert.ok(car.foamDrifts >= 4, "the foam goal is attainable");
  assert.equal(car.place, 1);
});

test("suds melt into one closed, outward facing skin", () => {
  for (const g of [peaks(3, 18, 0.6, 9), melt([{ c: [0, 0, 0], r: [1, 1, 1] }, { c: [1.2, 0, 0], r: [1, 1, 1] }], 0.3)]) {
    const p = g.attributes.position,
      n = g.attributes.normal,
      at = new T.Vector3(),
      up = new T.Vector3();
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i);
      up.fromBufferAttribute(n, i);
      assert.ok(Number.isFinite(at.length()) && at.length() < 3);
      assert.ok(Math.abs(up.length() - 1) < 1e-3);
    }
    assert.ok(g.index.count > 300);
  }
});

test("the bath keeps its ducks, suds and furniture off the racing surface", () => {
  const scene = new T.Scene(),
    track = course("bath");
  const room = bathroom(scene, track, false, true);
  const racers = Array.from({ length: 6 }, () => ({ distance: 0, x: 0, air: 0, speed: 0 }));
  const cars = racers.map(() => ({ car: new T.Object3D() }));
  room.animate(0, [0], cars, racers);
  scene.updateMatrixWorld(true);
  // Hash the centre line into cells, then look at every vertex near the road.
  const cells = new Map(),
    key = (x, z) => Math.round(x / 8) + ":" + Math.round(z / 8);
  for (let d = 0; d < track.length; d += 0.5) {
    const s = track.sample(d),
      k = key(s.x, s.z);
    cells.set(k, [...(cells.get(k) ?? []), s]);
  }
  const at = new T.Vector3(),
    frame = new T.Matrix4();
  const blocked = [];
  scene.traverse((o) => {
    if (!o.isMesh || /Soap|Bathwater|Foam carpet|Flying suds|Running tap/.test(o.name)) return;
    const p = o.geometry.attributes.position;
    for (let n = 0; n < (o.isInstancedMesh ? o.count : 1); n++) {
      if (o.isInstancedMesh) o.getMatrixAt(n, frame);
      for (let i = 0; i < p.count; i++) {
        at.fromBufferAttribute(p, i);
        if (o.isInstancedMesh) at.applyMatrix4(frame);
        at.applyMatrix4(o.matrixWorld);
        const cx = Math.round(at.x / 8),
          cz = Math.round(at.z / 8);
        for (let u = -1; u <= 1; u++)
          for (let v = -1; v <= 1; v++)
            for (const s of cells.get(cx + u + ":" + (cz + v)) ?? []) {
              const along = (at.x - s.x) * s.dx + (at.z - s.z) * s.dz;
              if (Math.abs(along) > 0.3) continue;
              const side = Math.abs((at.z - s.z) * s.dx - (at.x - s.x) * s.dz);
              const above = at.y - s.y;
              if (side < 5.2 && above > 0.12 && above < 7) blocked.push([o.name, side.toFixed(2), above.toFixed(2)]);
            }
      }
    }
  });
  assert.deepEqual(blocked.slice(0, 5), []);
});

test("a soap film opens for a car and heals", () => {
  const film = soapFilm(7);
  const { hits } = film.mesh.material.uniforms;
  film.pass(1.5, -3);
  assert.equal(hits.value.filter((h) => h.z === 0).length, 1);
  for (let i = 0; i < 400; i++) film.step(1 / 60, i / 60);
  assert.ok(hits.value.every((h) => h.z > 2.6));
});

test("foam lights the sparks on a straight and gives up some grip", () => {
  const run = (slick, ticks, input) => {
    const car = Object.assign(createDriver(), { speed: 20 });
    for (let i = 0; i < ticks; i++) drive(car, input, { bend: 0, slick });
    return car;
  };
  const held = { x: 0, y: 1, alt: true };
  assert.equal(run(false, 18, held).drift, 0, "a dry straight never charges");
  assert.ok(run(true, 18, held).drift >= DRIFT_READY);
  const turn = { x: 1, y: 1 };
  assert.ok(run(true, 6, turn).x < run(false, 6, turn).x * 0.7);
  assert.deepEqual(run(undefined, 30, turn), run(false, 30, turn));
});

test("the room is heard: ducks squeak, foam fizzes, the tap swells, and nothing sticks", () => {
  const notes = [];
  const param = () => {
    const p = { value: 0, aim: 0 };
    p.setTargetAtTime = (v) => {
      assert.ok(Number.isFinite(v));
      p.aim = v;
    };
    p.setValueAtTime = p.exponentialRampToValueAtTime = (v) => assert.ok(v > 0 && Number.isFinite(v));
    return p;
  };
  const gains = [];
  const node = (extra = {}) => ({ connect() {}, disconnect() {}, start() {}, stop() {}, ...extra });
  const ctx = {
    currentTime: 0,
    createBufferSource: () => node(),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createGain() {
      const made = node({ gain: param() });
      gains.push(made.gain);
      return made;
    },
    createStereoPanner: () => node({ pan: param() }),
    createOscillator() {
      const made = node({ frequency: param() });
      made.start = () => notes.push(made.type);
      return made;
    },
  };
  const race = createRace({ seed: 7, options: { stageId: "bath", coopMode: "solo" } }),
    sound = washSound(ctx, null, null, race.track, {
      tap: { x: 54.5, z: 38.5 },
      ducks: [40, 120, 300].map((d) => ({ ...race.track.sample(d, 9), scale: 3 })),
      films: [164],
    });
  const [tap, foam] = gains;
  let loud = 0,
    fizz = 0;
  for (let tick = 0; tick < 1500; tick++) {
    race.update(1 / 60, race.botPolicy(0, { traits: { riskTolerance: 0.9 } }));
    const car = race.cars[0];
    ctx.currentTime = tick / 60;
    sound.update([car], tick);
    loud = Math.max(loud, tap.aim);
    if (foam.aim > 0) fizz++;
    assert.equal(foam.aim > 0, car.air < 0.05 && !car.finishAt && race.track.slick(car.distance, car.x));
  }
  // A squeak is two notes. One lap passes each duck once.
  const squeaks = notes.filter((type) => type === "triangle").length / 2;
  assert.ok(squeaks >= 3 && squeaks <= 6, squeaks + " squeaks");
  assert.ok(loud > 0.1 && tap.aim < loud / 2, "the tap fades behind the car");
  assert.ok(notes.includes("sine"), "the soap film pops");
  sound.stop();
});
