import { canStream, fileUrl } from "./assets.js";

// One shared sheet, including when the HUD and menu are mounted independently.
export function mount(root, name) {
  const doc=root.ownerDocument;
  if(!doc.querySelector("style[data-blockzero]")) {
    const sheet=doc.createElement("style"); sheet.dataset.blockzero=""; sheet.textContent=css; doc.head.append(sheet);
    // Bebas Neue, cut down to 4 KB. Offline copies use the system's narrow face.
    if(canStream()&&typeof FontFace!=="undefined") new FontFace("Block Zero","url("+fileUrl("display.woff2")+")").load().then(f=>doc.fonts.add(f),()=>{});
  }
  const el=doc.createElement("div"); el.className="bz "+name; el.hidden=true; root.append(el); return el;
}

// Shared by the lobby, in-match tools and the server browser's shadow root.
export const palette = `
  --mint:#4fe9da;--red:#ff6f5c;--gold:#ffb84a;--pale:#b9c6ca;--line:#ffffff1f;
  --num:"Block Zero","Arial Narrow","Liberation Sans Narrow",Arial,sans-serif;
  --glass:linear-gradient(155deg,rgba(14,21,27,.72),rgba(7,11,15,.82));
  --glint:linear-gradient(90deg,rgba(79,233,218,.55),rgba(255,255,255,.12) 40%,rgba(255,255,255,.04));
  --blade:linear-gradient(180deg,rgba(79,233,218,.22),transparent);
  --cut:polygon(0 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%);
  --notch:polygon(9px 0,100% 0,100% calc(100% - 9px),calc(100% - 9px) 100%,0 100%,0 9px);
  --edge-glow:-.5px .5px 0 #4fe9da8c,.5px -.5px 0 #ffb84a66,0 0 18px #4fe9da2e;
  --twin:linear-gradient(90deg,var(--mint) 50%,var(--gold) 0);
  --amber:linear-gradient(100deg,#ffcf6b,#ffa62e 70%);`;
export const glass = `
  background:var(--glint) top/100% 1px no-repeat,var(--glass);
  border:1px solid var(--line);border-radius:2px;
  -webkit-backdrop-filter:blur(16px) saturate(130%);backdrop-filter:blur(16px) saturate(130%);
  box-shadow:inset 1px 0 #ffffff10,0 12px 40px #0003;`;

