// A board is scoped to an edition of one game at one difficulty.
// Scores are calculated here. Neither a display name nor a claimed total is accepted.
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

export function table(db){
  db.exec("CREATE TABLE IF NOT EXISTS runs (player TEXT PRIMARY KEY, score INTEGER NOT NULL, recorded INTEGER NOT NULL)");
  db.exec("CREATE INDEX IF NOT EXISTS leaders ON runs(score DESC, recorded, player)");
  function rows(){
    return [...db.exec("SELECT player,score FROM runs ORDER BY score DESC,recorded,player LIMIT 50")].map((r,i)=>({rank:i+1,name:alias(r.player),score:r.score}));
  }
  return {
    read:rows,
    remove(player){db.exec("DELETE FROM runs WHERE player=?",player)},
    submit(player, raw, game, difficulty){
      const run=game==="lantern"
        ? (difficulty==="standard" ? checkLanternReplay(raw) : null)
        : checkReplay(raw,{game,difficulty});
      if(!run || run.score<1)return null;
      db.exec("INSERT INTO runs(player,score,recorded) VALUES(?,?,?) ON CONFLICT(player) DO UPDATE SET score=excluded.score,recorded=excluded.recorded WHERE excluded.score>runs.score",player,run.score,Date.now());
      // Fixed storage budget. A lower score never displaces a better run.
      db.exec("DELETE FROM runs WHERE player IN (SELECT player FROM runs ORDER BY score DESC,recorded,player LIMIT -1 OFFSET 50)");
      const top=rows();
      const name=alias(player);
      return {name,score:run.score,rows:top};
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
