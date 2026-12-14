import { readLink } from "./catalog.js";
import { app, brand } from "./ui.js";
import lantern from "../.studio-dist/lantern.js?url&no-inline";
const edition=readLink(location.search,location.pathname);

async function openArcade() {
  const puzzle = new URLSearchParams(location.search).get("lantern");
  if(puzzle !== null || location.pathname.endsWith("/lantern.html")){
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = lantern;
      script.onload = resolve;
      script.onerror = () => reject(new Error("The puzzle did not load"));
      document.body.append(script);
    });
  }else if(edition.game){
    const { run }=await import("./player.js");
    await run(edition);
  }else{
    const {showGallery}=await import("./gallery.js");
    showGallery();
  }
}
openArcade().catch(error=>{
  console.error(error);
  app.innerHTML='<div class="wrap error">'+brand+'<h1>Couldn’t open the arcade.</h1><p>Check your connection and reload.</p><a class="button bright" href="./">Go to the gallery</a></div>';
});
