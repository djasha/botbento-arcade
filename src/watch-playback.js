// Read-only spectating: validated feed, jitter buffer and fixed-step playback.
// No DOM, storage, audio or socket writes belong here.
import { read, MAX_REPLAY_BYTES } from "./replay.js";
import { MAX_PVP_TICK, validPvpPacket, validPvpRuns } from "./coop-net.js";

const STEP = 1 / 60;
export const BUFFER = 45;       // 0.75 s covers one late ~400 ms update.
export const CATCH_AFTER = 120; // Further behind than this is fast-forwarded.
export const MAX_STEPS = 300;   // Per frame, so late joins never freeze the page.
export const STALL_MS = 3000;
const MAX_MESSAGE = MAX_REPLAY_BYTES + 256;
const key = /^[a-f0-9]{32}$/;
const seat = n => Number.isInteger(n) && n >= 1 && n <= 4;

export function watchUrl(base, game, difficulty, watchKey) {
  if (!base || !key.test(watchKey)) return null;
  return base.replace(/^https:/, "wss:") + "/v1/watch/" + game + "/" + difficulty + "/" + watchKey;
}

export function parse(raw) {
  if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== "object") return null;
  switch (m.type) {
    case "watching": return typeof m.started === "boolean" ? m : null;
    case "roster": {
      if (!Array.isArray(m.players)) return null;
      const players = [...new Set(m.players.filter(seat))].sort((a, b) => a - b);
      const watchers = Number.isSafeInteger(m.watchers) && m.watchers >= 0 ? m.watchers : 0;
      return { type: m.type, players, host: players.includes(m.host) ? m.host : players[0] ?? null, watchers,
        ...(m.practice === true ? {practice:true} : {}) };
    }
    case "start": return Number.isFinite(m.start) ? m : null;
    case "view": return seat(m.number) ? m : null;
    case "pvp": return (m.number === 1 || m.number === 2) && validPvpPacket(m, 0) ? m : null;
    case "pvpSync": {
      const tick = m.tick ?? 0;
      return (m.number === 1 || m.number === 2) && Number.isInteger(tick) && tick >= 0 &&
        validPvpRuns(m.runs, MAX_PVP_TICK - tick) ? m : null;
    }
    case "finish": return seat(m.number) && Number.isSafeInteger(m.score) && m.score >= 0 ? m : null;
    case "unranked": return seat(m.number) ? m : null;
    default: return null;
  }
}

// Canonical run-length logs: an extension keeps every earlier run and may only
// lengthen the last one.
function extendsRun(next, old) {
  const last = old.runs.length - 1;
  if (next.ticks < old.ticks || next.runs.length < old.runs.length) return false;
  return old.runs.every((run, i) => i < last ? next.runs[i] === run :
    (next.runs[i] & 255) === (run & 255) && next.runs[i] >= run);
}

export function createFeed(game, difficulty) {
  const runs = new Map(), results = new Map();
  let generation = 0;
  return {
    runs, results,
    clear() { runs.clear(); results.clear(); },
    view(number, raw, now = 0) {
      const log = seat(number) ? read(raw, game, difficulty) : null;
      if (!log) return "invalid";
      const old = runs.get(number);
      if (old && extendsRun(log, old.log)) {
        const state = log.ticks > old.log.ticks ? "extended" : "same";
        old.log = log;
        old.at = now;
        return state;
      }
      if (old && extendsRun(old.log, log)) return "stale";
      runs.set(number, { number, log, at: now, generation: ++generation });
      return old ? "replaced" : "new";
    },
    finish(number, score) { results.set(number, { score }); },
    unranked(number) { results.set(number, { score: null }); },
  };
}

// Host by default. A viewer's choice sticks while that player can still be seen.
export function choose({ picked, current, roster, host, feed }) {
  const visible = n => n != null && (roster.includes(n) || feed.runs.has(n));
  if (visible(picked)) return picked;
  if (current != null && feed.results.has(current) && visible(current)) return current;
  return host ?? (visible(current) ? current : feed.runs.keys().next().value ?? null);
}

