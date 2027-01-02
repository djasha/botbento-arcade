import { titles, isPairGame } from "./catalog.js";
import { icon } from "./icons.js";
import { esc } from "./releases.js";

const typeOf = g => isPairGame(g.id) ? g.genre + " · 2 players only" :
  g.id === "lantern" ? "Same puzzle · Play at your pace" :
  g.id === "blockzero" ? "Private match · Team deathmatch" :
  g.id === "ironveil" ? "Duel · Score race with 3 or 4" : g.genre + " · Live race";
const image = g => "./covers/compact/" + g.id + ".webp";
const btn = (key, text, glyph, cls="", disabled=false) => '<button data-do="'+key+'" class="'+cls+'"'+
  (disabled ? " disabled" : "")+' aria-label="'+esc(text)+'">'+icon(glyph,18)+(cls.includes("round")?"":esc(text))+'</button>';
const heading = (title, button) => '<header><img width="36" height="36" alt="" src="./favicon.svg"><h1>'+title+'</h1>'+button+'</header>';
const subheading = (title,action,label=action) => '<header class="pt-sub"><h1>'+title+'</h1>'+
  '<button data-do="close" aria-label="'+action+'">'+icon("back",16)+label+'</button></header>';
// The cover also lights the page behind it. Its small copy is enough for a glow.
const aura = g => '<img class="pt-aura" alt="" src="'+image(g)+'">';
const hero = (g,choose) => '<div class="pt-art"><img alt="" fetchpriority="high" srcset="'+image(g)+' 480w, ./covers/card/'+g.id+'.webp 1120w" sizes="(max-width:639px) 100vw, 680px" src="'+image(g)+'">'+
  (choose ? btn("pick","Switch game","grid","pt-switch") : "")+'<div><p class="pt-tags">'+typeOf(g).split(" · ").map(tag=>'<small>'+esc(tag)+'</small>').join("")+
  '</p><h2>'+esc(g.title)+'</h2><p>'+esc(g.intro)+'</p></div></div>';
export const getGame = id => titles.find(g => g.id === id);

const pill = (kind,text) => '<small class="pt-pill pt-'+kind+'">'+text+'</small>';
// Four rows always, so nobody's row moves when a friend arrives. The open seat
// is a second way to invite once the main button has become Start or Ready.
function roster(p,invite) {
  const rows = p.seats.map(s=>{
    const status = !s.online ? "Reconnecting" : p.phase === "loading" && s.inRound ? (s.loaded ? "Loaded" : "Loading…") :
      p.phase === "playing" ? (s.inRound ? "Playing" : "Next round") :
      (s.ready || p.host === s.n) ? "Ready" : "Waiting";
    const name = s.name || "Player " + s.n;
    const self = s.n === p.you, ok = ["Ready","Playing","Loaded"].includes(status);
    return '<li class="'+(ok?"pt-on":s.online?"":"pt-away")+'"><i data-slot="'+s.n+'" aria-hidden="true">'+esc(Array.from(s.name || String(s.n))[0].toUpperCase())+'</i>'+
      (self?'<button data-do="name" aria-label="Edit your party name"><b dir="auto">'+esc(s.name || "Add name")+'</b>'+icon("mix",14)+'</button>':
        '<strong><b dir="auto">'+esc(name)+'</b></strong>')+
      (self?pill("you","You"):"")+(p.host===s.n?pill("host","Host"):"")+(s.bot?pill("bot","Bot"):"")+
      '<span class="pt-state'+(ok?" pt-ok":"")+'">'+status+'</span></li>';
  });
  for(let n=rows.length;n<4;n++){
    const first=n===p.seats.length;
    rows.push('<li class="pt-open"'+(first?"":' aria-hidden="true"')+'><i aria-hidden="true">+</i>'+
      (first && invite ? '<button data-do="invite" aria-label="Invite a friend to the open seat"><b>Open seat</b><span class="pt-add">Invite</span></button>' :
        '<strong><b>Open seat</b></strong>'+(first?'<span>Waiting for a friend</span>':""))+'</li>');
  }
  return rows.join("");
}

const notes = {
  creating:"Starting your party…", connecting:"Joining party…", offline:"Reconnecting…", retry:"Can’t reach the party",
  expired:"This invite expired", full:"This party is full", elsewhere:"Playing in another window", left:"You left the party",
  unavailable:"Parties aren’t available on this server", welcome:"Join this party?", create:"Start a party?",
};
export function entryView(g,status,embedded) {
  const join = status === "welcome", create = status === "create";
  const retry = status === "retry" || status === "offline" || status === "full";
  const line = join || create ? "Invite up to three friends. Stay together when you switch games." :
    status === "full" ? "There’s space for four. Try again when someone leaves." :
    status === "expired" ? "Ask the host for a new party link." : "";
  const exit = embedded ? btn("exit","Back to Arcade","back") : '<a href="./">'+icon("back")+'Arcade</a>';
  return aura(g) + heading("Party",exit) + hero(g,false)+'<section class="pt-info" role="status"><h3>'+notes[status]+'</h3>'+
    (line ? '<p>'+line+'</p>' : "")+'</section><footer>'+
    (join || create ? btn("join",join?"Join party":"Start party","users","pt-main") :
    retry ? btn("retry","Try again","replay","pt-main") :
    ["expired","left","elsewhere"].includes(status)?btn("new","Start a new party","users","pt-main"):"")+"</footer>";
}

