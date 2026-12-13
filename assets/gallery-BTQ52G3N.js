const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-B9DVhwn1.js","./three.module-sRd9P9T4.js","./rolldown-runtime-P3Pd_6ND.js","./GLTFLoader-BgrM_Adz.js"])))=>i.map(i=>d[i]);
import{C as e,S as t,_ as n,a as r,c as i,d as a,f as o,g as s,h as c,i as l,l as u,n as d,o as f,p,r as m,s as h,t as g,u as _,v,w as y,x as b,y as x}from"./index-Behj2wrF.js";var S=`./artifacts/manifest.json`,C=`./sources/arcade.zip`,w=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],T=(e,t,n,r=`soft`)=>`<a class="button `+r+`" href="`+e+`">`+l(n,t)+`</a>`;function E(e,t,n,r){return`<button class="assetcard" data-model="`+r+`"><div class="assetimg"><img loading="lazy" alt="" src="`+e+`">`+i(`box`,22)+`</div><b>`+t+`</b><small>`+n+`</small></button>`}function D(){let e=x[0];document.body.className=`gallery`;let a=x.map(e=>E(`./covers/`+e.id+`-model.webp`,e.assetName,e.title+` · View in 3D`,e.id)).join(``);r.innerHTML=`
  <div class="wrap">
    <header>${f}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${y}">Source ${i(`external`,15)}</a></nav>
      <button class="button soft share-page" id="share">${l(`share`,`Share`)}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${e.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${u(`back`,`Previous game`,`previous`)}${u(`next`,`Next game`,`next`)}</div>
      </div>
      <div class="rail" aria-label="Choose a game">${x.map(e=>`
        <button type="button" class="railitem" aria-label="Feature ${e.title}" aria-pressed="false" data-world="${e.id}">
          <img src="${e.cover}" alt=""><div><b>${e.title}</b><small>${e.genre}</small></div>
        </button>`).join(``)}</div>
    </section>
    <div id="about"></div>
    <section id="models">
      <div class="sectionhead"><div><div class="kicker">Asset library</div><h2>Take a closer look</h2></div>
      <p>Rotate a model, download the GLB or take it into your next project.</p></div>
      <div class="assetgrid">${a}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(e=>`<button class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+O(e)+`<span>`+e+` openings</span></button>`).join(``)}</div></div>
    </section>
    <section class="files"><div><h3>Build your own edition</h3><p>Get all four projects, models, tests and hosting instructions under the MIT license.</p></div>
    <div class="actions">${T(C,`Project ZIP`,`download`,`bright`)}${T(S,`For bots`,`external`)}</div></section>
    <footer>${f}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${i(`external`,16)}</a><a href="${y}/blob/main/LICENSE">License</a></div></footer>
  </div>`;function o(r){e=r;let a=d(`.vista`);a.src=r.cover,a.alt=r.assetName+` in `+r.title;let o=n(c(),r,`standard`);document.documentElement.style.setProperty(`--tone`,r.accent),d(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${r.genre} ${o?`<span>Best `+t(o)+`</span>`:``}</div>
      <h1>${r.title}</h1><p>${r.intro}</p>
      <div class="actions">${T(b(r),`Play now`,`play`,`bright`)}<button class="button glass" id="remix">${l(`mix`,`Remix`)}</button></div>`,d(`#remix`).onclick=()=>j(r),m(`.railitem`).forEach(e=>e.setAttribute(`aria-pressed`,String(e.dataset.world===r.id))),d(`#about`).innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${r.title}</div><p>${r.description}</p></div>
      <div class="facts"><button class="button soft" id="how">${l(`help`,`How to play`)}</button>
      <a class="button text" href="${r.project}">Project in BotBento ${i(`external`,17)}</a></div>`,d(`#how`).onclick=()=>k(r)}o(e),m(`.railitem`).forEach((e,t)=>e.onclick=()=>o(x[t]));let s=t=>o(x[(x.indexOf(e)+t+x.length)%x.length]);d(`#previous`).onclick=()=>s(-1),d(`#next`).onclick=()=>s(1),d(`#share`).onclick=()=>p(`./`,`BotBento Arcade`,`Play four 3D games and remix the models.`),m(`[data-model]`).forEach(e=>e.onclick=()=>A(e.dataset.model));function h(){let e=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];e&&(x.some(t=>t.id===e)||[`iris`,`iris-six`].includes(e))&&A(e),location.hash===`#models`&&requestAnimationFrame(()=>d(`#models`)?.scrollIntoView())}window.addEventListener(`hashchange`,h),h()}function O(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function k(e){a(e.title,_(e)+`<div class="actions">`+T(b(e),`Play now`,`play`,`bright`)+`<button class="button soft" id="share-game">`+l(`share`,`Share game`)+`</button></div>`,`How to play`),d(`#share-game`).onclick=()=>p(b(e),e.title,e.objective)}async function A(e){let t=x.find(t=>t.id===e),n=t?.model??`./models/`+e+`.glb`,r=t?.assetName??`Signal lens · `+(e===`iris`?8:6)+` openings`,c,f=!1,m=!o;a(r,`
    <div id="view"><canvas aria-label="3D preview of ${r}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${u(`replay`,`Reset camera`,`reset-view`)}${u(m?`pause`:`play`,m?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${t?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`}</p>
    <div class="actions"><a href="${n}" class="button bright" download>${l(`download`,`Save GLB`)}</a>${t?`<button id="asset-remix" class="button soft">`+l(`mix`,`Remix game`)+`</button>`:`<a class="button soft" download href="`+n.replace(`.glb`,`.sculta`)+`">Sculta source</a><a class="button soft" download href="`+n.replace(`.glb`,`.stl`)+`">STL</a>`}
    ${u(`share`,`Share this model`,`share-model`)}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${l(`copy`,`Copy GLB link`)}</button>${t?T(t.source,`View project files`,`external`,`text`):T(b(x[3]),`Play Breakwater`,`play`,`text`)}</div></details>
  `,`3D model`,()=>{f=!0,c?.dispose(),location.hash===`#asset-`+e&&history.replaceState(null,``,`./#models`)});let _=d(`#view canvas`);d(`#share-model`).onclick=()=>p(`./#asset-`+e,r,`Open this reusable 3D model in BotBento Arcade.`),d(`#model-link`).onclick=()=>h(new URL(n,document.baseURI).href,`Model link copied`),t&&(d(`#asset-remix`).onclick=()=>j(t)),d(`#reset-view`).onclick=()=>c?.reset(),d(`#spin`).onclick=e=>{m=!m,c?.setSpin(m);let t=e.currentTarget;t.title=m?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=i(m?`pause`:`play`)};try{let{mountViewer:t}=await g(async()=>{let{mountViewer:e}=await import(`./viewer-B9DVhwn1.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3]),import.meta.url);if(f)return;if(c=await t(_,n,{reducedMotion:o}),f){c.dispose();return}c.setSpin(m),d(`#save-view`).hidden=!1,d(`#save-view`).onclick=()=>{let t=c.snapshot();if(!t)return s(`Try again when the model is visible`);let n=document.createElement(`a`);n.download=e+`-view.png`,n.href=t,n.click()},d(`#asset-status`).hidden=!0}catch{f||(d(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,d(`.viewbuttons`).hidden=!0)}}function j(t,n={}){let r={accent:n.accent||t.accent,difficulty:n.difficulty||`standard`},o=[[t.accent,t.paint],...w.slice(0,3)],s=[{title:`Which finish do you like?`,key:`accent`,options:o.map(([e,n])=>[e,n,e===t.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function c(e){if(e>=s.length){u();return}let n=s[e],o=n.key===`accent`;a(n.title,`
      <img class="remix-cover" src="${t.cover}" alt="${t.title} game scene">
      <div class="picks ${o?`paints`:``}">${n.options.map(([e,t,n],r)=>`
        <button class="pick" data-value="${e}">${o?`<span class="chip" style="background:`+e+`"></span>`:``}
        <span><b>${t}</b>${r===0?`<em>Recommended</em>`:``}${n?`<small>`+n+`</small>`:``}</span>${i(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${e?`<button class="button text" id="go-back">`+l(`back`,`Back`)+`</button>`:``}
        <button class="button text" id="defaults">Choose for me ${i(`next`,16)}</button></div>
    `,`Remix `+t.title+` · `+(e+1)+` of 2`),m(`.pick`).forEach(t=>t.onclick=()=>{r[n.key]=t.dataset.value,c(e+1)}),e&&(d(`#go-back`).onclick=()=>c(e-1)),d(`#defaults`).onclick=()=>{for(let t of s.slice(e))r[t.key]=t.options[0][0];u()}}function u(){let n=b(t,r),i=o.find(([e])=>e===r.accent)?.[1]??r.accent;a(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${r.accent}"></span>${i} · ${e(r.difficulty)}</div>
      <div class="actions">${T(n,`Play my edition`,`play`,`bright`)}
        <button id="share-edition" class="button soft">${l(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>Copy your choices, clone the project brief in BotBento, then paste your choices in the new chat. Your bot can work from the included project files.</p>
      <div class="actions"><button class="button soft" id="copy-choices">${l(`copy`,`Copy choices`)}</button>
        ${T(t.project+`/fork`,`Clone in BotBento`,`external`,`text`)}</div>
      <button class="button text" id="edit">${l(`back`,`Change choices`)}</button>`,`Remix `+t.title),d(`#share-edition`).onclick=()=>p(n,t.title,`Play my edition of `+t.title),d(`#copy-choices`).onclick=()=>h(v(t,r,document.baseURI),`Choices copied`),d(`#edit`).onclick=()=>c(0)}c(0)}export{j as remix,D as showGallery};