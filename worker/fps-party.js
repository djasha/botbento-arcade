// The squad in a Block Zero lobby: friends with the same room code see each
// other's operator, gun and Ready light before the match. It lives in the FPS
// namespace under its own object name, so a deployment needs no new binding.
// Sockets hibernate. Everything the party knows is kept on them. While friends
// stand together, an alarm looks for lines that died without a goodbye.
import { FPS_MAPS, FPS_MODES, OPERATORS, cleanChat } from "./fps-protocol.js";
import { PRIMARIES, cleanBuild } from "../src/games/blockzero/weapons.js";
import { CAMOS } from "../src/games/blockzero/awards.js";
import { choices, defaultSquad, isBattle } from "../src/games/blockzero/rules.js";

export const PARTY_PATH = "/v1/fps/party", PARTY_SIZE = 4, PARTY_SOCKETS = 8;
const MAX_MESSAGE = 2048, BURST = 40, PER_SECOND = 10;
// Clients ping every 30 s, a hidden tab once a minute.
const SILENT = 100000, UNJOINED = 15000;
const LAST_LOOK = OPERATORS.length - 1;

/** A room code friends can meet under, or null. "quick" is everybody's room, so it is no party. */
export function partyRoom(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{2,64}$/.test(value) && value.toLowerCase() !== "quick" ? value : null;
}
const callsign = value => Array.from(cleanChat(value)).slice(0, 16).join("").trim() || "Operator";
const own = (value, key) => value !== null && typeof value === "object" && Object.hasOwn(value, key);

/** Projects a message onto the fields friends may see. Anything missing or invalid keeps its old value. */
export function cleanMember(data, base = {}) {
  const gun = PRIMARIES.includes(data?.gun) ? data.gun : base.gun ?? "bx14";
  const build = own(data, "build") && typeof data.build === "object" ? data.build : base.build;
  return {
    name: typeof data?.name === "string" ? callsign(data.name) : base.name ?? "Operator",
    look: Number.isFinite(data?.look) ? Math.min(LAST_LOOK, Math.max(0, Math.trunc(data.look))) : base.look ?? 0,
    gun, build: cleanBuild(gun, build),
    camo: CAMOS.some(c => c.id === data?.camo) ? data.camo : base.camo ?? "factory",
    ready: typeof data?.ready === "boolean" ? data.ready : base.ready ?? false,
  };
}
export function cleanPlan(data, base = {}) {
  const mode = FPS_MODES.includes(data?.mode) ? data.mode : base.mode ?? "tdm";
  const size = data?.squadSize;
  const team = data?.team ?? base.team;
  return {
    map: FPS_MAPS.includes(data?.map) ? data.map : base.map ?? "testsite", mode,
    ...(!isBattle(mode) && mode !== "ffa" && (team === 1 || team === 2) && { team }),
    difficulty: choices.difficulty.includes(data?.difficulty) ? data.difficulty : base.difficulty ?? "standard",
    squadSize: Number.isInteger(size) && size >= 1 && size <= 4 ? size : mode === base.mode ? base.squadSize : defaultSquad(mode),
  };
}

// Balance is resolved once, for the host. The assigned side (or BR squad)
// travels only with this launch, without changing the next lobby's defaults.
export function cleanLaunch(data, base) {
  const plan = cleanPlan(data, base);
  if (isBattle(plan.mode)) {
    if (plan.squadSize > 1 && Number.isInteger(data.squad) && data.squad > 0 && data.squad <= Math.ceil(100 / plan.squadSize))
      plan.squad = data.squad;
  } else if (plan.mode !== "ffa") plan.team ??= 1;
  return plan;
}

/** The public side: checks the page, the code and the rate, then hands the socket to the party's own object. */
export async function handleFpsParty(request, env, trusted) {
  const url = new URL(request.url);
  if (!trusted?.has(request.headers.get("Origin"))) return new Response("Play from the arcade", { status: 403 });
  const room = partyRoom(url.searchParams.get("room"));
  if (!room) return new Response("Invalid room", { status: 400 });
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return new Response("WebSocket required", { status: 426 });
  // Joining a lobby must not use up the attempts for joining the match.
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!(await env.READS.limit({ key })).success) return new Response("Slow down", { status: 429 });
  // A fresh request: no cookie, authorization or address of the player travels on.
  const target = new URL(PARTY_PATH, url.origin);
  target.searchParams.set("room", room);
  return env.FPS.get(env.FPS.idFromName("party:" + room)).fetch(new Request(target, { headers: { Upgrade: "websocket" } }));
}

