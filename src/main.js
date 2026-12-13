import { readLink } from "./catalog.js";
import { app, brand } from "./ui.js";
const edition=readLink(location.search,location.pathname);

async function openArcade() {
  if(edition.game){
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
