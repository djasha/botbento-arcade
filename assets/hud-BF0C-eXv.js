function e(e){let t=document.createElement(`div`);t.id=`fight-hud`,t.hidden=!0,t.setAttribute(`aria-label`,`Duel status`),t.innerHTML=`
    <div class="fh-side fh-left">
      <div class="fh-meta">
        <span class="fh-name"></span>
        <span class="fh-pips" aria-label="Player 1 rounds"><i></i><i></i></span>
      </div>
      <div class="fh-bar"><div class="fh-trail"></div><div class="fh-fill"></div></div>
      <div class="fh-sub">
        <div class="fh-ex"><div class="fh-ex-fill"></div></div>
        <span class="fh-ex-tag"></span>
      </div>
      <div class="fh-combo" hidden></div>
    </div>
    <div class="fh-mid">
      <span class="fh-round">R1</span>
      <b class="fh-clock">45</b>
    </div>
    <div class="fh-side fh-right">
      <div class="fh-meta">
        <span class="fh-pips" aria-label="Player 2 rounds"><i></i><i></i></span>
        <span class="fh-name"></span>
      </div>
      <div class="fh-bar"><div class="fh-trail"></div><div class="fh-fill"></div></div>
      <div class="fh-sub">
        <span class="fh-ex-tag"></span>
        <div class="fh-ex"><div class="fh-ex-fill"></div></div>
      </div>
      <div class="fh-combo" hidden></div>
    </div>
    <div class="fh-banner" hidden></div>`,e.append(t);let n=e=>{let n=t.querySelector(e);return{name:n.querySelector(`.fh-name`),pips:[...n.querySelectorAll(`.fh-pips i`)],trail:n.querySelector(`.fh-trail`),fill:n.querySelector(`.fh-fill`),ex:n.querySelector(`.fh-ex-fill`),exTag:n.querySelector(`.fh-ex-tag`),combo:n.querySelector(`.fh-combo`),lastHp:-1,lastEx:-1,lastWins:-1,lastCombo:-1,lastName:``,lastAccent:``}},r=[n(`.fh-left`),n(`.fh-right`)],i=t.querySelector(`.fh-round`),a=t.querySelector(`.fh-clock`),o=t.querySelector(`.fh-banner`),s=-1,c=-1,l=``;function u(e,t,n){if(e.lastName!==t.name&&(e.lastName=t.name,e.name.textContent=t.name),e.lastAccent!==t.accent&&(e.lastAccent=t.accent,e.fill.style.setProperty(`--fighter`,t.accent),e.ex.style.setProperty(`--fighter`,t.accent)),e.lastHp!==t.hp){e.lastHp=t.hp;let n=`scaleX(${Math.max(0,Math.min(1,t.hp/100))})`;e.fill.style.transform=n,e.trail.style.transform=n,e.fill.classList.toggle(`danger`,t.hp<=25)}if(e.lastEx!==t.meter){e.lastEx=t.meter;let n=Math.max(0,Math.min(1,t.meter/100));e.ex.style.transform=`scaleX(${n})`;let r=t.meter>=100;e.ex.classList.toggle(`max`,r),e.exTag.textContent=r?`EX MAX`:`EX ${t.meter}%`,e.exTag.classList.toggle(`max`,r)}e.lastWins!==n&&(e.lastWins=n,e.pips.forEach((e,t)=>e.classList.toggle(`won`,t<n))),e.lastCombo!==t.combo&&(e.lastCombo=t.combo,e.combo.hidden=t.combo<2,t.combo>=2&&(e.combo.textContent=`${t.combo} HIT!`))}return{update(e,n){if(t.hidden=!n||!e,!n||!e)return;u(r[0],e.p1,e.wins[0]),u(r[1],e.p2,e.wins[1]),s!==e.round&&(s=e.round,i.textContent=`R${e.round}`),c!==e.secs&&(c=e.secs,a.textContent=String(e.secs).padStart(2,`0`),a.classList.toggle(`low`,e.secs<=10));let d=e.banner||``;l!==d&&(l=d,o.hidden=!d,d&&(o.textContent=d,o.dataset.kind=d===`K.O.!`?`ko`:d===`EX SUPER!`?`super`:`round`))},destroy(){t.remove()}}}export{e as t};