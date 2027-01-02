import { meta } from "./meta.js";

// The wardrobe. Ids are saved and sent between players, so add new ones at the end.
const row = (...items) => items.map(([id, name, ...colors]) => ({ id, name, color: colors[0], colors }));
export const wardrobe = {
  hair: row(["bob", "Bob"], ["ponytail", "Ponytail"], ["spiky", "Spiky"], ["buns", "Twin Buns"]),
  tint: row(["ink", "Ink", "#2b2d45"], ["chestnut", "Chestnut", "#7a4630"], ["honey", "Honey", "#e9b45c"], ["silver", "Silver", "#cfd8ea"],
    ["sakura", "Sakura", "#f597b6"], ["aqua", "Aqua", "#4cb8cf"], ["ember", "Ember", "#d9563c"], ["violet", "Violet", "#7d68c9"]),
  hoodie: row(["navy", "Navy", "#2f4a8c"], ["sakura", "Sakura", "#f7a1bb"], ["mint", "Mint", "#77d3b4"], ["sunset", "Sunset", "#ff7a4d"],
    ["cream", "Cream", "#f8ecd4"], ["obsidian", "Obsidian", "#343748"]),
  deck: row(["sunset", "Sunset", "#ff8a4c", "#ffd166", "#e8467c"], ["wave", "Wave", "#2a7fd4", "#eaf7ff", "#4cc9e0"], ["sakura", "Sakura", "#f78fb3", "#fff0f5", "#c94f7c"],
    ["amber", "Amber", "#c9772b", "#ffdc94", "#7d4420"], ["gold", "Gold", "#f0b429", "#fff3c4", "#2b2d45"]),
  wheels: row(["lime", "Lime", "#c8f04a"], ["coral", "Coral", "#ff6b6b"], ["sky", "Sky", "#5cc8ff"], ["cream", "Cream", "#fff1d0"], ["grape", "Grape", "#a77bf3"], ["teal", "Teal", "#2fd0b5"]),
};
export const fields = Object.keys(wardrobe);
export const labels = { hair: "Hair style", tint: "Hair color", hoodie: "Hoodie", deck: "Deck", wheels: "Wheels" };
export const item = (field, id) => wardrobe[field].find(o => o.id === id) ?? wardrobe[field][0];

const presets = {
  aoi: { hair: "bob", tint: "ink", hoodie: "sunset", deck: "wave", wheels: "lime" },
  ren: { hair: "spiky", tint: "silver", hoodie: "navy", deck: "sunset", wheels: "coral" },
  hana: { hair: "buns", tint: "sakura", hoodie: "cream", deck: "sakura", wheels: "sky" },
  kai: { hair: "ponytail", tint: "chestnut", hoodie: "mint", deck: "gold", wheels: "grape" },
};
export const people = Object.keys(presets);
const known = id => (presets[id] ? id : "aoi");
export const preset = id => ({ ...presets[known(id)] });
export const nameOf = id => meta.coop.characters.find(c => c.id === known(id)).name;

/** Keep only known choices. Anything else falls back to the character's own. */
export function cleanLook(value, character) {
  const look = preset(character);
  for (const key of fields) if (value && typeof value === "object" && wardrobe[key].some(o => o.id === value[key])) look[key] = value[key];
  return look;
}

// One saved outfit per character, on this device.
export const LOOK_KEY = "botbento.arcade.kazedrift.look.v1";
export function createCloset(storage) {
  const shelf = () => storage ?? globalThis.localStorage;
  let saved = {};
  try {
    const raw = JSON.parse(shelf().getItem(LOOK_KEY));
    if (raw && typeof raw === "object") for (const id of people) if (raw[id]) saved[id] = cleanLook(raw[id], id);
  } catch { /* A private tab may not provide storage. */ }
  const keep = () => { try { shelf().setItem(LOOK_KEY, JSON.stringify(saved)); } catch { /* Keep it for this visit. */ } };
  return {
    read: id => cleanLook(saved[known(id)], id),
    write(id, patch) {
      saved[known(id)] = cleanLook({ ...saved[known(id)], ...patch }, id);
      keep();
      return { ...saved[known(id)] };
    },
    reset(id) { delete saved[known(id)]; keep(); return preset(id); },
  };
}

// Rooms and replays carry one byte of controls per tick and nothing else. The
// skaters stand still during the countdown, so each seat spells its outfit there
// as six base-9 digits after a start mark. Both devices, every spectator and the
// replay check read the same look from the same ticks.
const MARK = 2, DIGITS = 6;
export const LOOK_TICKS = 40;
const symbol = input => (input.x > 0 ? 2 : input.x < 0 ? 0 : 1) + 3 * (input.y > 0 ? 2 : input.y < 0 ? 0 : 1);
export function spell(look) {
  let n = 0;
  for (const key of fields) n = n * wardrobe[key].length + Math.max(0, wardrobe[key].findIndex(o => o.id === look[key]));
  n = n * 7 + (n % 7);
  const out = [MARK];
  for (let i = 0; i < DIGITS; i++) { out.push(n % 9); n = Math.floor(n / 9); }
  return out.map(s => ({ x: (s % 3) - 1, y: Math.floor(s / 3) - 1 }));
}
export function createReader() {
  const digits = [];
  let open = false, done = null;
  return {
    /** Feed one countdown tick. Returns the look once, when its last digit arrives. */
    push(input) {
      if (done || !input) return null;
      const s = symbol(input);
      if (!open) { open = s === MARK; return null; }
      digits.push(s);
      if (digits.length < DIGITS) return null;
      let n = 0;
      for (let i = DIGITS - 1; i >= 0; i--) n = n * 9 + digits[i];
      const check = n % 7;
      n = Math.floor(n / 7);
      open = false;
      digits.length = 0;
      if (n % 7 !== check) return null;
      const look = {};
      for (const key of [...fields].reverse()) {
        const list = wardrobe[key];
        look[key] = list[n % list.length].id;
        n = Math.floor(n / list.length);
      }
      if (n) return null;
      done = look;
      return look;
    },
  };
}
