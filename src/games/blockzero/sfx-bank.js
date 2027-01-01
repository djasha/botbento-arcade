// Recorded CC0 sound bank for Block Zero: HRTF positions, walls that muffle, per-gun
// signatures, surface and stance footsteps, and a procedural space for every map.
// Each clip has a synthesised stand-in, so a missing file, a blocked fetch or an offline
// page never costs a cue or throws.
//
//   const bank = createSfxBank();                                 // bank.preload() once a menu is up
//   const sound = withSfxBank(createSound({ settings }), bank);   // same API as before, plus the calls below
//   sound.setEnvironment("depot", false);                         // on map load; indoors follows the game's events
//   sound.updateListener(camera.position, forward, up);           // or listener(x, y, z, yaw, pitch)
//   sound.playFootstep({ pos, surface: "metal", stance: "sprint", occluded: true });
import { ENVIRONMENTS, bed, impulse, reflections } from "./sfx-space.js";
import { EXPLOSIVE } from "./weapons.js";
export { ENVIRONMENTS, bed, impulse };

const TAU = Math.PI * 2, RATE = 24000, REF = 6, ROLL = .9;
export const SFX_BASE = "./blockzero/audio/", OCCLUDED_HZ = 850;

// [onset s, length s, level, start Hz, end Hz]. Negative Hz is low-passed noise.
const shot = (f, tail, crack = -9000) => [[0, .06, .6, crack], [0, .12, .5, f * 1.9, f * .5], [.01, tail, .55, -1400], [.05, tail * .8, .3, -3600]];
const quiet = (f, hiss) => [[0, .05, .3, -5200], [0, .16, .2, -hiss], [0, .08, .16, f, 90], [.03, .04, .16, -7200]];
// The launcher's three moves, for when gl40_reload has not loaded.
const DRUM = {
  open: [[0, .03, .32, -6900], [.01, .08, .2, 880, 420], [.07, .2, .26, -1500], [.2, .05, .36, -5400], [.2, .13, .3, 210, 96]],
  round: [[0, .05, .16, -2800], [.06, .12, .36, 176, 82], [.06, .03, .32, -6100], [.075, .1, .09, 1240, 1010]],
  close: [[0, .1, .18, -1900], [.1, .035, .5, -7200], [.1, .15, .44, 188, 70], [.108, .09, .2, 930, 520], [.17, .03, .22, -6400]],
};
const later = (layers, by) => layers.map(([at, ...rest]) => [at + by, ...rest]);
const RECORDED = {
  ar_fire: shot(118, .4), heavy_ar_fire: shot(92, .5, -5200), battle_rifle_fire: shot(80, .7, -7000), burst_fire: shot(190, .16, -11000), smg_fire: shot(165, .2), smg45_fire: shot(120, .26, -3600),
  machine_pistol_fire: shot(230, .13, -11500), shotgun_fire: shot(80, .75, -6000), auto_shotgun_fire: shot(105, .45, -8000), sniper_fire: shot(74, .95, -11500), scout_fire: shot(130, .5, -11500), dmr_fire: shot(108, .55, -9500),
  pistol_fire: shot(185, .28), magnum_fire: shot(84, .6), suppressed_fire: quiet(210, 1500), suppressed_rifle_fire: quiet(150, 1100),
  distant_rifle_tail: [[0, .9, .5, -900], [.12, 1.1, .4, -480]], distant_heavy_tail: [[0, 1.1, .55, -650], [.14, 1.3, .45, -330]], shell_casing: [[0, .09, .06, 4540, 4460], [.08, .06, .04, 4700]],
  mag_out: [[0, .05, .25, -6800], [.05, .16, .3, -1100]], mag_in: [[0, .12, .28, -1400], [.05, .12, .22, 360, 155], [.06, .05, .4, -6700]],
  bolt_rack: [[0, .05, .24, -8200], [.05, .07, .2, -3200], [.2, .08, .3, -5600]], bolt_cycle: [[0, .05, .24, -8200], [.13, .07, .2, -3200], [.36, .08, .3, -5600], [.47, .08, .24, 420, 180]],
  shotgun_shell: [[0, .06, .22, -3000], [.1, .09, .24, 420, 180]], shotgun_pump: [[0, .2, .4, -2300], [.18, .16, .36, -1700], [.23, .08, .3, -5600]], dry_fire: [[0, .03, .24, -5100], [0, .05, .08, 970, 670]],
  step_asphalt: [[0, .12, .18, 134, 58], [0, .1, .36, -1650]], step_dirt: [[0, .14, .2, 110, 50], [0, .16, .3, -900]], step_metal: [[0, .1, .3, -3400], [0, .18, .12, 820, 700]], step_wood: [[0, .12, .22, 210, 120], [0, .09, .3, -800]],
  gear_rustle: [[0, .16, .1, -5200], [.05, .12, .07, -2600]], slide_scrape: [[0, .6, .35, -1850], [.04, .5, .3, -500]], slide_dirt: [[0, .6, .4, -900], [.04, .5, .3, -350]], slide_metal: [[0, .6, .3, -5200], [0, .5, .08, 640, 560]],
  slide_wood: [[0, .6, .36, -1100], [0, .3, .12, 260, 180]], jump_cloth: [[0, .19, .3, -1150], [0, .12, .12, 140, 78]], land_thud: [[0, .22, .34, 120, 42], [0, .24, .4, -850]],
  frag_explode: [[0, .3, .55, -5600], [0, .8, .5, 119, 30], [.04, 1.4, .8, -420]], flash_pop: [[0, .08, .7, -11000], [0, .3, .4, -2400], [0, .12, .3, 210, 60]],
  flash_ring: [[0, 2.2, .1, 4150], [0, 2.2, .05, 6230]], smoke_hiss: [[0, 1.8, .24, -6800]], knife_slash: [[0, .12, .3, -5300], [.02, .12, .16, 215, 70]], grenade_bounce: [[0, .11, .18, 1670, 1580], [0, .07, .24, -4400]],
  hitmarker: [[0, .04, .24, -7200], [0, .06, .16, 1850, 900]], headshot_crunch: [[0, .06, .3, -8200], [0, .12, .2, 230, 80], [0, .14, .14, 2600, 2400]], headshot_dink: [[0, .3, .3, 2637], [0, .2, .16, 5274], [0, .03, .3, -9000]],
  hit_lower: [[0, .09, .3, 235, 120], [0, .04, .12, -900]], hit_upper: [[0, .025, .5, -9500], [.004, .03, .2, 1980], [.009, .1, .4, 205, 82]],
  hit_head: [[0, .3, .3, 2637], [0, .22, .16, 5274], [0, .03, .4, -9500], [.01, .1, .4, -4200], [.006, .08, .3, 260, 95]],
  kill_confirm: [[0, .02, .3, -8000], [.003, .22, .5, 142, 48], [.045, .4, .2, 1175], [.1, .46, .2, 1760], [.1, .3, .07, 3520]],
  kill_headshot: [[0, .12, .45, -5200], [.006, .2, .24, -10500], [.004, .22, .5, 150, 46], [.052, .5, .2, 1568], [.112, .52, .2, 2349], [.112, .34, .08, 4698]], body_impact: [[0, .12, .3, -1500], [0, .12, .24, 150, 60]],
  bullet_whiz: [[0, .1, .13, 3600, 480], [.01, .22, .4, -3100]], bullet_snap: [[0, .03, .6, -11000], [.004, .1, .14, -2600]], ricochet: [[0, .4, .14, 3200, 700]],
  impact_concrete: [[0, .05, .4, -7000], [0, .12, .3, -2400]], impact_metal: [[0, .3, .22, 1740], [0, .2, .12, 2910], [0, .03, .3, -9000]], impact_dirt: [[0, .16, .4, -1100], [0, .09, .2, 130, 52]],
  impact_wood: [[0, .09, .36, -1900], [0, .07, .22, 300, 160]], impact_glass: [[0, .2, .34, -9500], [.02, .2, .1, 5200, 4900]],
  gl40_fire: [[0, .016, .34, -8200], [0, .085, .62, 236, 92], [.004, .36, .72, 98, 31], [.012, .24, .5, -780], [.03, .26, .16, 171, 118], [.07, .55, .24, -2100]],
  gl40_reload: [...DRUM.open, ...later(DRUM.round, .34), ...later(DRUM.close, .68)],
  hit_explosive: [[0, .018, .4, -8800], [.003, .055, .24, 1320, 940], [.005, .13, .44, 148, 58], [.02, .16, .4, -2600], [.055, .12, .2, -4200]],
  frag_bounce: [[0, .1, .2, 2140, 2100], [0, .06, .28, -5200], [0, .05, .16, 230, 120], [.092, .05, .06, 2210]],
  cod_medal: [[0, .3, .4, 150, 55], [0, .05, .3, -5200], [.004, .7, .16, 164.8], [.01, .7, .13, 247.2], [.02, .6, .1, 329.6], [.07, .6, .07, 1318.5], [.12, .6, .05, 1975.5]],
  cod_unlock: [[0, .14, .16, -9500], [.12, .4, .42, 155, 46], [.12, .05, .3, -5200], [.12, .24, .17, 196], [.12, .24, .13, 293.7], [.32, .9, .17, 220], [.32, .9, .13, 329.6], [.36, .8, .07, 1760], [.41, .7, .05, 2637]],
  cod_rankup: [[0, .22, .16, -9500], [.2, .45, .42, 160, 46], [.2, .05, .3, -5200], [.2, .24, .16, 164.8], [.4, .24, .16, 196], [.62, 1.2, .17, 246.9], [.62, 1.2, .13, 370], [.62, .4, .34, 120, 62], [.66, 1, .07, 1975.5], [.72, .9, .05, 2960]],
};
// Cues built from layers alone, with no recording of their own: the drum indexing after a shot, what
// being shot sounds like, and the weight under a kill. The launcher's moves are cut from gl40_reload.
const BUILT = {
  gl40_index: [[0, .02, .3, -7600], [.004, .06, .22, 640, 300], [.05, .025, .26, -5200], [.054, .09, .2, 265, 130]],
  gl40_open: DRUM.open, gl40_round: DRUM.round, gl40_close: DRUM.close,
  hit_taken: [[0, .11, .52, 134, 52], [0, .05, .34, -1900], [.003, .025, .2, -6400]],
  armor_crack: [[0, .016, .5, -11000], [.003, .06, .28, -4200], [.004, .1, .12, 1860, 1240], [0, .075, .24, 196, 78], [.034, .05, .18, -9500]],
  // The thump of a kill: sub, a low-mid punch you feel, then two faint pips off the radio.
  kill_snap: [[0, .17, .46, 94, 33], [0, .11, .28, 196, 74], [0, .011, .2, -9000], [.085, .018, .05, -3600], [.095, .045, .06, 1860], [.15, .06, .05, 2350]],
  // A helmet struck: steady partials with no noise under them after the tick, so it rings like one note.
  helmet_ping: [[0, .007, .18, -11000], [0, .0035, .22, -11800], [0, .034, .16, 250, 105], [.001, .24, .27, 3520], [.001, .17, .14, 5587], [.002, .09, .08, 7902]],
  // Armour giving way: a ceramic crack, glass partials and two late splinters over a short knock.
  armor_shatter: [[0, .018, .34, -11000], [.003, .08, .24, -7600], [.002, .15, .11, 4186], [.008, .2, .08, 6272], [.028, .13, .07, 8372], [.052, .04, .13, -10500], [.09, .035, .09, -11000], [0, .07, .18, 236, 108], [0, .005, .2, -11800], [0, .028, .14, 1450, 620]],
  // The air splitting ahead of a heavy round, the slap of a blast close by, and what reaches you of one far off.
  shot_crack: [[0, .008, .55, -11500], [.001, .03, .3, -7000], [.012, .055, .14, -2400]],
  blast_crack: [[0, .012, .6, -11000], [.002, .055, .36, -5200], [.004, .1, .18, 880, 360]],
  blast_rumble: [[0, .9, .55, -340], [.09, 1.25, .42, -210], [0, .75, .3, 58, 27], [.31, 1, .22, -540]],
  // The thermal blade: steel singing out of its collar over a hiss of heat, and its ring off stone or metal.
  blade_draw: [[0, .09, .16, -10500], [.02, .42, .1, 2350, 3150], [.03, .36, .07, 4700, 5200], [.01, .3, .09, -3800]],
  blade_clash: [[0, .025, .34, -11000], [0, .34, .15, 3120], [.004, .22, .09, 4890], [0, .09, .2, 870, 640], [.015, .2, .09, -5200]],
  // The grav-chute: cloth cracks open and billows over a thump, then the lift ring hums up to pitch. Letting go is a latch
  // and a slip of fabric, a landing a soft low thud with the canopy settling after it.
  chute_open: [[0, .035, .62, -9500], [.005, .1, .55, -3000], [.012, .17, .36, 128, 52], [.03, .34, .42, -1250], [.07, .5, .13, -4800], [.07, 1.02, .15, 84, 130], [.07, .96, .07, 168, 260], [.12, .8, .025, 505, 780], [.46, .3, .09, -7600]],
  chute_cut: [[0, .03, .32, -6800], [0, .09, .13, 1040, 420], [.02, .2, .3, -2100], [.03, .16, .1, 210, 96]],
  chute_land: [[0, .22, .44, 92, 42], [0, .13, .24, -760], [.03, .3, .12, -2300], [.07, .24, .05, -5200]],
  // The last three seconds of the warmup, and the tone that lets everybody go.
  warmup_tick: [[0, .01, .09, -8200], [0, .17, .2, 1174.7], [0, .11, .07, 2349.3], [.004, .07, .08, 587.3]],
  warmup_deploy: [[0, .2, .16, 659.3], [.1, .22, .16, 880], [.2, .62, .17, 1318.5], [.2, .44, .06, 2637], [.02, .66, .22, -1000], [.2, .46, .26, 102, 46]],
};
export const FALLBACK = { ...RECORDED, ...BUILT };
// Cues that are one stretch of a longer recording: [clip, start s, length s]. Silence sits either side
// of each stretch, so the 23 ms an MP3 decoder adds up front never clips a move or leaks the next one.
export const CUTS = { gl40_open: ["gl40_reload", 0, .385], gl40_round: ["gl40_reload", .385, .335], gl40_close: ["gl40_reload", .72, .3] };
/** Clips with a file on disk; the rest of FALLBACK is synthesised, or cut from one of these. */
export const SFX_NAMES = Object.freeze(Object.keys(RECORDED));
/** Other names the same clips answer to. */
export const ALIAS = { impact_body: "body_impact", impact_plaster: "impact_concrete", impact_fabric: "impact_dirt", hit_blast: "hit_explosive", slide_asphalt: "slide_scrape" };

