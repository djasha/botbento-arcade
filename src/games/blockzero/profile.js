import { cleanLoadout, SECONDARIES, WEAPON_ORDER, packBuild, unpackBuild, rankOf } from "./weapons.js";
import { STATS, addStats, earned, unlocked } from "./awards.js";
import { cleanKeys } from "./input.js";

export const PROFILE_KEY = "blockzero.profile.v1";
const clamp = (n, min, max, fallback) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
const count = n => Math.floor(clamp(n, 0, 2147483647, 0));
const bool = (v, fallback = false) => typeof v === "boolean" ? v : fallback;
function label(value, limit = 20) {
  if (typeof value !== "string") return "";
  const encoder = new TextEncoder();
  let result = "";
  for (const c of value.replace(/[<>\x00-\x1f\x7f]/g, "").trim()) {
    if (encoder.encode(result + c).length > limit) break;
    result += c;
  }
  return result.trim();
}
export function cleanSettings(value) {
  const s = value ?? {};
  return {
    graphics: ["auto","low","medium","high","ultra"].includes(s.graphics) ? s.graphics : "auto",
    scale: clamp(s.scale, .5, 1, 1), shadows: bool(s.shadows, true), bloom: bool(s.bloom, true),
    fov: clamp(s.fov, 75, 115, 90), overlay: bool(s.overlay),
    mouse: clamp(s.mouse, .01, 20, 1), adsMouse: clamp(s.adsMouse, .1, 2, .72), invertY: bool(s.invertY),
    padSens: clamp(s.padSens, .01, 20, 1), deadzone: clamp(s.deadzone, 0, .95, .15), assist: bool(s.assist, true),
    autoSprint: bool(s.autoSprint, null), holdAds: bool(s.holdAds, true), holdCrouch: bool(s.holdCrouch, true),
    autoFire: bool(s.autoFire), touchScale: clamp(s.touchScale, .6, 1.6, 1), keys: cleanKeys(s.keys),
    master: clamp(s.master, 0, 1, .8), sfx: clamp(s.sfx, 0, 1, 1), hrtf: bool(s.hrtf, true), motion: bool(s.motion, true), numbers: bool(s.numbers, true),
  };
}
const cleanStats = s => Object.fromEntries(STATS.map(k => [k, count(s?.[k])]));
function clean(value) {
  const stats = cleanStats(value?.stats), look = value?.look, loadout = cleanLoadout({ ...value?.loadout, camos: value?.loadout?.camos ?? {} });
  for (const id in loadout.camos) if (!unlocked(loadout.camos[id], stats)) delete loadout.camos[id];
  return {
    name: label(value?.name) || "Player", look: typeof look === "string" ? label(look, 32) || 0 : Math.min(255, count(look)),
    loadout, xp: count(value?.xp), stats,
    settings: cleanSettings(value?.settings),
  };
}
// Remove entries as the worker learns these IDs. Never replace a local-only
// selection or the independently configured build of its wire substitute.
const substitute = { tern: "bx14", osprey: "sunbird", wasp: "koi9", nightjar: "koi9", gale12: "breach12", heron: "scout" };
export function toRemote(value) {
  const { name, xp, stats, settings: s, loadout: l } = clean(value);
  const { primary, secondary, builds } = l;
  return {
    displayName: name, xp, rank: rankOf(xp).rank, kills: stats.kills, deaths: stats.deaths, wins: stats.wins,
    builds: [{ primary: WEAPON_ORDER.indexOf(substitute[primary] ?? primary), secondary: WEAPON_ORDER.indexOf(secondary),
      attachments: packBuild(builds[primary]), secondaryAttachments: packBuild(builds[secondary]) }],
    settings: { fov: s.fov, mouse: s.mouse, touch: s.touchScale, gamepad: s.padSens, deadzone: s.deadzone,
      keybinds: s.keys, graphics: s.graphics, audio: s.master },
  };
}
function counters(data, remote) {
  data.xp = Math.max(data.xp, count(remote?.xp));
  for (const k of ["kills", "deaths", "wins"]) data.stats[k] = Math.max(data.stats[k], count(remote?.[k]));
  return data;
}
export function fromRemote(remote, local) {
  const data = counters(clean(local), remote), s = remote?.settings ?? {}, b = remote?.builds?.[0];
  if (remote?.displayName !== "Operator") data.name = label(remote?.displayName) || data.name;
  const r = { fov: s.fov, mouse: s.mouse, touchScale: s.touch, padSens: s.gamepad, deadzone: s.deadzone,
    keys: s.keybinds, graphics: s.graphics, master: s.audio };
  for (const k in r) if (r[k] != null) data.settings[k] = r[k];
  const l = data.loadout;
  for (const slot of ["primary", "secondary"]) {
    const id = WEAPON_ORDER[b?.[slot]];
    if (!Number.isInteger(b?.[slot]) || !id || substitute[l[slot]]) continue;
    const fit = slot === "primary" ? b.attachments : b.secondaryAttachments;
    if ((slot === "secondary") !== SECONDARIES.includes(id)) continue;
    l[slot] = id;
    l.builds[id] = unpackBuild(id, count(fit));
  }
  return clean(data);
}

