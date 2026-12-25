// The couture collection: what one stylist has earned across sessions on this device.
// It only ever reads finished results. Nothing here feeds the simulation, so two online
// players with different collections still run the same show.
import { SIGNATURES } from "./wardrobe.js";

export const COLLECTION_KEY = "botbento.arcade.starlight.collection.v1";
const whole = (v, max) => Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;
const LIMIT = 1e6;

/** Turns anything found in storage into a usable collection. */
export function readCollection(value, venues) {
  const raw = value && typeof value === "object" ? value : {}, best = {};
  for (const id of venues) best[id] = whole(raw.best?.[id], 5);
  const shows = whole(raw.shows, LIMIT), off = Array.isArray(raw.off) ? raw.off : [];
  return { v: 1, shows, stars: Math.min(whole(raw.stars, LIMIT * 5), shows * 5), best, off: SIGNATURES.map(s => s.id).filter(id => off.includes(id)) };
}

function deviceStorage() {
  // Reading the property itself throws where cookies are blocked.
  try { return typeof document === "undefined" ? null : globalThis.localStorage ?? null; } catch { return null; }
}

/** `storage` may be missing, full or blocked. The collection then lasts as long as this object. */
export function createCollection(venues, storage = deviceStorage()) {
  let data = readCollection(null, venues), saved = true;
  function load() {
    if (!storage || !saved) return;
    try {
      const text = storage.getItem(COLLECTION_KEY);
      if (text) data = readCollection(JSON.parse(text), venues);
    } catch { /* Unreadable data keeps what this session already knows. */ }
  }
  function save() {
    if (!storage) { saved = false; return; }
    try { storage.setItem(COLLECTION_KEY, JSON.stringify(data)); saved = true; } catch { saved = false; }
  }
  const unlocked = id => data.stars >= (SIGNATURES.find(s => s.id === id)?.stars ?? Infinity);
  load();
  return {
    get data() { return data; },
    /** False when progress cannot outlive this page. */
    get saved() { return saved && !!storage; },
    unlocked,
    /** Unlocked signatures the player has not taken off, as a bit per entry of SIGNATURES. */
    worn() { return SIGNATURES.reduce((bits, s, i) => unlocked(s.id) && !data.off.includes(s.id) ? bits | 1 << i : bits, 0); },
    /** Adds one finished show. Other tabs may have added theirs, so it reads before it writes. */
    record(venue, rating) {
      load();
      const stars = Math.min(5, Math.max(1, Math.round(rating) || 1)), before = data.stars, previous = data.best[venue] ?? 0;
      data = { ...data, shows: data.shows + 1, stars: before + stars, best: venue in data.best ? { ...data.best, [venue]: Math.max(previous, stars) } : data.best };
      save();
      return { venue, stars, best: stars > previous, unlocked: SIGNATURES.filter(s => before < s.stars && data.stars >= s.stars).map(s => s.id) };
    },
    /** Puts an unlocked signature on or takes it off. */
    toggle(id) {
      load();
      if (!unlocked(id)) return false;
      data = { ...data, off: data.off.includes(id) ? data.off.filter(k => k !== id) : [...data.off, id] };
      save();
      return !data.off.includes(id);
    },
  };
}
