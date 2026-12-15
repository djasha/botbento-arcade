import { titles as collection, featured, levels, pretty, points, playLink, choicePrompt, best, repo, editionCode } from "./catalog.js";
import { app, sheet, icon, iconBtn, brand, action, modal, instructions, reduced, share, copy, toast, $, $$, store } from "./ui.js";

import { offerFiles } from "./exports.js";
import { inviteBotModal, buildBotInvitePrompt } from "./arena-panel.js";

const assetURL = "./artifacts/manifest.json";
const llmsURL = "./llms.txt";
const choices = [
  ["#ffc24b","Marigold"],["#49cdae","Sea glass"],["#7061ff","Iris"],["#f267aa","Rose"],
];
const actionLink = (url, what, glyph, classes="soft") => '<a class="button '+classes+'" href="'+url+'">'+action(glyph,what)+'</a>';

function assetCard(src, name, subtitle, href) {
  return '<button class="assetcard" data-model="'+href+'"><div class="assetimg"><img loading="lazy" alt="" src="'+src+'">'+icon("box",22)+'</div><b>'+name+'</b><small>'+subtitle+'</small></button>';
}
export function showGallery() {
  let focus=featured;
  document.body.className="gallery";
  const parts=collection.map(g=>assetCard("./covers/"+g.id+"-model.webp",g.assetName,g.title+" · View in 3D",g.id)).join("");
  app.innerHTML=`
  <div class="wrap">
    <header>${brand}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${repo}">Source ${icon("external",15)}</a></nav>
      <button class="button soft share-page" id="share">${action("share","Share")}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${focus.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${iconBtn("back","Previous game","previous")}${iconBtn("next","Next game","next")}</div>
      </div>
      <div class="rail" aria-label="Choose a game">${collection.map(g=>`
        <button type="button" class="railitem" aria-label="Feature ${g.title}" aria-pressed="false" data-world="${g.id}">
          <img src="${g.cover}" alt=""><div><b>${g.title}</b><small>${g.genre}</small></div>
        </button>`).join("")}</div>
    </section>
    <div id="about"></div>
    <section id="models">
      <div class="sectionhead"><div><div class="kicker">Asset library</div><h2>Take a closer look</h2></div>
      <p>Rotate a model, download the GLB or take it into your next project.</p></div>
      <div class="assetgrid">${parts}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(n=>'<button class="lens" data-model="'+(n===8?"iris":"iris-six")+'">'+lens(n)+'<span>'+n+' openings</span></button>').join("")}</div></div>
    </section>
    <section class="files"><div><h3>Build and remix any game</h3><p>Explore all ${collection.length} open-source 3D worlds, inspect the agentic catalog, or remix any title directly in BotBento under the MIT license.</p></div>
    <div class="actions">${actionLink(repo,"Browse source","external","bright")}${actionLink(assetURL,"For bots","external")}${actionLink(llmsURL,"LLMs guide","external")}</div></section>
    <footer>${brand}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${icon("external",16)}</a><a href="${repo}/blob/main/LICENSE">License</a></div></footer>
  </div>`;
  function select(g) {
    focus=g;
    const img=$(".vista");
    img.src=g.cover;
    img.alt=g.assetName+" in "+g.title;
    const saved=best(store(),g,"standard");
    document.documentElement.style.setProperty("--tone",g.accent);
    $(".hero-text").innerHTML=`
      <div class="eyeline"><i></i>${g.genre} ${saved?'<span>Best '+points(saved)+'</span>':''}</div>
      <h1>${g.title}</h1><p>${g.intro}</p>
      <div class="actions">${actionLink(playLink(g),"Play now","play","bright")}<button class="button glass" id="remix">${action("mix","Remix")}</button></div>`;
    $("#remix").onclick=()=>remix(g);
    $$(".railitem").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.world===g.id)));
    $("#about").innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${g.title}</div><p>${g.description}</p>
      <small>By ${g.creator} · ${g.models.join(" + ")}</small></div>
      <div class="facts"><button class="button soft" id="how">${action("help","How to play &amp; tips")}</button>
      ${g.id==="lantern"?"":'<a class="button soft" href="'+playLink(g)+(playLink(g).includes("?")?"&":"?")+'arena=1">Bot Arena</a><button class="button soft" id="invite-bots">Invite Bots</button>'}
      <a class="button text" href="${g.project}">Project in BotBento ${icon("external",17)}</a></div>`;
    $("#how").onclick=()=>showInstructions(g);
    if($("#invite-bots"))$("#invite-bots").onclick=()=>inviteBotModal(g);
  }
  select(focus);
  $$(".railitem").forEach((el,i)=>el.onclick=()=>select(collection[i]));
  const turn=amount=>select(collection[(collection.indexOf(focus)+amount+collection.length)%collection.length]);
  $("#previous").onclick=()=>turn(-1);
  $("#next").onclick=()=>turn(1);
  $("#share").onclick=()=>share("./","BotBento Arcade","Play "+collection.length+" 3D games and remix the models.");
  $$("[data-model]").forEach(el=>el.onclick=()=>model(el.dataset.model));
  function openHash(){
    const asset=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];
    if(asset&&(collection.some(g=>g.id===asset)||["iris","iris-six"].includes(asset)))model(asset);
    if(location.hash==="#models")requestAnimationFrame(()=>$("#models")?.scrollIntoView());
  }
  window.addEventListener("hashchange",openHash);
  openHash();
}

function lens(n) {
  const cuts=Array.from({length:n},(_,i)=>{
    const a=i/n*Math.PI*2;
    return '<circle cx="'+(50+34*Math.cos(a))+'" cy="'+(50+34*Math.sin(a))+'" r="'+(n===8?9:10.5)+'"/>';
  }).join("");
  return '<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>'+cuts+'</g></svg>';
}
export function showInstructions(g) {
  const modelUrl = g.model ? new URL(g.model, document.baseURI).href : "";
  const guideHtml = `
    <details open>
      <summary>Quick tips · How to recreate &amp; edit this game</summary>
      <ol class="recreate-tips">
        <li><b>Inspect or download the 3D asset:</b> ${g.assetName}${modelUrl ? ` (<code>MIT</code> GLB)` : ""} is ready to reuse in Sculta, Three.js, or Blender.</li>
        <li><b>Invite BotBento bots to play or test:</b> Open <b>Bot Arena</b> for instant bot matches, Bot Feedback, and JSON Session Recording — or click <b>Invite Bots</b> to send this game directly to your BotBento bot.</li>
        <li><b>Swap environments &amp; characters fast:</b> Ask your bot to search <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">BotBento Asset Library</a> for golden-hour skies, characters, and bot personalities instead of starting from scratch.</li>
      </ol>
      <div class="actions">
        <button class="button soft" id="copy-recreate">${action("copy", "Copy recreate prompt")}</button>
        ${g.id !== "lantern" ? '<button class="button soft" id="guide-invite-bots">Invite Bots</button>' : ""}
      </div>
    </details>`;
  modal(
    g.title,
    instructions(g) +
      guideHtml +
      '<div class="actions">' +
      actionLink(playLink(g), "Play now", "play", "bright") +
      '<button class="button soft" id="share-game">' +
      action("share", "Share game") +
      "</button></div>",
    "How to play & quick tips",
  );
  $("#share-game").onclick = () => share(playLink(g), g.title, g.objective);
  $("#copy-recreate").onclick = () =>
    copy(buildBotInvitePrompt(g, { mode: "recreate-edit" }), "Recreate & edit prompt copied");
  if ($("#guide-invite-bots")) $("#guide-invite-bots").onclick = () => inviteBotModal(g);
  if (g.id !== "lantern") offerFiles(g, { accent: g.accent, difficulty: "standard" });
}

async function model(id) {
  const g=collection.find(row=>row.id===id);
  const src=g?.model??("./models/"+id+".glb");
  const label=g?.assetName??"Signal lens · "+(id==="iris"?8:6)+" openings";
  let viewer,disposed=false,spin=!reduced;
  modal(label,`
    <div id="view"><canvas aria-label="3D preview of ${label}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${iconBtn("replay","Reset camera","reset-view")}${iconBtn(spin?"pause":"play",spin?"Pause rotation":"Rotate model","spin")}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${g?.assetDescription??"A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source."}</p>
    <div class="actions"><a href="${src}" class="button bright" download>${action("download","Save GLB")}</a>${g?'<button id="asset-remix" class="button soft">'+action("mix","Remix game")+'</button>':'<a class="button soft" download href="'+src.replace(".glb",".sculta")+'">Sculta source</a><a class="button soft" download href="'+src.replace(".glb",".stl")+'">STL</a>'}
    ${iconBtn("share","Share this model","share-model")}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${action("copy","Copy GLB link")}</button>${g?actionLink(g.source,"View project files","external","text"):actionLink(playLink(collection[3]),"Play Breakwater","play","text")}</div></details>
  `,"3D model",()=>{disposed=true;viewer?.dispose();if(location.hash==="#asset-"+id)history.replaceState(null,"","./#models")});
  const canvas=$("#view canvas");
  $("#share-model").onclick=()=>share("./#asset-"+id,label,"Open this reusable 3D model in BotBento Arcade.");
  $("#model-link").onclick=()=>copy(new URL(src,document.baseURI).href,"Model link copied");
  if(g)$("#asset-remix").onclick=()=>remix(g);
  $("#reset-view").onclick=()=>viewer?.reset();
  $("#spin").onclick=e=>{
    spin=!spin;
    viewer?.setSpin(spin);
    const b=e.currentTarget;
    b.title=spin?"Pause rotation":"Rotate model";
    b.setAttribute("aria-label",b.title);
    b.innerHTML=icon(spin?"pause":"play");
  };
  try {
    const {mountViewer}=await import("./viewer.js");
    if(disposed)return;
    viewer=await mountViewer(canvas,src,{reducedMotion:reduced});
    if(disposed){viewer.dispose();return}
    viewer.setSpin(spin);
    $("#save-view").hidden=false;
    $("#save-view").onclick=()=>{
      const image=viewer.snapshot();
      if(!image)return toast("Try again when the model is visible");
      const save=document.createElement("a");
      save.download=id+"-view.png";
      save.href=image;
      save.click();
    };
    $("#asset-status").hidden=true;
  } catch {
    if(!disposed){
      $("#asset-status").textContent="3D preview unavailable. The GLB is ready to download.";
      $(".viewbuttons").hidden=true;
    }
  }
}

export function remix(g,initial={},chat=null) {
  if(g.id==="lantern"){
    location.assign(playLink(g)+"#create");
    return;
  }
  const selected={accent:initial.accent||g.accent,difficulty:initial.difficulty||"standard"};
  const paints=[[g.accent,g.paint],...choices.slice(0,3)];
  const steps=[
    {title:"Which finish do you like?",key:"accent",options:paints.map(([colour,label])=>[colour,label,colour===g.accent?"The original palette fits this world.":""])},
    {title:"How should it feel?",key:"difficulty",options:[
      ["standard","Balanced","A first run with room to improve."],
      ["relaxed","Relaxed","More room to learn the course."],
      ["expert","Expert","A tighter test of your timing."],
    ]},
  ];
  function choose(i) {
    if(i>=steps.length){review();return}
    const step=steps[i],isColour=step.key==="accent";
    modal(step.title,`
      <img class="remix-cover" src="${g.cover}" alt="${g.title} game scene">
      <div class="picks ${isColour?"paints":""}">${step.options.map(([value,name,note],ix)=>`
        <button class="pick" data-value="${value}">${isColour?'<span class="chip" style="background:'+value+'"></span>':""}
        <span><b>${name}</b>${ix===0?'<em>Recommended</em>':''}${note?'<small>'+note+'</small>':''}</span>${icon("next",17)}</button>`).join("")}</div>
      <div class="actions between">${i?'<button class="button text" id="go-back">'+action("back","Back")+'</button>':""}
        <button class="button text" id="defaults">Choose for me ${icon("next",16)}</button></div>
    `,"Remix "+g.title+" · "+(i+1)+" of 2");
    $$(".pick").forEach(el=>el.onclick=()=>{selected[step.key]=el.dataset.value;choose(i+1)});
    if(i)$("#go-back").onclick=()=>choose(i-1);
    $("#defaults").onclick=()=>{
      for (const next of steps.slice(i)) selected[next.key]=next.options[0][0];
      review();
    };
  }
  function review(){
    const path=playLink(g,selected);
    const name=paints.find(([v])=>v===selected.accent)?.[1]??selected.accent;
    const keep=chat?.canEdit
      ? '<button id="keep-edition" class="button soft">'+action("external","Review in BotBento")+'</button>'
      : !chat && window.top===window
        ? '<a class="button soft" target="_blank" rel="noopener noreferrer" href="'+g.project+'/fork">'+action("external","Clone in BotBento")+'</a>'
        : "";
    modal("Your edition is ready",`
      <div class="edition"><span class="chip" style="background:${selected.accent}"></span>${name} · ${pretty(selected.difficulty)}</div>
      <div class="actions">${actionLink(path,"Play my edition","play","bright")}
        <button id="share-edition" class="button soft">${action("share","Share")}</button></div>
      <h3>Keep editing in BotBento</h3><p>${chat?.canEdit?"Take your finish and difficulty into a private project with a bot. Your saved run stays here.":keep?"Copy your choices, then paste them into your new BotBento project.":"Copy your choices to use in a BotBento chat."}</p>
      <div class="actions">${keep}<button class="button text" id="copy-choices">${action("copy","Copy choices")}</button></div>
      <button class="button text" id="change-choices">${action("back","Change choices")}</button>`,"Remix "+g.title);
    $("#share-edition").onclick=()=>share(path,g.title,"Play my edition of "+g.title);
    if($("#keep-edition"))$("#keep-edition").onclick=()=>{
      if(chat?.edition(editionCode(selected)))sheet.close();
      else toast("Return to the original chat or copy your choices.");
    };
    $("#copy-choices").onclick=()=>copy(choicePrompt(g,selected,document.baseURI),"Choices copied");
    $("#change-choices").onclick=()=>choose(0);
    if(!chat)offerFiles(g,{...selected});
  }
  choose(0);
}
