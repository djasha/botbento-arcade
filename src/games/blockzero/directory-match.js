import { mapWorld } from "./maps/registry.js";
// Directory rooms use the 30 Hz snapshot protocol. The renderer still runs its
// 120 Hz view weapon, movement and effects. Only the room awards hits and kills.
import { matchTerms } from "./rules.js";
import { modes } from "../../../worker/fps-room.js";
import { createFpsNetClient } from "./net.js";
import { createVoiceController } from "./comms.js";
import { TICK_RATE, EVENTS as E, FLAGS as F, hitZoneName, OPERATORS } from "../../../worker/fps-protocol.js";
import { createMatch, STAND, CROUCH, SLIDE, TICK } from "./sim.js";
import { GUNS, cleanLoadout, packBuild, unpackBuild } from "./weapons.js";

function build(loadout, operatorId) {
  const { primary, secondary, builds } = cleanLoadout(loadout);
  return { primary: GUNS.indexOf(primary), secondary: GUNS.indexOf(secondary),
    attachments: packBuild(builds[primary]), secondaryAttachments: packBuild(builds[secondary]), operatorId };
}

export function createDirectorySession({ world, profile, ...options }) {
  let { mode, spectate } = options;
  let terms=matchTerms(options.rules,mode,modes[mode]), kits=new Map();
  const makeMatch = () => createMatch({ world, mode: mode === "domination" ? "hardpoint" : mode,
    online: true, passive: true, roster: [], rules:options.rules, goal: terms.goal });
  let match=makeMatch(), rotating=false;
  match.directoryMode = mode;
  const stride=Math.round(1/(TICK_RATE*TICK));
  let prediction, phase=0;
  const input={}, commands = {}, names = new Map();
  let player = 0, started = false, done = false, link, voice, timeout;
  return new Promise((resolve, reject) => {
    function close() {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      voice?.destroy();
      link?.close();
    }
    function lost() {
      if (done) return;
      close();
      if (!started) reject(new Error("Could not join the match"));
      else session.onlost?.();
    }
    function event(e) {
      const p = match.byId(e.actor), t = match.byId(e.target);
      const zone = hitZoneName(e.zone);
      const weapon = p?.guns[p.gun]?.id ?? "frag";
      if (e.event === E.ROSTER_UPDATE) roster(e.roster);
      if (e.event===E.LOADOUT) {
        const primary=GUNS[e.target], secondary=GUNS[e.seq&255];
        if (!primary || !secondary) return;
        const kit={primary,secondary,builds:{[primary]:unpackBuild(primary,e.value),[secondary]:unpackBuild(secondary,(e.seq>>>8)&4095)},
          camos:e.actor===player?profile.loadout.camos:{}};
        kits.set(e.actor,kit);
        if (p) {
          match.arm(p,kit); p.gun=+(terms.weapons==="pistols"); p.knife=terms.weapons==="knives";
          p.reloading=false; p.swap=p.burst=0; p.look=e.operatorId;
        }
      }
      if (e.event===E.RELOAD && p && p.remote) {
        p.reloading=true; p.reload=p.reloadFor=e.value/30;
        match.events.push({type:"reload",id:p.id,weapon,phase:"start"});
      }
      if ((e.event === E.HEADSHOT || e.event === E.HIT_CONFIRM) && t) {
        t.hurt = 0; t.engaged=true;
        match.events.push({ type: "hit", id: e.actor, target: t.id, damage: e.value, zone, how: weapon,
          x: t.x, y: t.y + t.height * (zone === "head" ? .93 : zone==="lower"?.3:.62), z: t.z, fx: p?.x ?? t.x, fz: p?.z ?? t.z });
      }
      if (e.event === E.KILL && t) {
        t.respawn = match.br ? 0 : terms.respawn; t.killer = p?.id;
        match.events.push({ type: "kill", id: p?.id ?? t.id, target: t.id, weapon, zone, head: !!e.value, vx:t.vx,vz:t.vz,fx:p?.x??t.x,fz:p?.z??t.z,
          first:e.first, slide:e.slide, air:e.air || e.slide, long:e.long,
          self: !p || p === t, streak: e.streak || (p?.streak ?? 0) + 1 });
        t.alive=false; t.hp=0;
        if (p && p!==t) {
          const points=e.value?125:100;
          // MATCH_END can arrive before the snapshot with the final XP.
          p.score+=points;
          match.events.push({type:"score",id:p.id,points,reason:e.value?"Headshot":"Elimination"});
        }
      }
      if (e.event===E.ASSIST && p) {
        p.assists++; p.score+=e.value;
        match.events.push({type:"score",id:e.actor,points:e.value,reason:"Assist"});
      }
      if (e.event===E.SQUAD_WIPE) {
        for (const q of match.list) if (q.team===e.seq) q.score+=e.value;
        match.events.push({type:"squadWipe",id:e.actor,team:e.seq,target:e.target,points:e.value});
        if (match.byId(player)?.team===e.seq) match.events.push({type:"score",id:player,reason:"Squad wipe",points:e.value});
      }
      if (e.event===E.REDEPLOY_CUT && e.actor===player) match.events.push({type:"redeployCut",id:player,seconds:e.value});
      if (e.event===E.RESURGENCE_DISABLED) match.events.push({type:"resurgenceDisabled"});
      if ([E.FRAG_EXPLODE, E.FLASH_DETONATE, E.SMOKE_DEPLOY].includes(e.event)) {
        match.events.push({ type: e.event === E.FRAG_EXPLODE ? "explode" : e.event === E.FLASH_DETONATE ? "flash" : "smoke",
          owner: e.actor, x: e.x, y: e.y, z: e.z });
      }
      if (e.event === E.ABILITY_EVENT) match.events.push({ ...e, type: "ability", id: e.actor, name: OPERATORS[e.operatorId]?.ability });
      if (e.event === E.MATCH_END) {
        match.finished = true;
        match.winner = match.br ? e.actor : match.rules.teams ? e.actor - 1 : e.actor;
        match.events.push({ type: "end", winner: match.winner });
      }
    }
    function roster(rows) {
      names.clear();
      for (const p of match.list) if (!rows.some(r=>r.id===p.id)) { p.alive=false; kits.delete(p.id); }
      for (const r of rows) names.set(r.id, r.name);
    }
    function snapshot(s) {
      match.score[0] = s.alphaScore; match.score[1] = s.bravoScore;
      match.seconds = match.time + s.timeLeftSec;
      match.zone = s.hardpointIdx; match.owner = s.hardpointOwner - 1;
      match.ring = s.ring;
      if (s.ring?.squadSize) match.squadSize=s.ring.squadSize;
      match.zoneLeft = 45 - (terms.seconds - s.timeLeftSec) % 45;
      for (const row of s.combatants) {
        let p = match.byId(row.id);
        const mine = row.id === player;
        if (!p) {
          p = match.combatant(row.id, { name: names.get(row.id), team: row.team - 1, bot: !!(row.flags & F.isBot),
            loadout: kits.get(row.id) ?? (mine ? profile.loadout : { primary: GUNS[row.weapon] }) });
          p.remote = !mine;
        }
        p.bot = !!(row.flags & F.isBot);
        p.name = names.get(row.id) ?? "Operator " + row.id;
        p.team = match.br ? row.team || row.id : match.rules.teams ? row.team - 1 : row.id;
        p.look = row.operatorId;
        const alive = !!(row.flags & F.alive);
        if (alive && (!p.alive || p.deaths !== row.deaths)) {
          match.spawn(p);
          Object.assign(p, { x: row.x, y: row.y, z: row.z, spawnX:row.x,spawnY:row.y,spawnZ:row.z,yaw: row.yaw, pitch: row.pitch, shield: 0 });
          if (mine) {
            phase=0;
            prediction={x:row.x,y:row.y,z:row.z,vy:0,grounded:!match.br || row.y<1};
            p.networkMotion=interpolate;
          }
        }
        p.alive = alive; p.hp = row.hp; p.kills = row.kills; p.deaths = row.deaths;
        p.streak = row.streak; p.score = Math.max(p.score,row.kills*100); p.ping = row.flags & F.uav ? .2 : 0;
        if (mine && s.ring?.phase) {
          p.respawn=s.ring.waitTicks/TICK_RATE;
          p.eliminated=!alive && !s.ring.waitTicks;
          p.score=s.ring.score; p.assists=s.ring.assists;
        }
        if (!mine && row.weapon !== 4 && GUNS[row.weapon] && GUNS[row.weapon] !== p.guns[0].id) match.arm(p, { primary: GUNS[row.weapon] });
        const slot = +(row.weapon === 4);
        if (!mine) { p.gun = slot; p.knife=row.weapon===15; }
        if (!mine || (!p.reloading && p.firing <= 0)) p.guns[slot].mag = row.ammo;
      }
      if (link.status.state === "spectating") session.spectate = true;
      if (started && !player && session.spectate && !match.byId(session.id)?.alive) {
        session.id = match.list.find(p => p.alive)?.id ?? session.id;
      }
      if ((!started || rotating) && match.list.length) {
        session.id = !player ? (match.list.find(p => p.alive) ?? match.list[0]).id : player;
        if (!match.byId(session.id)) return;
        match.drain();
        if (rotating) { rotating=false; session.onround?.(); }
        else { started = true; clearTimeout(timeout); resolve(session); }
      }
    }
    // The room and predictor integrate once at 30 Hz. Only interpolate the
    // displayed body at 120 Hz, keeping aim and weapon handling at view rate.
    const target={};
    function interpolate(p,dt) {
      // Latch one destination per input tick. Snapshot arrivals between view
      // frames must not restart the interpolation or change the walking speed.
      if (!phase) Object.assign(target,prediction);
      const {x,y,z}=target;
      const k=Math.hypot(x-p.x,y-p.y,z-p.z)>1.5?1:1/(stride-phase);
      phase=(phase+1)%stride;
      p.vx=(x-p.x)*k/dt; p.vz=(z-p.z)*k/dt;
      p.speed=Math.hypot(p.vx,p.vz); p.vy=target.vy;
      p.x+=(x-p.x)*k; p.y+=(y-p.y)*k; p.z+=(z-p.z)*k;
      p.grounded=target.grounded; p.crouch=!!target.crouch;
      p.slide=(target.slide||0)/TICK_RATE;
      p.height=p.slide?SLIDE:p.crouch?CROUCH:STAND;
    }
    function step(cmd) {
      const me = match.byId(player);
      const before = match.events.length;
      if (me?.alive && !session.spectate) {
        cmd??={yaw:me.yaw,pitch:me.pitch,buttons:0,slot:-1,streak:-1};
        commands[player]=cmd;
        Object.assign(input,cmd);
        input.slot=me.knife?2:me.gun;
        if (me.knife) input.buttons=(cmd.buttons&~3)|(cmd.buttons&1?128:0);
        link.updateCommand(input,prediction,phase===0);
      } else delete commands[player];
      match.step(commands);
      match.frags.length = 0;
      if (me?.alive && cmd) {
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
        const rise=row.y-p.y;
        p.vx = (row.x-p.x)/TICK; p.vz = (row.z-p.z)/TICK;
        p.speed = Math.min(10, Math.hypot(p.vx,p.vz));
        p.x = row.x; p.y = row.y; p.z = row.z; p.yaw = row.yaw; p.pitch = row.pitch;
        if (p.alive && p.reloading && (p.reload-=TICK)<=0) {
          p.reloading=false; match.events.push({type:"reload",id:p.id,weapon:p.guns[p.gun].id,phase:"end"});
        }
        if (p.alive && !p.slide && row.flags & F.slide) match.events.push({type:"slide",id:p.id});
        if (p.alive && !p.slide && p.speed>1 && Math.abs(rise)<.15) {
          p.stride=(p.stride??0)+p.speed*TICK;
          if (p.stride>1.75) {p.stride=0;match.events.push({type:"step",id:p.id,x:p.x,y:p.y,z:p.z,loud:p.speed/8});}
        }
        p.crouch = !!(row.flags & F.crouch); p.slide = row.flags & F.slide ? .5 : 0;
        p.height = p.slide ? SLIDE : p.crouch ? CROUCH : STAND;
        p.ads = +(!!(row.flags & F.ads)); p.sprint = +(p.speed > 6.2);
        if (row.flags & F.firing && !p.firing && p.alive) {
          const a=match.aimOf(p),hit=world.collision.raycast(a.x,a.y,a.z,a.dx,a.dy,a.dz,150),d=hit?.t??150;
          const ray={...a,...hit,kind:hit?"wall":"sky",t:d,x:a.x+d*a.dx,y:a.y+d*a.dy,z:a.z+d*a.dz};
          match.events.push({ type: "fire", id: p.id, weapon: p.guns[p.gun].id, ox: p.x, oy: p.y+p.height-.17,
            oz: p.z, rays: [ray], quiet:p.guns[p.gun].stats.quiet, shot: 0, ads: p.ads, mag: row.ammo });
        }
        p.firing = row.flags & F.firing ? .08 : 0;
      }
    }
    const session = { get observer(){return !player;}, get match(){return match;}, step, close, spectate, managed: true, id: 0,
      get link() { return link; }, get voice() { return voice; },
      get ping() { return link.status.rttMs; }, get status() { return link.status.state; },
      loadout(next, look) { return link.loadout(build(next, look)); },
    };
    link = createFpsNetClient({ ...options, manualTicks:true, ...build(profile.loadout, Number(profile.look) || 0),
      onWelcome(w) {
        if (match.finished || w.mapId!==world.id || w.mode!==mode) {
          rotating=started; kits.clear(); world=mapWorld(w.mapId); mode=w.mode;
          terms=matchTerms(options.rules,mode,modes[mode]);
          match=makeMatch(); match.directoryMode=mode;
        }
        session.spectate=!w.playerId;
        player=w.playerId; roster(w.roster);
      }, onSnapshot: snapshot, onEvent: event,
      onStatus({ state }) { if (state === "rejected" || state === "ended") lost(); },
    });
    if (!spectate && options.voiceMode !== "off" && typeof window!=="undefined") voice = createVoiceController({ net: link });
    timeout = setTimeout(lost, 20000);
  });
}
