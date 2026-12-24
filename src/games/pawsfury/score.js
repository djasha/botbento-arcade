// The soundtrack and every combat cue, written as data and painted once into
// buffers by an OfflineAudioContext. Nothing is synthesised during a fight.

/** Eight bars per stage. One character per step: a scale degree in base 16, "-" holds, "." rests. */
export const songs = {
  // Taiko under a shamisen in A minor pentatonic.
  "tea-pagoda": {
    bpm: 134,
    steps: 16,
    scale: [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91],
    roots: [45, 45, 41, 43, 45, 41, 43, 45],
    lead: [
      "5--67-8-..8-9-8-",
      "7-6-5---4-5-6-..",
      "5--67-8-..a-9-8-",
      "9-8-7---8-7-5-..",
      "a--a9-a-b-a-9-8-",
      "9--98-7-8---7-6-",
      "5-6-7-8-a-9-8-7-",
      "8---7-6-5-------",
    ],
    bass: "x..x..x.x..x..x.",
    drum: ["X..x..X.x..X..x.", "X..x..X.x.xX.xxx"],
    tick: "..o...o...o...oo",
  },
  // A rolling twelve-eight shanty in D minor for brass and strings.
  "sky-galleon": {
    bpm: 134,
    steps: 12,
    scale: [62, 64, 65, 67, 69, 70, 72, 74, 76, 77, 79, 81, 82, 84, 86],
    roots: [38, 36, 38, 33, 41, 34, 43, 38],
    lead: [
      "7-78-9a--9-7",
      "8-86-48-----",
      "7-78-9b--a-9",
      "a-98-78-----",
      "b-ba-9a--9-8",
      "9-98-79--8-6",
      "7-75-45-78-9",
      "8-87-67-----",
    ],
    bass: "x.xo.xx.xo.x",
    drum: ["X..o..X..o..", "X..o..X..o.o"],
    tick: "x.ox.ox.ox.o",
  },
  // Square-wave arcade synths in E minor.
  "neon-dojo": {
    bpm: 150,
    steps: 16,
    scale: [64, 66, 67, 69, 71, 72, 74, 76, 78, 79, 81, 83, 84, 86, 88],
    roots: [40, 36, 38, 40, 43, 36, 38, 35],
    lead: [
      "7.77.9.7b.a.9.8.",
      "9.99.8.7c-b-9-..",
      "8.88.a.8d-c-a-8-",
      "9-8-7-4-7-------",
      "b.bb.d.be-d-b-..",
      "c.cc.b.9b-9-7-..",
      "a-a-b-a-8-a-d-a-",
      "b---a-8-7-6-4-6-",
    ],
    bass: "x.xx.xx.x.xx.xox",
    drum: ["X...X...X...X...", "X...X...X...X.X."],
    tick: "..o...o...o...o.",
  },
};

const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);
export const songLength = (song) => (song.lead.length * 4 * 60) / song.bpm;
export function notes(line, scale) {
  const out = [];
  for (let i = 0; i < line.length; i++) {
    const degree = parseInt(line[i], 16);
    if (Number.isNaN(degree)) continue;
    let length = 1;
    while (line[i + length] === "-") length++;
    out.push({ step: i, length, midi: scale[degree] });
  }
  return out;
}

