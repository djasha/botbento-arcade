import { badge as paintBadge, navigate, readPad } from "./input.js";
import { selectorStyle, styleSelectors } from "./selectors.js";
import { mapNames } from "./maps/catalog.js";
import { BREAK_SECONDS, playerCap, choices, playlists, squads, isBattle, defaultSquad } from "./rules.js";
import { drawMapBlueprint } from "./map-blueprint.js";
import { BADGED, COMBAT_MEDALS, createBannerQueue, createMedalQueue, crest, medalDetail, medalTriggers } from "./medals.js";
import { killcam } from "./spectator.js";
import { ACHIEVEMENT_XP, ACHIEVEMENTS, CAMOS } from "./awards.js";
import { MODES, SKY, STREAKS, ZONE_SECONDS } from "./sim.js";
import { EXPLOSIVE, WEAPONS } from "./weapons.js";
import { icon, gunIcon, skull } from "./icons.js";
import { logo } from "./brand.js";
import { radio } from "./announcer.js";
import { CHUTE, titleOf, topSpeed } from "./vehicles.js";
import { mount } from "./ui-style.js";

export function deathDetails({weapon,zone,distance}) {
  const blast=EXPLOSIVE.has(weapon), melee=weapon==="melee";
  return {
    name:WEAPONS[weapon]?.name??({frag:"Frag grenade",vehicle:"Vehicle",orbital:"Orbital strike",melee:"Knife"})[weapon],
    badge:blast?"Explosive":melee?"Melee":zone==="head"?"Headshot":zone==="lower"?"Lower body":"Upper body",
    color:blast?amber:!melee && zone==="head"?"#ffdc68":"#dae6ed",
    range:Number.isFinite(distance)?distance+"m":""
  };
}
const rewardName=id=>CAMOS.find(c=>c.need===id)?.name||ACHIEVEMENTS.find(a=>a.id===id)?.name;
const teal="#4fe9da", coral="#ff6f5c", amber="#ffb84a", emerald="#3df0aa", crimson="#ff4560";
// The fight: health, the weapon dock, the score and the vehicle card, cut from one sheet of obsidian with a steel rim.
// No blur behind them, they stand for the whole match. The score is three pieces: a wing for each side, leaning in on the clock.
// The blocks at the end give each part a place of its own on the smallest phones.
const combatStyle=`.bz.hud{
  --steel:linear-gradient(118deg,#eef8ff,#8b9fab 14%,#3a4852 38%,#9bafba 56%,#44525c 78%,#dbe8ef) 1;
  --sheen:linear-gradient(#ffffff24,#ffffff08 42%,#0000 42.5%);
  & :is(.vitals,.arsenal,.telemetry){--a:0px;--b:0px;isolation:isolate;background:none;border:0;box-shadow:none;clip-path:none}
  & :is(.vitals,.arsenal,.telemetry):before{content:"";position:absolute;z-index:-1;inset:0;border:1px solid;border-image:var(--steel);
    clip-path:polygon(var(--a) 0,calc(100% - var(--b)) 0,100% var(--b),100% 100%,0 100%,0 var(--a));
    background:linear-gradient(to top left,#0000 calc(50% - 1px),#b9cad4 0 calc(50% + .4px),#0000 0) 0 0/var(--a) var(--a) no-repeat border-box,
      linear-gradient(to top right,#0000 calc(50% - 1px),#b9cad4 0 calc(50% + .4px),#0000 0) 100% 0/var(--b) var(--b) no-repeat border-box,
      var(--sheen),radial-gradient(70% 130% at 0 100%,color-mix(in srgb,currentColor 20%,#0000),#0000),linear-gradient(150deg,#121c24e3,#070b10ed 60%)}
  & :is(.hp b,.ammo :is(b,span),.match :is(b,strong,em)){font-variant-numeric:tabular-nums}
  & .vitals{--b:1.1em;width:18em;padding:.5em 1em .95em 1.2em}
  & .vitals:after{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:currentColor;box-shadow:0 0 .8em currentColor}
  & .pose{align-self:center;display:flex;align-items:center;gap:.4em;margin-left:auto;font:.94em/1 var(--num);letter-spacing:.1em;color:#d3e0e6}
  & .pose svg{width:1.35em;height:1.35em}
  & .pose em{font-style:normal}
  & .life{height:.72em}
  & .life i{background:linear-gradient(90deg,color-mix(in srgb,currentColor 62%,#03100c),currentColor 72%,color-mix(in srgb,currentColor 45%,#fff))}
  & .ward{position:absolute;inset:auto 1em .42em 1.2em;height:3px;background:#62dcff2e;transform:skewX(-22deg)}
  & .ward i{display:block;height:100%;transform-origin:left;background:#62dcff;box-shadow:0 0 6px #62dcff}
  & .buff{left:0;background:#070b10e0;white-space:nowrap}
  & .buff.shielded{color:#7fe3ff}
  & .low,& .telemetry.critical{--steel:linear-gradient(118deg,#ffd5db,#ff4560 30%,#6e1422 60%,#ff7c8e) 1}
  & .low .hp b{color:#ff6b80}
  @media (prefers-reduced-motion:no-preference){& .low:not(.still):after{animation:bz-low .9s ease-in-out infinite}}

  & .arsenal{--a:1.1em;gap:0;color:#dfeaf0}
  & .belt{width:100%;gap:0;border-bottom:1px solid #ffffff26}
  & .belt>span{flex:1 0 auto;height:4.5em;grid-template-rows:1fr 1.75em;background:none;clip-path:none;box-shadow:none}
  & .belt>span+span{border-left:1px solid #ffffff1c}
  & .belt svg{margin:.3em 0 0}
  & .belt i{inset:0;background:linear-gradient(#ffb84a4d,#ffb84a0d)}
  & .belt b{right:.4em;top:.42em;font-size:1em}
  & .belt .ready{box-shadow:inset 0 -3px var(--gold)}
  & .belt>.spent{opacity:.4}
  & .reserve kbd{font-size:max(10px,.76em)}
  & :is(.belt,.reserve) kbd[data-glyph]:not([data-face]){height:1.55em;min-width:1.55em;border-color:#d6eeff5c;border-bottom-width:1px;border-radius:3px;background:#0a1219;box-shadow:none;color:#e6f1f6}
  & .weapons{width:100%;grid-template-columns:auto 1fr auto;gap:.3em 1.1em;padding:.5em 1em .75em 1.1em;background:none;border:0}
  & .equipped>span{display:flex;align-items:center;justify-content:center;gap:.5em}
  & .equipped>span:before{content:attr(data-slot);padding:.18em .42em .06em;font-size:.84em;letter-spacing:0;color:#0a1117;background:linear-gradient(#eef8ff,#9db1bc);text-shadow:none}
  & .equipped>span[data-slot=""]:before{display:none}
  & .ammo{display:grid;grid-template-columns:auto auto;align-items:end;gap:0 .45em}
  & .ammo b{grid-row:span 2;min-width:1.24em;text-align:right;font-size:4.1em;line-height:.92}
  & .ammo span{min-width:1.6em;line-height:1.05;color:#98abb5}
  & .ammo:after{content:attr(data-state);grid-area:1/2;color:#ff6b80;font:.84em/1 var(--num);letter-spacing:.08em}
  & .ammo[data-state=LOW]:after{color:var(--gold)}
  & .blade :is(.ammo,.rounds){opacity:.3}

  & .match>div:first-child{padding-inline:.5em;background:none;clip-path:none}
  & .match :is(b,strong){position:relative;isolation:isolate}
  & .match b{display:flex;align-items:center;justify-content:center;gap:.28em;width:3.1em}
  & .match b:last-child{flex-direction:row-reverse}
  & .match :is(b,strong):before{content:"";position:absolute;z-index:-1;inset:0;font-size:.408em}
  & .match b:before{border:1px solid #c9dae34d;border-top-color:#e9f5fb8c;border-left:3px solid;transform:skewX(18.5deg);
    background:var(--sheen),linear-gradient(90deg,color-mix(in srgb,currentColor 34%,#0000),#0000 88%),#080d12d6}
  & .match b:last-child:before{transform:scaleX(-1) skewX(18.5deg)}
  & .match .lead{text-shadow:0 0 .5em currentColor}
  & .match b:after{content:attr(data-side);order:-1;font-size:.34em;letter-spacing:.12em;text-shadow:none}
  & .match strong{width:3.9em;font-size:2em;line-height:1.48}
  & .match strong:before{font-size:.5em;inset:0 calc(3px - .5em);clip-path:polygon(0 0,100% 0,calc(100% - 1em) 100%,1em 100%);
    background:linear-gradient(90deg,#0000,#eef8ff 50%,#0000) 0 0/100% 1px no-repeat,var(--sheen),#05080ce8}
  & .race{gap:3px;padding:0 1.5em;margin-top:4px;background:linear-gradient(90deg,#4fe9da3d calc(50% - 1.5px),#0000 0 calc(50% + 1.5px),#ff6f5c3d 0) content-box}
  & .race i{height:4px}
  & .match small{width:max-content;margin-top:.25em;padding:.25em 1.6em .12em;background:linear-gradient(90deg,#0000,#070b10c7 18% 82%,#0000)}
  & .match p{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:.2em .55em;min-width:15.5em;max-width:none;margin-top:.15em;padding:.22em .7em .28em;white-space:nowrap;
    border:1px solid color-mix(in srgb,currentColor 55%,#0000);background:linear-gradient(90deg,color-mix(in srgb,currentColor 26%,#0000),#0000 80%),#070b10e0;line-height:1}
  & .match p:before{content:"";width:.56em;height:.56em;rotate:45deg;border:2px solid;background:currentColor}
  & .match p.open:before{background:none}
  & .match p span{color:white;text-align:left;overflow:hidden;text-overflow:ellipsis}
  & .match p em{font-style:normal}
  & .match p i{grid-column:1/-1;height:4px;overflow:hidden;background:#ffffff26}
  & .match p u{display:block;height:100%;transform-origin:left;background:currentColor}
  & .match p.contested i{background:repeating-linear-gradient(115deg,#ffb84a73 0 5px,#0000 0 10px)}

  & .telemetry{--a:1.1em;--b:1.1em;width:min(94%,27em);padding:.62em 1.2em .7em;gap:.42em 1.1em}
  & .telemetry strong{display:flex;align-items:center;gap:.6em;font-size:1.16em}
  & .telemetry strong:before{content:"";width:1.35em;height:.72em;transform:skewX(-20deg);background:repeating-linear-gradient(90deg,currentColor 0 .25em,#0000 0 .5em);color:var(--mint)}
  & .telemetry header b{clip-path:polygon(.3em 0,100% 0,calc(100% - .3em) 100%,0 100%);min-width:1.9em}
  & .telemetry p b{font-size:3.3em}
  &:not(.coarse) .telemetry p span{font-size:.95em}
  & .telemetry .rail i{height:.72em;transform:skewX(-20deg);background:#ffffff21}
  & .telemetry .power u{background:linear-gradient(90deg,#1c86e8,#62dcff 62%,#effcff)}
  & .telemetry .power.hot u{background:linear-gradient(90deg,#ff6a1a,#ffc53d 62%,#fff8dc);box-shadow:0 0 12px #ffb02e}
  & .telemetry .hull i{mask:repeating-linear-gradient(90deg,#000 0 calc(10% - 2px),#0000 0 10%)}

  &.coarse .pose em{display:none}
  &.coarse .pose svg{width:1.1em}
  &.coarse .hp{gap:.2em}
  &.coarse .hp small{letter-spacing:0}
  &.coarse .ward{inset:auto .5em .18em}
  &.coarse :is(.arsenal,.belt){gap:0}
  &.coarse .belt{margin:0;border:0}
  &.coarse .ammo:after{font-size:1em}
  @container (width<700px) or (height<520px){
    & .match b{width:2em}
    & .match b:after{display:none}
    & .match strong{width:3em}
    & .match small{margin-top:.15em;padding:.2em .8em .1em}
    & .match p{gap:.1em .55em;margin-top:.1em;padding:.14em .6em .18em}
    & .match p i{height:3px}
  }
  @container (width<350px){&.coarse .belt>span{width:25px}}
  @container (orientation:portrait) or (width>=740px){&.coarse .match-tools .bz-buy{max-width:none}}
  @container (orientation:landscape) and (width<1080px){&.coarse:has(.bz-buy:not([hidden])) .buff{bottom:calc(100% + 49px)}}
  &.battle:not(.coarse) .match-tools .bz-comms{top:42%}
  @container (orientation:landscape) and (width>=600px) and (width<1080px){&.coarse.battle .match-tools .bz-comms{translate:10px 0}}
  @container (orientation:landscape) and (width<600px){
    &.coarse .match{left:calc(var(--edge) + 190px)}
    &.coarse .prompt{left:auto;right:calc(var(--edge) + 277px);transform:none}
    &.coarse:has(.match p:not([hidden])) .match small{display:none}
    &.coarse:has(.match p:not([hidden])) .multi{margin-top:1.4em}
    &.coarse:not(.battle) .medals:has(.medal){left:var(--edge);top:calc(var(--edge) + 156px);translate:none;margin:0!important}
    &.coarse:not(.driving) .telemetry{left:var(--edge);top:calc(var(--edge) + 92px);translate:none;width:244px;font-size:12px}
    &.coarse.battle:has(.telemetry:not([hidden])) :is(.radio,.line-banner){left:var(--edge);translate:0 60px}
  }
  @container (orientation:portrait) and (height<744px){
    &.coarse .match-tools .bz-buy{margin-top:112px;max-width:112px;white-space:normal;font-size:11px}
    &.coarse:has(.bz-comms:not([hidden])) .match-tools .bz-buy{left:auto;right:var(--edge)}
    &.coarse.battle .match-tools .bz-comms{top:max(42%,calc(var(--info-top) + 161px))}
    &.coarse.battle .ring-strip{right:100px;width:calc(100cqw - 196px)}
    &.coarse:not(.driving) .telemetry{top:calc(var(--edge) + 148px);font-size:12px}
    &.coarse.battle .staging{margin-top:10px}
  }
  @container (orientation:portrait) and (width<600px) and (height>=744px){
    &.coarse.battle .staging{margin-top:6px}
    &.coarse.battle .match-tools .bz-comms{top:42%}
    &.coarse.battle:not(.driving) .telemetry{top:calc(var(--edge) + 166px)}
    &.coarse.battle:not(.driving):has(.telemetry:not([hidden])) .staging{margin-top:22px}
  }
  @container (width<600px){&.coarse.battle:not(.driving):has(.telemetry:not([hidden])) .squad{visibility:hidden}}
}
@media (orientation:landscape) and (max-width:600px){.bz-touch [data-action=talk]{scale:.8;transform-origin:100% 0}}
@keyframes bz-low{50%{opacity:.3}}
`;
/** The one-tap calls of the chat drawer: [what is sent, what the button says, its colour].
 * A team call sent in exactly these words also marks the caller on the radar (live.js). */
export const QUICK_CALLOUTS=[["Enemy Spotted","Enemy","threat"],["Need Backup","Backup","threat"],["Push","Push","advance"],
  ["Fall Back","Fall Back","tactical"],["Hold","Hold","tactical"],["Roger","Roger","ack"]];
const quickCalls='<div class="calls" role="group" aria-label="Quick callouts" hidden>'+QUICK_CALLOUTS.map(([words,short,tone])=>
  `<button type="button" data-call="${words}" data-tone="${tone}" aria-label="${words}" title="${words}">${short}</button>`).join("")+'</div>';
/** How each kind of hit is marked: [marker, its colour, size, spring peak, seconds, number colour]. */
export const MARKS={
  lower:["lower","white",.68,1.26,.2,"#a9b4ba"], upper:["upper","#dcfff6",.94,1.36,.23,"white"],
  head:["head","#ffc53d",1.06,1.5,.32,"#ffcc49"], blast:["blast","#ff9d2e",1,1.42,.26,"#ff9d2e"],
  kill:["fatal","#ff2348",1.18,1.78,.42],
};
/** A vehicle hull, the one thing here that wears armour. Same columns as MARKS. */
export const ARMOR_MARK=["armor","#38d8ff",1,1.46,.3,"#7fe6ff"];
/** Which mark a hit gets: armour is cyan, blasts are amber wherever they land, bullets go by zone. */
export const markOf=(e,fatal=false)=>!fatal && e.type==="armor"?ARMOR_MARK:MARKS[fatal?"kill":EXPLOSIVE.has(e.how)?"blast":e.zone==="head"||e.zone==="lower"?e.zone:"upper"];
/** Weight of an incoming hit from 0 to 1: how thick, wide and strong its arc is. */
export const arcPower=damage=>Math.min(1,Math.max(.18,(damage||0)/75));
/** How long incoming fire stays marked, and how much of it still shows with `life` seconds left: a short hold, then an eased fade. */
export const ARC_SECONDS=.65;
export const arcFade=life=>{ const k=Math.min(1,Math.max(0,life/ARC_SECONDS)); return Math.min(1,k*k*(3-2*k)*1.3); };
const STATES=["lower","upper","blast","head","armor","fatal","break","still","a","b"];
const tiers = ["DOUBLE KILL","TRIPLE KILL","QUAD FEED","FURY KILL","UNSTOPPABLE"];
export function createKillChain() {
  let last = -Infinity, count = 0;
  return {
    reset() { last = -Infinity; count = 0; },
    kill(seconds) {
      count = seconds >= last && seconds-last <= 4.5 ? Math.min(6,count+1) : 1;
      last = seconds;
      return count > 1 ? {count,title:tiers[count-2],xp:(count-1)*50} : null;
    },
  };
}
// Combat medals, struck in metal: a faceted hexagon lit from the upper left, enamel, and an emblem in two tones.
// The letters are the ramp: a to e from the lit edge to the shade, f and g the enamel, h i j the emblem. The sheet below gives each tier its colours.
const TIERS={headshot:"gold",firstblood:"gold",blade:"thermal",vehicle:"cyan",skydrop:"cyan",squadwipe:"emerald",longshot:"emerald"};
const ALLOYS={gold:"#ffd257",thermal:"#ff7a2e",cyan:"#5fdcff",emerald:"#45f0a4"};
/** The metal a medal is struck in. Kill streaks are the prestige tier and keep the colour of their own. */
export const medalTier=id=>TIERS[id]??"prestige";
export const medalTone=id=>ALLOYS[TIERS[id]]??COMBAT_MEDALS[id].tone;
const wing={
  gold:"M15 21 2 13Q4 23 14 27ZM14 29 0 25Q3 34 14 35ZM14 37 3 37Q7 44 15 43Z",
  thermal:"M15 17 8 4Q7 14 1 20 6 20 4 30 8 29 7 39 11 38 15 47Z",
  cyan:"M15 19H1L6 26H15ZM15 29H4L8 36H15ZM15 39H8L11 45H15Z",
  emerald:"M15 15 3 24V40L15 49V43L8 37V27L15 21Z",
  prestige:"M15 17 1 4Q1 17 13 24ZM14 26 0 17Q1 28 13 32ZM14 34 0 30Q3 39 14 40ZM15 42 4 42Q8 48 16 47Z"
};
const skullArt=(at="")=>'<g'+at+'><path class="h" d="M42 16c-8.2 0-13.5 5.2-13.5 12.2 0 4.1 1.7 7 4.2 8.9V42q0 2.6 2.6 2.6h13.4q2.6 0 2.6-2.6v-4.9c2.5-1.9 4.2-4.8 4.2-8.9C55.5 21.2 50.2 16 42 16Z"/>'+
  '<path class="i" d="M42 16c8.2 0 13.5 5.2 13.5 12.2 0 4.1-1.7 7-4.2 8.9V42q0 2.6-2.6 2.6H42Z"/><path class="j" d="m32.3 28.6 7.4 2.7q-.2 5.4-4 5.4-4 0-3.4-8.1ZM51.7 28.6l-7.4 2.7q.2 5.4 4 5.4 4 0 3.4-8.1ZM42 34.8l-2.2 4.4h4.4ZM37.3 41h1.8v3.6h-1.8ZM41.1 41h1.8v3.6h-1.8ZM44.9 41h1.8v3.6h-1.8Z"/></g>';
