import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";

// Only the opt-in comparison needs Git. Load the three original modules in
// memory so the exact same fixture can run on either side of the change.
const base = "71b777e0fbd4371269da6d57f953692ecb8ec606";
if (process.argv.includes("--reference")) {
  const { registerHooks } = await import("node:module");
  const originals = new Map();
  for (const name of ["sim","vehicles","operators"]) {
    const path = "src/games/blockzero/" + name + ".js";
    originals.set(new URL("../"+path,import.meta.url).href, execFileSync("git",["show",base+":"+path],{ encoding:"utf8" }));
  }
  registerHooks({ load(url, context, next) {
    if (originals.has(url)) return { format:"module", shortCircuit:true, source:originals.get(url) };
    return next(url,context);
  } });
}
const { group } = await import("../scripts/blockzero/cyber/render.mjs");
const { mapWorld } = await import("../src/games/blockzero/maps/registry.js");
const { createMatch, random, TICK } = await import("../src/games/blockzero/sim.js");
const { createFleet } = await import("../src/games/blockzero/vehicles.js");
const { createOperators } = await import("../src/games/blockzero/operators.js");
const { lightRig } = await import("../src/games/blockzero/world.js");

const collect = global.gc ?? (() => { setFlagsFromString("--expose-gc"); return runInNewContext("gc"); })();
const samples = 600;
function summary(times) {
  times.sort();
  const rank = p => times[Math.ceil(times.length * p) - 1];
  return { mean: times.reduce((a,b) => a+b, 0) / times.length, p50: rank(.5), p95: rank(.95), p99: rank(.99) };
}

// Measure retained heap separately. Neither a collection nor event hashing belongs in a timed tick.
function heap(run) {
  collect();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < samples; i++) run();
  collect();
  return (process.memoryUsage().heapUsed - before) / samples;
}

const rounds = [["verdantnexus",48], ["verdantnexus",100], ["neorebirth",48]];
const practice = process.argv.includes("--practice");
function start(map, size) {
  // A local loadout triggers six seconds of nonlethal practice. Headless
  // matches without one start directly on the ground with damage enabled.
  return createMatch({ world: mapWorld(map), mode: "resurgence", size, seed:271, player: practice ? { loadout: {} } : {} });
}

function simulation(map, size) {
  const events = [], times = new Float64Array(samples);
  let match = start(map, size);
  function advance() { match.step(); match.drain(events); }
  for (let i = 0; i < 30; i++) advance();
  for (let i = 0; i < samples; i++) {
    const at = performance.now();
    match.step();
    times[i] = performance.now() - at;
    match.drain(events);
  }
  assert.equal(match.tick, 630);
  assert.equal(match.list.length, size);
  match = start(map, size);
  for (let i = 0; i < 30; i++) advance();
  const retained = heap(advance);
  assert.equal(match.tick, 630);
  return { ...summary(times), retained };
}

// Wave 25B times these four entry points together, including their nested work.
function fleet() {
  const match = createMatch({ world: mapWorld("verdantnexus"), mode: "resurgence", size: 100, seed: 3 });
  const times = new Float64Array(10/TICK), events = [];
  const { crew, drive, tick, separate } = match.fleet;
  let spent = 0;
  for (const key of ["crew","drive","tick","separate"]) {
    const run = match.fleet[key];
    match.fleet[key] = (...args) => {
      const at = performance.now();
      const result = run(...args);
      spent += performance.now() - at;
      return result;
    };
  }
  for (let i = 0; i < 30/TICK; i++) { match.step(); match.drain(events); }
  for (let i = 0; i < times.length; i++) {
    spent = 0;
    match.step();
    times[i] = spent;
    match.drain(events);
  }
  assert.equal(match.tick, 40/TICK);
  // Isolate heap growth from pathfinding, combat and the timing wrappers.
  // Keep the roster and hulls from the end of the timed match.
  function advance() {
    tick(TICK);
    for (const p of match.list) if (p.alive) {
      if (p.bot) crew(p,p.brain.goal,.6,TICK,p.brain.target,match.ring);
      if (p.ride && !p.seat) drive(p.ride,p.ride.ai,TICK);
      else separate(p);
    }
  }
  for (let i=0;i<samples;i++) advance();
  return { ...summary(times), retained:heap(advance) };
}