// Two primitives cover every instrument: a swept oscillator and swept noise.
function studio(ctx) {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
    grain = noise.getChannelData(0),
    pans = new Map();
  let seed = 7331;
  for (let i = 0; i < grain.length; i++) {
    seed = (seed * 16807) % 2147483647;
    grain[i] = (seed / 2147483647) * 2 - 1;
  }
  function strip(pan) {
    if (!pan || !ctx.createStereoPanner) return ctx.destination;
    if (!pans.has(pan)) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      p.connect(ctx.destination);
      pans.set(pan, p);
    }
    return pans.get(pan);
  }
  function shape(t, d, g, attack, hold, pan) {
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(g, t + attack);
    if (hold) amp.gain.setValueAtTime(g, t + Math.max(attack, d * hold));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
    amp.connect(strip(pan));
    return amp;
  }
  function filter(kind, t, d, from, to, q) {
    const f = ctx.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + d);
    return f;
  }
  function tone(t, d, from, to, g, { type = "sine", attack = 0.004, hold = 0, pan = 0, cut, q = 1, detune = 0, bend = d } = {}) {
    const osc = ctx.createOscillator(),
      amp = shape(t, d, g, attack, hold, pan);
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + bend);
    if (cut) osc.connect(filter("lowpass", t, d, cut[0], cut[1], q)).connect(amp);
    else osc.connect(amp);
    osc.start(t);
    osc.stop(t + d + 0.02);
    return osc;
  }
  function hiss(t, d, from, to, g, { type = "bandpass", q = 1, attack = 0.002, hold = 0, pan = 0 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.connect(filter(type, t, d, from, to, q)).connect(shape(t, d, g, attack, hold, pan));
    src.start(t, (t * 0.377) % 0.9);
    src.stop(t + d + 0.02);
  }
  const kit = {
    tone,
    hiss,
    taiko(t, g, p = 1, pan = 0) {
      tone(t, 0.42, 148 * p, 50 * p, g, { bend: 0.16 });
      tone(t, 0.07, 330 * p, 120 * p, g * 0.4, { type: "triangle" });
      hiss(t, 0.075, 1500, 200, g * 0.55, { type: "lowpass", pan });
    },
    kick(t, g) {
      tone(t, 0.22, 182, 44, g, { bend: 0.09 });
      hiss(t, 0.02, 3600, 1200, g * 0.3);
    },
    snare(t, g) {
      hiss(t, 0.16, 2600, 1500, g, { q: 0.6 });
      tone(t, 0.09, 260, 150, g * 0.6, { type: "triangle" });
    },
    tick(t, g, pan = 0.3) {
      hiss(t, 0.035, 8200, 6900, g, { type: "highpass", pan });
    },
    clack(t, g, pan = -0.35) {
      tone(t, 0.045, 960, 780, g, { type: "triangle", pan });
      hiss(t, 0.02, 2500, 2100, g * 0.7, { pan });
    },
    crash(t, g) {
      hiss(t, 1.05, 6500, 3300, g, { type: "highpass", attack: 0.003 });
    },
    pluck(t, hz, d, g, pan = 0) {
      tone(t, d, hz * 1.02, hz, g, { type: "sawtooth", cut: [Math.min(6200, hz * 9), hz * 1.4], q: 3, bend: 0.03, pan });
      tone(t, d * 0.55, hz * 2, hz * 2, g * 0.32, { type: "triangle", pan });
      hiss(t, 0.014, 3400, 2600, g * 0.5, { pan });
    },
    brass(t, hz, d, g, pan = 0) {
      for (const detune of [-8, 8])
        tone(t, d, hz * 0.985, hz, g * 0.6, {
          type: "sawtooth",
          attack: 0.024,
          hold: 0.72,
          cut: [hz * 5.5, hz * 2.1],
          bend: 0.035,
          detune,
          pan,
        });
    },
    square(t, hz, d, g, pan = 0) {
      tone(t, d, hz, hz, g, { type: "square", hold: 0.45, cut: [Math.min(7400, hz * 8), hz * 2.4], q: 2, pan });
      tone(t, d, hz, hz, g * 0.42, { type: "sawtooth", hold: 0.3, detune: 11, cut: [Math.min(7000, hz * 6), hz * 2], pan });
    },
    bass(t, hz, d, g, type = "sawtooth") {
      tone(t, d, hz, hz, g, { type, hold: 0.42, cut: [hz * 9, hz * 2.4], q: 4 });
      tone(t, d, hz, hz, g * 0.72, { hold: 0.5 });
    },
    bell(t, hz, d, g, pan = 0) {
      tone(t, d, hz, hz, g, { pan });
      tone(t, d * 0.5, hz * 2.76, hz * 2.76, g * 0.32, { pan });
      tone(t, d * 0.2, hz * 5.4, hz * 5.4, g * 0.16, { pan });
    },
    boom(t, g, p = 1) {
      tone(t, 0.7, 128 * p, 27 * p, g, { bend: 0.4 });
      hiss(t, 0.62, 3200 * p, 70, g * 0.95, { type: "lowpass" });
      hiss(t, 0.05, 1800, 900, g * 0.6);
    },
    gong(t, g, p = 1) {
      [98, 157, 211, 286, 353, 471, 634].forEach((hz, i) =>
        tone(t, 1.75 - i * 0.18, hz * p * 1.012, hz * p, (g * 0.5) / (1 + i * 0.36), { attack: 0.006 + i * 0.004, bend: 0.4 }),
      );
      hiss(t, 0.16, 1300, 300, g * 0.4);
    },
  };
  return kit;
}

