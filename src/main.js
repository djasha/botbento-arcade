import "./fonts/manrope.css";
import { partyEntry } from "./party-client.js";
import { entryMode } from "./invite.js";
import { readLink, titles } from "./catalog.js";
import { app, brand } from "./ui.js";
import lantern from "../.studio-dist/lantern.js?url&no-inline";
const edition=readLink(location.search,location.pathname);
const page=/\/games\/([a-z]+)(?:\.html)?\/?$/.exec(location.pathname)?.[1];
// The home page and the game pages arrive printed. Clear that for a game.
function clearPage() {
  document.body.classList.remove("site");
  document.querySelector("link[data-site]")?.remove();
  if(app.querySelector(".wrap,.aura"))app.innerHTML="";
}

async function openArcade() {
  const puzzle = new URLSearchParams(location.search).get("lantern");
  const party = partyEntry(location.hash);
  const game = edition.game?.id ?? (location.pathname.endsWith("/lantern.html") || new URLSearchParams(location.search).get("game")==="lantern" ? "lantern" : null);
  if (party && game) {
    clearPage();
    const {openParty} = await import("./party-page.js");
    openParty(game, party.code, lantern);
  } else if(page && titles.some(g => g.id === page)) {
    document.body.classList.add("site");
    const [{openGame}]=await Promise.all([import("./game-page.js"),import("./site.css")]);
    await openGame(page);
  }else if(puzzle !== null || location.pathname.endsWith("/lantern.html") || new URLSearchParams(location.search).get("game")==="lantern"){
    clearPage();
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = lantern;
      script.onload = resolve;
      script.onerror = () => reject(new Error("The puzzle did not load"));
      document.body.append(script);
    });
  }else if(edition.game){
    clearPage();
    const entry = entryMode(location.hash, edition.game.id);
    if (entry.mode === "invalid") {
      app.innerHTML = '<div class="wrap error">'+brand+'<h1>Incomplete invite</h1><p>Ask the host for a new play or watch link.</p><a class="button bright" href="./">Back to Arcade</a></div>';
    } else if (entry.mode === "watch") {
      const { watch } = await import("./spectate.js");
      await watch(edition, entry.key);
    } else {
      const { run }=await import("./player.js");
      await run(edition,entry);
    }
  }else{
    // These styles load here and never reach a game or a downloaded copy.
    document.body.classList.add("site");
    const [{openHome}]=await Promise.all([import("./home.js"),import("./site.css")]);
    await openHome();
  }
}
openArcade().catch(error=>{
  console.error(error);
  // A printed page still reads well and its links work.
  if(document.body.classList.contains("site") && app.querySelector(".top"))return;
  app.innerHTML='<div class="wrap error">'+brand+'<h1>Couldn’t open the arcade.</h1><p>Check your connection and reload.</p><a class="button bright" href="./">Open the Arcade</a></div>';
});
