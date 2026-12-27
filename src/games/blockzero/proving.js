// Proving Run: a two-minute ranked firefight played with the Arcade's digital
// controls. The operator walks the route and tracks targets; the player decides
// when to push, strafe, fire and focus. Deterministic, so a replay proves a score.
import { BTN, TICK, createMatch, eyeOf, random, wrap } from "./sim.js";
import { defaultLoadout } from "./weapons.js";
import { mapWorld } from "./maps/registry.js";

export const RUN_SECONDS = 112;
const BOTS = { relaxed: "easy", standard: "standard", expert: "expert" }, WORTH = { relaxed: .8, standard: 1, expert: 1.3 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, r2 = v => Math.round(v * 100) / 100;

export function createSimulation({ seed = 721, difficulty = "standard", finish = () => {}, sound = () => {}, loadout, map = "testsite" } = {}) {
  const world = mapWorld(map), { nav, collision: col } = world;
  let match, me, run, onEvents = null, rng;
  const cmd = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, slot: -1, streak: -1 }, commands = { 0: cmd };

  function reset() {
    match = createMatch({ world, mode: "tdm", seed, difficulty: BOTS[difficulty] ?? "standard", size: 8, seconds: RUN_SECONDS, goal: 999, player: { name: "You", loadout: loadout ?? defaultLoadout() } });
    me = match.list[0]; rng = random(seed ^ 0x5bd1e995);
    run = { points: 0, combo: 0, comboLeft: 0, bestCombo: 0, target: null, seen: 0, path: [], at: 0, plan: 0, tap: false, ended: false, result: null, stuck: 0, hop: 0, x: me.x, z: me.z, hint: "" };
    match.drain();
  }

  // Assisted operator --------------------------------------------------------
  const sees = e => col.clear(me.x, me.y + eyeOf(me.height), me.z, e.x, e.y + e.height * .72, e.z);
  function scan() {
    let best = null, low = Infinity; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
    for (const e of match.list) {
      if (!e.alive || !match.enemies(me, e)) continue;
      const dx = e.x - me.x, dz = e.z - me.z, d = Math.hypot(dx, dz) || .01; if (d > 46) continue;
      const front = (dx * fx + dz * fz) / d; if (front < -.1 && e.ping <= 0 && d > 6 || !sees(e)) continue;
      const cost = d * (1.6 - front * .6) * (e === run.target ? .6 : 1); if (cost < low) { low = cost; best = e; }
    }
    if (best !== run.target) { run.target = best; run.seen = 0; }
  }
  function route() {
    let goal = null, low = Infinity;
    for (const e of match.list) if (e.alive && match.enemies(me, e)) { const d = Math.hypot(e.x - me.x, e.z - me.z) + rng() * 8; if (d < low) { low = d; goal = e; } }
    const from = nav.near(me.x, me.y, me.z), to = goal ? nav.near(goal.x, goal.y, goal.z) : nav.near(0, 0, 0);
    run.path = from && to ? nav.path(from, to, .3) : []; run.at = run.path.length > 1 ? 1 : 0; run.plan = 2.4;
  }
  function steer(dt, input) {
    const x = Math.sign(input.x || 0), y = Math.sign(input.y || 0), fire = Boolean(input.action), focus = Boolean(input.alt);
    cmd.buttons = 0; cmd.slot = -1; cmd.streak = -1; cmd.moveX = x; cmd.moveZ = y; cmd.yaw = me.yaw; cmd.pitch = me.pitch;
    if (!me.alive) { run.path = []; run.target = null; run.plan = 0; return; }
    if (match.tick % 8 === 0) scan();
    if (run.target && !run.target.alive) run.target = null;
    const t = run.target, g = me.guns[me.gun]; let yaw = me.yaw, pitch = 0, rate = 5.2;
    if (t) {
      run.seen += dt; const d = Math.hypot(t.x - me.x, t.z - me.z) || .1, lead = .045, tx = t.x + t.vx * lead, tz = t.z + t.vz * lead, rise = focus && run.seen > .45 ? t.height - .16 : t.height * .7;
      yaw = Math.atan2(-(tx - me.x), -(tz - me.z)) - me.ky; pitch = Math.atan2(t.y + rise - me.y - eyeOf(me.height), d) - me.kp; rate = focus ? 9.5 : 7;
      if (focus) cmd.buttons |= BTN.ads;
      run.path = []; run.plan = 0;
    } else {
      if ((run.plan -= dt) <= 0) route();
      while (run.at < run.path.length) { const n = run.path[run.at]; if ((n.x - me.x) ** 2 + (n.z - me.z) ** 2 < .36 && Math.abs(n.y - me.y) < 1.2) run.at++; else break; }
      const n = run.path[run.at];
      if (n) yaw = Math.atan2(-(n.x - me.x), -(n.z - me.z)); else if (run.at) run.plan = Math.min(run.plan, .1);
      if (focus && y > 0) cmd.buttons |= BTN.sprint;
      // Walk where the route goes even while the view is still turning.
      if (n && y > 0) { const turn = wrap(yaw - me.yaw); cmd.moveZ = Math.cos(turn); cmd.moveX = clamp(x * .5 - Math.sin(turn), -1, 1); }
      if (y > 0 && match.tick % 60 === 0) { run.stuck = Math.hypot(me.x - run.x, me.z - run.z) < .5 ? run.stuck + 1 : 0; run.x = me.x; run.z = me.z; if (run.stuck > 1) { run.hop = .3; run.plan = 0; run.stuck = 0; } }
      if (run.hop > 0) { run.hop -= dt; cmd.buttons |= BTN.jump; }
      if (!fire && g.mag < g.stats.mag * .5) cmd.buttons |= BTN.reload;
    }
    const top = rate * dt, turn = wrap(yaw - me.yaw), tilt = pitch - me.pitch, ease = 1 - Math.exp(-rate * 2.1 * dt);
    cmd.yaw = me.yaw + clamp(turn * ease, -top, top); cmd.pitch = me.pitch + clamp(tilt * ease, -top, top);
    if (fire) { run.tap = !run.tap; if (g.stats.auto || run.tap) cmd.buttons |= BTN.fire; }
    // Earned streaks go live by themselves; the strike waits for a target.
    for (let i = 0; i < 3; i++) if (me.banked[i] && (i < 2 || t)) { cmd.streak = i; break; }
    if (g.mag === 0 && g.reserve === 0 && me.gun === 0) cmd.slot = 1;
  }

  function score(n) { run.points += Math.round(n * (WORTH[difficulty] ?? 1)); }
  function tally(events) {
    for (const e of events) {
      if (e.id !== 0) { if (e.type === "hit" && e.target === 0) sound("hit"); continue; }
      if (e.type === "kill" && !e.self) { run.combo++; run.comboLeft = 7; run.bestCombo = Math.max(run.bestCombo, run.combo); score((e.head ? 550 : 400) * (1 + Math.min(4, run.combo - 1) * .25)); sound(e.head ? "perfect" : "coin"); }
      else if (e.type === "score" && e.reason === "Assist") score(150);
      else if (e.type === "hit" && e.target !== 0) score(e.zone === "head" ? 12 : e.zone === "upper" ? 8 : 5);
      else if (e.type === "mannequin" && !e.body) score(50);
      else if (e.type === "fire" && e.shot % 3 === 0) sound("shot");
      else if (e.type === "streak") sound("boost");
    }
  }
  /** The Arcade steps at 60 Hz, the match at 120 Hz. */
  function update(dt = 1 / 60, input = {}) { for (let n = Math.round(dt / TICK); n > 0; n--) tick(TICK, input); }
  function tick(dt, input) {
    if (run.ended) return;
    steer(dt, input); match.step(commands); if (run.comboLeft > 0 && (run.comboLeft -= dt) <= 0) run.combo = 0;
    const events = match.drain(); tally(events);
    if (match.finished) {
      run.ended = true; const won = match.winner === 0; if (won) score(600); score(Math.max(0, me.kills - me.deaths) * 40);
      const accuracy = me.shots ? Math.round(me.hits / me.shots * 100) : 0;
      run.result = { score: run.points, title: won ? "Block secured" : match.winner < 0 ? "Stand-off" : "Block lost", detail: me.kills + " eliminations · " + me.heads + " headshots · " + accuracy + "% accuracy" };
      onEvents?.(events); finish(run.result); return;
    }
    onEvents?.(events);
  }
  function hint() {
    if (!me.alive) return "Redeploying";
    if (run.target) return me.reloading ? "Reloading, strafe" : "Hold Fire" + (me.ads < .3 ? " · Focus to aim" : "");
    return me.vx * me.vx + me.vz * me.vz < .3 && match.time < 6 ? "Push up to find the fight" : "";
  }
  const progress = () => run.ended ? 1 : Math.min(.9999, match.time / RUN_SECONDS);
  function status() {
    return { score: run.points, progress: progress(), primary: me.kills + " / " + me.deaths, secondary: run.combo > 1 ? "×" + (1 + Math.min(4, run.combo - 1) * .25).toFixed(2) : match.score.join(" – "), hint: hint() };
  }
  function inspect() {
    const t = run.target, g = me.guns[me.gun]; let near = null, low = Infinity; for (const e of match.list) if (e.alive && match.enemies(me, e)) { const d = Math.hypot(e.x - me.x, e.z - me.z); if (d < low) { low = d; near = e; } }
    let off = 9; if (t) off = Math.hypot(wrap(Math.atan2(-(t.x - me.x), -(t.z - me.z)) - me.yaw - me.ky), Math.atan2(t.y + t.height * .7 - me.y - eyeOf(me.height), Math.hypot(t.x - me.x, t.z - me.z)) - me.pitch - me.kp);
    return {
      tick: match.tick >> 1, score: run.points, finished: run.ended, alive: me.alive, hp: Math.round(me.hp), x: r2(me.x), y: r2(me.y), z: r2(me.z), yaw: r2(me.yaw), pitch: r2(me.pitch), mag: g.mag, reloading: me.reloading,
      kills: me.kills, deaths: me.deaths, combo: run.combo, target: t ? { id: t.id, distance: r2(Math.hypot(t.x - me.x, t.z - me.z)), off: r2(off), hp: Math.round(t.hp), watching: t.brain?.target === me } : null, nearest: near ? r2(low) : null,
      team: [...match.score], others: match.list.slice(1).map(p => [r2(p.x), r2(p.y), r2(p.z), Math.round(p.hp), p.kills, p.deaths]),
    };
  }
  reset();
  return { reset, update, status, inspect, world, get match() { return match; }, get player() { return me; }, set onEvents(fn) { onEvents = fn; } };
}

/** Digital pilot. skill 0..1 sets how well it focuses, strafes and holds fire. */
export function botPolicy(s, skill = .5) {
  if (!s.alive) return { x: 0, y: 0, action: false, alt: false };
  const t = s.target; if (!t) return { x: 0, y: skill < .25 && s.tick % 240 < 90 ? 0 : 1, action: false, alt: skill > .7 && s.nearest > 14 };
  const sharp = skill > .7, sway = Math.floor(s.tick / (sharp ? 26 : 44)) % 2 ? 1 : -1, hurt = sharp && s.hp < 40;
  const ready = !s.reloading && t.off < (sharp ? .1 : skill > .3 ? .1 : .22);
  // A sharp pilot plants to shoot and only strafes while it cannot.
  return { x: skill < .25 || sharp && ready && !hurt ? 0 : sway, y: s.reloading || hurt ? -1 : t.distance > (sharp ? 13 : 18) ? 1 : 0, action: ready, alt: skill > .3 && t.distance > (sharp ? 3 : 6) };
}