/** Paint one layer of a stage's loop. "heat" sits on top of "base" for the boss and the last stock. */
export function perform(ctx, id, layer) {
  const song = songs[id],
    k = studio(ctx),
    step = songLength(song) / song.lead.length / song.steps;
  const tea = id === "tea-pagoda",
    ship = id === "sky-galleon";
  const triplet = song.steps === 12;
  song.lead.forEach((line, bar) => {
    const at = (i) => (bar * song.steps + i) * step,
      root = song.roots[bar],
      last = bar % 4 === 3;
    const low = hertz(root),
      fifth = hertz(root + 7);
    if (layer === "base") {
      for (const n of notes(line, song.scale)) {
        const t = at(n.step),
          d = Math.max(0.12, n.length * step * 0.94),
          hz = hertz(n.midi);
        if (tea) k.pluck(t, hz, Math.max(0.3, d), 0.25, 0.12);
        else if (ship) {
          k.brass(t, hz, d, 0.17, 0.08);
          k.pluck(t, hz * 2, 0.16, 0.05, -0.4);
        } else {
          k.square(t, hz, d, 0.13, 0.05);
          k.square(t + step * 3, hz, d * 0.7, 0.036, -0.6);
        }
      }
      [...song.bass].forEach((c, i) => {
        if (c !== "." && c) k.bass(at(i), c === "o" ? fifth : low, step * 1.55, 0.24, tea ? "triangle" : "sawtooth");
      });
      const drums = song.drum[last ? 1 : 0];
      [...drums].forEach((c, i) => {
        if (c === ".") return;
        if (tea) k.taiko(at(i), c === "X" ? 0.62 : 0.34, c === "X" ? 1 : 1.42, i % 3 ? 0.25 : -0.2);
        else if (ship) c === "X" ? k.taiko(at(i), 0.52, 1.1) : k.snare(at(i), 0.2);
        else k.kick(at(i), 0.6);
      });
      if (!tea && !ship) for (const i of [4, 12]) k.snare(at(i), 0.3);
      [...song.tick].forEach((c, i) => {
        if (c !== ".") tea ? k.clack(at(i), 0.085) : k.tick(at(i), c === "x" ? 0.05 : 0.09);
      });
      if (tea || ship) for (const hz of [low * 2, fifth * 2]) k.tone(at(0), step * song.steps, hz, hz, 0.045, { type: "triangle", attack: 0.12, hold: 0.7, pan: -0.25 });
      if (bar === 0) k.crash(at(0), 0.1);
      return;
    }
    // Heat: driving sixteenths, a counter line an octave up and big hits.
    const third = song.scale.some((m) => (m - root) % 12 === 3) ? 3 : 4;
    const chord = [0, 7, 12, 12 + third];
    for (let i = 0; i < song.steps; i++) {
      const m = root + 24 + chord[(i * (triplet ? 1 : 3)) % 4];
      if (ship) k.pluck(at(i), hertz(m), 0.13, 0.085, i % 2 ? 0.5 : -0.5);
      else if (tea) k.pluck(at(i), hertz(m), 0.11, 0.08, i % 2 ? 0.55 : -0.55);
      else k.square(at(i), hertz(m + 12), step * 0.8, 0.06, i % 2 ? 0.55 : -0.55);
      k.tick(at(i), i % (triplet ? 3 : 4) ? 0.055 : 0.1, i % 2 ? 0.35 : -0.35);
    }
    const stabs = triplet ? [0, 5, 9] : [0, 3, 6, 11];
    for (const i of stabs) for (const n of [12, 19, 12 + 12]) k.brass(at(i), hertz(root + n), step * (i ? 1.6 : 2.4), 0.085, n === 19 ? 0.3 : -0.3);
    for (const n of notes(line, song.scale)) if (n.length > 1) k.brass(at(n.step), hertz(n.midi + (ship ? 12 : 0)), n.length * step * 0.9, 0.055, -0.2);
    const pulse = triplet ? [0, 3, 6, 9] : [0, 4, 8, 12];
    for (const i of pulse) k.taiko(at(i), 0.5, 0.78);
    for (const i of triplet ? [3, 9] : [4, 12]) k.snare(at(i), 0.24);
    if (last) for (let i = song.steps - 4; i < song.steps; i++) k.taiko(at(i), 0.3 + 0.08 * (i - song.steps + 4), 1.3 + (song.steps - i) * 0.1);
    if (bar % 2 === 0) k.crash(at(0), 0.13);
  });
}

