// Deterministic 60 Hz demolition. Only + - * / and Math.sqrt touch the state, so
// every engine that replays a run lands on the same bits. No DOM, no WebGL.
import {
  BEAM, COLUMN, DECK_Y, DRIVE, DRUM, LENGTH, PANEL, SLAB, TANK, WALL, ZONES, buildLevel, zoneAt,
} from "./level.js";

const DT = 1 / 60, GRAVITY = 13;
export const STAND = 0, BLOCK = 1, FREE = 2, REST = 3, GONE = 4;

const POINTS = [12, 16, 6, 24, 150, 25, 15];
const RULES = {
  relaxed: { reload: 34, power: 1.2, safety: 1.75, lean: .3, clock: 125, hurt: .6 },
  standard: { reload: 40, power: 1, safety: 1.95, lean: .34, clock: 110, hurt: 1 },
  expert: { reload: 44, power: .92, safety: 2.1, lean: .38, clock: 96, hurt: 1.5 },
};
const MAX_FREE = 380, CHAIN_STEP = 70, CHAIN_TICKS = 160, RAM_COST = 50, RAM_TICKS = 105;

// Static spatial hash over the standing level, shared by every simulation.
const CELL = 4, NX = 26, NY = 14, NZ = 180, X0 = -52, Z0 = 24;
const cellX = (x) => Math.max(0, Math.min(NX - 1, Math.floor((x - X0) / CELL)));
const cellY = (y) => Math.max(0, Math.min(NY - 1, Math.floor(y / CELL)));
const cellZ = (z) => Math.max(0, Math.min(NZ - 1, Math.floor((Z0 - z) / CELL)));
// Rubble height field in 2 m cells.
const PX = 48, PZ = 360, P0 = -48;

let shared = null;
function base() {
  if (shared) return shared;
  const { nodes, structures } = buildLevel();
  const cells = Array.from({ length: NX * NY * NZ }, () => []);
  nodes.forEach((n, id) => {
    n.id = id;
    for (let a = cellX(n.x - n.hx); a <= cellX(n.x + n.hx); a++)
      for (let b = cellY(n.y - n.hy); b <= cellY(n.y + n.hy); b++)
        for (let c = cellZ(n.z + n.hz); c <= cellZ(n.z - n.hz); c++) cells[a + NX * (b + NY * c)].push(id);
    n.below = [];
    n.need = 0;
  });
  // Who holds whom. Members are stored from the ground up, so one ordered pass
  // over a structure settles every support question.
  for (const s of structures) {
    const own = nodes.slice(s.first, s.last);
    const at = (type, storey, gi, gk) => own.find((n) => n.type === type && n.storey === storey && n.gi === gi && n.gk === gk);
    const hold = (n, need, list) => { n.below = list.filter(Boolean).map((b) => b.id); n.need = need; };
    s.weights = [];
    for (const n of own) {
      if (s.kind === "frame") {
        const { gi: i, gk: k, storey: j } = n;
        if (n.type === COLUMN && j) hold(n, 1, [at(COLUMN, j - 1, i, k), ...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => at(SLAB, j - 1, i - a, k - b))]);
        if (n.type === SLAB) hold(n, 2, [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => at(COLUMN, j, i + a, k + b)));
        if (n.type === PANEL && j) {
          const along = n.side < 2;
          hold(n, 1, [
            at(COLUMN, j, i, k), at(COLUMN, j, i + (along ? 1 : 0), k + (along ? 0 : 1)),
            at(SLAB, j - 1, along ? i : Math.min(i, s.nx - 1), along ? Math.min(k, s.nd - 1) : k),
          ]);
        }
      } else if (s.kind === "stack" || (s.kind === "silo" && n.storey > 1) || (s.kind === "crane" && n.part === "mast")) {
        if (n.storey) hold(n, 1, own.filter((b) => b.storey === n.storey - 1 && b.type === COLUMN));
      } else if (s.kind === "silo") {
        if (n.storey === 1) hold(n, 2, own.filter((b) => b.storey === 0));
      } else if (s.kind === "crane") {
        const i = own.indexOf(n), cab = s.s;
        hold(n, 1, [own[n.part === "load" ? cab + 4 : i === cab || i === cab + 1 || i === cab + 7 ? (i === cab ? cab - 1 : cab) : i - 1]]);
      } else if (s.kind === "bridge") {
        if (n.type === COLUMN && n.storey) hold(n, 1, own.filter((b) => b.storey === n.storey - 1 && b.gi === n.gi && b.gk === n.gk));
      }
    }
    s.count = own.length;
    s.columns = Array.from({ length: s.s }, (_, j) => own.filter((n) => n.type === COLUMN && n.storey === j).map((n) => n.id));
    // Tributary load each column line was designed for.
    s.design = s.columns.map((c, j) => loadAbove(own, s, j) / Math.max(1, c.length));
  }
  shared = { nodes, structures, cells };
  return shared;
}
function loadAbove(own, s, j) {
  let w = 0;
  for (const n of own) if (n.storey > j || (n.storey === j && n.type === SLAB)) w += n.weight;
  return w;
}

