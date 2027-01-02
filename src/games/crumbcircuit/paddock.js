import { courseRecords, splitDelta } from "./records.js";
import { badge, sticker } from "./decals.js";
import { roomGoals } from "./challenges.js";
import { meta } from "./meta.js";
import { LIGHTS, raceClock } from "./sim.js";
import { ultraChoice } from "./power.js";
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
    const label = card.querySelector(".kicker");
    if (label) {
      label.textContent = label.textContent.replace(meta.title, stageName);
      label.insertAdjacentHTML("afterbegin", sticker(race.track.id));
    }
    // Keep the rematch reachable above the optional account prompt.
    const connect = card.querySelector("#score-connect")?.closest(".save-note");
    if (connect) card.append(connect);
    const row = document.createElement("div");
    row.className = "cc-prizes";
    const drivers = race.cars.slice(0, race.two ? 2 : 1);
    const goals = roomGoals(race.track.id);
    for (const g of goals) {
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
    const previous = best;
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
    const driver = race.cars[race.focus];
    // A shared screen can coach whichever driver still needs a star. An
    // online driver sees their own goal, even if the other driver won.
    const learner = split ? (drivers.find((c) => c.stars < goals.length) ?? driver) : driver;
    const missing = goals.find((g, i) => (result ? !result.stars[i] : g.current(learner) < g.target));
    // The last star is awarded for placement. Suggest how to make up the
    // gap, using this driver's run, once they have cleared the trick goals.
    const message =
      missing === goals.at(-1)
        ? learner.faults >= 3
          ? "Save a boost to knock rolling hazards out of your way"
          : learner.perfects < 2
            ? "Release Drift on the first gold sparks for a longer boost"
            : "Take the inside line and boost out of the bend"
        : (missing?.tip ?? (race.team ? "Follow your teammate to share a boost" : ""));
    if (result && previous) {
      const gap = (driver.finishAt - LIGHTS - previous.time) / 60;
      if (Math.abs(gap) >= 0.01) {
        const change = document.createElement("b");
        change.className = "cc-gap";
        change.dataset.faster = String(gap < 0);
        change.textContent = (gap < 0 ? "−" : "+") + Math.abs(gap).toFixed(2) + "s";
        change.title = "Compared with your previous course best";
        card.querySelector(".cc-record")?.append(change);
      }
    }
    if (paragraph && message) {
      const tip = document.createElement("div");
      tip.className = "cc-next";
      const prompt = document.createElement("b");
      prompt.textContent = race.two && missing ? "P" + (learner.slot + 1) + " tip" : "Next run";
      tip.append(prompt, " ", message);
      paragraph.after(tip);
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
  const sheet = document.getElementById("sheet");
  const settings = new MutationObserver(() => ultraChoice(sheet));
  if (sheet) settings.observe(sheet, { childList: true });
  let stamp = -1,
    place = 0;
  return {
    frame() {
      const c = race.cars[race.focus];
      if (race.tick >= LIGHTS && place !== c.place) stage.dataset.ccPlace = place = c.place;
      const t = Math.floor(Math.max(0, (c.finishAt || race.tick) - LIGHTS) / 6);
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
      settings.disconnect();
      stage.classList.remove("cc");
      delete stage.dataset.ccView;
      delete stage.dataset.ccPlace;
      clock.remove();
      style.remove();
    },
  };
}
