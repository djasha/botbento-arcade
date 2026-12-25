import { esc } from "./releases.js";

// The same controls choose local defaults and edit the room's authoritative picks.
export function picker(coop, lobby = false) {
  if (!coop) return "";
  function row(field, label, choices) {
    if (!choices.length) return "";
    return `<div class="duel-pick-row" data-field="${field}"><span class="duel-pick-label">${label}</span>${choices.map(c =>
      `<button type="button" class="duel-chip" data-choice="${esc(c.id)}" aria-pressed="false">${/^#[a-f0-9]{6}$/i.test(c.accent) ? `<i style="background:${c.accent}"></i>` : ""}${esc(field === "stage" ? c.name ?? c.label ?? c.id : (c.name ?? c.label ?? c.id).split(" · ")[0])}</button>`
    ).join("")}</div>`;
  }
  const rows = row("character", lobby ? "Character" : "P1", coop.characters)
    + (lobby ? "" : row("partner", "P2 / AI", coop.characters))
    + row("stage", "Stage", coop.stages)
    + (coop.modes.length > 1 ? row("subMode", "Mode", [{ id: "coop", name: "Co-Op" }, { id: "versus", name: "Versus" }]) : "");
  return rows ? `<div class="${lobby ? "lobby-pick" : "duel-pick"}" data-coop-picker>${rows}</div>` : "";
}

export function bindPicker(root, select) {
  const rows = root.querySelectorAll("[data-coop-picker] [data-field]");
  for (const row of rows) {
    for (const button of row.querySelectorAll("[data-choice]")) {
      button.onclick = () => select(row.dataset.field, button.dataset.choice);
    }
  }
  return (picks, host = true) => {
    for (const row of rows) {
      const field = row.dataset.field;
      for (const button of row.querySelectorAll("[data-choice]")) {
        button.disabled = !host && field !== "character";
        button.setAttribute("aria-pressed", String(button.dataset.choice === picks[field]));
      }
    }
  };
}
