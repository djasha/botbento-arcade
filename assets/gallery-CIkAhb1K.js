const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./viewer-BU7PLnkE.js","./three-renderer-DtSHKbNj.js","./rolldown-runtime-P3Pd_6ND.js","./three-core-DYovrwfO.js","./GLTFLoader-C9TJJGBL.js","./BufferGeometryUtils-D0dMa7Lh.js"])))=>i.map(i=>d[i]);
import{D as e,E as t,O as n,S as r,T as i,_ as a,a as o,b as s,c,d as l,f as u,g as d,h as f,i as p,l as m,m as h,n as g,o as _,p as v,r as y,s as b,t as x,u as S,v as C,w,x as ee,y as T}from"./index-C9Ro4ao3.js";import{i as E,n as D,r as te,t as ne}from"./favorites-B41NkG8g.js";import{a as O,buildBotInvitePrompt as k,i as re,inviteBotModal as A,n as j,quickMultiplayerModal as ie,r as ae}from"./arena-panel-CT-uR1xs.js";import{n as oe,o as se}from"./online-B1T5ASZ3.js";var M=new Set([`studio`,`project`,`clone`]),N=new Set([`game`,`showcase`,`asset`,`component`,`project`]),P=`https://arcade.botbento.com/`,F={version:1,postMessageType:`botbento.arcade.import.v1`,queryIntent:`studio-import`,targets:[`studio`,`project`,`clone`],kinds:[`game`,`showcase`,`asset`,`component`,`project`],allowedOrigin:D};function I(e,t=P){if(typeof e!=`string`||!e)return null;try{let n=new URL(e,t);if(n.protocol===`https:`&&!n.username&&!n.password)return n.href}catch{}return null}function L(e,t=P){let n=N.has(e?.kind)?e.kind:null,r=typeof e?.id==`string`&&/^[a-z0-9][a-z0-9-]{0,47}$/.test(e.id)?e.id:null,i=String(e?.title||``).trim().slice(0,80);if(!n||!r||!i)throw TypeError(`Incomplete import item`);let a=e.repoVisibility===`private`?`private`:`public`;return{kind:n,id:r,title:i,license:String(e.license||(a===`private`?`UNLICENSED`:`MIT`)).slice(0,40),repoVisibility:a,assetUrl:a===`private`?null:I(e.assetUrl,t),sourceUrl:I(e.sourceUrl,t),coverUrl:I(e.coverUrl,t),pageUrl:I(e.pageUrl,t)}}function R(e,{target:t=`studio`,edition:n=null,base:i=P}={}){if(!M.has(t))throw TypeError(`Unsupported destination`);let a=L(e,i);if(t===`clone`&&a.kind===`game`){let e=T.find(e=>e.id===a.id);if(e)return n?r(e,n):e.project+`/fork`;if(a.id===`lantern`)return D+`/projects/arcade-lantern/fork`}let o=new URLSearchParams({intent:F.queryIntent,target:t,kind:a.kind,id:a.id,title:a.title,license:a.license,repoVisibility:a.repoVisibility});if(a.assetUrl&&o.set(`assetUrl`,a.assetUrl),a.sourceUrl&&o.set(`sourceUrl`,a.sourceUrl),a.coverUrl&&o.set(`coverUrl`,a.coverUrl),a.pageUrl&&o.set(`pageUrl`,a.pageUrl),n&&a.kind===`game`){let e=T.find(e=>e.id===a.id);if(!e)throw TypeError(`Unknown game edition`);let{accent:t,difficulty:r}=n;o.set(`edition`,s({accent:t,difficulty:r})),o.set(`pageUrl`,new URL(w(e,{accent:t,difficulty:r},!0),P).href)}return D+`/?`+o.toString()}function z(e,{target:t=`studio`,edition:n=null,account:r=null,base:i=P,win:a=globalThis.window}={}){let o=L(e,i);if(r?.embedded&&r.sendHostMessage({type:F.postMessageType,target:t,item:o,...n?{edition:n}:{}}))return{mode:`embedded`,item:o};let s=R(o,{target:t,edition:n,base:i});return a?.open?.(s,`_blank`,`noopener,noreferrer`),{mode:`link`,url:s,item:o}}var B=`./artifacts/manifest.json`,ce=`./llms.txt`,le=`./releases/catalog.json`,V=[[`#ffc24b`,`Marigold`],[`#49cdae`,`Sea glass`],[`#7061ff`,`Iris`],[`#f267aa`,`Rose`]],H=(e,t,n,r=`soft`,i=``)=>`<a class="button `+r+`" href="`+j(e)+`"`+(i?` `+i:``)+`>`+p(n,t)+`</a>`;function ue(e,t,n,r,i,a){return`<div class="assetwrap" data-asset-key="${j(r)}">
    <button type="button" class="assetcard" data-model="${j(i)}">
      <div class="assetimg"><img loading="lazy" alt="" src="${j(e)}">${c(`box`,22)}</div>
      <b>${j(t)}</b><small>${j(n)}</small>
    </button>
    <button type="button" class="fav-pin${a?` saved`:``}" data-fav="${j(r)}" aria-pressed="${a}" aria-label="${a?`Remove `:`Save `}${j(t)} to favorites">${c(a?`starFill`:`star`,16)}</button>
  </div>`}function U(e,t=document.baseURI){return{kind:`game`,id:e.id,title:e.title,license:`MIT`,repoVisibility:`public`,assetUrl:e.model?new URL(e.model,t).href:null,sourceUrl:e.source,coverUrl:new URL(e.cover,t).href,pageUrl:new URL(w(e,{},!0),`https://arcade.botbento.com/`).href}}function W(e,t=document.baseURI){return{kind:`showcase`,id:e.id,title:e.title,license:e.license,repoVisibility:e.repoVisibility,sourceUrl:e.repository,coverUrl:new URL(e.cover,t).href,pageUrl:e.playUrl||`https://arcade.botbento.com/#featured`}}function G(t,n,r,i,a=document.baseURI){return{kind:n?`asset`:`component`,id:t,title:i,license:`MIT`,repoVisibility:`public`,assetUrl:new URL(r,a).href,sourceUrl:n?n.source:e+`/tree/main/public/models`,coverUrl:n?new URL(`./covers/`+n.id+`-model.webp`,a).href:null,pageUrl:`https://arcade.botbento.com/#asset-`+t}}function K(){let t=ee,r=`all`,s=`all`,u={updatedAt:``,external:[],games:{}},b=f(),x=new AbortController,S=ne(b),C=te(b,window,x.signal);document.body.className=`gallery`,o.innerHTML=`
  <div class="wrap">
    <header>${_}
      <nav>
        <a href="#games">Games</a>
        <a href="#featured" id="nav-featured" hidden>Featured</a>
        <a href="#models">Models</a>
        <a class="nav-source" href="${e}" target="_blank" rel="noopener noreferrer">Source ${c(`external`,15)}</a>
      </nav>
      <div class="header-actions">
        <div id="account-slot"></div>
        <button type="button" class="button soft share-page" id="share">${p(`share`,`Share`)}</button>
      </div>
    </header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${t.cover}">
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${m(`back`,`Previous game`,`previous`)}${m(`next`,`Next game`,`next`)}</div>
      </div>
      <div class="filterbar" aria-label="Filter games">
        <div class="chip-row" id="game-filters"></div>
        <span class="sync-hint" id="fav-status"></span>
      </div>
      <div class="rail" id="game-rail" aria-label="Choose a game"></div>
    </section>
    <div id="about"></div>
    <section id="featured" hidden aria-label="Flagship projects and live updates"></section>
    <section id="models">
      <div class="sectionhead">
        <div>
          <div class="kicker">Asset library</div>
          <h2>Take a closer look</h2>
          <div class="chip-row" id="asset-filters"></div>
        </div>
        <p>Rotate a model, favorite it, download the GLB, or send it straight into BotBento Studio and Projects.</p>
      </div>
      <div class="assetgrid" id="asset-grid"></div>
      <div class="native">
        <div>
          <div class="kicker">From Breakwater</div>
          <h3>Signal lenses</h3>
          <p>Compare two cuts of the same Sculta model. Each fits the same light and opens in Studio in one click.</p>
        </div>
        <div class="lenses">${[8,6].map(e=>`<button type="button" class="lens" data-model="`+(e===8?`iris`:`iris-six`)+`">`+de(e)+`<span>`+e+` openings</span></button>`).join(``)}</div>
      </div>
    </section>
    <section class="files">
      <div>
        <h3>Build, clone and remix any game</h3>
        <p>Explore all ${n.length} open-source 3D worlds, browse synced release changelogs, or add any title or 3D asset straight into BotBento Studio and Projects.</p>
      </div>
      <div class="actions">
        ${H(e,`Browse source`,`external`,`bright`,`target="_blank" rel="noopener noreferrer"`)}
        ${H(le,`Changelog feed`,`history`,`soft`,`target="_blank" rel="noopener noreferrer"`)}
        ${H(B,`For bots`,`external`,`soft`,`target="_blank" rel="noopener noreferrer"`)}
        ${H(ce,`LLMs guide`,`external`,`soft`,`target="_blank" rel="noopener noreferrer"`)}
      </div>
    </section>
    <footer>
      ${_}
      <div class="actions">
        <a href="https://app.botbento.com/projects" target="_blank" rel="noopener noreferrer">BotBento projects ${c(`external`,16)}</a>
        <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">Asset library ${c(`external`,16)}</a>
        <a href="${e}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">License</a>
      </div>
    </footer>
  </div>`;function T(e,t){let n=t===`studio`?`BotBento Studio`:t===`clone`?`BotBento Projects (clone)`:`BotBento Projects`,r=z(e,{target:t,account:C});d(r.mode===`embedded`?`Requested import into ${n}`:`Opening ${n}…`)}function E(e,t){let n=S.toggle(e);Z(),C.syncFavorite(e,n).then(({synced:e})=>{d(n?e?`Saved "${t}" to BotBento favorites`:`Saved "${t}" on this device`:`Removed "${t}" from favorites`)})}function D(e=o){for(let t of e.querySelectorAll(`[data-fav]`))t.onclick=e=>{e.stopPropagation();let n=t.dataset.fav;E(n,t.dataset.favName||n)}}function k(){let e=g(`#account-slot`);if(!e)return;let t=C.current();if(!t)e.innerHTML=`<button type="button" class="button soft account-btn" id="sign-in-btn">${p(`user`,`Sign in`)}</button>`,g(`#sign-in-btn`).onclick=M;else{let n=t.avatarUrl?`<img class="acct-avatar" src="${j(t.avatarUrl)}" alt="" referrerpolicy="no-referrer">`:c(`user`,16);e.innerHTML=`<button type="button" class="button soft account-btn signed-in" id="account-btn" title="BotBento account @${j(t.handle)}">${n}<span>@${j(t.handle)}</span></button>`,g(`#account-btn`).onclick=N}let n=g(`#fav-status`);n&&(n.textContent=t?t.canSync?`Connected as @${t.handle} · Scores & favorites sync`:`Signed in as @${t.handle}`:``)}function M(){let e=C.signInHref();l(`Sign in with BotBento`,`<div class="arena">
        <p>Connect your BotBento account to automatically link your Arcade progress:</p>
        <ul class="recreate-tips">
          <li><b>Save scores automatically</b> under your BotBento account across browsers and devices.</li>
          <li><b>Sync favorites</b> across games, featured releases, and 3D models.</li>
          <li><b>Invite multiplayer friends &amp; your own bots</b> directly from any game card.</li>
          <li><b>One-click clone &amp; add</b> games and assets straight into Studio and Projects.</li>
        </ul>
        <div class="actions">
          <a class="button bright" href="${j(e)}" id="continue-botbento">${p(`user`,`Continue with BotBento`)}</a>
          <button type="button" class="button soft" id="stay-guest">Keep playing as guest</button>
        </div>
        <p class="fine">When you open Arcade inside BotBento, your account connects automatically. As a guest, best scores and favorites stay saved on this device.</p>
      </div>`,`BotBento Account`),g(`#stay-guest`).onclick=()=>h.close()}function N(){let e=C.current();if(!e)return M();let t=oe(b);l(j(e.displayName),`<div class="arena">
        <p class="eyeline"><i></i>@${j(e.handle)} · ${e.embedded?`Auto-connected in BotBento`:e.canSync?`Connected`:`Signed in on this browser`}</p>
        <div class="acct-stats">
          <div><b>${S.count()}</b><small>Favorites</small></div>
          <div><b>${e.bots.length}</b><small>Linked bots</small></div>
          <div><b>${e.hasScoreSeed?`Synced`:`Local`}</b><small>Score ID</small></div>
        </div>
        <label class="toggle-row"><input type="checkbox" id="toggle-auto-score" ${t?`checked`:``}> Automatically submit verified best scores</label>
        <div class="actions">
          <a class="button bright" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/projects">${p(`folder`,`My projects`)}</a>
          <a class="button soft" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/?intent=studio">${p(`sparkles`,`Open Studio`)}</a>
        </div>
        <div class="actions">
          <button type="button" class="button text" id="sign-out-btn">Sign out</button>
        </div>
      </div>`,`BotBento Account`),g(`#toggle-auto-score`).onchange=e=>{let t=se(b,e.target.checked);d(t?`Automatic score saving enabled`:`Automatic score saving paused`)},g(`#sign-out-btn`).onclick=()=>{C.signOut(),h.close(),d(`Signed out · Local favorites stay on this device`)}}function P(e,t){let n=e.repoVisibility===`private`?null:e.repository||e.source||`https://github.com/djasha/botbento-arcade`,r=e.repoVisibility===`private`,i=O(n);l(j(e.title),`<div class="arena">
        <div class="meta-pills">
          ${e.version?`<span class="badge accent">v${j(e.version)}</span>`:``}
          ${e.status?`<span class="badge">${j(e.status)}</span>`:``}
          ${e.releasedAt||t?.updatedAt?`<span class="badge">Updated ${j(e.releasedAt||t.updatedAt)}</span>`:``}
          ${i?`<span class="badge">${r?c(`lock`,12)+` Private repo`:c(`code`,12)+` `+j(e.license||`MIT`)}</span>`:``}
        </div>
        <div class="changelog-body">${re(e,t)}</div>
        <div class="actions">
          ${n?`<a class="button soft" target="_blank" rel="noopener noreferrer" href="${j(n)}">${p(r?`lock`:`external`,i?`GitHub · `+i:`View GitHub repo`)}</a>`:``}
          ${r?`<a class="button soft" href="./showcase-`+j(e.id)+`.html">View project</a>`:`<button type="button" class="button soft" id="cl-studio">Add to Studio</button>`}
        </div>
        ${r?`<p class="fine">The studio has shared artwork and updates. The source stays private.</p>`:``}
      </div>`,`Updates & changelog`),g(`#cl-studio`)&&(g(`#cl-studio`).onclick=()=>T(e.repository?W(e):U(e),`studio`))}function F(e){let t=[{url:e.cover,caption:e.coverAlt||e.title},...e.gallery||[]];l(j(e.title),`<div class="arena">
        ${t.map(e=>`<figure class="shot-card">
              <img src="${j(e.url)}" alt="${j(e.caption)}" loading="lazy">
              <figcaption>${j(e.caption)}</figcaption>
            </figure>`).join(``)}
      </div>`,`Screenshots & artwork`)}function I(){let e=g(`#game-filters`);if(!e)return;let t=S.count(`game:`);e.innerHTML=`
      <button type="button" class="pill${r===`all`?` active`:``}" data-gf="all">All games (${n.length})</button>
      <button type="button" class="pill${r===`fav`?` active`:``}" data-gf="fav">${c(`starFill`,13)} Favorites (${t})</button>`;for(let t of e.querySelectorAll(`[data-gf]`))t.onclick=()=>{r=t.dataset.gf,I(),V()}}function L(){return r===`fav`?n.filter(e=>S.has(`game:`+e.id)):n}function V(){let e=g(`#game-rail`);if(!e)return;let i=L();if(g(`.hero`).hidden=g(`#about`).hidden=!i.length,g(`.hero-nav`).hidden=i.length<2,i.length&&!i.includes(t)&&X(i[0]),!i.length)e.innerHTML=`<div class="empty-filter"><p>No favorite games yet. Click the star on any game to pin it here.</p><button type="button" class="button soft" id="show-all-games">Show all games</button></div>`,g(`#show-all-games`).onclick=()=>{r=`all`,I(),V()};else{e.innerHTML=i.map(e=>{let n=S.has(`game:`+e.id);return`<div class="railwrap">
          <button type="button" class="railitem" aria-label="Feature ${j(e.title)}" aria-pressed="${e.id===t.id}" data-world="${j(e.id)}">
            <img src="${j(e.cover)}" alt=""><div><b>${j(e.title)}</b><small>${j(e.genre)}</small></div>
          </button>
          <button type="button" class="fav-pin rail-fav${n?` saved`:``}" data-fav="game:${j(e.id)}" data-fav-name="${j(e.title)}" aria-pressed="${n}" aria-label="${n?`Remove `:`Save `}${j(e.title)} to favorites">${c(n?`starFill`:`star`,14)}</button>
        </div>`}).join(``);for(let t of e.querySelectorAll(`.railitem`))t.onclick=()=>{let e=n.find(e=>e.id===t.dataset.world);e&&X(e)};D(e)}}function G(){let e=g(`#asset-filters`);if(!e)return;let t=S.count(`asset:`)+S.count(`component:`);e.innerHTML=`
      <button type="button" class="pill${s===`all`?` active`:``}" data-af="all">All models (${n.length+2})</button>
      <button type="button" class="pill${s===`fav`?` active`:``}" data-af="fav">${c(`starFill`,13)} Favorites (${t})</button>`;for(let t of e.querySelectorAll(`[data-af]`))t.onclick=()=>{s=t.dataset.af,G(),K()}}function K(){let e=g(`#asset-grid`);if(!e)return;let t=s===`fav`?n.filter(e=>S.has(`asset:`+e.id)):n,r=0;for(let e of y(`.native [data-model]`))e.hidden=s===`fav`&&!S.has(`component:`+e.dataset.model),e.hidden||r++;if(g(`.native`).hidden=!r,e.hidden=!t.length&&r>0,!t.length)e.innerHTML=`<div class="empty-filter"><p>No favorite 3D models yet. Star any model to save it for Studio or your next project.</p><button type="button" class="button soft" id="show-all-assets">Show all models</button></div>`,g(`#show-all-assets`).onclick=()=>{s=`all`,G(),K()};else{e.innerHTML=t.map(e=>ue(`./covers/`+e.id+`-model.webp`,e.assetName,e.title+` · View in 3D`,`asset:`+e.id,e.id,S.has(`asset:`+e.id))).join(``);for(let t of e.querySelectorAll(`[data-model]`))t.onclick=()=>q(t.dataset.model,{account:C,favorites:S,onFav:E,onSend:T});for(let t of e.querySelectorAll(`[data-fav]`)){let e=t.dataset.fav.split(`:`)[1],r=n.find(t=>t.id===e);r&&(t.dataset.favName=r.assetName)}D(e)}}function Y(){let e=g(`#featured`),t=g(`#nav-featured`);if(e){if(!u.external.length)e.hidden=!0,t&&(t.hidden=!0);else{e.hidden=!1,t&&(t.hidden=!1),e.innerHTML=`
      <div class="sectionhead">
        <div>
          <div class="kicker">Flagship studio projects · Live updates</div>
          <h2>In active development</h2>
        </div>
        <p>Explore the latest builds through screenshots and notes from the people making them.</p>
      </div>
      <div class="showcase-list">
        ${u.external.map(e=>{let t=S.has(`showcase:`+e.id),n=e.repoVisibility===`private`,r=O(e.repository),i=e.changelog?.[0]?.sections?.[0]?.items?.[0]||e.recentCommits?.[0]?.summary||``;return`<article class="showcase-card" data-showcase="${j(e.id)}" style="--tone:${j(e.accent)}">
              <div class="showcase-media">
                <button type="button" class="showcase-cover-btn" data-shots="${j(e.id)}" aria-label="View ${j(e.title)} screenshots">
                  <img src="${j(e.cover)}" alt="${j(e.coverAlt)}" loading="lazy">
                </button>
                ${e.gallery?.[0]?`<button type="button" class="showcase-thumb" data-shots="${j(e.id)}" aria-label="Open screenshots"><img src="${j(e.gallery[0].url)}" alt="${j(e.gallery[0].caption)}" loading="lazy"><span>${c(`image`,13)} ${e.gallery.length+1} views</span></button>`:``}
              </div>
              <div class="showcase-body">
                <div class="showcase-top">
                  <div class="meta-pills">
                    <span class="badge accent">v${j(e.version)}</span>
                    <span class="badge">${j(e.status)}</span>
                    <span class="badge">${j(e.genre)}</span>
                    ${e.releasedAt?`<span class="badge">Updated ${j(e.releasedAt)}</span>`:``}
                  </div>
                  <button type="button" class="fav-inline${t?` saved`:``}" data-fav="showcase:${j(e.id)}" data-fav-name="${j(e.title)}" aria-pressed="${t}">${c(t?`starFill`:`star`,16)}<span>${t?`Favorited`:`Favorite`}</span></button>
                </div>
                <h3>${j(e.title)}${e.titleAr?` <span class="title-ar" dir="rtl">${j(e.titleAr)}</span>`:``}</h3>
                <p class="showcase-tagline">${j(e.tagline)}</p>
                <p>${j(e.description)}</p>
                ${e.engine?`<small class="showcase-meta">${j(e.engine)}${e.platforms.length?` · `+j(e.platforms.join(`, `)):``}</small>`:``}
                ${i?`<div class="latest-note"><span class="kicker">Latest in v${j(e.version)}</span><p>${j(i)}</p></div>`:``}
                <div class="actions">
                  ${e.playUrl?`<a class="button bright" target="_blank" rel="noopener noreferrer" href="${j(e.playUrl)}">${p(`play`,`Play build`)}</a>`:``}
                  <button type="button" class="button ${e.playUrl?`soft`:`bright`}" data-changelog="${j(e.id)}">${p(`history`,`Changelog & updates`)}</button>
                  <button type="button" class="button soft" data-shots="${j(e.id)}">${p(`image`,`Screenshots`)}</button>
                  <a class="button soft" href="./showcase-${j(e.id)}.html">View project</a>
                  <button type="button" class="button soft" data-sc-share="${j(e.id)}">${p(`share`,`Share`)}</button>
                  ${n?``:`<button type="button" class="button soft" data-sc-studio="${j(e.id)}">${p(`sparkles`,`Add to Studio`)}</button>
                  <button type="button" class="button soft" data-sc-project="${j(e.id)}">${p(`folder`,`Add to Project`)}</button>
                  <button type="button" class="button soft" data-sc-bot="${j(e.id)}">${p(`users`,`Invite Bots`)}</button>`}
                </div>
                <div class="actions showcase-links">
                  ${e.repository&&!n?`<a class="button text" target="_blank" rel="noopener noreferrer" href="${j(e.repository)}">${p(n?`lock`:`code`,(r||`GitHub repo`)+(n?` · Private`:``))}</a>`:``}
                  ${e.project?`<a class="button text" target="_blank" rel="noopener noreferrer" href="${j(e.project)}">BotBento project ${c(`external`,15)}</a>`:``}
                </div>
              </div>
            </article>`}).join(``)}
      </div>`;for(let t of u.external){for(let n of e.querySelectorAll(`[data-changelog="${t.id}"]`))n.onclick=()=>P(t,null);for(let n of e.querySelectorAll(`[data-shots="${t.id}"]`))n.onclick=()=>F(t);let n=e.querySelector(`[data-sc-share="${t.id}"]`);n&&(n.onclick=()=>v(`./showcase-`+t.id+`.html`,t.title,t.tagline));let r=e.querySelector(`[data-sc-studio="${t.id}"]`);r&&(r.onclick=()=>T(W(t),`studio`));let i=e.querySelector(`[data-sc-project="${t.id}"]`);i&&(i.onclick=()=>T(W(t),`project`));let a=e.querySelector(`[data-sc-bot="${t.id}"]`);a&&(a.onclick=()=>A({...t,isShowcase:!0},{account:C,mode:`recreate-edit`}))}D(e)}}}function X(e){t=e;let n=g(`.vista`);n.src=e.cover,n.alt=e.assetName+` in `+e.title;let r=a(b,e,`standard`),o=S.has(`game:`+e.id),s=u.games?.[e.id],l=R(U(e),{target:`clone`});document.documentElement.style.setProperty(`--tone`,e.accent),g(`.hero-text`).innerHTML=`
      <div class="eyeline"><i></i>${j(e.genre)} ${r?`<span>Best `+i(r)+`</span>`:``}${s?.updatedAt?`<span>Updated `+j(s.updatedAt)+`</span>`:``}</div>
      <h1>${j(e.title)}</h1><p>${j(e.intro)}</p>
      <div class="actions">
        ${H(w(e),`Play now`,`play`,`bright`)}
        ${e.id===`lantern`?``:`<button type="button" class="button glass" id="hero-multi">`+p(`users`,`Play together`)+`</button>`}
        <button type="button" class="button glass" id="remix">${p(`mix`,`Remix`)}</button>
        <button type="button" class="button glass" id="hero-studio">${p(`sparkles`,`Add to Studio`)}</button>
        <button type="button" class="round glass hero-fav${o?` saved`:``}" id="hero-fav" aria-pressed="${o}" aria-label="${o?`Remove from favorites`:`Add to favorites`}" title="${o?`Favorited`:`Add to favorites`}">${c(o?`starFill`:`star`,20)}</button>
      </div>`,g(`#remix`).onclick=()=>J(e,{},null,C),g(`#hero-studio`).onclick=()=>T(U(e),`studio`),g(`#hero-fav`).onclick=()=>E(`game:`+e.id,e.title),g(`#hero-multi`)&&(g(`#hero-multi`).onclick=()=>ie(e,{account:C})),y(`.railitem`).forEach(t=>t.setAttribute(`aria-pressed`,String(t.dataset.world===e.id))),g(`#about`).innerHTML=`
      <div class="synopsis">
        <div class="kicker">Inside ${j(e.title)}</div>
        <p>${j(e.description)}</p>
        <small>By ${j(e.creator)} · ${j(e.models.join(` + `))}${s?.latestSha?` · commit `+j(s.latestSha):``}</small>
      </div>
      <div class="facts">
        <button type="button" class="button soft" id="how">${p(`help`,`How to play &amp; tips`)}</button>
        ${e.id===`lantern`?``:`<a class="button soft" href="`+w(e)+(w(e).includes(`?`)?`&`:`?`)+`arena=1">Bot Arena</a><button type="button" class="button soft" id="invite-bots">Invite Bots</button>`}
        <button type="button" class="button soft" id="game-updates">${p(`history`,`Updates`)}</button>
        <a class="button soft" target="_blank" rel="noopener noreferrer" href="${j(l)}" id="clone-project">${p(`folder`,`Clone to Project`)}</a>
        <a class="button text" target="_blank" rel="noopener noreferrer" href="${j(e.source)}">GitHub ${c(`external`,16)}</a>
        <a class="button text" target="_blank" rel="noopener noreferrer" href="${j(e.project)}">Project in BotBento ${c(`external`,16)}</a>
      </div>`,g(`#how`).onclick=()=>fe(e,C),g(`#game-updates`).onclick=()=>P(e,s),g(`#invite-bots`)&&(g(`#invite-bots`).onclick=()=>A(e,{account:C}))}function Z(){I(),V(),G(),K(),Y();let e=g(`#hero-fav`);if(e){let n=S.has(`game:`+t.id);e.classList.toggle(`saved`,n),e.setAttribute(`aria-pressed`,String(n)),e.setAttribute(`aria-label`,n?`Remove from favorites`:`Add to favorites`),e.innerHTML=c(n?`starFill`:`star`,20)}}C.onFavorites(e=>{S.merge(e)&&Z()}),C.listen(k),I(),V(),G(),K(),X(t),ae().then(e=>{u=e,Y(),X(t)});let Q=e=>{let n=L();n.length&&X(n[(n.indexOf(t)+e+n.length)%n.length])};g(`#previous`).onclick=()=>Q(-1),g(`#next`).onclick=()=>Q(1),g(`#share`).onclick=()=>v(`./`,`BotBento Arcade`,`Play `+n.length+` 3D games and remix the models.`);for(let e of y(`.native [data-model]`))e.onclick=()=>q(e.dataset.model,{account:C,favorites:S,onFav:E,onSend:T});function $(){let e=location.hash.match(/^#asset-([a-z-]+)$/)?.[1];e&&(n.some(t=>t.id===e)||[`iris`,`iris-six`].includes(e))&&q(e,{account:C,favorites:S,onFav:E,onSend:T}),location.hash===`#models`&&requestAnimationFrame(()=>g(`#models`)?.scrollIntoView()),location.hash===`#featured`&&requestAnimationFrame(()=>g(`#featured`)?.scrollIntoView())}window.addEventListener(`hashchange`,$,{signal:x.signal}),$()}function de(e){return`<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>`+Array.from({length:e},(t,n)=>{let r=n/e*Math.PI*2;return`<circle cx="`+(50+34*Math.cos(r))+`" cy="`+(50+34*Math.sin(r))+`" r="`+(e===8?9:10.5)+`"/>`}).join(``)+`</g></svg>`}function fe(e,t=null){let n=e.model?new URL(e.model,document.baseURI).href:``,r=`
    <details open>
      <summary>Quick tips · How to recreate &amp; edit this game</summary>
      <ol class="recreate-tips">
        <li><b>Inspect or download the 3D asset:</b> ${j(e.assetName)}${n?` (<code>MIT</code> GLB)`:``} is ready to reuse in Sculta, Three.js, or Blender.</li>
        <li><b>Invite BotBento bots to play or test:</b> Open <b>Bot Arena</b> for instant bot matches, Bot Feedback, and JSON Session Recording — or click <b>Invite Bots</b> to send this game directly to your BotBento bot.</li>
        <li><b>Swap environments &amp; characters fast:</b> Ask your bot to search <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">BotBento Asset Library</a> for golden-hour skies, characters, and bot personalities instead of starting from scratch.</li>
      </ol>
      <div class="actions">
        <button type="button" class="button soft" id="copy-recreate">${p(`copy`,`Copy recreate prompt`)}</button>
        ${e.id===`lantern`?``:`<button type="button" class="button soft" id="guide-invite-bots">Invite Bots</button>`}
      </div>
    </details>`;l(j(e.title),S(e)+r+`<div class="actions">`+H(w(e),`Play now`,`play`,`bright`)+`<button type="button" class="button soft" id="guide-studio">`+p(`sparkles`,`Add to Studio`)+`</button><button type="button" class="button soft" id="share-game">`+p(`share`,`Share game`)+`</button></div>`,`How to play & quick tips`),g(`#share-game`).onclick=()=>v(w(e),e.title,e.objective),g(`#guide-studio`).onclick=()=>{let n=z(U(e),{target:`studio`,account:t});d(n.mode===`embedded`?`Studio import requested`:`Opening BotBento Studio…`)},g(`#copy-recreate`).onclick=()=>b(k(e,{mode:`recreate-edit`}),`Recreate & edit prompt copied`),g(`#guide-invite-bots`)&&(g(`#guide-invite-bots`).onclick=()=>A(e,{account:t})),e.id!==`lantern`&&E(e,{accent:e.accent,difficulty:`standard`})}async function q(e,t={}){let r=n.find(t=>t.id===e),i=r?.model??`./models/`+e+`.glb`,a=r?.assetName??`Signal lens · `+(e===`iris`?8:6)+` openings`,o=(r?`asset:`:`component:`)+e,s=!!t.favorites?.has?.(o),f=G(e,r,i,a),h=e=>{t.onSend?t.onSend(f,e):z(f,{target:e,account:t.account})},_,y=!1,S=!u;l(j(a),`
    <div id="view"><canvas aria-label="3D preview of ${j(a)}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${m(`replay`,`Reset camera`,`reset-view`)}${m(S?`pause`:`play`,S?`Pause rotation`:`Rotate model`,`spin`)}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button type="button" id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${j(r?.assetDescription??`A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.`)}</p>
    <div class="actions">
      <button type="button" id="asset-studio" class="button bright">${p(`sparkles`,`Add to Studio`)}</button>
      <button type="button" id="asset-project" class="button soft">${p(`folder`,`Add to Project`)}</button>
      <a href="${j(i)}" class="button soft" download>${p(`download`,`Save GLB`)}</a>
      ${t.onFav?`<button type="button" id="asset-fav" class="round soft${s?` saved`:``}" aria-pressed="${s}" aria-label="${s?`Remove from favorites`:`Add to favorites`}">${c(s?`starFill`:`star`,18)}</button>`:``}
      ${m(`share`,`Share this model`,`share-model`)}
    </div>
    <div class="actions">
      ${r?`<button type="button" id="asset-remix" class="button text">`+p(`mix`,`Remix game`)+`</button>`:`<a class="button text" download href="`+j(i.replace(`.glb`,`.sculta`))+`">Sculta source</a><a class="button text" download href="`+j(i.replace(`.glb`,`.stl`))+`">STL</a>`}
      <button type="button" class="button text" id="model-link">${p(`copy`,`Copy GLB link`)}</button>
      ${r?H(r.source,`View project files`,`external`,`text`,`target="_blank" rel="noopener noreferrer"`):H(w(n[3]),`Play Breakwater`,`play`,`text`)}
    </div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB directly into BotBento Studio, Blender, or Three.js, or copy its link for another bot.</p></details>
  `,`3D model`,()=>{y=!0,_?.dispose(),location.hash===`#asset-`+e&&history.replaceState(null,``,`./#models`)});let C=g(`#view canvas`);g(`#asset-studio`).onclick=()=>h(`studio`),g(`#asset-project`).onclick=()=>h(`project`),g(`#asset-fav`)&&t.onFav&&(g(`#asset-fav`).onclick=e=>{t.onFav(o,a);let n=!!t.favorites?.has?.(o);e.currentTarget.classList.toggle(`saved`,n),e.currentTarget.setAttribute(`aria-pressed`,String(n)),e.currentTarget.innerHTML=c(n?`starFill`:`star`,18)}),g(`#share-model`).onclick=()=>v(`./#asset-`+e,a,`Open this reusable 3D model in BotBento Arcade.`),g(`#model-link`).onclick=()=>b(new URL(i,document.baseURI).href,`Model link copied`),r&&(g(`#asset-remix`).onclick=()=>J(r,{},null,t.account)),g(`#reset-view`).onclick=()=>_?.reset(),g(`#spin`).onclick=e=>{S=!S,_?.setSpin(S);let t=e.currentTarget;t.title=S?`Pause rotation`:`Rotate model`,t.setAttribute(`aria-label`,t.title),t.innerHTML=c(S?`pause`:`play`)};try{let{mountViewer:t}=await x(async()=>{let{mountViewer:e}=await import(`./viewer-BU7PLnkE.js`);return{mountViewer:e}},__vite__mapDeps([0,1,2,3,4,5]),import.meta.url);if(y)return;if(_=await t(C,i,{reducedMotion:u}),y){_.dispose();return}_.setSpin(S),g(`#save-view`).hidden=!1,g(`#save-view`).onclick=()=>{let t=_.snapshot();if(!t)return d(`Try again when the model is visible`);let n=document.createElement(`a`);n.download=e+`-view.png`,n.href=t,n.click()},g(`#asset-status`).hidden=!0}catch{y||(g(`#asset-status`).textContent=`3D preview unavailable. The GLB is ready to download.`,g(`.viewbuttons`).hidden=!0)}}function J(e,n={},r=null,i=null){if(e.id===`lantern`){location.assign(w(e)+`#create`);return}let a={accent:n.accent||e.accent,difficulty:n.difficulty||`standard`},o=[[e.accent,e.paint],...V.slice(0,3)],u=[{title:`Which finish do you like?`,key:`accent`,options:o.map(([t,n])=>[t,n,t===e.accent?`The original palette fits this world.`:``])},{title:`How should it feel?`,key:`difficulty`,options:[[`standard`,`Balanced`,`A first run with room to improve.`],[`relaxed`,`Relaxed`,`More room to learn the course.`],[`expert`,`Expert`,`A tighter test of your timing.`]]}];function f(t){if(t>=u.length){m();return}let n=u[t],r=n.key===`accent`;l(n.title,`
      <img class="remix-cover" src="${j(e.cover)}" alt="${j(e.title)} game scene">
      <div class="picks ${r?`paints`:``}">${n.options.map(([e,t,n],i)=>`
        <button type="button" class="pick" data-value="${j(e)}">${r?`<span class="chip" style="background:`+j(e)+`"></span>`:``}
        <span><b>${j(t)}</b>${i===0?`<em>Recommended</em>`:``}${n?`<small>`+j(n)+`</small>`:``}</span>${c(`next`,17)}</button>`).join(``)}</div>
      <div class="actions between">${t?`<button type="button" class="button text" id="go-back">`+p(`back`,`Back`)+`</button>`:``}
        <button type="button" class="button text" id="defaults">Choose for me ${c(`next`,16)}</button></div>
    `,`Remix `+j(e.title)+` · `+(t+1)+` of 2`),y(`.pick`).forEach(e=>e.onclick=()=>{a[n.key]=e.dataset.value,f(t+1)}),t&&(g(`#go-back`).onclick=()=>f(t-1)),g(`#defaults`).onclick=()=>{for(let e of u.slice(t))a[e.key]=e.options[0][0];m()}}function m(){let n=w(e,a),c=o.find(([e])=>e===a.accent)?.[1]??a.accent,u=R(U(e),{target:`clone`,edition:a}),m=r?.canEdit?`<button type="button" id="keep-edition" class="button soft">`+p(`external`,`Review in BotBento`)+`</button>`:!r&&window.top===window?`<a class="button soft" target="_blank" rel="noopener noreferrer" href="`+j(u)+`">`+p(`folder`,`Clone in BotBento`)+`</a>`:``;l(`Your edition is ready`,`
      <div class="edition"><span class="chip" style="background:${j(a.accent)}"></span>${j(c)} · ${t(a.difficulty)}</div>
      <div class="actions">${H(n,`Play my edition`,`play`,`bright`)}
        <button type="button" id="share-edition" class="button soft">${p(`share`,`Share`)}</button></div>
      <h3>Keep editing in BotBento</h3><p>${r?.canEdit?`Take your finish and difficulty into a private project with a bot. Your saved run stays here.`:m?`Clone directly into a BotBento project or open in Studio with your chosen finish and difficulty.`:`Copy your choices to use in a BotBento chat.`}</p>
      <div class="actions">${m}<button type="button" class="button soft" id="remix-studio">${p(`sparkles`,`Add to Studio`)}</button><button type="button" class="button text" id="copy-choices">${p(`copy`,`Copy choices`)}</button></div>
      <button type="button" class="button text" id="change-choices">${p(`back`,`Change choices`)}</button>`,`Remix `+j(e.title)),g(`#share-edition`).onclick=()=>v(n,e.title,`Play my edition of `+e.title),g(`#remix-studio`).onclick=()=>{let t=z(U(e),{target:`studio`,edition:a,account:i});d(t.mode===`embedded`?`Studio import requested`:`Opening BotBento Studio…`)},g(`#keep-edition`)&&(g(`#keep-edition`).onclick=()=>{r?.edition(s(a))?h.close():d(`Return to the original chat or copy your choices.`)}),g(`#copy-choices`).onclick=()=>b(C(e,a,document.baseURI),`Choices copied`),g(`#change-choices`).onclick=()=>f(0),r||E(e,{...a})}f(0)}export{J as remix,K as showGallery};