const EMBLEMS={
  headshot:'<path class="i" d="M40.6 9.5h2.8v9h-2.8ZM40.6 46h2.8v8.5h-2.8ZM23 30.6h7v2.8h-7ZM54 30.6h7v2.8h-7Z"/>'+skullArt(' transform="translate(5 4) scale(.88)"'),
  firstblood:'<path fill="#ff3350" d="M42 10.5c7.4 11 12.6 17 12.6 24.6a12.6 12.6 0 0 1-25.2 0C29.4 27.5 34.6 21.5 42 10.5Z"/><path fill="#a80c2b" d="M42 10.5c7.4 11 12.6 17 12.6 24.6A12.6 12.6 0 0 1 42 47.7Z"/><path class="h" d="m37.4 30.2 5-3.8h2v14h2.8v3.1h-9v-3.1h2.8v-9.2l-2.2 1.6Z"/>',
  blade:'<path fill="#ff4a1c" d="M28.5 33Q28 22 38 13q-1 7 4.5 8Q46 17 45.5 11q6.5 8 1.5 17L33 41Z"/><path class="h" d="M33 38Q47 29 58.5 13.5 51 30 34.8 40Z"/><path class="i" d="M34.8 40Q51 30 58.5 13.5 56 30.5 36.7 42Z"/><path class="a" d="m30 36.5 8.3 8.3-2.3 2.3-8.3-8.3Z"/><path class="c" d="m31.3 42.3 1.7 1.7-5.2 4.4-1.7-1.7Z"/>',
  vehicle:'<path class="i" opacity=".5" d="m42 11 3.7 6.6L52 13l.3 7.6 7.7-1.3-3.3 7 7.3 2.6-5.7 5 5 5H20.7l5-5-5.7-5 7.3-2.6-3.3-7 7.7 1.3L32 13l6.3 4.6Z"/><path class="h" d="M34.5 22h15l4 8.2 2.7 1.8v10H27.8V32l2.7-1.8Z"/><path class="i" d="M42 22h7.5l4 8.2 2.7 1.8v10H42Z"/><path class="j" d="M36 24.3h12l2.6 5.9H33.4ZM36.5 34.5h11v1.7h-11ZM36.5 37.7h11v1.7h-11Z"/><path fill="#ffe9a8" d="M29.8 33.8h4.7v3.4h-4.7ZM49.5 33.8h4.7v3.4h-4.7Z"/><path class="b" d="M29 42.8h5.6V47H29ZM49.4 42.8H55V47h-5.6Z"/>',
  skydrop:'<path class="h" d="M23.5 30C24 19 32 12.5 42 12.5S60 19 60.5 30q-4.6-3.4-9.2 0-4.7-3.4-9.3 0-4.6-3.4-9.3 0-4.6-3.4-9.2 0Z"/><path class="i" d="M42 12.5c-6 3-9 9-9.3 17.5q4.7-3.4 9.3 0ZM51.3 30C51 21.5 48 15.5 42 12.5 52 12.5 60 19 60.5 30q-4.6-3.4-9.2 0Z"/><path fill="none" stroke="var(--g1)" stroke-width="1.3" d="M24 30.5 40 45M60 30.5 44 45M32.8 30.5 41 45M51.2 30.5 43 45"/><path class="h" d="M42 41.5 36.5 47l5.5 5.5Z"/><path class="i" d="M42 41.5 47.5 47 42 52.5Z"/>',
  squadwipe:'<g opacity=".78">'+skullArt(' transform="translate(6.7 8.6) scale(.58)"')+skullArt(' transform="translate(28.6 8.6) scale(.58)"')+'</g><path class="f" d="M42 23c-7 0-11.3 4.5-11.3 10.4 0 3.3 1.3 5.6 3.3 7.3V49h16v-8.3c2-1.7 3.3-4 3.3-7.3C53.3 27.5 49 23 42 23Z"/>'+skullArt(' transform="translate(11.3 12.4) scale(.73)"'),
  longshot:'<path class="i" opacity=".42" d="M42 32V17a15 15 0 0 1 15 15Z"/><path class="h" fill-rule="evenodd" d="M42 15.5a16.5 16.5 0 1 1 0 33 16.5 16.5 0 0 1 0-33Zm0 3.2a13.3 13.3 0 1 0 0 26.6 13.3 13.3 0 0 0 0-26.6Z"/><path class="i" d="M40.9 11h2.2v15h-2.2ZM40.9 38h2.2v15h-2.2ZM23.5 30.9H36v2.2H23.5ZM48 30.9h12.5v2.2H48ZM38.5 41h7v1.5h-7ZM39.3 44.5h5.4V46h-5.4Z"/><path fill="#ff5147" d="m42 28.3 3.7 3.7-3.7 3.7-3.7-3.7Z"/>',
  bloodthirsty:'<path class="i" d="M30 15.5c7 10.54 6 23.46-1 34 11-9.86 12-23.46 1-34ZM39.5 11.5c7 13.02 6 28.98-1 42 11-12.18 12-28.98 1-42ZM49 15.5c7 10.54 6 23.46-1 34 11-9.86 12-23.46 1-34Z"/><path class="h" d="M30 15.5c7 10.54 6 23.46-1 34 9-10.54 9.5-23.8 1-34ZM39.5 11.5c7 13.02 6 28.98-1 42 9-13.02 9.5-29.4 1-42ZM49 15.5c7 10.54 6 23.46-1 34 9-10.54 9.5-23.8 1-34Z"/>',
  merciless:[0,8,16].map(y=>'<path class="h" d="M28 '+(24+y)+' 42 '+(13.5+y)+'v6.5L28 '+(30.5+y)+'Z"/><path class="i" d="M56 '+(24+y)+' 42 '+(13.5+y)+'v6.5L56 '+(30.5+y)+'Z"/>').join(""),
  unstoppable:'<path class="h" d="M42 33V14l-4.7 12.5ZM42 33 60 27.1l-13.3-.6ZM42 33l11.2 15.4-3.6-13ZM42 33 30.8 48.4 42 41ZM42 33l-18-5.9 10.4 8.3Z"/><path class="i" d="M42 33V14l4.7 12.5ZM42 33l18-5.9-10.4 8.3ZM42 33l11.2 15.4L42 41ZM42 33 30.8 48.4l3.6-13ZM42 33l-18-5.9 13.3-.6Z"/>'
};
/** One medallion. A medal without an emblem of its own keeps its line glyph in the same metal. */
export const emblem=id=>'<svg aria-hidden="true" viewBox="0 0 84 64"><g class="w"><path d="'+wing[medalTier(id)]+'"/><path transform="matrix(-1 0 0 1 84 0)" d="'+wing[medalTier(id)]+'"/></g>'+
  '<path fill="#04070b" d="M42 1.2 68.7 16.6V47.4L42 62.8 15.3 47.4V16.6Z"/><path class="a" d="M16.9 17.5 42 3v6.5L22.5 20.75Z"/><path class="b" d="m42 3 25.1 14.5-5.6 3.25L42 9.5Z"/><path class="d" d="M67.1 17.5v29l-5.6-3.25v-22.5Z"/>'+
  '<path class="e" d="M67.1 46.5 42 61v-6.5l19.5-11.25Z"/><path class="d" d="M42 61 16.9 46.5l5.6-3.25L42 54.5Z"/><path class="c" d="M16.9 46.5v-29l5.6 3.25v22.5Z"/><path class="f" d="M42 9.5 61.5 20.75v22.5L42 54.5 22.5 43.25v-22.5Z"/><path class="g" d="M42 9.5 61.5 20.75v3.5l-39 16.5v-20Z"/>'+
  (EMBLEMS[id]??'<g transform="translate(26 16)" fill="none" stroke="var(--g1)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+COMBAT_MEDALS[id].glyph+'</g>')+'</svg>';
const pingKinds = {
  move: ["MOVE","#5effb9"], vehicle: ["VEHICLE","#53eaff"], danger: ["ENEMY","#ff385a"]
};
// One badge per call, told apart by shape as well as by colour. The dark rim keeps them legible on snow.
const pingBadge=(kind,shape,inner)=>`<svg data-kind="${kind}" viewBox="0 0 34 34" aria-hidden="true"><path class="hem" d="${shape}"/><path class="face" d="${shape}"/>${inner}</svg>`;
const pingArt='<span><b></b><em></em></span><i>'+
  pingBadge("move","M17 3 31 17 17 31 3 17Z",'<path fill="currentColor" d="M17 10 24 17 17 24 10 17Z"/>')+
  pingBadge("vehicle","M4 5H30V19L17 31 4 19Z",'<path fill="currentColor" fill-rule="evenodd" d="M11 8H23L25.5 13V19H22.5V17H11.5V19H8.5V13ZM12.3 10 11 13H23L21.7 10Z"/><path fill="none" stroke="currentColor" stroke-width="2.2" d="m12 21.5 5 4.5 5-4.5"/>')+
  pingBadge("danger","M17 2 32 17 17 32 2 17Z",'<path fill="#fff" d="M15.2 9h3.6l-.7 10h-2.2ZM15.4 21h3.2v3.300h-3.200Z"/>')+
  '<u></u></i>';
// A ping within AIMED px of the crosshair thins out to FAINT, so no call ever covers a target.
// A marker stands PIN_HIGH above its spot. A chip at the edge reaches CHIP_* around its badge.
const AIMED=70, CLEAR=100, FAINT=.28, PIN_WIDE=64, PIN_HIGH=92, CHIP_WIDE=30, CHIP_UP=27, CHIP_DOWN=44, CHIP_STEP=62;
// Bearings the free space around the crosshair is measured in, and how close a chip may come to it.
// Only the smallest phones, with thumb buttons all round the middle, ever need the last two.
const BEARINGS=128, NEAREST=[84,66,50];
const time = s => Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
// Writes reach the page only when the value changed.
const text = (n,v) => { if(n._text!==v) { n._text=v; n.textContent=v; } };
const visible = (n,on) => { if(n._on!==!!on) { n._on=!!on; n.hidden=!on; } };
const style = (n,k,v) => { if(n[k]!==v) { n[k]=v; n.style[k.slice(1)]=v; } };
const variable = (n,k,v) => { if(n[k]!==v) { n[k]=v; n.style.setProperty(k,v); } };
const mark = (n,name,on) => { const k="_c"+name; if(n[k]!==!!on) { n[k]=!!on; n.classList.toggle(name,!!on); } };
const tint = (n,c) => style(n,"_color",c);
// Signal bars for each quality the line monitor names, and how long the good news stays.
const LEVELS = { excellent: 4, good: 3, fair: 2, poor: 1 }, RESTORED = 1.8;
const attr = (n,k,v) => { if(n[k]!==v) { n[k]=v; n.setAttribute(k,v); } };
const transform = (n,v) => style(n,"_transform",v);
const fade = (n,v) => style(n,"_opacity",v);
const place = (n,p) => {
  const x=Math.round(p.x),y=Math.round(p.y);
  if(n._x!==x||n._y!==y) { n._x=x; n._y=y; transform(n,`translate3d(${x}px,${y}px,0) translate(-50%,-100%)`); }
};
const bar = (n,v) => { v=Math.min(1,Math.max(0,v)); if(n._pct!==v) { n._pct=v; transform(n,"scaleX("+v+")"); } };
const rise = (n,v) => { v=Math.min(1,Math.max(0,v)); if(n._pct!==v) { n._pct=v; transform(n,"scaleY("+v+")"); } };
// A bar that runs on every frame picks a ready-made step, so draining it builds no text.
const STEPS=Array.from({length:201},(_,i)=>"scaleX("+i/200+")");
const gauge = (n,v) => { const i=Math.round(Math.min(1,Math.max(0,v))*200); if(n._step!==i) { n._step=i; n.style.transform=STEPS[i]; } };
// The height the drop gauge spans in metres, and the seconds between two readings of the sink rate.
const CEILING=180, READING=.2;
const gun = (n,id) => { if(n._gun!==id) { n._gun=id; for(const c of n.children) visible(c,c.dataset.id===id); } };
const silhouettes = [...Object.keys(WEAPONS),"frag","melee","orbital","fall"].map(id=>`<span data-id="${id}" hidden>${id==="orbital"?icon(id):id==="fall"?"↓":gunIcon(id)}</span>`).join("");
const key = action => `<kbd data-key="${action}"></kbd>`;
const rail = cls => `<div class="rail ${cls}"><span></span><i><u></u></i><em></em></div>`;
/** What the vehicle card shows. The nitro bar is full at the top speed of the car or bike. The rotor climbs and sinks at up to 8. */
export function rideReadout(a,above=a.y,climb=a.lift??0) {
  const hull=Math.max(0,a.hp/a.maxHp), kmh=Math.round(Math.abs(a.speed)*3.6), high=!!a.air && above>CHUTE.height;
  const base={name:titleOf(a),kmh,hull,hp:Math.ceil(Math.max(0,a.hp)),bail:high,
    alert:hull<=.25?(a.air && !high?"HULL CRITICAL · LAND":a.air?"BAIL OUT · CHUTE READY":"HULL CRITICAL · EXIT"):high?"GRAV-CHUTE READY":""};
  if (!a.air) return {...base,label:"NITRO",from:0,to:Math.min(1,Math.abs(a.speed)/topSpeed(a)),state:a.boost?"ON":"READY",hot:!!a.boost};
  const up=Math.round(climb)||0, k=Math.max(-1,Math.min(1,climb/8));
  // The climb bar grows out of its middle, to the right while climbing and to the left while sinking.
  return {...base,altitude:Math.max(0,Math.round(above)),label:"CLIMB",from:.5+Math.min(0,k)/2,to:.5+Math.max(0,k)/2,state:(up>0?"+":"")+up+" M/S",hot:false};
}

/** The ammunition in hand: amber for the last quarter of a magazine, crimson once it is empty or out of the gun. */
export const ammoState=({mag,size,reloading})=>reloading?"RELOAD":!(mag>0)?"EMPTY":mag<=size*.25?"LOW":"";
/** How the player stands, and the sign for it. A hop off a kerb is no flight. */
const POSES={
  STAND:"M8 1a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM5 6h6l1 5h-2l-.5 5h-3L6 11H4Z",
  SPRINT:"M1 3h3l4 5-4 5H1l4-5ZM8 3h3l4 5-4 5H8l4-5Z",
  CROUCH:"M10 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM4 8h7l2 3-3 1 1 4H8l-2-3H2v-2h2Z",
  SLIDE:"M3 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM6 8l4 2 5 1v2H8L4 11ZM1 14h14v1H1Z",
  AIRBORNE:"M8 1C4 1 1 4 1 7h14c0-3-3-6-7-6ZM2 8l5 4v3h2v-3l5-4h-2l-4 3-4-3Z"
};
export const poseOf=p=>p.chute || p.sky || !p.grounded && p.air>.25?"AIRBORNE":p.slide>0?"SLIDE":p.crouch?"CROUCH":p.sprint>.5?"SPRINT":"STAND";

const SIZE=320;
const rover="M-12 4V-5H3L8 0H12V5H9V8H5V5H-5V8H-9V5Z M-6-3V0H4L2-3Z";
const feedArt={
  melee:'<svg viewBox="0 0 48 20"><path fill="currentColor" d="m2 15 11-4-1-4 3-1 1 4L46 2Q42 9 17 14l1 4-3 1-1-4-11 4Z"/></svg>',
  orbital:'<svg viewBox="0 0 32 22" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="16" cy="16" rx="13" ry="4"/><path d="M12 1l2 11 2 4 2-4 2-11M3 5l6 5M29 5l-6 5"/></svg>',
  vehicle:'<svg viewBox="-15 -9 30 19"><path fill="currentColor" fill-rule="evenodd" d="'+rover+'"/></svg>',
  gas:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 8h13a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M1 16h7a3 3 0 1 1-3 3"/></svg>'
};
const feedWeapons=[...Object.keys(WEAPONS),"frag","fall",...Object.keys(feedArt)].map(id=>
  `<span data-id="${id}" aria-label="${id==="melee"?"Thermal Katana":WEAPONS[id]?.name??id}" hidden>${feedArt[id]??(id==="fall"?"↓":gunIcon(id))}</span>`).join("");
const cardinal=["N","E","S","W"], turn=2*Math.PI, ink="#041016";
export function radar(canvas) {
  const c=canvas.getContext("2d"), half=SIZE/2;
  // Top views, nose up. Cutouts stay dark even against a light wall or the gas ring.
  const terzo=new Path2D("M0-13 7-9 9 1 7 11H-7L-9 1-7-9Z M-6-5 0-7 6-5 4 0H-4Z M-5 5H5V8H-5Z");
  const quadra=new Path2D("M-9-11H9V-2H7V4H10V12H-10V4H-7V-2H-9Z M-6-6H6V-1H-6Z M-6 4H6V7H-6Z");
  const cycle=new Path2D("M-3-13H3V-7L9-5V-2H5L3 5V13H-3V5L-5-2H-9V-5L-3-7Z");
  const hind=new Path2D("M-5-5Q0-20 5-5L14-4V0H5L2 4V9H6V12H-6V9H-2V4L-5 0H-14V-4Z");
  const ticks=new Path2D();
  for(let i=0;i<72;i++) {
    if(i%18<2 || i%18>16) continue;
    const x=Math.sin(i*turn/72),y=-Math.cos(i*turn/72),end=i%3?151:145;
    ticks.moveTo(x*156,y*156); ticks.lineTo(x*end,y*end);
  }
  const beam=c.createConicGradient?.(0,0,0);
  if(beam) for(const [at,color] of [[0,"#4fe9da00"],[.8,"#4fe9da00"],[.995,"#4fe9da70"],[1,"#4fe9da00"]]) beam.addColorStop(at,color);
  const cone=c.createRadialGradient(0,0,6,0,0,135);
  cone.addColorStop(0,"#c9fff875"); cone.addColorStop(.65,"#80f7ef39"); cone.addColorStop(1,"#71ebe60a");
  function scale(r) { return (r.scale||6)*SIZE/256; }
  function circle(x,y,r) { c.beginPath(); c.arc(x,y,r,0,turn); }
  function outline(color,width) {
    c.lineWidth=width+3; c.strokeStyle=ink; c.stroke();
    c.lineWidth=width; c.strokeStyle=color; c.stroke();
  }
  function arrow(x,y,yaw,color,size) {
    c.save(); c.translate(x,y); c.rotate(-yaw); c.scale(size,size);
    c.beginPath(); c.moveTo(0,-11); c.lineTo(8,9); c.lineTo(0,5); c.lineTo(-8,9); c.closePath();
    c.lineWidth=4; c.strokeStyle=ink; c.stroke(); c.fillStyle=color; c.fill(); c.restore();
  }
  // World-space bearing, before counter-rotating the symbol. Keep the pointer inside the bezel.
  function rim(dx,dz,color) {
    c.save(); c.rotate(Math.atan2(dx,-dz));
    c.beginPath(); c.moveTo(-9,-125); c.lineTo(0,-135); c.lineTo(9,-125);
    outline(color,4); c.restore();
  }
  function enemies(r) {
    const s=scale(r);
    for(let i=0;i<r.enemies.length;i++) {
      const a=r.enemies[i], x=(a.x-r.x)*s,y=(a.z-r.z)*s;
      circle(x,y,13); c.fillStyle="#ff6f5c44"; c.fill();
      c.beginPath(); c.moveTo(x,y-9); c.lineTo(x+8,y); c.lineTo(x,y+9); c.lineTo(x-8,y); c.closePath();
      c.strokeStyle=ink; c.lineWidth=3; c.stroke(); c.fillStyle=coral; c.fill();
    }
  }
  function units(r) {
    const s=scale(r);
    for(let i=0;i<r.allies.length;i++) {
      const a=r.allies[i], dx=(a.x-r.x)*s,dz=(a.z-r.z)*s,k=Math.min(1,120/Math.sqrt(dx*dx+dz*dz));
      arrow(dx*k,dz*k,a.yaw,teal,1.1);
    }
    for(let i=0;i<(r.vehicles?.length??0);i++) {
      const v=r.vehicles[i];
      if(!(v.hp>0) || v===r.ride) continue;
      const dx=(v.x-r.x)*s,dz=(v.z-r.z)*s,k=Math.min(1,128/Math.sqrt(dx*dx+dz*dz));
      const color=v.team==null?"#99afc1":v.team===r.side?teal:"#ff3658";
      c.save(); c.translate(dx*k,dz*k); c.rotate(-(v.yaw||0));
      circle(0,0,15); c.fillStyle=ink; c.fill();
      c.beginPath(); c.moveTo(-6,-15); c.lineTo(0,-20); c.lineTo(6,-15); outline(v.team==null?"#effaff":color,3);
      const shape=v.air?hind:v.style==="bike"?cycle:v.style==="quadra"?quadra:terzo;
      if(v.team==null) { c.strokeStyle="#effaff"; c.lineWidth=2; c.stroke(shape); }
      c.fillStyle=color; c.fill(shape,"evenodd"); c.restore();
    }
  }
  function signals(r,drops,clock) {
    const s=scale(r);
    for(let i=0;i<(drops?.length??0);i++) {
      const d=drops[i];
      if(d.state==="claimed") continue;
      const dx=(d.x-r.x)*s,dz=(d.z-r.z)*s,dist=Math.sqrt(dx*dx+dz*dz),k=Math.max(36,Math.min(111,dist))/(dist||1);
      c.save(); c.translate(dx*k,dist?dz*k:-36); c.rotate(-r.yaw);
      const pulse=clock%1.4/1.4;
      circle(0,0,17+10*pulse); c.strokeStyle="#57ffb2"; c.globalAlpha=1-pulse; c.lineWidth=4; c.stroke(); c.globalAlpha=1;
      circle(0,0,16); c.fillStyle="#052521"; c.fill(); c.lineWidth=3; c.stroke();
      c.fillStyle="#ffcf67"; c.fillRect(-11,-9,22,5); c.fillRect(-10,-2,20,11);
      c.fillStyle=ink; c.fillRect(-2,-9,4,18); c.restore();
    }
    if(r.call) {
      const x=(r.call.x-r.x)*s,y=(r.call.z-r.z)*s;
      if(x*x+y*y>120*120) rim(x,y,amber);
      else { circle(x,y,12+4*Math.sin(clock*8)); outline(amber,3); }
    }
    for(let i=0;i<(r.pings?.length??0);i++) {
      const p=r.pings[i],dx=(p.x-r.x)*s,dz=(p.z-r.z)*s,dist=Math.sqrt(dx*dx+dz*dz),k=Math.min(1,105/dist);
      const color=pingKinds[p.kind][1];
      c.save(); c.globalAlpha=p.alpha;
      if(dist>120) rim(dx,dz,color);
      c.translate(dx*k,dz*k); c.rotate(-r.yaw);
      circle(0,0,20+4*Math.sin(clock*6)); c.strokeStyle=color; c.lineWidth=2; c.stroke();
      c.rotate(Math.PI/4); c.fillStyle=ink; c.fillRect(-10,-10,20,20); c.lineWidth=3; c.strokeRect(-10,-10,20,20);
      c.fillStyle=color;
      if(p.kind==="vehicle") c.fillRect(-5,-5,10,10);
      if(p.kind==="danger") { c.rotate(-Math.PI/4); c.fillRect(-2,-9,4,11); c.fillRect(-2,5,4,4); }
      c.restore();
    }
  }
  function landscape(r,team) {
    const s=scale(r);
    c.save(); c.scale(s,s); c.translate(-r.x,-r.z);
    c.strokeStyle=r.battle?"#b8d5df9e":"#daedf1bf"; c.lineWidth=3/s;
    if(r.wallPath) c.stroke(r.wallPath);
    else if(r.walls?.length) {
      const w=r.walls; c.beginPath();
      for(let i=0;i<w.length;i+=4) { c.moveTo(w[i],w[i+1]); c.lineTo(w[i+2],w[i+3]); }
      c.stroke();
    }
    c.restore();
    const z=r.zone;
    if(z) {
      const x=((z.x??z.p[0])-r.x)*s, y=((z.z??z.p[2])-r.z)*s, radius=(z.r??4)*s;
      const color=r.battle?"#73f4ff":z.contested||!(z.owner>=0)?amber:z.owner===team?teal:coral;
      circle(x,y,radius);
      if(r.battle) {
        outline(color,3); c.rect(-SIZE,-SIZE,2*SIZE,2*SIZE);
        c.fillStyle="#ff244548"; c.fill("evenodd");
      } else {
        c.fillStyle=color; c.globalAlpha=.26; c.fill(); c.globalAlpha=1; outline(color,3);
      }
      const limit=r.battle?radius+132:132;
      if(x*x+y*y>limit*limit) rim(x,y,color);
    }
  }
  return (r,team,uav,clock,drops) => {
    const fov=r.halfFov??Math.PI/4;
    c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,SIZE,SIZE); c.translate(half,half);
    c.lineJoin="round";
    circle(0,0,138); c.strokeStyle="#98d4e17a"; c.lineWidth=2; c.stroke();
    c.save(); c.clip?.();
    c.strokeStyle="#b1d9e032"; c.lineWidth=1.5;
    for(let radius=46;radius<=92;radius+=46) { circle(0,0,radius); c.stroke(); }
    c.beginPath(); c.moveTo(0,0); c.arc(0,0,135,-Math.PI/2-fov,-Math.PI/2+fov); c.closePath();
    c.fillStyle=cone; c.fill(); c.strokeStyle="#a6fff95c"; c.stroke();
    c.rotate(r.yaw);
    landscape(r,team);
    if(uav) {
      const t=clock%1.6/1.6;
      c.strokeStyle="#65fff4"; c.lineWidth=2; c.globalAlpha=.55*(1-t);
      circle(0,0,t*138); c.stroke(); c.globalAlpha=1;
      if(beam) { c.save(); c.rotate(clock*2.6-r.yaw); c.fillStyle=beam; circle(0,0,138); c.fill(); c.restore(); }
    }
    enemies(r);
    c.restore();
    c.save(); c.rotate(r.yaw);
    units(r);
    signals(r,drops,clock);
    c.strokeStyle="#b4d4dcd9"; c.lineWidth=2; c.stroke(ticks); c.restore();
    // Bearings turn with the world. The letters stay upright under every yaw.
    c.font="bold 24px Arial"; c.textAlign="center"; c.textBaseline="middle";
    for(let i=0;i<4;i++) {
      const angle=r.yaw+i*Math.PI/2,x=145*Math.sin(angle),y=-145*Math.cos(angle);
      circle(x,y,14); c.fillStyle="#07141d"; c.fill(); c.fillStyle=i?"#f1fbff":amber;
      c.fillText?.(cardinal[i],x,y+1);
    }
    arrow(0,0,0,"white",1.55);
  };
}

/** Would a fresh radar look any different from the one last drawn? Counts, owners and colours must match exactly;
 * a place may be off by 15 cm and a bearing by .015 rad, half a pixel on the screen. What pulses always does. */
