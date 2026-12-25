import { WIPE_XP } from "./battle.js";
import { EXPLOSIVE, WEAPONS } from "./weapons.js";

// Combat badges: the one popup under the score bar. rank orders the queue and
// decides what a full queue lets go. The XP is what the badge reads, like the
// multi-kill banner: the score itself comes from the match.
export const COMBAT_MEDALS={
  squadwipe:{title:"SQUAD WIPE",xp:WIPE_XP,rank:9,tone:"#3dffa4",glyph:'<path d="M16 3 27 7v9q0 9-11 13Q5 25 5 16V7Z"/><path d="m10 16 4 4 8-9"/>'},
  unstoppable:{title:"UNSTOPPABLE",note:"15 KILL STREAK",streak:15,prestige:true,rank:8,tone:"#ff5a6e",glyph:'<path d="m16 3 4 8 9 1-6 7 2 10-9-5-9 5 2-10-6-7 9-1Z"/><path d="M5 5 1 9M27 5l4 4M16 14v6"/>'},
  merciless:{title:"MERCILESS",note:"10 KILL STREAK",streak:10,prestige:true,rank:8,tone:"#ff8a3d",glyph:'<path d="m5 12 11-8 11 8M5 20l11-8 11 8M5 28l11-8 11 8"/>'},
  bloodthirsty:{title:"BLOODTHIRSTY",note:"5 KILL STREAK",streak:5,prestige:true,rank:7,tone:"#ff4d5e",glyph:'<path d="M16 3q10 12 10 18a10 8 0 0 1-20 0Q6 15 16 3Z"/><path d="M11 21q1 4 5 4"/>'},
  firstblood:{title:"FIRST BLOOD",xp:100,rank:6,tone:"#ff3352",glyph:'<path d="m16 2 4 10 10 4-10 4-4 10-4-10-10-4 10-4Z"/>'},
  blade:{title:"THERMAL BLADE",xp:100,rank:5,tone:"#ff7a1e",glyph:'<path d="M4 28 9 23M6 19l7 7M11 21Q23 14 29 3Q17 8 9 19"/>'},
  vehicle:{title:"VEHICLE TAKEDOWN",xp:125,rank:5,tone:"#ffb84a",glyph:'<path d="M3 21v-9h15l5 4h6v5M3 21h3M13 21h7"/><circle cx="9.5" cy="22" r="3.5"/><circle cx="23.5" cy="22" r="3.5"/>'},
  skydrop:{title:"SKY DROP",note:"KILL FROM THE CHUTE",rank:4,tone:"#9fd8ff",glyph:'<path d="M3 15a13 12 0 0 1 26 0q-7-4-13 0-6-4-13 0l13 13 13-13M16 15v13"/>'},
  longshot:{title:"LONGSHOT",xp:100,rank:3,tone:"#53eaff",glyph:'<circle cx="16" cy="16" r="11"/><path d="M1 16h10M21 16h10M16 1v10M16 21v10"/><circle cx="16" cy="16" r="1.5"/>'},
  headshot:{title:"HEADSHOT",xp:50,rank:2,tone:"#ffd257",glyph:'<circle cx="16" cy="16" r="10"/><circle cx="16" cy="13" r="3.5"/><path d="M10 23q1-5 6-5t6 5M16 2v6M16 24v6M2 16h6M24 16h6"/>'},
};
export const medalIcon=id=>`<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${COMBAT_MEDALS[id].glyph}</svg>`;
export const medalDetail=(id,count=1)=>{ const m=COMBAT_MEDALS[id]; return m.xp?"+"+m.xp*count+" XP":m.note; };
/** Collector medals a badge already shows, so the ribbon does not say them twice. */
export const BADGED=new Set(["FIRST BLOOD","HEADSHOT","LONGSHOT","BLOODTHIRSTY (5 STREAK)","SQUAD WIPE"]);
export const LONGSHOT_METRES=45;

/** Badges one of your own eliminations earns, most prestigious first. */
export function classifyKill(e,{far=e.far,chute=false}={}) {
  const bullet=!!WEAPONS[e.weapon] && !EXPLOSIVE.has(e.weapon), ids=[];
  for (const id in COMBAT_MEDALS) if (COMBAT_MEDALS[id].streak===e.streak) ids.push(id);
  if (e.first) ids.push("firstblood");
  if (e.weapon==="melee") ids.push("blade");
  if (e.weapon==="vehicle") ids.push("vehicle");
  if (chute) ids.push("skydrop");
  if (bullet && far>=LONGSHOT_METRES) ids.push("longshot");
  if (bullet && e.head) ids.push("headshot");
  return ids;
}

