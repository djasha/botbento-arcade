import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { maps, mapWorld, loadMap } from "../src/games/blockzero/maps/registry.js";
import { createPredictor } from "../src/games/blockzero/net.js";
import { createMatch, STAND, TICK } from "../src/games/blockzero/sim.js";
import { ENVIRONMENTS } from "../src/games/blockzero/sfx-space.js";
import { rooftops } from "../src/games/blockzero/flags.js";
import { FPS_MAPS } from "../worker/fps-protocol.js";
import { FpsRoom, movePlayer, handleFps, maps as layouts } from "../worker/fps-room.js";
import { FpsDirectory } from "../worker/fps-directory.js";

const root = new URL("../public/blockzero/", import.meta.url);
const modes = ["tdm", "ffa", "hardpoint", "domination", "br"];
const sides = [-1, 1];
const near = (a, b) => Math.abs(a-b) < .001;

function checkWebP(bytes, seen, limit = 1024) {
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  const format = bytes.toString("ascii", 12, 16);
  assert.ok(["VP8 ", "VP8X"].includes(format));
  const size = format === "VP8X" ? [24,27].map(i => bytes.readUIntLE(i,3)+1)
    : [26,28].map(i => bytes.readUInt16LE(i) & 16383);
  assert.ok(size.every(n => n > 0 && n <= limit), "WebP dimensions " + size);
  assert.ok(!seen.some(b => b.equals(bytes)), "duplicate image");
  seen.push(bytes);
}

function checkMesh(bytes, seen) {
  const end = 20 + bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString("utf8", 20, end));
  for (const ext of ["EXT_meshopt_compression", "KHR_mesh_quantization", "EXT_texture_webp"])
    assert.ok(gltf.extensionsUsed.includes(ext), ext);
  const dataMaps = new Set();
  for (const mat of gltf.materials) {
    for (const tex of [mat.normalTexture, mat.pbrMetallicRoughness?.metallicRoughnessTexture])
      if (tex) dataMaps.add(gltf.textures[tex.index].extensions.EXT_texture_webp.source);
  }
  for (const [i, image] of gltf.images.entries()) {
    const view = gltf.bufferViews[image.bufferView], start = end + 8 + (view.byteOffset ?? 0);
    const full = ["asphalt_pit_lane", "concrete_wall_006", "rusty_corrugated_iron"].includes(image.name);
    checkWebP(bytes.subarray(start, start + view.byteLength), seen, dataMaps.has(i) ? 512 : full ? 2048 : 1024);
  }
}

function flood(links) {
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i]) seen.add(j);
  assert.equal(seen.size, links.length);
}

