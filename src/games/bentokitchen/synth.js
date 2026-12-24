// Every instrument and effect is synthesized once into a short mono sample.
// Each one starts and ends at zero, carries no DC and peaks below full scale,
// so voices can start at any moment without a click.
export const RATE = 32000;
const TAU = Math.PI * 2;

// A private generator. Audio never touches the lockstep seed or Math.random.
function noise(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}
export const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function finish(data, peak, loop) {
  const n = data.length;
  // One pole at 20 Hz removes DC and rumble without thinning the bass.
  const k = Math.exp((-TAU * 20) / RATE);
  let last = 0,
    out = 0;
  for (let i = 0; i < n; i++) {
    const x = data[i];
    out = k * (out + x - last);
    last = x;
    data[i] = out;
  }
  if (!loop) {
    const attack = 40,
      release = Math.min(n >> 2, 480);
    for (let i = 0; i < attack; i++) data[i] *= i / attack;
    for (let i = 0; i < release; i++) data[n - 1 - i] *= i / release;
  }
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(data[i]));
  if (max) for (let i = 0; i < n; i++) data[i] *= peak / max;
  return data;
}
function render(seconds, sample, peak = 0.9) {
  const data = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < data.length; i++) data[i] = sample(i / RATE, i);
  return finish(data, peak);
}
// Struck bars, bells and ceramics are a few decaying partials.
function struck(seconds, f, partials, knock = 0, seed = 7) {
  const r = noise(seed);
  return render(seconds, (t) => {
    let v = knock ? knock * r() * Math.exp(-t * 420) : 0;
    for (let i = 0; i < partials.length; i++) {
      const [ratio, level, decay] = partials[i];
      v += level * Math.sin(TAU * f * ratio * t) * Math.exp(-t * decay);
    }
    return v;
  });
}
// State-variable band-pass with a moving center, for whooshes and steam.
function band(seconds, center, q, envelope, seed) {
  const r = noise(seed);
  let low = 0,
    mid = 0;
  return render(seconds, (t) => {
    const f = 2 * Math.sin((Math.PI * Math.min(center(t), RATE / 7)) / RATE);
    low += f * mid;
    mid += f * (r() - low - q * mid);
    return mid * envelope(t);
  });
}
// The end of a loop crossfades into its own beginning.
function loop(seconds, sample, peak) {
  const n = Math.round(seconds * RATE),
    fade = Math.round(0.12 * RATE);
  const raw = new Float32Array(n + fade);
  for (let i = 0; i < raw.length; i++) raw[i] = sample(i / RATE, i);
  finish(raw, 1, true);
  const data = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const u = i / fade;
    data[i] = raw[i] * Math.sqrt(u) + raw[n + i] * Math.sqrt(1 - u);
  }
  let max = 0;
  for (const v of data) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < n; i++) data[i] *= peak / max;
  return data;
}
// A plucked string with a skin body, bright enough to read as a shamisen. The
// loop filter adds 0.44 of a sample, so report the pitch it really sounds.
const STRING = 73;
const stringNote = 69 + 12 * Math.log2(RATE / (STRING + 0.44) / 440);
function pluck(seconds) {
  const period = STRING,
    line = new Float32Array(period),
    r = noise(97);
  let last = 0;
  for (let i = 0; i < period; i++) {
    last = 0.36 * last + 0.64 * r();
    line[i] = last;
  }
  // Remove the mean, or the string would ring around an offset.
  const mean = line.reduce((a, b) => a + b, 0) / period;
  for (let i = 0; i < period; i++) line[i] -= mean;
  const at = Math.round(period * 0.19);
  let j = 0;
  return render(seconds, (t) => {
    const next = (j + 1) % period,
      v = line[j] - 0.55 * line[(j + at) % period];
    line[j] = 0.9945 * (0.56 * line[j] + 0.44 * line[next]);
    j = next;
    return v * Math.exp(-t * 2.4) + 0.32 * Math.sin(TAU * 205 * t) * Math.exp(-t * 48);
  });
}
function sweep(seconds, from, to, decay, harmonic = 0) {
  let phase = 0;
  return render(seconds, (t) => {
    phase += (TAU * from * (to / from) ** Math.min(1, t / seconds)) / RATE;
    return (Math.sin(phase) + harmonic * Math.sin(2 * phase)) * Math.exp(-t * decay);
  });
}

