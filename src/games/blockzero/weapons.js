// Weapon and attachment data shared by the simulation, HUD, audio, Gunsmith and
// the multiplayer server. Pure data and maths: no Three.js, no DOM.

// Every gun in the game. Append only: saved spray patterns and tests index it.
export const GUNS = ["bx14", "koi9", "breach12", "longbow", "m9", "vectors", "sunbird", "scout", "magnum", "tern", "osprey", "wasp", "nightjar", "gale12", "heron", "gl40", "kestrel77", "pulse99"];
// Wire order: the index is the weapon id in C2S_LOADOUT, snapshots, shots and saved
// builds. The combat knife has held 15 since the first release, so guns go on at 16.
export const WEAPON_ORDER = [...GUNS.slice(0, 15), "knife", ...GUNS.slice(15)];
export const wireId = id => WEAPON_ORDER.indexOf(id);
/** The gun behind a wire id; undefined for the knife and for anything unknown. */
export const gunAt = index => GUNS.includes(WEAPON_ORDER[index]) ? WEAPON_ORDER[index] : undefined;
export const CLASSES = {
  ar: { name: "Assault rifles", short: "AR" }, smg: { name: "Submachine guns", short: "SMG" }, sg: { name: "Shotguns", short: "SG" },
  mk: { name: "Marksman rifles", short: "MK" },
  hvy: { name: "Special / Heavy", short: "HVY" }, side: { name: "Sidearms", short: "Side" },
};