const run = (k, t, list, gap, d, g) => list.forEach((m, i) => k.bell(t + i * gap, hertz(m), d, g, ((i % 3) - 1) * 0.2));
/** Name: [seconds, peak level, painter]. Levels are normalised after the render. */
export const cues = {
  swing: [0.17, 0.3, (k, t) => k.hiss(t, 0.15, 620, 3600, 0.5, { attack: 0.05, q: 1.4 })],
  heavy: [
    0.32,
    0.44,
    (k, t) => {
      k.hiss(t, 0.29, 260, 2900, 0.6, { attack: 0.09, q: 1.1 });
      k.tone(t, 0.25, 90, 290, 0.2, { type: "triangle", attack: 0.09 });
    },
  ],
  jab: [
    0.13,
    0.5,
    (k, t) => {
      k.tone(t, 0.1, 430, 96, 0.6, { type: "triangle" });
      k.hiss(t, 0.045, 3400, 1300, 0.6);
    },
  ],
  punch: [
    0.26,
    0.66,
    (k, t) => {
      k.tone(t, 0.22, 260, 48, 0.8, { bend: 0.12 });
      k.hiss(t, 0.09, 4200, 600, 0.75, { type: "lowpass" });
      k.hiss(t, 0.03, 2700, 2000, 0.5);
    },
  ],
  smash: [
    0.6,
    0.88,
    (k, t) => {
      k.tone(t, 0.5, 210, 31, 1, { bend: 0.22 });
      k.hiss(t, 0.26, 6200, 180, 0.9, { type: "lowpass" });
      k.tone(t, 0.12, 640, 170, 0.4, { type: "square", cut: [3000, 400] });
      k.hiss(t + 0.035, 0.12, 1900, 700, 0.4);
    },
  ],
  dodge: [
    0.24,
    0.36,
    (k, t) => {
      k.tone(t, 0.16, 420, 2350, 0.3, { attack: 0.03 });
      k.hiss(t, 0.21, 1500, 7200, 0.45, { attack: 0.05, q: 1.7 });
    },
  ],
  crate: [
    0.42,
    0.64,
    (k, t) => {
      [0, 0.03, 0.075, 0.12, 0.19].forEach((d, i) => {
        k.tone(t + d, 0.075, [390, 610, 300, 720, 480][i], [210, 330, 160, 400, 260][i], 0.5 - i * 0.07, { type: "triangle" });
        k.hiss(t + d, 0.06, 3100 - i * 370, 900, 0.6 - i * 0.08, { q: 0.8 });
      });
      k.tone(t, 0.16, 170, 60, 0.6);
    },
  ],
  boom: [0.9, 0.9, (k, t) => k.boom(t, 0.9)],
  heal: [0.75, 0.38, (k, t) => run(k, t, [84, 88, 91, 96], 0.065, 0.45, 0.4)],
  star: [0.7, 0.36, (k, t) => run(k, t, [81, 84, 86, 88, 91, 93, 96], 0.038, 0.32, 0.36)],
  revive: [
    1.5,
    0.68,
    (k, t) => {
      k.hiss(t, 0.09, 1900, 1100, 1, { q: 0.7 });
      k.tone(t, 0.08, 520, 210, 0.6, { type: "triangle" });
      [67, 72, 76].forEach((m, i) => k.brass(t + 0.1 + i * 0.1, hertz(m), 0.14, 0.4));
      for (const m of [72, 76, 79, 84]) k.brass(t + 0.42, hertz(m), 0.85, 0.24);
      run(k, t + 0.44, [84, 88, 91, 96, 100], 0.07, 0.5, 0.16);
    },
  ],
  twin: [
    2.1,
    0.94,
    (k, t) => {
      // Two throats a fifth apart, then the landing.
      for (const [hz, pan] of [
        [62, -0.5],
        [93, 0.5],
      ])
        for (const detune of [-28, 0, 31])
          k.tone(t, 1.35, hz * 0.7, hz * 1.7, 0.3, { type: "sawtooth", attack: 0.16, hold: 0.7, cut: [340, 2300], q: 7, detune, pan });
      k.hiss(t, 1.3, 260, 1400, 0.5, { attack: 0.22, hold: 0.7, q: 2.6 });
      k.boom(t, 0.6, 1.2);
      k.boom(t + 0.85, 1, 0.9);
      k.gong(t + 0.85, 0.5, 0.75);
      for (const m of [57, 64, 69, 76]) k.brass(t + 0.86, hertz(m), 1.05, 0.2);
    },
  ],
  ringout: [
    1.75,
    0.72,
    (k, t) => {
      k.tone(t, 0.55, 2500, 640, 0.32, { attack: 0.02, hold: 0.8 });
      k.hiss(t, 0.5, 5200, 1700, 0.12, { attack: 0.05, hold: 0.6 });
      k.boom(t + 0.56, 0.85, 1.35);
      for (let i = 0; i < 16; i++) k.hiss(t + 0.72 + 0.052 * i + 0.017 * (i % 3), 0.045, 5800 - 170 * i, 3300, 0.42 - i * 0.021, { pan: (i % 5) * 0.4 - 0.8 });
    },
  ],
  gong: [
    1.85,
    0.8,
    (k, t) => {
      k.gong(t, 0.9);
      k.tone(t, 0.3, 160, 42, 0.7);
    },
  ],
  bao: [
    0.75,
    0.7,
    (k, t) => {
      k.hiss(t, 0.62, 380, 2700, 0.6, { attack: 0.08, q: 0.7 });
      k.taiko(t, 0.8, 1.1);
      k.taiko(t + 0.13, 0.55, 1.5);
      k.pluck(t, hertz(69), 0.4, 0.3);
    },
  ],
  shiba: [
    0.6,
    0.62,
    (k, t) => {
      k.tone(t, 0.42, 1900, 130, 0.45, { type: "sawtooth", cut: [7600, 700], q: 5 });
      k.tone(t, 0.34, 95, 380, 0.35, { type: "square", cut: [500, 2900], attack: 0.03 });
      k.hiss(t, 0.35, 2400, 7600, 0.35, { attack: 0.05 });
    },
  ],
  kitsune: [
    0.85,
    0.56,
    (k, t) => {
      run(k, t, [76, 79, 83, 88, 91], 0.05, 0.45, 0.24);
      for (let i = 0; i < 3; i++) k.hiss(t + i * 0.07, 0.32, 700, 3600, 0.4, { attack: 0.06, pan: i * 0.5 - 0.5 });
    },
  ],
  mochi: [
    0.95,
    0.82,
    (k, t) => {
      k.boom(t, 0.85, 1.15);
      run(k, t + 0.05, [72, 79, 84, 91], 0.055, 0.5, 0.18);
    },
  ],
  ultimate: [
    1.4,
    0.9,
    (k, t) => {
      k.hiss(t, 0.16, 500, 5200, 0.5, { attack: 0.12 });
      k.boom(t + 0.06, 1);
      for (const m of [57, 64, 69, 72, 76]) k.brass(t + 0.07, hertz(m), 0.9, 0.2);
    },
  ],
  slam: [
    0.95,
    0.9,
    (k, t) => {
      k.boom(t, 1, 0.82);
      k.tone(t, 0.22, 310, 90, 0.35, { type: "square", cut: [1500, 200] });
    },
  ],
  thud: [
    0.2,
    0.4,
    (k, t) => {
      k.tone(t, 0.16, 190, 62, 0.6);
      k.tone(t, 0.06, 900, 640, 0.25, { type: "square", cut: [2600, 900] });
    },
  ],
  warning: [
    0.6,
    0.6,
    (k, t) => {
      k.brass(t, hertz(50), 0.2, 0.5);
      k.brass(t + 0.22, hertz(51), 0.34, 0.6);
      k.hiss(t, 0.55, 300, 1900, 0.2, { attack: 0.4 });
    },
  ],
  engine: [
    0.8,
    0.66,
    (k, t) => {
      k.tone(t, 0.74, 58, 235, 0.5, { type: "sawtooth", attack: 0.12, hold: 0.86, cut: [420, 2600], q: 6 });
      for (let i = 0; i < 3; i++) k.tone(t + i * 0.22, 0.12, 1180, 1180, 0.3, { type: "square", hold: 0.6, cut: [3400, 2200] });
    },
  ],
  wind: [0.26, 0.17, (k, t) => [0, 0.07, 0.14, 0.2].forEach((d, i) => k.tone(t + d, 0.03, 1300 + i * 210, 1100 + i * 210, 0.4, { type: "square", cut: [4000, 2000] }))],
  spring: [
    0.42,
    0.44,
    (k, t) => {
      [0, 0.09, 0.18, 0.26].forEach((d, i) => k.tone(t + d, 0.11, 210 + i * 80, 470 + i * 150, 0.5 - i * 0.09, { type: "triangle" }));
    },
  ],
  lift: [0.14, 0.26, (k, t) => k.tone(t, 0.12, 240, 520, 0.4, { type: "triangle", attack: 0.02 })],
  volley: [
    0.42,
    0.42,
    (k, t) => {
      k.bell(t, hertz(81), 0.36, 0.5);
      k.bell(t + 0.045, hertz(88), 0.34, 0.45);
    },
  ],
  full: [0.8, 0.44, (k, t) => (run(k, t, [69, 76, 81, 88], 0.055, 0.5, 0.3), k.hiss(t, 0.5, 900, 7000, 0.15, { attack: 0.35 }))],
  call: [0.5, 0.5, (k, t) => (k.brass(t, hertz(76), 0.12, 0.5), k.brass(t + 0.14, hertz(83), 0.26, 0.5))],
  dizzy: [
    0.95,
    0.5,
    (k, t) => {
      k.tone(t, 0.16, 720, 130, 0.6, { type: "square", cut: [2600, 500] });
      for (let i = 0; i < 6; i++) k.tone(t + 0.14 + i * 0.12, 0.1, i % 2 ? 1500 : 1900, i % 2 ? 1900 : 1500, 0.3 - i * 0.03, { pan: i % 2 ? 0.5 : -0.5 });
    },
  ],
  wave: [
    1.05,
    0.58,
    (k, t) => {
      for (let i = 0; i < 6; i++) k.taiko(t + i * 0.065, 0.2 + i * 0.09, 1.3 - i * 0.05);
      for (const m of [57, 64, 69]) k.brass(t + 0.4, hertz(m), 0.55, 0.3);
    },
  ],
  boss: [
    2,
    0.84,
    (k, t) => {
      k.gong(t, 0.8, 0.62);
      [45, 46, 45].forEach((m, i) => (k.brass(t + i * 0.32, hertz(m), i === 2 ? 1 : 0.28, 0.5), k.brass(t + i * 0.32, hertz(m - 12), 0.4, 0.4), k.taiko(t + i * 0.32, 0.7, 0.8)));
    },
  ],
  win: [
    3,
    0.7,
    (k, t) => {
      [69, 69, 69, 74, 78].forEach((m, i) => (k.brass(t + i * 0.13, hertz(m), 0.12, 0.42), k.taiko(t + i * 0.13, 0.35, 1.2)));
      for (const m of [62, 69, 74, 78, 81]) k.brass(t + 0.72, hertz(m), 1.9, 0.2);
      run(k, t + 0.74, [86, 90, 93, 98, 93, 90, 86, 90, 93, 98], 0.12, 0.6, 0.14);
      k.crash(t + 0.72, 0.3);
      k.taiko(t + 0.72, 0.8, 0.8);
    },
  ],
  lose: [
    2.2,
    0.55,
    (k, t) => {
      [69, 67, 64, 60].forEach((m, i) => k.brass(t + i * 0.27, hertz(m), i === 3 ? 1.2 : 0.25, 0.4));
      k.gong(t + 0.81, 0.45, 0.7);
    },
  ],
  fizz: [0.13, 0.22, (k, t) => k.hiss(t, 0.11, 5200, 1800, 0.4)],
};
export const cueNames = Object.keys(cues);
/** Lay every cue end to end so one buffer holds the whole bank. */
export function layout() {
  const table = {};
  let t = 0.02;
  for (const name of cueNames) {
    table[name] = { start: t, length: cues[name][0] };
    t += cues[name][0] + 0.06;
  }
  return { table, seconds: t };
}
export function paintCues(ctx, table) {
  const k = studio(ctx);
  for (const name of cueNames) cues[name][2](k, table[name].start);
}
