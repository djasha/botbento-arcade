const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-WF93_cMp.js","./three.module-CCWGsFj5.js","./rolldown-runtime-P3Pd_6ND.js","./GLTFLoader-0kuYAQWK.js"])))=>i.map(i=>d[i]);
import{C as e,E as t,S as n,T as r,_ as i,a,b as o,c as s,d as c,f as l,g as u,h as d,i as f,l as p,n as m,o as h,p as g,r as _,s as v,t as y,u as b,v as x,w as S}from"./index-D0TtIoW4.js";var C=`./artifacts/manifest.json`,w=`./sources/arcade.zip`,T=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],E=(e,t,n,r=`soft`)=>`<a class="button `+r+`" href="`+e+`">`+f(n,t)+`</a>`;function D(e,t,n,r){return`<button class="assetcard" data-model="`+r+`"><div class="assetimg"><img loading="lazy" alt="" src="`+e+`">`+s(`box`,22)+`</div><b>`+t+`</b><small>`+n+`</small></button>`}function O(){let c=o;document.body.className=`gallery`;let l=t.map(e=>D(`./covers/`+e.id+`-model.webp`,e.assetName,e.title+` · View in 3D`,e.id)).join(``);a.innerHTML=`
  <div class="wrap">
    <header>${h}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${r}">Source ${s(`external`,15)}</a></nav>
      <button class="button soft share-page" id="share">${f(`share`,`Share`)}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${c.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${p(`back`,`Previous game`,`previous`)}${p(`next`,`Next game`,`next`)}</div>
      </div>
      <div class="rail" aria-label="Choose a game">${t.map(e=>`
        <button type="button" class="railitem" aria-label="Feature ${e.title}" aria-pressed="false" data-world="${e.id}">
          <img src="${e.cover}" alt=""><div><b>${e.title}</b><small>${e.genre}</small></div>
        </button>`).join(``)}</div>
    </section>
    <div id="about"></div>
    <section id="models">
      <div class="sectionhead"><div><div class="kicker">Asset library</div><h2>Take a closer look</h2></div>
      <p>Rotate a model, download the GLB or take it into your next project.</p></div>
      <div class="assetgrid">${l}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(e=>`<button class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+k(e)+`<span>`+e+` openings</span></button>`).join(``)}</div></div>
    </section>
    <section class="files"><div><h3>Build your own edition</h3><p>Get all ${t.length} projects, models, tests and hosting instructions under the MIT license.</p></div>
    <div class="actions">${E(w,`Project ZIP`,`download`,`bright`)}${E(C,`For bots`,`external`)}</div></section>
    <footer>${h}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${s(`external`,16)}</a><a href="${r}/blob/main/LICENSE">License</a></div></footer>
  </div>`;function u(t){c=t;let r=m(`.vista`);r.src=t.cover,r.alt=t.assetName+` in `+t.title;let a=i(d(),t,`standard`);document.documentElement.style.setProperty(`--tone`,t.accent),m(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${t.genre} ${a?`<span>Best `+e(a)+`</span>`:``}</div>
      <h1>${t.title}</h1><p>${t.intro}</p>
      <div class="actions">${E(n(t),`Play now`,`play`,`bright`)}<button class="button glass" id="remix">${f(`mix`,`Remix`)}</button></div>`,m(`#remix`).onclick=()=>M(t),_(`.railitem`).forEach(e=>e.setAttribute(`aria-pressed`,String(e.dataset.world===t.id))),m(`#about`).innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${t.title}</div><p>${t.description}</p>
      <small>By ${t.creator} · ${t.models.join(` + `)}</small></div>
      <div class="facts"><button class="button soft" id="how">${f(`help`,`How to play`)}</button>
      <a class="button text" href="${t.project}">Project in BotBento ${s(`external`,17)}</a></div>`,m(`#how`).onclick=()=>A(t)}u(c),_(`.railitem`).forEach((e,n)=>e.onclick=()=>u(t[n]));let v=e=>u(t[(t.indexOf(c)+e+t.length)%t.length]);m(`#previous`).onclick=()=>v(-1),m(`#next`).onclick=()=>v(1),m(`#share`).onclick=()=>g(`./`,`BotBento Arcade`,`Play `+t.length+` 3D games and remix the models.`),_(`[data-model]`).forEach(e=>e.onclick=()=>j(e.dataset.model));function y(){let e=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];e&&(t.some(t=>t.id===e)||[`iris`,`iris-six`].includes(e))&&j(e),location.hash===`#models`&&requestAnimationFrame(()=>m(`#models`)?.scrollIntoView())}window.addEventListener(`hashchange`,y),y()}function k(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function A(e){c(e.title,b(e)+`<div class="actions">`+E(n(e),`Play now`,`play`,`bright`)+`<button class="button soft" id="share-game">`+f(`share`,`Share game`)+`</button></div>`,`How to play`),m(`#share-game`).onclick=()=>g(n(e),e.title,e.objective)}async function j(e){let r=t.find(t=>t.id===e),i=r?.model??`./models/`+e+`.glb`,a=r?.assetName??`Signal lens · `+(e===`iris`?8:6)+` openings`,o,d=!1,h=!l;c(a,`
    <div id="view"><canvas aria-label="3D preview of ${a}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${p(`replay`,`Reset camera`,`reset-view`)}${p(h?`pause`:`play`,h?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${r?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`}</p>
    <div class="actions"><a href="${i}" class="button bright" download>${f(`download`,`Save GLB`)}</a>${r?`<button id="asset-remix" class="button soft">`+f(`mix`,`Remix game`)+`</button>`:`<a class="button soft" download href="`+i.replace(`.glb`,`.sculta`)+`">Sculta source</a><a class="button soft" download href="`+i.replace(`.glb`,`.stl`)+`">STL</a>`}
    ${p(`share`,`Share this model`,`share-model`)}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${f(`copy`,`Copy GLB link`)}</button>${r?E(r.source,`View project files`,`external`,`text`):E(n(t[3]),`Play Breakwater`,`play`,`text`)}</div></details>
  `,`3D model`,()=>{d=!0,o?.dispose(),location.hash===`#asset-`+e&&history.replaceState(null,``,`./#models`)});let _=m(`#view canvas`);m(`#share-model`).onclick=()=>g(`./#asset-`+e,a,`Open this reusable 3D model in BotBento Arcade.`),m(`#model-link`).onclick=()=>v(new URL(i,document.baseURI).href,`Model link copied`),r&&(m(`#asset-remix`).onclick=()=>M(r)),m(`#reset-view`).onclick=()=>o?.reset(),m(`#spin`).onclick=e=>{h=!h,o?.setSpin(h);let t=e.currentTarget;t.title=h?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=s(h?`pause`:`play`)};try{let{mountViewer:t}=await y(async()=>{let{mountViewer:e}=await import(`./viewer-WF93_cMp.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3]),import.meta.url);if(d)return;if(o=await t(_,i,{reducedMotion:l}),d){o.dispose();return}o.setSpin(h),m(`#save-view`).hidden=!1,m(`#save-view`).onclick=()=>{let t=o.snapshot();if(!t)return u(`Try again when the model is visible`);let n=document.createElement(`a`);n.download=e+`-view.png`,n.href=t,n.click()},m(`#asset-status`).hidden=!0}catch{d||(m(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,m(`.viewbuttons`).hidden=!0)}}function M(e,t={}){if(e.id===`lantern`){location.assign(n(e)+`#create`);return}let r={accent:t.accent||e.accent,difficulty:t.difficulty||`standard`},i=[[e.accent,e.paint],...T.slice(0,3)],a=[{title:`Which finish do you like?`,key:`accent`,options:i.map(([t,n])=>[t,n,t===e.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function o(t){if(t>=a.length){l();return}let n=a[t],i=n.key===`accent`;c(n.title,`
      <img class="remix-cover" src="${e.cover}" alt="${e.title} game scene">
      <div class="picks ${i?`paints`:``}">${n.options.map(([e,t,n],r)=>`
        <button class="pick" data-value="${e}">${i?`<span class="chip" style="background:`+e+`"></span>`:``}
        <span><b>${t}</b>${r===0?`<em>Recommended</em>`:``}${n?`<small>`+n+`</small>`:``}</span>${s(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${t?`<button class="button text" id="go-back">`+f(`back`,`Back`)+`</button>`:``}
        <button class="button text" id="defaults">Choose for me ${s(`next`,16)}</button></div>
    `,`Remix `+e.title+` · `+(t+1)+` of 2`),_(`.pick`).forEach(e=>e.onclick=()=>{r[n.key]=e.dataset.value,o(t+1)}),t&&(m(`#go-back`).onclick=()=>o(t-1)),m(`#defaults`).onclick=()=>{for(let e of a.slice(t))r[e.key]=e.options[0][0];l()}}function l(){let t=n(e,r),a=i.find(([e])=>e===r.accent)?.[1]??r.accent;c(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${r.accent}"></span>${a} · ${S(r.difficulty)}</div>
      <div class="actions">${E(t,`Play my edition`,`play`,`bright`)}
        <button id="share-edition" class="button soft">${f(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>Copy your choices, clone the project brief in BotBento, then paste your choices in the new chat. Your bot can work from the included project files.</p>
      <div class="actions"><button class="button soft" id="copy-choices">${f(`copy`,`Copy choices`)}</button>
        ${E(e.project+`/fork`,`Clone in BotBento`,`external`,`text`)}</div>
      <button class="button text" id="edit">${f(`back`,`Change choices`)}</button>`,`Remix `+e.title),m(`#share-edition`).onclick=()=>g(t,e.title,`Play my edition of `+e.title),m(`#copy-choices`).onclick=()=>v(x(e,r,document.baseURI),`Choices copied`),m(`#edit`).onclick=()=>o(0)}o(0)}export{M as remix,O as showGallery};