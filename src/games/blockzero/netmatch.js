import { round as makeRound } from "./ballistics.js";
import { isBattle } from "./rules.js";
import { mapWorld } from "./maps/registry.js";
// An online match, seen from one player. The own operator moves and shoots at
// once through the normal simulation; the server repeats the same commands and
// its answer replaces the prediction whenever the two disagree. Everybody else
// is shown a moment in the past, between two server frames. To the rest of the
// game this looks like a local match: step(), drain(), list, score, frags.
import { createMatch, TICK, wrap, STREAKS } from "./sim.js";
import { FRAG, MELEE, WEAPONS, cleanLoadout } from "./weapons.js";
import { BIT, ENTITY, STRIDE, encodeCommands, quantise, readState, sameState, writeState } from "./netcode.js";
import { createLink } from "./netlink.js";

const RING = 512, KEEP = 80, RATE = 1 / (TICK * 1000), SLIDE_TIME = .8, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// The own operator already showed these; the copy from the server is dropped.
const MINE = new Set(["fire", "reload", "swap", "throw", "melee", "toss", "launch", "jump", "land", "slide", "mantle", "activate", "slash", "mannequin"]);
// Shown together with the operator they belong to, a moment later. All others at once.
const LATER = new Set(["fire", "reload", "swap", "throw", "melee", "toss", "launch", "jump", "land", "slide", "mantle", "slash", "spawn"]);
// Only the server decides these.
const SERVER = new Set(["explode", "flash", "smoke", "orbital", "spawn", "score", "hit", "kill", "streak"]);
/** What the room may know about a loadout: the two guns that are carried. */
const carried = value => { const l = cleanLoadout(value), pick = from => Object.fromEntries([l.primary, l.secondary].map(id => [id, from?.[id]])); return { primary: l.primary, secondary: l.secondary, builds: pick(l.builds), camos: pick(l.camos) }; };

