import { avoid } from "./vehicles.js";
// Bot decisions. Every bot perceives through line of sight, field of view and
// hearing, reacts after a delay, and aims with human-like error. Bots issue the
// same commands as a player, so they obey the same movement and weapon rules.
export const SKILLS = {
  easy: { id: "easy", react: 0.52, error: 0.06, turn: 4.4, settle: 1.6, burst: 4, rest: 0.42, head: 0.05, fov: 0.5, frag: 0.1, wits: 0.3 },
  standard: { id: "standard", react: 0.34, error: 0.037, turn: 6.2, settle: 2.3, burst: 6, rest: 0.3, head: 0.12, fov: 0.35, frag: 0.22, wits: 0.6 },
  expert: { id: "expert", react: 0.2, error: 0.02, turn: 9, settle: 3.6, burst: 9, rest: 0.2, head: 0.28, fov: 0.2, frag: 0.35, wits: 0.9 },
};
SKILLS.beginner = {...SKILLS.easy, id:"beginner"};
SKILLS.hardened = {...SKILLS.standard, id:"hardened", react:.26, error:.027, burst:8, rest:.24, wits:.8, head:.21};
// Not offered in the menus. A match made with this difficulty gets the sharpest bots.
SKILLS.brutal = {...SKILLS.expert, react:.15, error:.014, settle:4.2, head:.36, wits:1};
const FIRE = 1, ADS = 2, JUMP = 4, SPRINT = 8, CROUCH = 16, RELOAD = 32, FRAG = 64, MELEE = 128;
/** Ticks between two looks around: ten a second. */
const LOOK = 12;
const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function createBrain(p, match, world, skill, rng) {
  const { nav, collision: col, manifest } = world, cmd = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, slot: -1, streak: -1 };
  // The gun decides the job: close guns push and flank, long guns hold sightlines.
  const kind = p.guns[0].stats.class, role = { smg: ["rusher", "flanker"], sg: ["flanker", "rusher"], mk: ["sniper", "sniper"], side: ["hunter", "flanker"] }[kind]?.[p.id >> 1 & 1] ?? ["hunter", "anchor", "rusher"][p.id % 3], lane = rng();
  const b = { path: [], at: 0, target: null, mark: null, react: 0, clock: p.id % LOOK, errX: 0, errY: 0, side: 1, sideFor: 0, rounds: 0, rest: 0, stuck: 0, hold: 0, wantHead: false, calm: 0, tossed: 8, oldX: 0, oldZ: 0, duck: 0, hop: 0, seen: 0, focus: false, aside: 0, asideX: 0, asideZ: 0, crowdX: 0, crowdZ: 0, goal: null, flee: 0, nerve: true, shots: 0, narrow: 0, hunt: false, sweep: null };
  const eye = h => h - 0.17;
  const sees = e => !match.obscured?.(p,e) && (col.clear(p.x, p.y + eye(p.height), p.z, e.x, e.y + e.height * 0.7, e.z) || col.clear(p.x, p.y + eye(p.height), p.z, e.x, e.y + e.height - 0.14, e.z));
  // Choose every opening destination in roster order so squad spacing and
  // seeded choices stay intact. Spread only the expensive walking searches
  // over at most 200 ms. Threats, seats and the storm are live from tick one.
  const slots = Math.max(1, Math.min(24, Math.ceil(match.list.length / 2), Math.ceil(nav.nodes.length * match.list.length / 160000)));
  const firstRoute = 1 + p.id % slots;
  let opening = null;
  function route(from, bias, watch) {
    b.path = nav.path(from, b.goal, bias, match.fleet);
    b.at = b.path.length > 1 ? 1 : 0;
    b.hold = manifest.maxHold == null ? watch : b.path.length > 1 ? Math.min(watch, manifest.maxHold) : 0;
  }
  function choose() {
    // Teammates spread out: a place that somebody already heads for is worth less.
    const taken = match.list.filter(q => q !== p && q.alive && q.team === p.team && q.brain?.goal).map(q => q.brain.goal), crowd = n => { let v = 0; for (const t of taken) { const d = Math.hypot(n.x - t.x, n.z - t.z); if (d < 7) v += 7 - d; } return v; };
    const goals = nav.nodes, pick = f => { let best = null, s = -Infinity; for (let i = 0; i < 14; i++) { const n = goals[Math.floor(rng() * goals.length)], v = f(n) + rng() * 3 - crowd(n); if (v > s) { s = v; best = n; } } return best; };
    const from = nav.near(p.x, p.y, p.z); let to = null;
    if (match.ring && (p.x**2+p.z**2>match.ring.radius**2*.55 || match.ring.phase===4)) {
      to=nav.near(match.ring.x,0,match.ring.z)??from;
    } else if (match.rules.id === "hardpoint") {
      // Somebody has to stand in the zone: only when it is held do others watch it from outside.
      // Near the end of a zone the clever ones already walk to the next.
      b.zone = match.zoneLeft < 7 && role !== "anchor" && rng() < skill.wits ? (match.zone + 1) % manifest.hardpoints.length : match.zone;
      const h = manifest.hardpoints[b.zone], inside = match.list.reduce((n, q) => n + (q !== p && q.alive && q.team === p.team && match.inZone(q, h) ? 1 : 0), 0), hold = role === "sniper" ? inside > 0 || rng() < 0.6 : inside > 1 && rng() < (role === "anchor" ? 0.7 : 0.4);
      to = pick(n => { const d = Math.hypot(n.x - h.p[0], n.z - h.p[2]); return hold ? (d > h.r && d < 16 ? 8 : -d) + n.sight * 0.1 : -(d < h.r * 0.8 ? 0 : d * 3) + n.cover * 0.4 - Math.abs(n.y - h.p[1]) * 3; });
      if (!hold && to && Math.hypot(to.x - h.p[0], to.z - h.p[2]) > h.r) to = nav.near(h.p[0] + (rng() - 0.5) * 3, h.p[1], h.p[2] + (rng() - 0.5) * 3) ?? to;
    } else if (b.mark && !b.hunt && rng() < 0.7) { to = nav.near(b.mark.x, b.mark.y, b.mark.z); b.hunt = true; }
    else {
      let foe = null, near = 1e9; for (const e of match.list) if (e.alive && match.enemies(p, e)) { const d = Math.hypot(e.x - p.x, e.z - p.z) * (0.7 + rng() * 0.8); if (d < near) { near = d; foe = e; } }
      const bias = foe ? n => -Math.hypot(n.x - foe.x, n.z - foe.z) * 0.22 : () => 0;
      if (role === "sniper") to = pick(n => (n.y > 2 ? 9 : 0) + n.sight * 0.22 + bias(n) * 0.3);
      else if (role === "anchor") to = pick(n => n.cover * 1.4 + (n.y > 2 ? 4 : 0) + bias(n) * 0.6);
      else if (role === "flanker") to = pick(n => Math.abs(n.z) * 0.4 + bias(n));
      else to = pick(n => 8 - Math.hypot(n.x, n.z) * 0.2 + bias(n) * 1.4);
    }
    const bias = 0.5 + (lane * 0.6 + rng() * 0.4 - 0.5) * (match.rules.id === "hardpoint" ? 0.5 : 1);
    b.goal = to;
    b.push = match.rules.id === "hardpoint" && Math.hypot(to.x - manifest.hardpoints[b.zone].p[0], to.z - manifest.hardpoints[b.zone].p[2]) < manifest.hardpoints[b.zone].r;
    const watch = role === "sniper" ? 3 + rng() * 5 : role === "anchor" ? 2 + rng() * 3 : rng() * 0.7;
    if (match.tick === 1 && firstRoute > 1) opening = { bias, watch };
    else route(from, bias, watch);
  }
  /** The nearest spot that the enemy cannot see, with a short way to it. */
  function shelter(foe) {
    let best = null, low = 11;
    for (let i = 0; i < 40; i++) {
      const n = nav.nodes[Math.floor(rng() * nav.nodes.length)], d = Math.hypot(n.x - p.x, n.z - p.z); if (d > 9 || Math.abs(n.y - p.y) > 1.6) continue;
      const cost = d + Math.max(0, 7 - Math.hypot(n.x - foe.x, n.z - foe.z)) - n.cover * 0.3; if (cost < low && !col.clear(foe.x, foe.y + eye(foe.height), foe.z, n.x, n.y + 1.3, n.z)) { low = cost; best = n; }
    }
    const path = best && nav.path(nav.near(p.x, p.y, p.z), best, 0); if (!path?.length || path.length > 9) return false;
    b.path = path; b.at = path.length > 1 ? 1 : 0; b.goal = best;
    // On fast maps, taking cover replaces the watch at the old destination.
    b.flee = Math.min(5, manifest.maxHold ?? Infinity);
    if (manifest.maxHold != null) b.hold = 0;
    return true;
  }
  /** Keeps a little room between teammates on the same way. */
  function space() {
    b.crowdX = b.crowdZ = 0;
    for (const q of match.list) { if (q === p || !q.alive || match.enemies(p, q)) continue; const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d < 2.4 && d > 0.01) { b.crowdX += dx / d * (2.4 - d) * 0.5; b.crowdZ += dz / d * (2.4 - d) * 0.5; } }
  }
  /** Straight lines instead of the zigzag between grid points. */
  function shorten() {
    if (!p.grounded || p.mantle > 0) return;
    for (let k = Math.min(b.path.length - 1, b.at + 3); k > b.at; k--) { let plain = true; for (let i = b.at; i < k && plain; i++) if (b.path[i].hop?.has(b.path[i + 1].i) || Math.abs(b.path[i].y - b.path[i + 1].y) > 0.5) plain = false; if (plain && nav.walk(p, b.path[k])) { b.at = k; return; } }
  }
  /** Blocked: start over from the closest grid point towards the same goal. */
  function replan() { if (!b.goal) { b.path = []; return; } let from = null, low = 9;
    for (const n of nav.nodes) { const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2; if (d < low && Math.abs(n.y - p.y) < 0.6 && nav.walk(p, n)) { low = d; from = n; } }
    b.path = nav.path(from ?? nav.near(p.x, p.y, p.z), b.goal, rng(),match.fleet); b.at = 0;
  }
  function look() {
    space(); shorten(); if (b.zone !== undefined && b.zone !== match.zone && match.zoneLeft > 7 && b.flee <= 0) { b.path = []; b.hold = 0; }
    let best = null, score = Infinity; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const e of match.list) {
      if (!e.alive || !match.enemies(p, e)) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 0.01, front = (dx * fx + dz * fz) / d;
      if (front < skill.fov && d > 5 && e.noise <= 0 && e !== b.target) continue;
      if (d > 62) continue;
      const s = d * (1.35 - front * 0.35) * (e === b.target ? 0.65 : 1) * (e.shield > 0 ? 3 : 1) * (0.6 + e.hp / 250);
      if (s < score && sees(e)) { score = s; best = e; }
    }
    if (best !== b.target) { if (best) { b.react = skill.react * (0.75 + rng() * 0.6) * (b.focus ? 0.55 : 1); b.wantHead = match.terms?.headshots || rng() < skill.head; b.errX = (rng() - 0.5) * 6; b.errY = (rng() - 0.5) * 4; b.rounds = 0; b.rest = 0; b.nerve = rng() > skill.wits * 0.85; } else if (b.target) { b.mark = { x: b.target.x, y: b.target.y, z: b.target.z }; if (b.flee <= 0) b.path = []; b.focus = true; b.hunt = false; } b.target = best; }
    if (best) { b.seen = 0; b.mark = { x: best.x, y: best.y, z: best.z }; }
  }
  /** Somewhere open to watch while holding a place. */
  function outlook() { let yaw = p.yaw, far = 0; for (let i = 0; i < 3; i++) { const a = p.yaw + (rng() - 0.5) * 3, h = col.raycast(p.x, p.y + eye(p.height), p.z, -Math.sin(a), 0, -Math.cos(a), 30), t = h ? h.t : 30; if (t > far) { far = t; yaw = a; } } return yaw; }
  function turn(yaw, pitch, dt, speed) {
    const dy = wrap(yaw - p.yaw), dp = pitch - p.pitch, k = 1 - Math.exp(-speed * 1.7 * dt), top = speed * dt;
    cmd.yaw = p.yaw + clamp(dy * k, -top, top); cmd.pitch = p.pitch + clamp(dp * k, -top, top);
    return Math.hypot(dy, dp);
  }
  function follow() {
    while (b.at < b.path.length) { const n = b.path[b.at]; if ((n.x - p.x) ** 2 + (n.z - p.z) ** 2 < 0.3 && Math.abs(n.y - p.y) < 0.55) b.at++; else break; }
    return b.path[b.at] ?? null;
  }
  // Give the crew solver a real cross-map destination before a bot picks
  // its first walking route. Keep that destination while approaching a seat.
  const transport=match.mode==="resurgence", trip={x:0,y:0,z:0};
  function destination(ring,to,dt) {
    if (p.ride) return !p.seat && p.ride.ai.end ? null : b.trip??to;
    if (p.askIn>dt) return b.trip??to;
    b.trip=null;
    const radial=Math.hypot(p.x-ring.x,p.z-ring.z);
    const outside=radial>ring.radius*.7;
    if (!outside && b.target && Math.hypot(b.target.x-p.x,b.target.z-p.z)<=30) return to;
    if (outside && radial>34) return b.trip=ring;
    // Continue a little past centre on smaller maps so driving actually
    // saves walking. The fleet still owns safety, seat priority and caps.
    const reach=Math.min(ring.radius*.52,Math.min(...manifest.size)*.4);
    if (radial+reach<=34) return to;
    const angle=radial?Math.atan2(p.z-ring.z,p.x-ring.x):lane*6.28;
    trip.x=ring.x-Math.cos(angle)*reach; trip.z=ring.z-Math.sin(angle)*reach;
    return b.trip=trip;
  }
  function think(dt) {
    cmd.buttons = 0; cmd.moveX = cmd.moveZ = 0; cmd.slot = p.gun; cmd.streak = -1; cmd.yaw = p.yaw; cmd.pitch = p.pitch;
    b.tossed += dt; b.sideFor -= dt; b.duck -= dt; b.seen += dt; b.flee -= dt; if (b.seen > 7) { b.focus = false; b.mark = null; }
    if (++b.clock % (match.br && !b.target ? 18 : LOOK) === 0) look();
    if (opening) {
      if (p.ride || b.target || b.mark) opening = null;
      else if (match.tick >= firstRoute) {
        route(nav.near(p.x,p.y,p.z), opening.bias, opening.watch);
        opening = null;
      }
    }
    let walk = null;
    if (match.fleet?.list.length) {
      // The zone can move while somebody is still on the way there.
      if (p.ride && match.rules.id === "hardpoint" && b.zone !== match.zone) { b.zone = match.zone; b.goal = nav.near(...manifest.hardpoints[b.zone].p); }
      const ring = match.ring, to = ring && p.x ** 2 + p.z ** 2 > ring.radius ** 2 * .49 ? ring : b.goal;
      walk = match.fleet.crew(p, transport && ring ? destination(ring,to,dt) : to, skill.wits, dt, b.target, ring);
      if (p.ride) {
        if (b.path.length) b.path = []; b.hold = 0;
        if (!p.seat) { const c = p.ride.ai; b.target = null; cmd.moveX = c.moveX; cmd.moveZ = c.moveZ; cmd.buttons = c.buttons; return cmd; }
      }
    }
    const aloft = p.eject && !p.grounded, g = p.guns[p.gun], stats = g.stats, e = b.target; let wx = 0, wz = 0, moving = false;
    if (e && e.alive) {
      const aim=e.ride??e;
      const dx = aim.x + e.vx * 0.04 - p.x, dz = aim.z + e.vz * 0.04 - p.z, d = Math.hypot(dx, dz), ty = aim.y + (e.ride?1:b.wantHead ? e.height - 0.15 : e.height * 0.66) - (p.y + eye(p.height));
      const settle = Math.exp(-skill.settle * dt), shake = Math.sqrt(dt); b.errX = b.errX * settle + (rng() - 0.5) * shake * 2.84; b.errY = b.errY * settle + (rng() - 0.5) * shake * 1.8;
      const yaw = Math.atan2(-dx, -dz) + b.errX * skill.error - p.ky * skill.wits, pitch = Math.atan2(ty, d) + b.errY * skill.error * 0.7 - p.kp * skill.wits;
      b.react -= dt; const off = turn(yaw, pitch, dt, b.react > 0 ? skill.turn * 0.6 : skill.turn), size = Math.atan2(0.34, d);
      const far = d > stats.falloff[1] * (stats.pellets > 1 ? 0.9 : 1.6);
      if (d > (stats.pellets > 1 ? 5 : stats.class === "smg" ? 9 : 5.5)) cmd.buttons |= ADS;
      if (b.rest > 0) b.rest -= dt;
      const steady = stats.scoped ? p.ads > 0.94 : p.ads > 0.6 || d < 9;
      if (b.react <= 0 && off < size * (stats.scoped ? 0.55 : 1.3) + 0.012 && b.rest <= 0 && !far && steady) {
        if (stats.auto) { cmd.buttons |= FIRE; b.rounds += p.shots - b.shots; if (b.rounds > skill.burst * (d < 10 ? 4 : d < 22 ? 2 : 1)) { b.rounds = 0; b.rest = skill.rest * (0.6 + rng()); } }
        else if (!p.trigger && p.next <= 0) { cmd.buttons |= FIRE; b.rest = stats.scoped ? 0.15 : 0.05 + rng() * skill.rest * 0.5; }
      }
      b.shots = p.shots; if (d < 1.9 && rng() < dt * 3.6) cmd.buttons |= MELEE;
      if (p.bumped && b.sideFor < 0.9) { if (b.sideFor > 0.5) b.narrow = 1; b.side = -b.side; b.sideFor = 0.9; } b.narrow -= dt;
      if (b.sideFor <= 0) { b.side = rng() < 0.5 ? -1 : 1; b.sideFor = 0.35 + rng() * 0.8; if (rng() < 0.12 * skill.wits && d > 6) b.duck = 0.5 + rng() * 0.6; if (rng() < 0.08 * skill.wits && d < 14) b.hop = 1; }
      const close = stats.pellets > 1 || stats.class === "smg", want = p.knife ? (d>1?1:0) : close ? (d > 6 ? 1 : 0) : role === "sniper" ? 0 : d > 24 ? 0.7 : d < 6 ? -0.4 : 0.15;
      const fx = dx / (d || 1), fz = dz / (d || 1), still = p.knife ? .16 : role === "sniper" && stats.scoped ? p.next > 0.25 || p.reloading ? 0.8 : 0.15 : 0.85; wx = fx * want - fz * b.side * still; wz = fz * want + fx * b.side * still; moving = true;
      // No room to strafe: move along the line of fire.
      if (b.narrow > 0) { const way = d < 5 || role === "sniper" ? -1 : 1; wx = fx * way; wz = fz * way; }
      // The objective comes first: keep going while firing, then stay inside.
      if (b.push && b.flee <= 0) {
        const h = manifest.hardpoints[b.zone], cx = h.p[0] - p.x, cz = h.p[2] - p.z, c = Math.hypot(cx, cz) || 1, n = c > h.r * 0.7 ? follow() : null;
        if (n) { const l = Math.hypot(n.x - p.x, n.z - p.z) || 1; wx = wx * 0.45 + (n.x - p.x) / l; wz = wz * 0.45 + (n.z - p.z) / l; } else if (c > h.r * 0.55) { wx = wx * 0.5 + cx / c; wz = wz * 0.5 + cz / c; }
      }
      // Badly hurt or empty, the clever ones break the line of sight first.
      if (!b.nerve && !p.ride && !aloft && b.flee <= 0 && (p.hp < 45 || g.mag === 0 && d > 7) && role !== "rusher") { b.nerve = true; shelter(e); }
      if (b.flee > 0) { const n = follow(); if (n) { const l = Math.hypot(n.x - p.x, n.z - p.z) || 1; wx = (n.x - p.x) / l; wz = (n.z - p.z) / l; } }
      if (b.duck > 0 || skill.id==="expert" && p.speed>6 && !p.slideWait && b.mark) cmd.buttons |= CROUCH; if (b.hop) { cmd.buttons |= JUMP; b.hop = 0; }
      if (g.mag === 0) { const o = p.guns[1 - p.gun]; if (o.mag > 0 && d < 16 && p.gun === 0) cmd.slot = 1; else cmd.buttons |= RELOAD; }
      else if (kind === "sg" && d > p.guns[0].stats.falloff[1] * 0.85 || stats.scoped && d < 8 && p.ads < 0.5) { if (p.guns[1].mag > 0) cmd.slot = 1; }
      else if (p.gun === 1 && (d > 20 || kind === "sg" && d < p.guns[0].stats.falloff[1] * 0.7) && p.guns[0].mag > 0 && p.firing <= 0) cmd.slot = 0;
      b.calm = 0;
    } else {
      b.calm += dt;
      if (b.calm > 0.7 && p.gun === 1) cmd.slot = 0;
      if (b.calm > 0.5 && g.mag < stats.mag * 0.6 && !p.reloading) cmd.buttons |= RELOAD;
      let n = p.ride || aloft ? null : follow();
      if (p.ride) {
        // A door gunner sweeps its own side until somebody shows up.
        if (g.mag === 0 && g.reserve === 0 && p.gun === 0) cmd.slot = 1;
        turn(p.ride.yaw + (p.seat & 1 ? -1 : 1) * 1.5 + Math.sin(match.time * .9 + p.id) * .8, p.ride.air && !p.ride.grounded ? -.35 : 0, dt, skill.turn * .5);
      } else if (aloft) { if (p.bound) turn(Math.atan2(p.x - p.bound.x, p.z - p.bound.z), -.3, dt, skill.turn * .5); }
      else if (b.flee > 0 && !n) {
        // Behind cover: heal and reload, watching where the enemy was.
        if (b.mark) turn(Math.atan2(p.x - b.mark.x, p.z - b.mark.z), 0, dt, skill.turn * 0.7); if (p.hp > 80 && !p.reloading && g.mag > stats.mag * 0.5) b.flee = 0; else if (p.hurt > 1) cmd.buttons |= CROUCH;
      } else if (!n && !opening) { if (b.hold > 0 && b.path.length) { b.hold -= dt; if (rng() < dt * 0.8) b.sweep = outlook(); } else { choose(); n = follow(); } }
      if (n) {
        wx = n.x - p.x; wz = n.z - p.z; moving = true; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
        const ahead = b.path[Math.min(b.path.length - 1, b.at + 2)] ?? n, m = b.focus && b.mark && Math.hypot(b.mark.x - p.x, b.mark.z - p.z) < 16, ax = (m ? b.mark.x : ahead.x) - p.x, az = (m ? b.mark.z : ahead.z) - p.z;
        if (Math.hypot(ax, az) > 0.5) turn(Math.atan2(-ax, -az), clamp((ahead.y - p.y) * 0.12, -0.35, 0.35), dt, skill.turn * 0.7);
        if (!m && b.path.length - b.at > 2) cmd.buttons |= SPRINT;
        // Occasionally slide out of a long sprint.
        if (p.sprint > 0.95 && b.path.length - b.at > 5 && Math.abs(n.y - p.y) < 0.1 && rng() < dt * 0.35 * skill.wits) b.duck = 0.4;
        if (b.duck > 0) cmd.buttons |= CROUCH;
      } else if (b.flee <= 0 && b.sweep != null) turn(b.sweep, 0, dt, 2.4);
      if (b.mark && !p.ride && !aloft && p.frags > 0 && b.tossed > 9 && b.seen > 0.5 && b.seen < 4) {
        const d = Math.hypot(b.mark.x - p.x, b.mark.z - p.z);
        if (d > 8 && d < 26 && rng() < skill.frag * dt * 3) { b.tossed = 0; b.throwYaw = Math.atan2(p.x - b.mark.x, p.z - b.mark.z); b.throwPitch = clamp(d * 0.018 - 0.08 + (b.mark.y - p.y) * 0.05, -0.1, 0.6); }
      }
      if (b.tossed < 0.5 && b.throwYaw != null) { cmd.yaw = b.throwYaw; cmd.pitch = b.throwPitch; if (b.tossed > 0.08) { cmd.buttons |= FRAG; cmd.utility = skill.id==="expert" ? (p.id%2?"smoke":"flash") : "frag"; } }
    }
    for (let i = 2; i >= 0; i--) if (p.banked[i] && (i !== 2 || b.mark) && rng() < dt * 0.8) { cmd.streak = i; break; }
    if (p.ride) {
      cmd.buttons &= FIRE | ADS | RELOAD;
      if (e && cmd.buttons & FIRE && !sees(e)) cmd.buttons &= ~FIRE;
      return cmd;
    }
    // Climb where the route goes over something, and move off when a teammate asks.
    if (b.at > 0 && b.path[b.at - 1]?.hop?.has(b.path[b.at]?.i) && b.path[b.at].y > p.y - 0.7 && (p.bumped || !p.grounded) && match.tick % 4 < 2) cmd.buttons |= JUMP;
    if (b.aside > 0) { b.aside -= dt; wx += b.asideX; wz += b.asideZ; moving = true; }
    if (match.ring && p.x**2+p.z**2>match.ring.radius**2*.85) {
      if (b.clock%LOOK===0 && (!b.goal || b.goal.x**2+b.goal.z**2>match.ring.radius**2*.55)) choose();
      const n=follow()??match.ring;
      const d=Math.hypot(n.x-p.x,n.z-p.z)||1;
      wx=(n.x-p.x)/d; wz=(n.z-p.z)/d; moving=true;
      cmd.buttons=(cmd.buttons&~(CROUCH|ADS))|SPRINT;
    }
    if (walk || aloft) {
      // Straight to the seat, or under the chute to open ground. Nothing here may cut the chute.
      const to = walk ?? p.bound ?? p, dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz); moving = d > 1; wx = dx / (d || 1); wz = dz / (d || 1);
      if (transport && walk && !e) turn(Math.atan2(-dx,-dz),0,dt,skill.turn);
      cmd.buttons = aloft ? cmd.buttons & ~(JUMP | CROUCH | SPRINT) : cmd.buttons & ~CROUCH | (e ? 0 : SPRINT);
    }
    if (moving && !e) { wx += b.crowdX; wz += b.crowdZ; }
    if (moving) {
      if (!walk && match.vehicles.length && match.fleet.occupied(p.x+wx,p.y,p.z+wz)) [wx,wz]=avoid(match.vehicles,p,wx,wz);
      const sn = Math.sin(cmd.yaw), cs = Math.cos(cmd.yaw); cmd.moveX = wx * cs - wz * sn; cmd.moveZ = -wx * sn - wz * cs;
      if (cmd.moveZ < 0.4) cmd.buttons &= ~SPRINT;
      if (match.tick % 40 === p.id % 40) {
        if (Math.hypot(p.x - b.oldX, p.z - b.oldZ) < 0.35) b.stuck++; else b.stuck = 0; b.oldX = p.x; b.oldZ = p.z;
        if (b.stuck === 1 && !e) replan(); if (b.stuck === 2) cmd.buttons |= JUMP; if (b.stuck > 3) { b.stuck = 0; b.flee = 0; b.path = []; b.hold = 0; b.side = -b.side; }
      }
    }
    if (b.target && (cmd.buttons & (FIRE|MELEE)) && !sees(b.target)) cmd.buttons &= ~(FIRE|MELEE);
    return cmd;
  }
  return Object.assign(b, { think, role, choose,
    reset() { opening = null; b.path = []; b.at = 0; b.target = b.mark = b.goal = b.trip = null; b.focus = b.hunt = false; b.flee = 0; b.shots = p.shots; b.hold = 0; b.stuck = 0; b.duck = 0; b.aside = 0; b.throwYaw = null; },
    nudge(from) { const dx = p.x - from.x, dz = p.z - from.z, l = Math.hypot(dx, dz) || 1; b.aside = 0.35; b.asideX = -dz / l * b.side; b.asideZ = dx / l * b.side; },
    alarm(from) { if (!b.target) { b.mark = { x: from.x, y: from.y, z: from.z }; b.focus = true; b.seen = 0; b.hunt = false; if (b.flee <= 0) b.path = []; b.clock = LOOK - 1; } },
    hear(from) { if (!b.target && !b.mark && rng() < 0.3) { b.mark = { x: from.x + (rng() - 0.5) * 4, y: from.y, z: from.z + (rng() - 0.5) * 4 }; b.seen = 0; b.hunt = false; if (rng() < 0.5 && b.flee <= 0) b.path = []; } } });
}
