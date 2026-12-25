import { roomCode } from "./coop-code.js";
import { levels, collection, playLink } from "./catalog.js";
import { pack } from "./replay.js";

const hosted = new Set(["https://djasha.github.io", "https://botbento.com", "https://app.botbento.com", "https://arcade.botbento.com"]);
const endpoint = "https://botbento-arcade.diaasha7.workers.dev";
const room = /^[a-f0-9]{32}$/;
export const fromInvite = hash => room.test(hash.slice(6)) && hash.startsWith("#race=") ? hash.slice(6) : null;
export function standings(results,joined,number) {
  if(results.get(number)?.invalid)return "This run could not be verified in the room.";
  const done=[...results].filter(([,v])=>v.done).sort(([a,p],[b,q])=>q.score-p.score||a-b);
  const own=results.get(number);
  const remaining=joined.some(n=>!results.get(n)?.done && !results.get(n)?.invalid);
  const tie=done.filter(([,v])=>v.score===own?.score).length>1;
  const place=!own?.done?"Verifying your run…":remaining?"Waiting for the other finishers…":
    done.length===1?"Run verified":(tie?"Tied for #":"You placed #")+(1+done.filter(([,v])=>v.score>own.score).length);
  return place+(done.length?" · "+done.map(([n,row])=>"P"+n+" "+row.score.toLocaleString("en-US")).join(" / "):"");
}
export function randomId(size = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(size)), n => n.toString(16).padStart(2, "0")).join("");
}

// Forks stay local unless the publisher supplies their own service.
export function arcadeService(origin, configured = "") {
  // "self": this server hosts the game and the service together.
  if (configured === "self") return origin;
  if (configured) {
    try {
      const server = new URL(configured);
      if (server.protocol === "https:" && !server.username && !server.password) return server.origin;
    } catch { /* An invalid optional service never stops local play. */ }
    return null;
  }
  return origin === "https://arcade.botbento.com" ? origin : hosted.has(origin) ? endpoint : null;
}

export const AUTO_SCORE_KEY = "botbento.arcade.autoScore";
export function autoScoreEnabled(storage) {
  try { return storage?.getItem(AUTO_SCORE_KEY) !== "off"; } catch { return true; }
}
export function setAutoScore(storage, enabled) {
  try { storage?.setItem(AUTO_SCORE_KEY, enabled ? "on" : "off"); } catch {}
  return enabled;
}
export async function submitAutomaticScore({ online, storage, log, score, improved, race, account }) {
  if (!online || !log || !(score > 0) || !autoScoreEnabled(storage)) return null;
  if (!improved && (online.hasSubmitted?.() ?? online.canRemove()) && !race) return null;
  const version = account?.identityVersion?.();
  const result = await online.submit(log);
  if (version !== account?.identityVersion?.()) return null;
  const name = online.name();
  const own = result.rows.find(row => row.name === name);
  const who = account?.label?.();
  if (account?.isSignedIn?.()) {
    account.syncScore({ gameId: log.game, difficulty: log.difficulty, score, rank: own?.rank ?? null, boardName: name ?? result.name ?? null }).catch(() => {});
  }
  const suffix = who && who !== name ? " · " + who : "";
  return {
    rank: own?.rank ?? null,
    name: name ?? result.name ?? null,
    text: own
      ? "Leaderboard #" + own.rank + " · " + name + suffix
      : "Score verified · Beat top 50 to rank" + suffix,
  };
}

export async function findRoom(base, raw) {
  const code = roomCode(raw);
  if (!base || !code) throw new Error("Room codes are unavailable here.");
  let res;
  try {
    res = await fetch(base + "/v1/code", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(8000), credentials: "omit", referrerPolicy: "no-referrer",
    });
  } catch { throw new Error("Can’t reach the arcade. Try again."); }
  if (res.status === 429) throw new Error("Please try again in a minute.");
  if (res.status === 404) throw new Error("Room not found. Check the code or ask for a new one.");
  if (!res.ok) throw new Error("Rooms are unavailable right now.");
  const { game, difficulty, token } = await res.json();
  const title = collection.find(g => g.id === game && g.coop?.onlineLockstep);
  if (!title || !levels.includes(difficulty) || typeof token !== "string" || !room.test(token))
    throw new Error("Invalid room invite.");
  return { game, difficulty, token, href: playLink(title, { difficulty }) + "#join=" + token };
}

