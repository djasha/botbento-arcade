// What an online match sends. Players send the commands of their own ticks; the
// server runs the same simulation and answers with frames. No DOM, no Three.js:
// the browser and the room both import this file. Little endian.
import { readVehicles, writeVehicles, VEHICLE_BYTES } from "./vehicle-wire.js";
import { gunAt, wireId } from "./weapons.js";

export const C2S_COMMANDS = 12, C2S_ENTER = 13, S2C_FRAME = 24;
/** Simulation ticks per server frame, and commands per packet: 60 of each a second. */
export const STRIDE = 2;
export const BIT = { alive: 1, grounded: 2, crouch: 4, slide: 8, second: 16, reloading: 32, overclock: 64, uav: 128, shield: 256, away: 512 };

const encoder = new TextEncoder(), decoder = new TextDecoder(), TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const near = v => Math.round(clamp(v, -160, 160) * 200), turn = a => Math.round(wrap(a) * 10000), part = v => Math.round(clamp(v, 0, 1) * 255);

// Commands ------------------------------------------------------------------
const COMMAND = 12, HEAD = 11;
/** Rounds a command to what survives the wire, so both sides simulate the same one. */
export function quantise(c, out = {}) {
  out.moveX = Math.round(clamp(c.moveX || 0, -1, 1) * 127) / 127; out.moveZ = Math.round(clamp(c.moveZ || 0, -1, 1) * 127) / 127;
  out.yaw = Math.fround(wrap(c.yaw)); out.pitch = Math.fround(clamp(c.pitch, -1.5, 1.5)); out.buttons = c.buttons & 255;
  if (c.vehicle) out.vehicle=c.vehicle; else if (out.vehicle) delete out.vehicle;
  out.slot = c.slot === 0 || c.slot === 1 || c.slot === 2 ? c.slot : -1; out.streak = c.streak >= 0 && c.streak < 3 ? c.streak : -1; return out;
}
/** `first` numbers the oldest command; `view` is the server tick on screen. */
export function encodeCommands(list, { first, life, view }) {
  const v = new DataView(new ArrayBuffer(HEAD + list.length * COMMAND)); let i = HEAD;
  v.setUint8(0, C2S_COMMANDS); v.setUint8(1, list.length); v.setUint32(2, first, true); v.setUint8(6, life); v.setFloat32(7, view, true);
  for (const c of list) {
    v.setInt8(i, Math.round(c.moveX * 127)); v.setInt8(i + 1, Math.round(c.moveZ * 127)); v.setFloat32(i + 2, c.yaw, true); v.setFloat32(i + 6, c.pitch, true);
    v.setUint8(i + 10, c.buttons); v.setUint8(i + 11, c.slot + 1 | c.streak + 1 << 2 | c.vehicle << 4); i += COMMAND;
  }
  return v.buffer;
}
/** Returns null for anything malformed. */
export function decodeCommands(v) {
  const n = v.byteLength > HEAD ? v.getUint8(1) : 0; if (!n || n > 32 || v.byteLength !== HEAD + n * COMMAND) return null;
  const view = v.getFloat32(7, true), list = []; if (!Number.isFinite(view)) return null;
  for (let k = 0, i = HEAD; k < n; k++, i += COMMAND) {
    const yaw = v.getFloat32(i + 2, true), pitch = v.getFloat32(i + 6, true), pick = v.getUint8(i + 11); if (!(Math.abs(yaw) <= 3.1416 && Math.abs(pitch) <= 1.5708)) return null;
    if (pick>>4>6) return null;
    list.push({ ...(pick>>4?{vehicle:pick>>4}:null), moveX: Math.max(-1, v.getInt8(i) / 127), moveZ: Math.max(-1, v.getInt8(i + 1) / 127), yaw, pitch, buttons: v.getUint8(i + 10), slot: (pick & 3) - 1, streak: (pick >> 2 & 3) - 1 });
  }
  return { first: v.getUint32(2, true), life: v.getUint8(6), view, list };
}
export function encodeEnter(data) {
  const body = encoder.encode(JSON.stringify(data)), out = new Uint8Array(body.length + 1); out[0] = C2S_ENTER; out.set(body, 1); return out.buffer;
}
export function decodeJson(v, at = 1) {
  try { const x = JSON.parse(decoder.decode(new Uint8Array(v.buffer, v.byteOffset + at, v.byteLength - at))); return x && typeof x === "object" ? x : null; } catch { return null; }
}

