// Directory rooms use the 30 Hz snapshot protocol. The renderer still runs its
// 120 Hz view weapon, movement and effects. Only the room awards hits and kills.
import { modes } from "../../../worker/fps-room.js";
import { createFpsNetClient } from "./net.js";
import { createVoiceController } from "./comms.js";
import { EVENTS as E, FLAGS as F, HIT_ZONE, OPERATORS } from "../../../worker/fps-protocol.js";
import { createMatch, STAND, CROUCH, SLIDE, TICK } from "./sim.js";
import { GUNS, cleanLoadout, packBuild } from "./weapons.js";

function build(loadout, operatorId) {
  const { primary, secondary, builds } = cleanLoadout(loadout);
  return { primary: GUNS.indexOf(primary), secondary: GUNS.indexOf(secondary),
    attachments: packBuild(builds[primary]), secondaryAttachments: packBuild(builds[secondary]), operatorId };
}

export function createDirectorySession({ world, profile, ...options }) {
  const { mode, spectate } = options;
  const match = createMatch({ world, mode: mode === "br" ? "ffa" : mode === "domination" ? "hardpoint" : mode,
    online: true, passive: true, roster: [], goal: modes[mode].goal });
  match.directoryMode = mode;
  const prediction = {}, commands = {}, names = new Map();
  let player = 0, started = false, done = false, pending, link, voice, timeout;
  return new Promise((resolve, reject) => {
    function close() {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      voice?.destroy();
      link?.close();
    }
    function lost() {
      if (done || match.finished) return;
      close();
      if (!started) reject(new Error("Could not join the match"));
      else session.onlost?.();
    }
    function event(e) {
      const p = match.byId(e.actor), t = match.byId(e.target);
      const zone = e.zone === HIT_ZONE.HEAD ? "head" : e.zone === HIT_ZONE.LIMB ? "lower" : "upper";
      const weapon = p?.guns[p.gun]?.id ?? "frag";
      if (e.event === E.ROSTER_UPDATE) roster(e.roster);
      if (e.event === E.LOADOUT && p && p.id === player && pending) { match.arm(p, pending); pending = null; }
      if ((e.event === E.HEADSHOT || e.event === E.HIT_CONFIRM) && t) {
        t.hurt = 0;
        match.events.push({ type: "hit", id: e.actor, target: t.id, damage: e.value, zone, how: weapon,
          x: t.x, y: t.y + t.height * (zone === "head" ? .93 : .62), z: t.z, fx: p?.x ?? t.x, fz: p?.z ?? t.z });
      }
      if (e.event === E.KILL && t) {
        t.respawn = 3; t.killer = p?.id;
        match.events.push({ type: "kill", id: p?.id ?? t.id, target: t.id, weapon, zone, head: !!e.value,
          self: !p || p === t, streak: (p?.streak ?? 0) + 1 });
      }
      if ([E.FRAG_EXPLODE, E.FLASH_DETONATE, E.SMOKE_DEPLOY].includes(e.event)) {
        match.events.push({ type: e.event === E.FRAG_EXPLODE ? "explode" : e.event === E.FLASH_DETONATE ? "flash" : "smoke",
          owner: e.actor, x: e.x, y: e.y, z: e.z });
      }
      if (e.event === E.ABILITY_EVENT) match.events.push({ ...e, type: "ability", id: e.actor, name: OPERATORS[e.operatorId]?.ability });
      if (e.event === E.MATCH_END) {
        match.finished = true;
        match.winner = match.rules.teams ? e.actor - 1 : e.actor;
        match.events.push({ type: "end", winner: match.winner });
      }
    }
    function roster(rows) {
      names.clear();
      for (const r of rows) names.set(r.id, r.name);
    }
    function snapshot(s) {
      match.score[0] = s.alphaScore; match.score[1] = s.bravoScore;
      match.seconds = match.time + s.timeLeftSec;
      match.zone = s.hardpointIdx; match.owner = s.hardpointOwner - 1;
      match.ring = s.ring;
      match.zoneLeft = 45 - (modes[mode].seconds - s.timeLeftSec) % 45;
      for (const row of s.combatants) {
        let p = match.byId(row.id);
        const mine = row.id === player;
        if (!p) {
          p = match.combatant(row.id, { name: names.get(row.id), team: row.team - 1, bot: !!(row.flags & F.isBot),
            loadout: mine ? profile.loadout : { primary: GUNS[row.weapon] } });
          p.remote = !mine;
        }
        p.bot = !!(row.flags & F.isBot);
        p.name = names.get(row.id) ?? "Operator " + row.id;
        p.team = match.rules.teams ? row.team - 1 : row.id;
        p.look = row.operatorId;
        const alive = !!(row.flags & F.alive);
        if (alive && (!p.alive || p.deaths !== row.deaths)) {
          match.spawn(p);
          Object.assign(p, { x: row.x, y: row.y, z: row.z, yaw: row.yaw, pitch: row.pitch, shield: 0 });
          if (mine) Object.assign(prediction, { x: row.x, y: row.y, z: row.z, vy: 0, grounded: true });
        }
        p.alive = alive; p.hp = row.hp; p.kills = row.kills; p.deaths = row.deaths;
        p.streak = row.streak; p.score = row.kills * 100; p.ping = row.flags & F.uav ? .2 : 0;
        if (!mine && row.weapon !== 4 && GUNS[row.weapon] && GUNS[row.weapon] !== p.guns[0].id) match.arm(p, { primary: GUNS[row.weapon] });
        const slot = +(row.weapon === 4);
        if (!mine) p.gun = slot;
        if (!mine || (!p.reloading && p.firing <= 0)) p.guns[slot].mag = row.ammo;
      }
      if (link.status.state === "spectating") session.spectate = true;
      if (started && session.spectate && !match.byId(session.id)?.alive) {
        session.id = match.list.find(p => p.alive)?.id ?? session.id;
      }
      if (!started && match.list.length) {
        session.id = session.spectate ? (match.list.find(p => p.alive) ?? match.list[0]).id : player;
        if (!match.byId(session.id)) return;
        started = true; clearTimeout(timeout); match.drain(); resolve(session);
      }
    }
    function step(cmd) {
      const me = match.byId(player);
      const before = match.events.length;
      if (me && cmd) { link.updateCommand(cmd, prediction); commands[player] = cmd; }
      else delete commands[player];
      match.step(commands);
      match.frags.length = 0;
      if (me?.alive) {
        const d = (me.x-prediction.x)**2 + (me.y-prediction.y)**2 + (me.z-prediction.z)**2;
        const weight = d > 2.25 ? 1 : .065;
        me.x += (prediction.x-me.x)*weight; me.y += (prediction.y-me.y)*weight; me.z += (prediction.z-me.z)*weight;
        for (let i = before; i < match.events.length; i++) {
          const e = match.events[i];
          if (e.type === "fire" && e.id === player) {
            const ray = e.rays[0];
            link.shoot({ ox: e.ox, oy: e.oy, oz: e.oz, dx: ray.dx, dy: ray.dy, dz: ray.dz });
          }
        }
      }
      for (const row of link.sampleRemoteCombatants()) {
        const p = match.byId(row.id);
        if (!p || !p.remote) continue;
        p.vx = (row.x-p.x)/TICK; p.vz = (row.z-p.z)/TICK;
        p.speed = Math.min(10, Math.hypot(p.vx,p.vz));
        p.x = row.x; p.y = row.y; p.z = row.z; p.yaw = row.yaw; p.pitch = row.pitch;
        p.crouch = !!(row.flags & F.crouch); p.slide = row.flags & F.slide ? .5 : 0;
        p.height = p.slide ? SLIDE : p.crouch ? CROUCH : STAND;
        p.ads = +(!!(row.flags & F.ads)); p.sprint = +(p.speed > 6.2);
        if (row.flags & F.firing && !p.firing && p.alive) {
          match.events.push({ type: "fire", id: p.id, weapon: p.guns[p.gun].id, ox: p.x, oy: p.y+p.height-.17,
            oz: p.z, rays: [], shot: 0, ads: p.ads, mag: row.ammo });
        }
        p.firing = row.flags & F.firing ? .08 : 0;
      }
    }
    const session = { match, step, close, spectate, managed: true, id: 0,
      get link() { return link; }, get voice() { return voice; },
      get ping() { return link.status.rttMs; }, get status() { return link.status.state; },
      loadout(next, look) { if (link.loadout(build(next, look))) pending = cleanLoadout(next); },
    };
    link = createFpsNetClient({ ...options, ...build(profile.loadout, Number(profile.look) || 0),
      onWelcome(w) { player = w.playerId; roster(w.roster); }, onSnapshot: snapshot, onEvent: event,
      onStatus({ state }) { if (state === "rejected" || state === "ended") lost(); },
    });
    if (!spectate && options.voiceMode !== "off") voice = createVoiceController({ net: link });
    timeout = setTimeout(lost, 20000);
  });
}
