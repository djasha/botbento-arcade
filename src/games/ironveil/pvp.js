// Deterministic 1v1 PvP input codec and lockstep buffer for Ironveil Duel.
// Uses the same 1-byte digital control bitfield as src/replay.js so both
// browsers run the exact 60 Hz simulation with zero trust of client HP claims.

const ACTION = 16;
const ALT = 32;
const PRESSED = 64;
const ALT_PRESSED = 128;

export const MAX_PVP_BATCH = 16;
export const MAX_PVP_TICK = 18_000;
export const DEFAULT_INPUT_DELAY = 3;

export function isValidInputByte(code) {
  return Number.isInteger(code) && code >= 0 && code <= 255 && (code & 3) !== 3 && (code & 12) !== 12;
}

export function encodeInput(input = {}) {
  const x = input.x < 0 ? 1 : input.x > 0 ? 2 : 0;
  const y = input.y < 0 ? 1 : input.y > 0 ? 2 : 0;
  const pressed = Boolean(input.pressed);
  const altPressed = Boolean(input.altPressed);
  const action = Boolean(input.action) || pressed;
  const alt = Boolean(input.alt) || altPressed;
  return x | (y << 2) | (action ? ACTION : 0) | (alt ? ALT : 0) | (pressed ? PRESSED : 0) | (altPressed ? ALT_PRESSED : 0);
}

export function decodeInput(code) {
  const c = isValidInputByte(code) ? code : 0;
  return {
    x: c & 1 ? -1 : c & 2 ? 1 : 0,
    y: c & 4 ? -1 : c & 8 ? 1 : 0,
    action: Boolean(c & ACTION),
    alt: Boolean(c & ALT),
    pressed: Boolean(c & PRESSED),
    altPressed: Boolean(c & ALT_PRESSED),
  };
}

// Validate a PvP input batch message on the Worker or client.
export function validPvpPacket(message, minTick = 0) {
  if (!message || typeof message !== "object" || Array.isArray(message)) return false;
  const { tick, frames } = message;
  if (!Number.isInteger(tick) || tick < minTick || tick > MAX_PVP_TICK) return false;
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > MAX_PVP_BATCH) return false;
  if (tick + frames.length > MAX_PVP_TICK + MAX_PVP_BATCH) return false;
  return frames.every(isValidInputByte);
}

// Deterministic lockstep input synchronizer for 2 players (slots 0 and 1).
// Pre-seeds `delay` neutral frames so play starts cleanly without an initial stall.
// If the opponent drops (`markRemoteLeft()`), falls back to null (built-in AI takeover)
// for the remote slot so the remaining player can still finish the match cleanly.
export function createDuelLockstep({
  localSlot = 0,
  delay = DEFAULT_INPUT_DELAY,
  batchSize = 2,
  maxStallTicks = 180,
  send = () => {},
} = {}) {
  const slot = localSlot === 1 ? 1 : 0;
  const inputDelay = Math.max(0, Math.min(8, Math.floor(delay)));
  const localBuf = new Map();
  const remoteBuf = new Map();
  let simTick = 0;
  let nextLocalTick = inputDelay;
  let remoteLeft = false;
  let stallTicks = 0;
  let pendingStart = -1;
  let pendingFrames = [];

  for (let t = 0; t < inputDelay; t++) {
    localBuf.set(t, 0);
    remoteBuf.set(t, 0);
  }

  function flush() {
    if (!pendingFrames.length) return;
    send({ type: "pvp", tick: pendingStart, frames: pendingFrames.slice() });
    pendingStart = -1;
    pendingFrames = [];
  }

  function pushLocal(input) {
    const code = encodeInput(input);
    const tick = nextLocalTick++;
    localBuf.set(tick, code);
    if (pendingStart < 0) pendingStart = tick;
    pendingFrames.push(code);
    const edge = Boolean(code & (PRESSED | ALT_PRESSED));
    if (edge || pendingFrames.length >= batchSize || pendingFrames.length >= MAX_PVP_BATCH) {
      flush();
    }
    return { tick, code };
  }

  function receiveRemote(tick, frames) {
    if (!validPvpPacket({ tick, frames }, 0)) return false;
    for (let i = 0; i < frames.length; i++) {
      const t = tick + i;
      if (t >= simTick && !remoteBuf.has(t)) remoteBuf.set(t, frames[i]);
    }
    stallTicks = 0;
    return true;
  }

  function markRemoteLeft() {
    remoteLeft = true;
  }

  // Advance one synchronized tick if both sides have input for `simTick`.
  // Returns null while waiting on the remote peer's packet.
  function takeTick() {
    if (!localBuf.has(simTick)) return null;
    if (!remoteBuf.has(simTick)) {
      if (!remoteLeft) {
        stallTicks++;
        if (stallTicks < maxStallTicks) return null;
        remoteLeft = true;
      }
      const loc = decodeInput(localBuf.get(simTick));
      localBuf.delete(simTick);
      const tick = simTick++;
      return slot === 0 ? { tick, p1: loc, p2: null, aiFallback: true } : { tick, p1: null, p2: loc, aiFallback: true };
    }
    const loc = decodeInput(localBuf.get(simTick));
    const rem = decodeInput(remoteBuf.get(simTick));
    localBuf.delete(simTick);
    remoteBuf.delete(simTick);
    stallTicks = 0;
    const tick = simTick++;
    return slot === 0 ? { tick, p1: loc, p2: rem, aiFallback: false } : { tick, p1: rem, p2: loc, aiFallback: false };
  }

  return {
    pushLocal,
    receiveRemote,
    flush,
    markRemoteLeft,
    takeTick,
    get simTick() { return simTick; },
    get localSlot() { return slot; },
    get remoteLeft() { return remoteLeft; },
    get stalled() { return stallTicks > 0 && !remoteLeft; },
    get bufferedRemote() { return remoteBuf.size; },
  };
}