/** Resolves once the own operator stands on the map. */
export function createNetSession({ wire, url, access, comms, map = "testsite", mode = "tdm", room = "quick", team = 0, rules, profile, world, WebSocketImpl, now = () => performance.now() }) {
  // Short codes and directory rooms share the 30 Hz BR protocol. Keep
  // regular short-code games on the existing 120 Hz prediction path.
  if (isBattle(mode)) return import("./directory-match.js").then(({createDirectorySession})=>
    createDirectorySession({url,access,map,mode,room,rules,profile,world,WebSocketImpl,now,
      team:0,playerName:profile.name,voiceMode:rules?.squadSize===1?"all":"team",hash:""}));
  let match = null, me = null, id = 0, original = null, link = null, closed = false, life = -1, seq = 0, acked = 0, round = 0, done = null, fail = null;
  let frames = [], later = [], queue = [], outgoing = [], view = 0, best = -Infinity, returning = false, lastTick = -1, heard = 0, late = false, repairs = 0;
  const ghosts = new Map(), ring = Array.from({ length: RING }, () => ({ seq: -1, cmd: null, state: null })), commands = {}, info = new Map();
  const started = new Promise((resolve, reject) => { done = resolve; fail = reject; }), timer = setTimeout(() => fail(new Error("The match server did not answer")), 12000);
  const session = {
    step, get match() { return match; }, get id() { return id; }, get round() { return round; }, get ping() { return link.status.rttMs; }, get status() { return link.status.state; }, get link() { return link; }, voice: null, get repairs() { return repairs; }, get delay() { return link.telemetry.delayMs; },
    /** Live and read-only: rttMs, jitterMs, packetLossPct, quality, reconnecting, reconnectAttempt. */
    get telemetry() { return link.telemetry; }, room, map, mode,
    /** This page opened after the match was decided. It is shown the result, which is not its own to be rewarded for, and plays from the next round on. */
    get spectate() { return late; },
    onround: null, onlost: null,
    /** Called with { state, attempt, maxAttempts, nextRetryMs } when the line comes or goes. */
    onconnection: null,
    loadout(next, look) { return link.update({ loadout: carried(next), ...look === undefined ? null : { look } }); },
    close() { if (closed) return; closed = true; clearTimeout(timer); session.voice?.destroy(); link.close(); },
  };
  const teamOf = t => match.rules.teams ? t - 1 : id, push = e => queue.push(e);

  function welcome(w) {
    // The room's clock stands still in a break and starts again with a round. A break that must be over by now was the last round's.
    const again = match !== null, over = match?.finished && now() - heard > match.left * 1000 + 1000;
    // Back in the same round, also in the break after it: keep the match, its people and the screen as they are.
    if (again && w.playerId === id && w.mapId === world.id && w.mode === mode && !over && w.serverTick >= lastTick) {
      // Resume resets the command sequence, but inputs between welcome
      // and the first authoritative state still belong to the current life.
      frames = []; later = []; outgoing = []; seq = acked = 0; best = -Infinity; returning = true; for (const r of ring) r.seq = -1;
      match.frags.length = match.strikes.length = 0; me.team = teamOf(w.team); return;
    }
    id = w.playerId; round++; returning = late = false; ghosts.clear(); info.clear(); frames = []; later = []; queue = []; outgoing = []; seq = acked = 0; life = -1; best = -Infinity; lastTick = -1; for (const r of ring) r.seq = -1;
    if (w.mapId!==world.id) world=mapWorld(w.mapId);
    session.map=w.mapId; session.mode=mode=w.mode;
    match = createMatch({ world, mode, online: true, passive: true, size: 1, first: id, seed: 1, player: { name: profile.name, loadout: cleanLoadout(profile.loadout) } }); me = match.list[0];
    Object.assign(me, { alive: false, team: teamOf(w.team), look: Number(profile.look) || 0, respawn: 0, fix: { x: 0, y: 0, z: 0 } }); original = match.drain; original(); match.drain = () => queue.splice(0); match.events.length = 0; commands[id] = null;
    if (again) session.onround?.();
  }

  // Frames ----------------------------------------------------------------------
  function frame(f) {
    if (!match) return; const at = now() * RATE, lead = f.tick - at;
    // The least delayed frame of late sets the clock, the line monitor the safety margin.
    // A line that got slower for good moves the clock within seconds.
    best = best === -Infinity ? lead : Math.max(lead, best - .004 - (best - lead) * .004); if (f.tick > lastTick) { frames.push(f); if (frames.length > KEEP) frames.shift(); lastTick = f.tick; }
    if (Math.abs(match.tick - f.tick) > 40) { match.tick = f.tick; match.time = f.tick * TICK; }
    match.score[0] = f.score[0]; match.score[1] = f.score[1]; match.zone = f.zone; match.owner = f.owner; match.zoneLeft = f.zoneLeft; match.contested = f.contested; match.left = f.left; heard = now();
    for (const e of f.events) if (e.type === "who") who(e);
    const previousRide = me.ride;
    match.fleet.sync(f.vehicles);
    if (me.ride || previousRide !== me.ride) me.fix.x = me.fix.y = me.fix.z = 0;
    for (const e of [...f.fires, ...f.events]) if (e.type !== "who") arrive(e, f.tick);
    if (f.hp < me.hp && me.alive) me.hurt = 0; me.hp = f.hp; own(f);
  }
  function arrive(e, tick) {
    if (e.id === id && MINE.has(e.type)) return;
    if (LATER.has(e.type) && e.id !== id) { later.push({ tick, e }); return; }
    switch (e.type) {
      case "board": for (const [who, kills, deaths, assists, score, streak, top, heads] of e.rows) { const p = who === id ? me : ghosts.get(who); if (p) Object.assign(p, { kills, deaths, assists, score, streak, best: top, heads }); } return;
      case "clock": Object.assign(match.terms,e.terms); match.seconds = e.seconds??Infinity; match.goal = e.goal;
        // The end went by while the line was down, or before this page was opened: the room tells it with the rest of its state.
        if (e.winner !== undefined && !match.finished) { late = done !== null; decided(e.winner); } return;
      case "heads": e.up.forEach((up, i) => { if (match.mannequins[i]) match.mannequins[i].head = up; }); return;
      case "spawn": return;
      case "streak": me.banked[e.index]++; break;
      case "mannequin": if (!e.body && match.mannequins[e.index]) match.mannequins[e.index].head = false; break;
      case "explode": case "flash": case "smoke": { if (e.kind==="vehicle") break; let n = -1, low = Infinity; match.frags.forEach((f, i) => { const d = f.owner === e.owner && f.kind === e.kind ? Math.hypot(f.x - e.x, f.y - e.y, f.z - e.z) - f.fuse * -3 : Infinity; if (d < low) { low = d; n = i; } }); if (n >= 0) match.frags.splice(n, 1); break; }
      case "activate": { const g = ghosts.get(e.id); (e.at ?? []).forEach(([x, z], k) => match.strikes.push({ owner: e.id, x, z, fuse: 1.7 + k * .42 })); if (g && e.streak === "uav") g.uav = STREAKS[0].seconds; break; }
      case "kill": down(e.target === id ? me : ghosts.get(e.target), e); break;
      case "end": if (!match.finished) decided(e.winner); return;
    }
    push(e);
  }
  function decided(winner) { match.finished = true; match.winner = winner; push({ type: "end", winner }); }
  function down(p, e) { if (!p) return; p.alive = false; p.hp = 0; p.killer = e.id; p.ads = p.slide = p.mantle = 0; p.reloading = false; p.fallen = p.life; if (p === me) { me.respawn = match.terms.respawn; me.streak = 0; } }
  function who(e) {
    info.set(e.id, e); const p = e.id === id ? me : ghosts.get(e.id);
    if (e.gone) { if (p && p !== me) { ghosts.delete(e.id); match.list.splice(match.list.indexOf(p), 1); } return; }
    const g = p ?? add(e); g.name = e.name; g.look = e.look; g.team = match.rules.teams ? e.team : e.id; if (g !== me) g.bot = e.bot; match.arm(g, e.loadout);
  }
  function add(e) {
    const g = match.combatant(e.id, { name: e.name, team: match.rules.teams ? e.team : e.id, bot: e.bot, loadout: e.loadout }); Object.assign(g, { remote: true, brain: null, life: -1, fallen: -1 }); ghosts.set(e.id, g); return g;
  }

  // Blend small on-foot corrections in view space only. A moving seat
  // already follows the interpolated hull and must never inherit that offset.
  function correctEye(x, y, z, limit = 2.5) {
    const { fix } = me;
    fix.x = x - me.x; fix.y = y - me.y; fix.z = z - me.z;
    if (me.ride || Math.hypot(fix.x, fix.y, fix.z) > limit) fix.x = fix.y = fix.z = 0;
  }

  /** The server's word on the own operator. */
  function own(f) {
    // The first frame after a drop says whether the operator fell in the meantime.
    if (!f.state) {
      if (returning && !f.hp && me.alive) down(me, { id: null });
      return;
    }
    if (returning || f.life !== life) {
      const same = me.alive && f.life === life;
      life = f.life; returning = false;
      if (same) {
        const { yaw, pitch } = me, x = me.x + me.fix.x, y = me.y + me.fix.y, z = me.z + me.fix.z;
        readState(me, f.state); acked = f.ack;
        // Keep the player's aim through a bot handover and the position
        // just set by fleet.sync when resuming in a moving vehicle.
        me.yaw = yaw; me.pitch = pitch;
        if (me.ride) { me.x = x; me.y = y; me.z = z; }
        correctEye(x, y, z, 6);
        return;
      }
      readState(me, f.state); Object.assign(me, { alive: true, hp: f.hp, shield: 2, hurt: 99, respawn: 0, killer: null, react: 0 }); me.fix.x = me.fix.y = me.fix.z = 0; for (const r of ring) r.seq = -1; outgoing = []; acked = f.ack; push({ type: "spawn", id });
      if (done) { clearTimeout(timer); done(session); done = null; } return;
    }
    if (!me.alive || f.ack <= acked) return; acked = f.ack; const r = ring[f.ack % RING]; if (r.seq !== f.ack || sameState(r.state, f.state)) return;
    repairs++; const x = me.x + me.fix.x, y = me.y + me.fix.y, z = me.z + me.fix.z, frags = match.frags.length, strikes = match.strikes.length, { score } = me;
    readState(me, f.state); r.state.set(f.state);
    for (let n = f.ack + 1; n <= seq; n++) { const c = ring[n % RING]; if (c.seq !== n) continue; match.act(me, c.cmd); writeState(me, c.state); }
    original(); match.frags.length = Math.min(match.frags.length, frags); match.strikes.length = Math.min(match.strikes.length, strikes); me.score = score;
    correctEye(x, y, z);
  }

  // Ticks -----------------------------------------------------------------------
  /** One tick. Call match.drain() afterwards, exactly as with a local match. */
  function step(command) {
    if (closed || !match) return; const cmd = quantise(command ?? { yaw: me.yaw, pitch: me.pitch, slot: -1, streak: -1 }); commands[id] = cmd;
    const alive = me.alive; match.step(commands); seq++;
    if (alive && me.alive) { const r = ring[seq % RING]; r.seq = seq; r.cmd = cmd; r.state = writeState(me, r.state ?? undefined); }
    const calm = Math.exp(-TICK * 11); me.fix.x *= calm; me.fix.y *= calm; me.fix.z *= calm;
    for (const e of original()) if (!SERVER.has(e.type)) push(e);
    outgoing.push(cmd); if (outgoing.length >= STRIDE) { if (link.ready) link.send(encodeCommands(outgoing, { first: seq - outgoing.length + 1, life: clamp(life, 0, 255), view: view - outgoing.length + 1 })); outgoing = []; }
    others();
  }
  function others() {
    if (!frames.length) return; const target = now() * RATE + best - link.telemetry.delayMs * RATE, gap = target - view;
    view += Math.abs(gap) > 50 ? gap : 1 + clamp(gap * .03, -.35, .35); view = Math.min(view, lastTick);
    let i = frames.length - 1; while (i > 0 && frames[i].tick > view) i--; const a = frames[i], b = frames[i + 1] ?? a, span = b.tick - a.tick, k = span ? clamp((view - a.tick) / span, 0, 1) : 0; if (i > 2) frames.splice(0, i - 2);
    while (later.length && later[0].tick <= view + .01) { const { e } = later.shift(); follow(e); }
    for (let n = 0, o = 0; n < b.count; n++, o += ENTITY) { const g = ghosts.get(b.entities[o]); if (g) place(g, find(a, g.id, o) ?? b.entities.subarray(o, o + ENTITY), b.entities.subarray(o, o + ENTITY), k, span * TICK); }
  }
  function find(f, who, o) { const e = f.entities; if (e[o] === who) return e.subarray(o, o + ENTITY); for (let i = 0; i < e.length; i += ENTITY) if (e[i] === who) return e.subarray(i, i + ENTITY); return null; }
  /** An event of somebody else, at the moment their picture reaches it. */
  function follow(e) {
    const g = ghosts.get(e.id); if (!g || !match.byId(e.id)) return; if (e.type === "spawn") return;
    if (e.type === "fire") { e.shot = g.shot = (g.shot + 1) % 1000; g.idle = 0; if (!e.quiet) g.ping = 1.6; const s = g.guns[g.gun]; if (s.id === e.weapon) s.mag = Math.max(1, s.mag - 1); }
    else if (e.type === "reload") { if (e.phase === "start") { g.reloading = true; g.reload = g.reloadFor = e.seconds; } else if (e.phase !== "shell") g.reloading = false; }
    else if (e.type === "throw") g.throwing = FRAG.throwTime; else if (e.type === "melee") g.melee = MELEE.time; else if (e.type === "mantle") g.mantle = g.mantleFor = e.seconds;
    else if (e.type === "swap") g.swap = e.seconds;
    else if (e.type === "launch") { const [x, y, z, vx, vy, vz] = e.frag, spec = WEAPONS[e.kind]?.launcher; if (!spec) return; match.frags.push({ ...makeRound(e.kind, spec, x, y, z, 0, 0, 0), vx, vy, vz, id: e.id * 1000 + match.tick % 1000, owner: e.id }); }
    else if (e.type === "toss") { const [x, y, z, vx, vy, vz] = e.frag; match.frags.push({ utility: e.utility, id: e.id * 1000 + match.tick % 1000, owner: e.id, x, y, z, vx, vy, vz, fuse: FRAG.fuse, spin: Math.random() * 6, rest: false }); }
    push(e);
  }
  const less = (g, k) => { g[k] = Math.max(0, g[k] - TICK); };
  function place(g, a, b, k, span) {
    const fresh = a[11] !== b[11] || !(a[1] & BIT.alive), to = fresh ? b : null, mix = i => to ? b[i] : a[i] + (b[i] - a[i]) * k, bits = b[1], alive = Boolean(bits & BIT.alive) && b[11] !== g.fallen;
    // A new life starts at its own place instead of gliding over from the old one.
    if (fresh && k < 1 && g.life !== b[11]) { less(g, "react"); return; }
    if (alive && !g.alive) { g.alive = true; g.life = b[11]; Object.assign(g, { vx: 0, vz: 0, reloading: false, throwing: 0, melee: 0, mantle: 0, slide: 0, step: 0, react: 0 }); g.x = b[2]; g.y = b[3]; g.z = b[4]; push({ type: "spawn", id: g.id }); }
    g.life = b[11]; if (!alive) { if (!(bits & BIT.alive)) g.alive = false; return; }
    g.x = mix(2); g.y = mix(3); g.z = mix(4); g.yaw = to ? b[5] : wrap(a[5] + wrap(b[5] - a[5]) * k); g.pitch = mix(6); g.height = mix(7); g.ads = mix(8); g.sprint = mix(9); g.hp = b[10];
    if (span > 0 && !to) { const s = .2; g.vx += ((b[2] - a[2]) / span - g.vx) * s; g.vz += ((b[4] - a[4]) / span - g.vz) * s; g.vy = (b[3] - a[3]) / span; }
    g.speed = Math.hypot(g.vx, g.vz); g.grounded = Boolean(bits & BIT.grounded); g.crouch = Boolean(bits & BIT.crouch); g.away = Boolean(bits & BIT.away); g.shield = bits & BIT.shield ? 1 : 0; g.overclock = bits & BIT.overclock ? 1 : 0; g.uav = bits & BIT.uav ? Math.max(1, g.uav) : 0;
    g.slide = bits & BIT.slide ? g.slide > 0 ? Math.max(.05, g.slide - TICK) : SLIDE_TIME : 0; const gun = bits & BIT.second ? 1 : 0; if (gun !== g.gun) { g.gun = gun; g.reloading = false; if (g.swap <= 0) g.swap = g.guns[gun].stats.equip; }
    if (g.reloading && !(bits & BIT.reloading) && g.reload < g.reloadFor - .15) g.reloading = false; for (const t of ["reload", "swap", "throwing", "melee", "mantle", "react", "ping"]) less(g, t);
    if (g.grounded && !g.slide && !g.ride) { g.step += g.speed * TICK; if (g.step > (g.sprint > .5 ? 2.35 : g.crouch ? 1.5 : 1.85)) { g.step = 0; push({ type: "step", id: g.id, loud: g.crouch || g.ads > .6 ? .25 : g.sprint > .5 ? 1 : .6, x: g.x, y: g.y, z: g.z }); } }
  }

  link = createLink({ wire, url, access, map, mode, room, now, ...WebSocketImpl && { WebSocketImpl }, enter: { name: String(profile.name || "Operator").slice(0, 16), team, rules, look: Number(profile.look) || 0, loadout: carried(profile.loadout) }, onWelcome: welcome, onFrame: frame, onConnection: c => session.onconnection?.(c),
    onStatus(s) { if (s.state === "rejected") { fail(new Error(s.code === 4003 || s.code === 4409 ? "This match is full" : s.retries >= s.maxAttempts ? "The match server did not answer" : "The match server refused the connection")); if (!done) session.onlost?.(s); } } });
  // A private room is a group of friends: they hear each other across teams.
  session.voice = comms?.createVoiceController({ net: link }) ?? null; if (room !== "quick") session.voice?.setChannel(wire.VOICE.ALL);
  return started.catch(error => { clearTimeout(timer); link.close(); throw error; });
}
