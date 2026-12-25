// The three chapters as plain data: solid shapes, devices, story beats and the
// companion's plan for each beat. sim.js runs them, world.js builds what you see.
//
// Axes: x right, y up, z towards the camera. The path always runs along -z, so
// "up" on the stick is forward in every chapter and both halves of a split view.
// `calls` on a beat: while a sprite waits `near` a device or on a solid, its
// friend is needed at `to`. `by` limits who waits, `when` adds a condition.
// A solid is placed by its top face (y) and centre (x, z).

const box = (id, x, z, w, d, y, extra) => ({ id, x, z, w, d, y, h: 3, look: "stone", ...extra });
const disc = (id, x, z, r, y, extra) => ({ id, x, z, r, y, h: 3, look: "stone", ...extra });
const wall = (id, x, z, w, d, base, h, extra) => box(id, x, z, w, d, base + h, { h, look: "wall", ...extra });
const arc = (x0, z0, x1, z1, y, n, lift = 0) => Array.from({ length: n }, (_, i) => {
  const t = n > 1 ? i / (n - 1) : .5;
  return [x0 + (x1 - x0) * t, y + 1 + lift * 4 * t * (1 - t), z0 + (z1 - z0) * t];
});
const follow = { follow: true };
// Side by side, each on their own stone.
const apart = (s, z) => at(s.me.hero ? .9 : -.9, z);
const at = (x, z, more) => ({ x, z, ...more });
/** Both halves of a pair call for the other one. */
const pair = (a, b, more) => [{ near: a, to: b, ...more }, { near: b, to: a, ...more }];
/** Standing at a device only the friend can work. */
const yours = (by, ...ids) => ids.map(id => ({ near: id, by, to: id, when: s => !s.on(id) }));
const gather = [{ near: "exit", to: "exit", range: 3.1 }];

