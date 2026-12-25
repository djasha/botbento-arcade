// A party outlives a game. Each private link names a dedicated Arena object.
// The member proof stays on that device. Never use account ids or game tickets as seats.
import { isPairGame } from "../src/catalog.js";
export const partyPath = "/v1/party";
const makeId = () => crypto.randomUUID().replaceAll("-", "");
const maxSeats = 4, silent = 95000, grace = 90000, loadLimit = 65000, idle = 86400000;
const protocol = /^bb-party-v1,\s*(join\.([a-f0-9]{32})|create\.([a-z]{1,24})),\s*seat\.([a-f0-9]{32})$/;
const fail = (status, text) => new Response(text, {status,headers:{"Cache-Control":"no-store"}});

export async function handleParty(request, env, origin, games) {
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== origin || url.search) return fail(403,"Open in Arcade");
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return fail(426,"WebSocket required");
  const match = protocol.exec(request.headers.get("Sec-WebSocket-Protocol") || "");
  if (!match || (match[3] && !games.has(match[3]))) return fail(400,"Invalid party");
  const [, , invite, create, proof] = match;
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!(await (create ? env.WRITES : env.READS).limit({key})).success) return fail(429,"Try again soon");
  const code = invite || makeId();
  // Neither the public link nor the resume proof travels in a URL or a request log.
  const id = env.ARCADE.idFromName("party:" + code);
  return env.ARCADE.get(id).fetch(new Request("https://arcade.internal" + partyPath, {headers:{
    Upgrade: "websocket", "Sec-WebSocket-Protocol": "bb-party-v1", "X-Party-Link":code,
    "X-Party-Seat":proof, ...(create ? {"X-Party-Game":create} : {}),
  }}));
}

const empty = game => ({game, round:0, phase:"lobby", seats:[], host:0});
function reset(p, game = p.game) {
  p.game = game;
  p.round++;
  p.phase = "lobby";
  delete p.room;
  delete p.deadline;
  for (const s of p.seats) { s.ready = false; s.loaded = false; s.inRound = false; }
}
function selectHost(p) {
  const connected = p.seats.filter(s => !s.away);
  if (!connected.some(s => s.n === p.host)) p.host = connected.find(s => s.inRound)?.n || connected[0]?.n || 0;
}
function advance(p) {
  const team = p.seats.filter(s => s.inRound);
  if (p.phase !== "lobby" && team.length < (isPairGame(p.game) ? 2 : 1)) reset(p);
  else if (p.phase === "loading" && team.every(s => s.loaded && !s.away)) {
    p.phase = "playing";
    delete p.deadline;
  }
}
export function takeSeat(p, proof) {
  let s = p.seats.find(s => s.proof === proof);
  if (!s) {
    if (p.seats.length >= maxSeats) return;
    const n = [1,2,3,4].find(id => !p.seats.some(s => s.n === id));
    s = {n, proof, ready:false, loaded:false, inRound:false};
    p.seats.push(s);
  }
  delete s.away;
  delete p.emptySince;
  selectHost(p);
  advance(p);
  return s.n;
}
export function depart(p, n, now, leave = false) {
  const s = p.seats.find(s => s.n === n);
  if (!s) return;
  if (leave) p.seats = p.seats.filter(x => x !== s);
  else { s.away ??= now; s.ready = false; }
  if (p.phase === "loading" && s.inRound) reset(p);
  selectHost(p);
  advance(p);
  if (!p.host) p.emptySince ??= now;
}
export function apply(p, n, msg, games, now) {
  const s = p.seats.find(s => s.n === n && !s.away);
  if (!s || !msg || msg.round !== p.round) return false;
  if (msg.action === "name" && typeof msg.name === "string" && /^[\p{L}\p{N}_ -]{1,18}$/u.test(msg.name) && msg.name.trim()) {
    s.name = msg.name.trim();
  } else if (msg.action === "select" && p.host === n && games.has(msg.game)) {
    reset(p, msg.game);
  } else if (msg.action === "ready" && p.phase === "lobby" && typeof msg.ready === "boolean") {
    s.ready = msg.ready;
  } else if (msg.action === "launch" && p.host === n && p.phase === "lobby") {
    const here = p.seats.filter(x => !x.away);
    if (here.length < 2 || (here.length > 2 && isPairGame(p.game))) return false;
    if (!here.every(x => x === s || x.ready)) return false;
    p.phase = "loading";
    p.round++;
    p.deadline = now + loadLimit;
    p.room = makeId();
    for (const x of here) { x.ready = true; x.inRound = true; }
  } else if (msg.action === "loaded" && p.phase === "loading" && s.inRound) {
    s.loaded = true;
    advance(p);
  } else if (msg.action === "standby" && p.phase === "playing" && s.inRound) {
    // Races lock their roster at the starting signal. Keep the returning
    // player's seat without replaying the start or ejecting other racers.
    s.inRound = s.ready = s.loaded = false;
    const others = p.seats.filter(x=>x.inRound && !x.away);
    if (!others.length || isPairGame(p.game) || (p.game==="ironveil" && others.length===1)) reset(p);
    else if (p.host === n) p.host = others[0].n;
  } else if (msg.action === "back" && s.inRound) {
    if (p.phase === "loading" || p.host === n) reset(p);
    else { s.inRound = false; s.loaded = false; advance(p); }
  } else return false;
  return true;
}
export function snapshot(p, n) {
  const me = p.seats.find(s => s.n === n);
  return {type:"party", you:n, game:p.game, host:p.host, phase:p.phase, round:p.round,
    seats:p.seats.map(({n,ready,loaded,inRound,away,name}) => ({n,ready,loaded,inRound,online:!away,name})),
    ...(me?.inRound && p.phase === "playing" ? {room:p.room} : {})};
}

