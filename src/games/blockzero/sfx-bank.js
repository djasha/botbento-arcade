// Recorded CC0 sound bank for Block Zero. Every clip has a synthesised stand-in, so a
// missing file, a blocked fetch or an offline page never costs a cue or throws.
//
//   const bank = createSfxBank();            // await bank.preload() once a menu is up
//   const sound = withSfxBank(createSound({ settings }), bank);   // same API as before
const TAU = Math.PI * 2, RATE = 24000, REF = 6;
export const SFX_BASE = "./blockzero/audio/";

// [onset s, length s, level, start Hz, end Hz]. Negative Hz is low-passed noise.
const shot = (f, tail, crack = -9000) => [[0, .06, .6, crack], [0, .12, .5, f * 1.9, f * .5], [.01, tail, .55, -1400], [.05, tail * .8, .3, -3600]];
export const FALLBACK = {
  ar_fire: shot(118, .4), heavy_ar_fire: shot(92, .5), smg_fire: shot(165, .26), shotgun_fire: shot(80, .75, -6000), sniper_fire: shot(74, .85, -11000),
  pistol_fire: shot(185, .28), magnum_fire: shot(84, .6), suppressed_fire: [[0, .05, .3, -5200], [0, .16, .2, -1500], [0, .08, .16, 210, 90]],
  distant_rifle_tail: [[0, .9, .5, -900], [.12, 1.1, .4, -480]], distant_heavy_tail: [[0, 1.1, .55, -650], [.14, 1.3, .45, -330]],
  mag_out: [[0, .05, .25, -6800], [.05, .16, .3, -1100]], mag_in: [[0, .12, .28, -1400], [.05, .12, .22, 360, 155], [.06, .05, .4, -6700]],
  bolt_rack: [[0, .05, .24, -8200], [.05, .07, .2, -3200], [.2, .08, .3, -5600]], shotgun_shell: [[0, .06, .22, -3000], [.1, .09, .24, 420, 180]],
  shotgun_pump: [[0, .2, .4, -2300], [.18, .16, .36, -1700], [.23, .08, .3, -5600]], dry_fire: [[0, .03, .24, -5100], [0, .05, .08, 970, 670]],
  step_asphalt: [[0, .12, .18, 134, 58], [0, .1, .36, -1650]], step_dirt: [[0, .14, .2, 110, 50], [0, .16, .3, -900]], step_metal: [[0, .1, .3, -3400], [0, .18, .12, 820, 700]],
  slide_scrape: [[0, .6, .35, -1850], [.04, .5, .3, -500]], jump_cloth: [[0, .19, .3, -1150], [0, .12, .12, 140, 78]], land_thud: [[0, .22, .34, 120, 42], [0, .24, .4, -850]],
  frag_explode: [[0, .3, .55, -5600], [0, .8, .5, 119, 30], [.04, 1.4, .8, -420]], flash_pop: [[0, .08, .7, -11000], [0, .3, .4, -2400], [0, .12, .3, 210, 60]],
  flash_ring: [[0, 2.2, .1, 4150], [0, 2.2, .05, 6230]], smoke_hiss: [[0, 1.8, .24, -6800]], knife_slash: [[0, .12, .3, -5300], [.02, .12, .16, 215, 70]],
  hitmarker: [[0, .04, .24, -7200], [0, .06, .16, 1850, 900]], headshot_crunch: [[0, .06, .3, -8200], [0, .12, .2, 230, 80], [0, .14, .14, 2600, 2400]],
  kill_confirm: [[0, .06, .2, -3600], [.05, .24, .16, 392], [.05, .2, .08, 784]], body_impact: [[0, .12, .3, -1500], [0, .12, .24, 150, 60]],
};
export const SFX_NAMES = Object.freeze(Object.keys(FALLBACK));

// Which recording each gun fires, how far it is retuned, and which tail rolls in from range.
export const GUN_SFX = {
  bx14: ["ar_fire", 1], vectors: ["smg_fire", 1.06], koi9: ["heavy_ar_fire", 1.05], sunbird: ["heavy_ar_fire", .94], tern: ["ar_fire", 1.1], osprey: ["heavy_ar_fire", .84],
  wasp: ["smg_fire", 1.14], nightjar: ["suppressed_fire", 1], breach12: ["shotgun_fire", 1], gale12: ["shotgun_fire", 1.1], longbow: ["sniper_fire", 1], scout: ["sniper_fire", 1.1],
  heron: ["ar_fire", .9], m9: ["pistol_fire", 1], magnum: ["magnum_fire", 1],
  ar15: ["ar_fire", 1], m32: ["heavy_ar_fire", 1], smg9: ["smg_fire", 1], spas: ["shotgun_fire", 1], mp133: ["shotgun_fire", .95], precision: ["sniper_fire", 1], bolt762: ["sniper_fire", 1.08], service: ["pistol_fire", 1], talon: ["magnum_fire", 1],
};
const heavy = new Set(["shotgun_fire", "sniper_fire", "heavy_ar_fire", "magnum_fire"]);
// Matches MAT in collision.js; unknown surfaces read as asphalt.
const STEP = { metal: "step_metal", dirt: "step_dirt", sand: "step_dirt", grass: "step_dirt", gravel: "step_dirt" };
const LEVEL = { step_asphalt: .8, step_dirt: .8, step_metal: .85, distant_rifle_tail: .8, distant_heavy_tail: .9, flash_ring: .7 };
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

