// The same scoped skin is bundled with the hosted and single-file editions.
// Use Manrope from the host, with the offline system face as a fallback.
// Everything is printed card, felt or enamel: dark ink on light paper.
const root = ".stage[data-game=crumbcircuit].cc";
const art = (w, h, body) =>
  'url("data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 ' + w + " " + h + '">' + body + "</svg>") +
  '")';
// A pleated show ribbon. The shell writes the place on the cream middle.
function rosette(light, dark) {
  const at = (r, a) => (38 + r * Math.cos(a)).toFixed(1) + " " + (38 + r * Math.sin(a)).toFixed(1);
  let edge = "M" + at(33, 0),
    folds = "";
  for (let i = 1; i <= 20; i++) {
    const a = (i * Math.PI) / 10;
    edge += "A5.2 5.2 0 0 1 " + at(33, a);
    folds += "M" + at(27, a) + "L" + at(33, a);
  }
  return art(
    76,
    92,
    `<g stroke="#232038" stroke-width="2" stroke-linejoin="round"><path fill="${dark}" d="M24 58L15 86L24.500 82L31 90L38 62ZM52 58L61 86L51.500 82L45 90L38 62Z"/><path fill="${light}" d="${edge}Z"/></g>` +
      `<path d="${folds}" stroke="${dark}" stroke-width="2"/><circle cx="38" cy="38" r="28" fill="${dark}"/><circle cx="38" cy="38" r="26.500" fill="#fff8e6"/>` +
      `<circle cx="38" cy="38" r="23.800" fill="none" stroke="${dark}" stroke-width="1" stroke-dasharray="2.500 2.500"/>`,
  );
}
const tape = art(20, 30, '<path fill="#fff6de" d="M20 0H4L0 3L4 6L0 9L4 12L0 15L4 18L0 21L4 24L0 27L4 30H20Z"/>'),
  tapeEnd = art(20, 30, '<path fill="#fff6de" d="M0 0H16L20 3L16 6L20 9L16 12L20 15L16 18L20 21L16 24L20 27L16 30H0Z"/>');