// Damage has three zones: head, upper body (chest, arms, belly) and lower body
// (hips, legs). recoil.path is the learnable sideways pattern, one letter per
// shot: a is hard left, d is straight, g is hard right. It loops after its end.
const gun = o => ({
  pellets: 1, auto: true, burst: 0, falloff: [22, 48], minDamage: 0.7, move: 1, adsMove: 0.66, sprintOut: 0.14, equip: 0.42, steady: 1, shellReload: false, ...o,
});
export const WEAPONS = {
  // Assault rifles
  bx14: gun({ name: "BX-14", class: "ar", note: "Balanced and steady at any range", rpm: 700, head: 60, damage: 28, lower: 17, mag: 30, reserve: 150, reload: 2.05, empty: 2.45, ads: 0.2, adsFov: 0.78, hip: 2.4, aim: 0.16, bloom: 0.3, falloff: [24, 52], optic: "holo", recoil: { pitch: 0.6, yaw: 0.3, climb: 0.5, recover: 9, path: "dddeeefeedccbbccdee" } }),
  sunbird: gun({ name: "Sunbird-47", class: "ar", note: "Hits hard, climbs hard. Tap or burst it", rpm: 545, head: 85, damage: 34, lower: 20, mag: 30, reserve: 120, reload: 2.3, empty: 2.75, ads: 0.24, adsFov: 0.8, hip: 2.9, aim: 0.2, bloom: 0.42, falloff: [22, 56], minDamage: 0.72, move: 0.97, adsMove: 0.6, sprintOut: 0.17, equip: 0.5, optic: "iron", recoil: { pitch: 1.0, yaw: 0.52, climb: 0.62, recover: 8, path: "ddddccbbbcdeffggfedcb" } }),
  tern: gun({ name: "Tern-5", class: "ar", note: "Three-round burst. Aim high for a one-burst kill", rpm: 960, head: 68, damage: 31, lower: 19, auto: false, burst: 3, burstDelay: 0.2, mag: 30, reserve: 150, reload: 2.15, empty: 2.5, ads: 0.21, adsFov: 0.74, hip: 2.6, aim: 0.1, bloom: 0.16, falloff: [30, 60], minDamage: 0.75, optic: "holo", recoil: { pitch: 0.44, yaw: 0.2, climb: 0.3, recover: 11, path: "dedcde" } }),
  osprey: gun({ name: "Osprey-7", class: "ar", note: "Slow, heavy rounds for long lanes", rpm: 400, head: 95, damage: 45, lower: 27, mag: 20, reserve: 100, reload: 2.4, empty: 2.85, ads: 0.26, adsFov: 0.72, hip: 3.3, aim: 0.1, bloom: 0.5, falloff: [38, 80], minDamage: 0.78, move: 0.95, adsMove: 0.56, sprintOut: 0.18, equip: 0.52, optic: "reflex", recoil: { pitch: 1.45, yaw: 0.5, climb: 0.45, recover: 7.5, path: "dcedbfdce" } }),
  // Submachine guns
  koi9: gun({ name: "Koi-9", class: "smg", note: "Fastest on its feet, melts up close", rpm: 920, head: 48, damage: 22, lower: 14, mag: 36, reserve: 180, reload: 1.75, empty: 2.1, ads: 0.14, adsFov: 0.84, hip: 1.6, aim: 0.36, bloom: 0.18, falloff: [12, 30], minDamage: 0.6, move: 1.06, adsMove: 0.82, sprintOut: 0.08, equip: 0.34, optic: "iron", recoil: { pitch: 0.4, yaw: 0.34, climb: 0.42, recover: 11, path: "ddeeddccdeefedcbcd" } }),
  wasp: gun({ name: "Wasp .45", class: "smg", note: "Heavy pistol rounds, very low kick", rpm: 640, head: 64, damage: 30, lower: 18, mag: 25, reserve: 150, reload: 1.85, empty: 2.2, ads: 0.16, adsFov: 0.83, hip: 1.8, aim: 0.26, bloom: 0.2, falloff: [14, 34], minDamage: 0.62, move: 1.04, adsMove: 0.8, sprintOut: 0.09, equip: 0.36, optic: "holo", recoil: { pitch: 0.46, yaw: 0.22, climb: 0.35, recover: 11, path: "dddedcdd" } }),
  nightjar: gun({ name: "Nightjar", class: "smg", note: "Built-in suppressor. Never pings the radar", rpm: 760, head: 58, damage: 26, lower: 16, mag: 20, reserve: 140, reload: 1.8, empty: 2.15, ads: 0.17, adsFov: 0.78, hip: 2.0, aim: 0.2, bloom: 0.22, falloff: [15, 36], minDamage: 0.66, move: 1.03, adsMove: 0.78, sprintOut: 0.1, equip: 0.38, quiet: true, optic: "iron", recoil: { pitch: 0.5, yaw: 0.26, climb: 0.4, recover: 10, path: "ddeedcbccde" } }),
  // Shotguns
  breach12: gun({ name: "Breach-12", class: "sg", note: "Pump. One clean blast inside nine metres", rpm: 84, head: 40, damage: 20, lower: 12, pellets: 8, auto: false, mag: 6, reserve: 36, reload: 0.5, empty: 0.5, reloadStart: 0.36, reloadEnd: 0.4, shellReload: true, ads: 0.18, adsFov: 0.88, hip: 2.7, aim: 1.9, bloom: 0, falloff: [9, 23], minDamage: 0.36, adsMove: 0.78, sprintOut: 0.13, steady: 0.3, optic: "iron", recoil: { pitch: 3.2, yaw: 0.7, climb: 0.3, recover: 6.5, path: "de" } }),
  gale12: gun({ name: "Gale-12", class: "sg", note: "Semi-auto. Two quick shells, wider spread", rpm: 225, head: 30, damage: 14, lower: 9, pellets: 8, auto: false, mag: 7, reserve: 42, reload: 0.44, empty: 0.44, reloadStart: 0.34, reloadEnd: 0.36, shellReload: true, ads: 0.19, adsFov: 0.88, hip: 3.2, aim: 2.4, bloom: 0.3, falloff: [8, 20], minDamage: 0.32, move: 1.02, adsMove: 0.78, sprintOut: 0.13, steady: 0.3, optic: "iron", recoil: { pitch: 2.4, yaw: 0.8, climb: 0.3, recover: 7, path: "dfb" } }),
  // Marksman rifles
  longbow: gun({ name: "Longbow", class: "mk", note: "Bolt action. Head or chest, one round", rpm: 48, head: 220, damage: 105, lower: 62, auto: false, mag: 5, reserve: 30, reload: 2.6, empty: 2.95, ads: 0.34, adsFov: 0.27, hip: 5.6, aim: 0.012, bloom: 0, falloff: [80, 160], minDamage: 0.9, move: 0.93, adsMove: 0.45, sprintOut: 0.22, equip: 0.62, steady: 2.6, optic: "scope", scoped: true, recoil: { pitch: 3.4, yaw: 0.6, climb: 0.2, recover: 5, path: "dce" } }),
  scout: gun({ name: "Scout MK-II", class: "mk", note: "Light bolt action you can run with", rpm: 88, head: 190, damage: 90, lower: 54, auto: false, mag: 8, reserve: 40, reload: 2.1, empty: 2.5, ads: 0.2, adsFov: 0.36, hip: 4.2, aim: 0.02, bloom: 0, falloff: [70, 150], minDamage: 0.84, move: 1.05, adsMove: 0.78, sprintOut: 0.15, equip: 0.46, steady: 1.7, optic: "scope", scoped: true, recoil: { pitch: 2.3, yaw: 0.5, climb: 0.2, recover: 6.5, path: "ded" } }),
  heron: gun({ name: "Heron DMR", class: "mk", note: "Semi-auto. Two chest hits at midrange", rpm: 270, head: 112, damage: 52, lower: 32, auto: false, mag: 12, reserve: 72, reload: 2.2, empty: 2.6, ads: 0.26, adsFov: 0.5, hip: 4.4, aim: 0.03, bloom: 0.55, falloff: [55, 120], minDamage: 0.84, move: 0.97, adsMove: 0.58, sprintOut: 0.18, equip: 0.52, steady: 1.8, optic: "reflex", recoil: { pitch: 1.9, yaw: 0.5, climb: 0.4, recover: 7, path: "dcedf" } }),
  kestrel77: gun({ name: "Kestrel-77", class: "mk", note: "Rail-guided semi-auto. Two chest hits, flat to 70 metres", rpm: 310, head: 132, damage: 58, lower: 36, auto: false, mag: 16, reserve: 96, reload: 2.15, empty: 2.5, ads: 0.24, adsFov: 0.46, hip: 4.5, aim: 0.024, bloom: 0.48, falloff: [68, 155], minDamage: 0.86, move: 0.96, adsMove: 0.56, sprintOut: 0.18, equip: 0.52, steady: 1.8, optic: "acog", recoil: { pitch: 1.6, yaw: 0.3, climb: 0.32, recover: 8, path: "ddedcd" } }),
  // Special / Heavy. The round is a projectile, so `launcher` replaces hitscan damage:
  // a direct hit deals `direct`, the blast falls from there to `edge` at `radius`.
  gl40: gun({ name: "Valkyrie GL-40", class: "hvy", note: "Three 40 mm rounds. Lead the arc, mind the blast", rpm: 72, head: 145, damage: 145, lower: 145, auto: false, mag: 3, reserve: 6, reload: 0.62, empty: 0.62, reloadStart: 0.52, reloadEnd: 0.5, shellReload: true, ads: 0.27, adsFov: 0.84, hip: 1.9, aim: 0.12, bloom: 0, falloff: [200, 201], minDamage: 1, move: 0.93, adsMove: 0.6, sprintOut: 0.19, equip: 0.56, optic: "iron", recoil: { pitch: 2.6, yaw: 0.6, climb: 0.2, recover: 6, path: "dec" },
    launcher: { speed: 34, gravity: 9.5, radius: 4.6, inner: 0, direct: 145, damage: 145, edge: 25, arm: 0.1, dud: 0.5, bounce: 0.38, life: 5 } }),
  pulse99: gun({ name: "Pulse-99", class: "hvy", note: "65-round drum. Pin a doorway and keep it pinned", rpm: 680, head: 62, damage: 30, lower: 19, mag: 65, reserve: 195, reload: 3.1, empty: 3.55, ads: 0.29, adsFov: 0.78, hip: 3.3, aim: 0.18, bloom: 0.24, falloff: [34, 82], minDamage: 0.76, move: 0.91, adsMove: 0.52, sprintOut: 0.21, equip: 0.64, steady: 1.2, optic: "holo", recoil: { pitch: 0.56, yaw: 0.2, climb: 0.42, recover: 9, path: "dddeeddccdd" } }),
  // Sidearms
  m9: gun({ name: "M9 Bento", class: "side", note: "Always ready, instant to draw", rpm: 450, head: 70, damage: 32, lower: 20, auto: false, mag: 15, reserve: 75, reload: 1.3, empty: 1.55, ads: 0.12, adsFov: 0.88, hip: 1.8, aim: 0.24, bloom: 0.42, falloff: [16, 34], minDamage: 0.62, move: 1.06, adsMove: 0.88, sprintOut: 0.07, equip: 0.18, optic: "iron", recoil: { pitch: 1.2, yaw: 0.36, climb: 0.35, recover: 12, path: "dedc" } }),
  vectors: gun({ name: "Vector-S", class: "side", note: "Pocket burst for tight corners", rpm: 1100, head: 42, damage: 19, lower: 12, auto: false, burst: 3, burstDelay: 0.18, mag: 24, reserve: 120, reload: 1.55, empty: 1.85, ads: 0.13, adsFov: 0.86, hip: 2.1, aim: 0.44, bloom: 0.18, falloff: [11, 26], minDamage: 0.58, move: 1.05, adsMove: 0.84, sprintOut: 0.08, equip: 0.22, optic: "iron", recoil: { pitch: 0.48, yaw: 0.36, climb: 0.45, recover: 12, path: "dfedbc" } }),
  magnum: gun({ name: "Magnum .50", class: "side", note: "Seven huge rounds. Make them count", rpm: 220, head: 135, damage: 54, lower: 32, auto: false, mag: 7, reserve: 35, reload: 1.8, empty: 2.1, ads: 0.17, adsFov: 0.86, hip: 2.9, aim: 0.18, bloom: 1.1, falloff: [18, 42], minDamage: 0.64, move: 1.02, adsMove: 0.8, sprintOut: 0.1, equip: 0.28, steady: 1.3, optic: "iron", recoil: { pitch: 3.1, yaw: 0.7, climb: 0.3, recover: 8, path: "dec" } }),
};
for (const id of GUNS) WEAPONS[id].slot = WEAPONS[id].class === "side" ? "secondary" : "primary";
export const byClass = c => GUNS.filter(id => WEAPONS[id].class === c);
export const PRIMARIES = ["ar", "smg", "sg", "mk", "hvy"].flatMap(byClass), SECONDARIES = byClass("side");
export const FRAG = { fuse: 2.6, speed: 17, lift: 3.4, radius: 6.4, inner: 1.6, damage: 145, edge: 26.1, bounce: 0.42, count: 2, throwTime: 0.55, release: 0.28 };
/** Damage of a blast `distance` metres away: full inside `inner`, `edge` at `radius`, then nothing. */
export function blastAt({ radius, inner = 0, damage, edge }, distance) {
  if (distance > radius) return 0;
  return distance <= inner ? damage : damage - (damage - edge) * (distance - inner) / (radius - inner);
}
/** What a hit was dealt with: these get the amber marker instead of a zone. */
export const EXPLOSIVE = new Set(["frag", "gl40", "orbital", "vehicle"]);
export const MELEE = { damage: 60, back: 120, range: 2.15, time: 0.62, hit: 0.16, cone: 0.55 };