/** Loudness left at a distance: flat inside REF metres, then an inverse curve that fades out by `range`. */
export function attenuation(distance, range = 140) {
  if (!(distance > REF)) return 1;
  return clamp(REF / (REF + .9 * (distance - REF)), 0, 1) * clamp((range - distance) / (range * .35), 0, 1);
}
/** Air and walls take the top end first. */
export const cutoff = (distance, occlusion = 0) => clamp(19000 / (1 + .045 * Math.max(0, distance || 0) + 9 * clamp(occlusion || 0, 0, 1)), 320, 19000);

export function synth(ctx, name, random = Math.random) {
  const layers = FALLBACK[name] ?? FALLBACK.hitmarker, length = Math.max(...layers.map(([at, d]) => at + d));
  const buffer = ctx.createBuffer(1, Math.ceil(length * RATE), RATE), out = buffer.getChannelData(0);
  for (const [at, d, level, from, to = from] of layers) {
    const start = Math.round(at * RATE), n = Math.floor(d * RATE), k = 1 - Math.exp(-TAU * Math.abs(from) / RATE);
    let phase = 0, low = 0;
    for (let i = 0; i < n && start + i < out.length; i++) {
      const u = i / n; phase += TAU * (to + (from - to) * (1 - u) ** 6) / RATE; low += k * (random() * 2 - 1 - low);
      out[start + i] += level * Math.min(1, i / 24) * (1 - u) ** 3 * (from < 0 ? low : Math.sin(phase));
    }
  }
  return buffer;
}

