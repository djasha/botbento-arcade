import { meta as lantern } from "./lantern/meta.js";
import { coopConfig } from "./coop.js";
import { meta as coast } from "./games/coastline/meta.js";
import { meta as sky } from "./games/skyloom/meta.js";
import { meta as roofs } from "./games/afterglow/meta.js";
import { meta as water } from "./games/breakwater/meta.js";
import { meta as ion } from "./games/ionwake/meta.js";
import { meta as frost } from "./games/frostline/meta.js";
import { meta as star } from "./games/starvault/meta.js";

import { meta as sun } from "./games/sunspire/meta.js";
import { meta as iron } from "./games/ironveil/meta.js";
import { meta as road } from "./games/ironroad/meta.js";
import { meta as wreck } from "./games/wreckforge/meta.js";
import { meta as apex } from "./games/apexgt/meta.js";
import { meta as block } from "./games/blockzero/meta.js";

import { meta as bentokitchen } from "./games/bentokitchen/meta.js";
import { meta as crumbs } from "./games/crumbcircuit/meta.js";
import { meta as kaze } from "./games/kazedrift/meta.js";
import { meta as turbokart } from "./games/turbokart/meta.js";
import { meta as pawsfury } from "./games/pawsfury/meta.js";
import { meta as mosslight } from "./games/mosslight/meta.js";
import { meta as starlight } from "./games/starlight/meta.js";
import { meta as wash } from "./games/nitrowash/meta.js";

export const collection = [
  [coast, "coastline", "Road race", "Signal red", "Overtake on a wet mountain road."],
  [sky, "skyloom", "Flight", "Lagoon", "Fly the gardens above the clouds."],
  [roofs, "afterglow", "Parkour", "Vermilion", "Take the last post over the rooftops."],
  [water, "breakwater", "Sea rescue", "Rescue orange", "Light the beacons before landfall."],
  [ion, "ionwake", "Hover racing", "Solar flare", "Skim the salt flats and chase the gold line."],
  [frost, "frostline", "Alpine racing", "Alpine fire", "Carve through the glacier at sunrise."],
  [star, "starvault", "Orbital racing", "Ion lime", "Thread plasma rings above a gas giant."],
  [sun, "sunspire", "Story & roleplay", "Jade", "Recover the seal and awaken the courtyard."],
  [iron, "ironveil", "Fighting", "Ember", "Duel rivals with combos, waves and EX supers."],
  [road, "ironroad", "Wasteland racing", "Rust orange", "Outrun five rivals across a broken freight overpass."],
  [wreck, "wreckforge", "Demolition", "Hazard amber", "Bring down towers one column at a time."],
  [apex, "apexgt", "GT racing", "Riviera blue", "Chase the win around a wet harbour at twilight."],
  [block, "blockzero", "First-person shooter", "Sunset coral", "Hold the block with friends or bots."],
  [bentokitchen, "bentokitchen", "Cooking", "Persimmon", "Run a bento stall with a friend."],
  [turbokart, "turbokart", "Kart racing", "Pepper red", "Drift for a Team Cup or race head-to-head."],
  [pawsfury, "pawsfury", "Brawler", "Fire orange", "Fight a clockwork army or duel a friend."],
  [mosslight, "mosslight", "Puzzle adventure", "Lantern gold", "Link two lanterns to wake a stone giant."],
  [starlight, "starlight", "Fashion & rhythm", "Runway pink", "Tailor two looks and strike a pose on the beat."],
  [wash, "nitrowash", "Desert racing", "Weathered turquoise", "Race six war-cars through a flooded red canyon."],
  [crumbs, "crumbcircuit", "Toy car racing", "Candy red", "Dodge a kitten on three household tracks."],
  [kaze, "kazedrift", "Downhill racing", "Coral", "Skate a wet coast road from the clouds to the harbour."],
].map(([meta,id,genre,paint,intro],i)=>({
  ...meta, id, genre, paint, intro, number:String(i+1).padStart(2,"0"),
  cover:"./covers/"+id+".webp", model:"./artifacts/"+id+".glb",
  project:"https://app.botbento.com/projects/arcade-"+id,
  source:"https://github.com/djasha/botbento-arcade/tree/main/src/games/"+id,
}));

