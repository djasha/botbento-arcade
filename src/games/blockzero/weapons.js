// Weapon and attachment data shared by the simulation, HUD, audio, Gunsmith and
// the multiplayer server. Pure data and maths: no Three.js, no DOM.

// Slot order is the wire order used by C2S_INPUT.weaponSlot and snapshots.
export const WEAPON_ORDER = ["bx14", "koi9", "breach12", "longbow", "m9", "vectors", "frag", "melee"];
export const PRIMARIES = ["bx14", "koi9", "breach12", "longbow"];
export const SECONDARIES = ["m9", "vectors"];

const gun = o => ({
  pellets: 1, auto: true, burst: 0, falloff: [22, 48], minDamage: 0.7, limb: 0.9, velocity: 700, move: 1, adsMove: 0.62, sprintOut: 0.2, equip: 0.45,
  recoil: { pitch: 0.55, yaw: 0.2, climb: 0.5, recover: 9 }, shellReload: false, ...o,
});

export const WEAPONS = {
  bx14: gun({ name: "BX-14", role: "Assault rifle", slot: "primary", rpm: 720, damage: 28, head: 45, mag: 30, reserve: 150, reload: 2.05, empty: 2.45, ads: 0.21, adsFov: 0.78, hip: 2.5, aim: 0.18, bloom: 0.34, optic: "holo", recoil: { pitch: 0.62, yaw: 0.24, climb: 0.55, recover: 8 } }),
  koi9: gun({ name: "Koi-9", role: "Submachine gun", slot: "primary", rpm: 920, damage: 22, head: 34, mag: 36, reserve: 180, reload: 1.75, empty: 2.1, ads: 0.15, adsFov: 0.84, hip: 1.7, aim: 0.42, bloom: 0.22, falloff: [12, 30], minDamage: 0.6, move: 1.06, adsMove: 0.78, sprintOut: 0.11, optic: "iron", recoil: { pitch: 0.42, yaw: 0.3, climb: 0.42, recover: 10 } }),
  breach12: gun({ name: "Breach-12", role: "Pump shotgun", slot: "primary", rpm: 78, damage: 18, head: 24, pellets: 8, auto: false, mag: 6, reserve: 36, reload: 0.52, empty: 0.52, reloadStart: 0.42, reloadEnd: 0.5, shellReload: true, ads: 0.2, adsFov: 0.88, hip: 3.6, aim: 2.5, bloom: 0, falloff: [7, 19], minDamage: 0.28, limb: 1, adsMove: 0.75, sprintOut: 0.18, optic: "iron", recoil: { pitch: 3.2, yaw: 0.7, climb: 0.3, recover: 6 } }),
  longbow: gun({ name: "Longbow", role: "Marksman rifle", slot: "primary", rpm: 48, damage: 85, head: 150, auto: false, mag: 5, reserve: 30, reload: 2.7, empty: 3.05, ads: 0.31, adsFov: 0.27, hip: 5.6, aim: 0.012, bloom: 0, falloff: [80, 160], minDamage: 0.9, limb: 0.82, velocity: 950, move: 0.95, adsMove: 0.45, sprintOut: 0.27, equip: 0.7, optic: "scope", scoped: true, recoil: { pitch: 3.4, yaw: 0.6, climb: 0.2, recover: 5 } }),
  m9: gun({ name: "M9 Bento", role: "Sidearm", slot: "secondary", rpm: 450, damage: 32, head: 54, auto: false, mag: 15, reserve: 75, reload: 1.35, empty: 1.6, ads: 0.13, adsFov: 0.88, hip: 1.9, aim: 0.28, bloom: 0.5, falloff: [16, 34], minDamage: 0.62, move: 1.05, adsMove: 0.85, sprintOut: 0.09, equip: 0.18, optic: "iron", recoil: { pitch: 1.25, yaw: 0.32, climb: 0.35, recover: 11 } }),
  vectors: gun({ name: "Vector-S", role: "Burst machine pistol", slot: "secondary", rpm: 1100, damage: 19, head: 30, auto: false, burst: 3, burstDelay: 0.2, mag: 24, reserve: 120, reload: 1.6, empty: 1.9, ads: 0.14, adsFov: 0.86, hip: 2.2, aim: 0.5, bloom: 0.2, falloff: [11, 26], minDamage: 0.58, move: 1.05, adsMove: 0.82, sprintOut: 0.1, equip: 0.24, optic: "iron", recoil: { pitch: 0.5, yaw: 0.34, climb: 0.5, recover: 11 } }),
};
export const FRAG = { fuse: 2.6, speed: 17, lift: 3.4, radius: 6.4, inner: 1.6, damage: 145, bounce: 0.42, count: 2, throwTime: 0.55, release: 0.28 };
export const MELEE = { damage: 60, back: 120, range: 2.15, time: 0.62, hit: 0.16, cone: 0.55 };