export function createSfxBank({ base = SFX_BASE, manifest, context, destination, fetch: get = globalThis.fetch?.bind(globalThis), random = Math.random, voices: limit = 32, settings = {} } = {}) {
  let ctx = null, out = null, owned = false, disposed = false, info = manifest ?? null, loading = null, ear = { x: 0, y: 0, z: 0 };
  let level = { master: .8, sfx: 1, hrtf: true, ...settings };
  const buffers = new Map(), stand = new Map(), live = new Set(), failed = new Set(), last = new Map();

  function connect() {
    if (ctx || disposed) return ctx;
    try {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      ctx = context ?? (Audio ? new Audio({ latencyHint: "interactive" }) : null);
      if (!ctx) return null;
      owned = !context; out = ctx.createGain(); out.gain.value = level.master * level.sfx;
      if (owned && ctx.createDynamicsCompressor) {   // a firefight must not clip
        const c = ctx.createDynamicsCompressor(); c.threshold.value = -10; c.knee.value = 8; c.ratio.value = 10; c.attack.value = .002; c.release.value = .14;
        out.connect(c); c.connect(destination ?? ctx.destination);
      } else out.connect(destination ?? ctx.destination);
    } catch { ctx = null; }
    return ctx;
  }
  const url = file => { const root = globalThis.document?.baseURI ?? globalThis.location?.href; return root ? new URL(base + file, root).href : base + file; };
  const online = () => typeof get === "function" && !(globalThis.document && !/^https?:/.test(document.baseURI))
    && !globalThis.document?.querySelector?.('meta[http-equiv="Content-Security-Policy"]')?.content?.includes("connect-src 'none'");
  // Safari before 18.4 cannot decode Ogg Opus, so it starts with the MP3.
  const formats = () => {
    const can = globalThis.document?.createElement?.("audio")?.canPlayType?.('audio/ogg; codecs="opus"');
    return can === "" ? ["mp3", "opus"] : ["opus", "mp3"];
  };
  async function clip(file) {
    if (buffers.has(file)) return true;
    for (const ext of formats()) {
      try {
        const res = await get(url(file + "." + ext));
        if (!res?.ok) continue;
        const audio = await ctx.decodeAudioData(await res.arrayBuffer());
        if (disposed) return false;
        if (audio?.duration > 0) { buffers.set(file, audio); failed.delete(file); return true; }
      } catch { /* try the next format, then the stand-in */ }
    }
    failed.add(file); return false;
  }
  /** Loads the whole bank, or only some categories (gunfire, reload, movement, combat). Never rejects. */
  function preload(categories) {
    const want = categories && new Set([categories].flat());
    loading = (loading ?? Promise.resolve()).then(async () => {
      if (disposed || !online() || !connect()) return stats();
      try { if (!info) { const res = await get(url("manifest.json")); info = res?.ok ? await res.json() : null; } } catch { info = null; }
      const files = [];
      for (const [name, entry] of Object.entries(info?.clips ?? {})) if (!want || want.has(entry.category)) files.push(...(entry.variants ?? [name]));
      let next = 0;
      await Promise.all(Array.from({ length: 6 }, async () => { while (next < files.length && !disposed) await clip(files[next++]); }));
      return stats();
    }).catch(() => stats());
    return loading;
  }
  function pick(name) {
    const all = (info?.clips?.[name]?.variants ?? [name]).filter(file => buffers.has(file));
    if (all.length) {   // never the same take twice in a row
      let i = Math.floor(random() * all.length) % all.length;
      if (all.length > 1 && last.get(name) === all[i]) i = (i + 1) % all.length;
      last.set(name, all[i]); return buffers.get(all[i]);
    }
    if (!stand.has(name)) stand.set(name, synth(ctx, name, random));
    return stand.get(name);
  }
  function release(v) { if (!live.delete(v)) return; try { v.src.onended = null; v.src.stop(); } catch { /* already over */ } for (const n of v.nodes) try { n.disconnect(); } catch { /* gone */ } }
  /**
   * Plays one clip. Give x/y/z for a sound in the world; leave them out (or pass own: true) for first person.
   * Returns true when something was scheduled.
   */
  function play(name, { x, y, z, own = false, distance, occlusion = 0, volume = 1, pitch = 1, spread = .04, delay = 0, range = 140 } = {}) {
    if (disposed || !FALLBACK[name] || level.master * level.sfx <= 0 || !connect()) return false;
    try {
      const spatial = !own && Number.isFinite(x) && Number.isFinite(z), py = Number.isFinite(y) ? y : ear.y;
      const d = own ? 0 : Number.isFinite(distance) ? distance : spatial ? Math.hypot(x - ear.x, py - ear.y, z - ear.z) : 0;
      const gain = volume * (LEVEL[name] ?? 1) * attenuation(d, range) * (1 - .55 * clamp(occlusion, 0, 1));
      if (!(gain > .002)) return false;
      if (live.size >= limit) { let low = null; for (const v of live) if (!low || v.gain < low.gain) low = v; if (low.gain > gain) return false; release(low); }
      const src = ctx.createBufferSource(), amp = ctx.createGain(), nodes = [src, amp]; src.buffer = pick(name);
      src.playbackRate.value = clamp(pitch * (1 + (random() * 2 - 1) * spread), .25, 4); amp.gain.value = gain; src.connect(amp);
      let tail = amp;
      if (d > 4 || occlusion > 0) { const low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = Math.min(cutoff(d, occlusion), (ctx.sampleRate || 48000) * .48); low.Q.value = .4; tail.connect(low); tail = low; nodes.push(low); }
      if (spatial) {   // the panner only steers; attenuation() above owns the level
        const pan = ctx.createPanner(); pan.panningModel = level.hrtf === false ? "equalpower" : "HRTF"; pan.distanceModel = "inverse"; pan.rolloffFactor = 0;
        if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = py; pan.positionZ.value = z; } else pan.setPosition(x, py, z);
        tail.connect(pan); tail = pan; nodes.push(pan);
      }
      tail.connect(out);
      const v = { src, nodes, gain }; live.add(v); src.onended = () => release(v);
      src.start(ctx.currentTime + Math.max(0, delay)); return true;
    } catch { return false; }
  }
  /** A gunshot plus, past 25 m, the crack rolling in behind it. */
  function fire(weapon, p = {}) {
    const [name, tune] = p.quiet ? ["suppressed_fire", 1] : Object.hasOwn(GUN_SFX, weapon) ? GUN_SFX[weapon] : GUN_SFX.bx14, quiet = name === "suppressed_fire";
    const range = quiet ? 45 : 190, d = p.own ? 0 : p.distance ?? (Number.isFinite(p.x) ? Math.hypot(p.x - ear.x, (p.y ?? ear.y) - ear.y, p.z - ear.z) : 0);
    const ok = play(name, { ...p, pitch: tune, spread: .025, range });
    if (!quiet && d > 25) play(heavy.has(name) ? "distant_heavy_tail" : "distant_rifle_tail", { ...p, distance: d * .45, volume: clamp((d - 25) / 30, 0, 1), delay: Math.min(.45, d / 343), range });
    return ok;
  }
  const step = (surface, p = {}) => play(STEP[surface] ?? "step_asphalt", { spread: .09, range: 40, volume: p.loud ?? .7, ...p });
  /** Speaks the same events as createSound().event. Returns false for anything it has no recording for. */
  function event(e, at = {}) {
    if (!e || disposed) return false;
    const own = e.own ?? at.own ?? e.id === (at.localId ?? at.me?.id ?? 0), who = at.list?.[e.id] ?? at.player;
    const p = { own, x: e.ox ?? e.x ?? who?.x ?? at.x, y: e.oy ?? e.y ?? who?.y ?? at.y, z: e.oz ?? e.z ?? who?.z ?? at.z, distance: e.distance ?? at.distance, occlusion: e.occlusion ?? at.occlusion, quiet: e.quiet };
    if (own || p.distance === undefined) delete p.distance;
    switch (e.type) {
      case "fire": return fire(e.weapon, p);
      case "step": return step(at.surfaces?.[e.mat ?? at.mat] ?? e.mat ?? at.mat, { ...p, loud: e.loud ?? .7 });
      case "hit": case "mannequin": return own ? play(e.zone === "head" || e.head ? "headshot_crunch" : "hitmarker", { own: true, spread: .02 })
        : e.target !== undefined && e.target === (at.localId ?? at.me?.id ?? 0) ? play("body_impact", { own: true }) : Number.isFinite(e.x) ? play("body_impact", { ...p, range: 40 }) : false;
      case "kill": return own && !e.self ? play("kill_confirm", { own: true, spread: 0 }) : false;
      case "reload": return play(e.phase === "shell" ? "shotgun_shell" : e.phase === "start" ? (at.shell ? "bolt_rack" : "mag_out") : e.phase === "stop" ? (at.shell ? "shotgun_pump" : "bolt_rack") : "mag_in", { ...p, range: 30 });
      case "dry": return play("dry_fire", { ...p, range: 20 });
      case "slide": return play("slide_scrape", { ...p, range: 45 });
      case "jump": return play("jump_cloth", { ...p, range: 30 });
      case "land": return play("land_thud", { ...p, range: 45, volume: clamp((e.force ?? 7) / 7, .2, 1) });
      case "slash": case "melee": return play("knife_slash", { ...p, range: 30 });
      case "explode": return e.kind === "flash" ? play("flash_pop", { ...p, range: 160 }) : e.kind === "smoke" ? play("smoke_hiss", { ...p, range: 60 }) : play("frag_explode", { ...p, range: 220 });
      case "flashed": return play("flash_ring", { own: true, spread: 0, volume: e.strength ?? 1 });
      default: return false;
    }
  }
  function listener(x, y, z, yaw = 0, pitch = 0) {
    ear = { x, y, z };
    if (!ctx) return;
    const l = ctx.listener, c = Math.cos(pitch), s = Math.sin(pitch), a = Math.sin(yaw), b = Math.cos(yaw);
    if (l?.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = -a * c; l.forwardY.value = s; l.forwardZ.value = -b * c; l.upX.value = a * s; l.upY.value = c; l.upZ.value = b * s;
    } else if (l?.setPosition) { l.setPosition(x, y, z); l.setOrientation(-a * c, s, -b * c, a * s, c, b * s); }
  }
  function configure(next = {}) { level = { ...level, ...next }; if (out) out.gain.setTargetAtTime?.(level.master * level.sfx, ctx.currentTime, .012); }
  async function resume() { if (connect()?.state === "suspended") await ctx.resume().catch(() => {}); }
  const stats = () => ({ loaded: buffers.size, failed: [...failed], voices: live.size, ready: buffers.size > 0 });
  function dispose() { if (disposed) return; disposed = true; for (const v of [...live]) release(v); buffers.clear(); stand.clear(); try { out?.disconnect(); if (owned) ctx?.close?.()?.catch?.(() => {}); } catch { /* closed */ } }
  return { preload, play, fire, step, event, listener, configure, resume, stats, dispose, get ready() { return buffers.size > 0; } };
}

/**
 * Lays the recorded bank over the procedural sound object without changing its API.
 * Until the first clip has loaded, and for cues with no recording, the original plays.
 */
export function withSfxBank(sound, bank, { surfaces, shellReload } = {}) {
  const context = (e, at) => ({ ...at, surfaces, shell: shellReload?.(e.weapon) ?? false });
  return {
    ...sound,
    listener(...a) { sound.listener(...a); bank.listener(...a); },
    configure(next) { sound.configure(next); bank.configure(next); },
    async resume() { await Promise.all([sound.resume(), bank.resume()]); if (!bank.ready) bank.preload(); },
    event(e, at) { if (!(bank.ready && bank.event(e, context(e, at)))) sound.event(e, at); },
    fire(id, p) { if (!(bank.ready && bank.fire(id, p))) sound.fire(id, p); },
    step(e = {}) { if (!(bank.ready && bank.step(surfaces?.[e.mat] ?? e.mat, { ...e, loud: e.loud ?? .7 }))) sound.step(e); },
    dispose() { sound.dispose(); bank.dispose(); },
  };
}