function controls(code) {
  return {
    x: code & 1 ? -1 : code & 2 ? 1 : 0,
    y: code & 4 ? -1 : code & 8 ? 1 : 0,
    action: !!(code & 16), alt: !!(code & 32),
    pressed: !!(code & 64), altPressed: !!(code & 128),
  };
}

export function createPlayback(game, clock = () => 0) {
  let source = 0, tick = 0, index = 0, offset = 0, acc = 0;
  let buffering = true, catching = false, ended = false;
  function rewind() {
    tick = index = offset = acc = 0;
    buffering = true;
    catching = ended = false;
    game.reset();
  }
  function step({ runs }) {
    while (offset >= runs[index] >>> 8) { index++; offset = 0; }
    const input = controls(runs[index] & 255);
    offset++;
    tick++;
    game.update(STEP, input);
  }
  return {
    get tick() { return tick; },
    get alpha() { return Math.max(0, Math.min(1, acc / STEP)); },
    // Called from the game's finish hook. Later inputs are ignored.
    end() { ended = true; },
    // final: the server has ruled on this run, so no more input is expected.
    advance(entry, dt, final = false) {
      const next = entry?.generation ?? 0;
      if (next !== source) { source = next; rewind(); }
      if (!entry) return "empty";
      if (ended) return "ended";
      const { log } = entry;
      if (log.ticks - tick > CATCH_AFTER || catching && log.ticks - tick > BUFFER) {
        catching = true;
        const goal = Math.min(log.ticks - BUFFER, tick + MAX_STEPS);
        const deadline = clock() + 8;
        while (tick < goal && !ended) {
          step(log);
          if (tick % 30 === 0 && clock() >= deadline) break;
        }
        if (ended) return "ended";
        if (log.ticks - tick > BUFFER) return "catching";
        buffering = false;
        acc = 0;
      }
      catching = false;
      if (buffering && !final && log.ticks - tick < BUFFER) return "buffering";
      buffering = false;
      if (tick >= log.ticks) {
        if (final) return "drained";
        buffering = true;
        return "buffering";
      }
      acc += dt * (!final && log.ticks - tick > BUFFER * 1.5 ? 1.08 : 1);
      while (acc >= STEP - 1e-9 && tick < log.ticks && !ended) {
        acc -= STEP;
        step(log);
      }
      return ended ? "ended" : "playing";
    },
  };
}

// One truthful label for what the viewer is seeing.
export function status({ link, started, phase, number, result, quiet = 0, practice = false, subMode }) {
  const who = subMode === "coop" ? "Team" : practice ? "Bento" : number ? "P" + number : "the player";
  const card = (id, badge, title, detail = "", retry = false) => ({ id, badge, title, detail, retry });
  // No result spoiler while buffered moves are still being played.
  if (result && !["playing", "catching", "buffering"].includes(phase)) {
    return result.score === null
      ? card("unranked", "Finished", "Run not ranked", "The finish could not be verified.")
      : card("finished", "Finished", subMode ? "Match finished" : practice ? "Practice finish" : "Verified finish", who + " · " + result.score.toLocaleString("en-US") + " points");
  }
  if (link === "expired") return card("expired", "Ended", "Watch link expired", "This race is no longer available to watch.");
  if (link === "failed") return card("failed", "Offline", "Can’t connect", "Check your connection. The link may have expired.", true);
  if (link === "retrying") return card("retrying", "Offline", "Connection interrupted", "Reconnecting…", true);
  if (link === "connecting") return card("connecting", "Connecting", "Connecting…");
  if (!started) return card("waiting", "Waiting", "Waiting for the start", "The race has not begun yet.");
  if (phase === "empty") return card("norun", "Waiting", "Waiting for " + who, "No moves have arrived yet.", quiet > STALL_MS);
  if (phase === "catching") return card("catching", "Catching up", "Catching up…", subMode ? "Replaying both players’ moves." : "Replaying " + who + "’s race so far.");
  if (phase === "ended") return card("verifying", "Verifying", "Finish reached", "Waiting for verification.", quiet > STALL_MS);
  if (phase !== "playing" && quiet > STALL_MS)
    return card("stalled", "Interrupted", "Signal interrupted", "Waiting for " + who + "’s next moves.", true);
  if (phase === "buffering") return card("buffering", "Buffering", "Buffering…");
  return card("live", "Live", "");
}
