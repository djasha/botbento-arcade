// Who comes to the pass, what they crave and where they sit down to eat.
// Integer clocks only and no three.js, because the bistro pays for all of it
// and the score check imports this file. In Classic Rush the same rules run
// beside the shift, for the eye alone. See customers.js.
import { visiting } from "./campaign.js";
export const cast = ["fisherman", "traveler", "foodie", "student", "critic"];
export const cravings = {
  fisherman: ["sashimi", "grill"],
  traveler: ["maki", "parfait"],
  foodie: ["tempura", "gyoza"],
  student: ["onigiri", "ramen"],
  critic: ["golden", "imperial"],
};
export const TIP = 15,
  LOVED = 1.2;
// Ticks from the handover: cheer, walk over, sit, eat, wave, stroll off.
export const RISE = 60,
  SETTLE = 16,
  EAT = 210,
  THANK = 44,
  STROLL = 44;
/** Guests stand at the pass here, one step either side of the bell. */
export const stop = (slot, vip) => (vip ? 7.4 : 0) + (slot ? 0.79 : -0.79);
export const STOOL = { x: 5.42, z: -4.62 };
export const TABLE = { x: 4.5, y: 0.7, z: -4.46 };

/** Guests at the golden pass need the room, so that table's stool moves in. */
export const stool = (state, seat) => (!seat ? -STOOL.x : state.camp?.tier === 3 ? 2 * TABLE.x - STOOL.x : STOOL.x);

/** Does this ticket's guest wait at the golden pass of the grand wing? */
export const golden = (state, slot, dish) =>
  state.camp?.tier === 3 && (slot === 1 || dish === "golden" || dish === "imperial" || dish === "parfait");
export function patron(state, slot, id, dish) {
  if (dish === "golden" || dish === "imperial" || visiting(state, id)) return "critic";
  if (slot === 1 && golden(state, slot, dish)) return "critic";
  if (dish === "parfait") return "traveler";
  return cast[(id - 1 + state.level + (state.camp?.day ?? 1) - 1) % 4];
}
export const craves = (name, dish) => cravings[name].includes(dish);

/** Lantern tables on the walkway: Harbor, Night Market and a grown bistro. */
export const nooks = (state) => (state.camp ? state.camp.tier > 1 : state.level !== 1);
const LEFT = [0, 1],
  RIGHT = [1, 0],
  VIP = [1];
/** Take the closest free stool. Null when the guest has to eat on the way. */
export function claim(tables, slot, vip, id, now, left, right) {
  for (const seat of vip ? VIP : slot ? RIGHT : LEFT) {
    if (tables[seat]) continue;
    const x = seat ? right : left;
    return (tables[seat] = { id, x, born: now, walk: 12 + Math.round(Math.abs(x - stop(slot, vip)) * 19), paid: false });
  }
  return null;
}
export const mealAt = (t) => RISE + t.walk + SETTLE;
export const tipAt = (t) => mealAt(t) + EAT;
/** Once a tick. `thank` hears about each finished meal exactly once. */
export function tidy(tables, now, thank) {
  for (let seat = 0; seat < tables.length; seat++) {
    const t = tables[seat];
    if (!t) continue;
    const age = now - t.born;
    if (!t.paid && age >= tipAt(t)) {
      t.paid = true;
      thank(seat);
    }
    if (age >= tipAt(t) + THANK + STROLL) tables[seat] = null;
  }
}
