import * as T from "three";
import { group, ball, box, hoop, disc, line, fuse, plated, wine, gold, cream, teal, red } from "./assets.js";
import { movingParts, capacity } from "./batch.js";
import { customerSigns } from "./signs.js";
import { SHELL, perks } from "./campaign.js";
import { cast, claim, craves, golden, mealAt, nooks, patron, stool, stop, tidy, tipAt, RISE, SETTLE, STOOL, STROLL, TABLE, THANK } from "./dining.js";

const clamp = x => Math.min(1, Math.max(0, x));
function smooth(x) {
  x = clamp(x);
  return x * x * (3 - 2 * x);
}
const tau = Math.PI * 2;
const SLIDE = 24, DANCE = 78, SHAKE = 39, EXIT = 104;
const clock = state => state.dayTick ?? state.frame;
const guest = () => ({
  id: 0, dish: "", name: "", slot: 0, vip: false, born: 0, arrival: 0, fromLeft: false,
  settled: false, served: false, from: 0, age: 0, mood: "", phase: "",
  patience: 1, holding: false, x: 0, z: 0, yaw: 0, gait: 0, lift: 0, size: 1, wave: 0, slide: 0,
  loved: false, seat: -1, at: 0, walk: 0, meal: 0, bill: 0, sit: 0, tip: false,
});
// The first two wait at the pass, the next two walk off, the last two eat in.
const PASS = 2, EATING = 4, GUESTS = 6;
// Where there are tables, passers-by swing around behind them.
const FRONT = -4.54, BACK = 1.12;
function detour(x) {
  x = Math.abs(x);
  return smooth((x - 2.7) / 0.8) * smooth((6.3 - x) / 0.5);
}

