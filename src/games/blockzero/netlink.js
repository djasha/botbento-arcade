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
    restart() { tick = -1; late = 0; },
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
  let socket = null, resume = "", back = false, welcome = null, ready = false, stopped = false, typing = false, changed = false, last = 0, pinger = 0, retryTimer = 0, watchdog = 0;
  const line = createLineMonitor({ tickMs: 1000 / 120, stride: STRIDE, status });
  const state = (name, code) => {
    status.state = name; status.code = code; status.connection = name === "connected" || name === "connecting" ? name : name !== "reconnecting" ? "disconnected" : welcome ? name : "connecting";
    if (name !== "reconnecting") status.attempt = status.nextRetryMs = 0;
    const { connection, attempt, maxAttempts, nextRetryMs } = status; onStatus(status); onConnection({ state: connection, attempt, maxAttempts, nextRetryMs, code }); notify("onStatus", { ...status });
  };
  function notify(name, value) { for (const l of listeners) l[name]?.(value); }
  const send = data => { if (!socket || socket.readyState !== 1) return false; socket.send(data); return true; };
  const ping = () => send(wire.encodePacket({ type: wire.MSG_C2S_PING, timestamp: Math.floor(now()) >>> 0 }));
  function stop() { ready = false; clearInterval(pinger); clearInterval(watchdog); clearTimeout(retryTimer); }

  let rotation=null;
  function receive(data) {
    const next=readRotation(data);
    if (next) { rotation=next; return; }
    const v = new DataView(data); last = now(); if (v.getUint8(0) === S2C_FRAME) { const f = ready && decodeFrame(v); if (f) { line.arrive(f.tick, last); onFrame(f); } return; }
    const m = wire.decodePacket(data); if (!m) return;
    if (m.type === wire.MSG_S2C_WELCOME) { rotation=null; welcome = m; resume = m.resumeToken; const resumed = back; back = false; ready = true; status.retries = 0; line.restart();
      // A new place after an expired one is on the same side. A held place still has the old kit.
      if (m.team) enter.team = m.team; if (resumed && changed) send(encodeEnter(enter)); changed = false; clearInterval(pinger); pinger = setInterval(ping, 2000); onWelcome(m); state("connected"); ping(); notify("onWelcome", m); }
    else if (m.type === wire.MSG_S2C_PONG) { const rtt = (Math.floor(now()) - m.timestamp) >>> 0; if (rtt < 60000) status.rttMs = status.rttMs ? Math.round(status.rttMs * .6 + rtt * .4) : rtt; onStatus(status); }
    else if (m.type === wire.MSG_S2C_CHAT) notify("onChat", m); else if (m.type === wire.MSG_S2C_VOICE_STATE) notify("onVoiceState", m); else if (m.type === wire.MSG_S2C_VOICE_SIGNAL) notify("onVoiceSignal", m);
    else if (m.type === wire.MSG_S2C_EVENT && m.event === wire.EVENTS.ROSTER_UPDATE && welcome) { welcome.roster = m.roster; notify("onRoster", m.roster); }
  }
  function lost(code) {
    stop(); if (stopped) return; if (FINAL.has(code)) { stopped = true; state("rejected", code); return; }
    // The room answered, but the place is gone: ask for a new one at once.
    if (code === 4001 && resume) { resume = ""; retryTimer = setTimeout(connect, 0); return; }
    if (status.retries >= MAX_ATTEMPTS) { stopped = true; state("rejected", code); return; }
    status.attempt = ++status.retries; status.nextRetryMs = retryDelay(status.attempt, random); state("reconnecting", code); retryTimer = setTimeout(connect, status.nextRetryMs);
  }
  function connect() {
    if (stopped) return; let current; try { current = socket = new WebSocketImpl(url.replace(/^http/, "ws") + path,access?["bz1","access."+access]:undefined); } catch { lost(0); return; }
    current.binaryType = "arraybuffer"; last = now();
    current.onopen = () => { back = Boolean(resume); if (current === socket) send(resume ? wire.encodePacket({ type: wire.MSG_C2S_RESUME, resumeToken: resume }) : encodeEnter(enter)); };
    current.onmessage = e => { if (current === socket && !stopped) receive(e.data); };
    current.onclose = e => { if (current === socket) lost(e.code); };
    clearInterval(watchdog); watchdog = setInterval(() => { if (now() - last > (ready ? 8000 : 5000)) { socket = null; try { current.close(); } catch { /* already gone */ } lost(0); } }, 1000);
  }
  connect();
  const packet = p => { try { return ready && send(wire.encodePacket(p)); } catch { return false; } };
  return {
    status, telemetry: line.telemetry, voiceMode, path, iceUrl: url + "/v1/fps/ice", send: data => ready && send(data),
    get rotation(){return rotation;},
    nextMatch:(next,now)=>ready && send(rotationPacket(next,now)),
    get welcome() { return welcome; }, get ready() { return ready; }, get buffered() { return socket?.bufferedAmount ?? 0; },
    /** Name, look or loadout for the next life. */
    update(next) { Object.assign(enter, next); changed ||= !ready; return ready && send(encodeEnter(enter)); },
    subscribeComms(listener) { listeners.add(listener); if (ready) listener.onWelcome?.(welcome); return () => listeners.delete(listener); },
    sendChat(text, channel = wire.CHAT.ALL) { text = wire.cleanChat(text); return Boolean(text) && packet({ type: wire.MSG_C2S_CHAT, channel, text }); },
    setVoiceState: ({ enabled, channel = wire.VOICE.TEAM, speaking = false }) => packet({ type: wire.MSG_C2S_VOICE_STATE, enabled: +enabled, channel, speaking: +speaking }),
    sendVoiceSignal: (targetId, kind, payload, version) => packet({ type: wire.MSG_C2S_VOICE_SIGNAL, targetId, kind, payload, version }),
    muteVoice: (targetId, muted) => packet({ type: wire.MSG_C2S_VOICE_MUTE, targetId, muted: +muted }),
    setTyping(on) { typing = on; }, get typing() { return typing; }, useAbility: () => false,
    close() { if (stopped) return; stopped = true; stop(); try { socket?.close(1000, "Leave match"); } catch { /* already gone */ } state("closed"); },
  };
}
export { C2S_ENTER };