// A party keeps four seats across games, even when the match only fits two.
const pairs = new Set(collection.filter(game => coopConfig(game)?.twoOnly).map(game => game.id));
export const isPairGame = id => pairs.has(id);

// Racing simulation IDs stay separate from the full, browsable catalogue.
export const titles = [...collection, {
  ...lantern, id:"lantern", genre:"Light puzzle", intro:lantern.tagline,
  cover:"./covers/lantern.webp", model:"./artifacts/lantern.glb",
  project:"https://app.botbento.com/projects/arcade-lantern",
  source:"https://github.com/djasha/botbento-arcade/tree/main/src/lantern",
}];
export const featured=collection.find(game=>game.id==="apexgt") ?? collection[0];
export const repo="https://github.com/djasha/botbento-arcade";
export const levels = ["standard","relaxed","expert"];
export const seed = 721;
export const pretty = s=>s.charAt(0).toUpperCase()+s.slice(1);
export const points = n=>Number(n).toLocaleString("en-US");
export const colourOK = s => /^[a-f0-9]{6}$/i.test(s??"");
export function editionCode({accent,difficulty}) {
  if (!levels.includes(difficulty) || typeof accent!=="string" || !/^#[0-9a-f]{6}$/i.test(accent))
    throw new TypeError("Choose a finish and difficulty");
  return difficulty+"-"+accent.slice(1).toLowerCase();
}
export function forkLink(game,selection) {
  const title=collection.find(g=>g.id===game.id);
  if (!title) throw new TypeError("Choose an Arcade race");
  return title.project+"/fork?edition="+editionCode(selection);
}
export function readLink(query,pathname="") {
  const p=new URLSearchParams(query);
  const game=collection.find(g=>pathname.endsWith("/"+g.id+".html"))??collection.find(g=>g.id===p.get("game"));
  const level=p.get("level"), paint=p.get("paint");
  const difficulty=levels.includes(level)?level:"standard";
  const accent=colourOK(paint)?"#"+paint.toLowerCase():game?.accent;
  const target=/^[1-9][0-9]{0,7}$/.test(p.get("beat")??"")?Number(p.get("beat")):0;
  return {game,accent,difficulty,target};
}
export function playLink(game,{difficulty="standard",accent=game.accent,target}={},staticPage=import.meta.env?.PROD) {
  const p=new URLSearchParams({game:game.id});
  if(difficulty!=="standard" && levels.includes(difficulty))p.set("level",difficulty);
  if(accent!==game.accent && /^#[0-9a-f]{6}$/i.test(accent))p.set("paint",accent.slice(1));
  if(Number.isInteger(target)&&target>0&&target<1e8)p.set("beat",String(target));
  if(!staticPage)return "./?"+p;
  p.delete("game");
  return "./"+game.id+".html"+(p.size?"?"+p:"");
}
export function best(storage, game, difficulty, result) {
  const key="botbento.arcade.v1."+game.id+"."+difficulty;
  let value=0;
  try {
    const raw=storage?.getItem(key);
    if(/^\d{1,8}$/.test(raw||""))value=Number(raw);
    if(Number.isSafeInteger(result)&&result>value&&result<1e8){
      storage?.setItem(key,String(result));
      value=result;
    }
  } catch { /* Private browsing can disable storage. */ }
  return value;
}
export function choicePrompt(game,{accent,difficulty},base){
  return [
    "Make my own edition of "+game.title+" in BotBento.",
    "Start from the game source at "+game.source+" and manifest "+new URL("./artifacts/manifest.json",base)+". Read README.md and GAME_API.md, then work only in src/games/"+game.id+"/ unless I approve a shared change.",
    "Keep the controls and score rules. Use "+accent+" for the accent and "+difficulty+" difficulty.",
    "Show me one visual choice at a time with a recommendation. If I say you decide, use your defaults. Show the playable result, before and after images, and the reusable model. Keep code in the project files. Ask before publishing or spending credits."
  ].join("\n");
}
