import { coopConfig, coopOptions } from "./coop.js";
import { collection, levels, seed } from "./catalog.js";

// The slowest route is Breakwater with the brake held (under 217 s).
const HZ = 60;
export const MAX_TICKS = 240 * HZ;
export const MAX_REPLAY_BYTES = 60_000;
const ids = new Set(collection.map(game => game.id));
const fields = ["v", "game", "difficulty", "seed", "ticks", "runs"];

// A v1 log without picks always denotes the original default course. Store only
// catalog IDs for solo variants. Device, local seat and room state never travel.
const variants = new Map(collection.filter(g => g.coop && g.id !== "ironveil").map(g => [g.id, coopConfig(g)]));
function replayPicks(game, options) {
  const coop = variants.get(game);
  if (!coop || !options) return;
  const { stageId, character, partner, subMode } = coopOptions(coop, options);
  return { stageId, character, partner, subMode };
}

export function createReplay(game, difficulty = "standard", options) {
  if (!ids.has(game) || !levels.includes(difficulty)) throw new TypeError("Unknown game or difficulty");
  const picks = replayPicks(game, options);
  return { v: 1, game, difficulty, seed, ticks: 0, runs: [], ...(picks && { picks }) };
}

// Low byte: two bits per digital axis, two held buttons, two press edges.
// A rapid release and re-press may produce an edge on consecutive ticks.
const ACTION = 16, ALT = 32, PRESSED = 64, ALT_PRESSED = 128;
function validControls(code, previous) {
  const held = code & (ACTION | ALT);
  const edges = (code & (PRESSED | ALT_PRESSED)) >> 2;
  return (code & 3) !== 3 && (code & 12) !== 12 &&
    (edges & ~held) === 0 && (held & ~(previous | edges)) === 0;
}

function axis(value) {
  if (value === 0) return 0;
  if (value === -1) return 1;
  if (value === 1) return 2;
  throw new TypeError("Expected a digital direction");
}

// Call before the live simulation step. finish() can run inside update().
export function record(log, input) {
  if (log.ticks >= MAX_TICKS) throw new RangeError("Replay too long");
  const { x = 0, y = 0, action = false, alt = false, pressed = false, altPressed = false } = input;
  if (typeof action !== "boolean" || typeof alt !== "boolean" ||
      typeof pressed !== "boolean" || typeof altPressed !== "boolean") {
    throw new TypeError("Expected boolean controls");
  }
  const code = axis(x) | (axis(y) << 2) | (action ? ACTION : 0) | (alt ? ALT : 0) |
    (pressed ? PRESSED : 0) | (altPressed ? ALT_PRESSED : 0);
  const last = log.runs.length - 1;
  const previous = log.runs[last] & 255;
  if (!validControls(code, previous)) throw new TypeError("Inconsistent button edges");
  // Upper bits give the number of identical frames. A minute at rest is one integer.
  if (last >= 0 && previous === code) log.runs[last] += 256;
  else log.runs.push(256 + code);
  log.ticks++;
  return input;
}

export function read(raw, game, difficulty) {
  if (typeof raw === "string") {
    if (raw.length > MAX_REPLAY_BYTES || new TextEncoder().encode(raw).length > MAX_REPLAY_BYTES) return null;
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
      Object.keys(raw).length !== fields.length + Number(Object.hasOwn(raw, "picks")) || !fields.every(key => Object.hasOwn(raw, key))) return null;
  const { v, ticks, runs } = raw;
  if (v !== 1 || raw.seed !== seed || !ids.has(raw.game) || !levels.includes(raw.difficulty) ||
      (game !== undefined && raw.game !== game) || (difficulty !== undefined && raw.difficulty !== difficulty) ||
      !Number.isSafeInteger(ticks) || ticks < 0 || ticks > MAX_TICKS ||
      !Array.isArray(runs) || runs.length > ticks) return null;
  const log = createReplay(raw.game, raw.difficulty, raw.picks);
  if (Object.hasOwn(raw, "picks")) {
    const p = raw.picks;
    if (!log.picks || typeof p !== "object" || Array.isArray(p) ||
        Object.keys(p).length !== 4 || !Object.keys(log.picks).every(k => p[k] === log.picks[k])) return null;
  }
  let previous = 0;
  for (const run of runs) {
    if (!Number.isSafeInteger(run) || run < 256 || run > MAX_TICKS * 256 + 255) return null;
    const code = run & 255;
    if ((log.ticks && previous === code) || !validControls(code, previous)) return null;
    log.ticks += run >>> 8;
    if (log.ticks > ticks) return null;
    log.runs.push(run);
    previous = code;
  }
  return log.ticks === ticks ? log : null;
}

export function pack(log) {
  const copy = read(log);
  if (!copy) throw new TypeError("Invalid replay");
  return copy;
}

export function playback(log, game, finished) {
  const { runs } = pack(log);
  game.reset();
  for (const run of runs) {
    const input = {
      x: (run & 1) ? -1 : (run & 2) ? 1 : 0,
      y: (run & 4) ? -1 : (run & 8) ? 1 : 0,
      action: Boolean(run & ACTION), alt: Boolean(run & ALT),
      pressed: Boolean(run & PRESSED), altPressed: Boolean(run & ALT_PRESSED),
    };
    for (let left = run >>> 8; left; left--) {
      if (finished?.()) return null; // Inputs after the first terminal frame.
      game.update(1 / HZ, input);
    }
  }
  return game.status();
}
