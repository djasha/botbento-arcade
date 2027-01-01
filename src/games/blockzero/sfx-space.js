// The acoustics and air of each Block Zero map, computed on the device: nothing to download.
const TAU = Math.PI * 2, RATE = 24000, LOOP = 12;

// time: seconds to -60 dB. taps: [ms, level, brightness Hz] single echoes off big faces. modes: [Hz, level, decay s] ringing metal.
// diffuse: level of the wash between echoes. from/to: brightness of the wash as it starts and as it dies.
export const ENVIRONMENTS = {
  testsite: { bed: "desert",   // dry canyon: almost no wash, a hard slap from the far wall, then a fainter one
    outdoors: { wet: 2.2, time: 1.1, diffuse: .10, pre: 28, from: 3800, to: 500, taps: [[128, .9, 3400], [214, .5, 2200], [347, .3, 1300], [520, .14, 800]] },
    indoors: { wet: 6, time: .42, diffuse: .8, pre: 3, from: 9000, to: 1800, taps: [[5, .9, 9000], [9, .8, 8000], [14, .7, 7000], [21, .55, 6000], [31, .4, 5000]] } },
  depot: { bed: "yard",   // steel boxes: flutter between container walls and a metallic ring
    outdoors: { wet: 2.6, time: 1.7, diffuse: .32, pre: 16, from: 5200, to: 900, taps: [[42, .7, 5200], [84, .55, 4600], [126, .42, 4000], [168, .3, 3400], [290, .32, 1800]], modes: [[187, .10, .5], [311, .09, .45], [523, .07, .36], [874, .05, .26]] },
    indoors: { wet: 3.6, time: 2.3, diffuse: .75, pre: 11, from: 6200, to: 900, taps: [[23, .7, 6500], [39, .6, 5600], [57, .5, 5000], [88, .4, 3800]], modes: [[143, .09, .9], [262, .08, .8], [437, .06, .6], [961, .04, .35]] } },
  skydeck: { bed: "skyline",   // open sky: silence, then crisp separate answers from the towers across the street
    outdoors: { wet: 2.1, time: 1.4, diffuse: .05, pre: 60, from: 5200, to: 800, taps: [[236, .8, 5000], [318, .45, 4200], [471, .5, 3300], [688, .24, 2300], [930, .12, 1500]] },
    indoors: { wet: 5.5, time: .6, diffuse: .7, pre: 4, from: 11000, to: 3200, taps: [[6, .9, 11000], [12, .7, 10000], [19, .6, 9000], [34, .4, 7000]] } },
  spiredistrict: { bed: "city",   // glass and stone faces a street apart, then lobbies with hard floors
    outdoors: { wet: 2.45, time: 1.55, diffuse: .3, pre: 16, from: 5800, to: 820, taps: [[51, .83, 5400], [109, .62, 4100], [176, .49, 3200], [238, .31, 2100]] },
    indoors: { wet: 4.1, time: .9, diffuse: .71, pre: 5, from: 8800, to: 1400, taps: [[12, .9, 8200], [23, .75, 6400], [47, .56, 5200], [96, .32, 3700]] } },
  canyonoutpost: { bed: "canyon",   // a kilometre of rock: a late slap that rolls down the valley, and prefab huts that hardly ring
    outdoors: { wet: 2.35, time: 1.95, diffuse: .13, pre: 44, from: 3300, to: 420, taps: [[172, .92, 3000], [301, .6, 2100], [476, .42, 1500], [742, .26, 950], [1090, .13, 620]] },
    indoors: { wet: 5.2, time: .38, diffuse: .78, pre: 3, from: 7600, to: 1500, taps: [[6, .9, 7800], [11, .75, 6600], [18, .6, 5400], [29, .42, 4000]] } },
  coastalmeridian: { bed: "coast",   // open water on one side swallows sound, the container stacks on the other throw it back
    outdoors: { wet: 2.2, time: 1.62, diffuse: .2, pre: 24, from: 4600, to: 700, taps: [[63, .6, 5000], [131, .46, 4000], [268, .4, 2600], [512, .2, 1400]], modes: [[203, .06, .45], [338, .05, .38]] },
    indoors: { wet: 3.7, time: 1.75, diffuse: .72, pre: 9, from: 6800, to: 1000, taps: [[19, .75, 7000], [36, .6, 5900], [61, .48, 4800], [104, .34, 3500]], modes: [[158, .06, .7], [291, .05, .55]] } },
  neonquay: { bed: "quay", rain: true,   // freight walls slap first, the harbour answers later
    outdoors: { wet: 2.6, time: 1.66, diffuse: .19, pre: 16, from: 5200, to: 900, taps: [[39, .72, 6300], [93, .51, 5100], [202, .4, 3600], [349, .19, 2000]], modes: [[187, .10, .5], [311, .09, .45], [523, .07, .36], [874, .05, .26]] },
    indoors: { wet: 3.1, time: .98, diffuse: .71, pre: 9, from: 8800, to: 1400, taps: [[17, .81, 6500], [44, .65, 5300], [72, .39, 3900], [121, .3, 2100]] } },
  chromehelix: { bed: "atrium", rain: true,   // exposed bridges, and a glass atrium with a long bright tail
    outdoors: { wet: 2.1, time: 1.44, diffuse: .11, pre: 38, from: 5200, to: 800, taps: [[108, .6, 6100], [204, .55, 4700], [385, .37, 3100]] },
    indoors: { wet: 3.6, time: 2.36, diffuse: .75, pre: 11, from: 8900, to: 1400, taps: [[32, .82, 9400], [61, .68, 7400], [99, .51, 6100], [174, .28, 4600]], modes: [[143, .09, .9], [262, .08, .8], [437, .06, .6], [961, .04, .35]] } },
  neorebirth: { bed: "harbour", rain: true,   // wet concrete and steel hulls round a basin: bright early slaps, then a dark echo off the far breakwater
    outdoors: { wet: 2.5, time: 2.05, diffuse: .27, pre: 21, from: 6400, to: 620, taps: [[47, .7, 6800], [98, .55, 5600], [187, .46, 4100], [366, .33, 2200], [684, .17, 1100]], modes: [[118, .07, .7], [236, .05, .5]] },
    indoors: { wet: 3.4, time: 1.88, diffuse: .74, pre: 8, from: 8200, to: 1250, taps: [[15, .84, 8600], [34, .69, 7100], [68, .5, 5600], [127, .3, 3900]], modes: [[171, .06, .7], [349, .05, .5]] } },
  froststation: { bed: "ice",   // snow eats the wash and the top end, so what is left is the ridge and the wind; indoors is bare steel
    outdoors: { wet: 2, time: 1.28, diffuse: .06, pre: 52, from: 2600, to: 380, taps: [[207, .7, 2300], [389, .46, 1700], [655, .27, 1100], [968, .12, 700]] },
    indoors: { wet: 3.8, time: 2.12, diffuse: .73, pre: 10, from: 7400, to: 1100, taps: [[21, .76, 7800], [41, .62, 6500], [69, .5, 5400], [112, .36, 4100]], modes: [[131, .1, .95], [277, .08, .8], [463, .06, .55], [1012, .04, .3]] } },
  citadelruins: { bed: "courtyard",   // cut stone on four sides: dense, even reflections that flutter, and vaults that hang on
    outdoors: { wet: 2.7, time: 1.82, diffuse: .36, pre: 13, from: 6000, to: 1050, taps: [[34, .82, 6400], [58, .7, 5700], [87, .6, 5000], [121, .5, 4300], [174, .38, 3400], [242, .25, 2400]] },
    indoors: { wet: 3.5, time: 2.62, diffuse: .82, pre: 14, from: 5600, to: 950, taps: [[18, .8, 6200], [37, .7, 5400], [63, .58, 4600], [101, .42, 3600]] } },
  verdantnexus: { bed: "nexus", rain: true,   // neon glass canyons opening onto pine ridges and a wide harbour: crisp tower slaps, soft forest decay
    outdoors: { wet: 2.4, time: 2.18, diffuse: .22, pre: 26, from: 5900, to: 680, taps: [[64, .74, 5800], [142, .52, 4300], [278, .38, 2800], [496, .24, 1500], [820, .12, 840]], modes: [[124, .05, .6]] },
    indoors: { wet: 3.9, time: 1.56, diffuse: .74, pre: 7, from: 8600, to: 1350, taps: [[14, .86, 8400], [31, .7, 6900], [59, .52, 5300], [108, .31, 3600]] } },
};
// The first slaps off walls close by, heard when you fire in cover: [s, level, brightness Hz, side].
export const EARLY = [[.0117, .46, 2900, -.55], [.0233, .34, 1800, .55], [.0391, .2, 1050, -.2]];

