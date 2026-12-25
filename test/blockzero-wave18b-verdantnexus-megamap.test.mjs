import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import { titles } from "../src/catalog.js";
import { createCollision } from "../src/games/blockzero/collision.js";
import { rooftops } from "../src/games/blockzero/flags.js";
import { readRotation, rotationPacket } from "../src/games/blockzero/rules.js";
import { arenas, mapNames, playerCap, resurgenceMaps } from "../src/games/blockzero/maps/catalog.js";
import { extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { isIndoorsAt, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch, random } from "../src/games/blockzero/sim.js";
import { createFleet } from "../src/games/blockzero/vehicles.js";
import { readVehicles, VEHICLE_BYTES, writeVehicles } from "../src/games/blockzero/vehicle-wire.js";
import { FPS_MAPS } from "../worker/fps-protocol.js";
import { FpsRoom, movePlayer } from "../worker/fps-room.js";
import { cpuNow } from "./support/cpu-clock.mjs";

const id = "verdantnexus";
const root = new URL("../public/blockzero/", import.meta.url);
const read = path => readFileSync(new URL(path, root));
const file = name => read("maps/" + id + "/" + name);
const m = extraMaps[id];
const distinct = points => new Set(points.map(([x, y, z]) => [x, y, z].join(","))).size;
const roomFor = (mode, size = playerCap(id,mode)) => new FpsRoom({
  map:id, mode, maxPlayers:size, targetPlayers:size, random:random(17),
});

test("Verdant Nexus appends wire index 11 and ships the same map online and offline", () => {
  assert.equal(arenas.indexOf(id), 11);
  assert.equal(FPS_MAPS[11], id);
  const packet = rotationPacket({map:id,mode:"resurgence",difficulty:"standard"});
  assert.equal(new Uint8Array(packet)[1],11);
  assert.equal(readRotation(packet).map,id);
  assert.equal(mapNames[id], "Verdant Nexus");
  assert.ok(resurgenceMaps.includes(id));
  assert.deepEqual(m, JSON.parse(file("manifest.json")));
  assert.ok(m.size.every(n => n >= 560));
  const area = ([x,z]) => x*z;
  assert.ok(area(m.size) > 2.5 * area(extraMaps.neorebirth.size));
  assert.ok(m.zones.length >= 5 && m.hardpoints.length >= 5);
  assert.equal(m.domination.length, 3);
  assert.equal(new Set(m.colliders.map(c => c.join(","))).size, m.colliders.length);
  assert.deepEqual(rooftops[id], m.flags);
  assert.equal(m.flags.length, 2);
  const {collision} = mapWorld(id);
  for (const [x,y,z] of m.flags) for (const u of [-2.96,2.96]) {
    assert.ok(Math.abs(collision.ground(x+u,y,z,.02,.01)-y) < .001);
  }
});

test("team, free-for-all and battle pools have clear ground and unobstructed drop columns", () => {
  const {nav, collision:col, manifest:{spawns}} = mapWorld(id);
  assert.ok(spawns.alpha.length >= 60 && spawns.bravo.length >= 60);
  assert.ok(spawns.alpha.every(([x]) => x < 0) && spawns.bravo.every(([x]) => x > 0));
  assert.ok(spawns.ffa.length >= 120);
  for (const name of ["br","resurgence"]) {
    assert.equal(playerCap(id,name), 100);
    assert.ok(spawns[name].length >= 100);
    for (const axis of [0,2]) {
      const coords = spawns[name].map(p => p[axis]);
      assert.ok(Math.max(...coords) - Math.min(...coords) > 500);
    }
  }
  for (const pool of Object.values(spawns)) {
    assert.equal(distinct(pool), pool.length);
    for (const [x,y,z] of pool) {
      assert.equal(col.ground(x,y,z,.2,.46), y);
      assert.ok(!col.blocked(x,y,z,1.36,1.82,.01));
      assert.equal(col.ceiling(x,y+.01,z,1.36), Infinity);
      const n = nav.near(x,y,z);
      assert.ok(n && Math.hypot(n.x-x,n.y-y,n.z-z) < 1);
    }
  }
  assert.equal(distinct([...spawns.ffa,...spawns.br]), spawns.ffa.length+spawns.br.length);
});

test("the published graph matches reachable client cells, links and return routes", t => {
  const {nav} = mapWorld(id);
  const {gap,nodes} = JSON.parse(file("navmesh.json"));
  assert.equal(gap, nav.gap);
  assert.equal(nodes.length, nav.nodes.length);
  assert.ok(nodes.length > 190000);
  const ids = new Map(nav.nodes.map((p,i) => [p.i,i]));
  const incoming = nodes.map(() => []);
  let edges = 0;
  for (const [i,[x,y,z,cover,sight,links]] of nodes.entries()) {
    const p = nav.nodes[i];
    assert.ok(Math.max(Math.abs(x-p.x),Math.abs(y-p.y),Math.abs(z-p.z)) <= .00501);
    assert.equal(cover,p.cover);
    assert.equal(sight,Math.round(p.sight));
    assert.equal(links.length,p.to.length);
    for (const [j,target] of links.entries()) {
      assert.equal(target,ids.get(p.to[j]));
      incoming[target].push(i);
      edges++;
    }
  }
  for (const rows of [nodes.map(row => row[5]), incoming]) {
    const reachable = new Set([0]);
    for (const i of reachable) for (const j of rows[i]) reachable.add(j);
    assert.equal(reachable.size, nodes.length);
  }
  t.diagnostic(nodes.length+" reachable nodes and "+edges+" directed edges");
});

test("walk both ways through the Citadel lobbies and switchback stairs to the skywalks", () => {
  const {nav,collision} = mapWorld(id);
  const at = (x,y,z) => {
    const p = nav.near(x,y,z);
    assert.ok(p && Math.hypot(p.x-x,p.z-z) <= 1 && Math.abs(p.y-y) < .31, [x,y,z].join(","));
    return p;
  };
  assert.equal(m.buildings.length,4);
  for (const [x,z] of m.buildings) {
    const dir = -Math.sign(z);
    const street = at(x,0,z+dir*13), roof = at(x,9,z);
    for (const y of [0,3,6]) {
      const n = at(x,y,z+6*dir);
      assert.ok(isIndoorsAt(id,n.x,n.y,n.z));
      assert.ok(!collision.blocked(n.x,n.y,n.z,.36,1.82));
      const stair = at(x,y+1.5,z-(y===3?2:7)*dir);
      assert.ok(stair.y > y && stair.y < y+3);
    }
    const ascent = nav.path(street,roof);
    assert.equal(ascent.at(-1)?.i,roof.i);
    for (const y of [1.5,4.5,7.5]) assert.ok(ascent.some(p => Math.abs(p.y-y)<.36));
    // The fastest return route uses legal one-way drops through stairwells.
    // A walker can also descend all three flights without using drop links.
    assert.equal(nav.path(roof,street).at(-1)?.i,street.i);
    for (const y of [0,3,6]) {
      const dz = z-(y===3?2:7)*dir, sign = (y===3?-1:1)*dir;
      const a = {x:x-5*sign,y,z:dz}, b = {x:x+5*sign,y:y+3,z:dz};
      assert.ok(nav.walk(a,b) && nav.walk(b,a));
    }
    const bridge = nav.path(roof,at(0,9,z));
    assert.ok(bridge.length > 20 && bridge.every(p => p.y===9));
  }
  for (const {p:[x,y,z]} of m.hardpoints) at(x,y,z);
  for (const [left,y,back,right,,front] of m.indoor.slice(4)) {
    const n = at((left+right)/2,y,(back+front)/2+2);
    assert.ok(isIndoorsAt(id,n.x,n.y,n.z));
  }
});

test("six rover bays and four helipads have clearance and active vehicles round-trip and drive", () => {
  const {collision} = mapWorld(id), players = [];
  const fleet = createFleet(id,()=>collision,players);
  assert.equal(m.vehicles.rover.length,6);
  assert.equal(m.vehicles.heli.length,4);
  const pads = Object.values(m.vehicles).flat();
  assert.equal(distinct(pads),10);
  // Reserve hulls are static cover. Check their pads with that cover removed,
  // then check the active fleet against the complete shipping collision.
  const empty = createCollision(m.colliders.filter((_,i) => !m.parkedColliders.includes(i)),m.size);
  for (const [kind,starts] of Object.entries(m.vehicles)) for (const [x,y,z] of starts) {
    const air = kind==="heli";
    assert.equal(empty.ground(x,y,z,.1,.05),y);
    assert.ok(!empty.blocked(x,y,z,air?2.65:2.25,3,.01));
    if (air) assert.ok(!empty.blocked(x,y+2.72,z,4.8,45,0));
    const active = fleet.list.some(v => v.x===x && v.y===y && v.z===z && v.kind===kind);
    assert.equal(collision.blocked(x,y,z,air?2.65:2.25,3,.01), !active);
  }
  assert.equal(fleet.list.length+m.parkedColliders.length,12,"the ten bays of the map and the pads of the Quadra and the bike");
  assert.ok(fleet.list.some(v => v.air) && fleet.list.some(v => !v.air));
  const view = new DataView(new ArrayBuffer(fleet.list.length*VEHICLE_BYTES));
  assert.equal(writeVehicles(view,0,fleet.list),view.byteLength);
  const snapshot = readVehicles(view,0,fleet.list.length);
  for (const [i,v] of fleet.list.entries()) {
    const {x,y,z,kind} = snapshot[i];
    assert.deepEqual([x,y,z,kind],[v.x,v.y,v.z,v.kind]);
    const driver = {id:i+1,team:1,x:x+3,y,z,hp:100};
    players.push(driver);
    assert.ok(fleet.request(driver,1));
    for (let tick=0;tick<30;tick++) fleet.drive(v,v.air?{buttons:4}:{moveZ:1},1/30);
    assert.ok(v.air ? v.y>y+5 : Math.hypot(v.x-x,v.z-z)>6);
  }
});

test("the rover hull clears an entire 1.78 km lap, including the bridge and two underpasses", () => {
  const {collision:col} = mapWorld(id);
  let y = 0, peak = 0;
  for (let side=0;side<4;side++) {
    const point = (x,z) => {
      for (let turn=0;turn<side;turn++) [x,z] = [z,-x];
      const top = col.ground(x,y,z,.1,.48,false);
      assert.ok(Math.abs(top-y)<.5 && !col.blocked(x,top,z,2.25,2.1,.48), [x,y,z].join(","));
      y = top;
      peak = Math.max(peak,y);
    };
    for (let x=-190;x<=190;x+=.25) point(x,232);
    for (let i=1;i<=270;i++) point(190+42*Math.sin(i*Math.PI/540),190+42*Math.cos(i*Math.PI/540));
  }
  assert.equal(y,0);
  assert.equal(peak,5);
});

test("worker bots walk from every ground spawn, objective and interior to each hardpoint", t => {
  const room = roomFor("hardpoint",2);
  const initial = room.players[0], goals = room.map.hardpoints;
  // Isolate movement and the cached foot routes from combat and boarding.
  room.players.length = 1;
  room.vehicles.length = 0;
  const floors = m.buildings.flatMap(([x,z]) => [0,3,6].map(y => [x,y,z-Math.sign(z)*6]));
  const labsAndLookouts = m.indoor.slice(m.buildings.length).flatMap(([left,y,back,right,,front]) => {
    const x = (left+right)/2, z = (back+front)/2+2;
    return y>0 ? [[x,y,z],[x,y+3,z]] : [[x,y,z]];
  });
  const starts = [...room.map.spawns,...goals,...floors,...labsAndLookouts];
  for (const [index,[tx,ty,tz]] of goals.entries()) {
    room.hardpointIdx = index;
    assert.equal(room.nav.nearest({x:tx,y:ty,z:tz}).y,ty);
    for (const [x,y,z] of starts) {
      const bot = {...initial,x,y,z,input:{...initial.input}};
      room.players[0] = bot;
      const arrived = () => Math.abs(bot.y-ty)<.4 && Math.hypot(bot.x-tx,bot.z-tz)<2.6;
      for (room.serverTick=0;room.serverTick<3800 && !arrived();room.serverTick++) {
        room.think(bot);
        movePlayer(bot,bot.input,room.map);
      }
      assert.ok(arrived(),[x,y,z]+" to "+[tx,ty,tz]+" stopped at "+[bot.x,bot.y,bot.z]);
    }
  }
  t.diagnostic(starts.length*goals.length+" routes across "+room.nav.nodes.length+" worker nodes");
});

test("the directory room starts all four ground modes with distinct seats", () => {
  for (const mode of ["tdm","domination","hardpoint","ffa"]) {
    const room = roomFor(mode);
    assert.equal(room.players.length,playerCap(id,mode));
    assert.equal(distinct(room.players.map(p => [p.x,p.y,p.z])),room.players.length);
    room.tick();
    assert.ok(room.players.every(p => p.hp>0 && Number.isFinite(p.x+p.y+p.z)));
  }
});

for (const mode of ["br","resurgence"]) test("100-player "+mode+" insertions and live bot simulation", t => {
  const world = mapWorld(id);
  const match = createMatch({world,mode,size:100,seed:17});
  assert.equal(match.list.length,100);
  assert.ok(match.list.every(p => p.alive && Number.isFinite(p.x+p.y+p.z)));
  const room = roomFor(mode);
  assert.equal(room.players.length,100);
  assert.equal(new Set(room.players.map(p => p.x+","+p.z)).size,100);
  for (const p of room.players) {
    assert.ok(!p.grounded && p.y>=9);
    assert.equal(world.collision.ceiling(p.x,.01,p.z,.36),Infinity);
    const drop = {...p};
    for (let tick=0;tick<60 && !drop.grounded;tick++) movePlayer(drop,{},room.map);
    assert.ok(drop.grounded && drop.y===0);
  }
  const count = mode==="br"?300:3600;
  let elapsed = 0;
  for (let k=0;k<count && !room.ended;k++) {
    const start = cpuNow();
    room.tick();
    elapsed += cpuNow()-start;
    for (const p of room.players) {
      assert.ok(Number.isFinite(p.x+p.y+p.z+p.vx+p.vy+p.vz+p.hp+p.yaw+p.pitch));
      assert.ok(Math.max(Math.abs(p.x),Math.abs(p.z)) <= 280);
    }
  }
  assert.ok(room.serverTick >= 300);
  t.diagnostic("bot fill including initial combat, "+room.serverTick+" ticks, "+(elapsed/room.serverTick).toFixed(4)+" ms/tick");
});

test("100 active input-driven Resurgence players stay under 0.15 ms per simulation tick", t => {
  const room = roomFor("resurgence");
  // Exercise the full player count throughout. No bot decisions, socket I/O or
  // shooting. Use the innermost authored drops to stay inside the first ring.
  const dist = ([x,,z]) => x*x+z*z;
  const drops = [...m.spawns.resurgence].sort((a,b) => dist(a)-dist(b));
  for (const [i,p] of room.players.entries()) {
    p.isBot = false;
    [p.x,,p.z] = drops[i];
    p.spawnX = p.x;
    p.spawnZ = p.z;
  }
  function run(ticks) {
    const start = cpuNow();
    for (let k=0;k<ticks;k++) {
      for (const p of room.players) {
        p.lastInput = room.serverTick;
        p.input.moveX = k%30<15 ? .7 : -.7;
        p.input.moveZ = k%50<25 ? .7 : -.7;
      }
      room.tick();
    }
    return (cpuNow()-start)/ticks;
  }
  run(450);
  const average = run(1350);
  assert.equal(room.serverTick,1800);
  assert.equal(room.players.filter(p => p.hp>0 && !p.away && Number.isFinite(p.x+p.y+p.z)).length,100);
  t.diagnostic(average.toFixed(4)+" ms/tick at 100 active players");
  assert.ok(average < .15,average);
});

function webp(bytes) {
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length);
  if (bytes.toString("ascii",12,16)==="VP8X") return [bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1];
  assert.equal(bytes.toString("ascii",12,16),"VP8 ");
  return [bytes.readUInt16LE(26)&16383,bytes.readUInt16LE(28)&16383];
}