// Gunsmith -----------------------------------------------------------------
// The array index is the value packed for the server: three bits per slot.
export const SLOTS = ["optic", "muzzle", "underbarrel", "magazine"];
export const ATTACHMENTS = {
  optic: [
    { id: "iron", name: "Iron sights", note: "Fastest to raise", ads: 0.94 },
    { id: "holo", name: "Holo red-dot", note: "Clear centre dot", fov: 0.94 },
    { id: "reflex", name: "2× reflex", note: "Mid-range zoom", fov: 0.66, ads: 1.05 },
    { id: "scope", name: "Sniper scope", note: "Hold melee key to change zoom", fov: 0.36, ads: 1.22, scoped: true },
    { id: "acog", name: "ACOG 3×", note: "Fixed combat optic", ads: 1.12, fov: .49 },
  ],
  muzzle: [
    { id: "standard", name: "Standard", note: "No change" },
    { id: "suppressor", name: "Suppressor", note: "Quiet, off enemy radar", quiet: true, range: 0.88 },
    { id: "compensator", name: "Compensator", note: "−25% vertical recoil", vertical: 0.75 },
    { id: "brake", name: "Muzzle brake", note: "−15% recoil", recoil: .85 },
    { id: "heavy", name: "Heavy barrel", note: "+15% shell speed, −10% kick", velocity: 1.15, recoil: .9, only: ["gl40"] },
  ],
  underbarrel: [
    { id: "none", name: "None", note: "No change" },
    { id: "foregrip", name: "Vertical foregrip", note: "−20% recoil", recoil: 0.8 },
    { id: "angled", name: "Angled grip", note: "+25% aim speed", ads: 0.8 },
    { id: "laser", name: "Tactical laser", note: "+30% hip accuracy, visible beam", hip: 0.7, laser: true },
  ],
  magazine: [
    { id: "standard", name: "Standard", note: "No change" },
    { id: "extended", name: "Extended", note: "+35% rounds", mag: 1.35, reload: 1.06 },
    { id: "fast", name: "Fast mag", note: "−25% reload time", reload: 0.75 },
  ],
};
export const SPRINT = 7.9, WALK = 5.6;
// Fittings a gun cannot take. A Nightjar barrel is already a suppressor.
const shotgun = { optic: ["reflex", "scope", "acog"], muzzle: ["compensator"] }, pistol = { optic: ["scope", "reflex", "acog"], underbarrel: ["foregrip", "angled"] };
const deny = { breach12: shotgun, gale12: shotgun, m9: pistol, magnum: pistol, vectors: { optic: ["scope", "acog"] }, longbow: { underbarrel: ["laser"] }, scout: { underbarrel: ["laser"] }, heron: { underbarrel: ["laser"] }, kestrel77: { underbarrel: ["laser"] }, nightjar: { muzzle: ["suppressor", "compensator", "brake"] },
  gl40: { optic: ["scope", "acog"], muzzle: ["suppressor", "compensator", "brake"], magazine: ["extended"] } };

