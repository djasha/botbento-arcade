export const app = document.getElementById("app");
export const sheet = document.getElementById("sheet");
export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const $ = selector => document.querySelector(selector);
export const $$ = selector => Array.from(document.querySelectorAll(selector));
export const brand = '<a class="brand" href="./" aria-label="BotBento Arcade home"><img src="./favicon.svg" width="30" height="30" alt="">BotBento <span>Arcade</span></a>';

const symbols={
  play:'<path d="M6 4.6q0-1.6 1.4-.8L21 11.3q1 .7 0 1.4L7.4 20.2Q6 21 6 19.4Z" fill="currentColor" stroke="none"/>',
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  next:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  external:'<path d="M6 18 18 6M7 6h11v11"/>',
  share:'<path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 11H4v8q0 2 2 2h12q2 0 2-2v-8h-1"/>',
  download:'<path d="M4 17v2q0 2 2 2h12q2 0 2-2v-2M12 3v12m-5-5 5 5 5-5"/>',
  box:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
  mix:'<circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/><path d="M3 7h3m6 0h9M3 17h9m6 0h3"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  pause:'<path d="M8.5 5v14m7-14v14" stroke-width="4"/>',
  wide:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12"/>',
  muted:'<path d="M3 9h4l5-4v14l-5-4H3zm13 1 5 5m-5 0 5-5"/>',
  help:'<circle cx="12" cy="12" r="9.4"/><path d="M9.3 9a2.75 2.75 0 1 1 4.3 2.25L12 12.6V14m0 3v.1"/>',
  replay:'<path d="M3 4v6h6M3 10a9 9 0 1 1 1.4 7"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  copy:'<rect width="13" height="13" x="8" y="8" rx="3"/><path d="M4 15H3V6q0-3 3-3h9v1"/>',
};
export const icon = (name,size=19) => '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+symbols[name]+'</svg>';
export const iconBtn = (name,label,id) => '<button id="'+id+'" type="button" class="round" title="'+label+'" aria-label="'+label+'">'+icon(name)+'</button>';
export const action=(name,label)=>icon(name)+'<span>'+label+'</span>';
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