// Every gun has its own recording; [clip, retune, tail that rolls in from range].
const R = "distant_rifle_tail", H = "distant_heavy_tail";
export const GUN_SFX = {
  bx14: ["ar_fire", 1, R], sunbird: ["heavy_ar_fire", 1, H], osprey: ["battle_rifle_fire", 1, H], tern: ["burst_fire", 1, R], koi9: ["smg_fire", 1, R], wasp: ["smg45_fire", 1, R], nightjar: ["suppressed_fire", 1],
  vectors: ["machine_pistol_fire", 1, R], breach12: ["shotgun_fire", 1, H], gale12: ["auto_shotgun_fire", 1, H], longbow: ["sniper_fire", 1, H], scout: ["scout_fire", 1, R], heron: ["dmr_fire", 1, H], m9: ["pistol_fire", 1, R], magnum: ["magnum_fire", 1, H], gl40: ["gl40_fire", 1, H], kestrel77: ["dmr_fire", 1.06, H], pulse99: ["heavy_ar_fire", 1.04, H],
  ar15: ["ar_fire", 1, R], m32: ["smg_fire", 1, R], smg9: ["smg_fire", 1.06, R], spas: ["shotgun_fire", 1, H], mp133: ["shotgun_fire", .95, H], precision: ["sniper_fire", 1, H], bolt762: ["scout_fire", .94, H], service: ["pistol_fire", 1, R], talon: ["magnum_fire", 1, H],
};
// The action a player hears working after the shot: [clip, delay s, retune].
const ACTION = { gl40: ["gl40_index", .2, 1], longbow: ["bolt_cycle", .46, 1], precision: ["bolt_cycle", .46, 1], scout: ["bolt_cycle", .26, 1.4], bolt762: ["bolt_cycle", .3, 1.15], breach12: ["shotgun_pump", .31, 1], mp133: ["shotgun_pump", .31, 1], spas: ["shotgun_pump", .31, 1.05] };
const ZONE = { head: "hit_head", upper: "hit_upper", lower: "hit_lower", blast: "hit_explosive" }, FEEL = { hit_lower: .8, hit_upper: 1, hit_head: 1.1, hit_explosive: 1.05 };
// Semitones a kill climbs for a double, a triple, and four or more inside CHAIN seconds of each other.
const CLIMB = [0, 2, 4, 7], CHAIN = 4.5;
// Rifles heavy enough to thump the chest and crack the air: how much of each.
const HEAVY = { longbow: 1, precision: 1, kestrel77: 1, bolt762: .9, osprey: .85, scout: .8, heron: .8, magnum: .75, talon: .75, sunbird: .45 };
// Moving parts and blades never repeat a pitch: each take leans 3 to 5% the other way from the last.
const MICRO = new Set(["knife_slash", "blade_clash", "blade_draw", "mag_in", "mag_out", "bolt_rack", "bolt_cycle", "shotgun_pump", "shotgun_shell"]);
// A suppressor on a big gun still moves a lot of gas.
const LIGHT = new Set(["m9", "service", "koi9", "wasp", "vectors", "nightjar", "smg9", "m32"]);
const GROUND = { asphalt: "asphalt", concrete: "asphalt", plaster: "asphalt", glass: "asphalt", metal: "metal", wood: "wood", dirt: "dirt", sand: "dirt", grass: "dirt", gravel: "dirt", fabric: "dirt" };
/** Any map material as one of the four recorded grounds. */
export const ground = surface => Object.hasOwn(GROUND, surface ?? "") ? GROUND[surface] : "asphalt";
// frag_bounce has one take per kind of floor.
const BOUNCE = { metal: "frag_bounce_b", wood: "frag_bounce_c" };
const struck = surface => ({ metal: "metal", wood: "wood", glass: "glass", dirt: "dirt", sand: "dirt", grass: "dirt", gravel: "dirt", fabric: "dirt", body: "body" })[surface] ?? "concrete";
/** How each stance sounds: level, brightness Hz, how far it carries m, pitch. */
export const STANCES = { crouch: [.2, 1900, 11, .93], ads: [.24, 2400, 13, .95], walk: [.55, 6500, 25, 1], run: [.8, 11000, 36, 1.02], sprint: [1, 19000, 46, 1.05] };
const LEVEL = { distant_rifle_tail: .8, distant_heavy_tail: .9, flash_ring: .7, headshot_crunch: .7, cod_medal: .8, cod_unlock: .9 };
// Loud, open sounds excite a space; mechanical ones barely do.
const WET = { gunfire: .55, combat: .4, movement: .22, reload: .16 };
const dry = new Set(["helmet_ping", "armor_shatter", "hitmarker", "hit_lower", "hit_upper", "hit_head", "kill_confirm", "kill_headshot", "flash_ring", "headshot_dink", "headshot_crunch", "hit_explosive", "hit_taken", "armor_crack", "kill_snap", "cod_medal", "cod_unlock", "cod_rankup", "warmup_tick", "warmup_deploy"]);
const kindOf = name => /_fire$|tail$/.test(name) && name !== "dry_fire" ? "gunfire" : /^(step|slide|gear|jump|land)_/.test(name) ? "movement" : /^(mag_|bolt|shotgun|dry|shell|gl40_)/.test(name) ? "reload" : "combat";
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const inverse = d => d > REF ? REF / (REF + ROLL * (d - REF)) : 1;
const reach = (d, range) => clamp((range - d) / (range * .35), 0, 1);

