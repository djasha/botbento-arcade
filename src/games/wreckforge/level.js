// The demolition corridor. Pure data: no DOM, no WebGL, no randomness.
// World axes are metres with +x right, +y up and the run heading down -z.
export const LENGTH = 640;
export const ROAD = 9.4; // Half width of the asphalt.
export const DRIVE = 10.4; // How far the rig may stray from the centre line.

export const ZONES = [
  { name: "Foundry Gate", from: 0 },
  { name: "Brickworks", from: 122 },
  { name: "Girder Span", from: 226 },
  { name: "Silo Terminal", from: 350 },
  { name: "Tower Row", from: 474 },
];
export const zoneAt = (d) => {
  let z = 0;
  while (z < ZONES.length - 1 && d >= ZONES[z + 1].from) z++;
  return z;
};

// Node types. A node is one structural member with its own mass and strength.
export const COLUMN = 0, SLAB = 1, PANEL = 2, BEAM = 3, TANK = 4, DRUM = 5, WALL = 6;

// x and d are the footprint centre. nx/nd count bays, s counts storeys.
const frame = (skin, x, d, nx, nd, s, value) => ({ kind: "frame", skin, x, d, nx, nd, s, value });
const stack = (x, d, s, fall, value) => ({ kind: "stack", skin: "stack", x, d, s, fall, value });
const silo = (x, d, s, value) => ({ kind: "silo", skin: "silo", x, d, s, value });
const crane = (x, d, s, fall, value) => ({ kind: "crane", skin: "crane", x, d, s, fall, value });
const bridge = (d, value) => ({ kind: "bridge", skin: "bridge", x: 0, d, s: 3, value });
const tank = (x, d) => ({ kind: "tank", skin: "tank", x, d, s: 1, value: 250 });
const drums = (x, d) => ({ kind: "drums", skin: "drum", x, d, s: 1, value: 60 });
const wall = (x, d, n) => ({ kind: "wall", skin: "wall", x, d, n, s: 1, value: 80 });

export const LEVEL = [
  // Foundry Gate: one of everything, spaced so a first run can learn.
  stack(-15.4, 50, 10, [-0.35, 1], 900),
  frame("concrete", 20.6, 62, 3, 3, 8, 1500),
  frame("brick", -21, 84, 3, 5, 3, 900),
  drums(11.6, 44), tank(12.6, 80), drums(-11.4, 66), wall(-3.6, 98, 3),
  // Brickworks: a chimney that can cross the road and take the mill opposite.
  frame("brick", 20.8, 150, 3, 6, 5, 1500),
  frame("brick", -20.8, 144, 3, 4, 4, 1100),
  stack(14.2, 180, 11, [-1, 0.25], 1000),
  frame("concrete", -20.8, 186, 3, 3, 6, 1300),
  drums(-11.4, 128), tank(-12.4, 166), tank(12.4, 198), drums(11.4, 131), wall(4, 208, 3),
  // Girder Span: steel overhead, slender trestles underneath.
  crane(-14.6, 236, 10, [0.9, 0.5], 1000),
  bridge(264, 1400),
  frame("steel", 21, 296, 3, 5, 3, 1000),
  silo(-17.4, 292, 5, 700), silo(-17.4, 303, 5, 700), silo(-17.4, 314, 5, 700),
  bridge(336, 1400),
  drums(-11.2, 252), drums(11.2, 276), tank(-11.9, 280), tank(12.2, 318), wall(0, 246, 2),
  // Silo Terminal: tightly packed, volatile, made for chain reactions.
  silo(17.4, 366, 6, 800), silo(17.4, 377, 6, 800), silo(17.4, 388, 6, 800),
  frame("concrete", -20.8, 382, 3, 4, 6, 1500),
  tank(12.2, 402), tank(-12.2, 406), tank(12.2, 412), tank(-12.2, 416),
  stack(-15, 430, 11, [1, 0.35], 1000),
  frame("brick", 20.8, 440, 3, 5, 5, 1500),
  drums(11.4, 356), drums(-11.4, 362), wall(-4, 422, 3),
  // Tower Row: the tall finish.
  crane(14.6, 482, 11, [-0.8, 0.8], 1100),
  frame("concrete", -20.8, 504, 3, 3, 9, 1900),
  bridge(530, 1500),
  frame("concrete", 20.8, 512, 3, 3, 9, 1900),
  tank(-12.2, 526), tank(12.2, 494), drums(-11.4, 486),
  frame("steel", -21, 562, 3, 4, 4, 1300),
  frame("concrete", 20.8, 574, 3, 4, 10, 2400),
  silo(-17.4, 592, 6, 900), silo(-17.4, 603, 6, 900),
  tank(12.2, 552), tank(-12.2, 582), drums(11.4, 598), wall(3.4, 546, 3),
];