export function connect(edition, storage, base, account = null) {
  const { game: { id }, difficulty } = edition;
  if (!base || !collection.some(g=>g.id===id) || !levels.includes(difficulty)) return null;
  const path = id + "/" + difficulty;
  const board = scoreBoard(path,storage,base,log => {
    const run = pack(log);
    if (!run.ticks || run.game !== id || run.difficulty !== difficulty) throw new Error("Use a run from this course.");
    return run;
  }, account);
  return {
    ...board,
    findRoom: code => findRoom(base, code),
    socket(token, { createCode, joinOnly } = {}) {
      if (!room.test(token)) throw new Error("Invalid invite");
      const query = createCode ? "?code=create" : joinOnly ? "?join=1" : "";
      return new WebSocket(base.replace(/^http/, "ws") + "/v1/race/" + path + "/" + token + query);
    },
  };
}

export function scoreBoard(path,storage,base,validate,account=null) {
  const scope = "botbento.arcade.board." + path;
  const code = () => {
    try {
      const key = storage?.getItem(scope);
      return /^[a-f0-9]{48}$/.test(key) ? key : null;
    } catch { return null; }
  };
  const version = () => account?.identityVersion?.();
  const linked = () => Boolean(account?.current?.()?.hasScoreSeed);
  const signedIn = () => linked() || Boolean(account?.isSignedIn?.());
  let linkedName = null;
  let linkedVersion;
  function assertCurrent(id) {
    if (version() !== id) throw new Error("Your account changed. Refresh the leaderboard.");
  }
  async function resolveKey({ create = false } = {}) {
    if (signedIn()) {
      const key = await account.scopedScoreKey(path);
      if (!key || !/^[a-f0-9]{48}$/.test(key)) throw new Error("Reconnect BotBento to manage your scores.");
      return key;
    }
    if (code()) return code();
    if (!create) return null;
    const key = randomId(24);
    try {
      storage?.setItem(scope, key);
      if (code() === key) return key;
    } catch {}
    throw new Error("This browser can’t save your player ID. Allow site storage to post and remove scores.");
  }
  async function request(method, data) {
    const ctl = new AbortController();
    const timeout = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(base + "/v1/board/" + path, {
        method, signal: ctl.signal, credentials:"omit", referrerPolicy:"no-referrer",
        ...(data ? { headers: { "Content-Type":"application/json" }, body: JSON.stringify(data) } : {}),
      });
      if (r.status === 429) throw new Error("Please try again in a minute.");
      if (r.status === 422) throw new Error("This run couldn’t be verified. Finish a new game to try again.");
      if (!r.ok) throw new Error("Scores are unavailable right now. You can keep playing.");
      const result = await r.json();
      if (!Array.isArray(result?.rows)) throw new Error("Scores are temporarily unavailable.");
      return result;
    } catch (e) {
      if (e?.name === "AbortError" || e instanceof TypeError) throw new Error("Connection interrupted. Check the leaderboard before trying again.");
      throw e;
    } finally { clearTimeout(timeout); }
  }
  return {
    read: () => request("GET"),
    canRemove: () => signedIn() ? linked() : !!code(),
    hasSubmitted: () => signedIn() ? linkedVersion === version() && !!linkedName : !!code(),
    async submit(log) {
      const run = validate(log);
      const id = version();
      const key = await resolveKey({ create: true });
      assertCurrent(id);
      const handle = linked() && account?.leaderboardHandle?.();
      const result = await request("POST", { key, run, ...(handle && { handle }) });
      assertCurrent(id);
      if (linked()) {
        linkedVersion = id;
        linkedName = result.name;
      } else {
        try { if (code() === key) storage.setItem(scope+".name",result.name); } catch {}
      }
      return result;
    },
    name() {
      if (signedIn()) return linked() && linkedVersion === version() ? linkedName : null;
      try { return code() ? storage.getItem(scope+".name") : null; } catch { return null; }
    },
    async remove() {
      const id = version();
      const key = await resolveKey({ create: false });
      assertCurrent(id);
      if (!key) throw new Error("No score is linked to this browser.");
      const result = await request("DELETE", { key });
      assertCurrent(id);
      if (!result.removed) throw new Error("Unable to confirm removal.");
      if (linked()) {
        linkedName = null;
        return result;
      }
      try {
        if (code() === key) {
          storage.removeItem(scope);
          storage.removeItem(scope+".name");
        }
      } catch {}
      return result;
    },
  };
}
