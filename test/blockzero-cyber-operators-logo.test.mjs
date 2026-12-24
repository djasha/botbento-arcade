import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { createOperators, blockOperator, LOOKS } from "../src/games/blockzero/operators.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { createProfile, fromRemote, PROFILE_KEY, toRemote } from "../src/games/blockzero/profile.js";
import { crest, logo, wordmark } from "../src/games/blockzero/brand.js";
import { mergeProfile } from "../worker/fps-profile.js";
import * as wire from "../worker/fps-protocol.js";
import { FpsRoom, maps } from "../worker/fps-room.js";
import { LiveRoom } from "../worker/fps-live.js";
import { createFpsNetClient, privateRoomCode } from "../src/games/blockzero/net.js";
import { serveSite, siteOrigin } from "../worker/site.js";
import { group, scene } from "../scripts/blockzero/cyber/render.mjs";

const folder = fileURLToPath(new URL("../public/blockzero/weapons/", import.meta.url)), asset = name => readFileSync(folder + name);
const CYBER = [
  [8, "Zara", "Netrunner", "Pulse Scan", 1], [9, "Kade", "Neon Ronin", "Blink Dash", 3], [10, "Nyx", "Ghost Synth", "Stim Shot", 0],
  [11, "Riot", "Cyber Enforcer", "Cluster Charge", 4], [12, "Tariq", "Cyber Sentinel", "Deployable Cover", 2], [13, "Valk", "Exo Recon", "Pulse Scan", 1],
];
const charts = id => ["look", "head"].flatMap(stem => ["diff", "nor", "rough"].map(key => `${stem}${id}_${key}.webp`));
const VARIED = [...LOOKS.keys()];

test("fourteen operators carry their own name, role, story and cyber accents", () => {
  assert.deepEqual(LOOKS.map(l => l.id), VARIED); assert.equal(LOOKS.length, 14); assert.equal(wire.OPERATORS.length, 14);
  assert.deepEqual(LOOKS.map(l => l.name), wire.OPERATORS.map(o => o.name));
  for (const key of ["name", "bio"]) assert.equal(new Set(LOOKS.map(l => l[key])).size, 14, key);
  for (const [id, name, role, ability] of CYBER) {
    const look = LOOKS[id]; assert.equal(LOOKS.filter(l => l.role === role).length, 1); assert.equal(look.name, name); assert.equal(look.role, role); assert.equal(wire.OPERATORS[id].ability, ability);
    assert.ok(look.bio.length > 40 && look.bio.length < 160); assert.match(look.accent, /^#[0-9a-f]{6}$/); assert.ok(look.glow.length === 3 && Math.max(...look.glow) > .5);
    assert.equal("hitbox" in look || "height" in look || "radius" in look, false);
  }
});

test("cyber portraits and studio charts are lossy WebP inside their byte budgets", () => {
  let total = 0; const seen = new Set();
  for (const [id] of CYBER) {
    let own = 0;
    for (const name of [...charts(id), `portrait${id}.webp`]) {
      const file = asset(name), portrait = name.startsWith("portrait"), size = portrait ? [220, 240] : Array(2).fill(name.includes("_diff") ? 1024 : name.startsWith("head") ? 768 : 512);
      assert.equal(file.toString("ascii", 0, 4), "RIFF"); assert.equal(file.toString("ascii", 8, 16), "WEBPVP8 "); assert.equal(file.readUInt32LE(4) + 8, file.length, name);
      assert.deepEqual([file.readUInt16LE(26) & 16383, file.readUInt16LE(28) & 16383], size, name);
      const print = file.toString("base64"); assert.ok(!seen.has(print), name + " is a copy"); seen.add(print); own += file.length;
    }
    assert.ok(own <= 150_000, `operator ${id} takes ${own} bytes`); total += own;
  }
  assert.ok(total <= 1_200_000, `studio textures take ${total} bytes`);
  // The atlas drawn in matches travels inside the mesh file. Together they stay under the hard limit too.
  const glb = asset("cyber.glb"), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  for (const image of json.images) total += json.bufferViews[image.bufferView].byteLength;
  assert.ok(total <= 1_500_000, `all new textures take ${total} bytes`); assert.ok(glb.length <= 1_500_000);
  for (const id of VARIED.slice(0, 8)) assert.ok(existsSync(folder + `portrait${id}.webp`));
});

test("cyber meshes keep both detail levels, the shared skeleton and one common stature", () => {
  const glb = asset("cyber.glb"), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))), { bones } = JSON.parse(asset("moves.json"));
  const source = JSON.parse(asset("operator.glb").subarray(20, 20 + asset("operator.glb").readUInt32LE(12))), mesh = (file, name) => file.meshes.find(m => m.name === name).primitives[0];
  const top = (file, name) => { const a = file.accessors[mesh(file, name).attributes.POSITION]; return a.max[1] / (a.normalized ? 32767 : 1); };
  assert.equal(json.meshes.length, 12); assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression")); assert.ok(top(source, "look0") > 0);
  for (const [id] of CYBER) for (const suffix of ["", "_far"]) {
    const name = "look" + id + suffix, node = json.nodes.find(n => n.name === name), count = json.accessors[mesh(json, name).indices].count / 3;
    assert.deepEqual(json.skins[node.skin].joints.map(j => json.nodes[j].name), bones);
    assert.ok(suffix ? count > 1500 && count <= 2768 : count > 12000 && count <= 16168, `${name} has ${count} triangles`);
  }
});