function gamePicker(current,large) {
  const options=[current,...titles.filter(g=>g!==current)];
  const items=options.map(g=>{
    const selected=g===current, pair=isPairGame(g.id);
    return '<button data-do="select" data-id="'+g.id+'" aria-pressed="'+selected+'"'+(large&&pair?" disabled":"")+
      '><img alt="" src="'+image(g)+'" width="64" height="44" decoding="async">'+
      '<span>'+esc(g.title)+'<small>'+esc(g.genre)+(pair?'<em>2 players only</em>':"")+'</small></span>'+icon(selected?"check":"next",16)+'</button>';
  }).join("");
  return '<div class="pt-picker">'+subheading("Choose a game","Back to party","Party")+
    '<label>'+icon("search",18)+'<input type="search" placeholder="Find a game or genre" aria-label="Find a game or genre" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-controls="pt-games"><output aria-live="polite"></output></label></div>'+
    '<div class="pt-results"><p class="pt-hint">'+(large?"Two-player games need a smaller party.":"Everyone switches together.")+'</p>'+
    '<div id="pt-games" class="pt-list">'+items+'</div><p class="pt-empty" hidden>No games found. Try another name or genre.</p></div>';
}

const nickname = /^[\p{L}\p{N}_ -]{1,18}$/u;
export function partyName(value) {
  const name = typeof value==="string" ? value.trim() : "";
  return nickname.test(name) ? name : "";
}

// Offer a nickname locally. Only the name the player saves goes to the party.
export function suggestedName(profile) {
  if(!profile?.canSync || /[@:]/.test(profile.displayName))return "";
  return partyName(profile.displayName) || partyName(profile.handle);
}

// What party-page.js says once the link is on the clipboard.
const copiedNote = "Invite link copied.";
export function panelView(p,screen,embedded,notice,canShare=false) {
  const host = p.you===p.host, current=getGame(p.game);
  const here=p.seats.filter(s=>s.online);
  const tooMany=game=>here.length>2 && isPairGame(game);
  const choose=p.phase==="lobby" && tooMany(p.game);
  if(screen==="games" && host) return gamePicker(current,here.length>2);
  if (screen==="name") return subheading("Party name","Cancel")+
    '<section class="pt-name" aria-label="Edit party name"><label>Only your party will see this name<input name="name" maxlength="18" required autocomplete="off" dir="auto" placeholder="Your nickname" value="'+esc(p.seats.find(s=>s.n===p.you)?.name)+'"></label>'+
    '<button type="button" class="pt-suggestion" hidden><img src="./favicon.svg" width="28" height="28" alt=""><span>Use BotBento name<bdi></bdi></span>'+icon("next",18)+'</button>'+
    '<p role="status"></p>'+btn("save","Save name","check","pt-main")+'<button type="button" data-do="retry" hidden class="pt-main">Reconnect</button></section>';
  const me=p.seats.find(s=>s.n===p.you);
  const team=here.filter(s=>s.inRound), count=team.length;
  const playing=p.phase==="playing", loading=p.phase==="loading";
  const alone=here.length===1, full=p.seats.length===4, ready=here.filter(s=>s.ready||s.n===p.host).length;
  const action = loading && me.inRound ? btn("back","Cancel loading","close") :
    playing && me.inRound ? btn("back",host?"Regroup":"Return to party","back") :
    p.phase!=="lobby" ? btn("wait","Waiting for next round","history","",true) :
    choose ? (host ? btn("pick","Switch game","grid","pt-main") : "") :
    host && !alone ? (ready===here.length ? btn("launch","Start game","play","pt-main") :
      btn("launch",ready+" of "+here.length+" ready","users","pt-wait",true)) :
    !host ? btn("ready",me.ready?"Ready · Undo":"Ready up","check",me.ready?"pt-undo":"pt-main") : "";
  const first=alone && !full && !action;
  const copied=notice===copiedNote;
  const copy='<button data-do="copy" class="pt-copy'+(copied?" pt-done":"")+'" aria-label="'+(copied?"Invite link copied":"Copy invite link")+'">'+
    icon(copied?"check":"copy",18)+'<span>'+(copied?"Link copied":"Copy<em> invite</em> link")+'</span></button>';
  return aura(current)+(embedded?"":heading("Party",""))+
    '<div class="pt-cols">'+hero(current,host&&!loading)+
    '<div class="pt-people"><div class="pt-caption"><h3>Party size <small>'+here.length+' / 4</small></h3>'+
    (canShare&&!full?btn("share","Share party link","share","round"):"")+'</div><ul>'+roster(p,!first)+'</ul>'+
    '<p role="status" class="pt-hint">'+esc(notice || (loading?team.filter(s=>s.loaded).length+" of "+count+" loaded":
      choose?(host?"2 players only. Switch games to play with everyone.":"2 players only. The host can switch games."):
      alone?"One link works for every game.":playing&&!me.inRound?"You’re in for the next round.":
      p.phase!=="lobby"?"":!host?"The host starts when everyone is ready.":ready===here.length?"Everyone’s ready. Play together.":""))+'</p></div></div>'+
    '<footer>'+btn("leave","Leave","close","pt-leave")+(full?"":copy)+
    (first?btn("invite",embedded?"Invite friends":"Invite","users","pt-main"):action)+'</footer>';
}