export const playerStyles = /* css */ `
${root}{
  --acid:#ffc53d;--cc-ink:#232038;--cc-paper:#fff6de;--cc-soft:#5b5068;--cc-teal:#0a6864;--cc-red:#b5301c;
  --cc-card:radial-gradient(circle at 18% 12%,#fffdf4,transparent 46%),linear-gradient(168deg,#fff8e4,#f6e3b8);
  --cc-tile:linear-gradient(#fffefa,#fbefd2);
  --cc-gold:linear-gradient(#ffe48a,#ffc02f 62%,#f9ae22);
  --cc-lift:0 2px 0 #cfb37c;
  direction:ltr;
}
${root} .cc-clock{display:none}
${root} .round{
  color:var(--cc-ink);border:2px solid var(--cc-ink);background:radial-gradient(circle at 34% 22%,#fff,#fdf0d2 58%,#eed7a4);
  box-shadow:inset 0 0 0 2.5px #fff6de,inset 0 0 0 3.5px #2320382e,0 3px 0 #2320384d;
}
${root} .round:hover{color:var(--cc-ink);background:radial-gradient(circle at 34% 22%,#fff,#ffe9a9 60%,#ffcf57)}
${root} button:focus-visible,${root} a:focus-visible{outline:3px solid var(--cc-ink);outline-offset:3px;box-shadow:0 0 0 3px #fff,0 0 0 7px #fff}
${root}[data-mode=ready] #overlay{background:linear-gradient(0deg,#1e142c5c,transparent 34%)}
${root} .cc-readable{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
${root} .launch{gap:10px 24px;padding:0 clamp(4px,1vw,22px) 5px}
${root} .launch>div:first-child{
  position:relative;box-sizing:border-box;width:min(45%,536px);display:flex;flex-direction:column;align-items:flex-start;
  --cc-over:112px;--cc-round:24px;--cc-hem:8px;color:var(--cc-ink);padding:0 20px 20px;isolation:isolate;
}
${root} .launch>div:first-child:before{
  content:"";position:absolute;inset:var(--cc-over) 0 0;z-index:-1;background:var(--cc-card);border-radius:var(--cc-round);
  outline:2px dashed #cfa965;outline-offset:calc(0px - var(--cc-hem));box-shadow:0 2px 0 #d9bd84,0 3px 9px #1a0f2459;pointer-events:none
}
${root} .launch>div:first-child>*{position:relative}
${root} .launch h1{order:-1;transform:none;width:min(88%,46vh,430px);margin:0 0 4px -3%;line-height:0}
${root} .launch h1 .cc-mark{width:100%;overflow:visible;filter:drop-shadow(0 5px 5px #1b0f2459)}
${root} .launch .eyeline{
  padding:5px 12px 5px 7px;color:var(--cc-paper);background:var(--cc-teal);transform:rotate(-1deg);
  border-radius:4px;font-size:11px;letter-spacing:.11em;font-weight:850;box-shadow:0 1px 0 #053f3d;
}
${root} .launch .eyeline span{color:var(--cc-paper)}
${root} .launch p{font-size:clamp(14px,1.1vw,16px);margin:.6em 0 0;font-weight:640;line-height:1.38;color:var(--cc-ink);text-shadow:none}
${root} .launch .duel-pick{width:100%;max-width:none;gap:8px;margin-top:14px}
${root} .launch .duel-pick-row{display:flex;gap:6px;flex-wrap:nowrap}
${root} .duel-pick-label{width:55px;min-width:55px;font-weight:850;font-size:11px;letter-spacing:.06em;color:var(--cc-ink);text-shadow:none}
${root} .launch .duel-chip{
  flex:1 1 0;justify-content:center;min-height:47px;min-width:0;padding:3px 4px;
  color:var(--cc-ink);font-size:14px;line-height:1.1;font-weight:780;
  gap:4px;letter-spacing:-.02em;border-radius:13px;text-align:center;
  background:var(--cc-tile);border:1.5px solid #c9ac75;box-shadow:var(--cc-lift);
}
${root} .launch .duel-chip i{display:none}
${root} .cc-sticker{width:33px;height:33px;flex:none;filter:drop-shadow(0 0 0 #fff) drop-shadow(0 1px 0 #23203830)}
${root} .launch [data-field=stage] .duel-chip{font-size:13px}
${root} .launch [data-field=stage] .cc-sticker{width:27px;height:27px}
${root} .launch [data-field=stage] .duel-chip:has(.cc-ribbon){position:relative;padding-bottom:12px}
${root} .cc-ribbon{
  position:absolute;bottom:2px;left:50%;transform:translateX(-50%);
  color:#8a4708;letter-spacing:1px;font:900 11px/1 Arial,sans-serif;
}
${root} .cc-record{font-size:13px;font-weight:840;color:var(--cc-teal);font-variant-numeric:tabular-nums}
${root} .launch .duel-chip[aria-pressed=true]{
  background:var(--cc-gold);border:2px solid var(--cc-ink);color:var(--cc-ink);
  box-shadow:inset 0 0 0 2px #fff4cb,0 3px 0 var(--cc-ink);
}
${root} .launch [data-field=partner] .duel-chip[aria-pressed=true]{background:linear-gradient(#bff6e6,#62d8c5)}
${root} .launch .duel-chip[aria-pressed=true] .cc-sticker{transform:scale(1.14) rotate(-5deg)}
${root} .launch .duel-chip:hover{border-color:var(--cc-ink)}
${root} .launch .duel-chip:active{transform:translateY(2px)}
${root} .launch .launch-menu{max-width:316px;gap:11px}
${root} .launch-actions{width:100%;justify-content:space-between;align-items:center;gap:12px;margin:0 0 3px}
${root} .launch #start,.stage.cc .result .bright{
  color:var(--cc-ink);background:var(--cc-gold);border:2.5px solid var(--cc-ink);
  box-shadow:inset 0 2.5px #fff6cf,inset 0 -4px #ec8f1e7a,0 5px 0 var(--cc-ink),0 12px 22px #1a0f2459;
  min-height:61px;font-size:20px;font-weight:870;letter-spacing:-.025em;border-radius:19px;flex:1;
}
${root} .launch #start:hover{filter:brightness(1.05);transform:translateY(-1px)}
${root} .launch #start:active{transform:translateY(3px)}
${root} .launch .race-links{width:100%;max-width:none!important;gap:7px;align-items:center;justify-content:center}
${root} .launch .race-links :is(button,#local-2p,#friends,#settings){
  flex:1 1 auto;color:var(--cc-ink);background:var(--cc-tile);border:2px solid var(--cc-ink);border-radius:14px;min-width:0;min-height:46px;padding:6px 5px;
  font-weight:780;font-size:13.5px;letter-spacing:-.015em;white-space:nowrap;line-height:1.12;text-align:center;
  box-shadow:0 3px 0 var(--cc-ink);text-shadow:none;
}
${root} .launch .race-links #friends{background:linear-gradient(#bff6e6,#62d8c5)}
${root} .launch .race-links :is(button,#local-2p,#friends,#settings):hover{background:linear-gradient(#fff7d8,#ffdf87)}
${root} .launch .race-links button:active{transform:translateY(2px)}
${root} .launch .coop-seats{justify-content:center;justify-self:center;gap:8px}
${root} .coop-seats span{font-size:11px;font-weight:720;color:var(--cc-ink);background:var(--cc-paper);border:1.5px solid #23203859;text-shadow:none}
${root} .result{
  position:relative;color:var(--cc-ink);background:var(--cc-card);border:0;border-radius:26px;
  box-shadow:0 2px 0 #d9bd84,0 18px 50px #140a1e8c
}
${root} .result h2{color:var(--cc-red);font-weight:880;letter-spacing:-.045em;transform:rotate(-1.5deg);text-shadow:0 2px 0 #fff,0 3px 0 #23203826}
${root} .result .kicker,${root} .result p,${root} .result .save-note,${root} .result #race-summary,${root} .result .pad-hint{color:var(--cc-soft)}
${root} .result strong{color:var(--cc-ink)}
${root} .result .inline-link{color:var(--cc-teal);font-weight:760}
${root} .result .button:not(.bright,.text){
  color:var(--cc-ink);background:var(--cc-tile);border:2px solid var(--cc-ink);box-shadow:0 3px 0 var(--cc-ink);backdrop-filter:none
}
${root} .result .button:not(.bright,.text):hover{background:linear-gradient(#fff7d8,#ffdf87)}
${root} .result .text{color:var(--cc-ink);font-weight:740;text-decoration:underline;text-decoration-color:#c9a25c;text-decoration-thickness:2px;text-underline-offset:5px}
${root} .result .text:hover{background:#ffe3935e;color:var(--cc-ink)}
${root}[data-mode=paused] #overlay{background:#2415313d;backdrop-filter:blur(5px)}
${root}[data-mode=paused] .result{padding:30px 30px 26px;outline:2px dashed #cfa965;outline-offset:-10px}
${root}[data-mode=ended] #overlay{
  justify-content:flex-end;backdrop-filter:none;pointer-events:none;
  background:linear-gradient(90deg,transparent 52%,#1e142c33)
}
${root}[data-mode=ended] .result{
  width:clamp(302px,47vw,484px);max-width:100%;pointer-events:auto;padding:clamp(18px,2.2vw,30px) clamp(16px,2.4vw,34px) 15px;
  outline:2px dashed #cfa965;outline-offset:-8px;scrollbar-width:thin;scrollbar-color:#c9a25c transparent;
}
${root}[data-mode=ended] .result .kicker{
  display:flex;align-items:center;justify-content:center;gap:7px;color:var(--cc-ink);font-size:13px;
  font-weight:800;letter-spacing:.005em;line-height:1.15;
}
${root} .result .kicker .cc-sticker{width:26px;height:26px}
${root}[data-mode=ended] .result h2{margin:8px 0 10px;font-size:clamp(27px,3.38vw,43px)}
${root} .result strong{font-size:clamp(34px,4.2vw,55px);font-weight:885;letter-spacing:-.04em}
${root} .result .best{margin:3px 0 9px;color:var(--cc-soft);font-size:13px}
${root} .result p{margin:6px auto 0;font-size:14px;line-height:1.38;text-wrap:pretty;font-variant-numeric:tabular-nums}
${root} .cc-prizes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:12px auto;width:100%}
${root} .cc-prizes>div{background:#fffdf6;border:1.5px solid #d6bb86;border-radius:13px;padding:8px 3px 7px}
${root} .cc-prizes>div:has([data-won=true]){border:2px solid var(--cc-ink);background:linear-gradient(#fff3c2,#ffd970);box-shadow:0 2px 0 var(--cc-ink)}
${root} .cc-prizes>div>div{display:flex;align-items:center;justify-content:center;gap:7px}
${root} .cc-prizes span{font-size:25px;color:#8c7850;line-height:1.08;font-weight:840}
${root} .cc-prizes span[data-won=true]{color:#fff;-webkit-text-stroke:5px var(--cc-ink);paint-order:stroke fill}
${root} .cc-prizes small{display:block;color:var(--cc-ink);font-weight:750;font-size:12px;line-height:1.16;margin-top:4px}
${root} .cc-prizes:has(span+span) span{font-size:14px}
${root} .cc-gap{display:inline-block;margin-left:7px;color:var(--cc-red)}
${root} .cc-gap[data-faster=true]{color:var(--cc-teal)}
${root} .cc-next{font-size:13px;line-height:1.38;margin:10px auto 0;color:var(--cc-ink);text-wrap:balance}
${root} .cc-next b{display:inline-block;margin-right:4px;color:var(--cc-red);text-transform:uppercase;letter-spacing:.065em;font-size:11px;font-weight:850}
${root} .result .save-note{font-size:12px;margin:5px 0 0;line-height:1.34}
${root} .result .room-result{padding:7px 10px;margin-top:6px;border-radius:12px;background:#fffdf6;border:1.5px solid #d6bb86}
${root} .result .room-result b{font-size:11px;color:var(--cc-teal)}
${root} .result #race-summary{font-size:14px;margin-top:2px;color:var(--cc-ink)}
${root} .result .actions{gap:7px;margin:13px 0 0}
${root} .result .actions+.actions{margin:8px 0 0;gap:4px}
${root} .result .button{border-radius:13px;min-height:44px;font-weight:750;font-size:14px;padding:6px 12px}
${root} .result .actions .text{padding:4px 10px;font-size:13px}
${root} .result .bright{flex:auto;min-height:46px;font-size:16px}
${root} .result #rematch-actions{display:grid;grid-template-columns:1fr 1fr}
${root} .result #rematch-actions .button{font-size:14px;padding:6px 8px;line-height:1.15}
${root} .result .pad-hint{margin-top:7px}
@media(orientation:landscape) and (max-height:739px){
  ${root}[data-mode=ended] .hudtop{right:calc(var(--right) + clamp(302px,47vw,484px) + 12px)}
}
@media(orientation:landscape) and (min-height:740px){
  ${root}[data-mode=ended] #overlay{padding-top:calc(var(--top) + 52px)}
}
@media(orientation:landscape) and (max-width:730px){
  ${root}[data-mode=ended] .tools{gap:3px}
  ${root}[data-mode=ended] .hudtop{gap:3px}
  ${root}[data-mode=ended] .round{min-width:36px;width:36px;min-height:36px;height:36px}
}
@media(orientation:landscape) and (max-width:600px){
  ${root}[data-mode=ended] .hudtop{right:var(--right);flex-wrap:wrap;width:36px}
  ${root}[data-mode=ended] .tools{flex-direction:column}
}
@media(orientation:portrait){
  ${root}[data-mode=ended] #overlay{
    --cc-band:clamp(152px,100vh - 492px,42vh);--cc-band:clamp(152px,100dvh - 492px,42dvh);align-items:flex-start;justify-content:center;padding-top:var(--cc-band);
    background:linear-gradient(0deg,#1e142c5c,transparent 60%)
  }
  ${root}[data-mode=ended] .result{width:min(100%,484px)}
}
@media(max-width:870px),(max-height:705px){
  ${root}[data-mode=ended] .result{padding:14px 14px 7px;border-radius:18px}
  ${root} .result .actions .text{padding:3px 8px;font-size:12px}
  ${root} .result .button{gap:5px;padding:4px 10px}
  ${root} .result .actions{margin-top:8px}
  ${root} .result .actions+.actions{margin-top:5px}
  ${root} .result .best{font-size:12px;margin-bottom:6px}
  ${root} .result p,${root} .cc-record{font-size:12px}
  ${root} .cc-prizes{margin:8px 0}
  ${root} .cc-prizes:has(span+span) span{font-size:12px}
  ${root} .cc-prizes small{font-size:11px}
  ${root} .cc-prizes>div>div{gap:4px}
  ${root} .cc-next{font-size:12px;margin:7px auto 2px}
  ${root} .result .save-note{font-size:11px;line-height:1.2}
  ${root} .result .save-note .inline-link{min-height:36px}
}
@media(max-height:705px),(max-width:365px){
  ${root}[data-mode=ended] .result h2{font-size:clamp(23px,3vw,34px);margin:5px 0 7px}
  ${root} .result strong{font-size:clamp(28px,3vw,40px)}
  ${root} .cc-prizes>div{padding:5px 2px}
  ${root} .cc-prizes small{font-size:10px}
  ${root} .result .actions .text{font-size:12px;padding:3px 6px}
  ${root} .result #rematch-actions .button{font-size:13px}
}
@media(max-height:555px){
  ${root}[data-mode=ended] #overlay{padding-bottom:8px}
  ${root}[data-mode=ended] .result{padding:9px 10px 5px}
  ${root} .result .kicker .cc-sticker{width:20px;height:20px}
  ${root} .result .best,${root} .result .save-note{margin-top:2px}
  ${root} .result .actions{margin-top:6px}
  ${root} .result .room-result{margin:4px 0 0;padding:4px}
}
@media(max-height:475px),(max-width:365px) and (max-height:675px){
  ${root}[data-mode=ended] .result{padding:10px 10px 5px}
  ${root}[data-mode=ended] .result :is(h2,strong){display:inline-block;vertical-align:middle}
  ${root}[data-mode=ended] .result h2{margin:4px 9px 5px 0;font-size:clamp(20px,3vw,26px)}
  ${root}[data-mode=ended] .result strong{font-size:clamp(24px,3.8vw,30px)}
  ${root} .cc-prizes{margin-block:5px}
  ${root} .cc-next{margin-top:5px}
}
@media(prefers-reduced-motion:no-preference){
  @keyframes cc-award{0%{transform:scale(.62) rotate(-17deg)}60%{transform:scale(1.23) rotate(5deg)}100%{transform:none}}
  ${root} .cc-prizes span[data-won=true]{animation:cc-award .32s ease-out backwards}
  ${root} .cc-prizes>div:nth-child(2) span[data-won=true]{animation-delay:.11s}
  ${root} .cc-prizes>div:nth-child(3) span[data-won=true]{animation-delay:.22s}
}
@media(min-width:711px) and (max-width:1090px){
  ${root} .launch>div:first-child{width:min(52%,448px)}
  ${root} .launch .launch-menu{width:min(40%,307px)}
  ${root} .launch .duel-chip{font-size:13px}
  ${root} .launch [data-field=stage] .cc-sticker{display:none}
  ${root} .cc-sticker{width:25px;height:25px}
}
@media(min-width:711px) and (max-height:678px){
  ${root} .launch>div:first-child{--cc-over:84px}
  ${root} .launch h1{width:min(330px,42vh);margin-bottom:3px}
  ${root} .launch .duel-pick{margin-top:11px;gap:6px}
  ${root} .launch p{font-size:13px}
  ${root} .launch .duel-chip{min-height:44px}
}
@media(max-width:710px) and (orientation:portrait){
  ${root} .launch{padding:0 0 3px;gap:13px;align-items:center}
  ${root} .launch>div:first-child,${root} .launch .launch-menu{width:100%;max-width:455px;align-self:center}
  ${root} .launch .launch-menu{gap:9px}
  ${root} .launch>div:first-child{padding:0 15px 15px;--cc-round:21px;--cc-hem:6px;--cc-over:63px}
  ${root} .launch h1{width:min(58vw,26vh,238px);margin:0 0 2px -4px}
  ${root} .launch>div:first-child>.eyeline{position:absolute;right:16px;top:calc(var(--cc-over) + 13px);font-size:10px;padding-block:3px;gap:5px;transform:rotate(2deg)}
  ${root} .launch p{font-size:13px;line-height:1.32;margin:4px 0 1px}
  ${root} .launch .duel-pick{gap:7px;margin-top:9px}
  ${root} .launch .duel-pick-row{gap:4px}
  ${root} .duel-pick-label{width:42px;min-width:42px;font-size:10px;letter-spacing:.01em}
  ${root} .launch .duel-chip{font-size:12px;min-height:44px;padding-inline:3px;gap:3px;border-radius:11px}
  ${root} .cc-sticker{width:clamp(22px,6.6vw,29px);height:auto}
  ${root} .launch [data-field=stage] .duel-chip{font-size:12px}
  ${root} .launch [data-field=stage] .cc-sticker{display:none}
  ${root} .launch #start{min-height:49px;font-size:18px}
  ${root} .launch .launch-actions{margin-bottom:2px}
  ${root} .launch .race-links{gap:4px}
  ${root} .launch .race-links button{font-size:12px}
}
@media(max-width:365px){
  ${root} .launch .cc-sticker{width:18px}
  ${root} .launch .duel-chip{gap:1px;font-size:11px}
}
@media(max-height:760px) and (orientation:portrait){
  ${root} .launch>div:first-child{--cc-over:52px}
  ${root} .launch h1{width:185px}
  ${root} .launch .eyeline{display:none}
  ${root} .launch .launch-menu{gap:3px}
}
@media(max-height:570px) and (orientation:landscape){
  ${root} .launch>div:first-child{width:min(54%,430px);padding:0 12px 11px;--cc-round:18px;--cc-hem:5px;--cc-over:40px}
  ${root} .launch .launch-menu{width:min(40%,296px)}
  ${root} .launch{padding:0 0 3px;gap:9px;max-height:calc(100% - 50px)}
  ${root} .launch h1{width:min(49%,22vh + 77px);margin:0 0 2px -3px}
  ${root} .launch .duel-pick{margin-top:3px;gap:5px}
  ${root} .launch .duel-pick-row{gap:4px}
  ${root} .launch .eyeline,${root} .launch p,${root} .launch [data-field=stage] .cc-sticker{display:none}
  ${root} .launch .duel-chip{min-height:44px;padding:2px 3px;font-size:12px;gap:2px}
  ${root} .launch .cc-sticker{width:24px;height:24px}
  ${root} .launch .duel-pick-label{width:42px;min-width:42px;font-size:10px;letter-spacing:.025em}
  ${root} .launch .launch-menu{gap:8px}
  ${root} .launch #start{min-height:48px;font-size:16px}
  ${root} .launch .race-links :is(button,#local-2p,#friends,#settings){font-size:12px;padding-inline:2px;min-height:44px}
}
@media(max-width:710px) and (orientation:landscape){
  ${root} .launch .cc-sticker{width:20px;height:auto}
  ${root} .launch .duel-chip{flex-direction:column;font-size:11px}
  ${root} .launch [data-field=stage] .duel-chip{font-size:11px}
}
@media(prefers-reduced-motion:no-preference) {
  ${root} .launch button{transition:filter .15s,background-color .13s,transform .13s}
}
`;