/** Loudness left at a distance: flat inside 6 m, then the panner's inverse curve, fading out by `range`. */
export function attenuation(distance, range = 140) { return distance > REF ? inverse(distance) * reach(distance, range) : 1; }
/** Air takes the top end with distance; a wall takes everything above about 850 Hz. */
export function cutoff(distance, occlusion = 0) {
  const open = clamp(19000 / (1 + .045 * Math.max(0, distance || 0)), 320, 19000), wall = clamp(occlusion || 0, 0, 1);
  return open * (Math.min(open, OCCLUDED_HZ) / open) ** wall;
}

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

// A recognized cue may be intentionally inaudible or lose a priority tie.
export const recorded = new Set(["fire","step","whizz","impact","clink","hit","mannequin","kill","reload","dry","swap","slide","jump","land","mantle","slash","melee","explode","flashed","chute"]);
// A player's footsteps, reload and gunfire share a wall check. A grenade
// explodes away from its thrower, so it must never borrow that result.
const wallEvents = new Set(["fire", "step", "explode", "reload", "slide", "land"]);
export function soundOcclusion() {
  const cache = new Map();
  let world;
  return (event, ear, collision, now = performance.now()) => {
    if (!wallEvents.has(event.type) || event.distance > 65 || (event.type === "step" && event.distance > 28)) return 0;
    const x = event.ox ?? event.x, y = event.oy ?? event.y, z = event.oz ?? event.z;
    const d2 = (x-ear.x)**2 + (y-ear.y)**2 + (z-ear.z)**2;
    if (!(d2 <= 65**2) || (event.type === "step" && d2 > 28**2)) return 0;
    if (world !== collision) { world = collision; cache.clear(); }
    const id = event.type === "explode" ? null : event.id;
    const last = id != null && cache.get(id);
    if (last && now - last.time < 100) return last.wall;
    const wall = +!collision.clear(ear.x, ear.y, ear.z, x, y+.1, z);
    if (id != null) {
      if (last) { last.time = now; last.wall = wall; }
      else cache.set(id, { time: now, wall });
    }
    return wall;
  };
}

