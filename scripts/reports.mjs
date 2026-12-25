// Read and update player reports from the terminal: npm run reports -- help
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ago, fixBrief, gameSource } from "../src/reports-admin.js";

export const usage = `Arcade reports inbox

  npm run reports -- [list] [--game <id>] [--status open|triaged|in_progress|fixed|wontfix|all]
                     [--category <name>] [--priority <name>] [--search <text>] [--limit 25] [--json]
  npm run reports -- summary [--json]
  npm run reports -- show <id> [--brief] [--json]
  npm run reports -- update <id> [--status fixed] [--priority high] [--commit <sha>] [--note "..."]
  npm run reports -- fix <id> --commit <sha> [--note "..."]

list shows open reports unless --status says otherwise. --brief prints a task for an agent.
Token: ARCADE_ADMIN_TOKEN, or the file ~/.config/botbento-arcade/admin-token
Server: ARCADE_URL, or https://arcade.botbento.com`;

const setup = `No admin token found. Set ARCADE_ADMIN_TOKEN, or save the token once:

  mkdir -p ~/.config/botbento-arcade
  (umask 077; cat > ~/.config/botbento-arcade/admin-token)   # paste the token, then press Ctrl+D

It must match the Worker's ARCADE_ADMIN_TOKEN secret.`;

export async function findToken(env = process.env, home = homedir()) {
  const given = env.ARCADE_ADMIN_TOKEN?.trim();
  if (given) return given;
  try { return (await readFile(join(home, ".config", "botbento-arcade", "admin-token"), "utf8")).trim(); }
  catch (error) {
    if (error.code === "ENOENT") return "";
    throw new Error("Can't read the admin token file: " + error.code);
  }
}

/** The token only travels over HTTPS, or to a server on this machine. */
export function serverAddress(value = "https://arcade.botbento.com") {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    throw new Error("ARCADE_URL must be an https address, or http on localhost");
  return url.origin;
}

/** Turn the arguments into one request. Throws a readable error when they don't fit. */
export function parseCommand(argv) {
  const text = { type: "string" }, flag = { type: "boolean" };
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    game: text, status: text, category: text, priority: text, search: text, limit: text, commit: text, note: text, json: flag, brief: flag, help: { ...flag, short: "h" },
  } });
  const [command = "list", id, ...extra] = positionals;
  if (values.help || command === "help") return { command: "help" };
  const accepts = { list: ["game", "status", "category", "priority", "search", "limit"], summary: [], show: ["brief"],
    update: ["status", "priority", "commit", "note"], fix: ["commit", "note"] }[command];
  if (!accepts) throw new Error("Unknown command: " + command);
  const stray = Object.keys(values).find(name => name !== "json" && !accepts.includes(name));
  if (stray) throw new Error(command + " does not take --" + stray);
  const base = "/v1/admin/reports", { json = false, brief = false } = values;
  const single = ["show", "update", "fix"].includes(command);
  if (extra.length || !single && id) throw new Error("Unexpected argument: " + (single ? extra[0] : id));
  if (command === "summary") return { command, json, path: base + "/summary", method: "GET" };
  if (command === "list") {
    const { game, status = "open", category, priority, search, limit = "25" } = values;
    if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 200) throw new Error("--limit takes a number from 1 to 200");
    const query = new URLSearchParams({ status, limit });
    for (const [key, value] of Object.entries({ game, category, priority, q: search })) if (value) query.set(key, value);
    return { command, json, path: base + "?" + query, method: "GET" };
  }
  if (!/^(?:R-)?[0-9a-f]{6}$/i.test(id ?? "")) throw new Error("Give a report ID such as R-4A9F2C");
  const path = base + "/R-" + id.slice(-6).toUpperCase();
  if (command === "show") return { command, json, brief, path, method: "GET" };
  const data = {};
  for (const [key, value] of Object.entries({ status: command === "fix" ? "fixed" : values.status, priority: values.priority, fixCommit: values.commit, agentNote: values.note }))
    if (value !== undefined) data[key] = value;
  if (command === "fix" && !values.commit) throw new Error("fix needs --commit <sha>");
  if (!Object.keys(data).length) throw new Error("Nothing to update. Use --status, --priority, --commit or --note");
  return { command, json, path, method: "PATCH", data };
}

const line = r => [r.id, r.priority.padEnd(8), r.status.padEnd(11), r.game.padEnd(12), r.category.padEnd(11), ("x" + r.occurrences).padEnd(4), ago(r.lastSeenAt).padEnd(10),
  r.message.replace(/\s+/g, " ").slice(0, 90)].join("  ");
const tally = counts => Object.entries(counts).filter(([, n]) => n).map(([name, n]) => name + " " + n).join(", ") || "none";

function full(r) {
  const facts = { Game: r.game, Code: gameSource(r).replaceAll("`", ""), Category: r.category, Status: r.status, Priority: r.priority, Source: r.source, Tags: r.tags.join(", "),
    Reported: new Date(r.createdAt).toISOString(), "Last seen": new Date(r.lastSeenAt).toISOString(), Occurrences: r.occurrences,
    Resolved: r.resolvedAt && new Date(r.resolvedAt).toISOString(), "Fix commit": r.fixCommit, "Agent note": r.agentNote };
  const { errors = [], ...context } = r.context;
  return [r.id, ...Object.entries({ ...facts, ...context }).filter(([, value]) => value !== null && value !== "").map(([name, value]) => "  " + (name + ":").padEnd(13) + value),
    "", r.message, ...(r.latestMessage ? ["", "Latest repeat:", r.latestMessage] : []), ...(errors.length ? ["", "Errors:", ...errors.map(e => "  " + e)] : [])].join("\n");
}

export function format({ command, brief }, result) {
  if (command === "list") return result.reports.length
    ? [...result.reports.map(line), "", `${result.reports.length} of ${result.total} shown. Next: npm run reports -- show <id> --brief`].join("\n") : "No reports match.";
  if (command === "summary") return [`${result.total} reports`, "Status:   " + tally(result.byStatus), "Game:     " + tally(result.byGame), "Category: " + tally(result.byCategory),
    ...(result.recentOpen.length ? ["", "Recent open:", ...result.recentOpen.map(line)] : [])].join("\n");
  if (command === "show") return brief ? fixBrief(result.report) : full(result.report);
  const r = result.report;
  return `${r.id} is ${r.status}, priority ${r.priority}${r.fixCommit ? ", commit " + r.fixCommit : ""}`;
}

/** Run one command and return its exit code. */
export async function run(argv, { env = process.env, home, load = fetch, print = console.log, warn = console.error } = {}) {
  try {
    const request = parseCommand(argv);
    if (request.command === "help") { print(usage); return 0; }
    const server = serverAddress(env.ARCADE_URL || undefined), token = await findToken(env, home);
    if (!token) { warn(setup); return 1; }
    const response = await load(server + request.path, {
      method: request.method, redirect: "error", signal: AbortSignal.timeout(20000), body: request.data && JSON.stringify(request.data),
      headers: { Authorization: "Bearer " + token, ...(request.data ? { "Content-Type": "application/json" } : {}) },
    }).catch(error => { throw new Error("Can't reach " + server + ": " + (error.cause?.code ?? error.message)); });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.ok) throw new Error((result?.error ?? "Unexpected answer from " + server) + " (" + response.status + ")");
    print(request.json ? JSON.stringify(result, null, 2) : format(request, result));
    return 0;
  } catch (error) {
    warn("Reports: " + error.message + (error.code?.startsWith("ERR_PARSE_ARGS") ? "\n\n" + usage : ""));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await run(process.argv.slice(2));