for (const [map, name, size] of [["neonquay", "Neon Quay", [86,68]], ["chromehelix", "Chrome Helix", [78,78]]]) {
  const folder = new URL("maps/" + map + "/", root);
  const world = mapWorld(map), {manifest, collision, nav} = world;
  const {spawns, hardpoints, cameras} = manifest;
  const quay = map === "neonquay";

  test(name + " shares a registered layout, objectives and flag anchors", async () => {
    assert.ok(FPS_MAPS.includes(map));
    assert.equal(await loadMap(map), world);
    assert.equal(maps().find(m => m.id === map && m.ready)?.name, name);
    assert.deepEqual(extraMaps[map], JSON.parse(readFileSync(new URL("manifest.json", folder))));
    assert.deepEqual(manifest.size, size);
    assert.deepEqual(layouts[map].colliders, manifest.colliders);
    assert.deepEqual(layouts[map].hardpoints, hardpoints.map(h => h.p));
    assert.ok(hardpoints.length >= 5);
    assert.deepEqual(manifest.domination, hardpoints.slice(0,3));
    assert.deepEqual(cameras.views, [cameras.menu, cameras.overview]);
    for (const view of cameras.views) assert.ok(view.length === 2 && view.every(v => v.length === 3 && v.every(Number.isFinite)));
    assert.ok(manifest.night && manifest.haze.density <= .0007);
    for (const key of ["indoors", "outdoors"]) assert.ok(ENVIRONMENTS[map][key].taps.length);
    assert.equal(rooftops[map].length, 4);
    for (const [x,y,z,a] of rooftops[map]) for (const offset of [-2.96,2.96]) {
      assert.ok(manifest.colliders.some(([cx,cy,cz,w,h,d]) => near(cy+h,y) &&
        Math.abs(x+offset*Math.cos(a)-cx) <= w && Math.abs(z-offset*Math.sin(a)-cz) <= d), "unsupported pole");
    }
  });

  test(name + " fits the complete pack and PBR texture budgets", () => {
    const seen = [];
    for (const file of Object.values(extraMaps[map].files)) assert.ok(statSync(new URL(file,folder)).size > 0);
    for (const file of [manifest.preview, manifest.files.sky, manifest.files.shade])
      checkWebP(readFileSync(new URL(file,folder)), seen, file === manifest.files.sky ? 2048 : 1024);
    const mesh = readFileSync(new URL(manifest.files.world,folder));
    const props = readFileSync(new URL("tex/" + map + ".glb",root));
    assert.ok(mesh.length <= 1_200_000);
    const total = readdirSync(folder).reduce((n,file) => n + statSync(new URL(file,folder)).size, props.length);
    assert.ok(total <= 2_400_000, "pack bytes " + total);
    checkMesh(mesh, seen);
    checkMesh(props, seen);
  });

  test(name + " exported graph matches the live mesh and has no stranded nodes", () => {
    const graph = JSON.parse(readFileSync(new URL(manifest.files.navmesh,folder)));
    const expected = nav.export(), index = new Map(nav.nodes.map((n,i) => [n.i,i]));
    assert.equal(graph.gap, expected.gap);
    assert.equal(graph.nodes.length, nav.nodes.length);
    const reverse = graph.nodes.map(() => []);
    for (const [i,node] of graph.nodes.entries()) {
      const row = expected.nodes[i];
      assert.deepEqual(node, [...row.slice(0,5),row[5].map(id => index.get(id))]);
      for (const j of node[5]) {
        assert.ok(Number.isInteger(j) && j >= 0 && j < graph.nodes.length);
        reverse[j].push(i);
      }
    }
    flood(graph.nodes.map(n => n[5]));
    flood(reverse);
  });

  test(name + " routes bots from both bases to all objectives and upper lanes", () => {
    const room = new FpsRoom({map, mode:"hardpoint"});
    const upper = quay ? [[-19,3.6,-23],[19,3.6,-23]] : [[-13,3.6,-25],[13,3.6,25],[0,3.6,12]];
    for (const [x,y,z] of [...hardpoints.map(h => h.p), ...upper]) {
      const target = nav.near(x,y,z), server = room.nav.nearest({x,y,z});
      assert.ok(near(collision.ground(x,y,z),y) && !collision.blocked(x,y,z,.36,STAND,.001));
      assert.ok(near(target.y,y) && near(server.y,y), [x,y,z].join());
      for (const [sx,sy,sz] of [spawns.alpha[0],spawns.bravo[0]])
        assert.ok(nav.path(nav.near(sx,sy,sz),target).length > 1);
    }
    for (const [x,y,z] of spawns.ffa) assert.ok(near(nav.near(x,y,z).y,y));
  });

  test(name + " an unopposed room bot can run every spawn and rotation route", () => {
    // A connected waypoint graph alone can still suggest lateral approaches
    // into the tall edge of a staircase. Run actual bot steering and physics.
    const room = new FpsRoom({map, mode:"hardpoint", targetPlayers:2});
    const initial = room.players[0];
    room.players.length = 1;
    for (const [index,{p:[tx,ty,tz],name}] of hardpoints.entries()) {
      room.hardpointIdx = index;
      for (const [x,y,z] of [...spawns.ffa,...room.map.hardpoints]) {
        const bot = {...initial, x, y, z, input:{...initial.input}};
        room.players[0] = bot;
        const arrived = () => Math.abs(bot.y-ty) < .4 && Math.hypot(bot.x-tx,bot.z-tz) < 2.6;
        for (room.serverTick=0; room.serverTick<900 && !arrived(); room.serverTick++) {
          room.think(bot);
          movePlayer(bot,bot.input,room.map);
        }
        assert.ok(arrived(), [x,y,z] + " to " + name + " stuck at " + [bot.x,bot.y,bot.z]);
      }
    }
  });

  test(name + " all stair flights can be climbed without jumping and the perimeter is closed", () => {
    const room = new FpsRoom({map, targetPlayers:2});
    function climb(x,z,moveX,moveZ) {
      const p = {x, y:0, z, grounded:true, vy:0}, predicted = {...p};
      const sim = {...p, height:STAND, vx:moveX*5.6, vz:moveZ*5.6};
      const predictor = createPredictor(room.map), history = [];
      for (let seq=1; seq<=56; seq++) {
        const input = {moveX,moveZ,seq,buttons:0};
        movePlayer(p,input,room.map);
        for (let j=0; j<4; j++) { sim.vy -= 17*TICK; collision.move(sim,TICK); }
        predictor.predict(predicted,input);
        history.push({...p});
        if (seq>2) predictor.reconcile(predicted,seq-2,history[seq-3]);
        for (const axis of ["x","y","z"]) assert.ok(near(p[axis],predicted[axis]));
      }
      for (const body of [p,sim]) {
        assert.ok(near(body.y,3.6) && body.grounded, "stairs at " + [x,z]);
        assert.ok(Math.hypot(body.x-x,body.z-z) > 10);
      }
    }
    const [w,d] = size;
    for (const s of sides) {
      if (quay) {
        climb(s*37.5,-24,-s,0);
        climb(s*16,-9.6,0,-1);
      } else for (const k of sides) {
        climb(s*2.5,k*17.5,s,0);
        climb(s*35,k*13.5,0,-k);
      }
      for (const y of [0,3.6,6]) {
        for (let x=1-w/2; x<w/2; x++) assert.ok(collision.blocked(x,y,s*d/2,.36,STAND,.001));
        for (let z=1-d/2; z<d/2; z++) assert.ok(collision.blocked(s*w/2,y,z,.36,STAND,.001));
      }
    }
  });

  test(name + " freight steps and balcony crates allow a mantle onto the upper deck", () => {
    function grip(x,y,z,dx,dz,height) {
      assert.ok(near(collision.ground(x,y,z),y));
      const g = collision.ledge(x,y,z,dx,dz);
      assert.ok(g && near(g.y,height) && g.room >= STAND, "unreachable ledge at " + [x,y,z]);
    }
    for (const s of sides) {
      if (quay) {
        grip(23*s,0,-14.8,0,-1,.91);
        grip(23*s,.91,-16.6,0,-1,1.85);
        grip(23*s,1.85,-18.57,0,-1,3.6);
      } else for (const k of sides) {
        grip(16*s,0,8.6*k,0,k,1.82);
        grip(16*s,1.82,10*k,-s,0,3.6);
      }
    }
  });

  function checkPlayers(players) {
    for (const [i,{x,y,z}] of players.entries()) {
      assert.ok(Math.abs(x) < size[0]/2-.36 && Math.abs(z) < size[1]/2-.36);
      assert.ok(!collision.blocked(x,y,z,.36,STAND,.001), "blocked " + [x,y,z]);
      for (const other of players.slice(0,i))
        assert.ok(Math.hypot(x-other.x,z-other.z) > .72, "overlap " + [x,y,z]);
    }
  }

  test(name + " spawn pools and full local matches have clear, separated starts", () => {
    for (const [x,y,z] of spawns.ffa) {
      assert.ok(near(collision.ground(x,y,z),y));
      assert.ok(!collision.blocked(x,y,z,1.36,STAND,.001), "walkout " + [x,y,z]);
    }
    checkPlayers(spawns.ffa.map(([x,y,z]) => ({x,y,z})));
    for (const mode of ["tdm","ffa","hardpoint"]) for (const seed of [1,2,7,19,42]) {
      const match = createMatch({world, mode, seed, size:24});
      assert.equal(match.list.length,24);
      checkPlayers(match.list);
    }
  });

  for (const mode of modes) test(name + " accepts " + mode + " rooms and seats every player", async t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    const sql = {exec:(q,...args) => db.prepare(q).all(...args)};
    const directory = new FpsDirectory({storage:{sql,getAlarm:async () => 1}});
    const origin = "https://arcade.botbento.com", maxPlayers = mode === "br" ? 100 : 24;
    const response = await directory.fetch(new Request(origin + "/v1/fps/servers", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({map,mode,maxPlayers})
    }));
    assert.equal(response.status,201);
    const hosted = await response.json();
    assert.deepEqual([hosted.map,hosted.mode,hosted.maxPlayers],[map,mode,maxPlayers]);
    const path = "/v1/fps/" + map + "/" + mode + "/quick";
    const env = {WRITES:{limit:async () => ({success:true})},
      FPS:{idFromName:id => id, get:id => ({fetch:() => new Response(id)})}};
    const request = new Request(origin + path, {headers:{Origin:origin,Upgrade:"websocket"}});
    assert.equal(await (await handleFps(request,env,new Set([origin]))).text(),path);
    const room = new FpsRoom({map,mode,targetPlayers:100});
    assert.equal(room.players.length,maxPlayers);
    checkPlayers(room.players);
    if (mode === "br") {
      assert.deepEqual([room.ring.x,room.ring.z],manifest.ring.center);
      assert.ok(near(room.ring.radius,manifest.ring.radius));
      for (const p of room.players) {
        assert.ok(p.y >= 9 && collision.ceiling(p.x,.01,p.z,.36) === Infinity);
        for (let i=0; i<55; i++) movePlayer(p,{},room.map);
        assert.ok(p.grounded && near(p.y,0));
      }
      checkPlayers(room.players);
    } else for (const p of room.players) assert.ok(near(collision.ground(p.x,p.y,p.z),p.y));
  });
}
