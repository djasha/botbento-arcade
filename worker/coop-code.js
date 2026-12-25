import { makeRoomCode, roomCode } from "../src/coop-code.js";

// Each short-lived alias owns its own alarm. Never derive a player invite
// from a public watch key, or overwrite another live room on collision.
export const codePath = "/v1/code";
const internal = "https://arcade.internal" + codePath;
const alias = (env, code) => env.ARCADE.get(env.ARCADE.idFromName("code:" + code));

export async function issueCode(env, invite) {
  for (let i = 0; i < 4; i++) {
    const code = makeRoomCode();
    const res = await alias(env, code).fetch(internal, { method: "POST", body: JSON.stringify(invite) });
    if (res.ok) return code;
    if (res.status !== 409) break;
  }
}

export async function resolveCode(env, raw) {
  const code = roomCode(raw);
  if (!code) return null;
  const res = await alias(env, code).fetch(internal);
  return res.ok ? res.json() : null;
}

// Only reachable via a Worker-internal request. The input gate protects
// the read/claim pair and the expiry survives Durable Object hibernation.
export async function codeRequest(storage, request) {
  const entry = request.method === "POST" ? await request.json() : null;
  const current = await storage.get("invite");
  if (entry) {
    if (current) return new Response(null, { status: 409 });
    await Promise.all([storage.put("invite", entry), storage.setAlarm(entry.expires)]);
    return new Response(null, { status: 204 });
  }
  return current?.expires > Date.now() ? Response.json(current) : new Response(null, { status: 404 });
}