const BAY = { concrete: 4.2, brick: 3.6, steel: 4.2 };
const STOREY = { concrete: 3.6, brick: 3.6, steel: 4 };
export const STACK_H = 3.4, CRANE_H = 3.3, SILO_H = 2.9, SILO_R = 4.3, SILO_LEG = 4.4, DECK_Y = 9.3;

// Expand the plan into members. `side` tells the renderer which way a facade
// looks: 0 = +z, 1 = -z, 2 = +x, 3 = -x. Every member keeps grid coordinates so
// loads can be traced from the roof to the ground.
export function buildLevel() {
  const nodes = [], structures = [];
  LEVEL.forEach((plan, id) => {
    const z = -plan.d, x = plan.x;
    const s = { ...plan, id, z, zone: zoneAt(plan.d), first: nodes.length, storeys: [], h: 0 };
    const add = (type, storey, px, py, pz, hx, hy, hz, hp, weight, extra) => {
      nodes.push({ type, s: id, storey, x: px, y: py, z: pz, hx, hy, hz, hp, weight, side: 0, part: "", ...extra });
    };
    if (plan.kind === "frame") {
      const bay = BAY[plan.skin], h = STOREY[plan.skin];
      const { nx, nd } = plan, steel = plan.skin === "steel";
      const w = nx * bay, l = nd * bay, cw = steel ? 0.2 : plan.skin === "brick" ? 0.34 : 0.36;
      s.h = h; s.bay = bay; s.ex = w / 2; s.ez = l / 2;
      for (let j = 0; j < plan.s; j++) {
        const y0 = j * h;
        for (let i = 0; i <= nx; i++) for (let k = 0; k <= nd; k++)
          add(COLUMN, j, x - w / 2 + i * bay, y0 + (h - 0.36) / 2, z - l / 2 + k * bay, cw, (h - 0.36) / 2, cw, steel ? 70 : 100, 1, { gi: i, gk: k });
        for (let i = 0; i < nx; i++) for (let k = 0; k < nd; k++)
          add(SLAB, j, x - w / 2 + (i + 0.5) * bay, y0 + h - 0.18, z - l / 2 + (k + 0.5) * bay, bay / 2, 0.18, bay / 2, 90, steel ? 2 : 3, { gi: i, gk: k });
        // Concrete towers stand on open pilotis, so their legs are in plain sight.
        if (j === 0 && plan.skin === "concrete") continue;
        const t = 0.16;
        for (let i = 0; i < nx; i++) for (const side of [0, 1])
          add(PANEL, j, x - w / 2 + (i + 0.5) * bay, y0 + (h - 0.36) / 2, z + (side ? -1 : 1) * (l / 2 + 0.2), bay / 2, h / 2 - 0.18, t, 36, 0.8, { gi: i, gk: side ? 0 : nd, side });
        for (let k = 0; k < nd; k++) for (const side of [2, 3])
          add(PANEL, j, x + (side === 3 ? -1 : 1) * (w / 2 + 0.2), y0 + (h - 0.36) / 2, z - l / 2 + (k + 0.5) * bay, t, h / 2 - 0.18, bay / 2, 36, 0.8, { gi: side === 3 ? 0 : nx, gk: k, side });
      }
    } else if (plan.kind === "stack") {
      s.h = STACK_H; s.ex = s.ez = 1.9;
      for (let j = 0; j < plan.s; j++) {
        const r = 1.95 - 0.075 * j;
        add(COLUMN, j, x, (j + 0.5) * STACK_H, z, r, STACK_H / 2, r, j ? 120 : 150, 3, { gi: 0, gk: 0, part: "stack" });
      }
    } else if (plan.kind === "silo") {
      s.h = SILO_LEG; s.ex = s.ez = SILO_R;
      const a = SILO_R * 0.68;
      for (const i of [0, 1]) for (const k of [0, 1])
        add(COLUMN, 0, x + (i * 2 - 1) * a, SILO_LEG / 2, z + (k * 2 - 1) * a, 0.24, SILO_LEG / 2, 0.24, 70, 1, { gi: i, gk: k, part: "leg" });
      for (let j = 1; j < plan.s; j++)
        add(COLUMN, j, x, SILO_LEG + (j - 0.5) * SILO_H, z, SILO_R, SILO_H / 2, SILO_R, 170, 6, { gi: 0, gk: 0, part: j === 1 ? "hopper" : j === plan.s - 1 ? "dome" : "ring" });
    } else if (plan.kind === "crane") {
      s.h = CRANE_H; s.ex = s.ez = 1.1;
      for (let j = 0; j < plan.s; j++)
        add(COLUMN, j, x, (j + 0.5) * CRANE_H, z, 0.95, CRANE_H / 2, 0.95, 85, 1, { gi: 0, gk: 0, part: "mast" });
      const top = plan.s * CRANE_H, toward = x < 0 ? 1 : -1;
      add(BEAM, plan.s, x, top + 1.1, z, 1.2, 1.1, 1.2, 80, 2, { part: "cab" });
      for (let i = 0; i < 6; i++) add(BEAM, plan.s, x + toward * (2.9 + i * 3.4), top + 1.5, z, 1.7, 0.7, 0.7, 60, 0.6, { part: "jib" });
      for (let i = 0; i < 2; i++) add(BEAM, plan.s, x - toward * (2.9 + i * 3.4), top + 1.5, z, 1.7, 0.7, 0.7, 60, i ? 2.4 : 0.6, { part: i ? "ballast" : "jib" });
      add(BEAM, plan.s, x + toward * 13.1, top - 9, z, 1.5, 1, 1, 60, 1, { part: "load" });
    } else if (plan.kind === "bridge") {
      const h = (DECK_Y - 0.3) / 3;
      s.h = h; s.ex = 17; s.ez = 2.2;
      for (let j = 0; j < 3; j++) for (const side of [-1, 1]) for (const i of [0, 1]) for (const k of [0, 1])
        add(COLUMN, j, side * (12.4 + i * 3), (j + 0.5) * h, z + (k * 2 - 1) * 1.8, 0.22, h / 2, 0.22, 70, 1, { gi: (side < 0 ? 0 : 2) + i, gk: k, part: "trestle" });
      for (let i = 0; i < 8; i++)
        add(BEAM, 3, -15.05 + i * 4.3, DECK_Y + 1.1, z, 2.15, 1.4, 2.3, 120, 3.2, { gi: i, part: "girder" });
    } else if (plan.kind === "tank") {
      s.h = 3; s.ex = 1.35; s.ez = 3.1;
      add(TANK, 0, x, 1.75, z, 1.25, 1.35, 3, 45, 2, { part: "tank" });
    } else if (plan.kind === "drums") {
      s.h = 1.2; s.ex = 1; s.ez = 1.4;
      for (let i = 0; i < 6; i++)
        add(DRUM, 0, x + (i % 2) * 0.86 - 0.43, 0.6, z + (Math.floor(i / 2) - 1) * 0.88, 0.38, 0.6, 0.38, 12, 0.3, { part: "drum" });
    } else {
      s.h = 1.2; s.ex = plan.n * 1.1; s.ez = 0.5;
      for (let i = 0; i < plan.n; i++)
        add(WALL, 0, x + (i - (plan.n - 1) / 2) * 2.15, 0.56, z, 1.05, 0.56, 0.42, 40, 1.2, { part: "barrier" });
    }
    s.last = nodes.length;
    s.top = nodes.slice(s.first).reduce((m, n) => Math.max(m, n.y + n.hy), 0);
    structures.push(s);
  });
  return { nodes, structures };
}
