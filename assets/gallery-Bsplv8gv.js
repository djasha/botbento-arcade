const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-B9DVhwn1.js","./three.module-sRd9P9T4.js","./rolldown-runtime-P3Pd_6ND.js","./GLTFLoader-BgrM_Adz.js"])))=>i.map(i=>d[i]);
import{C as e,S as t,_ as n,a as r,b as i,c as a,d as o,f as s,g as c,h as l,i as u,l as d,n as f,o as p,p as m,r as h,s as g,t as _,u as v,v as y,x as b,y as x}from"./index-Co1ErodY.js";var S=`./artifacts/manifest.json`,C=`./sources/arcade.zip`,w=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],T=(e,t,n,r=`soft`)=>`<a class="button `+r+`" href="`+e+`">`+u(n,t)+`</a>`;function E(e,t,n,r){return`<button class="assetcard" data-model="`+r+`"><div class="assetimg"><img loading="lazy" alt="" src="`+e+`">`+a(`box`,22)+`</div><b>`+t+`</b><small>`+n+`</small></button>`}function D(){let t=x[0];document.body.className=`gallery`;let o=x.map(e=>E(`./covers/`+e.id+`-model.webp`,e.assetName,e.title+` · View in 3D`,e.id)).join(``);r.innerHTML=`
  <div class="wrap">
    <header>${p}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${e}">Source ${a(`external`,15)}</a></nav>
      <button class="button soft share-page" id="share">${u(`share`,`Share`)}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${t.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${d(`back`,`Previous game`,`previous`)}${d(`next`,`Next game`,`next`)}</div>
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
      <div class="assetgrid">${o}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(e=>`<button class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+O(e)+`<span>`+e+` openings</span></button>`).join(``)}</div></div>
    </section>
    <section class="files"><div><h3>Build your own edition</h3><p>Get all four projects, models, tests and hosting instructions under the MIT license.</p></div>
    <div class="actions">${T(C,`Project ZIP`,`download`,`bright`)}${T(S,`For bots`,`external`)}</div></section>
    <footer>${p}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${a(`external`,16)}</a><a href="${e}/blob/main/LICENSE">License</a></div></footer>
  </div>`;function s(e){t=e;let r=f(`.vista`);r.src=e.cover,r.alt=e.assetName+` in `+e.title;let o=n(l(),e,`standard`);document.documentElement.style.setProperty(`--tone`,e.accent),f(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${e.genre} ${o?`<span>Best `+b(o)+`</span>`:``}</div>
      <h1>${e.title}</h1><p>${e.intro}</p>
      <div class="actions">${T(i(e),`Play now`,`play`,`bright`)}<button class="button glass" id="remix">${u(`mix`,`Remix`)}</button></div>`,f(`#remix`).onclick=()=>j(e),h(`.railitem`).forEach(t=>t.setAttribute(`aria-pressed`,String(t.dataset.world===e.id))),f(`#about`).innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${e.title}</div><p>${e.description}</p></div>
      <div class="facts"><button class="button soft" id="how">${u(`help`,`How to play`)}</button>
      <a class="button text" href="${e.project}">Project in BotBento ${a(`external`,17)}</a></div>`,f(`#how`).onclick=()=>k(e)}s(t),h(`.railitem`).forEach((e,t)=>e.onclick=()=>s(x[t]));let c=e=>s(x[(x.indexOf(t)+e+x.length)%x.length]);f(`#previous`).onclick=()=>c(-1),f(`#next`).onclick=()=>c(1),f(`#share`).onclick=()=>m(`./`,`BotBento Arcade`,`Play four 3D games and remix the models.`),h(`[data-model]`).forEach(e=>e.onclick=()=>A(e.dataset.model));let g=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];g&&(x.some(e=>e.id===g)||[`iris`,`iris-six`].includes(g))&&A(g)}function O(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function k(e){o(e.title,v(e)+`<div class="actions">`+T(i(e),`Play now`,`play`,`bright`)+`<button class="button soft" id="share-game">`+u(`share`,`Share game`)+`</button></div>`,`How to play`),f(`#share-game`).onclick=()=>m(i(e),e.title,e.objective)}async function A(e){let t=x.find(t=>t.id===e),n=t?.model??`./models/`+e+`.glb`,r=t?.assetName??`Signal lens · `+(e===`iris`?8:6)+` openings`,l,p=!1,h=!s;o(r,`
    <div id="view"><canvas aria-label="3D preview of ${r}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${d(`replay`,`Reset camera`,`reset-view`)}${d(h?`pause`:`play`,h?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${t?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`}</p>
    <div class="actions"><a href="${n}" class="button bright" download>${u(`download`,`Save GLB`)}</a>${t?`<button id="asset-remix" class="button soft">`+u(`mix`,`Remix game`)+`</button>`:`<a class="button soft" download href="`+n.replace(`.glb`,`.sculta`)+`">Sculta source</a><a class="button soft" download href="`+n.replace(`.glb`,`.stl`)+`">STL</a>`}
    ${d(`share`,`Share this model`,`share-model`)}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${u(`copy`,`Copy GLB link`)}</button>${t?T(t.source,`View project files`,`external`,`text`):T(i(x[3]),`Play Breakwater`,`play`,`text`)}</div></details>
  `,`3D model`,()=>{p=!0,l?.dispose(),location.hash===`#asset-`+e&&history.replaceState(null,``,`./#models`)});let v=f(`#view canvas`);f(`#share-model`).onclick=()=>m(`./#asset-`+e,r,`Open this reusable 3D model in BotBento Arcade.`),f(`#model-link`).onclick=()=>g(new URL(n,document.baseURI).href,`Model link copied`),t&&(f(`#asset-remix`).onclick=()=>j(t)),f(`#reset-view`).onclick=()=>l?.reset(),f(`#spin`).onclick=e=>{h=!h,l?.setSpin(h);let t=e.currentTarget;t.title=h?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=a(h?`pause`:`play`)};try{let{mountViewer:t}=await _(async()=>{let{mountViewer:e}=await import(`./viewer-B9DVhwn1.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3]),import.meta.url);if(p)return;if(l=await t(v,n,{reducedMotion:s}),p){l.dispose();return}l.setSpin(h),f(`#save-view`).hidden=!1,f(`#save-view`).onclick=()=>{let t=l.snapshot();if(!t)return c(`Try again when the model is visible`);let n=document.createElement(`a`);n.download=e+`-view.png`,n.href=t,n.click()},f(`#asset-status`).hidden=!0}catch{p||(f(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,f(`.viewbuttons`).hidden=!0)}}function j(e,n={}){let r={accent:n.accent||e.accent,difficulty:n.difficulty||`standard`},s=[[e.accent,e.paint],...w.slice(0,3)],c=[{title:`Which finish do you like?`,key:`accent`,options:s.map(([t,n])=>[t,n,t===e.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function l(t){if(t>=c.length){d();return}let n=c[t],i=n.key===`accent`;o(n.title,`
      <img class="remix-cover" src="${e.cover}" alt="${e.title} game scene">
      <div class="picks ${i?`paints`:``}">${n.options.map(([e,t,n],r)=>`
        <button class="pick" data-value="${e}">${i?`<span class="chip" style="background:`+e+`"></span>`:``}
        <span><b>${t}</b>${r===0?`<em>Recommended</em>`:``}${n?`<small>`+n+`</small>`:``}</span>${a(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${t?`<button class="button text" id="go-back">`+u(`back`,`Back`)+`</button>`:``}
        <button class="button text" id="defaults">Choose for me ${a(`next`,16)}</button></div>
    `,`Remix `+e.title+` · `+(t+1)+` of 2`),h(`.pick`).forEach(e=>e.onclick=()=>{r[n.key]=e.dataset.value,l(t+1)}),t&&(f(`#go-back`).onclick=()=>l(t-1)),f(`#defaults`).onclick=()=>{for(let e of c.slice(t))r[e.key]=e.options[0][0];d()}}function d(){let n=i(e,r),a=s.find(([e])=>e===r.accent)?.[1]??r.accent;o(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${r.accent}"></span>${a} · ${t(r.difficulty)}</div>
      <div class="actions">${T(n,`Play my edition`,`play`,`bright`)}
        <button id="share-edition" class="button soft">${u(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>Copy your choices, clone the project brief in BotBento, then paste your choices in the new chat. Your bot can work from the included project files.</p>
      <div class="actions"><button class="button soft" id="copy-choices">${u(`copy`,`Copy choices`)}</button>
        ${T(e.project+`/fork`,`Clone in BotBento`,`external`,`text`)}</div>
      <button class="button text" id="edit">${u(`back`,`Change choices`)}</button>`,`Remix `+e.title),f(`#share-edition`).onclick=()=>m(n,e.title,`Play my edition of `+e.title),f(`#copy-choices`).onclick=()=>g(y(e,r,document.baseURI),`Choices copied`),f(`#edit`).onclick=()=>l(0)}l(0)}export{j as remix,D as showGallery};