import { action, sheet, toast } from "./ui.js";

// Sandboxed chat frames don't have download permission.
export function offerFiles(game,settings) {
  if(window.top!==window) return;
  const more=document.createElement("details");
  more.innerHTML='<summary>Download game</summary><p>Keep your finish and difficulty. Scores, saves and private invites stay here.</p>'+
    '<div class="actions"><button class="button soft">'+action("download","Save offline game")+'</button>'+
    '<button class="button soft" data-zip>'+action("box","Hosting ZIP")+'</button></div>'+
    '<p>Play the HTML offline or upload the ZIP to a static host for solo play.</p>';
  const buttons=more.querySelectorAll("button");
  for(const button of buttons)button.onclick=async()=>{
    if(button.disabled)return;
    const zip=button.hasAttribute("data-zip");
    buttons.forEach(b=>b.disabled=true);
    more.setAttribute("aria-busy","true");
    const title=button.querySelector("span");
    const label=title.textContent;
    title.textContent="Preparing…";
    try {
      const { saveRace }=await import("./portable.js");
      await saveRace(game.id,settings,zip);
      if(more.isConnected)toast(zip?"Upload the ZIP to a static host.":"Open the HTML in a browser to play offline.");
    } catch {
      if(more.isConnected)toast("Couldn’t prepare the game. Reload and try again.");
    } finally {
      buttons.forEach(b=>b.disabled=false);
      more.removeAttribute("aria-busy");
      title.textContent=label;
    }
  };
  sheet.querySelector(".sheetinner").append(more);
}
