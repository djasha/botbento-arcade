import { iconBtn } from "./icons.js";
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
let dispose;
export function modal(title,body,eyebrow="BotBento Arcade",onClose) {
  dispose?.();
  sheet.innerHTML='<div class="sheetinner"><div class="sheethead"><div><div class="kicker">'+eyebrow+'</div><h2 id="sheet-title">'+title+'</h2></div>'+iconBtn("close","Close","close")+'</div>'+body+'</div>';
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
export function instructions(g) {
  return '<p>'+g.objective+'</p><div class="controls">'+g.controls.map(c=>'<div><kbd>'+c.keys+'</kbd><span>'+c.label+'</span></div>').join("")+'</div><h3>Scoring</h3><p>'+g.scoring+'</p>';
}
export function store(){
  try{return window.localStorage}catch{return null}
}