export const allows = (weapon, slot, id) => !deny[weapon]?.[slot]?.includes(id) && ATTACHMENTS[slot].some(a => a.id === id && (!a.only || a.only.includes(weapon)));
export function defaultBuild(weapon) {
  return { optic: WEAPONS[weapon].optic, muzzle: "standard", underbarrel: "none", magazine: "standard" };
}
export function cleanBuild(weapon, build = {}) {
  const base = defaultBuild(weapon);
  for (const slot of SLOTS) if (allows(weapon, slot, build?.[slot])) base[slot] = build[slot];
  return base;
}
export function packBuild(build) {
  return SLOTS.reduce((bits, slot, i) => bits | Math.max(0, ATTACHMENTS[slot].findIndex(a => a.id === build[slot])) << i * 3, 0);
}
export function unpackBuild(weapon, bits) {
  return cleanBuild(weapon, Object.fromEntries(SLOTS.map((slot, i) => [slot, ATTACHMENTS[slot][bits >> i * 3 & 7]?.id])));
}
export function defaultLoadout() {
  return { primary: "bx14", secondary: "m9", builds: Object.fromEntries([...PRIMARIES, ...SECONDARIES].map(id => [id, defaultBuild(id)])), camos: {} };
}
export function cleanLoadout(value = {}) {
  const base = defaultLoadout();
  if (PRIMARIES.includes(value?.primary)) base.primary = value.primary;
  if (SECONDARIES.includes(value?.secondary)) base.secondary = value.secondary;
  for (const id of Object.keys(base.builds)) {
    base.builds[id] = cleanBuild(id, value?.builds?.[id]);
    if (typeof value?.camos?.[id] === "string" && /^[a-z_]{2,24}$/.test(value.camos[id])) base.camos[id] = value.camos[id];
  }
  return base;
}