// ---------------------------------------------------------------------------
const grove = {
  id: "whispering-grove", name: "Whispering Grove", numeral: "Chapter I", mood: "grove",
  water: -1.5, floor: -1.7, par: 150,
  start: [[-1.5, .9], [1.5, .9]],
  exit: { x: 0, z: -95.5, y: .6 },
  solids: [
    box("home", 0, 1.5, 13, 11, 0),
    disc("plinth", 0, -.6, .75, 1.05, { h: 1.05, look: "none" }),
    wall("archL", -2.95, -3, 1.1, 1.1, 0, 4.4, { look: "none" }),
    wall("archR", 2.95, -3, 1.1, 1.1, 0, 4.4, { look: "none" }),
    disc("stone1", -1.2, -6.4, 1.3, .15), disc("stone2", 1.3, -9.4, 1.3, .35), disc("stone3", -.6, -12.4, 1.3, .5),
    box("court", 0, -19.7, 14, 10.6, .6),
    box("draw", 0, -28.5, 4, 7, .6, { h: .4, look: "plank", when: "chains", solidAt: .8 }),
    box("landing", 0, -37, 16, 10, .6),
    wall("keepL", -5.1, -32.5, 6.2, 1, .6, 5), wall("keepR", 5.1, -32.5, 6.2, 1, .6, 5),
    wall("leaf", 0, -32.3, 4, .5, .6, 5, { look: "none", until: "chains", goneAt: .35 }),
    box("vine", -5, -48, 2.7, 12.2, .6, { h: .3, look: "vine", when: "lotus", solidAt: .55, rate: 1.4 }),
    box("ferry", 5, -43.7, 3.2, 3.2, .6, { h: .5, look: "sunlift", loop: { by: "sunseed", dz: -8.6, period: 7.2 } }),
    box("bank", 0, -59, 16, 10, .6),
    ...[[-1.6, -67.2], [1.5, -70.2], [-1.4, -73.2], [1.2, -76.2]].map(([x, z], i) =>
      disc("pad" + (i + 1), x, z, 1.5, .35, { h: .3, look: "lily", move: { by: "pondbud", dy: 0, from: -2.4, rate: .9 - i * .12 } })),
    box("garden", 0, -86, 16, 14, .6),
    wall("hedgeL", -5.9, -79.8, 4.2, 1.2, .6, 4.6), wall("hedgeR", 5.9, -79.8, 4.2, 1.2, .6, 4.6),
    wall("bramble", 0, -79.8, 7.6, .9, .6, 4, { look: "bramble", until: "brazier", goneAt: .45, rate: .8 }),
    wall("moonL", -5.4, -90.4, 5.2, 1.4, .6, 5.6), wall("moonR", 5.4, -90.4, 5.2, 1.4, .6, 5.6),
    wall("moondoor", 0, -90.4, 5.6, .8, .6, 5, { look: "none", until: "seal", goneAt: .5, rate: .7 }),
    box("last", 0, -96.5, 12, 7, .6),
  ],
  devices: [
    { id: "plateL", type: "plate", x: -4.6, z: -20, y: .6 },
    { id: "plateR", type: "plate", x: 4.6, z: -20, y: .6 },
    { id: "chains", type: "gate", x: 0, z: -25, y: 2, all: ["plateL", "plateR"], dwell: .5 },
    { id: "lotus", type: "tide", x: -5, z: -39.2, y: .6, need: .5, hold: .9 },
    { id: "sunseed", type: "sun", x: 5, z: -56.6, y: .6, need: 1.1 },
    { id: "pondbud", type: "tide", x: -3.6, z: -61.6, y: .6, need: 1.1 },
    { id: "brazier", type: "sun", x: 3.9, z: -61.6, y: .6, need: 1.1, look: "brazier" },
    { id: "seal", type: "seal", x: 0, z: -85.4, y: .6, range: 4.6, need: 1.6 },
  ],
  beats: [
    {
      id: "brook", name: "Cross the brook", done: { past: -14.6 },
      story: ["The Heart Lantern went out, and the whole valley forgot how to glow.", "Pip still had one ember. Lumi still had one drop of moonlight."],
      hint: ["Hop across the stepping stones. Hop again in the air to flutter."],
      plan: s => apart(s, -17.4),
    },
    {
      id: "drawbridge", name: "Two plates, one bridge", done: { on: "chains" },
      story: ["Old doors in the grove never opened for one visitor."],
      hint: ["Stand on both stone plates at the same time."],
      plan: s => s.pick("plateL", "plateR"),
      calls: pair("plateL", "plateR"),
    },
    {
      id: "ravine", name: "Vine and sunbeam", done: { past: -54.4 },
      story: ["“You hold it, I'll cross,” said Pip. “Then I'll come back for you.”"],
      hint: ["Lumi: hold Glow by the lotus so the vines keep growing. Pip: run across.", "Pip, warm the sun crystal so the lift can fetch Lumi.", "Lumi, ride the sun lift on the right across the gap."],
      hintAt: s => s.on("sunseed") ? 2 : s.pip.z < -53 ? 1 : 0,
      calls: [
        { near: "sunseed", by: 0, to: [5, -41.2, .6], range: 4.5, when: s => s.on("sunseed") && s.mate.z > -41 },
        { near: "lotus", by: 1, to: [-5, -43, .6], when: s => !s.on("sunseed") && s.mate.z > -42 },
        { near: "lotus", by: 0, to: "lotus", when: s => !s.on("lotus") && !s.on("sunseed") },
      ],
      pip: s => s.on("sunseed") ? { x: 1, z: -57.5 } : s.me.z < -53.4 ? at(5, -58.4, { alt: true }) : s.on("lotus") ? { x: -5, z: -56 } : { x: -5, z: -41.4 },
      lumi: s => s.me.z < -53.4 ? { x: -1, z: -57.5 } : s.on("sunseed") ? { x: 2, z: -57 } : at(-5, -37.6, { alt: s.near(-5, -37.6, 1.4) && s.mate.z > -53.6 }),
    },
    {
      id: "pond", name: "Wake the lilies", done: { past: -81 },
      story: ["The lilies had not opened since the last lantern festival."],
      hint: ["Lumi: glow by the bud to raise the lily pads. Pip: light the brazier to clear the brambles.", "The way is open. Hop across the lilies together."],
      hintAt: s => s.on("pondbud") && s.on("brazier") ? 1 : 0,
      calls: [...yours(0, "pondbud"), ...yours(1, "brazier"), { near: "pondbud", by: 1, to: "brazier", when: s => s.on("pondbud") && !s.on("brazier") }, { near: "brazier", by: 0, to: "pondbud", when: s => s.on("brazier") && !s.on("pondbud") }],
      pip: s => !s.on("brazier") ? at(3.9, -60.1, { alt: true }) : s.on("pondbud") ? { x: 1, z: -82.5 } : { x: 2, z: -60 },
      lumi: s => !s.on("pondbud") ? at(-3.6, -60.1, { alt: true }) : s.on("brazier") ? { x: -1, z: -82.5 } : { x: -2, z: -60 },
    },
    {
      id: "moongate", name: "Sing the moon gate open", done: { on: "seal" },
      story: ["When two small lights lean together, they make a third."],
      hint: ["Stand on the seal and both hold Glow to sing a Harmony Link."],
      calls: [{ near: "seal", to: "seal", range: 4.6 }],
      pip: s => at(-1.6, -85.4, { alt: s.near(-1.6, -85.4, 2) }),
      lumi: s => at(1.6, -85.4, { alt: s.near(1.6, -85.4, 2) }),
    },
    {
      id: "home", name: "Light the way lantern", done: { exit: true },
      story: ["Beyond the gate the old aqueduct was dreaming of water."],
      hint: ["Bring both sprites to the lantern."], calls: gather,
      plan: s => apart(s, -94.2),
    },
  ],
  memories: [
    { x: -5.1, z: 4.6, y: 0, text: "Carved in the moss: two tiny handprints, one warm, one cool." },
    { x: 6.2, z: -35, y: .6, text: "A stone whispers: “We were a village of lanterns, once.”" },
    { x: -6.2, z: -87.5, y: .6, text: "An old lullaby is scratched here. The last line is missing." },
  ],
  // Three golden relics a chapter. `stand`: the floor a friend stands on to be sprung from.
  relics: [{ x: 0, y: 5.9, z: -21, stand: .6 }, { x: 7.4, y: 1.9, z: -48 }, { x: 7.1, y: 1.7, z: -88.4 }],
  fireflies: [
    [-4.4, 1, -1], [4.8, 1, 3], ...arc(-1.2, -6.4, -.6, -12.4, .3, 3, .3), [-6, 1.6, -16], [6, 1.6, -16], ...arc(0, -26, 0, -31, .6, 2),
    [-6.6, 1.6, -40.4], [6.8, 1.6, -40.4], ...arc(-5, -44.5, -5, -51.5, .6, 3), [5, 3, -48], ...arc(-1.6, -67.2, 1.2, -76.2, .5, 4, .25),
    [6.4, 1.6, -83], [-3, 1.6, -96.5], [3, 1.6, -96.5],
  ],
  nav: {
    home: [0, 2.6, 0], homeL: [-1.6, -1, 0], homeR: [1.6, -1, 0], arch: [0, -3, 0], s1: [-1.2, -6.4, .15], s2: [1.3, -9.4, .35], s3: [-.6, -12.4, .5],
    court: [0, -17, .6], dock: [0, -24.2, .6], land: [0, -34.4, .6], hall: [0, -37.5, .6], vineA: [-5, -41.3, .6], vineB: [-5, -55, .6],
    ferryA: [5, -41.3, .6], ferry: ["@ferry", 0, 0], ferryB: [5, -54.8, .6], bank: [0, -57.8, .6], pondA: [-1, -63.4, .6],
    pad1: [-1.6, -67.2, .35], pad2: [1.5, -70.2, .35], pad3: [-1.4, -73.2, .35], pad4: [1.2, -76.2, .35],
    door: [.4, -79.6, .6], garden: [0, -83, .6], moon: [0, -88.6, .6], last: [0, -93, .6],
  },
  links: [
    ["home", "homeL"], ["home", "homeR"], ["homeL", "arch"], ["homeR", "arch"], ["arch", "s1"], ["s1", "s2"], ["s2", "s3"], ["s3", "court"], ["court", "dock"],
    ["dock", "land", s => s.active("draw")], ["land", "hall"], ["hall", "vineA"], ["hall", "ferryA"],
    ["vineA", "vineB", s => s.active("vine") && s.on("lotus"), s => s.me.hero === 0 && !s.on("sunseed")],
    ["ferryA", "ferry", s => s.solid("ferry").z > -44.6, s => s.on("sunseed")],
    ["ferry", "ferryB", s => s.solid("ferry").z < -51.4, s => s.on("sunseed")],
    ["vineB", "bank"], ["ferryB", "bank"], ["bank", "pondA"],
    ["pondA", "pad1", s => s.rest("pad1")], ["pad1", "pad2", s => s.rest("pad2")], ["pad2", "pad3", s => s.rest("pad3")], ["pad3", "pad4", s => s.rest("pad4")],
    ["pad4", "door", s => !s.active("bramble")], ["door", "garden"], ["garden", "moon"], ["moon", "last", s => !s.active("moondoor")],
  ],
};