// Gunsmith -----------------------------------------------------------------
// The array index is the value packed for the server: three bits per slot.
export const SLOTS = ["optic", "muzzle", "underbarrel", "magazine"];
export const ATTACHMENTS = {
  optic: [
    { id: "iron", name: "Iron sights", note: "Fastest to raise", ads: 0.94 },
    { id: "holo", name: "Holo red-dot", note: "Clear centre dot", fov: 0.94 },
    { id: "reflex", name: "2× reflex", note: "Mid-range zoom", fov: 0.66, ads: 1.05 },
    { id: "scope", name: "4×/8× scope", note: "Hold melee key to change zoom", fov: 0.36, ads: 1.22, scoped: true },
  ],
  muzzle: [
    { id: "standard", name: "Standard", note: "No change" },
    { id: "suppressor", name: "Suppressor", note: "Quiet, off enemy radar", quiet: true, range: 0.88 },
    { id: "compensator", name: "Compensator", note: "−25% vertical recoil", vertical: 0.75 },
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
const deny = { breach12: { optic: ["reflex", "scope"], muzzle: ["compensator"] }, m9: { optic: ["scope", "reflex"], underbarrel: ["foregrip", "angled"] }, vectors: { optic: ["scope"] }, longbow: { underbarrel: ["laser"] } };
export const CAMOS = [
  { id: "factory", name: "Factory", rank: 1 }, { id: "carbon", name: "Carbon", rank: 2, tint: [0.16, 0.17, 0.19] }, { id: "coral", name: "Coral", rank: 3, tint: [0.92, 0.32, 0.2] },
  { id: "tide", name: "Teal tide", rank: 5, tint: [0.08, 0.48, 0.5] }, { id: "sand", name: "Mesa", rank: 7, tint: [0.72, 0.55, 0.34] }, { id: "gold", name: "Gold leaf", rank: 12, tint: [1, 0.68, 0.18], metal: 1 },
];

export const allows = (weapon, slot, id) => !deny[weapon]?.[slot]?.includes(id) && ATTACHMENTS[slot].some(a => a.id === id);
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
    if (CAMOS.some(c => c.id === value?.camos?.[id])) base.camos[id] = value.camos[id];
  }
  return base;
}

const cache = new Map();
/** Final stats for a weapon with a build. Results are frozen and cached. */
export function tune(id, build) {
  const fit = cleanBuild(id, build ?? defaultBuild(id)), key = id + packBuild(fit);
  if (cache.has(key)) return cache.get(key);
  const w = WEAPONS[id], s = structuredClone(w), part = slot => ATTACHMENTS[slot].find(a => a.id === fit[slot]);
  s.id = id; s.build = fit; s.quiet = false; s.laser = false;
  const native = part("optic").id === w.optic;
  if (!native) { s.adsFov = part("optic").fov ?? Math.max(0.84, id === "longbow" ? 0.7 : w.adsFov); s.scoped = Boolean(part("optic").scoped); }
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
  }
  s.interval = 60 / s.rpm;
  const deepFreeze = o => { Object.values(o).forEach(v => typeof v === "object" && v && deepFreeze(v)); return Object.freeze(o); };
  cache.set(key, deepFreeze(s)); return s;
}

/** Damage for one bullet or pellet: zone is head | torso | limb. */
export function damageAt(stats, zone, distance) {
  const [near, far] = stats.falloff, k = distance <= near ? 1 : distance >= far ? stats.minDamage : 1 - (1 - stats.minDamage) * (distance - near) / (far - near);
  const base = zone === "head" ? stats.head : zone === "limb" ? stats.damage * stats.limb : stats.damage;
  return Math.max(1, Math.round(base * k));
}
/** Degrees of cone half-angle for the current stance. */
export function spreadOf(stats, { ads = 0, bloom = 0, speed = 0, air = false, crouch = false }) {
  const hip = stats.hip * (crouch ? 0.82 : 1) * (1 + speed / SPRINT * 0.55) + (air ? 1.8 : 0);
  const aim = stats.aim * (1 + speed / SPRINT * 0.5) + (air ? 1.2 : 0);
  return hip + (aim - hip) * ads + bloom * (1 - ads * 0.65);
}
/** Deterministic recoil pattern: degrees of pitch and yaw for shot number n. */
export function kick(stats, n, ads = 0) {
  const r = stats.recoil, climb = 1 + r.climb * Math.min(1, n / 7), side = Math.sin(n * 1.7 + 0.6) * 0.7 + Math.sin(n * 0.53) * 0.6;
  const steady = 1 - ads * 0.22;
  return [r.pitch * climb * steady, r.yaw * side * steady];
}
export const LEVELS = 55;
export const xpFor = rank => 600 + (rank - 1) * 250;
export function rankOf(xp) {
  let rank = 1; xp = Math.max(0, Number(xp) || 0);
  while (rank < LEVELS && xp >= xpFor(rank)) xp -= xpFor(rank++);
  return { rank, into: Math.floor(xp), need: xpFor(rank) };
}
