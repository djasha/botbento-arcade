// Translates a match and the theatre into what the HUD shows. The view object
// and its lists are reused, so a frame allocates nothing worth collecting.
import { Vector4 } from "three";
import { STREAKS, eyeOf } from "./sim.js";
import { FRAG, MELEE, WEAPONS, spreadOf } from "./weapons.js";
import { drop } from "./vehicles.js";
import { LOOKS } from "./operators.js";
import { botLook } from "../../../worker/fps-protocol.js";
import { finishName, watchedBy, watchTelemetry } from "./spectator.js";

// Positions are snapshots, never tracking tags on an enemy behind cover.
export function createPings(match, viewer, link, cue, now = () => performance.now()) {
  const marks = new Map(), active = [];
  let last = -Infinity;
  function put(owner, point) {
    if (!point) return marks.delete(owner);
    marks.set(owner, { ...point, owner, until: match.time + 12, screen: {} });
    cue?.(point.kind);
  }
  // Keep voice and network code out of the initial local game. An online
  // session normally already has this module loaded when it attaches.
  let relay, disposed = false;
  const ready = link && import("./comms.js").then(({pingRelay}) => {
    if (!disposed) relay = pingRelay(link,match,viewer,put);
  }).catch(() => {}); // Local pins also work during a disconnect.
  function tap() {
    const p = match.byId(viewer);
    if (!p?.alive || match.finished) return;
    const t = now(), danger = t - last <= 350;
    last = danger ? -Infinity : t;
    const a = match.aimOf(p);
    const hit = match.trace(p, a.x, a.y, a.z, a.dx, a.dy, a.dz, 300);
    const kind = danger || hit.target && match.enemies(p,hit.target) ? "danger" : hit.vehicle ? "vehicle" : "move";
    // A sky tap still gives a direction, with a waypoint on the ground.
    const miss = !hit.wall && !hit.target && hit.mannequin === -1;
    const d = miss ? 40 : Math.max(0,hit.t - .035);
    const x = a.x + a.dx*d, z = a.z + a.dz*d;
    const y = miss ? Math.max(0,match.world.collision.ground(x,100,z)) : a.y + a.dy*d;
    const old = marks.get(viewer);
    const clear = !danger && old?.until > match.time && Math.hypot(x-old.x,y-old.y,z-old.z) < .85;
    const point = clear ? null : { x,y,z,kind };
    put(viewer, point);
    if (relay) relay.send(point);
    else ready?.then(() => relay?.send(point));
  }
  function list() {
    active.length = 0;
    const me = match.byId(viewer);
    for (const [id,p] of marks) {
      const left = p.until - match.time;
      if (left <= 0 || match.finished || !me || match.byId(id)?.team !== me.team) { marks.delete(id); continue; }
      p.alpha = Math.min(1,left);
      p.distance = Math.round(Math.hypot(p.x-me.x, p.y-me.y-eyeOf(me.height), p.z-me.z));
      active.push(p);
    }
    return active;
  }
  return { tap, list, ready, dispose() { disposed = true; relay?.dispose(); relay = null; marks.clear(); } };
}