export function createSimulation({ seed = 721, difficulty = "standard", finish = () => {}, sound = () => {} } = {}) {
  const rules = RULES[difficulty] ?? RULES.standard;
  const { nodes: plan, structures: sites, cells } = base();
  const nodes = plan.map((n) => ({
    id: n.id, plan: n, st: STAND, hp: n.hp, x: n.x, y: n.y, z: n.z, vx: 0, vy: 0, vz: 0,
    qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 0, fuse: 0, age: 0, calm: 0, hurt: false,
  }));
  const sites_ = sites.map((s) => ({ id: s.id, plan: s, standing: s.count, due: 0, razed: false, falling: 0, strain: 0 }));
  const pile = new Float64Array(PX * PZ), stamp = new Int32Array(plan.length);
  let g, blocks, free, rest, shells, fuses, events, mark, rnd;

  const random = () => {
    rnd = (rnd + 0x6d2b79f5) | 0;
    let t = Math.imul(rnd ^ (rnd >>> 15), 1 | rnd);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const spread = (a) => (random() - .5) * 2 * a;
  const emit = (t, x, y, z, a = 0, b = 0, c = 0) => { if (events.length < 900) events.push({ t, x, y, z, a, b, c }); };

  function reset() {
    for (const n of nodes) {
      const p = n.plan;
      n.st = STAND; n.hp = p.hp; n.x = p.x; n.y = p.y; n.z = p.z;
      n.vx = n.vy = n.vz = n.qx = n.qy = n.qz = n.wx = n.wy = n.wz = 0; n.qw = 1;
      n.fuse = n.age = n.calm = 0; n.hurt = false;
    }
    for (const s of sites_) { s.standing = s.plan.count; s.due = s.falling = s.strain = 0; s.razed = false; }
    pile.fill(0); stamp.fill(0);
    blocks = []; free = []; rest = []; shells = []; fuses = []; events = []; mark = 0; rnd = seed | 0;
    g = {
      tick: 0, d: 0, x: 0, vx: 0, y: 0, speed: 6, score: 0, chain: 0, chainLeft: 0, best: 1, charge: 60, ram: 0,
      reload: 20, aim: 0, target: -1, hull: 100, stun: 0, ring: null, zone: 0, felled: 0, wrecked: 0, shots: 0,
      note: "", noteLeft: 0, done: false,
    };
  }

  const mult = () => Math.min(8, 1 + Math.floor(g.chain / CHAIN_STEP));
  const say = (text, ticks = 100) => { g.note = text; g.noteLeft = ticks; };

  // ---- rubble -------------------------------------------------------------
  const pileAt = (x, z) => {
    const i = Math.floor((x - P0) / 2), k = Math.floor((Z0 - z) / 2);
    return i < 0 || k < 0 || i >= PX || k >= PZ ? 0 : pile[i + PX * k];
  };
  function heap(x, z, volume) {
    const i = Math.floor((x - P0) / 2), k = Math.floor((Z0 - z) / 2);
    if (i < 1 || k < 1 || i >= PX - 1 || k >= PZ - 1) return;
    const c = i + PX * k, add = volume * .2;
    let to = c;
    // Slide downhill once so mounds spread instead of spiking.
    for (const o of [c - 1, c + 1, c - PX, c + PX]) if (pile[o] < pile[to] - .35) to = o;
    pile[to] = Math.min(3.2, pile[to] + add);
    emit("heap", x, pile[to], z, volume);
  }

  // ---- damage -------------------------------------------------------------
  function near(x, y, z, r, visit) {
    mark++;
    for (let c = cellZ(z + r), c1 = cellZ(z - r); c <= c1; c++)
      for (let b = cellY(y - r), b1 = cellY(y + r); b <= b1; b++)
        for (let a = cellX(x - r), a1 = cellX(x + r); a <= a1; a++) {
          const list = cells[a + NX * (b + NY * c)];
          for (let i = 0; i < list.length; i++) {
            const id = list[i];
            if (stamp[id] === mark) continue;
            stamp[id] = mark;
            if (nodes[id].st === STAND) visit(nodes[id]);
          }
        }
  }
  // Distance from a point to a member's box.
  function gap(n, x, y, z) {
    const p = n.plan;
    const a = Math.max(0, Math.abs(x - p.x) - p.hx), b = Math.max(0, Math.abs(y - p.y) - p.hy), c = Math.max(0, Math.abs(z - p.z) - p.hz);
    return Math.sqrt(a * a + b * b + c * c);
  }

  function award(n) {
    const s = sites_[n.plan.s];
    s.standing--;
    s.due = s.due || g.tick + 5;
    g.wrecked++;
    g.score += POINTS[n.plan.type] * mult();
    g.chain++;
    g.best = Math.max(g.best, mult());
    g.chainLeft = CHAIN_TICKS;
    g.charge = Math.min(100, g.charge + .22);
    if (!s.razed && s.plan.count > 6 && s.standing < s.plan.count * .45) {
      s.razed = true;
      g.felled++;
      const points = s.plan.value * mult();
      g.score += points;
      g.charge = Math.min(100, g.charge + 12);
      emit("raze", s.plan.x, Math.min(16, s.plan.top * .6), s.plan.z, points, s.id);
      say((mult() > 1 ? "Chain ×" + mult() + " · Collapse +" : "Structure down +") + points, 90);
      sound("coin");
    }
  }

  function toFree(n, vx, vy, vz, spin) {
    const p = n.plan;
    if (free.length >= MAX_FREE && p.type !== COLUMN) return shatter(n, vx, vy, vz);
    n.st = FREE; n.age = n.calm = 0;
    n.vx = vx; n.vy = vy; n.vz = vz;
    n.wx += spread(spin); n.wy += spread(spin * .6); n.wz += spread(spin);
    free.push(n);
  }
  function shatter(n, vx = n.vx, vy = n.vy, vz = n.vz) {
    const p = n.plan;
    n.st = GONE;
    n.vx = vx; n.vy = vy; n.vz = vz;
    emit("shatter", n.x, n.y, n.z, n.id, vx, vz);
    heap(n.x, n.z, 8 * p.hx * p.hy * p.hz);
  }
  // A standing member gives way.
  function fail(n, vx = 0, vy = 0, vz = 0, hard = 0) {
    if (n.st !== STAND) return;
    award(n);
    const p = n.plan;
    if (p.type === TANK || p.type === DRUM) return ignite(n);
    emit("break", n.x, n.y, n.z, n.id, hard);
    if (hard > .5 && p.type !== BEAM && p.part !== "trestle" && random() < hard * .62) shatter(n, vx * .7, vy * .7 + 1, vz * .7);
    else toFree(n, vx, vy, vz, 1 + hard * 3);
  }
  function ignite(n) {
    n.st = GONE;
    const big = n.plan.type === TANK;
    emit(big ? "tank" : "drum", n.x, n.y, n.z);
    blast(n.x, n.y, n.z, big ? 11 : 5.2, big ? 300 : 95, big ? 17 : 9);
    if (big) { say("Fuel tank cook-off!", 70); sound("hit"); }
  }
  function strike(n, amount, vx, vy, vz, hard) {
    if (n.st !== STAND) return false;
    n.hp -= amount;
    if (n.hp > 0) return false;
    if (n.plan.type === TANK || n.plan.type === DRUM) {
      // Cook off a few ticks later so chains ripple instead of popping at once.
      if (!n.fuse) { n.fuse = g.tick + 4 + Math.floor(random() * 9); fuses.push(n); }
      return true;
    }
    fail(n, vx, vy, vz, hard);
    return true;
  }
  function blast(x, y, z, r, power, push) {
    near(x, y, z, r, (n) => {
      const d = gap(n, x, y, z);
      if (d >= r) return;
      const f = 1 - d / r, dx = n.x - x, dy = n.y - y + 1.5, dz = n.z - z;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + .5, k = push * f / l;
      strike(n, power * f * (n.plan.type === PANEL ? 1.3 : 1), dx * k + spread(2), Math.abs(dy * k) * .8 + random() * 3, dz * k + spread(2), f);
    });
    for (const n of free) {
      const dx = n.x - x, dy = n.y - y + 1, dz = n.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > r * 1.2) continue;
      const k = push * (1 - d / (r * 1.25)) / (d + .6);
      n.vx += dx * k; n.vy += Math.abs(dy) * k * .7 + 1.5; n.vz += dz * k; n.calm = 0;
    }
  }

  // ---- structures ---------------------------------------------------------
  function solve(s) {
    const p = s.plan;
    let changed = false, released = 0;
    if (p.kind === "tank" || p.kind === "drums" || p.kind === "wall") return;
    // Anything that lost its footing comes loose.
    for (let id = p.first; id < p.last; id++) {
      const n = nodes[id];
      if (n.st !== STAND || !n.plan.need) continue;
      let held = 0;
      for (const b of n.plan.below) if (nodes[b].st === STAND) held++;
      if (held < n.plan.need) {
        fail(n, spread(.8), -.4 - random(), spread(.8), .2);
        changed = true;
        if (++released > 26) break; // Peel large failures over a few ticks.
      }
    }
    if (p.kind === "bridge") changed = solveSpan(s) || changed;
    if (!changed) for (let j = 0; j < p.s; j++) if (weigh(s, j)) { changed = true; break; }
    if (changed) s.due = g.tick + 4;
  }

  // A girder needs an unbroken path to a pier, and cannot cantilever past three.
  function solveSpan(s) {
    const p = s.plan, deck = p.last - 8;
    const pier = (side) => p.columns[2].filter((id) => nodes[id].st === STAND && (nodes[id].plan.gi < 2) === (side === 0)).length >= 2;
    const left = pier(0), right = pier(1);
    const up = (i) => nodes[deck + i].st === STAND;
    let a = 0, b = 7, changed = false;
    if (left) while (a < 8 && up(a)) a++;
    if (right) while (b >= 0 && up(b)) b--;
    if (left && right && a === 8) return false;
    for (let i = 0; i < 8; i++) {
      const held = (left && i < Math.min(a, 4)) || (right && i > Math.max(b, 3));
      if (up(i) && !held) { fail(nodes[deck + i], spread(.5), -.6, spread(.5), 0); changed = true; }
    }
    return changed;
  }

  // Compare the load over a storey with the columns still under it.
  function weigh(s, j) {
    const p = s.plan, columns = p.columns[j];
    if (!columns.length) return false;
    let cap = 0, cx = 0, cz = 0, live = 0;
    for (const id of columns) {
      const n = nodes[id];
      if (n.st !== STAND) continue;
      const c = .3 + .7 * n.hp / n.plan.hp;
      cap += c; cx += n.plan.x * c; cz += n.plan.z * c; live++;
    }
    if (live === columns.length && cap > columns.length * .7) return false;
    let w = 0, mx = 0, my = 0, mz = 0, count = 0;
    for (let id = p.first; id < p.last; id++) {
      const n = nodes[id], q = n.plan;
      if (n.st !== STAND || !(q.storey > j || (q.storey === j && q.type === SLAB))) continue;
      w += q.weight; mx += q.x * q.weight; my += q.y * q.weight; mz += q.z * q.weight; count++;
    }
    if (count < 4) return false;
    mx /= w; my /= w; mz /= w;
    let ex = 0, ez = 0;
    if (live) { ex = (mx - cx / cap) / p.ex; ez = (mz - cz / cap) / p.ez; }
    const lean = Math.sqrt(ex * ex + ez * ez), ratio = w / Math.max(.001, cap * p.design[j] * rules.safety);
    if (live && lean < rules.lean && ratio < 1) {
      if (ratio > .74 && g.tick - s.strain > 40) { s.strain = g.tick; emit("creak", p.x, (j + .5) * p.h, p.z, s.id, j); }
      return false;
    }
    if (live && ratio >= 1 && lean < rules.lean) {
      // Overloaded but level: the weakest columns crush one after another.
      let weakest = null;
      for (const id of columns) if (nodes[id].st === STAND && (!weakest || nodes[id].hp < weakest.hp)) weakest = nodes[id];
      emit("creak", weakest.x, weakest.y, weakest.z, s.id, j);
      fail(weakest, spread(2), 1, spread(2), 1);
      return true;
    }
    topple(s, j, w, mx, my, mz, ex, ez, lean);
    return true;
  }

  function topple(s, j, w, mx, my, mz, ex, ez, lean) {
    const p = s.plan, ids = [];
    if (p.fall) { const l = Math.sqrt(p.fall[0] * p.fall[0] + p.fall[1] * p.fall[1]); ex = p.fall[0] / l; ez = p.fall[1] / l; lean = 1; }
    for (const id of p.columns[j]) if (nodes[id].st === STAND) fail(nodes[id], ex * 3 + spread(2), 1, ez * 3 + spread(2), .8);
    for (let id = p.first; id < p.last; id++) {
      const n = nodes[id], q = n.plan;
      if (n.st !== STAND || !(q.storey > j || (q.storey === j && q.type === SLAB))) continue;
      award(n);
      n.st = BLOCK; ids.push(id);
    }
    const base = j * p.h, tips = lean > .08;
    const b = {
      s: s.id, ids, x: mx, y: my, z: mz, ox: mx, oy: my, oz: mz, vx: 0, vy: 0, vz: 0,
      qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 0, storey: j, hinge: null, age: 0, split: 0,
    };
    if (tips) {
      const l = Math.max(.001, Math.sqrt(ex * ex + ez * ez)), dx = ex / l, dz = ez / l;
      const back = Math.min(1.5, .14 * Math.min(p.ex, p.ez) + .35);
      b.hinge = { x: mx - dx * back, y: base + .4, z: mz - dz * back };
      b.wx = dz * .1; b.wz = -dx * .1; // Tip over the edge that failed.
    }
    s.falling++;
    blocks.push(b);
    emit("topple", mx, base, mz, s.id, tips ? 1 : 0, p.top);
    if (p.top > 14) say(tips ? "Timber! It is coming down" : "Pancake collapse", 110);
    sound("land");
  }

  function turn(b, dt) {
    const { qx, qy, qz, qw } = b, h = dt * .5;
    const x = qx + h * (b.wx * qw + b.wy * qz - b.wz * qy), y = qy + h * (b.wy * qw + b.wz * qx - b.wx * qz);
    const z = qz + h * (b.wz * qw + b.wx * qy - b.wy * qx), w = qw - h * (b.wx * qx + b.wy * qy + b.wz * qz);
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    b.qx = x * l; b.qy = y * l; b.qz = z * l; b.qw = w * l;
  }
  // Half height of a rotated box.
  const reach = (n) => {
    const p = n.plan, { qx: x, qy: y, qz: z, qw: w } = n;
    return Math.abs(2 * (x * y + w * z)) * p.hx + Math.abs(1 - 2 * (x * x + z * z)) * p.hy + Math.abs(2 * (y * z - w * x)) * p.hz;
  };

  function moveBlock(b) {
    b.age++;
    if (b.hinge) {
      const h = b.hinge;
      let rx = b.x - h.x, ry = b.y - h.y, rz = b.z - h.z;
      const k = 1.7 * GRAVITY / (1.33 * (rx * rx + ry * ry + rz * rz)) * DT;
      b.wx += rz * k; b.wz -= rx * k;
      const ax = b.wx * DT, az = b.wz * DT;
      b.vx = -b.wz * ry; b.vz = b.wx * ry; b.vy = b.wz * rx - b.wx * rz;
      b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
      // Hold the arm length so the rotation stays rigid.
      rx = b.x - h.x; ry = b.y - h.y; rz = b.z - h.z;
      const l = Math.sqrt(rx * rx + ry * ry + rz * rz), want = Math.sqrt((b.ox - h.x) * (b.ox - h.x) + (b.oy - h.y) * (b.oy - h.y) + (b.oz - h.z) * (b.oz - h.z));
      const f = want / l;
      b.x = h.x + rx * f; b.y = h.y + ry * f; b.z = h.z + rz * f;
      turn(b, DT);
      if (ax * ax + az * az > 1 || 1 - 2 * (b.qx * b.qx + b.qz * b.qz) < .8) { b.hinge = null; crack(b); }
    } else {
      b.vy -= GRAVITY * DT;
      b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
      turn(b, DT);
    }
    const { qx, qy, qz, qw } = b, speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    let kept = 0, shed = 0;
    for (let i = 0; i < b.ids.length; i++) {
      const n = nodes[b.ids[i]], p = n.plan, x = p.x - b.ox, y = p.y - b.oy, z = p.z - b.oz;
      const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
      const lx = x + qw * tx + qy * tz - qz * ty, ly = y + qw * ty + qz * tx - qx * tz, lz = z + qw * tz + qx * ty - qy * tx;
      n.x = b.x + lx; n.y = b.y + ly; n.z = b.z + lz;
      n.qx = qx; n.qy = qy; n.qz = qz; n.qw = qw;
      let hit = n.y - reach(n) * .8 < pileAt(n.x, n.z);
      if (!hit && !b.hinge && (b.age + i) % 2 === 0) hit = crash(n, p.weight * 1.6 + 2, speed + 2, b.s, b.storey);
      if (!hit) { b.ids[kept++] = b.ids[i]; continue; }
      shed++;
      // Velocity of this point on the rotating block.
      const vx = b.vx + b.wy * lz - b.wz * ly, vy = b.vy + b.wz * lx - b.wx * lz, vz = b.vz + b.wx * ly - b.wy * lx;
      const v = Math.sqrt(vx * vx + vy * vy + vz * vz);
      n.wx = b.wx; n.wy = b.wy; n.wz = b.wz;
      if (v > 5) emit("land", n.x, Math.max(.2, n.y), n.z, p.weight * v, v);
      if (v > 6 && brittle(p) && random() < .5) shatter(n, vx * .5 + spread(3), Math.abs(vy) * .25, vz * .5 + spread(3));
      else toFree(n, vx * .55 + spread(1.6), Math.max(-3, vy * .3) + random() * 2, vz * .55 + spread(1.6), 2);
    }
    b.ids.length = kept;
    if (shed) {
      const f = Math.max(.35, 1 - 1.15 * shed / (kept + shed));
      b.vx *= f; b.vy *= f; b.vz *= f; b.wx *= f; b.wz *= f;
      if (b.hinge && b.hinge.y > 1) b.hinge = null;
    }
    if (kept && (kept < 5 || b.age > 900 || b.y < 1.2)) {
      for (const id of b.ids) toFree(nodes[id], b.vx + spread(1), b.vy, b.vz + spread(1), 1.5);
      b.ids.length = 0;
    }
  }
  const brittle = (p) => p.type !== BEAM && p.part !== "trestle" && p.part !== "mast" && sites[p.s].skin !== "steel" && sites[p.s].kind !== "silo";

  // Tall masonry snaps in mid-air: the upper half lags the lower one.
  function crack(b) {
    if (b.split > 1) return;
    let lo = 99, hi = -1;
    for (const id of b.ids) { const j = plan[id].storey; lo = Math.min(lo, j); hi = Math.max(hi, j); }
    if (hi - lo < 3) return;
    const mid = lo + Math.floor((hi - lo + 1) * (.42 + random() * .2)), upper = b.ids.filter((id) => plan[id].storey > mid);
    if (upper.length < 3) return;
    b.ids = b.ids.filter((id) => plan[id].storey <= mid);
    b.split++;
    const c = { ...b, ids: upper, hinge: null, age: 0 };
    for (const [part, spin] of [[b, 1.12], [c, .8]]) recenter(part, spin);
    blocks.push(c);
    emit("crack", c.x, c.y, c.z, b.s);
    crack(c);
  }
  function recenter(b, spin) {
    let w = 0, x = 0, y = 0, z = 0;
    for (const id of b.ids) { const p = plan[id]; w += p.weight; x += p.x * p.weight; y += p.y * p.weight; z += p.z * p.weight; }
    x /= w; y /= w; z /= w;
    const dx = x - b.ox, dy = y - b.oy, dz = z - b.oz, { qx, qy, qz, qw } = b;
    const tx = 2 * (qy * dz - qz * dy), ty = 2 * (qz * dx - qx * dz), tz = 2 * (qx * dy - qy * dx);
    const lx = dx + qw * tx + qy * tz - qz * ty, ly = dy + qw * ty + qz * tx - qx * tz, lz = dz + qw * tz + qx * ty - qy * tx;
    b.vx += b.wy * lz - b.wz * ly; b.vy += b.wz * lx - b.wx * lz; b.vz += b.wx * ly - b.wy * lx;
    b.x += lx; b.y += ly; b.z += lz; b.ox = x; b.oy = y; b.oz = z;
    b.wx *= spin; b.wz *= spin;
  }

  // Moving wreckage against whatever still stands.
  function crash(n, mass, speed, own = -1, storey = 0) {
    if (speed < 3.5 || n.y > 56) return false;
    const list = cells[cellX(n.x) + NX * (cellY(n.y) + NY * cellZ(n.z))];
    for (let i = 0; i < list.length; i++) {
      const o = nodes[list[i]], p = o.plan;
      if (o.st !== STAND || (p.s === own && p.storey >= storey)) continue;
      if (Math.abs(n.x - p.x) > p.hx + .5 || Math.abs(n.y - p.y) > p.hy + .5 || Math.abs(n.z - p.z) > p.hz + .5) continue;
      strike(o, mass * speed * 1.5, n.vx * .4 + spread(1), 0, n.vz * .4 + spread(1), .7);
      return true;
    }
    return false;
  }

  function moveFree() {
    let kept = 0;
    for (let i = 0; i < free.length; i++) {
      const n = free[i], p = n.plan;
      if (n.st !== FREE) continue;
      n.age++;
      n.vy -= GRAVITY * DT;
      n.x += n.vx * DT; n.y += n.vy * DT; n.z += n.vz * DT;
      if (n.x > 33 || n.x < -33) { n.x = n.x > 0 ? 33 : -33; n.vx *= -.3; }
      turn(n, DT);
      const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy + n.vz * n.vz);
      if (speed > 4 && (n.age + i) % 3 === 0 && crash(n, p.weight + 1, speed)) {
        n.vx *= -.25; n.vz *= -.25; n.vy *= .3;
        emit("land", n.x, n.y, n.z, p.weight * speed, speed);
        if (brittle(p) && speed > 8) { shatter(n); continue; }
      }
      const e = reach(n), ground = pileAt(n.x, n.z);
      if (n.y - e < ground) {
        const v = -n.vy;
        n.y = Math.min(ground + e, n.y + .35);
        if (v > 5) {
          emit("land", n.x, ground + .1, n.z, p.weight * v, v);
          if (brittle(p) && random() < (v - 4) * .09) { shatter(n, n.vx * .6, v * .25, n.vz * .6); continue; }
        }
        n.vy = v > 1.6 ? v * .2 : 0;
        n.vx *= .84; n.vz *= .84; n.wy *= .8;
        // Lay the thinnest side flat.
        const { qx: x, qy: y, qz: z, qw: w } = n;
        let ax, ay, az;
        if (p.hx <= p.hy && p.hx <= p.hz) { ax = 1 - 2 * (y * y + z * z); ay = 2 * (x * y + w * z); az = 2 * (x * z - w * y); }
        else if (p.hy <= p.hz) { ax = 2 * (x * y - w * z); ay = 1 - 2 * (x * x + z * z); az = 2 * (y * z + w * x); }
        else { ax = 2 * (x * z + w * y); ay = 2 * (y * z - w * x); az = 1 - 2 * (x * x + y * y); }
        const f = ay < 0 ? -.55 : .55;
        n.wx = n.wx * .84 - az * f; n.wz = n.wz * .84 + ax * f;
        if (speed < 1.2 && ax * ax + az * az < .05) n.calm++;
      }
      if (n.calm > 14 || n.age > 540) {
        n.st = REST; n.vx = n.vy = n.vz = n.wx = n.wy = n.wz = 0;
        rest.push(n);
        heap(n.x, n.z, 2.2 * p.hx * p.hy * p.hz);
        continue;
      }
      free[kept++] = n;
    }
    free.length = kept;
  }

  // ---- weapon -------------------------------------------------------------
  function acquire() {
    const rz = -g.d;
    let best = -1, top = -1e9;
    for (const s of sites_) {
      const p = s.plan, ahead = rz - p.z;
      if (ahead < -p.ez || ahead > 82 + p.ez || s.razed || p.kind === "wall") continue;
      const hurt = 1 - s.standing / p.count;
      const consider = (id) => {
        const n = nodes[id], q = n.plan;
        if (n.st !== STAND || n.fuse) return;
        const dz = rz - q.z, dx = q.x - g.x;
        if (dz < 9 || dz > 78) return;
        const dist = Math.sqrt(dx * dx + dz * dz), bearing = dx / dist;
        if (bearing > .86 || bearing < -.86) return;
        const off = Math.abs(bearing - g.aim);
        let v = q.type === TANK ? 2.6 : q.type === DRUM ? .7 : q.part === "trestle" ? 2 : 1.9;
        v += Math.min(.8, p.value / 2400) + hurt * 1.5 - off * 3.4 - dist * .021 - q.storey * .5 + (1 - n.hp / q.hp) * .3;
        // The road-facing line of columns fails first and tips the frame outward.
        v -= Math.abs(q.x) * .035;
        if (p.fall) v += .75;
        if (v > top) { top = v; best = id; }
      };
      if (p.columns[0].length) { for (const id of p.columns[0]) consider(id); if (p.s > 1 && p.kind !== "silo") for (const id of p.columns[1]) consider(id); }
      else for (let id = p.first; id < p.last; id++) consider(id);
    }
    g.target = best;
  }
  const muzzle = () => ({ x: g.x + g.aim * 2.6, y: g.y + 3.9, z: -g.d - 2.4 });
  function fire() {
    const m = muzzle(), t = g.target >= 0 ? nodes[g.target] : null;
    const tx = t ? t.x : g.x + g.aim * 46, ty = t ? Math.min(t.y, 3.2 + t.plan.storey * 3.6) : .4, tz = t ? t.z : m.z - 46;
    const dx = tx - m.x, dy = ty - m.y, dz = tz - m.z, time = Math.sqrt(dx * dx + dz * dz) / 92;
    shells.push({ x: m.x, y: m.y, z: m.z, vx: dx / time, vy: dy / time + GRAVITY * .5 * time, vz: dz / time, age: 0 });
    g.reload = rules.reload;
    g.shots++;
    emit("shot", m.x, m.y, m.z, dx, dy, dz);
    sound("hit");
  }
  function moveShells() {
    let kept = 0;
    for (const s of shells) {
      let hit = false;
      for (let i = 0; i < 3 && !hit; i++) {
        s.vy -= GRAVITY * DT / 3;
        s.x += s.vx * DT / 3; s.y += s.vy * DT / 3; s.z += s.vz * DT / 3;
        if (s.y <= pileAt(s.x, s.z) + .1) hit = true;
        else if (s.y < 56) for (const id of cells[cellX(s.x) + NX * (cellY(s.y) + NY * cellZ(s.z))]) {
          if (nodes[id].st === STAND && gap(nodes[id], s.x, s.y, s.z) < .35) { hit = true; break; }
        }
      }
      if (hit) { emit("shell", s.x, Math.max(.3, s.y), s.z); blast(s.x, s.y, s.z, 4.7, 172 * rules.power, 13); }
      else if (++s.age < 100) shells[kept++] = s;
    }
    shells.length = kept;
  }

  // ---- rig ----------------------------------------------------------------
  function drive(input) {
    const late = g.tick > rules.clock * 60;
    const ram = g.ram > 0, rubble = pileAt(g.x, -g.d - 3);
    let want = late ? 10.5 : input.y > 0 ? 9.6 : input.y < 0 ? 4.6 : 7.2;
    if (ram) want = 17;
    if (g.stun > 0) { g.stun--; want *= .55; }
    if (!ram) want *= 1 - Math.min(.35, rubble * .3);
    g.speed += (want - g.speed) * (ram ? .09 : .045);
    const grip = 1 - Math.min(.3, rubble * .2);
    g.vx += (input.x * (ram ? 9 : 7.4) * grip - g.vx) * .11;
    g.x += g.vx * DT;
    if (g.x > DRIVE) { g.x = DRIVE; g.vx = 0; } else if (g.x < -DRIVE) { g.x = -DRIVE; g.vx = 0; }
    g.d += g.speed * DT;
    g.y += (Math.min(1.1, rubble * .55) - g.y) * .14;
    g.aim += (input.x * .52 - g.aim) * (input.x ? .078 : .032);
    if (input.altPressed && g.charge >= RAM_COST && !ram) {
      g.charge -= RAM_COST; g.ram = RAM_TICKS;
      g.ring = { x: g.x, z: -g.d, r: 2 };
      emit("ram", g.x, .3, -g.d);
      say("Turbo ram", 60);
      sound("boost");
    }
    if (g.ram > 0) { g.ram--; if (g.ram % 12 === 0) emit("wake", g.x, .2, -g.d + 3); }
    if (g.ring) {
      const r0 = g.ring.r, r1 = r0 + .75;
      g.ring.r = r1;
      // The wave cracks footings and sets off fuel as its front passes.
      near(g.ring.x, 1.5, g.ring.z, r1, (n) => {
        if (n.plan.storey) return;
        const dx = n.x - g.ring.x, dz = n.z - g.ring.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < r0 || d >= r1) return;
        strike(n, 74 * rules.power * (1 - d / 40), dx / d * 7, 4, dz / d * 7, .6);
        sites_[n.plan.s].due ||= g.tick + 6;
      });
      if (r1 > 27) g.ring = null;
    }
    // The plow. Nothing standing can stop the rig, only cost it speed.
    const px = g.x, pz = -g.d - 3.4, wide = ram ? 4.4 : 2.5;
    near(px, 1.6, pz, wide + .5, (n) => {
      const p = n.plan;
      if (Math.abs(n.x - px) > wide + p.hx || Math.abs(n.z - pz) > (ram ? 3.6 : 2) + p.hz || p.y - p.hy > 3.6) return;
      const side = n.x >= px ? 1 : -1;
      if (strike(n, ram ? 400 : p.type === WALL || p.type === DRUM ? 60 : 9, side * (3 + random() * 4), 2.5 + random() * 3, -g.speed * (.8 + random() * .5), ram ? .8 : .35)) {
        emit("smash", n.x, 1, n.z, p.type);
        if (!ram) g.speed *= p.type === DRUM ? .97 : .86;
      } else g.speed *= .97;
    });
    if (g.tick % 3 === 0) {
      let kept = 0;
      for (const n of rest) {
        if (Math.abs(n.z - pz) < 3.4 && Math.abs(n.x - px) < 2.6 + n.plan.hx * .5) {
          const side = n.x >= px ? 1 : -1;
          toFree(n, side * (3.5 + random() * 3), 1.8 + random() * 2, -g.speed * .7, 1.5);
        } else rest[kept++] = n;
      }
      rest.length = kept;
      // Bulldoze the mound under the tracks out to the shoulders.
      const k = Math.floor((Z0 - pz) / 2);
      for (let dx = -2; dx <= 2; dx += 2) {
        const i = Math.floor((px + dx - P0) / 2), c = i + PX * k;
        if (i > 2 && i < PX - 3 && k > 0 && k < PZ && pile[c] > .12) {
          const out = i + (dx < 0 || (!dx && random() < .5) ? -2 : 2);
          pile[out + PX * k] = Math.min(3.2, pile[out + PX * k] + pile[c] * .3);
          pile[c] *= .62;
          emit("plow", px + dx, .3, pz, pile[c]);
        }
      }
    }
    // Falling wreckage bruises the hull.
    const bump = (n, vy) => {
      if (n.hurt || n.y > 5.5 || vy > -4 || Math.abs(n.x - g.x) > 2.4 + n.plan.hx * .5 || Math.abs(n.z + g.d) > 4 + n.plan.hz * .5) return;
      n.hurt = true;
      const pain = Math.min(14, (1 + n.plan.weight) * 1.7) * rules.hurt * (ram ? .3 : 1);
      g.hull = Math.max(0, g.hull - pain);
      g.stun = Math.max(g.stun, ram ? 0 : 26);
      emit("clang", n.x, 3, n.z, pain);
      if (g.hull <= 0) {
        // Emergency repairs: the run always continues, but the bonuses are gone.
        g.hull = 30; g.charge = 0; g.chain = 0; g.stun = 110;
        say("Hull breached: emergency repairs", 130);
        sound("lose");
      }
    };
    for (const n of free) bump(n, n.vy);
    for (const b of blocks) if (b.y < 26 && Math.abs(b.z + g.d) < 45) for (const id of b.ids) bump(nodes[id], b.vy - 3);
  }

  function update(_dt, input = {}) {
    if (g.done) return;
    events.length = 0;
    g.tick++;
    const x = input.x > 0 ? 1 : input.x < 0 ? -1 : 0, y = input.y > 0 ? 1 : input.y < 0 ? -1 : 0;
    drive({ x, y, altPressed: Boolean(input.altPressed) });
    if (g.reload > 0) g.reload--;
    if (g.tick % 5 === 1) acquire();
    if (input.action && !g.reload) fire();
    moveShells();
    for (let i = 0; i < fuses.length; i++) {
      const n = fuses[i];
      if (n.fuse > g.tick) continue;
      fuses.splice(i--, 1);
      if (n.st === STAND) { award(n); ignite(n); }
    }
    for (const s of sites_) if (s.due && s.due <= g.tick) { s.due = 0; solve(s); }
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      moveBlock(b);
      if (!b.ids.length) { sites_[b.s].falling = Math.max(0, sites_[b.s].falling - 1); blocks.splice(i--, 1); }
    }
    moveFree();
    if (g.chainLeft > 0 && --g.chainLeft === 0) g.chain = 0;
    if (g.noteLeft > 0) g.noteLeft--;
    const zone = zoneAt(g.d);
    if (zone !== g.zone) { g.zone = zone; say(ZONES[zone].name, 150); emit("zone", g.x, 4, -g.d, zone); sound("chime"); }
    if (g.d >= LENGTH) {
      g.d = LENGTH;
      g.done = true;
      const left = Math.max(0, Math.floor(rules.clock - g.tick / 60));
      const hull = Math.round(g.hull);
      g.score += left * 25 + hull * 10;
      sound("win");
      const total = sites.filter((s) => s.count > 6).length;
      finish({
        score: g.score,
        title: g.felled >= total * .8 ? "Total demolition" : g.felled >= total * .4 ? "Skyline rewritten" : "Shift complete",
        detail: `${g.felled} of ${total} landmarks felled · best ×${g.best} · hull ${hull}%`,
      });
    }
  }

  function status() {
    const left = Math.max(0, Math.ceil(rules.clock - g.tick / 60));
    return {
      score: g.score,
      primary: "×" + mult(),
      secondary: g.ram > 0 ? "RAM" : Math.floor(g.charge) + "%",
      progress: Math.min(1, g.d / LENGTH),
      hint: g.noteLeft > 0 ? g.note
        : g.tick < 260 ? "Hold fire to bring down the towers"
        : g.charge >= 95 && !g.ram ? "Turbo ram ready"
        : left <= 10 && left ? left + " seconds on the clock"
        : ZONES[g.zone].name + " · hull " + Math.round(g.hull) + "%",
    };
  }

  // A bounded, clone-safe observation for tests, replays and bots.
  function inspect() {
    let sum = 0, standing = 0;
    for (const n of nodes) {
      if (n.st === STAND) standing++;
      else sum = (sum * 31 + n.st * 7 + Math.floor((n.x + 60) * 64) + Math.floor((n.y + 9) * 64) * 3) % 2147483647;
    }
    const near = [];
    for (const s of sites_) {
      const p = s.plan, ahead = -p.z - g.d;
      if (ahead < -4 || ahead > 95 || s.razed || p.kind === "wall") continue;
      near.push({ id: s.id, kind: p.kind, x: p.x, ahead, reach: p.ez, value: p.value, left: s.standing / p.count });
    }
    return {
      tick: g.tick, score: g.score, progress: Math.min(1, g.d / LENGTH), d: g.d, x: g.x, vx: g.vx, y: g.y, speed: g.speed,
      aim: g.aim, target: g.target, reload: g.reload, charge: g.charge, ram: g.ram, combo: mult(), chain: g.chain, best: g.best,
      hull: g.hull, zone: g.zone, felled: g.felled, wrecked: g.wrecked, shots: g.shots, clock: rules.clock - g.tick / 60,
      standing, falling: blocks.length, loose: free.length, resting: rest.length, checksum: sum, near, finished: g.done,
    };
  }

  reset();
  return {
    reset, update, status, inspect,
    // Live references for the renderer. Never written from outside.
    world: { nodes, sites: sites_, pile, get blocks() { return blocks; }, get shells() { return shells; }, get events() { return events; }, get rig() { return g; } },
  };
}