// Musical instruments carry the MIDI note they were rendered at.
const instruments = {
  marimba: [72, () => struck(0.85, hertz(72), [[1, 1, 5.2], [3.93, 0.27, 17], [9.4, 0.07, 48]], 0.1)],
  shamisen: [stringNote, () => pluck(0.72)],
  bass: [
    40,
    () => struck(0.8, hertz(40), [[1, 1, 4.1], [2, 0.52, 6.5], [3, 0.2, 10], [4, 0.09, 15]], 0.05, 11),
  ],
  flute: [
    81,
    () => {
      const r = noise(41);
      let phase = 0,
        air = 0;
      return render(0.5, (t) => {
        const vibrato = 1 + 0.0052 * Math.sin(TAU * 5.4 * t) * Math.min(1, t * 6);
        phase += (TAU * hertz(81) * vibrato) / RATE;
        air += 0.3 * (r() - air);
        const env = Math.min(1, t / 0.035) * Math.min(1, (0.5 - t) / 0.15) * (1 - 0.35 * t);
        return env * (Math.sin(phase) + 0.2 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase) + 0.08 * air);
      });
    },
  ],
  bell: [84, () => struck(1, hertz(84), [[1, 1, 4.2], [2.756, 0.36, 8], [5.404, 0.12, 17]], 0.03)],
};
const percussion = {
  taiko: () => {
    const r = noise(5);
    let phase = 0,
      skin = 0;
    return render(0.52, (t) => {
      phase += (TAU * (66 + 74 * Math.exp(-t * 26))) / RATE;
      skin += 0.24 * (r() - skin);
      return Math.sin(phase) * Math.exp(-t * 8.5) + 0.42 * skin * Math.exp(-t * 85);
    });
  },
  rim: () => struck(0.09, 1180, [[1, 1, 58], [1.62, 0.6, 76], [2.9, 0.2, 110]], 0.25, 21),
  shaker: () => band(0.075, () => 4300, 0.9, (t) => Math.min(1, t / 0.012) * Math.exp(-t * 62), 31),
  rail: () => band(0.085, (t) => 2300 - 9000 * t, 1.1, (t) => Math.exp(-t * 46), 33),
  kane: () => struck(0.24, 2350, [[1, 0.8, 24], [1.51, 0.7, 30], [2.3, 0.35, 44]], 0.06, 37),
};
const effects = {
  chop: () => {
    const r = noise(51);
    return render(0.12, (t) => {
      const thud = Math.sin(TAU * (118 * t + 1.6 * (1 - Math.exp(-t * 70)))) * Math.exp(-t * 42);
      return thud + 0.62 * r() * Math.exp(-t * 210) + 0.3 * Math.sin(TAU * 1240 * t) * Math.exp(-t * 120);
    });
  },
  sear: () => {
    const r = noise(57);
    return render(0.3, (t) => (r() - 0.5 * r()) * Math.exp(-t * 15) * (0.35 + 0.65 * Math.abs(r())));
  },
  bubble: () => sweep(0.11, 240, 620, 19),
  plate: () => struck(0.34, 1870, [[1, 0.7, 15], [1.47, 0.55, 19], [2.21, 0.4, 27], [3.18, 0.2, 38]], 0.2, 61),
  pick: () => sweep(0.1, 330, 760, 24, 0.12),
  drop: () => sweep(0.11, 620, 300, 24, 0.12),
  whoosh: () => band(0.32, (t) => 430 + 1900 * Math.sin(Math.PI * Math.min(1, t / 0.32)), 0.62, (t) => Math.sin((Math.PI * t) / 0.32) ** 2, 71),
  catch: () => {
    const cork = noise(73);
    let phase = 0;
    return render(0.14, (t) => {
      phase += (TAU * (270 + 720 * Math.min(1, t / 0.05))) / RATE;
      return Math.sin(phase) * Math.exp(-t * 27) + 0.3 * cork() * Math.exp(-t * 260);
    });
  },
  dash: () => {
    const r = noise(79);
    let phase = 0,
      air = 0;
    return render(0.3, (t) => {
      phase += (TAU * (130 + 560 * t)) / RATE;
      air += (0.14 + t) * (r() - air);
      return 0.62 * Math.sin(phase) * Math.exp(-t * 13) + 0.75 * air * Math.exp(-t * 9);
    });
  },
  tick: () => struck(0.06, 1960, [[1, 1, 85], [2.41, 0.35, 120]], 0.12, 83),
  miss: () =>
    render(0.2, (t) => {
      const u = t % 0.1;
      return (Math.sin(TAU * (t < 0.1 ? 208 : 174) * u) + 0.22 * Math.sin(TAU * 520 * u)) * Math.min(1, u / 0.006) * Math.exp(-u * 34) * Math.min(1, (0.1 - u) / 0.012);
    }),
  expire: () => {
    let phase = 0;
    return render(0.62, (t) => {
      const second = t > 0.24,
        u = second ? t - 0.24 : t,
        size = second ? 0.38 : 0.22;
      if (u > size) return 0;
      phase += (TAU * (second ? 196 - 74 * u : 247)) / RATE;
      let v = 0;
      for (let k = 1; k < 8; k += 2) v += Math.sin(k * phase) / (k * k * 0.7);
      return v * Math.min(1, u / 0.012) * Math.min(1, (size - u) / 0.05);
    });
  },
  // The garden and the till.
  splash: () => {
    const r = noise(107);
    const drops = Array.from({ length: 9 }, (_, i) => ({ at: 0.03 + i * 0.052 + 0.02 * r(), f: 620 + 480 * Math.abs(r()) }));
    let low = 0;
    return render(0.62, (t) => {
      low += 0.34 * (r() - low);
      let v = 0.8 * (r() * 0.35 + low) * Math.min(1, t / 0.03) * Math.exp(-t * 9);
      for (const d of drops) {
        const u = t - d.at;
        if (u > 0 && u < 0.09) v += 0.5 * Math.sin(TAU * d.f * (1 + 5 * u) * u) * Math.exp(-u * 46);
      }
      return v;
    });
  },
  soil: () => band(0.2, (t) => 620 - 1500 * t, 0.8, (t) => Math.min(1, t / 0.01) * Math.exp(-t * 26), 109),
  coin: () => {
    const hits = [0, 0.062, 0.118, 0.19];
    return render(0.6, (t) => {
      let v = 0;
      for (let i = 0; i < hits.length; i++) {
        const u = t - hits[i];
        if (u < 0) continue;
        const f = [2217, 2637, 2489, 2960][i];
        v += (Math.sin(TAU * f * u) + 0.5 * Math.sin(TAU * f * 1.503 * u) + 0.2 * Math.sin(TAU * f * 2.76 * u)) * Math.exp(-u * 19) * (1 - i * 0.14);
      }
      return v;
    });
  },
  page: () => band(0.24, (t) => 1500 + 3600 * t, 0.7, (t) => Math.sin((Math.PI * t) / 0.24) ** 1.4, 113),
  puff: () => band(0.4, (t) => 2600 - 2200 * t, 0.9, (t) => Math.min(1, t / 0.05) * Math.exp(-t * 9), 127),
  shimmer: () => band(0.95, (t) => 900 + 3500 * t, 0.34, (t) => Math.min(1, t / 0.4) * Math.min(1, (0.95 - t) / 0.3), 89),
};
const loops = {
  sizzle: () => {
    const r = noise(101);
    let air = 0,
      crackle = 0;
    return loop(
      1.6,
      () => {
        const v = r();
        air += 0.5 * (v - air);
        if (r() > 0.9972) crackle = 1.6 * r();
        crackle *= 0.965;
        return 0.6 * (v - air) + crackle * r();
      },
      0.7,
    );
  },
  simmer: () => {
    const r = noise(103);
    const pops = Array.from({ length: 26 }, (_, i) => ({ at: (i * 0.0683 + 0.02 * (r() + 1)) % 1.7, f: 260 + 190 * (r() + 1) }));
    let air = 0;
    return loop(
      1.6,
      (t) => {
        air += 0.06 * (r() - air);
        let v = 0.3 * air;
        for (const p of pops) {
          const u = t - p.at;
          if (u > 0 && u < 0.07) v += Math.sin(TAU * p.f * (1 + 4 * u) * u) * Math.sin((Math.PI * u) / 0.07);
        }
        return v;
      },
      0.7,
    );
  },
};

let bank;
/** Name to { data, midi, loop }. About 60 ms of work, shared by every game. */
export function samples() {
  if (bank) return bank;
  bank = {};
  for (const [name, [midi, make]] of Object.entries(instruments)) bank[name] = { data: make(), midi, loop: false };
  for (const [name, make] of Object.entries({ ...percussion, ...effects })) bank[name] = { data: make(), midi: 0, loop: false };
  for (const [name, make] of Object.entries(loops)) bank[name] = { data: make(), midi: 0, loop: true };
  return bank;
}
