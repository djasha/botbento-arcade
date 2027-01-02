import { localForm } from "../../local-form.js";
import { menuPad, navigate } from "./input.js";
import { palette, glass } from "./ui-style.js";
import { handoffFpsCall, VOICE } from "./comms.js";
import { isBattle, squads, defaultSquad, defaultCount, playerCap, readRules, rulesForm, ruleTags } from "./rules.js";
import { defaultVisibility } from "./privacy.js";
import { createAccount, connectLink } from "../../account.js";
import { slotTag } from "./loadouts.js";
import { WEAPONS, gunAt } from "./weapons.js";
import { fpsMatchCard, inviteFpsChat } from "../../invite.js";
import { createFpsProfileClient } from "./net.js";
import { mergeProfile } from "../../../worker/fps-profile.js";
import { drawMapBlueprint } from "./map-blueprint.js";
import { mapNames as maps } from "./maps/catalog.js";

const modes={tdm:"Team Deathmatch",ffa:"Free for All",hardpoint:"Hardpoint",domination:"Domination",br:"Battle Royale",resurgence:"Resurgence BR"};
const noop=()=>{};
const defaults=mergeProfile(null,{});
function playerName(name) {
  let result="";
  for (const c of name.replace(/[<>\x00-\x1f]/g,"").trim()) {
    if (new TextEncoder().encode(result+c).length>20) break;
    result+=c;
  }
  return result || "Operator";
}

