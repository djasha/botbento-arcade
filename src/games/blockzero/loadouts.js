// Five named loadout slots: what they hold, how they are edited, and the bar that shows them
// in the Gunsmith and in the match. A slot owns its guns and fittings; finishes belong to the
// gun and stay the same in every slot.
import { WEAPONS, SECONDARIES, cleanLoadout, gunAt, packBuild, unpackBuild, wireId } from "./weapons.js";
import { gunIcon, icon } from "./icons.js";

export const NAME_LIMIT = 18;
const KITS = [
  { name: "Assault", primary: "bx14", secondary: "m9" },
  { name: "Rush", primary: "koi9", secondary: "vectors", builds: { koi9: { underbarrel: "laser", magazine: "fast" } } },
  { name: "Sniper", primary: "longbow", secondary: "magnum" },
  { name: "Demolition", primary: "gl40", secondary: "vectors", builds: { gl40: { optic: "holo", magazine: "fast" } } },
  { name: "Stealth", primary: "nightjar", secondary: "m9", builds: { nightjar: { optic: "holo", underbarrel: "foregrip", magazine: "extended" }, m9: { muzzle: "suppressor" } } },
];
export const SLOT_NAMES = KITS.map(k => k.name), SLOT_COUNT = KITS.length;

/** A name as typed: no markup or control characters, at most 18 characters; blank gives the original back. */
export function slotName(value, index) {
  const text = typeof value === "string" ? value.replace(/[<>\x00-\x1f\x7f]/g, "").replace(/\s+/g, " ").trim() : "";
  return Array.from(text).slice(0, NAME_LIMIT).join("").trim() || SLOT_NAMES[index];
}
/** A slot in its stored form: a name, two guns and how each is fitted. */
export function cleanSlot(value, index) {
  const { primary, secondary, builds } = cleanLoadout(value ?? KITS[index]);
  return { name: slotName(value?.name, index), primary, secondary, builds: { [primary]: builds[primary], [secondary]: builds[secondary] } };
}
const print = ({ primary, secondary, builds }) => [primary, packBuild(builds[primary]), secondary, packBuild(builds[secondary])].join();
const untouched = (slot, i) => slot.name === SLOT_NAMES[i] && print(slot) === print(cleanSlot(null, i));
/** True when the loadout in hand is exactly what the active slot holds. */
export const saved = data => Boolean(data.presets?.[data.slot]) && print(data.loadout) === print(data.presets[data.slot]);

/** Which slot suits a loadout from before slots had names. */
function homeOf({ primary }) {
  const w = WEAPONS[primary]; return w.launcher ? 3 : w.quiet ? 4 : w.class === "mk" ? 2 : w.class === "ar" ? 0 : 1;
}
/** Gives a loadout no slot holds a place of its own, but never on top of a slot the player filled (`held`). */
export function settle(data, held = () => false) {
  const same = data.presets.findIndex(s => print(s) === print(data.loadout));
  if (saved(data)) return data;
  if (same >= 0) { data.slot = same; return data; }
  const home = homeOf(data.loadout), free = [home, 0, 1, 2, 3, 4].find(i => !held(i) && untouched(data.presets[i], i));
  if (free !== undefined) { data.slot = free; storeSlot(data, free); }
  return data;
}
/** Reads slots from a save. Older saves had up to five nameless presets and no active slot. */
export function readSlots(value, loadout) {
  const data = { loadout, slot: Number.isInteger(value?.slot) && value.slot >= 0 && value.slot < SLOT_COUNT ? value.slot : 0,
    presets: KITS.map((_, i) => cleanSlot(value?.presets?.[i], i)) };
  if (!Number.isInteger(value?.slot)) settle(data, i => value?.presets?.[i]);
  return { presets: data.presets, slot: data.slot };
}

// Edits, on the profile's own data. The caller saves afterwards.
export function pickSlot(data, i) {
  const slot = data.presets?.[i]; if (!slot) return false;
  const { camos, builds } = data.loadout;
  data.slot = i; data.loadout = cleanLoadout({ primary: slot.primary, secondary: slot.secondary, builds: { ...builds, ...slot.builds }, camos });
  return true;
}
export function storeSlot(data, i = data.slot) { data.presets[i] = cleanSlot({ ...data.loadout, name: data.presets[i]?.name }, i); }
export function renameSlot(data, i, name) { if (data.presets?.[i]) data.presets[i].name = slotName(name, i); }
export function resetSlot(data, i = data.slot) { data.presets[i] = cleanSlot(null, i); if (i === data.slot) pickSlot(data, i); }