test("the High map stays under 240k placed triangles and all three streaming budgets", t => {
  const main = file("world.glb"), props = read("tex/"+id+".glb"), detail = read("tex/"+id+"-detail.glb");
  assert.ok(main.length<=2400000 && props.length<=1400000 && detail.length<=2400000);
  const triangles = bytes => {
    const doc = JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
    assert.ok(doc.extensionsRequired.includes("EXT_meshopt_compression"));
    return Object.fromEntries(doc.nodes.map(({name,mesh}) => [name, doc.meshes[mesh].primitives
      .reduce((sum,p) => sum+doc.accessors[p.indices].count/3,0)]));
  };
  const models = triangles(detail);
  const staticCount = [main,props].flatMap(bytes => Object.values(triangles(bytes))).reduce((a,b) => a+b,0);
  const batched = m.detail.reduce((sum,[key]) => sum+models[key],0);
  assert.ok(m.detail.filter(([k]) => ["pine","fir","jacaranda"].includes(k)).length>1000);
  assert.ok(staticCount+batched < 240000);
  t.diagnostic(staticCount+" fixed + "+batched+" instanced triangles across "+m.detail.length+" placements");
  assert.deepEqual(webp(file("sky.webp")),[2048,1024]);
  assert.match(file("probe.hdr").toString("ascii",0,100),/-Y 256 \+X 512/);
  for (const shot of ["aerial","city-street","interior","forest-ridge","biodome-harbor"]) {
    assert.deepEqual(webp(read("../../docs/performance/blockzero-wave18b/"+id+"-"+shot+".webp")),[1920,1080]);
  }
});

const offline = new URL("../dist/offline/",import.meta.url);
test("all built offline games stay below 2.5 MB", {skip:!existsSync(offline) && "run npm run build first"}, () => {
  const files = readdirSync(offline).filter(f => f.endsWith(".html"));
  assert.deepEqual(files.sort(),titles.map(g => g.id + ".html").sort());
  assert.ok(files.includes("blockzero.html"));
  for (const name of files) assert.ok(statSync(new URL(name,offline)).size<2500000,name);
});
