import { isBattle, BREAK_SECONDS, cleanRules } from "../src/games/blockzero/rules.js";
// A Block Zero room. It runs the game's own match simulation, so people online
// get the same guns, movement, bots, streaks and spawns as in a match against
// bots. Players send commands; the room carries them out and sends frames.
// Sessions, chat, voice and the directory come from FpsRoom.
import { managedRoom } from "./fps-directory.js";
import { FpsRoom } from "./fps-room.js";
import { FpsParty, PARTY_PATH, PARTY_SIZE } from "./fps-party.js";
import * as wire from "./fps-protocol.js";
import { extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { mapWorld, registerMap, hasMap } from "../src/games/blockzero/maps/registry.js";
import { createMatch, MODES, TICK } from "../src/games/blockzero/sim.js";
import { squadOf } from "../src/games/blockzero/battle.js";
import { cleanLoadout } from "../src/games/blockzero/weapons.js";
import { BIT, C2S_COMMANDS, C2S_ENTER, STRIDE, decodeCommands, decodeJson, encodeEntities, encodeFires, encodeFrame, lean, writeState } from "../src/games/blockzero/netcode.js";

for (const [id, manifest] of Object.entries(extraMaps)) if (!hasMap(id)) registerMap({ id, manifest });

// The match runs at 120 Hz; the room wakes 60 times a second and sends a frame each time.
const HZ = Math.round(1 / TICK), FPS = HZ / STRIDE, IDLE = 900000, HISTORY = 48, REWIND = HZ * .4, SPARE = HZ / 2, LOOKS = wire.OPERATORS.length;
const REST = { moveX: 0, moveZ: 0, buttons: 0, slot: -1, streak: -1 };
// Clients work these out themselves; sending them would only cost bandwidth.
const LOCAL = new Set(["step", "clink", "dry", "slideEnd"]), PRIVATE = new Set(["score", "streak"]);
const token = () => crypto.randomUUID().replaceAll("-", "");
const nameOf = text => Array.from(wire.cleanChat(text)).slice(0, 16).join("").trim() || "Operator";

/** Rounds a new life to what the wire carries: both sides start out identical. */
const settle = p => { for (const k of ["x", "y", "z", "yaw"]) p[k] = Math.fround(p[k]); };

export class LiveRoom extends FpsRoom {
  constructor(options, env) { super(options, env); if (env) this.ctx = options; }
  // A lobby party is an object of its own in the same namespace. It never runs a match.
  get party() { return this.staging ??= new FpsParty(this.ctx); }
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === PARTY_PATH) return this.party.fetch(request);
    // FpsRoom.fetch accepts the socket synchronously. Keep this preference
    // on that client only, even when several HELLOs arrive out of order.
    this.arrival = url.searchParams;
    try { return super.fetch(request); } finally { this.arrival = null; }
  }
  connect(socket, options) {
    super.connect(socket, options);
    if (!this.br || !this.arrival) return;
    const c = this.clients.get(socket);
    const squad = Number(this.arrival.get("squad")), size = Number(this.arrival.get("partySize"));
    if (Number.isInteger(squad) && squad > 0 && squad <= this.maxPlayers) c.squad = squad;
    if (Number.isInteger(size) && size >= 2 && size <= PARTY_SIZE) c.partySize = size;
  }
  webSocketMessage(socket, message) { this.party.receive(socket, message); }
  webSocketClose(socket, code) { this.party.closed(socket, code); }
  webSocketError(socket) { this.party.closed(socket, 1011); }
  // Only a party ever sets one.
  alarm() { this.party.sweep(); }

  configure({ map = "testsite", mode = "tdm", room = "quick", targetPlayers, maxPlayers, squadSize, botFill = true, voiceMode, rules, visibility, random = Math.random, now = Date.now } = {}) {
    if (isBattle(mode) || managedRoom.test(room) || !MODES[mode] || typeof map !== "string" && !hasMap(map?.id)) { this.world = null; this.rate = 0; return super.configure({ map, mode, room, targetPlayers, maxPlayers, squadSize, botFill, voiceMode, rules, visibility, random, now }); }
    this.rules=cleanRules(rules)??{}; this.difficulty=this.rules.difficulty??"standard"; botFill=botFill && this.difficulty!=="off"; this.rotation=null; this.swapSides=false;
    this.world = mapWorld(typeof map === "string" ? map : map.id);
    Object.assign(this, { rate: FPS, map: { id: this.world.id }, layout: { id: this.world.id }, mode, room, random, now, botFill, voiceMode, br: false, solo: !MODES[mode].teams, covers: [], smokes: [], frags: [], voiceVersion: 0, ended: false, idleSince: null, serverTick: 0, round: 0 });
    this.seats = Math.min(24, Math.max(2, Math.trunc(targetPlayers ?? maxPlayers ?? MODES[mode].size))); this.maxPlayers = this.seats; this.targetPlayers = this.seats;
    this.baseSeats=this.seats; this.limit=Math.min(24,maxPlayers??24);
    this.players.length = 0; this.sessions.clear(); this.begin();
  }

  // Rounds ---------------------------------------------------------------------
  /** A fresh match with the same people in the same places. */
  rotate() {
    if (!this.world) return super.rotate();
    const {map,mode,swap,difficulty}=this.rotation, before=this.voicePermissions();
    this.world=mapWorld(map); this.map=this.layout={id:map};
    this.mode=mode; this.solo=!MODES[mode].teams;
    this.difficulty=difficulty; this.botFill=difficulty!=="off";
    if (swap) this.swapSides=!this.swapSides;
    this.begin();
    this.resumeSquad(before);
  }
  begin() {
    // Build the match first: if that fails, everybody still has a place.
    const match = createMatch({ world: this.world, mode: this.mode, rules:{...this.rules,difficulty:this.difficulty}, swapSides:this.swapSides, seed: Math.floor(this.random() * 2 ** 31), capacity: this.seats, first: 1, player: { bot: true } });
    const seats = this.players.splice(0), people = seats.filter(s => !s.isBot);
    // A newcomer to an empty room may start this round in the middle of a break. That break is over.
    this.match = match; this.rotation = null;
    match.rewind = p => this.rewind(p); this.round++; this.over = 0; this.frame = 0;
    for (const p of match.list) {
      const old = people.find(s => s.id === p.id), seat = old ?? { id: p.id, isBot: true, input: {}, look: wire.botLook(p.id) };
      Object.assign(seat, { p, benched:false, team: this.solo ? 0 : p.team + 1, life: 1, sent: null, board: "", trail: new Float32Array(HISTORY * 6), queue: [], ack: 0, credit: SPARE, stall: 0, low: 0, known: 0, since: 0 });
      this.players.push(seat); if (old) { this.seatIn(seat); if (old.away) match.control(p, false); } else { seat.name = p.name; if (!this.botFill) this.bench(seat, true); }
    }
    this.balanceBots();
    match.drain(); for (const p of match.list) settle(p); this.trail();
  }
  balanceBots() {
    let remaining=this.botFill?this.rules.botCount??"auto":0;
    if (remaining==="auto") return;
    for (const seat of this.players) if (seat.isBot) {
      const out=remaining--<=0;
      if (!!seat.benched===out) continue;
      this.bench(seat,out); seat.sent=null;
      if (!out) this.match.spawn(seat.p);
    }
  }
  seatIn(seat) {
    const { match } = this, p = seat.p; match.control(p, true); Object.assign(p, { name: seat.name, kills: 0, deaths: 0, assists: 0, heads: 0, streak: 0, best: 0, score: 0, shots: 0, hits: 0, rival: -1, banked: [0, 0, 0], waiting: false, nextLoadout: null, shield: 0 });
    match.arm(p, seat.loadout); match.spawn(p); seat.queue.length = 0; seat.stall = 0;
  }
  /** Without bots an empty place stays off the field. */
  bench(seat, out) { seat.benched = out; seat.p.waiting = out; if (out) { seat.p.alive = false; seat.p.hp = 0; } }
  release(seat) {
    this.sessions.delete(seat.token); const { p } = seat; Object.assign(seat, { isBot: true, away: false, socket: null, token: null, name: "Bento-" + p.id });
    this.match.control(p, false); p.name = seat.name; p.kills = p.deaths = p.assists = p.score = p.streak = 0; if (!this.botFill) this.bench(seat, true); seat.sent = null;
  }

  // People ----------------------------------------------------------------------
  /** The smaller side, unless someone asks for a side that still has room. */
  pick(team) {
    if (this.solo) return this.players.find(s => s.isBot);
    const free = [], count = [0, 0, 0];
    for (const seat of this.players) {
      if (!seat.isBot) count[seat.team]++;
      else if (seat.team === team) return seat;
      else free[seat.team] ??= seat;
    }
    return free[count[1] <= count[2] ? 1 : 2] ?? free[1] ?? free[2];
  }
  /** FpsRoom derives squad membership from the seat number. Prefer a group
   * large enough for a host, then target that exact squad for followers. */
  seatDrop({squad, partySize}) {
    const open = new Map();
    const seats = new Map(this.players.map(p => [p.id,p]));
    for (let id = 1; id <= this.maxPlayers; id++) {
      const p = seats.get(id);
      if (p ? !p.isBot || p.hp <= 0 : this.botFill) continue;
      const team = squadOf(id - 1, this.squadSize);
      if (!open.has(team)) open.set(team, []);
      open.get(team).push(id);
    }
    let group = open.get(squad);
    if (!group && partySize) {
      for (const seats of open.values()) {
        if (!group || seats.length > group.length) group = seats;
        if (group.length >= partySize) break;
      }
    }
    if (!group) return;
    const first = seats.get(group[0]);
    if (!first) return group[0];
    // The base room replaces the first live bot. Keep all other seats in order.
    this.players.splice(this.players.indexOf(first), 1);
    this.players.unshift(first);
  }
  nextId() { return this.vacancy ?? super.nextId(); }
  join(c, data) {
    if (!this.world) {
      if (!this.br || this.solo || data.spectate || data.type !== wire.MSG_C2S_HELLO || !(c.squad || c.partySize) || this.dropClosed())
        return super.join(c, data);
      this.vacancy = this.seatDrop(c);
      try { return super.join(c, data); } finally { this.vacancy = undefined; }
    }
    let seat = null;
    const held = data.type === C2S_ENTER && !data.spectate && this.held(c);
    if (held) data = { type: wire.MSG_C2S_RESUME, resumeToken: held.token };
    if (data.type === wire.MSG_C2S_RESUME) {
      // The socket can open before grace ends and send RESUME after it, between sweeps.
      seat = this.sessions.get(data.resumeToken);
      if (!seat || (!seat.socket && seat.until <= this.now())) return this.disconnect(c.socket, 4001, "Session expired");
      if (seat.socket) this.disconnect(seat.socket, 4002, "Session moved"); this.sessions.delete(seat.token);
      if (seat.away) { this.match.control(seat.p, true); seat.away = false; } seat.queue.length = 0; seat.ack = 0;
    } else if (!data.spectate) {
      if (!this.players.some(s => !s.isBot)) {
        const setup=cleanRules(data.rules);
        if (data.rules && setup) {
          this.rules=setup;
          this.difficulty=setup.difficulty??"standard"; this.botFill=this.difficulty!=="off";
          this.seats=this.maxPlayers=Math.min(this.limit,Math.max(this.baseSeats,Number(setup.botCount)+1||0));
        }
        this.begin();
      }
      seat = this.pick(data.team); if (!seat) return this.disconnect(c.socket, 4003, "Full");
      Object.assign(seat, { isBot: false, away: false, name: this.unique(nameOf(this.displayName(c,nameOf(data.name)))), look: Math.min(LOOKS - 1, Math.max(0, data.look | 0)), loadout: cleanLoadout(data.loadout), ack: 0, chatTimes: [] });
      this.bench(seat, false); this.seatIn(seat); this.balanceBots();
    } else if ([...this.clients.values()].filter(q => q.joined && !q.player).length >= 16) return this.disconnect(c.socket, 4003, "Spectators full");
    if (!this.admit(c,seat,data.type===wire.MSG_C2S_RESUME)) return;
    if (seat) { seat.socket = c.socket; seat.token = token(); this.sessions.set(seat.token, seat); seat.known = 0; c.player = seat; }
    c.voiceId = seat?.id ?? wire.MAX_PLAYERS + 1; if (!seat) while (this.peer(c.voiceId)) c.voiceId++;
    c.joined = true; this.welcome(c); this.roster(); this.heartbeat(); if(this.rotation) this.announceNext();
  }
  unique(name) { let out = name, n = 2; while (this.players.some(s => !s.isBot && s.name === out)) out = name.slice(0, 13) + " " + n++; return out; }
  welcome(c) {
    if (!this.world) return super.welcome(c);
    const seat = c.player; this.names = this.players.filter(s => !s.benched).map(({ id, name }) => ({ id, name })); c.full = true; if (seat) seat.known = 0;
    this.send(c, wire.encodePacket({ type: wire.MSG_S2C_WELCOME, playerId: seat?.id ?? 0, team: seat?.team ?? 0, serverTick: this.match.tick, mapId: this.world.id, mode: this.mode, roomCode: this.room, resumeToken: seat?.token, roster: this.names }));
  }
  disconnect(socket, code, reason, leave) {
    const seat = this.world && this.clients.get(socket)?.player; super.disconnect(socket, code, reason, leave);
    // A bot plays on for whoever dropped out, until they are back.
    if (seat && seat.away && !seat.isBot && !seat.socket) { this.match.control(seat.p, false); if (this.clients.size) this.expire(); }
  }
  expire() {
    if (!this.world) return super.expire();
    const now = this.now(); let changed = false;
    for (const seat of this.sessions.values()) if (!seat.socket && seat.until <= now) { this.release(seat); changed = true; }
    if (changed) { this.balanceBots(); this.roster(); this.heartbeat(); }
    if (this.idleSince != null && now - this.idleSince >= IDLE) { for (const seat of this.players) if (!seat.isBot) this.release(seat); this.ended = true; }
  }

  // Input -----------------------------------------------------------------------
  receive(socket, data) {
    const c = this.clients.get(socket); if (!c) return; if (!this.world || typeof data === "string" || !data?.byteLength || data.byteLength > wire.MAX_FRAME) return super.receive(socket, data);
    const v = data instanceof ArrayBuffer ? new DataView(data) : new DataView(data.buffer, data.byteOffset, data.byteLength), type = v.getUint8(0);
    if (type !== C2S_COMMANDS && type !== C2S_ENTER) { if (type === wire.MSG_C2S_HELLO || type === wire.MSG_C2S_INPUT || type === wire.MSG_C2S_SHOT || type === wire.MSG_C2S_LOADOUT || type === wire.MSG_C2S_ABILITY) return this.disconnect(socket, 4000, "Reload the page to update the game"); return super.receive(socket, data); }
    // As in FpsRoom: up to eight silent seconds pay for the burst that ends a stall. The average stays the same.
    const now = this.now(), earned = Math.min(8000, now - c.stamp) * .15;
    c.credit = Math.max(earned, c.credit > 200 ? c.credit : Math.min(200, c.credit + earned)) - 1; c.stamp = now; if (c.credit < 0) return this.disconnect(socket, 4008, "Rate limit");
    c.last = now; const seat = c.player;
    if (type === C2S_ENTER) {
      const info = decodeJson(v); if (!info) return this.disconnect(socket, 4000, "Invalid packet");
      if (!c.joined) return this.join(c, { ...info, type: C2S_ENTER, team: info.team === 1 || info.team === 2 ? info.team : 0 });
      if (!seat) return; seat.loadout = cleanLoadout(info.loadout); this.match.equip(seat.p,seat.loadout); if (wire.validOperator(info.look) && info.look !== seat.look) { seat.look = info.look; seat.sent = null; } return;
    }
    const batch = decodeCommands(v); if (!batch || !c.joined) return this.disconnect(socket, 4000, "Invalid packet"); if (!seat) return;
    batch.list.forEach((cmd, i) => { const seq = batch.first + i; if (seq > (seat.queue.at(-1)?.seq ?? seat.ack) && seat.queue.length < HZ * 1.5) seat.queue.push({ seq, cmd, life: batch.life, view: batch.view + i }); });
  }
  /** One tick of someone's commands. Late ones catch up, but never beyond real time. */
  drive(seat) {
    const { queue, p } = seat, { match } = this;
    seat.credit = Math.min(SPARE, seat.credit + 1); seat.low = Math.min(seat.low, queue.length);
    let runs = 1; if (++seat.since >= HZ) { if (seat.low > 1) seat.extra = seat.low - 1; seat.low = queue.length; seat.since = 0; } if (seat.extra > 0 && queue.length > 1 || queue.length > HZ / 3) { seat.extra = Math.max(0, (seat.extra ?? 0) - 1); runs = 2; }
    if (!queue.length) { if (++seat.stall > HZ / 4 && p.alive) { match.act(p, { ...REST, yaw: p.yaw, pitch: p.pitch }); seat.credit = Math.max(0, seat.credit - 1); } return; }
    for (; runs > 0 && queue.length && seat.credit >= 1; runs--) {
      const next = queue.shift(); seat.ack = next.seq; seat.stall = 0; if (!p.alive || next.life !== seat.life) continue;
      seat.credit--; p.view = next.view; match.act(p, next.cmd);
    }
  }
  /** Puts targets back to where the shooter saw them. Returns the way back. */
  rewind(p) {
    const now = this.frame * STRIDE; if (p.bot || !(p.view > 0)) return null; const at = Math.min(now, Math.max(p.view, now - REWIND)) / STRIDE, i = Math.floor(at), f = at - i, back = [];
    for (const seat of this.players) {
      const e = seat.p, t = seat.trail, a = i % HISTORY * 6, b = (i + (f > 0 ? 1 : 0)) % HISTORY * 6; if (e === p || !e.alive || !this.match.enemies(p, e) || t[a + 5] !== seat.life || t[b + 5] !== seat.life) continue;
      back.push([e, e.x, e.y, e.z, e.yaw, e.height]); e.x = t[a] + (t[b] - t[a]) * f; e.y = t[a + 1] + (t[b + 1] - t[a + 1]) * f; e.z = t[a + 2] + (t[b + 2] - t[a + 2]) * f; e.yaw = t[b + 3]; e.height = t[b + 4];
    }
    p.viewFrame=Math.round(at);
    return () => { p.viewFrame=null; for (const [e, x, y, z, yaw, height] of back) Object.assign(e, { x, y, z, yaw, height }); };
  }
  trail() { const o = this.frame % HISTORY * 6; for (const { p, trail: t, life } of this.players) { t[o] = p.x; t[o + 1] = p.y; t[o + 2] = p.z; t[o + 3] = p.yaw; t[o + 4] = p.height; t[o + 5] = p.alive && !p.ride ? life : 0; } }

  // Output ----------------------------------------------------------------------
  /** Something in a tick failed. It costs that part of the tick; the clock, the break and everybody else go on. */
  fault(error) { if (!this.faulty) console.error("Room tick failed", error); this.faulty = true; }
  tick() {
    if (!this.world) {
      const at = this.serverTick;
      // The same tick again would most likely fail again.
      try { super.tick(); } catch (error) { this.fault(error); if (this.serverTick === at) this.serverTick++; }
      return;
    }
    const { match } = this;
    if (this.frame % FPS === 0) try { this.expire(); const now = this.now(); for (const c of this.clients.values()) if (now - c.last > (c.joined ? 15000 : 5000)) this.disconnect(c.socket, 4009, "Heartbeat timeout"); } catch (error) { this.fault(error); }
    for (let i = 0; i < STRIDE; i++) {
      try { match.step(); } catch (error) { this.fault(error); this.judge(); }
      if (!match.finished) for (const seat of this.players) if (!seat.isBot && !seat.away) try { this.drive(seat); } catch (error) { this.fault(error); seat.queue.length = 0; }
    }
    this.frame++; this.serverTick++;
    try {
      const events = match.drain();
      for (const e of events) if (e.type === "spawn") { const seat = this.players.find(s => s.id === e.id); seat.life = seat.life % 250 + 1; settle(seat.p); }
      match.fleet.record(this.frame); this.trail(); this.publish(events);
    } catch (error) {
      // These events are lost. The next frame tells everybody everything again.
      this.fault(error); for (const c of this.clients.values()) c.full = true;
    }
    if (match.finished) try {
      if (!this.rotation) this.intermission(this.difficulty);
      if (++this.over>=BREAK_SECONDS*FPS) this.rotate();
    } catch (error) {
      // This next match cannot be opened. Offer another one after a new break.
      this.fault(error); this.rotation = null;
    }
    if (this.serverTick % (FPS * 20) === 1) this.heartbeat();
  }
  /** A step that fails never reaches the end of match.step(), where a match is decided. Time still has to run out. */
  judge() {
    const { match } = this; if (match.finished || match.remaining() > 0) return;
    const [a, b] = match.score; match.finished = true; match.winner = this.solo ? match.ranking()[0].team : a === b ? -1 : a > b ? 0 : 1;
    match.events.push({ type: "end", winner: match.winner });
  }
  identity(s) { const { primary, secondary, builds, camos } = s.p.loadout; return { type: "who", id: s.id, name: s.name, team: s.p.team, look: s.look, bot: s.isBot, gone: Boolean(s.benched), loadout: { primary, secondary, builds: { [primary]: builds[primary], [secondary]: builds[secondary] }, camos: { [primary]: camos?.[primary], [secondary]: camos?.[secondary] } } }; }
  row(s) { const p = s.p; return [s.id, p.kills, p.deaths, p.assists, p.score, p.streak, p.best, p.heads]; }
  publish(events) {
    if (!this.clients.size) return; const { match } = this, shared = [], fires = [], own = new Map(), field = this.players.filter(s => !s.benched);
    for (const s of this.players) {
      if (s.sent !== s.p.loadout || s.shown !== s.isBot) { s.sent = s.p.loadout; s.shown = s.isBot; shared.push(lean(this.identity(s))); }
      const row = JSON.stringify(this.row(s)); if (row !== s.board) { s.board = row; shared.push('{"type":"board","rows":[' + row + "]}"); }
    }
    for (const e of events) {
      if (LOCAL.has(e.type)) continue;
      if (e.type === "fire") { if (fires.length < 200) fires.push(e); } else if (PRIVATE.has(e.type)) own.set(e.id, [...own.get(e.id) ?? [], lean(e)]); else shared.push(lean(e));
    }
    const life = new Map(field.map(s => [s.p, s.life])), away = new Set(field.filter(s => s.away).map(s => s.p)), list = field.map(s => s.p);
    const entities = encodeEntities(list, p => (p.alive ? BIT.alive : 0) | (p.grounded ? BIT.grounded : 0) | (p.crouch ? BIT.crouch : 0) | (p.slide > 0 ? BIT.slide : 0) | (p.gun ? BIT.second : 0) | (p.reloading ? BIT.reloading : 0) | (p.overclock > 0 ? BIT.overclock : 0) | (p.uav > 0 ? BIT.uav : 0) | (p.shield > 0 ? BIT.shield : 0) | (away.has(p) ? BIT.away : 0), p => life.get(p)), shots = encodeFires(fires), text = shared.join();
    let all = null; const everything = () => all ??= [...this.players.map(s => lean(this.identity(s))), JSON.stringify({ type: "board", rows: this.players.map(s => this.row(s)) }), JSON.stringify({ type: "heads", up: match.mannequins.map(m => m.head) }), JSON.stringify({ type: "clock", terms:match.terms, seconds: match.seconds, goal: match.goal, winner: match.finished ? match.winner : undefined })].join();
    for (const c of this.clients.values()) {
      if (!c.joined || c.socket.bufferedAmount > 262144) continue; const seat = c.player, p = seat?.p;
      const fresh = p?.alive && seat.known !== seat.life, state = p?.alive && (fresh || seat.riding!==p.ride || this.frame % 6 === 0) ? writeState(p) : null;
      if (seat) seat.riding=p.ride;
      if (fresh) seat.known = seat.life;
      const json = [c.full ? everything() : "", text, ...own.get(seat?.id) ?? []].filter(Boolean).join(); c.full = false;
      this.send(c, encodeFrame({ vehicles:match.vehicles, tick: match.tick, ack: seat?.ack ?? 0, life: seat?.life ?? 0, hp: p?.hp ?? 0, left: match.finished ? Math.max(0, BREAK_SECONDS - this.over / FPS) : match.remaining(), score: match.score, zone: match.zone, owner: match.owner, zoneLeft: match.zoneLeft, contested: match.contested, count: list.length, shots: fires.length }, state, entities, shots, json && "[" + json + "]"));
    }
  }
}