async function assets() {
  const file = name => new URL("../public/blockzero/weapons/" + name, import.meta.url);
  const pack = { moves: JSON.parse(readFileSync(file("moves.json"))) };
  for (const key of ["operator","street","cyber","vanguard","lite"]) pack[key] = await group(file(key + ".glb").pathname);
  return pack;
}

function operators(pack, size) {
  const camera = new THREE.PerspectiveCamera(60,16/9,.05,900);
  const ops = createOperators({ scene: new THREE.Scene(), pack, camera, rig: lightRig(), capacity: size });
  // Every actor is visible. Exercise both full solves and distant replay at 120 Hz.
  const cast = Array.from({ length: size }, (_, id) => ({
    id, team: id%2, look: id%20, gun: ["bx14","koi9","sunbird"][id%3], fit: { optic: "holo" },
    x: id%8 - 3.5, y: 0, z: -8 - 6*Math.floor(id/8), vx: .8, vz: -4, yaw: .4, pitch: .1,
    alive: true, grounded: true, ads: id%2, reload: 0, slide: 0, throwing: 0, melee: 0
  }));
  const options = { cull: true, spread: true }, times = new Float64Array(samples);
  let frame = 0;
  function advance() { ops.update(cast, TICK, ++frame*TICK, options); }
  const keep = Math.random;
  try {
    Math.random = random(271);
    for (let i = 0; i < 30; i++) advance();
    for (let i = 0; i < samples; i++) {
      const at = performance.now();
      advance();
      times[i] = performance.now() - at;
    }
    assert.equal(ops.mesh.instanceCount, size);
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
    ops.mesh.customDepthMaterial.onBeforeCompile(shader);
    const bones = shader.uniforms.uBones.value.image.data;
    const hash = createHash("sha256").update(bones).digest("hex");
    const retained = heap(advance);
    return { ...summary(times), retained, hash };
  } finally {
    Math.random = keep;
    ops.dispose();
  }
}

async function benchmark() {
  const rows = {};
  for (const [map,size] of rounds) rows[map+size] = simulation(map,size);
  rows.fleet100 = fleet();
  const pack = await assets();
  for (const size of [48,100]) rows["ops"+size] = operators(pack,size);
  return rows;
}

// Keep events in emission order and include unrounded motion, weapons, AI routes and hulls.
// A deterministic change to gameplay must fail even if two new runs agree with each other.
function replay(map, size, seed, ticks) {
  const m = createMatch({ world: mapWorld(map), mode: map === "testsite" ? "tdm" : "resurgence", seed, size });
  const hash = createHash("sha256"), events = [];
  for (let i = 0; i < ticks; i++) {
    m.step();
    hash.update(JSON.stringify(m.drain(events)));
    if ((i+1)%30) continue;
    const players = m.list.map(p => [
      p.id,p.x,p.y,p.z,p.vx,p.vy,p.vz,p.yaw,p.pitch,p.height,p.grounded,p.slide,p.hp,p.shield,p.alive,
      p.kills,p.deaths,p.assists,p.score,p.shots,p.hits,p.gun,p.guns.map(g => [g.id,g.mag,g.reserve]),
      p.ride?.id,p.seat,p.redeployAt,p.brain?.target?.id,p.brain?.at,p.brain?.path.map(n => n.i)
    ]);
    const hulls = m.vehicles.map(v => [v.x,v.y,v.z,v.yaw,v.pitch,v.roll,v.hp,v.speed,v.seats,v.ai.end?.i]);
    hash.update(JSON.stringify([m.tick,players,hulls,m.ring,m.score,m.winner]));
  }
  assert.equal(m.tick,ticks);
  return hash.digest("hex");
}

// Both Linux x86_64 and macOS arm64 digests were verified bit-identical to 71b777e
// (libm transcendental rounding differs by 1 ULP between platforms).
const recordings = [
  ["verdantnexus",48,271,630,{linux:"41aea5f2474a1b940cd8712a0ac7c352b74327261e36f68e11feb93abf006291",darwin:"fc1829e1d4685a1581b9c0e0ed2f5a26e0a8f5442964d7bb7e9ce82cacb3706a"}],
  ["verdantnexus",100,3,4800,{linux:"df53e7f2e1ee2417f687149366da9db253b879a3ad369c7a2e2a460a1db8f1a0",darwin:"3533a3a577b17da35f7fd46692282073d5b0960136a159029928d2528b6893ab"}],
  ["neorebirth",48,271,630,{linux:"349b5037aa362d20cfea0fe93673fd4a5553a63240bebddc2fe6ddcc63b2ad0f",darwin:"ea218f5b1c7495c25d62d9249c9f81f701ec516608a0512076696d04658fecc0"}],
  ["testsite",12,271,630,{linux:"0d21e964fabdca986fa609bceb4e7d2c3f8ee7e66766c8ec0e2beec0983bbd4d",darwin:"dedcad58595380b301d8625f0a918d94460f6ad425f043f9c8a0724a7d987bf9"}]
];
const palettes = {
  ops48: "9b9170789256847f6559123137bbdeae8ba82af8f976de0303b97aa008ba7d60",
  ops100: "81c7a76e892482f6e46f81e7dad7b66dd9fe209e6174946090f7ede8c449ac4b"
};