export function createProfile({ storage, account, sync: client, name } = {}) {
  let stored, timer, pending, disposed = false, revision = 0;
  try { storage ??= globalThis.localStorage; stored = JSON.parse(storage?.getItem(PROFILE_KEY) || "null"); } catch {}
  const data = clean(stored), listeners = new Set();
  let dirty = stored?.pending === true;
  let fallback = label(stored?.name) || label(name) || "Player", signed = "";
  function save() {
    clearTimeout(timer);
    try { storage?.setItem(PROFILE_KEY, JSON.stringify({ ...data, name: fallback, pending: dirty })); } catch {}
  }
  function notify() {
    clearTimeout(timer); timer = setTimeout(save, 250);
    for (const fn of listeners) fn(data);
  }
  function identity(user) {
    signed = label(user?.displayName) || label(user?.handle);
    if (data.name !== (signed || fallback)) { data.name = signed || fallback; notify(); }
  }
  identity(account?.current?.() ?? account);
  const unsubscribe = account?.listen?.(identity);
  function change(patch) {
    if (disposed || !patch) return;
    if ("name" in patch) fallback = label(patch.name) || "Player";
    Object.assign(data, clean({ ...data, ...patch, name: signed || fallback,
      stats: { ...data.stats, ...patch.stats }, settings: { ...data.settings, ...patch.settings },
      loadout: { ...data.loadout, ...patch.loadout } }));
    if (patch.loadout || patch.settings || "name" in patch) { dirty = true; revision++; }
    notify();
  }
  function award({ stats, kills, deaths, xp, win, best, streak } = {}) {
    const before = earned(data.stats);
    const match = cleanStats(stats?.stats ?? stats ?? { kills, deaths, best: Math.max(count(best), count(streak)) });
    match.matches = 1; match.wins = Number(win === true);
    change({ xp: data.xp + count(xp), stats: addStats(data.stats, match) });
    return earned(data.stats).filter(id => !before.includes(id));
  }
  async function transfer() {
    try {
      const remote = await client.load();
      if (disposed) return false;
      // Preserve local edits made while offline or while a read was in flight.
      if (!dirty && (remote?.builds?.length || remote?.displayName !== "Operator" || remote?.xp)) {
        Object.assign(data, fromRemote(remote, data));
        if (!signed && fallback === "Player") fallback = data.name;
        data.name = signed || fallback;
      } else counters(data, remote);
      const patch = toRemote(data), sent = revision;
      // The worker replaces the whole list. Keep other saved presets intact.
      if (Array.isArray(remote?.builds)) {
        for (const [i,b] of remote.builds.slice(0,12).entries()) {
          if (i) patch.builds.push(toRemote(fromRemote({ builds: [b] })).builds[0]);
          if (b?.name) patch.builds[i].name = label(b.name, 32);
        }
      }
      notify();
      const result = await client.save(patch);
      if (disposed) return false;
      if (sent === revision) dirty = false;
      counters(data, result); notify(); return true;
    } catch { return false; }
  }
  function sync() {
    if (!client || disposed) return Promise.resolve(false);
    return pending ??= transfer().finally(() => { pending = null; });
  }
  return { data, change, award, save, sync,
    subscribe(fn) { listeners.add(fn); fn(data); return () => listeners.delete(fn); },
    dispose() { disposed = true; unsubscribe?.(); listeners.clear(); save(); },
  };
}