// Synchronous SQLite writes serialize concurrent joins, including after hibernation.
// Only transitions are written. A heartbeat refreshes the socket attachment alone.
export class ArcadeParty {
  constructor(ctx, games, now = Date.now) {
    this.ctx = ctx;
    this.games = games;
    this.now = now;
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS party (id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
    const [row] = sql.exec("SELECT data FROM party WHERE id=1");
    this.p = row && JSON.parse(row.data);
  }
  sockets() { return this.ctx.getWebSockets("party").filter(s => s.readyState === 1); }
  watch() {
    if (!this.p) return;
    const p = this.p, now = this.now();
    const wake = [p.deadline, ...p.seats.filter(s => s.away).map(s => s.away + grace)];
    if (p.emptySince) wake.push(p.emptySince + idle);
    else wake.push(now + 30000);
    this.ctx.storage.setAlarm(Math.max(now + 1000, Math.min(...wake.filter(Boolean))));
  }
  save() {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO party VALUES (1, ?)", JSON.stringify(this.p));
    for (const socket of this.sockets()) {
      const {n} = socket.deserializeAttachment() || {};
      if (n) try { socket.send(JSON.stringify(snapshot(this.p,n))); } catch { /* close handles departure */ }
    }
    this.watch();
  }
  sweep() {
    const p = this.p, now = this.now();
    if (!p) return;
    if (p.emptySince && now >= p.emptySince + idle) {
      this.ctx.storage.sql.exec("DELETE FROM party");
      this.p = null;
      return;
    }
    let dirty = false;
    const current = new Set();
    for (const socket of this.sockets()) {
      const {n, at} = socket.deserializeAttachment() || {};
      if (!n) continue;
      if (now - at < silent) current.add(n);
      else this.drop(socket, 4008, "Reconnect");
    }
    for (const s of p.seats) {
      if (!s.away && !current.has(s.n)) { depart(p,s.n,now); dirty = true; }
      if (s.away && now >= s.away + grace) { depart(p,s.n,now,true); dirty = true; }
    }
    if (p.deadline && p.deadline <= now) { reset(p); dirty = true; }
    if (dirty) this.save();
    else this.watch();
  }
  drop(socket, code, reason) {
    socket.serializeAttachment(null);
    if (socket.readyState === 1) try { socket.send(JSON.stringify({type:"ended",code})); } catch {}
    try { socket.close(code,reason); } catch { /* already closed */ }
  }
  fetch(request) {
    const [client, server] = Object.values(new WebSocketPair());
    const result = () => new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":"bb-party-v1"}});
    this.sweep();
    const create = request.headers.get("X-Party-Game");
    if (!this.p && this.games.has(create)) this.p = empty(create);
    const now = this.now();
    const n = this.p && takeSeat(this.p, request.headers.get("X-Party-Seat"));
    if (!n) {
      server.accept();
      const code = this.p ? 4003 : 4004;
      server.send(JSON.stringify({type:"ended",code}));
      server.close(code, this.p ? "Full" : "Expired");
      return result();
    }
    for (const prior of this.sockets()) {
      if (prior.deserializeAttachment()?.n === n) this.drop(prior,4009,"Rejoined");
    }
    this.ctx.acceptWebSocket(server, ["party"]);
    server.serializeAttachment({n, at:now, burst:0});
    server.send(JSON.stringify({type:"welcome",code:request.headers.get("X-Party-Link")}));
    this.save();
    return result();
  }
  receive(socket, raw) {
    const a = socket.deserializeAttachment(), now = this.now();
    if (!a || !this.p) return;
    const burst = Math.max(0, a.burst - (now - a.at) / 250) + 1;
    if (typeof raw !== "string" || raw.length > 240 || burst > 16) return this.closed(socket,4008);
    socket.serializeAttachment({...a, at:now, burst});
    if (raw === "ping") { socket.send("pong"); return; }
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg?.action === "leave") return this.closed(socket,1000,true);
    if (this.p.deadline && this.p.deadline <= now) { reset(this.p); this.save(); return; }
    if (apply(this.p,a.n,msg,this.games,now)) this.save();
    else socket.send(JSON.stringify(snapshot(this.p,a.n)));
  }
  closed(socket,code = 1001,leave = false) {
    const a = socket.deserializeAttachment();
    if (!a || !this.p) return;
    this.drop(socket, code === 1000 || code === 4008 ? code : 1001, "Left");
    depart(this.p,a.n,this.now(),leave);
    this.save();
  }
}
