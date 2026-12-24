import "./fonts/manrope.css";
import { entryMode } from "./invite.js";
import { readLink } from "./catalog.js";
import { app, brand } from "./ui.js";
import lantern from "../.studio-dist/lantern.js?url&no-inline";
const edition=readLink(location.search,location.pathname);

async function openArcade() {
  const puzzle = new URLSearchParams(location.search).get("lantern");
  if(puzzle !== null || location.pathname.endsWith("/lantern.html") || new URLSearchParams(location.search).get("game")==="lantern"){
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = lantern;
      script.onload = resolve;
      script.onerror = () => reject(new Error("The puzzle did not load"));
      document.body.append(script);
    });
  }else if(edition.game){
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
    // Its styles load here: games also import gallery.js, for the remix sheet.
    const [{showGallery}]=await Promise.all([import("./gallery.js"),import("./gallery.css")]);
    // The page prints the title itself, so use the same art without its wordmark.
    showGallery({ blockzero: "./covers/blockzero-art.webp" });
  }
}
openArcade().catch(error=>{
  console.error(error);
  app.innerHTML='<div class="wrap error">'+brand+'<h1>Couldn’t open the arcade.</h1><p>Check your connection and reload.</p><a class="button bright" href="./">Go to the gallery</a></div>';
});