const regions={wnam:"North America West",enam:"North America East",weur:"Western Europe",eeur:"Eastern Europe",apac:"Asia Pacific",me:"Middle East"};
/** The room in a pasted code or link, and whether the link was made for spectators. Null if there is none. */
export function readRoomCode(text) {
  let value=String(text??"").trim();
  // A BotBento Chat link carries the invitation encoded.
  try { value=decodeURIComponent(value); } catch {}
  const [,kind,room]=/(?:^|[#&])(watch|fps)=([^&#\s]*)/.exec(value)??[];
  const roomId=kind?room:value;
  return /^[a-zA-Z0-9_-]{1,64}$/.test(roomId)?{roomId,watch:kind==="watch"}:null;
}
/** Best first: a free seat, then people to play with, then the shortest way there. */
export function sortServers(rooms,pings={}) {
  const ping=room=>pings[room.region]??Infinity;
  return [...rooms].sort((a,b)=>!!b.open-!!a.open || !!b.humanCount-!!a.humanCount ||
    ping(a)-ping(b) || b.humanCount-a.humanCount);
}
/** Every word has to be somewhere on the card. Room ids are hexadecimal, so short words do not search them. */
export function matchesServer(room,query) {
  const id=room.roomId.toLowerCase();
  const card=[maps[room.map],room.map,modes[room.mode],room.mode,room.region,regions[room.region],room.name,
    room.voiceMode+" voice",room.hasPasscode && "passcode",ruleTags(room.rules)].filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every(word=>card.includes(word) || (word.length>3 && id.includes(word)));
}
const pingGrade=ms=>ms==null?"unknown":ms<60?"good":ms<=120?"fair":"poor";
const plural=(n,word)=>n+" "+word+(n===1?"":"s");
const capital=text=>text.charAt(0).toUpperCase()+text.slice(1);
const regionOf=roomId=>/^bz_([a-z]+)_/.exec(roomId)?.[1];
const voices={team:"Team voice",all:"Open voice",off:"Voice off"};
const access={private:"Private",open:"Unlisted",public:"Public"};
/** The rules of a room as a player would say them. */
const spoken=rules=>ruleTags(rules).replace(/\b(standard|beginner|hardened|expert) · (auto|\d+)/,
  (_,skill,count)=>capital(skill)+" bots"+(count==="auto"?"":" × "+count)).replace(/ · all$/," · All weapons");
// Friends who can stand together in a lobby, as the party of the room code has it.
const SQUAD=4;

// Keep a separate guest profile. Never carry account A's local edits to B.
// Counters are high-water marks. On first sign-in import distinct guest builds,
// prefer cloud settings, then replay edits made while the GET was in flight.
export function createLobbySync({account,url,initial={},localProfile,onProfile=noop,onSync=noop,fetchImpl,storage}) {
  let guest=mergeProfile(null,initial)??defaults, current, closed=false;
  const report=(session,state)=>{
    if (session!==current || closed) return;
    onProfile(structuredClone(session.profile));
    onSync(state,session.user);
  };
  async function flush(session=current) {
    clearTimeout(session.timer);
    if (session.saving) return session.saving;
    if (!session.client || !session.dirty) return;
    session.saving=(async()=>{
      while (session.dirty) {
        session.dirty=false;
        try {
          const saved=await session.client.save(session.profile);
          if (!session.dirty) session.profile=saved;
          if (!session.dirty) report(session,"Synced");
        } catch {
          session.dirty=true;
          report(session,"Save pending");
          if (!closed && current===session) session.timer=setTimeout(()=>flush(session),10000);
          break;
        }
      }
      session.saving=null;
    })();
    return session.saving;
  }
  async function load(session) {
    const {user}=session;
    try {
      const deviceKey=user?await account.scopedScoreKey("blockzero/profile"):undefined;
      if (closed || session!==current) return;
      if (user && !deviceKey) {
        session.localOnly=true;
        session.pending=[];
        return report(session,"Account sync unavailable");
      }
      const client=createFpsProfileClient({url,deviceKey,storage,fetchImpl});
      const cloud=await client.load();
      if (closed || session!==current) return;
      const merged=mergeProfile(session.profile,cloud);
      if (!merged) throw new Error("Invalid save");
      const seen=new Set();
      merged.builds=[...cloud.builds,...session.profile.builds].filter(b=>{
        // A named slot counts once, whatever it is called on either side.
        const tag=slotTag(b.name), key=tag?"F"+tag:b.name || JSON.stringify(b);
        if (seen.has(key)) return false;
        seen.add(key); return true;
      }).slice(0,12);
      if (JSON.stringify(cloud.settings)===JSON.stringify(defaults.settings)) merged.settings=session.profile.settings;
      if (JSON.stringify(cloud)===JSON.stringify(defaults)) merged.operatorId=session.profile.operatorId;
      if (user) merged.displayName=playerName(user.displayName);
      for (const patch of session.pending) Object.assign(merged,mergeProfile(merged,patch));
      session.pending=[];
      session.profile=merged;
      if (!user) guest=merged;
      session.client=client;
      session.dirty=JSON.stringify(merged)!==JSON.stringify(cloud);
      report(session,session.dirty?"Saving":"Synced");
      await flush(session);
    } catch {
      if (closed || session!==current) return;
      report(session,"Offline · retrying");
      session.timer=setTimeout(()=>load(session),10000);
    }
  }
  const unlisten=account.listen(user=>{
    if (current) void flush(current);
    const session=current={user,profile:localProfile?mergeProfile(null,localProfile())??structuredClone(defaults):structuredClone(guest),pending:[]};
    report(session,"Loading");
    session.ready=load(session);
  });
  return {
    get ready(){return current.ready;},
    get profile(){return structuredClone(current.profile);},
    save(patch) {
      const next=mergeProfile(current.profile,patch);
      if (closed || !next) return false;
      if (JSON.stringify(next)===JSON.stringify(current.profile)) return true;
      current.profile=next;
      if (!current.user) guest=next;
      if (!current.client) {
        if (!current.localOnly) current.pending.push(structuredClone(patch));
      }
      else {
        current.dirty=true;
        clearTimeout(current.timer);
        current.timer=setTimeout(()=>flush(),500);
      }
      report(current,current.client?"Saving":"Local");
      return true;
    },
    async authorize(){
      const session=current;
      await session.ready;
      await flush(session);
      if (closed || session!==current || !session.client || session.dirty)
        throw new Error("Sync your profile before joining a match.");
      return session.client.authorize();
    },
    async now(){
      const session=current;
      await session.ready;
      if (session!==current) return;
      if (!session.client) {clearTimeout(session.timer);return load(session);}
      session.dirty=true;
      report(session,"Saving");
      await flush(session);
    },
    flush:()=>flush(),
    destroy(){closed=true; unlisten(); return flush();}
  };
}

const squadOptions=squads.map((name,i)=>`<option value="${i+1}">${name}</option>`).join("");
const options=items=>Object.entries(items).map(([id,name])=>`<option value="${id}">${name}</option>`).join("");
// Dark glass with a lit top edge, as on the Home dock. --accent is mint for arenas, amber for battles.
const pane=`border:1px solid #c8ecff2e;background:linear-gradient(90deg,var(--accent),#ffffff59 45%,#ffffff14) top/100% 1px no-repeat,
  linear-gradient(112deg,color-mix(in srgb,var(--accent) 11%,transparent),transparent 42%),#09131ab8;`;
const template=`
<style>
:host{${palette}--emerald:#5df2a2;--accent:var(--mint);display:block;position:absolute;inset:0;overflow:auto;z-index:30;color:#faffff;color-scheme:dark;
  background:radial-gradient(ellipse at 80% 0,#4fe9da14,transparent 55%),linear-gradient(160deg,#050b10e0,#050a0fc7);
  -webkit-backdrop-filter:blur(13px);backdrop-filter:blur(13px);
  font:600 15px/1.35 Arial,sans-serif;container-type:inline-size;scrollbar-width:thin}
[hidden],:host([hidden]){display:none!important}
*{box-sizing:border-box}
main{padding:clamp(12px,1.9vmin,28px) clamp(12px,2.6vmin,32px);display:grid;gap:clamp(10px,1.2vmin,14px);grid-template-columns:minmax(0,1fr)}
main>*{width:min(100%,1440px);margin-inline:auto}
header,nav,.bar,.find,#code-form,.tags{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header,section,dialog{${glass}}
header,section{-webkit-backdrop-filter:none;backdrop-filter:none}
header{gap:clamp(8px,2cqw,24px);padding-right:6px;box-shadow:inset 0 -1px #4fe9da50}
section{padding:clamp(12px,1.75vmin,22px) clamp(12px,2.2vmin,24px)}
.bar{justify-content:space-between}
h1,h2,h3,p{margin:0}h1,h2,h3,button,legend{font:1.3em/1 var(--num);letter-spacing:.055em;text-transform:uppercase}
h1{font-size:clamp(20px,2.5cqw,32px)}h1 span,output,a{color:var(--mint)}h2{font-size:2em}h3{font-size:1.45em}
small{display:block;font:500 .9em/1.4 Arial,sans-serif;color:var(--pale)}
button,input,select{min-height:44px;border:1px solid #c8ecff33;border-radius:2px;background:#ffffff0c;padding:9px 14px;color:inherit;max-width:100%}
select,input{font:inherit;min-width:0}option{color:white;background:#10171b}
select{appearance:none;padding-right:32px;text-overflow:ellipsis;
  background:linear-gradient(45deg,transparent 50%,var(--mint) 0) calc(100% - 18px) 50%/5px 5px no-repeat,linear-gradient(-45deg,transparent 50%,var(--mint) 0) calc(100% - 13px) 50%/5px 5px no-repeat,#ffffff0c}
button,select{cursor:pointer}button:enabled:hover{background:var(--blade);box-shadow:inset 0 -2px var(--mint)}
:is(select,input):hover{border-color:#4fe9da80}
:is(select,input):focus{border-color:var(--mint);box-shadow:0 0 0 1px var(--mint),0 0 18px #4fe9da30}
:host([data-pad]) :focus,:focus-visible{outline:3px solid var(--gold);outline-offset:-3px}
button:disabled{opacity:.5;cursor:default}
#back{min-height:48px;background:var(--blade);box-shadow:inset 0 -2px var(--mint);color:var(--mint);border-color:#4fe9da50}
#account{margin-left:auto;color:var(--mint);background:#14383166;font-size:.9em;overflow-wrap:anywhere}
#account a,#account b:not(:empty){display:inline-flex;align-items:center;min-height:44px;padding:6px 12px;text-decoration:none}
#account small:not(:empty){display:inline;padding-right:12px;color:inherit}
.primary{clip-path:var(--cut);color:#17120a;border:0;font-size:1.6em;padding-inline:24px}
.primary,.primary:enabled:hover{background:linear-gradient(90deg,#ffb33c,#ffb33c00 70%) 100% 0/36% 100% no-repeat,
  repeating-linear-gradient(112deg,#17120a26 0 3px,transparent 3px 11px) 100% 0/36% 100% no-repeat,linear-gradient(100deg,#ffdc90,#ffb640 52%,#ff9d24);box-shadow:inset 0 1px #fff4cb,inset 0 -2px #a8560a66}
.primary:enabled:hover{filter:brightness(1.08)}
.primary:focus-visible,:host([data-pad]) .primary:focus{outline-color:#17120a;outline-offset:-5px}
.kicker{color:var(--accent);font:700 12px/1 Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase}
.tags{gap:6px}
.tags em{font:700 11.5px/1.25 Arial,sans-serif;letter-spacing:.04em;padding:4px 8px;border:1px solid #d5eef52b;background:#04101a8c;color:#dfecf0}
.tags .mode{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 45%,transparent);background:color-mix(in srgb,var(--accent) 15%,#04101a99);text-transform:uppercase}
.tags .region{letter-spacing:.07em}.tags .lock{color:var(--gold);border-color:#ffb84a59;background:#3b2b0f99}
.battle{--accent:var(--gold)}

/* One strip for a message, a join in progress and the way back after one that failed. */
#link{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap;position:sticky;top:8px;z-index:2;padding:8px 8px 8px 18px;border:1px solid #ffb84a66;
  background:linear-gradient(90deg,var(--gold) 3px,transparent 3px),linear-gradient(100deg,#ffb84a1f,transparent 50%),#0a141bf2;box-shadow:0 12px 40px #0006}
#link:has(#notice:empty){display:none}
#notice{display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;flex:1 1 240px;min-width:0;min-height:44px;overflow-wrap:anywhere;color:#ffdca4}
#notice[title]:not([title=""])::after{content:attr(title);order:1;font:500 13px/1.4 Arial,sans-serif;color:var(--pale)}
#notice button{order:2;margin-left:auto}#notice .stop::before{content:attr(aria-label)}
#recover{display:flex;gap:8px;flex:0 1 auto;min-width:0}#recover .primary{font-size:1.3em;min-width:136px}
#link:has(.busy){border-color:#4fe9da73;background:linear-gradient(90deg,var(--mint) 3px,transparent 3px),linear-gradient(100deg,#4fe9da1f,transparent 50%),#0a141bf2}
#link:has(.busy)::after{content:"";position:absolute;inset:auto 0 0;height:2px;background:linear-gradient(90deg,transparent,var(--mint),transparent) 50% 0/46% 100% no-repeat #4fe9da33}
#notice.busy{color:var(--mint)}
#notice.busy::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--mint);box-shadow:0 0 12px var(--mint)}

nav>*{flex:1 1 150px}nav>button{flex:0 0 auto}nav .primary{min-width:190px}
#direct{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px 24px;align-items:center;margin-top:12px;padding-top:12px;border-top:1px solid #ffffff17}
#code-form{gap:6px 0}
#code-form label{flex:0 0 auto;padding-right:14px;color:var(--pale);font-size:13px}
#code-form input{flex:1 1 150px;width:0;border-right:0;font-variant-numeric:tabular-nums}
#code-form input::placeholder,#search::placeholder{color:var(--pale);opacity:.85}
#code-form button{min-width:76px}#code-form button+button{border-left:0}
#code-form [type=submit]{color:var(--mint);border-color:#4fe9da80;background:#14383199}
#code-form input[data-state=ok]{border-color:var(--emerald);background:#5df2a214}
#code-form input[data-state=part]{border-color:#ffb84a8c}
#code-error,#code-hint{flex-basis:100%;font:500 13px/1.4 Arial,sans-serif}:is(#code-error,#code-hint):empty{display:none}
#code-hint{color:var(--pale)}#code-hint.ok{color:var(--emerald)}
.warning{color:#ffcf8f}
#terms{overflow-wrap:anywhere;font-size:13px}#terms b{color:var(--mint)}

.head{gap:10px 16px}.head>div:first-child{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin-right:auto}
#count{padding:4px 11px;border:1px solid #4fe9da50;border-radius:99px;background:#14383166;color:var(--mint);font-size:13px;font-variant-numeric:tabular-nums}
.find{flex:1 1 250px;max-width:420px;flex-wrap:nowrap;min-width:0}#search{flex:1 1 90px;width:0}
.find .check{display:flex;align-items:center;gap:8px;min-height:44px;padding-inline:13px;border:1px solid #c8ecff33;white-space:nowrap;cursor:pointer}
.find .check:hover{border-color:#4fe9da80}.find .check input{min-height:0;height:18px;width:18px;margin:0}
.find .check:has(:checked){color:var(--mint);border-color:#4fe9da80;background:var(--blade);box-shadow:inset 0 -2px var(--mint)}
.find .check:focus-within{outline:3px solid var(--gold);outline-offset:-3px}.find .check input{outline:0!important;box-shadow:none!important}
#refresh{min-width:136px}
#list{margin-top:12px;display:grid;gap:7px;grid-template-columns:minmax(0,1fr)}
.row{${pane}position:relative;display:grid;align-items:center;grid-template-columns:136px minmax(0,1fr) minmax(190px,250px) 96px 212px;gap:10px 22px;padding:8px 14px 8px 8px;box-shadow:inset 3px 0 var(--accent)}
.row:hover{border-color:color-mix(in srgb,var(--accent) 60%,transparent);box-shadow:inset 3px 0 var(--accent),0 0 22px color-mix(in srgb,var(--accent) 14%,transparent)}
.row.shut{--accent:#7f929b}.row.shut .info b{color:var(--pale)}.row.shut .plan{opacity:.55}
.plan{position:relative;border:1px solid #c1fffa59;background:#07141e;box-shadow:0 4px 14px #04101980}
.plan canvas{aspect-ratio:16/9;object-fit:cover}
.plan::before{content:"";position:absolute;inset:-1px;pointer-events:none;
  background:linear-gradient(var(--accent) 0 0) 0 0/10px 2px,linear-gradient(var(--accent) 0 0) 0 0/2px 10px,linear-gradient(var(--accent) 0 0) 100% 100%/10px 2px,linear-gradient(var(--accent) 0 0) 100% 100%/2px 10px;background-repeat:no-repeat}
.info{min-width:0;display:grid;gap:5px}
.row b{display:block;overflow-wrap:anywhere;font:400 25px/1 var(--num);letter-spacing:.04em;text-transform:uppercase}
.row small{overflow-wrap:anywhere;font-size:13px}
.seats{display:grid;gap:8px;font-size:13px;font-variant-numeric:tabular-nums}
.meter{display:flex;height:8px;overflow:hidden;background:#ffffff1f}
/* One notch for each seat, as long as they can be told apart. */
.meter[data-seats]{-webkit-mask:repeating-linear-gradient(90deg,#000 0 calc(100%/var(--seats) - 2px),#0000 0 calc(100%/var(--seats)));mask:repeating-linear-gradient(90deg,#000 0 calc(100%/var(--seats) - 2px),#0000 0 calc(100%/var(--seats)))}
.meter i{background:linear-gradient(180deg,#9cfff3,var(--mint) 45%)}.meter i+i{background:#7d929b}
.row output,.pill{display:inline-flex;align-items:center;gap:7px;justify-self:start;padding:5px 10px;border:1px solid;border-radius:99px;font:600 13px/1.2 Arial,sans-serif;white-space:nowrap;font-variant-numeric:tabular-nums;background:#04101a99}
.row output::before{content:"";width:13px;height:11px;--on:currentColor;--off:#ffffff33;
  background:linear-gradient(var(--on) 0 0) 0 100%/3px 4px,linear-gradient(var(--two,var(--off)) 0 0) 50% 100%/3px 7px,linear-gradient(var(--three,var(--off)) 0 0) 100% 100%/3px 11px;background-repeat:no-repeat}
[data-ping=good]{color:#4fe9da;--two:currentColor;--three:currentColor}[data-ping=fair]{color:#ffcf6b;--two:currentColor}[data-ping=poor]{color:#ff6b6b}[data-ping=unknown]{color:var(--pale)}
.row [data-ping=unknown]::before{--on:#ffffff33}
.actions{display:flex;gap:8px}.actions button{min-width:88px;flex:1}
.actions button:first-child:enabled{color:#062420;border-color:#9cfff3;background:linear-gradient(180deg,#7ff5e8,#37cdbe)}
.actions button:first-child:enabled:hover{background:linear-gradient(180deg,#b5fff6,#4fe9da);box-shadow:0 0 20px #4fe9da59}
.shut .actions button:first-child{opacity:1;color:#a5b4ba;border-style:dashed;background:none}
.vacant{${pane}display:grid;justify-items:center;text-align:center;gap:12px;padding:clamp(22px,5vmin,52px) 16px}
.vacant p{color:var(--pale);max-width:56ch;text-wrap:balance;overflow-wrap:anywhere}
.vacant div{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:100%}.vacant .primary{font-size:1.45em}
.finding::after{content:"";width:min(220px,70%);height:2px;background:linear-gradient(90deg,transparent,var(--mint),transparent) 50% 0/46% 100% no-repeat #4fe9da33}

/* The room the player made or came from: where it is, who is ready, and one way in. */
#room{display:grid;grid-template-columns:minmax(260px,430px) minmax(0,1fr);gap:clamp(12px,2.2vmin,22px) clamp(14px,2cqw,30px);
  border-color:color-mix(in srgb,var(--accent) 38%,transparent);background:linear-gradient(90deg,var(--accent),#ffffff59 45%,#ffffff14) top/100% 2px no-repeat,linear-gradient(112deg,color-mix(in srgb,var(--accent) 13%,transparent),transparent 46%),#08121ad9}
.brief{display:grid;gap:12px;align-content:space-between;min-width:0}
.brief>div:first-child{display:grid;gap:10px}
.brief h2{font-size:clamp(30px,4.2cqw,52px);overflow-wrap:anywhere}
.code{display:flex;align-items:stretch;flex-wrap:wrap;border:1px solid #4fe9da59;background:#04101ab3}
.code div{flex:1 1 200px;min-width:0;padding:9px 14px}
.code code{display:block;margin-top:3px;font:600 clamp(13px,1.5cqw,18px)/1.3 ui-monospace,"DejaVu Sans Mono",Consolas,monospace;letter-spacing:.02em;color:#eafffc;overflow-wrap:anywhere;user-select:all}
.code button{flex:0 0 auto;min-width:132px;border-width:0 0 0 1px;color:var(--mint);background:#14383180}
.squad,.launch{grid-column:1/-1;min-width:0}
.squad .bar{justify-content:flex-start;gap:6px 14px;margin-bottom:10px}
#muster{font-size:14px;color:var(--pale)}#muster.ready{color:var(--emerald)}
#mates{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.mate{--state:#8fa3ab;position:relative;display:grid;grid-template-columns:46px minmax(0,1fr);gap:10px 12px;align-items:center;align-content:start;padding:13px;min-height:122px;border:1px solid color-mix(in srgb,var(--state) 42%,transparent);
  background:linear-gradient(90deg,var(--state),#ffffff40 50%,#ffffff12) top/100% 1px no-repeat,linear-gradient(165deg,color-mix(in srgb,var(--state) 15%,transparent),transparent 62%),#0a141cc7}
.mate[data-state=ready]{--state:var(--emerald);box-shadow:0 0 24px #5df2a22e,inset 0 -2px var(--emerald)}
.mate[data-state=waiting]{--state:var(--gold)}.mate[data-state=host]{--state:var(--mint)}
.mate .crest{display:grid;place-items:center;height:46px;font:400 27px/1 var(--num);color:var(--state);background:color-mix(in srgb,var(--state) 16%,#04101a);clip-path:var(--notch)}
.mate b{display:block;font:400 23px/1.05 var(--num);letter-spacing:.04em;overflow-wrap:anywhere}
.mate small{font-size:13px;overflow-wrap:anywhere}.mate small i{margin-right:7px;padding:1px 5px;font:700 11px/1.3 Arial,sans-serif;color:#eafffc;background:#ffffff1f}
.mate .tags{grid-column:1/-1}.mate :is(.host,.you,.state){text-transform:uppercase}
.mate .host{color:#17120a;border-color:transparent;background:var(--gold)}.mate .you{color:#eafffc;border-color:#ffffff66}
.mate .state{color:var(--state);border-color:color-mix(in srgb,var(--state) 60%,transparent);background:color-mix(in srgb,var(--state) 14%,#04101a)}
.mate[data-state=ready] .state{box-shadow:0 0 14px #5df2a24d}
.mate .line{color:#dfecf0;font-variant-numeric:tabular-nums}.mate .line::before{content:"";display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;background:var(--dot);box-shadow:0 0 8px var(--dot)}
.line[data-ping=good]{--dot:var(--emerald)}.line[data-ping=fair]{--dot:var(--gold)}.line[data-ping=poor]{--dot:#ff6b6b}
.mate.open{grid-template-columns:minmax(0,1fr);place-content:center;justify-items:center;border-style:dashed;border-color:#c8ecff33;background:#04101a59;color:var(--pale);font-size:14px}
.launch{display:grid;grid-template-columns:minmax(0,1.9fr) repeat(4,minmax(0,1fr));gap:8px}
.launch button{min-height:56px;font-size:1.15em}
#start{font-size:2em}#start.on{color:#04150c;background:linear-gradient(100deg,#8dffc2,#3fd98a 70%)}
#chat{color:var(--mint);border-color:#4fe9da80;background:#14383199}#leave{color:#ffb3a8;border-color:#ff6f5c66}#leave:hover{background:#ff6f5c26;box-shadow:inset 0 -2px var(--red)}

dialog{color:inherit;width:min(570px,96vw);max-height:94dvh;overflow:auto;padding:clamp(14px,3vw,24px);clip-path:var(--cut);background:var(--glint) top/100% 1px no-repeat,linear-gradient(155deg,#0f1c24f5,#070d12fa)}
.bar button[aria-label=Cancel]{width:44px;padding:0;font:24px/1 Arial,sans-serif}
#setup form{grid-template-columns:minmax(0,1fr);gap:14px}
#setup .warning:empty,#locked .warning:empty{display:none}
#setup .primary,#locked .primary{min-height:48px}
details{border:1px solid var(--line);background:#ffffff05}
summary{list-style:none;display:flex;align-items:center;min-height:48px;padding:10px 12px;gap:12px;cursor:pointer}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";margin-left:auto;color:var(--mint);font:22px/1 Arial,sans-serif}
details[open] summary::after{content:"−"}
summary canvas{width:82px;max-width:30%}
summary small{font-size:12px;margin-bottom:2px}
details>.grid{margin:0;padding:4px 10px 12px}
#setup fieldset{padding:4px 10px 12px}
#setup legend{position:absolute;clip-path:inset(50%)}
#setup .basics{grid-template-columns:repeat(2,minmax(0,1fr))}
#setup .basics label:first-child,#setup .basics:has(#squad-label[hidden]) label:last-child{grid-column:1/-1}
#setup .basics select{padding-inline:8px 28px}
@media(max-width:480px){
  #setup .basics label:last-child,#setup .basics:has(#squad-label:not([hidden])) label:nth-last-child(2){grid-column:1/-1}
}
@media(max-width:355px){#setup fieldset{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-height:650px){
  #setup{padding:12px;max-height:calc(100dvh - 16px)}
  #setup form,#setup .basics{gap:9px}#setup label{font-size:13px;gap:3px}
  #setup summary{min-height:44px;padding-block:6px}#setup summary canvas{width:68px}
}
dialog::backdrop{background:#03090dbd}dialog form,dialog label{display:grid;gap:16px}dialog label{gap:5px;min-width:0}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
fieldset{border:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:0;margin:0;min-width:0}
fieldset label{cursor:pointer;text-align:center;background:#ffffff0c;padding:7px;font-size:13px;position:relative}
fieldset label:has(:checked){color:var(--mint);background:var(--blade);box-shadow:inset 0 -2px var(--mint)}
fieldset input{position:absolute;opacity:0}fieldset label:focus-within{outline:3px solid var(--gold)}
canvas{width:100%;display:block}input[type=checkbox]{width:20px;accent-color:var(--mint)}
@container (width < 1180px){
  .row{grid-template-columns:120px minmax(0,1fr) minmax(140px,190px) 88px 178px;gap:10px 14px}.actions button{min-width:0;padding-inline:8px}
  #mates{grid-template-columns:repeat(2,minmax(0,1fr))}
  .launch{grid-template-columns:repeat(4,minmax(0,1fr))}#start{grid-column:1/-1}
}
@container (width < 900px){
  #direct{grid-template-columns:minmax(0,1fr)}
  .row{grid-template-columns:112px minmax(0,1fr) minmax(120px,170px) 84px;grid-template-areas:"plan info seats ping" "plan info go go"}
  .row .plan{grid-area:plan}.row .info{grid-area:info}.row .seats{grid-area:seats}.row output{grid-area:ping;justify-self:end}.row .actions{grid-area:go}
}
@container (width < 720px){
  header{padding:0;gap:6px}h1{order:3;flex-basis:100%;padding:8px 12px 12px}
  #account{font-size:12px}#account a{padding-inline:6px}#back{font-size:16px}
  nav>*,nav .primary{flex:1 0 43%;min-width:0}button,select,input,.primary{font-size:15px;padding:8px}select{padding-right:28px}
  .grid{grid-template-columns:1fr}
  .head>div:first-child{flex:1 1 0;min-width:0}.find{flex:1 1 100%;max-width:none;order:3}
  .row{grid-template-columns:104px minmax(0,1fr) auto;grid-template-areas:"plan info info" "seats seats ping" "go go go";gap:10px 12px;padding:10px}
  .row b{font-size:22px}
  #room{grid-template-columns:minmax(0,1fr)}#room>.plan canvas{aspect-ratio:3}#room{gap:10px}.brief{gap:9px}.brief>div:first-child{gap:7px}
  #mates{gap:7px}.mate{grid-template-columns:36px minmax(0,1fr) minmax(0,auto);min-height:0;padding:9px 10px;gap:4px 10px}.mate .crest{height:36px;font-size:21px}
  .mate .tags{grid-column:auto;justify-content:flex-end;max-width:156px;gap:4px}.mate .tags em{font-size:11px;padding:2px 6px}
  .launch{grid-template-columns:repeat(2,minmax(0,1fr))}.launch button{min-height:48px;font-size:15px}.launch #start{font-size:24px;min-height:56px}
  .launch #leave{grid-column:1/-1}.launch #chat{grid-column:1/-1}
  .mate.open~.mate.open{display:none}.mate.open{min-height:0;padding:12px}
}
@container (width < 480px){
  #code-form label{flex-basis:100%}
  .head h2{font-size:1.6em}#refresh{min-width:104px}#count{font-size:12px;padding-inline:9px}
  #mates{grid-template-columns:minmax(0,1fr)}.squad .bar{margin-bottom:6px}#room .lead{display:none}.brief h2{font-size:28px}
  .code div{flex-basis:150px;padding:8px 10px}.code button{min-width:84px}
  #recover{flex:1 1 100%}#recover button{flex:1}
}
@container (width < 340px){#search,#code{font-size:13.5px}#code-form button{min-width:60px}.row{grid-template-columns:84px minmax(0,1fr) auto}.tags em{padding-inline:6px;font-size:11px}}
@media (prefers-reduced-motion:no-preference){
  :host(:not(.still)) :is(.row,button,select,input,.mate){transition:border-color .15s,box-shadow .15s,background-color .15s}
  :host(:not(.still)) :is(#link:has(.busy),.finding)::after{animation:sweep 1.5s ease-in-out infinite}
  :host(:not(.still)) #notice.busy::before{animation:beat 1.5s ease-in-out infinite}
}
@keyframes sweep{from{background-position:-80% 0}to{background-position:180% 0}}
@keyframes beat{50%{opacity:.35}}
</style>
<main>
<header><button id="back">‹ Back to lobby</button><h1><span>Block Zero</span> · Server Browser</h1>
<div id="account"><b></b><a target="_top">+ Guest · Connect BotBento</a><small></small></div></header>
<div id="link"><p id="notice" role="status"></p><div id="recover" hidden><button id="again" class="primary">Reconnect</button><button id="dismiss">Dismiss</button></div></div>
<section id="room" aria-labelledby="room-name" hidden>
<div class="plan"><canvas id="room-plan" aria-hidden="true"></canvas></div>
<div class="brief"><div><p class="kicker" id="room-kind"></p><h2 id="room-name"></h2><div class="tags" id="room-tags"></div><small id="room-terms"></small></div>
<div class="code"><div><small>Room code</small><code id="room-code"></code></div><button id="copy-code">Copy code</button></div></div>
<div class="squad"><div class="bar"><h3>Squad</h3><p id="muster" role="status"></p></div><div id="mates" role="list" aria-label="Squad"></div></div>
<div class="launch"><button id="start" class="primary">Start match</button><button id="chat">Invite in BotBento Chat</button><button id="copy">Copy invite link</button><button id="watch">Copy spectate link</button><button id="leave">Leave room</button></div>
</section>
<section>
<nav><select id="map" aria-label="Map"><option value="">All maps</option>${options(maps)}</select>
<select id="mode" aria-label="Mode"><option value="">All modes</option>${options(modes)}</select>
<select id="squad" aria-label="Squad Size" hidden>${squadOptions}</select>
<button id="quick" class="primary">Quick Play →</button><button id="create">Create server</button></nav>
<div id="direct"><form id="code-form"><label for="code">Direct join</label><input id="code" aria-label="Join by code or link" aria-describedby="code-error code-hint" placeholder="Room code or link" autocomplete="off" autocapitalize="none" spellcheck="false">
<button type="submit">Join</button><button type="button" id="code-watch">Watch</button><p id="code-error" class="warning" role="alert"></p><p id="code-hint"></p></form>
<small id="terms"></small></div>
</section><section>
<div class="bar head"><div><h2>Public servers</h2><small id="count"></small></div>
<div class="find"><input id="search" type="search" aria-label="Filter servers" placeholder="Filter servers" title="Map, mode, region, rules or room code" autocomplete="off" spellcheck="false">
<label class="check"><input id="hide-full" type="checkbox">Hide full</label></div><button id="refresh">Refresh</button></div>
<div id="list"><div class="vacant finding">Finding servers…</div></div></section>
</main>
<dialog id="setup"><form>
<div class="bar"><h2>Create server</h2><button type="button" aria-label="Cancel">×</button></div>
<details id="map-picker"><summary><canvas id="map-preview" width="280" height="160" aria-hidden="true"></canvas><span><small>Map</small><b id="map-name"></b></span></summary>
<fieldset><legend>Map</legend>${Object.entries(maps).map(([id,name])=>`<label><input type="radio" name="map" value="${id}"><canvas width="280" height="160"></canvas>${name}</label>`).join("")}</fieldset></details>
<div class="grid basics"><label>Mode<select name="mode">${options(modes)}</select></label>
<label id="squad-label" hidden>Squad Size<select id="size">${squadOptions}</select></label>
<label>Player cap<input name="maxPlayers" type="number" required min="2" max="24" value="12"></label>
<label>Voice<select name="voiceMode"><option value="team">Team</option><option value="all">Open</option><option value="off">Off</option></select></label>
<label>Visibility<select name="visibility"><option value="private">Private</option><option value="open">Unlisted · link only</option><option value="public">Public</option></select></label></div>
<label id="code-field">Passcode (optional)<input type="password" name="passcode" autocomplete="new-password" maxlength="64"></label>
<details id="match-options"><summary>Match rules &amp; bots</summary><div id="rules" class="grid">${rulesForm({},99)}</div></details>
<p class="warning" role="alert"></p><button type="submit" class="primary">Create &amp; join</button>
</form></dialog>
<dialog id="locked"><form><div class="bar"><h2>Private match</h2><button type="button" aria-label="Cancel">×</button></div>
<label>Passcode<input name="passcode" type="password" maxlength="64" required></label>
<p class="warning" role="alert"></p><button type="submit" class="primary">Join</button></form></dialog>`;

export function createFpsLobby({root,account,url=location.origin,onJoin,onProfile,initial,localProfile,onSync=noop,onBack=noop,autoJoin=true,hidden=false,
  fetchImpl=globalThis.fetch,win=window,storage,onDevice=noop,onReady,onLeave=noop}={}) {
  const abort=new AbortController(), {signal}=abort;
  try { storage??=win.localStorage; } catch {}
  account??=createAccount(storage,win,signal,{fetchImpl});
  const host=document.createElement("div"), ui=host.attachShadow({mode:"open"});
  host.hidden=hidden;
  ui.innerHTML=template;
  root.append(host);
  const $=selector=>ui.querySelector(selector);
  const list=$("#list"), notice=$("#notice"), setup=$("#setup"), locked=$("#locked");
  const form=$("#setup form"), fields=form.elements, unlock=$("#locked form");
  // attempt: the join in progress. chosen: the setup the lobby came with.
  let rooms=[], busy=false, refreshing=false, match, attempt=0, chosen={};
  // stop: the Cancel button of a join in progress. origin: what was in focus when it began.
  let failed=false, stop=null, origin, summary="";
  // stage: the facts on the room panel. crew, line: the squad and its connection, as party.js reports them.
  // vacant: what the list says when it has no cards, and the buttons it offers for it.
  let stage=null, crew=null, line=null, retry=null, vacant="", offers=[];
  const pings={}, rows=new Map(), copied=new Map();
  /** A message never takes away the way out of a join. */
  function say(text,where=stop?notice.title:"") {
    notice.textContent=text; notice.title=where;
    if (stop) notice.append(stop);
    $("#recover").hidden=true;
  }
  const signIn=$("#account a");
  if (!account.embedded) signIn.href=account.signInHref();
  connectLink(signIn,account,say);
  const sync=createLobbySync({account,url,initial,localProfile,onProfile,storage,fetchImpl,onSync(state,user) {
    onSync(state,user);
    $("#account b").textContent=user?"@"+user.handle:"";
    signIn.hidden=!!user;
    $("#account small").textContent=user?" · "+state:"";
    describe();
    muster();
  }});
  /** What Quick Play and a new server will use, in the words of the lobby. */
  function describe() {
    if (!chosen.rules) return;
    const visibility=defaultVisibility(settings().defaultRoomJoin);
    $("#terms").innerHTML="<b>Your setup</b> · "+spoken(formRules(filters().mode))+" · New servers: "+access[visibility]+(visibility==="open"?" · link only":"");
    // The game's own switch for motion counts like the one of the system.
    host.classList.toggle("still",settings().motion===false);
  }
  const settings=()=>sync?.profile.settings??{};
  /** Nobody waits for this join any more. Its answer, if one still comes, opens nothing. */
  function cancel() { attempt++; quiet(); working(false); }
  function quiet() { stop=null; say(""); }
  /** While a join is in progress, nothing else that would start one can be pressed. */
  function working(on) {
    if (on) origin=ui.activeElement;
    busy=on;
    notice.classList.toggle("busy",on);
    for (const button of [$("#quick"),$("#create"),$("#code-form button"),$("#code-watch"),$("#start"),...offers]) button.disabled=on;
    for (const [button,label] of [[form.querySelector('[type="submit"]'),"Create & join"],[unlock.querySelector('[type="submit"]'),"Join"]]) {
      button.disabled=on; button.textContent=on?"Connecting…":label;
    }
    for (const room of rooms) if (rows.has(room.roomId)) actions(rows.get(room.roomId),room);
    if (!on) { refocus(origin); origin=null; }
  }
  /** Disabled and moved elements lose the focus. Give it back unless the player has gone elsewhere. */
  function refocus(element) { if (element?.isConnected && !ui.activeElement) element.focus({preventScroll:true}); }
  function dismiss(dialog) { if (busy) cancel(); dialog.close(); }
  const endpoint=path=>new URL("/v1/fps/"+path,url);
  async function request(path,body,limit=signal) {
    const auth=body && path!=="quickplay"?await sync.authorize():{};
    const response=await fetchImpl(endpoint(path),{method:body?"POST":"GET",signal:limit,cache:"no-store",redirect:"error",
      headers:body?{"Content-Type":"application/json",...auth}:{},body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw Object.assign(new Error(data.error||"Multiplayer unavailable ("+response.status+")"),{status:response.status});
    return data;
  }
  function filters() {
    return {map:$("#map").value||undefined,mode:$("#mode").value||undefined};
  }
  function actions(row,room) {
    const [join,watch]=row.querySelectorAll("button");
    join.disabled=busy || !room.open;
    join.textContent=room.open?"Join":room.closed?"Closed":"Full";
    watch.disabled=busy;
  }
  function showPing(row,region) {
    const output=row.querySelector("output"), ms=pings[region];
    output.dataset.ping=pingGrade(ms);
    output.textContent=ms==null?"— ms":"~"+ms+" ms";
  }
  /** One row for each room for as long as the room is listed, so an update never pulls a button from under the pointer. */
  function card(room) {
    let row=rows.get(room.roomId);
    if (!row) {
      row=document.createElement("div");
      row.className="row";
      row.dataset.room=room.roomId;
      row.innerHTML='<div class="plan"><canvas aria-hidden="true"></canvas></div><div class="info"><b></b><div class="tags"><em class="mode"></em><em class="region"></em><em class="lock">Passcode</em></div><small></small></div>'+
        '<div class="seats"><span></span><div class="meter" aria-hidden="true"><i></i><i></i></div></div><output></output>'+
        '<div class="actions"><button>Join</button><button>Watch</button></div>';
      const [join,watch]=row.querySelectorAll("button");
      join.onclick=()=>enter("servers/join",{roomId:room.roomId});
      watch.onclick=()=>enter("servers/join",{roomId:room.roomId},true);
      rows.set(room.roomId,row);
    }
    const put=(selector,text)=>{row.querySelector(selector).textContent=text;};
    const name=maps[room.map]??room.map, mode=modes[room.mode]??room.mode;
    row.classList.toggle("shut",!room.open);
    row.classList.toggle("battle",isBattle(room.mode));
    put("b",name); put(".mode",mode); put(".region",room.region.toUpperCase());
    row.querySelector(".region").title=regions[room.region]??"";
    row.querySelector(".lock").hidden=!room.hasPasscode;
    put("small",[voices[room.voiceMode],spoken(room.rules)].join(" · "));
    put("span",room.humanCount+" humans + "+room.botCount+" bots / "+room.maxPlayers);
    const seats=row.querySelectorAll("i");
    [room.humanCount,room.botCount].forEach((n,i)=>{seats[i].style.width=Math.min(100,n/room.maxPlayers*100)+"%";});
    const meter=row.querySelector(".meter");
    if (room.maxPlayers<=24) {meter.setAttribute("data-seats",""); meter.setAttribute("style","--seats:"+room.maxPlayers);}
    const [join,watch]=row.querySelectorAll("button");
    join.setAttribute("aria-label","Join "+name+", "+mode);
    watch.setAttribute("aria-label","Watch "+name+", "+mode);
    showPing(row,room.region); actions(row,room);
    return row;
  }
  /** Drawn at the size it is shown, so the plan stays sharp. Before it is in the page it has no size. */
  function plan(canvas,map) {
    const drawn=map+" "+canvas.clientWidth;
    if (!canvas.clientWidth || canvas.dataset.plan===drawn) return;
    drawMapBlueprint(canvas,map);
    canvas.dataset.plan=drawn;
  }
  /** A turned phone or a resized window gets its plans drawn again. */
  function replan() {
    if (host.hidden) return;
    if (stage) plan($("#room-plan"),stage.map);
    for (const room of rooms) if (rows.has(room.roomId)) plan(rows.get(room.roomId).querySelector("canvas"),room.map);
  }
  /** An empty list says why, and offers what helps. */
  function vacancy(all,listed) {
    const now=[failed,all,listed].join();
    if (now===vacant) return;
    vacant=now;
    const box=document.createElement("div"), title=document.createElement("h3"), text=document.createElement("p"), row=document.createElement("div");
    box.className="vacant";
    const clear=()=>{ $("#map").value=$("#mode").value=$("#search").value=""; $("#hide-full").checked=false; $("#mode").onchange(); };
    const quick=["Quick Play →",()=>$("#quick").onclick(),"primary"];
    const [head,words,...choices]=failed?["Server list unavailable","Try refreshing.",["Try again",()=>$("#refresh").onclick()]]:
      listed?["No matching rooms","Change the filter to see "+plural(listed,"more server")+".",["Clear filters",clear]]:
      all?["No matching rooms","Quick Play will open one for you.",quick,["Show all "+plural(all,"server"),clear]]:
      ["No public matches right now","Quick Play opens one for you and fills it with bots until people join.",quick,["Create server",()=>$("#create").onclick()]];
    title.textContent=head; text.textContent=words;
    offers=choices.map(([label,action,kind=""])=>{
      const button=document.createElement("button");
      button.textContent=label; button.className=kind; button.disabled=busy; button.onclick=action;
      row.append(button);
      return button;
    });
    for (const part of [title,text,row]) box.append(part);
    list.replaceChildren(box);
  }
  function count() { $("#count").textContent=[summary,refreshing && "Refreshing…"].filter(Boolean).join(" · "); }
  function render() {
    const {map,mode}=filters(), query=$("#search").value.trim(), hideFull=$("#hide-full").checked;
    const listed=rooms.filter(room=>(!map || room.map===map) && (!mode || room.mode===mode) &&
      (!isBattle(mode) || room.squadSize===Number($("#squad").value)));
    const shown=sortServers(listed.filter(room=>(!hideFull || room.open) && (!query || matchesServer(room,query))),pings);
    // Bots fill seats, but nobody comes to a server for them.
    summary=failed?"Unavailable":shown.length?plural(shown.length,"server")+" · "+
      plural(shown.reduce((n,room)=>n+room.humanCount,0),"player"):"0 matching servers";
    count();
    for (const id of rows.keys()) if (!rooms.some(room=>room.roomId===id)) rows.delete(id);
    const cards=shown.map(card), now=list.children;
    if (!cards.length) return vacancy(rooms.length,listed.length);
    vacant=""; offers=[];
    if (cards.length!==now.length || cards.some((row,i)=>row!==now[i])) {
      const focus=ui.activeElement;
      list.replaceChildren(...cards);
      refocus(focus);
    }
    replan();
  }
  async function refresh() {
    if (refreshing || host.hidden || signal.aborted) return;
    const button=$("#refresh"), focus=ui.activeElement===button;
    refreshing=true; button.disabled=true; button.textContent="Refreshing…";
    count();
    try {
      // A server that never answers must not lock the button.
      rooms=(await request("servers",undefined,AbortSignal.any([signal,AbortSignal.timeout(10000)]))).servers;
      failed=false;
      render();
      // One real room per region per refresh keeps probe traffic bounded.
      const sample=new Map(rooms.map(room=>[room.region,room]));
      await Promise.all([...sample.values()].map(async({map,mode,roomId,region})=>{
        const start=performance.now();
        try {
          const res=await fetchImpl(endpoint("servers/ping/"+map+"/"+mode+"/"+roomId),{
            cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])});
          if (!res.ok) throw new Error();
          pings[region]=Math.round(performance.now()-start);
        } catch { delete pings[region]; }
        for (const room of rooms) if (room.region===region && rows.has(room.roomId)) showPing(rows.get(room.roomId),region);
        if (stage?.region===region) muster();
      }));
    } catch { rooms=[]; failed=true; }
    finally {
      refreshing=false; button.disabled=false; button.textContent="Refresh";
      if (!signal.aborted) {
        render();
        if (focus) refocus(button);
      }
    }
  }
  /** Opens the room panel. mine: made by this player. played: they have been inside. */
  function showMatch(room,{mine=false,played=false,spectate=false}={}) {
    match=room?fpsMatchCard(room):null;
    $("#room").hidden=!match;
    // Only what the panel shows. The admission ticket never stays here.
    stage=match && {...match,mine,played,spectate,region:room.region??regionOf(match.roomId),visibility:room.visibility,
      maxPlayers:room.maxPlayers,rules:room.rules??{},hasPasscode:!!room.hasPasscode};
    if (!stage) return;
    const put=(selector,text)=>{$(selector).textContent=text;};
    $("#room").classList.toggle("battle",isBattle(stage.mode));
    put("#room-kind",stage.visibility?access[stage.visibility]+(stage.visibility==="public"?" match":" room"):"Your room");
    put("#room-name",maps[stage.map]);
    put("#room-terms",[stage.maxPlayers && stage.maxPlayers+" seats",Object.keys(stage.rules).length && spoken(stage.rules)].filter(Boolean).join(" · "));
    put("#room-code",stage.roomId);
    muster();
    plan($("#room-plan"),stage.map);
  }
  const chip=(text,kind="")=>{
    const tag=document.createElement("em");
    tag.textContent=text; tag.className=kind;
    return tag;
  };
  /** Everyone in the room's lobby, the host first. Alone, that is only the player. */
  function squad() {
    const profile=sync.profile, [hand,...slots]=profile.builds, slot=slots[profile.settings.loadoutSlot??0];
    const key=slotTag(slot?.name), me={you:true,id:crew?.selfId??0,host:crew?crew.host:stage.mine,ready:!!crew?.ready,
      name:playerName(account.current()?.displayName||profile.displayName),gun:gunAt(hand?.primary),
      slot:key && "F"+key,loadout:key && slot.name.slice(3)};
    return [me,...crew?.members??[]].sort((a,b)=>!!b.host-!!a.host || a.id-b.id);
  }
  function mate({name,you,host,ready,gun,slot,loadout}) {
    const card=document.createElement("div"), state=ready?"ready":host?"host":crew?"waiting":"idle";
    card.className="mate"; card.dataset.state=state; card.setAttribute("role","listitem");
    card.innerHTML='<div class="crest" aria-hidden="true"></div><div><b></b><small></small></div><div class="tags"></div>';
    const tags=card.querySelector(".tags"), small=card.querySelector("small");
    card.querySelector(".crest").textContent=capital(name).charAt(0);
    card.querySelector("b").textContent=name;
    small.textContent=" "+[loadout,WEAPONS[gun]?.name].filter(Boolean).join(" · ");
    if (slot) { const key=document.createElement("i"); key.textContent=slot; small.prepend?.(key); }
    if (host) tags.append(chip("Host","host"));
    if (you) tags.append(chip("You","you"));
    if (ready || state==="waiting") tags.append(chip(ready?"Ready":"Waiting","state"));
    // Friends are on the live line as long as they are listed. The player's own line can be told apart.
    const ms=pings[stage.region], down=you && line?.state;
    const [text,grade]=down==="reconnecting"?["Reconnecting…","fair"]:down==="offline"?["Squad offline","poor"]:
      you && ms!=null?["~"+ms+" ms",pingGrade(ms)]:["Online","good"];
    const link=chip(text,"line"); link.dataset.ping=grade; tags.append(link);
    tags.append(chip(you && settings().voicePrivacy==="muted" && stage.voiceMode!=="off"?"Voice muted":voices[stage.voiceMode]));
    return card;
  }
  /** The people on the panel, and what its main button does for this player. */
  function muster() {
    if (!stage) return;
    const people=squad(), host=people.find(p=>p.host), guests=people.filter(p=>!p.host), ready=guests.filter(p=>p.ready).length;
    const tags=[chip(modes[stage.mode],"mode"),stage.region && chip(regions[stage.region]??stage.region.toUpperCase(),"region"),
      stage.visibility && chip(access[stage.visibility]),host && chip("Host · "+(host.you?"You":host.name),"lead"),stage.hasPasscode && chip("Passcode","lock")];
    $("#room-tags").replaceChildren(...tags.filter(Boolean));
    const open=Array.from({length:Math.max(0,SQUAD-people.length)},()=>{
      const seat=document.createElement("div");
      seat.className="mate open"; seat.setAttribute("role","listitem"); seat.textContent="Open seat";
      return seat;
    });
    $("#mates").replaceChildren(...people.map(mate),...open);
    const all=people.length>1 && ready===guests.length, status=$("#muster");
    const words=people.length===1?"Send the code or the link to bring friends in.":all?"Everyone is ready.":ready+" of "+guests.length+" ready";
    // A live region speaks whenever it is written to.
    if (status.textContent!==words) status.textContent=words;
    status.classList.toggle("ready",all);
    const guest=crew && !crew.host && onReady, start=$("#start");
    start.classList.toggle("on",!!guest && crew.ready);
    start.textContent=guest?crew.ready?"Ready ✓":"Ready up":crew?.host || stage.mine && !stage.played?"Start match":
      stage.spectate?"Watch again":stage.played?"Rejoin match":"Join match";
  }
  const inviteChat=(notify=say)=>inviteFpsChat(win,match,notify);
  /** Where a join leads, as far as it is known before the answer. */
  function target(path,{roomId,map,mode}) {
    const room=rooms.find(r=>r.roomId===roomId) ?? (stage?.roomId===roomId?stage:null) ?? {map,mode};
    return [path==="quickplay"?"Quick Play":path==="servers"?"New server":!room.map && "Room",maps[room.map],modes[room.mode],
      regions[room.region??regionOf(roomId)]].filter(Boolean).join(" · ");
  }
  async function enter(path,body,spectate=false,rally=false) {
    if (busy || signal.aborted) return;
    const mine=++attempt;
    working(true);
    stop=document.createElement("button");
    // The label is drawn by the style sheet: the text of the notice stays the message alone.
    stop.type="button"; stop.className="stop"; stop.setAttribute("aria-label","Cancel"); stop.onclick=cancel;
    say("Connecting…",target(path,body));
    const dialog=ui.querySelector("dialog[open]");
    if (dialog) dialog.querySelector(".warning").textContent="";
    try {
      const result=await request(path,body);
      if (signal.aborted || mine!==attempt) return;
      dialog?.close();
      fields.passcode.value=unlock.elements.passcode.value="";
      $("#code").value=""; checkCode();
      showMatch(result,{mine:path==="servers" || stage?.roomId===result.roomId && stage.mine,played:true,spectate});
      quiet();
      const profile=sync.profile;
      await onJoin({url,room:result.roomId,map:result.map,mode:result.mode,hash:"",spectate,
        presenceRoom:result,maxPlayers:result.maxPlayers,rules:result.rules,ticket:result.ticket,voiceMode:result.voiceMode,playerName:playerName(account.current()?.displayName||profile.displayName),
        ...(rally && !spectate && {rally})},profile);
    } catch (e) {
      if (signal.aborted || mine!==attempt) return;
      quiet(); working(false);
      if (e.status===409 && body.invitation) {
        say("Automatic invitations are restricted. ");
        const accept=document.createElement("button");
        accept.textContent="Use this link";
        accept.onclick=()=>enter(path,{roomId:body.roomId},spectate,rally);
        notice.append(accept);
      } else if (e.status===403 && path==="servers/join" && !locked.open) {
        localForm(unlock,()=>{
          enter(path,{roomId:body.roomId,passcode:unlock.elements.passcode.value},spectate,rally);
        });
        locked.querySelector(".warning").textContent="";
        locked.showModal();
        unlock.elements.passcode.focus?.();
      } else {
        // A request that never got through has no status, and words only a developer knows.
        const lost=e instanceof TypeError, text=lost?"Connection lost. Check your network and try again.":e.message;
        if (dialog?.open) dialog.querySelector(".warning").textContent=text;
        else {
          // The directory has forgotten the room, so nothing on its panel works any more.
          if (e.status===404 && stage?.roomId===body.roomId) showMatch(null);
          say(text,target(path,body));
          if (!e.status || e.status>=500 || e.status===429) {
            retry=()=>enter(path,body,spectate,rally);
            $("#again").textContent=lost?"Reconnect":"Try again";
            $("#recover").hidden=false;
          }
        }
      }
    } finally { if (mine===attempt && busy) working(false); }
  }
  function formRules(mode) {
    const rules=readRules(form);
    if (isBattle(mode)) {
      rules.squadSize=Number((setup.open?$("#size"):$("#squad")).value);
      delete rules.friendlyFire; delete rules.target; delete rules.respawn;
      rules.botCount="auto";
    } else if (rules.botCount>playerCap(fields.map.value,mode)-1) rules.botCount="auto";
    return rules;
  }
  function modeChanged() {
    const mode=fields.mode.value, br=isBattle(mode), rules=readRules(form);
    $("#squad-label").hidden=!br;
    $("#size").value=filters().mode===mode?$("#squad").value:defaultSquad(mode);
    fields.maxPlayers.min=br?40:2;
    fields.maxPlayers.max=playerCap(fields.map.value,mode);
    const count=Number(rules.botCount)+1;
    fields.maxPlayers.value=Math.min(+fields.maxPlayers.max,br?Math.max(40,count||defaultCount(mode)):Math.max(12,count||0));
    fields.voiceMode.value=mode==="ffa" || br && $("#size").value==="1"?"all":"team";
    if (br) rules.minutes=chosen.mode===mode && chosen.rules?.minutes || (mode==="resurgence"?4:10);
    $("#rules").innerHTML=rulesForm(rules,fields.maxPlayers.max-1,mode);
    if (br) form.querySelector('[data-rule="botCount"]').parentElement.hidden=true;
  }
  fields.mode.onchange=modeChanged;
  function mapPreview() {
    const selected=fields.map.value;
    const canvas=$("#map-preview");
    drawMapBlueprint(canvas,selected);
    $("#map-name").textContent=maps[selected];
  }
  for (const map of ui.querySelectorAll("input[name=map]")) map.onchange=()=>{
    mapPreview();
    const cap=playerCap(fields.map.value,fields.mode.value);
    fields.maxPlayers.max=cap;
    fields.maxPlayers.value=Math.min(cap,Number(fields.maxPlayers.value));
    if (!isBattle(fields.mode.value)) $("#rules").innerHTML=rulesForm(readRules(form),cap-1,fields.mode.value);
  };
  fields.visibility.onchange=()=>{
    fields.passcode.disabled=fields.visibility.value!=="private";
    $("#code-field").hidden=fields.passcode.disabled;
    if (fields.passcode.disabled) fields.passcode.value="";
  };
  for (const canvas of ui.querySelectorAll("fieldset canvas")) drawMapBlueprint(canvas,canvas.previousElementSibling.value);
  for (const dialog of [setup,locked]) {
    dialog.querySelector("button").onclick=()=>dismiss(dialog);
    dialog.oncancel=()=>{ if (busy) cancel(); };
    // A press beside the dialog closes it. The dialog's own padding is the same target, so compare places.
    const beside=e=>{
      const r=dialog.getBoundingClientRect();
      return e.target===dialog && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom);
    };
    let pressed=false;
    dialog.onpointerdown=e=>{pressed=beside(e);};
    dialog.onclick=e=>{ if (pressed && beside(e)) dismiss(dialog); pressed=false; };
    dialog.onclose=()=>{dialog.querySelector("input[type=password]").value="";};
  }
  function openSetup(privateMatch) {
    fields.map.value=filters().map??(maps[chosen.map]?chosen.map:"testsite");
    mapPreview();
    $("#map-picker").open=false;
    $("#match-options").open=false;
    setup.querySelector(".warning").textContent="";
    fields.mode.value=filters().mode??"tdm";
    fields.visibility.value=privateMatch ? "private" : defaultVisibility(settings().defaultRoomJoin);
    fields.visibility.onchange();
    modeChanged(); setup.showModal(); setup.scrollTop=0;
  }
  $("#create").onclick=()=>openSetup(false);
  localForm(form,()=>{
    enter("servers",{...Object.fromEntries(new FormData(form)),maxPlayers:Number(fields.maxPlayers.value),rules:formRules(fields.mode.value),botFill:readRules(form).difficulty!=="off"});
  });
  // Bot settings are one preference, wherever they are changed. The lobby hears of it through the profile.
  form.onchange=e=>{
    const key=e.target.dataset?.rule;
    if (key==="difficulty" || key==="botCount" && !isBattle(fields.mode.value)) sync.save({settings:{[key]:readRules(form)[key]}});
    describe();
  };
  function byCode(watch) {
    const field=$("#code"), code=readRoomCode(field.value);
    $("#code-error").textContent=code?"":field.value.trim()?"That is not a room code or an invite link.":"Enter a room code or paste an invite link.";
    if (!code) { $("#code-hint").textContent=""; return field.focus(); }
    // Pasted by the player, so it is no automatic invitation. A spectate link opens as one.
    enter("servers/join",{roomId:code.roomId},watch || code.watch);
  }
  localForm($("#code-form"),()=>byCode(false));
  $("#code-watch").onclick=()=>byCode(true);
  /** Says while the player types or pastes what the text would open. Only a try that fails is an error. */
  function checkCode() {
    const field=$("#code"), code=readRoomCode(field.value), typed=!!field.value.trim(), hint=$("#code-hint");
    const place=regions[regionOf(code?.roomId)];
    $("#code-error").textContent="";
    field.setAttribute("data-state",!typed?"":code?"ok":"part");
    hint.classList.toggle("ok",!!code);
    hint.textContent=!typed?"":!code?"Not a room code yet. Paste the whole code or link.":
      ["✓ "+(code.watch?"Spectate link":"Room code"),place,code.watch && "opens as a spectator"].filter(Boolean).join(" · ");
  }
  $("#code").oninput=checkCode;
  const pad=menuPad(key=>{
    const dialog=[setup,locked].find(d=>d.open);
    navigate(dialog??ui,key,()=>dialog?dismiss(dialog):back(),ui.activeElement);
  },family=>{
    host.toggleAttribute("data-pad",!!family);
    onDevice(family?"gamepad":"kbm",family??undefined);
  });
  host.onpointerdown=host.onpointermove=host.onkeydown=e=>{
    host.removeAttribute("data-pad");
    onDevice(e.pointerType==="touch"?"touch":"kbm");
    // From outside, every field in here looks like the host element. The page would take Enter, Space and P for its
    // own controls and keep them from the field. Shortcuts with a modifier still reach it.
    if (e.type==="keydown" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^F\d+$/.test(e.key)) e.stopPropagation();
  };
  let animation;
  function poll(t) {
    if (host.hidden) return;
    animation=requestAnimationFrame(poll);
    pad(t);
  }
  function hide() {
    globalThis.cancelAnimationFrame?.(animation);
    host.hidden=true; cancel();
    for (const dialog of [setup,locked]) if (dialog.open) dialog.close();
  }
  function back() { hide(); onBack(); }
  $("#back").onclick=back;
  // Escape leaves one thing at a time: a dialog first, then the browser. Holding it down leaves only one.
  win.addEventListener("keydown",e=>{
    if (host.hidden || e.key!=="Escape" || e.isComposing) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const dialog=[setup,locked].find(d=>d.open);
    if (dialog) dismiss(dialog); else back();
  },{signal,capture:true});
  $("#quick").onclick=()=>enter("quickplay",{...filters(),pings,rules:formRules(filters().mode)});
  // A message about the last try says nothing about the next one.
  function changed() { if (!busy) say(""); describe(); render(); }
  $("#refresh").onclick=()=>{ if (!busy) say(""); void refresh(); };
  $("#map").onchange=$("#squad").onchange=$("#search").oninput=$("#hide-full").onchange=changed;
  $("#mode").onchange=()=>{
    const mode=filters().mode;
    $("#squad").hidden=!isBattle(mode);
    $("#squad").value=defaultSquad(mode);
    changed();
  };
  $("#chat").onclick=()=>inviteChat();
  async function copy(link,button,label,done="Link copied.") {
    try { await win.navigator.clipboard.writeText(link); }
    catch { say(link); return; }
    say(done);
    if (!button || signal.aborted) return;
    clearTimeout(copied.get(button));
    // Keep the width, or the buttons beside it jump.
    button.style.minWidth=button.offsetWidth+"px";
    button.textContent="Copied ✓";
    copied.set(button,setTimeout(()=>{button.textContent=label; button.style.minWidth="";},2000));
  }
  $("#copy").onclick=()=>copy(match.joinUrl,$("#copy"),"Copy invite link");
  $("#watch").onclick=()=>copy(match.watchUrl,$("#watch"),"Copy spectate link");
  $("#copy-code").onclick=()=>copy(match.roomId,$("#copy-code"),"Copy code","Room code copied.");
  $("#start").onclick=()=>{
    if (crew && !crew.host && onReady) return onReady(!crew.ready);
    enter("servers/join",{roomId:stage.roomId},stage.spectate,!!crew?.host);
  };
  $("#leave").onclick=()=>{
    if (busy) cancel();
    const left=stage;
    crew=null; showMatch(null); say("");
    $("#quick").focus({preventScroll:true});
    onLeave(left.roomId);
  };
  $("#again").onclick=()=>retry?.();
  $("#dismiss").onclick=()=>{ say(""); $("#quick").focus({preventScroll:true}); };
  // Nobody should have to press Refresh after a tunnel.
  win.addEventListener("online",()=>{ if (failed) void refresh(); },{signal});
  win.addEventListener("resize",replan,{signal});
  const timer=setInterval(()=>{ if (!host.hidden && !win.document.hidden) void refresh(); },12000);
  win.addEventListener("pagehide",sync.flush,{signal});
  const params=new URLSearchParams(win.location.hash.slice(1));
  const roomId=params.get("watch")||params.get("fps");
  if (roomId && autoJoin) void enter("servers/join",{roomId,invitation:true},!!params.get("watch"));
  void refresh();
  if (!hidden) animation=requestAnimationFrame(poll);
  return {sync,showMatch,refresh,
    quick:options=>enter("quickplay",{...options,pings}),
    access:async roomId=>(await request("access",{roomId})).access,
    join:(roomId,watch)=>enter("servers/join",{roomId,invitation:true},watch),
    rotated:(map,mode)=>{ if (stage) showMatch({...stage,map,mode},stage); },
    /** The squad of party.js, or null, and the state of its line. */
    squad(next,state) { crew=next; line=state??line; muster(); },
    invite:inviteChat,
    call:()=>handoffFpsCall(win,{roomCode:match.roomId,mapId:match.map,mode:match.mode},match.voiceMode==="all"?VOICE.ALL:VOICE.TEAM),
    watch:()=>copy(match.watchUrl),
    tell:say,
    hide,show(rules,mode,privateMatch=false,map){
      if (!busy) say("");
      if (rules) {
        chosen={rules,mode,map};
        $("#mode").value=mode??"";
        $("#mode").onchange();
        if (rules.squadSize) $("#squad").value=rules.squadSize;
        $("#rules").innerHTML=rulesForm(rules,99,mode);
        for (const field of form.querySelectorAll("[data-rule]")) {
          const value=rules[field.dataset.rule];
          if (value!==undefined) field.value=String(value);
        }
      } else {
        // Opened by a link: at least the bots are as the player likes them.
        for (const field of form.querySelectorAll('[data-rule="difficulty"],[data-rule="botCount"]')) field.value=String(settings()[field.dataset.rule]??field.value);
        chosen={...chosen,rules:readRules(form)};
      }
      describe();
      globalThis.cancelAnimationFrame?.(animation); pad.reset(); animation=requestAnimationFrame(poll);
      host.hidden=false; $("#back").focus({preventScroll:true}); void refresh(); replan();
      if (privateMatch) openSetup(true);
    },
    destroy(){globalThis.cancelAnimationFrame?.(animation); abort.abort(); clearInterval(timer); for (const id of copied.values()) clearTimeout(id); host.remove(); return sync.destroy();}};
}
