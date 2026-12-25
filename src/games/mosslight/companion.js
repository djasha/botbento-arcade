// The sprite nobody is holding. It reads the current beat's plan from
// chapters.js, finds a way there over the level's waypoints and plays with the
// same six buttons as a person. No randomness and no transcendental maths: it
// runs inside the lockstep simulation when a friend drops out of a room.
import { BODY, LINK, STEP_UP, TALL, overlap } from "./sim.js";

const { abs, sqrt, min } = Math;
const dist = (x, z) => sqrt(x * x + z * z);

export function companion() {
  let path = [], goal = null, replan = 0, jumped = 0, best = 1e9, stall = 0, held = false, tapped = 0, stuckAt = "", polite = 0, lend = 0;
  const brain = { lost: false, think, buttons, get path() { return path; } };
  let s, h, mate, view;

  const place = id => {
    const n = s.def.nav[id];
    if (typeof n[0] !== "string") return { id, x: n[0], z: n[1], y: n[2] };
    const o = s.byId[n[0].slice(1)];
    return { id, x: o.x + n[1], z: o.z + n[2], y: o.y, on: n[1] || n[2] ? undefined : o.id };
  };
  const blocked = (x, z, y) => s.solids.some(o => o.on && o.y > y + STEP_UP && o.y - o.h < y + TALL && overlap(o, x, z, .34));
  /** Can it simply walk there, with floor all the way? */
  function clear(ax, az, ay, b) {
    const d = dist(b.x - ax, b.z - az), n = Math.ceil(d / .45);
    let y = ay;
    for (let i = 1; i <= n; i++) {
      const x = ax + (b.x - ax) * i / n, z = az + (b.z - az) * i / n, o = s.floorAt(x, z, y + STEP_UP, .12);
      if (!o || y - o.y > STEP_UP || blocked(x, z, o.y)) return false;
      y = o.y;
    }
    return abs(y - b.y) < .5;
  }
  function plan(target) {
    const next = path[0];
    path = [];
    if (clear(h.x, h.z, h.y, target)) return;
    const ids = Object.keys(s.def.nav), cost = {}, from = {}, open = [];
    let near = null, gap = 1e9;
    for (const id of ids) {
      const p = place(id), d = dist(p.x - h.x, p.z - h.z);
      if (d < 26 && abs(p.y - h.y) < 1.2 && clear(h.x, h.z, h.y, p)) { cost[id] = d; open.push(id); }
      const e = d + abs(p.y - h.y) * 3;
      if (e < gap) { gap = e; near = id; }
    }
    if (!open.length) { cost[near] = 0; open.push(near); }
    const seen = new Set();
    let end = null, endCost = 1e9;
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[k]]) k = i;
      const id = open.splice(k, 1)[0];
      if (seen.has(id)) continue;
      seen.add(id);
      const p = place(id), left = dist(p.x - target.x, p.z - target.z) + abs(p.y - target.y) * 2;
      const reach = p.on && p.on === target.solid ? 0 : left < 14 && clear(p.x, p.z, p.y, target) ? left : left * 4 + 40;
      if (cost[id] + reach < endCost) { endCost = cost[id] + reach; end = id; }
      for (const [a, b, , avail] of s.def.links) {
        const to = a === id ? b : b === id ? a : null;
        if (!to || seen.has(to) || avail && !avail(view)) continue;
        const q = place(to), c = cost[id] + dist(q.x - p.x, q.z - p.z) + abs(q.y - p.y);
        if (cost[to] === undefined || c < cost[to]) { cost[to] = c; from[to] = id; open.push(to); }
      }
    }
    for (let id = end; id; id = from[id]) path.unshift(id);
    // Keep going to the stop it already chose, and skip one it can see past.
    if (next && path.includes(next)) path.splice(0, path.indexOf(next));
    while (path.length > 1 && clear(h.x, h.z, h.y, place(path[1]))) path.shift();
  }
  const gate = (a, b) => {
    const link = s.def.links.find(l => l[0] === a && l[1] === b || l[0] === b && l[1] === a);
    // A wait condition is written for the way forward. Going back, ride opportunistically.
    return !link?.[2] || link[0] === b || link[2](view);
  };

  function wish(human) {
    const beat = s.def.beats[s.beat];
    view = {
      me: h, mate, pip: s.heroes[0], lumi: s.heroes[1], solo: human, tick: s.tick,
      on: id => s.dev[id].on, dev: id => s.dev[id], solid: id => s.byId[id], active: id => s.byId[id].on, rest: id => s.byId[id].on && s.byId[id].t > .95,
      near: (x, z, r) => dist(h.x - x, h.z - z) < r,
      pick(a, b) {
        const p = s.dev[a], q = s.dev[b], mp = dist(mate.x - p.x, mate.z - p.z), mq = dist(mate.x - q.x, mate.z - q.z);
        // Leave a friend the plate they are nearer to. Two companions split left and right.
        const mine = human ? mp < mq ? q : p : h.hero ? q : p;
        return { x: mine.x, z: mine.z, near: .4 };
      },
    };
    if (!beat || s.phase !== "play") return { x: mate.x, z: mate.z, y: mate.y, near: 2.4, sing: true };
    // Glow under a high golden relic, and it comes to stand there and lend a head.
    const relic = human && s.relics.find(r => !r.got && r.stand !== undefined && dist(mate.x - r.x, mate.z - r.z) < (lend ? 4.5 : 2.4) && abs(mate.y - r.stand) < 5 && abs(h.y - r.stand) < 5);
    if (!relic) lend = 0; else if (mate.casting) lend = 600; else if (lend) lend--;
    if (lend) return { x: relic.x, z: relic.z, y: relic.stand, near: .2 };
    const w = (h.hero ? beat.lumi : beat.pip) ?? beat.plan, a = w(view);
    if (!a.solid) return a;
    const o = s.byId[a.solid];
    return { ...a, x: o.x + a.ox, z: o.z + a.oz, y: o.y };
  }

  function think(state, hero, human) {
    s = state; h = s.heroes[hero]; mate = s.heroes[1 - hero];
    const out = { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false };
    if (h.down) { path = []; replan = 0; return out; }
    const a = wish(human);
    const target = { x: a.x, z: a.z, y: a.y ?? s.floorAt(a.x, a.z, 99)?.y ?? h.y, solid: a.solid };
    if (h.grounded && (replan-- <= 0 || goal && dist(goal.x - target.x, goal.z - target.z) > 1.5)) { plan(target); replan = 14; goal = target; }

    let to = target, wait = false;
    if (path.length) {
      let p = place(path[0]);
      const stand = p.on ? h.ground === p.on : dist(p.x - h.x, p.z - h.z) < .55 && abs(p.y - h.y) < .6;
      if (h.grounded && stand) {
        if (path.length === 1) { path = []; }
        else if (gate(path[0], path[1])) { path.shift(); replan = 14; p = place(path[0]); }
        else wait = true;
      }
      if (path.length) to = p;
    }
    let dx = to.x - h.x, dz = to.z - h.z, d = dist(dx, dz);
    const stop = path.length ? .3 : a.near ?? .8, moving = d > stop || !path.length && abs(target.y - h.y) > 1 && d > .2;
    if (moving && !(wait && d < .5)) { const k = min(1, d / .9) / (d || 1); out.x = dx * k; out.y = -dz * k; }
    if (d > 1.6 && d > .01) { out.x = dx / d; out.y = -dz / d; }

    // Hops: over a gap, up a ledge, over a snore.
    let hop = false;
    if (h.grounded && moving && d > .5) {
      const ux = dx / d, uz = dz / d, lead = .55, x = h.x + ux * lead, z = h.z + uz * lead;
      const ahead = s.floorAt(x, z, h.y + STEP_UP, .1);
      if (!ahead || h.y - ahead.y > 1.2) hop = d > .7;
      if (to.y > h.y + STEP_UP && (blocked(h.x + ux * .9, h.z + uz * .9, h.y) || d < 1.9)) hop = true;
      // Round a post on one side, and on the other if that did not help.
      const round = stall % 120 < 60 ? .9 : -.9;
      if (blocked(h.x + ux * .5, h.z + uz * .5, h.y) && to.y <= h.y + STEP_UP) { out.x += -uz * round; out.y += -ux * round; }
    }
    if (a.leap && h.grounded && d < 2.6) hop = true;
    const g = s.def.guardian?.ring;
    if (g && h.grounded) for (const ring of s.rings) {
      const r = dist(h.x - g.x, h.z - g.z) - ring.r;
      if (r > .4 && r < 1.25) hop = true;
    }
    if (!h.grounded && h.flutter && h.vy < 1 && jumped > 8 && !a.leap) {
      const drop = h.y - to.y, under = s.floorAt(h.x, h.z, h.y + .1, .1), t = drop > 0 ? (h.vy + sqrt(h.vy * h.vy + 54 * drop)) / 27 : 0;
      if (under && under.y > to.y - .3) ; // above the right floor already
      else if (d > .7 && 6 * t < d - .6 || drop < .15 && to.y > h.y - .2 && d > .5) hop = true;
    }
    // One at a time on a small stone.
    if (hop && h.grounded && path.length && d < 4 && dist(mate.x - to.x, mate.z - to.z) < 1.1 && abs(mate.y - to.y) < 1.5 && polite++ < 12) { hop = false; out.x = out.y = 0; }
    else if (h.grounded && !hop) polite = 0;
    // Come down beside a friend, not on their head, unless there is no floor there.
    const ax = h.x - mate.x, az = h.z - mate.z, off = dist(ax, az);
    if (!h.grounded && !a.leap && mate.grounded && h.y > mate.y + .3 && off < BODY + .25) {
      const side = ax * dz - az * dx < 0 ? -1 : 1, ux = dz / (d || 1) * side, uz = -dx / (d || 1) * side;
      const over = s.floorAt(mate.x + ux * BODY, mate.z + uz * BODY, h.y, 0);
      if (over && over.y > mate.y - .5) { out.x = ux; out.y = -uz; }
    }
    jumped = h.grounded ? 0 : jumped + 1;
    // A press needs a release first, the same as a thumb.
    out.pressed = hop && !held; held = hop;
    // One spring off a friend's head is fun. Let go before the next, to slide off.
    out.action = hop || !h.grounded && h.gliding && h.vy < 0 && !(h.springs && dist(mate.x - h.x, mate.z - h.z) < BODY);

    if (a.tap) { tapped = tapped > 0 ? tapped - 1 : 26; out.alt = tapped > 20; }
    else {
      tapped = 0;
      out.alt = Boolean(a.alt) && (path.length === 0 || Boolean(a.solid));
      // Sing back when a friend sings nearby.
      if (!out.alt && human && mate.casting && !moving && s.link.gap < LINK * .6 && s.beatTick % 240 > 40) out.alt = true;
      if (a.sing) out.alt = s.outro % 160 < 100;
    }
    if (out.alt && !h.casting) out.altPressed = true;

    // Stalled on the way somewhere, and not by choice.
    const key = s.beat + ":" + (path[0] ?? "goal");
    if (key !== stuckAt || d < best - .25 || wait || !moving) { stuckAt = key; best = moving ? d : 1e9; stall = 0; }
    else if (++stall > 330) { stall = 0; best = 1e9; path = []; replan = 0; brain.lost = true; }
    return out;
  }

  function buttons(state, hero) {
    const a = think(state, hero, false);
    brain.lost = false;
    const snap = (v, w) => abs(v) < .16 || abs(v) < abs(w) * .4142 ? 0 : v < 0 ? -1 : 1;
    return { ...a, x: snap(a.x, a.y), y: snap(a.y, a.x) };
  }
  return brain;
}
