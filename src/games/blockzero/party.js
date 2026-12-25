// The squad in the lobby, seen from one player: keeps a line to the party of the
// room code while the menu is open, and tells friends about every change of
// operator, gun, name or Ready. It never opens a match; live.js does that.
import { randomId } from "../../online.js";
import { onWake } from "./netlink.js";
import { PARTY_PATH, PARTY_SIZE, cleanLaunch, cleanMember, cleanPlan, partyRoom } from "../../../worker/fps-party.js";

export const partyUrl = (service, room) => service.replace(/^http/, "ws") + PARTY_PATH + "?room=" + encodeURIComponent(room);
/** Waits before each new attempt. A party nobody can reach is given up until the code changes. */
export const RETRIES = [1000, 2000, 4000, 8000, 15000, 15000];
// Refused, or taken over by a newer line of the same page.
const FINAL = new Set([4000, 4002, 4003]);
// Every ping gets an answer. Without one for REPLY the line is dead, however open it looks.
const PING = 30000, SILENT = 75000, REPLY = 7000, DIAL = 12000, LOOK = 5000;
const hidden = () => globalThis.document?.visibilityState === "hidden";

/**
 * url(): the arcade service, or null when this copy has none.
 * self(): { name, look, gun, build, camo } as friends should see it.
 * onChange(squad) gets null alone, or { selfId, hostId, host, ready, plan, count, members }, members being the friends.
 * onLaunch(order) is called when the host has opened the match.
 * onState({ state, attempt, maxAttempts, room }) follows the line itself: "idle", "connecting", "connected",
 * "reconnecting" or "offline" (given up until retry(), a new code or the network coming back).
 */
export function createParty({ url, self, onChange = () => {}, onLaunch = () => {}, onState = () => {}, WebSocketImpl, settle = 600, timers = globalThis, now = Date.now }) {
  const resume = randomId();
  let want = null, socket = null, open = false, room = null, tries = 0, timer = null, beat = null, heard = 0;
  let ready = false, squad = null, sent = null, shared = null;
  // asked: since when the line owes an answer, or 0. refused: this code will not have us.
  let watch = null, asked = 0, looked = 0, settling = false, refused = false, unwake = null;
  // broken: the line failed and no party has been heard since. told: the state last reported.
  let broken = false, told = "idle 0 null";
  const state = () => !want ? "idle" : open ? "connected" : socket || timer ? broken ? "reconnecting" : "connecting" : broken ? "offline" : "idle";
  function announce() {
    const next = state(), key = next + " " + tries + " " + (want?.room ?? null);
    if (key !== told) { told = key; onState({ state: next, attempt: tries, maxAttempts: RETRIES.length, room: want?.room ?? null }); }
  }
  const me = () => ({ ...cleanMember(self()), ready });
  const send = data => { if (open) socket.send(JSON.stringify(data)); };

  function publish(next) { if (next || squad) { squad = next; onChange(squad); } }
  /** Drops the line. The seat is given up at once, so friends never see a statue. */
  function leave() {
    timers.clearTimeout(timer); timers.clearInterval(beat); timers.clearInterval(watch); timer = beat = watch = null; asked = 0; settling = false;
    const old = socket; socket = null; open = false; sent = shared = null; room = null;
    if (old) { old.onopen = old.onmessage = old.onclose = old.onerror = null; try { old.close(1000, "Leave lobby"); } catch { /* Never opened. */ } }
  }
  /** Looks every few seconds whether the line owes an answer. */
  function look() {
    const at = now(), late = at - looked > LOOK * 2; looked = at;
    // A hidden page hears nothing for reasons of its own, and a check this late slept with the device.
    if (!asked || hidden()) return;
    if (late) { asked = at; if (open) ping(); } else if (at - asked > (open ? REPLY : DIAL)) lost();
  }
  function ping() { asked ||= now(); try { socket.send("ping"); } catch { lost(); } }
  /** The network or the player is back. Waiting makes no sense any more, and earlier failures no longer count. */
  function wake() {
    if (!want || settling || refused) return;
    // What a hidden page missed says nothing about the line. The answer to this ping does.
    if (open) { asked = looked = heard = now(); return ping(); }
    // A line that has just been dialled may still open.
    if (socket && now() - asked < 3000) return;
    leave(); tries = 0; connect();
  }
  function connect() { dial(); announce(); }
  function dial() {
    timer = null; settling = false; const service = url(), Socket = WebSocketImpl ?? globalThis.WebSocket;
    if (!want || !service || !Socket) return;
    room = want.room; let line;
    try { line = socket = new Socket(partyUrl(service, room)); } catch { broken = true; return; }
    asked = looked = now(); watch = timers.setInterval(look, LOOK);
    line.onopen = () => {
      if (line !== socket) return;
      asked = 0; open = true; heard = now(); sent = me(); send({ type: "join", resume, ...sent, ...want.plan });
      announce();
      beat = timers.setInterval(() => {
        if (!hidden() && now() - heard > SILENT) return lost();
        ping();
      }, PING);
    };
    line.onmessage = ({ data }) => { if (line === socket) { heard = now(); asked = 0; receive(data); } };
    line.onclose = e => { if (line === socket) lost(e?.code); };
  }
  function lost(code) {
    leave(); publish(null); refused = FINAL.has(code); broken = true;
    if (want && !refused && tries < RETRIES.length) timer = timers.setTimeout(connect, RETRIES[tries++]);
    announce();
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
    tries = 0; broken = false; announce();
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
    get state() { return state(); }, get attempt() { return tries; },
    /** Dials again at once, with a fresh set of attempts. Only for a line that is down. */
    retry() {
      const now = state();
      if (now !== "offline" && now !== "reconnecting") return false;
      leave(); tries = 0; refused = false; broken = true; connect();
      return true;
    },
    /** What the lobby shows now: { room, plan }, or null away from the online menu. Call it as often as you like. */
    sync(next) {
      const code = partyRoom(next?.room);
      if (!code) { want = null; ready = false; broken = false; tries = 0; unwake?.(); unwake = null; leave(); publish(null); announce(); return; }
      const moved = want?.room !== code; want = { room: code, plan: next.plan }; unwake ??= onWake(wake);
      if (moved) {
        leave(); publish(null); tries = 0; refused = false; broken = false; settling = true;
        // A code that is still being typed is somebody else's room.
        timer = timers.setTimeout(connect, settle);
        announce();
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
    close() { want = null; ready = false; broken = false; tries = 0; unwake?.(); unwake = null; leave(); squad = null; announce(); },
  };
}