export function radarWatch() {
  let now=new Float64Array(256), seen=new Float64Array(256), slack=new Float64Array(256), size=0, last=-1, walls, path;
  function put(value,room=0) {
    if (size===now.length) {
      const grow=a=>{ const b=new Float64Array(a.length*2); b.set(a); return b; };
      now=grow(now); seen=grow(seen); slack=grow(slack);
    }
    now[size]=value; slack[size++]=room;
  }
  const spot=(x,z)=>{ put(x,.15); put(z,.15); }, bearing=yaw=>put(yaw||0,-.015);
  function moved() {
    if (size!==last) return true;
    for (let i=0;i<size;i++) {
      let off=Math.abs(now[i]-seen[i]), room=slack[i];
      if (room<0) { off%=turn; off=Math.min(off,turn-off); room=-room; }
      if (off>room) return true;
    }
    return false;
  }
  return {
    forget() { last=-1; },
    changed(r,team,uav,drops) {
      size=0;
      let beat=uav || !!r.call || r.pings?.length>0;
      spot(r.x,r.z); bearing(r.yaw); put(r.halfFov??0,.015); put(r.scale||6); put(team??-1); put(r.side??-1); put(r.battle?1:0); put(beat?1:0);
      for (let i=0;i<r.allies.length;i++) { const a=r.allies[i]; spot(a.x,a.z); bearing(a.yaw); }
      put(-1);
      for (let i=0;i<r.enemies.length;i++) spot(r.enemies[i].x,r.enemies[i].z);
      put(-2);
      for (let i=0;i<(r.vehicles?.length??0);i++) {
        const v=r.vehicles[i], shown=v.hp>0 && v!==r.ride;
        put(shown?i:-1);
        if (shown) { spot(v.x,v.z); bearing(v.yaw); put(v.team??-1); put(v.air?1:0); }
      }
      let crates=0;
      for (let i=0;i<(drops?.length??0);i++) if (drops[i].state!=="claimed") crates++;
      put(crates); if (crates) beat=true;
      const z=r.zone;
      if (z) { spot(z.x??z.p[0],z.z??z.p[2]); put(z.r??4,.15); put(z.owner??-1); put(z.contested?1:0); }
      if (!beat && walls===r.walls && path===r.wallPath && !moved()) return false;
      walls=r.walls; path=r.wallPath; last=size;
      const old=seen; seen=now; now=old;
      return true;
    },
  };
}
// Seconds between two radar pictures: steady, and while the recon beam turns.
const RADAR=1/20, BEAM=1/30;

const select=(key,label,items)=>'<label>'+label+'<select data-next="'+key+'">'+Object.entries(items)
    .map(([value,name])=>'<option value="'+value+'">'+name+'</option>').join("")+'</select></label>';