// The complete movement and weapon state of one operator -----------------------
const FLOATS = ["x", "y", "z", "vx", "vy", "vz", "height", "slide", "slideWait", "ads", "sprint", "speed", "step", "wait", "swap", "firing", "throwing", "melee", "reload", "reloadFor", "next", "bloom", "kp", "ky", "held", "air", "leap", "glide", "landed", "mantle", "mantleFor", "idle", "overclock", "uav", "yaw", "pitch"];
const COUNTS = ["gun", "shells", "burst", "shot", "frags", "shots"], FLAGS = ["grounded", "bumped", "crouch", "reloading", "down", "hop", "trigger", "cook", "stab", "knife", "eject"], GRAB = ["x", "y", "z", "tx", "ty", "tz", "dx", "dz", "room"];
// How far apart prediction and server may drift before the client replays.
const SLACK = { x: .02, y: .02, z: .02, vx: .06, vy: .06, vz: .06, speed: .12, step: .12, overclock: 1e9, uav: 1e9, yaw: 1e9, pitch: 1e9 };
const loose = FLOATS.map(k => SLACK[k] ?? .03), EXACT = COUNTS.length + 1 + 4 + 3 + 1;
export const STATE = FLOATS.length + EXACT + GRAB.length;

export function writeState(p, out = new Float32Array(STATE)) {
  let i = 0; for (const k of FLOATS) out[i++] = p[k]; for (const k of COUNTS) out[i++] = p[k];
  let bits = 0; FLAGS.forEach((k, n) => { if (p[k]) bits |= 1 << n; }); out[i++] = bits;
  for (const g of p.guns) { out[i++] = g.mag; out[i++] = g.reserve; } for (const n of p.banked) out[i++] = n;
  const grab = p.mantle > 0 && p.grab; out[i++] = grab ? 1 : 0; for (const k of GRAB) out[i++] = grab ? p.grab[k] : 0; return out;
}
export function readState(p, s) {
  let i = 0; for (const k of FLOATS) p[k] = s[i++]; for (const k of COUNTS) p[k] = s[i++];
  const bits = s[i++]; FLAGS.forEach((k, n) => { p[k] = Boolean(bits & 1 << n); });
  for (const g of p.guns) { g.mag = s[i++]; g.reserve = s[i++]; } for (let n = 0; n < 3; n++) p.banked[n] = s[i++];
  if (s[i++]) { p.grab = {}; for (const k of GRAB) p.grab[k] = s[i++]; } else p.grab = null; return p;
}
export function sameState(a, b) {
  const n = FLOATS.length; for (let i = 0; i < n; i++) if (!(Math.abs(a[i] - b[i]) <= loose[i])) return false;
  for (let i = n; i < n + EXACT; i++) if (a[i] !== b[i]) return false; return true;
}

// Frames --------------------------------------------------------------------
const FRAME = 28, KINDS = ["wall", "body", "mannequin", "sky"];
export const ENTITY = 12, ENTITY_BYTES = 18;
const scratch = new DataView(new ArrayBuffer(65536)), bytes = new Uint8Array(scratch.buffer);

