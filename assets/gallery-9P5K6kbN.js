const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-3vxyMdgY.js","./three.module-CCWGsFj5.js","./rolldown-runtime-P3Pd_6ND.js","./GLTFLoader-0kuYAQWK.js"])))=>i.map(i=>d[i]);
import{C as e,S as t,T as n,_ as r,a as i,b as a,c as o,d as s,f as c,g as l,h as u,i as d,l as f,n as p,o as m,p as h,r as g,s as _,t as v,u as y,v as b,w as x,y as S}from"./index-D48hs2k4.js";var C=`./artifacts/manifest.json`,w=`./sources/arcade.zip`,T=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],E=(e,t,n,r=`soft`)=>`<a class="button `+r+`" href="`+e+`">`+d(n,t)+`</a>`;function D(e,t,n,r){return`<button class="assetcard" data-model="`+r+`"><div class="assetimg"><img loading="lazy" alt="" src="`+e+`">`+o(`box`,22)+`</div><b>`+t+`</b><small>`+n+`</small></button>`}function O(){let s=a;document.body.className=`gallery`;let c=S.map(e=>D(`./covers/`+e.id+`-model.webp`,e.assetName,e.title+` · View in 3D`,e.id)).join(``);i.innerHTML=`
  <div class="wrap">
    <header>${m}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${n}">Source ${o(`external`,15)}</a></nav>
      <button class="button soft share-page" id="share">${d(`share`,`Share`)}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${s.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${f(`back`,`Previous game`,`previous`)}${f(`next`,`Next game`,`next`)}</div>
      </div>
      <div class="rail" aria-label="Choose a game">${S.map(e=>`
        <button type="button" class="railitem" aria-label="Feature ${e.title}" aria-pressed="false" data-world="${e.id}">
          <img src="${e.cover}" alt=""><div><b>${e.title}</b><small>${e.genre}</small></div>
        </button>`).join(``)}</div>
    </section>
    <div id="about"></div>
    <section id="models">
      <div class="sectionhead"><div><div class="kicker">Asset library</div><h2>Take a closer look</h2></div>
      <p>Rotate a model, download the GLB or take it into your next project.</p></div>
      <div class="assetgrid">${c}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(e=>`<button class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+k(e)+`<span>`+e+` openings</span></button>`).join(``)}</div></div>
    </section>
    <section class="files"><div><h3>Build your own edition</h3><p>Get all ${S.length} projects, models, tests and hosting instructions under the MIT license.</p></div>
    <div class="actions">${E(w,`Project ZIP`,`download`,`bright`)}${E(C,`For bots`,`external`)}</div></section>
    <footer>${m}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${o(`external`,16)}</a><a href="${n}/blob/main/LICENSE">License</a></div></footer>
  </div>`;function l(n){s=n;let i=p(`.vista`);i.src=n.cover,i.alt=n.assetName+` in `+n.title;let a=r(u(),n,`standard`);document.documentElement.style.setProperty(`--tone`,n.accent),p(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${n.genre} ${a?`<span>Best `+e(a)+`</span>`:``}</div>
      <h1>${n.title}</h1><p>${n.intro}</p>
      <div class="actions">${E(t(n),`Play now`,`play`,`bright`)}<button class="button glass" id="remix">${d(`mix`,`Remix`)}</button></div>`,p(`#remix`).onclick=()=>M(n),g(`.railitem`).forEach(e=>e.setAttribute(`aria-pressed`,String(e.dataset.world===n.id))),p(`#about`).innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${n.title}</div><p>${n.description}</p>
      <small>By ${n.creator} · ${n.models.join(` + `)}</small></div>
      <div class="facts"><button class="button soft" id="how">${d(`help`,`How to play`)}</button>
      <a class="button text" href="${n.project}">Project in BotBento ${o(`external`,17)}</a></div>`,p(`#how`).onclick=()=>A(n)}l(s),g(`.railitem`).forEach((e,t)=>e.onclick=()=>l(S[t]));let _=e=>l(S[(S.indexOf(s)+e+S.length)%S.length]);p(`#previous`).onclick=()=>_(-1),p(`#next`).onclick=()=>_(1),p(`#share`).onclick=()=>h(`./`,`BotBento Arcade`,`Play `+S.length+` 3D games and remix the models.`),g(`[data-model]`).forEach(e=>e.onclick=()=>j(e.dataset.model));function v(){let e=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];e&&(S.some(t=>t.id===e)||[`iris`,`iris-six`].includes(e))&&j(e),location.hash===`#models`&&requestAnimationFrame(()=>p(`#models`)?.scrollIntoView())}window.addEventListener(`hashchange`,v),v()}function k(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function A(e){s(e.title,y(e)+`<div class="actions">`+E(t(e),`Play now`,`play`,`bright`)+`<button class="button soft" id="share-game">`+d(`share`,`Share game`)+`</button></div>`,`How to play`),p(`#share-game`).onclick=()=>h(t(e),e.title,e.objective)}async function j(e){let n=S.find(t=>t.id===e),r=n?.model??`./models/`+e+`.glb`,i=n?.assetName??`Signal lens · `+(e===`iris`?8:6)+` openings`,a,u=!1,m=!c;s(i,`
    <div id="view"><canvas aria-label="3D preview of ${i}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${f(`replay`,`Reset camera`,`reset-view`)}${f(m?`pause`:`play`,m?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${n?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`}</p>
    <div class="actions"><a href="${r}" class="button bright" download>${d(`download`,`Save GLB`)}</a>${n?`<button id="asset-remix" class="button soft">`+d(`mix`,`Remix game`)+`</button>`:`<a class="button soft" download href="`+r.replace(`.glb`,`.sculta`)+`">Sculta source</a><a class="button soft" download href="`+r.replace(`.glb`,`.stl`)+`">STL</a>`}
    ${f(`share`,`Share this model`,`share-model`)}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${d(`copy`,`Copy GLB link`)}</button>${n?E(n.source,`View project files`,`external`,`text`):E(t(S[3]),`Play Breakwater`,`play`,`text`)}</div></details>
  `,`3D model`,()=>{u=!0,a?.dispose(),location.hash===`#asset-`+e&&history.replaceState(null,``,`./#models`)});let g=p(`#view canvas`);p(`#share-model`).onclick=()=>h(`./#asset-`+e,i,`Open this reusable 3D model in BotBento Arcade.`),p(`#model-link`).onclick=()=>_(new URL(r,document.baseURI).href,`Model link copied`),n&&(p(`#asset-remix`).onclick=()=>M(n)),p(`#reset-view`).onclick=()=>a?.reset(),p(`#spin`).onclick=e=>{m=!m,a?.setSpin(m);let t=e.currentTarget;t.title=m?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=o(m?`pause`:`play`)};try{let{mountViewer:t}=await v(async()=>{let{mountViewer:e}=await import(`./viewer-3vxyMdgY.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3]),import.meta.url);if(u)return;if(a=await t(g,r,{reducedMotion:c}),u){a.dispose();return}a.setSpin(m),p(`#save-view`).hidden=!1,p(`#save-view`).onclick=()=>{let t=a.snapshot();if(!t)return l(`Try again when the model is visible`);let n=document.createElement(`a`);n.download=e+`-view.png`,n.href=t,n.click()},p(`#asset-status`).hidden=!0}catch{u||(p(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,p(`.viewbuttons`).hidden=!0)}}function M(e,n={}){let r={accent:n.accent||e.accent,difficulty:n.difficulty||`standard`},i=[[e.accent,e.paint],...T.slice(0,3)],a=[{title:`Which finish do you like?`,key:`accent`,options:i.map(([t,n])=>[t,n,t===e.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function c(t){if(t>=a.length){l();return}let n=a[t],i=n.key===`accent`;s(n.title,`
      <img class="remix-cover" src="${e.cover}" alt="${e.title} game scene">
      <div class="picks ${i?`paints`:``}">${n.options.map(([e,t,n],r)=>`
        <button class="pick" data-value="${e}">${i?`<span class="chip" style="background:`+e+`"></span>`:``}
        <span><b>${t}</b>${r===0?`<em>Recommended</em>`:``}${n?`<small>`+n+`</small>`:``}</span>${o(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${t?`<button class="button text" id="go-back">`+d(`back`,`Back`)+`</button>`:``}
        <button class="button text" id="defaults">Choose for me ${o(`next`,16)}</button></div>
    `,`Remix `+e.title+` · `+(t+1)+` of 2`),g(`.pick`).forEach(e=>e.onclick=()=>{r[n.key]=e.dataset.value,c(t+1)}),t&&(p(`#go-back`).onclick=()=>c(t-1)),p(`#defaults`).onclick=()=>{for(let e of a.slice(t))r[e.key]=e.options[0][0];l()}}function l(){let n=t(e,r),a=i.find(([e])=>e===r.accent)?.[1]??r.accent;s(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${r.accent}"></span>${a} · ${x(r.difficulty)}</div>
      <div class="actions">${E(n,`Play my edition`,`play`,`bright`)}
        <button id="share-edition" class="button soft">${d(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>Copy your choices, clone the project brief in BotBento, then paste your choices in the new chat. Your bot can work from the included project files.</p>
      <div class="actions"><button class="button soft" id="copy-choices">${d(`copy`,`Copy choices`)}</button>
        ${E(e.project+`/fork`,`Clone in BotBento`,`external`,`text`)}</div>
      <button class="button text" id="edit">${d(`back`,`Change choices`)}</button>`,`Remix `+e.title),p(`#share-edition`).onclick=()=>h(n,e.title,`Play my edition of `+e.title),p(`#copy-choices`).onclick=()=>_(b(e,r,document.baseURI),`Choices copied`),p(`#edit`).onclick=()=>c(0)}c(0)}export{M as remix,O as showGallery};