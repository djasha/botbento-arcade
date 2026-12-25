// Three original race tunes, written as text and rendered to a loop once.
// Rendering ahead keeps the note scheduler off the frame loop, so the band
// stays in time whatever the frame rate does. The last lap plays the same loop
// two semitones and twelve percent faster, with the "drive" stem on top.
export const RATE = 32000;
export const FINAL_RATE = 2 ** (2 / 12);

// A bar is 16 steps. "." rests and "-" holds the note before it.
export const SONGS = [
  {
    // Coral Boardwalk: sunny marimba calls, brass answers, a rolling samba floor.
    id: "coral-boardwalk",
    bpm: 138,
    swing: 0.04,
    chords: "C C F G C Am Dm7 G F G Em Am Dm7 G C G7",
    call: [
      "G5 . . E5 . . G5 . A5 . G5 . E5 . C5 .",
      "G5 . . E5 . . G5 . C6 . . . . . B5 .",
      "A5 . . F5 . . A5 . C6 . A5 . F5 . . .",
      "B5 . . G5 . . B5 . D6 . B5 . G5 . A5 B5",
      "C6 . . G5 . . C6 . E6 . D6 . C6 . G5 .",
      "A5 . . E5 . . A5 . C6 . B5 . A5 . E5 .",
      "F5 . A5 . D6 . . C6 . . A5 . F5 . D5 .",
      "G5 . . G5 . . B5 . D6 . . . . . . .",
      ". . . . . . . . C6 . A5 . C6 . F6 .",
      ". . . . . . . . D6 . B5 . D6 . G6 .",
      ". . . . . . . . B5 . G5 . E5 . . .",
      ". . . . . . . . E6 . C6 . A5 . . .",
      ". . . . . . . . A5 . D6 . F6 . . .",
      ". . . . . . . . B5 . D6 . G6 . . .",
      "E6 . . C6 . . G5 . E6 . . C6 . . G5 .",
      "F6 . . D6 . . B5 . G5 . A5 . B5 . D6 .",
    ],
    answer: [
      "", "", "", "", "", "", "", ". . . . . . . . . . G4 . A4 . B4 .",
      "C5 - - A4 - - F4 - - - . . . . . .",
      "D5 - - B4 - - G4 - - - . . . . . .",
      "E5 - - D5 - - B4 - G4 - - - . . . .",
      "C5 - - B4 - - A4 - E4 - - - . . . .",
      "F5 - - E5 - - D5 - A4 - - - . . . .",
      "G5 - - F5 - - D5 - B4 - - - . . . .",
      "C5 . . C5 . . C5 . . . G4 . C5 . . .",
      "B4 . . B4 . . B4 . D5 - - - G5 - - -",
    ],
    bass: "1 . . 1 . . 5 . 8 . . 5 . . 3 .",
    comp: ". . x . . . x . . x . . x . x .",
    kick: "x . . . x . . x x . . . x . . .",
    snare: ". . . . x . . . . . . . x . . x",
    hat: "o . x . o . x x o . x . o . x x",
    clave: "x . . x . . x . . . x . x . . .",
    voices: { call: "marimba", answer: "brass", bass: "round", comp: "strum", clave: "conga" },
  },
  {
    // Lantern Skyway: slap bass, clavinet and a gliding lead over a D dorian vamp.
    id: "lantern-skyway",
    bpm: 126,
    swing: 0.14,
    chords: "Dm7 G Dm7 G Bb C Dm7 A7 Dm7 G Dm7 G Bb C Am7 A7",
    call: [
      "A5 - . C6 . D6 - - . A5 . G5 - . F5 .",
      "G5 - . D5 . G5 - - - - . . . . F5 G5",
      "A5 - . C6 . D6 - - . F6 . D6 - . C6 .",
      "D6 - - B5 - - G5 - - - . . . . . .",
      "F6 - - D6 - - Bb5 - . F5 . Bb5 . D6 - .",
      "G6 - - E6 - - C6 - . G5 . C6 . E6 - .",
      "F6 - E6 - D6 - A5 - - - . F5 . G5 A5 .",
      "E6 - - - C#6 - - - A5 - - - . . . .",
      "D6 . D6 . . A5 . D6 . . C6 . A5 . G5 .",
      "B5 . B5 . . G5 . B5 . . D6 - - - . .",
      "D6 . D6 . . A5 . D6 . . F6 . D6 . C6 .",
      "G6 - - F6 - - D6 - B5 - - - . . . .",
      "Bb5 - D6 - F6 - - - . D6 - F6 - - Bb6 -",
      "C6 - E6 - G6 - - - . E6 - G6 - - C7 -",
      "A6 - - G6 - - E6 - C6 - - - A5 - C6 -",
      "C#6 - E6 - A6 - - - - - . . A5 . C#6 .",
    ],
    answer: [
      "", "", "", ". . . . . . . . D5 . F5 . G5 . A5 .", "", "", "", ". . . . . . . . . . . . A4 . C#5 .",
      ". . . . . . . . . . . . D5 F5 G5 A5", "", ". . . . . . . . . . . . D5 F5 G5 A5",
      ". . . . . . . . D5 . G5 . B5 . D6 .", "", "", "", "",
    ],
    bass: "1 . 8 . . 1 7 . 8 . 1 . 5 7 . 8",
    comp: "x . . x . . x . . x . x . . x .",
    kick: "x . . . x . . . x . . . x . x .",
    snare: ". . . . x . . x . . . . x . . .",
    hat: "x x o x x x o x x x o x x x o x",
    clave: ". . . . x . . . . . . . x . . .",
    voices: { call: "glide", answer: "koto", bass: "slap", comp: "clav", clave: "clap" },
  },
  {
    // Sugar Volcano: a galloping E minor riff with a singing lead and big toms.
    id: "sugar-volcano",
    bpm: 156,
    swing: 0,
    chords: "Em Em C D Em Em C B7 G D Am C G D C B7",
    call: [
      "E5 - - G5 - - B5 - - - A5 - G5 - F#5 -",
      "E5 - - B4 - - E5 - - - - - . . F#5 -",
      "G5 - - E5 - - C5 - - - E5 - G5 - C6 -",
      "B5 - - A5 - - F#5 - D5 - - - . . D5 -",
      "E5 - - G5 - - B5 - - - A5 - B5 - D6 -",
      "E6 - - - - - D6 - B5 - - - . . B5 -",
      "C6 - - B5 - - G5 - E5 - - - G5 - A5 -",
      "B5 - - - - - D#5 - F#5 - - - B5 - - -",
      "D6 - - B5 - - G5 - - - B5 - D6 - G6 -",
      "F#6 - - D6 - - A5 - - - - - . . A5 -",
      "C6 - - A5 - - E5 - - - A5 - C6 - E6 -",
      "D6 - C6 - B5 - C6 - G5 - - - . . . .",
      "D6 - - B5 - - G5 - - - B5 - D6 - G6 -",
      "A6 - - F#6 - - D6 - - - - - . . F#6 -",
      "G6 - - E6 - - C6 - - - E6 - G6 - - -",
      "F#6 - - D#6 - - B5 - B5 . B5 . D#6 . F#6 .",
    ],
    answer: [
      "", "", "", "", "", "", "", "",
      "B5 - - G5 - - D5 - - - G5 - B5 - D6 -",
      "D6 - - A5 - - F#5 - - - - - . . . .",
      "A5 - - E5 - - C5 - - - E5 - A5 - C6 -",
      "B5 - A5 - G5 - E5 - E5 - - - . . . .",
      "B5 - - G5 - - D5 - - - G5 - B5 - D6 -",
      "F#6 - - D6 - - A5 - - - - - . . . .",
      "E6 - - C6 - - G5 - - - C6 - E6 - - -",
      "D#6 - - B5 - - F#5 - . . . . . . . .",
    ],
    bass: "1 . 1 1 1 . 1 1 1 . 1 1 1 . 8 7",
    comp: "x - x x x - x x x - x x x - x x",
    kick: "x . x . . . x . x . x x . . x .",
    snare: ". . . . x . . . . . . . x . . .",
    hat: "o . x . o . x . o . x . o . x .",
    clave: ". . . . . . . . . . . . . . . .",
    voices: { call: "lead", answer: "lead", bass: "pick", comp: "power", clave: "clap" },
  },
];
export const songs = SONGS.map(({ id, bpm, chords }) => ({ id, bpm, bars: chords.split(" ").length }));

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function pitch(name) {
  const [, letter, mark, octave] = /^([A-G])([#b]?)(\d)$/.exec(name);
  return 12 * (Number(octave) + 1) + LETTERS[letter] + (mark === "#" ? 1 : mark === "b" ? -1 : 0);
}
export const hertz = (note) => 440 * 2 ** ((note - 69) / 12);
export function chord(name) {
  const [, letter, mark, kind] = /^([A-G])([#b]?)(m7|m|7|)$/.exec(name);
  const root = LETTERS[letter] + (mark === "#" ? 1 : mark === "b" ? -1 : 0);
  const third = kind[0] === "m" ? 3 : 4;
  return { root, third, seventh: kind.includes("7") ? 10 : 12, notes: kind.includes("7") ? [0, third, 7, 10] : [0, third, 7] };
}
/** Note onsets and lengths of one bar, in steps. */
export function phrase(line) {
  const out = [];
  (line || "").split(" ").forEach((token, step) => {
    if (token === "-" && out.length) out.at(-1).length++;
    else if (token && token !== "." && token !== "-") out.push({ step, length: 1, token });
  });
  return out;
}

/** Schedule a tune on an offline context, a bar at a time. */
function* score(ctx, out, song, drive) {
  const step = 60 / song.bpm / 4,
    names = song.chords.split(" "),
    { voices } = song;
  const noise = ctx.createBuffer(1, RATE, RATE),
    hiss = noise.getChannelData(0);
  let seed = 90210;
  for (let i = 0; i < hiss.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    hiss[i] = seed / 2147483648 - 1;
  }
  const bus = (gain, pan = 0) => {
    const g = ctx.createGain(),
      p = ctx.createStereoPanner();
    g.gain.value = gain;
    p.pan.value = pan;
    g.connect(p).connect(out);
    return g;
  };
  const drums = bus(1),
    left = bus(1, -0.34),
    right = bus(1, 0.34),
    centre = bus(1);
  // Rounded overdrive for the guitars only.
  const drive1 = ctx.createWaveShaper(),
    cab = ctx.createBiquadFilter(),
    rhythm = ctx.createGain();
  drive1.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(((i - 256) / 256) * 3.4));
  drive1.oversample = "2x";
  cab.type = "lowpass";
  cab.frequency.value = 2500;
  rhythm.gain.value = 0.105;
  drive1.connect(cab).connect(rhythm).connect(left);
  // One echo gives leads some air without a reverb.
  const echo = ctx.createDelay(1),
    feedback = ctx.createGain(),
    wet = ctx.createGain(),
    tone = ctx.createBiquadFilter();
  echo.delayTime.value = step * 3;
  feedback.gain.value = 0.28;
  wet.gain.value = 0.2;
  tone.type = "lowpass";
  tone.frequency.value = 2600;
  echo.connect(tone).connect(feedback).connect(echo);
  tone.connect(wet).connect(right);

  function amp(t, attack, hold, release, level, target) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.setTargetAtTime(level * 0.72, t + attack, 0.09);
    g.gain.setTargetAtTime(0.0001, t + Math.max(attack, hold), release);
    g.connect(target);
    return g;
  }
  function osc(type, hz, t, end, target, cents = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    if (cents) o.detune.value = cents;
    o.connect(target);
    o.start(t);
    o.stop(end);
    return o;
  }
  function filter(type, hz, q, target) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(target);
    return f;
  }
  function burst(t, length, type, hz, q, level, target = drums) {
    const src = ctx.createBufferSource(),
      g = ctx.createGain();
    src.buffer = noise;
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter(type, hz, q, g));
    g.connect(target);
    src.start(t, (t * 7.13) % 0.7, length);
  }
  function drop(t, from, to, length, level, target = drums) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(target);
    osc("sine", from, t, t + length, g).frequency.exponentialRampToValueAtTime(to, t + length * 0.45);
  }

  const play = {
    marimba(n, t, len) {
      const hz = hertz(n),
        g = ctx.createGain();
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      g.connect(centre);
      g.connect(echo);
      osc("sine", hz, t, t + 0.44, g);
      const bar = ctx.createGain();
      bar.gain.setValueAtTime(0.09, t);
      bar.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      bar.connect(centre);
      osc("sine", hz * 3.93, t, t + 0.1, bar);
      if (len > 2) osc("sine", hz * 2, t, t + 0.3, g).detune.value = 4;
    },
    brass(n, t, len) {
      const hz = hertz(n),
        g = amp(t, 0.022, len * step * 0.9, 0.05, 0.058, right),
        f = filter("lowpass", 700, 1.1, g);
      f.frequency.setValueAtTime(600, t);
      f.frequency.linearRampToValueAtTime(2900, t + 0.055);
      f.frequency.setTargetAtTime(1500, t + 0.06, 0.12);
      const end = t + len * step + 0.24;
      osc("sawtooth", hz, t, end, f, -7);
      osc("sawtooth", hz, t, end, f, 7);
      osc("sawtooth", hz / 2, t, end, f);
    },
    glide(n, t, len, previous) {
      const hz = hertz(n),
        g = amp(t, 0.012, len * step * 0.92, 0.055, 0.075, centre),
        f = filter("lowpass", 2700, 2.2, g),
        end = t + len * step + 0.28;
      g.connect(echo);
      for (const [type, cents] of [["square", -5], ["sawtooth", 6]]) {
        const o = osc(type, hz, t, end, f, cents);
        if (previous) {
          o.frequency.setValueAtTime(hertz(previous), t);
          o.frequency.exponentialRampToValueAtTime(hz, t + 0.045);
        }
        if (len > 2) {
          const wobble = ctx.createGain();
          wobble.gain.setValueAtTime(0, t);
          wobble.gain.linearRampToValueAtTime(hz * 0.011, t + 0.28);
          wobble.connect(o.frequency);
          osc("sine", 5.8, t, end, wobble);
        }
      }
    },
    koto(n, t) {
      const g = ctx.createGain(),
        f = filter("lowpass", 5200, 0.6, g);
      f.frequency.setTargetAtTime(700, t, 0.07);
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      g.connect(right);
      g.connect(echo);
      osc("triangle", hertz(n), t, t + 0.5, f);
      osc("sawtooth", hertz(n), t, t + 0.5, f, 4);
    },
    lead(n, t, len, previous, second) {
      const hz = hertz(n),
        g = amp(t, 0.01, len * step * 0.94, 0.05, second ? 0.036 : 0.066, second ? right : centre),
        f = filter("lowpass", 3300, 1.4, g),
        end = t + len * step + 0.26;
      if (!second) g.connect(echo);
      const a = osc("sawtooth", hz, t, end, f, -6),
        b = osc("square", hz, t, end, f, 5);
      if (len > 3)
        for (const o of [a, b]) {
          const wobble = ctx.createGain();
          wobble.gain.setValueAtTime(0, t);
          wobble.gain.linearRampToValueAtTime(hz * 0.009, t + 0.25);
          wobble.connect(o.frequency);
          osc("sine", 6.2, t, end, wobble);
        }
    },
    round(n, t, len) {
      const g = amp(t, 0.008, len * step, 0.045, 0.25, centre),
        f = filter("lowpass", 620, 0.8, g);
      osc("triangle", hertz(n), t, t + len * step + 0.2, f);
      osc("sine", hertz(n), t, t + len * step + 0.2, f);
    },
    slap(n, t, len) {
      const g = amp(t, 0.004, len * step * 0.8, 0.03, 0.17, centre),
        f = filter("lowpass", 1900, 4.5, g);
      f.frequency.setValueAtTime(2300, t);
      f.frequency.exponentialRampToValueAtTime(330, t + 0.12);
      osc("sawtooth", hertz(n), t, t + len * step + 0.16, f);
      osc("sine", hertz(n), t, t + len * step + 0.16, g);
      burst(t, 0.018, "highpass", 2400, 0.7, 0.05, centre);
    },
    pick(n, t, len) {
      const g = amp(t, 0.004, len * step * 0.86, 0.02, 0.15, centre),
        f = filter("lowpass", 900, 1.2, g);
      osc("sawtooth", hertz(n), t, t + len * step + 0.1, f);
      osc("triangle", hertz(n), t, t + len * step + 0.1, g);
    },
    strum(c, t) {
      c.notes.forEach((n, i) => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.038, t + i * 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
        g.connect(left);
        osc("triangle", hertz(60 + c.root + n), t + i * 0.006, t + 0.15, g);
        osc("sawtooth", hertz(60 + c.root + n), t + i * 0.006, t + 0.08, filter("highpass", 900, 0.5, g));
      });
    },
    clav(c, t) {
      const g = ctx.createGain(),
        f = filter("bandpass", 1500, 1.6, g);
      f.frequency.setValueAtTime(2500, t);
      f.frequency.exponentialRampToValueAtTime(850, t + 0.1);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      g.connect(left);
      for (const n of c.notes) osc("square", hertz(53 + ((c.root + n + 7) % 12)), t, t + 0.13, f);
    },
    power(c, t, len) {
      const base = hertz(40 + ((c.root + 8) % 12)),
        g = amp(t, 0.005, len * step * 0.7, 0.02, 0.4, drive1);
      osc("sawtooth", base, t, t + len * step + 0.09, g, -4);
      osc("sawtooth", base * 1.5, t, t + len * step + 0.09, g, 3);
    },
    conga(t, accent) {
      drop(t, accent ? 330 : 246, accent ? 262 : 196, 0.17, 0.13, right);
    },
    clap(t) {
      for (const lag of [0, 0.011, 0.023]) burst(t + lag, lag > 0.02 ? 0.13 : 0.02, "bandpass", 1500, 1.1, 0.2, right);
    },
  };
  const kick = (t, level) => {
    drop(t, 148, 44, 0.24, level);
    burst(t, 0.012, "highpass", 1800, 0.5, level * 0.16);
  };
  const snare = (t, level) => {
    burst(t, 0.15, "bandpass", 1900, 0.6, level);
    drop(t, 235, 168, 0.1, level * 0.6);
  };
  const hat = (t, level, open) => burst(t, open ? 0.13 : 0.035, "highpass", 7600, 0.7, level);
  // Swing delays every other sixteenth.
  const when = (bar, s) => (bar * 16 + s + (s % 2 ? song.swing : 0)) * step;
  const low = (c) => 36 + ((c.root + 8) % 12) - 8;

  let last = 0;
  for (let bar = 0; bar < names.length; bar++) {
    const c = chord(names[bar]);
    const fill = bar === 7 || bar === 15;
    if (drive) {
      // The last-lap layer: double-time hats, claps and a climbing arpeggio.
      const arp = [...c.notes, 12];
      for (let s = 0; s < 16; s++) {
        hat(when(bar, s), s % 4 === 2 ? 0.085 : 0.045, s % 4 === 2);
        if (s % 4 === 0) drop(when(bar, s), 130, 48, 0.14, 0.13);
        if (s % 8 === 4) play.clap(when(bar, s));
        const g = ctx.createGain(),
          t = when(bar, s);
        g.gain.setValueAtTime(0.034, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        g.connect(s % 2 ? left : right);
        osc("square", hertz(72 + (c.root % 12) + arp[s % arp.length]), t, t + 0.11, filter("lowpass", 3200, 0.7, g));
      }
    } else {
      for (const { step: s, length, token } of phrase(song.call[bar])) {
        const n = pitch(token);
        play[voices.call](n, when(bar, s), length, last);
        last = n;
      }
      for (const { step: s, length, token } of phrase(song.answer[bar]))
        play[voices.answer](pitch(token), when(bar, s), length, 0, true);
      for (const { step: s, length, token } of phrase(song.bass)) {
        const degree = { 1: 0, 3: c.third, 5: 7, 7: c.seventh === 10 ? 10 : 7, 8: 12 }[token];
        play[voices.bass](low(c) + degree, when(bar, s), length);
      }
      for (const { step: s, length } of phrase(song.comp)) play[voices.comp](c, when(bar, s), length);
      for (const { step: s } of phrase(song.kick)) kick(when(bar, s), 0.34);
      if (fill) for (let s = 8; s < 16; s++) drop(when(bar, s), 260 - s * 9, 120 - s * 4, 0.16, 0.13 + (s - 8) * 0.012);
      for (const { step: s } of phrase(song.snare)) if (!fill || s < 8) snare(when(bar, s), 0.17);
      if (fill) for (const s of [12, 14, 15]) snare(when(bar, s), 0.15);
      for (const { step: s, token } of phrase(song.hat)) hat(when(bar, s), token === "o" ? 0.075 : 0.045, token === "o");
      for (const { step: s } of phrase(song.clave)) play[voices.clave](when(bar, s), s % 8 === 0);
      if (bar % 8 === 0) burst(when(bar, 0), 0.9, "highpass", 5200, 0.4, 0.12);
    }
    yield;
  }
}