/** Badges an event earns for the player the HUD belongs to. */
export function medalTriggers(e,view) {
  if (e.type==="squadWipe") return e.team===view.team?["squadwipe"]:[];
  if (e.type==="explode") return e.kind==="vehicle" && e.owner===view.me?["vehicle"]:[];
  if (e.type!=="kill" || e.id!==view.me || e.self || e.target===view.me) return [];
  if (!view.ffa && view.ranking.find(p=>p.id===e.target)?.team===view.team) return [];
  return classifyKill(e,{far:e.far??view.range?.(e.id,e.target),chute:view.chute!=null || view.battle?.alt!==undefined});
}

export const MEDAL_SECONDS=1.6, MEDAL_QUEUE=4;
// One badge at a time, clocked by the frame, so a paused or cleared HUD leaves
// no timer behind. A repeat stacks a count on the badge already in line.
export function createMedalQueue(show) {
  const pending=[];
  let current=null, life=0;
  function next() {
    current=pending.shift()??null;
    life=current?MEDAL_SECONDS:0;
    show(current);
  }
  return {
    push(id) {
      const rank=COMBAT_MEDALS[id]?.rank;
      if (!rank) return;
      if (current?.id===id) { current.count++; life=MEDAL_SECONDS; show(current); return; }
      const same=pending.find(c=>c.id===id);
      if (same) { same.count++; return; }
      let at=pending.length;
      while (at && COMBAT_MEDALS[pending[at-1].id].rank<rank) at--;
      pending.splice(at,0,{id,count:1});
      if (!current) next();
      else if (pending.length>MEDAL_QUEUE) pending.pop();
    },
    update(dt) { if (current && (life-=dt)<=1e-9) next(); },
    clear() { pending.length=0; current=null; life=0; show(null); },
    get current() { return current; },
    get life() { return life; },
    get size() { return pending.length; },
  };
}

// Match-only medals never enter the career achievement ID namespace.
export function createMedals(earn) {
  let last=-Infinity, chain=0;
  return function event(e,me,team,seconds) {
    if (e.type==="squadWipe" && e.team===team) return earn("SQUAD WIPE",e.points);
    if (e.type==="resurgenceDisabled" && e.survived) return earn("RESURGENCE SURVIVOR");
    if (e.type!=="kill") return;
    if (e.target===me) { last=-Infinity; chain=0; }
    if (e.self || e.id!==me) return;
    chain=seconds-last<=4.5 ? chain+1 : 1;
    last=seconds;
    if (e.first) earn("FIRST BLOOD");
    if (e.head) earn("HEADSHOT");
    if (chain===2) earn("DOUBLE KILL");
    if (chain===3) earn("TRIPLE KILL");
    if (chain===4) earn("MEGA KILL");
    if (e.streak===5) earn("BLOODTHIRSTY (5 STREAK)");
    if (e.long || e.far>35) earn("LONGSHOT");
    if (e.slide) earn("SLIDE KILL");
  };
}

// One visible card and one completion callback, independent of frame rate.
// A lock warning takes the next slot ahead of ordinary combat medals.
export function createBannerQueue(show) {
  const pending=[];
  let current=null;
  function next() {
    current=pending.shift()??null;
    show(current);
  }
  return {
    push(card,urgent=false) {
      if (urgent) pending.unshift(card); else pending.push(card);
      if (!current) next();
    },
    next,
    clear() { pending.length=0; current=null; show(null); },
    get current() { return current; },
  };
}

export const crest='<svg viewBox="0 0 72 68" fill="none" aria-hidden="true"><path fill="currentColor" d="M1 12l22 8 3 8L6 21zm6 14 20 8 1 6-15-6zm8 13 14 6 3 8-11-6zM71 12l-22 8-3 8 20-7zm-6 14-20 8-1 6 15-6zm-8 13-14 6-3 8 11-6z"/><path d="M36 4 57 15l-4 30-17 18-17-18-4-30Z" fill="#111e26" stroke="currentColor" stroke-width="3"/><path fill="#50eadb" d="m36 11 15 8-15-4-15 4zm0 45L24 43l12 7 12-7z"/><path fill="currentColor" d="m36 18 4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1z"/></svg>';
