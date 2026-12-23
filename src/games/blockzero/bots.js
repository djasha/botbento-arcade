// Bot decisions. Every bot perceives through line of sight, field of view and
// hearing, reacts after a delay, and aims with human-like error. Bots issue the
// same commands as a player, so they obey the same movement and weapon rules.
export const SKILLS = {
  easy: { id: "easy", react: 0.52, error: 0.06, turn: 4.4, settle: 1.6, burst: 4, rest: 0.42, head: 0.05, fov: 0.5, frag: 0.1, wits: 0.3 },
  standard: { id: "standard", react: 0.34, error: 0.037, turn: 6.2, settle: 2.3, burst: 6, rest: 0.3, head: 0.12, fov: 0.35, frag: 0.22, wits: 0.6 },
  expert: { id: "expert", react: 0.2, error: 0.02, turn: 9, settle: 3.6, burst: 9, rest: 0.2, head: 0.28, fov: 0.2, frag: 0.35, wits: 0.9 },
};
const FIRE = 1, ADS = 2, JUMP = 4, SPRINT = 8, CROUCH = 16, RELOAD = 32, FRAG = 64, MELEE = 128;
const wrap = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function createBrain(p, match, world, skill, rng) {
  const { nav, collision: col, manifest } = world, cmd = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, slot: -1, streak: -1 };
  // The gun decides the job: close guns push and flank, long guns hold sightlines.
  const kind = p.guns[0].stats.class, role = { smg: ["rusher", "flanker"], sg: ["flanker", "rusher"], mk: ["sniper", "sniper"], side: ["hunter", "flanker"] }[kind]?.[p.id >> 1 & 1] ?? ["hunter", "anchor", "rusher"][p.id % 3], lane = rng();
  const b = { path: [], at: 0, target: null, mark: null, react: 0, clock: p.id % 6, errX: 0, errY: 0, side: 1, sideFor: 0, rounds: 0, rest: 0, stuck: 0, hold: 0, wantHead: false, calm: 0, tossed: 8, oldX: 0, oldZ: 0, duck: 0, hop: 0, seen: 0, focus: false, aside: 0, asideX: 0, asideZ: 0 };
  const eye = h => h - 0.17;
  const sees = e => col.clear(p.x, p.y + eye(p.height), p.z, e.x, e.y + e.height * 0.7, e.z) || col.clear(p.x, p.y + eye(p.height), p.z, e.x, e.y + e.height - 0.14, e.z);
  function choose() {
    const goals = nav.nodes, pick = f => { let best = null, s = -Infinity; for (let i = 0; i < 14; i++) { const n = goals[Math.floor(rng() * goals.length)], v = f(n) + rng() * 3; if (v > s) { s = v; best = n; } } return best; };
    const from = nav.near(p.x, p.y, p.z); let to = null;
    if (match.rules.id === "hardpoint") {
      const h = manifest.hardpoints[match.zone], hold = role === "sniper" || role === "anchor" && rng() < 0.5;
      to = pick(n => { const d = Math.hypot(n.x - h.p[0], n.z - h.p[2]); return hold ? (d > h.r && d < 16 ? 8 : -d) + n.sight * 0.1 : -(d < h.r * 0.8 ? 0 : d * 3) + n.cover * 0.4 - Math.abs(n.y - h.p[1]) * 3; });
      if (!hold && to && Math.hypot(to.x - h.p[0], to.z - h.p[2]) > h.r) to = nav.near(h.p[0] + (rng() - 0.5) * 3, h.p[1], h.p[2] + (rng() - 0.5) * 3) ?? to;
    } else if (b.mark && rng() < 0.7) to = nav.near(b.mark.x, b.mark.y, b.mark.z);
    else {
      let foe = null, near = 1e9; for (const e of match.list) if (e.alive && match.enemies(p, e)) { const d = Math.hypot(e.x - p.x, e.z - p.z) * (0.7 + rng() * 0.8); if (d < near) { near = d; foe = e; } }
      const bias = foe ? n => -Math.hypot(n.x - foe.x, n.z - foe.z) * 0.22 : () => 0;
      if (role === "sniper") to = pick(n => (n.y > 2 ? 9 : 0) + n.sight * 0.22 + bias(n) * 0.3);
      else if (role === "anchor") to = pick(n => n.cover * 1.4 + (n.y > 2 ? 4 : 0) + bias(n) * 0.6);
      else if (role === "flanker") to = pick(n => Math.abs(n.z) * 0.4 + bias(n));
      else to = pick(n => 8 - Math.hypot(n.x, n.z) * 0.2 + bias(n) * 1.4);
    }
    b.path = nav.path(from, to, lane * 0.6 + rng() * 0.4); b.at = b.path.length > 1 ? 1 : 0; b.mark = null;
    b.hold = role === "sniper" ? 3 + rng() * 5 : role === "anchor" ? 2 + rng() * 3 : rng() * 0.7;
  }
  function look() {
    let best = null, score = Infinity; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const e of match.list) {
      if (!e.alive || !match.enemies(p, e)) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 0.01, front = (dx * fx + dz * fz) / d;
      if (front < skill.fov && d > 5 && e.noise <= 0 && e !== b.target) continue;
      if (d > 62 || !sees(e)) continue;
      const s = d * (1.35 - front * 0.35) * (e === b.target ? 0.65 : 1) * (e.shield > 0 ? 3 : 1) * (0.6 + e.hp / 250);
      if (s < score) { score = s; best = e; }
    }
    if (best !== b.target) { if (best) { b.react = skill.react * (0.75 + rng() * 0.6) * (b.focus ? 0.55 : 1); b.wantHead = rng() < skill.head; b.errX = (rng() - 0.5) * 6; b.errY = (rng() - 0.5) * 4; b.rounds = 0; b.rest = 0; } else if (b.target) { b.mark = { x: b.target.x, y: b.target.y, z: b.target.z }; b.path = []; b.focus = true; } b.target = best; }
    if (best) { b.seen = 0; b.mark = { x: best.x, y: best.y, z: best.z }; }
  }
  function turn(yaw, pitch, dt, speed) {
    const dy = wrap(yaw - p.yaw), dp = pitch - p.pitch, k = 1 - Math.exp(-speed * 1.7 * dt), top = speed * dt;
    cmd.yaw = p.yaw + clamp(dy * k, -top, top); cmd.pitch = p.pitch + clamp(dp * k, -top, top);
    return Math.hypot(dy, dp);
  }
  function follow() {
    while (b.at < b.path.length) { const n = b.path[b.at]; if ((n.x - p.x) ** 2 + (n.z - p.z) ** 2 < 0.3 && Math.abs(n.y - p.y) < 1.2) b.at++; else break; }
    return b.path[b.at] ?? null;
  }
  function think(dt) {
    cmd.buttons = 0; cmd.moveX = cmd.moveZ = 0; cmd.slot = p.gun; cmd.streak = -1; cmd.yaw = p.yaw; cmd.pitch = p.pitch;
    b.tossed += dt; b.sideFor -= dt; b.duck -= dt; b.seen += dt; if (b.seen > 6) b.focus = false;
    if (++b.clock % 6 === 0) look();
    const g = p.guns[p.gun], stats = g.stats, e = b.target; let wx = 0, wz = 0, moving = false;
    if (e && e.alive) {
      const dx = e.x + e.vx * 0.04 - p.x, dz = e.z + e.vz * 0.04 - p.z, d = Math.hypot(dx, dz), ty = e.y + (b.wantHead ? e.height - 0.15 : e.height * 0.66) - (p.y + eye(p.height));
      const settle = Math.exp(-skill.settle * dt); b.errX *= settle; b.errY *= settle; b.errX += (rng() - 0.5) * dt * 22; b.errY += (rng() - 0.5) * dt * 14;
      const yaw = Math.atan2(-dx, -dz) + b.errX * skill.error - p.ky * skill.wits, pitch = Math.atan2(ty, d) + b.errY * skill.error * 0.7 - p.kp * skill.wits;
      b.react -= dt; const off = turn(yaw, pitch, dt, b.react > 0 ? skill.turn * 0.6 : skill.turn), size = Math.atan2(0.34, d);
      const far = d > stats.falloff[1] * (stats.pellets > 1 ? 0.9 : 1.6);
      if (d > (stats.pellets > 1 ? 5 : stats.class === "smg" ? 9 : 5.5)) cmd.buttons |= ADS;
      if (b.rest > 0) b.rest -= dt;
      const steady = stats.scoped ? p.ads > 0.94 : p.ads > 0.6 || d < 9;
      if (b.react <= 0 && off < size * (stats.scoped ? 0.55 : 1.3) + 0.012 && b.rest <= 0 && !far && steady) {
        if (stats.auto) { cmd.buttons |= FIRE; if (p.firing > 0.1) b.rounds++; if (b.rounds > skill.burst * (d < 10 ? 4 : d < 22 ? 2 : 1) * 4) { b.rounds = 0; b.rest = skill.rest * (0.6 + rng()); } }
        else if (!p.trigger && p.next <= 0) { cmd.buttons |= FIRE; b.rest = stats.scoped ? 0.15 : 0.05 + rng() * skill.rest * 0.5; }
      }
      if (d < 1.9 && rng() < 0.06) cmd.buttons |= MELEE;
      if (b.sideFor <= 0) { b.side = rng() < 0.5 ? -1 : 1; b.sideFor = 0.35 + rng() * 0.8; if (rng() < 0.12 * skill.wits && d > 6) b.duck = 0.5 + rng() * 0.6; if (rng() < 0.08 * skill.wits && d < 14) b.hop = 1; }
      const close = stats.pellets > 1 || stats.class === "smg", want = close ? (d > 6 ? 1 : 0) : role === "sniper" ? 0 : d > 24 ? 0.7 : d < 6 ? -0.4 : 0.15;
      const fx = dx / (d || 1), fz = dz / (d || 1), still = role === "sniper" && stats.scoped ? 0.15 : 0.85; wx = fx * want - fz * b.side * still; wz = fz * want + fx * b.side * still; moving = true;
      if (b.duck > 0) cmd.buttons |= CROUCH; if (b.hop) { cmd.buttons |= JUMP; b.hop = 0; }
      if (g.mag === 0) { const o = p.guns[1 - p.gun]; if (o.mag > 0 && d < 16 && p.gun === 0) cmd.slot = 1; else cmd.buttons |= RELOAD; }
      else if (kind === "sg" && d > p.guns[0].stats.falloff[1] * 0.85) { if (p.guns[1].mag > 0) cmd.slot = 1; }
      else if (p.gun === 1 && (d > 20 || kind === "sg") && p.guns[0].mag > 0 && p.firing <= 0) cmd.slot = 0;
      b.calm = 0;
    } else {
      b.calm += dt;
      if (b.calm > 0.7 && p.gun === 1) cmd.slot = 0;
      if (b.calm > 0.5 && g.mag < stats.mag * 0.6 && !p.reloading) cmd.buttons |= RELOAD;
      let n = follow();
      if (!n) { if (b.hold > 0 && b.path.length) { b.hold -= dt; if (rng() < dt * 0.8) b.sweep = p.yaw + (rng() - 0.5) * 2; } else { choose(); n = follow(); } }
      if (n) {
        wx = n.x - p.x; wz = n.z - p.z; moving = true; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
        const ahead = b.path[Math.min(b.path.length - 1, b.at + 2)] ?? n, m = b.focus && b.mark, ax = (m ? b.mark.x : ahead.x) - p.x, az = (m ? b.mark.z : ahead.z) - p.z;
        if (Math.hypot(ax, az) > 0.5) turn(Math.atan2(-ax, -az), clamp((ahead.y - p.y) * 0.12, -0.35, 0.35), dt, skill.turn * 0.7);
        if (!m && b.path.length - b.at > 2) cmd.buttons |= SPRINT;
        // Occasionally slide out of a long sprint.
        if (p.sprint > 0.95 && b.path.length - b.at > 5 && Math.abs(n.y - p.y) < 0.1 && rng() < dt * 0.35 * skill.wits) b.duck = 0.4;
        if (b.duck > 0) cmd.buttons |= CROUCH;
      } else if (b.sweep != null) turn(b.sweep, 0, dt, 2.4);
      if (b.mark && b.focus && p.frags > 0 && b.tossed > 9 && b.seen > 0.8 && b.seen < 3) {
        const d = Math.hypot(b.mark.x - p.x, b.mark.z - p.z);
        if (d > 8 && d < 26 && rng() < skill.frag * dt * 3) { b.tossed = 0; b.throwYaw = Math.atan2(p.x - b.mark.x, p.z - b.mark.z); b.throwPitch = clamp(d * 0.018 - 0.08 + (b.mark.y - p.y) * 0.05, -0.1, 0.6); }
      }
      if (b.tossed < 0.5 && b.throwYaw != null) { cmd.yaw = b.throwYaw; cmd.pitch = b.throwPitch; if (b.tossed > 0.08) cmd.buttons |= FRAG; }
    }
    for (let i = 2; i >= 0; i--) if (p.banked[i] && (i !== 2 || b.mark) && rng() < dt * 0.8) { cmd.streak = i; break; }
    // Climb where the route goes over something, and move off when a teammate asks.
    if (b.at > 0 && b.path[b.at - 1]?.hop?.has(b.path[b.at]?.i) && b.path[b.at].y > p.y - 0.7 && (p.bumped || !p.grounded) && match.tick & 1) cmd.buttons |= JUMP;
    if (b.aside > 0) { b.aside -= dt; wx += b.asideX; wz += b.asideZ; moving = true; }
    if (moving) {
      const sn = Math.sin(cmd.yaw), cs = Math.cos(cmd.yaw); cmd.moveX = wx * cs - wz * sn; cmd.moveZ = -wx * sn - wz * cs;
      if (cmd.moveZ < 0.4) cmd.buttons &= ~SPRINT;
      if (match.tick % 20 === p.id % 20) {
        if (Math.hypot(p.x - b.oldX, p.z - b.oldZ) < 0.35) b.stuck++; else b.stuck = 0; b.oldX = p.x; b.oldZ = p.z;
        if (b.stuck === 2) cmd.buttons |= JUMP; if (b.stuck > 3) { b.stuck = 0; b.path = []; b.hold = 0; b.side = -b.side; }
      }
    }
    return cmd;
  }
  return Object.assign(b, { think, role, choose,
    reset() { b.path = []; b.at = 0; b.target = b.mark = null; b.focus = false; b.hold = 0; b.stuck = 0; b.duck = 0; b.aside = 0; b.throwYaw = null; },
    nudge(from) { const dx = p.x - from.x, dz = p.z - from.z, l = Math.hypot(dx, dz) || 1; b.aside = 0.35; b.asideX = -dz / l * b.side; b.asideZ = dx / l * b.side; },
    alarm(from) { if (!b.target) { b.mark = { x: from.x, y: from.y, z: from.z }; b.focus = true; b.seen = 0; b.path = []; b.clock = 5; } },
    hear(from) { if (!b.target && !b.mark && rng() < 0.3) { b.mark = { x: from.x + (rng() - 0.5) * 4, y: from.y, z: from.z + (rng() - 0.5) * 4 }; b.seen = 0; if (rng() < 0.5) b.path = []; } } });
}