// Deterministic driver. `skill` runs from a cautious 0 to a ruthless 1.
export function botPolicy(s, skill = .5) {
  let best = null, top = -1e9;
  for (const n of s.near) {
    const ahead = n.ahead - n.reach;
    if (ahead < 8 || ahead > 74) continue;
    const v = n.value * (1.2 - n.left * .5) * (n.kind === "tank" ? 2.4 : 1) - Math.abs(n.ahead - 38) * 14 - Math.abs(n.x - s.x) * 6;
    if (v > top) { top = v; best = n; }
  }
  const side = best ? Math.sign(best.x) : 0;
  // Lean on the stick to swing the mortar, but keep clear of the drop zone.
  const lane = best && best.kind !== "bridge" ? side * (skill > .7 ? 5 : 2.5) : 0;
  const wantAim = best ? (best.x - s.x) / Math.max(12, best.ahead) : 0, slack = .16 - skill * .1;
  let x = 0;
  if (Math.abs(wantAim - s.aim) > slack) x = Math.sign(wantAim - s.aim);
  else if (Math.abs(lane - s.x) > 2) x = Math.sign(lane - s.x);
  if (Math.abs(s.x) > 7.5 && Math.sign(x) === Math.sign(s.x)) x = 0;
  const cluster = s.near.filter((n) => n.ahead > 2 && n.ahead < 26 && Math.abs(n.x - s.x) < 24).length;
  const y = skill < .2 ? 0 : skill > .7 ? (s.clock * 9.2 > (640 - s.d) + 12 && best ? -1 : 1) : best && best.left < .97 && s.tick % 240 < 90 ? -1 : 0;
  return {
    x, y, action: skill > .7 || (skill > .2 ? s.tick % 150 < 118 : s.tick % 150 < 80),
    alt: s.charge >= (skill > .7 ? 52 : 80) && s.ram === 0 && cluster >= (skill > .7 ? 1 : 2) && s.tick % 6 < 3,
  };
}

export { DECK_Y };