const pose = (id, look, team = 1) => ({ id, look, team, x: id * 1.5, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun: "bx14", fit: {}, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100, breath: 0, scan: 0, studioTime: 0 });
const view = { hidden: -1, view: 1, camera: { position: new THREE.Vector3(0, 0, 4) } };
let streamed;
const pack = async () => streamed ??= { moves: JSON.parse(asset("moves.json")), operator: await group(folder + "operator.glb"), street: await group(folder + "street.glb"), cyber: await group(folder + "cyber.glb"), lite: await group(folder + "lite.glb") };
const spawn = (source, capacity) => createOperators({ scene: new THREE.Scene(), pack: source, rig: lightRig(), camera: null, capacity, bodies: 1 });
/** Where the geometry drawn by one instance starts. Two bodies never share it. */
const drawn = (ops, i) => ops.mesh.getGeometryRangeAt(ops.mesh.getGeometryIdAt(i)).vertexStart;

test("every look resolves to its own mesh in the studio and in a full match, online and offline", async () => {
  for (const source of [await pack(), null]) {
    const match = spawn(source, 32); match.update(LOOKS.map(l => pose(l.id, l.id)), .05, 1, view);
    const visible = Array.from({ length: match.mesh.instanceCount }, (_, i) => i).filter(i => match.mesh.getVisibleAt(i)); assert.equal(visible.length, 14);
    const shapes = visible.map(i => drawn(match, i));
    if (source) assert.equal(new Set(shapes).size, 14, "each streamed look has its own body");
    else assert.equal(new Set(shapes.slice(8)).size, 6, "offline cyber looks stay distinct");
    match.dispose();
    for (const { id } of LOOKS) {
      const studio = spawn(source, 1); studio.update([pose(0, id)], .05, 1, view);
      assert.equal(Array.from({ length: studio.mesh.instanceCount }, (_, i) => studio.mesh.getVisibleAt(i)).filter(Boolean).length, 1, "studio look " + id); studio.dispose();
    }
  }
});

test("posed cyber bodies stand as tall as the original eight", async () => {
  const size = async look => { const [{ pos }] = await scene(look, { far: true }); let low = 9, high = -9; for (let i = 1; i < pos.length; i += 3) { assert.ok(Number.isFinite(pos[i])); low = Math.min(low, pos[i]); high = Math.max(high, pos[i]); } return [low, high]; };
  const first = []; for (let look = 0; look < 8; look++) first.push(await size(look));
  const floor = Math.min(...first.map(v => v[0])), crown = first.map(v => v[1]);
  for (const [id] of CYBER) { const [low, high] = await size(id); assert.ok(Math.abs(low - floor) < .04, `look ${id} stands at ${low}, not ${floor}`); assert.ok(high > Math.min(...crown) - .06 && high < Math.max(...crown) + .16, `look ${id} reaches ${high}, others ${crown.join()}`); }
});

test("offline cyber figures are finite and light their visors", () => {
  for (const [id] of CYBER) {
    const g = blockOperator(LOOKS[id]);
    for (const [name, a] of Object.entries(g.attributes)) assert.ok(a.array.every(Number.isFinite), `${id} ${name}`);
    const c = g.attributes.color; assert.ok(Array.from({ length: c.count }, (_, i) => c.getW(i)).some(w => w > 2.5), `look ${id} has a light`); g.dispose();
  }
});

