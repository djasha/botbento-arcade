// Only presentation reads this buffer. Keep both ends of a fixed step even
// when several ticks run before the next draw. Never write poses back to sim.
import { STEP } from "./sim.js";

const HERO = ["x", "y", "z", "vx", "vy", "vz", "fx", "fz", "cast"];
const SOLID = ["x", "y", "z", "t"];
const DEVICE = ["x", "z", "tilt", "v"];
const MOTION = ["wheel", "gear", "wake", "warm", "breath", "link", "clock"];
const mix = (a, b, t) => a + (b - a) * t;
function blend(out, before, now, fields, t) {
  for (const key of fields) out[key] = mix(before[key], now[key], t);
}

export function createMotion(sim) {
  const pose = { heroes: [{}, {}], rings: [], pose: id => pose.solids[id], dev: id => pose.devices[id] };
  const before = { heroes: [{}, {}] }, last = {}, current = {}, ringPool = [];
  let wheelRate, gearRate, chapter;
  function remember() {
    for (let i = 0; i < 2; i++) for (const key of HERO) before.heroes[i][key] = sim.heroes[i][key];
    for (const s of sim.solids) for (const key of SOLID) before.solids[s.id][key] = s[key];
    for (const d of sim.devices) for (const key of DEVICE) before.devices[d.id][key] = d[key];
    Object.assign(last, current);
  }
  function reset() {
    chapter = sim.chapter;
    wheelRate = gearRate = 0;
    pose.solids = {}; before.solids = {}; pose.devices = {}; before.devices = {};
    for (const s of sim.solids) { pose.solids[s.id] = {}; before.solids[s.id] = {}; }
    for (const d of sim.devices) { pose.devices[d.id] = { ...d }; before.devices[d.id] = {}; }
    for (const key of MOTION) current[key] = 0;
    remember();
  }
  function advance() {
    if (sim.chapter !== chapter) { reset(); return; }
    const running = sim.dev.works?.on, awake = sim.dev.awake?.on;
    wheelRate += ((running ? .8 : .012) - wheelRate) * STEP * .8;
    gearRate += ((running ? .7 : 0) - gearRate) * STEP;
    current.wheel -= wheelRate * STEP;
    current.gear += gearRate * STEP;
    current.breath += (awake ? 1.3 : .75) * STEP;
    current.clock += STEP;
    current.wake += ((awake ? 1 : 0) - current.wake) * STEP * .75;
    current.warm += ((sim.phase === "play" ? Math.min(1, sim.beat / 5) : 1) - current.warm) * STEP * 1.2;
    current.link = sim.link.v;
  }
  function sample(alpha) {
    const t = Math.min(1, Math.max(0, alpha));
    for (let i = 0; i < 2; i++) {
      const h = sim.heroes[i], p = pose.heroes[i], q = before.heroes[i];
      Object.assign(p, h);
      if (Math.abs(h.x - q.x) + Math.abs(h.y - q.y) + Math.abs(h.z - q.z) <= 2) blend(p, q, h, HERO, t);
    }
    for (const s of sim.solids) blend(pose.solids[s.id], before.solids[s.id], s, SOLID, t);
    for (const d of sim.devices) {
      const p = pose.devices[d.id];
      p.on = d.on; p.lit = d.lit; p.state = d.state; p.idle = d.idle; p.hot = false;
      blend(p, before.devices[d.id], d, DEVICE, t);
      if (d.type === "mirror") {
        for (const beam of sim.beams) for (const point of beam.points) if (point[0] === d.x && point[1] === d.z) p.hot = true;
      }
    }
    blend(pose, last, current, MOTION, t);
    pose.rings.length = sim.rings.length;
    for (let i = 0; i < sim.rings.length; i++) {
      const ring = ringPool[i] ??= {};
      ring.r = sim.rings[i].r - (1 - t) * STEP * sim.def.guardian.ring.speed;
      pose.rings[i] = ring;
    }
    return pose;
  }
  reset();
  return { reset, remember, advance, sample };
}
