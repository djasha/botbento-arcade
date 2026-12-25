import { readRotation, rotationPacket } from "./rules.js";
// The connection to a room: join, resume after a drop, ping, chat and voice
// packets. It knows nothing about the match; netmatch.js does.
import { C2S_ENTER, S2C_FRAME, STRIDE, decodeFrame, encodeEnter } from "./netcode.js";

/** Closing codes after which trying again cannot help: left on purpose, refused, full, moved or too fast. */
export const FINAL = new Set([1000, 4000, 4002, 4003, 4008, 4401, 4403, 4409]);
/** Waits before each new attempt. All of them together fit the 20 s a room holds a place. */
export const RETRY_DELAYS = [400, 900, 1800, 3200, 5000], MAX_ATTEMPTS = 6;
/** The wait before an attempt (1 is the first), spread by 15% so a room does not get everybody back at once. */
export const retryDelay = (attempt, random = Math.random) => Math.round(RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length) - 1] * (.85 + random() * .3));

const hidden = () => globalThis.document?.visibilityState === "hidden", offline = () => globalThis.navigator?.onLine === false;
/** How often a line is pinged. Rooms, phone carriers and proxies all hang up on a line nobody uses. */
export const PING_EVERY = 2000;
const WARMUP = 350;
// A room gives up on a silent player after 15 s, so a hidden page has no reason to give up sooner.
// A check that comes this late was held up by a sleeping device or a busy page, and says nothing about the line.
const PATIENCE = 15000, LATE = 3000, OUTAGE = 60000, STALL = 1500;
/** More attempts than usual, for up to a minute, while the browser itself says that there is no network. */
export const giveUp = (tries, since, now) => tries >= MAX_ATTEMPTS && !(offline() && now - since < OUTAGE);

// The room echoes a uint32. Keep the actual send time separately so even two
// sockets opened in the same millisecond cannot accept each other's replies.
export function createRtt(now, status) {
  let stamp = -1, samples = 0, average = 0;
  const pending = new Map();
  return {
    reset() { pending.clear(); samples = average = status.rttMs = 0; },
    probe() {
      const sent = now();
      stamp = Math.max(stamp + 1, Math.floor(sent));
      if (pending.size >= 4) pending.delete(pending.keys().next().value);
      pending.set(stamp >>> 0, sent);
      return stamp >>> 0;
    },
    pong(timestamp) {
      if (!pending.has(timestamp)) return false;
      const elapsed = now() - pending.get(timestamp);
      // A later reply supersedes every older outstanding measurement.
      for (const key of pending.keys()) { pending.delete(key); if (key === timestamp) break; }
      if (elapsed < 0 || elapsed >= 60000) return false;
      average = samples ? average + (elapsed - average) * (samples < 3 ? .65 : .35) : elapsed;
      samples++; status.rttMs = Math.round(average);
      return true;
    },
  };
}

/**
 * Keeps one connection honest. ping() goes out every two seconds. dead() is
 * called once the other side has been silent for limit() milliseconds.
 * Call heard() for everything that arrives, wake() when the page comes back.
 */
export function createPulse({ now, limit, ping, dead }) {
  let last = now(), beat = last, sent = last, warmup, pinger;
  const send = () => { sent = now(); ping(); };
  const watch = setInterval(() => {
    const at = now(), late = at - beat > LATE; beat = at;
    if (late) { last = at; send(); } else if (at - last > (hidden() ? Math.max(PATIENCE, limit()) : limit())) dead();
  }, 1000);
  return {
    // Anchor both probes and the regular cadence to admission, even on a
    // slow handshake or a new round on the same socket.
    start() {
      clearTimeout(warmup); clearInterval(pinger);
      warmup = setTimeout(() => { pinger = setInterval(send, PING_EVERY); send(); }, WARMUP);
      send();
    },
    // Browsers hold back the timers of a hidden page for up to a minute, but never its messages.
    heard() { last = now(); if (last - sent > PING_EVERY * 1.5) send(); },
    wake() { last = beat = now(); send(); },
    /** The handshake moved on. */
    renew() { last = beat = now(); },
    get silence() { return now() - last; },
    stop() { clearTimeout(warmup); clearInterval(pinger); clearInterval(watch); },
  };
}
/** Calls wake() when the network or the page comes back. Returns the way to stop that. */
export function onWake(wake) {
  const { window, document } = globalThis, seen = () => { if (document.visibilityState === "visible") wake(); };
  window?.addEventListener?.("online", wake); document?.addEventListener?.("visibilitychange", seen);
  return () => { window?.removeEventListener?.("online", wake); document?.removeEventListener?.("visibilitychange", seen); };
}

