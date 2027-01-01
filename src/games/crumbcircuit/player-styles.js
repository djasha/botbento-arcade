// The same scoped skin is bundled with the hosted and single-file editions.
// Use Manrope from the host, with the offline system face as a fallback.
const root = ".stage[data-game=crumbcircuit].cc";
export const playerStyles = /* css */ `
${root}{
  --acid:#ffda50;--cc-ink:#11182b;--cc-paper:#fff6d8;--cc-blue:#65ffdc;
  --cc-panel:linear-gradient(160deg,#19253cf7,#0c1022ef);
  --cc-key:linear-gradient(165deg,#31415ceb,#17213af7 75%);
  --cc-gold:linear-gradient(180deg,#ffe578,#ffc33e);
  direction:ltr;
}
${root} .cc-clock{display:none}
${root} .round{
  border:1px solid #fff4d749;background:linear-gradient(150deg,#1c253ee3,#0b1021d9);
  box-shadow:inset 0 1px #fff2,0 2px 6px #0e19312e;
}
${root} .round:hover{color:#fff2b0;background:#172339}
${root} button:focus-visible{outline:3px solid #6effdf;outline-offset:3px}
${root}[data-mode=ready] #overlay{
  background:linear-gradient(90deg,rgba(13,17,34,.43),transparent 49%),
   linear-gradient(0deg,#0d1328e6 0%,#11193659 17%,transparent 42%),
   radial-gradient(ellipse 52% 85% at 0% 90%,#141930e0 18%,#1618309c 53%,transparent 84%),
   radial-gradient(ellipse 41% 52% at 100% 101%,#0d1532dc 3%,transparent 93%);
}
${root} .cc-readable{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
${root} .launch{gap:10px 24px;padding:0 clamp(4px,1vw,22px) 5px}
${root} .launch>div:first-child{width:min(43%,504px);display:flex;flex-direction:column;align-items:flex-start}
${root} .launch h1{order:-1;position:relative;transform:none;width:min(97%,49vh,456px);margin:0 0 8px -3%;line-height:0}
${root} .launch h1 .cc-mark{width:100%;overflow:visible;filter:drop-shadow(0 6px 6px #0b081967)}
${root} .launch .eyeline{
  padding:4px 12px 4px 6px;background:#11182bd9;box-shadow:0 2px 0 #11192f9e;transform:skew(-7deg);
  border-left:3px solid #ffc633;border-radius:4px;font-size:11px;letter-spacing:.13em;font-weight:900;
}
${root} .launch .eyeline span{color:#fff8df}
${root} .launch p{font-size:clamp(14px,1.15vw,17px);margin:.68em 0 0;font-weight:650;line-height:1.38;color:#fffbef;text-shadow:0 1px 5px #0a1026}
${root} .launch .duel-pick{width:100%;max-width:500px;gap:8px;margin-top:18px}
${root} .launch .duel-pick-row{display:flex;gap:6px;flex-wrap:nowrap}
${root} .duel-pick-label{width:55px;min-width:55px;font-weight:850;font-size:11px;letter-spacing:.07em;color:#fff4d2}
${root} .launch .duel-chip{
  flex:1 1 0;justify-content:center;min-height:47px;min-width:0;padding:3px 4px;
  color:#fff9e6;font-size:14px;line-height:1.1;font-weight:800;
  gap:4px;letter-spacing:-.02em;border-radius:12px;text-align:center;
  background:var(--cc-key);border:1px solid #d3e2ff4d;
  box-shadow:0 3px 0 #080f21, inset 0 1px #ffffff17;
}
${root} .launch .duel-chip i{display:none}
${root} .cc-sticker{width:31px;height:31px;flex:none;filter:drop-shadow(0 1px 0 #0002)}
${root} .launch [data-field=stage] .duel-chip{font-size:13px;font-weight:750}
${root} .launch [data-field=stage] .cc-sticker{width:26px;height:26px}
${root} .launch [data-field=stage] .duel-chip:has(.cc-ribbon){position:relative;padding-bottom:11px}
${root} .cc-ribbon{
  position:absolute;bottom:1px;left:50%;transform:translateX(-50%);
  color:#ffdf72;text-shadow:0 1px 2px #091427;letter-spacing:1px;font:900 11px/1 Arial,sans-serif;
}
${root} [aria-pressed=true] .cc-ribbon{color:#8e4709;text-shadow:none}
${root} .cc-record{font-size:13px;font-weight:840;color:#8cf3de;font-variant-numeric:tabular-nums}
${root} .cc-clock[data-split=ahead] span{color:var(--cc-blue)}
${root} .cc-clock[data-split=behind] span{color:#ffb19a}
${root} .launch .duel-chip[aria-pressed=true]{
  background:linear-gradient(#fffdf1,#ffe7a7);border-color:#fffffc;
  box-shadow:0 3px 0 #eda039,0 4px 7px #04091f6b;color:#11152b
}
${root} .launch [data-field=partner] .duel-chip[aria-pressed=true]{background:linear-gradient(#e7fffb,#adf8ee);box-shadow:0 3px 0 #35b5ba}
${root} .launch .duel-chip:hover{border-color:#fff1b7;filter:brightness(1.13)}
${root} .launch .duel-chip:active{transform:translateY(2px)}
${root} .launch .launch-menu{max-width:310px;gap:10px}
${root} .launch-actions{width:100%;justify-content:space-between;align-items:center;gap:12px;margin:0 0 5px}
${root} .launch #start,.stage.cc .result .bright{
  color:var(--cc-ink);background:var(--cc-gold);box-shadow:inset 0 2px #fff3bd,0 4px 0 #eb7b29,0 9px 24px #0a0b214f;
  min-height:59px;font-size:20px;font-weight:870;letter-spacing:-.025em;border-radius:16px;flex:1;
}
${root} .launch #start:hover{filter:brightness(1.07);transform:translateY(-1px)}
${root} .launch #start:active{transform:translateY(2px)}
${root} .launch .race-links{width:100%;max-width:none;gap:5px;align-items:center;justify-content:center}
${root} .launch .race-links button{font-weight:730;font-size:13px;letter-spacing:-.015em;white-space:nowrap;line-height:1.12}
${root} .launch .race-links :is(#friends,#local-2p){
  font-weight:820;color:var(--cc-paper);background:var(--cc-key);border-radius:13px;
  min-height:47px;padding:6px 10px;text-align:center;border:1px solid #fbf5dc45;box-shadow:0 3px 0 #071026;text-shadow:none;
}
${root} .launch .race-links #friends{color:#10202c;background:linear-gradient(#95fadc,#44d8c6);box-shadow:0 3px 0 #20888a}
${root} .launch .race-links :is(#friends,#local-2p):hover{filter:brightness(1.17);border-color:#fff7d5}
${root} .launch .race-links:not(:has(#friends)) #local-2p{flex-grow:1}
${root} .launch .coop-seats{justify-content:center;justify-self:center;gap:8px}
${root} .launch .coop-seats span{font-size:11px;color:#e8efff;background:#0f142ca6}
${root} .result{background:var(--cc-panel);box-shadow:0 14px 60px #0606257a;border:1px solid #ffedc440}
${root} .result h2{color:#fff2cc;font-weight:875;letter-spacing:-.045em;transform:skew(-5deg);text-shadow:0 .044em 0 #d74935,0 .08em 0 #6f181e}
${root}[data-mode=ended] #overlay{
  justify-content:flex-end;backdrop-filter:none;pointer-events:none;
  background:linear-gradient(90deg,transparent 30%,#0d153025 51%,#100e278f),linear-gradient(0deg,#0907206e,transparent 32%);
}
${root}[data-mode=ended] .result{
  width:clamp(302px,47vw,484px);max-width:100%;pointer-events:auto;padding:clamp(16px,2.1vw,28px) clamp(14px,2.35vw,32px) 13px;
  background:radial-gradient(ellipse at 50% 0%,#314669ab,transparent 54%),linear-gradient(165deg,#17263bfa,#0e1229f7);
  border-color:#ffedc451;box-shadow:inset 0 2px #ffffff20,0 16px 65px #07092183;
  color:#fff5da;scrollbar-width:thin;scrollbar-color:#586580 transparent;
}
${root}[data-mode=ended] .result .kicker{
  display:flex;align-items:center;justify-content:center;gap:7px;color:#ffefb9;font-size:13px;
  font-weight:840;letter-spacing:.015em;line-height:1.15;
}
${root} .result .kicker .cc-sticker{width:26px;height:26px}
${root}[data-mode=ended] .result h2{margin:8px 0 10px;font-size:clamp(27px,3.38vw,43px)}
${root} .result strong{font-size:clamp(34px,4.2vw,55px);font-weight:885;letter-spacing:-.04em}
${root} .result .best{margin:3px 0 9px;color:#fff4d8;font-size:13px}
${root} .result p{margin:6px auto 0;color:#e0e8fc;font-size:14px;line-height:1.38;text-wrap:pretty;font-variant-numeric:tabular-nums}
${root} .cc-prizes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:12px auto;width:100%}
${root} .cc-prizes>div{background:#ffffff0b;border:1px solid #fff1;border-radius:11px;padding:7px 3px}
${root} .cc-prizes>div:has([data-won=true]){
  border-color:#ffc85952;background:linear-gradient(#ffb74426,#e1722023);box-shadow:inset 0 1px #fff6cf1a
}
${root} .cc-prizes>div>div{display:flex;align-items:center;justify-content:center;gap:7px}
${root} .cc-prizes span{font-size:23px;color:#a6b0c5;line-height:1.08;font-weight:840}
${root} .cc-prizes span[data-won=true]{color:#ffdc5e;text-shadow:0 2px #c34f29,0 0 13px #f7a53065}
${root} .cc-prizes small{display:block;color:#fffbeb;font-weight:750;font-size:12px;line-height:1.16;margin-top:4px}
${root} .cc-prizes:has(span+span) span{font-size:14px}
${root} .cc-gap{display:inline-block;margin-left:7px;color:#ffbea9}
${root} .cc-gap[data-faster=true]{color:var(--cc-blue)}
${root} .cc-next{font-size:13px;line-height:1.38;margin:10px auto 0;color:#fff2ce;text-wrap:balance}
${root} .cc-next b{display:inline-block;margin-right:4px;color:#73eadc;text-transform:uppercase;letter-spacing:.065em;font-size:11px;font-weight:850}
${root} .result .save-note{font-size:12px;margin:5px 0 0;line-height:1.34}
${root} .result .room-result{padding:7px 10px;margin-top:6px;border-radius:10px}
${root} .result .room-result b{font-size:11px}
${root} .result #race-summary{font-size:14px;margin-top:2px;color:#fffbef}
${root} .result .actions{gap:7px;margin:13px 0 0}
${root} .result .actions+.actions{margin:8px 0 0;gap:4px}
${root} .result .button{border-radius:13px;min-height:44px;font-weight:750;font-size:14px;padding:6px 12px}
${root} .result .actions .text{padding:4px 10px;font-size:13px;color:#e3e6fb}
${root} .result .bright{flex:auto;min-height:46px;font-size:16px}
${root} .result #rematch-actions{display:grid;grid-template-columns:1fr 1fr}
${root} .result #rematch-actions .button{font-size:14px;padding:6px 8px;line-height:1.15}
${root} .result #next-stage{background:var(--cc-key)}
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
    background:linear-gradient(0deg,#0d1328e6 0%,#11193670 48%,transparent 73%)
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
  ${root} .launch h1{width:min(330px,42vh);margin-bottom:5px}
  ${root} .launch .duel-pick{margin-top:11px;gap:6px}
  ${root} .launch p{font-size:13px}
  ${root} .launch .duel-chip{min-height:44px}
}
@media(max-width:710px) and (orientation:portrait){
  ${root}[data-mode=ready] #overlay{
    background:linear-gradient(0deg,#10152b 0%,#10152bfa 27%,#10152b91 48%,transparent 73%)
  }
  ${root} .launch{padding:0 0 3px;gap:13px;align-items:center}
  ${root} .launch>div:first-child,${root} .launch .launch-menu{width:100%;max-width:455px;align-self:center}
  ${root} .launch .launch-menu{gap:6px}
  ${root} .launch h1{width:min(66vw,26vh,285px);margin:0 0 6px -6px}
  ${root} .launch .eyeline{font-size:10px;padding-block:2px;gap:5px}
  ${root} .launch p{font-size:13px;margin:6px 0 1px}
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
  ${root} .launch h1{width:185px}
  ${root} .launch .eyeline{display:none}
  ${root} .launch .launch-menu{gap:3px}
}
@media(max-height:570px) and (orientation:landscape){
  ${root} .launch>div:first-child{width:min(53%,420px)}
  ${root} .launch .launch-menu{width:min(40%,296px)}
  ${root} .launch{padding:0 0 3px;gap:9px;max-height:calc(100% - 50px)}
  ${root} .launch h1{width:min(49%,22vh + 77px);margin:0 0 2px -3px}
  ${root} .launch .duel-pick{margin-top:3px;gap:5px}
  ${root} .launch .duel-pick-row{gap:4px}
  ${root} .launch .eyeline,${root} .launch p,${root} .launch [data-field=stage] .cc-sticker{display:none}
  ${root} .launch .duel-chip{min-height:44px;padding:2px 3px;font-size:12px;gap:2px}
  ${root} .launch .cc-sticker{width:24px;height:24px}
  ${root} .launch .duel-pick-label{width:42px;min-width:42px;font-size:10px;letter-spacing:.025em}
  ${root} .launch .launch-menu{gap:3px}
  ${root} .launch #start{min-height:45px;font-size:16px}
  ${root} .launch .race-links button{font-size:12px;padding-inline:6px}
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
${root}[data-mode=play]{
  --cc-top:calc(var(--top) + 52px);
  --cc-gauge:clamp(170px,20vw,253px);
}
${root}[data-mode=play] .hudtop {align-items:center}
${root}[data-mode=play] #stats{
  flex:0 1 auto;position:static;transform:none;margin-right:auto;
  border-radius:11px;padding:0;gap:0;align-items:stretch;
  background:var(--cc-panel);backdrop-filter:none;border:1px solid #fff3;min-height:44px;
  box-shadow:0 2px 6px #10172935;overflow:hidden;
}
${root} #stats>div{
  min-width:78px;padding:6px 12px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;
  border:0;border-left:1px solid #ffffff19
}
${root} #stats>div:nth-child(2){order:-2;background:linear-gradient(110deg,#3b333a79,#e8ba5521);border-left:4px solid #ffd051}
${root} #stats>div:nth-child(3){order:-1}
${root} #stats small{font-size:9px;line-height:1;font-weight:840;letter-spacing:.13em;color:#d8e6ff}
${root} #stats b{margin-top:3px;font-size:clamp(16px,1.52vw,22px);line-height:1.04;font-weight:890;letter-spacing:-.02em;color:#fff4da;transform:skew(-6deg)}
${root} #stats #primary{color:#ffdc64}
${root} #stats #score{color:var(--cc-blue)}
${root}[data-mode=play] .cc-clock{
  box-sizing:border-box;display:flex;position:absolute;pointer-events:none;
  top:var(--top);left:50%;transform:translateX(-50%) skew(-6deg);z-index:1;
  background:var(--cc-panel);border-radius:8px;box-shadow:0 2px 5px #14204326;
  height:36px;width:var(--cc-gauge);padding:0 13px;color:var(--cc-paper);
  align-items:center;justify-content:space-between;gap:8px;font-size:16px;
  border:1px solid #fffae43d;
}
${root} .cc-clock span{font-size:11px;font-weight:860;letter-spacing:.044em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${root} .cc-clock b{color:#ffe27d;font-variant-numeric:tabular-nums;font-weight:865;line-height:1.1}
${root}[data-mode=play] #progress{
  width:var(--cc-gauge);max-width:var(--cc-gauge);top:calc(var(--top) + 39px);height:7px;
  left:50%;transform:translateX(-50%) skew(-11deg);border-radius:2px;box-shadow:0 1px 5px #0006;
  background:#11182bc9;outline:1px solid #fff3;
}
${root} #progress i{background:linear-gradient(90deg,#ffae38,#fff487)}
${root} #progress:after{
  content:"";position:absolute;inset:0;
  background:repeating-conic-gradient(#101626 0 25%,#fff5ce 0 50%) right/8px 8px no-repeat,
    linear-gradient(to right,transparent 33%,#fffae7ad 33%,#fffae7ad 34%,transparent 34%,transparent 66.3%,#fffae7ad 66.3%,#fffae7ad 67.3%,transparent 67.3%)
}
${root} #pad button{font-weight:805;background:linear-gradient(160deg,#17263eac,#101429cc);box-shadow:0 2px #08162688;border:1px solid #fff6;backdrop-filter:none;border-radius:16px}
${root} #pad .main-pedal{color:#1b1721;border:1px solid #ffefad;background:var(--cc-gold);box-shadow:0 3px #f8853b}
${root} #pad button[data-held]{color:#10202c;background:#85ffe4;box-shadow:0 3px #077d96}
${root} #pad #stick{background:none;box-shadow:none;border:0}
${root} #pad #stick:before{background:#1218325c;border:1px solid #fff8;box-shadow:inset 0 0 0 7px #ffffff18}
${root} #pad #stick i{background:radial-gradient(circle at 35% 18%,#fff,#ffeac0 73%);box-shadow:0 3px 8px #0005;border:1px solid #fff6}
${root} #pad #stick[data-held] i{background:var(--cc-blue)}
${root}[data-mode=play] .coop-rail{background:linear-gradient(100deg,#151b30,#101526 48%,#151b30);border-color:#fff2}
${root}[data-mode=play] .coop-rail #hint{font-weight:700;color:#fff6dd}
${root} .coop-rail .sync{color:var(--cc-blue)}
@media(min-width:1020px) and (pointer:fine){
  ${root}[data-cc-view=chase] #pad{justify-content:flex-end;align-items:center;gap:8px;bottom:22px}
  ${root}[data-cc-view=chase] #pad #stick{min-width:72px;width:72px;height:47px;min-height:47px}
  ${root}[data-cc-view=chase] #pad #stick:before{
    content:"‹　›";display:grid;place-items:center;inset:0;color:white;background:#10172abe;
    font:850 23px/1 Arial;border-radius:13px;border:1px solid #ffffff5c;box-shadow:none;transform:none;
  }
  ${root}[data-cc-view=chase] #stick i{width:24px;height:24px;opacity:.76}
  ${root}[data-cc-view=chase] #pad .throttle{display:flex;gap:5px}
  ${root}[data-cc-view=chase] #pad .throttle button{height:47px;min-width:44px}
  ${root} #pad .pedals button{border-radius:12px}
  ${root} #pad .pedals button:before{font:800 10px/1.1 ui-monospace,monospace;color:inherit;letter-spacing:0}
}
@media(min-width:711px) and (max-width:1019px){
  ${root} #stats>div{min-width:63px;padding-inline:8px}
  ${root}[data-mode=play] #fav-game,${root}[data-mode=play] #report-issue{display:none}
  ${root}[data-mode=play] .cc-clock{padding:0 8px;gap:4px;font-size:14px}
  ${root} .cc-clock span{font-size:9px;letter-spacing:.02em}
  ${root}[data-mode=play] .cc-clock,${root}[data-mode=play] #progress{left:54%}
}
@media(max-width:710px){
  ${root}[data-mode=play] #stats{flex:1;margin:0}
  ${root} #stats>div{min-width:0;padding:5px 6px;flex:1}
  ${root} #stats>div:nth-child(2){flex:1.13}
  ${root} #stats b{font-size:14px;letter-spacing:-.021em}
  ${root} #stats small{font-size:8px;letter-spacing:.075em}
  ${root}[data-mode=play] .cc-clock{font-size:13px;top:calc(var(--top) + 50px);padding:0 8px;height:24px;width:161px;gap:4px}
  ${root} .cc-clock span{font-size:9px;letter-spacing:.016em}
  ${root}[data-mode=play] #progress{top:calc(var(--top) + 77px);width:161px;height:4px}
  ${root}[data-mode=play] .coop-rail #hint{font-size:12px}
}
@media(max-width:357px){
  ${root} #stats>div{padding-inline:3px}
  ${root} #stats b{font-size:12px}
}
@media(max-height:500px) and (orientation:landscape) and (max-width:710px){
  ${root}[data-mode=play] .cc-clock{display:none}
  ${root}[data-mode=play] #progress{top:calc(var(--top) + 47px);height:4px}
}
`;
