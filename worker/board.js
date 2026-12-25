// A board is scoped to an edition of one game at one difficulty.
// Recompute scores here. Only BotBento can confirm a public username.
import { checkReplay } from "../src/verify-run.js";
import { MAX_REPLAY_BYTES } from "../src/replay.js";
import { checkLanternReplay } from "../src/lantern/replay.js";
import { watchKey } from "../src/watch-key.js";

const coursePath = /^\/v1\/(board|race|watch)\/([a-z]+)\/([a-z]+)(?:\/([0-9a-f]{32}))?$/;

export function matchCourse(pathname, games, levels) {
  const path = coursePath.exec(pathname);
  if (!path) return null;
  const [, kind, game, difficulty, room] = path;
  if (game === "lantern") {
    return kind === "board" && difficulty === "standard" && !room
      ? { kind, game, difficulty, room: false }
      : null;
  }
  const isRoom = kind === "race" || kind === "watch";
  if (!games.has(game) || !levels.includes(difficulty) || Boolean(room) !== isRoom) {
    return null;
  }
  return { kind, game, difficulty, room: isRoom };
}

export async function objectName(pathname, course) {
  if (!course?.room) return pathname;
  const token = pathname.slice(pathname.lastIndexOf("/") + 1);
  const key = course.kind === "race" ? await watchKey(token) : token;
  return `/v1/watch/${course.game}/${course.difficulty}/${key}`;
}

const colors = ["Amber","Jade","Blue","Gold","Rose","Pearl","Mint","Indigo","Silver","Iris","Jet","Scarlet","Lime","Azure","Coral","Copper"];
const mascots = ["Swift","Puffin","Tern","Owl","Skate","Dolphin","Seal","Piper","Comet","Fox","Kite","Wren","Otter","Finch","Gecko","Ray"];
export const maxBody = MAX_REPLAY_BYTES + 256;
export const alias = hash => colors[parseInt(hash[0],16)] + " " + mascots[parseInt(hash[1],16)] + " " + hash.slice(2,6).toUpperCase();

export async function playerId(key, scope){
  if(typeof key !== "string" || !/^[a-f0-9]{48}$/.test(key))return;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(scope + "/" + key));
  return Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2,"0")).join("");
}

// Check the scoped digest only after replay verification. Never forward a key,
// seed, cookie, replay or access token. An outage still leaves a playable board.
async function verifiedName(handle, player, gameId, difficulty) {
  const ctl = new AbortController();
  const timeout = setTimeout(() => ctl.abort(), 1800);
  try {
    const res = await fetch("https://app.botbento.com/api/arcade/leaderboard-name", {
      method: "POST", headers: { "content-type": "application/json" },
      redirect: "error", credentials: "omit", signal: ctl.signal,
      body: JSON.stringify({handle, player, gameId, difficulty}),
    });
    if (res.ok && (await res.json())?.name === "@" + handle) return "@" + handle;
  } catch {}
  finally { clearTimeout(timeout); }
  return null;
}

export function table(db){
  db.exec("CREATE TABLE IF NOT EXISTS runs (player TEXT PRIMARY KEY, score INTEGER NOT NULL, recorded INTEGER NOT NULL)");
  db.exec("CREATE INDEX IF NOT EXISTS leaders ON runs(score DESC, recorded, player)");
  // Separate from runs so existing score tables need no rewrite.
  db.exec("CREATE TABLE IF NOT EXISTS board_names (player TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL)");
  const from = "SELECT r.player,r.score,r.recorded,n.name FROM runs r LEFT JOIN board_names n ON r.player=n.player ";
  const highest = from + "ORDER BY r.score DESC,r.recorded,r.player ";
  function rows(){
    return [...db.exec(highest + "LIMIT 50")]
      .map((r,i)=>({rank:i+1,name:r.name || alias(r.player),score:r.score}));
  }
  function record(player, score, name) {
    db.exec("INSERT INTO runs(player,score,recorded) VALUES(?,?,?) ON CONFLICT(player) DO UPDATE SET score=excluded.score,recorded=excluded.recorded WHERE excluded.score>runs.score",player,score,Date.now());
    // Fixed storage budget. A lower score never displaces a better run.
    db.exec("DELETE FROM runs WHERE player IN (SELECT player FROM runs ORDER BY score DESC,recorded,player LIMIT -1 OFFSET 50)");
    db.exec("DELETE FROM board_names WHERE player=? OR player NOT IN (SELECT player FROM runs)",player);
    if(name) db.exec("INSERT OR REPLACE INTO board_names(player,name) SELECT player,? FROM runs WHERE player=?",name,player);
    return {name:name || alias(player),score,rows:rows()};
  }
  return {
    read:rows,
    highlights(){
      const [top] = db.exec(highest + "LIMIT 1");
      const recent = [...db.exec(from + "ORDER BY r.recorded DESC,r.player LIMIT 6")];
      return {top,recent};
    },
    remove(player){
      db.exec("DELETE FROM board_names WHERE player=?",player);
      db.exec("DELETE FROM runs WHERE player=?",player);
    },
    submit(player,raw,game,difficulty,handle){
      const run=game==="lantern"
        ? (difficulty==="standard" ? checkLanternReplay(raw) : null)
        : checkReplay(raw,{game,difficulty});
      if(!run || run.score<1)return null;
      if (typeof handle === "string" && /^[a-z][a-z0-9_]{2,29}$/.test(handle)) {
        return verifiedName(handle,player,game,difficulty).then(name => record(player,run.score,name));
      }
      return record(player,run.score,null);
    },
  };
}

export async function body(request) {
  const type=request.headers.get("content-type")?.split(";")[0]?.trim();
  if(type!=="application/json" || !request.body || Number(request.headers.get("content-length"))>maxBody) return;
  const reader=request.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,raw="";
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>maxBody){await reader.cancel();return}
      raw+=decoder.decode(value,{stream:true});
    }
    const data=JSON.parse(raw+decoder.decode());
    if(data && typeof data==="object" && !Array.isArray(data))return data;
  }catch{return}
}
