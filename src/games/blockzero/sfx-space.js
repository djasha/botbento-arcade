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
  spiredistrict: { bed: "skyline",
    outdoors: { wet: 2.45, time: 1.55, diffuse: .3, pre: 16, from: 5800, to: 820, taps: [[51,.83,5400],[109,.62,4100],[176,.49,3200],[238,.31,2100]] },
    indoors: { wet: 4.1, time: .9, diffuse: .71, pre: 5, from: 8800, to: 1400, taps: [[12,.9,8200],[23,.75,6400],[47,.56,5200],[96,.32,3700]] } },
  skydeck: { bed: "skyline",   // open sky: silence, then crisp separate answers from the towers across the street
    outdoors: { wet: 2.1, time: 1.4, diffuse: .05, pre: 60, from: 5200, to: 800, taps: [[236, .8, 5000], [318, .45, 4200], [471, .5, 3300], [688, .24, 2300], [930, .12, 1500]] },
    indoors: { wet: 5.5, time: .6, diffuse: .7, pre: 4, from: 11000, to: 3200, taps: [[6, .9, 11000], [12, .7, 10000], [19, .6, 9000], [34, .4, 7000]] } },
};
// Reuse the dry mountain reflections and the open metallic dockyard space.
ENVIRONMENTS.canyonoutpost = ENVIRONMENTS.testsite;
ENVIRONMENTS.coastalmeridian = { ...ENVIRONMENTS.depot, indoors: ENVIRONMENTS.spiredistrict.indoors };
// Quay freight walls return a short slap before the wider harbour echo.
// The glass atrium has a longer, brighter tail than its exposed bridges.
ENVIRONMENTS.neonquay = { bed: "yard",
  outdoors: { ...ENVIRONMENTS.depot.outdoors, diffuse: .19, taps: [[39,.72,6300],[93,.51,5100],[202,.4,3600],[349,.19,2000]] },
  indoors: { ...ENVIRONMENTS.spiredistrict.indoors, wet: 3.1, pre: 9, taps: [[17,.81,6500],[44,.65,5300],[72,.39,3900],[121,.3,2100]] } };
ENVIRONMENTS.chromehelix = { bed: "skyline",
  outdoors: { ...ENVIRONMENTS.skydeck.outdoors, pre: 38, diffuse: .11, taps: [[108,.6,6100],[204,.55,4700],[385,.37,3100]] },
  indoors: { ...ENVIRONMENTS.depot.indoors, from: 8900, to: 1400, pre: 11, taps: [[32,.82,9400],[61,.68,7400],[99,.51,6100],[174,.28,4600]] } };
ENVIRONMENTS.neorebirth = { ...ENVIRONMENTS.neonquay, indoors: ENVIRONMENTS.chromehelix.indoors };
ENVIRONMENTS.froststation = { ...ENVIRONMENTS.skydeck, indoors: ENVIRONMENTS.depot.indoors };
ENVIRONMENTS.citadelruins = { ...ENVIRONMENTS.testsite, indoors: ENVIRONMENTS.spiredistrict.indoors };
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

/** A quiet, seamless stereo loop: desert air, an industrial yard, or wind at height. */
export function bed(ctx, kind, random = Math.random) {
  const n = LOOP * RATE, over = RATE, buffer = ctx.createBuffer(2, n, RATE), wave = (i, turns, phase = 0) => Math.sin(TAU * (i * turns / n) + phase);
  const hits = kind === "yard" ? [[2.3, 412, .5], [5.9, 287, .35], [9.4, 633, .3]] : [];
  for (let side = 0; side < 2; side++) {
    const raw = new Float32Array(n + over), ph = side * 1.7; let a = 0, b = 0, c = 0, d = 0, lo = 0, bd = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = random() * 2 - 1, gust = .55 + .28 * wave(i, 2, ph) + .17 * wave(i, 5, 1 + ph * .6);
      a += .011 * (w - a); b += .06 * (w - b); c += .3 * (w - c); d += .0035 * (w - d);
      if (kind === "yard") raw[i] = 1.6 * d * 4 + .35 * (b - a) + .05 * wave(i, 50 * LOOP) + .032 * wave(i, 100 * LOOP, ph) + .012 * wave(i, 150 * LOOP, 2) * (1 + .5 * wave(i, 3));
      else {   // wind through a slowly wandering resonance
        const hz = kind === "skyline" ? 620 + 260 * wave(i, 1, ph) + 120 * wave(i, 3, ph) : 260 + 90 * wave(i, 1, ph), k = 2 * Math.sin(Math.PI * hz / RATE), h = w - lo - (kind === "skyline" ? .55 : .9) * bd; lo += k * bd; bd += k * h;
        raw[i] = kind === "skyline" ? .16 * bd * gust + .5 * (b - a) * gust + 2.6 * d + .035 * (w - c) * gust : .15 * bd * gust + .8 * (b - a) * gust * .6 + .022 * (w - c) * (.6 + .4 * wave(i, 3, ph));
      }
    }
    for (const [at, hz, gain] of hits) for (let i = 0, s = Math.floor(at * RATE); i < RATE * 1.4 && s + i < n; i++) raw[s + i] += gain * .05 * Math.min(1, i / 300) * Math.exp(-i / (RATE * .28)) * (Math.sin(TAU * hz * i / RATE) + .5 * Math.sin(TAU * hz * 2.76 * i / RATE)) * (side ? .5 : 1);
    const out = buffer.getChannelData(side); let sum = 0;
    for (let i = 0; i < n; i++) { const u = i / over; out[i] = u < 1 ? raw[i] * Math.sin(u * Math.PI / 2) + raw[n + i] * Math.cos(u * Math.PI / 2) : raw[i]; sum += out[i] ** 2; }
    const gain = .014 / Math.sqrt(sum / n); for (let i = 0; i < n; i++) out[i] *= gain;   // about -37 dBFS: felt more than heard
  }
  return buffer;
}