// Two live tickets, each with an independent outgoing guest. This observer
// runs once per simulation step, even during replay catch-up. A Cozy ticket
// never loses patience, so its walk uses the kitchen clock, not limit - ticks.
export function customerLine(state) {
  const guests = Array.from({ length: GUESTS }, guest);
  const bells = [{ kind: "arrival", x: -1 }, { kind: "arrival", x: 1 }];
  // A classic shift keeps no tables of its own, so the observer lays them.
  // The bistro is paid for every meal and seats its guests itself.
  const own = [null, null];
  const thanks = [0, 1].map((seat) => ({ kind: "tip", slot: -1, x: stool(state, seat), z: STOOL.z, points: 0, seat }));
  const treat = [0, 1].map((tray) => ({ kind: "loved", slot: -1, x: 0, z: 0, tray }));
  let orders, tier, bill;
  const thank = (seat) => bill.push(thanks[seat]);
  // Tier three offers two interchangeable service counters. Seat B at
  // the gilded counter and send premium dishes there from either tray.
  const vipOrder = (i, dish) => golden(state, i, dish);
  function enter(i, born) {
    const o = state.orders[i], g = guests[i];
    g.vip = vipOrder(i, o.dish);
    // Enter the wing from the central walkway while the outgoing guest
    // carries the box to the right. Keep separate lanes for two VIPs.
    g.fromLeft = i === 0 || (g.vip && !vipOrder(0, state.orders[0].dish));
    g.id = o.id;
    g.slot = i;
    g.dish = o.dish;
    g.name = patron(state, i, o.id, o.dish);
    g.loved = craves(g.name, o.dish);
    g.born = born;
    g.arrival = born + Math.round(((g.vip ? 83 : 94) + i * 16 + (born ? 47 : 0)) * (perks(state).walk ?? 1));
    g.served = g.settled = false;
    bells[i].x = g.vip ? 7.4 : i ? 1 : -1;
  }
  function reset() {
    orders = state.orders;
    tier = state.camp?.tier;
    for (let i = 0; i < 2; i++) {
      guests[i + PASS].id = guests[i + EATING].id = 0;
      own[i] = null;
      enter(i, 0);
    }
  }
  reset();
  function step(queue) {
    const now = clock(state);
    if (state.orders !== orders) reset();
    bill = queue;
    tidy(own, now, thank);
    const tables = state.camp ? state.tables : own;
    // Each replacement event names the tray, including simultaneous serves
    // and simultaneous expirations. Preserve the old guest before re-seating.
    let delivery = null;
    for (let j = 0; j < state.events.length; j++) {
      const e = state.events[j];
      if (e.kind === "serve") delivery = e;
      if (e.kind !== "order") continue;
      const i = e.tray, g = guests[i];
      let seat = -1;
      if (delivery && nooks(state)) {
        if (!state.camp) claim(own, i, g.vip, g.id, now, stool(state, 0), stool(state, 1));
        for (let k = 0; k < tables.length; k++) if (tables[k]?.id === g.id) seat = k;
      }
      const old = guests[seat < 0 ? i + PASS : seat + EATING];
      if (delivery && g.loved) {
        treat[i].x = stop(i, g.vip);
        treat[i].z = FRONT;
        queue.push(treat[i]);
      }
      old.seat = seat;
      old.loved = g.loved;
      if (seat >= 0) {
        old.at = tables[seat].x;
        old.walk = tables[seat].walk;
        old.meal = mealAt(tables[seat]);
        old.bill = tipAt(tables[seat]);
      }
      old.id = g.id;
      old.name = g.name;
      old.slot = i;
      old.vip = g.vip;
      old.dish = g.dish;
      old.born = now;
      old.served = !!delivery;
      old.from = delivery?.vip ? 7.4 : 0;
      delivery = null;
      enter(i, now);
    }
    for (let i = 0; i < 2; i++) {
      const g = guests[i], old = guests[i + PASS], diner = guests[i + EATING];
      if (diner.id && tables[i]?.id !== diner.id) diner.id = 0;
      if (old.id && now - old.born >= (old.served ? DANCE : SHAKE) + EXIT) old.id = 0;
      if (!g.settled && now >= g.arrival) {
        g.settled = true;
        queue.push(bells[i]);
      }
    }
    if (tier !== state.camp?.tier) {
      tier = state.camp?.tier;
      if (tier === 3) {
        // Cozy upgrades preserve both tickets. Only move guests whose
        // destination changes when the second pass opens.
        for (let i = 0; i < 2; i++) if (vipOrder(i, guests[i].dish)) enter(i, now);
      }
    }
  }
  function sample(alpha, idle = false, seconds = 0, still = false) {
    const now = Math.max(0, clock(state) - 1 + alpha);
    const laid = nooks(state);
    for (let j = 0; j < GUESTS; j++) {
      const g = guests[j], i = g.slot, side = i ? 1 : -1;
      if (j >= 2 && (idle || !g.id)) { g.size = 0; continue; }
      const o = state.orders[i];
      const age = g.age = Math.max(0, now - g.born);
      const base = g.vip ? 7.4 : 0;
      const here = stop(i, g.vip);
      const distance = g.vip ? (i ? 1.72 : 3.2) : 4.63;
      g.holding = false;
      g.lift = g.gait = g.wave = g.slide = 0;
      g.size = 1;
      g.mood = "happy";
      g.patience = 1;
      g.sit = 0;
      g.tip = false;
      g.x = here;
      g.z = FRONT;
      g.yaw = -side * 0.14;
      if (idle) {
        const t = still ? 0 : seconds * 1.22 + i * 1.8;
        g.phase = "ready";
        g.x = side * (2.25 + 1.31 * Math.sin(t));
        g.gait = still ? 0 : Math.cos(t) * 0.72;
        g.wave = 1;
        g.yaw = -side * 0.24 + g.gait * side * 0.55;
        g.age = seconds * 60;
        g.size = 1.13;
      } else if (j < 2) {
        const left = g.arrival - now;
        g.patience = state.mode === "cozy" ? 1 : clamp(o.ticks / o.limit);
        if (left > 0 && !still) {
          g.phase = "approach";
          const walk = clamp(left / (g.arrival - g.born));
          g.gait = smooth(left / 16);
          const direction = g.fromLeft ? -1 : 1;
          const crossing = direction === side && g.born;
          const path = direction === side ? distance : 4.08;
          g.x += direction * path * walk * (1.4 - 0.4 * walk);
          const aside = (0.58 + (crossing ? 0.65 * smooth((0.74 - walk) * 4) : 0)) * smooth(walk * 4);
          g.z -= laid ? Math.max(aside, BACK * detour(g.x)) : aside;
          g.yaw -= direction * g.gait * 0.86;
          g.size = smooth((age + (g.born ? 0 : 17)) / 16);
        } else {
          g.phase = left > -48 ? "ordering" : "waiting";
          g.wave = still ? 0 : smooth((48 + left) / 16) * smooth(-left / 8);
          g.mood = g.patience > 0.5 ? "happy" : g.patience >= 0.2 ? "eager" : "urgent";
        }
      } else if (j >= EATING) dine(g, age, still);
      else {
        const away = age - (g.served ? DANCE : SHAKE);
        const walk = clamp(away / EXIT);
        g.mood = g.served ? "joy" : "sad";
        g.phase = away >= 0 ? "leaving" : !g.served ? "disappointed" : age < SLIDE ? "receiving" : "celebrating";
        g.slide = g.served ? smooth(age / SLIDE) : 0;
        g.holding = g.served && age >= SLIDE;
        g.gait = still ? 0 : smooth(away / 16);
        g.x += side * distance * walk;
        g.z += laid ? -BACK * detour(g.x) : 0.095 * smooth(walk * 1.6);
        g.size = smooth((1 - walk) * 6);
        g.yaw += side * 1.2 * smooth(away / 25);
        if (!still && g.served) twirl(g, age, side);
        else if (!still) g.yaw += Math.sin(age * 0.56) * 0.33 * (1 - smooth(age / SHAKE));
      }
    }
    return guests;
  }
  function twirl(g, age, side) {
    const hop = clamp((age - SLIDE) / 46);
    g.lift = 2.46 * hop * (1 - hop);
    g.yaw += side * tau * smooth((hop - 0.19) / 0.7);
  }
  // Cheer, carry the tray to a stool, eat it warm, wave and stroll away.
  function dine(g, age, still) {
    // `side` is the side of the table the stool is on.
    const to = g.at, side = to < (g.seat ? TABLE.x : -TABLE.x) ? -1 : 1;
    const facing = g.slot ? 1 : -1, from = g.x, way = Math.sign(to - from);
    g.mood = "joy";
    g.slide = smooth(age / SLIDE);
    g.holding = age >= SLIDE;
    if (age < RISE) {
      g.phase = age < SLIDE ? "receiving" : "celebrating";
      if (!still) twirl(g, age * 1.15, facing);
      return;
    }
    const u = clamp((age - RISE) / g.walk);
    g.x = from + (to - from) * smooth(u / 0.86);
    if (u < 1) {
      g.phase = "seating";
      // Around the other guest first, then around the table.
      const cross = way !== facing ? smooth(u * 5) : 0;
      const home = smooth((u - 0.76) / 0.24);
      g.z -= BACK * Math.max(cross, detour(g.x)) * (1 - home);
      g.z += (STOOL.z - FRONT) * home;
      g.gait = still ? 0 : smooth(u * 7) * smooth((1 - u) * 7);
      g.yaw = way * 1.24 * smooth(u * 7) * (1 - home) - side * 0.72 * home;
      return;
    }
    g.x = to;
    g.z = STOOL.z;
    g.yaw = -side * 0.72;
    const after = age - g.bill;
    if (after < 0) {
      g.phase = age < g.meal ? "sitting" : "dining";
      g.sit = smooth((age - RISE - g.walk) / SETTLE);
      if (!still) g.lift = 0.5 * g.sit * (1 - g.sit);
      return;
    }
    g.holding = false;
    g.slide = 0;
    g.tip = true;
    const up = smooth(after / 15), off = clamp((after - THANK) / STROLL);
    g.sit = 1 - up;
    if (!still) g.lift = 0.6 * up * (1 - up);
    g.wave = still ? 0 : smooth((after - 9) / 10) * smooth((1 - off) * 3);
    g.gait = still ? 0 : smooth(off * 6);
    g.phase = after < THANK ? "farewell" : "leaving";
    g.x += side * 1.15 * off;
    g.z -= 0.35 * off;
    g.yaw += side * (0.72 * up + 1.1 * smooth(off * 4));
    g.size = smooth((1 - off) * 5);
  }
  return { step, sample, reset };
}