function check(rows) {
  for (const [name,row] of Object.entries(rows)) {
    assert.ok(row.p50>0 && row.p50<=row.p95 && row.p95<=row.p99, name);
    assert.ok(row.p95<1000/120 && row.p99<1000/60, name+" "+JSON.stringify(row));
    if (palettes[name]) assert.equal(row.hash,palettes[name],name+" bone texture");
    if (name==="fleet100") {
      assert.ok(row.mean<.150 && row.p95<.150 && row.p99<.150, "fleet "+JSON.stringify(row));
    }
    assert.ok(row.retained < (name.startsWith("ops") || name==="fleet100" ? 256 : 2048),name+" retained bytes per update "+row.retained);
  }
}

// Keep relative timing and the tighter 120 Hz tail check out of parallel CI.
// The median is taken separately for each statistic, never across pooled ticks.
function compare() {
  const runs = [[],[]];
  for (let i=0;i<5;i++) for (const side of i%2?[1,0]:[0,1]) {
    const args = ["--expose-gc",fileURLToPath(import.meta.url),"--bench"];
    if (side===0) args.push("--reference");
    if (practice) args.push("--practice");
    const result = JSON.parse(execFileSync(process.execPath,args,{encoding:"utf8"}));
    console.error(side?"candidate":"reference",i+1,result.verdantnexus100.p99.toFixed(3),"ms Verdant 100 p99");
    runs[side].push(result);
    for (const name in palettes) assert.equal(result[name].hash,palettes[name]);
  }
  const [before,after] = runs.map(group => {
    const rows = structuredClone(group[0]);
    for (const name in rows) for (const key in rows[name]) if (key!=="hash") {
      rows[name][key]=group.map(r=>r[name][key]).sort((a,b)=>a-b)[2];
    }
    return rows;
  });
  console.log(JSON.stringify({before,after},null,2));
  check(after);
  for (const name in after) {
    const metric=name==="fleet100"?"mean":"p50";
    assert.ok(after[name][metric]<before[name][metric],name+" "+metric+" speedup");
    assert.ok(after[name].p99<1000/120,name+" p99");
  }
}

if (process.argv.includes("--bench")) console.log(JSON.stringify(await benchmark()));
else if (process.argv.includes("--compare")) compare();
else {
  test("600 steady 120 Hz ticks and poses keep bounded tails and retained heap", async t => {
    const rows = await benchmark();
    t.diagnostic(JSON.stringify(rows));
    check(rows);
  });

  for (const [map,size,seed,ticks,digests] of recordings) {
    test(map+" "+size+" players reproduce the original seeded events, routes and physics twice", () => {
      const expected = digests[process.platform];
      const first = replay(map,size,seed,ticks);
      if (expected) assert.equal(first,expected);
      assert.equal(replay(map,size,seed,ticks),first);
    });
  }

  test("a tied landing site in another tile wins in survey order", () => {
    const col = { blocked:()=>false, ground:()=>0, inside:()=>false, raycast:()=>null };
    const p = {id:1,bot:true,hp:100,team:1};
    const fleet = createFleet("neorebirth",()=>col,[p],{size:[240,180]});
    const left={x:-1,y:0,z:0}, right={x:1,y:0,z:0};
    fleet.survey([left,right,{x:0,y:2,z:0}]);
    const heli=fleet.list[1];
    Object.assign(p,{x:heli.x,y:heli.y,z:heli.z});
    assert.ok(fleet.request(p,1));
    fleet.crew(p,{x:0,y:0,z:0},1,TICK,null,null);
    assert.equal(heli.ai.end,left);
  });
}
