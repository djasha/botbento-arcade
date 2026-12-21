// Arcade fighting-game HUD (mirrored twin lifebars, delayed damage trail,
// center round clock, round-win pips, dual EX gauges, and combo callouts).
// Pure DOM view: zero storage, zero audio, zero network writes (safe in spectate.js).

export function mountFightHud(root) {
  const el = document.createElement("div");
  el.id = "fight-hud";
  el.hidden = true;
  el.setAttribute("aria-label", "Duel status");
  el.innerHTML = `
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
    <div class="fh-banner" hidden></div>`;
  root.append(el);

  const side = (cls) => {
    const box = el.querySelector(cls);
    return {
      name: box.querySelector(".fh-name"),
      pips: [...box.querySelectorAll(".fh-pips i")],
      trail: box.querySelector(".fh-trail"),
      fill: box.querySelector(".fh-fill"),
      ex: box.querySelector(".fh-ex-fill"),
      exTag: box.querySelector(".fh-ex-tag"),
      combo: box.querySelector(".fh-combo"),
      lastHp: -1,
      lastEx: -1,
      lastWins: -1,
      lastCombo: -1,
      lastName: "",
      lastAccent: "",
    };
  };
  const sides = [side(".fh-left"), side(".fh-right")];
  const roundEl = el.querySelector(".fh-round");
  const clockEl = el.querySelector(".fh-clock");
  const bannerEl = el.querySelector(".fh-banner");
  let lastRound = -1;
  let lastSecs = -1;
  let lastBanner = "";

  function updateSide(s, data, wins) {
    if (s.lastName !== data.name) {
      s.lastName = data.name;
      s.name.textContent = data.name;
    }
    if (s.lastAccent !== data.accent) {
      s.lastAccent = data.accent;
      s.fill.style.setProperty("--fighter", data.accent);
      s.ex.style.setProperty("--fighter", data.accent);
    }
    if (s.lastHp !== data.hp) {
      s.lastHp = data.hp;
      const frac = Math.max(0, Math.min(1, data.hp / 100));
      const scale = `scaleX(${frac})`;
      s.fill.style.transform = scale;
      s.trail.style.transform = scale;
      s.fill.classList.toggle("danger", data.hp <= 25);
    }
    if (s.lastEx !== data.meter) {
      s.lastEx = data.meter;
      const frac = Math.max(0, Math.min(1, data.meter / 100));
      s.ex.style.transform = `scaleX(${frac})`;
      const full = data.meter >= 100;
      s.ex.classList.toggle("max", full);
      s.exTag.textContent = full ? "EX MAX" : `EX ${data.meter}%`;
      s.exTag.classList.toggle("max", full);
    }
    if (s.lastWins !== wins) {
      s.lastWins = wins;
      s.pips.forEach((pip, idx) => pip.classList.toggle("won", idx < wins));
    }
    if (s.lastCombo !== data.combo) {
      s.lastCombo = data.combo;
      s.combo.hidden = data.combo < 2;
      if (data.combo >= 2) s.combo.textContent = `${data.combo} HIT!`;
    }
  }

  return {
    update(snap, visible) {
      el.hidden = !visible || !snap;
      if (!visible || !snap) return;
      updateSide(sides[0], snap.p1, snap.wins[0]);
      updateSide(sides[1], snap.p2, snap.wins[1]);
      if (lastRound !== snap.round) {
        lastRound = snap.round;
        roundEl.textContent = `R${snap.round}`;
      }
      if (lastSecs !== snap.secs) {
        lastSecs = snap.secs;
        clockEl.textContent = String(snap.secs).padStart(2, "0");
        clockEl.classList.toggle("low", snap.secs <= 10);
      }
      const nextBanner = snap.banner || "";
      if (lastBanner !== nextBanner) {
        lastBanner = nextBanner;
        bannerEl.hidden = !nextBanner;
        if (nextBanner) {
          bannerEl.textContent = nextBanner;
          bannerEl.dataset.kind = nextBanner === "K.O.!" ? "ko" : nextBanner === "EX SUPER!" ? "super" : "round";
        }
      }
    },
    destroy() {
      el.remove();
    },
  };
}
