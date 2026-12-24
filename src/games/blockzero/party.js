// The squad in the lobby, seen from one player: keeps a line to the party of the
// room code while the menu is open, and tells friends about every change of
// operator, gun, name or Ready. It never opens a match; live.js does that.
import { randomId } from "../../online.js";
import { PARTY_PATH, PARTY_SIZE, cleanLaunch, cleanMember, cleanPlan, partyRoom } from "../../../worker/fps-party.js";

export const partyUrl = (service, room) => service.replace(/^http/, "ws") + PARTY_PATH + "?room=" + encodeURIComponent(room);
/** Waits before each new attempt. A party nobody can reach is given up until the code changes. */
export const RETRIES = [1000, 2000, 4000, 8000, 15000, 15000];
// Refused, or taken over by a newer line of the same page.
const FINAL = new Set([4000, 4002, 4003]);
const PING = 30000, SILENT = 75000;

/**
 * url(): the arcade service, or null when this copy has none.
 * self(): { name, look, gun, build, camo } as friends should see it.
 * onChange(squad) gets null alone, or { selfId, hostId, host, ready, plan, count, members }, members being the friends.
 * onLaunch(order) is called when the host has opened the match.
 */
export function createParty({ url, self, onChange = () => {}, onLaunch = () => {}, WebSocketImpl, settle = 600, timers = globalThis, now = Date.now }) {
  const resume = randomId();
  let want = null, socket = null, open = false, room = null, tries = 0, timer = null, beat = null, heard = 0;
  let ready = false, squad = null, sent = null, shared = null;
  const me = () => ({ ...cleanMember(self()), ready });
  const send = data => { if (open) socket.send(JSON.stringify(data)); };

  function publish(next) { if (next || squad) { squad = next; onChange(squad); } }
  /** Drops the line. The seat is given up at once, so friends never see a statue. */
  function leave() {
    timers.clearTimeout(timer); timers.clearInterval(beat); timer = beat = null;
    const old = socket; socket = null; open = false; sent = shared = null; room = null;
    if (old) { old.onopen = old.onmessage = old.onclose = old.onerror = null; try { old.close(1000, "Leave lobby"); } catch { /* Never opened. */ } }
  }
  function connect() {
    timer = null; const service = url(), Socket = WebSocketImpl ?? globalThis.WebSocket;
    if (!want || !service || !Socket) return;
    room = want.room; let line;
    try { line = socket = new Socket(partyUrl(service, room)); } catch { return; }
    line.onopen = () => {
      if (line !== socket) return;
      open = true; heard = now(); sent = me(); send({ type: "join", resume, ...sent, ...want.plan });
      beat = timers.setInterval(() => {
        if (now() - heard > SILENT) return lost();
        try { line.send("ping"); } catch { lost(); }
      }, PING);
    };
    line.onmessage = ({ data }) => { if (line === socket) { heard = now(); receive(data); } };
    line.onclose = e => { if (line === socket) lost(e?.code); };
  }
  function lost(code) {
    leave(); publish(null);
    if (!want || FINAL.has(code) || tries >= RETRIES.length) return;
    timer = timers.setTimeout(connect, RETRIES[tries++]);
  }
  function receive(text) {
    if (typeof text !== "string" || text === "pong") return;
    let data; try { data = JSON.parse(text); } catch { return; }
    if (data?.type === "launch") {
      const target = partyRoom(data.room);
      if (target && squad && data.by === squad.hostId && !squad.host) onLaunch({ room: target, ...cleanLaunch(data, shared) });
      return;
    }
    if (data?.type !== "party" || !Array.isArray(data.members)) return;
    tries = 0;
    const members = data.members.filter(m => Number.isInteger(m?.id) && m.id !== data.selfId).slice(0, PARTY_SIZE - 1)
      .map(m => ({ id: m.id, ...cleanMember(m), host: m.id === data.hostId }));
    shared = cleanPlan(data.plan);
    publish({ selfId: data.selfId, hostId: data.hostId, host: data.selfId === data.hostId, ready, plan: shared, count: members.length + 1, members });
    share();
  }
  /** Tells friends what changed about the player since the last message. */
  function update() {
    if (!open) return;
    const next = me(), patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(sent[k])));
    // A build only means something next to its gun.
    if (patch.gun) patch.build = next.build;
    if (Object.keys(patch).length) { sent = next; send({ type: "update", ...patch }); }
  }
  /** The host's arena, mode and bots, whenever they differ from what friends were shown. */
  function share() {
    if (!squad?.host || !want?.plan) return;
    const plan = cleanPlan(want.plan, shared);
    if (JSON.stringify(plan) !== JSON.stringify(shared)) { shared = plan; send({ type: "plan", team: 0, ...plan }); }
  }
  return {
    get squad() { return squad; }, get ready() { return ready; }, get connected() { return open; }, get room() { return room; },
    /** What the lobby shows now: { room, plan }, or null away from the online menu. Call it as often as you like. */
    sync(next) {
      const code = partyRoom(next?.room);
      if (!code) { want = null; ready = false; leave(); publish(null); return; }
      const moved = want?.room !== code; want = { room: code, plan: next.plan };
      if (moved) {
        leave(); publish(null); tries = 0;
        // A code that is still being typed is somebody else's room.
        timer = timers.setTimeout(connect, settle);
      } else { update(); share(); }
    },
    update,
    setReady(value) {
      if (ready === Boolean(value) || !squad) return;
      ready = Boolean(value); update(); publish({ ...squad, ready });
    },
    /** Whether this player opens the match for the lobby of this code. */
    leads: code => Boolean(squad?.host && room === code),
    /** Brings the friends along. Only the host is listened to. */
    launch(order) { if (squad?.host) send({ type: "launch", room, ...cleanLaunch(order, shared) }); },
    close() { want = null; ready = false; leave(); squad = null; },
  };
}
