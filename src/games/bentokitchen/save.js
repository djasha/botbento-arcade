import { campaign, look } from "./campaign.js";

// One bistro per device. Every change raises `rev`, and only a newer rev is
// ever written, so an old tab or a resumed run cannot undo later progress.
export const KEY = "botbento.arcade.bentokitchen.campaign.v1";
const GUIDE = "botbento.arcade.bentokitchen.guide";

/** Private windows and sandboxed frames throw on the very first access. */
export function deviceStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
export function createSave(storage = deviceStorage()) {
  let memory = null,
    works = !!storage;
  function read() {
    if (!storage) return memory;
    try {
      const text = storage.getItem(KEY);
      works = true;
      if (!text) return memory;
      const raw = JSON.parse(text);
      // Same visit, storage full: what this page remembers may be newer.
      return raw?.v === 1 && !(memory?.rev > raw.rev) ? raw : memory;
    } catch {
      return memory;
    }
  }
  function write(value) {
    memory = value;
    try {
      storage.setItem(KEY, JSON.stringify(value));
      works = true;
    } catch {
      works = false;
    }
    return works ? "saved" : "session";
  }
  const looksOf = (raw) => Math.max(0, Math.min(3, Math.trunc(raw?.look) || 0));
  const modeOf = (raw) => (raw?.mode === "cozy" ? "cozy" : "story");
  return {
    /** The stored bistro, or null before the first save. */
    load() {
      const raw = read();
      return raw ? { ...campaign(raw), mode: modeOf(raw) } : null;
    },
    /** The best outfit earned so far, in any mode. */
    get look() {
      const raw = read();
      return raw ? Math.max(looksOf(raw), look(campaign(raw))) : 0;
    },
    /** "saved", "session" (this visit only) or "newer" when another run is ahead. */
    commit(camp, mode) {
      const old = read();
      if (old && old.rev > camp.rev) return "newer";
      if (old && old.rev === camp.rev && modeOf(old) === (mode ?? modeOf(old))) return works ? "saved" : "session";
      const { rev, day, coins, stars, tier, machines, recipes, beds, plots, fresh } = campaign(camp);
      return write({
        v: 1, rev, day, coins, stars, tier, machines, recipes, beds,
        plots: plots.map(({ crop, stage, water }) => ({ crop, stage, water })),
        fresh, mode: mode ?? modeOf(old),
        look: Math.max(looksOf(old), look(camp)),
      });
    },
    /** Classic stars dress the chefs too. */
    dress(rank) {
      const old = read() ?? { v: 1, ...campaign() };
      if (rank > looksOf(old)) write({ ...old, look: rank });
    },
    /** Start over. The rev keeps climbing, so the old bistro cannot come
     * back. Outfits already earned stay in the wardrobe. */
    reset() {
      const old = read(),
        fresh = campaign({ rev: campaign(old).rev + 1 });
      write({ v: 1, ...fresh, mode: modeOf(old), look: looksOf(old) });
      return fresh;
    },
    get guide() {
      try {
        return storage?.getItem(GUIDE) !== "off";
      } catch {
        return true;
      }
    },
    set guide(on) {
      try {
        storage?.setItem(GUIDE, on ? "on" : "off");
      } catch {
        // A preference that lasts one visit is fine.
      }
    },
  };
}