/**
 * A short tapped delay into `out`, built once and fed by sends. It has no feedback, so a burst cannot build up in it.
 * Returns null on a device without delay lines.
 */
export function reflections(ctx, out, taps = EARLY) {
  if (!ctx.createDelay) return null;
  const input = ctx.createGain(), nodes = [input];
  for (const [at, level, hz, side] of taps) {
    const delay = ctx.createDelay(.1), low = ctx.createBiquadFilter(), gain = ctx.createGain();
    delay.delayTime.value = at; low.type = "lowpass"; low.frequency.value = hz; low.Q.value = .3; gain.gain.value = level;
    input.connect(delay); delay.connect(low); low.connect(gain); nodes.push(delay, low, gain);
    if (ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = side; gain.connect(pan); pan.connect(out); nodes.push(pan); }
    else gain.connect(out);
  }
  return { input, nodes };
}

const smooth = hz => rate => 1 - Math.exp(-TAU * hz / rate);

/** A stereo impulse response at the context's own rate, as a ConvolverNode needs. */
export function impulse(ctx, { time, diffuse, pre, from, to, taps, modes = [] }, random = Math.random) {
  const rate = ctx.sampleRate || 48000, longest = Math.max(time * 1.05, taps.at(-1)[0] / 1000 + .12), length = Math.ceil(longest * rate), buffer = ctx.createBuffer(2, length, rate);
  for (let side = 0; side < 2; side++) {
    const a = buffer.getChannelData(side), start = Math.floor(pre / 1000 * rate), fall = Math.exp(-6.91 / (time * rate)), kf = smooth(from)(rate), kt = smooth(to)(rate);
    let level = diffuse, low = 0;
    for (let i = start; i < length; i++) { const u = (i - start) / (length - start); low += (kf + (kt - kf) * u) * (random() * 2 - 1 - low); a[i] += low * level * Math.min(1, (i - start) / (rate * .012)); level *= fall; }
    for (const [ms, gain, hz] of taps) {   // each face scatters over a few milliseconds and reaches the ears apart
      const at = Math.floor((ms + (side ? .9 : 0) * (1 + ms * .004)) / 1000 * rate), n = Math.floor((.003 + ms * .00005) * rate), k = smooth(hz)(rate); let l = 0;
      for (let i = 0; i < n && at + i < length; i++) { l += k * ((i ? (random() * 2 - 1) * .5 : 3) - l); a[at + i] += l * gain * (1 - i / n) ** 2; }
    }
    for (const [hz, gain, decay] of modes) { const w = TAU * hz * (side ? 1.004 : 1) / rate; for (let i = start; i < length; i++) a[i] += Math.sin(w * (i - start)) * gain * .12 * Math.exp(-(i - start) / (decay * rate)); }
    const end = Math.floor(rate * .03); for (let i = 0; i < end; i++) a[length - 1 - i] *= i / end;
  }
  return buffer;
}