export const hudStyles = /* css */ `
${root}{
  --cc-first:${rosette("#ffc93c", "#c9481f")};--cc-second:${rosette("#dfe6ee", "#5c7391")};
  --cc-third:${rosette("#eda266", "#8a4526")};--cc-run:${rosette("#7ad3e0", "#1c6f88")};
}
${root}[data-mode=play]{
  --cc-plaque:clamp(178px,19vw,256px);--rail:0px;--bottom:calc(env(safe-area-inset-bottom) + 20px);bottom:0;
}
${root}[data-mode=play] .hudtop{align-items:center}
${root}[data-mode=play] #stats{
  flex:0 1 auto;position:static;transform:none;margin-right:auto;overflow:visible;
  border:0;border-radius:0;padding:0;gap:8px;align-items:center;background:none;backdrop-filter:none;box-shadow:none;min-height:44px;
}
${root} #stats>div{
  position:relative;box-sizing:border-box;min-width:82px;height:48px;padding:5px 13px 4px;border:0;
  display:flex;flex-direction:column;justify-content:center;align-items:center;
}
${root} #stats small{font-size:10px;line-height:1;font-weight:820;letter-spacing:.09em;color:inherit}
${root} #stats b{margin-top:2px;font-size:clamp(17px,1.4vw,21px);line-height:1.04;font-weight:880;letter-spacing:-.02em;color:inherit;font-variant-numeric:tabular-nums}
${root} #stats>div:nth-child(2){
  order:-2;width:80px;min-width:80px;height:97px;margin:-15px -2px -34px;padding:0 0 17px;
  color:var(--cc-ink);background:var(--cc-run) center/100% auto no-repeat;filter:drop-shadow(0 3px 3px #1a0f2452);
}
${root}[data-cc-place="1"] #stats>div:nth-child(2){background-image:var(--cc-first)}
${root}[data-cc-place="2"] #stats>div:nth-child(2){background-image:var(--cc-second)}
${root}[data-cc-place="3"] #stats>div:nth-child(2){background-image:var(--cc-third)}
${root} #stats>div:nth-child(2) small{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
${root} #stats>div:nth-child(2) b{margin:0;font-size:15px;letter-spacing:-.045em}
${root} #stats>div:nth-child(3){
  order:-1;color:#fff6de;border-radius:13px;
  background:radial-gradient(circle at 30% 0,#ffffff24,transparent 60%),repeating-linear-gradient(38deg,#ffffff0d 0 1px,transparent 1px 3px),repeating-linear-gradient(-52deg,#00000012 0 1px,transparent 1px 4px),#1b5c60;
  box-shadow:0 3px 5px #1a0f244d;
}
${root} #stats>div:nth-child(3):before{content:"";position:absolute;inset:3.5px;border:1.5px dashed #ffe3a4;border-radius:10px}
${root} #stats>div:first-child{
  min-width:92px;padding-inline:17px;color:#9c2714;background:
    linear-gradient(#c9442c,#c9442c) 11px 50%/1.5px 76% no-repeat,linear-gradient(#c9442c,#c9442c) calc(100% - 11px) 50%/1.5px 76% no-repeat,
    linear-gradient(#fffdf3,#fbe9bf);
  mask:radial-gradient(circle at 0 50%,#0000 6px,#000 6.6px) 0/51% 100% no-repeat,radial-gradient(circle at 100% 50%,#0000 6px,#000 6.6px) 100%/51% 100% no-repeat;
  border-radius:5px;
}
${root} #stats #score{color:#9c2714}
${root} #stats #primary{color:var(--cc-ink)}
${root}[data-cc-view=split] #stats>div:nth-child(n+2){position:absolute;width:1px;height:1px;min-width:0;padding:0;margin:0;overflow:hidden;clip-path:inset(50%)}
${root}[data-mode=play] .cc-clock{
  box-sizing:border-box;display:flex;position:absolute;pointer-events:none;
  top:var(--top);left:50%;transform:translateX(-50%);z-index:1;
  height:42px;width:var(--cc-plaque);padding:0 21px;color:var(--cc-ink);border-radius:13px;
  background:radial-gradient(circle at 10px 50%,#8a6a3a 0 1.2px,#e8c987 1.6px 3px,transparent 3.4px),radial-gradient(circle at calc(100% - 10px) 50%,#8a6a3a 0 1.2px,#e8c987 1.6px 3px,transparent 3.4px),linear-gradient(#fffefa 8%,#fff3d3 60%,#f3dda9);
  border:2.5px solid var(--cc-teal);box-shadow:inset 0 0 0 1.5px #fff6de,inset 0 0 0 2.5px #0a686438,0 3px 6px #1a0f244d;
  align-items:center;justify-content:space-between;gap:8px;font-size:18px;
}
${root} .cc-clock span{font-size:12px;font-weight:820;letter-spacing:-.005em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${root} .cc-clock b{color:var(--cc-ink);font-variant-numeric:tabular-nums;font-weight:880;letter-spacing:-.02em;line-height:1.1}
${root} .cc-clock[data-split=ahead] span{color:var(--cc-teal)}
${root} .cc-clock[data-split=behind] span{color:var(--cc-red)}
${root}[data-mode=play] #progress{
  width:calc(var(--cc-plaque) - 26px);max-width:none;top:calc(var(--top) + 41px);height:10px;
  left:50%;transform:translateX(-50%);border-radius:0 0 8px 8px;overflow:hidden;box-shadow:0 2px 4px #1a0f2452;
  background:#4a4560;border:2px solid var(--cc-teal);border-top:0;
}
${root} #progress i{background:linear-gradient(#ff8a5f,#d93f27)}
${root} #progress:after{
  content:"";position:absolute;inset:0;
  background:repeating-conic-gradient(#232038 0 25%,#fff 0 50%) right/8px 8px no-repeat,
    linear-gradient(to right,transparent 32.8%,#fff6de 32.8%,#fff6de 34%,transparent 34%,transparent 66.1%,#fff6de 66.1%,#fff6de 67.3%,transparent 67.3%)
}
${root} #pad button{
  font-weight:820;color:var(--cc-ink);background:linear-gradient(#fffefa,#f8e6bd);border:2px solid var(--cc-ink);
  box-shadow:inset 0 2px #fff,0 4px 0 var(--cc-ink),0 7px 10px #1a0f2440;backdrop-filter:none;border-radius:17px
}
${root} #pad [data-input=alt]{background:linear-gradient(#c9f8ea,#62d8c5)}
${root} #pad .main-pedal{color:var(--cc-ink);background:var(--cc-gold);border:2px solid var(--cc-ink)}
${root} #pad button[data-held]{color:#fff;background:linear-gradient(#a92c17,#d2422b);box-shadow:inset 0 3px 5px #5c141480,0 1px 0 var(--cc-ink);transform:translateY(3px)}
${root} #pad #stick{background:none;box-shadow:none;border:0;transform:none}
${root} #pad #stick:before{background:radial-gradient(circle,#2320384d 58%,#fff6de73 60%,#fff6de40);border:2px solid #fff6decc;box-shadow:0 0 0 2px #2320388c,inset 0 0 0 1.5px #23203859}
${root} #pad #stick i{background:radial-gradient(circle at 35% 24%,#ffd9cb,#f0583d 30%,#c5301b 72%,#8f1f10);border:2px solid var(--cc-ink);box-shadow:0 5px 7px #1a0f2466}
${root} #pad #stick[data-held] i{background:radial-gradient(circle at 35% 24%,#fff6d6,#ffce4f 34%,#eb9a1d)}
${root}[data-mode=play] .coop-rail{
  inset:auto auto calc(env(safe-area-inset-bottom) + 22px) 50%;transform:translateX(-50%) rotate(-.7deg);
  height:auto;min-height:34px;width:max-content;max-width:min(46vw,620px);box-sizing:border-box;padding:4px 12px;gap:10px;border:0;
  color:var(--cc-ink);filter:drop-shadow(0 2px 2px #1a0f2459);
  background:${tape} -1px/15px 100% no-repeat,${tapeEnd} calc(100% + 1px)/15px 100% no-repeat,linear-gradient(#fff6de,#fff6de) 50%/calc(100% - 26px) 100% no-repeat;
}
${root}[data-mode=play] .coop-rail:not(:has(>:not([hidden]))){display:none}
${root}[data-mode=play] .coop-rail :is(#rivals,#hint){color:var(--cc-ink);font-weight:760;text-align:center}
${root} .coop-rail .sync{color:var(--cc-teal)}
@media(min-width:1020px) and (pointer:fine){
  ${root}[data-cc-view=chase] #pad{justify-content:flex-end;align-items:center;gap:9px;bottom:22px}
  ${root}[data-cc-view=chase] #pad #stick{min-width:72px;width:72px;height:47px;min-height:47px}
  ${root}[data-cc-view=chase] #pad #stick:before{
    content:"‹　›";display:grid;place-items:center;inset:0;color:var(--cc-ink);background:linear-gradient(#fffefa,#f8e6bd);
    font:850 23px/1 Arial;border-radius:15px;border:2px solid var(--cc-ink);box-shadow:inset 0 2px #fff,0 4px 0 var(--cc-ink);transform:none;
  }
  ${root}[data-cc-view=chase] #pad #stick i{width:22px;height:22px;box-shadow:none}
  ${root}[data-cc-view=chase] #pad .throttle{display:flex;gap:6px}
  ${root}[data-cc-view=chase] #pad .throttle button{height:47px;min-width:44px}
  ${root} #pad .pedals{gap:9px}
  ${root} #pad .pedals button{border-radius:15px}
  ${root} #pad .pedals button:before{font:800 10px/1.1 ui-monospace,monospace;color:inherit;letter-spacing:0}
}
@media(min-width:711px) and (max-width:1019px){
  ${root} #stats>div{min-width:66px;padding-inline:9px}
  ${root} #stats>div:first-child{min-width:80px}
  ${root}[data-mode=play] #fav-game,${root}[data-mode=play] #report-issue{display:none}
  ${root}[data-mode=play] .cc-clock{padding:0 16px;gap:4px;font-size:15px}
  ${root} .cc-clock span{font-size:11px}
  ${root}[data-mode=play] .cc-clock,${root}[data-mode=play] #progress{left:56%}
  ${root}[data-mode=play] .coop-rail{max-width:calc(100% - 430px)}
}
@media(max-width:710px){
  ${root}[data-mode=play]{--cc-plaque:176px;--bottom:calc(env(safe-area-inset-bottom) + 62px)}
  ${root}[data-mode=play] #stats{flex:1;margin:0;gap:4px;justify-content:center}
  ${root} #stats>div{min-width:0;padding:5px 9px 4px;height:44px;flex:0 1 auto}
  ${root} #stats>div:nth-child(2){width:62px;min-width:62px;height:75px;margin:-10px -3px -24px;padding-bottom:13px}
  ${root} #stats>div:nth-child(2) b{font-size:12px}
  ${root} #stats>div:first-child{min-width:0;padding-inline:14px;background-size:1.5px 76%,1.5px 76%,auto;background-position:9px 50%,calc(100% - 9px) 50%,0}
  ${root} #stats b{font-size:14.5px;letter-spacing:-.03em}
  ${root} #stats small{font-size:9px;letter-spacing:.05em}
  ${root}[data-mode=play] .cc-clock{font-size:14px;top:calc(var(--top) + 53px);left:auto;right:var(--right);transform:none;padding:0 15px;height:31px;gap:4px;border-width:2px;border-radius:10px;
    background:linear-gradient(#fffefa 8%,#fff3d3 60%,#f3dda9)}
  ${root} .cc-clock span{font-size:11px}
  ${root}[data-mode=play] #progress{top:calc(var(--top) + 83px);left:auto;right:calc(var(--right) + 10px);transform:none;width:156px;height:7px}
  ${root}[data-mode=play] .coop-rail{max-width:calc(100% - 26px);inset-block-end:calc(env(safe-area-inset-bottom) + 12px);flex-direction:row}
  ${root}[data-mode=play] .coop-rail :is(#rivals,#hint){font-size:12px;line-height:1.25}
}
@media(max-width:357px){
  ${root} #stats>div{padding-inline:5px}
  ${root} #stats b{font-size:12px}
}
@media(max-height:500px) and (orientation:landscape){
  ${root}[data-mode=play]{--bottom:calc(env(safe-area-inset-bottom) + 18px)}
  ${root}[data-mode=play] .cc-clock{height:36px}
  ${root} #stats>div{height:44px}
  ${root} #stats>div:nth-child(2){width:66px;min-width:66px;height:80px;margin:-8px -2px -28px;padding-bottom:14px}
  ${root} #stats>div:nth-child(2) b{font-size:12.5px}
  ${root}[data-mode=play] #progress{top:calc(var(--top) + 35px);height:8px}
  ${root}[data-mode=play] .coop-rail{bottom:calc(env(safe-area-inset-bottom) + 10px);max-width:calc(100% - 440px);padding-inline:9px}
  ${root}[data-mode=play] .coop-rail :is(#rivals,#hint){font-size:12px;letter-spacing:-.01em}
}
@media(max-height:500px) and (orientation:landscape) and (max-width:710px){
  ${root}[data-mode=play] .cc-clock{display:none}
  ${root}[data-mode=play] #progress{top:calc(var(--top) + 47px);height:6px}
  ${root}[data-mode=play] .coop-rail{max-width:38%}
}
@media(prefers-reduced-motion:no-preference){
  @keyframes cc-prize{0%{transform:scale(.8) rotate(-12deg)}55%{transform:scale(1.16) rotate(5deg)}100%{transform:none}}
  ${root}[data-mode=play]:is([data-cc-place="1"],[data-cc-place="2"],[data-cc-place="3"]) #stats>div:nth-child(2){animation:cc-prize .36s ease-out}
}
`;