// Use clip coordinates before dividing by w so points behind the camera
// keep their bearing, including the instant they cross the camera plane.
const clip = new Vector4();
export function projectPing(p, camera, width, height, out = {}) {
  clip.set(p.x,p.y,p.z,1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  const cx = width/2, cy = height/2, w = Math.max(.0001,Math.abs(clip.w));
  const x = clip.x*cx/w;
  let y = -clip.y*cy/w;
  const behind = clip.w <= 0;
  if (behind && Math.abs(x)+Math.abs(y)<.01) y = cy;
  const limitX = Math.max(1,cx-(width<700?78:110));
  // The portrait HUD reserves the lower third for weapons and touch input.
  const bottom = width<700 && height>width && y>0 ? height*.4 : height*.19;
  const limitY = Math.max(1,cy-(height<520?84:bottom));
  const scale = Math.min(limitX/Math.abs(x), limitY/Math.abs(y));
  out.edge = behind || scale < 1;
  out.angle = out.edge ? Math.atan2(y,x) : 0;
  out.x = cx + x*(out.edge?scale:1);
  out.y = cy + y*(out.edge?scale:1);
  return out;
}

const TAG_RANGE = 46, ALLY_RANGE = 80, SIGHT = ALLY_RANGE + 16;
/** Outlines of walls and vehicles for the radar, as [x0, z0, x1, z1, ...]. */
export function radarWalls(manifest) {
  const out = [];
  for (const [cx, cy, cz, hx, hy, hz, yaw, kind, mat] of manifest.colliders) {
    if (kind || mat === 7 || cy + hy < 1 || cy - hy > 1.3 || Math.max(hx, hz) < .5 || hx > 40 || hz > 40) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (x, z) => [cx + x * c + z * s, cz - x * s + z * c], p = [at(-hx, -hz), at(hx, -hz), at(hx, hz), at(-hx, hz)];
    if (Math.min(hx, hz) < .2) out.push(...(hx > hz ? [...at(-hx, 0), ...at(hx, 0)] : [...at(0, -hz), ...at(0, hz)]));
    else for (let i = 0; i < 4; i++) out.push(...p[i], ...p[(i + 1) % 4]);
  }
  return new Float32Array(out);
}

// Snapshot the fatal shot before the attacker moves, changes loadout or leaves.
export function recap(e,k,p) {
  const enemy=k && k!==p;
  return {name:enemy?k.name:e.self && !["fall","gas"].includes(e.weapon)?"Yourself":"Environment",
    weapon:e.weapon, zone:e.head?"head":e.zone,
    distance:enemy?Math.round(e.far??Math.hypot(p.x-k.x,p.y-k.y,p.z-k.z)):null,
    id:enemy?k.id:null, finish:enemy?finishName(k.loadout?.camos?.[e.weapon]):""};
}

export function createFeed({ theatre, hud, settings, manifest }) {
  const pool = [], dots = [], marks = [], contacts=[], radar = { x: 0, z: 0, yaw: 0, scale: 6, walls: radarWalls(manifest), allies: [], enemies: [], zone: null }, at = { x: 0, y: 0 };
  // The map changes with the feed. Compile its outline once, before the first sweep.
  if (typeof Path2D !== "undefined") {
    const path=radar.wallPath=new Path2D(), w=radar.walls;
    for (let i=0;i<w.length;i+=4) { path.moveTo(w[i],w[i+1]); path.lineTo(w[i+2],w[i+3]); }
  }
  const mates=Array.from({length:3},()=>({name:"",hp:0,maxHp:100,alive:false,ride:false,returning:false,redeploy:0,dist:0}));
  const zone = { name: "", left: 0, owner: -1, contested: false, visible: false, x: 0, y: 0, distance: 0 }, ring = { x: 0, z: 0, r: 4, owner: -1, contested: false };
  const view = { me: 0, team: 0, mode: "tdm", ffa: false, time: 0, score: [0, 0], goal: 75, ranking: [], alive: true, hp: 100, weapon: { id: "", name: "", mag: 0, size: 1, reserve: 0, reloading: 0 }, other: { id: "m9" }, frags: 0, streak: 0, banked: [0, 0, 0], tags: [], spread: 20, ads: 0, scoped: false,
    onTarget: null, zone: null, radar: null, squad: [], uav: 0, shield: 0, overclock: 0, mantle: false, killer: null, respawn: 0, fps: null, ping: null, device: null, numbers: true, still: false, end: null, grenades: [], mending: false, above: 0, climb: 0,
    get matchTime() { return theatre.match.time; },
    range(a, b) { const p = theatre.match.byId(a), q = theatre.match.byId(b); return p && q ? Math.hypot(p.x-q.x, p.y-q.y, p.z-q.z) : undefined; },
    bearing(id, x, z) { const e = theatre.match.byId(id), q = e?.alive ? theatre.actors.get(id)?.pose ?? e : null; return bearing(q?.x ?? x, q?.z ?? z, theatre.ear); } };
  const stance = { ads: 0, bloom: 0, speed: 0, air: false, crouch: false };
  const flight = { id: null, y: 0 };
  const watched = {}, operatorOf = p => LOOKS[theatre.actors.get(p.id)?.pose.look ?? p.look ?? botLook(p.id)]?.name ?? "";
  let rank = 0, scan = 0, width = 1, height = 1, frames = 0, elapsed = 0, fps = 60, seen = new Map();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(([e]) => { width = e.contentRect.width; height = e.contentRect.height; });
  observer?.observe(hud.el); width = hud.el.clientWidth || innerWidth; height = hud.el.clientHeight || innerHeight;

  function update(dt, extra = {}) {
    const match = theatre.match, id = theatre.viewer, p = match.byId(id); if (!p) return;
    const g = p.guns[p.gun], s = g.stats, o = p.guns[1 - p.gun], teams = match.rules.teams, pose = theatre.actors.get(id)?.pose, camera = extra.camera, v = view;
    frames++; elapsed += dt; if (elapsed > .5) { fps = frames / elapsed; frames = elapsed = 0; }
    v.chute = p.chute ? Math.max(0,Math.round(drop(p,match.world.collision))) : null;
    v.finish = theatre.finish;
    v.pings = radar.pings = theatre.activePings;
    if (v.pings?.length) for (const ping of v.pings) projectPing(ping,camera,width,height,ping.screen);
    // Online only the pose of a vehicle arrives, so the climb is read from its height, whoever flies it.
    if (p.ride?.air) {
      const {id:hull,x,y,z}=p.ride, rate=dt>0 && flight.id===hull?Math.max(-8,Math.min(8,(y-flight.y)/dt)):0;
      v.climb=flight.id===hull?v.climb+(rate-v.climb)*(1-Math.exp(-dt*6)):0; flight.id=hull; flight.y=y;
      v.above=Math.max(0,y-Math.max(0,match.world.collision.ground(x,y,z,.24,.3,false)));
    } else flight.id=null;
    v.ride=p.ride; v.seat=p.seat; v.near=match.fleet.nearby(p);
    v.me = id; v.team = p.team; v.mode = match.directoryMode ?? match.mode; v.ffa = !teams; v.time = match.remaining(); v.score = match.score; v.goal = match.goal; v.alive = p.alive; v.hp = p.hp; v.maxHp=p.maxHp??100; v.knife=p.knife; v.frags = p.frags; v.streak = p.streak; v.banked = p.banked; v.ads = pose?.ads ?? p.ads; v.scoped = theatre.scope > .5;
    v.uav = p.uav; v.shield = p.shield; v.overclock = p.overclock; v.respawn = Math.max(0, p.respawn); v.fps = settings.overlay ? fps : null; v.ping = settings.overlay && extra.ping != null ? extra.ping : null; v.device = extra.device ?? null; v.numbers = settings.numbers !== false; v.still = settings.motion === false; v.end = extra.end ?? null; v.online = Boolean(extra.online); v.rtt = extra.ping; v.lost = Boolean(extra.lost); v.telemetry = extra.telemetry ?? null; v.reconnect = extra.reconnect ?? null; v.voice = extra.voice ?? null; v.coach = extra.coach ?? null; v.scoreboard = extra.scoreboard;
    const w = v.weapon; w.id = g.id; w.name = s.name; w.mag = g.mag; w.size = s.mag; w.reserve = g.reserve; w.reloading = pose?.reload ?? 0; v.other.id = o.id;
    if (v.alive) v.killer=null;
    else if (extra.killer) v.killer=extra.killer;
    else if (!v.killer && p.killer!=null && p.killer!==id) {
      // Ranked runs and late joins may only have the actor snapshot.
      const k=match.byId(p.killer);
      if (k) v.killer=recap({weapon:k.guns[k.gun].id},k,p);
    }
    if (v.killer && v.killer.operator===undefined) { const k=v.killer.id==null?null:match.byId(v.killer.id); v.killer.operator=k?operatorOf(k):""; }
    // The spectator camera says who it follows; a dead or departed one shows nothing.
    const spy=watchedBy(match.world.collision), them=spy?.id!=null?match.byId(spy.id):null;
    v.watch=them?.alive?watchTelemetry(them,{operator:operatorOf(them),mode:spy.mode,health:match.terms?.health},watched):null;
    if ((rank -= dt) <= 0) { rank = .2; v.ranking = match.ranking(v.ranking); }
    stance.ads = p.ads; stance.bloom = p.bloom; stance.speed = p.slide > 0 ? 0 : p.speed; stance.air = !p.grounded && p.air > .06; stance.crouch = p.crouch;
    const cone = spreadOf(s, stance), tanHalfHeight=Math.tan(camera.fov*Math.PI/360);
    v.spread = Math.min(height * .2, Math.tan(cone * Math.PI / 180) / tanHalfHeight * height / 2 + 3);
    // What is under the crosshair, and which names may show: checked 12 times a second.
    if ((scan -= dt) <= 0 && p.alive) {
      scan = 1 / 12;
      const a = match.aimOf(p), h = match.trace(p, a.x, a.y, a.z, a.dx, a.dy, a.dz, p.knife?MELEE.range:s.falloff[1]);
      v.onTarget = h.ally || h.target && !match.enemies(p,h.target) ? "ally" : h.target ? "enemy" : null;
      v.aimed = h.target?.id ?? -1;
      v.mantle = p.grounded && !p.mantle && a.dy > -.5 && Boolean(match.world.collision.ledge(p.x, p.y, p.z, -Math.sin(p.yaw), -Math.cos(p.yaw), .6));
      // Only names that can show need a sight line. The margin covers a scan's worth of movement at any speed.
      const ear = theatre.ear;
      for (const e of match.list) if (e !== p && e.alive && e.team===p.team) {
        const dx = e.x - ear.x, dz = e.z - ear.z;
        seen.set(e.id, dx*dx + dz*dz < SIGHT*SIGHT && match.world.collision.clear(ear.x, ear.y, ear.z, e.x, e.y + eyeOf(e.height), e.z));
      }
    }
    grenadeThreats(match, p, theatre.ear, v.grenades); v.mending = theatre.mending;
    v.crosshair=theatre.hands.inspecting?"off":settings.crosshair;
    v.tags.length = 0;
    for (const e of match.list) {
      if (e === p || !e.alive) continue; const ally = teams && e.team === p.team; if (!ally && v.aimed !== e.id) continue;
      const q = theatre.actors.get(e.id)?.pose; if (!q) continue; const d = Math.hypot(q.x - theatre.ear.x, q.z - theatre.ear.z); if (d > TAG_RANGE && !ally || d > ALLY_RANGE) continue;
      if (!theatre.project(q.x, q.y + (q.height ?? 1.8) + .28, q.z, width, height, at) || at.x < -40 || at.x > width + 40 || at.y < -20 || at.y > height + 20) continue;
      const n = v.tags.length, t = pool[n] ??= {}; t.id = e.id; t.x = at.x; t.y = at.y; t.name = e.name; t.ally = ally; t.hidden = ally && !seen.get(e.id); t.alpha = ally ? (t.hidden ? .5 : .95) * (1 - v.ads * .55) : .95; v.tags.push(t);
    }
    v.battle=match.ring;
    if (match.br && match.ring) {
      const { x, z, radius } = match.ring;
      v.outside = p.alive ? Math.max(0, Math.ceil(Math.hypot(x-p.x, z-p.z) - radius)) : 0;
      v.zone = null;
      ring.x = x; ring.z = z; ring.r = radius; ring.owner = -1; ring.contested = false;
      radar.zone = ring;
    } else if (v.mode === "hardpoint" && manifest.hardpoints[match.zone]) {
      const h = manifest.hardpoints[match.zone];
      zone.name = h.name; zone.left = match.zoneLeft; zone.owner = match.owner; zone.contested = match.contested; zone.distance = Math.hypot(h.p[0] - p.x, h.p[2] - p.z);
      zone.visible = Boolean(theatre.project(h.p[0], h.p[1] + 2.4, h.p[2], width, height, at));
      zone.x = Math.min(width - 60, Math.max(60, at.x)); zone.y = Math.min(height - 120, Math.max(90, at.y)); v.zone = zone; ring.x = h.p[0]; ring.z = h.p[2]; ring.r = h.r; ring.owner = match.owner; ring.contested = match.contested; radar.zone = ring;
    } else v.zone = radar.zone = null;
    radar.call=extra.radio;
    radar.vehicles=match.vehicles;
    radar.side=teams?p.team:id;
    radar.ride=p.ride;
    radar.battle=!!v.battle;
    radar.scale=v.battle?3:6;
    radar.halfFov=Math.atan(tanHalfHeight*(camera.aspect||width/height));
    radar.x = pose?.x ?? p.x; radar.z = pose?.z ?? p.z; radar.yaw = theatre.ear.yaw;
    const roster=match.br && (match.ring?.squadSize??match.squadSize)>1;
    let count=0, n=0, m=0;
    if (teams) for (let i=0;i<match.list.length;i++) {
      const e=match.list[i];
      if(e===p || e.team!==p.team) continue;
      // Keep seats stable through a death or a ride, even when the radar dot disappears.
      if (roster && count<mates.length && !e.away) {
        const mate=mates[count];
        mate.name=e.name; mate.alive=e.alive; mate.hp=e.alive?e.hp:0; mate.maxHp=e.maxHp||v.maxHp;
        mate.ride=!!(e.alive && e.ride);
        // Directory snapshots send waitTicks only to the viewer. Never invent a teammate's clock.
        mate.returning=!!(!e.alive && !e.eliminated && v.battle?.active && (e.remote || e.respawn>0));
        mate.redeploy=mate.returning && e.respawn>0 ? Math.ceil(e.respawn) : 0;
        const dx=e.x-p.x, dy=e.y-p.y, dz=e.z-p.z;
        mate.dist=Math.round(Math.sqrt(dx*dx+dy*dy+dz*dz));
        v.squad[count++]=mate;
      }
      if (e.uav>v.uav) v.uav=e.uav;
      if (!e.alive || e.ride) continue;
      const q = theatre.actors.get(e.id)?.pose ?? e, d = dots[n] ??= {};
      d.x=q.x; d.z=q.z; d.yaw=q.yaw; radar.allies[n++]=d;
    }
    v.squad.length=count;
    radar.allies.length=n;
    theatre.fx.support(v.uav>0,p);
    const targets=match.radar(p,contacts);
    for(let i=0;i<targets.length;i++) {
      const e=targets[i];
      if(e.ride) continue;
      const d=marks[m] ??= {};
      d.x=e.x; d.z=e.z; radar.enemies[m++]=d;
    }
    radar.enemies.length=m;
    v.radar=radar;
    hud.update(v, dt);
  }
  return { update, view, dispose() { observer?.disconnect(); } };
}
/** Bearing of a hit relative to the view, clockwise in radians. */
function bearing(x, z, ear) { const b = Math.atan2(-(x - ear.x), -(z - ear.z)); return Math.atan2(Math.sin(ear.yaw - b), Math.cos(ear.yaw - b)); }
export const hitAngle = (e, ear) => bearing(e.fx, e.fz, ear);
/** Live enemy frags that would hurt `p` if they went off now, nearest first. Reuses the objects in `out`. */
export function grenadeThreats(match, p, ear, out = []) {
  const pool = out.pool ??= []; out.length = 0;
  if (!p.alive) return out;
  for (const f of match.frags) {
    if (f.kind || f.utility && f.utility !== "frag" || !(f.fuse > 0) || f.owner === p.id) continue;
    if (match.rules.teams && match.byId(f.owner)?.team === p.team) continue;
    const distance = Math.hypot(f.x - p.x, f.y - p.y - .9, f.z - p.z); if (distance > FRAG.radius) continue;
    const g = pool[out.length] ??= {}; g.angle = bearing(f.x, f.z, ear); g.distance = distance; g.fuse = f.fuse; out.push(g);
  }
  // A handful at most, in place.
  for (let i = 1; i < out.length; i++) { const g = out[i]; let j = i; for (; j && out[j - 1].distance > g.distance; j--) out[j] = out[j - 1]; out[j] = g; }
  return out;
}
export { STREAKS, WEAPONS };
