import { courseRecords, splitDelta } from "./records.js";
import { badge, sticker } from "./decals.js";
import { roomGoals } from "./challenges.js";
import { meta } from "./meta.js";
import { LIGHTS, raceClock } from "./sim.js";
import { playerStyles, hudStyles } from "./player-styles.js";

// Extend the existing Arcade buttons in place. The shell still owns controller
// navigation, invites, pick changes, saved runs, online status and accessibility.
export function paddock(canvas, race, split, difficulty) {
  const stage = canvas?.closest?.(".stage[data-game=crumbcircuit]");
  const overlay = stage?.querySelector("#overlay");
  if (!overlay) return;
  const records = courseRecords(difficulty);
  let best = race.two ? null : records.read(race.track.id);
  const style = document.createElement("style");
  style.textContent = playerStyles + hudStyles;
  stage.classList.add("cc");
  stage.dataset.ccView = split ? "split" : "chase";
  const clock = document.createElement("div");
  clock.className = "cc-clock";
  clock.setAttribute("aria-hidden", "true");
  const name = document.createElement("span");
  const stageName = meta.coop.stages.find((s) => s.id === race.track.id).name;
  name.textContent = stageName;
  const value = document.createElement("b");
  clock.append(name, value);
  stage.append(style, clock);
  function trophies() {
    const card = overlay.querySelector(".result");
    if (!card || !race.ended || card.querySelector(".cc-prizes")) return;
    const row = document.createElement("div");
    row.className = "cc-prizes";
    const drivers = race.cars.slice(0, race.two ? 2 : 1);
    for (const g of roomGoals(race.track.id)) {
      const medal = document.createElement("div");
      const label = document.createElement("small");
      label.textContent = g.label;
      const marks = document.createElement("div");
      for (const driver of drivers) {
        const completed = g.current(driver) >= g.target;
        const star = document.createElement("span");
        const prefix = race.two ? "P" + (driver.slot + 1) + " " : "";
        star.dataset.won = String(completed);
        star.setAttribute("aria-label", prefix + (completed ? "earned" : "missed") + " " + g.label);
        star.textContent = prefix + (completed ? "★" : "☆");
        marks.append(star);
      }
      medal.append(marks, label);
      row.append(medal);
    }
    const paragraph = card.querySelector("p");
    paragraph?.before(row);
    const result = records.finish(race);
    if (result && paragraph) {
      best = result;
      const line = document.createElement("div");
      line.className = "cc-record";
      line.textContent =
        (result.faster ? "Course best! " : "Best time ") +
        raceClock(best.time) +
        "  ·  " +
        result.stars.filter(Boolean).length +
        "/3 stars collected";
      paragraph.before(line);
    }
  }
  const decorate = () => {
    trophies();
    const launch = overlay.querySelector(".launch");
    const title = launch?.querySelector("h1");
    if (title && !title.querySelector(".cc-mark")) {
      const original = document.createElement("span");
      original.className = "cc-readable";
      original.textContent = title.textContent;
      title.replaceChildren(original);
      title.insertAdjacentHTML("beforeend", badge);
      for (const button of launch.querySelectorAll(".duel-chip")) {
        button.insertAdjacentHTML("afterbegin", sticker(button.dataset.choice));
        if (button.closest("[data-field=stage]")) {
          const id = button.dataset.choice;
          const previous = records.read(id);
          button.title = roomGoals(id)
            .map((g) => g.label)
            .join(" · ");
          if (previous) {
            const prize = document.createElement("span");
            prize.className = "cc-ribbon";
            prize.setAttribute("aria-hidden", "true");
            prize.textContent = previous.stars.map((won) => (won ? "★" : "☆")).join("");
            const summary =
              "Solo best " +
              raceClock(previous.time) +
              ", " +
              previous.stars.filter(Boolean).length +
              " of 3 stars";
            button.setAttribute("aria-label", button.textContent.trim() + ", " + summary);
            button.title = summary + " · " + button.title;
            button.append(prize);
          }
        }
      }
    }
  };
  const observer = new MutationObserver(decorate);
  observer.observe(overlay, { childList: true });
  decorate();
  let stamp = -1;
  return {
    frame() {
      const c = race.cars[race.focus],
        t = Math.floor(Math.max(0, (c.finishAt || race.tick) - LIGHTS) / 6);
      if (stamp === t) return;
      stamp = t;
      value.textContent = raceClock(t * 6).slice(0, -1);
      const delta = splitDelta(best, c, race.tick - LIGHTS);
      if (delta == null) {
        if (name.textContent !== stageName) name.textContent = stageName;
        delete clock.dataset.split;
      } else {
        name.textContent = "L" + (c.lap - 1) + "  " + (delta > 0 ? "+" : "") + delta.toFixed(2) + "s";
        clock.dataset.split = delta <= 0 ? "ahead" : "behind";
      }
    },
    dispose() {
      observer.disconnect();
      stage.classList.remove("cc");
      delete stage.dataset.ccView;
      clock.remove();
      style.remove();
    },
  };
}
