// Short races over hibernating sockets. The live meter is provisional.
// A finish counts in the room only after the same headless replay check.
import { maxBody } from "./board.js";
import { read } from "../src/replay.js";
import { checkReplay } from "../src/verify-run.js";
import { DEFAULT_INPUT_DELAY, MAX_PVP_RUNS, MAX_PVP_TICK, validPvpPacket, validPvpRuns } from "../src/coop-net.js";
import { collection } from "../src/catalog.js";
import { coopConfig } from "../src/coop.js";

const maxPlayers = 4, maxWatchers = 8;
const duration = 10 * 60 * 1000;
const roundState = () => ({
  stamp: 0, progress: 0, finished: false, checked: false, invalid: false,
  score: null, winner: null, sync: false, syncTick: 0, departedSync: false,
  pvpWin: 0, pvpCount: 0, pvpTick: 0, pingAt: 0,
});
function roomConfig(id) {
  const game = collection.find(g => g.id === id);
  return game?.coop?.onlineLockstep === true ? coopConfig(game) : null;
}
function character(coop, player, number) {
  const id = player?.character ?? player?.fighter;
  return coop.characters.find(c => c.id === id)?.id ?? coop.characters[number - 1]?.id ?? coop.characters[0]?.id;
}
function roomPicks(coop, host) {
  return {
    stage: coop.stages.find(s => s.id === host?.stage)?.id ?? coop.stages[0]?.id,
    subMode: coop.modes.includes(host?.subMode) ? host.subMode : coop.subMode,
  };
}
function matchPicks(coop, players) {
  const host = players.find(p => p.number === 1) ?? players[0];
  return {
    pvp: true, ...roomPicks(coop, host),
    picks: host.picks ?? [1, 2].map(n => character(coop, players.find(p => p.number === n), n)),
  };
}
const isWatcher = a => a?.role === "watcher";
const isPlayer = a => Boolean(a) && !isWatcher(a) && Number.isInteger(a.number) && a.number >= 1 && a.number <= maxPlayers;
const isPractice = list => list.some(a => a?.practice === true);