const css = `
.bz.hud .results section{${glass}}
.bz.lobby .preferences .tabs{display:flex;flex-wrap:nowrap;position:sticky;top:0;z-index:1;min-width:0;max-width:100%;overflow-x:auto;scrollbar-width:none;background:#091117f5}
.bz.lobby .preferences .tabs::-webkit-scrollbar{display:none}
.bz.lobby .preferences .tabs button{white-space:nowrap;flex:1 0 auto;padding:.55em .9em;min-height:42px;font-size:clamp(15px,1.65cqw,19px)}
@container (width<480px){
 .bz.lobby .preferences .tabs button{padding-inline:.25em;letter-spacing:.035em;font-size:clamp(13px,3.7cqw,15px)}
}
.bz.lobby .bz-rules{grid-column:1/-1}
.bz.lobby .bz-rules summary{cursor:pointer;padding:.8em;background:#ffffff0d;color:var(--mint)}
.bz-rules>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:.75em .2em}
.bz-invites{display:grid;grid-template-columns:2fr 3fr;gap:.5em;grid-column:1/-1}
.bz.lobby .bz-invites button{padding:.5em;font-size:.9em}
.bz.lobby .bz-invites [data-do=friend]{background:#184640;color:var(--mint);border:1px solid #4fe9da80}
.bz-rules>strong{color:var(--mint);letter-spacing:.06em}
.bz-rules label{display:grid;gap:4px;font-size:.86em;color:#c6d7db}
.bz-rules select{min-width:0;width:100%;padding:.6em .25em;color:white;background:#192631;font:inherit;border:1px solid #fff3;border-radius:2px}
.bz .zone-stat{position:relative;padding-bottom:6px}
.bz .zone-stat i{position:absolute;bottom:0;left:0;height:3px;background:var(--mint)}
.bz .zone-stat:nth-child(2) i{background:var(--gold)}
.bz .zone-stat:last-child i{background:#9bafb7}
.bz.hud.watching :is(.wound,.gas-edge,.storm,.arsenal,.vitals,.coach,.tags,.prompt,.aim){display:none!important}
.bz .match-tools{position:absolute;inset:0;pointer-events:none;z-index:4}
.bz .match-tools :is(button,section){pointer-events:auto}
.bz .match-tools button{border-radius:2px;padding:.65em .9em;color:white;background:#ffffff0d;border:1px solid #ffffff21;cursor:pointer;font:inherit;min-height:36px}
.bz .match-tools button:is(:hover,:focus-visible){color:#071519;background:var(--mint)}
.bz .match-tools section,.bz .bz-watch{position:absolute;left:50%;${glass}padding:1.35em}
.bz .match-tools section{top:50%;transform:translate(-50%,-50%);width:min(94%,600px);max-height:88%;overflow:auto}
.bz .match-tools section>button{margin:3px;font-size:.85em}
.bz .match-tools .bz-close{position:absolute;top:1em;right:1em}
.bz .bz-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:1.25em 0}
.bz .bz-grid button{text-align:left;display:flex;align-items:center;justify-content:space-between;min-height:52px}
.bz .bz-grid svg{width:42%;height:2em}
.bz .bz-peer{display:grid;grid-template-columns:1fr 40%;gap:10px;padding-block:4px;overflow-wrap:anywhere}
.bz .bz-peer input{min-width:0;accent-color:var(--mint)}
.bz .match-tools .bz-voice{width:min(28%,400px);left:auto;right:2%;transform:translateY(-50%)}
.bz.hud:has(.bz-voice:not([hidden])) .results{right:30%}
.bz .bz-watch{bottom:5%;width:min(95%,490px);transform:translateX(-50%);display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px;border-top:2px solid var(--mint)}
.bz .bz-watch b{font-size:1.24em;overflow-wrap:anywhere}
.bz .bz-watch strong{border-radius:2px;padding:.3em .8em;background:var(--gold);color:#111;text-shadow:none}
.bz .bz-watch :is(span,meter,small){grid-column:1/-1;width:100%}
.bz .bz-watch meter,.bz .bz-mic{accent-color:#4fe9da}
.bz .bz-mic{position:absolute;left:var(--edge);top:34%;width:95px}
.bz .match-tools .bz-buy,.bz .bz-strip{position:absolute;left:50%;translate:-50% 0;bottom:11%;white-space:nowrap;background:#07131dd9;font-size:.87em}
.bz .match-tools .bz-buy{color:var(--gold)}
.bz .bz-strip{bottom:3%;display:flex;border-radius:2px;overflow:hidden;font-size:.78em}
.bz .bz-strip span{padding:.6em;color:#b3c5cc}
.bz .bz-strip .current{background:#4fe9da29;color:var(--mint);box-shadow:inset 0 -2px var(--mint)}
.bz .match-tools .bz-radio .bz-grid button{text-align:center;justify-content:center;border-radius:2px}
/* The loadout bar: one strip of dark glass, the slot in hand lit from below. */
.bz .slots{container:slots / inline-size;display:flex;flex-wrap:wrap;gap:10px;align-items:stretch;min-width:0}
.bz .slot-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;flex:1;min-width:0}
.bz .slots .slot{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;align-content:center;align-items:center;gap:5px 10px;min-height:60px;padding:9px 13px;text-align:left;color:#dbe6e8;${glass}box-shadow:none;transition:border-color .15s,box-shadow .15s}
.bz .slots .slot:is(:hover,:focus-visible){color:white;background:var(--glint) top/100% 1px no-repeat,#1b2a31d9}
.bz .slots .slot[aria-pressed=true]{color:white;border-color:#4fe9da99;background:linear-gradient(0deg,#4fe9da3d,#4fe9da0a 70%),#0a1216d9;box-shadow:inset 0 -3px var(--mint),0 0 24px #4fe9da40}
.bz .slot b{display:block;font:20px/1 var(--num);letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bz .slot em{margin-right:.55em;font-style:normal;font-size:.72em;color:#8fa3a9}
.bz .slot[aria-pressed=true] em{color:var(--mint)}
.bz .slots .slot svg{grid-area:1/2/3;width:66px;height:22px;opacity:.8}
.bz .slot small{font:500 11.5px/1.2 Arial,sans-serif;color:#a9b9be;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bz .slots .naming{grid-template-columns:1fr;border-color:var(--gold);cursor:text}
.bz .slots .naming input{width:100%;min-width:0;padding:0;border:0;outline:0;background:none;color:white;font:20px/1 var(--num);letter-spacing:.05em;text-transform:uppercase;user-select:text}
.bz .slot-tools{display:grid;grid-template-columns:repeat(3,42px);gap:4px;align-content:center;justify-content:end;flex:none}
.bz .slots .slot-tools button{display:grid;place-items:center;width:42px;min-height:34px;padding:0;color:#dbe6e8;border:1px solid var(--line);background:#0a1216b0}
.bz .slots .slot-tools button:enabled:is(:hover,:focus-visible){color:var(--mint);border-color:#4fe9da80;background:#16272c}
.bz .slots .slot-tools button:disabled{opacity:.35;cursor:default}
.bz .slots .slot-tools .ask{color:#ffd0c8;border-color:#ff6f5c;font:600 11px/1 Arial,sans-serif}
.bz .slot-tools svg{width:17px;height:17px}
.bz .slot-state{grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:6px;font:600 12px/1 Arial,sans-serif;letter-spacing:.02em;color:#c7d5d8;white-space:nowrap}
.bz .slot-state:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.bz .slot-state[data-state=synced]{color:var(--mint)}
.bz .slot-state[data-state=saving]{color:#a8d8ff}
.bz .slot-state[data-state=unsaved]{color:var(--gold)}
.bz .match-tools .bz-quick{width:min(94%,900px)}
.bz .bz-quick .slots{margin-top:1.1em}
@container slots (width<1140px){
 .bz .slots .slot{grid-template-columns:minmax(0,1fr);padding-inline:7px}
 .bz .slots .slot svg{display:none}
 .bz .slot b{font-size:17px}
}
@container slots (width<960px){
 .bz .slot-row{flex:1 0 100%}
 .bz .slots .slot{min-height:44px;padding:7px 9px;grid-template-columns:minmax(0,1fr)}
 .bz .slots .slot svg,.bz .slot small{display:none}
 .bz .slots .naming small{display:block}
 .bz .slot b{font-size:17px}
 .bz .slot-tools{width:100%;grid-template-columns:1fr repeat(3,44px)}
 .bz .slot-state{grid-column:auto;justify-content:flex-start}
}
@container slots (width<580px){
 .bz .slots .slot{padding:5px 2px;text-align:center}
 .bz .slot b{font-size:clamp(13px,4.1cqw,16px);letter-spacing:.015em}
 .bz .slot em{display:block;margin:0 0 3px}
 .bz .slots .slot-row:has(.naming) button{display:none}
 .bz .slots .naming{grid-column:1/-1;padding-inline:10px}
}
@container (height<520px){
 .bz .slots .slot{min-height:38px;padding-block:5px}
 .bz .slots .slot svg{height:18px}
 .bz .slot small{display:none}
 .bz .slot-tools{grid-template-columns:auto repeat(3,38px)}
 .bz .slot-state{grid-column:auto}
}
@media (min-width:560px) and (min-height:520px){
 .bz .match-tools .bz-radio{width:500px;clip-path:var(--cut)}
 .bz .bz-radio h2{position:absolute;left:50%;top:50%;translate:-50% -50%;width:108px;text-align:center}
 .bz .bz-radio .bz-grid{grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(4,72px);gap:5px}
 .bz .bz-radio .bz-grid button:nth-child(1){grid-area:1/2}
 .bz .bz-radio .bz-grid button:nth-child(2){grid-area:2/3}
 .bz .bz-radio .bz-grid button:nth-child(3){grid-area:3/3}
 .bz .bz-radio .bz-grid button:nth-child(4){grid-area:4/2}
 .bz .bz-radio .bz-grid button:nth-child(5){grid-area:3/1}
 .bz .bz-radio .bz-grid button:nth-child(6){grid-area:2/1}
}
.bz.hud:has(.results:not([hidden])) :is(.bz-buy,.bz-strip,.bz-watch){display:none}
@container (width<960px){
 .bz .bz-strip{display:none}
 .bz .match-tools .bz-voice{inset:auto 3% 2%;width:94%;max-height:38%;transform:none}
 .bz.hud:has(.bz-voice:not([hidden])) .results{inset:0 0 42%}
 .bz .match-tools .bz-buy{bottom:30%}
 .bz .bz-grid button{padding:.5em}
}

.bz {
  ${palette}
  position:absolute;inset:0;overflow:hidden;isolation:isolate;color:#faffff;box-sizing:border-box;
  font:600 15px/1.25 Arial,sans-serif;font-variant-numeric:tabular-nums;font-synthesis:none;container-type:size;
  & *,& *:before,& *:after{box-sizing:border-box}
  &[hidden],& [hidden]{display:none!important}
  & svg{width:1.35em;height:1.35em;vertical-align:middle;flex:none}
  & h1,& h2,& h3,& p{margin:0;color:inherit}
  & h2{font:2.35em/.98 var(--num);letter-spacing:.03em;text-transform:uppercase;overflow-wrap:anywhere}
  & h3{font-size:1.05em;letter-spacing:.04em;text-transform:uppercase}
  & small{display:block;font:500 .88em/1.35 Arial,sans-serif;color:var(--pale)}
  & kbd{display:inline-grid;place-items:center;font:bold .86em/1 Arial,sans-serif;width:3.2em;height:1.65em;border:1px solid #ffffff70;border-radius:2px;color:#fff;white-space:nowrap}
}
.stage[data-live=lobby]:has(.selector-shade) .hudtop{display:none}
/* Share the host's top row on short landscape phones so the gun still has
   space above its stats when the controller legend is visible. */
@media (560px <= width < 740px) and (height < 380px) {
  .stage[data-live=lobby] .bz.lobby:has(.firearm){padding-top:var(--top)}
  .stage[data-live=lobby] .bz.lobby:has(.firearm) nav{margin-inline:calc(var(--left) + 50px - var(--pad)) calc(var(--right) + 258px - var(--pad))}
  .stage[data-live=lobby] .bz.lobby:has(.firearm) nav button{font-size:12px;padding-inline:2px}
  .stage[data-live=lobby] .bz.lobby:has(.firearm) nav .rank-badge{display:none}
}
.bz.lobby {
  container-name:lobby;z-index:10;display:flex;flex-direction:column;touch-action:pan-x pan-y;--pad:clamp(14px,3.6vmin,48px);
  padding:max(var(--pad),env(safe-area-inset-top)) max(var(--pad),env(safe-area-inset-right)) max(var(--pad),env(safe-area-inset-bottom)) max(var(--pad),env(safe-area-inset-left));
  background:linear-gradient(90deg,#070b0ec7,#070b0e59 26%,transparent 42% 60%,#070b0e8c),linear-gradient(#070b0ea6,transparent 18%,transparent 68%,#070b0eb3);
  &:before{content:"";position:absolute;inset:0;z-index:-1;background:repeating-linear-gradient(45deg,#ffffff0b 0 2px,transparent 2px 7px),repeating-linear-gradient(-45deg,#ffffff0b 0 2px,transparent 2px 7px);mask-image:linear-gradient(100deg,black,transparent 45%)}
  &[data-screen=loadout],&[data-screen=respawn]{background:transparent}
  &[data-screen=loading]{background:radial-gradient(circle at 50% 45%,#0b1216b8,#05090bf2 75%)}
  &[data-screen=loadout]:before,&[data-screen=respawn]:before{display:none}
  & button,& input{color:inherit;font:inherit;border:0;margin:0;min-width:0;touch-action:manipulation}
  & button{display:flex;align-items:center;justify-content:center;gap:.6em;min-height:3em;cursor:pointer;background:#ffffff0c;padding:.55em .85em;border-radius:2px;line-height:1.12;text-align:left;transition:background .12s}
  & button:disabled{cursor:default}
  & button:enabled:hover{background:#ffffff22}
  & button:active{transform:translateY(1px)}
  & :focus-visible{outline:3px solid var(--gold);outline-offset:-3px}
  &.still button{transition:none;transform:none}
  & nav,& .tabs{display:flex;align-items:stretch;gap:2px;background:#0c1216e6}
  & nav{${glass}overflow-x:auto;scrollbar-width:none;width:100%;flex:none;box-shadow:inset 0 -1px #4fe9da50,0 5px 18px #0003}
  & nav>.wordmark{width:min(20%,190px);height:auto;align-self:center;margin-left:auto}
  & nav button{border-radius:0;white-space:nowrap;flex-shrink:0;min-height:48px;padding-inline:clamp(.7em,2vw,2.6em);text-transform:uppercase;letter-spacing:.09em;font:1.32em/1 var(--num);background:transparent}
  & nav button svg{width:1em;height:1em}
  & .tabs button{flex:1;font:1.18em/1.1 var(--num);letter-spacing:.06em;text-transform:uppercase;padding:.45em}
  & button[aria-pressed=true]:not(.setting){color:var(--mint);background:var(--blade);box-shadow:inset 0 -2px var(--mint),inset 0 -9px 15px #4fe9da12}
  & .tabs{overflow:hidden;flex:none;border-bottom:1px solid var(--line)}
  & .tabs button{border-radius:0;min-width:0}
  & .rank,& .crest{display:flex;align-items:center;gap:.55em;color:var(--gold)}
  & .rank{margin-left:auto;padding:0 1em;font:1.6em/1 var(--num)}
  & .rank svg{width:1.8em;height:1.8em}
  & .wordmark+.rank{margin-left:1em}
  & main{flex:1;display:flex;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:1.2em 0 0;touch-action:pan-x pan-y}
  & section{margin:auto}
  & .panel{${glass}padding:clamp(15px,2.8vmin,32px);display:flex;flex-direction:column;gap:.75em;max-width:100%;min-width:0}
  & :is(.setup,.studio,.specs,.pause,.rule-dialog,.preferences,.career){clip-path:var(--cut)}
  & h2{letter-spacing:.045em;text-shadow:var(--edge-glow)}
  /* Two leaning blades mark a panel's title, as in the zero of the wordmark. */
  & .panel:not(.specs)>h2:before{content:"";display:inline-block;width:.26em;height:.7em;margin:0 .42em 0 .1em;background:var(--twin);transform:skewX(-22deg)}
  & .panel>h3,& .privacy h3{font:1.3em/1.1 var(--num);letter-spacing:.14em;color:#dfe9eb}
  & .home{width:100%;min-height:100%;display:flex;justify-content:space-between;align-items:center;gap:1em}
  & .champion{position:absolute;inset:12% 0 3% 27%;width:42%}
  & .champion,& .model{cursor:grab;touch-action:none;user-select:none}
  & .champion:active,& .model:active{cursor:grabbing}
  & .model{position:relative}
  & .framing{display:flex;align-items:center;gap:.4em;position:absolute;bottom:1.1em;left:50%;transform:translateX(-50%);white-space:nowrap;color:#e5fffc;background:#0b121bd9;border:1px solid var(--line);border-radius:2px;padding:4px 6px 4px 16px;font-size:.85em}
  & .framing button{border-radius:2px;min-height:2.5em}
  & .studio{display:flex;align-items:center;justify-content:space-between;gap:.7em .75em;flex-wrap:wrap;width:100%;overflow:hidden;padding:.85em 1em;font:600 14px/1.2 Arial,sans-serif;${glass}color:var(--mint)}
  & .studio .op-meta{min-width:0;flex:1;overflow:hidden}
  & .studio .op-meta strong{display:block;font:1.65em/1 var(--num);letter-spacing:.04em;color:white;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  & .studio small{font-size:11px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  & .studio .op-change{flex:none;white-space:nowrap;font:600 .95em/1 var(--num);letter-spacing:.12em;text-transform:uppercase;font-style:normal;color:var(--mint);padding:.48em .78em;border:1px solid #4fe9da4a;background:#4fe9da14}
  & .studio:enabled:hover .op-change{background:#4fe9da2c;border-color:var(--mint)}
  /* The weapon in hand, on its own line under the name. */
  & .op-kit{order:1;flex:1 0 100%;display:flex;align-items:center;gap:.8em;min-width:0;padding-top:.65em;border-top:1px solid #bceaff21;color:#c6d8df}
  & .op-kit svg{width:5.4em;height:1.8em}
  & .op-kit b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:1.2em/1 var(--num);letter-spacing:.07em}
  & .squadded .op-kit{display:none}
  & .kit:has(.roster){height:100%;overflow:hidden}
  & .kit .roster{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:max-content;gap:.55em;flex:1;overflow-y:auto;scrollbar-width:thin;overscroll-behavior:contain}
  & .roster button{border-radius:0;clip-path:var(--notch);overflow:hidden;justify-content:flex-start;padding:0;position:relative;gap:.7em}
  & .roster img{width:40%;height:auto;aspect-ratio:.92;object-fit:cover}
  & .roster span{font:1.5em/1.05 var(--num);letter-spacing:.03em;min-width:0}
  & .roster small{font-size:12px;letter-spacing:0}
  & .roster em{display:inline-block;margin-top:.5em;padding:.22em .5em .2em .55em;font:600 9.5px/1 Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--mint);background:#4fe9da17;border-left:2px solid var(--mint)}
  & .kit>.roster~.default-op{background:#0f2424}
  & .roster i{position:absolute;top:5px;right:7px;font-style:normal;color:var(--mint)}
  & .default-op{border-radius:2px;color:var(--mint);border:1px solid #4fe9da50;text-align:center;padding:1em}
  & nav .connection{margin-left:auto;flex-shrink:1;display:flex;max-width:33%;white-space:normal;overflow-wrap:anywhere;gap:.65em;font:600 .9em Arial,sans-serif;letter-spacing:0;text-transform:none;color:var(--mint);background:#14383166}
  /* The rotating character's drag area extends above the stage on short windows. */
  & nav,& .link-notice{position:relative;z-index:1}
  & nav .connection.guest{background:#12312fc9;color:var(--mint);box-shadow:inset 0 0 0 1px #45efcd63}
  ${canStream() ? '& nav .connection.guest::before{content:"";flex:none;width:23px;height:23px;background:url("/favicon.svg") center/contain no-repeat}' : ""}
  & nav .connection.guest em{display:none}
  & nav .connection.linked{gap:0;min-width:0;color:#d6e6f2;background:#192737}
  & nav .connection.linked span{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
  & nav .connection.linked em{font:500 11px/1.2 Arial,sans-serif;white-space:nowrap;color:#b7c8d7}
  & nav .connection.linked.synced em{color:var(--mint)}
  & .link-notice{display:flex;align-items:center;gap:.5em;background:#0c181df7;box-shadow:inset 3px 0 var(--mint);padding:6px 8px 6px 12px;margin:6px 0 0 auto;max-width:100%;flex:none;font:600 14px/1.25 Arial,sans-serif}
  & .link-notice div{min-width:0;padding-inline-end:8px}
  & .link-notice small{display:block;font-size:.9em;color:#c6d4d8;font-weight:400;margin-top:2px}
  & .link-notice button{flex:none;padding:0 .9em;min-height:44px}
  & .link-notice .again{color:#0a201f;background:var(--mint)}
  & .link-notice .again:enabled:hover{background:#abfff4}
  & nav .connection.synced{color:var(--mint);background:#14383199;box-shadow:inset 0 -2px #4fe9da99}
  & nav .connection b{flex:none;display:grid;place-items:center;margin-right:.5em}
  & nav .connection b svg{width:17px;height:17px}
  & nav .rank{margin-left:.4em}
  & nav .rank-btn{margin-left:.35em;gap:.55em;padding-inline:clamp(.65em,1.3vw,1.25em);border-left:1px solid var(--line)}
  & nav .rank-btn .rank-badge{display:inline-flex;align-items:center;gap:.32em;color:var(--gold);font:1.18em/1 var(--num);padding-left:.45em;margin-left:.15em;border-left:1px solid #ffffff1c}
  & nav .rank-btn .rank-badge svg{width:1.35em;height:1.35em}
  & .preferences.account{width:min(100%,1010px)}
  & .privacy{display:grid;grid-template-columns:1fr 1.16fr;gap:2em;padding-top:1.25em}
  & .privacy h3{margin-bottom:.5em}
  & .privacy button{width:100%;margin-bottom:.4em;border-radius:2px}
  & .account-id{display:flex;align-items:center;gap:1em;margin-bottom:1.5em}
  & .account-avatar{display:grid;place-items:center;flex:none;width:2.05em;height:2.05em;border-radius:2px;font:2em var(--num);color:var(--mint);background:#224340}
  & nav .connection.portable{width:auto;color:var(--mint)}
  & .account-actions a.primary-link{display:inline-flex;align-items:center;min-height:44px;margin-top:1em;padding:0 1em;text-decoration:none;border-radius:2px}
  & .account-actions .primary-link{background:var(--mint);color:#0b2523}
  & .account-actions .primary-link:enabled:hover{background:#91fff6}
  & .account-actions :disabled{opacity:.5}
  @container (width < 850px){
    & .privacy{grid-template-columns:1fr}
    & nav .connection{font-size:11px;max-width:12em}
    & .framing span{display:none}
    & .framing{padding:2px;bottom:0}
    & .studio{font-size:11px;padding:.55em}
    & .studio small{font:12px var(--num);letter-spacing:.08em}
  }
  & .brand{position:relative;align-self:flex-start;margin-top:clamp(0px,5cqh,64px);width:clamp(250px,25cqw,470px);display:grid;gap:clamp(14px,2.6cqmin,30px);filter:drop-shadow(0 6px 26px #05090bcc)}
  & .brand>svg,& .loading>svg{width:100%;height:auto}
  & .stitch{height:3px;background:linear-gradient(90deg,var(--mint) 0 34px,transparent 0 40px,#ffffff30 0 calc(100% - 28px),transparent 0 calc(100% - 22px),var(--gold) 0)}
  & .setup{position:relative;width:clamp(340px,27cqw,475px)}
  & .cycle,& .setting,& .room{display:flex;align-items:center;justify-content:space-between;gap:.5em}
  & .cycle span,& .setting span{color:var(--pale);font-size:.92em}
  & .cycle strong{margin-left:auto;min-width:0;text-align:right;overflow-wrap:anywhere}
  & .cycle i{font:700 1.5em/1 Arial;color:var(--mint);white-space:nowrap}
  & .cycle:disabled i{visibility:hidden}
  & .setup small,& .kit>small{margin-top:-.55em;padding-left:.8em}
  & .cta{background:var(--amber);color:#17120a;font:2.15em/1 var(--num);letter-spacing:.06em;box-shadow:0 0 26px #ffa62e4d;clip-path:var(--cut);justify-content:space-between;text-transform:uppercase;min-height:1.95em;padding:.35em .7em}
  & .cta:enabled:hover{background:linear-gradient(100deg,#ffe09a,#ffb950 70%)}
  & .cta:focus-visible{outline-color:white;outline-offset:-4px}
  & .cta:disabled{background:#829193}
  & .code>div{display:grid;grid-template-columns:repeat(6,1fr);gap:3px}
  & .code output{width:100%;text-align:center;color:var(--mint);overflow-wrap:anywhere}
  & .code button{min-width:2.9em;padding:.4em}
  & .ranked{color:var(--gold);border:1px solid #ffca6955}
  & .room input{width:45%;flex:1;background:#060b0d;padding:.8em;user-select:text}
  & .room input::placeholder{color:var(--pale)}
  & .room button{font-size:.9em}
  & [role=status]:not(:empty){position:absolute;bottom:5px;left:50%;transform:translateX(-50%);padding:.65em 1.2em;background:#071216;color:var(--mint);text-align:center;pointer-events:none}
  & .smith{display:grid;grid-template-columns:clamp(340px,32%,460px) 1fr;grid-template-rows:minmax(0,1fr);gap:1.1em 2em;width:min(100%,1480px);height:100%}
  & .attachment{padding:.7em;background:var(--glint) top/100% 1px no-repeat,#ffffff06;border:1px solid var(--line)}
  & .part-title{display:flex;align-items:center;gap:.45em;font-size:.78em;color:var(--mint);letter-spacing:.09em;text-transform:uppercase}
  & .part-title b{margin-right:auto}
  & .pips{display:flex;gap:3px}
  & .pips i{background:#ffffff36;width:10px;height:3px}
  & .pips i.lit{background:var(--mint);box-shadow:0 0 7px #4fe9da88}
  & .attachment strong{display:block;margin-top:.22em}
  & .parts{display:flex;gap:3px;flex-wrap:wrap;margin:.45em 0}
  & .parts .part{flex:1 0 auto;font-size:12px;min-height:34px;padding:.4em .5em;white-space:nowrap;border:1px solid var(--line)}
  & .part[aria-pressed=true]{border-color:#4fe9da88;border-top-color:var(--mint)}
  & .smith>.slots{grid-column:1/-1}
  & .smith:has(>.slots){grid-template-rows:auto minmax(0,1fr)}
  & .kit{overflow:auto;scrollbar-width:thin;align-self:center;max-height:100%}
  & .display{display:flex;flex-direction:column;min-height:0}
  & .model{flex:1}
  &[data-screen=loadout] main,&[data-screen=respawn] main{overflow:visible}
  & .specs{display:grid;grid-template-columns:repeat(3,1fr);gap:1em 2em;font-size:.93em}
  & .specs h2{grid-column:1/-1}
  & .specs .bio{grid-column:1/-1;max-width:44em}
  & .specs .bio b{float:none;color:var(--mint);font:1.3em/1 var(--num);letter-spacing:.08em;text-transform:uppercase}
  & .specs .bio p{margin:.5em 0 .6em;font-size:1.08em;line-height:1.45}
  & .specs svg{width:2.8em;height:1em;margin-right:.5em;color:var(--mint)}
  & .specs b{float:right}
  & .track{display:flex;height:5px;background:#ffffff24;margin-top:.45em}
  & .track i{background:#e0e9ea}
  & .track .gain{background:var(--mint)}
  & .track .loss{background:var(--red)}
  & .preferences{width:min(100%,740px);gap:.55em}
  & .setting{padding:.65em 1em;min-height:3em;background:#ffffff0c}
  & .setting[aria-pressed=true] strong{color:var(--mint)}
  & .setting input{margin-left:auto;width:42%;accent-color:var(--mint);height:1.7em;touch-action:none}
  & output{width:3.5em;text-align:right}
  & .setting kbd,& .shortcuts kbd{flex:none;width:auto;min-width:4em;padding:.3em .6em}
  & .shortcuts{display:grid;gap:.3em;margin:0}
  & .shortcuts>div{display:flex;align-items:center;justify-content:space-between;gap:.8em;padding:.5em 1em;background:#ffffff08;color:var(--pale);font-size:.92em}
  & .shortcuts dd{margin:0;text-align:right}
  & .shortcuts kbd{max-width:100%;height:auto;min-height:1.9em;white-space:normal}
  & .preferences>h3{margin-top:.7em}
  & .account-id>div:last-child{min-width:0;overflow-wrap:anywhere}
  & .finishes{display:grid;gap:.6em;margin:.65em 0}
  & .finishes .swatch{display:block;height:.65em;margin-bottom:.55em}
  & .kit .finishes{grid-template-columns:repeat(2,minmax(0,1fr));font-size:14px}
  & .finish{display:block;text-align:left;padding:.8em;line-height:1.3}
  & .finish span{display:block;font-size:.92em;margin:.45em 0;color:var(--gold)}
  & .finish[aria-disabled=true]{cursor:default;background:#ffffff08;color:var(--pale)}
  & .finish[aria-disabled=true] .swatch{opacity:.55}
  & .bz-resets{display:flex;gap:.45em;flex-wrap:wrap}
  & .bz-resets button{flex:auto;font-size:.89em;min-height:2.6em;border:1px solid var(--line)}
  /* Wave 38C — settings that show what they change. */
  & :is(.quick-profile,.visual-summary,.hud-preview){flex:none;min-width:0;background:var(--glint) top/100% 1px no-repeat,#ffffff06;border:1px solid var(--line)}
  & .quick-profile{padding:.6em}
  & .quick-profile p{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.3em .8em;margin:0 0 .55em;font:1.05em/1 var(--num);letter-spacing:.12em;text-transform:uppercase;color:var(--pale)}
  & .quick-profile p b{font-weight:400;color:var(--mint)}
  & .quick-profile[data-profile=custom] p b{color:var(--gold)}
  & .quick-profile>div{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
  & .quick-profile button{flex-direction:column;gap:.3em;min-height:3.5em;padding:.45em .3em;text-align:center;border:1px solid var(--line)}
  & .quick-profile button[aria-pressed=true]{border-color:#4fe9da88}
  & .quick-profile button strong{font:1.35em/1 var(--num);letter-spacing:.05em;text-transform:uppercase}
  & .quick-profile button small{font-size:.74em;color:var(--pale)}
  & .visual-summary{display:flex;flex-wrap:wrap;align-items:center;gap:.5em 1.3em;padding:.55em .8em}
  & .visual-summary .readout{display:flex;align-items:center;gap:.45em;font-size:.86em;color:var(--pale)}
  & .visual-summary .readout b{font:1.9em/1 var(--num);letter-spacing:.03em;color:white}
  & .visual-summary svg{width:3em;height:1.9em;fill:#4fe9da2e;stroke:var(--mint);stroke-width:1.5}
  & :is(.visual-summary,.hud-preview) ul{display:flex;flex-wrap:wrap;gap:4px;margin:0;padding:0;list-style:none}
  & .visual-summary ul{margin-left:auto}
  & :is(.visual-summary,.hud-preview) li{padding:.55em .65em;font:600 11px/1 Arial,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:var(--mint);background:#4fe9da17;border:1px solid #4fe9da4a;border-radius:2px}
  & :is(.visual-summary,.hud-preview) li.off{color:#93a2a9;background:#ffffff05;border-color:#ffffff17}
  & .visual-summary>small{flex-basis:100%;font-size:.74em;color:var(--pale)}
  & .hud-preview{padding:6px}
  & .hud-preview ul{padding-top:6px}
  & .hud-scene{position:relative;display:grid;grid-template-columns:1fr 1fr;height:140px;overflow:hidden}
  & .hud-scene>div{position:relative}
  & .hud-scene .day{background:linear-gradient(#9fd2ff,#f6fbff 60%,#f4e6c1 60%,#d2b77f)}
  & .hud-scene .night{background:radial-gradient(45% 40% at 82% 62%,#ff2f9266,transparent),radial-gradient(45% 40% at 15% 68%,#12e6ff4d,transparent),linear-gradient(#04060f,#131740 60%,#05060c 60%,#0b0d18)}
  & .hud-scene span,& .hud-scene p{position:absolute;margin:0;white-space:nowrap;color:white;background:#071015d1}
  & .hud-scene span{bottom:5px;left:50%;translate:-50% 0;padding:4px 6px;font:600 10px/1 Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}
  & .hud-scene .net-sample{top:5px;right:5px;padding:4px 7px 3px;font:14px/1 var(--num);letter-spacing:.06em;color:#dfe8ea}
  & .hud-scene .reticle-off{top:50%;left:50%;translate:-50% -50%;padding:6px 9px;font:600 11px/1 Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase}
  /* The reticle and the number are drawn as the match draws them. */
  & .hud-scene .reticle{position:absolute;top:50%;left:50%;color:white}
  & .hud-preview[data-crosshair=mint] .reticle{color:var(--mint)}
  & .hud-preview[data-crosshair=gold] .reticle{color:var(--gold)}
  & .reticle:before{content:"";position:absolute;inset:-2px;border-radius:50%;background:currentColor;box-shadow:0 0 2px 1px #000a}
  & .reticle b{position:absolute;left:-1px;top:0;width:2px;height:9px;background:currentColor;transform-origin:50% 0;box-shadow:0 0 0 1px #000a;transform:translateY(7px)}
  & .reticle b:nth-child(2){transform:rotate(90deg) translateY(7px)}
  & .reticle b:nth-child(3){transform:rotate(180deg) translateY(7px)}
  & .reticle b:nth-child(4){transform:rotate(270deg) translateY(7px)}
  & .hud-scene em{position:absolute;left:calc(50% + 13px);bottom:calc(50% + 13px);font:normal 22px/1 var(--num);color:white;text-shadow:0 1px 2px #000,0 0 4px #000c}
  @container (width < 480px) {
    & .quick-profile>div{grid-template-columns:repeat(2,minmax(0,1fr))}
    & .visual-summary ul{margin-left:0}
    & .hud-scene{height:124px}
  }
  & .finishes .swatch{height:2.3em;width:100%;border-radius:2px;border:1px solid #ffffff40}
  & .finishes .track{margin:.5em 0}
  & .kit>*{flex-shrink:0}
  & .kit .gun{justify-content:flex-start;gap:1em;padding:.8em}
  & .gun svg{width:5em;height:2em}
  & .gun small{margin-top:.25em}
  & .specs .damage{grid-column:1/-1;display:flex;justify-content:space-between;padding:.55em 0;border-block:1px solid var(--line);color:var(--pale)}
  & .damage strong{color:var(--gold)}
  & .damage span:nth-child(3) strong{color:white}
  & .damage span:nth-child(4) strong{color:#c3cbd1}
  & .loading{width:min(88%,560px);display:grid;gap:1.1em;text-align:center}
  & .loading h2{font-size:2.6em;color:var(--gold)}
  & .loading .bar{height:4px;background:#ffffff26;overflow:hidden}
  & .loading .bar i{display:block;width:40%;height:100%;background:linear-gradient(90deg,var(--mint),var(--gold));animation:bz-load 1.1s ease-in-out infinite}
  & .pause{width:min(100%,355px)}
  & .pause .loss{color:var(--red)}
  @container (width < 1100px) {
    & nav>.wordmark{display:none}
    & .wordmark+.rank{margin-left:auto}
    & nav button{padding-inline:.75em}
  }
  @container (height < 655px) {
    & main{padding-top:.6em}
    & .panel{padding:12px;gap:.5em;font-size:14px}
    & .setup button:not(.cta),& .kit button,& nav button{min-height:2.6em}
    & .setup .cta{min-height:1.9em}
    & .specs{gap:.75em}
    & .specs h2{font-size:1.5em}
  }
  @container (height < 485px) and (width >= 710px) {
    & .kit h2{display:none}
    & .kit .gun{padding:.4em;font-size:13px}
    & .kit .gun svg{width:4em}
    & .kit .tabs button{min-height:2.3em}
    & .home{align-items:flex-start}
    & .champion{display:block;inset:30% auto 1% 0;width:40%}
    & .brand{position:sticky;top:1em;width:36cqw}
    & .specs{font-size:11px;padding:8px;gap:.5em}
  }
  /* Up to ten buttons under each other are taller than the phone: two columns, with Resume and the title across both. */
  @container (height < 480px) and (width >= 480px) {
    & .pause{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:min(100%,640px)}
    & .pause>:is(h2,.cta){grid-column:1/-1}
    & .pause>.stitch{display:none}
    & .pause button{min-height:40px}
  }
  @container (width < 710px) {
    & nav>.wordmark{display:none}
    & .wordmark+.rank{margin-left:auto}
    & nav button{font-size:clamp(12px,2.8cqw,16px);letter-spacing:0;flex:1 0 auto;padding:.45em;flex-direction:column;gap:.25em}
    & nav .connection{flex:none;max-width:9em;white-space:normal;text-align:center;overflow-wrap:anywhere}
    & .rank{display:none}
    & .home{position:relative;flex-direction:column;gap:1.2em}
    & .champion{display:block;position:relative;inset:auto;width:100%;height:clamp(152px,27cqh,290px);flex:none;margin-bottom:-1.2em}
    & .brand .sub{display:none}
    & .brand{position:absolute;left:2%;top:10%;align-self:center;margin:0;width:32%;gap:5px}
    & .setup{width:min(100%,450px)}
    & .home .brand{top:6px;left:0}
    & .studio{flex-direction:column;gap:4px;text-align:center}
    & .studio .op-meta{flex:none}
    & nav .rank-btn{display:grid;grid-template-columns:auto auto;justify-items:center;gap:3px}
    & nav .rank-btn .rank-badge{grid-area:1/2/3}
    & .panel{font-size:14px;padding:13px}
    & .smith{display:flex;flex-direction:column-reverse;gap:.7em}
    & .smith>.slots{order:1;flex:none}
    & .display{height:42%;flex:none}
    & .specs{font-size:11px;gap:.65em;padding:9px}
    & .specs h2{font-size:1.55em}
    & .kit{width:100%;flex:1;gap:.6em}
    & .smith:has(.roster) .display{height:55%}
    & .kit:has(.roster){min-height:0}
    & .kit>.roster~*{font-size:17px;padding:.55em;min-height:40px}
    & .smith:has(.roster){justify-content:center}
    & .kit .gun{font-size:13px;padding:.55em}
    & .kit h2{display:none}
    & .tabs button{font-size:12px}
    & .finishes{gap:.35em;font-size:.9em}
    & .setting{padding:.55em;font-size:13px}
    & .setting input{width:36%}
  }
  @container (width < 480px) {
    & .privacy{grid-template-columns:minmax(0,1fr);gap:1em}
    & .account-id{overflow-wrap:anywhere}
    & .parts .part{min-height:40px}
    & .roster span{font-size:18px}
    & .roster small{font-size:11px}
    & .roster button{gap:6px}
  }
  /* Gunsmith only. The in-match bar and the blade keep their own layout. */
  &.kit-notice>[role=status]:not(:empty){pointer-events:none;cursor:default;border-left:3px solid var(--mint)}
  & .smith.firearm .slots{position:relative}
  & .gun-list{display:grid;gap:inherit}
  & .smith .build-tools{display:flex;gap:6px}
  & .build-tools button{flex:1 0 auto;border:1px solid #b8dce038;color:#def6f5;font:600 13px/1.1 Arial,sans-serif;min-height:36px;padding:.5em;gap:.5em}
  & .build-tools button:enabled:is(:hover,:focus-visible){color:var(--mint);border-color:var(--mint);background:#4fe9da16}
  & .build-tools button:disabled{color:#97a6ae;background:#ffffff04;border-color:#ffffff12}
  & .build-tools .ask{color:#ffafbc;border-color:#ff607a}
  & .smith :is(.gun,.part)[aria-pressed=false]:is(:hover,:focus-visible){border-color:var(--gold);background:#ffb84a16;box-shadow:inset 0 -2px var(--gold)}
  & .firearm .display{min-width:0;container:gun / inline-size}
  & .ballistics{--good:#5af5a2;--bad:#ff637e;flex:none;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.25em 2em;color:var(--pale);font-size:14px}
  & .ballistics h2{display:flex;align-items:center;color:white}
  & .ballistics .comparing{margin-left:auto;font:normal .72em/1 var(--num);letter-spacing:.06em;color:var(--mint);text-shadow:none}
  & .ballistics[data-compare] .comparing{color:var(--gold)}
  & .ballistics .comparing svg{width:1.35em;color:inherit}
  & .ballistics .damage{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:inherit;padding:1em 0}
  & .ballistics :is(b,strong){display:flex;align-items:center;gap:.55em;float:none;margin-top:.12em;color:white;font-size:1.25em;line-height:1.3;white-space:nowrap}
  & .ballistics .damage>div:first-child strong{color:var(--gold)}
  & .ballistics .damage small{margin-top:.15em}
  & .ballistics .delta{display:inline-block;padding:.14em .4em;border-radius:2px;line-height:1;font-size:.8em;font-style:normal}
  & .ballistics .delta.gain{color:var(--good);background:#19df7824}
  & .ballistics .delta.loss{color:#ff8396;background:#ff325c29}
  & .ballistics .track{height:6px;background:#b9e3f420}
  & .ballistics .track .gain{background:var(--good)}
  & .ballistics .track .loss{background:var(--bad)}
  & .ballistics .track i+i{min-width:3px;box-shadow:inset 1px 0 #081119}
  @container gun (width < 860px) {
    & .ballistics{font-size:12px;gap:.85em 1.25em;padding:16px}
    & .ballistics h2{font-size:2em}
  }
  @container gun (width < 620px) {
    & .ballistics{font-size:11px;gap:6px 9px;padding:8px 10px}
    & .ballistics h2{font-size:1.75em;white-space:nowrap}
    & .ballistics .damage{padding:3px 0}
    & .ballistics :is(b,strong){margin-top:0;font-size:1.14em;gap:.35em}
    & .ballistics b{flex-direction:column;align-items:start;gap:1px;height:32px}
    & .ballistics .delta{font-size:11px;padding:.12em .25em}
    & .ballistics .track{height:4px;margin-top:3px}
    & .ballistics .damage small{font-size:10px}
  }
  @container gun (width < 340px) {
    & .ballistics{gap:5px 7px;padding:7px;font-size:10px}
    & .ballistics h2>svg{display:none}
    & .ballistics .delta{font-size:10px}
    & .ballistics b{height:31px}
  }
  @container lobby (width < 1350px) {
    & .smith.firearm .slot svg{display:none}
    & .smith.firearm .slot{grid-template-columns:minmax(0,1fr)}
  }
  @container lobby (width < 960px) {
    & .smith.firearm .slot[aria-pressed=true]{position:static;backdrop-filter:none;transform:none}
    & .smith.firearm .slot[aria-pressed=true] small{display:block;position:absolute;left:0;bottom:0;font-size:11px;color:#e4f2f4;pointer-events:none}
    & .smith.firearm .slot-state{align-self:start;padding-top:2px}
    & .smith.firearm .slot-tools{grid-template-columns:1fr repeat(3,42px)}
  }
  @container lobby (width < 710px) {
    & .smith.firearm{gap:7px}
    & .smith.firearm .display{height:48%;min-height:202px}
    & .smith.firearm .kit{padding:9px;gap:7px;min-height:0}
    & .build-tools button{font-size:12px;padding-inline:.3em}
    & .smith .attachment{padding:7px}
    & .gun-list{grid-template-columns:repeat(2,minmax(0,1fr))}
    & .kit .gun-list .gun{display:grid;grid-template-columns:auto 1fr;gap:3px 7px;font-size:12px;padding:6px}
    & .gun-list .gun span{display:contents}
    & .gun-list .gun svg{height:1.4em;width:3em}
    & .gun-list .gun small{grid-column:1/-1;margin:0}
  }
  @container lobby (width < 360px) {
    & .smith.firearm .slot[aria-pressed=true] small{font-size:10px}
    & .smith .parts .part{font-size:11px;padding-inline:.25em}
  }
  @container lobby (height < 480px) or ((width < 360px) and (height < 560px)) {
    & .smith.firearm .display{min-height:236px}
    & .ballistics{padding:6px;gap:4px 8px;font-size:10px}
    & .ballistics h2{font-size:1.6em}
    & .ballistics .damage small{display:none}
    & .ballistics .track{height:3px;margin-top:2px}
    & .ballistics b{height:28px;gap:0}
  }
  @container lobby (height < 480px) {
    & .smith.firearm{display:grid;grid-template-columns:46% minmax(0,1fr);gap:5px 10px}
    & .smith.firearm .slots{order:0;gap:4px;grid-column:1}
    & .smith.firearm .display{height:auto;min-height:0;grid-area:1/2/-1/3}
    & .smith.firearm .kit{height:100%}
    & .build-tools button{flex:1 1 auto;font-size:11px;gap:4px}
  }
  @container lobby (width < 710px) and (height < 480px) {
    & .smith.firearm .slot-row{grid-template-columns:1fr 1fr 1fr 1.3fr 1fr}
    & .smith.firearm .slot b{font-size:12px;letter-spacing:0}
    & .smith.firearm .slot-tools{grid-template-columns:1fr repeat(3,32px)}
    & .smith.firearm .slot-tools button{width:32px}
    & .smith.firearm .slot[aria-pressed=true] small{font-size:10px}
    & .kit .gun-list{grid-template-columns:1fr}
    & .kit .tabs button{padding-inline:1px}
    & .kit .build-tools svg{display:none}
  }
  @container lobby (width < 710px) and (height < 300px) {
    &:has(.firearm) main{padding-top:4px}
    & .ballistics{line-height:1.1;padding-block:4px;row-gap:3px}
    & .ballistics b{height:26px;line-height:1.1}
  }
  & .behind-rules{display:contents}
  & .rule-shade{position:absolute;inset:0;display:flex;background:#03090dbd;backdrop-filter:blur(7px);padding:12px;z-index:3}
  & .rule-dialog{width:min(100%,510px);max-height:100%;border-top:3px solid var(--mint)}
  & .rule-dialog .bz-rules{overflow:auto;overscroll-behavior:contain;padding:3px}
  & .rule-dialog strong{font:1.65em var(--num);text-transform:uppercase}
  & .rule-dialog select{min-height:36px}
  & .rule-dialog .cta{justify-content:center;flex:none;font-size:1.6em}
  & .home{height:100%;min-height:0;gap:0}
  @container (width >= 1050px) {
    & .home:not(.squadded) .champion .framing{left:calc(var(--pad) - 27cqw);transform:none}
  }
  /* Obsidian glass: each edge is lit from its own side, and the cut corner keeps its line. */
  & .home .setup{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:1fr 3.9fr 2.2fr repeat(2,1fr) 1.5fr .9fr;
    width:clamp(342px,31cqw,475px);height:min(100%,660px);gap:clamp(5px,1cqh,10px);padding:clamp(10px,2cqh,20px);border:0;
    background:linear-gradient(90deg,var(--gold),#ffb84a80 42%,#ffffff33) top/100% 2px no-repeat,
      linear-gradient(135deg,transparent calc(50% - 1.5px),#4fe9dab3 0 50%,transparent 0) 100% 100%/12px 12px no-repeat,
      linear-gradient(#ffffff40,#ffffff14 34%,#4fe9da4d) 0 0/1px 100% no-repeat,
      linear-gradient(#ffffff30,#ffffff0d) 100% 0/1px calc(100% - 12px) no-repeat,
      linear-gradient(90deg,#4fe9da73,#ffffff1f) 0 100%/calc(100% - 12px) 1px no-repeat,
      radial-gradient(130% 42% at 50% 100%,#ffa62e1f,transparent),
      linear-gradient(168deg,#15222be0,#080e13f0 46%,#05090df2)}
  & .home .setup:has([data-do="cycle:squadSize"]){height:min(100%,718px);grid-template-rows:1fr 3.9fr 2.2fr repeat(3,1fr) 1.5fr .9fr}
  & .home .setup:has([data-do=online]){height:min(100%,820px);grid-template-rows:1fr 3.4fr 2.2fr repeat(6,1fr) 1.4fr}
  & .home .setup button,& .home .room input{min-height:0;padding-block:0;border-radius:0}
  & .home .room input{height:100%;border:1px solid var(--line);font-size:.93em}
  /* Local / Online is one switch with two positions. */
  & .home .setup>.tabs{gap:3px;padding:3px;border:0;background:#04090db8;box-shadow:inset 0 0 0 1px #bceaff29}
  & .home .setup>.tabs button{color:#a9bdc6;background:none;letter-spacing:.1em}
  & .home .setup>.tabs button:enabled:hover{color:white;background:#ffffff12}
  & .home .setup>.tabs button[aria-pressed=true]{color:#e9fffb;background:linear-gradient(#4fe9da42,#4fe9da17);box-shadow:inset 0 0 0 1px #4fe9da70,inset 0 -2px var(--mint);text-shadow:0 0 14px #4fe9da8c}
  /* Everything between the cards and Play stays quiet. */
  & .home .rules-pill,& .home .servers,& .home .cycle,& .home .bz-invites button{border:1px solid #bceaff24;background:#0a151ca8}
  & .home :is(.rules-pill,.servers,.cycle,.bz-invites button):enabled:hover{border-color:#4fe9da80;background:#15282fc7}
  & .home .rules-pill{font-size:.92em;justify-content:flex-start;color:white}
  & .home .rules-pill svg{color:var(--mint)}
  & .home .rules-pill .details{margin-left:auto;min-width:0;text-align:right;font-weight:500;color:var(--pale)}
  & .home .rules-pill .dot{font-size:0}
  & .home .rules-pill:disabled{color:var(--pale)}
  & .home .servers{color:#dbe8ed;font-size:1em}
  & .home .bz-invites [data-do=friend]{background:#184640;border-color:#4fe9da80}
  /* Play is the one lit thing on the panel. Its plate is drawn inside, so the glow and the focus ring follow the cut corner. */
  & .home .setup .cta{position:relative;isolation:isolate;clip-path:none;background:none;font-size:clamp(20px,4.4cqh,37px);letter-spacing:.09em;
    box-shadow:none;filter:drop-shadow(0 2px 13px #ff9d2480)}
  & .home .setup .cta:before,& .home .setup .cta:after{content:"";position:absolute;inset:0;z-index:-1;clip-path:var(--cut);pointer-events:none}
  & .home .setup .cta:before{background:linear-gradient(90deg,#ffb33c,#ffb33c00 70%) 100% 0/36% 100% no-repeat,
      repeating-linear-gradient(112deg,#17120a26 0 3px,transparent 3px 11px) 100% 0/36% 100% no-repeat,
      linear-gradient(100deg,#ffdc90,#ffb640 52%,#ff9d24);box-shadow:inset 0 1px #fff4cb,inset 0 -2px #a8560a66}
  & .home .setup .cta:after{background:linear-gradient(105deg,transparent 43%,#fffceecc 50%,transparent 57%) 100% 0/260% 100% no-repeat}
  & .home .setup .cta:enabled:hover{background:none;filter:drop-shadow(0 2px 19px #ffab3dbf)}
  & .home .setup .cta:enabled:hover:before{filter:brightness(1.07)}
  & .home .setup .cta:enabled:focus-visible,&[data-device=gamepad] .home .setup .cta:enabled:focus{outline-color:transparent;
    filter:drop-shadow(2px 0 white) drop-shadow(-2px 0 white) drop-shadow(0 2px white) drop-shadow(0 -2px white) drop-shadow(0 2px 15px #ffa62ea6)}
  & .home .setup .cta:disabled{filter:none}
  & .home .setup .cta:disabled:before{background:#829193;box-shadow:none}
  @media (prefers-reduced-motion:no-preference){
    &:not(.still) .home .setup .cta svg{transition:translate .2s}
    &:not(.still) .home .setup .cta:enabled:hover svg{translate:.14em}
    &:not(.still) .home .setup .cta:enabled:is(:hover,:focus-visible):after{background-position:0 0;transition:background-position .75s ease-out}
  }
  & .home .ranked{background:#ffb84a0a;border-color:#ffca6947}
  & .home [data-do="cycle:difficulty"] span:after{content:" · Strength"}
  & .home .cycle strong{color:white}
  & .home .cycle i{border-left:1px solid var(--line);padding-left:.55em}
  & .home .cycle:disabled strong{color:var(--pale)}
  /* Cyan plays in an arena, amber plays for survival. The cards, tiles and symbols all take it from here. */
  & .feature,& .mode-tile{--accent:var(--mint)}
  & .feature.battle,& .mode-tile.battle{--accent:var(--gold)}
  & .feature{--step:34px;position:relative;isolation:isolate;display:grid;gap:0;grid-template-columns:var(--step) minmax(0,1fr) var(--step);min-height:0;
    border:1px solid #bbdfe133;background:linear-gradient(110deg,#15343d,#0a151d 65%);container-type:size}
  & .feature.battle{background:linear-gradient(110deg,#3b2c13,#12161b 65%)}
  & .feature:before{content:"";position:absolute;inset:0 0 auto;height:1px;background:linear-gradient(90deg,var(--accent),#ffffff59 45%,#ffffff14);pointer-events:none}
  & .feature:has(button:enabled:hover),& .feature:focus-within{border-color:var(--accent);box-shadow:0 0 20px color-mix(in srgb,var(--accent) 20%,transparent)}
  & .feature .feature-main,& .feature .step{background:transparent;padding:0}
  & .feature .feature-main:active{transform:none}
  & .feature .feature-main:focus-visible{outline:1px solid var(--accent);outline-offset:0}
  & .feature .step{color:var(--accent);font:28px/1 Arial;background:#04101766}
  & .feature .step:enabled:hover{color:white;background:color-mix(in srgb,var(--accent) 24%,#041017b3)}
  & .feature .step:disabled{color:transparent;background:none}
  & .feature .feature-main{justify-content:flex-start;padding-inline:3.4cqw;gap:3.6cqw}
  & .feature.arena .feature-main{align-items:flex-end;padding-bottom:min(3.4cqw,9cqh)}
  & .feature-main>img,& .feature-main>svg:not(.insignia),& .arena-tile>:is(img,svg,canvas){position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2;pointer-events:none}
  & .feature.arena img{filter:brightness(1.34) saturate(1.12) contrast(1.04)}   /* most arenas are photographed at night */
  & .feature-main>svg g,& .intel-head svg g{display:none}
  & .arena:after,& .arena-tile:after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none}
  & .arena:after{background:linear-gradient(0deg,#040c14f2 0%,#050f18b8 30%,#07131b33 58%,transparent 78%),linear-gradient(90deg,#040d14b0,#040d1459 38%,transparent 60%)}
  /* Slanted bars from the wordmark run out behind the mode. */
  & .playlist:after{content:"";position:absolute;inset:0 0 0 auto;width:46%;z-index:-1;pointer-events:none;mask-image:linear-gradient(90deg,transparent,#000);
    background:repeating-linear-gradient(112deg,color-mix(in srgb,var(--accent) 15%,transparent) 0 3px,transparent 3px 12px)}
  & .feature-main>canvas{position:absolute;top:6%;right:calc(var(--step) + 5px);width:30%;height:43%;border:1px solid #c1fffa73;box-shadow:0 4px 14px #04101980;pointer-events:none}
  /* The stage hides its 3D canvas behind the cover art. These plans are part of the menu. */
  & canvas[data-blueprint]{visibility:visible}
  & .feature-text{display:grid;gap:clamp(2px,3cqh,6px);min-width:0;text-shadow:0 2px 6px #020a10}
  & .kicker{color:var(--accent);text-transform:uppercase;font-size:clamp(10px,2.55cqw,12px);letter-spacing:.14em}
  & .kicker em{font:inherit;letter-spacing:.04em;color:#e6f2f6;padding-left:.75em;margin-left:.5em;border-left:1px solid #ffffff59}
  & .feature-main:enabled:is(:hover,:focus-visible) .kicker em{color:var(--accent)}
  & .feature-main:disabled .kicker em{color:var(--gold)}
  & .feature-main strong,& .arena-tile strong,& .mode-tile strong{font:clamp(21px,7.3cqw,34px)/1 var(--num);text-transform:uppercase;letter-spacing:.04em}
  & .arena strong{font-size:clamp(24px,8.6cqw,39px)}
  & .feature-meta{font:500 clamp(11px,3.2cqw,14px)/1.15 Arial;color:#d6e4ec;text-wrap:pretty}
  & .feature-meta b{font-weight:inherit}
  & .insignia{color:var(--accent,var(--mint));filter:drop-shadow(0 0 8px color-mix(in srgb,currentColor 27%,transparent));width:clamp(30px,12cqw,56px);height:auto}
  & .playlist .insignia{width:clamp(34px,13cqw,58px);max-height:calc(100% - 12px);padding:clamp(4px,1.7cqw,8px);clip-path:var(--notch);background:color-mix(in srgb,var(--accent) 13%,#05101680)}
  /* With room for it each fact has a plate. The dots between them stay for copying and reading aloud. */
  @container (width >= 300px) and (height >= 60px) {
    & .feature-meta .format{display:inline-block;margin-right:.55em;padding:.28em .5em;font-weight:700;font-size:.82em;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);
      background:color-mix(in srgb,var(--accent) 13%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 42%,transparent)}
    & .feature-meta .format+.dot{font-size:0}
  }
  @container (width >= 300px) and (height >= 92px) {
    & .home .setup .feature.arena .feature-main{align-items:flex-end;padding-bottom:min(3.4cqw,9cqh)}
    & .arena .feature-meta{display:flex;flex-wrap:wrap;gap:4px;height:19px;overflow:hidden}
    & .arena .feature-meta .dot{display:block;font-size:0;width:0;margin-right:-4px}
    & .arena .feature-meta b{font:700 10px/19px Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;padding-inline:6px;color:#eef7fa;background:#04101ab3;box-shadow:inset 0 0 0 1px #d5eef536;text-shadow:none}
    & .arena .feature-meta .tag-ride{color:var(--mint);box-shadow:inset 0 0 0 1px #4fe9da66}
    & .arena .feature-meta .biome{position:absolute;top:6%;left:calc(var(--step) + 3.4cqw);padding-inline:8px;box-shadow:inset 2px 0 var(--mint)}
  }
  @container (width < 380px) {
    & .feature-main strong{font-size:6.3cqw}
    & .feature-main>canvas{width:27%}
    & .feature-main .kicker{letter-spacing:.05em;font-size:9px}
    & .feature-main .insignia{width:10cqw;padding:3px}
    & .feature-main .feature-meta{font-size:clamp(10px,3.18cqw,12px)}
  }
  @container (height < 105px) {
    & .arena .feature-main>canvas{width:23%;height:41%;top:4%}
    & .arena .feature-main{padding-bottom:6px}
  }
  @container (height < 84px) {
    & .arena .feature-main strong{font-size:17px}
    & .arena .feature-main>canvas{right:calc(var(--step) + 2px);width:22%;height:52%}
  }
  @container (height < 57px) {
    & .feature-main strong{font-size:16px}
    & .playlist .insignia{width:26px;max-height:calc(100% - 4px);padding:0;background:none;clip-path:none}
    & .feature-main .feature-text{gap:1px}
  }
  @container (height < 44px) {
    & .feature-main .kicker{display:none}
    & .feature-main>canvas{display:none}
  }
  @container (height < 36px) {
    & .feature-main .feature-meta{display:none}
  }
  & .selector-shade{padding:clamp(9px,4cqmin,54px);background:#030910ae;backdrop-filter:blur(13px)}
  & .selector{width:min(100%,1540px);gap:clamp(10px,2cqmin,22px);padding:clamp(12px,2.6cqmin,32px);height:min(100%,810px);border-radius:0;
    border-color:#c8f4ff40;background:var(--glint) top/100% 1px no-repeat,linear-gradient(140deg,#11212ce6,#07111aef 62%,#10212ae0);box-shadow:0 20px 90px #0009}
  & .selector header{display:flex;align-items:center;gap:1em;padding-bottom:.8em;border-bottom:1px solid #c0e9f033}
  & .selector header h2{font-size:clamp(30px,4.8cqmin,52px);border-left:4px solid var(--mint);padding-left:.35em}
  & .selector header span,& .kicker,& .traits span,& .arena-tile>span{font-weight:700;text-transform:uppercase}
  & .selector header span{font-size:12px;letter-spacing:.12em;color:var(--pale)}
  & .selector .dismiss{margin-left:auto;min-height:38px;width:40px;font:25px/1 Arial;border:1px solid #cee9ed40;border-radius:0;padding:0}
  & .families{display:flex;gap:1.9em;margin-left:auto}
  & .families+.dismiss{margin-left:.6em}
  & .families span{display:flex;align-items:center;gap:.7em}
  & .families span:before{content:"";width:.6em;height:1em;background:var(--mint);transform:skewX(-22deg)}
  & .families .battle:before{background:var(--gold)}
  /* The padding is room for a selected card's glow. */
  & .selection{display:grid;gap:clamp(12px,1.65cqw,30px);grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:6px;margin:-6px}
  & .arena-grid,& .mode-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(4,minmax(92px,1fr));gap:clamp(6px,1.2cqmin,14px)}
  & .selector .selection button{overflow:hidden;isolation:isolate;position:relative;border-radius:0;border:1px solid #c8ecff3d;color:#fff;box-shadow:none}
  & .selector .selection button[aria-pressed=true]{border-color:var(--accent,var(--mint));box-shadow:0 0 0 1px var(--accent,var(--mint)),0 0 20px color-mix(in srgb,var(--accent,var(--mint)) 42%,transparent)}
  & .selection button[aria-pressed=true]:before{content:"✓";position:absolute;right:0;top:0;font:bold 14px/1 Arial;padding:3px 4px 8px 10px;
    background:var(--accent,var(--mint));color:#06171b;clip-path:polygon(0 0,100% 0,100% 100%,35% 100%,0 60%)}
  & .selector .selection button:enabled:hover{border-color:var(--accent,var(--mint))}
  & .selection button:focus-visible{outline:2px solid var(--gold);outline-offset:-3px}
  & .selection button[aria-pressed=true]:focus-visible{outline-color:var(--accent,var(--mint))}
  /* A tile measures itself: its name and tags fit the tile, whatever the window. */
  & .selector .arena-tile{container-type:inline-size;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:5px;padding:clamp(6px,1cqmin,12px);text-shadow:0 1px 5px #000}
  & .arena-tile img{filter:brightness(1.16) saturate(1.08)}
  /* Two existing photos have a size label baked into the left edge. */
  & img:is([data-arena=canyonoutpost],[data-arena=coastalmeridian]){
    object-view-box:inset(0 0 0 35%);
    @supports not (object-view-box:inset(0)){object-position:right}
  }
  & img[data-arena=canyonoutpost]{object-view-box:inset(0 0 0 18%)}
  & .arena-tile:after{background:linear-gradient(0deg,#030a12f2,#05101a99 30%,transparent 62%),radial-gradient(130% 120% at 50% 38%,transparent 52%,#02080e99)}
  & .arena-tile:is(:hover,:focus-visible):after{background:linear-gradient(0deg,#030a12eb,#05101a80 30%,transparent 58%)}
  & .arena-tile[aria-pressed=true]:after{box-shadow:inset 0 0 34px #4fe9da47}
  & .arena-tile .tier{margin-bottom:auto;font-size:clamp(9px,4.9cqw,11px);line-height:1;letter-spacing:.07em;color:#e5f8fb;background:#041018d6;padding:4px 7px;border-left:2px solid var(--mint)}
  & .arena-tile.switches .tier{border-color:var(--gold);color:#ffcf8f}
  & .arena-tile strong{font-size:clamp(14px,12cqw,29px);letter-spacing:.02em}
  & .tile-tags{display:flex;align-items:center;gap:9px;font:700 10px/1 Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#dce9ee}
  & .tile-tags b{display:flex;align-items:center;gap:4px}
  & .tile-tags svg{width:15px;height:15px;margin-block:-1px}
  & .tag-ride{--tag:var(--mint)}
  & .tag-back{--tag:#ffc871}
  & .tile-tags b{color:var(--tag,#dce9ee)}
  @container (width < 205px) {
    & .tile-tags{gap:7px}
    & .tile-tags b>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  }
  @container (width < 130px) {
    & .arena-tile .tier{letter-spacing:0;padding:2px 4px}
    & .arena-tile strong{letter-spacing:.01em}
    & .tile-tags{font-size:9px;gap:5px}
    & .tile-tags svg{width:13px;height:13px}
  }
  & .intel{display:grid;min-width:0;grid-template-rows:auto minmax(230px,1fr) auto auto auto;gap:clamp(7px,1.35cqmin,15px);align-items:center}
  /* The plan lies on a plotting frame: ticks along two sides, a bracket in each corner, its key underneath. */
  & .plan{position:relative;align-self:stretch;display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;padding:11px 11px 0;border:1px solid #a7d5e02e;
    background:repeating-linear-gradient(90deg,#9fe6e259 0 1px,transparent 1px 12px) 11px 4px/calc(100% - 22px) 4px no-repeat,
      repeating-linear-gradient(#9fe6e259 0 1px,transparent 1px 12px) 4px 11px/4px calc(100% - 22px) no-repeat,#050e15b3}
  & .plan:after{content:"";position:absolute;inset:0;pointer-events:none;--b:linear-gradient(var(--mint),var(--mint)) no-repeat;
    background:var(--b) 0 0/16px 2px,var(--b) 0 0/2px 16px,var(--b) 100% 0/16px 2px,var(--b) 100% 0/2px 16px,
      var(--b) 0 100%/16px 2px,var(--b) 0 100%/2px 16px,var(--b) 100% 100%/16px 2px,var(--b) 100% 100%/2px 16px}
  & .map-key{display:flex;flex-wrap:wrap;align-items:center;gap:4px 1.7em;min-height:32px;padding:6px 3px;font-size:clamp(11px,.85cqw,13px);color:#c9d8de}
  & .map-key span{display:flex;align-items:center;gap:.5em}
  & .map-key b{color:var(--gold);line-height:1}
  & .map-key b svg{display:block;width:16px;height:16px;color:var(--mint)}
  & .map-key span:nth-child(2) b{color:var(--mint)}
  & .map-key span:nth-child(3) b{color:#ff8672}
  & .intel:not(:has(.traits .tag-ride)) .map-key .tag-ride{display:none}
  & .intel-copy{display:contents}
  /* The photograph runs the width of the panel and clears towards its far end. */
  & .intel-head{position:relative;isolation:isolate;overflow:hidden;grid-row:1;display:flex;align-items:flex-end;min-height:clamp(74px,12.5cqh,128px);padding:clamp(8px,1.4cqmin,14px) clamp(10px,1.6cqmin,18px);border:1px solid #a7d5e02e;text-shadow:0 1px 6px #000}
  & .intel-head:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#050d14f5,#050d14b3 34%,transparent 78%),linear-gradient(0deg,#050d1499,transparent 55%)}
  & .intel-head h2{font-size:clamp(29px,2.8cqw,48px)}
  & .intel-head small{font-size:clamp(13px,1.1cqw,17px);margin-top:.25em;color:#dbe8ed}
  & .intel-head :is(img,svg){position:absolute;z-index:-2;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 42%;filter:brightness(1.2) saturate(1.08)}
  & .intel canvas{display:block;width:100%;height:100%;min-width:0;min-height:0}
  & .intel-stats{display:flex;align-items:center;color:white;letter-spacing:.08em;text-transform:uppercase;font:clamp(20px,1.6cqw,27px)/1 var(--num)}
  & .intel-stats span+span{padding-left:.85em;margin-left:.85em;border-left:1px solid #badce844}
  & .traits{display:flex;flex-wrap:wrap;gap:6px;color:var(--mint)}
  & .traits:empty{display:none}
  & .traits span{background:#a9cfdc12;border:1px solid #c4e2ec33;color:#cfdee5;font-size:clamp(10px,.78cqw,12px);letter-spacing:.06em;padding:.4em .65em}
  & .traits :is(.tag-ride,.tag-back){color:var(--tag);border-color:color-mix(in srgb,var(--tag) 45%,transparent);background:color-mix(in srgb,var(--tag) 9%,transparent)}
  & .traits .lead{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 48%,transparent);background:color-mix(in srgb,var(--accent) 13%,transparent)}
  & .intel p,& .pitch{color:#c8d7df;font:500 clamp(13px,1.1cqw,17px)/1.3 Arial}
  & .mode-selector{width:min(100%,1220px);height:min(100%,740px)}
  & .mode-selector .selection{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
  & .mode-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,minmax(140px,1fr))}
  & .selector .mode-tile{justify-content:flex-start;gap:clamp(12px,1.9cqw,30px);padding:clamp(10px,1.4cqw,22px);
    background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 25%,transparent) 38%,#ffffff0d) top/100% 1px no-repeat,
      linear-gradient(118deg,color-mix(in srgb,var(--accent) 17%,#0d1a21cc),#0b151cd9 62%)}
  & .mode-tile:after{content:"";position:absolute;inset:0 0 0 auto;width:42%;z-index:-1;pointer-events:none;mask-image:linear-gradient(90deg,transparent,#000);
    background:repeating-linear-gradient(112deg,color-mix(in srgb,var(--accent) 11%,transparent) 0 4px,transparent 4px 16px)}
  & .selector .mode-tile[aria-pressed=true]{background:linear-gradient(115deg,color-mix(in srgb,var(--accent) 32%,#0c1a20),color-mix(in srgb,var(--accent) 10%,#0c1a20))}
  & .selector .mode-tile:enabled:hover{background:linear-gradient(115deg,color-mix(in srgb,var(--accent) 30%,#0c1a20),color-mix(in srgb,var(--accent) 9%,#0c1a20))}
  & .mode-tile:disabled{opacity:.62}
  & .mode-tile>span{display:grid;gap:clamp(5px,1cqh,11px);min-width:0}
  & .mode-tile .format{order:-1;color:var(--accent);font:700 clamp(10px,.78cqw,12px)/1 Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}
  & .mode-tile strong{font-size:clamp(24px,2.35cqw,39px)}
  & .mode-tile .insignia{width:clamp(56px,6.2cqw,92px);padding:clamp(8px,1cqw,15px);clip-path:var(--notch);background:color-mix(in srgb,var(--accent) 12%,#040d1299)}
  & .selector .pad-legend{margin:0}
  @container (width < 960px) {
    & .selector-shade{padding:10px}
    & .selector{gap:9px;padding:11px}
    & .selector header{gap:12px;padding-bottom:7px}
    & .selector header span{font-size:10px}
    & .selector .selection{gap:10px}
    & .selector .arena-tile{padding:6px}
    & .selector .mode-tile{padding:10px}
    & .traits span{font-size:9px;padding:4px;letter-spacing:.02em}
    & .traits{gap:4px}
    & .selector .mode-tile .insignia{width:46px;padding:6px}
  }
  @container (width < 800px) {
    & .map-selector .selection{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(max-content,1fr) minmax(310px,1fr)}
    & .arena-grid{grid-template-rows:repeat(4,minmax(max-content,1fr));gap:6px}
    & .selector .arena-tile{gap:3px}
    & .map-key{min-height:25px;padding-block:4px}
    & .plan{padding:9px 9px 0;background-size:calc(100% - 18px) 3px,3px calc(100% - 18px),auto;background-position:9px 3px,3px 9px,0 0}
    & .intel{gap:6px;grid-template-rows:auto minmax(170px,1fr) auto auto auto}
    & .intel-head{min-height:58px;padding:6px 9px}
    & .families{display:none}
    & .families+.dismiss{margin-left:auto}
    & .intel-head h2{font-size:26px}
    & .intel-head small{font-size:12px;margin-top:1px}
    & .intel p{font-size:12px}
    & .intel-stats{font-size:18px}
    & .mode-selector{height:100%}
    & .mode-grid{grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(6,minmax(max-content,1fr));gap:7px}
    & .mode-tile>span{gap:5px}
    & .selector .mode-tile{padding:7px 8px;gap:9px}
    & .mode-tile strong{font-size:22px}
    & .pitch{font-size:12px}
  }
  @container lobby (width < 800px) {
    & .selection button[aria-pressed=true]:before{font-size:10px;padding:2px 3px 4px 7px}
  }
  @container lobby (710px <= width < 1180px) {
    & nav button{flex:1 0 auto;min-height:44px;flex-direction:column;gap:3px;letter-spacing:0;font-size:15px;padding:.28em}
    & nav .rank-btn{display:grid;grid-template-columns:auto auto;justify-items:center;gap:2px}
    & nav .rank-btn .rank-badge{grid-area:1/2/3}
    & nav .connection{flex:1 1 auto;width:auto;min-width:48px;padding:.28em .55em;font-size:12px;flex-direction:row;gap:.5em}
    & nav .connection span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  }
  @container lobby (width >= 710px) and (height >= 480px) {
    & nav .connection.linked{display:grid;grid-template-columns:auto minmax(0,auto);justify-items:start;align-content:center;row-gap:1px;padding-block:4px}
    & nav .connection.linked b{grid-row:1/3}
  }
  @container lobby (width < 360px) {
    & nav .rank-btn{padding-inline:.32em;margin-left:0}
    & nav .rank-btn .rank-badge{padding-left:.2em;margin-left:0;font-size:1em}
    & nav .rank-btn .rank-badge svg{display:none}
  }
  /* A paused sync must never hide the signed-in player on a phone. */
  @container lobby (width < 710px) or (height < 480px) {
    & nav .connection:is(.guest,.linked){width:auto;min-width:48px;min-height:44px;flex-direction:column;gap:2px;padding:.25em}
    & nav .connection.guest span,& nav .connection.linked b{display:none}
    & nav .connection.linked{flex:0 1 9em;min-width:68px;max-width:26%}
    & nav .connection.linked span{font-size:12px;line-height:1.2}
    & nav .connection.guest em{display:block;color:inherit;text-transform:uppercase;font:12px/1 var(--num);white-space:nowrap}
    & nav .connection.guest::before{height:17px;width:17px}
  }
  @container (width < 480px) or (height < 480px) {
    & .link-notice{font-size:12px;gap:4px;padding:4px 5px 4px 10px}
    & .link-notice button{padding:0 .55em}
    & .link-notice div{padding-inline-end:0}
  }
  & [role=status]:not(:empty){z-index:2;bottom:auto;top:calc(max(var(--pad),env(safe-area-inset-top)) + 54px);max-width:96%;width:max-content;overflow-wrap:anywhere;border-radius:2px;user-select:text;pointer-events:auto;cursor:pointer}
  /* A lost match: the news and the way back share one plate. It waits for the player, so it takes its own room under the tabs. */
  & .rejoin{position:relative;z-index:2;flex:none;align-self:center;margin-top:8px;width:max-content;max-width:100%;display:flex;align-items:center;gap:.6em;padding:5px 5px 5px 14px;background:#071216f7;box-shadow:inset 3px 0 #ff6b6b,0 8px 24px #000a;border-radius:2px;color:var(--mint);font:600 14px/1.3 Arial,sans-serif}
  & .rejoin [role=status]:not(:empty){position:static;transform:none;top:auto;width:auto;max-width:none;min-width:0;flex:0 1 auto;padding:0;background:none;text-align:left}
  & .rejoin [role=status]:empty{display:none}
  & .rejoin [role=status]:not(:empty)~.rejoin-label{display:none}
  & .rejoin button{flex:none;min-height:40px;padding:0 .9em}
  & .rejoin .again{color:#0a201f;background:var(--mint)}
  & .rejoin .again:enabled:hover{background:#abfff4}
  & .rejoin .dismiss{min-width:40px;padding:0;background:transparent;color:var(--pale)}
  /* The squad line: a dot by the room code while it holds. */
  & .room{position:relative}
  & .room .squad-dot{position:absolute;right:10px;top:50%;margin-top:-4px;pointer-events:none}
  & .room:has(.squad-dot) input:last-of-type{padding-right:26px}
  & .squad-dot{flex:none;width:8px;height:8px;border-radius:50%;background:#4fe9da;box-shadow:0 0 7px #4fe9da}
  & .bz-invites button.copied{color:#0a201f;background:var(--mint)}
  @container (width < 710px) {
    & .home .setup{width:min(100%,450px);flex:1;min-height:0;gap:6px;padding:10px}
    & .home .setup:has([data-do=online]){gap:4px;grid-template-rows:1fr 2.7fr 1.9fr repeat(6,1fr) 1.3fr}
    & .home .feature{--step:30px}
    & .home .rules-pill{font-size:12px}
    & .home .champion{height:clamp(0px,100cqh - 510px,230px);margin:0}
    & .home:not(.squadded) .champion{height:clamp(120px,100cqh - 540px,195px);margin-bottom:39px}
    & .home:not(.squadded):has([data-do=online]) .champion{height:clamp(120px,100cqh - 590px,155px)}
    & .home:not(.squadded) .champion .framing{bottom:-38px}
    & .home:has([data-do=online]) .champion{height:clamp(0px,100cqh - 560px,190px)}
  }
  @container (width < 710px) and (height < 665px) {
    & .home .champion,& .home .brand{display:none}
  }
  @container lobby (width < 710px) and (height >= 495px) {
    & .home:not(.squadded) .brand{max-width:106px}
    & .home:not(.squadded) .studio{flex-direction:row;padding:5px;min-height:40px;gap:4px}
    & .home:not(.squadded) .op-kit{gap:5px;padding-top:5px}
    & .home:not(.squadded) .op-kit svg{width:38px;height:13px}
    & .home:not(.squadded) .studio small{display:none}
    & .home:not(.squadded) .studio .op-meta{flex:1}
    & .home:not(.squadded) .studio .op-change{padding:5px;letter-spacing:.05em}
    & .home .setup{grid-template-rows:1fr 2.65fr 1.75fr repeat(2,1fr) 1.3fr 1fr;min-height:390px}
    & .home .setup:has([data-do=online]){grid-template-rows:1fr 2fr 1.5fr repeat(6,1fr) 1.3fr;min-height:483px}
  }
  @container lobby (width < 360px) {
    & .home:has([data-do=online]) .arena canvas{display:none}
  }
  @container lobby (360px <= width < 710px) and (height >= 665px) {
    & .home:has([data-do=online]) .arena canvas{top:7%;right:calc(var(--step) + 4px);width:20%;height:42%}
  }
  @container lobby (width >= 480px) and (height < 335px) {
    & nav:has(+ .link-notice){display:none}
    & .link-notice{margin-top:0;align-self:stretch;margin-left:0;justify-content:center}
  }
  /* A short portrait window is still a phone. Keep each choice readable. */
  @container lobby (width < 480px) and (height < 665px) {
    & .home .setup{padding:6px;gap:4px;min-height:350px;grid-template-rows:1fr 2fr 1.4fr repeat(2,1fr) 1.25fr 1fr}
    & .home .setup:has([data-do="cycle:squadSize"]){min-height:396px;grid-template-rows:1fr 2fr 1.4fr repeat(3,1fr) 1.25fr 1fr}
    & .home .setup:has([data-do=online]){min-height:474px;grid-template-rows:1fr 2fr 1.4fr repeat(6,1fr) 1.25fr}
    & .home .feature{--step:36px}
    & .home .arena .feature-main{padding-bottom:6px}
    & .home .arena canvas{display:none}
    & nav button{min-height:44px}
  }
  /* On a short phone put the bot level next to Rules so Quick Play stays in view. */
  @container lobby (width < 480px) and (height < 570px) {
    & .home .setup:has([data-do=online]){
      min-height:424px;grid-template-columns:minmax(0,1.32fr) minmax(0,1fr);
      grid-template-rows:1fr 2fr 1.8fr repeat(5,1fr) 1.3fr;
      & > *{grid-column:1/-1}
      & > [data-do="cycle:difficulty"],& > .rules-pill{grid-column:auto;gap:5px;padding-inline:6px;font-size:12px}
      & > [data-do="cycle:difficulty"] span:after{content:none}
      & > [data-do="cycle:difficulty"] i{padding-left:5px;font-size:16px}
      & > .rules-pill .details{display:none}
    }
  }
  @container lobby (height < 495px) and (width >= 480px) {
    & .home .brand,& .home .champion{display:none}
    & .home .setup,& .home .setup:has([data-do=online]){width:min(100%,740px);margin:auto;
      grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(5,minmax(0,1fr));font-size:clamp(11px,2.3cqw,14px);gap:4px;padding:6px}
    & .home .cycle span{display:none}
    & .home .setup .feature{--step:24px}
    & .home .feature.arena .feature-main{padding-bottom:0;align-items:center}
    & .home .feature .kicker,& .home .feature canvas{display:none}
    & .home .cycle strong{margin:auto}
    & .home .bz-invites{grid-column:auto}
    & .home .setup:not(:has([data-do=online])){grid-template-rows:repeat(4,minmax(0,1fr))}
    & .home .setup:not(:has([data-do=online])) .arena{grid-row:span 2}
    & .home .setup:not(:has([data-do=online])):has([data-do="cycle:squadSize"]){grid-template-rows:repeat(5,minmax(0,1fr));& .ranked{grid-column:1/-1}}
    & .home .setup .cta{font-size:1.4em}
  }

}
/* Career uses the lobby's one scroll area, including when a controller is active. */
.bz.lobby .panel.career{
  --space:clamp(12px,1.25cqw,16px);--tile:linear-gradient(120deg,#20303aab,#101b25b8);
  --banner:${canStream()?'url("./blockzero/poster.webp")':'none'};
  width:min(100%,1380px);padding:var(--space);gap:var(--space);overflow-wrap:anywhere;
  background:var(--glint) top/100% 1px no-repeat,linear-gradient(145deg,#0a171feb,#080d14e8);
  &>*{flex:none}
  & h3{display:flex;align-items:center;gap:.45em;font:clamp(19px,1.55cqw,24px)/1.1 var(--num);letter-spacing:.07em}
  & h3 svg{width:.95em;height:.95em;color:var(--mint)}
  & h3:after{content:"";height:1px;flex:1;background:linear-gradient(90deg,#9ebac34d,transparent)}
  & .career-line{display:flex;align-items:center;justify-content:space-between;gap:6px}
  & strong{font:1.44em/1.1 var(--num);letter-spacing:.04em;color:white}
  & small{font-size:13px;color:#c2d2da}
  & .track{height:5px;margin:7px 0;background:#c8ecff21}
  & .gain{background:linear-gradient(90deg,#1eb5aa,var(--mint))}
  & .crest{
    display:grid;grid-template-columns:auto minmax(0,36%) 1fr;gap:1.25em;padding:1em 2em;
    border-left:3px solid var(--gold);clip-path:var(--cut);
    background:linear-gradient(100deg,#292318,#11262e 25%,#10212c 40%,#0b172324 61%,#101c29 81%),
      var(--banner) 50% 29%/90% auto no-repeat,#12212a;
  }
  & .crest svg{width:6em;height:6em;filter:drop-shadow(0 0 10px #ffb84a38)}
  & .crest h2{font-size:clamp(32px,3.2cqw,48px);color:white;margin:3px 0}
  & .crest small:first-child{color:#ffcd77;font:bold 13px/1.3 Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase}
  & .crest .gain{background:var(--amber)}
  & .career-badges{justify-self:end;display:grid;grid-template-columns:auto auto;text-align:center;gap:6px;color:#f3faff}
  & .career-badges>*{background:#061017a6;border:1px solid #cdeaff33;padding:.4em .7em;font-size:13px}
  & .career-badges b{grid-column:1/-1;background:#173e41b8;border-color:#4fe9da63;color:var(--mint);font:1.55em/1 var(--num);letter-spacing:.07em}
  & .career-stats,& .progression{display:grid;gap:var(--space);grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
  & .progression{grid-template-columns:minmax(0,2fr) minmax(0,3fr)}
  & .progression:has(.spotlight p){grid-template-columns:minmax(0,1fr)}
  & .progression:has(.spotlight p)>div:first-child h3{display:none}
  & :is(.career-stats,.progression)>div{display:flex;flex-direction:column;gap:10px;min-width:0}
  & dl,& .spotlight,& .mastery{margin:0;display:grid;flex:1;gap:8px}
  & dl>div{display:flex;justify-content:center;align-items:center;gap:4px;padding:5px 2px;background:#abcfe00c}
  & dt{font-size:12px;color:#c1d1d9}
  & dd{margin:0;font:1.55em/1 var(--num)}
  & .numbers{grid-template-columns:repeat(6,minmax(0,1fr));gap:3px}
  & .numbers div{flex-direction:column-reverse;gap:7px;background:linear-gradient(#cee9ff0c,#cee9ff17);border-bottom:2px solid #b1d5e242}
  & .numbers div:first-child{color:var(--mint);background:linear-gradient(#4fe9da09,#4fe9da24);border-color:var(--mint)}
  & .numbers dd{font-size:clamp(32px,3.1cqw,46px);letter-spacing:.02em}
  & .highlights{grid-template-columns:repeat(5,minmax(0,1fr));gap:3px}
  & .highlights>div{flex-direction:column-reverse}
  & .spotlight{grid-template-columns:minmax(0,1fr);align-content:start}
  & .mastery{--tier:#adc0c7;grid-template-columns:repeat(2,minmax(0,1fr))}
  & .chase,& .mastery>div,& .finishes>div{background:var(--tile);border:1px solid #bfdeee22;clip-path:var(--cut)}
  & .chase{display:grid;grid-template-columns:22% minmax(0,1fr);align-items:center}
  /* Let the text size the row, then crop the square pattern to that height. */
  & .chase .swatch{width:100%;height:0;min-height:100%;object-fit:cover;clip-path:polygon(0 0,100% 0,84% 100%,0 100%)}
  & .chase>div{padding:8px 14px 8px 6px}
  & .chase small{margin-top:3px}
  & .chase .career-line:last-child{font-size:12px;color:#c1d1d9}
  & .chase b,& .spotlight p{color:var(--mint)}
  & .spotlight p{display:flex;align-items:center;gap:.6em;background:#4fe9da10;padding:1.25em}
  & .xp-badge{flex:none;border-radius:3px;background:#ffb84a1a;color:#ffcf78;font:bold 12px/1.2 Arial,sans-serif;padding:3px 6px}
  & .mastery>div{padding:11px 16px;display:flex;flex-direction:column;justify-content:center;gap:7px}
  & [data-tier=Bronze]{--tier:#ffac75}
  & [data-tier=Silver]{--tier:#d2e3f7}
  & [data-tier=Gold]{--tier:#ffce67}
  & [data-tier=Obsidian]{--tier:#c59aff}
  & .mastery b{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--tier);padding:3px 7px;
    border:1px solid color-mix(in srgb,currentColor 45%,transparent);background:color-mix(in srgb,currentColor 9%,transparent)}
  & .mastery svg{width:4.6em;height:1.65em;color:#b1c6d0}
  & .mastery span{margin-right:auto;font-size:14px}
  & .mastery .track{margin:0}
  & .mastery .gain{background:var(--tier);transform-origin:left}
  & .catalog{border-top:1px solid var(--line);padding-top:var(--space)}
  & .tabs{gap:5px;border:0;background:none}
  & .tabs button{flex:auto;font-size:17px;min-height:40px;padding-inline:1.4em;border:1px solid var(--line)}
  & .finishes{grid-template-columns:repeat(auto-fit,minmax(min(100%,244px),1fr));margin:0;font-size:14px;gap:10px}
  & .finishes>div{display:flex;flex-direction:column;gap:5px;padding:12px;border-top:2px solid #748899}
  & .finishes .swatch{height:36px;margin:0 0 4px;border:0}
  & .finishes span{color:#a6bbcb;font-size:13px}
  & .finishes .track{margin:auto 0 0;height:4px}
  & .finishes small{padding-bottom:4px}
  & .finishes small:last-child{padding:0;font-weight:bold}
  & .finishes .complete{border-color:#4fe9da52;border-top-color:var(--mint);background:linear-gradient(125deg,#16494677,#0c131bcc)}
  & .complete :is(span,small:last-child){color:var(--mint)}
  @container lobby (width >= 1120px) and (height < 760px){
    --space:12px;
    & .crest{padding:8px 20px}
    & .crest h2{font-size:32px}
    & .crest svg{width:5em;height:5em}
    & :is(.career-stats,.progression)>div{gap:7px}
    & .highlights>div{padding-block:3px}
    & .chase>div{padding-block:6px}
    & .chase .track{margin:4px 0}
    & .mastery>div{padding-block:8px;gap:5px}
  }
  @container lobby (width < 1120px){
    & .career-stats,& .progression{grid-template-columns:minmax(0,1fr)}
    & .numbers>div{padding-block:12px}
    & .highlights>div{flex-direction:row}
    & .chase{grid-template-columns:18% minmax(0,1fr)}
  }
  @container lobby (width < 710px) or (height < 480px){
    & .mastery{grid-template-columns:minmax(0,1fr)}
  }
  @container lobby (width < 710px){
    --space:15px;
    & h3{font-size:21px}
    & .crest{grid-template-columns:auto minmax(0,1fr);padding:12px;gap:10px;
      background:linear-gradient(100deg,#25221c,#10212c 45%,#0b17232b 85%),linear-gradient(transparent 20%,#081521 85%),
        var(--banner) 0 22%/130% auto no-repeat,#12212a}
    & .crest svg{width:3.6em;height:3.6em}
    & .crest small:first-child{font-size:12px;letter-spacing:.05em}
    & .crest h2{font-size:30px;text-shadow:0 2px 3px #000}
    & .crest .track{width:65%;margin-block:5px}
    & .career-badges{grid-column:1/-1;justify-self:stretch;display:flex;flex-wrap:wrap;gap:3px}
    & .career-badges>*{font-size:12px;flex:auto;padding:5px 3px}
    & .career-badges b{font:700 12px/1.25 Arial,sans-serif;letter-spacing:0}
    & .numbers{grid-template-columns:repeat(3,minmax(0,1fr))}
    & .numbers>div{gap:3px;padding-block:7px}
    & .highlights{grid-template-columns:repeat(2,minmax(0,1fr))}
    & .highlights>div{padding:5px 8px;justify-content:space-between}
    & .highlights dd{font-size:18px}
    & .catalog{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
    & .tabs button{font-size:15px;letter-spacing:.04em;padding-inline:3px;min-height:44px}
  }
  @container lobby (width < 360px){
    --space:9px;padding:8px;
    & h3{font-size:19px}
    & :is(.career-stats,.progression)>div{gap:6px}
    & .crest{padding:7px;gap:6px}
    & .crest svg{width:3em;height:3em}
    & .numbers>div{padding-block:4px;gap:2px}
    & .numbers dd{font-size:28px}
    & .highlights>div{padding:2px 5px}
    & .highlights dd{font-size:16px}
    & .chase>div{padding-right:9px}
    & .mastery>div{padding:10px}
  }
}
@keyframes bz-mastery{from{transform:scaleX(0)}}
@media (prefers-reduced-motion:no-preference){
  .bz.lobby:not(.still) .career .mastery .gain{animation:bz-mastery .5s ease-out}
}
.bz-veil{position:absolute;inset:0;z-index:11;pointer-events:none;background:#05090b}
.bz-veil[hidden]{display:none}
@keyframes bz-ping{from{scale:.94;opacity:.95}to{scale:1.8;opacity:0}}
@keyframes bz-drift{from{transform:scale(1.07);opacity:.65}to{transform:scale(1);opacity:1}}
.bz.hud{
  /* A call in the world: plate, badge and a stem down to the spot. Plain fills and one shadow, for snow and neon alike. */
  & .ping{position:absolute;left:0;top:0;display:grid;justify-items:center;gap:3px;height:90px;grid-template-rows:auto 34px 1fr;filter:drop-shadow(0 1px 2px #000a)}
  & .ping:after{content:"";width:2px;height:100%;background:currentColor;box-shadow:0 0 0 1px #0007}
  & .ping span{display:flex;align-items:center;gap:.5em;background:#050e14f0;border-bottom:2px solid;padding:.24em .6em .2em;font:clamp(13px,1.5cqmin,17px)/1.1 var(--num);letter-spacing:.06em;white-space:nowrap;text-shadow:none}
  & .ping b{font-weight:normal}
  & .ping em{color:white;font:inherit;font-variant-numeric:tabular-nums;letter-spacing:.03em}
  & .ping i{position:relative;display:block;width:34px;height:34px}
  & .ping svg{position:absolute;inset:0;width:100%;height:100%;display:none;overflow:visible}
  & .ping.move [data-kind=move],& .ping.vehicle [data-kind=vehicle],& .ping.danger [data-kind=danger]{display:block}
  & .ping .hem{fill:none;stroke:#02080c;stroke-width:5.5;stroke-linejoin:round}
  & .ping .face{fill:#06202af2;stroke:currentColor;stroke-width:2.6}
  & .ping.move .face{fill:#05291df2}
  & .ping.danger .face{fill:#c8102f;stroke:#ff9aa9}
  & .ping.danger b{color:#ff8496}
  & .ping.danger i:before{content:"";position:absolute;inset:5px;border:2px solid #ff385a;rotate:45deg;opacity:0}
  @media (prefers-reduced-motion:no-preference){& .pings:not(.still) .ping.danger:not(.faint) i:before{animation:bz-ping 1.1s infinite ease-out}}
  /* Off the screen or behind a panel: the badge alone, a pointer that circles it and the distance. */
  & .ping u{display:none;position:absolute;inset:-9px}
  & .ping u:after{content:"";position:absolute;left:100%;top:50%;width:11px;height:16px;margin:-8px 0 0 -7px;background:currentColor;clip-path:polygon(0 0,100% 50%,0 100%,30% 50%)}
  & .ping.edge{height:auto;grid-template-rows:34px auto;gap:9px}
  & .ping.edge:after,& .ping.edge b{display:none}
  & .ping.edge i{grid-row:1;scale:.84}
  & .ping.edge span{grid-row:2;border:0;padding:.16em .5em .1em}
  & .ping.edge u{display:block}
  /* Gas: an emerald lip that thickens to amber outside the middle three quarters of the picture. */
  & .gas-edge{position:absolute;inset:0;overflow:hidden;pointer-events:none;background:radial-gradient(ellipse 72% 72%,transparent 69%,#5fd6483b 82%,#a8bd2a86 98%,#dd931fc9 122%)}
  & .gas-edge:after{content:"";position:absolute;inset:0;background:radial-gradient(46% 15% at 20% 0,#8fe05a8c,transparent),radial-gradient(40% 13% at 78% 0,#e9b03a94,transparent),radial-gradient(9% 46% at 0 62%,#9be25e8c,transparent),radial-gradient(9% 42% at 100% 34%,#8fe05a8c,transparent),radial-gradient(44% 14% at 30% 100%,#e9b03a94,transparent),radial-gradient(38% 13% at 84% 100%,#8fe05a8c,transparent)}
  @media (prefers-reduced-motion:no-preference){& .gas-edge:not(.still):after{animation:bz-drift 3.4s ease-in-out infinite alternate}}
  & .storm{position:absolute;z-index:3;left:50%;top:max(18px,5cqh);translate:-50% 0;display:flex;align-items:center;gap:.6em;width:max-content;max-width:94%;padding:.38em 1.1em .38em .85em;clip-path:var(--notch);pointer-events:none;
    background:linear-gradient(100deg,#4a3503f2,#16200bf2 60%,#0b1a10ec);border-bottom:2px solid #ffc23d;color:#ffd873;font:clamp(14px,1.85cqmin,20px)/1.1 var(--num);letter-spacing:.07em;white-space:nowrap}
  & .storm p{margin:0;font:inherit}
  & .storm b{font-weight:normal}
  & .storm svg{flex:none;width:1.35em;height:1.35em;color:#93f56c}
  & .storm em{font-style:normal;color:#f3ffe9}
  & .storm span{color:#93f56c}
  &:not(.coarse):has(.supply-toast:not([hidden])) .storm{top:4px}
  & .multi{position:absolute;top:calc(var(--edge) + 6.6em);left:50%;translate:-50% 0;display:flex;align-items:center;gap:.9em;white-space:nowrap;padding:.5em 1.65em .5em 1.2em;overflow:hidden;clip-path:var(--notch);font-size:clamp(11px,1.65cqmin,18px);background:linear-gradient(105deg,#9950166b,transparent 46%,#44878932),linear-gradient(#111f2bdd,#03070bd9);border-block:2px solid;border-image:linear-gradient(100deg,#ffb84a,#fff9e8,#c47a20,#603911) 1;backdrop-filter:blur(10px)}
  & .multi i{color:#ffcf77;display:flex}
  & .multi svg{width:2.1em;height:2.1em}
  & .multi strong{font:2.04em/1 var(--num);letter-spacing:.06em}
  & .multi b{font:1.32em/1 var(--num);color:#ffcd72;padding-left:.72em;border-left:1px solid #ffffff52;letter-spacing:.06em}
  & .multi u{position:absolute;inset:0;background:linear-gradient(112deg,transparent 32%,#fff5 49%,#ffedc99c 50%,transparent 66%);transform:translateX(-100%)}
  &:has(.match p:not([hidden])) .multi{margin-top:2.3em}
  & .final-kill{position:absolute;inset:0;background:linear-gradient(#050a10 0 5%,#06111b80 5%,transparent 42% 61%,#0409109c 95%,#050a10 95%);text-align:center}
  & .final-kill>div{position:absolute;top:15%;left:50%;translate:-50% 0;display:grid;justify-items:center;gap:.56em;width:min(95%,38em);font-size:clamp(12px,1.9cqmin,22px);padding:1.2em .7em;background:linear-gradient(90deg,transparent,#07131cdb 32% 68%,transparent)}
  & .final-kill b{display:flex;align-items:center;gap:.8em;font:1.18em/1 var(--num);letter-spacing:.32em;color:white}
  & .final-kill b:before,& .final-kill b:after{content:"";width:3em;height:2px;background:currentColor}
  & .final-kill strong{font:5em/.96 var(--num);letter-spacing:.1em;text-indent:.1em;text-shadow:0 2px 8px #0008}
  & .final-kill span{font:1.2em/1 var(--num);letter-spacing:.08em;color:white;text-transform:uppercase;max-width:98%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  & .final-kill i{width:58%;height:3px;background:currentColor;margin-top:.5em}
  &:has(.final-kill:not([hidden])) :is(.talk,.wound,.gas-edge,.storm,.match-tools){display:none}
  & .chute{position:absolute;left:50%;top:64%;translate:-50% 0;display:grid;grid-template-columns:auto auto auto;align-items:center;gap:.25em .7em;background:#091620de;padding:.64em 1.3em;border-top:2px solid var(--mint);clip-path:var(--notch);color:var(--mint);white-space:nowrap;font:clamp(15px,2cqmin,22px)/1 var(--num);letter-spacing:.06em}
  & .chute svg{grid-row:span 2;width:2em;height:2em}
  & .chute span{color:white}
  & .chute small{grid-column:2/4;font:inherit;font-size:.8em;color:white}
  @container (width < 700px){
    & .multi{top:13%;max-width:96%}
    &.battle .multi{top:19%}
    & .ping span{font-size:12px}
    & .chute{top:55%}
    &.coarse .prompt{top:55%}
    &:has(.chute:not([hidden])) .prompt{display:none}
    & .final-kill strong{font-size:4em}
  }
  @container (height < 520px){
    & .multi{top:calc(var(--edge) + 5.2em);font-size:10px}
    & .final-kill>div{top:8%;font-size:10px}
  }
}
.bz.honours{z-index:16;pointer-events:none}
.bz .ribbon{
  position:absolute;top:clamp(86px,15cqh,150px);left:50%;translate:-50% 0;display:flex;align-items:center;gap:1em;
  width:max-content;max-width:94%;padding:.58em 2.7em .58em 1.6em;overflow:hidden;color:#ffce74;
  font-size:clamp(11px,1.8cqmin,18px);text-shadow:0 2px 4px #000;
  background:linear-gradient(105deg,#85552666,transparent 38%,#19d8dc12),linear-gradient(#11181fec,#05090de6);
  clip-path:polygon(0 0,96% 0,100% 28%,100% 100%,4% 100%,0 72%);
  border-block:1px solid; border-image:linear-gradient(100deg,#d99d43,#fff0cc 32%,#50edda 82%,#0c5059) 1;
  backdrop-filter:blur(14px);animation:bz-honour var(--duration) both;
}
.bz .ribbon:after{content:"";position:absolute;inset:-30% 0;background:linear-gradient(110deg,transparent 30%,#fff9d93b 49%,#fff9 51%,transparent 67%);animation:bz-polish .72s .16s both}
.bz .ribbon svg{width:4.3em;height:4.2em;filter:drop-shadow(0 2px 6px #ffb84a52)}
.bz .ribbon b{display:block;font:900 1.68em/1.08 var(--num);letter-spacing:.065em}
.bz .ribbon span{display:block;color:#ebfffc;letter-spacing:.065em;font-size:.89em;margin-top:.28em;text-transform:uppercase}
.bz.honours.calm .ribbon,.bz.honours.calm .ribbon:after{animation:none}
.bz.honours.calm .ribbon:after{display:none}
@keyframes bz-polish{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
@keyframes bz-honour{0%{opacity:0;transform:translateY(-28px) scale(.81)}10%{opacity:1;transform:translateY(2px) scale(1.045)}18%,86%{opacity:1;transform:none}91%{transform:scale(1.02)}100%{opacity:0;transform:translateY(-12px) scale(.96)}}
.bz.hud.battle .match{display:none}
.bz.hud.battle .results{pointer-events:auto;align-items:safe center}
.bz.hud.battle .tag.ally{filter:drop-shadow(0 1px 4px #14fff9a8)}
.bz.hud.battle .tag.ally b{border-bottom:1px solid currentColor}
.bz .ring-strip,.bz .redeploy{position:absolute;display:flex;align-items:center;gap:.6em;clip-path:var(--cut);background:#080e15e8;border-top:2px solid var(--mint);font:1.1em/1 var(--num);letter-spacing:.045em;padding:.62em .92em}
.bz .ring-strip{position:static;flex-wrap:wrap;justify-content:flex-end;max-width:min(100%,23em)}
.bz .ring-strip b+b{padding-left:.6em;border-left:1px solid #fff5}
.bz .ring-strip span{flex-basis:100%;text-align:right;color:var(--pale)}
.bz.hud .ring-strip{background:linear-gradient(105deg,#0c2029f2,#080e15ec 62%);row-gap:.45em}
.bz.hud .ring-strip b{font-weight:inherit;font-variant-numeric:tabular-nums}
.bz.hud .ring-strip b:nth-of-type(3){padding:.18em .5em;border-left:2px solid currentColor;background:#ffffff0f}
.bz.hud .ring-strip span{padding-top:.42em;border-top:1px solid #ffffff1f;font-variant-numeric:tabular-nums}
.bz .redeploy{bottom:5%;left:50%;translate:-50% 0;z-index:5;color:var(--mint);font-size:clamp(14px,2.5cqmin,23px);white-space:nowrap}
.bz .redeploy span{color:var(--gold)}
.bz.hud:has(.redeploy:not([hidden])) .bz-watch{bottom:calc(5% + 4.7em);padding:.65em 1em}
.bz.hud:has(.redeploy:not([hidden])) .bz-watch :is(small,span,meter){display:none}
@container (width<700px){
  .bz .ring-strip{font-size:11px;gap:.38em}
  .bz .ribbon{top:max(102px,17cqh);padding-inline:1.4em}
  .bz .redeploy{max-width:95%;white-space:normal;text-align:center}
}
.bz.hud {
  --pad-top:calc(env(safe-area-inset-bottom,0px) + 264 * min(1.6px,.31vh,.29vw));
  --info-top:calc(var(--edge) + min(19cqw,92px) + 22px);
  pointer-events:none;z-index:2;--edge:clamp(12px,2.7vmin,38px);--plate:#0a1014e0;
  font-size:clamp(13px,1.6vmin,19px);text-shadow:0 1px 3px #000c;
  & .live,& .scope,& .wound,& .results{position:absolute;inset:0}
  &:has(.telemetry:not([hidden])) :is(.bz-strip,.bz-buy){display:none}
  &.driving :is(.arsenal,.center,.prompt>:not(:last-child)){display:none}   /* a notice still gets through */
  & .board,& .telemetry{position:absolute;left:50%;translate:-50% 0;font:1.18em/1.12 var(--num);letter-spacing:.05em}
  & .board{top:60%;white-space:nowrap;color:var(--mint);background:linear-gradient(100deg,#0a1a23d9,#07121a9c);clip-path:var(--cut);border-left:3px solid currentColor;padding:.55em .8em}
  /* The vehicle card: clear glass with a lit rim. No backdrop blur, the match behind it moves on every frame. */
  & .telemetry{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:.4em .95em;bottom:var(--edge);width:min(94%,24.5em);padding:.55em .9em .6em;
    background:linear-gradient(180deg,#ffffff14,#ffffff05 34%,transparent),linear-gradient(100deg,#0a1a23c9,#07121a8f);clip-path:var(--cut);
    border-left:3px solid currentColor;box-shadow:inset 0 1px #ffffff3d,inset -1px 0 #ffffff1f,inset 0 -1px #ffffff1f}
  & .telemetry.air{grid-template-columns:auto 1fr auto}
  & .telemetry :is(p,section){margin:0;min-width:0}
  & .telemetry header{grid-column:1/-1;display:flex;align-items:center;gap:.7em;font-size:.86em;white-space:nowrap}
  & .telemetry strong{font-weight:inherit;color:white}
  & .telemetry em{font-style:normal}
  & .telemetry header em{color:var(--mint);font-size:.9em}
  & .telemetry.critical header em{color:currentColor}
  @media (prefers-reduced-motion:no-preference){& .telemetry.critical header em{animation:bz-alert .9s ease-in-out infinite}}
  & .telemetry header div{display:flex;gap:3px;margin-left:auto;font-size:.86em}
  & .telemetry header b{min-width:1.55em;padding:.2em 0 .12em;text-align:center;background:#ffffff1c;color:#a2b3bf;font-weight:inherit}
  & .telemetry .taken{color:var(--mint);background:#4fe9da33}
  & .telemetry .mine{background:var(--mint);color:#061521;text-shadow:none}
  & .telemetry p{display:flex;align-items:baseline;gap:.35em;color:white;white-space:nowrap}
  & .telemetry p b{min-width:1.32em;text-align:right;font:2.55em/.86 var(--num);letter-spacing:.01em;font-variant-numeric:tabular-nums}
  & .telemetry p span{color:var(--pale);font-size:.8em}
  & .telemetry .height b{min-width:.95em}
  & .telemetry section{display:grid;gap:.42em}
  & .telemetry .rail{display:grid;grid-template-columns:3.3em 1fr 3.9em;align-items:center;gap:.5em;font-size:.74em;line-height:1}
  & .telemetry .rail span{color:var(--pale)}
  & .telemetry .rail em{text-align:right;color:white;white-space:nowrap}
  & .telemetry i{position:relative;height:6px;overflow:hidden;background:#ffffff26}
  & .telemetry i u{position:absolute;inset:0;background:currentColor;transform-origin:left}
  & .telemetry .power{color:#dff8ff}
  & .telemetry .power.hot,& .telemetry .power.hot em{color:var(--gold)}
  & .telemetry .power.hot u{box-shadow:0 0 9px var(--gold)}
  & .telemetry .power i:after{content:"";position:absolute;inset:0 auto 0 62%;width:2px;background:#061521}   /* where nitro takes over */
  & .telemetry.air .power i:after{left:calc(50% - 1px);background:#ffffffa8}
  & .telemetry small{grid-column:1/-1;display:flex;gap:.9em;padding-top:.45em;border-top:1px solid #ffffff1f;color:white;font-size:.72em;letter-spacing:.02em}
  & .telemetry small:empty{display:none}
  & .telemetry small u{display:flex;align-items:center;gap:.4em;white-space:nowrap;text-decoration:none}
  & .telemetry kbd[data-glyph]{font-size:12px}
  /* Phones: a slim strip in the free space below the driving buttons, the same upright and sideways. */
  &.coarse .telemetry{font-size:13px;gap:.25em .8em;width:min(100% - 14px,27em);padding:.4em .8em .45em;bottom:calc(6px + env(safe-area-inset-bottom,0px))}
  &.coarse .telemetry p b{font-size:2.1em}
  &.coarse .telemetry .rail{font-size:.84em}
  &.coarse:not(.driving) .telemetry{left:max(var(--edge),env(safe-area-inset-left,0px));translate:none;width:max-content;min-width:24.5em;bottom:calc(var(--edge) + 5.4em)}
  @container (width < 700px){& .telemetry{font-size:14px;bottom:19%}
    &.coarse:not(.driving) .telemetry{bottom:auto;top:18%;left:50%;translate:-50% 0;width:min(100% - 14px,27em);min-width:0}
  }
  & .earned{color:var(--gold);margin-top:.3em}
  & .amount{position:absolute;left:34px;bottom:12px;font:22px/1 var(--num);letter-spacing:.02em;text-shadow:0 1px 2px #000,0 0 4px #000c;transform-origin:left bottom}
  & .amount.big{font-size:27px}
  & .wound{background:radial-gradient(ellipse 72% 72%,transparent 66%,#6d0a0a26 90%,#8f0d0d70 130%)}
  & .wound.beat{animation:bz-beat .92s ease-in-out infinite}
  & .scope{background:radial-gradient(circle closest-side,transparent 78%,#1213138a 88%,#060808 89%)}
  & .scope i{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:89cqmin;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#f64838 0 2px,transparent 3px),linear-gradient(#101212,#101212) center/100% 1px no-repeat,linear-gradient(#101212,#101212) center/1px 100% no-repeat}
  & .scope i:after{content:"";position:absolute;inset:53% 49% 10%;background:repeating-linear-gradient(#111 0 2px,transparent 2px 3cqmin)}
  & .tactical,& .match,& .readouts,& .vitals,& .arsenal,& .center,& .prompt,& .xp,& .tag,& .marker{position:absolute}
  & .tactical{left:var(--edge);top:var(--edge);display:grid;gap:1em;justify-items:start}
  & .squad{display:grid;gap:.35em;width:clamp(174px,21cqmin,248px);font-size:clamp(13px,1.45cqmin,17px)}
  & .mate{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.28em .6em;align-items:center;padding:.38em .65em;
    border:1px solid #c6f9ff30;border-left:3px solid var(--mint);border-radius:3px 9px 9px 3px;
    background:linear-gradient(110deg,#143439df,#07131de8 62%);backdrop-filter:blur(8px);box-shadow:0 2px 6px #0003}
  & .mate div{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:.5em;min-width:0}
  & .mate b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  & .mate span{flex:none;padding:.12em .55em;border-radius:2em;background:#b1e3f01a;color:#d2f5fe;font:1em/1 var(--num);letter-spacing:.045em}
  & .mate span:after{content:" m"}
  & .mate i{height:5px;border-radius:2px;background:#eefaff38;overflow:hidden}
  & .mate i:has(+[hidden]){grid-column:1/-1}
  & .mate u{display:block;background:currentColor;height:100%;transform-origin:left}
  & .mate em{font:.89em/1 var(--num);letter-spacing:.055em;white-space:nowrap}
  & .sweep{position:relative;width:clamp(92px,20cqmin,250px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#101a1fd9,#0a1014e8 72%);box-shadow:0 0 0 2px #0a1014,0 0 0 3px #ffffff3d,0 6px 18px #0007}
  & .sweep.scan{margin-bottom:calc(1.15em + 9px);box-shadow:0 0 0 2px #0a1014,0 0 0 4px var(--mint),0 0 22px #4fe9da66}
  & .sweep canvas{display:block;width:100%;height:100%;border-radius:50%}
  & .sweep b{position:absolute;top:calc(100% + 9px);left:50%;transform:translateX(-50%);color:var(--mint);white-space:nowrap;font:1.15em/1 var(--num);letter-spacing:.08em}
  & .match,& .prompt{left:50%;transform:translateX(-50%);text-align:center}
  & .match{top:var(--edge);white-space:nowrap}
  & .match>div:first-child{display:flex;justify-content:center;align-items:stretch;background:linear-gradient(#141d22f0,#0a1014f0);clip-path:polygon(0 0,100% 0,calc(100% - 1em) 100%,1em 100%)}
  & .match b,& .match strong{font:2.45em/1.2 var(--num);width:2.5em;color:var(--mint);padding-top:.05em}
  & .match b:first-child{background:linear-gradient(90deg,#4fe9da38,transparent)}
  & .match b:last-child{color:var(--red);background:linear-gradient(270deg,#ff6f5c38,transparent)}
  & .match strong{font-size:1.85em;line-height:1.6;width:3.3em;color:white;letter-spacing:.02em}
  & .race{display:flex;gap:4px;padding:0 1em;margin-top:3px}
  & .race i{flex:1;height:3px;background:var(--mint);transform-origin:right;box-shadow:0 0 6px #4fe9da88}
  & .race i:last-child{background:var(--red);transform-origin:left;box-shadow:0 0 6px #ff6f5c88}
  & .match small{font:.98em/1 var(--num);letter-spacing:.14em;color:#dfe8ea;margin:.55em auto 0;text-transform:uppercase}
  & .match p{width:max-content;margin:.45em auto 0;background:var(--plate);padding:.3em .8em;font:1.12em/1.2 var(--num);letter-spacing:.05em;text-transform:uppercase}
  & .prompt>*,& .marker,& .tag b{background:var(--plate);padding:.24em .6em;font-size:.88em;line-height:1.25}
  /* Flow the line and the feed beneath the actual ring height, including wrapped warnings. */
  & .readouts{top:var(--edge);right:var(--edge);width:min(33cqw,27em);display:flex;flex-direction:column;align-items:flex-end;gap:.48em}
  & .live[hidden]~.readouts :is(.net,.feed){display:none}
  &.coarse .readouts{top:calc(var(--edge) + var(--corner-drop,46px))}
  .stage[data-live=match]:where(:has(#report-issue)) &:not(.coarse) .readouts{top:calc(var(--top,32px) + 54px)}
  & .net{display:flex;align-items:center;justify-content:flex-end;gap:.75em;white-space:nowrap;font:1.05em/1 var(--num);letter-spacing:.06em;color:#dfe8ea}
  /* Signal bars and round trip in the colour of the line. Warnings show only while something is wrong. */
  & .net-link{display:flex;align-items:flex-end;gap:.4em;padding:.2em .42em;border-radius:2px;background:#0a1014b8}
  & .net-link i{display:flex;align-items:flex-end;gap:.14em;height:1.1em;filter:drop-shadow(0 1px 1px #000)}
  & .net-link i b{width:.25em;height:30%;border-radius:1px;background:currentColor;opacity:.28}
  & .net-link i b:nth-child(2){height:53%}
  & .net-link i b:nth-child(3){height:76%}
  & .net-link i b:nth-child(4){height:100%}
  & .net:is([data-bars="1"],[data-bars="2"],[data-bars="3"],[data-bars="4"]) i b:first-child,& .net:is([data-bars="2"],[data-bars="3"],[data-bars="4"]) i b:nth-child(2),& .net:is([data-bars="3"],[data-bars="4"]) i b:nth-child(3),& .net[data-bars="4"] i b:nth-child(4){opacity:1}
  & .net[data-tone=good] .net-link{color:#4fe9da}
  & .net[data-tone=fair] .net-link{color:#ffcf6b}
  & .net[data-tone=poor] .net-link{color:#ff6b6b}
  & .net-chips{display:flex;gap:.4em}
  & .net-chips em{font-style:normal;font-size:.86em;padding:.14em .42em .06em;border:1px solid #ffcf6b8c;border-radius:2px;background:#241a05e0;color:#ffcf6b}
  & .net[data-tone=poor] .net-chips em{border-color:#ff6b6b8c;background:#2a0d12e0;color:#ff8f8f}
  & .feed{width:100%;display:flex;flex-direction:column;align-items:flex-end;gap:.26em}
  & .frag,& .award{display:flex;align-items:center;max-width:100%}
  & .award{position:absolute;right:0}
  & .frag{gap:.55em;padding:.34em .88em;font-size:.92em;line-height:1.2;background:linear-gradient(105deg,#0c1f2bd9,#071118ec);
    border:1px solid #d5f3ff36;border-radius:2em;backdrop-filter:blur(8px);box-shadow:0 2px 5px #0003}
  & .frag[data-row="1"]{order:1}
  & .frag[data-row="2"]{order:2}
  & .frag[data-row="3"]{order:3}
  & .frag[data-row="4"]{order:4}
  & .frag.own{border-color:#ffca65ba;background:linear-gradient(100deg,#543814ed,#151a1fee 58%);box-shadow:inset 3px 0 var(--gold),0 2px 7px #0005}
  & .frag b,& .tag b,& .row span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  & .frag>span{flex:none;width:3.3em;text-align:center;color:#e9f3fa}
  & .frag svg{display:block;width:100%;height:1.22em}
  & .frag [data-id=melee]{color:#ffad64}
  & .frag [data-id=orbital]{color:#8adfff}
  & .frag em{flex:none;width:1.12em;color:#ffd15c;display:grid}
  & .vitals,& .arsenal{bottom:var(--edge)}
  & .vitals{left:var(--edge);width:17.5em;padding:.35em 1em .8em;background:linear-gradient(90deg,#0a1014e8,#0a101499 60%,transparent);border-left:3px solid}
  & .buff{position:absolute;left:-3px;bottom:calc(100% + .4em);padding:.32em .8em;background:var(--plate);border-left:3px solid;color:var(--gold);font:1.1em/1.1 var(--num);letter-spacing:.07em;text-transform:uppercase}
  & .hp{display:flex;align-items:baseline;gap:.35em}
  & .hp b{font:3.3em/1 var(--num);color:white}
  & .hp small{font:1.15em/1 var(--num);letter-spacing:.1em;color:inherit}
  & .life{position:relative;height:.62em;margin-top:.2em;transform:skewX(-22deg);overflow:hidden;background:#ffffff24;mask:repeating-linear-gradient(90deg,#000 0 calc(10% - 3px),transparent 0 10%)}
  & .life i,& .life u{position:absolute;inset:0;transform-origin:left;background:currentColor}
  & .life u{background:#fff}
  & .life:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,#fffc,transparent) no-repeat 0/34% 100%;opacity:0}
  & .life.mend:after{opacity:1;animation:bz-mend .8s linear infinite}
  & .arsenal{right:var(--edge);display:grid;justify-items:end;gap:6px}
  & .belt{display:flex;gap:6px}
  & .belt>span{position:relative;width:3.7em;height:4.5em;display:grid;grid-template-rows:1fr 1.45em;place-items:center;overflow:hidden;background:var(--plate);color:#d5dfe2;clip-path:polygon(0 0,calc(100% - .6em) 0,100% .6em,100% 100%,0 100%);box-shadow:inset 0 0 0 1px #ffffff26}
  & .belt i{position:absolute;inset:0 0 1.45em;background:linear-gradient(#ffb84a59,#ffb84a22);transform-origin:bottom;transform:scaleY(0)}
  & .belt svg{position:relative;width:1.75em;height:1.75em;margin:.35em .5em 0 0}
  & .belt b{position:absolute;right:.38em;top:1.75em;font:1.05em/1 var(--num);color:#fff}
  & .belt .ready{color:var(--gold);box-shadow:inset 0 0 0 2px var(--gold);animation:bz-ready 1.3s ease-in-out infinite}
  & .belt .spent{opacity:.45}
  & .weapons{display:grid;grid-template-columns:auto auto auto;align-items:center;gap:.2em 1em;padding:.5em 1em .65em 1.4em;background:linear-gradient(90deg,transparent,#0a101499 25%,#0a1014e8);border-right:3px solid #fff}
  & .reserve{display:flex;align-items:center;gap:.4em;opacity:.72}
  & .reserve kbd,& .prompt kbd{width:auto;min-width:1.7em;height:1.7em;padding:0 .4em}
  & .equipped{text-align:center;font:1.05em/1 var(--num);letter-spacing:.09em}
  & .weapons svg{width:8.4em;height:2.7em}
  & .reserve svg{width:4.4em;height:1.7em}
  & .ammo{display:flex;align-items:baseline;justify-content:flex-end;gap:.32em;min-width:6.4em}
  & .ammo b{font:3.7em/1 var(--num)}
  & .ammo span{font:1.55em/1 var(--num);color:#c3d0d3}
  & .rounds{grid-column:1/-1;height:.42em;background:#ffffff26;transform:skewX(-22deg);mask:repeating-linear-gradient(90deg,#000 0 calc(100%/var(--n,30) - 1.5px),transparent 0 calc(100%/var(--n,30)))}
  & .rounds i{display:block;height:100%;background:currentColor;transform-origin:right}
  & .marker,& .tag{top:0;left:0}
  & .tag b{display:block;max-width:12em;background:#0a1014b8}
  & .tag i{display:block;margin:2px auto 0;width:15px;height:9px;background:currentColor;clip-path:polygon(0 0,50% 40%,100% 0,100% 55%,50% 100%,0 55%)}
  & .center{left:50%;top:50%}
  & .aim,& .hit,& .safe,& .arc{position:absolute}
  & .aim:before{content:"";position:absolute;inset:-2px;border-radius:50%;background:currentColor;box-shadow:0 0 2px 1px #000a}
  & .aim.hostile:before{background:#ff3558;box-shadow:0 0 6px 2px #ff163eaa}
  & .aim i,& .hit i{position:absolute;left:-1px;top:0;width:2px;height:9px;background:currentColor;transform-origin:50% 0;box-shadow:0 0 0 1px #000a}
  & .hit i{height:10px;border-radius:1px;transform:rotate(45deg) translateY(6px)}
  & .hit i:nth-child(2){transform:rotate(135deg) translateY(6px)}
  & .hit i:nth-child(3){transform:rotate(225deg) translateY(6px)}
  & .hit i:nth-child(4){transform:rotate(315deg) translateY(6px)}
  & .hit.upper i{height:11px;box-shadow:0 0 0 1px #000a,0 0 6px #7dffe199}
  /* A second X outside the first: only a head earns it. */
  & .hit.head i{width:3px;left:-1.5px}
  & .hit.fatal i{width:3px;left:-1.5px;height:13px;box-shadow:0 0 0 1px #000a,0 0 9px #ff2348}
  & .hit.blast i{width:4px;left:-2px;height:7px;box-shadow:0 0 0 1px #000a,0 0 8px #ff7a1899}
  & .hit.blast i::after{content:"";position:absolute;left:1px;top:calc(100% + 3px);width:2px;height:4px;background:currentColor}
  & .hit.armor i{width:3px;left:-1.5px;height:9px;box-shadow:0 0 0 1px #000a,0 0 8px #2ccfffcc}
  & .hit b{position:absolute;left:-1.5px;top:0;width:3px;height:7px;border-radius:1px;background:currentColor;box-shadow:0 0 0 1px #000a;transform-origin:50% 0;transform:rotate(45deg) translateY(var(--out,19px));opacity:0}
  & .hit b:nth-of-type(2){transform:rotate(135deg) translateY(var(--out,19px))}
  & .hit b:nth-of-type(3){transform:rotate(225deg) translateY(var(--out,19px))}
  & .hit b:nth-of-type(4){transform:rotate(315deg) translateY(var(--out,19px))}
  & .hit.head b{opacity:1;background:#ffd86a;box-shadow:0 0 0 1px #000a,0 0 7px #ffb52bcc}
  & .hit.fatal b{opacity:1;--out:24px;height:11px;background:currentColor;box-shadow:0 0 0 1px #000a,0 0 10px #ff2348}
  & .hit.fatal.head b{background:#ffd86a;box-shadow:0 0 0 1px #000a,0 0 10px #ffb52b}
  & .hit.armor.break b{opacity:1;--out:28px}
  & .hit s{position:absolute;box-sizing:border-box;left:-14px;top:-14px;width:28px;height:28px;border:2px solid currentColor;transform:rotate(45deg);opacity:0}
  & .hit.armor s{box-shadow:0 0 8px #2ccfffaa,inset 0 0 8px #2ccfff77}
  & .hit.armor.break s{left:-23px;top:-23px;width:46px;height:46px;border-width:3px}
  & .hit.fatal s{left:-32px;top:-32px;width:64px;height:64px;border:0;border-radius:50%;background:radial-gradient(closest-side,#ff234888 20%,#ff234800)}
  & .hit.fatal.head s{border:2px solid #ffd86a;box-shadow:0 0 12px #ffb52b99}
  & .hit.a b{animation:bz-burst-a .24s cubic-bezier(.1,.8,.3,1)}
  & .hit.b b{animation:bz-burst-b .24s cubic-bezier(.1,.8,.3,1)}
  & .hit.a:is(.armor,.fatal) s{animation:bz-shatter-a .3s ease-out}
  & .hit.b:is(.armor,.fatal) s{animation:bz-shatter-b .3s ease-out}
  & .hit.still *{animation:none!important}
  & .hit.still.armor s{opacity:.85}
  & .hit u{position:absolute;left:-19px;top:-19px;width:38px;height:38px;border-radius:50%;border:2px solid #ffcc49;opacity:0}
  & .badge{position:absolute;left:0;top:-46px;width:17px;height:19px;margin:-9px 0 0 -8.5px;color:#ffcc49;filter:drop-shadow(0 0 1px #000) drop-shadow(0 1px 3px #000c)}
  & .badge svg{display:block;width:100%;height:100%}
  & .badge.kill{top:-66px;width:38px;height:38px;margin:-19px 0 0 -19px;padding:8px;color:#ffe9e4;background:linear-gradient(#ff3d55,#a80f2a);clip-path:polygon(50% 0,100% 26%,100% 74%,50% 100%,0 74%,0 26%)}
  & .badge.kill.gold{color:#ffd76a;background:linear-gradient(#5a1420,#23070c)}
  & .safe{transform:translate(-50%,-50%);color:var(--mint);border:2px solid;border-radius:50%;padding:2px}
  & .arc{width:36cqmin;height:36cqmin;--w:5%;--s:24deg;filter:drop-shadow(0 0 5px #ff1438cc)}
  & .arc::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from calc(var(--s)*-1),transparent,#ff1f3d calc(var(--s)*.5),#ff7a68 var(--s),#ff1f3d calc(var(--s)*1.5),transparent calc(var(--s)*2));mask:radial-gradient(closest-side,transparent calc(97% - var(--w)),#000 calc(98% - var(--w)) 97%,transparent 98%)}
  & .arc::after{content:"";position:absolute;left:50%;top:-13px;width:20px;height:11px;transform:translateX(-50%);background:#ff3a48;clip-path:polygon(50% 0,100% 100%,50% 58%,0 100%)}
  /* Thumbs own the lower half: a tighter ring keeps an arc from behind off the quick bar and buttons. */
  &.coarse .arc{width:30cqmin;height:30cqmin}
  & .flinch{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 75% 75%,transparent 54%,#c3102448 84%,#d5142bb0 128%)}
  & .nade{position:absolute;width:0;height:0;transform:rotate(var(--a,0rad))}
  & .nade span{position:absolute;left:-19px;top:calc(-13cqmin - 19px);width:38px;height:38px;display:grid;place-items:center;border-radius:50%;color:white;background:#b3141ce6;box-shadow:0 0 0 2px #ffffffd9,0 0 14px #ff2a1f99;transform:rotate(calc(var(--a,0rad)*-1));animation:bz-nade .5s ease-in-out infinite}
  & .nade svg{width:24px;height:24px}
  & .nade i{position:absolute;left:-9px;top:calc(-13cqmin - 36px);width:18px;height:11px;background:#ff4a36;clip-path:polygon(50% 0,100% 100%,0 100%)}
  & .nade.now span{animation-duration:.2s;background:#ff2417}
  & .prompt{top:62%;white-space:nowrap}
  & .coach{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);display:flex;align-items:center;gap:.7em;padding:.55em 1.1em;background:linear-gradient(90deg,#0a1014b0,#0a1014f0);border-left:3px solid var(--gold);font-size:1.12em;white-space:nowrap}
  & .coach kbd{position:static;width:auto;min-width:1.8em;height:1.8em;padding:0 .5em}
  & .talk{position:absolute;left:var(--edge);bottom:calc(var(--edge) + 8.6em);width:min(32em,64%);font-size:.98em;line-height:1.35}
  & .talk [role=log]>div{width:fit-content;max-width:100%;margin-top:3px;padding:.2em .6em;background:#0a1014c0;overflow-wrap:anywhere;animation:bz-said 9s forwards}
  & .talk.open [role=log]>div{animation:none}
  & .talk p{width:fit-content;margin-top:5px;padding:.2em .6em;background:var(--plate);border-left:3px solid var(--mint)}
  & .talk form{display:flex;align-items:center;margin-top:5px;background:var(--plate);border-left:3px solid var(--mint);pointer-events:auto}
  & .talk form b{padding:0 .8em;color:var(--mint)}
  & .talk input{flex:1;min-width:0;padding:.6em .6em .6em 0;border:0;outline:0;background:none;color:white;font:inherit}
  /* One-tap calls under the line, each in the colour of its kind. */
  & .talk.open{z-index:5}
  & .talk .calls{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;margin-top:5px;pointer-events:auto}
  & .talk .calls button{--tone:#c3d2dc;min-width:0;min-height:36px;margin:0;padding:.3em .2em;overflow:hidden;white-space:nowrap;text-align:center;cursor:pointer;touch-action:manipulation;color:#f4fbfc;background:#0a1014f0;border:1px solid color-mix(in srgb,var(--tone) 50%,transparent);border-bottom:3px solid var(--tone);border-radius:2px;font:1.02em/1 var(--num);letter-spacing:.04em;text-transform:uppercase;text-shadow:none}
  & .talk .calls [data-tone=threat]{--tone:var(--red)}
  & .talk .calls [data-tone=advance]{--tone:var(--mint)}
  & .talk .calls [data-tone=tactical]{--tone:var(--gold)}
  & .talk .calls button:is(:hover,:focus-visible,.picked){color:#071519;background:var(--tone)}
  &.coarse .talk .calls button{min-height:40px}
  /* Over the score table there is nothing left to call. */
  &:has(.results:not([hidden])) .talk .calls{display:none}
  @container (width < 600px){ & .talk .calls{grid-template-columns:repeat(3,minmax(0,1fr))} }
  /* Sideways phones: two lines of chat leave the drawer clear of the radar. */
  @container (height < 520px){ &.coarse .talk.open [role=log]>div:nth-last-child(n+3){display:none} }
  /* The first-match hint would show through between the calls. */
  &:has(.talk.open) .coach{visibility:hidden}
  /* Small upright phones carry health and ammunition up here: the open drawer goes under them. */
  @container (orientation:portrait) and (height < 744px){
    &.coarse .talk.open,.stage[data-live=match] &.coarse .talk.open{top:calc(var(--info-top) + 46px)}
    &.coarse .talk.open [role=log]>div:nth-last-child(n+2){display:none}
    &.coarse .talk.open [role=log]>div{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
    &.coarse:has(.talk.open) .match-tools .bz-buy{visibility:hidden}
  }
  & .prompt>*{width:max-content;margin:.35em auto}
  & .xp{left:55%;top:43%;white-space:nowrap}
  & .award{left:0;right:auto;max-width:none;width:max-content;color:var(--gold);font:1.45em/1.1 var(--num);letter-spacing:.05em;text-shadow:0 1px 4px #000,0 0 2px #000}
  /* One combat badge at a time: under the score bar, above the crosshair, and a step lower while a multi-kill shows. */
  & .medals{position:absolute;top:calc(var(--edge) + 6.6em);left:50%;translate:-50% 0;width:max-content;max-width:94%;font-size:clamp(11px,1.65cqmin,18px)}
  &:has(.match p:not([hidden])) .medals{margin-top:2.3em}
  &:has(.multi:not([hidden])) .medals{margin-top:3.9em}
  &:has(.match p:not([hidden])):has(.multi:not([hidden])) .medals{margin-top:6.2em}
  & .medal{display:flex;align-items:center;gap:.75em;padding:.4em 1em .4em .75em;clip-path:var(--notch);color:var(--tone);white-space:nowrap;
    background:linear-gradient(105deg,color-mix(in srgb,var(--tone) 34%,transparent),transparent 58%),linear-gradient(#11181ff2,#05090dec);border-top:2px solid}
  & .medal.prestige{border:1px solid #ffd778;box-shadow:inset 0 0 0 1px #8a5a12,inset 0 0 1.4em #ffcf6b52}
  & .medal>i{display:flex}
  & .medal svg{width:2.6em;height:2.6em;filter:drop-shadow(0 2px 5px #000b)}
  & .plate{fill:#141b1f}
  & .medal b{display:block;font:1.5em/1 var(--num);letter-spacing:.08em;color:#fff6e4}
  & .medal small{display:block;margin-top:.3em;font:max(10px,.8em)/1 var(--num);letter-spacing:.14em}
  & .medal em{font-style:normal;font:1.4em/1 var(--num);color:#fff6e4;padding-left:.55em;border-left:1px solid #ffffff4d}
  /* The line to the match. It sits under the score, the multi-kill and the medal, and steps down as they come. */
  & .line-banner{position:absolute;z-index:3;left:50%;translate:-50% 0;top:calc(var(--edge) + 6.6em);margin-top:calc(var(--over,0em) + var(--multi,0em) + var(--medal,0em));width:max-content;max-width:min(94%,34em);display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.25em .5em;padding:.55em 1.1em;clip-path:var(--notch);background:linear-gradient(105deg,#3d1318f2,#12080bf0 62%);border-top:2px solid #ff6b6b;font:clamp(11px,1.65cqmin,18px)/1.15 var(--num);letter-spacing:.09em;text-align:center;color:#ffece8}
  & .line-banner i{width:.62em;height:.62em;border-radius:50%;background:#ff6b6b;box-shadow:0 0 8px #ff6b6b}
  & .line-banner b{font:1.2em/1.1 var(--num)}
  & .line-banner em{font-style:normal;color:var(--pale)}
  & .line-banner span{font-size:1.1em;color:#ffb1ac}
  & .line-banner.restored{border-color:#4fe9da;background:linear-gradient(105deg,#0b3c35f2,#06141af0 62%);color:#9bfaee}
  & .line-banner.restored i{background:#4fe9da;box-shadow:0 0 8px #4fe9da}
  &:has(.match p:not([hidden])) .line-banner{--over:2.3em}
  &:has(.multi:not([hidden])) .line-banner{--multi:3.9em}
  &:has(.medal:not([hidden])) .line-banner{--medal:4.8em}
  @media (prefers-reduced-motion:no-preference){ & .line-banner:not(.still):not(.restored) i{animation:bz-line .8s ease-in-out infinite alternate} }
  /* Small screens: the badge shrinks with the multi-kill banner and follows it. */
  @container (width < 700px){
    & .medals{top:13%;font-size:11px}
    &.battle .medals{top:19%}
    &:has(.multi:not([hidden])) .medals{margin-top:3.7em}
    &:has(.match p:not([hidden])) .medals{margin-top:2.3em}
    &:has(.match p:not([hidden])):has(.multi:not([hidden])) .medals{margin-top:6em}
    & .medal{gap:.6em;padding:.3em .7em .3em .55em}
    &:has(.medal:not([hidden])) :is(.feed,.talk:not(.open)){visibility:hidden}
    & .line-banner{top:13%;font-size:11px}
    &.battle .line-banner{top:19%}
    &:has(.multi:not([hidden])) .line-banner{--multi:3.7em}
  }
  /* The smallest phones: a multi-kill takes the warnings' line for its two seconds. */
  @container (width < 360px){ &:has(.multi:not([hidden])) .net-chips{visibility:hidden} }
  @container (width < 480px){
    & .line-banner em{display:none}
    & .line-banner span{flex-basis:100%}
  }
  /* A short phone held upright keeps health and ammo under the score: the banner goes below that row. */
  @container (orientation:portrait) and (height < 744px){
    &.coarse .line-banner{top:max(var(--info-top) + 100px,13% + var(--over,0em) + var(--multi,0em) + var(--medal,0em));margin-top:0}
    &.coarse.battle .line-banner{top:max(var(--info-top) + 100px,19% + var(--over,0em) + var(--multi,0em) + var(--medal,0em))}
  }
  /* The warmup line and the supply notice stand there on a narrow screen: the banner goes under them, the radio under it. */
  @container (width < 900px){
    &:has(:is(.staging,.supply-toast):not([hidden])) .line-banner{top:calc(max(122px,17cqh) + 5em)}
    &:has(.line-banner:not([hidden])) .radio{top:max(246px,40cqh)}
    /* The chat log starts at the top of a phone. It steps aside while the banner is up. */
    &:has(.line-banner:not([hidden])) .talk:not(.open){visibility:hidden}
  }
  /* Out of the fight the score and the badges are gone, and the banner rises clear of the death card. */
  &:has(.live[hidden]) .line-banner{top:calc(var(--edge) + 50px);margin-top:0}
  &.battle:has(.live[hidden]) .line-banner{top:max(19%,var(--edge) + 110px)}
  @container (height < 520px){
    & .medals{top:calc(var(--edge) + 6.2em);font-size:10px}
    & .medal{padding-block:.25em}
    & .line-banner{top:calc(var(--edge) + 6.2em);font-size:10px}
  }
  & .results section{background:linear-gradient(#152026f5,#0a1014f5);box-shadow:0 18px 60px #0008}
  /* The recap and the spectator bar share one column at the foot of the screen, so they can never meet. */
  & .fallen{position:absolute;bottom:5%;left:50%;translate:-50% 0;width:min(94%,30em);display:grid;grid-template-columns:minmax(0,1fr);gap:.55em}
  & .death{position:relative;clip-path:var(--notch);padding:.85em 1.2em 1em;background:linear-gradient(90deg,#ff2544,#ff354b66,transparent) top/100% 3px no-repeat,linear-gradient(140deg,#411621e8,#071018e6 52%,#071018cc);box-shadow:inset 0 0 0 1px #ff46605c;backdrop-filter:blur(12px)}
  & .death small{display:flex;align-items:center;gap:.7em;padding-right:8.5em;min-height:2.4em;font:bold .7em Arial;letter-spacing:.14em;color:#ff929c;text-transform:uppercase;white-space:nowrap}
  & .death small b{padding:.3em .55em;background:#d91b3c;color:white;letter-spacing:.2em;text-shadow:none}
  & .death small span{text-transform:uppercase}
  & .death h2{font-size:2em;line-height:1.1;margin:.08em 0 0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  & .death>em{display:block;margin-bottom:.45em;font:normal .9em/1.2 var(--num);letter-spacing:.14em;color:var(--pale);text-transform:uppercase}
  & .death div{display:flex;flex-wrap:wrap;align-items:center;gap:.4em .65em;border-top:1px solid #fff3;padding-top:.5em;font:1.25em/1 var(--num);text-transform:uppercase;letter-spacing:.04em}
  & .death div strong{font-weight:inherit;color:white}
  & .death svg{display:block;width:3.5em;height:1.2em}
  & .death div b{margin-left:auto;font-size:.78em;white-space:nowrap;color:#ff929c;border:1px solid;padding:.26em .45em}
  & .death div span{text-transform:none;color:var(--gold);white-space:nowrap}
  & .death div b[hidden]+span{margin-left:auto}
  & .death div u{flex-basis:100%;text-decoration:none;font-size:.76em;letter-spacing:.1em;color:var(--gold)}
  & .death p{font-size:.8em;margin-top:.8em;color:var(--pale)}
  & .death .skip{position:absolute;top:.6em;right:.8em;display:flex;align-items:center;gap:.45em;min-height:32px;padding:.2em .65em;pointer-events:auto;touch-action:manipulation;cursor:pointer;color:white;background:#ffffff14;border:1px solid #ffffff38;border-radius:3px;font:.78em/1 var(--num);letter-spacing:.14em}
  & .death.slim{justify-self:center;width:max-content;max-width:100%;box-sizing:border-box;padding:.45em 1em}
  & .death.slim>:not(p){display:none}
  & .death.slim p{margin:0}
  &:has(.redeploy:not([hidden])) .fallen{bottom:calc(5% + 4.4em)}
  &:has(.fallen>:not([hidden])) .radio{bottom:auto;top:max(190px,33cqh)}
  & .watch-bar{display:grid;grid-template-columns:minmax(0,1fr);gap:.45em;padding:.7em 1em .6em;clip-path:var(--notch);background:linear-gradient(90deg,var(--mint),#4fe9da22) top/100% 2px no-repeat,linear-gradient(140deg,#0c2029ea,#071018e2 55%,#071018c8);box-shadow:inset 0 0 0 1px #4fe9da33;backdrop-filter:blur(12px)}
  & .watch-bar header{display:flex;align-items:baseline;gap:.7em;min-width:0}
  & .watch-bar header b{font:bold .68em Arial;letter-spacing:.18em;color:var(--mint)}
  & .watch-bar header strong{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:1.6em/1.1 var(--num);letter-spacing:.04em;color:white}
  & .watch-bar header em{font-style:normal;font-size:.75em;color:var(--pale);white-space:nowrap}
  & .watch-who{display:flex;justify-content:space-between;gap:1em;font-size:.82em;color:var(--pale)}
  & .watch-who span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  & .watch-who span:last-child{white-space:nowrap}
  & .watch-hp{display:flex;align-items:center;gap:.7em}
  & .watch-hp i{position:relative;flex:1;height:7px;overflow:hidden;background:#ffffff26}
  & .watch-hp u{position:absolute;inset:0;background:currentColor;transform-origin:left}
  & .watch-hp b{font:1.2em/1 var(--num);color:white;white-space:nowrap;font-variant-numeric:tabular-nums}
  & .watch-kit{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2em .8em;font:1.15em/1.15 var(--num);letter-spacing:.05em;text-transform:uppercase}
  & .watch-kit strong{font-weight:inherit;color:white}
  & .watch-kit b{font-weight:inherit;color:var(--gold);white-space:nowrap}
  & .watch-kit span{margin-left:auto;color:var(--mint)}
  & .watch-hint{display:flex;align-items:center;justify-content:center;gap:.6em;padding-top:.45em;border-top:1px solid #ffffff1f;font-size:.82em;color:var(--pale)}
  & .watch-hint button{display:grid;place-items:center;justify-content:center;min-width:48px;min-height:32px;padding:.1em .5em;pointer-events:auto;touch-action:manipulation;cursor:pointer;color:white;background:#ffffff12;border:1px solid #ffffff2e;border-radius:3px;font:inherit}
  & .watch-hint>span:last-child{margin-left:.6em;white-space:nowrap}
  /* The belt pins its keys to a corner; these sit where they are put. */
  & .watch-bar kbd[data-glyph],& .death .skip kbd[data-glyph]{position:static;margin:0}
  & .watch-hint button kbd[data-glyph]{font-size:14px}
  &.coarse .death .skip{min-height:40px;min-width:60px;justify-content:center}
  &.coarse .watch-hint button{min-height:40px;min-width:76px}
  &.coarse .death small{min-height:40px}
  &:has(.match-tools section:not([hidden])) .watch-bar{display:none}
  /* The match tools' own spectator card gives way; its keys still switch players. */
  &:has(.watch-bar:not([hidden])) .bz-watch{display:none}
  /* Sideways phones: the two cards sit side by side instead of climbing the screen. */
  @container (height < 520px) and (width >= 640px) {
    & .fallen{display:flex;justify-content:center;align-items:flex-end;width:min(96%,46em);bottom:3%}
    & .fallen>*{flex:1 1 0;min-width:0;max-width:23em}
    &:has(.fallen>:not([hidden])) .radio{top:41%}
  }
  @container (height < 520px) {
    & .death{padding:.5em .9em .6em}
    & .death h2{font-size:1.5em}
    & .death p{margin-top:.4em}
    & .watch-bar{gap:.3em;padding:.45em .8em .4em}
  }
  /* Upright phones: the spectator bar on its own stays above the thumb buttons. */
  @container (orientation:portrait) and (width < 1080px) {
    &.coarse:not(:has(.death:not([hidden]))) .fallen{bottom:min(var(--pad-top),38%)}
  }
  & .results{background:#05090bb0;display:grid;place-items:center;overflow:auto;touch-action:pan-x pan-y}
  & .results:has(footer:not([hidden])){pointer-events:auto}
  & .results .bz-next{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.55em;flex:1 0 100%}
  & .results .bz-next select:disabled{opacity:1}
  & .results footer{flex-wrap:wrap;position:sticky;bottom:0;background:#101a20;padding:.65em;border-radius:2px}
  & .results footer button{order:2}
  /* What the pad does on the results, on the same row as the two buttons. */
  & .results .pad-legend{display:none}
  &[data-device=gamepad] .results .pad-legend{display:flex;flex-wrap:wrap;align-items:center;gap:.35em 1em;order:1;margin:0 auto 0 0;font:600 12px/1 Arial,sans-serif;color:#dbe8ee;text-shadow:none}
  & .results .pad-legend span{display:flex;align-items:center;gap:.45em;white-space:nowrap}
  @container (width<600px){ & .results .bz-next{grid-template-columns:repeat(2,minmax(0,1fr))} }
  & .results section{width:min(96%,900px);padding:1.4em 1.6em;border-top:3px solid var(--gold)}
  & .results header{display:flex;align-items:center;justify-content:space-between;gap:1.5em;padding:0 .7em 1em}
  & .results header svg{width:min(44%,300px);height:auto}
  & .results header div{text-align:right}
  /* An award over the results takes the logo's place and share of the header, so no number beside or below it is covered or moves. */
  & .results header .honours:not([hidden]){position:static;container-type:normal;order:-1;flex:none;width:min(44%,24em);font-size:inherit;text-align:left}
  & .results header:has(.honours:not([hidden]))>svg{display:none}
  & .results .ribbon{position:relative;top:0;left:0;translate:none;width:auto;max-width:none;gap:.6em;padding:.2em .9em .2em .6em;font-size:1em}
  & .results .ribbon div{min-width:0;text-align:left}
  & .results .ribbon svg{flex:none;width:2.5em;height:2.4em}
  & .results .ribbon b{font-size:1.3em;letter-spacing:.03em}
  & .results .ribbon span{margin-top:.15em;font-size:.9em;letter-spacing:.02em}
  @container (width < 600px){ & .results .ribbon b{font-size:1.2em;letter-spacing:0} }
  @container (width < 360px){ & .results .ribbon svg{display:none} }
  & .results footer{display:flex;flex-direction:row;justify-content:flex-end;gap:.7em;margin-top:1.1em}
  & .results footer button{display:flex;align-items:center;gap:.7em;padding:.75em 1.4em;font:1.2em/1 var(--num);letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
  & .results footer{pointer-events:auto}
  & .results footer button:first-child{box-shadow:inset 0 0 0 1px #ffffff3a}
  & .results footer .go{background:linear-gradient(100deg,#ffcf6b,#ffa62e 70%);color:#17120a;text-shadow:none}
  & .results footer .go kbd{color:inherit;border-color:#17120a66}
  & .results footer kbd{position:static;width:auto;min-width:1.7em;height:1.7em;padding:0 .4em}
  /* The selectors are fields, not calls to action: one line each, without the big buttons' padding. */
  & .results .bz-next .bz-choice button.bz-option{min-height:2.5em;padding:.4em .6em;font-size:1em;letter-spacing:.05em;white-space:nowrap}
  &.coarse .results .bz-next .bz-choice button.bz-option{min-height:32px}
  & .results section>.row{padding-block:.32em}
  & .results footer .go{font-variant-numeric:tabular-nums}
  & .results footer .go span{text-transform:none}
  & .results footer .go:disabled{background:#ffffff0f;color:var(--pale);box-shadow:inset 0 0 0 1px #ffffff2e}
  & .results footer .go:disabled kbd{display:none}
  /* The next match: its blueprint, what it is, who decides, and the time left. */
  & .next-card{flex:1 0 100%;min-width:0;position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.3em .9em;padding:.5em .8em .75em .5em;background:linear-gradient(100deg,#0f3436e0,#0b1a22e0 55%,#0d1a21e0);box-shadow:inset 0 0 0 1px #4fe9da2e}
  & .next-card canvas{display:block;width:9.4em;height:5.3em;border:1px solid #4fe9da55}
  & .next-info{min-width:0}
  & .next-info small{display:block;font:.86em/1 var(--num);letter-spacing:.2em;color:var(--mint)}
  & .next-info strong{display:block;margin:.12em 0 .16em;font:1.75em/1.1 var(--num);letter-spacing:.03em;color:white;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  & .results .next-info p{display:flex;flex-wrap:wrap;align-items:center;gap:.3em .7em;margin:0;font-size:.94em}
  & .next-info b,& .next-side em{padding:.28em .6em;font:normal .96em/1 var(--num);letter-spacing:.06em;white-space:nowrap;color:#d9fffa;background:#4fe9da24;box-shadow:inset 0 0 0 1px #4fe9da5c}
  & .next-side{display:flex;flex-direction:column;align-items:flex-end;gap:.55em}
  & .next-side em{color:var(--pale);background:#ffffff12;box-shadow:inset 0 0 0 1px #ffffff33}
  & .next-side em.mine{color:#ffe2ad;background:#ffb84a26;box-shadow:inset 0 0 0 1px #ffb84a80}
  & .next-side span{font:1.25em/1 var(--num);letter-spacing:.04em;white-space:nowrap;color:white;font-variant-numeric:tabular-nums}
  & .next-time{position:absolute;inset:auto 0 0;height:4px;background:#ffffff1c}
  & .next-time u{display:block;height:100%;background:var(--mint);transform-origin:left;will-change:transform}
  & .next-card.soon .next-time u{background:var(--gold)}
  & .next-card.soon .next-side span{color:var(--gold)}
  & .results h2{font-size:2.7em}
  & .results p{margin-top:.25em;font-size:.98em;color:#d5e0e3}
  & .row{display:grid;grid-template-columns:minmax(0,1fr) 8% 8% 8% 14% 12%;text-align:right;padding:.42em .8em;font-size:1.02em;background:#ffffff09;margin-top:2px;border-left:3px solid}
  & .row.head{background:none;border-color:transparent;color:#aebbbf;font:1.05em/1.2 var(--num);letter-spacing:.1em;text-transform:uppercase}
  & .row.mine{background:#ffb84a24}
  & .row.split{margin-top:.8em}
  & .row span:not(:first-child){color:white}
  & .row span:first-child{text-align:left}
  & .row.mvp{background-image:linear-gradient(90deg,#ffcf6b33,transparent 65%);box-shadow:inset 0 0 0 1px #ffd77870}
  & .row.mvp span:first-child:before{content:"MVP";display:inline-block;margin-right:.55em;padding:.05em .4em .05em 1.85em;font:.82em/1.3 var(--num);letter-spacing:.08em;color:#17120a;text-shadow:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 14'%3E%3Cpath d='M1 13V2l5 4 4-5 4 5 5-4v11Z' fill='%2317120a'/%3E%3C/svg%3E") .35em 50%/1.25em no-repeat,linear-gradient(#ffe29a,#ffb22e)}
  & .tally{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px;margin:0 0 .8em}
  & .tally>div{display:flex;flex-direction:column;align-items:center;gap:.25em;min-width:0;padding:.45em .2em;background:#ffffff0c;border-top:2px solid var(--gold);text-align:center}
  & .tally small{font:.82em/1 var(--num);letter-spacing:.08em;text-transform:uppercase;color:#aebbbf}
  & .tally div b{font:1.75em/1 var(--num);color:white;font-variant-numeric:tabular-nums}
  & .tally i{font-style:normal;font-size:.74em;line-height:1;color:var(--pale)}
  & .tally ul{grid-column:1/-1;display:flex;flex-wrap:wrap;justify-content:center;gap:.35em;margin:.4em 0 0;padding:0;list-style:none}
  & .tally li{display:flex;align-items:center;gap:.4em;padding:.25em .6em;font:.9em/1.1 var(--num);letter-spacing:.06em;white-space:nowrap;color:var(--tone);border:1px solid color-mix(in srgb,var(--tone) 55%,transparent);background:color-mix(in srgb,var(--tone) 12%,transparent)}
  & .tally li svg{width:1.35em;height:1.35em}
  & .tally li span{color:white}
  /* The ranked run keeps the shell's score bar and on-screen controls. */
  &[data-ranked]{
    & .match,& .net{display:none}
    & .tactical,& .readouts{top:calc(var(--edge) + 62px)}
    & .vitals,& .arsenal{bottom:calc(var(--edge) + 6px)}
    & .reserve{display:none}
  }
  &.coarse .arsenal{right:50%;transform:translateX(50%);font-size:11px;justify-items:center}
  &.coarse .vitals{font-size:10px;width:11em}
  &.coarse .reserve,&.coarse .belt kbd{display:none}
  & .corner{position:absolute;right:var(--edge);top:var(--edge);display:flex;gap:8px;pointer-events:auto}
  & .corner button{display:grid;place-items:center;width:42px;height:42px;min-height:0;padding:0;border-radius:50%;background:#0a1014c0;box-shadow:inset 0 0 0 1.5px #ffffff5c}
  & .corner svg{width:20px;height:20px}
  /* In a hosted match the Arcade's own Report and Pause buttons stand in this corner, above everything
     of ours. Chat goes under them, our Pause would only be a second one, and the result moves aside. */
  .stage[data-live=match]:where(:has(#pause)) &.coarse{
    --corner-drop:98px;
    & .corner{top:calc(var(--edge) + 52px)}
    & .corner [data-tool=pause]{display:none}
    @container (width < 600px){ & .talk{top:max(12%,calc(var(--edge) + 104px))} }
  }
  /* The results too, whatever is in the player's hands. */
  .stage[data-live=match]:where(:has(#pause)) &{
    @container (width < 1080px){ & .results header{padding-right:104px} }
    @container (width < 600px){ & .results header{padding:48px .3em .6em} }
  }
  &.coarse .match{pointer-events:auto}
  &.coarse .results{pointer-events:auto}
  &.coarse .coach{bottom:auto;top:27%}
  &.coarse .belt [data-streak]{pointer-events:auto;touch-action:none}
  &.coarse .death p{pointer-events:auto;touch-action:manipulation;padding:.8em 0}
  &.coarse[data-ranked] .vitals,&.coarse[data-ranked] .arsenal{bottom:calc(var(--edge) + 130px)}
  @container (width < 700px) or (height < 520px) {
    & .match,& .feed,& .net{font-size:11px}
    & .match b{width:2.2em}
    & .match p{white-space:normal;max-width:15em}
    & .tag,& .xp,& .marker{font-size:11px}
    & .arsenal,& .vitals{font-size:10px}
    & .results section{font-size:12px;padding:.8em}
    & .row{padding:.3em .5em}
  }
  @container (width < 600px) {
    & .net{font-size:10px;display:grid;grid-template-columns:auto auto;justify-content:end;justify-items:end;align-items:end;gap:4px 8px}
    & .net-chips{order:1;grid-column:1/-1;gap:3px}
    & .net-chips em{font-size:.92em;padding-inline:.3em}
    & .sweep{width:19cqw}
    &.battle .sweep{width:26cqw}
    & .arsenal{font-size:9px}
    & .vitals{width:10em}
    & .reserve{display:none}
    &.coarse .talk{bottom:auto;top:12%;width:58%;font-size:12px}
    &.coarse .talk [role=log]>div:nth-last-child(n+3){display:none}
    &.coarse .talk.open{width:calc(100% - 2*var(--edge));z-index:4}
    &.coarse .talk.open form{min-height:44px}
    &.coarse .talk.open input{font-size:16px}
    & .xp{left:54%;font-size:10px}
    & .results section{font-size:11px}
    & .results header{padding:0 .3em .6em}
    & .next-card{grid-template-columns:auto minmax(0,1fr)}
    & .next-side{grid-column:1/-1;flex-direction:row;align-items:center;justify-content:space-between}
    & .results footer>button{flex:1 1 auto;justify-content:center;padding-inline:.8em}
    &[data-device=gamepad] .results .pad-legend{flex:1 0 100%;justify-content:center;margin:0}
  }
    /* Keep combat information in one strip, outside the right thumb's reach.
     The highest touch button ends 256 units above its bottom safe area. */
  @container (width < 1080px) {
    &.coarse {
      & .vitals,& .arsenal{bottom:var(--pad-top);font-size:9px}
      & .vitals{width:clamp(60px,19cqw,70px);padding:.4em .5em .6em}
      & .arsenal{grid-template-columns:auto auto;align-items:center;gap:5px;right:var(--edge);transform:none}
      & .hp b,& .ammo b{font-size:2.8em}
      & .ammo{min-width:0}
      & .belt{gap:3px}
      & .belt>span{width:clamp(27px,8.8cqw,40px)}
      & .weapons{grid-template-columns:auto auto;padding:.45em;gap:3px}
      & .equipped svg{width:4.6em;height:2.1em}
      & .equipped{max-width:5em}
      & .match-tools .bz-buy{bottom:calc(var(--pad-top) - 48px);left:var(--edge);translate:none;min-height:42px;max-width:125px}
    }
  }
  @container (width < 440px) {
    &.coarse .match{left:47%;width:min(39cqw,174px);font-size:clamp(9px,2.8cqw,11px)}
    &.coarse .match b{width:2em}
    &.coarse .sweep{width:19cqw}
    &.coarse .match .race{max-width:100%}
  }
  @container (orientation:portrait) and (height < 744px) {
    &.coarse {
      & .vitals,& .arsenal{top:var(--info-top);bottom:auto}
      & .match-tools .bz-buy{bottom:auto;top:calc(var(--info-top) + 50px);padding:.4em .6em}
      & .coach{top:39%}
    }
  }
  @container (orientation:landscape) and (width < 1080px) {
    &.coarse {
      & .vitals,& .arsenal{bottom:var(--edge)}
      & .arsenal{left:calc(var(--edge) + 76px);right:auto}
      & .belt>span{width:29px}
      & .match-tools .bz-buy{bottom:calc(var(--edge) + 49px)}
    }
  }
  @container (orientation:landscape) and (width < 740px) {
    &.coarse {
      & .sweep{width:min(14cqw,29cqh)}
      & .arsenal{grid-template-columns:auto;justify-items:start;left:calc(var(--edge) + 112px)}
      & .belt{margin-left:10px}
      & .match-tools .bz-buy{font-size:11px;padding:.4em .55em;max-width:108px;white-space:normal}
    }
  }
  /* Leave whole rows on a phone. The other three stay in the same five-node pool. */
  @container (width < 1080px) {
    &.coarse .frag:not([data-row="0"],[data-row="1"]){display:none}
    &.coarse .tactical{gap:8px}
    &.coarse .squad{width:clamp(118px,38cqw,158px);font-size:11px;gap:3px}
    &.coarse .mate{padding:3px 5px;gap:2px 5px;border-left-width:2px}
    &.coarse .mate i{height:4px}
    &.coarse .mate em{font-size:10px}
    &.coarse .readouts{gap:4px}
    &.coarse .ring-strip{font-size:11px;gap:.36em;padding:.5em .7em}
    &.coarse .frag{font-size:11px;padding:.26em .65em;gap:.38em}
    &.coarse .frag>span{width:2.6em}
  }
  @container (orientation:landscape) and (width < 1080px) {
    &.coarse .readouts{right:calc(var(--edge) + 116px);width:27cqw;top:var(--edge)}
    &.coarse .net{gap:.5em}
    &.coarse.battle .sweep{width:min(28cqh,122px)}
    /* The gas warning sits centred in the gap between the radar and the ring, and the radio line beside the roster, off the crosshair. */
    &.coarse .storm{top:var(--edge);left:calc(var(--edge) + min(28cqh,122px) + 8px);right:calc(27cqw + var(--edge) + 124px);translate:none;width:fit-content;margin-inline:auto;font-size:13px}
    &.coarse.battle .radio{left:calc(var(--edge) + 168px);bottom:auto;translate:none;top:118px;max-width:27cqw;font-size:12px}
    &.coarse .talk:not(.open){bottom:calc(var(--edge) + 48px);width:42cqw}
    &.coarse.battle .talk:not(.open) [role=log]>div:not(:last-child){display:none}
    &.coarse.battle .talk:not(.open) [role=log]>div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    &.coarse .talk.open{bottom:calc(var(--edge) + 48px);width:calc(100% - var(--edge) - 292px)}
    &.coarse .talk.open [role=log]{display:none}
  }
  @container (orientation:landscape) and (width < 740px) {
    &.coarse .match{left:46%}
    &.coarse .readouts{width:20cqw}
    &.coarse.battle .readouts{width:41cqw}
    &.coarse.battle .readouts :is(.net,.feed){margin-right:77px}
    &.coarse.battle .medals{top:var(--edge);left:calc(var(--edge) + 99px);translate:none;font-size:10px}
    &.coarse .storm{right:calc(41cqw + var(--edge) + 120px);font-size:11px;letter-spacing:.03em;padding:.38em .8em}
    &.coarse .storm :is(b,em){display:block}
    &.coarse .storm span{display:none}
    &.coarse.battle:has(.storm:not([hidden])) .medals{top:calc(var(--edge) + 48px)}
    &.coarse.battle .sweep.scan{margin-bottom:0}
    &.coarse.battle .sweep b{left:calc(100% + 10px);top:calc(100% - 16px);transform:none;font-size:13px}
    /* Two short lines in the space between the roster and the thumb buttons. */
    &.coarse.battle :is(.radio,.line-banner){left:calc(var(--edge) + 166px);translate:none;top:112px;max-width:27cqw;font-size:11px}
    &.coarse.battle .radio b,&.coarse.battle .line-banner em{display:none}
    &.coarse.battle:has(.line-banner:not([hidden])) .radio{top:158px}
    &.coarse .frag[data-row="1"]{display:none}
    /* The ability button rises into the hosted corner on the shortest phones. */
    .stage[data-live=match]:where(:has(#pause)) &.coarse .corner{right:calc(var(--edge) + 139px)}
    &.coarse .talk:not(.open){bottom:calc(var(--edge) + 84px);width:52cqw}
    &.coarse.battle .talk:not(.open){left:calc(var(--edge) + 166px);width:26cqw}
    &.coarse.battle:has(.talk.open) .squad{visibility:hidden}
    &.coarse .talk.open{bottom:calc(var(--edge) + 84px)}
  }
  @container (orientation:portrait) and (width < 600px) {
    & .readouts{width:51cqw}
    &.coarse:not(.battle):has(.talk.open) :is(.feed,.net){visibility:hidden}
    &.coarse.battle .sweep{width:min(28cqw,118px)}
    /* Two short lines between the radar and the hosted buttons. */
    &.coarse .storm{top:var(--edge);left:calc(var(--edge) + min(28cqw,118px) + 6px);right:calc(var(--edge) + 100px);translate:none;width:fit-content;margin-inline:auto;gap:.5em;padding:.38em .8em .38em .6em;font-size:11px;letter-spacing:.03em}
    &.coarse .storm :is(b,em){display:block}
    &.coarse .storm span{display:none}
    &.coarse.battle:has(.squad:not([hidden])) :is(.multi,.medals,.line-banner){top:calc(var(--edge) + 254px)}
    &.coarse.battle .radio{top:calc(var(--edge) + 306px)}
    &.coarse.battle .talk:not(.open),&.coarse.battle .talk.open{top:calc(var(--edge) + 254px);bottom:auto}
    &.coarse.battle .talk:not(.open) [role=log]>div{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
  }
  @container (orientation:portrait) and (height < 744px) {
    /* Health and ammo occupy the gap between the compass and the roster. */
    &.coarse.battle .sweep{width:72px}
    /* One slim line between the ring and the ammunition. */
    &.coarse .storm{top:calc(var(--edge) + 75px);left:calc(var(--edge) + 76px);right:54px;padding:.42em .7em}
    &.coarse .storm svg{display:none}
    &.coarse .storm :is(b,em,span){display:inline}
    &.coarse.battle .sweep.scan{margin-bottom:0}
    &.coarse .vitals,&.coarse .arsenal{top:calc(var(--edge) + 100px)}
    &.coarse.battle .squad{position:absolute;top:151px;left:0}
    /* Fit two lines below the damage arcs and above the grenade control. */
    &.coarse.battle .radio{left:var(--edge);top:calc(50% + 15cqmin + 15px);translate:none;max-width:52cqw;padding:2px .7em;font-size:11px;line-height:1.05}
    &.coarse .readouts{top:calc(var(--edge) + 151px);width:48cqw}
    .stage[data-live=match] &.coarse:not(.battle) .talk:not(.open){top:calc(var(--edge) + 151px);width:41cqw}
    &.coarse.battle .ring-strip{position:absolute;top:-151px;right:54px;width:calc(100cqw - 164px);max-width:none}
    &.coarse.battle .talk:not(.open){top:calc(var(--edge) + 267px);width:40cqw}
    &.coarse.battle .talk:not(.open) [role=log]>div:not(:last-child){display:none}
    &.coarse .frag[data-row="1"]{display:none}
    &.coarse.battle:has(.talk.open) :is(.squad,.feed,.net){visibility:hidden}
    &.coarse.battle:has(.squad:not([hidden])) .medals{left:auto;right:var(--edge);top:calc(var(--edge) + 174px);translate:none}
    &.coarse .talk.open,.stage[data-live=match] &.coarse .talk.open{top:calc(var(--edge) + 147px)}
    &.coarse .talk.open [role=log]>div{-webkit-line-clamp:1}
  }
  /* A window of ordinary height: the card, the choices and both teams on one screen. */
  @container (height < 820px) {
    & .results section{padding-block:.9em}
    & .results header{padding-bottom:.6em}
    & .results h2{font-size:2.1em}
    & .results section>.row{padding-block:.2em}
    & .results footer{margin-top:.6em;padding:.5em}
    & .results footer>button{padding-block:.55em;min-height:2.4em}
    & .next-card canvas{width:7.6em;height:4.3em}
  }
  @container (width < 600px) and (height < 700px) {
    & .next-card{gap:.2em .7em;padding-block:.4em .7em}
    & .next-card canvas{width:7em;height:4.4em}
    & .next-info strong{font-size:1.45em}
  }
  @container (height < 520px) {
    & .results section{margin-top:5cqh}
    & .results h2{font-size:1.6em}
    & .results footer{margin:0}
    & .results footer button{font-size:1.1em;padding:.5em 1em;min-height:2.6em}
    & .results header{padding-bottom:.3em}
    & .next-card{padding:.3em .6em .5em .3em}
    & .next-card canvas{width:6em;height:3.5em}
    & .next-info strong{font-size:1.35em}
    & .results header svg{width:150px}
    & .row{padding:.16em .5em;margin-top:1px}
    & .tally{margin-bottom:.4em}
    & .tally>div{padding:.2em;gap:.1em}
    & .tally div b{font-size:1.25em}
    & .tally i{display:none}
    &.coarse .arsenal{font-size:9px}
  }
  @media (prefers-reduced-motion:reduce){& *{animation:none!important}}
}
/* Physical buttons retain their shape across the layout guide and live HUD. */
.bz kbd[data-glyph]{
  position:relative;display:inline-grid;place-items:center;vertical-align:middle;width:auto;min-width:1.65em;height:1.65em;padding:0 .36em;
  font:700 clamp(11px,.79em,15px)/1 Arial,sans-serif;letter-spacing:0;text-transform:none;color:#edf6fa;
  background:linear-gradient(#25333dea,#0c151df2);border:1px solid #d6eeff80;border-radius:.5em;
  box-shadow:inset 0 1px #fff2,0 1px 2px #0005;text-shadow:0 1px 1px #0009
}
.bz kbd[data-glyph=key]{border-radius:3px;border-bottom-width:2px}
.bz kbd[data-glyph][data-face]{border-radius:50%;width:1.65em;padding:0;color:var(--face,#ecf3ff);border-color:currentColor}
.bz kbd[data-face="0"]{--face:#9ded95}
.bz kbd[data-face="1"]{--face:#ff978b}
.bz kbd[data-face="2"]{--face:#8fceff}
.bz kbd[data-face="3"]{--face:#ffdb7f}
.bz kbd[data-glyph=ps][data-face="0"]{--face:#9dd5ff}
.bz kbd[data-glyph=ps][data-face="2"]{--face:#ffabd6}
.bz kbd[data-glyph=ps][data-face="3"]{--face:#70efd5}
.bz kbd[data-glyph=ps][data-face]{font-family:"DejaVu Sans",Arial,sans-serif;font-size:1em}
.bz[data-device=gamepad] :focus{outline:2px solid var(--gold);outline-offset:-2px}
.bz.lobby{
  & .pad-legend{display:none}
  &[data-device=gamepad] .pad-legend{display:flex;flex-wrap:wrap;align-self:center;max-width:100%;flex:none;gap:.55em 1.5em;align-items:center;justify-content:center;padding:.55em 1.3em;margin-top:.6em;
    background:linear-gradient(90deg,transparent,#071119dc 7% 93%,transparent);font:600 13px/1 Arial,sans-serif;letter-spacing:.03em;color:#dbe8ee}
  & .pad-legend span{display:flex;align-items:center;gap:.48em;white-space:nowrap}
  & .pad-legend kbd{font-size:12px}
  & .tabs kbd.tab-key{display:none}
  /* A controller in hand: its own buttons, not the keyboard's. */
  &[data-device=gamepad] .shortcuts .kb{display:none}
  & .shortcuts kbd[data-glyph]{min-width:1.65em;min-height:0;height:1.65em;padding:0 .36em}
  & .shortcuts kbd[data-glyph][data-face]{padding:0}
  @container lobby (width >= 1050px){
    &[data-device=gamepad] .tabs kbd.tab-key{display:inline-grid;align-self:center;flex:none;margin:0 5px}
  }
  /* Where the operator is put away there is nothing to turn. */
  @container lobby ((width < 710px) and (height < 665px)) or ((width >= 480px) and (height < 495px)){
    &[data-screen=home] .pad-legend .rotate{display:none}
  }
  &[data-device=gamepad] .framing>span{display:none}
  @container (width >= 710px){
    &[data-device=gamepad] .champion .framing{bottom:clamp(56px,6.7cqh,90px);padding-inline:5px}
  }
  & .controls-panel:is([data-control=gamepad],[data-control=kbm]){width:min(100%,1030px)}
  & .controls-panel .control-types{top:42px;background:#101c24fa}
  & .control-types button[aria-pressed=true]{color:var(--gold);background:linear-gradient(#ffb84a20,transparent);box-shadow:inset 0 -2px var(--gold)}
  & .control-body,& .key-groups{display:grid;grid-template-columns:minmax(0,1fr);gap:1.25em;margin-block:.45em}
  & .control-rows,& .key-groups section{margin:0;min-width:0;display:grid;align-content:start;gap:.35em}
  & .controls-panel :is(.cycle,.setting){min-height:2.85em;padding:.5em .85em}
  & .controls-panel :is(.cycle strong,output){color:var(--mint)}
  & .control-rows input{min-width:0;flex:none;width:39%}
  & .control-rows output{flex:none}
  & .pad-guide{align-self:start;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:#07151bbf;border:1px solid #70dac433;padding:1.1em;gap:.4em 1em}
  & .pad-guide h3,& .key-groups h3{color:var(--mint);font:1.32em/1.2 var(--num);letter-spacing:.09em;margin:.35em 0}
  & .pad-guide h3{grid-column:1/-1}
  & .pad-guide div{display:flex;align-items:center;gap:.65em;border-top:1px solid var(--line);min-height:3.5em;font-size:.9em;color:#d8e3eb}
  & .pad-guide kbd{flex:none;font-size:13px}
  & .controls-panel :is(button,input){scroll-margin-top:108px}
  @container (width >= 810px){
    & [data-control=gamepad] .control-body{grid-template-columns:1.28fr 1fr}
    & [data-control=kbm] .control-rows,& .key-groups{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1.25em}
    & .key-groups{display:block;columns:2}
    & .key-groups section{break-inside:avoid;margin-bottom:1em}
  }
  @container (width < 610px){
    &[data-device=gamepad] .pad-legend{gap:.45em 1em;font-size:11px;padding:.35em .65em}
    & .controls-panel .control-types button{padding-inline:.27em;font-size:clamp(12px,3.65cqw,15px)}
    & .controls-panel :is(.cycle,.setting){font-size:13px;min-height:40px;padding:.4em .6em}
    & .control-rows input{width:31%}
    & .pad-guide{padding:.65em}
  }
  @container (height < 480px){
    &[data-device=gamepad] .pad-legend{margin:2px 0 0;padding-block:3px}
    & .controls-panel .tabs{position:static}
    & .controls-panel :is(button,input){scroll-margin-top:4px}
  }
}
.bz.hud{
  & .belt>span{height:4.95em;grid-template-rows:1fr 1.85em;padding-bottom:.12em}
  & .belt .throw{width:5.05em}
  & .belt .skill{width:4.8em;color:var(--mint)}
  & .belt .pin-hint{color:var(--mint)}
  & .belt :is(.pin-hint,.skill) svg{margin-right:0}
  & .belt .throw u,& .match-tools .bz-buy{display:flex;align-items:center;gap:.35em;text-decoration:none}
  & .belt kbd[data-glyph]{justify-self:center;font-size:max(10px,.76em)}
  & .belt [data-key=ping],& .belt [data-key^=streak]{font-family:"DejaVu Sans",Arial,sans-serif}
  &:has(.board:not([hidden]),.supply-use:not([hidden]),.supply-field:not([hidden])) .prompt{top:53%}
  & .belt .throw [data-key=utility]{color:var(--pale);border-color:#ffffff50}
  & .belt .spent{opacity:.68}
  & .results .go kbd[data-glyph]{color:var(--face,#fff);border-color:currentColor}
  & .results .bz-option:focus{outline-color:var(--gold)}
  &.coarse .belt :is(.skill,.pin-hint),&[data-ranked] .belt :is(.skill,.pin-hint){display:none}
  &.coarse .belt .throw{width:3.7em}
  &.coarse .belt>span{height:3.8em;grid-template-rows:1fr}
  @container (width < 600px){
    &:not(.coarse):not([data-ranked]) .reserve{display:flex}
    & .reserve svg{display:none}
    & .weapons{gap:.2em .55em}
    & .belt{gap:3px}
    & .belt .throw{width:5.8em}
    & .belt .skill{width:5.5em}
    & .belt>span{height:5.6em;grid-template-rows:1fr 2.2em}
    & .belt kbd[data-glyph]{font-size:10px}
    &:not(.coarse) .vitals{bottom:calc(var(--edge) + 5px)}
    &:not(.coarse) .match-tools .bz-buy{bottom:18%}
  }
}
@keyframes bz-said{0%,84%{opacity:1}to{opacity:0}}
@keyframes bz-line{to{opacity:.3}}
@keyframes bz-beat{50%{scale:1.09}}
@keyframes bz-burst-a{0%{scale:.55;filter:brightness(2.6)}45%{scale:1.2}to{scale:1}}
@keyframes bz-burst-b{0%{scale:.55;filter:brightness(2.6)}45%{scale:1.2}to{scale:1}}
@keyframes bz-shatter-a{0%{scale:.35;opacity:1}55%{opacity:.85}to{scale:1.55;opacity:0}}
@keyframes bz-shatter-b{0%{scale:.35;opacity:1}55%{opacity:.85}to{scale:1.55;opacity:0}}
@keyframes bz-nade{50%{filter:brightness(1.6)}}
@keyframes bz-mend{from{background-position:-60% 0}to{background-position:160% 0}}
@keyframes bz-alert{50%{opacity:.45}}
@keyframes bz-ready{50%{filter:brightness(1.45)}}
@keyframes bz-load{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
`;
