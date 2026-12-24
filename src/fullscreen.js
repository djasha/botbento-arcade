export function fullscreenControls(doc,win,button,signal,resize,live,unavailable) {
  function refresh() {
    button.title=doc.fullscreenElement?"Exit full screen":"Full screen";
    button.setAttribute("aria-label",button.title);
    resize();
  }
  async function toggle() {
    try {
      if (doc.fullscreenElement) await doc.exitFullscreen();
      else await doc.documentElement.requestFullscreen();
      refresh();
    } catch { unavailable(); }
  }
  button.onclick=toggle;
  doc.addEventListener("fullscreenchange",refresh,{signal});
  win.addEventListener("keydown",e=>{
    if (!live() || !(e.key==="F11" || e.altKey && e.key==="Enter")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) void toggle();
  },{capture:true,signal});
  return toggle;
}
