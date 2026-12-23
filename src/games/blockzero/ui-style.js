// One shared sheet, including when the HUD and menu are mounted independently.
export function mount(root, name) {
  const doc=root.ownerDocument;
  if(!doc.querySelector("style[data-blockzero]")) {
    const sheet=doc.createElement("style"); sheet.dataset.blockzero=""; sheet.textContent=css; doc.head.append(sheet);
  }
  const el=doc.createElement("div"); el.className="bz "+name; el.hidden=true; root.append(el); return el;
}

const css = `
.bz {
  --mint:#54f6dc;--red:#ff796a;--gold:#ffca69;--pale:#c3d0d2;--glass:#10181cfa;--line:#ffffff24;
  --num:"Arial Narrow","Liberation Sans Narrow",Arial,sans-serif;
  position:absolute;inset:0;overflow:hidden;isolation:isolate;color:#faffff;box-sizing:border-box;
  font:600 15px/1.25 Arial,sans-serif;font-variant-numeric:tabular-nums;font-synthesis:weight;container-type:size;
  & *,& *:before,& *:after{box-sizing:border-box}
  &[hidden],& [hidden]{display:none!important}
  & svg{width:1.35em;height:1.35em;vertical-align:middle;flex:none}
  & h1,& h2,& h3,& p{margin:0;color:inherit}
  & h2{font:1000 2.2em/.98 var(--num);letter-spacing:-.045em;text-transform:uppercase;overflow-wrap:anywhere}
  & h3{font-size:1.05em;letter-spacing:.04em;text-transform:uppercase}
  & small{display:block;font:500 .88em/1.35 Arial,sans-serif;color:var(--pale)}
  & kbd{display:inline-grid;place-items:center;font:bold .86em/1 Arial,sans-serif;width:3.2em;height:1.65em;border:1px solid #ffffff70;border-radius:3px;color:#fff;white-space:nowrap}
}
.bz.lobby {
  z-index:10;display:flex;flex-direction:column;touch-action:pan-y;--pad:clamp(14px,3.6vmin,48px);
  padding:max(var(--pad),env(safe-area-inset-top)) max(var(--pad),env(safe-area-inset-right)) max(var(--pad),env(safe-area-inset-bottom)) max(var(--pad),env(safe-area-inset-left));
  background:linear-gradient(105deg,#091417e8,#09141766 58%,#091417a6);
  &:before{content:"";position:absolute;inset:0;z-index:-1;background:repeating-linear-gradient(45deg,#ffffff0b 0 2px,transparent 2px 7px),repeating-linear-gradient(-45deg,#ffffff0b 0 2px,transparent 2px 7px);mask-image:linear-gradient(100deg,black,transparent 45%)}
  &[data-screen=loadout],&[data-screen=respawn]{background:transparent}
  &[data-screen=loadout]:before,&[data-screen=respawn]:before{display:none}
  & button,& input{color:inherit;font:inherit;border:0;margin:0;min-width:0;touch-action:manipulation}
  & button{display:flex;align-items:center;justify-content:center;gap:.6em;min-height:3em;cursor:pointer;background:#ffffff0c;padding:.55em .85em;border-radius:3px;line-height:1.12;text-align:left;transition:background .12s}
  & button:disabled{cursor:default}
  & button:enabled:hover{background:#ffffff22}
  & button:active{transform:translateY(1px)}
  & :focus-visible{outline:3px solid var(--gold);outline-offset:-3px}
  &.still button{transition:none;transform:none}
  & nav,& .tabs{display:flex;align-items:stretch;gap:2px;background:#0d171bf5}
  & nav{align-self:center;width:min(100%,1480px);flex:none;border-bottom:1px solid var(--line)}
  & nav button{min-height:3.6em;padding-inline:clamp(.7em,2.2vw,3em);text-transform:uppercase;letter-spacing:.08em;font-size:.9em;background:transparent}
  & .tabs button{flex:1;font-size:.92em;padding:.5em}
  & button[aria-pressed=true]:not(.setting){box-shadow:inset 0 -3px var(--mint);color:var(--mint);background:#54f6dc14}
  & .rank,& .crest{display:flex;align-items:center;gap:.55em;color:var(--gold)}
  & .rank{margin-left:auto;padding:0 1.15em;font:900 1.35em var(--num)}
  & .rank svg{width:1.8em;height:1.8em}
  & main{flex:1;display:flex;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:1.2em 0 0;touch-action:pan-y}
  & section{margin:auto}
  & .panel{background:var(--glass);border:1px solid var(--line);padding:clamp(15px,2.8vmin,32px);display:flex;flex-direction:column;gap:.75em;box-shadow:0 12px 40px #0003;max-width:100%}
  & .home{width:min(100%,1340px);display:flex;justify-content:space-between;align-items:center;gap:1em}
  & .brand{display:block;width:max-content;white-space:nowrap;letter-spacing:0;font-size:inherit;line-height:1.1;position:relative;isolation:isolate}
  & .brand:before{content:"";position:absolute;inset:-4%;background:#071014dd;box-shadow:0 0 5vmin 4vmin #071014dd;z-index:-1}
  & h1{font:1000 min(12cqw,20cqh)/.8 var(--num);letter-spacing:-.012em;transform:skewX(-6deg);margin:.17em .06em;color:#fff9ea;-webkit-text-stroke:.025em}
  & h1 b{color:var(--red);font-weight:inherit;letter-spacing:.055em}
  & .stitch{height:12px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='12'%3E%3Cpath fill='%23ff796a' fill-rule='evenodd' d='M0 5h4V3h2V1h2V0h4v1h2v2h2v2h8V3h2V1h2V0h4v1h2v2h2v2h4v2h-4v2h-2v2h-2v1h-4v-1h-2V9h-2V7h-8v2h-2v2h-2v1H8v-1H6V9H4V7H0zM6 5v2h2v2h4V7h2V5h-2V3H8v2zm20 0v2h2v2h4V7h2V5h-2V3h-4v2z'/%3E%3C/svg%3E") repeat-x}
  & .sign{display:flex;align-items:center;gap:.55em;font-weight:700;font-size:1.08em;background:#091417db;width:max-content;padding:.5em .8em}
  & .sign svg{width:2em;height:1em}
  & .setup{width:clamp(360px,34cqw,475px);border-top:3px solid var(--red)}
  & .cycle,& .setting,& .room{display:flex;align-items:center;justify-content:space-between;gap:.5em}
  & .cycle span,& .setting span{color:var(--pale);font-size:.92em}
  & .cycle strong{margin-left:auto}
  & .cycle i{font:700 1.5em/1 Arial;color:var(--mint);white-space:nowrap}
  & .cycle:disabled i{visibility:hidden}
  & .mapArt{height:clamp(92px,16cqh,164px);position:relative;overflow:hidden}
  & .mapArt>svg,& .mapArt img{width:100%;height:100%;object-fit:cover}
  & .mapArt .cycle{position:absolute;inset:auto 0 0;width:100%;background:#081013e6!important;border-radius:0}
  & .mapArt strong{font-size:1.18em}
  & .setup small,& .kit>small{margin-top:-.55em;padding-left:.8em}
  & .cta{background:var(--red);color:#16191a;font:1000 1.8em/1 var(--num);letter-spacing:.03em;justify-content:space-between;text-transform:uppercase;min-height:2.3em;padding:.45em .75em}
  & .cta:enabled:hover{background:#ff9984}
  & .cta:focus-visible{outline-color:white;outline-offset:2px}
  & .cta:disabled{background:#829193}
  & .code>div{display:grid;grid-template-columns:repeat(6,1fr);gap:3px}
  & .code output{width:100%;text-align:center;color:var(--mint);overflow-wrap:anywhere}
  & .code button{min-width:2.9em;padding:.4em}
  & .ranked{color:var(--gold);border:1px solid #ffca6955}
  & .room input{width:45%;flex:1;background:#060b0d;padding:.8em;user-select:text}
  & .room input::placeholder{color:var(--pale)}
  & .room button{font-size:.9em}
  & [role=status]:not(:empty){position:absolute;bottom:5px;left:50%;transform:translateX(-50%);padding:.65em 1.2em;background:#071216;color:var(--mint);text-align:center;pointer-events:none}
  & .smith{display:grid;grid-template-columns:clamp(340px,32%,460px) 1fr;gap:2em;width:min(100%,1480px);height:100%}
  & .kit{overflow:auto;scrollbar-width:thin;align-self:center;max-height:100%}
  & .display{display:flex;flex-direction:column;min-height:0}
  & .model{flex:1;box-shadow:0 0 0 200vmax #07131782;position:relative;z-index:-1}
  &[data-screen=loadout] main,&[data-screen=respawn] main{overflow:visible}
  & .specs{display:grid;grid-template-columns:repeat(3,1fr);gap:1em 2em;font-size:.93em}
  & .specs h2{grid-column:1/-1}
  & .specs svg{width:2.8em;height:1em;margin-right:.5em;color:var(--mint)}
  & .specs b{float:right}
  & .track{display:flex;height:5px;background:#ffffff24;margin-top:.45em}
  & .track i{background:#e0e9ea}
  & .track .gain{background:var(--mint)}
  & .track .loss{background:var(--red)}
  & .preferences,& .career{width:min(100%,660px);gap:.55em}
  & .setting{padding:.65em 1em;min-height:3em;background:#ffffff0c}
  & .setting[aria-pressed=true] strong{color:var(--mint)}
  & .setting input{margin-left:auto;width:42%;accent-color:var(--mint);height:1.7em;touch-action:none}
  & output{width:3.5em;text-align:right}
  & .setting kbd{width:auto;min-width:4em;padding:.3em .6em}
  & .crest{gap:1em}
  & .crest svg{width:5em;height:5em}
  & .crest h2{color:white}
  & .numbers,& .finishes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6em;margin:.65em 0}
  & .numbers div,& .finishes>div{background:#ffffff0a;padding:.75em;color:var(--pale)}
  & .numbers strong{display:block;font:900 2em var(--num);color:white}
  & .finishes .swatch{display:block;height:.65em;margin-bottom:.55em}
  & .kit .finishes{grid-template-columns:repeat(2,minmax(0,1fr));font-size:14px}
  & .finish{display:block;text-align:left;padding:.8em;line-height:1.3}
  & .finish span{display:block;font-size:.92em;margin:.45em 0;color:var(--gold)}
  & .finish[aria-disabled=true]{cursor:default;background:#ffffff08;color:var(--pale)}
  & .finish[aria-disabled=true] .swatch{opacity:.55}
  & .finishes .swatch{height:1.5em;border:1px solid #ffffff40}
  & .finishes .track{margin:.5em 0}
  & .kit>*{flex-shrink:0}
  & .kit .gun{justify-content:flex-start;gap:1em;padding:.8em}
  & .gun svg{width:5em;height:2em}
  & .gun small{margin-top:.25em}
  & .specs .damage{grid-column:1/-1;display:flex;justify-content:space-between;padding:.55em 0;border-block:1px solid var(--line);color:var(--pale)}
  & .damage strong{color:var(--gold)}
  & .career h3{margin-top:.8em}
  & .pause{width:min(100%,355px)}
  & .pause .loss{color:var(--red)}
  @container (height < 655px) {
    & main{padding-top:.6em}
    & .panel{padding:12px;gap:.5em;font-size:14px}
    & .setup button:not(.cta),& .kit button,& nav button{min-height:2.6em}
    & .mapArt{height:75px}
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
    & .brand{position:sticky;top:1em}
    & .setup{display:grid;width:56%;grid-template-columns:1fr 1fr}
    & .setup .tabs,& .setup .cycle,& .room,& .setup small{grid-column:1/-1}
    & .mapArt{grid-column:1/-1;height:65px}
    & .setup .cta{font-size:1.4em}
    & .setup small{margin:0}
    & .mapArt .cycle{inset:0 0 0 auto;width:55%;flex-wrap:wrap;align-content:center}
    & .mapArt .cycle span{display:none}
    & .mapArt>svg,& .mapArt img{width:52%}
    & .mapArt .cycle strong{margin:auto}
    & .specs{font-size:11px;padding:8px;gap:.5em}
  }
  @container (width < 710px) {
    & nav button{font-size:12px;letter-spacing:0;flex:1;padding:.45em;flex-direction:column;gap:.25em}
    & .rank{display:none}
    & .home{flex-direction:column;gap:1.2em}
    & .brand{text-align:center}
    & h1{font-size:12cqw;margin:.3em 0}
    & h1 br{display:none}
    & h1 b{margin-left:.14em}
    & .sign{font-size:.95em;margin:auto}
    & .setup{width:min(100%,450px)}
    & .panel{font-size:14px;padding:13px}
    & .smith{display:flex;flex-direction:column-reverse;gap:.7em}
    & .display{height:43%;flex:none}
    & .specs{font-size:11px;gap:.65em;padding:9px}
    & .specs h2{font-size:1.55em}
    & .kit{width:100%;flex:1;gap:.6em}
    & .smith:has([data-do="cycle:look"]) .display{height:60%}
    & .smith:has([data-do="cycle:look"]) .kit{flex:0 1 auto}
    & .smith:has([data-do="cycle:look"]){justify-content:center}
    & .kit .gun{font-size:13px;padding:.55em}
    & .kit h2{display:none}
    & .tabs button{font-size:12px}
    & .numbers,& .finishes{gap:.35em;font-size:.9em}
    & .setting{padding:.55em;font-size:13px}
    & .setting input{width:36%}
  }
}
.bz.hud {
  pointer-events:none;z-index:2;--edge:clamp(12px,2.7vmin,38px);--dark:#091318e6;
  font-size:clamp(13px,1.6vmin,19px);text-shadow:0 1px 3px #000;
  & .earned{position:absolute;z-index:2;top:12%;left:50%;transform:translateX(-50%);width:max-content;max-width:92%;padding:.8em 1.4em;background:#172126;color:var(--gold);border-block:2px solid;text-align:center}
  & .amount{position:absolute;left:18px;bottom:12px;font:700 14px Arial;text-shadow:0 1px 3px black,0 0 3px black}
  & .live,& .scope,& .wound,& .results{position:absolute;inset:0}
  & .wound{background:radial-gradient(ellipse closest-side,transparent 56%,#a60f1244 90%,#9f1515ac 145%);box-shadow:inset 0 0 6vmin #b90909}
  & .scope{background:radial-gradient(circle closest-side,transparent 78%,#1213138a 88%,#060808 89%)}
  & .scope i{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:89cqmin;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#f64838 0 2px,transparent 3px),linear-gradient(#101212,#101212) center/100% 1px no-repeat,linear-gradient(#101212,#101212) center/1px 100% no-repeat}
  & .scope i:after{content:"";position:absolute;inset:53% 49% 10%;background:repeating-linear-gradient(#111 0 2px,transparent 2px 3cqmin)}
  & .sweep,& .match,& .feed,& .net,& .vitals,& .arsenal,& .center,& .prompt,& .xp,& .medal,& .death,& .tag,& .marker{position:absolute}
  & .sweep{left:var(--edge);top:var(--edge);width:clamp(90px,19cqmin,245px);aspect-ratio:1;border:1px solid #ffffff80;border-radius:50%;background:#091518d9;box-shadow:0 3px 10px #0004}
  & .sweep canvas{display:block;width:100%;height:100%;border-radius:50%}
  & .sweep b{position:absolute;top:100%;left:50%;transform:translateX(-50%);color:var(--gold);white-space:nowrap}
  & .match,& .prompt,& .medal{left:50%;transform:translateX(-50%);text-align:center}
  & .match{top:var(--edge);white-space:nowrap}
  & .match>div{display:flex;background:var(--dark);align-items:center;clip-path:polygon(0 0,100% 0,95% 100%,5% 100%)}
  & .match b,& .match strong{font:900 2.05em/1.3 var(--num);width:2.65em;color:var(--mint);border-top:3px solid}
  & .match b:last-child{color:var(--red)}
  & .match strong{font-size:1.55em;width:3.2em;border:none}
  & .match small,& .match p,& .prompt>*,& .marker,& .tag b,& .net,& .frag,& .award,& .medal b{background:var(--dark);padding:.28em .65em;font-size:.91em;line-height:1.25}
  & .match small{font-weight:800;letter-spacing:.12em;color:white;width:max-content;margin:auto}
  & .match p{margin-top:3px}
  & .net{right:var(--edge);top:var(--edge);white-space:pre}
  & .feed{right:var(--edge);top:calc(var(--edge) + 2em);width:32%}
  & .frag,& .award{position:absolute;display:flex;align-items:center;gap:.55em;max-width:100%;right:0}
  & .frag b,& .tag b,& .row span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  & .frag>span{flex:none;width:3.1em;text-align:center}
  & .frag svg{width:100%;height:1.1em}
  & .vitals,& .arsenal{bottom:var(--edge)}
  & .vitals{left:var(--edge);width:12em;padding:.45em 1em .85em;background:linear-gradient(90deg,var(--dark),#091318b8);border-left:3px solid var(--mint)}
  & .vitals>div:first-child{position:absolute;left:0;bottom:105%;color:var(--gold)}
  & .vitals strong,& .vitals b,& .ammo b{font:1000 2.9em/1.05 var(--num);letter-spacing:-.05em}
  & .meter{height:5px;background:#ffffff45;margin-top:.3em}
  & .meter i,& .tag i{display:block;height:100%;background:currentColor;transform-origin:left}
  & .arsenal{right:var(--edge)}
  & .belt,& .weapons,& .belt>span,& .reserve{display:flex;gap:.4em;align-items:center;justify-content:flex-end}
  & .belt{gap:2px;font-size:.88em;margin-bottom:4px}
  & .belt>span{padding:.45em .65em;background:var(--dark)}
  & .belt b{min-width:1em}
  & .weapons{background:linear-gradient(90deg,#0913188c,var(--dark));gap:1em;padding:.6em 1em;border-right:3px solid white}
  & .reserve{opacity:.86}
  & .equipped{text-align:center;font-size:.9em}
  & .weapons svg{width:8em;height:2.7em}
  & .reserve svg{width:5em;height:2em}
  & .ammo{min-width:6.8em}
  & .marker,& .tag{top:0;left:0}
  & .tag b{display:block;max-width:12em}
  & .tag i{margin:auto;width:16px;height:9px;clip-path:polygon(0 0,50% 40%,100% 0,100% 55%,50% 100%,0 55%)}
  & .center{left:50%;top:50%}
  & .aim,& .hit,& .safe,& .arc{position:absolute;filter:drop-shadow(0 1px 1px #000)}
  & .aim i,& .hit i{position:absolute;left:-1px;top:0;width:2px;height:8px;background:currentColor;transform-origin:50% 0}
  & .hit i{transform:rotate(45deg) translateY(6px)}
  & .hit i:nth-child(2){transform:rotate(135deg) translateY(6px)}
  & .hit i:nth-child(3){transform:rotate(225deg) translateY(6px)}
  & .hit i:nth-child(4){transform:rotate(315deg) translateY(6px)}
  & .safe{transform:translate(-50%,-50%);color:var(--mint);border:2px solid;border-radius:50%;padding:2px}
  & .arc{width:27cqmin;height:27cqmin;border-radius:50%;border:5px solid transparent;border-top-color:var(--red);clip-path:polygon(50% 50%,22% 0,78% 0)}
  & .prompt{top:62%;white-space:nowrap}
  & .prompt>*{width:max-content;margin:.35em auto}
  & .xp{left:56%;top:44%;color:var(--gold);white-space:nowrap}
  & .award{left:0;right:auto;max-width:none;width:max-content}
  & .medal{top:19%;color:var(--gold);text-transform:uppercase;letter-spacing:.08em}
  & .medal svg{display:block;width:4em;height:4em;margin:auto;filter:drop-shadow(0 2px 4px black)}
  & .death,& .results section{background:var(--glass);text-align:center;padding:1.4em 2em;border-top:3px solid var(--red)}
  & .death{bottom:8%;left:50%;transform:translateX(-50%);width:min(92%,390px)}
  & .death h2{margin:.25em 0;color:var(--red)}
  & .death p,& .results p{font-size:1em;margin-top:.6em}
  & .results{background:#0712198f;display:grid;place-items:center}
  & .results section{width:min(96%,840px);border-color:var(--mint);padding:1.2em}
  & .results p{margin:.4em 0 .7em}
  & .row{display:grid;grid-template-columns:minmax(0,1fr) 8% 8% 8% 15% 12%;text-align:right;padding:.48em .7em;border-bottom:1px solid var(--line)}
  & .row:nth-child(odd){background:#ffffff08}
  & .row span:first-child{text-align:left}
  &.coarse .arsenal{right:50%;transform:translateX(50%);font-size:11px}
  &.coarse .vitals{font-size:10px;width:8em}
  &.coarse .reserve,&.coarse .belt kbd{display:none}
  @container (width < 700px) or (height < 520px) {
    & .match,& .feed,& .net,& .medal{font-size:11px}
    & .match b{width:2.2em}
    & .match p{white-space:normal;max-width:15em}
    & .tag,& .xp,& .marker{font-size:11px}
    & .arsenal,& .vitals{font-size:10px}
    & .medal svg{width:2.7em;height:2.7em}
    & .results section{font-size:12px;padding:.65em}
    & .row{padding:.32em}
  }
  @container (width < 600px) {
    & .net{font-size:10px;white-space:normal;max-width:6em}
    & .sweep{width:19cqw}
    & .feed{top:15%;width:70%}
    & .medal{top:25%}
    & .arsenal{font-size:9px}
    & .vitals{width:8em}
    & .reserve{display:none}
    &.coarse .arsenal{bottom:32%;right:var(--edge);transform:none;font-size:9px}
    &.coarse .vitals{bottom:32%}
    & .xp{left:54%;font-size:10px}
    & .results section{font-size:11px}
  }
  @container (height < 520px) {
    & .medal{top:24%}
    & .earned{top:1%;font-size:11px;padding:.4em .8em}
    & .results section{margin-top:7cqh}
    & .results h2{font-size:1.45em}
    & .results p{margin:.25em}
    & .row{padding:.22em}
    &.coarse .arsenal{font-size:9px}
  }
}
`;