export function createSfxBank({ base = SFX_BASE, manifest, context, destination, fetch: get = globalThis.fetch?.bind(globalThis), random = Math.random, voices: limit = 18, settings = {}, occlude } = {}) {
  let ctx = null, out = null, owned = false, disposed = false, info = manifest ?? null, loading = null, foot = 1, chain = 0, lastKill = -99;
  const ear = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: -1 }, head = { x: 0, y: 1, z: 0 };
  let level = { master: .8, sfx: 1, ambience: 1, hrtf: true, ...settings };
  const buffers = new Map(), stand = new Map(), live = new Set(), failed = new Set(), last = new Map();
  const place = { map: null, indoors: 0, playing: true, paused: false, hidden: false }, rooms = new Map();
  let hrtfCount = 0;
  const hrtfPool = [];
  let space = null, air = null;   // reverb input; the running ambient bed
  let guns = null, slaps, swing = 1;   // the gunfire bus, which ducks under a hit that matters; early reflections; which side a blade swings
  const leans = new Map();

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
      guns = ctx.createGain(); guns.gain.value = 1; guns.connect(out);
      aim(); environment();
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
  /** True once a clip has a decoded recording, so a caller can prefer it to a stand-in of its own. */
  const has = name => (info?.clips?.[name]?.variants ?? [name]).some(file => buffers.has(file));
  function pick(name, take) {
    if (take && buffers.has(take)) return buffers.get(take);
    const all = (info?.clips?.[name]?.variants ?? [name]).filter(file => buffers.has(file));
    if (all.length) {   // never the same take twice in a row
      let i = Math.floor(random() * all.length) % all.length;
      if (all.length > 1 && last.get(name) === all[i]) i = (i + 1) % all.length;
      last.set(name, all[i]); return buffers.get(all[i]);
    }
    if (!stand.has(name)) stand.set(name, synth(ctx, name, random));
    return stand.get(name);
  }
  function release(v) {
    if (!live.delete(v)) return;
    try { v.src.onended = null; v.src.stop(); } catch { /* already over */ }
    for (const n of v.nodes) try { n.disconnect(); } catch { /* gone */ }
    if (v.hrtf) { hrtfCount--; hrtfPool.push(v.hrtf); }
    v.onRelease?.();
  }
  function makeRoom(rank) {
    if (live.size < limit) return true;
    let low;
    for (const v of live) if (!low || v.rank < low.rank) low = v;
    if (!low || low.rank > rank) return false;
    release(low);
    return true;
  }
  function track(src, rank, onRelease) {
    if (disposed || !makeRoom(rank)) return null;
    const voice = { src, rank, nodes:[src], onRelease };
    live.add(voice);
    src.onended = () => release(voice);
    return src.onended;
  }
  const far = p => { const at = p.pos ?? p; return Number.isFinite(at.x) && Number.isFinite(at.z) ? Math.hypot(at.x - ear.x, (Number.isFinite(at.y) ? at.y : ear.y) - ear.y, at.z - ear.z) : 0; };
  /** 0 in the open, 1 behind a wall. An explicit value wins over the `occlude` ray test. */
  function blocked(p, x, y, z, d) {
    if (typeof p.occluded === "boolean") return p.occluded ? 1 : 0;
    if (Number.isFinite(p.occlusion ?? p.occluded)) return clamp(p.occlusion ?? p.occluded, 0, 1);
    if (!occlude || d < 1.5) return 0;
    try { return clamp(Number(occlude(ear, { x, y, z })) || 0, 0, 1); } catch { return 0; }
  }
  /**
   * Plays one clip. Give pos (or x/y/z) for a sound in the world; leave it out, or pass self: true, for first person.
   * occluded: true (or occlusion: 0..1) puts it behind a wall. Returns true when something was scheduled.
   */
  function play(name, p = {}) {
    name = ALIAS[name] ?? name;
    if (disposed || !Object.hasOwn(FALLBACK, name) || level.master * level.sfx <= 0) return false;
    const { volume = 1, pitch = 1, spread = .04, delay = 0, range = 140, bright = 20000, pan = 0, keep = 1 } = p, own = !!(p.self ?? p.own), { x, y, z } = p.pos ?? p;
    let voice;
    try {
      const spatial = !own && Number.isFinite(x) && Number.isFinite(z), py = Number.isFinite(y) ? y : ear.y;
      const real = spatial ? far(p) : 0, d = own ? 0 : Number.isFinite(p.distance) ? p.distance : real;
      const step = name.startsWith("step_"), minor = name === "gear_rustle" || name === "shell_casing" || name.endsWith("_tail");
      if ((name === "gear_rustle" && d > 18) || (step && d > 28) || d >= range || !connect()) return false;
      const wall = own || minor || d > 65 ? 0 : blocked(p, x, py, z, d);
      const strength = volume * (LEVEL[name] ?? 1) * (1 - .42 * wall), gain = strength * attenuation(d, range);
      if (!(gain > .002)) return false;
      const rank = gain * keep * (minor ? .35 : 1);
      if (!makeRoom(rank)) return false;
      const cut = CUTS[name], whole = cut && buffers.get(cut[0]);
      const src = ctx.createBufferSource(), amp = ctx.createGain(), nodes = [src, amp]; src.buffer = whole || pick(name, p.take);
      let lean;
      if (MICRO.has(name)) { const side = -(leans.get(name) ?? -1); leans.set(name, side); lean = side * (.03 + random() * .02); }
      else lean = (random() * 2 - 1) * spread;
      src.playbackRate.value = clamp(pitch * (1 + lean), .25, 4); src.connect(amp);
      let tail = amp, hz = Math.min(bright, cutoff(d, wall));
      // The outer ear shades what is behind you. HRTF alone leaves front and back easy to confuse.
      if (spatial && real > 1) hz *= 1 - .4 * clamp(-((x - ear.x) * look.x + (py - ear.y) * look.y + (z - ear.z) * look.z) / real, 0, 1);
      if (d > 4 || hz < 15000) { const low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = Math.min(hz, (ctx.sampleRate || 48000) * .48); low.Q.value = .4; tail.connect(low); tail = low; nodes.push(low); }
      const wet = dry.has(name) || !space ? 0 : (p.wet ?? 1) * WET[kindOf(name)] * Math.sqrt(attenuation(d, range)) * (own || d < REF ? .8 : 1);
      if (wet > .01) { const send = ctx.createGain(); send.gain.value = wet; tail.connect(send); send.connect(space); nodes.push(send); }   // before the panner: a room answers from everywhere
      // Fired in cover, a gun slaps back off the walls around you before the room itself answers.
      const gun = kindOf(name) === "gunfire", cover = gun && !name.endsWith("_tail") && (own || d < 18) ? place.indoors : 0;
      if (cover > .15 && (slaps ??= reflections(ctx, out))) { const send = ctx.createGain(); send.gain.value = .42 * cover * (own ? 1 : .6 * inverse(real)); tail.connect(send); send.connect(slaps.input); nodes.push(send); }
      let hrtf;
      if (spatial) {
        const important = step || name.endsWith("_fire") || name.startsWith("bullet_") || name === "frag_explode" || keep >= 2;
        const binaural = level.hrtf !== false && important && !minor && hrtfCount < 6 && Math.max(d, real) <= (step ? 18 : 32);
        const at = (binaural && hrtfPool.pop()) || ctx.createPanner();
        if (binaural) hrtf = at;
        at.panningModel = binaural ? "HRTF" : "equalpower"; at.distanceModel = "inverse"; at.refDistance = REF; at.rolloffFactor = ROLL; at.maxDistance = 10000;
        if (at.positionX) { at.positionX.value = x; at.positionY.value = py; at.positionZ.value = z; } else at.setPosition(x, py, z);
        tail.connect(at); tail = at; nodes.push(at); amp.gain.value = gain / inverse(real);   // the panner supplies the inverse part
      } else {
        amp.gain.value = gain;
        if (pan && ctx.createStereoPanner) { const side = ctx.createStereoPanner(); side.pan.value = pan; tail.connect(side); tail = side; nodes.push(side); }
      }
      tail.connect(gun ? guns : out);
      voice = { src, nodes, rank, hrtf };
      live.add(voice);
      if (hrtf) hrtfCount++;
      src.onended = () => release(voice);
      const when = ctx.currentTime + Math.max(0, delay);
      if (whole) src.start(when, cut[1], cut[2]); else src.start(when);
      return true;
    } catch { if (voice) release(voice); return false; }
  }

  /** Bass concussion under a close blast or a heavy rifle: a falling sine. Silent on a device without oscillators. */
  function punch(strength, { from = 90, to = 34, length = .25, delay = 0 } = {}) {
    if (disposed || !(strength > .02) || level.master * level.sfx <= 0 || !connect() || !ctx.createOscillator || !makeRoom(strength)) return false;
    let voice;
    try {
      const src = ctx.createOscillator(), amp = ctx.createGain(), when = ctx.currentTime + Math.max(0, delay);
      voice = { src, nodes: [src, amp], rank: strength }; live.add(voice); src.onended = () => release(voice);
      src.type = "sine"; src.frequency.value = from; amp.gain.value = 0;
      src.frequency.setValueAtTime(from, when); src.frequency.exponentialRampToValueAtTime(to, when + length);
      amp.gain.setValueAtTime(0, when); amp.gain.linearRampToValueAtTime(Math.min(.8, strength), when + .006); amp.gain.exponentialRampToValueAtTime(.001, when + length);
      src.connect(amp); amp.connect(out); src.start(when); src.stop(when + length + .02);
      return true;
    } catch { if (voice) release(voice); return false; }
  }
  /** Gunfire steps back for a tenth of a second, so a headshot, a kill or breaking armour reads through it. */
  function duck() {
    const gain = guns?.gain;
    if (!gain?.setTargetAtTime) return;
    gain.setTargetAtTime(.6, ctx.currentTime, .004); gain.setTargetAtTime(1, ctx.currentTime + .09, .06);
  }
  /** What a blast adds with distance: close, a crack and a concussion you feel; far, a late rolling rumble. */
  function blast(p, size) {
    const d = p.distance ?? far(p), dulled = 1 - .5 * clamp(Number(p.occlusion) || 0, 0, 1);
    if (d < 40) punch(.62 * size * (1 - d / 40) * dulled, { from: 84, to: 27, length: .34 + .18 * size });
    if (d < 24) play("blast_crack", { ...p, own: false, volume: .8 * (1 - d / 32), range: 40, spread: .06, keep: 2.5 });
    if (d > 40) play("blast_rumble", { ...p, own: false, distance: d * .45, volume: .42 * size * clamp((d - 40) / 45, 0, 1), delay: Math.min(.5, d / 343), range: 220, spread: .06, keep: 2, wet: 1.4 });
  }

  /** A gunshot: a dry crack close up that gives way to a low rolling boom with range, then the action working. */
  function fire(weapon, p = {}) {
    const own = !!(p.self ?? p.own), id = Object.hasOwn(GUN_SFX, weapon) ? weapon : "bx14";
    const muffled = p.quiet || id === "nightjar", [name, tune, tail] = muffled ? [LIGHT.has(id) ? "suppressed_fire" : "suppressed_rifle_fire", 1] : GUN_SFX[id];
    const range = muffled ? 45 : 200, d = own ? 0 : p.distance ?? far(p), away = tail ? clamp((d - 18) / 45, 0, 1) : 0;
    const ok = play(name, { ...p, volume: (p.volume ?? 1) * (1 - .55 * away), pitch: tune, spread: .025, range, keep: 1.5 });
    if (away) play(tail, { ...p, distance: d * .45, volume: .3 * away, delay: Math.min(.4, d / 343), range, spread: .06, wet: 1.4 });
    const heft = muffled || !ok || d >= 45 ? 0 : HEAVY[id] ?? 0;
    if (heft) {
      punch(.34 * heft * (1 - d / 45) * (p.volume ?? 1) * (1 - .5 * clamp(Number(p.occlusion) || 0, 0, 1)), { from: 112, to: 40, length: .1 + .1 * heft });
      // Someone else's round cracks past before its report means much; your own is already a crack.
      if (!own && d > 10) play("shot_crack", { ...p, volume: .6 * heft * clamp((d - 10) / 10, 0, 1), range: 60, spread: .07, keep: 2 });
    }
    const act = ACTION[id];
    if (act && (own || d < 22)) play(act[0], { ...p, delay: act[1], pitch: act[2], volume: own ? .9 : .8, range: 26, spread: .02, keep: 2 });
    if (own && !p.brass && id !== "gl40") play("shell_casing", { self: true, delay: (act?.[1] ?? .12) + .26 + random() * .1, volume: .55, pitch: /shotgun/.test(name) ? .62 : 1, pan: .3, spread: .1 });
    return ok;
  }
  /** One foot landing. stance: crouch, ads, walk, run or sprint. Your own feet sit under everyone else's. */
  function playFootstep({ surface, stance = "walk", own = false, self = own, ...p } = {}) {
    const [loud, bright, range, pitch] = STANCES[stance] ?? STANCES.walk; foot = -foot;
    const jitter = 1 + (random() * 2 - 1) * .16, common = { ...p, self, range, keep: self ? .8 : 3, pan: self ? .1 * foot : 0 };
    const ok = play("step_" + ground(surface), { ...common, volume: loud * jitter * (self ? .5 : 1) * (p.volume ?? 1), bright: bright * (.85 + random() * .3), pitch: pitch * (1 + .025 * foot), spread: .08 });
    if (stance === "sprint" || (stance === "run" && foot > 0)) play("gear_rustle", { ...common, volume: (stance === "sprint" ? .8 : .45) * (self ? .6 : 1), range: 24, spread: .12, delay: .03, keep: 1 });
    return ok;
  }
  function playSlide({ surface, ...p } = {}) { play("gear_rustle", { ...p, range: 24 }); return play("slide_" + ground(surface), { range: 48, keep: 2, spread: .06, ...p }); }
  function playJump(p = {}) { play("gear_rustle", { ...p, volume: .6, range: 20, delay: .05 }); return play("jump_cloth", { range: 28, spread: .07, ...p }); }
  /** velocity: how fast the player was falling, m/s. A hop pats; a long drop thuds, crunches and shakes the kit. */
  function playLand({ surface, velocity = 5, ...p } = {}) {
    const hard = clamp((Math.abs(velocity) - 1) / 11, 0, 1), common = { ...p, range: 24 + 28 * hard, keep: 2 };
    play("step_" + ground(surface), { ...common, volume: .45 + .75 * hard, pitch: 1.02 - .2 * hard, spread: .07 });
    if (hard > .45) play("gear_rustle", { ...common, volume: hard, delay: .04 });
    return play("land_thud", { ...common, volume: .16 + 1.1 * hard ** 1.3, pitch: 1.12 - .3 * hard, bright: 2200 + 14000 * hard });
  }
  /** A round striking a surface (any map material, or "body"). */
  function playImpact({ surface, ...p } = {}) {
    const what = struck(surface);
    if ((what === "metal" || what === "concrete") && random() < .14) play("ricochet", { ...p, range: 45, spread: .18, delay: .01 });
    return play("impact_" + what, { range: 42, volume: .7, spread: .12, ...p });
  }
  /** A near miss at the point where the round passed. miss: metres from the ear. Subsonic rounds only whizz. */
  function playFlyby({ miss, supersonic = true, ...p } = {}) {
    const near = clamp(1 - (miss ?? far(p)) / 5, .25, 1), at = { ...p, occlusion: 0, range: 30, keep: 3 };
    if (supersonic) play("bullet_snap", { ...at, volume: .4 + .6 * near, spread: .1 });
    return play("bullet_whiz", { ...at, volume: .55 + .45 * near, spread: .16, delay: supersonic ? .004 : 0 });
  }
  /** Your shot landed. zone: "lower" thuds, "upper" ticks, "head" rings the helmet, "blast" crunches armour. Always first person. */
  function playHitConfirm(zone = "upper", { volume = 1 } = {}) {
    const name = Object.hasOwn(ZONE, zone ?? "") ? ZONE[zone] : ZONE.upper;
    // The dink rides on top of the head hit, recorded or not.
    if (name === ZONE.head) { duck(); play("helmet_ping", { self: true, volume, spread: .008, keep: 5 }); }
    return play(name, { self: true, volume: volume * FEEL[name], spread: .015, keep: 5 });
  }
  /** Your shot killed. streak: 1, 2, 3, 4 or more; each step rings higher. Left out, quick kills are counted here. */
  function playKillConfirm({ headshot = false, streak, delay = .04 } = {}) {
    const now = ctx?.currentTime ?? 0; chain = streak ?? (now - lastKill < CHAIN ? chain + 1 : 1); lastKill = now;
    const step = CLIMB[clamp(Math.floor(chain) || 1, 1, CLIMB.length) - 1];
    duck();
    play("kill_snap", { self: true, spread: 0, delay, volume: headshot ? .85 : .5, keep: 5 });   // kill_confirm brings a punch of its own
    return play(headshot ? "kill_headshot" : "kill_confirm", { self: true, pitch: 2 ** (step / 12), spread: 0, delay, keep: 6 });   // just behind the hit, so both read
  }
  /** A medal, an unlock or a promotion. False until its recording is in, so the caller can play its own. */
  function playAward(kind) {
    const name = "cod_" + kind;
    return Object.hasOwn(RECORDED, name) && has(name) && play(name, { self: true, spread: 0, keep: 6 });
  }
  /** Your round on a hull, or with broke: true the hull giving way, which rings lower and louder. */
  function playArmor({ broke = false } = {}) {
    duck(); if (broke) punch(.3, { from: 130, to: 52, length: .16 });
    return play("armor_shatter", { self: true, volume: broke ? 1 : .6, pitch: broke ? .8 : 1, spread: .05, keep: broke ? 6 : 4 });
  }
  /** You were hit: a dull thud from the shooter's side, with the crack of armour on top when it was heavy. */
  function playIncoming({ x, z, damage = 25 } = {}) {
    const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz), hard = clamp(damage / 70, .2, 1);
    // Heard close by, but on the right side: the gun itself already tells the distance.
    const at = d > .4 ? { x: ear.x + dx / d * 2.4, y: ear.y - .25, z: ear.z + dz / d * 2.4, occlusion: 0, spread: .06 } : { self: true };
    play("body_impact", { ...at, volume: .55 + .25 * hard, keep: 3 });
    if (damage >= 34) { duck(); play("armor_crack", { ...at, volume: .55 + .45 * hard, delay: .005, keep: 4 }); }
    return play("hit_taken", { ...at, volume: .55 + .45 * hard, keep: 5 });
  }
  /** The grav-chute opens, is let go or touches down. Yours sits right above you; others carry about as far as a sprint. */
  function playChute(phase, p = {}) {
    const name = phase === "open" ? "chute_open" : phase === "land" ? "chute_land" : "chute_cut";
    return play(name, { ...p, volume: (p.own ? .62 : .8) * (p.volume ?? 1), range: 60, spread: .04, keep: p.own ? 3 : 1.5 });
  }
  /** The warmup's countdown: step 0, 1 and 2 chime for 3, 2 and 1, each a tone higher, and "deploy" lets go. */
  function playCountdown(step) {
    if (step === "deploy") return play("warmup_deploy", { self: true, volume: .75, spread: 0, keep: 4 });
    return play("warmup_tick", { self: true, volume: .7, pitch: 2 ** (clamp(step || 0, 0, 2) / 12), spread: 0, keep: 4 });
  }
  const stanceOf = loud => loud < .35 ? "crouch" : loud < .7 ? "walk" : loud < .9 ? "run" : "sprint";
  const step = (surface, p = {}) => playFootstep({ ...p, surface, stance: p.stance ?? stanceOf(p.loud ?? .6) });

  /** Speaks the same events as createSound().event. Returns false for anything it has no recording for. */
  function event(e, at = {}) {
    if (!e || disposed) return false;
    const me = at.localId ?? at.me?.id ?? 0, own = e.own ?? at.own ?? e.id === me, who = at.list?.[e.id] ?? at.player, mat = e.mat ?? at.mat, surface = at.surfaces?.[mat] ?? mat;
    const p = { own, x: e.ox ?? e.x ?? who?.x ?? at.x, y: e.oy ?? e.y ?? who?.y ?? at.y, z: e.oz ?? e.z ?? who?.z ?? at.z, distance: e.distance ?? at.distance, occlusion: e.occlusion ?? at.occlusion, quiet: e.quiet };
    if (own || p.distance === undefined) delete p.distance;
    switch (e.type) {
      case "fire": {
        let marks = 0;
        for (const r of e.rays ?? []) if (r.kind === "wall" && marks < 2 && far(r) < 34) { marks++; playImpact({ x: r.x, y: r.y, z: r.z, surface: at.surfaces?.[r.mat] ?? r.mat, volume: own ? .45 : .7, delay: .02 * marks }); }
        return fire(e.weapon, p);
      }
      case "step": return step(surface, { ...p, loud: e.loud ?? .6, stance: e.stance });
      case "whizz": return playFlyby({ x: p.x, y: p.y, z: p.z, supersonic: !e.quiet });
      case "impact": return playImpact({ ...p, own: false, surface });
      case "clink": return play("frag_bounce", { ...p, own: false, take: BOUNCE[struck(surface)] ?? "frag_bounce", volume: clamp(e.force ?? 1, .15, 1), range: 40, spread: .12, keep: 3 });
      case "hit": case "mannequin": {
        if (e.target !== undefined && e.target === me) return playIncoming({ x: e.fx, z: e.fz, damage: e.damage });
        if (own) return playHitConfirm(EXPLOSIVE.has(e.how) ? "blast" : e.zone === "head" || e.head ? "head" : e.zone);
        return Number.isFinite(e.x) ? play("body_impact", { ...p, range: 40 }) : false;
      }
      case "armor": return own ? playArmor() : false;
      case "kill": return own && !e.self ? playKillConfirm({ headshot: !!(e.head || e.zone === "head"), streak: e.multi }) : false;
      case "reload":
        if (e.weapon === "gl40") return play(e.phase === "start" ? "gl40_open" : e.phase === "shell" ? "gl40_round" : "gl40_close", { ...p, range: 34, keep: 3 });
        // Your own hands work a little to the right of centre, clear of the reports.
        return play(e.phase === "shell" ? "shotgun_shell" : e.phase === "start" ? (at.shell ? "bolt_rack" : "mag_out") : e.phase === "stop" ? (at.shell ? "shotgun_pump" : "bolt_rack") : "mag_in", { ...p, range: 30, keep: 3, pan: own ? .16 : 0 });
      case "dry": return play("dry_fire", { ...p, range: 20 });
      case "swap": play("gear_rustle", { ...p, range: 18 }); if (e.weapon === "knife") return play("blade_draw", { ...p, range: 24 }); return play("bolt_rack", { ...p, volume: .5, pitch: 1.15, range: 22 });
      case "slide": return playSlide({ ...p, surface });
      case "jump": return playJump(p);
      case "land": return playLand({ ...p, surface, velocity: e.force ?? 7 });
      case "mantle": play("jump_cloth", { ...p, range: 28 }); return play("land_thud", { ...p, volume: .5, delay: .12, range: 30 });
      case "slash": case "melee": {
        // Your swings cross the stereo field, one way and then the other.
        const pan = own ? (swing = -swing) * .14 : 0;
        if (e.nx !== undefined) play("blade_clash", { ...p, range: 36, pan });
        return play("knife_slash", { ...p, range: 30, pan });
      }
      case "explode":
        if (e.kind === "vehicle" && e.owner === me) playArmor({ broke: true });
        if (e.kind === "flash") return play("flash_pop", { ...p, own: false, range: 160 });
        if (e.kind === "smoke") return play("smoke_hiss", { ...p, own: false, range: 60 });
        blast(p, e.kind === "vehicle" ? 1.25 : e.kind === "gl40" ? .8 : 1);
        return play("frag_explode", { ...p, own: false, range: 220, keep: 3, wet: 1.6, pitch: e.kind === "gl40" ? 1.16 : 1 });
      case "unlock": case "medal": case "rankup": return own ? playAward(e.type) : false;
      case "chute": return playChute(e.phase, p);
      case "flashed": return play("flash_ring", { own: true, spread: 0, volume: e.strength ?? 1 });
      default: return false;
    }
  }

  function aim() {
    const l = ctx?.listener; if (!l) return;
    if (l.positionX) {
      l.positionX.value = ear.x; l.positionY.value = ear.y; l.positionZ.value = ear.z;
      l.forwardX.value = look.x; l.forwardY.value = look.y; l.forwardZ.value = look.z; l.upX.value = head.x; l.upY.value = head.y; l.upZ.value = head.z;
    } else if (l.setPosition) { l.setPosition(ear.x, ear.y, ear.z); l.setOrientation(look.x, look.y, look.z, head.x, head.y, head.z); }   // Firefox
  }
  /** Three.js vectors or plain {x, y, z}. Call once a frame with the camera. */
  function updateListener(pos, forward, up) {
    const good = v => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
    if (good(pos)) { ear.x = pos.x; ear.y = pos.y; ear.z = pos.z; }
    if (good(forward)) { const n = Math.hypot(forward.x, forward.y, forward.z) || 1; look.x = forward.x / n; look.y = forward.y / n; look.z = forward.z / n; }
    if (good(up)) { head.x = up.x; head.y = up.y; head.z = up.z; }
    aim();
  }
  function listener(x, y, z, yaw = 0, pitch = 0) {
    const c = Math.cos(pitch), s = Math.sin(pitch), a = Math.sin(yaw), b = Math.cos(yaw);
    updateListener({ x, y, z }, { x: -a * c, y: s, z: -b * c }, { x: a * s, y: c, z: b * s });
  }

  // Spaces ---------------------------------------------------------------------
  const glide = (param, to, time) => param.setTargetAtTime ? param.setTargetAtTime(to, ctx.currentTime, time) : param.value = to;
  /** One convolver per space, fed through a gate. Closing a gate lets the old space ring out, so a doorway never clicks. */
  function room(key, spec) {
    if (rooms.has(key)) return rooms.get(key);
    const gate = ctx.createGain(), verb = ctx.createConvolver(), wet = ctx.createGain(); gate.gain.value = 0; wet.gain.value = spec.wet; verb.buffer = impulse(ctx, spec, random);
    space.connect(gate); gate.connect(verb); verb.connect(wet); wet.connect(out); rooms.set(key, gate); return gate;
  }
  function environment() {
    const spec = ENVIRONMENTS[place.map]; if (!ctx || !spec || !ctx.createConvolver) return;
    try {
      space ??= ctx.createGain(); const a = place.indoors * Math.PI / 2, open = room(place.map + ":out", spec.outdoors), shut = room(place.map + ":in", spec.indoors);
      for (const gate of rooms.values()) glide(gate.gain, gate === open ? Math.cos(a) : gate === shut ? Math.sin(a) : 0, .12);
      if (air?.map !== place.map) {
        if (air) { glide(air.gain.gain, 0, .25); try { air.src.stop(ctx.currentTime + 1.5); air.rain?.stop(ctx.currentTime + 1.5); } catch { /* stopped */ } air = null; }
        const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gain = ctx.createGain(); src.buffer = bed(ctx, spec.bed, random); src.loop = true; low.type = "lowpass"; low.Q.value = .3; low.frequency.value = 16000; gain.gain.value = 0;
        src.connect(low); low.connect(gain); gain.connect(out); src.start(); air = { map: place.map, src, low, gain };
      }
      shower(); breeze();
    } catch { /* no reverb on this device: everything still plays dry */ }
  }
  /** Night rain over the wet city maps, only when asked for with rain: true. It runs through the air's own filter and level. */
  function shower() {
    if (!air || (level.rain === true && !!ENVIRONMENTS[air.map].rain) === !!air.rain) return;
    if (air.rain) { try { air.rain.stop(); air.rain.disconnect(); } catch { /* stopped */ } air.rain = null; return; }
    const src = ctx.createBufferSource(); src.buffer = bed(ctx, "rain", random); src.loop = true; src.connect(air.low); src.start(); air.rain = src;
  }
  function breeze() {
    if (!air) return; const on = place.playing && !place.paused && !place.hidden;
    glide(air.gain.gain, on ? level.ambience * (1 - .62 * place.indoors) : 0, on ? .5 : .06); glide(air.low.frequency, 16000 * (700 / 16000) ** place.indoors, .2);
  }
  /** mapId: testsite, depot or skydeck; undefined keeps the current one. indoors: true, false, or 0..1 through a doorway. */
  function setEnvironment(mapId, indoors = place.indoors) {
    const map = mapId === undefined ? place.map : Object.hasOwn(ENVIRONMENTS, mapId) ? mapId : "testsite", inside = clamp(Number(indoors) || 0, 0, 1);
    if (disposed || !map || (map === place.map && Math.abs(inside - place.indoors) < .02 && (air || !ctx))) return;
    place.map = map; place.indoors = inside; if (context) connect(); environment();
  }
  /** Silences the ambient bed while the game is paused. Hiding or leaving the tab does the same by itself. */
  function setPaused(on) { place.paused = !!on; if (ctx) breeze(); }
  function setAmbience(on) { place.playing = !!on; if (ctx) breeze(); }
  const page = globalThis.document, hidden = on => () => { place.hidden = on ?? page.visibilityState === "hidden"; if (ctx) breeze(); }, watch = page?.addEventListener ? [[page, "visibilitychange", hidden()], [globalThis, "blur", hidden(true)], [globalThis, "focus", hidden(false)]] : [];
  for (const [target, type, fn] of watch) target.addEventListener?.(type, fn);

  function configure(next = {}) { level = { ...level, ...next }; if (out) { glide(out.gain, level.master * level.sfx, .012); try { shower(); } catch { /* no loop on this device */ } breeze(); } }
  async function resume() { if (connect()?.state === "suspended") await ctx.resume().catch(() => {}); }
  const stats = () => ({ loaded: buffers.size, failed: [...failed], voices: live.size, hrtf: hrtfCount, ready: buffers.size > 0, map: place.map, indoors: place.indoors });
  function dispose() {
    if (disposed) return; disposed = true;
    for (const [target, type, fn] of watch) target.removeEventListener?.(type, fn);
    for (const v of [...live]) release(v); hrtfPool.length = 0; for (const n of [guns, ...slaps?.nodes ?? []]) try { n?.disconnect(); } catch { /* gone */ } guns = slaps = null; try { air?.src.stop(); air?.rain?.stop(); } catch { /* stopped */ } air = null; rooms.clear(); buffers.clear(); stand.clear();
    try { out?.disconnect(); if (owned) ctx?.close?.()?.catch?.(() => {}); } catch { /* closed */ }
  }
  return { preload, track, play, fire, step, playFootstep, playSlide, playJump, playLand, playImpact, playFlyby, playIncoming, playHitConfirm, playKillConfirm, playArmor, playAward, playChute, playCountdown, has, event, listener, updateListener, setEnvironment, setPaused, setAmbience, configure, resume, stats, dispose, get ready() { return buffers.size > 0; } };
}

