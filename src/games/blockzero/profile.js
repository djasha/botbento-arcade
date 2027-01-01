import { choices, screens } from "./rules.js";
import { privacyOf, privacyFields } from "./privacy.js";
import { cleanLoadout, defaultBuild, SECONDARIES, WEAPON_ORDER, gunAt, wireId, packBuild, unpackBuild, rankOf } from "./weapons.js";
import { cleanSlot, readSlots, saved, settle, slotTag, slotsFromBuilds, slotsToBuilds, storeSlot } from "./loadouts.js";
import { CAMOS, ACHIEVEMENTS, STATS, addStats, earned, unlocked } from "./awards.js";
import { cleanKeys, controllerSettings } from "./input.js";
import { validOperator } from "../../../worker/fps-protocol.js";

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
    ...privacyOf(s),
    touchSens:clamp(s.touchSens,.1,5,1),
    crosshair:["white","mint","gold","off"].includes(s.crosshair)?s.crosshair:"white",
    openMic:bool(s.openMic,false), voiceChannel:s.voiceChannel==="all"?"all":"team",
    screenSize: Object.hasOwn(screens,s.screenSize)?s.screenSize:"full",
    difficulty: choices.difficulty.includes(s.difficulty)?s.difficulty:"standard",
    botCount: choices.botCount.slice(0,24).includes(s.botCount)?s.botCount:"auto",
    graphics: ["auto","low","medium","high","ultra"].includes(s.graphics) ? s.graphics : "auto",
    aa: typeof s.aa === "boolean" || ["auto","smaa","msaa","off"].includes(s.aa) ? s.aa : "auto",
    sharpness: clamp(s.sharpness,0,1,.3),
    scale: clamp(s.scale, .5, 1, 1), shadows: bool(s.shadows, true), bloom: bool(s.bloom, true),
    fov: clamp(s.fov, 75, 115, 90), overlay: bool(s.overlay),
    mouse: clamp(s.mouse, .01, 20, 1), adsMouse: clamp(s.adsMouse, .1, 2, .72), invertY: bool(s.invertY),
    ...controllerSettings(s),
    autoSprint: bool(s.autoSprint, null), holdAds: bool(s.holdAds, true), holdCrouch: bool(s.holdCrouch, true),
    autoFire: bool(s.autoFire), touchScale: clamp(s.touchScale, .6, 1.6, 1), keys: cleanKeys(s.keys),
    master: clamp(s.master, 0, 1, .8), sfx: clamp(s.sfx, 0, 1, 1), hrtf: bool(s.hrtf, true), motion: bool(s.motion, true), numbers: bool(s.numbers, true),
  };
}
const cleanStats = s => Object.fromEntries(STATS.map(k => [k, count(s?.[k])]));
export function resetSettings(settings, controlsOnly=false) {
  const defaults=cleanSettings();
  if (!controlsOnly) return defaults;
  const result=cleanSettings(settings);
  const pad=Object.keys(controllerSettings());
  const fields=controlsOnly==="controller"?pad:controlsOnly==="keys"?["keys"]:controlsOnly==="touch"?["autoFire","touchScale","touchSens"]:
    [...pad,"keys","mouse","adsMouse","invertY","autoSprint","holdAds","holdCrouch","autoFire","touchScale","touchSens"];
  for (const key of fields) result[key]=defaults[key];
  return result;
}
export function owns(camo,data) {
  const need=CAMOS.find(c=>c.id===camo)?.need;
  return unlocked(camo,data.stats) || Boolean(need && data.achievements?.includes(need));
}
// Every slot starts with a kit. Prefer untouched kits, wrapping past the last slot.
export function cloneTarget({presets,slot}) {
  for (let step=1; step<presets.length; step++) {
    const i=(slot+step)%presets.length, factory=cleanSlot(null,i);
    if (presets[i].name===factory.name && saved({presets,slot:i,loadout:factory})) return {index:i,replace:false};
  }
  return {index:(slot+1)%presets.length,replace:true};
}
export function cloneSlot(data, confirmed) {
  const {index,replace}=cloneTarget(data);
  if (index===data.slot || (replace && confirmed!==index)) return false;
  // Keep the destination name and the shared per-weapon finishes. Subsequent
  // edits should land in the new slot without changing the original fittings.
  storeSlot(data,index);
  data.slot=index;
  return true;
}
export function factoryFitted(loadout,id) {
  return packBuild(loadout.builds[id])===packBuild(defaultBuild(id));
}
export function resetAttachments(loadout,id) {
  if (factoryFitted(loadout,id)) return false;
  loadout.builds[id]=defaultBuild(id);
  return true;
}
function clean(value) {
  const stats = cleanStats(value?.stats), look = value?.look, loadout = cleanLoadout({ ...value?.loadout, camos: value?.loadout?.camos ?? {} });
  const awards=new Set([...(Array.isArray(value?.achievements)?value.achievements:[]),...earned(stats)]);
  const achievements=ACHIEVEMENTS.map(a=>a.id).filter(id=>awards.has(id));
  for (const id in loadout.camos) if (!owns(loadout.camos[id], {stats,achievements})) delete loadout.camos[id];
  return {
    name: label(value?.name) || "Player", look: validOperator(+look) ? +look : 0,
    ...readSlots(value,loadout),
    loadout, achievements, xp: count(value?.xp), stats,
    settings: cleanSettings(value?.settings),
  };
}
const preferences=[...Object.keys(privacyFields),'screenSize','difficulty','botCount','scale', 'sharpness', 'aa', 'shadows', 'bloom', 'overlay', 'adsMouse', 'invertY', 'assist', 'autoSprint', 'holdAds', 'holdCrouch', 'autoFire', 'touchSens', 'sfx', 'hrtf', 'motion', 'numbers', 'crosshair', 'openMic', 'voiceChannel'];
const padFields=Object.keys(controllerSettings()).filter(k=>!["padSens","deadzone","assist"].includes(k));
export function toRemote(value) {
  const { name, xp, stats, settings: s, loadout: l, look, achievements, presets, slot } = clean(value);
  const { primary, secondary, builds } = l;
  return {
    displayName: name, operatorId: look, xp, rank: rankOf(xp).rank, kills: stats.kills, deaths: stats.deaths, wins: stats.wins,
    achievements, skins:Object.fromEntries(Object.entries(l.camos).map(([id,skin])=>[wireId(id),skin])),
    builds: [{ primary: wireId(primary), secondary: wireId(secondary),
      attachments: packBuild(builds[primary]), secondaryAttachments: packBuild(builds[secondary]) }, ...slotsToBuilds(presets)],
    settings: { fov: s.fov, mouse: s.mouse, touch: s.touchScale, gamepad: s.padSens, deadzone: s.deadzone,
      keybinds: s.keys, graphics: s.graphics, audio: s.master, ...Object.fromEntries(preferences.map(k=>[k,s[k]])), loadoutSlot: slot,
      // Legacy partial profiles keep their original patch shape. Full profiles
      // also send defaults, so resetting a controller clears old cloud values.
      ...Object.fromEntries(padFields.filter(k=>value?.settings?.[k]!==undefined).map(k=>[k,s[k]])) },
  };
}
function counters(data, remote) {
  data.xp = Math.max(data.xp, count(remote?.xp));
  for (const k of ["kills", "deaths", "wins"]) data.stats[k] = Math.max(data.stats[k], count(remote?.[k]));
  return data;
}
export function fromRemote(remote, local) {
  const data = counters(clean(local), remote), s = remote?.settings ?? {}, b = remote?.builds?.[0];
  if (validOperator(remote?.operatorId)) data.look = remote.operatorId;
  if (remote?.displayName !== "Operator") data.name = label(remote?.displayName) || data.name;
  const r = { fov: s.fov, mouse: s.mouse, touchScale: s.touch, padSens: s.gamepad, deadzone: s.deadzone,
    keys: s.keybinds, graphics: s.graphics, master: s.audio };
  if (s.assistMode==null && s.assist!=null) data.settings.assistMode=s.assist?"dynamic":"off";
  if (s.padCurve==null && s.deadzone===.15 && Number.isFinite(s.gamepad)) r.padSens=s.gamepad*5;
  for (const k of [...preferences,...padFields]) if (s[k]!==undefined) data.settings[k]=s[k];
  for (const k in r) if (r[k] != null) data.settings[k] = r[k];
  if (remote?.builds) data.presets=slotsFromBuilds(remote.builds.slice(1),data.presets);
  if (Number.isInteger(s.loadoutSlot) && data.presets[s.loadoutSlot]) data.slot=s.loadoutSlot;
  const l = data.loadout;
  data.achievements=[...new Set([...data.achievements,...(remote?.achievements??[])])];
  for (const [i,skin] of Object.entries(remote?.skins??{})) if (gunAt(i) && owns(skin,data)) l.camos[gunAt(i)]=skin;
  for (const slot of ["primary", "secondary"]) {
    const id = gunAt(b?.[slot]);
    if (!Number.isInteger(b?.[slot]) || !id) continue;
    const fit = slot === "primary" ? b.attachments : b.secondaryAttachments;
    if ((slot === "secondary") !== SECONDARIES.includes(id)) continue;
    l[slot] = id;
    l.builds[id] = unpackBuild(id, count(fit));
  }
  // Saves from before the slots say nothing about which one is in hand.
  return clean(Number.isInteger(s.loadoutSlot) ? data : settle(data, i => remote?.builds?.some(b => slotTag(b?.name) === String(i + 2))));
}