// The cloud keeps slots among the saved builds, tagged with the key that has always called them up.
const TAG = /^F([2-6])(?::(.*))?$/s;
export const slotTag = name => typeof name === "string" ? TAG.exec(name)?.[1] : undefined;
export const slotsToBuilds = slots => slots.map((s, i) => ({ name: `F${i + 2}:${s.name}`, primary: wireId(s.primary), secondary: wireId(s.secondary),
  attachments: packBuild(s.builds[s.primary]), secondaryAttachments: packBuild(s.builds[s.secondary]) }));
export function slotsFromBuilds(builds, local) {
  const out = [...local], seen = new Set();
  for (const b of builds) {
    const [, key, name] = TAG.exec(b?.name ?? "") ?? [], i = key - 2, primary = gunAt(b?.primary), secondary = gunAt(b?.secondary);
    if (!key || seen.has(i) || !primary || !secondary || SECONDARIES.includes(primary) || !SECONDARIES.includes(secondary)) continue;
    seen.add(i); out[i] = cleanSlot({ name, primary, secondary, builds: { [primary]: unpackBuild(primary, b.attachments >>> 0), [secondary]: unpackBuild(secondary, b.secondaryAttachments >>> 0) } }, i);
  }
  return out;
}

/** What the player is told about the active slot: [state, words]. */
export function slotStatus(data, { user, sync } = {}) {
  if (!saved(data)) return ["unsaved", "Unsaved"];
  if (!user) return ["saved", "Saved"];
  return sync === "Synced" ? ["synced", "Cloud Synced"] : /^(Saving|Loading)/.test(sync ?? "") ? ["saving", "Syncing…"] : ["saved", "Saved"];
}
/** One line for the account: connected and synced, or an invitation to connect. */
export function connectionText({ user, sync } = {}) {
  if (!user) return "Guest · Connect BotBento";
  const state = sync === "Synced" ? "Synced" : /^(Saving|Loading)/.test(sync ?? "") ? "Syncing…" : /^Offline|pending/.test(sync ?? "") ? "Offline" : "Local";
  return `Connected · @${user.handle} · ${state}`;
}

const esc = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** The loadout bar. Its buttons carry data-do: wear:N, slotSave, slotRename and slotReset. */
export function slotBar(data, { account, naming = false, asking = false } = {}) {
  if (!data.presets?.length) return "";
  const [state, words] = slotStatus(data, account), tool = (id, glyph, name, more = "") => `<button type="button" data-do="${id}" title="${name}" aria-label="${name}" ${more}>${icon(glyph)}</button>`;
  return `<div class="slots" role="group" aria-label="Loadouts"><div class="slot-row">${data.presets.map((s, i) => {
    const on = i === data.slot, guns = `${WEAPONS[s.primary].name} · ${WEAPONS[s.secondary].name}`;
    if (on && naming) return `<label class="slot naming"><input type="text" data-slot-name maxlength="${NAME_LIMIT}" autocomplete="off" aria-label="Loadout name" value="${esc(s.name)}"><small>Enter to keep · Esc to cancel</small></label>`;
    return `<button type="button" data-do="wear:${i}" class="slot" aria-pressed="${on}" title="${esc(guns)}"><b><em>F${i + 2}</em>${esc(s.name)}</b>${gunIcon(s.primary)}<small>${esc(guns)}</small></button>`;
  }).join("")}</div><div class="slot-tools"><span class="slot-state" data-state="${state}" role="note">${words}</span>${
    tool("slotSave", "save", "Save slot", state === "unsaved" ? "" : "disabled")}${tool("slotRename", "rename", "Rename slot")}${
    asking ? '<button type="button" data-do="slotReset" class="ask">Reset?</button>' : tool("slotReset", "reset", "Reset slot")}</div></div>`;
}
/** Runs one of the bar's buttons on the data. Returns "wear" when the guns in hand changed, "kept" when only the slot did. */
export function slotAction(data, op, value) {
  if (op === "wear") return pickSlot(data, Number(value)) ? "wear" : null;
  if (op === "slotSave") { storeSlot(data); return "kept"; }
  if (op === "slotReset") { resetSlot(data); return "wear"; }
  if (op === "slotName") { renameSlot(data, data.slot, value); return "kept"; }
  return null;
}