/**
 * Lays the recorded bank over the procedural sound object without changing its API; the bank's own calls are added.
 * Until the first clip has loaded, and for cues with no recording, the original plays.
 */
export function withSfxBank(sound, bank, { surfaces, shellReload } = {}) {
  const context = (e, at) => ({ ...at, surfaces, shell: shellReload?.(e.weapon) ?? false });
  const { playFootstep, playSlide, playJump, playLand, playImpact, playFlyby, playHitConfirm, playKillConfirm, updateListener, setEnvironment, setPaused } = bank;
  return {
    ...sound, playFootstep, playSlide, playJump, playLand, playImpact, playFlyby, playHitConfirm, playKillConfirm, updateListener, setEnvironment, setPaused,
    listener(...a) { sound.listener(...a); bank.listener(...a); },
    configure(next) { sound.configure(next); bank.configure(next); },
    ambience(lobby) { sound.ambience(lobby); bank.setAmbience(!lobby); },   // the menu has its own music
    async resume() { await Promise.all([sound.resume(), bank.resume()]); if (!bank.ready) bank.preload(); },
    event(e, at) { if (at?.indoor !== undefined) bank.setEnvironment(undefined, at.indoor); if (!bank.ready || (!bank.event(e, context(e, at)) && !recorded.has(e.type))) sound.event(e, at); },
    fire(id, p) { if (bank.ready) bank.fire(id, p); else sound.fire(id, p); },
    step(e = {}) { if (bank.ready) bank.step(surfaces?.[e.mat] ?? e.mat, e); else sound.step(e); },
    dispose() { sound.dispose(); bank.dispose(); },
  };
}