test("saves and cloud profiles keep operators 0 to 13 and reject the rest", () => {
  const storage = value => { const data = new Map([[PROFILE_KEY, JSON.stringify(value)]]); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) }; };
  for (const id of VARIED) {
    const p = createProfile({ storage: storage({ look: id }) }); assert.equal(p.data.look, id); p.dispose?.();
    const remote = mergeProfile(null, toRemote({ look: id })); assert.equal(remote.operatorId, id); assert.equal(fromRemote(remote).look, id);
  }
  for (const id of [14, -1, 1.5, "x", null]) {
    const p = createProfile({ storage: storage({ look: id }) }); assert.equal(p.data.look, 0, String(id)); p.dispose?.();
    assert.equal(mergeProfile(mergeProfile(null, {}), { operatorId: id }), null, String(id)); assert.notEqual(fromRemote({ ...mergeProfile(null, {}), operatorId: id }).look, id);
  }
});

const arena = { ...maps.depot, id: "flat", width: 60, depth: 60, boxes: [], ramps: [], spawns: maps.depot.spawns };
const hello = { type: wire.MSG_C2S_HELLO, name: "Taro", weaponSlot: 0, primary: 0, secondary: 4, attachments: 0 };
function join(room, packet) {
  const s = { packets: [], send(bytes) { this.packets.push(wire.decodePacket(bytes)); }, close(code) { this.code = code; } };
  room.connect(s); room.receive(s, wire.encodePacket({ ...hello, ...packet })); s.player = room.clients.get(s)?.player; return s;
}
const casts = s => s.packets.filter(p => p?.event === wire.EVENTS.ABILITY_EVENT);

test("the room accepts operators 8 to 13 and runs the ability each one advertises", () => {
  for (const [id, , , ability, variant] of CYBER) {
    const model = wire.OPERATORS.slice(0, 5)[variant]; assert.equal(model.ability, ability);
    assert.deepEqual([wire.OPERATORS[id].cooldown, wire.OPERATORS[id].duration], [model.cooldown, model.duration], "same balance as " + model.name);
    const room = new FpsRoom({ map: arena, targetPlayers: 2 }), a = join(room, { team: 1, operatorId: id }), b = join(room, { team: 2 });
    Object.assign(a.player, { x: 0, y: 0, z: 0, yaw: Math.PI }); Object.assign(b.player, { x: 0, y: 0, z: 10 }); room.tick();
    assert.equal(a.player.operatorId, id); assert.equal(a.packets.filter(p => p?.type === wire.MSG_S2C_SNAPSHOT).at(-1).combatants.find(p => p.id === a.player.id).operatorId, id);
    room.damage(b.player, a.player, 60); const start = room.serverTick, frags = room.frags.length, use = () => room.receive(a, wire.encodePacket({ type: wire.MSG_C2S_ABILITY }));
    use(); use();
    assert.equal(casts(a).length, 1); assert.equal(casts(a)[0].operatorId, id); assert.equal(a.player.abilityReady, start + model.cooldown * wire.TICK_RATE);
    if (variant === 0) assert.equal(a.player.hp, 85);
    if (variant === 1) assert.ok(room.clients.get(a).scan);
    if (variant === 2) assert.equal(room.covers.length, 1); else assert.equal(room.covers.length, 0);
    if (variant === 3) assert.ok(Math.hypot(a.player.x, a.player.z) > 4);
    if (variant === 4) assert.ok(room.frags.length > frags);
  }
  for (const id of [14, 255]) assert.equal(wire.decodePacket(wire.encodePacket({ ...hello, operatorId: id })), null);
  assert.equal(wire.validOperator(-1), false); assert.equal(wire.validOperator(14), false);
});

test("the same shot does the same damage to all fourteen operators", () => {
  const results = VARIED.map(id => [1.65, 1.2, .5].map(height => {
    const room = new FpsRoom({ map: arena, targetPlayers: 2 }), a = join(room, { team: 1 }), b = join(room, { team: 2, operatorId: id });
    Object.assign(a.player, { x: 0, y: 0, z: 0 }); Object.assign(b.player, { x: 0, y: 0, z: 10 }); room.tick();
    const eye = 1.62, d = Math.hypot(10, height - eye);
    room.shoot(a.player, { type: wire.MSG_C2S_SHOT, seq: 1, weapon: 0, renderTick: room.serverTick, ox: 0, oy: eye, oz: 0, dx: 0, dy: (height - eye) / d, dz: 10 / d }); return b.player.hp;
  }).join());
  assert.equal(new Set(results).size, 1, results.join(" | "));
});

test("the live room seats bots across the whole roster", () => {
  const room = new LiveRoom({ map: "testsite", mode: "tdm", targetPlayers: 24 }), looks = room.players.map(s => s.look);
  assert.equal(looks.length, 24); assert.ok(looks.every(wire.validOperator)); assert.equal(new Set(looks).size, 14, looks.join());
});

