// The 3D model sheet, and what BotBento Studio receives from it.
import { titles as collection, playLink, repo } from "./catalog.js";
import { icon, iconBtn, action, modal, reduced, share, copy, toast, $ } from "./ui.js";
import { esc } from "./releases.js";
import { openInBotBento } from "./studio-bridge.js";
import { actionLink, remix } from "./gallery.js";

export function showcaseImportPayload(item, base = document.baseURI) {
  return {
    kind: "showcase",
    id: item.id,
    title: item.title,
    license: item.license,
    repoVisibility: item.repoVisibility,
    sourceUrl: item.repository,
    coverUrl: new URL(item.cover, base).href,
    pageUrl: item.playUrl || "https://arcade.botbento.com/#featured",
  };
}

function assetImportPayload(id, g, src, label, base = document.baseURI) {
  return {
    kind: g ? "asset" : "component",
    id,
    title: label,
    license: "MIT",
    repoVisibility: "public",
    assetUrl: new URL(src, base).href,
    sourceUrl: g ? g.source : repo + "/tree/main/public/models",
    coverUrl: g ? new URL("./covers/" + g.id + "-model.webp", base).href : null,
    pageUrl: "https://arcade.botbento.com/#asset-" + id,
  };
}

export async function model(id, ctx = {}) {
  const g = collection.find((row) => row.id === id);
  const src = g?.model ?? "./models/" + id + ".glb";
  const label = g?.assetName ?? "Signal lens · " + (id === "iris" ? 8 : 6) + " openings";
  const favKey = (g ? "asset:" : "component:") + id;
  const isFav = Boolean(ctx.favorites?.has?.(favKey));
  const payload = assetImportPayload(id, g, src, label);
  const send = (target) => {
    if (ctx.onSend) ctx.onSend(payload, target);
    else openInBotBento(payload, { target, account: ctx.account });
  };
  let viewer,
    disposed = false,
    spin = !reduced;
  modal(
    esc(label),
    `
    <div id="view"><canvas aria-label="3D preview of ${esc(label)}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${iconBtn("replay", "Reset camera", "reset-view")}${iconBtn(spin ? "pause" : "play", spin ? "Pause rotation" : "Rotate model", "spin")}</div>
      <div class="viewbuttons corner">${ctx.onFav ? `<button type="button" id="asset-fav" class="round${isFav ? " saved" : ""}" aria-pressed="${isFav}" aria-label="${isFav ? "Remove from favorites" : "Add to favorites"}">${icon(isFav ? "starFill" : "star", 18)}</button>` : ""}${iconBtn("share", "Share this model", "share-model")}</div>
    </div>
    <p id="asset-instruction"><span>Drag to turn. Pinch or scroll to zoom.</span><button type="button" id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${esc(g?.assetDescription ?? "A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.")}</p>
    <div class="actions">
      <button type="button" id="asset-studio" class="button bright">${action("sparkles", "Add to Studio")}</button>
      <button type="button" id="asset-project" class="button soft">${action("folder", "Add to Project")}</button>
      <a href="${esc(src)}" class="button soft" download>${action("download", "Save GLB")}</a>
    </div>
    <div class="actions">
      ${g ? '<button type="button" id="asset-remix" class="button text">' + action("mix", "Remix game") + "</button>" : '<a class="button text" download href="' + esc(src.replace(".glb", ".sculta")) + '">Sculta source</a><a class="button text" download href="' + esc(src.replace(".glb", ".stl")) + '">STL</a>'}
      <button type="button" class="button text" id="model-link">${action("copy", "Copy GLB link")}</button>
      ${g ? actionLink(g.source, "View project files", "external", "text", 'target="_blank" rel="noopener noreferrer"') : actionLink(playLink(collection[3]), "Play Breakwater", "play", "text")}
    </div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB directly into BotBento Studio, Blender, or Three.js, or copy its link for another bot.</p></details>
  `,
    "3D model",
    () => {
      disposed = true;
      viewer?.dispose();
      if (location.hash === "#asset-" + id) history.replaceState(null, "", "./#models");
    },
  );
  const canvas = $("#view canvas");
  $("#asset-studio").onclick = () => send("studio");
  $("#asset-project").onclick = () => send("project");
  if ($("#asset-fav") && ctx.onFav) {
    $("#asset-fav").onclick = (e) => {
      ctx.onFav(favKey, label);
      const nowSaved = Boolean(ctx.favorites?.has?.(favKey));
      e.currentTarget.classList.toggle("saved", nowSaved);
      e.currentTarget.setAttribute("aria-pressed", String(nowSaved));
      e.currentTarget.innerHTML = icon(nowSaved ? "starFill" : "star", 18);
    };
  }
  $("#share-model").onclick = () => share("./#asset-" + id, label, "Open this reusable 3D model in BotBento Arcade.");
  $("#model-link").onclick = () => copy(new URL(src, document.baseURI).href, "Model link copied");
  if (g) $("#asset-remix").onclick = () => remix(g, {}, null, ctx.account);
  $("#reset-view").onclick = () => viewer?.reset();
  $("#spin").onclick = (e) => {
    spin = !spin;
    viewer?.setSpin(spin);
    const b = e.currentTarget;
    b.title = spin ? "Pause rotation" : "Rotate model";
    b.setAttribute("aria-label", b.title);
    b.innerHTML = icon(spin ? "pause" : "play");
  };
  try {
    const { mountViewer } = await import("./viewer.js");
    if (disposed) return;
    viewer = await mountViewer(canvas, src, { reducedMotion: reduced });
    if (disposed) {
      viewer.dispose();
      return;
    }
    viewer.setSpin(spin);
    $("#save-view").hidden = false;
    $("#save-view").onclick = () => {
      const image = viewer.snapshot();
      if (!image) return toast("Try again when the model is visible");
      const save = document.createElement("a");
      save.download = id + "-view.png";
      save.href = image;
      save.click();
    };
    $("#asset-status").hidden = true;
  } catch {
    if (!disposed) {
      $("#asset-status").textContent = "3D preview unavailable. The GLB is ready to download.";
      $(".viewbuttons").hidden = true;
    }
  }
}
