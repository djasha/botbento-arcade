// Persistent favorites for Arcade games, external showcases, and 3D assets.
// Keys follow "<kind>:<id>" where kind is game | showcase | asset | component.

export const FAVORITES_KEY = "botbento.arcade.favorites.v1";
const KEY_RE = /^(game|showcase|asset|component):[a-z0-9][a-z0-9-]{1,31}$/;
const MAX_ITEMS = 200;

export function validFavoriteKey(key) {
  return typeof key === "string" && KEY_RE.test(key);
}

export function createFavorites(storage) {
  // Only guest stars belong to the device. Account stars belong to the current tab or host.
  const guest = new Set();
  let items = guest;
  try {
    const raw = storage?.getItem(FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (validFavoriteKey(entry) && items.size < MAX_ITEMS) items.add(entry);
        }
      }
    }
  } catch {
    /* Private browsing or corrupted storage falls back to empty memory set. */
  }

  function persist() {
    if (items !== guest) return;
    try {
      storage?.setItem(FAVORITES_KEY, JSON.stringify([...items]));
    } catch {}
  }

  return {
    setAccount(keys) {
      // The host sends newest first. Keep insertion order oldest first for eviction.
      const next = keys === null ? guest : new Set(keys.filter(validFavoriteKey).slice(0, MAX_ITEMS).reverse());
      const changed = items.size !== next.size || [...items].some((key) => !next.has(key));
      items = next;
      return changed;
    },
    has: (key) => validFavoriteKey(key) && items.has(key),
    list: () => [...items],
    count(prefix = "") {
      if (!prefix) return items.size;
      let total = 0;
      for (const entry of items) if (entry.startsWith(prefix)) total++;
      return total;
    },
    toggle(key) {
      if (!validFavoriteKey(key)) throw new TypeError("Invalid favorite item");
      if (items.has(key)) {
        items.delete(key);
        persist();
        return false;
      }
      if (items.size >= MAX_ITEMS) {
        const oldest = items.values().next().value;
        if (oldest) items.delete(oldest);
      }
      items.add(key);
      persist();
      return true;
    },
    merge(keys) {
      if (!Array.isArray(keys)) return false;
      let changed = false;
      for (const entry of keys) {
        if (validFavoriteKey(entry) && !items.has(entry) && items.size < MAX_ITEMS) {
          items.add(entry);
          changed = true;
        }
      }
      if (changed) persist();
      return changed;
    },
  };
}
