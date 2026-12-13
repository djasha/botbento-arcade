const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-1yNM6WdN.js","./three.module-sRd9P9T4.js","./rolldown-runtime-P3Pd_6ND.js","./GLTFLoader-BgrM_Adz.js"])))=>i.map(i=>d[i]);
import{C as e,S as t,_ as n,a as r,b as i,c as a,d as o,f as s,h as c,i as l,l as u,n as d,o as f,p,r as m,s as h,t as g,u as _,v,x as y,y as b}from"./index-DuHjF-2c.js";var x=`./artifacts/manifest.json`,S=`./sources/arcade.zip`,C=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],w=(e,t,n,r=`soft`)=>`<a class="button `+r+`" href="`+e+`">`+l(n,t)+`</a>`;function T(e,t,n,r){return`<button class="assetcard" data-model="`+r+`"><div class="assetimg"><img loading="lazy" alt="" src="`+e+`">`+a(`box`,22)+`</div><b>`+t+`</b><small>`+n+`</small></button>`}function E(){let t=b[0];document.body.className=`gallery`;let o=b.map(e=>T(e.cover,e.assetName,e.title+` · View in 3D`,e.id)).join(``);r.innerHTML=`
  <div class="wrap">
    <header>${f}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${e}">Source ${a(`external`,15)}</a></nav>
      <button class="button soft share-page" id="share">${l(`share`,`Share`)}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${t.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${u(`back`,`Previous game`,`previous`)}${u(`next`,`Next game`,`next`)}</div>
      </div>
      <div class="rail" aria-label="Choose a game">${b.map(e=>`
        <button type="button" class="railitem" aria-label="Feature ${e.title}" aria-pressed="false" data-world="${e.id}">
          <img src="${e.cover}" alt=""><div><b>${e.title}</b><small>${e.genre}</small></div>
        </button>`).join(``)}</div>
    </section>
    <div id="about"></div>
    <section id="models">
      <div class="sectionhead"><div><div class="kicker">Asset library</div><h2>Take a closer look</h2></div>
      <p>Rotate a model, download the GLB or take it into your next project.</p></div>
      <div class="assetgrid">${o}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(e=>`<button class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+D(e)+`<span>`+e+` openings</span></button>`).join(``)}</div></div>
    </section>
    <section class="files"><div><h3>Build your own edition</h3><p>Get all four projects, models, tests and hosting instructions under the MIT license.</p></div>
    <div class="actions">${w(S,`Project ZIP`,`download`,`bright`)}${w(x,`For bots`,`external`)}</div></section>
    <footer>${f}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${a(`external`,16)}</a><a href="${e}/blob/main/LICENSE">License</a></div></footer>
  </div>`;function s(e){t=e;let r=d(`.vista`);r.src=e.cover,r.alt=e.assetName+` in `+e.title;let o=n(c(),e,`standard`);document.documentElement.style.setProperty(`--tone`,e.accent),d(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${e.genre} ${o?`<span>Best `+y(o)+`</span>`:``}</div>
      <h1>${e.title}</h1><p>${e.intro}</p>
      <div class="actions">${w(i(e),`Play now`,`play`,`bright`)}<button class="button glass" id="remix">${l(`mix`,`Remix`)}</button></div>`,d(`#remix`).onclick=()=>A(e),m(`.railitem`).forEach(t=>t.setAttribute(`aria-pressed`,String(t.dataset.world===e.id))),d(`#about`).innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${e.title}</div><p>${e.description}</p></div>
      <div class="facts"><button class="button soft" id="how">${l(`help`,`How to play`)}</button>
      <a class="button text" href="${e.project}">Project in BotBento ${a(`external`,17)}</a></div>`,d(`#how`).onclick=()=>O(e)}s(t),m(`.railitem`).forEach((e,t)=>e.onclick=()=>s(b[t]));let h=e=>s(b[(b.indexOf(t)+e+b.length)%b.length]);d(`#previous`).onclick=()=>h(-1),d(`#next`).onclick=()=>h(1),d(`#share`).onclick=()=>p(`./`,`BotBento Arcade`,`Play four 3D games and remix the models.`),m(`[data-model]`).forEach(e=>e.onclick=()=>k(e.dataset.model));let g=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];g&&(b.some(e=>e.id===g)||[`iris`,`iris-six`].includes(g))&&k(g)}function D(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function O(e){o(e.title,_(e)+`<div class="actions">`+w(i(e),`Play now`,`play`,`bright`)+`<button class="button soft" id="share-game">`+l(`share`,`Share game`)+`</button></div>`,`How to play`),d(`#share-game`).onclick=()=>p(i(e),e.title,e.objective)}async function k(e){let t=b.find(t=>t.id===e),n=t?.model??`./models/`+e+`.glb`,r=t?.assetName??`Signal lens · `+(e===`iris`?8:6)+` openings`,c,f=!1,m=!s;o(r,`
    <div id="view"><canvas aria-label="3D preview of ${r}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${u(`replay`,`Reset camera`,`reset-view`)}${u(m?`pause`:`play`,m?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom.</p>
    <p>${t?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`}</p>
    <div class="actions"><a href="${n}" class="button bright" download>${l(`download`,`Save GLB`)}</a>${t?`<button id="asset-remix" class="button soft">`+l(`mix`,`Remix game`)+`</button>`:`<a class="button soft" download href="`+n.replace(`.glb`,`.sculta`)+`">Sculta source</a><a class="button soft" download href="`+n.replace(`.glb`,`.stl`)+`">STL</a>`}
    ${u(`share`,`Share this model`,`share-model`)}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${l(`copy`,`Copy GLB link`)}</button>${t?w(t.source,`View project files`,`external`,`text`):w(i(b[3]),`Play Breakwater`,`play`,`text`)}</div></details>
  `,`3D model`,()=>{f=!0,c?.dispose(),location.hash===`#asset-`+e&&history.replaceState(null,``,`./#models`)});let _=d(`#view canvas`);d(`#share-model`).onclick=()=>p(`./#asset-`+e,r,`Open this reusable 3D model in BotBento Arcade.`),d(`#model-link`).onclick=()=>h(new URL(n,document.baseURI).href,`Model link copied`),t&&(d(`#asset-remix`).onclick=()=>A(t)),d(`#reset-view`).onclick=()=>c?.reset(),d(`#spin`).onclick=e=>{m=!m,c?.setSpin(m);let t=e.currentTarget;t.title=m?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=a(m?`pause`:`play`)};try{let{mountViewer:e}=await g(async()=>{let{mountViewer:e}=await import(`./viewer-1yNM6WdN.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3]),import.meta.url);if(f)return;if(c=await e(_,n,{reducedMotion:s}),f){c.dispose();return}c.setSpin(m),d(`#asset-status`).hidden=!0}catch{f||(d(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,d(`.viewbuttons`).hidden=!0)}}function A(e,n={}){let r={accent:n.accent||e.accent,difficulty:n.difficulty||`standard`},s=[[e.accent,e.paint],...C.slice(0,3)],c=[{title:`Which finish do you like?`,key:`accent`,options:s.map(([t,n])=>[t,n,t===e.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function u(t){if(t>=c.length){f();return}let n=c[t],i=n.key===`accent`;o(n.title,`
      <img class="remix-cover" src="${e.cover}" alt="${e.title} game scene">
      <div class="picks ${i?`paints`:``}">${n.options.map(([e,t,n],r)=>`
        <button class="pick" data-value="${e}">${i?`<span class="chip" style="background:`+e+`"></span>`:``}
        <span><b>${t}</b>${r===0?`<em>Recommended</em>`:``}${n?`<small>`+n+`</small>`:``}</span>${a(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${t?`<button class="button text" id="go-back">`+l(`back`,`Back`)+`</button>`:``}
        <button class="button text" id="defaults">Choose for me ${a(`next`,16)}</button></div>
    `,`Remix `+e.title+` · `+(t+1)+` of 2`),m(`.pick`).forEach(e=>e.onclick=()=>{r[n.key]=e.dataset.value,u(t+1)}),t&&(d(`#go-back`).onclick=()=>u(t-1)),d(`#defaults`).onclick=()=>{for(let e of c.slice(t))r[e.key]=e.options[0][0];f()}}function f(){let n=i(e,r),a=s.find(([e])=>e===r.accent)?.[1]??r.accent;o(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${r.accent}"></span>${a} · ${t(r.difficulty)}</div>
      <div class="actions">${w(n,`Play my edition`,`play`,`bright`)}
        <button id="share-edition" class="button soft">${l(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>Copy your choices, clone the project brief in BotBento, then paste your choices in the new chat. Your bot can work from the included project files.</p>
      <div class="actions"><button class="button soft" id="copy-choices">${l(`copy`,`Copy choices`)}</button>
        ${w(e.project+`/fork`,`Clone in BotBento`,`external`,`text`)}</div>
      <button class="button text" id="edit">${l(`back`,`Change choices`)}</button>`,`Remix `+e.title),d(`#share-edition`).onclick=()=>p(n,e.title,`Play my edition of `+e.title),d(`#copy-choices`).onclick=()=>h(v(e,r,document.baseURI),`Choices copied`),d(`#edit`).onclick=()=>u(0)}u(0)}export{A as remix,E as showGallery};