// Each costume is sculpted once. Both seats and both departures can wear
// the same outfit, even if the same recipe comes up twice in succession.
const navy = 0x193555, rose = 0xf45484, honey = 0xffbc18, plum = 0x72215a, ink = 0x33172b;
const coats = [0x28628b, rose, 0xe87834, teal, plum];
const hair = [0x423044, 0x48213a, 0x893e24, 0x623328, 0x58364b];
const skin = [0xf8a264, 0xffba8c, 0xdc8657, 0xffb474, 0xffc096];
function shape(build) {
  const g = group();
  build(g);
  const m = fuse(g);
  m.material.dispose();
  return m.geometry;
}
function head(g, k) {
  const h = hair[k];
  ball(g, skin[k], 0, 0, 0, 0.535, 0.47, 0.478, 14);
  ball(g, h, 0, 0.11, -0.11, 0.568, 0.484, 0.476, 12);
  for (const s of [-1, 1]) {
    ball(g, skin[k], s * 0.51, -0.05, 0, 0.1, 0.125, 0.09);
    ball(g, 0xff7169, s * 0.301, -0.11, 0.386, 0.09, 0.052, 0.035).rotation.y = s * 0.53;
    ball(g, h, s * 0.422, 0.15, 0.207, 0.136, 0.238, 0.169).rotation.z = s * 0.45;
    ball(g, h, s * 0.2, 0.178, 0.421, 0.074, 0.024, 0.026).rotation.z = -s * 0.24;
    if (k === 2 || (k === 4 && s === 1)) {
      hoop(g, k === 4 ? gold : navy, s * 0.194, 0, 0.468, 0.146, 0.026).rotation.set(0, s * 0.32, 0);
      ball(g, cream, s * 0.194 - 0.08, 0.09, 0.491, 0.029);
    }
  }
  ball(g, h, -0.116, 0.319, 0.335, 0.27, 0.125, 0.14).rotation.z = 0.39;
  ball(g, h, 0.237, 0.31, 0.296, 0.208, 0.115, 0.155).rotation.z = -0.59;
  if (k === 0) {
    ball(g, navy, 0, 0.459, -0.057, 0.62, 0.28, 0.549, 12);
    disc(g, 0x264b73, 0, 0.355, 0, 0.566, 0.146, 0.546);
    ball(g, navy, 0, 0.297, 0.416, 0.475, 0.056, 0.274);
    ball(g, gold, 0, 0.43, 0.543, 0.1, 0.098, 0.036);
    box(g, cream, 0, 0.43, 0.584, 0.095, 0.095, 0.022).rotation.z = 0.785;
  } else if (k === 1) {
    ball(g, h, 0.15, 0.484, -0.18, 0.354, 0.303, 0.3);
    for (const s of [-1, 1]) {
      ball(g, rose, 0.256 + s * 0.156, 0.518, 0.31, 0.191, 0.17, 0.102).rotation.z = s * 0.39;
      ball(g, 0xff91a7, 0.256 + s * 0.19, 0.566, 0.389, 0.088, 0.047, 0.03);
      ball(g, gold, s * 0.534, -0.177, 0.044, 0.054);
    }
    ball(g, gold, 0.256, 0.51, 0.42, 0.102);
  } else if (k === 2) {
    box(g, navy, 0, 0.017, 0.504, 0.12, 0.033, 0.03);
    for (let j = -2; j <= 2; j++)
      ball(g, h, j * 0.195, 0.492 - j * j * 0.049, 0.143, 0.199, 0.173, 0.219);
    for (const s of [-1, 1]) ball(g, 0x8abc54, s * 0.096, 0.694, 0.064, 0.16, 0.059, 0.086).rotation.z = s * 0.59;
  } else if (k === 3) {
    disc(g, honey, 0, 0.507, 0, 0.444, 0.312, 0.535);
    disc(g, 0xff872c, 0, 0.393, 0, 0.537, 0.09);
    disc(g, honey, 0, 0.335, 0, 0.54, 0.104, 0.686, 16);
    ball(g, cream, -0.245, 0.438, 0.464, 0.09, 0.092, 0.038);
  } else {
    ball(g, honey, -0.058, 0.451, 0, 0.627, 0.26, 0.564, 12).rotation.z = -0.18;
    ball(g, plum, -0.14, 0.701, -0.039, 0.076);
    ball(g, cream, 0.39, 0.604, 0.19, 0.093, 0.28, 0.052).rotation.z = -0.57;
    ball(g, 0xb52d59, 0.26, 0.417, 0.452, 0.081);
    line(g, gold, [[0.328, 0, 0.428], [0.43, -0.24, 0.33], [0.54, -0.056, 0.09]], 0.016);
  }
}
function jacket(g, k) {
  const coat = coats[k];
  ball(g, navy, 0, 0.254, 0, 0.29, 0.16, 0.223);
  ball(g, coat, 0, 0.542, 0, 0.382, 0.39, 0.327);
  for (const s of [-1, 1]) {
    if (k === 3) box(g, red, s * 0.24, 0.58, 0.215, 0.071, 0.402, 0.077, 0.035);
    else box(g, k === 4 ? gold : cream, s * 0.109, 0.636, 0.31, 0.075, 0.387, 0.046).rotation.z = -s * 0.64;
  }
  if (k === 0) {
    for (let j = 0; j < 3; j++) disc(g, j % 2 ? cream : red, 0, 0.69 + j * 0.063, 0, 0.393, 0.066);
    box(g, red, -0.179, 0.555, 0.326, 0.123, 0.337, 0.065, 0.033).rotation.z = -0.31;
  } else if (k === 1) {
    disc(g, plum, 0, 0.468, 0, 0.39, 0.15, 0.376);
    ball(g, gold, 0, 0.468, 0.392, 0.072);
  } else if (k === 3) {
    box(g, red, 0, 0.506, -0.306, 0.749, 0.66, 0.39, 0.13);
    box(g, gold, 0, 0.512, -0.507, 0.496, 0.091, 0.028);
  } else if (k === 4) {
    disc(g, plum, 0, 0.507, -0.14, 0.333, 0.696, 0.528);
    disc(g, gold, 0, 0.158, -0.14, 0.522, 0.057);
    ball(g, cream, 0, 0.769, 0, 0.506, 0.115, 0.381);
  }
  if (k !== 1) for (const y of [0.37, 0.508]) ball(g, gold, 0, y, 0.319, 0.044);
}
function wardrobe() {
  const shapes = {
    head: cast.map((_, k) => shape(g => head(g, k))),
    body: cast.map((_, k) => shape(g => jacket(g, k))),
    arm: cast.map((_, k) => shape(g => {
      ball(g, coats[k], 0, -0.118, 0, 0.15, 0.204, 0.142);
      disc(g, k === 4 ? gold : cream, 0, -0.231, 0, 0.145, 0.073);
      ball(g, skin[k], 0, -0.348, 0.024, 0.125, 0.144, 0.139);
    })),
    foot: [shape(g => {
      ball(g, wine, 0, 0, 0.031, 0.165, 0.136, 0.212);
      ball(g, 0xd87943, 0, -0.073, 0.045, 0.169, 0.069, 0.21);
    })],
    eyes: [shape(g => {
      for (const s of [-1, 1]) {
        ball(g, ink, s * 0.198, 0, 0.446, 0.068, 0.099, 0.038);
        ball(g, 0xffffff, s * 0.198 - 0.016, 0.037, 0.478, 0.023);
      }
    }), shape(g => {
      for (const s of [-1, 1]) {
        const x = s * 0.198;
        line(g, ink, [[x - 0.081, -0.02, 0.459], [x, 0.042, 0.468], [x + 0.081, -0.02, 0.459]], 0.025);
      }
    })],
    mouth: [shape(g => {
      ball(g, ink, 0, -0.141, 0.46, 0.087, 0.066, 0.028);
      ball(g, 0xff5367, 0, -0.166, 0.485, 0.053, 0.029, 0.014);
    }), shape(g => line(g, ink, [[-0.066, -0.161, 0.455], [0, -0.125, 0.474], [0.066, -0.161, 0.455]], 0.019))],
  };
  return shapes;
}

