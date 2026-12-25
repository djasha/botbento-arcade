import { iconBtn } from "./icons.js";
import { padBadge, padTriggers } from "./gamepad.js";
export const app = document.getElementById("app");
export const sheet = document.getElementById("sheet");
export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const $ = selector => document.querySelector(selector);
export const $$ = selector => Array.from(document.querySelectorAll(selector));
export { brand } from "./brand.js";

export { icon, iconBtn, action } from "./icons.js";
let timer;
export function toast(message){
  const t=sheet.open?$("#dialog-toast"):$("#toast");
  t.textContent=message;
  t.hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>t.hidden=true,3000);
}
export async function copy(text,done="Copied"){
  try { await navigator.clipboard.writeText(text);toast(done);return true; }
  catch {
    const field=document.createElement("textarea");
    field.value=text;
    const root=sheet.open?sheet:document.body;
    root.append(field);
    field.select();
    let ok=false;
    try{ok=document.execCommand("copy")}catch{}
    field.remove();
    if(ok)toast(done);
    else window.prompt("Copy this text",text);
    return ok;
  }
}
export async function share(path,title,text){
  const url=new URL(path,document.baseURI).href;
  if(navigator.share){
    try {await navigator.share({url,title,text}); return;}
    catch(e) {if(e.name==="AbortError")return;}
  }
  await copy(url,"Link copied");
}
// The WebView may have no physical keyboard. Keep Join and the ordinary
// form validation in charge, including after typing the last character.
function roomKeys(form) {
  const field=form.querySelector("input"), join=form.querySelector("button");
  const keys=document.createElement("div");
  keys.className="room-keys";
  keys.setAttribute("role","group");
  keys.setAttribute("aria-label","Room code keyboard");
  for(const key of "ABCDEFGHJKMNPQRSTUVWXYZ23456789⌫"){
    const button=document.createElement("button");
    button.type="button";
    button.textContent=key;
    if(key==="⌫")button.setAttribute("aria-label","Delete last character");
    button.onclick=()=>{
      if(field.readOnly)return;
      const code=field.value.replace(/[ -]/g,"").toUpperCase();
      field.value=key==="⌫"?code.slice(0,-1):(code+key).slice(0,6);
      field.dispatchEvent(new Event("input",{bubbles:true}));
      if(field.value.length===6)join.focus();
    };
    keys.append(button);
  }
  field.addEventListener("click",()=>{
    if(document.documentElement.dataset.inputMode==="gamepad")keys.firstElementChild.focus();
  });
  form.append(keys);
}

let dispose;
export function modal(title,body,eyebrow="BotBento Arcade",onClose) {
  dispose?.();
  sheet.innerHTML='<div class="sheetinner"><div class="sheethead"><div><div class="kicker">'+eyebrow+'</div><h2 id="sheet-title">'+title+'</h2></div>'+iconBtn("close","Close","close")+'</div>'+body+'</div>';
  const form=sheet.querySelector(".join-code");
  if(form && document.body.classList.contains("game"))roomKeys(form);
  const notice=document.createElement("div");
  notice.id="dialog-toast";
  notice.setAttribute("role","status");
  notice.hidden=true;
  sheet.append(notice);
  $("#toast").hidden=true;
  dispose=onClose;
  if(!sheet.open)sheet.showModal();
  sheet.scrollTop=0;
  $("#close").onclick=()=>sheet.close();
  sheet.querySelector("button")?.focus({preventScroll:true});
}
sheet.addEventListener("close",()=>{dispose?.();dispose=null;sheet.innerHTML=""});
sheet.addEventListener("click",e=>{if(e.target===sheet)sheet.close()});
// These games steer with the left stick alone, so their triggers are free to act.
export { padTriggers };
const padKey = (name,family) => '<kbd style="padding:3px 8px;font-size:12px">'+padBadge(name,family)+'</kbd>';
/** What each controller button does in this game, as [buttons, label]. */
export function padControls(g) {
  const drive=padTriggers(g)==="drive";
  return [[["move","dpad"],"Move"],...(drive?[[["rt"],"Speed up"],[["lt"],"Slow down"]]:[]),
    [drive?["a","rb"]:["a","rt"],g.action],[drive?["b","lb"]:["b","lt"],g.alt],[["start"],"Pause"]];
}
/** One quiet line for the launch and pause screens. */
export function padHint(list,family) {
  return list.map(([names,label])=>'<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap">'+names.map(n=>padKey(n,family)).join("")+label+'</span>').join(" ");
}
export function instructions(g,family) {
  const pad=family?'<h3>Controller</h3><div class="controls">'+padControls(g).map(([names,label])=>
    '<div><span style="display:flex;gap:5px">'+names.map(n=>padKey(n,family)).join("")+'</span><span>'+label+'</span></div>').join("")+'</div><h3>Keyboard</h3>':"";
  return '<p>'+g.objective+'</p>'+pad+'<div class="controls">'+g.controls.map(c=>'<div><kbd>'+c.keys+'</kbd><span>'+c.label+'</span></div>').join("")+'</div><h3>Scoring</h3><p>'+g.scoring+'</p>';
}
export function store(){
  try{return window.localStorage}catch{return null}
}