const modeName=id=>MODES[id]?.name??(id==="br"?"Battle Royale":"Domination");
const titled=id=>id[0].toUpperCase()+id.slice(1);
/** "Standard bots · Keep teams": who fills the next match, and on which side. */
export function planStatus({mode,difficulty,swap,squadSize}) {
  const bots=!difficulty || difficulty==="off"?"No bots":titled(difficulty)+" bots";
  const sides=isBattle(mode)?squads[(squadSize??defaultSquad(mode))-1].replace(/ \(.*/,""):
    MODES[mode]?.teams===false?"":swap?"Swap teams":"Keep teams";
  return sides?bots+" · "+sides:bots;
}
/** Who decides: this player, the host of the room, or nobody but the clock. */
export const planRole=(editable,online)=>!online?"AUTO-ROTATE":editable?"YOU CHOOSE NEXT MATCH":"HOST SELECTING";
/** The button that starts the next match, or says whom everybody is waiting for. */
export const nextLabel=(editable,next)=>editable?next>0?"Next Match ("+next+"s)":"Play Next Match":"Waiting for host"+(next>0?" · "+next+"s":"");
const nextCard='<div class="next-card" role="group" aria-label="Next match" hidden><canvas aria-hidden="true"></canvas>'+
  '<div class="next-info"><small>NEXT MATCH</small><strong></strong><p><b></b><span></span></p></div>'+
  '<div class="next-side"><em></em><span></span></div><i class="next-time" aria-hidden="true"><u></u></i></div>';
export function nextBar() {
  return '<div class="bz-next bz-rules">'+select("map","Next Map",mapNames)+
    select("mode","Mode",Object.fromEntries(playlists.map(id=>[id,modeName(id)])))+
    select("difficulty","Bot Strength",Object.fromEntries(choices.difficulty.map(id=>[id,titled(id)])))+
    select("swap","Teams",{keep:"Keep Teams",swap:"Swap Teams"})+'</div>';
}
export function createHud(root,{label,touch,on={}}) {
  const el=mount(root,"hud");
  el.innerHTML=`<div class="scope"><i></i></div><div class="wound"></div><div class="gas-edge" hidden></div><div class="rim"></div><div class="rim rush" hidden></div>
    <div class="live">
      <div class="flinch" hidden></div>
      <div class="tactical">
        <div class="sweep"><canvas width="${SIZE}" height="${SIZE}" aria-label="Tactical radar"></canvas><b></b></div>
        <div class="squad" role="group" aria-label="Squad status" hidden></div>
      </div>
      <div class="match"><div><b></b><strong></strong><b></b></div><div class="race"><i></i><i></i></div><small></small><p><span></span><em></em><i><u></u></i></p></div>
      <div class="vitals"><div class="buff"></div><div class="hp"><b></b><small>HP</small><span class="pose"><svg aria-hidden="true" viewBox="0 0 16 16"><path fill="currentColor"/></svg><em></em></span></div><div class="life"><u></u><i></i></div><div class="ward" hidden><i></i></div></div>
      <div class="arsenal"><div class="belt">${STREAKS.map((s,i)=>`<span data-streak="${i}" title="${s.name}"><i></i>${icon(s.id)}<b></b>${key("streak"+(i+1))}</span>`).join("")}<span class="throw"><i></i>${icon("frag")}<b></b><u>${key("frag")}${key("utility")}</u></span>
        <span class="skill" title="Operator ability"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2 3 6v6q0 6 9 10 9-4 9-10V6Z M7 12h3l2-5 2 10 1-5h3"/></svg>${key("ability")}</span>
        <span class="pin-hint" title="Tactical ping"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 3 11l9 10 9-10Z"/><circle cx="12" cy="11" r="2"/></svg>${key("ping")}</span></div>
      <div class="weapons"><div class="reserve">${key("swap")}<div>${silhouettes}</div></div><div class="equipped"><div>${silhouettes}</div><span></span></div>
      <div class="ammo"><b></b><span></span></div><div class="rounds"><i></i></div></div></div>
      <div class="board" hidden>${key("interact")} <span></span></div>
      <style>
.bz.hud .supply{position:absolute;left:50%;translate:-50% 0;max-width:94%;width:max-content;display:flex;align-items:center;gap:.68em;padding:.55em 1.1em .55em .9em;clip-path:var(--notch);background:linear-gradient(110deg,#093c37f5,#05161cf5 48%,#091c24eb);color:#f4fff9;border-radius:0;border:0;border-block:1px solid #56ffc6;box-shadow:inset 4px 0 #50ffbe;font:clamp(16px,2.25cqmin,26px)/1.05 var(--num);letter-spacing:.075em;text-align:left}
.bz.hud .supply svg{width:1.6em;height:1.6em;flex:none;color:#6bffd2;filter:drop-shadow(0 0 6px #26ffc673)}
.bz.hud .supply small{display:block;margin-top:.29em;color:#ffcf69;font:.72em/1.1 var(--num);letter-spacing:.12em}
.bz.hud .supply-toast{top:max(18px,5cqh)}
.bz.hud .supply-use{top:63%;pointer-events:auto;touch-action:manipulation;cursor:pointer}
.bz.hud .supply-use b{color:#62ffcd;font:1.1em/1 var(--num)}
.bz.hud .supply-field{top:64%;color:#ffda7a;font-size:clamp(14px,1.8cqmin,20px)}
.bz.hud:has(.match-tools section:not([hidden])) .supply{display:none}
/* Kept for a screen reader, which hears one plain sentence. What is drawn around it comes from attributes. */
.bz.hud .aside{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.bz.hud :is(.staging,.chute){--tone:#4fe9da;position:absolute;left:50%;translate:-50% 0;box-sizing:border-box;width:max-content;max-width:94%;display:grid;align-items:center;clip-path:var(--notch);color:#f1fcff;border:1px solid color-mix(in srgb,var(--tone) 42%,#ffffff12);background:linear-gradient(180deg,#ffffff14,transparent 34%),linear-gradient(100deg,color-mix(in srgb,var(--tone) 20%,#07131b) -10%,#07131b 46%,#0a1820);background-color:#07131b;-webkit-backdrop-filter:blur(10px) saturate(130%);backdrop-filter:blur(10px) saturate(130%);white-space:nowrap;font-family:var(--num);line-height:1;font-variant-numeric:tabular-nums}
.bz.hud :is(.staging,.chute) i{font-style:normal}
.bz.hud :is(.staging,.chute) u{display:block;overflow:hidden;text-decoration:none}
.bz.hud :is(.staging,.chute) u>i{display:block;height:100%;background:var(--tone);transform-origin:left}
.bz.hud .staging{top:max(18px,5cqh);z-index:3;grid-template-columns:auto minmax(14.5em,1fr) auto;gap:.28em .8em;padding:.58em .7em .82em .85em;font-size:clamp(14px,1.95cqmin,22px);letter-spacing:.075em}
.bz.hud .staging svg{grid-row:span 2;width:2.05em;height:2.05em;color:var(--tone)}
.bz.hud .staging b{font-weight:inherit;color:var(--tone)}
.bz.hud .staging b:after{content:" · PRACTICE COMBAT";color:#f1fcff}
.bz.hud .staging span{grid-area:2/2;font-size:.84em;color:var(--pale)}
.bz.hud .staging em{grid-area:1/3/3/4;font-style:normal;font-size:.8em;line-height:1.28;text-align:right;padding-left:1em;border-left:1px solid #ffffff2e}
.bz.hud .staging em:after{content:attr(data-squads);display:block;color:var(--pale)}
.bz.hud .staging u{position:absolute;inset:auto 0 0;height:4px;background:#ffffff1c}
.bz.hud .staging.waiting u{opacity:.45}
/* The last three seconds: the count takes the whole line. */
.bz.hud .staging.soon{--tone:#ffc24a;background-color:#1b1408}
.bz.hud .staging.soon b{display:none}
.bz.hud .staging.soon span{grid-area:1/2/3/3;font-size:1.42em;color:var(--tone);text-shadow:0 0 14px #ffb84a80}
.bz.hud .chute{top:66%;grid-template-columns:auto auto 1fr;gap:.34em .7em;min-width:19.5em;padding:.62em .9em .66em;font-size:clamp(14px,1.9cqmin,21px);letter-spacing:.06em}
.bz.hud .chute.shielded{--tone:#62dcff}
.bz.hud .chute.dive:not(.shielded){--tone:#ffb14a}
.bz.hud .chute svg{grid-area:1/1;width:1.5em;height:1.5em;color:var(--tone)}
.bz.hud .chute b{grid-area:1/2;justify-self:start;padding:.24em .55em;font-weight:inherit;color:var(--tone);background:color-mix(in srgb,var(--tone) 17%,transparent);border-left:2px solid var(--tone);text-transform:uppercase}
.bz.hud .chute.shielded b{text-shadow:0 0 10px #62dcffb3;box-shadow:inset 0 0 .9em #62dcff40}
.bz.hud .chute.shielded b i:last-child:before{content:" ·"}
.bz.hud .chute span{grid-area:2/1/3/4;display:flex;align-items:baseline;gap:.3em;color:var(--pale)}
.bz.hud .chute strong{min-width:1.35em;font-weight:inherit;font-size:2.05em;text-align:right;color:#fff;letter-spacing:.02em}
.bz.hud .chute span:after{content:attr(data-rate);margin-left:auto;padding-left:1.1em;color:var(--tone)}
.bz.hud .chute .depth{grid-area:3/1/4/4;position:relative;height:.42em;background:#ffffff1f}
/* A line for every thirty metres. */
.bz.hud .chute .depth:after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(16.667% - 1px),#07131bd9 0 16.667%)}
.bz.hud .chute .guard{position:absolute;inset:0 0 auto;height:4px;background:#62dcff2e}
.bz.hud .chute .guard i{background:linear-gradient(90deg,#39bdf5,#c5f6ff)}
.bz.hud .chute small{grid-area:1/3;justify-self:end;display:flex;align-items:center;gap:.45em;font:inherit;font-size:.84em;color:#fff}
.bz.hud .chute small kbd{width:auto;min-width:1.8em;height:1.7em;padding:0 .45em}
.bz.hud .chute em{font-style:normal;font-weight:inherit;letter-spacing:.05em}
.bz.hud .chute em:before{content:attr(data-act)}
.bz.hud .rim{position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 9cqmin #38e8ff59,inset 0 0 1.4cqmin #a4f6ff70}
.bz.hud .rush{box-shadow:inset 0 0 15cqmin #ffc98a4d,inset 0 0 3cqmin #fff1dc59}
.bz.hud .rush:after{content:"";position:absolute;inset:0;opacity:.5;background:repeating-conic-gradient(#fff0 0 2.6deg,#fff3e038 3deg 3.2deg,#fff0 3.7deg 7.9deg,#fff3e026 8.2deg,#fff0 8.7deg 11.25deg);-webkit-mask:radial-gradient(closest-side,transparent 78%,#000 128%);mask:radial-gradient(closest-side,transparent 78%,#000 128%)}
.bz.hud .rush.still:after{display:none}
@media (prefers-reduced-motion:no-preference){
  .bz.hud .rush:not(.still):after{animation:bz-rush .42s ease-in-out infinite alternate}
  .bz.hud :is(.staging,.chute):not(.still) u>i{transition:transform .12s linear}
  .bz.hud .staging.soon:not(.still) svg{animation:bz-beat .5s ease-in-out infinite alternate}
}
@media (prefers-reduced-motion:reduce){.bz.hud .rush:after{display:none}}
/* In the air the next press belongs to the chute. */
.bz.hud:has(.chute:not([hidden])) .prompt>div,.bz.hud.coarse:has(.chute:not([hidden])) .prompt{display:none}
@keyframes bz-rush{from{opacity:.3}to{opacity:.85}}
@keyframes bz-beat{from{opacity:.55}}
.bz.hud .radio{position:absolute;left:50%;bottom:calc(5% + 7.4em);translate:-50% 0;z-index:4;max-width:min(92%,44em);display:flex;align-items:center;gap:.7em;padding:.48em 1em;clip-path:var(--notch);background:linear-gradient(90deg,#071118ef,#0b1a22d9);border-left:3px solid var(--mint);color:#f1fbff;font:clamp(13px,1.8cqmin,20px)/1.15 var(--num);letter-spacing:.045em;pointer-events:none}
.bz.hud .radio b{color:var(--mint);font:.74em/1 var(--num);letter-spacing:.16em}
.bz.hud .radio.radioWarn,.bz.hud .radio.radioBad{border-color:var(--red)}
.bz.hud .radio.radioWarn b,.bz.hud .radio.radioBad b{color:var(--red)}
.bz.hud .ring-strip.closing{border-top-color:var(--red);background:#2a0d12ec}
.bz.hud:has(.match-tools section:not([hidden])) :is(.staging,.radio){display:none}
@media (prefers-reduced-motion:no-preference){.bz.hud .ring-strip.closing span{animation:bz-gas 1s steps(2,jump-none) infinite}}
@keyframes bz-gas{to{opacity:.62}}
/* The smallest phones: one short line under the status strip, and the kill badge ducks below it. */
@container (width < 360px) {
  .bz.hud .radio b{display:none}
  .bz.hud .badge.kill{top:-57px;width:34px;height:34px;margin:-17px 0 0 -17px;padding:7px}
}
@container (width < 900px) {
  .bz.hud .radio{bottom:auto;top:max(176px,29cqh);width:max-content}
  .bz.hud .supply-toast{top:max(122px,17cqh)}
  .bz.hud .supply-use,.bz.hud .supply-field{top:28%}
  .bz.hud .supply{letter-spacing:.045em}
}
/* Phones. The altimeter stands where no thumb button, card or crosshair is, in two tight rows; so does the warmup pill. */
@container (width < 1080px) {
  .bz.hud.coarse .chute{left:auto;translate:none;min-width:0;grid-template-columns:auto 1fr auto;gap:.3em .5em;padding:.5em .65em .55em;font-size:clamp(11px,3.05cqmin,13px);letter-spacing:.045em}
  .bz.hud.coarse :is(.chute,.staging) svg{display:none}
  .bz.hud.coarse .chute b{grid-area:1/1/2/3;padding:.2em .45em}
  .bz.hud.coarse .chute span{grid-area:2/1/3/2}
  .bz.hud.coarse .chute span:after{position:absolute;top:.7em;right:.65em;padding:0}
  .bz.hud.coarse .chute strong{min-width:0;font-size:1.75em}
  .bz.hud.coarse .chute small{grid-area:2/2/3/4;font-size:.95em;gap:.35em}
  .bz.hud.coarse .chute small kbd{height:1.5em;min-width:0;padding:0 .35em;font-size:10px}
  .bz.hud.coarse .chute .depth{height:4px}
  .bz.hud.coarse .staging{grid-template-columns:auto auto;gap:.24em .7em;padding:.5em .75em .72em;font-size:clamp(12px,3.2cqmin,15px);letter-spacing:.055em}
  .bz.hud.coarse .staging span{grid-area:2/1;font-size:.9em}
  .bz.hud.coarse .staging em{grid-area:1/2/3/3;font-size:.86em;padding-left:.7em}
  .bz.hud.coarse .staging.soon span{grid-area:1/1/3/2;min-width:8.6em;font-size:1.3em}
}
@container (orientation:portrait) and (width < 760px) {
  /* Under health and ammunition, left of the buttons. */
  .bz.hud.coarse .chute{left:var(--edge);top:calc(100% - var(--pad-top) + 7px);width:56cqw;max-width:300px}
  /* One slim line under the squad, over the radio. */
  .bz.hud.coarse .staging{top:calc(var(--edge) + max(min(28cqw,118px),20cqmin) + 100px);grid-template-columns:auto auto 1fr;min-width:min(302px,94%);padding:.5em .75em .72em;font-size:12px}
  .bz.hud.coarse .staging span{grid-area:1/2}
  .bz.hud.coarse .staging em{grid-area:1/3}
  .bz.hud.coarse .staging em:after,.bz.hud.coarse .staging.waiting b:after{display:none}
  .bz.hud.coarse .staging.soon span{grid-area:1/1/2/3;line-height:.8}
  .bz.hud.coarse.battle:has(.staging:not([hidden])) .radio{top:calc(var(--edge) + 306px)}
}
@container (orientation:portrait) and (height < 744px) {
  /* Under the crosshair, left of the buttons. The radio takes the line above it meanwhile. */
  .bz.hud.coarse .chute{top:calc(50% + 2px + 6.6cqh);width:52.5cqw;padding:.3em .5em .4em;gap:.2em .4em;font-size:11px;letter-spacing:.02em}
  .bz.hud.coarse .chute span:after{top:.5em;right:.5em}
  .bz.hud.coarse .chute strong{font-size:1.5em}
  .bz.hud.coarse.battle:has(.chute:not([hidden])) .radio{top:calc(var(--edge) + 242px);max-width:40cqw}
}
@container (orientation:landscape) and (width < 1080px) {
  .bz.hud.coarse .chute{right:calc(max(var(--pad-top)*.87,278px) + 10px);top:calc(50% + 14px + 6.6cqh);width:236px;font-size:12px}
  .bz.hud.coarse.battle:has(.chute:not([hidden])) .talk:not(.open){width:calc(100cqw - max(var(--pad-top)*.87,278px) - 256px - var(--edge))}
  /* Between the radar and the ring. */
  .bz.hud.coarse .staging{top:var(--edge);left:calc(var(--edge) + min(28cqh,122px) + 6px);right:calc(27cqw + var(--edge) + 122px);translate:none;max-width:none;margin-inline:auto;font-size:12px}
}
/* The tightest: next to the squad under the kill feed, or on a short landscape phone in place of it. */
@container ((orientation:portrait) and (height < 744px)) or ((orientation:landscape) and (width < 740px)) {
  .bz.hud.coarse .staging{left:auto;right:var(--edge);top:calc(var(--edge) + 196px);translate:none;margin:0;grid-template-columns:1fr auto;gap:.24em .6em;min-width:154px;padding:.35em .5em .6em;font-size:11px;letter-spacing:.03em}
  .bz.hud.coarse .staging b{grid-area:1/1/2/3}
  .bz.hud.coarse .staging span{grid-area:2/1;font-size:1em}
  .bz.hud.coarse .staging em{grid-area:2/2;font-size:1em;line-height:1;padding:0;border:0}
  .bz.hud.coarse .staging em:after{display:none}
  .bz.hud.coarse .staging.waiting b{grid-area:1/1}
  .bz.hud.coarse .staging.waiting b:after{display:none}
  .bz.hud.coarse .staging.waiting span{grid-area:2/1/3/3}
  .bz.hud.coarse .staging.waiting em{grid-area:1/2}
  .bz.hud.coarse .staging.soon span{grid-area:1/1/2/3;min-width:0;font-size:1.4em;line-height:.8}
  .bz.hud.coarse .staging.soon em{grid-area:2/1/3/3;text-align:left}
}
@container (orientation:landscape) and (width < 740px) {
  .bz.hud.coarse :is(.staging,.chute){left:calc(var(--edge) + 164px);right:auto;top:calc(var(--edge) + 53px)}
  /* Before the drop the ring has nothing to say, so its second line makes room. */
  .bz.hud.coarse .staging{top:calc(var(--edge) + 29px);padding:.25em .5em .5em}
  .bz.hud.coarse:has(.staging:not([hidden])) .ring-strip span{display:none}
  .bz.hud.coarse .chute{width:196px;padding:.25em .5em .3em;gap:.1em .4em;font-size:11px;letter-spacing:.02em}
  .bz.hud.coarse .chute b{padding:.1em .4em}
  .bz.hud.coarse .chute span:after{top:.35em;right:.5em}
  .bz.hud.coarse .chute strong{font-size:1.4em}
  .bz.hud.coarse .chute .depth{height:3px}
  .bz.hud.coarse.battle:has(:is(.chute,.staging):not([hidden])) .readouts :is(.feed,.net){visibility:hidden}
}
/* Keep the camera and the recap in the same grid, even on a sideways
   phone. Only the grid's outer bounds matter to the ping observer. */
.bz.hud.watching {
  --director:clamp(444px,48cqmin,528px);
  --foot:max(4cqh,env(safe-area-inset-bottom,0px) + 8px);
  & :is(.telemetry,.board,.supply-use,.chute){display:none}
  & .fallen:has(.watch-bar:not([hidden])){display:grid;align-items:stretch;width:min(94%,var(--director));bottom:var(--foot);gap:8px}
  & .fallen>*{max-width:100%}
  &:has(.redeploy:not([hidden])) .fallen{bottom:calc(var(--foot) + max(60px,3.8em))}
  & .redeploy{bottom:var(--foot)}
  & .watch-bar{padding:12px 18px 14px;gap:6px;clip-path:var(--cut);border-left:5px solid var(--side);
    box-shadow:inset 0 0 0 1px #bce7ff47;background:linear-gradient(100deg,color-mix(in srgb,var(--side) 13%,transparent),transparent 62%),
    linear-gradient(135deg,#0c202df5,#040b13e8);font:700 14px/1.15 Arial,sans-serif;font-variant-numeric:tabular-nums}
  & .watch-bar header{align-items:center;gap:12px}
  & .watch-bar header b{display:flex;align-items:center;gap:8px;color:var(--side);font-size:12px}
  & .watch-bar header b:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 9px currentColor}
  & .watch-bar header em{font-size:13px;padding-left:12px;border-left:1px solid #fff4;color:#e3eef5}
  & .watch-bar button{display:flex;justify-content:center;align-items:center;gap:7px;pointer-events:auto;touch-action:manipulation;
    color:#fff;cursor:pointer;font:inherit;background:#effaff0e;border:1px solid #c5e7fc45}
  & .watch-bar .watch-mode{margin-left:auto;min-height:32px;padding:0 13px;color:var(--side);background:#020d1599;
    border-color:color-mix(in srgb,var(--side) 60%,transparent);border-radius:24px;font-size:12px;letter-spacing:.055em;white-space:nowrap}
  & .watch-bar button:is(:hover,:focus-visible){border-color:var(--side);background:color-mix(in srgb,var(--side) 20%,#071621)}
  & .watch-bar button:focus-visible{outline:2px solid white;outline-offset:2px}
  & .watch-bar button:active{color:#071621;background:var(--side)}
  & .watch-who{align-items:center;justify-content:flex-start;gap:10px;font-size:13px;white-space:nowrap}
  & .watch-who strong{flex:1;color:white;font:32px/1 var(--num);letter-spacing:.035em}
  & .watch-who b{font-size:.88em;letter-spacing:.1em;color:var(--side)}
  & .watch-who span{max-width:36%;border-left:1px solid #fff4;padding-left:10px}
  & .watch-hp i{height:8px;border-radius:2px;background:#d6f2ff29}
  & .watch-hp u{will-change:transform}
  & .watch-hp b{color:inherit;width:3.2em;text-align:right;font-size:19px}
  & .watch-kit{flex-wrap:nowrap;align-items:center;gap:9px;min-height:26px;font:19px/1 var(--num)}
  & .watch-kit :is(b,em,i){flex:none;white-space:nowrap}
  & .watch-kit b{color:#ffe2a7;background:#ffb84a1f;border-radius:3px;padding:3px 7px}
  & .watch-kit span{margin:0;color:var(--side)}
  & .watch-kit em{margin-left:auto;font:inherit;color:#e3eef5}
  & .watch-kit i{display:flex;align-items:center;gap:4px;color:#ffd181;background:#ffa3331c;box-shadow:inset 0 0 0 1px #ffb84a88,0 0 12px #ffa33326;
    border-radius:3px;padding:4px 7px;font:inherit;font-size:.87em;letter-spacing:.065em}
  & .watch-kit i svg{width:.9em;height:1em}
  & .watch-kit u{text-decoration:none}
  & :is(.watch-who,.watch-kit) :is(strong,span){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  & .watch-hint{gap:8px;margin-top:3px;padding-top:9px;font-size:14px}
  & .watch-hint button{flex:1;min-height:36px;padding:0 4px;white-space:nowrap}
  & .watch-hint button kbd[data-glyph]{font-size:11px;min-width:1.7em;width:auto;padding-inline:4px}
  &.coarse .watch-bar button{min-height:42px}
  &.coarse .watch-cam span{display:none}
  @container (width >= 760px){
    & .talk.open,& .talk:not(.open),&.coarse.battle .talk:not(.open){left:var(--edge);width:min(32em,50% - var(--director)/2 - var(--edge) - 12px)}
    & .talk .calls{grid-template-columns:repeat(3,minmax(0,1fr))}
  }
  @container (width < 760px) or (height < 520px){
    & .fallen:has(.watch-bar:not([hidden])){gap:5px}
    & .watch-bar{gap:3px;padding:6px 10px 8px;border-left-width:4px}
    & .watch-bar header{gap:7px}
    & .watch-bar header b{font-size:10px;letter-spacing:.1em;gap:5px}
    & .watch-bar header em{font-size:11px;padding-left:7px}
    & .watch-bar .watch-mode{min-height:36px;font-size:10px;padding:0 9px;gap:4px}
    & .watch-who{font-size:11px;gap:7px}
    & .watch-who strong{font-size:22px}
    & .watch-who span{padding-left:7px}
    & .watch-hp b{font-size:16px}
    & .watch-hp i{height:6px}
    & .watch-kit{font-size:16px;gap:5px;letter-spacing:.025em;min-height:21px}
    & .watch-kit :is(b,i){padding:3px 5px}
    & .watch-hint{padding:5px 0 0;margin-top:1px;font-size:13px;gap:5px}
    & .watch-cam span{display:none}
  }
  @container (height < 520px) or ((orientation:portrait) and (height < 744px)){
    & .live[hidden]~.medals{top:var(--edge)}
    & .watch-bar{position:relative}
    & .watch-who{padding-right:120px}
    & .watch-mode{position:absolute;top:6px;right:10px}
    & .watch-hp{margin-top:6px}
    & .death:not(.slim){padding:5px 10px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 6px}
    & .death small{grid-column:1/-1;min-height:20px}
    & .death h2{margin:0;font-size:18px}
    & .death>em{margin:0;font-size:10px;white-space:nowrap}
    & .death :is(h2,em){grid-row:2}
    & .death>em,& .death small{padding-right:70px}
    & .death .skip{top:4px;right:7px}
    & .death div{grid-column:1/-1;flex-wrap:nowrap;font-size:13px;padding-top:4px;gap:6px}
    & .death div u{flex:0 1 auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    & .death p{grid-column:1/-1;margin:0;padding:4px 0}
  }
  @container (orientation:portrait) and (width < 760px){
    & .talk:not(.open){max-height:84px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end}
    & .talk.open [role=log]{display:none}
    & .talk.open{width:calc(100% - 2*var(--edge))}
  }
  @container (orientation:portrait) and (height < 744px){
    &.coarse .live[hidden]~.talk.open,&.coarse .live[hidden]~.talk:not(.open){top:calc(var(--edge) + 98px);width:calc(100% - 2*var(--edge))}
    & .talk:not(.open){max-height:50px}
    & .talk.open .calls button{min-height:34px}
  }
}
/* Medals, multi-kills and the results. One slash, leaning twenty degrees, runs through all three. */
.bz.hud{
  & [data-tier=gold]{--m1:#fff6cf;--m2:#ffdc82;--m3:#dfa338;--m4:#a56c18;--m5:#6a400c;--e1:#201404;--e2:#553810;--g1:#fffbe8;--g2:#ffc945;--g3:#2a1903}
  & [data-tier=thermal]{--m1:#ffe3bd;--m2:#ffa256;--m3:#e5551d;--m4:#9c2410;--m5:#570f0a;--e1:#240705;--e2:#65190b;--g1:#fff6da;--g2:#ffab3d;--g3:#2b0805}
  & [data-tier=cyan]{--m1:#effcff;--m2:#a4ebff;--m3:#48b3dd;--m4:#1f6c99;--m5:#103c5c;--e1:#051927;--e2:#0f4562;--g1:#f4fdff;--g2:#62d3f6;--g3:#04202f}
  & [data-tier=emerald]{--m1:#e6fff2;--m2:#8df8c6;--m3:#2fc185;--m4:#147a56;--m5:#0a4634;--e1:#031d17;--e2:#0c5040;--g1:#f0fff7;--g2:#45dd9c;--g3:#03261c}
  & [data-tier=prestige]{--m1:#fff6cf;--m2:#ffdc82;--m3:#dfa338;--m4:#a56c18;--m5:#6a400c;--e1:#27040b;--e2:#760f22;--g1:#fff3e6;--g2:#ff6a55;--g3:#2b040a}
  & [data-tier] svg{& .a{fill:var(--m1)}& .b{fill:var(--m2)}& .c{fill:var(--m3)}& .d{fill:var(--m4)}& .e{fill:var(--m5)}& .f{fill:var(--e1)}& .g{fill:var(--e2)}
    & .h{fill:var(--g1)}& .i{fill:var(--g2)}& .j{fill:var(--g3)}& .w{fill:var(--m3);stroke:#04070b;stroke-width:1.4}& .w path+path{fill:var(--m4)}}

  & .medal{position:relative;isolation:isolate;gap:.7em;padding:0 1.7em 0 0;clip-path:none;background:none;border:0}
  & .medal.prestige{border:0;box-shadow:none}
  & .medal:before,& .medal:after{content:"";position:absolute;inset:.55em 0 .55em 3.2em;clip-path:polygon(0 0,100% 0,calc(100% - 1.35em) 100%,0 100%)}
  & .medal:before{z-index:-1;-webkit-backdrop-filter:blur(9px) saturate(135%);backdrop-filter:blur(9px) saturate(135%);
    background:linear-gradient(90deg,var(--tone) 55%,#fff) top/100% 2px no-repeat,linear-gradient(90deg,var(--tone),transparent 92%) bottom/100% 1px no-repeat,
    linear-gradient(#ffffff2b,#ffffff0d 47%,transparent 48%),linear-gradient(100deg,color-mix(in srgb,var(--tone) 62%,#090e14) 8%,color-mix(in srgb,var(--tone) 20%,#090e14f2) 52%,#090e14d9)}
  & .medal:after{pointer-events:none;background:linear-gradient(110deg,transparent 42%,#fff9 50%,transparent 58%) 0 0/250% 100% no-repeat}
  & .medal svg{display:block;overflow:visible;width:6.83em;height:5.2em;filter:drop-shadow(0 .14em .28em #000b) drop-shadow(0 0 .6em color-mix(in srgb,var(--tone) 50%,transparent))}
  & .medal b{font-size:1.95em;letter-spacing:.07em;color:#fff}
  /* What it paid is a solid pill. A streak that pays nothing is outlined. */
  & .medal small{width:max-content;margin-top:.34em;padding:.3em .85em .22em;font-size:max(10px,.92em);letter-spacing:.1em;clip-path:polygon(.45em 0,100% 0,calc(100% - .45em) 100%,0 100%);background:color-mix(in srgb,var(--tone) 26%,#0a0f15)}
  & .medal.paid small{color:#0a0d10;text-shadow:none;background:linear-gradient(#fff9,transparent 60%),var(--tone)}
  & .medal em{align-self:center;padding-left:.5em;border:0;font-size:2.15em;color:var(--tone);background:linear-gradient(110deg,transparent .28em,#ffffff6b .28em .34em,transparent .34em)}

  & .multi{--hot:#ffb02e;--lit:#ffe594;--deep:#b05c00;--bars:2;gap:.85em;padding:0 1.5em;border:0;clip-path:polygon(1.5em 0,100% 0,calc(100% - 1.5em) 100%,0 100%);
    background:linear-gradient(90deg,transparent 3%,var(--hot) 20% 80%,transparent 97%) top/100% 2px no-repeat,linear-gradient(90deg,transparent 3%,var(--hot) 20% 80%,transparent 97%) bottom/100% 2px no-repeat,
    linear-gradient(90deg,transparent,color-mix(in srgb,var(--hot) 30%,transparent) 24%,transparent 62%),linear-gradient(90deg,#080b10a6,#080b10f2 18% 82%,#080b10a6)}
  & .multi[data-tier="3"]{--hot:#ff7f27;--lit:#ffc88a;--deep:#a93203;--bars:3}
  & .multi[data-tier="4"]{--hot:#ff4d37;--lit:#ffab92;--deep:#98140c;--bars:4}
  & .multi[data-tier="5"]{--hot:#ff2347;--lit:#ff93a2;--deep:#840322;--bars:5}
  & .multi[data-tier="6"]{--hot:#ffc93a;--lit:#fff8d6;--deep:#b06c08;--bars:6}
  /* As many slashes on each side as kills in the chain. */
  & .multi:before,& .multi:after{content:"";flex:none;align-self:stretch;width:calc(var(--bars)*.74em - .38em);margin-block:.62em;transform:skewX(-20deg);background:repeating-linear-gradient(90deg,var(--hot) 0 .36em,transparent 0 .74em);-webkit-mask:linear-gradient(90deg,#0004,#000);mask:linear-gradient(90deg,#0004,#000)}
  & .multi:after{-webkit-mask:linear-gradient(270deg,#0004,#000);mask:linear-gradient(270deg,#0004,#000)}
  & .multi i{align-self:stretch;place-items:center;display:grid;padding:.42em 1.5em;clip-path:polygon(1.35em 0,100% 0,calc(100% - 1.35em) 100%,0 100%);color:#120a06;background:linear-gradient(var(--lit),var(--hot) 46%,var(--deep))}
  & .multi svg{width:2.75em;height:3em;filter:drop-shadow(0 1px 0 #fff6)}
  & .multi strong{font-size:2.65em;letter-spacing:.05em;color:#fff;text-shadow:0 2px 0 #000a,0 0 .55em var(--hot)}
  & .multi b{padding:.34em .75em .26em;border:0;font-size:1.42em;letter-spacing:.05em;color:var(--lit);background:color-mix(in srgb,var(--hot) 24%,transparent);clip-path:polygon(.5em 0,100% 0,calc(100% - .5em) 100%,0 100%)}
  & .multi[data-tier="5"] strong{font-size:2.85em}
  & .multi[data-tier="6"] strong{font-size:3.05em;color:#ffe9a3;text-shadow:0 2px 0 #4a2500,0 0 .6em #ff5a1f}
  & .multi[data-tier="6"]{background-color:#3a0a0a8c}

  @container (width >= 700px) and (height >= 520px){
    &:has(.multi:not([hidden])) .medals{margin-top:4.5em}
    &:has(.match p:not([hidden])):has(.multi:not([hidden])) .medals{margin-top:6.8em}
    &:has(.multi:not([hidden])) .line-banner{--multi:4.5em}
    &:has(.medal:not([hidden])) .line-banner{--medal:5.7em}
  }
  /* Small screens: the medallion drops its wings, the chain its extra slashes, and both keep the height they had. */
  @container (width < 700px) or (height < 520px){
    & .medal{gap:.5em;padding:0 1.25em 0 0}
    & .medal:before,& .medal:after{inset:.1em 0 .1em 1.5em;clip-path:polygon(0 0,100% 0,calc(100% - 1.1em) 100%,0 100%)}
    & .medal svg{width:4.6em;height:3.5em;margin-inline:-.84em}
    & .medal .w{display:none}
    & .medal b{font-size:1.42em}
    & .medal small{margin-top:.2em;padding:.2em .65em .14em}
    & .multi[data-tier]{--bars:2;gap:.6em;padding-inline:1em}
    & .multi i{padding:.3em 1.2em;clip-path:polygon(1.05em 0,100% 0,calc(100% - 1.05em) 100%,0 100%)}
    & .multi svg{width:2.1em;height:2.3em}
    & .multi[data-tier] strong{font-size:2.05em}
    & .multi b{font-size:1.25em}
  }
  /* Held sideways: a step further down, off the line under the score. */
  @container (width >= 480px) and (height < 520px){& .multi[data-tier]{top:calc(var(--edge) + 5.9em)}}
  /* A short phone: the chain takes the line between the score and the ammunition, left of the chat button, and never the aim.
     The badge goes below that row, or in a battle beside the squad, and the line banner under the badge. */
  @container (orientation:portrait) and (height < 744px){
    &.coarse:not(.battle) .live:not([hidden])~.medals{top:calc(var(--edge) + 60px)}
    &.coarse.battle .live:not([hidden])~.medals{top:calc(var(--edge) + 174px);left:auto;right:var(--edge);translate:none;margin-top:0}
    &.coarse:has(.live:not([hidden]) .multi[data-tier]:not([hidden])){
      & .multi[data-tier]{top:calc(var(--edge) + 73px);left:calc(50% - 27px);margin-top:0;font-size:10px}
      & .multi i{padding-block:.15em}
      &:not(.battle) .medals:has(.medal){top:calc(var(--edge) + 148px);margin-top:0}
      &:not(.battle):has(.medal:not([hidden])) .line-banner{top:calc(var(--edge) + 190px)}
      /* The radio speaks where the badge now is. It goes below the aim meanwhile, as in a battle. */
      &:not(.battle):has(.medal:not([hidden])) .radio{top:calc(50% + 15cqmin + 15px);left:var(--edge);translate:none;max-width:52cqw;padding:2px .7em;font-size:11px;line-height:1.05}
    }
    /* In the gas the storm warning keeps that line, and the chain goes below the aim. */
    &.coarse.battle:has(.storm:not([hidden])):has(.live:not([hidden]) .multi[data-tier]:not([hidden])){
      & .multi[data-tier]{top:calc(50% + 32px)}
      & .talk:not(.open){visibility:hidden}
    }
  }
  /* A taller one: with a chain and a badge up, the radio speaks between the squad and the chain. */
  @container (orientation:portrait) and (width < 600px) and (height >= 744px){
    &.coarse.battle:has(.live:not([hidden]) .multi[data-tier]:not([hidden])):has(.medal:not([hidden])) .radio{top:calc(var(--edge) + 221px)}
  }
  @container (width < 360px){
    & .multi[data-tier]{gap:.5em;padding-inline:0 1.3em}
    & .multi:before,& .multi:after{display:none}
  }

  & .results{--win:#8fdbe6;--won:#dcebef;background:radial-gradient(75% 60% at 50% 0,color-mix(in srgb,var(--win) 24%,transparent),transparent),#04070bc4}
  & .results[data-result=victory]{--win:#3df0aa;--won:#ffd35c}
  & .results[data-result=defeat]{--win:#ff4259;--won:#8fa1b6}
  & .results[data-result=draw]{--win:#5cd6ff;--won:#e4f7ff}
  & .results section{border-color:color-mix(in srgb,var(--win) 26%,#ffffff14);border-top-color:transparent;box-shadow:0 -14px 60px -22px var(--win),0 24px 70px #000b;
    background:linear-gradient(90deg,var(--won),var(--win) 34% 66%,var(--won)) 0 0/100% 3px no-repeat border-box,radial-gradient(52% 11em at 88% 0,color-mix(in srgb,var(--win) 34%,transparent),transparent),
    radial-gradient(46% 9em at 8% 0,color-mix(in srgb,var(--won) 20%,transparent),transparent),linear-gradient(#131d25f7,#080d12f7)}
  & .results header{position:relative;z-index:0;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--win) 60%,transparent) 50%,transparent) bottom/100% 1px no-repeat}
  & .results header:before{content:"";position:absolute;z-index:-1;inset:0 0 1px 38%;background:repeating-linear-gradient(110deg,color-mix(in srgb,var(--win) 17%,transparent) 0 .6em,transparent 0 1.7em);-webkit-mask:linear-gradient(90deg,transparent,#000 70%,transparent);mask:linear-gradient(90deg,transparent,#000 70%,transparent)}
  & .results h2{display:flex;align-items:center;justify-content:flex-end;gap:.3em;letter-spacing:.045em;text-shadow:none;-webkit-text-fill-color:transparent;background:linear-gradient(#fff 22%,color-mix(in srgb,var(--win) 55%,#fff) 50%,var(--win) 84%);-webkit-background-clip:text;background-clip:text;filter:drop-shadow(0 2px 2px #000a) drop-shadow(0 0 .28em color-mix(in srgb,var(--win) 60%,transparent))}
  & .results h2:before{content:"";width:1.02em;height:.66em;margin-top:-.06em;transform:skewX(-20deg);background:repeating-linear-gradient(90deg,var(--won) 0 .17em,transparent 0 .36em);-webkit-mask:linear-gradient(90deg,#0003,#000);mask:linear-gradient(90deg,#0003,#000)}
  & .results header p{margin-top:.2em;font:1.24em/1.15 var(--num);letter-spacing:.055em;color:#e3eef1;text-wrap:balance}
  & .earned:not(:empty){display:inline-block;padding:.34em .7em;color:#ffe2a0;background:#ffb84a24;box-shadow:inset 2px 0 var(--gold)}
  /* Beside the headline while there is room, so an unlock doesn't push the table down. */
  @container (width >= 600px){
    & .results header>div:not(.honours){display:grid;grid-template-columns:1fr auto;align-items:center;justify-items:end;column-gap:1.1em}
    & .results h2{grid-area:1/2}
    & .results header p{grid-area:2/1/auto/3}
    & .earned:not(:empty){grid-area:1/1;margin:0}
  }
  & .results .ribbon{border:0;border-image:none;clip-path:polygon(0 0,100% 0,calc(100% - .8em) 100%,0 100%);background:linear-gradient(#fff2c04d,#fff2c00f 48%,transparent 49%),linear-gradient(100deg,#8f601ce8,#33240ef2 58%,#151a1ff2);box-shadow:inset 0 1px #ffe7a6,inset 0 -1px #b87f1d,inset 3px 0 #ffd05a}
  & .results .ribbon b{color:#ffe08f}
  & .results .ribbon span{font:1.08em/1 var(--num);letter-spacing:.06em}

  & .tally{gap:.5em}
  & .tally>div{position:relative;display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:.12em .7em;padding:.5em .8em .42em;text-align:left;border:0;
    background:linear-gradient(100deg,color-mix(in srgb,var(--tone) 24%,transparent),transparent 62%),#ffffff0b;box-shadow:inset 3px 0 var(--tone),inset 0 0 0 1px color-mix(in srgb,var(--tone) 22%,transparent);clip-path:polygon(0 0,100% 0,100% calc(100% - .7em),calc(100% - .7em) 100%,0 100%)}
  & .tally>div:before{content:"";grid-row:span 2;width:2em;height:2em;background:var(--tone);-webkit-mask:var(--art) 50%/contain no-repeat;mask:var(--art) 50%/contain no-repeat}
  & .tally>div:nth-child(1){--tone:#4fe9da;--art:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M2 2h4l11 11-3 3L3 6ZM22 2h-4l-4.5 4.5 3 3L21 6ZM9.5 11.5l-3 3 2 2 3-3ZM13 19l6-6 1.5 1.5-2 2L22 20l-2 2-3.5-3.5-2 2ZM11 19l-6-6-1.5 1.5 2 2L2 20l2 2 3.5-3.5 2 2Z'/%3E%3C/svg%3E")}
  & .tally>div:nth-child(2){--tone:#ffd257;--art:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill-rule='evenodd' d='M10.8 0h2.4v6h-2.4ZM10.8 18h2.4v6h-2.4ZM0 10.8h6v2.4H0ZM18 10.8h6v2.4h-6ZM12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17Zm0 2.4a6.1 6.1 0 1 0 0 12.2 6.1 6.1 0 0 0 0-12.2Zm0 3.3a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z'/%3E%3C/svg%3E")}
  & .tally>div:nth-child(3){--tone:#ff7d45;--art:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill-rule='evenodd' d='M13 0c1 6 8 8.5 8 15a9 9 0 0 1-18 0c0-4 2-6.5 4-8.5.2 2.5 1 3.8 2.3 4.5C9.5 7 10.3 3 13 0Zm-.5 12.5c-2.5 2.2-3.7 3.6-3.7 5.6a3.4 3.4 0 0 0 6.8 0c0-2.2-1.6-3.1-3.1-5.6Z'/%3E%3C/svg%3E")}
  & .tally>div:nth-child(4){--tone:#45f0a4;--art:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill-rule='evenodd' d='M5 0h5l2 4 2-4h5l-3.5 7h-7ZM12 8l7.5 4.2v7.6L12 24l-7.5-4.2v-7.6Zm0 3.5-1.4 3-3.2.4 2.3 2.3-.6 3.3 2.900-1.6 2.900 1.6-.6-3.3 2.3-2.3-3.2-.4Z'/%3E%3C/svg%3E")}
  & .tally div small{align-self:end;color:#b9c8ce}
  & .tally div b{grid-column:2;align-self:start;font-size:1.9em}
  & .tally i{grid-area:1/3/3/4;padding:.4em .55em;color:#dff3f2;background:#ffffff12;font:1.05em/1 var(--num);letter-spacing:.05em;white-space:nowrap}
  & .tally ul{gap:.4em;margin-top:.1em}
  & .tally li{position:relative;padding:.16em .75em .16em .2em;border:0;background:linear-gradient(90deg,color-mix(in srgb,var(--tone) 34%,transparent),color-mix(in srgb,var(--tone) 9%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tone) 38%,transparent);clip-path:polygon(0 0,100% 0,calc(100% - .5em) 100%,0 100%)}
  & .tally li svg{width:2.63em;height:2em;margin-inline:-.4em -.3em}
  & .tally li .w{display:none}
  & .tally li b{font:inherit;color:var(--tone)}

  & .results .row{align-items:center}
  & .results .row:not(.head) span:not(:first-child){font:1.17em/1 var(--num);letter-spacing:.04em;font-variant-numeric:tabular-nums}
  & .results .row:not(.head){background:linear-gradient(90deg,color-mix(in srgb,currentColor 13%,transparent),#ffffff09 42%)}
  & .results .row.mine{background:linear-gradient(90deg,#d9f6ff42,#d9f6ff17 60%,#d9f6ff0d);box-shadow:inset 0 0 0 1px #d9f6ff52}
  & .results .row.mvp{position:relative;background:linear-gradient(#fff3c936,transparent 50%,#0000002e),linear-gradient(90deg,#d99c2c,#94651a 26%,#58400f 62%,#6e4d14 86%,#a87522);box-shadow:inset 0 1px #ffeeb8,inset 0 -1px #d79a30,0 0 1.5em #ffb02e59;border-left-color:#ffe08a}
  & .results .row.mvp span{color:#fff4d2;text-shadow:0 1px 2px #2a1700c9}
  & .results .row.mvp span:first-child{color:#fff}
  & .results .row.mvp span:first-child:before{margin-right:.7em;padding:.16em 1em .08em 2.45em;text-shadow:none;letter-spacing:.1em;color:#2a1700;clip-path:polygon(0 0,100% 0,calc(100% - .5em) 100%,0 100%);
    background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 18'%3E%3Cpath fill='%232a1700' d='M3.5 13 2 4.5l6 3.7L13 1.5l5 6.7 6-3.7L22.5 13ZM3.5 14.5h19V17h-19Z'/%3E%3Cpath fill='%23b3122f' d='m13 7.5 2 2.5-2 2.5-2-2.5Z'/%3E%3C/svg%3E") .5em 46%/1.65em no-repeat,linear-gradient(#fffbe6,#ffe08a 46%,#eaa52c 47%,#ffc94a)}

  & .next-card{padding-bottom:1em;background:linear-gradient(#4fe9da12 1px,transparent 0) 0 0/100% 1.1em,linear-gradient(90deg,#4fe9da12 1px,transparent 0) 0 0/1.1em 100%,linear-gradient(100deg,#0f3a3ceb,#0a1a22eb 52%,#0b1920eb);box-shadow:inset 0 0 0 1px #4fe9da3d,inset 3px 0 var(--mint)}
  /* The drawing sits in four corner brackets. They are its border, so the picture keeps its own pixels. */
  & .next-card canvas{box-sizing:content-box;border:5px solid transparent;
    --l:linear-gradient(var(--mint),var(--mint));--h:1em 2px no-repeat border-box;--v:2px 1em no-repeat border-box;
    background:var(--l) 0 0/var(--h),var(--l) 0 0/var(--v),var(--l) 100% 0/var(--h),var(--l) 100% 0/var(--v),var(--l) 0 100%/var(--h),var(--l) 0 100%/var(--v),var(--l) 100% 100%/var(--h),var(--l) 100% 100%/var(--v),#04141a}
  & .next-info small:before{content:"";display:inline-block;width:1.1em;height:.68em;margin-right:.5em;transform:skewX(-20deg);background:repeating-linear-gradient(90deg,var(--mint) 0 .2em,transparent 0 .42em)}
  & .next-info strong{text-shadow:0 1px 3px #000c,0 0 .7em #4fe9da66}
  & .next-side span{font-size:1.45em}
  /* One segment for each second of the break. */
  & .next-time{height:6px;background:#ffffff1f}
  & .next-time u{background:linear-gradient(90deg,#1fa89c,var(--mint) 80%,#e9fffc)}
  & .next-card.soon .next-time u{background:linear-gradient(90deg,#c57a12,var(--gold) 80%,#fff3d6)}
  & .next-time:after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(12.5% - 2px),#08141af2 0 12.5%)}

  @container (width >= 1200px) and (height >= 820px){
    & .results section{width:1060px}
    & .results h2{font-size:3.5em}
    & .results header{padding-bottom:.75em}
    & .results section>.row{padding-block:.27em}
    & .results footer{margin-top:.8em;padding:.55em}
  }
  @container (width < 600px){
    & .tally{gap:3px;margin-bottom:.45em}
    & .tally ul{gap:.3em}
    & .results footer{margin-top:.7em}
    & .tally>div{grid-template-columns:minmax(0,1fr);align-content:start;justify-items:center;gap:.2em;padding:.5em .2em .4em;text-align:center;box-shadow:inset 0 2px var(--tone),inset 0 0 0 1px color-mix(in srgb,var(--tone) 20%,transparent);background:linear-gradient(color-mix(in srgb,var(--tone) 24%,transparent),transparent 70%),#ffffff0b}
    & .tally>div:before{position:absolute;right:.2em;bottom:.2em;width:2.1em;height:2.1em;opacity:.2}
    & .tally div b{grid-column:1;font-size:1.75em}
    & .tally i{grid-area:auto;padding:0;background:none;font-size:.9em}
    & .tally li{padding-block:.06em}
    & .tally li svg{width:2.24em;height:1.7em}
    & .next-card{padding-bottom:.85em}
  }
  /* Short phones: the medallions say it alone and the names stay for a screen reader, so the table starts higher. */
  @container (width < 600px) and (height < 700px){
    & .tally li{padding-right:.45em}
    & .tally li span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  }
  @container (width >= 600px) and (height < 520px){& .tally i{display:block;font-size:.95em}}
  /* Once, when the board comes up. */
  @media (prefers-reduced-motion:no-preference){
    & .results:not(.still) header:before{animation:bz-rake .7s cubic-bezier(.1,.8,.2,1) both}
    & .results:not(.still) .row.mvp:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 44%,#fff5cf8c 50%,transparent 56%) 0 0/250% 100% no-repeat;animation:bz-shine 1s .35s ease-out backwards}
  }
}
@keyframes bz-rake{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0)}}
@keyframes bz-shine{from{background-position:100% 0}}
${combatStyle}
.bz-touch:has(~.bz.hud.watching) button,.bz.hud.watching~.bz-touch button{display:none}
      </style>
      <div class="supply supply-toast" role="status" hidden><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M3 15a17 14 0 0 1 34 0H3L13 26M37 15 27 26M12 15Q13 4 20 1Q27 4 28 15M20 15V26"/><path d="M10 26H30V38H10ZM20 26V38" stroke="#ffcf69"/></svg><div><span></span><small></small></div></div>
      <button type="button" class="supply supply-use" hidden>${key("supply")}<div>OPEN SUPPLY DROP<small></small></div></button>
      <div class="supply supply-field" hidden>${key("quick")} FIELD LOADOUT · <span></span></div>
      <div class="telemetry" hidden>
        <header><strong></strong><em hidden></em><div><b>1</b><b>2</b><b>3</b><b>4</b></div></header>
        <p class="speed"><b></b><span>KM/H</span></p>
        <section>${rail("power")}${rail("hull")}</section>
        <p class="height" hidden><b></b><span>M ALT</span></p>
        <small></small></div>
      <div class="chute" hidden><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 15a14 13 0 0 1 28 0Q23 10 16 15Q9 10 2 15L14 28H18L30 15M16 15V28M9 13Q9 5 16 2Q23 5 23 13"/></svg><b><i class="aside"></i><i></i><i></i></b><span><strong></strong> M ALT</span><small>${key("cut")} <em><i class="aside"></i></em></small><u class="depth"><i></i></u><u class="guard" hidden><i></i></u></div>
      <div class="pings"></div>
      <div class="multi" hidden><u></u><i>${skull}</i><strong></strong><b></b></div>
      <div class="marker"></div><div class="tags"></div>
      <div class="center"><div class="aim"><i></i><i></i><i></i><i></i></div><div class="safe">${icon("ally")}</div>
      <div class="hit"><i></i><i></i><i></i><i></i><b></b><b></b><b></b><b></b><s></s><u></u></div><div class="badge">${skull}</div></div>
      <div class="prompt"><div>${key("jump")} Climb</div><div>${key("reload")} Reload</div><p></p></div>
      <div class="xp"></div><div class="coach"><kbd></kbd><span></span></div>
    </div>
    <div class="medals"><div class="medal" role="status" hidden><i></i><div><b></b><small></small></div><em></em></div></div>
    <div class="storm" role="status" hidden>${feedArt.gas}<p><b>STORM DAMAGE</b><span> · </span><em>MOVE TO SAFE ZONE</em></p></div>
    <div class="line-banner" role="status" hidden><i aria-hidden="true"></i><b></b><em aria-hidden="true"></em><span></span></div>
    <div class="final-kill" hidden><div><b>FINAL KILL</b><strong></strong><span></span><i></i></div></div>
    <div class="readouts">
      <div class="ring-strip" hidden><b></b><b></b><b></b><span></span></div>
      <div class="net" hidden><span class="net-chips" hidden><em hidden>JITTER</em><em hidden></em></span><span class="net-fps" hidden></span><span class="net-link" hidden><i aria-hidden="true"><b></b><b></b><b></b><b></b></i><span></span></span></div><div class="feed"></div>
    </div>
    <div class="redeploy" hidden><b></b><span></span></div>
    <div class="staging" role="status" hidden><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 2 28 9V23L16 30 4 23V9Z"/><path d="M16 8V13M16 19V24M8 16H13M19 16H24"/><circle cx="16" cy="16" r="1.6" fill="currentColor"/></svg><b><i class="aside">PRE-GAME </i>WARMUP</b><span><i class="aside"> · </i><i></i></span><em><i class="aside"> · </i><i></i></em><u><i></i></u></div>
    <div class="radio" hidden><b>RADIO</b><span></span></div>
    <div class="talk"><div role="log"></div><p></p><form hidden><b></b><input aria-label="Message" maxlength="120" autocomplete="off" enterkeyhint="send"></form>${quickCalls}</div><div class="fallen"><div class="death" hidden><small><b>KILLCAM</b><span>Eliminated by</span></small><h2></h2><em></em><div hidden><i></i><strong></strong><b></b><span></span><u></u></div><p><span></span> · ${key("quick")} Change loadout</p><button type="button" class="skip"><kbd></kbd><span>SKIP</span></button></div>
    <div class="watch-bar" role="group" aria-label="Spectator director" hidden>
      <header><b>SPECTATING</b><em></em><button type="button" class="watch-mode" title="Switch camera" aria-keyshortcuts="V"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 10 7-4v12l-7-4z"/></svg><span></span></button></header>
      <div class="watch-who"><strong aria-live="polite"></strong><b></b><span></span></div>
      <div class="watch-hp"><i><u></u></i><b></b></div>
      <div class="watch-kit"><strong></strong><b></b><span></span><em></em><i hidden><svg aria-hidden="true" viewBox="0 0 16 20" fill="currentColor"><path d="M7 0c1 6-5 7-3 11L1 9c-3 8 4 11 7 11 8 0 10-9 5-14 0 3-1 4-2 4 2-5-1-8-4-10Z"/></svg><u></u></i></div>
      <nav class="watch-hint" aria-label="Spectator controls">
        <button type="button" data-watch="-1" aria-label="Previous player" aria-keyshortcuts="ArrowLeft [" title="Previous player · RMB / ["><kbd></kbd>‹ Prev</button>
        <button type="button" class="watch-cam" aria-label="Switch camera" aria-keyshortcuts="V"><kbd></kbd><span>Switch </span>Cam</button>
        <button type="button" data-watch="1" aria-label="Next player" aria-keyshortcuts="ArrowRight ]" title="Next player · LMB / ]"><kbd></kbd>Next ›</button>
      </nav>
    </div></div>
    <div class="corner"><button type="button" data-tool="chat" aria-label="Chat">${icon("chat")}</button><button type="button" data-tool="pause" aria-label="Pause">${icon("pause")}</button></div><div class="results"><section><header>${logo("")}<div><h2></h2><p></p><small class="earned"></small></div></header><div class="tally" hidden><div><small>K / D</small><b></b><i></i></div><div><small>Headshots</small><b></b></div><div><small>Best streak</small><b></b></div><div><small>Medals</small><b></b></div><ul></ul></div><div class="row head"><span>Operator</span><span>K</span><span>D</span><span>A</span><span>Score</span><span>Ping</span></div><footer><button type="button" data-end="leave">${key("back")}<span></span></button><div class="pad-legend" aria-hidden="true"><span>${key("dpad")} Move</span><span>${key("select")} Select</span><span>${key("back")} Back</span></div>${nextCard}${nextBar()}<button type="button" data-end="again" class="go">${key("select")}<span>Play Next Match</span></button></footer></section></div>`;
  const get=s=>el.querySelector(s), calm=()=>view?.still||matchMedia("(prefers-reduced-motion: reduce)").matches;
  function pool(parent,cls,count,html="") {
    return Array.from({length:count},()=>{
      const n=document.createElement("div"); n.className=cls; n.innerHTML=html; parent.append(n); visible(n,false); return n;
    });
  }
  const supply=get(".supply-use"), banner=get(".supply-toast"), fieldHint=get(".supply-field");
  supply.onclick=()=>root.dispatchEvent(new Event("opensupply"));
  function announce(title,detail,seconds) {
    text(banner.querySelector("span"),title);
    text(banner.querySelector("small"),detail);
    flash(banner,seconds);
  }
  const boarding=get(".board"),dash=get(".telemetry"),[model,alert,crew]=dash.firstElementChild.children;
  const pace=get(".speed b"),height=get(".height"),[power,armor]=dash.querySelectorAll(".rail"),help=dash.lastElementChild;
  let vehicleHelp;
  function vehicle(v) {
    const a=v.ride, near=v.near, touch=kind==="touch";
    visible(boarding,near && v.chute==null && !v.end); visible(dash,a && !v.end); mark(el,"driving",a && !v.seat);
    if (near) text(boarding.lastElementChild,near.seats[0]!=null?"RIDE AS PASSENGER":(near.air?"PILOT ":near.style==="bike"?"RIDE ":"DRIVE ")+titleOf(near));
    if (!a) return;
    const q=rideReadout(a,v.above,v.climb), [caption,track,state]=power.children, fill=track.firstElementChild;
    tint(dash,q.hull<=.25?coral:q.hull<.45?amber:teal);
    mark(dash,"air",a.air); mark(dash,"critical",q.hull<=.25);
    text(model,q.name); text(pace,q.kmh);
    visible(alert,q.alert); text(alert,q.alert);
    visible(height,a.air); if (a.air) text(height.firstElementChild,q.altitude);
    text(caption,q.label); text(state,q.state); mark(power,"hot",q.hot);
    transform(fill,`translateX(${(q.from*100).toFixed(1)}%) scaleX(${(q.to-q.from).toFixed(3)})`);
    text(armor.firstElementChild,"HULL"); bar(armor.children[1].firstElementChild,q.hull); text(armor.lastElementChild,q.hp);
    a.seats.forEach((id,i)=>{visible(crew.children[i],i<(a.capacity??4));mark(crew.children[i],"taken",id!=null);mark(crew.children[i],"mine",i===v.seat);});
    const role=(v.seat?"passenger":a.air?"pilot":"driver")+(q.bail?"+":"");
    if (vehicleHelp===role) return;
    vehicleHelp=role;
    // The touch buttons carry these names themselves.
    const hints=touch?{}:{interact:q.bail?"Bail out":"Exit",seat:"Seat",...(v.seat?{swap:"Swap"}:a.air?{ascend:"Up",descend:"Down"}:{turbo:"Boost",drift:"Drift"})};
    help.innerHTML=Object.entries(hints).map(([action,title])=>`<u>${key(action)} ${title}</u>`).join(" ");
    for (const n of help.querySelectorAll("kbd")) paintBadge(n,label(n.dataset.key));
  }
  const live=get(".live"),scope=get(".scope"),wound=get(".wound"),sweep=get(".sweep"),draw=radar(get("canvas")),watch=radarWatch(),net=get(".net");
  const roster=get(".squad"), members=pool(roster,"mate",3,"<div><b></b><span></span></div><i><u></u></i><em></em>");
  function squadStatus(list) {
    visible(roster,list?.length);
    if(!roster._on) return;
    for(let i=0;i<members.length;i++) {
      const n=members[i],p=list[i]; visible(n,p);
      if(!p) continue;
      const cells=n.children, row=cells[0], track=cells[1], tag=cells[2], fraction=p.hp/(p.maxHp||100);
      text(row.firstElementChild,p.name); text(row.lastElementChild,p.dist);
      bar(track.firstElementChild,fraction);
      tint(track,fraction<=.3?"#ff5968":fraction<=.6?"#ffc253":"#52edaa");
      const status=p.alive?p.ride?"IN VEHICLE":"":p.returning||p.redeploy?"REDEPLOYING":"ELIMINATED";
      if(n._status!==status || n._seconds!==p.redeploy) {
        n._status=status; n._seconds=p.redeploy;
        visible(tag,status); text(tag,p.redeploy?status+" "+p.redeploy+"s":status);
        tint(tag,p.alive?teal:p.returning||p.redeploy?amber:"#ff8290");
      }
    }
  }
  const [points,race,mode,zone]=get(".match").children,marker=get(".marker"),[left,timer,right]=points.children,[zoneName,zoneLeft,zoneBar]=zone.children;
  const pose=get(".pose"), ward=get(".ward"), dockArea=get(".arsenal"), ammo=get(".ammo");
  let goalShown=null, modeShown=null, warded=0;
  const buff=get(".buff"),hp=get(".hp b"),vitals=get(".vitals"),life=get(".life"),[ghost,health]=life.children, [mag,reserve]=get(".ammo").children,rounds=get(".rounds");
  const belt=get(".belt").children,secondary=get(".reserve div"),primary=get(".equipped div"),weapon=get(".equipped>span");
  const flinch=get(".flinch"),aim=get(".aim"),safe=get(".safe"),hit=get(".hit"),halo=hit.lastElementChild,badge=get(".badge"),[climb,reload,notice]=get(".prompt").children;
  const earned=get(".earned"), chain=createKillChain(), multi=get(".multi"), final=get(".final-kill"), chute=get(".chute");
  const pins=[], pinLayer=get(".pings");
  // The line. What the pill last showed is remembered, so an unchanged frame builds no text and writes nothing.
  const [chips,fpsText,line]=net.children, [jitterChip,lossChip]=chips.children, [bars,msText]=line.children;
  let shownFps=null, shownMs=null, shownLoss=null, shownBars=null, shownTone=null;
  function connection(v) {
    const t=v.online?v.telemetry:null, quality=t?.quality, jitter=t?.jitterMs>20, loss=t?.packetLossPct>2?Math.round(t.packetLossPct):0;
    // With the overlay off, only a bad line brings the pill up.
    visible(net,v.lost || v.fps!=null || v.ping!=null || !!t && (quality==="poor" || t.packetLossPct>2 || t.jitterMs>20));
    if (!net._on) return;
    const fps=v.fps!=null?Math.round(v.fps):null;
    visible(fpsText,fps!=null);
    if (fps!=null && fps!==shownFps) { shownFps=fps; fpsText.textContent=fps+" FPS"; }
    visible(line,v.lost || v.online || v.ping!=null);
    // While the line is down these are the last values it gave. No round trip yet reads as a dash.
    const ping=v.ping??v.rtt??t?.rttMs, ms=ping==null || v.lost && !ping?-1:Math.round(ping);
    if (ms!==shownMs) { shownMs=ms; msText.textContent=ms<0?"— ms":ms+" ms"; }
    const level=LEVELS[quality], tone=v.lost||quality==="poor"?"poor":quality==="fair"?"fair":quality?"good":"";
    visible(bars,level!=null);
    if (level!==shownBars) { shownBars=level; net.setAttribute("data-bars",level??""); }
    if (tone!==shownTone) { shownTone=tone; net.setAttribute("data-tone",tone); }
    visible(chips,jitter||loss); visible(jitterChip,jitter); visible(lossChip,loss);
    if (loss && loss!==shownLoss) { shownLoss=loss; lossChip.textContent="LOSS "+loss+"%"; }
  }
  // One slot under the score and the medals: down for as long as the line is, then a short word that it is back.
  const lineBanner=get(".line-banner"), [,lineTitle,lineDot,lineDetail]=lineBanner.children;
  let wasLost=false, shownTry=null;
  function interrupted(v,dt,showing) {
    if (winner!=null || v.finish) { wasLost=false; lineBanner._life=0; visible(lineBanner,false); return; }
    mark(lineBanner,"still",v.still);
    if (v.lost) {
      if (!wasLost) { wasLost=true; shownTry=null; lineBanner._life=0; fade(lineBanner,1); mark(lineBanner,"restored",false); text(lineTitle,"CONNECTION INTERRUPTED"); text(lineDot," · "); }
      const attempt=v.reconnect?.attempt||0, most=v.reconnect?.maxAttempts||0, key=attempt*1000+most;
      if (key!==shownTry) { shownTry=key; text(lineDetail,attempt&&most?"Reconnecting "+attempt+"/"+most+"…":"Reconnecting…"); }
    } else if (wasLost) {
      wasLost=false; lineBanner._life=RESTORED; fade(lineBanner,1); mark(lineBanner,"restored",true); text(lineTitle,"CONNECTION RESTORED"); text(lineDot,""); text(lineDetail,"");
    } else if (lineBanner._life>0) {
      lineBanner._life-=dt;
      if (lineBanner._life>0) fade(lineBanner,Math.round(Math.min(1,lineBanner._life*5)*50)/50);
    }
    visible(lineBanner,!showing && (wasLost || lineBanner._life>0));
  }
  function forgetLine() { wasLost=false; lineBanner._life=0; visible(lineBanner,false); }
  // Everything solid on the screen, as [left, top, right, bottom], and how far a chip may go from the
  // crosshair before it meets any of it. Measured when a ping goes up and when something opened, closed, moved or
  // changed its size. The observers below tell, so a steady fight never asks the page for its layout.
  // A radio line lasts a few seconds: a marker under it becomes a chip, but it takes no space from the chips.
  const SOLID=".sweep,.mate,.match,.ring-strip,.net,.frag,.vitals,.arsenal,.talk,.corner button,.medal,.multi,.storm,.line-banner,.telemetry,.chute,.staging,.coach,.supply-toast,.bz-buy,.fallen,.redeploy";
  const solids=new Float32Array(64*4), clearance=new Float32Array(BEARINGS);
  let solid=0, panelled=0, nearest=NEAREST[0], stale=true, settling=0, watched=false;
  // A line of text may breathe by GIVE pixels within the margin kept around every panel. Badges spring open, so
  // whatever moved is measured once more when they have landed.
  const GIVE=2, LANDED=.35, MOVES={attributes:true,attributeOldValue:true,attributeFilter:["class","hidden","data-ride","data-ranked","data-device","data-live","data-row"]};
  const shifts=globalThis.MutationObserver && new MutationObserver(shifted);
  function shifted(list) {
    for (let i=0;i<list.length && !stale;i++) {
      const m=list[i];
      // Writing a flag that already stood is no change.
      if (m.type==="childList") unwatch();
      else if (m.oldValue!==m.target.getAttribute(m.attributeName)) stale=true;
    }
  }
  const solidLists=()=>[el.querySelectorAll(SOLID),root.querySelectorAll(".bz-touch button,.hudtop button,.hudtop a"),[ticker]];
  function unwatch() { stale=true; settling=0; if (watched) { watched=false; shifts?.disconnect(); sizes.disconnect(); } }
  function watchSolids() {
    watched=true;
    const held=new Set([root,el]);
    for (const list of solidLists()) for (const n of list) {
      sizes.observe(n);
      for (let up=n;up && !held.has(up);up=up.parentElement) held.add(up);
    }
    for (const n of held) shifts?.observe(n,n===root?{...MOVES,childList:true}:MOVES);
  }
  function measure() {
    const home=el.getBoundingClientRect();
    stale=false; solid=panelled=0;
    for (const list of solidLists()) for (const n of list) {
      const b=n.getBoundingClientRect(), i=solid*4;
      if (!b.width || !b.height || i>=solids.length) continue;
      solids[i]=b.left-home.left; solids[i+1]=b.top-home.top; solids[i+2]=b.right-home.left; solids[i+3]=b.bottom-home.top;
      solid++; if (n!==ticker) panelled=solid;
    }
    for (let k=0, open=0;k<NEAREST.length && open<BEARINGS/3;k++) {
      nearest=NEAREST[k]; open=0;
      for (let a=0;a<BEARINGS;a++) {
        const turn=a/BEARINGS*Math.PI*2, x=Math.cos(turn), y=Math.sin(turn);
        // Out to the margin of the screen, then back to the first thing in the way.
        let far=Math.min((cx-CHIP_WIDE-8)/Math.max(1e-4,Math.abs(x)),(cy-(y<0?CHIP_UP:CHIP_DOWN)-8)/Math.max(1e-4,Math.abs(y)));
        for (let i=0;i<panelled*4;i+=4) {
          const l=solids[i]-cx-CHIP_WIDE-6, t=solids[i+1]-cy-CHIP_DOWN-6, r=solids[i+2]-cx+CHIP_WIDE+6, b=solids[i+3]-cy+CHIP_UP+6;
          const x0=x?l/x:l<0&&r>0?-Infinity:Infinity, x1=x?r/x:Infinity, y0=y?t/y:t<0&&b>0?-Infinity:Infinity, y1=y?b/y:Infinity;
          const enter=Math.max(Math.min(x0,x1),Math.min(y0,y1)), leave=Math.min(Math.max(x0,x1),Math.max(y0,y1));
          // What ends before the nearest place a chip may stand is not in its way.
          if (enter<leave && leave>nearest && enter<far) far=enter;
        }
        clearance[a]=far<nearest?0:far; if (clearance[a]) open++;
      }
    }
    // Ease the steps, so a chip glides around a panel while the view turns instead of jumping past it.
    for (let a=0;a<BEARINGS*2;a++) ease(a%BEARINGS,(a+BEARINGS-1)%BEARINGS);
    for (let a=BEARINGS*2;a--;) ease(a%BEARINGS,(a+1)%BEARINGS);
  }
  function ease(k,q) { if (clearance[q] && clearance[k]>clearance[q]+18) clearance[k]=clearance[q]+18; }
  /** The room in the two measured bearings around a direction, or 0 where a panel is too close to the crosshair. */
  function roomAt(turn) {
    const at=((turn/(Math.PI*2))%1+1)%1*BEARINGS, k=Math.floor(at)%BEARINGS;
    return Math.min(clearance[k],clearance[(k+1)%BEARINGS]);
  }
  /** Would the full marker at this spot lie on a panel? A little slack stops it flickering along an edge. */
  function covers(x,y,slack) {
    for (let i=0;i<solid*4;i+=4)
      if (x+PIN_WIDE+slack>solids[i] && x-PIN_WIDE-slack<solids[i+2] && y+slack>solids[i+1] && y-PIN_HIGH-slack<solids[i+3]) return true;
    return x<PIN_WIDE || x>2*cx-PIN_WIDE || y<PIN_HIGH || y>2*cy-4;
  }
  function taken(index,x,y) {
    for (let i=0;i<index;i++) {
      const n=pins[i];
      if (n._on && n._cedge && Math.abs(n._x-x)<2*CHIP_WIDE && Math.abs(n._y-y)<CHIP_UP+CHIP_DOWN) return true;
    }
    return false;
  }
  function waypoints(pings) {
    const count=pings?.length??0;
    if (!count) { unwatch(); if (!pins.length) return; }
    else if (cx) {
      if (!watched) watchSolids();
      // What this very frame opened or closed counts at once.
      const list=shifts?.takeRecords(); if (list?.length) shifted(list);
      if (!watched) watchSolids();
      if (stale) { measure(); settling=LANDED; }
    }
    mark(pinLayer,"still",view.still);
    for (let i=0;i<Math.max(count,pins.length);i++) {
      const n=pins[i]??=pool(pinLayer,"ping",1,pingArt)[0], p=pings?.[i];
      visible(n,p);
      if (!p) continue;
      const s=p.screen, plate=n.firstElementChild, dot=n.lastElementChild;
      if (n._kind!==p.kind) {
        n._kind=p.kind; tint(n,pingKinds[p.kind][1]); text(plate.firstElementChild,pingKinds[p.kind][0]);
        for (const kind in pingKinds) mark(n,kind,kind===p.kind);
      }
      if (n._far!==p.distance) { n._far=p.distance; text(plate.lastElementChild,p.distance+" M"); }
      let x=s.x, y=s.y, edge=!!s.edge, angle=s.angle||0, near=1;
      if (cx) {
        // A spot behind a panel or a thumb button is treated like one off the screen: a chip beside it points there.
        if (!edge && covers(x,y,n._cedge?10:0)) { edge=true; angle=Math.atan2(y-cy,x-cx); }
        const dx=x-cx, dy=y-cy;
        if (edge) {
          const most=Math.max(nearest,Math.sqrt(dx*dx+dy*dy));
          // Straight ahead if there is room. Otherwise, or beside another chip, the nearest bearing that has it:
          // the pointer still shows the true way.
          x=Math.round(cx+Math.cos(angle)*nearest); y=Math.round(cy+Math.sin(angle)*nearest);
          let placed=false;
          search: for (let k=0;k<BEARINGS;k++) {
            const turn=angle+(k+1>>1)*(k%2?1:-1)*Math.PI*2/BEARINGS, room=roomAt(turn), first=Math.min(most,room);
            // Where it belongs, a step further in, or a step further out.
            for (let step=0;step<3;step++) {
              const far=step===1?first-CHIP_STEP:step?first+CHIP_STEP:first;
              if (far<nearest || far>room) continue;
              const px=Math.round(cx+Math.cos(turn)*far), py=Math.round(cy+Math.sin(turn)*far);
              const free=!taken(i,px,py);
              // Out of space, the first open bearing is shared: two chips may touch, a chip and a button never.
              if (free || !placed) { x=px; y=py; placed=true; }
              if (free) break search;
            }
          }
        } else {
          const up=Math.max(0,-dy,dy-PIN_HIGH), off=Math.sqrt(dx*dx+up*up);
          near=FAINT+(1-FAINT)*Math.min(1,Math.max(0,(off-AIMED)/(CLEAR-AIMED)));
        }
      }
      if (n._cedge!==edge) { mark(n,"edge",edge); n._x=undefined; }
      fade(n,Math.round(p.alpha*near*50)/50); mark(n,"faint",near<.5);
      x=Math.round(x); y=Math.round(y);
      if (n._x!==x || n._y!==y) { n._x=x; n._y=y; transform(n,`translate3d(${x}px,${y}px,0) translate(-50%,${edge?"-17px":"-100%"})`); }
      if (edge) { const turn=Math.round(angle*100)/100; if (dot._turn!==turn) { dot._turn=turn; transform(dot.lastElementChild,"rotate("+turn+"rad)"); } }
    }
  }
  // The storm's own edge: amber and emerald, never the red of a bullet. feed.js gives the metres to safety,
  // and the ring only exists in a battle, so the other modes never see it.
  const gasEdge=get(".gas-edge"), storm=get(".storm");
  let gas=0;
  function choke(v,r,dt) {
    const deep=live._on && r && !(r.warmup>0) && v.outside>0 ? .6+.4*Math.min(1,v.outside/60) : 0;
    if (!live._on || !r) gas=0;
    else gas=gas<deep?Math.min(deep,gas+dt*(gas?1.2:60)):Math.max(deep,gas-dt*3);
    visible(gasEdge,gas>0); visible(storm,gas>0);
    if (!gasEdge._on) return;
    fade(gasEdge,Math.round(gas*50)/50); mark(gasEdge,"still",v.still);
  }
  function multiKill(tier) {
    if (!tier) return;
    const [sweep,head,title]=multi.children;
    text(title,tier.title); text(multi.lastElementChild,"+"+tier.xp+" XP");
    if (multi._tier!==tier.count) multi.dataset.tier=multi._tier=tier.count;
    flash(multi,2.05);
    on.cue?.("chain"+tier.count);
    if (!calm()) {
      for (const a of multi.getAnimations({subtree:true})) a.cancel();
      multi.animate([{opacity:.3,scale:.85},{opacity:1,scale:1.05,offset:.55},{scale:1}],{duration:220});
      // The skull is stamped, the title lands on it and the slashes fly out. None of it moves the layout.
      head.animate([{scale:1.8,rotate:"-16deg",filter:"brightness(3)"},{scale:.92,rotate:"2deg",offset:.5},{scale:1,rotate:"0deg",filter:"none"}],{duration:340,easing:"ease-out"});
      title.animate([{scale:1.5,opacity:0},{scale:.97,opacity:1,offset:.55},{scale:1}],{duration:300,easing:"ease-out"});
      for (const [side,from] of [["::before","3.5em 0"],["::after","-3.5em 0"]]) multi.animate([{translate:from,opacity:0},{translate:"0 0",opacity:1}],{duration:420,easing:"cubic-bezier(.1,.8,.2,1)",pseudoElement:side});
      sweep.animate([{transform:"translateX(-100%)"},{transform:"translateX(100%)"}],{duration:680});
    }
  }
  function finish(f) {
    visible(final,f);
    if (!f) return;
    tint(final,f.victory?teal:coral);
    const [,result,line,progress]=final.firstElementChild.children;
    text(result,f.victory?"VICTORY":"DEFEAT");
    text(line,f.shooter.name+"  /  "+(WEAPONS[f.weapon]?.name??f.weapon)+"  /  "+f.victim);
    bar(progress,1-f.progress);
  }
  // Set by the last hit taken, for the death recap.
  let fatalZone,wasDead=false,celebrated=false,timeout;
  const status=get(".ring-strip"), waiting=get(".redeploy"), announced=new Set();
  const staging=get(".staging"), [,,stageLine,stageCount,stageFuse]=staging.children, rim=get(".rim"), rush=get(".rush"), ticker=get(".radio");
  const launch=stageLine.lastElementChild, crowd=stageCount.lastElementChild, fuse=stageFuse.firstElementChild;
  const [,badgeBox,reading,chuteHelp,depth,guard]=chute.children, [badgeLead,badgeName,badgeLeft]=badgeBox.children;
  const chuteHeight=reading.firstElementChild, chuteAction=chuteHelp.lastElementChild, depthFill=depth.firstElementChild, guardFill=guard.firstElementChild;
  // What the warmup pill and the altimeter last showed. A frame that changes none of it builds no text and writes nothing.
  let counted=0, longest=0, launchShown=null, aliveShown=null, seatsShown=null, squadsShown=null;
  let altitude=null, heightShown=null, badgeShown=null, guardShown=null, actionShown=null, rateShown=null, divingShown=null;
  let lastHeight=null, quick=0, sink=0, due=0, strongest=0, air=0;
  /** Practice before the drop: the pill, its fuse, and a chime for each of the last three seconds. */
  function stage(r,showing) {
    const left=r?.warmup>0?r.warmup:0;
    visible(staging,left && !showing);
    if (!left) {
      if (counted) { counted=longest=0; on.cue?.("deploy"); }
      return;
    }
    // A squad on its own waits: the room holds the clock, so nothing counts down.
    const n=Math.ceil(left-.02), alone=r.squads<2, second=alone?0:Math.max(1,n);
    if (launchShown!==second) { launchShown=second; text(launch,alone?"WAITING FOR ANOTHER SQUAD":"DEPLOYING IN "+second+"s"); }
    const seats=Math.max(r.alive,r.capacity||0);
    if (aliveShown!==r.alive || seatsShown!==seats) { aliveShown=r.alive; seatsShown=seats; text(crowd,r.alive+"/"+seats+" COMBATANTS"); }
    if (squadsShown!==r.squads) { squadsShown=r.squads; stageCount.setAttribute("data-squads",r.squads+(r.squads===1?" SQUAD":" SQUADS")); }
    longest=alone?left:Math.max(longest,left); gauge(fuse,left/longest);
    mark(staging,"waiting",alone); mark(staging,"soon",!alone && n<=3); mark(staging,"still",view.still);
    if (!alone && counted && n<counted && n<=3 && n>0) on.cue?.("tick");
    counted=Math.max(1,n);
  }
  /** How fast it sinks, read off the altimeter. The height comes in whole metres, so two easings take out the steps. */
  function sinking(height,start,dt) {
    const fell=lastHeight===null?0:lastHeight-height;
    if (lastHeight===null || fell<-1 || fell>8) { quick=sink=start; due=0; lastHeight=height; }   // a fresh drop
    else if (dt>0) {
      lastHeight=height;
      quick+=(Math.max(0,fell)/dt-quick)*(1-Math.exp(-dt/.25)); sink+=(quick-sink)*(1-Math.exp(-dt/.2));
    }
  }
  /** The drop: how the shield holds, how high and how fast it still is, and what the next press does. */
  function descend(v,r,dt) {
    const falling=!!r && altitude!=null, shield=r?.dropShield>0?r.dropShield:0;
    visible(chute,falling || v.chute!=null);
    fade(rim,shield?Math.round(Math.min(1,shield*1.6)*50)/50:0);
    if (!chute._on) { lastHeight=null; strongest=0; return; }
    const diving=falling && !!r.dive, shielded=falling && shield>0, height=falling?altitude:v.chute;
    mark(chute,"shielded",shielded); mark(chute,"dive",diving); mark(chute,"still",v.still);
    const badge=shielded?2:diving?1:0, seconds=shielded?Math.ceil(shield):0;
    if (badgeShown!==badge) {
      badgeShown=badge;
      text(badgeLead,badge===2?"AIR DEPLOY · ":""); text(badgeName,badge===2?"DROP SHIELD":badge?"FAST DIVE":"GRAV-CHUTE OPEN");
    }
    if (guardShown!==seconds) { guardShown=seconds; text(badgeLeft,seconds?" "+seconds+"s":""); }
    strongest=shielded?Math.max(strongest,shield):0;
    visible(guard,shielded); if (shielded) gauge(guardFill,shield/strongest);
    if (heightShown!==height) { heightShown=height; text(chuteHeight,height); gauge(depthFill,height/CEILING); }
    sinking(height,diving?SKY.dive:falling?SKY.fall:CHUTE.fall,dt);
    if ((due-=dt)<=0 || divingShown!==diving) {
      due=READING;
      const rate=Math.round(Math.min(40,sink));
      if (rateShown!==rate || divingShown!==diving) { rateShown=rate; divingShown=diving; reading.setAttribute("data-rate",(diving?"DIVING":"GLIDING")+" · "+rate+" M/S"); }
    }
    // Close to the ground the chute opens by itself and stays open.
    visible(chuteHelp,!falling || altitude>(r.dive?12:17));
    // Every device's own key stands beside it. The words name the chute; the line for a screen reader says what follows.
    const action=!falling?0:diving?2:1;
    if (actionShown!==action) { actionShown=action; chuteAction.setAttribute("data-act",action===2?"DEPLOY CHUTE":"CUT CHUTE"); text(chuteAction.firstElementChild,action===2?"OPEN CHUTE":action?"FAST DIVE":"CUT CHUTE"); }
  }
  /** Air tearing at the edge of the picture: it builds through a dive and lets go under the canopy or on the ground. */
  function gust(v,r,dt) {
    const target=v.alive && r?.dive && altitude!=null?1:0;
    if (!v.alive) air=0;
    else if (air<target) air=Math.min(target,air+dt*1.5);
    else if (air>target) air=Math.max(target,air-dt*2);
    visible(rush,air>0);
    if (!rush._on) return;
    // Settings or the system ask for less motion: a faint, steady rim is left.
    const calmer=v.still || (less??=matchMedia("(prefers-reduced-motion: reduce)")).matches;
    mark(rush,"still",calmer);
    fade(rush,Math.round(air*air*(3-2*air)*(calmer?.45:1)*50)/50);
  }
  let less;
  function hearRadio(dt,showing) {
    radio.update(dt);
    const line=radio.line;
    visible(ticker,line && !showing);
    if (!line) return;
    text(ticker.lastElementChild,line);
    if (ticker.cue!==radio.cue) ticker.className="radio "+(ticker.cue=radio.cue);
  }
  // One combat badge at a time, under the score bar.
  const medalBox=get(".medal"), [medalArt,medalWords,medalCount]=medalBox.children, [medalName,medalSub]=medalWords.children;
  const collected=new Map();
  let lastWreck=-Infinity;
  const badges=createMedalQueue(card=>{
    for (const a of medalBox.getAnimations?.({subtree:true})??[]) a.cancel();
    visible(medalBox,card);
    if (!card) return;
    const m=COMBAT_MEDALS[card.id];
    if (medalBox._medal!==card.id) { medalBox._medal=card.id; medalArt.innerHTML=emblem(card.id); medalBox.dataset.tier=medalTier(card.id); }
    variable(medalBox,"--tone",medalTone(card.id)); mark(medalBox,"prestige",m.prestige); mark(medalBox,"paid",m.xp);
    text(medalName,m.title); text(medalSub,medalDetail(card.id,card.count));
    visible(medalCount,card.count>1); text(medalCount,"×"+card.count);
    fade(medalBox,1);
    if (calm()) return;
    medalBox.animate([{opacity:0,scale:1.18,filter:"brightness(3)"},{opacity:1,scale:.96,filter:"brightness(1.4)",offset:.5},{scale:1,filter:"none"}],{duration:260,easing:"ease-out"});
    medalArt.animate([{scale:1.45,rotate:"-12deg"},{scale:.95,rotate:"1deg",offset:.6},{scale:1,rotate:"0deg"}],{duration:360,easing:"ease-out"});
    medalBox.animate([{backgroundPosition:"100% 0"},{backgroundPosition:"0 0"}],{duration:620,delay:160,fill:"backwards",pseudoElement:"::after"});
  });
  function earn(id) {
    // The wreck and the blast it sets off are one takedown.
    if (id==="vehicle") { if (clock-lastWreck<.25) return; lastWreck=clock; }
    collected.set(id,(collected.get(id)??0)+1);
    badges.push(id);
  }
  // The sibling layer stays alive when the HUD is hidden for the lobby.
  const layer=mount(root,"honours");
  layer.setAttribute("role","status");
  let held=false;
  function holdBanners(value) {
    if (held===value) return;
    held=value;
    if (!banners.current) return;
    if (held) { clearTimeout(timeout); layer.hidden=true; }
    else showBanner(banners.current);
  }
  /** Over the results the banner has a place of its own: in their header, where the logo is, and never on a number. */
  const masthead=get(".results header");
  function dock(on) {
    const place=on?masthead:root;
    if (layer.parentElement===place) return;
    place.append(layer);
    if (banners.current && !held) showBanner(banners.current);
  }
  function showBanner(card) {
    clearTimeout(timeout);
    layer.hidden=!card||held;
    if (!card) { layer.replaceChildren(); return; }
    if (held) return;
    const {title,detail,cue}=card;
    const length=cue==="medal"?1480:2380;
    layer.classList.toggle("calm",!!calm());
    layer.style.setProperty("--duration",length+"ms");
    layer.innerHTML='<div class="ribbon">'+crest+'<div><b></b><span></span></div></div>';
    text(layer.querySelector("b"),title);
    text(layer.querySelector("span"),detail);
    if (!card.heard) on.cue?.(cue);
    card.heard=true;
    timeout=setTimeout(banners.next,length);
  }
  const banners=createBannerQueue(showBanner);
  function unlock(id) {
    const name=rewardName(id);
    if (!name || announced.has(id)) return;
    announced.add(id);
    text(earned,"Unlocked · "+name);
    banners.push({title:"ACHIEVEMENT UNLOCKED",detail:name+" camo · +"+ACHIEVEMENT_XP+" XP",cue:"unlock"});
  }
  /** Everything that belongs to one moment of one match: a prompt, a popup or a pin. Nothing of it may reach the next one. */
  function wipe() {
    chain.reset(); fatalZone=undefined; death._cause={};
    counted=longest=strongest=air=0; altitude=lastHeight=null; fade(rim,0); visible(rush,false); radio.clear();
    badges.clear(); lastWreck=-Infinity; skipped=false; deadFor=0;
    for (const n of [...timed,death,boarding,dash,waiting,status,roster,marker,staging,ticker,watchBar,tally]) {
      visible(n,false); n._life=0;
      for (const a of n.getAnimations?.({subtree:true})??[]) a.cancel();
    }
    for (const n of arcs) n._from=null;
    for (const m of STATES) mark(hit,m,false);
    hit._held=0;
    text(banner.querySelector("span"),""); mark(el,"driving",false); mark(el,"watching",false);
    forgetLine(); forgetNext(); type(false);
    pinLayer.replaceChildren(); pins.length=gas=radarTime=0; unwatch(); watch.forget(); visible(gasEdge,false); visible(storm,false);
  }
  // Pausing hides the HUD, so the match's medal count only goes with the match.
  function round() { wipe(); collected.clear(); banners.clear(); announced.clear(); text(earned,""); }
  function clearBanners() { wipe(); collected.clear(); holdBanners(false); banners.clear(); }
  const death=get(".death"),board=get(".results"),table=get(".results section"),heading=get(".results h2"),summary=get(".results p"),keys=el.querySelectorAll("kbd[data-key]");
  const [,who,operator,details,respawn,skipButton]=death.children,[art,gunName,badgeZone,range,finishLabel]=details.children;
  const watchBar=get(".watch-bar"), [watchHead,watchWho,watchHp,watchKit,watchHint]=watchBar.children, [,watchIndex,watchMode]=watchHead.children;
  const [watchName,watchTeam,watchOperator]=watchWho.children, [watchTrack,watchHealth]=watchHp.children;
  const [watchGun,watchAmmo,watchRide,watchRecord,watchStreak]=watchKit.children, [watchPrev,watchView,watchNext]=watchHint.children;
  let director=null;
  function setDirector(next) {
    director=next;
    if (!next) { visible(watchBar,false); mark(el,"watching",false); }
  }
  const tally=get(".tally"), [kdCell,headCell,bestCell,medalCell,medalList]=tally.children;
  let skipped=false, deadFor=0, armed=false;
  const menuOpen=()=>!!el.querySelector(".match-tools section:not([hidden])");
  /** Folds the card away. The respawn line stays, where there is one. */
  function skip() {
    skipped=true; mark(death,"slim",true);
    if (view?.battle) visible(death,false);
  }
  skipButton.onclick=skip;
  // Standalone HUDs can still send the shortcuts. Live controls use the camera
  // directly, even if the chat input had focus at the time of the click.
  const step=dir=>director?director.select(dir):window.dispatchEvent(new KeyboardEvent("keydown",{code:dir<0?"BracketLeft":dir?"BracketRight":"KeyV"}));
  watchPrev.onclick=()=>step(-1); watchNext.onclick=()=>step(1);
  watchMode.onclick=watchView.onclick=()=>step(0);
  function spectatorKeys(e) {
    if (el.hidden || winner!=null || !form.hidden || menuOpen() || e.metaKey || e.ctrlKey || e.altKey || e.target?.matches?.("input,textarea,select")) return;
    // Let a focused control handle keyboard activation before gameplay maps
    // Enter to chat or Space to skip.
    if ((e.code==="Space" || e.code==="Enter" || e.code==="NumpadEnter") && e.target?.closest?.(".watch-bar button:focus-visible")) {
      e.stopImmediatePropagation(); return;
    }
    if (e.code==="Space" && death._on && !skipped) { e.preventDefault(); e.stopImmediatePropagation(); if(!e.repeat) skip(); }
    else if (watchBar._on && (e.code==="ArrowLeft" || e.code==="ArrowRight")) { e.preventDefault(); if(!e.repeat) step(e.code==="ArrowLeft"?-1:1); }
  }
  function prompts() {
    const pad=kind==="gamepad", touching=kind==="touch", say=text=>({kind:"key",text});
    const skipKey=skipButton.firstElementChild;
    visible(skipKey,!touching); paintBadge(skipKey,pad?label("select"):say("Space"));
    for (const b of watchHint.children) visible(b.firstElementChild,!touching);
    paintBadge(watchPrev.firstElementChild,pad?label("bumper"):say("RMB"));
    paintBadge(watchNext.firstElementChild,pad?label("grenade"):say("LMB"));
    paintBadge(watchView.firstElementChild,pad?label("swap"):say("V"));
  }
  const modes={"1P":"1ST PERSON","3P":"3RD PERSON",Free:"FREE CAM"};
  const sides=[teal,coral,"#89c6ff","#ffc666","#c5adff","#b7e575"];
  function readout(key,node,value) {
    if (watchBar[key]!==value) { watchBar[key]=value; node.textContent=value; }
  }
  function watching(w,showing) {
    visible(watchBar,w && !showing);
    mark(el,"watching",watchBar._on);
    if (!watchBar._on) return;
    const p=director?.target, team=p?.team??0;
    readout("_name",watchName,w.name); text(watchOperator,w.operator);
    readout("_mode",watchMode.lastElementChild,modes[w.mode]??w.mode);
    if (p && (watchBar._index!==director.index || watchBar._count!==director.count)) {
      watchBar._index=director.index; watchBar._count=director.count;
      readout("_idx",watchIndex,director.index+" / "+director.count);
    }
    visible(watchIndex,p); visible(watchTeam,p);
    text(watchTeam,!director?.teams?"SOLO":view.battle?"SQUAD "+team:team?"BRAVO":"ALPHA");
    variable(watchBar,"--side",director?.teams?sides[team%sides.length]:teal);
    if (watchBar._hp!==w.hp || watchBar._max!==w.maxHp) {
      watchBar._hp=w.hp; watchBar._max=w.maxHp;
      const ratio=w.hp/w.maxHp;
      bar(watchTrack.firstElementChild,ratio); text(watchHealth,w.hp+" HP");
      tint(watchHp,ratio<=.3?"#ff385c":ratio<=.6?amber:"#3de69e");
    }
    // The directory protocol sends a magazine, but no reserve. The older
    // remote simulation only estimates bullets and must leave the badge off.
    const driving=p?.ride && p.seat===0;
    const ammo=driving || p?.knife?"":p?.remote && director.remoteAmmo?p.guns[p.gun].mag:w.ammo;
    visible(watchGun,!driving); readout("_gun",watchGun,p?.knife?"Thermal Katana":w.weapon);
    visible(watchAmmo,ammo!=="" && ammo!=null); text(watchAmmo,ammo);
    visible(watchRide,w.ride); text(watchRide,driving?titleOf(p.ride):w.ride);
    readout("_kd",watchRecord,w.record);
    visible(watchStreak,p?.streak>=2);
    if (watchStreak._on && watchStreak._value!==p.streak) {
      watchStreak._value=p.streak; text(watchStreak.lastElementChild,p.streak+" STREAK");
    }
  }
  const coach=get(".coach"), talk=get(".talk"), [log,voices,form,calls]=talk.children, field=form.lastElementChild, footer=get("footer");
  el.insertAdjacentHTML("beforeend",`<style>${selectorStyle}</style>`);
  const refreshChoices=styleSelectors(footer);
  let seats=0;
  const pickers=[...footer.querySelectorAll("[data-next]")];
  const swap=pickers[3], holder=document.createElement("div");
  holder.innerHTML=select("squadSize","Squad Size",Object.fromEntries(squads.map((name,i)=>[i+1,name])));
  const size=holder.querySelector("select"), refreshSize=styleSelectors(holder);
  function showTeamChoice(battle) {
    const next=battle?size:swap;
    if (next===pickers[3]) return;
    pickers[3].parentElement.replaceWith(next.parentElement);
    pickers[3]=next;
  }
  footer.onchange=()=>{
    const plan={};
    for (const el of pickers) plan[el.dataset.next]=el.dataset.next==="swap"?el.value==="swap":el.value;
    if (seats>playerCap(plan.map,plan.mode)) plan.mode="br";
    if (isBattle(plan.mode)) {
      plan.squadSize=Number(plan.squadSize)||defaultSquad(plan.mode);
      plan.swap=false;
    } else delete plan.squadSize;
    on.pick?.(plan);
  };
  // The next match. Everything shown is remembered, so a frame that changes nothing
  // builds no text, writes nothing and never paints the blueprint again.
  const go=footer.lastElementChild, goText=go.lastElementChild, card=get(".next-card"), [blueprint,nextInfo,nextSide,nextTime]=card.children;
  const [,nextMap,nextLine]=nextInfo.children, [nextMode,nextStatus]=nextLine.children, [nextRole,nextClock]=nextSide.children, nextFill=nextTime.firstElementChild;
  const shownPlan={mode:null,difficulty:null,swap:null,squadSize:null};
  let drawnMap=null, drawnWidth=0, shownNext, shownTurn=null, shownStep=-1;
  function drawNext(map) {
    drawnMap=map; drawnWidth=blueprint.clientWidth;
    drawMapBlueprint(blueprint,map); text(nextMap,mapNames[map]??map);
  }
  function nextMatchCard(plan) {
    // Shown first: the blueprint is painted at the size it has on the page.
    visible(card,plan && footer._on);
    if (!card._on) return;
    if (plan.map!==drawnMap) drawNext(plan.map);
    if (plan.mode===shownPlan.mode && plan.difficulty===shownPlan.difficulty && plan.swap===shownPlan.swap && plan.squadSize===shownPlan.squadSize) return;
    for (const k in shownPlan) shownPlan[k]=plan[k];
    text(nextMode,modeName(plan.mode)); text(nextStatus,planStatus(plan));
  }
  function countdown(v) {
    const {end}=v, next=end?.next, turn=end?.editable?v.online?"mine":"auto":end && v.online?"host":"";
    if (next!==shownNext || turn!==shownTurn) {
      shownNext=next; shownTurn=turn;
      visible(go,turn); go.disabled=turn==="host";
      text(goText,nextLabel(turn!=="host",next)); text(nextRole,planRole(turn==="mine",v.online));
      mark(nextRole,"mine",turn==="mine"); mark(card,"soon",next<=3);
      visible(nextClock,next!=null); visible(nextTime,next!=null);
      text(nextClock,next>0?"Starting in "+next+"s":"Starting now…");
    }
    if (next==null) return;
    const step=Math.round(Math.min(1,Math.max(0,end.progress??next/BREAK_SECONDS))*1000);
    if (step!==shownStep) { shownStep=step; nextFill.style.transform="scaleX("+step/1000+")"; }
  }
  function forgetNext() {
    drawnMap=shownTurn=null; shownNext=undefined; shownStep=-1; drawnWidth=0;
    for (const k in shownPlan) shownPlan[k]=null;
    blueprint.width=blueprint.height=0; nextFill.style.transform="";
    visible(card,false);
  }
  // The chat channel, and the channel the player last chose by hand.
  let squad=false, chosen=null;
  footer.onclick=e=>{ const b=e.target.closest("button"); if(b) on[b.dataset.end]?.(); };
  // Touch players tap a ready ability, the score for the table, and two corner buttons.
  const tools=get(".corner");
  // The chat button opens the drawer and puts it away. It opens on the team, so that
  // a tapped call reaches the squad and not the enemy, until the player picks a channel.
  tools.onpointerdown=e=>{ if(e.target.closest('[data-tool="chat"]')) e.preventDefault(); };
  tools.onclick=e=>{ const b=e.target.closest("button"); if(b) b.dataset.tool==="chat"?type(form.hidden,chosen??true):on.pause?.(); };
  el.addEventListener("pointerdown",e=>{
    if(kind!=="touch") return;
    if(e.target.closest(".death p")) { e.preventDefault(); on.quick?.(); return; }
    const b=e.target.closest("[data-streak]");
    if(b) { e.preventDefault(); on.streak?.(+b.dataset.streak); } else if(e.target.closest(".match")||tab&&winner==null) { e.preventDefault(); tab=!tab; }
  });
  function said({name,text:words,side,team}) {
    if (team && words.startsWith("BZ1/")) return; // Rendered by the tactical ping layer.
    if (view?.battle?.fieldLeft && words==="Equipped on next spawn") words="Loadout ready";
    const line=document.createElement("div"), who=document.createElement("b");
    who.textContent=(team?"Team · ":"")+name; who.style.color=side; line.append(who," "+words); log.append(line);
    while(log.childElementCount>6) log.firstChild.remove();
  }
  function channel(value) { squad=value&&!view?.ffa; form.firstElementChild.textContent=squad?"Team":"All"; field.placeholder=view?.ffa?"Message":kind==="touch"?"Message · Tap channel to switch":"Message · Tab All / Team · ↑↓ calls"; }
  const flip=()=>{ channel(!squad); chosen=squad; };
  // The call the arrows stand on, or none; and whether B has been let go of since the drawer opened.
  let picked=-1, backReady=false;
  function pickCall(i) {
    picked=i;
    for (let n=0;n<calls.children.length;n++) {
      const b=calls.children[n];
      b.classList.toggle("picked",n===i);
      if (n===i) b.setAttribute("aria-current","true"); else b.removeAttribute("aria-current");
    }
  }
  function type(open, team = squad) {
    if(form.hidden!==open) return;
    form.hidden=calls.hidden=!open; mark(talk,"open",open); field.value=""; pickCall(-1); backReady=false; on.typing?.(open);
    if(open) { channel(team); field.focus({preventScroll:true}); } else if(talk.contains(document.activeElement)) document.activeElement.blur();
  }
  /** The drawer closes first: nothing that sending does can leave it open. */
  function send(words) { type(false); if(words) on.say?.(words,squad); }
  form.firstElementChild.onpointerdown=e=>{e.preventDefault();flip();};
  field.addEventListener("keydown",e=>{
    e.stopPropagation(); if(e.isComposing) return;
    if(e.key==="Tab") { e.preventDefault(); flip(); }
    else if(e.key==="Enter") { e.preventDefault(); send(picked<0?field.value.trim():QUICK_CALLOUTS[picked][0]); }
    else if(e.key==="Escape") type(false);
    // A locked pointer cannot click: on an empty line the arrows step through the calls.
    else if((e.key==="ArrowUp"||e.key==="ArrowDown") && !field.value && winner==null) {
      e.preventDefault();
      const count=QUICK_CALLOUTS.length+1;
      pickCall((picked+1+(e.key==="ArrowDown"?1:count-1))%count-1);
    }
  });
  field.addEventListener("input",()=>pickCall(-1));
  // A press must not take the focus off the line: the drawer closes when it does.
  calls.onpointerdown=e=>e.preventDefault();
  calls.onclick=e=>{ const b=e.target.closest("button"); if(b) send(b.dataset.call); };
  // Space or Enter on a focused call presses it. It is no jump.
  calls.onkeydown=e=>{ e.stopPropagation(); if(e.key==="Escape") type(false); };
  calls.onkeyup=e=>e.stopPropagation();
  talk.addEventListener("focusout",e=>{ if(!talk.contains(e.relatedTarget)) type(false); });
  const tags=pool(get(".tags"),"tag",32,"<b></b><i></i>"),rows=pool(table,"row",100,"<span></span>".repeat(6));
  const arcs=pool(get(".center"),"arc",3),nades=pool(get(".center"),"nade",3,`<i></i><span>${icon("frag")}</span>`),amounts=pool(get(".center"),"amount",3).reverse(),xp=pool(get(".xp"),"award",4),feed=pool(get(".feed"),"frag",5,`<b></b><span>${feedWeapons}</span><em aria-label="Headshot">${skull}</em><b></b>`);
  table.append(footer);
  let cx=0,cy=0,panels=[];
  const equipment=[vitals,get(".arsenal"),get(".tactical"),get(".readouts")];
  // Cache the actual panel boundaries on resize, never measure per actor.
  const observer=new ResizeObserver(()=>{
    const box=el.getBoundingClientRect();
    cx=box.width/2; cy=box.height/2; stale=true;
    if (drawnMap && blueprint.clientWidth && blueprint.clientWidth!==drawnWidth) drawNext(drawnMap);
    panels=equipment.map(n=>n.getBoundingClientRect()).filter(r=>r.width).map(r=>({
      left:r.left-box.left-42, right:r.right-box.left+42, top:r.top-box.top, bottom:r.bottom-box.top+36
    }));
  });
  observer.observe(el);
  for(const panel of equipment) observer.observe(panel);
  // Made after the one above, so it runs after it: the middle of the screen is known by then.
  const sizes=new ResizeObserver(list=>{
    if (!watched || !list) return;
    let grew=false;
    for (const {target:n,borderBoxSize:[b]} of list) {
      const wide=b.inlineSize, high=b.blockSize;
      if (Math.abs(wide-(n._wide??0))>GIVE || Math.abs(high-(n._high??0))>GIVE) { n._wide=wide; n._high=high; grew=true; }
    }
    if (!grew) return;
    stale=true;
    // The page has just been laid out: measuring is free here, and the chips move before anything is painted.
    if (live._on && !el.hidden && view?.pings?.length) waypoints(view.pings);
  });
  let view,kind,tab=false,winner=null,radarTime=0,boardTime=0,spread=-1,seconds=-1,clock=0,shown=100,trail=100,wait=0;
  function device(next) {
    kind=next; vehicleHelp=null; el.dataset.device=kind; unwatch();
    el.classList.toggle("coarse",kind==="touch");
    for(const n of keys) {
      const l=label(n.dataset.key);
      paintBadge(n,l??{text:""}); visible(n,l?.text&&(kind==="gamepad"||!n.closest("footer")));
    }
    prompts();
  }
  device(touch?"touch":"kbm");
  const grouped=[];
  function resultsKey(key) {
    // B puts the chat drawer away before it may leave the match.
    if (!form.hidden && key==="Escape") return type(false);
    if (!board._on || footer.hidden) return;
    if (key==="Escape" && !document.activeElement?.closest(".bz-options")) return on.leave?.();
    if (!footer.contains(document.activeElement)) (footer.querySelector(".go:enabled:not([hidden])")??footer.firstElementChild).focus();
    navigate(footer,key,on.leave);
  }
  function scoreboard(v) {
    const result=winner==null?"":winner<0?"draw":winner===v.team?"victory":"defeat";
    if (board._result!==result) board.dataset.result=board._result=result;
    mark(board,"still",v.still);
    text(heading,winner==null?"Scoreboard":winner<0?"Draw":winner===v.team?"Victory":"Defeat"); tint(heading,winner==null||winner<0?"white":winner===v.team?teal:coral);
    text(summary,(MODES[v.mode]?.name||v.mode)+(v.battle?"  ·  Squad "+v.team:v.ffa?"":"  ·  Alpha\u00a0"+v.score[0]+"\u00a0:\u00a0"+v.score[1]+"\u00a0Bravo")+(v.end?.xp?"  ·  +"+v.end.xp+" XP":""));
    visible(footer,winner!=null); nextMatchCard(v.end?.plan); countdown(v);
    if (v.end?.plan) {
      // A legacy large-room flag guarantees only that the room exceeds 24 seats.
      seats=v.end.maxPlayers??(v.end.large?25:0);
      showTeamChoice(isBattle(v.end.plan.mode));
    }
    if (v.end?.plan) for (const el of pickers) {
      const key=el.dataset.next, val=v.end.plan[key];
      if (el.disabled!==!v.end.editable) el.disabled=!v.end.editable;
      if (key==="mode") for (const o of el.options) {
        const out=!!(v.end.short ? !MODES[o.value] || isBattle(o.value)!==!!v.battle :
          (seats>24 ? playerCap(v.end.plan.map,o.value)<seats : !v.end.managed && !MODES[o.value]) ||
          v.end.small && o.value==="resurgence");
        if (o.hidden!==out) o.hidden=out;
      }
      const value=key==="swap"?val?"swap":"keep":key==="squadSize"?String(val??defaultSquad(v.end.plan.mode)):val;
      if (el.value!==value) el.value=value;
    }
    if (v.end?.plan) { refreshChoices(); if (pickers[3]===size) refreshSize(); }
    if (kind==="gamepad" && winner!=null && !footer.contains(document.activeElement))
      (v.end?.editable?footer.lastElementChild:footer.firstElementChild).focus({preventScroll:true});
    text(footer.firstElementChild.lastElementChild,v.online?"Leave match":"Lobby");
    const done=winner!=null, me=done && v.ranking.find(p=>p.id===v.me), top=done && v.ranking[0];
    const mvp=top && (top.score>0 || top.kills>0) ? top : null;
    visible(tally,me);
    if (me) {
      text(kdCell.children[1],(me.kills/Math.max(1,me.deaths)).toFixed(2)); text(kdCell.children[2],me.kills+" / "+me.deaths);
      text(headCell.children[1],me.heads??0); text(bestCell.children[1],me.best??0);
      const got=[...collected].sort((a,b)=>COMBAT_MEDALS[b[0]].rank-COMBAT_MEDALS[a[0]].rank);
      text(medalCell.children[1],got.reduce((sum,[,n])=>sum+n,0));
      const made=got.join(";");
      if (medalList._made!==made) {
        medalList._made=made;
        medalList.innerHTML=got.map(([id,n])=>`<li data-tier="${medalTier(id)}" style="--tone:${medalTone(id)}">${emblem(id)}<span>${COMBAT_MEDALS[id].title}</span>${n>1?"<b>×"+n+"</b>":""}</li>`).join("");
      }
      visible(medalList,got.length);
    }
    const list=v.ffa?v.ranking:grouped;
    if (!v.ffa) {
      grouped.length=0;
      for (const p of v.ranking) if (p.team===v.team) grouped.push(p);
      for (const p of v.ranking) if (p.team!==v.team) grouped.push(p);
    }
    for(let i=0;i<rows.length;i++) {
      const n=rows[i],p=list[i]; visible(n,p);
      if(!p) continue;
      const c=n.children,ally=!v.ffa&&p.team===v.team;
      tint(n,p.id===v.me?amber:ally?teal:coral); mark(n,"mine",p.id===v.me); mark(n,"mvp",mvp && p.id===mvp.id); mark(n,"split",!v.ffa&&i>0&&p.team!==list[i-1].team&&(!v.battle||list[i-1].team===v.team));
      text(c[0],(p.id===v.me?"★ ":ally?"▲ ":"◆ ")+p.name);
      text(c[1],p.kills); text(c[2],v.battle?.warmup>0?0:p.deaths); text(c[3],p.assists); text(c[4],p.score); text(c[5],p.bot?"BOT":p.id===v.me&&v.online&&v.rtt>0?v.rtt:"—");
    }
  }
  function flash(n,duration) { visible(n,true); fade(n,1); n._life=duration; }
  function tick(n,dt) {
    if(!n._on) return;
    n._life-=dt;
    if(n._life<=0) visible(n,false);
    else fade(n,Math.min(1,n._life*5));
  }
  function next(list,step=112) {
    const n=list.pop(); list.unshift(n);
    for(let i=0;i<list.length;i++) transform(list[i],"translateY("+i*step+"%)");
    return n;
  }
  const spring=(n,peak,ms)=>{
    for(const a of n.getAnimations()) a.cancel();
    if(!calm()) n.animate([{scale:.45},{scale:peak,offset:.28},{scale:.9,offset:.58},{scale:1.04,offset:.8},{scale:1}],{duration:ms,easing:"ease-out"});
  };
  /** `broke`: the armour gave way, which is how a vehicle goes down. */
  function confirm(e,fatal,broke) {
    // A kill outranks whatever else the same burst or blast lands.
    if(!fatal && hit._on && hit._held>0) return;
    const [name,color,size,peak,time]=markOf(e,fatal), life=broke?.5:time, still=!!calm();
    flash(hit,life);
    hit._held=fatal?.12:0;
    for(const m of ["lower","upper","blast","head","armor","fatal"]) mark(hit,m,m===name||m==="head"&&fatal&&e.zone==="head");
    // Two names for one animation: swapping them restarts it without measuring the page.
    const odd=hit._beat=!hit._beat;
    mark(hit,"break",broke); mark(hit,"still",still); mark(hit,"a",!still && odd); mark(hit,"b",!still && !odd);
    tint(hit,color); transform(hit,"scale("+size+")"); spring(hit,peak,fatal?260:170);
    const head=e.zone==="head"&&!EXPLOSIVE.has(e.how);
    if(head||fatal) {
      mark(badge,"kill",fatal); mark(badge,"gold",head); flash(badge,fatal?.85:.34); spring(badge,fatal?1.4:1.25,fatal?300:190);
      if(!calm()) halo.animate([{scale:.4,opacity:1},{scale:fatal?2.1:1.5,opacity:0}],{duration:fatal?340:240,easing:"cubic-bezier(.1,.8,.3,1)"});
    }
  }
  function number(e) {
    const n=next(amounts,-104); text(n,Math.round(e.damage)); tint(n,markOf(e)[5]); flash(n,.7);
    mark(n,"big",e.zone==="head"||EXPLOSIVE.has(e.how));
    if(!calm()) n.animate([{translate:"-6px 7px",scale:.6},{translate:"0 0",scale:1.32,offset:.38},{scale:1}],{duration:190,easing:"ease-out"});
  }
  /** Points at whoever shot. Another hit from the same attacker feeds the same arc. */
  function struck(e) {
    // Without a bearing there is nothing to point at: the whole edge of the picture flushes.
    if (!Number.isFinite(e.angle)) {
      flinch._power=arcPower(e.damage); flash(flinch,ARC_SECONDS); fade(flinch,.55+.45*flinch._power);
      return;
    }
    const same=arcs.find(n=>n._on&&n._from===e.id&&e.id!=null), a=same||arcs.find(n=>!n._on)||arcs.reduce((a,b)=>a._life<b._life?a:b);
    const power=Math.min(1,arcPower(e.damage)+(same?a._power*Math.min(1,a._life)*.5:0));
    a._from=e.id; a._ax=e.x; a._az=e.z; a._angle=e.angle; a._power=power;
    flash(a,ARC_SECONDS); aimArc(a,e.angle);
    variable(a,"--w",(4+7*power).toFixed(1)+"%"); variable(a,"--s",(22+16*power).toFixed(1)+"deg"); fade(a,.65+.35*power);
    if(!calm()) a.animate([{scale:1.16},{scale:1}],{duration:150,easing:"ease-out"});
  }
  const aimArc=(n,angle)=>transform(n,"translate(-50%,-50%) rotate("+Math.round(angle*200)/200+"rad)");
  function event(e) {
    if(e.type==="unlock") return unlock(e.achievement?.id??e.achievement);
    if(e.type==="rankup") return banners.push({title:"RANK UP",detail:"Rank "+e.rank+" · +"+e.xp+" XP",cue:"rankup"});
    // The live medal collector also reports the first three chain tiers.
    if(e.type==="medal" && ["DOUBLE KILL","TRIPLE KILL","MEGA KILL"].includes(e.name)) return;
    // The badge says these; the ribbon keeps the rest.
    if(e.type==="medal" && BADGED.has(e.name)) return;
    if(e.type==="medal") return banners.push({title:e.points?e.name:"MEDAL EARNED",detail:e.points?"Squad bonus · +"+e.points+" XP":e.name,cue:"medal"});
    if(view) radio.event(e,view);
    if(e.type==="resurgenceDisabled") return banners.push({title:"RESURGENCE DISABLED",detail:"NO MORE REDEPLOYS",cue:"unlock"},true);
    if(e.type==="end") { winner=e.winner; boardTime=0; return; }
    if(e.type==="scoreboard") { tab=!!(e.down??e.active); return; }
    if(!view) return;
    const own=e.id===view.me;
    let msg="";
    switch(e.type) {
      case "supplyInbound":
        announce("TACTICAL SUPPLY DROP INBOUND","TRACK THE EMERALD CRATES",5.6); break;
      case "supplyLanded":
        if (banner.querySelector("span")._text==="TACTICAL SUPPLY DROP INBOUND") visible(banner,false);
        break;
      case "supplyClaimed":
        if (own) announce("SUPPLY DROP SECURED",(e.squad?"SQUAD RESPAWN -6S · ":"")+"+150 XP",3.2);
        break;
      case "damage": struck(e); break;
      // Only hulls explode as "vehicle"; the owner is whoever finished it off.
      case "explode": if (e.kind==="vehicle" && e.owner===view.me) { confirm({type:"armor"},false,true); for(const id of medalTriggers(e,view)) earn(id); } break;
      case "squadWipe": for(const id of medalTriggers(e,view)) earn(id); break;
      case "friendly": msg="Friendly: hold fire"; break;
      case "redeployCut":
        if (own) {
          const n=waiting.lastElementChild;
          text(n,"−"+e.seconds+"s"); flash(n,.95);
          if(!calm()) waiting.animate([{filter:"brightness(2.4)"},{filter:"none"}],{duration:460});
        }
        break;
      case "armor": if (own) { confirm(e,false); if (view.numbers!==false) number(e); } break;
      case "hit":
        if(e.target===view.me&&e.dead) fatalZone=e.zone;
        if(own&&e.target!==view.me) {
          if(!e.dead) confirm(e,false);
          if((view.numbers??view.settings?.numbers)===false) {
            for(const n of amounts) visible(n,false);
          } else if(e.damage>0) number(e);
        }
        break;
      case "kill": {
        const n=feed.pop(); feed.unshift(n); flash(n,4.5);
        for(let i=0;i<feed.length;i++) feed[i].dataset.row=i;
        let ally=false;
        for(let i=0;i<=3;i+=3) {
          const id=i?e.target:e.id, c=n.children[i];
          let p;
          for(let j=0;j<view.ranking.length;j++) if(view.ranking[j].id===id) { p=view.ranking[j]; break; }
          ally=!view.ffa && p?.team===view.team;
          text(c,p?.name??"—"); tint(c,id===view.me?"#ffda83":ally?"#62f7e3":"#ff8793");
        }
        gun(n.children[1],e.weapon); visible(n.children[2],e.head); mark(n,"own",own||e.target===view.me);
        if(own&&!e.self&&!ally) {
          confirm({zone:e.head?"head":e.zone,how:e.weapon},true);
          multiKill(chain.kill(view.matchTime??clock));
          for(const id of medalTriggers(e,view)) earn(id);
        }
        if(e.target===view.me) { chain.reset(); visible(multi,false); }
        break;
      }
      case "score":
        if(own) {
          const n=next(xp); text(n,"+"+e.points+"  "+e.reason.toUpperCase()); flash(n,1.6);
          if(!calm()) n.animate([{translate:"0 9px"},{translate:"0 0"}],{duration:320,easing:"ease-out"});
        }
        break;
      case "streak": if(own) msg=(STREAKS.find(s=>s.id===e.streak)?.name||e.streak)+" ready"; break;
      case "activate": if(own) msg=(STREAKS.find(s=>s.id===e.streak)?.name||e.streak)+" active"; break;
      case "capture": msg=e.team===view.team?"Hardpoint secured":"Hardpoint lost"; break;
      case "zone": msg="Hardpoint moved"; break;
      case "flip": msg="Spawns switched"; break;
      case "noExit": msg="No ground to step out on"; break;
      case "dry": if(own) msg=view.weapon.reserve?"Magazine empty":"Out of ammo"; break;
    }
    if(msg) { text(notice,msg); flash(notice,1.6); }
  }
  const transient=[amounts,feed,xp]; let pain=0;
  function update(v,dt) {
    clock+=dt;
    // Before anything is written the layout of the last frame still stands, so this reading is free as well.
    if (settling>0 && (settling-=dt)<=0 && !stale && live._on) measure();
    if(v.alive&&wasDead) { fatalZone=null; shown=trail=v.hp; }
    wasDead=!v.alive;
    if(v.end?.winner!=null) winner=v.end.winner;
    view=v;
    if(v.device&&v.device!==kind) device(v.device);
    finish(v.finish);
    tick(multi,dt); tick(banner,dt);
    const showing=winner!=null || !!v.finish || (v.scoreboard??tab);
    // On a phone the supply notice takes the badge's place, and the badge waits.
    const crowded=banner._on && cx>0 && cx<450;
    visible(medalBox.parentElement,!crowded && !showing);
    if (winner!=null) { if (badges.current) badges.clear(); }
    else if (!showing && !crowded) {
      badges.update(dt);
      if (badges.current) fade(medalBox,Math.round(Math.min(1,badges.life*5)*50)/50);
    }
    dock(showing && !v.finish);
    holdBanners(!!v.finish || !!((multi._on && v.alive || badges.current) && winner==null));
    const r=v.battle;
    mark(el,"battle",r);
    radio.watch(winner==null?r:null); stage(r,showing); hearRadio(dt,showing); if (r?.alt!==undefined) altitude=r.alt; if (!v.alive) fade(rim,0); gust(v,showing?null:r,dt);
    visible(status,!showing && r);
    visible(waiting,!showing && r && !v.alive && v.respawn>0);
    if (r && !showing) {
      const cells=status.children;
      if (status.alive!==r.alive) { status.alive=r.alive; text(cells[0],"ALIVE: "+r.alive); }
      if (status.squads!==r.squads) { status.squads=r.squads; text(cells[1],"SQUADS: "+r.squads); }
      visible(cells[2],v.mode==="resurgence");
      // The fourth ring ends all redeploys. Twenty seconds of warning come first.
      const ending=r.active && r.phase===3 && r.left<=20;
      text(cells[2],ending?"RESURGENCE ENDS IN "+time(r.left):r.active?"RESURGENCE: ACTIVE":"RESURGENCE: DISABLED");
      tint(cells[2],r.active && !ending?teal:amber);
      const closing=!!r.closing && !(r.warmup>0);
      if (status.left!==r.left || status.hold!==r.hold || status.phase!==r.phase || status.closing!==closing || status.outside!==v.outside || status.warmup!==r.warmup>0) {
        status.left=r.left; status.hold=r.hold; status.phase=r.phase; status.closing=closing; status.outside=v.outside; status.warmup=r.warmup>0;
        text(cells[3],(r.hold===undefined?"RING "+r.phase+" · "+time(r.left):r.warmup>0?"RING 1/5 · AFTER THE DROP":
          closing?"GAS CLOSING · RING "+r.phase+"/5 · "+time(r.left):"RING "+r.phase+"/5 · CLOSES IN "+time(r.hold))+(v.outside?" · "+v.outside+" m to safety":""));
        tint(cells[3],v.outside||closing?coral:""); mark(status,"closing",closing);
      }
      if (waiting._on && waiting.seconds!==Math.ceil(v.respawn)) {
        waiting.seconds=Math.ceil(v.respawn);
        text(waiting.firstElementChild,"REDEPLOYING IN "+waiting.seconds+"s · SPECTATING SQUAD");
      }
    }
    tick(waiting.lastElementChild,dt);
    if (v.alive) { skipped=false; deadFor=0; } else deadFor+=dt;
    // An elimination in a battle royale has no countdown, so its card times out.
    const recapped=!v.alive && (v.respawn>0 || !!r && !!v.killer && deadFor<6);
    visible(board,showing && !v.finish); visible(death,!showing&&recapped&&!(skipped&&r)); mark(death,"slim",skipped); visible(live,!showing&&v.alive);
    watching(v.watch,showing);
    interrupted(v,dt,showing);
    // B or Circle on a controller puts the chat drawer away. One held since it opened does not count.
    if (!form.hidden) {
      const down=!!readPad(globalThis.navigator)?.buttons?.[1]?.pressed;
      if (down && backReady) type(false); else backReady=!down;
    }
    // A on a controller, once it has been let go of since the death.
    if (death._on && !skipped && kind==="gamepad" && !menuOpen()) {
      const down=!!readPad(globalThis.navigator)?.buttons?.[0]?.pressed;
      if (down && armed) skip();
      armed=!down;
    } else armed=false;
    visible(scope,live._on&&v.scoped);
    const ache=live._on?Math.max(0,1-v.hp/42)*(v.mending?.35:1):0;
    pain=Math.abs(ache-pain)<.01?ache:pain+(ache-pain)*Math.min(1,dt*(ache<pain?9:16));
    choke(v,v.finish?null:r,dt);
    fade(wound,Math.round(pain*100)/100); mark(wound,"beat",live._on&&v.hp<=30&&!v.mending);
    for(const n of arcs) if(n._on) {
      if((n._life-=dt)<=0) { visible(n,false); n._from=null; continue; }
      const now=v.bearing?.(n._from,n._ax,n._az);
      aimArc(n,Number.isFinite(now)?now:n._angle); fade(n,Math.round(arcFade(n._life)*(.65+.35*n._power)*100)/100);
    }
    if(flinch._on) {
      if((flinch._life-=dt)<=0) visible(flinch,false);
      else fade(flinch,Math.round(arcFade(flinch._life)*(.55+.45*flinch._power)*100)/100);
    }
    for(let i=0;i<nades.length;i++) {
      const n=nades[i],g=v.grenades?.[i]; visible(n,g&&live._on);
      if(!n._on) continue;
      variable(n,"--a",Math.round(g.angle*200)/200+"rad"); mark(n,"now",g.fuse<.9);
    }
    for(const group of transient) for(const n of group) tick(n,dt);
    if(!celebrated&&v.end?.unlocked?.length) {
      for (const id of v.end.unlocked) unlock(id);
      const names=v.end.unlocked.map(rewardName).filter(Boolean);
      if(names.length) { text(earned,"Unlocked · "+names.slice(0,3).join(" · ")+(names.length>3?" +"+(names.length-3):"")); }
      celebrated=true;
    }
    if(hit._held>0) hit._held-=dt;
    tick(badge,dt); tick(hit,dt); tick(notice,dt);
    visible(tools,kind==="touch"&&winner==null); visible(tools.firstElementChild,v.online);
    visible(voices,v.voice&&!showing); if(v.voice) text(voices,v.voice);
    if(v.finish) return;
    if(showing) {
      if((boardTime-=dt)<=0) { scoreboard(v); boardTime=.15; }
      else if(card._on) countdown(v);
      return;
    }
    boardTime=0;
    if(!v.alive) {
      if (!death._on) return;
      const k=v.killer, id=k?.weapon;
      text(who,k?.name||"Environment");
      if (death._cause!==k) {
        death._cause=k;
        const d=deathDetails({...k,zone:k?.zone??fatalZone}), card=killcam(k,fatalZone);
        text(operator,card.operator?"Operator "+card.operator:""); visible(operator,card.operator);
        visible(details,d.name);
        if (d.name) {
          art.innerHTML=id==="orbital"?icon(id):id==="vehicle"?
            `<svg aria-hidden="true" viewBox="-24 -7 48 16"><path fill="currentColor" fill-rule="evenodd" d="${rover}"/></svg>`:gunIcon(id);
          text(gunName,card.weapon||d.name); text(badgeZone,card.tag && card.tag!=="HEADSHOT"?card.tag:d.badge); tint(badgeZone,card.tag==="THERMAL BLADE"?"#ff8a3d":card.tag==="VEHICLE"?amber:d.color); text(range,card.distance);
          text(finishLabel,card.finish); visible(finishLabel,card.finish); mark(badgeZone,"special",card.tag);
        }
      }
      visible(respawn,!r);
      if (!r) text(respawn.firstElementChild,"Respawn in "+v.respawn.toFixed(1)+"s");
      return;
    }
    const w=v.weapon,z=v.zone,s=Math.ceil(Math.max(0,v.time));
    if(s!==seconds) { seconds=s; text(timer,s>=65535?"∞":time(s)); tint(timer,s<=30?amber:"white"); }
    if (!r) {
      let mine=v.score[v.team],theirs=v.score[1-v.team];
      if(v.ffa) { mine=v.ranking.find(p=>p.id===v.me)?.kills??0; theirs=v.ranking.find(p=>p.id!==v.me)?.kills??0; }
      text(left,mine); text(right,theirs); bar(race.firstElementChild,mine/v.goal); bar(race.lastElementChild,theirs/v.goal);
      mark(left,"lead",mine>theirs); mark(right,"lead",theirs>mine);
      attr(left,"data-side",v.ffa?"YOU":v.team?"BRAVO":"ALPHA"); attr(right,"data-side",v.ffa?"RIVAL":v.team?"ALPHA":"BRAVO");
      if (modeShown!==v.mode || goalShown!==v.goal) {
        modeShown=v.mode; goalShown=v.goal;
        text(mode,(v.mode==="tdm" || v.mode==="ffa"?MODES[v.mode].short:modeName(v.mode))+"  ·  First to "+v.goal);
      }
    }
    visible(zone,z); visible(marker,z?.visible);
    if(z) {
      const color=z.contested||z.owner<0?amber:z.owner===v.team?teal:coral;
      text(zoneName,(z.contested?"Contested":z.owner<0?"Capture":z.owner===v.team?"Defend":"Attack")+" · "+z.name); text(zoneLeft,Math.ceil(z.left)+"s");
      tint(zone,color); gauge(zoneBar.firstElementChild,(z.left||0)/ZONE_SECONDS);
      mark(zone,"contested",z.contested); mark(zone,"open",!z.contested && z.owner<0);
      if(z.visible) { place(marker,z); tint(marker,color); text(marker,"◆ "+Math.round(z.distance)+" m"); }
    }
    connection(v);
    vehicle(v);
    visible(supply,r?.canOpen && !(kind!=="kbm" && v.near));
    if (supply._on) {
      text(supply.querySelector("small"),"AMMO · SHIELD"+(r.active && r.squadSize>1?" · SQUAD -6S":""));
    }
    visible(fieldHint,r?.fieldLeft && kind!=="touch");
    if (fieldHint._on) text(fieldHint.lastElementChild,Math.ceil(r.fieldLeft)+"S");
    descend(v,r,dt);
    visible(coach,v.coach && !v.ride && !v.near && !chute._on); if(v.coach) { text(coach.firstElementChild,v.coach.key); visible(coach.firstElementChild,v.coach.key); text(coach.lastElementChild,v.coach.text); }
    squadStatus(r && v.squad);
    visible(sweep,v.radar);
    // A picture that would look the same is not drawn again. The first one that differs does not wait.
    if(v.radar&&(radarTime-=dt)<=1e-4) {
      if(watch.changed(v.radar,v.team,v.uav>0,r?.drops)) { draw(v.radar,v.team,v.uav>0,clock,r?.drops); radarTime=Math.max(radarTime,-dt)+(v.uav>0?BEAM:RADAR); }
      else radarTime=0;
    }
    text(sweep.lastElementChild,v.uav>0?"UAV "+Math.ceil(v.uav):""); mark(sweep,"scan",v.uav>0);
    waypoints(v.pings);
    // Damage drops the bar at once and leaves a white trail; healing sweeps it back.
    const healing=v.hp>shown+.05;
    if(v.hp<shown) { if(trail<shown) trail=shown; shown=v.hp; wait=.32; } else shown+=(v.hp-shown)*Math.min(1,dt*9);
    if((wait-=dt)<0) trail+=(shown-trail)*Math.min(1,dt*7);
    const low=v.hp<=30;
    text(hp,Math.ceil(v.hp)); tint(vitals,low?crimson:v.hp<=60?amber:emerald); mark(vitals,"low",low); mark(vitals,"still",v.still); bar(health,shown/(v.maxHp||100)); bar(ghost,Math.max(trail,shown)/(v.maxHp||100)); mark(life,"mend",healing);
    // The ranking holds the combatants themselves, so the stance is the one the match moves.
    let self=null;
    for(let i=0;i<v.ranking.length;i++) if(v.ranking[i].id===v.me) { self=v.ranking[i]; break; }
    visible(pose,self && !v.ride);
    if(pose._on) {
      const now=poseOf(self);
      if(pose._now!==now) { pose._now=now; pose.firstElementChild.firstElementChild.setAttribute("d",POSES[now]); text(pose.lastElementChild,now); }
    }
    const shield=v.shield>0, over=v.overclock>0;
    warded=shield?Math.max(warded,v.shield):0; visible(ward,shield); if(shield) gauge(ward.firstElementChild,v.shield/warded);
    visible(buff,shield||over); mark(buff,"shielded",shield);
    if(buff._on) text(buff,over?(shield?"Shield + Overclock ":"Overclock ")+Math.ceil(v.overclock)+"s":(r?.dropShield>0?"Drop shield ":"Protected ")+Math.ceil(v.shield)+"s");
    gun(primary,v.knife?"melee":w.id); gun(secondary,v.other.id); text(weapon,v.knife?"Katana":w.name);
    attr(weapon,"data-slot",v.knife?3:self?.gun>=0?self.gun+1:""); mark(dockArea,"blade",v.knife);
    const state=ammoState(w), lean=w.mag<=w.size*.25, tone=state==="LOW"?amber:state?crimson:"white";
    attr(ammo,"data-state",state);
    text(mag,w.mag); text(reserve,w.reserve); variable(rounds,"--n",w.size); bar(rounds.firstElementChild,w.reloading||w.mag/w.size);
    tint(rounds,tone); tint(mag,tone);
    for(let i=0;i<3;i++) {
      const n=belt[i],count=v.banked[i],need=STREAKS[i].need; mark(n,"ready",count);
      rise(n.firstElementChild,count?1:v.streak/need); text(n.children[2],count>1?"×"+count:count?"":Math.max(0,need-v.streak));
    }
    text(belt[3].children[2],v.frags); mark(belt[3],"spent",!v.frags);
    // Only a server room runs the operators' abilities.
    mark(belt[4],"spent",!v.online);
    const using=boarding._on || supply._on;
    visible(climb,v.mantle && !using);
    visible(reload,!v.mantle && !(using && kind==="gamepad") && !w.reloading && lean && w.reserve>0);
    visible(safe,v.onTarget==="ally"); visible(aim,v.crosshair!=="off"&&!safe._on&&!v.scoped&&v.ads<1);
    if(aim._on) {
      fade(aim,1-v.ads); tint(aim,v.crosshair==="gold"?amber:v.crosshair==="mint"?teal:"white");
      mark(aim,"hostile",v.onTarget==="enemy");
      const gap=Math.round(3+v.spread*.65);
      if(spread!==gap) {
        spread=gap;
        for(let i=0;i<4;i++) transform(aim.children[i],"rotate("+90*i+"deg) translateY("+gap+"px)");
      }
    }
    let target=null,near=Infinity;
    if(v.onTarget==="enemy") for(const p of v.tags) {
      if(p.ally||p.alpha<=0) continue;
      const d=(p.x-cx)**2+(p.y-cy)**2;
      if(d<near) { near=d; target=p; }
    }
    for(let i=0;i<tags.length;i++) {
      const n=tags[i],p=v.tags[i];
      const covered=p && (panels.some(r=>p.x>r.left && p.x<r.right && p.y>r.top && p.y<r.bottom) ||
        v.pings?.some(m=>!m.screen.edge && Math.abs(m.screen.x-p.x)<78 && Math.abs(m.screen.y-45-p.y)<45));
      visible(n,p&&!covered&&p.alpha>0&&(p.ally||p===target)&&p.x>=8&&p.x<=2*cx-8&&p.y>=12&&p.y<=2*cy);
      if(!n._on) continue;
      mark(n,"ally",p.ally); place(n,p); fade(n,p.alpha); tint(n,p.ally?teal:coral); text(n.firstElementChild,p.name);
      // Slide only the name at the edges. Keep the chevron over the player.
      const name=n.firstElementChild;
      visible(name,!p.hidden); visible(n.lastElementChild,p.ally);
      if(!p.hidden) {
        const x=Math.round(p.x);
        transform(name,`translateX(clamp(calc(50% - ${x}px),0px,calc(100cqw - ${x}px - 50%)))`);
      }
    }
  }
  function keydown(e) { if(!view?.ride&&!el.hidden&&winner==null&&e.code==="Tab") { e.preventDefault(); tab=true; } }
  function keyup(e) { if(e.code==="Tab"||e.type==="blur") tab=false; }
  window.addEventListener("keydown",keydown); window.addEventListener("keyup",keyup); window.addEventListener("blur",keyup);
  window.addEventListener("keydown",spectatorKeys,true);
  const timed=[supply,banner,fieldHint,multi,final,chute,waiting.lastElementChild,hit,badge,flinch,notice,...amounts,...nades,...arcs,...feed,...xp,medalBox];
  function show(on) {
    el.hidden=!on;
    if(!on) {
      tab=wasDead=celebrated=false; fatalZone=winner=view=null; boardTime=pain=0; chain.reset(); wipe(); dock(false); holdBanners(false); shown=trail=100;
    }
  }
  show(false);
  return {el,update,event,device,resultsKey,show,said,type,round,clearBanners,setDirector,clear(){log.replaceChildren();},dispose(){
    banners.clear(); layer.remove(); observer.disconnect(); unwatch(); window.removeEventListener("keydown",keydown); window.removeEventListener("keydown",spectatorKeys,true); window.removeEventListener("keyup",keyup); window.removeEventListener("blur",keyup); el.remove();
  }};
}