test("a player joins a live match as any cyber operator and unknown ids are pulled back in range", () => {
  for (const [sent, kept] of [...CYBER.map(([id]) => [id, id]), [14, 13], [-1, 0]]) {
    const room = new LiveRoom({ map: "testsite", mode: "tdm" }), s = { send() {}, close() {}, bufferedAmount: 0 };
    room.connect(s); const c = room.clients.get(s); room.join(c, { type: wire.MSG_C2S_HELLO, name: "Taro", look: sent });
    assert.equal(c.player?.look, kept, "look " + sent);
  }
});

test("the client blocks its own path with cover from Brig and from Tariq alike", async t => {
  const wait = async (cond, ms = 1000) => {
    const end = Date.now() + ms;
    while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 5));
  };
  for (const [id, walls] of [[2, 1], [12, 1], [13, 0]]) {
    let joined = false, gotAbility = false;
    const net = createFpsNetClient({
      room: privateRoomCode(), map: "depot", operatorId: id,
      onWelcome() { joined = true; },
      onEvent(e) { if (e?.type === wire.MSG_S2C_EVENT && e.eventType === wire.EVENT_ABILITY) gotAbility = true; },
    });
    t.after(() => net.close());
    await wait(() => joined); const before = net.collisionMap.boxes.length;
    assert.ok(net.useAbility()); await wait(() => gotAbility || net.collisionMap.boxes.length - before === walls);
    assert.equal(net.collisionMap.boxes.length - before, walls, "operator " + id);
  }
});

test("the site serves every cyber file with its own type", async () => {
  for (const name of [...CYBER.flatMap(([id]) => [...charts(id), `portrait${id}.webp`]), "cyber.glb"]) {
    const result = await serveSite(new Request(siteOrigin + "/blockzero/weapons/" + name), new Set(["blockzero"]), async () => new Response(asset(name)));
    assert.equal(result.status, 200, name); assert.equal(result.headers.get("Content-Type"), name.endsWith("glb") ? "model/gltf-binary" : "image/webp"); assert.equal((await result.arrayBuffer()).byteLength, statSync(folder + name).size);
  }
});

/** A strict reader for the small markup the brand uses: balanced tags, unique quoted attributes. */
function parse(svg) {
  const open = [], tags = []; let at = 0;
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"<>&]*")*)\s*(\/?)>/g)) {
    assert.equal(m.index, at, "stray text at " + svg.slice(at, at + 40)); at += m[0].length;
    if (m[1]) assert.equal(open.pop(), m[2]); else { const pairs = [...m[3].matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)].map(q => [q[1], q[2]]), attrs = Object.fromEntries(pairs); assert.equal(pairs.length, Object.keys(attrs).length); tags.push({ tag: m[2], ...attrs }); if (!m[4]) open.push(m[2]); }
  }
  assert.equal(at, svg.length); assert.deepEqual(open, []); return tags;
}
test("the wordmark and crest are clean flat SVG with BLOCK, ZERO and the two blades", () => {
  assert.equal(wordmark, logo);
  for (const [draw, box] of [[logo, [880, 120]], [crest, [442, 229]]]) {
    const tags = parse(draw()), [root] = tags, words = tags.filter(t => t["data-word"]).map(t => t["data-word"]);
    assert.equal(root.tag, "svg"); assert.equal(root.role, "img"); assert.equal(root["aria-label"], "Block Zero"); assert.equal(root.viewBox, `0 0 ${box.join(" ")}`);
    assert.deepEqual(words, ["BLOCK", "ZERO"]); assert.doesNotMatch(draw(), /NaN|undefined|Infinity|Gradient|filter/);
    const fills = tags.map(t => t.fill); assert.ok(fills.includes("#2ff3e4") && fills.includes("#ffa62e"));
    for (const { tag, d, transform } of tags) if (tag === "path") {
      assert.match(d, /^(?:M-?[\d.]+ -?[\d.]+(?:L-?[\d.]+ -?[\d.]+)+Z?)+$/); const n = d.match(/-?[\d.]+/g).map(Number);
      if (!transform) n.forEach((v, i) => assert.ok(v >= 0 && v <= box[i % 2], `${v} leaves the frame`));
    }
    const quiet = parse(draw(""))[0]; assert.equal(quiet["aria-hidden"], "true"); assert.equal(quiet.role, undefined);
  }
  assert.match(crest(), /class="sub"/); assert.doesNotMatch(logo(), /class="sub"/, "small sizes leave the micro text out");
});