/** Everybody on the field, shared by all receivers of one frame. */
export function encodeEntities(list, flags, life) {
  const v = new DataView(new ArrayBuffer(list.length * ENTITY_BYTES)); let i = 0;
  for (const p of list) {
    v.setUint8(i, p.id); v.setUint16(i + 1, flags(p), true); v.setInt16(i + 3, near(p.x), true); v.setInt16(i + 5, near(p.y), true); v.setInt16(i + 7, near(p.z), true);
    v.setInt16(i + 9, turn(p.yaw), true); v.setInt16(i + 11, turn(p.pitch), true); v.setUint8(i + 13, Math.round(p.height * 100)); v.setUint8(i + 14, part(p.ads)); v.setUint8(i + 15, part(p.sprint));
    v.setUint8(i + 16, Math.max(0, p.hp)); v.setUint8(i + 17, life(p)); i += ENTITY_BYTES;
  }
  return new Uint8Array(v.buffer);
}
/** Shots are frequent, so they travel as numbers: who, from where, and every impact. */
export function encodeFires(events) {
  const size = events.reduce((n, e) => n + 11 + e.rays.length * 10, 0), v = new DataView(new ArrayBuffer(size)); let i = 0;
  for (const e of events) {
    v.setUint8(i, e.id); v.setUint8(i + 1, Math.max(0, wireId(e.weapon))); v.setUint8(i + 2, e.rays.length); v.setUint8(i + 3, e.quiet ? 1 : 0); v.setUint8(i + 4, part(e.ads));
    v.setInt16(i + 5, near(e.ox), true); v.setInt16(i + 7, near(e.oy), true); v.setInt16(i + 9, near(e.oz), true); i += 11;
    for (const r of e.rays) {
      v.setInt16(i, near(r.x), true); v.setInt16(i + 2, near(r.y), true); v.setInt16(i + 4, near(r.z), true);
      v.setInt8(i + 6, r.nx * 127); v.setInt8(i + 7, r.ny * 127); v.setInt8(i + 8, r.nz * 127); v.setUint8(i + 9, (r.mat & 15) << 4 | Math.max(0, KINDS.indexOf(r.kind))); i += 10;
    }
  }
  return new Uint8Array(v.buffer);
}
/** head: { tick, ack, life, hp, left, score, zone, owner, zoneLeft, contested, count, shots } */
export function encodeFrame(head, state, entities, fires, json = "") {
  const v = scratch; let i = FRAME;
  v.setUint8(0, S2C_FRAME); v.setUint32(1, head.tick, true); v.setUint32(5, head.ack, true); v.setUint8(9, head.life); v.setUint8(10, (state ? 1 : 0) | (head.contested ? 2 : 0)); v.setFloat32(11, head.left, true);
  v.setUint16(15, head.score[0], true); v.setUint16(17, head.score[1], true); v.setUint8(19, head.zone); v.setInt8(20, head.owner); v.setFloat32(21, head.zoneLeft, true); v.setUint8(25, Math.max(0, head.hp)); v.setUint8(26, head.count); v.setUint8(27, head.shots);
  if (state) for (let k = 0; k < STATE; k++, i += 4) v.setFloat32(i, state[k], true);
  bytes.set(entities, i); i += entities.length; bytes.set(fires, i); i += fires.length;
  if (head.vehicles?.length) {
    v.setUint8(10,v.getUint8(10) | head.vehicles.length<<2);
    i=writeVehicles(v,i,head.vehicles);
  }
  if (json) i += encoder.encodeInto(json, bytes.subarray(i)).written;
  return bytes.slice(0, i);
}
export function decodeFrame(v) {
  if (v.byteLength < FRAME) return null; let i = FRAME; const flags = v.getUint8(10), count = v.getUint8(26), shots = v.getUint8(27);
  const f = { tick: v.getUint32(1, true), ack: v.getUint32(5, true), life: v.getUint8(9), contested: Boolean(flags & 2), left: v.getFloat32(11, true), score: [v.getUint16(15, true), v.getUint16(17, true)], zone: v.getUint8(19), owner: v.getInt8(20), zoneLeft: v.getFloat32(21, true), hp: v.getUint8(25), count, state: null, entities: new Float32Array(count * ENTITY), fires: [], events: [] };
  if (flags & 1) { f.state = new Float32Array(STATE); for (let k = 0; k < STATE; k++, i += 4) f.state[k] = v.getFloat32(i, true); }
  for (let n = 0, o = 0; n < count; n++, i += ENTITY_BYTES, o += ENTITY) {
    const e = f.entities; e[o] = v.getUint8(i); e[o + 1] = v.getUint16(i + 1, true); e[o + 2] = v.getInt16(i + 3, true) / 200; e[o + 3] = v.getInt16(i + 5, true) / 200; e[o + 4] = v.getInt16(i + 7, true) / 200;
    e[o + 5] = v.getInt16(i + 9, true) / 10000; e[o + 6] = v.getInt16(i + 11, true) / 10000; e[o + 7] = v.getUint8(i + 13) / 100; e[o + 8] = v.getUint8(i + 14) / 255; e[o + 9] = v.getUint8(i + 15) / 255; e[o + 10] = v.getUint8(i + 16); e[o + 11] = v.getUint8(i + 17);
  }
  for (let n = 0; n < shots; n++) {
    const rays = v.getUint8(i + 2), ox = v.getInt16(i + 5, true) / 200, oy = v.getInt16(i + 7, true) / 200, oz = v.getInt16(i + 9, true) / 200, e = { type: "fire", id: v.getUint8(i), weapon: gunAt(v.getUint8(i + 1)), quiet: v.getUint8(i + 3) === 1, ads: v.getUint8(i + 4) / 255, ox, oy, oz, shot: 0, rays: [] }; i += 11;
    for (let k = 0; k < rays; k++, i += 10) {
      const x = v.getInt16(i, true) / 200, y = v.getInt16(i + 2, true) / 200, z = v.getInt16(i + 4, true) / 200, l = Math.hypot(x - ox, y - oy, z - oz) || 1, tag = v.getUint8(i + 9);
      e.rays.push({ x, y, z, nx: v.getInt8(i + 6) / 127, ny: v.getInt8(i + 7) / 127, nz: v.getInt8(i + 8) / 127, mat: tag >> 4, kind: KINDS[tag & 15], dx: (x - ox) / l, dy: (y - oy) / l, dz: (z - oz) / l });
    }
    f.fires.push(e);
  }
  if (flags>>2) {
    f.vehicles=readVehicles(v,i,flags>>2);
    if (!f.vehicles) return null;
    i+=(flags>>2)*VEHICLE_BYTES;
  }
  if (i < v.byteLength) f.events = decodeJson(v, i) ?? []; return f;
}
/** Event text with three decimals: plenty for effects, half the size. */
export const lean = e => JSON.stringify(e, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
