// The remix sheet, shared by the pages and the games.
import { pretty, playLink, choicePrompt, editionCode } from "./catalog.js";
import { sheet, icon, action, modal, share, copy, toast, $, $$ } from "./ui.js";
import { offerFiles } from "./exports.js";
import { esc } from "./releases.js";
import { buildStudioImportUrl, openInBotBento } from "./studio-bridge.js";

const choices = [
  ["#ffc24b", "Marigold"],
  ["#49cdae", "Sea glass"],
  ["#7061ff", "Iris"],
  ["#f267aa", "Rose"],
];

export const actionLink = (url, what, glyph, classes = "soft", extra = "") =>
  '<a class="button ' + classes + '" href="' + esc(url) + '"' + (extra ? " " + extra : "") + ">" + action(glyph, what) + "</a>";

export function gameImportPayload(g, base = document.baseURI) {
  return {
    kind: "game",
    id: g.id,
    title: g.title,
    license: "MIT",
    repoVisibility: "public",
    assetUrl: g.model ? new URL(g.model, base).href : null,
    sourceUrl: g.source,
    coverUrl: new URL(g.cover, base).href,
    pageUrl: new URL(playLink(g, {}, true), "https://arcade.botbento.com/").href,
  };
}

export function remix(g, initial = {}, chat = null, account = null) {
  if (g.id === "lantern") {
    location.assign(playLink(g) + "#create");
    return;
  }
  const selected = { accent: initial.accent || g.accent, difficulty: initial.difficulty || "standard" };
  const paints = [[g.accent, g.paint], ...choices.slice(0, 3)];
  const steps = [
    {
      title: "Which finish do you like?",
      key: "accent",
      options: paints.map(([colour, label]) => [colour, label, colour === g.accent ? "The original palette fits this world." : ""]),
    },
    {
      title: "How should it feel?",
      key: "difficulty",
      options: [
        ["standard", "Balanced", "A first run with room to improve."],
        ["relaxed", "Relaxed", "More room to learn the course."],
        ["expert", "Expert", "A tighter test of your timing."],
      ],
    },
  ];
  function choose(i) {
    if (i >= steps.length) {
      review();
      return;
    }
    const step = steps[i],
      isColour = step.key === "accent";
    modal(
      step.title,
      `
      <img class="remix-cover" src="${esc(g.cover)}" alt="${esc(g.title)} game scene">
      <div class="picks ${isColour ? "paints" : ""}">${step.options
        .map(
          ([value, name, note], ix) => `
        <button type="button" class="pick" data-value="${esc(value)}">${isColour ? '<span class="chip" style="background:' + esc(value) + '"></span>' : ""}
        <span><b>${esc(name)}</b>${ix === 0 ? "<em>Recommended</em>" : ""}${note ? "<small>" + esc(note) + "</small>" : ""}</span>${icon("next", 17)}</button>`,
        )
        .join("")}</div>
      <div class="actions between">${i ? '<button type="button" class="button text" id="go-back">' + action("back", "Back") + "</button>" : ""}
        <button type="button" class="button text" id="defaults">Choose for me ${icon("next", 16)}</button></div>
    `,
      "Remix " + esc(g.title) + " · " + (i + 1) + " of 2",
    );
    $$(".pick").forEach(
      (el) =>
        (el.onclick = () => {
          selected[step.key] = el.dataset.value;
          choose(i + 1);
        }),
    );
    if (i) $("#go-back").onclick = () => choose(i - 1);
    $("#defaults").onclick = () => {
      for (const next of steps.slice(i)) selected[next.key] = next.options[0][0];
      review();
    };
  }
  function review() {
    const path = playLink(g, selected);
    const name = paints.find(([v]) => v === selected.accent)?.[1] ?? selected.accent;
    const forkHref = buildStudioImportUrl(gameImportPayload(g), { target: "clone", edition: selected });
    const keep = chat?.canEdit
      ? '<button type="button" id="keep-edition" class="button soft">' + action("external", "Review in BotBento") + "</button>"
      : !chat && window.top === window
        ? '<a class="button soft" target="_blank" rel="noopener noreferrer" href="' + esc(forkHref) + '">' + action("folder", "Clone in BotBento") + "</a>"
        : "";
    modal(
      "Your edition is ready",
      `
      <div class="edition"><span class="chip" style="background:${esc(selected.accent)}"></span>${esc(name)} · ${pretty(selected.difficulty)}</div>
      <div class="actions">${actionLink(path, "Play my edition", "play", "bright")}
        <button type="button" id="share-edition" class="button soft">${action("share", "Share")}</button></div>
      <h3>Keep editing in BotBento</h3><p>${chat?.canEdit ? "Take your finish and difficulty into a private project with a bot. Your saved run stays here." : keep ? "Clone directly into a BotBento project or open in Studio with your chosen finish and difficulty." : "Copy your choices to use in a BotBento chat."}</p>
      <div class="actions">${keep}<button type="button" class="button soft" id="remix-studio">${action("sparkles", "Add to Studio")}</button><button type="button" class="button text" id="copy-choices">${action("copy", "Copy choices")}</button></div>
      <button type="button" class="button text" id="change-choices">${action("back", "Change choices")}</button>`,
      "Remix " + esc(g.title),
    );
    $("#share-edition").onclick = () => share(path, g.title, "Play my edition of " + g.title);
    $("#remix-studio").onclick = () => {
      const res = openInBotBento(gameImportPayload(g), { target: "studio", edition: selected, account });
      toast(res.mode === "embedded" ? "Studio import requested" : "Opening BotBento Studio…");
    };
    if ($("#keep-edition"))
      $("#keep-edition").onclick = () => {
        if (chat?.edition(editionCode(selected))) sheet.close();
        else toast("Return to the original chat or copy your choices.");
      };
    $("#copy-choices").onclick = () => copy(choicePrompt(g, selected, document.baseURI), "Choices copied");
    $("#change-choices").onclick = () => choose(0);
    if (!chat) offerFiles(g, { ...selected });
  }
  choose(0);
}