/** Fold the ringing tail into the start, then set a safe, even level. */
export function seal(buffer, length, level) {
  let peak = 0,
    sum = 0;
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c),
      loop = data.slice(0, length);
    for (let i = length; i < data.length; i++) loop[i - length] += data[i];
    for (let i = 0; i < length; i++) {
      peak = Math.max(peak, Math.abs(loop[i]));
      sum += loop[i] * loop[i];
    }
    channels.push(loop);
  }
  const rms = Math.sqrt(sum / (length * channels.length)),
    gain = rms > 1e-6 ? Math.min(level / rms, 2.4) : 1;
  // Round off stray drum peaks instead of turning the whole tune down.
  for (const loop of channels)
    for (let i = 0; i < length; i++) {
      const v = loop[i] * gain,
        a = Math.abs(v);
      loop[i] = a < 0.5 ? v : Math.sign(v) * (0.5 + 0.35 * Math.tanh((a - 0.5) / 0.35));
    }
  return { channels, peak: peak * gain };
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
const finished = new Map();
/** Resolves to { main, drive, seconds }, or null where offline audio is missing. */
export function render(index) {
  const Offline = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (!Offline) return Promise.resolve(null);
  if (finished.has(index)) return finished.get(index);
  const song = SONGS[index];
  async function stem(drive) {
    const seconds = (songs[index].bars * 240) / song.bpm,
      length = Math.round(seconds * RATE);
    const ctx = new Offline(2, length + Math.round(1.4 * RATE), RATE);
    // Writing a bar takes a couple of milliseconds. Let frames run in between.
    for (const _ of score(ctx, ctx.destination, song, drive)) await pause();
    const { channels } = seal(await ctx.startRendering(), length, drive ? 0.06 : 0.15);
    const loop = ctx.createBuffer(2, length, RATE);
    channels.forEach((data, c) => loop.copyToChannel(data, c));
    return loop;
  }
  const work = (async () => {
    const main = await stem(false),
      drive = await stem(true);
    return { main, drive, seconds: main.duration };
  })().catch(() => {
    finished.delete(index);
    return null;
  });
  finished.set(index, work);
  // A loop pair is about 14 MB decoded. Keep the current course and one more.
  if (finished.size > 2) finished.delete(finished.keys().next().value);
  return work;
}