function fromStorage(value) {
  // Old saves used 1× = 4 rad/s. The new scale reaches that rate at 5.
  const s=value?.settings;
  if (s && typeof s==="object" && s.padCurve==null) {
    if (Number.isFinite(s.padSens)) s.padSens*=5;
    s.keys=cleanKeys(s.keys,true);
  }
  return clean(value);
}

export function createProfile({ storage, account, sync: client, name } = {}) {
  let storageKey=PROFILE_KEY, stored, timer, pending, disposed = false, revision = 0;
  try { storage ??= globalThis.localStorage; stored = JSON.parse(storage?.getItem(PROFILE_KEY) || "null"); } catch {}
  const data = fromStorage(stored), listeners = new Set();
  let dirty = stored?.pending === true, tidy = saved(data);
  let fallback = label(stored?.name) || label(name) || "Player", signed = "";
  function save() {
    clearTimeout(timer);
    try { storage?.setItem(storageKey, JSON.stringify({ ...data, name: fallback, pending: dirty })); } catch {}
  }
  function notify(switched=false) {
    clearTimeout(timer); timer = setTimeout(save, 250);
    for (const fn of listeners) fn(data,switched);
  }
  function identity(user) {
    const key=user?.handle ? PROFILE_KEY+"."+user.handle.toLowerCase() : PROFILE_KEY;
    const switched=key!==storageKey;
    if (switched) {
      if (timer) save();
      storageKey=key;
      let next;
      try { next=JSON.parse(storage?.getItem(key) || "null"); } catch {}
      Object.assign(data,fromStorage(next));
      dirty=!!next?.pending; tidy=saved(data); revision++;
      fallback=label(next?.name) || label(name) || "Player";
    }
    signed = label(user?.displayName);
    if (switched || data.name !== (signed || fallback)) { data.name = signed || fallback; notify(true); }
  }
  identity(account?.current?.() ?? account);
  const unsubscribe = account?.listen?.(identity);
  /** Takes an edit. adopt marks one that came from the cloud, which already says what each slot holds. */
  function change(patch, adopt=false) {
    if (disposed || !patch) return;
    if ("name" in patch) fallback = label(patch.name) || "Player";
    if (patch.settings?.assistMode==null && typeof patch.settings?.assist==="boolean")
      data.settings.assistMode=patch.settings.assist?"dynamic":"off";
    Object.assign(data, clean({ ...data, ...patch, name: signed || fallback,
      stats: { ...data.stats, ...patch.stats }, settings: { ...data.settings, ...patch.settings },
      loadout: { ...data.loadout, ...patch.loadout } }));
    // An edit lands in the active slot at once. Guns that never came from a slot wait for Save.
    const kit = Boolean(patch.loadout || patch.presets || "slot" in patch);
    if (!adopt && patch.loadout && tidy && !saved(data)) storeSlot(data);
    tidy = saved(data);
    if (kit || patch.settings || "name" in patch || "look" in patch) { dirty = true; revision++; }
    notify(); if (kit) save();
  }
  function award({ stats, kills, deaths, xp, win, best, streak, bonus=0 } = {}) {
    const before = data.achievements;
    const match = cleanStats(stats?.stats ?? stats ?? { kills, deaths, best: Math.max(count(best), count(streak)) });
    match.matches = 1; match.wins = Number(win === true);
    const total=addStats(data.stats,match);
    const fresh=earned(total).filter(id=>!before.includes(id));
    change({xp:data.xp+count(xp)+count(bonus)*fresh.length,stats:total});
    return fresh;
  }
  async function transfer() {
    try {
      const remote = await client.load();
      if (disposed) return false;
      // Preserve local edits made while offline or while a read was in flight.
      if (!dirty && (remote?.builds?.length || remote?.displayName !== "Operator" || remote?.xp)) {
        Object.assign(data, fromRemote(remote, data));
        if (!signed && fallback === "Player") fallback = data.name;
        data.name = signed || fallback; tidy = saved(data);
      } else counters(data, remote);
      const patch = toRemote(data), sent = revision;
      // The worker replaces the whole list. Keep other saved presets intact.
      if (Array.isArray(remote?.builds)) {
        const [first,...rest]=remote.builds, others=rest.filter(b=>!slotTag(b?.name)).slice(0,12-patch.builds.length)
          .map(b=>({...toRemote(fromRemote({ builds: [b] })).builds[0],...(b?.name?{name:label(b.name,80)}:{})}));
        if (first?.name) patch.builds[0].name=label(first.name,80);
        patch.builds.splice(1,0,...others);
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
