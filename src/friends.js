// Friends without a sign-up: open someone's invite and you see each other's
// games. Your list follows your BotBento account when it is connected, and
// otherwise lives in this browser. Names are generated. You can rename a friend
// for yourself, and that name never leaves the device.
import { arcadeService, randomId } from "./online.js";

const KEY = "botbento.arcade.friends.v1", ON = KEY + ".on", NAMES = KEY + ".names";
const COURSE = "friends/list";
export const inviteCode = hash => /^#friend=([a-f0-9]{48})$/.exec(hash ?? "")?.[1] ?? null;
export const inviteLink = (code, base) => new URL("./#friend=" + code, base).href;
const read = (storage, key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
const write = (storage, key, value) => { try { value === null ? storage?.removeItem(key) : storage?.setItem(key, value); return true; } catch { return false; } };

export function createFriends({ storage, account, base = arcadeService(globalThis.location?.origin, import.meta.env?.VITE_ARCADE_SERVICE), load = globalThis.fetch }) {
  const scope = () => (account?.current?.()?.hasScoreSeed ? ".account" : "");
  async function key(create) {
    if (scope()) return account.scopedScoreKey(COURSE);
    const saved = read(storage, KEY);
    if (/^[a-f0-9]{48}$/.test(saved ?? "")) return saved;
    if (!create) return null;
    const made = randomId(24);
    if (!write(storage, KEY, made) || read(storage, KEY) !== made) throw new Error("This browser can’t save a friends list. Allow site storage and try again.");
    return made;
  }
  async function send(op, extra = {}, { create = false, keepalive = false } = {}) {
    if (!base) throw new Error("Friends are unavailable here.");
    const list = ON + scope(), version = account?.identityVersion?.();
    const mine = await key(create);
    if (!mine) return { name: null, code: null, friends: [] };
    let response;
    try {
      response = await load(base + "/v1/friends", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer", keepalive,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: mine, op, ...extra }),
        signal: AbortSignal.timeout(12000),
      });
    } catch { throw new Error("Connection interrupted. Try again."); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Friends are unavailable right now.");
    if (data.friends) write(storage, list, data.code ? "1" : null);
    // An answer for the last account must not appear under the next one.
    if (list !== ON + scope() || version !== account?.identityVersion?.()) throw new Error("Your account changed. Try again.");
    return data;
  }
  const names = () => { try { return JSON.parse(read(storage, NAMES) ?? "{}") ?? {}; } catch { return {}; } };
  return {
    available: Boolean(base),
    /** True once an invite was made or accepted. Until then nothing is sent. */
    on: () => read(storage, ON + scope()) === "1",
    /** Worth asking for: a connected account may have a list this browser hasn't seen. */
    known() { return this.on() || scope() !== ""; },
    read: () => send("read"),
    invite: renew => send("invite", { renew: Boolean(renew) }, { create: true }),
    add: code => send("add", { code }, { create: true }),
    remove: id => send("remove", { id }),
    leave: () => send("leave"),
    /** Friends added in this browser before the account was connected. */
    waiting: () => scope() !== "" && read(storage, ON) === "1" && /^[a-f0-9]{48}$/.test(read(storage, KEY) ?? ""),
    async move() {
      const data = await send("move", { from: read(storage, KEY) });
      for (const key of [KEY, ON]) write(storage, key, null);
      return data;
    },
    share(play) { return this.on() ? send("play", { play }, { keepalive: true }).catch(() => null) : Promise.resolve(null); },
    nameOf: friend => names()[friend.id] || friend.name,
    rename(id, name) {
      const all = names(), clean = String(name).trim().slice(0, 24);
      if (clean) all[id] = clean; else delete all[id];
      write(storage, NAMES, JSON.stringify(all));
    },
  };
}
