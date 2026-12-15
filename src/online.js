import { levels, collection } from "./catalog.js";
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
  if (!improved && online.canRemove() && !race) return null;
  const result = await online.submit(log);
  const name = online.name();
  const own = result.rows.find(row => row.name === name);
  const who = account?.label?.();
  if (account?.isSignedIn?.()) {
    account.syncScore({ gameId: log.game, difficulty: log.difficulty, score, rank: own?.rank ?? null, boardName: name ?? result.name ?? null }).catch(() => {});
  }
  const suffix = who ? " · " + who : "";
  return {
    rank: own?.rank ?? null,
    name: name ?? result.name ?? null,
    text: own
      ? "Leaderboard #" + own.rank + " · " + name + suffix
      : "Score verified · Beat top 50 to rank" + suffix,
  };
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
    socket(token) {
      if (!room.test(token)) throw new Error("Invalid invite");
      return new WebSocket(base.replace(/^https:/, "wss:") + "/v1/race/" + path + "/" + token);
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
  async function resolveKey({ create = false } = {}) {
    if (account?.scopedScoreKey) {
      const linked = await account.scopedScoreKey(path);
      if (linked && /^[a-f0-9]{48}$/.test(linked)) return linked;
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
    canRemove: () => !!code() || Boolean(account?.current?.()?.hasScoreSeed),
    async submit(log) {
      const run = validate(log);
      const key = await resolveKey({ create: true });
      const result = await request("POST", { key, run });
      try { storage.setItem(scope+".name",result.name); } catch {}
      return result;
    },
    name() {
      try { return (code() || account?.current?.()?.hasScoreSeed) ? storage.getItem(scope+".name") : null; } catch { return null; }
    },
    async remove() {
      const key = await resolveKey({ create: false });
      if (!key) throw new Error("No score is linked to this browser.");
      const result = await request("DELETE", { key });
      if (!result.removed) throw new Error("Unable to confirm removal.");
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