// What the air of each place is made of. wind: [level, resonance Hz, wander Hz, faster wander Hz, damping]. whistle: the same for a
// second, narrow gust. body, hiss and rumble are noise bands; surf breaks twice a loop; hum: [Hz, level]; hits: [s, Hz, level, decay s].
const AIR = {
  desert: { wind: [.15, 260, 90, 0, .9], body: .48, hiss: .022 },
  canyon: { wind: [.19, 205, 75, 38, .72], body: .56, hiss: .014, rumble: 1.5 },
  yard: { rumble: 6.4, still: .35, hum: [[50, .05], [100, .032], [150, .012]], hits: [[2.3, 412, .5], [5.9, 287, .35], [9.4, 633, .3]] },
  skyline: { wind: [.16, 620, 260, 120, .55], body: .5, hiss: .035, rumble: 2.6 },
  city: { wind: [.07, 480, 160, 90, .7], body: .26, hiss: .018, rumble: 6.8, still: .2, hum: [[60, .02], [120, .014]] },
  coast: { wind: [.07, 340, 120, 60, .8], body: .2, hiss: .02, rumble: 3, surf: .5, hits: [[3.7, 355, .22], [8.8, 266, .18]] },
  quay: { rumble: 5, still: .24, surf: .14, hum: [[50, .034], [100, .036], [200, .016], [400, .006]], hits: [[4.6, 523, .24], [10.1, 392, .2]] },
  atrium: { wind: [.1, 760, 210, 110, .5], body: .24, hiss: .03, rumble: 2.8, hum: [[60, .016], [180, .012], [360, .006]] },
  harbour: { rumble: 4, still: .16, surf: .34, wind: [.045, 390, 130, 50, .7], hum: [[55, .042], [110, .034], [165, .014], [440, .006]], hits: [[1.9, 1180, .1, .07], [5.2, 247, .26], [7.4, 1460, .08, .06], [10.6, 980, .1, .07]] },
  ice: { wind: [.2, 540, 230, 130, .42], whistle: [.05, 1480, 420, 190, .09], body: .42, hiss: .06, rumble: 2.2 },
  courtyard: { wind: [.1, 310, 110, 55, .6], body: .34, hiss: .026, rumble: 1.2, hits: [[2.8, 2140, .07, .05], [6.7, 1890, .06, .05], [9.9, 196, .16, .5]] },
  nexus: { wind: [.09, 430, 150, 72, .66], body: .28, hiss: .024, rumble: 4.2, surf: .18, hum: [[58, .026], [116, .018], [232, .008]], hits: [[3.4, 880, .08, .08], [8.2, 312, .18, .22]] },
  // Night rain on a wet street: an even patter, the gutters under it, and drops striking close by.
  rain: { body: .2, hiss: .11, still: .06, rumble: 1.1, hits: Array.from({ length: 46 }, (_, i) => [(i * .2607 + (i * i % 7) * .019) % 11.9, 1500 + (i * 617) % 2100, .3 + (i % 4) * .12, .018 + (i % 3) * .008]) },
};

