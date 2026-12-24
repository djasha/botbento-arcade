import { readRotation, rotationPacket } from "./rules.js";
// The connection to a room: join, resume after a drop, ping, chat and voice
// packets. It knows nothing about the match; netmatch.js does.
import { C2S_ENTER, S2C_FRAME, decodeFrame, encodeEnter } from "./netcode.js";

/** Closing codes after which trying again cannot help. */
const FINAL = new Set([4000, 4002, 4003, 4008]);

/**
 * wire: the packet codec of worker/fps-protocol.js.
 * enter: { name, team, look, loadout } as the room should know this player.
 * Returns the client that createFpsComms() also accepts.
 */
export function createLink({ wire, url, access, map, mode, room, enter, voiceMode, onWelcome = () => {}, onFrame = () => {}, onStatus = () => {}, WebSocketImpl = globalThis.WebSocket, now = () => performance.now() }) {
  const path = "/v1/fps/" + map + "/" + mode + "/" + room, status = { state: "connecting", rttMs: 0, retries: 0 }, listeners = new Set();
  let socket = null, resume = "", welcome = null, ready = false, stopped = false, typing = false, last = 0, pinger = 0, retryTimer = 0, watchdog = 0;
  const state = (name, code) => { status.state = name; status.code = code; onStatus(status); notify("onStatus", { ...status }); };
  function notify(name, value) { for (const l of listeners) l[name]?.(value); }
  const send = data => { if (!socket || socket.readyState !== 1) return false; socket.send(data); return true; };
  const ping = () => send(wire.encodePacket({ type: wire.MSG_C2S_PING, timestamp: Math.floor(now()) >>> 0 }));
  function stop() { ready = false; clearInterval(pinger); clearInterval(watchdog); clearTimeout(retryTimer); }

  let rotation=null;
  function receive(data) {
    const next=readRotation(data);
    if (next) { rotation=next; return; }
    const v = new DataView(data); last = now(); if (v.getUint8(0) === S2C_FRAME) { const f = ready && decodeFrame(v); if (f) onFrame(f); return; }
    const m = wire.decodePacket(data); if (!m) return;
    if (m.type === wire.MSG_S2C_WELCOME) { rotation=null; welcome = m; resume = m.resumeToken; ready = true; status.retries = 0; clearInterval(pinger); pinger = setInterval(ping, 2000); onWelcome(m); state("connected"); ping(); notify("onWelcome", m); }
    else if (m.type === wire.MSG_S2C_PONG) { const rtt = (Math.floor(now()) - m.timestamp) >>> 0; if (rtt < 60000) status.rttMs = status.rttMs ? Math.round(status.rttMs * .6 + rtt * .4) : rtt; onStatus(status); }
    else if (m.type === wire.MSG_S2C_CHAT) notify("onChat", m); else if (m.type === wire.MSG_S2C_VOICE_STATE) notify("onVoiceState", m); else if (m.type === wire.MSG_S2C_VOICE_SIGNAL) notify("onVoiceSignal", m);
    else if (m.type === wire.MSG_S2C_EVENT && m.event === wire.EVENTS.ROSTER_UPDATE && welcome) { welcome.roster = m.roster; notify("onRoster", m.roster); }
  }
  function lost(code) {
    stop(); if (stopped) return; if (FINAL.has(code)) { stopped = true; state("rejected", code); return; }
    if (code === 4001) resume = ""; state("reconnecting", code); retryTimer = setTimeout(connect, Math.min(4000, 250 * 2 ** Math.min(status.retries++, 4)));
  }
  function connect() {
    if (stopped) return; let current; try { current = socket = new WebSocketImpl(url.replace(/^http/, "ws") + path,access?["bz1","access."+access]:undefined); } catch { lost(0); return; }
    current.binaryType = "arraybuffer"; last = now();
    current.onopen = () => { if (current === socket) send(resume ? wire.encodePacket({ type: wire.MSG_C2S_RESUME, resumeToken: resume }) : encodeEnter(enter)); };
    current.onmessage = e => { if (current === socket && !stopped) receive(e.data); };
    current.onclose = e => { if (current === socket) lost(e.code); };
    clearInterval(watchdog); watchdog = setInterval(() => { if (now() - last > 8000) { socket = null; try { current.close(); } catch { /* already gone */ } lost(0); } }, 1000);
  }
  connect();
  const packet = p => { try { return ready && send(wire.encodePacket(p)); } catch { return false; } };
  return {
    status, voiceMode, path, iceUrl: url + "/v1/fps/ice", send: data => ready && send(data),
    get rotation(){return rotation;},
    nextMatch:(next,now)=>ready && send(rotationPacket(next,now)),
    get welcome() { return welcome; }, get ready() { return ready; }, get buffered() { return socket?.bufferedAmount ?? 0; },
    /** Name, look or loadout for the next life. */
    update(next) { Object.assign(enter, next); return ready && send(encodeEnter(enter)); },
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