export function buildCustomers(parent, state, camera, lens, reduced, foodPart, shadows) {
  const line = customerLine(state), shapes = wardrobe(), parts = [];
  const signs = customerSigns(parent, camera, lens, SLIDE);
  function part(parent, key, x = 0, y = 0) {
    const node = group(parent, x, y);
    const variants = shapes[key];
    const p = { node, capacity: capacity(variants), geometry: null, variants };
    parts.push(p);
    return p;
  }
  function puppet() {
    const root = group(parent), body = part(root, "body");
    const head = part(body.node, "head", 0, 1.21);
    const eyes = part(head.node, "eyes"), mouth = part(head.node, "mouth");
    const arms = [-1, 1].map(s => part(body.node, "arm", s * 0.369, 0.66));
    const feet = [-1, 1].map(s => part(root, "foot", s * 0.176, 0.15));
    const dish = foodPart(parent);
    return { root, body, head, eyes, mouth, arms, feet, dish };
  }
  const rigs = Array.from({ length: GUESTS }, puppet);
  const batch = movingParts(parent, "customers", parts, new T.MeshLambertMaterial({ vertexColors: true }));
  const shadow = new T.Matrix4(), target = new T.Vector3();
  // A high-five borrows the same instanced signs as the hearts and coins.
  const clap = { x: 0, z: 0, born: -9 };
  function cheer(x, z, time) {
    clap.x = x;
    clap.z = z;
    clap.born = time;
  }
  // So do the three shells a critic sets off over the kitchen.
  const shells = [[-3.2, 2.3], [3.2, 2.6], [0, 3.1]].map(([dx, y]) => ({ dx, y, x: 0, born: -9 }));
  function salute(x, time) {
    shells.forEach((s, i) => {
      s.x = x * 0.4 + s.dx;
      s.born = time + 0.2 + i * SHELL;
    });
  }
  function draw(alpha, idle, time) {
    const guests = line.sample(alpha, idle, time, reduced);
    shadows.count = 2;
    signs.begin();
    if (nooks(state)) for (let i = -1; i < 2; i += 2)
      shadows.setMatrixAt(shadows.count++, shadow.makeScale(1.1, 1, 0.82).setPosition(i * TABLE.x, 0.071, TABLE.z));
    for (let j = 0; j < GUESTS; j++) {
      const g = guests[j];
      const { root, body, head, arms, eyes, mouth, feet, dish } = rigs[j];
      const live = g.size > 0;
      const k = cast.indexOf(g.name);
      const happy = g.mood === "joy", sad = g.mood === "sad";
      const eager = g.mood === "eager", urgent = g.mood === "urgent";
      const t = reduced ? 0 : g.age / 60;
      const cycle = t * 11.7 + j * 2, stride = reduced ? 0 : Math.sin(cycle) * g.gait;
      const tap = !reduced && (eager || urgent) ? Math.max(0, Math.sin(t * (urgent ? 19 : 11))) : 0;
      const hop = g.lift + (urgent ? 0.115 : 0.043) * tap;
      const size = g.size * 1.12;
      // Chopsticks up, chopsticks down, with a little sway for every bite.
      const eating = g.phase === "dining" && !reduced;
      const bite = eating ? Math.max(0, Math.sin(t * 8.2)) : 0;
      root.position.set(g.x, 0.066 + hop + g.sit * 0.27 + (eating ? Math.abs(Math.sin(t * 4.1)) * 0.035 : 0), g.z);
      root.scale.setScalar(size);
      root.rotation.y = g.yaw;
      body.geometry = live ? body.variants[k] : null;
      head.geometry = live ? head.variants[k] : null;
      eyes.geometry = live ? eyes.variants[+g.holding] : null;
      mouth.geometry = live ? mouth.variants[+(sad || urgent)] : null;
      const breath = reduced ? 0 : Math.sin(t * 3.6 + j * 2.3);
      const bounce = Math.abs(stride) * 0.102 + breath * 0.022;
      body.node.position.y = bounce;
      body.node.rotation.z = 0.092 * stride + 0.037 * breath;
      head.node.rotation.set((idle ? -0.37 : -0.67) + (sad ? 0.25 : 0) + breath * 0.044,
        breath * 0.13, -0.08 * stride + g.wave * 0.12, "YXZ");
      if (eating) {
        body.node.rotation.z += Math.sin(t * 4.1) * 0.062;
        head.node.rotation.x += 0.13 * bite;
        head.node.rotation.z += Math.sin(t * 4.1) * 0.05;
      }
      const blink = !reduced && !g.holding && (t + 0.34 + j * 0.86) % 3.14 < 0.102;
      eyes.node.scale.y = blink ? 0.09 : urgent || sad ? 0.58 : 1;
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        const arm = arms[i], foot = feet[i];
        arm.geometry = live ? arm.variants[k] : null;
        foot.geometry = live ? foot.variants[0] : null;
        const wave = i === g.slot ? g.wave : 0;
        arm.node.position.y = 0.66 + g.slide * 0.1;
        arm.node.rotation.set(-stride * s * (1 - g.slide) * 0.88 - g.slide * 1.55 - 0.26,
          0, s * (0.29 + wave * (1.96 + 0.43 * Math.sin(t * 21)) - g.slide * 0.29), "ZXY");
        foot.node.position.set(s * 0.176, 0.15 + Math.max(0, s * stride) * 0.152 + i * tap * 0.087, s * stride * 0.186);
        foot.node.rotation.x = s * stride * 0.5;
        if (!g.sit) continue;
        // Seated: toes out over the edge, one hand at the bowl, one busy.
        foot.node.position.z += 0.24 * g.sit;
        foot.node.position.y += (0.03 + (eating ? 0.05 * Math.sin(t * 5 + i * 3) : 0)) * g.sit;
        foot.node.rotation.x -= 0.5 * g.sit;
        if ((s > 0) !== g.x > (g.seat ? TABLE.x : -TABLE.x)) arm.node.rotation.x -= 0.72 * bite;
        else arm.node.rotation.x += 0.24 * g.sit;
      }
      dish.set(live && happy && !g.tip ? plated(g.dish) : null);
      if (!live) continue;
      shadows.setMatrixAt(shadows.count++, shadow.makeScale(size, 1, size * 0.77).setPosition(g.x, 0.071, g.z));
      if (happy) {
        // Hands reach over the lip before relaxing into a carrying pose.
        const reach = 1 - smooth((g.age - DANCE) / 24);
        target.set(0, 0.686 + bounce + reach * 0.17, 0.594).applyQuaternion(root.quaternion).multiplyScalar(size).add(root.position);
        const u = g.slide;
        dish.node.position.set(g.from, 1.25, -2.76).lerp(target, u);
        const across = Math.abs(g.from - g.x) > 3;
        dish.node.position.y += (across ? 3.6 : 1.29) * u * (1 - u);
        dish.node.scale.setScalar(1 + u * (size * 0.86 - 1));
        dish.node.rotation.y = g.yaw * u;
        if (g.sit) {
          // Set down on the table, in reach of the camera and the guest.
          const table = g.seat ? TABLE.x : -TABLE.x, side = g.at < table ? -1 : 1;
          target.set(table + side * 0.1, TABLE.y + 0.01, TABLE.z + 0.04);
          dish.node.position.lerp(target, g.sit);
          dish.node.position.y += 0.7 * g.sit * (1 - g.sit);
          dish.node.rotation.y = g.yaw * (1 - g.sit) + side * 0.12 * g.sit;
        }
      }
      if (!idle) signs.add(g, dish.node.position, reduced, !!state.camp);
    }
    const burst = (time - clap.born) / 0.95;
    if (!idle && burst > 0.02 && burst < 1) signs.clap(clap.x, clap.z, burst);
    if (!idle) for (const s of shells) {
      const u = (time - s.born) / 1.15;
      if (u > -0.17 && u < 1) signs.firework(s.x, s.y, -0.9, u);
    }
    batch.update();
    signs.end();
  }
  function reset() {
    clap.born = -9;
    for (const s of shells) s.born = -9;
    line.reset();
  }
  return { draw, cheer, salute, step: line.step, reset };
}
