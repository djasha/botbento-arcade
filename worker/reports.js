// The Arcade reports inbox. Players send a report from any game; the team and
// its agents read and update them with an admin token.
// One Arena object named "/reports" holds every report in its SQLite storage.
// A report never holds an address, a cookie, an email or an invitation: the
// text is cleaned here, at the edge, before it reaches storage.

export const reportsPath = "/reports";
export const sources = ["ingame", "game-page", "showcase", "home"];
export const categories = ["bug", "graphics", "controls", "performance", "audio", "gameplay", "idea"];
export const statuses = ["open", "triaged", "in_progress", "fixed", "wontfix"];
export const priorities = ["low", "normal", "high", "critical"];
export const MAX_BODY = 8192, MAX_REPORTS = 5000;

const publicPath = "/v1/reports", adminPath = "/v1/admin/reports";
const gameId = /^[a-z0-9][a-z0-9-]{0,31}$/, tagId = /^[a-z0-9-]{2,32}$/;
const closed = status => status === "fixed" || status === "wontfix";
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

// ---- Privacy ----

const removed = "[removed]";
// Control characters could drive a terminal, and direction overrides or tag
// characters can hide text from the person reading it.
const unseen = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/gu;

/** Keep where a link points, never its login, query or fragment. */
function link(raw) {
  try {
    const url = new URL(raw);
    const host = /^[\d.]+$|^\[/.test(url.hostname) ? "[ip]" : url.host;
    // A stack frame ends in :line:column, which would go with the query.
    const place = url.search || url.hash ? /(?::\d{1,7}){1,2}(?=\)?$)/.exec(raw)?.[0] ?? "" : "";
    return url.protocol + "//" + host + url.pathname + place;
  } catch { return "[link]"; }
}

