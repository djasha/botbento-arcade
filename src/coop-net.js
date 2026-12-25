// Deterministic two-player lockstep. Both clients and spectators replay the same
// one-byte inputs at 60 Hz, always in P1, P2 order.

const ACTION = 16;
const ALT = 32;
const PRESSED = 64;
const ALT_PRESSED = 128;
const hasEdge = code => Boolean(code & (PRESSED | ALT_PRESSED));

export const MAX_PVP_BATCH = 16;
export const MAX_PVP_TICK = 18_000;
export const MAX_PVP_RUNS = 2_000;
export const DEFAULT_INPUT_DELAY = 3;
export const PVP_WATCH_BUFFER = 6;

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

export function decodeInput(code, out) {
  out ??= {};
  const c = isValidInputByte(code) ? code : 0;
  out.x = c & 1 ? -1 : c & 2 ? 1 : 0;
  out.y = c & 4 ? -1 : c & 8 ? 1 : 0;
  out.action = Boolean(c & ACTION);
  out.alt = Boolean(c & ALT);
  out.pressed = Boolean(c & PRESSED);
  out.altPressed = Boolean(c & ALT_PRESSED);
  return out;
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

// Validate RLE input runs sent to late-joining PvP spectators.
export function validPvpRuns(runs, maxTicks = MAX_PVP_TICK) {
  if (!Array.isArray(runs) || runs.length > MAX_PVP_RUNS) return false;
  let total = 0;
  for (const run of runs) {
    if (!Number.isSafeInteger(run) || run < 256 || run > MAX_PVP_TICK * 256 + 255) return false;
    if (!isValidInputByte(run & 255)) return false;
    total += run >>> 8;
    if (total > maxTicks) return false;
  }
  return true;
}

// Deterministic lockstep input synchronizer for 2 players (slots 0 and 1).
// Pre-seeds `delay` neutral frames so play starts cleanly without an initial stall.
// If the opponent drops (`markRemoteLeft()`), falls back to null (built-in AI takeover)
// for the remote slot so the remaining player can still finish the match cleanly.
export function createCoopLockstep({
  localSlot = 0,
  delay = DEFAULT_INPUT_DELAY,
  batchSize = 2,
  maxStallTicks = 180,
  onTimeout,
  send = () => {},
} = {}) {
  const slot = localSlot === 1 ? 1 : 0;
  const inputDelay = Math.max(0, Math.min(8, Math.floor(delay)));
  const localBuf = new Map();
  const remoteBuf = new Map();
  const localRuns = [], remoteRuns = [];
  let simTick = 0;
  let nextLocalTick = inputDelay;
  let remoteLeft = false;
  let stallTicks = 0;
  let pendingStart = -1;
  const pendingFrames = [];

  function pushRun(runs, code) {
    const last = runs.length - 1;
    if (last >= 0 && (runs[last] & 255) === code) runs[last] += 256;
    else runs.push(256 + code);
  }

  // MAX_PVP_RUNS bounds each message. A long session with constant changes
  // can need several messages. Offsets count frames, not compressed runs.
  function sendRuns(runs, departed) {
    let tick = 0;
    for (let i = 0; i < runs.length; i += MAX_PVP_RUNS) {
      const part = runs.slice(i, i + MAX_PVP_RUNS);
      const msg = { type: "pvpSync", runs: part };
      if (departed) msg.departed = true;
      if (tick) msg.tick = tick;
      if (i + part.length < runs.length) msg.more = true;
      send(msg);
      for (const run of part) tick += run >>> 8;
    }
  }

  function sync() {
    // A late viewer needs the departed player's real moves up to AI takeover.
    // Deliver that prefix before the local timeline can trigger catch-up.
    if (remoteLeft) {
      const runs = remoteRuns.slice();
      for (let t = simTick; remoteBuf.has(t); t++) pushRun(runs, remoteBuf.get(t));
      sendRuns(runs, true);
    }
    sendRuns(localRuns, false);
  }

  for (let t = 0; t < inputDelay; t++) {
    localBuf.set(t, 0);
    remoteBuf.set(t, 0);
    pushRun(localRuns, 0);
  }

  function flush() {
    if (!pendingFrames.length) return;
    send({ type: "pvp", tick: pendingStart, frames: pendingFrames.slice() });
    pendingStart = -1;
    pendingFrames.length = 0;
  }

  function pushLocal(input, { defer = false, out } = {}) {
    const code = encodeInput(input);
    const tick = nextLocalTick++;
    localBuf.set(tick, code);
    if (tick < MAX_PVP_TICK) pushRun(localRuns, code);
    if (pendingStart < 0) pendingStart = tick;
    pendingFrames.push(code);
    if (pendingFrames.length >= MAX_PVP_BATCH || (!defer && (hasEdge(code) || pendingFrames.length >= batchSize))) {
      flush();
    }
    const result = out ?? {};
    result.tick = tick;
    result.code = code;
    return result;
  }

  function flushIfReady() {
    if (!pendingFrames.length) return;
    if (pendingFrames.length >= batchSize || pendingFrames.some(hasEdge)) flush();
  }

  function canPush(maxLead = 12) {
    return nextLocalTick - simTick <= maxLead + inputDelay;
  }

  function receiveRemote(tick, frames) {
    if (remoteLeft || !validPvpPacket({ tick, frames }, 0)) return false;
    for (let i = 0; i < frames.length; i++) {
      const t = tick + i;
      if (t >= simTick && !remoteBuf.has(t)) remoteBuf.set(t, frames[i]);
    }
    if (remoteBuf.has(simTick)) stallTicks = 0;
    return true;
  }

  function markRemoteLeft() {
    remoteLeft = true;
  }

  // Advance one synchronized tick if both sides have input for `simTick`.
  // Returns null while waiting on the remote peer's packet.
  function takeTick(out) {
    if (!localBuf.has(simTick)) return null;
    const remote = remoteBuf.get(simTick);
    if (remote === undefined && !remoteLeft) {
      if (++stallTicks < maxStallTicks) return null;
      remoteLeft = true;
      onTimeout?.();
    }
    const pair = out ?? {};
    const local = localBuf.get(simTick);
    pair.tick = simTick;
    pair.aiFallback = remote === undefined;
    const first = slot ? remote : local, second = slot ? local : remote;
    pair.p1 = first === undefined ? null : decodeInput(first, pair.p1);
    pair.p2 = second === undefined ? null : decodeInput(second, pair.p2);
    if (!pair.aiFallback) pushRun(remoteRuns, remote);
    else if (remoteBuf.size) remoteBuf.clear(); // AI owns the seat after the first gap.
    localBuf.delete(simTick);
    remoteBuf.delete(simTick);
    stallTicks = 0;
    simTick++;
    return pair;
  }

  return {
    pushLocal,
    receiveRemote,
    flush,
    flushIfReady,
    canPush,
    sync,
    exportRuns: () => localRuns.slice(),
    markRemoteLeft,
    takeTick,
    // Only catch up to the local 60 Hz clock. The pre-seeded frames are
    // part of the delay, not an extra three simulation steps at launch.
    get tickDue() { return simTick < nextLocalTick - inputDelay; },
    get simTick() { return simTick; },
    get localSlot() { return slot; },
    get remoteLeft() { return remoteLeft; },
    get stalled() { return stallTicks >= 12 && !remoteLeft; },
    get bufferedRemote() { return remoteBuf.size; },
  };
}

// Read-only two-stream playback controller for spectating live two-player rooms.
// Replays both players' deterministic 1-byte inputs in lockstep without audio,
// storage, or socket writes, with bounded catch-up for late-joining viewers.
export function createPvpSpectator(game, clock = () => 0, delay = DEFAULT_INPUT_DELAY) {
  const STEP = 1 / 60;
  const MAX_STEPS = 300;
  const CATCH_AFTER = 60;
  const bufs = [new Map(), new Map()];
  const left = [false, false];
  let tick = 0;
  let acc = 0;
  let buffering = true;
  let catching = false;
  let ended = false;
  let received = false;

  function seedDelay() {
    for (let t = 0; t < delay; t++) {
      if (!bufs[0].has(t)) bufs[0].set(t, 0);
      if (!bufs[1].has(t)) bufs[1].set(t, 0);
    }
  }
  seedDelay();

  function reset() {
    bufs[0].clear();
    bufs[1].clear();
    left[0] = left[1] = false;
    tick = acc = 0;
    buffering = true;
    catching = ended = received = false;
    seedDelay();
    game.reset();
  }

  function push(slot, startTick, frames) {
    if (slot !== 0 && slot !== 1) return false;
    if (!validPvpPacket({ tick: startTick, frames }, 0)) return false;
    const map = bufs[slot];
    for (let i = 0; i < frames.length; i++) {
      const t = startTick + i;
      if (t >= tick && !map.has(t)) map.set(t, frames[i]);
    }
    received = true;
    return true;
  }

  function loadRuns(slot, runs, startTick = 0) {
    if (slot !== 0 && slot !== 1) return false;
    if (!Number.isInteger(startTick) || startTick < 0 || !validPvpRuns(runs, MAX_PVP_TICK - startTick)) return false;
    const map = bufs[slot];
    let t = startTick;
    for (const run of runs) {
      const code = run & 255;
      const count = run >>> 8;
      for (let i = 0; i < count; i++, t++) {
        if (t >= tick && !map.has(t)) map.set(t, code);
      }
    }
    if (t > 0) received = true;
    return true;
  }

  function markLeft(slot) {
    if (slot === 0 || slot === 1) left[slot] = true;
  }

  function hasPair(t) {
    const a = bufs[0].has(t) || (left[0] && bufs[1].has(t));
    const b = bufs[1].has(t) || (left[1] && bufs[0].has(t));
    return a && b;
  }

  function readyAhead() {
    let n = 0;
    while (n < MAX_STEPS + CATCH_AFTER && hasPair(tick + n)) n++;
    return n;
  }

  function stepOne() {
    const c0 = bufs[0].has(tick) ? decodeInput(bufs[0].get(tick)) : null;
    const c1 = bufs[1].has(tick) ? decodeInput(bufs[1].get(tick)) : null;
    bufs[0].delete(tick);
    bufs[1].delete(tick);
    tick++;
    game.update(STEP, c0, c1);
  }

  function advance(dt, final = false) {
    if (!received) return "empty";
    if (ended) return "ended";
    const ahead = readyAhead();
    if (ahead > CATCH_AFTER || (catching && ahead > PVP_WATCH_BUFFER)) {
      catching = true;
      const goal = Math.min(ahead - PVP_WATCH_BUFFER, MAX_STEPS);
      const deadline = clock() + 8;
      let done = 0;
      while (done < goal && !ended && hasPair(tick)) {
        stepOne();
        done++;
        if (done % 30 === 0 && clock() >= deadline) break;
      }
      if (ended) return "ended";
      if (readyAhead() > PVP_WATCH_BUFFER) return "catching";
      buffering = false;
      acc = 0;
    }
    catching = false;
    if (buffering && !final && ahead < PVP_WATCH_BUFFER) return "buffering";
    buffering = false;
    if (!hasPair(tick)) {
      if (final) return "drained";
      buffering = true;
      return "buffering";
    }
    acc += dt * (!final && ahead > PVP_WATCH_BUFFER * 2 ? 1.08 : 1);
    while (acc >= STEP - 1e-9 && !ended && hasPair(tick)) {
      acc -= STEP;
      stepOne();
    }
    return ended ? "ended" : "playing";
  }

  return {
    push,
    loadRuns,
    markLeft,
    reset,
    end() { ended = true; },
    advance,
    get tick() { return tick; },
    get alpha() { return Math.max(0, Math.min(1, acc / STEP)); },
    get received() { return received; },
  };
}

// Measure the round trip to the room, independently of the peer's input buffer.
export function syncLabel(ms, stalled) {
  if (stalled) return "Waiting for partner…";
  return Number.isFinite(ms) && ms >= 0 ? "Synced · " + Math.round(ms) + " ms" : "Synced";
}