export class FpsParty {
  /** ctx is the Durable Object state, which holds the sockets. */
  constructor(ctx, now = Date.now) {
    this.ctx = ctx; this.now = now; this.pace = new WeakMap();
    // Answered by the runtime, without waking the object.
    if (typeof WebSocketRequestResponsePair !== "undefined") ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair("ping", "pong"));
  }
  fetch(request) {
    const room = partyRoom(new URL(request.url).searchParams.get("room"));
    if (!room) return new Response("Invalid room", { status: 400 });
    const [client, server] = Object.values(new WebSocketPair());
    if (this.prune()) this.roster();
    if (this.sockets().length >= PARTY_SOCKETS) { server.accept(); server.close(4003, "Full"); }
    else {
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ room, at: this.now() });
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  sockets(except) { return this.ctx.getWebSockets().filter(s => s !== except && s.readyState === 1); }
  /** Whoever has joined, in order of arrival. The first one is the host. */
  people(except) {
    return this.sockets(except).map(socket => ({ socket, ...socket.deserializeAttachment() })).filter(p => p.id).sort((a, b) => a.id - b.id);
  }
  save({ socket, ...state }) { socket.serializeAttachment(state); }

  receive(socket, text) {
    const now = this.now(), pace = this.pace.get(socket) ?? { credit: BURST, at: now };
    pace.credit = Math.min(BURST, pace.credit + (now - pace.at) / 1000 * PER_SECOND) - 1; pace.at = now; this.pace.set(socket, pace);
    if (pace.credit < 0) return this.drop(socket, 4008, "Rate limit");
    if (text === "ping") {
      if (this.prune(socket)) this.roster();
      return this.send(socket, "pong");
    }
    let data = null;
    if (typeof text === "string" && text.length <= MAX_MESSAGE) try { data = JSON.parse(text); } catch { /* Answered below. */ }
    if (!data || typeof data !== "object" || Array.isArray(data)) return this.drop(socket, 4000, "Invalid message");
    if (this.prune(socket)) this.roster();
    const state = { socket, ...socket.deserializeAttachment() };
    if (data.type === "join") return this.join(state, data);
    if (!state.id) return;
    if (data.type === "update") {
      this.save({ ...state, me: cleanMember(data, state.me) });
      return this.roster();
    }
    const people = this.people();
    if (people[0]?.id !== state.id) return;
    if (data.type === "plan") {
      const plan = cleanPlan(data, state.plan);
      if (JSON.stringify(plan) === JSON.stringify(state.plan)) return;
      // Everybody carries the plan, so it outlasts the host.
      for (const p of people) this.save({ ...p, plan });
      this.roster();
    } else if (data.type === "launch") {
      const order = JSON.stringify({ type: "launch", room: partyRoom(data.room) ?? state.room, ...cleanLaunch(data, state.plan), by: state.id });
      for (const p of people.slice(1, PARTY_SIZE)) this.send(p.socket, order);
    }
  }
  join(state, data) {
    const people = this.people();
    // Back after a dropped line: take over the old place instead of standing next to it.
    const resume = typeof data.resume === "string" && /^[a-f0-9]{32}$/.test(data.resume) ? data.resume : undefined;
    const old = resume && people.find(p => p.resume === resume && p.socket !== state.socket);
    const id = state.id ?? old?.id ?? 1 + Math.max(0, ...people.map(p => p.id));
    const plan = people[0]?.plan ?? cleanPlan(data);
    if (old) {
      // Forget the old seat first, so its closing changes nothing.
      old.socket.serializeAttachment({ room: old.room, at: 0 });
      try { old.socket.close(4002, "Session moved"); } catch {}
    }
    this.save({ socket: state.socket, room: state.room, at: this.now(), id, resume, plan, me: cleanMember(data, state.me) });
    this.roster(); this.watch();
  }
  roster(except) {
    const people = this.people(except); if (!people.length) return;
    const [{ id: hostId, room, plan }] = people;
    const members = people.slice(0, PARTY_SIZE).map(({ id, me }) => ({ id, ...me, host: id === hostId }));
    for (const { id, socket } of people) this.send(socket, JSON.stringify({ type: "party", selfId: id, room, hostId, plan, members }));
  }
  send(socket, text) { try { socket.send(text); } catch { /* Its close event follows. */ } }
  /** When a line counts as dead unless something is heard from it. */
  due(socket) {
    const { id, at = 0 } = socket.deserializeAttachment() ?? {};
    const pinged = Number(this.ctx.getWebSocketAutoResponseTimestamp?.(socket) ?? 0);
    return Math.max(at, pinged, this.pace.get(socket)?.at ?? 0) + (id ? SILENT : UNJOINED);
  }
  /** Closes lines that went dead without a goodbye. Returns whether a friend was among them: a dead line may never report its own end. */
  prune(except) {
    const now = this.now(); let gone = false;
    for (const socket of this.sockets(except)) if (now > this.due(socket)) {
      gone ||= Boolean(socket.deserializeAttachment()?.id);
      try { socket.close(4009, "Heartbeat timeout"); } catch {}
    }
    return gone;
  }
  /** The runtime answers pings alone, so nothing else would notice a friend who froze. Somebody alone has nobody to miss. */
  watch() {
    const lines = this.sockets(); if (lines.length < 2) return;
    try { this.ctx.storage?.setAlarm?.(Math.max(this.now() + 5000, Math.min(...lines.map(s => this.due(s))) + 1000))?.catch?.(() => {}); } catch { /* The next message prunes too. */ }
  }
  sweep() { if (this.prune()) this.roster(); this.watch(); }
  drop(socket, code, reason) { try { socket.close(code, reason); } catch {} this.roster(socket); }
  /** Someone left. The rest see it at once, and the next in line becomes the host. */
  closed(socket, code = 1000) {
    try { socket.close(code === 1000 ? 1000 : 1001); } catch { /* Already closed. */ }
    if (socket.deserializeAttachment()?.id) this.roster(socket);
  }
}