const cache = new Map();
/** Final stats for a weapon with a build. Results are frozen and cached. */
export function tune(id, build) {
  const fit = cleanBuild(id, build ?? defaultBuild(id)), key = id + packBuild(fit);
  if (cache.has(key)) return cache.get(key);
  const w = WEAPONS[id], s = structuredClone(w), part = slot => ATTACHMENTS[slot].find(a => a.id === fit[slot]);
  s.id = id; s.build = fit; s.quiet = Boolean(w.quiet); s.laser = false;
  const native = part("optic").id === w.optic;
  if (!native) { s.adsFov = part("optic").fov ?? Math.max(0.84, w.adsFov); s.scoped = Boolean(part("optic").scoped); }
  for (const slot of SLOTS) {
    const a = part(slot);
    if (a.ads && !(slot === "optic" && native)) s.ads *= a.ads;
    if (a.vertical) { s.recoil.pitch *= a.vertical; s.recoil.climb *= a.vertical; }
    if (a.recoil) { s.recoil.pitch *= a.recoil; s.recoil.yaw *= a.recoil; s.recoil.climb *= a.recoil; }
    if (a.hip) s.hip *= a.hip;
    if (a.mag) s.mag = Math.round(s.mag * a.mag);
    if (a.reload) { s.reload *= a.reload; s.empty *= a.reload; if (s.reloadStart) { s.reloadStart *= a.reload; s.reloadEnd *= a.reload; } }
    if (a.range) s.falloff = s.falloff.map(v => v * a.range);
    if (a.quiet) s.quiet = true;
    if (a.laser) s.laser = true;
    if (a.velocity && s.launcher) s.launcher.speed *= a.velocity;
  }
  s.interval = 60 / s.rpm;
  const deepFreeze = o => { Object.values(o).forEach(v => typeof v === "object" && v && deepFreeze(v)); return Object.freeze(o); };
  cache.set(key, deepFreeze(s)); return s;
}