/** How far behind the newest frame other people are shown, in milliseconds. */
export const DELAY = { min: 55, max: 135 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export function lineQuality(rttMs, jitterMs, packetLossPct) {
  if (rttMs > 160 || jitterMs > 35 || packetLossPct > 5) return "poor";
  if (rttMs > 85 || jitterMs > 18 || packetLossPct > 2) return "fair";
  return rttMs > 45 || jitterMs > 8 || packetLossPct > .5 ? "good" : "excellent";
}
/**
 * Measures a line from the frames that arrive on it. tickMs is the length of a
 * server tick and stride the ticks between two frames. Call arrive() per frame.
 * telemetry is one live, read-only view: reading it allocates nothing.
 */
export function createLineMonitor({ tickMs, stride = 1, status = {} }) {
  let tick = -1, at = 0, jitter = 0, late = 0, peak = 0, loss = 0, delay = 80;
  const telemetry = Object.freeze({
    get rttMs() { return status.rttMs ?? 0; }, get jitterMs() { return jitter; }, get packetLossPct() { return loss; }, get delayMs() { return delay; },
    get quality() { return telemetry.reconnecting ? "poor" : lineQuality(status.rttMs ?? 0, jitter, loss); },
    get reconnecting() { return status.connection === "reconnecting"; }, get reconnectAttempt() { return telemetry.reconnecting ? status.attempt : 0; },
  });
  return {
    telemetry, get delayMs() { return delay; },
    arrive(next, now) {
      if (tick >= 0 && next <= tick) return;
      if (tick >= 0) {
        const steps = (next - tick) / stride, elapsed = now - at, drift = elapsed - (next - tick) * tickMs, missed = Math.max(0, Math.round(steps) - 1);
        // A long silence is an outage, not jitter: it must not stretch the buffer for minutes.
        jitter += (Math.min(Math.abs(drift), 250) - jitter) / 16;
        late = Math.max(0, Math.min(late * .99 + drift, 250)); peak = Math.max(late, peak * .9925);
        loss += (missed / (missed + 1) * 100 - loss) * Math.min(1, (missed + 1) / 120);
        // Enough for the spread, for the worst recent straggler and for a frame that never came.
        const want = clamp(Math.max(DELAY.min + 2 * Math.max(0, jitter - 2), peak + stride * tickMs + 8) + loss * 1.5, DELAY.min, DELAY.max);
        // At most 4 ms a frame, so the picture slows or hurries a little and never steps.
        delay += clamp((want - delay) * (1 - Math.exp(-Math.min(elapsed, 250) / (want > delay ? 350 : 2500))), -4, 4);
      }
      tick = next; at = now;
    },
    /** After a pause or a new round the next frame starts a fresh measurement. */
    restart() { tick = -1; at = jitter = late = peak = loss = 0; },
  };
}

/**
 * wire: the packet codec of worker/fps-protocol.js.
 * enter: { name, team, look, loadout } as the room should know this player.
 * onStatus gets every detail. onConnection gets one of connecting, connected,
 * reconnecting or disconnected, with { attempt, maxAttempts, nextRetryMs, code }.
 * Returns the client that createFpsComms() also accepts.
 */
export function createLink({ wire, url, access, map, mode, room, enter, voiceMode, onWelcome = () => {}, onFrame = () => {}, onStatus = () => {}, onConnection = () => {}, random = Math.random, WebSocketImpl = globalThis.WebSocket, now = () => performance.now() }) {
  const path = "/v1/fps/" + map + "/" + mode + "/" + room, status = { state: "connecting", connection: "connecting", rttMs: 0, retries: 0, attempt: 0, maxAttempts: MAX_ATTEMPTS, nextRetryMs: 0 }, listeners = new Set();
  let socket = null, resume = "", back = false, welcome = null, ready = false, stopped = false, typing = false, changed = false, pulse = null, retryTimer = 0, since = 0;
  const line = createLineMonitor({ tickMs: 1000 / 120, stride: STRIDE, status });
  const rtt = createRtt(now, status);
  const state = (name, code) => {
    const tries = status.attempt;
    status.state = name; status.code = code; status.connection = name === "connected" || name === "connecting" ? name : name !== "reconnecting" ? "disconnected" : welcome ? name : "connecting";
    if (name !== "reconnecting") status.attempt = status.nextRetryMs = 0;
    const { connection, attempt, maxAttempts, nextRetryMs } = status; onStatus(status); onConnection({ state: connection, attempt: name === "connected" ? tries : attempt, maxAttempts, nextRetryMs, code }); notify("onStatus", { ...status });
  };
  function notify(name, value) { for (const l of listeners) l[name]?.(value); }
  const send = data => { if (!socket || socket.readyState !== 1) return false; socket.send(data); return true; };
  const ping = () => send(wire.encodePacket({ type: wire.MSG_C2S_PING, timestamp: rtt.probe() }));
  function stop() { ready = false; pulse?.stop(); clearTimeout(retryTimer); retryTimer = 0; }
  /** Nothing happens after this, whoever ended it. */
  function end(name, code) { stopped = true; stop(); unwake(); state(name, code); }
  // Waiting makes no sense once the network or the player is back, and earlier failures no longer count.
  const unwake = onWake(() => {
    if (stopped) return;
    if (retryTimer) { clearTimeout(retryTimer); status.retries = 0; connect(); } else if (socket?.readyState < 2) pulse?.wake();
  });

  let rotation=null;
  function receive(data) {
    if (!data?.byteLength) return;
    pulse.heard();
    const next=readRotation(data);
    if (next) { rotation=next; return; }
    const v = new DataView(data); if (v.getUint8(0) === S2C_FRAME) { const f = ready && decodeFrame(v); if (f) { line.arrive(f.tick, now()); onFrame(f); } return; }
    const m = wire.decodePacket(data); if (!m) return;
    if (m.type === wire.MSG_S2C_WELCOME) { rotation=null; welcome = m; resume = m.resumeToken; const resumed = back; back = false; ready = true; status.retries = 0; line.restart();
      // A new place after an expired one is on the same side. A held place still has the old kit.
      rtt.reset(); pulse.start();
      if (m.team) enter.team = m.team; if (resumed && changed) send(encodeEnter(enter)); changed = false; onWelcome(m); state("connected"); notify("onWelcome", m); }
    else if (m.type === wire.MSG_S2C_PONG) { if (ready && rtt.pong(m.timestamp)) onStatus(status); }
    else if (m.type === wire.MSG_S2C_CHAT) notify("onChat", m); else if (m.type === wire.MSG_S2C_VOICE_STATE) notify("onVoiceState", m); else if (m.type === wire.MSG_S2C_VOICE_SIGNAL) notify("onVoiceSignal", m);
    else if (m.type === wire.MSG_S2C_EVENT && m.event === wire.EVENTS.ROSTER_UPDATE && welcome) { welcome.roster = m.roster; notify("onRoster", m.roster); }
  }
  function lost(code) {
    if (ready || !since) since = now();
    socket = null; stop(); if (stopped) return; if (FINAL.has(code)) { end("rejected", code); return; }
    // The room answered, but the place is gone: ask for a new one at once.
    if (code === 4001 && resume) { resume = ""; retryTimer = setTimeout(connect, 0); return; }
    if (giveUp(status.retries, since, now())) { end("rejected", code); return; }
    status.attempt = status.retries = Math.min(MAX_ATTEMPTS, status.retries + 1); status.nextRetryMs = retryDelay(status.attempt, random); state("reconnecting", code); retryTimer = setTimeout(connect, status.nextRetryMs);
  }
  function connect() {
    retryTimer = 0; if (stopped) return; let current; try { current = socket = new WebSocketImpl(url.replace(/^http/, "ws") + path,access?["bz1","access."+access]:undefined); } catch { lost(0); return; }
    current.binaryType = "arraybuffer";
    // A dead line never finishes the closing handshake. Do not wait for it. The first join may have to wake the room.
    pulse?.stop(); pulse = createPulse({ now, ping: () => { if (ready) ping(); }, limit: () => ready || !welcome ? 8000 : 5000, dead() { socket = null; try { current.close(); } catch { /* already gone */ } lost(0); } });
    current.onopen = () => { if (current !== socket || stopped) return; pulse.renew(); back = Boolean(resume); send(resume ? wire.encodePacket({ type: wire.MSG_C2S_RESUME, resumeToken: resume }) : encodeEnter(enter)); };
    current.onmessage = e => { if (current === socket && !stopped) receive(e.data); };
    current.onclose = e => { if (current === socket) lost(e.code); };
  }
  connect();
  const packet = p => { try { return ready && send(wire.encodePacket(p)); } catch { return false; } };
  return {
    status, telemetry: line.telemetry, voiceMode, path, iceUrl: url + "/v1/fps/ice",
    // Commands that pile up behind a stalled line arrive all at once, too late to
    // count and more than the room accepts. The room has moved on; so does the next one.
    send: data => ready && pulse.silence < STALL && send(data),
    get rotation(){return rotation;},
    nextMatch:(next,now)=>ready && send(rotationPacket(next,now)),
    get welcome() { return welcome; }, get ready() { return ready; }, get buffered() { return socket?.bufferedAmount ?? 0; },
    /** Name, look or loadout for the next life. */
    update(next) { Object.assign(enter, next); const sent = ready && send(encodeEnter(enter)); changed ||= !sent; return sent; },
    subscribeComms(listener) { listeners.add(listener); if (ready) listener.onWelcome?.(welcome); return () => listeners.delete(listener); },
    sendChat(text, channel = wire.CHAT.ALL) { text = wire.cleanChat(text); return Boolean(text) && packet({ type: wire.MSG_C2S_CHAT, channel, text }); },
    setVoiceState: ({ enabled, channel = wire.VOICE.TEAM, speaking = false }) => packet({ type: wire.MSG_C2S_VOICE_STATE, enabled: +enabled, channel, speaking: +speaking }),
    sendVoiceSignal: (targetId, kind, payload, version) => packet({ type: wire.MSG_C2S_VOICE_SIGNAL, targetId, kind, payload, version }),
    muteVoice: (targetId, muted) => packet({ type: wire.MSG_C2S_VOICE_MUTE, targetId, muted: +muted }),
    setTyping(on) { typing = on; }, get typing() { return typing; }, useAbility: () => false,
    close() { if (stopped) return; stopped = true; try { socket?.close(1000, "Leave match"); } catch { /* already gone */ } end("closed"); },
  };
}
export { C2S_ENTER };