// ---------------------------------------------------------------------------
const aligned = (s, id, want) => s.dev(id).state === want;
const prism = [["m1", 1], ["m2", 1], ["m3", 3], ["m4", 3]];
const spots = { m1: [-5.2, -40.2], m2: [-2.2, -39.2], m3: [5.2, -45.2], m4: [2.2, -44.2] };
const aqueduct = {
  id: "clockwork-aqueduct", name: "Clockwork Aqueduct", numeral: "Chapter II", mood: "aqueduct",
  water: -1.5, floor: -1.7, par: 165,
  start: [[-1.4, 4.4], [1.4, 4.4]],
  exit: { x: 0, z: -103, y: 4 },
  solids: [
    box("yard", 0, 0, 17, 16, 0),
    box("liftA", -3.2, -10, 3.4, 3.6, .02, { h: .5, look: "lift", loop: { by: "works", dy: 3.98, period: 6.4 } }),
    box("liftB", 3.2, -10, 3.4, 3.6, .02, { h: .5, look: "lift", loop: { by: "works", dy: 3.98, period: 6.4, phase: .5 } }),
    box("terrace", 0, -19.5, 19, 15, 4, { h: 7 }),
    box("panA", -2.6, -21.5, 2.1, 2.1, 4.25, { h: .25, look: "pan", pan: ["seesaw", 0] }),
    box("panB", 2.6, -21.5, 2.1, 2.1, 5.35, { h: .25, look: "pan", pan: ["seesaw", 1] }),
    box("fulcrum", 0, -21.5, 1, 1, 4.6, { h: .7, look: "none" }),
    box("upper", 0, -40.5, 19, 27, 9, { h: 12 }),
    box("hoist", 7.4, -25.2, 3, 3, 4.02, { h: .4, look: "lift", loop: { by: "winch", dy: 4.98, period: 6 } }),
    ...[["m1", -6.5, -41], ["m2", -2.2, -41], ["m3", 6.5, -46], ["m4", 2.2, -46]].map(([id, x, z]) => box(id + "post", x, z, 1.1, 1.1, 9.8, { h: .8, look: "none" })),
    wall("damL", -6.8, -53.4, 5.4, 1.4, 9, 6), wall("damR", 6.8, -53.4, 5.4, 1.4, 9, 6),
    wall("sluice", 0, -53.4, 8.2, .9, 9, 5.4, { look: "none", until: "prism", goneAt: .55, rate: .5 }),
    box("barge", 0, -57.2, 5.4, 5.4, 9, { h: .6, look: "barge", raft: true, move: { by: "crew", dy: -5, dz: -35.4, rate: .085, smooth: true } }),
    box("quay", 0, -101.5, 14, 12, 4, { h: 6 }),
  ],
  devices: [
    { id: "wheelbud", type: "tide", x: -6.6, z: -3.4, y: 0, need: 1, hold: 7 },
    { id: "forge", type: "sun", x: 6.6, z: -3.4, y: 0, need: 1, hold: 7, look: "brazier" },
    { id: "works", type: "gate", x: 0, z: -7.4, y: 1, all: ["wheelbud", "forge"], dwell: .25 },
    { id: "seesaw", type: "seesaw", x: 0, z: -21.5, y: 4.25, lift: 1.1, power: 18.4, drift: -6.7, pans: ["panA", "panB"] },
    { id: "winch", type: "either", x: 2.6, z: -30.6, y: 9, need: .9 },
    { id: "sunlamp", type: "sun", x: -6.5, z: -35, y: 9, need: .7, hold: 9, look: "emitter", beam: [0, -1] },
    { id: "moonlamp", type: "tide", x: 6.5, z: -35, y: 9, need: .7, hold: 9, look: "emitter", beam: [0, -1] },
    { id: "m1", type: "mirror", x: -6.5, z: -41, y: 9, state: 0 },
    { id: "m2", type: "mirror", x: -2.2, z: -41, y: 9, state: 3 },
    { id: "m3", type: "mirror", x: 6.5, z: -46, y: 9, state: 2 },
    { id: "m4", type: "mirror", x: 2.2, z: -46, y: 9, state: 1 },
    { id: "eyeS", type: "receiver", x: -2.2, z: -52.6, y: 9 },
    { id: "eyeM", type: "receiver", x: 2.2, z: -52.6, y: 9 },
    { id: "prism", type: "gate", x: 0, z: -52.6, y: 12, all: ["eyeS", "eyeM"], dwell: .8 },
    { id: "crew", type: "crew", x: 0, z: -57.2, y: 9, solid: "barge" },
  ],
  beats: [
    {
      id: "works", name: "Start the waterworks", done: { on: "works" },
      story: ["The great wheels had stopped mid-turn, as if holding their breath."],
      hint: ["Lumi: wake the wheel bud on the left. Pip: light the forge on the right. Keep both lit at once."],
      calls: [{ near: "wheelbud", by: 1, to: "forge" }, { near: "forge", by: 0, to: "wheelbud" }, ...yours(0, "wheelbud"), ...yours(1, "forge")],
      pip: s => at(6.4, -1.7, { alt: s.near(6.4, -1.7, 2) }), lumi: s => at(-6.4, -1.7, { alt: s.near(-6.4, -1.7, 2) }),
    },
    {
      id: "terrace", name: "Ride the lifts", done: { past: -12.6, above: 3.6 },
      hint: ["Hop on a lift and ride it to the terrace."],
      story: ["Tick. Tock. Somewhere below, the river remembered its job."],
      pip: () => ({ x: 2, z: -15 }), lumi: () => ({ x: -2, z: -15 }),
    },
    {
      id: "catapult", name: "The seesaw trick", done: { past: -27.4, above: 8.6 },
      story: ["“Stand there,” said Lumi. “No, there. Now trust me.”"],
      hint: ["One sprite waits on the low pan. The other hops down onto the high pan.", "Glow at the winch to send the hoist down for your friend."],
      hintAt: s => s.on("winch") || s.pip.y > 8 || s.lumi.y > 8 ? 1 : 0,
      calls: [...pair("panA", "panB", { when: s => s.mate.y < 7 }), { near: "winch", to: [7.4, -22.6, 4], range: 5, when: s => s.on("winch") && s.mate.y < 8.6 && s.mate.ground !== "hoist" }],
      plan: s => {
        if (s.me.y > 8.5) return s.on("winch") ? { x: s.me.hero ? 1.5 : -1.5, z: -31 } : at(2.6, -29.2, { alt: true });
        if (s.on("winch")) return { x: 2, z: -30 };
        if (s.mate.y > 8.5) return { x: 5, z: -20 };
        const see = s.dev("seesaw"), low = see.tilt < 0 ? "panA" : "panB", high = low === "panA" ? "panB" : "panA";
        const waiting = s.mate.ground === low, leader = !s.solo && s.me.hero === 0;
        if (waiting && s.me.ground !== low || leader) {
          const p = s.solid(high), side = p.x > 0 ? 1 : -1;
          return waiting && s.near(p.x + side * 2.3, p.z, 2.6) ? { x: p.x, z: p.z, leap: true } : { x: p.x + side * 2.3, z: p.z };
        }
        // The low pan is taken by a human friend: step off and be the one who jumps.
        return waiting ? { x: s.solid(high).x * 1.9, z: -21.5 } : { x: s.solid(low).x, z: -21.5, near: .3 };
      },
    },
    {
      id: "prism", name: "Bend the light", done: { on: "prism" },
      story: ["The sluice gate had two eyes. One looked for morning, one for night."],
      hint: ["Lumi: tap Glow beside a mirror to turn it. Aim both beams at the gate's eyes.", "The mirrors are true. Light the sun lamp and the moon lamp together."],
      hintAt: s => prism.every(([id, want]) => aligned(s, id, want)) ? 1 : 0,
      calls: [
        ...prism.map(([id, want]) => ({ near: id, by: 0, to: id, when: s => !aligned(s, id, want) })),
        ...pair("sunlamp", "moonlamp").map((c, by) => ({ ...c, by, when: s => !s.on(c.to) && prism.every(([id, want]) => aligned(s, id, want)) })),
        ...yours(1, "sunlamp"), ...yours(0, "moonlamp"),
      ],
      pip: s => at(-6.5, -33.4, { alt: s.near(-6.5, -33.4, 2) }),
      lumi: s => {
        const next = prism.find(([id, want]) => !aligned(s, id, want));
        if (!next) return at(6.5, -33.4, { alt: s.near(6.5, -33.4, 2) });
        const [x, z] = spots[next[0]];
        return at(x, z, { tap: s.near(x, z, .9), near: .4 });
      },
    },
    {
      id: "flood", name: "Ride the flood", done: { past: -95.6 },
      story: ["The gate sighed open, and all the stored-up rain came laughing out."],
      hint: ["Climb aboard the leaf barge together.", "Hold tight, and catch the fireflies!"],
      hintAt: s => s.on("crew") ? 1 : 0,
      calls: [{ near: "barge", to: "barge", when: s => !s.on("crew") }],
      pip: s => s.solid("barge").z < -91.8 ? { x: 1.2, z: -98 } : { solid: "barge", ox: 1.2, oz: 0 },
      lumi: s => s.solid("barge").z < -91.8 ? { x: -1.2, z: -98 } : { solid: "barge", ox: -1.2, oz: 0 },
    },
    {
      id: "home", name: "Light the way lantern", done: { exit: true },
      story: ["Above the falls the clouds had stairs in them."],
      hint: ["Bring both sprites to the lantern."], calls: gather,
      plan: s => apart(s, -101.6),
    },
  ],
  memories: [
    { x: 7, z: 5.4, y: 0, text: "A brass plaque: “Built by two friends who could not agree on anything but water.”" },
    { x: -7.8, z: -17, y: 4, text: "Tally marks count the days since the river sang. They stop at one hundred." },
    { x: 7.8, z: -38.4, y: 9, text: "Someone polished this mirror every day, long after the light had gone." },
  ],
  relics: [{ x: 0, y: 5.7, z: -10 }, { x: -6, y: 9.3, z: -17, stand: 4 }, { x: 0, y: 10.4, z: -75 }],
  fireflies: [
    [-6.8, 1, 5.5], [0, 1, -5], [-3.2, 3.4, -10], [3.2, 3.4, -10], [-7.4, 5, -24.6], [7.8, 5, -15], [0, 7.4, -21.5], [0, 10.6, -25.4],
    [-7.8, 10, -29.5], [0, 10, -36], [-7.8, 10, -48], [7.8, 10, -50.4], [0, 10, -43.5],
    [-1.4, 10, -63], [1.4, 9.4, -68], [-1.4, 8.6, -73], [1.4, 7.6, -78], [-1.4, 6.6, -83], [1.4, 6, -88], [0, 5.4, -93], [-4, 5, -104], [4, 5, -104],
  ],
  nav: {
    yard: [0, 1, 0], frontL: [-3.2, -7, 0], frontR: [3.2, -7, 0], liftA: ["@liftA", 0, 0], liftB: ["@liftB", 0, 0],
    topL: [-3.2, -13.2, 4], topR: [3.2, -13.2, 4], terrace: [0, -17, 4], west: [-5.4, -19, 4], east: [5.4, -19, 4], hoistA: [7.4, -22.4, 4], hoist: ["@hoist", 0, 0],
    hoistB: [7.4, -28.4, 9], ledge: [0, -30, 9], midL: [-4.3, -38.4, 9], mid: [0, -38, 9], midR: [4.3, -38.4, 9], backL: [-4.4, -48.8, 9], back: [0, -49.6, 9], backR: [4.4, -48.8, 9],
    gate: [0, -52, 9], barge: ["@barge", 0, 0], quay: [0, -97.4, 4],
  },
  links: [
    ["yard", "frontL"], ["yard", "frontR"], ["frontL", "liftA", s => s.solid("liftA").y < .5, s => s.on("works")], ["frontR", "liftB", s => s.solid("liftB").y < .5, s => s.on("works")],
    ["liftA", "topL", s => s.solid("liftA").y > 3.7], ["liftB", "topR", s => s.solid("liftB").y > 3.7],
    ["topL", "terrace"], ["topR", "terrace"], ["terrace", "west"], ["terrace", "east"], ["east", "hoistA"],
    ["hoistA", "hoist", s => s.solid("hoist").y < 4.4, s => s.on("winch")], ["hoist", "hoistB", s => s.solid("hoist").y > 8.7],
    ["hoistB", "ledge"], ["ledge", "mid"], ["ledge", "midL"], ["ledge", "midR"], ["mid", "back"], ["midL", "backL"], ["midR", "backR"], ["backL", "back"], ["backR", "back"], ["mid", "midL"], ["mid", "midR"],
    ["back", "gate"], ["gate", "barge", s => !s.active("sluice") && !s.on("crew")], ["barge", "quay", s => s.solid("barge").z < -91.8],
  ],
};

