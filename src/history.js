// What this browser has played: runs, minutes and the last visit to each game.
// It stays on the device. Only friends you invite see a run, and you send it.
const KEY = "botbento.arcade.history.v1", MAX_RUNS = 20, DAY = 86400;
const whole = (n, max = 1e9) => (Number.isFinite(n) && n > 0 ? Math.min(max, Math.floor(n)) : 0);

/** { games: { id: { plays, seconds, last } }, runs: [{ game, level, score, seconds, at }], expert } newest first. */
export function readHistory(storage) {
  const out = { games: {}, runs: [], expert: 0 };
  try {
    const raw = JSON.parse(storage?.getItem(KEY) ?? "null");
    out.expert = whole(raw?.expert);
    for (const [id, g] of Object.entries(raw?.games ?? {}))
      if (/^[a-z]{2,20}$/.test(id) && g) out.games[id] = { plays: whole(g.plays), seconds: whole(g.seconds), last: whole(g.last, 1e14) };
    for (const r of Array.isArray(raw?.runs) ? raw.runs.slice(0, MAX_RUNS) : [])
      if (/^[a-z]{2,20}$/.test(r?.game) && whole(r.at, 1e14))
        out.runs.push({ game: r.game, level: /^(relaxed|expert)$/.test(r.level) ? r.level : "standard", score: whole(r.score), seconds: whole(r.seconds, DAY), at: whole(r.at, 1e14) });
  } catch { /* Private browsing or a damaged save starts empty. */ }
  return out;
}

function change(storage, id, edit) {
  try {
    // Read again each time: another tab may have saved since.
    const data = readHistory(storage);
    edit((data.games[id] ??= { plays: 0, seconds: 0, last: 0 }), data);
    data.runs.length = Math.min(data.runs.length, MAX_RUNS);
    storage?.setItem(KEY, JSON.stringify(data));
  } catch { /* A full or blocked store never stops a game. */ }
}

/** Counts the time one page spends playing one game, and keeps each finished run. */
export function playClock(storage, id, { now = Date.now, signal, doc = globalThis.document, win = globalThis.window } = {}) {
  let since = 0, active = false, unsaved = 0, run = 0;
  function collect() {
    if (since) {
      const spent = Math.max(0, now() - since) / 1000;
      unsaved += spent;
      run += spent;
    }
    since = active && !doc?.hidden ? now() : 0;
  }
  function save(add) {
    collect();
    const seconds = Math.floor(unsaved);
    if (!seconds && !add) return;
    unsaved -= seconds;
    change(storage, id, (game, data) => {
      game.seconds += seconds;
      game.last = now();
      add?.(game, data);
    });
  }
  doc?.addEventListener?.("visibilitychange", () => save(), { signal });
  win?.addEventListener?.("pagehide", () => save(), { signal });
  return {
    /** Call with true while the game is running, and false in menus and when paused. */
    active(on) {
      if (on === active) return;
      collect();
      active = on;
      collect();
      if (!on) save();
    },
    start() { collect(); run = 0; },
    /** A finished run. Returns what a friend may see. */
    finish({ level = "standard", score }) {
      collect();
      const play = { game: id, level, score: whole(score, 1e8), seconds: Math.min(6 * 3600, Math.round(run)) };
      save((game, data) => {
        game.plays++;
        if (level === "expert") data.expert++;
        data.runs.unshift({ ...play, at: now() });
      });
      run = 0;
      return play;
    },
  };
}

export function playtime(seconds) {
  if (seconds < 60) return seconds >= 1 ? "Under a minute" : "0 min";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + " min";
  return Math.floor(minutes / 60) + " h" + (minutes % 60 ? " " + (minutes % 60) + " min" : "");
}

export function ago(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + " h ago";
  const days = Math.floor(minutes / 1440);
  if (days < 14) return days === 1 ? "yesterday" : days + " days ago";
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
