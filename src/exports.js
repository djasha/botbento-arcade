import { action, sheet, toast } from "./ui.js";

// Sandboxed chat frames don't have download permission.
export function offerFiles(game,settings) {
  if(window.top!==window) return;
  const more=document.createElement("details");
  more.innerHTML='<summary>Save solo edition</summary><p>Keep your finish and difficulty in one standalone HTML file. Scores, saves and private invites stay here.</p>'+
    '<div class="actions"><button class="button soft">'+action("download","Save offline HTML")+'</button></div>'+
    '<p>Open the HTML file in any browser to play this single game offline.</p>';
  const button=more.querySelector("button");
  button.onclick=async()=>{
    if(button.disabled)return;
    button.disabled=true;
    more.setAttribute("aria-busy","true");
    const title=button.querySelector("span");
    const label=title.textContent;
    title.textContent="Preparing…";
    try {
      const { saveRace }=await import("./portable.js");
      await saveRace(game.id,settings);
      if(more.isConnected)toast("Open the HTML in a browser to play offline.");
    } catch {
      if(more.isConnected)toast("Couldn’t prepare the game. Reload and try again.");
    } finally {
      button.disabled=false;
      more.removeAttribute("aria-busy");
      title.textContent=label;
    }
  };
  sheet.querySelector(".sheetinner").append(more);
}