// ---------------------------------------------------------------------------
const shards = ["shard1", "shard2", "shard3"];
// Stand on the far side of the shard from your friend, so the ribbon passes through it.
const opposite = s => {
  const id = shards.find(k => !s.on(k)) ?? "shard3", c = s.dev(id);
  if (!s.solo && s.me.hero === 0) return at(c.x - 3, c.z, { alt: true, near: .5 });
  let dx = c.x - s.mate.x, dz = c.z - s.mate.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < .6) { dx = 1; dz = 0; } else { dx /= len; dz /= len; }
  return at(c.x + dx * 3, c.z + dz * 3, { alt: true, near: .5 });
};
const sanctuary = {
  id: "sky-sanctuary", name: "Sky Sanctuary", numeral: "Chapter III", mood: "sanctuary",
  water: null, floor: -11, par: 170,
  start: [[-1.4, 5], [1.4, 5]],
  exit: null,
  solids: [
    disc("dawn", 0, 3, 7.2, 0, { look: "marble" }),
    disc("isletL", -4.8, -9, 2.2, .3, { look: "marble" }), disc("isletR", 4.8, -9, 2.2, .3, { look: "marble" }),
    box("ray1", 0, -13, 3, 18.4, 0, { h: .2, look: "light", when: "relay1", solidAt: .5, rate: 1.1 }),
    box("steps", 0, -27, 14, 10, 0, { look: "marble" }),
    box("height", 0, -37, 14, 10, 6, { h: 9, look: "marble" }),
    box("tidelift", -4.5, -30.3, 3, 3, .02, { h: .5, look: "tidelift", move: { by: "rainbud", dy: 5.98, rate: .42, smooth: true } }),
    box("sunlift", 4.5, -30.3, 3, 3, .02, { h: .5, look: "sunlift", loop: { by: "noonseed", dy: 5.98, period: 6.4 } }),
    box("drift1", -4, -45.4, 3.4, 3.4, 6, { h: .9, look: "float", loop: { dz: -7.2, period: 9 } }),
    box("drift2", 4, -45.4, 3.4, 3.4, 6, { h: .9, look: "float", loop: { dz: -7.2, period: 9, phase: .5 } }),
    box("ray2", 0, -54.6, 3, 25.4, 6, { h: .2, look: "light", when: "relay2", solidAt: .5, rate: .9 }),
    disc("arena", 0, -80, 13.6, 6, { h: 6, look: "marble" }),
  ],
  devices: [
    { id: "relay1", type: "relay", x: 0, z: -9, y: 1.3, need: 1.3 },
    { id: "rainbud", type: "tide", x: .4, z: -25.6, y: 0, need: .5, hold: .7 },
    { id: "noonseed", type: "sun", x: 3.4, z: -35, y: 6, need: 1.1 },
    { id: "relay2", type: "relay", x: 0, z: -49, y: 7, need: 1.6 },
    { id: "palmS", type: "sun", x: -6.2, z: -86.6, y: 6, need: 2.2, hold: 7, look: "palm" },
    { id: "palmM", type: "tide", x: 6.2, z: -86.6, y: 6, need: 2.2, hold: 7, look: "palm" },
    { id: "hands", type: "gate", x: 0, z: -88, y: 8, all: ["palmS", "palmM"], dwell: .3 },
    { id: "shard1", type: "relay", x: -4.4, z: -78, y: 7, need: .9, loop: { dx: 8.8, period: 13 } },
    { id: "shard2", type: "relay", x: 4.4, z: -83, y: 7, need: .9, loop: { dx: -8.8, period: 15 } },
    { id: "shard3", type: "relay", x: 0, z: -75, y: 7, need: .9, loop: { dz: -9, period: 14 } },
    { id: "heart", type: "gate", x: 0, z: -90, y: 10, all: shards, dwell: .1 },
    { id: "sealL", type: "plate", x: -3, z: -84.5, y: 6 },
    { id: "sealR", type: "plate", x: 3, z: -84.5, y: 6 },
    { id: "awake", type: "seal", x: 0, z: -84.5, y: 6, range: 5.2, need: 4.2, all: ["sealL", "sealR"] },
  ],
  guardian: { x: 0, z: -97.5, y: 2, ring: { x: 0, z: -92, every: 5, speed: 6.2, beats: ["hands", "heart"] } },
  beats: [
    {
      id: "relay", name: "Tie the first ribbon", done: { past: -22.4 },
      story: ["At the top of the sky, someone very large was very fast asleep."],
      hint: ["Stand on the two islets and both hold Glow. Let the ribbon touch the crystal between you.", "A bridge of light! Cross together."],
      hintAt: s => s.on("relay1") ? 1 : 0,
      calls: pair("isletL", "isletR", { when: s => !s.on("relay1") }),
      pip: s => s.on("relay1") ? { x: 1.5, z: -24.6 } : at(-4.8, -9, { alt: s.near(-4.8, -9, 1.6) }),
      lumi: s => s.on("relay1") ? { x: -1.5, z: -24.6 } : at(4.8, -9, { alt: s.near(4.8, -9, 1.6) }),
    },
    {
      id: "stairs", name: "Lift each other up", done: { past: -32.4, above: 5.6 },
      story: ["“You first.” “No, you.” “Fine. I'll go, and then I'll come and get you.”"],
      hint: ["Pip: stand on the tide lift. Lumi: hold Glow by the bud to raise it.", "Pip: warm the sun crystal up here to bring Lumi's lift."],
      hintAt: s => s.pip.y > 5.5 ? 1 : 0,
      calls: [
        { near: "tidelift", by: 0, to: "rainbud", when: s => !s.on("rainbud") && s.me.y < 5.7 },
        { near: "rainbud", by: 1, to: "tidelift", when: s => s.mate.y < 1 },
        { near: "noonseed", by: 0, to: [4.5, -27.4, 0], range: 4.5, when: s => s.on("noonseed") && s.mate.y < 5.6 && s.mate.ground !== "sunlift" },
        ...yours(1, "noonseed"),
      ],
      pip: s => s.on("noonseed") ? { x: 1.4, z: -37 } : s.me.y > 5.6 && s.me.ground === "height" ? at(3.4, -36.6, { alt: true }) : s.solid("tidelift").y > 5.7 && s.me.ground === "tidelift" ? { x: -4.5, z: -34 } : { solid: "tidelift", ox: 0, oz: 0, near: .5 },
      lumi: s => s.on("noonseed") ? { x: -1.4, z: -37 } : at(.4, -24.2, { alt: s.near(.4, -24.2, 1.4) && s.mate.z > -32.2 && (s.mate.ground === "tidelift" || s.mate.y > 5 || s.solid("tidelift").y > 3 && s.mate.y > 1) }),
    },
    {
      id: "drift", name: "Sing between the drifting stones", done: { past: -67.4 },
      story: ["The stones drifted like two dancers who had lost the music."],
      hint: ["Ride one drifting stone each and link through the crystal between them.", "The ribbon holds. Run!"],
      hintAt: s => s.on("relay2") ? 1 : 0,
      calls: pair("drift1", "drift2", { when: s => !s.on("relay2") }),
      pip: s => s.on("relay2") ? { x: .8, z: -70 } : { solid: "drift1", ox: 0, oz: 0, near: .5, alt: s.me.ground === "drift1" },
      lumi: s => s.on("relay2") ? { x: -.8, z: -70 } : { solid: "drift2", ox: 0, oz: 0, near: .5, alt: s.me.ground === "drift2" },
    },
    {
      id: "hands", name: "Warm the giant's hands", done: { on: "hands" },
      story: ["The Stone Guardian had held up the sky for so long that its hands had gone cold.", "Mind the snores. Hop over them!"],
      hint: ["Pip: glow at the left palm. Lumi: glow at the right. Hop over each ripple."],
      calls: [{ near: "palmS", by: 0, to: "palmM" }, { near: "palmM", by: 1, to: "palmS" }, ...yours(1, "palmS"), ...yours(0, "palmM")],
      pip: s => at(-5, -84.6, { alt: s.near(-5, -84.6, 1.8) }), lumi: s => at(5, -84.6, { alt: s.near(5, -84.6, 1.8) }),
    },
    {
      id: "heart", name: "Thread its three dreams", done: { on: "heart" },
      story: ["Three little dreams slipped out: a river, a lantern, and a song."],
      hint: ["Stand on either side of a floating dream and link through it. Wake all three."],
      calls: shards.map(id => ({ near: id, to: "across", range: 4.2, within: 2.4, when: s => !s.on(id) })),
      plan: opposite,
    },
    {
      id: "harmony", name: "Sing the last line", done: { on: "awake" },
      story: ["Pip knew the first half of the lullaby. Lumi, it turned out, knew the rest."],
      hint: ["Stand on both seals and hold Glow together until the giant opens its eyes."],
      calls: pair("sealL", "sealR"),
      pip: s => at(-3, -84.5, { alt: s.near(-3, -84.5, .9), near: .35 }), lumi: s => at(3, -84.5, { alt: s.near(3, -84.5, .9), near: .35 }),
    },
  ],
  ending: ["“Oh,” said the giant, very softly. “There you are. Both of you.”", "And every lantern in the valley came on at once."],
  memories: [
    { x: -5, z: 6.4, y: 0, text: "Sky-blue lichen spells a name. The moss has covered all but the last letter: “…i.”" },
    { x: 5.8, z: -40.6, y: 6, text: "A tiny cup of rainwater, still full. Someone was expecting company." },
    { x: 9.6, z: -74, y: 6, text: "The missing line of the lullaby: “…and I will keep the light, till you come home.”" },
  ],
  relics: [{ x: -7.7, y: 1.7, z: -9.6 }, { x: 0, y: 9.9, z: -53 }, { x: -7, y: 11.3, z: -76, stand: 6 }],
  fireflies: [
    [-5, 1, 1], [5, 1, 1], [-4.8, 2.6, -6.4], [4.8, 2.6, -6.4], ...arc(0, -13, 0, -20, 0, 3), [-6, 1, -24], [6, 1, -28.4], [-4.5, 5, -30.3], [4.5, 5, -30.3],
    [-5.6, 7, -39], [0, 7, -34], [-4, 7.3, -49], [4, 7.3, -49], ...arc(0, -58, 0, -65, 6, 3), [-10, 7, -78], [10, 7, -84], [0, 8.6, -80], [-6, 7, -71], [6, 7, -71],
  ],
  nav: {
    dawn: [0, 1, 0], left: [-3.4, -2.2, 0], right: [3.4, -2.2, 0], isletL: [-4.8, -9, .3], isletR: [4.8, -9, .3], ray0: [0, -3.2, 0], ray1: [0, -21.4, 0], steps: [0, -25, 0], step0: [-1.6, -29.4, 0],
    tideA: [-4.5, -27.4, 0], tidelift: ["@tidelift", 0, 0], tideB: [-4.5, -33.6, 6], sunA: [4.5, -27.4, 0], sunlift: ["@sunlift", 0, 0], sunB: [4.5, -33.2, 6],
    height: [0, -38, 6], edgeL: [-4, -41.2, 6], edgeR: [4, -41.2, 6], drift1: ["@drift1", 0, 0], drift2: ["@drift2", 0, 0], ray2a: [0, -41.4, 6], ray2b: [0, -68, 6], hop1: ["@drift1", 4, -.6], hop2: ["@drift2", -4, -.6], arena: [0, -72, 6],
    ringW: [-8, -80, 6], ringE: [8, -80, 6], mid: [0, -80, 6],
  },
  links: [
    ["dawn", "left"], ["dawn", "right"], ["left", "isletL"], ["right", "isletR"], ["dawn", "ray0"], ["left", "ray0"], ["right", "ray0"], ["ray0", "ray1", s => s.active("ray1")], ["ray1", "steps"],
    ["steps", "tideA"], ["steps", "sunA"], ["tideA", "tidelift", s => s.solid("tidelift").y < .5, s => s.me.hero === 0 && !s.on("noonseed")], ["tidelift", "tideB", s => s.solid("tidelift").y > 5.7, s => s.me.hero === 0 && !s.on("noonseed")],
    ["sunA", "sunlift", s => s.solid("sunlift").y < .5, s => s.on("noonseed")], ["sunlift", "sunB", s => s.solid("sunlift").y > 5.7, s => s.on("noonseed")], ["tideB", "height"], ["sunB", "height"],
    ["height", "edgeL"], ["height", "edgeR"], ["height", "ray2a"], ["edgeL", "drift1", s => s.solid("drift1").z > -46.6, s => !s.on("relay2")], ["edgeR", "drift2", s => s.solid("drift2").z > -46.6, s => !s.on("relay2")],
    ["drift1", "hop1", s => s.active("ray2"), s => s.on("relay2")], ["drift2", "hop2", s => s.active("ray2"), s => s.on("relay2")], ["hop1", "ray2b", null, s => s.active("ray2")], ["hop2", "ray2b", null, s => s.active("ray2")],
    ["ray2a", "ray2b", s => s.active("ray2")], ["ray2b", "arena"], ["arena", "ringW"], ["arena", "ringE"], ["arena", "mid"],
  ],
};

export const chapters = [grove, aqueduct, sanctuary];
export const chapterIndex = id => Math.max(0, chapters.findIndex(c => c.id === id));
