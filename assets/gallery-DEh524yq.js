const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-CapwR2rC.js","./rival-C9SGOEIg.js","./index-BJL0MTfv.js","./index-l4PPX95x.css","./GLTFLoader-B6GDFmIU.js","./BufferGeometryUtils-DA6iuaoV.js"])))=>i.map(i=>d[i]);
import{C as e,D as t,E as n,T as r,_ as i,a,b as o,c as s,d as c,f as l,g as u,h as d,i as f,l as p,m,n as h,o as g,p as _,r as v,s as y,t as b,u as x,v as S,w as C,x as w}from"./index-BJL0MTfv.js";import{i as T,n as E,o as D}from"./arena-panel-CFFZ_hcE.js";var O=`./artifacts/manifest.json`,k=`./llms.txt`,A=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],j=(e,t,n,r=`soft`)=>`<a class="button `+r+`" href="`+e+`">`+f(n,t)+`</a>`;function M(e,t,n,r){return`<button class="assetcard" data-model="`+r+`"><div class="assetimg"><img loading="lazy" alt="" src="`+e+`">`+s(`box`,22)+`</div><b>`+t+`</b><small>`+n+`</small></button>`}function N(){let r=w;document.body.className=`gallery`;let o=t.map(e=>M(`./covers/`+e.id+`-model.webp`,e.assetName,e.title+` · View in 3D`,e.id)).join(``);a.innerHTML=`
  <div class="wrap">
    <header>${g}<nav><a href="#games">Games</a><a href="#models">Models</a><a class="nav-source" href="${n}">Source ${s(`external`,15)}</a></nav>
      <button class="button soft share-page" id="share">${f(`share`,`Share`)}</button></header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${r.cover}">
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
      <div class="assetgrid">${o}</div>
      <div class="native"><div><div class="kicker">From Breakwater</div><h3>Signal lenses</h3><p>Compare two cuts of the same Sculta model. Each fits the same light.</p></div><div class="lenses">${[8,6].map(e=>`<button class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+P(e)+`<span>`+e+` openings</span></button>`).join(``)}</div></div>
    </section>
    <section class="files"><div><h3>Build and remix any game</h3><p>Explore all ${t.length} open-source 3D worlds, inspect the agentic catalog, or remix any title directly in BotBento under the MIT license.</p></div>
    <div class="actions">${j(n,`Browse source`,`external`,`bright`)}${j(O,`For bots`,`external`)}${j(k,`LLMs guide`,`external`)}</div></section>
    <footer>${g}<div class="actions"><a href="https://app.botbento.com/projects">BotBento projects ${s(`external`,16)}</a><a href="${n}/blob/main/LICENSE">License</a></div></footer>
  </div>`;function c(t){r=t;let n=h(`.vista`);n.src=t.cover,n.alt=t.assetName+` in `+t.title;let a=i(d(),t,`standard`);document.documentElement.style.setProperty(`--tone`,t.accent),h(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${t.genre} ${a?`<span>Best `+C(a)+`</span>`:``}</div>
      <h1>${t.title}</h1><p>${t.intro}</p>
      <div class="actions">${j(e(t),`Play now`,`play`,`bright`)}<button class="button glass" id="remix">${f(`mix`,`Remix`)}</button></div>`,h(`#remix`).onclick=()=>L(t),v(`.railitem`).forEach(e=>e.setAttribute(`aria-pressed`,String(e.dataset.world===t.id))),h(`#about`).innerHTML=`
      <div class="synopsis"><div class="kicker">Inside ${t.title}</div><p>${t.description}</p>
      <small>By ${t.creator} · ${t.models.join(` + `)}</small></div>
      <div class="facts"><button class="button soft" id="how">${f(`help`,`How to play &amp; tips`)}</button>
      ${t.id===`lantern`?``:`<a class="button soft" href="`+e(t)+(e(t).includes(`?`)?`&`:`?`)+`arena=1">Bot Arena</a><button class="button soft" id="invite-bots">Invite Bots</button>`}
      <a class="button text" href="${t.project}">Project in BotBento ${s(`external`,17)}</a></div>`,h(`#how`).onclick=()=>F(t),h(`#invite-bots`)&&(h(`#invite-bots`).onclick=()=>T(t))}c(r),v(`.railitem`).forEach((e,n)=>e.onclick=()=>c(t[n]));let l=e=>c(t[(t.indexOf(r)+e+t.length)%t.length]);h(`#previous`).onclick=()=>l(-1),h(`#next`).onclick=()=>l(1),h(`#share`).onclick=()=>_(`./`,`BotBento Arcade`,`Play `+t.length+` 3D games and remix the models.`),v(`[data-model]`).forEach(e=>e.onclick=()=>I(e.dataset.model));function u(){let e=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];e&&(t.some(t=>t.id===e)||[`iris`,`iris-six`].includes(e))&&I(e),location.hash===`#models`&&requestAnimationFrame(()=>h(`#models`)?.scrollIntoView())}window.addEventListener(`hashchange`,u),u()}function P(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function F(t){let n=t.model?new URL(t.model,document.baseURI).href:``,r=`
    <details open>
      <summary>Quick tips · How to recreate &amp; edit this game</summary>
      <ol class="recreate-tips">
        <li><b>Inspect or download the 3D asset:</b> ${t.assetName}${n?` (<code>MIT</code> GLB)`:``} is ready to reuse in Sculta, Three.js, or Blender.</li>
        <li><b>Invite BotBento bots to play or test:</b> Open <b>Bot Arena</b> for instant bot matches, Bot Feedback, and JSON Session Recording — or click <b>Invite Bots</b> to send this game directly to your BotBento bot.</li>
        <li><b>Swap environments &amp; characters fast:</b> Ask your bot to search <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">BotBento Asset Library</a> for golden-hour skies, characters, and bot personalities instead of starting from scratch.</li>
      </ol>
      <div class="actions">
        <button class="button soft" id="copy-recreate">${f(`copy`,`Copy recreate prompt`)}</button>
        ${t.id===`lantern`?``:`<button class="button soft" id="guide-invite-bots">Invite Bots</button>`}
      </div>
    </details>`;c(t.title,x(t)+r+`<div class="actions">`+j(e(t),`Play now`,`play`,`bright`)+`<button class="button soft" id="share-game">`+f(`share`,`Share game`)+`</button></div>`,`How to play & quick tips`),h(`#share-game`).onclick=()=>_(e(t),t.title,t.objective),h(`#copy-recreate`).onclick=()=>y(E(t,{mode:`recreate-edit`}),`Recreate & edit prompt copied`),h(`#guide-invite-bots`)&&(h(`#guide-invite-bots`).onclick=()=>T(t)),t.id!==`lantern`&&D(t,{accent:t.accent,difficulty:`standard`})}async function I(n){let r=t.find(e=>e.id===n),i=r?.model??`./models/`+n+`.glb`,a=r?.assetName??`Signal lens · `+(n===`iris`?8:6)+` openings`,o,d=!1,m=!l;c(a,`
    <div id="view"><canvas aria-label="3D preview of ${a}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${p(`replay`,`Reset camera`,`reset-view`)}${p(m?`pause`:`play`,m?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${r?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`}</p>
    <div class="actions"><a href="${i}" class="button bright" download>${f(`download`,`Save GLB`)}</a>${r?`<button id="asset-remix" class="button soft">`+f(`mix`,`Remix game`)+`</button>`:`<a class="button soft" download href="`+i.replace(`.glb`,`.sculta`)+`">Sculta source</a><a class="button soft" download href="`+i.replace(`.glb`,`.stl`)+`">STL</a>`}
    ${p(`share`,`Share this model`,`share-model`)}</div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB into a 3D editor or copy its link for another bot.</p><div class="actions"><button class="button soft" id="model-link">${f(`copy`,`Copy GLB link`)}</button>${r?j(r.source,`View project files`,`external`,`text`):j(e(t[3]),`Play Breakwater`,`play`,`text`)}</div></details>
  `,`3D model`,()=>{d=!0,o?.dispose(),location.hash===`#asset-`+n&&history.replaceState(null,``,`./#models`)});let g=h(`#view canvas`);h(`#share-model`).onclick=()=>_(`./#asset-`+n,a,`Open this reusable 3D model in BotBento Arcade.`),h(`#model-link`).onclick=()=>y(new URL(i,document.baseURI).href,`Model link copied`),r&&(h(`#asset-remix`).onclick=()=>L(r)),h(`#reset-view`).onclick=()=>o?.reset(),h(`#spin`).onclick=e=>{m=!m,o?.setSpin(m);let t=e.currentTarget;t.title=m?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=s(m?`pause`:`play`)};try{let{mountViewer:e}=await b(async()=>{let{mountViewer:e}=await import(`./viewer-CapwR2rC.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3,4,5]),import.meta.url);if(d)return;if(o=await e(g,i,{reducedMotion:l}),d){o.dispose();return}o.setSpin(m),h(`#save-view`).hidden=!1,h(`#save-view`).onclick=()=>{let e=o.snapshot();if(!e)return u(`Try again when the model is visible`);let t=document.createElement(`a`);t.download=n+`-view.png`,t.href=e,t.click()},h(`#asset-status`).hidden=!0}catch{d||(h(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,h(`.viewbuttons`).hidden=!0)}}function L(t,n={},i=null){if(t.id===`lantern`){location.assign(e(t)+`#create`);return}let a={accent:n.accent||t.accent,difficulty:n.difficulty||`standard`},l=[[t.accent,t.paint],...A.slice(0,3)],d=[{title:`Which finish do you like?`,key:`accent`,options:l.map(([e,n])=>[e,n,e===t.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function p(e){if(e>=d.length){g();return}let n=d[e],r=n.key===`accent`;c(n.title,`
      <img class="remix-cover" src="${t.cover}" alt="${t.title} game scene">
      <div class="picks ${r?`paints`:``}">${n.options.map(([e,t,n],i)=>`
        <button class="pick" data-value="${e}">${r?`<span class="chip" style="background:`+e+`"></span>`:``}
        <span><b>${t}</b>${i===0?`<em>Recommended</em>`:``}${n?`<small>`+n+`</small>`:``}</span>${s(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${e?`<button class="button text" id="go-back">`+f(`back`,`Back`)+`</button>`:``}
        <button class="button text" id="defaults">Choose for me ${s(`next`,16)}</button></div>
    `,`Remix `+t.title+` · `+(e+1)+` of 2`),v(`.pick`).forEach(t=>t.onclick=()=>{a[n.key]=t.dataset.value,p(e+1)}),e&&(h(`#go-back`).onclick=()=>p(e-1)),h(`#defaults`).onclick=()=>{for(let t of d.slice(e))a[t.key]=t.options[0][0];g()}}function g(){let n=e(t,a),s=l.find(([e])=>e===a.accent)?.[1]??a.accent,d=i?.canEdit?`<button id="keep-edition" class="button soft">`+f(`external`,`Review in BotBento`)+`</button>`:!i&&window.top===window?`<a class="button soft" target="_blank" rel="noopener noreferrer" href="`+t.project+`/fork">`+f(`external`,`Clone in BotBento`)+`</a>`:``;c(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${a.accent}"></span>${s} · ${r(a.difficulty)}</div>
      <div class="actions">${j(n,`Play my edition`,`play`,`bright`)}
        <button id="share-edition" class="button soft">${f(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>${i?.canEdit?`Take your finish and difficulty into a private project with a bot. Your saved run stays here.`:d?`Copy your choices, then paste them into your new BotBento project.`:`Copy your choices to use in a BotBento chat.`}</p>
      <div class="actions">${d}<button class="button text" id="copy-choices">${f(`copy`,`Copy choices`)}</button></div>
      <button class="button text" id="change-choices">${f(`back`,`Change choices`)}</button>`,`Remix `+t.title),h(`#share-edition`).onclick=()=>_(n,t.title,`Play my edition of `+t.title),h(`#keep-edition`)&&(h(`#keep-edition`).onclick=()=>{i?.edition(o(a))?m.close():u(`Return to the original chat or copy your choices.`)}),h(`#copy-choices`).onclick=()=>y(S(t,a,document.baseURI),`Choices copied`),h(`#change-choices`).onclick=()=>p(0),i||D(t,{...a})}p(0)}export{L as remix,N as showGallery};