export class Match {
  constructor(ctx) { this.ctx = ctx; }
  sockets() { return this.ctx.getWebSockets().filter(s => s.readyState === 1); }
  players() { return this.sockets().filter(s => isPlayer(s.deserializeAttachment())); }
  watchers() { return this.sockets().filter(s => isWatcher(s.deserializeAttachment())); }
  closeWatchers(reason = "Race expired") {
    for (const w of this.watchers()) { try { w.close(1000, reason); } catch {} }
  }
  tell(socket, data) {
    try { socket.send(JSON.stringify(data)); } catch { /* A closing tab has left. */ }
  }
  broadcast(data) { for (const socket of this.sockets()) this.tell(socket, data); }
  roster() {
    const sockets = this.sockets();
    const players = [];
    const watchers = [];
    let hasRole = false;
    for (const s of sockets) {
      const a = s.deserializeAttachment();
      if (a && typeof a.role === "string") hasRole = true;
      if (isPlayer(a)) players.push(a);
      else if (isWatcher(a)) watchers.push(s);
    }
    if (!players.length) {
      for (const w of watchers) { try { w.close(1000, "Race expired"); } catch {} }
      return;
    }
    players.sort((a, b) => a.number - b.number);
    const message = { type: "roster", players: players.map(p => p.number), host: players[0]?.number };
    if (watchers.length || hasRole) message.watchers = watchers.length;
    if (isPractice(players)) message.practice = true;
    const coop = roomConfig(players[0].game);
    if (coop) {
      message.picks = Object.fromEntries(players.map(p => [p.number, character(coop, p, p.number)]));
      Object.assign(message, roomPicks(coop, players[0]));
    }
    this.broadcast(message);
  }
  async join(game, difficulty, { issueCode, joinOnly } = {}) {
    const now = Date.now();
    let current = this.players().map(s => s.deserializeAttachment());
    if (current.some(c => now - c.born > duration)) {
      this.expire();
      current = [];
    }
    if (!current.length) this.closeWatchers();
    const coop = roomConfig(game);
    if (joinOnly && !current.length) return new Response("Room closed", { status: 404 });
    if (current.length >= (coop?.twoOnly ? 2 : maxPlayers) ||
        current.some(c => c.start || c.game !== game || c.difficulty !== difficulty)) {
      return new Response("Already racing", { status: 409 });
    }
    const number = [1, 2, 3, 4].find(n => !current.some(c => c.number === n));
    const practice = isPractice(current);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      role: "player", number, game, difficulty, born: now,
      start: 0, viewStamp: 0, viewTicks: 0, practice, pvp: false, ...roundState(),
      ...(coop ? { character: coop.distinctCharacters && current.length
        ? coop.characters.find(c => c.id !== current[0].character).id
        : character(coop, null, number), ...roomPicks(coop, current[0]) } : {}),
    });
    if (!current.length) await this.ctx.storage.setAlarm(now + duration);
    const welcome = { type: "welcome", number, practiceAvailable: !coop?.twoOnly };
    if (coop && !current.length && issueCode) {
      // The full-length link still works if the short-code service is down.
      try { welcome.code = await issueCode(now + duration); } catch {}
    }
    this.tell(server, welcome);
    this.roster();
    return new Response(null, { status: 101, webSocket: client });
  }
  async watch(game, difficulty) {
    const now = Date.now();
    const playerSockets = this.players();
    const players = playerSockets.map(s => s.deserializeAttachment());
    if (!players.length) {
      this.closeWatchers();
      return new Response("No active race", { status: 404 });
    }
    const born = Math.min(...players.map(p => p.born));
    if (now - born > duration) {
      this.expire();
      return new Response("Race expired", { status: 410 });
    }
    if (players.some(p => p.game !== game || p.difficulty !== difficulty)) {
      return new Response("Course mismatch", { status: 409 });
    }
    if (this.watchers().length >= maxWatchers) {
      return new Response("Watch room full", { status: 409 });
    }
    const start = players.find(p => p.start)?.start || 0;
    const practice = isPractice(players);
    const pvp = players.some(p => p.pvp === true);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: "watcher", game, difficulty, born, start, practice, pvp });
    this.tell(server, { type: "watching", started: Boolean(start) });
    this.roster();
    if (start) {
      const startMsg = { type: "start", start, now };
      if (practice) startMsg.practice = true;
      if (pvp) Object.assign(startMsg, matchPicks(roomConfig(game), players));
      this.tell(server, startMsg);
      for (const p of [...players].sort((a, b) => a.number - b.number)) {
        if (p.finished && p.invalid) this.tell(server, { type: "unranked", number: p.number });
        else if (p.finished && Number.isSafeInteger(p.score)) this.tell(server, { type: "finish", number: p.number, score: p.score, winner: p.winner });
      }
    }
    for (const s of playerSockets) {
      const a = s.deserializeAttachment();
      if (start) s.serializeAttachment({ ...a, sync: true, syncTick: 0, departedSync: players.length === 1 });
      this.tell(s, { type: "sync" });
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  receive(socket, raw) {
    if (typeof raw !== "string" || raw.length > maxBody) return socket.close(1009, "Message too large");
    const p = socket.deserializeAttachment();
    if (!p) return;
    const now = Date.now();
    if (now - p.born > duration) {
      socket.close(1000, "Race expired");
      this.roster();
      return;
    }
    if (!isPlayer(p)) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object" || Array.isArray(m)) return;
    if (!p.start) {
      if (raw.length > (m.type === "pick" ? 512 : 100)) return;
      const players = this.players();
      const attachments = players.map(s => s.deserializeAttachment());
      if (!players.includes(socket) || attachments.some(a => a.start)) return;
      const coop = roomConfig(p.game);
      const isHost = !attachments.some(a => a.number < p.number);
      if (m.type === "pick" && coop) {
        const id = m.character ?? m.fighter; // Legacy Ironveil clients send fighter.
        const personal = coop.characters.some(c => c.id === id) && id !== p.character;
        const shared = {};
        if (isHost && coop.stages.some(s => s.id === m.stage) && m.stage !== p.stage) shared.stage = m.stage;
        if (isHost && coop.modes.includes(m.subMode) && m.subMode !== p.subMode) shared.subMode = m.subMode;
        const changed = Object.keys(shared).length > 0;
        if (!personal && !changed) return;
        for (const s of players) {
          const seat = s.deserializeAttachment();
          const swap = personal && coop.distinctCharacters && seat.character === id;
          if (s !== socket && !changed && !swap) continue;
          if (swap) seat.character = p.character;
          if (s === socket && personal) seat.character = id;
          s.serializeAttachment({ ...seat, ...shared });
        }
        this.roster();
        return;
      }
      if (!isHost || (coop?.twoOnly && (players.length !== 2 || m.type !== "start"))) return;
      const practice = isPractice(attachments);
      if (m.type === "practice") {
        if (typeof m.enabled !== "boolean" || Object.keys(m).length !== 2) return;
        if (practice === m.enabled) return;
        for (const s of this.sockets()) s.serializeAttachment({ ...s.deserializeAttachment(), practice: m.enabled });
        this.roster();
        return;
      }
      if (m.type !== "start") return;
      const watchers = this.watchers();
      if (players.length < 2 && !(players.length === 1 && (watchers.length >= 1 || practice))) return;
      const start = now + 3000;
      const pvp = Boolean(coop && players.length === 2 && !practice);
      const settings = pvp ? matchPicks(coop, attachments) : { pvp: false };
      // Retain the original pair even if one player leaves before a viewer joins.
      for (const s of this.sockets()) s.serializeAttachment({ ...s.deserializeAttachment(), start, ...settings });
      const msg = { type: "start", start, now };
      if (practice) msg.practice = true;
      if (pvp) Object.assign(msg, settings);
      this.broadcast(msg);
      return;
    }
    if (m.type === "ping") {
      if (!p.pvp || p.finished || raw.length > 80 || now - (p.pingAt || 0) < 1000 || !Number.isSafeInteger(m.at) || m.at < 0) return;
      socket.serializeAttachment({ ...p, pingAt: now });
      this.tell(socket, { type: "pong", at: m.at });
      return;
    }
    if (m.type === "rematch") {
      if (!p.pvp || !p.finished || p.number !== 1 || raw.length > 128 || m.start !== p.start || now < p.start) return;
      const players = this.players();
      if (players.length !== 2 || !players.includes(socket) || !players.every(s => s.deserializeAttachment().finished)) return;
      const coop = roomConfig(p.game);
      const stage = m.stage === undefined ? p.stage : m.stage;
      if (!coop?.stages.some(s => s.id === stage)) return;
      const start = now + 2000;
      const settings = { pvp: true, picks: p.picks, subMode: p.subMode, stage, start };
      for (const s of this.sockets()) s.serializeAttachment({ ...s.deserializeAttachment(), ...roundState(), ...settings });
      this.broadcast({ type: "start", ...settings, now, rematch: true });
      return;
    }
    if (m.type === "pvp") {
      if (!p.pvp || p.finished || (p.number !== 1 && p.number !== 2)) return;
      if (now < p.start - 250 || raw.length > 256) return;
      const inWin = now - (p.pvpWin || 0) < 1000;
      const pvpCount = inWin ? (p.pvpCount || 0) + 1 : 1;
      const pvpWin = inWin ? p.pvpWin : now;
      if (pvpCount > 90) return;
      const minTick = p.pvpTick || 0;
      if (!validPvpPacket(m, minTick)) return;
      // WebSocket delivery is ordered. A gap can never be repaired once
      // pvpTick advances, so reject it before either client consumes a suffix.
      if (m.tick !== (minTick || DEFAULT_INPUT_DELAY) && !(minTick === 0 && m.tick === 0 && !roomConfig(p.game)?.twoOnly)) return;
      if ((m.tick + m.frames.length) * 1000 / 60 > Math.max(0, now - p.start) + 3000) return;
      socket.serializeAttachment({ ...p, pvpWin, pvpCount, pvpTick: m.tick + m.frames.length });
      const relay = { type: "pvp", number: p.number, tick: m.tick, frames: m.frames };
      for (const s of this.sockets()) if (s !== socket) this.tell(s, relay);
      return;
    }
    if (m.type === "pvpSync") {
      if (!p.pvp || !p.sync || (p.number !== 1 && p.number !== 2)) return;
      const watchers = this.watchers();
      if (!watchers.length) return;
      const maxTicks = Math.min(MAX_PVP_TICK, Math.ceil(Math.max(0, now - p.start) * 60 / 1000) + 240);
      const tick = m.tick ?? 0, departed = m.departed === true, more = m.more === true;
      if (departed && !p.departedSync || tick !== (p.syncTick ?? 0)) return;
      if (!validPvpRuns(m.runs, maxTicks - tick) || (more && m.runs.length !== MAX_PVP_RUNS)) return;
      const syncTick = more ? m.runs.reduce((t, run) => t + (run >>> 8), tick) : 0;
      socket.serializeAttachment({ ...p, sync: more || departed, syncTick, departedSync: more && departed });
      const msg = { type: "pvpSync", number: departed ? 3 - p.number : p.number, runs: m.runs };
      if (tick) msg.tick = tick;
      for (const w of watchers) this.tell(w, msg);
      return;
    }
    if (m.type === "pvpFinish") {
      if (!p.pvp || p.finished || now < p.start || raw.length > 128) return;
      if (!Number.isInteger(m.score) || m.score < 0 || m.score > 1e7) return;
      if (m.winner !== 1 && m.winner !== 2 && !(p.subMode === "versus" && m.winner === 0) && !(p.subMode === "coop" && m.winner == null)) return;
      socket.serializeAttachment({ ...p, checked: true, finished: true, invalid: false, score: m.score, winner: m.winner, sync: false });
      this.broadcast({ type: "finish", number: p.number, score: m.score, winner: m.winner });
      return;
    }
    if (now < p.start - 150 || (p.pvp && m.type !== "tick")) return;
    if (m.type === "view") {
      const watchers = this.watchers();
      if (!watchers.length) return;
      const sync = Boolean(p.sync);
      if (p.finished && (!sync || p.invalid)) return;
      const viewStamp = p.viewStamp || 0;
      if (!sync && now - viewStamp < 240) return;
      const log = read(m.run, p.game, p.difficulty);
      if (!log || !log.ticks) return;
      const viewTicks = p.viewTicks || 0;
      if (log.ticks < viewTicks) return;
      if (p.finished) {
        if (p.finishTicks && log.ticks !== p.finishTicks) return;
        if (Number.isSafeInteger(p.score) && !checkReplay(log, { game: p.game, difficulty: p.difficulty, score: p.score })) return;
      }
      if (log.ticks * 1000 / 60 > now - p.start + 1800) return;
      socket.serializeAttachment({ ...p, viewStamp: now, viewTicks: log.ticks, sync: false });
      const view = { type: "view", number: p.number, run: log };
      for (const w of watchers) this.tell(w, view);
      return;
    }
    if (p.finished) return;
    if (m.type === "tick") {
      if (raw.length > 128 || now - p.stamp < 240 || !Number.isInteger(m.score) || m.score < 0 || m.score > 1e7 ||
          !Number.isInteger(m.progress) || m.progress < p.progress || m.progress > 1000) return;
      socket.serializeAttachment({ ...p, stamp: now, progress: m.progress });
      for (const s of this.sockets()) if (s !== socket) this.tell(s, { type: "tick", number: p.number, score: m.score, progress: m.progress });
    } else if (m.type === "finish") {
      if (p.checked) return;
      const log = read(m.run, p.game, p.difficulty);
      const proof = log ? checkReplay(log, { game: p.game, difficulty: p.difficulty }) : null;
      if (!proof || proof.ticks * 1000 / 60 > now - p.start + 1800) {
        socket.serializeAttachment({ ...p, checked: true, finished: true, invalid: true, sync: false });
        this.tell(socket, { type: "invalid" });
        for (const peer of this.sockets()) if (peer !== socket) this.tell(peer, { type: "unranked", number: p.number });
        return;
      }
      socket.serializeAttachment({
        ...p, checked: true, finished: true, invalid: false,
        score: proof.score, finishTicks: proof.ticks,
        viewTicks: Math.max(p.viewTicks || 0, proof.ticks), sync: false,
      });
      const watchers = this.watchers();
      if (watchers.length) {
        const view = { type: "view", number: p.number, run: log };
        for (const w of watchers) this.tell(w, view);
      }
      this.broadcast({ type: "finish", number: p.number, score: proof.score });
    }
  }
  expire() {
    for (const s of this.sockets()) {
      try { s.close(1000, "Race expired"); } catch {}
    }
  }
}
