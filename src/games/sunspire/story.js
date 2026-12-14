export const roles = [
  ["Archivist", -4, 2],
  ["Merchant", 4, 3],
  ["Scout", -4, -4],
  ["Trickster", 4, -4],
  ["Beacon", 0, 0],
];
const quests = [
  [0, "My seal is gone. Will you help?", ["Reassure", "Set terms", "Take charge"], 0],
  [1, "The seal was in my cart!", ["Thank him", "Trade for it", "Claim it"], 1],
  [2, "The caravan needs water.", ["Share yours", "Buy supplies", "Lead a convoy"], 2],
  [3, "Pay my toll.", ["Offer water", "Negotiate", "Defy him"], 1],
  [1, "Who gets the first flask?", ["The sick", "The drivers", "The scouts"], 0],
  [4, "Set the seal in the light.", ["Unite", "Balance", "Blaze"], 2],
];
export const stances = ["Kind", "Shrewd", "Bold"];
export function storyInput(s, stance = 0) {
  const axis = (n) => (Math.abs(n) < 0.22 ? 0 : Math.sign(n));
  if (!s.near) return { x: axis(s.targetX - s.x), y: axis(s.z - s.targetZ) };
  if (s.cooldown) return {};
  return s.stance === stance ? { action: true } : { alt: true };
}

export function createStory({ difficulty = "standard", finish = () => {}, sound = () => {} } = {}) {
  let x, z, tick, stance, trust, score, choices, done, cooldown, line;
  function reset() {
    x = 0;
    z = 6;
    tick = stance = trust = score = cooldown = 0;
    choices = [];
    done = false;
    line = "";
  }
  reset();
  function inspect() {
    const step = choices.length,
      [target, prompt, replies, need] = quests[Math.min(step, 5)];
    const [name, targetX, targetZ] = roles[target];
    const distance = Math.hypot(x - targetX, z - targetZ);
    const allied = choices[0] === 0 && choices[2] !== 2;
    return {
      x,
      z,
      tick,
      step,
      stance,
      trust,
      score,
      target,
      name,
      targetX,
      targetZ,
      distance,
      near: distance < { relaxed: 2, standard: 1.55, expert: 1.15 }[difficulty],
      cooldown,
      done,
      act: step < 2 ? 1 : step < 5 ? 2 : 3,
      choices: [...choices],
      replies,
      need: target === 3 && allied ? 0 : need,
      prompt:
        target === 3
          ? allied
            ? "You helped us. A truce?"
            : choices[2] === 2
              ? "A convoy? Double toll!"
              : prompt
          : prompt,
      line,
    };
  }
  function status() {
    const s = inspect();
    const direction =
      (Math.abs(s.targetZ - z) > 0.8 ? (z > s.targetZ ? "↑" : "↓") : "") +
      (Math.abs(s.targetX - x) > 0.8 ? (x > s.targetX ? "←" : "→") : "");
    return {
      score,
      primary: s.act + " / 3",
      secondary: trust + " · " + s.step + "/6",
      progress: done ? 1 : (s.step + tick / 12601) / 6,
      hint: cooldown
        ? line
        : s.near
          ? s.name + ": " + s.prompt + " · " + stances[stance] + " — " + s.replies[stance]
          : direction +
            " " +
            s.name +
            " · " +
            ["Find seal", "Retrieve seal", "Fetch water", "Cross toll", "Deliver water", "Ignite"][s.step] +
            " · " +
            Math.ceil((12600 - tick) / 60) +
            "s",
    };
  }
  function update(dt, input) {
    if (done) return;
    tick++;
    const dx = input.x || 0,
      dy = input.y || 0,
      speed = (dt * 4.8) / Math.max(1, Math.hypot(dx, dy));
    const clamp = (n) => Math.max(-7, Math.min(7, n));
    x = clamp(x + dx * speed);
    z = clamp(z - dy * speed);
    if (cooldown) cooldown--;
    if (!cooldown && input.altPressed) stance = (stance + 1) % 3;
    if (!cooldown && input.pressed) {
      const s = inspect();
      if (s.near) {
        const gain = [3, 2, 1][stance] + Number(stance === s.need);
        choices.push(stance);
        trust += gain;
        score += 100 + 20 * gain + (stance === s.need ? 60 : 0);
        line = s.name + " · " + s.replies[stance] + " · +" + gain + " trust";
        cooldown = 66;
        sound("chime");
      }
    }
    const lit = choices.length === 6;
    if (lit || tick === 12600) {
      done = true;
      if (lit) score += Math.floor((12600 - tick) / 60);
      sound(lit ? "win" : "lose");
      finish({
        score,
        title: lit ? "Sunspire awakened" : "Dusk fell",
        detail:
          trust +
          " trust · " +
          choices.length +
          " promises · " +
          (lit ? (trust >= 18 ? "The guilds unite." : "The caravan departs.") : "Return to light the beacon."),
      });
    }
  }
  return { reset, update, status, inspect, dialogue: () => inspect().prompt, choices: () => [...inspect().replies] };
}