/** A quiet, seamless stereo loop of the air in one place. Its level is the same everywhere. */
export function bed(ctx, kind, random = Math.random) {
  const n = LOOP * RATE, over = RATE, buffer = ctx.createBuffer(2, n, RATE), wave = (i, turns, phase = 0) => Math.sin(TAU * (i * turns / n) + phase);
  const { wind, whistle, body = 0, still = 0, hiss = 0, rumble = 0, surf = 0, hum = [], hits = [] } = AIR[kind] ?? AIR.desert;
  for (let side = 0; side < 2; side++) {
    const raw = new Float32Array(n + over), ph = side * 1.7;
    const band = wind && { level: wind[0], damp: wind[4], k: 0, lo: 0, bd: 0 }, thin = whistle && { level: whistle[0], damp: whistle[4], k: 0, lo: 0, bd: 0 };
    let a = 0, b = 0, c = 0, d = 0, gust = 0, shift = 0, swell = 0, squeal = 0;
    for (let i = 0; i < raw.length; i++) {
      if (!(i & 31)) {   // everything that drifts, drifts slowly
        gust = .55 + .28 * wave(i, 2, ph) + .17 * wave(i, 5, 1 + ph * .6); shift = 1 + .5 * wave(i, 3, ph);
        if (surf) swell = .25 + Math.max(0, wave(i, 1, ph * .3)) ** 3 + .7 * Math.max(0, wave(i, 1, 2.6 + ph * .3)) ** 4;
        if (band) band.k = 2 * Math.sin(Math.PI * (wind[1] + wind[2] * wave(i, 1, ph) + wind[3] * wave(i, 3, ph)) / RATE);
        if (thin) { thin.k = 2 * Math.sin(Math.PI * (whistle[1] + whistle[2] * wave(i, 2, ph) + whistle[3] * wave(i, 5, ph)) / RATE); squeal = Math.max(0, wave(i, 2, .8 + ph)) ** 2; }
      }
      const w = random() * 2 - 1; let v = 0;
      a += .011 * (w - a); b += .06 * (w - b); c += .3 * (w - c); d += .0035 * (w - d);
      if (band) { const h = w - band.lo - band.damp * band.bd; band.lo += band.k * band.bd; band.bd += band.k * h; v += band.level * band.bd * gust; }
      if (thin) { thin.lo += thin.k * thin.bd; thin.bd += thin.k * (w - thin.lo - thin.damp * thin.bd); v += thin.level * thin.bd * squeal; }
      raw[i] = v + (body * gust + still) * (b - a) + rumble * d + hiss * (w - c) * gust + surf * swell * (.7 * (b - a) + .3 * (c - b));
      for (const [hz, level] of hum) raw[i] += level * wave(i, hz * LOOP, hz === 50 ? 0 : ph) * (hz > 120 ? shift : 1);
    }
    for (const [at, hz, gain, decay = .28] of hits) for (let i = 0, s = Math.floor(at * RATE); i < RATE * 1.4 && s + i < n; i++) raw[s + i] += gain * .05 * Math.min(1, i / 300) * Math.exp(-i / (RATE * decay)) * (Math.sin(TAU * hz * i / RATE) + .5 * Math.sin(TAU * hz * 2.76 * i / RATE)) * (side ? .5 : 1);
    const out = buffer.getChannelData(side); let sum = 0;
    for (let i = 0; i < n; i++) { const u = i / over; out[i] = u < 1 ? raw[i] * Math.sin(u * Math.PI / 2) + raw[n + i] * Math.cos(u * Math.PI / 2) : raw[i]; sum += out[i] ** 2; }
    const gain = .014 / Math.sqrt(sum / n); for (let i = 0; i < n; i++) out[i] *= gain;   // about -37 dBFS: felt more than heard
  }
  return buffer;
}