const cleaners = [
  [/\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s"'<>`]+/gi, link],
  // Links without a scheme: /blockzero.html?room=…, arcade.botbento.com#party=…
  [/(?<![\w.~%/-])([\w.~%-]*(?:\/|\.html?)[\w.~%/-]*)[?#][^\s"'<>]+/gi, "$1"],
  [/(?<![\w.-])((?:[\w-]+\.)+[a-z]{2,})[?#][^\s"'<>]+/gi, "$1"],
  [/[?#&][\w.%-]+=[^\s"'<>]*/g, ""],
  [/%(?:3f|23|26)[^\s"'<>]*/gi, ""],
  [/(?<![\p{L}\p{N}_.+%-])[\p{L}\p{N}_.+%-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, "[email]"],
  [/\bbearer\s+[\w.~+/=-]{6,}/gi, removed],
  [/\beyJ[\w-]+(?:\.[\w-]+){1,2}/g, removed],
  [/\b(?:sk|pk|gh[a-z]|github_pat|xox[a-z])[-_][\w-]{16,}/g, removed],
  [/\b[\w-]*(?:token|secret|password|passwd|cookie|authorization|api[ _-]?key)["']?\s*[:=]\s*["']?[^\s"',;]+/gi, removed],
  [/\b(?:[\w-]*[_-])?(?:party|room|fps|watch|race|join|friend|ticket|access|seat|session|key)=[^\s"'<>,;]*/gi, removed],
  // Rooms, seats and friend codes are long runs of hexadecimal, even in a path.
  [/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{20,}/gi, removed],
  [/\b(?=\w*\d)[A-Za-z0-9_]{32,}/g, removed],
  // A browser version such as Chrome/138.0.0.0 stays. An address inside a path does not.
  [/(?<![\w.]|(?<![\w./-])[a-z]{1,30}\/)\d{1,3}(?:\.\d{1,3}){3}(?!\.?\d)/gi, "[ip]"],
  [/(?<![\w:])(?:(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6})(?![\w:])/gi, "[ip]"],
  [/([\\/](?:home|users)[\\/]+)[^\\/\s]+/gi, "$1[user]"],
];

/** Remove anything that could identify a person or let someone into their room. */
export function scrub(text) {
  let clean = String(text).replace(/\r\n?/g, "\n").replace(unseen, "");
  for (const [pattern, value] of cleaners) clean = clean.replace(pattern, value);
  return clean.trim();
}

/** A page address, reduced to its path. */
export function cleanRoute(route) {
  const path = String(route).trim().split(/[?#]/)[0];
  try { return scrub(new URL(scrub(path), "https://arcade.invalid").pathname).slice(0, 200); }
  catch { return ""; }
}

// ---- Validation ----

const short = (value, size) => typeof value === "string" || Number.isFinite(value)
  ? scrub(String(value).slice(0, 2000)).replace(/\s+/g, " ").slice(0, size) : "";

/** Diagnostics help, but a bad one never blocks a player's report. */
function cleanContext(raw) {
  const context = {};
  if (typeof raw.route === "string") context.route = cleanRoute(raw.route.slice(0, 2000));
  for (const [key, size] of [["viewport", 40], ["version", 40], ["mode", 40], ["difficulty", 40], ["ua", 300]]) context[key] = short(raw[key], size);
  const fps = typeof raw.fps === "string" && raw.fps.trim() ? Number(raw.fps) : raw.fps;
  if (Number.isFinite(fps) && fps >= 0 && fps <= 1000) context.fps = Math.round(fps * 10) / 10;
  const errors = Array.isArray(raw.errors) ? raw.errors.slice(-8).map(e => typeof e === "string" ? scrub(e.slice(0, 2000)).slice(0, 400) : "").filter(Boolean) : [];
  if (errors.length) context.errors = errors;
  return Object.fromEntries(Object.entries(context).filter(([, value]) => value !== ""));
}

/** Check and clean one submission. Returns { report } or { error }. */
export function cleanReport(data) {
  const fail = error => ({ error });
  if (!isObject(data)) return fail("Send a JSON report");
  const { game, source, category, tags = [], context = {} } = data;
  if (typeof game !== "string" || !gameId.test(game)) return fail("Choose a game");
  if (!sources.includes(source)) return fail("Unknown report source");
  if (!categories.includes(category)) return fail("Choose a category");
  const message = typeof data.message === "string" ? data.message.trim() : "";
  if (message.length < 8 || message.length > 1200) return fail("Describe it in 8 to 1200 characters");
  if (tags !== null && (!Array.isArray(tags) || tags.length > 6 || !tags.every(tag => typeof tag === "string" && tagId.test(tag)))) return fail("Invalid tags");
  if (context !== null && !isObject(context)) return fail("Invalid context");
  return { report: { game, source, category, message: scrub(message) || removed, tags: [...new Set(tags ?? [])], context: cleanContext(context ?? {}) } };
}

/** The same problem in the same words gets the same fingerprint. */
export function fingerprint({ game, category, message }) {
  const words = message.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  return [game, category, (words || message).slice(0, 120).trim()].join("|");
}

/** Check an admin's changes. Returns { patch } or { error }. */
export function cleanPatch(data) {
  const fail = error => ({ error });
  if (!isObject(data) || !Object.keys(data).length) return fail("Nothing to update");
  const patch = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "status" && statuses.includes(value)) patch.status = value;
    else if (key === "priority" && priorities.includes(value)) patch.priority = value;
    else if (key === "fixCommit" && (value === null || value === "")) patch.fixCommit = null;
    else if (key === "fixCommit" && typeof value === "string" && /^[0-9a-f]{7,40}$/i.test(value)) patch.fixCommit = value.toLowerCase();
    else if (key === "agentNote" && (value === null || typeof value === "string" && value.trim().length <= 1000)) patch.agentNote = value?.replace(unseen, "").trim() || null;
    else return fail("Invalid " + key.slice(0, 40));
  }
  return { patch };
}

/** Read the inbox filters from a query. Returns { filter } or { error }. */
export function cleanFilter(query) {
  const filter = {};
  for (const [key, allowed] of [["status", statuses], ["category", categories], ["priority", priorities]]) {
    const value = query.get(key);
    if (!value || value === "all") continue;
    if (!allowed.includes(value)) return { error: "Unknown " + key };
    filter[key] = value;
  }
  const game = query.get("game");
  if (game && game !== "all") {
    if (!gameId.test(game)) return { error: "Unknown game" };
    filter.game = game;
  }
  const whole = (key, fallback, low, high) => {
    const value = query.get(key);
    return value && /^\d{1,9}$/.test(value) ? Math.min(high, Math.max(low, Number(value))) : fallback;
  };
  return { filter: { ...filter, q: (query.get("q") ?? "").trim().slice(0, 100), limit: whole("limit", 50, 1, 200), offset: whole("offset", 0, 0, 1e6) } };
}

// ---- Storage ----

const newId = () => "R-" + Array.from(crypto.getRandomValues(new Uint8Array(3)), n => n.toString(16).padStart(2, "0")).join("").toUpperCase();
const read = row => ({
  id: row.id, game: row.game, source: row.source, category: row.category, message: row.message, latestMessage: row.latest_message,
  tags: JSON.parse(row.tags), context: JSON.parse(row.context), status: row.status, priority: row.priority,
  fixCommit: row.fix_commit, agentNote: row.agent_note, occurrences: row.occurrences, fingerprint: row.fingerprint,
  createdAt: row.created_at, updatedAt: row.updated_at, lastSeenAt: row.last_seen_at, resolvedAt: row.resolved_at,
});
// Work first, urgent work before that, then the newest.
const rank = "CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END";
const order = " ORDER BY resolved_at IS NOT NULL," + rank + ",last_seen_at DESC,created_at DESC,id";
const columns = { status: "status", priority: "priority", fixCommit: "fix_commit", agentNote: "agent_note" };

export function reportTable(db, { now = Date.now, id = newId, max = MAX_REPORTS } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, game TEXT NOT NULL, source TEXT NOT NULL, category TEXT NOT NULL,
    message TEXT NOT NULL, latest_message TEXT, tags TEXT NOT NULL, context TEXT NOT NULL, status TEXT NOT NULL, priority TEXT NOT NULL,
    fix_commit TEXT, agent_note TEXT, occurrences INTEGER NOT NULL, fingerprint TEXT NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, resolved_at INTEGER)`);
  db.exec("CREATE INDEX IF NOT EXISTS report_prints ON reports(fingerprint)");
  const rows = (sql, ...values) => [...db.exec(sql, ...values)];
  const find = key => rows("SELECT * FROM reports WHERE id=?", key)[0];
  const tally = (column, where = "") => Object.fromEntries(rows(`SELECT ${column} AS name,count(*) AS n FROM reports ${where} GROUP BY ${column} ORDER BY n DESC,name`).map(r => [r.name, r.n]));
  const counts = () => ({
    byStatus: { ...Object.fromEntries(statuses.map(s => [s, 0])), ...tally("status") },
    byGame: tally("game"), byCategory: tally("category"), openByGame: tally("game", "WHERE status='open'"),
  });

  return {
    submit(report) {
      const at = now(), print = fingerprint(report);
      // A repeat adds to the report still being worked on. After a fix it is news, so it opens a new one.
      const [same] = rows("SELECT * FROM reports WHERE fingerprint=? AND resolved_at IS NULL LIMIT 1", print);
      if (same) {
        const context = !JSON.parse(same.context).errors && report.context.errors ? JSON.stringify(report.context) : same.context;
        db.exec("UPDATE reports SET occurrences=occurrences+1,last_seen_at=?,latest_message=?,context=? WHERE id=?",
          at, report.message === same.message ? same.latest_message : report.message, context, same.id);
        return { id: same.id, createdAt: same.created_at };
      }
      let key = id();
      while (find(key)) key = id();
      db.exec(`INSERT INTO reports(id,game,source,category,message,tags,context,status,priority,occurrences,fingerprint,created_at,updated_at,last_seen_at)
        VALUES(?,?,?,?,?,?,?,'open','normal',1,?,?,?,?)`,
      key, report.game, report.source, report.category, report.message, JSON.stringify(report.tags), JSON.stringify(report.context), print, at, at, at);
      // Fixed storage budget. Finished reports go first, then the oldest of the least urgent.
      const [{ n }] = rows("SELECT count(*) AS n FROM reports");
      if (n > max) db.exec(`DELETE FROM reports WHERE id IN (SELECT id FROM reports WHERE id<>? ORDER BY resolved_at IS NULL,${rank} DESC,last_seen_at LIMIT ?)`, key, n - max);
      return { id: key, createdAt: at };
    },
    list({ q = "", limit = 50, offset = 0, ...filter }) {
      const where = [], values = [];
      for (const key of ["game", "status", "category", "priority"]) if (filter[key]) { where.push(key + "=?"); values.push(filter[key]); }
      // instr, because Durable Objects cap a LIKE pattern at 50 bytes.
      if (q) {
        where.push("instr(lower(id||' '||game||' '||message||' '||coalesce(latest_message,'')||' '||tags||' '||context||' '||coalesce(agent_note,'')||' '||coalesce(fix_commit,'')),lower(?))>0");
        values.push(q);
      }
      const from = " FROM reports" + (where.length ? " WHERE " + where.join(" AND ") : "");
      return {
        reports: rows("SELECT *" + from + order + " LIMIT ? OFFSET ?", ...values, limit, offset).map(read),
        total: rows("SELECT count(*) AS n" + from, ...values)[0].n, counts: counts(),
      };
    },
    summary() {
      const all = counts();
      return { total: Object.values(all.byStatus).reduce((a, b) => a + b, 0), ...all,
        recentOpen: rows("SELECT * FROM reports WHERE status='open' ORDER BY last_seen_at DESC,id LIMIT 10").map(read) };
    },
    get(key) { const row = find(key); return row ? read(row) : null; },
    update(key, patch) {
      const row = find(key);
      if (!row) return null;
      const at = now(), values = { updated_at: at };
      for (const [name, value] of Object.entries(patch)) values[columns[name]] = value;
      if (patch.status) values.resolved_at = !closed(patch.status) ? null : row.status === patch.status ? row.resolved_at : at;
      db.exec("UPDATE reports SET " + Object.keys(values).map(name => name + "=?").join(",") + " WHERE id=?", ...Object.values(values), key);
      return read(find(key));
    },
    remove(key) {
      if (!find(key)) return false;
      db.exec("DELETE FROM reports WHERE id=?", key);
      return true;
    },
  };
}

/** Runs inside the storage object. Only this Worker can reach it. */
export function reportCall(table, { op, id, report, patch, filter }) {
  if (op === "submit") return table.submit(report);
  if (op === "list") return table.list(filter);
  if (op === "summary") return table.summary();
  if (op === "get") return table.get(id);
  if (op === "update") return table.update(id, patch);
  if (op === "remove") return table.remove(id);
  throw new Error("Unknown request");
}

// ---- Requests ----

export const isReportsPath = path => path === publicPath || path === adminPath || path.startsWith(adminPath + "/");

const reply = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
const refuse = (error, status = 400, headers) => reply({ ok: false, error }, status, headers);

/** Read a small JSON body, counting the bytes that really arrive. */
async function readJson(request) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json" || !request.body) return { error: "Send JSON", status: 400 };
  const large = { error: "Report is too long", status: 413 };
  if (Number(request.headers.get("Content-Length")) > MAX_BODY) return large;
  const reader = request.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, raw = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BODY) { await reader.cancel(); return large; }
      raw += decoder.decode(value, { stream: true });
    }
    return { data: JSON.parse(raw + decoder.decode()) };
  } catch { return { error: "Invalid JSON", status: 400 }; }
}

const hash = async text => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

/** Compare digests in full, so timing tells nothing about the token or its length. */
export async function sameSecret(given, expected) {
  const [a, b] = await Promise.all([hash(given), hash(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

/** call(message) reaches the storage object. trusted holds the origins that may send reports. */
export async function handleReports(request, env, trusted, call) {
  const url = new URL(request.url);
  try {
    return url.pathname === publicPath ? await submit(request, url, env, trusted, call) : await admin(request, url, env, call);
  } catch {
    return withOrigin(refuse("The reports inbox is taking a break", 503), allowedOrigin(request, url, trusted));
  }
}

// A page may always talk to the server it came from. A proxy may end TLS, so compare the host only.
function allowedOrigin(request, url, trusted) {
  const origin = request.headers.get("Origin");
  return origin && url.pathname === publicPath && (trusted.has(origin) || URL.canParse(origin) && new URL(origin).host === url.host) ? origin : null;
}

function withOrigin(response, origin) {
  if (!origin) return response;
  for (const [name, value] of [["Access-Control-Allow-Origin", origin], ["Vary", "Origin"], ["Access-Control-Allow-Methods", "POST, OPTIONS"],
    ["Access-Control-Allow-Headers", "Content-Type"], ["Access-Control-Max-Age", "3600"]]) response.headers.set(name, value);
  return response;
}

async function submit(request, url, env, trusted, call) {
  const origin = allowedOrigin(request, url, trusted);
  if (!origin) return refuse("Send reports from the arcade", 403);
  const answer = async () => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (request.method !== "POST") return refuse("Invalid request", 405, { Allow: "POST, OPTIONS" });
    // The address only counts requests. It is never passed on or stored.
    if (!(await env.WRITES.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" })).success) return refuse("Try again in a minute", 429);
    const body = await readJson(request);
    if (body.error) return refuse(body.error, body.status);
    const { report, error } = cleanReport(body.data);
    if (error) return refuse(error);
    const { id, createdAt } = await call({ op: "submit", report });
    return reply({ ok: true, id, game: report.game, status: "open", createdAt }, 201);
  };
  return withOrigin(await answer(), origin);
}

async function admin(request, url, env, call) {
  const expected = env.ARCADE_ADMIN_TOKEN?.trim();
  if (!expected) return refuse("The reports inbox has no admin token yet", 503);
  const given = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1] ?? request.headers.get("X-Arcade-Admin-Token") ?? "";
  if (!await sameSecret(given.trim(), expected)) return refuse("Wrong or missing admin token", 401, { "WWW-Authenticate": "Bearer" });

  const { method } = request, rest = url.pathname.slice(adminPath.length + 1);
  const only = methods => refuse("Invalid request", 405, { Allow: methods });
  if (!rest) {
    if (method !== "GET") return only("GET");
    const { filter, error } = cleanFilter(url.searchParams);
    return error ? refuse(error) : reply({ ok: true, ...await call({ op: "list", filter }) });
  }
  if (rest === "summary") return method === "GET" ? reply({ ok: true, ...await call({ op: "summary" }) }) : only("GET");
  const missing = () => refuse("No such report", 404), id = rest.toUpperCase();
  if (!/^R-[0-9A-F]{6}$/.test(id)) return missing();
  if (method === "GET") {
    const report = await call({ op: "get", id });
    return report ? reply({ ok: true, report }) : missing();
  }
  if (method === "PATCH") {
    const body = await readJson(request);
    if (body.error) return refuse(body.error, body.status);
    const { patch, error } = cleanPatch(body.data);
    if (error) return refuse(error);
    const report = await call({ op: "update", id, patch });
    return report ? reply({ ok: true, report }) : missing();
  }
  if (method === "DELETE") return await call({ op: "remove", id }) ? reply({ ok: true, id, deleted: true }) : missing();
  return only("GET, PATCH, DELETE");
}