/** Damage of one bullet or pellet. zone is head | upper | lower. */
export function damageAt(stats, zone, distance) {
  const [near, far] = stats.falloff, k = distance <= near ? 1 : distance >= far ? stats.minDamage : 1 - (1 - stats.minDamage) * (distance - near) / (far - near);
  return Math.max(1, Math.round((zone === "head" ? stats.head : zone === "lower" ? stats.lower : stats.damage) * k));
}
/** Degrees of cone half-angle for the current stance. Sliding counts as crouched. */
export function spreadOf(stats, { ads = 0, bloom = 0, speed = 0, air = false, crouch = false }) {
  const run = Math.min(1.3, speed / SPRINT), hip = stats.hip * (crouch ? 0.82 : 1) * (1 + run * 0.4) + (air ? 0.9 : 0);
  const aim = stats.aim * (1 + run * 0.5) + (air ? 0.55 : crouch ? 0 : run * 0.12) * stats.steady;
  return hip + (aim - hip) * ads + bloom * (1 - ads * 0.65);
}
/** Deterministic recoil: degrees of pitch and yaw for shot number n of a spray. */
export function kick(stats, n, ads = 0) {
  const r = stats.recoil, steady = 1 - ads * 0.22, climb = (1 + r.climb * Math.min(1, n / 6)) * (n > 9 ? 0.72 : 1);
  return [r.pitch * climb * steady, r.yaw * (r.path.charCodeAt(n % r.path.length) - 100) / -3 * steady];
}
export const LEVELS = 55;
export const xpFor = rank => 600 + (rank - 1) * 250;
export function rankOf(xp) {
  let rank = 1; xp = Math.max(0, Number(xp) || 0);
  while (rank < LEVELS && xp >= xpFor(rank)) xp -= xpFor(rank++);
  return { rank, into: Math.floor(xp), need: xpFor(rank) };
}
