// Runs an online match on top of the wire client (net.js). The local operator
// moves and shoots at once through the normal simulation; everybody else, every
// hit and the score come from the server. The result looks like a local match.
import { createMatch, TICK, STAND, CROUCH, SLIDE, STREAKS } from "./sim.js";
import { GUNS, cleanLoadout, packBuild, unpackBuild } from "./weapons.js";
import { arcadeService } from "../../online.js";

const FLAG = { alive: 1, bot: 2, crouch: 4, slide: 8, ads: 16, firing: 32, uav: 64 }, EVENT = { hit: 1, head: 2, kill: 3, frag: 4, streak: 5, end: 6, roster: 7, loot: 8, loadout: 9 };
const SPAWN_SECONDS = 3, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/** client: the net.js module. Resolves once the first snapshot has arrived. */
export function createNetSession(client, { mode = "tdm", map = "testsite", room = "quick", profile, world, url, spectate = false, team = 0 } = {}) {
  const limit = client.GUN_COUNT ?? 9, loadout = cleanLoadout(profile.loadout), wire = id => GUNS.indexOf(id);
  // A server from before a weapon existed gets the closest one it knows.
  if (wire(loadout.primary) >= limit) loadout.primary = "bx14"; if (wire(loadout.secondary) >= limit) loadout.secondary = "m9";
  const match = createMatch({ world, mode, online: true, passive: true, size: 1, seed: 1, player: { name: profile.name, loadout } }), me = match.list[0], ghosts = new Map(), queue = [], names = new Map();
  const body = { x: me.x, y: me.y, z: me.z, vy: 0, grounded: true }, shot = {}, commands = {}, own = { deaths: -1 };
  let id = 0, session = null, latest = null, closed = false, ready = null, failed = null, dead = 0;
  const first = new Promise((resolve, reject) => { ready = resolve; failed = reject; }), timeout = setTimeout(() => failed(new Error("No answer from the match server")), 9000);
  const teamOf = p => match.rules.teams ? p.team - 1 : p.id, person = other => other === id ? me : ghosts.get(other);
  const push = (type, data) => queue.push({ type, ...data });

  function ghost(p) {
    let g = ghosts.get(p.id); if (g) return g;
    const primary = GUNS[p.weapon] && p.weapon !== 4 ? GUNS[p.weapon] : "bx14";
    g = match.combatant(p.id, { name: names.get(p.id) ?? "Operator", team: teamOf(p), bot: Boolean(p.flags & FLAG.bot), loadout: { primary, secondary: "m9", builds: {} } });
    Object.assign(g, { remote: true, brain: null, x: p.x, y: p.y, z: p.z, yaw: p.yaw, alive: Boolean(p.hp), look: p.operatorId, next: 0 }); ghosts.set(p.id, g); return g;
  }
  function place(p) {
    const g = ghost(p), alive = p.hp > 0, dx = p.x - g.x, dy = p.y - g.y, dz = p.z - g.z, jump = dx * dx + dz * dz > 9, k = .35;
    if (alive && !g.alive) { g.alive = true; g.vx = g.vz = 0; push("spawn", { id: g.id }); }
    g.alive = alive; g.hp = p.hp; g.kills = p.kills; g.deaths = p.deaths; g.streak = p.streak; g.team = teamOf(p); g.look = p.operatorId;
    if (!jump) { g.vx += (dx / TICK - g.vx) * k; g.vz += (dz / TICK - g.vz) * k; g.vy = dy / TICK; }
    g.x = p.x; g.y = p.y; g.z = p.z; g.yaw = p.yaw; g.pitch = p.pitch; g.speed = Math.hypot(g.vx, g.vz); g.grounded = Math.abs(g.vy) < 2.6;
    g.crouch = Boolean(p.flags & (FLAG.crouch | FLAG.slide)); g.slide = p.flags & FLAG.slide ? .5 : 0; const h = g.slide ? SLIDE : g.crouch ? CROUCH : STAND; g.height += clamp(h - g.height, -5 * TICK, 5 * TICK);
    g.ads = clamp(g.ads + (p.flags & FLAG.ads ? TICK / .2 : -TICK / .16), 0, 1); g.sprint = clamp(g.sprint + (g.speed > 6.4 && !g.crouch ? TICK / .16 : -TICK / .12), 0, 1); g.uav = p.flags & FLAG.uav ? 1 : 0; g.react = Math.max(0, g.react - TICK); g.ping = Math.max(0, g.ping - TICK);
    const slot = p.weapon === 4 ? 1 : 0; if (!slot && GUNS[p.weapon] && g.guns[0].id !== GUNS[p.weapon]) match.arm(g, { ...g.loadout, primary: GUNS[p.weapon] }); if (g.gun !== slot) { g.gun = slot; g.swap = g.guns[slot].stats.equip; } g.swap = Math.max(0, g.swap - TICK);
    if (!alive) return;
    if (g.grounded && !g.slide) { g.step += g.speed * TICK; if (g.step > (g.sprint > .5 ? 2.35 : 1.85)) { g.step = 0; push("step", { id: g.id, loud: g.crouch ? .25 : g.sprint > .5 ? 1 : .6, x: g.x, y: g.y, z: g.z }); } }
    g.next -= TICK;
    if (p.flags & FLAG.firing && g.next <= 0) {
      const s = g.guns[g.gun].stats, a = match.aimOf(g), rays = []; g.next = s.interval; g.shot++; if (!s.quiet) g.ping = 1.6;
      for (let i = 0; i < Math.min(3, s.pellets); i++) {
        const j = s.pellets > 1 ? .05 : .008, dx = a.dx + (Math.random() - .5) * j, dy = a.dy + (Math.random() - .5) * j, dz = a.dz + (Math.random() - .5) * j, l = Math.hypot(dx, dy, dz), h = match.trace(g, a.x, a.y, a.z, dx / l, dy / l, dz / l);
        rays.push({ x: a.x + dx / l * h.t, y: a.y + dy / l * h.t, z: a.z + dz / l * h.t, nx: h.nx, ny: h.ny, nz: h.nz, mat: h.mat, kind: h.target ? "body" : h.wall ? "wall" : "sky", dx: dx / l, dy: dy / l, dz: dz / l });
      }
      push("fire", { id: g.id, weapon: g.guns[g.gun].id, quiet: s.quiet, ox: a.x, oy: a.y, oz: a.z, rays, shot: g.shot, ads: g.ads });
    }
  }
  /** One server snapshot: score, clock and the own operator's real state. */
  function applyServerSnapshot(s) {
    latest = s; match.score[0] = s.alphaScore; match.score[1] = s.bravoScore; const left = match.seconds - match.tick * TICK; if (Math.abs(left - s.timeLeftSec) > 1.1) { match.tick = Math.round((match.seconds - s.timeLeftSec) / TICK); match.time = match.tick * TICK; }
    if (match.rules.id === "hardpoint") { if (match.zone !== s.hardpointIdx) { match.zone = s.hardpointIdx % world.manifest.hardpoints.length; match.zoneLeft = 45; push("zone", { index: match.zone }); } const owner = s.hardpointOwner - 1; if (owner !== match.owner && owner >= 0) push("capture", { team: owner }); match.owner = owner; }
    const self = s.combatants.find(p => p.id === id), here = new Set(s.combatants.map(p => p.id)); for (const [key, g] of ghosts) if (!here.has(key) && s.combatants.length > 1 && match.time - (g.missing ??= match.time) > 3) { ghosts.delete(key); match.list.splice(match.list.indexOf(g), 1); } else if (here.has(key)) g.missing = undefined;
    if (!self) return; me.team = teamOf(self); me.kills = self.kills; me.deaths = self.deaths; me.streak = self.streak; me.score = self.kills * 100; me.uav = self.flags & FLAG.uav ? Math.max(me.uav, 1) : 0;
    if (self.hp < me.hp) me.hurt = 0; me.hp = self.hp;
    if (self.hp > 0 && (!me.alive || own.deaths < 0)) { me.hp = self.hp; Object.assign(me, { alive: true, x: self.x, y: self.y, z: self.z, vx: 0, vy: 0, vz: 0, yaw: self.yaw, pitch: 0, shield: 0, slide: 0, mantle: 0, height: STAND, reloading: false, reload: 0, swap: 0, kp: 0, ky: 0 }); for (const g of me.guns) { g.mag = g.stats.mag; g.reserve = g.stats.reserve; } Object.assign(body, { x: self.x, y: self.y, z: self.z, vy: 0, grounded: true }); push("spawn", { id }); }
    own.deaths = self.deaths; if (own.deaths >= 0 && ready) { clearTimeout(timeout); ready(); ready = null; }
  }
  function onEvent(e) {
    const a = person(e.actor), t = person(e.target);
    if ((e.event === EVENT.hit || e.event === EVENT.head) && a && t) { const head = e.event === EVENT.head; push("hit", { id: a.id, target: t.id, damage: e.value, zone: head ? "head" : "upper", dead: t.hp - e.value <= 0, how: a.guns[a.gun].id, x: t.x, y: t.y + (head ? t.height - .15 : t.height * .7), z: t.z, fx: a.x, fz: a.z }); }
    else if (e.event === EVENT.kill && t) {
      const from = a ?? t; t.alive = false; t.hp = 0; t.killer = from.id; if (t === me) { me.ads = 0; me.respawn = dead = SPAWN_SECONDS; }
      push("kill", { id: from.id, target: t.id, weapon: a ? a.guns[a.gun].id : "fall", zone: e.value ? "head" : "upper", head: Boolean(e.value), self: from === t, revenge: false, streak: from.streak + 1, far: Math.hypot(t.x - from.x, t.z - from.z), air: false, first: false, vx: t.vx, vz: t.vz, fx: from.x, fz: from.z });
      if (from !== t) push("score", { id: from.id, points: e.value ? 125 : 100, reason: e.value ? "Headshot" : "Elimination" });
    } else if (e.event === EVENT.frag) push("explode", { x: e.x, y: e.y, z: e.z, owner: e.actor });
    else if (e.event === EVENT.streak && a) { a.uav = STREAKS[0].seconds; push("activate", { id: a.id, streak: "uav" }); }
    else if (e.event === EVENT.end) { match.finished = true; match.winner = match.rules.teams ? e.actor - 1 : e.actor; push("end", { winner: match.winner }); }
    else if (e.event === EVENT.roster) roster(e.roster);
    else if (e.event === EVENT.loadout && a && a !== me) { const primary = GUNS[e.target], secondary = GUNS[e.seq & 255]; if (primary && secondary) match.arm(a, { primary, secondary, builds: { [primary]: unpackBuild(primary, e.value), [secondary]: unpackBuild(secondary, e.seq >>> 8 & 0xfff) } }); a.look = e.operatorId; }
    else push("net", { packet: e });
  }
  function roster(list) { for (const p of list) { names.set(p.id, p.name); const g = person(p.id); if (g && g !== me) g.name = p.name; } }

  /** One 1/60 s tick. Call match.drain() afterwards, exactly as with a local match. */
  function step(command) {
    if (closed || !id) return; dead = Math.max(0, dead - TICK); me.respawn = dead;
    if (me.alive && command) { session.updateCommand({ ...command, utility: 0 }, body); commands[id] = command; } else delete commands[id];
    match.step(commands);
    for (const e of original()) {
      // Grenades and wounds are the server's call; its events replace these.
      if (e.type === "explode" || e.type === "spawn") continue; queue.push(e);
      if (e.type === "fire" && e.id === id) { const a = e.rays[0]; let dx = a.dx, dy = a.dy, dz = a.dz; if (e.rays.length > 1) { const c = Math.cos(me.pitch + me.kp); dx = -Math.sin(me.yaw + me.ky) * c; dy = Math.sin(me.pitch + me.kp); dz = -Math.cos(me.yaw + me.ky) * c; } Object.assign(shot, { ox: e.ox, oy: e.oy, oz: e.oz, dx, dy, dz }); session.shoot(shot); }
    }
    if (me.alive) {
      // Follow the reconciled body closely without passing on its corrections as jolts.
      const dx = body.x - me.x, dy = body.y - me.y, dz = body.z - me.z, off = dx * dx + dy * dy + dz * dz, k = off > 4 ? 1 : 1 - Math.exp(-TICK * (off > .25 ? 16 : 7)); me.x += dx * k; me.y += dy * (Math.abs(dy) > .5 ? k : k * .6); me.z += dz * k;
    }
    for (const p of session.sampleRemoteCombatants()) place(p);
  }
  const original = match.drain; match.drain = () => queue.splice(0);

  session = client.createFpsNetClient({
    url: url === undefined ? arcadeService(location.origin, import.meta.env?.VITE_ARCADE_SERVICE) ?? undefined : url ?? undefined, map, mode, room, spectate, team, playerName: String(profile.name || "Operator").slice(0, 20), operatorId: Number(profile.look) || 0,
    primary: wire(loadout.primary), secondary: wire(loadout.secondary), attachments: packBuild(loadout.builds[loadout.primary]), secondaryAttachments: packBuild(loadout.builds[loadout.secondary]),
    onWelcome(w) { id = w.playerId; me.id = id; me.team = match.rules.teams ? w.team - 1 : id; own.deaths = -1; me.alive = false; roster(w.roster); },
    onSnapshot: applyServerSnapshot, onEvent, onStatus(s) { if (s.state === "rejected") failed(new Error("The match server refused this loadout")); },
  });
  return first.then(() => ({
    match, step, applyServerSnapshot, client: session, get id() { return id; }, get ping() { return session.status.rttMs; }, get status() { return session.status.state; }, get snapshot() { return latest; },
    loadout(next) { const l = cleanLoadout(next); return session.loadout({ primary: wire(l.primary), secondary: wire(l.secondary), attachments: packBuild(l.builds[l.primary]), secondaryAttachments: packBuild(l.builds[l.secondary]) }) && (match.arm(me, l), true); },
    close() { if (closed) return; closed = true; clearTimeout(timeout); session.close(); },
  }), error => { clearTimeout(timeout); session.close(); throw error; });
}
