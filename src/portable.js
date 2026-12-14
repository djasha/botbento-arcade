import { collection, editionCode } from "./catalog.js";
import { saveGameFile } from "./game-file.js";

// Only settings that describe an edition enter the file. It is never made
// from the page HTML, a saved run, the current location or a room message.
function race(id) {
  const game=collection.find(g=>g.id===id);
  if(!game) throw new TypeError("Choose an Arcade race");
  return game;
}

export function raceDocument(html,id,settings) {
  const game=race(id);
  const tag='<script data-race="'+game.id+'" data-finish="';
  const original=tag+editionCode({accent:game.accent,difficulty:"standard"})+'">';
  if(!html.includes(original) || html.indexOf(tag)!==html.lastIndexOf(tag))
    throw new Error("Missing edition template");
  return html.replace(original,tag+editionCode(settings)+'">');
}

export async function loadRace(id,settings,load=fetch) {
  const game=race(id);
  const path="offline/"+game.id+".html";
  const options={credentials:"omit",redirect:"error",cache:"no-cache"};
  const [list,file]=await Promise.all([load("./artifacts/manifest.json",options),load("./"+path,options)]);
  if(!list.ok || !file.ok || file.headers.get("content-type")?.split(";")[0].trim()!=="text/html")
    throw new Error("Game package unavailable");
  const info=(await list.json()).games?.find(g=>g.id===game.id)?.offline;
  if(info?.url!==path || info.mode!=="solo" || info.mediaType!=="text/html" ||
      !(Number.isInteger(info.bytes)&&info.bytes>0&&info.bytes<2500000))
    throw new Error("Missing portable game");
  const body=await file.arrayBuffer();
  if(body.byteLength!==info.bytes) throw new Error("Incomplete game");
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",body));
  const sha=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  if(sha!==info.sha256) throw new Error("The game changed during download");
  return raceDocument(new TextDecoder("utf-8",{fatal:true}).decode(body),game.id,settings);
}

export async function saveRace(id,settings,zip) {
  const html=await loadRace(id,settings);
  saveGameFile(id+"-"+editionCode(settings),html,zip);
}
